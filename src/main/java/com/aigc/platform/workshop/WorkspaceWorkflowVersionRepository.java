package com.aigc.platform.workshop;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface WorkspaceWorkflowVersionRepository extends JpaRepository<WorkspaceWorkflowVersion, Long> {

    List<WorkspaceWorkflowVersion> findTop30ByProjectIdOrderByCreatedAtDescIdDesc(Long projectId);

    List<WorkspaceWorkflowVersion> findByProjectIdOrderByCreatedAtDescIdDesc(Long projectId);

    Optional<WorkspaceWorkflowVersion> findByIdAndProjectId(Long id, Long projectId);
}
