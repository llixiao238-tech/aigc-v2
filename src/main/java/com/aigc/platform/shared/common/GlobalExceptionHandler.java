package com.aigc.platform.shared.common;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.extern.slf4j.Slf4j;
import org.apache.catalina.connector.ClientAbortException;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.validation.FieldError;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.async.AsyncRequestNotUsableException;
import org.springframework.web.context.request.async.AsyncRequestTimeoutException;
import org.springframework.web.servlet.NoHandlerFoundException;

import java.io.IOException;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * 全局异常处理
 * 统一返回 {code, message, detail} 错误信封
 */
@Slf4j
@RestControllerAdvice
public class GlobalExceptionHandler {

    /**
     * 业务异常 → 按错误码映射状态码（缺省 400）
     */
    @ExceptionHandler(BusinessException.class)
    public ResponseEntity<ErrorResponse> handleBusiness(BusinessException ex) {
        log.warn("Business exception: [{}] {}", ex.getCode(), ex.getMessage());
        HttpStatus status = switch (ex.getCode() == null ? "" : ex.getCode()) {
            case "FORBIDDEN" -> HttpStatus.FORBIDDEN;
            case "CONFLICT" -> HttpStatus.CONFLICT;
            case "INSUFFICIENT_CREDITS" -> HttpStatus.PAYMENT_REQUIRED;
            // 429 让程序化调用方能直接按状态码做退避重试
            case "TOO_MANY_ACTIVE_JOBS" -> HttpStatus.TOO_MANY_REQUESTS;
            default -> HttpStatus.BAD_REQUEST;
        };
        return ResponseEntity
                .status(status)
                .body(ErrorResponse.of(ex.getCode(), ex.getMessage(), ex.getDetail()));
    }

    /**
     * 参数校验异常 → 400
     */
    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ErrorResponse> handleValidation(MethodArgumentNotValidException ex) {
        Map<String, String> errors = ex.getBindingResult()
                .getFieldErrors()
                .stream()
                .collect(Collectors.toMap(
                        FieldError::getField,
                        fe -> fe.getDefaultMessage() != null ? fe.getDefaultMessage() : "invalid",
                        (a, b) -> a));
        return ResponseEntity
                .status(HttpStatus.BAD_REQUEST)
                .body(ErrorResponse.of("VALIDATION_FAILED", "参数校验失败", errors));
    }

    /**
     * 资源不存在 → 404
     */
    @ExceptionHandler(NoHandlerFoundException.class)
    public ResponseEntity<ErrorResponse> handleNotFound(NoHandlerFoundException ex) {
        return ResponseEntity
                .status(HttpStatus.NOT_FOUND)
                .body(ErrorResponse.of("NOT_FOUND", "请求的资源不存在"));
    }

    /**
     * 静态资源链未命中（无匹配路由）→ 404
     */
    @ExceptionHandler(org.springframework.web.servlet.resource.NoResourceFoundException.class)
    public ResponseEntity<ErrorResponse> handleNoResource(org.springframework.web.servlet.resource.NoResourceFoundException ex) {
        return ResponseEntity
                .status(HttpStatus.NOT_FOUND)
                .body(ErrorResponse.of("NOT_FOUND", "请求的资源不存在"));
    }

    /**
     * 非法参数 → 400
     */
    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<ErrorResponse> handleIllegalArg(IllegalArgumentException ex) {
        return ResponseEntity
                .status(HttpStatus.BAD_REQUEST)
                .body(ErrorResponse.of("BAD_REQUEST", ex.getMessage()));
    }

    /**
     * 客户端主动断连 / SSE 异步连接失效或超时 → 静默返回 null，避免刷屏 500 与
     * HttpMessageNotWritableException (No converter for ErrorResponse with text/event-stream)
     */
    @ExceptionHandler({
            ClientAbortException.class,
            AsyncRequestNotUsableException.class,
            AsyncRequestTimeoutException.class
    })
    public ResponseEntity<Void> handleClientDisconnect(Exception ex) {
        log.debug("Silenced client disconnect / async stream termination ({}): {}",
                ex.getClass().getSimpleName(), ex.getMessage());
        return null;
    }

    /**
     * 已提交响应或 SSE 流上的 IOException → 静默返回 null；普通接口 IO 异常走统一 500 归类
     */
    @ExceptionHandler(IOException.class)
    public ResponseEntity<ErrorResponse> handleIoException(
            IOException ex, HttpServletRequest request, HttpServletResponse response) {
        if (shouldSilenceStreamDisconnect(ex, request, response)) {
            log.debug("Silenced committed/SSE IOException ({}): {}", ex.getClass().getSimpleName(), ex.getMessage());
            return null;
        }
        return handleGeneric(ex, request, response);
    }

    /**
     * 其他未捕获异常 -> 500
     * 返回具体原因：按根因分类给出数据库/外部接口问题的中文描述，
     * 其余异常附根因类名与消息，前端可直接展示排障
     */
    @ExceptionHandler(Exception.class)
    public ResponseEntity<ErrorResponse> handleGeneric(
            Exception ex, HttpServletRequest request, HttpServletResponse response) {
        if (shouldSilenceStreamDisconnect(ex, request, response)) {
            log.debug("Silenced client-abort / committed-SSE exception ({}): {}",
                    ex.getClass().getSimpleName(), ex.getMessage());
            return null;
        }
        log.error("Unhandled exception", ex);
        // 响应头已锁定为 text/event-stream 时，绝不返回 ErrorResponse 触发二次 HttpMessageNotWritableException
        if (isSseResponseContentType(response)) {
            return null;
        }
        Throwable root = rootCause(ex);
        String reason = describeRootCause(root);

        // 上游模型/存储问题单独归类：CLI 与 Agent 需要「可重试」的明确信号，
        // 否则只能看到一个 500 + 中文文案，无法判断该不该退避重试。
        UpstreamKind kind = classify(root);
        if (kind != null) {
            return ResponseEntity
                    .status(kind.status)
                    .body(ErrorResponse.of(kind.code, kind.message,
                            root.getClass().getName() + ": " + root.getMessage()));
        }

        return ResponseEntity
                .status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(ErrorResponse.of("INTERNAL_ERROR", reason,
                        root.getClass().getName() + ": " + root.getMessage()));
    }

    private static boolean shouldSilenceStreamDisconnect(
            Throwable ex, HttpServletRequest request, HttpServletResponse response) {
        if (containsClientDisconnect(ex)) {
            return true;
        }
        if (response != null && response.isCommitted()) {
            return true;
        }
        return containsIoException(ex) && isSseContext(request, response);
    }

    private static boolean containsClientDisconnect(Throwable ex) {
        Throwable cur = ex;
        int guard = 0;
        while (cur != null && guard++ < 16) {
            if (cur instanceof ClientAbortException
                    || cur instanceof AsyncRequestNotUsableException
                    || cur instanceof AsyncRequestTimeoutException) {
                return true;
            }
            cur = cur.getCause();
        }
        return false;
    }

    private static boolean containsIoException(Throwable ex) {
        Throwable cur = ex;
        int guard = 0;
        while (cur != null && guard++ < 16) {
            if (cur instanceof IOException) {
                return true;
            }
            cur = cur.getCause();
        }
        return false;
    }

    private static boolean isSseResponseContentType(HttpServletResponse response) {
        if (response == null) return false;
        String ct = response.getContentType();
        return ct != null && ct.toLowerCase(java.util.Locale.ROOT).startsWith(MediaType.TEXT_EVENT_STREAM_VALUE);
    }

    private static boolean isSseContext(HttpServletRequest request, HttpServletResponse response) {
        if (isSseResponseContentType(response)) return true;
        if (request == null) return false;
        String accept = request.getHeader("Accept");
        return accept != null && accept.toLowerCase(java.util.Locale.ROOT).contains(MediaType.TEXT_EVENT_STREAM_VALUE);
    }

    /** 归类后的上游/存储故障 */
    private record UpstreamKind(String code, HttpStatus status, String message) {
    }

    /**
     * 把根因归类为可机器处理的错误码；无法归类返回 null（走通用 500）
     */
    private static UpstreamKind classify(Throwable root) {
        String cls = root.getClass().getName();
        String msg = root.getMessage() == null ? "" : root.getMessage();
        String lower = (cls + " " + msg).toLowerCase(java.util.Locale.ROOT);

        // 账户欠费 / 额度用尽 / 限流
        if (lower.contains("overdue") || lower.contains("insufficient balance")
                || lower.contains("quota") || lower.contains("too many requests")
                || lower.contains("rate limit") || lower.contains("429")) {
            return new UpstreamKind("UPSTREAM_QUOTA_EXCEEDED", HttpStatus.TOO_MANY_REQUESTS,
                    "上游模型额度或账户余额不足，请稍后重试或充值");
        }
        // 上游鉴权失败：重试无意义
        if (lower.contains("401") || lower.contains("unauthorized")
                || lower.contains("invalid api key") || lower.contains("authentication")) {
            return new UpstreamKind("UPSTREAM_AUTH_FAILED", HttpStatus.BAD_GATEWAY,
                    "上游模型鉴权失败，请检查模型 API Key 配置");
        }
        // 超时
        if (root instanceof java.net.SocketTimeoutException
                || lower.contains("timed out") || lower.contains("timeout")) {
            return new UpstreamKind("UPSTREAM_TIMEOUT", HttpStatus.GATEWAY_TIMEOUT,
                    "上游服务响应超时，可安全重试");
        }
        // SQLite 写锁冲突
        if (lower.contains("sqlite_busy") || lower.contains("database is locked")) {
            return new UpstreamKind("DB_BUSY", HttpStatus.SERVICE_UNAVAILABLE,
                    "数据库写入繁忙，请稍后重试");
        }
        // 连接不可用
        if (root instanceof java.net.SocketException
                || lower.contains("connection reset") || lower.contains("connection refused")) {
            return new UpstreamKind("UPSTREAM_UNAVAILABLE", HttpStatus.SERVICE_UNAVAILABLE,
                    "上游服务不可用，请稍后重试");
        }
        return null;
    }

    /** 沿 cause 链取最深层根因 */
    private static Throwable rootCause(Throwable ex) {
        Throwable cur = ex;
        while (cur.getCause() != null && cur.getCause() != cur) {
            cur = cur.getCause();
        }
        return cur;
    }

    /** 把根因翻译成可直接展示给用户的中文原因（超长截断） */
    private static String describeRootCause(Throwable root) {
        String cls = root.getClass().getSimpleName();
        String msg = root.getMessage() == null ? "" : root.getMessage();
        String lower = msg.toLowerCase(java.util.Locale.ROOT);
        String shortMsg = msg.length() > 300 ? msg.substring(0, 300) + "..." : msg;
        if (lower.contains("sqlit") || lower.contains("database is locked")) {
            if (msg.contains("SQLITE_BUSY") || lower.contains("database is locked")) {
                return "数据库繁忙（有其他写入占用），请稍后重试";
            }
            if (msg.contains("SQLITE_CORRUPT") || lower.contains("malformed")) {
                return "数据库文件损坏（disk image malformed），请联系管理员检查数据文件";
            }
            if (msg.contains("no transaction is active")) {
                return "数据库事务状态异常，请重试；若持续出现请联系管理员检查数据库";
            }
            if (msg.contains("SQLITE_CONSTRAINT")) {
                return "数据库约束冲突：" + shortMsg;
            }
            if (msg.contains("SQLITE_READONLY") || msg.contains("SQLITE_CANTOPEN")) {
                return "数据库文件不可写，请检查文件权限";
            }
            return "数据库错误：" + shortMsg;
        }
        if (root instanceof java.net.SocketTimeoutException
                || lower.contains("timed out") || lower.contains("timeout")) {
            return "调用外部 AI 接口超时（服务未响应），请稍后重试";
        }
        if (root instanceof java.net.SocketException
                || lower.contains("connection reset") || lower.contains("connection refused")) {
            return "与外部 AI 接口的连接被中断，请稍后重试";
        }
        if (msg.isEmpty()) {
            return "服务器内部错误（" + cls + "）";
        }
        return "服务器内部错误：" + shortMsg + "（" + cls + "）";
    }
}
