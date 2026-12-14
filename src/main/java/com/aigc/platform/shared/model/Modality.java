package com.aigc.platform.shared.model;

/**
 * 模型模态
 */
public enum Modality {
    TEXT,
    IMAGE,
    VIDEO,
    THREED,
    /** 音频（TTS / 配音 / 分轨） */
    AUDIO
}
