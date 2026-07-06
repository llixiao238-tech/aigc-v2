package com.aigc.platform.shared.task;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

public interface GenerationJobRepository extends JpaRepository<GenerationJob, Long> {

    /**
     * 查询待执行的任务（按创建时间排序）
     */
    List<GenerationJob> findByStatusOrderByCreatedAtAsc(JobStatus status);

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
}
