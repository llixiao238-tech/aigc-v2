package com.aigc.platform.workshop;

import com.aigc.platform.agent.AgentLlmClient;
import com.aigc.platform.personalization.PersonalizationContextService;
import com.aigc.platform.personalization.PersonalizationDtos;
import com.aigc.platform.shared.common.BusinessException;
import com.aigc.platform.shared.common.FileController;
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
import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.concurrent.locks.ReentrantLock;

/**
 * 画布工作流持久化（含 CAS 乐观锁与历史版本快照）、画布多节点并行直连生成、实时 SSE 广播与个人资产库互导服务
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class WorkspaceWorkflowService {

    private static final DateTimeFormatter ISO_FMT = DateTimeFormatter.ISO_LOCAL_DATE_TIME;
    static final int MAX_GRAPH_BYTES = 5 * 1024 * 1024; // 5MB
    static final int MAX_VERSIONS_PER_PROJECT = 30;
    private static final long MAX_EPHEMERAL_BYTES = 80L * 1024 * 1024; // 80MB (摄像头录制视频/高清图)
    private static final int PROJECT_SAVE_LOCK_STRIPES = 64;

    private final ReentrantLock[] projectSaveLocks = createProjectSaveLocks();

    private static ReentrantLock[] createProjectSaveLocks() {
        ReentrantLock[] locks = new ReentrantLock[PROJECT_SAVE_LOCK_STRIPES];
        for (int i = 0; i < locks.length; i++) {
            locks[i] = new ReentrantLock();
        }
        return locks;
    }

    ReentrantLock lockForProject(Long projectId) {
        int idx = projectId == null ? 0 : Math.floorMod(projectId.hashCode(), PROJECT_SAVE_LOCK_STRIPES);
        return projectSaveLocks[idx];
    }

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
    private final PersonalizationContextService personalizationContextService;
    private final FileController fileController;

    /** 单个 STYLE 技能注入扩散提示词的片段上限 */
    private static final int MAX_STYLE_FRAGMENT_CHARS = 400;
    /** 全部技能合计附加进扩散提示词的总开销上限 */
    private static final int MAX_TOTAL_SKILL_PROMPT_CHARS = 1000;
    /** 自动附加 STYLE 技能参考图时的总参考图上限 */
    private static final int MAX_AUTO_REF_IMAGES = 6;

    public Map<String, Object> getGraph(Long projectId) {
        Optional<WorkspaceWorkflowGraph> opt = graphRepository.findByProjectId(projectId);
        Map<String, Map<String, Object>> nodeRuns = collectLatestNodeRuns(projectId);
        String rawGraphJson = opt.map(WorkspaceWorkflowGraph::getGraphJson).orElse(null);
        // 读侧合并运行态（不修改 DB 且不绕过 CAS）：兼容旧版 /legacy 直接读 graphJson，无命中运行态时保持原串 100% 字节无损
        String effectiveGraphJson = mergeNodeRunsIntoGraphJson(rawGraphJson, nodeRuns);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("projectId", projectId);
        out.put("graphJson", effectiveGraphJson);
        out.put("version", opt.map(g -> g.getVersion() != null ? g.getVersion() : 1L).orElse(0L));
        out.put("updatedAt", opt.map(g -> g.getUpdatedAt() != null ? g.getUpdatedAt().format(ISO_FMT) : null).orElse(null));
        out.put("nodeRuns", nodeRuns);
        return out;
    }

    /**
     * 纯读侧合并：将 generation_job 实时投影合入返回给前端的 graphJson 副本（绝不回写 DB、不破坏乐观锁）。
     * 当 nodeRuns 为空或画布中没有任何节点命中运行态时，直接返回原始字符串确保 100% 字节级往返保真。
     */
    @SuppressWarnings("unchecked")
    private String mergeNodeRunsIntoGraphJson(String rawGraphJson, Map<String, Map<String, Object>> nodeRuns) {
        if (rawGraphJson == null || rawGraphJson.isBlank() || nodeRuns == null || nodeRuns.isEmpty()) {
            return rawGraphJson;
        }
        try {
            Map<String, Object> root = objectMapper.readValue(rawGraphJson, new TypeReference<>() {});
            Object nodesObj = root.get("nodes");
            if (!(nodesObj instanceof List<?> list) || list.isEmpty()) {
                return rawGraphJson;
            }
            boolean changed = false;
            for (Object item : list) {
                if (!(item instanceof Map<?, ?> rawMap)) continue;
                Map<String, Object> m = (Map<String, Object>) rawMap;
                Object idObj = m.get("id");
                if (idObj == null) continue;
                Map<String, Object> run = nodeRuns.get(String.valueOf(idObj));
                if (run == null) continue;
                String status = String.valueOf(run.getOrDefault("status", "idle"));
                m.put("status", status);
                if ("running".equals(status)) {
                    m.put("jobId", run.get("jobId"));
                    m.put("errorMsg", null);
                } else if ("done".equals(status)) {
                    if (run.get("outputFileRef") != null) {
                        m.put("outputFileRef", run.get("outputFileRef"));
                        m.put("outputUrl", run.get("outputUrl"));
                    }
                    Object costObj = run.get("cost");
                    if (costObj instanceof Number n && n.intValue() > 0) {
                        m.put("lastCost", n.intValue());
                    }
                    m.put("errorMsg", null);
                    m.put("jobId", null);
                } else if ("error".equals(status)) {
                    m.put("errorMsg", run.get("errorMsg"));
                    m.put("jobId", null);
                } else {
                    m.put("jobId", null);
                }
                changed = true;
            }
            return changed ? objectMapper.writeValueAsString(root) : rawGraphJson;
        } catch (Exception e) {
            log.debug("Skip read-side nodeRuns merge: {}", e.getMessage());
            return rawGraphJson;
        }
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
        validateGraphJson(graphJson);
        boolean forceWrite = Boolean.TRUE.equals(force);
        ReentrantLock projectLock = lockForProject(projectId);
        projectLock.lock();
        WorkspaceWorkflowGraph saved;
        try {
            saved = sqliteBusyRetry.execute("save-wf-graph-" + projectId, () ->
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
        } finally {
            projectLock.unlock();
        }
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
        if (overrideGraphJson != null && !overrideGraphJson.isBlank()) {
            if (overrideGraphJson.getBytes(StandardCharsets.UTF_8).length > MAX_GRAPH_BYTES) {
                throw new BusinessException("PAYLOAD_TOO_LARGE", "画布快照超过 5MB 上限");
            }
            validateGraphJson(overrideGraphJson);
        }
        String effectiveTrigger = (triggerType == null || triggerType.isBlank()) ? "MANUAL" : triggerType.trim().toUpperCase(Locale.ROOT);
        String effectiveLabel = (label == null || label.isBlank()) ? "手动快照" : label.trim();
        final String finalLabel = truncateSafeLabel(effectiveLabel, 110);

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
                    versionRepository.pruneOldVersions(projectId, MAX_VERSIONS_PER_PROJECT);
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

    /** 恢复指定历史快照（单事务原子完成 PRE_RESTORE 保护备份 + 快照清理 + 画布覆盖递增版本，杜绝并发 503 与孤儿备份） */
    public Map<String, Object> restoreVersion(Long projectId, Long versionId) {
        ReentrantLock projectLock = lockForProject(projectId);
        projectLock.lock();
        Map<String, Object> restored;
        try {
            restored = sqliteBusyRetry.execute("wf-restore-" + projectId, () ->
                    transactionTemplate.execute(s -> {
                        WorkspaceWorkflowVersion target = versionRepository.findByIdAndProjectId(versionId, projectId)
                                .orElseThrow(() -> new BusinessException("NOT_FOUND", "历史快照不存在: " + versionId));
                        String targetJson = target.getGraphJson();
                        if (targetJson == null || targetJson.isBlank()) {
                            throw new BusinessException("INVALID", "目标历史快照内容为空，无法恢复");
                        }
                        if (targetJson.getBytes(StandardCharsets.UTF_8).length > MAX_GRAPH_BYTES) {
                            throw new BusinessException("PAYLOAD_TOO_LARGE", "目标历史快照超过 5MB 上限");
                        }
                        validateGraphJson(targetJson);

                        Optional<WorkspaceWorkflowGraph> existingOpt = graphRepository.findByProjectId(projectId);
                        LocalDateTime now = LocalDateTime.now();

                        // 1. 若当前有图，在同一事务内先做 PRE_RESTORE 自动保护备份并单 SQL 清理旧快照
                        if (existingOpt.isPresent()) {
                            WorkspaceWorkflowGraph cur = existingOpt.get();
                            String curJson = cur.getGraphJson();
                            long curVer = cur.getVersion() != null ? cur.getVersion() : 1L;
                            if (curJson != null && !curJson.isBlank()) {
                                versionRepository.save(WorkspaceWorkflowVersion.builder()
                                        .projectId(projectId)
                                        .versionNo(curVer)
                                        .label(truncateSafeLabel("恢复前自动备份 (v" + curVer + ")", 110))
                                        .triggerType("PRE_RESTORE")
                                        .graphJson(curJson)
                                        .nodeCount(countNodesInGraph(curJson))
                                        .createdAt(now)
                                        .build());
                                versionRepository.pruneOldVersions(projectId, MAX_VERSIONS_PER_PROJECT);
                            }
                            cur.setGraphJson(targetJson);
                            cur.setVersion(curVer + 1L);
                            cur.setUpdatedAt(now);
                            WorkspaceWorkflowGraph savedEntity = graphRepository.save(cur);
                            Map<String, Object> res = new LinkedHashMap<>();
                            res.put("projectId", projectId);
                            res.put("version", savedEntity.getVersion() != null ? savedEntity.getVersion() : curVer + 1L);
                            res.put("updatedAt", savedEntity.getUpdatedAt() != null ? savedEntity.getUpdatedAt().format(ISO_FMT) : now.format(ISO_FMT));
                            res.put("ok", true);
                            res.put("graphJson", targetJson);
                            res.put("restoredFromVersionId", target.getId());
                            return res;
                        }

                        WorkspaceWorkflowGraph createdEntity = graphRepository.save(WorkspaceWorkflowGraph.builder()
                                .projectId(projectId)
                                .graphJson(targetJson)
                                .version(1L)
                                .updatedAt(now)
                                .build());
                        Map<String, Object> res = new LinkedHashMap<>();
                        res.put("projectId", projectId);
                        res.put("version", createdEntity.getVersion() != null ? createdEntity.getVersion() : 1L);
                        res.put("updatedAt", createdEntity.getUpdatedAt() != null ? createdEntity.getUpdatedAt().format(ISO_FMT) : now.format(ISO_FMT));
                        res.put("ok", true);
                        res.put("graphJson", targetJson);
                        res.put("restoredFromVersionId", target.getId());
                        return res;
                    })
            );
        } finally {
            projectLock.unlock();
        }

        Map<String, Map<String, Object>> nodeRuns = collectLatestNodeRuns(projectId);
        restored.put("graphJson", mergeNodeRunsIntoGraphJson(String.valueOf(restored.get("graphJson")), nodeRuns));
        restored.put("nodeRuns", nodeRuns);
        workflowSseHub.publish(projectId, "graph_restored", Map.of(
                "version", restored.get("version"),
                "restoredFromVersionId", restored.get("restoredFromVersionId")
        ));
        return restored;
    }

    /** 按 Unicode 码点安全截断快照标签，既不超 maxChars 个 UTF-16 码元，也绝不在 Emoji 代理对中间劈裂 */
    static String truncateSafeLabel(String raw, int maxChars) {
        if (raw == null || raw.length() <= maxChars) {
            return raw;
        }
        int cpLimit = raw.codePointCount(0, maxChars);
        int end = raw.offsetByCodePoints(0, cpLimit);
        while (end > maxChars && cpLimit > 0) {
            cpLimit--;
            end = raw.offsetByCodePoints(0, cpLimit);
        }
        if (end > 0 && Character.isHighSurrogate(raw.charAt(end - 1))) {
            end--;
        }
        return raw.substring(0, end);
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

    /**
     * 强校验画布持久化 JSON 必须是完整合法的 JSON 对象且包含 nodes 数组，
     * 防止损坏/截断字符串静默入库导致下次打开清空整张画布。
     */
    void validateGraphJson(String graphJson) {
        try (JsonParser parser = objectMapper.getFactory().createParser(graphJson)) {
            JsonNode root = objectMapper.readTree(parser);
            if (root == null || !root.isObject()) {
                throw new BusinessException("INVALID", "graphJson 必须是合法的 JSON 对象");
            }
            if (parser.nextToken() != null) {
                throw new BusinessException("INVALID", "graphJson 包含多余的非法尾随内容");
            }
            JsonNode nodes = root.get("nodes");
            if (nodes == null || !nodes.isArray()) {
                throw new BusinessException("INVALID", "graphJson 缺少合法的 nodes 数组，拒绝覆盖画布");
            }
        } catch (BusinessException e) {
            throw e;
        } catch (Exception e) {
            throw new BusinessException("INVALID", "graphJson 不是合法的 JSON 格式，拒绝保存");
        }
    }

    int countNodesInGraph(String graphJson) {
        try {
            JsonNode root = objectMapper.readTree(graphJson);
            JsonNode nodes = root.get("nodes");
            return nodes != null && nodes.isArray() ? nodes.size() : 0;
        } catch (Exception e) {
            return 0;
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
        if (!"IMAGE".equals(mediaType) && !"VIDEO".equals(mediaType) && !"AUDIO".equals(mediaType)) {
            throw new BusinessException("UNSUPPORTED", "当前画布直连运行开放生图、图生视频与配音合成(audio.tts)");
        }
        String prompt = req.getPrompt() != null ? req.getPrompt().trim() : "";
        if (prompt.isEmpty()) {
            throw new BusinessException("INVALID", "AUDIO".equals(mediaType) ? "请先填写配音台词后再运行节点" : "请先填写提示词后再运行节点");
        }

        String rawToolId = req.getToolId() != null ? req.getToolId().trim().toLowerCase(Locale.ROOT) : "";
        String effectiveToolId = !rawToolId.isEmpty() ? rawToolId : switch (mediaType) {
            case "VIDEO" -> "video.generate";
            case "AUDIO" -> "audio.tts";
            default -> "image.generate";
        };
        boolean isProcessTool = effectiveToolId.endsWith(".process");
        boolean isGenerateMedia = ("IMAGE".equals(mediaType) || "VIDEO".equals(mediaType)) && !isProcessTool;
        boolean muted = Boolean.TRUE.equals(req.getPersonalizationMuted());
        boolean skipDefaultSkills = Boolean.TRUE.equals(req.getSkipDefaultSkills());

        // 1. 仅在生图/生视频且请求字段缺省时，按个人默认偏好做柔和回退（显式参数始终优先）
        PersonalizationDtos.GenerationDefaults defaults = (isGenerateMedia && personalizationContextService != null && userId != null)
                ? personalizationContextService.resolveGenerationDefaults(userId, muted)
                : PersonalizationDtos.GenerationDefaults.EMPTY;
        if (defaults == null) defaults = PersonalizationDtos.GenerationDefaults.EMPTY;

        String resolvedModel = (req.getModel() != null && !req.getModel().isBlank())
                ? req.getModel().trim()
                : ("VIDEO".equals(mediaType) ? defaults.videoModel()
                        : ("IMAGE".equals(mediaType) ? defaults.imageModel() : null));
        if (resolvedModel != null && resolvedModel.isBlank()) {
            resolvedModel = null;
        }
        String resolvedAspectRatio = (req.getAspectRatio() != null && !req.getAspectRatio().isBlank())
                ? req.getAspectRatio().trim()
                : (defaults.aspectRatio() != null && !defaults.aspectRatio().isBlank() ? defaults.aspectRatio().trim() : "16:9");
        Integer rawDur = req.getDurationSec();
        if (rawDur == null && isGenerateMedia && "VIDEO".equals(mediaType) && defaults.durationSec() != null) {
            rawDur = defaults.durationSec();
        }
        int normalizedDur = rawDur == null ? 5 : (rawDur == -1 ? -1 : Math.max(2, Math.min(45, rawDur)));

        // 2. 关键顺序：必须在附加任何 STYLE 技能参考图之前判定视频生成模式，避免破坏 first-frame/first-last-frame/text
        List<String> referenceFileRefs = req.getReferenceFileRefs() != null
                ? new ArrayList<>(req.getReferenceFileRefs())
                : new ArrayList<>();
        List<String> referenceLabels = req.getReferenceLabels() != null
                ? new ArrayList<>(req.getReferenceLabels())
                : new ArrayList<>();
        while (referenceLabels.size() < referenceFileRefs.size()) {
            referenceLabels.add("");
        }
        String resolvedMode = "VIDEO".equals(mediaType)
                ? resolveModeFast(req, prompt, referenceFileRefs, userId)
                : "reference";

        // 3. 编译技能（去重、租户隔离、无双重提示词、绝不把 6k WORKFLOW SKILL.md 灌入扩散模型）与视觉 DNA 后缀
        String effectivePrompt = prompt;
        if (!"AUDIO".equals(mediaType)) {
            List<String> defaultSkillIds = (isGenerateMedia && !muted && !skipDefaultSkills && personalizationContextService != null && userId != null)
                    ? personalizationContextService.resolveActiveSkillIds(userId, mediaType, muted)
                    : List.of();
            boolean allowSkillRefs = "IMAGE".equals(mediaType) || "reference".equals(resolvedMode);
            SkillCompilationResult compiled = compileSkillContext(
                    prompt, req.getSkillIds(), defaultSkillIds, userId, allowSkillRefs, referenceFileRefs, referenceLabels);
            effectivePrompt = compiled.prompt();
            if (isGenerateMedia && personalizationContextService != null && userId != null) {
                effectivePrompt = personalizationContextService.applyToGenerationPrompt(
                        userId, mediaType, effectiveToolId, effectivePrompt, compiled.hasStyleSkill(), muted);
            }
        }

        JobType jobType = switch (mediaType) {
            case "VIDEO" -> JobType.WORKSPACE_GENERATE_VIDEO;
            case "AUDIO" -> JobType.WORKSPACE_GENERATE_AUDIO;
            default -> JobType.WORKSPACE_GENERATE_IMAGE;
        };

        String takeId = "wf-" + UUID.randomUUID().toString().substring(0, 10);
        Map<String, Object> jobInput = new LinkedHashMap<>();
        jobInput.put("projectId", projectId);
        jobInput.put("workspaceNodeId", 0L);
        jobInput.put("wfNodeId", req.getWfNodeId());
        jobInput.put("takeId", takeId);
        jobInput.put("prompt", effectivePrompt);
        if (resolvedModel != null) {
            jobInput.put("model", resolvedModel);
        }
        jobInput.put("aspectRatio", resolvedAspectRatio);
        jobInput.put("resolution", req.getResolution() != null && !req.getResolution().isBlank()
                ? req.getResolution()
                : ("VIDEO".equals(mediaType) ? "768P" : "2K"));
        jobInput.put("durationSec", normalizedDur);
        jobInput.put("audioOn", !Boolean.FALSE.equals(req.getAudioOn()));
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
                .modelId(resolvedModel)
                .input(inputJson)
                .build();

        // 原子持锁完成「模型/配额/同节点去重校验 + 任务落库」，消除 REQUIRES_NEW 分离事务导致的 TOCTOU 双提交双扣费竞态
        GenerationJob savedJob = jobSubmissionGuard.checkAndSubmit(job, () ->
                sqliteBusyRetry.execute("wf-submit-job-" + projectId, () ->
                        transactionTemplate.execute(s -> jobRepository.save(job))));

        // 广播实时 SSE（前端直接合流；旧版 /legacy 由 getGraph 读侧合并 nodeRuns，彻底消除绕过 CAS 写 graph_json）
        workflowSseHub.publish(projectId, "job_submitted", Map.of(
                "wfNodeId", req.getWfNodeId(),
                "jobId", savedJob.getId(),
                "status", "running",
                "mediaType", mediaType
        ));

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
        if (hasStart && hasEnd) {
            if (referenceFileRefs.size() > 2) {
                log.warn("first-last-frame received {} references (>2); routing safely to reference mode", referenceFileRefs.size());
                return "reference";
            }
            return "first-last-frame";
        }
        if (hasStart) {
            // 若同时接入首帧与额外参考图（如角色定妆照），first-frame 模式会导致上游适配器只取第 1 张而静默丢弃其余参考图；
            // 安全转走全能 reference 模式保留全部参考图，避免主体锁脸被静默截断。
            if (referenceFileRefs.size() > 1) {
                log.info("first-frame received {} references (>1); routing safely to reference mode to preserve all refs",
                        referenceFileRefs.size());
                return "reference";
            }
            return "first-frame";
        }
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
        // 确定性兜底：无参考走 text，有参考走 reference（彻底移除 8s 阻塞 HTTP 线程的 LLM 模式猜测）
        return referenceFileRefs.isEmpty() ? "text" : "reference";
    }

    public record SkillCompilationResult(String prompt, boolean hasStyleSkill) {}

    /**
     * 编译技能到生成提示词与参考图：
     * 1. 用户原文只出现一次（根治旧版双重提示词拼接 Bug），完整保留 @引用 与 [区域N]/[框N]；
     * 2. 严格租户隔离：只允许 ownerId == null || ownerId.equals(userId) 的技能；
     * 3. 显式挂载 STYLE 技能时自动压制默认激活的 STYLE 技能；
     * 4. 仅提取精炼 promptFragment（单条 <=400c，总技能开销 <=1000c）；WORKFLOW（含历史 skillType=null）绝不把 6k contentMd 灌进生图/生视频接口；
     * 5. 仅当 allowSkillRefs=true（IMAGE 或 VIDEO reference 模式）且参考图数 <6 时，附加经 canAccess && exists 校验的 STYLE refAssets。
     */
    public SkillCompilationResult compileSkillContext(
            String prompt,
            List<String> explicitSkillIds,
            List<String> defaultSkillIds,
            Long userId,
            boolean allowSkillRefs,
            List<String> referenceFileRefs,
            List<String> referenceLabels
    ) {
        List<String> explicitIds = sanitizeSkillIds(explicitSkillIds);
        List<String> defaultIds = sanitizeSkillIds(defaultSkillIds);
        if (explicitIds.isEmpty() && defaultIds.isEmpty()) {
            return new SkillCompilationResult(prompt, false);
        }

        LinkedHashSet<String> allIds = new LinkedHashSet<>(explicitIds);
        allIds.addAll(defaultIds);

        Map<String, SkillLibraryItem> found = new HashMap<>();
        List<SkillLibraryItem> loaded = skillLibraryRepository.findByExternalIdIn(allIds);
        if (loaded != null) {
            for (SkillLibraryItem item : loaded) {
                if (item == null || item.getExternalId() == null) continue;
                // 租户隔离：跨账号私有技能一律忽略
                if (item.getOwnerId() != null && !Objects.equals(item.getOwnerId(), userId)) {
                    continue;
                }
                found.put(item.getExternalId(), item);
            }
        }

        boolean hasExplicitStyle = false;
        for (String id : explicitIds) {
            SkillLibraryItem s = found.get(id);
            if (s != null && "STYLE".equalsIgnoreCase(s.effectiveSkillType())) {
                hasExplicitStyle = true;
                break;
            }
        }

        Set<String> explicitSet = new HashSet<>(explicitIds);
        List<SkillLibraryItem> ordered = new ArrayList<>();
        for (String id : allIds) {
            SkillLibraryItem s = found.get(id);
            if (s == null) continue;
            boolean isExplicit = explicitSet.contains(id);
            boolean isStyle = "STYLE".equalsIgnoreCase(s.effectiveSkillType());
            if (!isExplicit && isStyle && hasExplicitStyle) {
                continue; // 显式挂载 STYLE 技能压制默认 STYLE 技能
            }
            ordered.add(s);
        }

        if (ordered.isEmpty()) {
            return new SkillCompilationResult(prompt, false);
        }

        StringBuilder fragmentBuf = new StringBuilder();
        boolean hasStyleSkill = false;
        for (SkillLibraryItem skill : ordered) {
            boolean isStyle = "STYLE".equalsIgnoreCase(skill.effectiveSkillType());
            if (isStyle) {
                hasStyleSkill = true;
            }
            // WORKFLOW（含历史 null）绝不把 contentMd 灌进扩散模型，仅采用显式精炼的 promptFragment
            String frag = skill.getPromptFragment() != null ? skill.getPromptFragment().trim() : "";
            if (!frag.isEmpty()) {
                frag = frag.replaceAll("[\\r\\n]+", "；").replaceAll("\\s+", " ").trim();
                if (frag.length() > MAX_STYLE_FRAGMENT_CHARS) {
                    frag = frag.substring(0, MAX_STYLE_FRAGMENT_CHARS) + "…";
                }
                String title = skill.getName() != null ? skill.getName().trim() : "";
                String entry = title.isEmpty() ? frag : (title + "：" + frag);
                int sepLen = fragmentBuf.isEmpty() ? 0 : 1;
                int remain = MAX_TOTAL_SKILL_PROMPT_CHARS - fragmentBuf.length() - sepLen;
                if (remain >= 16) {
                    if (sepLen > 0) fragmentBuf.append('；');
                    if (entry.length() > remain) {
                        fragmentBuf.append(entry, 0, Math.max(0, remain - 1)).append('…');
                    } else {
                        fragmentBuf.append(entry);
                    }
                }
            }

            if (isStyle && allowSkillRefs && referenceFileRefs != null && referenceFileRefs.size() < MAX_AUTO_REF_IMAGES) {
                attachSkillRefAssets(skill.getRefAssetsJson(), userId, referenceFileRefs, referenceLabels);
            }
        }

        if (fragmentBuf.isEmpty()) {
            return new SkillCompilationResult(prompt, hasStyleSkill);
        }
        return new SkillCompilationResult(prompt + "\n（风格配方：" + fragmentBuf + "）", hasStyleSkill);
    }

    private static List<String> sanitizeSkillIds(List<String> raw) {
        if (raw == null || raw.isEmpty()) return List.of();
        return raw.stream()
                .filter(Objects::nonNull)
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .distinct()
                .toList();
    }

    private void attachSkillRefAssets(String refAssetsJson, Long userId,
                                      List<String> referenceFileRefs, List<String> referenceLabels) {
        if (refAssetsJson == null || refAssetsJson.isBlank() || "[]".equals(refAssetsJson.trim())) {
            return;
        }
        try {
            List<Map<String, Object>> refs = objectMapper.readValue(refAssetsJson, new TypeReference<>() {});
            for (Map<String, Object> item : refs) {
                if (referenceFileRefs.size() >= MAX_AUTO_REF_IMAGES) break;
                if (item == null) continue;
                Object refObj = item.get("fileRef");
                if (refObj == null) continue;
                String fileRef = String.valueOf(refObj).trim();
                if (fileRef.isEmpty() || referenceFileRefs.contains(fileRef)) continue;
                if (fileController != null && !fileController.canAccess(fileRef, userId)) continue;
                if (assetStorage == null || !assetStorage.exists(fileRef)) continue;
                referenceFileRefs.add(fileRef);
                if (referenceLabels != null) {
                    Object lblObj = item.get("label");
                    referenceLabels.add(lblObj != null ? String.valueOf(lblObj).trim() : "");
                }
            }
        } catch (Exception e) {
            log.debug("Skip invalid skill refAssetsJson: {}", e.getMessage());
        }
    }

    private static String normalizeMode(String mode) {
        String m = mode.trim().toLowerCase(Locale.ROOT).replace('_', '-');
        return switch (m) {
            case "text", "first-frame", "first-last-frame", "reference" -> m;
            default -> "reference";
        };
    }

    /**
     * 后台生成完成后立即通过 WorkflowSseHub 毫秒级广播给前端画布；
     * 不再绕过乐观锁写回 graph_json（由 getGraph 读侧合并 generation_job 投影，零写放大与 CAS 竞争）。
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
    }

    /**
     * 将项目内的素材节点保存到跨项目个人「常驻资产库」（Copy-on-Archive 到 personal/{uid}/...，零重复存储 + 租户隔离）
     */
    public Asset saveNodeToPersonalLibrary(Long projectId, Long nodeId) {
        return saveNodeToPersonalLibrary(projectId, UserContext.get(), nodeId);
    }

    public Asset saveNodeToPersonalLibrary(Long projectId, Long userId, Long nodeId) {
        if (userId == null) {
            throw new BusinessException("UNAUTHORIZED", "请先登录");
        }
        WorkspaceNode node = workspaceNodeService.requireNode(projectId, nodeId);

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
        if (fileController != null && !fileController.canAccess(fileRef, userId)) {
            throw new BusinessException("FORBIDDEN", "无权归档该媒体文件");
        }

        String personalPrefix = "personal/" + userId + "/";
        String archivedRef;
        if (fileRef.startsWith(personalPrefix)) {
            Optional<Asset> alreadyPersonal = assetRepository.findFirstByScopeAndOwnerIdAndFileRef(
                    Asset.Scope.LIBRARY, userId, fileRef);
            if (alreadyPersonal.isPresent()) {
                return alreadyPersonal.get();
            }
            archivedRef = fileRef;
        } else {
            // 同一源 fileRef 重复归档时幂等返回既有个人资产，避免生成冗余硬链接与重复行
            List<Asset> owned = assetRepository.findByScopeAndOwnerIdOrderByCreatedAtDesc(Asset.Scope.LIBRARY, userId);
            if (owned != null) {
                for (Asset cand : owned) {
                    if (cand != null && matchesSourceFileRef(cand.getMetaJson(), fileRef)) {
                        return cand;
                    }
                }
            }
            try {
                archivedRef = assetStorage.linkOrCopy(fileRef, "personal", String.valueOf(userId));
            } catch (IOException e) {
                throw new BusinessException("ARCHIVE_FAILED", "资产归档失败: " + e.getMessage());
            }
        }

        Optional<Asset> existing = assetRepository.findFirstByScopeAndOwnerIdAndFileRef(Asset.Scope.LIBRARY, userId, archivedRef);
        if (existing.isPresent()) {
            return existing.get();
        }

        Asset.Category cat = switch (kind) {
            case "VIDEO" -> Asset.Category.VIDEO;
            case "AUDIO", "MUSIC" -> Asset.Category.AUDIO;
            default -> Asset.Category.OTHER;
        };
        String ipKind = switch (kind) {
            case "AUDIO", "MUSIC" -> "VOICE";
            default -> "STYLE";
        };
        String contentType = switch (kind) {
            case "VIDEO" -> "video/mp4";
            case "AUDIO", "MUSIC" -> "audio/mpeg";
            default -> "image/png";
        };
        String metaJson = null;
        try {
            Map<String, Object> meta = new LinkedHashMap<>();
            meta.put("sourceFileRef", fileRef);
            meta.put("sourceNodeId", nodeId);
            metaJson = objectMapper.writeValueAsString(meta);
        } catch (Exception ignored) {}
        final String finalFileRef = archivedRef;
        final String finalMetaJson = metaJson;
        Asset saved = sqliteBusyRetry.execute("save-to-library-" + nodeId, () ->
                transactionTemplate.execute(s -> assetRepository.save(Asset.builder()
                        .scope(Asset.Scope.LIBRARY)
                        .projectId(null)
                        .ownerId(userId)
                        .sourceProjectId(projectId)
                        .ipKind(ipKind)
                        .pinned(false)
                        .category(cat)
                        .name(node.getTitle())
                        .fileRef(finalFileRef)
                        .contentType(contentType)
                        .tags("[\"工作台导入\"]")
                        .metaJson(finalMetaJson)
                        .build()))
        );
        if (personalizationContextService != null) {
            personalizationContextService.evict(userId);
        }
        return saved;
    }

    private boolean matchesSourceFileRef(String metaJson, String srcFileRef) {
        if (metaJson == null || metaJson.isBlank() || srcFileRef == null) return false;
        try {
            JsonNode node = objectMapper.readTree(metaJson);
            return srcFileRef.equals(node.path("sourceFileRef").asText(null));
        } catch (Exception e) {
            return false;
        }
    }

    /**
     * 从跨项目个人「资产库」批量导入素材到当前项目指定容器（或根级，强制多租户归属校验）
     */
    public List<WorkspaceNode> importFromPersonalLibrary(Long projectId, Long parentId, List<Long> assetIds) {
        return importFromPersonalLibrary(projectId, UserContext.get(), parentId, assetIds);
    }

    public List<WorkspaceNode> importFromPersonalLibrary(Long projectId, Long userId, Long parentId, List<Long> assetIds) {
        if (assetIds == null || assetIds.isEmpty()) return List.of();
        List<WorkspaceNode> created = new ArrayList<>();
        for (Long assetId : assetIds) {
            Asset asset = assetRepository.findById(assetId).orElse(null);
            if (asset == null || asset.getFileRef() == null || asset.getFileRef().isBlank()) continue;
            if (asset.getOwnerId() != null && !Objects.equals(asset.getOwnerId(), userId)) {
                throw new BusinessException("FORBIDDEN", "无权导入他人的个人资产");
            }
            if (fileController != null && !fileController.canAccess(asset.getFileRef(), userId)) {
                throw new BusinessException("FORBIDDEN", "无权访问该资产文件");
            }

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
