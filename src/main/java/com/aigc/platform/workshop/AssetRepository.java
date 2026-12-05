package com.aigc.platform.workshop;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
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
     * 按多个范围和项目 ID 查询（项目素材 + 成品入库的素材库素材）
     */
    List<Asset> findByScopeInAndProjectId(Collection<Asset.Scope> scopes, Long projectId);

    /**
     * 按范围和类别查询
     */
    List<Asset> findByScopeAndCategory(Asset.Scope scope, Asset.Category category);

    /**
     * 按范围查询
     */
    List<Asset> findByScope(Asset.Scope scope);

    List<Asset> findByProjectIdAndCategory(Long projectId, Asset.Category category);
}
