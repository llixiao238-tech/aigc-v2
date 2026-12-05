package com.aigc.platform.workshop;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * 剧本创作技能（工作流节点型技能）
 *
 * 与画面提示词技能（Skill）分开建模：剧本技能描述的是「怎么生成剧本」，
 * 包含前置条件、访谈策略、任务提示词模板、产出契约与是否直接落库。
 * 平台预置「创作 / 续写 / 裂变」三条 isSystem=true 只读技能，用户可在此基础上自定义。
 */
@Entity
@Table(name = "script_skill")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ScriptSkill {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 归属用户 ID；null = 平台预置（所有用户可见） */
    @Column(name = "owner_id")
    private Long ownerId;

    /** 系统技能标识：create / continue / adapt；用户技能为空 */
    @Column(name = "code", length = 32)
    private String code;

    @Column(nullable = false)
    private String name;

    /** 前端图标标识：sparkles / pen / shuffle / wand / layers / zap / message / refresh / book */
    @Column(length = 32)
    private String icon;

    /** Tab 悬浮说明 */
    @Column(columnDefinition = "TEXT")
    private String description;

    /** 输入框占位提示 */
    @Column(columnDefinition = "TEXT")
    private String placeholder;

    /** 发送按钮文案 */
    @Column(name = "send_label", length = 32)
    private String sendLabel;

    /**
     * 任务提示词模板（只写「任务要求」段落）。
     * 项目上下文、已有剧本、参考文本由后端统一注入；
     * 可用变量：{{skillName}} {{projectName}} {{idea}} {{referenceText}} {{episodeCount}}
     */
    @Column(name = "prompt_template", columnDefinition = "TEXT", nullable = false)
    private String promptTemplate;

    /** 是否需要项目已有剧情（大纲 + 分集 / 承载大纲的项目剧本） */
    @Column(name = "requires_basis")
    private Boolean requiresBasis;

    /** 访谈策略：FULL 完整大纲访谈 / BRIEF 只问 1 题 / NONE 不访谈 */
    @Enumerated(EnumType.STRING)
    @Column(name = "interview_mode", length = 16)
    private InterviewMode interviewMode;

    /** 访谈侧重：BRIEF 模式传给模型的一句话引导 */
    @Column(name = "question_hint", columnDefinition = "TEXT")
    private String questionHint;

    /** 产出形态：OUTLINE_EPISODES 大纲 + 分集 / EPISODES 仅分集剧本 */
    @Enumerated(EnumType.STRING)
    @Column(name = "output_mode", length = 24)
    private OutputMode outputMode;

    /** 是否直接落库（仅 OUTLINE_EPISODES 生效；false 时走「生成草稿 → 导入确认」） */
    @Column(name = "auto_persist")
    private Boolean autoPersist;

    @Column(name = "is_system")
    private Boolean isSystem;

    @Builder.Default
    private Boolean enabled = true;

    @Column(name = "sort_order")
    private Integer sortOrder;

    @Column(name = "created_at")
    private LocalDateTime createdAt;

    @Column(name = "updated_at")
    private LocalDateTime updatedAt;

    public enum InterviewMode {
        /** 完整访谈：逐题确认方向、故事线、起点、主体范围 */
        FULL,
        /** 轻量访谈：只问 1 题确认本次侧重 */
        BRIEF,
        /** 不访谈：直接按模板生成 */
        NONE
    }

    public enum OutputMode {
        /** 剧情大纲 + 分集剧本 */
        OUTLINE_EPISODES,
        /** 仅分集剧本（草稿待导入） */
        EPISODES
    }
}
