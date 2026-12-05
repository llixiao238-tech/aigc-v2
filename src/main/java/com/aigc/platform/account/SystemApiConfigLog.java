package com.aigc.platform.account;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * 系统 API 配置变更记录
 *
 * 每次管理员保存配置写一条，用于追溯「谁在什么时候改了什么」。
 * 敏感字段（API Key）只记录末 4 位的变化，不记录明文或密文。
 */
@Entity
@Table(name = "system_api_config_log")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class SystemApiConfigLog {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 槽位：text / image / video / threed / zealman */
    @Column(name = "config_slot", nullable = false, length = 32)
    private String slot;

    /** 操作人用户名 */
    @Column(name = "operator", nullable = false, length = 64)
    private String operator;

    /** 字段名（中文，直接用于页面展示），如「API Key」「接口地址」「默认模型」 */
    @Column(name = "field_label", nullable = false, length = 64)
    private String fieldLabel;

    /** 变更前展示值（Key 为「尾号 xxxx」，非明文） */
    @Column(name = "old_value", columnDefinition = "TEXT")
    private String oldValue;

    /** 变更后展示值（Key 为「尾号 xxxx」，非明文） */
    @Column(name = "new_value", columnDefinition = "TEXT")
    private String newValue;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;
}
