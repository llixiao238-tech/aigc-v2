package com.aigc.platform.shared.idempotency;

import com.aigc.platform.shared.common.BusinessException;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.util.ContentCachingResponseWrapper;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.LocalDateTime;
import java.util.HexFormat;
import java.util.Optional;

/**
 * 幂等过滤器：写请求携带 Idempotency-Key 时，24 小时内同一凭据 + 同一 key 只真正执行一次。
 *
 * 设计要点：
 * - 作用域用 Authorization 头的 SHA-256，避免不同用户撞同一个 key；
 * - 无凭据的请求（如登录）不做幂等，直接放行；
 * - 命中未过期记录时回放首次响应，并打 Idempotency-Replayed 头；
 * - 响应体超过上限或为流式时只记录状态码，不回放内容。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class IdempotencyFilter extends OncePerRequestFilter {

    public static final String HEADER = "Idempotency-Key";
    public static final String REPLAYED_HEADER = "Idempotency-Replayed";

    private static final int MAX_KEY_LENGTH = 200;
    private static final int MAX_BODY_BYTES = 512 * 1024;
    private static final int MAX_CACHED_BODY_CHARS = 512 * 1024;
    private static final long TTL_HOURS = 24;

    private final IdempotencyRecordRepository repository;

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        String method = request.getMethod();
        boolean write = "POST".equals(method) || "PUT".equals(method)
                || "PATCH".equals(method) || "DELETE".equals(method);
        if (!write) {
            return true;
        }
        String key = request.getHeader(HEADER);
        if (key == null || key.isBlank()) {
            return true;
        }
        // 无凭据的写请求（登录等）不参与幂等，避免跨用户作用域混淆
        String auth = request.getHeader("Authorization");
        return auth == null || auth.isBlank();
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain chain) throws ServletException, IOException {
        String idemKey = request.getHeader(HEADER).trim();
        if (idemKey.length() > MAX_KEY_LENGTH) {
            writeError(response, 400, "IDEMPOTENCY_KEY_TOO_LONG",
                    "Idempotency-Key 长度不能超过 " + MAX_KEY_LENGTH);
            return;
        }

        String scope = sha256(request.getHeader("Authorization"));
        String path = request.getRequestURI();

        Optional<IdempotencyRecord> existing = repository.findByScopeHashAndIdemKey(scope, idemKey);
        if (existing.isPresent() && existing.get().getExpiresAt().isAfter(LocalDateTime.now())) {
            IdempotencyRecord record = existing.get();
            // key 被复用到不同接口：明确拒绝，避免回放错响应
            if (!record.getMethod().equals(request.getMethod()) || !record.getPath().equals(path)) {
                writeError(response, 422, "IDEMPOTENCY_KEY_REUSED",
                        "该 Idempotency-Key 已用于 " + record.getMethod() + " " + record.getPath());
                return;
            }
            replay(response, record);
            log.info("Idempotency replay: key={} {} {}", idemKey, record.getMethod(), path);
            return;
        }
        if (existing.isPresent()) {
            repository.deleteById(existing.get().getId());
        }

        ContentCachingResponseWrapper wrapper = new ContentCachingResponseWrapper(response);
        chain.doFilter(request, wrapper);

        int status = wrapper.getStatus();
        byte[] body = wrapper.getContentAsByteArray();
        String contentType = wrapper.getContentType();

        // 失败响应（5xx / 429）不缓存：这类错误本身就是「可重试」，缓存后重试只会回放同一个错误
        boolean transientFailure = status >= 500 || status == 429;
        boolean cacheable = body.length <= MAX_BODY_BYTES
                && !transientFailure
                && (contentType == null || !contentType.contains("text/event-stream"));
        if (cacheable) {
            try {
                repository.save(IdempotencyRecord.builder()
                        .scopeHash(scope)
                        .idemKey(idemKey)
                        .method(request.getMethod())
                        .path(path)
                        .statusCode(status)
                        .contentType(contentType)
                        .responseBody(truncate(new String(body, StandardCharsets.UTF_8)))
                        .createdAt(LocalDateTime.now())
                        .expiresAt(LocalDateTime.now().plusHours(TTL_HOURS))
                        .build());
            } catch (DataIntegrityViolationException dup) {
                // 并发重复提交：两个请求都执行了，保留先落库的那份
                log.warn("Idempotency record conflict, key={} path={}", idemKey, path);
            } catch (RuntimeException e) {
                log.warn("Failed to persist idempotency record for key={}: {}", idemKey, e.getMessage());
            }
        }

        wrapper.copyBodyToResponse();
    }

    private static void replay(HttpServletResponse response, IdempotencyRecord record) throws IOException {
        response.setStatus(record.getStatusCode());
        if (record.getContentType() != null) {
            response.setContentType(record.getContentType());
        }
        response.setHeader(REPLAYED_HEADER, "true");
        String body = record.getResponseBody();
        if (body != null && !body.isEmpty()) {
            response.setCharacterEncoding(StandardCharsets.UTF_8.name());
            response.getWriter().write(body);
            response.getWriter().flush();
        }
    }

    private static void writeError(HttpServletResponse response, int status, String code, String message)
            throws IOException {
        response.setStatus(status);
        response.setContentType("application/json;charset=UTF-8");
        String escaped = message.replace("\\", "\\\\").replace("\"", "\\\"");
        response.getWriter().write("{\"code\":\"" + code + "\",\"message\":\"" + escaped
                + "\",\"retryable\":false}");
        response.getWriter().flush();
    }

    private static String truncate(String body) {
        return body.length() > MAX_CACHED_BODY_CHARS ? body.substring(0, MAX_CACHED_BODY_CHARS) : body;
    }

    private static String sha256(String value) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(digest.digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception e) {
            throw new BusinessException("INTERNAL_ERROR", "无法计算幂等作用域");
        }
    }
}
