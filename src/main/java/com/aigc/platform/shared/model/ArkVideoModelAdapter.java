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
import java.util.ArrayList;
import java.util.Base64;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;

/**
 * Volcengine Ark 视频模型适配器
 * 异步模式：POST /contents/generations/tasks 提交任务 → 轮询 GET /contents/generations/tasks/{id}
 * 对上层同步返回，符合 ModelAdapter 接口设计
 */
@Slf4j
@Component
public class ArkVideoModelAdapter implements ModelAdapter {

    private final ObjectMapper objectMapper = new ObjectMapper();

    private final ApiKeyResolver apiKeyResolver;
    private final String baseUrl;
    private final String model;
    private final String providerKey;

    private final RestClient restClient;
    private final AssetStorage assetStorage;
    private final HttpClient downloadClient;

    // #region debug-point ABC:adapter-timing
    private static final String DBG_URL = "http://127.0.0.1:7777/event";
    private static final String DBG_SESSION = "video-gen-slow";
    private static void dbg(String hid, String msg, String data) {
        try {
            String body = "{\"sessionId\":\"" + DBG_SESSION + "\",\"runId\":\"pre\",\"hypothesisId\":\"" + hid
                    + "\",\"location\":\"ArkVideoModelAdapter\",\"msg\":\"[DEBUG] " + msg.replace("\"","'") + "\""
                    + (data != null ? ",\"data\":" + data : "") + "}";
            HttpClient.newHttpClient().send(
                HttpRequest.newBuilder().uri(URI.create(DBG_URL))
                    .header("Content-Type","application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(body)).build(),
                HttpResponse.BodyHandlers.discarding());
        } catch (Exception ignored) {}
    }
    // #endregion

    /** 轮询间隔（秒） */
    private static final int POLL_INTERVAL_SECONDS = 5;
    /** 最大轮询时长（秒），默认 5 分钟 */
    private static final int MAX_POLL_SECONDS = 300;

    public ArkVideoModelAdapter(
            @Value("${app.model.video.base-url:https://ark.cn-beijing.volces.com/api/v3}") String baseUrl,
            @Value("${app.model.video.model:doubao-seedance-2-0-260128}") String model,
            @Value("${app.model.video.provider-key:volcengine}") String providerKey,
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

        log.info("ArkVideoModelAdapter initialized: baseUrl={}, model={}", baseUrl, model);
    }

    @Override
    public Modality getModality() {
        return Modality.VIDEO;
    }

    @Override
    public String getProviderKey() {
        return providerKey;
    }

    @Override
    public ModelResponse invoke(ModelRequest request) {
        long invokeStart = System.currentTimeMillis();
        String scene = request.getScene() != null ? request.getScene() : "default";
        // 运行时解析 Key 与接口地址：勾选的模型走用户自有配置，未勾选用平台默认
        ApiKeyResolver.ResolvedCredential cred = apiKeyResolver.resolve(request, providerKey);
        String authHeader = cred.authHeader();
        log.info("Calling Ark Video API model={} scene={} promptLen={} keySource={}", model, scene,
                request.getPrompt() != null ? request.getPrompt().length() : 0,
                cred.userOwned() ? "USER" : "PLATFORM");
        // #region debug-point ABC:adapter-timing
        dbg("A", "invoke start: scene=" + scene + " promptLen=" + (request.getPrompt() != null ? request.getPrompt().length() : 0),
            "{\"ts\":" + invokeStart + "}");
        // #endregion

        try {
            // 1. 获取模式（first-frame / first-last-frame / reference / ai-edit）
            String mode = getStringParam(request, "mode", "reference");

            // 2. 构建 content 数组
            List<Map<String, Object>> contentList = new ArrayList<>();

            // 文本提示词
            Map<String, Object> textContent = new HashMap<>();
            textContent.put("type", "text");
            textContent.put("text", request.getPrompt() != null ? request.getPrompt() : "");
            contentList.add(textContent);

            // 根据模式处理参考素材（每张参考图前插入 @图N 文本项，实现图文交错绑定）
            List<String> referenceLabels = getStringListParam(request, "referenceLabels");
            if (request.getReferences() != null && !request.getReferences().isEmpty()) {
                switch (mode) {
                    case "first-frame" -> {
                        // 首帧模式：第1张图作为 first_frame
                        AssetRef ref = request.getReferences().get(0);
                        String b64 = convertFileRefToBase64DataUri(ref.getFileRef());
                        if (b64 != null) {
                            addReferenceLabel(contentList, referenceLabels, 0);
                            contentList.add(Map.of(
                                "type", "image_url",
                                "role", "first_frame",
                                "image_url", Map.of("url", b64)
                            ));
                        }
                    }
                    case "first-last-frame" -> {
                        // 首尾帧模式：第1张=首帧，第2张=尾帧
                        AssetRef firstRef = request.getReferences().get(0);
                        String b64first = convertFileRefToBase64DataUri(firstRef.getFileRef());
                        if (b64first != null) {
                            addReferenceLabel(contentList, referenceLabels, 0);
                            contentList.add(Map.of(
                                "type", "image_url",
                                "role", "first_frame",
                                "image_url", Map.of("url", b64first)
                            ));
                        }
                        if (request.getReferences().size() > 1) {
                            AssetRef lastRef = request.getReferences().get(1);
                            String b64last = convertFileRefToBase64DataUri(lastRef.getFileRef());
                            if (b64last != null) {
                                addReferenceLabel(contentList, referenceLabels, 1);
                                contentList.add(Map.of(
                                    "type", "image_url",
                                    "role", "last_frame",
                                    "image_url", Map.of("url", b64last)
                                ));
                            }
                        }
                    }
                    default -> {
                        // reference / 多模态参考模式：所有图作为 reference_image
                        for (int i = 0; i < request.getReferences().size(); i++) {
                            AssetRef ref = request.getReferences().get(i);
                            String b64 = convertFileRefToBase64DataUri(ref.getFileRef());
                            if (b64 != null) {
                                addReferenceLabel(contentList, referenceLabels, i);
                                contentList.add(Map.of(
                                    "type", "image_url",
                                    "role", "reference_image",
                                    "image_url", Map.of("url", b64)
                                ));
                            }
                        }
                    }
                }
            }

            long afterContentBuild = System.currentTimeMillis();
            // #region debug-point B:base64-encoding
            int refCount = request.getReferences() != null ? request.getReferences().size() : 0;
            dbg("B", "Content built: refCount=" + refCount + " buildTook=" + (afterContentBuild - invokeStart) + "ms",
                "{\"refCount\":" + refCount + ",\"contentBuildMs\":" + (afterContentBuild - invokeStart) + "}");
            // #endregion

            // 3. model：请求显式指定优先，其次用管理员配置的默认模型，最后用 yml 出厂值
            Map<String, Object> requestBody = new HashMap<>();
            String useModel = getStringParam(request, "model",
                    cred.modelId() != null ? cred.modelId() : model);

            // #region debug-point A:model-used
            dbg("A", "Model resolved: useModel=" + useModel + " (default=" + model + ")", 
                "{\"useModel\":\"" + useModel + "\",\"defaultModel\":\"" + model + "\"}");
            // #endregion
            requestBody.put("model", useModel);
            requestBody.put("content", contentList);
            requestBody.put("watermark", false);
            boolean audioOn = !Boolean.FALSE.equals(getParam(request, "audioOn"));
            requestBody.put("generate_audio", audioOn);

            // 从 params 读取宽高比
            String ratio = getStringParam(request, "aspectRatio",
                           getStringParam(request, "ratio", "16:9"));
            requestBody.put("ratio", ratio);

            // 时长
            Object duration = getParam(request, "duration");
            if (duration != null) {
                requestBody.put("duration", duration);
            }

            // 采样种子（Seedance 支持）：同提示词 + 同参 + 同种子可复现
            Object seed = getParam(request, "seed");
            if (seed != null) {
                requestBody.put("seed", seed);
            }

            // 分辨率（方舟 Seedance 规范仅认 480p/720p/1080p，将平台默认 768P 归一为 720p）
            String resolution = getStringParam(request, "resolution", "720p");
            String normRes = resolution.trim().toLowerCase(java.util.Locale.ROOT);
            String apiResolution = switch (normRes) {
                case "480", "480p" -> "480p";
                case "1080", "1080p" -> "1080p";
                case "720", "720p", "768", "768p", "" -> "720p";
                default -> normRes;
            };
            requestBody.put("resolution", apiResolution);

            // 首尾帧模式额外返回尾帧图片
            if ("first-last-frame".equals(mode)) {
                requestBody.put("return_last_frame", true);
            }

            // 3. 提交任务（用户自定义模型按协议模板拼接地址；平台默认走方舟标准路径）
            long beforeSubmit = System.currentTimeMillis();
            String submitUrl = resolveSubmitUrl(cred, useModel);
            String submitResponse = restClient.post()
                    .uri(URI.create(submitUrl))
                    .headers(h -> h.set("Authorization", authHeader))
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(requestBody)
                    .retrieve()
                    .body(String.class);

            long afterSubmit = System.currentTimeMillis();
            JsonNode submitRoot = objectMapper.readTree(submitResponse);
            String taskId = submitRoot.path("id").asText("");
            if (taskId.isEmpty()) {
                throw new RuntimeException("Ark Video API 提交任务未返回 id: " + submitResponse);
            }
            // #region debug-point A:submit-time
            dbg("A", "Task submitted: taskId=" + taskId + " submitTook=" + (afterSubmit - beforeSubmit) + "ms",
                "{\"taskId\":\"" + taskId + "\",\"submitMs\":" + (afterSubmit - beforeSubmit) + "}");
            // #endregion
            log.info("Ark Video task submitted: taskId={}", taskId);

            // 4. 轮询任务状态
            String videoUrl = pollTaskUntilDone(taskId, invokeStart, authHeader, cred, useModel);

            long afterPoll = System.currentTimeMillis();
            // #region debug-point A:poll-duration
            dbg("A", "Poll done: taskId=" + taskId + " pollTook=" + (afterPoll - afterSubmit) + "ms totalSinceSubmit=" + (afterPoll - beforeSubmit) + "ms",
                "{\"pollMs\":" + (afterPoll - afterSubmit) + ",\"totalSinceSubmitMs\":" + (afterPoll - beforeSubmit) + "}");
            // #endregion

            // 5. 下载视频到本地存储
            long beforeDownload = System.currentTimeMillis();
            String fileRef = downloadAndStore(videoUrl, "video/mp4", request);

            long afterDownload = System.currentTimeMillis();
            // #region debug-point C:download-store
            dbg("C", "Download+Store done: downloadTook=" + (afterDownload - beforeDownload) + "ms totalInvokeMs=" + (afterDownload - invokeStart) + "ms",
                "{\"downloadMs\":" + (afterDownload - beforeDownload) + ",\"totalInvokeMs\":" + (afterDownload - invokeStart) + "}");
            // #endregion

            // 6. Token 估算
            int tokenCount = 200;
            boolean estimated = true;

            log.info("Ark Video stored as fileRef={}", fileRef);
            return ModelResponse.builder()
                    .content(fileRef)
                    .tokenCount(tokenCount)
                    .estimated(estimated)
                    .providerTaskId(taskId)
                    .build();

        } catch (Exception e) {
            log.error("Ark Video API call failed: {}", e.getMessage(), e);
            String message = "视频生成失败: " + e.getMessage();
            if (cred.userOwned()) {
                message += "\n[提示] 本次调用使用你在「账户中心 → 模型接入」配置的 API Key，请检查配置是否有效，或清除后恢复使用平台默认";
            }
            throw new RuntimeException(message, e);
        }
    }

    /**
     * 提交地址：用户自定义模型按协议模板拼接；平台默认走方舟标准路径
     */
    private String resolveSubmitUrl(ApiKeyResolver.ResolvedCredential cred, String useModel) {
        if (cred.userOwned() && cred.protocol() != null) {
            return CustomModelUrls.submit(cred.protocol(), cred.baseUrl(), cred.fullUrl(), useModel);
        }
        return cred.base() + "/contents/generations/tasks";
    }

    /**
     * 查询地址：与提交地址同源推导（任务式协议统一模板）
     */
    private String resolveQueryUrl(ApiKeyResolver.ResolvedCredential cred, String useModel, String taskId) {
        if (cred.userOwned() && cred.protocol() != null) {
            return CustomModelUrls.query(cred.protocol(), cred.baseUrl(), cred.fullUrl(), useModel, taskId);
        }
        return cred.base() + "/contents/generations/tasks/" + taskId;
    }

    /**
     * 轮询任务直到完成或超时
     */
    private String pollTaskUntilDone(String taskId, long invokeStart, String authHeader,
                                     ApiKeyResolver.ResolvedCredential cred, String useModel) {
        int elapsed = 0;
        int pollCount = 0;
        while (elapsed < MAX_POLL_SECONDS) {
            try {
                Thread.sleep(POLL_INTERVAL_SECONDS * 1000L);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                throw new RuntimeException("视频生成轮询被中断", e);
            }
            elapsed += POLL_INTERVAL_SECONDS;
            pollCount++;

            String pollResponse = restClient.get()
                    .uri(URI.create(resolveQueryUrl(cred, useModel, taskId)))
                    .headers(h -> h.set("Authorization", authHeader))
                    .retrieve()
                    .body(String.class);

            try {
                JsonNode root = objectMapper.readTree(pollResponse);
                String status = root.path("status").asText("unknown");
                log.info("Ark Video task {} status: {} (elapsed={}s)", taskId, status, elapsed);

                // #region debug-point A:poll-cycle
                dbg("A", "Poll #" + pollCount + ": taskId=" + taskId + " status=" + status + " elapsed=" + elapsed + "s totalSinceInvoke=" + (System.currentTimeMillis() - invokeStart) + "ms",
                    "{\"pollNum\":" + pollCount + ",\"status\":\"" + status + "\",\"elapsedS\":" + elapsed + ",\"totalSinceInvokeMs\":" + (System.currentTimeMillis() - invokeStart) + "}");
                // #endregion

                switch (status) {
                    case "succeeded" -> {
                        String videoUrl = root.path("content").path("video_url").asText("");
                        if (videoUrl.isEmpty()) {
                            throw new RuntimeException("视频生成成功但未返回 video_url: " + pollResponse);
                        }
                        // #region debug-point A:poll-cycle
                        dbg("A", "Poll SUCCEEDED after " + pollCount + " polls, " + elapsed + "s",
                            "{\"pollCount\":" + pollCount + ",\"totalPollS\":" + elapsed + "}");
                        // #endregion
                        return videoUrl;
                    }
                    case "failed" -> {
                        String errorMsg = root.path("error").path("message").asText("未知错误");
                        throw new RuntimeException("视频生成失败: " + errorMsg);
                    }
                    case "cancelled" -> throw new RuntimeException("视频生成任务被取消");
                    // queued / running 继续轮询
                    default -> log.debug("Task {} still {} (elapsed={}s)", taskId, status, elapsed);
                }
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
    private String downloadAndStore(String videoUrl, String contentType, ModelRequest request) {
        try {
            Path tempFile = Files.createTempFile("ark-video-", ".mp4");
            java.net.http.HttpRequest downloadReq = java.net.http.HttpRequest.newBuilder()
                    .uri(URI.create(videoUrl))
                    .timeout(Duration.ofSeconds(120))
                    .GET()
                    .build();

            java.net.http.HttpResponse<Path> downloadResp = downloadClient.send(
                    downloadReq, java.net.http.HttpResponse.BodyHandlers.ofFile(tempFile));

            if (downloadResp.statusCode() != 200) {
                throw new RuntimeException("下载视频失败, HTTP " + downloadResp.statusCode());
            }

            try (InputStream is = Files.newInputStream(tempFile)) {
                String scope = "generated";
                String ownerKey = request.getJobId() != null ? String.valueOf(request.getJobId()) : "default";
                return assetStorage.put(is, contentType, scope, ownerKey);
            } finally {
                Files.deleteIfExists(tempFile);
            }
        } catch (Exception e) {
            throw new RuntimeException("下载并存储视频失败: " + e.getMessage(), e);
        }
    }

    /**
     * 将本地 fileRef 转换为 Base64 Data URI（用于图生视频）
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
            String mimeType = "image/png";
            String lower = fileRef.toLowerCase();
            if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) mimeType = "image/jpeg";
            else if (lower.endsWith(".webp")) mimeType = "image/webp";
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

    private List<String> getStringListParam(ModelRequest request, String key) {
        Object val = getParam(request, key);
        if (val instanceof List<?> list) {
            List<String> out = new ArrayList<>(list.size());
            for (Object o : list) out.add(o == null ? "" : o.toString());
            return out;
        }
        return List.of();
    }

    /** 在第 index 张参考图前插入对应标记文本（如 @图1），无标记则跳过 */
    private void addReferenceLabel(List<Map<String, Object>> contentList, List<String> labels, int index) {
        if (index >= labels.size()) return;
        String label = labels.get(index);
        if (label == null || label.isBlank()) return;
        Map<String, Object> labelContent = new HashMap<>();
        labelContent.put("type", "text");
        labelContent.put("text", label);
        contentList.add(labelContent);
    }

    private Object getParam(ModelRequest request, String key) {
        if (request.getParams() != null) {
            return request.getParams().get(key);
        }
        return null;
    }
}
