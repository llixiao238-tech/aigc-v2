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
 * 用户自定义模型视频适配器 —— 腾讯云 TokenHub 协议（tokenhub-tasks）
 *
 * 用户在「账户中心 → 模型接入」添加 VIDEO 模型并选择 tokenhub-tasks 协议后，
 * 命中该模型的请求走本适配器：提交任务 → 轮询任务 → 下载产物，对上层同步返回。
 *
 * 端点与请求体按模型名分为三组（与 CustomModelUrls.tokenhubSubmitPath 同规则）：
 *  - vega 组（模型名含 vega）：WAND，/v1/wand/vega-videos/tasks
 *  - v2/H3 组（模型名含 h3）：MiniMax V2，/v1/wand/minimax-video-v2/generation，content 数组
 *  - v1 组（其余）：MiniMax V1，/v1/wand/minimax-video/generation，扁平参数
 */
@Slf4j
@Component
public class TokenHubVideoModelAdapter implements ModelAdapter {

    private final ObjectMapper objectMapper = new ObjectMapper();

    private final ApiKeyResolver apiKeyResolver;
    private final AssetStorage assetStorage;

    private final RestClient restClient;
    private final HttpClient downloadClient;

    /** 兜底模型名（实际请求总会携带 params.model） */
    private final String model = "";

    private static final String PROVIDER_KEY = "tokenhub-custom";
    private static final String PROTOCOL = "tokenhub-tasks";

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
            "content.video_url", "video_url", "data.video_url", "data.video_urls[0]",
            "output.video_url", "output", "data.url", "data[0].url", "url"
    };
    /** 失败错误信息候选路径 */
    private static final String[] ERROR_PATHS = {
            "error.message", "base_resp.status_msg", "message", "error"
    };

    public TokenHubVideoModelAdapter(ApiKeyResolver apiKeyResolver, AssetStorage assetStorage) {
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

        log.info("TokenHubVideoModelAdapter initialized (protocol={})", PROTOCOL);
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
        boolean vega = containsIgnoreCase(useModel, "vega");
        boolean v2 = !vega && containsIgnoreCase(useModel, "h3");

        String submitUrl = CustomModelUrls.submit(PROTOCOL, cred.baseUrl(), cred.fullUrl(), useModel);

        log.info("Calling TokenHub Video API model={} group={} scene={} promptLen={} keySource={}",
                useModel, vega ? "vega" : (v2 ? "v2" : "v1"), scene,
                request.getPrompt() != null ? request.getPrompt().length() : 0,
                cred.userOwned() ? "USER" : "PLATFORM");

        try {
            String prompt = request.getPrompt() != null ? request.getPrompt() : "";
            List<AssetRef> refs = request.getReferences();

            Map<String, Object> body = (vega || v2)
                    ? buildContentBody(request, useModel, prompt, refs, vega)
                    : buildFlatBody(request, useModel, prompt, refs);

            // 提交任务
            String submitResponse = restClient.post()
                    .uri(URI.create(submitUrl))
                    .headers(h -> h.set("Authorization", authHeader))
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(body)
                    .retrieve()
                    .body(String.class);

            JsonNode submitRoot = objectMapper.readTree(submitResponse);
            String taskId = pickFirst(submitRoot, "task_id", "id", "data.task_id", "data.id");
            if (taskId.isEmpty()) {
                throw new RuntimeException("TokenHub 提交任务未返回任务号: " + snippet(submitResponse));
            }
            log.info("TokenHub video task submitted: taskId={} model={}", taskId, useModel);

            // 轮询任务状态
            String queryUrl = CustomModelUrls.query(PROTOCOL, cred.baseUrl(), cred.fullUrl(), useModel, taskId);
            String videoUrl = pollTask(queryUrl, authHeader, taskId);

            // 下载并存储
            String fileRef = downloadAndStore(videoUrl, request);
            log.info("TokenHub video stored as fileRef={}", fileRef);

            return ModelResponse.builder()
                    .content(fileRef)
                    .tokenCount(200)
                    .estimated(true)
                    .providerTaskId(taskId)
                    .build();

        } catch (Exception e) {
            log.error("TokenHub Video API call failed: {}", e.getMessage(), e);
            String message = "视频生成失败: " + e.getMessage();
            if (cred.userOwned()) {
                message += "\n[提示] 本次调用使用你在「账户中心 → 模型接入」配置的自定义模型 API Key，请检查配置是否有效";
            }
            throw new RuntimeException(message, e);
        }
    }

    /**
     * v1 组请求体（扁平参数）：model / prompt / 可选 duration、resolution、首尾帧图片
     */
    private Map<String, Object> buildFlatBody(ModelRequest request, String useModel, String prompt, List<AssetRef> refs) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("model", useModel);
        body.put("prompt", prompt);
        body.put("aigc_watermark", false);

        Integer duration = toInt(getParam(request, "duration"));
        if (duration != null) {
            body.put("duration", duration);
        }

        String resolution = getStringParam(request, "resolution", null);
        if (resolution != null && !resolution.isBlank()) {
            body.put("resolution", mapV1Resolution(resolution));
        }

        // v1 无 ratio 参数；首帧 = 第 1 张参考图，尾帧 = 第 2 张参考图
        if (refs != null && !refs.isEmpty()) {
            String first = toImageUrl(refs.get(0).getFileRef());
            if (first != null) {
                body.put("first_frame_image", first);
            }
            if (refs.size() > 1) {
                String last = toImageUrl(refs.get(1).getFileRef());
                if (last != null) {
                    body.put("last_frame_image", last);
                }
            }
        }
        return body;
    }

    /**
     * v2/H3 组与 vega 组请求体：content 数组 + resolution/duration + ratio（仅文生）
     */
    private Map<String, Object> buildContentBody(ModelRequest request, String useModel, String prompt,
                                                 List<AssetRef> refs, boolean vega) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("model", useModel);

        String mode = getStringParam(request, "mode", "reference");
        List<Map<String, Object>> content = new ArrayList<>();
        content.add(Map.of("type", "text", "text", prompt));

        boolean hasRefs = refs != null && !refs.isEmpty();
        if (hasRefs) {
            switch (mode) {
                case "first-frame" -> addImage(content, refs.get(0), "first_frame");
                case "first-last-frame" -> {
                    addImage(content, refs.get(0), "first_frame");
                    if (refs.size() > 1) {
                        addImage(content, refs.get(1), "last_frame");
                    }
                }
                default -> {
                    for (AssetRef ref : refs) {
                        addImage(content, ref, "reference_image");
                    }
                }
            }
        }
        body.put("content", content);

        String resolution = getStringParam(request, "resolution", null);
        body.put("resolution", vega ? mapVegaResolution(resolution) : mapV2Resolution(resolution));

        Integer duration = toInt(getParam(request, "duration"));
        body.put("duration", duration != null ? duration : 6);
        body.put("aigc_watermark", false);

        // ratio 仅在文生（无参考图）时传，有参考图由服务端自适应
        if (!hasRefs) {
            String ratio = getStringParam(request, "aspectRatio", getStringParam(request, "ratio", "16:9"));
            body.put("ratio", ratio);
        }
        return body;
    }

    /** 追加一张图片到 content 数组（本地 fileRef 转 data URI，http 直链透传） */
    private void addImage(List<Map<String, Object>> content, AssetRef ref, String role) {
        String url = toImageUrl(ref.getFileRef());
        if (url == null) {
            return;
        }
        content.add(Map.of(
                "type", "image_url",
                "image_url", Map.of("url", url),
                "role", role));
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
                log.info("TokenHub video task {} status: {} (elapsed={}s)", taskId, status, elapsed);

                if (SUCCESS_STATUS.contains(status)) {
                    String videoUrl = pickFirst(root, VIDEO_URL_PATHS);
                    if (videoUrl.isEmpty()) {
                        throw new RuntimeException("视频生成成功但未返回视频地址: " + snippet(pollResponse));
                    }
                    log.info("TokenHub video task {} succeeded: videoUrl={}", taskId, videoUrl);
                    return videoUrl;
                }
                if (FAIL_STATUS.contains(status)) {
                    String errorMsg = pickFirst(root, ERROR_PATHS);
                    throw new RuntimeException("视频生成失败: " + (errorMsg.isEmpty() ? status : errorMsg));
                }
                // queued / running / Preparing / Queueing / Processing 等继续轮询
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
            Path tempFile = Files.createTempFile("tokenhub-video-", ".mp4");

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

    // ---------- v1 分辨率映射：480P/720P→768P，1080P→1080P，4K→1080P ----------
    private static String mapV1Resolution(String res) {
        String r = res == null ? "" : res.trim().toUpperCase(Locale.ROOT);
        return switch (r) {
            case "1080P", "4K" -> "1080P";
            default -> "768P";
        };
    }

    // ---------- v2/H3 分辨率映射：480P/720P→768P，1080P/4K→2K，缺失默认 768P ----------
    private static String mapV2Resolution(String res) {
        String r = res == null ? "" : res.trim().toUpperCase(Locale.ROOT);
        return switch (r) {
            case "1080P", "4K" -> "2K";
            default -> "768P";
        };
    }

    // ---------- vega 分辨率映射：480P/720P→768P，1080P/2K/4K 原样 ----------
    private static String mapVegaResolution(String res) {
        String r = res == null ? "" : res.trim().toUpperCase(Locale.ROOT);
        return switch (r) {
            case "1080P", "2K", "4K" -> r;
            default -> "768P";
        };
    }

    private static boolean containsIgnoreCase(String text, String token) {
        return text != null && text.toLowerCase(Locale.ROOT).contains(token);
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