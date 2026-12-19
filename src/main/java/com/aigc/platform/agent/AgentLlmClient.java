package com.aigc.platform.agent;

import com.aigc.platform.shared.common.BusinessException;
import com.aigc.platform.shared.model.ApiKeyResolver;
import com.aigc.platform.shared.model.Modality;
import com.aigc.platform.shared.model.ModelRequest;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.*;
import java.util.function.BooleanSupplier;
import java.util.function.Consumer;

/**
 * 原生 OpenAI 兼容流式 Tool-Calling 客户端（适配 DeepSeek V4.1 Flash / Ark Coding / OpenAI）
 *
 * 特点：
 * 1. 复用 ApiKeyResolver 三级密钥解析（用户自定义 > 管理员配置 > application.yml）。
 * 2. 实时解析 SSE chunk：分别回调 reasoning_content（思考流）、content（正文流）与增量拼装 tool_calls。
 * 3. 支持协作式取消（cancelCheck），随时中断流式响应。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class AgentLlmClient {

    private final ApiKeyResolver apiKeyResolver;
    private final ObjectMapper objectMapper;

    @Value("${app.model.text.provider-key:deepseek}")
    private String textProviderKey;

    @Value("${app.model.text.model:deepseek-v4.1-flash}")
    private String defaultTextModel;

    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(15))
            // 网关（NewAPI/nginx）对 HTTP/2 长连接的处理不稳，SSE 偶发 Connection reset；
            // 固定 HTTP/1.1 让流式响应走最稳的经典长连接
            .version(HttpClient.Version.HTTP_1_1)
            .build();

    public record ToolCall(String id, String name, String arguments) {}

    public record StreamResult(
            String content,
            String reasoningContent,
            List<ToolCall> toolCalls,
            String finishReason,
            String modelUsed
    ) {}

    public interface StreamListener {
        default void onThinkingDelta(String delta) {}
        default void onTextDelta(String delta) {}
        default void onToolCallStart(String id, String name) {}
    }

    /**
     * 发起流式带工具的 Chat Completions 请求（必须在数据库事务外调用！）
     */
    public StreamResult streamChat(
            List<Map<String, Object>> messages,
            List<Map<String, Object>> tools,
            StreamListener listener,
            BooleanSupplier cancelCheck
    ) {
        ModelRequest dummyReq = ModelRequest.builder()
                .modality(Modality.TEXT)
                .scene("WORKSPACE_AGENT")
                .build();
        ApiKeyResolver.ResolvedCredential cred = apiKeyResolver.resolve(dummyReq, textProviderKey);
        if (cred.base() == null || cred.base().isBlank()) {
            throw new BusinessException("MODEL_NOT_CONFIGURED", "文本模型接口地址未配置，请检查系统配置或模型接入");
        }
        if (cred.apiKey() == null || cred.apiKey().isBlank()) {
            throw new BusinessException("API_KEY_MISSING", "文本模型 API Key 未配置，请在系统配置或账户模型接入中填写");
        }

        String modelId = (cred.modelId() != null && !cred.modelId().isBlank()) ? cred.modelId() : defaultTextModel;
        String endpoint = cred.fullUrl() ? cred.base() : stripTrailingSlash(cred.base()) + "/chat/completions";

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("model", modelId);
        body.put("messages", messages);
        body.put("stream", true);
        body.put("temperature", 0.5);
        body.put("max_tokens", 8192);
        if (tools != null && !tools.isEmpty()) {
            body.put("tools", tools);
            body.put("tool_choice", "auto");
        }

        String payload;
        try {
            payload = objectMapper.writeValueAsString(body);
        } catch (Exception e) {
            throw new BusinessException("SERIALIZE_ERROR", "序列化 LLM 请求失败: " + e.getMessage());
        }

        log.info("AgentLlmClient streamChat -> model={} endpoint={} messages={} tools={} keySource={}",
                modelId, endpoint, messages.size(), tools != null ? tools.size() : 0,
                cred.userOwned() ? "USER" : "PLATFORM");

        HttpRequest httpRequest = HttpRequest.newBuilder()
                .uri(URI.create(endpoint))
                .timeout(Duration.ofSeconds(180))
                .header("Content-Type", "application/json")
                .header("Accept", "text/event-stream")
                .header("Authorization", cred.authHeader())
                .POST(HttpRequest.BodyPublishers.ofString(payload, StandardCharsets.UTF_8))
                .build();

        int maxAttempts = 2;
        StringBuilder contentBuf = new StringBuilder();
        StringBuilder reasoningBuf = new StringBuilder();
        Map<Integer, ToolCallAccumulator> toolAccumulators = new TreeMap<>();
        String finishReason = "stop";

        for (int attempt = 1; ; attempt++) {
            // 只有「一个增量都没收到」时才允许重试：已推给前端的正文/思考无法撤回，重试会造成重复
            contentBuf.setLength(0);
            reasoningBuf.setLength(0);
            toolAccumulators.clear();
            finishReason = "stop";

        try {
            HttpResponse<InputStream> response = httpClient.send(httpRequest, HttpResponse.BodyHandlers.ofInputStream());
            int status = response.statusCode();
            if (status < 200 || status >= 300) {
                String errBody = new String(response.body().readAllBytes(), StandardCharsets.UTF_8);
                log.error("AgentLlmClient HTTP {} from {}: {}", status, endpoint, truncate(errBody, 600));
                throw new BusinessException("LLM_HTTP_ERROR",
                        "模型调用失败 (HTTP " + status + "): " + extractErrorMessage(errBody));
            }

            try (BufferedReader reader = new BufferedReader(
                    new InputStreamReader(response.body(), StandardCharsets.UTF_8))) {
                String line;
                while ((line = reader.readLine()) != null) {
                    if (cancelCheck != null && cancelCheck.getAsBoolean()) {
                        log.info("AgentLlmClient cancelled mid-stream");
                        finishReason = "cancelled";
                        break;
                    }
                    String trimmed = line.trim();
                    if (trimmed.isEmpty() || !trimmed.startsWith("data:")) {
                        continue;
                    }
                    String data = trimmed.substring(5).trim();
                    if ("[DONE]".equals(data)) {
                        break;
                    }
                    JsonNode root;
                    try {
                        root = objectMapper.readTree(data);
                    } catch (Exception parseErr) {
                        log.debug("Skip malformed SSE chunk: {}", truncate(data, 160));
                        continue;
                    }

                    JsonNode choices = root.path("choices");
                    if (!choices.isArray() || choices.isEmpty()) {
                        continue;
                    }
                    JsonNode choice0 = choices.get(0);
                    JsonNode frNode = choice0.get("finish_reason");
                    if (frNode != null && !frNode.isNull() && !frNode.asText().isEmpty()) {
                        finishReason = frNode.asText();
                    }
                    JsonNode delta = choice0.path("delta");
                    if (delta.isMissingNode() || delta.isNull()) {
                        continue;
                    }

                    // 1. DeepSeek 思考链增量
                    String rDelta = textOrEmpty(delta.get("reasoning_content"));
                    if (!rDelta.isEmpty()) {
                        reasoningBuf.append(rDelta);
                        if (listener != null) listener.onThinkingDelta(rDelta);
                    }

                    // 2. 正文增量
                    String cDelta = textOrEmpty(delta.get("content"));
                    if (!cDelta.isEmpty()) {
                        contentBuf.append(cDelta);
                        if (listener != null) listener.onTextDelta(cDelta);
                    }

                    // 3. Tool Calls 增量拼装
                    JsonNode tcArray = delta.get("tool_calls");
                    if (tcArray != null && tcArray.isArray()) {
                        for (JsonNode tc : tcArray) {
                            int idx = tc.path("index").asInt(0);
                            ToolCallAccumulator acc = toolAccumulators.computeIfAbsent(idx, k -> new ToolCallAccumulator());
                            String id = textOrEmpty(tc.get("id"));
                            if (!id.isEmpty()) {
                                acc.id = id;
                            }
                            JsonNode fn = tc.get("function");
                            if (fn != null && fn.isObject()) {
                                String fnName = textOrEmpty(fn.get("name"));
                                if (!fnName.isEmpty()) {
                                    boolean firstSeen = acc.name.isEmpty();
                                    acc.name += fnName;
                                    if (firstSeen && listener != null) {
                                        listener.onToolCallStart(
                                                acc.id.isEmpty() ? ("call_" + idx) : acc.id,
                                                acc.name);
                                    }
                                }
                                String fnArgs = textOrEmpty(fn.get("arguments"));
                                if (!fnArgs.isEmpty()) {
                                    acc.arguments.append(fnArgs);
                                }
                            }
                        }
                    }
                }
            }
                break;
            } catch (BusinessException be) {
                throw be;
            } catch (Exception e) {
                boolean nothingStreamed = contentBuf.length() == 0
                        && reasoningBuf.length() == 0 && toolAccumulators.isEmpty();
                if (nothingStreamed && attempt < maxAttempts) {
                    log.warn("AgentLlmClient 流式连接异常（第 {}/{} 次），尚未收到任何增量，{}ms 后重试: {}",
                            attempt, maxAttempts, 600L * attempt, e.getMessage());
                    try {
                        Thread.sleep(600L * attempt);
                    } catch (InterruptedException ie) {
                        Thread.currentThread().interrupt();
                    }
                    continue;
                }
                log.error("AgentLlmClient stream error: {}", e.getMessage(), e);
                throw new BusinessException("LLM_STREAM_ERROR", "模型流式响应异常: " + e.getMessage());
            }
        }

        List<ToolCall> calls = new ArrayList<>();
        int fallbackIdx = 0;
        for (ToolCallAccumulator acc : toolAccumulators.values()) {
            if (acc.name.isBlank()) continue;
            String id = acc.id.isBlank() ? ("call_" + UUID.randomUUID().toString().substring(0, 8) + "_" + fallbackIdx) : acc.id;
            String args = acc.arguments.toString().trim();
            if (args.isEmpty()) args = "{}";
            calls.add(new ToolCall(id, acc.name.trim(), args));
            fallbackIdx++;
        }

        log.info("AgentLlmClient finished: model={} finishReason={} contentLen={} reasoningLen={} toolCalls={}",
                modelId, finishReason, contentBuf.length(), reasoningBuf.length(), calls.size());

        return new StreamResult(contentBuf.toString(), reasoningBuf.toString(), calls, finishReason, modelId);
    }

    private static final class ToolCallAccumulator {
        String id = "";
        String name = "";
        final StringBuilder arguments = new StringBuilder();
    }

    private static String textOrEmpty(JsonNode node) {
        return (node == null || node.isNull()) ? "" : node.asText("");
    }

    private static String stripTrailingSlash(String s) {
        return s.endsWith("/") ? s.substring(0, s.length() - 1) : s;
    }

    private static String truncate(String s, int max) {
        if (s == null) return "";
        return s.length() <= max ? s : s.substring(0, max) + "...";
    }

    private String extractErrorMessage(String raw) {
        if (raw == null || raw.isBlank()) return "空响应";
        try {
            JsonNode root = objectMapper.readTree(raw);
            String msg = root.path("error").path("message").asText("");
            if (!msg.isBlank()) return truncate(msg, 300);
            String msg2 = root.path("message").asText("");
            if (!msg2.isBlank()) return truncate(msg2, 300);
        } catch (Exception ignored) {}
        return truncate(raw, 260);
    }
}
