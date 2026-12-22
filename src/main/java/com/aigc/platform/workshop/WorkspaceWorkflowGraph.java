package com.aigc.platform.workshop;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * 项目画布工作流图持久化实体（与正式素材库 WorkspaceNode 解耦）
 * 保存全项目单画布上的源头节点、原子工具节点、连线、单层自由分组、视角与全局规范开关，
 * 让未存入素材区的试错草稿与工作流状态在刷新或跨设备打开后持续保留。
 */
@Entity
@Table(name = "workspace_workflow_graph", indexes = {
        @Index(name = "idx_ws_wf_project", columnList = "project_id", unique = true)
})
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class WorkspaceWorkflowGraph {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "project_id", nullable = false, unique = true)
    private Long projectId;

    /** 完整画布工作流 JSON：{ nodes, edges, groups, cam, globalSpecInject } */
    @Column(name = "graph_json", columnDefinition = "TEXT", nullable = false)
    private String graphJson;

    /** 乐观锁版本号（从 1 开始单调递增，防止并发/多标签页静默覆盖） */
    @Column(name = "version")
    @Builder.Default
    private Long version = 1L;

    @Column(name = "updated_at")
    private LocalDateTime updatedAt;
}
