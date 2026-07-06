package com.aigc.platform.workshop;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * 分镜实体
 * 分集下的最小创作单元，含描述、提示词和生成状态
 */
@Entity
@Table(name = "shot")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Shot {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 所属分集 */
    @Column(name = "episode_id", nullable = false)
    private Long episodeId;

    /** 排序序号 */
    @Column(name = "sort_order", nullable = false)
    @Builder.Default
    private Integer sortOrder = 0;

    /** 分镜描述 */
    @Column(columnDefinition = "TEXT")
    private String description;

    /** 生成提示词 */
    @Column(columnDefinition = "TEXT")
    private String prompt;

    /** 分镜状态 */
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    @Builder.Default
    private Status status = Status.DRAFT;

    /** 最终输出素材 ID（可空） */
    @Column(name = "final_output_id")
    private Long finalOutputId;

    @Column(name = "created_at", nullable = false, updatable = false)
    @Builder.Default
    private LocalDateTime createdAt = LocalDateTime.now();

    @Column(name = "updated_at")
    private LocalDateTime updatedAt;

    /** 分镜状态 */
    public enum Status {
        /** 草稿 */
        DRAFT,
        /** 就绪 */
        READY,
        /** 生成中 */
        GENERATING,
        /** 已完成 */
        COMPLETED
    }
}
