package com.aigc.platform.shared.idempotency;

import jakarta.persistence.*;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;

/**
 * 幂等记录：同一个调用方（按凭据哈希区分）用同一个 Idempotency-Key 重复提交时，
 * 直接回放首次响应，避免「超时重试 → 重复建项目 / 重复生成 / 重复扣费」。
 *
 * 由 ddl-auto=update 自动建表，无需手写迁移。
 */
@Entity
@Table(name = "idempotency_record",
        uniqueConstraints = @UniqueConstraint(name = "uk_idem_scope_key",
                columnNames = {"scope_hash", "idem_key"}),
        indexes = @Index(name = "idx_idem_expires", columnList = "expires_at"))
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class IdempotencyRecord {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 凭据哈希（Authorization 头的 SHA-256），保证不同用户的同名 key 互不干扰 */
    @Column(name = "scope_hash", nullable = false, length = 64)
    private String scopeHash;

    @Column(name = "idem_key", nullable = false, length = 200)
    private String idemKey;

    @Column(nullable = false, length = 10)
    private String method;

    @Column(nullable = false, length = 500)
    private String path;

    @Column(name = "status_code", nullable = false)
    private int statusCode;

    @Column(name = "content_type", length = 200)
    private String contentType;

    /** 首次响应体原文（超过上限的响应不缓存，仅记录状态码） */
    @Lob
    @Column(name = "response_body", columnDefinition = "TEXT")
    private String responseBody;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;

    @Column(name = "expires_at", nullable = false)
    private LocalDateTime expiresAt;
}
