package com.aigc.platform.shared.model;

import com.aigc.platform.shared.storage.AssetStorage;
import com.aigc.platform.shared.token.TokenPricing;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;

import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Tokengine AI 网关图像适配器（Seedream 5.5）
 *
 * <p>网关按 OpenAI Images 协议暴露 {@code POST /v1/images/generations}：返回
 * {@code data[0].url} 或 {@code data[0].b64_json}，与官方接口一致，故这里只下发
 * 标准字段（model / prompt / size / response_format / image），不夹带网关未声明的
 * 私有参数，避免整单被参数校验挡回。
 *
 * <p>已实测：size 支持 "1K"/"2K"/"4K" 档位串，也支持 "宽x高"；参考图通过 image 字段
 * 透传给上游 Seedream（数组即多图参考）。
 */
@Slf4j
@Component
public class TokengineImageAdapter implements ModelAdapter {

    public static final String PROVIDER_KEY = "tokengine-image";

    /** 网关当前唯一的图像模型（/v1/models 中 supported_endpoint_types 含 image-generation） */
    private static final String DEFAULT_MODEL = "doubao-seedream-5-5-261028";

    private final ObjectMapper objectMapper = new ObjectMapper();
    private final ApiKeyResolver apiKeyResolver;
    private final AssetStorage assetStorage;
    private final TokenPricing tokenPricing;

    private final RestClient restClient;

    public TokengineImageAdapter(ApiKeyResolver apiKeyResolver, AssetStorage assetStorage, TokenPricing tokenPricing) {
        this.apiKeyResolver = apiKeyResolver;
        this.assetStorage = assetStorage;
        this.tokenPricing = tokenPricing;

        // 固定 HTTP/1.1：网关对 HTTP/2 长连接会复用同一条 TCP，多张图并发时
        // 一次连接重置会把同批请求全部打掉（实测 5 并发在同一秒集体 Connection reset）
        HttpClient httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(10))
                .version(HttpClient.Version.HTTP_1_1)
                .build();
        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(httpClient);
        // 4K 出图耗时较长，与方舟图像适配器保持一致
        factory.setReadTimeout(Duration.ofSeconds(600));
        this.restClient = RestClient.builder()
                .requestFactory(factory)
                .defaultHeader("Content-Type", "application/json")
                .build();

        log.info("TokengineImageAdapter initialized (provider={}, model={})", PROVIDER_KEY, DEFAULT_MODEL);
    }

    @Override
    public Modality getModality() {
        return Modality.IMAGE;
    }

    @Override
    public String getProviderKey() {
        return PROVIDER_KEY;
    }

    @Override
    public ModelResponse invoke(ModelRequest request) {
        ApiKeyResolver.ResolvedCredential cred = apiKeyResolver.resolve(request, PROVIDER_KEY);
        if (cred.apiKey() == null || cred.apiKey().isBlank()) {
            throw new RuntimeException("Tokengine 图像未配置 API Key，请管理员在「系统配置 → Tokengine 网关」中填写");
        }
        String prompt = request.getPrompt() != null ? request.getPrompt() : "";
        if (prompt.isBlank()) {
            throw new IllegalArgumentException("提示词为空，图像生成不接受空提示词");
        }
        String useModel = getStringParam(request, "model", DEFAULT_MODEL);
        String resolution = getStringParam(request, "resolution", "2K");
        String aspectRatio = getStringParam(request, "aspectRatio", null);

        log.info("Calling Tokengine image model={} size={} refs={} keySource={}", useModel,
                resolveSize(aspectRatio, resolution),
                request.getReferences() == null ? 0 : request.getReferences().size(),
                cred.userOwned() ? "USER" : "PLATFORM");

        try {
            List<String> images = toImageInputs(request.getReferences());
            String finalPrompt = enrichPromptWithReferenceLabels(prompt, request, images.size());

            Map<String, Object> body = new LinkedHashMap<>();
            body.put("model", useModel);
            body.put("prompt", finalPrompt);
            body.put("size", resolveSize(aspectRatio, resolution));
            body.put("response_format", "b64_json");
            body.put("watermark", false);

            if (images.size() == 1) {
                body.put("image", images.get(0));
            } else if (images.size() > 1) {
                body.put("image", images);
            }

            String response = postWithRetry(imageUrl(cred.base()), cred.authHeader(), body);

            JsonNode root = objectMapper.readTree(response);
            JsonNode first = root.path("data").path(0);
            if (first == null || !first.isObject()) {
                throw new RuntimeException("图像接口未返回图片数据: " + snippet(response));
            }

            String fileRef;
            if (first.hasNonNull("b64_json") && !first.path("b64_json").asText().isEmpty()) {
                byte[] bytes = Base64.getDecoder().decode(first.path("b64_json").asText());
                try (InputStream is = new java.io.ByteArrayInputStream(bytes)) {
                    fileRef = assetStorage.put(is, "image/png", "generated", ownerKey(request));
                }
            } else if (first.hasNonNull("url") && !first.path("url").asText().isEmpty()) {
                fileRef = downloadAndStore(first.path("url").asText(), request);
            } else {
                throw new RuntimeException("图像接口未返回图片数据: " + snippet(response));
            }

            TokenPricing.Quote quote = tokenPricing.quoteImage(useModel, resolution, images.size());
            log.info("Tokengine image stored as fileRef={} tokens={}", fileRef, quote.tokens());

            return ModelResponse.builder()
                    .content(fileRef)
                    .tokenCount(quote.tokens())
                    .estimated(quote.fallback())
                    .providerTaskId("tokengine-image-" + System.currentTimeMillis())
                    .model(useModel)
                    .provider(PROVIDER_KEY)
                    .build();
        } catch (Exception e) {
            log.error("Tokengine image call failed: {}", e.getMessage(), e);
            String message = "图片生成失败: " + e.getMessage();
            if (cred.userOwned()) {
                message += "\n[提示] 本次调用使用你在「账户中心 → 模型接入」配置的 API Key，请检查配置是否有效";
            }
            throw new RuntimeException(message, e);
        }
    }

    /**
     * 提交出图请求：连接被重置时带随机抖动退避最多重试 2 次（共 3 次尝试），
     * 缓解批量 4–5 张图并发打向网关时偶发集体 Connection reset 的问题。
     */
    private String postWithRetry(String url, String authHeader, Map<String, Object> body) {
        RuntimeException last = null;
        int maxAttempts = 3;
        for (int attempt = 1; attempt <= maxAttempts; attempt++) {
            try {
                return restClient.post()
                        .uri(URI.create(url))
                        .headers(h -> h.set("Authorization", authHeader))
                        .body(body)
                        .retrieve()
                        .body(String.class);
            } catch (ResourceAccessException e) {
                last = new RuntimeException(e.getMessage(), e);
                if (attempt < maxAttempts) {
                    long baseDelay = attempt == 1 ? 700L : 1600L;
                    long jitter = java.util.concurrent.ThreadLocalRandom.current().nextLong(200L, 750L);
                    long delayMs = baseDelay + jitter;
                    log.warn("Tokengine 图像提交连接异常（第 {}/{} 次），{}ms 后重试: {}", attempt, maxAttempts, delayMs, e.getMessage());
                    try {
                        Thread.sleep(delayMs);
                    } catch (InterruptedException ie) {
                        Thread.currentThread().interrupt();
                        break;
                    }
                }
            }
        }
        throw last;
    }

    /**
     * 多图参考时消费上游传入的 referenceLabels，为未显式声明「图1/图2」的提示词补上紧凑图序说明，
     * 避免 Seedream 5.5 收到多张参考图却分不清各自职责。
     */
    static String enrichPromptWithReferenceLabels(String prompt, ModelRequest request, int imageCount) {
        if (prompt == null || imageCount <= 1 || request == null || request.getParams() == null) {
            return prompt;
        }
        if (prompt.contains("图1")) {
            return prompt;
        }
        Object rawLabels = request.getParams().get("referenceLabels");
        if (!(rawLabels instanceof List<?> labelList) || labelList.isEmpty()) {
            return prompt;
        }
        int limit = Math.min(imageCount, labelList.size());
        List<String> parts = new ArrayList<>();
        for (int i = 0; i < limit; i++) {
            Object item = labelList.get(i);
            String label = item == null ? "" : item.toString().trim();
            if (!label.isEmpty()) {
                parts.add("图" + (i + 1) + "为" + label);
            }
        }
        if (parts.isEmpty()) {
            return prompt;
        }
        return "参考图说明：" + String.join("，", parts) + "。" + prompt;
    }

    /** 参考素材转网关可接受的 image 入参：http 直链透传，本地文件转 Base64 Data URI */    private List<String> toImageInputs(List<AssetRef> refs) {
        List<String> out = new ArrayList<>();
        if (refs == null) {
            return out;
        }
        for (AssetRef ref : refs) {
            String fileRef = ref.getFileRef();
            if (fileRef == null || fileRef.isBlank() || fileRef.startsWith("mock://")) {
                continue;
            }
            if (fileRef.startsWith("http")) {
                out.add(fileRef);
                continue;
            }
            try (InputStream is = assetStorage.get(fileRef)) {
                byte[] bytes = is.readAllBytes();
                out.add("data:" + mimeOf(fileRef) + ";base64," + Base64.getEncoder().encodeToString(bytes));
            } catch (Exception e) {
                log.warn("参考素材转 Base64 失败，已跳过: {} - {}", fileRef, e.getMessage());
            }
        }
        return out;
    }

    /** 画幅 + 清晰度折算成 Seedream 认的 "宽x高"；缺画幅时按 1:1，4K 按 2K 下发 */
    static String resolveSize(String aspectRatio, String resolution) {
        String tier = TokenPricing.normalizeImageTier(resolution);
        if ("1K".equals(tier)) {
            return SIZE_1K.getOrDefault(normalizeRatio(aspectRatio), "1024x1024");
        }
        return SIZE_2K.getOrDefault(normalizeRatio(aspectRatio), "2048x2048");
    }

    private static String normalizeRatio(String aspectRatio) {
        if (aspectRatio == null) {
            return "1:1";
        }
        String r = aspectRatio.trim().replace('：', ':');
        return r.isEmpty() ? "1:1" : r;
    }

    private static final Map<String, String> SIZE_1K = Map.of(
            "1:1", "1024x1024", "4:3", "1152x864", "3:4", "864x1152",
            "16:9", "1280x720", "9:16", "720x1280", "21:9", "1512x648",
            "3:2", "1248x832", "2:3", "832x1248");

    private static final Map<String, String> SIZE_2K = Map.of(
            "1:1", "2048x2048", "4:3", "2304x1728", "3:4", "1728x2304",
            "16:9", "2560x1440", "9:16", "1440x2560", "21:9", "3024x1296",
            "3:2", "2496x1664", "2:3", "1664x2496");

    private String downloadAndStore(String imageUrl, ModelRequest request) {
        try {
            log.info("Tokengine image downloading: {}", imageUrl);
            byte[] bytes = restClient.get()
                    .uri(URI.create(imageUrl))
                    .retrieve()
                    .body(byte[].class);
            if (bytes == null || bytes.length == 0) {
                throw new RuntimeException("下载图片为空");
            }
            try (InputStream is = new java.io.ByteArrayInputStream(bytes)) {
                return assetStorage.put(is, mimeOf(imageUrl), "generated", ownerKey(request));
            }
        } catch (Exception e) {
            throw new RuntimeException("下载并存储图片失败: " + e.getMessage(), e);
        }
    }

    private static String ownerKey(ModelRequest request) {
        return request.getJobId() != null ? String.valueOf(request.getJobId()) : "default";
    }

    private static String mimeOf(String path) {
        String lower = path == null ? "" : path.toLowerCase(Locale.ROOT);
        if (lower.contains(".jpg") || lower.contains(".jpeg")) return "image/jpeg";
        if (lower.contains(".webp")) return "image/webp";
        if (lower.contains(".gif")) return "image/gif";
        return "image/png";
    }

    /** 兼容 Base URL 填根域或已带 /v1 两种写法 */
    private static String imageUrl(String baseUrl) {
        String base = baseUrl == null ? "" : baseUrl.trim();
        while (base.endsWith("/")) {
            base = base.substring(0, base.length() - 1);
        }
        if (base.isEmpty()) {
            throw new RuntimeException("Tokengine 网关未配置接口地址，请管理员在「系统配置 → Tokengine 网关」中填写");
        }
        if (!base.endsWith("/v1")) {
            base = base + "/v1";
        }
        return base + "/images/generations";
    }

    private String getStringParam(ModelRequest request, String key, String defaultValue) {
        if (request.getParams() != null && request.getParams().containsKey(key)) {
            Object val = request.getParams().get(key);
            if (val != null) {
                return val.toString();
            }
        }
        return defaultValue;
    }

    private static String snippet(String s) {
        if (s == null) return "";
        return s.length() > 300 ? s.substring(0, 300) + "..." : s;
    }
}
