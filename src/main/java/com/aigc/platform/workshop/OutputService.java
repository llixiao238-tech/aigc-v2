package com.aigc.platform.workshop;

import com.aigc.platform.shared.common.BusinessException;
import com.aigc.platform.shared.common.FileController;
import com.aigc.platform.shared.common.MediaStreamingHelper;
import com.aigc.platform.shared.storage.AssetStorage;
import com.aigc.platform.shared.context.UserContext;
import com.aigc.platform.shared.task.GenerationJob;
import com.aigc.platform.shared.task.GenerationJobRepository;
import com.aigc.platform.shared.task.JobSubmissionGuard;
import com.aigc.platform.shared.task.JobStatus;
import com.aigc.platform.shared.task.JobType;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.IOException;
import java.io.InputStream;
import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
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
    private final EpisodeRepository episodeRepository;
    private final ShotAssetSnapshotRepository snapshotRepository;
    private final AssetRepository assetRepository;
    private final AssetStorage assetStorage;
    private final GenerationJobRepository jobRepository;
    private final JobSubmissionGuard jobSubmissionGuard;
    private final ObjectMapper objectMapper;

    /**
     * 查询分镜的成品列表（草稿）
     */
    @Transactional(readOnly = true)
    public List<Output> getOutputs(Long shotId) {
        return outputRepository.findByShotIdOrderByCreatedAtDesc(shotId);
    }

    /**
     * 查询分集全部成品（画布分镜组产出同步用，按创建时间倒序）
     */
    @Transactional(readOnly = true)
    public List<Output> getOutputsByEpisode(Long episodeId) {
        List<Long> shotIds = shotRepository.findByEpisodeIdOrderBySortOrderAsc(episodeId)
                .stream().map(Shot::getId).toList();
        if (shotIds.isEmpty()) {
            return List.of();
        }
        return outputRepository.findByShotIdInOrderByCreatedAtDesc(shotIds);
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
     *
     * 刻意不加 @Transactional：提交链路是「先读后写」（读分镜 → 写任务），
     * 放在同一个事务里会在 SQLite 上触发 BUSY_SNAPSHOT —— 读到快照后其他连接已写入，
     * 本事务再写必然失败且 busy_timeout 无效。拆开后读各自独立、写只剩一次 insert 的短事务。
     */
    public GenerationJob generateFrame(Long shotId, OutputController.GenerateRequest request) {
        return createGenerationJob(shotId, request, JobType.GENERATE_FRAME);
    }

    /**
     * 局部重绘（创建 EDIT_FRAME Job）
     */
    public GenerationJob editFrame(Long outputId, OutputController.GenerateRequest request) {
        Output output = getOutput(outputId);
        Long shotId = output.getShotId();
        try {
            var inputNode = objectMapper.createObjectNode();
            inputNode.put("shotId", shotId);
            inputNode.put("outputId", outputId);
            String prompt = request != null && request.getPrompt() != null ? request.getPrompt() : "";
            inputNode.put("prompt", prompt);
            if (request != null) {
                if (request.getModel() != null) inputNode.put("model", request.getModel());
                if (request.getResolution() != null) inputNode.put("resolution", request.getResolution());
            }
            String input = objectMapper.writeValueAsString(inputNode);

            GenerationJob job = GenerationJob.builder()
                    .type(JobType.EDIT_FRAME)
                    .targetType("Shot")
                    .targetId(shotId)
                    .episodeId(resolveEpisodeId(shotId))
                    .status(JobStatus.PENDING)
                    .userId(UserContext.get())
                    .input(input)
                    .build();
            jobSubmissionGuard.assertSubmittable(job);
            job = jobRepository.save(job);
            log.info("EDIT_FRAME job created for output {}", outputId);
            return job;
        } catch (BusinessException be) {
            throw be;
        } catch (Exception e) {
            throw new RuntimeException("Failed to create edit job: " + e.getMessage(), e);
        }
    }

    /**
     * 生成视频（创建 GENERATE_VIDEO Job）
     *
     * 同 generateFrame：不加事务，避免「读分镜 + 写任务」同事务造成的 BUSY_SNAPSHOT。
     */
    public GenerationJob generateVideo(Long shotId, OutputController.GenerateRequest request) {
        return createGenerationJob(shotId, request, JobType.GENERATE_VIDEO);
    }

    /**
     * 定稿，更新 Shot.finalOutputId + status=COMPLETED，确保同一分镜只有一个定稿输出
     */
    @Transactional
    public Output finalizeOutput(Long outputId) {
        Output output = getOutput(outputId);
        Long shotId = output.getShotId();
        Shot shot = getShot(shotId);

        // 将该分镜其他 FINAL 输出改为 DRAFT（确保唯一性）
        List<Output> existing = outputRepository.findByShotIdOrderByCreatedAtDesc(shotId);
        for (Output o : existing) {
            if (!o.getId().equals(outputId) && Output.Status.FINAL.equals(o.getStatus())) {
                o.setStatus(Output.Status.DRAFT);
                outputRepository.save(o);
            }
        }

        output.setStatus(Output.Status.FINAL);
        output = outputRepository.save(output);

        // 更新分镜
        shot.setFinalOutputId(output.getId());
        shot.setStatus(Shot.Status.COMPLETED);
        shot.setUpdatedAt(LocalDateTime.now());
        shotRepository.save(shot);

        log.info("Output {} finalized for shot {}", outputId, shotId);
        return output;
    }

    /**
     * 取消定稿，将 Output 状态回退到 DRAFT，清除 Shot.finalOutputId + status=DRAFT
     */
    @Transactional
    public Output unfinalizeOutput(Long outputId) {
        Output output = getOutput(outputId);
        if (output.getStatus() != Output.Status.FINAL) {
            log.warn("Output {} is not FINAL (status={}), skip unfinalize", outputId, output.getStatus());
            return output;
        }

        output.setStatus(Output.Status.DRAFT);
        output = outputRepository.save(output);

        // 清除分镜引用
        Shot shot = getShot(output.getShotId());
        if (output.getId().equals(shot.getFinalOutputId())) {
            shot.setFinalOutputId(null);
            shot.setStatus(Shot.Status.DRAFT);
            shot.setUpdatedAt(LocalDateTime.now());
            shotRepository.save(shot);
        }

        log.info("Output {} unfinalized for shot {}", outputId, output.getShotId());
        return output;
    }

    /**
     * 成品入库：复制文件到资产库，新建 Asset(scope=LIBRARY, category=WORK)
     */
    @Transactional
    public Asset saveToLibrary(Long outputId) {
        Output output = getOutput(outputId);
        String contentType = output.getType() == Output.Type.FRAME ? "image/png" : "video/mp4";

        // 复制文件到资产库存储
        String fileRef;
        try (InputStream stream = assetStorage.get(output.getFileRef())) {
            fileRef = assetStorage.put(stream, contentType, "library", "output");
        } catch (IOException e) {
            throw new RuntimeException("Failed to read output file: " + output.getFileRef(), e);
        }

        // 查找分镜所属的项目 ID
        Shot shot = getShot(output.getShotId());
        Long projectId = episodeRepository.findById(shot.getEpisodeId())
                .map(Episode::getProjectId)
                .orElse(null);

        // 创建资产库素材（LIBRARY scope，作品成品归入资产库，可通过 projectId 溯源项目）
        String name = (output.getType() == Output.Type.FRAME ? "帧图成品" : "视频成品") + "-" + output.getId();
        Asset asset = Asset.builder()
                .scope(Asset.Scope.LIBRARY)
                .projectId(projectId)
                .category(Asset.Category.WORK)
                .name(name)
                .fileRef(fileRef)
                .tags("[]")
                .contentType(contentType)
                .build();
        asset = assetRepository.save(asset);

        log.info("Output {} saved to library as asset {} (project {})", outputId, asset.getId(), projectId);
        return asset;
    }

    /**
     * 删除成品（若为定稿则清除分镜 finalOutputId 引用）
     */
    @Transactional
    public void deleteOutput(Long outputId) {
        Output output = getOutput(outputId);
        // 若删除的是定稿成品，清除分镜引用
        if (Output.Status.FINAL.equals(output.getStatus())) {
            Shot shot = getShot(output.getShotId());
            if (output.getId().equals(shot.getFinalOutputId())) {
                shot.setFinalOutputId(null);
                shot.setStatus(Shot.Status.DRAFT);
                shot.setUpdatedAt(LocalDateTime.now());
                shotRepository.save(shot);
            }
        }
        outputRepository.delete(output);
        log.info("Output {} deleted", outputId);
    }

    /**
     * 下载成品文件流
     */
    public InputStream downloadOutput(Long outputId) {
        Output output = getOutput(outputId);
        return assetStorage.get(output.getFileRef());
    }

    /**
     * 流式返回成品（支持 HTTP Byte-Range 206、Content-Length、ETag 与准确 MIME 类型）
     */
    public ResponseEntity<?> serveOutput(Output output, HttpServletRequest request, String contentDisposition) {
        String fileRef = output.getFileRef();
        if (fileRef == null || fileRef.isBlank() || !assetStorage.exists(fileRef)) {
            return ResponseEntity.notFound().build();
        }
        MediaType guessed = FileController.guessMediaType(fileRef);
        MediaType mediaType = MediaType.APPLICATION_OCTET_STREAM.equals(guessed)
                ? MediaType.parseMediaType(output.getType() == Output.Type.FRAME ? "image/png" : "video/mp4")
                : guessed;
        boolean immutable = MediaStreamingHelper.isImmutableUuidFilename(fileRef);
        return MediaStreamingHelper.serveStoredFile(
                assetStorage, fileRef, mediaType, contentDisposition, immutable, request
        );
    }

    /**
     * 更新成品素材名称
     */
    @Transactional
    public Output renameOutput(Long outputId, String name) {
        Output output = getOutput(outputId);
        output.setName(name);
        outputRepository.save(output);
        log.info("Output {} renamed to {}", outputId, name);
        return output;
    }

    /**
     * 获取生成该成品所用的提示词（从关联 Job 的 input 中解析）
     * 若成品无关联 Job（如手动上传素材），返回 null
     */
    @Transactional(readOnly = true)
    public Map<String, Object> getOutputSource(Long outputId) {
        Output output = getOutput(outputId);
        Map<String, Object> result = new HashMap<>();
        result.put("outputId", output.getId());
        result.put("type", output.getType().name());
        result.put("name", output.getName());
        if (output.getStatus() != null) result.put("status", output.getStatus().name());
        if (output.getCreatedAt() != null) result.put("createdAt", output.getCreatedAt());

        Long jobId = output.getJobId();
        if (jobId == null) {
            result.put("source", "UPLOADED");
            return result;
        }
        GenerationJob job = jobRepository.findById(jobId).orElse(null);
        if (job == null) {
            result.put("source", "JOB_MISSING");
            result.put("jobId", jobId);
            return result;
        }
        result.put("source", "AI_GENERATED");
        result.put("jobId", jobId);
        result.put("jobType", job.getType() != null ? job.getType().name() : null);
        try {
            JsonNode input = objectMapper.readTree(job.getInput());
            result.put("prompt", input.has("prompt") ? input.get("prompt").asText() : "");
            if (input.has("model")) result.put("model", input.get("model").asText());
            if (input.has("aspectRatio")) result.put("aspectRatio", input.get("aspectRatio").asText());
            if (input.has("resolution")) result.put("resolution", input.get("resolution").asText());
            if (input.has("duration")) result.put("duration", input.get("duration").asInt());
            if (input.has("mode")) result.put("mode", input.get("mode").asText());
            if (input.has("seed")) result.put("seed", input.get("seed").asLong());
        } catch (Exception e) {
            log.warn("Failed to parse job input for output {}: {}", outputId, e.getMessage());
            result.put("prompt", "");
        }
        return result;
    }

    /**
     * 获取分镜详情
     */
    private Shot getShot(Long shotId) {
        return shotRepository.findById(shotId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "分镜不存在: " + shotId));
    }

    /**
     * 创建生成任务（将分镜提示词、用户所选素材、生成参数作为输入）
     * Phase 4（PB4）：shotId 可为 0（游离产出占位，不归属任何分镜）——
     * 此时提示词仅取请求体、参考素材仅取请求体直传，不再回退分镜快照。
     */
    private GenerationJob createGenerationJob(Long shotId, OutputController.GenerateRequest request, JobType jobType) {
        try {
            Long effectiveShotId = shotId != null ? shotId : 0L;
            Shot shot = null;
            if (effectiveShotId > 0) {
                shot = getShot(effectiveShotId);
            }
            String prompt = request != null && request.getPrompt() != null
                    ? request.getPrompt()
                    : (shot != null ? shot.getPrompt() : null);

            // 用户可选素材优先于分镜快照（游离产出仅取请求体）
            List<Long> referenceAssetIds;
            if (request != null && request.getAssetIds() != null && !request.getAssetIds().isEmpty()) {
                referenceAssetIds = request.getAssetIds();
            } else if (shot != null) {
                String mediaType = request != null ? request.getMediaType() : null;
                List<ShotAssetSnapshot> snapshots;
                if (mediaType != null) {
                    snapshots = snapshotRepository.findByShotIdAndMediaType(effectiveShotId, mediaType);
                } else {
                    snapshots = snapshotRepository.findByShotId(effectiveShotId);
                }
                referenceAssetIds = snapshots.stream()
                        .map(ShotAssetSnapshot::getAssetId)
                        .collect(Collectors.toList());
            } else {
                referenceAssetIds = List.of();
            }

            var inputNode = objectMapper.createObjectNode();
            inputNode.put("shotId", effectiveShotId);
            inputNode.put("prompt", prompt != null ? prompt : "");
            inputNode.set("referenceAssetIds", objectMapper.valueToTree(referenceAssetIds));
            if (request != null) {
                if (request.getModel() != null) inputNode.put("model", request.getModel());
                if (request.getAspectRatio() != null) inputNode.put("aspectRatio", request.getAspectRatio());
                if (request.getResolution() != null) inputNode.put("resolution", request.getResolution());
                if (request.getDuration() != null) inputNode.put("duration", request.getDuration());
                if (request.getCount() != null) inputNode.put("count", request.getCount());
                if (request.getMode() != null) inputNode.put("mode", request.getMode());
                // 种子：显式传入则固定（可确定性复现），否则后端随机生成并记录，供后续「同参复现」
                long seed = request.getSeed() != null
                        ? request.getSeed()
                        : java.util.concurrent.ThreadLocalRandom.current().nextLong(1, 2147483647L);
                inputNode.put("seed", seed);
                // 画布等场景直传的参考文件（不入库为素材，仅本次生成使用）
                if (request.getReferenceFileRefs() != null && !request.getReferenceFileRefs().isEmpty()) {
                    inputNode.set("referenceFileRefs", objectMapper.valueToTree(request.getReferenceFileRefs()));
                }
            }
            String input = objectMapper.writeValueAsString(inputNode);

            GenerationJob job = GenerationJob.builder()
                    .type(jobType)
                    .targetType("Shot")
                    .targetId(effectiveShotId)
                    .episodeId(resolveEpisodeId(effectiveShotId))
                    .status(JobStatus.PENDING)
                    .userId(UserContext.get())
                    .input(input)
                    .build();
            jobSubmissionGuard.assertSubmittable(job);
            job = jobRepository.save(job);
            log.info("{} job created for shot {}", jobType, effectiveShotId);
            return job;
        } catch (BusinessException be) {
            throw be;
        } catch (Exception e) {
            throw new RuntimeException("Failed to create job: " + e.getMessage(), e);
        }
    }

    /** 分镜所属剧集：用于把生成消耗归因到「本集消耗」 */
    private Long resolveEpisodeId(Long shotId) {
        return shotRepository.findById(shotId).map(Shot::getEpisodeId).orElse(null);
    }

    /**
     * 按生成任务查询产出（Phase 4 画布用：任务成功后前端据 jobId 取回 outputId ↔ fileRef 对应关系）
     */
    @Transactional(readOnly = true)
    public List<Output> getOutputsByJob(Long jobId) {
        return outputRepository.findByJobIdOrderByCreatedAtAsc(jobId);
    }
}
