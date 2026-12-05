package com.aigc.platform.workshop;

import com.aigc.platform.shared.task.GenerationJob;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/**
 * 分镜控制器
 */
@RestController
@RequiredArgsConstructor
public class ShotController {

    private final ShotService shotService;
    private final ProjectAccessGuard guard;

    /**
     * 查询分集分镜列表
     */
    @GetMapping("/api/workshop/episodes/{eid}/shots")
    public List<Shot> getShots(@PathVariable Long eid) {
        guard.checkEpisode(eid);
        return shotService.getShots(eid);
    }

    /**
     * 查询分镜已绑定的素材ID列表（按生成模式分组）
     */
    @GetMapping("/api/workshop/shots/{id}/asset-ids")
    public Map<String, List<Long>> getShotAssetIds(@PathVariable Long id) {
        guard.checkShot(id);
        return shotService.getShotAssetIds(id);
    }

    /**
     * AI 生成分镜计划（同步，返回标题列表供用户确认）
     * Phase 4（PB1）：拆分源 = 请求体直传的 sourceText（文本节点正文）
     */
    @PostMapping("/api/workshop/episodes/{eid}/shots/generate-plan")
    public List<Map<String, String>> generateSplitPlan(@PathVariable Long eid,
                                                       @RequestBody(required = false) GeneratePlanRequest request) {
        guard.checkEpisode(eid);
        return shotService.generateSplitPlan(eid, request != null ? request.getSourceText() : null);
    }

    /**
     * AI 拆分分镜（异步 Job，可附带用户确认的 plan）
     */
    @PostMapping("/api/workshop/episodes/{eid}/shots/ai-split")
    public GenerationJob aiSplitStoryboard(@PathVariable Long eid, @RequestBody(required = false) Map<String, Object> body) {
        guard.checkEpisode(eid);
        return shotService.aiSplitStoryboard(eid, body);
    }

    /**
     * 手动新增分镜
     */
    @PostMapping("/api/workshop/episodes/{eid}/shots")
    public Shot createShot(@PathVariable Long eid, @RequestBody CreateShotRequest request) {
        guard.checkEpisode(eid);
        return shotService.createShot(eid, request.getTitle(), request.getDescription(), request.getPrompt());
    }

    /**
     * 编辑分镜（部分更新，支持专业分镜字段）
     */
    @PutMapping("/api/workshop/shots/{id}")
    public Shot updateShot(@PathVariable Long id, @RequestBody Map<String, Object> body) {
        guard.checkShot(id);
        return shotService.updateShot(id, body);
    }

    /**
     * 批量编辑分镜（多选后统一设置时长、情绪、转场等）
     */
    @PutMapping("/api/workshop/shots/batch")
    public List<Shot> updateShotsBatch(@RequestBody BatchUpdateShotsRequest request) {
        if (request.getShotIds() == null || request.getShotIds().isEmpty()) {
            return List.of();
        }
        request.getShotIds().forEach(guard::checkShot);
        return shotService.updateShotsBatch(request.getShotIds(), request.getFields() != null ? request.getFields() : Map.of());
    }

    /**
     * 删除分镜
     */
    @DeleteMapping("/api/workshop/shots/{id}")
    public ResponseEntity<Void> deleteShot(@PathVariable Long id) {
        guard.checkShot(id);
        shotService.deleteShot(id);
        return ResponseEntity.noContent().build();
    }

    /**
     * 拖拽排序分镜
     */
    @PutMapping("/api/workshop/episodes/{eid}/shots/reorder")
    public ResponseEntity<Void> reorderShots(@PathVariable Long eid, @RequestBody ReorderShotsRequest request) {
        guard.checkEpisode(eid);
        shotService.reorderShots(eid, request.getShotIds());
        return ResponseEntity.noContent().build();
    }

    /**
     * 导入项目设定素材到分镜（绑定素材快照）
     */
    @PostMapping("/api/workshop/shots/{id}/import-assets")
    public ResponseEntity<Void> importAssets(@PathVariable Long id, @RequestBody ImportAssetsRequest request) {
        guard.checkShot(id);
        shotService.importAssets(id, request.getAssetIds(), request.getSettingIds(), request.getMediaType());
        return ResponseEntity.noContent().build();
    }

    /**
     * 从项目设定库导入设定素材到分镜
     */
    @PostMapping("/api/workshop/shots/{id}/import-settings")
    public ResponseEntity<List<Long>> importSettings(@PathVariable Long id, @RequestBody ImportSettingsRequest request) {
        guard.checkShot(id);
        List<Long> assetIds = shotService.importSettings(id, request.getSettingIds(), request.getMediaType());
        return ResponseEntity.ok(assetIds);
    }

    // --- DTO ---

    public static class GeneratePlanRequest {
        /** 拆分源正文（文本节点内容，前端截断至 8000 字直传） */
        private String sourceText;
        public String getSourceText() { return sourceText; }
        public void setSourceText(String sourceText) { this.sourceText = sourceText; }
    }

    public static class CreateShotRequest {
        private String title;
        private String description;
        private String prompt;
        public String getTitle() { return title; }
        public void setTitle(String title) { this.title = title; }
        public String getDescription() { return description; }
        public void setDescription(String description) { this.description = description; }
        public String getPrompt() { return prompt; }
        public void setPrompt(String prompt) { this.prompt = prompt; }
    }

    public static class UpdateShotRequest {
        private String title;
        private String description;
        private String prompt;
        private String framePrompt;
        public String getTitle() { return title; }
        public void setTitle(String title) { this.title = title; }
        public String getDescription() { return description; }
        public void setDescription(String description) { this.description = description; }
        public String getPrompt() { return prompt; }
        public void setPrompt(String prompt) { this.prompt = prompt; }
        public String getFramePrompt() { return framePrompt; }
        public void setFramePrompt(String framePrompt) { this.framePrompt = framePrompt; }
    }

    public static class BatchUpdateShotsRequest {
        private List<Long> shotIds;
        private Map<String, Object> fields;
        public List<Long> getShotIds() { return shotIds; }
        public void setShotIds(List<Long> shotIds) { this.shotIds = shotIds; }
        public Map<String, Object> getFields() { return fields; }
        public void setFields(Map<String, Object> fields) { this.fields = fields; }
    }

    public static class ReorderShotsRequest {
        private List<Long> shotIds;
        public List<Long> getShotIds() { return shotIds; }
        public void setShotIds(List<Long> shotIds) { this.shotIds = shotIds; }
    }

    public static class ImportAssetsRequest {
        private List<Long> assetIds;
        /** 主体设定 ID（与素材 ID 可混合绑定） */
        private List<Long> settingIds;
        private String mediaType;
        public List<Long> getAssetIds() { return assetIds; }
        public void setAssetIds(List<Long> assetIds) { this.assetIds = assetIds; }
        public List<Long> getSettingIds() { return settingIds; }
        public void setSettingIds(List<Long> settingIds) { this.settingIds = settingIds; }
        public String getMediaType() { return mediaType; }
        public void setMediaType(String mediaType) { this.mediaType = mediaType; }
    }

    public static class ImportSettingsRequest {
        private List<Long> settingIds;
        private String mediaType;
        public List<Long> getSettingIds() { return settingIds; }
        public void setSettingIds(List<Long> settingIds) { this.settingIds = settingIds; }
        public String getMediaType() { return mediaType; }
        public void setMediaType(String mediaType) { this.mediaType = mediaType; }
    }
}
