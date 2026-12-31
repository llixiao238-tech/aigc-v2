package com.aigc.platform.workshop;

import com.aigc.platform.account.AccountService;
import com.aigc.platform.account.PlatformModelCatalog;
import com.aigc.platform.account.UserAccount;
import com.aigc.platform.shared.common.BusinessException;
import com.aigc.platform.shared.common.FileController;
import com.aigc.platform.shared.common.SqliteBusyRetry;
import com.aigc.platform.shared.storage.AssetStorage;
import com.aigc.platform.shared.token.TokenPricing;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.concurrent.locks.ReentrantLock;

/**
 * 声明式 Flow 画布 CLI / 外部 Agent 服务端内核：
 * - GET  .../workspace/workflow/digest
 * - GET  .../workspace/workflow/inspect?ids=...
 * - POST .../workspace/workflow/ops
 * - POST .../workspace/workflow/run-nodes
 * - POST .../workspace/workflow/build-timeline
 *
 * 严格遵守反回归红线：
 * 1. 所有图写入走 WorkspaceWorkflowService.lockForProject + CAS 乐观锁；
 * 2. 运行态仅在读侧合并 collectLatestNodeRuns(projectId)，绝不绕过 CAS 覆写 graph_json；
 * 3. video.process 仅开放 edit / enhance，严禁建假死子工具；
 * 4. 全部节点/分组/连线字段与前端 FlowCanvasNode / FlowCanvasGroup / WorkflowEdge / worldGeometry 100% 对齐。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class WorkspaceWorkflowCliService {

    private static final DateTimeFormatter ISO_FMT = DateTimeFormatter.ISO_LOCAL_DATE_TIME;
    private static final double MEDIA_DEFAULT_AREA = 160_000.0;
    private static final int GROUP_PAD = 44;
    private static final int CARD_GAP_X = 48;
    private static final int CARD_GAP_Y = 56;
    private static final int GROUP_GAP_X = 120;

    private static final Set<String> VALID_SURFACES = Set.of(
            "elevated", "slate", "cool", "indigo", "violet", "rose",
            "crimson", "warm", "amber", "teal", "done", "outline"
    );

    private static final Set<String> CANONICAL_SLOTS = Set.of(
            "startFrame", "endFrame", "refImage", "baseImage",
            "refStyle", "srcVideo", "refVideo", "refAudio"
    );

    private static final Set<String> SINGLE_SLOTS = Set.of(
            "startFrame", "endFrame", "baseImage", "refStyle", "srcVideo"
    );

    private static final Set<String> VALID_IMAGE_PROCESS_SUBTOOLS = Set.of(
            "edit", "outpaint", "upscale", "crop", "color_grade", "relight"
    );

    private static final Set<String> VALID_VIDEO_PROCESS_SUBTOOLS = Set.of("edit", "enhance");

    private static final Map<String, String> SLOT_ZH_LABEL = Map.of(
            "startFrame", "首帧",
            "endFrame", "尾帧",
            "refImage", "参考图",
            "refVideo", "参考视频",
            "refAudio", "参考音频",
            "baseImage", "底图",
            "refStyle", "调色参考",
            "srcVideo", "源视频"
    );

    private final WorkspaceWorkflowGraphRepository graphRepository;
    private final WorkspaceWorkflowVersionRepository versionRepository;
    private final WorkspaceWorkflowService workspaceWorkflowService;
    private final WorkspaceNodeService workspaceNodeService;
    private final WorkflowSseHub workflowSseHub;
    private final ProjectRepository projectRepository;
    private final AccountService accountService;
    private final PlatformModelCatalog platformModelCatalog;
    private final TokenPricing tokenPricing;
    private final AssetStorage assetStorage;
    private final FileController fileController;
    private final ObjectMapper objectMapper;
    private final SqliteBusyRetry sqliteBusyRetry;
    private final TransactionTemplate transactionTemplate;

    /* ============================ 1. DIGEST ============================ */

    public Map<String, Object> getDigest(Long projectId, Long userId) {
        Project project = projectRepository.findById(projectId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "项目不存在: " + projectId));
        LoadedGraph loaded = loadGraphWithReadSideRuns(projectId);
        List<WorkspaceNode> workspaceNodes = workspaceNodeService.listOrBootstrap(projectId);
        UserAccount account = userId != null ? accountService.getById(userId) : null;

        GraphIndex idx = buildGraphIndex(loaded.root, workspaceNodes);

        Map<String, Object> projectInfo = new LinkedHashMap<>();
        projectInfo.put("id", project.getId());
        projectInfo.put("name", project.getName());
        projectInfo.put("aspectRatio", project.getAspectRatio() != null ? project.getAspectRatio().name() : null);
        projectInfo.put("version", loaded.version);
        projectInfo.put("updatedAt", loaded.updatedAt);
        projectInfo.put("activeNodeCount", idx.nodes.size());

        List<Map<String, Object>> groupDigests = new ArrayList<>();
        Map<String, Boolean> collapsedGroups = asBoolMap(loaded.root.get("collapsedGroups"));
        for (int i = 0; i < idx.groups.size(); i++) {
            Map<String, Object> g = idx.groups.get(i);
            String gid = str(g.get("id"));
            String gShort = idx.groupIdToShort.get(gid);
            List<String> memberIds = getGroupMembers(g);
            List<String> memberShortIds = new ArrayList<>();
            for (String mid : memberIds) {
                String ms = idx.nodeIdToShort.get(mid);
                if (ms != null) memberShortIds.add(ms);
            }
            Map<String, Object> gd = new LinkedHashMap<>();
            gd.put("shortId", gShort);
            gd.put("id", gid);
            gd.put("key", getExternalKey(g));
            gd.put("label", str(g.get("label")));
            gd.put("surface", g.get("surface"));
            gd.put("memberIds", memberIds);
            gd.put("memberShortIds", memberShortIds);
            gd.put("collapsed", Boolean.TRUE.equals(collapsedGroups.get(gid)));
            groupDigests.add(gd);
        }

        List<Map<String, Object>> nodeDigests = new ArrayList<>();
        for (Map<String, Object> n : idx.nodes) {
            nodeDigests.add(buildDigestNode(n, idx));
        }

        List<Map<String, Object>> vaultSummary = new ArrayList<>();
        for (int i = 0; i < idx.vaultItems.size(); i++) {
            WorkspaceNode wn = idx.vaultItems.get(i);
            String matId = "m" + (i + 1);
            Map<String, Object> v = new LinkedHashMap<>();
            v.put("materialId", matId);
            v.put("nodeId", wn.getId());
            v.put("title", wn.getTitle());
            v.put("nodeType", wn.getNodeType() != null ? wn.getNodeType().name() : null);
            v.put("mediaKind", wn.getMediaKind() != null ? wn.getMediaKind().name() : null);
            v.put("fileRef", extractPrimaryTakeFileRef(wn));
            vaultSummary.add(v);
        }

        List<Map<String, Object>> edits = new ArrayList<>();
        for (WorkspaceNode editNode : idx.editNodes) {
            edits.add(summarizeEditNode(editNode));
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("project", projectInfo);
        out.put("groups", groupDigests);
        out.put("nodes", nodeDigests);
        out.put("vaultSummary", vaultSummary);
        out.put("edits", edits);
        out.put("credits", account != null && account.getTokenBalance() != null ? account.getTokenBalance() : 0L);
        return out;
    }

    /* ============================ 2. INSPECT ============================ */

    public Map<String, Object> inspect(Long projectId, Long userId, List<String> rawIds) {
        LoadedGraph loaded = loadGraphWithReadSideRuns(projectId);
        List<WorkspaceNode> workspaceNodes = workspaceNodeService.listOrBootstrap(projectId);
        GraphIndex idx = buildGraphIndex(loaded.root, workspaceNodes);

        List<String> requested = flattenTokens(rawIds);
        List<Map<String, Object>> items = new ArrayList<>();
        List<String> notFound = new ArrayList<>();
        Set<String> seen = new LinkedHashSet<>();

        for (String token : requested) {
            ResolvedTarget resolved = idx.resolve(token);
            if (resolved == null) {
                notFound.add(token);
                continue;
            }
            String dedupKey = resolved.kind + ":" + resolved.canonicalId;
            if (!seen.add(dedupKey)) continue;

            if ("NODE".equals(resolved.kind)) {
                items.add(buildInspectNode(resolved.node, idx));
            } else if ("GROUP".equals(resolved.kind)) {
                items.add(buildInspectGroup(resolved.group, idx, asBoolMap(loaded.root.get("collapsedGroups"))));
            } else if ("VAULT".equals(resolved.kind)) {
                items.add(buildInspectVault(resolved.vaultNode, resolved.shortId));
            }
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("projectId", projectId);
        out.put("version", loaded.version);
        out.put("items", items);
        out.put("notFound", notFound);
        return out;
    }

    /* ============================ 3. OPS ============================ */

    @SuppressWarnings("unchecked")
    public Map<String, Object> applyOps(Long projectId, Long userId, WorkspaceWorkflowCliDtos.WorkflowOpsRequest req) {
        if (req == null || req.getOps() == null || req.getOps().isEmpty()) {
            throw new BusinessException("INVALID", "ops 不能为空");
        }
        List<Map<String, Object>> ops = req.getOps();

        // 判断是否为纯 focus_hint 批次（不写 DB、不递增 version、不落快照）
        boolean allFocusHint = ops.stream().allMatch(o -> "focus_hint".equalsIgnoreCase(str(o != null ? o.get("op") : null)));
        if (allFocusHint) {
            LoadedGraph loaded = loadGraphWithReadSideRuns(projectId);
            GraphIndex idx = buildGraphIndex(loaded.root, List.of());
            String focusGroupId = null;
            List<String> focusNodeIds = new ArrayList<>();
            String summary = null;
            for (Map<String, Object> op : ops) {
                FocusResolution fr = resolveFocusFromOp(op, idx);
                if (fr.focusGroupId != null) focusGroupId = fr.focusGroupId;
                for (String nid : fr.focusNodeIds) {
                    if (!focusNodeIds.contains(nid)) focusNodeIds.add(nid);
                }
                String s = str(op.get("summary"));
                if (!s.isEmpty()) summary = s;
            }
            Map<String, Object> payload = new LinkedHashMap<>();
            payload.put("source", "external");
            if (focusGroupId != null) payload.put("focusGroupId", focusGroupId);
            if (!focusNodeIds.isEmpty()) payload.put("focusNodeIds", focusNodeIds);
            if (summary != null) payload.put("summary", summary);
            workflowSseHub.publish(projectId, "focus_hint", payload);

            Map<String, Object> resp = new LinkedHashMap<>();
            resp.put("ok", true);
            resp.put("projectId", projectId);
            resp.put("version", loaded.version);
            resp.put("graphChanged", false);
            resp.put("focusGroupId", focusGroupId);
            resp.put("focusNodeIds", focusNodeIds);
            return resp;
        }

        boolean forceWrite = Boolean.TRUE.equals(req.getForce());
        ReentrantLock projectLock = workspaceWorkflowService.lockForProject(projectId);
        projectLock.lock();
        OpsCommitResult commitResult;
        try {
            commitResult = sqliteBusyRetry.execute("wf-ops-" + projectId, () ->
                    transactionTemplate.execute(txStatus -> executeOpsInTx(projectId, userId, req, forceWrite))
            );
        } finally {
            projectLock.unlock();
        }

        // 事务提交且释放锁后再广播 SSE graph_updated
        Map<String, Object> ssePayload = new LinkedHashMap<>();
        ssePayload.put("version", commitResult.newVersion);
        ssePayload.put("source", "external");
        ssePayload.put("summary", commitResult.summary);
        ssePayload.put("focus", !Boolean.FALSE.equals(req.getFocus()));
        if (commitResult.focusGroupId != null) {
            ssePayload.put("focusGroupId", commitResult.focusGroupId);
        }
        if (!commitResult.focusNodeIds.isEmpty()) {
            ssePayload.put("focusNodeIds", commitResult.focusNodeIds);
        }
        workflowSseHub.publish(projectId, "graph_updated", ssePayload);

        Map<String, Object> resp = new LinkedHashMap<>();
        resp.put("ok", true);
        resp.put("projectId", projectId);
        resp.put("version", commitResult.newVersion);
        resp.put("updatedAt", commitResult.updatedAt);
        resp.put("summary", commitResult.summary);
        resp.put("snapshotId", commitResult.snapshotId);
        resp.put("keyMap", commitResult.keyMap);
        resp.put("focusGroupId", commitResult.focusGroupId);
        resp.put("focusNodeIds", commitResult.focusNodeIds);
        return resp;
    }

    private record OpsCommitResult(
            long newVersion,
            String updatedAt,
            String summary,
            Long snapshotId,
            Map<String, Map<String, Object>> keyMap,
            String focusGroupId,
            List<String> focusNodeIds
    ) {}

    @SuppressWarnings("unchecked")
    private OpsCommitResult executeOpsInTx(Long projectId, Long userId, WorkspaceWorkflowCliDtos.WorkflowOpsRequest req, boolean forceWrite) {
        Optional<WorkspaceWorkflowGraph> existingOpt = graphRepository.findByProjectId(projectId);
        long curVer = existingOpt.map(g -> g.getVersion() != null ? g.getVersion() : 1L).orElse(0L);
        if (!forceWrite && req.getExpectedVersion() != null && !req.getExpectedVersion().equals(curVer)) {
            throw new BusinessException(
                    "CONFLICT",
                    "画布已在其他窗口更新（当前版本 v" + curVer + "，提交基准 v" + req.getExpectedVersion() + "），请先重新拉取 digest",
                    Map.of("currentVersion", curVer, "expectedVersion", req.getExpectedVersion())
            );
        }

        String originalJson = existingOpt.map(WorkspaceWorkflowGraph::getGraphJson).orElse(null);
        Map<String, Object> root = parseOrInitGraphRoot(originalJson);
        List<Map<String, Object>> nodes = ensureMutableListOfMaps(root, "nodes");
        List<Map<String, Object>> edges = ensureMutableListOfMaps(root, "edges");
        List<Map<String, Object>> groups = ensureMutableListOfMaps(root, "groups");
        Map<String, Object> collapsedGroups = ensureMutableMap(root, "collapsedGroups");

        // 本批次追踪：新建分组布局模式、新建节点集合、触达焦点
        Map<String, String> groupLayoutPref = new LinkedHashMap<>();
        Set<String> newlyCreatedGroupIds = new LinkedHashSet<>();
        Set<String> newlyCreatedNodeIds = new LinkedHashSet<>();
        Set<String> explicitPositionedNodeIds = new LinkedHashSet<>();
        Set<String> touchedGroupIds = new LinkedHashSet<>();
        Set<String> touchedNodeIds = new LinkedHashSet<>();
        Set<String> autoLayoutGroupIds = new LinkedHashSet<>();
        boolean autoLayoutAll = false;
        String explicitFocusGroupId = null;
        List<String> explicitFocusNodeIds = new ArrayList<>();

        int addedCount = 0;
        int updatedCount = 0;
        int deletedCount = 0;
        int edgesChangedCount = 0;
        String lastCreatedGroupLabel = null;

        // 预先构建节点/分组初始快照索引（让本批中 #1/g1 等短号在批内变更前解析一致，新建项按 key/id 实时可见）
        Map<String, String> initialShortToNodeId = new LinkedHashMap<>();
        for (int i = 0; i < nodes.size(); i++) {
            String nid = str(nodes.get(i).get("id"));
            if (!nid.isEmpty()) initialShortToNodeId.put("#" + (i + 1), nid);
        }
        Map<String, String> initialShortToGroupId = new LinkedHashMap<>();
        for (int i = 0; i < groups.size(); i++) {
            String gid = str(groups.get(i).get("id"));
            if (!gid.isEmpty()) initialShortToGroupId.put("g" + (i + 1), gid);
        }

        for (Map<String, Object> op : req.getOps()) {
            if (op == null) continue;
            String opType = str(op.get("op")).toLowerCase(Locale.ROOT);
            switch (opType) {
                case "upsert_group" -> {
                    String key = str(op.get("key"));
                    String idRef = firstNonEmpty(str(op.get("id")), str(op.get("target")));
                    String label = str(op.get("label"));
                    String surface = str(op.get("surface"));
                    if (!surface.isEmpty() && !VALID_SURFACES.contains(surface)) {
                        throw new BusinessException("INVALID", "不支持的分组色阶 surface: " + surface + "，合法值: " + VALID_SURFACES);
                    }
                    String layout = str(op.get("layout")).toLowerCase(Locale.ROOT);
                    if (layout.isEmpty()) layout = "grid";

                    Map<String, Object> existing = findGroup(groups, key, idRef, label, initialShortToGroupId);
                    if (existing != null) {
                        String gid = str(existing.get("id"));
                        if (!label.isEmpty()) existing.put("label", label);
                        if (!surface.isEmpty()) existing.put("surface", surface);
                        if (!key.isEmpty()) setExternalKey(existing, key);
                        if (op.containsKey("collapsed") && op.get("collapsed") instanceof Boolean b) {
                            collapsedGroups.put(gid, b);
                        }
                        groupLayoutPref.put(gid, layout);
                        touchedGroupIds.add(gid);
                    } else {
                        String gid = !idRef.isEmpty() && !idRef.startsWith("g") ? idRef : ("grp_" + UUID.randomUUID().toString().replace("-", "").substring(0, 10));
                        Map<String, Object> grp = new LinkedHashMap<>();
                        grp.put("id", gid);
                        grp.put("label", label.isEmpty() ? (key.isEmpty() ? "未命名展板" : key) : label);
                        grp.put("nodeIds", new ArrayList<String>());
                        grp.put("memberIds", new ArrayList<String>());
                        if (!surface.isEmpty()) grp.put("surface", surface);
                        if (!key.isEmpty()) setExternalKey(grp, key);
                        groups.add(grp);
                        if (op.containsKey("collapsed") && op.get("collapsed") instanceof Boolean b) {
                            collapsedGroups.put(gid, b);
                        }
                        groupLayoutPref.put(gid, layout);
                        newlyCreatedGroupIds.add(gid);
                        touchedGroupIds.add(gid);
                        lastCreatedGroupLabel = str(grp.get("label"));
                    }
                }
                case "upsert_node" -> {
                    String key = str(op.get("key"));
                    String idRef = firstNonEmpty(str(op.get("id")), str(op.get("target")));
                    Map<String, Object> existing = findNode(nodes, key, idRef, initialShortToNodeId);
                    boolean isNew = (existing == null);
                    String toolId = str(op.get("toolId"));
                    if (isNew && toolId.isEmpty()) {
                        toolId = (op.containsKey("content") || op.containsKey("tableData") || op.containsKey("docKind"))
                                ? "text.note" : "image.generate";
                    }

                    // keepOldCompare：改写前克隆旧版保留对照
                    if (!isNew && Boolean.TRUE.equals(op.get("keepOldCompare"))) {
                        Map<String, Object> clone = deepCopyMap(existing);
                        String cloneId = str(existing.get("id")) + "_old_" + UUID.randomUUID().toString().substring(0, 6);
                        clone.put("id", cloneId);
                        clone.put("isCompareOld", true);
                        removeExternalKey(clone);
                        double oldX = toDouble(existing.get("x"), 120);
                        double oldY = toDouble(existing.get("y"), 120);
                        int estW = estimateCardSize(existing)[0];
                        clone.put("x", Math.round(oldX - estW - 40));
                        clone.put("y", Math.round(oldY));
                        nodes.add(clone);
                        String oldGroupId = findGroupIdOfNode(groups, str(existing.get("id")));
                        if (oldGroupId != null) {
                            addMemberToGroup(findGroupById(groups, oldGroupId), cloneId);
                        }
                    }

                    Map<String, Object> node;
                    if (isNew) {
                        node = buildNewNode(toolId, op);
                        if (!key.isEmpty()) setExternalKey(node, key);
                        nodes.add(node);
                        String nid = str(node.get("id"));
                        newlyCreatedNodeIds.add(nid);
                        if (op.get("x") instanceof Number && op.get("y") instanceof Number) {
                            node.put("x", Math.round(((Number) op.get("x")).doubleValue()));
                            node.put("y", Math.round(((Number) op.get("y")).doubleValue()));
                            explicitPositionedNodeIds.add(nid);
                        }
                        addedCount++;
                        touchedNodeIds.add(nid);
                    } else {
                        node = existing;
                        updateExistingNode(node, op);
                        if (!key.isEmpty()) setExternalKey(node, key);
                        if (op.get("x") instanceof Number && op.get("y") instanceof Number) {
                            node.put("x", Math.round(((Number) op.get("x")).doubleValue()));
                            node.put("y", Math.round(((Number) op.get("y")).doubleValue()));
                            explicitPositionedNodeIds.add(str(node.get("id")));
                        }
                        updatedCount++;
                        touchedNodeIds.add(str(node.get("id")));
                    }

                    String groupRef = firstNonEmpty(str(op.get("groupKey")), str(op.get("groupId")), str(op.get("group")));
                    if (!groupRef.isEmpty()) {
                        Map<String, Object> grp = findGroup(groups, groupRef, groupRef, groupRef, initialShortToGroupId);
                        if (grp == null) {
                            throw new BusinessException("NOT_FOUND", "目标分组不存在: " + groupRef);
                        }
                        moveNodeToGroup(groups, str(node.get("id")), grp);
                        touchedGroupIds.add(str(grp.get("id")));
                    }
                }
                case "delete_nodes" -> {
                    List<String> targets = extractStringList(op.get("targets"));
                    if (targets.isEmpty() && op.get("target") != null) {
                        targets = List.of(str(op.get("target")));
                    }
                    boolean deleteMembers = Boolean.TRUE.equals(op.get("deleteMembers"));
                    for (String t : targets) {
                        Map<String, Object> node = findNode(nodes, t, t, initialShortToNodeId);
                        if (node != null) {
                            deleteNodeCascade(str(node.get("id")), nodes, edges, groups);
                            deletedCount++;
                            continue;
                        }
                        Map<String, Object> grp = findGroup(groups, t, t, t, initialShortToGroupId);
                        if (grp != null) {
                            String gid = str(grp.get("id"));
                            List<String> members = new ArrayList<>(getGroupMembers(grp));
                            groups.remove(grp);
                            collapsedGroups.remove(gid);
                            deletedCount++;
                            if (deleteMembers) {
                                for (String mid : members) {
                                    deleteNodeCascade(mid, nodes, edges, groups);
                                }
                            }
                        }
                    }
                }
                case "set_edges" -> {
                    String targetRef = str(op.get("target"));
                    Map<String, Object> targetNode = findNode(nodes, targetRef, targetRef, initialShortToNodeId);
                    if (targetNode == null) {
                        throw new BusinessException("NOT_FOUND", "连线目标节点不存在: " + targetRef);
                    }
                    String mode = str(op.get("mode")).toLowerCase(Locale.ROOT);
                    if (mode.isEmpty()) mode = "replace";
                    List<Map<String, Object>> inputs = asListOfMaps(op.get("inputs"));
                    applySetEdges(targetNode, mode, inputs, nodes, edges, initialShortToNodeId);
                    edgesChangedCount++;
                    touchedNodeIds.add(str(targetNode.get("id")));
                }
                case "attach_asset" -> {
                    String fileRef = str(op.get("fileRef"));
                    if (fileRef.isEmpty()) {
                        throw new BusinessException("INVALID", "attach_asset 缺少 fileRef");
                    }
                    if (!fileController.canAccess(fileRef, userId)) {
                        throw new BusinessException("FORBIDDEN", "无权挂载该素材文件: " + fileRef);
                    }
                    if (!assetStorage.exists(fileRef)) {
                        throw new BusinessException("NOT_FOUND", "素材文件不存在: " + fileRef);
                    }
                    String key = str(op.get("key"));
                    String idRef = firstNonEmpty(str(op.get("id")), str(op.get("target")));
                    Map<String, Object> existing = findNode(nodes, key, idRef, initialShortToNodeId);
                    String kind = inferAssetKind(str(op.get("mediaKind")), fileRef);
                    String title = str(op.get("title"));
                    Long vaultNodeId = toNullableLong(op.get("vaultNodeId"));

                    Map<String, Object> node;
                    if (existing != null) {
                        node = existing;
                        if (!title.isEmpty()) node.put("title", title);
                        node.put("kind", kind);
                        node.put("outputFileRef", fileRef);
                        node.put("outputUrl", "/api/files/" + fileRef);
                        node.put("status", "done");
                        node.put("outputUpdatedAt", System.currentTimeMillis());
                        if (vaultNodeId != null) {
                            node.put("materialNodeId", vaultNodeId);
                            node.put("vaultNodeId", vaultNodeId);
                            node.put("savedInLib", true);
                        }
                        if (!key.isEmpty()) setExternalKey(node, key);
                        updatedCount++;
                    } else {
                        String nid = !idRef.isEmpty() && !idRef.startsWith("#") ? idRef : ("src_" + UUID.randomUUID().toString().replace("-", "").substring(0, 10));
                        String color = modalityColor(kind);
                        node = new LinkedHashMap<>();
                        node.put("id", nid);
                        node.put("type", "source");
                        node.put("materialNodeId", vaultNodeId);
                        node.put("vaultNodeId", vaultNodeId);
                        node.put("title", title.isEmpty() ? defaultTitleFromFileRef(fileRef) : title);
                        node.put("kind", kind);
                        node.put("color", color);
                        node.put("inColor", color);
                        node.put("x", 120);
                        node.put("y", 120);
                        node.put("w", "AUDIO".equals(kind) ? 412 : computeMediaWidth("16:9"));
                        node.put("status", "done");
                        node.put("savedInLib", vaultNodeId != null);
                        node.put("outputFileRef", fileRef);
                        node.put("outputUrl", "/api/files/" + fileRef);
                        node.put("outputUpdatedAt", System.currentTimeMillis());
                        if (!key.isEmpty()) setExternalKey(node, key);
                        nodes.add(node);
                        newlyCreatedNodeIds.add(nid);
                        addedCount++;
                    }
                    String nid = str(node.get("id"));
                    touchedNodeIds.add(nid);

                    String groupRef = firstNonEmpty(str(op.get("groupKey")), str(op.get("groupId")), str(op.get("group")));
                    if (!groupRef.isEmpty()) {
                        Map<String, Object> grp = findGroup(groups, groupRef, groupRef, groupRef, initialShortToGroupId);
                        if (grp == null) {
                            throw new BusinessException("NOT_FOUND", "目标分组不存在: " + groupRef);
                        }
                        moveNodeToGroup(groups, nid, grp);
                        touchedGroupIds.add(str(grp.get("id")));
                    }

                    List<Map<String, Object>> connects = asListOfMaps(op.get("connect"));
                    for (Map<String, Object> c : connects) {
                        String tgtRef = str(c.get("target"));
                        String slot = str(c.get("slot"));
                        Map<String, Object> targetNode = findNode(nodes, tgtRef, tgtRef, initialShortToNodeId);
                        if (targetNode == null) {
                            throw new BusinessException("NOT_FOUND", "attach_asset 连线目标不存在: " + tgtRef);
                        }
                        Map<String, Object> edgeSpec = new LinkedHashMap<>();
                        edgeSpec.put("source", nid);
                        edgeSpec.put("slot", slot);
                        applySetEdges(targetNode, "add", List.of(edgeSpec), nodes, edges, initialShortToNodeId);
                        edgesChangedCount++;
                    }
                }
                case "auto_layout" -> {
                    String groupRef = firstNonEmpty(str(op.get("groupKey")), str(op.get("groupId")), str(op.get("target")));
                    if (groupRef.isEmpty()) {
                        autoLayoutAll = true;
                    } else {
                        Map<String, Object> grp = findGroup(groups, groupRef, groupRef, groupRef, initialShortToGroupId);
                        if (grp == null) {
                            throw new BusinessException("NOT_FOUND", "auto_layout 目标分组不存在: " + groupRef);
                        }
                        autoLayoutGroupIds.add(str(grp.get("id")));
                        touchedGroupIds.add(str(grp.get("id")));
                    }
                }
                case "focus_hint" -> {
                    GraphIndex curIdx = buildGraphIndex(root, List.of());
                    FocusResolution fr = resolveFocusFromOp(op, curIdx);
                    if (fr.focusGroupId != null) explicitFocusGroupId = fr.focusGroupId;
                    for (String nid : fr.focusNodeIds) {
                        if (!explicitFocusNodeIds.contains(nid)) explicitFocusNodeIds.add(nid);
                    }
                }
                default -> throw new BusinessException("INVALID", "不支持的画布操作原语: " + opType);
            }
        }

        // 1. 清理空分组（单批结束时确保所有分组非空且 nodeIds/memberIds 双写一致）
        Iterator<Map<String, Object>> git = groups.iterator();
        while (git.hasNext()) {
            Map<String, Object> g = git.next();
            List<String> validMembers = getGroupMembers(g).stream()
                    .filter(mid -> findNodeById(nodes, mid) != null || isAnnotationId(root, mid))
                    .distinct()
                    .toList();
            if (validMembers.isEmpty()) {
                collapsedGroups.remove(str(g.get("id")));
                git.remove();
            } else {
                syncGroupMembers(g, validMembers);
            }
        }

        // 2. 确定性无碰撞自动排版（原地更新的既有节点绝不移动坐标；新建分组/新建节点与显式 auto_layout 走恒定面积排版）
        if (autoLayoutAll) {
            layoutEntireCanvas(nodes, groups, groupLayoutPref);
        } else {
            // 对显式请求 auto_layout 的分组，以该组原最小左上角为锚点重排
            for (String gid : autoLayoutGroupIds) {
                Map<String, Object> grp = findGroupById(groups, gid);
                if (grp != null) {
                    layoutGroupInPlace(grp, nodes, groupLayoutPref.getOrDefault(gid, "grid"));
                }
            }
            // 对本批次新建的分组或向既有分组追加的新建节点、以及无分组的新建节点做确定性摆放
            placeNewlyCreatedElements(nodes, groups, newlyCreatedGroupIds, newlyCreatedNodeIds, explicitPositionedNodeIds, groupLayoutPref);
        }

        // 3. 序列化与强校验
        String newGraphJson;
        try {
            newGraphJson = objectMapper.writeValueAsString(root);
        } catch (Exception e) {
            throw new BusinessException("INTERNAL", "画布图序列化失败: " + e.getMessage());
        }
        if (newGraphJson.getBytes(StandardCharsets.UTF_8).length > WorkspaceWorkflowService.MAX_GRAPH_BYTES) {
            throw new BusinessException("PAYLOAD_TOO_LARGE", "画布数据超过 5MB 上限，请清理无用节点或分组");
        }
        workspaceWorkflowService.validateGraphJson(newGraphJson);

        LocalDateTime now = LocalDateTime.now();

        // 4. 防爆仓自动快照（仅在已有旧图且显式传 snapshotLabel 或含结构性变更且未禁用时落 EXTERNAL_AGENT）
        Long snapshotId = null;
        boolean hasExplicitLabel = req.getSnapshotLabel() != null && !req.getSnapshotLabel().isBlank();
        boolean structuralChange = addedCount > 0 || deletedCount > 0 || req.getOps().size() >= 2;
        boolean shouldSnapshot = existingOpt.isPresent()
                && originalJson != null && !originalJson.isBlank()
                && !Boolean.FALSE.equals(req.getCreateSnapshot())
                && (hasExplicitLabel || structuralChange);
        if (shouldSnapshot) {
            String snapLabel = hasExplicitLabel
                    ? req.getSnapshotLabel().trim()
                    : ("外部协作前备份 (v" + curVer + ")");
            WorkspaceWorkflowVersion ver = versionRepository.save(WorkspaceWorkflowVersion.builder()
                    .projectId(projectId)
                    .versionNo(curVer)
                    .label(WorkspaceWorkflowService.truncateSafeLabel(snapLabel, 110))
                    .triggerType("EXTERNAL_AGENT")
                    .graphJson(originalJson)
                    .nodeCount(workspaceWorkflowService.countNodesInGraph(originalJson))
                    .createdAt(now)
                    .build());
            versionRepository.pruneOldVersions(projectId, WorkspaceWorkflowService.MAX_VERSIONS_PER_PROJECT);
            snapshotId = ver.getId();
        }

        // 5. CAS 递增版本写库
        WorkspaceWorkflowGraph savedEntity;
        if (existingOpt.isPresent()) {
            WorkspaceWorkflowGraph entity = existingOpt.get();
            entity.setGraphJson(newGraphJson);
            entity.setVersion(curVer + 1L);
            entity.setUpdatedAt(now);
            savedEntity = graphRepository.save(entity);
        } else {
            savedEntity = graphRepository.save(WorkspaceWorkflowGraph.builder()
                    .projectId(projectId)
                    .graphJson(newGraphJson)
                    .version(1L)
                    .updatedAt(now)
                    .build());
        }

        // 6. 构建返回映射表 key -> { id, shortId } 与摘要/焦点
        GraphIndex finalIdx = buildGraphIndex(root, List.of());
        Map<String, Map<String, Object>> keyMap = new LinkedHashMap<>();
        for (Map<String, Object> g : groups) {
            String k = getExternalKey(g);
            if (k != null && !k.isBlank()) {
                String gid = str(g.get("id"));
                keyMap.put(k, Map.of("id", gid, "shortId", finalIdx.groupIdToShort.getOrDefault(gid, ""), "kind", "group"));
            }
        }
        for (Map<String, Object> n : nodes) {
            String k = getExternalKey(n);
            if (k != null && !k.isBlank()) {
                String nid = str(n.get("id"));
                keyMap.put(k, Map.of("id", nid, "shortId", finalIdx.nodeIdToShort.getOrDefault(nid, ""), "kind", "node"));
            }
        }

        String focusGroupId = explicitFocusGroupId;
        if (focusGroupId == null && !touchedGroupIds.isEmpty()) {
            for (String gid : touchedGroupIds) {
                if (findGroupById(groups, gid) != null) {
                    focusGroupId = gid;
                }
            }
        }
        List<String> focusNodeIds = !explicitFocusNodeIds.isEmpty()
                ? explicitFocusNodeIds
                : touchedNodeIds.stream().filter(nid -> findNodeById(nodes, nid) != null).toList();

        String summary = buildOpsSummary(req.getSnapshotLabel(), lastCreatedGroupLabel, addedCount, updatedCount, deletedCount, edgesChangedCount);
        long newVer = savedEntity.getVersion() != null ? savedEntity.getVersion() : 1L;
        String updatedAt = savedEntity.getUpdatedAt() != null ? savedEntity.getUpdatedAt().format(ISO_FMT) : now.format(ISO_FMT);

        return new OpsCommitResult(newVer, updatedAt, summary, snapshotId, keyMap, focusGroupId, focusNodeIds);
    }

    /* ============================ 4. RUN-NODES ============================ */

    public Map<String, Object> runNodes(Long projectId, Long userId, WorkspaceWorkflowCliDtos.RunNodesRequest req) {
        if (req == null) {
            throw new BusinessException("INVALID", "请求体不能为空");
        }
        boolean dryRun = Boolean.TRUE.equals(req.getDryRun());
        LoadedGraph loaded = loadGraphWithReadSideRuns(projectId);
        GraphIndex idx = buildGraphIndex(loaded.root, List.of());

        List<Map<String, Object>> targetNodes = resolveRunnableTargets(req.getTargets(), req.getGroupId(), idx);
        if (targetNodes.isEmpty()) {
            throw new BusinessException("INVALID", "未匹配到可运行的画布节点，请检查 targets 或 groupId");
        }

        UserAccount account = accountService.getById(userId);
        long balance = account.getTokenBalance() != null ? account.getTokenBalance() : 0L;

        List<PreparedRunPlan> plans = new ArrayList<>();
        List<Map<String, Object>> itemViews = new ArrayList<>();
        List<Map<String, Object>> blockers = new ArrayList<>();
        long totalCredits = 0L;

        for (Map<String, Object> node : targetNodes) {
            PreparedRunPlan plan = prepareNodeRunPlan(projectId, userId, node, idx, dryRun, req);
            plans.add(plan);
            itemViews.add(plan.toDryRunItem());
            if (plan.ready) {
                totalCredits += plan.estimatedCredits;
            } else {
                Map<String, Object> b = new LinkedHashMap<>();
                b.put("nodeId", plan.nodeId);
                b.put("shortId", plan.shortId);
                b.put("key", plan.key);
                b.put("code", plan.blockerCode);
                b.put("reason", plan.blockingReason);
                if (!plan.missingSources.isEmpty()) {
                    b.put("missingSources", plan.missingSources);
                }
                blockers.add(b);
            }
        }

        if (dryRun) {
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("dryRun", true);
            out.put("totalCredits", totalCredits);
            out.put("balance", balance);
            out.put("sufficient", balance >= totalCredits && blockers.isEmpty());
            out.put("blockers", blockers);
            out.put("items", itemViews);
            return out;
        }

        // 执行前阻断校验：上游未就绪 -> 400 UPSTREAM_NOT_READY；其他不可运行 -> 400 INVALID；积分不足 -> 402 INSUFFICIENT_CREDITS
        for (PreparedRunPlan plan : plans) {
            if (!plan.ready) {
                if ("UPSTREAM_NOT_READY".equals(plan.blockerCode)) {
                    throw new BusinessException(
                            "UPSTREAM_NOT_READY",
                            plan.blockingReason,
                            Map.of(
                                    "nodeId", plan.nodeId,
                                    "shortId", plan.shortId,
                                    "missingSources", plan.missingSources
                            )
                    );
                }
                throw new BusinessException("INVALID", plan.blockingReason);
            }
        }
        if (balance < totalCredits) {
            throw new BusinessException(
                    "INSUFFICIENT_CREDITS",
                    "账户积分不足（预计需要 " + totalCredits + " 积分，当前余额 " + balance + " 积分）",
                    Map.of("required", totalCredits, "balance", balance)
            );
        }

        // 逐节点执行局部标注/扩图合成并提交给 WorkspaceWorkflowService.runCanvasToolNode
        List<Map<String, Object>> submitted = new ArrayList<>();
        for (PreparedRunPlan plan : plans) {
            List<String> warnings = new ArrayList<>();
            WorkspaceNodeController.RunCanvasToolRequest toolReq = finalizeRunRequestWithRendering(projectId, plan, warnings);
            Map<String, Object> res = workspaceWorkflowService.runCanvasToolNode(projectId, userId, toolReq);
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("shortId", plan.shortId);
            item.put("nodeId", plan.nodeId);
            item.put("key", plan.key);
            item.put("title", plan.title);
            item.put("jobId", res.get("jobId"));
            item.put("status", res.get("status"));
            item.put("mode", res.get("mode"));
            if (!warnings.isEmpty()) {
                item.put("warnings", warnings);
            }
            submitted.add(item);
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("dryRun", false);
        out.put("totalCredits", totalCredits);
        out.put("balance", balance);
        out.put("submitted", submitted);
        return out;
    }

    /* ============================ 5. BUILD-TIMELINE ============================ */

    public Map<String, Object> buildTimeline(Long projectId, Long userId, WorkspaceWorkflowCliDtos.BuildTimelineRequest req) {
        if (req == null) {
            throw new BusinessException("INVALID", "请求体不能为空");
        }
        Project project = projectRepository.findById(projectId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "项目不存在: " + projectId));
        LoadedGraph loaded = loadGraphWithReadSideRuns(projectId);
        GraphIndex idx = buildGraphIndex(loaded.root, List.of());

        List<Map<String, Object>> primaryNodes = resolveMediaNodesForTimeline(req.getTargets(), req.getGroupId(), idx);
        List<Map<String, Object>> explicitAudioNodes = resolveMediaNodesForTimeline(req.getAudioTargets(), null, idx);

        List<Map<String, Object>> videoClips = new ArrayList<>();
        List<Map<String, Object>> audioClips = new ArrayList<>();
        double videoCursor = 0.0;
        double audioCursor = 0.0;

        for (Map<String, Object> n : primaryNodes) {
            String kind = str(n.get("kind")).toUpperCase(Locale.ROOT);
            if ("AUDIO".equals(kind)) {
                Map<String, Object> clip = buildTimelineClip(n, idx, userId, audioCursor, "AUDIO");
                audioClips.add(clip);
                audioCursor += toDouble(clip.get("durationSec"), 5.0);
            } else if ("VIDEO".equals(kind) || "IMAGE".equals(kind)) {
                Map<String, Object> clip = buildTimelineClip(n, idx, userId, videoCursor, kind);
                videoClips.add(clip);
                videoCursor += toDouble(clip.get("durationSec"), 5.0);
            }
        }
        for (Map<String, Object> n : explicitAudioNodes) {
            Map<String, Object> clip = buildTimelineClip(n, idx, userId, audioCursor, "AUDIO");
            audioClips.add(clip);
            audioCursor += toDouble(clip.get("durationSec"), 5.0);
        }

        if (videoClips.isEmpty()) {
            throw new BusinessException("INVALID", "未找到已出片或已出图的视频/图像节点，无法组装剪辑工程");
        }

        String ratio = str(req.getAspectRatio());
        if (ratio.isEmpty()) {
            ratio = project.getAspectRatio() == Project.AspectRatio.RATIO_9_16 ? "9:16" : "16:9";
        }
        int fps = (req.getFps() != null && req.getFps() >= 12 && req.getFps() <= 60) ? req.getFps() : 24;
        String title = str(req.getTitle());
        if (title.isEmpty()) {
            title = project.getName() + " 剪辑工程";
        }

        Map<String, Object> timeline = new LinkedHashMap<>();
        timeline.put("aspectRatio", ratio);
        timeline.put("fps", fps);
        timeline.put("rippleMode", true);
        timeline.put("tracks", List.of(
                Map.of("id", "track-v1", "type", "VIDEO", "name", "主视频轨", "muted", false, "hidden", false, "volume", 1.0, "clips", videoClips),
                Map.of("id", "track-a1", "type", "AUDIO", "name", "配音轨", "muted", false, "hidden", false, "volume", 1.0, "clips", audioClips),
                Map.of("id", "track-a2", "type", "AUDIO", "name", "背景音乐", "muted", false, "hidden", false, "volume", 0.6, "clips", List.of()),
                Map.of("id", "track-s1", "type", "SUBTITLE", "name", "字幕轨", "muted", false, "hidden", false, "clips", List.of())
        ));

        WorkspaceNodeController.CreateNodeRequest createReq = new WorkspaceNodeController.CreateNodeRequest();
        createReq.setNodeType(WorkspaceNode.NodeType.EDIT);
        createReq.setScopeCategory(WorkspaceNode.ScopeCategory.EDIT);
        createReq.setMediaKind(WorkspaceNode.MediaKind.VIDEO);
        createReq.setTitle(title);
        try {
            createReq.setContentJson(objectMapper.writeValueAsString(timeline));
        } catch (Exception e) {
            throw new BusinessException("INTERNAL", "剪辑工程序列化失败: " + e.getMessage());
        }

        WorkspaceNode created = workspaceNodeService.createNode(projectId, createReq);
        double totalDuration = Math.round(Math.max(videoCursor, audioCursor) * 100.0) / 100.0;

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("editId", created.getId());
        out.put("title", created.getTitle());
        out.put("aspectRatio", ratio);
        out.put("fps", fps);
        out.put("clipCount", videoClips.size());
        out.put("audioClipCount", audioClips.size());
        out.put("totalDurationSec", totalDuration);
        return out;
    }

    /* ============================ 内部实现：图加载与索引 ============================ */

    private record LoadedGraph(Map<String, Object> root, long version, String updatedAt) {}

    @SuppressWarnings("unchecked")
    private LoadedGraph loadGraphWithReadSideRuns(Long projectId) {
        Optional<WorkspaceWorkflowGraph> opt = graphRepository.findByProjectId(projectId);
        String rawJson = opt.map(WorkspaceWorkflowGraph::getGraphJson).orElse(null);
        long version = opt.map(g -> g.getVersion() != null ? g.getVersion() : 1L).orElse(0L);
        String updatedAt = opt.map(g -> g.getUpdatedAt() != null ? g.getUpdatedAt().format(ISO_FMT) : null).orElse(null);

        Map<String, Object> root = parseOrInitGraphRoot(rawJson);
        Map<String, Map<String, Object>> nodeRuns = workspaceWorkflowService.collectLatestNodeRuns(projectId);
        if (nodeRuns != null && !nodeRuns.isEmpty()) {
            List<Map<String, Object>> nodes = ensureMutableListOfMaps(root, "nodes");
            for (Map<String, Object> n : nodes) {
                String nid = str(n.get("id"));
                Map<String, Object> run = nodeRuns.get(nid);
                if (run == null) continue;
                String status = str(run.get("status"));
                if (status.isEmpty()) status = "idle";
                n.put("status", status);
                if ("running".equals(status)) {
                    n.put("jobId", run.get("jobId"));
                    n.put("errorMsg", null);
                } else if ("done".equals(status)) {
                    if (run.get("outputFileRef") != null) {
                        n.put("outputFileRef", run.get("outputFileRef"));
                        n.put("outputUrl", run.get("outputUrl"));
                    }
                    if (run.get("cost") instanceof Number c && c.intValue() > 0) {
                        n.put("lastCost", c.intValue());
                    }
                    n.put("errorMsg", null);
                    n.put("jobId", null);
                } else if ("error".equals(status)) {
                    n.put("errorMsg", run.get("errorMsg"));
                    n.put("jobId", null);
                } else {
                    n.put("jobId", null);
                }
            }
        }
        return new LoadedGraph(root, version, updatedAt);
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> parseOrInitGraphRoot(String rawJson) {
        if (rawJson != null && !rawJson.isBlank()) {
            try {
                Map<String, Object> parsed = objectMapper.readValue(rawJson, new TypeReference<>() {});
                if (parsed != null) {
                    if (!(parsed.get("nodes") instanceof List<?>)) parsed.put("nodes", new ArrayList<>());
                    if (!(parsed.get("edges") instanceof List<?>)) parsed.put("edges", new ArrayList<>());
                    if (!(parsed.get("groups") instanceof List<?>)) parsed.put("groups", new ArrayList<>());
                    if (!(parsed.get("cam") instanceof Map<?, ?>)) parsed.put("cam", new LinkedHashMap<>(Map.of("x", 0, "y", 0, "scale", 1)));
                    if (!(parsed.get("collapsedGroups") instanceof Map<?, ?>)) parsed.put("collapsedGroups", new LinkedHashMap<>());
                    return parsed;
                }
            } catch (Exception e) {
                log.warn("Failed to parse graphJson, initializing empty root: {}", e.getMessage());
            }
        }
        Map<String, Object> root = new LinkedHashMap<>();
        root.put("nodes", new ArrayList<>());
        root.put("edges", new ArrayList<>());
        root.put("groups", new ArrayList<>());
        root.put("cam", new LinkedHashMap<>(Map.of("x", 0, "y", 0, "scale", 1)));
        root.put("collapsedGroups", new LinkedHashMap<>());
        return root;
    }

    private record ResolvedTarget(String kind, String canonicalId, String shortId,
                                  Map<String, Object> node, Map<String, Object> group, WorkspaceNode vaultNode) {}

    private static final class GraphIndex {
        final List<Map<String, Object>> nodes;
        final List<Map<String, Object>> edges;
        final List<Map<String, Object>> groups;
        final List<WorkspaceNode> vaultItems;
        final List<WorkspaceNode> editNodes;

        final Map<String, Map<String, Object>> nodeById = new LinkedHashMap<>();
        final Map<String, String> nodeIdToShort = new LinkedHashMap<>();
        final Map<String, Map<String, Object>> nodeByShort = new LinkedHashMap<>();
        final Map<String, Map<String, Object>> nodeByKey = new LinkedHashMap<>();

        final Map<String, Map<String, Object>> groupById = new LinkedHashMap<>();
        final Map<String, String> groupIdToShort = new LinkedHashMap<>();
        final Map<String, Map<String, Object>> groupByShort = new LinkedHashMap<>();
        final Map<String, Map<String, Object>> groupByKey = new LinkedHashMap<>();
        final Map<String, String> nodeIdToGroupId = new LinkedHashMap<>();

        final Map<String, WorkspaceNode> vaultByMatId = new LinkedHashMap<>();

        GraphIndex(List<Map<String, Object>> nodes, List<Map<String, Object>> edges,
                   List<Map<String, Object>> groups, List<WorkspaceNode> vaultItems, List<WorkspaceNode> editNodes) {
            this.nodes = nodes;
            this.edges = edges;
            this.groups = groups;
            this.vaultItems = vaultItems;
            this.editNodes = editNodes;
        }

        ResolvedTarget resolve(String raw) {
            if (raw == null || raw.isBlank()) return null;
            String t = raw.trim();
            if (nodeByShort.containsKey(t)) {
                Map<String, Object> n = nodeByShort.get(t);
                String nid = str(n.get("id"));
                return new ResolvedTarget("NODE", nid, t, n, null, null);
            }
            if (nodeByKey.containsKey(t)) {
                Map<String, Object> n = nodeByKey.get(t);
                String nid = str(n.get("id"));
                return new ResolvedTarget("NODE", nid, nodeIdToShort.get(nid), n, null, null);
            }
            if (nodeById.containsKey(t)) {
                Map<String, Object> n = nodeById.get(t);
                return new ResolvedTarget("NODE", t, nodeIdToShort.get(t), n, null, null);
            }
            if (groupByShort.containsKey(t)) {
                Map<String, Object> g = groupByShort.get(t);
                String gid = str(g.get("id"));
                return new ResolvedTarget("GROUP", gid, t, null, g, null);
            }
            if (groupByKey.containsKey(t)) {
                Map<String, Object> g = groupByKey.get(t);
                String gid = str(g.get("id"));
                return new ResolvedTarget("GROUP", gid, groupIdToShort.get(gid), null, g, null);
            }
            if (groupById.containsKey(t)) {
                Map<String, Object> g = groupById.get(t);
                return new ResolvedTarget("GROUP", t, groupIdToShort.get(t), null, g, null);
            }
            if (vaultByMatId.containsKey(t)) {
                WorkspaceNode wn = vaultByMatId.get(t);
                return new ResolvedTarget("VAULT", String.valueOf(wn.getId()), t, null, null, wn);
            }
            return null;
        }
    }

    private GraphIndex buildGraphIndex(Map<String, Object> root, List<WorkspaceNode> workspaceNodes) {
        List<Map<String, Object>> nodes = asListOfMaps(root.get("nodes"));
        List<Map<String, Object>> edges = asListOfMaps(root.get("edges"));
        List<Map<String, Object>> groups = asListOfMaps(root.get("groups"));

        List<WorkspaceNode> vaultItems = new ArrayList<>();
        List<WorkspaceNode> editNodes = new ArrayList<>();
        if (workspaceNodes != null) {
            List<WorkspaceNode> sorted = workspaceNodes.stream()
                    .sorted(Comparator.comparing(WorkspaceNode::getId, Comparator.nullsLast(Long::compareTo)))
                    .toList();
            for (WorkspaceNode wn : sorted) {
                if (wn == null || wn.getNodeType() == null) continue;
                if (wn.getNodeType() == WorkspaceNode.NodeType.EDIT) {
                    editNodes.add(wn);
                } else if (wn.getNodeType() != WorkspaceNode.NodeType.GROUP && wn.getNodeType() != WorkspaceNode.NodeType.SEQUENCE) {
                    vaultItems.add(wn);
                }
            }
        }

        GraphIndex idx = new GraphIndex(nodes, edges, groups, vaultItems, editNodes);
        for (int i = 0; i < nodes.size(); i++) {
            Map<String, Object> n = nodes.get(i);
            String nid = str(n.get("id"));
            if (nid.isEmpty()) continue;
            String shortId = "#" + (i + 1);
            idx.nodeById.put(nid, n);
            idx.nodeIdToShort.put(nid, shortId);
            idx.nodeByShort.put(shortId, n);
            String k = getExternalKey(n);
            if (k != null && !k.isEmpty()) idx.nodeByKey.put(k, n);
        }
        for (int i = 0; i < groups.size(); i++) {
            Map<String, Object> g = groups.get(i);
            String gid = str(g.get("id"));
            if (gid.isEmpty()) continue;
            String shortId = "g" + (i + 1);
            idx.groupById.put(gid, g);
            idx.groupIdToShort.put(gid, shortId);
            idx.groupByShort.put(shortId, g);
            String k = getExternalKey(g);
            if (k != null && !k.isEmpty()) idx.groupByKey.put(k, g);
            for (String mid : getGroupMembers(g)) {
                idx.nodeIdToGroupId.putIfAbsent(mid, gid);
            }
        }
        for (int i = 0; i < vaultItems.size(); i++) {
            idx.vaultByMatId.put("m" + (i + 1), vaultItems.get(i));
        }
        return idx;
    }

    /* ============================ Digest / Inspect 视图构建 ============================ */

    private Map<String, Object> buildDigestNode(Map<String, Object> n, GraphIndex idx) {
        String nid = str(n.get("id"));
        String shortId = idx.nodeIdToShort.get(nid);
        String gid = idx.nodeIdToGroupId.get(nid);
        Map<String, Object> params = asMap(n.get("params"));
        Map<String, Object> extra = asMap(params.get("extra"));
        String toolId = str(n.get("toolId"));
        String subTool = str(extra.get("subTool"));
        String kind = str(n.get("kind"));

        List<EditAnnotationRenderer.EditAnnotation> annots = EditAnnotationRenderer.parseEditAnnotations(extra.get("annotations"));
        boolean invertMask = Boolean.TRUE.equals(extra.get("editInvertMask"))
                && annots.stream().anyMatch(a -> "brush".equals(a.kind()) || "box".equals(a.kind()));

        String preview = buildNodePreview(n, params);
        String outputFileRef = str(n.get("outputFileRef"));

        Map<String, Object> d = new LinkedHashMap<>();
        d.put("shortId", shortId);
        d.put("id", nid);
        d.put("key", getExternalKey(n));
        d.put("type", n.get("type"));
        d.put("toolId", toolId.isEmpty() ? null : toolId);
        d.put("subTool", subTool.isEmpty() ? null : subTool);
        d.put("kind", kind);
        d.put("mediaType", kind);
        d.put("docKind", n.get("docKind"));
        d.put("title", str(n.get("title")));
        d.put("groupId", gid);
        d.put("groupShortId", gid != null ? idx.groupIdToShort.get(gid) : null);
        d.put("status", str(n.get("status")).isEmpty() ? "idle" : str(n.get("status")));
        d.put("model", params.get("model"));
        d.put("ratio", params.get("ratio"));
        d.put("resolution", params.get("resolution"));
        d.put("durationSec", params.get("durationSec") != null ? params.get("durationSec") : n.get("mediaDurationSec"));
        d.put("audioOn", params.get("audioOn"));
        d.put("inputs", collectResolvedNodeInputs(nid, n, idx));
        d.put("preview", preview);
        d.put("hasOutput", !outputFileRef.isEmpty());
        d.put("outputFileRef", outputFileRef.isEmpty() ? null : outputFileRef);
        d.put("outputUrl", n.get("outputUrl"));
        d.put("hasAnnotations", !annots.isEmpty());
        d.put("annotationSummary", annots.isEmpty() ? null : EditAnnotationRenderer.summarizeAnnotations(annots, invertMask));
        d.put("jobId", n.get("jobId"));
        d.put("errorMsg", n.get("errorMsg"));
        return d;
    }

    private Map<String, Object> buildInspectNode(Map<String, Object> n, GraphIndex idx) {
        Map<String, Object> out = new LinkedHashMap<>(buildDigestNode(n, idx));
        out.put("targetKind", "node");
        out.put("x", n.get("x"));
        out.put("y", n.get("y"));
        out.put("w", n.get("w"));
        out.put("h", n.get("h"));
        out.put("caption", n.get("caption"));
        out.put("content", n.get("content"));
        out.put("tableData", n.get("tableData"));
        out.put("params", n.get("params"));
        out.put("mediaDurationSec", n.get("mediaDurationSec"));
        out.put("agentMeta", n.get("agentMeta"));
        return out;
    }

    private Map<String, Object> buildInspectGroup(Map<String, Object> g, GraphIndex idx, Map<String, Boolean> collapsedGroups) {
        String gid = str(g.get("id"));
        List<String> memberIds = getGroupMembers(g);
        List<Map<String, Object>> members = new ArrayList<>();
        List<String> memberShortIds = new ArrayList<>();
        for (String mid : memberIds) {
            Map<String, Object> mn = idx.nodeById.get(mid);
            if (mn != null) {
                memberShortIds.add(idx.nodeIdToShort.get(mid));
                members.add(buildInspectNode(mn, idx));
            }
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("targetKind", "group");
        out.put("shortId", idx.groupIdToShort.get(gid));
        out.put("id", gid);
        out.put("key", getExternalKey(g));
        out.put("label", str(g.get("label")));
        out.put("surface", g.get("surface"));
        out.put("collapsed", Boolean.TRUE.equals(collapsedGroups.get(gid)));
        out.put("memberIds", memberIds);
        out.put("memberShortIds", memberShortIds);
        out.put("members", members);
        return out;
    }

    private Map<String, Object> buildInspectVault(WorkspaceNode wn, String matId) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("targetKind", "vault");
        out.put("materialId", matId);
        out.put("nodeId", wn.getId());
        out.put("title", wn.getTitle());
        out.put("nodeType", wn.getNodeType() != null ? wn.getNodeType().name() : null);
        out.put("scopeCategory", wn.getScopeCategory() != null ? wn.getScopeCategory().name() : null);
        out.put("mediaKind", wn.getMediaKind() != null ? wn.getMediaKind().name() : null);
        out.put("description", wn.getDescription());
        out.put("favoriteTakeId", wn.getFavoriteTakeId());
        String ref = extractPrimaryTakeFileRef(wn);
        out.put("fileRef", ref);
        out.put("url", ref != null ? ("/api/files/" + ref) : null);
        out.put("content", parseJsonSafe(wn.getContentJson()));
        out.put("takes", parseJsonSafe(wn.getTakesJson()));
        return out;
    }

    private List<Map<String, Object>> collectResolvedNodeInputs(String nodeId, Map<String, Object> node, GraphIndex idx) {
        Map<String, Object> params = asMap(node.get("params"));
        Map<String, Object> slotInputs = asMap(params.get("inputs"));
        Map<String, List<String>> srcToSlots = new LinkedHashMap<>();
        for (Map.Entry<String, Object> entry : slotInputs.entrySet()) {
            String slot = entry.getKey();
            for (String srcId : extractStringList(entry.getValue())) {
                srcToSlots.computeIfAbsent(srcId, k -> new ArrayList<>()).add(slot);
            }
        }
        List<Map<String, Object>> res = new ArrayList<>();
        Set<String> seenPairs = new LinkedHashSet<>();
        for (Map<String, Object> e : idx.edges) {
            if (!nodeId.equals(str(e.get("to")))) continue;
            String fromId = str(e.get("from"));
            List<String> slots = srcToSlots.getOrDefault(fromId, List.of(""));
            for (String slot : slots) {
                String pair = fromId + "|" + slot;
                if (!seenPairs.add(pair)) continue;
                Map<String, Object> item = new LinkedHashMap<>();
                item.put("fromShortId", idx.nodeIdToShort.get(fromId));
                item.put("fromId", fromId);
                item.put("slot", slot.isEmpty() ? null : slot);
                res.add(item);
            }
        }
        return res;
    }

    private String buildNodePreview(Map<String, Object> n, Map<String, Object> params) {
        String kind = str(n.get("kind"));
        if ("DOCUMENT".equalsIgnoreCase(kind)) {
            if ("table".equalsIgnoreCase(str(n.get("docKind")))) {
                EditAnnotationRenderer.TableData td = EditAnnotationRenderer.normalizeTableData(n.get("tableData"));
                if (td != null) {
                    return "[表格 " + td.headers().size() + "列×" + td.rows().size() + "行] " + String.join("/", td.headers());
                }
            }
            String content = str(n.get("content"));
            return truncatePreview(content, 80);
        }
        String prompt = str(params.get("prompt"));
        return truncatePreview(prompt, 80);
    }

    private Map<String, Object> summarizeEditNode(WorkspaceNode editNode) {
        Map<String, Object> timeline = asMap(parseJsonSafe(editNode.getContentJson()));
        List<Map<String, Object>> tracks = asListOfMaps(timeline.get("tracks"));
        int clipCount = 0;
        double maxEnd = 0.0;
        for (Map<String, Object> t : tracks) {
            List<Map<String, Object>> clips = asListOfMaps(t.get("clips"));
            clipCount += clips.size();
            for (Map<String, Object> c : clips) {
                double end = toDouble(c.get("startSec"), 0) + toDouble(c.get("durationSec"), 0);
                if (end > maxEnd) maxEnd = end;
            }
        }
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("editId", editNode.getId());
        m.put("title", editNode.getTitle());
        m.put("aspectRatio", timeline.getOrDefault("aspectRatio", "16:9"));
        m.put("fps", timeline.getOrDefault("fps", 24));
        m.put("clipCount", clipCount);
        m.put("totalDurationSec", Math.round(maxEnd * 100.0) / 100.0);
        return m;
    }

    /* ============================ 内部实现：Ops 节点构建与更新 ============================ */

    private Map<String, Object> buildNewNode(String rawToolId, Map<String, Object> op) {
        String toolId = rawToolId == null ? "" : rawToolId.trim().toLowerCase(Locale.ROOT);
        String explicitId = str(op.get("id"));

        if ("text.note".equals(toolId) || "document".equals(toolId)) {
            String nid = !explicitId.isEmpty() && !explicitId.startsWith("#")
                    ? explicitId : ("doc_" + UUID.randomUUID().toString().replace("-", "").substring(0, 10));
            Map<String, Object> node = new LinkedHashMap<>();
            node.put("id", nid);
            node.put("type", "source");
            node.put("materialNodeId", null);
            node.put("vaultNodeId", null);
            node.put("title", str(op.get("title")).isEmpty() ? "未命名文档" : str(op.get("title")));
            node.put("kind", "DOCUMENT");
            node.put("color", "#ffffff");
            node.put("inColor", "#ffffff");
            node.put("x", 120);
            node.put("y", 120);
            node.put("status", "done");
            node.put("savedInLib", false);
            node.put("outputUpdatedAt", System.currentTimeMillis());
            applyDocumentFields(node, op, true);
            if (op.get("caption") != null) node.put("caption", str(op.get("caption")));
            return node;
        }

        validateToolAndSubTool(toolId, str(op.get("subTool")));
        String subTool = resolveSubTool(toolId, str(op.get("subTool")));
        String kind = kindOfTool(toolId);
        String color = modalityColor(kind);
        String nid = !explicitId.isEmpty() && !explicitId.startsWith("#")
                ? explicitId : ("tool_" + UUID.randomUUID().toString().replace("-", "").substring(0, 10));

        String model = str(op.get("model"));
        if (model.isEmpty()) {
            model = defaultModelOfTool(toolId);
        } else if (platformModelCatalog.isDisabled(model)) {
            throw new BusinessException("MODEL_DISABLED", "模型已停用，请先查询 GET /api/models 选择启用中的模型: " + model);
        }

        String ratio = str(op.get("ratio")).isEmpty() ? "16:9" : str(op.get("ratio"));
        String resolution = str(op.get("resolution"));
        if (resolution.isEmpty()) {
            resolution = "VIDEO".equals(kind) ? "768P" : ("AUDIO".equals(kind) ? "标准" : "2K");
        }

        Map<String, Object> extra = new LinkedHashMap<>();
        if (op.get("extra") instanceof Map<?, ?> rawExtra) {
            rawExtra.forEach((k, v) -> extra.put(String.valueOf(k), v));
        }
        if (subTool != null && !subTool.isEmpty()) {
            extra.put("subTool", subTool);
        }
        applyScaleParam(toolId, str(op.get("scale")), extra);

        Map<String, Object> params = new LinkedHashMap<>();
        params.put("model", model);
        params.put("ratio", ratio);
        params.put("resolution", resolution);
        if ("VIDEO".equals(kind)) {
            int dur = op.get("durationSec") instanceof Number n ? n.intValue() : 5;
            params.put("durationSec", dur);
            params.put("audioOn", op.get("audioOn") instanceof Boolean b ? b : Boolean.TRUE);
        }
        params.put("prompt", str(op.get("prompt")));
        params.put("cost", defaultCostOfTool(toolId));
        params.put("refs", new ArrayList<>());
        params.put("inputs", new LinkedHashMap<String, List<String>>());
        params.put("skills", normalizeSkillsList(op.get("skills")));
        params.put("extra", extra);

        int defaultW = "AUDIO".equals(kind) ? 412 : computeMediaWidth(ratio);
        if (op.get("w") instanceof Number wn && wn.intValue() >= 200) {
            defaultW = wn.intValue();
        }

        Map<String, Object> node = new LinkedHashMap<>();
        node.put("id", nid);
        node.put("type", "tool");
        node.put("materialNodeId", null);
        node.put("title", str(op.get("title")).isEmpty() ? defaultTitleOfTool(toolId, subTool) : str(op.get("title")));
        node.put("toolId", toolId);
        node.put("kind", kind);
        node.put("color", color);
        node.put("inColor", color);
        if (toolId.endsWith(".process") && "edit".equals(subTool)) {
            node.put("spatial", true);
        }
        node.put("x", 120);
        node.put("y", 120);
        node.put("w", defaultW);
        node.put("status", "idle");
        node.put("progress", 0);
        node.put("savedInLib", false);
        node.put("params", params);
        if (op.get("caption") != null) node.put("caption", str(op.get("caption")));
        return node;
    }

    @SuppressWarnings("unchecked")
    private void updateExistingNode(Map<String, Object> node, Map<String, Object> op) {
        String title = str(op.get("title"));
        if (!title.isEmpty()) node.put("title", title);
        if (op.containsKey("caption")) node.put("caption", str(op.get("caption")));

        String kind = str(node.get("kind"));
        if ("DOCUMENT".equalsIgnoreCase(kind)) {
            node.remove("toolId");
            applyDocumentFields(node, op, false);
            node.put("outputUpdatedAt", System.currentTimeMillis());
            return;
        }

        String toolId = str(node.get("toolId")).toLowerCase(Locale.ROOT);
        Map<String, Object> params = ensureMutableMap(node, "params");
        Map<String, Object> extra = ensureMutableMap(params, "extra");

        if (op.containsKey("subTool")) {
            String subTool = str(op.get("subTool")).toLowerCase(Locale.ROOT);
            validateToolAndSubTool(toolId, subTool);
            if (!subTool.isEmpty()) {
                extra.put("subTool", subTool);
                if (toolId.endsWith(".process")) {
                    node.put("spatial", "edit".equals(subTool));
                }
            }
        }
        if (op.containsKey("model")) {
            String model = str(op.get("model"));
            if (!model.isEmpty()) {
                if (platformModelCatalog.isDisabled(model)) {
                    throw new BusinessException("MODEL_DISABLED", "模型已停用，请选择启用中的模型: " + model);
                }
                params.put("model", model);
            }
        }
        if (op.containsKey("ratio")) {
            String ratio = str(op.get("ratio"));
            if (!ratio.isEmpty()) {
                params.put("ratio", ratio);
                if (!"AUDIO".equals(kind) && !(op.get("w") instanceof Number)) {
                    node.put("w", computeMediaWidth(ratio));
                }
            }
        }
        if (op.containsKey("resolution")) {
            String res = str(op.get("resolution"));
            if (!res.isEmpty()) params.put("resolution", res);
        }
        if (op.get("durationSec") instanceof Number dur) {
            params.put("durationSec", dur.intValue());
        }
        if (op.get("audioOn") instanceof Boolean audioOn) {
            params.put("audioOn", audioOn);
        }
        if (op.containsKey("prompt") && op.get("prompt") != null) {
            params.put("prompt", String.valueOf(op.get("prompt")));
        }
        if (op.get("promptEdits") instanceof List<?> edits && !edits.isEmpty()) {
            String curPrompt = params.get("prompt") != null ? String.valueOf(params.get("prompt")) : "";
            for (Object eObj : edits) {
                if (!(eObj instanceof Map<?, ?> em)) continue;
                String oldText = firstNonEmpty(rawStr(em.get("oldText")), rawStr(em.get("old")), rawStr(em.get("from")));
                String newText = firstNonEmpty(rawStr(em.get("newText")), rawStr(em.get("new")), rawStr(em.get("to")));
                if (!oldText.isEmpty()) {
                    curPrompt = curPrompt.replace(oldText, newText);
                }
            }
            params.put("prompt", curPrompt);
        }
        if (op.containsKey("scale")) {
            applyScaleParam(toolId, str(op.get("scale")), extra);
        }
        if (op.containsKey("skills")) {
            params.put("skills", normalizeSkillsList(op.get("skills")));
        }
        if (op.get("extra") instanceof Map<?, ?> rawExtra) {
            rawExtra.forEach((k, v) -> extra.put(String.valueOf(k), v));
        }
        if (op.get("w") instanceof Number wn && wn.intValue() >= 200) {
            node.put("w", wn.intValue());
        }
    }

    private void applyDocumentFields(Map<String, Object> node, Map<String, Object> op, boolean isNew) {
        String reqDocKind = str(op.get("docKind")).toLowerCase(Locale.ROOT);
        String curDocKind = str(node.get("docKind")).toLowerCase(Locale.ROOT);
        String rawContent = op.containsKey("content") ? (op.get("content") == null ? "" : String.valueOf(op.get("content"))) : (node.get("content") == null ? "" : String.valueOf(node.get("content")));
        EditAnnotationRenderer.TableData explicitTable = op.containsKey("tableData")
                ? EditAnnotationRenderer.normalizeTableData(op.get("tableData"))
                : null;

        boolean wantTable = "table".equals(reqDocKind)
                || explicitTable != null
                || (reqDocKind.isEmpty() && "table".equals(curDocKind) && !op.containsKey("content"))
                || (reqDocKind.isEmpty() && op.containsKey("content") && EditAnnotationRenderer.tryParseMarkdownTableData(rawContent) != null);

        if (wantTable) {
            EditAnnotationRenderer.TableData td = explicitTable != null
                    ? explicitTable
                    : EditAnnotationRenderer.extractMarkdownTableData(rawContent);
            if (td == null) {
                td = new EditAnnotationRenderer.TableData(List.of("列 1", "列 2"), List.of(List.of("", "")));
            }
            String normalizedMd = EditAnnotationRenderer.tableDataToMarkdown(td);
            node.put("docKind", "table");
            node.put("tableData", td.toMap());
            node.put("content", normalizedMd);
            node.put("excerpt", normalizedMd.length() > 220 ? normalizedMd.substring(0, 220) : normalizedMd);
            if (op.get("w") instanceof Number wn && wn.intValue() >= 300) {
                node.put("w", wn.intValue());
            } else if (isNew || op.containsKey("content") || op.containsKey("tableData")) {
                node.put("w", EditAnnotationRenderer.computeTableNaturalWidth(td));
            }
            node.remove("h");
        } else {
            node.put("docKind", "doc");
            node.remove("tableData");
            node.put("content", rawContent);
            node.put("excerpt", rawContent.length() > 220 ? rawContent.substring(0, 220) : rawContent);
            if (op.get("w") instanceof Number wn && wn.intValue() >= 280) {
                node.put("w", wn.intValue());
            } else if (isNew) {
                int autoW = rawContent.length() > 360 ? 540 : 460;
                node.put("w", autoW);
            }
            if (!(op.get("h") instanceof Number)) {
                node.remove("h");
            }
        }
    }

    /* ============================ 内部实现：连线与防环 ============================ */

    @SuppressWarnings("unchecked")
    private void applySetEdges(
            Map<String, Object> targetNode,
            String mode,
            List<Map<String, Object>> inputs,
            List<Map<String, Object>> nodes,
            List<Map<String, Object>> edges,
            Map<String, String> initialShortToNodeId
    ) {
        String targetId = str(targetNode.get("id"));
        if (!"tool".equals(str(targetNode.get("type")))) {
            throw new BusinessException("INVALID", "只有工具节点支持接入连线: " + targetId);
        }
        Map<String, Object> params = ensureMutableMap(targetNode, "params");
        Map<String, Object> inputsMap = ensureMutableMap(params, "inputs");

        if ("clear_all".equals(mode)) {
            inputsMap.clear();
            edges.removeIf(e -> targetId.equals(str(e.get("to"))));
            return;
        }

        if ("replace".equals(mode)) {
            inputsMap.clear();
            edges.removeIf(e -> targetId.equals(str(e.get("to"))));
        }

        Set<String> allowedSlots = allowedSlotsForNode(targetNode);

        for (Map<String, Object> item : inputs) {
            String srcRef = firstNonEmpty(str(item.get("source")), str(item.get("from")));
            Map<String, Object> srcNode = findNode(nodes, srcRef, srcRef, initialShortToNodeId);
            if (srcNode == null) {
                throw new BusinessException("NOT_FOUND", "连线源节点不存在: " + srcRef);
            }
            String srcId = str(srcNode.get("id"));
            String rawSlot = str(item.get("slot"));
            String slot = normalizeAndValidateSlot(rawSlot, targetNode, srcNode, allowedSlots);

            if ("remove".equals(mode)) {
                if (slot != null) {
                    List<String> list = new ArrayList<>(extractStringList(inputsMap.get(slot)));
                    list.remove(srcId);
                    if (list.isEmpty()) inputsMap.remove(slot);
                    else inputsMap.put(slot, list);
                } else {
                    for (String k : new ArrayList<>(inputsMap.keySet())) {
                        List<String> list = new ArrayList<>(extractStringList(inputsMap.get(k)));
                        list.remove(srcId);
                        if (list.isEmpty()) inputsMap.remove(k);
                        else inputsMap.put(k, list);
                    }
                }
                if (!isSourceStillReferencedInInputs(inputsMap, srcId)) {
                    edges.removeIf(e -> srcId.equals(str(e.get("from"))) && targetId.equals(str(e.get("to"))));
                }
                continue;
            }

            // add / replace: 防自环与防成环
            if (wouldCreateCycle(edges, srcId, targetId)) {
                throw new BusinessException("CYCLE_DETECTED", "连线会形成闭环，已拒绝: " + srcId + " -> " + targetId);
            }

            if (slot != null) {
                List<String> prev = new ArrayList<>(extractStringList(inputsMap.get(slot)));
                if (SINGLE_SLOTS.contains(slot)) {
                    List<String> replaced = prev.stream().filter(id -> !id.equals(srcId)).toList();
                    inputsMap.put(slot, new ArrayList<>(List.of(srcId)));
                    for (String oldSrc : replaced) {
                        if (!isSourceStillReferencedInInputs(inputsMap, oldSrc)) {
                            edges.removeIf(e -> oldSrc.equals(str(e.get("from"))) && targetId.equals(str(e.get("to"))));
                        }
                    }
                } else {
                    if (!prev.contains(srcId)) prev.add(srcId);
                    inputsMap.put(slot, prev);
                }
            }

            boolean edgeExists = edges.stream().anyMatch(e -> srcId.equals(str(e.get("from"))) && targetId.equals(str(e.get("to"))));
            if (!edgeExists) {
                Map<String, Object> edge = new LinkedHashMap<>();
                edge.put("id", "edge_" + UUID.randomUUID().toString().replace("-", "").substring(0, 10));
                edge.put("from", srcId);
                edge.put("to", targetId);
                edge.put("status", "active");
                edges.add(edge);
            }
        }
    }

    private String normalizeAndValidateSlot(String rawSlot, Map<String, Object> targetNode,
                                            Map<String, Object> srcNode, Set<String> allowedSlots) {
        if (rawSlot == null || rawSlot.isBlank()) {
            // DOCUMENT 连线允许无 slot（作为设定参考边）
            if ("DOCUMENT".equalsIgnoreCase(str(srcNode.get("kind")))) return null;
            // 默认取第一个匹配模态的槽位
            String srcKind = str(srcNode.get("kind")).toUpperCase(Locale.ROOT);
            for (String s : allowedSlots) {
                if (slotAcceptsKind(s, srcKind)) return s;
            }
            return allowedSlots.stream().findFirst().orElse(null);
        }
        String trimmed = rawSlot.trim();
        if ("audio".equalsIgnoreCase(trimmed)) {
            throw new BusinessException("INVALID_SLOT", "槽位名 'audio' 不合法，请改用规范槽位名 'refAudio'");
        }
        if (!CANONICAL_SLOTS.contains(trimmed)) {
            throw new BusinessException("INVALID_SLOT", "非法槽位名: " + trimmed + "，合法规范槽位为: " + CANONICAL_SLOTS);
        }
        if (!allowedSlots.contains(trimmed)) {
            throw new BusinessException("INVALID_SLOT",
                    "节点 " + str(targetNode.get("title")) + " (" + str(targetNode.get("toolId")) + ") 不支持槽位 '" + trimmed + "'，可用槽位: " + allowedSlots);
        }
        return trimmed;
    }

    private Set<String> allowedSlotsForNode(Map<String, Object> node) {
        String toolId = str(node.get("toolId")).toLowerCase(Locale.ROOT);
        Map<String, Object> extra = asMap(asMap(node.get("params")).get("extra"));
        String subTool = str(extra.get("subTool")).toLowerCase(Locale.ROOT);
        return switch (toolId) {
            case "image.generate" -> new LinkedHashSet<>(List.of("refImage"));
            case "video.generate" -> new LinkedHashSet<>(List.of("startFrame", "endFrame", "refImage", "refVideo", "refAudio"));
            case "audio.tts" -> new LinkedHashSet<>(List.of("refAudio"));
            case "image.process" -> switch (subTool) {
                case "color_grade" -> new LinkedHashSet<>(List.of("baseImage", "refStyle"));
                case "upscale", "crop", "relight" -> new LinkedHashSet<>(List.of("baseImage"));
                default -> new LinkedHashSet<>(List.of("baseImage", "refImage"));
            };
            case "video.process" -> "enhance".equals(subTool)
                    ? new LinkedHashSet<>(List.of("srcVideo"))
                    : new LinkedHashSet<>(List.of("srcVideo", "refImage"));
            default -> new LinkedHashSet<>(List.of("refImage"));
        };
    }

    private static boolean slotAcceptsKind(String slot, String kind) {
        return switch (slot) {
            case "startFrame", "endFrame", "refImage", "baseImage", "refStyle" -> "IMAGE".equals(kind);
            case "srcVideo", "refVideo" -> "VIDEO".equals(kind);
            case "refAudio" -> "AUDIO".equals(kind);
            default -> true;
        };
    }

    private static boolean wouldCreateCycle(List<Map<String, Object>> edges, String from, String to) {
        if (from.equals(to)) return true;
        Map<String, List<String>> adj = new HashMap<>();
        for (Map<String, Object> e : edges) {
            adj.computeIfAbsent(str(e.get("from")), k -> new ArrayList<>()).add(str(e.get("to")));
        }
        Set<String> visited = new HashSet<>();
        Deque<String> stack = new ArrayDeque<>();
        stack.push(to);
        while (!stack.isEmpty()) {
            String cur = stack.pop();
            if (cur.equals(from)) return true;
            if (!visited.add(cur)) continue;
            for (String nxt : adj.getOrDefault(cur, List.of())) {
                stack.push(nxt);
            }
        }
        return false;
    }

    private static boolean isSourceStillReferencedInInputs(Map<String, Object> inputsMap, String srcId) {
        for (Object val : inputsMap.values()) {
            if (extractStringList(val).contains(srcId)) return true;
        }
        return false;
    }

    @SuppressWarnings("unchecked")
    private void deleteNodeCascade(String nodeId, List<Map<String, Object>> nodes,
                                   List<Map<String, Object>> edges, List<Map<String, Object>> groups) {
        nodes.removeIf(n -> nodeId.equals(str(n.get("id"))));
        edges.removeIf(e -> nodeId.equals(str(e.get("from"))) || nodeId.equals(str(e.get("to"))));
        for (Map<String, Object> n : nodes) {
            Map<String, Object> params = asMap(n.get("params"));
            if (params.get("inputs") instanceof Map<?, ?> rawIn) {
                Map<String, Object> inMap = (Map<String, Object>) rawIn;
                for (String k : new ArrayList<>(inMap.keySet())) {
                    List<String> ids = new ArrayList<>(extractStringList(inMap.get(k)));
                    ids.remove(nodeId);
                    if (ids.isEmpty()) inMap.remove(k);
                    else inMap.put(k, ids);
                }
            }
            if (params.get("refs") instanceof List<?> rawRefs) {
                ((List<Object>) rawRefs).removeIf(r -> r instanceof Map<?, ?> rm && nodeId.equals(str(rm.get("wfNodeId"))));
            }
        }
        for (Map<String, Object> g : groups) {
            List<String> members = new ArrayList<>(getGroupMembers(g));
            if (members.remove(nodeId)) {
                syncGroupMembers(g, members);
            }
        }
    }

    /* ============================ 内部实现：确定性排版（对齐 worldGeometry.ts） ============================ */

    private static int computeMediaWidth(String ratio) {
        double aspect = parseAspectRatio(ratio);
        double safe = Math.max(0.32, Math.min(3.2, aspect));
        return (int) Math.round(Math.sqrt(MEDIA_DEFAULT_AREA * safe));
    }

    private static int[] estimateCardSize(Map<String, Object> node) {
        String kind = str(node.get("kind")).toUpperCase(Locale.ROOT);
        int w;
        int h;
        if ("DOCUMENT".equals(kind)) {
            boolean isTable = "table".equalsIgnoreCase(str(node.get("docKind")));
            if (node.get("w") instanceof Number wn && wn.intValue() > 0) {
                w = wn.intValue();
            } else {
                w = isTable ? 760 : 480;
            }
            h = isTable ? 380 : 340;
        } else if ("AUDIO".equals(kind)) {
            w = node.get("w") instanceof Number wn && wn.intValue() > 0 ? wn.intValue() : 412;
            h = 180;
        } else {
            Map<String, Object> params = asMap(node.get("params"));
            double aspect = parseAspectRatio(str(params.get("ratio")));
            w = node.get("w") instanceof Number wn && wn.intValue() > 0 ? wn.intValue() : computeMediaWidth(str(params.get("ratio")));
            h = (int) Math.max(180, Math.round(w / Math.max(0.32, aspect))) + 54;
        }
        return new int[]{w, h};
    }

    private static double parseAspectRatio(String ratio) {
        if (ratio == null || ratio.isBlank() || "auto".equalsIgnoreCase(ratio.trim())) return 16.0 / 9.0;
        String[] parts = ratio.trim().split("[:/xX]");
        if (parts.length == 2) {
            try {
                double rw = Double.parseDouble(parts[0].trim());
                double rh = Double.parseDouble(parts[1].trim());
                if (rw > 0 && rh > 0) return rw / rh;
            } catch (NumberFormatException ignored) {}
        }
        return 16.0 / 9.0;
    }

    private void layoutGroupAt(Map<String, Object> grp, List<Map<String, Object>> allNodes, String layout, double startX, double startY) {
        List<Map<String, Object>> members = getGroupMembers(grp).stream()
                .map(mid -> findNodeById(allNodes, mid))
                .filter(Objects::nonNull)
                .toList();
        if (members.isEmpty()) return;

        int cols = switch (layout) {
            case "horizontal" -> members.size();
            case "vertical" -> 1;
            default -> Math.min(3, Math.max(1, (int) Math.ceil(Math.sqrt(members.size()))));
        };

        // 计算每列宽与每行高，杜绝任意同行/同列卡片重叠
        int rows = (int) Math.ceil((double) members.size() / cols);
        int[] colW = new int[cols];
        int[] rowH = new int[rows];
        for (int i = 0; i < members.size(); i++) {
            int r = i / cols;
            int c = i % cols;
            int[] sz = estimateCardSize(members.get(i));
            colW[c] = Math.max(colW[c], sz[0]);
            rowH[r] = Math.max(rowH[r], sz[1]);
        }

        double[] colX = new double[cols];
        double cx = startX + GROUP_PAD;
        for (int c = 0; c < cols; c++) {
            colX[c] = cx;
            cx += colW[c] + CARD_GAP_X;
        }
        double[] rowY = new double[rows];
        double cy = startY + GROUP_PAD + 20;
        for (int r = 0; r < rows; r++) {
            rowY[r] = cy;
            cy += rowH[r] + CARD_GAP_Y;
        }

        for (int i = 0; i < members.size(); i++) {
            int r = i / cols;
            int c = i % cols;
            members.get(i).put("x", Math.round(colX[c]));
            members.get(i).put("y", Math.round(rowY[r]));
        }
    }

    private void layoutGroupInPlace(Map<String, Object> grp, List<Map<String, Object>> allNodes, String layout) {
        List<Map<String, Object>> members = getGroupMembers(grp).stream()
                .map(mid -> findNodeById(allNodes, mid))
                .filter(Objects::nonNull)
                .toList();
        if (members.isEmpty()) return;
        double minX = members.stream().mapToDouble(n -> toDouble(n.get("x"), 120)).min().orElse(120) - GROUP_PAD;
        double minY = members.stream().mapToDouble(n -> toDouble(n.get("y"), 120)).min().orElse(120) - GROUP_PAD - 20;
        layoutGroupAt(grp, allNodes, layout, minX, minY);
    }

    private void layoutEntireCanvas(List<Map<String, Object>> nodes, List<Map<String, Object>> groups, Map<String, String> layoutPrefs) {
        double cursorX = 120;
        Set<String> groupedIds = new HashSet<>();
        for (Map<String, Object> grp : groups) {
            String gid = str(grp.get("id"));
            layoutGroupAt(grp, nodes, layoutPrefs.getOrDefault(gid, "grid"), cursorX, 120);
            double maxRight = cursorX;
            for (String mid : getGroupMembers(grp)) {
                groupedIds.add(mid);
                Map<String, Object> n = findNodeById(nodes, mid);
                if (n != null) {
                    int[] sz = estimateCardSize(n);
                    maxRight = Math.max(maxRight, toDouble(n.get("x"), cursorX) + sz[0] + GROUP_PAD);
                }
            }
            cursorX = maxRight + GROUP_GAP_X;
        }
        List<Map<String, Object>> ungrouped = nodes.stream()
                .filter(n -> !groupedIds.contains(str(n.get("id"))))
                .toList();
        double uy = 120;
        for (Map<String, Object> n : ungrouped) {
            int[] sz = estimateCardSize(n);
            n.put("x", Math.round(cursorX));
            n.put("y", Math.round(uy));
            uy += sz[1] + CARD_GAP_Y;
        }
    }

    private void placeNewlyCreatedElements(
            List<Map<String, Object>> nodes,
            List<Map<String, Object>> groups,
            Set<String> newlyCreatedGroupIds,
            Set<String> newlyCreatedNodeIds,
            Set<String> explicitPositionedNodeIds,
            Map<String, String> groupLayoutPref
    ) {
        // 计算已有元素（非本批新建节点）的最右边界，保证新展板/新卡绝不覆盖已有内容
        double existingMaxRight = Double.NEGATIVE_INFINITY;
        for (Map<String, Object> n : nodes) {
            String nid = str(n.get("id"));
            if (newlyCreatedNodeIds.contains(nid) && !explicitPositionedNodeIds.contains(nid)) continue;
            int[] sz = estimateCardSize(n);
            existingMaxRight = Math.max(existingMaxRight, toDouble(n.get("x"), 120) + sz[0] + GROUP_PAD);
        }
        double nextBoardX = Double.isFinite(existingMaxRight) ? (existingMaxRight + GROUP_GAP_X) : 120;

        Set<String> placed = new HashSet<>(explicitPositionedNodeIds);

        // 1. 新建分组整体排版在现有画布右侧
        for (String gid : newlyCreatedGroupIds) {
            Map<String, Object> grp = findGroupById(groups, gid);
            if (grp == null) continue;
            layoutGroupAt(grp, nodes, groupLayoutPref.getOrDefault(gid, "grid"), nextBoardX, 120);
            double boardRight = nextBoardX;
            for (String mid : getGroupMembers(grp)) {
                placed.add(mid);
                Map<String, Object> n = findNodeById(nodes, mid);
                if (n != null) {
                    int[] sz = estimateCardSize(n);
                    boardRight = Math.max(boardRight, toDouble(n.get("x"), nextBoardX) + sz[0] + GROUP_PAD);
                }
            }
            nextBoardX = boardRight + GROUP_GAP_X;
        }

        // 2. 向既有分组追加的新建节点：摆放在该组已有成员最右侧/底部下方，绝不移动已有节点
        for (Map<String, Object> grp : groups) {
            String gid = str(grp.get("id"));
            if (newlyCreatedGroupIds.contains(gid)) continue;
            List<Map<String, Object>> newInGroup = new ArrayList<>();
            double minX = Double.POSITIVE_INFINITY;
            double maxBottom = Double.NEGATIVE_INFINITY;
            for (String mid : getGroupMembers(grp)) {
                Map<String, Object> n = findNodeById(nodes, mid);
                if (n == null) continue;
                if (newlyCreatedNodeIds.contains(mid) && !placed.contains(mid)) {
                    newInGroup.add(n);
                } else {
                    int[] sz = estimateCardSize(n);
                    minX = Math.min(minX, toDouble(n.get("x"), 120));
                    maxBottom = Math.max(maxBottom, toDouble(n.get("y"), 120) + sz[1]);
                }
            }
            if (!newInGroup.isEmpty()) {
                double anchorX = Double.isFinite(minX) ? minX : nextBoardX;
                double anchorY = Double.isFinite(maxBottom) ? (maxBottom + CARD_GAP_Y) : 120;
                double curX = anchorX;
                for (Map<String, Object> n : newInGroup) {
                    int[] sz = estimateCardSize(n);
                    n.put("x", Math.round(curX));
                    n.put("y", Math.round(anchorY));
                    placed.add(str(n.get("id")));
                    curX += sz[0] + CARD_GAP_X;
                    nextBoardX = Math.max(nextBoardX, curX + GROUP_GAP_X);
                }
            }
        }

        // 3. 未归属任何分组的新建节点：在最右侧竖排摆放
        double ungroupedY = 120;
        for (String nid : newlyCreatedNodeIds) {
            if (placed.contains(nid)) continue;
            Map<String, Object> n = findNodeById(nodes, nid);
            if (n == null) continue;
            int[] sz = estimateCardSize(n);
            n.put("x", Math.round(nextBoardX));
            n.put("y", Math.round(ungroupedY));
            ungroupedY += sz[1] + CARD_GAP_Y;
            placed.add(nid);
        }
    }

    /* ============================ 内部实现：run-nodes 槽位解析与计价 ============================ */

    private static final class PreparedRunPlan {
        String shortId;
        String nodeId;
        String key;
        String title;
        String toolId;
        String subTool;
        String mediaType;
        String model;
        String ratio;
        String resolution;
        Integer durationSec;
        Boolean audioOn;
        String explicitMode;
        String prompt;
        String upstreamTextContext;
        boolean hasStartFrame;
        boolean hasEndFrame;
        boolean hasRefVideo;
        String primaryStageRef;
        List<String> referenceFileRefs = new ArrayList<>();
        List<String> referenceLabels = new ArrayList<>();
        List<String> skillIds = new ArrayList<>();
        Map<String, Object> extra = new LinkedHashMap<>();
        List<EditAnnotationRenderer.EditAnnotation> editAnnotations = List.of();
        boolean editInvertMask;
        boolean skipDefaultSkills;
        boolean personalizationMuted;

        int estimatedRefCount;
        int estimatedCredits;
        boolean ready = true;
        String blockerCode;
        String blockingReason;
        List<Map<String, Object>> missingSources = new ArrayList<>();

        Map<String, Object> toDryRunItem() {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("shortId", shortId);
            m.put("nodeId", nodeId);
            m.put("key", key);
            m.put("title", title);
            m.put("toolId", toolId);
            m.put("subTool", subTool);
            m.put("model", model);
            m.put("ratio", ratio);
            m.put("resolution", resolution);
            m.put("durationSec", durationSec);
            m.put("refCount", estimatedRefCount);
            m.put("estimatedCredits", estimatedCredits);
            m.put("ready", ready);
            m.put("blockingReason", blockingReason);
            return m;
        }
    }

    private List<Map<String, Object>> resolveRunnableTargets(List<String> targets, String groupId, GraphIndex idx) {
        List<Map<String, Object>> out = new ArrayList<>();
        Set<String> seen = new LinkedHashSet<>();

        if (targets != null) {
            for (String t : targets) {
                ResolvedTarget rt = idx.resolve(t);
                if (rt == null) {
                    throw new BusinessException("NOT_FOUND", "未找到目标节点或分组: " + t);
                }
                if ("NODE".equals(rt.kind) && seen.add(rt.canonicalId)) {
                    out.add(rt.node);
                } else if ("GROUP".equals(rt.kind)) {
                    for (String mid : getGroupMembers(rt.group)) {
                        Map<String, Object> mn = idx.nodeById.get(mid);
                        if (mn != null && "tool".equals(str(mn.get("type"))) && seen.add(mid)) {
                            out.add(mn);
                        }
                    }
                }
            }
        }
        if (groupId != null && !groupId.isBlank()) {
            ResolvedTarget rt = idx.resolve(groupId);
            if (rt == null || !"GROUP".equals(rt.kind)) {
                throw new BusinessException("NOT_FOUND", "未找到目标分组: " + groupId);
            }
            for (String mid : getGroupMembers(rt.group)) {
                Map<String, Object> mn = idx.nodeById.get(mid);
                if (mn != null && "tool".equals(str(mn.get("type"))) && seen.add(mid)) {
                    out.add(mn);
                }
            }
        }
        return out;
    }

    private PreparedRunPlan prepareNodeRunPlan(
            Long projectId, Long userId, Map<String, Object> node, GraphIndex idx,
            boolean dryRun, WorkspaceWorkflowCliDtos.RunNodesRequest req
    ) {
        PreparedRunPlan p = new PreparedRunPlan();
        p.nodeId = str(node.get("id"));
        p.shortId = idx.nodeIdToShort.get(p.nodeId);
        p.key = getExternalKey(node);
        p.title = str(node.get("title"));
        p.toolId = str(node.get("toolId")).toLowerCase(Locale.ROOT);
        p.skipDefaultSkills = Boolean.TRUE.equals(req.getSkipDefaultSkills());
        p.personalizationMuted = Boolean.TRUE.equals(req.getPersonalizationMuted());

        if (!"tool".equals(str(node.get("type"))) || p.toolId.isEmpty()) {
            p.ready = false;
            p.blockerCode = "INVALID";
            p.blockingReason = "节点 " + p.shortId + "（" + p.title + "）不是可运行的工具节点";
            return p;
        }

        Map<String, Object> params = asMap(node.get("params"));
        Map<String, Object> extra = asMap(params.get("extra"));
        p.extra = new LinkedHashMap<>(extra);
        p.subTool = p.toolId.endsWith(".process") ? resolveSubTool(p.toolId, str(extra.get("subTool"))) : null;

        if ("image.process".equals(p.toolId) && "crop".equals(p.subTool)) {
            p.ready = false;
            p.blockerCode = "INVALID";
            p.blockingReason = "节点 " + p.shortId + " 为画面裁切(crop)本地即时工具，请在浏览器画布直接操作";
            return p;
        }
        if ("video.process".equals(p.toolId) && !VALID_VIDEO_PROCESS_SUBTOOLS.contains(p.subTool)) {
            p.ready = false;
            p.blockerCode = "INVALID";
            p.blockingReason = "节点 " + p.shortId + " 的视频处理子工具 '" + p.subTool + "' 暂未接入云端，仅支持 edit / enhance";
            return p;
        }

        p.mediaType = kindOfTool(p.toolId);
        p.model = str(params.get("model")).isEmpty() ? defaultModelOfTool(p.toolId) : str(params.get("model"));
        if (platformModelCatalog.isDisabled(p.model)) {
            p.ready = false;
            p.blockerCode = "INVALID";
            p.blockingReason = "节点 " + p.shortId + " 使用的模型已停用: " + p.model;
            return p;
        }
        p.ratio = str(params.get("ratio")).isEmpty() ? "16:9" : str(params.get("ratio"));
        p.resolution = ("image.process".equals(p.toolId) && "upscale".equals(p.subTool))
                ? "2K"
                : (str(params.get("resolution")).isEmpty()
                        ? ("VIDEO".equals(p.mediaType) ? "768P" : "2K")
                        : str(params.get("resolution")));
        p.durationSec = "VIDEO".equals(p.mediaType)
                ? (params.get("durationSec") instanceof Number n ? n.intValue() : 5)
                : null;
        p.audioOn = "VIDEO".equals(p.mediaType) ? !Boolean.FALSE.equals(params.get("audioOn")) : null;
        p.explicitMode = str(params.get("mode")).isEmpty() ? null : str(params.get("mode"));
        p.prompt = str(params.get("prompt"));

        if (params.get("skills") instanceof List<?> rawSkills) {
            for (Object sk : rawSkills) {
                if (sk instanceof Map<?, ?> sm && sm.get("id") != null) {
                    String sid = str(sm.get("id"));
                    if (!sid.isEmpty()) p.skillIds.add(sid);
                } else if (sk instanceof String s && !s.isBlank()) {
                    p.skillIds.add(s.trim());
                }
            }
        }

        // 收集所有上游入边节点与槽位绑定（与 toolInputs.ts 保持一致）
        List<Map<String, Object>> upstreamNodes = new ArrayList<>();
        Set<String> upstreamIds = new LinkedHashSet<>();
        for (Map<String, Object> e : idx.edges) {
            if (p.nodeId.equals(str(e.get("to")))) {
                String fromId = str(e.get("from"));
                Map<String, Object> u = idx.nodeById.get(fromId);
                if (u != null && upstreamIds.add(fromId)) {
                    upstreamNodes.add(u);
                }
            }
        }

        // 提取 DOCUMENT 上游文本设定上下文
        List<String> docContexts = new ArrayList<>();
        for (Map<String, Object> u : upstreamNodes) {
            if ("DOCUMENT".equalsIgnoreCase(str(u.get("kind")))) {
                String c = str(u.get("content"));
                if (!c.isEmpty()) docContexts.add(c);
            }
        }
        p.upstreamTextContext = String.join("\n", docContexts);

        // 按槽位顺序解析上游媒体引用
        Map<String, Object> inputsMap = asMap(params.get("inputs"));
        Set<String> allowedSlots = allowedSlotsForNode(node);
        Map<String, List<Map<String, Object>>> slotBindings = new LinkedHashMap<>();
        Set<String> taken = new HashSet<>();
        for (String slot : allowedSlots) {
            List<Map<String, Object>> bound = new ArrayList<>();
            for (String srcId : extractStringList(inputsMap.get(slot))) {
                Map<String, Object> u = idx.nodeById.get(srcId);
                if (u != null && upstreamIds.contains(srcId)) {
                    bound.add(u);
                    taken.add(srcId);
                }
            }
            slotBindings.put(slot, bound);
        }
        // 未显式绑定槽位的剩余上游按模态自动落位
        List<Map<String, Object>> rest = new ArrayList<>();
        for (Map<String, Object> u : upstreamNodes) {
            if (!"DOCUMENT".equalsIgnoreCase(str(u.get("kind"))) && !taken.contains(str(u.get("id")))) {
                rest.add(u);
            }
        }
        for (String slot : allowedSlots) {
            List<Map<String, Object>> bound = slotBindings.get(slot);
            boolean single = SINGLE_SLOTS.contains(slot);
            if (single && !bound.isEmpty()) continue;
            Iterator<Map<String, Object>> it = rest.iterator();
            while (it.hasNext()) {
                Map<String, Object> u = it.next();
                if (slotAcceptsKind(slot, str(u.get("kind")).toUpperCase(Locale.ROOT))) {
                    bound.add(u);
                    it.remove();
                    if (single) break;
                }
            }
        }

        // 检查非 DOCUMENT 上游是否全部已生成出图/出片
        String startRef = null, startLabel = null;
        String endRef = null, endLabel = null;
        Map<String, Object> baseSlotNode = null;

        for (Map.Entry<String, List<Map<String, Object>>> entry : slotBindings.entrySet()) {
            String slot = entry.getKey();
            String slotZh = SLOT_ZH_LABEL.getOrDefault(slot, slot);
            for (Map<String, Object> u : entry.getValue()) {
                String uid = str(u.get("id"));
                String uRef = str(u.get("outputFileRef"));
                if (uRef.isEmpty()) {
                    Map<String, Object> miss = new LinkedHashMap<>();
                    miss.put("nodeId", uid);
                    miss.put("shortId", idx.nodeIdToShort.get(uid));
                    miss.put("key", getExternalKey(u));
                    miss.put("title", str(u.get("title")));
                    miss.put("slot", slot);
                    miss.put("status", str(u.get("status")));
                    p.missingSources.add(miss);
                    continue;
                }
                if (("baseImage".equals(slot) || "srcVideo".equals(slot)) && baseSlotNode == null) {
                    baseSlotNode = u;
                }
                String label = "[" + slotZh + "] " + str(u.get("title"));
                if ("startFrame".equals(slot)) {
                    p.hasStartFrame = true;
                    startRef = uRef;
                    startLabel = label.trim();
                } else if ("endFrame".equals(slot)) {
                    p.hasEndFrame = true;
                    endRef = uRef;
                    endLabel = label.trim();
                } else {
                    if ("refVideo".equals(slot) || "VIDEO".equalsIgnoreCase(str(u.get("kind")))) {
                        p.hasRefVideo = true;
                    }
                    p.referenceFileRefs.add(uRef);
                    p.referenceLabels.add(label.trim());
                }
            }
        }

        if (startRef != null && endRef != null) {
            p.referenceFileRefs.add(0, endRef);
            p.referenceLabels.add(0, endLabel);
            p.referenceFileRefs.add(0, startRef);
            p.referenceLabels.add(0, startLabel);
        } else if (startRef != null) {
            p.referenceFileRefs.add(0, startRef);
            p.referenceLabels.add(0, startLabel);
        } else if (endRef != null) {
            p.referenceFileRefs.add(0, endRef);
            p.referenceLabels.add(0, endLabel);
        }

        // 处理节点底图解析（对齐 canvasGraphStore.ts:4212-4242）
        String selfOutputRef = "done".equals(str(node.get("status"))) ? str(node.get("outputFileRef")) : "";
        p.primaryStageRef = baseSlotNode != null ? str(baseSlotNode.get("outputFileRef")) : selfOutputRef;
        if ("image.process".equals(p.toolId) && "edit".equals(p.subTool) && baseSlotNode == null && !selfOutputRef.isEmpty()) {
            if (!p.referenceFileRefs.contains(selfOutputRef)) {
                p.referenceFileRefs.add(0, selfOutputRef);
                p.referenceLabels.add(0, "[原始底图]");
            }
        }

        p.editAnnotations = EditAnnotationRenderer.parseEditAnnotations(extra.get("annotations"));
        p.editInvertMask = Boolean.TRUE.equals(extra.get("editInvertMask"))
                && p.editAnnotations.stream().anyMatch(a -> "brush".equals(a.kind()) || "box".equals(a.kind()));

        // 处理节点若未填 prompt 给出合理默认（如 upscale / enhance），其余节点无 prompt 阻断
        if (p.prompt.isEmpty()) {
            if ("image.process".equals(p.toolId) && "upscale".equals(p.subTool)) {
                p.prompt = "高清超分放大，精细还原纹理与边缘细节，保持原图构图与主体完全一致";
            } else if ("video.process".equals(p.toolId) && "enhance".equals(p.subTool)) {
                p.prompt = "视频画质增强，提升清晰度与画面流畅度，保持主体与运动连贯稳定";
            } else if ("image.process".equals(p.toolId) && "outpaint".equals(p.subTool)) {
                p.prompt = "自然延展画面边缘背景与光影，与原图无缝融合";
            } else if ("image.process".equals(p.toolId) && "relight".equals(p.subTool)) {
                p.prompt = "按光源方位自然重塑整幅光影氛围，保持主体形态不变";
            } else if ("image.process".equals(p.toolId) && "color_grade".equals(p.subTool)) {
                p.prompt = "按参考色调自然统一整幅色彩与影调层次，保持构图不变";
            }
        }

        if (!p.missingSources.isEmpty()) {
            p.ready = false;
            p.blockerCode = "UPSTREAM_NOT_READY";
            List<String> missDesc = p.missingSources.stream()
                    .map(m -> str(m.get("shortId")) + "(" + str(m.get("title")) + ")")
                    .toList();
            p.blockingReason = "节点 " + p.shortId + " 的上游节点尚未生成完成，请先运行上游: " + String.join("、", missDesc);
        } else if (p.toolId.endsWith(".process") && p.primaryStageRef.isEmpty() && p.referenceFileRefs.isEmpty()) {
            p.ready = false;
            p.blockerCode = "UPSTREAM_NOT_READY";
            p.blockingReason = "处理节点 " + p.shortId + " 缺少已生成的底图/源视频输入";
        } else if (p.prompt.isEmpty()) {
            p.ready = false;
            p.blockerCode = "INVALID";
            p.blockingReason = "AUDIO".equals(p.mediaType)
                    ? ("节点 " + p.shortId + " 缺少配音台词")
                    : ("节点 " + p.shortId + " 缺少提示词");
        }

        // 计算 dryRun 预估参考图数与积分报价
        int extraSyntheticRefs = 0;
        if ("image.process".equals(p.toolId) && "edit".equals(p.subTool) && !p.editAnnotations.isEmpty() && !p.primaryStageRef.isEmpty()) {
            extraSyntheticRefs += 1;
        }
        if ("image.process".equals(p.toolId) && "outpaint".equals(p.subTool) && !p.primaryStageRef.isEmpty()
                && (extra.containsKey("outpaintFrame") || toDouble(extra.get("outpaintZoom"), 1.0) > 1.01)) {
            extraSyntheticRefs += 1;
        }
        p.estimatedRefCount = p.referenceFileRefs.size() + extraSyntheticRefs;

        TokenPricing.Quote quote = switch (p.mediaType) {
            case "VIDEO" -> tokenPricing.quoteVideo(p.resolution, p.durationSec, 1);
            case "AUDIO" -> tokenPricing.quoteAudio(p.prompt);
            default -> tokenPricing.quoteImage(p.model, p.resolution, p.estimatedRefCount);
        };
        p.estimatedCredits = quote.tokens();
        return p;
    }

    private WorkspaceNodeController.RunCanvasToolRequest finalizeRunRequestWithRendering(
            Long projectId, PreparedRunPlan p, List<String> warnings
    ) {
        List<String> refs = new ArrayList<>(p.referenceFileRefs);
        List<String> labels = new ArrayList<>(p.referenceLabels);
        String effectivePrompt = p.prompt;
        String effectiveRatio = p.ratio;

        if (!p.upstreamTextContext.isEmpty()) {
            String snippet = p.upstreamTextContext.length() > 480 ? p.upstreamTextContext.substring(0, 480) : p.upstreamTextContext;
            String probe = snippet.substring(0, Math.min(24, snippet.length()));
            if (!effectivePrompt.contains(probe)) {
                effectivePrompt = effectivePrompt + "\n（参考设定：" + snippet + "）";
            }
        }

        // 1. 局部编辑 1:1 离屏标注图合成 + 图序方位 Prompt（对齐 canvasGraphStore.ts:4248-4336）
        if ("image.process".equals(p.toolId) && "edit".equals(p.subTool) && !p.editAnnotations.isEmpty()) {
            String spatialHint = EditAnnotationRenderer.compileEditAnnotationsSpatialHint(p.editAnnotations);
            String annotatedRef = "";
            if (!p.primaryStageRef.isEmpty() && assetStorage.exists(p.primaryStageRef)) {
                try (InputStream is = assetStorage.get(p.primaryStageRef)) {
                    byte[] srcBytes = is.readAllBytes();
                    byte[] png = EditAnnotationRenderer.renderEditAnnotationsPng(srcBytes, p.primaryStageRef, p.editAnnotations, p.editInvertMask);
                    if (png != null && png.length > 0) {
                        annotatedRef = assetStorage.put(new ByteArrayInputStream(png), "image/png", "workspace", String.valueOf(projectId));
                    } else {
                        warnings.add("局部标注底图解码失败，已降级按中文空间方位描述继续编辑");
                    }
                } catch (Exception e) {
                    log.warn("Backend Graphics2D edit annotation render failed for node {}: {}", p.nodeId, e.getMessage());
                    warnings.add("局部标注图合成失败（" + e.getMessage() + "），已按方位描述继续编辑");
                }
            }
            if (!annotatedRef.isEmpty() && !refs.contains(annotatedRef)) {
                refs.add(annotatedRef);
                labels.add(p.editInvertMask
                        ? "[反选空间遮罩参考] 保护清晰主体，仅重绘外部红色遮罩区"
                        : "[空间标注参考] 彩色涂抹/线框标定区域");
            }
            if (!refs.isEmpty()) {
                int rawBaseIdx = !p.primaryStageRef.isEmpty() ? refs.indexOf(p.primaryStageRef) : -1;
                int baseImgIdx = rawBaseIdx >= 0 ? rawBaseIdx + 1 : 1;
                int rawAnnotIdx = !annotatedRef.isEmpty() ? refs.indexOf(annotatedRef) : -1;
                int annotImgIdx = rawAnnotIdx >= 0 ? rawAnnotIdx + 1 : -1;

                List<String> extraDescs = new ArrayList<>();
                for (int i = 0; i < refs.size(); i++) {
                    int imgNo = i + 1;
                    if (imgNo == baseImgIdx || imgNo == annotImgIdx) continue;
                    String lbl = i < labels.size() ? labels.get(i).trim() : "";
                    extraDescs.add(lbl.isEmpty() ? ("图" + imgNo + "为附加参考图") : ("图" + imgNo + "为" + lbl));
                }
                String extraRefClause = extraDescs.isEmpty() ? "" : ("；" + String.join("，", extraDescs));

                if (annotImgIdx > 0) {
                    effectivePrompt = p.editInvertMask
                            ? "图" + baseImgIdx + "为干净原始底图，图" + annotImgIdx + "为反选空间遮罩参考图（未遮罩的清晰区域为需要保护的主体，外部半透明红色遮罩覆盖区域为待重绘区域）" + extraRefClause
                            + "。请严格保护图" + baseImgIdx + "中对应图" + annotImgIdx + "未遮罩的主体/区域（" + spatialHint
                            + "）的构图、形态、细节与光影完全不变，仅按以下要求重绘外部被红色遮罩覆盖的区域：" + effectivePrompt
                            + "。最终成图必须基于图" + baseImgIdx + "自然融合，严禁残留任何半透明红色遮罩、虚线框或编号文字标签。"
                            : "图" + baseImgIdx + "为干净原始底图，图" + annotImgIdx + "为仅用于标定编辑位置的参考图（其中的彩色半透明涂抹、线框、圆点与编号标签均为位置标记）" + extraRefClause
                            + "。请严格保持图" + baseImgIdx + "中未标注区域的构图、主体、背景与光影完全不变，仅按以下要求修改图" + annotImgIdx + "中标定的局部区域（" + spatialHint
                            + "）：" + effectivePrompt
                            + "。最终成图必须基于图" + baseImgIdx + "自然融合，严禁残留任何彩色涂抹色块、线框、圆点或编号文字标签。";
                } else if (!spatialHint.isEmpty()) {
                    effectivePrompt = p.editInvertMask
                            ? "图" + baseImgIdx + "为原始底图" + extraRefClause + "。请严格保护图" + baseImgIdx + "中以下主体/区域完全不变（" + spatialHint + "），仅按以下要求重绘其余外部区域：" + effectivePrompt + "。"
                            : "图" + baseImgIdx + "为原始底图" + extraRefClause + "。请严格保持图" + baseImgIdx + "其他区域的构图、主体、背景与光影完全不变，仅按以下要求修改指定局部位置（" + spatialHint + "）：" + effectivePrompt + "。";
                }
            }
        }

        // 2. 智能扩图离屏白底构图合成
        if ("image.process".equals(p.toolId) && "outpaint".equals(p.subTool) && !p.primaryStageRef.isEmpty() && assetStorage.exists(p.primaryStageRef)) {
            try (InputStream is = assetStorage.get(p.primaryStageRef)) {
                byte[] srcBytes = is.readAllBytes();
                EditAnnotationRenderer.OutpaintRenderResult rendered =
                        EditAnnotationRenderer.renderOutpaintCanvasPng(srcBytes, p.primaryStageRef, p.extra);
                if (rendered != null && rendered.pngBytes() != null) {
                    String outpaintRef = assetStorage.put(new ByteArrayInputStream(rendered.pngBytes()), "image/png", "workspace", String.valueOf(projectId));
                    refs.add(0, outpaintRef);
                    labels.add(0, "[外扩构图参考] 居中保留原图并填补白边");
                    if (rendered.ratioId() != null && !rendered.ratioId().isEmpty()
                            && !"original".equalsIgnoreCase(rendered.ratioId()) && !"custom".equalsIgnoreCase(rendered.ratioId())) {
                        effectiveRatio = rendered.ratioId();
                    }
                    if (rendered.dirHint() != null && !rendered.dirHint().isEmpty()) {
                        effectivePrompt = rendered.dirHint() + "。" + effectivePrompt;
                    }
                }
            } catch (Exception e) {
                log.warn("Outpaint canvas render failed for node {}: {}", p.nodeId, e.getMessage());
                warnings.add("扩图构图参考合成失败，已回退原图扩图");
            }
        }

        // 3. 超分 / 视频增强倍率提示
        if ("image.process".equals(p.toolId) && "upscale".equals(p.subTool)) {
            String sf = str(p.extra.get("scaleFactor"));
            if (!sf.isEmpty() && !effectivePrompt.contains(sf)) {
                effectivePrompt = effectivePrompt + "。（按 " + sf + " 倍超分精细重建纹理细节）";
            }
        } else if ("video.process".equals(p.toolId) && "enhance".equals(p.subTool)) {
            String vs = str(p.extra.get("vScale"));
            if (!vs.isEmpty() && !effectivePrompt.contains(vs)) {
                effectivePrompt = effectivePrompt + "。（视频 " + vs + " 超分防抖增强）";
            }
        }

        WorkspaceNodeController.RunCanvasToolRequest toolReq = new WorkspaceNodeController.RunCanvasToolRequest();
        toolReq.setWfNodeId(p.nodeId);
        toolReq.setToolId(p.toolId);
        toolReq.setMediaType(p.mediaType);
        toolReq.setMode(p.explicitMode);
        toolReq.setPrompt(effectivePrompt);
        toolReq.setModel(p.model);
        toolReq.setAspectRatio(effectiveRatio);
        toolReq.setResolution(p.resolution);
        toolReq.setDurationSec(p.durationSec);
        toolReq.setAudioOn(p.audioOn);
        toolReq.setHasStartFrame(p.hasStartFrame);
        toolReq.setHasEndFrame(p.hasEndFrame);
        toolReq.setHasRefVideo(p.hasRefVideo);
        toolReq.setReferenceFileRefs(refs);
        toolReq.setReferenceLabels(labels);
        toolReq.setSkillIds("AUDIO".equals(p.mediaType) ? List.of() : p.skillIds);
        toolReq.setSkipDefaultSkills(p.skipDefaultSkills);
        toolReq.setPersonalizationMuted(p.personalizationMuted);
        return toolReq;
    }

    /* ============================ 内部实现：build-timeline ============================ */

    private List<Map<String, Object>> resolveMediaNodesForTimeline(List<String> targets, String groupId, GraphIndex idx) {
        List<Map<String, Object>> out = new ArrayList<>();
        Set<String> seen = new LinkedHashSet<>();
        if (targets != null) {
            for (String t : targets) {
                ResolvedTarget rt = idx.resolve(t);
                if (rt == null) throw new BusinessException("NOT_FOUND", "未找到目标节点或分组: " + t);
                if ("NODE".equals(rt.kind) && seen.add(rt.canonicalId)) {
                    out.add(rt.node);
                } else if ("GROUP".equals(rt.kind)) {
                    for (String mid : getGroupMembers(rt.group)) {
                        Map<String, Object> mn = idx.nodeById.get(mid);
                        if (mn != null && seen.add(mid)) out.add(mn);
                    }
                }
            }
        }
        if (groupId != null && !groupId.isBlank()) {
            ResolvedTarget rt = idx.resolve(groupId);
            if (rt == null || !"GROUP".equals(rt.kind)) {
                throw new BusinessException("NOT_FOUND", "未找到目标分组: " + groupId);
            }
            for (String mid : getGroupMembers(rt.group)) {
                Map<String, Object> mn = idx.nodeById.get(mid);
                if (mn != null && seen.add(mid)) out.add(mn);
            }
        }
        return out;
    }

    private Map<String, Object> buildTimelineClip(Map<String, Object> node, GraphIndex idx, Long userId, double startSec, String clipKind) {
        String nid = str(node.get("id"));
        String shortId = idx.nodeIdToShort.get(nid);
        String ref = str(node.get("outputFileRef"));
        if (ref.isEmpty()) {
            throw new BusinessException("UPSTREAM_NOT_READY", "节点 " + shortId + "（" + str(node.get("title")) + "）尚未生成成品文件");
        }
        if (!fileController.canAccess(ref, userId)) {
            throw new BusinessException("FORBIDDEN", "无权使用素材文件: " + ref);
        }
        if (!assetStorage.exists(ref)) {
            throw new BusinessException("NOT_FOUND", "节点 " + shortId + " 的成品文件不存在: " + ref);
        }

        double durationSec = resolveMediaDurationSec(node, ref, clipKind);
        Map<String, Object> clip = new LinkedHashMap<>();
        clip.put("id", "clip_" + UUID.randomUUID().toString().replace("-", "").substring(0, 8));
        clip.put("title", str(node.get("title")).isEmpty() ? shortId : str(node.get("title")));
        clip.put("fileRef", ref);
        clip.put("url", "/api/files/" + ref);
        clip.put("kind", clipKind);
        clip.put("startSec", Math.round(startSec * 100.0) / 100.0);
        clip.put("durationSec", Math.round(durationSec * 100.0) / 100.0);
        clip.put("trimIn", 0.0);
        clip.put("trimOut", Math.round(durationSec * 100.0) / 100.0);
        clip.put("volume", 1.0);
        return clip;
    }

    private double resolveMediaDurationSec(Map<String, Object> node, String fileRef, String clipKind) {
        if ("IMAGE".equals(clipKind)) {
            return 3.0;
        }
        // 1. 优先用 JAVE2 FFmpeg 探针读取真实物理时长（直接读本地 File 避免拷贝大视频）
        try {
            Optional<Resource> resOpt = assetStorage.getResource(fileRef);
            if (resOpt.isPresent() && resOpt.get().isFile()) {
                File f = resOpt.get().getFile();
                Double probed = EditAnnotationRenderer.probeMediaDurationSec(f.toPath());
                if (probed != null && probed > 0.1) return probed;
            } else {
                try (InputStream is = assetStorage.get(fileRef)) {
                    Double probed = EditAnnotationRenderer.probeMediaDurationSec(is.readAllBytes(), fileRef);
                    if (probed != null && probed > 0.1) return probed;
                }
            }
        } catch (Exception e) {
            log.debug("Probe media duration fallback for {}: {}", fileRef, e.getMessage());
        }
        // 2. 回退节点已记录的 mediaDurationSec 或 params.durationSec
        if (node.get("mediaDurationSec") instanceof Number n && n.doubleValue() > 0.1) {
            return n.doubleValue();
        }
        Map<String, Object> params = asMap(node.get("params"));
        if (params.get("durationSec") instanceof Number n && n.doubleValue() > 0.1) {
            return n.doubleValue();
        }
        return 5.0;
    }

    /* ============================ 辅助工具方法 ============================ */

    private record FocusResolution(String focusGroupId, List<String> focusNodeIds) {}

    private FocusResolution resolveFocusFromOp(Map<String, Object> op, GraphIndex idx) {
        String focusGroupId = null;
        List<String> focusNodeIds = new ArrayList<>();
        String grpRef = firstNonEmpty(str(op.get("groupKey")), str(op.get("groupId")));
        if (!grpRef.isEmpty()) {
            ResolvedTarget rt = idx.resolve(grpRef);
            if (rt != null && "GROUP".equals(rt.kind)) focusGroupId = rt.canonicalId;
        }
        List<String> targetRefs = new ArrayList<>(extractStringList(op.get("targets")));
        String single = str(op.get("target"));
        if (!single.isEmpty()) targetRefs.add(single);
        for (String t : targetRefs) {
            ResolvedTarget rt = idx.resolve(t);
            if (rt == null) continue;
            if ("GROUP".equals(rt.kind)) focusGroupId = rt.canonicalId;
            else if ("NODE".equals(rt.kind) && !focusNodeIds.contains(rt.canonicalId)) focusNodeIds.add(rt.canonicalId);
        }
        return new FocusResolution(focusGroupId, focusNodeIds);
    }

    private void validateToolAndSubTool(String toolId, String rawSubTool) {
        if (!Set.of("image.generate", "video.generate", "image.process", "video.process", "audio.tts").contains(toolId)) {
            throw new BusinessException("INVALID", "不支持的画布节点 toolId: " + toolId);
        }
        if ("video.process".equals(toolId)) {
            String st = rawSubTool == null || rawSubTool.isBlank() ? "edit" : rawSubTool.trim().toLowerCase(Locale.ROOT);
            if (!VALID_VIDEO_PROCESS_SUBTOOLS.contains(st)) {
                throw new BusinessException("INVALID_SUBTOOL",
                        "video.process 仅开放 edit / enhance，禁止创建未接通子工具: " + st);
            }
        } else if ("image.process".equals(toolId) && rawSubTool != null && !rawSubTool.isBlank()) {
            String st = rawSubTool.trim().toLowerCase(Locale.ROOT);
            if (!VALID_IMAGE_PROCESS_SUBTOOLS.contains(st)) {
                throw new BusinessException("INVALID_SUBTOOL",
                        "不支持的 image.process 子工具: " + st + "，合法值: " + VALID_IMAGE_PROCESS_SUBTOOLS);
            }
        }
    }

    private static String resolveSubTool(String toolId, String rawSubTool) {
        if (!toolId.endsWith(".process")) return null;
        if (rawSubTool != null && !rawSubTool.isBlank()) return rawSubTool.trim().toLowerCase(Locale.ROOT);
        return "edit";
    }

    private static void applyScaleParam(String toolId, String scale, Map<String, Object> extra) {
        if (scale == null || scale.isBlank()) return;
        String clean = scale.trim().toLowerCase(Locale.ROOT);
        if ("image.process".equals(toolId)) {
            extra.put("scaleFactor", clean);
        } else if ("video.process".equals(toolId)) {
            extra.put("vScale", clean);
        }
    }

    private static String kindOfTool(String toolId) {
        if (toolId.startsWith("video.")) return "VIDEO";
        if (toolId.startsWith("audio.")) return "AUDIO";
        return "IMAGE";
    }

    private static String modalityColor(String kind) {
        return switch (kind == null ? "" : kind.toUpperCase(Locale.ROOT)) {
            case "VIDEO" -> "#4bb8a9";
            case "AUDIO" -> "#4bc068";
            case "DOCUMENT" -> "#ffffff";
            default -> "#3a82f6";
        };
    }

    private static String defaultModelOfTool(String toolId) {
        return switch (toolId) {
            case "video.generate" -> "MiniMax-H3";
            case "video.process" -> "doubao-seedance-2-5-260628";
            case "audio.tts" -> "doubao-seed-audio-1-5-261128";
            default -> "doubao-seedream-5-5-261028";
        };
    }

    private static int defaultCostOfTool(String toolId) {
        return switch (toolId) {
            case "video.generate" -> 50;
            case "video.process" -> 35;
            case "image.process" -> 20;
            default -> 10;
        };
    }

    private static String defaultTitleOfTool(String toolId, String subTool) {
        return switch (toolId) {
            case "image.generate" -> "图像生成";
            case "video.generate" -> "视频生成";
            case "audio.tts" -> "配音合成";
            case "image.process" -> switch (subTool == null ? "edit" : subTool) {
                case "outpaint" -> "智能扩图";
                case "upscale" -> "图像超分";
                case "crop" -> "画面裁切";
                case "color_grade" -> "调色";
                case "relight" -> "重打光";
                default -> "局部编辑";
            };
            case "video.process" -> "enhance".equals(subTool) ? "视频增强" : "视频编辑";
            default -> "节点";
        };
    }

    private static String inferAssetKind(String rawKind, String fileRef) {
        if (rawKind != null && !rawKind.isBlank()) {
            String k = rawKind.trim().toUpperCase(Locale.ROOT);
            if ("VIDEO".equals(k) || "AUDIO".equals(k) || "IMAGE".equals(k)) return k;
        }
        String low = fileRef.toLowerCase(Locale.ROOT);
        if (low.endsWith(".mp4") || low.endsWith(".mov") || low.endsWith(".webm") || low.endsWith(".m4v")) return "VIDEO";
        if (low.endsWith(".mp3") || low.endsWith(".wav") || low.endsWith(".m4a") || low.endsWith(".ogg")) return "AUDIO";
        return "IMAGE";
    }

    private static String defaultTitleFromFileRef(String fileRef) {
        int slash = fileRef.lastIndexOf('/');
        String name = slash >= 0 ? fileRef.substring(slash + 1) : fileRef;
        return name.isBlank() ? "上传素材" : name;
    }

    private static List<Map<String, Object>> normalizeSkillsList(Object raw) {
        List<Map<String, Object>> out = new ArrayList<>();
        if (!(raw instanceof List<?> list)) return out;
        for (Object item : list) {
            if (item instanceof Map<?, ?> m && m.get("id") != null) {
                String id = str(m.get("id"));
                if (!id.isEmpty()) {
                    out.add(new LinkedHashMap<>(Map.of("id", id, "name", str(m.get("name")).isEmpty() ? id : str(m.get("name")))));
                }
            } else if (item instanceof String s && !s.isBlank()) {
                out.add(new LinkedHashMap<>(Map.of("id", s.trim(), "name", s.trim())));
            }
        }
        return out;
    }

    private static String buildOpsSummary(String snapshotLabel, String groupLabel, int added, int updated, int deleted, int edges) {
        if (snapshotLabel != null && !snapshotLabel.isBlank()) {
            return snapshotLabel.trim();
        }
        List<String> parts = new ArrayList<>();
        if (groupLabel != null && !groupLabel.isBlank() && added > 0) {
            parts.add("新增《" + groupLabel + "》" + added + " 张卡");
        } else if (added > 0) {
            parts.add("新增 " + added + " 张卡");
        }
        if (updated > 0) parts.add("更新 " + updated + " 张卡");
        if (deleted > 0) parts.add("删除 " + deleted + " 项");
        if (edges > 0 && added == 0 && updated == 0 && deleted == 0) parts.add("更新连线");
        return parts.isEmpty() ? "画布已更新" : String.join("，", parts);
    }

    private static Map<String, Object> findNode(List<Map<String, Object>> nodes, String key, String idOrShort, Map<String, String> shortMap) {
        if (key != null && !key.isBlank()) {
            for (Map<String, Object> n : nodes) {
                if (key.equals(getExternalKey(n))) return n;
            }
        }
        if (idOrShort != null && !idOrShort.isBlank()) {
            String resolvedId = shortMap.getOrDefault(idOrShort, idOrShort);
            for (Map<String, Object> n : nodes) {
                if (resolvedId.equals(str(n.get("id"))) || idOrShort.equals(getExternalKey(n))) return n;
            }
        }
        return null;
    }

    private static Map<String, Object> findNodeById(List<Map<String, Object>> nodes, String id) {
        if (id == null || id.isBlank()) return null;
        for (Map<String, Object> n : nodes) {
            if (id.equals(str(n.get("id")))) return n;
        }
        return null;
    }

    private static Map<String, Object> findGroup(List<Map<String, Object>> groups, String key, String idOrShort, String label, Map<String, String> shortMap) {
        if (key != null && !key.isBlank()) {
            for (Map<String, Object> g : groups) {
                if (key.equals(getExternalKey(g))) return g;
            }
        }
        if (idOrShort != null && !idOrShort.isBlank()) {
            String resolvedId = shortMap.getOrDefault(idOrShort, idOrShort);
            for (Map<String, Object> g : groups) {
                if (resolvedId.equals(str(g.get("id"))) || idOrShort.equals(getExternalKey(g))) return g;
            }
        }
        if (label != null && !label.isBlank()) {
            for (Map<String, Object> g : groups) {
                if (label.equals(str(g.get("label")))) return g;
            }
        }
        return null;
    }

    private static Map<String, Object> findGroupById(List<Map<String, Object>> groups, String id) {
        if (id == null || id.isBlank()) return null;
        for (Map<String, Object> g : groups) {
            if (id.equals(str(g.get("id")))) return g;
        }
        return null;
    }

    private static String findGroupIdOfNode(List<Map<String, Object>> groups, String nodeId) {
        for (Map<String, Object> g : groups) {
            if (getGroupMembers(g).contains(nodeId)) return str(g.get("id"));
        }
        return null;
    }

    private static void moveNodeToGroup(List<Map<String, Object>> groups, String nodeId, Map<String, Object> targetGroup) {
        String targetGid = str(targetGroup.get("id"));
        for (Map<String, Object> g : groups) {
            if (targetGid.equals(str(g.get("id")))) continue;
            List<String> members = new ArrayList<>(getGroupMembers(g));
            if (members.remove(nodeId)) {
                syncGroupMembers(g, members);
            }
        }
        addMemberToGroup(targetGroup, nodeId);
    }

    private static void addMemberToGroup(Map<String, Object> grp, String nodeId) {
        if (grp == null || nodeId == null || nodeId.isBlank()) return;
        List<String> members = new ArrayList<>(getGroupMembers(grp));
        if (!members.contains(nodeId)) {
            members.add(nodeId);
            syncGroupMembers(grp, members);
        }
    }

    private static List<String> getGroupMembers(Map<String, Object> grp) {
        List<String> m = extractStringList(grp.get("memberIds"));
        if (!m.isEmpty()) return m;
        return extractStringList(grp.get("nodeIds"));
    }

    private static void syncGroupMembers(Map<String, Object> grp, List<String> members) {
        List<String> copy1 = new ArrayList<>(members);
        List<String> copy2 = new ArrayList<>(members);
        grp.put("memberIds", copy1);
        grp.put("nodeIds", copy2);
    }

    private static boolean isAnnotationId(Map<String, Object> root, String id) {
        for (Map<String, Object> a : asListOfMaps(root.get("annotations"))) {
            if (id.equals(str(a.get("id")))) return true;
        }
        return false;
    }

    private static String getExternalKey(Map<String, Object> obj) {
        Map<String, Object> meta = asMap(obj.get("agentMeta"));
        String k = str(meta.get("externalKey"));
        return k.isEmpty() ? null : k;
    }

    @SuppressWarnings("unchecked")
    private static void setExternalKey(Map<String, Object> obj, String key) {
        Map<String, Object> meta = ensureMutableMap(obj, "agentMeta");
        meta.put("externalKey", key);
    }

    @SuppressWarnings("unchecked")
    private static void removeExternalKey(Map<String, Object> obj) {
        if (obj.get("agentMeta") instanceof Map<?, ?> m) {
            ((Map<String, Object>) m).remove("externalKey");
        }
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> deepCopyMap(Map<String, Object> src) {
        try {
            return objectMapper.readValue(objectMapper.writeValueAsString(src), new TypeReference<>() {});
        } catch (Exception e) {
            return new LinkedHashMap<>(src);
        }
    }

    private String extractPrimaryTakeFileRef(WorkspaceNode wn) {
        if (wn.getTakesJson() == null || wn.getTakesJson().isBlank()) return null;
        try {
            List<Map<String, Object>> takes = objectMapper.readValue(wn.getTakesJson(), new TypeReference<>() {});
            if (takes == null || takes.isEmpty()) return null;
            Map<String, Object> picked = null;
            if (wn.getFavoriteTakeId() != null) {
                for (Map<String, Object> t : takes) {
                    if (wn.getFavoriteTakeId().equals(str(t.get("id")))) {
                        picked = t;
                        break;
                    }
                }
            }
            if (picked == null) picked = takes.get(0);
            String ref = str(picked.get("fileRef"));
            return ref.isEmpty() ? null : ref;
        } catch (Exception e) {
            return null;
        }
    }

    private Object parseJsonSafe(String json) {
        if (json == null || json.isBlank()) return null;
        try {
            return objectMapper.readValue(json, Object.class);
        } catch (Exception e) {
            return json;
        }
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> ensureMutableListOfMaps(Map<String, Object> parent, String key) {
        Object cur = parent.get(key);
        List<Map<String, Object>> out = new ArrayList<>();
        if (cur instanceof List<?> list) {
            for (Object o : list) {
                if (o instanceof Map<?, ?> m) {
                    out.add((Map<String, Object>) m);
                }
            }
        }
        parent.put(key, out);
        return out;
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> ensureMutableMap(Map<String, Object> parent, String key) {
        Object cur = parent.get(key);
        if (cur instanceof Map<?, ?> m) {
            return (Map<String, Object>) m;
        }
        Map<String, Object> fresh = new LinkedHashMap<>();
        parent.put(key, fresh);
        return fresh;
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> asListOfMaps(Object raw) {
        if (!(raw instanceof List<?> list)) return List.of();
        List<Map<String, Object>> out = new ArrayList<>();
        for (Object o : list) {
            if (o instanceof Map<?, ?> m) {
                out.add((Map<String, Object>) m);
            }
        }
        return out;
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> asMap(Object raw) {
        if (raw instanceof Map<?, ?> m) {
            return (Map<String, Object>) m;
        }
        return Map.of();
    }

    private static Map<String, Boolean> asBoolMap(Object raw) {
        Map<String, Boolean> out = new LinkedHashMap<>();
        if (raw instanceof Map<?, ?> m) {
            m.forEach((k, v) -> out.put(String.valueOf(k), Boolean.TRUE.equals(v)));
        }
        return out;
    }

    private static List<String> extractStringList(Object raw) {
        if (raw == null) return List.of();
        if (raw instanceof String s) {
            return s.isBlank() ? List.of() : List.of(s.trim());
        }
        if (raw instanceof List<?> list) {
            List<String> out = new ArrayList<>();
            for (Object item : list) {
                if (item != null) {
                    String s = String.valueOf(item).trim();
                    if (!s.isEmpty()) out.add(s);
                }
            }
            return out;
        }
        return List.of();
    }

    private static List<String> flattenTokens(List<String> raw) {
        if (raw == null) return List.of();
        List<String> out = new ArrayList<>();
        for (String item : raw) {
            if (item == null) continue;
            for (String part : item.split(",")) {
                String t = part.trim();
                if (!t.isEmpty()) out.add(t);
            }
        }
        return out;
    }

    private static String truncatePreview(String s, int maxLen) {
        if (s == null || s.isBlank()) return "";
        String oneLine = s.replaceAll("\\s+", " ").trim();
        return oneLine.length() <= maxLen ? oneLine : (oneLine.substring(0, maxLen) + "…");
    }

    private static String str(Object o) {
        return o == null ? "" : String.valueOf(o).trim();
    }

    private static String rawStr(Object o) {
        return o == null ? "" : String.valueOf(o);
    }

    private static String firstNonEmpty(String... vals) {
        for (String v : vals) {
            if (v != null && !v.isEmpty()) return v;
        }
        return "";
    }

    private static double toDouble(Object o, double fallback) {
        if (o instanceof Number n) return n.doubleValue();
        if (o == null) return fallback;
        try {
            return Double.parseDouble(String.valueOf(o).trim());
        } catch (NumberFormatException e) {
            return fallback;
        }
    }

    private static Long toNullableLong(Object o) {
        if (o instanceof Number n) return n.longValue();
        if (o == null) return null;
        try {
            return Long.parseLong(String.valueOf(o).trim());
        } catch (NumberFormatException e) {
            return null;
        }
    }
}
