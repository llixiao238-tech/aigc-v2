package com.aigc.platform.workshop;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

/**
 * 分镜仓储
 */
public interface ShotRepository extends JpaRepository<Shot, Long> {

    /**
     * 按分集查询分镜，按排序序号升序
     */
    List<Shot> findByEpisodeIdOrderBySortOrderAsc(Long episodeId);

    /**
     * 按分集查询分镜
     */
    List<Shot> findByEpisodeId(Long episodeId);

    /**
     * 按分集删除所有分镜
     */
    void deleteByEpisodeId(Long episodeId);

    List<Shot> findByEpisodeIdIn(List<Long> episodeIds);

    long countByEpisodeId(Long episodeId);

    long countByEpisodeIdAndStatus(Long episodeId, Shot.Status status);

    void deleteByEpisodeIdIn(List<Long> episodeIds);
}
