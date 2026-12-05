package com.aigc.platform.library;

import com.aigc.platform.shared.common.BusinessException;
import com.aigc.platform.shared.storage.AssetStorage;
import com.aigc.platform.shared.context.UserContext;
import com.aigc.platform.shared.task.GenerationJob;
import com.aigc.platform.shared.task.GenerationJobRepository;
import com.aigc.platform.shared.task.JobSubmissionGuard;
import com.aigc.platform.shared.task.JobStatus;
import com.aigc.platform.shared.task.JobType;
import com.aigc.platform.workshop.Asset;
import com.aigc.platform.workshop.AssetRepository;
import com.aigc.platform.workshop.Project;
import com.aigc.platform.workshop.ProjectRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * 资产库服务
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class LibraryService {

    private final AssetRepository assetRepository;
    private final AssetStorage assetStorage;
    private final GenerationJobRepository jobRepository;
    private final JobSubmissionGuard jobSubmissionGuard;
    private final ProjectRepository projectRepository;
    private final ObjectMapper objectMapper;

    /**
     * 查询资产库素材，支持按 category / tag 筛选
     */
    @Transactional(readOnly = true)
    public List<Asset> getLibraryAssets(Asset.Category category, String tag) {
        List<Asset> assets = assetRepository.findByScope(Asset.Scope.LIBRARY);

        // 按类别筛选
        if (category != null) {
            assets = assets.stream()
                    .filter(a -> a.getCategory() == category)
                    .collect(Collectors.toList());
        }

        // 按标签筛选（tags 是 JSON 数组字符串，简单包含匹配）
        if (tag != null && !tag.trim().isEmpty()) {
            String tagMatch = "\"" + tag.trim() + "\"";
            assets = assets.stream()
                    .filter(a -> a.getTags() != null && a.getTags().contains(tagMatch))
                    .collect(Collectors.toList());
        }

        return assets;
    }

    /**
     * 获取资产库素材详情
     */
    @Transactional(readOnly = true)
    public Asset getLibraryAsset(Long id) {
        Asset asset = assetRepository.findById(id)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "资产库素材不存在: " + id));
        if (asset.getScope() != Asset.Scope.LIBRARY) {
            throw new BusinessException("INVALID", "素材不属于资产库: " + id);
        }
        return asset;
    }

    /**
     * 本地上传入库
     */
    @Transactional
    public Asset uploadLibraryAsset(MultipartFile file, String name,
                                    Asset.Category category, List<String> tags) {
        try {
            String contentType = file.getContentType();
            String fileRef = assetStorage.put(
                    file.getInputStream(),
                    contentType,
                    "library",
                    "asset"
            );

            Asset asset = Asset.builder()
                    .scope(Asset.Scope.LIBRARY)
                    .category(category != null ? category : Asset.Category.OTHER)
                    .name(name != null ? name : file.getOriginalFilename())
                    .fileRef(fileRef)
                    .tags(tagsToJson(tags))
                    .contentType(contentType)
                    .build();
            asset = assetRepository.save(asset);
            log.info("Library asset uploaded: {}", fileRef);
            return asset;
        } catch (IOException e) {
            throw new RuntimeException("Failed to upload library asset: " + e.getMessage(), e);
        }
    }

    /**
     * AI 生成入库（创建 GENERATE_ASSET Job，scope=LIBRARY）
     */
    @Transactional
    public GenerationJob generateLibraryAsset(String prompt, Asset.Category category, List<String> tags) {
        try {
            var inputNode = objectMapper.createObjectNode();
            inputNode.put("scope", Asset.Scope.LIBRARY.name());
            inputNode.put("prompt", prompt != null ? prompt : "");
            inputNode.put("category", category != null ? category.name() : Asset.Category.OTHER.name());
            inputNode.set("tags", objectMapper.valueToTree(tags != null ? tags : List.of()));
            String input = objectMapper.writeValueAsString(inputNode);

            GenerationJob job = GenerationJob.builder()
                    .type(JobType.GENERATE_ASSET)
                    .targetType("Library")
                    .status(JobStatus.PENDING)
                    .userId(UserContext.get())
                    .input(input)
                    .build();
            jobSubmissionGuard.assertSubmittable(job);
            job = jobRepository.save(job);
            log.info("Generate library asset job created");
            return job;
        } catch (BusinessException be) {
            throw be;
        } catch (Exception e) {
            throw new RuntimeException("Failed to create generate library asset job: " + e.getMessage(), e);
        }
    }

    /**
     * 编辑资产库素材
     */
    @Transactional
    public Asset updateLibraryAsset(Long id, String name, List<String> tags, Asset.Category category) {
        Asset asset = getLibraryAsset(id);
        if (name != null && !name.isBlank()) asset.setName(name.trim());
        if (tags != null) asset.setTags(tagsToJson(tags));
        if (category != null) asset.setCategory(category);
        return assetRepository.save(asset);
    }

    /**
     * 删除资产库素材
     */
    @Transactional
    public void deleteLibraryAsset(Long id) {
        Asset asset = getLibraryAsset(id);
        assetRepository.delete(asset);
    }

    /**
     * 获取作品成品（category=WORK），附带项目名等展示信息
     */
    @Transactional(readOnly = true)
    public List<Map<String, Object>> getWorks() {
        List<Asset> assets = assetRepository.findByScopeAndCategory(Asset.Scope.LIBRARY, Asset.Category.WORK);
        List<Map<String, Object>> works = new ArrayList<>();
        for (Asset asset : assets) {
            Map<String, Object> w = new LinkedHashMap<>();
            w.put("id", asset.getId());
            w.put("projectId", asset.getProjectId());
            w.put("projectName", asset.getProjectId() != null
                    ? projectRepository.findById(asset.getProjectId()).map(Project::getName).orElse(null)
                    : null);
            w.put("episodeName", asset.getName());
            w.put("type", asset.getContentType() != null && asset.getContentType().contains("video") ? "VIDEO" : "IMAGE");
            String ref = asset.getFileRef();
            if (ref != null && !ref.startsWith("http") && !ref.startsWith("mock:")) {
                ref = "/api/files/" + ref;
            }
            w.put("thumbnail", ref);
            w.put("url", ref);
            w.put("createdAt", asset.getCreatedAt());
            works.add(w);
        }
        return works;
    }

    /**
     * 获取3D模型列表
     */
    @Transactional(readOnly = true)
    public List<Asset> get3DModels() {
        return assetRepository.findByScopeAndCategory(Asset.Scope.LIBRARY, Asset.Category.THREE_D_MODEL);
    }

    /**
     * 生成3D模型（创建 GENERATE_3D_MODEL Job）
     * 支持图生3D（传参考图）和文生3D（传提示词）
     */
    @Transactional
    public GenerationJob generate3DModel(List<String> referenceImageRefs, String prompt,
                                          String name, List<String> tags,
                                          String modelVersion, String generateType, Boolean enablePBR,
                                          Integer faceCount, String polygonType, String resultFormat) {
        try {
            var inputNode = objectMapper.createObjectNode();
            inputNode.put("scope", Asset.Scope.LIBRARY.name());
            inputNode.put("prompt", prompt != null ? prompt : "");
            inputNode.put("name", name != null ? name : "3D模型");
            inputNode.set("tags", objectMapper.valueToTree(tags != null ? tags : List.of()));
            inputNode.set("referenceImageRefs", objectMapper.valueToTree(referenceImageRefs != null ? referenceImageRefs : List.of()));
            if (modelVersion != null) inputNode.put("modelVersion", modelVersion);
            if (generateType != null) inputNode.put("generateType", generateType);
            if (enablePBR != null) inputNode.put("enablePBR", enablePBR);
            if (faceCount != null) inputNode.put("faceCount", faceCount);
            if (polygonType != null) inputNode.put("polygonType", polygonType);
            if (resultFormat != null) inputNode.put("resultFormat", resultFormat);
            String input = objectMapper.writeValueAsString(inputNode);

            GenerationJob job = GenerationJob.builder()
                    .type(JobType.GENERATE_3D_MODEL)
                    .targetType("Library")
                    .status(JobStatus.PENDING)
                    .userId(UserContext.get())
                    .input(input)
                    .build();
            jobSubmissionGuard.assertSubmittable(job);
            job = jobRepository.save(job);
            log.info("Generate 3D model job created");
            return job;
        } catch (BusinessException be) {
            throw be;
        } catch (Exception e) {
            throw new RuntimeException("Failed to create generate 3D model job: " + e.getMessage(), e);
        }
    }

    /**
     * 将标签列表序列化为 JSON 数组字符串
     */
    private String tagsToJson(List<String> tags) {
        try {
            return objectMapper.writeValueAsString(tags != null ? tags : List.of());
        } catch (Exception e) {
            return "[]";
        }
    }
}
