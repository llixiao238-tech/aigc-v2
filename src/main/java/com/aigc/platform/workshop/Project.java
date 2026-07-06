package com.aigc.platform.workshop;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * 项目实体
 * 遵循「项目→分集→分镜」三级创作结构的最顶层
 */
@Entity
@Table(name = "project")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Project {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 项目名称 */
    @Column(nullable = false)
    private String name;

    /** 画面比例 */
    @Enumerated(EnumType.STRING)
    @Column(name = "aspect_ratio", nullable = false)
    private AspectRatio aspectRatio;

    /** 剧目类型 */
    @Enumerated(EnumType.STRING)
    @Column(name = "show_type", nullable = false)
    private ShowType showType;

    /** 基础文稿（小说原文段落、原创灵感文本等） */
    @Column(name = "base_text", columnDefinition = "TEXT")
    private String baseText;

    /**
     * 总纲（JSON：世界观、势力关系、故事梗概、核心冲突）
     * 由 AI 解析生成
     */
    @Column(columnDefinition = "TEXT")
    private String synopsis;

    /** 项目状态 */
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    @Builder.Default
    private ProjectStatus status = ProjectStatus.DRAFT;

    @Column(name = "created_at", nullable = false, updatable = false)
    @Builder.Default
    private LocalDateTime createdAt = LocalDateTime.now();

    @Column(name = "updated_at")
    private LocalDateTime updatedAt;

    public enum ProjectStatus {
        /** AI 解析中 */
        PARSING,
        /** 草稿（AI 解析完成，待用户确认） */
        DRAFT,
        /** 已确认，可正常使用 */
        ACTIVE
    }

    /** 画面比例 */
    public enum AspectRatio {
        /** 16:9 横屏 */
        RATIO_16_9,
        /** 9:16 竖屏 */
        RATIO_9_16
    }

    /** 剧目类型 */
    public enum ShowType {
        /** 动画漫剧 */
        ANIMATION,
        /** 仿真人剧 */
        LIVE_ACTION
    }
}
