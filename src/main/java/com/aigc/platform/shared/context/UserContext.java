package com.aigc.platform.shared.context;

/**
 * 用户上下文（ThreadLocal）
 *
 * 写入方：
 * - HTTP 请求线程：AuthInterceptor 在鉴权通过后写入
 * - 异步 Job 线程：TaskRunner 在执行 handler 前从 GenerationJob.userId 写入
 *
 * 读取方：TokenRecorder（扣费记账按真实发起用户）、GenerationJob 创建点（捕获发起人）
 */
public final class UserContext {

    private static final ThreadLocal<Long> USER_ID = new ThreadLocal<>();

    private UserContext() {
    }

    public static void setUserId(Long userId) {
        USER_ID.set(userId);
    }

    /** 当前登录用户 ID，无上下文时返回 null（如系统任务） */
    public static Long get() {
        return USER_ID.get();
    }

    public static void clear() {
        USER_ID.remove();
    }
}
