package com.aigc.platform.shared.model;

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

    private final String textProvider;
    private final String imageProvider;
    private final String videoProvider;

    public AdapterRegistry(
            List<ModelAdapter> adapterList,
            @Value("${app.model.text.default-provider:mock}") String textProvider,
            @Value("${app.model.image.default-provider:mock}") String imageProvider,
            @Value("${app.model.video.default-provider:mock}") String videoProvider) {
        this.textProvider = textProvider;
        this.imageProvider = imageProvider;
        this.videoProvider = videoProvider;

        for (ModelAdapter adapter : adapterList) {
            String key = adapterKey(adapter.getModality(), adapter.getProviderKey());
            adaptersByKey.put(key, adapter);
            log.info("Registered ModelAdapter: {} -> {}", key, adapter.getClass().getSimpleName());
        }

        // 设置默认 adapter
        registerDefault(Modality.TEXT, textProvider);
        registerDefault(Modality.IMAGE, imageProvider);
        registerDefault(Modality.VIDEO, videoProvider);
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
