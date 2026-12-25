package com.aigc.platform.workshop;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * 素材实体
 * 统一实体，通过 scope 区分归属（项目内 / 素材库）
 */
@Entity
@Table(name = "asset", indexes = {
        @Index(name = "idx_asset_scope_owner_kind", columnList = "scope, owner_id, ip_kind")
})
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Asset {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 归属范围：项目内 / 素材库 */
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Scope scope;

    /** 所属项目 ID（scope=PROJECT 时归属，LIBRARY 时为 null） */
    @Column(name = "project_id")
    private Long projectId;

    /** 素材类别 */
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Category category;

    /** 素材名称 */
    @Column(nullable = false)
    private String name;

    /** 文件引用（逻辑路径或虚拟路径，如 mock://image/xxx.png） */
    @Column(name = "file_ref", nullable = false)
    private String fileRef;

    /** 标签（JSON 数组字符串，如 ["tag1","tag2"]） */
    @Column(columnDefinition = "TEXT")
    @Builder.Default
    private String tags = "[]";

    /** 源素材库素材 ID（库导入时记录源） */
    @Column(name = "source_library_asset_id")
    private Long sourceLibraryAssetId;

    /** MIME 类型 */
    @Column(name = "content_type")
    private String contentType;

    /** 缩略图文件引用（3D模型预览图等） */
    @Column(name = "thumbnail_ref")
    private String thumbnailRef;

    /** 归属用户 ID（个人资产库租户隔离；历史公开/系统资产可为 null） */
    @Column(name = "owner_id")
    private Long ownerId;

    /** 个人常驻 IP 类别（CHARACTER | STYLE | SCENE | PROP | VOICE；plain VARCHAR 避免 SQLite CHECK 锁死） */
    @Column(name = "ip_kind", length = 24)
    private String ipKind;

    /** 简短一致性特征备注（<=240 字符） */
    @Column(name = "description", length = 240)
    private String description;

    /** 是否置顶（null 视为 false） */
    @Column(name = "pinned")
    private Boolean pinned;

    /** Copy-on-Archive 来源项目 ID（弱引用，不建外键） */
    @Column(name = "source_project_id")
    private Long sourceProjectId;

    /** 扩展元数据 JSON（如来源弱指针、音色绑定等） */
    @Column(name = "meta_json", columnDefinition = "TEXT")
    private String metaJson;

    @Column(name = "created_at", nullable = false, updatable = false)
    @Builder.Default
    private LocalDateTime createdAt = LocalDateTime.now();

    /** 归属范围 */
    public enum Scope {
        /** 项目内素材 */
        PROJECT,
        /** 素材库 */
        LIBRARY
    }

    /** 素材类别 */
    public enum Category {
        /** 角色 */
        ROLE,
        /** 场景 */
        SCENE,
        /** 道具 */
        PROP,
        /** 其他 */
        OTHER,
        /** 作品（成片） */
        WORK,
        /** 3D模型（GLB） */
        THREE_D_MODEL,
        /** 音频（配音 / 音效 / BGM） */
        AUDIO,
        /** 视频 */
        VIDEO,
        /** 字幕文件 */
        SUBTITLE
    }
}
