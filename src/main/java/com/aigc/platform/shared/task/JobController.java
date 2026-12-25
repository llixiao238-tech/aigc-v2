package com.aigc.platform.shared.task;

import com.aigc.platform.account.RoleGuard;
import com.aigc.platform.shared.common.BusinessException;
import com.aigc.platform.shared.common.SqliteBusyRetry;
import com.aigc.platform.shared.context.UserContext;
import com.aigc.platform.workshop.Episode;
import com.aigc.platform.workshop.EpisodeRepository;
import com.aigc.platform.workshop.Shot;
import com.aigc.platform.workshop.ShotRepository;
import com.aigc.platform.workshop.WorkflowSseHub;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 任务控制器
 * 提供任务状态轮询、取消、重试、失败任务中心与队列状态查询。
 */
@RestController
@RequestMapping("/api/workshop/jobs")
@RequiredArgsConstructor
public class JobController {

    private final GenerationJobRepository jobRepository;
    private final ShotRepository shotRepository;
    private final EpisodeRepository episodeRepository;
    private final WorkflowSseHub workflowSseHub;
    private final RoleGuard roleGuard;
    private final SqliteBusyRetry sqliteBusyRetry;
    private final TransactionTemplate transactionTemplate;
    private final JobSubmissionGuard jobSubmissionGuard;

    /**
     * 查询单个 Job 状态
     * 按发起用户隔离：仅当任务已归属某用户且与当前用户不一致时拒绝；
     * 历史无归属任务（userId=null）放行，保证旧数据可用。
     */
    @GetMapping("/{id}")
    public GenerationJob getJob(@PathVariable Long id) {
        GenerationJob job = jobRepository.findById(id).orElse(null);
        if (job != null) {
            Long userId = UserContext.get();
            if (job.getUserId() != null && !job.getUserId().equals(userId)) {
                throw new BusinessException("FORBIDDEN", "无权访问该任务");
            }
        }
        return job;
    }

    /**
     * 查询项目的活跃任务（PENDING 或 RUNNING）
     * 仅返回当前用户可见的任务（无归属任务放行）
     */
    @GetMapping("/active")
    public List<GenerationJob> getActiveJobs(@RequestParam String targetType, @RequestParam Long targetId) {
        Long userId = UserContext.get();
        return jobRepository.findActiveJobs(targetType, targetId).stream()
                .filter(job -> job.getUserId() == null || job.getUserId().equals(userId))
                .toList();
    }

    /**
     * 当前用户的活跃任务列表（排队中 + 执行中），任务中心「进行中」用
     */
    @GetMapping("/mine/active")
    public List<Map<String, Object>> myActiveJobs() {
        Long userId = UserContext.get();
        if (userId == null) {
            return List.of();
        }
        List<GenerationJob> jobs = jobRepository.findByUserIdAndStatusInOrderByCreatedAtDesc(
                userId, List.of(JobStatus.PENDING, JobStatus.RUNNING));
        List<Map<String, Object>> result = new ArrayList<>(jobs.size());
        for (GenerationJob job : jobs) {
            Map<String, Object> item = toFailureView(job);
            item.put("cancelRequested", job.isCancelRequested());
            item.put("startedAt", job.getStartedAt());
            item.put("tokenCost", job.getTokenCost());
            result.add(item);
        }
        return result;
    }

    private enum CancelOutcome {
        CANCELLED_PENDING,
        FLAGGED_RUNNING,
        ALREADY_TERMINAL
    }

    /**
     * 取消任务：排队中的任务立即置为 CANCELLED，执行中的任务打取消标记、由执行器在安全点收尾。
     *
     * 事务与并发安全：
     * - 通过 TransactionTemplate 包裹 @Modifying 条件更新（外层配 SqliteBusyRetry），彻底修复无事务调 @Modifying 必抛
     *   TransactionRequiredException(500) 的缺陷，同时避免把只读 SELECT 或 SSE 网络广播拖入写事务触发 SQLite BUSY_SNAPSHOT；
     * - 顺序执行 cancelIfPending → 回退 flagCancelIfRunning，消除 PENDING→RUNNING 瞬时切换漏取消竞态。
     *
     * 积分安全边界（严格对齐 TokenRecorder AOP）：
     * - PENDING 阶段尚未进入 ModelAdapter.invoke()，零预扣/零冻结，严禁退款以免凭空增发积分；
     * - RUNNING 阶段预扣由 TokenRecorder 切面托管并在上游异常时自动全额 refundDeduction()，cancel 接口不重复退款，
     *   避免并发重复取消或上游失败导致双重退款漏洞。
     */
    @PostMapping("/{id}/cancel")
    public GenerationJob cancel(@PathVariable Long id) {
        GenerationJob job = requireOwnedJob(id);
        if (job.getStatus() == JobStatus.CANCELLED) {
            return job;
        }
        if (job.getStatus().isTerminal()) {
            throw new BusinessException("INVALID_STATUS", "任务已结束，无需取消");
        }

        // 条件更新必须运行在事务内（避免 TransactionRequiredException），且不先 SELECT 实体防 SQLite BUSY_SNAPSHOT
        CancelOutcome outcome = sqliteBusyRetry.execute("job.cancel", () ->
                transactionTemplate.execute(status -> {
                    if (jobRepository.cancelIfPending(id, LocalDateTime.now()) == 1) {
                        return CancelOutcome.CANCELLED_PENDING;
                    }
                    if (jobRepository.flagCancelIfRunning(id) == 1) {
                        return CancelOutcome.FLAGGED_RUNNING;
                    }
                    return CancelOutcome.ALREADY_TERMINAL;
                })
        );

        GenerationJob latest = jobRepository.findById(id).orElse(job);
        if (outcome == CancelOutcome.ALREADY_TERMINAL) {
            if (latest.getStatus() == JobStatus.CANCELLED) {
                return latest;
            }
            throw new BusinessException("INVALID_STATUS", "任务已结束，无需取消");
        }

        if ("WF_NODE".equals(latest.getTargetType())
                && latest.getTargetId() != null
                && latest.getWfNodeId() != null) {
            if (outcome == CancelOutcome.CANCELLED_PENDING) {
                workflowSseHub.publish(latest.getTargetId(), "job_cancelled", Map.of(
                        "wfNodeId", latest.getWfNodeId(),
                        "jobId", id,
                        "status", "idle"
                ));
            } else {
                // RUNNING 任务仅打 cancelRequested 标记，严禁发假 status:"idle" 诱发重复点击，交由实际终态事件收尾
                workflowSseHub.publish(latest.getTargetId(), "job_cancelling", Map.of(
                        "wfNodeId", latest.getWfNodeId(),
                        "jobId", id,
                        "status", "cancelling",
                        "cancelRequested", true
                ));
            }
        }
        return latest;
    }

    /**
     * 重试失败/已取消的任务（接入 JobSubmissionGuard 原子守卫 + SqliteBusyRetry + WF_NODE SSE 广播）
     */
    @PostMapping("/{id}/retry")
    public GenerationJob retry(@PathVariable Long id) {
        GenerationJob job = requireOwnedJob(id);
        if (job.getStatus() == JobStatus.PENDING || job.getStatus() == JobStatus.RUNNING) {
            throw new BusinessException("INVALID_STATUS", "任务仍在执行中，无需重试");
        }
        if (!job.canRetry()) {
            throw new BusinessException("RETRY_EXHAUSTED", "该任务重试次数已用尽，请重新发起");
        }
        GenerationJob saved = jobSubmissionGuard.checkAndSubmit(job, () ->
                sqliteBusyRetry.execute("job.retry", () ->
                        transactionTemplate.execute(status -> {
                            GenerationJob fresh = jobRepository.findById(id)
                                    .orElseThrow(() -> new BusinessException("NOT_FOUND", "任务不存在"));
                            if (fresh.getStatus() == JobStatus.PENDING || fresh.getStatus() == JobStatus.RUNNING) {
                                throw new BusinessException("INVALID_STATUS", "任务仍在执行中，无需重试");
                            }
                            if (!fresh.canRetry()) {
                                throw new BusinessException("RETRY_EXHAUSTED", "该任务重试次数已用尽，请重新发起");
                            }
                            fresh.setCancelRequested(false);
                            fresh.resetForRetry();
                            return jobRepository.save(fresh);
                        }))
        );
        if ("WF_NODE".equals(saved.getTargetType())
                && saved.getTargetId() != null
                && saved.getWfNodeId() != null) {
            workflowSseHub.publish(saved.getTargetId(), "job_submitted", Map.of(
                    "wfNodeId", saved.getWfNodeId(),
                    "jobId", saved.getId(),
                    "status", "running"
            ));
        }
        return saved;
    }

    /**
     * 失败任务中心：默认只看自己的失败任务，教师/管理员可传 scope=all 查看全部；未登录/无 userId 严禁回退查全员失败任务
     */
    @GetMapping("/failed")
    public List<Map<String, Object>> failedJobs(@RequestParam(defaultValue = "mine") String scope,
                                                HttpServletRequest request) {
        Long userId = UserContext.get();
        List<GenerationJob> jobs;
        if ("all".equalsIgnoreCase(scope)) {
            roleGuard.requireStaff(request);
            jobs = jobRepository.findTop200ByStatusOrderByFinishedAtDesc(JobStatus.FAILED);
        } else {
            if (userId == null) {
                return List.of();
            }
            jobs = jobRepository.findTop200ByStatusAndUserIdOrderByFinishedAtDesc(JobStatus.FAILED, userId);
        }
        List<Map<String, Object>> result = new ArrayList<>(jobs.size());
        for (GenerationJob job : jobs) {
            result.add(toFailureView(job));
        }
        return result;
    }

    /**
     * 队列状态：当前用户活跃任务数与上限，供前端提示「已排队 N 个」
     */
    @GetMapping("/queue-status")
    public Map<String, Object> queueStatus() {
        Long userId = UserContext.get();
        long active = userId == null ? 0L : jobRepository.countActiveByUser(userId);
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("activeCount", active);
        body.put("maxActive", JobSubmissionGuard.MAX_ACTIVE_JOBS_PER_USER);
        body.put("saturated", active >= JobSubmissionGuard.MAX_ACTIVE_JOBS_PER_USER);
        return body;
    }

    /** 失败任务视图：补充项目 id 便于前端跳回定位 */
    private Map<String, Object> toFailureView(GenerationJob job) {
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("id", job.getId());
        item.put("type", job.getType() == null ? null : job.getType().name());
        item.put("status", job.getStatus() == null ? null : job.getStatus().name());
        item.put("targetType", job.getTargetType());
        item.put("targetId", job.getTargetId());
        item.put("userId", job.getUserId());
        item.put("error", job.getError());
        // 学生侧只看类型名；原始 error 留给教师/管理员排查
        item.put("failureKind", job.getFailureKind() == null ? null : job.getFailureKind().name());
        item.put("failureLabel", job.getFailureLabel());
        item.put("retryCount", job.getRetryCount());
        item.put("createdAt", job.getCreatedAt());
        item.put("finishedAt", job.getFinishedAt());
        item.put("projectId", resolveProjectId(job));
        item.put("canRetry", job.canRetry());
        return item;
    }

    /** 由任务目标反查所属项目，定位失败项用 */
    private Long resolveProjectId(GenerationJob job) {
        String targetType = job.getTargetType();
        Long targetId = job.getTargetId();
        if (targetType == null || targetId == null) {
            return null;
        }
        try {
            if ("Project".equals(targetType) || "WF_NODE".equals(targetType)) {
                return targetId;
            }
            if ("Episode".equals(targetType)) {
                return episodeRepository.findById(targetId).map(Episode::getProjectId).orElse(null);
            }
            if ("Shot".equals(targetType)) {
                return shotRepository.findById(targetId)
                        .map(Shot::getEpisodeId)
                        .flatMap(episodeRepository::findById)
                        .map(Episode::getProjectId)
                        .orElse(null);
            }
        } catch (RuntimeException ignored) {
            return null;
        }
        return null;
    }

    private GenerationJob requireOwnedJob(Long id) {
        GenerationJob job = jobRepository.findById(id)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "任务不存在"));
        Long userId = UserContext.get();
        if (job.getUserId() != null && !job.getUserId().equals(userId)) {
            throw new BusinessException("FORBIDDEN", "无权操作该任务");
        }
        return job;
    }
}
