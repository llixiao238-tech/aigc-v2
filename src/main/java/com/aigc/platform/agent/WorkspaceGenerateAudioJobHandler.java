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
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 统一画布音频合成执行器（audio.tts）：
 * 复用平台已接通的 Modality.AUDIO 适配器（Seed Audio 1.5），生成单条对白干音/旁白并回推画布 SSE。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class WorkspaceGenerateAudioJobHandler implements JobHandler {

    private static final String DEFAULT_AUDIO_MODEL = "doubao-seed-audio-1-5-261128";

    private static final Pattern LEADING_PAREN_STAGE = Pattern.compile(
            "^[（(][^（）()]{1,80}[）)]\\s*[:：]?\\s*"
    );
    private static final Pattern TRAILING_PAREN_STAGE = Pattern.compile(
            "\\s*[（(][^（）()]{1,80}[）)]$"
    );
    private static final Pattern LEADING_PREFIX_COLON = Pattern.compile(
            "^([^：:\\r\\n]{1,40})[：:]\\s*(.+)$", Pattern.DOTALL
    );
    private static final Pattern VOCAL_CUE_PATTERN = Pattern.compile(
            "男声|女声|语速|声线|音色|旁白|独白|低沉|轻缓|缓慢|沙哑|克制|温柔|沧桑|情绪|第一句|台词|配音|口播|画外音|语气|声调|(?i)\\b(?:voice|male|female|narrator|narration|monologue|tone|pace|calm|soft|deep|slow|whisper|dialogue|line)\\b"
    );

    /**
     * 清洗配音台词，剥离首尾括号舞台提示（如（低沉男声）（共28字，约10秒）(calm voice)）、
     * 含人声/情绪指令的冒号前缀（如“低沉男声独白：”）及最外层成对引号；
     * 若清洗结果为空则回退原文，绝不误删真实台词。
     */
    public static String sanitizeSpokenPrompt(String raw) {
        if (raw == null) return "";
        String original = raw.trim();
        if (original.isEmpty()) return "";

        String cur = original;
        for (int iter = 0; iter < 6; iter++) {
            String before = cur;

            // 1. 剥离首尾成对括号舞台提示/字数时长标注
            cur = LEADING_PAREN_STAGE.matcher(cur).replaceFirst("").trim();
            cur = TRAILING_PAREN_STAGE.matcher(cur).replaceFirst("").trim();

            // 2. 剥离含声线/情绪/旁白指令的冒号前缀（普通台词冒号不受影响）
            Matcher prefixMatcher = LEADING_PREFIX_COLON.matcher(cur);
            if (prefixMatcher.matches()) {
                String prefix = prefixMatcher.group(1).trim();
                String rest = prefixMatcher.group(2).trim();
                if (!rest.isEmpty() && VOCAL_CUE_PATTERN.matcher(prefix).find()) {
                    cur = rest;
                }
            }

            // 3. 剥离包裹整句的最外层成对引号（不误拆句中多段引号）
            cur = stripOuterMatchingQuotes(cur).trim();

            if (cur.equals(before)) {
                break;
            }
        }
        return cur.isBlank() ? original : cur;
    }

    private static String stripOuterMatchingQuotes(String s) {
        if (s == null || s.length() < 2) return s == null ? "" : s;
        char[][] pairs = {
                {'“', '”'},
                {'「', '」'},
                {'『', '』'},
                {'"', '"'},
                {'\'', '\''}
        };
        for (char[] pair : pairs) {
            char open = pair[0];
            char close = pair[1];
            if (s.charAt(0) == open && s.charAt(s.length() - 1) == close) {
                String inner = s.substring(1, s.length() - 1);
                if (inner.indexOf(close) < 0) {
                    return inner;
                }
            }
        }
        return s;
    }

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
            String rawPrompt = input.path("prompt").asText("").trim();
            if (rawPrompt.isBlank()) {
                throw new IllegalArgumentException("配音台词不能为空");
            }
            String prompt = sanitizeSpokenPrompt(rawPrompt);
            if (!prompt.equals(rawPrompt)) {
                log.debug("Sanitized TTS spoken prompt (job={}): [{}] -> [{}]", job.getId(), rawPrompt, prompt);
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
