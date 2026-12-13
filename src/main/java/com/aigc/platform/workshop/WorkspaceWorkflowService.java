package com.aigc.platform.workshop;

import com.aigc.platform.agent.AgentLlmClient;
import com.aigc.platform.shared.common.BusinessException;
import com.aigc.platform.shared.common.SqliteBusyRetry;
import com.aigc.platform.shared.context.UserContext;
import com.aigc.platform.shared.task.GenerationJob;
import com.aigc.platform.shared.task.GenerationJobRepository;
import com.aigc.platform.shared.task.JobStatus;
import com.aigc.platform.shared.task.JobSubmissionGuard;
import com.aigc.platform.shared.task.JobType;
import com.aigc.platform.skills.SkillLibraryItem;
import com.aigc.platform.skills.SkillLibraryRepository;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;

/**
 * 画布工作流持久化、画布节点直连生成、与个人资产库互导服务
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class WorkspaceWorkflowService {

    private static final DateTimeFormatter ISO_FMT = DateTimeFormatter.ISO_LOCAL_DATE_TIME;

    private final WorkspaceWorkflowGraphRepository graphRepository;
    private final WorkspaceNodeRepository nodeRepository;
    private final WorkspaceNodeService workspaceNodeService;
    private final AssetRepository assetRepository;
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
        out.put("updatedAt", opt.map(g -> g.getUpdatedAt() != null ? g.getUpdatedAt().format(ISO_FMT) : null).orElse(null));
        return out;
    }

    public Map<String, Object> saveGraph(Long projectId, String graphJson) {
        if (graphJson == null || graphJson.isBlank()) {
            throw new BusinessException("INVALID", "graphJson 不能为空");
        }
        WorkspaceWorkflowGraph saved = sqliteBusyRetry.execute("save-wf-graph-" + projectId, () ->
                transactionTemplate.execute(status -> {
                    WorkspaceWorkflowGraph entity = graphRepository.findByProjectId(projectId)
                            .orElseGet(() -> WorkspaceWorkflowGraph.builder()
                                    .projectId(projectId)
                                    .graphJson("{}")
                                    .build());
                    entity.setGraphJson(graphJson);
                    entity.setUpdatedAt(LocalDateTime.now());
                    return graphRepository.save(entity);
                })
        );
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("projectId", projectId);
        out.put("updatedAt", saved.getUpdatedAt() != null ? saved.getUpdatedAt().format(ISO_FMT) : null);
        out.put("ok", true);
        return out;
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
        jobInput.put("durationSec", req.getDurationSec() != null ? Math.max(4, Math.min(15, req.getDurationSec())) : 5);
        List<String> referenceFileRefs = req.getReferenceFileRefs() != null ? req.getReferenceFileRefs() : List.of();
        List<String> referenceLabels = req.getReferenceLabels() != null ? req.getReferenceLabels() : List.of();
        // 仅视频需要生成模式（生图链路不使用 mode，避免无谓的 LLM 判断）
        jobInput.put("mode", "VIDEO".equals(mediaType)
                ? resolveMode(req.getMode(), prompt, referenceFileRefs, userId)
                : "reference");
        jobInput.put("count", 1);
        jobInput.put("referenceFileRefs", referenceFileRefs);
        jobInput.put("referenceLabels", referenceLabels);

        String inputJson;
        try {
            inputJson = objectMapper.writeValueAsString(jobInput);
        } catch (Exception e) {
            throw new BusinessException("INTERNAL", "任务参数序列化失败: " + e.getMessage());
        }

        GenerationJob job = GenerationJob.builder()
                .userId(userId)
                .type(jobType)
                .targetType("Project")
                .targetId(projectId)
                .status(JobStatus.PENDING)
                .modelId(req.getModel())
                .input(inputJson)
                .build();

        jobSubmissionGuard.assertSubmittable(job);

        GenerationJob savedJob = sqliteBusyRetry.execute("wf-submit-job-" + projectId, () ->
                transactionTemplate.execute(s -> jobRepository.save(job)));

        // 同步将画布图里该节点标记为 running 并记录 jobId，确保刷新页面状态不丢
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
        return out;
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
     * 后台生成完成后，回写画布工作流图里的节点结果（供页面刷新后也能看到最新产出）
     */
    public void onCanvasJobFinished(Long projectId, String wfNodeId, boolean success,
                                    String fileRef, int cost, String errorMsg) {
        if (projectId == null || projectId <= 0 || wfNodeId == null || wfNodeId.isBlank()) {
            return;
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
