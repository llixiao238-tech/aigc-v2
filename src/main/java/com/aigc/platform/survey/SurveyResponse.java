package com.aigc.platform.survey;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * 问卷答题记录实体
 * 盲评问卷：每道题对比视频 A / 视频 B，选择更优者
 */
@Entity
@Table(name = "survey_responses")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class SurveyResponse {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 问卷提交批次号（一次提交的所有题目共用同一批次） */
    @Column(name = "batch_no", nullable = false)
    private String batchNo;

    /** 题目序号（1-11） */
    @Column(name = "question_no", nullable = false)
    private Integer questionNo;

    /** 分镜 ID */
    @Column(name = "shot_id")
    private Long shotId;

    /** 分镜标题 */
    @Column(name = "shot_title", columnDefinition = "TEXT")
    private String shotTitle;

    /** 视频 A 文件引用（H3 定稿，盲评不展示模型名） */
    @Column(name = "video_a_ref", columnDefinition = "TEXT")
    private String videoARef;

    /** 视频 B 文件引用（Seedance 未定稿） */
    @Column(name = "video_b_ref", columnDefinition = "TEXT")
    private String videoBRef;

    /** 选择结果：A / B / TIE（平局） */
    @Column(name = "choice", nullable = false)
    private String choice;

    /** 答题耗时（秒，可选） */
    @Column(name = "elapsed_seconds")
    private Integer elapsedSeconds;

    @Column(name = "created_at", nullable = false, updatable = false)
    @Builder.Default
    private LocalDateTime createdAt = LocalDateTime.now();
}
