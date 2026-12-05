package com.aigc.platform.shared.task;

/**
 * 任务执行器接口
 * 每种 JobType 对应一个实现，负责调 ModelAdapter 并返回结果
 */
public interface JobHandler {

    /**
     * 获取此 handler 处理的任务类型
     */
    JobType getJobType();

    /**
     * 执行任务
     *
     * @param job 任务实体（含 input 参数）
     * @return 执行结果（JSON 或文件引用）
     */
    String execute(GenerationJob job);

    /**
     * 获取任务超时时间（毫秒），默认 60 秒
     */
    default long getTimeoutMs() {
        return 60_000;
    }

    /**
     * 是否允许重试（默认允许）
     * 对于会产生多个副作用的任务（如批量创建实体），应返回 false
     */
    default boolean isRetryable() {
        return true;
    }
}
