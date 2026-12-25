package com.aigc.platform.library;

import com.aigc.platform.shared.model.AdapterRegistry;
import com.aigc.platform.shared.model.AssetRef;
import com.aigc.platform.shared.model.ModelAdapter;
import com.aigc.platform.shared.model.ModelRequest;
import com.aigc.platform.shared.model.Modality;
import com.aigc.platform.shared.task.GenerationJob;
import com.aigc.platform.shared.task.JobHandler;
import com.aigc.platform.shared.task.JobType;
import com.aigc.platform.workshop.Asset;
import com.aigc.platform.workshop.AssetRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * 生成3D模型任务执行器
 * 根据参考图（图生3D）或提示词（文生3D）调用混元3D生成 GLB 模型
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class Generate3DModelJobHandler implements JobHandler {

    private final AssetRepository assetRepository;
    private final AdapterRegistry adapterRegistry;
    private final ObjectMapper objectMapper;

    @Override
    public JobType getJobType() {
        return JobType.GENERATE_3D_MODEL;
    }

    @Override
    // 注意：此处故意不加事务注解 —— 模型调用耗时可达数分钟，
    // 事务包裹会把 HTTP 调用关进同一个 SQLite 写事务：先读表固定 WAL 快照，
    // 期间其他任务提交写入后，本事务再写就会抛 SQLITE_BUSY_SNAPSHOT（busy_timeout 不生效），
    // 导致「模型已成功、扣费与落库却整体回滚」。落库依赖各自 Repository 的独立短事务。
    public String execute(GenerationJob job) {
        try {
            JsonNode input = objectMapper.readTree(job.getInput());
            String prompt = input.has("prompt") ? input.get("prompt").asText() : "";
            String name = input.has("name") && !input.get("name").asText().isBlank()
                    ? input.get("name").asText() : "3D模型";
            String tags = input.has("tags") && input.get("tags").isArray()
                    ? input.get("tags").toString() : "[]";
            String modelVersion = input.has("modelVersion") ? input.get("modelVersion").asText() : null;
            String generateType = input.has("generateType") ? input.get("generateType").asText() : null;
            Boolean enablePBR = input.has("enablePBR") ? input.get("enablePBR").asBoolean() : null;
            Integer faceCount = input.has("faceCount") ? input.get("faceCount").asInt() : null;
            String polygonType = input.has("polygonType") ? input.get("polygonType").asText() : null;
            String resultFormat = input.has("resultFormat") ? input.get("resultFormat").asText() : null;

            // 解析参考图（图生3D）
            List<AssetRef> references = new ArrayList<>();
            if (input.has("referenceImageRefs") && input.get("referenceImageRefs").isArray()) {
                for (JsonNode refNode : input.get("referenceImageRefs")) {
                    references.add(AssetRef.builder()
                            .fileRef(refNode.asText())
                            .contentType("image/png")
                            .build());
                }
            }

            // 调用3D模型
            ModelAdapter adapter = adapterRegistry.getAdapter(Modality.THREED);
            Map<String, Object> params = new HashMap<>();
            if (modelVersion != null) params.put("model", modelVersion);
            if (generateType != null) params.put("generate_type", generateType);
            if (enablePBR != null) params.put("enable_pbr", enablePBR);
            if (faceCount != null) params.put("face_count", faceCount);
            if (polygonType != null) params.put("polygon_type", polygonType);
            if (resultFormat != null) params.put("result_format", resultFormat);

            ModelRequest request = ModelRequest.builder()
                    .modality(Modality.THREED)
                    .prompt(prompt)
                    .references(references)
                    .scene("GENERATE_3D_MODEL")
                    .jobId(job.getId())
                    .params(params)
                    .build();

            var response = adapter.invoke(request);

            // 解析返回的 JSON: {"glbFileRef":"...", "previewFileRef":"..."}
            JsonNode resultNode = objectMapper.readTree(response.getContent());
            String glbFileRef = resultNode.path("glbFileRef").asText("");
            String previewFileRef = resultNode.path("previewFileRef").asText("");

            if (glbFileRef.isEmpty()) {
                throw new RuntimeException("3D模型生成完成但未返回GLB文件");
            }

            // 存入 Asset 实体
            Asset asset = Asset.builder()
                    .scope(Asset.Scope.LIBRARY)
                    .ownerId(job.getUserId())
                    .category(Asset.Category.THREE_D_MODEL)
                    .name(name)
                    .fileRef(glbFileRef)
                    .thumbnailRef(previewFileRef.isEmpty() ? null : previewFileRef)
                    .tags(tags)
                    .contentType("model/gltf-binary")
                    .build();
            assetRepository.save(asset);

            log.info("3D model generated: assetId={}, glbFileRef={}", asset.getId(), glbFileRef);
            return String.valueOf(asset.getId());

        } catch (Exception e) {
            log.error("Failed to generate 3D model: {}", e.getMessage(), e);
            throw new RuntimeException("Failed to generate 3D model: " + e.getMessage(), e);
        }
    }

    @Override
    public long getTimeoutMs() {
        return 600_000; // 3D生成较慢，给 10 分钟
    }

    @Override
    public boolean isRetryable() {
        return true;
    }
}
