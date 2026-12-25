package com.aigc.platform.workshop;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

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

    /**
     * 按归属用户查询个人素材库资产（按创建时间倒序）
     */
    List<Asset> findByScopeAndOwnerIdOrderByCreatedAtDesc(Asset.Scope scope, Long ownerId);

    /**
     * 按 (scope, ownerId, fileRef) 查重（Copy-on-Archive 幂等去重）
     */
    Optional<Asset> findFirstByScopeAndOwnerIdAndFileRef(Asset.Scope scope, Long ownerId, String fileRef);

    /**
     * 租户隔离查询：当前用户自有资产 + 历史/平台公开资产（ownerId IS NULL）
     */
    @Query("SELECT a FROM Asset a WHERE a.scope = :scope AND (a.ownerId = :uid OR a.ownerId IS NULL) ORDER BY a.createdAt DESC, a.id DESC")
    List<Asset> findVisibleByScope(@Param("scope") Asset.Scope scope, @Param("uid") Long uid);

    /**
     * 租户隔离按类别查询：当前用户自有资产 + 历史/平台公开资产（ownerId IS NULL）
     */
    @Query("SELECT a FROM Asset a WHERE a.scope = :scope AND a.category = :category AND (a.ownerId = :uid OR a.ownerId IS NULL) ORDER BY a.createdAt DESC, a.id DESC")
    List<Asset> findVisibleByScopeAndCategory(@Param("scope") Asset.Scope scope,
                                              @Param("category") Asset.Category category,
                                              @Param("uid") Long uid);
}
