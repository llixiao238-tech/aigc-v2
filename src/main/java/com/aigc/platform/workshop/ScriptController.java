package com.aigc.platform.workshop;

import com.aigc.platform.shared.task.GenerationJob;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/**
 * 剧本控制器
 */
@Slf4j
@RestController
@RequiredArgsConstructor
public class ScriptController {

    private final ScriptService scriptService;
    private final ScriptVersionService versionService;
    private final ProjectAccessGuard guard;

    /**
     * 查询项目剧本列表（可按画布分集过滤）
     */
    @GetMapping("/api/workshop/projects/{pid}/scripts")
    public List<Script> getScripts(
            @PathVariable Long pid,
            @RequestParam(required = false) Script.Scope scope,
            @RequestParam(required = false) Long episodeId) {
        guard.checkProject(pid);
        return scriptService.getScripts(pid, scope, episodeId);
    }

    /**
     * 获取剧本详情
     */
    @GetMapping("/api/workshop/scripts/{id}")
    public Script getScript(@PathVariable Long id) {
        guard.checkScript(id);
        return scriptService.getScript(id);
    }

    /**
     * 手动创建剧本
     */
    @PostMapping("/api/workshop/projects/{pid}/scripts/manual")
    public Script createManualScript(@PathVariable Long pid, @RequestBody CreateScriptRequest request) {
        guard.checkProject(pid);
        return scriptService.createManualScript(pid, request.getContent(), request.getScope(), request.getEpisodeId(), request.getEpisodeNo());
    }

    /**
     * 从文件上传剧本
     */
    @PostMapping("/api/workshop/projects/{pid}/scripts/upload")
    public Script uploadScript(@PathVariable Long pid, @RequestBody UploadScriptRequest request) {
        guard.checkProject(pid);
        return scriptService.createUploadedScript(pid, request.getContent());
    }

    /**
     * AI 剧本化
     */
    @PostMapping("/api/workshop/projects/{pid}/scripts/ai-scriptize")
    public GenerationJob triggerAiScriptize(@PathVariable Long pid, @RequestBody AiScriptizeRequest request) {
        guard.checkProject(pid);
        return scriptService.triggerAiScriptize(pid, request.getPrompt(), request.getFileContent(),
                request.getEpisodeCount(), request.getStartEpisodeNo(), request.getWordCountRange(),
                request.getSyncEpisodes());
    }

    /**
     * AI 续写
     */
    @PostMapping("/api/workshop/scripts/{id}/ai-continue")
    public GenerationJob triggerAiContinue(@PathVariable Long id, @RequestBody AiContinueRequest request) {
        guard.checkScript(id);
        return scriptService.triggerAiContinue(id, request.getPrompt());
    }

    /**
     * 从剧本中提取设定（同步调用 LLM，返回 JSON 结果，不写库）
     */
    @PostMapping("/api/workshop/scripts/{id}/extract-settings")
    public Map<String, Object> extractSettings(@PathVariable Long id) {
        guard.checkScript(id);
        return scriptService.extractSettings(id);
    }

    /**
     * 生成提示词灵感（同步调用 LLM）
     * 结合项目世界观、势力、故事梗概、核心冲突 + 设定库，生成附加提示词灵感
     */
    @PostMapping("/api/workshop/projects/{pid}/generate-inspiration")
    public Map<String, String> generateInspiration(@PathVariable Long pid) {
        guard.checkProject(pid);
        return scriptService.generateInspiration(pid);
    }

    /**
     * 灵感生成：结合项目设定与一句灵感，同步生成一集剧本草稿（不落库）
     * 供「导入剧本」弹窗一键填充
     */
    @PostMapping("/api/workshop/projects/{pid}/scripts/generate-draft")
    public Map<String, String> generateDraft(@PathVariable Long pid,
                                             @RequestBody(required = false) GenerateDraftRequest request) {
        guard.checkProject(pid);
        return scriptService.generateScriptDraft(pid,
                request != null ? request.getIdea() : null,
                request != null ? request.getReferenceText() : null,
                request != null ? request.getMode() : null,
                request != null ? request.getSkillId() : null);
    }

    /**
     * 需求细化：先由模型提问，并给出 3 个不同方向的剧情设计走向（不落库）
     */
    @PostMapping("/api/workshop/projects/{pid}/scripts/draft-questions")
    public Map<String, Object> generateDraftQuestions(@PathVariable Long pid,
                                                      @RequestBody(required = false) GenerateDraftRequest request) {
        guard.checkProject(pid);
        return scriptService.generateDraftQuestions(pid,
                request != null ? request.getIdea() : null,
                request != null ? request.getReferenceText() : null,
                request != null ? request.getMode() : null,
                request != null ? request.getSkillId() : null);
    }

    /**
     * 批量保存设定到项目设定库
     */
    @PostMapping("/api/workshop/projects/{pid}/settings/batch")
    public List<Setting> batchSaveSettings(@PathVariable Long pid, @RequestBody BatchSettingsRequest request) {
        guard.checkProject(pid);
        return scriptService.batchSaveSettings(pid, request.getSettings());
    }

    /**
     * 编辑剧本
     */
    @PutMapping("/api/workshop/scripts/{id}")
    public Script updateScript(@PathVariable Long id, @RequestBody UpdateScriptRequest request) {
        guard.checkScript(id);
        return scriptService.updateScript(id, request.getContent());
    }

    /**
     * 删除剧本
     */
    @DeleteMapping("/api/workshop/scripts/{id}")
    public ResponseEntity<Void> deleteScript(@PathVariable Long id) {
        guard.checkScript(id);
        scriptService.deleteScript(id);
        return ResponseEntity.noContent().build();
    }

    /* ============================ 版本管理 ============================ */

    /**
     * 剧本版本列表（含与上一版的差异）
     */
    @GetMapping("/api/workshop/scripts/{id}/versions")
    public List<Map<String, Object>> listVersions(@PathVariable Long id) {
        guard.checkScript(id);
        return versionService.list(id);
    }

    /**
     * 保存当前正文为新版本；body.content 存在时先更新正文再建版本
     */
    @PostMapping("/api/workshop/scripts/{id}/versions")
    public Map<String, Object> createVersion(@PathVariable Long id,
                                             @RequestBody(required = false) CreateVersionRequest request) {
        guard.checkScript(id);
        return versionService.createVersion(id,
                request != null ? request.getContent() : null,
                parseSource(request != null ? request.getSource() : null));
    }

    /**
     * 版本详情（含正文快照）
     */
    @GetMapping("/api/workshop/scripts/{id}/versions/{vid}")
    public Map<String, Object> getVersion(@PathVariable Long id, @PathVariable Long vid) {
        guard.checkScript(id);
        return versionService.detail(id, vid);
    }

    /**
     * 删除版本快照
     */
    @DeleteMapping("/api/workshop/scripts/{id}/versions/{vid}")
    public ResponseEntity<Void> deleteVersion(@PathVariable Long id, @PathVariable Long vid) {
        guard.checkScript(id);
        versionService.delete(id, vid);
        return ResponseEntity.noContent().build();
    }

    private ScriptVersion.Source parseSource(String raw) {
        if (raw == null || raw.isBlank()) return ScriptVersion.Source.MANUAL;
        try {
            return ScriptVersion.Source.valueOf(raw.trim().toUpperCase());
        } catch (IllegalArgumentException e) {
            return ScriptVersion.Source.MANUAL;
        }
    }

    // --- DTO ---

    public static class CreateScriptRequest {
        private String content;
        private Script.Scope scope;
        private Long episodeId;
        private Integer episodeNo;
        public String getContent() { return content; }
        public void setContent(String content) { this.content = content; }
        public Script.Scope getScope() { return scope; }
        public void setScope(Script.Scope scope) { this.scope = scope; }
        public Long getEpisodeId() { return episodeId; }
        public void setEpisodeId(Long episodeId) { this.episodeId = episodeId; }
        public Integer getEpisodeNo() { return episodeNo; }
        public void setEpisodeNo(Integer episodeNo) { this.episodeNo = episodeNo; }
    }

    public static class AiScriptizeRequest {
        private String prompt;
        /** 上传文件的文本内容（txt/docx 解析后的纯文本） */
        private String fileContent;
        /** 期望生成的集数（默认1，作为提示词参考非强制） */
        private Integer episodeCount;
        /** 起始集号（默认为当前项目最大集号+1） */
        private Integer startEpisodeNo;
        /** 每集字数范围，如 "2000-4000" */
        private String wordCountRange;
        /** 是否同步生成 Episode 实体 */
        private Boolean syncEpisodes;
        public String getPrompt() { return prompt; }
        public void setPrompt(String prompt) { this.prompt = prompt; }
        public String getFileContent() { return fileContent; }
        public void setFileContent(String fileContent) { this.fileContent = fileContent; }
        public Integer getEpisodeCount() { return episodeCount; }
        public void setEpisodeCount(Integer episodeCount) { this.episodeCount = episodeCount; }
        public Integer getStartEpisodeNo() { return startEpisodeNo; }
        public void setStartEpisodeNo(Integer startEpisodeNo) { this.startEpisodeNo = startEpisodeNo; }
        public String getWordCountRange() { return wordCountRange; }
        public void setWordCountRange(String wordCountRange) { this.wordCountRange = wordCountRange; }
        public Boolean getSyncEpisodes() { return syncEpisodes; }
        public void setSyncEpisodes(Boolean syncEpisodes) { this.syncEpisodes = syncEpisodes; }
    }

    public static class AiContinueRequest {
        private String prompt;
        public String getPrompt() { return prompt; }
        public void setPrompt(String prompt) { this.prompt = prompt; }
    }

    public static class GenerateDraftRequest {
        /** 用户补充的一句灵感，可为空（仅按项目设定生成） */
        private String idea;
        /** 用户上传的参考文本（小说片段、大纲等），可为空 */
        private String referenceText;
        /** 创作模式：create（创作，默认）/ continue（续写）/ adapt（裂变） */
        private String mode;
        /** 剧本创作技能 ID（自定义技能）；为空时按 mode 走平台预置技能 */
        private Long skillId;
        public String getIdea() { return idea; }
        public void setIdea(String idea) { this.idea = idea; }
        public String getReferenceText() { return referenceText; }
        public void setReferenceText(String referenceText) { this.referenceText = referenceText; }
        public String getMode() { return mode; }
        public void setMode(String mode) { this.mode = mode; }
        public Long getSkillId() { return skillId; }
        public void setSkillId(Long skillId) { this.skillId = skillId; }
    }

    public static class UpdateScriptRequest {
        private String content;
        public String getContent() { return content; }
        public void setContent(String content) { this.content = content; }
    }

    public static class CreateVersionRequest {
        /** 可选：传入时先保存正文再建版本 */
        private String content;
        /** 版本来源，默认 MANUAL */
        private String source;
        public String getContent() { return content; }
        public void setContent(String content) { this.content = content; }
        public String getSource() { return source; }
        public void setSource(String source) { this.source = source; }
    }

    public static class UploadScriptRequest {
        private String content;
        public String getContent() { return content; }
        public void setContent(String content) { this.content = content; }
    }

    public static class BatchSettingsRequest {
        private List<SettingItem> settings;
        public List<SettingItem> getSettings() { return settings; }
        public void setSettings(List<SettingItem> settings) { this.settings = settings; }
    }

    public static class SettingItem {
        private String category;
        private String name;
        private String description;
        private String imagePrompt;
        public String getCategory() { return category; }
        public void setCategory(String category) { this.category = category; }
        public String getName() { return name; }
        public void setName(String name) { this.name = name; }
        public String getDescription() { return description; }
        public void setDescription(String description) { this.description = description; }
        public String getImagePrompt() { return imagePrompt; }
        public void setImagePrompt(String imagePrompt) { this.imagePrompt = imagePrompt; }
    }
}
