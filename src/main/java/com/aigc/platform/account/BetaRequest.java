package com.aigc.platform.account;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * 内测账号申请记录（关闭自助注册后承接访客联系方式并触发通知）
 */
@Entity
@Table(name = "beta_request")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class BetaRequest {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 160)
    private String contact;

    @Column(name = "client_ip", length = 64)
    private String clientIp;

    @Column(name = "user_agent", length = 255)
    private String userAgent;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 24)
    @Builder.Default
    private Status status = Status.PENDING;

    @Column(length = 500)
    private String note;

    @Column(nullable = false)
    @Builder.Default
    private Boolean notified = false;

    @Column(name = "notify_channel", length = 64)
    private String notifyChannel;

    @Column(name = "notify_error", length = 300)
    private String notifyError;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;

    public enum Status {
        PENDING,
        CONTACTED,
        DONE
    }
}
