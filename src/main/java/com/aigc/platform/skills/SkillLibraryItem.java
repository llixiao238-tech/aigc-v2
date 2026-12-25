package com.aigc.platform.skills;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * 技能库条目（平台内置创作技法与工作流，离线快照）
 *
 * <p>对应渐进式披露的第一层：卡片列表只读取名称、简介、分类、参考文件数量；
 * 主文档 {@link #contentMd}（SKILL.md）在打开详情时加载；参考文档在第三层按需加载，
 * 见 {@link SkillReferenceItem}。
 */
@Entity
@Table(name = "skill_library_item", indexes = {
        @Index(name = "idx_skill_library_external", columnList = "external_id", unique = true),
        @Index(name = "idx_skill_library_category", columnList = "category_id"),
        @Index(name = "idx_skill_library_owner", columnList = "owner_id")
})
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class SkillLibraryItem {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 来源站点的技能 ID（幂等导入用） */
    @Column(name = "external_id", nullable = false, length = 64, unique = true)
    private String externalId;

    /** 来源技能键（分享/引用用） */
    @Column(name = "skill_key", length = 64)
    private String skillKey;

    @Column(nullable = false, length = 200)
    private String name;

    @Column(length = 1000)
    private String description;

    @Column(name = "category_id", length = 64)
    private String categoryId;

    @Column(name = "category_name", length = 64)
    private String categoryName;

    @Column(name = "author_name", length = 128)
    private String authorName;

    @Column(name = "author_avatar", length = 512)
    private String authorAvatar;

    /** 使用示例提示（卡片上的“试试这样说”） */
    @Column(name = "input_hint", length = 1000)
    private String inputHint;

    @Column(name = "cover_url", length = 1000)
    private String coverUrl;

    /** 模型标签（JSON：名称 + 类型） */
    @Column(name = "model_tags", columnDefinition = "TEXT")
    private String modelTags;

    /** SKILL.md 正文 */
    @Column(name = "content_md", columnDefinition = "TEXT")
    private String contentMd;

    /** 参考文档数量与估算 token（列表页展示，不读正文） */
    @Column(name = "ref_count")
    @Builder.Default
    private Integer refCount = 0;

    @Column(name = "token_estimate")
    @Builder.Default
    private Integer tokenEstimate = 0;

    /** 来源统计（使用人数 / 收藏等，JSON） */
    @Column(columnDefinition = "TEXT")
    private String stats;

    @Column(name = "source_url", length = 512)
    private String sourceUrl;

    @Column(name = "published_at")
    private Long publishedAt;

    /** 归属用户 ID；null = 平台内置精选技能（只读，全员可见） */
    @Column(name = "owner_id")
    private Long ownerId;

    /** 技能类型（VARCHAR，禁止 @Enumerated 避免 SQLite CHECK 锁死）：STYLE | WORKFLOW；null 视为 WORKFLOW */
    @Column(name = "skill_type", length = 24)
    private String skillType;

    /** 精炼视觉/风格提示词片段（STYLE 类型直接用于生图/生视频与 Flow 引用） */
    @Column(name = "prompt_fragment", columnDefinition = "TEXT")
    private String promptFragment;

    /** 绑定参考图 JSON 数组（最多 3 项：[{fileRef, label, libraryAssetId}]） */
    @Column(name = "ref_assets_json", columnDefinition = "TEXT")
    private String refAssetsJson;

    /** 可选轻量默认规格 JSON（{aspectRatio, model, resolution, durationSec, appliesTo}） */
    @Column(name = "default_params_json", columnDefinition = "TEXT")
    private String defaultParamsJson;

    /** 从平台内置或已有技能 fork 而来时的源技能 ID */
    @Column(name = "forked_from_id")
    private Long forkedFromId;

    @Column(name = "created_at", nullable = false, updatable = false)
    @Builder.Default
    private LocalDateTime createdAt = LocalDateTime.now();

    @Column(name = "updated_at", nullable = false)
    @Builder.Default
    private LocalDateTime updatedAt = LocalDateTime.now();

    /** 规范化技能类型（历史/缺省 null 一律回退为 WORKFLOW） */
    public String effectiveSkillType() {
        return "STYLE".equalsIgnoreCase(this.skillType) ? "STYLE" : "WORKFLOW";
    }
}
