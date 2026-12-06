package com.aigc.platform.workshop;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

/**
 * 统一工作台节点仓储
 */
public interface WorkspaceNodeRepository extends JpaRepository<WorkspaceNode, Long> {

    List<WorkspaceNode> findByProjectIdOrderBySortOrderAscIdAsc(Long projectId);

    List<WorkspaceNode> findByProjectIdAndParentIdOrderBySortOrderAscIdAsc(Long projectId, Long parentId);

    long countByProjectId(Long projectId);

    void deleteByProjectId(Long projectId);
}
