package com.aigc.platform.workshop;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface ProjectRepository extends JpaRepository<Project, Long> {

    /**
     * 按名称搜索（模糊匹配）
     */
    List<Project> findByNameContainingIgnoreCase(String name);

    /**
     * 按状态查询
     */
    List<Project> findByStatus(Project.ProjectStatus status);

    /**
     * 按归属用户查询（数据隔离）
     */
    List<Project> findByOwnerIdOrderByCreatedAtDesc(Long ownerId);

    /**
     * 按归属用户 + 名称模糊查询（数据隔离）
     */
    List<Project> findByOwnerIdAndNameContainingIgnoreCase(Long ownerId, String name);

    /** 归属用户的未删除项目（工作台列表） */
    List<Project> findByOwnerIdAndDeletedAtIsNullOrderByCreatedAtDesc(Long ownerId);

    /** 归属用户的未删除项目 + 名称模糊查询 */
    List<Project> findByOwnerIdAndDeletedAtIsNullAndNameContainingIgnoreCase(Long ownerId, String name);

    /** 归属用户的回收站项目（按删除时间倒序） */
    List<Project> findByOwnerIdAndDeletedAtIsNotNullOrderByDeletedAtDesc(Long ownerId);
}
