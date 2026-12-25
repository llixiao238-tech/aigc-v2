package com.aigc.platform.agent;

import com.aigc.platform.shared.model.*;
import com.aigc.platform.shared.task.GenerationJob;
import com.aigc.platform.shared.task.JobHandler;
import com.aigc.platform.shared.task.JobType;
import com.aigc.platform.workshop.WorkspaceWorkflowService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.util.*;

/**
 * 统一画布音频合成执行器（audio.tts）：
 * 复用平台已接通的 Modality.AUDIO 适配器（Seed Audio 1.5），生成单条对白干音/旁白并回推画布 SSE。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class WorkspaceGenerateAudioJobHandler implements JobHandler {

    private static final String DEFAULT_AUDIO_MODEL = "doubao-seed-audio-1-5-261128";

    private final AdapterRegistry adapterRegistry;
    private final WorkspaceWorkflowService workspaceWorkflowService;
    private final ObjectMapper objectMapper;

    @Override
    public JobType getJobType() {
        return JobType.WORKSPACE_GENERATE_AUDIO;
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
        String wfNodeId = null;
        try {
            JsonNode input = objectMapper.readTree(job.getInput());
            projectId = input.path("projectId").asLong(0);
            wfNodeId = input.hasNonNull("wfNodeId") ? input.get("wfNodeId").asText(null) : null;
            String prompt = input.path("prompt").asText("").trim();
            if (prompt.isBlank()) {
                throw new IllegalArgumentException("配音台词不能为空");
            }
            String model = input.hasNonNull("model") && !input.get("model").asText().isBlank()
                    ? input.get("model").asText().trim()
                    : DEFAULT_AUDIO_MODEL;

            List<AssetRef> references = new ArrayList<>();
            JsonNode refNodes = input.get("referenceFileRefs");
            if (refNodes != null && refNodes.isArray()) {
                for (JsonNode rn : refNodes) {
                    String f = rn.asText("");
                    if (!f.isBlank()) {
                        references.add(AssetRef.builder()
                                .fileRef(f)
                                .contentType(f.toLowerCase(Locale.ROOT).endsWith(".wav") ? "audio/wav" : "audio/mpeg")
                                .build());
                    }
                }
            }

            Map<String, Object> params = new LinkedHashMap<>();
            params.put("model", model);
            if (projectId != null && projectId > 0) {
                params.put("projectId", projectId);
            }

            ModelAdapter adapter = adapterRegistry.getAdapterForModel(Modality.AUDIO, model);
            ModelRequest req = ModelRequest.builder()
                    .modality(Modality.AUDIO)
                    .prompt(prompt)
                    .references(references)
                    .params(params)
                    .scene("WORKSPACE_GENERATE_AUDIO")
                    .jobId(job.getId())
                    .build();

            ModelResponse resp = adapter.invoke(req);
            String fileRef = resp.getContent();
            int cost = Math.max(0, resp.getTokenCount());
            job.setTokenCost(cost);

            if (wfNodeId != null && !wfNodeId.isBlank() && projectId != null && projectId > 0) {
                workspaceWorkflowService.onCanvasJobFinished(projectId, wfNodeId, job.getId(), true, fileRef, cost, null);
            }

            Map<String, Object> result = new LinkedHashMap<>();
            if (wfNodeId != null) result.put("wfNodeId", wfNodeId);
            result.put("fileRef", fileRef);
            result.put("url", "/api/files/" + fileRef);
            result.put("model", model);
            return objectMapper.writeValueAsString(result);
        } catch (Exception e) {
            log.error("WorkspaceGenerateAudioJobHandler failed (job={}, wfNode={}): {}", job.getId(), wfNodeId, e.getMessage());
            if (wfNodeId != null && !wfNodeId.isBlank() && projectId != null && projectId > 0) {
                workspaceWorkflowService.onCanvasJobFinished(projectId, wfNodeId, job.getId(), false, null, 0, e.getMessage());
            }
            throw new RuntimeException(e.getMessage(), e);
        }
    }
}
