package com.aigc.platform.library;

import com.aigc.platform.shared.common.BusinessException;
import com.aigc.platform.shared.storage.AssetStorage;
import com.aigc.platform.shared.task.GenerationJob;
import com.aigc.platform.shared.task.GenerationJobRepository;
import com.aigc.platform.shared.task.JobStatus;
import com.aigc.platform.shared.task.JobType;
import com.aigc.platform.workshop.Asset;
import com.aigc.platform.workshop.AssetRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.List;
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
                    .input(input)
                    .build();
            job = jobRepository.save(job);
            log.info("Generate library asset job created");
            return job;
        } catch (Exception e) {
            throw new RuntimeException("Failed to create generate library asset job: " + e.getMessage(), e);
        }
    }

    /**
     * 编辑资产库素材
     */
    @Transactional
    public Asset updateLibraryAsset(Long id, String name, List<String> tags) {
        Asset asset = getLibraryAsset(id);
        if (name != null) asset.setName(name);
        if (tags != null) asset.setTags(tagsToJson(tags));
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
     * 获取作品成品（category=WORK）
     */
    @Transactional(readOnly = true)
    public List<Asset> getWorks() {
        return assetRepository.findByScopeAndCategory(Asset.Scope.LIBRARY, Asset.Category.WORK);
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
