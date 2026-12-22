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

import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.*;

/**
 * 统一工作台生图任务执行器（结果直接回写 WorkspaceNode.takes 并通知 Agent）
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class WorkspaceGenerateImageJobHandler implements JobHandler {

    private final AdapterRegistry adapterRegistry;
    private final ApiKeyResolver apiKeyResolver;
    private final WorkspaceNodeService workspaceNodeService;
    private final WorkspaceWorkflowService workspaceWorkflowService;
    private final ApplicationEventPublisher eventPublisher;
    private final ObjectMapper objectMapper;

    @Override
    public JobType getJobType() {
        return JobType.WORKSPACE_GENERATE_IMAGE;
    }

    @Override
    public long getTimeoutMs() {
        return 240_000L;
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
            String aspectRatio = input.path("aspectRatio").asText("16:9");
            String resolution = input.path("resolution").asText("2K");
            int count = Math.max(1, Math.min(4, input.path("count").asInt(1)));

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
            params.put("aspectRatio", aspectRatio);
            params.put("resolution", resolution);
            params.put("referenceLabels", referenceLabels);

            ModelAdapter adapter = resolveImageAdapter(model);
            List<String> generatedRefs = new ArrayList<>();
            int totalCost = 0;

            for (int i = 0; i < count; i++) {
                ModelRequest req = ModelRequest.builder()
                        .modality(Modality.IMAGE)
                        .prompt(prompt)
                        .references(references)
                        .params(params)
                        .scene("WORKSPACE_GENERATE_IMAGE")
                        .jobId(job.getId())
                        .build();
                ModelResponse resp = adapter.invoke(req);
                String fileRef = resp.getContent();
                generatedRefs.add(fileRef);
                totalCost += resp.getTokenCount();
            }

            String primaryRef = generatedRefs.get(0);
            List<Map<String, Object>> extraTakes = new ArrayList<>();
            for (int i = 1; i < generatedRefs.size(); i++) {
                Map<String, Object> extra = new LinkedHashMap<>();
                extra.put("id", takeId + "-" + (i + 1));
                extra.put("kind", "IMAGE");
                extra.put("fileRef", generatedRefs.get(i));
                extra.put("url", "/api/files/" + generatedRefs.get(i));
                extra.put("name", "AI 生图 #" + (i + 1));
                extra.put("status", "READY");
                extra.put("jobId", job.getId());
                extra.put("prompt", prompt);
                extra.put("model", model != null ? model : "default");
                extra.put("aspectRatio", aspectRatio);
                extra.put("resolution", resolution);
                extra.put("createdAt", LocalDateTime.now().format(DateTimeFormatter.ISO_LOCAL_DATE_TIME));
                extraTakes.add(extra);
            }

            job.setTokenCost(totalCost);
            if (nodeId != null && nodeId > 0) {
                workspaceNodeService.completeTake(nodeId, takeId, "READY", primaryRef, null, totalCost, extraTakes);
                eventPublisher.publishEvent(new WorkspaceJobCompletedEvent(
                        job.getId(), projectId, nodeId, agentRunId, sessionId, takeId, "IMAGE", true, primaryRef, null));
            }
            if (wfNodeId != null && !wfNodeId.isBlank()) {
                workspaceWorkflowService.onCanvasJobFinished(projectId, wfNodeId, job.getId(), true, primaryRef, totalCost, null);
            }

            Map<String, Object> result = new LinkedHashMap<>();
            result.put("workspaceNodeId", nodeId);
            if (wfNodeId != null) result.put("wfNodeId", wfNodeId);
            result.put("takeId", takeId);
            result.put("fileRef", primaryRef);
            result.put("url", "/api/files/" + primaryRef);
            result.put("fileRefs", generatedRefs);
            return objectMapper.writeValueAsString(result);
        } catch (Exception e) {
            log.error("WorkspaceGenerateImageJobHandler failed (job={}, node={}, wfNode={}): {}", job.getId(), nodeId, wfNodeId, e.getMessage());
            if (nodeId != null && nodeId > 0 && takeId != null) {
                try {
                    workspaceNodeService.completeTake(nodeId, takeId, "FAILED", null, e.getMessage(), 0, List.of());
                } catch (Exception ignored) {}
                eventPublisher.publishEvent(new WorkspaceJobCompletedEvent(
                        job.getId(), projectId, nodeId, agentRunId, sessionId, takeId, "IMAGE", false, null, e.getMessage()));
            }
            if (wfNodeId != null && !wfNodeId.isBlank()) {
                workspaceWorkflowService.onCanvasJobFinished(projectId, wfNodeId, job.getId(), false, null, 0, e.getMessage());
            }
            throw new RuntimeException(e.getMessage(), e);
        }
    }

    private ModelAdapter resolveImageAdapter(String model) {
        if (model != null && !model.isBlank()) {
            var custom = apiKeyResolver.findUserCustomModel(model);
            if (custom.isPresent() && "openai-images".equals(custom.get().getProtocol())) {
                return adapterRegistry.getAdapter(Modality.IMAGE, "volcengine")
                        .orElseGet(() -> adapterRegistry.getAdapter(Modality.IMAGE));
            }
        }
        return adapterRegistry.getAdapterForModel(Modality.IMAGE, model);
    }

    private static String guessContentType(String fileRef) {
        String low = fileRef.toLowerCase(Locale.ROOT);
        if (low.endsWith(".png")) return "image/png";
        if (low.endsWith(".webp")) return "image/webp";
        return "image/jpeg";
    }
}
