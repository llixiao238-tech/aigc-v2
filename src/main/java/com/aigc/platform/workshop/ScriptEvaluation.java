package com.aigc.platform.workshop;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * 剧本专业评估结果
 * 每次评估生成一个版本，保留历史便于对比
 */
@Entity
@Table(name = "script_evaluation")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ScriptEvaluation {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 被评估的剧本 */
    @Column(name = "script_id", nullable = false)
    private Long scriptId;

    /** 所属项目 */
    @Column(name = "project_id")
    private Long projectId;

    /** 所属分集（分集级剧本时有值） */
    @Column(name = "episode_id")
    private Long episodeId;

    /** 评估版本号，从 1 递增 */
    @Column(nullable = false)
    @Builder.Default
    private Integer version = 1;

    /** 评估使用的模型标识 */
    @Column(length = 128)
    private String model;

    /** 11 个维度的评分明细（JSON 数组） */
    @Column(name = "dimensions_json", columnDefinition = "TEXT")
    private String dimensionsJson;

    /** 加权总分（0-100） */
    @Column(name = "total_score")
    private Double totalScore;

    /** 等级：S / A / B / C / D */
    @Column(length = 8)
    private String grade;

    /** 总体结论 */
    @Column(columnDefinition = "TEXT")
    private String summary;

    /** 评估发起人 */
    @Column(name = "created_by")
    private Long createdBy;

    @Column(name = "created_at", nullable = false, updatable = false)
    @Builder.Default
    private LocalDateTime createdAt = LocalDateTime.now();
}
