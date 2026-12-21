package com.aigc.platform.flow;

import com.aigc.platform.account.AuthInterceptor;
import com.aigc.platform.account.AuthToken;
import com.aigc.platform.account.AuthTokenRepository;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.http.server.ServerHttpRequest;
import org.springframework.http.server.ServerHttpResponse;
import org.springframework.http.server.ServletServerHttpRequest;
import org.springframework.web.socket.WebSocketHandler;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;
import org.springframework.web.socket.server.HandshakeInterceptor;
import org.springframework.web.socket.server.standard.ServletServerContainerFactoryBean;

import java.util.Map;

/**
 * Flow 语音画布 WebSocket 配置：
 * 仅暴露轻量无状态 ASR 透传端点 /api/flow/asr/ws，复用平台 AuthToken 鉴权。
 */
@Slf4j
@Configuration
@EnableWebSocket
@RequiredArgsConstructor
public class FlowWebSocketConfig implements WebSocketConfigurer {

    private final FlowAsrProxyHandler flowAsrProxyHandler;
    private final AuthTokenRepository authTokenRepository;

    @Override
    public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
        registry.addHandler(flowAsrProxyHandler, "/api/flow/asr/ws")
                .addInterceptors(new FlowAsrHandshakeInterceptor(authTokenRepository))
                .setAllowedOriginPatterns("*");
    }

    @Bean
    public ServletServerContainerFactoryBean createWebSocketContainer() {
        ServletServerContainerFactoryBean container = new ServletServerContainerFactoryBean();
        container.setMaxTextMessageBufferSize(256 * 1024);
        container.setMaxBinaryMessageBufferSize(256 * 1024);
        container.setMaxSessionIdleTimeout(10 * 60 * 1000L);
        return container;
    }

    private static class FlowAsrHandshakeInterceptor implements HandshakeInterceptor {
        private final AuthTokenRepository authTokenRepository;

        private FlowAsrHandshakeInterceptor(AuthTokenRepository authTokenRepository) {
            this.authTokenRepository = authTokenRepository;
        }

        @Override
        public boolean beforeHandshake(ServerHttpRequest request, ServerHttpResponse response,
                                       WebSocketHandler wsHandler, Map<String, Object> attributes) {
            if (!(request instanceof ServletServerHttpRequest servletReq)) {
                response.setStatusCode(HttpStatus.FORBIDDEN);
                return false;
            }
            HttpServletRequest http = servletReq.getServletRequest();
            String token = extractToken(http);
            if (token == null || token.isBlank()) {
                response.setStatusCode(HttpStatus.UNAUTHORIZED);
                return false;
            }
            AuthToken authToken = authTokenRepository.findByToken(token).orElse(null);
            if (authToken == null || authToken.isExpired()) {
                if (authToken != null) {
                    authTokenRepository.deleteToken(token);
                }
                response.setStatusCode(HttpStatus.UNAUTHORIZED);
                return false;
            }
            attributes.put("userId", authToken.getUserId());
            return true;
        }

        @Override
        public void afterHandshake(ServerHttpRequest request, ServerHttpResponse response,
                                   WebSocketHandler wsHandler, Exception exception) {
            // no-op
        }

        private String extractToken(HttpServletRequest req) {
            String auth = req.getHeader(AuthInterceptor.HEADER_AUTH);
            if (auth != null && auth.startsWith(AuthInterceptor.TOKEN_PREFIX)) {
                String t = auth.substring(AuthInterceptor.TOKEN_PREFIX.length()).trim();
                if (!t.isEmpty()) return t;
            }
            String q = req.getParameter("token");
            if (q != null && !q.isBlank()) {
                return q.trim();
            }
            Cookie[] cookies = req.getCookies();
            if (cookies != null) {
                for (Cookie c : cookies) {
                    if (AuthInterceptor.COOKIE_AUTH.equals(c.getName()) && c.getValue() != null && !c.getValue().isBlank()) {
                        return c.getValue().trim();
                    }
                }
            }
            return null;
        }
    }
}
