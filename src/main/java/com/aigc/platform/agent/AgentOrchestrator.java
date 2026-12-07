package com.aigc.platform.agent;

import com.aigc.platform.shared.common.BusinessException;
import com.aigc.platform.shared.common.SqliteBusyRetry;
import com.aigc.platform.shared.context.UserContext;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Workspace Agent 状态机编排核心（可挂起 / 可恢复 / 权限审批 / 可选自动续跑）
 *
 * 状态流转：
 * RUNNING -> WAITING_USER_INPUT -> (submitAnswers) -> RUNNING
 * RUNNING -> WAITING_APPROVAL   -> (approve/reject) -> WAITING_JOBS / RUNNING
 * RUNNING -> WAITING_JOBS       -> (all jobs done)  -> AWAITING_REVIEW (default) / RUNNING (autoAdvance=true)
 * AWAITING_REVIEW -> (continue) -> RUNNING
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class AgentOrchestrator {

    private static final int MAX_STEPS_PER_RUN = 16;

    private final AgentSessionRepository sessionRepository;
    private final AgentRunRepository runRepository;
    private final AgentMessageRepository messageRepository;
    private final AgentContextBuilder contextBuilder;
    private final AgentLlmClient llmClient;
    private final AgentToolRegistry toolRegistry;
    private final AgentSseHub sseHub;
    private final TransactionTemplate transactionTemplate;
    private final SqliteBusyRetry sqliteBusyRetry;
    private final ObjectMapper objectMapper;

    private final ExecutorService loopExecutor = Executors.newFixedThreadPool(6, new java.util.concurrent.ThreadFactory() {
        private final AtomicInteger seq = new AtomicInteger(1);
        @Override
        public Thread newThread(Runnable r) {
            Thread t = new Thread(r, "agent-loop-" + seq.getAndIncrement());
            t.setDaemon(true);
            return t;
        }
    });

    /** 防止并行完成的异步媒体任务同时更新同一个 AgentRun */
    private final Map<Long, Object> runLocks = new ConcurrentHashMap<>();

    @EventListener(ApplicationReadyEvent.class)
    public void recoverInterruptedRuns() {
        try {
            List<AgentRun> stale = runRepository.findByStatusIn(List.of(AgentRun.Status.RUNNING));
            if (stale.isEmpty()) return;
            sqliteBusyRetry.executeVoid("agent.recover", () -> transactionTemplate.executeWithoutResult(st -> {
                for (AgentRun r : stale) {
                    r.setStatus(AgentRun.Status.FAILED);
                    r.setError("服务重启中断，可重新发送消息继续");
                    r.touch();
                    runRepository.save(r);
                }
            }));
            log.warn("Recovered {} stale RUNNING agent runs", stale.size());
        } catch (Exception e) {
            log.warn("Recover stale agent runs skipped: {}", e.getMessage());
        }
    }

    /* ==================== 会话管理 ==================== */

    public List<AgentSession> listOrCreateSessions(Long projectId, Long userId) {
        List<AgentSession> list = sessionRepository.findByProjectIdOrderByUpdatedAtDescIdDesc(projectId);
        if (!list.isEmpty()) return list;
        AgentSession created = createSession(projectId, userId, "导演协作");
        return List.of(created);
    }

    public AgentSession createSession(Long projectId, Long userId, String title) {
        return sqliteBusyRetry.execute("agent.create-session", () -> transactionTemplate.execute(st -> {
            AgentSession s = AgentSession.builder()
                    .projectId(projectId)
                    .userId(userId)
                    .title(title != null && !title.isBlank() ? title.trim() : "新对话")
                    .sessionKind("GENERAL")
                    .permissionMode(AgentSession.PermissionMode.ASK_BEFORE_GEN)
                    .autoAdvance(false)
                    .pinnedSkillsJson("[]")
                    .build();
            s = sessionRepository.save(s);
            messageRepository.save(AgentMessage.builder()
                    .sessionId(s.getId())
                    .role(AgentMessage.Role.ASSISTANT)
                    .contentText("嗨！我是你的导演协作 Agent：\n请直接描述创意想法，我会自动调用创作技能帮你<strong style=\"color: var(--ws-accent); font-weight: 600;\">建目录</strong>、<strong style=\"color: var(--ws-accent); font-weight: 600;\">写设定</strong>、<strong style=\"color: var(--ws-accent); font-weight: 600;\">编镜头</strong>与<strong style=\"color: var(--ws-accent); font-weight: 600;\">生成素材</strong>；")
                    .build());
            return s;
        }));
    }

    /**
     * 点击工作台资源触发预览：查找或自动创建系统默认「资源预览」普通会话，
     * 仅更新临时预览指针 previewNodeId（不写入任何消息记录，切换资源直接替换预览框；
     * 只有用户发起编辑对话时才留下真实对话历史）。
     */
    public Map<String, Object> openPreviewSession(Long projectId, Long userId, Long nodeId, String takeId) {
        if (nodeId == null || nodeId <= 0) {
            throw new BusinessException("INVALID", "无效的预览节点 ID");
        }
        return sqliteBusyRetry.execute("agent.open-preview", () -> transactionTemplate.execute(st -> {
            AgentSession session = sessionRepository
                    .findFirstByProjectIdAndSessionKindOrderByIdAsc(projectId, "PREVIEW")
                    .orElseGet(() -> sessionRepository.save(AgentSession.builder()
                            .projectId(projectId)
                            .userId(userId)
                            .title("资源预览")
                            .sessionKind("PREVIEW")
                            .previewNodeId(nodeId)
                            .permissionMode(AgentSession.PermissionMode.ASK_BEFORE_GEN)
                            .autoAdvance(false)
                            .pinnedSkillsJson("[]")
                            .build()));

            session.setPreviewNodeId(nodeId);
            session.touch();
            session = sessionRepository.save(session);

            List<AgentMessage> existing = messageRepository.findBySessionIdOrderByIdAsc(session.getId());
            AgentRun latestRun = runRepository.findFirstBySessionIdOrderByIdDesc(session.getId()).orElse(null);

            sseHub.emit(session.getId(), "preview_switched", Map.of(
                    "sessionId", session.getId(),
                    "nodeId", nodeId,
                    "takeId", takeId != null ? takeId : ""
            ));

            Map<String, Object> res = new LinkedHashMap<>();
            res.put("session", session);
            res.put("messages", existing);
            res.put("activeRun", latestRun);
            return res;
        }));
    }

    public AgentSession updateSession(Long projectId, Long sessionId, String title,
                                      AgentSession.PermissionMode permissionMode,
                                      String customPermsJson,
                                      Boolean autoAdvance,
                                      List<String> pinnedSkills) {
        return sqliteBusyRetry.execute("agent.update-session", () -> transactionTemplate.execute(st -> {
            AgentSession s = requireSession(projectId, sessionId);
            if (title != null && !title.isBlank()) s.setTitle(title.trim());
            if (permissionMode != null) s.setPermissionMode(permissionMode);
            if (customPermsJson != null) s.setCustomPermsJson(customPermsJson);
            if (autoAdvance != null) s.setAutoAdvance(autoAdvance);
            if (pinnedSkills != null) s.setPinnedSkillsJson(toJson(pinnedSkills));
            s.touch();
            return sessionRepository.save(s);
        }));
    }

    public void deleteSession(Long projectId, Long sessionId) {
        sqliteBusyRetry.executeVoid("agent.delete-session", () -> transactionTemplate.executeWithoutResult(st -> {
            AgentSession s = requireSession(projectId, sessionId);
            messageRepository.deleteBySessionId(s.getId());
            runRepository.deleteBySessionId(s.getId());
            sessionRepository.delete(s);
        }));
    }

    public Map<String, Object> getSessionDetail(Long projectId, Long sessionId) {
        AgentSession session = requireSession(projectId, sessionId);
        List<AgentMessage> messages = messageRepository.findBySessionIdOrderByIdAsc(sessionId);
        AgentRun latestRun = runRepository.findFirstBySessionIdOrderByIdDesc(sessionId).orElse(null);

        Map<String, Object> res = new LinkedHashMap<>();
        res.put("session", session);
        res.put("messages", messages);
        res.put("activeRun", latestRun);
        return res;
    }

    /* ==================== 发起用户轮次 ==================== */

    public AgentRun startTurn(Long projectId, Long sessionId, Long userId,
                              String text,
                              List<Map<String, Object>> refs,
                              List<String> pinnedSkillIds,
                              AgentSession.PermissionMode permissionMode,
                              Boolean autoAdvance) {
        if (text == null || text.isBlank()) {
            throw new BusinessException("EMPTY", "消息不能为空");
        }

        // 若同一会话有旧的活跃 RUNNING run，先拦截避免消息穿插
        List<AgentRun> running = runRepository.findBySessionIdAndStatusIn(sessionId, List.of(AgentRun.Status.RUNNING));
        if (!running.isEmpty()) {
            throw new BusinessException("RUN_BUSY", "当前会话正在执行中，请稍候或先点击停止");
        }

        AgentRun run = sqliteBusyRetry.execute("agent.start-turn", () -> transactionTemplate.execute(st -> {
            AgentSession s = requireSession(projectId, sessionId);
            if (permissionMode != null) s.setPermissionMode(permissionMode);
            if (autoAdvance != null) s.setAutoAdvance(autoAdvance);
            if (pinnedSkillIds != null) s.setPinnedSkillsJson(toJson(pinnedSkillIds));
            // 首次发消息时自动提炼普通会话标题（系统默认「资源预览」会话保留原名）
            if (!"PREVIEW".equalsIgnoreCase(s.getSessionKind())
                    && ("导演协作".equals(s.getTitle()) || s.getTitle().startsWith("新对话") || s.getTitle().startsWith("对话 "))) {
                String clean = text.trim().replaceAll("\\s+", " ");
                s.setTitle(clean.length() > 16 ? clean.substring(0, 16) + "…" : clean);
            }
            s.touch();
            sessionRepository.save(s);

            AgentRun r = runRepository.save(AgentRun.builder()
                    .sessionId(sessionId)
                    .projectId(projectId)
                    .userId(userId)
                    .status(AgentRun.Status.RUNNING)
                    .stepCount(0)
                    .cancelRequested(false)
                    .build());

            AgentMessage userMsg = messageRepository.save(AgentMessage.builder()
                    .sessionId(sessionId)
                    .runId(r.getId())
                    .role(AgentMessage.Role.USER)
                    .contentText(text.trim())
                    .refsJson(refs != null && !refs.isEmpty() ? toJson(refs) : "[]")
                    .build());

            sseHub.emit(sessionId, "user_message", Map.of(
                    "message", userMsg,
                    "runId", r.getId(),
                    "sessionTitle", s.getTitle()
            ));
            return r;
        }));

        scheduleLoop(run.getId(), userId);
        return run;
    }

    /* ==================== 人机交互恢复入口 ==================== */

    public AgentRun submitUserAnswers(Long projectId, Long runId, Long userId, Map<String, Object> answers) {
        AgentRun run = sqliteBusyRetry.execute("agent.answer", () -> transactionTemplate.execute(st -> {
            AgentRun r = requireRun(projectId, runId);
            if (r.getStatus() != AgentRun.Status.WAITING_USER_INPUT) {
                throw new BusinessException("INVALID_STATE", "当前任务不在等待回答状态");
            }
            Map<String, Object> pending = parseMap(r.getPendingActionJson());
            String toolCallId = String.valueOf(pending.getOrDefault("toolCallId", ""));
            Long cardMsgId = asLong(pending.get("cardMessageId"));

            // 更新持久化问题卡片为 ANSWERED
            if (cardMsgId != null) {
                messageRepository.findById(cardMsgId).ifPresent(m -> {
                    Map<String, Object> card = parseMap(m.getUiCardJson());
                    card.put("status", "ANSWERED");
                    card.put("answers", answers);
                    m.setUiCardJson(toJson(card));
                    messageRepository.save(m);
                    sseHub.emit(r.getSessionId(), "card_updated", Map.of("messageId", m.getId(), "uiCard", card));
                });
            }

            // 写入对应的 TOOL 结果消息
            messageRepository.save(AgentMessage.builder()
                    .sessionId(r.getSessionId())
                    .runId(r.getId())
                    .role(AgentMessage.Role.TOOL)
                    .toolCallId(toolCallId)
                    .toolName("ask_user_choices")
                    .contentText(toJson(Map.of("answered", true, "answers", answers)))
                    .build());

            r.setStatus(AgentRun.Status.RUNNING);
            r.setPendingActionJson(null);
            r.touch();
            return runRepository.save(r);
        }));

        sseHub.emit(run.getSessionId(), "run_status", Map.of("runId", run.getId(), "status", "RUNNING"));
        scheduleLoop(run.getId(), userId);
        return run;
    }

    @SuppressWarnings("unchecked")
    public AgentRun submitApproval(Long projectId, Long runId, Long userId,
                                   boolean approved,
                                   List<String> selectedItemIds,
                                   Map<String, String> modelOverrides,
                                   Map<String, Map<String, Object>> itemOverrides,
                                   String note) {
        AgentRun r = requireRun(projectId, runId);
        if (r.getStatus() != AgentRun.Status.WAITING_APPROVAL) {
            throw new BusinessException("INVALID_STATE", "当前任务不在等待审批状态");
        }
        AgentSession session = requireSession(projectId, r.getSessionId());
        Map<String, Object> pending = parseMap(r.getPendingActionJson());
        String toolCallId = String.valueOf(pending.getOrDefault("toolCallId", ""));
        String toolName = String.valueOf(pending.getOrDefault("toolName", "generate_image"));
        Long cardMsgId = asLong(pending.get("cardMessageId"));

        if (!approved) {
            AgentRun resumed = sqliteBusyRetry.execute("agent.reject-approval", () -> transactionTemplate.execute(st -> {
                if (cardMsgId != null) {
                    messageRepository.findById(cardMsgId).ifPresent(m -> {
                        Map<String, Object> card = parseMap(m.getUiCardJson());
                        card.put("status", "REJECTED");
                        m.setUiCardJson(toJson(card));
                        messageRepository.save(m);
                        sseHub.emit(r.getSessionId(), "card_updated", Map.of("messageId", m.getId(), "uiCard", card));
                    });
                }
                messageRepository.save(AgentMessage.builder()
                        .sessionId(r.getSessionId())
                        .runId(r.getId())
                        .role(AgentMessage.Role.TOOL)
                        .toolCallId(toolCallId)
                        .toolName(toolName)
                        .contentText(toJson(Map.of(
                                "approved", false,
                                "reason", note != null && !note.isBlank() ? note : "用户取消了本次生成，请询问是否需要修改参数或跳过"
                        )))
                        .build());
                r.setStatus(AgentRun.Status.RUNNING);
                r.setPendingActionJson(null);
                r.touch();
                return runRepository.save(r);
            }));
            sseHub.emit(r.getSessionId(), "run_status", Map.of("runId", r.getId(), "status", "RUNNING"));
            scheduleLoop(resumed.getId(), userId);
            return resumed;
        }

        // 筛选被勾选的条目 + 应用用户临时改选的模型
        List<Map<String, Object>> allItems = pending.get("items") instanceof List<?> list
                ? list.stream().map(x -> (Map<String, Object>) new LinkedHashMap<>((Map<String, Object>) x)).toList()
                : List.of();
        List<Map<String, Object>> chosen = new ArrayList<>();
        Set<String> selectedSet = selectedItemIds != null && !selectedItemIds.isEmpty()
                ? new HashSet<>(selectedItemIds) : null;
        for (Map<String, Object> item : allItems) {
            String itemId = String.valueOf(item.get("itemId"));
            if (selectedSet != null && !selectedSet.contains(itemId)) continue;
            if (modelOverrides != null && modelOverrides.containsKey(itemId)) {
                item.put("model", modelOverrides.get(itemId));
            }
            chosen.add(item);
        }
        if (chosen.isEmpty()) {
            throw new BusinessException("EMPTY_SELECTION", "请至少勾选 1 个生成任务");
        }

        // 应用用户在审批卡里改过的提示词/画幅/清晰度/时长/数量，并按最终参数重新计价
        int finalTotalCredits = toolRegistry.applyItemOverridesAndReprice(chosen, itemOverrides);

        // 投递异步任务（在事务外调用，内部自带短事务）
        Map<String, Object> batchCard = toolRegistry.dispatchGenerationBatch(session, r, toolCallId, toolName, chosen);
        // 用户在审批卡底部写的补充说明：随批次挂起上下文保存，整批完成时一并回传给 Agent
        if (note != null && !note.isBlank()) {
            batchCard.put("userNote", note.trim());
        }

        AgentRun updated = sqliteBusyRetry.execute("agent.approve-dispatch", () -> transactionTemplate.execute(st -> {
            if (cardMsgId != null) {
                messageRepository.findById(cardMsgId).ifPresent(m -> {
                    Map<String, Object> card = parseMap(m.getUiCardJson());
                    card.put("status", "APPROVED");
                    card.put("items", chosen);
                    card.put("totalCredits", finalTotalCredits);
                    m.setUiCardJson(toJson(card));
                    messageRepository.save(m);
                    sseHub.emit(r.getSessionId(), "card_updated", Map.of("messageId", m.getId(), "uiCard", card));
                });
            }
            AgentMessage batchMsg = messageRepository.save(AgentMessage.builder()
                    .sessionId(r.getSessionId())
                    .runId(r.getId())
                    .role(AgentMessage.Role.ASSISTANT)
                    .contentText("")
                    .uiCardJson(toJson(batchCard))
                    .build());

            batchCard.put("cardMessageId", batchMsg.getId());
            r.setStatus(AgentRun.Status.WAITING_JOBS);
            r.setPendingActionJson(toJson(batchCard));
            r.touch();
            return runRepository.save(r);
        }));

        sseHub.emit(r.getSessionId(), "workspace_mutated", Map.of("projectId", projectId));
        sseHub.emit(r.getSessionId(), "jobs_dispatched", Map.of(
                "runId", r.getId(),
                "messageId", batchCard.get("cardMessageId"),
                "uiCard", batchCard
        ));
        return updated;
    }

    public AgentRun continueAfterReview(Long projectId, Long runId, Long userId, String feedback) {
        AgentRun run = sqliteBusyRetry.execute("agent.continue-review", () -> transactionTemplate.execute(st -> {
            AgentRun r = requireRun(projectId, runId);
            if (r.getStatus() != AgentRun.Status.AWAITING_REVIEW) {
                throw new BusinessException("INVALID_STATE", "当前不在成果验收等待状态");
            }
            Map<String, Object> pending = parseMap(r.getPendingActionJson());
            Long reviewMsgId = asLong(pending.get("reviewMessageId"));
            if (reviewMsgId != null) {
                messageRepository.findById(reviewMsgId).ifPresent(m -> {
                    Map<String, Object> card = parseMap(m.getUiCardJson());
                    card.put("status", "CONFIRMED");
                    m.setUiCardJson(toJson(card));
                    messageRepository.save(m);
                    sseHub.emit(r.getSessionId(), "card_updated", Map.of("messageId", m.getId(), "uiCard", card));
                });
            }
            String msg = (feedback != null && !feedback.isBlank())
                    ? "用户已验收本批次成果，并补充要求：" + feedback.trim()
                    : "用户已验收本批次生成成果并确认满意，请推进执行下一阶段计划。";
            messageRepository.save(AgentMessage.builder()
                    .sessionId(r.getSessionId())
                    .runId(r.getId())
                    .role(AgentMessage.Role.SYSTEM_EVENT)
                    .contentText(msg)
                    .build());

            r.setStatus(AgentRun.Status.RUNNING);
            r.setPendingActionJson(null);
            r.touch();
            return runRepository.save(r);
        }));

        sseHub.emit(run.getSessionId(), "run_status", Map.of("runId", run.getId(), "status", "RUNNING"));
        scheduleLoop(run.getId(), userId);
        return run;
    }

    public void cancelRun(Long projectId, Long runId) {
        sqliteBusyRetry.executeVoid("agent.cancel", () -> transactionTemplate.executeWithoutResult(st -> {
            AgentRun r = requireRun(projectId, runId);
            r.setCancelRequested(true);
            if (r.getStatus() != AgentRun.Status.COMPLETED && r.getStatus() != AgentRun.Status.FAILED) {
                r.setStatus(AgentRun.Status.CANCELLED);
                r.setPendingActionJson(null);
                r.touch();
                runRepository.save(r);
                sseHub.emit(r.getSessionId(), "run_done", Map.of("runId", r.getId(), "status", "CANCELLED"));
            }
        }));
    }

    /* ==================== 异步媒体生成任务完成回调 ==================== */

    @EventListener
    @SuppressWarnings("unchecked")
    public void onWorkspaceJobCompleted(WorkspaceJobCompletedEvent ev) {
        if (ev.sessionId() != null) {
            sseHub.emit(ev.sessionId(), "workspace_mutated", Map.of(
                    "projectId", ev.projectId(),
                    "nodeId", ev.workspaceNodeId(),
                    "jobId", ev.jobId()
            ));
        }
        if (ev.agentRunId() == null) return;

        Object lock = runLocks.computeIfAbsent(ev.agentRunId(), k -> new Object());
        boolean shouldAutoResume = false;
        Long resumeUserId = null;

        synchronized (lock) {
            AgentRun run = runRepository.findById(ev.agentRunId()).orElse(null);
            if (run == null || run.getStatus() != AgentRun.Status.WAITING_JOBS) {
                return;
            }
            AgentSession session = sessionRepository.findById(run.getSessionId()).orElse(null);
            if (session == null) return;

            Map<String, Object> batch = parseMap(run.getPendingActionJson());
            List<Map<String, Object>> jobs = batch.get("jobs") instanceof List<?> l
                    ? l.stream().map(x -> new LinkedHashMap<String, Object>((Map<String, Object>) x)).collect(java.util.stream.Collectors.toList())
                    : new ArrayList<>();

            int completed = 0;
            int failed = 0;
            for (Map<String, Object> j : jobs) {
                Long jid = asLong(j.get("jobId"));
                if (Objects.equals(jid, ev.jobId())) {
                    j.put("status", ev.succeeded() ? "SUCCEEDED" : "FAILED");
                    if (ev.fileRef() != null && !ev.fileRef().isBlank()) {
                        j.put("fileRef", ev.fileRef());
                        j.put("url", "/api/files/" + ev.fileRef());
                    }
                    if (ev.error() != null && !ev.error().isBlank()) {
                        j.put("error", ev.error());
                    }
                }
                String st = String.valueOf(j.get("status"));
                if ("SUCCEEDED".equals(st)) completed++;
                else if ("FAILED".equals(st)) failed++;
            }

            batch.put("jobs", jobs);
            batch.put("completed", completed);
            batch.put("failed", failed);
            int total = jobs.size();
            boolean allDone = (completed + failed) >= total && total > 0;
            Long batchMsgId = asLong(batch.get("cardMessageId"));

            int finalCompleted = completed;
            int finalFailed = failed;

            sqliteBusyRetry.executeVoid("agent.job-progress", () -> transactionTemplate.executeWithoutResult(tx -> {
                if (batchMsgId != null) {
                    messageRepository.findById(batchMsgId).ifPresent(m -> {
                        m.setUiCardJson(toJson(batch));
                        messageRepository.save(m);
                        sseHub.emit(run.getSessionId(), "job_updated", Map.of(
                                "runId", run.getId(),
                                "messageId", m.getId(),
                                "uiCard", batch
                        ));
                    });
                }

                if (!allDone) {
                    run.setPendingActionJson(toJson(batch));
                    run.touch();
                    runRepository.save(run);
                    return;
                }

                // 整批任务全部终态：写入对应 TOOL 结果消息
                String toolCallId = String.valueOf(batch.getOrDefault("toolCallId", ""));
                String toolName = String.valueOf(batch.getOrDefault("toolName", "generate_image"));
                Map<String, Object> summary = new LinkedHashMap<>();
                summary.put("batch_finished", true);
                summary.put("total", total);
                summary.put("succeeded", finalCompleted);
                summary.put("failed", finalFailed);
                summary.put("results", jobs);
                Object userNote = batch.get("userNote");
                if (userNote instanceof String s && !s.isBlank()) {
                    summary.put("user_note", s.trim());
                }

                messageRepository.save(AgentMessage.builder()
                        .sessionId(run.getSessionId())
                        .runId(run.getId())
                        .role(AgentMessage.Role.TOOL)
                        .toolCallId(toolCallId)
                        .toolName(toolName)
                        .contentText(toJson(summary))
                        .build());

                if (Boolean.TRUE.equals(session.getAutoAdvance())) {
                    // 自动推进模式：恢复 RUNNING
                    run.setStatus(AgentRun.Status.RUNNING);
                    run.setPendingActionJson(null);
                    run.touch();
                    runRepository.save(run);
                } else {
                    // 默认人工把关模式：生成成果验收卡，等用户看图打星后点「继续下一步」
                    Map<String, Object> reviewCard = new LinkedHashMap<>();
                    reviewCard.put("cardType", "review_ready");
                    reviewCard.put("runId", run.getId());
                    reviewCard.put("status", "PENDING");
                    reviewCard.put("total", total);
                    reviewCard.put("succeeded", finalCompleted);
                    reviewCard.put("failed", finalFailed);
                    reviewCard.put("items", jobs);

                    AgentMessage reviewMsg = messageRepository.save(AgentMessage.builder()
                            .sessionId(run.getSessionId())
                            .runId(run.getId())
                            .role(AgentMessage.Role.ASSISTANT)
                            .contentText("本批次生成已完成（成功 " + finalCompleted + "/" + total
                                    + (finalFailed > 0 ? "，失败 " + finalFailed : "")
                                    + "），产物已自动回写至工作台对应节点。你可以先在画布或列表查看并标星定稿，满意后点击下方「继续下一步」。")
                            .uiCardJson(toJson(reviewCard))
                            .build());

                    Map<String, Object> pendingReview = new LinkedHashMap<>();
                    pendingReview.put("reviewMessageId", reviewMsg.getId());
                    run.setStatus(AgentRun.Status.AWAITING_REVIEW);
                    run.setPendingActionJson(toJson(pendingReview));
                    run.touch();
                    runRepository.save(run);

                    sseHub.emit(run.getSessionId(), "review_ready", Map.of(
                            "runId", run.getId(),
                            "message", reviewMsg,
                            "uiCard", reviewCard
                    ));
                }
            }));

            if (allDone && Boolean.TRUE.equals(session.getAutoAdvance())) {
                shouldAutoResume = true;
                resumeUserId = run.getUserId();
            }
        }

        if (shouldAutoResume && resumeUserId != null) {
            sseHub.emit(ev.sessionId(), "run_status", Map.of("runId", ev.agentRunId(), "status", "RUNNING"));
            scheduleLoop(ev.agentRunId(), resumeUserId);
        }
    }

    /* ==================== 核心 ReAct 执行循环 ==================== */

    private void scheduleLoop(Long runId, Long userId) {
        loopExecutor.submit(() -> {
            UserContext.setUserId(userId);
            try {
                executeLoop(runId);
            } catch (Throwable t) {
                log.error("Agent loop uncaught error (run={}): {}", runId, t.getMessage(), t);
                failRun(runId, t.getMessage() != null ? t.getMessage() : "内部执行异常");
            } finally {
                UserContext.clear();
            }
        });
    }

    private void executeLoop(Long runId) {
        List<Map<String, Object>> toolSchemas = toolRegistry.getToolSchemas();

        while (true) {
            AgentRun run = runRepository.findById(runId).orElse(null);
            if (run == null || run.getStatus() != AgentRun.Status.RUNNING || Boolean.TRUE.equals(run.getCancelRequested())) {
                return;
            }
            if (run.getStepCount() >= MAX_STEPS_PER_RUN) {
                completeRunWithNote(run, "已达到单轮最大编排步数上限，请查看当前工作台产出并指示下一步。");
                return;
            }

            AgentSession session = sessionRepository.findById(run.getSessionId()).orElse(null);
            if (session == null) return;

            List<AgentMessage> history = messageRepository.findBySessionIdOrderByIdAsc(session.getId());
            List<Map<String, Object>> messages = contextBuilder.buildMessages(session, history);

            Long sid = session.getId();
            int nextStep = run.getStepCount() + 1;
            sseHub.emit(sid, "step_start", Map.of("runId", runId, "step", nextStep));

            // 1. 事务外流式调用 DeepSeek V4.1 Flash
            AgentLlmClient.StreamResult result;
            try {
                result = llmClient.streamChat(
                        messages,
                        toolSchemas,
                        new AgentLlmClient.StreamListener() {
                            @Override
                            public void onThinkingDelta(String delta) {
                                sseHub.emit(sid, "thinking_delta", Map.of("runId", runId, "delta", delta));
                            }
                            @Override
                            public void onTextDelta(String delta) {
                                sseHub.emit(sid, "text_delta", Map.of("runId", runId, "delta", delta));
                            }
                            @Override
                            public void onToolCallStart(String id, String name) {
                                sseHub.emit(sid, "tool_start", Map.of("runId", runId, "toolCallId", id, "name", name));
                            }
                        },
                        () -> runRepository.findById(runId).map(r -> Boolean.TRUE.equals(r.getCancelRequested())).orElse(true)
                );
            } catch (Exception e) {
                failRun(runId, e.getMessage());
                return;
            }

            if ("cancelled".equals(result.finishReason())) {
                return;
            }

            // 2. 短事务落库 Assistant 消息 + 递增步数
            List<Map<String, Object>> rawToolCalls = result.toolCalls().stream()
                    .map(tc -> Map.<String, Object>of(
                            "id", tc.id(),
                            "type", "function",
                            "function", Map.of("name", tc.name(), "arguments", tc.arguments())
                    )).toList();

            AgentMessage assistantMsg = sqliteBusyRetry.execute("agent.save-assistant", () -> transactionTemplate.execute(st -> {
                AgentRun latest = runRepository.findById(runId).orElseThrow();
                latest.setStepCount(latest.getStepCount() + 1);
                latest.touch();
                runRepository.save(latest);

                return messageRepository.save(AgentMessage.builder()
                        .sessionId(sid)
                        .runId(runId)
                        .role(AgentMessage.Role.ASSISTANT)
                        .contentText(result.content())
                        .reasoningContent(result.reasoningContent())
                        .toolCallsJson(rawToolCalls.isEmpty() ? null : toJson(rawToolCalls))
                        .build());
            }));

            sseHub.emit(sid, "assistant_message", Map.of("runId", runId, "message", assistantMsg));

            // 3. 若无工具调用，本轮自然完成
            if (result.toolCalls().isEmpty()) {
                sqliteBusyRetry.executeVoid("agent.complete", () -> transactionTemplate.executeWithoutResult(st -> {
                    AgentRun latest = runRepository.findById(runId).orElse(null);
                    if (latest != null && latest.getStatus() == AgentRun.Status.RUNNING) {
                        latest.setStatus(AgentRun.Status.COMPLETED);
                        latest.touch();
                        runRepository.save(latest);
                    }
                }));
                sseHub.emit(sid, "run_done", Map.of("runId", runId, "status", "COMPLETED"));
                return;
            }

            // 4. 顺序执行本轮工具调用（遇交互/审批/异步生成立即优雅挂起）
            List<AgentLlmClient.ToolCall> calls = result.toolCalls();
            for (int i = 0; i < calls.size(); i++) {
                AgentLlmClient.ToolCall tc = calls.get(i);
                AgentToolRegistry.ToolOutcome outcome = toolRegistry.execute(session, run, tc);

                if (outcome.kind() == AgentToolRegistry.OutcomeKind.COMPLETED) {
                    AgentMessage toolMsg = sqliteBusyRetry.execute("agent.save-tool", () -> transactionTemplate.execute(st -> {
                        if (outcome.planSteps() != null) {
                            AgentRun latest = runRepository.findById(runId).orElseThrow();
                            latest.setPlanJson(toJson(outcome.planSteps()));
                            latest.touch();
                            runRepository.save(latest);
                        }
                        return messageRepository.save(AgentMessage.builder()
                                .sessionId(sid)
                                .runId(runId)
                                .role(AgentMessage.Role.TOOL)
                                .toolCallId(tc.id())
                                .toolName(tc.name())
                                .contentText(outcome.resultJson())
                                .build());
                    }));

                    sseHub.emit(sid, "tool_result", Map.of(
                            "runId", runId,
                            "toolCallId", tc.id(),
                            "name", tc.name(),
                            "message", toolMsg,
                            "mutated", outcome.workspaceMutated()
                    ));
                    if (outcome.planSteps() != null) {
                        sseHub.emit(sid, "plan_updated", Map.of("runId", runId, "steps", outcome.planSteps()));
                    }
                    if (outcome.workspaceMutated()) {
                        sseHub.emit(sid, "workspace_mutated", Map.of("projectId", session.getProjectId()));
                    }
                    continue;
                }

                // 遇到需要暂停的结局：先把同轮剩余未执行的 tool_calls 补齐占位 tool_result，防止 OpenAI 消息链断层
                List<AgentLlmClient.ToolCall> skippedCalls = calls.subList(i + 1, calls.size());
                Map<String, Object> pauseCard = new LinkedHashMap<>(outcome.pausePayload());

                AgentRun.Status nextStatus = switch (outcome.kind()) {
                    case NEED_USER_INPUT -> AgentRun.Status.WAITING_USER_INPUT;
                    case NEED_APPROVAL -> AgentRun.Status.WAITING_APPROVAL;
                    case DISPATCHED_JOBS -> AgentRun.Status.WAITING_JOBS;
                    default -> AgentRun.Status.RUNNING;
                };

                String sseEvent = switch (outcome.kind()) {
                    case NEED_USER_INPUT -> "ask_user";
                    case NEED_APPROVAL -> "approval_required";
                    case DISPATCHED_JOBS -> "jobs_dispatched";
                    default -> "run_status";
                };

                AgentMessage cardMsg = sqliteBusyRetry.execute("agent.pause", () -> transactionTemplate.execute(st -> {
                    for (AgentLlmClient.ToolCall skipped : skippedCalls) {
                        messageRepository.save(AgentMessage.builder()
                                .sessionId(sid)
                                .runId(runId)
                                .role(AgentMessage.Role.TOOL)
                                .toolCallId(skipped.id())
                                .toolName(skipped.name())
                                .contentText("{\"skipped\":true,\"reason\":\"流程因前序交互/审批/异步任务暂停，恢复后按需重新调用\"}")
                                .build());
                    }

                    AgentMessage cm = messageRepository.save(AgentMessage.builder()
                            .sessionId(sid)
                            .runId(runId)
                            .role(AgentMessage.Role.ASSISTANT)
                            .contentText("")
                            .uiCardJson(toJson(pauseCard))
                            .build());

                    pauseCard.put("cardMessageId", cm.getId());

                    AgentRun latest = runRepository.findById(runId).orElseThrow();
                    latest.setStatus(nextStatus);
                    latest.setPendingActionJson(toJson(pauseCard));
                    latest.touch();
                    runRepository.save(latest);
                    return cm;
                }));

                if (outcome.workspaceMutated()) {
                    sseHub.emit(sid, "workspace_mutated", Map.of("projectId", session.getProjectId()));
                }
                sseHub.emit(sid, sseEvent, Map.of(
                        "runId", runId,
                        "messageId", cardMsg.getId(),
                        "message", cardMsg,
                        "uiCard", pauseCard
                ));
                return;
            }
        }
    }

    private void completeRunWithNote(AgentRun run, String note) {
        AgentMessage msg = sqliteBusyRetry.execute("agent.cap-complete", () -> transactionTemplate.execute(st -> {
            AgentRun latest = runRepository.findById(run.getId()).orElseThrow();
            latest.setStatus(AgentRun.Status.COMPLETED);
            latest.touch();
            runRepository.save(latest);
            return messageRepository.save(AgentMessage.builder()
                    .sessionId(run.getSessionId())
                    .runId(run.getId())
                    .role(AgentMessage.Role.ASSISTANT)
                    .contentText(note)
                    .build());
        }));
        sseHub.emit(run.getSessionId(), "assistant_message", Map.of("runId", run.getId(), "message", msg));
        sseHub.emit(run.getSessionId(), "run_done", Map.of("runId", run.getId(), "status", "COMPLETED"));
    }

    private void failRun(Long runId, String errorMsg) {
        String cleanErr = errorMsg != null && !errorMsg.isBlank() ? errorMsg : "未知错误";
        AgentRun run = sqliteBusyRetry.execute("agent.fail", () -> transactionTemplate.execute(st -> {
            AgentRun r = runRepository.findById(runId).orElse(null);
            if (r == null) return null;
            r.setStatus(AgentRun.Status.FAILED);
            r.setError(cleanErr);
            r.setPendingActionJson(null);
            r.touch();
            return runRepository.save(r);
        }));
        if (run != null) {
            sseHub.emit(run.getSessionId(), "run_error", Map.of("runId", runId, "error", cleanErr));
        }
    }

    private AgentSession requireSession(Long projectId, Long sessionId) {
        return sessionRepository.findByIdAndProjectId(sessionId, projectId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "会话不存在: " + sessionId));
    }

    private AgentRun requireRun(Long projectId, Long runId) {
        AgentRun r = runRepository.findById(runId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "任务不存在: " + runId));
        if (!Objects.equals(r.getProjectId(), projectId)) {
            throw new BusinessException("FORBIDDEN", "无权访问该任务");
        }
        return r;
    }

    private Map<String, Object> parseMap(String json) {
        if (json == null || json.isBlank()) return new LinkedHashMap<>();
        try { return objectMapper.readValue(json, new TypeReference<>() {}); }
        catch (Exception e) { return new LinkedHashMap<>(); }
    }

    private String toJson(Object obj) {
        try { return objectMapper.writeValueAsString(obj); }
        catch (Exception e) { return "{}"; }
    }

    private static Long asLong(Object o) {
        if (o instanceof Number n) return n.longValue();
        if (o != null) {
            try { return Long.parseLong(o.toString()); } catch (Exception ignored) {}
        }
        return null;
    }
}
