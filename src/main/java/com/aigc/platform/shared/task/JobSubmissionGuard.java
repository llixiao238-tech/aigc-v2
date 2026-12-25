package com.aigc.platform.shared.task;

import com.aigc.platform.account.PlatformModelCatalog;
import com.aigc.platform.shared.common.BusinessException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.concurrent.locks.ReentrantLock;
import java.util.function.Supplier;

/**
 * 任务提交守卫
 * 在创建生成任务前做三项拦截，避免用户重复点击造成积分浪费与排队拥堵：
 * 1. 请求的模型已被平台停用（欠费 / 下线）→ 直接拒绝，不建任务、不扣额度；
 * 2. 同一对象上已有同类活跃任务（PENDING/RUNNING）→ 拒绝重复提交；
 * 3. 单用户活跃任务总数超过上限 → 拒绝并提示等待。
 * 游离产出（targetId 为空或 ≤0）不做同类去重，因为所有自由画布生成共享 0 占位。
 *
 * 并发保护：通过固定 256 分段锁（按 userId + 目标/wfNodeId 升序加锁，无死锁、零内存泄漏），
 * 将「校验」与「落库」包裹在同一进程内临界区（{@link #checkAndSubmit}），彻底消除 TOCTOU 双提交双扣费竞态。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class JobSubmissionGuard {

    /** 单用户活跃任务上限（排队 + 生成中） */
    public static final int MAX_ACTIVE_JOBS_PER_USER = 12;

    /** 进程内分段互斥锁数量（固定槽位，避免 ConcurrentHashMap 无限膨胀） */
    private static final int LOCK_STRIPES = 256;

    private final GenerationJobRepository jobRepository;
    private final ObjectMapper objectMapper;
    private final PlatformModelCatalog platformModelCatalog;

    private final ReentrantLock[] lockStripes = initLockStripes();

    private static ReentrantLock[] initLockStripes() {
        ReentrantLock[] locks = new ReentrantLock[LOCK_STRIPES];
        for (int i = 0; i < LOCK_STRIPES; i++) {
            locks[i] = new ReentrantLock();
        }
        return locks;
    }

    /**
     * 原子化「校验 + 落库」入口（推荐所有任务提交方使用）：
     * 在 userId 与目标对象（含 WF_NODE 级 wfNodeId）的分段锁保护下串行执行查重与写入，
     * 直到 submitAction 提交事务完成才释放锁，彻底消除高并发双击/多端并发穿透守卫导致双扣费。
     * 注意：不在本方法上开外层写事务，避免读快照升级引发 SQLite BUSY_SNAPSHOT。
     */
    public <T> T checkAndSubmit(GenerationJob job, Supplier<T> submitAction) {
        return withSubmissionLock(job, () -> {
            checkSubmittableInternal(job);
            return submitAction.get();
        });
    }

    /**
     * REQUIRES_NEW：把「查重 + 计数」放进独立只读事务，读完立刻结束。
     * 否则这里的 SELECT 会把写事务的 WAL 快照钉住，后续 INSERT 撞上 BUSY_SNAPSHOT（busy_timeout 无效）。
     */
    @Transactional(readOnly = true, propagation = Propagation.REQUIRES_NEW)
    public void assertSubmittable(GenerationJob job) {
        withSubmissionLock(job, () -> {
            checkSubmittableInternal(job);
            return null;
        });
    }

    private void checkSubmittableInternal(GenerationJob job) {
        if (job == null) {
            return;
        }
        assertModelEnabled(job);
        Long userId = job.getUserId();
        if (userId != null) {
            long active = jobRepository.countActiveByUser(userId);
            if (active >= MAX_ACTIVE_JOBS_PER_USER) {
                throw new BusinessException("TOO_MANY_ACTIVE_JOBS",
                        "当前已有 " + active + " 个任务在排队或生成（上限 " + MAX_ACTIVE_JOBS_PER_USER
                                + " 个），请等待部分任务完成后再提交");
            }
        }

        Long targetId = job.getTargetId();
        if (job.getType() == null || job.getTargetType() == null || targetId == null || targetId <= 0) {
            return;
        }
        // 画布节点任务按 (type, projectId, wfNodeId) 细粒度去重：同项目不同节点允许真并行
        if ("WF_NODE".equals(job.getTargetType()) && job.getWfNodeId() != null && !job.getWfNodeId().isBlank()) {
            List<GenerationJob> nodeRunning = jobRepository.findActiveByTypeAndWfNode(
                    job.getType(), job.getTargetType(), targetId, job.getWfNodeId());
            if (!nodeRunning.isEmpty()) {
                throw new BusinessException("JOB_ALREADY_RUNNING",
                        "该画布节点已有同类任务在进行中（任务 #" + nodeRunning.get(0).getId()
                                + "），请等待完成或先取消");
            }
            return;
        }
        List<GenerationJob> running = jobRepository.findActiveByTypeAndTarget(
                job.getType(), job.getTargetType(), targetId);
        if (!running.isEmpty()) {
            throw new BusinessException("JOB_ALREADY_RUNNING",
                    "该对象已有同类任务在进行中（任务 #" + running.get(0).getId()
                            + "），请等待其完成或先取消该任务");
        }
    }

    /** 按严格升序分段索引加锁（最多 2 把锁：userId 槽 + target/wfNode 槽），数学保证零死锁 */
    private <T> T withSubmissionLock(GenerationJob job, Supplier<T> action) {
        if (job == null) {
            return action.get();
        }
        int userStripe = job.getUserId() != null ? stripeIndex("u:" + job.getUserId()) : -1;
        int targetStripe = -1;
        if (job.getTargetType() != null && job.getTargetId() != null && job.getTargetId() > 0) {
            String targetKey = ("WF_NODE".equals(job.getTargetType())
                    && job.getWfNodeId() != null && !job.getWfNodeId().isBlank())
                    ? "wf:" + job.getTargetId() + ":" + job.getWfNodeId()
                    : "t:" + job.getTargetType() + ":" + job.getTargetId();
            targetStripe = stripeIndex(targetKey);
        }

        int first = -1;
        int second = -1;
        if (userStripe >= 0 && targetStripe >= 0) {
            if (userStripe == targetStripe) {
                first = userStripe;
            } else {
                first = Math.min(userStripe, targetStripe);
                second = Math.max(userStripe, targetStripe);
            }
        } else if (userStripe >= 0) {
            first = userStripe;
        } else if (targetStripe >= 0) {
            first = targetStripe;
        }

        if (first < 0) {
            return action.get();
        }
        ReentrantLock l1 = lockStripes[first];
        ReentrantLock l2 = second >= 0 ? lockStripes[second] : null;
        l1.lock();
        try {
            if (l2 != null) {
                l2.lock();
                try {
                    return action.get();
                } finally {
                    l2.unlock();
                }
            }
            return action.get();
        } finally {
            l1.unlock();
        }
    }

    private static int stripeIndex(String key) {
        return (key.hashCode() & 0x7fffffff) % LOCK_STRIPES;
    }

    /**
     * 停用模型拦截（提交时即拒绝）
     *
     * <p>前端选择器已过滤停用模型，但浏览器缓存里的旧 state、旧画布节点、
     * 或直接调接口仍可能带上已下线的模型 ID。若放到执行期才发现，
     * 学生只会看到一条「生成失败」的脏任务；这里在入库前就挡住，任务不创建、额度不占用。
     *
     * <p>任务 input 里没有 model（走各模态默认模型）时不校验，默认模型本身不会登记为停用。
     */
    private void assertModelEnabled(GenerationJob job) {
        String raw = job.getInput();
        if (raw == null || raw.isBlank()) {
            return;
        }
        String modelId;
        try {
            JsonNode model = objectMapper.readTree(raw).get("model");
            modelId = model == null || model.isNull() ? null : model.asText();
        } catch (Exception e) {
            // input 结构异常交给后续解析报错，这里不抢答
            log.debug("提交守卫解析任务 input 失败，跳过模型可用性校验: {}", e.getMessage());
            return;
        }
        if (platformModelCatalog.isDisabled(modelId)) {
            log.warn("拒绝提交：模型 {} 已停用，任务类型 {}", modelId, job.getType());
            throw new BusinessException("MODEL_DISABLED",
                    "该模型已暂停服务，请在模型列表中重新选择");
        }
    }
}
