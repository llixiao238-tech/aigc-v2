package com.aigc.platform.workshop;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface WorkspaceWorkflowGraphRepository extends JpaRepository<WorkspaceWorkflowGraph, Long> {
    Optional<WorkspaceWorkflowGraph> findByProjectId(Long projectId);
}
