package com.aigc.platform.workshop;

import com.aigc.platform.agent.AgentLlmClient;
import com.aigc.platform.shared.common.BusinessException;
import com.aigc.platform.shared.common.SqliteBusyRetry;
import com.aigc.platform.shared.context.UserContext;
import com.aigc.platform.shared.storage.AssetStorage;
import com.aigc.platform.shared.task.GenerationJob;
import com.aigc.platform.shared.task.GenerationJobRepository;
import com.aigc.platform.shared.task.JobStatus;
import com.aigc.platform.shared.task.JobSubmissionGuard;
import com.aigc.platform.shared.task.JobType;
import com.aigc.platform.skills.SkillLibraryItem;
import com.aigc.platform.skills.SkillLibraryRepository;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.multipart.MultipartFile;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;

/**
 * 画布工作流持久化（含 CAS 乐观锁与历史版本快照）、画布多节点并行直连生成、实时 SSE 广播与个人资产库互导服务
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class WorkspaceWorkflowService {

    private static final DateTimeFormatter ISO_FMT = DateTimeFormatter.ISO_LOCAL_DATE_TIME;
    private static final int MAX_GRAPH_BYTES = 5 * 1024 * 1024; // 5MB
    private static final int MAX_VERSIONS_PER_PROJECT = 30;
    private static final long MAX_EPHEMERAL_BYTES = 80L * 1024 * 1024; // 80MB (摄像头录制视频/高清图)

    private final WorkspaceWorkflowGraphRepository graphRepository;
    private final WorkspaceWorkflowVersionRepository versionRepository;
    private final WorkflowSseHub workflowSseHub;
    private final WorkspaceNodeRepository nodeRepository;
    private final WorkspaceNodeService workspaceNodeService;
    private final AssetRepository assetRepository;
    private final AssetStorage assetStorage;
    private final GenerationJobRepository jobRepository;
    private final JobSubmissionGuard jobSubmissionGuard;
    private final ObjectMapper objectMapper;
    private final SqliteBusyRetry sqliteBusyRetry;
    private final TransactionTemplate transactionTemplate;
    private final AgentLlmClient agentLlmClient;
    private final SkillLibraryRepository skillLibraryRepository;

    /** 单个技能注入生成提示词时的正文字符上限，避免撑爆模型上下文 */
    private static final int MAX_SKILL_MD_CHARS = 6000;

    public Map<String, Object> getGraph(Long projectId) {
        Optional<WorkspaceWorkflowGraph> opt = graphRepository.findByProjectId(projectId);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("projectId", projectId);
        out.put("graphJson", opt.map(WorkspaceWorkflowGraph::getGraphJson).orElse(null));
        out.put("version", opt.map(g -> g.getVersion() != null ? g.getVersion() : 1L).orElse(0L));
        out.put("updatedAt", opt.map(g -> g.getUpdatedAt() != null ? g.getUpdatedAt().format(ISO_FMT) : null).orElse(null));
        out.put("nodeRuns", collectLatestNodeRuns(projectId));
        return out;
    }

    /**
     * 从 generation_job 实时投影画布各节点最新运行态（与可变的 graph_json 解耦，避免自动保存覆盖出图结果）
     */
    public Map<String, Map<String, Object>> collectLatestNodeRuns(Long projectId) {
        List<GenerationJob> jobs = jobRepository
                .findTop120ByTargetTypeAndTargetIdOrderByCreatedAtDescIdDesc("WF_NODE", projectId);
        Map<String, Map<String, Object>> latest = new LinkedHashMap<>();
        for (GenerationJob job : jobs) {
            String wfNodeId = job.getWfNodeId();
            if (wfNodeId == null || wfNodeId.isBlank() || latest.containsKey(wfNodeId)) {
                continue;
            }
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("jobId", job.getId());
            item.put("jobStatus", job.getStatus().name());
            item.put("status", mapJobStatusToNodeStatus(job.getStatus()));
            item.put("cost", job.getTokenCost() != null ? job.getTokenCost() : 0);
            item.put("errorMsg", job.getStatus() == JobStatus.FAILED
                    ? (job.getFailureLabel() != null ? job.getFailureLabel() : job.getError())
                    : null);
            item.put("updatedAt", (job.getFinishedAt() != null ? job.getFinishedAt() : job.getCreatedAt()) != null
                    ? (job.getFinishedAt() != null ? job.getFinishedAt() : job.getCreatedAt()).format(ISO_FMT)
                    : null);
            if (job.getStatus() == JobStatus.SUCCEEDED && job.getResult() != null && !job.getResult().isBlank()) {
                try {
                    JsonNode res = objectMapper.readTree(job.getResult());
                    if (res.hasNonNull("fileRef")) {
                        String ref = res.get("fileRef").asText();
                        item.put("outputFileRef", ref);
                        item.put("outputUrl", res.hasNonNull("url") ? res.get("url").asText() : "/api/files/" + ref);
                    }
                } catch (Exception ignored) {}
            }
            latest.put(wfNodeId, item);
        }
        return latest;
    }

    private static String mapJobStatusToNodeStatus(JobStatus status) {
        if (status == null) return "idle";
        return switch (status) {
            case PENDING, RUNNING -> "running";
            case SUCCEEDED -> "done";
            case FAILED -> "error";
            case CANCELLED -> "idle";
        };
    }

    public Map<String, Object> saveGraph(Long projectId, String graphJson) {
        return saveGraph(projectId, graphJson, null, true);
    }

    public Map<String, Object> saveGraph(Long projectId, String graphJson, Long expectedVersion, Boolean force) {
        if (graphJson == null || graphJson.isBlank()) {
            throw new BusinessException("INVALID", "graphJson 不能为空");
        }
        if (graphJson.getBytes(StandardCharsets.UTF_8).length > MAX_GRAPH_BYTES) {
            throw new BusinessException("PAYLOAD_TOO_LARGE", "画布数据超过 5MB 上限，请先清理无用节点或分组");
        }
        boolean forceWrite = Boolean.TRUE.equals(force);
        WorkspaceWorkflowGraph saved = sqliteBusyRetry.execute("save-wf-graph-" + projectId, () ->
                transactionTemplate.execute(status -> {
                    Optional<WorkspaceWorkflowGraph> existingOpt = graphRepository.findByProjectId(projectId);
                    if (existingOpt.isPresent()) {
                        WorkspaceWorkflowGraph entity = existingOpt.get();
                        long curVer = entity.getVersion() != null ? entity.getVersion() : 1L;
                        if (!forceWrite && expectedVersion != null && expectedVersion != curVer) {
                            throw new BusinessException("CONFLICT",
                                    "画布已在其他窗口更新（当前版本 v" + curVer + "，提交基准 v" + expectedVersion + "），请刷新合并");
                        }
                        entity.setGraphJson(graphJson);
                        entity.setVersion(curVer + 1L);
                        entity.setUpdatedAt(LocalDateTime.now());
                        return graphRepository.save(entity);
                    }
                    if (!forceWrite && expectedVersion != null && expectedVersion != 0L) {
                        throw new BusinessException("CONFLICT", "画布尚未初始化或版本不匹配，请重新加载");
                    }
                    WorkspaceWorkflowGraph entity = WorkspaceWorkflowGraph.builder()
                            .projectId(projectId)
                            .graphJson(graphJson)
                            .version(1L)
                            .updatedAt(LocalDateTime.now())
                            .build();
                    return graphRepository.save(entity);
                })
        );
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("projectId", projectId);
        out.put("version", saved.getVersion() != null ? saved.getVersion() : 1L);
        out.put("updatedAt", saved.getUpdatedAt() != null ? saved.getUpdatedAt().format(ISO_FMT) : null);
        out.put("ok", true);
        return out;
    }

    /** 列出画布历史版本快照（最近 30 条，不含大 JSON 正文） */
    public List<Map<String, Object>> listVersions(Long projectId) {
        return versionRepository.findTop30ByProjectIdOrderByCreatedAtDescIdDesc(projectId).stream().map(v -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", v.getId());
            m.put("projectId", v.getProjectId());
            m.put("versionNo", v.getVersionNo());
            m.put("label", v.getLabel());
            m.put("triggerType", v.getTriggerType());
            m.put("nodeCount", v.getNodeCount() != null ? v.getNodeCount() : 0);
            m.put("createdAt", v.getCreatedAt() != null ? v.getCreatedAt().format(ISO_FMT) : null);
            return m;
        }).toList();
    }

    /** 创建画布快照（手动 / 改版前分支 / 恢复前备份） */
    public Map<String, Object> createSnapshot(Long projectId, String label, String triggerType, String overrideGraphJson) {
        String effectiveTrigger = (triggerType == null || triggerType.isBlank()) ? "MANUAL" : triggerType.trim().toUpperCase(Locale.ROOT);
        String effectiveLabel = (label == null || label.isBlank()) ? "手动快照" : label.trim();
        if (effectiveLabel.length() > 110) effectiveLabel = effectiveLabel.substring(0, 110);
        final String finalLabel = effectiveLabel;

        WorkspaceWorkflowVersion created = sqliteBusyRetry.execute("wf-snapshot-" + projectId, () ->
                transactionTemplate.execute(s -> {
                    Optional<WorkspaceWorkflowGraph> graphOpt = graphRepository.findByProjectId(projectId);
                    String json = (overrideGraphJson != null && !overrideGraphJson.isBlank())
                            ? overrideGraphJson
                            : graphOpt.map(WorkspaceWorkflowGraph::getGraphJson).orElse(null);
                    if (json == null || json.isBlank()) {
                        throw new BusinessException("NOT_FOUND", "当前画布尚无已保存内容，无法创建快照");
                    }
                    long verNo = graphOpt.map(g -> g.getVersion() != null ? g.getVersion() : 1L).orElse(1L);
                    int nodeCount = countNodesInGraph(json);
                    WorkspaceWorkflowVersion saved = versionRepository.save(WorkspaceWorkflowVersion.builder()
                            .projectId(projectId)
                            .versionNo(verNo)
                            .label(finalLabel)
                            .triggerType(effectiveTrigger)
                            .graphJson(json)
                            .nodeCount(nodeCount)
                            .createdAt(LocalDateTime.now())
                            .build());
                    pruneOldVersions(projectId);
                    return saved;
                })
        );
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", created.getId());
        out.put("versionNo", created.getVersionNo());
        out.put("label", created.getLabel());
        out.put("triggerType", created.getTriggerType());
        out.put("nodeCount", created.getNodeCount());
        out.put("createdAt", created.getCreatedAt().format(ISO_FMT));
        return out;
    }

    /** 恢复指定历史快照（自动先做 PRE_RESTORE 保护备份，再递增版本号并推送 SSE） */
    public Map<String, Object> restoreVersion(Long projectId, Long versionId) {
        WorkspaceWorkflowVersion target = versionRepository.findByIdAndProjectId(versionId, projectId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "历史快照不存在: " + versionId));

        // 1. 若当前有图，先做恢复前自动保护备份
        graphRepository.findByProjectId(projectId).ifPresent(cur -> {
            if (cur.getGraphJson() != null && !cur.getGraphJson().isBlank()) {
                try {
                    createSnapshot(projectId, "恢复前自动备份 (v" + (cur.getVersion() != null ? cur.getVersion() : 1L) + ")", "PRE_RESTORE", cur.getGraphJson());
                } catch (Exception e) {
                    log.warn("Pre-restore snapshot failed for project {}: {}", projectId, e.getMessage());
                }
            }
        });

        // 2. 强制覆盖为目标快照并递增版本号
        Map<String, Object> saved = saveGraph(projectId, target.getGraphJson(), null, true);
        saved.put("graphJson", target.getGraphJson());
        saved.put("restoredFromVersionId", target.getId());
        saved.put("nodeRuns", collectLatestNodeRuns(projectId));
        workflowSseHub.publish(projectId, "graph_restored", Map.of(
                "version", saved.get("version"),
                "restoredFromVersionId", target.getId()
        ));
        return saved;
    }

    /**
     * 画布临时媒体上传（本地灵感图首次运行物化、本地裁剪图、摄像头动作参考视频）
     * 不创建正式 WorkspaceNode，确保「项目正式素材」保险箱不被探索草稿污染。
     */
    public Map<String, Object> uploadEphemeral(Long projectId, MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new BusinessException("INVALID", "上传文件不能为空");
        }
        if (file.getSize() > MAX_EPHEMERAL_BYTES) {
            throw new BusinessException("PAYLOAD_TOO_LARGE", "临时媒体文件超过 80MB 上限");
        }
        String contentType = file.getContentType();
        if (contentType == null || contentType.isBlank()) {
            contentType = guessMimeFromFilename(file.getOriginalFilename());
        }
        try (InputStream in = file.getInputStream()) {
            String fileRef = assetStorage.put(in, contentType, "workspace", String.valueOf(projectId));
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("fileRef", fileRef);
            out.put("url", "/api/files/" + fileRef);
            out.put("contentType", contentType);
            out.put("size", file.getSize());
            return out;
        } catch (Exception e) {
            throw new BusinessException("UPLOAD_FAILED", "画布临时文件上传失败: " + e.getMessage());
        }
    }

    private int countNodesInGraph(String graphJson) {
        try {
            JsonNode root = objectMapper.readTree(graphJson);
            JsonNode nodes = root.get("nodes");
            return nodes != null && nodes.isArray() ? nodes.size() : 0;
        } catch (Exception e) {
            return 0;
        }
    }

    private void pruneOldVersions(Long projectId) {
        List<WorkspaceWorkflowVersion> all = versionRepository.findByProjectIdOrderByCreatedAtDescIdDesc(projectId);
        if (all.size() > MAX_VERSIONS_PER_PROJECT) {
            versionRepository.deleteAll(all.subList(MAX_VERSIONS_PER_PROJECT, all.size()));
        }
    }

    private static String guessMimeFromFilename(String name) {
        String low = name == null ? "" : name.toLowerCase(Locale.ROOT);
        if (low.endsWith(".png")) return "image/png";
        if (low.endsWith(".webp")) return "image/webp";
        if (low.endsWith(".gif")) return "image/gif";
        if (low.endsWith(".mp4")) return "video/mp4";
        if (low.endsWith(".webm")) return "video/webm";
        if (low.endsWith(".mov")) return "video/quicktime";
        if (low.endsWith(".mp3")) return "audio/mpeg";
        if (low.endsWith(".wav")) return "audio/wav";
        return "image/jpeg";
    }

    /**
     * 画布工具节点直接提交真实生图 / 图生视频任务（产物先停留在画布节点，不自动污染素材区）
     */
    public Map<String, Object> runCanvasToolNode(Long projectId, Long userId, WorkspaceNodeController.RunCanvasToolRequest req) {
        if (req.getWfNodeId() == null || req.getWfNodeId().isBlank()) {
            throw new BusinessException("INVALID", "缺少画布节点 ID");
        }
        String mediaType = req.getMediaType() != null ? req.getMediaType().trim().toUpperCase(Locale.ROOT) : "IMAGE";
        if (!"IMAGE".equals(mediaType) && !"VIDEO".equals(mediaType)) {
            throw new BusinessException("UNSUPPORTED", "当前阶段画布直连运行仅开放生图与图生视频，其他工具将在下阶段接入");
        }
        String prompt = req.getPrompt() != null ? req.getPrompt().trim() : "";
        if (prompt.isEmpty()) {
            throw new BusinessException("INVALID", "请先填写提示词后再运行节点");
        }
        // / 挂载的技能：把 SKILL.md 正文注入生成提示词（技能不进提示词文本框，避免污染用户原文）
        String effectivePrompt = withSkillContext(prompt, req.getSkillIds());

        JobType jobType = "VIDEO".equals(mediaType)
                ? JobType.WORKSPACE_GENERATE_VIDEO
                : JobType.WORKSPACE_GENERATE_IMAGE;

        String takeId = "wf-" + UUID.randomUUID().toString().substring(0, 10);
        Map<String, Object> jobInput = new LinkedHashMap<>();
        jobInput.put("projectId", projectId);
        jobInput.put("workspaceNodeId", 0L);
        jobInput.put("wfNodeId", req.getWfNodeId());
        jobInput.put("takeId", takeId);
        jobInput.put("prompt", effectivePrompt);
        if (req.getModel() != null && !req.getModel().isBlank()) {
            jobInput.put("model", req.getModel().trim());
        }
        jobInput.put("aspectRatio", req.getAspectRatio() != null && !req.getAspectRatio().isBlank() ? req.getAspectRatio() : "16:9");
        jobInput.put("resolution", req.getResolution() != null && !req.getResolution().isBlank()
                ? req.getResolution()
                : ("VIDEO".equals(mediaType) ? "768P" : "2K"));
        Integer rawDur = req.getDurationSec();
        int normalizedDur = rawDur == null ? 5 : (rawDur == -1 ? -1 : Math.max(2, Math.min(45, rawDur)));
        jobInput.put("durationSec", normalizedDur);
        List<String> referenceFileRefs = req.getReferenceFileRefs() != null ? req.getReferenceFileRefs() : List.of();
        List<String> referenceLabels = req.getReferenceLabels() != null ? req.getReferenceLabels() : List.of();
        // 仅视频需要生成模式（优先基于槽位提示确定性推断，零 LLM 等待；无显式提示才走轻量回退）
        String resolvedMode = "VIDEO".equals(mediaType)
                ? resolveModeFast(req, prompt, referenceFileRefs, userId)
                : "reference";
        jobInput.put("mode", resolvedMode);
        jobInput.put("count", 1);
        jobInput.put("referenceFileRefs", referenceFileRefs);
        jobInput.put("referenceLabels", referenceLabels);

        String inputJson;
        try {
            inputJson = objectMapper.writeValueAsString(jobInput);
        } catch (Exception e) {
            throw new BusinessException("INTERNAL", "任务参数序列化失败: " + e.getMessage());
        }

        // targetType="WF_NODE" + wfNodeId：支持同项目不同画布节点真并行，仅阻止同一节点重复提交
        GenerationJob job = GenerationJob.builder()
                .userId(userId)
                .type(jobType)
                .targetType("WF_NODE")
                .targetId(projectId)
                .wfNodeId(req.getWfNodeId())
                .status(JobStatus.PENDING)
                .modelId(req.getModel())
                .input(inputJson)
                .build();

        jobSubmissionGuard.assertSubmittable(job);

        GenerationJob savedJob = sqliteBusyRetry.execute("wf-submit-job-" + projectId, () ->
                transactionTemplate.execute(s -> jobRepository.save(job)));

        // 广播实时 SSE（前端直接合流，不依赖 graph_json 竞争写回）
        workflowSseHub.publish(projectId, "job_submitted", Map.of(
                "wfNodeId", req.getWfNodeId(),
                "jobId", savedJob.getId(),
                "status", "running",
                "mediaType", mediaType
        ));

        // 兼容旧版 /legacy：轻量补丁记录 running 与 jobId（不递增乐观锁 version，避免打断前端防抖保存）
        updateWorkflowNodeState(projectId, req.getWfNodeId(), node -> {
            node.put("status", "running");
            node.put("jobId", savedJob.getId());
            node.put("errorMsg", null);
        });

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("jobId", savedJob.getId());
        out.put("status", savedJob.getStatus().name());
        out.put("wfNodeId", req.getWfNodeId());
        out.put("mediaType", mediaType);
        out.put("mode", resolvedMode);
        return out;
    }

    private String resolveModeFast(WorkspaceNodeController.RunCanvasToolRequest req,
                                   String prompt, List<String> referenceFileRefs, Long userId) {
        if (req.getMode() != null && !req.getMode().isBlank()) {
            return normalizeMode(req.getMode());
        }
        if (referenceFileRefs == null || referenceFileRefs.isEmpty()) {
            return "text";
        }
        boolean hasStart = Boolean.TRUE.equals(req.getHasStartFrame());
        boolean hasEnd = Boolean.TRUE.equals(req.getHasEndFrame());
        boolean hasRefVideo = Boolean.TRUE.equals(req.getHasRefVideo());
        if (hasRefVideo) return "reference";
        if (hasStart && hasEnd) return "first-last-frame";
        if (hasStart) return "first-frame";
        // 检测是否存在显式视频参考文件
        for (String ref : referenceFileRefs) {
            String low = ref == null ? "" : ref.toLowerCase(Locale.ROOT);
            if (low.endsWith(".mp4") || low.endsWith(".mov") || low.endsWith(".webm") || low.endsWith(".m4v")) {
                return "reference";
            }
        }
        if (req.getHasStartFrame() != null || req.getHasEndFrame() != null || req.getHasRefVideo() != null) {
            // 新版前端已明确传递槽位信息且未绑定首尾帧 → 直接走 reference，零 LLM 延迟
            return "reference";
        }
        return resolveMode(req.getMode(), prompt, referenceFileRefs, userId);
    }

    /**
     * 把用户挂载的技能正文拼到生成提示词后面：技能作为「编排规范」，用户提示词作为「本次要求」。
     * 技能不存在或正文为空时静默跳过，不影响本次生成。
     */
    private String withSkillContext(String prompt, List<String> skillIds) {
        if (skillIds == null || skillIds.isEmpty()) {
            return prompt;
        }
        List<String> ids = skillIds.stream()
                .filter(Objects::nonNull)
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .distinct()
                .toList();
        if (ids.isEmpty()) {
            return prompt;
        }
        Map<String, SkillLibraryItem> found = new HashMap<>();
        for (SkillLibraryItem item : skillLibraryRepository.findByExternalIdIn(ids)) {
            found.put(item.getExternalId(), item);
        }
        StringBuilder sb = new StringBuilder(prompt);
        sb.append("\n\n---\n## 已挂载的创作技能（请严格按以下规范编排本次生成）\n");
        boolean any = false;
        for (String id : ids) {
            SkillLibraryItem skill = found.get(id);
            if (skill == null || skill.getContentMd() == null || skill.getContentMd().isBlank()) {
                continue;
            }
            any = true;
            String md = skill.getContentMd();
            if (md.length() > MAX_SKILL_MD_CHARS) {
                md = md.substring(0, MAX_SKILL_MD_CHARS) + "\n...(技能正文过长已截断)";
            }
            sb.append("\n### 技能：《").append(skill.getName()).append("》\n").append(md).append("\n");
        }
        if (!any) {
            return prompt;
        }
        sb.append("\n---\n## 本次具体要求\n").append(prompt);
        return sb.toString();
    }

    /**
     * 生成模式：前端不再提交 mode（工具节点已去掉模式分段器），由 Agent 轻量判断；
     * 判断失败或超时 → 回退「无参考 → text，否则 reference」。历史遗留的下划线取值一并归一。
     */
    private String resolveMode(String rawMode, String prompt, List<String> referenceFileRefs, Long userId) {
        String mode = rawMode == null ? "" : rawMode.trim();
        if (!mode.isEmpty()) {
            return normalizeMode(mode);
        }
        try {
            String judged = CompletableFuture
                    .supplyAsync(() -> {
                        Long prev = UserContext.get();
                        try {
                            if (userId != null) UserContext.setUserId(userId);
                            return judgeModeByAgent(prompt, referenceFileRefs);
                        } finally {
                            if (prev != null) UserContext.setUserId(prev);
                            else UserContext.clear();
                        }
                    })
                    .orTimeout(8, TimeUnit.SECONDS)
                    .exceptionally(e -> null)
                    .join();
            if (judged != null && !judged.isBlank()) {
                log.info("Agent 判定生成模式: {}", judged);
                return normalizeMode(judged);
            }
        } catch (Exception e) {
            log.warn("生成模式轻量判断失败，回退规则: {}", e.getMessage());
        }
        return referenceFileRefs.isEmpty() ? "text" : "reference";
    }

    private static String normalizeMode(String mode) {
        String m = mode.trim().toLowerCase(Locale.ROOT).replace('_', '-');
        return switch (m) {
            case "text", "first-frame", "first-last-frame", "reference" -> m;
            default -> "reference";
        };
    }

    private String judgeModeByAgent(String prompt, List<String> referenceFileRefs) {
        int images = 0;
        int videos = 0;
        int audios = 0;
        for (String ref : referenceFileRefs) {
            String low = ref == null ? "" : ref.toLowerCase(Locale.ROOT);
            if (low.endsWith(".mp4") || low.endsWith(".mov") || low.endsWith(".webm") || low.endsWith(".m4v")) videos++;
            else if (low.endsWith(".mp3") || low.endsWith(".wav") || low.endsWith(".m4a") || low.endsWith(".aac") || low.endsWith(".flac")) audios++;
            else images++;
        }
        String clippedPrompt = prompt.length() > 600 ? prompt.substring(0, 600) : prompt;
        String user = "可选模式：\n"
                + "- text：没有任何参考素材\n"
                + "- first-frame：只有 1 张参考图，且提示词把它当作画面起点/首帧\n"
                + "- first-last-frame：正好 2 张参考图，且提示词表达从第一张过渡到第二张（首尾帧）\n"
                + "- reference：其余情况（多图参考、参考主体/风格/场景、参考视频或音频）\n\n"
                + String.format("参考素材：图片 %d 张，视频 %d 个，音频 %d 个%n", images, videos, audios)
                + "提示词：" + clippedPrompt + "\n\n"
                + "只输出 text / first-frame / first-last-frame / reference 之一，不要解释：";

        List<Map<String, Object>> messages = List.of(
                Map.<String, Object>of("role", "system", "content", "你是视频生成模式分类器，只输出一个词。"),
                Map.<String, Object>of("role", "user", "content", user)
        );
        AgentLlmClient.StreamResult result = agentLlmClient.streamChat(messages, null, null, null);
        String content = result == null || result.content() == null ? "" : result.content().trim().toLowerCase(Locale.ROOT);
        if (content.contains("first-last-frame")) return "first-last-frame";
        if (content.contains("first-frame")) return "first-frame";
        if (content.contains("reference")) return "reference";
        if (content.contains("text")) return "text";
        return null;
    }

    /**
     * 后台生成完成后：
     * 1. 立即通过 WorkflowSseHub 毫秒级广播给前端画布；
     * 2. 兼容旧版 /legacy：轻量补丁回写 graph_json（不递增乐观锁 version，避免阻塞前端防抖保存）。
     */
    public void onCanvasJobFinished(Long projectId, String wfNodeId, boolean success,
                                    String fileRef, int cost, String errorMsg) {
        onCanvasJobFinished(projectId, wfNodeId, null, success, fileRef, cost, errorMsg);
    }

    public void onCanvasJobFinished(Long projectId, String wfNodeId, Long jobId, boolean success,
                                    String fileRef, int cost, String errorMsg) {
        if (projectId == null || projectId <= 0 || wfNodeId == null || wfNodeId.isBlank()) {
            return;
        }
        try {
            Map<String, Object> ssePayload = new LinkedHashMap<>();
            ssePayload.put("wfNodeId", wfNodeId);
            if (jobId != null) ssePayload.put("jobId", jobId);
            if (success && fileRef != null && !fileRef.isBlank()) {
                ssePayload.put("status", "done");
                ssePayload.put("outputFileRef", fileRef);
                ssePayload.put("outputUrl", "/api/files/" + fileRef);
                ssePayload.put("cost", cost);
                workflowSseHub.publish(projectId, "job_succeeded", ssePayload);
            } else {
                ssePayload.put("status", "error");
                ssePayload.put("errorMsg", errorMsg != null ? errorMsg : "生成失败，请重试或切换模型");
                workflowSseHub.publish(projectId, "job_failed", ssePayload);
            }
        } catch (Exception e) {
            log.warn("Failed to publish workflow SSE (project={}, wfNode={}): {}", projectId, wfNodeId, e.getMessage());
        }

        try {
            updateWorkflowNodeState(projectId, wfNodeId, node -> {
                if (success && fileRef != null && !fileRef.isBlank()) {
                    node.put("status", "done");
                    node.put("outputFileRef", fileRef);
                    node.put("outputUrl", "/api/files/" + fileRef);
                    node.put("lastCost", cost);
                    node.put("errorMsg", null);
                    node.put("jobId", null);
                } else {
                    node.put("status", "error");
                    node.put("errorMsg", errorMsg != null ? errorMsg : "生成失败，请重试或切换模型");
                    node.put("jobId", null);
                }
            });
        } catch (Exception e) {
            log.warn("Failed to sync canvas job result (project={}, wfNode={}): {}", projectId, wfNodeId, e.getMessage());
        }
    }

    @SuppressWarnings("unchecked")
    private void updateWorkflowNodeState(Long projectId, String wfNodeId, java.util.function.Consumer<Map<String, Object>> mutator) {
        sqliteBusyRetry.execute("wf-patch-node-" + projectId, () ->
                transactionTemplate.execute(status -> {
                    Optional<WorkspaceWorkflowGraph> opt = graphRepository.findByProjectId(projectId);
                    if (opt.isEmpty()) return null;
                    WorkspaceWorkflowGraph g = opt.get();
                    try {
                        Map<String, Object> root = objectMapper.readValue(g.getGraphJson(), new TypeReference<>() {});
                        Object nodesObj = root.get("nodes");
                        if (nodesObj instanceof List<?> list) {
                            boolean updated = false;
                            for (Object item : list) {
                                if (item instanceof Map<?, ?> rawMap) {
                                    Map<String, Object> m = (Map<String, Object>) rawMap;
                                    if (wfNodeId.equals(String.valueOf(m.get("id")))) {
                                        mutator.accept(m);
                                        updated = true;
                                        break;
                                    }
                                }
                            }
                            if (updated) {
                                g.setGraphJson(objectMapper.writeValueAsString(root));
                                g.setUpdatedAt(LocalDateTime.now());
                                graphRepository.save(g);
                            }
                        }
                    } catch (Exception e) {
                        log.warn("Skip patching workflow graph {}: {}", projectId, e.getMessage());
                    }
                    return null;
                })
        );
    }

    /**
     * 将项目内的素材节点保存到跨项目个人「资产库」
     */
    public Asset saveNodeToPersonalLibrary(Long projectId, Long nodeId) {
        WorkspaceNode node = nodeRepository.findById(nodeId)
                .filter(n -> Objects.equals(n.getProjectId(), projectId))
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "素材不存在: " + nodeId));

        String fileRef = null;
        String kind = node.getMediaKind() != null ? node.getMediaKind().name() : "IMAGE";
        if (node.getTakesJson() != null && !node.getTakesJson().isBlank()) {
            try {
                List<Map<String, Object>> takes = objectMapper.readValue(node.getTakesJson(), new TypeReference<>() {});
                Map<String, Object> picked = null;
                if (node.getFavoriteTakeId() != null) {
                    picked = takes.stream().filter(t -> node.getFavoriteTakeId().equals(String.valueOf(t.get("id")))).findFirst().orElse(null);
                }
                if (picked == null && !takes.isEmpty()) picked = takes.get(0);
                if (picked != null) {
                    fileRef = picked.get("fileRef") != null ? String.valueOf(picked.get("fileRef")) : null;
                    if (picked.get("kind") != null) kind = String.valueOf(picked.get("kind")).toUpperCase(Locale.ROOT);
                }
            } catch (Exception ignored) {}
        }
        if (fileRef == null || fileRef.isBlank()) {
            throw new BusinessException("INVALID", "当前素材没有可保存到资产库的媒体文件");
        }

        Asset.Category cat = switch (kind) {
            case "VIDEO" -> Asset.Category.VIDEO;
            case "AUDIO", "MUSIC" -> Asset.Category.AUDIO;
            default -> Asset.Category.OTHER;
        };
        String contentType = switch (kind) {
            case "VIDEO" -> "video/mp4";
            case "AUDIO", "MUSIC" -> "audio/mpeg";
            default -> "image/png";
        };
        final String finalFileRef = fileRef;
        return sqliteBusyRetry.execute("save-to-library-" + nodeId, () ->
                transactionTemplate.execute(s -> assetRepository.save(Asset.builder()
                        .scope(Asset.Scope.LIBRARY)
                        .projectId(null)
                        .category(cat)
                        .name(node.getTitle())
                        .fileRef(finalFileRef)
                        .contentType(contentType)
                        .tags("[\"工作台导入\"]")
                        .build()))
        );
    }

    /**
     * 从跨项目个人「资产库」批量导入素材到当前项目指定容器（或根级）
     */
    public List<WorkspaceNode> importFromPersonalLibrary(Long projectId, Long parentId, List<Long> assetIds) {
        if (assetIds == null || assetIds.isEmpty()) return List.of();
        List<WorkspaceNode> created = new ArrayList<>();
        for (Long assetId : assetIds) {
            Asset asset = assetRepository.findById(assetId).orElse(null);
            if (asset == null || asset.getFileRef() == null || asset.getFileRef().isBlank()) continue;

            WorkspaceNode.MediaKind mk = switch (asset.getCategory()) {
                case VIDEO, WORK -> WorkspaceNode.MediaKind.VIDEO;
                case AUDIO -> WorkspaceNode.MediaKind.AUDIO;
                default -> WorkspaceNode.MediaKind.IMAGE;
            };
            String takeId = "lib-" + asset.getId() + "-" + UUID.randomUUID().toString().substring(0, 6);
            Map<String, Object> take = new LinkedHashMap<>();
            take.put("id", takeId);
            take.put("kind", mk.name());
            take.put("fileRef", asset.getFileRef());
            take.put("url", "/api/files/" + asset.getFileRef());
            take.put("name", asset.getName());
            take.put("status", "READY");
            take.put("createdAt", LocalDateTime.now().format(ISO_FMT));

            WorkspaceNodeController.CreateNodeRequest req = new WorkspaceNodeController.CreateNodeRequest();
            req.setParentId(parentId);
            req.setNodeType(WorkspaceNode.NodeType.ASSET);
            req.setScopeCategory(WorkspaceNode.ScopeCategory.MEDIA);
            req.setMediaKind(mk);
            req.setTitle(asset.getName());
            req.setFavoriteTakeId(takeId);
            try {
                req.setTakesJson(objectMapper.writeValueAsString(List.of(take)));
                req.setContentJson(objectMapper.writeValueAsString(Map.of(
                        "singleAsset", true,
                        "sourceLibraryAssetId", asset.getId()
                )));
            } catch (Exception ignored) {}

            created.add(workspaceNodeService.createNode(projectId, req));
        }
        return created;
    }
}
