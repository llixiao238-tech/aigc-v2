package com.aigc.platform.shared.storage;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.Base64;
import java.util.Locale;
import java.util.UUID;

/**
 * 极简阿里云 OSS 上传与短期签名 HTTPS URL 服务（纯 JDK 实现，零第三方 SDK 依赖）。
 * 使用 OSS V1 HMAC-SHA1 签名，将本地图片上传到私有 Bucket 并生成短期公网 HTTPS 下载地址。
 */
@Slf4j
@Service
public class AliyunOssService {

    private static final String HMAC_SHA1 = "HmacSHA1";
    private static final DateTimeFormatter RFC_1123 = DateTimeFormatter.RFC_1123_DATE_TIME;
    private static final DateTimeFormatter DATE_DIR = DateTimeFormatter.ofPattern("yyyyMMdd");

    private final String endpoint;
    private final String bucket;
    private final String accessKeyId;
    private final String accessKeySecret;
    private final String prefix;
    private final long ttlSeconds;
    private final HttpClient httpClient;

    public AliyunOssService(
            @Value("${app.oss.endpoint:}") String endpoint,
            @Value("${app.oss.bucket:}") String bucket,
            @Value("${app.oss.access-key-id:}") String accessKeyId,
            @Value("${app.oss.access-key-secret:}") String accessKeySecret,
            @Value("${app.oss.prefix:temp-kling}") String prefix,
            @Value("${app.oss.ttl-seconds:900}") long ttlSeconds
    ) {
        this.endpoint = normalizeEndpoint(endpoint);
        this.bucket = bucket == null ? "" : bucket.trim();
        this.accessKeyId = accessKeyId == null ? "" : accessKeyId.trim();
        this.accessKeySecret = accessKeySecret == null ? "" : accessKeySecret.trim();
        this.prefix = normalizePrefix(prefix);
        this.ttlSeconds = ttlSeconds > 0 ? Math.min(ttlSeconds, 3600L) : 900L;
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(10))
                .version(HttpClient.Version.HTTP_1_1)
                .build();
        if (isConfigured()) {
            log.info("AliyunOssService configured: bucket={} endpoint={} prefix={} ttl={}s",
                    this.bucket, this.endpoint, this.prefix, this.ttlSeconds);
        }
    }

    public boolean isConfigured() {
        return !endpoint.isEmpty()
                && !bucket.isEmpty()
                && !accessKeyId.isEmpty()
                && !accessKeySecret.isEmpty();
    }

    /**
     * 上传图片字节到 OSS 私有 Bucket，返回短期（默认 15 分钟）签名 HTTPS URL。
     */
    public String uploadBytesAndPresign(byte[] bytes, String contentType, String ext) {
        if (!isConfigured()) {
            return null;
        }
        String safeContentType = (contentType == null || contentType.isBlank())
                ? "image/png" : contentType.trim();
        String safeExt = (ext == null || ext.isBlank()) ? ".png" : (ext.startsWith(".") ? ext : "." + ext);
        String datePart = LocalDate.now(ZoneId.of("Asia/Shanghai")).format(DATE_DIR);
        String objectKey = (prefix.isEmpty() ? "" : prefix + "/")
                + datePart + "/" + UUID.randomUUID() + safeExt.toLowerCase(Locale.ROOT);

        String dateHeader = RFC_1123.format(ZonedDateTime.now(ZoneOffset.UTC));
        String canonicalResource = "/" + bucket + "/" + objectKey;
        String stringToSign = "PUT\n\n" + safeContentType + "\n" + dateHeader + "\n" + canonicalResource;
        String signature = hmacSha1Base64(stringToSign);

        String putUrl = "https://" + bucket + "." + endpoint + "/" + objectKey;
        try {
            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create(putUrl))
                    .timeout(Duration.ofSeconds(60))
                    .header("Date", dateHeader)
                    .header("Content-Type", safeContentType)
                    .header("Authorization", "OSS " + accessKeyId + ":" + signature)
                    .PUT(HttpRequest.BodyPublishers.ofByteArray(bytes))
                    .build();
            HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (resp.statusCode() < 200 || resp.statusCode() >= 300) {
                throw new RuntimeException("OSS 上传失败 HTTP " + resp.statusCode() + ": " + snippet(resp.body()));
            }
            long expires = Instant.now().getEpochSecond() + ttlSeconds;
            String signedUrl = presignGetUrl(objectKey, expires);
            log.info("OSS uploaded & presigned: key={} bytes={} ttl={}s", objectKey, bytes.length, ttlSeconds);
            return signedUrl;
        } catch (RuntimeException e) {
            throw e;
        } catch (Exception e) {
            throw new RuntimeException("OSS 上传失败: " + e.getMessage(), e);
        }
    }

    /** 为指定 objectKey 生成 OSS V1 预签名 GET HTTPS URL */
    public String presignGetUrl(String objectKey, long expiresEpochSec) {
        String cleanKey = objectKey.startsWith("/") ? objectKey.substring(1) : objectKey;
        String stringToSign = "GET\n\n\n" + expiresEpochSec + "\n/" + bucket + "/" + cleanKey;
        String sig = hmacSha1Base64(stringToSign);
        return "https://" + bucket + "." + endpoint + "/" + cleanKey
                + "?OSSAccessKeyId=" + urlEncode(accessKeyId)
                + "&Expires=" + expiresEpochSec
                + "&Signature=" + urlEncode(sig);
    }

    private String hmacSha1Base64(String content) {
        try {
            Mac mac = Mac.getInstance(HMAC_SHA1);
            mac.init(new SecretKeySpec(accessKeySecret.getBytes(StandardCharsets.UTF_8), HMAC_SHA1));
            return Base64.getEncoder().encodeToString(mac.doFinal(content.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception e) {
            throw new IllegalStateException("OSS HMAC-SHA1 签名计算失败", e);
        }
    }

    private static String urlEncode(String s) {
        return URLEncoder.encode(s, StandardCharsets.UTF_8);
    }

    private static String normalizeEndpoint(String raw) {
        if (raw == null) return "";
        String s = raw.trim();
        if (s.startsWith("https://")) s = s.substring("https://".length());
        if (s.startsWith("http://")) s = s.substring("http://".length());
        while (s.endsWith("/")) s = s.substring(0, s.length() - 1);
        return s;
    }

    private static String normalizePrefix(String raw) {
        if (raw == null) return "";
        String s = raw.trim();
        while (s.startsWith("/")) s = s.substring(1);
        while (s.endsWith("/")) s = s.substring(0, s.length() - 1);
        return s;
    }

    private static String snippet(String s) {
        if (s == null) return "";
        return s.length() > 300 ? s.substring(0, 300) + "..." : s;
    }
}
