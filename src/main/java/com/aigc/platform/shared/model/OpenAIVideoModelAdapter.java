package com.aigc.platform.shared.model;

import com.aigc.platform.account.CustomModelUrls;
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
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * 用户自定义模型视频适配器 —— 通用网关协议（openai-video-tasks）
 *
 * 用户在「账户中心 → 模型接入」添加 VIDEO 模型并选择 openai-video-tasks 协议后，
 * 命中该模型的请求走本适配器：POST 提交任务 → 轮询任务 → 下载产物，对上层同步返回。
 * 请求字段从宽，兼容各网关实现。
 */
@Slf4j
@Component
public class OpenAIVideoModelAdapter implements ModelAdapter {

    private final ObjectMapper objectMapper = new ObjectMapper();

    private final ApiKeyResolver apiKeyResolver;
    private final AssetStorage assetStorage;

    private final RestClient restClient;
    private final HttpClient downloadClient;

    /** 兜底模型名（实际请求总会携带 params.model） */
    private final String model = "";

    private static final String PROVIDER_KEY = "openai-video-custom";
    private static final String PROTOCOL = "openai-video-tasks";

    /** 轮询间隔（秒） */
    private static final int POLL_INTERVAL_SECONDS = 5;
    /** 最大轮询时长（秒），9 分钟 */
    private static final int MAX_POLL_SECONDS = 540;

    /** 成功状态（大小写不敏感） */
    private static final Set<String> SUCCESS_STATUS = Set.of("succeeded", "success", "completed", "done", "finished");
    /** 失败状态（大小写不敏感） */
    private static final Set<String> FAIL_STATUS = Set.of("failed", "fail", "error", "cancelled", "canceled");

    /** 视频地址候选路径（宽容解析） */
    private static final String[] VIDEO_URL_PATHS = {
            "video_url", "url", "output.video_url", "output.url", "content.video_url",
            "data.video_url", "data.url", "data.output", "data[0].url",
            "data.video_urls[0]", "result.video_url"
    };
    /** 失败错误信息候选路径 */
    private static final String[] ERROR_PATHS = {
            "error.message", "message", "error", "detail"
    };

    public OpenAIVideoModelAdapter(ApiKeyResolver apiKeyResolver, AssetStorage assetStorage) {
        this.apiKeyResolver = apiKeyResolver;
        this.assetStorage = assetStorage;

        HttpClient httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(10))
                .build();

        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(httpClient);
        factory.setReadTimeout(Duration.ofSeconds(120));

        // 接口地址全部来自用户配置，运行时由 ApiKeyResolver 解析，此处不设 baseUrl
        this.restClient = RestClient.builder()
                .requestFactory(factory)
                .defaultHeader("Content-Type", "application/json")
                .build();

        this.downloadClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(10))
                .build();

        log.info("OpenAIVideoModelAdapter initialized (protocol={})", PROTOCOL);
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
        String scene = request.getScene() != null ? request.getScene() : "default";
        // 运行时解析 Key 与接口地址（用户自有端点优先）
        ApiKeyResolver.ResolvedCredential cred = apiKeyResolver.resolve(request, PROVIDER_KEY);
        String authHeader = cred.authHeader();

        String useModel = getStringParam(request, "model", model);
        String submitUrl = CustomModelUrls.submit(PROTOCOL, cred.baseUrl(), cred.fullUrl(), useModel);

        log.info("Calling OpenAI Video API model={} scene={} promptLen={} keySource={}",
                useModel, scene,
                request.getPrompt() != null ? request.getPrompt().length() : 0,
                cred.userOwned() ? "USER" : "PLATFORM");

        try {
            String prompt = request.getPrompt() != null ? request.getPrompt() : "";
            Map<String, Object> body = buildBody(request, useModel, prompt);

            // 提交任务
            String submitResponse = restClient.post()
                    .uri(URI.create(submitUrl))
                    .headers(h -> h.set("Authorization", authHeader))
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(body)
                    .retrieve()
                    .body(String.class);

            JsonNode submitRoot = objectMapper.readTree(submitResponse);
            String taskId = pickFirst(submitRoot, "task_id", "id", "data.task_id", "data.id", "data");
            if (taskId.isEmpty()) {
                throw new RuntimeException("OpenAI Video 提交任务未返回任务号: " + snippet(submitResponse));
            }
            log.info("OpenAI video task submitted: taskId={} model={}", taskId, useModel);

            // 轮询任务状态
            String queryUrl = submitUrl + "/" + taskId;
            String videoUrl = pollTask(queryUrl, authHeader, taskId);

            // 下载并存储
            String fileRef = downloadAndStore(videoUrl, request);
            log.info("OpenAI video stored as fileRef={}", fileRef);

            return ModelResponse.builder()
                    .content(fileRef)
                    .tokenCount(200)
                    .estimated(true)
                    .providerTaskId(taskId)
                    .build();

        } catch (Exception e) {
            log.error("OpenAI Video API call failed: {}", e.getMessage(), e);
            String message = "视频生成失败: " + e.getMessage();
            if (cred.userOwned()) {
                message += "\n[提示] 本次调用使用你在「账户中心 → 模型接入」配置的自定义模型 API Key，请检查配置是否有效";
            }
            throw new RuntimeException(message, e);
        }
    }

    /**
     * 通用网关请求体（字段从宽）：model / prompt / duration / resolution / aspect_ratio / 参考图
     */
    private Map<String, Object> buildBody(ModelRequest request, String useModel, String prompt) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("model", useModel);
        body.put("prompt", prompt);

        Integer duration = toInt(getParam(request, "duration"));
        if (duration != null) {
            body.put("duration", duration);
        }

        String resolution = getStringParam(request, "resolution", null);
        if (resolution != null && !resolution.isBlank()) {
            body.put("resolution", resolution.toLowerCase(Locale.ROOT));
        }

        String ratio = getStringParam(request, "aspectRatio", getStringParam(request, "ratio", null));
        if (ratio != null && !ratio.isBlank()) {
            body.put("aspect_ratio", ratio);
        }

        // 参考图：第 1 张作首帧；多于一张时其余作 reference_images 数组
        List<AssetRef> refs = request.getReferences();
        if (refs != null && !refs.isEmpty()) {
            String first = toImageUrl(refs.get(0).getFileRef());
            if (first != null) {
                body.put("first_frame_image", first);
            }
            if (refs.size() > 1) {
                List<String> images = new ArrayList<>();
                for (int i = 1; i < refs.size(); i++) {
                    String url = toImageUrl(refs.get(i).getFileRef());
                    if (url != null) {
                        images.add(url);
                    }
                }
                if (!images.isEmpty()) {
                    body.put("reference_images", images);
                }
            }
        }
        return body;
    }

    /**
     * 轮询任务直到完成或超时
     */
    private String pollTask(String queryUrl, String authHeader, String taskId) {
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
                log.info("OpenAI video task {} status: {} (elapsed={}s)", taskId, status, elapsed);

                if (SUCCESS_STATUS.contains(status)) {
                    String videoUrl = pickFirst(root, VIDEO_URL_PATHS);
                    if (videoUrl.isEmpty()) {
                        throw new RuntimeException("视频生成成功但未返回视频地址: " + snippet(pollResponse));
                    }
                    log.info("OpenAI video task {} succeeded: videoUrl={}", taskId, videoUrl);
                    return videoUrl;
                }
                if (FAIL_STATUS.contains(status)) {
                    String errorMsg = pickFirst(root, ERROR_PATHS);
                    throw new RuntimeException("视频生成失败: " + (errorMsg.isEmpty() ? status : errorMsg));
                }
                // queued / running / Processing 等继续轮询
            } catch (RuntimeException e) {
                throw e;
            } catch (Exception e) {
                log.warn("Failed to parse poll response: {}", e.getMessage());
            }
        }
        throw new RuntimeException("视频生成超时（" + MAX_POLL_SECONDS + "秒）");
    }

    /**
     * 下载远程视频并存储到本地
     */
    private String downloadAndStore(String videoUrl, ModelRequest request) {
        try {
            Path tempFile = Files.createTempFile("openai-video-", ".mp4");

            HttpRequest downloadReq = HttpRequest.newBuilder()
                    .uri(URI.create(videoUrl))
                    .timeout(Duration.ofSeconds(120))
                    .GET()
                    .build();

            HttpResponse<Path> downloadResp = downloadClient.send(
                    downloadReq, HttpResponse.BodyHandlers.ofFile(tempFile));

            if (downloadResp.statusCode() != 200) {
                throw new RuntimeException("下载视频失败, HTTP " + downloadResp.statusCode());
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

    /** 本地 fileRef 转图片地址：http 直链透传，其余转 Base64 Data URI */
    private String toImageUrl(String fileRef) {
        if (fileRef == null) {
            return null;
        }
        if (fileRef.startsWith("http")) {
            return fileRef;
        }
        return convertFileRefToBase64DataUri(fileRef);
    }

    /**
     * 将本地 fileRef 转换为 Base64 Data URI
     */
    private String convertFileRefToBase64DataUri(String fileRef) {
        try {
            if (fileRef == null || fileRef.startsWith("mock://")) {
                return null;
            }
            InputStream is = assetStorage.get(fileRef);
            byte[] bytes = is.readAllBytes();
            is.close();
            String base64 = Base64.getEncoder().encodeToString(bytes);
            String mimeType = "image/png";
            String lower = fileRef.toLowerCase(Locale.ROOT);
            if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) {
                mimeType = "image/jpeg";
            } else if (lower.endsWith(".webp")) {
                mimeType = "image/webp";
            }
            return "data:" + mimeType + ";base64," + base64;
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

    /** 按候选路径依次取第一个非空字符串值 */
    private static String pickFirst(JsonNode root, String... paths) {
        for (String path : paths) {
            String value = extractString(root, path);
            if (!value.isEmpty()) {
                return value;
            }
        }
        return "";
    }

    /** 按点分路径（支持 [i] 数组下标）取字符串值，缺失/容器返回空串 */
    private static String extractString(JsonNode root, String path) {
        JsonNode node = dig(root, path);
        if (node == null || node.isMissingNode() || node.isNull() || node.isContainerNode()) {
            return "";
        }
        return node.asText("");
    }

    /** 点分路径下钻，支持形如 data.video_urls[0] 的数组下标 */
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