package com.aigc.platform.agent;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * 一次可挂起 / 可恢复的 Agent 编排执行实例
 */
@Entity
@Table(name = "agent_run", indexes = {
        @Index(name = "idx_agent_run_session", columnList = "session_id, created_at"),
        @Index(name = "idx_agent_run_status", columnList = "status")
})
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class AgentRun {

    public enum Status {
        RUNNING,
        WAITING_USER_INPUT,
        WAITING_APPROVAL,
        WAITING_JOBS,
        AWAITING_REVIEW,
        COMPLETED,
        FAILED,
        CANCELLED
    }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "session_id", nullable = false)
    private Long sessionId;

    @Column(name = "project_id", nullable = false)
    private Long projectId;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 32)
    @Builder.Default
    private Status status = Status.RUNNING;

    @Column(name = "step_count", nullable = false)
    @Builder.Default
    private Integer stepCount = 0;

    /** 当前任务阶段进度清单 JSON: [{"id":"1","title":"...","status":"done"}] */
    @Column(name = "plan_json", columnDefinition = "TEXT")
    private String planJson;

    /** 本次 Run 已动态加载的技能记录 JSON */
    @Column(name = "loaded_skills_json", columnDefinition = "TEXT")
    private String loadedSkillsJson;

    /** 挂起态上下文 JSON（待回答问题卡 / 待审批生成任务 / 等待中的 jobIds 与 toolCallId） */
    @Column(name = "pending_action_json", columnDefinition = "TEXT")
    private String pendingActionJson;

    @Column(name = "cancel_requested", nullable = false)
    @Builder.Default
    private Boolean cancelRequested = false;

    @Column(columnDefinition = "TEXT")
    private String error;

    @Column(name = "created_at", nullable = false, updatable = false)
    @Builder.Default
    private LocalDateTime createdAt = LocalDateTime.now();

    @Column(name = "updated_at", nullable = false)
    @Builder.Default
    private LocalDateTime updatedAt = LocalDateTime.now();

    public void touch() {
        this.updatedAt = LocalDateTime.now();
    }

    public boolean isTerminal() {
        return status == Status.COMPLETED || status == Status.FAILED || status == Status.CANCELLED;
    }
}
