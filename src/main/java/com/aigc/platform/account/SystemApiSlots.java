package com.aigc.platform.account;

import java.util.List;

/**
 * 平台默认 API 配置的槽位定义
 *
 * 一个槽位 = 一组「接口地址 + Key + 默认模型」，对应一个适配器供应商。
 * 顺序即页面展示顺序。
 */
public final class SystemApiSlots {

    private SystemApiSlots() {
    }

    public static final String TEXT = "text";
    public static final String IMAGE = "image";
    public static final String VIDEO = "video";
    public static final String THREED = "threed";
    public static final String ZEALMAN = "zealman";
    public static final String WAN = "wan";
    public static final String VISUAL_SEARCH = "visual_search";

    /** 页面展示顺序 */
    public static final List<String> ORDER = List.of(TEXT, IMAGE, VIDEO, WAN, THREED, ZEALMAN, VISUAL_SEARCH);

    /**
     * 槽位元信息
     *
     * @param slot         槽位标识
     * @param label        页面标题
     * @param desc         一句话说明
     * @param providerKey  对应适配器的供应商标识
     * @param family       探针族（决定测试连接打哪个路径）
     * @param hasKey       是否有 API Key（zealman 云端工作流无需 Key）
     * @param editableModel 默认模型是否可编辑
     * @param freeModelInput 默认模型是否允许手填（仅文本为 true，其余从目录选）
     */
    public record SlotMeta(String slot, String label, String desc, String providerKey,
                           String family, boolean hasKey, boolean editableModel,
                           boolean freeModelInput) {
    }

    public static final List<SlotMeta> SLOTS = List.of(
            new SlotMeta(TEXT, "文本对话", "AI 拆解剧本、生成分镜等文字类能力走这里",
                    "deepseek", "openai-text", true, true, true),
            new SlotMeta(IMAGE, "方舟图像 / 视频（存量模型）", "仅供 Seedream / Seedance 存量模型使用；平台默认图像与视频都走下方优云槽位",
                    "volcengine", "ark-image", true, true, false),
            new SlotMeta(VIDEO, "视频生成 / 优云图像", "优云智算 MiniMax H3 视频与 Qwen-Image 生图凭据（同一积分账户）",
                    "compshare-minimax", "compshare-minimax", true, true, false),
            new SlotMeta(WAN, "Tokengine 网关（视频 / 图像）", "Tokengine AI 网关的万相 3.0 / Seedance / MiniMax 视频与 Seedream 5.5 图像凭据",
                    "tokengine-video", "tokengine-video", true, true, false),
            new SlotMeta(THREED, "3D 生成", "腾讯混元图生 3D 凭据",
                    "hunyuan", "hunyuan", true, true, false),
            new SlotMeta(ZEALMAN, "MiniMax 视频", "自建或租用的云端工作流地址（无 Key）",
                    "zealman", "zealman", false, false, false),
            new SlotMeta(VISUAL_SEARCH, "视觉参考检索（可选）", "留空默认启用平台图库 + 必应零积分图搜；填入 Serper（Google 图片）/ Pexels / Unsplash Key 可升级检索精度（模型栏填 serper / pexels / unsplash）",
                    "visual-search", "visual-search", true, true, true)
    );

    public static SlotMeta of(String slot) {
        if (slot == null) return null;
        return SLOTS.stream().filter(s -> s.slot().equals(slot)).findFirst().orElse(null);
    }

    public static boolean isValid(String slot) {
        return of(slot) != null;
    }
}
