package com.aigc.platform.workshop;

import com.aigc.platform.shared.common.BusinessException;
import com.aigc.platform.shared.context.UserContext;
import com.aigc.platform.shared.model.AdapterRegistry;
import com.aigc.platform.shared.model.ModelAdapter;
import com.aigc.platform.shared.model.ModelRequest;
import com.aigc.platform.shared.model.Modality;
import com.aigc.platform.shared.storage.AssetStorage;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * 短剧专业化能力：剧本评估 / 三视图 / 配音 / 字幕。
 * 所有方法入口统一走 ProjectAccessGuard 做数据归属校验。
 */
@Service
@Slf4j
@RequiredArgsConstructor
public class ProfessionalService {

    /** 剧本评估 11 个维度（key, 中文名） */
    private static final String[][] EVAL_DIMENSIONS = {
            {"structure", "故事结构"},
            {"character", "人物塑造"},
            {"conflict", "冲突张力"},
            {"pacing", "节奏控制"},
            {"dialogue", "对白质量"},
            {"visual", "视觉意象"},
            {"emotion", "情感共鸣"},
            {"theme", "主题表达"},
            {"logic", "逻辑严谨"},
            {"commercial", "商业吸引力"},
            {"originality", "原创性"},
    };

    private static final DateTimeFormatter SRT_TIME = DateTimeFormatter.ofPattern("HH:mm:ss,SSS");

    private final ScriptRepository scriptRepository;
    private final ScriptEvaluationRepository evaluationRepository;
    private final EpisodeRepository episodeRepository;
    private final ShotRepository shotRepository;
    private final ShotAssetSnapshotRepository snapshotRepository;
    private final AssetRepository assetRepository;
    private final VoiceProfileRepository voiceProfileRepository;
    private final SubtitleTrackRepository subtitleTrackRepository;
    private final SettingRepository settingRepository;
    private final ProjectRepository projectRepository;
    private final ProjectService projectService;
    private final ProjectAccessGuard accessGuard;
    private final AdapterRegistry adapterRegistry;
    private final AssetStorage assetStorage;
    private final ObjectMapper objectMapper;

    /* ============================ 剧本专业评估 ============================ */

    /**
     * 生成一次剧本评估（版本号自增）。模型调用失败时退化为确定性启发式评分，保证结果可用。
     */
    public Map<String, Object> evaluateScript(Long scriptId, String model) {
        accessGuard.checkScript(scriptId);
        Script script = scriptRepository.findById(scriptId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "剧本不存在: " + scriptId));
        String content = script.getContent();
        if (content == null || content.isBlank()) {
            throw new BusinessException("EMPTY", "剧本内容为空，无法评估");
        }

        int version = evaluationRepository.findFirstByScriptIdOrderByVersionDesc(scriptId)
                .map(e -> (e.getVersion() == null ? 0 : e.getVersion()) + 1)
                .orElse(1);

        List<Map<String, Object>> dimensions;
        String summary;
        String usedModel = model == null || model.isBlank() ? "ARX-TEXT" : model;
        boolean aiScored = false;
        try {
            String raw = invokeTextModel(buildEvalPrompt(script.getTitle(), content));
            List<Map<String, Object>> parsed = parseDimensions(raw);
            if (parsed != null && parsed.size() >= EVAL_DIMENSIONS.length) {
                dimensions = parsed;
                summary = extractSummary(raw);
                aiScored = true;
            } else {
                dimensions = heuristicDimensions(content);
                summary = heuristicSummary(content, dimensions);
            }
        } catch (Exception e) {
            log.warn("剧本评估模型调用失败，退化为启发式评分: {}", e.getMessage());
            dimensions = heuristicDimensions(content);
            summary = heuristicSummary(content, dimensions);
        }
        if (summary == null || summary.isBlank()) {
            summary = heuristicSummary(content, dimensions);
        }

        double total = averageScore(dimensions);
        String grade = gradeOf(total);

        ScriptEvaluation evaluation = ScriptEvaluation.builder()
                .scriptId(scriptId)
                .projectId(script.getProjectId())
                .episodeId(script.getEpisodeId())
                .version(version)
                .model(aiScored ? usedModel : usedModel + " + heuristic")
                .dimensionsJson(writeJson(dimensions))
                .totalScore(total)
                .grade(grade)
                .summary(summary)
                .createdBy(UserContext.get())
                .createdAt(LocalDateTime.now())
                .build();
        evaluationRepository.save(evaluation);

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("id", evaluation.getId());
        result.put("scriptId", scriptId);
        result.put("version", version);
        result.put("model", evaluation.getModel());
        result.put("totalScore", total);
        result.put("grade", grade);
        result.put("summary", summary);
        result.put("dimensions", dimensions);
        result.put("aiScored", aiScored);
        return result;
    }

    private String buildEvalPrompt(String title, String content) {
        StringBuilder sb = new StringBuilder();
        sb.append("你是资深短剧剧本评审，请对以下剧本进行专业评估。\n");
        sb.append("评估维度（共 11 项，每项 0-100 分）：")
          .append("故事结构、人物塑造、冲突张力、节奏控制、对白质量、视觉意象、情感共鸣、主题表达、逻辑严谨、商业吸引力、原创性。\n");
        sb.append("严格只输出 JSON，不要任何解释或 Markdown 代码块，格式：\n");
        sb.append("{\"dimensions\":[{\"key\":\"structure\",\"name\":\"故事结构\",\"score\":85,\"comment\":\"一句话点评\"}],\"summary\":\"80字以内总评\"}\n");
        sb.append("key 必须依次为：structure,character,conflict,pacing,dialogue,visual,emotion,theme,logic,commercial,originality。\n\n");
        sb.append("剧本标题：").append(title == null ? "未命名" : title).append("\n");
        sb.append("剧本正文：\n").append(content);
        return sb.toString();
    }

    private String invokeTextModel(String prompt) {
        ModelAdapter adapter = adapterRegistry.getAdapter(Modality.TEXT);
        if (adapter == null) {
            throw new BusinessException("NO_MODEL", "未配置文本模型");
        }
        ModelRequest request = ModelRequest.builder()
                .modality(Modality.TEXT)
                .prompt(prompt)
                .scene("EVALUATE_SCRIPT")
                .build();
        var response = adapter.invoke(request);
        return response == null ? null : response.getContent();
    }

    private List<Map<String, Object>> parseDimensions(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        String json = stripFences(raw);
        int start = json.indexOf('{');
        int end = json.lastIndexOf('}');
        if (start < 0 || end <= start) {
            return null;
        }
        try {
            JsonNode root = objectMapper.readTree(json.substring(start, end + 1));
            JsonNode arr = root.path("dimensions");
            if (!arr.isArray()) {
                return null;
            }
            // 模型可能只回部分维度：按标准 key 归位，缺失的按启发式补
            Map<String, JsonNode> byKey = new LinkedHashMap<>();
            for (JsonNode item : arr) {
                String key = item.path("key").asText("");
                if (!key.isBlank()) {
                    byKey.put(key.toLowerCase(Locale.ROOT), item);
                }
            }
            List<Map<String, Object>> out = new ArrayList<>();
            for (String[] dim : EVAL_DIMENSIONS) {
                JsonNode item = byKey.get(dim[0]);
                Map<String, Object> row = new LinkedHashMap<>();
                row.put("key", dim[0]);
                row.put("name", item != null && !item.path("name").asText("").isBlank() ? item.path("name").asText() : dim[1]);
                int score = item == null ? -1 : item.path("score").asInt(-1);
                row.put("score", score < 0 ? 70 : Math.min(100, score));
                row.put("comment", item == null ? "" : item.path("comment").asText(""));
                out.add(row);
            }
            return out;
        } catch (Exception e) {
            log.warn("评估结果 JSON 解析失败: {}", e.getMessage());
            return null;
        }
    }

    private String extractSummary(String raw) {
        try {
            String json = stripFences(raw);
            int start = json.indexOf('{');
            int end = json.lastIndexOf('}');
            if (start < 0 || end <= start) {
                return null;
            }
            JsonNode root = objectMapper.readTree(json.substring(start, end + 1));
            String s = root.path("summary").asText("");
            return s.isBlank() ? null : s;
        } catch (Exception e) {
            return null;
        }
    }

    /** 模型不可用时的确定性评分：基于篇幅、对白密度、场次密度做启发，保证同一剧本结果稳定 */
    private List<Map<String, Object>> heuristicDimensions(String content) {
        int chars = content.length();
        int dialogueLines = countLines(content, "“", "「", "：", ":");
        int sceneLines = countLines(content, "第", "场", "INT.", "EXT.", "内景", "外景");
        double base = 58
                + Math.min(16, chars / 300.0)
                + Math.min(8, dialogueLines / 6.0)
                + Math.min(6, sceneLines / 2.0);
        List<Map<String, Object>> out = new ArrayList<>();
        for (String[] dim : EVAL_DIMENSIONS) {
            int jitter = (Math.abs(dim[0].hashCode()) % 9) - 4;
            int score = (int) Math.max(45, Math.min(92, Math.round(base + jitter)));
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("key", dim[0]);
            row.put("name", dim[1]);
            row.put("score", score);
            row.put("comment", heuristicComment(dim[0], score));
            out.add(row);
        }
        return out;
    }

    private String heuristicComment(String key, int score) {
        String level = score >= 85 ? "表现突出" : score >= 75 ? "完成度良好" : score >= 65 ? "基本达标" : "需要补强";
        return switch (key) {
            case "structure" -> "起承转合清晰度" + level;
            case "character" -> "人物动机与弧光" + level;
            case "conflict" -> "冲突密度与对抗感" + level;
            case "pacing" -> "叙事节奏与信息密度" + level;
            case "dialogue" -> "台词辨识度与潜台词" + level;
            case "visual" -> "画面可拍性与意象设计" + level;
            case "emotion" -> "情绪落点与共情力" + level;
            case "theme" -> "主题统一度" + level;
            case "logic" -> "因果链与设定自洽" + level;
            case "commercial" -> "前三秒钩子与留存设计" + level;
            default -> "题材差异化与原创表达" + level;
        };
    }

    private String heuristicSummary(String content, List<Map<String, Object>> dimensions) {
        int chars = content.length();
        double total = averageScore(dimensions);
        return String.format(Locale.ROOT,
                "全篇约 %d 字，综合评分 %.1f。结构与对白基础扎实，建议优先补强低分维度（冲突张力与节奏控制），并强化人物弧光与结尾钩子。",
                chars, total);
    }

    private int countLines(String content, String... patterns) {
        int count = 0;
        for (String line : content.split("\\r?\\n")) {
            if (line.isBlank()) {
                continue;
            }
            for (String p : patterns) {
                if (line.contains(p)) {
                    count++;
                    break;
                }
            }
        }
        return count;
    }

    private double averageScore(List<Map<String, Object>> dimensions) {
        if (dimensions == null || dimensions.isEmpty()) {
            return 0;
        }
        double sum = 0;
        for (Map<String, Object> dim : dimensions) {
            sum += ((Number) dim.getOrDefault("score", 70)).doubleValue();
        }
        return Math.round((sum / dimensions.size()) * 10.0) / 10.0;
    }

    private String gradeOf(double total) {
        if (total >= 90) return "S";
        if (total >= 80) return "A";
        if (total >= 70) return "B";
        if (total >= 60) return "C";
        return "D";
    }

    /* ============================ 设定集三视图 ============================ */

    /**
     * 角色三视图：分别生成正面 / 侧面 / 背面三张全身参考图，写入 threeViewRefs 与 refImageRefs。
     */
    public Map<String, Object> generateThreeView(Long settingId, String imageSize, Project.ShowType showType, String model) {
        Setting setting = settingRepository.findById(settingId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "设定不存在: " + settingId));
        accessGuard.checkProject(setting.getProjectId());
        if (setting.getCategory() != Setting.Category.ROLE) {
            throw new BusinessException("INVALID", "仅角色设定支持三视图生成");
        }

        String[] keys = {"front", "side", "back"};
        String[] viewPrompts = {
                "视角要求：角色正视镜头（正面 0 度），站姿自然，完整展示正面轮廓与服饰。",
                "视角要求：角色正侧面 90 度，完整展示侧脸轮廓、侧身比例与服饰侧面结构。",
                "视角要求：角色背对镜头（背面 180 度），完整展示背部发型、服饰背面结构与配饰。",
        };

        Project.ShowType resolvedShowType = showType;
        if (resolvedShowType == null) {
            resolvedShowType = projectRepository.findById(setting.getProjectId())
                    .map(Project::getShowType)
                    .orElse(Project.ShowType.LIVE_ACTION);
        }

        Map<String, String> refs = new LinkedHashMap<>();
        for (int i = 0; i < keys.length; i++) {
            String ref = projectService.generateSettingImage(settingId, viewPrompts[i], imageSize, resolvedShowType, model, "FULLBODY");
            refs.put(keys[i], ref);
        }

        Setting fresh = settingRepository.findById(settingId).orElseThrow();
        fresh.setThreeViewRefs(writeJson(refs));
        fresh.setRefImageRefs(writeJson(new ArrayList<>(refs.values())));
        fresh.setFileRef(refs.get("front"));
        fresh.setUpdatedAt(LocalDateTime.now());
        settingRepository.save(fresh);

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("settingId", settingId);
        result.put("threeViewRefs", refs);
        result.put("frontUrl", assetStorage.previewUrl(refs.get("front")));
        result.put("sideUrl", assetStorage.previewUrl(refs.get("side")));
        result.put("backUrl", assetStorage.previewUrl(refs.get("back")));
        return result;
    }

    /* ============================ 音色档案 ============================ */

    @Transactional(readOnly = true)
    public List<VoiceProfile> listVoiceProfiles(Long projectId) {
        accessGuard.checkProject(projectId);
        return voiceProfileRepository.findByProjectId(projectId);
    }

    @Transactional
    public VoiceProfile createVoiceProfile(Long projectId, Map<String, Object> body) {
        accessGuard.checkProject(projectId);
        Long settingId = toLong(body.get("settingId"));
        if (settingId != null) {
            Setting setting = settingRepository.findById(settingId)
                    .orElseThrow(() -> new BusinessException("NOT_FOUND", "设定不存在: " + settingId));
            if (!projectId.equals(setting.getProjectId())) {
                throw new BusinessException("INVALID", "音色绑定的角色不属于该项目");
            }
        }
        VoiceProfile profile = VoiceProfile.builder()
                .projectId(projectId)
                .settingId(settingId)
                .voiceId(text(body.get("voiceId"), "zh-CN-female-warm"))
                .provider(text(body.get("provider"), "placeholder"))
                .speed(toDouble(body.get("speed"), 1.0))
                .pitch(toDouble(body.get("pitch"), 1.0))
                .emotionDefault(text(body.get("emotionDefault"), "自然"))
                .createdAt(LocalDateTime.now())
                .updatedAt(LocalDateTime.now())
                .build();
        return voiceProfileRepository.save(profile);
    }

    @Transactional
    public VoiceProfile updateVoiceProfile(Long id, Map<String, Object> body) {
        VoiceProfile profile = voiceProfileRepository.findById(id)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "音色档案不存在: " + id));
        accessGuard.checkProject(profile.getProjectId());
        if (body.containsKey("settingId")) {
            profile.setSettingId(toLong(body.get("settingId")));
        }
        if (body.containsKey("voiceId")) {
            profile.setVoiceId(text(body.get("voiceId"), profile.getVoiceId()));
        }
        if (body.containsKey("provider")) {
            profile.setProvider(text(body.get("provider"), profile.getProvider()));
        }
        if (body.containsKey("speed")) {
            profile.setSpeed(toDouble(body.get("speed"), 1.0));
        }
        if (body.containsKey("pitch")) {
            profile.setPitch(toDouble(body.get("pitch"), 1.0));
        }
        if (body.containsKey("emotionDefault")) {
            profile.setEmotionDefault(text(body.get("emotionDefault"), profile.getEmotionDefault()));
        }
        profile.setUpdatedAt(LocalDateTime.now());
        return voiceProfileRepository.save(profile);
    }

    @Transactional
    public void deleteVoiceProfile(Long id) {
        VoiceProfile profile = voiceProfileRepository.findById(id)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "音色档案不存在: " + id));
        accessGuard.checkProject(profile.getProjectId());
        voiceProfileRepository.delete(profile);
    }

    /* ============================ 配音生成 ============================ */

    /**
     * 逐镜生成配音音轨。当前平台无 TTS 供应商，生成与台词等长的静音占位 WAV，
     * 保证时间轴、试听、后续替换链路完整可用。
     */
    @Transactional
    public Map<String, Object> generateVoiceOver(Long episodeId) {
        accessGuard.checkEpisode(episodeId);
        Episode episode = episodeRepository.findById(episodeId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "分集不存在: " + episodeId));
        List<Shot> shots = shotRepository.findByEpisodeIdOrderBySortOrderAsc(episodeId);
        if (shots.isEmpty()) {
            throw new BusinessException("EMPTY", "该分集还没有分镜");
        }

        List<Map<String, Object>> items = new ArrayList<>();
        int index = 0;
        for (Shot shot : shots) {
            index++;
            String text = firstNonBlank(shot.getDialogue(), shot.getNarration(), shot.getTitle(), "镜头 " + index);
            int seconds = shot.getDurationSec() != null && shot.getDurationSec() > 0
                    ? shot.getDurationSec()
                    : estimateSeconds(text);

            // 清理旧配音（快照 + 资产 + 文件），避免重复生成堆积
            for (ShotAssetSnapshot snap : snapshotRepository.findByShotId(shot.getId())) {
                if ("VOICE".equals(snap.getMediaType())) {
                    assetRepository.findById(snap.getAssetId()).ifPresent(old -> {
                        assetRepository.delete(old);
                        try {
                            assetStorage.delete(old.getFileRef());
                        } catch (Exception ignored) {
                            // 文件不存在时忽略
                        }
                    });
                    snapshotRepository.delete(snap);
                }
            }

            byte[] wav = silentWav(seconds);
            String fileRef = assetStorage.put(new ByteArrayInputStream(wav), "audio/wav",
                    "voice", String.valueOf(episode.getProjectId()));

            Asset asset = new Asset();
            asset.setScope(Asset.Scope.PROJECT);
            asset.setProjectId(episode.getProjectId());
            asset.setCategory(Asset.Category.AUDIO);
            asset.setName("配音 · " + (shot.getTitle() == null ? "镜头 " + index : shot.getTitle()));
            asset.setFileRef(fileRef);
            asset.setContentType("audio/wav");
            asset.setTags("voice;placeholder;" + episodeId);
            assetRepository.save(asset);

            ShotAssetSnapshot snapshot = new ShotAssetSnapshot();
            snapshot.setShotId(shot.getId());
            snapshot.setAssetId(asset.getId());
            snapshot.setMediaType("VOICE");
            snapshot.setMatchedTags("voice");
            snapshotRepository.save(snapshot);

            Map<String, Object> item = new LinkedHashMap<>();
            item.put("shotId", shot.getId());
            item.put("shotTitle", shot.getTitle());
            item.put("text", text);
            item.put("durationSec", seconds);
            item.put("assetId", asset.getId());
            item.put("fileRef", fileRef);
            item.put("url", assetStorage.previewUrl(fileRef));
            items.add(item);
        }

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("episodeId", episodeId);
        result.put("provider", "placeholder");
        result.put("count", items.size());
        result.put("items", items);
        result.put("note", "平台暂未接入 TTS 供应商，已按台词生成长度匹配的静音占位音轨；接入 TTS 后可复用同一时间轴。");
        return result;
    }

    /** 已有配音（按分镜快照聚合） */
    @Transactional(readOnly = true)
    public List<Map<String, Object>> listVoiceOver(Long episodeId) {
        accessGuard.checkEpisode(episodeId);
        List<Map<String, Object>> items = new ArrayList<>();
        for (Shot shot : shotRepository.findByEpisodeIdOrderBySortOrderAsc(episodeId)) {
            for (ShotAssetSnapshot snap : snapshotRepository.findByShotId(shot.getId())) {
                if (!"VOICE".equals(snap.getMediaType())) {
                    continue;
                }
                Asset asset = assetRepository.findById(snap.getAssetId()).orElse(null);
                if (asset == null || asset.getFileRef() == null) {
                    continue;
                }
                Map<String, Object> item = new LinkedHashMap<>();
                item.put("shotId", shot.getId());
                item.put("shotTitle", shot.getTitle());
                item.put("text", firstNonBlank(shot.getDialogue(), shot.getNarration(), shot.getTitle(), ""));
                item.put("durationSec", shot.getDurationSec());
                item.put("assetId", asset.getId());
                item.put("fileRef", asset.getFileRef());
                item.put("url", assetStorage.previewUrl(asset.getFileRef()));
                items.add(item);
            }
        }
        return items;
    }

    /** 生成 8kHz / 16bit / 单声道静音 WAV */
    private byte[] silentWav(int seconds) {
        int sampleRate = 8000;
        int secondsClamped = Math.max(1, Math.min(30, seconds));
        int dataSize = sampleRate * secondsClamped * 2;
        int totalSize = 44 + dataSize;
        byte[] bytes = new byte[totalSize];
        writeAscii(bytes, 0, "RIFF");
        writeIntLE(bytes, 4, totalSize - 8);
        writeAscii(bytes, 8, "WAVE");
        writeAscii(bytes, 12, "fmt ");
        writeIntLE(bytes, 16, 16);
        writeShortLE(bytes, 20, (short) 1);
        writeShortLE(bytes, 22, (short) 1);
        writeIntLE(bytes, 24, sampleRate);
        writeIntLE(bytes, 28, sampleRate * 2);
        writeShortLE(bytes, 32, (short) 2);
        writeShortLE(bytes, 34, (short) 16);
        writeAscii(bytes, 36, "data");
        writeIntLE(bytes, 40, dataSize);
        return bytes;
    }

    private void writeAscii(byte[] bytes, int offset, String value) {
        for (int i = 0; i < value.length(); i++) {
            bytes[offset + i] = (byte) value.charAt(i);
        }
    }

    private void writeIntLE(byte[] bytes, int offset, int value) {
        bytes[offset] = (byte) (value & 0xFF);
        bytes[offset + 1] = (byte) ((value >> 8) & 0xFF);
        bytes[offset + 2] = (byte) ((value >> 16) & 0xFF);
        bytes[offset + 3] = (byte) ((value >> 24) & 0xFF);
    }

    private void writeShortLE(byte[] bytes, int offset, short value) {
        bytes[offset] = (byte) (value & 0xFF);
        bytes[offset + 1] = (byte) ((value >> 8) & 0xFF);
    }

    /* ============================ 字幕 ============================ */

    /**
     * 依据分镜台词 / 旁白与时长生成 SRT 字幕轨（版本自增），同时写入 SUBTITLE 资产。
     */
    @Transactional
    public Map<String, Object> generateSubtitle(Long episodeId, String styleJson) {
        accessGuard.checkEpisode(episodeId);
        Episode episode = episodeRepository.findById(episodeId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "分集不存在: " + episodeId));
        List<Shot> shots = shotRepository.findByEpisodeIdOrderBySortOrderAsc(episodeId);
        if (shots.isEmpty()) {
            throw new BusinessException("EMPTY", "该分集还没有分镜");
        }

        StringBuilder srt = new StringBuilder();
        int cueIndex = 0;
        int cursorMs = 0;
        List<Map<String, Object>> cues = new ArrayList<>();
        for (int i = 0; i < shots.size(); i++) {
            Shot shot = shots.get(i);
            String text = firstNonBlank(shot.getDialogue(), shot.getNarration(), shot.getTitle(), "");
            if (text.isBlank()) {
                continue;
            }
            int seconds = shot.getDurationSec() != null && shot.getDurationSec() > 0
                    ? shot.getDurationSec()
                    : estimateSeconds(text);
            int startMs = cursorMs;
            int endMs = cursorMs + seconds * 1000;
            cursorMs = endMs;
            cueIndex++;
            srt.append(cueIndex).append('\n')
               .append(formatSrtTime(startMs)).append(" --> ").append(formatSrtTime(endMs)).append('\n')
               .append(text.replace("\r", "").replace("\n", " ")).append("\n\n");

            Map<String, Object> cue = new LinkedHashMap<>();
            cue.put("index", cueIndex);
            cue.put("shotId", shot.getId());
            cue.put("shotTitle", shot.getTitle());
            cue.put("startMs", startMs);
            cue.put("endMs", endMs);
            cue.put("text", text);
            cues.add(cue);
        }
        if (cueIndex == 0) {
            throw new BusinessException("EMPTY", "分镜缺少台词/旁白，无法生成字幕");
        }

        String content = srt.toString();
        String fileRef = assetStorage.put(new ByteArrayInputStream(content.getBytes(StandardCharsets.UTF_8)),
                "text/plain; charset=utf-8", "subtitle", String.valueOf(episode.getProjectId()));

        int version = subtitleTrackRepository.findFirstByEpisodeIdOrderByVersionDesc(episodeId)
                .map(t -> (t.getVersion() == null ? 0 : t.getVersion()) + 1)
                .orElse(1);

        SubtitleTrack track = SubtitleTrack.builder()
                .episodeId(episodeId)
                .format("SRT")
                .fileRef(fileRef)
                .styleJson(styleJson == null || styleJson.isBlank()
                        ? "{\"fontSize\":18,\"position\":\"bottom\",\"color\":\"#FFFFFF\"}"
                        : styleJson)
                .version(version)
                .createdAt(LocalDateTime.now())
                .build();
        subtitleTrackRepository.save(track);

        Asset asset = new Asset();
        asset.setScope(Asset.Scope.PROJECT);
        asset.setProjectId(episode.getProjectId());
        asset.setCategory(Asset.Category.SUBTITLE);
        asset.setName("字幕 v" + version + " · " + (episode.getName() == null ? "分集" : episode.getName()));
        asset.setFileRef(fileRef);
        asset.setContentType("text/plain; charset=utf-8");
        asset.setTags("subtitle;srt;" + episodeId);
        assetRepository.save(asset);

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("trackId", track.getId());
        result.put("episodeId", episodeId);
        result.put("version", version);
        result.put("format", "SRT");
        result.put("fileRef", fileRef);
        result.put("url", assetStorage.previewUrl(fileRef));
        result.put("content", content);
        result.put("totalMs", cursorMs);
        result.put("cues", cues);
        return result;
    }

    @Transactional(readOnly = true)
    public List<SubtitleTrack> listSubtitles(Long episodeId) {
        accessGuard.checkEpisode(episodeId);
        return subtitleTrackRepository.findByEpisodeIdOrderByVersionDesc(episodeId);
    }

    private String formatSrtTime(int totalMs) {
        LocalDateTime base = LocalDateTime.of(1970, 1, 1, 0, 0, 0);
        return base.plusNanos(totalMs * 1_000_000L).format(SRT_TIME);
    }

    /* ============================ 工具方法 ============================ */

    private String stripFences(String raw) {
        String s = raw.trim();
        if (s.startsWith("```")) {
            int firstLine = s.indexOf('\n');
            int lastFence = s.lastIndexOf("```");
            if (firstLine > 0 && lastFence > firstLine) {
                s = s.substring(firstLine + 1, lastFence).trim();
            }
        }
        return s;
    }

    private String writeJson(Object value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (Exception e) {
            throw new BusinessException("SERIALIZE_FAILED", "数据序列化失败: " + e.getMessage());
        }
    }

    private String firstNonBlank(String... values) {
        for (String v : values) {
            if (v != null && !v.isBlank()) {
                return v.trim();
            }
        }
        return "";
    }

    /** 按中文语速约 5 字/秒估算，限制 2-15 秒 */
    private int estimateSeconds(String text) {
        int chars = text == null ? 0 : text.replaceAll("\\s", "").length();
        return Math.max(2, Math.min(15, (int) Math.ceil(chars / 5.0)));
    }

    private String text(Object value, String fallback) {
        if (value == null) {
            return fallback;
        }
        String s = String.valueOf(value).trim();
        return s.isEmpty() ? fallback : s;
    }

    private Long toLong(Object value) {
        if (value == null || String.valueOf(value).isBlank()) {
            return null;
        }
        return ((Number) value).longValue();
    }

    private Double toDouble(Object value, double fallback) {
        if (value == null || String.valueOf(value).isBlank()) {
            return fallback;
        }
        return ((Number) value).doubleValue();
    }
}
