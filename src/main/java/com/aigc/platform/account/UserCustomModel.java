package com.aigc.platform.account;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * 用户自定义模型（模型级路由）
 *
 * 用户不再从平台预置目录中勾选，而是自行添加任意模型：选择类型与协议、
 * 填写请求地址（Base URL 或完整 URL）、模型 ID 与 API Key。
 * 调用时命中该模型的请求走用户自己的端点与 Key（不消耗平台积分）。
 * Key 明文仅存在于内存，落库为 AES-GCM 密文 + 末 4 位掩码。
 */
@Entity
@Table(name = "user_custom_model",
        uniqueConstraints = @UniqueConstraint(name = "uk_user_custom_model_user_model",
                columnNames = {"user_id", "model_id"}))
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class UserCustomModel {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 所属用户 */
    @Column(name = "user_id", nullable = false)
    private Long userId;

    /** 模型 ID（调用时传给供应商的 model 值，用户内唯一） */
    @Column(name = "model_id", nullable = false, length = 128)
    private String modelId;

    /** 展示名称（可为空，缺省显示模型 ID） */
    @Column(name = "display_name", length = 64)
    private String displayName;

    /** 模态：IMAGE / VIDEO / THREED（文本 AI 功能继续使用平台默认文本模型） */
    @Column(name = "modality", nullable = false, length = 16)
    private String modality;

    /** 协议：见 CustomProtocol（openai-images / ark-tasks / tokenhub-tasks / openai-video-tasks / hunyuan-tasks） */
    @Column(name = "protocol", nullable = false, length = 32)
    private String protocol;

    /** 请求地址：fullUrl=false 时为 Base URL（按协议拼接路径）；true 时为完整端点地址 */
    @Column(name = "base_url", nullable = false, columnDefinition = "TEXT")
    private String baseUrl;

    /** 是否完整 URL 模式 */
    @Column(name = "full_url", nullable = false)
    @Builder.Default
    private Boolean fullUrl = false;

    /** 展示标注（可选，模型选择器中的副标题，如能力说明） */
    @Column(name = "spec", length = 64)
    private String spec;

    /** AES-GCM 加密后的 Key 密文（Base64(iv||cipher)） */
    @Column(name = "key_ciphertext", nullable = false, columnDefinition = "TEXT")
    private String keyCiphertext;

    /** 末 4 位，用于前端掩码展示 */
    @Column(name = "key_last4", nullable = false, length = 8)
    private String keyLast4;

    @Column(name = "created_at", nullable = false, updatable = false)
    @Builder.Default
    private LocalDateTime createdAt = LocalDateTime.now();

    @Column(name = "updated_at", nullable = false)
    @Builder.Default
    private LocalDateTime updatedAt = LocalDateTime.now();
}