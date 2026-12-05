package com.aigc.platform.shared.common;

import com.fasterxml.jackson.annotation.JsonInclude;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * 统一错误响应信封
 *
 * code / message 面向人，retryable / hint 面向程序（CLI / MCP / Agent）：
 * 调用方不必解析中文文案，凭 retryable 就能决定重试还是改参数。
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@JsonInclude(JsonInclude.Include.NON_NULL)
public class ErrorResponse {

    /** 错误码（如 TOKEN_INSUFFICIENT、UPSTREAM_TIMEOUT、NOT_FOUND） */
    private String code;

    /** 用户友好的错误信息 */
    private String message;

    /** 详细错误信息（用于排障，可不返回前端） */
    private Object detail;

    /** 是否可用同一请求（或同一 Idempotency-Key）重试 */
    private Boolean retryable;

    /** 下一步动作建议 */
    private String hint;

    public static ErrorResponse of(String code, String message, Object detail) {
        return ErrorResponse.builder()
                .code(code)
                .message(message)
                .detail(detail)
                .retryable(RetryPolicy.isRetryable(code))
                .hint(RetryPolicy.hint(code))
                .build();
    }

    public static ErrorResponse of(String code, String message) {
        return of(code, message, null);
    }

    public static ErrorResponse of(String code, String message, Object detail, boolean retryable) {
        return ErrorResponse.builder()
                .code(code)
                .message(message)
                .detail(detail)
                .retryable(retryable)
                .hint(RetryPolicy.hint(code))
                .build();
    }
}
