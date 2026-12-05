package com.aigc.platform.onboarding;

import jakarta.persistence.*;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;

/**
 * 新手引导进度：只记录用户的「跳过」动作。
 * 完成状态由业务数据实时推导（建项目、有剧本、有分镜…），避免前端漏报或造假。
 */
@Entity
@Table(name = "onboarding_progress",
        uniqueConstraints = @UniqueConstraint(name = "uk_onboarding_user_step",
                columnNames = {"user_id", "step_key"}))
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class OnboardingProgress {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Column(name = "step_key", nullable = false, length = 64)
    private String stepKey;

    /** SKIPPED / DONE（DONE 一般不落库，由推导得出） */
    @Column(nullable = false, length = 16)
    private String status;

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;
}
