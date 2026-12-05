package com.aigc.platform.workshop;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * 分集实体
 * 遵循「项目→分集→分镜」三级创作结构的中间层
 */
@Entity
@Table(name = "episode")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Episode {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 所属项目 */
    @Column(name = "project_id", nullable = false)
    private Long projectId;

    /** 分集名称 */
    @Column(nullable = false)
    private String name;

    /** 绑定的分集剧本 ID（可空） */
    @Column(name = "script_id")
    private Long scriptId;

    /** 分集状态 */
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    @Builder.Default
    private Status status = Status.PLANNING;

    /** 排序序号 */
    @Column(name = "sort_order", nullable = false)
    @Builder.Default
    private Integer sortOrder = 0;

    /** 来源：SYSTEM=系统预置（主画布），USER=用户新建 */
    @Enumerated(EnumType.STRING)
    @Column(name = "source")
    @Builder.Default
    private Source source = Source.USER;

    /** 本集实际消耗积分（由 TokenRecord 结算回写，用于剧集表展示） */
    @Column(name = "points_used")
    @Builder.Default
    private Long pointsUsed = 0L;

    @Column(name = "created_at", nullable = false, updatable = false)
    @Builder.Default
    private LocalDateTime createdAt = LocalDateTime.now();

    @Column(name = "updated_at")
    private LocalDateTime updatedAt;

    // ===== 计算字段（非持久化，API 返回时填充） =====

    /** 分镜总数 */
    @Transient
    @Builder.Default
    private Integer shotCount = 0;

    /** 定稿分镜数 */
    @Transient
    @Builder.Default
    private Integer finalCount = 0;

    /** 分集状态 */
    public enum Status {
        /** 筹备中 */
        PLANNING,
        /** 进行中 */
        IN_PROGRESS,
        /** 已完成 */
        COMPLETED
    }

    /** 分集来源 */
    public enum Source {
        /** 系统预置（项目主画布） */
        SYSTEM,
        /** 用户新建 */
        USER
    }
}
