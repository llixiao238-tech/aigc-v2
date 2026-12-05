package com.aigc.platform.skills;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * 技能参考文档（渐进式披露第三层）
 *
 * <p>列表与详情只返回名称和估算 token，正文 {@link #contentMd} 仅在用户点开时按需读取。
 * 正文需要来源站点登录态才能抓取，未抓到的条目 {@link #loaded} 为 false。
 */
@Entity
@Table(name = "skill_reference_item", uniqueConstraints = @UniqueConstraint(
        name = "uk_skill_reference", columnNames = {"skill_external_id", "name"}),
        indexes = @Index(name = "idx_skill_reference_skill", columnList = "skill_external_id"))
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class SkillReferenceItem {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 所属技能的外部 ID（skill_library_item.external_id） */
    @Column(name = "skill_external_id", nullable = false, length = 64)
    private String skillExternalId;

    @Column(nullable = false, length = 200)
    private String name;

    /** 参考文件相对路径（来源站点提供时记录） */
    @Column(length = 512)
    private String path;

    @Column(name = "token_estimate")
    @Builder.Default
    private Integer tokenEstimate = 0;

    @Column(name = "sort_order")
    @Builder.Default
    private Integer sortOrder = 0;

    /** 参考文档正文（Markdown） */
    @Column(name = "content_md", columnDefinition = "TEXT")
    private String contentMd;

    /** 正文是否已抓取 */
    @Column(nullable = false)
    @Builder.Default
    private Boolean loaded = false;

    @Column(name = "created_at", nullable = false, updatable = false)
    @Builder.Default
    private LocalDateTime createdAt = LocalDateTime.now();
}
