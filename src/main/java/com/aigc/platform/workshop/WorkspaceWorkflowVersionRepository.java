package com.aigc.platform.workshop;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface WorkspaceWorkflowVersionRepository extends JpaRepository<WorkspaceWorkflowVersion, Long> {

    List<WorkspaceWorkflowVersion> findTop30ByProjectIdOrderByCreatedAtDescIdDesc(Long projectId);

    List<WorkspaceWorkflowVersion> findByProjectIdOrderByCreatedAtDescIdDesc(Long projectId);

    Optional<WorkspaceWorkflowVersion> findByIdAndProjectId(Long id, Long projectId);

    /** 单条 SQL 条件清理超出保留上限的旧快照，避免全表读取与逐行 deleteAll 触发 SQLite 并发写放大 */
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query(value = "DELETE FROM workspace_workflow_version "
            + "WHERE project_id = :projectId "
            + "AND id NOT IN ("
            + "  SELECT id FROM workspace_workflow_version "
            + "  WHERE project_id = :projectId "
            + "  ORDER BY created_at DESC, id DESC "
            + "  LIMIT :keepCount"
            + ")", nativeQuery = true)
    int pruneOldVersions(@Param("projectId") Long projectId, @Param("keepCount") int keepCount);
}
