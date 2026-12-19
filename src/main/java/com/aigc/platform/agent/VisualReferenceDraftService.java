package com.aigc.platform.agent;

import com.aigc.platform.shared.model.ApiKeyResolver;
import com.aigc.platform.shared.model.Modality;
import com.aigc.platform.shared.model.ModelRequest;
import com.aigc.platform.shared.storage.AssetStorage;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.io.ByteArrayInputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.*;

/**
 * 零用户积分概念草稿生成服务（复用优云智算 Qwen-Image 1K 档位）
 *
 * <p>刻意不实现 {@code ModelAdapter}，因此不触发 {@code TokenRecorder} 扣减用户积分：
 * 平台承担前期视觉定调的轻量草稿算力，换取 100% 贴合创意描述的 3 方向可视化选型体验。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class VisualReferenceDraftService {

    private static final String COMPSHARE_IMAGE_PROVIDER = "compshare-image";
    private static final Set<String> SUCCESS_STATUS = Set.of("succeeded", "success", "completed", "done", "finished");
    private static final Set<String> FAIL_STATUS = Set.of("failed", "fail", "error", "blocked", "cancelled", "canceled");
    private static final int POLL_INTERVAL_MS = 2000;
    private static final int MAX_POLL_SECONDS = 75;

    private final ApiKeyResolver apiKeyResolver;
    private final AssetStorage assetStorage;
    private final ObjectMapper objectMapper;

    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(10))
            .followRedirects(HttpClient.Redirect.NORMAL)
            .version(HttpClient.Version.HTTP_1_1)
            .build();

    public record DraftResult(String fileRef, String url, String taskId) {}

    /**
     * 使用优云智算 Qwen-Image（1K）生成单张概念参考草稿，并持久化到当前项目存储（不扣用户积分）
     */
    public DraftResult generateDraft(Long projectId, String prompt, String aspectHint) {
        String cleanPrompt = prompt == null ? "" : prompt.trim();
        if (cleanPrompt.isEmpty()) {
            throw new IllegalArgumentException("概念草稿提示词不能为空");
        }

        ModelRequest dummyReq = ModelRequest.builder()
                .modality(Modality.IMAGE)
                .scene("VISUAL_REF_DRAFT")
                .build();
        ApiKeyResolver.ResolvedCredential cred = apiKeyResolver.resolve(dummyReq, COMPSHARE_IMAGE_PROVIDER);
        if (cred == null || isBlank(cred.base()) || isBlank(cred.apiKey())) {
            throw new IllegalStateException("优云智算 Qwen-Image 凭据未配置，无法生成概念草稿");
        }

        String base = stripTrailingSlash(cred.base());
        String auth = cred.authHeader();
        String ratio = mapAspectRatio(aspectHint);

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("prompt", cleanPrompt);
        body.put("aspect_ratio", ratio);
        body.put("resolution", "1K");
        body.put("optimize_prompt", false);

        try {
            long t0 = System.currentTimeMillis();
            HttpRequest submitReq = HttpRequest.newBuilder()
                    .uri(URI.create(base + "/image/v1/tasks"))
                    .timeout(Duration.ofSeconds(15))
                    .header("Content-Type", "application/json")
                    .header("Authorization", auth)
                    .header("Idempotency-Key", "vref-" + UUID.randomUUID())
                    .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(body), StandardCharsets.UTF_8))
                    .build();

            HttpResponse<String> submitResp = httpClient.send(submitReq, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (submitResp.statusCode() >= 400) {
                throw new IllegalStateException("Qwen-Image 提交失败 (HTTP " + submitResp.statusCode() + "): "
                        + truncate(submitResp.body(), 200));
            }

            JsonNode submitRoot = objectMapper.readTree(submitResp.body());
            String taskId = firstNonBlank(
                    submitRoot.path("task_id").asText(""),
                    submitRoot.path("task").path("task_id").asText("")
            );
            if (taskId.isBlank()) {
                throw new IllegalStateException("Qwen-Image 未返回 task_id: " + truncate(submitResp.body(), 200));
            }

            String outputUrl = pollUntilOutputUrl(base + "/image/v1/tasks/" + taskId, auth, taskId);
            HttpRequest dlReq = HttpRequest.newBuilder()
                    .uri(URI.create(outputUrl))
                    .timeout(Duration.ofSeconds(20))
                    .GET()
                    .build();
            HttpResponse<byte[]> dlResp = httpClient.send(dlReq, HttpResponse.BodyHandlers.ofByteArray());
            if (dlResp.statusCode() < 200 || dlResp.statusCode() >= 300 || dlResp.body() == null || dlResp.body().length < 256) {
                throw new IllegalStateException("下载草稿图失败 (HTTP " + dlResp.statusCode() + ")");
            }

            String ct = dlResp.headers().firstValue("content-type").orElse("image/png");
            if (!ct.toLowerCase(Locale.ROOT).startsWith("image/")) {
                ct = outputUrl.toLowerCase(Locale.ROOT).contains(".jpg") || outputUrl.toLowerCase(Locale.ROOT).contains(".jpeg")
                        ? "image/jpeg" : "image/png";
            }

            String fileRef = assetStorage.put(
                    new ByteArrayInputStream(dlResp.body()),
                    ct,
                    "project",
                    String.valueOf(projectId)
            );
            log.info("Visual ref draft generated via qwen-image: project={} taskId={} ratio={} bytes={} ms={}",
                    projectId, taskId, ratio, dlResp.body().length, System.currentTimeMillis() - t0);
            return new DraftResult(fileRef, "/api/files/" + fileRef, taskId);
        } catch (Exception e) {
            throw new RuntimeException("Qwen-Image 概念草稿生成失败: " + e.getMessage(), e);
        }
    }

    private String pollUntilOutputUrl(String queryUrl, String auth, String taskId) throws Exception {
        int elapsed = 0;
        while (elapsed < MAX_POLL_SECONDS) {
            Thread.sleep(POLL_INTERVAL_MS);
            elapsed += POLL_INTERVAL_MS / 1000;

            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create(queryUrl))
                    .timeout(Duration.ofSeconds(12))
                    .header("Authorization", auth)
                    .GET()
                    .build();
            HttpResponse<String> resp;
            try {
                resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            } catch (Exception e) {
                log.debug("Qwen-Image draft poll transient error (task={}): {}", taskId, e.getMessage());
                continue;
            }
            if (resp.statusCode() >= 400) continue;
            String pollBody = resp.body() == null ? "" : resp.body();

            JsonNode root = objectMapper.readTree(pollBody);
            JsonNode task = root.has("task") && root.get("task").isObject() ? root.get("task") : root;
            String status = task.path("status").asText("").trim().toLowerCase(Locale.ROOT);
            if (elapsed == 10 || elapsed == 26 || elapsed == 50) {
                log.info("Qwen-Image draft poll task={} elapsed={}s status={}", taskId, elapsed, status);
            }
            if (SUCCESS_STATUS.contains(status)) {
                String url = task.path("output_url").asText("").trim();
                if (url.isEmpty()) {
                    throw new IllegalStateException("任务完成但缺少 output_url");
                }
                return url;
            }
            if (FAIL_STATUS.contains(status)) {
                String err = firstNonBlank(
                        task.path("error_message").asText(""),
                        task.path("error").asText(""),
                        status
                );
                throw new IllegalStateException("任务失败: " + err);
            }
        }
        throw new IllegalStateException("Qwen-Image 草稿生成超时 (" + MAX_POLL_SECONDS + "s)");
    }

    private static String mapAspectRatio(String aspectHint) {
        if ("portrait".equalsIgnoreCase(aspectHint)) return "3:4";
        if ("square".equalsIgnoreCase(aspectHint)) return "1:1";
        return "16:9";
    }

    private static String firstNonBlank(String... vals) {
        for (String v : vals) {
            if (v != null && !v.isBlank()) return v.trim();
        }
        return "";
    }

    private static boolean isBlank(String s) {
        return s == null || s.isBlank();
    }

    private static String stripTrailingSlash(String s) {
        String r = s == null ? "" : s.trim();
        while (r.endsWith("/")) r = r.substring(0, r.length() - 1);
        return r;
    }

    private static String truncate(String s, int max) {
        if (s == null) return "";
        return s.length() <= max ? s : s.substring(0, max) + "...";
    }
}
