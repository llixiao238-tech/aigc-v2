package com.aigc.platform.shared.model;

import com.aigc.platform.shared.storage.AssetStorage;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * Tokengine AI 网关视频适配器（万相 3.0）
 *
 * <p>网关按 OpenAI Video 协议暴露 {@code POST /v1/videos} 提交、{@code GET /v1/videos/{id}} 轮询：
 * 提交返回 {@code {"id":"task_xxx","status":"queued"}}，完成后返回视频地址；
 * 若完成响应里没有直链，再走 {@code GET /v1/videos/{id}/content} 取二进制。
 *
 * <p>参数约束（网关侧 alibaba 插件校验）：
 * seconds 取值 -1 或 2~30；size 仅 480P/720P/1080P；ratio 仅 16:9 / 9:16 / 1:1 / 4:3 / 3:4 / adaptive。
 */
@Slf4j
@Component
public class TokengineVideoAdapter implements ModelAdapter {

    public static final String PROVIDER_KEY = "tokengine-video";

    private final ObjectMapper objectMapper = new ObjectMapper();
    private final ApiKeyResolver apiKeyResolver;
    private final AssetStorage assetStorage;

    private final RestClient restClient;
    private final HttpClient downloadClient;

    /** 轮询间隔（秒） */
    private static final int POLL_INTERVAL_SECONDS = 5;
    /** 最大轮询时长（秒），9 分钟；万相排队较久，留足余量 */
    private static final int MAX_POLL_SECONDS = 540;

    private static final Set<String> SUCCESS_STATUS = Set.of("succeeded", "success", "completed", "done", "finished");
    private static final Set<String> FAIL_STATUS = Set.of("failed", "fail", "error", "cancelled", "canceled");

    private static final Set<String> ALLOWED_RATIOS = Set.of("16:9", "9:16", "1:1", "4:3", "3:4", "adaptive");
    private static final Set<String> ALLOWED_RESOLUTIONS = Set.of("480P", "720P", "1080P");

    private static final String[] VIDEO_URL_PATHS = {
            "url", "video_url", "output.url", "output.video_url", "result.url", "result.video_url",
            "data.url", "data.video_url", "content.url", "metadata.url"
    };
    private static final String[] ERROR_PATHS = {
            "error.message", "message", "error", "detail", "data.error.message"
    };

    public TokengineVideoAdapter(ApiKeyResolver apiKeyResolver, AssetStorage assetStorage) {
        this.apiKeyResolver = apiKeyResolver;
        this.assetStorage = assetStorage;

        HttpClient httpClient = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();
        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(httpClient);
        factory.setReadTimeout(Duration.ofSeconds(120));
        this.restClient = RestClient.builder()
                .requestFactory(factory)
                .defaultHeader("Content-Type", "application/json")
                .build();
        this.downloadClient = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();

        log.info("TokengineVideoAdapter initialized (provider={})", PROVIDER_KEY);
    }

    @Override
    public Modality getModality() {
        return Modality.VIDEO;
    }

    @Override
    public String getProviderKey() {
        return PROVIDER_KEY;
    }

    @Override
    public ModelResponse invoke(ModelRequest request) {
        ApiKeyResolver.ResolvedCredential cred = apiKeyResolver.resolve(request, PROVIDER_KEY);
        if (cred.apiKey() == null || cred.apiKey().isBlank()) {
            throw new RuntimeException("万相视频未配置 API Key，请管理员在「系统配置 → 万相视频」中填写");
        }
        String submitUrl = videosUrl(cred.baseUrl(), "");
        String useModel = getStringParam(request, "model", "");
        String prompt = request.getPrompt() != null ? request.getPrompt() : "";

        log.info("Calling Tokengine video model={} promptLen={} keySource={}",
                useModel, prompt.length(), cred.userOwned() ? "USER" : "PLATFORM");

        try {
            Map<String, Object> body = buildBody(request, useModel, prompt);
            String submitResponse = restClient.post()
                    .uri(URI.create(submitUrl))
                    .headers(h -> h.set("Authorization", cred.authHeader()))
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(body)
                    .retrieve()
                    .body(String.class);

            JsonNode submitRoot = objectMapper.readTree(submitResponse);
            String taskId = pickFirst(submitRoot, "id", "task_id", "data.id", "data.task_id");
            if (taskId.isEmpty()) {
                throw new RuntimeException("提交任务未返回任务号: " + snippet(submitResponse));
            }
            log.info("Tokengine video task submitted: taskId={} model={}", taskId, useModel);

            String fileRef = pollAndStore(submitUrl + "/" + taskId, cred.authHeader(), taskId, request);
            return ModelResponse.builder()
                    .content(fileRef)
                    .tokenCount(200)
                    .estimated(true)
                    .providerTaskId(taskId)
                    .build();
        } catch (Exception e) {
            log.error("Tokengine video call failed: {}", e.getMessage(), e);
            String message = "视频生成失败: " + e.getMessage();
            if (cred.userOwned()) {
                message += "\n[提示] 本次调用使用你在「账户中心 → 模型接入」配置的自定义模型 API Key，请检查配置是否有效";
            }
            throw new RuntimeException(message, e);
        }
    }

    /** 组装请求体：仅下发网关认识的字段，避免整个请求被参数校验挡回 */
    private Map<String, Object> buildBody(ModelRequest request, String useModel, String prompt) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("model", useModel);
        body.put("prompt", prompt);

        Integer duration = toInt(getParam(request, "duration"));
        if (duration != null && duration > 0) {
            body.put("seconds", Math.max(2, Math.min(30, duration)));
        }

        String resolution = getStringParam(request, "resolution", null);
        if (resolution != null && !resolution.isBlank()) {
            String mapped = mapResolution(resolution);
            if (mapped != null) {
                body.put("size", mapped);
            }
        }

        String ratio = getStringParam(request, "aspectRatio",
                getStringParam(request, "ratio", null));
        if (ratio != null && ALLOWED_RATIOS.contains(ratio)) {
            body.put("ratio", ratio);
        }

        List<AssetRef> refs = request.getReferences();
        if (refs != null && !refs.isEmpty()) {
            String image = null;
            for (AssetRef ref : refs) {
                if (isVideoRef(ref)) {
                    // 万相 3.0 在本网关只开放文生与首帧图生；参考视频会让上游直接报参数错误
                    throw new RuntimeException("万相视频暂不支持参考视频素材，请改用「首帧生成」或文生视频");
                }
                if (image == null) {
                    image = toImageUrl(ref.getFileRef());
                }
            }
            if (image != null) {
                body.put("image", image);
            }
        }
        return body;
    }

    /** 轮询任务；成功后下载产物，必要时回退到 /content 端点 */
    private String pollAndStore(String queryUrl, String authHeader, String taskId, ModelRequest request) {
        int elapsed = 0;
        while (elapsed < MAX_POLL_SECONDS) {
            try {
                Thread.sleep(POLL_INTERVAL_SECONDS * 1000L);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                throw new RuntimeException("视频生成轮询被中断", e);
            }
            elapsed += POLL_INTERVAL_SECONDS;

            String pollResponse = restClient.get()
                    .uri(URI.create(queryUrl))
                    .headers(h -> h.set("Authorization", authHeader))
                    .retrieve()
                    .body(String.class);

            try {
                JsonNode root = objectMapper.readTree(pollResponse);
                String status = extractString(root, "status");
                if (status.isEmpty()) {
                    status = extractString(root, "data.status");
                }
                status = status.toLowerCase(Locale.ROOT);
                log.info("Tokengine video task {} status: {} (elapsed={}s)", taskId, status, elapsed);

                if (SUCCESS_STATUS.contains(status)) {
                    String videoUrl = pickFirst(root, VIDEO_URL_PATHS);
                    if (!videoUrl.isEmpty()) {
                        log.info("Tokengine video task {} succeeded: {}", taskId, videoUrl);
                        return downloadAndStore(videoUrl, request);
                    }
                    // 完成但没有直链：直接取内容端点（网关会把产物流式返回）
                    return fetchContent(queryUrl + "/content", authHeader, request);
                }
                if (FAIL_STATUS.contains(status)) {
                    String errorMsg = pickFirst(root, ERROR_PATHS);
                    throw new RuntimeException("视频生成失败: " + (errorMsg.isEmpty() ? status : errorMsg));
                }
                // queued / running / processing / NOT_START 继续轮询
            } catch (RuntimeException e) {
                throw e;
            } catch (Exception e) {
                log.warn("Failed to parse Tokengine poll response: {}", e.getMessage());
            }
        }
        throw new RuntimeException("视频生成超时（" + MAX_POLL_SECONDS + "秒）");
    }

    /** 从 /v1/videos/{id}/content 拉取视频二进制并落库 */
    private String fetchContent(String contentUrl, String authHeader, ModelRequest request) {
        try {
            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create(contentUrl))
                    .header("Authorization", authHeader)
                    .timeout(Duration.ofMinutes(3))
                    .GET()
                    .build();
            HttpResponse<byte[]> resp = downloadClient.send(req, HttpResponse.BodyHandlers.ofByteArray());
            String contentType = resp.headers().firstValue("Content-Type").orElse("");
            if (resp.statusCode() != 200) {
                throw new RuntimeException("获取视频内容失败, HTTP " + resp.statusCode() + ": "
                        + snippet(new String(resp.body())));
            }
            if (contentType.contains("json")) {
                throw new RuntimeException("视频任务完成但未返回视频地址: " + snippet(new String(resp.body())));
            }
            String ownerKey = request.getJobId() != null ? String.valueOf(request.getJobId()) : "default";
            return assetStorage.put(new java.io.ByteArrayInputStream(resp.body()), "video/mp4", "generated", ownerKey);
        } catch (RuntimeException e) {
            throw e;
        } catch (Exception e) {
            throw new RuntimeException("获取视频内容失败: " + e.getMessage(), e);
        }
    }

    private String downloadAndStore(String videoUrl, ModelRequest request) {
        try {
            Path tempFile = Files.createTempFile("tokengine-video-", ".mp4");
            HttpRequest downloadReq = HttpRequest.newBuilder()
                    .uri(URI.create(videoUrl))
                    .timeout(Duration.ofMinutes(3))
                    .GET()
                    .build();
            HttpResponse<Path> resp = downloadClient.send(downloadReq, HttpResponse.BodyHandlers.ofFile(tempFile));
            if (resp.statusCode() != 200) {
                Files.deleteIfExists(tempFile);
                throw new RuntimeException("下载视频失败, HTTP " + resp.statusCode());
            }
            try (InputStream is = Files.newInputStream(tempFile)) {
                String ownerKey = request.getJobId() != null ? String.valueOf(request.getJobId()) : "default";
                return assetStorage.put(is, "video/mp4", "generated", ownerKey);
            } finally {
                Files.deleteIfExists(tempFile);
            }
        } catch (Exception e) {
            throw new RuntimeException("下载并存储视频失败: " + e.getMessage(), e);
        }
    }

    /** 拼接网关视频端点：兼容用户把 Base URL 填成根域或已带 /v1 两种写法 */
    private static String videosUrl(String baseUrl, String suffix) {
        String base = baseUrl == null ? "" : baseUrl.trim();
        while (base.endsWith("/")) {
            base = base.substring(0, base.length() - 1);
        }
        if (base.isEmpty()) {
            throw new RuntimeException("万相视频未配置接口地址，请管理员在「系统配置 → 万相视频」中填写");
        }
        if (!base.endsWith("/v1")) {
            base = base + "/v1";
        }
        return base + "/videos" + suffix;
    }

    private static String mapResolution(String resolution) {
        String r = resolution.trim().toUpperCase(Locale.ROOT);
        if ("4K".equals(r)) {
            // 万相只到 1080P，4K 请求按 1080P 下发，避免整单被拒
            return "1080P";
        }
        return ALLOWED_RESOLUTIONS.contains(r) ? r : null;
    }

    private static boolean isVideoRef(AssetRef ref) {
        String type = ref.getContentType();
        if (type != null && type.startsWith("video/")) {
            return true;
        }
        String fileRef = ref.getFileRef();
        if (fileRef == null) {
            return false;
        }
        String lower = fileRef.toLowerCase(Locale.ROOT);
        return lower.endsWith(".mp4") || lower.endsWith(".mov") || lower.endsWith(".webm") || lower.endsWith(".m4v");
    }

    /** 本地 fileRef 转图片地址：http 直链透传，其余转 Base64 Data URI */
    private String toImageUrl(String fileRef) {
        if (fileRef == null || fileRef.startsWith("mock://")) {
            return null;
        }
        if (fileRef.startsWith("http")) {
            return fileRef;
        }
        try (InputStream is = assetStorage.get(fileRef)) {
            byte[] bytes = is.readAllBytes();
            String lower = fileRef.toLowerCase(Locale.ROOT);
            String mime = "image/png";
            if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) {
                mime = "image/jpeg";
            } else if (lower.endsWith(".webp")) {
                mime = "image/webp";
            }
            return "data:" + mime + ";base64," + Base64.getEncoder().encodeToString(bytes);
        } catch (Exception e) {
            log.warn("Failed to convert fileRef to base64: {} - {}", fileRef, e.getMessage());
            return null;
        }
    }

    private static Integer toInt(Object val) {
        if (val == null) {
            return null;
        }
        if (val instanceof Number n) {
            return n.intValue();
        }
        try {
            return Integer.parseInt(val.toString().trim());
        } catch (NumberFormatException e) {
            return null;
        }
    }

    private static String pickFirst(JsonNode root, String... paths) {
        for (String path : paths) {
            String value = extractString(root, path);
            if (!value.isEmpty()) {
                return value;
            }
        }
        return "";
    }

    private static String extractString(JsonNode root, String path) {
        JsonNode node = dig(root, path);
        if (node == null || node.isMissingNode() || node.isNull() || node.isContainerNode()) {
            return "";
        }
        return node.asText("");
    }

    private static JsonNode dig(JsonNode root, String path) {
        JsonNode cur = root;
        for (String seg : path.split("\\.")) {
            if (cur == null || cur.isMissingNode() || cur.isNull()) {
                return null;
            }
            int br = seg.indexOf('[');
            if (br >= 0) {
                String name = seg.substring(0, br);
                if (!name.isEmpty()) {
                    cur = cur.path(name);
                }
                int close = seg.indexOf(']', br);
                if (close > br + 1 && cur != null && cur.isArray()) {
                    try {
                        cur = cur.path(Integer.parseInt(seg.substring(br + 1, close).trim()));
                    } catch (NumberFormatException e) {
                        return null;
                    }
                } else {
                    return null;
                }
            } else {
                cur = cur.path(seg);
            }
        }
        return cur;
    }

    private static String snippet(String s) {
        if (s == null) {
            return "";
        }
        return s.length() > 300 ? s.substring(0, 300) + "..." : s;
    }

    private String getStringParam(ModelRequest request, String key, String defaultValue) {
        if (request.getParams() != null && request.getParams().containsKey(key)) {
            Object val = request.getParams().get(key);
            return val != null ? val.toString() : defaultValue;
        }
        return defaultValue;
    }

    private Object getParam(ModelRequest request, String key) {
        if (request.getParams() != null) {
            return request.getParams().get(key);
        }
        return null;
    }
}
