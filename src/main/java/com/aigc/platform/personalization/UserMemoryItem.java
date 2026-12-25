package com.aigc.platform.personalization;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * 创作者原子偏好记忆条目（用户完全可控的编辑 / 置顶 / 启停 / 遗忘账本）
 *
 * <p>不使用 {@code @Enumerated}，{@code category}（VISUAL|DIRECTING|AVOID）与
 * {@code source}（MANUAL|FLOW_TURN|CANVAS_NODE）在服务层白名单校验。
 */
@Entity
@Table(name = "user_memory_item", indexes = {
        @Index(name = "idx_user_memory_user_active", columnList = "user_id, enabled, pinned, id")
})
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class UserMemoryItem {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    /** 记忆类别：VISUAL | DIRECTING | AVOID */
    @Column(name = "category", nullable = false, length = 24)
    @Builder.Default
    private String category = "VISUAL";

    /** 单条偏好正文（<=120 字） */
    @Column(name = "content", nullable = false, length = 120)
    private String content;

    @Column(name = "enabled", nullable = false)
    @Builder.Default
    private Boolean enabled = true;

    @Column(name = "pinned", nullable = false)
    @Builder.Default
    private Boolean pinned = false;

    /** 来源：MANUAL | FLOW_TURN | CANVAS_NODE */
    @Column(name = "source", nullable = false, length = 24)
    @Builder.Default
    private String source = "MANUAL";

    /** 来源项目 ID（可选，仅记录归属） */
    @Column(name = "source_project_id")
    private Long sourceProjectId;

    @Column(name = "created_at", nullable = false, updatable = false)
    @Builder.Default
    private LocalDateTime createdAt = LocalDateTime.now();

    @Column(name = "updated_at", nullable = false)
    @Builder.Default
    private LocalDateTime updatedAt = LocalDateTime.now();
}
