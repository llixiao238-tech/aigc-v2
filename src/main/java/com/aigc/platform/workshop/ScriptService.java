package com.aigc.platform.workshop;

import com.aigc.platform.shared.common.BusinessException;
import com.aigc.platform.shared.model.AdapterRegistry;
import com.aigc.platform.shared.model.ModelAdapter;
import com.aigc.platform.shared.model.ModelRequest;
import com.aigc.platform.shared.model.Modality;
import com.aigc.platform.shared.context.UserContext;
import com.aigc.platform.shared.task.GenerationJob;
import com.aigc.platform.shared.task.GenerationJobRepository;
import com.aigc.platform.shared.task.JobSubmissionGuard;
import com.aigc.platform.shared.task.JobStatus;
import com.aigc.platform.shared.task.JobType;
import com.fasterxml.jackson.core.json.JsonReadFeature;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.json.JsonMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 剧本服务
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ScriptService {

    private final ScriptRepository scriptRepository;
    private final GenerationJobRepository jobRepository;
    private final JobSubmissionGuard jobSubmissionGuard;
    private final ObjectMapper objectMapper;
    private final AdapterRegistry adapterRegistry;
    private final SettingRepository settingRepository;
    private final ProjectRepository projectRepository;
    private final ScriptVersionService scriptVersionService;
    private final ScriptSkillService scriptSkillService;

    /** 解析模型 JSON 的宽松 Mapper：允许字符串内换行、尾逗号、单引号，减少格式报错 */
    private static final ObjectMapper LENIENT_MAPPER = JsonMapper.builder()
            .enable(JsonReadFeature.ALLOW_UNESCAPED_CONTROL_CHARS)
            .enable(JsonReadFeature.ALLOW_TRAILING_COMMA)
            .enable(JsonReadFeature.ALLOW_SINGLE_QUOTES)
            .build();

    /**
     * 查询剧本列表（可按画布分集过滤）
     */
    @Transactional(readOnly = true)
    public List<Script> getScripts(Long projectId, Script.Scope scope, Long episodeId) {
        if (episodeId != null) {
            List<Script> scripts = scriptRepository.findByEpisodeId(episodeId);
            return scripts.stream().filter(s -> projectId.equals(s.getProjectId())).toList();
        }
        if (scope != null) {
            return scriptRepository.findByProjectIdAndScope(projectId, scope);
        }
        return scriptRepository.findByProjectId(projectId);
    }

    /**
     * 获取剧本详情
     */
    @Transactional(readOnly = true)
    public Script getScript(Long id) {
        return scriptRepository.findById(id)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "剧本不存在: " + id));
    }

    /**
     * 手动创建剧本
     */
    @Transactional
    public Script createManualScript(Long projectId, String content, Script.Scope scope, Long episodeId, Integer episodeNo) {
        String title = extractTitle(content);
        Script script = Script.builder()
                .projectId(projectId)
                .episodeId(episodeId)
                .scope(scope != null ? scope : Script.Scope.PROJECT)
                .episodeNo(episodeNo)
                .title(title)
                .content(content)
                .source(Script.Source.MANUAL)
                .build();
        Script saved = scriptRepository.save(script);
        scriptVersionService.snapshot(saved, ScriptVersion.Source.MANUAL);
        return saved;
    }

    /**
     * 从文件上传剧本
     */
    @Transactional
    public Script createUploadedScript(Long projectId, String content) {
        String title = extractTitle(content);
        Script script = Script.builder()
                .projectId(projectId)
                .scope(Script.Scope.PROJECT)
                // 项目级剧本不占用分集序号，避免后续批量分集从第 2 集开始
                .episodeNo(null)
                .title(title)
                .content(content)
                .source(Script.Source.UPLOAD)
                .build();
        Script saved = scriptRepository.save(script);
        scriptVersionService.snapshot(saved, ScriptVersion.Source.UPLOAD);
        return saved;
    }

    /**
     * 触发 AI 剧本化（创建 Job；不加外层 @Transactional，避免持 DB 事务等锁与 BUSY_SNAPSHOT）
     */
    public GenerationJob triggerAiScriptize(Long projectId, String prompt, String fileContent,
                                            Integer episodeCount, Integer startEpisodeNo, String wordCountRange,
                                            Boolean syncEpisodes) {
        try {
            // 计算起始集号：用户未指定则取当前最大+1
            int actualStartNo;
            if (startEpisodeNo != null && startEpisodeNo > 0) {
                actualStartNo = startEpisodeNo;
            } else {
                Integer maxNo = scriptRepository.findMaxEpisodeNo(projectId, Script.Scope.EPISODE);
                actualStartNo = (maxNo != null ? maxNo : 0) + 1;
            }

            var inputNode = objectMapper.createObjectNode();
            inputNode.put("projectId", projectId);
            inputNode.put("prompt", prompt != null ? prompt : "");
            inputNode.put("fileContent", fileContent != null ? fileContent : "");
            inputNode.put("episodeCount", episodeCount != null && episodeCount > 0 ? episodeCount : 1);
            inputNode.put("startEpisodeNo", actualStartNo);
            inputNode.put("wordCountRange", wordCountRange != null ? wordCountRange : "");
            inputNode.put("syncEpisodes", syncEpisodes != null ? syncEpisodes : true);
            String input = objectMapper.writeValueAsString(inputNode);

            GenerationJob job = GenerationJob.builder()
                    .type(JobType.SCRIPTIZE)
                    .targetType("Project")
                    .targetId(projectId)
                    .status(JobStatus.PENDING)
                    .userId(UserContext.get())
                    .input(input)
                    .build();
            GenerationJob saved = jobSubmissionGuard.checkAndSubmit(job, () -> jobRepository.save(job));
            log.info("Scriptize job created for project {} (episodes={}, wordRange={})",
                    projectId, episodeCount, wordCountRange);
            return saved;
        } catch (BusinessException be) {
            throw be;
        } catch (Exception e) {
            throw new RuntimeException("Failed to create scriptize job: " + e.getMessage(), e);
        }
    }

    /**
     * 触发 AI 续写（创建 Job；不加外层 @Transactional，避免持 DB 事务等锁与 BUSY_SNAPSHOT）
     */
    public GenerationJob triggerAiContinue(Long scriptId, String prompt) {
        // 校验剧本存在
        getScript(scriptId);
        try {
            String input = objectMapper.writeValueAsString(
                    Map.of("scriptId", scriptId, "prompt", prompt != null ? prompt : ""));
            GenerationJob job = GenerationJob.builder()
                    .type(JobType.CONTINUE_SCRIPT)
                    .targetType("Script")
                    .targetId(scriptId)
                    .status(JobStatus.PENDING)
                    .userId(UserContext.get())
                    .input(input)
                    .build();
            GenerationJob saved = jobSubmissionGuard.checkAndSubmit(job, () -> jobRepository.save(job));
            log.info("Continue script job created for script {}", scriptId);
            return saved;
        } catch (BusinessException be) {
            throw be;
        } catch (Exception e) {
            throw new RuntimeException("Failed to create continue script job: " + e.getMessage(), e);
        }
    }

    /**
     * 编辑剧本
     */
    @Transactional
    public Script updateScript(Long id, String content) {
        Script script = getScript(id);
        script.setContent(content);
        script.setUpdatedAt(LocalDateTime.now());
        return scriptRepository.save(script);
    }

    /**
     * 删除剧本
     */
    @Transactional
    public void deleteScript(Long id) {
        Script script = getScript(id);
        scriptVersionService.deleteByScript(id);
        scriptRepository.delete(script);
    }

    /**
     * 从剧本内容首行提取标题（去除"第X集"前缀，取前30字）
     */
    private String extractTitle(String content) {
        if (content == null || content.isBlank()) return "未命名";
        String firstLine = content.lines().findFirst().orElse("").trim();
        firstLine = firstLine.replaceAll("^第\\d+集[：:]*\\s*", "");
        if (firstLine.length() > 30) firstLine = firstLine.substring(0, 30);
        return firstLine.isEmpty() ? "未命名" : firstLine;
    }

    /**
     * 从剧本中提取设定（同步调用 LLM，返回解析后的 Map）
     */
    @SuppressWarnings("unchecked")
    public Map<String, Object> extractSettings(Long scriptId) {
        Script script = getScript(scriptId);
        String content = script.getContent();
        if (content == null || content.isBlank()) {
            throw new BusinessException("EMPTY", "剧本内容为空");
        }

        ModelAdapter adapter = adapterRegistry.getAdapter(Modality.TEXT);
        ModelRequest request = ModelRequest.builder()
                .modality(Modality.TEXT)
                .prompt(content)
                .scene("EXTRACT_SETTINGS")
                .build();

        log.info("ExtractSettings: calling LLM for script {} (contentLen={})", scriptId, content.length());
        var response = adapter.invoke(request);
        String result = response.getContent();
        log.info("ExtractSettings: LLM returned (len={})", result != null ? result.length() : 0);

        // 清理 markdown 代码块标记
        String json = result != null ? result.trim() : "";
        if (json.startsWith("```")) {
            int idx = json.indexOf('\n');
            if (idx > 0) json = json.substring(idx + 1);
        }
        if (json.endsWith("```")) json = json.substring(0, json.length() - 3);
        json = json.trim();

        try {
            return objectMapper.readValue(json, Map.class);
        } catch (Exception e) {
            log.error("ExtractSettings: failed to parse LLM response as JSON: {}", e.getMessage());
            throw new BusinessException("PARSE_ERROR", "AI 返回结果解析失败");
        }
    }

    /**
     * 生成提示词灵感（同步调用 LLM）
     * 收集项目世界观、势力、故事梗概、核心冲突 + 设定库内容，让 AI 总结生成 prompt 灵感
     */
    @SuppressWarnings("unchecked")
    public Map<String, String> generateInspiration(Long projectId) {
        Project project = projectRepository.findById(projectId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "项目不存在: " + projectId));

        StringBuilder context = buildProjectContext(project);

        // 调用 LLM
        ModelAdapter adapter = adapterRegistry.getAdapter(Modality.TEXT);
        ModelRequest request = ModelRequest.builder()
                .modality(Modality.TEXT)
                .prompt(context.toString())
                .scene("GENERATE_PROMPT_INSPIRATION")
                .build();

        log.info("GenerateInspiration: calling LLM for project {} (contextLen={})", projectId, context.length());
        var response = adapter.invoke(request);
        String result = response.getContent();
        log.info("GenerateInspiration: LLM returned (len={})", result != null ? result.length() : 0);

        // 清理可能的 markdown 代码块标记
        String inspiration = result != null ? result.trim() : "";
        if (inspiration.startsWith("```")) {
            int idx = inspiration.indexOf('\n');
            if (idx > 0) inspiration = inspiration.substring(idx + 1);
        }
        if (inspiration.endsWith("```")) inspiration = inspiration.substring(0, inspiration.length() - 3);
        inspiration = inspiration.trim();

        return Map.of("inspiration", inspiration);
    }

    /**
     * 灵感生成：结合项目设定 + 用户一句灵感，同步生成一集剧本草稿（不落库）
     * 供「导入剧本」弹窗一键填充，用户确认后再导入
     */
    public Map<String, String> generateScriptDraft(Long projectId, String idea, String referenceText, String mode, Long skillId) {
        Project project = projectRepository.findById(projectId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "项目不存在: " + projectId));

        // 技能驱动：平台预置（创作 / 续写 / 裂变）与用户自定义技能走同一条链路
        ScriptSkill skill = scriptSkillService.resolve(skillId, mode);
        boolean hasReference = referenceText != null && !referenceText.isBlank();
        List<Script> episodeScripts = scriptRepository.findByProjectIdAndScope(projectId, Script.Scope.EPISODE);
        List<Script> allScripts = scriptRepository.findByProjectId(projectId);
        boolean hasEpisodes = !episodeScripts.isEmpty();
        boolean needsBasis = Boolean.TRUE.equals(skill.getRequiresBasis());
        if (needsBasis && !hasScriptBasis(project, allScripts, hasEpisodes)) {
            throw new BusinessException("MODE_UNAVAILABLE",
                    "技能「" + skill.getName() + "」需要项目已有剧情大纲或分集剧本，请先用「创作」生成大纲与分集");
        }
        StringBuilder prompt = buildProjectContext(project);
        List<Script> basisScripts = hasEpisodes ? episodeScripts : allScripts;
        if (needsBasis && !basisScripts.isEmpty()) {
            prompt.append("\n=== 已有剧本（供承接 / 裂变） ===\n");
            int from = Math.max(0, basisScripts.size() - 3);
            for (int i = from; i < basisScripts.size(); i++) {
                Script s = basisScripts.get(i);
                String c = s.getContent() != null ? s.getContent().trim() : "";
                if (c.isEmpty()) continue;
                prompt.append("【").append(s.getEpisodeNo() != null ? "第" + s.getEpisodeNo() + "集" : "分集").append("】\n");
                prompt.append(c.length() > 1500 ? c.substring(0, 1500) + "……" : c).append("\n");
            }
        }
        prompt.append("\n=== 创作任务 ===\n");
        if (idea != null && !idea.isBlank()) {
            prompt.append("本次灵感 / 补充要求：").append(idea.trim()).append("\n");
        }
        if (hasReference) {
            prompt.append("\n=== 参考文本 ===\n");
            prompt.append(referenceText.trim()).append("\n");
        }

        prompt.append("请基于以上项目设定，执行「").append(skill.getName()).append("」技能，要求：\n");
        prompt.append(renderSkillTemplate(skill, project, idea, referenceText));
        if (hasReference) {
            prompt.append("\n补充要求：「参考文本」是素材与风格依据，沿用其中的人物关系、世界观与叙事气质，"
                    + "但需重新组织情节与台词，不要整段照抄。\n");
        }
        prompt.append("\n输出约定：直接输出剧本正文，不要解释，不要使用 markdown 代码块；分集剧本每集以「第N集：标题」开头。\n");

        ModelAdapter adapter = adapterRegistry.getAdapter(Modality.TEXT);
        ModelRequest request = ModelRequest.builder()
                .modality(Modality.TEXT)
                .prompt(prompt.toString())
                .scene("SCRIPTIZE")
                .build();

        log.info("GenerateScriptDraft: calling LLM for project {} (skill={}, ideaLen={}, refLen={}, promptLen={})",
                projectId, skill.getName(), idea != null ? idea.length() : 0, hasReference ? referenceText.length() : 0, prompt.length());
        var response = adapter.invoke(request);
        String content = response.getContent() != null ? response.getContent().trim() : "";
        if (content.isEmpty()) {
            throw new BusinessException("EMPTY_RESULT", "AI 未返回剧本内容，请重试");
        }
        // 清理可能的 markdown 代码块标记
        if (content.startsWith("```")) {
            int idx = content.indexOf('\n');
            if (idx > 0) content = content.substring(idx + 1);
        }
        if (content.endsWith("```")) content = content.substring(0, content.length() - 3);
        content = content.trim();
        log.info("GenerateScriptDraft: LLM returned (len={})", content.length());
        return Map.of("content", content);
    }

    /**
     * 需求细化：围绕剧情大纲的必填项设计一组「大纲访谈」问题，每题给出 3 个可选方向。
     * 问题与大纲字段一一对应，前端逐题确认后再生成大纲与分集。
     */
    public Map<String, Object> generateDraftQuestions(Long projectId, String idea, String referenceText, String mode, Long skillId) {
        Project project = projectRepository.findById(projectId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "项目不存在: " + projectId));

        ScriptSkill skill = scriptSkillService.resolve(skillId, mode);
        boolean needsBasis = Boolean.TRUE.equals(skill.getRequiresBasis());
        if (needsBasis) {
            List<Script> episodeScripts = scriptRepository.findByProjectIdAndScope(projectId, Script.Scope.EPISODE);
            List<Script> allScripts = scriptRepository.findByProjectId(projectId);
            if (!hasScriptBasis(project, allScripts, !episodeScripts.isEmpty())) {
                throw new BusinessException("MODE_UNAVAILABLE",
                        "技能「" + skill.getName() + "」需要项目已有剧情大纲或分集剧本，请先用「创作」生成大纲与分集");
            }
        }
        // 不访谈：前端直接按模板生成
        if (skill.getInterviewMode() == ScriptSkill.InterviewMode.NONE) {
            Map<String, Object> result = new HashMap<>();
            result.put("intro", "");
            result.put("questions", new ArrayList<>());
            result.put("scenario", "NO_INTERVIEW");
            Map<String, Object> options = new LinkedHashMap<>();
            options.put("askEpisodes", false);
            options.put("askSubjects", false);
            options.put("askStartPoint", false);
            result.put("options", options);
            return result;
        }
        boolean brief = skill.getInterviewMode() == ScriptSkill.InterviewMode.BRIEF;

        StringBuilder prompt = buildProjectContext(project);
        prompt.append("\n=== 大纲访谈设计任务 ===\n");
        if (idea != null && !idea.isBlank()) {
            prompt.append("用户创作需求：").append(idea.trim()).append("\n");
        }
        if (referenceText != null && !referenceText.isBlank()) {
            String ref = referenceText.trim();
            prompt.append("参考素材：").append(ref.length() > 2000 ? ref.substring(0, 2000) + "……" : ref).append("\n");
        }
        boolean hasOutline = project.getOutlineJson() != null && !project.getOutlineJson().isBlank();
        boolean hasReference = referenceText != null && !referenceText.isBlank();
        List<Script> episodeScripts = scriptRepository.findByProjectIdAndScope(projectId, Script.Scope.EPISODE);
        boolean hasEpisodes = !episodeScripts.isEmpty();
        String rawIdea = idea == null ? "" : idea.trim();
        boolean wantsContinue = wantsContinueEpisodes(rawIdea);
        boolean wantsRewrite = containsAny(rawIdea, "重写", "推翻", "换题材", "换方向", "重新开始", "全部重来");
        boolean outlineComplete = hasOutline && isOutlineComplete(project.getOutlineJson());

        // 场景路由：新建 / 参考改编 / 补全 / 修改 / 重写 / 扩充分集 / 参考融合 / 逆向提炼
        String scenario;
        boolean askEpisodes;
        boolean askSubjects;
        boolean askStartPoint = false;
        if (!hasOutline) {
            if (hasEpisodes) {
                scenario = "BACKFILL_OUTLINE";
                askEpisodes = false;
                askSubjects = false;
            } else if (hasReference) {
                scenario = "CREATE_FROM_REFERENCE";
                askEpisodes = true;
                askSubjects = true;
                askStartPoint = true;
            } else {
                scenario = "CREATE_FROM_SCRATCH";
                askEpisodes = true;
                askSubjects = true;
                askStartPoint = true;
            }
        } else if (wantsRewrite) {
            scenario = "REWRITE_OUTLINE";
            askEpisodes = true;
            askSubjects = true;
            askStartPoint = true;
        } else if (wantsContinue) {
            scenario = "EXPAND_EPISODES";
            askEpisodes = true;
            askSubjects = true;
        } else if (hasReference) {
            scenario = "MERGE_REFERENCE";
            askEpisodes = false;
            askSubjects = false;
        } else if (outlineComplete) {
            scenario = "MODIFY_OUTLINE";
            askEpisodes = false;
            askSubjects = false;
        } else {
            scenario = "COMPLETE_OUTLINE";
            askEpisodes = false;
            askSubjects = false;
        }

        prompt.append("""
                你是影视策划 Agent。请设计一组逐题确认的访谈问题，用于把需求落成或调整剧情大纲。

                【当前场景】""").append(scenario).append("""
                """);

        switch (scenario) {
            case "CREATE_FROM_SCRATCH" -> prompt.append("""
                    项目还没有剧情大纲，从零开始。
                    请按 direction → genre → logline → world → roles → storyline → ending → startPoint 设计完整访谈，
                    至少 5 题，必须覆盖一句话故事、故事线与故事起点。
                    """);
            case "CREATE_FROM_REFERENCE" -> prompt.append("""
                    项目还没有剧情大纲，但用户提供了参考大纲/素材。
                    请紧扣参考内容设计 4-6 题：保留哪些人物与情节、删改哪些、基调与篇幅、故事从哪开始，
                    必须包含 startPoint。
                    """);
            case "BACKFILL_OUTLINE" -> prompt.append("""
                    项目没有大纲，但已有分集/剧本。请从已有内容反向提炼大纲，
                    设计 2-3 题确认：提炼出的人物与主线是否采纳、哪些需要补充或改写。
                    不要询问分集与主体创建。
                    """);
            case "MODIFY_OUTLINE" -> prompt.append("""
                    项目已有完整剧情大纲，用户提出修改需求。
                    只围绕"要改哪一块、改成什么"设计 3-4 题，不要重问已确定内容；
                    不要询问 startPoint、分集与主体创建。
                    如果用户需求不明确，第一题给出 3 个可能的调整方向供选择。
                    """);
            case "COMPLETE_OUTLINE" -> prompt.append("""
                    项目已有大纲但不完整。请只针对下列缺失内容逐项提问，已有内容不要重问：
                    """).append(describeMissing(project.getOutlineJson())).append("""
                    。不要询问 startPoint、分集与主体创建。
                    """);
            case "REWRITE_OUTLINE" -> prompt.append("""
                    用户想推翻当前大纲、换方向重来。
                    请设计 3-5 题确认：哪些人物/世界观/看点可以继承、新方向是什么、哪些内容彻底舍弃，
                    并包含 startPoint。不要重复询问用户明确要舍弃的部分。
                    """);
            case "EXPAND_EPISODES" -> prompt.append("""
                    大纲已稳定，用户要基于现有内容继续生成后续分集。
                    请只设计 1-2 题确认续写侧重与节奏（例如：紧接上一集 / 跳过一段时间 / 强化支线），
                    不要重问大纲内容，也不要询问 startPoint。
                    """);
            case "MERGE_REFERENCE" -> prompt.append("""
                    项目已有大纲，用户又提供了新的参考素材。
                    请对比参考内容与现有大纲，设计 2-4 题确认：参考中的哪些人物/情节要融入、冲突如何取舍、
                    是否覆盖现有设定。不要询问 startPoint、分集与主体创建。
                    """);
            default -> prompt.append("请根据用户需求设计确认问题。");
        }
        if (skill.getQuestionHint() != null && !skill.getQuestionHint().isBlank()) {
            prompt.append("\n本技能的访谈侧重：").append(skill.getQuestionHint().trim()).append("\n");
        }
        if (brief) {
            prompt.append("\n本次只做轻量确认：只设计 1-2 题，围绕上面「访谈侧重」提问，不要展开完整大纲访谈。\n");
        }

        prompt.append("""

                每道题要求：
                - question：一句具体的问题，必须点明要决定的内容，不要空泛；
                - hint：一句话说明这个选择会影响大纲的哪一部分（12 字内）；
                - options：恰好 3 个互斥、可直接点选的选项，结合本项目题材给出具体方案，禁止“都可以/不确定”；
                  每个选项含 title（4-10字）、tagline（12字内亮点）、detail（30-60字，说明会写出什么剧情）。
                  如果某个问题很难给出 3 个互斥方案，请换一个更容易选项化的角度提问，禁止只给 1-2 个选项；
                - optional：非关键问题可为 true。

                输出约束：
                - 只输出一个 JSON 对象；所有字符串不得包含换行符，不得使用未转义的双引号（引用内容用「」）；
                - 严格按当前场景要求控制问题数量，不要额外询问未要求的内容。

                结构如下：
                {"intro":"一句话说明接下来要确认哪些内容",
                 "questions":[
                   {"key":"direction","field":"剧情方向","question":"...","hint":"...","optional":false,
                    "options":[{"title":"","tagline":"","detail":""},{"title":"","tagline":"","detail":""},{"title":"","tagline":"","detail":""}]}
                 ]}
                """);

        ModelAdapter adapter = adapterRegistry.getAdapter(Modality.TEXT);
        ModelRequest request = ModelRequest.builder()
                .modality(Modality.TEXT)
                .prompt(prompt.toString())
                .scene("SCRIPTIZE")
                .build();
        var response = adapter.invoke(request);
        String content = response.getContent() != null ? response.getContent().trim() : "";
        content = stripCodeFence(content);
        if (content.isEmpty()) {
            throw new BusinessException("EMPTY_RESULT", "AI 未返回内容，请重试");
        }
        int start = content.indexOf('{');
        int end = content.lastIndexOf('}');
        if (start < 0 || end <= start) {
            throw new BusinessException("PARSE_ERROR", "AI 返回格式异常，请重试");
        }
        try {
            JsonNode root = parseLenient(content.substring(start, end + 1));
            if (root == null) {
                // 模型偶发输出非法 JSON（字符串内换行/未转义引号），先让模型自我修复一次
                String repaired = repairJson(content);
                if (repaired != null) {
                    int s = repaired.indexOf('{');
                    int e = repaired.lastIndexOf('}');
                    if (s >= 0 && e > s) root = parseLenient(repaired.substring(s, e + 1));
                }
            }
            if (root == null) {
                throw new BusinessException("AI_FORMAT", "AI 返回格式异常，请重试");
            }
            List<Map<String, Object>> questions = new ArrayList<>();
            for (JsonNode q : root.path("questions")) {
                if (questions.size() >= 8) break;
                String question = q.path("question").asText("").trim();
                if (question.isEmpty()) continue;
                List<Map<String, String>> options = new ArrayList<>();
                for (JsonNode o : q.path("options")) {
                    if (options.size() >= 3) break;
                    String title = o.path("title").asText("").trim();
                    String detail = o.path("detail").asText("").trim();
                    if (title.isEmpty() && detail.isEmpty()) continue;
                    Map<String, String> item = new LinkedHashMap<>();
                    item.put("title", title);
                    item.put("tagline", o.path("tagline").asText("").trim());
                    item.put("detail", detail);
                    options.add(item);
                }
                if (options.isEmpty()) continue;
                // 模型偶尔只给 1 个方案：补一个兜底项，避免用户无从选择
                if (options.size() < 2) {
                    options.add(option("交给 AI 判断", "按已有设定补全", "由 AI 结合项目信息与你的需求，直接给出最合适的方向"));
                }
                Map<String, Object> item = new LinkedHashMap<>();
                item.put("key", q.path("key").asText("q" + questions.size()).trim());
                item.put("field", q.path("field").asText("").trim());
                item.put("question", question);
                item.put("hint", q.path("hint").asText("").trim());
                item.put("optional", q.path("optional").asBoolean(false));
                item.put("options", options);
                questions.add(item);
            }
            if (questions.isEmpty()) {
                throw new BusinessException("PARSE_ERROR", "AI 未给出可确认的问题，请重试");
            }
            // 按场景补齐缺失的核心问题，避免只问了两三个就结束
            ensureScenarioQuestions(questions, scenario, project);
            if (skill.getOutputMode() != ScriptSkill.OutputMode.OUTLINE_EPISODES) {
                askEpisodes = false;
            }
            if (brief) {
                if (questions.size() > 2) {
                    questions = new ArrayList<>(questions.subList(0, 2));
                }
                askEpisodes = false;
                askSubjects = false;
                askStartPoint = false;
            }
            if (askStartPoint) {
                addIfMissing(questions, "startPoint", "故事起点", "第一集从哪个时间点开始？", "决定第一集开场",
                        option("日常切入", "先立人物", "从主角的日常与困境开始，用一个小事件把观众带进世界"),
                        option("事件爆发", "高开高走", "开篇直接进入冲突事件，先抓住注意力再回溯背景"),
                        option("倒叙悬念", "先抛结果", "先展示一个惊人结果或画面，再回到故事起点解释来龙去脉"));
            }
            // 主体卡片问题：只在需要询问的场景追加
            questions.removeIf(q -> "subjectScope".equals(String.valueOf(q.get("key"))));
            if (askSubjects) {
                questions.add(buildSubjectScopeQuestion());
            }
            Map<String, Object> result = new HashMap<>();
            result.put("intro", root.path("intro").asText("先确认几个关键点，再生成大纲与前几集。"));
            result.put("questions", questions);
            result.put("scenario", scenario);
            Map<String, Object> options = new LinkedHashMap<>();
            options.put("askEpisodes", askEpisodes);
            options.put("askSubjects", askSubjects);
            options.put("askStartPoint", askStartPoint);
            result.put("options", options);
            return result;
        } catch (BusinessException e) {
            throw e;
        } catch (Exception e) {
            log.warn("GenerateDraftQuestions: failed to parse LLM JSON: {}", e.getMessage());
            throw new BusinessException("PARSE_ERROR", "AI 返回格式异常，请重试");
        }
    }

    /** 固定问题：是否根据大纲与前期剧情同步创建主体卡片 */
    private Map<String, Object> buildSubjectScopeQuestion() {
        List<Map<String, String>> options = new ArrayList<>();
        options.add(option("全域", "完整主体库", "把大纲与前期剧情涉及的角色、核心场景、关键物品全部建成主体卡片"));
        options.add(option("核心主体", "先搭骨架", "只创建核心角色与核心场景，其余后续在主体管理中补充"));
        options.add(option("不创建", "只做剧本", "只生成大纲与分集剧本，主体卡片稍后手动维护"));
        Map<String, Object> q = new LinkedHashMap<>();
        q.put("key", "subjectScope");
        q.put("field", "主体卡片");
        q.put("question", "是否根据这次的大纲与前期剧情，同步创建主体卡片？");
        q.put("hint", "决定生成后主体库的内容");
        q.put("optional", false);
        q.put("options", options);
        return q;
    }

    private Map<String, String> option(String title, String tagline, String detail) {
        Map<String, String> item = new LinkedHashMap<>();
        item.put("title", title);
        item.put("tagline", tagline);
        item.put("detail", detail);
        return item;
    }

    /** 宽松解析模型 JSON */
    private JsonNode parseLenient(String json) {
        if (json == null || json.isBlank()) return null;
        try {
            return LENIENT_MAPPER.readTree(json);
        } catch (Exception e) {
            return null;
        }
    }

    /** 让模型把非法 JSON 修复为严格 JSON（一次重试） */
    private String repairJson(String raw) {
        try {
            ModelAdapter adapter = adapterRegistry.getAdapter(Modality.TEXT);
            String prompt = "把下面的内容修复为严格合法的 JSON 对象：保留原有字段与文字含义，只修正语法；"
                    + "字符串内不要出现换行符，不要使用未转义的双引号（引用内容改用「」）；只输出 JSON，不要解释。\n"
                    + raw;
            var resp = adapter.invoke(ModelRequest.builder()
                    .modality(Modality.TEXT)
                    .prompt(prompt)
                    .scene("SCRIPTIZE")
                    .build());
            String content = resp == null || resp.getContent() == null ? "" : resp.getContent().trim();
            return content.isEmpty() ? null : stripCodeFence(content);
        } catch (Exception e) {
            log.warn("JSON 修复调用失败: {}", e.getMessage());
            return null;
        }
    }

    /** 保证核心问题不缺失：模型给少了就补通用选项 */
    private void ensureCoreQuestions(List<Map<String, Object>> questions) {
        addIfMissing(questions, "direction", "剧情方向", "这个故事更想走哪种整体走向？", "决定整体走向",
                option("强目标驱动", "一路向前", "主角有明确目标，阻力不断升级，靠行动推进剧情"),
                option("关系拉扯", "人物为先", "核心看点是人物关系的变化与博弈，事件围绕情感冲突展开"),
                option("悬念反转", "钩子密集", "以谜题或身份秘密驱动，每集结尾抛出新的反转"));
        addIfMissing(questions, "logline", "一句话故事", "主角最核心的驱动力是什么？", "决定一句话故事与主角动机",
                option("复仇翻身", "先抑后扬", "主角被压迫到谷底，靠一次次反击夺回属于自己的一切"),
                option("守护所爱", "情感驱动", "主角为保护重要的人不断妥协或变强，代价逐步加码"),
                option("证明自己", "成长线", "主角被低估，用实力与选择打破偏见，赢得真正的位置"));
        addIfMissing(questions, "storyline", "故事线", "更想要哪种叙事结构？", "决定故事线的阶段划分",
                option("三幕强冲突", "起承转合", "开局立目标、中段连续升级、高潮正面决战，节奏紧凑"),
                option("悬疑递进", "层层揭开", "围绕核心谜题逐层揭开，每个阶段都有新线索与反转"),
                option("单元串联", "事件推进", "以若干单元事件串联主线，每阶段解决一个问题并推进关系"));
        addIfMissing(questions, "startPoint", "故事起点", "第一集从哪个时间点开始？", "决定第一集开场",
                option("日常切入", "先立人物", "从主角的日常与困境开始，用一个小事件把观众带进世界"),
                option("事件爆发", "高开高走", "开篇直接进入冲突事件，先抓住注意力再回溯背景"),
                option("倒叙悬念", "先抛结果", "先展示一个惊人结果或画面，再回到故事起点解释来龙去脉"));
    }

    /** 场景化补齐问题 */
    private void ensureScenarioQuestions(List<Map<String, Object>> questions, String scenario, Project project) {
        switch (scenario) {
            case "CREATE_FROM_SCRATCH", "CREATE_FROM_REFERENCE", "REWRITE_OUTLINE" -> ensureCoreQuestions(questions);
            case "COMPLETE_OUTLINE" -> ensureMissingQuestions(questions, project.getOutlineJson());
            case "MODIFY_OUTLINE" -> {
                if (questions.size() < 2) {
                    addIfMissing(questions, "modifyFocus", "修改重点", "这次主要想调整大纲的哪一块？", "决定修改范围",
                            option("人物动机", "角色更立", "调整主角目标或关键角色的行为逻辑，让人物更可信"),
                            option("冲突强度", "矛盾升级", "加强对手与阻力，让每阶段的冲突更直接、更有代价"),
                            option("节奏结构", "叙事更紧", "调整阶段划分与转折位置，让故事线推进更紧凑"));
                }
            }
            case "EXPAND_EPISODES" -> {
                if (questions.isEmpty()) {
                    addIfMissing(questions, "continueFocus", "续写侧重", "接下来的分集更想推进什么？", "决定续写方向",
                            option("紧接上一集", "顺势推进", "顺着上一集结尾的钩子继续，保持主线连贯"),
                            option("跳过一段时间", "阶段跳跃", "跳过一段时间后展开新阶段，带来新的矛盾与信息"),
                            option("强化支线", "丰富关系", "主线推进的同时展开关键支线，补足人物关系"));
                }
            }
            case "MERGE_REFERENCE" -> {
                if (questions.size() < 2) {
                    addIfMissing(questions, "mergeScope", "融合范围", "参考素材里的内容要融入到什么程度？", "决定保留与替换",
                            option("只借人物", "轻量融合", "保留现有大纲，只把参考中的角色关系或设定借进来"),
                            option("融合主线", "中度融合", "把参考中的核心事件融入现有主线，保留大部分已确认内容"),
                            option("以参考为准", "整体替换", "以参考素材为主重构大纲，只保留少量原设定"));
                }
            }
            case "BACKFILL_OUTLINE" -> {
                if (questions.size() < 2) {
                    addIfMissing(questions, "backfillMode", "提炼方式", "从已有分集中提炼大纲，采用哪种方式？", "决定提炼结果",
                            option("直接采纳", "快速成稿", "按已有分集内容直接生成结构化大纲，不做额外改写"),
                            option("局部修正", "梳理补全", "提炼后修正人物与主线，补齐缺失的世界观与看点"),
                            option("只取人物", "重建主线", "只沿用已有角色，重新梳理一条更清晰的主线"));
                    addIfMissing(questions, "backfillScope", "保留范围", "已有内容里哪些需要原样保留？", "决定保留与改写",
                            option("忠于原文", "不改设定", "人物关系、关键事件与台词基调按已有分集原样提炼"),
                            option("主线优先", "压缩支线", "保留主线事件，合并或删去重复的支线与过场"),
                            option("重排结构", "按新节奏", "保留素材但按更清晰的开局、升级、高潮重排阶段"));
                }
            }
            default -> { }
        }
    }

    /** 补全场景：只针对缺失字段提问 */
    private void ensureMissingQuestions(List<Map<String, Object>> questions, String outlineJson) {
        JsonNode outline = parseLenient(outlineJson);
        if (outline == null) {
            ensureCoreQuestions(questions);
            return;
        }
        if (outline.path("logline").asText("").isBlank()) {
            addIfMissing(questions, "logline", "一句话故事", "主角最核心的驱动力是什么？", "补全一句话故事",
                    option("复仇翻身", "先抑后扬", "主角被压迫到谷底，靠一次次反击夺回属于自己的一切"),
                    option("守护所爱", "情感驱动", "主角为保护重要的人不断妥协或变强，代价逐步加码"),
                    option("证明自己", "成长线", "主角被低估，用实力与选择打破偏见，赢得真正的位置"));
        }
        JsonNode world = outline.path("world");
        boolean worldEmpty = !world.isArray() || world.isEmpty()
                || world.findValues("value").stream().allMatch(v -> v.asText("").isBlank());
        if (worldEmpty) {
            addIfMissing(questions, "world", "世界观", "这个世界最不能缺的规则或核心场景是什么？", "补全世界观",
                    option("现实规则", "贴近现实", "以真实社会、行业或家庭关系为舞台，规则来自现实逻辑"),
                    option("奇幻规则", "架空设定", "建立一套独特的力量/制度规则，冲突围绕规则展开"),
                    option("封闭场景", "高压环境", "把故事放在一个封闭或高压场景中，人物关系被迫激化"));
        }
        JsonNode highlights = outline.path("highlights");
        if (!highlights.isArray() || highlights.isEmpty()) {
            addIfMissing(questions, "highlights", "核心看点", "最想突出哪种追剧爽点？", "补全核心看点",
                    option("反转打脸", "爽感优先", "持续制造身份/局势反转，让主角在压制后完成打脸"),
                    option("情感拉扯", "关系张力", "以人物关系的拉扯与误会推进，制造情绪钩子"),
                    option("成长逆袭", "步步升级", "主角从低谷一路升级，每个阶段都有明确的能力与地位跃迁"));
        }
        long stageCount = 0;
        JsonNode stages = outline.path("storyline").path("stages");
        if (stages.isArray()) {
            for (JsonNode st : stages) {
                if (!st.path("desc").asText("").isBlank()) stageCount++;
            }
        }
        if (outline.path("storyline").path("main").asText("").isBlank() || stageCount < 3) {
            addIfMissing(questions, "storyline", "故事线", "更想要哪种叙事结构？", "补全故事线阶段",
                    option("三幕强冲突", "起承转合", "开局立目标、中段连续升级、高潮正面决战，节奏紧凑"),
                    option("悬疑递进", "层层揭开", "围绕核心谜题逐层揭开，每个阶段都有新线索与反转"),
                    option("单元串联", "事件推进", "以若干单元事件串联主线，每阶段解决一个问题并推进关系"));
        }
    }

    private boolean containsAny(String text, String... words) {
        if (text == null || text.isBlank()) return false;
        for (String w : words) {
            if (text.contains(w)) return true;
        }
        return false;
    }

    /**
     * 判断需求是否属于「续写/扩集」：需要命中明确的续写或加集表达，
     * 避免把「后续剧情再紧凑一些」这类调整需求误判为续写。
     */
    private boolean wantsContinueEpisodes(String text) {
        if (text == null || text.isBlank()) return false;
        if (containsAny(text, "续写", "续编", "下一集", "下一季", "第二季", "接着写",
                "再写", "多写", "加几集", "加集", "扩集")) {
            return true;
        }
        // 「继续」只有在不是修改/调整语境时才按续写处理
        if (text.contains("继续") && !containsAny(text, "修改", "调整", "优化", "完善", "改一下", "改改")) {
            return true;
        }
        // 集数调整：增加/扩充到 N 集、集数调整到 N 集、12 集扩到 20 集
        if (text.matches(".*(增加|扩充|扩展|扩到|加到|增加到|提高到|提到|调到|改到)\\s*\\d+\\s*集.*")) {
            return true;
        }
        if (text.matches(".*集数.*(增加|扩充|扩展|扩到|加到|提到|调|改|提升|延长).*")) {
            return true;
        }
        if (text.matches(".*\\d+\\s*集.*(增加|扩充|扩展|扩到|加到|续).*")) {
            return true;
        }
        return text.matches(".*(再|多)\\s*(生成|写|来|出|做)?\\s*\\d+\\s*集.*");
    }

    /** 大纲是否完整：一句话故事、世界观、看点、故事线阶段都有内容 */
    private boolean isOutlineComplete(String outlineJson) {
        JsonNode outline = parseLenient(outlineJson);
        if (outline == null) return false;
        if (outline.path("logline").asText("").isBlank()) return false;
        JsonNode world = outline.path("world");
        boolean worldOk = world.isArray() && world.findValues("value").stream()
                .anyMatch(v -> !v.asText("").isBlank());
        if (!worldOk) return false;
        JsonNode highlights = outline.path("highlights");
        if (!highlights.isArray() || highlights.isEmpty()) return false;
        JsonNode stages = outline.path("storyline").path("stages");
        long filled = 0;
        if (stages.isArray()) {
            for (JsonNode st : stages) {
                if (!st.path("desc").asText("").isBlank()) filled++;
            }
        }
        return filled >= 3;
    }

    /** 用一句话描述缺失字段，供提示词使用 */
    private String describeMissing(String outlineJson) {
        JsonNode outline = parseLenient(outlineJson);
        List<String> missing = new ArrayList<>();
        if (outline == null || outline.path("logline").asText("").isBlank()) missing.add("一句话故事");
        JsonNode world = outline == null ? null : outline.path("world");
        if (world == null || !world.isArray() || world.isEmpty()
                || world.findValues("value").stream().allMatch(v -> v.asText("").isBlank())) {
            missing.add("世界观");
        }
        JsonNode highlights = outline == null ? null : outline.path("highlights");
        if (highlights == null || !highlights.isArray() || highlights.isEmpty()) missing.add("核心看点");
        long filled = 0;
        JsonNode stages = outline == null ? null : outline.path("storyline").path("stages");
        if (stages != null && stages.isArray()) {
            for (JsonNode st : stages) {
                if (!st.path("desc").asText("").isBlank()) filled++;
            }
        }
        if (filled < 3) missing.add("故事线阶段");
        return String.join("、", missing);
    }

    private void addIfMissing(List<Map<String, Object>> questions, String key, String field,
                              String question, String hint, Map<String, String>... options) {
        boolean exists = questions.stream().anyMatch(q ->
                key.equals(String.valueOf(q.get("key"))) || field.equals(String.valueOf(q.get("field"))));
        if (exists) return;
        Map<String, Object> q = new LinkedHashMap<>();
        q.put("key", key);
        q.put("field", field);
        q.put("question", question);
        q.put("hint", hint);
        q.put("optional", false);
        q.put("options", new ArrayList<>(List.of(options)));
        questions.add(q);
    }

    /** 去掉可能的 markdown 代码块包裹 */
    private String stripCodeFence(String raw) {
        if (raw == null) return "";
        String content = raw.trim();
        if (content.startsWith("```")) {
            int idx = content.indexOf('\n');
            if (idx > 0) content = content.substring(idx + 1);
        }
        if (content.endsWith("```")) content = content.substring(0, content.length() - 3);
        return content.trim();
    }

    /** 项目是否已有可承接 / 裂变的剧情基础：大纲（简介或大纲数据） + 分集，或承载大纲的项目剧本 */
    private boolean hasScriptBasis(Project project, List<Script> allScripts, boolean hasEpisodes) {
        boolean hasOutline = (project.getSynopsis() != null && !project.getSynopsis().isBlank())
                || (project.getOutlineJson() != null && !project.getOutlineJson().isBlank());
        return (hasOutline && hasEpisodes)
                || allScripts.stream().anyMatch(s -> s.getScope() == Script.Scope.PROJECT);
    }

    /** 渲染技能的任务提示词模板：支持少量变量，其余上下文由 buildProjectContext 统一注入 */
    private String renderSkillTemplate(ScriptSkill skill, Project project, String idea, String referenceText) {
        String template = skill.getPromptTemplate() == null ? "" : skill.getPromptTemplate();
        if (template.isBlank()) {
            template = "1. 结合项目设定与用户需求生成分集剧本，每集以「第N集：标题」开头；\n"
                    + "2. 每集约 800-1200 字，场景、动作与人物对白清晰，可直接用于分镜拆解。\n";
        }
        return template
                .replace("{{skillName}}", skill.getName() == null ? "" : skill.getName())
                .replace("{{projectName}}", project.getName() == null ? "" : project.getName())
                .replace("{{idea}}", idea == null ? "" : idea.trim())
                .replace("{{referenceText}}", referenceText == null ? "" : referenceText.trim())
                .replace("{{episodeCount}}", "3");
    }

    /**
     * 收集项目总纲、看点与设定库，作为 AI 创作上下文
     */
    private StringBuilder buildProjectContext(Project project) {
        Long projectId = project.getId();
        StringBuilder context = new StringBuilder();
        context.append("=== 项目信息 ===\n");
        context.append("项目名称：").append(project.getName()).append("\n");
        // 项目看点（画风页选择的受众/情绪/故事）——作为灵感生成与剧本创作的固定方向
        appendOutlook(context, "目标受众", project.getAudience());
        appendOutlook(context, "情绪基调", project.getEmotion());
        appendOutlook(context, "故事看点", project.getStory());

        if (project.getSynopsis() != null && !project.getSynopsis().isBlank()) {
            try {
                JsonNode synopsis = objectMapper.readTree(project.getSynopsis());
                context.append("\n=== 世界观 ===\n");
                context.append(getNodeText(synopsis, "worldview"));
                context.append("\n=== 势力关系 ===\n");
                context.append(getNodeText(synopsis, "factions"));
                context.append("\n=== 故事梗概 ===\n");
                context.append(getNodeText(synopsis, "storySynopsis"));
                context.append("\n=== 核心冲突 ===\n");
                context.append(getNodeText(synopsis, "coreConflict"));
            } catch (Exception e) {
                log.warn("Failed to parse synopsis JSON for project {}: {}", projectId, e.getMessage());
                context.append(project.getSynopsis());
            }
        }

        // 剧情大纲（结构化）：剧本创作、续写、裂变都以它为权威设定
        if (project.getOutlineJson() != null && !project.getOutlineJson().isBlank()) {
            try {
                JsonNode outline = objectMapper.readTree(project.getOutlineJson());
                context.append("\n=== 剧情大纲 ===\n");
                appendOutlook(context, "一句话故事", outline.path("logline").asText(""));
                JsonNode highlights = outline.path("highlights");
                if (highlights.isArray() && !highlights.isEmpty()) {
                    StringBuilder hs = new StringBuilder();
                    for (JsonNode h : highlights) {
                        String v = h.asText("").trim();
                        if (v.isEmpty()) continue;
                        if (!hs.isEmpty()) hs.append("、");
                        hs.append(v);
                    }
                    appendOutlook(context, "核心看点", hs.toString());
                }
                JsonNode world = outline.path("world");
                if (world.isArray() && !world.isEmpty()) {
                    context.append("\n--- 世界观 ---\n");
                    for (JsonNode w : world) {
                        String label = w.path("label").asText("").trim();
                        String value = w.path("value").asText("").trim();
                        if (label.isEmpty() && value.isEmpty()) continue;
                        context.append("- ").append(label.isEmpty() ? "维度" : label).append("：").append(value).append("\n");
                    }
                }
                JsonNode storyline = outline.path("storyline");
                String main = storyline.path("main").asText("").trim();
                if (!main.isEmpty()) {
                    context.append("\n--- 故事线 ---\n主线：").append(main).append("\n");
                }
                JsonNode stages = storyline.path("stages");
                if (stages.isArray()) {
                    for (JsonNode st : stages) {
                        String label = st.path("label").asText("").trim();
                        String desc = st.path("desc").asText("").trim();
                        if (label.isEmpty() && desc.isEmpty()) continue;
                        context.append("- ").append(label.isEmpty() ? "阶段" : label).append("：").append(desc).append("\n");
                    }
                }
            } catch (Exception e) {
                log.warn("Failed to parse outline JSON for project {}: {}", projectId, e.getMessage());
            }
        }

        // 收集设定库内容
        List<Setting> settings = settingRepository.findByProjectId(projectId);
        if (!settings.isEmpty()) {
            context.append("\n=== 设定库 ===\n");
            for (Setting s : settings) {
                context.append("[").append(s.getCategory()).append("] ").append(s.getName());
                if (s.getDescription() != null && !s.getDescription().isBlank()) {
                    context.append("：").append(s.getDescription());
                }
                context.append("\n");
            }
        }
        return context;
    }

    /**
     * 对外暴露创作上下文文本（供大纲生成等复用）
     */
    public String buildCreativeContext(Project project) {
        return buildProjectContext(project).toString();
    }

    private void appendOutlook(StringBuilder sb, String label, String value) {
        if (value != null && !value.isBlank()) {
            sb.append(label).append("：").append(value.trim()).append("\n");
        }
    }

    private String getNodeText(JsonNode parent, String field) {
        JsonNode node = parent.get(field);
        if (node == null) return "";
        if (node.isTextual()) return node.asText();
        return node.toPrettyString();
    }

    /**
     * 批量保存设定到项目设定库
     */
    @Transactional
    public List<Setting> batchSaveSettings(Long projectId, List<ScriptController.SettingItem> settingsList) {
        List<Setting> saved = new ArrayList<>();
        for (ScriptController.SettingItem item : settingsList) {
            Setting setting = Setting.builder()
                    .projectId(projectId)
                    .category(parseCategory(item.getCategory()))
                    .name(item.getName())
                    .description(item.getDescription() != null ? item.getDescription() : "")
                    .imagePrompt(item.getImagePrompt() != null ? item.getImagePrompt() : "")
                    .build();
            saved.add(settingRepository.save(setting));
        }
        log.info("Batch saved {} settings for project {}", saved.size(), projectId);
        return saved;
    }

    private Setting.Category parseCategory(String category) {
        return switch (category.toUpperCase()) {
            case "ROLE" -> Setting.Category.ROLE;
            case "SCENE" -> Setting.Category.SCENE;
            case "PROP" -> Setting.Category.PROP;
            default -> Setting.Category.OTHER;
        };
    }
}
