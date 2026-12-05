package com.aigc.platform.account;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * 班级实体
 * 由老师（admin）创建，用于管理学生和 Token 发放
 */
@Entity
@Table(name = "class_group")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ClassGroup {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 班级名称 */
    @Column(nullable = false, unique = true)
    private String name;

    /** 班级积分余额（老师划拨，用于发放和临时积分申请） */
    @Column(name = "token_balance", nullable = false)
    @Builder.Default
    private Long tokenBalance = 0L;

    /** 创建者（admin 用户 ID） */
    @Column(name = "created_by", nullable = false)
    private Long createdBy;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    /**
     * 兜底：存量数据时间戳可能为 NULL，更新时补齐，避免 NOT NULL 约束失败
     */
    @PreUpdate
    void fillTimestampsOnUpdate() {
        if (createdAt == null) createdAt = LocalDateTime.now();
        if (updatedAt == null) updatedAt = LocalDateTime.now();
    }
}