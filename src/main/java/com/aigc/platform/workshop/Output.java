package com.aigc.platform.workshop;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * 成品实体
 * 分镜生成的帧图/视频产物，含草稿/定稿状态
 */
@Entity
@Table(name = "output")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Output {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 所属分镜 ID */
    @Column(name = "shot_id", nullable = false)
    private Long shotId;

    /** 成品类型 */
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Type type;

    /** 文件引用（逻辑路径或虚拟路径，如 mock://image/xxx.png） */
    @Column(name = "file_ref", nullable = false, columnDefinition = "TEXT")
    private String fileRef;

    /** 素材名称（用户可编辑） */
    @Column(name = "name")
    private String name;

    /** 成品状态 */
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    @Builder.Default
    private Status status = Status.DRAFT;

    /** 关联的 Job ID */
    @Column(name = "job_id")
    private Long jobId;

    @Column(name = "created_at", nullable = false, updatable = false)
    @Builder.Default
    private LocalDateTime createdAt = LocalDateTime.now();

    /** 成品类型 */
    public enum Type {
        /** 帧图 */
        FRAME,
        /** 视频 */
        VIDEO
    }

    /** 成品状态 */
    public enum Status {
        /** 草稿 */
        DRAFT,
        /** 定稿 */
        FINAL
    }
}
