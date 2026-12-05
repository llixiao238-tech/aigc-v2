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

    /** 素材提示词（专为AI图片生成优化的视觉描述，优先于 description 用于生图） */
    @Column(name = "image_prompt", columnDefinition = "TEXT")
    private String imagePrompt;

    /** 生成的图片文件引用 */
    @Column(name = "file_ref")
    private String fileRef;

    // ===== 设定集专业字段（旧数据为 NULL，前端按空态降级） =====

    /** 结构化属性（JSON 对象字符串：性别/年龄/外貌/服饰/性格/音色等） */
    @Column(name = "attributes_json", columnDefinition = "TEXT")
    private String attributesJson;

    /** 参考图组（JSON 数组字符串，存 Asset.fileRef 或 URL） */
    @Column(name = "ref_image_refs", columnDefinition = "TEXT")
    private String refImageRefs;

    /** 三视图（JSON 对象字符串：front/side/back 文件引用） */
    @Column(name = "three_view_refs", columnDefinition = "TEXT")
    private String threeViewRefs;

    /** 绑定音色 ID（配音时按角色自动匹配） */
    @Column(name = "voice_id", length = 64)
    private String voiceId;

    /** 参考音频（用户上传的本地参考音频文件引用，用于绑定主体音色素材） */
    @Column(name = "reference_audio_ref", columnDefinition = "TEXT")
    private String referenceAudioRef;

    /** 多音频素材（JSON 数组字符串：[{name, fileRef}]，角色可挂多条音色素材） */
    @Column(name = "audio_refs", columnDefinition = "TEXT")
    private String audioRefs;

    /** 是否锁定形象：1 锁定（生成时强制参考），0/空 不锁定 */
    @Column(name = "locked")
    private Integer locked;

    /** 最后更新时间 */
    @Column(name = "updated_at")
    private java.time.LocalDateTime updatedAt;

    public enum Category {
        ROLE,
        SCENE,
        PROP,
        STORY_SUMMARY,
        ART_STYLE,
        OTHER
    }
}
