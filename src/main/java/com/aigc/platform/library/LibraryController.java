package com.aigc.platform.library;

import com.aigc.platform.shared.task.GenerationJob;
import com.aigc.platform.workshop.Asset;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;
import java.util.Map;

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
        return libraryService.updateLibraryAsset(id, request.getName(), request.getTags(), request.getCategory());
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
    public List<Map<String, Object>> getWorks() {
        return libraryService.getWorks();
    }

    /**
     * 删除作品成品
     */
    @DeleteMapping("/api/library/works/{id}")
    public ResponseEntity<Void> deleteWork(@PathVariable Long id) {
        libraryService.deleteLibraryAsset(id);
        return ResponseEntity.noContent().build();
    }

    /**
     * 重命名作品成品
     */
    @PutMapping("/api/library/works/{id}")
    public Asset renameWork(@PathVariable Long id, @RequestBody UpdateLibraryAssetRequest request) {
        return libraryService.updateLibraryAsset(id, request.getName(), request.getTags(), request.getCategory());
    }

    // --- 3D 模型 ---

    /**
     * 获取3D模型列表
     */
    @GetMapping("/api/library/3d-models")
    public List<Asset> get3DModels() {
        return libraryService.get3DModels();
    }

    /**
     * 生成3D模型（图生3D / 文生3D）
     */
    @PostMapping("/api/library/3d-models/generate")
    public GenerationJob generate3DModel(@RequestBody Generate3DModelRequest request) {
        return libraryService.generate3DModel(
                request.getReferenceImageRefs(),
                request.getPrompt(),
                request.getName(),
                request.getTags(),
                request.getModelVersion(),
                request.getGenerateType(),
                request.getEnablePBR(),
                request.getFaceCount(),
                request.getPolygonType(),
                request.getResultFormat());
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
        private Asset.Category category;
        public String getName() { return name; }
        public void setName(String name) { this.name = name; }
        public List<String> getTags() { return tags; }
        public void setTags(List<String> tags) { this.tags = tags; }
        public Asset.Category getCategory() { return category; }
        public void setCategory(Asset.Category category) { this.category = category; }
    }

    public static class Generate3DModelRequest {
        /** 参考图 fileRef 列表（图生3D） */
        private List<String> referenceImageRefs;
        /** 提示词（文生3D，或图生3D的补充描述） */
        private String prompt;
        /** 模型名称 */
        private String name;
        /** 标签 */
        private List<String> tags;
        /** 模型版本（如 hy-3d-3.0 / hy-3d-3.1） */
        private String modelVersion;
        /** 生成类型（Normal / Geometry） */
        private String generateType;
        /** 是否启用 PBR */
        private Boolean enablePBR;
        /** 模型面数（3000-1500000，默认500000） */
        private Integer faceCount;
        /** 多边形类型（triangle/quadrilateral，仅LowPoly生效） */
        private String polygonType;
        /** 输出格式（STL/USDZ/FBX，默认glb） */
        private String resultFormat;
        public List<String> getReferenceImageRefs() { return referenceImageRefs; }
        public void setReferenceImageRefs(List<String> referenceImageRefs) { this.referenceImageRefs = referenceImageRefs; }
        public String getPrompt() { return prompt; }
        public void setPrompt(String prompt) { this.prompt = prompt; }
        public String getName() { return name; }
        public void setName(String name) { this.name = name; }
        public List<String> getTags() { return tags; }
        public void setTags(List<String> tags) { this.tags = tags; }
        public String getModelVersion() { return modelVersion; }
        public void setModelVersion(String modelVersion) { this.modelVersion = modelVersion; }
        public String getGenerateType() { return generateType; }
        public void setGenerateType(String generateType) { this.generateType = generateType; }
        public Boolean getEnablePBR() { return enablePBR; }
        public void setEnablePBR(Boolean enablePBR) { this.enablePBR = enablePBR; }
        public Integer getFaceCount() { return faceCount; }
        public void setFaceCount(Integer faceCount) { this.faceCount = faceCount; }
        public String getPolygonType() { return polygonType; }
        public void setPolygonType(String polygonType) { this.polygonType = polygonType; }
        public String getResultFormat() { return resultFormat; }
        public void setResultFormat(String resultFormat) { this.resultFormat = resultFormat; }
    }
}
