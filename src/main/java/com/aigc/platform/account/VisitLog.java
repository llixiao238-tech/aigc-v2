package com.aigc.platform.account;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * 访客访问记录（落地页与平台全路由统一记录 PV / UV、设备、来源与登录身份）
 */
@Entity
@Table(
        name = "visit_log",
        indexes = {
                @Index(name = "idx_visit_created_at", columnList = "created_at"),
                @Index(name = "idx_visit_visitor_id", columnList = "visitor_id"),
                @Index(name = "idx_visit_page", columnList = "page")
        }
)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class VisitLog {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "visitor_id", nullable = false, length = 64)
    private String visitorId;

    @Column(name = "session_id", length = 64)
    private String sessionId;

    @Column(nullable = false, length = 255)
    private String page;

    @Column(name = "page_title", length = 120)
    private String pageTitle;

    @Column(length = 500)
    private String referrer;

    @Column(name = "client_ip", length = 64)
    private String clientIp;

    @Column(name = "device_type", length = 16)
    private String deviceType;

    @Column(length = 40)
    private String os;

    @Column(length = 40)
    private String browser;

    @Column(length = 32)
    private String screen;

    @Column(name = "user_agent", length = 300)
    private String userAgent;

    @Column(name = "user_id")
    private Long userId;

    @Column(length = 64)
    private String username;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;
}
