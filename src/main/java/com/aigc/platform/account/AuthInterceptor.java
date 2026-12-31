package com.aigc.platform.account;

import com.aigc.platform.shared.context.UserContext;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;

import java.io.IOException;
import java.time.LocalDateTime;
import java.util.UUID;

/**
 * 鉴权拦截器
 * 令牌持久化到 auth_token 表（重启不失效、支持过期），
 * 媒体请求（img/video/下载）无法携带 Authorization 头，因此同时支持 Cookie 与 ?token= 传递。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class AuthInterceptor implements HandlerInterceptor {

    private final AccountService accountService;
    private final AuthTokenRepository authTokenRepository;

    public static final String HEADER_AUTH = "Authorization";
    public static final String TOKEN_PREFIX = "Bearer ";
    public static final String COOKIE_AUTH = "AIGC_AUTH";
    /** 登录有效期：7 天 */
    public static final int TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60;
    /** CLI 长效登录有效期：90 天 */
    public static final int CLI_TOKEN_TTL_SECONDS = 90 * 24 * 60 * 60;

    public record IssuedToken(String token, LocalDateTime expiresAt, int ttlSeconds) {}

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        String path = request.getRequestURI();
        // 登录、注册关闭提示、公开内测申请（仅 POST）、访客上报（仅 POST）、健康检查与公开问卷放行
        if (path.equals("/api/login")
                || path.equals("/api/register")
                || (path.equals("/api/beta-requests") && "POST".equalsIgnoreCase(request.getMethod()))
                || (path.equals("/api/visit") && "POST".equalsIgnoreCase(request.getMethod()))
                || path.equals("/api/health")
                || path.startsWith("/api/survey/")
                || (path.equals("/api/public/media") && "GET".equalsIgnoreCase(request.getMethod()))) {
            return true;
        }

        String token = resolveToken(request, path);
        AuthToken authToken = token == null ? null : loadValidToken(token);
        if (authToken == null) {
            writeError(response, 401, "UNAUTHORIZED", "登录已失效，请重新登录");
            return false;
        }

        Long userId = authToken.getUserId();

        // 账号被禁用后既有会话立即失效（ADM-03）
        UserAccount current = accountService.getById(userId);
        if (current.isDisabled()) {
            authTokenRepository.deleteByUser(userId);
            writeError(response, 403, "ACCOUNT_DISABLED", "账号已被禁用，请联系管理员");
            return false;
        }

        // 管理后台接口统一角色门槛：教师或平台管理员
        if (path.startsWith("/api/admin/")) {
            UserAccount account = accountService.getById(userId);
            UserAccount.Role role = account.getRole();
            if (role != UserAccount.Role.TEACHER && role != UserAccount.Role.ADMIN) {
                writeError(response, 403, "FORBIDDEN", "需要教师或管理员权限");
                return false;
            }
        }

        // 将 userId 存入 request 属性
        request.setAttribute("userId", userId);
        // 同步写入 ThreadLocal 用户上下文（供 TokenRecorder / Job 创建点等深层读取）
        UserContext.setUserId(userId);
        // 浏览器媒体请求不带 Authorization 头：把令牌同步到 Cookie，保证 /api/files 可用
        Cookie existing = findCookie(request, COOKIE_AUTH);
        if (existing == null || !token.equals(existing.getValue())) {
            response.addCookie(buildCookie(token, TOKEN_TTL_SECONDS));
        }
        return true;
    }

    @Override
    public void afterCompletion(HttpServletRequest request, HttpServletResponse response, Object handler, Exception ex) {
        // 请求线程结束后清理，防止线程池复用导致用户串号
        UserContext.clear();
    }

    /**
     * 生成 token 并持久化（默认 7 天）
     */
    public String createToken(Long userId) {
        return createTokenWithExpiry(userId, TOKEN_TTL_SECONDS).token();
    }

    /**
     * 按指定有效期生成 token 并持久化（支持 CLI 90 天长效令牌）
     */
    public IssuedToken createTokenWithExpiry(Long userId, int ttlSeconds) {
        int effectiveTtl = ttlSeconds > 0 ? ttlSeconds : TOKEN_TTL_SECONDS;
        String token = UUID.randomUUID().toString().replace("-", "");
        LocalDateTime now = LocalDateTime.now();
        LocalDateTime expiresAt = now.plusSeconds(effectiveTtl);
        authTokenRepository.save(AuthToken.builder()
                .token(token)
                .userId(userId)
                .createdAt(now)
                .expiresAt(expiresAt)
                .build());
        // 顺带清理长期过期的令牌，避免表无限增长
        authTokenRepository.deleteExpired(now.minusDays(1));
        log.info("Token created for user {} (ttlSeconds={})", userId, effectiveTtl);
        return new IssuedToken(token, expiresAt, effectiveTtl);
    }

    /**
     * 移除 token（登出）
     */
    public void revokeToken(String token) {
        if (token != null && !token.isBlank()) {
            authTokenRepository.deleteToken(token);
        }
    }

    /**
     * 让某个用户的所有令牌失效（改密、禁用账号时使用）
     */
    public void revokeAllForUser(Long userId) {
        if (userId != null) {
            authTokenRepository.deleteByUser(userId);
        }
    }

    /**
     * 构造鉴权 Cookie（供登录接口下发、登出接口清除）
     */
    public static Cookie buildCookie(String token, int maxAgeSeconds) {
        Cookie cookie = new Cookie(COOKIE_AUTH, token == null ? "" : token);
        cookie.setPath("/");
        cookie.setHttpOnly(true);
        cookie.setMaxAge(maxAgeSeconds);
        cookie.setAttribute("SameSite", "Lax");
        return cookie;
    }

    /**
     * 清除鉴权 Cookie
     */
    public static Cookie clearCookie() {
        return buildCookie("", 0);
    }

    /**
     * 依次从 Authorization 头、Cookie、查询参数（仅文件端点）解析令牌
     */
    private String resolveToken(HttpServletRequest request, String path) {
        String auth = request.getHeader(HEADER_AUTH);
        if (auth != null && auth.startsWith(TOKEN_PREFIX)) {
            String headerToken = auth.substring(TOKEN_PREFIX.length()).trim();
            if (!headerToken.isEmpty()) {
                return headerToken;
            }
        }
        Cookie cookie = findCookie(request, COOKIE_AUTH);
        if (cookie != null && cookie.getValue() != null && !cookie.getValue().isBlank()) {
            return cookie.getValue();
        }
        if (path.startsWith("/api/files/")
                || path.endsWith("/stream")
                || path.endsWith("/workflow/events")
                || path.contains("/visual-ref/proxy")
                || path.startsWith("/api/flow/asr/ws")) {
            String paramToken = request.getParameter("token");
            if (paramToken != null && !paramToken.isBlank()) {
                return paramToken.trim();
            }
        }
        return null;
    }

    private AuthToken loadValidToken(String token) {
        AuthToken authToken = authTokenRepository.findByToken(token).orElse(null);
        if (authToken == null) {
            return null;
        }
        if (authToken.isExpired()) {
            authTokenRepository.deleteToken(token);
            return null;
        }
        return authToken;
    }

    private static Cookie findCookie(HttpServletRequest request, String name) {
        Cookie[] cookies = request.getCookies();
        if (cookies == null) {
            return null;
        }
        for (Cookie cookie : cookies) {
            if (name.equals(cookie.getName())) {
                return cookie;
            }
        }
        return null;
    }

    private void writeError(HttpServletResponse response, int status, String code, String message) {
        response.setStatus(status);
        response.setContentType("application/json;charset=UTF-8");
        try {
            response.getWriter().write("{\"code\":\"" + code + "\",\"message\":\"" + message + "\"}");
        } catch (IOException e) {
            log.warn("Failed to write {} response body", status, e);
        }
    }
}
