package com.aigc.platform.workshop;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * 角色配音配置
 * 按「项目 + 设定（角色）」绑定音色与语速、音调
 */
@Entity
@Table(name = "voice_profile")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class VoiceProfile {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 所属项目 */
    @Column(name = "project_id", nullable = false)
    private Long projectId;

    /** 关联的角色设定 */
    @Column(name = "setting_id")
    private Long settingId;

    /** 音色标识（供应商侧 voice_id） */
    @Column(name = "voice_id", length = 64)
    private String voiceId;

    /** 供应商：minimax / azure / 其他 */
    @Column(length = 32)
    private String provider;

    /** 语速，默认 1.0 */
    @Builder.Default
    private Double speed = 1.0;

    /** 音调，默认 1.0 */
    @Builder.Default
    private Double pitch = 1.0;

    /** 默认情绪 */
    @Column(name = "emotion_default", length = 32)
    private String emotionDefault;

    @Column(name = "created_at", nullable = false, updatable = false)
    @Builder.Default
    private LocalDateTime createdAt = LocalDateTime.now();

    @Column(name = "updated_at")
    private LocalDateTime updatedAt;
}
