package com.aigc.platform.workshop;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * 统一项目工作台节点（Single Source of Truth）
 * 支撑左侧快捷定位资源树、列表视图、宫格视图、纯二维资源画布、预览抽屉及底部剪辑台。
 * 全部视图读写同一套项目节点树：画布拖拽仅更新 canvasX/Y/W/H，拖入容器仅更新 parentId 与 sortOrder。
 */
@Entity
@Table(name = "workspace_node", indexes = {
        @Index(name = "idx_ws_node_project", columnList = "project_id"),
        @Index(name = "idx_ws_node_parent", columnList = "parent_id"),
        @Index(name = "idx_ws_node_folder", columnList = "folder_id")
})
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class WorkspaceNode {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 所属项目/画布 ID（独立画布的素材与所有画布私有剪辑台 EDIT 均按此归属） */
    @Column(name = "project_id", nullable = false)
    private Long projectId;

    /** 所属项目文件夹 ID（非空 = 归属该项目文件夹共享素材库；剪辑台 EDIT 永远为 null） */
    @Column(name = "folder_id")
    private Long folderId;

    /** 父容器节点 ID（null 表示根级节点；容器最大嵌套 5 层） */
    @Column(name = "parent_id")
    private Long parentId;

    /** 节点类型 */
    @Enumerated(EnumType.STRING)
    @Column(name = "node_type", nullable = false, length = 32)
    private NodeType nodeType;

    /** 所属侧边快捷定位分类（供最左侧 48px Tab Rail 一键聚焦） */
    @Enumerated(EnumType.STRING)
    @Column(name = "scope_category", nullable = false, length = 32)
    @Builder.Default
    private ScopeCategory scopeCategory = ScopeCategory.OTHER;

    /** 媒体主类型（供筛选与图标展示） */
    @Enumerated(EnumType.STRING)
    @Column(name = "media_kind", nullable = false, length = 32)
    @Builder.Default
    private MediaKind mediaKind = MediaKind.NONE;

    /** 节点标题（支持行内重命名） */
    @Column(nullable = false, length = 255)
    private String title;

    /** 描述/分镜说明（支持 @ 引用标记） */
    @Column(columnDefinition = "TEXT")
    private String description;

    /** 在父容器内的排序序号（序列内即分镜/播放顺序） */
    @Column(name = "sort_order", nullable = false)
    @Builder.Default
    private Integer sortOrder = 0;

    /** 二维资源画布坐标（仅影响画布排布，不复制资产） */
    @Column(name = "canvas_x")
    private Double canvasX;

    @Column(name = "canvas_y")
    private Double canvasY;

    @Column(name = "canvas_w")
    private Double canvasW;

    @Column(name = "canvas_h")
    private Double canvasH;

    /** 资产组内被标星「喜欢」定稿的候选版本 ID */
    @Column(name = "favorite_take_id", length = 64)
    private String favoriteTakeId;

    /** 多候选版本列表 JSON：[{id, kind, fileRef, url, name, status, jobId, recipeVersion, prompt, model, aspectRatio, resolution, durationSec, seed, refFileRefs, creditsCost, createdAt}] */
    @Column(name = "takes_json", columnDefinition = "TEXT")
    private String takesJson;

    /** 配方版本历史 JSON：[{version, label, prompt, model, aspectRatio, resolution, durationSec, seed, mode, refFileRefs, createdAt}] */
    @Column(name = "recipes_json", columnDefinition = "TEXT")
    private String recipesJson;

    /** 类型扩展数据 JSON（文档 markdown、剪辑多轨 timeline JSON、3D 场景配置、分镜时长/标签等） */
    @Column(name = "content_json", columnDefinition = "TEXT")
    private String contentJson;

    /** 桥接旧实体的类型（SCRIPT / SETTING / EPISODE / SHOT / ASSET），便于无损兼容 */
    @Column(name = "legacy_entity_type", length = 32)
    private String legacyEntityType;

    /** 桥接旧实体的 ID */
    @Column(name = "legacy_entity_id")
    private Long legacyEntityId;

    @Column(name = "created_at", nullable = false, updatable = false)
    @Builder.Default
    private LocalDateTime createdAt = LocalDateTime.now();

    @Column(name = "updated_at")
    private LocalDateTime updatedAt;

    public enum NodeType {
        /** 无序分组容器（如 角色、场景、道具、参考） */
        GROUP,
        /** 有序序列容器（如 第1集分镜序列，承担分镜工作表职能） */
        SEQUENCE,
        /** 资产组（聚合同一镜头/主体的多版本图/视频/音频与配方） */
        ASSET,
        /** 文档（剧本、大纲、AGENTS.md、笔记、技能文档） */
        DOCUMENT,
        /** 3D 导演台场景节点 */
        SCENE_3D,
        /** 剪辑工程（多轨时间轴） */
        EDIT
    }

    public enum ScopeCategory {
        /** 文档与规范（剧本、大纲、AGENTS.md） */
        DOC,
        /** 主体设定（角色、场景、道具） */
        SUBJECT,
        /** 分镜序列（承担分镜工作表职能） */
        STORYBOARD,
        /** 零散素材、音频与 3D 场景 */
        MEDIA,
        /** 剪辑工程 */
        EDIT,
        /** 其他 */
        OTHER
    }

    public enum MediaKind {
        NONE,
        IMAGE,
        VIDEO,
        AUDIO,
        MUSIC,
        MIXED
    }
}
