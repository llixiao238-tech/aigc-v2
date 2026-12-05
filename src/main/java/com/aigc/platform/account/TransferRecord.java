package com.aigc.platform.account;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * 班级 Token 资金流水（统一账本）
 * 记录所有涉及班级余额/学生余额的资金动作：划拨、回收、课时发放、临时 Token、申请补发
 */
@Entity
@Table(name = "transfer_record", indexes = {
        @Index(name = "idx_transfer_class", columnList = "class_id"),
        @Index(name = "idx_transfer_created", columnList = "created_at")
})
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class TransferRecord {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 流水类型 */
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Type type;

    /** 班级 ID */
    @Column(name = "class_id")
    private Long classId;

    /** 关联课时 ID（仅课时发放） */
    @Column(name = "lesson_id")
    private Long lessonId;

    /** 关联学生 ID（仅学生维度动作，如申请补发） */
    @Column(name = "user_id")
    private Long userId;

    /** 相关学生用户名（冗余，方便展示） */
    private String username;

    /** 金额（正数） */
    @Column(nullable = false)
    private Long amount;

    /** 备注 */
    @Column(columnDefinition = "TEXT")
    private String note;

    /** 操作人 ID */
    @Column(name = "operator_id")
    private Long operatorId;

    @Column(name = "created_at", nullable = false, updatable = false)
    @Builder.Default
    private LocalDateTime createdAt = LocalDateTime.now();

    public enum Type {
        /** 划拨：管理员 -> 班级 */
        TRANSFER_OUT,
        /** 回收：班级 -> 管理员 */
        RECYCLE_IN,
        /** 课时发放：班级 -> 全班学生 */
        LESSON_DISPATCH,
        /** 临时 Token 发放：班级 -> 学生 */
        TEMP_TOKEN_OUT,
        /** 临时 Token 过期回收：学生 -> 班级 */
        TEMP_TOKEN_RECYCLE,
        /** 申请批准补发：管理员 -> 学生 */
        REQUEST_GRANT,
        /** 管理员直接分配/调整积分 */
        ADMIN_ADJUST,
        /** 课时结课回收：学生 -> 班级（结课后剩余额度回收） */
        LESSON_SETTLE
    }
}
