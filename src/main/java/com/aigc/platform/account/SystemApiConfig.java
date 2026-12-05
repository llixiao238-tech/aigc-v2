package com.aigc.platform.account;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * 平台默认 API 配置（管理员在「平台控制台 → 系统配置」维护）
 *
 * 按用途槽位存一条记录，槽位见 {@link SystemApiSlots}：
 * text / image / video / threed / zealman。
 *
 * 解析优先级：用户自定义模型 → 本表 → application.yml 静态配置。
 * Key 明文仅存在于内存，落库为 AES-GCM 密文 + 末 4 位掩码。
 */
@Entity
@Table(name = "system_api_config",
        uniqueConstraints = @UniqueConstraint(name = "uk_system_api_config_slot",
                columnNames = {"config_slot"}))
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class SystemApiConfig {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 用途槽位：text / image / video / threed / zealman */
    @Column(name = "config_slot", nullable = false, length = 32)
    private String slot;

    /** 适配器供应商标识（仅记录，管理员不可改，改动会打断路由） */
    @Column(name = "provider_key", nullable = false, length = 64)
    private String providerKey;

    /** 接口地址（Base URL） */
    @Column(name = "base_url", columnDefinition = "TEXT")
    private String baseUrl;

    /** 默认模型 ID（zealman 槽不使用） */
    @Column(name = "model_id", length = 128)
    private String modelId;

    /** AES-GCM 加密后的 Key 密文（Base64(iv||cipher)）；zealman 槽为空 */
    @Column(name = "key_ciphertext", columnDefinition = "TEXT")
    private String keyCiphertext;

    /** 末 4 位，用于前端掩码展示 */
    @Column(name = "key_last4", length = 8)
    private String keyLast4;

    /** 最后修改人用户名 */
    @Column(name = "updated_by", length = 64)
    private String updatedBy;

    @Column(name = "updated_at")
    private LocalDateTime updatedAt;

    /** 上次连通性测试结果（PASS / FAIL），用于页面展示健康状态 */
    @Column(name = "last_test_ok")
    private Boolean lastTestOk;

    @Column(name = "last_test_at")
    private LocalDateTime lastTestAt;

    @Column(name = "last_test_message", columnDefinition = "TEXT")
    private String lastTestMessage;
}
