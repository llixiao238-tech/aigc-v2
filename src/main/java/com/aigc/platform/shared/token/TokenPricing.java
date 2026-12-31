package com.aigc.platform.shared.token;

import com.aigc.platform.shared.model.ModelRequest;
import com.aigc.platform.shared.model.Modality;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * 平台积分计价器（唯一口径）。
 *
 * <p>视频按供应商公开费率「档位 × 秒数」线性计价，再按固定系数换算成平台积分：
 * <pre>
 *   平台积分 = 档位每秒积分 × 秒数 × 条数 × 换算系数
 * </pre>
 * 换算系数默认 10，即 1 个供应商积分 = 10 个平台积分。选 10 是因为 480P/4s 恰好
 * 20 × 10 = 200，与历史存量数据完全一致，不需要迁移；同时换算可逆——平台积分
 * 除以 10 就是供应商实扣积分，账目可以直接对推。
 *
 * <p>视频费率（供应商公开价）：480P=5、768P=10、1080P=19、2K=20、4K=22 积分/秒，
 * 最短 4 秒、最长 30 秒。前端展示的「预计消耗」与后端实扣必须走同一个方法，
 * 不允许在别处复制公式。
 *
 * <p>图像分两类口径：优云 Qwen-Image 按「档位单价 + 参考图单价」的供应商积分计价
 * （1K = 6 积分/张、2K = 15 积分/张，每张参考图 1K +2 / 2K +3），再乘同一换算系数；
 * 方舟 Seedream 因为按 token 计费拿不到可对推的积分单价，沿用改造前的固定
 * {@link #IMAGE_TOKENS}，不参与本次换算。
 */
@Component
public class TokenPricing {

    /** 优云 Qwen-Image 在平台目录里的模型 ID（该通道一个端点只服务这一个模型） */
    public static final String QWEN_IMAGE_MODEL = "qwen-image";

    /** 优云 Seedream 5.5：与 Qwen-Image 同一个 /image/v1 端点，按 model 字段区分 */
    public static final String SEEDREAM_IMAGE_MODEL = "doubao-seedream-5-5-261028";

    /** 优云图像通道（Qwen-Image / Seedream 5.5）官方限制的最大参考图张数 */
    public static final int QWEN_IMAGE_MAX_REFERENCES = 10;

    /** 每秒积分（按实际下发档位，720P 由供应商侧归一为 768P） */
    private static final Map<String, Integer> POINTS_PER_SECOND;

    static {
        Map<String, Integer> m = new LinkedHashMap<>();
        m.put("480P", 5);
        m.put("768P", 10);
        m.put("1080P", 19);
        m.put("2K", 20);
        m.put("4K", 22);
        POINTS_PER_SECOND = java.util.Collections.unmodifiableMap(m);
    }

    private static final int MIN_SECONDS = 4;
    private static final int MAX_SECONDS = 30;
    private static final int DEFAULT_SECONDS = 5;

    /**
     * 优云 Qwen-Image 生图单价（供应商积分/张）：档位 -> {每张基础积分, 每张参考图附加积分}。
     * 取自 GET /image/v1/config 的 prices 字段（price_version=4），价格由平台动态调整，
     * 适配器实扣以任务返回的 point_cost 为准，这里只负责「事前预估」。
     */
    private static final Map<String, int[]> QWEN_IMAGE_POINTS;

    static {
        Map<String, int[]> m = new LinkedHashMap<>();
        m.put("1K", new int[]{6, 2});
        m.put("2K", new int[]{15, 3});
        QWEN_IMAGE_POINTS = java.util.Collections.unmodifiableMap(m);
    }

    /**
     * 优云 Seedream 5.5 生图单价（供应商积分/张）：档位 -> {基础积分, 每张参考图附加积分}。
     * 取自 GET /image/v1/config?model=doubao-seedream-5-5-261028（1K/1.5K 同价）。
     */
    private static final Map<String, int[]> SEEDREAM_IMAGE_POINTS;

    static {
        Map<String, int[]> m = new LinkedHashMap<>();
        m.put("1K", new int[]{16, 6});
        m.put("1.5K", new int[]{16, 6});
        m.put("2K", new int[]{28, 6});
        SEEDREAM_IMAGE_POINTS = java.util.Collections.unmodifiableMap(m);
    }

    /** Seed Audio 1.5 文生音频单价（供应商积分/分钟），按最终音频时长折算 */
    private static final int AUDIO_POINTS_PER_MINUTE = 142;

    private static final int IMAGE_TOKENS = 50;
    private static final int THREED_TOKENS = 200;
    private static final int MIN_TEXT_TOKENS = 10;

    /**
     * 文本按「次」计价（平台积分 / 次）。
     *
     * <p>改造前文本是 1 token = 1 积分，一次「智能优化」实测 533~2013 分、拆分镜最高 3117 分，
     * 相当于 1~6 条 5 秒视频，学生点几次就超出一条视频的钱，且随对话历史变长不可预期。
     * 按次定价后：轻量调用 30 分 ≈ 半张 1K 图，长文本生成 80 分 ≈ 1.3 张 1K 图，
     * 与视频（480P/4s 200 分、768P/5s 500 分）形成合理的量级差。
     */
    private static final int TEXT_LIGHT_TOKENS = 30;
    private static final int TEXT_HEAVY_TOKENS = 80;

    /** 长文本场景：整段剧本拆镜 / 项目解析 / 剧本化，输出量大，按重档计价 */
    private static final Map<String, Integer> TEXT_SCENE_TOKENS;

    static {
        Map<String, Integer> m = new LinkedHashMap<>();
        m.put("SPLIT_STORYBOARD", TEXT_HEAVY_TOKENS);
        m.put("SPLIT_STORYBOARD_PLAN", TEXT_HEAVY_TOKENS);
        m.put("PARSE_PROJECT", TEXT_HEAVY_TOKENS);
        m.put("SCRIPTIZE", TEXT_HEAVY_TOKENS);
        TEXT_SCENE_TOKENS = java.util.Collections.unmodifiableMap(m);
    }

    /**
     * 按模型视频单价（元/秒）：优先对齐 Tokengine /api/pricing 实时官方 tiered_expr。
     * 未暴露 billing_expr 的模型（如 Seedance 2.5/2.6、万相 3.0）先给参考价，后续可直接在此或配置文件调整。
     */
    private static final Map<String, Map<String, Double>> MODEL_VIDEO_RMB_PER_SEC;

    static {
        Map<String, Map<String, Double>> m = new LinkedHashMap<>();
        // 以下 5 个来自 Tokengine /api/pricing 实时费率（元/秒）
        m.put("kling/kling-video-4.5-preview", Map.of("480P", 0.40, "768P", 0.95, "1080P", 1.50));
        m.put("kling/kling-video-4.0", Map.of("768P", 1.00, "1080P", 1.50, "2K", 2.50, "4K", 3.50));
        m.put("alibaba/happywan", Map.of("480P", 0.30, "768P", 0.60, "1080P", 1.20));
        m.put("alibaba/happywan-prime", Map.of("480P", 0.45, "768P", 0.90, "1080P", 1.80));
        m.put("minimax/minimax-h3-highspeed", Map.of("480P", 0.26, "768P", 0.40));
        // 以下 5 个网关未返回 billing_expr，按同档位参考价估算
        m.put("wan3.0-video", Map.of("480P", 0.30, "768P", 0.60, "1080P", 1.20));
        m.put("wan3.0-video-prime", Map.of("480P", 0.45, "768P", 0.90, "1080P", 1.80));
        m.put("doubao-seedance-2-6-261215", Map.of("480P", 0.40, "768P", 0.80, "1080P", 1.50, "2K", 2.20, "4K", 3.00));
        m.put("doubao-seedance-2-6-flash-261215", Map.of("480P", 0.25, "768P", 0.50, "1080P", 0.90));
        m.put("doubao-seedance-2-5-260628", Map.of("480P", 0.35, "768P", 0.70, "1080P", 1.30, "2K", 2.00, "4K", 2.60));
        MODEL_VIDEO_RMB_PER_SEC = java.util.Collections.unmodifiableMap(m);
    }

    /** 标记哪些视频模型单价为估算（未从供应商 pricing 接口直出 tiered_expr） */
    private static final java.util.Set<String> ESTIMATED_VIDEO_MODELS = java.util.Set.of(
            "wan3.0-video", "wan3.0-video-prime",
            "doubao-seedance-2-6-261215", "doubao-seedance-2-6-flash-261215", "doubao-seedance-2-5-260628"
    );

    /**
     * 按模型文本单价（元 / 百万 Tokens）：{输入单价, 输出单价}，取自 Tokengine /api/pricing（DeepSeek 按峰时基准）。
     */
    private static final Map<String, double[]> MODEL_TEXT_RMB_PER_M;

    static {
        Map<String, double[]> m = new LinkedHashMap<>();
        m.put("deepseek-v4.1-flash", new double[]{2.0, 8.0});
        m.put("qwen/qwen4-max", new double[]{10.0, 30.0});
        m.put("z-ai/glm-5.4", new double[]{8.0, 28.0});
        m.put("kimi-k3", new double[]{20.0, 100.0});
        MODEL_TEXT_RMB_PER_M = java.util.Collections.unmodifiableMap(m);
    }

    private static final double[] DEFAULT_TEXT_RMB_PER_M = new double[]{2.0, 8.0};

    /** 分辨率无法识别时的兜底：沿用改造前的固定值，避免误扣 */
    private static final int FALLBACK_VIDEO_TOKENS = 200;

    private final int tokensPerProviderPoint;
    /** 统一人民币换算系数：默认 1 元 = 1000 平台积分（1 积分 = 0.001 元） */
    private final int tokensPerRmb;

    /** 兼容旧单参构造（单测直接 new TokenPricing(10)） */
    public TokenPricing(int tokensPerProviderPoint) {
        this(tokensPerProviderPoint, 1000);
    }

    @org.springframework.beans.factory.annotation.Autowired
    public TokenPricing(
            @Value("${app.pricing.tokens-per-provider-point:10}") int tokensPerProviderPoint,
            @Value("${app.pricing.tokens-per-rmb:1000}") int tokensPerRmb) {
        this.tokensPerProviderPoint = tokensPerProviderPoint > 0 ? tokensPerProviderPoint : 10;
        this.tokensPerRmb = tokensPerRmb > 0 ? tokensPerRmb : 1000;
    }

    public int getTokensPerRmb() {
        return tokensPerRmb;
    }

    public double tokensToRmb(long tokens) {
        return Math.round((tokens / (double) tokensPerRmb) * 10000.0) / 10000.0;
    }

    /* ============================ 对外报价 ============================ */

    /** 按模型请求报价：切面预估与前端展示都应走这里 */
    public Quote quote(ModelRequest request) {
        if (request == null || request.getModality() == null) {
            return new Quote(null, null, 0, 1, 0, 0, MIN_TEXT_TOKENS, tokensPerProviderPoint, true);
        }
        return switch (request.getModality()) {
            case TEXT -> quoteText(request.getPrompt(), request.getScene());
            case IMAGE -> quoteImage(
                    getStringParam(request, "model"),
                    getStringParam(request, "resolution"),
                    request.getReferences() == null ? 0 : request.getReferences().size());
            case THREED -> new Quote("threed", null, 0, 1, 0, 0, THREED_TOKENS, tokensPerProviderPoint, false);
            case AUDIO -> quoteAudio(request.getPrompt());
            case VIDEO -> quoteVideo(
                    getStringParam(request, "model"),
                    getStringParam(request, "resolution"),
                    getIntParam(request, "duration"),
                    getIntParam(request, "count"));
        };
    }

    /**
     * 图像报价：优云 Qwen-Image 按「档位基础价 + 参考图附加价」× 换算系数；
     * 其他模型（方舟 Seedream，按 token 计费无法对推）沿用固定 50 积分。
     */
    public Quote quoteImage(String model, String resolution, int referenceCount) {
        Map<String, int[]> rates;
        String tier;
        if (isQwenImage(model)) {
            rates = QWEN_IMAGE_POINTS;
            tier = normalizeImageTier(resolution);
        } else if (isSeedreamImage(model)) {
            rates = SEEDREAM_IMAGE_POINTS;
            tier = normalizeSeedreamTier(resolution);
        } else {
            return new Quote("image", null, 0, 1, 0, 0, IMAGE_TOKENS, tokensPerProviderPoint, false);
        }
        int refs = Math.max(0, Math.min(QWEN_IMAGE_MAX_REFERENCES, referenceCount));
        int[] rate = rates.get(tier);
        if (rate == null) {
            return new Quote("image", tier, 0, 1, 0, 0, IMAGE_TOKENS, tokensPerProviderPoint, true);
        }
        int providerPoints = rate[0] + rate[1] * refs;
        int tokens = providerPoints * tokensPerProviderPoint;
        return new Quote("image", tier, 0, 1, 0, providerPoints, tokens, tokensPerProviderPoint, false);
    }

    /** 该模型是否走优云 Qwen-Image 通道（按平台目录登记的模型 ID 判断，不猜供应商前缀） */
    public static boolean isQwenImage(String model) {
        return model != null && model.trim().toLowerCase(Locale.ROOT).startsWith(QWEN_IMAGE_MODEL);
    }

    /** 该模型是否走优云 Seedream 5.5 通道（与 Qwen-Image 共用 /image/v1 接口） */
    public static boolean isSeedreamImage(String model) {
        return model != null && SEEDREAM_IMAGE_MODEL.equalsIgnoreCase(model.trim());
    }

    /**
     * 音频报价：按「文本估算时长 × 每分钟单价」折算供应商积分。
     * 实际费用由任务返回的 point_cost 决定（多退少补），这里只做事前预估与余额校验。
     */
    public Quote quoteAudio(String text) {
        int chars = text == null ? 0 : text.replaceAll("\\s", "").length();
        int seconds = Math.max(2, Math.min(15, (int) Math.ceil(chars / 5.0)));
        int providerPoints = Math.max(1, (int) Math.ceil(seconds * AUDIO_POINTS_PER_MINUTE / 60.0));
        int tokens = providerPoints * tokensPerProviderPoint;
        return new Quote("audio", "TTS", seconds, 1, 0, providerPoints, tokens, tokensPerProviderPoint, false);
    }


    /** 视频报价（兼容旧签名，默认优云 MiniMax 费率） */
    public Quote quoteVideo(String resolution, Integer duration, Integer count) {
        return quoteVideo(null, resolution, duration, count);
    }

    /** 视频报价（按模型统一口径）：Tokengine 模型按元/秒 × tokensPerRmb；优云 MiniMax 按积分/秒 × tokensPerProviderPoint */
    public Quote quoteVideo(String model, String resolution, Integer duration, Integer count) {
        String tier = normalizeTier(resolution);
        int seconds = clampSeconds(duration);
        int clips = count == null || count < 1 ? 1 : count;
        if (model != null && !model.isBlank()) {
            String key = model.trim().toLowerCase(Locale.ROOT);
            Map<String, Double> tierMap = MODEL_VIDEO_RMB_PER_SEC.get(key);
            if (tierMap != null && tier != null) {
                Double rmbPerSec = tierMap.get(tier);
                if (rmbPerSec == null) {
                    // 回退到该模型最接近的已有档位（如 720P 映射 768P）
                    rmbPerSec = tierMap.getOrDefault("768P", tierMap.values().iterator().next());
                }
                int tokensPerSec = (int) Math.round(rmbPerSec * tokensPerRmb);
                int tokens = tokensPerSec * seconds * clips;
                int providerPoints = (int) Math.round(tokens / (double) tokensPerProviderPoint);
                boolean est = ESTIMATED_VIDEO_MODELS.contains(key);
                return new Quote("video", tier, seconds, clips, tokensPerSec / tokensPerProviderPoint, providerPoints, tokens, tokensPerProviderPoint, est);
            }
        }
        Integer rate = POINTS_PER_SECOND.get(tier);
        if (rate == null) {
            int tokens = FALLBACK_VIDEO_TOKENS * clips;
            return new Quote("video", tier, seconds, clips, 0, 0, tokens, tokensPerProviderPoint, true);
        }
        int providerPoints = rate * seconds * clips;
        int tokens = providerPoints * tokensPerProviderPoint;
        return new Quote("video", tier, seconds, clips, rate, providerPoints, tokens, tokensPerProviderPoint, false);
    }

    /** 文本按上游真实 Token 用量统一换算平台积分（最小 1 积分，便于逐条对账） */
    public Quote quoteTextByUsage(String model, int promptTokens, int completionTokens) {
        int p = Math.max(0, promptTokens);
        int c = Math.max(0, completionTokens);
        double[] rate = DEFAULT_TEXT_RMB_PER_M;
        if (model != null && !model.isBlank()) {
            String low = model.trim().toLowerCase(Locale.ROOT);
            for (Map.Entry<String, double[]> e : MODEL_TEXT_RMB_PER_M.entrySet()) {
                if (low.equals(e.getKey()) || low.startsWith(e.getKey())) {
                    rate = e.getValue();
                    break;
                }
            }
        }
        double costRmb = (p * rate[0] + c * rate[1]) / 1_000_000.0;
        int tokens = (p + c) <= 0 ? 0 : Math.max(1, (int) Math.round(costRmb * tokensPerRmb));
        return new Quote("text", "TOKEN", 0, 1, 0, 0, tokens, tokensPerProviderPoint, false);
    }

    /**
     * 文本报价（兼容旧签名）：按次计价，场景未知时走轻量档。
     */
    public Quote quoteText(String prompt) {
        return quoteText(prompt, null);
    }

    /**
     * 文本报价：按「次」计价，仅按场景分轻/重两档，不随 prompt 长度或对话历史线性上涨。
     *
     * <p>这样提交前的预扣与实际扣费必然相等（同一方法同入参），不会再出现
     * 「预扣按字符、实扣按 token」导致的补扣与负余额；学生每次点击的代价也可预期。
     */
    public Quote quoteText(String prompt, String scene) {
        int tokens = TEXT_SCENE_TOKENS.getOrDefault(normalizeScene(scene), TEXT_LIGHT_TOKENS);
        return new Quote("text", null, 0, 1, 0, 0, tokens, tokensPerProviderPoint, false);
    }

    private static String normalizeScene(String scene) {
        return scene == null ? "" : scene.trim().toUpperCase(Locale.ROOT);
    }

    /**
     * 视频「单次调用」报价：忽略请求里的 count。
     *
     * <p>GenerateVideoJobHandler 是按 count 循环逐条 invoke 的，一次 invoke 只产出一条视频，
     * 请求参数里却仍带着原始的 count。若在这里再乘一次 count，条数会被平方放大
     * （要 4 条时预扣 16 条的钱）。所以扣费与实扣都必须走这个「单条」口径。
     */
    public Quote quoteVideoPerCall(ModelRequest request) {
        if (request == null) {
            return quoteVideo(null, null, null, 1);
        }
        return quoteVideo(getStringParam(request, "model"), getStringParam(request, "resolution"), getIntParam(request, "duration"), 1);
    }

    /* ============================ 价目表 ============================ */

    /** 前端初始化用的完整价目表，保证本地计算与后端同一口径 */
    public RateCard rateCard() {
        List<TierRate> tiers = new ArrayList<>();
        POINTS_PER_SECOND.forEach((tier, rate) ->
                tiers.add(new TierRate(tier, rate, rate * tokensPerProviderPoint)));

        List<ImageRate> imageRates = new ArrayList<>();
        QWEN_IMAGE_POINTS.forEach((tier, rate) -> imageRates.add(new ImageRate(
                QWEN_IMAGE_MODEL, tier,
                rate[0], rate[0] * tokensPerProviderPoint,
                rate[1], rate[1] * tokensPerProviderPoint)));
        SEEDREAM_IMAGE_POINTS.forEach((tier, rate) -> imageRates.add(new ImageRate(
                SEEDREAM_IMAGE_MODEL, tier,
                rate[0], rate[0] * tokensPerProviderPoint,
                rate[1], rate[1] * tokensPerProviderPoint)));

        List<ModelVideoRate> modelVideoRates = new ArrayList<>();
        MODEL_VIDEO_RMB_PER_SEC.forEach((model, map) -> {
            Map<String, Double> rmbMap = new LinkedHashMap<>();
            Map<String, Integer> tokMap = new LinkedHashMap<>();
            for (String tier : List.of("480P", "768P", "1080P", "2K", "4K")) {
                if (map.containsKey(tier)) {
                    double rmb = map.get(tier);
                    rmbMap.put(tier, rmb);
                    tokMap.put(tier, (int) Math.round(rmb * tokensPerRmb));
                }
            }
            modelVideoRates.add(new ModelVideoRate(model, rmbMap, tokMap, ESTIMATED_VIDEO_MODELS.contains(model)));
        });

        List<ModelTextRate> modelTextRates = new ArrayList<>();
        MODEL_TEXT_RMB_PER_M.forEach((model, r) ->
                modelTextRates.add(new ModelTextRate(model, r[0], r[1])));

        return new RateCard(tiers, MIN_SECONDS, MAX_SECONDS, DEFAULT_SECONDS,
                tokensPerProviderPoint, tokensPerRmb, IMAGE_TOKENS, THREED_TOKENS, FALLBACK_VIDEO_TOKENS,
                imageRates, QWEN_IMAGE_MAX_REFERENCES, modelVideoRates, modelTextRates);
    }

    /* ============================ 归一化 ============================ */

    /**
     * 档位归一：720P 与空值都按 768P 计价，与供应商实际下发档位保持一致。
     * 未知值返回 null，交给调用方兜底。
     */
    public static String normalizeTier(String resolution) {
        String r = resolution == null ? "" : resolution.trim().toUpperCase(Locale.ROOT);
        return switch (r) {
            case "480P", "480" -> "480P";
            case "720P", "768P", "720", "768", "" -> "768P";
            case "1080P", "1080" -> "1080P";
            case "2K", "1440P" -> "2K";
            case "4K", "2160P" -> "4K";
            default -> null;
        };
    }

    /** 时长钳制：与适配器下发的 clamp 规则一致（4~30，缺省 5） */
    public static int clampSeconds(Integer duration) {
        if (duration == null) return DEFAULT_SECONDS;
        return Math.max(MIN_SECONDS, Math.min(MAX_SECONDS, duration));
    }

    /**
     * 图像档位归一：只有 1K / 2K 两档。
     * Seedream 遗留的 720P/1080P 按 1K 处理、4K 按 2K，避免旧请求落到兜底价。
     */
    public static String normalizeImageTier(String resolution) {
        String r = resolution == null ? "" : resolution.trim().toUpperCase(Locale.ROOT);
        return switch (r) {
            case "2K", "4K", "1440P", "2160P" -> "2K";
            default -> "1K";
        };
    }

    /**
     * Seedream 5.5 档位归一：支持 1K / 1.5K / 2K 三档，
     * 旧字段 720P/1080P 按 1K、4K 按 2K，避免历史请求落到兜底价。
     */
    public static String normalizeSeedreamTier(String resolution) {
        String r = resolution == null ? "" : resolution.trim().toUpperCase(Locale.ROOT);
        return switch (r) {
            case "1.5K", "1_5K", "1536" -> "1.5K";
            case "2K", "4K", "1440P", "2160P" -> "2K";
            default -> "1K";
        };
    }

    private String getStringParam(ModelRequest request, String key) {
        if (request.getParams() == null) return null;
        Object v = request.getParams().get(key);
        return v == null ? null : v.toString();
    }

    private Integer getIntParam(ModelRequest request, String key) {
        if (request.getParams() == null) return null;
        Object v = request.getParams().get(key);
        if (v instanceof Number n) return n.intValue();
        if (v == null) return null;
        try {
            return Integer.parseInt(v.toString().trim());
        } catch (NumberFormatException e) {
            return null;
        }
    }

    /* ============================ 数据结构 ============================ */

    /**
     * 报价明细。
     *
     * @param providerPoints 供应商侧实扣积分（无法识别档位时为 0）
     * @param fallback       是否走了兜底价，前端可据此提示「按默认价估算」
     */
    public record Quote(String mediaType, String tier, int seconds, int count,
                        int pointsPerSecond, int providerPoints,
                        int tokens, int tokensPerProviderPoint, boolean fallback) {
    }

    public record TierRate(String tier, int pointsPerSecond, int tokensPerSecond) {
    }

    /**
     * 图像单价（前端按「模型 + 档位 + 参考图张数」本地算预计消耗）
     *
     * @param perReferencePoints 每张参考图的供应商积分
     * @param perReferenceTokens 每张参考图的平台积分
     */
    public record ImageRate(String model, String tier, int providerPoints, int tokens,
                            int perReferencePoints, int perReferenceTokens) {
    }

    public record ModelVideoRate(String model, Map<String, Double> rmbPerSecond,
                                 Map<String, Integer> tokensPerSecond, boolean estimated) {
    }

    public record ModelTextRate(String model, double promptRmbPerM, double completionRmbPerM) {
    }

    public record RateCard(List<TierRate> tiers, int minSeconds, int maxSeconds, int defaultSeconds,
                           int tokensPerProviderPoint, int tokensPerRmb, int imageTokens, int threedTokens,
                           int fallbackVideoTokens,
                           List<ImageRate> imageRates, int imageMaxReferences,
                           List<ModelVideoRate> modelVideoRates, List<ModelTextRate> modelTextRates) {
    }
}
