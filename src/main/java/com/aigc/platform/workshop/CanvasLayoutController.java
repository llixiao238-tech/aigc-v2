package com.aigc.platform.workshop;

import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

/**
 * 画布布局控制器
 * 画布布局的服务端读写端点（画布中心化重构 Phase 1）：
 * - GET  /api/workshop/canvas-layouts?projectId=  项目内画布列表（含布局快照）
 * - PUT  /api/workshop/canvas-layouts/by-key/{canvasKey}  保存布局（upsert，version 乐观锁）
 */
@RestController
@RequiredArgsConstructor
@RequestMapping("/api/workshop/canvas-layouts")
public class CanvasLayoutController {

    private final CanvasLayoutService canvasLayoutService;
    private final ProjectAccessGuard guard;

    /**
     * 查询项目的画布布局列表
     */
    @GetMapping
    public List<CanvasLayout> list(@RequestParam(required = false) Long projectId) {
        if (projectId != null) {
            guard.checkProject(projectId);
            return canvasLayoutService.listByProject(projectId);
        }
        return canvasLayoutService.listByProjects(guard.ownedProjectIds());
    }

    /**
     * 保存画布布局（幂等创建 + 乐观锁更新；并发冲突返回 409）
     */
    @PutMapping("/by-key/{canvasKey}")
    public CanvasLayout save(@PathVariable String canvasKey, @RequestBody SaveLayoutRequest request) {
        guard.checkCanvasSave(canvasKey, request.getProjectId());
        return canvasLayoutService.saveLayout(canvasKey, request.getProjectId(), request.getTitle(),
                request.getLayoutJson(), request.getVersion());
    }

    /**
     * 画布历史版本列表（CV-01）
     */
    @GetMapping("/history")
    public List<Map<String, Object>> history(@RequestParam String canvasKey) {
        requireCanvas(canvasKey);
        return canvasLayoutService.listVersions(canvasKey);
    }

    /**
     * 手动留存版本快照（关键节点主动备份）
     */
    @PostMapping("/snapshot")
    public CanvasVersion snapshot(@RequestBody SnapshotRequest request) {
        CanvasLayout layout = requireCanvas(request.getCanvasKey());
        return canvasLayoutService.saveSnapshot(layout, request.getLabel(), guard.currentUserId());
    }

    /**
     * 回滚到指定历史版本
     */
    @PostMapping("/history/{versionId}/restore")
    public CanvasLayout restore(@PathVariable Long versionId) {
        CanvasVersion version = canvasLayoutService.getVersion(versionId);
        if (version.getProjectId() != null) {
            guard.checkProject(version.getProjectId());
        }
        return canvasLayoutService.restoreVersion(versionId, guard.currentUserId());
    }

    /** 校验当前用户对画布所属项目有访问权，返回画布布局 */
    private CanvasLayout requireCanvas(String canvasKey) {
        CanvasLayout layout = canvasLayoutService.findByKey(canvasKey);
        if (layout == null) {
            throw new com.aigc.platform.shared.common.BusinessException("NOT_FOUND", "画布不存在");
        }
        if (layout.getProjectId() != null) {
            guard.checkProject(layout.getProjectId());
        }
        return layout;
    }

    // --- DTO ---

    public static class SnapshotRequest {
        /** 画布键 */
        private String canvasKey;
        /** 版本备注（可选） */
        private String label;
        public String getCanvasKey() { return canvasKey; }
        public void setCanvasKey(String canvasKey) { this.canvasKey = canvasKey; }
        public String getLabel() { return label; }
        public void setLabel(String label) { this.label = label; }
    }

    public static class SaveLayoutRequest {
        /** 所属项目 id（自由画布归属用；分集画布以服务端解析为准） */
        private Long projectId;
        /** 画布标题 */
        private String title;
        /** 布局快照 JSON：{nodes, connections, backgroundMode, viewport} */
        private String layoutJson;
        /** 客户端已知的版本号（首次保存传 0） */
        private Integer version;

        public Long getProjectId() { return projectId; }
        public void setProjectId(Long projectId) { this.projectId = projectId; }
        public String getTitle() { return title; }
        public void setTitle(String title) { this.title = title; }
        public String getLayoutJson() { return layoutJson; }
        public void setLayoutJson(String layoutJson) { this.layoutJson = layoutJson; }
        public Integer getVersion() { return version; }
        public void setVersion(Integer version) { this.version = version; }
    }
}
