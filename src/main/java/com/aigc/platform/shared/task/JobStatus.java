package com.aigc.platform.shared.task;

/**
 * Job 状态机
 *
 * <pre>
 *         ┌──── retry(≤2, 指数退避) ────┐
 *         ↓                              │
 * PENDING → RUNNING ──成功──→ SUCCEEDED
 *    │        │
 *    │        └──失败──→ FAILED ──重试耗尽──→ FAILED(终态)
 *    └──取消──→ CANCELLED
 * </pre>
 */
public enum JobStatus {
    /** 待执行 */
    PENDING,
    /** 执行中 */
    RUNNING,
    /** 成功 */
    SUCCEEDED,
    /** 失败 */
    FAILED,
    /** 已取消 */
    CANCELLED;

    /**
     * 判断是否为终态
     */
    public boolean isTerminal() {
        return this == SUCCEEDED || this == FAILED || this == CANCELLED;
    }
}
