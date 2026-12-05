package com.aigc.platform.workshop;

import com.aigc.platform.shared.task.GenerationJob;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;

/**
 * 素材控制器（项目内素材）
 */
@RestController
@RequiredArgsConstructor
public class AssetController {

    private final AssetService assetService;
    private final ProjectAccessGuard guard;

    /**
     * 查询项目素材列表
     */
    @GetMapping("/api/workshop/projects/{pid}/assets")
    public List<Asset> getProjectAssets(
            @PathVariable Long pid,
            @RequestParam(required = false) Asset.Category category,
            @RequestParam(required = false) String tag) {
        guard.checkProject(pid);
        return assetService.getProjectAssets(pid, category, tag);
    }

    /**
     * 获取素材详情
     */
    @GetMapping("/api/workshop/assets/{id}")
    public Asset getAsset(@PathVariable Long id) {
        guard.checkAsset(id);
        return assetService.getAsset(id);
    }

    /**
     * 手动上传素材
     * 当提供 shotId 时，同时为该分镜创建一个 FRAME/VIDEO 类型的 Output，使素材直接出现在分镜素材区域
     */
    @PostMapping("/api/workshop/projects/{pid}/assets/upload")
    public Asset uploadAsset(
            @PathVariable Long pid,
            @RequestParam("file") MultipartFile file,
            @RequestParam(value = "name", required = false) String name,
            @RequestParam(value = "category", required = false) Asset.Category category,
            @RequestParam(value = "tags", required = false) List<String> tags,
            @RequestParam(value = "settingId", required = false) Long settingId,
            @RequestParam(value = "shotId", required = false) Long shotId) {
        guard.checkProject(pid);
        return assetService.uploadAsset(pid, file, name, category, tags, settingId, shotId);
    }

    /**
     * AI 生成素材
     */
    @PostMapping("/api/workshop/projects/{pid}/assets/generate")
    public GenerationJob generateAsset(@PathVariable Long pid, @RequestBody GenerateAssetRequest request) {
        guard.checkProject(pid);
        return assetService.generateAsset(pid, request.getPrompt(), request.getCategory(),
                request.getSettingId(), request.getModel());
    }

    /**
     * 从素材库导入
     */
    @PostMapping("/api/workshop/projects/{pid}/assets/import-from-library")
    public Asset importFromLibrary(@PathVariable Long pid, @RequestBody ImportFromLibraryRequest request) {
        guard.checkProject(pid);
        return assetService.importFromLibrary(pid, request.getLibraryAssetId());
    }

    /**
     * 编辑素材
     */
    @PutMapping("/api/workshop/assets/{id}")
    public Asset updateAsset(@PathVariable Long id, @RequestBody UpdateAssetRequest request) {
        guard.checkAsset(id);
        return assetService.updateAsset(id, request.getName(), request.getTags(), request.getCategory());
    }

    /**
     * 删除素材
     */
    @DeleteMapping("/api/workshop/assets/{id}")
    public ResponseEntity<Void> deleteAsset(@PathVariable Long id) {
        guard.checkAsset(id);
        assetService.deleteAsset(id);
        return ResponseEntity.noContent().build();
    }

    // --- DTO ---

    public static class GenerateAssetRequest {
        private String prompt;
        private Asset.Category category;
        private Long settingId;
        /** 图像模型（可选），不传走平台默认图模型 */
        private String model;
        public String getPrompt() { return prompt; }
        public void setPrompt(String prompt) { this.prompt = prompt; }
        public Asset.Category getCategory() { return category; }
        public void setCategory(Asset.Category category) { this.category = category; }
        public Long getSettingId() { return settingId; }
        public void setSettingId(Long settingId) { this.settingId = settingId; }
        public String getModel() { return model; }
        public void setModel(String model) { this.model = model; }
    }

    public static class ImportFromLibraryRequest {
        private Long libraryAssetId;
        public Long getLibraryAssetId() { return libraryAssetId; }
        public void setLibraryAssetId(Long libraryAssetId) { this.libraryAssetId = libraryAssetId; }
    }

    public static class UpdateAssetRequest {
        private String name;
        private List<String> tags;
        private Asset.Category category;
        public String getName() { return name; }
        public void setName(String name) { this.name = name; }
        public List<String> getTags() { return tags; }
        public void setTags(List<String> tags) { this.tags = tags; }
        public Asset.Category getCategory() { return category; }
        public void setCategory(Asset.Category category) { this.category = category; }
    }
}
