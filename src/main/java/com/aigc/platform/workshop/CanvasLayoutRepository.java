package com.aigc.platform.workshop;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

/**
 * 画布布局 Repository
 */
public interface CanvasLayoutRepository extends JpaRepository<CanvasLayout, Long> {

    Optional<CanvasLayout> findByCanvasKey(String canvasKey);

    List<CanvasLayout> findByProjectIdOrderByIdAsc(Long projectId);

    List<CanvasLayout> findByProjectIdInOrderByIdAsc(List<Long> projectIds);

    Optional<CanvasLayout> findByEpisodeId(Long episodeId);

    /** 项目当前主画布（确定性排序：多条历史脏数据时取最早一行） */
    Optional<CanvasLayout> findFirstByProjectIdAndIsMainTrueOrderByIdAsc(Long projectId);

    /** 项目全部主画布标记行（isMain 唯一化清理用） */
    List<CanvasLayout> findByProjectIdAndIsMainTrue(Long projectId);

    void deleteByEpisodeId(Long episodeId);
}
