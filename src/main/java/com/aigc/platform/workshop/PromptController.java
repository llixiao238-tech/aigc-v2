package com.aigc.platform.workshop;

import com.aigc.platform.shared.common.BusinessException;
import com.aigc.platform.shared.model.AdapterRegistry;
import com.aigc.platform.shared.model.Modality;
import com.aigc.platform.shared.model.ModelAdapter;
import com.aigc.platform.shared.model.ModelRequest;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 提示词工具控制器
 * 1. AI 提示词自动优化（按 H3 Prompt Writing 规范重写，单轮）
 * 2. Agent 智能优化多轮问答（LLM 判断：提出澄清问题 或 给出优化版提示词）
 */
@Slf4j
@RestController
@RequiredArgsConstructor
public class PromptController {

    private final AdapterRegistry adapterRegistry;
    private final ObjectMapper objectMapper;

    /**
     * 提示词优化（同步调用文本模型，按 H3 规范重写）
     *
     * @param body { prompt, mode, duration, aspectRatio, resolution, skills }
     * @return { optimized }
     */
    @PostMapping("/api/workshop/optimize-prompt")
    public Map<String, String> optimizePrompt(@RequestBody Map<String, Object> body) {
        String prompt = body.get("prompt") != null ? body.get("prompt").toString() : "";
        if (prompt.isBlank()) {
            throw new BusinessException("EMPTY", "提示词为空");
        }

        // 组装生成上下文，帮助模型按 H3 规范对齐模式与时点标注
        StringBuilder userInput = new StringBuilder();
        userInput.append("生成参数：\n");
        userInput.append("- 模式：").append(mapMode(body.get("mode"))).append("\n");
        userInput.append("- 时长：").append(body.getOrDefault("duration", "")).append(" 秒\n");
        userInput.append("- 画幅：").append(body.getOrDefault("aspectRatio", "")).append("\n");
        userInput.append("- 分辨率：").append(body.getOrDefault("resolution", "")).append("\n\n");
        appendSkills(userInput, body.get("skills"));
        userInput.append("原始提示词：\n").append(prompt);

        ModelAdapter adapter = adapterRegistry.getAdapter(Modality.TEXT);
        ModelRequest request = ModelRequest.builder()
                .modality(Modality.TEXT)
                .prompt(userInput.toString())
                .scene("OPTIMIZE_H3_PROMPT")
                .build();

        log.info("OptimizePrompt: calling LLM (promptLen={})", prompt.length());
        var response = adapter.invoke(request);
        String optimized = response.getContent() != null ? response.getContent().trim() : "";
        log.info("OptimizePrompt: LLM returned (len={})", optimized.length());

        return Map.of("optimized", optimized);
    }

    /**
     * Agent 智能优化多轮问答（无状态：前端每次携带完整问答历史）
     *
     * @param body { prompt, mediaType(image|video|threed), mode, duration, aspectRatio,
     *              resolution, history: [{question, answer}], feedback, skills,
     *              agentKind: "pose" = 3D 导演台姿态生成（其余/缺省 = 分镜提示词优化） }
     * @return { type: "questions", questions: [{question, options: [..]}] }
     *         或 { type: "optimized", prompt }
     *         或（agentKind=pose）{ type: "pose", name, description, params: {14 关节} }
     */
    @PostMapping("/api/workshop/agent-chat")
    public Map<String, Object> agentChat(@RequestBody Map<String, Object> body) {
        String prompt = body.get("prompt") != null ? body.get("prompt").toString() : "";
        if (prompt.isBlank()) {
            throw new BusinessException("EMPTY", "提示词为空");
        }
        boolean poseAgent = "pose".equals(body.get("agentKind"));

        // 组装上下文：生成类型 + 参数 + 技能约束 + 原始提示词 + 问答历史 + 修改意见
        StringBuilder userInput = new StringBuilder();
        if (poseAgent) {
            userInput.append("任务：为 3D 导演台的角色生成静态姿态参数（14 关节）\n\n");
            userInput.append("姿态描述：\n").append(prompt).append("\n");
        } else {
            userInput.append("生成类型：").append(mapMediaType(body.get("mediaType"))).append("\n");
            userInput.append("生成模式：").append(mapMode(body.get("mode"))).append("\n");
            if (body.get("duration") != null && !body.get("duration").toString().isBlank()) {
                userInput.append("时长：").append(body.get("duration")).append(" 秒\n");
            }
            userInput.append("画幅：").append(body.getOrDefault("aspectRatio", "")).append("\n");
            userInput.append("分辨率：").append(body.getOrDefault("resolution", "")).append("\n\n");
            appendSkills(userInput, body.get("skills"));
            userInput.append("原始提示词：\n").append(prompt).append("\n");
        }

        List<Map<String, String>> history = parseHistory(body.get("history"));
        if (!history.isEmpty()) {
            userInput.append("\n问答记录：\n");
            for (Map<String, String> qa : history) {
                userInput.append("问：").append(qa.get("question")).append("\n");
                userInput.append("答：").append(qa.get("answer")).append("\n");
            }
        }

        String feedback = body.get("feedback") != null ? body.get("feedback").toString().trim() : "";
        if (!feedback.isBlank()) {
            userInput.append("\n用户对上一版结果的修改意见：\n").append(feedback).append("\n");
        }

        ModelAdapter adapter = adapterRegistry.getAdapter(Modality.TEXT);
        ModelRequest request = ModelRequest.builder()
                .modality(Modality.TEXT)
                .prompt(userInput.toString())
                .scene(poseAgent ? "DIRECTOR_POSE_AGENT" : "AGENT_SMART_OPTIMIZE")
                .build();

        log.info("AgentChat: calling LLM (agentKind={}, promptLen={}, historySize={}, hasFeedback={})",
                body.get("agentKind"), prompt.length(), history.size(), !feedback.isBlank());
        var response = adapter.invoke(request);
        String content = response.getContent() != null ? response.getContent().trim() : "";
        log.info("AgentChat: LLM returned (len={})", content.length());

        return parseAgentChatResult(content, poseAgent);
    }

    /**
     * 技能约束注入：按「画风在前、光影/质感在后」排列，作为生成约束写入上下文。
     * 前端传入 skills: [{ name, category: STYLE|LIGHTING|TEXTURE, promptFragment }]
     */
    private void appendSkills(StringBuilder sb, Object raw) {
        if (!(raw instanceof List<?> list) || list.isEmpty()) return;
        List<String> styles = new ArrayList<>();
        List<String> others = new ArrayList<>();
        for (Object item : list) {
            if (!(item instanceof Map<?, ?> map)) continue;
            String fragment = map.get("promptFragment") == null ? "" : String.valueOf(map.get("promptFragment")).trim();
            if (fragment.isEmpty()) continue;
            String category = map.get("category") == null ? "" : String.valueOf(map.get("category"));
            if ("STYLE".equalsIgnoreCase(category)) {
                styles.add(fragment);
            } else {
                others.add(fragment);
            }
        }
        if (styles.isEmpty() && others.isEmpty()) return;
        sb.append("已启用技能（必须严格遵循）：\n");
        if (!styles.isEmpty()) sb.append("- 画风：").append(String.join("；", styles)).append("\n");
        if (!others.isEmpty()) sb.append("- 镜头/光影/质感：").append(String.join("；", others)).append("\n");
        sb.append("\n");
    }

    /**
     * 解析 LLM 返回的结构化结果；JSON 解析失败时降级为「优化版全文」（姿态 Agent 则报错重试）
     */
    private Map<String, Object> parseAgentChatResult(String content, boolean poseAgent) {
        if (content.isBlank()) {
            throw new BusinessException("LLM_EMPTY", "模型未返回内容，请重试");
        }
        try {
            JsonNode root = objectMapper.readTree(stripCodeFence(content));
            String type = root.path("type").asText("");
            if ("questions".equals(type)) {
                JsonNode questionsNode = root.path("questions");
                List<Map<String, Object>> questions = new ArrayList<>();
                if (questionsNode.isArray()) {
                    for (JsonNode q : questionsNode) {
                        String question = q.path("question").asText("");
                        List<String> options = new ArrayList<>();
                        JsonNode optionsNode = q.path("options");
                        if (optionsNode.isArray()) {
                            optionsNode.forEach(o -> options.add(o.asText("")));
                        }
                        if (!question.isBlank() && options.size() >= 2) {
                            Map<String, Object> item = new LinkedHashMap<>();
                            item.put("question", question);
                            item.put("options", options);
                            questions.add(item);
                        }
                    }
                }
                if (!questions.isEmpty()) {
                    return Map.of("type", "questions", "questions", questions);
                }
            } else if ("optimized".equals(type)) {
                String optimized = root.path("prompt").asText("");
                if (!optimized.isBlank()) {
                    return Map.of("type", "optimized", "prompt", optimized);
                }
            } else if ("pose".equals(type) && poseAgent) {
                Map<String, Object> pose = parsePoseResult(root);
                if (pose != null) {
                    return pose;
                }
            }
        } catch (BusinessException e) {
            throw e;
        } catch (Exception e) {
            log.warn("AgentChat: JSON parse failed, fallback to optimized text", e);
        }
        if (poseAgent) {
            throw new BusinessException("LLM_PARSE_FAILED", "姿态参数解析失败，请重试");
        }
        // 降级：LLM 直接返回了优化后的提示词正文
        return Map.of("type", "optimized", "prompt", content);
    }

    /** 姿态参数字段 -> 合法范围（clamp），与 DIRECTOR_POSE_AGENT 提示词一致 */
    private static final Map<String, double[]> POSE_RANGES = Map.ofEntries(
            Map.entry("bodyHeight", new double[]{-0.6, 0.2}),
            Map.entry("bodyTilt", new double[]{-30, 50}),
            Map.entry("headY", new double[]{-60, 60}),
            Map.entry("headX", new double[]{-30, 30}),
            Map.entry("lShoulderZ", new double[]{0, 170}),
            Map.entry("rShoulderZ", new double[]{0, 170}),
            Map.entry("lShoulderX", new double[]{-60, 90}),
            Map.entry("rShoulderX", new double[]{-60, 90}),
            Map.entry("lElbow", new double[]{0, 150}),
            Map.entry("rElbow", new double[]{0, 150}),
            Map.entry("lHipX", new double[]{-80, 40}),
            Map.entry("rHipX", new double[]{-80, 40}),
            Map.entry("lKnee", new double[]{0, 120}),
            Map.entry("rKnee", new double[]{0, 120})
    );

    /**
     * 解析 {type:'pose', name, description, params}；逐字段校验 clamp 到合法范围，
     * 缺失字段补 0。name/description 缺失时给缺省。
     */
    private Map<String, Object> parsePoseResult(JsonNode root) {
        JsonNode paramsNode = root.path("params");
        if (!paramsNode.isObject()) {
            return null;
        }
        Map<String, Object> params = new LinkedHashMap<>();
        for (Map.Entry<String, double[]> entry : POSE_RANGES.entrySet()) {
            String field = entry.getKey();
            double[] range = entry.getValue();
            double v = paramsNode.path(field).asDouble(0.0);
            v = Math.min(Math.max(v, range[0]), range[1]);
            // 保留 1 位小数（bodyHeight 米级精度，其余为度）
            params.put(field, Math.round(v * 10) / 10.0);
        }
        String name = root.path("name").asText("");
        if (name.isBlank()) name = "自定义姿态";
        String description = root.path("description").asText("");
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("type", "pose");
        result.put("name", name);
        result.put("description", description);
        result.put("params", params);
        return result;
    }

    /** 解析问答历史 [{question, answer}] */
    private List<Map<String, String>> parseHistory(Object raw) {
        List<Map<String, String>> history = new ArrayList<>();
        if (raw instanceof List<?> list) {
            for (Object item : list) {
                if (item instanceof Map<?, ?> map) {
                    String question = String.valueOf(map.get("question"));
                    String answer = String.valueOf(map.get("answer"));
                    if (!"null".equals(question) && !"null".equals(answer)
                            && !question.isBlank() && !answer.isBlank()) {
                        history.add(Map.of("question", question, "answer", answer));
                    }
                }
            }
        }
        return history;
    }

    /** 去掉 LLM 可能返回的 markdown 代码块围栏 */
    private String stripCodeFence(String content) {
        String trimmed = content.trim();
        if (trimmed.startsWith("```")) {
            int firstNewline = trimmed.indexOf('\n');
            if (firstNewline > 0) trimmed = trimmed.substring(firstNewline + 1);
        }
        if (trimmed.endsWith("```")) {
            trimmed = trimmed.substring(0, trimmed.length() - 3);
        }
        return trimmed.trim();
    }

    /** 前端生成类型 -> 中文名 */
    private String mapMediaType(Object mediaType) {
        if (mediaType == null) return "图片";
        return switch (mediaType.toString()) {
            case "video" -> "视频";
            case "threed" -> "3D 模型";
            default -> "图片";
        };
    }

    /** 前端模式 -> 人类可读描述 */
    private String mapMode(Object mode) {
        if (mode == null) return "T2VA";
        return switch (mode.toString()) {
            case "first-frame" -> "I2VA（图生视频）";
            case "first-last-frame" -> "FL2VA（首尾帧生视频）";
            case "inpaint" -> "局部重绘";
            case "Normal" -> "带纹理";
            case "Geometry" -> "白模";
            default -> mode.toString();
        };
    }
}
