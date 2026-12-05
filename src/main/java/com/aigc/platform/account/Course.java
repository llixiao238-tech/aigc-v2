package com.aigc.platform.account;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * 课程实体
 * 课程属于单个班级（班级私有），每门课程有独立课时表与课时编号
 */
@Entity
@Table(name = "course", uniqueConstraints = {
        @UniqueConstraint(columnNames = {"class_id", "name"})
})
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Course {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 所属班级 */
    @Column(name = "class_id", nullable = false)
    private Long classId;

    /** 课程名称（同班唯一） */
    @Column(nullable = false)
    private String name;

    /** 课程简介 */
    @Column(length = 500)
    private String description;

    /** 创建者（教师/管理员用户 ID） */
    @Column(name = "created_by", nullable = false)
    private Long createdBy;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    @PreUpdate
    void fillTimestampsOnUpdate() {
        if (createdAt == null) createdAt = LocalDateTime.now();
        if (updatedAt == null) updatedAt = LocalDateTime.now();
    }
}
