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
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Volcengine Ark 图像模型适配器
 * 同步调用 /images/generations，下载图片到本地存储后返回 fileRef
 */
@Slf4j
@Component
public class ArkImageModelAdapter implements ModelAdapter {

    private final ObjectMapper objectMapper = new ObjectMapper();

    private final ApiKeyResolver apiKeyResolver;
    private final String baseUrl;
    private final String model;
    private final String providerKey;

    private final RestClient restClient;
    private final AssetStorage assetStorage;
    private final HttpClient downloadClient;

    public ArkImageModelAdapter(
            @Value("${app.model.image.base-url:https://ark.cn-beijing.volces.com/api/v3}") String baseUrl,
            @Value("${app.model.image.model:doubao-seedream-5-0-260128}") String model,
            @Value("${app.model.image.provider-key:volcengine}") String providerKey,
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
        // 4K 图片生成可能需要较长时间，设为 600s 与前端 Vite 代理超时对齐
        factory.setReadTimeout(Duration.ofSeconds(600));

        // Authorization 不再作为默认头：Key 由 ApiKeyResolver 按当前用户运行时解析（用户 Key 优先）
        this.restClient = RestClient.builder()
                .baseUrl(baseUrl)
                .requestFactory(factory)
                .defaultHeader("Content-Type", "application/json")
                .build();

        // 用于下载远程图片的 client
        this.downloadClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(10))
                .build();

        log.info("ArkImageModelAdapter initialized: baseUrl={}, model={}", baseUrl, model);
    }

    @Override
    public Modality getModality() {
        return Modality.IMAGE;
    }

    @Override
    public String getProviderKey() {
        return providerKey;
    }

    @Override
    public ModelResponse invoke(ModelRequest request) {
        String scene = request.getScene() != null ? request.getScene() : "default";
        // 运行时解析 Key 与接口地址：勾选的模型走用户自有配置，未勾选用平台默认
        ApiKeyResolver.ResolvedCredential cred = apiKeyResolver.resolve(request, providerKey);
        log.info("Calling Ark Image API model={} scene={} promptLen={} keySource={}", model, scene,
                request.getPrompt() != null ? request.getPrompt().length() : 0,
                cred.userOwned() ? "USER" : "PLATFORM");

        try {
            Map<String, Object> requestBody = new HashMap<>();
            // model：请求显式指定优先，其次用管理员配置的默认模型，最后用 yml 出厂值
            String useModel = getStringParam(request, "model",
                    cred.modelId() != null ? cred.modelId() : model);

            requestBody.put("model", useModel);
            requestBody.put("prompt", request.getPrompt() != null ? request.getPrompt() : "");

            // 用户自定义端点（OpenAI 兼容 Images）：仅发送标准字段，避免平台私有参数导致 400
            boolean customEndpoint = cred.userOwned() && cred.protocol() != null;
            if (customEndpoint) {
                if (request.getParams() != null && request.getParams().get("size") != null) {
                    requestBody.put("size", request.getParams().get("size").toString());
                }
            } else {
                requestBody.put("response_format", "b64_json");
                requestBody.put("watermark", false);
                requestBody.put("output_format", "png");
                // 从 params 读取 size（Volcengine API 参数名为 size）
                String size = getStringParam(request, "size", "2560x1440");
                requestBody.put("size", size);
                // 采样种子（Seedream 支持）：同提示词 + 同参 + 同种子可复现
                Object seed = request.getParams() != null ? request.getParams().get("seed") : null;
                if (seed != null) {
                    requestBody.put("seed", seed);
                }
            }

            // 如果有参考素材（图生图），附加 image 字段
            if (request.getReferences() != null && !request.getReferences().isEmpty()) {
                List<String> imageList = new ArrayList<>();
                for (AssetRef ref : request.getReferences()) {
                    String base64Image = convertFileRefToBase64DataUri(ref.getFileRef());
                    if (base64Image != null) {
                        imageList.add(base64Image);
                    }
                }
                if (!imageList.isEmpty()) {
                    // 单图传字符串，多图传数组
                    if (imageList.size() == 1) {
                        requestBody.put("image", imageList.get(0));
                    } else {
                        requestBody.put("image", imageList);
                    }
                    log.info("Image-to-image mode with {} reference(s)", imageList.size());
                }
            }

            // 调用 API（用户自定义端点按协议模板拼接地址；平台默认走方舟标准路径）
            String submitUrl = customEndpoint
                    ? CustomModelUrls.submit(cred.protocol(), cred.baseUrl(), cred.fullUrl(), useModel)
                    : cred.base() + "/images/generations";
            String response = restClient.post()
                    .uri(URI.create(submitUrl))
                    .headers(h -> h.set("Authorization", cred.authHeader()))
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(requestBody)
                    .retrieve()
                    .body(String.class);

            JsonNode root = objectMapper.readTree(response);
            JsonNode dataNode = root.path("data");
            if (dataNode.isEmpty() || !dataNode.get(0).isObject()) {
                throw new RuntimeException("Ark Image API 返回无图片数据: " + response);
            }

            JsonNode first = dataNode.get(0);
            String fileRef;
            String contentType = "image/" + (getStringParam(request, "output_format", "png").equals("jpeg") ? "jpeg" : "png");
            if (first.hasNonNull("b64_json") && !first.path("b64_json").asText().isEmpty()) {
                String b64Data = first.path("b64_json").asText();
                log.info("Ark Image generated, b64Data length={}", b64Data.length());

                // 直接解码 base64 并存储，无需下载（避免 TOS 连接超时问题）
                byte[] imageBytes = Base64.getDecoder().decode(b64Data);
                try (InputStream is = new java.io.ByteArrayInputStream(imageBytes)) {
                    String scope = "generated";
                    String ownerKey = request.getJobId() != null ? String.valueOf(request.getJobId()) : "default";
                    fileRef = assetStorage.put(is, contentType, scope, ownerKey);
                }
            } else if (first.hasNonNull("url") && !first.path("url").asText().isEmpty()) {
                // 部分 OpenAI 兼容网关默认返回图片 URL，回落到下载存储
                String imageUrl = first.path("url").asText();
                log.info("Ark Image returned url, downloading: {}", imageUrl);
                fileRef = downloadAndStore(imageUrl, guessContentType(imageUrl), request);
            } else {
                throw new RuntimeException("Ark Image API 返回无图片数据: " + response);
            }

            // Token 估算（图片生成通常无 token 用量返回）
            int tokenCount = 50;
            boolean estimated = true;
            String providerTaskId = "ark-image-" + System.currentTimeMillis();

            log.info("Ark Image stored as fileRef={}", fileRef);
            return ModelResponse.builder()
                    .content(fileRef)
                    .tokenCount(tokenCount)
                    .estimated(estimated)
                    .providerTaskId(providerTaskId)
                    .build();

        } catch (Exception e) {
            log.error("Ark Image API call failed: {}", e.getMessage(), e);
            String message = "图片生成失败: " + e.getMessage();
            if (cred.userOwned()) {
                message += "\n[提示] 本次调用使用你在「账户中心 → 模型接入」配置的 API Key，请检查配置是否有效，或清除后恢复使用平台默认";
            }
            throw new RuntimeException(message, e);
        }
    }

    /**
     * 下载远程图片并存储到本地
     */
    private String downloadAndStore(String imageUrl, String contentType, ModelRequest request) {
        try {
            // 下载到临时文件
            Path tempFile = Files.createTempFile("ark-image-", getExtension(contentType));
            java.net.http.HttpRequest downloadReq = java.net.http.HttpRequest.newBuilder()
                    .uri(URI.create(imageUrl))
                    .timeout(Duration.ofSeconds(60))
                    .GET()
                    .build();

            java.net.http.HttpResponse<Path> downloadResp = downloadClient.send(
                    downloadReq, java.net.http.HttpResponse.BodyHandlers.ofFile(tempFile));

            if (downloadResp.statusCode() != 200) {
                throw new RuntimeException("下载图片失败, HTTP " + downloadResp.statusCode());
            }

            // 通过 AssetStorage 存储文件
            try (InputStream is = Files.newInputStream(tempFile)) {
                String scope = "generated";
                String ownerKey = request.getJobId() != null ? String.valueOf(request.getJobId()) : "default";
                return assetStorage.put(is, contentType, scope, ownerKey);
            } finally {
                Files.deleteIfExists(tempFile);
            }
        } catch (Exception e) {
            throw new RuntimeException("下载并存储图片失败: " + e.getMessage(), e);
        }
    }

    /**
     * 将本地 fileRef 转换为 Base64 Data URI（用于图生图）
     */
    private String convertFileRefToBase64DataUri(String fileRef) {
        try {
            if (fileRef == null || fileRef.startsWith("http") || fileRef.startsWith("mock://")) {
                return null;
            }
            InputStream is = assetStorage.get(fileRef);
            byte[] bytes = is.readAllBytes();
            is.close();
            String base64 = Base64.getEncoder().encodeToString(bytes);
            String mimeType = guessMimeTypeFromRef(fileRef);
            return "data:" + mimeType + ";base64," + base64;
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

    private String guessContentType(String url) {
        if (url == null) return "image/png";
        String lower = url.toLowerCase();
        if (lower.contains(".jpg") || lower.contains(".jpeg")) return "image/jpeg";
        if (lower.contains(".webp")) return "image/webp";
        if (lower.contains(".gif")) return "image/gif";
        return "image/png";
    }

    private String getExtension(String contentType) {
        return switch (contentType.toLowerCase()) {
            case "image/jpeg", "image/jpg" -> ".jpg";
            case "image/webp" -> ".webp";
            case "image/gif" -> ".gif";
            default -> ".png";
        };
    }

    private String guessMimeTypeFromRef(String fileRef) {
        String lower = fileRef.toLowerCase();
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".webp")) return "image/webp";
        if (lower.endsWith(".gif")) return "image/gif";
        return "image/png";
    }
}
