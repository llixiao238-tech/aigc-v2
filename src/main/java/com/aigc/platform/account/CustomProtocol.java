package com.aigc.platform.account;

import com.aigc.platform.shared.model.Modality;

import java.util.Arrays;
import java.util.List;

/**
 * 用户自定义模型支持的接入协议
 *
 * 每种协议对应一套「提交 → 轮询 → 取产物」的任务式模板，
 * Base URL 模式下按 pathHint 拼接标准路径；完整 URL 模式直接请求用户填写的地址。
 */
public enum CustomProtocol {

    /** 图像：OpenAI 兼容 Images 接口（同步返回 b64_json 或 url） */
    OPENAI_IMAGES("openai-images", Modality.IMAGE, "OpenAI 兼容 Images 格式",
            "/images/generations 将会被补充到你填写的地址末尾"),

    /** 文本：OpenAI 兼容 Chat Completions 接口（剧本、分镜等全部文本调用走这里） */
    OPENAI_TEXT("openai-text", Modality.TEXT, "OpenAI 兼容文本对话",
            "/chat/completions 将会被补充到你填写的地址末尾"),

    /** 视频：火山方舟任务式（POST /contents/generations/tasks → GET /{id}） */
    ARK_TASKS("ark-tasks", Modality.VIDEO, "方舟任务式（Seedance）",
            "/contents/generations/tasks 将会被补充到你填写的地址末尾"),

    /** 视频：腾讯云 TokenHub 任务式（按模型名自动拼接 minimax-video / minimax-video-v2 / vega-videos 路径） */
    TOKENHUB_TASKS("tokenhub-tasks", Modality.VIDEO, "腾讯云 TokenHub 任务式",
            "按模型名自动拼接 /v1/wand/minimax-video(-v2)/generation 或 /v1/wand/vega-videos/tasks"),

    /** 视频：通用 OpenAI 兼容网关任务式（提交返回 task_id/id，轮询取 video_url） */
    OPENAI_VIDEO_TASKS("openai-video-tasks", Modality.VIDEO, "通用网关任务式",
            "/video/generations 将会被补充到你填写的地址末尾"),

    /** 视频：优云智算 MiniMax H3 任务式（POST /minimax/v2/video_generation -> GET /minimax/v2/query/video_generation/{id}） */
    COMPSHARE_MINIMAX("compshare-minimax", Modality.VIDEO, "优云智算 MiniMax H3",
            "/minimax/v2/video_generation 将会被补充到你填写的地址末尾"),

    /** 3D：腾讯混元 TokenHub 任务式（POST /submit → POST /query） */
    HUNYUAN_TASKS("hunyuan-tasks", Modality.THREED, "腾讯混元 3D 任务式",
            "/submit 将会被补充到你填写的地址末尾");

    private final String code;
    private final Modality modality;
    private final String label;
    private final String pathHint;

    CustomProtocol(String code, Modality modality, String label, String pathHint) {
        this.code = code;
        this.modality = modality;
        this.label = label;
        this.pathHint = pathHint;
    }

    public String code() {
        return code;
    }

    public Modality modality() {
        return modality;
    }

    public String label() {
        return label;
    }

    public String pathHint() {
        return pathHint;
    }

    /** 按模态返回可选协议（供前端表单过滤） */
    public static List<CustomProtocol> ofModality(String modality) {
        return Arrays.stream(values())
                .filter(p -> p.modality.name().equalsIgnoreCase(modality))
                .toList();
    }

    public static CustomProtocol fromCode(String code) {
        if (code == null) return null;
        return Arrays.stream(values())
                .filter(p -> p.code.equals(code))
                .findFirst()
                .orElse(null);
    }
}