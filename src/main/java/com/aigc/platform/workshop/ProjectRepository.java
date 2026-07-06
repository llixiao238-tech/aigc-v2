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
}
