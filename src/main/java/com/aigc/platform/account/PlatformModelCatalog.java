package com.aigc.platform.account;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * 平台预置模型目录（创作侧模型选择器数据源）
 *
 * 这里登记的是「平台当前实际可用」的模型，前端模型下拉与管理员配置页的
 * 默认模型下拉都以本目录为准，避免出现选择器指向已下线模型的情况。
 *
 * 单独抽成组件是因为两个上游都要用：
 * - UserCustomModelService：账户中心的平台目录展示与连通性测试
 * - SystemApiConfigService：管理员配置默认模型时的白名单校验
 */
@Component
public class PlatformModelCatalog {

    /** 火山方舟视频端点（Seedance 存量模型仍走这里，与平台默认视频槽解耦） */
    private static final String ARK_VIDEO_BASE = "https://ark.cn-beijing.volces.com/api/v3";

    /** 优云智算模型 API 端点（视频与图像同域，共用一个积分账户） */
    private static final String COMPSHARE_BASE = "https://cp.compshare.cn";

    /** Tokengine AI 网关（文本 /v1/chat/completions、图像 /v1/images/generations、视频 /v1/videos） */
    private static final String TOKENGINE_BASE = "https://tokengineai.cn";

    /** 目录条目（family 决定探针形态；defaultBaseUrl 仅作展示与测试） */
    public record PlatformModel(String id, String name, String spec, String modality,
                                String provider, String family, String defaultBaseUrl, boolean requiresKey) {
    }

    private final Map<String, PlatformModel> index = new LinkedHashMap<>();

    /**
     * 默认停用名单：登记在目录里但当前平台没有可用凭据的模型
     *
     * 这些条目仍保留在登记表中（catalog.get() 可查，便于排障与后续恢复），
     * 但不进入任何模型选择器，避免用户选中后才在生成时报错。
     * 目前对应：方舟 Ark（图像 / 视频未接入 Key）、
     * 云端工作流 ComfyUI（MiniMax H3 自建）、腾讯混元（3D 未接入 Key）。
     */
    private static final Set<String> DEFAULT_DISABLED = Set.of(
            "doubao-seedream-5-0-260128", "doubao-seedream-5-0-pro-260628",
            "doubao-seedance-2-0-260128", "doubao-seedance-2-0-fast-260128", "doubao-seedance-2-0-mini-260615",
            // 优云 /minimax/v2/video_generation 仅接受 MiniMax-H3 / minimax-h3-lite，
            // 以下 4 个别名会被适配器静默回落成 MiniMax-H3；真实 Seedance 2.5 / 万相 3.0 走 Tokengine 通道
            "magi-2", "seedance-2-5", "seedance-2-5-flash", "wan-3-0",
            "minimax-h3", "hy-3d-3.0", "hy-3d-3.1");

    /**
     * 已停用模型 ID 集合（来自 app.model.disabled，逗号分隔，优先于默认名单）
     *
     * 供应商欠费、模型下线、端点不可达时，把模型 ID 加进这个配置即可：
     * 前端选择器不再展示、账户中心平台目录不再展示、生成入口直接拒绝，
     * 不必改代码重新发版。恢复时删掉对应 ID 重启即可。
     */
    private final Set<String> disabled;

    public PlatformModelCatalog(
            @Value("${app.model.text.base-url:}") String textBaseUrl,
            @Value("${app.model.image.base-url:}") String imageBaseUrl,
            @Value("${app.model.video.base-url:}") String videoBaseUrl,
            @Value("${app.model.threed.base-url:}") String threedBaseUrl,
            @Value("${app.model.zealman.base-url:}") String zealmanBaseUrl,
            @Value("${app.model.disabled:}") String disabledIds) {

        this.disabled = disabledIds == null || disabledIds.trim().isEmpty()
                ? DEFAULT_DISABLED
                : Arrays.stream(disabledIds.split(","))
                        .map(String::trim)
                        .filter(s -> !s.isEmpty())
                        .collect(Collectors.toCollection(LinkedHashSet::new));

        register("deepseek-v4.1-flash", "DeepSeek V4.1 Flash", "导演 Agent · 工具编排 / 剧本 / 分镜", "TEXT",
                "Tokengine AI", "openai-text", textBaseUrl, true);
        register("qwen/qwen4-max", "Qwen4 Max", "长剧本统筹 · 强推理 / 长上下文", "TEXT",
                "Tokengine AI", "openai-text", textBaseUrl, true);
        register("z-ai/glm-5.4", "GLM-5.4", "中文文案 · 分镜与对白润色", "TEXT",
                "Tokengine AI", "openai-text", textBaseUrl, true);
        register("kimi-k3", "Kimi K3", "超长剧本阅读 · 整季大纲统筹", "TEXT",
                "Tokengine AI", "openai-text", textBaseUrl, true);
        // 各模态第一条即前端选择器的默认模型：图像默认 Seedream 5.5（Tokengine），视频默认 MiniMax H3（优云）
        register("doubao-seedream-5-5-261028", "即梦 Seedream 5.5", "默认 · 文生图/参考图生图(最多4图) · 1K-2K · 中文海报排版与多图主体参考强", "IMAGE",
                "Tokengine AI", "tokengine-image", TOKENGINE_BASE, true);
        register("qwen-image", "通义 Qwen-Image", "高性价比 · 文生图/参考图生图(最多4图) · 1K-2K · 原生理解复杂中文描述与双语文字", "IMAGE",
                "优云智算 Compshare", "compshare-image", COMPSHARE_BASE, true);
        register("doubao-seedream-5-0-260128", "Doubao Seedream 5.0", "文生图 · 参考图", "IMAGE",
                "火山方舟 Ark", "ark-image", imageBaseUrl, true);
        register("doubao-seedream-5-0-pro-260628", "Doubao Seedream 5.0 Pro", "精细绘制 · 局部重绘", "IMAGE",
                "火山方舟 Ark", "ark-image", imageBaseUrl, true);
        register("MiniMax-H3", "海螺 MiniMax H3", "默认 · 文生/首尾帧/多图主体参考 · 480P-4K · 5-10秒 · 运镜稳、电影级人物微表情与物理运动", "VIDEO",
                "优云智算 Compshare", "compshare-minimax", videoBaseUrl, true);
        register("minimax-h3-lite", "海螺 MiniMax H3 Lite", "轻量高性价比 · 文生/首尾帧/多图主体参考 · 480P-4K · 4-30秒 · 适合分镜动态草稿与快速验证", "VIDEO",
                "优云智算 Compshare", "compshare-minimax", videoBaseUrl, true);
        register("magi-2", "MAGI-2", "文生视频 · 480P-1080P", "VIDEO",
                "优云智算 Compshare", "compshare-minimax", videoBaseUrl, true);
        register("seedance-2-5", "Seedance 2.5（优云）", "文生视频 · 480P-1080P", "VIDEO",
                "优云智算 Compshare", "compshare-minimax", videoBaseUrl, true);
        register("seedance-2-5-flash", "Seedance 2.5 Flash（优云）", "文生视频 · 极速", "VIDEO",
                "优云智算 Compshare", "compshare-minimax", videoBaseUrl, true);
        register("wan-3-0", "Wan 3.0（优云）", "文生视频 · 480P-1080P", "VIDEO",
                "优云智算 Compshare", "compshare-minimax", videoBaseUrl, true);
        register("doubao-seedance-2-0-260128", "Seedance 2.0", "720P-2K · 高质量", "VIDEO",
                "火山方舟 Ark", "ark-video", ARK_VIDEO_BASE, true);
        register("doubao-seedance-2-0-fast-260128", "Seedance 2.0 Fast", "720P-2K · 极速", "VIDEO",
                "火山方舟 Ark", "ark-video", ARK_VIDEO_BASE, true);
        register("doubao-seedance-2-0-mini-260615", "Seedance 2.0 Mini", "720P-2K · 轻量", "VIDEO",
                "火山方舟 Ark", "ark-video", ARK_VIDEO_BASE, true);
        register("minimax-h3", "MiniMax H3（自建工作流）", "云端工作流 · 参考生视频", "VIDEO",
                "云端工作流 ComfyUI", "zealman", zealmanBaseUrl, false);
        register("wan3.0-video-prime", "通义万相 3.0 Prime", "高质量 · 文生/首尾帧/参考图 · 480P-1080P · 5-10秒 · 中文场景、国风与大幅度动作 + 原生声", "VIDEO",
                "Tokengine AI", "tokengine-video", TOKENGINE_BASE, true);
        register("wan3.0-video", "通义万相 3.0", "文生/首帧图生 · 480P-1080P · 2-30秒 · 中文场景与国风动作稳定", "VIDEO",
                "Tokengine AI", "tokengine-video", TOKENGINE_BASE, true);
        register("doubao-seedance-2-6-261215", "即梦 Seedance 2.6", "旗舰 · 文生/首尾帧/多图与视频参考 · 480P-4K · 4-30秒 · 画质与运镜物理感全面升级，支持长时长多镜头叙事", "VIDEO",
                "Tokengine AI", "tokengine-video", TOKENGINE_BASE, true);
        register("doubao-seedance-2-6-flash-261215", "即梦 Seedance 2.6 Flash", "极速轻量 · 文生/首尾帧/多图与视频参考 · 480P-1080P · 4-30秒 · 适合分镜草稿与高频迭代", "VIDEO",
                "Tokengine AI", "tokengine-video", TOKENGINE_BASE, true);
        register("doubao-seedance-2-5-260628", "即梦 Seedance 2.5", "文生/首帧/参考生 · 480P-4K · 4-30秒 · 多镜头叙事与物理运动更稳", "VIDEO",
                "Tokengine AI", "tokengine-video", TOKENGINE_BASE, true);
        register("kling/kling-video-4.5-preview", "可灵 Kling 4.5", "文生/首帧/首尾帧 · 480P/1080P · 3-45秒 · 超长连贯镜头、物理真实运镜 + 原生立体声音频", "VIDEO",
                "Tokengine AI", "tokengine-video", TOKENGINE_BASE, true);
        register("minimax/minimax-h3-highspeed", "海螺 H3 极速", "极速出片 · 文生/首帧图生 · 480P/768P · 4-15秒 · 适合大量草稿镜头快速试错", "VIDEO",
                "Tokengine AI", "tokengine-video", TOKENGINE_BASE, true);
        register("alibaba/happywan-prime", "通义 HappyWan Prime", "高画质长时长 · 文生/首帧图生 · 480P-1080P · 2-45秒 · 中文场景与人物动作自然", "VIDEO",
                "Tokengine AI", "tokengine-video", TOKENGINE_BASE, true);
        register("alibaba/happywan", "通义 HappyWan", "高性价比长时长 · 文生/首帧图生 · 480P-1080P · 2-45秒 · 出片快适合批量铺分镜草稿", "VIDEO",
                "Tokengine AI", "tokengine-video", TOKENGINE_BASE, true);
        register("hy-3d-3.0", "混元3D 3.0", "图生3D / 文生3D", "THREED",
                "腾讯混元 TokenHub", "hunyuan", threedBaseUrl, true);
        register("hy-3d-3.1", "混元3D 3.1", "图生3D / 文生3D · 高精度", "THREED",
                "腾讯混元 TokenHub", "hunyuan", threedBaseUrl, true);
        register("doubao-seed-audio-1-5-261128", "豆包语音 Seed Audio 1.5", "纯台词配音 / 文生语音（无BGM与音效）", "AUDIO",
                "优云智算 Compshare", "compshare-audio", COMPSHARE_BASE, true);
    }

    private void register(String id, String name, String spec, String modality,
                          String provider, String family, String defaultBaseUrl, boolean requiresKey) {
        index.put(id, new PlatformModel(id, name, spec, modality, provider, family,
                nz(defaultBaseUrl), requiresKey));
    }

    private static String nz(String s) {
        return s == null ? "" : s.trim();
    }

    /** 全部可选条目（保持展示顺序，已停用的不返回） */
    public List<PlatformModel> all() {
        return enabledStream().collect(Collectors.toList());
    }

    /** 内部：过滤掉已停用条目后的流 */
    private java.util.stream.Stream<PlatformModel> enabledStream() {
        return index.values().stream().filter(p -> !disabled.contains(p.id()));
    }

    /** 该模型是否已被停用（仍留在登记表中，故 get() 依然能取到，便于路由与排障） */
    public boolean isDisabled(String modelId) {
        return modelId != null && disabled.contains(modelId);
    }

    /** 当前停用名单（只读） */
    public Set<String> disabledIds() {
        return Set.copyOf(disabled);
    }

    public PlatformModel get(String modelId) {
        return modelId == null ? null : index.get(modelId);
    }

    public boolean contains(String modelId) {
        return modelId != null && index.containsKey(modelId);
    }

    /** 按模态过滤（IMAGE / VIDEO / THREED），已停用的不返回 */
    public List<PlatformModel> byModality(String modality) {
        if (modality == null) return List.of();
        String m = modality.toUpperCase();
        return enabledStream()
                .filter(p -> p.modality().equals(m))
                .collect(Collectors.toList());
    }

    /**
     * 按适配器族过滤
     *
     * 图像与视频的 provider 同为 volcengine，模态也不足以区分平台槽位，
     * 故配置页的默认模型白名单按 family 取：ark-image / ark-video / hunyuan。
     */
    public List<PlatformModel> byFamily(String family) {
        if (family == null) return List.of();
        return enabledStream()
                .filter(p -> p.family().equals(family))
                .collect(Collectors.toList());
    }

    public boolean containsInFamily(String family, String modelId) {
        return byFamily(family).stream().anyMatch(p -> p.id().equals(modelId));
    }

    /**
     * 适配器族 -> 注册表里的 providerKey
     *
     * 图像与视频在 volcengine 下共用 providerKey，而 compshare / zealman 各自独立，
     * 按 family 映射一次，任务分发处就不必重复判断模型名前缀。
     * 优云的图像（Qwen-Image）与视频（MiniMax H3）端点同域但适配器不同，故分成两个 providerKey；
     * 凭据仍复用同一个视频槽（同一积分账户，无必要让管理员填两遍 Key）。
     */
    public static String providerKeyOfFamily(String family) {
        if (family == null) return null;
        return switch (family) {
            case "ark-image", "ark-video" -> "volcengine";
            case "compshare-minimax" -> "compshare-minimax";
            case "compshare-image" -> "compshare-image";
            case "compshare-audio" -> "compshare-audio";
            case "tokengine-video" -> "tokengine-video";
            case "tokengine-image" -> "tokengine-image";
            case "zealman" -> "zealman";
            case "hunyuan" -> "hunyuan";
            default -> null;
        };
    }

    /** 某模态下可选的模型 ID 集合 */
    public Set<String> idsByModality(String modality) {
        return byModality(modality).stream().map(PlatformModel::id).collect(Collectors.toSet());
    }
}
