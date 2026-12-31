package com.aigc.platform.workshop;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * 项目文件夹实体（单层项目空间，不可嵌套）
 * - 画布库根视图可并存「项目文件夹」与「独立画布」；
 * - 同一项目文件夹内的多张画布共享同一套项目素材库（WorkspaceNode，不含剪辑台 EDIT）；
 * - 物理入库素材固化于 data/folder/{folderId}/...，彻底删除单张画布不会误删项目共享素材。
 */
@Entity
@Table(name = "project_folder", indexes = {
        @Index(name = "idx_project_folder_owner", columnList = "owner_id")
})
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ProjectFolder {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 归属用户 ID（数据隔离） */
    @Column(name = "owner_id", nullable = false)
    private Long ownerId;

    /** 项目名称 */
    @Column(nullable = false, length = 128)
    private String name;

    /** 可选封面（为空时前端/接口自动聚合内部最近画布封面） */
    @Column(name = "cover_image")
    private String coverImage;

    /** 项目状态（ACTIVE 进行中 / COMPLETED 已完成） */
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 32)
    @Builder.Default
    private Project.ProjectStatus status = Project.ProjectStatus.ACTIVE;

    /** 移入回收站时间（null = 未删除；软删除可恢复） */
    @Column(name = "deleted_at")
    private LocalDateTime deletedAt;

    @Column(name = "created_at", nullable = false, updatable = false)
    @Builder.Default
    private LocalDateTime createdAt = LocalDateTime.now();

    @Column(name = "updated_at")
    private LocalDateTime updatedAt;
}
