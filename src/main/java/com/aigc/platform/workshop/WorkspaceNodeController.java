package com.aigc.platform.workshop;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.Data;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.List;
import java.util.Map;

/**
 * 统一项目工作台节点控制器（Flova 1.5 风格单数据源接口）
 *
 * - GET    /api/workshop/projects/{projectId}/workspace/nodes                 拉取全项目节点树（首次自动从剧本/主体/分镜初始化）
 * - POST   /api/workshop/projects/{projectId}/workspace/nodes                 新建节点（分组/序列/资产/文档/3D/剪辑）
 * - PUT    /api/workshop/projects/{projectId}/workspace/nodes/{nodeId}        更新节点元数据/容器移动/多版本/配方/文档/剪辑轨
 * - DELETE /api/workshop/projects/{projectId}/workspace/nodes/{nodeId}        删除节点及其子树
 * - POST   /api/workshop/projects/{projectId}/workspace/nodes/{nodeId}/duplicate 复制节点
 * - PUT    /api/workshop/projects/{projectId}/workspace/layout                批量更新画布坐标与排序
 * - POST   /api/workshop/projects/{projectId}/workspace/upload                上传媒体到指定节点或容器
 * - POST   /api/workshop/projects/{projectId}/workspace/edits/{editId}/export-video    剪辑台导出成片 MP4
 * - POST   /api/workshop/projects/{projectId}/workspace/edits/{editId}/export-jianying 剪辑台导出剪映草稿 ZIP
 * - GET    /api/workshop/projects/{projectId}/workspace/export-project        打包导出项目全部文档与素材 ZIP
 */
@RestController
@RequiredArgsConstructor
@RequestMapping("/api/workshop/projects/{projectId}/workspace")
public class WorkspaceNodeController {

    private final WorkspaceNodeService workspaceNodeService;
    private final WorkspaceWorkflowService workspaceWorkflowService;
    private final WorkspaceWorkflowCliService workspaceWorkflowCliService;
    private final WorkflowSseHub workflowSseHub;
    private final ProjectAccessGuard guard;

    private Long currentUserId(HttpServletRequest req) {
        Object attr = req.getAttribute("userId");
        return attr instanceof Number n ? n.longValue() : 1L;
    }

    @GetMapping("/nodes")
    public List<WorkspaceNode> listNodes(@PathVariable Long projectId) {
        guard.checkProject(projectId);
        return workspaceNodeService.listOrBootstrap(projectId);
    }

    @PostMapping("/nodes")
    public WorkspaceNode createNode(@PathVariable Long projectId, @RequestBody CreateNodeRequest req) {
        guard.checkProject(projectId);
        return workspaceNodeService.createNode(projectId, req);
    }

    @PutMapping("/nodes/{nodeId}")
    public WorkspaceNode updateNode(@PathVariable Long projectId,
                                    @PathVariable Long nodeId,
                                    @RequestBody UpdateNodeRequest req) {
        guard.checkProject(projectId);
        return workspaceNodeService.updateNode(projectId, nodeId, req);
    }

    @DeleteMapping("/nodes/{nodeId}")
    public Map<String, Object> deleteNode(@PathVariable Long projectId, @PathVariable Long nodeId) {
        guard.checkProject(projectId);
        workspaceNodeService.deleteNode(projectId, nodeId);
        return Map.of("ok", true);
    }

    @PostMapping("/nodes/{nodeId}/duplicate")
    public WorkspaceNode duplicateNode(@PathVariable Long projectId, @PathVariable Long nodeId) {
        guard.checkProject(projectId);
        return workspaceNodeService.duplicateNode(projectId, nodeId);
    }

    @PutMapping("/layout")
    public List<WorkspaceNode> batchLayout(@PathVariable Long projectId,
                                           @RequestBody BatchLayoutRequest req) {
        guard.checkProject(projectId);
        return workspaceNodeService.batchLayout(projectId, req.getItems());
    }

    @PostMapping("/upload")
    public WorkspaceNode uploadMedia(@PathVariable Long projectId,
                                     @RequestParam(required = false) Long parentId,
                                     @RequestParam(required = false) Long targetNodeId,
                                     @RequestParam("file") MultipartFile file) {
        guard.checkProject(projectId);
        return workspaceNodeService.uploadMedia(projectId, parentId, targetNodeId, file);
    }

    /** 画布临时媒体上传（本地灵感图物化/裁剪/摄像头录制动作视频，不写入正式素材树） */
    @PostMapping("/upload-ephemeral")
    public Map<String, Object> uploadEphemeral(@PathVariable Long projectId,
                                               @RequestParam("file") MultipartFile file) {
        guard.checkProject(projectId);
        return workspaceWorkflowService.uploadEphemeral(projectId, file);
    }

    /** 上传纯净画布截图封面（离屏 16:9 适配渲染，无四周按钮） */
    @PostMapping("/cover")
    public Map<String, Object> uploadCanvasCover(@PathVariable Long projectId,
                                                 @RequestParam("file") MultipartFile file) {
        guard.checkProject(projectId);
        return workspaceNodeService.updateCanvasCover(projectId, file);
    }

    /** 清空画布封面 */
    @DeleteMapping("/cover")
    public Map<String, Object> clearCanvasCover(@PathVariable Long projectId) {
        guard.checkProject(projectId);
        workspaceNodeService.clearCanvasCover(projectId);
        return Map.of("ok", true);
    }

    @PostMapping("/edits/{editId}/export-video")
    public ResponseEntity<StreamingResponseBody> exportEditVideo(@PathVariable Long projectId, @PathVariable Long editId) {
        guard.checkProject(projectId);
        WorkspaceNodeService.TempExportFile exported = workspaceNodeService.exportEditVideoMp4File(projectId, editId);
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.parseMediaType("video/mp4"));
        headers.setContentDisposition(ContentDisposition.attachment()
                .filename("export_" + projectId + "_" + editId + ".mp4", StandardCharsets.UTF_8).build());
        try {
            headers.setContentLength(exported.size());
        } catch (IOException e) {
            exported.close();
            throw new com.aigc.platform.shared.common.BusinessException("EXPORT_FAILED", "读取导出成片大小失败: " + e.getMessage());
        }
        StreamingResponseBody body = out -> {
            try (exported; InputStream is = Files.newInputStream(exported.file())) {
                is.transferTo(out);
            }
        };
        return ResponseEntity.ok().headers(headers).body(body);
    }

    @PostMapping("/edits/{editId}/render-to-canvas")
    public Map<String, Object> renderEditToCanvas(@PathVariable Long projectId, @PathVariable Long editId) {
        guard.checkProject(projectId);
        return workspaceNodeService.renderEditVideoToCanvas(projectId, editId);
    }

    @PostMapping("/edits/{editId}/export-jianying")
    public ResponseEntity<StreamingResponseBody> exportEditJianying(@PathVariable Long projectId, @PathVariable Long editId) {
        guard.checkProject(projectId);
        StreamingResponseBody body = workspaceNodeService.prepareJianyingDraftExport(projectId, editId);
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.parseMediaType("application/zip"));
        headers.setContentDisposition(ContentDisposition.attachment()
                .filename("jianying_draft_" + projectId + "_" + editId + ".zip", StandardCharsets.UTF_8).build());
        return ResponseEntity.ok().headers(headers).body(body);
    }

    @GetMapping("/export-project")
    public ResponseEntity<StreamingResponseBody> exportProjectFiles(@PathVariable Long projectId) {
        guard.checkProject(projectId);
        StreamingResponseBody body = workspaceNodeService.prepareProjectFilesExport(projectId);
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.parseMediaType("application/zip"));
        headers.setContentDisposition(ContentDisposition.attachment()
                .filename("project_" + projectId + "_files.zip", StandardCharsets.UTF_8).build());
        return ResponseEntity.ok().headers(headers).body(body);
    }

    @GetMapping("/workflow")
    public Map<String, Object> getWorkflowGraph(@PathVariable Long projectId) {
        guard.checkProject(projectId);
        return workspaceWorkflowService.getGraph(projectId);
    }

    @PutMapping("/workflow")
    public Map<String, Object> saveWorkflowGraph(@PathVariable Long projectId,
                                                 @RequestBody SaveWorkflowGraphRequest req) {
        guard.checkProject(projectId);
        return workspaceWorkflowService.saveGraph(projectId, req.getGraphJson(), req.getExpectedVersion(), req.getForce());
    }

    @GetMapping(value = "/workflow/events", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter streamWorkflowEvents(@PathVariable Long projectId, HttpServletResponse response) {
        guard.checkProject(projectId);
        response.setHeader("X-Accel-Buffering", "no");
        response.setHeader("Cache-Control", "no-cache");
        return workflowSseHub.subscribe(projectId);
    }

    @GetMapping("/workflow/versions")
    public List<Map<String, Object>> listWorkflowVersions(@PathVariable Long projectId) {
        guard.checkProject(projectId);
        return workspaceWorkflowService.listVersions(projectId);
    }

    @PostMapping("/workflow/versions")
    public Map<String, Object> createWorkflowVersion(@PathVariable Long projectId,
                                                     @RequestBody(required = false) CreateVersionRequest req) {
        guard.checkProject(projectId);
        return workspaceWorkflowService.createSnapshot(
                projectId,
                req != null ? req.getLabel() : null,
                req != null ? req.getTriggerType() : "MANUAL",
                req != null ? req.getGraphJson() : null
        );
    }

    @PostMapping("/workflow/versions/{versionId}/restore")
    public Map<String, Object> restoreWorkflowVersion(@PathVariable Long projectId,
                                                      @PathVariable Long versionId) {
        guard.checkProject(projectId);
        return workspaceWorkflowService.restoreVersion(projectId, versionId);
    }

    @PostMapping("/workflow/run-node")
    public Map<String, Object> runCanvasToolNode(@PathVariable Long projectId,
                                                 @RequestBody RunCanvasToolRequest req,
                                                 HttpServletRequest httpReq) {
        guard.checkProject(projectId);
        return workspaceWorkflowService.runCanvasToolNode(projectId, currentUserId(httpReq), req);
    }

    @GetMapping("/workflow/digest")
    public Map<String, Object> getWorkflowDigest(@PathVariable Long projectId,
                                                 HttpServletRequest httpReq) {
        guard.checkProject(projectId);
        return workspaceWorkflowCliService.getDigest(projectId, currentUserId(httpReq));
    }

    @GetMapping("/workflow/inspect")
    public Map<String, Object> inspectWorkflowTargets(@PathVariable Long projectId,
                                                      @RequestParam("ids") List<String> ids,
                                                      HttpServletRequest httpReq) {
        guard.checkProject(projectId);
        return workspaceWorkflowCliService.inspect(projectId, currentUserId(httpReq), ids);
    }

    @PostMapping("/workflow/ops")
    public Map<String, Object> applyWorkflowOps(@PathVariable Long projectId,
                                                @RequestBody WorkspaceWorkflowCliDtos.WorkflowOpsRequest req,
                                                HttpServletRequest httpReq) {
        guard.checkProject(projectId);
        return workspaceWorkflowCliService.applyOps(projectId, currentUserId(httpReq), req);
    }

    @PostMapping("/workflow/run-nodes")
    public Map<String, Object> runWorkflowNodes(@PathVariable Long projectId,
                                                @RequestBody WorkspaceWorkflowCliDtos.RunNodesRequest req,
                                                HttpServletRequest httpReq) {
        guard.checkProject(projectId);
        return workspaceWorkflowCliService.runNodes(projectId, currentUserId(httpReq), req);
    }

    @PostMapping("/workflow/build-timeline")
    public Map<String, Object> buildWorkflowTimeline(@PathVariable Long projectId,
                                                     @RequestBody WorkspaceWorkflowCliDtos.BuildTimelineRequest req,
                                                     HttpServletRequest httpReq) {
        guard.checkProject(projectId);
        return workspaceWorkflowCliService.buildTimeline(projectId, currentUserId(httpReq), req);
    }

    @PostMapping("/nodes/{nodeId}/save-to-library")
    public Asset saveNodeToLibrary(@PathVariable Long projectId, @PathVariable Long nodeId) {
        guard.checkProject(projectId);
        return workspaceWorkflowService.saveNodeToPersonalLibrary(projectId, guard.requireUserId(), nodeId);
    }

    @PostMapping("/import-library")
    public List<WorkspaceNode> importFromLibrary(@PathVariable Long projectId,
                                                 @RequestBody ImportLibraryRequest req) {
        guard.checkProject(projectId);
        return workspaceWorkflowService.importFromPersonalLibrary(projectId, guard.requireUserId(), req.getParentId(), req.getAssetIds());
    }

    // --- DTOs ---

    @Data
    public static class CreateNodeRequest {
        private Long parentId;
        private WorkspaceNode.NodeType nodeType;
        private WorkspaceNode.ScopeCategory scopeCategory;
        private WorkspaceNode.MediaKind mediaKind;
        private String title;
        private String description;
        private Integer sortOrder;
        private Double canvasX;
        private Double canvasY;
        private Double canvasW;
        private Double canvasH;
        private String favoriteTakeId;
        private String takesJson;
        private String recipesJson;
        private String contentJson;
    }

    @Data
    public static class UpdateNodeRequest {
        private Long parentId;
        private Boolean clearParent;
        private WorkspaceNode.ScopeCategory scopeCategory;
        private WorkspaceNode.MediaKind mediaKind;
        private String title;
        private String description;
        private Integer sortOrder;
        private Double canvasX;
        private Double canvasY;
        private Double canvasW;
        private Double canvasH;
        private String favoriteTakeId;
        private String takesJson;
        private String recipesJson;
        private String contentJson;
    }

    @Data
    public static class BatchLayoutRequest {
        private List<BatchLayoutItem> items;
    }

    @Data
    public static class BatchLayoutItem {
        private Long id;
        private Long parentId;
        private Boolean clearParent;
        private Integer sortOrder;
        private Double canvasX;
        private Double canvasY;
        private Double canvasW;
        private Double canvasH;
    }

    @Data
    public static class SaveWorkflowGraphRequest {
        private String graphJson;
        /** 可选：乐观锁期望版本号（新版 Flow 画布必传；旧版 /legacy 省略时兼容放行） */
        private Long expectedVersion;
        /** 可选：强制覆盖保存（忽略版本冲突） */
        private Boolean force;
    }

    @Data
    public static class CreateVersionRequest {
        private String label;
        private String triggerType;
        private String graphJson;
    }

    @Data
    public static class RunCanvasToolRequest {
        private String wfNodeId;
        private String toolId;
        private String mediaType;
        private String prompt;
        private String model;
        private String aspectRatio;
        private String resolution;
        private Integer durationSec;
        private Boolean audioOn;
        private String mode;
        /** 可选：前端已确定性解析的槽位提示，避免后端重复调 LLM 猜模式 */
        private Boolean hasStartFrame;
        private Boolean hasEndFrame;
        private Boolean hasRefVideo;
        private List<String> referenceFileRefs;
        /** 与 referenceFileRefs 等长的 @图N 标记；无标记的参考传空串 */
        private List<String> referenceLabels;
        /** 用户通过 / 挂载的技能 externalId，后端运行前预载技能正文 */
        private List<String> skillIds;
        /** 可选：本画布会话静音个性化注入（品味 DNA 与默认技能） */
        private Boolean personalizationMuted;
        /** 可选：显式跳过个人默认激活技能 */
        private Boolean skipDefaultSkills;
    }

    @Data
    public static class ImportLibraryRequest {
        private Long parentId;
        private List<Long> assetIds;
    }
}
