package com.aigc.platform.workshop;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * 画布布局实体
 * 画布中心化重构（Phase 1）：把原 IndexedDB 本地画布持久化迁移到服务端。
 * 一行 = 一块画布的布局快照；业务内容（剧本/素材/分镜）仍在各自实体中，
 * 布局 JSON 只存空间信息（nodes/connections/backgroundMode/viewport）。
 */
@Entity
@Table(name = "canvas_layout", uniqueConstraints = @UniqueConstraint(name = "uk_canvas_layout_key", columnNames = "canvas_key"))
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class CanvasLayout {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 画布键：episode-<eid>（分集画布）或 canvas-<uid>（自由画布），全局唯一 */
    @Column(name = "canvas_key", nullable = false, length = 128)
    private String canvasKey;

    /** 所属项目 */
    @Column(name = "project_id")
    private Long projectId;

    /** 关联分集（episode-<eid> 画布必填，自由画布为 null） */
    @Column(name = "episode_id")
    private Long episodeId;

    /** 主画布标记（项目内唯一；仅服务端写入，客户端不可指定） */
    @Column(name = "is_main", nullable = false)
    @Builder.Default
    private Boolean isMain = false;

    /** 画布标题（冗余列，供列表展示与多画布切换） */
    @Column(nullable = false)
    @Builder.Default
    private String title = "未命名画布";

    /** 布局快照 JSON：{nodes, connections, backgroundMode, viewport} */
    @Column(name = "layout_json", columnDefinition = "TEXT")
    private String layoutJson;

    /** 乐观锁版本号：每次保存 +1，客户端 PUT 需携带已知的 version */
    @Column(name = "version", nullable = false)
    @Builder.Default
    private Integer version = 0;

    @Column(name = "created_at", nullable = false, updatable = false)
    @Builder.Default
    private LocalDateTime createdAt = LocalDateTime.now();

    @Column(name = "updated_at")
    private LocalDateTime updatedAt;
}
