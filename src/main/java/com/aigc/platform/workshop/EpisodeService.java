package com.aigc.platform.workshop;

import com.aigc.platform.shared.common.BusinessException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;

/**
 * 分集服务
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class EpisodeService {

    private final EpisodeRepository episodeRepository;
    private final ShotRepository shotRepository;
    private final ShotAssetSnapshotRepository snapshotRepository;

    /**
     * 查询项目的分集列表
     */
    @Transactional(readOnly = true)
    public List<Episode> getEpisodes(Long projectId) {
        return episodeRepository.findByProjectIdOrderBySortOrderAsc(projectId);
    }

    /**
     * 获取分集详情
     */
    @Transactional(readOnly = true)
    public Episode getEpisode(Long id) {
        return episodeRepository.findById(id)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "分集不存在: " + id));
    }

    /**
     * 创建分集
     */
    @Transactional
    public Episode createEpisode(Long projectId, String name, Long scriptId) {
        // 自动计算排序序号（追加到末尾）
        List<Episode> existing = episodeRepository.findByProjectIdOrderBySortOrderAsc(projectId);
        int nextOrder = existing.stream().mapToInt(Episode::getSortOrder).max().orElse(-1) + 1;

        Episode episode = Episode.builder()
                .projectId(projectId)
                .name(name)
                .scriptId(scriptId)
                .status(Episode.Status.PLANNING)
                .sortOrder(nextOrder)
                .build();
        episode = episodeRepository.save(episode);
        log.info("Episode created for project {}: {}", projectId, episode.getName());
        return episode;
    }

    /**
     * 编辑分集
     */
    @Transactional
    public Episode updateEpisode(Long id, String name, Episode.Status status) {
        Episode episode = getEpisode(id);
        if (name != null) episode.setName(name);
        if (status != null) episode.setStatus(status);
        episode.setUpdatedAt(LocalDateTime.now());
        return episodeRepository.save(episode);
    }

    /**
     * 删除分集（级联删除分镜及其素材快照）
     */
    @Transactional
    public void deleteEpisode(Long id) {
        Episode episode = getEpisode(id);
        // 级联删除分镜及其素材快照
        List<Shot> shots = shotRepository.findByEpisodeIdOrderBySortOrderAsc(id);
        for (Shot shot : shots) {
            snapshotRepository.deleteByShotId(shot.getId());
        }
        shotRepository.deleteAll(shots);
        episodeRepository.delete(episode);
        log.info("Episode {} deleted with {} shots", id, shots.size());
    }
}
