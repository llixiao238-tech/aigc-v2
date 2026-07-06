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
 * 生成帧图任务执行器
 * 根据分镜提示词和参考素材调用图像模型生成帧图
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class GenerateFrameJobHandler implements JobHandler {

    private final OutputRepository outputRepository;
    private final AssetRepository assetRepository;
    private final AdapterRegistry adapterRegistry;
    private final ObjectMapper objectMapper;

    @Override
    public JobType getJobType() {
        return JobType.GENERATE_FRAME;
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

            // 调用图像模型生成帧图
            ModelAdapter adapter = adapterRegistry.getAdapter(Modality.IMAGE);
            ModelRequest request = ModelRequest.builder()
                    .modality(Modality.IMAGE)
                    .prompt(prompt)
                    .references(references)
                    .scene("GENERATE_FRAME")
                    .jobId(job.getId())
                    .build();

            var response = adapter.invoke(request);
            // Mock adapter 返回 "mock://image/xxx.png" 虚拟路径，直接作为 fileRef
            String fileRef = response.getContent();

            // 结果存入 Output 实体（草稿状态）
            Output output = Output.builder()
                    .shotId(shotId)
                    .type(Output.Type.FRAME)
                    .fileRef(fileRef)
                    .status(Output.Status.DRAFT)
                    .jobId(job.getId())
                    .build();
            outputRepository.save(output);

            log.info("Frame generated for shot {}, fileRef={}", shotId, fileRef);
            return fileRef;

        } catch (Exception e) {
            throw new RuntimeException("Failed to generate frame: " + e.getMessage(), e);
        }
    }

    @Override
    public long getTimeoutMs() {
        return 120_000; // 帧图生成给 2 分钟
    }
}
