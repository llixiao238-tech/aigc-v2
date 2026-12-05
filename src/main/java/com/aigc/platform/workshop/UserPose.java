package com.aigc.platform.workshop;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * 用户角色姿态库（用户级，跨项目跨设备）
 * 存储导演台 Agent 生成 / 用户保存的姿态预设，params 为 14 关节参数 JSON
 */
@Entity
@Table(name = "user_pose")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class UserPose {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 归属用户 */
    @Column(name = "user_id", nullable = false)
    private Long userId;

    /** 姿态名称 */
    @Column(nullable = false)
    private String name;

    /** 14 关节参数 JSON（bodyHeight/bodyTilt/headY/headX/lShoulderZ/lShoulderX/lElbow/rShoulderZ/rShoulderX/rElbow/lHipX/lKnee/rHipX/rKnee） */
    @Column(columnDefinition = "TEXT", nullable = false)
    private String params;

    /** 姿态描述（Agent 生成时的自然语言说明，可为空） */
    @Column(columnDefinition = "TEXT")
    private String description;

    @Column(name = "created_at", nullable = false, updatable = false)
    @Builder.Default
    private LocalDateTime createdAt = LocalDateTime.now();
}
