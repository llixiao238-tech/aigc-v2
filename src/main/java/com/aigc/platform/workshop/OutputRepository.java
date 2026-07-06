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
     * 按分镜和状态查询成品
     */
    List<Output> findByShotIdAndStatus(Long shotId, Output.Status status);
}
