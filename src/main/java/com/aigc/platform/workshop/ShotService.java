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
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.*;

/**
 * 分镜服务
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ShotService {

    private final ShotRepository shotRepository;
    private final ShotAssetSnapshotRepository snapshotRepository;
    private final AssetRepository assetRepository;
    private final SettingRepository settingRepository;
    private final GenerationJobRepository jobRepository;
    private final JobSubmissionGuard jobSubmissionGuard;
    private final EpisodeRepository episodeRepository;
    private final AdapterRegistry adapterRegistry;
    private final ObjectMapper objectMapper;

    /**
     * 查询分集的分镜列表
     */
    @Transactional(readOnly = true)
    public List<Shot> getShots(Long episodeId) {
        return shotRepository.findByEpisodeIdOrderBySortOrderAsc(episodeId);
    }

    /**
     * 获取分镜详情
     */
    @Transactional(readOnly = true)
    public Shot getShot(Long id) {
        return shotRepository.findById(id)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "分镜不存在: " + id));
    }

    /**
     * 手动新增分镜
     */
    @Transactional
    public Shot createShot(Long episodeId, String title, String description, String prompt) {
        // 自动计算排序序号（追加到末尾）
        List<Shot> existing = shotRepository.findByEpisodeIdOrderBySortOrderAsc(episodeId);
        int nextOrder = existing.stream().mapToInt(Shot::getSortOrder).max().orElse(-1) + 1;

        Shot shot = Shot.builder()
                .episodeId(episodeId)
                .sortOrder(nextOrder)
                .title(title)
                .description(description)
                .prompt(prompt)
                .status(Shot.Status.DRAFT)
                .build();
        shot = shotRepository.save(shot);
        log.info("Shot created for episode {}", episodeId);
        return shot;
    }

    /**
     * 编辑分镜（部分更新：请求体中出现的字段才会被写入，用于专业分镜字段）
     */
    @Transactional
    public Shot updateShot(Long id, Map<String, Object> fields) {
        Shot shot = getShot(id);
        applyShotPatch(shot, fields);
        shot.setUpdatedAt(LocalDateTime.now());
        return shotRepository.save(shot);
    }

    /**
     * 批量编辑分镜（多选后统一设置时长、情绪、转场等）
     */
    @Transactional
    public List<Shot> updateShotsBatch(List<Long> shotIds, Map<String, Object> fields) {
        if (shotIds == null || shotIds.isEmpty()) {
            throw new BusinessException("INVALID", "缺少分镜标识");
        }
        List<Shot> updated = new ArrayList<>();
        for (Long shotId : shotIds) {
            Shot shot = getShot(shotId);
            applyShotPatch(shot, fields);
            shot.setUpdatedAt(LocalDateTime.now());
            updated.add(shotRepository.save(shot));
        }
        return updated;
    }

    /** 部分更新分镜字段，未出现在 fields 中的字段保持原值 */
    private void applyShotPatch(Shot shot, Map<String, Object> fields) {
        if (fields == null || fields.isEmpty()) {
            return;
        }
        if (fields.containsKey("title")) shot.setTitle(asString(fields.get("title")));
        if (fields.containsKey("description")) shot.setDescription(asString(fields.get("description")));
        if (fields.containsKey("prompt")) shot.setPrompt(asString(fields.get("prompt")));
        if (fields.containsKey("framePrompt")) shot.setFramePrompt(asString(fields.get("framePrompt")));
        if (fields.containsKey("shotSize")) shot.setShotSize(asString(fields.get("shotSize")));
        if (fields.containsKey("cameraAngle")) shot.setCameraAngle(asString(fields.get("cameraAngle")));
        if (fields.containsKey("cameraMove")) shot.setCameraMove(asString(fields.get("cameraMove")));
        if (fields.containsKey("composition")) shot.setComposition(asString(fields.get("composition")));
        if (fields.containsKey("lighting")) shot.setLighting(asString(fields.get("lighting")));
        if (fields.containsKey("colorTone")) shot.setColorTone(asString(fields.get("colorTone")));
        if (fields.containsKey("action")) shot.setAction(asString(fields.get("action")));
        if (fields.containsKey("dialogue")) shot.setDialogue(asString(fields.get("dialogue")));
        if (fields.containsKey("narration")) shot.setNarration(asString(fields.get("narration")));
        if (fields.containsKey("soundEffect")) shot.setSoundEffect(asString(fields.get("soundEffect")));
        if (fields.containsKey("bgm")) shot.setBgm(asString(fields.get("bgm")));
        if (fields.containsKey("durationSec")) shot.setDurationSec(asInteger(fields.get("durationSec")));
        if (fields.containsKey("emotion")) shot.setEmotion(asString(fields.get("emotion")));
        if (fields.containsKey("transition")) shot.setTransition(asString(fields.get("transition")));
        if (fields.containsKey("autoFilled")) shot.setAutoFilled(asInteger(fields.get("autoFilled")));
        if (fields.containsKey("settingIds")) {
            Object value = fields.get("settingIds");
            if (value == null || value instanceof String) {
                shot.setSettingIds((String) value);
            } else {
                try {
                    shot.setSettingIds(objectMapper.writeValueAsString(value));
                } catch (Exception e) {
                    throw new BusinessException("INVALID", "设定 ID 列表格式错误");
                }
            }
        }
    }

    private String asString(Object value) {
        return value == null ? null : String.valueOf(value);
    }

    private Integer asInteger(Object value) {
        if (value == null) {
            return null;
        }
        if (value instanceof Number number) {
            return number.intValue();
        }
        String text = String.valueOf(value).trim();
        if (text.isEmpty()) {
            return null;
        }
        try {
            return (int) Double.parseDouble(text);
        } catch (NumberFormatException e) {
            return null;
        }
    }

    /**
     * 删除分镜
     */
    @Transactional
    public void deleteShot(Long id) {
        Shot shot = getShot(id);
        // 删除关联的素材快照
        snapshotRepository.deleteByShotId(id);
        shotRepository.delete(shot);
        log.info("Shot {} deleted", id);
    }

    /**
     * 拖拽排序分镜
     */
    @Transactional
    public void reorderShots(Long episodeId, List<Long> shotIds) {
        int order = 0;
        for (Long shotId : shotIds) {
            Shot shot = shotRepository.findById(shotId)
                    .orElseThrow(() -> new BusinessException("NOT_FOUND", "分镜不存在: " + shotId));
            // 校验分镜属于该分集
            if (!shot.getEpisodeId().equals(episodeId)) {
                throw new BusinessException("INVALID", "分镜不属于该分集: " + shotId);
            }
            shot.setSortOrder(order);
            shot.setUpdatedAt(LocalDateTime.now());
            shotRepository.save(shot);
            order++;
        }
        log.info("Shots reordered for episode {}, {} shots", episodeId, shotIds.size());
    }

    /**
     * AI 生成分镜计划（同步调用 LLM，返回标题列表供用户确认）
     * Phase 4（PB1）：拆分源 = 前端直传的文本节点正文（sourceText），
     * 不再读 episode.scriptId 拼剧本、不再拼 Setting / Asset 清单。
     */
    @SuppressWarnings("unchecked")
    public List<Map<String, String>> generateSplitPlan(Long episodeId, String sourceText) {
        episodeRepository.findById(episodeId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "分集不存在: " + episodeId));
        if (sourceText == null || sourceText.isBlank()) {
            throw new BusinessException("INVALID", "请提供要拆分的正文内容");
        }

        StringBuilder promptBuilder = new StringBuilder();
        promptBuilder.append("你是一个专业的分镜师。根据以下剧本内容，制定一个分镜计划。\n\n");
        promptBuilder.append("请分析剧本，合理划分分镜，每个分镜用一句话概括核心画面。\n\n");
        promptBuilder.append("剧本内容：\n").append(sourceText).append("\n\n");

        promptBuilder.append("返回格式（只返回 JSON，不要包含其他内容）：\n")
                .append("{\"plan\":[{\"title\":\"分镜标题\",\"summary\":\"一句话概括核心画面\"}]}\n")
                .append("注意：每个分镜的标题要简洁明了，体现该镜核心画面；summary 用一句话描述；")
                .append("分镜数量根据剧本内容合理分配，不宜过多或过少。");

        // 调用文本模型
        ModelAdapter adapter = adapterRegistry.getAdapter(Modality.TEXT);
        ModelRequest request = ModelRequest.builder()
                .modality(Modality.TEXT)
                .prompt(promptBuilder.toString())
                .scene("SPLIT_STORYBOARD_PLAN")
                .build();
        var response = adapter.invoke(request);
        String content = response.getContent();

        // 解析 JSON（稳健：兼容全角冒号分隔符、截断等畸形输出）
        try {
            JsonNode root = parsePlanJson(content, response.isTruncated(), episodeId);
            JsonNode planNode = root.get("plan");
            if (planNode == null || !planNode.isArray()) {
                // 尝试直接解析为数组
                if (root.isArray()) {
                    planNode = root;
                } else {
                    throw new RuntimeException("AI 返回格式错误：缺少 plan 数组");
                }
            }
            List<Map<String, String>> plan = new ArrayList<>();
            for (JsonNode item : planNode) {
                Map<String, String> entry = new HashMap<>();
                entry.put("title", item.has("title") ? item.get("title").asText() : "");
                entry.put("summary", item.has("summary") ? item.get("summary").asText() : "");
                if (!entry.get("title").isBlank()) {
                    plan.add(entry);
                }
            }
            log.info("Generated split plan for episode {}: {} shots", episodeId, plan.size());
            return plan;
        } catch (Exception e) {
            throw new BusinessException("PLAN_PARSE_ERROR", "解析分镜计划失败: " + e.getMessage());
        }
    }

    /**
     * AI 拆分分镜（创建 SPLIT_STORYBOARD Job，可附带用户确认的 plan；不加外层 @Transactional，避免持 DB 事务等锁与 BUSY_SNAPSHOT）
     * Phase 4（PB1）：sourceText 由前端直传（文本节点正文），随 job input 交给 Handler。
     */
    public GenerationJob aiSplitStoryboard(Long episodeId, Map<String, Object> body) {
        try {
            Map<String, Object> input = new HashMap<>();
            input.put("episodeId", episodeId);
            // 前端直传的拆分源正文（文本节点内容）
            if (body != null && body.get("sourceText") instanceof String sourceText && !sourceText.isBlank()) {
                input.put("sourceText", sourceText);
            }
            // 如果前端传入了 plan，存到 job input 中
            if (body != null && body.containsKey("plan")) {
                input.put("plan", body.get("plan"));
            }
            String inputJson = objectMapper.writeValueAsString(input);
            GenerationJob job = GenerationJob.builder()
                    .type(JobType.SPLIT_STORYBOARD)
                    .targetType("Episode")
                    .targetId(episodeId)
                    .status(JobStatus.PENDING)
                    .userId(UserContext.get())
                    .input(inputJson)
                    .build();
            GenerationJob saved = jobSubmissionGuard.checkAndSubmit(job, () -> jobRepository.save(job));
            log.info("Split storyboard job created for episode {} (plan={}, sourceText={})",
                    episodeId, body != null && body.containsKey("plan"),
                    input.containsKey("sourceText"));
            return saved;
        } catch (BusinessException be) {
            throw be;
        } catch (Exception e) {
            throw new RuntimeException("Failed to create split storyboard job: " + e.getMessage(), e);
        }
    }

    /**
     * 查询分镜已绑定的素材ID列表（按生成模式分组）
     */
    public Map<String, List<Long>> getShotAssetIds(Long shotId) {
        return snapshotRepository.findByShotId(shotId).stream()
                .filter(s -> s != null)
                .collect(java.util.stream.Collectors.groupingBy(
                    s -> s.getMediaType() != null ? s.getMediaType() : "IMAGE_GENERATE",
                    java.util.stream.Collectors.mapping(ShotAssetSnapshot::getAssetId, java.util.stream.Collectors.toList())
                ));
    }

    /**
     * 导入素材到分镜（按生成模式隔离）
     */
    @Transactional
    public void importAssets(Long shotId, List<Long> assetIds, String mediaType) {
        importAssets(shotId, assetIds, null, mediaType);
    }

    /**
     * 导入素材到分镜（同时支持素材 ID 与主体设定 ID，按生成模式隔离）
     */
    @Transactional
    public void importAssets(Long shotId, List<Long> assetIds, List<Long> settingIds, String mediaType) {
        Shot shot = getShot(shotId);
        boolean hasAssets = assetIds != null && !assetIds.isEmpty();
        boolean hasSettings = settingIds != null && !settingIds.isEmpty();
        if (!hasAssets && !hasSettings) {
            // 即使为空也清除该模式下的快照
            snapshotRepository.deleteByShotIdAndMediaType(shotId, mediaType);
            return;
        }
        // 只清除该模式下的快照，不影响其他模式
        snapshotRepository.deleteByShotIdAndMediaType(shotId, mediaType);
        snapshotRepository.flush();
        if (hasAssets) {
            for (Long assetId : assetIds) {
                assetRepository.findById(assetId).ifPresent(asset -> {
                    ShotAssetSnapshot snapshot = ShotAssetSnapshot.builder()
                            .shotId(shotId)
                            .assetId(assetId)
                            .matchedTags("[]")
                            .mediaType(mediaType)
                            .build();
                    snapshotRepository.save(snapshot);
                });
            }
        }
        if (hasSettings) {
            for (Long settingId : settingIds) {
                settingRepository.findById(settingId).ifPresent(setting -> {
                    Asset asset = resolveSettingAsset(setting);
                    ShotAssetSnapshot snapshot = ShotAssetSnapshot.builder()
                            .shotId(shotId)
                            .assetId(asset.getId())
                            .matchedTags("[]")
                            .mediaType(mediaType)
                            .build();
                    snapshotRepository.save(snapshot);
                });
            }
        }
        log.info("Imported {} assets and {} settings to shot {} for mediaType {}",
                hasAssets ? assetIds.size() : 0, hasSettings ? settingIds.size() : 0, shotId, mediaType);
    }

    /** 设定 → 项目素材：已有同图素材则复用，否则新建 */
    private Asset resolveSettingAsset(Setting setting) {
        Asset existingAsset = assetRepository.findByScopeAndProjectId(Asset.Scope.PROJECT, setting.getProjectId())
                .stream()
                .filter(a -> a != null && setting.getFileRef() != null && setting.getFileRef().equals(a.getFileRef()))
                .findFirst()
                .orElse(null);
        if (existingAsset != null) return existingAsset;
        Asset asset = Asset.builder()
                .scope(Asset.Scope.PROJECT)
                .projectId(setting.getProjectId())
                .category(setting.getCategory() != null ? Asset.Category.valueOf(setting.getCategory().name()) : Asset.Category.OTHER)
                .name(setting.getName())
                .fileRef(setting.getFileRef() != null ? setting.getFileRef() : "mock://image/placeholder.png")
                .tags("[]")
                .build();
        return assetRepository.save(asset);
    }

    /**
     * 从项目设定库导入设定素材到分镜
     * 为每个设定创建 Asset（如不存在），再绑定快照
     */
    @Transactional
    public List<Long> importSettings(Long shotId, List<Long> settingIds, String mediaType) {
        Shot shot = getShot(shotId);
        if (settingIds == null || settingIds.isEmpty()) return List.of();

        // 清除该分镜该模式下原有快照
        snapshotRepository.deleteByShotIdAndMediaType(shotId, mediaType);
        snapshotRepository.flush();

        List<Long> assetIds = new java.util.ArrayList<>();
        for (Long settingId : settingIds) {
            settingRepository.findById(settingId).ifPresent(setting -> {
                Asset asset = resolveSettingAsset(setting);

                ShotAssetSnapshot snapshot = ShotAssetSnapshot.builder()
                        .shotId(shotId)
                        .assetId(asset.getId())
                        .matchedTags("[]")
                        .mediaType(mediaType)
                        .build();
                snapshotRepository.save(snapshot);

                assetIds.add(asset.getId());
            });
        }
        log.info("Imported {} settings to shot {} for mediaType {}, assetIds={}", settingIds.size(), shotId, mediaType, assetIds);
        return assetIds;
    }

    /**
     * 修复截断的分镜计划 JSON
     * 结构为 {"plan":[{"title":"...","summary":"..."},...]}
     */
    private String repairTruncatedPlanJson(String content) {
        if (content == null || content.isBlank()) return content;
        String trimmed = content.trim();

        // 先尝试简单的补全闭合括号
        for (String suffix : List.of("]}", "}", "\"}]}")) {
            try {
                String candidate = trimmed + suffix;
                objectMapper.readTree(candidate);
                return candidate;
            } catch (Exception ignored) {}
        }

        // 通过大括号深度找到最后一个完整的 plan 条目
        int depth = 0;
        int lastEntryEnd = -1;
        boolean inString = false;
        char stringChar = 0;

        for (int i = 0; i < trimmed.length(); i++) {
            char c = trimmed.charAt(i);

            if (inString) {
                if (c == '\\' && i + 1 < trimmed.length()) {
                    i++;
                    continue;
                }
                if (c == stringChar) {
                    inString = false;
                }
                continue;
            }

            if (c == '"') {
                inString = true;
                stringChar = c;
            } else if (c == '{') {
                depth++;
            } else if (c == '}') {
                depth--;
                if (depth == 1) {
                    lastEntryEnd = i;
                }
            }
        }

        if (lastEntryEnd > 0) {
            String repaired = trimmed.substring(0, lastEntryEnd + 1) + "]}";
            try {
                objectMapper.readTree(repaired);
                return repaired;
            } catch (Exception ignored) {}
        }

        log.error("Failed to repair truncated plan JSON");
        return content;
    }

    /**
     * 稳健解析分镜计划 JSON：按候选顺序依次尝试，全部失败才抛异常。
     * 候选（越靠前越保真，仅在前一个失败时降级）：原始内容 → 全角冒号修复 → 截断修复 → 截断+冒号修复。
     * 接受 {"plan":[...]} 或裸数组 [...] 两种形态。
     */
    private JsonNode parsePlanJson(String content, boolean truncated, Long episodeId) throws Exception {
        List<String> candidates = new ArrayList<>();
        candidates.add(content);
        String regexFixed = repairFullWidthColonSeparators(content);
        candidates.add(regexFixed);
        candidates.add(repairColonDelimiters(regexFixed));
        candidates.add(repairColonDelimiters(content));
        if (truncated) {
            String trunc = repairTruncatedPlanJson(content);
            candidates.add(trunc);
            String truncRegex = repairFullWidthColonSeparators(trunc);
            candidates.add(truncRegex);
            candidates.add(repairColonDelimiters(truncRegex));
            candidates.add(repairColonDelimiters(trunc));
        }

        Exception last = null;
        for (int i = 0; i < candidates.size(); i++) {
            try {
                JsonNode r = objectMapper.readTree(candidates.get(i));
                if (r == null) continue;
                JsonNode plan = r.get("plan");
                if ((plan != null && plan.isArray() && plan.size() > 0) || (r.isArray() && r.size() > 0)) {
                    if (i > 0) {
                        log.info("Split plan JSON for episode {} parsed via repair candidate #{} (truncated={})",
                                episodeId, i, truncated);
                    }
                    return r;
                }
            } catch (Exception e) {
                last = e;
            }
        }

        if (last != null) throw last;
        throw new RuntimeException("AI 返回格式错误：缺少 plan 数组");
    }

    /**
     * 修复全角冒号键值分隔符：模型偶发把 "key":"value" 写成 "key："value"（引号错位 + 全角冒号）。
     * 仅匹配合法 JSON 键名后以引号收尾的全角冒号，不误伤正文中的中文冒号。
     */
    private String repairFullWidthColonSeparators(String content) {
        if (content == null || content.isEmpty()) return content;
        return content.replaceAll("\"([A-Za-z_][A-Za-z0-9_]*)：\"", "\"$1\":\"");
    }

    /**
     * 结构化冒号修复（状态机）：仅改写「对象键之后必须出现冒号」的结构位置。
     * 覆盖：冒号被写成逗号（"key","val"）、冒号缺失（"key""val"）。
     * 数组内与字符串内部的逗号/冒号一律原样保留；仅作为严格解析失败后的兜底候选。
     */
    private String repairColonDelimiters(String content) {
        if (content == null || content.isEmpty()) return content;
        StringBuilder out = new StringBuilder(content.length() + 16);
        Deque<Boolean> objStack = new ArrayDeque<>(); // true=对象，false=数组
        boolean inString = false;
        boolean escaped = false;
        boolean strIsKey = false;
        boolean expectColon = false;
        boolean keyPos = false;
        for (int i = 0; i < content.length(); i++) {
            char c = content.charAt(i);
            if (inString) {
                out.append(c);
                if (escaped) {
                    escaped = false;
                } else if (c == '\\') {
                    escaped = true;
                } else if (c == '"') {
                    inString = false;
                    if (strIsKey) {
                        strIsKey = false;
                        expectColon = true;
                    }
                }
                continue;
            }
            boolean inObject = Boolean.TRUE.equals(objStack.peek());
            if (c == '"') {
                if (expectColon) {
                    out.append(':');
                    expectColon = false;
                    keyPos = false;
                    strIsKey = false;
                } else {
                    strIsKey = inObject && keyPos;
                }
                inString = true;
                out.append(c);
                continue;
            }
            if (c == '{') {
                if (expectColon) { out.append(':'); expectColon = false; }
                objStack.push(Boolean.TRUE);
                keyPos = true;
                out.append(c);
                continue;
            }
            if (c == '[') {
                if (expectColon) { out.append(':'); expectColon = false; }
                objStack.push(Boolean.FALSE);
                keyPos = false;
                out.append(c);
                continue;
            }
            if (c == '}' || c == ']') {
                if (!objStack.isEmpty()) objStack.pop();
                keyPos = false;
                expectColon = false;
                out.append(c);
                continue;
            }
            if (c == ':') {
                expectColon = false;
                keyPos = false;
                out.append(c);
                continue;
            }
            if (c == ',') {
                if (expectColon) {
                    out.append(':');
                    expectColon = false;
                    keyPos = false;
                } else {
                    out.append(c);
                    keyPos = inObject;
                }
                continue;
            }
            if (!Character.isWhitespace(c)) {
                if (expectColon) {
                    out.append(':');
                    expectColon = false;
                    keyPos = false;
                }
                out.append(c);
                continue;
            }
            out.append(c);
        }
        return out.toString();
    }
}
