package com.aigc.platform.workshop;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * 画布工作流历史版本快照（手动快照 / 自动保护 / 恢复前备份 / 对比分支备份）
 */
@Entity
@Table(name = "workspace_workflow_version", indexes = {
        @Index(name = "idx_ws_wf_ver_project_created", columnList = "project_id,created_at")
})
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class WorkspaceWorkflowVersion {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "project_id", nullable = false)
    private Long projectId;

    /** 对应快照时的图版本号 */
    @Column(name = "version_no", nullable = false)
    private Long versionNo;

    /** 快照标签（如「手动保存」「恢复前备份」「改版前分支快照」） */
    @Column(name = "label", length = 120)
    private String label;

    /** 触发方式：AUTO / MANUAL / PRE_RESTORE / BRANCH_SNAPSHOT */
    @Column(name = "trigger_type", length = 32, nullable = false)
    private String triggerType;

    /** 完整画布工作流 JSON */
    @Column(name = "graph_json", columnDefinition = "TEXT", nullable = false)
    private String graphJson;

    /** 节点数量摘要 */
    @Column(name = "node_count")
    private Integer nodeCount;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;
}
