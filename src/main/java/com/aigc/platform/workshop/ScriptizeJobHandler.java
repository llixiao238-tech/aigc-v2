package com.aigc.platform.workshop;

import com.aigc.platform.shared.model.AdapterRegistry;
import com.aigc.platform.shared.model.ModelAdapter;
import com.aigc.platform.shared.model.ModelRequest;
import com.aigc.platform.shared.model.Modality;
import com.aigc.platform.shared.task.GenerationJob;
import com.aigc.platform.shared.task.JobHandler;
import com.aigc.platform.shared.task.JobType;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.ArrayList;
import java.util.List;

/**
 * AI 剧本化任务执行器
 *
 * 支持两种模式：
 * 1. 单集模式（episodeCount=1）：一次调用生成完整剧本
 * 2. 多集模式（episodeCount>1）：
 *    a. 第一步调用大模型生成集目大纲（JSON：每集标题+梗概）
 *    b. 第二步逐集调用大模型生成剧本正文
 *    c. 为每集创建 Episode + Script(scope=EPISODE) 实体
 *
 * 注意：不使用 @Transactional，因为多集模式下 LLM 调用耗时很长，
 * 长事务会导致 SQLite 锁问题。改用 TransactionTemplate 逐个保存。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class ScriptizeJobHandler implements JobHandler {

    private final ScriptRepository scriptRepository;
    private final EpisodeRepository episodeRepository;
    private final AdapterRegistry adapterRegistry;
    private final ObjectMapper objectMapper;
    private final TransactionTemplate transactionTemplate;
    private final ProjectRepository projectRepository;
    private final ScriptVersionService scriptVersionService;

    @Override
    public JobType getJobType() {
        return JobType.SCRIPTIZE;
    }

    @Override
    public String execute(GenerationJob job) {
        try {
            String rawInput = job.getInput();
            log.info("Scriptize job {} raw input: {}", job.getId(), rawInput);

            JsonNode input = objectMapper.readTree(rawInput);
            Long projectId = input.get("projectId").asLong();
            String prompt = input.has("prompt") ? input.get("prompt").asText() : "";
            String fileContent = input.has("fileContent") ? input.get("fileContent").asText() : "";
            int episodeCount = input.has("episodeCount") ? input.get("episodeCount").asInt(1) : 1;
            int startEpisodeNo = input.has("startEpisodeNo") ? input.get("startEpisodeNo").asInt(1) : 1;
            boolean syncEpisodes = input.has("syncEpisodes") ? input.get("syncEpisodes").asBoolean(true) : true;
            String wordCountRange = input.has("wordCountRange") ? input.get("wordCountRange").asText() : "";

            // 项目看点（画风页选择的目标受众 / 情绪 / 故事），拼进各阶段生成提示词
            String outlookText = buildOutlookText(projectId);

            // 构建源文本（文件内容优先，否则用 prompt）
            String sourceText = (fileContent != null && !fileContent.isBlank())
                    ? fileContent : prompt;

            log.info("Scriptize: projectId={}, episodeCount={}, wordRange={}, sourceLen={}, fileContentLen={}",
                    projectId, episodeCount, wordCountRange, sourceText.length(),
                    fileContent != null ? fileContent.length() : 0);

            if (episodeCount <= 1) {
                log.info("Scriptize: single episode mode");
                return generateSingleEpisode(job, projectId, sourceText, prompt, startEpisodeNo, wordCountRange, syncEpisodes, outlookText);
            } else {
                log.info("Scriptize: multi-episode mode ({} episodes, syncEpisodes={})", episodeCount, syncEpisodes);
                return generateMultipleEpisodes(job, projectId, sourceText, episodeCount, startEpisodeNo, wordCountRange, syncEpisodes, outlookText);
            }

        } catch (Exception e) {
            log.error("Scriptize job {} failed: {}", job.getId(), e.getMessage(), e);
            throw new RuntimeException("Failed to execute scriptize: " + e.getMessage(), e);
        }
    }

    /**
     * 单集模式：一次调用生成项目级剧本
     */
    private String generateSingleEpisode(GenerationJob job, Long projectId, String sourceText,
                                          String userPrompt, int startEpisodeNo, String wordCountRange,
                                          boolean syncEpisodes, String outlookText) {
        String fullPrompt = buildSingleEpisodePrompt(sourceText, userPrompt, wordCountRange, outlookText);

        ModelAdapter adapter = adapterRegistry.getAdapter(Modality.TEXT);
        ModelRequest request = ModelRequest.builder()
                .modality(Modality.TEXT)
                .prompt(fullPrompt)
                .scene("SCRIPTIZE")
                .jobId(job.getId())
                .build();

        log.info("Scriptize: calling LLM for single episode (promptLen={})", fullPrompt.length());
        var response = adapter.invoke(request);
        String content = response.getContent();
        log.info("Scriptize: LLM returned content (len={})", content.length());

        // 从内容首行提取标题（取前30字作为标题）
        String title = extractTitle(content);

        final String finalTitle = title;
        final String finalContent = content;
        final boolean finalSyncEpisodes = syncEpisodes;

        final Script savedScript = transactionTemplate.execute(status -> {
            // 如果同步生成剧集，先创建 Episode
            Long episodeId = null;
            if (finalSyncEpisodes) {
                int sortOrder = (int) episodeRepository.countByProjectId(projectId);
                Episode episode = Episode.builder()
                        .projectId(projectId)
                        .name("第" + startEpisodeNo + "集：" + finalTitle)
                        .status(Episode.Status.PLANNING)
                        .sortOrder(sortOrder)
                        .build();
                episode = episodeRepository.save(episode);
                episodeId = episode.getId();
            }

            Script script = Script.builder()
                    .projectId(projectId)
                    .episodeId(episodeId)
                    .scope(finalSyncEpisodes ? Script.Scope.EPISODE : Script.Scope.PROJECT)
                    .episodeNo(startEpisodeNo)
                    .title(finalTitle)
                    .content(finalContent)
                    .source(Script.Source.AI_SCRIPTIZE)
                    .build();
            final Script persistedScript = scriptRepository.save(script);
            scriptVersionService.snapshot(persistedScript, ScriptVersion.Source.AGENT_CREATE);

            // 关联剧本到分集
            if (finalSyncEpisodes && episodeId != null) {
                final Long epId = episodeId;
                episodeRepository.findById(epId).ifPresent(ep -> {
                    ep.setScriptId(persistedScript.getId());
                    episodeRepository.save(ep);
                });
            }

            return persistedScript;
        });
        log.info("Single episode script saved (id={}, episodeNo={}, syncEpisodes={}) for project {}",
                savedScript.getId(), startEpisodeNo, syncEpisodes, projectId);
        return content;
    }

    /**
     * 多集模式：先生成大纲，再逐集生成剧本
     */
    private String generateMultipleEpisodes(GenerationJob job, Long projectId, String sourceText,
                                             int episodeCount, int startEpisodeNo, String wordCountRange,
                                             boolean syncEpisodes, String outlookText) {
        // 幂等保护：清理之前可能由失败重试创建的残留数据
        int endEpisodeNo = startEpisodeNo + episodeCount;
        List<Script> existing = scriptRepository.findByEpisodeNoRange(projectId, startEpisodeNo, endEpisodeNo, Script.Scope.EPISODE);
        if (!existing.isEmpty()) {
            log.warn("Scriptize: found {} existing scripts in episodeNo range [{}-{}), cleaning up",
                    existing.size(), startEpisodeNo, endEpisodeNo);
            transactionTemplate.executeWithoutResult(status -> {
                for (Script s : existing) {
                    scriptRepository.delete(s);
                    // 同时清理关联的 Episode
                    if (s.getEpisodeId() != null) {
                        episodeRepository.findById(s.getEpisodeId()).ifPresent(episodeRepository::delete);
                    }
                }
            });
        }

        // Step 1: 生成集目大纲
        String outlinePrompt = buildOutlinePrompt(sourceText, episodeCount, wordCountRange, outlookText);

        ModelAdapter adapter = adapterRegistry.getAdapter(Modality.TEXT);
        ModelRequest outlineRequest = ModelRequest.builder()
                .modality(Modality.TEXT)
                .prompt(outlinePrompt)
                .scene("SCRIPTIZE_OUTLINE")
                .jobId(job.getId())
                .build();

        log.info("Scriptize: calling LLM for outline (episodeCount={})", episodeCount);
        var outlineResponse = adapter.invoke(outlineRequest);
        String outlineJson = outlineResponse.getContent();
        log.info("Scriptize: outline LLM response (len={}, first200={})",
                outlineJson.length(), outlineJson.substring(0, Math.min(200, outlineJson.length())));

        // 解析大纲 JSON
        List<EpisodeOutline> outlines = parseOutline(outlineJson, episodeCount);
        log.info("Scriptize: parsed {} episodes from outline", outlines.size());

        // 强制对齐集数：LLM 返回的集数可能与预期不符，截断或补齐
        if (outlines.size() > episodeCount) {
            log.warn("Scriptize: LLM returned {} episodes, trimming to {}", outlines.size(), episodeCount);
            outlines = outlines.subList(0, episodeCount);
        } else if (outlines.size() < episodeCount) {
            log.warn("Scriptize: LLM returned {} episodes, padding to {}", outlines.size(), episodeCount);
            for (int i = outlines.size(); i < episodeCount; i++) {
                outlines.add(new EpisodeOutline("第" + (i + 1) + "集", ""));
            }
        }

        // Step 2: 逐集生成剧本
        List<String> generatedTitles = new ArrayList<>();
        int sortOrder = transactionTemplate.execute(status ->
                (int) episodeRepository.countByProjectId(projectId));

        for (int i = 0; i < outlines.size(); i++) {
            EpisodeOutline outline = outlines.get(i);
            log.info("Scriptize: generating episode {}/{}: {}", i + 1, outlines.size(), outline.title());

            // 生成该集剧本
            String episodePrompt = buildEpisodePrompt(sourceText, outline, i + 1, outlines.size(), wordCountRange, outlookText);

            ModelRequest episodeRequest = ModelRequest.builder()
                    .modality(Modality.TEXT)
                    .prompt(episodePrompt)
                    .scene("SCRIPTIZE_EPISODE")
                    .jobId(job.getId())
                    .build();

            log.info("Scriptize: calling LLM for episode {} (promptLen={})", i + 1, episodePrompt.length());
            var episodeResponse = adapter.invoke(episodeRequest);
            String content = episodeResponse.getContent();
            log.info("Scriptize: episode {} LLM returned (len={})", i + 1, content.length());

            // 创建 Episode + Script 实体（小事务保存）
            final int currentSortOrder = sortOrder + i;
            final int currentEpisodeNo = startEpisodeNo + i;
            final String currentTitle = outline.title();
            final String currentContent = content;
            final int episodeIndex = i + 1;
            final boolean finalSyncEpisodes = syncEpisodes;

            transactionTemplate.executeWithoutResult(status -> {
                // 如果同步生成剧集，先创建 Episode
                Long episodeId = null;
                if (finalSyncEpisodes) {
                    Episode episode = Episode.builder()
                            .projectId(projectId)
                            .name("第" + currentEpisodeNo + "集：" + currentTitle)
                            .status(Episode.Status.PLANNING)
                            .sortOrder(currentSortOrder)
                            .build();
                    episode = episodeRepository.save(episode);
                    episodeId = episode.getId();
                }

                // 创建 Script
                Script script = Script.builder()
                        .projectId(projectId)
                        .episodeId(episodeId)
                        .scope(finalSyncEpisodes ? Script.Scope.EPISODE : Script.Scope.PROJECT)
                        .episodeNo(currentEpisodeNo)
                        .title(currentTitle)
                        .content(currentContent)
                        .source(Script.Source.AI_SCRIPTIZE)
                        .build();
                final Script savedScript = scriptRepository.save(script);
                scriptVersionService.snapshot(savedScript, ScriptVersion.Source.AGENT_CREATE);

                // 关联剧本到分集
                if (finalSyncEpisodes && episodeId != null) {
                    final Long epId = episodeId;
                    episodeRepository.findById(epId).ifPresent(ep -> {
                        ep.setScriptId(savedScript.getId());
                        episodeRepository.save(ep);
                    });
                }

                log.info("Scriptize: saved episode {} (episodeNo={}, syncEpisodes={}) script (id={})",
                        episodeIndex, currentEpisodeNo, finalSyncEpisodes, savedScript.getId());
            });

            generatedTitles.add(outline.title());
        }

        String result = String.format("已生成 %d 集剧本: %s", generatedTitles.size(), String.join(", ", generatedTitles));
        log.info("Scriptize: multiple episodes completed for project {}: {}", projectId, result);
        return result;
    }

    /**
     * 汇总项目看点（目标受众 / 情绪 / 故事），供各阶段生成提示词复用
     */
    private String buildOutlookText(Long projectId) {
        Project project = projectRepository.findById(projectId).orElse(null);
        if (project == null) return "";
        StringBuilder sb = new StringBuilder();
        if (project.getAudience() != null && !project.getAudience().isBlank()) {
            sb.append("目标受众：").append(project.getAudience().trim()).append("\n");
        }
        if (project.getEmotion() != null && !project.getEmotion().isBlank()) {
            sb.append("情绪基调：").append(project.getEmotion().trim()).append("\n");
        }
        if (project.getStory() != null && !project.getStory().isBlank()) {
            sb.append("故事看点：").append(project.getStory().trim()).append("\n");
        }
        if (sb.length() == 0) return "";
        return "【项目看点】（创作需贴合）\n" + sb;
    }

    /**
     * 构建单集剧本的提示词
     */
    private String buildSingleEpisodePrompt(String sourceText, String userPrompt, String wordCountRange, String outlookText) {
        StringBuilder sb = new StringBuilder();
        if (sourceText != null && !sourceText.isBlank()) {
            sb.append("以下是故事素材内容：\n\n").append(sourceText).append("\n\n");
        }
        if (userPrompt != null && !userPrompt.isBlank()) {
            sb.append("附加要求：").append(userPrompt).append("\n\n");
        }
        if (outlookText != null && !outlookText.isBlank()) {
            sb.append(outlookText).append("\n\n");
        }
        if (wordCountRange != null && !wordCountRange.isBlank()) {
            sb.append("字数要求：约 ").append(wordCountRange).append(" 字。\n");
        }
        sb.append("请根据以上素材创作剧本。");
        return sb.toString();
    }

    /**
     * 构建集目大纲的提示词
     */
    private String buildOutlinePrompt(String sourceText, int episodeCount, String wordCountRange, String outlookText) {
        StringBuilder sb = new StringBuilder();
        sb.append("以下是故事素材内容：\n\n").append(sourceText).append("\n\n");
        if (outlookText != null && !outlookText.isBlank()) {
            sb.append(outlookText).append("\n\n");
        }
        sb.append("请将以上内容严格分为 ").append(episodeCount).append(" 集。\n");
        sb.append("【重要】必须恰好生成 ").append(episodeCount).append(" 集，不能多也不能少。\n");
        if (wordCountRange != null && !wordCountRange.isBlank()) {
            sb.append("每集约 ").append(wordCountRange).append(" 字。\n");
        }
        sb.append("请根据内容量合理分配每集的情节，但集数必须严格等于 ").append(episodeCount).append("。\n");
        sb.append("请严格返回以下 JSON 格式（不要包含 markdown 代码块标记，直接返回纯 JSON）：\n");
        sb.append("{\"episodes\":[{\"title\":\"集标题（不含第X集前缀）\",\"synopsis\":\"本集梗概和关键情节\"}]}");
        return sb.toString();
    }

    /**
     * 构建单集生成的提示词
     */
    private String buildEpisodePrompt(String sourceText, EpisodeOutline outline,
                                       int currentEpisode, int totalEpisodes, String wordCountRange, String outlookText) {
        StringBuilder sb = new StringBuilder();
        sb.append("故事素材：\n").append(sourceText, 0, Math.min(sourceText.length(), 2000)).append("\n\n");
        sb.append("本集为第 ").append(currentEpisode).append(" 集（共 ").append(totalEpisodes).append(" 集）。\n");
        sb.append("本集标题：").append(outline.title()).append("\n");
        sb.append("本集梗概：").append(outline.synopsis()).append("\n\n");
        if (outlookText != null && !outlookText.isBlank()) {
            sb.append(outlookText).append("\n\n");
        }
        if (wordCountRange != null && !wordCountRange.isBlank()) {
            sb.append("字数要求：约 ").append(wordCountRange).append(" 字。\n");
        }
        sb.append("请根据以上信息创作本集剧本正文，保持与前后集的连贯性。");
        return sb.toString();
    }

    /**
     * 解析大模型返回的大纲 JSON
     */
    private List<EpisodeOutline> parseOutline(String json, int expectedCount) {
        try {
            // 清理可能的 markdown 代码块标记
            String cleaned = json.trim();
            if (cleaned.startsWith("```")) {
                int firstNewline = cleaned.indexOf('\n');
                if (firstNewline > 0) cleaned = cleaned.substring(firstNewline + 1);
            }
            if (cleaned.endsWith("```")) {
                cleaned = cleaned.substring(0, cleaned.length() - 3);
            }
            cleaned = cleaned.trim();

            log.info("Scriptize: parsing outline JSON: {}", cleaned.substring(0, Math.min(500, cleaned.length())));

            JsonNode root = objectMapper.readTree(cleaned);
            JsonNode episodesNode = root.path("episodes");
            List<EpisodeOutline> result = new ArrayList<>();

            if (episodesNode.isArray()) {
                for (JsonNode ep : episodesNode) {
                    String title = ep.path("title").asText("第" + (result.size() + 1) + "集");
                    String synopsis = ep.path("synopsis").asText("");
                    result.add(new EpisodeOutline(title, synopsis));
                }
            }

            if (result.isEmpty()) {
                log.warn("Scriptize: outline parsing returned empty, creating fallback for {} episodes", expectedCount);
                for (int i = 0; i < expectedCount; i++) {
                    result.add(new EpisodeOutline("第" + (i + 1) + "集", ""));
                }
            }

            log.info("Scriptize: parsed {} episodes from outline", result.size());
            return result;
        } catch (Exception e) {
            log.warn("Scriptize: failed to parse outline JSON: {}", e.getMessage());
            List<EpisodeOutline> fallback = new ArrayList<>();
            for (int i = 0; i < expectedCount; i++) {
                fallback.add(new EpisodeOutline("第" + (i + 1) + "集", ""));
            }
            return fallback;
        }
    }

    /**
     * 集目大纲内部结构
     */
    private record EpisodeOutline(String title, String synopsis) {}

    /**
     * 从剧本内容首行提取标题（去除"第X集"前缀，取前30字）
     */
    private String extractTitle(String content) {
        if (content == null || content.isBlank()) return "未命名";
        String firstLine = content.lines().findFirst().orElse("").trim();
        // 去掉可能的"第X集"前缀
        firstLine = firstLine.replaceAll("^第\\d+集[：:]*\\s*", "");
        if (firstLine.length() > 30) firstLine = firstLine.substring(0, 30);
        return firstLine.isEmpty() ? "未命名" : firstLine;
    }

    @Override
    public boolean isRetryable() {
        return false; // 批量创建实体，不可重试
    }

    @Override
    public long getTimeoutMs() {
        return 600_000; // 多集生成可能耗时较长，给 10 分钟
    }
}
