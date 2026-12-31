package com.aigc.platform.workshop;

import com.aigc.platform.flow.FlowFastRouterService;
import com.aigc.platform.shared.common.FileController;
import com.aigc.platform.shared.common.SqliteBusyRetry;
import com.aigc.platform.shared.context.UserContext;
import com.aigc.platform.shared.storage.AssetStorage;
import com.aigc.platform.shared.storage.LocalFileStorage;
import com.aigc.platform.shared.task.GenerationJob;
import com.aigc.platform.shared.task.GenerationJobRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.time.LocalDateTime;
import java.util.*;
import java.util.concurrent.atomic.AtomicLong;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/**
 * 项目文件夹文件系统核心行为验收测试：
 * 1. 同项目下多画布共享素材库（ASSET/GROUP/DOCUMENT），但剪辑台（EDIT）严格归属各自画布私有；
 * 2. 画布成果入库即固化到 folder/{folderId}/...，彻底删除来源画布不会误删共享素材；
 * 3. 独立画布移入项目时自动打包原有素材并保 ID 固化；
 * 4. 项目内画布移出项目时自动将台面图谱与私有剪辑台引用的 folder/{folderId}/... 文件固化到 workspace/{canvasId}/...，
 *    并解绑旧素材库弱指针，即使原项目随后被彻底清除也不裂图。
 */
class ProjectFolderFileSystemTest {

    @TempDir
    Path tempDir;

    @AfterEach
    void tearDown() {
        UserContext.clear();
    }

    @Test
    @SuppressWarnings("unchecked")
    void sharedVaultPrivateEditsArchiveSolidificationAndCanvasMoves() {
        UserContext.setUserId(100L);
        ObjectMapper objectMapper = new ObjectMapper();
        AssetStorage storage = new LocalFileStorage(tempDir.toString());

        Map<Long, ProjectFolder> folders = new LinkedHashMap<>();
        Map<Long, Project> projects = new LinkedHashMap<>();
        Map<Long, WorkspaceNode> nodes = new LinkedHashMap<>();
        Map<Long, WorkspaceWorkflowGraph> graphs = new LinkedHashMap<>();
        AtomicLong seq = new AtomicLong(1);

        ProjectFolderRepository folderRepo = mock(ProjectFolderRepository.class);
        when(folderRepo.save(any(ProjectFolder.class))).thenAnswer(inv -> {
            ProjectFolder f = inv.getArgument(0);
            if (f.getId() == null) f.setId(seq.getAndIncrement());
            folders.put(f.getId(), f);
            return f;
        });
        when(folderRepo.findById(anyLong())).thenAnswer(inv -> Optional.ofNullable(folders.get(inv.getArgument(0))));
        doAnswer(inv -> {
            ProjectFolder f = inv.getArgument(0);
            folders.remove(f.getId());
            return null;
        }).when(folderRepo).delete(any(ProjectFolder.class));

        ProjectRepository projectRepo = mock(ProjectRepository.class);
        when(projectRepo.save(any(Project.class))).thenAnswer(inv -> {
            Project p = inv.getArgument(0);
            if (p.getId() == null) p.setId(seq.getAndIncrement());
            projects.put(p.getId(), p);
            return p;
        });
        when(projectRepo.findById(anyLong())).thenAnswer(inv -> Optional.ofNullable(projects.get(inv.getArgument(0))));
        when(projectRepo.findByFolderId(anyLong())).thenAnswer(inv -> {
            Long fid = inv.getArgument(0);
            return projects.values().stream().filter(p -> fid.equals(p.getFolderId())).toList();
        });
        when(projectRepo.findByFolderIdAndDeletedAtIsNullOrderByUpdatedAtDescCreatedAtDesc(anyLong())).thenAnswer(inv -> {
            Long fid = inv.getArgument(0);
            return projects.values().stream()
                    .filter(p -> fid.equals(p.getFolderId()) && p.getDeletedAt() == null)
                    .toList();
        });
        doAnswer(inv -> {
            Project p = inv.getArgument(0);
            projects.remove(p.getId());
            return null;
        }).when(projectRepo).delete(any(Project.class));

        WorkspaceNodeRepository nodeRepo = mock(WorkspaceNodeRepository.class);
        when(nodeRepo.save(any(WorkspaceNode.class))).thenAnswer(inv -> {
            WorkspaceNode n = inv.getArgument(0);
            if (n.getId() == null) n.setId(seq.getAndIncrement());
            nodes.put(n.getId(), n);
            return n;
        });
        when(nodeRepo.saveAll(anyIterable())).thenAnswer(inv -> {
            List<WorkspaceNode> out = new ArrayList<>();
            for (Object obj : (Iterable<?>) inv.getArgument(0)) {
                WorkspaceNode n = (WorkspaceNode) obj;
                if (n.getId() == null) n.setId(seq.getAndIncrement());
                nodes.put(n.getId(), n);
                out.add(n);
            }
            return out;
        });
        when(nodeRepo.findById(anyLong())).thenAnswer(inv -> Optional.ofNullable(nodes.get(inv.getArgument(0))));
        when(nodeRepo.findByProjectIdOrderBySortOrderAscIdAsc(anyLong())).thenAnswer(inv -> {
            Long pid = inv.getArgument(0);
            return nodes.values().stream().filter(n -> pid.equals(n.getProjectId())).toList();
        });
        when(nodeRepo.findByProjectIdAndFolderIdIsNullOrderBySortOrderAscIdAsc(anyLong())).thenAnswer(inv -> {
            Long pid = inv.getArgument(0);
            return nodes.values().stream().filter(n -> pid.equals(n.getProjectId()) && n.getFolderId() == null).toList();
        });
        when(nodeRepo.findByProjectIdAndFolderIdIsNullAndNodeTypeNotOrderBySortOrderAscIdAsc(anyLong(), any())).thenAnswer(inv -> {
            Long pid = inv.getArgument(0);
            WorkspaceNode.NodeType ex = inv.getArgument(1);
            return nodes.values().stream()
                    .filter(n -> pid.equals(n.getProjectId()) && n.getFolderId() == null && n.getNodeType() != ex)
                    .toList();
        });
        when(nodeRepo.findByProjectIdAndNodeTypeOrderBySortOrderAscIdAsc(anyLong(), any())).thenAnswer(inv -> {
            Long pid = inv.getArgument(0);
            WorkspaceNode.NodeType t = inv.getArgument(1);
            return nodes.values().stream()
                    .filter(n -> pid.equals(n.getProjectId()) && n.getNodeType() == t)
                    .toList();
        });
        when(nodeRepo.findByFolderIdAndNodeTypeNotOrderBySortOrderAscIdAsc(anyLong(), any())).thenAnswer(inv -> {
            Long fid = inv.getArgument(0);
            WorkspaceNode.NodeType ex = inv.getArgument(1);
            return nodes.values().stream()
                    .filter(n -> fid.equals(n.getFolderId()) && n.getNodeType() != ex)
                    .toList();
        });
        when(nodeRepo.findByFolderIdAndParentIdAndNodeTypeNotOrderBySortOrderAscIdAsc(anyLong(), any(), any())).thenAnswer(inv -> {
            Long fid = inv.getArgument(0);
            Long parentId = inv.getArgument(1);
            WorkspaceNode.NodeType ex = inv.getArgument(2);
            return nodes.values().stream()
                    .filter(n -> fid.equals(n.getFolderId()) && Objects.equals(parentId, n.getParentId()) && n.getNodeType() != ex)
                    .toList();
        });
        when(nodeRepo.findByProjectIdAndParentIdOrderBySortOrderAscIdAsc(anyLong(), any())).thenAnswer(inv -> {
            Long pid = inv.getArgument(0);
            Long parentId = inv.getArgument(1);
            return nodes.values().stream()
                    .filter(n -> pid.equals(n.getProjectId()) && Objects.equals(parentId, n.getParentId()))
                    .toList();
        });
        doAnswer(inv -> {
            Long pid = inv.getArgument(0);
            WorkspaceNode.NodeType t = inv.getArgument(1);
            nodes.values().removeIf(n -> pid.equals(n.getProjectId()) && n.getNodeType() == t);
            return null;
        }).when(nodeRepo).deleteByProjectIdAndNodeType(anyLong(), any());
        doAnswer(inv -> {
            Long fid = inv.getArgument(0);
            nodes.values().removeIf(n -> fid.equals(n.getFolderId()));
            return null;
        }).when(nodeRepo).deleteByFolderId(anyLong());

        WorkspaceWorkflowGraphRepository graphRepo = mock(WorkspaceWorkflowGraphRepository.class);
        when(graphRepo.findByProjectId(anyLong())).thenAnswer(inv -> Optional.ofNullable(graphs.get(inv.getArgument(0))));
        when(graphRepo.save(any(WorkspaceWorkflowGraph.class))).thenAnswer(inv -> {
            WorkspaceWorkflowGraph g = inv.getArgument(0);
            graphs.put(g.getProjectId(), g);
            return g;
        });
        doAnswer(inv -> {
            WorkspaceWorkflowGraph g = inv.getArgument(0);
            graphs.remove(g.getProjectId());
            return null;
        }).when(graphRepo).delete(any(WorkspaceWorkflowGraph.class));

        GenerationJobRepository jobRepo = mock(GenerationJobRepository.class);
        GenerationJob jobA = new GenerationJob();
        jobA.setId(555L);
        jobA.setUserId(100L);
        when(jobRepo.findById(555L)).thenReturn(Optional.of(jobA));
        when(jobRepo.findByTargetTypeAndTargetIdOrderByCreatedAtDesc(anyString(), anyLong())).thenReturn(List.of());

        ProjectAccessGuard guard = new ProjectAccessGuard(
                projectRepo, folderRepo,
                mock(EpisodeRepository.class), mock(ShotRepository.class),
                mock(ScriptRepository.class), mock(AssetRepository.class),
                mock(OutputRepository.class), mock(CanvasLayoutRepository.class),
                jobRepo
        );
        FileController fileController = new FileController(storage, guard);

        TransactionTemplate tx = mock(TransactionTemplate.class);
        when(tx.execute(any())).thenAnswer(inv -> ((TransactionCallback<?>) inv.getArgument(0)).doInTransaction(null));
        SqliteBusyRetry retry = new SqliteBusyRetry();
        ObjectProvider<FlowFastRouterService> routerProvider = mock(ObjectProvider.class);

        WorkspaceNodeService wsNodeService = new WorkspaceNodeService(
                nodeRepo, projectRepo,
                mock(ScriptRepository.class), mock(SettingRepository.class),
                mock(EpisodeRepository.class), mock(ShotRepository.class),
                mock(OutputRepository.class), mock(AssetRepository.class),
                storage, objectMapper, retry, tx, fileController, routerProvider
        );

        ProjectService projectService = new ProjectService(
                projectRepo, folderRepo,
                mock(SettingRepository.class), jobRepo,
                null, mock(EpisodeRepository.class),
                mock(ShotRepository.class), mock(ShotAssetSnapshotRepository.class),
                mock(CanvasLayoutRepository.class), mock(ScriptRepository.class),
                graphRepo, mock(WorkspaceWorkflowVersionRepository.class),
                nodeRepo, mock(AssetRepository.class), objectMapper, routerProvider
        );
        ReflectionTestUtils.setField(projectService, "storageRootDir", tempDir.toString());

        ProjectFolderService folderService = new ProjectFolderService(
                folderRepo, projectRepo, projectService, guard,
                nodeRepo, wsNodeService, graphRepo, storage, objectMapper, routerProvider
        );
        ReflectionTestUtils.setField(folderService, "storageRootDir", tempDir.toString());

        // 1. 创建项目文件夹及两张同项目画布 A、B
        Map<String, Object> folderDto = folderService.createFolder("《深海回响》TVC");
        Long folderId = (Long) folderDto.get("id");

        Project canvasA = projectService.createProject("01_角色定妆", Project.AspectRatio.RATIO_16_9,
                Project.ShowType.LIVE_ACTION, null, null, null, null, null, null, null, null, null, folderId);
        Project canvasB = projectService.createProject("02_深海潜艇", Project.AspectRatio.RATIO_16_9,
                Project.ShowType.LIVE_ACTION, null, null, null, null, null, null, null, null, null, folderId);

        // 2. 在画布 A 中归档一张 generated/555/... 产物到项目素材库，并建一个画布 A 私有剪辑台 EDIT
        String genRef = storage.put(new ByteArrayInputStream("hero-png-bytes".getBytes(StandardCharsets.UTF_8)),
                "image/png", "generated", "555");
        WorkspaceNodeController.CreateNodeRequest assetReq = new WorkspaceNodeController.CreateNodeRequest();
        assetReq.setNodeType(WorkspaceNode.NodeType.ASSET);
        assetReq.setTitle("主角定妆照");
        assetReq.setMediaKind(WorkspaceNode.MediaKind.IMAGE);
        assetReq.setTakesJson("[{\"id\":\"t1\",\"kind\":\"IMAGE\",\"fileRef\":\"" + genRef + "\",\"url\":\"/api/files/" + genRef + "\",\"status\":\"READY\"}]");
        WorkspaceNode sharedAsset = wsNodeService.createNode(canvasA.getId(), assetReq);

        WorkspaceNodeController.CreateNodeRequest editReqA = new WorkspaceNodeController.CreateNodeRequest();
        editReqA.setNodeType(WorkspaceNode.NodeType.EDIT);
        editReqA.setTitle("画布A剪辑");
        WorkspaceNode editA = wsNodeService.createNode(canvasA.getId(), editReqA);

        // 验证：入库后物理文件已固化至 folder/{folderId}/...
        assertEquals(folderId, sharedAsset.getFolderId());
        assertTrue(sharedAsset.getTakesJson().contains("folder/" + folderId + "/"),
                "Archived take must be solidified to folder scope: " + sharedAsset.getTakesJson());
        String folderFileRef = extractFirstFileRef(sharedAsset.getTakesJson(), "folder/" + folderId + "/");
        assertNotNull(folderFileRef);
        assertTrue(storage.exists(folderFileRef));
        assertTrue(fileController.canAccess(folderFileRef, 100L));

        // 验证跨租户拦截
        UserContext.setUserId(200L);
        assertFalse(fileController.canAccess(folderFileRef, 200L));
        UserContext.setUserId(100L);

        // 验证：画布 B 能看到共享素材，但看不到画布 A 的私有剪辑台 EDIT
        List<WorkspaceNode> visibleInB = wsNodeService.listOrBootstrap(canvasB.getId());
        assertTrue(visibleInB.stream().anyMatch(n -> n.getId().equals(sharedAsset.getId())), "Canvas B must see shared project material");
        assertFalse(visibleInB.stream().anyMatch(n -> n.getId().equals(editA.getId())), "Canvas B must NOT see Canvas A private EDIT");
        assertNull(editA.getFolderId(), "EDIT node must never be shared via folderId");

        // 验证：方案 A 项目文件夹封面优先取项目共享素材库（Vault）视觉资产，而非画布截图
        Map<String, Object> folderDetail = folderService.getFolderDetail(folderId);
        assertEquals("vault", folderDetail.get("coverSource"));
        List<?> folderPreviews = (List<?>) folderDetail.get("coverPreviews");
        assertNotNull(folderPreviews);
        assertTrue(folderPreviews.contains(folderFileRef), "Folder coverPreviews must prioritize Vault visual asset");

        // 3. 彻底删除画布 A：只删画布 A 的私有 EDIT，共享项目素材与 folder/{folderId}/... 文件纹丝不动
        projectService.moveToTrash(canvasA.getId());
        projectService.purgeProject(canvasA.getId());
        assertNotNull(nodes.get(sharedAsset.getId()), "Shared project material must survive canvas A purge");
        assertNull(nodes.get(editA.getId()), "Canvas A private EDIT must be deleted with canvas A");
        assertTrue(storage.exists(folderFileRef), "Solidified folder file must survive canvas A purge");

        // 4. 在画布 B 台面与私有剪辑台里引用该共享素材，然后把画布 B 移出项目成为独立画布
        graphs.put(canvasB.getId(), WorkspaceWorkflowGraph.builder()
                .projectId(canvasB.getId())
                .version(1L)
                .graphJson("{\"nodes\":[{\"id\":\"n1\",\"vaultNodeId\":" + sharedAsset.getId()
                        + ",\"outputFileRef\":\"" + folderFileRef + "\",\"outputUrl\":\"/api/files/" + folderFileRef + "\"}]}")
                .updatedAt(LocalDateTime.now())
                .build());
        WorkspaceNodeController.CreateNodeRequest editReqB = new WorkspaceNodeController.CreateNodeRequest();
        editReqB.setNodeType(WorkspaceNode.NodeType.EDIT);
        editReqB.setTitle("画布B剪辑");
        editReqB.setContentJson("{\"tracks\":[{\"clips\":[{\"fileRef\":\"" + folderFileRef + "\"}]}]}");
        WorkspaceNode editB = wsNodeService.createNode(canvasB.getId(), editReqB);

        Project movedOutB = folderService.moveCanvas(canvasB.getId(), null);
        assertNull(movedOutB.getFolderId());

        // 验证：画布 B 的图谱与剪辑台都已固化至 workspace/{canvasB}/...，且旧 vaultNodeId 已解绑
        String migratedGraph = graphs.get(canvasB.getId()).getGraphJson();
        assertFalse(migratedGraph.contains("folder/" + folderId + "/"), "Moved-out graph must not depend on old folder files");
        assertTrue(migratedGraph.contains("workspace/" + canvasB.getId() + "/"));
        assertFalse(migratedGraph.contains("vaultNodeId"));
        String migratedEdit = nodes.get(editB.getId()).getContentJson();
        assertTrue(migratedEdit.contains("workspace/" + canvasB.getId() + "/"));
        String solidifiedInB = extractFirstFileRef(migratedGraph, "workspace/" + canvasB.getId() + "/");
        assertNotNull(solidifiedInB);
        assertTrue(storage.exists(solidifiedInB));

        // 5. 即使原项目随后被彻底清除，已移出的画布 B 独立文件依然完好无损
        folderService.moveToTrash(folderId);
        folderService.purgeFolder(folderId);
        assertFalse(storage.exists(folderFileRef), "Old folder directory should be cleaned on folder purge");
        assertTrue(storage.exists(solidifiedInB), "Moved-out canvas B solidified file must survive old folder purge!");
    }

    private static String extractFirstFileRef(String text, String prefix) {
        int idx = text.indexOf(prefix);
        if (idx < 0) return null;
        int end = idx;
        while (end < text.length()) {
            char c = text.charAt(end);
            if (c == '"' || c == '\'' || c == ' ' || c == '}' || c == ']') break;
            end++;
        }
        return text.substring(idx, end);
    }
}
