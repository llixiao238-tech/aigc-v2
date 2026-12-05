package com.aigc.platform.workshop;

import com.aigc.platform.shared.common.BusinessException;
import com.aigc.platform.shared.model.AdapterRegistry;
import com.aigc.platform.shared.model.ModelAdapter;
import com.aigc.platform.shared.model.ModelRequest;
import com.aigc.platform.shared.model.Modality;
import com.fasterxml.jackson.core.json.JsonReadFeature;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.json.JsonMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 剧情大纲：AI 修改与大纲评估
 *
 * 评估结果落库在 ScriptEvaluation 上：为每个项目维护一份隐藏的「剧情大纲」项目剧本，
 * 评估时用大纲正文刷新它再走既有评估链路，从而复用历史版本 / 评分 UI。
 */
@Slf4j
@RestController
@RequiredArgsConstructor
public class OutlineController {

    /** 隐藏剧本标题：不出现在分集剧本列表中，仅用于承载大纲评估 */
    public static final String OUTLINE_SCRIPT_TITLE = "剧情大纲（系统）";

    private final ProjectService projectService;
    private final ProjectAccessGuard guard;
    private final ScriptRepository scriptRepository;
    private final ScriptService scriptService;
    private final EpisodeService episodeService;
    private final EpisodeRepository episodeRepository;
    private final SettingRepository settingRepository;
    private final ProfessionalService professionalService;
    private final OutlineVersionService versionService;
    private final ScriptVersionService scriptVersionService;
    private final ScriptSkillService scriptSkillService;
    private final AdapterRegistry adapterRegistry;
    private final ObjectMapper objectMapper;

    /** 宽松解析：允许字符串内换行、尾逗号、单引号 */
    private static final ObjectMapper LENIENT_MAPPER = JsonMapper.builder()
            .enable(JsonReadFeature.ALLOW_UNESCAPED_CONTROL_CHARS)
            .enable(JsonReadFeature.ALLOW_TRAILING_COMMA)
            .enable(JsonReadFeature.ALLOW_SINGLE_QUOTES)
            .build();

    /**
     * 创作 Agent 生成大纲 + 首批分集
     *
     * @param body { idea, direction, episodeCount(1-5) }
     */
    @PostMapping("/api/workshop/projects/{pid}/outline/generate")
    public Map<String, Object> generate(@PathVariable Long pid, @RequestBody(required = false) Map<String, Object> body) {
        guard.checkProject(pid);
        Project project = projectService.getProject(pid);
        String idea = body == null ? "" : str(body.get("idea"));
        String direction = body == null ? "" : str(body.get("direction"));
        int count = body == null ? 3 : parseInt(body.get("episodeCount"), 3);
        count = Math.max(0, Math.min(5, count));

        StringBuilder prompt = new StringBuilder(scriptService.buildCreativeContext(project));
        prompt.append("\n=== 剧情大纲生成任务 ===\n");
        // 已有大纲：本次是修改/补充，未要求改动的部分必须保留
        boolean hasOutline = project.getOutlineJson() != null && !project.getOutlineJson().isBlank();
        if (hasOutline) {
            prompt.append("项目已有剧情大纲（本次是修改，不是重写；未要求改变的字段必须原样保留）：\n")
                    .append(project.getOutlineJson()).append("\n");
        }
        if (!idea.isBlank()) prompt.append("用户创作需求：").append(idea).append("\n");
        if (!direction.isBlank()) prompt.append("已选定的剧情方向：").append(direction).append("\n");
        // 访谈答案：逐项写入，确保大纲与用户确认过的内容一一对应
        Object answersRaw = body == null ? null : body.get("answers");
        if (answersRaw instanceof List<?> answers && !answers.isEmpty()) {
            prompt.append("用户在访谈中确认的创作设定（必须严格遵循）：\n");
            for (Object item : answers) {
                if (!(item instanceof Map<?, ?> m)) continue;
                String field = m.get("field") == null ? "" : String.valueOf(m.get("field")).trim();
                String answer = m.get("answer") == null ? "" : String.valueOf(m.get("answer")).trim();
                if (field.isEmpty() || answer.isEmpty()) continue;
                prompt.append("- ").append(field).append("：").append(answer).append("\n");
            }
        }
        // 自定义剧本技能：把技能的任务要求追加到大纲生成任务中（输出结构仍按下方 JSON 契约）
        Long skillId = body == null ? null : parseLong(body.get("skillId"));
        if (skillId != null) {
            ScriptSkill skill = scriptSkillService.resolve(skillId, null);
            String template = skill.getPromptTemplate();
            if (template != null && !template.isBlank()) {
                prompt.append("\n=== 技能要求（").append(skill.getName()).append("） ===\n")
                        .append(template
                                .replace("{{episodeCount}}", String.valueOf(count))
                                .replace("{{projectName}}", project.getName() == null ? "" : project.getName())
                                .replace("{{skillName}}", skill.getName() == null ? "" : skill.getName()))
                        .append("\n");
            }
        }
        if (count > 0) {
            prompt.append("请为该项目更新/生成一份完整剧情大纲，并写出前 ").append(count).append(" 集分集剧本（第一集必须从用户确认的故事起点开始）。\n");
        } else {
            prompt.append("请只更新剧情大纲，不生成分集剧本（episodes 输出空数组）。\n");
        }
        // 主体卡片创建范围（由访谈最后一题决定）
        String scope = str(body == null ? null : body.get("subjectScope")).toUpperCase();
        if (!"ALL".equals(scope) && !"CORE".equals(scope)) scope = "NONE";
        String scopeLabel = switch (scope) {
            case "ALL" -> "全域：把大纲与前期剧情涉及的角色、核心场景、关键物品全部建成主体卡片";
            case "CORE" -> "核心主体：只创建核心角色与核心场景";
            default -> "不创建：subjects 输出空数组";
        };
        prompt.append("主体卡片创建范围：").append(scopeLabel).append("。\n");
        prompt.append("要求：\n")
                .append("1. 大纲要有清晰的一句话故事、3-6 个核心看点、2-5 条世界观维度、主线走向；\n")
                .append("2. 故事线只写叙事阶段（开局/升级/转折/高潮/结局等），不要逐集展开；\n")
                .append("3. 分集剧本每集 600-900 字，以「第N集：标题」开头，有场景、动作与对白，结尾留钩子；\n")
                .append("4. subjects 按上面的主体范围输出，description 为叙事描述，imagePrompt 为外观视觉描述；\n")
                .append("5. 严格只输出下面结构的 JSON，不要解释、不要 markdown 代码块：\n")
                .append("""
                        {
                          "outline": {
                            "logline": "一句话故事",
                            "highlights": ["看点1","看点2"],
                            "world": [{"label":"时代背景","value":"..."}],
                            "storyline": {
                              "main": "主线走向",
                              "stages": [
                                {"label":"开局","desc":"这一阶段发生什么"},
                                {"label":"升级","desc":"冲突如何升级"}
                              ]
                            }
                          },
                          "episodes": [
                            {"no":1,"title":"本集标题","synopsis":"本集梗概","content":"本集剧本正文"}
                          ],
                          "subjects": [
                            {"category":"ROLE","name":"角色名","description":"叙事描述","imagePrompt":"外观视觉描述"}
                          ]
                        }
                        """);

        ModelAdapter adapter = adapterRegistry.getAdapter(Modality.TEXT);
        var response = adapter.invoke(ModelRequest.builder()
                .modality(Modality.TEXT)
                .prompt(prompt.toString())
                .scene("SCRIPTIZE_OUTLINE")
                .build());
        String raw = response == null || response.getContent() == null ? "" : response.getContent().trim();
        raw = stripFence(raw);
        int start = raw.indexOf('{');
        int end = raw.lastIndexOf('}');
        if (start < 0 || end <= start) {
            throw new BusinessException("PARSE_ERROR", "AI 返回格式异常，请重试");
        }

        JsonNode root;
        try {
            root = LENIENT_MAPPER.readTree(raw.substring(start, end + 1));
        } catch (Exception e) {
            root = null;
        }
        if (root == null) {
            // 模型偶发输出非法 JSON：让模型修复一次再解析
            try {
                ModelAdapter fixer = adapterRegistry.getAdapter(Modality.TEXT);
                var fixed = fixer.invoke(ModelRequest.builder()
                        .modality(Modality.TEXT)
                        .prompt("把下面的内容修复为严格合法的 JSON 对象，只修正语法，只输出 JSON：\n" + raw)
                        .scene("SCRIPTIZE")
                        .build());
                String fixedText = fixed == null || fixed.getContent() == null ? "" : stripFence(fixed.getContent().trim());
                int s = fixedText.indexOf('{');
                int e = fixedText.lastIndexOf('}');
                if (s >= 0 && e > s) root = LENIENT_MAPPER.readTree(fixedText.substring(s, e + 1));
            } catch (Exception e) {
                log.warn("解析大纲生成结果失败: {}", e.getMessage());
            }
        }
        if (root == null) {
            throw new BusinessException("PARSE_ERROR", "AI 返回格式异常，请重试");
        }

        JsonNode outlineNode = root.path("outline");
        // 只更新大纲时忽略模型可能附带的分集内容
        JsonNode episodeNodes = count > 0 ? root.path("episodes") : objectMapper.createArrayNode();
        boolean appendEpisodes = body != null && Boolean.TRUE.equals(body.get("appendEpisodes"));
        List<Episode> existingEpisodes = episodeRepository.findByProjectIdOrderBySortOrderAsc(pid);
        List<Episode> targets = new java.util.ArrayList<>();
        int createdEpisodes = 0;

        for (int i = 0; i < episodeNodes.size(); i++) {
            JsonNode e = episodeNodes.get(i);
            int titleNo = e.path("no").asInt(i + 1);
            String title = e.path("title").asText("").trim();
            if (existingEpisodes.isEmpty() || appendEpisodes) {
                // 追加模式：在已有分集之后继续编号
                int seq = existingEpisodes.isEmpty() ? titleNo : existingEpisodes.size() + i + 1;
                String name = "第 " + seq + " 集" + (title.isEmpty() ? "" : " · " + title);
                Episode created = episodeService.createEpisode(pid, name, null);
                targets.add(created);
                createdEpisodes++;
            } else if (i < existingEpisodes.size()) {
                targets.add(existingEpisodes.get(i));
            }
        }

        // 分集剧本落库：同一集已有剧本时更新正文并记为新版本，避免产生重复剧本记录
        for (int i = 0; i < episodeNodes.size() && i < targets.size(); i++) {
            JsonNode e = episodeNodes.get(i);
            String content = e.path("content").asText("").trim();
            if (content.isEmpty()) continue;
            Episode ep = targets.get(i);
            String title = e.path("title").asText("").trim();
            Script script = scriptRepository.findByEpisodeId(ep.getId()).stream()
                    .reduce((a, b) -> a.getId() >= b.getId() ? a : b)
                    .orElse(null);
            boolean existed = script != null;
            if (script == null) {
                script = Script.builder()
                        .projectId(pid)
                        .episodeId(ep.getId())
                        .scope(Script.Scope.EPISODE)
                        .episodeNo(e.path("no").asInt(i + 1))
                        .title(title)
                        .content(content)
                        .source(Script.Source.AI_SCRIPTIZE)
                        .createdAt(LocalDateTime.now())
                        .updatedAt(LocalDateTime.now())
                        .build();
            } else {
                script.setTitle(title);
                script.setContent(content);
                script.setSource(Script.Source.AI_SCRIPTIZE);
                script.setUpdatedAt(LocalDateTime.now());
            }
            script = scriptRepository.save(script);
            // 每次生成即一个剧本版本
            scriptVersionService.snapshot(script,
                    existed ? ScriptVersion.Source.AGENT_EDIT : ScriptVersion.Source.AGENT_CREATE);
            ep.setScriptId(script.getId());
            ep.setStatus(Episode.Status.IN_PROGRESS);
            ep.setUpdatedAt(LocalDateTime.now());
            episodeRepository.save(ep);
        }

        // 组装并保存结构化大纲
        com.fasterxml.jackson.databind.node.ObjectNode out = objectMapper.createObjectNode();
        out.put("logline", outlineNode.path("logline").asText(""));
        out.set("highlights", outlineNode.path("highlights").isArray()
                ? outlineNode.path("highlights") : objectMapper.createArrayNode());
        out.set("world", outlineNode.path("world").isArray()
                ? outlineNode.path("world") : objectMapper.createArrayNode());
        com.fasterxml.jackson.databind.node.ObjectNode storyline = objectMapper.createObjectNode();
        storyline.put("main", outlineNode.path("storyline").path("main").asText(""));
        JsonNode stageNodes = outlineNode.path("storyline").path("stages");
        storyline.set("stages", stageNodes.isArray() ? stageNodes : objectMapper.createArrayNode());
        out.set("storyline", storyline);
        String outlineJson = out.toString();
        projectService.saveOutline(pid, outlineJson);
        // Agent 生成 / 修改均记为一个大纲版本
        versionService.createVersion(pid, outlineJson,
                hasOutline ? OutlineVersion.Source.AGENT_EDIT : OutlineVersion.Source.AGENT_CREATE);

        // 按选择的主体范围创建主体卡片：生成结果里没有 subjects 时，单独再抽一次
        JsonNode subjectNodes = root.path("subjects");
        if (!"NONE".equals(scope) && (!subjectNodes.isArray() || subjectNodes.isEmpty())) {
            subjectNodes = generateSubjects(project, outlineJson, scope);
        }
        int createdSubjects = saveSubjects(pid, subjectNodes);
        log.info("剧情大纲生成完成：project={}, scope={}, episodes={}, subjects={}", pid, scope, createdEpisodes, createdSubjects);

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("outlineJson", outlineJson);
        result.put("createdEpisodes", createdEpisodes);
        result.put("createdSubjects", createdSubjects);
        result.put("episodeIds", targets.stream().map(Episode::getId).toList());
        return result;
    }

    /**
     * 手动保存并创建版本
     */
    @PostMapping("/api/workshop/projects/{pid}/outline/versions")
    public Map<String, Object> saveVersion(@PathVariable Long pid, @RequestBody Map<String, Object> body) {
        guard.checkProject(pid);
        String outlineJson = str(body.get("outlineJson"));
        if (outlineJson.isBlank()) {
            throw new BusinessException("EMPTY_OUTLINE", "剧情大纲为空，无法保存版本");
        }
        projectService.saveOutline(pid, outlineJson);
        return versionService.createVersion(pid, outlineJson, OutlineVersion.Source.MANUAL);
    }

    /**
     * 大纲版本列表
     */
    @GetMapping("/api/workshop/projects/{pid}/outline/versions")
    public List<Map<String, Object>> listVersions(@PathVariable Long pid) {
        guard.checkProject(pid);
        return versionService.list(pid);
    }

    /**
     * 大纲版本详情（含正文与变更说明）
     */
    @GetMapping("/api/workshop/projects/{pid}/outline/versions/{vid}")
    public Map<String, Object> getVersion(@PathVariable Long pid, @PathVariable Long vid) {
        guard.checkProject(pid);
        return versionService.detail(pid, vid);
    }

    /**
     * 删除大纲版本
     */
    @DeleteMapping("/api/workshop/projects/{pid}/outline/versions/{vid}")
    public Map<String, Object> deleteVersion(@PathVariable Long pid, @PathVariable Long vid) {
        guard.checkProject(pid);
        versionService.delete(pid, vid);
        return Map.of("deleted", true);
    }

    /**
     * 评估剧情大纲：复用剧本评估链路，返回评估结果与承载剧本 ID
     */
    @PostMapping("/api/workshop/projects/{pid}/outline/evaluate")
    public Map<String, Object> evaluate(@PathVariable Long pid) {
        guard.checkProject(pid);
        Project project = projectService.getProject(pid);
        String text = renderOutline(project);
        if (text.isBlank()) {
            throw new BusinessException("EMPTY_OUTLINE", "剧情大纲还是空的，请先填写内容");
        }
        LocalDateTime now = LocalDateTime.now();
        Script script = scriptRepository.findByProjectIdAndScope(pid, Script.Scope.PROJECT).stream()
                .filter(s -> OUTLINE_SCRIPT_TITLE.equals(s.getTitle()))
                .findFirst()
                .orElseGet(() -> Script.builder()
                        .projectId(pid)
                        .scope(Script.Scope.PROJECT)
                        .title(OUTLINE_SCRIPT_TITLE)
                        .source(Script.Source.MANUAL)
                        .createdAt(now)
                        .build());
        script.setContent(text);
        script.setUpdatedAt(now);
        scriptRepository.save(script);

        Map<String, Object> result = new LinkedHashMap<>(professionalService.evaluateScript(script.getId(), null));
        result.put("scriptId", script.getId());
        return result;
    }

    /**
     * 单独抽取主体卡片：用于生成结果未带 subjects 时兜底，确保用户勾选后一定有产出
     */
    private JsonNode generateSubjects(Project project, String outlineJson, String scope) {
        try {
            String scopeText = "ALL".equals(scope)
                    ? "全域：覆盖大纲与主要剧情涉及的全部角色、核心场景、关键物品"
                    : "核心主体：只输出核心角色与核心场景";
            String prompt = "你是影视美术策划。请根据下面的剧情大纲，建立需要的主体卡片。\n"
                    + "创建范围：" + scopeText + "。\n"
                    + "每个主体包含：category（ROLE / SCENE / PROP）、name（名称）、"
                    + "description（叙事描述，30-60字）、imagePrompt（外观视觉描述，50-120字，只写视觉特征）。\n"
                    + "分层：先输出全部 ROLE，再输出核心 SCENE，需要时补充 PROP；不要输出重复主体。\n"
                    + "只输出 JSON，不要解释、不要 markdown：{\"subjects\":[{\"category\":\"ROLE\",\"name\":\"\",\"description\":\"\",\"imagePrompt\":\"\"}]}\n\n"
                    + "项目名称：" + project.getName() + "\n"
                    + "剧情大纲：\n" + outlineJson;
            ModelAdapter adapter = adapterRegistry.getAdapter(Modality.TEXT);
            var response = adapter.invoke(ModelRequest.builder()
                    .modality(Modality.TEXT)
                    .prompt(prompt)
                    .scene("EXTRACT_SETTINGS")
                    .build());
            String content = response == null || response.getContent() == null ? "" : response.getContent().trim();
            content = stripFence(content);
            int s = content.indexOf('{');
            int e = content.lastIndexOf('}');
            if (s < 0 || e <= s) return objectMapper.createArrayNode();
            JsonNode node = LENIENT_MAPPER.readTree(content.substring(s, e + 1));
            return node.path("subjects");
        } catch (Exception e) {
            log.warn("单独抽取主体失败: {}", e.getMessage());
            return objectMapper.createArrayNode();
        }
    }

    /**
     * 保存主体卡片（同名同类去重，不覆盖已有设定）
     */
    private int saveSubjects(Long pid, JsonNode subjectNodes) {
        if (subjectNodes == null || !subjectNodes.isArray() || subjectNodes.isEmpty()) return 0;
        List<Setting> existingSettings = settingRepository.findByProjectId(pid);
        java.util.Set<String> seen = new java.util.HashSet<>();
        for (Setting s : existingSettings) {
            seen.add(s.getCategory() + ":" + s.getName());
        }
        LocalDateTime now = LocalDateTime.now();
        int created = 0;
        for (JsonNode n : subjectNodes) {
            String cat = n.path("category").asText("").trim().toUpperCase();
            Setting.Category category = switch (cat) {
                case "ROLE" -> Setting.Category.ROLE;
                case "SCENE" -> Setting.Category.SCENE;
                case "PROP" -> Setting.Category.PROP;
                default -> null;
            };
            if (category == null) continue;
            String name = n.path("name").asText("").trim();
            if (name.isEmpty()) continue;
            if (!seen.add(category + ":" + name)) continue;
            settingRepository.save(Setting.builder()
                    .projectId(pid)
                    .category(category)
                    .name(name)
                    .description(n.path("description").asText("").trim())
                    .imagePrompt(n.path("imagePrompt").asText("").trim())
                    .updatedAt(now)
                    .build());
            created++;
        }
        return created;
    }

    /**
     * 把结构化大纲渲染为评估用的可读文本
     */
    private String renderOutline(Project project) {
        String json = project.getOutlineJson();
        if (json == null || json.isBlank()) {
            return project.getSynopsis() == null ? "" : project.getSynopsis().trim();
        }
        try {
            JsonNode root = objectMapper.readTree(json);
            StringBuilder sb = new StringBuilder();
            sb.append("项目：").append(project.getName()).append("\n");
            appendIf(sb, "一句话故事", root.path("logline").asText(""));
            JsonNode highlights = root.path("highlights");
            if (highlights.isArray() && !highlights.isEmpty()) {
                StringBuilder hs = new StringBuilder();
                for (JsonNode h : highlights) {
                    String v = h.asText("").trim();
                    if (v.isEmpty()) continue;
                    if (!hs.isEmpty()) hs.append("、");
                    hs.append(v);
                }
                appendIf(sb, "核心看点", hs.toString());
            }
            JsonNode world = root.path("world");
            if (world.isArray() && !world.isEmpty()) {
                sb.append("\n【世界观】\n");
                for (JsonNode w : world) {
                    String label = w.path("label").asText("").trim();
                    String value = w.path("value").asText("").trim();
                    if (label.isEmpty() && value.isEmpty()) continue;
                    sb.append("- ").append(label.isEmpty() ? "维度" : label).append("：").append(value).append("\n");
                }
            }
            JsonNode storyline = root.path("storyline");
            String main = storyline.path("main").asText("").trim();
            if (!main.isEmpty()) {
                sb.append("\n【故事线】\n主线：").append(main).append("\n");
            }
            JsonNode stages = storyline.path("stages");
            if (stages.isArray() && !stages.isEmpty()) {
                for (JsonNode st : stages) {
                    String label = st.path("label").asText("").trim();
                    String desc = st.path("desc").asText("").trim();
                    if (label.isEmpty() && desc.isEmpty()) continue;
                    sb.append("- ").append(label.isEmpty() ? "阶段" : label).append("：").append(desc).append("\n");
                }
            }
            return sb.toString().trim();
        } catch (Exception e) {
            log.warn("渲染剧情大纲失败，回退项目简介: {}", e.getMessage());
            return project.getSynopsis() == null ? "" : project.getSynopsis().trim();
        }
    }

    private void appendIf(StringBuilder sb, String label, String value) {
        if (value != null && !value.isBlank()) {
            sb.append("【").append(label).append("】").append(value.trim()).append("\n");
        }
    }

    private String stripFence(String raw) {
        if (raw == null) return "";
        String content = raw.trim();
        if (content.startsWith("```")) {
            int idx = content.indexOf('\n');
            if (idx > 0) content = content.substring(idx + 1);
        }
        if (content.endsWith("```")) {
            content = content.substring(0, content.length() - 3);
        }
        return content.trim();
    }

    private String str(Object value) {
        return value == null ? "" : String.valueOf(value).trim();
    }

    private int parseInt(Object value, int defaultValue) {
        if (value instanceof Number n) return n.intValue();
        try {
            return Integer.parseInt(String.valueOf(value).trim());
        } catch (Exception e) {
            return defaultValue;
        }
    }

    private Long parseLong(Object value) {
        if (value == null) return null;
        if (value instanceof Number n) return n.longValue();
        try {
            return Long.parseLong(String.valueOf(value).trim());
        } catch (Exception e) {
            return null;
        }
    }
}
