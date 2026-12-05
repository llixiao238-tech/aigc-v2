package com.aigc.platform.shared.common;

import java.net.InetAddress;
import java.net.URI;
import java.net.URISyntaxException;
import java.net.UnknownHostException;
import java.util.Locale;

/**
 * 外部地址安全校验（防 SSRF）
 * 自定义模型允许用户填写请求地址，必须限制为公网 http/https：
 * 1. 仅允许 http / https 协议，且必须有主机名；
 * 2. 拒绝 localhost、*.local、*.internal 等内部域名；
 * 3. 拒绝回环 / 站点内网 / 链路本地 / 保留网段（IPv4 与 IPv6 字面量）；
 * 4. 域名解析结果若落在上述网段同样拒绝。
 */
public final class SafeUrlValidator {

    private SafeUrlValidator() {
    }

    public static void requirePublicHttpUrl(String rawUrl) {
        String url = rawUrl == null ? "" : rawUrl.trim();
        if (url.isEmpty()) {
            throw new BusinessException("EMPTY_BASE_URL", "请填写请求地址");
        }
        URI uri;
        try {
            uri = new URI(url);
        } catch (URISyntaxException e) {
            throw new BusinessException("BAD_BASE_URL", "请求地址格式不正确");
        }
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
        if (!scheme.equals("http") && !scheme.equals("https")) {
            throw new BusinessException("BAD_BASE_URL", "请求地址必须以 http:// 或 https:// 开头");
        }
        String host = uri.getHost();
        if (host == null || host.isBlank()) {
            throw new BusinessException("BAD_BASE_URL", "请求地址缺少主机名");
        }
        String normalized = host.toLowerCase(Locale.ROOT);
        if (normalized.equals("localhost") || normalized.endsWith(".localhost")
                || normalized.endsWith(".local") || normalized.endsWith(".internal")) {
            throw new BusinessException("BLOCKED_BASE_URL", "请求地址不允许使用本机或内网域名");
        }
        if (isPrivateLiteral(normalized)) {
            throw new BusinessException("BLOCKED_BASE_URL", "请求地址不允许指向内网或保留网段");
        }
        // 域名解析结果校验：解析失败放行（实际请求会失败），解析到内网则拒绝
        try {
            for (InetAddress address : InetAddress.getAllByName(host)) {
                if (address.isLoopbackAddress() || address.isSiteLocalAddress()
                        || address.isLinkLocalAddress() || address.isAnyLocalAddress()
                        || address.isMulticastAddress()) {
                    throw new BusinessException("BLOCKED_BASE_URL", "请求地址解析到内网地址，已被拒绝");
                }
            }
        } catch (UnknownHostException ignored) {
            // 域名暂不可解析：交由其后的连通性测试暴露问题
        }
    }

    /** 判断是否为内网 / 保留网段的 IP 字面量 */
    private static boolean isPrivateLiteral(String host) {
        String h = host;
        if (h.startsWith("[") && h.endsWith("]")) {
            h = h.substring(1, h.length() - 1);
        }
        if (h.contains(":")) {
            return h.equals("::1") || h.equals("::")
                    || h.startsWith("fc") || h.startsWith("fd")
                    || h.startsWith("fe80")
                    || h.startsWith("::ffff:127.") || h.startsWith("::ffff:10.")
                    || h.startsWith("::ffff:192.168.");
        }
        String[] parts = h.split("\\.");
        if (parts.length != 4) {
            return false;
        }
        int[] nums = new int[4];
        for (int i = 0; i < 4; i++) {
            try {
                nums[i] = Integer.parseInt(parts[i]);
            } catch (NumberFormatException e) {
                return false;
            }
        }
        if (nums[0] == 0 || nums[0] == 10 || nums[0] == 127) {
            return true;
        }
        if (nums[0] == 169 && nums[1] == 254) {
            return true;
        }
        if (nums[0] == 172 && nums[1] >= 16 && nums[1] <= 31) {
            return true;
        }
        if (nums[0] == 192 && nums[1] == 168) {
            return true;
        }
        if (nums[0] == 100 && nums[1] >= 64 && nums[1] <= 127) {
            return true;
        }
        return nums[0] >= 224;
    }
}
