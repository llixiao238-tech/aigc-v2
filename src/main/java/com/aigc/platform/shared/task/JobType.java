package com.aigc.platform.shared.task;

/**
 * 异步生成任务类型
 */
public enum JobType {

    /** 项目 AI 解析（基础文稿 → 总纲 + 设定） */
    PARSE_PROJECT,

    /** AI 剧本化 */
    SCRIPTIZE,

    /** AI 续写剧本 */
    CONTINUE_SCRIPT,

    /** AI 生成素材 */
    GENERATE_ASSET,

    /** AI 拆分分镜 */
    SPLIT_STORYBOARD,

    /** 生成帧图 */
    GENERATE_FRAME,

    /** 生成视频 */
    GENERATE_VIDEO
}
