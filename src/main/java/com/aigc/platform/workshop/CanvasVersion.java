package com.aigc.platform.workshop;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * 画布历史版本
 * 每次画布保存按节流规则留存一份布局快照，供误操作后回滚。
 * 每块画布最多保留 {@code MAX_VERSIONS_PER_CANVAS} 份，超出按时间淘汰最旧的一份。
 */
@Entity
@Table(name = "canvas_version", indexes = @Index(name = "idx_canvas_version_key", columnList = "canvas_key"))
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class CanvasVersion {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 画布键（对应 canvas_layout.canvas_key） */
    @Column(name = "canvas_key", nullable = false, length = 128)
    private String canvasKey;

    /** 所属项目 */
    @Column(name = "project_id")
    private Long projectId;

    /** 快照对应时的布局版本号 */
    @Column(name = "layout_version", nullable = false)
    private Integer layoutVersion;

    /** 快照时的画布标题 */
    @Column(length = 128)
    private String title;

    /** 布局 JSON 快照 */
    @Column(name = "layout_json", columnDefinition = "TEXT")
    private String layoutJson;

    /** 操作人（手动快照 / 恢复前备份时记录） */
    @Column(name = "created_by")
    private Long createdBy;

    /** 版本备注（手动命名或自动说明） */
    @Column(length = 128)
    private String label;

    @Column(name = "created_at", nullable = false, updatable = false)
    @Builder.Default
    private LocalDateTime createdAt = LocalDateTime.now();
}
