package com.aigc.platform.workshop;

import com.aigc.platform.shared.model.AdapterRegistry;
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

/**
 * AI 生成素材任务执行器
 * 根据提示词调用图像模型生成素材图片
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class GenerateAssetJobHandler implements JobHandler {

    private final AssetRepository assetRepository;
    private final AdapterRegistry adapterRegistry;
    private final ObjectMapper objectMapper;

    @Override
    public JobType getJobType() {
        return JobType.GENERATE_ASSET;
    }

    @Override
    // 注意：此处故意不加事务注解 —— 模型调用耗时可达数分钟，
    // 事务包裹会把 HTTP 调用关进同一个 SQLite 写事务：先读表固定 WAL 快照，
    // 期间其他任务提交写入后，本事务再写就会抛 SQLITE_BUSY_SNAPSHOT（busy_timeout 不生效），
    // 导致「模型已成功、扣费与落库却整体回滚」。落库依赖各自 Repository 的独立短事务。
    public String execute(GenerationJob job) {
        try {
            // 从 job.input 解析参数
            JsonNode input = objectMapper.readTree(job.getInput());
            // 支持项目素材和资产库素材（scope 字段区分）
            Asset.Scope scope = input.has("scope") && !input.get("scope").isNull()
                    ? Asset.Scope.valueOf(input.get("scope").asText())
                    : Asset.Scope.PROJECT;
            Long projectId = (scope == Asset.Scope.PROJECT && input.has("projectId") && !input.get("projectId").isNull())
                    ? input.get("projectId").asLong() : null;
            String prompt = input.has("prompt") ? input.get("prompt").asText() : "";
            Asset.Category category = input.has("category")
                    ? Asset.Category.valueOf(input.get("category").asText())
                    : Asset.Category.OTHER;
            Long settingId = input.has("settingId") && !input.get("settingId").isNull()
                    ? input.get("settingId").asLong() : null;
            // 解析标签（资产库素材支持标签）
            String tags = "[]";
            if (input.has("tags") && input.get("tags").isArray()) {
                tags = input.get("tags").toString();
            }

            // 调用图像模型生成图片（模型可选：素材生成未指定时走平台默认图模型）
            String model = input.has("model") && !input.get("model").isNull()
                    ? input.get("model").asText() : null;
            java.util.Map<String, Object> params = new java.util.HashMap<>();
            if (model != null && !model.isBlank()) {
                params.put("model", model);
            }
            if (input.has("aspectRatio") && !input.get("aspectRatio").isNull()) {
                params.put("aspectRatio", input.get("aspectRatio").asText());
            }
            if (input.has("resolution") && !input.get("resolution").isNull()) {
                params.put("resolution", input.get("resolution").asText());
            }

            ModelAdapter adapter = adapterRegistry.getAdapterForModel(Modality.IMAGE, model);
            ModelRequest request = ModelRequest.builder()
                    .modality(Modality.IMAGE)
                    .prompt(prompt)
                    .params(params.isEmpty() ? null : params)
                    .scene("GENERATE_ASSET")
                    .jobId(job.getId())
                    .build();

            var response = adapter.invoke(request);
            // Mock adapter 返回 "mock://image/xxx.png" 虚拟路径，直接作为 fileRef
            String fileRef = response.getContent();

            // 结果存入 Asset 实体
            String name = prompt.length() > 30 ? prompt.substring(0, 30) : (prompt.isEmpty() ? "AI生成素材" : prompt);
            String ipKind = scope == Asset.Scope.LIBRARY ? fallbackIpKind(category) : null;
            Asset asset = Asset.builder()
                    .scope(scope)
                    .projectId(projectId)
                    .ownerId(job.getUserId())
                    .category(category)
                    .ipKind(ipKind)
                    .name(name)
                    .fileRef(fileRef)
                    .tags(tags)
                    .contentType("image/png")
                    .build();
            assetRepository.save(asset);

            log.info("Asset generated for scope {}, fileRef={}", scope, fileRef);
            return fileRef;

        } catch (Exception e) {
            throw new RuntimeException("Failed to generate asset: " + e.getMessage(), e);
        }
    }

    private static String fallbackIpKind(Asset.Category category) {
        if (category == null) return "STYLE";
        return switch (category) {
            case ROLE -> "CHARACTER";
            case SCENE -> "SCENE";
            case PROP -> "PROP";
            case AUDIO -> "VOICE";
            default -> "STYLE";
        };
    }

    @Override
    public long getTimeoutMs() {
        return 120_000; // 图片生成给 2 分钟
    }
}
