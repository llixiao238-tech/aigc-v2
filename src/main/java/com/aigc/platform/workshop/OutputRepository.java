package com.aigc.platform.workshop;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

/**
 * 成品仓储
 */
public interface OutputRepository extends JpaRepository<Output, Long> {

    /**
     * 按分镜查询成品，按创建时间倒序
     */
    List<Output> findByShotIdOrderByCreatedAtDesc(Long shotId);

    /**
     * 按分镜集合查询成品（画布分镜组产出同步用），按创建时间倒序
     */
    List<Output> findByShotIdInOrderByCreatedAtDesc(List<Long> shotIds);

    /**
     * 按分镜和状态查询成品
     */
    List<Output> findByShotIdAndStatus(Long shotId, Output.Status status);

    /**
     * 按生成任务查询成品，按创建时间正序（Phase 4 画布：jobId → outputId/fileRef 映射）
     */
    List<Output> findByJobIdOrderByCreatedAtAsc(Long jobId);

    /**
     * 按生成任务集合批量查询成品（班级任务看板：一次查询回填全部产物流）
     */
    List<Output> findByJobIdIn(List<Long> jobIds);

    void deleteByShotIdIn(List<Long> shotIds);
}
