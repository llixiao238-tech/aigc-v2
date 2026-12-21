package com.aigc.platform.account;

import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Locale;

/**
 * 连通性探针（防付费）
 *
 * 思路：用「必然被参数校验拒绝」的请求打接口——
 * 只要能拿到 4xx 的参数错误，说明地址可达、Key 通过鉴权、模型被识别，
 * 但不会真的产生一次生成调用，因此不产生费用。
 *
 * 401/403 → Key 无效；404 → 地址错；模型不存在 → 模型 ID 不匹配；
 * 5xx 或网络异常 → 失败。
 */
@Slf4j
@Component
public class ConnectivityProbe {

    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(10))
            .build();

    /** 探针结果 */
    public record Result(boolean success, String message) {
    }

    /**
     * 按用户自定义模型协议探测
     *
     * @param protocol openai-images / ark-tasks / tokenhub-tasks / openai-video-tasks / hunyuan-tasks
     */
    public Result probeProtocol(String protocol, String url, String key, String modelId) {
        if (isBlank(url)) return new Result(false, "缺少请求地址");
        try {
            ProbeResponse pr = switch (protocol == null ? "" : protocol) {
                // 图像：非法 size 触发参数校验 4xx，不实际生成
                case "openai-images" -> post(url, key,
                        "{\"model\":\"" + modelId + "\",\"prompt\":\"connectivity-test\",\"size\":\"1x1\"}");
                // 文本：空 messages 触发参数校验 4xx，不产生推理费用
                case "openai-text" -> post(url, key,
                        "{\"model\":\"" + modelId + "\",\"messages\":[]}");
                // 方舟任务式：空 content 数组触发参数校验 4xx，不创建任务
                case "ark-tasks" -> post(url, key,
                        "{\"model\":\"" + modelId + "\",\"content\":[]}");
                // TokenHub / 通用网关 / 混元：缺必要参数触发参数校验 4xx，不提交任务
                case "tokenhub-tasks", "openai-video-tasks", "hunyuan-tasks" -> post(url, key,
                        "{\"model\":\"" + modelId + "\"}");
                // 优云智算：缺 content 数组触发 400，不创建任务也不预占积分
                case "compshare-minimax" -> post(url, key,
                        "{\"model\":\"" + modelId + "\"}");
                default -> new ProbeResponse(-1, "");
            };
            return classify(pr, modelId);
        } catch (Exception e) {
            return new Result(false, "连接失败: " + reason(e));
        }
    }

    /**
     * 按平台适配器族探测（平台默认配置用）
     *
     * @param family ark-image / ark-video / hunyuan / zealman / openai-text
     * @param baseUrl Base URL（末尾斜杠可有可无，内部会补齐路径）
     */
    public Result probeFamily(String family, String baseUrl, String key, String modelId) {
        if (isBlank(baseUrl)) return new Result(false, "缺少接口地址");
        String base = trimTrailingSlash(baseUrl);
        String mid = isBlank(modelId) ? "" : modelId;
        try {
            ProbeResponse pr = switch (family == null ? "" : family) {
                // 文本：空 messages 触发参数校验 4xx，不产生推理费用
                case "openai-text" -> post(base + "/chat/completions", key,
                        "{\"model\":\"" + mid + "\",\"messages\":[]}");
                case "ark-image" -> post(base + "/images/generations", key,
                        "{\"model\":\"" + mid + "\",\"prompt\":\"connectivity-test\",\"size\":\"1x1\"}");
                case "ark-video" -> post(base + "/contents/generations/tasks", key,
                        "{\"model\":\"" + mid + "\",\"content\":[]}");
                case "hunyuan" -> post(base + "/submit", key,
                        "{\"model\":\"" + mid + "\"}");
                // 优云智算 MiniMax H3：缺 content 数组返回 400，无任务创建、无积分预占
                case "compshare-minimax" -> post(base + "/minimax/v2/video_generation", key,
                        "{\"model\":\"" + mid + "\"}");
                // 优云智算 Qwen-Image：缺 prompt / 幂等键返回 400，无任务创建、无积分预占
                case "compshare-image" -> post(base + "/image/v1/tasks", key, "{}");
                // 优云智算 Seed Audio：空体返回 400，无任务创建、无积分预占
                case "compshare-audio" -> post(base + "/audio/v1/speech/jobs", key, "{}");
                // 云端工作流：发假 workflow_id，面板返回业务错误即证明可达，不实际执行
                case "zealman" -> post(base + "/api/workflow/generate", key,
                        "{\"workflow_id\":\"connectivity-test\",\"input_values\":{}}");
                // Tokengine 万相：空 prompt 返回 400（prompt is required），不创建任务
                case "tokengine-video" -> post(videoV1(base) + "/videos", key,
                        "{\"model\":\"" + mid + "\",\"prompt\":\"\"}");
                // Tokengine 图像：空 prompt 同样被参数校验挡回，不产生出图费用
                case "tokengine-image" -> post(videoV1(base) + "/images/generations", key,
                        "{\"model\":\"" + mid + "\",\"prompt\":\"\"}");
                // 视觉参考检索：按供应商发起轻量探测
                case "visual-search" -> probeVisualSearch(base, key, mid);
                default -> new ProbeResponse(-1, "");
            };
            return classify(pr, mid);
        } catch (Exception e) {
            return new Result(false, "连接失败: " + reason(e));
        }
    }

    /**
     * 响应分类：
     * - 2xx：连通成功
     * - 401/403：Key 无效或无权限
     * - 404：接口地址或路径不存在
     * - 响应体含模型不存在标识：该接口未提供此模型
     * - 其余 4xx：鉴权与模型识别已通过（参数校验被正确拒绝），视为连通成功
     * - 5xx / 网络异常：失败
     */
    private Result classify(ProbeResponse pr, String modelId) {
        int code = pr.code();
        String body = pr.body() == null ? "" : pr.body();
        String snippet = snippet(body);
        // 供应商把「欠费」「端点关闭」也放在 4xx 里，必须先于鉴权判断，
        // 否则管理员会看到「Key 无效」或「连通成功」这类误导结论
        if (containsAnyIgnoreCase(body, "accountoverdue", "overdue balance", "欠费")) {
            return new Result(false, "供应商账号欠费，请充值后重试" + snippet);
        }
        if (containsAnyIgnoreCase(body, "closedendpoint", "currently closed", "endpoint is closed")) {
            return new Result(false, "模型端点已关闭或暂不可用，请更换模型" + snippet);
        }
        if (code == 401 || code == 403) {
            return new Result(false, "鉴权失败（HTTP " + code + "）：API Key 无效或无权限" + snippet);
        }
        if (code == 404) {
            return new Result(false, "接口地址或路径不存在（HTTP 404），请检查接口地址" + snippet);
        }
        if (containsModelNotFound(body)) {
            return new Result(false, "该接口未提供模型 " + modelId + "，请确认接口地址与模型匹配" + snippet);
        }
        if (code >= 200 && code < 300) {
            return new Result(true, "连通成功");
        }
        if (code >= 400 && code < 500) {
            return new Result(true, "连通成功（鉴权与模型校验通过，HTTP " + code + "）");
        }
        if (code >= 500) {
            return new Result(false, "服务端错误（HTTP " + code + "）" + snippet);
        }
        return new Result(false, "无法识别的响应（HTTP " + code + "）" + snippet);
    }

    private boolean containsAnyIgnoreCase(String body, String... keys) {
        if (body == null || body.isEmpty()) return false;
        String lower = body.toLowerCase(Locale.ROOT);
        for (String key : keys) {
            if (lower.contains(key.toLowerCase(Locale.ROOT))) {
                return true;
            }
        }
        return false;
    }

    private boolean containsModelNotFound(String body) {
        if (body == null || body.isEmpty()) return false;
        String lower = body.toLowerCase(Locale.ROOT);
        return lower.contains("modelnotfound")
                || lower.contains("model not found")
                || lower.contains("model_not_found")
                || lower.contains("no such model")
                || lower.contains("does not exist")
                || lower.contains("模型不存在");
    }

    private String snippet(String body) {
        if (body == null || body.isBlank()) return "";
        String compact = body.replaceAll("\\s+", " ").trim();
        return compact.length() > 160 ? " | " + compact.substring(0, 160) + "…" : " | " + compact;
    }

    private String reason(Exception e) {
        return e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage();
    }

    private ProbeResponse post(String url, String key, String jsonBody) throws Exception {
        HttpRequest.Builder builder = HttpRequest.newBuilder()
                .uri(URI.create(url))
                .timeout(Duration.ofSeconds(20))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(jsonBody));
        if (key != null && !key.isEmpty()) {
            builder.header("Authorization", "Bearer " + key);
        }
        HttpResponse<String> resp = httpClient.send(builder.build(), HttpResponse.BodyHandlers.ofString());
        return new ProbeResponse(resp.statusCode(), resp.body());
    }

    private ProbeResponse probeVisualSearch(String base, String key, String providerHint) throws Exception {
        String p = (providerHint == null ? "" : providerHint).toLowerCase(Locale.ROOT);
        String u = base.toLowerCase(Locale.ROOT);
        if (p.contains("pexels") || u.contains("pexels.com")) {
            HttpRequest.Builder b = HttpRequest.newBuilder()
                    .uri(URI.create(base + "?query=landscape&per_page=1"))
                    .timeout(Duration.ofSeconds(12))
                    .GET();
            if (key != null && !key.isEmpty()) b.header("Authorization", key);
            HttpResponse<String> r = httpClient.send(b.build(), HttpResponse.BodyHandlers.ofString());
            return new ProbeResponse(r.statusCode(), r.body());
        }
        if (p.contains("unsplash") || u.contains("unsplash.com")) {
            HttpRequest.Builder b = HttpRequest.newBuilder()
                    .uri(URI.create(base + "?query=landscape&per_page=1"))
                    .timeout(Duration.ofSeconds(12))
                    .GET();
            if (key != null && !key.isEmpty()) b.header("Authorization", "Client-ID " + key);
            HttpResponse<String> r = httpClient.send(b.build(), HttpResponse.BodyHandlers.ofString());
            return new ProbeResponse(r.statusCode(), r.body());
        }
        // 默认 Serper Google Images
        HttpRequest.Builder b = HttpRequest.newBuilder()
                .uri(URI.create(base))
                .timeout(Duration.ofSeconds(12))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString("{\"q\":\"cinema\",\"num\":1}"));
        if (key != null && !key.isEmpty()) b.header("X-API-KEY", key);
        HttpResponse<String> r = httpClient.send(b.build(), HttpResponse.BodyHandlers.ofString());
        return new ProbeResponse(r.statusCode(), r.body());
    }

    private static boolean isBlank(String s) {
        return s == null || s.isBlank();
    }

    private static String trimTrailingSlash(String url) {
        String u = url == null ? "" : url.trim();
        while (u.endsWith("/")) {
            u = u.substring(0, u.length() - 1);
        }
        return u;
    }

    /** OpenAI Video 协议网关的 /v1 前缀：兼容根域与已带 /v1 两种 Base URL 写法 */
    private static String videoV1(String base) {
        return base.endsWith("/v1") ? base : base + "/v1";
    }

    private record ProbeResponse(int code, String body) {
    }
}
