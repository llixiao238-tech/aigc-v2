package com.aigc.platform.shared.task;

import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * Job 执行器注册表
 * 按 JobType 路由到对应的 handler
 */
@Slf4j
@Component
public class JobHandlerRegistry {

    private final Map<JobType, JobHandler> handlers = new HashMap<>();

    public JobHandlerRegistry(List<JobHandler> handlerList) {
        for (JobHandler handler : handlerList) {
            handlers.put(handler.getJobType(), handler);
            log.info("Registered JobHandler: {} -> {}", handler.getJobType(), handler.getClass().getSimpleName());
        }
    }

    /**
     * 获取指定类型的 handler
     */
    public Optional<JobHandler> getHandler(JobType type) {
        return Optional.ofNullable(handlers.get(type));
    }
}
