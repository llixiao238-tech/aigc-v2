package com.aigc.platform.workshop;

import com.aigc.platform.shared.common.BusinessException;
import com.aigc.platform.shared.context.UserContext;
import com.aigc.platform.shared.task.GenerationJob;
import com.aigc.platform.shared.task.GenerationJobRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 项目数据隔离守卫（多账号数据隔离）
 * 统一解析「资源 → 所属项目」并校验当前登录用户对项目的归属。
 * 历史遗留项目 ownerId 为空时放行，交由迁移脚本回填后自动收紧。
 */
@Component
@RequiredArgsConstructor
public class ProjectAccessGuard {

    /** 分集画布键格式：episode-<eid> */
    private static final Pattern EPISODE_KEY_PATTERN = Pattern.compile("^episode-(\\d+)$");

    private final ProjectRepository projectRepository;
    private final ProjectFolderRepository projectFolderRepository;
    private final EpisodeRepository episodeRepository;
    private final ShotRepository shotRepository;
    private final ScriptRepository scriptRepository;
    private final AssetRepository assetRepository;
    private final OutputRepository outputRepository;
    private final CanvasLayoutRepository canvasLayoutRepository;
    private final GenerationJobRepository generationJobRepository;

    /** 当前登录用户 ID，未登录抛 UNAUTHORIZED */
    public Long requireUserId() {
        Long userId = UserContext.get();
        if (userId == null) {
            throw new BusinessException("UNAUTHORIZED", "请先登录");
        }
        return userId;
    }

    /** 当前登录用户 ID（可为空，不做鉴权） */
    public Long currentUserId() {
        return UserContext.get();
    }

    /** 当前用户名下项目 ID 列表 */
    public List<Long> ownedProjectIds() {
        Long userId = requireUserId();
        return projectRepository.findByOwnerIdAndDeletedAtIsNullOrderByCreatedAtDesc(userId)
                .stream().map(Project::getId).toList();
    }

    /** 按项目 ID 校验归属 */
    public void checkProject(Long projectId) {
        if (projectId == null) {
            throw new BusinessException("INVALID", "缺少项目标识");
        }
        Project project = projectRepository.findById(projectId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "项目不存在: " + projectId));
        checkOwnedProject(project);
    }

    /** 按项目文件夹 ID 校验归属 */
    public ProjectFolder checkFolder(Long folderId) {
        if (folderId == null) {
            throw new BusinessException("INVALID", "缺少项目文件夹标识");
        }
        ProjectFolder folder = projectFolderRepository.findById(folderId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "项目不存在: " + folderId));
        Long userId = requireUserId();
        if (folder.getOwnerId() != null && !folder.getOwnerId().equals(userId)) {
            throw new BusinessException("FORBIDDEN", "无权访问该项目");
        }
        return folder;
    }

    private void checkOwnedProject(Project project) {
        Long userId = requireUserId();
        if (project.getOwnerId() != null && !project.getOwnerId().equals(userId)) {
            throw new BusinessException("FORBIDDEN", "无权访问该项目");
        }
    }

    /** 按分集 ID 校验归属（分集 → 项目） */
    public void checkEpisode(Long episodeId) {
        if (episodeId == null) {
            throw new BusinessException("INVALID", "缺少分集标识");
        }
        Episode episode = episodeRepository.findById(episodeId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "分集不存在: " + episodeId));
        checkProject(episode.getProjectId());
    }

    /** 按分镜 ID 校验归属（分镜 → 分集 → 项目） */
    public void checkShot(Long shotId) {
        if (shotId == null) {
            throw new BusinessException("INVALID", "缺少分镜标识");
        }
        Shot shot = shotRepository.findById(shotId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "分镜不存在: " + shotId));
        checkEpisode(shot.getEpisodeId());
    }

    /** 按素材 ID 校验归属（库素材 projectId 为空，放行） */
    public void checkAsset(Long assetId) {
        if (assetId == null) {
            throw new BusinessException("INVALID", "缺少素材标识");
        }
        Asset asset = assetRepository.findById(assetId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "素材不存在: " + assetId));
        if (asset.getProjectId() != null) {
            checkProject(asset.getProjectId());
        }
    }

    /** 按剧本 ID 校验归属（剧本 → 项目） */
    public void checkScript(Long scriptId) {
        if (scriptId == null) {
            throw new BusinessException("INVALID", "缺少剧本标识");
        }
        Script script = scriptRepository.findById(scriptId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "剧本不存在: " + scriptId));
        checkProject(script.getProjectId());
    }

    /**
     * 按成品 ID 校验归属：
     * 绑定分镜的成品 → 分镜 → 分集 → 项目；游离产出（shotId=0）按生成任务 userId 归属。
     */
    public void checkOutput(Long outputId) {
        if (outputId == null) {
            throw new BusinessException("INVALID", "缺少产出标识");
        }
        Output output = outputRepository.findById(outputId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "产出不存在: " + outputId));
        Long shotId = output.getShotId();
        if (shotId != null && shotId > 0) {
            checkShot(shotId);
            return;
        }
        if (output.getJobId() != null) {
            checkJob(output.getJobId());
        }
    }

    /** 按生成任务 ID 校验归属（任务不存在时拒绝访问，防止已删项目磁盘残留文件被默认放行） */
    public void checkJob(Long jobId) {
        if (jobId == null) {
            throw new BusinessException("INVALID", "缺少任务标识");
        }
        GenerationJob job = generationJobRepository.findById(jobId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "任务不存在或已删除"));
        Long userId = requireUserId();
        if (job.getUserId() != null && !job.getUserId().equals(userId)) {
            throw new BusinessException("FORBIDDEN", "无权访问该任务");
        }
    }

    /**
     * 画布保存归属校验：
     * 已存在行以其 projectId 为准；新建时优先解析分集画布（episode-&lt;eid&gt;），
     * 否则以请求传入的 projectId 为准；两者皆空（无主自由画布）放行。
     */
    public void checkCanvasSave(String canvasKey, Long projectId) {
        CanvasLayout existing = canvasLayoutRepository.findByCanvasKey(canvasKey).orElse(null);
        if (existing != null && existing.getProjectId() != null) {
            checkProject(existing.getProjectId());
            return;
        }
        Long episodeId = parseEpisodeKey(canvasKey);
        if (episodeId != null) {
            checkEpisode(episodeId);
            return;
        }
        if (projectId != null) {
            checkProject(projectId);
        }
    }

    private Long parseEpisodeKey(String canvasKey) {
        if (canvasKey == null) {
            return null;
        }
        Matcher m = EPISODE_KEY_PATTERN.matcher(canvasKey);
        return m.matches() ? Long.parseLong(m.group(1)) : null;
    }
}
