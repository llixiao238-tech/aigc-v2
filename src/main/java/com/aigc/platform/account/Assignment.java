package com.aigc.platform.account;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * 班级作业
 * 教师按班级布置作业（可选关联课程），学生在截止时间前提交自己的项目
 */
@Entity
@Table(name = "assignment")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Assignment {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 所属班级 */
    @Column(name = "class_id", nullable = false)
    private Long classId;

    /** 可选关联课程 */
    @Column(name = "course_id")
    private Long courseId;

    /** 作业标题 */
    @Column(nullable = false)
    private String title;

    /** 作业要求说明 */
    @Column(columnDefinition = "TEXT")
    private String description;

    /** 截止时间（为空表示不限） */
    @Column(name = "deadline")
    private LocalDateTime deadline;

    /** 布置人 */
    @Column(name = "created_by", nullable = false)
    private Long createdBy;

    @Column(name = "created_at", nullable = false, updatable = false)
    @Builder.Default
    private LocalDateTime createdAt = LocalDateTime.now();
}
