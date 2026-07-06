package com.aigc.platform.shared.task;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

/**
 * 异步任务执行器
 * 轮询 PENDING Job → 标 RUNNING → 执行 → 写结果/失败
 * 进程内串行执行（原型阶段），DB 持久化保证可恢复
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class TaskRunner {

    private final GenerationJobRepository jobRepository;
    private final JobHandlerRegistry handlerRegistry;

    /**
     * 应用启动后恢复中断的 RUNNING 任务（标记为 FAILED）
     * 使用 ApplicationReadyEvent 确保 Hibernate/JPA 已完全初始化
     */
    @EventListener(ApplicationReadyEvent.class)
    @Transactional
    public void recoverInterruptedJobs() {
        int count = jobRepository.markInterruptedJobsAsFailed();
        if (count > 0) {
            log.warn("Recovered {} interrupted jobs (marked as FAILED)", count);
        }
    }

    /**
     * 定时扫描并执行 PENDING 任务
     * 每 2 秒扫描一次
     */
    @Scheduled(fixedDelay = 2000)
    @Transactional
    public void pollAndExecute() {
        List<GenerationJob> pendingJobs = jobRepository.findByStatusOrderByCreatedAtAsc(JobStatus.PENDING);
        if (pendingJobs.isEmpty()) {
            return;
        }

        for (GenerationJob job : pendingJobs) {
            try {
                executeJob(job);
            } catch (Exception e) {
                log.error("Unexpected error executing job {}", job.getId(), e);
                handleJobFailure(job, e.getMessage());
            }
        }
    }

    /**
     * 执行单个任务
     */
    private void executeJob(GenerationJob job) {
        log.info("Executing job {} (type={}, target={}:{})", job.getId(), job.getType(),
                job.getTargetType(), job.getTargetId());

        // 标记为 RUNNING
        job.markRunning();
        jobRepository.save(job);

        // 查找 handler
        var handlerOpt = handlerRegistry.getHandler(job.getType());
        if (handlerOpt.isEmpty()) {
            handleJobFailure(job, "No handler registered for job type: " + job.getType());
            return;
        }

        JobHandler handler = handlerOpt.get();

        try {
            // 执行任务
            String result = handler.execute(job);

            // 标记成功
            job.markSucceeded(result, job.getTokenCost());
            jobRepository.save(job);
            log.info("Job {} succeeded", job.getId());

        } catch (Exception e) {
            handleJobFailure(job, e.getMessage());
        }
    }

    /**
     * 处理任务失败：重试或标记为 FAILED
     */
    private void handleJobFailure(GenerationJob job, String error) {
        log.warn("Job {} failed: {}", job.getId(), error);

        if (job.canRetry()) {
            job.incrementRetry();
            long backoff = (long) Math.pow(2, job.getRetryCount()) * 1000; // 1s → 2s
            log.info("Job {} retrying (attempt {}, backoff {}ms)", job.getId(), job.getRetryCount(), backoff);
            job.resetForRetry();
            jobRepository.save(job);
            // 重试将在下次轮询时被拾取
        } else {
            job.markFailed(error);
            jobRepository.save(job);
            log.error("Job {} permanently failed after {} retries", job.getId(), job.getRetryCount());
        }
    }
}
