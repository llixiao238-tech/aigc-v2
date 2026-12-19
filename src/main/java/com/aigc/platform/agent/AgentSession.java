package com.aigc.platform.agent;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * 工作台 Agent 持久化会话（单项目支持多会话并行）
 */
@Entity
@Table(name = "agent_session", indexes = {
        @Index(name = "idx_agent_session_project", columnList = "project_id, updated_at")
})
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class AgentSession {

    public enum PermissionMode {
        AUTO,
        ASK_HIGH_COST,
        ASK_BEFORE_GEN,
        CUSTOM
    }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "project_id", nullable = false)
    private Long projectId;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Column(nullable = false, length = 160)
    @Builder.Default
    private String title = "导演协作";

    /** 会话类型：GENERAL=普通全局会话，PREVIEW=系统默认资源预览与精修会话 */
    @Column(name = "session_kind", length = 24)
    @Builder.Default
    private String sessionKind = "GENERAL";

    /** 当前临时预览框聚焦的节点 ID（仅作临时预览指针，不产生消息记录；切换资源直接覆盖） */
    @Column(name = "preview_node_id")
    private Long previewNodeId;

    @Enumerated(EnumType.STRING)
    @Column(name = "permission_mode", nullable = false, length = 32)
    @Builder.Default
    private PermissionMode permissionMode = PermissionMode.ASK_BEFORE_GEN;

    /** 自定义权限开关 JSON: {"allowStructure":true,"allowDoc":true,"allowImage":false,"allowVideo":false} */
    @Column(name = "custom_perms_json", columnDefinition = "TEXT")
    private String customPermsJson;

    /** 异步生图/生视频任务全部完成后是否自动唤醒 Agent 进入下一阶段（默认 false：人工验收后再继续） */
    @Column(name = "auto_advance", nullable = false)
    @Builder.Default
    private Boolean autoAdvance = false;

    /** 用户通过 / 显式挂载的技能 externalId JSON 数组 */
    @Column(name = "pinned_skills_json", columnDefinition = "TEXT")
    private String pinnedSkillsJson;

    /**
     * 会话设置里勾选的可用模型 ID JSON 数组
     *
     * 空值/NULL 表示不限制（沿用平台全部可用模型）；一旦非空，Agent 的模型清单、
     * 工具调用指引与生成的文档都只能引用这些模型。
     */
    @Column(name = "allowed_models_json", columnDefinition = "TEXT")
    private String allowedModelsJson;

    /** 长对话滚动摘要（预留压缩用） */
    @Column(name = "summary_md", columnDefinition = "TEXT")
    private String summaryMd;

    @Column(name = "created_at", nullable = false, updatable = false)
    @Builder.Default
    private LocalDateTime createdAt = LocalDateTime.now();

    @Column(name = "updated_at", nullable = false)
    @Builder.Default
    private LocalDateTime updatedAt = LocalDateTime.now();

    public void touch() {
        this.updatedAt = LocalDateTime.now();
    }
}
