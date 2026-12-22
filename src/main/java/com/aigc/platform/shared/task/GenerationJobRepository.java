package com.aigc.platform.shared.task;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDateTime;
import java.util.List;

public interface GenerationJobRepository extends JpaRepository<GenerationJob, Long> {

    /**
     * 查询待执行的任务（按创建时间排序）
     */
    List<GenerationJob> findByStatusOrderByCreatedAtAsc(JobStatus status);

    /**
     * 按创建时间取前 N 条待执行任务（调度器按空闲槽位领取，避免一次性标记全部）
     */
    @Query("SELECT j FROM GenerationJob j WHERE j.status = :status ORDER BY j.createdAt ASC")
    List<GenerationJob> findPendingLimited(@Param("status") JobStatus status, Pageable pageable);

    /**
     * 条件状态流转：只有当前状态等于 from 时才更新，返回影响行数。
     * 影响行数 == 1 表示抢占成功，== 0 表示已被其他执行者取走。
     */
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("UPDATE GenerationJob j SET j.status = :to, j.startedAt = :startedAt, j.finishedAt = :finishedAt "
            + "WHERE j.id = :id AND j.status = :from")
    int transition(@Param("id") Long id,
                   @Param("from") JobStatus from,
                   @Param("to") JobStatus to,
                   @Param("startedAt") LocalDateTime startedAt,
                   @Param("finishedAt") LocalDateTime finishedAt);

    /**
     * 成功落地：单条条件更新，避免「先 select 再 update」在同一事务里
     * 把读快照升级成写事务（SQLite 的 BUSY_SNAPSHOT 无法靠 busy_timeout 等待）。
     */
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("UPDATE GenerationJob j SET j.status = :to, j.result = :result, j.tokenCost = :tokenCost, "
            + "j.finishedAt = :finishedAt WHERE j.id = :id AND j.status = :from")
    int succeedIf(@Param("id") Long id,
                  @Param("from") JobStatus from,
                  @Param("to") JobStatus to,
                  @Param("result") String result,
                  @Param("tokenCost") Integer tokenCost,
                  @Param("finishedAt") LocalDateTime finishedAt);

    /**
     * 排队任务取消：单条条件更新。
     * 不用「读实体 + save」，因为 save 会先 SELECT 再 UPDATE，同一事务内的读快照
     * 在并发取消时会触发 SQLITE_BUSY_SNAPSHOT（busy_timeout 无效）。
     */
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("UPDATE GenerationJob j SET j.status = 'CANCELLED', j.finishedAt = :finishedAt "
            + "WHERE j.id = :id AND j.status = 'PENDING'")
    int cancelIfPending(@Param("id") Long id, @Param("finishedAt") LocalDateTime finishedAt);

    /** 执行中任务打取消标记：条件更新，由执行器在安全点收尾 */
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("UPDATE GenerationJob j SET j.cancelRequested = true "
            + "WHERE j.id = :id AND j.status = 'RUNNING'")
    int flagCancelIfRunning(@Param("id") Long id);

    /** 失败落地：单条条件更新 */
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("UPDATE GenerationJob j SET j.status = :to, j.error = :error, j.finishedAt = :finishedAt "
            + "WHERE j.id = :id AND j.status = :from")
    int failIf(@Param("id") Long id,
               @Param("from") JobStatus from,
               @Param("to") JobStatus to,
               @Param("error") String error,
               @Param("finishedAt") LocalDateTime finishedAt);

    /** 退回队列重试：单条条件更新，同时清空本次执行的痕迹 */
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("UPDATE GenerationJob j SET j.status = :to, j.retryCount = :retryCount, j.startedAt = null, "
            + "j.finishedAt = null, j.error = null WHERE j.id = :id AND j.status = :from")
    int retryIf(@Param("id") Long id,
                @Param("from") JobStatus from,
                @Param("to") JobStatus to,
                @Param("retryCount") Integer retryCount);

    /**
     * 启动时将中断的 RUNNING 任务标记为 FAILED（需要人工处理）
     */
    @Modifying
    @Query("UPDATE GenerationJob j SET j.status = 'FAILED', j.error = 'Interrupted by process restart' WHERE j.status = 'RUNNING'")
    int markInterruptedJobsAsFailed();

    /**
     * 按目标实体查询任务
     */
    List<GenerationJob> findByTargetTypeAndTargetIdOrderByCreatedAtDesc(String targetType, Long targetId);

    /**
     * 查询项目的活跃任务（PENDING 或 RUNNING）
     */
    @Query("SELECT j FROM GenerationJob j WHERE j.targetType = :targetType AND j.targetId = :targetId AND j.status IN ('PENDING', 'RUNNING')")
    List<GenerationJob> findActiveJobs(@Param("targetType") String targetType, @Param("targetId") Long targetId);

    List<GenerationJob> findByStatus(JobStatus status);

    /**
     * 按发起用户集合查询（班级任务统计）
     */
    List<GenerationJob> findByUserIdIn(List<Long> userIds);

    List<GenerationJob> findByTargetTypeAndTargetIdAndStatusIn(String targetType, Long targetId, List<JobStatus> statuses);

    /**
     * 某用户当前活跃任务数（并发上限判断）
     */
    @Query("SELECT COUNT(j) FROM GenerationJob j WHERE j.userId = :userId AND j.status IN ('PENDING', 'RUNNING')")
    long countActiveByUser(@Param("userId") Long userId);

    /**
     * 同一对象上是否存在同类活跃任务（重复提交判断）
     */
    @Query("SELECT j FROM GenerationJob j WHERE j.type = :type AND j.targetType = :targetType AND j.targetId = :targetId AND j.status IN ('PENDING', 'RUNNING')")
    List<GenerationJob> findActiveByTypeAndTarget(@Param("type") JobType type,
                                                  @Param("targetType") String targetType,
                                                  @Param("targetId") Long targetId);

    /**
     * 画布节点级活跃任务查重（允许同一项目下不同 wfNodeId 真并行，仅拦截同一节点重复点击）
     */
    @Query("SELECT j FROM GenerationJob j WHERE j.type = :type AND j.targetType = :targetType AND j.targetId = :targetId AND j.wfNodeId = :wfNodeId AND j.status IN ('PENDING', 'RUNNING')")
    List<GenerationJob> findActiveByTypeAndWfNode(@Param("type") JobType type,
                                                  @Param("targetType") String targetType,
                                                  @Param("targetId") Long targetId,
                                                  @Param("wfNodeId") String wfNodeId);

    /**
     * 项目画布节点近期任务列表（用于无竞争投影每个节点的实时运行态）
     */
    List<GenerationJob> findTop120ByTargetTypeAndTargetIdOrderByCreatedAtDescIdDesc(String targetType, Long targetId);

    /**
     * 失败任务列表（失败任务中心）
     */
    List<GenerationJob> findTop200ByStatusOrderByFinishedAtDesc(JobStatus status);

    List<GenerationJob> findTop200ByStatusAndUserIdOrderByFinishedAtDesc(JobStatus status, Long userId);

    /**
     * 某用户当前的活跃任务（任务中心「进行中」列表）
     */
    List<GenerationJob> findByUserIdAndStatusInOrderByCreatedAtDesc(Long userId, List<JobStatus> statuses);
}
