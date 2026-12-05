package com.aigc.platform.account;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import lombok.*;

/**
 * 用户账户实体
 * 支持学生/管理员两种角色，含积分余额
 */
@Entity
@Table(name = "user_account")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class UserAccount {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true)
    private String username;

    @JsonIgnore
    @Column(name = "password_hash", nullable = false)
    private String passwordHash;

    @Column(name = "token_balance", nullable = false)
    @Builder.Default
    private Long tokenBalance = 0L;

    /** 是否需要在下次登录后修改密码（新账号 / 迁移账号为 true） */
    @Column(name = "password_reset_required")
    @Builder.Default
    private Boolean passwordResetRequired = false;

    /** 最近一次登录时间（ADM-03 账号活跃度展示） */
    @Column(name = "last_login_at")
    private java.time.LocalDateTime lastLoginAt;

    /** 是否已禁用（禁用后无法登录，且既有会话失效） */
    @Column(name = "disabled")
    @Builder.Default
    private Boolean disabled = false;

    /** 角色：STUDENT 学生 / TEACHER 教师 / ADMIN 平台管理员 */
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    @Builder.Default
    private Role role = Role.STUDENT;

    public boolean isDisabled() {
        return Boolean.TRUE.equals(this.disabled);
    }

    public enum Role {
        STUDENT,
        TEACHER,
        ADMIN
    }
}