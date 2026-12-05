package com.aigc.platform.workshop;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface SettingRepository extends JpaRepository<Setting, Long> {

    List<Setting> findByProjectId(Long projectId);

    List<Setting> findByProjectIdAndCategory(Long projectId, Setting.Category category);

    long countByProjectId(Long projectId);

    void deleteByProjectId(Long projectId);
}
