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

    /** 归属用户 ID（数据隔离） */
    @Column(name = "owner_id")
    private Long ownerId;

    /** 所属项目文件夹 ID（null = 独立散落画布；非空 = 属于该项目文件夹并共享项目素材） */
    @Column(name = "folder_id")
    private Long folderId;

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

    /** 画风族标识（STYLE 技能的 styleKey；null/auto = 自动适配） */
    @Column(name = "style_key", length = 64)
    private String styleKey;

    /** 项目默认画风技能 */
    @Column(name = "style_skill_id")
    private Long styleSkillId;

    /** 项目默认光影技能 */
    @Column(name = "lighting_skill_id")
    private Long lightingSkillId;

    /** 项目默认质感技能 */
    @Column(name = "texture_skill_id")
    private Long textureSkillId;

    /** 目标受众（创建项目时确定） */
    @Column(name = "audience", length = 32)
    private String audience;

    /** 情绪看点 */
    @Column(name = "emotion", length = 32)
    private String emotion;

    /** 核心看点（原「故事看点」） */
    @Column(name = "story", length = 64)
    private String story;

    /** 总集数（1-100，null = 未设置） */
    @Column(name = "episode_count")
    private Integer episodeCount;

    /** 每集时长（分钟，null = 不限定） */
    @Column(name = "episode_duration")
    private Integer episodeDuration;

    /** 基础文稿（小说原文段落、原创灵感文本等） */
    @Column(name = "base_text", columnDefinition = "TEXT")
    private String baseText;

    /**
     * 总纲（JSON：世界观、势力关系、故事梗概、核心冲突）
     * 由 AI 解析生成
     */
    @Column(columnDefinition = "TEXT")
    private String synopsis;

    /**
     * 剧情大纲（JSON：一句话故事、核心冲突、核心看点、世界观维度、故事线节拍）
     * 剧情大纲页专用结构化数据；旧项目为空时由 synopsis 降级展示
     */
    @Column(name = "outline_json", columnDefinition = "TEXT")
    private String outlineJson;

    /** 项目封面（画布内首张图片/视频的 fileRef，保存画布时自动回填） */
    @Column(name = "cover_image")
    private String coverImage;

    /** 项目状态 */
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    @Builder.Default
    private ProjectStatus status = ProjectStatus.PARSING;

    /** 移入回收站时间（null = 未删除；WS-06 软删除，可恢复） */
    @Column(name = "deleted_at")
    private LocalDateTime deletedAt;

    /** 最近一次打开的剧集（「继续创作」指针，null = 尚未进入过任何剧集） */
    @Column(name = "last_episode_id")
    private Long lastEpisodeId;

    /** 最近一次打开项目的时间（列表排序 / 继续创作） */
    @Column(name = "last_opened_at")
    private LocalDateTime lastOpenedAt;

    @Column(name = "created_at", nullable = false, updatable = false)
    @Builder.Default
    private LocalDateTime createdAt = LocalDateTime.now();

    @Column(name = "updated_at")
    private LocalDateTime updatedAt;

    public enum ProjectStatus {
        /** AI 解析中（临时过渡状态） */
        PARSING,
        /** 进行中（AI 解析完成，可直接使用） */
        ACTIVE,
        /** 已完成 */
        COMPLETED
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