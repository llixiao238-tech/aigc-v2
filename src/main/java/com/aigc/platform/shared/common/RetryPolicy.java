package com.aigc.platform.shared.common;

import java.util.Set;

/**
 * 错误语义：给每个错误码标注「是否可重试」与「下一步建议」。
 *
 * 面向程序化调用方（CLI / MCP / Agent）：它们需要在不理解中文文案的前提下，
 * 单凭 code + retryable 就能决定是重试、改参数，还是放弃。
 */
public final class RetryPolicy {

    /** 同一请求原样重试有可能成功的错误码 */
    private static final Set<String> RETRYABLE = Set.of(
            "TOO_MANY_ACTIVE_JOBS",
            "JOB_FAILED",
            "UPSTREAM_TIMEOUT",
            "UPSTREAM_QUOTA_EXCEEDED",
            "UPSTREAM_UNAVAILABLE",
            "DB_BUSY",
            "IDEMPOTENT_IN_FLIGHT",
            "CONFLICT"
    );

    private RetryPolicy() {
    }

    public static boolean isRetryable(String code) {
        return code != null && RETRYABLE.contains(code);
    }

    /**
     * 给调用方的下一步动作建议（简短、可执行）
     */
    public static String hint(String code) {
        if (code == null) {
            return null;
        }
        return switch (code) {
            case "TOO_MANY_ACTIVE_JOBS" -> "等待部分任务结束（可用 job wait 轮询），再携带同一 Idempotency-Key 重试";
            case "UPSTREAM_QUOTA_EXCEEDED" -> "上游模型额度或账户余额不足，稍后重试；请求已幂等，重试不会重复扣费";
            case "UPSTREAM_TIMEOUT" -> "上游响应超时，携带同一 Idempotency-Key 重试是安全的";
            case "UPSTREAM_UNAVAILABLE" -> "上游服务不可用，稍后重试";
            case "UPSTREAM_AUTH_FAILED" -> "上游鉴权失败，请检查模型 API Key 配置，重试不会成功";
            case "DB_BUSY" -> "数据库写入繁忙，稍后重试";
            case "IDEMPOTENT_IN_FLIGHT" -> "相同 Idempotency-Key 的请求仍在执行，稍后查询或重试";
            case "INVALID", "VALIDATION_FAILED", "BAD_REQUEST" -> "请求参数不合法，修正后重试（原样重试不会成功）";
            case "FORBIDDEN", "UNAUTHORIZED" -> "当前凭据无权执行该操作，请检查登录状态或账号角色";
            case "NOT_FOUND" -> "目标资源不存在，请先 list 确认 id";
            case "CONFLICT" -> "资源状态冲突，重新读取最新状态后再试";
            case "TOKEN_INSUFFICIENT" -> "积分不足，需要充值后再试";
            case "INVALID_STATUS" -> "任务或资源当前状态不允许该操作";
            default -> null;
        };
    }
}
