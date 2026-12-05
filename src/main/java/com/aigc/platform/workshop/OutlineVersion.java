package com.aigc.platform.workshop;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * 剧情大纲版本快照
 *
 * 手动点击保存、创作 Agent 生成/修改时各产生一版；当前生效大纲仍存于 project.outline_json。
 */
@Entity
@Table(name = "outline_version")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class OutlineVersion {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "project_id", nullable = false)
    private Long projectId;

    /** 版本号（从 1 递增） */
    @Column(name = "version_no", nullable = false)
    private Integer versionNo;

    /** 该版本的大纲 JSON */
    @Column(name = "outline_json", columnDefinition = "TEXT")
    private String outlineJson;

    /** 版本来源 */
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Source source;

    /** 相较上一版的变更（JSON 数组：[{field,type,before,after}]） */
    @Column(name = "change_summary", columnDefinition = "TEXT")
    private String changeSummary;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;

    public enum Source {
        /** 手动保存 */
        MANUAL,
        /** 创作 Agent 首次生成 */
        AGENT_CREATE,
        /** 创作 Agent 修改 */
        AGENT_EDIT
    }
}
