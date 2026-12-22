package com.aigc.platform.account;

import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.time.Duration;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;

/**
 * 内测申请通知分发器（零额外 Maven 依赖，纯 Java 17 HttpClient）：
 * 1. 始终追加写入 data/beta-requests.log 兜底留痕；
 * 2. 若配置 BETA_NOTIFY_WEBHOOK_URL，自动适配飞书/钉钉/企业微信/Bark/Server酱/PushPlus/Discord/通用 Webhook；
 * 3. 若配置 BETA_NOTIFY_RESEND_API_KEY，通过 Resend HTTPS API 直发邮件至 notifyEmail（规避 ECS 封禁 25 端口）。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class BetaRequestNotifier {

    private static final DateTimeFormatter FMT = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");

    private final BetaRequestRepository betaRequestRepository;
    private final ObjectMapper objectMapper;

    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(8))
            .build();

    @Value("${app.beta.notify-email:llixiao238@gmail.com}")
    private String notifyEmail;

    @Value("${app.beta.notify-webhook-url:}")
    private String webhookUrl;

    @Value("${app.beta.resend-api-key:}")
    private String resendApiKey;

    @Value("${app.beta.resend-from:onboarding@resend.dev}")
    private String resendFrom;

    @Value("${app.storage.root-dir:data}")
    private String storageRootDir;

    public boolean isWebhookConfigured() {
        return webhookUrl != null && !webhookUrl.isBlank();
    }

    public boolean isEmailConfigured() {
        return resendApiKey != null && !resendApiKey.isBlank() && notifyEmail != null && !notifyEmail.isBlank();
    }

    public String getNotifyEmail() {
        return notifyEmail;
    }

    public void dispatchAsync(Long requestId) {
        CompletableFuture.runAsync(() -> {
            try {
                BetaRequest req = betaRequestRepository.findById(requestId).orElse(null);
                if (req == null) return;
                dispatch(req);
            } catch (Exception e) {
                log.warn("异步通知内测申请异常 id={}: {}", requestId, e.getMessage());
            }
        });
    }

    private void dispatch(BetaRequest req) {
        String timeStr = req.getCreatedAt() != null ? req.getCreatedAt().format(FMT) : "";
        String title = "flow 内测账号申请";
        String body = String.format("新访客提交了联系方式：\n联系方式：%s\n申请时间：%s\n来源 IP：%s\n编号：#%d",
                req.getContact(), timeStr, safe(req.getClientIp()), req.getId());

        appendLogLine(req, timeStr);

        List<String> okChannels = new ArrayList<>();
        List<String> errors = new ArrayList<>();

        if (isWebhookConfigured()) {
            try {
                String ch = sendWebhook(title, body, req, timeStr);
                okChannels.add(ch);
            } catch (Exception e) {
                log.warn("内测申请 Webhook 推送失败 id={}: {}", req.getId(), e.getMessage());
                errors.add("webhook: " + trimErr(e.getMessage()));
            }
        }

        if (isEmailConfigured()) {
            try {
                sendResendEmail(title, body, req);
                okChannels.add("resend-email");
            } catch (Exception e) {
                log.warn("内测申请邮件推送失败 id={}: {}", req.getId(), e.getMessage());
                errors.add("email: " + trimErr(e.getMessage()));
            }
        }

        if (!okChannels.isEmpty()) {
            req.setNotified(true);
            req.setNotifyChannel(String.join(",", okChannels));
            req.setNotifyError(errors.isEmpty() ? null : trimErr(String.join("; ", errors)));
        } else if (!errors.isEmpty()) {
            req.setNotified(false);
            req.setNotifyChannel("failed");
            req.setNotifyError(trimErr(String.join("; ", errors)));
        } else {
            req.setNotified(false);
            req.setNotifyChannel("log-only");
            req.setNotifyError(null);
        }
        betaRequestRepository.save(req);
    }

    private void appendLogLine(BetaRequest req, String timeStr) {
        try {
            Path dir = Path.of(storageRootDir);
            Files.createDirectories(dir);
            Path logFile = dir.resolve("beta-requests.log");
            String line = String.format("[%s] #%d contact=%s ip=%s%n",
                    timeStr, req.getId(), req.getContact(), safe(req.getClientIp()));
            Files.writeString(logFile, line, StandardCharsets.UTF_8,
                    StandardOpenOption.CREATE, StandardOpenOption.APPEND);
        } catch (IOException e) {
            log.warn("写入 beta-requests.log 失败: {}", e.getMessage());
        }
    }

    private String sendWebhook(String title, String body, BetaRequest req, String timeStr) throws Exception {
        String url = webhookUrl.trim();
        String lower = url.toLowerCase();
        String fullText = title + "\n" + body;

        String channel = "webhook";
        HttpRequest.Builder builder = HttpRequest.newBuilder()
                .uri(URI.create(url))
                .timeout(Duration.ofSeconds(10));

        if (lower.contains("sctapi.ftqq.com")) {
            channel = "serverchan";
            String form = "title=" + enc(title) + "&desp=" + enc(body);
            builder.header("Content-Type", "application/x-www-form-urlencoded; charset=UTF-8")
                    .POST(HttpRequest.BodyPublishers.ofString(form, StandardCharsets.UTF_8));
        } else {
            Map<String, Object> payload = new LinkedHashMap<>();
            if (lower.contains("open.feishu.cn") || lower.contains("open.larksuite.com")) {
                channel = "feishu";
                payload.put("msg_type", "text");
                payload.put("content", Map.of("text", fullText));
            } else if (lower.contains("oapi.dingtalk.com") || lower.contains("qyapi.weixin.qq.com")) {
                channel = lower.contains("dingtalk") ? "dingtalk" : "wecom";
                payload.put("msgtype", "text");
                payload.put("text", Map.of("content", fullText));
            } else if (lower.contains("discord.com/api/webhooks")) {
                channel = "discord";
                payload.put("content", fullText);
            } else if (lower.contains("www.pushplus.plus")) {
                channel = "pushplus";
                payload.put("title", title);
                payload.put("content", body.replace("\n", "<br/>"));
                payload.put("template", "html");
            } else if (lower.contains("api.day.app")) {
                channel = "bark";
                payload.put("title", title);
                payload.put("body", body);
            } else {
                payload.put("title", title);
                payload.put("text", fullText);
                payload.put("content", body);
                payload.put("contact", req.getContact());
                payload.put("ip", safe(req.getClientIp()));
                payload.put("createdAt", timeStr);
                payload.put("requestId", req.getId());
            }
            String json = objectMapper.writeValueAsString(payload);
            builder.header("Content-Type", "application/json; charset=UTF-8")
                    .POST(HttpRequest.BodyPublishers.ofString(json, StandardCharsets.UTF_8));
        }

        HttpResponse<String> resp = httpClient.send(builder.build(), HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        if (resp.statusCode() < 200 || resp.statusCode() >= 300) {
            throw new IOException("HTTP " + resp.statusCode() + " " + trimErr(resp.body()));
        }
        return channel;
    }

    private void sendResendEmail(String title, String body, BetaRequest req) throws Exception {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("from", resendFrom.trim());
        payload.put("to", List.of(notifyEmail.trim()));
        payload.put("subject", "[flow] 新内测账号申请：" + req.getContact());
        payload.put("text", body);

        String json = objectMapper.writeValueAsString(payload);
        HttpRequest httpReq = HttpRequest.newBuilder()
                .uri(URI.create("https://api.resend.com/emails"))
                .timeout(Duration.ofSeconds(10))
                .header("Authorization", "Bearer " + resendApiKey.trim())
                .header("Content-Type", "application/json; charset=UTF-8")
                .POST(HttpRequest.BodyPublishers.ofString(json, StandardCharsets.UTF_8))
                .build();

        HttpResponse<String> resp = httpClient.send(httpReq, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        if (resp.statusCode() < 200 || resp.statusCode() >= 300) {
            throw new IOException("Resend HTTP " + resp.statusCode() + " " + trimErr(resp.body()));
        }
    }

    private static String enc(String s) {
        return URLEncoder.encode(s == null ? "" : s, StandardCharsets.UTF_8);
    }

    private static String safe(String s) {
        return s == null || s.isBlank() ? "-" : s;
    }

    private static String trimErr(String s) {
        if (s == null) return "";
        String t = s.replace('\n', ' ').trim();
        return t.length() > 260 ? t.substring(0, 260) : t;
    }
}
