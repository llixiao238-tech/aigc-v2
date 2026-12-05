package com.aigc.platform.shared.model;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.aigc.platform.account.CustomModelUrls;
import com.aigc.platform.shared.storage.AssetStorage;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.Base64;
import java.util.HashMap;
import java.util.Map;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;

/**
 * 腾讯混元3D模型适配器
 * 异步模式：POST /submit 提交任务 -> POST /query 轮询 -> 完成后下载 GLB
 * 对上层同步返回，符合 ModelAdapter 接口设计
 *
 * content 返回 JSON: {"glbFileRef":"...", "previewFileRef":"..."}
 */
@Slf4j
@Component
public class Hunyuan3DModelAdapter implements ModelAdapter {

    private final ObjectMapper objectMapper = new ObjectMapper();

    private final ApiKeyResolver apiKeyResolver;
    private final String baseUrl;
    private final String model;
    private final String providerKey;

    private final RestClient restClient;
    private final AssetStorage assetStorage;
    private final HttpClient downloadClient;

    /** 轮询间隔（秒） */
    private static final int POLL_INTERVAL_SECONDS = 5;
    /** 最大轮询时长（秒），3D生成较慢，默认 10 分钟 */
    private static final int MAX_POLL_SECONDS = 600;

    public Hunyuan3DModelAdapter(
            @Value("${app.model.threed.base-url:https://tokenhub.tencentmaas.com/v1/api/3d}") String baseUrl,
            @Value("${app.model.threed.model:hy-3d-3.0}") String model,
            @Value("${app.model.threed.provider-key:hunyuan}") String providerKey,
            ApiKeyResolver apiKeyResolver,
            AssetStorage assetStorage
    ) {
        this.apiKeyResolver = apiKeyResolver;
        this.baseUrl = baseUrl;
        this.model = model;
        this.providerKey = providerKey;
        this.assetStorage = assetStorage;

        HttpClient httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(10))
                .build();

        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(httpClient);
        factory.setReadTimeout(Duration.ofSeconds(120));

        // Authorization 不再作为默认头：Key 由 ApiKeyResolver 按当前用户运行时解析（用户 Key 优先）
        this.restClient = RestClient.builder()
                .baseUrl(baseUrl)
                .requestFactory(factory)
                .defaultHeader("Content-Type", "application/json")
                .build();

        this.downloadClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(10))
                .build();

        log.info("Hunyuan3DModelAdapter initialized: baseUrl={}, model={}", baseUrl, model);
    }

    @Override
    public Modality getModality() {
        return Modality.THREED;
    }

    @Override
    public String getProviderKey() {
        return providerKey;
    }

    @Override
    public ModelResponse invoke(ModelRequest request) {
        // 运行时解析 Key 与接口地址：勾选的模型走用户自有配置，未勾选用平台默认
        ApiKeyResolver.ResolvedCredential cred = apiKeyResolver.resolve(request, providerKey);
        String authHeader = cred.authHeader();
        log.info("Calling Hunyuan3D API model={} scene={} keySource={}", model,
                request.getScene() != null ? request.getScene() : "default",
                cred.userOwned() ? "USER" : "PLATFORM");

        try {
            // 1. 构建提交请求体
            Map<String, Object> submitBody = new HashMap<>();
            // model：请求显式指定优先，其次用管理员配置的默认模型，最后用 yml 出厂值
            String useModel = getStringParam(request, "model",
                    cred.modelId() != null ? cred.modelId() : model);

            submitBody.put("model", useModel);

            String generateType = getStringParam(request, "generate_type", "Normal");
            submitBody.put("generate_type", generateType);

            Boolean enablePBR = getBoolParam(request, "enable_pbr", false);
            if (enablePBR) submitBody.put("enable_pbr", true);

            // 高级参数
            Integer faceCount = getIntParam(request, "face_count", 0);
            if (faceCount > 0) submitBody.put("face_count", faceCount);

            String polygonType = getStringParam(request, "polygon_type", "");
            if (!polygonType.isEmpty()) submitBody.put("polygon_type", polygonType);

            String resultFormat = getStringParam(request, "result_format", "");
            if (!resultFormat.isEmpty()) submitBody.put("result_format", resultFormat);

            boolean hasImage = false;
            // 图生3D：将参考图转为 base64
            if (request.getReferences() != null && !request.getReferences().isEmpty()) {
                AssetRef ref = request.getReferences().get(0);
                String base64 = convertFileRefToBase64(ref.getFileRef());
                if (base64 != null) {
                    submitBody.put("image_base64", base64);
                    hasImage = true;
                    log.info("Hunyuan3D image-to-3D mode, reference: {}", ref.getFileRef());
                }
            }

            // 文生3D：如果没有图片，使用 prompt
            if (!hasImage && request.getPrompt() != null && !request.getPrompt().isBlank()) {
                submitBody.put("prompt", request.getPrompt());
                log.info("Hunyuan3D text-to-3D mode, prompt length: {}", request.getPrompt().length());
            }

            if (!hasImage && (request.getPrompt() == null || request.getPrompt().isBlank())) {
                throw new RuntimeException("图生3D需要提供参考图，文生3D需要提供提示词");
            }

            // 2. 提交任务（用户自定义模型按协议模板拼接地址；平台默认走混元标准路径）
            String submitUrl = cred.userOwned() && cred.protocol() != null
                    ? CustomModelUrls.submit(cred.protocol(), cred.baseUrl(), cred.fullUrl(), useModel)
                    : cred.base() + "/submit";
            String submitResponse = restClient.post()
                    .uri(URI.create(submitUrl))
                    .headers(h -> h.set("Authorization", authHeader))
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(submitBody)
                    .retrieve()
                    .body(String.class);

            JsonNode submitRoot = objectMapper.readTree(submitResponse);
            String taskId = submitRoot.path("id").asText("");
            if (taskId.isEmpty()) {
                throw new RuntimeException("混元3D提交任务未返回 id: " + submitResponse);
            }
            log.info("Hunyuan3D task submitted: taskId={}", taskId);

            // 3. 轮询任务状态
            String glbUrl = pollTaskUntilDone(taskId, useModel, authHeader, cred);

            // 4. 下载 GLB 和预览图到本地存储
            String glbFileRef = downloadAndStore(glbUrl, "model/gltf-binary", request);

            // 尝试下载预览图
            String previewFileRef = null;
            String previewUrl = pollPreviewUrl;
            if (previewUrl != null && !previewUrl.isEmpty()) {
                try {
                    previewFileRef = downloadAndStore(previewUrl, "image/png", request);
                } catch (Exception e) {
                    log.warn("Failed to download preview image: {}", e.getMessage());
                }
            }

            // 5. 返回结果（JSON 包含 GLB 和预览图 fileRef）
            String content = objectMapper.writeValueAsString(Map.of(
                    "glbFileRef", glbFileRef,
                    "previewFileRef", previewFileRef != null ? previewFileRef : ""
            ));

            log.info("Hunyuan3D completed: glbFileRef={}, previewFileRef={}", glbFileRef, previewFileRef);
            return ModelResponse.builder()
                    .content(content)
                    .tokenCount(200)
                    .estimated(true)
                    .providerTaskId(taskId)
                    .build();

        } catch (Exception e) {
            log.error("Hunyuan3D API call failed: {}", e.getMessage(), e);
            String message = "3D模型生成失败: " + e.getMessage();
            if (cred.userOwned()) {
                message += "\n[提示] 本次调用使用你在「账户中心 → 模型接入」配置的 API Key，请检查配置是否有效，或清除后恢复使用平台默认";
            }
            throw new RuntimeException(message, e);
        }
    }

    /** 轮询过程中保存的预览图 URL */
    private String pollPreviewUrl;

    /**
     * 轮询任务直到完成或超时
     */
    private String pollTaskUntilDone(String taskId, String useModel, String authHeader,
                                     ApiKeyResolver.ResolvedCredential cred) {
        int elapsed = 0;
        int pollCount = 0;
        while (elapsed < MAX_POLL_SECONDS) {
            try {
                Thread.sleep(POLL_INTERVAL_SECONDS * 1000L);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                throw new RuntimeException("3D生成轮询被中断", e);
            }
            elapsed += POLL_INTERVAL_SECONDS;
            pollCount++;

            Map<String, Object> queryBody = Map.of("model", useModel, "id", taskId);

            String queryUrl = cred.userOwned() && cred.protocol() != null
                    ? CustomModelUrls.query(cred.protocol(), cred.baseUrl(), cred.fullUrl(), useModel, taskId)
                    : cred.base() + "/query";
            String queryResponse = restClient.post()
                    .uri(URI.create(queryUrl))
                    .headers(h -> h.set("Authorization", authHeader))
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(queryBody)
                    .retrieve()
                    .body(String.class);

            try {
                JsonNode root = objectMapper.readTree(queryResponse);
                String status = root.path("status").asText("unknown");
                log.info("Hunyuan3D task {} status: {} (elapsed={}s, poll#{})", taskId, status, elapsed, pollCount);

                switch (status) {
                    case "completed" -> {
                        // 在 data 数组中查找 GLB 格式
                        JsonNode data = root.path("data");
                        if (!data.isArray() || data.isEmpty()) {
                            throw new RuntimeException("3D生成完成但未返回数据: " + queryResponse);
                        }
                        String glbUrl = null;
                        for (JsonNode item : data) {
                            if ("glb".equalsIgnoreCase(item.path("type").asText())) {
                                glbUrl = item.path("url").asText("");
                                pollPreviewUrl = item.path("preview_image_url").asText("");
                                break;
                            }
                        }
                        if (glbUrl == null || glbUrl.isEmpty()) {
                            // 如果没有 GLB，取第一个结果的 url
                            glbUrl = data.get(0).path("url").asText("");
                            pollPreviewUrl = data.get(0).path("preview_image_url").asText("");
                        }
                        if (glbUrl.isEmpty()) {
                            throw new RuntimeException("3D生成完成但未返回模型URL: " + queryResponse);
                        }
                        return glbUrl;
                    }
                    case "failed" -> {
                        String errorMsg = root.path("error").path("message").asText("未知错误");
                        throw new RuntimeException("3D生成失败: " + errorMsg);
                    }
                    // queued / in_progress 继续轮询
                    default -> log.debug("Task {} still {} (elapsed={}s)", taskId, status, elapsed);
                }
            } catch (RuntimeException e) {
                throw e;
            } catch (Exception e) {
                log.warn("Failed to parse poll response: {}", e.getMessage());
            }
        }

        throw new RuntimeException("3D生成超时（" + MAX_POLL_SECONDS + "秒）");
    }

    /**
     * 下载远程文件并存储到本地
     */
    private String downloadAndStore(String fileUrl, String contentType, ModelRequest request) {
        try {
            String ext = switch (contentType) {
                case "model/gltf-binary" -> ".glb";
                case "image/png" -> ".png";
                default -> ".bin";
            };
            Path tempFile = Files.createTempFile("hunyuan-3d-", ext);
            HttpRequest downloadReq = HttpRequest.newBuilder()
                    .uri(URI.create(fileUrl))
                    .timeout(Duration.ofSeconds(120))
                    .GET()
                    .build();

            HttpResponse<Path> downloadResp = downloadClient.send(
                    downloadReq, HttpResponse.BodyHandlers.ofFile(tempFile));

            if (downloadResp.statusCode() != 200) {
                throw new RuntimeException("下载文件失败, HTTP " + downloadResp.statusCode());
            }

            try (InputStream is = Files.newInputStream(tempFile)) {
                String scope = "library";
                String ownerKey = request.getJobId() != null ? String.valueOf(request.getJobId()) : "3d-model";
                return assetStorage.put(is, contentType, scope, ownerKey);
            } finally {
                Files.deleteIfExists(tempFile);
            }
        } catch (Exception e) {
            throw new RuntimeException("下载并存储文件失败: " + e.getMessage(), e);
        }
    }

    /**
     * 将本地 fileRef 转换为 Base64（用于图生3D）
     */
    private String convertFileRefToBase64(String fileRef) {
        try {
            if (fileRef == null || fileRef.startsWith("http") || fileRef.startsWith("mock://")) {
                return null;
            }
            InputStream is = assetStorage.get(fileRef);
            byte[] bytes = is.readAllBytes();
            is.close();
            return Base64.getEncoder().encodeToString(bytes);
        } catch (Exception e) {
            log.warn("Failed to convert fileRef to base64: {} - {}", fileRef, e.getMessage());
            return null;
        }
    }

    private String getStringParam(ModelRequest request, String key, String defaultValue) {
        if (request.getParams() != null && request.getParams().containsKey(key)) {
            Object val = request.getParams().get(key);
            return val != null ? val.toString() : defaultValue;
        }
        return defaultValue;
    }

    private Boolean getBoolParam(ModelRequest request, String key, boolean defaultValue) {
        if (request.getParams() != null && request.getParams().containsKey(key)) {
            Object val = request.getParams().get(key);
            if (val instanceof Boolean) return (Boolean) val;
            if (val != null) return Boolean.parseBoolean(val.toString());
        }
        return defaultValue;
    }

    private Integer getIntParam(ModelRequest request, String key, int defaultValue) {
        if (request.getParams() != null && request.getParams().containsKey(key)) {
            Object val = request.getParams().get(key);
            if (val instanceof Integer) return (Integer) val;
            if (val instanceof Number) return ((Number) val).intValue();
            if (val != null) {
                try { return Integer.parseInt(val.toString()); } catch (NumberFormatException e) { return defaultValue; }
            }
        }
        return defaultValue;
    }
}
