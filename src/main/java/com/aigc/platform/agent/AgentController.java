package com.aigc.platform.agent;

import com.aigc.platform.account.PlatformModelCatalog;
import com.aigc.platform.skills.SkillLibraryItem;
import com.aigc.platform.skills.SkillLibraryRepository;
import com.aigc.platform.workshop.ProjectAccessGuard;
import jakarta.servlet.http.HttpServletRequest;
import lombok.Data;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * 工作台导演 Agent REST & SSE 控制器
 */
@RestController
@RequestMapping("/api/workshop/projects/{projectId}/agent")
@RequiredArgsConstructor
public class AgentController {

    private final AgentOrchestrator orchestrator;
    private final AgentSessionRepository sessionRepository;
    private final AgentSseHub sseHub;
    private final ProjectAccessGuard accessGuard;
    private final SkillLibraryRepository skillLibraryRepository;
    private final PlatformModelCatalog modelCatalog;
    private final VisualReferenceSearchService visualReferenceSearchService;

    private Long currentUserId(HttpServletRequest req) {
        Object attr = req.getAttribute("userId");
        return attr instanceof Number n ? n.longValue() : 1L;
    }

    @GetMapping("/sessions")
    public List<AgentSession> listSessions(@PathVariable Long projectId, HttpServletRequest req) {
        accessGuard.checkProject(projectId);
        return orchestrator.listOrCreateSessions(projectId, currentUserId(req));
    }

    @PostMapping("/sessions")
    public AgentSession createSession(@PathVariable Long projectId,
                                      @RequestBody(required = false) CreateSessionRequest body,
                                      HttpServletRequest req) {
        accessGuard.checkProject(projectId);
        return orchestrator.createSession(projectId, currentUserId(req), body != null ? body.getTitle() : null);
    }

    @PostMapping("/sessions/preview")
    public Map<String, Object> openPreviewSession(@PathVariable Long projectId,
                                                  @RequestBody OpenPreviewRequest body,
                                                  HttpServletRequest req) {
        accessGuard.checkProject(projectId);
        return orchestrator.openPreviewSession(projectId, currentUserId(req), body.getNodeId(), body.getTakeId());
    }

    @PatchMapping("/sessions/{sessionId}")
    public AgentSession updateSession(@PathVariable Long projectId,
                                      @PathVariable Long sessionId,
                                      @RequestBody UpdateSessionRequest body) {
        accessGuard.checkProject(projectId);
        return orchestrator.updateSession(
                projectId, sessionId,
                body.getTitle(),
                body.getPermissionMode(),
                body.getCustomPermsJson(),
                body.getAutoAdvance(),
                body.getPinnedSkills()
        );
    }

    @DeleteMapping("/sessions/{sessionId}")
    public Map<String, Object> deleteSession(@PathVariable Long projectId, @PathVariable Long sessionId) {
        accessGuard.checkProject(projectId);
        orchestrator.deleteSession(projectId, sessionId);
        return Map.of("ok", true);
    }

    @GetMapping("/sessions/{sessionId}/messages")
    public Map<String, Object> getSessionDetail(@PathVariable Long projectId, @PathVariable Long sessionId) {
        accessGuard.checkProject(projectId);
        return orchestrator.getSessionDetail(projectId, sessionId);
    }

    @GetMapping(value = "/sessions/{sessionId}/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter streamSession(@PathVariable Long projectId, @PathVariable Long sessionId) {
        accessGuard.checkProject(projectId);
        if (sessionRepository.findByIdAndProjectId(sessionId, projectId).isEmpty()) {
            throw new com.aigc.platform.shared.common.BusinessException("FORBIDDEN", "会话不存在或无权访问");
        }
        return sseHub.subscribe(sessionId);
    }

    @PostMapping("/sessions/{sessionId}/turns")
    public Map<String, Object> startTurn(@PathVariable Long projectId,
                                         @PathVariable Long sessionId,
                                         @RequestBody StartTurnRequest body,
                                         HttpServletRequest req) {
        accessGuard.checkProject(projectId);
        AgentRun run = orchestrator.startTurn(
                projectId, sessionId, currentUserId(req),
                body.getText(),
                body.getRefs(),
                body.getPinnedSkillIds(),
                body.getPermissionMode(),
                body.getAutoAdvance(),
                body.getAllowedModelIds()
        );
        return Map.of("runId", run.getId(), "status", run.getStatus().name());
    }

    @PostMapping("/runs/{runId}/answer")
    public Map<String, Object> answer(@PathVariable Long projectId,
                                      @PathVariable Long runId,
                                      @RequestBody AnswerRequest body,
                                      HttpServletRequest req) {
        accessGuard.checkProject(projectId);
        AgentRun run = orchestrator.submitUserAnswers(projectId, runId, currentUserId(req),
                body.getAnswers() != null ? body.getAnswers() : Map.of());
        return Map.of("runId", run.getId(), "status", run.getStatus().name());
    }

    /**
     * 安全代理预览网络检索的候选参考图（仅放行本服务检索出的白名单 pid，防止防盗链 403 与 SSRF）
     */
    @GetMapping("/visual-ref/proxy")
    public ResponseEntity<byte[]> proxyVisualRef(@PathVariable Long projectId,
                                                 @RequestParam String pid,
                                                 @RequestParam(defaultValue = "false") boolean orig) {
        accessGuard.checkProject(projectId);
        VisualReferenceSearchService.CachedBytes img = visualReferenceSearchService.fetchProxiedPreview(pid, orig);
        MediaType mt = MediaType.IMAGE_JPEG;
        try {
            if (img.contentType() != null && !img.contentType().isBlank()) {
                mt = MediaType.parseMediaType(img.contentType());
            }
        } catch (Exception ignored) {}
        return ResponseEntity.ok()
                .contentType(mt)
                .header(HttpHeaders.CACHE_CONTROL, "private, max-age=3600")
                .body(img.bytes());
    }

    /**
     * 用户在视觉选型卡中直接上传自己的参考图（仅存项目存储，不新建素材目录节点）
     */
    @PostMapping(value = "/visual-ref/upload", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public Map<String, Object> uploadVisualRef(@PathVariable Long projectId,
                                               @RequestParam("file") MultipartFile file) {
        accessGuard.checkProject(projectId);
        VisualReferenceSearchService.PersistedRef saved = visualReferenceSearchService.uploadUserReferenceImage(projectId, file);
        return Map.of("fileRef", saved.fileRef(), "url", saved.url());
    }

    /**
     * 视觉参考选型卡「换一批」（0 积分、不耗模型轮次）
     */
    @PostMapping("/runs/{runId}/visual-ref/refresh")
    public Map<String, Object> refreshVisualRef(@PathVariable Long projectId,
                                                @PathVariable Long runId) {
        accessGuard.checkProject(projectId);
        Map<String, Object> updatedCard = orchestrator.refreshVisualReferences(projectId, runId);
        return Map.of("uiCard", updatedCard);
    }

    /**
     * 视觉参考选型卡「单槽位重试」（仅重绘某 1 张失败或需要重出的概念草稿）
     */
    @PostMapping("/runs/{runId}/visual-ref/retry")
    public Map<String, Object> retryVisualRefOption(@PathVariable Long projectId,
                                                    @PathVariable Long runId,
                                                    @RequestBody VisualRefRetryRequest body) {
        accessGuard.checkProject(projectId);
        Map<String, Object> updatedCard = orchestrator.retryVisualRefOption(
                projectId, runId, body != null ? body.getOptionId() : null);
        return Map.of("uiCard", updatedCard);
    }

    /**
     * 提交视觉参考选型确认（含两档使用模式：只提取特征 / 直接作为参考）
     */
    @PostMapping("/runs/{runId}/visual-ref/submit")
    public Map<String, Object> submitVisualChoice(@PathVariable Long projectId,
                                                  @PathVariable Long runId,
                                                  @RequestBody VisualChoiceSubmitRequest body,
                                                  HttpServletRequest req) {
        accessGuard.checkProject(projectId);
        AgentRun run = orchestrator.submitVisualChoice(
                projectId, runId, currentUserId(req),
                body.getOptionId(),
                body.getUsageMode(),
                body.getCustomNote(),
                body.getUploadedFileRef(),
                Boolean.TRUE.equals(body.getSkipped())
        );
        return Map.of("runId", run.getId(), "status", run.getStatus().name());
    }

    @PostMapping("/runs/{runId}/approve")
    public Map<String, Object> approve(@PathVariable Long projectId,
                                       @PathVariable Long runId,
                                       @RequestBody ApprovalRequest body,
                                       HttpServletRequest req) {
        accessGuard.checkProject(projectId);
        Map<String, Map<String, Object>> overrides = new LinkedHashMap<>();
        if (body.getItemOverrides() != null) {
            body.getItemOverrides().forEach((itemId, ov) -> {
                if (ov == null) return;
                Map<String, Object> m = new LinkedHashMap<>();
                if (ov.getPrompt() != null) m.put("prompt", ov.getPrompt());
                if (ov.getModel() != null) m.put("model", ov.getModel());
                if (ov.getAspectRatio() != null) m.put("aspectRatio", ov.getAspectRatio());
                if (ov.getResolution() != null) m.put("resolution", ov.getResolution());
                if (ov.getDurationSec() != null) m.put("durationSec", ov.getDurationSec());
                if (ov.getCount() != null) m.put("count", ov.getCount());
                if (!m.isEmpty()) overrides.put(itemId, m);
            });
        }
        AgentRun run = orchestrator.submitApproval(
                projectId, runId, currentUserId(req),
                body.isApproved(),
                body.getSelectedItemIds(),
                body.getModelOverrides(),
                overrides,
                body.getReason()
        );
        return Map.of("runId", run.getId(), "status", run.getStatus().name());
    }

    @PostMapping("/runs/{runId}/continue")
    public Map<String, Object> continueReview(@PathVariable Long projectId,
                                              @PathVariable Long runId,
                                              @RequestBody(required = false) ContinueRequest body,
                                              HttpServletRequest req) {
        accessGuard.checkProject(projectId);
        AgentRun run = orchestrator.continueAfterReview(projectId, runId, currentUserId(req),
                body != null ? body.getFeedback() : null);
        return Map.of("runId", run.getId(), "status", run.getStatus().name());
    }

    @PostMapping("/runs/{runId}/cancel")
    public Map<String, Object> cancel(@PathVariable Long projectId, @PathVariable Long runId) {
        accessGuard.checkProject(projectId);
        orchestrator.cancelRun(projectId, runId);
        return Map.of("ok", true);
    }

    /**
     * 前端 / 快捷搜索平台技能库（轻量 L1 目录）
     * 支持关键词、分类筛选与分页，默认一次 60 条，上限 500 条以便前端滚动加载全量技能
     */
    @GetMapping("/skills/quick-search")
    public Map<String, Object> quickSearchSkills(@PathVariable Long projectId,
                                                  @RequestParam(defaultValue = "") String q,
                                                  @RequestParam(defaultValue = "") String category,
                                                  @RequestParam(defaultValue = "0") int page,
                                                  @RequestParam(defaultValue = "60") int size) {
        accessGuard.checkProject(projectId);
        int safeSize = Math.min(Math.max(size, 1), 500);
        Page<SkillLibraryItem> result = skillLibraryRepository
                .search(q.trim(), category.trim(), PageRequest.of(Math.max(page, 0), safeSize, Sort.by(Sort.Direction.ASC, "name")));
        List<Map<String, Object>> items = result.getContent().stream().map(s -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("externalId", s.getExternalId());
            m.put("name", s.getName());
            m.put("categoryId", s.getCategoryId());
            m.put("categoryName", s.getCategoryName());
            m.put("description", s.getDescription());
            m.put("inputHint", s.getInputHint());
            m.put("coverUrl", s.getCoverUrl());
            m.put("refCount", s.getRefCount() != null ? s.getRefCount() : 0);
            return m;
        }).toList();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("items", items);
        out.put("total", result.getTotalElements());
        out.put("page", result.getNumber());
        out.put("size", result.getSize());
        out.put("hasMore", result.hasNext());
        return out;
    }

    /**
     * 按 externalId 批量解析技能名称与封面（用于还原已挂载技能标签）
     */
    @GetMapping("/skills/resolve")
    public List<Map<String, Object>> resolveSkills(@PathVariable Long projectId,
                                                   @RequestParam(defaultValue = "") String ids) {
        accessGuard.checkProject(projectId);
        List<String> idList = Arrays.stream(ids.split(","))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .distinct()
                .toList();
        if (idList.isEmpty()) return List.of();
        return skillLibraryRepository.findByExternalIdIn(idList).stream().map(s -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("externalId", s.getExternalId());
            m.put("name", s.getName());
            m.put("categoryId", s.getCategoryId());
            m.put("categoryName", s.getCategoryName());
            m.put("coverUrl", s.getCoverUrl());
            return m;
        }).toList();
    }

    /**
     * 创建或上传本地自定义技能（归入「我的技能」分类）
     */
    @PostMapping("/skills/custom")
    public Map<String, Object> createCustomSkill(@PathVariable Long projectId,
                                                 @RequestBody CreateCustomSkillRequest body) {
        accessGuard.checkProject(projectId);
        String name = body.getName() != null ? body.getName().trim() : "";
        if (name.isEmpty()) {
            name = "未命名技能";
        }
        String contentMd = body.getContentMd() != null ? body.getContentMd() : "";
        String desc = body.getDescription() != null && !body.getDescription().isBlank()
                ? body.getDescription().trim()
                : contentMd.replaceAll("[#*>\\r\\n]+", " ").trim();
        if (desc.length() > 180) desc = desc.substring(0, 180) + "…";

        String externalId = "custom_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
        SkillLibraryItem saved = skillLibraryRepository.save(SkillLibraryItem.builder()
                .externalId(externalId)
                .skillKey(externalId)
                .name(name)
                .description(desc)
                .categoryId("cat_custom")
                .categoryName("我的技能")
                .authorName("我的技能")
                .contentMd(contentMd)
                .refCount(0)
                .tokenEstimate(Math.max(100, contentMd.length() / 2))
                .build());

        Map<String, Object> m = new LinkedHashMap<>();
        m.put("externalId", saved.getExternalId());
        m.put("name", saved.getName());
        m.put("categoryId", saved.getCategoryId());
        m.put("categoryName", saved.getCategoryName());
        m.put("description", saved.getDescription());
        m.put("coverUrl", saved.getCoverUrl());
        m.put("refCount", 0);
        return m;
    }

    /**
     * 技能分类汇总（供输入框技能面板的分类筛选条使用）
     */
    @GetMapping("/skills/categories")
    public List<Map<String, Object>> skillCategories(@PathVariable Long projectId) {
        accessGuard.checkProject(projectId);
        return skillLibraryRepository.countByCategory().stream()
                .map(row -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("id", row[0]);
                    m.put("name", row[1] == null ? "" : row[1]);
                    m.put("count", row[2]);
                    return m;
                })
                .sorted((a, b) -> Long.compare((Long) b.get("count"), (Long) a.get("count")))
                .toList();
    }

    /**
     * 返回当前可用的图像与视频模型列表（供审批卡临时切换模型用）
     */
    @GetMapping("/models")
    public Map<String, Object> availableModels(@PathVariable Long projectId) {
        accessGuard.checkProject(projectId);
        List<PlatformModelCatalog.PlatformModel> all = modelCatalog.all();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("text", all.stream().filter(m -> "TEXT".equalsIgnoreCase(m.modality())).toList());
        out.put("video", all.stream().filter(m -> "VIDEO".equalsIgnoreCase(m.modality())).toList());
        out.put("image", all.stream().filter(m -> "IMAGE".equalsIgnoreCase(m.modality())).toList());
        out.put("threed", all.stream().filter(m -> "THREED".equalsIgnoreCase(m.modality())).toList());
        out.put("audio", all.stream().filter(m -> "AUDIO".equalsIgnoreCase(m.modality())).toList());
        return out;
    }

    @Data
    public static class CreateSessionRequest {
        private String title;
    }

    @Data
    public static class OpenPreviewRequest {
        private Long nodeId;
        private String takeId;
    }

    @Data
    public static class UpdateSessionRequest {
        private String title;
        private AgentSession.PermissionMode permissionMode;
        private String customPermsJson;
        private Boolean autoAdvance;
        private List<String> pinnedSkills;
    }

    @Data
    public static class StartTurnRequest {
        private String text;
        private List<Map<String, Object>> refs;
        private List<String> pinnedSkillIds;
        private AgentSession.PermissionMode permissionMode;
        private Boolean autoAdvance;
        /** 会话设置里勾选的可用模型 ID（null 表示本次不改动，空数组表示不限制） */
        private List<String> allowedModelIds;
    }

    @Data
    public static class AnswerRequest {
        private Map<String, Object> answers;
    }

    @Data
    public static class VisualChoiceSubmitRequest {
        private String optionId;
        private String usageMode;
        private String customNote;
        private String uploadedFileRef;
        private Boolean skipped;
    }

    @Data
    public static class VisualRefRetryRequest {
        private String optionId;
    }

    @Data
    public static class ApprovalRequest {
        private boolean approved;
        private List<String> selectedItemIds;
        private Map<String, String> modelOverrides;
        private Map<String, ItemOverride> itemOverrides;
        private String reason;
    }

    /** 审批卡里用户对单条任务的参数覆盖；空字段表示沿用 Agent 原值 */
    @Data
    public static class ItemOverride {
        private String prompt;
        private String model;
        private String aspectRatio;
        private String resolution;
        private Integer durationSec;
        private Integer count;
    }

    @Data
    public static class ContinueRequest {
        private String feedback;
    }

    @Data
    public static class CreateCustomSkillRequest {
        private String name;
        private String description;
        private String contentMd;
    }
}
