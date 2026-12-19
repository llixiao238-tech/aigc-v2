package com.aigc.platform.shared.model;

import com.aigc.platform.account.PlatformModelCatalog;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * 适配器注册表
 * 按 (modality, providerKey) 注册，按 modality 路由默认 provider
 */
@Slf4j
@Component
public class AdapterRegistry {

    private final Map<Modality, ModelAdapter> defaultAdapters = new HashMap<>();
    private final Map<String, ModelAdapter> adaptersByKey = new HashMap<>();

    /** 平台目录：模型 ID -> 适配器族，决定同模态下该用哪个供应商适配器 */
    private final PlatformModelCatalog platformModelCatalog;

    private final String textProvider;
    private final String imageProvider;
    private final String videoProvider;
    private final String threedProvider;
    private final String audioProvider;

    public AdapterRegistry(
            List<ModelAdapter> adapterList,
            PlatformModelCatalog platformModelCatalog,
            @Value("${app.model.text.default-provider:mock}") String textProvider,
            @Value("${app.model.image.default-provider:mock}") String imageProvider,
            @Value("${app.model.video.default-provider:mock}") String videoProvider,
            @Value("${app.model.threed.default-provider:hunyuan}") String threedProvider,
            @Value("${app.model.audio.default-provider:compshare-audio}") String audioProvider) {
        this.platformModelCatalog = platformModelCatalog;
        this.textProvider = textProvider;
        this.imageProvider = imageProvider;
        this.videoProvider = videoProvider;
        this.threedProvider = threedProvider;
        this.audioProvider = audioProvider;

        for (ModelAdapter adapter : adapterList) {
            String key = adapterKey(adapter.getModality(), adapter.getProviderKey());
            adaptersByKey.put(key, adapter);
            log.info("Registered ModelAdapter: {} -> {}", key, adapter.getClass().getSimpleName());
        }

        // 设置默认 adapter
        registerDefault(Modality.TEXT, textProvider);
        registerDefault(Modality.IMAGE, imageProvider);
        registerDefault(Modality.VIDEO, videoProvider);
        registerDefault(Modality.THREED, threedProvider);
        registerDefault(Modality.AUDIO, audioProvider);
    }

    /**
     * 获取指定模态的默认 adapter
     */
    public ModelAdapter getAdapter(Modality modality) {
        ModelAdapter adapter = defaultAdapters.get(modality);
        if (adapter == null) {
            throw new IllegalStateException("No default adapter configured for modality: " + modality);
        }
        return adapter;
    }

    /**
     * 按「模型 ID」取适配器：同一模态下并存多家供应商时（如图像的方舟 Seedream 与优云
     * Qwen-Image），只按模态取默认适配器会把别家的模型名发给错的端点，直接 400。
     *
     * <p>模型未在平台目录登记（用户自定义模型等）时回落到该模态默认适配器，
     * 保持原有行为不变。
     */
    public ModelAdapter getAdapterForModel(Modality modality, String modelId) {
        // 已停用模型（欠费 / 下线）：选择器已不展示，这里兜底拦截，
        // 防止前端缓存或旧任务把请求继续打到不可用的供应商上，白扣一次额度。
        if (platformModelCatalog.isDisabled(modelId)) {
            throw new com.aigc.platform.shared.common.BusinessException(
                    "MODEL_DISABLED", "该模型已暂停服务，请在模型列表中重新选择");
        }
        // 未指定模型时按「目录里该模态第一条」路由：前端选择器的默认值就是这一条，
        // 否则会落到 yml 的静态默认适配器上，和用户看到的默认模型不是同一个供应商
        String effectiveModelId = modelId;
        if (effectiveModelId == null || effectiveModelId.isBlank()) {
            List<PlatformModelCatalog.PlatformModel> defaults = platformModelCatalog.byModality(modality.name());
            effectiveModelId = defaults.isEmpty() ? null : defaults.get(0).id();
        }
        PlatformModelCatalog.PlatformModel pm = platformModelCatalog.get(effectiveModelId);
        if (pm != null) {
            String providerKey = PlatformModelCatalog.providerKeyOfFamily(pm.family());
            if (providerKey != null) {
                ModelAdapter adapter = adaptersByKey.get(adapterKey(modality, providerKey));
                if (adapter != null) {
                    return adapter;
                }
                log.warn("模型 {} 需要 provider={} 的 {} 适配器，但未注册，回落默认适配器",
                        effectiveModelId, providerKey, modality);
            }
        }
        return getAdapter(modality);
    }

    /**
     * 获取指定模态 + 供应商的 adapter
     */
    public Optional<ModelAdapter> getAdapter(Modality modality, String providerKey) {
        return Optional.ofNullable(adaptersByKey.get(adapterKey(modality, providerKey)));
    }

    private void registerDefault(Modality modality, String providerKey) {
        ModelAdapter adapter = adaptersByKey.get(adapterKey(modality, providerKey));
        if (adapter != null) {
            defaultAdapters.put(modality, adapter);
            log.info("Default adapter for {}: {} ({})", modality, providerKey, adapter.getClass().getSimpleName());
        } else {
            log.warn("No adapter found for {} with provider '{}'", modality, providerKey);
        }
    }

    private String adapterKey(Modality modality, String providerKey) {
        return modality.name() + ":" + providerKey;
    }
}
