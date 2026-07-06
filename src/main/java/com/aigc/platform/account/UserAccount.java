package com.aigc.platform.account;

import jakarta.persistence.*;
import lombok.*;

/**
 * 用户账户实体
 * 原型阶段单用户，含 Token 余额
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

    @Column(name = "password_hash", nullable = false)
    private String passwordHash;

    @Column(name = "token_balance", nullable = false)
    @Builder.Default
    private Long tokenBalance = 0L;
}
