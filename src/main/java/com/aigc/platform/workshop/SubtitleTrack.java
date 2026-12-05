package com.aigc.platform.workshop;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * 分集字幕轨
 * 保存字幕文件引用与样式配置，合成分片时按此烧录
 */
@Entity
@Table(name = "subtitle_track")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class SubtitleTrack {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 所属分集 */
    @Column(name = "episode_id", nullable = false)
    private Long episodeId;

    /** 字幕格式：srt / ass / vtt */
    @Column(length = 16)
    private String format;

    /** 字幕文件引用 */
    @Column(name = "file_ref", columnDefinition = "TEXT")
    private String fileRef;

    /** 字幕样式（JSON：字号/颜色/描边/位置/安全区） */
    @Column(name = "style_json", columnDefinition = "TEXT")
    private String styleJson;

    /** 版本号，从 1 递增 */
    @Column(nullable = false)
    @Builder.Default
    private Integer version = 1;

    @Column(name = "created_at", nullable = false, updatable = false)
    @Builder.Default
    private LocalDateTime createdAt = LocalDateTime.now();
}
