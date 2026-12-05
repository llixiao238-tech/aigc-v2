package com.aigc.platform.workshop;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

/**
 * 分集仓储
 */
public interface EpisodeRepository extends JpaRepository<Episode, Long> {

    /**
     * 按项目查询分集，按排序序号升序
     */
    List<Episode> findByProjectIdOrderBySortOrderAsc(Long projectId);

    long countByProjectId(Long projectId);

    List<Episode> findByProjectId(Long projectId);

    void deleteByProjectId(Long projectId);
}
