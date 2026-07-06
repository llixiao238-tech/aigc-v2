package com.aigc.platform.workshop;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

/**
 * 分镜素材快照仓储
 */
public interface ShotAssetSnapshotRepository extends JpaRepository<ShotAssetSnapshot, Long> {

    /**
     * 按分镜查询快照
     */
    List<ShotAssetSnapshot> findByShotId(Long shotId);

    /**
     * 按分镜删除快照
     */
    void deleteByShotId(Long shotId);
}
