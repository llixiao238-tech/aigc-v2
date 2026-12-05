package com.aigc.platform.workshop;

import com.aigc.platform.account.PlatformModelCatalog;
import com.aigc.platform.shared.model.AdapterRegistry;
import com.aigc.platform.shared.model.ApiKeyResolver;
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
import org.springframework.transaction.support.TransactionTemplate;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.time.Duration;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;

/**
 * 生成视频任务执行器
 * 根据分镜提示词和参考素材调用视频模型生成视频；支持前端传入的生成参数
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class GenerateVideoJobHandler implements JobHandler {

    private final OutputRepository outputRepository;
    private final AssetRepository assetRepository;
    private final AdapterRegistry adapterRegistry;
    private final ApiKeyResolver apiKeyResolver;
    private final ObjectMapper objectMapper;
    private final TransactionTemplate transactionTemplate;
    private final PlatformModelCatalog platformModelCatalog;

    // #region debug-point D:handler-timing
    private static final String DBG_URL = "http://127.0.0.1:7777/event";
    private static final String DBG_SESSION = "video-gen-slow";
    // 复用同一个客户端：原先每次 dbg() 都 newHttpClient()，62 并发时会累积上百个连接池与线程
    private static final HttpClient DBG_CLIENT = HttpClient.newBuilder()
            .connectTimeout(Duration.ofMillis(300))
            .build();
    // 默认关闭：该钩子每个任务要发 6 次 HTTP，本地调试端口不可达时会静默等满连接超时，
    // 62 并发下相当于给每个任务白加约 1.8 秒。需要时用 -Dapp.debug.videoHook=true 打开。
    private static final boolean DBG_ENABLED = Boolean.getBoolean("app.debug.videoHook");
    private static void dbg(String hid, String msg, String data) {
        if (!DBG_ENABLED) {
            return;
        }
        try {
            String body = "{\"sessionId\":\"" + DBG_SESSION + "\",\"runId\":\"pre\",\"hypothesisId\":\"" + hid
                    + "\",\"location\":\"GenerateVideoJobHandler\",\"msg\":\"[DEBUG] " + msg.replace("\"","'") + "\""
                    + (data != null ? ",\"data\":" + data : "") + "}";
            DBG_CLIENT.send(
                HttpRequest.newBuilder().uri(URI.create(DBG_URL))
                    .header("Content-Type","application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(body)).build(),
                HttpResponse.BodyHandlers.discarding());
        } catch (Exception ignored) {}
    }
    // #endregion

    @Override
    public JobType getJobType() {
        return JobType.GENERATE_VIDEO;
    }

    @Override
    public String execute(GenerationJob job) {
        long handlerStart = System.currentTimeMillis();
        // #region debug-point D:handler-timing
        dbg("D", "Handler start: jobId=" + job.getId(), "{\"jobId\":" + job.getId() + ",\"ts\":" + handlerStart + "}");
        // #endregion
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
                            .contentType(GenerateFrameJobHandler.guessContentType(fileRef))
                            .build());
                }
            }

            // 读取生成模式
            String mode = input.has("mode") && !input.get("mode").isNull() ? input.get("mode").asText() : "reference";

            // 增强提示词：显式说明参考素材用途 + 画质/约束
            prompt = enhanceVideoPrompt(prompt, referenceAssets, mode,
                    Math.max(0, references.size() - referenceAssets.size()));

            long afterLoadAssets = System.currentTimeMillis();
            // #region debug-point D:handler-timing
            dbg("D", "Assets loaded: count=" + references.size() + " took=" + (afterLoadAssets - handlerStart) + "ms",
                "{\"assetCount\":" + references.size() + ",\"loadAssetsMs\":" + (afterLoadAssets - handlerStart) + "}");
            // #endregion

            // 收集用户在右栏设置的生成参数
            Map<String, Object> params = collectParams(input);

            // 生成数量（视频通常 1 个，保留 count 支持）
            int count = input.has("count") && !input.get("count").isNull() ? input.get("count").asInt() : 1;
            if (count < 1) count = 1;

            // 根据 model 参数动态路由 adapter：
            // 1) 用户自定义模型（user_custom_model 命中）→ 按协议选择适配器
            // 2) 平台模型：H3 -> zealman，其余 -> 默认 volcengine
            String modelStr = params.containsKey("model") ? params.get("model").toString() : "";
            // 视频路由是按 providerKey 直接取适配器，绕过了 AdapterRegistry.getAdapterForModel 的停用检查，
            // 这里必须单独兜底：提交守卫上线前已入库的旧任务，执行时同样要被拦下，不能白跑一趟。
            if (platformModelCatalog.isDisabled(modelStr)) {
                throw new com.aigc.platform.shared.common.BusinessException(
                        "MODEL_DISABLED", "该模型已暂停服务，请在模型列表中重新选择");
            }
            // 平台目录里登记过的模型直接按适配器族路由；未登记（历史节点里的旧模型值）才退回按名称猜测
            String platformProvider = apiKeyResolver.providerKeyForModel(modelStr);
            ModelAdapter adapter = apiKeyResolver.findUserCustomModel(modelStr)
                    .map(custom -> resolveCustomVideoAdapter(custom.getProtocol()))
                    .orElseGet(() -> {
                        if (platformProvider != null) {
                            if ("compshare-minimax".equals(platformProvider)) {
                                return adapterRegistry.getAdapter(Modality.VIDEO, "compshare-minimax")
                                        .orElseThrow(() -> new RuntimeException("优云智算 MiniMax H3 适配器未注册"));
                            }
                            if ("zealman".equals(platformProvider)) {
                                return zealmanAdapter();
                            }
                            return adapterRegistry.getAdapter(Modality.VIDEO, platformProvider)
                                    .orElseGet(() -> adapterRegistry.getAdapter(Modality.VIDEO));
                        }
                        if (isZealmanModel(modelStr)) {
                            return zealmanAdapter();
                        }
                        return adapterRegistry.getAdapter(Modality.VIDEO);
                    });
            StringBuilder fileRefs = new StringBuilder();
            for (int i = 0; i < count; i++) {
                ModelRequest request = ModelRequest.builder()
                        .modality(Modality.VIDEO)
                        .prompt(prompt)
                        .references(references)
                        .params(params)
                        .scene("GENERATE_VIDEO")
                        .jobId(job.getId())
                        .build();

                long beforeInvoke = System.currentTimeMillis();
                // #region debug-point D:handler-timing
                dbg("D", "Before adapter.invoke: jobId=" + job.getId() + " iter=" + (i+1) + "/" + count,
                    "{\"iter\":" + (i+1) + ",\"beforeInvokeMs\":" + beforeInvoke + "}");
                // #endregion

                // 无事务：adapter.invoke 包含长时间阻塞轮询，不占用 DB 连接
                var response = adapter.invoke(request);
                String fileRef = response.getContent();

                long afterInvoke = System.currentTimeMillis();
                // #region debug-point D:handler-timing
                dbg("D", "After adapter.invoke: jobId=" + job.getId() + " invokeTook=" + (afterInvoke - beforeInvoke) + "ms",
                    "{\"invokeMs\":" + (afterInvoke - beforeInvoke) + "}");
                // #endregion

                // 结果存入 Output 实体（草稿状态）— 小事务快速提交
                final String fRef = fileRef;
                transactionTemplate.executeWithoutResult(status -> {
                    Output output = Output.builder()
                            .shotId(shotId)
                            .type(Output.Type.VIDEO)
                            .fileRef(fRef)
                            .status(Output.Status.DRAFT)
                            .jobId(job.getId())
                            .build();
                    outputRepository.save(output);
                });

                long afterSave = System.currentTimeMillis();
                // #region debug-point D:handler-timing
                dbg("D", "Output saved: saveTook=" + (afterSave - afterInvoke) + "ms totalHandlerMs=" + (afterSave - handlerStart),
                    "{\"saveMs\":" + (afterSave - afterInvoke) + ",\"totalHandlerMs\":" + (afterSave - handlerStart) + "}");
                // #endregion

                log.info("Video generated [{}/{}] for shot {}, fileRef={}", i + 1, count, shotId, fileRef);
                if (fileRefs.length() > 0) fileRefs.append(",");
                fileRefs.append(fileRef);
            }

            return fileRefs.toString();

        } catch (Exception e) {
            throw new RuntimeException("Failed to generate video: " + e.getMessage(), e);
        }
    }

    /**
     * 从 job.input 解析生成参数
     */
    private static Map<String, Object> collectParams(JsonNode input) {
        Map<String, Object> params = new HashMap<>();
        putIfPresent(params, input, "model");
        putIfPresent(params, input, "aspectRatio");
        putIfPresent(params, input, "resolution");
        putIfPresent(params, input, "mode");
        putIfPresentInt(params, input, "duration");
        // 采样种子：透传给支持 seed 的适配器（Seedance），实现同参确定性复现
        if (input.has("seed") && !input.get("seed").isNull()) {
            params.put("seed", input.get("seed").asLong());
        }
        return params;
    }

    @Override
    public long getTimeoutMs() {
        return 600_000; // 视频生成给 10 分钟（H3 云端工作流可能较慢）
    }

    private static void putIfPresent(Map<String, Object> params, JsonNode input, String key) {
        if (input.has(key) && !input.get(key).isNull()) {
            String value = input.get(key).asText();
            // 空串不下发：模型接口会因 model/resolution 为空直接 400（前端只会显示「模型出错」）
            if (value != null && !value.isBlank()) params.put(key, value);
        }
    }

    private static void putIfPresentInt(Map<String, Object> params, JsonNode input, String key) {
        if (input.has(key) && !input.get(key).isNull()) {
            params.put(key, input.get(key).asInt());
        }
    }

    /** 自建云端工作流适配器（未配置地址时给出可读提示） */
    private ModelAdapter zealmanAdapter() {
        return adapterRegistry.getAdapter(Modality.VIDEO, "zealman")
                .orElseThrow(() -> new RuntimeException(
                        "Zealman H3 视频适配器未配置，请在 application.yml 中设置 app.model.zealman.base-url"));
    }

    /** 判断是否为 Zealman H3 模型（按 model 前缀匹配） */
    private static boolean isZealmanModel(String model) {
        if (model == null || model.isEmpty()) return false;
        String lower = model.toLowerCase();
        return lower.startsWith("h3") || lower.startsWith("minimax") || lower.startsWith("zealman");
    }

    /** 用户自定义视频模型：按协议选择适配器 */
    private ModelAdapter resolveCustomVideoAdapter(String protocol) {
        String providerKey = switch (protocol == null ? "" : protocol) {
            case "ark-tasks" -> "volcengine";
            case "tokenhub-tasks" -> "tokenhub-custom";
            case "openai-video-tasks" -> "openai-video-custom";
            case "compshare-minimax" -> "compshare-minimax";
            default -> null;
        };
        if (providerKey == null) {
            throw new RuntimeException("自定义视频模型协议不支持: " + protocol);
        }
        return adapterRegistry.getAdapter(Modality.VIDEO, providerKey)
                .orElseThrow(() -> new RuntimeException("自定义视频模型协议适配器未配置: " + protocol));
    }

    /**
     * 增强视频生成提示词：显式说明参考素材用途 + 画质/约束
     */
    private static String enhanceVideoPrompt(String prompt, List<Asset> referenceAssets, String mode, int directRefCount) {
        StringBuilder sb = new StringBuilder();

        // 参考素材用途说明（符合 Seedance 文档建议：主体锚定 / 场景定调 / 道具外观）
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
                    .append("；必须让视频中的同一人物（面部、发型、服饰）与同一场景、道具保持与参考图一致，不得替换人物身份或改变场景设定。\n\n");
        }

        // 模式化引导
        sb.append("生成以下视频：\n");
        switch (mode) {
            case "first-frame" -> sb.append("【模式】从提供的首帧图片开始，延续首帧画面内容、人物姿态与场景氛围，自然衔接后续动作，保持主体形象与画面风格完全一致。\n");
            case "first-last-frame" -> sb.append("【模式】从首帧图片开始，平滑过渡到尾帧图片，中间动作连贯自然，保持主体形象、场景氛围与画面风格在首尾帧之间完全一致。\n");
            case "ai-edit" -> sb.append("【模式】基于提供的参考视频或图片进行编辑，严格保持未提及元素不变，仅按下方描述进行修改。\n");
            default -> sb.append("【模式】参考上述素材中的主体、场景与风格，生成全新视频。\n");
        }

        // 原始 prompt
        sb.append(prompt).append("\n\n");

        // 画质与约束
        sb.append("【画质】高清，细节丰富，电影质感，光影柔和，色彩自然，画面通透干净。\n");
        sb.append("【约束】无字幕，无水印，无Logo；人物面部和身体比例稳定不变形；动作连贯自然，不僵硬，无卡顿无闪烁，无穿模；画面稳定，镜头运动平滑。");

        return sb.toString();
    }
}
