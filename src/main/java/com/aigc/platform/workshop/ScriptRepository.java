package com.aigc.platform.workshop;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

public interface ScriptRepository extends JpaRepository<Script, Long> {

    /**
     * 按项目查询剧本
     */
    List<Script> findByProjectId(Long projectId);

    /**
     * 按分集查询剧本
     */
    List<Script> findByEpisodeId(Long episodeId);

    /**
     * 按项目和范围查询剧本
     */
    List<Script> findByProjectIdAndScope(Long projectId, Script.Scope scope);

    /**
     * 查询项目内最大的 episodeNo
     */
    @Query("SELECT MAX(s.episodeNo) FROM Script s WHERE s.projectId = :projectId AND s.episodeNo IS NOT NULL AND s.scope = :scope")
    Integer findMaxEpisodeNo(@Param("projectId") Long projectId, @Param("scope") Script.Scope scope);

    /**
     * 查询指定 episodeNo 范围内的剧本（用于幂等清理）
     */
    @Query("SELECT s FROM Script s WHERE s.projectId = :projectId AND s.episodeNo >= :startNo AND s.episodeNo < :endNo AND s.scope = :scope")
    List<Script> findByEpisodeNoRange(@Param("projectId") Long projectId, @Param("startNo") int startNo, @Param("endNo") int endNo, @Param("scope") Script.Scope scope);
}
