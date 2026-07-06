package com.aigc.platform.workshop;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * 项目实体
 * 遵循「项目→分集→分镜」三级创作结构的最顶层
 */
@Entity
@Table(name = "project")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Project {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 项目名称 */
    @Column(nullable = false)
    private String name;

    /** 基础文稿（小说原文段落、原创灵感文本等） */
    @Column(name = "base_text", columnDefinition = "TEXT")
    private String baseText;

    /**
     * 总纲（JSON：世界观、势力关系、故事梗概、核心冲突）
     * 由 AI 解析生成
     */
    @Column(columnDefinition = "TEXT")
    private String synopsis;

    /** 项目状态 */
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    @Builder.Default
    private ProjectStatus status = ProjectStatus.DRAFT;

    @Column(name = "created_at", nullable = false, updatable = false)
    @Builder.Default
    private LocalDateTime createdAt = LocalDateTime.now();

    @Column(name = "updated_at")
    private LocalDateTime updatedAt;

    public enum ProjectStatus {
        /** AI 解析中 */
        PARSING,
        /** 草稿（AI 解析完成，待用户确认） */
        DRAFT,
        /** 已确认，可正常使用 */
        ACTIVE
    }
}
