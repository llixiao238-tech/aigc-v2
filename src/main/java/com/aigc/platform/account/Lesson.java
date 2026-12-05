package com.aigc.platform.account;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * 课时（班级学期课程的 Token 分配计划单位）
 * 教师按课时表逐课时给全班统一发放额度
 */
@Entity
@Table(name = "lesson", uniqueConstraints = {
        @UniqueConstraint(columnNames = {"class_id", "lesson_no"})
})
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Lesson {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 所属班级（冗余自课程，发放与权限校验按班级进行） */
    @Column(name = "class_id", nullable = false)
    private Long classId;

    /** 所属课程 */
    @Column(name = "course_id", nullable = false)
    private Long courseId;

    /** 课时序号（课程内第几课时，按课程独立编号） */
    @Column(name = "lesson_no", nullable = false)
    private Integer lessonNo;

    /** 课时主题 */
    private String title;

    /** 每人发放额度 */
    @Column(name = "amount_per_student", nullable = false)
    private Long amountPerStudent;

    /** 状态：待发放 / 已发放 / 已结课 */
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    @Builder.Default
    private Status status = Status.PLANNED;

    /** 发放时间 */
    @Column(name = "dispatched_at")
    private LocalDateTime dispatchedAt;

    /** 实际发放人数 */
    @Column(name = "dispatched_count")
    @Builder.Default
    private Integer dispatchedCount = 0;

    /** 结课时间（结课后学生剩余额度已回收到班级） */
    @Column(name = "settled_at")
    private LocalDateTime settledAt;

    /** 结课时回收的剩余额度合计 */
    @Column(name = "settled_amount")
    @Builder.Default
    private Long settledAmount = 0L;

    @Column(name = "created_at", nullable = false, updatable = false)
    @Builder.Default
    private LocalDateTime createdAt = LocalDateTime.now();

    public enum Status {
        /** 待发放 */
        PLANNED,
        /** 已发放 */
        DISPATCHED,
        /** 已结课（剩余额度已回收到班级，不可再发放） */
        SETTLED
    }
}
