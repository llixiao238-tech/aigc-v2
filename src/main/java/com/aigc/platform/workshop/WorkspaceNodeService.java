package com.aigc.platform.workshop;

import com.aigc.platform.flow.FlowFastRouterService;
import com.aigc.platform.shared.common.BusinessException;
import com.aigc.platform.shared.common.FileController;
import com.aigc.platform.shared.common.SqliteBusyRetry;
import com.aigc.platform.shared.context.UserContext;
import com.aigc.platform.shared.storage.AssetStorage;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody;
import ws.schild.jave.process.ffmpeg.DefaultFFMPEGLocator;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.concurrent.TimeUnit;
import java.util.stream.Collectors;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

/**
 * 统一工作台节点服务（Single Source of Truth）
 * 负责项目节点树 CRUD、从旧实体无损自动初始化、二维画布批量坐标保存、
 * 媒体上传落点、剪辑台 MP4 合成与剪映草稿（draft_info.json）打包导出。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class WorkspaceNodeService {

    private static final int MAX_CONTAINER_DEPTH = 5;
    private static final int FFMPEG_OUTPUT_TAIL_MAX_BYTES = 32 * 1024;
    private static final long FFMPEG_TIMEOUT_SECONDS = 120L;
    private static final long FFMPEG_PROBE_TIMEOUT_SECONDS = 15L;
    private static final DateTimeFormatter ISO_FMT = DateTimeFormatter.ISO_LOCAL_DATE_TIME;

    // 与前端 canvasLayout.ts 完全同构的画布几何常数
    private static final double LEAF_W = 256.0;
    private static final double LEAF_H = 184.0;
    private static final double GAP_X = 20.0;
    private static final double GAP_Y = 20.0;
    private static final double PAD_X = 18.0;
    private static final double PAD_TOP = 14.0;
    private static final double PAD_BOTTOM = 18.0;
    private static final double HEADER_H = 38.0;
    private static final double MIN_CONTAINER_W = 292.0;
    private static final double MIN_EMPTY_CONTAINER_H = 128.0;
    private static final double MAX_ROW_W_ROOT = 1360.0;
    private static final double MAX_ROW_W_NESTED = 1080.0;
    private static final double MAX_ROW_W_DEEP = 860.0;
    private static final double MAX_ROW_W_SEQUENCE = 1560.0;
    private static final double SECTION_GAP_Y = 48.0;
    private static final double ORIGIN_X = 60.0;
    private static final double ORIGIN_Y = 60.0;
    private static final List<WorkspaceNode.ScopeCategory> SCOPE_LAYOUT_ORDER = List.of(
            WorkspaceNode.ScopeCategory.DOC,
            WorkspaceNode.ScopeCategory.SUBJECT,
            WorkspaceNode.ScopeCategory.STORYBOARD,
            WorkspaceNode.ScopeCategory.MEDIA,
            WorkspaceNode.ScopeCategory.EDIT,
            WorkspaceNode.ScopeCategory.OTHER
    );

    private final WorkspaceNodeRepository nodeRepository;
    private final ProjectRepository projectRepository;
    private final ScriptRepository scriptRepository;
    private final SettingRepository settingRepository;
    private final EpisodeRepository episodeRepository;
    private final ShotRepository shotRepository;
    private final OutputRepository outputRepository;
    private final AssetRepository assetRepository;
    private final AssetStorage assetStorage;
    private final ObjectMapper objectMapper;
    private final SqliteBusyRetry sqliteBusyRetry;
    private final TransactionTemplate transactionTemplate;
    private final FileController fileController;
    private final ObjectProvider<FlowFastRouterService> flowRouterProvider;

    /** 解析画布所属项目文件夹 ID（null = 独立画布；非空 = 归属项目文件夹并共享项目素材） */
    public Long resolveFolderId(Long projectId) {
        if (projectId == null) return null;
        return projectRepository.findById(projectId).map(Project::getFolderId).orElse(null);
    }

    /** 拉取画布当前可见的全部工作台节点：项目内画布 = 文件夹共享素材树 + 本画布私有剪辑台(EDIT)；独立画布 = 本画布节点 */
    private List<WorkspaceNode> listVisibleNodes(Long projectId, Long folderId) {
        if (folderId == null) {
            return nodeRepository.findByProjectIdAndFolderIdIsNullOrderBySortOrderAscIdAsc(projectId);
        }
        List<WorkspaceNode> shared = nodeRepository.findByFolderIdAndNodeTypeNotOrderBySortOrderAscIdAsc(
                folderId, WorkspaceNode.NodeType.EDIT);
        List<WorkspaceNode> privateEdits = nodeRepository.findByProjectIdAndNodeTypeOrderBySortOrderAscIdAsc(
                projectId, WorkspaceNode.NodeType.EDIT);
        if (privateEdits.isEmpty()) return shared;
        List<WorkspaceNode> combined = new ArrayList<>(shared.size() + privateEdits.size());
        combined.addAll(shared);
        combined.addAll(privateEdits);
        return combined;
    }

    private List<WorkspaceNode> listScopeNodes(Long projectId, Long folderId, boolean isEdit) {
        if (isEdit) {
            return nodeRepository.findByProjectIdAndNodeTypeOrderBySortOrderAscIdAsc(projectId, WorkspaceNode.NodeType.EDIT);
        }
        if (folderId != null) {
            return nodeRepository.findByFolderIdAndNodeTypeNotOrderBySortOrderAscIdAsc(folderId, WorkspaceNode.NodeType.EDIT);
        }
        return nodeRepository.findByProjectIdAndFolderIdIsNullOrderBySortOrderAscIdAsc(projectId);
    }

    private List<WorkspaceNode> listScopeSiblings(Long projectId, Long folderId, Long parentId, boolean isEdit) {
        if (isEdit) {
            return nodeRepository.findByProjectIdAndNodeTypeOrderBySortOrderAscIdAsc(projectId, WorkspaceNode.NodeType.EDIT)
                    .stream().filter(n -> Objects.equals(n.getParentId(), parentId)).toList();
        }
        if (folderId != null) {
            return nodeRepository.findByFolderIdAndParentIdAndNodeTypeNotOrderBySortOrderAscIdAsc(
                    folderId, parentId, WorkspaceNode.NodeType.EDIT);
        }
        return nodeRepository.findByProjectIdAndParentIdOrderBySortOrderAscIdAsc(projectId, parentId)
                .stream().filter(n -> n.getFolderId() == null).toList();
    }

    /**
     * 入库即固化（Copy/Link-on-Archive）：
     * 将画布生成产物（如 generated/{jobId}/...）或跨画布临时引用零拷贝硬链接（不支持时复制）到持久化域：
     * - 项目文件夹内画布 → folder/{folderId}/...
     * - 独立画布 → workspace/{projectId}/...
     * 彻底杜绝「画布用完彻底删除后，已入库项目素材变 403/404」的风险。
     */
    public String solidifyTakesJsonForVault(Long projectId, Long folderId, String takesJson) {
        if (takesJson == null || takesJson.isBlank()) {
            return takesJson;
        }
        List<Map<String, Object>> takes = parseList(takesJson);
        if (takes.isEmpty()) {
            return takesJson;
        }
        String dstScope = folderId != null ? "folder" : "workspace";
        String dstOwnerKey = String.valueOf(folderId != null ? folderId : projectId);
        String durablePrefix = dstScope + "/" + dstOwnerKey + "/";
        Long currentUserId = UserContext.get();
        boolean changed = false;

        for (Map<String, Object> take : takes) {
            Object rawRef = take.get("fileRef");
            if (rawRef == null) continue;
            String ref = String.valueOf(rawRef).trim();
            if (ref.isEmpty()) continue;
            String lower = ref.toLowerCase(Locale.ROOT);
            if (lower.startsWith("http://") || lower.startsWith("https://")
                    || lower.startsWith("mock:") || lower.startsWith("personal/")
                    || lower.startsWith("library/") || ref.startsWith(durablePrefix)) {
                continue;
            }
            if (!assetStorage.exists(ref)) {
                continue;
            }
            if (fileController != null && currentUserId != null && !fileController.canAccess(ref, currentUserId)) {
                throw new BusinessException("FORBIDDEN", "无权归档该媒体文件");
            }
            try {
                String durableRef = assetStorage.linkOrCopy(ref, dstScope, dstOwnerKey);
                take.put("fileRef", durableRef);
                take.put("url", assetStorage.previewUrl(durableRef));
                changed = true;
            } catch (IOException e) {
                log.warn("Solidify take fileRef failed ({} -> {}/{}): {}", ref, dstScope, dstOwnerKey, e.getMessage());
            }
        }
        return changed ? toJson(takes) : takesJson;
    }

    private void invalidateMaterialCache(Long projectId) {
        if (projectId == null || flowRouterProvider == null) return;
        Long folderId = resolveFolderId(projectId);
        flowRouterProvider.ifAvailable(r -> {
            r.invalidateMaterialCache(projectId);
            if (folderId != null) {
                for (Project sibling : projectRepository.findByFolderId(folderId)) {
                    if (sibling.getId() != null && !sibling.getId().equals(projectId)) {
                        r.invalidateMaterialCache(sibling.getId());
                    }
                }
            }
        });
    }

    /**
     * 拉取项目完整节点树；
     * - 属于项目文件夹的画布：返回「项目共享素材树 + 本画布私有剪辑台(EDIT)」；
     * - 独立画布：首次进入时自动从旧版剧本/主体/分集/分镜/素材无损桥接初始化。
     */
    public List<WorkspaceNode> listOrBootstrap(Long projectId) {
        Long folderId = resolveFolderId(projectId);
        if (folderId != null) {
            return listVisibleNodes(projectId, folderId);
        }
        List<WorkspaceNode> existing = nodeRepository.findByProjectIdAndFolderIdIsNullOrderBySortOrderAscIdAsc(projectId);
        if (!existing.isEmpty()) {
            List<WorkspaceNode> normalized = normalizeLegacyAssetSlots(projectId, existing);
            return repairOverflowingLayoutIfNeeded(projectId, normalized);
        }
        return sqliteBusyRetry.execute("bootstrap-workspace-" + projectId, () ->
                transactionTemplate.execute(status -> {
                    List<WorkspaceNode> checkAgain = nodeRepository.findByProjectIdAndFolderIdIsNullOrderBySortOrderAscIdAsc(projectId);
                    if (!checkAgain.isEmpty()) {
                        List<WorkspaceNode> normalized = normalizeLegacyAssetSlots(projectId, checkAgain);
                        return repairOverflowingLayoutIfNeeded(projectId, normalized);
                    }
                    bootstrapFromLegacyProject(projectId);
                    List<WorkspaceNode> fresh = nodeRepository.findByProjectIdAndFolderIdIsNullOrderBySortOrderAscIdAsc(projectId);
                    List<WorkspaceNode> normalized = normalizeLegacyAssetSlots(projectId, fresh);
                    recomputeAndSaveTreeLayout(normalized);
                    return nodeRepository.findByProjectIdAndFolderIdIsNullOrderBySortOrderAscIdAsc(projectId);
                })
        );
    }

    /**
     * 幂等升级：将旧版作为容器/槽位使用的 ASSET 节点（无媒体、多版本或带主体/分镜描述）统一收敛为 GROUP 分组，
     * 其内部已有媒体拆分为直属子媒体节点，彻底消除 ASSET 槽位中间层。
     */
    private List<WorkspaceNode> normalizeLegacyAssetSlots(Long projectId, List<WorkspaceNode> existing) {
        List<WorkspaceNode> toConvert = new ArrayList<>();
        for (WorkspaceNode n : existing) {
            if (n.getNodeType() != WorkspaceNode.NodeType.ASSET) continue;
            // 新版 1 对 1 独立素材（带 singleAsset 或 recipeSnapshot）绝不拆分为容器
            if (n.getContentJson() != null
                    && (n.getContentJson().contains("\"singleAsset\"") || n.getContentJson().contains("\"recipeSnapshot\""))) {
                continue;
            }
            List<Map<String, Object>> takes = parseList(n.getTakesJson());
            boolean hasDesc = n.getDescription() != null && !n.getDescription().isBlank();
            boolean isSlotScope = n.getScopeCategory() == WorkspaceNode.ScopeCategory.SUBJECT
                    || n.getScopeCategory() == WorkspaceNode.ScopeCategory.STORYBOARD
                    || "SETTING".equals(n.getLegacyEntityType())
                    || "SHOT".equals(n.getLegacyEntityType());
            if (takes.isEmpty() || takes.size() > 1 || (hasDesc && isSlotScope)) {
                toConvert.add(n);
            }
        }
        if (toConvert.isEmpty()) {
            return existing;
        }
        return sqliteBusyRetry.execute("normalize-asset-slots-" + projectId, () ->
                transactionTemplate.execute(status -> {
                    for (WorkspaceNode slot : toConvert) {
                        WorkspaceNode fresh = nodeRepository.findById(slot.getId()).orElse(null);
                        if (fresh == null || fresh.getNodeType() != WorkspaceNode.NodeType.ASSET) continue;
                        List<Map<String, Object>> takes = parseList(fresh.getTakesJson());
                        String oldFavId = fresh.getFavoriteTakeId();
                        fresh.setNodeType(WorkspaceNode.NodeType.GROUP);
                        fresh.setMediaKind(WorkspaceNode.MediaKind.NONE);
                        fresh.setTakesJson("[]");
                        fresh.setFavoriteTakeId(null);
                        fresh.setUpdatedAt(LocalDateTime.now());
                        nodeRepository.save(fresh);

                        int childOrder = 0;
                        for (Map<String, Object> take : takes) {
                            String kindStr = String.valueOf(take.getOrDefault("kind", "IMAGE")).toUpperCase();
                            WorkspaceNode.MediaKind mk = switch (kindStr) {
                                case "VIDEO" -> WorkspaceNode.MediaKind.VIDEO;
                                case "AUDIO" -> WorkspaceNode.MediaKind.AUDIO;
                                case "MUSIC" -> WorkspaceNode.MediaKind.MUSIC;
                                default -> WorkspaceNode.MediaKind.IMAGE;
                            };
                            String takeId = String.valueOf(take.getOrDefault("id", ""));
                            String takeName = String.valueOf(take.getOrDefault("name", "")).trim();
                            if (takeName.isEmpty()) {
                                takeName = fresh.getTitle();
                            }
                            saveNode(WorkspaceNode.builder()
                                    .projectId(projectId)
                                    .parentId(fresh.getId())
                                    .nodeType(WorkspaceNode.NodeType.ASSET)
                                    .scopeCategory(fresh.getScopeCategory())
                                    .mediaKind(mk)
                                    .title(takeName)
                                    .description(null)
                                    .sortOrder(childOrder++)
                                    .canvasX((fresh.getCanvasX() != null ? fresh.getCanvasX() : 60.0) + 20.0 + ((childOrder - 1) % 3) * 260.0)
                                    .canvasY((fresh.getCanvasY() != null ? fresh.getCanvasY() : 60.0) + 52.0 + ((childOrder - 1) / 3) * 210.0)
                                    .canvasW(240.0).canvasH(190.0)
                                    .favoriteTakeId(!takeId.isEmpty() && takeId.equals(oldFavId) ? takeId : null)
                                    .takesJson(toJson(List.of(take)))
                                    .recipesJson("[]")
                                    .build());
                        }
                    }
                    List<WorkspaceNode> allAfter = nodeRepository.findByProjectIdOrderBySortOrderAscIdAsc(projectId);
                    recomputeAndSaveTreeLayout(allAfter);
                    return nodeRepository.findByProjectIdOrderBySortOrderAscIdAsc(projectId);
                })
        );
    }

    /**
     * 重新同步/初始化（仅在用户手动触发时调用，不会覆盖已存在节点，仅补充缺失的基础结构）
     */
    public List<WorkspaceNode> resyncMissing(Long projectId) {
        return sqliteBusyRetry.execute("resync-workspace-" + projectId, () ->
                transactionTemplate.execute(status -> {
                    List<WorkspaceNode> existing = nodeRepository.findByProjectIdOrderBySortOrderAscIdAsc(projectId);
                    if (existing.isEmpty()) {
                        bootstrapFromLegacyProject(projectId);
                        List<WorkspaceNode> allAfter = nodeRepository.findByProjectIdOrderBySortOrderAscIdAsc(projectId);
                        recomputeAndSaveTreeLayout(allAfter);
                    }
                    return nodeRepository.findByProjectIdOrderBySortOrderAscIdAsc(projectId);
                })
        );
    }

    private void bootstrapFromLegacyProject(Long projectId) {
        Project project = projectRepository.findById(projectId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "项目不存在: " + projectId));

        List<Script> scripts = scriptRepository.findByProjectId(projectId);
        List<Setting> settings = settingRepository.findByProjectId(projectId);
        List<Episode> episodes = episodeRepository.findByProjectIdOrderBySortOrderAsc(projectId);
        List<Asset> projectAssets = assetRepository.findByScopeAndProjectId(Asset.Scope.PROJECT, projectId);
        boolean hasLegacyText = (project.getSynopsis() != null && !project.getSynopsis().isBlank())
                || (project.getBaseText() != null && !project.getBaseText().isBlank());

        String agentsMd = "# " + project.getName() + " · 项目创作规范 (AGENTS.md)\n\n"
                + "- **剧目类型**：" + (project.getShowType() != null ? project.getShowType().name() : "ANIMATION") + "\n"
                + "- **画幅比例**：" + (project.getAspectRatio() != null ? project.getAspectRatio().name() : "16:9") + "\n"
                + (project.getStyleKey() != null ? "- **视觉风格**：" + project.getStyleKey() + "\n" : "")
                + "\n## 通用制作约定\n"
                + "1. 所有角色出场保持外观、服饰、光线色调统一，优先引用已保存的参考素材。\n"
                + "2. 自由按需组织目录与工作流；画布试错与素材区 1 对 1 隔离，满意再存为素材。\n"
                + "3. 可在此文档补充本项目专属的视觉规范、镜头语言与禁忌项，供全项目工具与创作助手自动共享。\n";

        // 全新空白项目：不预设固定分类文件夹，仅在最顶层创建唯一一份 AGENTS.md
        if (scripts.isEmpty() && settings.isEmpty() && episodes.isEmpty() && projectAssets.isEmpty() && !hasLegacyText) {
            saveNode(WorkspaceNode.builder()
                    .projectId(projectId)
                    .parentId(null)
                    .nodeType(WorkspaceNode.NodeType.DOCUMENT)
                    .scopeCategory(WorkspaceNode.ScopeCategory.DOC)
                    .mediaKind(WorkspaceNode.MediaKind.NONE)
                    .title("AGENTS.md")
                    .description("项目级全局创作规范（自动注入工具与创作助手，不可删除）")
                    .sortOrder(0)
                    .canvasX(54.0).canvasY(66.0).canvasW(260.0).canvasH(150.0)
                    .contentJson(toJson(Map.of("docKind", "AGENTS_MD", "markdown", agentsMd)))
                    .build());
            return;
        }

        int rootOrder = 0;

        // ===== 1. 文档与规范 (DOC) =====
        WorkspaceNode docGroup = saveNode(WorkspaceNode.builder()
                .projectId(projectId)
                .nodeType(WorkspaceNode.NodeType.GROUP)
                .scopeCategory(WorkspaceNode.ScopeCategory.DOC)
                .mediaKind(WorkspaceNode.MediaKind.NONE)
                .title("文档与规范")
                .description("项目规则 AGENTS.md、总纲与各集剧本")
                .sortOrder(rootOrder++)
                .canvasX(60.0).canvasY(60.0).canvasW(620.0).canvasH(240.0)
                .build());

        int docOrder = 0;
        saveNode(WorkspaceNode.builder()
                .projectId(projectId)
                .parentId(docGroup.getId())
                .nodeType(WorkspaceNode.NodeType.DOCUMENT)
                .scopeCategory(WorkspaceNode.ScopeCategory.DOC)
                .mediaKind(WorkspaceNode.MediaKind.NONE)
                .title("AGENTS.md")
                .description("项目级协作与制作规范（全项目会话共享）")
                .sortOrder(docOrder++)
                .canvasX(84.0).canvasY(120.0).canvasW(260.0).canvasH(150.0)
                .contentJson(toJson(Map.of("docKind", "AGENTS_MD", "markdown", agentsMd)))
                .build());

        if (hasLegacyText) {
            String outlineMd = "# 剧情总纲\n\n"
                    + (project.getSynopsis() != null ? project.getSynopsis() + "\n\n" : "")
                    + (project.getBaseText() != null ? "## 基础文稿\n\n" + project.getBaseText() : "");
            saveNode(WorkspaceNode.builder()
                    .projectId(projectId)
                    .parentId(docGroup.getId())
                    .nodeType(WorkspaceNode.NodeType.DOCUMENT)
                    .scopeCategory(WorkspaceNode.ScopeCategory.DOC)
                    .mediaKind(WorkspaceNode.MediaKind.NONE)
                    .title("剧情总纲")
                    .description("世界观、人物关系与核心冲突")
                    .sortOrder(docOrder++)
                    .canvasX(364.0).canvasY(120.0).canvasW(260.0).canvasH(150.0)
                    .contentJson(toJson(Map.of("docKind", "OUTLINE", "markdown", outlineMd)))
                    .build());
        }

        for (Script s : scripts) {
            String title = (s.getEpisodeNo() != null ? "第" + s.getEpisodeNo() + "集剧本" : "项目剧本")
                    + (s.getTitle() != null && !s.getTitle().isBlank() ? " · " + s.getTitle() : "");
            saveNode(WorkspaceNode.builder()
                    .projectId(projectId)
                    .parentId(docGroup.getId())
                    .nodeType(WorkspaceNode.NodeType.DOCUMENT)
                    .scopeCategory(WorkspaceNode.ScopeCategory.DOC)
                    .mediaKind(WorkspaceNode.MediaKind.NONE)
                    .title(title)
                    .description("剧本正文文档")
                    .sortOrder(docOrder++)
                    .canvasX(84.0 + (docOrder % 3) * 280.0).canvasY(120.0 + (docOrder / 3) * 170.0)
                    .canvasW(260.0).canvasH(150.0)
                    .contentJson(toJson(Map.of(
                            "docKind", "SCRIPT",
                            "markdown", s.getContent() != null ? s.getContent() : ""
                    )))
                    .legacyEntityType("SCRIPT")
                    .legacyEntityId(s.getId())
                    .build());
        }

        // ===== 2. 主体设定 (SUBJECT) =====
        WorkspaceNode subjectGroup = saveNode(WorkspaceNode.builder()
                .projectId(projectId)
                .nodeType(WorkspaceNode.NodeType.GROUP)
                .scopeCategory(WorkspaceNode.ScopeCategory.SUBJECT)
                .mediaKind(WorkspaceNode.MediaKind.IMAGE)
                .title("主体设定")
                .description("角色、场景与道具参考资产")
                .sortOrder(rootOrder++)
                .canvasX(60.0).canvasY(340.0).canvasW(960.0).canvasH(320.0)
                .build());

        Map<Setting.Category, List<Setting>> byCat = settings.stream()
                .collect(Collectors.groupingBy(Setting::getCategory, LinkedHashMap::new, Collectors.toList()));
        int subCatOrder = 0;
        double subjX = 84.0;
        for (Setting.Category cat : List.of(Setting.Category.ROLE, Setting.Category.SCENE, Setting.Category.PROP, Setting.Category.OTHER)) {
            List<Setting> catItems = byCat.getOrDefault(cat, List.of());
            if (catItems.isEmpty() && cat == Setting.Category.OTHER) continue;
            String catName = switch (cat) {
                case ROLE -> "角色";
                case SCENE -> "场景";
                case PROP -> "道具";
                default -> "其他设定";
            };
            WorkspaceNode catGroup = saveNode(WorkspaceNode.builder()
                    .projectId(projectId)
                    .parentId(subjectGroup.getId())
                    .nodeType(WorkspaceNode.NodeType.GROUP)
                    .scopeCategory(WorkspaceNode.ScopeCategory.SUBJECT)
                    .mediaKind(WorkspaceNode.MediaKind.IMAGE)
                    .title(catName)
                    .sortOrder(subCatOrder++)
                    .canvasX(subjX).canvasY(400.0).canvasW(290.0).canvasH(240.0)
                    .build());

            int itemOrder = 0;
            for (Setting st : catItems) {
                List<Map<String, Object>> takes = new ArrayList<>();
                String favId = null;
                if (st.getFileRef() != null && !st.getFileRef().isBlank()) {
                    favId = UUID.randomUUID().toString();
                    takes.add(buildTake(favId, "IMAGE", st.getFileRef(), "主图", "READY",
                            st.getImagePrompt() != null ? st.getImagePrompt() : st.getDescription(), null, 1, null, 7));
                }
                // 解析三视图
                if (st.getThreeViewRefs() != null && !st.getThreeViewRefs().isBlank()) {
                    try {
                        JsonNode tv = objectMapper.readTree(st.getThreeViewRefs());
                        for (String viewKey : List.of("front", "side", "back")) {
                            if (tv.has(viewKey) && !tv.get(viewKey).asText("").isBlank()) {
                                String tid = UUID.randomUUID().toString();
                                if (favId == null) favId = tid;
                                String label = switch (viewKey) {
                                    case "front" -> "正面视图";
                                    case "side" -> "侧面视图";
                                    default -> "背面视图";
                                };
                                takes.add(buildTake(tid, "IMAGE", tv.get(viewKey).asText(), label, "READY",
                                        st.getImagePrompt(), null, 1, null, 7));
                            }
                        }
                    } catch (Exception ignored) {}
                }
                // 解析多参考图
                if (st.getRefImageRefs() != null && !st.getRefImageRefs().isBlank()) {
                    try {
                        List<String> refs = objectMapper.readValue(st.getRefImageRefs(), new TypeReference<>() {});
                        int idx = 1;
                        for (String ref : refs) {
                            if (ref != null && !ref.isBlank()) {
                                String tid = UUID.randomUUID().toString();
                                if (favId == null) favId = tid;
                                takes.add(buildTake(tid, "IMAGE", ref, "参考图 " + idx++, "READY", null, null, 1, null, 0));
                            }
                        }
                    } catch (Exception ignored) {}
                }

                List<Map<String, Object>> recipes = new ArrayList<>();
                if (st.getImagePrompt() != null && !st.getImagePrompt().isBlank()) {
                    recipes.add(buildRecipe(1, "V1 初始设定配方", st.getImagePrompt(), "doubao-seedream-5-0-260128",
                            "16:9", "2K", null, null, "image", List.of()));
                }

                saveNode(WorkspaceNode.builder()
                        .projectId(projectId)
                        .parentId(catGroup.getId())
                        .nodeType(WorkspaceNode.NodeType.ASSET)
                        .scopeCategory(WorkspaceNode.ScopeCategory.SUBJECT)
                        .mediaKind(WorkspaceNode.MediaKind.IMAGE)
                        .title(st.getName())
                        .description(st.getDescription())
                        .sortOrder(itemOrder++)
                        .canvasX(subjX + 16.0 + ((itemOrder - 1) % 2) * 260.0)
                        .canvasY(456.0 + ((itemOrder - 1) / 2) * 210.0)
                        .canvasW(240.0).canvasH(190.0)
                        .favoriteTakeId(favId)
                        .takesJson(toJson(takes))
                        .recipesJson(toJson(recipes))
                        .contentJson(toJson(Map.of("category", cat.name(), "locked", st.getLocked() != null && st.getLocked() == 1)))
                        .legacyEntityType("SETTING")
                        .legacyEntityId(st.getId())
                        .build());
            }
            subjX += 320.0;
        }

        // ===== 3. 分镜序列 (STORYBOARD) —— 承担分镜工作表职能 =====
        List<Map<String, Object>> initialEditVideoClips = new ArrayList<>();
        double timelineCursor = 0.0;
        double seqY = 720.0;

        if (episodes.isEmpty()) {
            WorkspaceNode defaultSeq = saveNode(WorkspaceNode.builder()
                    .projectId(projectId)
                    .nodeType(WorkspaceNode.NodeType.SEQUENCE)
                    .scopeCategory(WorkspaceNode.ScopeCategory.STORYBOARD)
                    .mediaKind(WorkspaceNode.MediaKind.MIXED)
                    .title("第 1 集 · 分镜序列")
                    .description("有序分镜工作流序列，按镜头编号排列")
                    .sortOrder(rootOrder++)
                    .canvasX(60.0).canvasY(seqY).canvasW(980.0).canvasH(320.0)
                    .build());
            saveNode(WorkspaceNode.builder()
                    .projectId(projectId)
                    .parentId(defaultSeq.getId())
                    .nodeType(WorkspaceNode.NodeType.ASSET)
                    .scopeCategory(WorkspaceNode.ScopeCategory.STORYBOARD)
                    .mediaKind(WorkspaceNode.MediaKind.MIXED)
                    .title("01 开场镜头")
                    .description("在此填写镜头画面描述，支持通过右侧对话或预览抽屉直接生成多版候选图与视频。")
                    .sortOrder(0)
                    .canvasX(84.0).canvasY(seqY + 56.0).canvasW(260.0).canvasH(210.0)
                    .takesJson("[]")
                    .recipesJson("[]")
                    .contentJson(toJson(Map.of("shotCode", "01", "durationSec", 5)))
                    .build());
            seqY += 380.0;
        } else {
            for (Episode ep : episodes) {
                WorkspaceNode seqNode = saveNode(WorkspaceNode.builder()
                        .projectId(projectId)
                        .nodeType(WorkspaceNode.NodeType.SEQUENCE)
                        .scopeCategory(WorkspaceNode.ScopeCategory.STORYBOARD)
                        .mediaKind(WorkspaceNode.MediaKind.MIXED)
                        .title(ep.getName() + " · 分镜序列")
                        .description("有序分镜序列（拖动调整镜号顺序，标星「喜欢」即定稿）")
                        .sortOrder(rootOrder++)
                        .canvasX(60.0).canvasY(seqY).canvasW(1140.0).canvasH(340.0)
                        .legacyEntityType("EPISODE")
                        .legacyEntityId(ep.getId())
                        .build());

                List<Shot> shots = shotRepository.findByEpisodeIdOrderBySortOrderAsc(ep.getId());
                List<Long> shotIds = shots.stream().map(Shot::getId).toList();
                Map<Long, List<Output>> outputsByShot = shotIds.isEmpty()
                        ? Map.of()
                        : outputRepository.findByShotIdInOrderByCreatedAtDesc(shotIds).stream()
                                .collect(Collectors.groupingBy(Output::getShotId));

                int shotIdx = 0;
                for (Shot shot : shots) {
                    String shotCode = String.format("%02d", shotIdx + 1);
                    List<Output> outs = outputsByShot.getOrDefault(shot.getId(), List.of());
                    List<Map<String, Object>> takes = new ArrayList<>();
                    String favTakeId = null;
                    Map<String, Object> bestVideoTake = null;

                    int vIdx = 1;
                    for (Output out : outs) {
                        String tid = "out-" + out.getId();
                        String kind = out.getType() == Output.Type.VIDEO ? "VIDEO" : "IMAGE";
                        String label = out.getName() != null && !out.getName().isBlank()
                                ? out.getName()
                                : (kind.equals("VIDEO") ? "视频 " : "画面 ") + vIdx++;
                        Map<String, Object> take = buildTake(tid, kind, out.getFileRef(), label, "READY",
                                kind.equals("VIDEO") ? shot.getPrompt() : shot.getFramePrompt(),
                                null, 1, shot.getDurationSec(), kind.equals("VIDEO") ? 40 : 7);
                        takes.add(take);
                        boolean isFinal = (shot.getFinalOutputId() != null && shot.getFinalOutputId().equals(out.getId()))
                                || out.getStatus() == Output.Status.FINAL;
                        if (isFinal && favTakeId == null) {
                            favTakeId = tid;
                        }
                        if (kind.equals("VIDEO") && (isFinal || bestVideoTake == null)) {
                            bestVideoTake = take;
                        }
                    }
                    if (favTakeId == null && !takes.isEmpty()) {
                        favTakeId = String.valueOf(takes.get(0).get("id"));
                    }

                    List<Map<String, Object>> recipes = new ArrayList<>();
                    int rVer = 1;
                    if (shot.getFramePrompt() != null && !shot.getFramePrompt().isBlank()) {
                        recipes.add(buildRecipe(rVer++, "V1 画面提示词", shot.getFramePrompt(),
                                "doubao-seedream-5-0-260128", "16:9", "2K", null, null, "image", List.of()));
                    }
                    if (shot.getPrompt() != null && !shot.getPrompt().isBlank()) {
                        recipes.add(buildRecipe(rVer, "V" + rVer + " 视频提示词", shot.getPrompt(),
                                "MiniMax-H3", "16:9", "1080p",
                                shot.getDurationSec() != null ? shot.getDurationSec() : 5, null, "video", List.of()));
                    }

                    String displayTitle = shot.getTitle() != null && !shot.getTitle().isBlank()
                            ? shotCode + " " + shot.getTitle()
                            : shotCode + " 分镜";
                    StringBuilder descBuf = new StringBuilder();
                    if (shot.getDescription() != null && !shot.getDescription().isBlank()) {
                        descBuf.append(shot.getDescription());
                    }
                    if (shot.getDialogue() != null && !shot.getDialogue().isBlank()) {
                        if (!descBuf.isEmpty()) descBuf.append("\n");
                        descBuf.append("台词：").append(shot.getDialogue());
                    }

                    int durSec = shot.getDurationSec() != null && shot.getDurationSec() > 0 ? shot.getDurationSec() : 5;
                    WorkspaceNode shotNode = saveNode(WorkspaceNode.builder()
                            .projectId(projectId)
                            .parentId(seqNode.getId())
                            .nodeType(WorkspaceNode.NodeType.ASSET)
                            .scopeCategory(WorkspaceNode.ScopeCategory.STORYBOARD)
                            .mediaKind(bestVideoTake != null ? WorkspaceNode.MediaKind.VIDEO : WorkspaceNode.MediaKind.IMAGE)
                            .title(displayTitle)
                            .description(descBuf.toString())
                            .sortOrder(shotIdx)
                            .canvasX(84.0 + (shotIdx % 4) * 280.0)
                            .canvasY(seqY + 56.0 + (shotIdx / 4) * 230.0)
                            .canvasW(260.0).canvasH(210.0)
                            .favoriteTakeId(favTakeId)
                            .takesJson(toJson(takes))
                            .recipesJson(toJson(recipes))
                            .contentJson(toJson(Map.of("shotCode", shotCode, "durationSec", durSec)))
                            .legacyEntityType("SHOT")
                            .legacyEntityId(shot.getId())
                            .build());

                    // 将已定稿的视频/画面预装入默认剪辑轨
                    if (bestVideoTake != null) {
                        Map<String, Object> clip = new LinkedHashMap<>();
                        clip.put("id", "clip-" + shotNode.getId());
                        clip.put("nodeId", shotNode.getId());
                        clip.put("takeId", bestVideoTake.get("id"));
                        clip.put("title", displayTitle);
                        clip.put("fileRef", bestVideoTake.get("fileRef"));
                        clip.put("url", bestVideoTake.get("url"));
                        clip.put("kind", "VIDEO");
                        clip.put("startSec", timelineCursor);
                        clip.put("durationSec", (double) durSec);
                        clip.put("trimIn", 0.0);
                        clip.put("trimOut", (double) durSec);
                        clip.put("volume", 1.0);
                        initialEditVideoClips.add(clip);
                        timelineCursor += durSec;
                    }
                    shotIdx++;
                }
                seqY += Math.max(360.0, ((shotIdx + 3) / 4) * 230.0 + 110.0);
            }
        }

        // ===== 4. 素材与 3D 场景 (MEDIA) =====
        WorkspaceNode mediaGroup = saveNode(WorkspaceNode.builder()
                .projectId(projectId)
                .nodeType(WorkspaceNode.NodeType.GROUP)
                .scopeCategory(WorkspaceNode.ScopeCategory.MEDIA)
                .mediaKind(WorkspaceNode.MediaKind.MIXED)
                .title("素材与 3D 导演台")
                .description("项目通用素材、音轨与 3D 骨骼构图场景")
                .sortOrder(rootOrder++)
                .canvasX(60.0).canvasY(seqY).canvasW(620.0).canvasH(240.0)
                .build());

        int mediaOrder = 0;
        Long firstEpisodeId = episodes.isEmpty() ? null : episodes.get(0).getId();
        Map<String, Object> scene3dContent = new LinkedHashMap<>();
        if (firstEpisodeId != null) scene3dContent.put("directorEpisodeId", firstEpisodeId);
        scene3dContent.put("hint", "点击打开 Three.js 3D 导演台摆机位与 14 关节姿态，并截图存回工作台");
        saveNode(WorkspaceNode.builder()
                .projectId(projectId)
                .parentId(mediaGroup.getId())
                .nodeType(WorkspaceNode.NodeType.SCENE_3D)
                .scopeCategory(WorkspaceNode.ScopeCategory.MEDIA)
                .mediaKind(WorkspaceNode.MediaKind.NONE)
                .title("3D 导演台场景")
                .description("实时 3D 骨骼摆姿与机位构图预演")
                .sortOrder(mediaOrder++)
                .canvasX(84.0).canvasY(seqY + 56.0).canvasW(260.0).canvasH(160.0)
                .contentJson(toJson(scene3dContent))
                .build());

        for (Asset asset : projectAssets) {
            WorkspaceNode.MediaKind mk = switch (asset.getCategory()) {
                case VIDEO, WORK -> WorkspaceNode.MediaKind.VIDEO;
                case AUDIO -> WorkspaceNode.MediaKind.AUDIO;
                default -> WorkspaceNode.MediaKind.IMAGE;
            };
            String tid = "asset-" + asset.getId();
            List<Map<String, Object>> takes = List.of(
                    buildTake(tid, mk == WorkspaceNode.MediaKind.NONE ? "IMAGE" : mk.name(),
                            asset.getFileRef(), asset.getName(), "READY", null, null, 1, null, 0)
            );
            saveNode(WorkspaceNode.builder()
                    .projectId(projectId)
                    .parentId(mediaGroup.getId())
                    .nodeType(WorkspaceNode.NodeType.ASSET)
                    .scopeCategory(WorkspaceNode.ScopeCategory.MEDIA)
                    .mediaKind(mk)
                    .title(asset.getName())
                    .sortOrder(mediaOrder++)
                    .canvasX(84.0 + (mediaOrder % 3) * 280.0).canvasY(seqY + 56.0 + (mediaOrder / 3) * 200.0)
                    .canvasW(240.0).canvasH(180.0)
                    .favoriteTakeId(tid)
                    .takesJson(toJson(takes))
                    .recipesJson("[]")
                    .legacyEntityType("ASSET")
                    .legacyEntityId(asset.getId())
                    .build());
        }

        // ===== 5. 默认剪辑工程 (EDIT) =====
        Map<String, Object> defaultTimeline = new LinkedHashMap<>();
        defaultTimeline.put("aspectRatio", project.getAspectRatio() == Project.AspectRatio.RATIO_9_16 ? "9:16" : "16:9");
        defaultTimeline.put("fps", 24);
        defaultTimeline.put("tracks", List.of(
                Map.of("id", "track-v1", "type", "VIDEO", "name", "主视频轨", "muted", false, "hidden", false, "clips", initialEditVideoClips),
                Map.of("id", "track-a1", "type", "AUDIO", "name", "配音轨", "muted", false, "hidden", false, "clips", List.of()),
                Map.of("id", "track-a2", "type", "AUDIO", "name", "背景音乐", "muted", false, "hidden", false, "clips", List.of()),
                Map.of("id", "track-s1", "type", "SUBTITLE", "name", "字幕轨", "muted", false, "hidden", false, "clips", List.of())
        ));

        saveNode(WorkspaceNode.builder()
                .projectId(projectId)
                .nodeType(WorkspaceNode.NodeType.EDIT)
                .scopeCategory(WorkspaceNode.ScopeCategory.EDIT)
                .mediaKind(WorkspaceNode.MediaKind.VIDEO)
                .title("剪辑 1")
                .description("主时间轴剪辑工程（支持拖入分镜序列、多音轨与剪映草稿导出）")
                .sortOrder(rootOrder++)
                .canvasX(720.0).canvasY(seqY).canvasW(300.0).canvasH(170.0)
                .contentJson(toJson(defaultTimeline))
                .build());
    }

    public WorkspaceNode createNode(Long projectId, WorkspaceNodeController.CreateNodeRequest req) {
        Long folderId = resolveFolderId(projectId);
        WorkspaceNode.NodeType requestedType = req.getNodeType() != null ? req.getNodeType() : WorkspaceNode.NodeType.ASSET;
        boolean isEdit = requestedType == WorkspaceNode.NodeType.EDIT;
        Long effectiveFolderId = isEdit ? null : folderId;
        String solidifiedTakesJson = (!isEdit && req.getTakesJson() != null)
                ? solidifyTakesJsonForVault(projectId, effectiveFolderId, req.getTakesJson())
                : (req.getTakesJson() != null ? req.getTakesJson() : "[]");

        WorkspaceNode result = sqliteBusyRetry.execute("create-ws-node-" + projectId, () ->
                transactionTemplate.execute(status -> {
                    if (req.getParentId() != null) {
                        WorkspaceNode parent = requireNode(projectId, req.getParentId());
                        if (parent.getNodeType() != WorkspaceNode.NodeType.GROUP
                                && parent.getNodeType() != WorkspaceNode.NodeType.SEQUENCE) {
                            throw new BusinessException("INVALID", "目标父节点不是分组或序列容器");
                        }
                        if (isContainer(requestedType) && computeDepth(projectId, req.getParentId()) >= MAX_CONTAINER_DEPTH) {
                            throw new BusinessException("INVALID", "容器嵌套最多支持 " + MAX_CONTAINER_DEPTH + " 层");
                        }
                    }

                    List<WorkspaceNode> siblings = listScopeSiblings(projectId, effectiveFolderId, req.getParentId(), isEdit);
                    int nextOrder = req.getSortOrder() != null ? req.getSortOrder()
                            : siblings.stream().mapToInt(WorkspaceNode::getSortOrder).max().orElse(-1) + 1;

                    WorkspaceNode.NodeType type = requestedType;
                    WorkspaceNode.ScopeCategory scope = req.getScopeCategory() != null ? req.getScopeCategory() : inferScope(type, req.getParentId(), projectId);
                    WorkspaceNode.MediaKind mediaKind = req.getMediaKind() != null ? req.getMediaKind() : inferMediaKind(type);

                    String defaultContent = req.getContentJson();
                    if (defaultContent == null) {
                        if (type == WorkspaceNode.NodeType.DOCUMENT) {
                            defaultContent = toJson(Map.of("docKind", "NOTE", "markdown", req.getDescription() != null ? req.getDescription() : ""));
                        } else if (type == WorkspaceNode.NodeType.EDIT) {
                            defaultContent = toJson(Map.of(
                                    "aspectRatio", "16:9",
                                    "fps", 24,
                                    "tracks", List.of(
                                            Map.of("id", "track-v1", "type", "VIDEO", "name", "主视频轨", "muted", false, "hidden", false, "clips", List.of()),
                                            Map.of("id", "track-a1", "type", "AUDIO", "name", "配音轨", "muted", false, "hidden", false, "clips", List.of()),
                                            Map.of("id", "track-a2", "type", "AUDIO", "name", "背景音乐", "muted", false, "hidden", false, "clips", List.of()),
                                            Map.of("id", "track-s1", "type", "SUBTITLE", "name", "字幕轨", "muted", false, "hidden", false, "clips", List.of())
                                    )
                            ));
                        } else if (type == WorkspaceNode.NodeType.ASSET) {
                            defaultContent = toJson(Map.of("durationSec", 5));
                        }
                    }

                    double cw;
                    double ch;
                    if (isContainer(type)) {
                        double defaultW = req.getParentId() != null ? MIN_CONTAINER_W : 560.0;
                        cw = req.getCanvasW() != null ? req.getCanvasW() : defaultW;
                        double descH = estimateDescHeight(req.getDescription(), cw);
                        double defaultH = req.getParentId() != null
                                ? (descH > 0 ? HEADER_H + descH + 34.0 : MIN_EMPTY_CONTAINER_H)
                                : Math.max(200.0, HEADER_H + descH + 64.0);
                        ch = req.getCanvasH() != null ? req.getCanvasH() : defaultH;
                    } else {
                        cw = req.getCanvasW() != null ? req.getCanvasW() : LEAF_W;
                        ch = req.getCanvasH() != null ? req.getCanvasH() : LEAF_H;
                    }

                    double cx;
                    double cy;
                    if (req.getCanvasX() != null && req.getCanvasY() != null) {
                        cx = req.getCanvasX();
                        cy = req.getCanvasY();
                    } else if (req.getParentId() != null) {
                        double[] pos = computeNextChildPosition(projectId, req.getParentId(), siblings, cw);
                        cx = req.getCanvasX() != null ? req.getCanvasX() : pos[0];
                        cy = req.getCanvasY() != null ? req.getCanvasY() : pos[1];
                    } else {
                        double[] rootPos = computeNextRootPosition(projectId, type);
                        cx = req.getCanvasX() != null ? req.getCanvasX() : rootPos[0];
                        cy = req.getCanvasY() != null ? req.getCanvasY() : rootPos[1];
                    }

                    WorkspaceNode node = WorkspaceNode.builder()
                            .projectId(projectId)
                            .folderId(effectiveFolderId)
                            .parentId(req.getParentId())
                            .nodeType(type)
                            .scopeCategory(scope)
                            .mediaKind(mediaKind)
                            .title(req.getTitle() != null && !req.getTitle().isBlank() ? req.getTitle().trim() : defaultTitle(type))
                            .description(req.getDescription())
                            .sortOrder(nextOrder)
                            .canvasX(cx).canvasY(cy).canvasW(cw).canvasH(ch)
                            .favoriteTakeId(req.getFavoriteTakeId())
                            .takesJson(solidifiedTakesJson)
                            .recipesJson(req.getRecipesJson() != null ? req.getRecipesJson() : "[]")
                            .contentJson(defaultContent)
                            .updatedAt(LocalDateTime.now())
                            .build();
                    WorkspaceNode saved = nodeRepository.save(node);
                    if (saved.getParentId() != null) {
                        expandAncestorEnvelopesInTx(projectId, saved.getParentId());
                    }
                    return saved;
                })
        );
        invalidateMaterialCache(projectId);
        return result;
    }

    public WorkspaceNode updateNode(Long projectId, Long nodeId, WorkspaceNodeController.UpdateNodeRequest req) {
        Long folderId = resolveFolderId(projectId);
        WorkspaceNode result = sqliteBusyRetry.execute("update-ws-node-" + nodeId, () ->
                transactionTemplate.execute(status -> {
                    WorkspaceNode node = requireNode(projectId, nodeId);
                    boolean isEdit = node.getNodeType() == WorkspaceNode.NodeType.EDIT;
                    Long effectiveFolderId = isEdit ? null : folderId;

                    Long oldParentId = node.getParentId();
                    boolean parentChanged = false;
                    if (Boolean.TRUE.equals(req.getClearParent())) {
                        parentChanged = node.getParentId() != null;
                        node.setParentId(null);
                    } else if (req.getParentId() != null && !req.getParentId().equals(node.getParentId())) {
                        if (req.getParentId().equals(nodeId)) {
                            throw new BusinessException("INVALID", "节点不能移动到自身内部");
                        }
                        WorkspaceNode targetParent = requireNode(projectId, req.getParentId());
                        if (!isContainer(targetParent.getNodeType())) {
                            throw new BusinessException("INVALID", "只能移入分组或序列容器");
                        }
                        if (isDescendant(projectId, nodeId, req.getParentId())) {
                            throw new BusinessException("INVALID", "不能将容器移动到自己的子节点下");
                        }
                        if (isContainer(node.getNodeType()) && computeDepth(projectId, req.getParentId()) >= MAX_CONTAINER_DEPTH) {
                            throw new BusinessException("INVALID", "容器嵌套最多支持 " + MAX_CONTAINER_DEPTH + " 层");
                        }
                        parentChanged = true;
                        node.setParentId(req.getParentId());
                    }

                    if (req.getTitle() != null && !req.getTitle().isBlank()) node.setTitle(req.getTitle().trim());
                    boolean descUpdated = false;
                    if (req.getDescription() != null) {
                        node.setDescription(req.getDescription());
                        descUpdated = true;
                    }
                    if (req.getScopeCategory() != null) node.setScopeCategory(req.getScopeCategory());
                    if (req.getMediaKind() != null) node.setMediaKind(req.getMediaKind());
                    if (req.getSortOrder() != null) node.setSortOrder(req.getSortOrder());
                    if (req.getCanvasX() != null) node.setCanvasX(req.getCanvasX());
                    if (req.getCanvasY() != null) node.setCanvasY(req.getCanvasY());
                    if (req.getCanvasW() != null) node.setCanvasW(req.getCanvasW());
                    if (req.getCanvasH() != null) node.setCanvasH(req.getCanvasH());
                    if (req.getFavoriteTakeId() != null) node.setFavoriteTakeId(req.getFavoriteTakeId());
                    if (req.getTakesJson() != null) {
                        String solidified = isEdit
                                ? req.getTakesJson()
                                : solidifyTakesJsonForVault(projectId, effectiveFolderId, req.getTakesJson());
                        node.setTakesJson(solidified);
                    }
                    if (req.getRecipesJson() != null) node.setRecipesJson(req.getRecipesJson());
                    if (req.getContentJson() != null) node.setContentJson(req.getContentJson());

                    // 通过列表/菜单更换父容器且未指定画布坐标时，把节点（连同子树）同步搬到新容器空位
                    if (parentChanged && req.getCanvasX() == null && req.getCanvasY() == null) {
                        double oldX = node.getCanvasX() != null ? node.getCanvasX() : ORIGIN_X;
                        double oldY = node.getCanvasY() != null ? node.getCanvasY() : ORIGIN_Y;
                        double w = node.getCanvasW() != null ? node.getCanvasW() : (isContainer(node.getNodeType()) ? MIN_CONTAINER_W : LEAF_W);
                        double[] targetPos;
                        if (node.getParentId() != null) {
                            List<WorkspaceNode> siblings = listScopeSiblings(projectId, effectiveFolderId, node.getParentId(), isEdit)
                                    .stream().filter(s -> !s.getId().equals(nodeId)).toList();
                            targetPos = computeNextChildPosition(projectId, node.getParentId(), siblings, w);
                        } else {
                            targetPos = computeNextRootPosition(projectId, node.getNodeType());
                        }
                        double dx = targetPos[0] - oldX;
                        double dy = targetPos[1] - oldY;
                        node.setCanvasX(targetPos[0]);
                        node.setCanvasY(targetPos[1]);
                        if (isContainer(node.getNodeType()) && (Math.abs(dx) >= 1 || Math.abs(dy) >= 1)) {
                            shiftDescendantsInTx(projectId, nodeId, dx, dy);
                        }
                    }

                    // 容器更新了描述文本时，若高度不足以容纳描述，自动顺延高度
                    if (descUpdated && isContainer(node.getNodeType()) && req.getCanvasH() == null) {
                        double curW = node.getCanvasW() != null ? node.getCanvasW() : MIN_CONTAINER_W;
                        double descH = estimateDescHeight(node.getDescription(), curW);
                        double minH = descH > 0 ? HEADER_H + descH + 34.0 : MIN_EMPTY_CONTAINER_H;
                        if (node.getCanvasH() == null || node.getCanvasH() < minH) {
                            node.setCanvasH(minH);
                        }
                    }

                    node.setUpdatedAt(LocalDateTime.now());
                    WorkspaceNode saved = nodeRepository.save(node);
                    if (saved.getParentId() != null && (parentChanged || descUpdated || req.getCanvasX() != null || req.getCanvasY() != null || req.getCanvasW() != null || req.getCanvasH() != null)) {
                        expandAncestorEnvelopesInTx(projectId, saved.getParentId());
                    }
                    if (oldParentId != null && !Objects.equals(oldParentId, saved.getParentId())) {
                        // 原父容器保持原样不打乱兄弟
                    }
                    return saved;
                })
        );
        invalidateMaterialCache(projectId);
        return result;
    }

    public List<WorkspaceNode> batchLayout(Long projectId, List<WorkspaceNodeController.BatchLayoutItem> items) {
        Long folderId = resolveFolderId(projectId);
        if (items == null || items.isEmpty()) {
            return listVisibleNodes(projectId, folderId);
        }
        return sqliteBusyRetry.execute("batch-layout-" + projectId, () ->
                transactionTemplate.execute(status -> {
                    Map<Long, WorkspaceNode> byId = listVisibleNodes(projectId, folderId)
                            .stream().collect(Collectors.toMap(WorkspaceNode::getId, n -> n));
                    LocalDateTime now = LocalDateTime.now();
                    List<WorkspaceNode> dirty = new ArrayList<>();
                    for (WorkspaceNodeController.BatchLayoutItem item : items) {
                        WorkspaceNode n = byId.get(item.getId());
                        if (n == null) continue;
                        if (item.getCanvasX() != null) n.setCanvasX(item.getCanvasX());
                        if (item.getCanvasY() != null) n.setCanvasY(item.getCanvasY());
                        if (item.getCanvasW() != null) n.setCanvasW(item.getCanvasW());
                        if (item.getCanvasH() != null) n.setCanvasH(item.getCanvasH());
                        if (item.getSortOrder() != null) n.setSortOrder(item.getSortOrder());
                        if (Boolean.TRUE.equals(item.getClearParent())) {
                            n.setParentId(null);
                        } else if (item.getParentId() != null && !item.getParentId().equals(n.getId())) {
                            n.setParentId(item.getParentId());
                        }
                        n.setUpdatedAt(now);
                        dirty.add(n);
                    }
                    if (!dirty.isEmpty()) {
                        nodeRepository.saveAll(dirty);
                    }
                    return listVisibleNodes(projectId, folderId);
                })
        );
    }

    public void deleteNode(Long projectId, Long nodeId) {
        Long folderId = resolveFolderId(projectId);
        sqliteBusyRetry.execute("delete-ws-node-" + nodeId, () ->
                transactionTemplate.execute(status -> {
                    WorkspaceNode target = requireNode(projectId, nodeId);
                    boolean isEdit = target.getNodeType() == WorkspaceNode.NodeType.EDIT;
                    List<WorkspaceNode> all = listScopeNodes(projectId, isEdit ? null : folderId, isEdit);
                    Set<Long> toDelete = new LinkedHashSet<>();
                    collectSubtree(nodeId, all, toDelete);
                    for (WorkspaceNode candidate : all) {
                        if (toDelete.contains(candidate.getId()) && isProtectedAgentsDoc(candidate)) {
                            throw new BusinessException("PROTECTED", "AGENTS.md 为项目全局规范，不可删除（可编辑内容或关闭自动注入）");
                        }
                    }
                    nodeRepository.deleteAllByIdInBatch(toDelete);
                    return null;
                })
        );
        invalidateMaterialCache(projectId);
    }

    private boolean isProtectedAgentsDoc(WorkspaceNode node) {
        if (node == null || node.getNodeType() != WorkspaceNode.NodeType.DOCUMENT) return false;
        if ("AGENTS.md".equalsIgnoreCase(node.getTitle())) return true;
        return node.getContentJson() != null && node.getContentJson().contains("\"AGENTS_MD\"");
    }

    public WorkspaceNode duplicateNode(Long projectId, Long nodeId) {
        WorkspaceNode result = sqliteBusyRetry.execute("duplicate-ws-node-" + nodeId, () ->
                transactionTemplate.execute(status -> {
                    WorkspaceNode src = requireNode(projectId, nodeId);
                    WorkspaceNode copy = WorkspaceNode.builder()
                            .projectId(projectId)
                            .folderId(src.getNodeType() == WorkspaceNode.NodeType.EDIT ? null : src.getFolderId())
                            .parentId(src.getParentId())
                            .nodeType(src.getNodeType())
                            .scopeCategory(src.getScopeCategory())
                            .mediaKind(src.getMediaKind())
                            .title(src.getTitle() + " 副本")
                            .description(src.getDescription())
                            .sortOrder(src.getSortOrder() + 1)
                            .canvasX((src.getCanvasX() != null ? src.getCanvasX() : 80.0) + 40.0)
                            .canvasY((src.getCanvasY() != null ? src.getCanvasY() : 80.0) + 40.0)
                            .canvasW(src.getCanvasW())
                            .canvasH(src.getCanvasH())
                            .favoriteTakeId(src.getFavoriteTakeId())
                            .takesJson(src.getTakesJson())
                            .recipesJson(src.getRecipesJson())
                            .contentJson(src.getContentJson())
                            .updatedAt(LocalDateTime.now())
                            .build();
                    return nodeRepository.save(copy);
                })
        );
        invalidateMaterialCache(projectId);
        return result;
    }

    /**
     * 更新画布纯净截图封面（由前端离屏 Canvas 按节点/连线/展板合成，不含四周 UI 按钮）：
     * 存放于 workspace/{projectId}/covers/...，替换时自动清理旧封面，零磁盘堆积且绝不误删用户素材。
     */
    public Map<String, Object> updateCanvasCover(Long projectId, MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new BusinessException("INVALID", "封面图片不能为空");
        }
        if (file.getSize() > 3L * 1024 * 1024) {
            throw new BusinessException("PAYLOAD_TOO_LARGE", "封面图片不能超过 3MB");
        }
        String ct = file.getContentType() != null ? file.getContentType().toLowerCase(Locale.ROOT) : "image/webp";
        if (!ct.startsWith("image/")) {
            throw new BusinessException("INVALID", "仅支持图片格式封面");
        }
        try {
            String newRef = assetStorage.put(file.getInputStream(), ct, "workspace", projectId + "/covers");
            String coverPrefix = "workspace/" + projectId + "/covers/";
            String oldRef = sqliteBusyRetry.execute("update-canvas-cover-" + projectId, () ->
                    transactionTemplate.execute(status -> {
                        Project project = projectRepository.findById(projectId)
                                .orElseThrow(() -> new BusinessException("NOT_FOUND", "画布不存在: " + projectId));
                        String prev = project.getCoverImage();
                        project.setCoverImage(newRef);
                        project.setUpdatedAt(LocalDateTime.now());
                        projectRepository.save(project);
                        return prev;
                    })
            );
            if (oldRef != null && oldRef.startsWith(coverPrefix) && !oldRef.equals(newRef)) {
                assetStorage.delete(oldRef);
            }
            return Map.of(
                    "ok", true,
                    "coverImage", newRef,
                    "url", assetStorage.previewUrl(newRef)
            );
        } catch (IOException e) {
            throw new BusinessException("UPLOAD_FAILED", "保存画布封面失败: " + e.getMessage());
        }
    }

    /** 清空画布封面（画布清空所有节点时调用） */
    public void clearCanvasCover(Long projectId) {
        String coverPrefix = "workspace/" + projectId + "/covers/";
        String oldRef = sqliteBusyRetry.execute("clear-canvas-cover-" + projectId, () ->
                transactionTemplate.execute(status -> {
                    Project project = projectRepository.findById(projectId).orElse(null);
                    if (project == null) return null;
                    String prev = project.getCoverImage();
                    if (prev != null && !prev.isBlank()) {
                        project.setCoverImage(null);
                        projectRepository.save(project);
                    }
                    return prev;
                })
        );
        if (oldRef != null && oldRef.startsWith(coverPrefix)) {
            assetStorage.delete(oldRef);
        }
    }

    /**
     * 上传本地媒体到指定资产节点（新增候选 Take）或新建资产节点
     */
    public WorkspaceNode uploadMedia(Long projectId, Long parentId, Long targetNodeId, MultipartFile file) {
        try {
            Long folderId = resolveFolderId(projectId);
            String origName = file.getOriginalFilename() != null ? file.getOriginalFilename() : "upload.bin";
            String ct = file.getContentType() != null ? file.getContentType() : "application/octet-stream";
            String storageScope = folderId != null ? "folder" : "workspace";
            String storageOwner = String.valueOf(folderId != null ? folderId : projectId);
            String fileRef = assetStorage.put(file.getInputStream(), ct, storageScope, storageOwner);

            String kind = detectTakeKind(ct, origName);
            WorkspaceNode.MediaKind mediaKind = WorkspaceNode.MediaKind.valueOf(kind);
            String takeId = UUID.randomUUID().toString();
            Map<String, Object> take = buildTake(takeId, kind, fileRef, origName, "READY", null, null, 1, null, 0);

            WorkspaceNode result = sqliteBusyRetry.execute("upload-ws-media-" + projectId, () ->
                    transactionTemplate.execute(status -> {
                        if (targetNodeId != null) {
                            WorkspaceNode node = requireNode(projectId, targetNodeId);
                            List<Map<String, Object>> takes = parseList(node.getTakesJson());
                            takes.add(0, take);
                            node.setTakesJson(toJson(takes));
                            if (node.getFavoriteTakeId() == null || node.getFavoriteTakeId().isBlank()) {
                                node.setFavoriteTakeId(takeId);
                            }
                            if (node.getMediaKind() == WorkspaceNode.MediaKind.NONE) {
                                node.setMediaKind(mediaKind);
                            }
                            node.setUpdatedAt(LocalDateTime.now());
                            return nodeRepository.save(node);
                        }
                        if (parentId != null) {
                            requireNode(projectId, parentId);
                        }
                        List<WorkspaceNode> siblings = listScopeSiblings(projectId, folderId, parentId, false);
                        WorkspaceNode.ScopeCategory scope = inferScope(WorkspaceNode.NodeType.ASSET, parentId, projectId);
                        String title = origName.contains(".") ? origName.substring(0, origName.lastIndexOf('.')) : origName;
                        double[] pos = parentId != null
                                ? computeNextChildPosition(projectId, parentId, siblings, LEAF_W)
                                : computeNextRootPosition(projectId, WorkspaceNode.NodeType.ASSET);
                        WorkspaceNode created = WorkspaceNode.builder()
                                .projectId(projectId)
                                .folderId(folderId)
                                .parentId(parentId)
                                .nodeType(WorkspaceNode.NodeType.ASSET)
                                .scopeCategory(scope)
                                .mediaKind(mediaKind)
                                .title(title)
                                .sortOrder(siblings.size())
                                .canvasX(pos[0])
                                .canvasY(pos[1])
                                .canvasW(LEAF_W).canvasH(LEAF_H)
                                .favoriteTakeId(takeId)
                                .takesJson(toJson(List.of(take)))
                                .recipesJson("[]")
                                .contentJson(toJson(Map.of("durationSec", 5)))
                                .updatedAt(LocalDateTime.now())
                                .build();
                        WorkspaceNode saved = nodeRepository.save(created);
                        if (parentId != null) {
                            expandAncestorEnvelopesInTx(projectId, parentId);
                        }
                        return saved;
                    })
            );
            invalidateMaterialCache(projectId);
            return result;
        } catch (IOException e) {
            throw new BusinessException("UPLOAD_FAILED", "上传媒体失败: " + e.getMessage());
        }
    }

    /**
     * 临时导出文件句柄：流式写回响应后自动清理整个临时工作目录，避免成片读入 JVM 堆内存
     */
    public record TempExportFile(Path tempDir, Path file) implements AutoCloseable {
        public long size() throws IOException {
            return Files.size(file);
        }

        @Override
        public void close() {
            deleteDirectoryQuietly(tempDir);
        }
    }

    private static void deleteDirectoryQuietly(Path dir) {
        if (dir == null) {
            return;
        }
        try (var paths = Files.walk(dir)) {
            paths.sorted(Comparator.reverseOrder()).forEach(p -> {
                try {
                    Files.deleteIfExists(p);
                } catch (IOException ignored) {
                }
            });
        } catch (IOException ignored) {
        }
    }

    /**
     * 准备流式导出剪辑台剪映专业版草稿 ZIP（前置完成 DB 与参数校验，ZIP 直接边写边推至 HTTP 输出流，零堆内存缓冲）
     */
    public StreamingResponseBody prepareJianyingDraftExport(Long projectId, Long editNodeId) {
        Long currentUserId = UserContext.get();
        Project project = projectRepository.findById(projectId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "项目不存在"));
        WorkspaceNode editNode = requireNode(projectId, editNodeId);
        if (editNode.getNodeType() != WorkspaceNode.NodeType.EDIT) {
            throw new BusinessException("INVALID", "目标节点不是剪辑工程");
        }

        Map<String, Object> timeline = parseMap(editNode.getContentJson());
        List<Map<String, Object>> tracks = asListOfMaps(timeline.get("tracks"));
        String aspectRatio = String.valueOf(timeline.getOrDefault("aspectRatio", "16:9"));
        int[] dims = resolveExportDimensions(aspectRatio);
        int width = dims[0];
        int height = dims[1];
        double rawFps = toDouble(timeline.get("fps"), 24.0);
        double fps = (Double.isFinite(rawFps) && rawFps > 0.0 && rawFps <= 120.0) ? rawFps : 24.0;

        String folderName = "Jianying_" + sanitizeFileName(project.getName() + "_" + editNode.getTitle());
        List<Map<String, Object>> jyVideos = new ArrayList<>();
        List<Map<String, Object>> jyAudios = new ArrayList<>();
        List<Map<String, Object>> jyTexts = new ArrayList<>();
        List<Map<String, Object>> jyTracks = new ArrayList<>();
        record SrtEntry(double startSec, double durSec, String text) {}
        List<SrtEntry> srtEntries = new ArrayList<>();
        Map<String, String> mediaZipMap = new LinkedHashMap<>();

        long totalDurationUs = 0L;

        for (Map<String, Object> track : tracks) {
            String tType = String.valueOf(track.getOrDefault("type", "VIDEO"));
            boolean muted = Boolean.TRUE.equals(track.get("muted"));
            boolean hidden = Boolean.TRUE.equals(track.get("hidden"));
            double trackVol = Math.max(0.0, Math.min(2.0, toDouble(track.get("volume"), 1.0)));
            List<Map<String, Object>> clips = asListOfMaps(track.get("clips"));
            if (hidden) continue;

            List<Map<String, Object>> segments = new ArrayList<>();
            for (Map<String, Object> clip : clips) {
                double startSec = toDouble(clip.get("startSec"), 0.0);
                double durSec = toDouble(clip.get("durationSec"), 5.0);
                double trimIn = toDouble(clip.get("trimIn"), 0.0);
                long startUs = Math.round(startSec * 1_000_000L);
                long durUs = Math.round(durSec * 1_000_000L);
                long trimInUs = Math.round(trimIn * 1_000_000L);
                double sourceDurSec = toDouble(clip.get("sourceDurationSec"), -1.0);
                double materialDurSec = sourceDurSec >= durSec ? sourceDurSec : durSec;
                long matDurUs = Math.round(materialDurSec * 1_000_000L);
                totalDurationUs = Math.max(totalDurationUs, startUs + durUs);

                if ("SUBTITLE".equalsIgnoreCase(tType)) {
                    String text = String.valueOf(clip.getOrDefault("text", clip.getOrDefault("title", "")));
                    if (!text.isBlank()) {
                        srtEntries.add(new SrtEntry(Math.max(0.0, startSec), Math.max(0.0, durSec), text));
                        String textMatId = UUID.randomUUID().toString();
                        Map<String, Object> textMat = new LinkedHashMap<>();
                        textMat.put("id", textMatId);
                        textMat.put("type", "subtitle");
                        textMat.put("content", text);
                        jyTexts.add(textMat);
                        Map<String, Object> textSeg = new LinkedHashMap<>();
                        textSeg.put("id", UUID.randomUUID().toString());
                        textSeg.put("material_id", textMatId);
                        textSeg.put("target_timerange", Map.of("start", startUs, "duration", durUs));
                        segments.add(textSeg);
                    }
                    continue;
                }

                String fileRef = clip.get("fileRef") != null ? String.valueOf(clip.get("fileRef")) : null;
                if (fileRef == null || fileRef.isBlank()) continue;
                if (!fileController.canAccess(fileRef, currentUserId)) {
                    throw new BusinessException("FORBIDDEN", "无权导出该素材文件");
                }

                String ext = fileRef.contains(".") ? fileRef.substring(fileRef.lastIndexOf('.')).toLowerCase(Locale.ROOT) : ("AUDIO".equalsIgnoreCase(tType) ? ".mp3" : ".mp4");
                String relMediaPath = mediaZipMap.computeIfAbsent(fileRef, k -> {
                    String base = sanitizeFileName(String.valueOf(clip.getOrDefault("title", "clip")));
                    if (base.isEmpty()) base = "clip";
                    return "media/" + base + "_" + UUID.randomUUID().toString().substring(0, 6) + ext;
                });
                String mediaFileName = relMediaPath.substring(relMediaPath.lastIndexOf('/') + 1);

                String matId = UUID.randomUUID().toString();
                if ("AUDIO".equalsIgnoreCase(tType)) {
                    jyAudios.add(Map.of(
                            "id", matId,
                            "name", mediaFileName,
                            "path", relMediaPath,
                            "duration", matDurUs,
                            "type", "extract_music"
                    ));
                } else {
                    String clipKind = String.valueOf(clip.getOrDefault("kind", "")).toUpperCase(Locale.ROOT);
                    boolean isPhoto = "IMAGE".equals(clipKind) || ext.equals(".png") || ext.equals(".jpg") || ext.equals(".jpeg") || ext.equals(".webp");
                    jyVideos.add(Map.of(
                            "id", matId,
                            "material_name", mediaFileName,
                            "path", relMediaPath,
                            "duration", matDurUs,
                            "width", width,
                            "height", height,
                            "type", isPhoto ? "photo" : "video"
                    ));
                }

                Map<String, Object> seg = new LinkedHashMap<>();
                seg.put("id", UUID.randomUUID().toString());
                seg.put("material_id", matId);
                seg.put("volume", muted ? 0.0 : Math.max(0.0, Math.min(2.0, trackVol * toDouble(clip.get("volume"), 1.0))));
                seg.put("source_timerange", Map.of("start", trimInUs, "duration", durUs));
                seg.put("target_timerange", Map.of("start", startUs, "duration", durUs));
                segments.add(seg);
            }

            if (!segments.isEmpty()) {
                String jyTrackType = "AUDIO".equalsIgnoreCase(tType)
                        ? "audio"
                        : "SUBTITLE".equalsIgnoreCase(tType) ? "text" : "video";
                jyTracks.add(Map.of(
                        "id", UUID.randomUUID().toString(),
                        "type", jyTrackType,
                        "segments", segments
                ));
            }
        }

        srtEntries.sort(Comparator.comparingDouble(SrtEntry::startSec));
        StringBuilder srtBuilder = new StringBuilder();
        int srtIndex = 1;
        for (SrtEntry se : srtEntries) {
            srtBuilder.append(srtIndex++).append("\n")
                    .append(formatSrtTime(se.startSec())).append(" --> ").append(formatSrtTime(se.startSec() + se.durSec())).append("\n")
                    .append(se.text()).append("\n\n");
        }

        Map<String, Object> draftInfo = new LinkedHashMap<>();
        draftInfo.put("id", UUID.randomUUID().toString());
        draftInfo.put("name", editNode.getTitle());
        draftInfo.put("fps", fps);
        draftInfo.put("duration", totalDurationUs);
        draftInfo.put("canvas_config", Map.of("width", width, "height", height, "ratio", aspectRatio));
        draftInfo.put("materials", Map.of("videos", jyVideos, "audios", jyAudios, "texts", jyTexts));
        draftInfo.put("tracks", jyTracks);

        Map<String, Object> draftMeta = new LinkedHashMap<>();
        draftMeta.put("draft_id", draftInfo.get("id"));
        draftMeta.put("draft_name", project.getName() + " - " + editNode.getTitle());
        draftMeta.put("tm_duration", totalDurationUs);
        draftMeta.put("tm_draft_create", System.currentTimeMillis() * 1000L);

        final String draftInfoJson;
        final String draftMetaJson;
        try {
            draftInfoJson = objectMapper.writerWithDefaultPrettyPrinter().writeValueAsString(draftInfo);
            draftMetaJson = objectMapper.writerWithDefaultPrettyPrinter().writeValueAsString(draftMeta);
        } catch (IOException e) {
            throw new BusinessException("EXPORT_FAILED", "生成剪映草稿元数据失败: " + e.getMessage());
        }
        final String srtContent = srtBuilder.toString();

        return out -> {
            try (ZipOutputStream zos = new ZipOutputStream(out, StandardCharsets.UTF_8)) {
                writeZipText(zos, folderName + "/draft_info.json", draftInfoJson);
                writeZipText(zos, folderName + "/draft_meta_info.json", draftMetaJson);
                if (!srtContent.isEmpty()) {
                    writeZipText(zos, folderName + "/subtitles.srt", srtContent);
                }
                for (Map.Entry<String, String> e : mediaZipMap.entrySet()) {
                    if (assetStorage.exists(e.getKey())) {
                        zos.putNextEntry(new ZipEntry(folderName + "/" + e.getValue()));
                        try (InputStream is = assetStorage.get(e.getKey())) {
                            is.transferTo(zos);
                        }
                        zos.closeEntry();
                    }
                }
                zos.finish();
            }
        };
    }

    /**
     * 导出剪辑台成片 MP4 到临时文件（使用 JAVE2 内置 FFmpeg 拼接视频轨并混音激活音轨，强制 faststart）。
     * 调用方负责在流式写出完毕后关闭 {@link TempExportFile} 以清理临时目录。
     */
    public TempExportFile exportEditVideoMp4File(Long projectId, Long editNodeId) {
        Long currentUserId = UserContext.get();
        WorkspaceNode editNode = requireNode(projectId, editNodeId);
        if (editNode.getNodeType() != WorkspaceNode.NodeType.EDIT) {
            throw new BusinessException("INVALID", "目标节点不是剪辑工程");
        }

        Map<String, Object> timeline = parseMap(editNode.getContentJson());
        List<Map<String, Object>> tracks = asListOfMaps(timeline.get("tracks"));
        String aspectRatio = String.valueOf(timeline.getOrDefault("aspectRatio", "16:9"));
        int[] dims = resolveExportDimensions(aspectRatio);
        int width = dims[0];
        int height = dims[1];

        List<Map<String, Object>> videoClips = new ArrayList<>();
        List<Map<String, Object>> audioClips = new ArrayList<>();
        List<Map<String, Object>> subtitleClips = new ArrayList<>();
        boolean videoTrackMuted = false;
        double videoTrackVolume = 1.0;
        for (Map<String, Object> t : tracks) {
            if (Boolean.TRUE.equals(t.get("hidden"))) continue;
            String type = String.valueOf(t.getOrDefault("type", "VIDEO"));
            List<Map<String, Object>> clips = asListOfMaps(t.get("clips"));
            double tVol = Math.max(0.0, Math.min(2.0, toDouble(t.get("volume"), 1.0)));
            if ("VIDEO".equalsIgnoreCase(type)) {
                if (Boolean.TRUE.equals(t.get("muted"))) videoTrackMuted = true;
                videoTrackVolume = tVol;
                videoClips.addAll(clips);
            } else if ("AUDIO".equalsIgnoreCase(type) && !Boolean.TRUE.equals(t.get("muted")) && tVol > 0.001) {
                for (Map<String, Object> c : clips) {
                    Map<String, Object> copy = new LinkedHashMap<>(c);
                    double cVol = Math.max(0.0, Math.min(2.0, toDouble(c.get("volume"), 1.0)));
                    copy.put("volume", Math.max(0.0, Math.min(2.0, tVol * cVol)));
                    audioClips.add(copy);
                }
            } else if ("SUBTITLE".equalsIgnoreCase(type)) {
                subtitleClips.addAll(clips);
            }
        }
        videoClips.sort(Comparator.comparingDouble(c -> toDouble(c.get("startSec"), 0.0)));
        if (videoClips.isEmpty()) {
            throw new BusinessException("EMPTY_TIMELINE", "主视频轨暂无片段，请先从上方拖入分镜或素材");
        }

        // 前置全量素材权限校验（视频 + 音频），防止 IDOR 越权导出且避免创建临时目录或触发 FFmpeg
        for (Map<String, Object> clip : videoClips) {
            String ref = clip.get("fileRef") != null ? String.valueOf(clip.get("fileRef")) : null;
            if (ref != null && !ref.isBlank() && !fileController.canAccess(ref, currentUserId)) {
                throw new BusinessException("FORBIDDEN", "无权导出该素材文件");
            }
        }
        for (Map<String, Object> ac : audioClips) {
            String ref = ac.get("fileRef") != null ? String.valueOf(ac.get("fileRef")) : null;
            if (ref != null && !ref.isBlank() && !fileController.canAccess(ref, currentUserId)) {
                throw new BusinessException("FORBIDDEN", "无权导出该素材文件");
            }
        }

        Path tempDir = null;
        try {
            tempDir = Files.createTempDirectory("ws-export-");
            String ffmpeg = new DefaultFFMPEGLocator().getExecutablePath();
            List<Path> normalizedSegments = new ArrayList<>();
            double timelineCursor = 0.0;

            int idx = 0;
            for (Map<String, Object> clip : videoClips) {
                String fileRef = clip.get("fileRef") != null ? String.valueOf(clip.get("fileRef")) : null;
                if (fileRef == null || fileRef.isBlank() || !assetStorage.exists(fileRef)) continue;
                double startSec = Math.max(0.0, toDouble(clip.get("startSec"), timelineCursor));
                double dur = Math.max(0.5, toDouble(clip.get("durationSec"), 5.0));
                double trimIn = Math.max(0.0, toDouble(clip.get("trimIn"), 0.0));

                // 保留真实时间轴空隙：插入黑场静音垫片保证与多轨音频/字幕严格对位
                double gap = startSec - timelineCursor;
                if (gap > 0.08) {
                    Path gapFile = tempDir.resolve("gap_" + idx + ".mp4");
                    String gapStr = String.format(Locale.ROOT, "%.2f", gap);
                    runFfmpeg(List.of(
                            ffmpeg, "-nostdin", "-y",
                            "-f", "lavfi", "-t", gapStr, "-i", "color=c=black:s=" + width + "x" + height + ":r=24",
                            "-f", "lavfi", "-t", gapStr, "-i", "anullsrc=r=44100:cl=stereo",
                            "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p",
                            "-c:a", "aac", "-ar", "44100", "-ac", "2", "-shortest",
                            gapFile.toString()
                    ));
                    if (Files.exists(gapFile)) {
                        normalizedSegments.add(gapFile);
                    }
                    timelineCursor = startSec;
                }

                String ext = fileRef.contains(".") ? fileRef.substring(fileRef.lastIndexOf('.')).toLowerCase(Locale.ROOT) : ".mp4";
                Path rawFile = tempDir.resolve("in_" + idx + ext);
                try (InputStream is = assetStorage.get(fileRef)) {
                    Files.copy(is, rawFile, StandardCopyOption.REPLACE_EXISTING);
                }
                Path normFile = tempDir.resolve("seg_" + idx + ".mp4");
                String durStr = String.format(Locale.ROOT, "%.2f", dur);
                String trimStr = String.format(Locale.ROOT, "%.2f", trimIn);
                String clipKind = String.valueOf(clip.getOrDefault("kind", "")).toUpperCase(Locale.ROOT);
                boolean isImage = "IMAGE".equals(clipKind) || ext.equals(".png") || ext.equals(".jpg") || ext.equals(".jpeg") || ext.equals(".webp");
                boolean needSilentAudio = isImage || videoTrackMuted || videoTrackVolume <= 0.001 || !hasAudioStream(ffmpeg, rawFile);

                List<String> cmd = new ArrayList<>();
                cmd.add(ffmpeg);
                cmd.add("-nostdin");
                cmd.add("-y");
                if (isImage) {
                    cmd.addAll(List.of("-xerror", "-loop", "1", "-t", durStr, "-i", rawFile.toString(),
                            "-f", "lavfi", "-t", durStr, "-i", "anullsrc=r=44100:cl=stereo"));
                } else {
                    cmd.addAll(List.of("-ss", trimStr, "-t", durStr, "-i", rawFile.toString()));
                    if (needSilentAudio) {
                        cmd.addAll(List.of("-f", "lavfi", "-t", durStr, "-i", "anullsrc=r=44100:cl=stereo"));
                    }
                }
                cmd.addAll(List.of(
                        "-map", "0:v:0",
                        "-map", needSilentAudio ? "1:a:0" : "0:a:0",
                        "-vf", "scale=" + width + ":" + height + ":force_original_aspect_ratio=decrease,pad=" + width + ":" + height + ":(ow-iw)/2:(oh-ih)/2,fps=24,format=yuv420p"
                ));
                if (!needSilentAudio && Math.abs(videoTrackVolume - 1.0) > 0.01) {
                    cmd.addAll(List.of("-af", String.format(Locale.ROOT, "volume=%.2f", videoTrackVolume)));
                }
                cmd.addAll(List.of(
                        "-c:v", "libx264", "-preset", "veryfast", "-crf", "23",
                        "-c:a", "aac", "-ar", "44100", "-ac", "2", "-shortest",
                        normFile.toString()
                ));
                runFfmpeg(cmd);
                if (Files.exists(normFile)) {
                    normalizedSegments.add(normFile);
                    timelineCursor = Math.max(timelineCursor, startSec) + dur;
                }
                idx++;
            }

            if (normalizedSegments.isEmpty()) {
                throw new BusinessException("EXPORT_FAILED", "剪辑轨中的媒体文件不存在，无法合成");
            }

            Path listFile = tempDir.resolve("concat.txt");
            StringBuilder listContent = new StringBuilder();
            for (Path seg : normalizedSegments) {
                listContent.append("file '").append(seg.toAbsolutePath().toString().replace("'", "'\\''")).append("'\n");
            }
            Files.writeString(listFile, listContent.toString(), StandardCharsets.UTF_8);

            Path mergedVideo = tempDir.resolve("merged.mp4");
            runFfmpeg(List.of(ffmpeg, "-nostdin", "-y", "-f", "concat", "-safe", "0", "-i", listFile.toString(), "-c", "copy", "-movflags", "+faststart", mergedVideo.toString()));

            Path finalOut = mergedVideo;

            // 多轨音频精确混音：保留原始扩展名，应用 startSec(adelay)、trimIn/durationSec(atrim) 与 volume
            record ExportAudioClip(Path file, double startSec, double trimIn, double durSec, double volume) {}
            List<ExportAudioClip> validAudios = new ArrayList<>();
            int aIdx = 0;
            for (Map<String, Object> ac : audioClips) {
                String ref = ac.get("fileRef") != null ? String.valueOf(ac.get("fileRef")) : null;
                if (ref == null || ref.isBlank() || !assetStorage.exists(ref)) continue;
                String aExt = ref.contains(".") ? ref.substring(ref.lastIndexOf('.')).toLowerCase(Locale.ROOT) : ".mp3";
                Path aFile = tempDir.resolve("audio_" + (aIdx++) + aExt);
                try (InputStream is = assetStorage.get(ref)) {
                    Files.copy(is, aFile, StandardCopyOption.REPLACE_EXISTING);
                }
                validAudios.add(new ExportAudioClip(
                        aFile,
                        Math.max(0.0, toDouble(ac.get("startSec"), 0.0)),
                        Math.max(0.0, toDouble(ac.get("trimIn"), 0.0)),
                        Math.max(0.1, toDouble(ac.get("durationSec"), 5.0)),
                        Math.max(0.0, Math.min(2.0, toDouble(ac.get("volume"), 1.0)))
                ));
            }
            if (!validAudios.isEmpty()) {
                Path mixedOut = tempDir.resolve("mixed.mp4");
                List<String> mixCmd = new ArrayList<>();
                mixCmd.add(ffmpeg);
                mixCmd.add("-nostdin");
                mixCmd.add("-y");
                mixCmd.addAll(List.of("-i", mergedVideo.toString()));
                StringBuilder fc = new StringBuilder();
                StringBuilder amixInputs = new StringBuilder("[0:a]");
                for (int i = 0; i < validAudios.size(); i++) {
                    ExportAudioClip ea = validAudios.get(i);
                    mixCmd.addAll(List.of("-i", ea.file().toString()));
                    int inputIdx = i + 1;
                    long delayMs = Math.round(ea.startSec() * 1000.0);
                    fc.append(String.format(Locale.ROOT,
                            "[%d:a]atrim=start=%.2f:duration=%.2f,asetpts=PTS-STARTPTS,volume=%.2f,adelay=%d|%d[a%d];",
                            inputIdx, ea.trimIn(), ea.durSec(), ea.volume(), delayMs, delayMs, i));
                    amixInputs.append("[a").append(i).append("]");
                }
                fc.append(amixInputs)
                        .append("amix=inputs=").append(validAudios.size() + 1)
                        .append(":duration=first:dropout_transition=2:normalize=0[aout]");
                mixCmd.addAll(List.of(
                        "-filter_complex", fc.toString(),
                        "-map", "0:v:0", "-map", "[aout]",
                        "-c:v", "copy", "-c:a", "aac", "-ar", "44100", "-ac", "2", "-movflags", "+faststart", "-shortest",
                        mixedOut.toString()
                ));
                runFfmpeg(mixCmd);
                if (Files.exists(mixedOut)) {
                    finalOut = mixedOut;
                }
            }

            // 若存在字幕轨，封装 mov_text 软字幕流（零字体缺失崩溃，主流播放器均可开关显示）
            if (!subtitleClips.isEmpty()) {
                subtitleClips.sort(Comparator.comparingDouble(c -> toDouble(c.get("startSec"), 0.0)));
                StringBuilder srt = new StringBuilder();
                int si = 1;
                for (Map<String, Object> sc : subtitleClips) {
                    String text = String.valueOf(sc.getOrDefault("text", sc.getOrDefault("title", ""))).trim();
                    if (text.isEmpty()) continue;
                    double st = Math.max(0.0, toDouble(sc.get("startSec"), 0.0));
                    double du = Math.max(0.2, toDouble(sc.get("durationSec"), 3.0));
                    srt.append(si++).append("\n")
                            .append(formatSrtTime(st)).append(" --> ").append(formatSrtTime(st + du)).append("\n")
                            .append(text).append("\n\n");
                }
                if (!srt.isEmpty()) {
                    Path srtFile = tempDir.resolve("subs.srt");
                    Files.writeString(srtFile, srt.toString(), StandardCharsets.UTF_8);
                    Path subOut = tempDir.resolve("with_subs.mp4");
                    runFfmpeg(List.of(
                            ffmpeg, "-nostdin", "-y",
                            "-i", finalOut.toString(),
                            "-i", srtFile.toString(),
                            "-c:v", "copy", "-c:a", "copy", "-c:s", "mov_text",
                            "-metadata:s:s:0", "language=chi",
                            "-movflags", "+faststart",
                            subOut.toString()
                    ));
                    if (Files.exists(subOut)) {
                        finalOut = subOut;
                    }
                }
            }

            return new TempExportFile(tempDir, finalOut);
        } catch (BusinessException be) {
            deleteDirectoryQuietly(tempDir);
            throw be;
        } catch (Exception e) {
            deleteDirectoryQuietly(tempDir);
            log.error("Export workspace edit video failed", e);
            throw new BusinessException("EXPORT_FAILED", "成片导出失败: " + e.getMessage());
        }
    }

    /**
     * 将剪辑台成片渲染并直接存入项目存储，返回可直接落回画布卡片的 fileRef / url / 比例 / 时长
     */
    public Map<String, Object> renderEditVideoToCanvas(Long projectId, Long editNodeId) {
        WorkspaceNode editNode = requireNode(projectId, editNodeId);
        Map<String, Object> timeline = parseMap(editNode.getContentJson());
        String aspectRatio = String.valueOf(timeline.getOrDefault("aspectRatio", "16:9"));
        List<Map<String, Object>> tracks = asListOfMaps(timeline.get("tracks"));
        double durationSec = 0.0;
        for (Map<String, Object> t : tracks) {
            if (Boolean.TRUE.equals(t.get("hidden"))) continue;
            if (!"VIDEO".equalsIgnoreCase(String.valueOf(t.getOrDefault("type", "")))) continue;
            for (Map<String, Object> c : asListOfMaps(t.get("clips"))) {
                durationSec = Math.max(durationSec, toDouble(c.get("startSec"), 0.0) + toDouble(c.get("durationSec"), 0.0));
            }
        }
        try (TempExportFile exported = exportEditVideoMp4File(projectId, editNodeId);
             InputStream is = Files.newInputStream(exported.file())) {
            String fileRef = assetStorage.put(is, "video/mp4", "workspace", String.valueOf(projectId));
            Map<String, Object> res = new LinkedHashMap<>();
            res.put("fileRef", fileRef);
            res.put("url", assetStorage.previewUrl(fileRef));
            res.put("title", (editNode.getTitle() != null && !editNode.getTitle().isBlank() ? editNode.getTitle() : "剪辑成片") + " · 成片");
            res.put("aspectRatio", aspectRatio);
            res.put("durationSec", Math.round(durationSec * 100.0) / 100.0);
            return res;
        } catch (BusinessException be) {
            throw be;
        } catch (Exception e) {
            log.error("Render edit video to canvas failed", e);
            throw new BusinessException("EXPORT_FAILED", "成片回画布渲染失败: " + e.getMessage());
        }
    }

    /** 按任意 W:H 画幅比例解析 1080p 偶数导出尺寸（兼容 16:9 / 9:16 / 1:1 / 4:3 / 3:4 / 4:5 / 21:9 等） */
    private static int[] resolveExportDimensions(String aspectRatio) {
        if (aspectRatio == null || aspectRatio.isBlank()) return new int[]{1920, 1080};
        String norm = aspectRatio.trim();
        return switch (norm) {
            case "16:9" -> new int[]{1920, 1080};
            case "9:16" -> new int[]{1080, 1920};
            case "1:1" -> new int[]{1080, 1080};
            case "4:3" -> new int[]{1440, 1080};
            case "3:4" -> new int[]{1080, 1440};
            case "4:5" -> new int[]{1080, 1350};
            case "3:2" -> new int[]{1620, 1080};
            case "2:3" -> new int[]{1080, 1620};
            case "21:9" -> new int[]{2520, 1080};
            default -> {
                String[] parts = norm.split(":");
                if (parts.length == 2) {
                    try {
                        double rw = Double.parseDouble(parts[0].trim());
                        double rh = Double.parseDouble(parts[1].trim());
                        if (rw > 0 && rh > 0) {
                            double ratio = Math.max(0.35, Math.min(3.0, rw / rh));
                            int w;
                            int h;
                            if (ratio >= 1.0) {
                                h = 1080;
                                w = (int) Math.round(h * ratio);
                            } else {
                                w = 1080;
                                h = (int) Math.round(w / ratio);
                            }
                            w = Math.max(320, (w / 2) * 2);
                            h = Math.max(320, (h / 2) * 2);
                            yield new int[]{w, h};
                        }
                    } catch (NumberFormatException ignored) {
                        // fallback
                    }
                }
                yield new int[]{1920, 1080};
            }
        };
    }

    /**
     * 准备流式打包导出整个项目文档与媒体文件 ZIP（边压缩边写出至 HTTP 输出流，零堆内存缓冲）
     */
    public StreamingResponseBody prepareProjectFilesExport(Long projectId) {
        Long currentUserId = UserContext.get();
        Project project = projectRepository.findById(projectId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "项目不存在"));
        List<WorkspaceNode> all = listOrBootstrap(projectId);
        // 前置校验所有资产 fileRef 访问权限
        for (WorkspaceNode node : all) {
            if (node.getNodeType() != WorkspaceNode.NodeType.ASSET) continue;
            for (Map<String, Object> take : parseList(node.getTakesJson())) {
                String ref = take.get("fileRef") != null ? String.valueOf(take.get("fileRef")) : null;
                if (ref != null && !ref.isBlank() && !fileController.canAccess(ref, currentUserId)) {
                    throw new BusinessException("FORBIDDEN", "无权导出该素材文件");
                }
            }
        }
        Map<Long, WorkspaceNode> byId = all.stream().collect(Collectors.toMap(WorkspaceNode::getId, n -> n));
        String rootPrefix = sanitizeFileName(project.getName()) + "/";

        return out -> {
            try (ZipOutputStream zos = new ZipOutputStream(out, StandardCharsets.UTF_8)) {
                Set<String> usedEntries = new HashSet<>();
                for (WorkspaceNode node : all) {
                    String pathPrefix = rootPrefix + buildFolderPath(node, byId);
                    if (node.getNodeType() == WorkspaceNode.NodeType.DOCUMENT) {
                        Map<String, Object> c = parseMap(node.getContentJson());
                        String md = String.valueOf(c.getOrDefault("markdown", node.getDescription() != null ? node.getDescription() : ""));
                        String entry = uniqueEntry(usedEntries, pathPrefix + sanitizeFileName(node.getTitle()) + ".md");
                        writeZipText(zos, entry, md);
                    } else if (node.getNodeType() == WorkspaceNode.NodeType.ASSET) {
                        List<Map<String, Object>> takes = parseList(node.getTakesJson());
                        int tIdx = 1;
                        for (Map<String, Object> take : takes) {
                            String ref = take.get("fileRef") != null ? String.valueOf(take.get("fileRef")) : null;
                            if (ref == null || !assetStorage.exists(ref)) continue;
                            String ext = ref.contains(".") ? ref.substring(ref.lastIndexOf('.')) : ".bin";
                            String entry = uniqueEntry(usedEntries, pathPrefix + sanitizeFileName(node.getTitle()) + "_v" + (tIdx++) + ext);
                            zos.putNextEntry(new ZipEntry(entry));
                            try (InputStream is = assetStorage.get(ref)) {
                                is.transferTo(zos);
                            }
                            zos.closeEntry();
                        }
                    }
                }
                zos.finish();
            }
        };
    }

    // --- 内部工具 ---

    private WorkspaceNode saveNode(WorkspaceNode n) {
        n.setUpdatedAt(LocalDateTime.now());
        return nodeRepository.save(n);
    }

    public WorkspaceNode requireNode(Long projectId, Long nodeId) {
        WorkspaceNode node = nodeRepository.findById(nodeId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "节点不存在: " + nodeId));
        if (node.getNodeType() == WorkspaceNode.NodeType.EDIT) {
            if (!projectId.equals(node.getProjectId())) {
                throw new BusinessException("FORBIDDEN", "剪辑工程不属于当前画布");
            }
            return node;
        }
        Long folderId = resolveFolderId(projectId);
        if (folderId != null) {
            if (!folderId.equals(node.getFolderId())) {
                throw new BusinessException("FORBIDDEN", "素材不属于当前项目");
            }
            return node;
        }
        if (node.getFolderId() != null || !projectId.equals(node.getProjectId())) {
            throw new BusinessException("FORBIDDEN", "节点不属于当前项目");
        }
        return node;
    }

    private boolean isContainer(WorkspaceNode.NodeType t) {
        return t == WorkspaceNode.NodeType.GROUP || t == WorkspaceNode.NodeType.SEQUENCE;
    }

    private int computeDepth(Long projectId, Long nodeId) {
        Long folderId = resolveFolderId(projectId);
        Map<Long, WorkspaceNode> byId = listScopeNodes(projectId, folderId, false)
                .stream().collect(Collectors.toMap(WorkspaceNode::getId, n -> n));
        int depth = 0;
        Long cur = nodeId;
        Set<Long> visited = new HashSet<>();
        while (cur != null && visited.add(cur)) {
            WorkspaceNode n = byId.get(cur);
            if (n == null) break;
            if (isContainer(n.getNodeType())) depth++;
            cur = n.getParentId();
        }
        return depth;
    }

    private boolean isDescendant(Long projectId, Long ancestorId, Long candidateId) {
        Long folderId = resolveFolderId(projectId);
        Map<Long, WorkspaceNode> byId = listScopeNodes(projectId, folderId, false)
                .stream().collect(Collectors.toMap(WorkspaceNode::getId, n -> n));
        Long cur = candidateId;
        Set<Long> visited = new HashSet<>();
        while (cur != null && visited.add(cur)) {
            if (cur.equals(ancestorId)) return true;
            WorkspaceNode n = byId.get(cur);
            cur = n != null ? n.getParentId() : null;
        }
        return false;
    }

    private void collectSubtree(Long rootId, List<WorkspaceNode> all, Set<Long> out) {
        if (!out.add(rootId)) return;
        for (WorkspaceNode n : all) {
            if (rootId.equals(n.getParentId())) {
                collectSubtree(n.getId(), all, out);
            }
        }
    }

    private WorkspaceNode.ScopeCategory inferScope(WorkspaceNode.NodeType type, Long parentId, Long projectId) {
        if (parentId != null) {
            Long folderId = resolveFolderId(projectId);
            Optional<WorkspaceNode> parent = nodeRepository.findById(parentId);
            if (parent.isPresent()) {
                WorkspaceNode p = parent.get();
                boolean sameScope = folderId != null
                        ? folderId.equals(p.getFolderId())
                        : (p.getFolderId() == null && projectId.equals(p.getProjectId()));
                if (sameScope) {
                    return p.getScopeCategory();
                }
            }
        }
        return switch (type) {
            case DOCUMENT -> WorkspaceNode.ScopeCategory.DOC;
            case SEQUENCE -> WorkspaceNode.ScopeCategory.STORYBOARD;
            case EDIT -> WorkspaceNode.ScopeCategory.EDIT;
            case SCENE_3D -> WorkspaceNode.ScopeCategory.MEDIA;
            default -> WorkspaceNode.ScopeCategory.MEDIA;
        };
    }

    private WorkspaceNode.MediaKind inferMediaKind(WorkspaceNode.NodeType type) {
        return switch (type) {
            case EDIT -> WorkspaceNode.MediaKind.VIDEO;
            case ASSET -> WorkspaceNode.MediaKind.MIXED;
            default -> WorkspaceNode.MediaKind.NONE;
        };
    }

    private String defaultTitle(WorkspaceNode.NodeType type) {
        return switch (type) {
            case GROUP -> "新建分组";
            case SEQUENCE -> "新建分镜序列";
            case ASSET -> "新建素材";
            case DOCUMENT -> "新建文档";
            case SCENE_3D -> "新建 3D 场景";
            case EDIT -> "新建剪辑";
        };
    }

    private String detectTakeKind(String contentType, String fileName) {
        String lower = (contentType + " " + fileName).toLowerCase(Locale.ROOT);
        if (lower.contains("video") || lower.endsWith(".mp4") || lower.endsWith(".mov") || lower.endsWith(".webm")) return "VIDEO";
        if (lower.contains("audio") || lower.endsWith(".mp3") || lower.endsWith(".wav") || lower.endsWith(".m4a")) return "AUDIO";
        return "IMAGE";
    }

    private Map<String, Object> buildTake(String id, String kind, String fileRef, String name, String status,
                                          String prompt, String model, int recipeVersion, Integer durationSec, int creditsCost) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", id);
        m.put("kind", kind);
        m.put("fileRef", fileRef);
        m.put("url", assetStorage.previewUrl(fileRef));
        m.put("name", name);
        m.put("status", status);
        m.put("recipeVersion", recipeVersion);
        if (prompt != null) m.put("prompt", prompt);
        if (model != null) m.put("model", model);
        if (durationSec != null) m.put("durationSec", durationSec);
        m.put("creditsCost", creditsCost);
        m.put("createdAt", LocalDateTime.now().format(ISO_FMT));
        return m;
    }

    private Map<String, Object> buildRecipe(int version, String label, String prompt, String model,
                                            String aspectRatio, String resolution, Integer durationSec,
                                            Integer seed, String mode, List<String> refFileRefs) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("version", version);
        m.put("label", label);
        m.put("prompt", prompt);
        m.put("model", model);
        m.put("aspectRatio", aspectRatio);
        m.put("resolution", resolution);
        if (durationSec != null) m.put("durationSec", durationSec);
        if (seed != null) m.put("seed", seed);
        m.put("mode", mode);
        m.put("refFileRefs", refFileRefs);
        m.put("createdAt", LocalDateTime.now().format(ISO_FMT));
        return m;
    }

    private String toJson(Object obj) {
        try {
            return objectMapper.writeValueAsString(obj);
        } catch (Exception e) {
            return "{}";
        }
    }

    private Map<String, Object> parseMap(String json) {
        if (json == null || json.isBlank()) return new LinkedHashMap<>();
        try {
            return objectMapper.readValue(json, new TypeReference<>() {});
        } catch (Exception e) {
            return new LinkedHashMap<>();
        }
    }

    private List<Map<String, Object>> parseList(String json) {
        if (json == null || json.isBlank()) return new ArrayList<>();
        try {
            return objectMapper.readValue(json, new TypeReference<>() {});
        } catch (Exception e) {
            return new ArrayList<>();
        }
    }

    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> asListOfMaps(Object o) {
        if (o instanceof List<?> list) {
            List<Map<String, Object>> res = new ArrayList<>();
            for (Object item : list) {
                if (item instanceof Map<?, ?> m) {
                    res.add((Map<String, Object>) m);
                }
            }
            return res;
        }
        return List.of();
    }

    private double toDouble(Object o, double fallback) {
        if (o instanceof Number n) return n.doubleValue();
        if (o != null) {
            try { return Double.parseDouble(o.toString()); } catch (Exception ignored) {}
        }
        return fallback;
    }

    private String sanitizeFileName(String s) {
        if (s == null || s.isBlank()) return "untitled";
        return s.replaceAll("[\\\\/:*?\"<>|\\s]+", "_").replaceAll("^_+|_+$", "");
    }

    private String buildFolderPath(WorkspaceNode node, Map<Long, WorkspaceNode> byId) {
        Deque<String> parts = new ArrayDeque<>();
        Long cur = node.getParentId();
        Set<Long> visited = new HashSet<>();
        while (cur != null && visited.add(cur)) {
            WorkspaceNode p = byId.get(cur);
            if (p == null) break;
            parts.addFirst(sanitizeFileName(p.getTitle()));
            cur = p.getParentId();
        }
        return parts.isEmpty() ? "" : String.join("/", parts) + "/";
    }

    private String uniqueEntry(Set<String> used, String candidate) {
        if (used.add(candidate)) return candidate;
        int dot = candidate.lastIndexOf('.');
        String base = dot > 0 ? candidate.substring(0, dot) : candidate;
        String ext = dot > 0 ? candidate.substring(dot) : "";
        int i = 2;
        while (!used.add(base + "_" + i + ext)) i++;
        return base + "_" + i + ext;
    }

    private void writeZipText(ZipOutputStream zos, String name, String content) throws IOException {
        zos.putNextEntry(new ZipEntry(name));
        zos.write(content.getBytes(StandardCharsets.UTF_8));
        zos.closeEntry();
    }

    private String formatSrtTime(double sec) {
        long ms = Math.max(0L, Math.round(sec * 1000.0));
        long h = ms / 3_600_000;
        long m = (ms % 3_600_000) / 60_000;
        long s = (ms % 60_000) / 1000;
        long rem = ms % 1000;
        return String.format(Locale.ROOT, "%02d:%02d:%02d,%03d", h, m, s, rem);
    }

    /**
     * 向资产节点原子追加一个 GENERATING 占位 Take，并可选同步追加一条生成配方 Recipe
     */
    public WorkspaceNode appendPlaceholderTake(Long projectId, Long nodeId,
                                               Map<String, Object> take,
                                               Map<String, Object> recipe) {
        WorkspaceNode result = sqliteBusyRetry.execute("append-placeholder-take-" + nodeId, () ->
                transactionTemplate.execute(status -> {
                    WorkspaceNode node = requireNode(projectId, nodeId);
                    List<Map<String, Object>> takes = new ArrayList<>(parseList(node.getTakesJson()));
                    takes.add(0, take);
                    node.setTakesJson(toJson(takes));

                    if (recipe != null) {
                        List<Map<String, Object>> recipes = new ArrayList<>(parseList(node.getRecipesJson()));
                        int nextVer = recipes.stream()
                                .mapToInt(r -> r.get("version") instanceof Number n ? n.intValue() : 0)
                                .max().orElse(0) + 1;
                        recipe.put("version", nextVer);
                        if (!recipe.containsKey("label") || recipe.get("label") == null) {
                            recipe.put("label", "V" + nextVer + " Agent 生成配方");
                        }
                        recipes.add(0, recipe);
                        node.setRecipesJson(toJson(recipes));
                    }

                    String kind = String.valueOf(take.getOrDefault("kind", "IMAGE"));
                    if ("VIDEO".equalsIgnoreCase(kind)) {
                        node.setMediaKind(node.getMediaKind() == WorkspaceNode.MediaKind.IMAGE
                                ? WorkspaceNode.MediaKind.MIXED
                                : WorkspaceNode.MediaKind.VIDEO);
                    } else if (node.getMediaKind() == WorkspaceNode.MediaKind.NONE) {
                        node.setMediaKind(WorkspaceNode.MediaKind.IMAGE);
                    }
                    node.setUpdatedAt(LocalDateTime.now());
                    return nodeRepository.save(node);
                })
        );
        invalidateMaterialCache(projectId);
        return result;
    }

    /**
     * 异步生成任务完成后，原子回写 WorkspaceNode.takes（将 GENERATING 占位更新为 READY 或 FAILED）
     */
    public WorkspaceNode completeTake(Long nodeId, String takeId, String statusText,
                                      String primaryFileRef, String errorMessage,
                                      int creditsCost, List<Map<String, Object>> extraReadyTakes) {
        WorkspaceNode result = sqliteBusyRetry.execute("complete-take-" + nodeId, () ->
                transactionTemplate.execute(status -> {
                    WorkspaceNode node = nodeRepository.findById(nodeId).orElse(null);
                    if (node == null) return null;
                    List<Map<String, Object>> takes = new ArrayList<>(parseList(node.getTakesJson()));
                    boolean matched = false;
                    for (Map<String, Object> t : takes) {
                        if (Objects.equals(String.valueOf(t.get("id")), takeId)) {
                            t.put("status", statusText);
                            if (primaryFileRef != null && !primaryFileRef.isBlank()) {
                                t.put("fileRef", primaryFileRef);
                                t.put("url", "/api/files/" + primaryFileRef);
                            }
                            if (creditsCost > 0) {
                                t.put("creditsCost", creditsCost);
                            }
                            if (errorMessage != null && !errorMessage.isBlank()) {
                                t.put("error", errorMessage);
                            }
                            matched = true;
                            break;
                        }
                    }
                    if (!matched && primaryFileRef != null && !primaryFileRef.isBlank()) {
                        takes.add(0, buildTake(takeId, "IMAGE", primaryFileRef, "AI 生成", statusText,
                                null, null, 1, null, creditsCost));
                    }
                    if (extraReadyTakes != null && !extraReadyTakes.isEmpty()) {
                        takes.addAll(1, extraReadyTakes);
                    }
                    node.setTakesJson(toJson(takes));
                    if ("READY".equals(statusText)
                            && (node.getFavoriteTakeId() == null || node.getFavoriteTakeId().isBlank())) {
                        node.setFavoriteTakeId(takeId);
                    }
                    node.setUpdatedAt(LocalDateTime.now());
                    return nodeRepository.save(node);
                })
        );
        if (result != null) {
            invalidateMaterialCache(result.getProjectId());
        }
        return result;
    }

    /** 固定容量 32KB 环形尾部缓冲，彻底杜绝 FFmpeg 刷屏日志撑爆 JVM 堆内存 */
    private static final class BoundedTailOutput {
        private final byte[] buf;
        private int pos = 0;
        private boolean wrapped = false;

        BoundedTailOutput(int capacity) {
            this.buf = new byte[capacity];
        }

        void append(byte[] data, int len) {
            if (len <= 0) return;
            if (len >= buf.length) {
                System.arraycopy(data, len - buf.length, buf, 0, buf.length);
                pos = 0;
                wrapped = true;
                return;
            }
            int first = Math.min(len, buf.length - pos);
            System.arraycopy(data, 0, buf, pos, first);
            int rem = len - first;
            if (rem > 0) {
                System.arraycopy(data, first, buf, 0, rem);
                pos = rem;
                wrapped = true;
            } else {
                pos += first;
                if (pos == buf.length) {
                    pos = 0;
                    wrapped = true;
                }
            }
        }

        String asUtf8String() {
            if (!wrapped) {
                return new String(buf, 0, pos, StandardCharsets.UTF_8);
            }
            byte[] ordered = new byte[buf.length];
            int tailLen = buf.length - pos;
            System.arraycopy(buf, pos, ordered, 0, tailLen);
            System.arraycopy(buf, 0, ordered, tailLen, pos);
            return new String(ordered, StandardCharsets.UTF_8);
        }
    }

    private static Thread startBoundedDrainThread(InputStream in, BoundedTailOutput tail, String threadName) {
        Thread t = new Thread(() -> {
            byte[] chunk = new byte[4096];
            try (InputStream is = in) {
                int n;
                while ((n = is.read(chunk)) != -1) {
                    tail.append(chunk, n);
                }
            } catch (IOException ignored) {
            }
        }, threadName);
        t.setDaemon(true);
        t.start();
        return t;
    }

    private boolean hasAudioStream(String ffmpeg, Path mediaFile) {
        Process p = null;
        try {
            ProcessBuilder pb = new ProcessBuilder(ffmpeg, "-nostdin", "-hide_banner", "-i", mediaFile.toString());
            pb.redirectErrorStream(true);
            p = pb.start();
            try {
                p.getOutputStream().close();
            } catch (IOException ignored) {
            }
            BoundedTailOutput tail = new BoundedTailOutput(FFMPEG_OUTPUT_TAIL_MAX_BYTES);
            Thread reader = startBoundedDrainThread(p.getInputStream(), tail, "ffmpeg-probe-drain");
            boolean finished = p.waitFor(FFMPEG_PROBE_TIMEOUT_SECONDS, TimeUnit.SECONDS);
            if (!finished) {
                p.destroyForcibly();
                p.waitFor(3, TimeUnit.SECONDS);
                reader.join(1000);
                log.warn("FFmpeg audio probe timed out for {}", mediaFile.getFileName());
                return false;
            }
            reader.join(2000);
            return tail.asUtf8String().contains("Audio:");
        } catch (InterruptedException ie) {
            if (p != null) p.destroyForcibly();
            Thread.currentThread().interrupt();
            return false;
        } catch (Exception e) {
            if (p != null) p.destroyForcibly();
            return false;
        }
    }

    private void runFfmpeg(List<String> cmd) throws IOException, InterruptedException {
        List<String> effectiveCmd = cmd;
        if (cmd != null && !cmd.isEmpty() && !cmd.contains("-nostdin")) {
            effectiveCmd = new ArrayList<>(cmd.size() + 1);
            effectiveCmd.add(cmd.get(0));
            effectiveCmd.add("-nostdin");
            effectiveCmd.addAll(cmd.subList(1, cmd.size()));
        }
        ProcessBuilder pb = new ProcessBuilder(effectiveCmd);
        pb.redirectErrorStream(true);
        Process p = pb.start();
        try {
            p.getOutputStream().close();
        } catch (IOException ignored) {
        }
        BoundedTailOutput tail = new BoundedTailOutput(FFMPEG_OUTPUT_TAIL_MAX_BYTES);
        Thread reader = startBoundedDrainThread(p.getInputStream(), tail, "ffmpeg-output-drain");
        try {
            boolean finished = p.waitFor(FFMPEG_TIMEOUT_SECONDS, TimeUnit.SECONDS);
            if (!finished) {
                p.destroyForcibly();
                p.waitFor(5, TimeUnit.SECONDS);
                reader.join(2000);
                String output = tail.asUtf8String();
                log.warn("FFmpeg timed out after {}s: {}", FFMPEG_TIMEOUT_SECONDS,
                        output.length() > 600 ? output.substring(output.length() - 600) : output);
                throw new BusinessException("EXPORT_FAILED", "导出超时");
            }
            reader.join(5000);
            int code = p.exitValue();
            if (code != 0) {
                String output = tail.asUtf8String();
                log.warn("FFmpeg exited {}: {}", code, output.length() > 600 ? output.substring(output.length() - 600) : output);
                throw new BusinessException("FFMPEG_ERROR", "FFmpeg 处理失败（退出码 " + code + "）");
            }
        } catch (InterruptedException ie) {
            p.destroyForcibly();
            Thread.currentThread().interrupt();
            throw ie;
        }
    }

    /* ==================== 画布递归自底向上自动排版与包络维护 ==================== */

    private record MeasuredBox(
            WorkspaceNode node,
            double w,
            double h,
            double descH,
            List<PlacedChild> children
    ) {}

    private record PlacedChild(MeasuredBox box, double relX, double relY) {}

    private double estimateDescHeight(String description, double containerWidth) {
        if (description == null || description.isBlank()) return 0.0;
        String text = description.trim();
        double innerW = Math.max(160.0, containerWidth - PAD_X * 2);
        int charsPerLine = Math.max(12, (int) Math.floor(innerW / 11.5));
        String[] paragraphs = text.split("\\r?\\n");
        int lines = 0;
        for (String p : paragraphs) {
            lines += Math.max(1, (int) Math.ceil((double) p.length() / charsPerLine));
        }
        int clamped = Math.min(4, Math.max(1, lines));
        return clamped * 18.0 + 18.0;
    }

    private double maxRowWidthForDepth(int depth, boolean isSequence) {
        if (isSequence) return MAX_ROW_W_SEQUENCE;
        if (depth <= 0) return MAX_ROW_W_ROOT;
        if (depth == 1) return MAX_ROW_W_NESTED;
        return MAX_ROW_W_DEEP;
    }

    private MeasuredBox measureSubtree(WorkspaceNode node, Map<Long, List<WorkspaceNode>> childrenMap, int depth) {
        if (!isContainer(node.getNodeType())) {
            return new MeasuredBox(node, LEAF_W, LEAF_H, 0.0, List.of());
        }
        List<WorkspaceNode> raw = new ArrayList<>(childrenMap.getOrDefault(node.getId(), List.of()));
        raw.sort(Comparator.comparingInt(WorkspaceNode::getSortOrder).thenComparingLong(WorkspaceNode::getId));
        boolean isSeq = node.getNodeType() == WorkspaceNode.NodeType.SEQUENCE;

        List<WorkspaceNode> ordered;
        if (isSeq) {
            ordered = raw;
        } else {
            ordered = new ArrayList<>(raw.size());
            for (WorkspaceNode c : raw) if (!isContainer(c.getNodeType())) ordered.add(c);
            for (WorkspaceNode c : raw) if (isContainer(c.getNodeType())) ordered.add(c);
        }

        List<MeasuredBox> measuredKids = new ArrayList<>(ordered.size());
        for (WorkspaceNode c : ordered) {
            measuredKids.add(measureSubtree(c, childrenMap, depth + 1));
        }

        if (measuredKids.isEmpty()) {
            double descH = estimateDescHeight(node.getDescription(), MIN_CONTAINER_W);
            double h = descH > 0 ? HEADER_H + descH + 34.0 : MIN_EMPTY_CONTAINER_H;
            return new MeasuredBox(node, MIN_CONTAINER_W, h, descH, List.of());
        }

        double maxRowW = maxRowWidthForDepth(depth, isSeq);
        List<PlacedChild> placed = new ArrayList<>(measuredKids.size());
        double curX = 0.0;
        double curY = 0.0;
        double rowH = 0.0;
        double maxContentW = 0.0;
        Boolean prevWasContainer = null;

        for (MeasuredBox kid : measuredKids) {
            boolean kidIsContainer = isContainer(kid.node().getNodeType());
            boolean forceNewRow = !isSeq && Boolean.FALSE.equals(prevWasContainer) && kidIsContainer;
            boolean overflowsRow = curX > 0 && curX + kid.w() > maxRowW;
            if (forceNewRow || overflowsRow) {
                curX = 0.0;
                curY += rowH + GAP_Y;
                rowH = 0.0;
            }
            placed.add(new PlacedChild(kid, curX, curY));
            curX += kid.w() + GAP_X;
            maxContentW = Math.max(maxContentW, curX - GAP_X);
            rowH = Math.max(rowH, kid.h());
            prevWasContainer = kidIsContainer;
        }

        double totalContentH = curY + rowH;
        double containerW = Math.max(MIN_CONTAINER_W, maxContentW + PAD_X * 2);
        double descH = estimateDescHeight(node.getDescription(), containerW);
        double containerH = HEADER_H + descH + PAD_TOP + totalContentH + PAD_BOTTOM;
        return new MeasuredBox(node, containerW, containerH, descH, placed);
    }

    private void applyMeasuredLayout(MeasuredBox box, double worldX, double worldY, List<WorkspaceNode> dirty) {
        double rx = Math.round(worldX);
        double ry = Math.round(worldY);
        double rw = Math.round(box.w());
        double rh = Math.round(box.h());
        WorkspaceNode n = box.node();
        n.setCanvasX(rx);
        n.setCanvasY(ry);
        n.setCanvasW(rw);
        n.setCanvasH(rh);
        dirty.add(n);
        if (box.children().isEmpty()) return;
        double contentOriginX = rx + PAD_X;
        double contentOriginY = ry + HEADER_H + box.descH() + PAD_TOP;
        for (PlacedChild pc : box.children()) {
            applyMeasuredLayout(pc.box(), contentOriginX + pc.relX(), contentOriginY + pc.relY(), dirty);
        }
    }

    /**
     * 纵向分区泳道整树自底向上重排并保存（供 bootstrap / 迁移 / 溢出修复共用）
     */
    private void recomputeAndSaveTreeLayout(List<WorkspaceNode> allNodes) {
        if (allNodes == null || allNodes.isEmpty()) return;
        Map<Long, WorkspaceNode> byId = allNodes.stream().collect(Collectors.toMap(WorkspaceNode::getId, n -> n, (a, b) -> a));
        Map<Long, List<WorkspaceNode>> childrenMap = new HashMap<>();
        List<WorkspaceNode> roots = new ArrayList<>();

        for (WorkspaceNode n : allNodes) {
            if (n.getParentId() != null && byId.containsKey(n.getParentId())) {
                childrenMap.computeIfAbsent(n.getParentId(), k -> new ArrayList<>()).add(n);
            } else {
                roots.add(n);
            }
        }

        List<WorkspaceNode> dirty = new ArrayList<>();
        double curY = ORIGIN_Y;

        for (WorkspaceNode.ScopeCategory sc : SCOPE_LAYOUT_ORDER) {
            List<WorkspaceNode> scopeRoots = roots.stream()
                    .filter(n -> n.getScopeCategory() == sc)
                    .sorted(Comparator.comparingInt(WorkspaceNode::getSortOrder).thenComparingLong(WorkspaceNode::getId))
                    .toList();
            if (scopeRoots.isEmpty()) continue;

            List<WorkspaceNode> rootContainers = scopeRoots.stream().filter(n -> isContainer(n.getNodeType())).toList();
            List<WorkspaceNode> rootLeaves = scopeRoots.stream().filter(n -> !isContainer(n.getNodeType())).toList();

            for (WorkspaceNode container : rootContainers) {
                MeasuredBox box = measureSubtree(container, childrenMap, 0);
                applyMeasuredLayout(box, ORIGIN_X, curY, dirty);
                curY += box.h() + SECTION_GAP_Y;
            }

            if (!rootLeaves.isEmpty()) {
                double leafX = ORIGIN_X;
                double rowMaxH = 0.0;
                for (WorkspaceNode leaf : rootLeaves) {
                    MeasuredBox box = measureSubtree(leaf, childrenMap, 0);
                    if (leafX > ORIGIN_X && leafX + box.w() > ORIGIN_X + MAX_ROW_W_ROOT) {
                        leafX = ORIGIN_X;
                        curY += rowMaxH + GAP_Y;
                        rowMaxH = 0.0;
                    }
                    applyMeasuredLayout(box, leafX, curY, dirty);
                    leafX += box.w() + GAP_X;
                    rowMaxH = Math.max(rowMaxH, box.h());
                }
                curY += rowMaxH + SECTION_GAP_Y;
            }
        }

        if (!dirty.isEmpty()) {
            nodeRepository.saveAll(dirty);
        }
    }

    /**
     * 检测历史数据是否存在明显的父子边界穿模（子节点超出父容器边框 36px 以上），
     * 若存在则一次性按递归树纵向泳道修复；用户后续自由拖动会自动包络扩张父容器，不会再次触发。
     */
    private List<WorkspaceNode> repairOverflowingLayoutIfNeeded(Long projectId, List<WorkspaceNode> existing) {
        if (existing == null || existing.isEmpty()) return existing;
        Map<Long, WorkspaceNode> byId = existing.stream().collect(Collectors.toMap(WorkspaceNode::getId, n -> n, (a, b) -> a));
        boolean broken = false;
        for (WorkspaceNode child : existing) {
            if (child.getCanvasX() == null || child.getCanvasY() == null || child.getCanvasW() == null || child.getCanvasH() == null) {
                broken = true;
                break;
            }
            if (child.getParentId() == null) continue;
            WorkspaceNode parent = byId.get(child.getParentId());
            if (parent == null || !isContainer(parent.getNodeType())) continue;
            double px = parent.getCanvasX() != null ? parent.getCanvasX() : ORIGIN_X;
            double py = parent.getCanvasY() != null ? parent.getCanvasY() : ORIGIN_Y;
            double pw = parent.getCanvasW() != null ? parent.getCanvasW() : MIN_CONTAINER_W;
            double ph = parent.getCanvasH() != null ? parent.getCanvasH() : MIN_EMPTY_CONTAINER_H;
            double cx = child.getCanvasX();
            double cy = child.getCanvasY();
            double cw = child.getCanvasW();
            double ch = child.getCanvasH();
            if (cx < px - 36.0 || cy < py - 36.0 || (cx + cw) > (px + pw + 36.0) || (cy + ch) > (py + ph + 36.0)) {
                broken = true;
                break;
            }
        }
        if (!broken) return existing;

        return sqliteBusyRetry.execute("repair-canvas-layout-" + projectId, () ->
                transactionTemplate.execute(status -> {
                    List<WorkspaceNode> fresh = nodeRepository.findByProjectIdOrderBySortOrderAscIdAsc(projectId);
                    recomputeAndSaveTreeLayout(fresh);
                    return nodeRepository.findByProjectIdOrderBySortOrderAscIdAsc(projectId);
                })
        );
    }

    private double[] computeNextChildPosition(Long projectId, Long parentId, List<WorkspaceNode> siblings, double childW) {
        WorkspaceNode parent = nodeRepository.findById(parentId).orElse(null);
        if (parent == null) {
            return new double[]{ORIGIN_X, ORIGIN_Y};
        }
        double px = parent.getCanvasX() != null ? parent.getCanvasX() : ORIGIN_X;
        double py = parent.getCanvasY() != null ? parent.getCanvasY() : ORIGIN_Y;
        double pw = parent.getCanvasW() != null ? parent.getCanvasW() : MIN_CONTAINER_W;
        double descH = estimateDescHeight(parent.getDescription(), pw);
        double contentLeft = px + PAD_X;
        double contentTop = py + HEADER_H + descH + PAD_TOP;

        if (siblings == null || siblings.isEmpty()) {
            return new double[]{Math.round(contentLeft), Math.round(contentTop)};
        }
        WorkspaceNode last = siblings.get(siblings.size() - 1);
        double lx = last.getCanvasX() != null ? last.getCanvasX() : contentLeft;
        double ly = last.getCanvasY() != null ? last.getCanvasY() : contentTop;
        double lw = last.getCanvasW() != null ? last.getCanvasW() : (isContainer(last.getNodeType()) ? MIN_CONTAINER_W : LEAF_W);

        int depth = computeDepth(projectId, parentId);
        double maxRowW = maxRowWidthForDepth(depth, parent.getNodeType() == WorkspaceNode.NodeType.SEQUENCE);
        double tryX = lx + lw + GAP_X;
        if (tryX + childW <= contentLeft + maxRowW) {
            return new double[]{Math.round(tryX), Math.round(ly)};
        }

        double maxBottom = contentTop;
        for (WorkspaceNode s : siblings) {
            double sy = s.getCanvasY() != null ? s.getCanvasY() : contentTop;
            double sh = s.getCanvasH() != null ? s.getCanvasH() : (isContainer(s.getNodeType()) ? MIN_EMPTY_CONTAINER_H : LEAF_H);
            maxBottom = Math.max(maxBottom, sy + sh);
        }
        return new double[]{Math.round(contentLeft), Math.round(maxBottom + GAP_Y)};
    }

    private double[] computeNextRootPosition(Long projectId, WorkspaceNode.NodeType type) {
        Long folderId = resolveFolderId(projectId);
        boolean isEdit = type == WorkspaceNode.NodeType.EDIT;
        List<WorkspaceNode> allRoots = listScopeSiblings(projectId, isEdit ? null : folderId, null, isEdit);
        if (allRoots.isEmpty()) {
            return new double[]{ORIGIN_X, ORIGIN_Y};
        }
        if (!isContainer(type)) {
            // 若最底部是一排散落顶层叶节点，尽量排在同行右侧
            WorkspaceNode last = allRoots.get(allRoots.size() - 1);
            if (!isContainer(last.getNodeType())) {
                double lx = last.getCanvasX() != null ? last.getCanvasX() : ORIGIN_X;
                double ly = last.getCanvasY() != null ? last.getCanvasY() : ORIGIN_Y;
                double lw = last.getCanvasW() != null ? last.getCanvasW() : LEAF_W;
                if (lx + lw + GAP_X + LEAF_W <= ORIGIN_X + MAX_ROW_W_ROOT) {
                    return new double[]{Math.round(lx + lw + GAP_X), Math.round(ly)};
                }
            }
        }
        double maxBottom = allRoots.stream()
                .mapToDouble(n -> (n.getCanvasY() != null ? n.getCanvasY() : ORIGIN_Y)
                        + (n.getCanvasH() != null ? n.getCanvasH() : MIN_EMPTY_CONTAINER_H))
                .max().orElse(ORIGIN_Y);
        return new double[]{ORIGIN_X, Math.round(maxBottom + SECTION_GAP_Y)};
    }

    private void expandAncestorEnvelopesInTx(Long projectId, Long startParentId) {
        if (startParentId == null) return;
        Long folderId = resolveFolderId(projectId);
        List<WorkspaceNode> all = listScopeNodes(projectId, folderId, false);
        Map<Long, WorkspaceNode> byId = all.stream().collect(Collectors.toMap(WorkspaceNode::getId, n -> n, (a, b) -> a));
        List<WorkspaceNode> dirty = new ArrayList<>();
        Set<Long> visited = new HashSet<>();
        Long curId = startParentId;

        while (curId != null && !visited.contains(curId)) {
            visited.add(curId);
            WorkspaceNode container = byId.get(curId);
            if (container == null || !isContainer(container.getNodeType())) break;
            final Long cid = curId;
            List<WorkspaceNode> kids = all.stream().filter(n -> cid.equals(n.getParentId())).toList();
            if (!kids.isEmpty()) {
                double curX = container.getCanvasX() != null ? container.getCanvasX() : ORIGIN_X;
                double curY = container.getCanvasY() != null ? container.getCanvasY() : ORIGIN_Y;
                double curW = container.getCanvasW() != null ? container.getCanvasW() : MIN_CONTAINER_W;
                double curH = container.getCanvasH() != null ? container.getCanvasH() : MIN_EMPTY_CONTAINER_H;

                double minChildX = Double.POSITIVE_INFINITY;
                double minChildY = Double.POSITIVE_INFINITY;
                double maxChildRight = Double.NEGATIVE_INFINITY;
                double maxChildBottom = Double.NEGATIVE_INFINITY;
                for (WorkspaceNode k : kids) {
                    double kx = k.getCanvasX() != null ? k.getCanvasX() : ORIGIN_X;
                    double ky = k.getCanvasY() != null ? k.getCanvasY() : ORIGIN_Y;
                    double kw = k.getCanvasW() != null ? k.getCanvasW() : (isContainer(k.getNodeType()) ? MIN_CONTAINER_W : LEAF_W);
                    double kh = k.getCanvasH() != null ? k.getCanvasH() : (isContainer(k.getNodeType()) ? MIN_EMPTY_CONTAINER_H : LEAF_H);
                    minChildX = Math.min(minChildX, kx);
                    minChildY = Math.min(minChildY, ky);
                    maxChildRight = Math.max(maxChildRight, kx + kw);
                    maxChildBottom = Math.max(maxChildBottom, ky + kh);
                }

                double reqLeft = Math.min(curX, minChildX - PAD_X);
                double reqRight = Math.max(curX + curW, maxChildRight + PAD_X);
                double nextW = Math.max(MIN_CONTAINER_W, reqRight - reqLeft);
                double descH = estimateDescHeight(container.getDescription(), nextW);
                double reqTop = Math.min(curY, minChildY - (HEADER_H + descH + PAD_TOP));
                double reqBottom = Math.max(curY + curH, maxChildBottom + PAD_BOTTOM);
                double nextH = Math.max(MIN_EMPTY_CONTAINER_H, reqBottom - reqTop);

                double rx = Math.round(reqLeft);
                double ry = Math.round(reqTop);
                double rw = Math.round(nextW);
                double rh = Math.round(nextH);
                if (Math.abs(rx - curX) >= 1 || Math.abs(ry - curY) >= 1 || Math.abs(rw - curW) >= 1 || Math.abs(rh - curH) >= 1) {
                    container.setCanvasX(rx);
                    container.setCanvasY(ry);
                    container.setCanvasW(rw);
                    container.setCanvasH(rh);
                    container.setUpdatedAt(LocalDateTime.now());
                    dirty.add(container);
                }
            }
            curId = container.getParentId();
        }
        if (!dirty.isEmpty()) {
            nodeRepository.saveAll(dirty);
        }
    }

    private void shiftDescendantsInTx(Long projectId, Long rootId, double dx, double dy) {
        Long folderId = resolveFolderId(projectId);
        List<WorkspaceNode> all = listScopeNodes(projectId, folderId, false);
        Map<Long, List<WorkspaceNode>> byParent = new HashMap<>();
        for (WorkspaceNode n : all) {
            if (n.getParentId() != null) {
                byParent.computeIfAbsent(n.getParentId(), k -> new ArrayList<>()).add(n);
            }
        }
        List<WorkspaceNode> dirty = new ArrayList<>();
        Deque<Long> queue = new ArrayDeque<>();
        Set<Long> visited = new HashSet<>();
        queue.add(rootId);
        visited.add(rootId);
        while (!queue.isEmpty()) {
            Long pid = queue.poll();
            for (WorkspaceNode child : byParent.getOrDefault(pid, List.of())) {
                if (!visited.add(child.getId())) continue;
                child.setCanvasX((double) Math.round((child.getCanvasX() != null ? child.getCanvasX() : ORIGIN_X) + dx));
                child.setCanvasY((double) Math.round((child.getCanvasY() != null ? child.getCanvasY() : ORIGIN_Y) + dy));
                child.setUpdatedAt(LocalDateTime.now());
                dirty.add(child);
                if (isContainer(child.getNodeType())) {
                    queue.add(child.getId());
                }
            }
        }
        if (!dirty.isEmpty()) {
            nodeRepository.saveAll(dirty);
        }
    }
}
