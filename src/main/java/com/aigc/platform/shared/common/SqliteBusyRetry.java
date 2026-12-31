package com.aigc.platform.shared.common;

import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.util.Locale;
import java.util.concurrent.ThreadLocalRandom;
import java.util.function.Supplier;

/**
 * SQLite 写冲突重试工具
 *
 * SQLite 在 WAL 模式下有两种写冲突：
 * 1. SQLITE_BUSY：写锁被其他连接占用，理论上 busy_timeout 可以等待；
 * 2. SQLITE_BUSY_SNAPSHOT：本事务先读表固定了 WAL 快照，期间其他连接提交了写入，
 *    本事务再写就必然失败——这种冲突 **busy_timeout 完全无效**，只能回滚整个事务重试。
 *
 * 因此凡是「写库」的动作都建议包一层本工具：遇到上述两类错误时放弃当前事务、
 * 按退避间隔重试整段动作。仅可用于幂等的纯本地写库动作，绝不可包裹模型调用。
 */
@Slf4j
@Component
public class SqliteBusyRetry {

    /**
     * 最大尝试次数（含首次）。
     * 实测高并发突发提交时，配合随机抖动可打散锁步重试风暴，提高到 10 次避免 503 DB_BUSY。
     */
    private static final int MAX_ATTEMPTS = 10;

    /** 首次退避毫秒数，按 attempt² 递增 */
    private static final long BASE_BACKOFF_MS = 40L;

    /** 单次退避上限，避免 attempt² 把等待拉得太长 */
    private static final long MAX_BACKOFF_MS = 400L;

    public <T> T execute(String action, Supplier<T> supplier) {
        RuntimeException last = null;
        for (int attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
            try {
                return supplier.get();
            } catch (RuntimeException e) {
                if (!isBusy(e)) {
                    throw e;
                }
                last = e;
                if (attempt == MAX_ATTEMPTS) {
                    log.error("SQLite 写冲突重试 {} 次仍失败：{}（{}）", MAX_ATTEMPTS, action, rootMessage(e));
                    throw e;
                }
                long jitter = ThreadLocalRandom.current().nextLong(10, 45);
                long backoff = Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * attempt * attempt) + jitter;
                log.warn("SQLite 写冲突，重试 {}/{}：{}（{}ms 后重试）", attempt, MAX_ATTEMPTS, action, backoff);
                try {
                    Thread.sleep(backoff);
                } catch (InterruptedException ie) {
                    Thread.currentThread().interrupt();
                    throw e;
                }
            }
        }
        throw last;
    }

    public void executeVoid(String action, Runnable runnable) {
        execute(action, () -> {
            runnable.run();
            return null;
        });
    }

    /** 判断异常链上是否为 SQLite 写冲突 */
    public static boolean isBusy(Throwable e) {
        Throwable current = e;
        while (current != null) {
            String msg = current.getMessage();
            if (msg != null) {
                String lower = msg.toLowerCase(Locale.ROOT);
                if (lower.contains("sqlite_busy")
                        || lower.contains("database is locked")
                        || lower.contains("database table is locked")) {
                    return true;
                }
            }
            current = current.getCause() == current ? null : current.getCause();
        }
        return false;
    }

    private static String rootMessage(Throwable e) {
        Throwable current = e;
        while (current.getCause() != null && current.getCause() != current) {
            current = current.getCause();
        }
        return current.getMessage();
    }
}
