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

import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * 局部重绘任务执行器
 * 基于已有帧图，配合 prompt 中的 <bbox>/<point> 坐标标记，调用 Seedream 5.0 Pro 交互编辑 API
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class EditFrameJobHandler implements JobHandler {

    private final OutputRepository outputRepository;
    private final AdapterRegistry adapterRegistry;
    private final ObjectMapper objectMapper;

    @Override
    public JobType getJobType() {
        return JobType.EDIT_FRAME;
    }

    @Override
    // 注意：此处故意不加事务注解 —— 模型调用耗时可达数分钟，
    // 事务包裹会把 HTTP 调用关进同一个 SQLite 写事务：先读表固定 WAL 快照，
    // 期间其他任务提交写入后，本事务再写就会抛 SQLITE_BUSY_SNAPSHOT（busy_timeout 不生效），
    // 导致「模型已成功、扣费与落库却整体回滚」。落库依赖各自 Repository 的独立短事务。
    public String execute(GenerationJob job) {
        try {
            JsonNode input = objectMapper.readTree(job.getInput());
            Long outputId = input.get("outputId").asLong();
            // prompt 已包含 <bbox>/<point> 坐标标记（由前端组装）
            String prompt = input.has("prompt") ? input.get("prompt").asText() : "";

            // 获取原帧图
            Output originalOutput = outputRepository.findById(outputId)
                    .orElseThrow(() -> new RuntimeException("帧图不存在: " + outputId));

            // 将原帧图作为参考图（适配器会转 base64 作为 image 参数）
            List<AssetRef> references = List.of(AssetRef.builder()
                    .fileRef(originalOutput.getFileRef())
                    .contentType("image/png")
                    .build());

            // 收集参数
            Map<String, Object> params = new HashMap<>();
            String model = input.has("model") && !input.get("model").isNull()
                    ? input.get("model").asText() : "doubao-seedream-5-0-pro-260628";
            params.put("model", model);

            String resolution = input.has("resolution") && !input.get("resolution").isNull()
                    ? input.get("resolution").asText() : "1080P";
            params.put("size", mapToSize(model, resolution));

            // 调用图像模型
            ModelAdapter adapter = adapterRegistry.getAdapter(Modality.IMAGE);
            ModelRequest request = ModelRequest.builder()
                    .modality(Modality.IMAGE)
                    .prompt(prompt)
                    .references(references)
                    .params(params)
                    .scene("EDIT_FRAME")
                    .jobId(job.getId())
                    .build();

            var response = adapter.invoke(request);
            String fileRef = response.getContent();

            // 保存为新 Output（关联同一分镜）
            Output output = Output.builder()
                    .shotId(originalOutput.getShotId())
                    .type(Output.Type.FRAME)
                    .fileRef(fileRef)
                    .status(Output.Status.DRAFT)
                    .jobId(job.getId())
                    .build();
            outputRepository.save(output);

            log.info("Frame edited for output {}, new fileRef={}", outputId, fileRef);
            return fileRef;

        } catch (Exception e) {
            throw new RuntimeException("局部重绘失败: " + e.getMessage(), e);
        }
    }

    @Override
    public long getTimeoutMs() {
        return 120_000;
    }

    /**
     * 画幅+画质 -> size 映射
     * Pro 模型使用 1K/2K 简写格式；其他模型使用像素尺寸格式
     */
    private static String mapToSize(String model, String resolution) {
        if ("doubao-seedream-5-0-pro-260628".equals(model)) {
            return "1080P".equalsIgnoreCase(resolution) ? "2K" : "1K";
        }
        boolean is4K = "4K".equalsIgnoreCase(resolution);
        return is4K ? "5504x3040" : "2848x1600";
    }
}
