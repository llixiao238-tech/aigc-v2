package com.aigc.platform.workshop;

import org.springframework.data.jpa.repository.JpaRepository;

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
}
