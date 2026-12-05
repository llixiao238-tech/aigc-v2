package com.aigc.platform.workshop;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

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
     * 按分镜删除快照（批量删除，避免 session 冲突）
     */
    @Modifying
    @Query("DELETE FROM ShotAssetSnapshot s WHERE s.shotId = :shotId")
    void deleteByShotId(Long shotId);

    /** 按分镜和生成模式查询快照 */
    List<ShotAssetSnapshot> findByShotIdAndMediaType(Long shotId, String mediaType);

    /** 按分镜和生成模式删除快照（批量删除，避免 session 冲突） */
    @Modifying
    @Query("DELETE FROM ShotAssetSnapshot s WHERE s.shotId = :shotId AND s.mediaType = :mediaType")
    void deleteByShotIdAndMediaType(Long shotId, String mediaType);
}
