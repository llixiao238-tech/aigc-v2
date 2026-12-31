package com.aigc.platform.workshop;

import com.aigc.platform.flow.FlowFastRouterService;
import com.aigc.platform.shared.common.BusinessException;
import com.aigc.platform.shared.storage.AssetStorage;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.time.LocalDateTime;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

/**
 * 项目文件夹服务（单层项目空间 + 画布移入/移出防断链固化 + 软删除回收站）
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ProjectFolderService {

    private static final List<WorkspaceNode.NodeType> NON_MATERIAL_TYPES = List.of(
            WorkspaceNode.NodeType.GROUP,
            WorkspaceNode.NodeType.SEQUENCE,
            WorkspaceNode.NodeType.EDIT
    );

    private final ProjectFolderRepository folderRepository;
    private final ProjectRepository projectRepository;
    private final ProjectService projectService;
    private final ProjectAccessGuard accessGuard;
    private final WorkspaceNodeRepository workspaceNodeRepository;
    private final WorkspaceNodeService workspaceNodeService;
    private final WorkspaceWorkflowGraphRepository workflowGraphRepository;
    private final AssetStorage assetStorage;
    private final ObjectMapper objectMapper;
    private final ObjectProvider<FlowFastRouterService> flowFastRouterServiceProvider;

    @Value("${app.storage.root-dir:data}")
    private String storageRootDir = "data";

    @Transactional(readOnly = true)
    public List<Map<String, Object>> listFolders(String name) {
        Long userId = accessGuard.requireUserId();
        List<ProjectFolder> folders = (name != null && !name.trim().isEmpty())
                ? folderRepository.findByOwnerIdAndDeletedAtIsNullAndNameContainingIgnoreCaseOrderByUpdatedAtDescCreatedAtDesc(userId, name.trim())
                : folderRepository.findByOwnerIdAndDeletedAtIsNullOrderByUpdatedAtDescCreatedAtDesc(userId);
        return folders.stream().map(this::toFolderSummary).toList();
    }

    @Transactional(readOnly = true)
    public Map<String, Object> getFolderDetail(Long folderId) {
        ProjectFolder folder = accessGuard.checkFolder(folderId);
        Map<String, Object> summary = toFolderSummary(folder);
        List<Project> canvases = projectRepository
                .findByFolderIdAndDeletedAtIsNullOrderByUpdatedAtDescCreatedAtDesc(folderId);
        List<Map<String, Object>> canvasDtos = canvases.stream().map(c -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", c.getId());
            m.put("name", c.getName());
            m.put("folderId", c.getFolderId());
            m.put("folderName", folder.getName());
            m.put("status", c.getStatus());
            m.put("aspectRatio", c.getAspectRatio());
            m.put("showType", c.getShowType());
            m.put("coverImage", c.getCoverImage());
            m.put("createdAt", c.getCreatedAt());
            m.put("updatedAt", c.getUpdatedAt());
            return m;
        }).toList();
        summary.put("canvases", canvasDtos);
        return summary;
    }

    @Transactional
    public Map<String, Object> createFolder(String name) {
        Long userId = accessGuard.requireUserId();
        String clean = (name == null || name.trim().isEmpty()) ? "未命名项目" : name.trim();
        if (clean.length() > 80) {
            clean = clean.substring(0, 80);
        }
        LocalDateTime now = LocalDateTime.now();
        ProjectFolder saved = folderRepository.save(ProjectFolder.builder()
                .ownerId(userId)
                .name(clean)
                .status(Project.ProjectStatus.ACTIVE)
                .createdAt(now)
                .updatedAt(now)
                .build());
        return toFolderSummary(saved);
    }

    @Transactional
    public Map<String, Object> updateFolder(Long folderId, String name, Project.ProjectStatus status) {
        ProjectFolder folder = accessGuard.checkFolder(folderId);
        if (name != null && !name.trim().isEmpty()) {
            String clean = name.trim();
            folder.setName(clean.length() > 80 ? clean.substring(0, 80) : clean);
        }
        if (status != null) {
            folder.setStatus(status);
        }
        folder.setUpdatedAt(LocalDateTime.now());
        return toFolderSummary(folderRepository.save(folder));
    }

    @Transactional
    public void moveToTrash(Long folderId) {
        ProjectFolder folder = accessGuard.checkFolder(folderId);
        LocalDateTime now = LocalDateTime.now();
        folder.setDeletedAt(now);
        folder.setUpdatedAt(now);
        folderRepository.save(folder);
        log.info("ProjectFolder {} moved to trash", folderId);
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> listTrash() {
        Long userId = accessGuard.requireUserId();
        return folderRepository.findByOwnerIdAndDeletedAtIsNotNullOrderByDeletedAtDesc(userId)
                .stream().map(this::toFolderSummary).toList();
    }

    @Transactional
    public Map<String, Object> restoreFromTrash(Long folderId) {
        ProjectFolder folder = accessGuard.checkFolder(folderId);
        if (folder.getDeletedAt() == null) {
            throw new BusinessException("INVALID_STATUS", "该项目不在回收站中");
        }
        folder.setDeletedAt(null);
        folder.setUpdatedAt(LocalDateTime.now());
        log.info("ProjectFolder {} restored from trash", folderId);
        return toFolderSummary(folderRepository.save(folder));
    }

    /**
     * 彻底删除回收站中的项目文件夹：
     * 1. 级联彻底删除文件夹内的全部画布（包括画布自己的图谱/快照/剪辑台/生成任务与临时文件）；
     * 2. 删除该项目文件夹名下的全部共享素材节点（WorkspaceNode）；
     * 3. 删除项目文件夹本身；
     * 4. 事务提交后安全递归删除 data/folder/{folderId} 目录。
     */
    @Transactional
    public void purgeFolder(Long folderId) {
        ProjectFolder folder = accessGuard.checkFolder(folderId);
        if (folder.getDeletedAt() == null) {
            throw new BusinessException("INVALID_STATUS", "请先将项目移入回收站后再彻底删除");
        }
        List<Project> canvases = projectRepository.findByFolderId(folderId);
        for (Project canvas : canvases) {
            projectService.deleteProject(canvas.getId());
        }
        workspaceNodeRepository.deleteByFolderId(folderId);
        folderRepository.delete(folder);

        final Long fidToClean = folderId;
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    cleanupFolderStorageDirectory(fidToClean);
                }
            });
        } else {
            cleanupFolderStorageDirectory(fidToClean);
        }
        log.info("ProjectFolder {} permanently purged (canvases={})", folderId, canvases.size());
    }

    /**
     * 移动画布（移入项目 / 移出项目成为独立画布 / 跨项目移动）：
     * - 独立画布 → 移入项目 F：若原画布自带私藏素材，自动包进「来自：{画布名}」分组并入项目 F 素材库，
     *   保留节点 ID 不断链，同时将物理文件固化至 folder/{F}/...；
     * - 项目 A 画布 → 移出项目（或移到项目 B）：项目 A 共享素材原封不动留在项目 A，
     *   自动将该画布工作流图及私有剪辑台(EDIT)中引用的 folder/{A}/... 文件零拷贝固化到 workspace/{canvasId}/...，
     *   并解绑原项目素材库弱指针，确保原项目日后即使被彻底删除，本画布台面与剪辑台也 100% 不裂图。
     */
    @Transactional
    public Project moveCanvas(Long canvasId, Long targetFolderId) {
        Project canvas = projectService.getProject(canvasId);
        Long oldFolderId = canvas.getFolderId();
        if (Objects.equals(oldFolderId, targetFolderId)) {
            return canvas;
        }
        ProjectFolder targetFolder = null;
        if (targetFolderId != null) {
            targetFolder = accessGuard.checkFolder(targetFolderId);
            if (targetFolder.getDeletedAt() != null) {
                throw new BusinessException("INVALID_STATUS", "目标项目位于回收站中，请先恢复后再移入");
            }
        }

        // 1. 独立画布 → 移入项目：将原画布私藏非 EDIT 素材合并进目标项目素材库
        if (oldFolderId == null && targetFolderId != null) {
            mergeStandaloneVaultIntoFolder(canvas, targetFolderId);
        }

        // 2. 从项目 A 移出（到独立画布或项目 B）：固化画布图与私有剪辑台对 folder/{A}/... 的文件引用，防断链
        if (oldFolderId != null) {
            solidifyCanvasReferencesFromFolder(canvasId, oldFolderId);
        }

        LocalDateTime now = LocalDateTime.now();
        canvas.setFolderId(targetFolderId);
        canvas.setUpdatedAt(now);
        Project saved = projectRepository.save(canvas);

        if (targetFolder != null) {
            targetFolder.setUpdatedAt(now);
            folderRepository.save(targetFolder);
        }
        if (oldFolderId != null) {
            folderRepository.findById(oldFolderId).ifPresent(old -> {
                old.setUpdatedAt(now);
                folderRepository.save(old);
            });
        }

        invalidateCachesForMove(canvasId, oldFolderId, targetFolderId);
        log.info("Moved canvas {} from folder {} to folder {}", canvasId, oldFolderId, targetFolderId);
        return saved;
    }

    private void mergeStandaloneVaultIntoFolder(Project canvas, Long targetFolderId) {
        Long canvasId = canvas.getId();
        List<WorkspaceNode> privateNodes = workspaceNodeRepository
                .findByProjectIdAndFolderIdIsNullAndNodeTypeNotOrderBySortOrderAscIdAsc(
                        canvasId, WorkspaceNode.NodeType.EDIT);
        List<WorkspaceNode> movable = privateNodes.stream()
                .filter(n -> !isAgentsDoc(n))
                .toList();
        if (movable.isEmpty()) {
            return;
        }
        // 为避免污染项目根目录并防重名，统一建一个「来自：{画布名}」包裹分组（保留所有子节点原 ID）
        List<WorkspaceNode> folderRoots = workspaceNodeRepository
                .findByFolderIdAndParentIdAndNodeTypeNotOrderBySortOrderAscIdAsc(
                        targetFolderId, null, WorkspaceNode.NodeType.EDIT);
        int nextOrder = folderRoots.stream().mapToInt(WorkspaceNode::getSortOrder).max().orElse(-1) + 1;

        WorkspaceNode wrapper = workspaceNodeRepository.save(WorkspaceNode.builder()
                .projectId(canvasId)
                .folderId(targetFolderId)
                .parentId(null)
                .nodeType(WorkspaceNode.NodeType.GROUP)
                .scopeCategory(WorkspaceNode.ScopeCategory.MEDIA)
                .mediaKind(WorkspaceNode.MediaKind.NONE)
                .title("来自：" + (canvas.getName() != null && !canvas.getName().isBlank() ? canvas.getName().trim() : "画布"))
                .sortOrder(nextOrder)
                .canvasX(60.0).canvasY(60.0).canvasW(560.0).canvasH(240.0)
                .takesJson("[]")
                .recipesJson("[]")
                .updatedAt(LocalDateTime.now())
                .build());

        Set<Long> movableIds = new HashSet<>();
        for (WorkspaceNode n : movable) {
            movableIds.add(n.getId());
        }
        LocalDateTime now = LocalDateTime.now();
        for (WorkspaceNode n : movable) {
            n.setFolderId(targetFolderId);
            if (n.getParentId() == null || !movableIds.contains(n.getParentId())) {
                n.setParentId(wrapper.getId());
            }
            if (n.getTakesJson() != null && !n.getTakesJson().isBlank()) {
                n.setTakesJson(workspaceNodeService.solidifyTakesJsonForVault(canvasId, targetFolderId, n.getTakesJson()));
            }
            n.setUpdatedAt(now);
        }
        workspaceNodeRepository.saveAll(movable);
    }

    /**
     * 将画布工作流图及该画布私有剪辑台(EDIT)中指向 folder/{oldFolderId}/... 的媒体引用，
     * 零拷贝硬链接（失败则复制）到 workspace/{canvasId}/...，并解绑画布节点的旧 vaultNodeId 弱指针。
     */
    private void solidifyCanvasReferencesFromFolder(Long canvasId, Long oldFolderId) {
        String oldPrefix = "folder/" + oldFolderId + "/";
        Pattern refPattern = Pattern.compile("folder/" + oldFolderId + "/[a-zA-Z0-9_./-]+");
        Map<String, String> migratedMap = new HashMap<>();

        // 1. 重写工作流图中的 folder/{oldFolderId}/... 引用并解绑旧素材库弱指针
        workflowGraphRepository.findByProjectId(canvasId).ifPresent(graph -> {
            String rawJson = graph.getGraphJson();
            if (rawJson == null || rawJson.isBlank()) return;
            String rewritten = rewriteFolderRefsInText(rawJson, oldPrefix, refPattern, canvasId, migratedMap);
            String cleaned = clearVaultPointersInGraphJson(rewritten);
            if (!Objects.equals(rawJson, cleaned)) {
                graph.setGraphJson(cleaned);
                graph.setVersion((graph.getVersion() != null ? graph.getVersion() : 1L) + 1L);
                graph.setUpdatedAt(LocalDateTime.now());
                workflowGraphRepository.save(graph);
            }
        });

        // 2. 重写画布私有剪辑台(EDIT)中的 folder/{oldFolderId}/... 引用
        List<WorkspaceNode> editNodes = workspaceNodeRepository
                .findByProjectIdAndNodeTypeOrderBySortOrderAscIdAsc(canvasId, WorkspaceNode.NodeType.EDIT);
        List<WorkspaceNode> dirtyEdits = new ArrayList<>();
        LocalDateTime now = LocalDateTime.now();
        for (WorkspaceNode edit : editNodes) {
            String content = edit.getContentJson();
            if (content == null || !content.contains(oldPrefix)) continue;
            String rewritten = rewriteFolderRefsInText(content, oldPrefix, refPattern, canvasId, migratedMap);
            if (!Objects.equals(content, rewritten)) {
                edit.setContentJson(rewritten);
                edit.setUpdatedAt(now);
                dirtyEdits.add(edit);
            }
        }
        if (!dirtyEdits.isEmpty()) {
            workspaceNodeRepository.saveAll(dirtyEdits);
        }
    }

    private String rewriteFolderRefsInText(String text, String oldPrefix, Pattern refPattern,
                                           Long canvasId, Map<String, String> migratedMap) {
        if (text == null || !text.contains(oldPrefix)) {
            return text;
        }
        Matcher m = refPattern.matcher(text);
        Set<String> foundRefs = new LinkedHashSet<>();
        while (m.find()) {
            foundRefs.add(m.group());
        }
        String out = text;
        for (String oldRef : foundRefs) {
            String newRef = migratedMap.computeIfAbsent(oldRef, ref -> {
                if (!assetStorage.exists(ref)) {
                    return ref;
                }
                try {
                    return assetStorage.linkOrCopy(ref, "workspace", String.valueOf(canvasId));
                } catch (IOException e) {
                    log.warn("Failed to solidify ref {} for canvas {}: {}", ref, canvasId, e.getMessage());
                    return ref;
                }
            });
            if (!Objects.equals(oldRef, newRef)) {
                out = out.replace(oldRef, newRef);
            }
        }
        return out;
    }

    @SuppressWarnings("unchecked")
    private String clearVaultPointersInGraphJson(String graphJson) {
        try {
            Map<String, Object> root = objectMapper.readValue(graphJson, new TypeReference<>() {});
            Object nodesObj = root.get("nodes");
            if (!(nodesObj instanceof List<?> list) || list.isEmpty()) {
                return graphJson;
            }
            boolean changed = false;
            for (Object item : list) {
                if (!(item instanceof Map<?, ?> rawMap)) continue;
                Map<String, Object> node = (Map<String, Object>) rawMap;
                if (node.remove("vaultNodeId") != null) changed = true;
                if (node.remove("materialNodeId") != null) changed = true;
            }
            return changed ? objectMapper.writeValueAsString(root) : graphJson;
        } catch (Exception e) {
            log.debug("Skip clearing vault pointers in graphJson: {}", e.getMessage());
            return graphJson;
        }
    }

    private void invalidateCachesForMove(Long canvasId, Long oldFolderId, Long targetFolderId) {
        flowFastRouterServiceProvider.ifAvailable(r -> {
            r.invalidateMaterialCache(canvasId);
            if (oldFolderId != null) {
                for (Project p : projectRepository.findByFolderId(oldFolderId)) {
                    if (p.getId() != null) r.invalidateMaterialCache(p.getId());
                }
            }
            if (targetFolderId != null) {
                for (Project p : projectRepository.findByFolderId(targetFolderId)) {
                    if (p.getId() != null) r.invalidateMaterialCache(p.getId());
                }
            }
        });
    }

    private boolean isAgentsDoc(WorkspaceNode node) {
        if (node == null || node.getNodeType() != WorkspaceNode.NodeType.DOCUMENT) return false;
        if ("AGENTS.md".equalsIgnoreCase(node.getTitle())) return true;
        return node.getContentJson() != null && node.getContentJson().contains("\"AGENTS_MD\"");
    }

    private Map<String, Object> toFolderSummary(ProjectFolder folder) {
        List<Project> activeCanvases = projectRepository
                .findByFolderIdAndDeletedAtIsNullOrderByUpdatedAtDescCreatedAtDesc(folder.getId());

        // 方案 A：项目文件夹封面优先取「项目共享素材库（Vault）」中的高清图/视频剧照，
        // 与画布的“微缩节点操作台截图”形成鲜明视觉反差；无素材时再温和降级至最近画布封面。
        LinkedHashSet<String> previewSet = new LinkedHashSet<>();
        if (folder.getCoverImage() != null && !folder.getCoverImage().isBlank()) {
            previewSet.add(folder.getCoverImage().trim());
        }

        List<WorkspaceNode> vaultNodes = workspaceNodeRepository
                .findByFolderIdAndNodeTypeNotOrderBySortOrderAscIdAsc(folder.getId(), WorkspaceNode.NodeType.EDIT);
        List<WorkspaceNode> visualAssets = new ArrayList<>();
        for (WorkspaceNode n : vaultNodes) {
            if (n.getNodeType() == WorkspaceNode.NodeType.ASSET && n.getTakesJson() != null && !n.getTakesJson().isBlank()) {
                visualAssets.add(n);
            }
        }
        // 优先展示有定稿标星或最新入库的视觉资产
        visualAssets.sort((a, b) -> {
            boolean aFav = a.getFavoriteTakeId() != null && !a.getFavoriteTakeId().isBlank();
            boolean bFav = b.getFavoriteTakeId() != null && !b.getFavoriteTakeId().isBlank();
            if (aFav != bFav) return aFav ? -1 : 1;
            LocalDateTime ta = a.getUpdatedAt() != null ? a.getUpdatedAt() : a.getCreatedAt();
            LocalDateTime tb = b.getUpdatedAt() != null ? b.getUpdatedAt() : b.getCreatedAt();
            if (ta == null && tb == null) return Long.compare(b.getId(), a.getId());
            if (ta == null) return 1;
            if (tb == null) return -1;
            return tb.compareTo(ta);
        });

        int vaultVisualCount = 0;
        for (WorkspaceNode asset : visualAssets) {
            String ref = extractPrimaryVisualTakeRef(asset);
            if (ref != null && !ref.isBlank()) {
                if (previewSet.add(ref)) {
                    vaultVisualCount++;
                }
                if (previewSet.size() >= 5) break;
            }
        }

        String coverSource = vaultVisualCount > 0 || (folder.getCoverImage() != null && !folder.getCoverImage().isBlank())
                ? "vault"
                : "empty";

        if (previewSet.isEmpty()) {
            for (Project c : activeCanvases) {
                if (c.getCoverImage() != null && !c.getCoverImage().isBlank()) {
                    previewSet.add(c.getCoverImage().trim());
                    coverSource = "canvas";
                    if (previewSet.size() >= 5) break;
                }
            }
        }

        long materialCount = workspaceNodeRepository
                .countByFolderIdAndNodeTypeNotIn(folder.getId(), NON_MATERIAL_TYPES);

        Map<String, Object> map = new LinkedHashMap<>();
        map.put("id", folder.getId());
        map.put("name", folder.getName());
        map.put("status", folder.getStatus());
        map.put("coverImage", folder.getCoverImage());
        map.put("coverPreviews", new ArrayList<>(previewSet));
        map.put("coverSource", coverSource);
        map.put("canvasCount", activeCanvases.size());
        map.put("materialCount", materialCount);
        map.put("deletedAt", folder.getDeletedAt());
        map.put("createdAt", folder.getCreatedAt());
        map.put("updatedAt", folder.getUpdatedAt());
        return map;
    }

    private String extractPrimaryVisualTakeRef(WorkspaceNode asset) {
        try {
            List<Map<String, Object>> takes = objectMapper.readValue(asset.getTakesJson(), new TypeReference<>() {});
            if (takes == null || takes.isEmpty()) return null;
            String favId = asset.getFavoriteTakeId();
            Map<String, Object> picked = null;
            if (favId != null && !favId.isBlank()) {
                for (Map<String, Object> t : takes) {
                    if (favId.equals(String.valueOf(t.get("id"))) && isVisualTake(t)) {
                        picked = t;
                        break;
                    }
                }
            }
            if (picked == null) {
                for (Map<String, Object> t : takes) {
                    if (isVisualTake(t)) {
                        picked = t;
                        break;
                    }
                }
            }
            if (picked == null) return null;
            Object raw = picked.get("fileRef");
            return raw != null ? String.valueOf(raw).trim() : null;
        } catch (Exception e) {
            return null;
        }
    }

    private static boolean isVisualTake(Map<String, Object> take) {
        if (take == null) return false;
        Object status = take.get("status");
        if (status != null) {
            String st = String.valueOf(status).toUpperCase(Locale.ROOT);
            if ("FAILED".equals(st) || "GENERATING".equals(st) || "PENDING".equals(st)) {
                return false;
            }
        }
        Object rawRef = take.get("fileRef");
        if (rawRef == null || String.valueOf(rawRef).isBlank()) return false;
        String kind = take.get("kind") != null ? String.valueOf(take.get("kind")).toUpperCase(Locale.ROOT) : "";
        if ("AUDIO".equals(kind) || "MUSIC".equals(kind)) return false;
        if ("IMAGE".equals(kind) || "VIDEO".equals(kind)) return true;
        String ref = String.valueOf(rawRef).toLowerCase(Locale.ROOT);
        return ref.endsWith(".png") || ref.endsWith(".jpg") || ref.endsWith(".jpeg")
                || ref.endsWith(".webp") || ref.endsWith(".gif") || ref.endsWith(".avif")
                || ref.endsWith(".mp4") || ref.endsWith(".webm") || ref.endsWith(".mov");
    }

    private void cleanupFolderStorageDirectory(Long folderId) {
        if (folderId == null || folderId <= 0) return;
        Path root = Paths.get(storageRootDir != null && !storageRootDir.isBlank() ? storageRootDir : "data")
                .toAbsolutePath()
                .normalize();
        Path scopeDir = root.resolve("folder").normalize();
        if (!scopeDir.startsWith(root) || scopeDir.equals(root)) return;
        Path targetDir = scopeDir.resolve(String.valueOf(folderId)).normalize();
        if (!targetDir.startsWith(scopeDir) || targetDir.equals(scopeDir)) return;
        if (Files.isSymbolicLink(targetDir) || !Files.isDirectory(targetDir)) return;
        try (Stream<Path> walk = Files.walk(targetDir)) {
            List<Path> paths = walk.sorted(Comparator.reverseOrder()).toList();
            for (Path p : paths) {
                Path norm = p.toAbsolutePath().normalize();
                if (!norm.startsWith(targetDir)) continue;
                try {
                    Files.deleteIfExists(norm);
                } catch (IOException ex) {
                    log.warn("Failed to delete folder storage entry {}: {}", norm, ex.getMessage());
                }
            }
        } catch (IOException ex) {
            log.warn("Failed to walk folder storage dir {}: {}", targetDir, ex.getMessage());
        }
    }
}
