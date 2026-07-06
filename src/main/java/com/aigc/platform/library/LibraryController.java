package com.aigc.platform.library;

import com.aigc.platform.shared.task.GenerationJob;
import com.aigc.platform.workshop.Asset;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;

/**
 * 资产库控制器
 */
@RestController
@RequiredArgsConstructor
public class LibraryController {

    private final LibraryService libraryService;

    /**
     * 查询资产库素材列表
     */
    @GetMapping("/api/library/assets")
    public List<Asset> getLibraryAssets(
            @RequestParam(required = false) Asset.Category category,
            @RequestParam(required = false) String tag) {
        return libraryService.getLibraryAssets(category, tag);
    }

    /**
     * 获取资产库素材详情
     */
    @GetMapping("/api/library/assets/{id}")
    public Asset getLibraryAsset(@PathVariable Long id) {
        return libraryService.getLibraryAsset(id);
    }

    /**
     * 本地上传入库
     */
    @PostMapping("/api/library/assets/upload")
    public Asset uploadLibraryAsset(
            @RequestParam("file") MultipartFile file,
            @RequestParam(value = "name", required = false) String name,
            @RequestParam(value = "category", required = false) Asset.Category category,
            @RequestParam(value = "tags", required = false) List<String> tags) {
        return libraryService.uploadLibraryAsset(file, name, category, tags);
    }

    /**
     * AI 生成入库
     */
    @PostMapping("/api/library/assets/generate")
    public GenerationJob generateLibraryAsset(@RequestBody GenerateLibraryAssetRequest request) {
        return libraryService.generateLibraryAsset(request.getPrompt(), request.getCategory(), request.getTags());
    }

    /**
     * 编辑资产库素材
     */
    @PutMapping("/api/library/assets/{id}")
    public Asset updateLibraryAsset(@PathVariable Long id, @RequestBody UpdateLibraryAssetRequest request) {
        return libraryService.updateLibraryAsset(id, request.getName(), request.getTags());
    }

    /**
     * 删除资产库素材
     */
    @DeleteMapping("/api/library/assets/{id}")
    public ResponseEntity<Void> deleteLibraryAsset(@PathVariable Long id) {
        libraryService.deleteLibraryAsset(id);
        return ResponseEntity.noContent().build();
    }

    /**
     * 获取作品成品列表
     */
    @GetMapping("/api/library/works")
    public List<Asset> getWorks() {
        return libraryService.getWorks();
    }

    // --- DTO ---

    public static class GenerateLibraryAssetRequest {
        private String prompt;
        private Asset.Category category;
        private List<String> tags;
        public String getPrompt() { return prompt; }
        public void setPrompt(String prompt) { this.prompt = prompt; }
        public Asset.Category getCategory() { return category; }
        public void setCategory(Asset.Category category) { this.category = category; }
        public List<String> getTags() { return tags; }
        public void setTags(List<String> tags) { this.tags = tags; }
    }

    public static class UpdateLibraryAssetRequest {
        private String name;
        private List<String> tags;
        public String getName() { return name; }
        public void setName(String name) { this.name = name; }
        public List<String> getTags() { return tags; }
        public void setTags(List<String> tags) { this.tags = tags; }
    }
}
