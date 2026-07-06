package com.aigc.platform.shared.task;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * 生成任务实体
 * 每次模型调用对应一条 Job 记录，含状态机与结果
 */
@Entity
@Table(name = "generation_job")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class GenerationJob {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 任务类型 */
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private JobType type;

    /** 目标实体类型（如 Project / Episode / Shot / Setting） */
    @Column(name = "target_type")
    private String targetType;

    /** 目标实体 ID */
    @Column(name = "target_id")
    private Long targetId;

    /** 任务状态 */
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    @Builder.Default
    private JobStatus status = JobStatus.PENDING;

    /** 供应商标识 */
    private String provider;

    /** 模型标识 */
    @Column(name = "model_id")
    private String modelId;

    /** 输入参数（JSON） */
    @Column(columnDefinition = "TEXT")
    private String input;

    /** 结果（JSON 或文件引用） */
    @Column(columnDefinition = "TEXT")
    private String result;

    /** Token 消耗 */
    @Column(name = "token_cost")
    @Builder.Default
    private Integer tokenCost = 0;

    /** 重试次数 */
    @Column(name = "retry_count")
    @Builder.Default
    private Integer retryCount = 0;

    /** 错误信息 */
    @Column(columnDefinition = "TEXT")
    private String error;

    @Column(name = "created_at", nullable = false, updatable = false)
    @Builder.Default
    private LocalDateTime createdAt = LocalDateTime.now();

    @Column(name = "started_at")
    private LocalDateTime startedAt;

    @Column(name = "finished_at")
    private LocalDateTime finishedAt;

    /**
     * 标记为运行中
     */
    public void markRunning() {
        this.status = JobStatus.RUNNING;
        this.startedAt = LocalDateTime.now();
    }

    /**
     * 标记为成功
     */
    public void markSucceeded(String result, Integer tokenCost) {
        this.status = JobStatus.SUCCEEDED;
        this.result = result;
        this.tokenCost = tokenCost;
        this.finishedAt = LocalDateTime.now();
    }

    /**
     * 标记为失败
     */
    public void markFailed(String error) {
        this.status = JobStatus.FAILED;
        this.error = error;
        this.finishedAt = LocalDateTime.now();
    }

    /**
     * 标记为取消
     */
    public void markCancelled() {
        this.status = JobStatus.CANCELLED;
        this.finishedAt = LocalDateTime.now();
    }

    /**
     * 增加重试次数，返回是否还能重试
     */
    public boolean incrementRetry() {
        this.retryCount++;
        return this.retryCount <= MAX_RETRY;
    }

    /**
     * 重置为 PENDING 以便重试
     */
    public void resetForRetry() {
        this.status = JobStatus.PENDING;
        this.startedAt = null;
        this.finishedAt = null;
        this.error = null;
    }

    /**
     * 判断是否可重试
     */
    public boolean canRetry() {
        return this.retryCount < MAX_RETRY;
    }

    private static final int MAX_RETRY = 2;
}
