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
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * AI 拆分分镜任务执行器
 * 读取分集绑定的剧本内容 + 项目设定/素材标签，调文本模型拆分分镜
 * 全有或全无：JSON 解析失败则整 Job FAILED
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class SplitStoryboardJobHandler implements JobHandler {

    private final EpisodeRepository episodeRepository;
    private final ScriptRepository scriptRepository;
    private final SettingRepository settingRepository;
    private final AssetRepository assetRepository;
    private final ShotRepository shotRepository;
    private final ShotAssetSnapshotRepository snapshotRepository;
    private final AdapterRegistry adapterRegistry;
    private final ObjectMapper objectMapper;

    @Override
    public JobType getJobType() {
        return JobType.SPLIT_STORYBOARD;
    }

    @Override
    @Transactional
    public String execute(GenerationJob job) {
        try {
            // 从 job.input 解析 episodeId
            JsonNode input = objectMapper.readTree(job.getInput());
            Long episodeId = input.get("episodeId").asLong();

            Episode episode = episodeRepository.findById(episodeId)
                    .orElseThrow(() -> new IllegalStateException("Episode not found: " + episodeId));

            // 拼接提示词：剧本内容 + 设定 + 素材标签
            StringBuilder promptBuilder = new StringBuilder();

            // 读取分集绑定的剧本内容
            if (episode.getScriptId() != null) {
                scriptRepository.findById(episode.getScriptId()).ifPresent(script -> {
                    promptBuilder.append("剧本内容：\n").append(script.getContent()).append("\n\n");
                });
            }

            // 加入项目设定信息
            List<Setting> settings = settingRepository.findByProjectId(episode.getProjectId());
            if (!settings.isEmpty()) {
                promptBuilder.append("设定：\n");
                for (Setting setting : settings) {
                    promptBuilder.append("- [").append(setting.getCategory()).append("] ")
                            .append(setting.getName());
                    if (setting.getDescription() != null && !setting.getDescription().isEmpty()) {
                        promptBuilder.append("：").append(setting.getDescription());
                    }
                    promptBuilder.append("\n");
                }
                promptBuilder.append("\n");
            }

            // 加入项目内素材标签信息
            List<Asset> assets = assetRepository.findByScopeAndProjectId(Asset.Scope.PROJECT, episode.getProjectId());
            if (!assets.isEmpty()) {
                promptBuilder.append("素材标签：\n");
                for (Asset asset : assets) {
                    promptBuilder.append("- ").append(asset.getName());
                    if (asset.getTags() != null && !asset.getTags().equals("[]")) {
                        promptBuilder.append(" | tags=").append(asset.getTags());
                    }
                    promptBuilder.append("\n");
                }
            }

            // 调用文本模型拆分分镜
            ModelAdapter adapter = adapterRegistry.getAdapter(Modality.TEXT);
            ModelRequest request = ModelRequest.builder()
                    .modality(Modality.TEXT)
                    .prompt(promptBuilder.toString())
                    .scene("SPLIT_STORYBOARD")
                    .jobId(job.getId())
                    .build();

            var response = adapter.invoke(request);
            String content = response.getContent();

            // 解析返回的 JSON（全有或全无：解析失败则抛异常，Job 标 FAILED）
            JsonNode root = objectMapper.readTree(content);
            JsonNode shotsNode = root.get("shots");
            if (shotsNode == null || !shotsNode.isArray()) {
                throw new RuntimeException("Invalid AI response: missing shots array");
            }

            // 获取当前最大 sortOrder，新分镜追加在后面
            List<Shot> existingShots = shotRepository.findByEpisodeIdOrderBySortOrderAsc(episodeId);
            int order = existingShots.stream().mapToInt(Shot::getSortOrder).max().orElse(0);

            for (JsonNode shotNode : shotsNode) {
                order++;
                String description = shotNode.has("description") ? shotNode.get("description").asText() : "";
                String shotPrompt = shotNode.has("prompt") ? shotNode.get("prompt").asText() : "";

                // 创建分镜
                Shot shot = Shot.builder()
                        .episodeId(episodeId)
                        .sortOrder(order)
                        .description(description)
                        .prompt(shotPrompt)
                        .status(Shot.Status.DRAFT)
                        .build();
                shot = shotRepository.save(shot);

                // 处理 matchedTags，本地匹配项目内 asset（按 name 或 tag 匹配）
                JsonNode matchedTagsNode = shotNode.get("matchedTags");
                if (matchedTagsNode != null && matchedTagsNode.isArray() && matchedTagsNode.size() > 0) {
                    List<String> matchedTags = new ArrayList<>();
                    for (JsonNode tagNode : matchedTagsNode) {
                        matchedTags.add(tagNode.asText());
                    }

                    // 匹配 asset（按 name 或 tag）
                    Set<Long> matchedAssetIds = new HashSet<>();
                    for (Asset asset : assets) {
                        boolean matched = matchedTags.contains(asset.getName());
                        if (!matched && asset.getTags() != null) {
                            // asset.tags 是 JSON 数组字符串，简单包含匹配
                            for (String tag : matchedTags) {
                                String tagMatch = "\"" + tag + "\"";
                                if (asset.getTags().contains(tagMatch)) {
                                    matched = true;
                                    break;
                                }
                            }
                        }
                        if (matched) {
                            matchedAssetIds.add(asset.getId());
                        }
                    }

                    // 写快照（标签快照）
                    String tagsJson = objectMapper.writeValueAsString(matchedTags);
                    for (Long assetId : matchedAssetIds) {
                        ShotAssetSnapshot snapshot = ShotAssetSnapshot.builder()
                                .shotId(shot.getId())
                                .assetId(assetId)
                                .matchedTags(tagsJson)
                                .build();
                        snapshotRepository.save(snapshot);
                    }
                }
            }

            log.info("Storyboard split for episode {}, {} shots generated", episodeId, shotsNode.size());
            return content;

        } catch (Exception e) {
            // 全有或全无：任何异常都会使事务回滚，Job 标 FAILED
            throw new RuntimeException("Failed to split storyboard: " + e.getMessage(), e);
        }
    }

    @Override
    public long getTimeoutMs() {
        return 120_000; // 分镜拆分给 2 分钟
    }
}
