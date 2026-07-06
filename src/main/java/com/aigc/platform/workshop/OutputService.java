package com.aigc.platform.workshop;

import com.aigc.platform.shared.common.BusinessException;
import com.aigc.platform.shared.storage.AssetStorage;
import com.aigc.platform.shared.task.GenerationJob;
import com.aigc.platform.shared.task.GenerationJobRepository;
import com.aigc.platform.shared.task.JobStatus;
import com.aigc.platform.shared.task.JobType;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.InputStream;
import java.time.LocalDateTime;
import java.util.List;
import java.util.stream.Collectors;

/**
 * 成品服务
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class OutputService {

    private final OutputRepository outputRepository;
    private final ShotRepository shotRepository;
    private final ShotAssetSnapshotRepository snapshotRepository;
    private final AssetRepository assetRepository;
    private final AssetStorage assetStorage;
    private final GenerationJobRepository jobRepository;
    private final ObjectMapper objectMapper;

    /**
     * 查询分镜的成品列表（草稿）
     */
    @Transactional(readOnly = true)
    public List<Output> getOutputs(Long shotId) {
        return outputRepository.findByShotIdOrderByCreatedAtDesc(shotId);
    }

    /**
     * 获取成品详情
     */
    @Transactional(readOnly = true)
    public Output getOutput(Long id) {
        return outputRepository.findById(id)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "成品不存在: " + id));
    }

    /**
     * 生成帧图（创建 GENERATE_FRAME Job）
     */
    @Transactional
    public GenerationJob generateFrame(Long shotId) {
        Shot shot = getShot(shotId);
        return createGenerationJob(shotId, shot.getPrompt(), JobType.GENERATE_FRAME);
    }

    /**
     * 生成视频（创建 GENERATE_VIDEO Job）
     */
    @Transactional
    public GenerationJob generateVideo(Long shotId) {
        Shot shot = getShot(shotId);
        return createGenerationJob(shotId, shot.getPrompt(), JobType.GENERATE_VIDEO);
    }

    /**
     * 定稿，更新 Shot.finalOutputId
     */
    @Transactional
    public Output finalizeOutput(Long outputId) {
        Output output = getOutput(outputId);
        output.setStatus(Output.Status.FINAL);
        output = outputRepository.save(output);

        // 更新分镜的 finalOutputId
        Shot shot = getShot(output.getShotId());
        shot.setFinalOutputId(output.getId());
        shot.setUpdatedAt(LocalDateTime.now());
        shotRepository.save(shot);

        log.info("Output {} finalized for shot {}", outputId, output.getShotId());
        return output;
    }

    /**
     * 成品入库：复制文件到资产库，新建 Asset(scope=LIBRARY, category=WORK)
     */
    @Transactional
    public Asset saveToLibrary(Long outputId) {
        Output output = getOutput(outputId);
        String contentType = output.getType() == Output.Type.FRAME ? "image/png" : "video/mp4";

        // 复制文件到 library 存储
        InputStream stream = assetStorage.get(output.getFileRef());
        String fileRef = assetStorage.put(stream, contentType, "library", "output");

        // 创建资产库素材
        String name = (output.getType() == Output.Type.FRAME ? "帧图成品" : "视频成品") + "-" + output.getId();
        Asset asset = Asset.builder()
                .scope(Asset.Scope.LIBRARY)
                .category(Asset.Category.WORK)
                .name(name)
                .fileRef(fileRef)
                .tags("[]")
                .contentType(contentType)
                .build();
        asset = assetRepository.save(asset);

        log.info("Output {} saved to library as asset {}", outputId, asset.getId());
        return asset;
    }

    /**
     * 下载成品文件流
     */
    public InputStream downloadOutput(Long outputId) {
        Output output = getOutput(outputId);
        return assetStorage.get(output.getFileRef());
    }

    /**
     * 获取分镜详情
     */
    private Shot getShot(Long shotId) {
        return shotRepository.findById(shotId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "分镜不存在: " + shotId));
    }

    /**
     * 创建生成任务（将分镜提示词和关联素材作为输入）
     */
    private GenerationJob createGenerationJob(Long shotId, String prompt, JobType jobType) {
        try {
            // 获取分镜关联的素材作为参考
            List<ShotAssetSnapshot> snapshots = snapshotRepository.findByShotId(shotId);
            List<Long> referenceAssetIds = snapshots.stream()
                    .map(ShotAssetSnapshot::getAssetId)
                    .collect(Collectors.toList());

            var inputNode = objectMapper.createObjectNode();
            inputNode.put("shotId", shotId);
            inputNode.put("prompt", prompt != null ? prompt : "");
            inputNode.set("referenceAssetIds", objectMapper.valueToTree(referenceAssetIds));
            String input = objectMapper.writeValueAsString(inputNode);

            GenerationJob job = GenerationJob.builder()
                    .type(jobType)
                    .targetType("Shot")
                    .targetId(shotId)
                    .status(JobStatus.PENDING)
                    .input(input)
                    .build();
            job = jobRepository.save(job);
            log.info("{} job created for shot {}", jobType, shotId);
            return job;
        } catch (Exception e) {
            throw new RuntimeException("Failed to create job: " + e.getMessage(), e);
        }
    }
}
