package com.aigc.platform.shared.common;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.aspectj.lang.ProceedingJoinPoint;
import org.aspectj.lang.annotation.Around;
import org.aspectj.lang.annotation.Aspect;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

/**
 * SQLite 写冲突自动重试切面
 *
 * 包在事务切面的外层（HIGHEST_PRECEDENCE），因此重试时会重新开启一个新事务，
 * 从而绕开 SQLITE_BUSY_SNAPSHOT（该错误无法靠等待解决，必须整体重试）。
 *
 * 安全性前提：只拦截声明了 @Transactional 的方法——这类方法约定为纯本地数据库操作，
 * 不含外部模型调用（生成类 Handler 已按要求移除事务注解），因此重试是幂等安全的。
 */
@Slf4j
@Aspect
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
@RequiredArgsConstructor
public class SqliteBusyRetryAspect {

    private final SqliteBusyRetry sqliteBusyRetry;

    @Around("@annotation(org.springframework.transaction.annotation.Transactional)")
    public Object retryOnBusy(ProceedingJoinPoint joinPoint) throws Throwable {
        String action = joinPoint.getSignature().getDeclaringType().getSimpleName()
                + "#" + joinPoint.getSignature().getName();
        return sqliteBusyRetry.execute(action, () -> {
            try {
                return joinPoint.proceed();
            } catch (RuntimeException | Error e) {
                throw e;
            } catch (Throwable t) {
                throw new IllegalStateException(t);
            }
        });
    }
}
