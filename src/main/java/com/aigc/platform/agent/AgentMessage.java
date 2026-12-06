package com.aigc.platform.agent;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * Agent 持久化对话消息（完整记录用户消息、AI 回复、DeepSeek 思考链、工具调用与交互卡片）
 */
@Entity
@Table(name = "agent_message", indexes = {
        @Index(name = "idx_agent_msg_session", columnList = "session_id, id"),
        @Index(name = "idx_agent_msg_run", columnList = "run_id, id")
})
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class AgentMessage {

    public enum Role {
        USER,
        ASSISTANT,
        TOOL,
        SYSTEM_EVENT
    }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "session_id", nullable = false)
    private Long sessionId;

    @Column(name = "run_id")
    private Long runId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 24)
    private Role role;

    @Column(name = "content_text", columnDefinition = "TEXT")
    private String contentText;

    /** DeepSeek 推理链原文（同轮 tool_calls 回传 + 前端折叠展示） */
    @Column(name = "reasoning_content", columnDefinition = "TEXT")
    private String reasoningContent;

    /** OpenAI 协议 tool_calls JSON 数组 */
    @Column(name = "tool_calls_json", columnDefinition = "TEXT")
    private String toolCallsJson;

    @Column(name = "tool_call_id", length = 128)
    private String toolCallId;

    @Column(name = "tool_name", length = 64)
    private String toolName;

    /** 用户 @引用的工作台节点快照 JSON */
    @Column(name = "refs_json", columnDefinition = "TEXT")
    private String refsJson;

    /** 前端持久化交互卡片 JSON（ask_user / approval / job_batch / review_ready） */
    @Column(name = "ui_card_json", columnDefinition = "TEXT")
    private String uiCardJson;

    @Column(name = "created_at", nullable = false, updatable = false)
    @Builder.Default
    private LocalDateTime createdAt = LocalDateTime.now();
}
