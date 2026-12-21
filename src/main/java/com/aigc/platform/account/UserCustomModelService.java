package com.aigc.platform.account;

import com.aigc.platform.shared.common.BusinessException;
import com.aigc.platform.shared.security.ApiKeyCipher;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;

/**
 * 用户自定义模型服务 + 平台预置模型目录
 *
 * 用户可在「账户中心 → 模型接入」添加任意模型（类型 / 协议 / 请求地址 / 模型 ID / Key），
 * 调用时命中自定义模型的请求走用户端点与 Key（不消耗平台积分）。
 * Key 明文仅存在于内存，落库为 AES-GCM 密文 + 末 4 位掩码。
 *
 * 平台预置目录统一由 {@link PlatformModelCatalog} 提供，与管理员「系统配置」页共用同一份数据，
 * 避免配置页改了默认模型而选择器还挂着旧模型。
 * 平台模型连通性测试使用「系统配置」里当前生效的凭据与地址（管理员改过即为改后的值）。
 * 连通性测试为防付费探针：以非法/缺参请求触发参数校验 4xx，不产生实际生成费用。
 */
@Slf4j
@Service
public class UserCustomModelService {

    private static final Set<String> ALLOWED_MODALITIES = Set.of("TEXT", "IMAGE", "VIDEO", "THREED");

    private final UserCustomModelRepository repository;
    private final ApiKeyCipher apiKeyCipher;
    private final PlatformModelCatalog catalog;
    private final SystemApiConfigService systemConfigService;
    private final ConnectivityProbe probe;

    public UserCustomModelService(
            UserCustomModelRepository repository,
            ApiKeyCipher apiKeyCipher,
            PlatformModelCatalog catalog,
            SystemApiConfigService systemConfigService,
            ConnectivityProbe probe) {
        this.repository = repository;
        this.apiKeyCipher = apiKeyCipher;
        this.catalog = catalog;
        this.systemConfigService = systemConfigService;
        this.probe = probe;
    }

    private static String nz(String s) {
        return s == null ? "" : s.trim();
    }

    private static String blankToNull(String s) {
        String t = nz(s);
        return t.isEmpty() ? null : t;
    }

    private static String last4(String key) {
        return key.length() >= 4 ? key.substring(key.length() - 4) : key;
    }

    // ==================================================================
    // DTO
    // ==================================================================

    /** 用户自定义模型视图（Key 仅返回掩码） */
    public record CustomModelView(Long id, String modelId, String displayName, String modality,
                                  String protocol, String protocolLabel, String baseUrl, boolean fullUrl,
                                  String spec, String keyMasked, String updatedAt) {
    }

    /** 协议选项（供前端按类型过滤） */
    public record ProtocolOption(String code, String label, String modality, String pathHint) {
    }

    /** 新建 / 更新请求（apiKey 为空时更新场景沿用旧 Key） */
    public record UpsertCommand(String modelId, String displayName, String modality, String protocol,
                                String baseUrl, Boolean fullUrl, String spec, String apiKey) {
    }

    /** 连通性测试结果 */
    public record TestResult(boolean success, String message) {
    }

    /** Agent 模型清单条目（区别于平台目录的轻量视图） */
    public record PlatformItem(String id, String name, String spec, String modality) {
    }

    public record CustomItem(String id, String name, String spec, String modality) {
    }

    /** Agent 模型清单：平台预置 + 用户自定义 */
    public record DirectoryView(List<PlatformItem> platform, List<CustomItem> custom) {
    }

    // ==================================================================
    // 查询
    // ==================================================================

    /** 账户中心：平台预置目录（含测试所需信息） */
    public List<PlatformModelCatalog.PlatformModel> platformCatalog() {
        return catalog.all();
    }

    /** 账户中心：当前用户的自定义模型列表 */
    public List<CustomModelView> list(Long userId) {
        return repository.findByUserIdOrderByIdAsc(userId).stream().map(this::toView).toList();
    }

    /** 协议选项 */
    public List<ProtocolOption> protocolOptions() {
        return Arrays.stream(CustomProtocol.values())
                .map(p -> new ProtocolOption(p.code(), p.label(), p.modality().name(), p.pathHint()))
                .toList();
    }

    /** Agent 模型清单（平台预置 + 当前用户自定义） */
    public DirectoryView directory(Long userId) {
        List<PlatformItem> platform = catalog.all().stream()
                .map(p -> new PlatformItem(p.id(), p.name(), p.spec(), p.modality()))
                .toList();
        List<CustomItem> custom = repository.findByUserIdOrderByIdAsc(userId).stream()
                .map(m -> new CustomItem(m.getModelId(),
                        blankToNull(m.getDisplayName()) != null ? m.getDisplayName() : m.getModelId(),
                        m.getSpec(), m.getModality()))
                .toList();
        return new DirectoryView(platform, custom);
    }

    // ==================================================================
    // 增删改
    // ==================================================================

    @Transactional
    public CustomModelView create(Long userId, UpsertCommand cmd) {
        validate(cmd, null, userId);
        String key = nz(cmd.apiKey());
        if (key.isEmpty()) {
            throw new BusinessException("EMPTY_KEY", "请填写 API Key");
        }
        LocalDateTime now = LocalDateTime.now();
        UserCustomModel entity = UserCustomModel.builder()
                .userId(userId)
                .modelId(cmd.modelId().trim())
                .displayName(blankToNull(cmd.displayName()))
                .modality(cmd.modality().trim().toUpperCase(Locale.ROOT))
                .protocol(cmd.protocol().trim())
                .baseUrl(cmd.baseUrl().trim())
                .fullUrl(Boolean.TRUE.equals(cmd.fullUrl()))
                .spec(blankToNull(cmd.spec()))
                .keyCiphertext(apiKeyCipher.encrypt(key))
                .keyLast4(last4(key))
                .createdAt(now)
                .updatedAt(now)
                .build();
        repository.save(entity);
        log.info("用户 {} 添加自定义模型: {} ({} / {})", userId, entity.getModelId(),
                entity.getModality(), entity.getProtocol());
        return toView(entity);
    }

    @Transactional
    public CustomModelView update(Long userId, Long id, UpsertCommand cmd) {
        UserCustomModel entity = repository.findByIdAndUserId(id, userId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "模型不存在或已被删除"));
        validate(cmd, id, userId);
        String key = nz(cmd.apiKey());
        if (!key.isEmpty()) {
            entity.setKeyCiphertext(apiKeyCipher.encrypt(key));
            entity.setKeyLast4(last4(key));
        }
        entity.setModelId(cmd.modelId().trim());
        entity.setDisplayName(blankToNull(cmd.displayName()));
        entity.setModality(cmd.modality().trim().toUpperCase(Locale.ROOT));
        entity.setProtocol(cmd.protocol().trim());
        entity.setBaseUrl(cmd.baseUrl().trim());
        entity.setFullUrl(Boolean.TRUE.equals(cmd.fullUrl()));
        entity.setSpec(blankToNull(cmd.spec()));
        entity.setUpdatedAt(LocalDateTime.now());
        repository.save(entity);
        log.info("用户 {} 更新自定义模型: {}(id={})", userId, entity.getModelId(), id);
        return toView(entity);
    }

    @Transactional
    public void delete(Long userId, Long id) {
        UserCustomModel entity = repository.findByIdAndUserId(id, userId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "模型不存在或已被删除"));
        repository.delete(entity);
        log.info("用户 {} 删除自定义模型: {}(id={})", userId, entity.getModelId(), id);
    }

    // ==================================================================
    // 连通性测试（防付费探针）
    // ==================================================================

    /** 测试用户自定义模型（使用其保存的端点与 Key） */
    public TestResult test(Long userId, Long id) {
        UserCustomModel m = repository.findByIdAndUserId(id, userId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "模型不存在或已被删除"));
        String key;
        try {
            key = apiKeyCipher.decrypt(m.getKeyCiphertext());
        } catch (Exception e) {
            return new TestResult(false, "API Key 解密失败，请重新保存");
        }
        String url = CustomModelUrls.submit(m.getProtocol(), m.getBaseUrl(),
                Boolean.TRUE.equals(m.getFullUrl()), m.getModelId());
        return wrap(probe.probeProtocol(m.getProtocol(), url, key, m.getModelId()));
    }

    /**
     * 表单内连通性测试（配置尚未保存）：
     * apiKey 为空且提供了已保存记录 id（编辑场景）时回退该记录的 Key。
     */
    public TestResult testDraft(Long userId, Long id, String modelId, String protocolCode,
                                String baseUrl, Boolean fullUrl, String apiKey) {
        CustomProtocol protocol = CustomProtocol.fromCode(nz(protocolCode));
        if (protocol == null) {
            return new TestResult(false, "请选择接入协议");
        }
        String mid = nz(modelId);
        if (mid.isEmpty()) {
            return new TestResult(false, "请填写模型 ID");
        }
        String url = nz(baseUrl);
        if (url.isEmpty()) {
            return new TestResult(false, "请填写请求地址");
        }
        try {
            com.aigc.platform.shared.common.SafeUrlValidator.requirePublicHttpUrl(url);
        } catch (BusinessException e) {
            return new TestResult(false, e.getMessage());
        }
        String key = nz(apiKey);
        if (key.isEmpty() && id != null) {
            key = repository.findByIdAndUserId(id, userId)
                    .map(m -> {
                        try {
                            return apiKeyCipher.decrypt(m.getKeyCiphertext());
                        } catch (Exception e) {
                            return "";
                        }
                    })
                    .orElse("");
        }
        if (key.isEmpty()) {
            return new TestResult(false, "请填写 API Key");
        }
        String submitUrl = CustomModelUrls.submit(protocol.code(), url, Boolean.TRUE.equals(fullUrl), mid);
        return wrap(probe.probeProtocol(protocol.code(), submitUrl, key, mid));
    }

    /**
     * 测试平台预置模型
     *
     * 使用「系统配置」中当前生效的凭据与地址（管理员改过即为改后的值），
     * 未配置时回落到目录登记的出厂地址。
     */
    public TestResult testPlatform(String modelId) {
        PlatformModelCatalog.PlatformModel item = catalog.get(modelId);
        if (item == null) {
            return new TestResult(false, "平台目录中不存在模型: " + modelId);
        }
        String slot = slotOfFamily(item.family());
        String key = "";
        String url = item.defaultBaseUrl();
        if (slot != null) {
            Optional<SystemApiConfigService.RuntimeCredential> cred = systemConfigService.resolve(slot);
            if (cred.isPresent()) {
                key = nz(cred.get().apiKey());
                if (!nz(cred.get().baseUrl()).isEmpty()) {
                    url = cred.get().baseUrl();
                }
            }
        }
        if (item.requiresKey() && key.isEmpty()) {
            return new TestResult(false, "平台暂未配置该模型服务，无法测试");
        }
        if (nz(url).isEmpty()) {
            return new TestResult(false, "缺少接口地址");
        }
        return wrap(probe.probeFamily(item.family(), url, key, modelId));
    }

    /** 目录族 → 配置槽位（全量映射 Tokengine / Compshare / Ark / Hunyuan / Zealman） */
    static String slotOfFamily(String family) {
        if (family == null) return null;
        return switch (family) {
            case "openai-text" -> SystemApiSlots.TEXT;
            case "ark-image", "ark-video" -> SystemApiSlots.IMAGE;
            case "tokengine-video", "tokengine-image" -> SystemApiSlots.WAN;
            case "compshare-minimax", "compshare-image", "compshare-audio" -> SystemApiSlots.VIDEO;
            case "hunyuan" -> SystemApiSlots.THREED;
            case "zealman" -> SystemApiSlots.ZEALMAN;
            default -> null;
        };
    }

    private static TestResult wrap(ConnectivityProbe.Result r) {
        return new TestResult(r.success(), r.message());
    }

    // ==================================================================
    // 校验
    // ==================================================================

    /**
     * 校验新增 / 更新参数：
     * 模型 ID 非空、长度合法、不与平台预置冲突、同一用户内唯一（更新时排除自身）。
     */
    private void validate(UpsertCommand cmd, Long excludeId, Long userId) {
        if (cmd == null) {
            throw new BusinessException("EMPTY_BODY", "请求体不能为空");
        }
        String modelId = nz(cmd.modelId());
        if (modelId.isEmpty()) {
            throw new BusinessException("EMPTY_MODEL_ID", "请填写模型 ID");
        }
        if (modelId.length() > 128) {
            throw new BusinessException("LONG_MODEL_ID", "模型 ID 不能超过 128 个字符");
        }
        if (catalog.contains(modelId)) {
            throw new BusinessException("CONFLICT_PLATFORM_MODEL",
                    "模型 ID 与平台预置模型重复，可直接使用平台模型；如需自定义请更换 ID");
        }
        String modality = nz(cmd.modality()).toUpperCase(Locale.ROOT);
        if (!ALLOWED_MODALITIES.contains(modality)) {
            throw new BusinessException("BAD_MODALITY", "模型类型仅支持 文本 / 图像 / 视频 / 3D");
        }
        CustomProtocol protocol = CustomProtocol.fromCode(nz(cmd.protocol()));
        if (protocol == null) {
            throw new BusinessException("BAD_PROTOCOL", "请选择接入协议");
        }
        if (!protocol.modality().name().equals(modality)) {
            throw new BusinessException("PROTOCOL_MODALITY_MISMATCH", "接入协议与模型类型不匹配");
        }
        String baseUrl = nz(cmd.baseUrl());
        if (baseUrl.isEmpty()) {
            throw new BusinessException("EMPTY_BASE_URL", "请填写请求地址");
        }
        // GEN-06：仅允许公网 http(s)，阻断本机与内网地址（SSRF 防护）
        com.aigc.platform.shared.common.SafeUrlValidator.requirePublicHttpUrl(baseUrl);
        if (nz(cmd.displayName()).length() > 64) {
            throw new BusinessException("LONG_NAME", "展示名称不能超过 64 个字符");
        }
        if (nz(cmd.spec()).length() > 64) {
            throw new BusinessException("LONG_SPEC", "能力标注不能超过 64 个字符");
        }
        repository.findByUserIdAndModelId(userId, modelId).ifPresent(exist -> {
            if (excludeId == null || !exist.getId().equals(excludeId)) {
                throw new BusinessException("DUPLICATE_MODEL_ID", "已添加过模型 ID " + modelId + "，请勿重复添加");
            }
        });
    }

    // ==================================================================
    // 内部工具
    // ==================================================================

    private CustomModelView toView(UserCustomModel m) {
        CustomProtocol p = CustomProtocol.fromCode(m.getProtocol());
        return new CustomModelView(
                m.getId(),
                m.getModelId(),
                blankToNull(m.getDisplayName()) != null ? m.getDisplayName() : m.getModelId(),
                m.getModality(),
                m.getProtocol(),
                p == null ? m.getProtocol() : p.label(),
                m.getBaseUrl(),
                Boolean.TRUE.equals(m.getFullUrl()),
                m.getSpec(),
                "••••" + m.getKeyLast4(),
                m.getUpdatedAt() == null ? null : m.getUpdatedAt().toString());
    }
}
