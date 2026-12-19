package com.aigc.platform.agent;

import com.aigc.platform.shared.common.BusinessException;
import com.aigc.platform.shared.common.SqliteBusyRetry;
import com.aigc.platform.shared.context.UserContext;
import com.aigc.platform.shared.storage.AssetStorage;
import com.aigc.platform.skills.SkillLibraryItem;
import com.aigc.platform.skills.SkillLibraryRepository;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.data.domain.PageRequest;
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

    private static final int MAX_STEPS_PER_RUN = 28;

    private final AgentSessionRepository sessionRepository;
    private final AgentRunRepository runRepository;
    private final AgentMessageRepository messageRepository;
    private final AgentContextBuilder contextBuilder;
    private final AgentLlmClient llmClient;
    private final AgentToolRegistry toolRegistry;
    private final AgentSseHub sseHub;
    private final VisualReferenceSearchService visualReferenceSearchService;
    private final VisualReferenceVlmService visualReferenceVlmService;
    private final SkillLibraryRepository skillLibraryRepository;
    private final AssetStorage assetStorage;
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
                              Boolean autoAdvance,
                              List<String> allowedModelIds) {
        if (text == null || text.isBlank()) {
            throw new BusinessException("EMPTY", "消息不能为空");
        }

        // 若同一会话有旧的活跃 RUNNING run，先拦截避免消息穿插
        List<AgentRun> running = runRepository.findBySessionIdAndStatusIn(sessionId, List.of(AgentRun.Status.RUNNING));
        if (!running.isEmpty()) {
            throw new BusinessException("RUN_BUSY", "当前会话正在执行中，请稍候或先点击停止");
        }

        // 若用户直接输入「/技能名 ...」而非点选胶囊，自动匹配预载，省掉首轮 2 次 search/load 往返
        List<String> resolvedSkillIds = resolveSlashAutoPin(pinnedSkillIds, text);

        AgentRun run = sqliteBusyRetry.execute("agent.start-turn", () -> transactionTemplate.execute(st -> {
            // 若存在待确认的问答/选图/审批/验收卡，用户改发新消息时先优雅收口旧卡片并补齐悬空 tool_calls，杜绝 HTTP 400
            closePendingWaitingRuns(sessionId);

            AgentSession s = requireSession(projectId, sessionId);
            if (permissionMode != null) s.setPermissionMode(permissionMode);
            if (autoAdvance != null) s.setAutoAdvance(autoAdvance);
            // 仅在显式携带非空技能列表时更新，避免后续追问轮次意外清空会话已挂载的技能
            if (resolvedSkillIds != null && !resolvedSkillIds.isEmpty()) {
                s.setPinnedSkillsJson(toJson(resolvedSkillIds));
            }
            // 勾选的可用模型随轮次落库：Agent 的模型清单与文档内容都以它为准
            if (allowedModelIds != null) s.setAllowedModelsJson(toJson(allowedModelIds));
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

    /**
     * 若用户消息以「/技能关键词」开头但未显式 pin 技能，自动查库预载最匹配的技能（0 LLM 轮次开销）
     */
    private List<String> resolveSlashAutoPin(List<String> explicitPinned, String text) {
        if (explicitPinned != null && !explicitPinned.isEmpty()) {
            return explicitPinned;
        }
        if (text == null) return explicitPinned;
        String trimmed = text.trim();
        if (!trimmed.startsWith("/") || trimmed.length() < 2) {
            return explicitPinned;
        }
        String afterSlash = trimmed.substring(1).trim();
        String firstToken = afterSlash.split("[\\s，,。；;:：]+", 2)[0].trim();
        if (firstToken.length() < 2 || firstToken.length() > 32) {
            return explicitPinned;
        }
        try {
            List<SkillLibraryItem> hits = skillLibraryRepository
                    .search(firstToken, "", PageRequest.of(0, 5))
                    .getContent();
            String low = firstToken.toLowerCase(Locale.ROOT);
            for (SkillLibraryItem s : hits) {
                String name = s.getName() != null ? s.getName().toLowerCase(Locale.ROOT) : "";
                if (name.startsWith(low) || name.contains(low)) {
                    log.info("Auto-pinned slash skill from user text: /{} -> {} ({})", firstToken, s.getName(), s.getExternalId());
                    return List.of(s.getExternalId());
                }
            }
        } catch (Exception e) {
            log.debug("Slash skill auto-pin skipped: {}", e.getMessage());
        }
        return explicitPinned;
    }

    /**
     * 用户在等待交互/审批/验收卡时直接通过输入框发送新指令：优雅关闭旧等待态并补全悬空 tool_calls
     */
    private void closePendingWaitingRuns(Long sessionId) {
        List<AgentRun> waitingRuns = runRepository.findBySessionIdAndStatusIn(
                sessionId,
                List.of(AgentRun.Status.WAITING_USER_INPUT, AgentRun.Status.WAITING_APPROVAL, AgentRun.Status.AWAITING_REVIEW)
        );
        for (AgentRun old : waitingRuns) {
            Map<String, Object> pending = parseMap(old.getPendingActionJson());
            String cardType = String.valueOf(pending.getOrDefault("cardType", ""));
            String toolCallId = String.valueOf(pending.getOrDefault("toolCallId", ""));
            String toolName = String.valueOf(pending.getOrDefault("toolName",
                    "ask_user".equals(cardType) ? "ask_user_choices"
                            : "visual_choice".equals(cardType) ? "propose_visual_references" : "generate_image"));
            Long cardMsgId = asLong(pending.get("cardMessageId"));
            if (cardMsgId == null) cardMsgId = asLong(pending.get("reviewMessageId"));

            if (cardMsgId != null) {
                messageRepository.findById(cardMsgId).ifPresent(m -> {
                    Map<String, Object> card = parseMap(m.getUiCardJson());
                    if ("PENDING".equals(String.valueOf(card.get("status")))) {
                        if ("approval".equals(cardType)) {
                            card.put("status", "REJECTED");
                        } else if ("review_ready".equals(String.valueOf(card.get("cardType")))) {
                            card.put("status", "CONFIRMED");
                        } else {
                            card.put("status", "SUPERSEDED");
                            card.put("supersededNote", "已改用对话补充说明");
                        }
                        m.setUiCardJson(toJson(card));
                        messageRepository.save(m);
                        sseHub.emit(sessionId, "card_updated", Map.of("messageId", m.getId(), "uiCard", card));
                    }
                });
            }

            if ((old.getStatus() == AgentRun.Status.WAITING_USER_INPUT || old.getStatus() == AgentRun.Status.WAITING_APPROVAL)
                    && !toolCallId.isBlank()) {
                messageRepository.save(AgentMessage.builder()
                        .sessionId(sessionId)
                        .runId(old.getId())
                        .role(AgentMessage.Role.TOOL)
                        .toolCallId(toolCallId)
                        .toolName(toolName)
                        .contentText(toJson(Map.of(
                                "interrupted_by_user_message", true,
                                "reason", "用户未操作该交互卡，而是直接发送了新的文字指令，请直接以用户最新消息为准继续"
                        )))
                        .build());
            }

            old.setStatus(AgentRun.Status.CANCELLED);
            old.setPendingActionJson(null);
            old.touch();
            runRepository.save(old);
        }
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
        emitActivity(run.getSessionId(), run.getId(), "已收到你的规格确认，正在推进下一步…");
        scheduleLoop(run.getId(), userId);
        return run;
    }

    /**
     * 视觉选型卡「换一批」（0 积分、不消耗 LLM 轮次，自动避开已展示过的候选图）
     */
    @SuppressWarnings("unchecked")
    public Map<String, Object> refreshVisualReferences(Long projectId, Long runId) {
        AgentRun r = requireRun(projectId, runId);
        if (r.getStatus() != AgentRun.Status.WAITING_USER_INPUT) {
            throw new BusinessException("INVALID_STATE", "当前任务不在等待选择视觉参考状态");
        }
        Map<String, Object> pending = parseMap(r.getPendingActionJson());
        if (!"visual_choice".equals(String.valueOf(pending.get("cardType")))) {
            throw new BusinessException("INVALID_CARD", "当前挂起卡片不是视觉参考选型卡");
        }

        int nextPage = (pending.get("page") instanceof Number n ? n.intValue() : 0) + 1;
        if (nextPage > 3) {
            throw new BusinessException("REFRESH_LIMIT", "该维度已免费生成 4 批概念草稿，请选最接近的一张并在下方补充微调意见，或上传自有参考图");
        }
        String aspectHint = String.valueOf(pending.getOrDefault("aspectHint", "landscape"));
        Set<String> seenUrls = new LinkedHashSet<>();
        if (pending.get("seenUrls") instanceof List<?> sl) {
            for (Object item : sl) {
                if (item != null && !item.toString().isBlank()) seenUrls.add(item.toString());
            }
        }

        List<VisualReferenceSearchService.DirectionInput> dirs = new ArrayList<>();
        if (pending.get("options") instanceof List<?> optList) {
            int idx = 1;
            for (Object o : optList) {
                if (!(o instanceof Map<?, ?> om)) continue;
                String id = String.valueOf(om.get("id") != null ? om.get("id") : ("dir-" + idx));
                String label = String.valueOf(om.get("label") != null ? om.get("label") : ("方向 " + idx));
                String summary = String.valueOf(om.get("summary") != null ? om.get("summary") : "");
                String query = String.valueOf(om.get("searchQuery") != null ? om.get("searchQuery") : label);
                String fallbackZh = om.get("fallbackQueryZh") != null ? om.get("fallbackQueryZh").toString() : "";
                List<String> tags = om.get("visualTags") instanceof List<?> tl
                        ? tl.stream().map(String::valueOf).toList() : List.of();
                String prevOrig = om.get("originalUrl") != null ? om.get("originalUrl").toString() : "";
                String prevRef = om.get("fileRef") != null ? om.get("fileRef").toString() : "";
                if (!prevOrig.isBlank()) seenUrls.add(prevOrig);
                if (!prevRef.isBlank()) seenUrls.add(prevRef);
                dirs.add(new VisualReferenceSearchService.DirectionInput(id, label, summary, query, tags, fallbackZh));
                idx++;
            }
        }

        // 草稿模式走渐进式推图：立即返回骨架态并后台逐张生成、实时推送，0 卡顿
        if (visualReferenceSearchService.isDraftMode()) {
            List<Map<String, Object>> pendingOptions = visualReferenceSearchService.buildPendingDraftOptions(dirs);
            pending.put("page", nextPage);
            pending.put("options", pendingOptions);
            pending.put("progressiveDraft", true);
            Long cardMsgId = asLong(pending.get("cardMessageId"));

            sqliteBusyRetry.executeVoid("agent.refresh-visual-ref-init", () -> transactionTemplate.executeWithoutResult(st -> {
                AgentRun latest = requireRun(projectId, runId);
                if (latest.getStatus() != AgentRun.Status.WAITING_USER_INPUT) return;
                latest.setPendingActionJson(toJson(pending));
                latest.touch();
                runRepository.save(latest);

                if (cardMsgId != null) {
                    messageRepository.findById(cardMsgId).ifPresent(m -> {
                        m.setUiCardJson(toJson(pending));
                        messageRepository.save(m);
                        sseHub.emit(latest.getSessionId(), "card_updated", Map.of("messageId", m.getId(), "uiCard", pending));
                    });
                }
            }));

            launchProgressiveDrafts(projectId, runId, r.getSessionId(), cardMsgId, dirs, aspectHint, nextPage);
            return pending;
        }

        // 搜索模式：在事务外执行网络检索（遵守 SQLite WAL 短事务纪律）
        List<Map<String, Object>> refreshedOptions = visualReferenceSearchService.searchForDirections(
                projectId, dirs, aspectHint, nextPage, seenUrls);

        for (Map<String, Object> opt : refreshedOptions) {
            String orig = String.valueOf(opt.getOrDefault("originalUrl", ""));
            String ref = String.valueOf(opt.getOrDefault("fileRef", ""));
            if (!orig.isBlank()) seenUrls.add(orig);
            else if (!ref.isBlank()) seenUrls.add(ref);
        }

        pending.put("page", nextPage);
        pending.put("options", refreshedOptions);
        pending.put("seenUrls", new ArrayList<>(seenUrls));
        Long cardMsgId = asLong(pending.get("cardMessageId"));

        sqliteBusyRetry.executeVoid("agent.refresh-visual-ref", () -> transactionTemplate.executeWithoutResult(st -> {
            AgentRun latest = requireRun(projectId, runId);
            if (latest.getStatus() != AgentRun.Status.WAITING_USER_INPUT) return;
            latest.setPendingActionJson(toJson(pending));
            latest.touch();
            runRepository.save(latest);

            if (cardMsgId != null) {
                messageRepository.findById(cardMsgId).ifPresent(m -> {
                    m.setUiCardJson(toJson(pending));
                    messageRepository.save(m);
                    sseHub.emit(latest.getSessionId(), "card_updated", Map.of("messageId", m.getId(), "uiCard", pending));
                });
            }
        }));

        return pending;
    }

    /**
     * 单槽位重绘（仅重新生成某 1 张失败或不满意的概念草稿，不丢弃另外两张）
     */
    @SuppressWarnings("unchecked")
    public Map<String, Object> retryVisualRefOption(Long projectId, Long runId, String optionId) {
        if (optionId == null || optionId.isBlank()) {
            throw new BusinessException("INVALID_OPTION", "请指定要重试的参考方向");
        }
        AgentRun r = requireRun(projectId, runId);
        if (r.getStatus() != AgentRun.Status.WAITING_USER_INPUT) {
            throw new BusinessException("INVALID_STATE", "当前任务不在等待选择视觉参考状态");
        }
        Map<String, Object> pending = parseMap(r.getPendingActionJson());
        if (!"visual_choice".equals(String.valueOf(pending.get("cardType")))) {
            throw new BusinessException("INVALID_CARD", "当前挂起卡片不是视觉参考选型卡");
        }

        int page = pending.get("page") instanceof Number n ? n.intValue() : 0;
        String aspectHint = String.valueOf(pending.getOrDefault("aspectHint", "landscape"));
        Long cardMsgId = asLong(pending.get("cardMessageId"));

        List<Map<String, Object>> opts = pending.get("options") instanceof List<?> l
                ? l.stream().map(x -> new LinkedHashMap<String, Object>((Map<String, Object>) x)).collect(java.util.stream.Collectors.toList())
                : new ArrayList<>();

        VisualReferenceSearchService.DirectionInput targetDir = null;
        for (Map<String, Object> om : opts) {
            if (Objects.equals(optionId, String.valueOf(om.get("id")))) {
                String label = String.valueOf(om.getOrDefault("label", "方向"));
                String summary = String.valueOf(om.getOrDefault("summary", ""));
                String query = String.valueOf(om.getOrDefault("searchQuery", label));
                String fallbackZh = om.get("fallbackQueryZh") != null ? om.get("fallbackQueryZh").toString() : "";
                List<String> tags = om.get("visualTags") instanceof List<?> tl
                        ? tl.stream().map(String::valueOf).toList() : List.of();
                targetDir = new VisualReferenceSearchService.DirectionInput(optionId, label, summary, query, tags, fallbackZh);
                om.put("generating", true);
                om.put("imageUrl", "");
                om.put("fileRef", "");
                om.put("sourceType", "GENERATING");
                om.put("sourceLabel", "重试生成中");
                om.put("error", "");
                break;
            }
        }
        if (targetDir == null) {
            throw new BusinessException("INVALID_OPTION", "未找到对应的参考方向: " + optionId);
        }

        pending.put("options", opts);
        Object lock = runLocks.computeIfAbsent(runId, k -> new Object());
        synchronized (lock) {
            sqliteBusyRetry.executeVoid("agent.retry-visual-opt-init", () -> transactionTemplate.executeWithoutResult(st -> {
                AgentRun latest = requireRun(projectId, runId);
                if (latest.getStatus() != AgentRun.Status.WAITING_USER_INPUT) return;
                latest.setPendingActionJson(toJson(pending));
                latest.touch();
                runRepository.save(latest);
                if (cardMsgId != null) {
                    messageRepository.findById(cardMsgId).ifPresent(m -> {
                        m.setUiCardJson(toJson(pending));
                        messageRepository.save(m);
                        sseHub.emit(latest.getSessionId(), "card_updated", Map.of("messageId", m.getId(), "uiCard", pending));
                    });
                }
            }));
        }

        final VisualReferenceSearchService.DirectionInput dirToRun = targetDir;
        visualReferenceSearchService.getDraftExecutor().submit(() -> {
            Map<String, Object> generated = visualReferenceSearchService.generateSingleDraftOption(
                    projectId, dirToRun, aspectHint, page);
            patchSingleVisualDraftOption(projectId, runId, r.getSessionId(), cardMsgId, page, generated);
        });

        return pending;
    }

    /**
     * 后台并行启动 3 个方向的概念草稿生成，每完成 1 张立刻通过 card_updated SSE 推给前端
     */
    private void launchProgressiveDrafts(
            Long projectId,
            Long runId,
            Long sessionId,
            Long cardMsgId,
            List<VisualReferenceSearchService.DirectionInput> dirs,
            String aspectHint,
            int expectedPage
    ) {
        for (VisualReferenceSearchService.DirectionInput dir : dirs) {
            visualReferenceSearchService.getDraftExecutor().submit(() -> {
                Map<String, Object> generated = visualReferenceSearchService.generateSingleDraftOption(
                        projectId, dir, aspectHint, expectedPage);
                patchSingleVisualDraftOption(projectId, runId, sessionId, cardMsgId, expectedPage, generated);
            });
        }
    }

    @SuppressWarnings("unchecked")
    private void patchSingleVisualDraftOption(
            Long projectId,
            Long runId,
            Long sessionId,
            Long cardMsgId,
            int expectedPage,
            Map<String, Object> generatedOption
    ) {
        String optId = String.valueOf(generatedOption.getOrDefault("id", ""));
        Object lock = runLocks.computeIfAbsent(runId, k -> new Object());
        synchronized (lock) {
            try {
                sqliteBusyRetry.executeVoid("agent.patch-visual-draft", () -> transactionTemplate.executeWithoutResult(st -> {
                    AgentRun latest = runRepository.findById(runId).orElse(null);
                    if (latest == null || latest.getStatus() != AgentRun.Status.WAITING_USER_INPUT) {
                        return;
                    }
                    Map<String, Object> pending = parseMap(latest.getPendingActionJson());
                    if (!"visual_choice".equals(String.valueOf(pending.get("cardType")))) return;
                    Long curCardMsgId = asLong(pending.get("cardMessageId"));
                    int curPage = pending.get("page") instanceof Number n ? n.intValue() : 0;
                    if (!Objects.equals(curCardMsgId, cardMsgId) || curPage != expectedPage) {
                        return;
                    }

                    List<Map<String, Object>> opts = pending.get("options") instanceof List<?> l
                            ? l.stream().map(x -> new LinkedHashMap<String, Object>((Map<String, Object>) x)).collect(java.util.stream.Collectors.toList())
                            : new ArrayList<>();
                    boolean replaced = false;
                    for (int i = 0; i < opts.size(); i++) {
                        if (Objects.equals(optId, String.valueOf(opts.get(i).get("id")))) {
                            opts.set(i, generatedOption);
                            replaced = true;
                            break;
                        }
                    }
                    if (!replaced) return;

                    pending.put("options", opts);
                    latest.setPendingActionJson(toJson(pending));
                    latest.touch();
                    runRepository.save(latest);

                    if (cardMsgId != null) {
                        messageRepository.findById(cardMsgId).ifPresent(m -> {
                            m.setUiCardJson(toJson(pending));
                            messageRepository.save(m);
                            sseHub.emit(sessionId, "card_updated", Map.of("messageId", m.getId(), "uiCard", pending));
                        });
                    }
                }));
            } catch (Exception e) {
                log.warn("Patch progressive visual draft failed (run={}, opt={}): {}", runId, optId, e.getMessage());
            }
        }
    }

    private List<VisualReferenceSearchService.DirectionInput> extractDirectionsFromCard(Map<String, Object> card) {
        List<VisualReferenceSearchService.DirectionInput> dirs = new ArrayList<>();
        if (card.get("options") instanceof List<?> optList) {
            int idx = 1;
            for (Object o : optList) {
                if (!(o instanceof Map<?, ?> om)) continue;
                String id = String.valueOf(om.get("id") != null ? om.get("id") : ("dir-" + idx));
                String label = String.valueOf(om.get("label") != null ? om.get("label") : ("方向 " + idx));
                String summary = String.valueOf(om.get("summary") != null ? om.get("summary") : "");
                String query = String.valueOf(om.get("searchQuery") != null ? om.get("searchQuery") : label);
                String fallbackZh = om.get("fallbackQueryZh") != null ? om.get("fallbackQueryZh").toString() : "";
                List<String> tags = om.get("visualTags") instanceof List<?> tl
                        ? tl.stream().map(String::valueOf).toList() : List.of();
                dirs.add(new VisualReferenceSearchService.DirectionInput(id, label, summary, query, tags, fallbackZh));
                idx++;
            }
        }
        return dirs;
    }

    /**
     * 提交视觉参考选型结果（瞬时收起卡片并返回 HTTP 200，后台异步完成 VLM 识图反推、写入《视觉参考设定》文档并无缝续跑）
     */
    @SuppressWarnings("unchecked")
    public AgentRun submitVisualChoice(
            Long projectId,
            Long runId,
            Long userId,
            String optionId,
            String usageModeRaw,
            String customNote,
            String uploadedFileRef,
            boolean skipped
    ) {
        AgentRun r = requireRun(projectId, runId);
        if (r.getStatus() != AgentRun.Status.WAITING_USER_INPUT) {
            throw new BusinessException("INVALID_STATE", "当前任务不在等待确认视觉参考状态");
        }
        Map<String, Object> pending = parseMap(r.getPendingActionJson());
        if (!"visual_choice".equals(String.valueOf(pending.get("cardType")))) {
            throw new BusinessException("INVALID_CARD", "当前挂起卡片不是视觉参考选型卡");
        }

        String toolCallId = String.valueOf(pending.getOrDefault("toolCallId", ""));
        String dimension = String.valueOf(pending.getOrDefault("dimension", "视觉参考"));
        Long cardMsgId = asLong(pending.get("cardMessageId"));
        String note = customNote != null ? customNote.trim() : "";
        String usageMode = "DIRECT_REFERENCE".equalsIgnoreCase(usageModeRaw) ? "DIRECT_REFERENCE" : "EXTRACT_FEATURES";

        String chosenLabel = "";
        String chosenSummary = "";
        List<String> chosenTags = List.of();
        String initialFileRef = "";
        String initialImageUrl = "";
        String sourceLabel = "";
        String extOrigUrl = "";
        String extThumbUrl = "";
        String extProxyId = "";

        if (skipped) {
            chosenLabel = "已跳过参考图";
            sourceLabel = "跳过";
        } else if (uploadedFileRef != null && !uploadedFileRef.isBlank()) {
            String cleanRef = uploadedFileRef.trim();
            if (!cleanRef.startsWith("project/" + projectId + "/") || !assetStorage.exists(cleanRef)) {
                throw new BusinessException("INVALID_UPLOAD_REF", "上传的参考图无效或已失效，请重新上传");
            }
            initialFileRef = cleanRef;
            initialImageUrl = "/api/files/" + cleanRef;
            chosenLabel = "用户自定义参考图";
            chosenSummary = note.isBlank() ? "用户自行上传的视觉参考图" : note;
            sourceLabel = "本地上传";
        } else {
            Map<String, Object> matchedOpt = null;
            if (pending.get("options") instanceof List<?> optList) {
                for (Object o : optList) {
                    if (o instanceof Map<?, ?> om && Objects.equals(optionId, String.valueOf(om.get("id")))) {
                        matchedOpt = (Map<String, Object>) om;
                        break;
                    }
                }
            }
            if (matchedOpt == null) {
                throw new BusinessException("INVALID_OPTION", "请先选择一张视觉参考图、上传自有参考图或点击跳过");
            }
            if (Boolean.TRUE.equals(matchedOpt.get("generating"))) {
                throw new BusinessException("DRAFT_GENERATING", "该方向草稿仍在绘制中，请稍候片刻或选择已出图的方向");
            }
            String stType = String.valueOf(matchedOpt.getOrDefault("sourceType", ""));
            String imgUrl = String.valueOf(matchedOpt.getOrDefault("imageUrl", "")).trim();
            if ("FAILED".equalsIgnoreCase(stType) && imgUrl.isEmpty()) {
                throw new BusinessException("DRAFT_FAILED", "该方向草稿生成失败，请点击卡片上的「重试」或选择其他方向");
            }

            chosenLabel = String.valueOf(matchedOpt.getOrDefault("label", "已选方向"));
            chosenSummary = String.valueOf(matchedOpt.getOrDefault("summary", ""));
            chosenTags = matchedOpt.get("visualTags") instanceof List<?> tl
                    ? tl.stream().map(String::valueOf).toList() : List.of();
            sourceLabel = String.valueOf(matchedOpt.getOrDefault("sourceLabel", "参考图"));
            String optFileRef = String.valueOf(matchedOpt.getOrDefault("fileRef", "")).trim();
            extOrigUrl = String.valueOf(matchedOpt.getOrDefault("originalUrl", "")).trim();
            extThumbUrl = String.valueOf(matchedOpt.getOrDefault("thumbUrl", "")).trim();
            extProxyId = String.valueOf(matchedOpt.getOrDefault("proxyId", "")).trim();

            if (!optFileRef.isBlank() && assetStorage.exists(optFileRef)) {
                initialFileRef = optFileRef;
                initialImageUrl = "/api/files/" + optFileRef;
            } else {
                initialImageUrl = imgUrl;
            }
        }

        // 1. 瞬时落库收口卡片 + 将 run 切为 RUNNING（<50ms 响应前端，消除点击粘滞感）
        Map<String, Object> initialSnapshot = new LinkedHashMap<>();
        initialSnapshot.put("skipped", skipped);
        initialSnapshot.put("optionId", optionId != null ? optionId : "");
        initialSnapshot.put("label", chosenLabel);
        initialSnapshot.put("summary", chosenSummary);
        initialSnapshot.put("visualTags", chosenTags);
        initialSnapshot.put("usageMode", usageMode);
        initialSnapshot.put("customNote", note);
        initialSnapshot.put("fileRef", initialFileRef);
        initialSnapshot.put("imageUrl", initialImageUrl);
        initialSnapshot.put("sourceLabel", sourceLabel);

        AgentRun resumed = sqliteBusyRetry.execute("agent.submit-visual-choice-fast", () -> transactionTemplate.execute(st -> {
            AgentRun latest = requireRun(projectId, runId);
            if (latest.getStatus() != AgentRun.Status.WAITING_USER_INPUT) {
                throw new BusinessException("INVALID_STATE", "当前任务状态已变更，请刷新页面");
            }
            if (cardMsgId != null) {
                messageRepository.findById(cardMsgId).ifPresent(m -> {
                    Map<String, Object> card = parseMap(m.getUiCardJson());
                    card.put("status", "ANSWERED");
                    card.put("selection", initialSnapshot);
                    m.setUiCardJson(toJson(card));
                    messageRepository.save(m);
                    sseHub.emit(latest.getSessionId(), "card_updated", Map.of("messageId", m.getId(), "uiCard", card));
                });
            }
            latest.setStatus(AgentRun.Status.RUNNING);
            latest.setPendingActionJson(null);
            latest.touch();
            return runRepository.save(latest);
        }));

        Long sid = resumed.getSessionId();
        sseHub.emit(sid, "run_status", Map.of("runId", resumed.getId(), "status", "RUNNING"));
        if (!skipped) {
            emitActivity(sid, resumed.getId(), "正在提取参考图特征并沉淀至《视觉参考设定》…");
        } else {
            emitActivity(sid, resumed.getId(), "正在衔接导演下一步构思…");
        }

        // 2. 后台执行 VLM 识图反推 + 文档落盘 + 写入 TOOL 结果 + 无缝进入下一轮 ReAct
        final String fUsageMode = usageMode;
        final String fLabel = chosenLabel;
        final String fSummary = chosenSummary;
        final List<String> fTags = chosenTags;
        final String fInitialFileRef = initialFileRef;
        final String fInitialImageUrl = initialImageUrl;
        final String fExtOrigUrl = extOrigUrl;
        final String fExtThumbUrl = extThumbUrl;
        final String fExtProxyId = extProxyId;

        loopExecutor.submit(() -> {
            UserContext.setUserId(userId);
            try {
                String savedFileRef = fInitialFileRef;
                String savedImageUrl = fInitialImageUrl;
                String finalUsageMode = fUsageMode;
                String persistWarning = "";

                if (!skipped && savedFileRef.isBlank()
                        && (!fExtOrigUrl.isBlank() || !fExtThumbUrl.isBlank() || !fExtProxyId.isBlank())) {
                    try {
                        VisualReferenceSearchService.PersistedRef persisted =
                                visualReferenceSearchService.persistExternalImage(projectId, fExtOrigUrl, fExtThumbUrl, fExtProxyId);
                        savedFileRef = persisted.fileRef();
                        savedImageUrl = persisted.url();
                    } catch (Exception ex) {
                        log.warn("Persist selected visual ref failed, downgrading to text-only features: {}", ex.getMessage());
                        persistWarning = "外网原图缓存失败，已自动保留该方向的视觉特征描述继续创作";
                        if ("DIRECT_REFERENCE".equals(finalUsageMode)) {
                            finalUsageMode = "EXTRACT_FEATURES";
                        }
                    }
                }

                // VLM 看图反推：让纯文本导演 Agent 真正「看懂」选定画面细节
                VisualReferenceVlmService.ExtractedVisualTraits vlmTraits = null;
                if (!skipped && !savedFileRef.isBlank()) {
                    try {
                        byte[] storedBytes = visualReferenceSearchService.readStoredImageBytes(savedFileRef);
                        if (storedBytes != null && storedBytes.length >= 128) {
                            vlmTraits = visualReferenceVlmService
                                    .extractVisualTraits(dimension, fLabel, note, storedBytes)
                                    .orElse(null);
                        }
                    } catch (Exception ex) {
                        log.warn("VLM trait extraction failed for visual ref: {}", ex.getMessage());
                    }
                }

                // 沉淀到项目《视觉参考设定》文档
                VisualReferenceSearchService.DocWriteResult docResult = null;
                if (!skipped) {
                    try {
                        docResult = visualReferenceSearchService.appendConfirmedReferenceToDoc(
                                projectId, dimension, fLabel, fSummary, fTags, finalUsageMode, note, savedFileRef, vlmTraits);
                    } catch (Exception ex) {
                        log.warn("Append visual reference to doc failed: {}", ex.getMessage());
                    }
                }

                final String resolvedUsageMode = finalUsageMode;
                final String resolvedFileRef = savedFileRef;
                final String resolvedImageUrl = savedImageUrl;
                final String resolvedWarning = persistWarning;
                final VisualReferenceSearchService.DocWriteResult finalDoc = docResult;

                Map<String, Object> finalSnapshot = new LinkedHashMap<>(initialSnapshot);
                finalSnapshot.put("usageMode", resolvedUsageMode);
                finalSnapshot.put("fileRef", resolvedFileRef);
                finalSnapshot.put("imageUrl", resolvedImageUrl);
                if (!resolvedWarning.isBlank()) finalSnapshot.put("warning", resolvedWarning);
                if (finalDoc != null) {
                    finalSnapshot.put("docNodeId", finalDoc.docNodeId());
                    finalSnapshot.put("docTitle", finalDoc.docTitle());
                }

                Map<String, Object> toolResult = new LinkedHashMap<>();
                toolResult.put("confirmed", !skipped);
                toolResult.put("skipped", skipped);
                toolResult.put("dimension", dimension);
                toolResult.put("chosen_label", fLabel);
                if (!fSummary.isBlank()) toolResult.put("visual_summary", fSummary);
                if (!fTags.isEmpty()) toolResult.put("visual_tags", fTags);
                if (!note.isBlank()) toolResult.put("custom_note", note);
                toolResult.put("usage_mode", resolvedUsageMode);
                if (!resolvedFileRef.isBlank()) {
                    toolResult.put("saved_file_ref", resolvedFileRef);
                    toolResult.put("saved_image_url", resolvedImageUrl);
                }
                if (vlmTraits != null && vlmTraits.hasContent()) {
                    Map<String, Object> vt = new LinkedHashMap<>();
                    vt.put("subject_visuals", vlmTraits.subjectVisuals());
                    vt.put("costume_or_details", vlmTraits.costumeOrDetails());
                    vt.put("lighting_and_color", vlmTraits.lightingAndColor());
                    vt.put("prompt_keywords_en", vlmTraits.promptKeywordsEn());
                    vt.put("model_used", vlmTraits.modelUsed());
                    toolResult.put("vlm_extracted_traits", vt);
                }
                if (finalDoc != null) {
                    toolResult.put("setting_doc_node_id", finalDoc.docNodeId());
                    toolResult.put("setting_doc_title", finalDoc.docTitle());
                }
                if (skipped) {
                    toolResult.put("usage_instruction",
                            note.isBlank()
                                    ? "用户跳过了该维度的参考图选择，请根据已有故事上下文自行把握该维度的视觉风格并继续下一步。"
                                    : "用户跳过了参考图选择并给出文字说明，请直接按 custom_note 的要求继续下一步。");
                } else if ("DIRECT_REFERENCE".equals(resolvedUsageMode) && !resolvedFileRef.isBlank()) {
                    toolResult.put("usage_instruction",
                            "用户已确认【直接作为生图参考】，且参考图与特征已自动记录至《视觉参考设定》文档。"
                                    + "请在编写该角色/场景的设定与生图提示词时融合上述视觉特征，并在后续调用 generate_image / generate_video 生成对应主体或场景时，"
                                    + "务必把 \"" + resolvedFileRef + "\" 传入 reference_file_refs（并配 reference_labels: [\"" + dimension + "\"]）。");
                } else {
                    toolResult.put("usage_instruction",
                            "用户已确认【仅提取视觉特征】，且已自动记录至《视觉参考设定》文档。"
                                    + "请将 visual_summary、visual_tags 与 custom_note 精准融合进设定与生图提示词，后续调用 generate_image / generate_video 时不要把该参考图传入 reference_file_refs。");
                }

                sqliteBusyRetry.executeVoid("agent.visual-choice-finalize", () -> transactionTemplate.executeWithoutResult(st -> {
                    if (cardMsgId != null) {
                        messageRepository.findById(cardMsgId).ifPresent(m -> {
                            Map<String, Object> card = parseMap(m.getUiCardJson());
                            card.put("status", "ANSWERED");
                            card.put("selection", finalSnapshot);
                            m.setUiCardJson(toJson(card));
                            messageRepository.save(m);
                            sseHub.emit(sid, "card_updated", Map.of("messageId", m.getId(), "uiCard", card));
                        });
                    }
                    messageRepository.save(AgentMessage.builder()
                            .sessionId(sid)
                            .runId(runId)
                            .role(AgentMessage.Role.TOOL)
                            .toolCallId(toolCallId)
                            .toolName("propose_visual_references")
                            .contentText(toJson(toolResult))
                            .build());
                }));

                if (finalDoc != null) {
                    sseHub.emit(sid, "workspace_mutated", Map.of(
                            "projectId", projectId,
                            "nodeId", finalDoc.docNodeId()
                    ));
                }

                emitActivity(sid, runId, "视觉方向已定调，导演正在规划下一步…");
                executeLoop(runId);
            } catch (Throwable t) {
                log.error("Async submitVisualChoice failed (run={}): {}", runId, t.getMessage(), t);
                failRun(runId, t.getMessage() != null ? t.getMessage() : "视觉参考处理异常");
            } finally {
                UserContext.clear();
            }
        });

        return resumed;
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
            // 只回传结构化事件，下一步如何理解由 Agent 自行结合上下文决定
            Map<String, Object> event = new LinkedHashMap<>();
            event.put("event", "review_confirmed");
            if (feedback != null && !feedback.isBlank()) {
                event.put("feedback", feedback.trim());
            }
            messageRepository.save(AgentMessage.builder()
                    .sessionId(r.getSessionId())
                    .runId(r.getId())
                    .role(AgentMessage.Role.SYSTEM_EVENT)
                    .contentText(toJson(event))
                    .build());

            r.setStatus(AgentRun.Status.RUNNING);
            r.setPendingActionJson(null);
            r.touch();
            return runRepository.save(r);
        }));

        sseHub.emit(run.getSessionId(), "run_status", Map.of("runId", run.getId(), "status", "RUNNING"));
        emitActivity(run.getSessionId(), run.getId(), "已收到你的验收反馈，正在推进下一步…");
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
                    // 人工把关模式：这里不代写任何结论文案，只登记「待验收」门禁并注入事实事件，
                    // 由 Agent 下一轮自行阅读 TOOL 结果向用户说明，随后停在验收卡等待操作。
                    Map<String, Object> gate = new LinkedHashMap<>(batch);
                    gate.put("reviewGate", true);
                    gate.put("total", total);
                    gate.put("completed", finalCompleted);
                    gate.put("failed", finalFailed);
                    gate.put("jobs", jobs);

                    Map<String, Object> event = new LinkedHashMap<>();
                    event.put("event", "generation_batch_finished");
                    event.put("total", total);
                    event.put("succeeded", finalCompleted);
                    event.put("failed", finalFailed);
                    event.put("instruction", "请根据本轮工具返回的实际结果向用户汇报，并等待其验收；本轮不要调用工具。");
                    messageRepository.save(AgentMessage.builder()
                            .sessionId(run.getSessionId())
                            .runId(run.getId())
                            .role(AgentMessage.Role.SYSTEM_EVENT)
                            .contentText(toJson(event))
                            .build());

                    run.setStatus(AgentRun.Status.RUNNING);
                    run.setPendingActionJson(toJson(gate));
                    run.touch();
                    runRepository.save(run);
                }
            }));

            if (allDone) {
                shouldAutoResume = true;
                resumeUserId = run.getUserId();
            }
        }

        if (shouldAutoResume && resumeUserId != null) {
            sseHub.emit(ev.sessionId(), "run_status", Map.of("runId", ev.agentRunId(), "status", "RUNNING"));
            emitActivity(ev.sessionId(), ev.agentRunId(), "批次生成完成，正在整理验收摘要…");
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

            Map<String, Object> pendingAction = parseMap(run.getPendingActionJson());
            boolean reviewGate = Boolean.TRUE.equals(pendingAction.get("reviewGate"));

            List<AgentMessage> history = messageRepository.findBySessionIdOrderByIdAsc(session.getId());
            List<Map<String, Object>> messages = contextBuilder.buildMessages(session, history);

            Long sid = session.getId();
            int nextStep = run.getStepCount() + 1;
            sseHub.emit(sid, "step_start", Map.of("runId", runId, "step", nextStep));

            // 1. 事务外流式调用 DeepSeek V4.1 Flash；验收门禁轮不提供工具，只让 Agent 做总结
            AgentLlmClient.StreamResult result;
            try {
                result = llmClient.streamChat(
                        messages,
                        reviewGate ? List.of() : toolSchemas,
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

            Map<String, Object> reviewCard = null;
            if (reviewGate) {
                reviewCard = new LinkedHashMap<>();
                reviewCard.put("cardType", "review_ready");
                reviewCard.put("runId", runId);
                reviewCard.put("status", "PENDING");
                reviewCard.put("total", pendingAction.getOrDefault("total", 0));
                reviewCard.put("succeeded", pendingAction.getOrDefault("completed", 0));
                reviewCard.put("failed", pendingAction.getOrDefault("failed", 0));
                reviewCard.put("items", pendingAction.getOrDefault("jobs", List.of()));
            }
            final String reviewCardJson = reviewCard == null ? null : toJson(reviewCard);
            final Map<String, Object> finalReviewCard = reviewCard;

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
                        .toolCallsJson(rawToolCalls.isEmpty() || reviewGate ? null : toJson(rawToolCalls))
                        .uiCardJson(reviewCardJson)
                        .build());
            }));

            sseHub.emit(sid, "assistant_message", Map.of("runId", runId, "message", assistantMsg));

            // 验收门禁轮：Agent 已结合真实结果说完话，挂上验收卡并暂停等待用户
            if (reviewGate) {
                Map<String, Object> pendingReview = new LinkedHashMap<>();
                pendingReview.put("reviewMessageId", assistantMsg.getId());
                sqliteBusyRetry.executeVoid("agent.review-gate", () -> transactionTemplate.executeWithoutResult(st -> {
                    AgentRun latest = runRepository.findById(runId).orElseThrow();
                    latest.setStatus(AgentRun.Status.AWAITING_REVIEW);
                    latest.setPendingActionJson(toJson(pendingReview));
                    latest.touch();
                    runRepository.save(latest);
                }));
                sseHub.emit(sid, "review_ready", Map.of(
                        "runId", runId,
                        "message", assistantMsg,
                        "uiCard", finalReviewCard
                ));
                return;
            }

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

            // 4. 先执行全部非暂停作业型工具（建目录/写文档/写节点/拆镜），再执行暂停型交互/审批工具，杜绝“话说了目录没建”的跳票断层
            List<AgentLlmClient.ToolCall> rawCalls = result.toolCalls();
            List<AgentLlmClient.ToolCall> workCalls = new ArrayList<>();
            List<AgentLlmClient.ToolCall> pauseCalls = new ArrayList<>();
            for (AgentLlmClient.ToolCall tc : rawCalls) {
                if (toolRegistry.isPauseToolName(tc.name())) {
                    pauseCalls.add(tc);
                } else {
                    workCalls.add(tc);
                }
            }
            List<AgentLlmClient.ToolCall> calls = new ArrayList<>(rawCalls.size());
            calls.addAll(workCalls);
            calls.addAll(pauseCalls);

            for (int i = 0; i < calls.size(); i++) {
                AgentLlmClient.ToolCall tc = calls.get(i);
                emitActivity(sid, runId, describeToolActivity(tc));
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
                emitActivity(sid, runId, "");
                sseHub.emit(sid, sseEvent, Map.of(
                        "runId", runId,
                        "messageId", cardMsg.getId(),
                        "message", cardMsg,
                        "uiCard", pauseCard
                ));

                // 渐进式概念草稿卡：卡片已秒级弹出，后台立即并行生图并逐张推送 card_updated
                if ("visual_choice".equals(String.valueOf(pauseCard.get("cardType")))
                        && Boolean.TRUE.equals(pauseCard.get("progressiveDraft"))) {
                    List<VisualReferenceSearchService.DirectionInput> dirs = extractDirectionsFromCard(pauseCard);
                    String aspectHint = String.valueOf(pauseCard.getOrDefault("aspectHint", "landscape"));
                    launchProgressiveDrafts(session.getProjectId(), runId, sid, cardMsg.getId(), dirs, aspectHint, 0);
                }
                return;
            }
            emitActivity(sid, runId, "工具执行完成，正在汇总下一步…");
        }
    }

    private void emitActivity(Long sessionId, Long runId, String text) {
        sseHub.emit(sessionId, "activity_status", Map.of(
                "runId", runId,
                "text", text != null ? text : ""
        ));
    }

    private String describeToolActivity(AgentLlmClient.ToolCall tc) {
        if (tc == null || tc.name() == null) return "正在处理…";
        return switch (tc.name()) {
            case "read_workspace_node" -> "正在读取项目节点内容…";
            case "search_skills" -> "正在匹配创作技能…";
            case "load_skill" -> "正在加载创作技能流程…";
            case "load_skill_reference" -> "正在查阅专业技法细则…";
            case "create_container" -> "正在搭建项目目录结构…";
            case "write_document" -> "正在写入项目设定文档…";
            case "upsert_asset_node" -> "正在写入角色/场景资产配方…";
            case "batch_create_shots" -> "正在批量拆解分镜序列…";
            case "organize_nodes" -> "正在整理工作台结构…";
            case "assemble_timeline" -> "正在组装剪辑时间轴…";
            case "generate_image" -> "正在核算生图参数与积分…";
            case "generate_video" -> "正在核算视频参数与积分…";
            case "ask_user_choices" -> "正在整理待确认问题…";
            case "propose_visual_references" -> "正在准备 3 方向视觉定调卡片…";
            case "update_plan_checklist" -> "正在更新阶段执行计划…";
            default -> "正在执行 " + tc.name() + "…";
        };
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
