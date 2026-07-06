package com.aigc.platform.workshop;

import jakarta.persistence.*;
import lombok.*;

/**
 * 设定实体
 * 按角色/场景/道具/其他四类分类
 */
@Entity
@Table(name = "setting")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Setting {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 所属项目 */
    @Column(name = "project_id", nullable = false)
    private Long projectId;

    /** 设定类别 */
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Category category;

    /** 设定名称 */
    @Column(nullable = false)
    private String name;

    /** 设定描述 */
    @Column(columnDefinition = "TEXT")
    private String description;

    public enum Category {
        ROLE,
        SCENE,
        PROP,
        OTHER
    }
}
