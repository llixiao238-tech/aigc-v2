package com.aigc.platform.flow;

import com.aigc.platform.account.PlatformModelCatalog;
import com.aigc.platform.account.RoleGuard;
import com.aigc.platform.agent.AgentLlmClient;
import com.aigc.platform.agent.VisualReferenceVlmService;
import com.aigc.platform.agent.WorkspaceGenerateAudioJobHandler;
import com.aigc.platform.personalization.PersonalizationContextService;
import com.aigc.platform.personalization.PersonalizationDtos;
import com.aigc.platform.shared.common.BusinessException;
import com.aigc.platform.shared.common.ErrorResponse;
import com.aigc.platform.shared.common.FileController;
import com.aigc.platform.shared.common.GlobalExceptionHandler;
import com.aigc.platform.shared.model.ApiKeyResolver;
import com.aigc.platform.shared.storage.AssetStorage;
import com.aigc.platform.shared.task.GenerationJob;
import com.aigc.platform.shared.task.GenerationJobRepository;
import com.aigc.platform.shared.task.JobStatus;
import com.aigc.platform.shared.task.JobSubmissionGuard;
import com.aigc.platform.shared.task.JobType;
import com.aigc.platform.skills.SkillLibraryRepository;
import com.aigc.platform.workshop.AssetRepository;
import com.aigc.platform.workshop.ProjectAccessGuard;
import com.aigc.platform.workshop.WorkflowSseHub;
import com.aigc.platform.workshop.WorkspaceNode;
import com.aigc.platform.workshop.WorkspaceNodeController;
import com.aigc.platform.workshop.WorkspaceNodeRepository;
import com.aigc.platform.workshop.WorkspaceNodeService;
import com.aigc.platform.workshop.WorkspaceWorkflowGraph;
import com.aigc.platform.workshop.WorkspaceWorkflowGraphRepository;
import com.aigc.platform.workshop.WorkspaceWorkflowService;
import com.aigc.platform.workshop.WorkspaceWorkflowVersion;
import com.aigc.platform.workshop.WorkspaceWorkflowVersionRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.apache.catalina.connector.ClientAbortException;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.context.request.async.AsyncRequestNotUsableException;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;
import org.springframework.web.socket.WebSocketSession;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicReference;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/**
 * Flow 后端核心底座回归测试（覆盖 Batch 1.5 单一主脑架构收束契约）：
 * 1. 同项目多画布节点真并行提交（WF_NODE 细粒度查重）与同节点防重复点击
 * 2. workspace_workflow_graph CAS 乐观锁防覆盖 + 历史快照恢复
 * 3. FileController 默认拒绝与 workspace/{projectId} 隔离
 * 4. FlowToolSchemas 16 正交工具契约 + ToolSpec 单一元数据真源 + content_edits + 解耦 say
 * 5. FlowVoiceController SSE 异常帧收敛 + /analyze-image 缺失/坏图显式 422 错误态
 * 6. 字幕截断无伪问号 & 表格竖线/列表前缀清理 + PlatformModelCatalog 中文名去回声
 * 7. sessionMemory 静态前缀位（置于 recentTurns 前）与幽灵 autonomyMode 清理 + thinkingBudget 动态解析
 */
class FlowCanvasBackendRefactorTest {

    private final ObjectMapper objectMapper = new ObjectMapper();

    @Test
    void parallelCanvasNodesAllowedWhileSameWfNodeRejected() {
        GenerationJobRepository repo = mock(GenerationJobRepository.class);
        PlatformModelCatalog catalog = mock(PlatformModelCatalog.class);
        when(catalog.isDisabled(any())).thenReturn(false);
        when(repo.countActiveByUser(1L)).thenReturn(2L);
        GenerationJob activeA = GenerationJob.builder().id(101L).wfNodeId("nodeA").status(JobStatus.RUNNING).build();
        when(repo.findActiveByTypeAndWfNode(JobType.WORKSPACE_GENERATE_IMAGE, "WF_NODE", 10L, "nodeA"))
                .thenReturn(List.of(activeA));
        when(repo.findActiveByTypeAndWfNode(JobType.WORKSPACE_GENERATE_IMAGE, "WF_NODE", 10L, "nodeB"))
                .thenReturn(List.of());
        when(repo.findActiveByTypeAndWfNode(JobType.WORKSPACE_GENERATE_IMAGE, "WF_NODE", 10L, "nodeC"))
                .thenReturn(List.of());

        JobSubmissionGuard guard = new JobSubmissionGuard(repo, objectMapper, catalog);

        GenerationJob jobB = GenerationJob.builder()
                .userId(1L).type(JobType.WORKSPACE_GENERATE_IMAGE)
                .targetType("WF_NODE").targetId(10L).wfNodeId("nodeB")
                .input("{\"model\":\"doubao-seedream-5-5-261028\"}").build();
        GenerationJob jobC = GenerationJob.builder()
                .userId(1L).type(JobType.WORKSPACE_GENERATE_IMAGE)
                .targetType("WF_NODE").targetId(10L).wfNodeId("nodeC")
                .input("{\"model\":\"doubao-seedream-5-5-261028\"}").build();
        GenerationJob dupA = GenerationJob.builder()
                .userId(1L).type(JobType.WORKSPACE_GENERATE_IMAGE)
                .targetType("WF_NODE").targetId(10L).wfNodeId("nodeA")
                .input("{\"model\":\"doubao-seedream-5-5-261028\"}").build();

        assertDoesNotThrow(() -> guard.assertSubmittable(jobB));
        assertDoesNotThrow(() -> guard.assertSubmittable(jobC));
        BusinessException ex = assertThrows(BusinessException.class, () -> guard.assertSubmittable(dupA));
        assertEquals("JOB_ALREADY_RUNNING", ex.getCode());
    }

    @Test
    void workflowGraphCasVersionDetectsConflictAndRestoresSnapshot() {
        WorkspaceWorkflowGraphRepository graphRepo = mock(WorkspaceWorkflowGraphRepository.class);
        WorkspaceWorkflowVersionRepository verRepo = mock(WorkspaceWorkflowVersionRepository.class);
        WorkflowSseHub sseHub = mock(WorkflowSseHub.class);
        TransactionTemplate tx = mock(TransactionTemplate.class);
        when(tx.execute(any())).thenAnswer(inv -> {
            TransactionCallback<?> cb = inv.getArgument(0);
            return cb.doInTransaction(null);
        });
        com.aigc.platform.shared.common.SqliteBusyRetry retry = new com.aigc.platform.shared.common.SqliteBusyRetry();

        AtomicReference<WorkspaceWorkflowGraph> stored = new AtomicReference<>(
                WorkspaceWorkflowGraph.builder()
                        .id(1L).projectId(42L)
                        .graphJson("{\"nodes\":[{\"id\":\"n1\"}]}")
                        .version(3L)
                        .updatedAt(LocalDateTime.now())
                        .build()
        );
        when(graphRepo.findByProjectId(42L)).thenAnswer(i -> Optional.ofNullable(stored.get()));
        when(graphRepo.save(any())).thenAnswer(i -> {
            WorkspaceWorkflowGraph g = i.getArgument(0);
            stored.set(g);
            return g;
        });

        WorkspaceWorkflowVersion snapV1 = WorkspaceWorkflowVersion.builder()
                .id(9L).projectId(42L).versionNo(1L).label("初版")
                .triggerType("MANUAL").graphJson("{\"nodes\":[]}")
                .nodeCount(0).createdAt(LocalDateTime.now())
                .build();
        when(verRepo.findByIdAndProjectId(9L, 42L)).thenReturn(Optional.of(snapV1));
        when(verRepo.save(any())).thenAnswer(i -> {
            WorkspaceWorkflowVersion v = i.getArgument(0);
            v.setId(10L);
            return v;
        });
        when(verRepo.findByProjectIdOrderByCreatedAtDescIdDesc(42L)).thenReturn(List.of(snapV1));
        GenerationJobRepository jobRepo = mock(GenerationJobRepository.class);
        when(jobRepo.findTop120ByTargetTypeAndTargetIdOrderByCreatedAtDescIdDesc(any(), any())).thenReturn(List.of());

        WorkspaceWorkflowService svc = new WorkspaceWorkflowService(
                graphRepo, verRepo, sseHub,
                mock(WorkspaceNodeRepository.class), mock(WorkspaceNodeService.class),
                mock(AssetRepository.class), mock(AssetStorage.class),
                jobRepo, mock(JobSubmissionGuard.class),
                objectMapper, retry, tx,
                mock(AgentLlmClient.class), mock(SkillLibraryRepository.class),
                mock(PersonalizationContextService.class), mock(FileController.class)
        );

        BusinessException conflict = assertThrows(BusinessException.class,
                () -> svc.saveGraph(42L, "{\"nodes\":[{\"id\":\"stale\"}]}", 2L, false));
        assertEquals("CONFLICT", conflict.getCode());

        Map<String, Object> ok = svc.saveGraph(42L, "{\"nodes\":[{\"id\":\"n2\"}]}", 3L, false);
        assertEquals(4L, ok.get("version"));

        Map<String, Object> legacyOk = svc.saveGraph(42L, "{\"nodes\":[{\"id\":\"n3\"}]}", null, false);
        assertEquals(5L, legacyOk.get("version"));

        Map<String, Object> restored = svc.restoreVersion(42L, 9L);
        assertEquals(6L, restored.get("version"));
        assertEquals("{\"nodes\":[]}", stored.get().getGraphJson());
        verify(verRepo, atLeastOnce()).save(argThat(v -> "PRE_RESTORE".equals(v.getTriggerType())));
        verify(sseHub, times(1)).publish(eq(42L), eq("graph_restored"), anyMap());
    }

    @Test
    void fileControllerDeniesUnknownScopesAndCrossProjectWorkspaceFiles() {
        AssetStorage storage = mock(AssetStorage.class);
        ProjectAccessGuard guard = mock(ProjectAccessGuard.class);
        doNothing().when(guard).checkProject(10L);
        doThrow(new BusinessException("FORBIDDEN", "无权访问")).when(guard).checkProject(99L);

        FileController ctrl = new FileController(storage, guard);

        assertTrue(ctrl.canAccess("workspace/10/ephemeral.png", 1L));
        assertTrue(ctrl.canAccess("voice/10/clip.wav", 1L));
        assertTrue(ctrl.canAccess("canvas/1/crop.png", 1L));
        assertTrue(ctrl.canAccess("library/asset/public.jpg", 1L));

        assertFalse(ctrl.canAccess("workspace/99/secret.png", 1L));
        assertFalse(ctrl.canAccess("canvas/2/other.png", 1L));
        assertFalse(ctrl.canAccess("unknown_prefix/10/file.png", 1L));
        assertFalse(ctrl.canAccess("workspace/10/../../secrets.properties", 1L));
    }

    @Test
    @SuppressWarnings("unchecked")
    void flowToolSchemasExposes16StaticOrthogonalToolsAndSingleSourceMetadata() {
        List<Map<String, Object>> tools = FlowToolSchemas.openAiTools();
        assertEquals(16, tools.size());
        assertEquals(16, FlowToolSchemas.manifest().size());
        Set<String> names = tools.stream()
                .map(t -> String.valueOf(((Map<String, Object>) t.get("function")).get("name")))
                .collect(Collectors.toSet());
        assertEquals(16, names.size());

        assertEquals(Set.of(
                "canvas_create_tool_node",
                "canvas_update_node",
                "canvas_rewire_input",
                "canvas_duplicate_node",
                "canvas_group_manage",
                "canvas_inspiration_board",
                "canvas_fit_viewport",
                "canvas_inspect_nodes",
                "canvas_undo_redo",
                "canvas_prepare_run",
                "canvas_delete_nodes",
                "flow_clarify",
                "toolbox_analyze_image_style",
                "canvas_search_nodes",
                "canvas_media_control",
                "canvas_layout_element"
        ), names);

        // 已砍掉的重叠与慢脑工具绝不可回流
        assertFalse(names.contains("canvas_batch_search_replace"));
        assertFalse(names.contains("canvas_open_tool"));
        assertFalse(names.contains("canvas_add_material_node"));
        assertFalse(names.contains("canvas_select_nodes"));
        assertFalse(names.contains("canvas_branch_compare"));
        assertFalse(names.contains("flow_deep_think"));

        // 1. canvas_create_tool_node：剥离 items[]/say/group_subtitle/group_header_style，保留 material_id/connect_to/group_label/board_desc/doc_kind，收紧 caption
        Map<String, Object> createFn = findToolFunction(tools, "canvas_create_tool_node");
        Map<String, Object> createParams = (Map<String, Object>) createFn.get("parameters");
        Map<String, Object> createProps = (Map<String, Object>) createParams.get("properties");
        assertFalse(createProps.containsKey("items"), "items[] batch array must stay removed");
        assertFalse(createProps.containsKey("say"), "say must be stripped from canvas_create_tool_node (decoupled to flow_clarify)");
        assertFalse(createProps.containsKey("group_subtitle"), "group_subtitle must stay removed (pure tray flat group)");
        assertFalse(createProps.containsKey("group_header_style"), "group_header_style must stay removed (pure tray flat group)");
        assertTrue(createProps.containsKey("material_id"));
        assertTrue(createProps.containsKey("connect_to"));
        assertTrue(createProps.containsKey("group_label"));
        assertFalse(createProps.containsKey("board_desc"), "board_desc must be removed for parameter orthogonality");
        assertTrue(createProps.containsKey("doc_kind"), "canvas_create_tool_node must expose doc_kind (doc | table)");
        assertTrue(createProps.containsKey("audio_on"), "canvas_create_tool_node must expose audio_on");
        assertEquals("boolean", ((Map<String, Object>) createProps.get("audio_on")).get("type"));
        assertTrue(createProps.containsKey("scale"), "canvas_create_tool_node must expose scale");
        assertEquals("string", ((Map<String, Object>) createProps.get("scale")).get("type"));
        String createSubToolDesc = String.valueOf(((Map<String, Object>) createProps.get("sub_tool")).get("description"));
        String createSubToolSupportedPart = createSubToolDesc.split("不支持")[0];
        assertTrue(createSubToolSupportedPart.contains("edit/enhance"),
                "video.process sub_tool must expose edit/enhance");
        assertFalse(createSubToolSupportedPart.contains("lipsync"),
                "canvas_create_tool_node sub_tool must not list lipsync as supported");
        assertFalse(createSubToolSupportedPart.contains("character_drive"),
                "canvas_create_tool_node sub_tool must not list character_drive as supported");
        assertFalse(createSubToolSupportedPart.contains("video.crop"),
                "canvas_create_tool_node sub_tool must not list video.crop as supported");
        assertFalse(createProps.containsKey("caption"), "canvas_create_tool_node must not expose caption");
        assertFalse(createProps.containsKey("group_surface"), "canvas_create_tool_node must not expose group_surface");
        assertFalse(createProps.containsKey("target_group"), "target_group must be removed (use canvas_group_manage for existing groups)");
        assertNull(createParams.get("required"));

        // 1b. canvas_group_manage：纯托盘单层分组，剔除 subtitle / header_style / surface，新增确定性 layout
        Map<String, Object> groupFn = findToolFunction(tools, "canvas_group_manage");
        Map<String, Object> groupProps = (Map<String, Object>) ((Map<String, Object>) groupFn.get("parameters")).get("properties");
        assertFalse(groupProps.containsKey("subtitle"), "canvas_group_manage must not expose parasitic subtitle");
        assertFalse(groupProps.containsKey("header_style"), "canvas_group_manage must not expose parasitic header_style");
        assertFalse(groupProps.containsKey("surface"), "canvas_group_manage must not expose surface");
        assertTrue(groupProps.containsKey("layout"), "canvas_group_manage must expose deterministic layout (auto|horizontal|vertical|grid)");

        // 2. canvas_update_node：剥离 say / caption，新增原子多处局部替换 content_edits + Batch 4 audio_on/scale 与诚实 sub_tool 边界
        Map<String, Object> updateFn = findToolFunction(tools, "canvas_update_node");
        Map<String, Object> updateProps = (Map<String, Object>) ((Map<String, Object>) updateFn.get("parameters")).get("properties");
        assertFalse(updateProps.containsKey("say"));
        assertTrue(updateProps.containsKey("keep_old_compare"));
        assertFalse(updateProps.containsKey("caption"), "canvas_update_node must not expose caption");
        assertTrue(updateProps.containsKey("audio_on"), "canvas_update_node must expose audio_on");
        assertEquals("boolean", ((Map<String, Object>) updateProps.get("audio_on")).get("type"));
        assertTrue(updateProps.containsKey("scale"), "canvas_update_node must expose scale");
        assertEquals("string", ((Map<String, Object>) updateProps.get("scale")).get("type"));
        String updateSubToolDesc = String.valueOf(((Map<String, Object>) updateProps.get("sub_tool")).get("description"));
        assertTrue(updateSubToolDesc.contains("edit/enhance"));
        assertFalse(updateSubToolDesc.contains("lipsync"),
                "canvas_update_node sub_tool must not contain lipsync");
        assertFalse(updateSubToolDesc.contains("character_drive"),
                "canvas_update_node sub_tool must not contain character_drive");
        assertFalse(updateSubToolDesc.contains("video.crop"),
                "canvas_update_node sub_tool must not contain video.crop");
        assertTrue(updateProps.containsKey("content_append"));
        assertFalse(updateProps.containsKey("prompt_append"), "prompt_append must be removed to avoid conflicting lighting appends");
        assertFalse(updateProps.containsKey("content_replace_from"), "content_replace_from must be removed (covered by content_edits)");
        assertTrue(updateProps.containsKey("content_edits"), "canvas_update_node must expose content_edits");
        Map<String, Object> editsSchema = (Map<String, Object>) updateProps.get("content_edits");
        assertEquals("array", editsSchema.get("type"));
        Map<String, Object> editItemProps = (Map<String, Object>) ((Map<String, Object>) editsSchema.get("items")).get("properties");
        assertTrue(editItemProps.containsKey("from"));
        assertTrue(editItemProps.containsKey("to"));

        // 3. flow_clarify：<=20 字 + 并发口语出口（含陈述短答）+ visual_swatches 字段存在
        Map<String, Object> clarifyFn = findToolFunction(tools, "flow_clarify");
        Map<String, Object> clarifyProps = (Map<String, Object>) ((Map<String, Object>) clarifyFn.get("parameters")).get("properties");
        assertTrue(clarifyProps.containsKey("visual_swatches"));
        String clarifyDesc = String.valueOf(clarifyFn.get("description"));
        assertTrue(clarifyDesc.contains("<=20"));
        assertTrue(clarifyDesc.contains("并列") || clarifyDesc.contains("并发"));
        String questionDesc = String.valueOf(((Map<String, Object>) clarifyProps.get("question")).get("description"));
        assertTrue(questionDesc.contains("短答"), "flow_clarify.question must allow concurrent short answers alongside canvas ops");

        // 4. ToolSpec 单一元数据真源校验
        assertTrue(FlowToolSchemas.isReadOnly("canvas_inspect_nodes"));
        assertTrue(FlowToolSchemas.isReadOnly("toolbox_analyze_image_style"));
        // canvas_search_nodes 默认 pull_from_vault=true 会落卡改画布，严禁标为只读以免误触发重修回滚
        assertFalse(FlowToolSchemas.isReadOnly("canvas_search_nodes"));
        assertFalse(FlowToolSchemas.isReadOnly("canvas_create_tool_node"));
        assertEquals("落卡中", FlowToolSchemas.stageLabel("canvas_create_tool_node"));
        assertEquals("读稿中", FlowToolSchemas.stageLabel("canvas_inspect_nodes"));
        assertEquals("识图中", FlowToolSchemas.stageLabel("toolbox_analyze_image_style"));
        assertNull(FlowToolSchemas.stageLabel("flow_clarify"));
        assertEquals(384, FlowToolSchemas.thinkingBudgetHint("canvas_inspect_nodes"));
        assertEquals(384, FlowToolSchemas.thinkingBudgetHint("toolbox_analyze_image_style"));
        assertEquals(0, FlowToolSchemas.thinkingBudgetHint("canvas_create_tool_node"));
        assertNotNull(JobType.WORKSPACE_GENERATE_AUDIO);
    }

    @Test
    void flowVoiceControllerRouteStreamEmitsSseErrorAndAnalyzeImageReturns422OnFailure() {
        FlowFastRouterService routerService = mock(FlowFastRouterService.class);
        FlowAsrProxyHandler asrProxyHandler = mock(FlowAsrProxyHandler.class);
        FlowTraceLogger traceLogger = mock(FlowTraceLogger.class);
        ProjectAccessGuard accessGuard = mock(ProjectAccessGuard.class);
        FileController fileController = mock(FileController.class);
        RoleGuard roleGuard = mock(RoleGuard.class);

        FlowVoiceController controller = new FlowVoiceController(
                routerService, asrProxyHandler, traceLogger, accessGuard, fileController, roleGuard
        );

        // 1. 项目不存在/无权限抛 BusinessException 时：不外抛 500，返回已发 event:error 并 complete 的 SseEmitter
        doThrow(new BusinessException("NOT_FOUND", "项目不存在")).when(accessGuard).checkProject(999999L);
        HttpServletResponse resp1 = mock(HttpServletResponse.class);
        FlowFastRouterService.FlowRouteRequest req1 = new FlowFastRouterService.FlowRouteRequest();
        req1.setTranscript("删掉#1");

        SseEmitter emitter1 = assertDoesNotThrow(() -> controller.routeStream(999999L, req1, resp1));
        assertNotNull(emitter1);
        verify(resp1).setHeader("X-Accel-Buffering", "no");
        verify(resp1).setHeader("Cache-Control", "no-cache");
        verify(routerService, never()).routeStream(anyLong(), any(), any(), any());

        // 2. 空请求体校验失败同样走 SSE event:error
        HttpServletResponse resp2 = mock(HttpServletResponse.class);
        SseEmitter emitter2 = assertDoesNotThrow(() -> controller.routeStream(10L, null, resp2));
        assertNotNull(emitter2);
        verify(routerService, never()).routeStream(eq(10L), any(), any(), any());

        // 3. 合法项目校验通过时委托 routerService.routeStream
        doNothing().when(accessGuard).checkProject(10L);
        when(accessGuard.requireUserId()).thenReturn(7L);
        HttpServletResponse resp3 = mock(HttpServletResponse.class);
        SseEmitter emitter3 = controller.routeStream(10L, req1, resp3);
        assertNotNull(emitter3);
        verify(routerService, times(1)).routeStream(eq(10L), eq(7L), eq(req1), eq(emitter3));

        // 4. /analyze-image：坏图/文件缺失返回 HTTP 422 + {ok:false, error}，成功返回 HTTP 200 + {ok:true, answer}
        when(fileController.canAccess(eq("workspace/10/missing.png"), any())).thenReturn(true);
        when(routerService.analyzeStandaloneImageResult("workspace/10/missing.png", "什么风格"))
                .thenReturn(FlowFastRouterService.ImageAnalysisResult.failure("图片文件不存在或尚未生成完成，无法识图"));
        FlowVoiceController.AnalyzeImageRequest badImgReq = new FlowVoiceController.AnalyzeImageRequest();
        badImgReq.setFileRef("workspace/10/missing.png");
        badImgReq.setQuestion("什么风格");
        ResponseEntity<Map<String, Object>> errResp = controller.analyzeImage(10L, badImgReq);
        assertEquals(HttpStatus.UNPROCESSABLE_ENTITY, errResp.getStatusCode());
        assertNotNull(errResp.getBody());
        assertEquals(Boolean.FALSE, errResp.getBody().get("ok"));
        assertTrue(String.valueOf(errResp.getBody().get("error")).contains("不存在"));

        when(fileController.canAccess(eq("workspace/10/ok.png"), any())).thenReturn(true);
        when(routerService.analyzeStandaloneImageResult("workspace/10/ok.png", "什么风格"))
                .thenReturn(FlowFastRouterService.ImageAnalysisResult.success("冷暖霓虹对比，低角度广角"));
        FlowVoiceController.AnalyzeImageRequest okImgReq = new FlowVoiceController.AnalyzeImageRequest();
        okImgReq.setFileRef("workspace/10/ok.png");
        okImgReq.setQuestion("什么风格");
        ResponseEntity<Map<String, Object>> okResp = controller.analyzeImage(10L, okImgReq);
        assertEquals(HttpStatus.OK, okResp.getStatusCode());
        assertNotNull(okResp.getBody());
        assertEquals(Boolean.TRUE, okResp.getBody().get("ok"));
        assertEquals("冷暖霓虹对比，低角度广角", okResp.getBody().get("answer"));
    }

    @Test
    void analyzeStandaloneImageResultDistinguishesMissingEmptyAndVlmFailure() throws Exception {
        AssetStorage storage = mock(AssetStorage.class);
        VisualReferenceVlmService vlm = mock(VisualReferenceVlmService.class);
        FlowFastRouterService svc = newRouterService(storage, vlm);

        // 1. 文件不存在
        when(storage.exists("workspace/1/404.png")).thenReturn(false);
        FlowFastRouterService.ImageAnalysisResult missing = svc.analyzeStandaloneImageResult("workspace/1/404.png", "光影");
        assertFalse(missing.ok());
        assertNotNull(missing.error());

        // 2. 文件为空（0 字节坏图）
        when(storage.exists("workspace/1/empty.png")).thenReturn(true);
        when(storage.get("workspace/1/empty.png")).thenReturn(new ByteArrayInputStream(new byte[0]));
        FlowFastRouterService.ImageAnalysisResult empty = svc.analyzeStandaloneImageResult("workspace/1/empty.png", "光影");
        assertFalse(empty.ok());
        assertTrue(empty.error().contains("空") || empty.error().contains("损坏"));

        // 3. VLM 返回空
        when(storage.exists("workspace/1/vlm_empty.png")).thenReturn(true);
        when(storage.get("workspace/1/vlm_empty.png")).thenReturn(new ByteArrayInputStream(new byte[]{1, 2, 3}));
        when(vlm.analyzeImageStyle(any(), eq("光影"))).thenReturn(Optional.empty());
        FlowFastRouterService.ImageAnalysisResult vlmEmpty = svc.analyzeStandaloneImageResult("workspace/1/vlm_empty.png", "光影");
        assertFalse(vlmEmpty.ok());

        // 4. VLM 正常识别
        when(storage.exists("workspace/1/good.png")).thenReturn(true);
        when(storage.get("workspace/1/good.png")).thenReturn(new ByteArrayInputStream(new byte[]{1, 2, 3}));
        when(vlm.analyzeImageStyle(any(), eq("光影"))).thenReturn(Optional.of("冷蓝雨夜逆光"));
        FlowFastRouterService.ImageAnalysisResult good = svc.analyzeStandaloneImageResult("workspace/1/good.png", "光影");
        assertTrue(good.ok());
        assertEquals("冷蓝雨夜逆光", good.answer());
    }

    @Test
    void sanitizeSubtitleNeverFabricatesQuestionMarkAndCleansPipesAndLists() {
        PlatformModelCatalog catalog = new PlatformModelCatalog("", "", "", "", "", "");

        // 1. 原文尾有问号但被截断的是前半段陈述句：严禁强拼伪问号
        String truncatedDeclarative = FlowFastRouterService.sanitizeSubtitle(
                "平台支持海螺H3、即梦2.5、通义万相，请问你更想先试哪一个？", 24, catalog);
        assertEquals("平台支持海螺H3、即梦2.5、通义万相", truncatedDeclarative);
        assertFalse(truncatedDeclarative.endsWith("？"), "truncated declarative clause must never get a fabricated question mark");

        // 2. 无分句标点的超长问句按码点截断：以省略号收尾而非伪问号
        String noClauseBreak = FlowFastRouterService.sanitizeSubtitle(
                "这个雨夜长镜头光影反差非常强烈要不要改成冷青色主调？", 14, catalog);
        assertTrue(noClauseBreak.endsWith("…"));
        assertFalse(noClauseBreak.endsWith("？"));

        // 3. 截取窗口内本身是完整问句时保留真实问号
        String completeQuestion = FlowFastRouterService.sanitizeSubtitle(
                "你想改色调吗？我可以给你出冷蓝和暖金两版参考图。", 20, catalog);
        assertEquals("你想改色调吗？", completeQuestion);

        // 4. 清理 Markdown 表格竖线 |、分隔行与行首/行中列表前缀 ` - `
        String tableAndList = FlowFastRouterService.sanitizeSubtitle(
                "| 模型 | 速度 |\n|---|---|\n- MiniMax H3 - doubao-seedance-2-5-260628", 40, catalog);
        assertFalse(tableAndList.contains("|"));
        assertFalse(tableAndList.contains(" - "));
        assertTrue(tableAndList.contains("海螺H3"));
        assertTrue(tableAndList.contains("即梦2.5"));

        // 5. 截断处残留未闭合左括号/破折号自动剥离
        String unclosedParen = FlowFastRouterService.trimToMaxCodePoints("支持海螺H3（仅限1080P高帧率版本）", 12);
        assertFalse(unclosedParen.contains("（"));
        assertTrue(unclosedParen.startsWith("支持海螺H3"));
    }

    @Test
    void humanizeInternalModelIdsMapsCatalogSpacesAndDeduplicatesEchoes() {
        PlatformModelCatalog catalog = new PlatformModelCatalog("", "", "", "", "", "");

        assertEquals("海螺H3", FlowFastRouterService.humanizeInternalModelIds("MiniMax H3", catalog));
        assertEquals("海螺H3", FlowFastRouterService.humanizeInternalModelIds("海螺H3（MiniMax H3）", catalog));
        assertEquals("海螺H3", FlowFastRouterService.humanizeInternalModelIds("海螺H3(MiniMax-H3)", catalog));
        assertEquals("即梦2.5", FlowFastRouterService.humanizeInternalModelIds("即梦2.5（doubao-seedance-2-5-260628）", catalog));
        assertEquals("NanoBanana", FlowFastRouterService.humanizeInternalModelIds("NanoBanana(nano-banana)", catalog));
        assertEquals("支持 通义万相。", FlowFastRouterService.humanizeInternalModelIds(
                "支持 wan3.0-video-prime、alibaba/happywan、qwen4-35b-a3b。", catalog));
        assertEquals("", FlowFastRouterService.humanizeInternalModelIds("（kimi-k3）", catalog));
    }

    @Test
    void buildMessagesPlacesSessionMemoryInStaticPrefixAndDropsGhostAutonomyMode() {
        FlowFastRouterService svc = newRouterService(mock(AssetStorage.class), mock(VisualReferenceVlmService.class));

        FlowFastRouterService.FlowRouteRequest req = new FlowFastRouterService.FlowRouteRequest();
        req.setAutonomyMode("director");
        req.setSessionMemory("【核心目标】赛博雨夜短片\n【创作禁忌】禁用荧光粉");
        req.setRecentTurns(List.of(Map.of("user", "先建一张主视觉图", "reply", "偏冷蓝还是暖金？")));
        req.setTopologyText("[画布拓扑]\n#1 主视觉");
        req.setTranscript("改成冷蓝逆光");

        List<Map<String, Object>> msgs = svc.buildMessages(req, "无", "", "改成冷蓝逆光", null);
        assertEquals(4, msgs.size());
        assertEquals("system", msgs.get(0).get("role"));
        String sysContent = String.valueOf(msgs.get(0).get("content"));
        assertTrue(sysContent.contains("[创作备忘录]"), "sessionMemory must be placed in static system prefix before recentTurns");
        assertTrue(sysContent.contains("赛博雨夜短片"));

        assertEquals("user", msgs.get(1).get("role"));
        assertEquals("先建一张主视觉图", msgs.get(1).get("content"));
        assertEquals("assistant", msgs.get(2).get("role"));

        String tailUser = String.valueOf(msgs.get(3).get("content"));
        assertFalse(tailUser.contains("[创作备忘录]"), "sessionMemory must not be duplicated into volatile tail user message");
        assertFalse(tailUser.contains("[当前模式]"), "ghost autonomyMode must not be injected into prompt");
        assertFalse(tailUser.contains("director"), "ghost autonomyMode value must not leak into prompt");

        // sanitizeToolArguments 剥离建卡/改卡的 say 字段
        Map<String, Object> cleanedCreate = svc.sanitizeToolArguments("canvas_create_tool_node", Map.of("tool_id", "text.note", "say", "已建好"));
        assertFalse(cleanedCreate.containsKey("say"));
        Map<String, Object> cleanedUpdate = svc.sanitizeToolArguments("canvas_update_node", Map.of("target", "#1", "say", "已改好"));
        assertFalse(cleanedUpdate.containsKey("say"));

        // resolveThinkingBudget：快轨默认 128（极速交棒与操控），识图/读稿续跳自动抬升至 384
        assertEquals(128, FlowFastRouterService.resolveThinkingBudget(req));
        req.setReactSteps(List.of(Map.of("tool_calls", List.of(Map.of("name", "toolbox_analyze_image_style", "result", "冷蓝霓虹")))));
        assertEquals(384, FlowFastRouterService.resolveThinkingBudget(req));
        req.setReactSteps(List.of(Map.of("tool_calls", List.of(Map.of("name", "canvas_create_tool_node", "result", "ok")))));
        assertEquals(128, FlowFastRouterService.resolveThinkingBudget(req));

        // 减熵重构契约：默认单轮建卡 <=6 张（用户指定可突破）+ 原地增量维护 + 诚实能力边界 + 零模板硬编码
        assertTrue(sysContent.contains("单轮建卡默认 <=6 张"), "STATIC_SYSTEM_PROMPT must default single-turn card cap to <=6");
        assertTrue(sysContent.contains("用户指定可突破"), "STATIC_SYSTEM_PROMPT must allow breaking default cap on explicit user count");
        assertTrue(sysContent.contains("原地增量维护"), "STATIC_SYSTEM_PROMPT must enforce incremental in-place canvas maintenance");
        assertFalse(sysContent.contains("## 分镜表"), "STATIC_SYSTEM_PROMPT must not hardcode a fixed storyboard section recipe in board guidance");

        // Batch 4：audio_on=false 契约 + video.process 诚实边界（不列出未接通子工具）
        assertTrue(sysContent.contains("audio_on=false"), "STATIC_SYSTEM_PROMPT must document audio_on=false");
        assertTrue(sysContent.contains("`edit`/`enhance`"), "STATIC_SYSTEM_PROMPT must state honest video.process edit/enhance boundary");
        assertFalse(sysContent.contains("lipsync"), "STATIC_SYSTEM_PROMPT must not list lipsync as available");
        assertFalse(sysContent.contains("character_drive"), "STATIC_SYSTEM_PROMPT must not list character_drive as available");

        // 两档自动路由（0ms 显式覆盖 / 极短机械命令短路 / 激活导演技法升深档）
        assertTrue(FlowFastRouterService.isUltraShortFastCommand("撤销"));
        assertTrue(FlowFastRouterService.isUltraShortFastCommand("删掉#1"));
        assertTrue(FlowFastRouterService.isUltraShortFastCommand("排整齐"));
        assertFalse(FlowFastRouterService.isUltraShortFastCommand("太没意思了，换个狠一点的"));
        FlowFastRouterService.FlowRouteRequest rExplicitDeep = new FlowFastRouterService.FlowRouteRequest();
        rExplicitDeep.setTier("deep");
        assertEquals("deep", svc.resolveEffectiveTier(rExplicitDeep, "", "删掉#1"));
        FlowFastRouterService.FlowRouteRequest rExplicitFast = new FlowFastRouterService.FlowRouteRequest();
        rExplicitFast.setTier("fast");
        assertEquals("fast", svc.resolveEffectiveTier(rExplicitFast, "[激活导演技法]\n运镜", "拍个短片"));
        FlowFastRouterService.FlowRouteRequest rExplicitOps = new FlowFastRouterService.FlowRouteRequest();
        rExplicitOps.setTier("ops");
        assertEquals("ops", svc.resolveEffectiveTier(rExplicitOps, "[激活导演技法]\n运镜", "拍个短片"));
        FlowFastRouterService.FlowRouteRequest rAutoSkill = new FlowFastRouterService.FlowRouteRequest();
        rAutoSkill.setTier("auto");
        assertEquals("deep", svc.resolveEffectiveTier(rAutoSkill, "[激活导演技法]\n商业运镜", "帮我拆镜"));
        assertEquals("ops", svc.resolveEffectiveTier(rAutoSkill, "", "撤销"));

        // 流式 tool_call_delta 局部 JSON 字段提取（未闭合字符串、转义换行与引号）
        String partialLayoutJson = "{\"action\":\"add\",\"kind\":\"text\",\"size\":\"display\",\"group_label\":\"重复 · 结构板\",\"text\":\"重复的骨架\\n**母题**";
        Map<String, Object> pLayout = FlowFastRouterService.extractStreamingToolPartial("canvas_layout_element", partialLayoutJson);
        assertNotNull(pLayout);
        assertEquals("display", pLayout.get("size"));
        assertEquals("重复 · 结构板", pLayout.get("group_label"));
        assertEquals("重复的骨架\n**母题**", pLayout.get("text"));

        String partialTableJson = "{\"tool_id\":\"text.note\",\"doc_kind\":\"table\",\"group_label\":\"重复 · 结构板\",\"content\":\"| 镜号 | 画面 |\\n| --- | --- |\\n| 01 | 起床 |\\n| 02 | 拉开窗";
        Map<String, Object> pTable = FlowFastRouterService.extractStreamingToolPartial("canvas_create_tool_node", partialTableJson);
        assertNotNull(pTable);
        assertEquals("table", pTable.get("doc_kind"));
        assertTrue(String.valueOf(pTable.get("content")).contains("| 01 | 起床 |"));
        // 非文本/清理动作不触发无意义 delta
        assertNull(FlowFastRouterService.extractStreamingToolPartial("canvas_layout_element", "{\"action\":\"clear\"}"));
    }

    @Test
    void runCanvasToolNodeRoutesStartFrameWithExtraRefToReferenceMode() throws Exception {
        WorkspaceWorkflowGraphRepository graphRepo = mock(WorkspaceWorkflowGraphRepository.class);
        WorkspaceWorkflowVersionRepository verRepo = mock(WorkspaceWorkflowVersionRepository.class);
        WorkflowSseHub sseHub = mock(WorkflowSseHub.class);
        GenerationJobRepository jobRepo = mock(GenerationJobRepository.class);
        JobSubmissionGuard guard = mock(JobSubmissionGuard.class);
        when(guard.checkAndSubmit(any(), any())).thenAnswer(inv -> {
            java.util.function.Supplier<?> sup = inv.getArgument(1);
            return sup.get();
        });
        TransactionTemplate tx = mock(TransactionTemplate.class);
        when(tx.execute(any())).thenAnswer(inv -> {
            TransactionCallback<?> cb = inv.getArgument(0);
            return cb.doInTransaction(null);
        });
        PersonalizationContextService persCtx = mock(PersonalizationContextService.class);
        when(persCtx.resolveGenerationDefaults(1L, false)).thenReturn(PersonalizationDtos.GenerationDefaults.EMPTY);
        when(persCtx.resolveActiveSkillIds(1L, "VIDEO", false)).thenReturn(List.of());
        when(persCtx.applyToGenerationPrompt(eq(1L), eq("VIDEO"), eq("video.generate"), anyString(), anyBoolean(), eq(false)))
                .thenAnswer(inv -> inv.getArgument(3));

        AtomicLong jobIdSeq = new AtomicLong(500L);
        when(jobRepo.save(any())).thenAnswer(inv -> {
            GenerationJob j = inv.getArgument(0);
            j.setId(jobIdSeq.getAndIncrement());
            return j;
        });

        WorkspaceWorkflowService svc = new WorkspaceWorkflowService(
                graphRepo, verRepo, sseHub,
                mock(WorkspaceNodeRepository.class), mock(WorkspaceNodeService.class),
                mock(AssetRepository.class), mock(AssetStorage.class),
                jobRepo, guard, objectMapper, new com.aigc.platform.shared.common.SqliteBusyRetry(), tx,
                mock(AgentLlmClient.class), mock(SkillLibraryRepository.class),
                persCtx, mock(FileController.class)
        );

        // 1. hasStartFrame=true 且传 2 张参考图（首帧 + 角色参考）→ 路由到 reference，防止静默丢弃第 2 张角色参考
        WorkspaceNodeController.RunCanvasToolRequest multiRefReq = new WorkspaceNodeController.RunCanvasToolRequest();
        multiRefReq.setWfNodeId("node-vid-multi");
        multiRefReq.setMediaType("VIDEO");
        multiRefReq.setToolId("video.generate");
        multiRefReq.setPrompt("@林深 在雨夜回眸");
        multiRefReq.setHasStartFrame(true);
        multiRefReq.setHasEndFrame(false);
        multiRefReq.setAudioOn(false);
        multiRefReq.setReferenceFileRefs(List.of("workspace/10/start.png", "workspace/10/char_ref.png"));
        multiRefReq.setReferenceLabels(List.of("@首帧", "@林深定妆照"));

        Map<String, Object> multiOut = svc.runCanvasToolNode(10L, 1L, multiRefReq);
        assertEquals("reference", multiOut.get("mode"),
                "hasStartFrame=true with 2 refs must route to reference mode to preserve all refs");

        // 2. hasStartFrame=true 且仅 1 张参考图 → 保持 first-frame
        WorkspaceNodeController.RunCanvasToolRequest singleStartReq = new WorkspaceNodeController.RunCanvasToolRequest();
        singleStartReq.setWfNodeId("node-vid-start");
        singleStartReq.setMediaType("VIDEO");
        singleStartReq.setToolId("video.generate");
        singleStartReq.setPrompt("镜头缓慢推进");
        singleStartReq.setHasStartFrame(true);
        singleStartReq.setHasEndFrame(false);
        singleStartReq.setReferenceFileRefs(List.of("workspace/10/start.png"));
        singleStartReq.setReferenceLabels(List.of("@首帧"));

        Map<String, Object> singleOut = svc.runCanvasToolNode(10L, 1L, singleStartReq);
        assertEquals("first-frame", singleOut.get("mode"),
                "hasStartFrame=true with 1 ref must keep first-frame mode");

        // 3. hasStartFrame=true + hasEndFrame=true 且 2 张参考图 → 保持 first-last-frame
        WorkspaceNodeController.RunCanvasToolRequest flfReq = new WorkspaceNodeController.RunCanvasToolRequest();
        flfReq.setWfNodeId("node-vid-flf");
        flfReq.setMediaType("VIDEO");
        flfReq.setToolId("video.generate");
        flfReq.setPrompt("从天台穿云落到楼下");
        flfReq.setHasStartFrame(true);
        flfReq.setHasEndFrame(true);
        flfReq.setReferenceFileRefs(List.of("workspace/10/start.png", "workspace/10/end.png"));
        flfReq.setReferenceLabels(List.of("@首帧", "@尾帧"));

        Map<String, Object> flfOut = svc.runCanvasToolNode(10L, 1L, flfReq);
        assertEquals("first-last-frame", flfOut.get("mode"),
                "hasStartFrame + hasEndFrame with 2 refs must keep first-last-frame mode");

        ArgumentCaptor<GenerationJob> jobCap = ArgumentCaptor.forClass(GenerationJob.class);
        verify(jobRepo, times(3)).save(jobCap.capture());
        List<GenerationJob> savedJobs = jobCap.getAllValues();

        JsonNode input0 = objectMapper.readTree(savedJobs.get(0).getInput());
        assertEquals("reference", input0.get("mode").asText());
        assertFalse(input0.get("audioOn").asBoolean());
        assertEquals(2, input0.get("referenceFileRefs").size());

        JsonNode input1 = objectMapper.readTree(savedJobs.get(1).getInput());
        assertEquals("first-frame", input1.get("mode").asText());
        assertTrue(input1.get("audioOn").asBoolean());
        assertEquals(1, input1.get("referenceFileRefs").size());

        JsonNode input2 = objectMapper.readTree(savedJobs.get(2).getInput());
        assertEquals("first-last-frame", input2.get("mode").asText());
        assertEquals(2, input2.get("referenceFileRefs").size());
    }

    @Test
    void flowAsrStandbyTtlAndPreAudio1007SilentRebuildGuard() {
        assertEquals(15_000L, FlowAsrProxyHandler.STANDBY_ACCEPT_MAX_AGE_MS);
        assertTrue(FlowAsrProxyHandler.STANDBY_REUSE_MAX_AGE_MS <= 12_000L);
        assertTrue(FlowAsrProxyHandler.STANDBY_TTL_MS <= 16_000L);

        FlowAsrProxyHandler handler = new FlowAsrProxyHandler(mock(FlowTraceLogger.class), objectMapper);
        try {
            WebSocketSession browser = mock(WebSocketSession.class);
            when(browser.isOpen()).thenReturn(true);
            when(browser.getAttributes()).thenReturn(Map.of("userId", 1L));

            FlowAsrProxyHandler.UpstreamRelay relay = handler.new UpstreamRelay("sid-1", browser);
            relay.standbyHit = true;

            // session.update 仅记录不置 hasSentAudio
            handler.inspectOutgoingMessage(relay, "{\"type\":\"session.update\",\"session\":{}}");
            assertFalse(relay.hasSentAudio);
            assertNotNull(relay.lastSessionUpdatePayload);

            // 非 1007 关闭不静默重建
            assertFalse(handler.shouldRebuildStandbyOnClose(relay, 1000));
            // 未发音频的 standby 收到 1007 允许静默重建 1 次，且严格限 1 次防死循环
            assertTrue(handler.shouldRebuildStandbyOnClose(relay, 1007));
            assertFalse(handler.shouldRebuildStandbyOnClose(relay, 1007));

            // 已发音频后收到 1007 不静默重建
            FlowAsrProxyHandler.UpstreamRelay audioRelay = handler.new UpstreamRelay("sid-2", browser);
            audioRelay.standbyHit = true;
            handler.inspectOutgoingMessage(audioRelay, "{\"type\":\"input_audio_buffer.append\",\"audio\":\"AAA=\"}");
            assertTrue(audioRelay.hasSentAudio);
            assertFalse(handler.shouldRebuildStandbyOnClose(audioRelay, 1007));

            // 非 standby 连接不走 standby 重建
            FlowAsrProxyHandler.UpstreamRelay directRelay = handler.new UpstreamRelay("sid-3", browser);
            directRelay.standbyHit = false;
            assertFalse(handler.shouldRebuildStandbyOnClose(directRelay, 1007));
        } finally {
            handler.shutdown();
        }
    }

    @Test
    void globalExceptionHandlerSilencesSseAndClientAbortIoExceptions() {
        GlobalExceptionHandler handler = new GlobalExceptionHandler();

        assertNull(handler.handleClientDisconnect(new ClientAbortException("broken pipe")));
        assertNull(handler.handleClientDisconnect(new AsyncRequestNotUsableException("stream closed")));

        HttpServletRequest sseReq = mock(HttpServletRequest.class);
        HttpServletResponse sseResp = mock(HttpServletResponse.class);
        when(sseResp.getContentType()).thenReturn("text/event-stream;charset=UTF-8");
        when(sseResp.isCommitted()).thenReturn(false);
        assertNull(handler.handleIoException(new IOException("Connection reset by peer"), sseReq, sseResp));

        HttpServletRequest committedReq = mock(HttpServletRequest.class);
        HttpServletResponse committedResp = mock(HttpServletResponse.class);
        when(committedResp.isCommitted()).thenReturn(true);
        assertNull(handler.handleIoException(new IOException("socket closed"), committedReq, committedResp));
        assertNull(handler.handleGeneric(new RuntimeException("late error"), committedReq, committedResp));

        // 普通未提交 JSON 请求仍保留统一 500 ErrorResponse（零回归）
        HttpServletRequest jsonReq = mock(HttpServletRequest.class);
        HttpServletResponse jsonResp = mock(HttpServletResponse.class);
        when(jsonResp.isCommitted()).thenReturn(false);
        when(jsonResp.getContentType()).thenReturn("application/json");
        ResponseEntity<ErrorResponse> normalErr = handler.handleGeneric(new RuntimeException("boom"), jsonReq, jsonResp);
        assertNotNull(normalErr);
        assertEquals(HttpStatus.INTERNAL_SERVER_ERROR, normalErr.getStatusCode());
        assertNotNull(normalErr.getBody());
        assertEquals("INTERNAL_ERROR", normalErr.getBody().getCode());
    }

    @Test
    void invalidateMaterialCacheAndCompactionFailureFallbackNeverPoisonSummary() {
        WorkspaceNodeService wsNodeSvc = mock(WorkspaceNodeService.class);
        WorkspaceNode n1 = WorkspaceNode.builder().id(11L).title("海报底图").nodeType(WorkspaceNode.NodeType.ASSET).mediaKind(WorkspaceNode.MediaKind.IMAGE).build();
        WorkspaceNode n2 = WorkspaceNode.builder().id(12L).title("新角色定妆").nodeType(WorkspaceNode.NodeType.ASSET).mediaKind(WorkspaceNode.MediaKind.IMAGE).build();
        WorkspaceNode n3 = WorkspaceNode.builder().id(21L).title("项目20参考").nodeType(WorkspaceNode.NodeType.ASSET).mediaKind(WorkspaceNode.MediaKind.IMAGE).build();
        when(wsNodeSvc.listOrBootstrap(10L)).thenReturn(List.of(n1), List.of(n2), List.of(n2));
        when(wsNodeSvc.listOrBootstrap(20L)).thenReturn(List.of(n3), List.of(n3));

        FlowFastRouterService svc = new FlowFastRouterService(
                wsNodeSvc,
                mock(ApiKeyResolver.class),
                mock(AssetStorage.class),
                mock(VisualReferenceVlmService.class),
                mock(FlowTraceLogger.class),
                mock(PersonalizationContextService.class),
                new PlatformModelCatalog("", "", "", "", "", ""),
                objectMapper
        );

        assertTrue(svc.buildMaterialIndex(10L).contains("m11|海报底图"));
        assertTrue(svc.buildMaterialIndex(10L).contains("m11|海报底图"));
        verify(wsNodeSvc, times(1)).listOrBootstrap(10L);

        // 单项目失效立即回源
        svc.invalidateMaterialCache(10L);
        assertTrue(svc.buildMaterialIndex(10L).contains("m12|新角色定妆"));
        verify(wsNodeSvc, times(2)).listOrBootstrap(10L);

        // 全量失效清空所有项目
        assertTrue(svc.buildMaterialIndex(20L).contains("m21|项目20参考"));
        svc.invalidateMaterialCache(null);
        svc.buildMaterialIndex(10L);
        svc.buildMaterialIndex(20L);
        verify(wsNodeSvc, times(3)).listOrBootstrap(10L);
        verify(wsNodeSvc, times(2)).listOrBootstrap(20L);

        // Compaction 全部模型不可用时严禁将原始对话日志拼入 summary 造成污染
        FlowFastRouterService.CompactMemoryRequest req = new FlowFastRouterService.CompactMemoryRequest();
        req.setPreviousSummary("【核心目标】赛博雨夜短片");
        req.setRecentContext("最新决定：改用冷蓝主调");
        req.setTurns(List.of(Map.of("user", "把#1改成冷青光", "reply", "已调整")));

        Map<String, Object> out = svc.compactMemory(10L, req);
        assertEquals(Boolean.FALSE, out.get("ok"));
        assertEquals("compaction_failed", out.get("error"));
        assertEquals("【核心目标】赛博雨夜短片", out.get("summary"));
        assertFalse(String.valueOf(out.get("summary")).contains("[1] 用户："));
    }

    @Test
    void formatTurnsForCompactionPreservesToolDetailsResultsAndLongUserHeadTail() {
        FlowFastRouterService svc = newRouterService(mock(AssetStorage.class), mock(VisualReferenceVlmService.class));

        String longUser = "开头核心设定：赛博雨夜侦探独角戏，9:16竖屏。"
                + "填充文本".repeat(1300)
                + "结尾硬性禁忌：严禁出现机械犬与紫色荧光。";
        assertTrue(longUser.length() > 5000);

        Map<String, Object> turn1 = Map.of("user", longUser, "reply", "收到");
        Map<String, Object> turn2 = Map.of(
                "user", "改台词并挑色看风格",
                "tool_calls", List.of(
                        Map.of(
                                "name", "canvas_update_node",
                                "arguments", Map.of(
                                        "target", "#1",
                                        "sub_tool", "edit",
                                        "prompt_append", "冷青侧逆光",
                                        "content_edits", List.of(Map.of("from", "旧台词", "to", "新台词"))
                                ),
                                "result", "ERROR: 目标节点不存在"
                        ),
                        Map.of(
                                "name", "canvas_inspiration_board",
                                "arguments", Map.of("action", "show"),
                                "result", "ok"
                        ),
                        Map.of(
                                "name", "flow_clarify",
                                "arguments", Map.of(
                                        "question", "挑一个冷青色相？",
                                        "visual_swatches", List.of(
                                                Map.of("label", "深海靛", "color_hex", "#1b3a4b"),
                                                Map.of("label", "雾蓝", "color_hex", "#7fb8c4")
                                        )
                                ),
                                "result", "ok"
                        ),
                        Map.of(
                                "name", "toolbox_analyze_image_style",
                                "arguments", Map.of("target", "#2"),
                                "result", "低饱和青灰冷调，雨滴反光强对比，35mm广角低机位"
                        )
                )
        );

        String formatted = svc.formatTurnsForCompaction(List.of(turn1, turn2));
        assertTrue(formatted.contains("开头核心设定：赛博雨夜侦探独角戏"), "head of 5000-char user turn must survive");
        assertTrue(formatted.contains("结尾硬性禁忌：严禁出现机械犬与紫色荧光"), "tail of 5000-char user turn must survive");
        assertTrue(formatted.contains("...[略]..."));
        assertTrue(formatted.contains("sub_tool=edit"));
        assertTrue(formatted.contains("content_edits=[旧台词->新台词]"));
        assertTrue(formatted.contains("prompt_append=冷青侧逆光"));
        assertTrue(formatted.contains("=>ERROR: 目标节点不存在"));
        assertTrue(formatted.contains("action=show"));
        assertTrue(formatted.contains("visual_swatches=[深海靛(#1b3a4b)/雾蓝(#7fb8c4)]"));
        assertTrue(formatted.contains("=>低饱和青灰冷调，雨滴反光强对比，35mm广角低机位"));
    }

    @Test
    void sanitizeCompactedMemoryPreservesHexStripsHandlesAndTrimsFourSlotsWithoutAmputatingConclusion() {
        String rawWithHandlesAndHex = """
                <think>隐藏思考过程不应透出</think>
                【核心目标】9:16雨夜微电影，参考#1与g1整体节奏。
                【已定角色与视觉】主角林深，主色调雾蓝#7fb8c4与深影#123456，35mm镜头，参照素材m12与#12光影，保留img1构图。
                【创作禁忌】严禁荧光粉与机械犬。
                【最新结论】结局定为雨停独行，下一步生成定妆锚点。
                """;
        String cleaned = FlowFastRouterService.sanitizeCompactedMemory(rawWithHandlesAndHex);
        assertFalse(cleaned.contains("<think>"));
        assertFalse(cleaned.contains("隐藏思考过程"));
        assertTrue(cleaned.contains("#7fb8c4"), "hex color #7fb8c4 must be preserved");
        assertTrue(cleaned.contains("#123456"), "6-digit numeric hex #123456 must be preserved");
        assertTrue(cleaned.contains("35mm"));
        assertTrue(cleaned.contains("img1"));
        assertFalse(cleaned.matches("(?s).*#1(?![0-9A-Fa-f]).*"), "node handle #1 must be stripped");
        assertFalse(cleaned.contains("#12与"));
        assertFalse(cleaned.matches("(?s).*(?<![A-Za-z0-9_])g1(?![A-Za-z0-9_]).*"), "group handle g1 must be stripped");
        assertFalse(cleaned.contains("与g1"));
        assertFalse(cleaned.contains("m12"));

        String oversized = "【核心目标】" + "赛博雨夜悬疑短片九比十六竖屏五镜叙事结构紧凑节奏克制。".repeat(8) + "\n"
                + "【已定角色与视觉】" + "主角林深穿深灰风衣立于霓虹雨巷冷青主调雾蓝#7fb8c4侧逆光。".repeat(10) + "\n"
                + "【创作禁忌】" + "严禁使用高饱和荧光粉、严禁出现机械宠物、严禁破坏人物一致性。".repeat(6) + "\n"
                + "【最新结论】雨停天亮主角转身走入早班地铁站，下一步先生成定妆照锚点再连线派生全部下游分镜。";
        assertTrue(oversized.length() > 700);
        String trimmed = FlowFastRouterService.sanitizeCompactedMemory(oversized);
        assertTrue(trimmed.length() <= 480, "compacted memory must stay <= 480 chars, actual=" + trimmed.length());
        assertTrue(trimmed.contains("【核心目标】"));
        assertTrue(trimmed.contains("【已定角色与视觉】"));
        assertTrue(trimmed.contains("【创作禁忌】"));
        assertTrue(trimmed.contains("【最新结论】雨停天亮主角转身走入早班地铁站"),
                "【最新结论】 must survive intact without mid-sentence amputation");
    }

    @Test
    void buildMessagesMergesReactNudgeDeduplicatesClarifyAndPreservesTopologyHeaderAnd24TurnWindow() {
        FlowFastRouterService svc = newRouterService(mock(AssetStorage.class), mock(VisualReferenceVlmService.class));

        // 1. ReAct 续跳同时存在 topoDelta 与 extraUserNudge → 合并为单条 user 消息（禁止 user -> user）
        FlowFastRouterService.FlowRouteRequest reactReq = new FlowFastRouterService.FlowRouteRequest();
        reactReq.setInitialTopologyText("[画布拓扑(1节点)]\n#1 主视觉");
        reactReq.setTopologyText("[画布拓扑(2节点)]\n#1 主视觉\n#2 特写");
        reactReq.setReactSteps(List.of(Map.of(
                "tool_calls", List.of(Map.of("id", "tc1", "name", "canvas_inspect_nodes", "arguments", Map.of("targets", List.of("#1")), "result", "原稿内容"))
        )));
        List<Map<String, Object>> reactMsgs = svc.buildMessages(reactReq, "无", "", "帮我核对后修改", "【系统校验纠偏】请直接调用工具");
        for (int i = 1; i < reactMsgs.size(); i++) {
            assertFalse("user".equals(reactMsgs.get(i - 1).get("role")) && "user".equals(reactMsgs.get(i).get("role")),
                    "buildMessages must never emit consecutive user -> user messages");
        }
        String lastReactContent = String.valueOf(reactMsgs.get(reactMsgs.size() - 1).get("content"));
        assertEquals("user", reactMsgs.get(reactMsgs.size() - 1).get("role"));
        assertTrue(lastReactContent.contains("[画布增量更新]"));
        assertTrue(lastReactContent.contains("【系统校验纠偏】请直接调用工具"));

        // 2. recentTurns 中 flow_clarify 与 reply 重复时不追加多余 assistant；连接中断过滤但正常“连接已建好”保留；[画布拓扑(3节点)]不重复加头
        FlowFastRouterService.FlowRouteRequest histReq = new FlowFastRouterService.FlowRouteRequest();
        histReq.setTopologyText("[画布拓扑(3节点)]\n#1 镜1\n#2 镜2\n#3 镜3");
        histReq.setRecentTurns(List.of(
                Map.of(
                        "user", "换个绿色",
                        "reply", "偏墨绿还是薄荷绿？",
                        "tool_calls", List.of(Map.of(
                                "id", "c1",
                                "name", "flow_clarify",
                                "arguments", Map.of("question", "偏墨绿还是薄荷绿？"),
                                "result", "ok"
                        ))
                ),
                Map.of("user", "断线那轮", "reply", "连接中断，请重试"),
                Map.of("user", "刚才连上了吗", "reply", "连接已建好")
        ));
        List<Map<String, Object>> histMsgs = svc.buildMessages(histReq, "无", "", "继续下一步", null);
        long dupClarifyAssistantCount = histMsgs.stream()
                .filter(m -> "assistant".equals(m.get("role")) && "偏墨绿还是薄荷绿？".equals(m.get("content")))
                .count();
        assertEquals(0L, dupClarifyAssistantCount, "duplicate flow_clarify reply must not be appended as extra assistant message");
        assertTrue(histMsgs.stream().noneMatch(m -> "连接中断，请重试".equals(m.get("content"))),
                "连接中断 error turn must be filtered");
        assertTrue(histMsgs.stream().anyMatch(m -> "连接已建好".equals(m.get("content"))),
                "normal reply starting with 连接 must not be over-filtered");
        String tailUser = String.valueOf(histMsgs.get(histMsgs.size() - 1).get("content"));
        assertFalse(tailUser.contains("[画布拓扑]\n[画布拓扑(3节点)]"),
                "must not prepend duplicate [画布拓扑] header when topology already starts with [画布拓扑(");

        // 3. MAX_HISTORY_TURNS 提升至 24 轮（消除 T17-T24 滑动窗悬崖）
        List<Map<String, Object>> turns24 = new java.util.ArrayList<>();
        for (int i = 1; i <= 24; i++) {
            turns24.add(Map.of("user", "第" + i + "轮需求", "reply", "第" + i + "轮确认"));
        }
        FlowFastRouterService.FlowRouteRequest winReq = new FlowFastRouterService.FlowRouteRequest();
        winReq.setRecentTurns(turns24);
        winReq.setTopologyText("[画布拓扑]\n空");
        List<Map<String, Object>> winMsgs = svc.buildMessages(winReq, "无", "", "第25轮", null);
        assertTrue(winMsgs.stream().anyMatch(m -> "第1轮需求".equals(m.get("content"))),
                "24-turn history window must retain turn 1 without sliding-window eviction at 16");
    }

    @Test
    void workspaceGenerateAudioSanitizeSpokenPromptStripsStageDirectionsAndKeepsDialogue() {
        assertEquals("雨下了一整夜，他始终没有回头。",
                WorkspaceGenerateAudioJobHandler.sanitizeSpokenPrompt(
                        "（低沉男声，语速偏慢）雨下了一整夜，他始终没有回头。（共28字，约10秒）"));
        assertEquals("这座城从不记得昨晚的霓虹。",
                WorkspaceGenerateAudioJobHandler.sanitizeSpokenPrompt(
                        "低沉男声独白：这座城从不记得昨晚的霓虹。"));
        assertEquals("雨停了，我们出发。",
                WorkspaceGenerateAudioJobHandler.sanitizeSpokenPrompt("雨停了，我们出发。"));
    }

    @Test
    void auditFixesProtectMissingJobClarifyConfirmationAndTopologyHeader() {
        // 1. ProjectAccessGuard.checkJob：空 ID 拒为 INVALID，任务不存在拒为 NOT_FOUND（绝不默认放行）
        com.aigc.platform.shared.task.GenerationJobRepository jobRepo = mock(com.aigc.platform.shared.task.GenerationJobRepository.class);
        when(jobRepo.findById(999L)).thenReturn(Optional.empty());
        ProjectAccessGuard guard = new ProjectAccessGuard(
                mock(com.aigc.platform.workshop.ProjectRepository.class),
                mock(com.aigc.platform.workshop.ProjectFolderRepository.class),
                mock(com.aigc.platform.workshop.EpisodeRepository.class),
                mock(com.aigc.platform.workshop.ShotRepository.class),
                mock(com.aigc.platform.workshop.ScriptRepository.class),
                mock(com.aigc.platform.workshop.AssetRepository.class),
                mock(com.aigc.platform.workshop.OutputRepository.class),
                mock(com.aigc.platform.workshop.CanvasLayoutRepository.class),
                jobRepo
        );
        BusinessException nullEx = assertThrows(BusinessException.class, () -> guard.checkJob(null));
        assertEquals("INVALID", nullEx.getCode());
        BusinessException missingEx = assertThrows(BusinessException.class, () -> guard.checkJob(999L));
        assertEquals("NOT_FOUND", missingEx.getCode());

        // 2. sanitizeToolArguments：剥离 canvas_inspiration_board.say，且写后 flow_clarify 不被误判假称已修改
        FlowFastRouterService svc = newRouterService(mock(AssetStorage.class), mock(VisualReferenceVlmService.class));
        Map<String, Object> inspCleaned = svc.sanitizeToolArguments("canvas_inspiration_board", Map.of("say", "已落板", "cards", List.of()), true);
        assertFalse(inspCleaned.containsKey("say"));
        Map<String, Object> clarifyAfterWrite = svc.sanitizeToolArguments("flow_clarify", Map.of("question", "已修改好提示词，要生成吗？"), true);
        assertEquals("已修改好提示词，要生成吗？", clarifyAfterWrite.get("question"));
        Map<String, Object> clarifyWithoutWrite = svc.sanitizeToolArguments("flow_clarify", Map.of("question", "已修改好提示词，要生成吗？"), false);
        assertEquals("请再确认下具体方向？", clarifyWithoutWrite.get("question"));

        // 3. buildMessages：[画布拓扑(2节点)] 不再重复拼接 [画布拓扑] 表头
        FlowFastRouterService.FlowRouteRequest req = new FlowFastRouterService.FlowRouteRequest();
        req.setTranscript("看看这两个节点");
        req.setTopologyText("[画布拓扑(2节点)]\n#1 角色图\n#2 场景图");
        List<Map<String, Object>> msgs = svc.buildMessages(req, "无", "", "看看这两个节点", null);
        String tailUser = String.valueOf(msgs.get(msgs.size() - 1).get("content"));
        assertTrue(tailUser.contains("[画布拓扑(2节点)]"));
        assertFalse(tailUser.contains("[画布拓扑]\n[画布拓扑(2节点)]"));
    }

    @Test
    @SuppressWarnings("unchecked")
    void dualTrackFastOpsHandoffAndLeanDirectorBrainContract() {
        // 1. 快轨工具集：包含 handoff_to_director 且物理剥离 doc_kind=board（防小模型硬写整板）
        List<Map<String, Object>> fastTools = FlowToolSchemas.fastOpsTools();
        Set<String> fastNames = fastTools.stream()
                .map(t -> String.valueOf(((Map<String, Object>) t.get("function")).get("name")))
                .collect(Collectors.toSet());
        assertTrue(fastNames.contains(FlowToolSchemas.HANDOFF_TO_DIRECTOR_TOOL));
        Map<String, Object> fastCreate = findToolFunction(fastTools, "canvas_create_tool_node");
        Map<String, Object> fastCreateProps = (Map<String, Object>) ((Map<String, Object>) fastCreate.get("parameters")).get("properties");
        List<String> fastDocKinds = (List<String>) ((Map<String, Object>) fastCreateProps.get("doc_kind")).get("enum");
        assertFalse(fastDocKinds.contains("board"), "fastOpsTools must physically remove doc_kind=board to prevent 3B overconfident board writing");
        Map<String, Object> fastDup = findToolFunction(fastTools, "canvas_duplicate_node");
        Map<String, Object> fastDupProps = (Map<String, Object>) ((Map<String, Object>) fastDup.get("parameters")).get("properties");
        assertFalse(fastDupProps.containsKey("prompt"), "fastOpsTools must physically strip prompt from canvas_duplicate_node");

        // 2. 深轨导演工具集：仅 9 个精简创作工具，剔除剪辑台/播控/撤销/缩放等机械噪音
        List<Map<String, Object>> dirTools = FlowToolSchemas.directorTools();
        assertEquals(9, dirTools.size());
        Set<String> dirNames = dirTools.stream()
                .map(t -> String.valueOf(((Map<String, Object>) t.get("function")).get("name")))
                .collect(Collectors.toSet());
        assertTrue(dirNames.contains("canvas_create_tool_node"));
        assertTrue(dirNames.contains("flow_clarify"));
        assertTrue(dirNames.contains("canvas_inspect_nodes"));
        assertFalse(dirNames.contains("canvas_media_control"));
        assertFalse(dirNames.contains("canvas_undo_redo"));
        assertFalse(dirNames.contains("canvas_prepare_run"));
        assertFalse(dirNames.contains("canvas_fit_viewport"));
        assertFalse(dirNames.contains(FlowToolSchemas.HANDOFF_TO_DIRECTOR_TOOL));
        Map<String, Object> dirCreate = findToolFunction(dirTools, "canvas_create_tool_node");
        Map<String, Object> dirCreateProps = (Map<String, Object>) ((Map<String, Object>) dirCreate.get("parameters")).get("properties");
        assertFalse(dirCreateProps.containsKey("count"), "directorTools canvas_create_tool_node must strip count to prevent duplicate twin character cards");

        // 3. 温度与思考上限：导演轨 temperature=0.75 + qwen4-max 透传 thinking_budget=4096；快轨操控保持 0.05
        FlowFastRouterService svc = newRouterService(mock(AssetStorage.class), mock(VisualReferenceVlmService.class));
        Map<String, Object> deepBody = svc.buildChatBody("qwen/qwen4-max", "tokengine", List.of(), dirTools, 12288, true, 4096, true);
        assertEquals(0.75, deepBody.get("temperature"));
        assertEquals(4096, deepBody.get("thinking_budget"));
        Map<String, Object> fastBody = svc.buildChatBody("qwen4-35b-a3b", "dashscope", List.of(), fastTools, 8192, true, 128, false);
        assertEquals(0.05, fastBody.get("temperature"));
        assertEquals(128, fastBody.get("thinking_budget"));

        // 4. 深轨拓扑剥离剪辑台、鼠标轨迹与四邻机械噪音，保留语义分组与焦点
        String rawTopo = "[画布拓扑(2节点)]\ng1「短片《重复》」(8项):\n  [主标] 短片《重复》\n[焦点状态] 焦点:#1 | 近期鼠标指过:#1 -> #2 | 左:无 右:#2 上:无 下:无\n[剪辑台] 3镜 共12.0s";
        String cleaned = FlowFastRouterService.stripMechanicalNoiseForDirector(rawTopo);
        assertTrue(cleaned.contains("g1「短片《重复》」"));
        assertTrue(cleaned.contains("焦点:#1"));
        assertFalse(cleaned.contains("近期鼠标指过"));
        assertFalse(cleaned.contains("左:无"));
        assertFalse(cleaned.contains("[剪辑台]"));
    }

    private FlowFastRouterService newRouterService(AssetStorage storage, VisualReferenceVlmService vlm) {
        return new FlowFastRouterService(
                mock(WorkspaceNodeService.class),
                mock(ApiKeyResolver.class),
                storage,
                vlm,
                mock(FlowTraceLogger.class),
                mock(PersonalizationContextService.class),
                new PlatformModelCatalog("", "", "", "", "", ""),
                objectMapper
        );
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> findToolFunction(List<Map<String, Object>> tools, String name) {
        return tools.stream()
                .map(t -> (Map<String, Object>) t.get("function"))
                .filter(fn -> name.equals(fn.get("name")))
                .findFirst()
                .orElseThrow(() -> new AssertionError("Missing tool schema: " + name));
    }
}
