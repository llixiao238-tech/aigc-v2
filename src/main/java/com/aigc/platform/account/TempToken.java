package com.aigc.platform.account;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * 临时 Token 记录
 * 学生申请，从班级余额扣除，24小时有效，过期自动回收
 */
@Entity
@Table(name = "temp_token")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class TempToken {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 申请人 ID */
    @Column(name = "user_id", nullable = false)
    private Long userId;

    /** 申请人用户名 */
    @Column(nullable = false)
    private String username;

    /** 所属班级 ID */
    @Column(name = "class_id", nullable = false)
    private Long classId;

    /** 发放额度 */
    @Column(nullable = false)
    private Long amount;

    /** 已使用额度 */
    @Column(name = "used_amount", nullable = false)
    @Builder.Default
    private Long usedAmount = 0L;

    /** 状态 */
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    @Builder.Default
    private Status status = Status.ACTIVE;

    /** 过期时间（创建后24小时） */
    @Column(name = "expires_at", nullable = false)
    private LocalDateTime expiresAt;

    /** 创建时间（创建后不可更新，避免整行 UPDATE 时写入 NULL 触发约束失败） */
    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @Column(name = "recycled_at")
    private LocalDateTime recycledAt;

    public enum Status {
        ACTIVE,
        RECYCLED
    }
}