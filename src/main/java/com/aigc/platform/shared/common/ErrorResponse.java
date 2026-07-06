package com.aigc.platform.shared.common;

import com.fasterxml.jackson.annotation.JsonInclude;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * 统一错误响应信封
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@JsonInclude(JsonInclude.Include.NON_NULL)
public class ErrorResponse {

    /** 错误码（如 TOKEN_INSUFFICIENT、JOB_FAILED、NOT_FOUND） */
    private String code;

    /** 用户友好的错误信息 */
    private String message;

    /** 详细错误信息（用于排障，可不返回前端） */
    private Object detail;

    public static ErrorResponse of(String code, String message, Object detail) {
        return new ErrorResponse(code, message, detail);
    }

    public static ErrorResponse of(String code, String message) {
        return new ErrorResponse(code, message, null);
    }
}
