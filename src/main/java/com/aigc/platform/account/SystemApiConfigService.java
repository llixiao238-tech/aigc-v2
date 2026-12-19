package com.aigc.platform.account;

import com.aigc.platform.shared.common.BusinessException;
import com.aigc.platform.shared.security.ApiKeyCipher;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

/**
 * 平台默认 API 配置服务
 *
 * 职责：
 * 1. 首次启动从 application.yml 播种（仅当库中该槽位无记录）
 * 2. 给 ApiKeyResolver 提供运行时凭据（内存缓存，保存后失效，无需重启）
 * 3. 管理员读写配置、测试连通性、查变更记录
 *
 * 安全口径：
 * - Key 明文只在内存中出现，落库为 AES-GCM 密文 + 末 4 位
 * - 对外视图一律返回掩码，不提供明文回显
 * - 变更记录只记 Key 末 4 位的差异
 */
@Slf4j
@Service
public class SystemApiConfigService {

    private final SystemApiConfigRepository repository;
    private final SystemApiConfigLogRepository logRepository;
    private final ApiKeyCipher apiKeyCipher;
    private final ConnectivityProbe probe;
    private final PlatformModelCatalog catalog;

    /** yml 出厂值，作为兜底与播种来源 */
    private final Map<String, Seed> seeds = new HashMap<>();

    /** slot -> 运行时凭据缓存；更新配置时整表清空，下次读重新加载 */
    private final Map<String, RuntimeCredential> cache = new ConcurrentHashMap<>();

    public SystemApiConfigService(
            SystemApiConfigRepository repository,
            SystemApiConfigLogRepository logRepository,
            ApiKeyCipher apiKeyCipher,
            ConnectivityProbe probe,
            PlatformModelCatalog catalog,
            @Value("${app.model.text.api-key:}") String textKey,
            @Value("${app.model.text.base-url:}") String textUrl,
            @Value("${app.model.text.model:deepseek-v4.1-flash}") String textModel,
            @Value("${app.model.image.api-key:}") String imageKey,
            @Value("${app.model.image.base-url:}") String imageUrl,
            @Value("${app.model.image.model:doubao-seedream-5-0-260128}") String imageModel,
            @Value("${app.model.video.api-key:}") String videoKey,
            @Value("${app.model.video.base-url:}") String videoUrl,
            @Value("${app.model.video.model:doubao-seedance-2-0-260128}") String videoModel,
            @Value("${app.model.threed.api-key:}") String threedKey,
            @Value("${app.model.threed.base-url:}") String threedUrl,
            @Value("${app.model.threed.model:hy-3d-3.0}") String threedModel,
            @Value("${app.model.zealman.base-url:}") String zealmanUrl,
            @Value("${app.model.wan.api-key:}") String wanKey,
            @Value("${app.model.wan.base-url:}") String wanUrl,
            @Value("${app.model.wan.model:wan3.0-video}") String wanModel,
            @Value("${app.visual-search.api-key:}") String visualSearchKey,
            @Value("${app.visual-search.base-url:https://google.serper.dev/images}") String visualSearchUrl,
            @Value("${app.visual-search.provider:serper}") String visualSearchProvider) {
        this.repository = repository;
        this.logRepository = logRepository;
        this.apiKeyCipher = apiKeyCipher;
        this.probe = probe;
        this.catalog = catalog;

        seeds.put(SystemApiSlots.TEXT, new Seed(textUrl, textModel, textKey));
        seeds.put(SystemApiSlots.IMAGE, new Seed(imageUrl, imageModel, imageKey));
        seeds.put(SystemApiSlots.VIDEO, new Seed(videoUrl, videoModel, videoKey));
        seeds.put(SystemApiSlots.THREED, new Seed(threedUrl, threedModel, threedKey));
        seeds.put(SystemApiSlots.ZEALMAN, new Seed(zealmanUrl, null, null));
        seeds.put(SystemApiSlots.WAN, new Seed(wanUrl, wanModel, wanKey));
        seeds.put(SystemApiSlots.VISUAL_SEARCH, new Seed(visualSearchUrl, visualSearchProvider, visualSearchKey));
    }

    /** yml 出厂值 */
    private record Seed(String baseUrl, String modelId, String apiKey) {
    }

    /**
     * 运行时凭据
     *
     * @param apiKey  明文 Key（zealman 为空串）
     * @param baseUrl 接口地址
     * @param modelId 默认模型 ID（zealman 为 null）
     */
    public record RuntimeCredential(String apiKey, String baseUrl, String modelId) {
        public boolean usable() {
            return baseUrl != null && !baseUrl.isBlank();
        }
    }

    /** 页面视图（Key 为掩码） */
    public record SlotView(String slot, String label, String desc, String providerKey,
                           boolean hasKey, boolean editableModel, boolean freeModelInput,
                           String baseUrl, String modelId, String keyMasked,
                           boolean fromDatabase, String updatedBy, String updatedAt,
                           Boolean lastTestOk, String lastTestAt, String lastTestMessage,
                           List<ModelOption> modelOptions) {
    }

    /** 默认模型下拉选项 */
    public record ModelOption(String value, String label) {
    }

    /** 保存请求（apiKey 为空 = 沿用旧值） */
    public record UpdateCommand(String baseUrl, String modelId, String apiKey) {
    }

    /** 变更记录视图 */
    public record LogView(Long id, String slot, String slotLabel, String operator,
                          String fieldLabel, String oldValue, String newValue, String createdAt) {
    }

    // ==================================================================
    // 播种
    // ==================================================================

    /**
     * 首次启动播种：库中缺失的槽位用 yml 值补齐。
     * 已有记录的槽位不覆盖，保证管理员改过的配置不会在重启后被冲掉。
     */
    @Transactional
    public void seedIfAbsent() {
        List<String> created = new ArrayList<>();
        for (SystemApiSlots.SlotMeta meta : SystemApiSlots.SLOTS) {
            Seed seed = seeds.get(meta.slot());
            Optional<SystemApiConfig> existing = repository.findBySlot(meta.slot());
            if (existing.isPresent()) {
                // 文本槽位：仍为系统出厂值（管理员未改过）时跟随 application.yml 刷新，
                // 保证所有文本调用统一走当前配置的端点 / 模型 / Key
                if (SystemApiSlots.TEXT.equals(meta.slot())
                        && "system".equals(existing.get().getUpdatedBy()) && seed != null) {
                    refreshTextSeed(existing.get(), seed);
                } else if (meta.hasKey() && seed != null) {
                    // 其余槽位只在「系统播种但没 Key」时补一次：历史版本 yml 里还没配 Key，
                    // 播种出来的行 Key 为空，之后补上 yml 也不会自动生效，必须在这里自愈
                    fillMissingKey(existing.get(), meta, seed);
                }
                continue;
            }
            if (seed == null) continue;
            String key = nz(seed.apiKey());
            if (meta.hasKey() && key.isEmpty() && isBlank(seed.baseUrl())) {
                // 完全没有任何出厂值，跳过（例如未配置的槽位）
                continue;
            }
            SystemApiConfig entity = SystemApiConfig.builder()
                    .slot(meta.slot())
                    .providerKey(meta.providerKey())
                    .baseUrl(nz(seed.baseUrl()))
                    .modelId(seed.modelId())
                    .keyCiphertext(key.isEmpty() ? null : apiKeyCipher.encrypt(key))
                    .keyLast4(key.isEmpty() ? null : last4(key))
                    .updatedBy("system")
                    .updatedAt(LocalDateTime.now())
                    .build();
            repository.save(entity);
            created.add(meta.slot());
        }
        if (!created.isEmpty()) {
            log.info("系统 API 配置已从 application.yml 播种: {}", created);
        }
    }

    /** 文本槽位跟随 yml 出厂值刷新（仅限管理员尚未改过的系统配置） */
    private void refreshTextSeed(SystemApiConfig entity, Seed seed) {
        String key = nz(seed.apiKey());
        boolean changed = false;
        if (!nz(seed.baseUrl()).equals(nz(entity.getBaseUrl()))) {
            entity.setBaseUrl(nz(seed.baseUrl()));
            changed = true;
        }
        if (!nz(seed.modelId()).equals(nz(entity.getModelId()))) {
            entity.setModelId(seed.modelId());
            changed = true;
        }
        if (!key.isEmpty() && !last4(key).equals(nz(entity.getKeyLast4()))) {
            entity.setKeyCiphertext(apiKeyCipher.encrypt(key));
            entity.setKeyLast4(last4(key));
            changed = true;
        }
        if (changed) {
            entity.setUpdatedAt(LocalDateTime.now());
            repository.save(entity);
            invalidateCache();
            log.info("文本槽位已按 application.yml 刷新：{} / {}", entity.getBaseUrl(), entity.getModelId());
        }
    }

    /**
     * 系统播种的槽位缺 Key 时，用 application.yml 的出厂 Key 补上。
     * 管理员改过的槽位（updatedBy 不是 system）一律不动，避免覆盖线上配置。
     */
    private void fillMissingKey(SystemApiConfig entity, SystemApiSlots.SlotMeta meta, Seed seed) {
        String key = nz(seed.apiKey());
        if (key.isEmpty() || !"system".equals(entity.getUpdatedBy())) return;
        if (!isBlank(entity.getKeyCiphertext())) return;
        entity.setKeyCiphertext(apiKeyCipher.encrypt(key));
        entity.setKeyLast4(last4(key));
        entity.setUpdatedAt(LocalDateTime.now());
        repository.save(entity);
        invalidateCache();
        log.info("槽位 {} 的系统 API Key 已按 application.yml 补齐（尾号 {}）", meta.slot(), last4(key));
    }

    // ==================================================================
    // 运行时读取（供 ApiKeyResolver 调用）
    // ==================================================================

    /**
     * 取某槽位的运行时凭据。
     * 库中无记录或地址为空时返回 empty，由调用方回落到 yml 静态值。
     */
    public Optional<RuntimeCredential> resolve(String slot) {
        RuntimeCredential cached = cache.get(slot);
        if (cached != null) {
            return cached.usable() ? Optional.of(cached) : Optional.empty();
        }
        RuntimeCredential loaded = loadFromDatabase(slot);
        if (loaded == null) {
            // 解密失败等异常情况：不写缓存，让下次请求重试并回落到 yml
            return Optional.empty();
        }
        cache.put(slot, loaded);
        return loaded.usable() ? Optional.of(loaded) : Optional.empty();
    }

    /** 按模态推断槽位（适配器侧只需要「我该读哪一组」） */
    public static String slotOfModality(String modality) {
        if (modality == null) return null;
        return switch (modality.toUpperCase()) {
            case "TEXT" -> SystemApiSlots.TEXT;
            case "IMAGE" -> SystemApiSlots.IMAGE;
            case "VIDEO" -> SystemApiSlots.VIDEO;
            case "THREED" -> SystemApiSlots.THREED;
            default -> null;
        };
    }

    private RuntimeCredential loadFromDatabase(String slot) {
        Optional<SystemApiConfig> found = repository.findBySlot(slot);
        if (found.isEmpty()) return null;
        SystemApiConfig e = found.get();
        String key = "";
        if (e.getKeyCiphertext() != null && !e.getKeyCiphertext().isBlank()) {
            try {
                key = apiKeyCipher.decrypt(e.getKeyCiphertext());
            } catch (Exception ex) {
                log.error("槽位 {} 的 API Key 解密失败，回退 yml 出厂值: {}", slot, ex.getMessage());
                return null;
            }
        }
        return new RuntimeCredential(key, nz(e.getBaseUrl()), e.getModelId());
    }

    /** 配置变更后调用，清空运行时缓存 */
    public void invalidateCache() {
        cache.clear();
    }

    // ==================================================================
    // 管理员查询
    // ==================================================================

    public List<SlotView> listAll() {
        List<SlotView> out = new ArrayList<>();
        for (SystemApiSlots.SlotMeta meta : SystemApiSlots.SLOTS) {
            out.add(toView(meta));
        }
        return out;
    }

    public SlotView get(String slot) {
        SystemApiSlots.SlotMeta meta = SystemApiSlots.of(slot);
        if (meta == null) {
            throw new BusinessException("BAD_SLOT", "未知的配置项: " + slot);
        }
        return toView(meta);
    }

    private SlotView toView(SystemApiSlots.SlotMeta meta) {
        Optional<SystemApiConfig> found = repository.findBySlot(meta.slot());
        Seed seed = seeds.get(meta.slot());

        String baseUrl;
        String modelId;
        String keyMasked;
        boolean fromDatabase = found.isPresent();
        String updatedBy = null;
        String updatedAt = null;
        Boolean lastTestOk = null;
        String lastTestAt = null;
        String lastTestMessage = null;

        if (found.isPresent()) {
            SystemApiConfig e = found.get();
            baseUrl = nz(e.getBaseUrl());
            modelId = e.getModelId();
            keyMasked = e.getKeyLast4() == null ? null : "••••••••" + e.getKeyLast4();
            updatedBy = e.getUpdatedBy();
            updatedAt = e.getUpdatedAt() == null ? null : e.getUpdatedAt().toString();
            lastTestOk = e.getLastTestOk();
            lastTestAt = e.getLastTestAt() == null ? null : e.getLastTestAt().toString();
            lastTestMessage = e.getLastTestMessage();
        } else if (seed != null) {
            // 尚未入库（例如播种被跳过），展示 yml 值，标记为未保存
            baseUrl = nz(seed.baseUrl());
            modelId = seed.modelId();
            String k = nz(seed.apiKey());
            keyMasked = k.isEmpty() ? null : "••••••••" + last4(k);
        } else {
            baseUrl = "";
            modelId = null;
            keyMasked = null;
        }

        return new SlotView(meta.slot(), meta.label(), meta.desc(), meta.providerKey(),
                meta.hasKey(), meta.editableModel(), meta.freeModelInput(),
                baseUrl, modelId, keyMasked, fromDatabase, updatedBy, updatedAt,
                lastTestOk, lastTestAt, lastTestMessage, modelOptions(meta));
    }

    /** 默认模型下拉选项：文本无白名单（允许手填），其余从平台目录按族取 */
    private List<ModelOption> modelOptions(SystemApiSlots.SlotMeta meta) {
        if (!meta.editableModel() || meta.freeModelInput()) {
            return List.of();
        }
        return catalog.byFamily(meta.family()).stream()
                .map(m -> new ModelOption(m.id(), m.name()))
                .toList();
    }

    // ==================================================================
    // 管理员保存
    // ==================================================================

    @Transactional
    public SlotView update(String slot, UpdateCommand cmd, String operator) {
        SystemApiSlots.SlotMeta meta = SystemApiSlots.of(slot);
        if (meta == null) {
            throw new BusinessException("BAD_SLOT", "未知的配置项: " + slot);
        }
        if (cmd == null) {
            throw new BusinessException("EMPTY_BODY", "请求体不能为空");
        }

        String newBaseUrl = nz(cmd.baseUrl());
        if (newBaseUrl.isEmpty()) {
            throw new BusinessException("EMPTY_BASE_URL", "请填写接口地址");
        }
        if (!newBaseUrl.startsWith("http://") && !newBaseUrl.startsWith("https://")) {
            throw new BusinessException("BAD_BASE_URL", "接口地址必须以 http:// 或 https:// 开头");
        }

        String newModelId = null;
        if (meta.editableModel()) {
            newModelId = nz(cmd.modelId());
            if (newModelId.isEmpty()) {
                throw new BusinessException("EMPTY_MODEL", "请填写默认模型");
            }
            if (newModelId.length() > 128) {
                throw new BusinessException("LONG_MODEL", "模型 ID 不能超过 128 个字符");
            }
            // 文本允许手填任意兼容模型；图像/视频/3D 必须在平台目录内，避免选择器指向已下线模型
            if (!meta.freeModelInput() && !catalog.containsInFamily(meta.family(), newModelId)) {
                throw new BusinessException("BAD_MODEL",
                        "模型 " + newModelId + " 不在平台可用清单中，请从下拉列表选择");
            }
        }

        SystemApiConfig entity = repository.findBySlot(slot).orElseGet(() -> {
            SystemApiConfig fresh = new SystemApiConfig();
            fresh.setSlot(slot);
            fresh.setProviderKey(meta.providerKey());
            return fresh;
        });

        List<SystemApiConfigLog> logs = new ArrayList<>();
        LocalDateTime now = LocalDateTime.now();

        // 接口地址
        if (!newBaseUrl.equals(nz(entity.getBaseUrl()))) {
            logs.add(log(slot, operator, "接口地址", orDash(nz(entity.getBaseUrl())), newBaseUrl, now));
            entity.setBaseUrl(newBaseUrl);
        }

        // 默认模型
        if (meta.editableModel() && !nz(newModelId).equals(nz(entity.getModelId()))) {
            logs.add(log(slot, operator, "默认模型", orDash(nz(entity.getModelId())), newModelId, now));
            entity.setModelId(newModelId);
        }

        // API Key：留空表示不修改
        String newKey = nz(cmd.apiKey());
        if (meta.hasKey() && !newKey.isEmpty()) {
            String oldMask = entity.getKeyLast4() == null ? "（未配置）" : "尾号 " + entity.getKeyLast4();
            String newMask = "尾号 " + last4(newKey);
            if (!newMask.equals(oldMask)) {
                logs.add(log(slot, operator, "API Key", oldMask, newMask, now));
            }
            entity.setKeyCiphertext(apiKeyCipher.encrypt(newKey));
            entity.setKeyLast4(last4(newKey));
        }

        entity.setUpdatedBy(operator);
        entity.setUpdatedAt(now);
        repository.save(entity);

        if (!logs.isEmpty()) {
            logRepository.saveAll(logs);
            log.info("管理员 {} 更新系统配置 [{}]，变更 {} 项", operator, slot, logs.size());
        }

        invalidateCache();
        return toView(meta);
    }

    // ==================================================================
    // 连通性测试
    // ==================================================================

    /**
     * 测试某槽位的连通性。
     * key 为空时用已保存的 Key；draft 参数用于「改了还没保存」时先试一下。
     */
    @Transactional
    public ConnectivityProbe.Result test(String slot, String draftBaseUrl,
                                         String draftModelId, String draftApiKey) {
        SystemApiSlots.SlotMeta meta = SystemApiSlots.of(slot);
        if (meta == null) {
            throw new BusinessException("BAD_SLOT", "未知的配置项: " + slot);
        }
        Optional<SystemApiConfig> found = repository.findBySlot(slot);
        Seed seed = seeds.get(slot);

        String baseUrl = nz(draftBaseUrl);
        if (baseUrl.isEmpty()) {
            baseUrl = found.map(e -> nz(e.getBaseUrl()))
                    .orElseGet(() -> seed == null ? "" : nz(seed.baseUrl()));
        }
        String modelId = nz(draftModelId);
        if (modelId.isEmpty() && meta.editableModel()) {
            modelId = found.map(SystemApiConfig::getModelId)
                    .orElseGet(() -> seed == null ? "" : nz(seed.modelId()));
        }
        if (nz(modelId).isEmpty() && meta.editableModel()) {
            modelId = seed == null ? "" : nz(seed.modelId());
        }

        String key = nz(draftApiKey);
        if (key.isEmpty() && meta.hasKey()) {
            if (found.isPresent() && found.get().getKeyCiphertext() != null
                    && !found.get().getKeyCiphertext().isBlank()) {
                try {
                    key = apiKeyCipher.decrypt(found.get().getKeyCiphertext());
                } catch (Exception e) {
                    return new ConnectivityProbe.Result(false, "已保存的 API Key 解密失败，请重新填写");
                }
            } else if (seed != null) {
                key = nz(seed.apiKey());
            }
        }
        if (meta.hasKey() && key.isEmpty()) {
            return new ConnectivityProbe.Result(false, "尚未配置 API Key，无法测试");
        }

        ConnectivityProbe.Result result = probe.probeFamily(
                meta.family(), baseUrl, key, meta.editableModel() ? modelId : "minimax-h3");

        // 测试结果落到配置行，供页面展示健康状态（不改动其他字段）
        final String effectiveBaseUrl = baseUrl;
        SystemApiConfig target = found.orElseGet(() -> {
            SystemApiConfig fresh = new SystemApiConfig();
            fresh.setSlot(slot);
            fresh.setProviderKey(meta.providerKey());
            fresh.setBaseUrl(effectiveBaseUrl);
            return fresh;
        });
        target.setLastTestOk(result.success());
        target.setLastTestAt(LocalDateTime.now());
        target.setLastTestMessage(result.message());
        repository.save(target);

        return result;
    }

    // ==================================================================
    // 变更记录
    // ==================================================================

    public List<LogView> history(String slot, int limit) {
        int size = Math.max(1, Math.min(limit <= 0 ? 50 : limit, 200));
        PageRequest page = PageRequest.of(0, size);
        List<SystemApiConfigLog> rows = (slot == null || slot.isBlank())
                ? logRepository.findAllByOrderByCreatedAtDescIdDesc(page)
                : logRepository.findBySlotOrderByCreatedAtDescIdDesc(slot, page);
        return rows.stream().map(r -> {
            SystemApiSlots.SlotMeta meta = SystemApiSlots.of(r.getSlot());
            return new LogView(r.getId(), r.getSlot(),
                    meta == null ? r.getSlot() : meta.label(),
                    r.getOperator(), r.getFieldLabel(), r.getOldValue(), r.getNewValue(),
                    r.getCreatedAt() == null ? null : r.getCreatedAt().toString());
        }).toList();
    }

    // ==================================================================
    // 内部工具
    // ==================================================================

    private SystemApiConfigLog log(String slot, String operator, String fieldLabel,
                                   String oldValue, String newValue, LocalDateTime at) {
        return SystemApiConfigLog.builder()
                .slot(slot)
                .operator(operator)
                .fieldLabel(fieldLabel)
                .oldValue(oldValue)
                .newValue(newValue)
                .createdAt(at)
                .build();
    }

    private static String orDash(String s) {
        return s == null || s.isBlank() ? "（空）" : s;
    }

    private static String nz(String s) {
        return s == null ? "" : s.trim();
    }

    private static boolean isBlank(String s) {
        return s == null || s.isBlank();
    }

    private static String last4(String key) {
        return key.length() >= 4 ? key.substring(key.length() - 4) : key;
    }
}
