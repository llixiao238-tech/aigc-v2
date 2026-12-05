package com.aigc.platform.workshop;

import com.aigc.platform.shared.common.BusinessException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * 分集服务
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class EpisodeService {

    private final EpisodeRepository episodeRepository;
    private final ProjectRepository projectRepository;
    private final ShotRepository shotRepository;
    private final ShotAssetSnapshotRepository snapshotRepository;
    private final CanvasLayoutRepository canvasLayoutRepository;
    private final CanvasLayoutService canvasLayoutService;

    /**
     * 查询项目的分集列表（含分镜数量统计）
     */
    @Transactional(readOnly = true)
    public List<Episode> getEpisodes(Long projectId) {
        List<Episode> episodes = episodeRepository.findByProjectIdOrderBySortOrderAsc(projectId);
        for (Episode ep : episodes) {
            ep.setShotCount((int) shotRepository.countByEpisodeId(ep.getId()));
            ep.setFinalCount((int) shotRepository.countByEpisodeIdAndStatus(ep.getId(), Shot.Status.COMPLETED));
            applyDerivedStatus(ep);
        }
        return episodes;
    }

    /**
     * 获取分集详情（含分镜数量统计）
     */
    @Transactional(readOnly = true)
    public Episode getEpisode(Long id) {
        Episode episode = episodeRepository.findById(id)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "分集不存在: " + id));
        episode.setShotCount((int) shotRepository.countByEpisodeId(episode.getId()));
        episode.setFinalCount((int) shotRepository.countByEpisodeIdAndStatus(episode.getId(), Shot.Status.COMPLETED));
        applyDerivedStatus(episode);
        return episode;
    }

    /**
     * 剧集状态由分镜进度派生（只读事务内计算，不落库）：
     * 无分镜 = 未开始；有分镜但未全部定稿 = 制作中；分镜全部定稿 = 已完成。
     * 完全可逆：新增/删除分镜、定稿/取消定稿后状态实时跟随。
     */
    private void applyDerivedStatus(Episode ep) {
        int shots = ep.getShotCount() == null ? 0 : ep.getShotCount();
        int finals = ep.getFinalCount() == null ? 0 : ep.getFinalCount();
        Episode.Status derived;
        if (shots == 0) {
            derived = Episode.Status.PLANNING;
        } else if (finals >= shots) {
            derived = Episode.Status.COMPLETED;
        } else {
            derived = Episode.Status.IN_PROGRESS;
        }
        ep.setStatus(derived);
    }

    /**
     * 获取项目主画布分集（旧入口直进画布用；新流程以 Home 剧集列表为主入口，仅保留兼容）：
     * 已有主画布标记 → 返回对应分集；
     * 旧项目无标记 → 取 sortOrder 最小的分集并惰性标记为主画布；
     * 无分集 → 创建空主画布。
     */
    @Transactional
    public Episode getOrCreateMainEpisode(Long projectId) {
        CanvasLayout main = canvasLayoutRepository.findFirstByProjectIdAndIsMainTrueOrderByIdAsc(projectId).orElse(null);
        if (main != null && main.getEpisodeId() != null) {
            Optional<Episode> episode = episodeRepository.findById(main.getEpisodeId());
            if (episode.isPresent()) {
                return episode.get();
            }
        }
        if (!projectRepository.existsById(projectId)) {
            throw new BusinessException("NOT_FOUND", "项目不存在: " + projectId);
        }
        List<Episode> episodes = episodeRepository.findByProjectIdOrderBySortOrderAsc(projectId);
        if (!episodes.isEmpty()) {
            Episode first = episodes.get(0);
            canvasLayoutService.ensureMainCanvasLayout(projectId, first.getId(), first.getName());
            return first;
        }
        Episode created = createEpisode(projectId, "主画布", null);
        created.setSource(Episode.Source.SYSTEM);
        episodeRepository.save(created);
        canvasLayoutService.ensureMainCanvasLayout(projectId, created.getId(), "主画布");
        return created;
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
                .source(Episode.Source.USER)
                .pointsUsed(0L)
                .build();
        episode = episodeRepository.save(episode);
        log.info("Episode created for project {}: {}", projectId, episode.getName());
        return episode;
    }

    /**
     * 编辑分集
     */
    @Transactional
    public Episode updateEpisode(Long id, String name, Episode.Status status, Long scriptId) {
        Episode episode = getEpisode(id);
        if (name != null) episode.setName(name);
        if (status != null) episode.setStatus(status);
        if (scriptId != null) episode.setScriptId(scriptId);
        episode.setUpdatedAt(LocalDateTime.now());
        return episodeRepository.save(episode);
    }

    /**
     * 调整分集顺序：按传入 id 顺序重写 sortOrder，未出现在列表中的分集保持原相对顺序追加到末尾。
     */
    @Transactional
    public List<Episode> reorderEpisodes(Long projectId, List<Long> episodeIds) {
        if (episodeIds == null || episodeIds.isEmpty()) {
            throw new BusinessException("INVALID", "分集顺序不能为空");
        }
        List<Episode> episodes = episodeRepository.findByProjectIdOrderBySortOrderAsc(projectId);
        Map<Long, Episode> byId = new HashMap<>();
        for (Episode ep : episodes) {
            byId.put(ep.getId(), ep);
        }
        for (Long id : episodeIds) {
            if (!byId.containsKey(id)) {
                throw new BusinessException("INVALID", "分集不属于当前项目: " + id);
            }
        }
        int order = 0;
        for (Long id : new LinkedHashSet<>(episodeIds)) {
            Episode ep = byId.get(id);
            ep.setSortOrder(order++);
            ep.setUpdatedAt(LocalDateTime.now());
        }
        for (Episode ep : episodes) {
            if (!episodeIds.contains(ep.getId())) {
                ep.setSortOrder(order++);
                ep.setUpdatedAt(LocalDateTime.now());
            }
        }
        episodeRepository.saveAll(episodes);
        return getEpisodes(projectId);
    }

    /**
     * 记录项目的「继续创作」指针（最近打开的剧集）
     */
    @Transactional
    public Project markOpened(Long projectId, Long episodeId) {
        Project project = projectRepository.findById(projectId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "项目不存在: " + projectId));
        if (episodeId != null) {
            Episode episode = episodeRepository.findById(episodeId)
                    .orElseThrow(() -> new BusinessException("NOT_FOUND", "分集不存在: " + episodeId));
            if (!episode.getProjectId().equals(projectId)) {
                throw new BusinessException("INVALID", "分集不属于当前项目");
            }
        }
        project.setLastEpisodeId(episodeId);
        project.setLastOpenedAt(LocalDateTime.now());
        return projectRepository.save(project);
    }

    /**
     * 删除分集（级联删除分镜、素材快照与画布布局）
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
        canvasLayoutRepository.deleteByEpisodeId(id);
        episodeRepository.delete(episode);
        log.info("Episode {} deleted with {} shots", id, shots.size());
    }

    /**
     * 合并多个分集：创建新分集，将选中分集的分镜按「原分集排序 → 分镜排序」顺序迁移，
     * 完成后删除源分集（分镜已迁走，不会被级联删除）
     */
    @Transactional
    public Episode mergeEpisodes(Long projectId, String name, List<Long> episodeIds) {
        if (name == null || name.isBlank()) {
            throw new BusinessException("EMPTY", "分集名称不能为空");
        }
        if (episodeIds == null || episodeIds.size() < 2) {
            throw new BusinessException("INVALID", "请至少选择 2 个分集进行合并");
        }

        // 校验分集归属并按原展示顺序排序（sortOrder 升序）
        List<Episode> sources = new ArrayList<>();
        for (Long id : new HashSet<>(episodeIds)) {
            Episode ep = episodeRepository.findById(id)
                    .orElseThrow(() -> new BusinessException("NOT_FOUND", "分集不存在: " + id));
            if (!ep.getProjectId().equals(projectId)) {
                throw new BusinessException("INVALID", "分集不属于当前项目: " + id);
            }
            sources.add(ep);
        }
        sources.sort(Comparator.comparingInt(Episode::getSortOrder));

        // 创建新分集（追加到末尾）
        List<Episode> existing = episodeRepository.findByProjectIdOrderBySortOrderAsc(projectId);
        int nextOrder = existing.stream().mapToInt(Episode::getSortOrder).max().orElse(-1) + 1;
        Episode merged = Episode.builder()
                .projectId(projectId)
                .name(name)
                .status(Episode.Status.PLANNING)
                .sortOrder(nextOrder)
                .source(Episode.Source.USER)
                .pointsUsed(0L)
                .build();
        merged = episodeRepository.save(merged);

        // 按源分集顺序逐个迁移分镜，全局重排序号
        int newOrder = 1;
        int moved = 0;
        for (Episode src : sources) {
            List<Shot> shots = shotRepository.findByEpisodeIdOrderBySortOrderAsc(src.getId());
            for (Shot shot : shots) {
                shot.setEpisodeId(merged.getId());
                shot.setSortOrder(newOrder++);
                shot.setUpdatedAt(LocalDateTime.now());
                shotRepository.save(shot);
                moved++;
            }
            // 分镜已迁移，直接删除空源分集（不触发分镜级联删除）；画布布局随分集清理
            canvasLayoutRepository.deleteByEpisodeId(src.getId());
            episodeRepository.delete(src);
        }

        log.info("Episodes {} merged into new episode {} ({}) with {} shots",
                sources.stream().map(Episode::getId).toList(), merged.getId(), merged.getName(), moved);
        return merged;
    }
}
