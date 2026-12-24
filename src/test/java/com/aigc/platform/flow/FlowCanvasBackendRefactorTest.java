package com.aigc.platform.flow;

import com.aigc.platform.account.PlatformModelCatalog;
import com.aigc.platform.agent.AgentLlmClient;
import com.aigc.platform.shared.common.BusinessException;
import com.aigc.platform.shared.common.FileController;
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
import com.aigc.platform.workshop.WorkspaceNodeRepository;
import com.aigc.platform.workshop.WorkspaceNodeService;
import com.aigc.platform.workshop.WorkspaceWorkflowGraph;
import com.aigc.platform.workshop.WorkspaceWorkflowGraphRepository;
import com.aigc.platform.workshop.WorkspaceWorkflowService;
import com.aigc.platform.workshop.WorkspaceWorkflowVersion;
import com.aigc.platform.workshop.WorkspaceWorkflowVersionRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.atomic.AtomicReference;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/**
 * M5 后端核心底座回归测试：
 * 1. 同项目多画布节点真并行提交（WF_NODE 细粒度查重）与同节点防重复点击
 * 2. workspace_workflow_graph CAS 乐观锁防覆盖 + 历史快照恢复
 * 3. FileController 默认拒绝与 workspace/{projectId} 隔离
 * 4. FlowToolSchemas 20 工具静态契约与 Phase 2 新增原语完整性
 */
class FlowCanvasBackendRefactorTest {

    private final ObjectMapper objectMapper = new ObjectMapper();

    @Test
    void parallelCanvasNodesAllowedWhileSameWfNodeRejected() {
        GenerationJobRepository repo = mock(GenerationJobRepository.class);
        PlatformModelCatalog catalog = mock(PlatformModelCatalog.class);
        when(catalog.isDisabled(any())).thenReturn(false);
        when(repo.countActiveByUser(1L)).thenReturn(2L);
        // nodeA 已有活跃任务，nodeB / nodeC 无活跃任务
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
                mock(AgentLlmClient.class), mock(SkillLibraryRepository.class)
        );

        // 1. 过时 expectedVersion=2 提交必须被 409 CONFLICT 拦截
        BusinessException conflict = assertThrows(BusinessException.class,
                () -> svc.saveGraph(42L, "{\"nodes\":[{\"id\":\"stale\"}]}", 2L, false));
        assertEquals("CONFLICT", conflict.getCode());

        // 2. 正确 expectedVersion=3 提交成功并递增到 4
        Map<String, Object> ok = svc.saveGraph(42L, "{\"nodes\":[{\"id\":\"n2\"}]}", 3L, false);
        assertEquals(4L, ok.get("version"));

        // 3. 旧版 /legacy 未传 expectedVersion 时兼容放行并递增到 5
        Map<String, Object> legacyOk = svc.saveGraph(42L, "{\"nodes\":[{\"id\":\"n3\"}]}", null, false);
        assertEquals(5L, legacyOk.get("version"));

        // 4. 恢复快照 9 自动触发 PRE_RESTORE 备份并广播 SSE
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
    void flowToolSchemasExposesAll20StaticOrthogonalTools() {
        List<Map<String, Object>> tools = FlowToolSchemas.openAiTools();
        assertEquals(20, tools.size());
        Set<String> names = tools.stream()
                .map(t -> String.valueOf(((Map<String, Object>) t.get("function")).get("name")))
                .collect(Collectors.toSet());
        assertEquals(20, names.size());
        assertTrue(names.contains("canvas_search_nodes"));
        assertFalse(names.contains("canvas_branch_compare"), "branch compare is composed from atomic ops");
        assertTrue(names.contains("canvas_media_control"));
        assertTrue(names.contains("flow_clarify"));
        assertTrue(names.contains("flow_deep_think"));

        Map<String, Object> fitFn = (Map<String, Object>) tools.stream()
                .map(t -> (Map<String, Object>) t.get("function"))
                .filter(fn -> "canvas_fit_viewport".equals(fn.get("name")))
                .findFirst().orElseThrow();
        Map<String, Object> fitProps = (Map<String, Object>) ((Map<String, Object>) fitFn.get("parameters")).get("properties");
        Map<String, Object> modeProp = (Map<String, Object>) fitProps.get("mode");
        assertTrue(((List<?>) modeProp.get("enum")).contains("compare"), "canvas_fit_viewport must support explicit compare mode");

        Map<String, Object> clarifyFn = (Map<String, Object>) tools.stream()
                .map(t -> (Map<String, Object>) t.get("function"))
                .filter(fn -> "flow_clarify".equals(fn.get("name")))
                .findFirst().orElseThrow();
        Map<String, Object> props = (Map<String, Object>) ((Map<String, Object>) clarifyFn.get("parameters")).get("properties");
        assertTrue(props.containsKey("visual_swatches"), "flow_clarify must expose visual_swatches");

        Map<String, Object> createFn = (Map<String, Object>) tools.stream()
                .map(t -> (Map<String, Object>) t.get("function"))
                .filter(fn -> "canvas_create_tool_node".equals(fn.get("name")))
                .findFirst().orElseThrow();
        Map<String, Object> createProps = (Map<String, Object>) ((Map<String, Object>) createFn.get("parameters")).get("properties");
        assertTrue(createProps.containsKey("items"), "canvas_create_tool_node must expose heterogeneous items[]");
        assertTrue(createProps.containsKey("group_label"), "canvas_create_tool_node must expose group_label");
    }

    @Test
    void deepThinkJsonParserHandlesFencedJsonAndProseFallback() {
        String fenced = "```json\n{\"summary\":\"雨夜方案\",\"textCards\":[{\"title\":\"方向一\",\"content\":\"反转结局\"}]}\n```";
        Map<String, Object> parsed = FlowFastRouterService.parseDeepThinkJson(fenced, "plan_script", "测试", objectMapper);
        assertEquals("雨夜方案", parsed.get("summary"));
        assertInstanceOf(List.class, parsed.get("textCards"));

        Map<String, Object> refined = FlowFastRouterService.parseDeepThinkJson(
                "电影级低角度仰拍，@主角林晚 站在雨夜霓虹街角，[区域1] 换成生锈铁门",
                "refine_prompt",
                "润色",
                objectMapper
        );
        assertTrue(String.valueOf(refined.get("refinedPrompt")).contains("@主角林晚"));
        assertTrue(String.valueOf(refined.get("refinedPrompt")).contains("[区域1]"));
    }
}
