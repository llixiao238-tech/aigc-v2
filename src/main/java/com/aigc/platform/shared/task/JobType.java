package com.aigc.platform.shared.task;

/**
 * 异步生成任务类型
 */
public enum JobType {

    /**
     * 项目 AI 解析（基础文稿 → 总纲 + 设定）
     * Phase 4（PB7）已退役：Handler 已删除、创建项目不再投递该任务。
     * 枚举值保留仅为历史 generation_job 行（type 按字符串持久化）反序列化，
     * 不可删除，否则旧项目任务列表查询会抛 IllegalArgumentException。
     */
    @Deprecated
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

    /** 局部重绘（编辑已有帧图） */
    EDIT_FRAME,

    /** 生成视频 */
    GENERATE_VIDEO,

    /** 剧集拼接（将多个定稿分镜视频合并为完整剧集） */
    COMPOSE_EPISODE,

    /**
     * 生成商品图（电商模块已下线：Handler 已删除）。
     * 枚举值保留仅为历史 generation_job 行（type 按字符串持久化）反序列化，
     * 不可删除，否则旧任务列表查询会抛 IllegalArgumentException。
     */
    @Deprecated
    GENERATE_PRODUCT_IMAGE,

    /** 生成商品文案（电商模块已下线，保留原因同上） */
    @Deprecated
    GENERATE_PRODUCT_COPY,

    /** 生成商品视频（电商模块已下线，保留原因同上） */
    @Deprecated
    COMMERCE_GENERATE_VIDEO,

    /**
     * 图像抠图（电商工具箱已下线：Handler 随之删除）。
     * 枚举值保留仅为历史 generation_job 行反序列化，不可删除。
     */
    @Deprecated
    IMAGE_CUTOUT,

    /** 图像扩图（电商工具箱已下线，保留原因同上） */
    @Deprecated
    IMAGE_EXPAND,

    /** 图像放大（电商工具箱已下线，保留原因同上） */
    @Deprecated
    IMAGE_UPSCALE,

    /** 图像换背景（电商工具箱已下线，保留原因同上） */
    @Deprecated
    IMAGE_REPLACE_BG,

    /** 生成3D模型（图生3D / 文生3D） */
    GENERATE_3D_MODEL,

    /** 剧本专业评估（11 维打分） */
    EVALUATE_SCRIPT,

    /** 角色三视图生成 */
    GENERATE_THREE_VIEW,

    /** 角色配音生成（TTS） */
    GENERATE_VOICE,

    /** 字幕生成（断句 + 时间轴） */
    GENERATE_SUBTITLE,

    /** 统一工作台：节点生图（Agent 或工作台直接发起，结果回写 WorkspaceNode.takes） */
    WORKSPACE_GENERATE_IMAGE,

    /** 统一工作台：节点生视频（Agent 或工作台直接发起，结果回写 WorkspaceNode.takes） */
    WORKSPACE_GENERATE_VIDEO,

    /** 统一工作台：节点语音合成（画布 audio.tts 直接发起，结果通过 SSE 回写画布节点） */
    WORKSPACE_GENERATE_AUDIO
}
