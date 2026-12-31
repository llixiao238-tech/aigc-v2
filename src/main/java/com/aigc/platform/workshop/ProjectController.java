package com.aigc.platform.workshop;

import com.aigc.platform.shared.task.GenerationJob;
import com.aigc.platform.shared.task.GenerationJobRepository;
import com.aigc.platform.shared.task.JobStatus;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * 项目控制器
 */
@RestController
@RequestMapping("/api/workshop/projects")
@RequiredArgsConstructor
public class ProjectController {

    private final ProjectService projectService;
    private final ProjectFolderService projectFolderService;
    private final ProjectFolderRepository projectFolderRepository;
    private final SettingRepository settingRepository;
    private final EpisodeRepository episodeRepository;
    private final CanvasLayoutService canvasLayoutService;
    private final ScriptRepository scriptRepository;
    private final GenerationJobRepository jobRepository;

    /**
     * 项目列表（附加 settingsCount / episodesCount / folderId / folderName）
     */
    @GetMapping
    public List<Map<String, Object>> listProjects(
            @RequestParam(required = false) String name,
            @RequestParam(required = false) Long folderId) {
        return projectService.listProjects(name, folderId).stream()
                .map(this::attachCounts)
                .collect(Collectors.toList());
    }

    /**
     * 聚合上下文：一次返回 Agent/CLI 开工所需的全部只读信息
     * （项目、分集、剧本、设定、进行中的任务），避免逐项拉取造成多次往返与状态不一致。
     */
    @GetMapping("/{id}/context")
    public Map<String, Object> getProjectContext(@PathVariable Long id) {
        // getProject 内含归属校验，越权直接抛 FORBIDDEN
        Project project = projectService.getProject(id);
        List<Episode> episodes = episodeRepository.findByProjectIdOrderBySortOrderAsc(id);
        List<Script> scripts = scriptRepository.findByProjectId(id);
        List<Setting> settings = settingRepository.findByProjectId(id);

        List<JobStatus> activeStatuses = List.of(JobStatus.PENDING, JobStatus.RUNNING);
        List<GenerationJob> activeJobs = new ArrayList<>(
                jobRepository.findByTargetTypeAndTargetIdAndStatusIn("Project", id, activeStatuses));
        for (Episode episode : episodes) {
            activeJobs.addAll(jobRepository.findByTargetTypeAndTargetIdAndStatusIn(
                    "Episode", episode.getId(), activeStatuses));
        }

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("project", project);
        body.put("episodes", episodes);
        body.put("scripts", scripts);
        body.put("settings", settings);
        body.put("activeJobs", activeJobs);
        body.put("counts", Map.of(
                "episodes", episodes.size(),
                "scripts", scripts.size(),
                "settings", settings.size(),
                "activeJobs", activeJobs.size()));
        return body;
    }

    /**
     * 项目详情（附加 settingsCount / episodesCount）
     */
    @GetMapping("/{id}")
    public Map<String, Object> getProject(@PathVariable Long id) {
        return attachCounts(projectService.getProject(id));
    }

    /**
     * 给 Project 附加 settingsCount 和 episodesCount
     */
    private Map<String, Object> attachCounts(Project p) {
        Map<String, Object> map = new HashMap<>();
        map.put("id", p.getId());
        map.put("name", p.getName());
        map.put("aspectRatio", p.getAspectRatio());
        map.put("showType", p.getShowType());
        map.put("baseText", p.getBaseText());
        map.put("synopsis", p.getSynopsis());
        map.put("status", p.getStatus());
        map.put("createdAt", p.getCreatedAt());
        map.put("updatedAt", p.getUpdatedAt());
        map.put("settingsCount", settingRepository.countByProjectId(p.getId()));
        map.put("episodesCount", episodeRepository.countByProjectId(p.getId()));
        map.put("coverImage", p.getCoverImage());
        map.put("deletedAt", p.getDeletedAt());
        map.put("folderId", p.getFolderId());
        if (p.getFolderId() != null) {
            projectFolderRepository.findById(p.getFolderId())
                    .ifPresent(f -> map.put("folderName", f.getName()));
        }
        map.put("styleKey", p.getStyleKey());
        map.put("styleSkillId", p.getStyleSkillId());
        map.put("lightingSkillId", p.getLightingSkillId());
        map.put("textureSkillId", p.getTextureSkillId());
        map.put("audience", p.getAudience());
        map.put("emotion", p.getEmotion());
        map.put("story", p.getStory());
        map.put("episodeCount", p.getEpisodeCount());
        map.put("episodeDuration", p.getEpisodeDuration());
        map.put("outlineJson", p.getOutlineJson());
        return map;
    }

    /**
     * 项目画风与默认技能
     */
    @GetMapping("/{id}/style")
    public Map<String, Object> getProjectStyle(@PathVariable Long id) {
        Project p = projectService.getProject(id);
        Map<String, Object> map = new HashMap<>();
        map.put("aspectRatio", p.getAspectRatio());
        map.put("styleKey", p.getStyleKey());
        map.put("styleSkillId", p.getStyleSkillId());
        map.put("lightingSkillId", p.getLightingSkillId());
        map.put("textureSkillId", p.getTextureSkillId());
        map.put("audience", p.getAudience());
        map.put("emotion", p.getEmotion());
        map.put("story", p.getStory());
        map.put("episodeCount", p.getEpisodeCount());
        map.put("episodeDuration", p.getEpisodeDuration());
        return map;
    }

    @PutMapping("/{id}/style")
    public Project updateProjectStyle(@PathVariable Long id, @RequestBody Map<String, Object> body) {
        return projectService.updateProjectStyle(id, body);
    }

    /**
     * 保存剧情大纲（结构化 JSON，剧情大纲页自动保存）
     */
    @PutMapping("/{id}/outline")
    public Project saveOutline(@PathVariable Long id, @RequestBody Map<String, Object> body) {
        Object raw = body.get("outlineJson");
        return projectService.saveOutline(id, raw == null ? null : raw.toString());
    }

    /**
     * 创建项目（Phase 4 PB7：只收集名称/画幅/剧目类型，无文稿、无 AI 解析）
     */
    @PostMapping
    public Project createProject(@RequestBody CreateProjectRequest request) {
        return projectService.createProject(
                request.getName(),
                request.getAspectRatio(),
                request.getShowType(),
                request.getStyleKey(),
                request.getStyleSkillId(),
                request.getLightingSkillId(),
                request.getTextureSkillId(),
                request.getAudience(),
                request.getEmotion(),
                request.getStory(),
                request.getEpisodeCount(),
                request.getEpisodeDuration(),
                request.getFolderId());
    }

    /**
     * 移动画布所属项目文件夹（folderId = null 移出为独立画布；非空 移入对应项目并自动固化/合并素材）
     */
    @PutMapping("/{id}/folder")
    public Map<String, Object> moveProjectFolder(@PathVariable Long id,
                                                 @RequestBody MoveFolderRequest request) {
        Project updated = projectFolderService.moveCanvas(id, request != null ? request.getFolderId() : null);
        return attachCounts(updated);
    }

    /**
     * 隐性素材库聚合（Phase 4 PB6）：实时聚合本项目全部画布布局内的节点内容，
     * 按 fileRef / 正文去重；只读、不落库。
     */
    @GetMapping("/{pid}/canvas-contents")
    public List<Map<String, Object>> getCanvasContents(@PathVariable Long pid) {
        projectService.getProject(pid);
        return canvasLayoutService.getCanvasContents(pid);
    }

    /**
     * 编辑项目
     */
    @PutMapping("/{id}")
    public Project updateProject(@PathVariable Long id, @RequestBody UpdateProjectRequest request) {
        return projectService.updateProject(id, request.getName(), request.getSynopsis());
    }

    /**
     * 确认项目入库
     */
    @PutMapping("/{id}/confirm")
    public Project confirmProject(@PathVariable Long id) {
        return projectService.confirmProject(id);
    }

    /**
     * 设置项目状态（ACTIVE 进行中 / COMPLETED 已完成）
     */
    @PutMapping("/{id}/status")
    public Project setStatus(@PathVariable Long id, @RequestBody StatusRequest request) {
        return projectService.setStatus(id, request.getStatus());
    }
    /**
     * 删除项目
     */
    /**
     * 移入回收站（软删除，可恢复）
     */
    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deleteProject(@PathVariable Long id) {
        projectService.moveToTrash(id);
        return ResponseEntity.noContent().build();
    }

    /**
     * 获取项目设定
     */
    /**
     * 回收站列表
     */
    @GetMapping("/trash")
    public List<Map<String, Object>> listTrash() {
        return projectService.listTrash().stream().map(this::attachCounts).toList();
    }

    /**
     * 从回收站恢复
     */
    @PostMapping("/{id}/restore")
    public Map<String, Object> restore(@PathVariable Long id) {
        return attachCounts(projectService.restoreFromTrash(id));
    }

    /**
     * 彻底删除（不可恢复，仅限回收站内项目）
     */
    @DeleteMapping("/{id}/purge")
    public ResponseEntity<Void> purge(@PathVariable Long id) {
        projectService.purgeProject(id);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/{id}/settings")
    public List<Setting> getSettings(
            @PathVariable Long id,
            @RequestParam(required = false) Setting.Category category) {
        return projectService.getSettings(id, category);
    }

    /**
     * 新增设定
     */
    @PostMapping("/{id}/settings")
    public Setting createSetting(@PathVariable Long id, @RequestBody CreateSettingRequest request) {
        return projectService.createSetting(id, request.getCategory(), request.getName(), request.getDescription());
    }

    /**
     * 编辑设定（部分更新，支持结构化属性、参考图组、三视图、音色与锁定）
     */
    @PutMapping("/settings/{settingId}")
    public Setting updateSetting(@PathVariable Long settingId, @RequestBody Map<String, Object> body) {
        return projectService.updateSetting(settingId, body);
    }

    /**
     * 删除设定
     */
    @DeleteMapping("/settings/{settingId}")
    public ResponseEntity<Void> deleteSetting(@PathVariable Long settingId) {
        projectService.deleteSetting(settingId);
        return ResponseEntity.noContent().build();
    }

    /**
     * AI 完善主体生图提示词（引导式问答后调用）
     */
    @PostMapping("/{id}/settings/compose-prompt")
    public Map<String, String> composeSettingPrompt(@PathVariable Long id,
                                                    @RequestBody Map<String, Object> body) {
        return projectService.composeSettingPrompt(id, body);
    }

    /**
     * 主体生成 Agent：多轮提问与生成方案
     */
    @PostMapping("/{id}/subject-agent")
    public Map<String, Object> subjectAgent(@PathVariable Long id,
                                            @RequestBody Map<String, Object> body) {
        return projectService.subjectAgent(id, body);
    }

    /**
     * AI 生成设定图片（同步）
     */
    @PostMapping("/settings/{settingId}/generate-image")
    public Map<String, String> generateSettingImage(
            @PathVariable Long settingId,
            @RequestBody GenerateSettingImageRequest request) {
        String fileRef = projectService.generateSettingImage(
                settingId, request.getPrompt(), request.getImageSize(), request.getShowType(),
                request.getModel(), request.getGenType(), request.getRefImageRefs(),
                request.getAspectRatio(), request.getResolution());
        return Map.of("fileRef", fileRef);
    }

    /**
     * 批量删除设定
     */
    @PostMapping("/settings/batch-delete")
    public ResponseEntity<Void> batchDeleteSettings(@RequestBody BatchSettingRequest request) {
        projectService.batchDeleteSettings(request.getSettingIds());
        return ResponseEntity.noContent().build();
    }

    /**
     * 查询项目相关的 Job 状态
     */
    @GetMapping("/{id}/jobs")
    public List<GenerationJob> getProjectJobs(@PathVariable Long id) {
        return projectService.getProjectJobs(id);
    }

    // --- DTO ---

    public static class CreateProjectRequest {
        private String name;
        private Project.AspectRatio aspectRatio;
        private Project.ShowType showType;
        private String styleKey;
        private Long styleSkillId;
        private Long lightingSkillId;
        private Long textureSkillId;
        private String audience;
        private String emotion;
        private String story;
        private Integer episodeCount;
        private Integer episodeDuration;
        private Long folderId;
        public String getName() { return name; }
        public void setName(String name) { this.name = name; }
        public Project.AspectRatio getAspectRatio() { return aspectRatio; }
        public void setAspectRatio(Project.AspectRatio aspectRatio) { this.aspectRatio = aspectRatio; }
        public Project.ShowType getShowType() { return showType; }
        public void setShowType(Project.ShowType showType) { this.showType = showType; }
        public String getStyleKey() { return styleKey; }
        public void setStyleKey(String styleKey) { this.styleKey = styleKey; }
        public Long getStyleSkillId() { return styleSkillId; }
        public void setStyleSkillId(Long styleSkillId) { this.styleSkillId = styleSkillId; }
        public Long getLightingSkillId() { return lightingSkillId; }
        public void setLightingSkillId(Long lightingSkillId) { this.lightingSkillId = lightingSkillId; }
        public Long getTextureSkillId() { return textureSkillId; }
        public void setTextureSkillId(Long textureSkillId) { this.textureSkillId = textureSkillId; }
        public String getAudience() { return audience; }
        public void setAudience(String audience) { this.audience = audience; }
        public String getEmotion() { return emotion; }
        public void setEmotion(String emotion) { this.emotion = emotion; }
        public String getStory() { return story; }
        public void setStory(String story) { this.story = story; }
        public Integer getEpisodeCount() { return episodeCount; }
        public void setEpisodeCount(Integer episodeCount) { this.episodeCount = episodeCount; }
        public Integer getEpisodeDuration() { return episodeDuration; }
        public void setEpisodeDuration(Integer episodeDuration) { this.episodeDuration = episodeDuration; }
        public Long getFolderId() { return folderId; }
        public void setFolderId(Long folderId) { this.folderId = folderId; }
    }

    public static class MoveFolderRequest {
        private Long folderId;
        public Long getFolderId() { return folderId; }
        public void setFolderId(Long folderId) { this.folderId = folderId; }
    }

    public static class StatusRequest {
        private Project.ProjectStatus status;
        public Project.ProjectStatus getStatus() { return status; }
        public void setStatus(Project.ProjectStatus status) { this.status = status; }
    }
    public static class UpdateProjectRequest {
        private String name;
        private String synopsis;
        public String getName() { return name; }
        public void setName(String name) { this.name = name; }
        public String getSynopsis() { return synopsis; }
        public void setSynopsis(String synopsis) { this.synopsis = synopsis; }
    }

    public static class UpdateSettingRequest {
        private String name;
        private String description;
        public String getName() { return name; }
        public void setName(String name) { this.name = name; }
        public String getDescription() { return description; }
        public void setDescription(String description) { this.description = description; }
    }

    public static class CreateSettingRequest {
        private Setting.Category category;
        private String name;
        private String description;
        public Setting.Category getCategory() { return category; }
        public void setCategory(Setting.Category category) { this.category = category; }
        public String getName() { return name; }
        public void setName(String name) { this.name = name; }
        public String getDescription() { return description; }
        public void setDescription(String description) { this.description = description; }
    }

    public static class GenerateSettingImageRequest {
        private String prompt;
        private String imageSize;
        private Project.ShowType showType;
        private String model;
        private String genType;
        /** 参考图 fileRef 列表（图生图模型使用） */
        private List<String> refImageRefs;
        /** 画幅（如 16:9），Qwen 等按画幅出图的模型使用 */
        private String aspectRatio;
        /** 清晰度档位（720P / 1080P / 4K 或 1K / 2K，随模型而定） */
        private String resolution;
        public String getPrompt() { return prompt; }
        public void setPrompt(String prompt) { this.prompt = prompt; }
        public String getImageSize() { return imageSize; }
        public void setImageSize(String imageSize) { this.imageSize = imageSize; }
        public Project.ShowType getShowType() { return showType; }
        public void setShowType(Project.ShowType showType) { this.showType = showType; }
        public String getModel() { return model; }
        public void setModel(String model) { this.model = model; }
        public String getGenType() { return genType; }
        public void setGenType(String genType) { this.genType = genType; }
        public List<String> getRefImageRefs() { return refImageRefs; }
        public void setRefImageRefs(List<String> refImageRefs) { this.refImageRefs = refImageRefs; }
        public String getAspectRatio() { return aspectRatio; }
        public void setAspectRatio(String aspectRatio) { this.aspectRatio = aspectRatio; }
        public String getResolution() { return resolution; }
        public void setResolution(String resolution) { this.resolution = resolution; }
    }

    public static class BatchSettingRequest {
        private List<Long> settingIds;
        public List<Long> getSettingIds() { return settingIds; }
        public void setSettingIds(List<Long> settingIds) { this.settingIds = settingIds; }
    }
}