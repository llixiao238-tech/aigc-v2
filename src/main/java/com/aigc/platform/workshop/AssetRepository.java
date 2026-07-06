package com.aigc.platform.workshop;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

/**
 * 素材仓储
 */
public interface AssetRepository extends JpaRepository<Asset, Long> {

    /**
     * 按范围和项目 ID 查询
     */
    List<Asset> findByScopeAndProjectId(Asset.Scope scope, Long projectId);

    /**
     * 按范围和类别查询
     */
    List<Asset> findByScopeAndCategory(Asset.Scope scope, Asset.Category category);

    /**
     * 按范围查询
     */
    List<Asset> findByScope(Asset.Scope scope);
}
