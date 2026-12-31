package com.aigc.platform.workshop;

import com.aigc.platform.flow.FlowFastRouterService;
import com.aigc.platform.shared.common.BusinessException;
import com.aigc.platform.shared.model.AdapterRegistry;
import com.aigc.platform.shared.model.AssetRef;
import com.aigc.platform.shared.model.ModelAdapter;
import com.aigc.platform.shared.model.ModelRequest;
import com.aigc.platform.shared.model.Modality;
import com.aigc.platform.shared.context.UserContext;
import com.aigc.platform.shared.task.GenerationJob;
import com.aigc.platform.shared.task.GenerationJobRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import com.fasterxml.jackson.core.json.JsonReadFeature;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;

/**
 * 项目服务
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ProjectService {

    private final ProjectRepository projectRepository;
    private final ProjectFolderRepository projectFolderRepository;
    private final SettingRepository settingRepository;
    private final GenerationJobRepository jobRepository;
    private final AdapterRegistry adapterRegistry;
    private final EpisodeRepository episodeRepository;
    private final ShotRepository shotRepository;
    private final ShotAssetSnapshotRepository snapshotRepository;
    private final CanvasLayoutRepository canvasLayoutRepository;
    private final ScriptRepository scriptRepository;
    private final WorkspaceWorkflowGraphRepository workspaceWorkflowGraphRepository;
    private final WorkspaceWorkflowVersionRepository workspaceWorkflowVersionRepository;
    private final WorkspaceNodeRepository workspaceNodeRepository;
    private final AssetRepository assetRepository;
    private final ObjectMapper objectMapper;
    private final ObjectProvider<FlowFastRouterService> flowFastRouterServiceProvider;

    @Value("${app.storage.root-dir:data}")
    private String storageRootDir = "data";

    /**
     * 获取当前登录用户 ID（数据隔离），未登录直接抛错
     */
    private Long requireUserId() {
        Long userId = UserContext.get();
        if (userId == null) {
            throw new BusinessException("UNAUTHORIZED", "请先登录");
        }
        return userId;
    }

    /**
     * 校验项目归属（数据隔离）。历史遗留项目 ownerId 为空时放行，交由迁移脚本回填。
     */
    private void checkProjectOwner(Project project) {
        Long userId = UserContext.get();
        if (userId == null) {
            throw new BusinessException("UNAUTHORIZED", "请先登录");
        }
        if (project.getOwnerId() != null && !project.getOwnerId().equals(userId)) {
            throw new BusinessException("FORBIDDEN", "无权访问该项目");
        }
    }

    /**
     * 查询当前用户的项目列表（数据隔离；自动过滤归属已进回收站文件夹的画布）
     */
    @Transactional(readOnly = true)
    public List<Project> listProjects(String name) {
        return listProjects(name, null);
    }

    /**
     * 查询当前用户的画布列表（支持按项目文件夹筛选）
     */
    @Transactional(readOnly = true)
    public List<Project> listProjects(String name, Long folderId) {
        Long userId = requireUserId();
        if (folderId != null) {
            ProjectFolder folder = projectFolderRepository.findById(folderId)
                    .orElseThrow(() -> new BusinessException("NOT_FOUND", "项目不存在: " + folderId));
            if (folder.getOwnerId() != null && !folder.getOwnerId().equals(userId)) {
                throw new BusinessException("FORBIDDEN", "无权访问该项目");
            }
            if (folder.getDeletedAt() != null) {
                return List.of();
            }
            List<Project> list = projectRepository.findByFolderIdAndDeletedAtIsNullOrderByUpdatedAtDescCreatedAtDesc(folderId);
            if (name != null && !name.trim().isEmpty()) {
                String kw = name.trim().toLowerCase();
                return list.stream().filter(p -> p.getName() != null && p.getName().toLowerCase().contains(kw)).toList();
            }
            return list;
        }
        List<Project> raw = (name != null && !name.trim().isEmpty())
                ? projectRepository.findByOwnerIdAndDeletedAtIsNullAndNameContainingIgnoreCase(userId, name.trim())
                : projectRepository.findByOwnerIdAndDeletedAtIsNullOrderByCreatedAtDesc(userId);
        // 隐藏归属「已软删项目文件夹」的画布
        java.util.Set<Long> trashedFolderIds = projectFolderRepository
                .findByOwnerIdAndDeletedAtIsNotNullOrderByDeletedAtDesc(userId)
                .stream().map(ProjectFolder::getId).collect(java.util.stream.Collectors.toSet());
        if (trashedFolderIds.isEmpty()) {
            return raw;
        }
        return raw.stream()
                .filter(p -> p.getFolderId() == null || !trashedFolderIds.contains(p.getFolderId()))
                .toList();
    }

    /**
     * 获取项目详情（含归属校验）
     */
    @Transactional(readOnly = true)
    public Project getProject(Long id) {
        Project project = projectRepository.findById(id)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "项目不存在: " + id));
        checkProjectOwner(project);
        return project;
    }

    /**
     * 创建项目（Phase 4 PB7：去文稿 —— 不再接收 baseText、不再投递 PARSE_PROJECT、
     * 不再写 synopsis；项目直接 ACTIVE，正文以画布文本节点承载）
     */
    @Transactional
    public Project createProject(String name, Project.AspectRatio aspectRatio, Project.ShowType showType) {
        return createProject(name, aspectRatio, showType, null, null, null, null);
    }

    /**
     * 创建项目（可同时绑定项目默认画风 / 光影 / 质感技能）
     */
    @Transactional
    public Project createProject(String name, Project.AspectRatio aspectRatio, Project.ShowType showType,
                                 String styleKey, Long styleSkillId,
                                 Long lightingSkillId, Long textureSkillId) {
        return createProject(name, aspectRatio, showType, styleKey, styleSkillId,
                lightingSkillId, textureSkillId, null, null, null, null, null);
    }

    /**
     * 创建项目（可同时绑定项目默认画风 / 光影 / 质感技能，并确定核心看点和集数 / 时长）
     */
    @Transactional
    public Project createProject(String name, Project.AspectRatio aspectRatio, Project.ShowType showType,
                                 String styleKey, Long styleSkillId,
                                 Long lightingSkillId, Long textureSkillId,
                                 String audience, String emotion, String story,
                                 Integer episodeCount, Integer episodeDuration) {
        return createProject(name, aspectRatio, showType, styleKey, styleSkillId,
                lightingSkillId, textureSkillId, audience, emotion, story, episodeCount, episodeDuration, null);
    }

    /**
     * 创建画布（可选归属指定项目文件夹）
     */
    @Transactional
    public Project createProject(String name, Project.AspectRatio aspectRatio, Project.ShowType showType,
                                 String styleKey, Long styleSkillId,
                                 Long lightingSkillId, Long textureSkillId,
                                 String audience, String emotion, String story,
                                 Integer episodeCount, Integer episodeDuration, Long folderId) {
        Long userId = requireUserId();
        ProjectFolder folder = null;
        if (folderId != null) {
            folder = projectFolderRepository.findById(folderId)
                    .orElseThrow(() -> new BusinessException("NOT_FOUND", "项目不存在: " + folderId));
            if (folder.getOwnerId() != null && !folder.getOwnerId().equals(userId)) {
                throw new BusinessException("FORBIDDEN", "无权访问该项目");
            }
            if (folder.getDeletedAt() != null) {
                throw new BusinessException("INVALID_STATUS", "该项目位于回收站中，无法新建画布");
            }
        }
        Project project = Project.builder()
                .name(name)
                .aspectRatio(aspectRatio)
                .showType(showType)
                .styleKey(styleKey)
                .styleSkillId(styleSkillId)
                .lightingSkillId(lightingSkillId)
                .textureSkillId(textureSkillId)
                .audience(audience)
                .emotion(emotion)
                .story(story)
                .episodeCount(episodeCount)
                .episodeDuration(episodeDuration)
                .folderId(folderId)
                .status(Project.ProjectStatus.ACTIVE)
                .ownerId(userId)
                .build();
        project = projectRepository.save(project);
        if (folder != null) {
            folder.setUpdatedAt(java.time.LocalDateTime.now());
            projectFolderRepository.save(folder);
        }

        // 项目 = 一部剧：创建后不再自动建首集，剧集由用户在项目 Home 中按需创建；
        // 画布随剧集按需创建（canvas_key = episode-<eid>），项目本身不预设画布。
        log.info("Project {} created (folderId={}, canvas-centric, no baseText)", project.getId(), folderId);
        return project;
    }

    /**
     * 更新项目画风与默认技能（项目 Home 中可改；画面比例为项目默认权威值）
     */
    @Transactional
    public Project updateProjectStyle(Long id, Map<String, Object> body) {
        Project project = getProject(id);
        if (body != null) {
            if (body.containsKey("aspectRatio") && body.get("aspectRatio") != null) {
                project.setAspectRatio(Project.AspectRatio.valueOf(String.valueOf(body.get("aspectRatio"))));
            }
            if (body.containsKey("styleKey")) {
                String styleKey = asString(body.get("styleKey"));
                project.setStyleKey(styleKey == null || styleKey.isBlank() || "auto".equals(styleKey) ? null : styleKey);
            }
            if (body.containsKey("styleSkillId")) project.setStyleSkillId(asLong(body.get("styleSkillId")));
            if (body.containsKey("lightingSkillId")) project.setLightingSkillId(asLong(body.get("lightingSkillId")));
            if (body.containsKey("textureSkillId")) project.setTextureSkillId(asLong(body.get("textureSkillId")));
            if (body.containsKey("audience")) project.setAudience(asString(body.get("audience")));
            if (body.containsKey("emotion")) project.setEmotion(asString(body.get("emotion")));
            if (body.containsKey("story")) project.setStory(asString(body.get("story")));
            if (body.containsKey("episodeCount")) project.setEpisodeCount(asInteger(body.get("episodeCount")));
            if (body.containsKey("episodeDuration")) project.setEpisodeDuration(asInteger(body.get("episodeDuration")));
        }
        project.setUpdatedAt(java.time.LocalDateTime.now());
        return projectRepository.save(project);
    }

    /**
     * 保存剧情大纲（结构化 JSON）
     */
    @Transactional
    public Project saveOutline(Long id, String outlineJson) {
        Project project = getProject(id);
        if (outlineJson != null && outlineJson.length() > 200_000) {
            throw new BusinessException("TOO_LONG", "剧情大纲内容过长，请精简后再保存");
        }
        project.setOutlineJson(outlineJson);
        project.setUpdatedAt(java.time.LocalDateTime.now());
        return projectRepository.save(project);
    }

    /**
     * 编辑项目（总纲等）
     */
    @Transactional
    public Project updateProject(Long id, String name, String synopsis) {
        Project project = getProject(id);
        if (name != null) project.setName(name);
        if (synopsis != null) project.setSynopsis(synopsis);
        project.setUpdatedAt(java.time.LocalDateTime.now());
        return projectRepository.save(project);
    }

    /**
     * 设置项目状态（归档 = COMPLETED，恢复 = ACTIVE）
     */
    @Transactional
    public Project setStatus(Long id, Project.ProjectStatus status) {
        Project project = getProject(id);
        project.setStatus(status == null ? Project.ProjectStatus.ACTIVE : status);
        project.setUpdatedAt(java.time.LocalDateTime.now());
        return projectRepository.save(project);
    }
    /**
     * 确认项目入库（PARSING → ACTIVE，或已 ACTIVE 直接返回）
     */
    @Transactional
    public Project confirmProject(Long id) {
        Project project = getProject(id);
        if (project.getStatus() == Project.ProjectStatus.PARSING) {
            project.setStatus(Project.ProjectStatus.ACTIVE);
        }
        project.setUpdatedAt(java.time.LocalDateTime.now());
        return projectRepository.save(project);
    }

    /**
     * 移入回收站（WS-06 软删除）：仅打删除时间戳，数据完整保留，可随时恢复。
     */
    @Transactional
    public Project moveToTrash(Long id) {
        Project project = getProject(id);
        project.setDeletedAt(java.time.LocalDateTime.now());
        project.setUpdatedAt(java.time.LocalDateTime.now());
        log.info("Project {} moved to trash", id);
        return projectRepository.save(project);
    }

    /**
     * 回收站列表（仅本人，按删除时间倒序）
     */
    @Transactional(readOnly = true)
    public List<Project> listTrash() {
        Long userId = requireUserId();
        return projectRepository.findByOwnerIdAndDeletedAtIsNotNullOrderByDeletedAtDesc(userId);
    }

    /**
     * 从回收站恢复项目
     */
    @Transactional
    public Project restoreFromTrash(Long id) {
        Project project = getProject(id);
        if (project.getDeletedAt() == null) {
            throw new BusinessException("INVALID_STATUS", "该项目不在回收站中");
        }
        project.setDeletedAt(null);
        // 若原属项目文件夹已不存在或仍在回收站中，恢复后自动转为独立画布，防止“恢复了却看不见”
        if (project.getFolderId() != null) {
            boolean folderAlive = projectFolderRepository.findById(project.getFolderId())
                    .map(f -> f.getDeletedAt() == null)
                    .orElse(false);
            if (!folderAlive) {
                project.setFolderId(null);
            }
        }
        project.setUpdatedAt(java.time.LocalDateTime.now());
        log.info("Project {} restored from trash", id);
        return projectRepository.save(project);
    }

    /**
     * 彻底删除（仅在回收站中允许）：级联清理剧本、分集、分镜与快照、画布布局、设定及 Flow 工作流画布数据。
     */
    @Transactional
    public void purgeProject(Long id) {
        Project project = getProject(id);
        if (project.getDeletedAt() == null) {
            throw new BusinessException("INVALID_STATUS", "请先将项目移入回收站后再彻底删除");
        }
        deleteProject(id);
    }

    /**
     * 删除项目（级联删除剧本、分集及其分镜/快照、画布布局、设定、项目素材、关联任务、Flow 画布工作流图/历史快照、工作台节点及磁盘目录）。
     * 项目级删除不受「主画布不可删除」保护——整个项目已不存在，所有关联数据库记录与磁盘目录随之彻底清理，
     * 避免 SQLite 复用已删项目 ID 后将旧画布/快照/任务/文件寄生泄漏给新项目。
     */
    @Transactional
    public void deleteProject(Long id) {
        Project project = getProject(id);

        // 提前收集子实体 ID，用于完整级联清理 generation_job（不影响 token_record 历史账单审计）
        // 关键保护：归属项目文件夹的画布彻底删除时，仅清理本画布私有的剪辑台(EDIT)节点，绝不碰项目共享素材！
        boolean inFolder = project.getFolderId() != null;
        List<WorkspaceNode> wsNodes = inFolder
                ? workspaceNodeRepository.findByProjectIdAndNodeTypeOrderBySortOrderAscIdAsc(id, WorkspaceNode.NodeType.EDIT)
                : workspaceNodeRepository.findByProjectIdAndFolderIdIsNullOrderBySortOrderAscIdAsc(id);
        List<Long> wsNodeIds = wsNodes.stream().map(WorkspaceNode::getId).toList();
        List<Script> scripts = scriptRepository.findByProjectId(id);
        List<Long> scriptIds = scripts.stream().map(Script::getId).toList();
        List<Episode> episodes = episodeRepository.findByProjectIdOrderBySortOrderAsc(id);
        List<Long> episodeIds = episodes.stream().map(Episode::getId).toList();
        List<Shot> shots = episodeIds.isEmpty() ? List.of() : shotRepository.findByEpisodeIdIn(episodeIds);
        List<Long> shotIds = shots.stream().map(Shot::getId).toList();

        // 1. 提前收集并清理该项目及其子实体关联的全部 generation_job，防止 SQLite ID 复用后 nodeRuns 寄生复活与磁盘残留
        List<Long> deletedJobIds = new ArrayList<>();
        deletedJobIds.addAll(deleteJobsForTargets("WF_NODE", List.of(id)));
        deletedJobIds.addAll(deleteJobsForTargets("Project", List.of(id)));
        deletedJobIds.addAll(deleteJobsForTargets("WORKSPACE_NODE", wsNodeIds));
        deletedJobIds.addAll(deleteJobsForTargets("Script", scriptIds));
        deletedJobIds.addAll(deleteJobsForTargets("Episode", episodeIds));
        deletedJobIds.addAll(deleteJobsForTargets("EPISODE", episodeIds));
        deletedJobIds.addAll(deleteJobsForTargets("Shot", shotIds));

        // 2. 清理该项目归属的 asset 记录（个人常驻库 projectId=null 的资产不受影响）
        List<Asset> projectAssets = assetRepository.findByScopeInAndProjectId(
                List.of(Asset.Scope.PROJECT, Asset.Scope.LIBRARY), id);
        if (!projectAssets.isEmpty()) {
            assetRepository.deleteAll(projectAssets);
        }

        // 3. 清理 Flow 工作流历史快照、工作流画布图与工作台正式节点
        List<WorkspaceWorkflowVersion> wfVersions =
                workspaceWorkflowVersionRepository.findByProjectIdOrderByCreatedAtDescIdDesc(id);
        if (!wfVersions.isEmpty()) {
            workspaceWorkflowVersionRepository.deleteAll(wfVersions);
        }
        workspaceWorkflowGraphRepository.findByProjectId(id)
                .ifPresent(workspaceWorkflowGraphRepository::delete);
        if (inFolder) {
            workspaceNodeRepository.deleteByProjectIdAndNodeType(id, WorkspaceNode.NodeType.EDIT);
        } else {
            workspaceNodeRepository.deleteByProjectIdAndFolderIdIsNull(id);
        }

        // 4. 清理传统剧集链路与设定
        if (!scripts.isEmpty()) {
            scriptRepository.deleteAll(scripts);
        }
        if (!episodes.isEmpty()) {
            for (Shot shot : shots) {
                snapshotRepository.deleteByShotId(shot.getId());
            }
            if (!shots.isEmpty()) {
                shotRepository.deleteByEpisodeIdIn(episodeIds);
            }
            episodeIds.forEach(canvasLayoutRepository::deleteByEpisodeId);
            episodeRepository.deleteAll(episodes);
        }
        settingRepository.findByProjectId(id).forEach(settingRepository::delete);
        projectRepository.delete(project);
        flowFastRouterServiceProvider.ifAvailable(r -> r.invalidateMaterialCache(id));

        // 5. 事务提交后同步清理项目专属磁盘目录与快路由素材缓存（workspace / voice / project / subtitle / generated/{jobId}）
        final Long projectIdToClean = id;
        final List<Long> jobIdsToClean = List.copyOf(deletedJobIds);
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    flowFastRouterServiceProvider.ifAvailable(r -> r.invalidateMaterialCache(projectIdToClean));
                    cleanupProjectStorageDirectories(projectIdToClean, jobIdsToClean);
                }
            });
        } else {
            cleanupProjectStorageDirectories(projectIdToClean, jobIdsToClean);
        }
    }

    private List<Long> deleteJobsForTargets(String targetType, List<Long> targetIds) {
        if (targetIds == null || targetIds.isEmpty()) {
            return List.of();
        }
        List<Long> ids = new ArrayList<>();
        for (Long tid : targetIds) {
            if (tid == null) continue;
            List<GenerationJob> jobs = jobRepository.findByTargetTypeAndTargetIdOrderByCreatedAtDesc(targetType, tid);
            if (!jobs.isEmpty()) {
                for (GenerationJob j : jobs) {
                    if (j.getId() != null) ids.add(j.getId());
                }
                jobRepository.deleteAll(jobs);
            }
        }
        return ids;
    }

    /**
     * 安全递归删除项目专属磁盘目录（data/workspace/{id}、data/voice/{id}、data/project/{id}、data/subtitle/{id} 及 data/generated/{jobId}）：
     * - 强校验 ID 为正整数；
     * - 对每个目录与子项执行 normalize + startsWith 边界检查并跳过符号链接，杜绝路径穿越；
     * - 不触碰 personal/、canvas/、library/ 等个人常驻或平台公共资产目录。
     */
    private void cleanupProjectStorageDirectories(Long projectId, List<Long> jobIds) {
        if (projectId == null || projectId <= 0) {
            return;
        }
        String safeId = String.valueOf(projectId);
        Path root = Paths.get(storageRootDir != null && !storageRootDir.isBlank() ? storageRootDir : "data")
                .toAbsolutePath()
                .normalize();
        for (String scope : List.of("workspace", "voice", "project", "subtitle")) {
            deleteScopedSubDir(root, scope, safeId);
        }
        if (jobIds != null && !jobIds.isEmpty()) {
            for (Long jid : jobIds) {
                if (jid != null && jid > 0) {
                    deleteScopedSubDir(root, "generated", String.valueOf(jid));
                }
            }
        }
    }

    private void deleteScopedSubDir(Path root, String scope, String safeChildId) {
        Path scopeDir = root.resolve(scope).normalize();
        if (!scopeDir.startsWith(root) || scopeDir.equals(root)) {
            return;
        }
        Path targetDir = scopeDir.resolve(safeChildId).normalize();
        if (!targetDir.startsWith(scopeDir) || targetDir.equals(scopeDir)) {
            return;
        }
        if (Files.isSymbolicLink(targetDir) || !Files.isDirectory(targetDir)) {
            return;
        }
        try (Stream<Path> walk = Files.walk(targetDir)) {
            List<Path> paths = walk.sorted(Comparator.reverseOrder()).toList();
            for (Path p : paths) {
                Path norm = p.toAbsolutePath().normalize();
                if (!norm.startsWith(targetDir)) {
                    continue;
                }
                try {
                    Files.deleteIfExists(norm);
                } catch (IOException ex) {
                    log.warn("Failed to delete project storage entry {}: {}", norm, ex.getMessage());
                }
            }
        } catch (IOException ex) {
            log.warn("Failed to walk project storage dir {}: {}", targetDir, ex.getMessage());
        }
    }

    /**
     * 获取项目设定
     */
    @Transactional(readOnly = true)
    public List<Setting> getSettings(Long projectId, Setting.Category category) {
        getProject(projectId);
        if (category != null) {
            return settingRepository.findByProjectIdAndCategory(projectId, category);
        }
        return settingRepository.findByProjectId(projectId);
    }

    /**
     * 新增设定
     */
    @Transactional
    public Setting createSetting(Long projectId, Setting.Category category, String name, String description) {
        getProject(projectId);
        Setting setting = Setting.builder()
                .projectId(projectId)
                .category(category)
                .name(name)
                .description(description)
                .build();
        return settingRepository.save(setting);
    }

    /**
     * 编辑设定（部分更新：请求体中出现的字段才会被写入）
     */
    @Transactional
    public Setting updateSetting(Long settingId, Map<String, Object> fields) {
        Setting setting = settingRepository.findById(settingId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "设定不存在: " + settingId));
        getProject(setting.getProjectId());
        if (fields != null) {
            if (fields.containsKey("name")) setting.setName(asString(fields.get("name")));
            if (fields.containsKey("description")) setting.setDescription(asString(fields.get("description")));
            if (fields.containsKey("imagePrompt")) setting.setImagePrompt(asString(fields.get("imagePrompt")));
            if (fields.containsKey("fileRef")) setting.setFileRef(asString(fields.get("fileRef")));
            if (fields.containsKey("voiceId")) setting.setVoiceId(asString(fields.get("voiceId")));
            if (fields.containsKey("referenceAudioRef")) setting.setReferenceAudioRef(asString(fields.get("referenceAudioRef")));
            if (fields.containsKey("audioRefs")) setting.setAudioRefs(asJson(fields.get("audioRefs")));
            if (fields.containsKey("locked")) setting.setLocked(asInteger(fields.get("locked")));
            if (fields.containsKey("attributesJson")) setting.setAttributesJson(asJson(fields.get("attributesJson")));
            if (fields.containsKey("refImageRefs")) setting.setRefImageRefs(asJson(fields.get("refImageRefs")));
            if (fields.containsKey("threeViewRefs")) setting.setThreeViewRefs(asJson(fields.get("threeViewRefs")));
            setting.setUpdatedAt(java.time.LocalDateTime.now());
        }
        return settingRepository.save(setting);
    }

    private String asString(Object value) {
        return value == null ? null : String.valueOf(value);
    }

    private Long asLong(Object value) {
        if (value == null) return null;
        if (value instanceof Number number) return number.longValue();
        String text = String.valueOf(value).trim();
        if (text.isEmpty() || "auto".equals(text)) return null;
        try {
            return Long.parseLong(text);
        } catch (NumberFormatException e) {
            return null;
        }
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

    /** 结构化字段既接受 JSON 字符串，也接受对象/数组，统一落库为 JSON 字符串 */
    private String asJson(Object value) {
        if (value == null) {
            return null;
        }
        if (value instanceof String text) {
            return text;
        }
        try {
            return objectMapper.writeValueAsString(value);
        } catch (Exception e) {
            throw new BusinessException("INVALID", "设定属性格式错误");
        }
    }

    /**
     * 删除设定
     */
    @Transactional
    public void deleteSetting(Long settingId) {
        Setting setting = settingRepository.findById(settingId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "设定不存在: " + settingId));
        getProject(setting.getProjectId());
        settingRepository.deleteById(settingId);
    }

    /**
     * 批量删除设定
     */
    @Transactional
    public void batchDeleteSettings(List<Long> settingIds) {
        for (Long settingId : settingIds) {
            Setting setting = settingRepository.findById(settingId)
                    .orElseThrow(() -> new BusinessException("NOT_FOUND", "设定不存在: " + settingId));
            getProject(setting.getProjectId());
        }
        settingRepository.deleteAllById(settingIds);
    }

    /**
     * 查询项目相关的 Job
     */
    @Transactional(readOnly = true)
    public List<GenerationJob> getProjectJobs(Long projectId) {
        getProject(projectId);
        return jobRepository.findByTargetTypeAndTargetIdOrderByCreatedAtDesc("Project", projectId);
    }

    /**
     * 根据设定类别和生成类型构建提示词
     */
    private String buildPrompt(Setting setting, Project.ShowType showType) {
        return buildPrompt(setting, showType, null);
    }

    /**
     * 根据设定类别和生成类型构建提示词
     *
     * @param genType 生成类型（PORTRAIT_AND_FULLBODY / FULLBODY / THREE_VIEW），仅对 ROLE 生效，null 则默认大头照+全身照
     */
    private String buildPrompt(Setting setting, Project.ShowType showType, String genType) {
        // 按类别区分（不再自动注入剧目类型对应的画风描述，风格由用户自行定义）
        String categorySuffix = switch (setting.getCategory()) {
            case ROLE -> {
                String roleSuffix = switch (genType) {
                    case "FULLBODY" ->
                            "，角色全身参考图：一张全身照（完整展示体型、服饰版型、配色、配饰、道具，站姿端正，正面或微侧）。" +
                            "严格按照文本描述还原角色形象，精准还原人物体型、五官、发型、服饰版型、配饰、道具、身体特征与整体气质。" +
                            "线条干净利落、结构严谨规范、透视标准准确、细节完整清晰，纯白纯色背景，无多余杂物，高清画质，专业级角色设定稿。";
                    case "THREE_VIEW" ->
                            "，角色三视图参考图：正面、侧面、背面三个视角的全身照并排展示，" +
                            "三个视角中角色形象必须完全一致：五官、发型、体型、服饰、配饰、气质统一。" +
                            "严格按照文本描述还原角色形象，精准还原人物体型、五官、发型、服饰版型、配饰、道具、身体特征与整体气质。" +
                            "线条干净利落、结构严谨规范、透视标准准确、细节完整清晰，纯白纯色背景，无多余杂物，高清画质，专业级角色设定表。";
                    default ->
                            "，角色参考图组合：一张正面大头照（面部特写，仅保留面部区域，无表情最佳，尽量减少肩颈与背景干扰元素）" +
                            "+ 一张全身照（完整展示体型、服饰版型、配色、配饰、道具，站姿端正，正面或微侧）。" +
                            "大头照与全身照中的角色形象必须完全一致：五官、发型、体型、服饰、配饰、气质统一。";
                };
                yield roleSuffix +
                    "严格按照文本描述还原角色形象，精准还原人物体型、五官、发型、服饰版型、配饰、道具、身体特征与整体气质。" +
                    "比例严格统一、结构对称、人体解剖合理、服饰纹理清晰、配饰结构完整、无透视错误、无肢体变形、无细节缺失、" +
                    "线条锐利工整。" +
                    "【强制禁止】多余背景/场景/杂物/文字水印；人体结构畸形/比例崩坏/肢体扭曲/透视错误；" +
                    "服饰/发型/配饰在各视图中不一致；多余人物/生物/特效/光影干扰主体；" +
                    "画风混乱/线条杂乱/模糊不清/低画质噪点；露骨/低俗/血腥/暴力/惊悚/猎奇元素；" +
                    "版权角色/明星脸/侵权形象/敏感标识；角色姿态歪斜/站位不统一/视角混乱。";
            }
            case PROP ->
                    "，纯白背景无阴影，物品居中展示，细节完整清晰，结构对称，材质纹理真实，光影均匀，专业级物品设定稿。" +
                    "透视准确、边缘干净、色彩还原真实。" +
                    "【强制禁止】多余背景/杂物/文字水印；结构畸形/透视错误；模糊不清/低画质噪点；" +
                    "画风与项目设定风格不一致。";
            case SCENE ->
                    "，场景构图完整，空间层次分明，光影氛围准确，透视关系正确，" +
                    "色彩风格与项目设定一致，专业级场景概念设计。" +
                    "【强制禁止】画面模糊/细节缺失；透视错误/比例失调；画风偏离项目设定风格。";
            case STORY_SUMMARY ->
                    "，故事梗概参考图：叙事性构图，画面完整呈现故事核心场景与人物关系，" +
                    "光影氛围烘托情感基调，色调与整体项目风格高度统一，" +
                    "构图平衡主次分明，细节丰富但不杂乱，专业级概念设计图。" +
                    "【强制禁止】画面碎片化/信息混乱；画风与项目设定不符；" +
                    "氛围基调偏离故事调性；透视/比例严重失实。";
            case ART_STYLE ->
                    "，艺术风格参考图：精准还原视觉语言规范——包括色彩体系、光影基调、材质质感、构图范式与线条风格，" +
                    "确保整体艺术方向统一，专业级风格定义插画。" +
                    "【强制禁止】风格混用/杂糅；细节风格不一致；画面元素与风格规范冲突。";
            case OTHER -> "";
        };

        // 通用画质与合规约束（所有类别统一追加）
        String commonQuality = "，高清画质，细节丰富，色彩自然，光影柔和，无字幕，无水印，无Logo，画面稳定无畸形。";

        return setting.getName() + ": " +
                (setting.getImagePrompt() != null && !setting.getImagePrompt().isBlank()
                        ? setting.getImagePrompt()
                        : (setting.getDescription() != null ? setting.getDescription() : "")) +
                categorySuffix + commonQuality;
    }

    /**
     * AI 完善主体生图提示词：结合主体信息与引导式回答，输出一段可直接用于绘图的提示词
     */
    public Map<String, String> composeSettingPrompt(Long projectId, Map<String, Object> body) {
        Project project = getProject(projectId);
        String category = textValue(body.get("category"));
        String categoryLabel = switch (category == null ? "" : category) {
            case "ROLE" -> "角色";
            case "SCENE" -> "场景";
            case "PROP" -> "物品";
            default -> "主体";
        };

        StringBuilder prompt = new StringBuilder();
        prompt.append("你是资深短剧美术指导，请为以下").append(categoryLabel).append("撰写一段可直接用于 AI 绘图的视觉提示词。\n");
        prompt.append("项目：").append(project.getName()).append("\n");
        appendIfPresent(prompt, "故事看点", project.getStory());
        appendIfPresent(prompt, "情绪基调", project.getEmotion());
        appendIfPresent(prompt, "主体名称", textValue(body.get("name")));
        appendIfPresent(prompt, "主体描述", textValue(body.get("description")));
        appendIfPresent(prompt, "引导回答", textValue(body.get("answers")));
        prompt.append("""

                要求：
                1. 只输出一段中文提示词（150-250 字），不要解释、不要分点、不要 markdown；
                2. 覆盖外形、五官/结构、发型、服饰/材质、配饰、气质与光影；
                3. 明确纯色背景、高清、设定稿风格，便于后续多视图保持形象一致。
                """);

        ModelAdapter adapter = adapterRegistry.getAdapter(Modality.TEXT);
        ModelRequest request = ModelRequest.builder()
                .modality(Modality.TEXT)
                .prompt(prompt.toString())
                .scene("GENERATE_PROMPT_INSPIRATION")
                .build();

        log.info("ComposeSettingPrompt: calling LLM for project {} category={}", projectId, category);
        var response = adapter.invoke(request);
        String content = response.getContent() != null ? response.getContent().trim() : "";
        if (content.isEmpty()) {
            throw new BusinessException("EMPTY_RESULT", "AI 未返回提示词，请重试");
        }
        if (content.startsWith("```")) {
            int idx = content.indexOf('\n');
            if (idx > 0) content = content.substring(idx + 1);
        }
        if (content.endsWith("```")) content = content.substring(0, content.length() - 3);
        return Map.of("prompt", content.trim());
    }

    /* ==================== 主体生成 Agent ==================== */

    private static final List<String> AGENT_VIEW_KEYS = List.of(
            "MAIN", "OUTFIT", "CLOSEUP", "CLOSEUP_MAIN", "THREE_VIEW", "CLOSEUP_THREE", "GROUP");

    private static final Map<String, String> AGENT_VOICE_LABELS = Map.of(
            "zh-CN-female-warm", "温暖女声",
            "zh-CN-female-young-clear", "清亮少女",
            "zh-CN-male-old-warm", "沧桑男声",
            "zh-CN-male-steady", "沉稳男声");

    /**
     * 主体生成 Agent
     * 首轮根据需求返回 3-5 个澄清问题（含“需要生成哪些素材”），收到回答后返回可执行的生成方案。
     *
     * body: { mode: "new"|"existing", subjectId, prompt, history: [{question, answer}] }
     */
    public Map<String, Object> subjectAgent(Long projectId, Map<String, Object> body) {
        Project project = getProject(projectId);
        boolean existing = "existing".equals(textValue(body.get("mode")));
        String idea = textValue(body.get("prompt"));
        if (idea == null || idea.isBlank()) {
            throw new BusinessException("EMPTY", "请先描述你想生成的主体");
        }

        Setting subject = null;
        if (existing) {
            Long subjectId = asLong(body.get("subjectId"));
            if (subjectId == null) {
                throw new BusinessException("EMPTY", "请选择要补充素材的主体");
            }
            subject = settingRepository.findById(subjectId)
                    .orElseThrow(() -> new BusinessException("NOT_FOUND", "主体不存在: " + subjectId));
            if (!projectId.equals(subject.getProjectId())) {
                throw new BusinessException("FORBIDDEN", "该主体不属于当前项目");
            }
        }

        List<String[]> history = parseAgentHistory(body.get("history"));

        StringBuilder prompt = new StringBuilder();
        prompt.append("你是短剧团队的「主体生成 Agent」，擅长为角色、场景、物品设计视觉形象，并与创作者多轮沟通明确细节。\n\n");
        prompt.append("项目：").append(project.getName()).append("\n");
        appendIfPresent(prompt, "故事看点", project.getStory());
        appendIfPresent(prompt, "情绪基调", project.getEmotion());

        // 生成风格技能：把技能库中选中的画风片段作为约束写入上下文
        if (body.get("skills") instanceof List<?> skills && !skills.isEmpty()) {
            StringBuilder fragments = new StringBuilder();
            for (Object item : skills) {
                if (!(item instanceof Map<?, ?> map)) continue;
                String name = map.get("name") == null ? "" : String.valueOf(map.get("name")).trim();
                String fragment = map.get("promptFragment") == null ? "" : String.valueOf(map.get("promptFragment")).trim();
                if (fragment.isEmpty()) continue;
                fragments.append("- ").append(name.isEmpty() ? "风格" : name).append("：").append(fragment).append("\n");
            }
            if (fragments.length() > 0) {
                prompt.append("\n【风格技能约束（生图提示词必须体现）】\n").append(fragments);
            }
        }

        if (subject != null) {
            prompt.append("\n【已有主体卡片】\n");
            prompt.append("- 类别：").append(settingCategoryLabel(subject.getCategory())).append("\n");
            prompt.append("- 名称：").append(subject.getName()).append("\n");
            appendIfPresent(prompt, "- 描述", subject.getDescription());
            appendIfPresent(prompt, "- 现有生图提示词", subject.getImagePrompt());
            StringBuilder owned = new StringBuilder();
            if (subject.getFileRef() != null && !subject.getFileRef().isBlank()) owned.append("主视图 ");
            if (subject.getThreeViewRefs() != null && !subject.getThreeViewRefs().isBlank()) owned.append("三视图 ");
            if (subject.getReferenceAudioRef() != null && !subject.getReferenceAudioRef().isBlank()) owned.append("参考音频 ");
            prompt.append("- 已有素材：").append(owned.length() == 0 ? "无" : owned.toString().trim()).append("\n");
        } else {
            prompt.append("\n【任务】从零新建一个主体。\n");
        }

        prompt.append("\n用户需求：\n").append(idea).append("\n");
        if (!history.isEmpty()) {
            prompt.append("\n【用户已确认的细节】\n");
            for (String[] qa : history) {
                prompt.append("- ").append(qa[0]).append("：").append(qa[1]).append("\n");
            }
        }

        boolean firstRound = history.isEmpty();
        prompt.append("""
                输出要求：
                1. 只输出一个 JSON 对象，不要 markdown、不要解释。
                """);
        if (firstRound) {
            prompt.append("""
                    2. 本轮为首次需求，必须输出问题，不要给方案。
                    3. 问题形式：
                    {"type":"questions","intro":"一句话引导","questions":[{"question":"问题","options":["选项1","选项2","选项3"]}]}
                    - 一次提出 3-5 个问题，每题 3-4 个具体、可直接采用的选项；
                    - options 必须是 JSON 字符串数组，形如 ["选项1","选项2"]，不要用引号把整个数组包成字符串；
                    - 问题要结合项目与用户需求，覆盖外观/气质/服饰或材质/光影等关键视觉细节；
                    - 最后一个问题必须询问“这次需要生成哪些素材”，选项覆盖 主视图+三视图 / 主视图+特写 / 全套视图 等组合。
                    """);
        } else {
            prompt.append("""
                    2. 用户已回答上面全部问题，本轮禁止再提问，直接输出生成方案。
                    3. 方案形式：
                    {"type":"plan","plan":{"category":"ROLE|SCENE|PROP","name":"名称","description":"120字以内的设定描述","imagePrompt":"150-250字可直接用于绘图的中文提示词","views":["MAIN","THREE_VIEW"],"voiceId":"","voiceLabel":"","needAudio":false,"note":"一句话说明"}}
                    """);
        }
        prompt.append("""
                4. views 从 MAIN、OUTFIT、CLOSEUP、CLOSEUP_MAIN、THREE_VIEW、CLOSEUP_THREE、GROUP 中选 1-4 个；角色默认 MAIN+THREE_VIEW，场景/物品只允许 MAIN；
                - 角色可给出 voiceId（zh-CN-female-warm / zh-CN-female-young-clear / zh-CN-male-old-warm / zh-CN-male-steady），不需要时留空字符串；
                - needAudio 表示是否需要用户额外上传参考音频，仅角色可为 true；
                - existing 模式：category 必须沿用原类别，name 一般沿用原名，imagePrompt 在原信息基础上结合用户新需求重写。
                """);

        ModelAdapter adapter = adapterRegistry.getAdapter(Modality.TEXT);
        ModelRequest request = ModelRequest.builder()
                .modality(Modality.TEXT)
                .prompt(prompt.toString())
                .scene("SUBJECT_AGENT")
                .build();

        log.info("SubjectAgent: project={} existing={} firstRound={}", projectId, existing, firstRound);
        JsonNode root = null;
        String raw = "";
        // 模型偶发输出非法 JSON，解析失败时自动重试一次，避免直接抛错
        for (int attempt = 1; attempt <= 2 && root == null; attempt++) {
            var response = adapter.invoke(request);
            raw = response.getContent() == null ? "" : response.getContent().trim();
            root = parseAgentJson(raw);
        }
        if (root == null) {
            log.warn("SubjectAgent: raw output unparsable: {}",
                    raw.length() > 2000 ? raw.substring(0, 2000) + "..." : raw);
        }

        if (root != null && "questions".equals(root.path("type").asText())) {
            List<Map<String, Object>> questions = new ArrayList<>();
            for (JsonNode q : root.path("questions")) {
                String text = q.path("question").asText("").trim();
                if (text.isEmpty()) continue;
                List<String> options = new ArrayList<>();
                JsonNode optsNode = q.path("options");
                // 模型偶尔把选项数组序列化成字符串（"options":"[\"A\",\"B\"]"），这里兼容展开
                if (optsNode.isTextual()) {
                    String rawOptions = optsNode.asText("").trim();
                    JsonNode parsedOptions = parseAgentArray(rawOptions);
                    if (parsedOptions != null) {
                        optsNode = parsedOptions;
                    } else if (!rawOptions.isEmpty()) {
                        for (String part : rawOptions.split("[\\n;；、]")) {
                            String option = part.trim();
                            if (!option.isEmpty()) options.add(option);
                        }
                    }
                }
                for (JsonNode opt : optsNode) {
                    String option = opt.isTextual() ? opt.asText("").trim()
                            : opt.path("title").asText(opt.path("label").asText("")).trim();
                    if (!option.isEmpty()) options.add(option);
                }
                if (options.isEmpty()) continue;
                Map<String, Object> item = new LinkedHashMap<>();
                item.put("question", text);
                item.put("options", options);
                questions.add(item);
            }
            if (!questions.isEmpty()) {
                Map<String, Object> result = new LinkedHashMap<>();
                result.put("type", "questions");
                result.put("intro", root.path("intro").asText(""));
                result.put("questions", questions);
                return result;
            }
        }

        if (root != null && "plan".equals(root.path("type").asText())) {
            Map<String, Object> result = new LinkedHashMap<>();
            result.put("type", "plan");
            result.put("plan", normalizeAgentPlan(root.path("plan"), subject));
            return result;
        }

        // 模型漏掉外层包裹时，直接把根节点当方案
        if (root != null && root.has("name") && root.has("imagePrompt")) {
            Map<String, Object> result = new LinkedHashMap<>();
            result.put("type", "plan");
            result.put("plan", normalizeAgentPlan(root, subject));
            return result;
        }

        throw new BusinessException("PARSE_ERROR", "AI 返回格式异常，请重试");
    }

    /** 归一化 Agent 方案：约束类别、视图、音色，避免模型自由发挥 */
    private Map<String, Object> normalizeAgentPlan(JsonNode node, Setting subject) {
        String fallbackCategory = subject != null ? subject.getCategory().name() : "ROLE";
        String category = node.path("category").asText(fallbackCategory).trim().toUpperCase();
        if (!List.of("ROLE", "SCENE", "PROP").contains(category)) {
            category = fallbackCategory;
        }

        String name = node.path("name").asText("").trim();
        if (name.isEmpty()) {
            name = subject != null ? subject.getName() : "未命名主体";
        }
        String description = node.path("description").asText("").trim();
        String imagePrompt = node.path("imagePrompt").asText("").trim();
        if (imagePrompt.isEmpty()) {
            imagePrompt = description;
        }

        List<String> views = new ArrayList<>();
        for (JsonNode view : node.path("views")) {
            String key = view.asText("").trim().toUpperCase();
            if (AGENT_VIEW_KEYS.contains(key) && !views.contains(key)) {
                views.add(key);
            }
        }
        if (views.isEmpty()) {
            views.add("MAIN");
        }
        if (!"ROLE".equals(category)) {
            views.removeIf(key -> !"MAIN".equals(key));
        }

        String voiceId = node.path("voiceId").asText("").trim();
        if (!"ROLE".equals(category) || !AGENT_VOICE_LABELS.containsKey(voiceId)) {
            voiceId = "";
        }

        Map<String, Object> plan = new LinkedHashMap<>();
        plan.put("category", category);
        plan.put("name", name);
        plan.put("description", description);
        plan.put("imagePrompt", imagePrompt);
        plan.put("views", views);
        plan.put("voiceId", voiceId);
        plan.put("voiceLabel", voiceId.isEmpty() ? "" : AGENT_VOICE_LABELS.get(voiceId));
        plan.put("needAudio", "ROLE".equals(category) && node.path("needAudio").asBoolean(false));
        plan.put("note", node.path("note").asText(""));
        return plan;
    }

    private List<String[]> parseAgentHistory(Object value) {
        List<String[]> list = new ArrayList<>();
        if (!(value instanceof List<?> items)) {
            return list;
        }
        for (Object item : items) {
            if (!(item instanceof Map<?, ?> map)) continue;
            Object questionValue = map.get("question");
            Object answerValue = map.get("answer");
            String question = questionValue == null ? "" : String.valueOf(questionValue).trim();
            String answer = answerValue == null ? "" : String.valueOf(answerValue).trim();
            if (!question.isEmpty() && !answer.isEmpty()) {
                list.add(new String[]{question, answer});
            }
        }
        return list;
    }

    private JsonNode parseAgentJson(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        String text = raw.trim();
        if (text.startsWith("```")) {
            int idx = text.indexOf('\n');
            if (idx > 0) text = text.substring(idx + 1);
            if (text.endsWith("```")) text = text.substring(0, text.length() - 3);
        }
        int start = text.indexOf('{');
        int end = text.lastIndexOf('}');
        if (start < 0 || end <= start) {
            return null;
        }
        String json = text.substring(start, end + 1);
        JsonNode node = readAgentJson(json);
        if (node == null) {
            // 模型常把 options 数组写成 "options":"["A","B"]"，内层引号未转义导致整体非法
            String repaired = repairAgentOptions(json);
            if (!repaired.equals(json)) {
                log.info("SubjectAgent: repaired stringified options");
                node = readAgentJson(repaired);
            }
        }
        if (node == null) {
            log.warn("SubjectAgent: JSON parse failed");
        }
        return node;
    }

    /** 宽松解析：允许未转义控制字符、单引号、尾逗号 */
    private JsonNode readAgentJson(String json) {
        try {
            ObjectMapper lenient = objectMapper.copy()
                    .configure(JsonReadFeature.ALLOW_UNESCAPED_CONTROL_CHARS.mappedFeature(), true)
                    .configure(JsonReadFeature.ALLOW_SINGLE_QUOTES.mappedFeature(), true)
                    .configure(JsonReadFeature.ALLOW_TRAILING_COMMA.mappedFeature(), true);
            return lenient.readTree(json);
        } catch (Exception e) {
            log.warn("SubjectAgent: JSON parse failed: {}", e.getMessage());
            return null;
        }
    }

    /**
     * 把 "options":"["A","B"]" 修复为 "options":["A","B"]。
     * 模型常写坏两种形态：内层引号未转义、或数组元素缺引号；
     * 这里直接按逗号切分元素并重新序列化成合法数组。
     */
    private String repairAgentOptions(String json) {
        StringBuilder out = new StringBuilder();
        int cursor = 0;
        while (true) {
            int keyIdx = json.indexOf("\"options\"", cursor);
            if (keyIdx < 0) {
                out.append(json.substring(cursor));
                return out.toString();
            }
            int colon = json.indexOf(':', keyIdx + 9);
            int quote = colon < 0 ? -1 : colon + 1;
            while (quote >= 0 && quote < json.length() && Character.isWhitespace(json.charAt(quote))) quote++;
            if (quote < 0 || quote >= json.length() || json.charAt(quote) != '"') {
                out.append(json, cursor, keyIdx + 9);
                cursor = keyIdx + 9;
                continue;
            }
            int open = json.indexOf('[', quote);
            int close = open < 0 ? -1 : json.indexOf(']', open + 1);
            List<String> items = close < 0 ? List.of()
                    : splitAgentOptions(json.substring(open + 1, close));
            if (items.size() < 2) {
                out.append(json, cursor, keyIdx + 9);
                cursor = keyIdx + 9;
                continue;
            }
            out.append(json, cursor, quote).append(toAgentArrayJson(items));
            int after = close + 1;
            if (after < json.length() && json.charAt(after) == '"') after++;
            cursor = after;
        }
    }

    /** 把损坏的选项文本按逗号切分，去掉残留引号与空白 */
    private List<String> splitAgentOptions(String inner) {
        List<String> items = new ArrayList<>();
        String[] parts = inner.contains("\",\"") ? inner.split("\",\"") : inner.split(",");
        for (String part : parts) {
            String item = part.trim();
            while (item.startsWith("\"") || item.startsWith("'")) item = item.substring(1).trim();
            while (item.endsWith("\"") || item.endsWith("'")) {
                item = item.substring(0, item.length() - 1).trim();
            }
            if (!item.isEmpty()) items.add(item);
        }
        return items;
    }

    private String toAgentArrayJson(List<String> items) {
        try {
            return objectMapper.writeValueAsString(items);
        } catch (Exception e) {
            return "[]";
        }
    }

    /** 解析被模型序列化成字符串的数组（"options":"[...]"） */
    private JsonNode parseAgentArray(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        String text = raw.trim();
        int start = text.indexOf('[');
        int end = text.lastIndexOf(']');
        if (start < 0 || end <= start) {
            return null;
        }
        try {
            JsonNode node = objectMapper.readTree(text.substring(start, end + 1));
            return node != null && node.isArray() ? node : null;
        } catch (Exception e) {
            return null;
        }
    }

    private String settingCategoryLabel(Setting.Category category) {
        if (category == null) {
            return "其他";
        }
        return switch (category) {
            case ROLE -> "角色";
            case SCENE -> "场景";
            case PROP -> "物品";
            default -> "其他";
        };
    }

    private void appendIfPresent(StringBuilder sb, String label, String value) {
        if (value != null && !value.isBlank()) {
            sb.append(label).append("：").append(value.trim()).append("\n");
        }
    }

    private String textValue(Object value) {
        return value == null ? null : String.valueOf(value).trim();
    }

    /**
     * AI 生成设定图片（同步调用图像模型）
     *
     * @param settingId 设定 ID
     * @param prompt    提示词（用户编辑的补充说明，可为 null）
     * @param imageSize 图片尺寸，如 "2560x1440"
     * @param showType  剧目类型（传此参数则使用增强提示词模板）
     * @param model     图像模型 ID（可为 null，则使用适配器默认模型）
     * @return 生成的图片 fileRef
     */
    public String generateSettingImage(Long settingId, String prompt, String imageSize, Project.ShowType showType, String model, String genType) {
        return generateSettingImage(settingId, prompt, imageSize, showType, model, genType, null);
    }

    /**
     * AI 生成设定图片（支持参考图，图生图模型会以参考图约束形象一致性）
     */
    public String generateSettingImage(Long settingId, String prompt, String imageSize, Project.ShowType showType,
                                       String model, String genType, List<String> refImageRefs) {
        return generateSettingImage(settingId, prompt, imageSize, showType, model, genType, refImageRefs, null, null);
    }

    /**
     * AI 生成设定图片（支持参考图与清晰度 / 画幅参数，供不同模型的适配器取用）
     */
    public String generateSettingImage(Long settingId, String prompt, String imageSize, Project.ShowType showType,
                                       String model, String genType, List<String> refImageRefs,
                                       String aspectRatio, String resolution) {
        Setting setting = settingRepository.findById(settingId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "设定不存在: " + settingId));
        getProject(setting.getProjectId());

        // 有 showType 则走增强模板（风格前缀 + 类别后缀 + 强制禁止项）
        // 前端传的 prompt 作为额外补充说明附加
        String finalPrompt;
        if (showType != null) {
            finalPrompt = buildPrompt(setting, showType, genType);
            if (prompt != null && !prompt.isBlank()) {
                finalPrompt += "\n\n额外补充：" + prompt;
            }
        } else {
            // 无 showType 时保持向后兼容
            finalPrompt = prompt != null ? prompt : buildPrompt(setting, null);
        }

        // 构建参数：size 和 model 均通过 params 传递给适配器
        java.util.HashMap<String, Object> params = new java.util.HashMap<>();
        if (imageSize != null) {
            params.put("size", imageSize);
        }
        if (model != null && !model.isBlank()) {
            params.put("model", model);
        }
        // 清晰度 / 画幅：Qwen 等模型按 resolution + aspect_ratio 出图，Seedream 继续用 size
        if (aspectRatio != null && !aspectRatio.isBlank()) {
            params.put("aspectRatio", aspectRatio);
        }
        if (resolution != null && !resolution.isBlank()) {
            params.put("resolution", resolution);
        }

        List<AssetRef> references = refImageRefs == null ? null : refImageRefs.stream()
                .filter(ref -> ref != null && !ref.isBlank())
                .map(ref -> AssetRef.builder().fileRef(ref).build())
                .toList();

        // 无事务：调用图像模型（避免长时间持有 DB 连接）
        ModelAdapter adapter = adapterRegistry.getAdapterForModel(Modality.IMAGE, model);
        ModelRequest request = ModelRequest.builder()
                .modality(Modality.IMAGE)
                .prompt(finalPrompt)
                .scene("GENERATE_ASSET")
                .params(params.isEmpty() ? null : params)
                .references(references == null || references.isEmpty() ? null : references)
                .build();

        var response = adapter.invoke(request);
        String fileRef = response.getContent();

        // 短事务：仅保存结果
        setting.setFileRef(fileRef);
        settingRepository.save(setting);

        log.info("Setting image generated for setting {}: fileRef={}", settingId, fileRef);
        return fileRef;
    }
}