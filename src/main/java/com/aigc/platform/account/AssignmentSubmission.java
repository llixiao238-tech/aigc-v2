package com.aigc.platform.account;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * 作业提交记录
 * 一名学生在一份作业下只有一条记录，重复提交会覆盖上一次内容（已评分后不可再提交）
 */
@Entity
@Table(name = "assignment_submission", uniqueConstraints = {
        @UniqueConstraint(columnNames = {"assignment_id", "student_id"})
})
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class AssignmentSubmission {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "assignment_id", nullable = false)
    private Long assignmentId;

    @Column(name = "student_id", nullable = false)
    private Long studentId;

    /** 提交时学生名快照 */
    @Column(name = "student_name")
    private String studentName;

    /** 提交的作品项目 */
    @Column(name = "project_id")
    private Long projectId;

    /** 项目名快照 */
    @Column(name = "project_name")
    private String projectName;

    /** 可选关联分集 */
    @Column(name = "episode_id")
    private Long episodeId;

    /** 学生提交说明 */
    @Column(columnDefinition = "TEXT")
    private String note;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    @Builder.Default
    private Status status = Status.SUBMITTED;

    /** 教师评分 0-100 */
    private Integer score;

    /** 教师评语 */
    @Column(name = "teacher_comment", columnDefinition = "TEXT")
    private String teacherComment;

    @Column(name = "submitted_at")
    private LocalDateTime submittedAt;

    @Column(name = "graded_at")
    private LocalDateTime gradedAt;

    @Column(name = "graded_by")
    private Long gradedBy;

    public enum Status {
        /** 已提交待评分 */
        SUBMITTED,
        /** 已评分 */
        GRADED
    }
}
