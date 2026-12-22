package com.aigc.platform.shared.task;

import com.aigc.platform.shared.common.SqliteBusyRetry;
import com.aigc.platform.shared.context.UserContext;
import jakarta.annotation.PreDestroy;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.data.domain.PageRequest;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.LocalDateTime;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;

/**
 * 异步任务执行器
 *
 * 调度模型（为并发提交设计）：
 * <ol>
 *   <li><b>按空闲槽位领取</b>：每轮最多领取 {@code maxConcurrentJobs - inFlight} 条，
 *       不再一次把所有 PENDING 都标 RUNNING。因此 RUNNING 恒等于「真的在执行」，
 *       PENDING 恒等于「排队中」，前端看板无需额外推断。</li>
 *   <li><b>原子抢占</b>：用 {@code UPDATE ... WHERE id=? AND status='PENDING'} 的条件更新领取任务，
 *       只有影响行数为 1 才算领取成功。多进程/滚动发布重叠时不会重复执行同一任务。</li>
 *   <li><b>有界线程池</b>：队列容量等于并发度，拒绝时把任务退回 PENDING 等下一轮，不丢任务。</li>
 * </ol>
 *
 * 关键约束：handler 执行必须在事务外（LLM/视频调用可能耗时数分钟），
 * 事务只用于状态流转的小更新，避免 SQLite 写锁被长时间占用。
 */
@Slf4j
@Component
public class TaskRunner {

    private final GenerationJobRepository jobRepository;
    private final JobHandlerRegistry handlerRegistry;
    private final TransactionTemplate transactionTemplate;
    private final SqliteBusyRetry sqliteBusyRetry;

    /** 同时在执行的 handler 数量上限（配置项 app.task.max-concurrent-jobs） */
    private final int maxConcurrentJobs;

    /** 蓝绿热切换启动新槽位时关闭启动中断任务回收，避免误杀旧槽位仍在执行的任务 */
    private final boolean recoverOnStartup;

    /** 是否继续领取新任务（优雅停机时置 false） */
    private final AtomicBoolean accepting = new AtomicBoolean(true);

    private final ExecutorService jobExecutor;
    private final ScheduledExecutorService timeoutWatchdog = Executors.newSingleThreadScheduledExecutor(r -> {
        Thread t = new Thread(r, "job-timeout-watchdog");
        t.setDaemon(true);
        return t;
    });

    /** 当前已提交但尚未结束的任务数 */
    private final AtomicInteger inFlight = new AtomicInteger(0);
    private final AtomicLong claimedTotal = new AtomicLong(0);
    private final AtomicLong rejectedTotal = new AtomicLong(0);

    public TaskRunner(GenerationJobRepository jobRepository,
                      JobHandlerRegistry handlerRegistry,
                      TransactionTemplate transactionTemplate,
                      SqliteBusyRetry sqliteBusyRetry,
                      @Value("${app.task.max-concurrent-jobs:8}") int maxConcurrentJobs,
                      @Value("${app.task.recover-on-startup:true}") boolean recoverOnStartup) {
        this.jobRepository = jobRepository;
        this.handlerRegistry = handlerRegistry;
        this.transactionTemplate = transactionTemplate;
        this.sqliteBusyRetry = sqliteBusyRetry;
        this.maxConcurrentJobs = Math.max(1, maxConcurrentJobs);
        this.recoverOnStartup = recoverOnStartup;

        AtomicInteger seq = new AtomicInteger(0);
        this.jobExecutor = new ThreadPoolExecutor(
                this.maxConcurrentJobs,
                this.maxConcurrentJobs,
                60L, TimeUnit.SECONDS,
                new LinkedBlockingQueue<>(this.maxConcurrentJobs),
                r -> {
                    Thread t = new Thread(r, "job-worker-" + seq.incrementAndGet());
                    t.setDaemon(false);
                    return t;
                },
                new ThreadPoolExecutor.AbortPolicy());

        log.info("TaskRunner ready: maxConcurrentJobs={} (app.task.max-concurrent-jobs)", this.maxConcurrentJobs);
    }

    /**
     * 应用启动后恢复中断的任务。
     *
     * 单机语义：启动时看到的 RUNNING 一定是上个进程遗留的，标 FAILED 是正确且安全的
     * （不重投是为了避免「已提交上游、重投导致重复扣费」）。
     * 注意：若将来改为多实例，这里必须换成心跳判定，否则会杀掉其他实例正在执行的任务。
     */
    /** 并发上限（看板展示「执行中 x/N」用） */
    public int getMaxConcurrentJobs() {
        return maxConcurrentJobs;
    }

    /** 当前正在执行的 handler 数（看板展示用） */
    public int getInFlight() {
        return inFlight.get();
    }

    @EventListener(ApplicationReadyEvent.class)
    public void recoverInterruptedJobs() {
        if (!recoverOnStartup) {
            log.info("Skipping startup interrupted-job recovery (app.task.recover-on-startup=false)");
            return;
        }
        sqliteBusyRetry.executeVoid("task.recover", () -> transactionTemplate.executeWithoutResult(status -> {
            int count = jobRepository.markInterruptedJobsAsFailed();
            if (count > 0) {
                log.warn("Recovered {} interrupted jobs (marked as FAILED)", count);
            }
        }));
    }

    @PreDestroy
    public void shutdownExecutor() {
        accepting.set(false);
        log.info("TaskRunner graceful shutdown initiated (inFlight={})", inFlight.get());
        timeoutWatchdog.shutdownNow();
        jobExecutor.shutdown();
        try {
            if (!jobExecutor.awaitTermination(90, TimeUnit.SECONDS)) {
                log.warn("TaskRunner timed out waiting for {} in-flight jobs after 90s; forcing shutdown", inFlight.get());
                jobExecutor.shutdownNow();
            } else {
                log.info("TaskRunner graceful shutdown completed cleanly");
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            log.warn("TaskRunner shutdown interrupted (inFlight={})", inFlight.get());
            jobExecutor.shutdownNow();
        }
    }

    /**
     * 定时扫描并执行 PENDING 任务（每 2 秒一轮）
     */
    @Scheduled(fixedDelay = 2000)
    public void pollAndExecute() {
        if (!accepting.get()) {
            return;
        }
        int free = maxConcurrentJobs - inFlight.get();
        if (free <= 0) {
            return;
        }

        List<GenerationJob> candidates;
        try {
            candidates = sqliteBusyRetry.execute("task.poll",
                    () -> jobRepository.findPendingLimited(JobStatus.PENDING, PageRequest.of(0, free)));
        } catch (Exception e) {
            log.warn("Polling pending jobs failed: {}", e.getMessage());
            return;
        }
        if (candidates.isEmpty()) {
            return;
        }

        for (GenerationJob candidate : candidates) {
            if (inFlight.get() >= maxConcurrentJobs) {
                break;
            }
            Long jobId = candidate.getId();

            // 已请求取消的排队任务：直接收尾，不占用执行槽位、不消耗模型调用
            if (candidate.isCancelRequested()) {
                if (transition(jobId, JobStatus.PENDING, JobStatus.CANCELLED, null, LocalDateTime.now())) {
                    log.info("Job {} cancelled before execution", jobId);
                }
                continue;
            }

            // 原子抢占：PENDING -> RUNNING，只有抢到的那一方能执行
            if (!transition(jobId, JobStatus.PENDING, JobStatus.RUNNING, LocalDateTime.now(), null)) {
                log.debug("Job {} already claimed elsewhere, skip", jobId);
                continue;
            }

            inFlight.incrementAndGet();
            claimedTotal.incrementAndGet();
            try {
                jobExecutor.submit(() -> {
                    try {
                        executeJob(jobId);
                    } catch (Throwable t) {
                        log.error("Unexpected error executing job {}", jobId, t);
                    } finally {
                        inFlight.decrementAndGet();
                    }
                });
            } catch (RejectedExecutionException ex) {
                inFlight.decrementAndGet();
                rejectedTotal.incrementAndGet();
                log.warn("Job {} rejected by executor, returning to PENDING", jobId);
                transition(jobId, JobStatus.RUNNING, JobStatus.PENDING, null, null);
            }
        }

        log.debug("Poll done: inFlight={}/{}, claimedTotal={}, rejectedTotal={}",
                inFlight.get(), maxConcurrentJobs, claimedTotal.get(), rejectedTotal.get());
    }

    /**
     * 条件状态流转。整段事务包在 busy-retry 外层：
     * SQLite 的 BUSY_SNAPSHOT 无法靠等待解决，只能回滚后整段重试，
     * 因此重试必须落在「开启新事务」之外，不能只重试单条 SQL。
     */
    private boolean transition(Long jobId, JobStatus from, JobStatus to,
                               LocalDateTime startedAt, LocalDateTime finishedAt) {
        try {
            Boolean ok = sqliteBusyRetry.execute("task.transition", () ->
                    transactionTemplate.execute(status ->
                            jobRepository.transition(jobId, from, to, startedAt, finishedAt) == 1));
            return Boolean.TRUE.equals(ok);
        } catch (Exception e) {
            log.warn("Status transition {} -> {} for job {} failed: {}", from, to, jobId, e.getMessage());
            return false;
        }
    }

    /**
     * 执行一条「带条件的状态更新」，返回影响行数（异常时返回 null）。
     * 每次都开启新事务，配合 busy-retry 绕开 BUSY_SNAPSHOT。
     */
    private Integer apply(String action, java.util.function.Supplier<Integer> op) {
        try {
            return sqliteBusyRetry.execute(action, () -> transactionTemplate.execute(status -> op.get()));
        } catch (Exception e) {
            log.warn("{} 执行失败：{}", action, e.getMessage());
            return null;
        }
    }

    /** 只读判定：用户是否已请求取消（独立只读事务，不参与写事务） */
    private boolean isCancelRequested(Long jobId) {
        try {
            return jobRepository.findById(jobId).map(GenerationJob::isCancelRequested).orElse(false);
        } catch (Exception e) {
            log.debug("读取 job {} 取消标记失败：{}", jobId, e.getMessage());
            return false;
        }
    }

    /**
     * 执行单个任务（在 job-worker 线程中运行）
     */
    private void executeJob(Long jobId) {
        GenerationJob job = jobRepository.findById(jobId).orElse(null);
        if (job == null) {
            log.warn("Job {} disappeared before execution", jobId);
            return;
        }
        if (job.getStatus() != JobStatus.RUNNING) {
            log.info("Job {} is {} (not RUNNING), skip execution", jobId, job.getStatus());
            return;
        }

        log.info("Executing job {} (type={}, target={}:{}) slot={}/{}",
                jobId, job.getType(), job.getTargetType(), job.getTargetId(),
                inFlight.get(), maxConcurrentJobs);

        if (job.getUserId() != null) {
            UserContext.setUserId(job.getUserId());
        }
        try {
            var handlerOpt = handlerRegistry.getHandler(job.getType());
            if (handlerOpt.isEmpty()) {
                handleJobFailure(jobId, "No handler registered for job type: " + job.getType());
                return;
            }
            JobHandler handler = handlerOpt.get();
            long timeoutMs = effectiveTimeoutMs(job.getType(), handler.getTimeoutMs());
            Thread workerThread = Thread.currentThread();
            AtomicBoolean timedOut = new AtomicBoolean(false);
            ScheduledFuture<?> watchdog = timeoutWatchdog.schedule(() -> {
                timedOut.set(true);
                log.warn("Job {} (type={}) exceeded timeout {}ms, interrupting worker thread", jobId, job.getType(), timeoutMs);
                workerThread.interrupt();
            }, timeoutMs, TimeUnit.MILLISECONDS);

            try {
                String result = handler.execute(job);

                if (timedOut.get()) {
                    handleJobFailure(jobId, "任务执行超时（超过 " + (timeoutMs / 1000) + " 秒）");
                    return;
                }

                if (isCancelRequested(jobId)) {
                    apply("task.cancel", () -> jobRepository.transition(
                            jobId, JobStatus.RUNNING, JobStatus.CANCELLED, null, LocalDateTime.now()));
                    log.info("Job {} cancelled after execution (result discarded)", jobId);
                    return;
                }

                Integer updated = apply("task.succeed", () -> jobRepository.succeedIf(
                        jobId, JobStatus.RUNNING, JobStatus.SUCCEEDED,
                        result, job.getTokenCost(), LocalDateTime.now()));
                if (updated != null && updated == 1) {
                    log.info("Job {} succeeded", jobId);
                } else {
                    log.warn("Job {} 已不处于 RUNNING，结果未落库（可能被取消或已被回收）", jobId);
                }

            } catch (Exception e) {
                if (timedOut.get()) {
                    handleJobFailure(jobId, "任务执行超时（超过 " + (timeoutMs / 1000) + " 秒）");
                    return;
                }
                if (isCancelRequested(jobId)) {
                    apply("task.cancel", () -> jobRepository.transition(
                            jobId, JobStatus.RUNNING, JobStatus.CANCELLED, null, LocalDateTime.now()));
                    log.info("Job {} cancelled (failure ignored)", jobId);
                    return;
                }
                handleJobFailure(jobId, e.getMessage());
            } finally {
                watchdog.cancel(false);
                // 清除潜在中断标志，避免污染线程池复用的 worker 线程
                Thread.interrupted();
            }
        } finally {
            UserContext.clear();
        }
    }

    private static long effectiveTimeoutMs(JobType type, long declaredMs) {
        long minMs = switch (type) {
            case GENERATE_VIDEO, WORKSPACE_GENERATE_VIDEO, COMPOSE_EPISODE, GENERATE_3D_MODEL -> 900_000L;
            default -> 240_000L;
        };
        return Math.max(minMs, declaredMs);
    }

    /**
     * 处理任务失败：重试或标记为 FAILED
     */
    private void handleJobFailure(Long jobId, String error) {
        log.warn("Job {} failed: {}", jobId, error);

        // 只读一次用于判定重试资格，随后的状态落库是单条条件更新，
        // 不在写事务里夹带 select，避免读快照升级写事务。
        GenerationJob job;
        try {
            job = jobRepository.findById(jobId).orElse(null);
        } catch (Exception e) {
            log.error("Job {} 失败后无法读取任务状态：{}", jobId, e.getMessage());
            return;
        }
        if (job == null) {
            return;
        }
        if (job.getStatus() != JobStatus.RUNNING) {
            log.warn("Job {} is {} (not RUNNING), failure not applied", jobId, job.getStatus());
            return;
        }

        boolean retryable = handlerRegistry.getHandler(job.getType())
                .map(JobHandler::isRetryable).orElse(true);

        if (retryable && job.canRetry()) {
            int next = job.getRetryCount() + 1;
            Integer updated = apply("task.retry", () -> jobRepository.retryIf(
                    jobId, JobStatus.RUNNING, JobStatus.PENDING, next));
            if (updated != null && updated == 1) {
                log.info("Job {} retrying (attempt {})", jobId, next);
            }
            return;
        }

        String message = error == null ? "unknown error" : error;
        Integer updated = apply("task.fail", () -> jobRepository.failIf(
                jobId, JobStatus.RUNNING, JobStatus.FAILED, message, LocalDateTime.now()));
        if (updated != null && updated == 1) {
            if (!retryable) {
                log.error("Job {} permanently failed (not retryable): {}", jobId, message);
            } else {
                log.error("Job {} permanently failed after {} retries", jobId, job.getRetryCount());
            }
        }
    }
}
