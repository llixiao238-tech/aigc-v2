package com.aigc.platform.shared.common;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.Base64;
import java.util.Locale;
import java.util.Set;

/**
 * 短期 HMAC-SHA256 签名公网媒体 URL 服务
 * 用于向仅接受公网 HTTPS URL 的上游模型（如可灵 Kling 4.5 首尾帧）临时暴露本地图片文件。
 * 仅允许安全相对路径与位图扩展名，默认 15 分钟自动失效，不依赖数据库表。
 */
@Service
public class SignedMediaUrlService {

    private static final String HMAC_ALG = "HmacSHA256";
    private static final Set<String> ALLOWED_IMAGE_EXTS = Set.of(
            ".png", ".jpg", ".jpeg", ".webp", ".gif", ".avif"
    );

    private final String baseUrl;
    private final byte[] signingKey;
    private final long ttlSeconds;

    public SignedMediaUrlService(
            @Value("${app.public-media.base-url:}") String baseUrl,
            @Value("${app.public-media.signing-secret:}") String signingSecret,
            @Value("${app.security.api-key-aes-secret:aigc-platform-local-dev-secret-change-me}") String fallbackSecret,
            @Value("${app.public-media.ttl-seconds:900}") long ttlSeconds
    ) {
        this.baseUrl = normalizeBaseUrl(baseUrl);
        String secret = (signingSecret != null && !signingSecret.isBlank()) ? signingSecret.trim() : fallbackSecret;
        this.signingKey = secret.getBytes(StandardCharsets.UTF_8);
        this.ttlSeconds = ttlSeconds > 0 ? Math.min(ttlSeconds, 3600L) : 900L;
    }

    /** 是否已配置可用的 https:// 公网域名 */
    public boolean isConfigured() {
        return baseUrl.startsWith("https://");
    }

    /**
     * 为本地图片 fileRef 生成短期签名公网 HTTPS URL。
     * 未配置 https:// 公网基址或路径非法时返回 null。
     */
    public String buildPublicImageUrl(String fileRef) {
        if (!isConfigured() || !isSafeImageRef(fileRef)) {
            return null;
        }
        String trimmed = fileRef.trim();
        long exp = Instant.now().getEpochSecond() + ttlSeconds;
        String sig = sign(trimmed, exp);
        String encodedRef = URLEncoder.encode(trimmed, StandardCharsets.UTF_8);
        return baseUrl + "/api/public/media?ref=" + encodedRef + "&exp=" + exp + "&sig=" + sig;
    }

    /** 校验签名、有效期与路径安全性（常量时间比对） */
    public boolean verify(String fileRef, long exp, String sig) {
        if (sig == null || sig.isBlank() || !isSafeImageRef(fileRef)) {
            return false;
        }
        if (exp < Instant.now().getEpochSecond()) {
            return false;
        }
        String expected = sign(fileRef.trim(), exp);
        return MessageDigest.isEqual(
                expected.getBytes(StandardCharsets.UTF_8),
                sig.trim().getBytes(StandardCharsets.UTF_8)
        );
    }

    public static boolean isSafeImageRef(String fileRef) {
        if (fileRef == null || fileRef.isBlank()) {
            return false;
        }
        String trimmed = fileRef.trim();
        if (trimmed.contains("..") || trimmed.contains("\\") || trimmed.startsWith("/") || trimmed.contains("://")) {
            return false;
        }
        String lower = trimmed.toLowerCase(Locale.ROOT);
        int dot = lower.lastIndexOf('.');
        if (dot <= 0) {
            return false;
        }
        return ALLOWED_IMAGE_EXTS.contains(lower.substring(dot));
    }

    private String sign(String fileRef, long exp) {
        try {
            Mac mac = Mac.getInstance(HMAC_ALG);
            mac.init(new SecretKeySpec(signingKey, HMAC_ALG));
            byte[] digest = mac.doFinal((exp + "\n" + fileRef).getBytes(StandardCharsets.UTF_8));
            return Base64.getUrlEncoder().withoutPadding().encodeToString(digest);
        } catch (Exception e) {
            throw new IllegalStateException("HMAC 签名计算失败", e);
        }
    }

    private static String normalizeBaseUrl(String raw) {
        if (raw == null) {
            return "";
        }
        String s = raw.trim();
        while (s.endsWith("/")) {
            s = s.substring(0, s.length() - 1);
        }
        return s;
    }
}
