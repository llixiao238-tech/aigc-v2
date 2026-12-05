package com.aigc.platform.workshop;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * 分集剧本版本快照
 * 与剧情大纲版本一致：日常编辑只覆盖正文，只有手动保存或 AI 生成/修改才产生版本。
 */
@Entity
@Table(name = "script_version")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ScriptVersion {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 归属剧本 */
    @Column(name = "script_id", nullable = false)
    private Long scriptId;

    /** 归属项目（便于校验与查询） */
    @Column(name = "project_id", nullable = false)
    private Long projectId;

    /** 归属分集，项目级剧本为空 */
    @Column(name = "episode_id")
    private Long episodeId;

    /** 版本号：同一剧本内从 1 递增 */
    @Column(name = "version_no", nullable = false)
    private Integer versionNo;

    /** 版本标题 */
    private String title;

    /** 版本正文快照 */
    @Column(columnDefinition = "TEXT")
    private String content;

    /** 字数（去空白） */
    @Column(name = "word_count")
    private Integer wordCount;

    /** 版本来源 */
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Source source;

    /** 相较上一版的变更摘要 */
    @Column(name = "change_summary", columnDefinition = "TEXT")
    private String changeSummary;

    @Column(name = "created_at")
    private LocalDateTime createdAt;

    public enum Source {
        /** 用户手动保存版本 */
        MANUAL,
        /** AI 生成初稿 */
        AGENT_CREATE,
        /** AI 修改 / 续写 */
        AGENT_EDIT,
        /** 文件导入 */
        UPLOAD
    }
}
