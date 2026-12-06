package com.aigc.platform.agent;

import com.aigc.platform.shared.model.*;
import com.aigc.platform.shared.task.GenerationJob;
import com.aigc.platform.shared.task.JobHandler;
import com.aigc.platform.shared.task.JobType;
import com.aigc.platform.workshop.WorkspaceNodeService;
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
    private final WorkspaceNodeService workspaceNodeService;
    private final ApplicationEventPublisher eventPublisher;
    private final ObjectMapper objectMapper;

    @Override
    public JobType getJobType() {
        return JobType.WORKSPACE_GENERATE_VIDEO;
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
        try {
            JsonNode input = objectMapper.readTree(job.getInput());
            projectId = input.path("projectId").asLong(0);
            nodeId = input.path("workspaceNodeId").asLong(0);
            agentRunId = input.hasNonNull("agentRunId") ? input.get("agentRunId").asLong() : null;
            sessionId = input.hasNonNull("sessionId") ? input.get("sessionId").asLong() : null;
            takeId = input.path("takeId").asText("take-" + job.getId());
            String prompt = input.path("prompt").asText("");
            String model = input.hasNonNull("model") && !input.get("model").asText().isBlank()
                    ? input.get("model").asText() : null;
            String mode = input.path("mode").asText("reference");
            String aspectRatio = input.path("aspectRatio").asText("16:9");
            String resolution = input.path("resolution").asText("768P");
            int durationSec = Math.max(4, Math.min(15, input.path("durationSec").asInt(5)));

            List<AssetRef> references = new ArrayList<>();
            if (input.has("referenceFileRefs") && input.get("referenceFileRefs").isArray()) {
                for (JsonNode ref : input.get("referenceFileRefs")) {
                    String f = ref.asText("");
                    if (!f.isBlank()) {
                        references.add(AssetRef.builder()
                                .fileRef(f)
                                .contentType(guessContentType(f))
                                .build());
                    }
                }
            }

            Map<String, Object> params = new LinkedHashMap<>();
            if (model != null) params.put("model", model);
            params.put("mode", mode);
            params.put("aspectRatio", aspectRatio);
            params.put("resolution", resolution);
            params.put("duration", durationSec);

            ModelAdapter adapter = adapterRegistry.getAdapterForModel(Modality.VIDEO, model);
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

            workspaceNodeService.completeTake(nodeId, takeId, "READY", fileRef, null, cost, List.of());
            eventPublisher.publishEvent(new WorkspaceJobCompletedEvent(
                    job.getId(), projectId, nodeId, agentRunId, sessionId, takeId, "VIDEO", true, fileRef, null));

            return objectMapper.writeValueAsString(Map.of(
                    "workspaceNodeId", nodeId,
                    "takeId", takeId,
                    "fileRef", fileRef
            ));
        } catch (Exception e) {
            log.error("WorkspaceGenerateVideoJobHandler failed (job={}, node={}): {}", job.getId(), nodeId, e.getMessage());
            if (nodeId != null && nodeId > 0 && takeId != null) {
                try {
                    workspaceNodeService.completeTake(nodeId, takeId, "FAILED", null, e.getMessage(), 0, List.of());
                } catch (Exception ignored) {}
            }
            eventPublisher.publishEvent(new WorkspaceJobCompletedEvent(
                    job.getId(), projectId, nodeId, agentRunId, sessionId, takeId, "VIDEO", false, null, e.getMessage()));
            throw new RuntimeException(e.getMessage(), e);
        }
    }

    private static String guessContentType(String fileRef) {
        String low = fileRef.toLowerCase(Locale.ROOT);
        if (low.endsWith(".png")) return "image/png";
        if (low.endsWith(".webp")) return "image/webp";
        return "image/jpeg";
    }
}
