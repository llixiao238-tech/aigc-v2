package com.aigc.platform.workshop;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

/**
 * 统一工作台节点仓储
 */
public interface WorkspaceNodeRepository extends JpaRepository<WorkspaceNode, Long> {

    List<WorkspaceNode> findByProjectIdOrderBySortOrderAscIdAsc(Long projectId);

    List<WorkspaceNode> findByProjectIdAndParentIdOrderBySortOrderAscIdAsc(Long projectId, Long parentId);

    List<WorkspaceNode> findByProjectIdAndFolderIdIsNullOrderBySortOrderAscIdAsc(Long projectId);

    List<WorkspaceNode> findByProjectIdAndFolderIdIsNullAndNodeTypeNotOrderBySortOrderAscIdAsc(
            Long projectId, WorkspaceNode.NodeType excludedType);

    List<WorkspaceNode> findByProjectIdAndNodeTypeOrderBySortOrderAscIdAsc(
            Long projectId, WorkspaceNode.NodeType nodeType);

    List<WorkspaceNode> findByFolderIdAndNodeTypeNotOrderBySortOrderAscIdAsc(
            Long folderId, WorkspaceNode.NodeType excludedType);

    List<WorkspaceNode> findByFolderIdAndParentIdAndNodeTypeNotOrderBySortOrderAscIdAsc(
            Long folderId, Long parentId, WorkspaceNode.NodeType excludedType);

    long countByProjectId(Long projectId);

    long countByFolderIdAndNodeTypeNotIn(Long folderId, List<WorkspaceNode.NodeType> excludedTypes);

    void deleteByProjectId(Long projectId);

    void deleteByProjectIdAndFolderIdIsNull(Long projectId);

    void deleteByProjectIdAndNodeType(Long projectId, WorkspaceNode.NodeType nodeType);

    void deleteByFolderId(Long folderId);
}
