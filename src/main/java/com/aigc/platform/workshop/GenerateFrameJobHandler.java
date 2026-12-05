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

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * 生成帧图任务执行器
 * 根据分镜提示词和参考素材调用图像模型生成帧图；支持前端传入的生成参数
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
    // 注意：此处故意不加事务注解 —— 模型调用耗时可达数分钟，
    // 事务包裹会把 HTTP 调用关进同一个 SQLite 写事务：先读表固定 WAL 快照，
    // 期间其他任务提交写入后，本事务再写就会抛 SQLITE_BUSY_SNAPSHOT（busy_timeout 不生效），
    // 导致「模型已成功、扣费与落库却整体回滚」。落库依赖各自 Repository 的独立短事务。
    public String execute(GenerationJob job) {
        try {
            // 从 job.input 解析参数
            JsonNode input = objectMapper.readTree(job.getInput());
            Long shotId = input.get("shotId").asLong();
            String prompt = input.has("prompt") ? input.get("prompt").asText() : "";

            // 解析参考素材 ID 并构建 AssetRef 列表，同时保留 Asset 元数据用于提示词增强
            List<AssetRef> references = new ArrayList<>();
            List<Asset> referenceAssets = new ArrayList<>();
            if (input.has("referenceAssetIds") && input.get("referenceAssetIds").isArray()) {
                for (JsonNode idNode : input.get("referenceAssetIds")) {
                    Long assetId = idNode.asLong();
                    assetRepository.findById(assetId).ifPresent(asset -> {
                        references.add(AssetRef.builder()
                                .fileRef(asset.getFileRef())
                                .contentType(asset.getContentType())
                                .build());
                        referenceAssets.add(asset);
                    });
                }
            }

            // 追加直传的参考文件（如画布节点拖入的图片），不经素材库
            if (input.has("referenceFileRefs") && input.get("referenceFileRefs").isArray()) {
                for (JsonNode refNode : input.get("referenceFileRefs")) {
                    String fileRef = refNode.asText();
                    if (fileRef == null || fileRef.isBlank()) continue;
                    references.add(AssetRef.builder()
                            .fileRef(fileRef)
                            .contentType(guessContentType(fileRef))
                            .build());
                }
            }

            // 增强提示词：显式说明参考素材用途 + 画质/约束
            prompt = enhanceFramePrompt(prompt, referenceAssets, Math.max(0, references.size() - referenceAssets.size()));

            // 收集用户在右栏设置的生成参数，放入 ModelRequest.params
            Map<String, Object> params = collectParams(input);

            // 生成数量（默认 1）
            int count = input.has("count") && !input.get("count").isNull() ? input.get("count").asInt() : 1;
            if (count < 1) count = 1;

            // 调用图像模型生成帧图（循环 count 次）
            // 按模型选适配器：图像栏并存方舟 Seedream 与优云 Qwen-Image，取默认适配器会发错端点
            Object modelParam = params.get("model");
            ModelAdapter adapter = adapterRegistry.getAdapterForModel(Modality.IMAGE,
                    modelParam == null ? null : modelParam.toString());
            StringBuilder fileRefs = new StringBuilder();
            for (int i = 0; i < count; i++) {
                ModelRequest request = ModelRequest.builder()
                        .modality(Modality.IMAGE)
                        .prompt(prompt)
                        .references(references)
                        .params(params)
                        .scene("GENERATE_FRAME")
                        .jobId(job.getId())
                        .build();

                var response = adapter.invoke(request);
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

                log.info("Frame generated [{}/{}] for shot {}, fileRef={}", i + 1, count, shotId, fileRef);
                if (fileRefs.length() > 0) fileRefs.append(",");
                fileRefs.append(fileRef);
            }

            return fileRefs.toString();

        } catch (Exception e) {
            throw new RuntimeException("Failed to generate frame: " + e.getMessage(), e);
        }
    }

    @Override
    public long getTimeoutMs() {
        return 120_000; // 帧图生成给 2 分钟
    }

    /**
     * 从 job.input 解析前端右栏设置的生成参数，并将 aspectRatio+resolution 转换为 size
     */
    private static Map<String, Object> collectParams(JsonNode input) {
        Map<String, Object> params = new HashMap<>();
        putIfPresent(params, input, "model");
        putIfPresent(params, input, "mode");
        putIfPresentInt(params, input, "duration");
        // 采样种子：透传给支持 seed 的适配器（Seedream），实现同参确定性复现
        if (input.has("seed") && !input.get("seed").isNull()) {
            params.put("seed", input.get("seed").asLong());
        }

        String model = textOf(input, "model");
        // aspectRatio + resolution -> size（Volcengine Seedream API 要求）
        String aspectRatio = input.has("aspectRatio") && !input.get("aspectRatio").isNull()
                ? input.get("aspectRatio").asText() : "16:9";
        String resolution = input.has("resolution") && !input.get("resolution").isNull()
                ? input.get("resolution").asText() : "1080P";
        params.put("size", mapToSize(model, aspectRatio, resolution));
        // 优云 Qwen-Image 不吃 size，只认 aspect_ratio + 1K/2K；把原始意图一并透传，
        // 适配器各自取自己需要的字段（方舟继续用 size）
        params.put("aspectRatio", aspectRatio);
        params.put("resolution", resolution);

        return params;
    }

    /** 单张图的像素总量：沿用各档既有出图体量（Pro 走 1K/2K 面积），只按画幅重算宽高 */
    private static double targetArea(String model, String resolution) {
        boolean pro = "doubao-seedream-5-0-pro-260628".equals(model);
        boolean is4K = "4K".equalsIgnoreCase(resolution);
        if (pro) {
            if (is4K) return 4096.0 * 4096.0;
            return "720P".equalsIgnoreCase(resolution) ? 1024.0 * 1024.0 : 2048.0 * 2048.0;
        }
        return is4K ? 5504.0 * 3040.0 : 2848.0 * 1600.0;
    }

    /**
     * 画幅+画质 -> Seedream size（"宽x高"）
     * 注意：只传 "1K"/"2K" 这类简写时模型会按提示词自行决定画幅（常见回落成 1:1），
     * 因此这里统一按「画幅 + 画质面积」换算成明确的宽高，保证出图比例与用户所选一致。
     */
    private static String mapToSize(String model, String aspectRatio, String resolution) {
        double ratio = aspectRatioValue(aspectRatio);
        double area = targetArea(model, resolution);
        int width = align16(Math.sqrt(area * ratio));
        int height = align16(Math.sqrt(area / ratio));
        return width + "x" + height;
    }

    /** 画幅字符串 -> 宽高比（adaptive/非法值统一按 16:9 兜底） */
    private static double aspectRatioValue(String aspectRatio) {
        double fallback = 16.0 / 9.0;
        if (aspectRatio == null || aspectRatio.isBlank() || "adaptive".equalsIgnoreCase(aspectRatio)) return fallback;
        String[] parts = aspectRatio.split(":");
        if (parts.length != 2) return fallback;
        try {
            double w = Double.parseDouble(parts[0].trim());
            double h = Double.parseDouble(parts[1].trim());
            if (w <= 0 || h <= 0) return fallback;
            return w / h;
        } catch (NumberFormatException e) {
            return fallback;
        }
    }

    /** 宽高对齐到 16 的倍数（Seedream 按 16 对齐） */
    private static int align16(double value) {
        return Math.max(256, (int) (Math.round(value / 16.0) * 16));
    }

    private static String textOf(JsonNode input, String key) {
        return input.has(key) && !input.get(key).isNull() ? input.get(key).asText() : "";
    }

    private static void putIfPresent(Map<String, Object> params, JsonNode input, String key) {
        if (input.has(key) && !input.get(key).isNull()) {
            String value = input.get(key).asText();
            if (value != null && !value.isBlank()) params.put(key, value);
        }
    }

    /**
     * 按文件扩展名推断 contentType（默认 image/png）
     */
    static String guessContentType(String fileRef) {
        String path = fileRef;
        int q = path.indexOf('?');
        if (q >= 0) path = path.substring(0, q);
        String lower = path.toLowerCase();
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".webp")) return "image/webp";
        if (lower.endsWith(".gif")) return "image/gif";
        if (lower.endsWith(".bmp")) return "image/bmp";
        // 视频/音频不能兜底成 image/png，否则下游会按图片处理（mp4 塞进 image_url 必报错）
        if (lower.endsWith(".mp4") || lower.endsWith(".m4v")) return "video/mp4";
        if (lower.endsWith(".webm")) return "video/webm";
        if (lower.endsWith(".mov")) return "video/quicktime";
        if (lower.endsWith(".mp3")) return "audio/mpeg";
        if (lower.endsWith(".wav")) return "audio/wav";
        if (lower.endsWith(".m4a")) return "audio/mp4";
        if (lower.endsWith(".aac")) return "audio/aac";
        if (lower.endsWith(".ogg")) return "audio/ogg";
        if (lower.endsWith(".png")) return "image/png";
        return "application/octet-stream";
    }

    private static void putIfPresentInt(Map<String, Object> params, JsonNode input, String key) {
        if (input.has(key) && !input.get(key).isNull()) {
            params.put(key, input.get(key).asInt());
        }
    }

    /**
     * 增强帧图生成提示词：显式说明参考素材用途 + 画质/约束
     */
    private static String enhanceFramePrompt(String prompt, List<Asset> referenceAssets, int directRefCount) {
        StringBuilder sb = new StringBuilder();

        // 参考素材用途说明
        if (!referenceAssets.isEmpty()) {
            sb.append("参考素材说明：\n");
            for (int i = 0; i < referenceAssets.size(); i++) {
                Asset asset = referenceAssets.get(i);
                String label = "图片" + (i + 1);
                String name = asset.getName() != null ? asset.getName() : "素材" + (i + 1);
                String instruction = switch (asset.getCategory()) {
                    case ROLE -> "将" + label + "中的" + name + "定义为主体" + (i + 1) + "，" + name + "的面部特征与完整造型参考" + label + "。";
                    case SCENE -> "参考" + label + "中的" + name + "场景氛围与空间环境。";
                    case PROP -> "参考" + label + "中的" + name + "道具外观与材质细节。";
                    default -> "参考" + label + "中的" + name + "。";
                };
                sb.append(instruction).append("\n");
            }
            sb.append("\n");
        }

        // 画布直传参考图（画布连线/参考条，未入素材库）：无名称与分类，只强调一致性与顺序
        if (directRefCount > 0) {
            int start = referenceAssets.size() + 1;
            int end = referenceAssets.size() + directRefCount;
            sb.append("画布参考图说明：本次共 ").append(directRefCount).append(" 张画布参考图，按顺序记为图片")
                    .append(start).append(start == end ? "" : "…图片" + end)
                    .append("；其中的人物面部特征、发型服饰、场景环境与道具外观必须与参考图保持一致。\n\n");
        }

        sb.append("生成以下画面：\n");
        sb.append(prompt).append("\n\n");
        sb.append("【画质】高清，细节丰富，电影质感，光影柔和，色彩自然，画面通透干净。\n");
        sb.append("【约束】无字幕，无水印，无Logo；人物面部和身体比例稳定不变形；构图完整，透视准确，画面稳定。");

        return sb.toString();
    }
}
