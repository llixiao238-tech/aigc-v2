package com.aigc.platform.agent;

/**
 * 工作台异步媒体生成任务完成事件（解耦 JobHandler 与 AgentOrchestrator）
 */
public record WorkspaceJobCompletedEvent(
        Long jobId,
        Long projectId,
        Long workspaceNodeId,
        Long agentRunId,
        Long sessionId,
        String takeId,
        String mediaKind,
        boolean succeeded,
        String fileRef,
        String error
) {}
