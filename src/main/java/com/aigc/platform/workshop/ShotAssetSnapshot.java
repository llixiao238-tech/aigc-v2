package com.aigc.platform.workshop;

import jakarta.persistence.*;
import lombok.*;

/**
 * 分镜素材快照关联
 * 记录分镜匹配到的素材及匹配时的标签快照
 */
@Entity
@Table(name = "shot_asset_snapshot")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ShotAssetSnapshot {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 所属分镜 */
    @Column(name = "shot_id", nullable = false)
    private Long shotId;

    /** 关联素材 ID */
    @Column(name = "asset_id", nullable = false)
    private Long assetId;

    /** 匹配时的标签快照（JSON 数组字符串） */
    @Column(columnDefinition = "TEXT")
    private String matchedTags;

    /** 生成模式（IMAGE_GENERATE / VIDEO_FIRST_FRAME / VIDEO_FIRST_LAST_FRAME / VIDEO_REFERENCE / THREED_IMAGE） */
    @Column(name = "media_type")
    private String mediaType;
}
