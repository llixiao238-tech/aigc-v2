package com.aigc.platform.workshop;

import com.aigc.platform.shared.model.AdapterRegistry;
import com.aigc.platform.shared.model.ModelAdapter;
import com.aigc.platform.shared.model.ModelRequest;
import com.aigc.platform.shared.model.Modality;
import com.aigc.platform.shared.storage.AssetStorage;
import com.aigc.platform.shared.task.GenerationJob;
import com.aigc.platform.shared.task.JobHandler;
import com.aigc.platform.shared.task.JobType;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 配音生成任务执行器
 *
 * <p>逐镜把台词 / 旁白交给 Seed Audio 1.5 合成语音，替换旧的静音占位音轨。
 * 放在 Job 里执行是因为一个分集可能有几十个镜头，逐条 TTS 的耗时远超一次 HTTP 请求。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class GenerateVoiceJobHandler implements JobHandler {

    private static final String DEFAULT_AUDIO_MODEL = "doubao-seed-audio-1-5-261128";

    private final EpisodeRepository episodeRepository;
    private final ShotRepository shotRepository;
    private final ShotAssetSnapshotRepository snapshotRepository;
    private final AssetRepository assetRepository;
    private final AssetStorage assetStorage;
    private final AdapterRegistry adapterRegistry;
    private final ObjectMapper objectMapper;

    @Override
    public JobType getJobType() {
        return JobType.GENERATE_VOICE;
    }

    @Override
    public long getTimeoutMs() {
        return 600_000; // 逐镜 TTS，给 10 分钟
    }

    @Override
    public boolean isRetryable() {
        // 已生成的音轨会被先清理再重生成，自动重试会重复扣费，交给用户手动重新发起
        return false;
    }

    @Override
    public String execute(GenerationJob job) {
        try {
            JsonNode input = objectMapper.readTree(job.getInput());
            Long episodeId = input.has("episodeId") ? input.get("episodeId").asLong() : job.getTargetId();
            String model = input.has("model") && !input.get("model").asText().isBlank()
                    ? input.get("model").asText() : DEFAULT_AUDIO_MODEL;

            Episode episode = episodeRepository.findById(episodeId)
                    .orElseThrow(() -> new IllegalArgumentException("分集不存在: " + episodeId));
            List<Shot> shots = shotRepository.findByEpisodeIdOrderBySortOrderAsc(episodeId);
            if (shots.isEmpty()) {
                throw new IllegalArgumentException("该分集还没有分镜");
            }

            ModelAdapter adapter = adapterRegistry.getAdapterForModel(Modality.AUDIO, model);
            int count = 0;
            int skipped = 0;

            for (Shot shot : shots) {
                String text = firstNonBlank(shot.getDialogue(), shot.getNarration());
                if (text.isBlank()) {
                    skipped++;
                    continue;
                }
                if (job.isCancelRequested()) {
                    log.info("配音任务 {} 收到取消请求，已生成 {} 条后停止", job.getId(), count);
                    break;
                }

                deleteOldVoice(shot.getId());

                ModelRequest request = ModelRequest.builder()
                        .modality(Modality.AUDIO)
                        .prompt(text)
                        .params(Map.of("model", model))
                        .scene("GENERATE_VOICE")
                        .jobId(job.getId())
                        .build();
                var response = adapter.invoke(request);
                String fileRef = response.getContent();

                Asset asset = new Asset();
                asset.setScope(Asset.Scope.PROJECT);
                asset.setProjectId(episode.getProjectId());
                asset.setCategory(Asset.Category.AUDIO);
                asset.setName("配音 · " + (shot.getTitle() == null ? "镜头" : shot.getTitle()));
                asset.setFileRef(fileRef);
                asset.setContentType("audio/mpeg");
                asset.setTags("voice;seed-audio;" + episodeId);
                assetRepository.save(asset);

                ShotAssetSnapshot snapshot = new ShotAssetSnapshot();
                snapshot.setShotId(shot.getId());
                snapshot.setAssetId(asset.getId());
                snapshot.setMediaType("VOICE");
                snapshot.setMatchedTags("voice");
                snapshotRepository.save(snapshot);

                count++;
                log.info("Voice generated [{}/{}] for shot {}, fileRef={}",
                        count, shots.size(), shot.getId(), fileRef);
            }

            Map<String, Object> result = new LinkedHashMap<>();
            result.put("episodeId", episodeId);
            result.put("provider", "seed-audio");
            result.put("model", model);
            result.put("count", count);
            result.put("skipped", skipped);
            return objectMapper.writeValueAsString(result);

        } catch (Exception e) {
            throw new RuntimeException("配音生成失败: " + e.getMessage(), e);
        }
    }

    /** 清理旧的配音快照、资产与文件，避免重复生成堆积 */
    private void deleteOldVoice(Long shotId) {
        for (ShotAssetSnapshot snap : snapshotRepository.findByShotId(shotId)) {
            if (!"VOICE".equals(snap.getMediaType())) {
                continue;
            }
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

    private static String firstNonBlank(String... values) {
        for (String v : values) {
            if (v != null && !v.isBlank()) {
                return v.trim();
            }
        }
        return "";
    }
}
