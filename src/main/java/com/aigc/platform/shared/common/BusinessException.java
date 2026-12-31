package com.aigc.platform.shared.common;

/**
 * 业务异常基类
 * 所有自定义业务异常继承此类，携带错误码
 */
public class BusinessException extends RuntimeException {

    private final String code;
    private final Object detail;

    public BusinessException(String code, String message) {
        super(message);
        this.code = code;
        this.detail = null;
    }

    public BusinessException(String code, String message, Object detail) {
        super(message);
        this.code = code;
        this.detail = detail;
    }

    public String getCode() {
        return code;
    }

    public Object getDetail() {
        return detail;
    }
}
