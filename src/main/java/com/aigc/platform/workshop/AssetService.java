package com.aigc.platform.workshop;

import com.aigc.platform.shared.common.BusinessException;
import com.aigc.platform.shared.storage.AssetStorage;
import com.aigc.platform.shared.context.UserContext;
import com.aigc.platform.shared.task.GenerationJob;
import com.aigc.platform.shared.task.GenerationJobRepository;
import com.aigc.platform.shared.task.JobSubmissionGuard;
import com.aigc.platform.shared.task.JobStatus;
import com.aigc.platform.shared.task.JobType;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.List;
import java.util.Objects;
import java.util.stream.Collectors;

/**
 * 素材服务
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class AssetService {

    private final AssetRepository assetRepository;
    private final AssetStorage assetStorage;
    private final GenerationJobRepository jobRepository;
    private final JobSubmissionGuard jobSubmissionGuard;
    private final OutputRepository outputRepository;
    private final ObjectMapper objectMapper;

    /**
     * 查询项目素材，支持按 category / tag 筛选
     */
    @Transactional(readOnly = true)
    public List<Asset> getProjectAssets(Long projectId, Asset.Category category, String tag) {
        // 同时包含项目素材（PROJECT）与成品入库的素材库素材（LIBRARY，如分镜帧图/视频成品），
        // 否则「分镜产物导入参考 / 拖入帧图」创建的 LIBRARY 素材在参考区永远匹配不到
        List<Asset> assets = assetRepository.findByScopeInAndProjectId(
                java.util.List.of(Asset.Scope.PROJECT, Asset.Scope.LIBRARY), projectId);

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
     * 获取素材详情
     */
    @Transactional(readOnly = true)
    public Asset getAsset(Long id) {
        return assetRepository.findById(id)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "素材不存在: " + id));
    }

    /**
     * 手动上传素材
     * 当 shotId 不为空时，同时为该分镜创建一个 Output 记录，使素材直接出现在分镜素材区域
     */
    @Transactional
    public Asset uploadAsset(Long projectId, MultipartFile file, String name,
                             Asset.Category category, List<String> tags, Long settingId, Long shotId) {
        try {
            String contentType = file.getContentType();
            // 用 AssetStorage 存储文件
            String fileRef = assetStorage.put(
                    file.getInputStream(),
                    contentType,
                    "project",
                    String.valueOf(projectId)
            );

            Asset asset = Asset.builder()
                    .scope(Asset.Scope.PROJECT)
                    .projectId(projectId)
                    .category(category != null ? category : Asset.Category.OTHER)
                    .name(name != null ? name : file.getOriginalFilename())
                    .fileRef(fileRef)
                    .tags(tagsToJson(tags))
                    .contentType(contentType)
                    .build();
            asset = assetRepository.save(asset);
            log.info("Asset uploaded for project {}: {}", projectId, fileRef);

            // 如果指定了 shotId，同时为分镜创建 Output 记录
            if (shotId != null) {
                Output.Type outputType = contentType != null && contentType.startsWith("video/")
                        ? Output.Type.VIDEO : Output.Type.FRAME;
                Output output = Output.builder()
                        .shotId(shotId)
                        .type(outputType)
                        .fileRef(fileRef)
                        .status(Output.Status.DRAFT)
                        .build();
                outputRepository.save(output);
                log.info("Output created for shot {} from uploaded asset {}", shotId, asset.getId());
            }

            return asset;
        } catch (IOException e) {
            throw new RuntimeException("Failed to upload asset: " + e.getMessage(), e);
        }
    }

    /**
     * AI 生成素材（创建 Job；不加外层 @Transactional，避免持 DB 事务等锁与 BUSY_SNAPSHOT）
     */
    public GenerationJob generateAsset(Long projectId, String prompt, Asset.Category category,
                                       Long settingId, String model) {
        try {
            // 构建 job.input JSON
            var inputNode = objectMapper.createObjectNode();
            inputNode.put("projectId", projectId);
            inputNode.put("prompt", prompt != null ? prompt : "");
            inputNode.put("category", category != null ? category.name() : Asset.Category.OTHER.name());
            if (settingId != null) {
                inputNode.put("settingId", settingId);
            } else {
                inputNode.putNull("settingId");
            }
            // 图像模型可选：不传则由平台默认图模型出图
            if (model != null && !model.isBlank()) {
                inputNode.put("model", model);
            }
            String input = objectMapper.writeValueAsString(inputNode);

            GenerationJob job = GenerationJob.builder()
                    .type(JobType.GENERATE_ASSET)
                    .targetType("Project")
                    .targetId(projectId)
                    .status(JobStatus.PENDING)
                    .userId(UserContext.get())
                    .input(input)
                    .build();
            GenerationJob saved = jobSubmissionGuard.checkAndSubmit(job, () -> jobRepository.save(job));
            log.info("Generate asset job created for project {}", projectId);
            return saved;
        } catch (BusinessException be) {
            throw be;
        } catch (Exception e) {
            throw new RuntimeException("Failed to create generate asset job: " + e.getMessage(), e);
        }
    }

    /**
     * 从素材库导入（逻辑复制，fileRef 共享同一文件引用）
     */
    @Transactional
    public Asset importFromLibrary(Long projectId, Long libraryAssetId) {
        Asset source = assetRepository.findById(libraryAssetId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "素材库素材不存在: " + libraryAssetId));
        Long uid = UserContext.get();
        if (source.getOwnerId() != null && (uid == null || !Objects.equals(source.getOwnerId(), uid))) {
            throw new BusinessException("FORBIDDEN", "无权导入他人的个人素材");
        }

        // 逻辑复制：fileRef 共享同一个文件引用，sourceLibraryAssetId 记源
        Asset copy = Asset.builder()
                .scope(Asset.Scope.PROJECT)
                .projectId(projectId)
                .category(source.getCategory())
                .name(source.getName())
                .fileRef(source.getFileRef())
                .tags(source.getTags())
                .sourceLibraryAssetId(source.getId())
                .contentType(source.getContentType())
                .build();
        copy = assetRepository.save(copy);
        log.info("Asset imported from library {} to project {}", libraryAssetId, projectId);
        return copy;
    }

    /**
     * 编辑素材
     */
    @Transactional
    public Asset updateAsset(Long id, String name, List<String> tags, Asset.Category category) {
        Asset asset = getAsset(id);
        if (name != null && !name.isBlank()) asset.setName(name.trim());
        if (tags != null) asset.setTags(tagsToJson(tags));
        if (category != null) asset.setCategory(category);
        return assetRepository.save(asset);
    }

    /**
     * 删除素材
     */
    @Transactional
    public void deleteAsset(Long id) {
        Asset asset = getAsset(id);
        assetRepository.delete(asset);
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
