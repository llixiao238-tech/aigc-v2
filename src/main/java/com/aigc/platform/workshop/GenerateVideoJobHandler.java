package com.aigc.platform.workshop;

import com.aigc.platform.shared.model.AdapterRegistry;
import com.aigc.platform.shared.model.AssetRef;
import com.aigc.platform.shared.model.ModelAdapter;
import com.aigc.platform.shared.model.ModelRequest;
import com.aigc.platform.shared.model.Modality;
import com.aigc.platform.shared.task.GenerationJob;
import com.aigc.platform.shared.task.JobHandler;
import com.aigc.platform.shared.task.JobType;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.List;

/**
 * 生成视频任务执行器
 * 根据分镜提示词和参考素材调用视频模型生成视频
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class GenerateVideoJobHandler implements JobHandler {

    private final OutputRepository outputRepository;
    private final AssetRepository assetRepository;
    private final AdapterRegistry adapterRegistry;
    private final ObjectMapper objectMapper;

    @Override
    public JobType getJobType() {
        return JobType.GENERATE_VIDEO;
    }

    @Override
    @Transactional
    public String execute(GenerationJob job) {
        try {
            // 从 job.input 解析参数
            JsonNode input = objectMapper.readTree(job.getInput());
            Long shotId = input.get("shotId").asLong();
            String prompt = input.has("prompt") ? input.get("prompt").asText() : "";

            // 解析参考素材 ID 并构建 AssetRef 列表
            List<AssetRef> references = new ArrayList<>();
            if (input.has("referenceAssetIds") && input.get("referenceAssetIds").isArray()) {
                for (JsonNode idNode : input.get("referenceAssetIds")) {
                    Long assetId = idNode.asLong();
                    assetRepository.findById(assetId).ifPresent(asset ->
                            references.add(AssetRef.builder()
                                    .fileRef(asset.getFileRef())
                                    .contentType(asset.getContentType())
                                    .build())
                    );
                }
            }

            // 调用视频模型生成视频
            ModelAdapter adapter = adapterRegistry.getAdapter(Modality.VIDEO);
            ModelRequest request = ModelRequest.builder()
                    .modality(Modality.VIDEO)
                    .prompt(prompt)
                    .references(references)
                    .scene("GENERATE_VIDEO")
                    .jobId(job.getId())
                    .build();

            var response = adapter.invoke(request);
            // Mock adapter 返回 "mock://video/xxx.mp4" 虚拟路径，直接作为 fileRef
            String fileRef = response.getContent();

            // 结果存入 Output 实体（草稿状态）
            Output output = Output.builder()
                    .shotId(shotId)
                    .type(Output.Type.VIDEO)
                    .fileRef(fileRef)
                    .status(Output.Status.DRAFT)
                    .jobId(job.getId())
                    .build();
            outputRepository.save(output);

            log.info("Video generated for shot {}, fileRef={}", shotId, fileRef);
            return fileRef;

        } catch (Exception e) {
            throw new RuntimeException("Failed to generate video: " + e.getMessage(), e);
        }
    }

    @Override
    public long getTimeoutMs() {
        return 300_000; // 视频生成给 5 分钟
    }
}
