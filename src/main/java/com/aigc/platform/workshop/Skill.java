package com.aigc.platform.workshop;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * 技能实体（纯提示词技能）
 * 技能 = 提示词片段 + 推荐生成参数，按 STYLE / LIGHTING / TEXTURE 三类组织。
 * 平台预置技能 isSystem=true 只读，用户可「复制为我的」后再编辑。
 */
@Entity
@Table(name = "skill")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Skill {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 归属用户 ID；null = 平台预置（所有用户可见） */
    @Column(name = "owner_id")
    private Long ownerId;

    @Column(nullable = false)
    private String name;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Category category;

    /** 画风族标识（仅 STYLE：同一 styleKey 归为一族，如 guofeng / anime / pixar） */
    @Column(name = "style_key", length = 64)
    private String styleKey;

    /**
     * 用户自定义分类名（技能库按此分组展示，可自由新建）。
     * 为空时回退到系统类别对应的默认分组名。
     */
    @Column(name = "group_name", length = 64)
    private String groupName;

    @Column(columnDefinition = "TEXT")
    private String description;

    /** 提示词片段：拼装进最终 prompt */
    @Column(name = "prompt_fragment", columnDefinition = "TEXT", nullable = false)
    private String promptFragment;

    /** 推荐模型（用户未手动修改时套用） */
    @Column(name = "default_model")
    private String defaultModel;

    @Column(name = "default_resolution")
    private String defaultResolution;

    @Column(name = "default_duration")
    private Integer defaultDuration;

    /** 适用生成类型：IMAGE,VIDEO,THREED 逗号分隔；空 = 全部适用 */
    @Column(name = "applies_to", length = 64)
    private String appliesTo;

    @Column(name = "is_system")
    private Boolean isSystem;

    @Builder.Default
    private Boolean enabled = true;

    @Column(name = "sort_order")
    private Integer sortOrder;

    /** 预览图引用（可空，前端用渐变占位） */
    @Column(name = "preview_ref")
    private String previewRef;

    @Column(name = "created_at")
    private LocalDateTime createdAt;

    @Column(name = "updated_at")
    private LocalDateTime updatedAt;

    public enum Category {
        /** 画风 */
        STYLE,
        /** 光影 */
        LIGHTING,
        /** 质感 */
        TEXTURE,
        /** 其他 */
        OTHER
    }
}
