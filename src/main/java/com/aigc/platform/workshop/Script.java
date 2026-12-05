package com.aigc.platform.workshop;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * 剧本实体
 * 支持项目级（PROJECT）和分集级（EPISODE）两种范围
 */
@Entity
@Table(name = "script")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Script {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 所属项目 */
    @Column(name = "project_id", nullable = false)
    private Long projectId;

    /** 所属分集（scope=EPISODE 时必填，否则为 null） */
    @Column(name = "episode_id")
    private Long episodeId;

    /** 范围：项目级 / 分集级 */
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Scope scope;

    /** 集数编号（第X集） */
    @Column(name = "episode_no")
    private Integer episodeNo;

    /** 剧本标题（不含"第X集："前缀） */
    @Column(name = "title")
    private String title;

    /** 剧本正文 */
    @Column(columnDefinition = "TEXT")
    private String content;

    /** 来源 */
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Source source;

    @Column(name = "created_at", nullable = false, updatable = false)
    @Builder.Default
    private LocalDateTime createdAt = LocalDateTime.now();

    @Column(name = "updated_at")
    private LocalDateTime updatedAt;

    /** 剧本范围 */
    public enum Scope {
        /** 项目级 */
        PROJECT,
        /** 分集级 */
        EPISODE
    }

    /** 剧本来源 */
    public enum Source {
        /** AI 剧本化 */
        AI_SCRIPTIZE,
        /** AI 续写 */
        AI_CONTINUE,
        /** 手动创建 */
        MANUAL,
        /** 文件上传 */
        UPLOAD
    }
}
