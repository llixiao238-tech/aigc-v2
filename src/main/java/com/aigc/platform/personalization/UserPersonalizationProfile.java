package com.aigc.platform.personalization;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * 创作者个性化画像（1:1 绑定用户）
 *
 * <p>严格遵守 SQLite 安全约束：不使用 {@code @Enumerated}，所有受控取值在服务层白名单校验；
 * {@code activeSkillIdsJson} 是「默认生效技能」的唯一事实源（同时兼容个人技能与平台预置技能，上限 3 项）。
 */
@Entity
@Table(name = "user_personalization_profile",
        uniqueConstraints = @UniqueConstraint(
                name = "uk_user_pers_profile_user",
                columnNames = {"user_id"}
        ))
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class UserPersonalizationProfile {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 所属用户 ID（全表唯一，由表级约束 uk_user_pers_profile_user 保证） */
    @Column(name = "user_id", nullable = false)
    private Long userId;

    /** 全局默认生效开关（关闭后不注入 Flow 与生图/生视频上下文） */
    @Column(name = "enabled", nullable = false)
    @Builder.Default
    private Boolean enabled = true;

    /** 视觉美学底色（<=160 字） */
    @Column(name = "aesthetic_dna", length = 160)
    private String aestheticDna;

    /** 导演倾向与视听节奏（<=120 字） */
    @Column(name = "directorial_voice", length = 120)
    private String directorialVoice;

    /** 创作禁忌 / 避雷规则（<=120 字） */
    @Column(name = "avoidance_rules", length = 120)
    private String avoidanceRules;

    /** 默认画面比例（16:9 | 9:16 | 1:1 | 4:3 | 3:4 | 21:9） */
    @Column(name = "preferred_aspect_ratio", length = 16)
    private String preferredAspectRatio;

    /** 默认生图模型 ID */
    @Column(name = "preferred_image_model", length = 128)
    private String preferredImageModel;

    /** 默认生视频模型 ID */
    @Column(name = "preferred_video_model", length = 128)
    private String preferredVideoModel;

    /** 默认视频时长（4..10 秒） */
    @Column(name = "preferred_duration_sec")
    private Integer preferredDurationSec;

    /** 默认生效技能 externalId 列表（JSON 字符串数组，上限 3 项） */
    @Column(name = "active_skill_ids_json", nullable = false, columnDefinition = "TEXT")
    @Builder.Default
    private String activeSkillIdsJson = "[]";

    @Column(name = "created_at", nullable = false, updatable = false)
    @Builder.Default
    private LocalDateTime createdAt = LocalDateTime.now();

    @Column(name = "updated_at", nullable = false)
    @Builder.Default
    private LocalDateTime updatedAt = LocalDateTime.now();
}
