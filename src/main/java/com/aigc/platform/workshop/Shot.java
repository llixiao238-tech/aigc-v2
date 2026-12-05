package com.aigc.platform.workshop;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * 分镜实体
 * 分集下的最小创作单元，含描述、提示词和生成状态
 */
@Entity
@Table(name = "shot")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Shot {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 所属分集 */
    @Column(name = "episode_id", nullable = false)
    private Long episodeId;

    /** 排序序号 */
    @Column(name = "sort_order", nullable = false)
    @Builder.Default
    private Integer sortOrder = 0;

    /** 分镜标题（短标题，用于卡片列表展示） */
    @Column(length = 200)
    private String title;

    /** 分镜描述 */
    @Column(columnDefinition = "TEXT")
    private String description;

    /** 生成提示词 */
    @Column(columnDefinition = "TEXT")
    private String prompt;

    /** 图片生成专用提示词（首帧画面描述） */
    @Column(name = "frame_prompt", columnDefinition = "TEXT")
    private String framePrompt;

    /** 分镜状态 */
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    @Builder.Default
    private Status status = Status.DRAFT;

    /** 最终输出素材 ID（可空） */
    @Column(name = "final_output_id")
    private Long finalOutputId;

    // ===== 专业分镜字段（旧数据为 NULL，前端按「未标注」降级展示） =====

    /** 景别：大远景/远景/全景/中景/中近景/近景/特写/大特写 */
    @Column(name = "shot_size", length = 32)
    private String shotSize;

    /** 机位角度：平视/俯拍/仰拍/侧拍/过肩/主观视角 */
    @Column(name = "camera_angle", length = 32)
    private String cameraAngle;

    /** 运镜：固定/推镜头/拉镜头/摇镜头/移镜头/跟镜头/升降/环绕/手持 */
    @Column(name = "camera_move", length = 32)
    private String cameraMove;

    /** 构图：中心构图/三分法/对称构图/框架构图/对角线/留白 */
    @Column(length = 32)
    private String composition;

    /** 光线：自然光/顺光/侧光/逆光/顶光/底光/柔光/硬光/夜景 */
    @Column(length = 32)
    private String lighting;

    /** 色调：暖调/冷调/自然/低饱和/高饱和/黑白/复古/赛博 */
    @Column(name = "color_tone", length = 32)
    private String colorTone;

    /** 动作描述（人物调度与表演） */
    @Column(columnDefinition = "TEXT")
    private String action;

    /** 台词（角色：内容） */
    @Column(columnDefinition = "TEXT")
    private String dialogue;

    /** 旁白 */
    @Column(columnDefinition = "TEXT")
    private String narration;

    /** 音效 */
    @Column(name = "sound_effect", columnDefinition = "TEXT")
    private String soundEffect;

    /** 背景音乐提示 */
    @Column(columnDefinition = "TEXT")
    private String bgm;

    /** 分镜时长（秒） */
    @Column(name = "duration_sec")
    private Integer durationSec;

    /** 情绪基调 */
    @Column(length = 32)
    private String emotion;

    /** 转场：切/叠化/淡入/淡出/划像/黑场/闪白 */
    @Column(length = 32)
    private String transition;

    /** 绑定的设定 ID（JSON 数组字符串，如 [1,2,3]） */
    @Column(name = "setting_ids", columnDefinition = "TEXT")
    private String settingIds;

    /** 是否由 AI 自动补齐：1 是，0/空 否 */
    @Column(name = "auto_filled")
    private Integer autoFilled;

    @Column(name = "created_at", nullable = false, updatable = false)
    @Builder.Default
    private LocalDateTime createdAt = LocalDateTime.now();

    @Column(name = "updated_at")
    private LocalDateTime updatedAt;

    /** 分镜状态 */
    public enum Status {
        /** 草稿 */
        DRAFT,
        /** 就绪 */
        READY,
        /** 生成中 */
        GENERATING,
        /** 已完成 */
        COMPLETED
    }
}
