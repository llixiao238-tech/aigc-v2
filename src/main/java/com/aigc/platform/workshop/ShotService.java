package com.aigc.platform.workshop;

import com.aigc.platform.shared.common.BusinessException;
import com.aigc.platform.shared.task.GenerationJob;
import com.aigc.platform.shared.task.GenerationJobRepository;
import com.aigc.platform.shared.task.JobStatus;
import com.aigc.platform.shared.task.JobType;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

/**
 * 分镜服务
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ShotService {

    private final ShotRepository shotRepository;
    private final ShotAssetSnapshotRepository snapshotRepository;
    private final GenerationJobRepository jobRepository;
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
    public Shot createShot(Long episodeId, String description, String prompt) {
        // 自动计算排序序号（追加到末尾）
        List<Shot> existing = shotRepository.findByEpisodeIdOrderBySortOrderAsc(episodeId);
        int nextOrder = existing.stream().mapToInt(Shot::getSortOrder).max().orElse(-1) + 1;

        Shot shot = Shot.builder()
                .episodeId(episodeId)
                .sortOrder(nextOrder)
                .description(description)
                .prompt(prompt)
                .status(Shot.Status.DRAFT)
                .build();
        shot = shotRepository.save(shot);
        log.info("Shot created for episode {}", episodeId);
        return shot;
    }

    /**
     * 编辑分镜
     */
    @Transactional
    public Shot updateShot(Long id, String description, String prompt) {
        Shot shot = getShot(id);
        if (description != null) shot.setDescription(description);
        if (prompt != null) shot.setPrompt(prompt);
        shot.setUpdatedAt(LocalDateTime.now());
        return shotRepository.save(shot);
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
     * AI 拆分分镜（创建 SPLIT_STORYBOARD Job）
     */
    @Transactional
    public GenerationJob aiSplitStoryboard(Long episodeId) {
        // 校验分集存在
        try {
            String inputJson = objectMapper.writeValueAsString(
                    Map.of("episodeId", episodeId));
            GenerationJob job = GenerationJob.builder()
                    .type(JobType.SPLIT_STORYBOARD)
                    .targetType("Episode")
                    .targetId(episodeId)
                    .status(JobStatus.PENDING)
                    .input(inputJson)
                    .build();
            job = jobRepository.save(job);
            log.info("Split storyboard job created for episode {}", episodeId);
            return job;
        } catch (Exception e) {
            throw new RuntimeException("Failed to create split storyboard job: " + e.getMessage(), e);
        }
    }
}
