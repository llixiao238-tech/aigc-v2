package com.aigc.platform.shared.token;

import com.aigc.platform.shared.common.BusinessException;

/**
 * Token 余额不足异常
 */
public class InsufficientTokenException extends BusinessException {

    public InsufficientTokenException(String message) {
        super("TOKEN_INSUFFICIENT", message);
    }
}
