package com.aigc.platform.account;

import com.aigc.platform.shared.common.BusinessException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * 极简鉴权拦截器
 * 原型阶段使用内存 token store
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class AuthInterceptor implements HandlerInterceptor {

    private final AccountService accountService;

    /** token -> userId 的内存映射 */
    private static final Map<String, Long> tokenStore = new ConcurrentHashMap<>();

    public static final String HEADER_AUTH = "Authorization";
    public static final String TOKEN_PREFIX = "Bearer ";

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        String path = request.getRequestURI();
        // 登录与健康检查放行
        if (path.equals("/api/login") || path.equals("/api/health") || path.startsWith("/api/files/")) {
            return true;
        }

        String auth = request.getHeader(HEADER_AUTH);
        if (auth == null || !auth.startsWith(TOKEN_PREFIX)) {
            response.setStatus(401);
            return false;
        }

        String token = auth.substring(TOKEN_PREFIX.length());
        Long userId = tokenStore.get(token);
        if (userId == null) {
            response.setStatus(401);
            return false;
        }

        // 将 userId 存入 request 属性
        request.setAttribute("userId", userId);
        return true;
    }

    /**
     * 生成 token 并存储
     */
    public String createToken(Long userId) {
        String token = UUID.randomUUID().toString().replace("-", "");
        tokenStore.put(token, userId);
        log.info("Token created for user {}", userId);
        return token;
    }

    /**
     * 移除 token（登出）
     */
    public void revokeToken(String token) {
        tokenStore.remove(token);
    }
}
