package com.aigc.platform.shared.model;

import com.aigc.platform.account.PlatformModelCatalog;
import com.aigc.platform.account.SystemApiConfigService;
import com.aigc.platform.account.SystemApiSlots;
import com.aigc.platform.account.UserCustomModel;
import com.aigc.platform.account.UserCustomModelRepository;
import com.aigc.platform.shared.common.BusinessException;
import com.aigc.platform.shared.context.UserContext;
import com.aigc.platform.shared.security.ApiKeyCipher;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.util.HashMap;
import java.util.Map;
import java.util.Optional;

/**
 * 模型接入运行时解析器（三级优先级）
 *
 * 1. 用户自定义模型（账户中心 → 模型接入）：命中则走用户端点与 Key，userOwned=true，不消耗平台积分
 * 2. 管理员默认配置（平台控制台 → 系统配置）：落库维护，保存后实时生效
 * 3. application.yml 静态配置：出厂兜底，管理员清空配置时回落到这里
 *
 * 槽位判定说明：
 * 方舟的图像与视频（Seedream / Seedance）是同一个账号、同一把 Key，统一读 image 槽；
 * 其余供应商按 providerKey 区分；Zealman 走独立的 zealman 槽（无 Key，只有地址）。
 */
@Slf4j
@Component
public class ApiKeyResolver {

    private final UserCustomModelRepository userCustomModelRepository;
    private final ApiKeyCipher apiKeyCipher;
    private final SystemApiConfigService systemConfigService;
    private final PlatformModelCatalog platformModelCatalog;

    /** yml 出厂值：providerKey -> {apiKey, baseUrl}，仅作最后兜底 */
    private final Map<String, String[]> platformByProvider;

    private final String textModel;
    private final String imageModel;
    private final String videoModel;
    private final String threedModel;
    private final String audioModel;

    public ApiKeyResolver(
            UserCustomModelRepository userCustomModelRepository,
            ApiKeyCipher apiKeyCipher,
            SystemApiConfigService systemConfigService,
            PlatformModelCatalog platformModelCatalog,
            @Value("${app.model.text.provider-key:deepseek}") String textProvider,
            @Value("${app.model.text.api-key:}") String textApiKey,
            @Value("${app.model.text.base-url:}") String textBaseUrl,
            @Value("${app.model.text.model:deepseek-v4.1-flash}") String textModel,
            @Value("${app.model.image.provider-key:volcengine}") String imageProvider,
            @Value("${app.model.image.api-key:}") String imageApiKey,
            @Value("${app.model.image.base-url:}") String imageBaseUrl,
            @Value("${app.model.image.model:doubao-seedream-5-0-260128}") String imageModel,
            @Value("${app.model.video.provider-key:volcengine}") String videoProvider,
            @Value("${app.model.video.api-key:}") String videoApiKey,
            @Value("${app.model.video.base-url:}") String videoBaseUrl,
            @Value("${app.model.video.model:doubao-seedance-2-0-260128}") String videoModel,
            @Value("${app.model.threed.provider-key:hunyuan}") String threedProvider,
            @Value("${app.model.threed.api-key:}") String threedApiKey,
            @Value("${app.model.threed.base-url:}") String threedBaseUrl,
            @Value("${app.model.threed.model:hy-3d-3.0}") String threedModel,
            @Value("${app.model.audio.model:doubao-seed-audio-1-5-261128}") String audioModel,
            @Value("${app.model.zealman.provider-key:zealman}") String zealmanProvider,
            @Value("${app.model.zealman.base-url:}") String zealmanBaseUrl,
            @Value("${app.model.wan.provider-key:tokengine-video}") String wanProvider,
            @Value("${app.model.wan.api-key:}") String wanApiKey,
            @Value("${app.model.wan.base-url:}") String wanBaseUrl) {
        this.userCustomModelRepository = userCustomModelRepository;
        this.apiKeyCipher = apiKeyCipher;
        this.systemConfigService = systemConfigService;
        this.platformModelCatalog = platformModelCatalog;
        this.textModel = textModel;
        this.imageModel = imageModel;
        this.videoModel = videoModel;
        this.threedModel = threedModel;
        this.audioModel = audioModel;

        // value = {apiKey, baseUrl}；zealman 无 Key（云端工作流）
        // 注意：image 与 video 的 providerKey 均为 volcengine，Map 不允许重复键，改用可覆盖的构建方式
        Map<String, String[]> platform = new HashMap<>();
        platform.put(textProvider, new String[]{nz(textApiKey), nz(textBaseUrl)});
        platform.put(imageProvider, new String[]{nz(imageApiKey), nz(imageBaseUrl)});
        platform.put(videoProvider, new String[]{nz(videoApiKey), nz(videoBaseUrl)});
        platform.put(threedProvider, new String[]{nz(threedApiKey), nz(threedBaseUrl)});
        platform.put(zealmanProvider, new String[]{"", nz(zealmanBaseUrl)});
        // 优云图像（Qwen-Image）与视频（MiniMax H3）是同一个积分账户、同一组凭据，
        // 复用视频槽，避免管理员为同一把 Key 填两遍
        platform.put("compshare-image", new String[]{nz(videoApiKey), nz(videoBaseUrl)});
        // 优云音频（Seed Audio）与视频/图像同一个积分账户，同样复用视频槽凭据
        platform.put("compshare-audio", new String[]{nz(videoApiKey), nz(videoBaseUrl)});
        // Tokengine 万相视频：独立网关与独立 Key
        platform.put(wanProvider, new String[]{nz(wanApiKey), nz(wanBaseUrl)});
        // Tokengine 图像与文本共用同一网关凭据，复用万相槽位，避免同一把 Key 填多遍
        platform.put("tokengine-image", new String[]{nz(wanApiKey), nz(wanBaseUrl)});
        this.platformByProvider = Map.copyOf(platform);
    }

    private static String nz(String s) {
        return s == null ? "" : s;
    }

    /**
     * 解析本次调用的 Key、接口地址与生效模型
     *
     * @param request     模型请求（用于取模态与 params.model）
     * @param providerKey 适配器供应商标识
     */
    public ResolvedCredential resolve(ModelRequest request, String providerKey) {
        String paramModel = paramModelOf(request);
        String model = paramModel != null ? paramModel : defaultYmlModel(request);
        Long userId = UserContext.get();

        // 文本请求不携带 model 参数：用户若在「模型接入」配置了文本模型，默认走用户自己的
        if (paramModel == null && request != null && request.getModality() == Modality.TEXT && userId != null) {
            Optional<UserCustomModel> userText = defaultUserTextModel(userId);
            if (userText.isPresent()) {
                model = userText.get().getModelId();
            }
        }

        // ① 用户自定义模型优先
        if (userId != null && model != null) {
            Optional<UserCustomModel> custom = userCustomModelRepository.findByUserIdAndModelId(userId, model);
            if (custom.isPresent()) {
                try {
                    String key = apiKeyCipher.decrypt(custom.get().getKeyCiphertext());
                    log.info("Model [{}] routed to USER custom endpoint (user={}, protocol={})",
                            model, userId, custom.get().getProtocol());
                    return new ResolvedCredential(key, custom.get().getBaseUrl(), true,
                            custom.get().getProtocol(), Boolean.TRUE.equals(custom.get().getFullUrl()),
                            custom.get().getModelId());
                } catch (Exception e) {
                    log.error("用户 {} 的自定义模型 Key 解密失败，回退平台默认: {}", userId, e.getMessage());
                }
            }
        }

        // ② 管理员配置（落库，实时生效）。modelId 给的是「平台默认模型」，请求显式指定时不覆盖
        String slot = slotFor(request, providerKey);
        if (slot != null) {
            Optional<SystemApiConfigService.RuntimeCredential> db = systemConfigService.resolve(slot);
            if (db.isPresent()) {
                SystemApiConfigService.RuntimeCredential c = db.get();
                requireKey(slot, c.apiKey());
                // 方舟视频借用 image 槽的 Key，槽里存的默认模型是图像模型，不能拿来给视频兜底
                boolean arkVideo = request != null && request.getModality() == Modality.VIDEO
                        && SystemApiSlots.IMAGE.equals(slot);
                String platformModel = arkVideo || c.modelId() == null || c.modelId().isBlank()
                        ? defaultYmlModel(request) : c.modelId();
                return new ResolvedCredential(c.apiKey(), c.baseUrl(), false, null, false, platformModel);
            }
        }

        // ③ yml 出厂兜底
        String[] platform = platformByProvider.getOrDefault(providerKey, new String[]{"", ""});
        requireKey(slot, platform[0]);
        return new ResolvedCredential(platform[0], platform[1], false, null, false,
                defaultYmlModel(request));
    }

    /**
     * 判定本次请求应读哪个配置槽位
     *
     * 方舟、万相、优云图像按 providerKey 定（它们与其他适配器模态相同）；
     * 其余按模态定。
     */
    private String slotFor(ModelRequest request, String providerKey) {
        if ("zealman".equalsIgnoreCase(providerKey)) {
            return SystemApiSlots.ZEALMAN;
        }
        // 方舟图像与视频共用同一个账号 Key（providerKey 都是 volcengine）。
        // 若继续按模态落槽，Seedance 视频会误取优云视频槽的 Key，请求方舟必然 401
        if ("volcengine".equalsIgnoreCase(providerKey)) {
            return SystemApiSlots.IMAGE;
        }
        // 万相 / Tokengine 图像走独立的 Tokengine 槽位，不能落到优云的视频槽
        if ("tokengine-video".equalsIgnoreCase(providerKey)
                || "tokengine-image".equalsIgnoreCase(providerKey)) {
            return SystemApiSlots.WAN;
        }
        // 优云图像与视频共用一个积分账户，凭据统一取视频槽
        if ("compshare-image".equalsIgnoreCase(providerKey)
                || "compshare-audio".equalsIgnoreCase(providerKey)) {
            return SystemApiSlots.VIDEO;
        }
        // 这两个适配器只服务用户自定义模型，没有平台默认凭据，不应回落到平台配置
        if ("openai-video-custom".equalsIgnoreCase(providerKey)
                || "tokenhub-custom".equalsIgnoreCase(providerKey)) {
            return null;
        }
        if (request == null || request.getModality() == null) {
            return null;
        }
        return SystemApiConfigService.slotOfModality(request.getModality().name());
    }

    /**
     * 平台槽位缺 Key 时直接给出可执行的配置提示。
     * 否则会把空 Bearer 发给供应商，只在任务里留下一条看不懂的 401。
     */
    private void requireKey(String slot, String apiKey) {
        if (slot == null) return;
        SystemApiSlots.SlotMeta meta = SystemApiSlots.of(slot);
        if (meta != null && meta.hasKey() && (apiKey == null || apiKey.isBlank())) {
            throw new BusinessException("MODEL_KEY_MISSING",
                    "平台未配置「" + meta.label() + "」的 API Key，请管理员在 系统配置 → " + meta.label() + " 中填写");
        }
    }

    /**
     * 平台已登记模型对应的适配器 providerKey（未登记返回 null）
     *
     * 视频一栏现在并存多家供应商（优云智算 / 自建工作流 / 方舟存量模型），
     * 按模型名猜前缀会误判，统一由平台目录的适配器族给出答案。
     */
    public String providerKeyForModel(String modelId) {
        if (modelId == null || modelId.isBlank()) return null;
        PlatformModelCatalog.PlatformModel pm = platformModelCatalog.get(modelId);
        return pm == null ? null : PlatformModelCatalog.providerKeyOfFamily(pm.family());
    }

    /**
     * 本次请求是否走用户自定义模型（TokenRecorder 免扣费判断）
     */
    public boolean usesUserKey(ModelRequest request) {
        Long userId = UserContext.get();
        if (userId == null) return false;
        // 文本请求默认使用用户配置的文本模型（与 resolve 的取用逻辑保持一致）
        if (request != null && request.getModality() == Modality.TEXT && paramModelOf(request) == null) {
            return defaultUserTextModel(userId).isPresent();
        }
        String model = requestModel(request);
        if (model == null) return false;
        return userCustomModelRepository.findByUserIdAndModelId(userId, model).isPresent();
    }

    /** 用户配置的第一个文本模型（文本请求未显式指定模型时的默认值） */
    private Optional<UserCustomModel> defaultUserTextModel(Long userId) {
        if (userId == null) return Optional.empty();
        return userCustomModelRepository.findByUserIdOrderByIdAsc(userId).stream()
                .filter(m -> "TEXT".equalsIgnoreCase(m.getModality()))
                .findFirst();
    }

    /**
     * 当前用户的自定义模型（按请求模型 ID 命中），供任务分发选择协议适配器
     */
    public Optional<UserCustomModel> findUserCustomModel(String modelId) {
        Long userId = UserContext.get();
        if (userId == null || modelId == null || modelId.isBlank()) return Optional.empty();
        return userCustomModelRepository.findByUserIdAndModelId(userId, modelId);
    }

    /** 请求 params 里显式指定的模型 ID（用户在选择器里选了什么） */
    private String paramModelOf(ModelRequest request) {
        if (request == null || request.getModality() == null || request.getParams() == null) return null;
        Object raw = request.getParams().get("model");
        if (raw == null) return null;
        String v = raw.toString().trim();
        return v.isEmpty() ? null : v;
    }

    /**
     * 各模态在 yml 里配置的默认模型（请求未显式指定时使用）。
     * 文本请求本身不携带 model 参数，恒用文本默认模型。
     */
    private String defaultYmlModel(ModelRequest request) {
        if (request == null || request.getModality() == null) return textModel;
        return switch (request.getModality()) {
            case TEXT -> textModel;
            case IMAGE -> imageModel;
            case VIDEO -> videoModel;
            case THREED -> threedModel;
            case AUDIO -> audioModel;
        };
    }

    /**
     * 提取请求实际使用的模型 ID：显式指定优先，否则用各模态默认模型。
     * 用于用户自定义模型命中判断与扣费判断。
     */
    private String requestModel(ModelRequest request) {
        String param = paramModelOf(request);
        return param != null ? param : defaultYmlModel(request);
    }

    /**
     * 解析结果：Key 明文（仅内存）+ 接口地址 + 是否用户自有接入 + 协议 / 完整URL 模式 + 生效模型
     */
    public record ResolvedCredential(String apiKey, String baseUrl, boolean userOwned,
                                     String protocol, boolean fullUrl, String modelId) {
        public String authHeader() {
            return "Bearer " + apiKey;
        }

        /** 去尾部斜杠的接口地址，便于拼接路径 */
        public String base() {
            String b = baseUrl == null ? "" : baseUrl.trim();
            return b.endsWith("/") ? b.substring(0, b.length() - 1) : b;
        }
    }
}
