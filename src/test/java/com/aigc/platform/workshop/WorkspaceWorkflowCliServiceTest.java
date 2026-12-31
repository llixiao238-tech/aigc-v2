package com.aigc.platform.workshop;

import com.aigc.platform.account.AccountController;
import com.aigc.platform.account.AccountService;
import com.aigc.platform.account.AuthInterceptor;
import com.aigc.platform.account.AuthToken;
import com.aigc.platform.account.AuthTokenRepository;
import com.aigc.platform.account.PlatformModelCatalog;
import com.aigc.platform.account.UserAccount;
import com.aigc.platform.shared.common.BusinessException;
import com.aigc.platform.shared.common.ErrorResponse;
import com.aigc.platform.shared.common.FileController;
import com.aigc.platform.shared.common.GlobalExceptionHandler;
import com.aigc.platform.shared.common.SqliteBusyRetry;
import com.aigc.platform.shared.storage.AssetStorage;
import com.aigc.platform.shared.token.TokenPricing;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.HttpServletResponse;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;

import javax.imageio.ImageIO;
import java.awt.*;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.*;
import java.util.List;
import java.util.concurrent.atomic.AtomicReference;
import java.util.concurrent.locks.ReentrantLock;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/**
 * CLI 声明式画布后端内核单元测试：
 * 覆盖 90 天 CLI 登录 Token、digest/inspect、ops 7 原语 + 恒定面积排版 + CAS + 快照防爆仓 + SSE、
 * run-nodes 读侧合并 + dryRun 计价 + Graphics2D 1:1 局部标注合成、build-timeline 与错误码契约。
 */
class WorkspaceWorkflowCliServiceTest {

    private final ObjectMapper objectMapper = new ObjectMapper();

    private static class Fixture {
        final WorkspaceWorkflowGraphRepository graphRepo = mock(WorkspaceWorkflowGraphRepository.class);
        final WorkspaceWorkflowVersionRepository versionRepo = mock(WorkspaceWorkflowVersionRepository.class);
        final WorkspaceWorkflowService workflowService = mock(WorkspaceWorkflowService.class);
        final WorkspaceNodeService nodeService = mock(WorkspaceNodeService.class);
        final WorkflowSseHub sseHub = mock(WorkflowSseHub.class);
        final ProjectRepository projectRepo = mock(ProjectRepository.class);
        final AccountService accountService = mock(AccountService.class);
        final PlatformModelCatalog catalog = new PlatformModelCatalog("", "", "", "", "", "");
        final TokenPricing pricing = new TokenPricing(10);
        final AssetStorage assetStorage = mock(AssetStorage.class);
        final FileController fileController = mock(FileController.class);
        final ObjectMapper objectMapper = new ObjectMapper();
        final SqliteBusyRetry retry = new SqliteBusyRetry();
        final TransactionTemplate tx = mock(TransactionTemplate.class);
        final AtomicReference<WorkspaceWorkflowGraph> storedGraph = new AtomicReference<>();
        final List<WorkspaceWorkflowVersion> savedVersions = new ArrayList<>();
        final WorkspaceWorkflowCliService service;

        Fixture() {
            when(tx.execute(any())).thenAnswer(inv -> {
                TransactionCallback<?> cb = inv.getArgument(0);
                return cb.doInTransaction(null);
            });
            when(workflowService.lockForProject(anyLong())).thenReturn(new ReentrantLock());
            doAnswer(inv -> {
                JsonNode root = objectMapper.readTree((String) inv.getArgument(0));
                assertTrue(root.isObject() && root.get("nodes").isArray());
                return null;
            }).when(workflowService).validateGraphJson(anyString());
            when(workflowService.countNodesInGraph(anyString())).thenAnswer(inv -> {
                JsonNode root = objectMapper.readTree((String) inv.getArgument(0));
                return root.path("nodes").size();
            });
            when(graphRepo.findByProjectId(anyLong())).thenAnswer(inv -> Optional.ofNullable(storedGraph.get()));
            when(graphRepo.save(any())).thenAnswer(inv -> {
                WorkspaceWorkflowGraph g = inv.getArgument(0);
                storedGraph.set(g);
                return g;
            });
            when(versionRepo.save(any())).thenAnswer(inv -> {
                WorkspaceWorkflowVersion v = inv.getArgument(0);
                v.setId((long) (savedVersions.size() + 100));
                savedVersions.add(v);
                return v;
            });
            when(projectRepo.findById(1L)).thenReturn(Optional.of(Project.builder()
                    .id(1L).name("赛博雨夜茶馆").aspectRatio(Project.AspectRatio.RATIO_16_9).build()));
            when(accountService.getById(10L)).thenReturn(UserAccount.builder()
                    .id(10L).username("director").role(UserAccount.Role.ADMIN).tokenBalance(5000L).build());
            when(nodeService.listOrBootstrap(1L)).thenReturn(List.of());
            when(workflowService.collectLatestNodeRuns(1L)).thenReturn(Map.of());

            this.service = new WorkspaceWorkflowCliService(
                    graphRepo, versionRepo, workflowService, nodeService, sseHub,
                    projectRepo, accountService, catalog, pricing, assetStorage, fileController,
                    objectMapper, retry, tx
            );
        }
    }

    @Test
    void cliLoginIssues90DayTokenWhileWebLoginRemains7Days() {
        AccountService accountService = mock(AccountService.class);
        AuthTokenRepository tokenRepo = mock(AuthTokenRepository.class);
        List<AuthToken> saved = new ArrayList<>();
        when(tokenRepo.save(any())).thenAnswer(inv -> {
            AuthToken t = inv.getArgument(0);
            saved.add(t);
            return t;
        });
        UserAccount user = UserAccount.builder()
                .id(7L).username("admin").role(UserAccount.Role.ADMIN).tokenBalance(2000L).build();
        when(accountService.login("admin", "secret")).thenReturn(user);

        AuthInterceptor authInterceptor = new AuthInterceptor(accountService, tokenRepo);
        AccountController controller = new AccountController(
                accountService, authInterceptor, null, null, null, null, null, null);
        HttpServletResponse resp = mock(HttpServletResponse.class);

        Map<String, Object> cliRes = controller.login(new AccountController.LoginRequest("admin", "secret", "cli"), resp);
        assertEquals(AuthInterceptor.CLI_TOKEN_TTL_SECONDS, cliRes.get("ttlSeconds"));
        assertNotNull(cliRes.get("expiresAt"));
        long cliDays = Duration.between(saved.get(0).getCreatedAt(), saved.get(0).getExpiresAt()).toDays();
        assertEquals(90L, cliDays);

        Map<String, Object> webRes = controller.login(new AccountController.LoginRequest("admin", "secret"), resp);
        assertEquals(AuthInterceptor.TOKEN_TTL_SECONDS, webRes.get("ttlSeconds"));
        long webDays = Duration.between(saved.get(1).getCreatedAt(), saved.get(1).getExpiresAt()).toDays();
        assertEquals(7L, webDays);
    }

    @Test
    void globalExceptionHandlerMaps409And402AndPreservesDetail() {
        GlobalExceptionHandler handler = new GlobalExceptionHandler();

        BusinessException conflict = new BusinessException("CONFLICT", "版本冲突", Map.of("currentVersion", 5L, "expectedVersion", 3L));
        ResponseEntity<ErrorResponse> r409 = handler.handleBusiness(conflict);
        assertEquals(HttpStatus.CONFLICT, r409.getStatusCode());
        assertEquals(Map.of("currentVersion", 5L, "expectedVersion", 3L), r409.getBody().getDetail());

        BusinessException credits = new BusinessException("INSUFFICIENT_CREDITS", "积分不足", Map.of("required", 600L, "balance", 100L));
        ResponseEntity<ErrorResponse> r402 = handler.handleBusiness(credits);
        assertEquals(HttpStatus.PAYMENT_REQUIRED, r402.getStatusCode());
        assertEquals(Map.of("required", 600L, "balance", 100L), r402.getBody().getDetail());
    }

    @Test
    void opsUpsertBlueprintTableSyncEdgesLayoutIdempotencyAndSse() throws Exception {
        Fixture f = new Fixture();

        WorkspaceWorkflowCliDtos.WorkflowOpsRequest req = new WorkspaceWorkflowCliDtos.WorkflowOpsRequest();
        req.setSnapshotLabel("铺设第1集分镜展板");
        req.setFocus(true);
        req.setOps(List.of(
                Map.of("op", "upsert_group", "key", "g_ep1", "label", "第1集·雨夜茶馆", "layout", "grid", "surface", "slate"),
                Map.of("op", "upsert_node", "key", "doc_script", "groupKey", "g_ep1", "toolId", "text.note",
                        "docKind", "doc", "title", "第1集剧本", "content", "# 第一场\n雨夜霓虹茶馆"),
                Map.of("op", "upsert_node", "key", "tbl_shots", "groupKey", "g_ep1", "toolId", "text.note",
                        "docKind", "table", "title", "分镜表",
                        "content", "| 镜号 | 画面 | 时长 |\n|---|---|---|\n| S01 | 雨夜\\|霓虹茶馆 | 5s |\n| S02 | 擦拭义手 | 5s |"),
                Map.of("op", "upsert_node", "key", "s01_img", "groupKey", "g_ep1", "toolId", "image.generate",
                        "title", "S01 首帧", "ratio", "16:9", "resolution", "2K", "prompt", "赛博雨夜茶馆"),
                Map.of("op", "upsert_node", "key", "s01_vid", "groupKey", "g_ep1", "toolId", "video.generate",
                        "title", "S01 视频", "ratio", "9:16", "resolution", "768P", "durationSec", 5, "prompt", "缓推镜头"),
                Map.of("op", "set_edges", "target", "s01_vid", "mode", "replace",
                        "inputs", List.of(Map.of("source", "s01_img", "slot", "startFrame")))
        ));

        Map<String, Object> res = f.service.applyOps(1L, 10L, req);
        assertEquals(1L, res.get("version"));
        assertNotNull(res.get("keyMap"));

        // 验证 SSE graph_updated 已广播
        ArgumentCaptor<Map<String, Object>> sseCaptor = ArgumentCaptor.forClass(Map.class);
        verify(f.sseHub).publish(eq(1L), eq("graph_updated"), sseCaptor.capture());
        assertEquals(1L, sseCaptor.getValue().get("version"));
        assertEquals("external", sseCaptor.getValue().get("source"));
        assertEquals(true, sseCaptor.getValue().get("focus"));

        // 核验持久化 JSON 完全符合前端 FlowCanvasNode / FlowCanvasGroup / WorkflowEdge 契约
        JsonNode root = objectMapper.readTree(f.storedGraph.get().getGraphJson());
        JsonNode nodes = root.path("nodes");
        assertEquals(4, nodes.size());

        // 1) text.note 必须是 type="source", kind="DOCUMENT", 无 toolId, color="#ffffff"
        JsonNode docNode = nodes.get(0);
        assertEquals("source", docNode.path("type").asText());
        assertEquals("DOCUMENT", docNode.path("kind").asText());
        assertFalse(docNode.has("toolId"));
        assertEquals("#ffffff", docNode.path("color").asText());
        assertEquals("doc_script", docNode.path("agentMeta").path("externalKey").asText());

        // 2) table 节点同步 tableData 与规范化 GFM content（保留转义 \|）
        JsonNode tblNode = nodes.get(1);
        assertEquals("table", tblNode.path("docKind").asText());
        assertEquals(3, tblNode.path("tableData").path("headers").size());
        assertEquals(2, tblNode.path("tableData").path("rows").size());
        assertEquals("雨夜|霓虹茶馆", tblNode.path("tableData").path("rows").get(0).get(1).asText());
        assertTrue(tblNode.path("content").asText().contains("雨夜\\|霓虹茶馆"));

        // 3) 媒体卡宽度按恒定面积定律 sqrt(160000 * aspect) 计算：16:9 ≈ 533，9:16 ≈ 300
        JsonNode imgNode = nodes.get(2);
        JsonNode vidNode = nodes.get(3);
        assertEquals(533, imgNode.path("w").asInt());
        assertEquals(300, vidNode.path("w").asInt());

        // 4) 连线双写 edges[] 与 target.params.inputs.startFrame
        assertEquals(1, root.path("edges").size());
        assertEquals(imgNode.path("id").asText(), vidNode.path("params").path("inputs").path("startFrame").get(0).asText());

        // 5) 分组双写非空 nodeIds 与 memberIds
        JsonNode grp = root.path("groups").get(0);
        assertEquals(4, grp.path("nodeIds").size());
        assertEquals(4, grp.path("memberIds").size());
        assertEquals("g_ep1", grp.path("agentMeta").path("externalKey").asText());

        // 6) 原地幂等更新不改坐标，并自动落 EXTERNAL_AGENT 快照
        int origImgX = imgNode.path("x").asInt();
        int origImgY = imgNode.path("y").asInt();
        WorkspaceWorkflowCliDtos.WorkflowOpsRequest updateReq = new WorkspaceWorkflowCliDtos.WorkflowOpsRequest();
        updateReq.setExpectedVersion(1L);
        updateReq.setSnapshotLabel("微调提示词");
        updateReq.setOps(List.of(
                Map.of("op", "upsert_node", "key", "s01_img",
                        "promptEdits", List.of(Map.of("oldText", "雨夜", "newText", "暴雨霓虹")))
        ));
        Map<String, Object> res2 = f.service.applyOps(1L, 10L, updateReq);
        assertEquals(2L, res2.get("version"));
        assertNotNull(res2.get("snapshotId"));
        assertEquals(1, f.savedVersions.size());
        assertEquals("EXTERNAL_AGENT", f.savedVersions.get(0).getTriggerType());

        JsonNode root2 = objectMapper.readTree(f.storedGraph.get().getGraphJson());
        JsonNode imgNode2 = root2.path("nodes").get(2);
        assertEquals(origImgX, imgNode2.path("x").asInt());
        assertEquals(origImgY, imgNode2.path("y").asInt());
        assertEquals("赛博暴雨霓虹茶馆", imgNode2.path("params").path("prompt").asText());

        // 7) 过时 expectedVersion 触发 409 CONFLICT（detail 携带 currentVersion/expectedVersion）
        WorkspaceWorkflowCliDtos.WorkflowOpsRequest staleReq = new WorkspaceWorkflowCliDtos.WorkflowOpsRequest();
        staleReq.setExpectedVersion(1L);
        staleReq.setOps(List.of(Map.of("op", "upsert_node", "key", "s01_img", "title", "冲突测试")));
        BusinessException conflictEx = assertThrows(BusinessException.class, () -> f.service.applyOps(1L, 10L, staleReq));
        assertEquals("CONFLICT", conflictEx.getCode());
        assertEquals(Map.of("currentVersion", 2L, "expectedVersion", 1L), conflictEx.getDetail());
    }

    @Test
    void opsEnforcesAntiRegressionRedlinesAndPureFocusHint() {
        Fixture f = new Fixture();

        // 1) video.process 拒绝未接通子工具 lipsync / character_drive / crop
        WorkspaceWorkflowCliDtos.WorkflowOpsRequest badSub = new WorkspaceWorkflowCliDtos.WorkflowOpsRequest();
        badSub.setOps(List.of(Map.of("op", "upsert_node", "key", "v1", "toolId", "video.process", "subTool", "lipsync")));
        BusinessException subEx = assertThrows(BusinessException.class, () -> f.service.applyOps(1L, 10L, badSub));
        assertEquals("INVALID_SUBTOOL", subEx.getCode());

        // 2) 合法建两个节点后，测试槽位拒绝 "audio" 与防环检测
        WorkspaceWorkflowCliDtos.WorkflowOpsRequest init = new WorkspaceWorkflowCliDtos.WorkflowOpsRequest();
        init.setOps(List.of(
                Map.of("op", "upsert_node", "key", "a", "toolId", "image.generate", "prompt", "p1"),
                Map.of("op", "upsert_node", "key", "b", "toolId", "video.generate", "prompt", "p2")
        ));
        f.service.applyOps(1L, 10L, init);

        WorkspaceWorkflowCliDtos.WorkflowOpsRequest badSlot = new WorkspaceWorkflowCliDtos.WorkflowOpsRequest();
        badSlot.setOps(List.of(Map.of("op", "set_edges", "target", "b", "inputs",
                List.of(Map.of("source", "a", "slot", "audio")))));
        BusinessException slotEx = assertThrows(BusinessException.class, () -> f.service.applyOps(1L, 10L, badSlot));
        assertEquals("INVALID_SLOT", slotEx.getCode());
        assertTrue(slotEx.getMessage().contains("refAudio"));

        WorkspaceWorkflowCliDtos.WorkflowOpsRequest selfLoop = new WorkspaceWorkflowCliDtos.WorkflowOpsRequest();
        selfLoop.setOps(List.of(Map.of("op", "set_edges", "target", "a", "inputs",
                List.of(Map.of("source", "a", "slot", "refImage")))));
        BusinessException cycleEx = assertThrows(BusinessException.class, () -> f.service.applyOps(1L, 10L, selfLoop));
        assertEquals("CYCLE_DETECTED", cycleEx.getCode());

        // 3) 纯 focus_hint 不写 DB、不递增版本、只发 focus_hint SSE
        reset(f.sseHub);
        WorkspaceWorkflowCliDtos.WorkflowOpsRequest focusOnly = new WorkspaceWorkflowCliDtos.WorkflowOpsRequest();
        focusOnly.setOps(List.of(Map.of("op", "focus_hint", "target", "a", "summary", "请涂抹右手区域")));
        Map<String, Object> focusRes = f.service.applyOps(1L, 10L, focusOnly);
        assertEquals(false, focusRes.get("graphChanged"));
        assertEquals(1L, focusRes.get("version"));
        verify(f.sseHub).publish(eq(1L), eq("focus_hint"), argThat(p -> "external".equals(p.get("source"))));
        verify(f.sseHub, never()).publish(anyLong(), eq("graph_updated"), any());
    }

    @Test
    void digestAndInspectMergeReadSideNodeRunsAndResolveAllAddressForms() {
        Fixture f = new Fixture();

        WorkspaceWorkflowCliDtos.WorkflowOpsRequest init = new WorkspaceWorkflowCliDtos.WorkflowOpsRequest();
        init.setOps(List.of(
                Map.of("op", "upsert_group", "key", "g_main", "label", "主角板"),
                Map.of("op", "upsert_node", "key", "hero", "groupKey", "g_main", "toolId", "image.generate",
                        "title", "主角定妆", "prompt", "赛博侦探风衣造型")
        ));
        Map<String, Object> opsRes = f.service.applyOps(1L, 10L, init);
        @SuppressWarnings("unchecked")
        String heroId = (String) ((Map<String, Object>) ((Map<String, Object>) opsRes.get("keyMap")).get("hero")).get("id");

        // 模拟 generation_job 已完成（但 graph_json 未被覆写）
        when(f.workflowService.collectLatestNodeRuns(1L)).thenReturn(Map.of(
                heroId, Map.of(
                        "jobId", 88L,
                        "status", "done",
                        "outputFileRef", "generated/88/hero.png",
                        "outputUrl", "/api/files/generated/88/hero.png",
                        "cost", 280
                )
        ));
        WorkspaceNode vaultDoc = WorkspaceNode.builder()
                .id(501L).projectId(1L).nodeType(WorkspaceNode.NodeType.DOCUMENT)
                .mediaKind(WorkspaceNode.MediaKind.NONE).title("世界观总纲")
                .contentJson("{\"markdown\":\"2099雨夜\"}").build();
        WorkspaceNode editNode = WorkspaceNode.builder()
                .id(601L).projectId(1L).nodeType(WorkspaceNode.NodeType.EDIT)
                .mediaKind(WorkspaceNode.MediaKind.VIDEO).title("粗剪 v1")
                .contentJson("{\"aspectRatio\":\"16:9\",\"fps\":24,\"tracks\":[{\"id\":\"track-v1\",\"type\":\"VIDEO\",\"clips\":[{\"startSec\":0,\"durationSec\":5.0}]}]}")
                .build();
        when(f.nodeService.listOrBootstrap(1L)).thenReturn(List.of(vaultDoc, editNode));

        Map<String, Object> digest = f.service.getDigest(1L, 10L);
        assertEquals(5000L, digest.get("credits"));
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> digestNodes = (List<Map<String, Object>>) digest.get("nodes");
        assertEquals(1, digestNodes.size());
        assertEquals("#1", digestNodes.get(0).get("shortId"));
        assertEquals("done", digestNodes.get(0).get("status"));
        assertEquals("generated/88/hero.png", digestNodes.get(0).get("outputFileRef"));
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> edits = (List<Map<String, Object>>) digest.get("edits");
        assertEquals(1, edits.size());
        assertEquals(601L, edits.get(0).get("editId"));

        // inspect 支持同时解析 #1, g1, m1 及不存在项
        Map<String, Object> inspected = f.service.inspect(1L, 10L, List.of("#1,g1,m1,missing_x"));
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> items = (List<Map<String, Object>>) inspected.get("items");
        assertEquals(3, items.size());
        assertEquals(List.of("missing_x"), inspected.get("notFound"));
    }

    @Test
    void runNodesDryRunPricingUpstreamGuardAndGraphics2DEditAnnotationComposite() throws Exception {
        Fixture f = new Fixture();

        // 准备一张真实内存 PNG 作为底图
        BufferedImage sample = new BufferedImage(320, 180, BufferedImage.TYPE_INT_RGB);
        Graphics2D g2 = sample.createGraphics();
        g2.setColor(new Color(20, 40, 80));
        g2.fillRect(0, 0, 320, 180);
        g2.dispose();
        ByteArrayOutputStream pngOut = new ByteArrayOutputStream();
        ImageIO.write(sample, "png", pngOut);
        byte[] samplePngBytes = pngOut.toByteArray();

        // 建 3 个节点：#1 生图，#2 局部编辑（带涂抹与反选），#3 生视频（连 #1 为 startFrame）
        WorkspaceWorkflowCliDtos.WorkflowOpsRequest init = new WorkspaceWorkflowCliDtos.WorkflowOpsRequest();
        init.setOps(List.of(
                Map.of("op", "upsert_node", "key", "base_img", "toolId", "image.generate",
                        "title", "底图", "model", "doubao-seedream-5-5-261028", "resolution", "2K", "prompt", "茶馆外景"),
                Map.of("op", "upsert_node", "key", "edit_hand", "toolId", "image.process", "subTool", "edit",
                        "title", "修手部", "model", "doubao-seedream-5-5-261028", "resolution", "2K",
                        "prompt", "修复右手五指自然握杯",
                        "extra", Map.of(
                                "editInvertMask", true,
                                "annotations", List.of(
                                        Map.of("id", "a1", "kind", "brush", "index", 1, "color", "#3b82f6", "stroke", 6.0,
                                                "points", List.of(Map.of("x", 40, "y", 50), Map.of("x", 50, "y", 55), Map.of("x", 60, "y", 52))),
                                        Map.of("id", "a2", "kind", "box", "index", 2, "color", "#f97316", "x", 20, "y", 20, "w", 15, "h", 15)
                                )
                        )),
                Map.of("op", "upsert_node", "key", "vid_shot", "toolId", "video.generate",
                        "title", "镜1视频", "resolution", "768P", "durationSec", 5, "prompt", "雨滴轻落"),
                Map.of("op", "set_edges", "target", "edit_hand", "inputs", List.of(Map.of("source", "base_img", "slot", "baseImage"))),
                Map.of("op", "set_edges", "target", "vid_shot", "inputs", List.of(Map.of("source", "base_img", "slot", "startFrame")))
        ));
        Map<String, Object> initRes = f.service.applyOps(1L, 10L, init);
        @SuppressWarnings("unchecked")
        Map<String, Map<String, Object>> keyMap = (Map<String, Map<String, Object>>) initRes.get("keyMap");
        String baseImgId = (String) keyMap.get("base_img").get("id");

        // 1) 上游 base_img 尚未出图时：dryRun 报 ready=false + blockers，实跑抛 UPSTREAM_NOT_READY
        WorkspaceWorkflowCliDtos.RunNodesRequest dryBefore = new WorkspaceWorkflowCliDtos.RunNodesRequest();
        dryBefore.setTargets(List.of("edit_hand"));
        dryBefore.setDryRun(true);
        Map<String, Object> dryRes1 = f.service.runNodes(1L, 10L, dryBefore);
        assertEquals(false, dryRes1.get("sufficient"));
        assertFalse(((List<?>) dryRes1.get("blockers")).isEmpty());

        WorkspaceWorkflowCliDtos.RunNodesRequest runBefore = new WorkspaceWorkflowCliDtos.RunNodesRequest();
        runBefore.setTargets(List.of("edit_hand"));
        runBefore.setDryRun(false);
        BusinessException upEx = assertThrows(BusinessException.class, () -> f.service.runNodes(1L, 10L, runBefore));
        assertEquals("UPSTREAM_NOT_READY", upEx.getCode());

        // 2) 上游 base_img 在 generation_job 读侧完成 -> 无需回写 graph_json，dryRun 与实跑全部贯通
        String baseRef = "generated/11/base.png";
        when(f.workflowService.collectLatestNodeRuns(1L)).thenReturn(Map.of(
                baseImgId, Map.of("jobId", 11L, "status", "done", "outputFileRef", baseRef, "outputUrl", "/api/files/" + baseRef)
        ));
        when(f.assetStorage.exists(baseRef)).thenReturn(true);
        when(f.assetStorage.get(baseRef)).thenAnswer(inv -> new ByteArrayInputStream(samplePngBytes));

        AtomicReference<byte[]> uploadedAnnotatedPng = new AtomicReference<>();
        when(f.assetStorage.put(any(InputStream.class), eq("image/png"), eq("workspace"), eq("1"))).thenAnswer(inv -> {
            InputStream is = inv.getArgument(0);
            uploadedAnnotatedPng.set(is.readAllBytes());
            return "workspace/1/annot-123.png";
        });
        when(f.workflowService.runCanvasToolNode(eq(1L), eq(10L), any())).thenAnswer(inv -> {
            WorkspaceNodeController.RunCanvasToolRequest r = inv.getArgument(2);
            return Map.of("jobId", 901L, "status", "PENDING", "wfNodeId", r.getWfNodeId(), "mode", "reference");
        });

        // dryRun 计价：Seedream 5.5 2K 基础 28 + 2张参考图(原底图+合成标注图)*6 = 40供应商分 = 400平台积分；视频 768P*5s = 500 平台积分，合计 900
        WorkspaceWorkflowCliDtos.RunNodesRequest dryAll = new WorkspaceWorkflowCliDtos.RunNodesRequest();
        dryAll.setTargets(List.of("edit_hand", "vid_shot"));
        dryAll.setDryRun(true);
        Map<String, Object> dryRes2 = f.service.runNodes(1L, 10L, dryAll);
        assertEquals(true, dryRes2.get("sufficient"));
        assertEquals(900L, dryRes2.get("totalCredits"));

        // 真实提交：校验 Graphics2D 合成出合法 PNG 且 Prompt 含反选遮罩与图序声明
        WorkspaceWorkflowCliDtos.RunNodesRequest execReq = new WorkspaceWorkflowCliDtos.RunNodesRequest();
        execReq.setTargets(List.of("edit_hand", "vid_shot"));
        execReq.setDryRun(false);
        Map<String, Object> execRes = f.service.runNodes(1L, 10L, execReq);
        assertEquals(false, execRes.get("dryRun"));
        assertEquals(2, ((List<?>) execRes.get("submitted")).size());

        // 校验离屏合成 PNG 合法且尺寸匹配原图
        assertNotNull(uploadedAnnotatedPng.get());
        BufferedImage rendered = ImageIO.read(new ByteArrayInputStream(uploadedAnnotatedPng.get()));
        assertNotNull(rendered);
        assertEquals(320, rendered.getWidth());
        assertEquals(180, rendered.getHeight());

        ArgumentCaptor<WorkspaceNodeController.RunCanvasToolRequest> runCaptor =
                ArgumentCaptor.forClass(WorkspaceNodeController.RunCanvasToolRequest.class);
        verify(f.workflowService, times(2)).runCanvasToolNode(eq(1L), eq(10L), runCaptor.capture());

        WorkspaceNodeController.RunCanvasToolRequest editCall = runCaptor.getAllValues().get(0);
        assertEquals(List.of(baseRef, "workspace/1/annot-123.png"), editCall.getReferenceFileRefs());
        assertTrue(editCall.getPrompt().contains("图1为干净原始底图"));
        assertTrue(editCall.getPrompt().contains("反选空间遮罩参考图"));
        assertTrue(editCall.getPrompt().contains("[区域1]"));
        assertTrue(editCall.getPrompt().contains("[框2]"));

        WorkspaceNodeController.RunCanvasToolRequest vidCall = runCaptor.getAllValues().get(1);
        assertEquals(Boolean.TRUE, vidCall.getHasStartFrame());
        assertEquals(List.of(baseRef), vidCall.getReferenceFileRefs());
    }

    @Test
    void buildTimelineRoutesVideoAndAudioTracksAndCreatesEditNode() throws Exception {
        Fixture f = new Fixture();

        WorkspaceWorkflowCliDtos.WorkflowOpsRequest init = new WorkspaceWorkflowCliDtos.WorkflowOpsRequest();
        init.setOps(List.of(
                Map.of("op", "upsert_group", "key", "g_shots", "label", "成品分镜"),
                Map.of("op", "upsert_node", "key", "v1", "groupKey", "g_shots", "toolId", "video.generate",
                        "title", "镜1", "durationSec", 5, "prompt", "p1"),
                Map.of("op", "upsert_node", "key", "a1", "groupKey", "g_shots", "toolId", "audio.tts",
                        "title", "旁白1", "prompt", "霓虹雨夜茶馆的秘密")
        ));
        Map<String, Object> initRes = f.service.applyOps(1L, 10L, init);
        @SuppressWarnings("unchecked")
        Map<String, Map<String, Object>> keyMap = (Map<String, Map<String, Object>>) initRes.get("keyMap");
        String v1Id = (String) keyMap.get("v1").get("id");
        String a1Id = (String) keyMap.get("a1").get("id");

        when(f.workflowService.collectLatestNodeRuns(1L)).thenReturn(Map.of(
                v1Id, Map.of("jobId", 21L, "status", "done", "outputFileRef", "generated/21/s1.mp4", "outputUrl", "/api/files/generated/21/s1.mp4"),
                a1Id, Map.of("jobId", 22L, "status", "done", "outputFileRef", "generated/22/vo1.mp3", "outputUrl", "/api/files/generated/22/vo1.mp3")
        ));
        when(f.fileController.canAccess(anyString(), eq(10L))).thenReturn(true);
        when(f.assetStorage.exists(anyString())).thenReturn(true);
        when(f.assetStorage.getResource(anyString())).thenReturn(Optional.empty());
        when(f.assetStorage.get(anyString())).thenAnswer(inv -> new ByteArrayInputStream(new byte[0]));

        ArgumentCaptor<WorkspaceNodeController.CreateNodeRequest> createCaptor =
                ArgumentCaptor.forClass(WorkspaceNodeController.CreateNodeRequest.class);
        when(f.nodeService.createNode(eq(1L), createCaptor.capture())).thenAnswer(inv -> WorkspaceNode.builder()
                .id(777L).projectId(1L).nodeType(WorkspaceNode.NodeType.EDIT)
                .title(createCaptor.getValue().getTitle()).contentJson(createCaptor.getValue().getContentJson()).build());

        WorkspaceWorkflowCliDtos.BuildTimelineRequest tlReq = new WorkspaceWorkflowCliDtos.BuildTimelineRequest();
        tlReq.setTitle("赛博茶馆成片 v1");
        tlReq.setGroupId("g_shots");
        tlReq.setAspectRatio("16:9");
        tlReq.setFps(24);

        Map<String, Object> tlRes = f.service.buildTimeline(1L, 10L, tlReq);
        assertEquals(777L, tlRes.get("editId"));
        assertEquals(1, tlRes.get("clipCount"));
        assertEquals(1, tlRes.get("audioClipCount"));
        assertEquals(5.0, tlRes.get("totalDurationSec"));

        WorkspaceNodeController.CreateNodeRequest createdReq = createCaptor.getValue();
        assertEquals(WorkspaceNode.NodeType.EDIT, createdReq.getNodeType());
        JsonNode tlJson = objectMapper.readTree(createdReq.getContentJson());
        assertEquals("generated/21/s1.mp4", tlJson.path("tracks").get(0).path("clips").get(0).path("fileRef").asText());
        assertEquals("generated/22/vo1.mp3", tlJson.path("tracks").get(1).path("clips").get(0).path("fileRef").asText());
    }

    @Test
    void opsKeepOldCompareAttachAssetDeleteCascadePreserveRootFieldsAndCropCreditGuards() throws Exception {
        Fixture f = new Fixture();

        // 预置带 cam / annotations / collapsedGroups / 自定义字段的图
        f.storedGraph.set(WorkspaceWorkflowGraph.builder()
                .projectId(1L)
                .version(3L)
                .graphJson("{\"nodes\":[],\"edges\":[],\"groups\":[],\"annotations\":[{\"id\":\"ann_1\",\"kind\":\"text\",\"x\":10,\"y\":10,\"w\":120,\"text\":\"keep\"}],\"cam\":{\"x\":88,\"y\":-42,\"scale\":0.75},\"collapsedGroups\":{},\"globalSpecInject\":true}")
                .build());

        when(f.fileController.canAccess("workspace/1/ref.png", 10L)).thenReturn(true);
        when(f.assetStorage.exists("workspace/1/ref.png")).thenReturn(true);

        WorkspaceWorkflowCliDtos.WorkflowOpsRequest req = new WorkspaceWorkflowCliDtos.WorkflowOpsRequest();
        req.setExpectedVersion(3L);
        req.setOps(List.of(
                Map.of("op", "upsert_group", "key", "g_a", "label", "展板A"),
                Map.of("op", "upsert_node", "key", "n_img", "groupKey", "g_a", "toolId", "image.generate",
                        "title", "图卡", "prompt", "旧词"),
                Map.of("op", "attach_asset", "key", "a_ref", "groupKey", "g_a",
                        "fileRef", "workspace/1/ref.png", "title", "参考底图",
                        "connect", List.of(Map.of("target", "n_img", "slot", "refImage"))),
                Map.of("op", "upsert_node", "key", "n_crop", "toolId", "image.process", "subTool", "crop", "title", "本地裁切")
        ));
        f.service.applyOps(1L, 10L, req);

        // 验证 cam / annotations / globalSpecInject 100% 透传保留
        JsonNode r1 = objectMapper.readTree(f.storedGraph.get().getGraphJson());
        assertEquals(88, r1.path("cam").path("x").asInt());
        assertEquals("ann_1", r1.path("annotations").get(0).path("id").asText());
        assertTrue(r1.path("globalSpecInject").asBoolean());
        assertEquals(1, r1.path("edges").size());

        // keepOldCompare 克隆旧卡到左侧且不抢占 externalKey
        WorkspaceWorkflowCliDtos.WorkflowOpsRequest cmpReq = new WorkspaceWorkflowCliDtos.WorkflowOpsRequest();
        cmpReq.setExpectedVersion(4L);
        cmpReq.setCreateSnapshot(false);
        cmpReq.setOps(List.of(
                Map.of("op", "upsert_node", "key", "n_img", "prompt", "新词", "keepOldCompare", true)
        ));
        Map<String, Object> cmpRes = f.service.applyOps(1L, 10L, cmpReq);
        assertNull(cmpRes.get("snapshotId"));
        JsonNode r2 = objectMapper.readTree(f.storedGraph.get().getGraphJson());
        assertEquals(4, r2.path("nodes").size());
        long oldCount = 0;
        for (JsonNode n : r2.path("nodes")) {
            if (n.path("isCompareOld").asBoolean()) {
                oldCount++;
                assertTrue(n.path("agentMeta").path("externalKey").isMissingNode());
            }
        }
        assertEquals(1, oldCount);

        // image.process(crop) 诚实拒跑
        WorkspaceWorkflowCliDtos.RunNodesRequest cropDry = new WorkspaceWorkflowCliDtos.RunNodesRequest();
        cropDry.setTargets(List.of("n_crop"));
        cropDry.setDryRun(true);
        Map<String, Object> cropRes = f.service.runNodes(1L, 10L, cropDry);
        assertEquals(false, cropRes.get("sufficient"));
        assertTrue(String.valueOf(((Map<?, ?>) ((List<?>) cropRes.get("blockers")).get(0)).get("reason")).contains("裁切"));

        // 积分不足抛 402 INSUFFICIENT_CREDITS
        when(f.accountService.getById(10L)).thenReturn(UserAccount.builder()
                .id(10L).username("poor").role(UserAccount.Role.STUDENT).tokenBalance(10L).build());
        WorkspaceWorkflowCliDtos.RunNodesRequest poorRun = new WorkspaceWorkflowCliDtos.RunNodesRequest();
        poorRun.setTargets(List.of("n_img"));
        poorRun.setDryRun(false);
        BusinessException creditEx = assertThrows(BusinessException.class, () -> f.service.runNodes(1L, 10L, poorRun));
        assertEquals("INSUFFICIENT_CREDITS", creditEx.getCode());

        // delete_nodes 级联删连线并自动清理空分组
        WorkspaceWorkflowCliDtos.WorkflowOpsRequest delReq = new WorkspaceWorkflowCliDtos.WorkflowOpsRequest();
        delReq.setOps(List.of(Map.of("op", "delete_nodes", "targets", List.of("g_a"), "deleteMembers", true)));
        f.service.applyOps(1L, 10L, delReq);
        JsonNode r3 = objectMapper.readTree(f.storedGraph.get().getGraphJson());
        assertEquals(0, r3.path("groups").size());
        assertEquals(0, r3.path("edges").size());
        assertEquals(1, r3.path("nodes").size()); // 仅剩未入组的 n_crop
    }
}
