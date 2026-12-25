package com.aigc.platform.agent;

import com.aigc.platform.shared.model.*;
import com.aigc.platform.shared.task.GenerationJob;
import com.aigc.platform.shared.task.JobHandler;
import com.aigc.platform.shared.task.JobType;
import com.aigc.platform.workshop.WorkspaceNodeService;
import com.aigc.platform.workshop.WorkspaceWorkflowService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Component;

import java.util.*;

/**
 * 统一工作台生视频任务执行器（结果直接回写 WorkspaceNode.takes 并通知 Agent）
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class WorkspaceGenerateVideoJobHandler implements JobHandler {

    private final AdapterRegistry adapterRegistry;
    private final ApiKeyResolver apiKeyResolver;
    private final WorkspaceNodeService workspaceNodeService;
    private final WorkspaceWorkflowService workspaceWorkflowService;
    private final ApplicationEventPublisher eventPublisher;
    private final ObjectMapper objectMapper;

    @Override
    public JobType getJobType() {
        return JobType.WORKSPACE_GENERATE_VIDEO;
    }

    @Override
    public long getTimeoutMs() {
        return 900_000L;
    }

    @Override
    public boolean isRetryable() {
        return false;
    }

    @Override
    public String execute(GenerationJob job) {
        Long projectId = null;
        Long nodeId = null;
        Long agentRunId = null;
        Long sessionId = null;
        String takeId = null;
        String wfNodeId = null;
        try {
            JsonNode input = objectMapper.readTree(job.getInput());
            projectId = input.path("projectId").asLong(0);
            nodeId = input.path("workspaceNodeId").asLong(0);
            wfNodeId = input.hasNonNull("wfNodeId") ? input.get("wfNodeId").asText(null) : null;
            agentRunId = input.hasNonNull("agentRunId") ? input.get("agentRunId").asLong() : null;
            sessionId = input.hasNonNull("sessionId") ? input.get("sessionId").asLong() : null;
            takeId = input.path("takeId").asText("take-" + job.getId());
            String prompt = input.path("prompt").asText("");
            String model = input.hasNonNull("model") && !input.get("model").asText().isBlank()
                    ? input.get("model").asText() : null;
            String mode = input.path("mode").asText("reference");
            String aspectRatio = input.path("aspectRatio").asText("16:9");
            String resolution = input.path("resolution").asText("768P");
            int rawDur = input.path("durationSec").asInt(5);
            int durationSec = rawDur == -1 ? -1 : Math.max(2, Math.min(45, rawDur));
            boolean audioOn = input.path("audioOn").asBoolean(true);

            List<AssetRef> references = new ArrayList<>();
            List<String> referenceLabels = new ArrayList<>();
            JsonNode refNodes = input.get("referenceFileRefs");
            JsonNode labelNodes = input.get("referenceLabels");
            if (refNodes != null && refNodes.isArray()) {
                for (int i = 0; i < refNodes.size(); i++) {
                    String f = refNodes.get(i).asText("");
                    if (f.isBlank()) continue;
                    references.add(AssetRef.builder()
                            .fileRef(f)
                            .contentType(guessContentType(f))
                            .build());
                    String label = (labelNodes != null && labelNodes.isArray() && i < labelNodes.size())
                            ? labelNodes.get(i).asText("") : "";
                    referenceLabels.add(label == null ? "" : label);
                }
            }

            Map<String, Object> params = new LinkedHashMap<>();
            if (model != null) params.put("model", model);
            params.put("mode", mode);
            params.put("aspectRatio", aspectRatio);
            params.put("resolution", resolution);
            params.put("duration", durationSec);
            params.put("audioOn", audioOn);
            params.put("referenceLabels", referenceLabels);

            ModelAdapter adapter = resolveVideoAdapter(model);
            ModelRequest req = ModelRequest.builder()
                    .modality(Modality.VIDEO)
                    .prompt(prompt)
                    .references(references)
                    .params(params)
                    .scene("WORKSPACE_GENERATE_VIDEO")
                    .jobId(job.getId())
                    .build();

            ModelResponse resp = adapter.invoke(req);
            String fileRef = resp.getContent();
            int cost = resp.getTokenCount();
            job.setTokenCost(cost);

            if (nodeId != null && nodeId > 0) {
                workspaceNodeService.completeTake(nodeId, takeId, "READY", fileRef, null, cost, List.of());
                eventPublisher.publishEvent(new WorkspaceJobCompletedEvent(
                        job.getId(), projectId, nodeId, agentRunId, sessionId, takeId, "VIDEO", true, fileRef, null));
            }
            if (wfNodeId != null && !wfNodeId.isBlank()) {
                workspaceWorkflowService.onCanvasJobFinished(projectId, wfNodeId, job.getId(), true, fileRef, cost, null);
            }

            Map<String, Object> result = new LinkedHashMap<>();
            result.put("workspaceNodeId", nodeId);
            if (wfNodeId != null) result.put("wfNodeId", wfNodeId);
            result.put("takeId", takeId);
            result.put("fileRef", fileRef);
            result.put("url", "/api/files/" + fileRef);
            return objectMapper.writeValueAsString(result);
        } catch (Exception e) {
            log.error("WorkspaceGenerateVideoJobHandler failed (job={}, node={}, wfNode={}): {}", job.getId(), nodeId, wfNodeId, e.getMessage());
            if (nodeId != null && nodeId > 0 && takeId != null) {
                try {
                    workspaceNodeService.completeTake(nodeId, takeId, "FAILED", null, e.getMessage(), 0, List.of());
                } catch (Exception ignored) {}
                eventPublisher.publishEvent(new WorkspaceJobCompletedEvent(
                        job.getId(), projectId, nodeId, agentRunId, sessionId, takeId, "VIDEO", false, null, e.getMessage()));
            }
            if (wfNodeId != null && !wfNodeId.isBlank()) {
                workspaceWorkflowService.onCanvasJobFinished(projectId, wfNodeId, job.getId(), false, null, 0, e.getMessage());
            }
            throw new RuntimeException(e.getMessage(), e);
        }
    }

    private ModelAdapter resolveVideoAdapter(String model) {
        if (model != null && !model.isBlank()) {
            var custom = apiKeyResolver.findUserCustomModel(model);
            if (custom.isPresent()) {
                String providerKey = switch (custom.get().getProtocol() == null ? "" : custom.get().getProtocol()) {
                    case "ark-tasks" -> "volcengine";
                    case "tokenhub-tasks" -> "tokenhub-custom";
                    case "openai-video-tasks" -> "openai-video-custom";
                    case "compshare-minimax" -> "compshare-minimax";
                    default -> null;
                };
                if (providerKey != null) {
                    return adapterRegistry.getAdapter(Modality.VIDEO, providerKey)
                            .orElseThrow(() -> new RuntimeException("自定义视频模型协议适配器未配置: " + custom.get().getProtocol()));
                }
            }
        }
        return adapterRegistry.getAdapterForModel(Modality.VIDEO, model);
    }

    private static String guessContentType(String fileRef) {
        String low = fileRef == null ? "" : fileRef.split("\\?")[0].toLowerCase(Locale.ROOT);
        if (low.endsWith(".png")) return "image/png";
        if (low.endsWith(".webp")) return "image/webp";
        if (low.endsWith(".mp4") || low.endsWith(".m4v")) return "video/mp4";
        if (low.endsWith(".webm")) return "video/webm";
        if (low.endsWith(".mov")) return "video/quicktime";
        if (low.endsWith(".mp3")) return "audio/mpeg";
        if (low.endsWith(".wav")) return "audio/wav";
        return "image/jpeg";
    }
}
