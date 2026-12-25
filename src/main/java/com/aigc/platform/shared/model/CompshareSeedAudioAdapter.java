package com.aigc.platform.shared.model;

import com.aigc.platform.shared.storage.AssetStorage;
import com.aigc.platform.shared.token.TokenPricing;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * 音频适配器 —— 优云智算 Seed Audio 1.5（providerKey = compshare-audio）
 *
 * <p>协议（优云 /audio/v1 异步任务接口，与图像 / 视频同一个积分账户）：
 * <pre>
 *   POST {base}/audio/v1/speech/jobs        提交任务，必带 Idempotency-Key，返回 task_id
 *   GET  {base}/audio/v1/speech/jobs/{id}   轮询，成功后 task.outputs[] 给音频地址
 * </pre>
 *
 * <p>计费：提交时供应商按输入预占积分，任务终态返回 {@code point_cost}（实际消费），
 * 本适配器把它乘换算系数作为 tokenCount 返回，TokenRecorder 据此多退少补；
 * 取不到 point_cost 时才回落到 {@link TokenPricing#quoteAudio(String)} 的估算价。
 */
@Slf4j
@Component
public class CompshareSeedAudioAdapter implements ModelAdapter {

    private final ObjectMapper objectMapper = new ObjectMapper();

    private final ApiKeyResolver apiKeyResolver;
    private final AssetStorage assetStorage;
    private final TokenPricing tokenPricing;

    private final HttpClient httpClient;
    private final HttpClient downloadClient;

    private static final String PROVIDER_KEY = "compshare-audio";
    private static final String DEFAULT_MODEL = "doubao-seed-audio-1-5-261128";
    private static final String SUBMIT_PATH = "/audio/v1/speech/jobs";

    /** 轮询间隔（秒） */
    private static final int POLL_INTERVAL_SECONDS = 3;
    /** 最大轮询时长（秒）：单条台词通常 10 秒内出音频，给足 5 分钟 */
    private static final int MAX_POLL_SECONDS = 300;

    private static final Set<String> SUCCESS_STATUS = Set.of("succeeded", "success", "completed", "done", "finished");
    private static final Set<String> FAIL_STATUS = Set.of("failed", "fail", "error", "cancelled", "canceled", "blocked");

    public CompshareSeedAudioAdapter(ApiKeyResolver apiKeyResolver,
                                     AssetStorage assetStorage,
                                     TokenPricing tokenPricing) {
        this.apiKeyResolver = apiKeyResolver;
        this.assetStorage = assetStorage;
        this.tokenPricing = tokenPricing;

        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(10))
                .build();
        this.downloadClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(10))
                .build();

        log.info("CompshareSeedAudioAdapter initialized (providerKey={})", PROVIDER_KEY);
    }

    @Override
    public Modality getModality() {
        return Modality.AUDIO;
    }

    @Override
    public String getProviderKey() {
        return PROVIDER_KEY;
    }

    @Override
    public ModelResponse invoke(ModelRequest request) {
        String scene = request.getScene() != null ? request.getScene() : "default";
        ApiKeyResolver.ResolvedCredential cred = apiKeyResolver.resolve(request, PROVIDER_KEY);
        String auth = cred.authHeader();

        String model = getStringParam(request, "model", DEFAULT_MODEL);
        String prompt = request.getPrompt() != null ? request.getPrompt().trim() : "";
        if (prompt.isEmpty()) {
            throw new IllegalArgumentException("配音文本为空，Seed Audio 不接受空文本");
        }

        log.info("Calling Compshare Seed Audio scene={} model={} textLen={} refs={} keySource={}",
                scene, model, prompt.length(),
                request.getReferences() == null ? 0 : request.getReferences().size(),
                cred.userOwned() ? "USER" : "PLATFORM");
        if (request.getReferences() != null && !request.getReferences().isEmpty()) {
            log.warn("Compshare Seed Audio /audio/v1/speech/jobs 暂未开放参考音频字段，已忽略 {} 条 refAudio（使用默认音色）",
                    request.getReferences().size());
        }

        try {
            Map<String, Object> body = new LinkedHashMap<>();
            body.put("model", model);
            body.put("content", List.of(Map.of("type", "text", "text", prompt)));
            body.put("output_format", "mp3");
            body.put("audio_config", Map.of("sample_rate", 44100));
            body.put("watermark", false);

            String submitUrl = cred.base() + SUBMIT_PATH;
            HttpResponse<String> submitResp = sendJson("POST", submitUrl, auth, body,
                    Map.of("Idempotency-Key", "aigc-voice-" + UUID.randomUUID()));
            String submitBody = submitResp.body() == null ? "" : submitResp.body();
            if (submitResp.statusCode() >= 400) {
                throw new RuntimeException("提交配音任务被拒绝（HTTP " + submitResp.statusCode() + "）："
                        + readableError(submitBody));
            }

            JsonNode submitRoot = objectMapper.readTree(submitBody);
            String taskId = text(submitRoot, "task_id");
            if (taskId.isBlank()) {
                taskId = text(submitRoot, "task.task_id");
            }
            if (taskId.isBlank()) {
                throw new RuntimeException("提交配音任务未返回任务号: " + snippet(submitBody));
            }
            log.info("Seed Audio task submitted: taskId={} reservedPoints={}", taskId,
                    text(submitRoot, "reserved_points"));

            JsonNode task = pollTask(cred.base() + SUBMIT_PATH + "/" + taskId, auth, taskId);
            String audioUrl = pickAudioUrl(task);
            if (audioUrl.isBlank()) {
                throw new RuntimeException("配音任务成功但未返回音频地址: " + snippet(task.toString()));
            }

            String fileRef = downloadAndStore(audioUrl, request);
            log.info("Seed Audio stored as fileRef={}", fileRef);

            int providerPoints = intOf(task, "point_cost");
            if (providerPoints <= 0) {
                providerPoints = intOf(submitRoot, "point_cost");
            }
            TokenPricing.Quote quote = tokenPricing.quoteAudio(prompt);
            int tokens = providerPoints > 0
                    ? providerPoints * tokenPricing.rateCard().tokensPerProviderPoint()
                    : quote.tokens();

            return ModelResponse.builder()
                    .content(fileRef)
                    .tokenCount(tokens)
                    .estimated(providerPoints <= 0)
                    .providerTaskId(taskId)
                    .build();

        } catch (Exception e) {
            log.error("Compshare Seed Audio call failed: {}", e.getMessage(), e);
            String message = "配音生成失败: " + e.getMessage();
            if (cred.userOwned()) {
                message += "\n[提示] 本次调用使用你在「账户中心 → 模型接入」配置的自定义模型 API Key，请检查配置是否有效";
            }
            throw new RuntimeException(message, e);
        }
    }

    /* ============================ 轮询 ============================ */

    private JsonNode pollTask(String queryUrl, String auth, String taskId) {
        int elapsed = 0;
        while (elapsed < MAX_POLL_SECONDS) {
            try {
                Thread.sleep(POLL_INTERVAL_SECONDS * 1000L);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                throw new RuntimeException("配音任务轮询被中断", e);
            }
            elapsed += POLL_INTERVAL_SECONDS;

            HttpResponse<String> resp;
            try {
                resp = sendJson("GET", queryUrl, auth, null, Map.of());
            } catch (Exception e) {
                log.warn("Seed Audio 查询请求异常（继续轮询）: {}", e.getMessage());
                continue;
            }
            if (resp.statusCode() >= 400) {
                log.warn("Seed Audio 查询返回 HTTP {}（继续轮询）: {}", resp.statusCode(), snippet(resp.body()));
                continue;
            }

            try {
                JsonNode root = objectMapper.readTree(resp.body() == null ? "" : resp.body());
                JsonNode task = root.has("task") && root.get("task").isObject() ? root.get("task") : root;
                String status = text(task, "status").toLowerCase(Locale.ROOT);

                if (SUCCESS_STATUS.contains(status)) {
                    return task;
                }
                if (FAIL_STATUS.contains(status)) {
                    String reason = text(task, "error.message");
                    if (reason.isBlank()) reason = text(task, "error.code");
                    throw new RuntimeException("配音任务未通过（" + status + "）"
                            + (reason.isBlank() ? "" : "：" + reason));
                }
            } catch (RuntimeException e) {
                throw e;
            } catch (Exception e) {
                log.warn("Seed Audio 轮询响应解析失败（继续轮询）: {}", e.getMessage());
            }
        }
        throw new RuntimeException("配音生成超时（已等待 " + MAX_POLL_SECONDS + " 秒，taskId=" + taskId + "）");
    }

    /** 从 outputs[] 里挑人声轨；没有 speaker 就取第一条音频 */
    private String pickAudioUrl(JsonNode task) {
        JsonNode outputs = task.get("outputs");
        List<String> candidates = new ArrayList<>();
        if (outputs != null && outputs.isArray()) {
            for (JsonNode item : outputs) {
                if (!"audio".equalsIgnoreCase(text(item, "kind"))) {
                    continue;
                }
                String url = text(item, "url");
                if (url.isBlank()) {
                    continue;
                }
                if ("speaker".equalsIgnoreCase(text(item, "type"))) {
                    return url;
                }
                candidates.add(url);
            }
        }
        if (!candidates.isEmpty()) {
            return candidates.get(0);
        }
        return text(task, "output_url");
    }

    /* ============================ 下载入库 ============================ */

    private String downloadAndStore(String audioUrl, ModelRequest request) {
        try {
            Path tempFile = Files.createTempFile("seed-audio-", ".mp3");
            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create(audioUrl))
                    .timeout(Duration.ofSeconds(120))
                    .GET()
                    .build();
            HttpResponse<Path> resp = downloadClient.send(req, HttpResponse.BodyHandlers.ofFile(tempFile));
            if (resp.statusCode() != 200) {
                Files.deleteIfExists(tempFile);
                throw new RuntimeException("下载配音音频失败, HTTP " + resp.statusCode());
            }
            try (InputStream is = Files.newInputStream(tempFile)) {
                Object pidParam = request.getParams() != null ? request.getParams().get("projectId") : null;
                String ownerKey = pidParam != null && !String.valueOf(pidParam).isBlank()
                        ? String.valueOf(pidParam).trim()
                        : (request.getJobId() != null ? String.valueOf(request.getJobId()) : "default");
                return assetStorage.put(is, "audio/mpeg", "voice", ownerKey);
            } finally {
                Files.deleteIfExists(tempFile);
            }
        } catch (Exception e) {
            throw new RuntimeException("下载并存储配音失败: " + e.getMessage(), e);
        }
    }

    /* ============================ 工具 ============================ */

    private HttpResponse<String> sendJson(String method, String url, String auth,
                                          Map<String, Object> body, Map<String, String> extraHeaders) throws Exception {
        HttpRequest.Builder builder = HttpRequest.newBuilder()
                .uri(URI.create(url))
                .timeout(Duration.ofSeconds(30))
                .header("Authorization", auth)
                .header("Accept", "application/json");
        extraHeaders.forEach(builder::header);

        if ("GET".equals(method)) {
            builder.GET();
        } else {
            builder.header("Content-Type", "application/json")
                    .method(method, HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(body)));
        }
        return httpClient.send(builder.build(), HttpResponse.BodyHandlers.ofString());
    }

    private String getStringParam(ModelRequest request, String key, String defaultValue) {
        if (request.getParams() != null && request.getParams().get(key) != null) {
            String v = request.getParams().get(key).toString();
            return v.isBlank() ? defaultValue : v;
        }
        return defaultValue;
    }

    private static int intOf(JsonNode node, String field) {
        if (node == null) return 0;
        JsonNode v = node.get(field);
        return v == null || !v.isNumber() ? 0 : v.asInt();
    }

    /** 按 "a.b.c" 路径取字符串，缺失返回空串 */
    private static String text(JsonNode node, String path) {
        if (node == null || path == null) return "";
        JsonNode cur = node;
        for (String seg : path.split("\\.")) {
            if (cur == null) return "";
            cur = cur.get(seg);
        }
        return cur == null || cur.isMissingNode() || cur.isNull() ? "" : cur.asText("");
    }

    private static String snippet(String s) {
        if (s == null) return "";
        String t = s.replaceAll("\\s+", " ").trim();
        return t.length() > 300 ? t.substring(0, 300) + "…" : t;
    }

    private static String readableError(String body) {
        if (body == null || body.isBlank()) return "无响应内容";
        try {
            JsonNode root = new ObjectMapper().readTree(body);
            for (String p : new String[]{"error.message", "message", "Message", "error.code", "error"}) {
                String v = text(root, p);
                if (!v.isBlank()) return v;
            }
        } catch (Exception ignored) {
            // 非 JSON，直接截断返回
        }
        return snippet(body);
    }
}
