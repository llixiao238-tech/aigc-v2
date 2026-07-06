package com.aigc.platform.shared.token;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * Token 消耗记录
 * 每次 ModelAdapter.invoke() 调用自动写一条
 */
@Entity
@Table(name = "token_record")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class TokenRecord {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 关联的 Job ID */
    @Column(name = "job_id")
    private Long jobId;

    /** 消耗场景（如 PARSE_PROJECT、GENERATE_ASSET、SPLIT_STORYBOARD 等） */
    @Column(nullable = false)
    private String scene;

    /** Token 消耗数量 */
    @Column(name = "token_count", nullable = false)
    private Integer tokenCount;

    /** 是否为估算值 */
    @Column(name = "is_estimated")
    @Builder.Default
    private Boolean estimated = false;

    /** 生成结果文件引用（回链） */
    @Column(name = "result_file_ref", columnDefinition = "TEXT")
    private String resultFileRef;

    /** 发生时间 */
    @Column(name = "occurred_at", nullable = false, updatable = false)
    @Builder.Default
    private LocalDateTime occurredAt = LocalDateTime.now();
}
