package com.aigc.platform.personalization;

import com.aigc.platform.account.PlatformModelCatalog;
import com.aigc.platform.account.UserCustomModel;
import com.aigc.platform.account.UserCustomModelRepository;
import com.aigc.platform.personalization.PersonalizationDtos.*;
import com.aigc.platform.shared.common.BusinessException;
import com.aigc.platform.skills.SkillLibraryItem;
import com.aigc.platform.skills.SkillLibraryRepository;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.time.LocalDateTime;
import java.util.*;

/**
 * 创作者个性化画像与记忆账本核心服务
 *
 * <p>工程约束：
 * <ul>
 *   <li>读操作完全懒加载，冷启动绝不向 SQLite 写入空行；</li>
 *   <li>全部写方法带方法级 {@code @Transactional}（由 {@code SqliteBusyRetryAspect} 自动护航 8 次重试），绝不包裹外部 HTTP 调用；</li>
 *   <li>每次写操作完成后立即同步失效 {@link PersonalizationContextService} 缓存。</li>
 * </ul>
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class PersonalizationService {

    public static final int MAX_AESTHETIC_DNA_LEN = 160;
    public static final int MAX_DIRECTORIAL_VOICE_LEN = 120;
    public static final int MAX_AVOIDANCE_RULES_LEN = 120;
    public static final int MAX_MEMORY_CONTENT_LEN = 120;
    public static final int MAX_STORED_MEMORIES = 30;
    public static final int MAX_ENABLED_MEMORIES = 20;
    public static final int MAX_ACTIVE_SKILLS = 3;
    public static final int MIN_DURATION_SEC = 4;
    public static final int MAX_DURATION_SEC = 10;

    public static final Set<String> ALLOWED_ASPECT_RATIOS = Set.of(
            "16:9", "9:16", "1:1", "4:3", "3:4", "21:9"
    );
    public static final Set<String> ALLOWED_MEMORY_CATEGORIES = Set.of(
            "VISUAL", "DIRECTING", "AVOID"
    );
    public static final Set<String> ALLOWED_MEMORY_SOURCES = Set.of(
            "MANUAL", "FLOW_TURN", "CANVAS_NODE"
    );

    public record CreateMemoryResult(MemoryItemDto item, boolean created) {
    }

    private final UserPersonalizationProfileRepository profileRepository;
    private final UserMemoryItemRepository memoryRepository;
    private final SkillLibraryRepository skillLibraryRepository;
    private final PlatformModelCatalog platformModelCatalog;
    private final UserCustomModelRepository userCustomModelRepository;
    private final PersonalizationContextService contextService;
    private final ObjectMapper objectMapper;

    /**
     * 读取用户完整个性化状态（懒加载：无画像行时返回默认空 DTO，绝不写库）
     */
    @Transactional(readOnly = true)
    public PersonalizationStateDto getState(Long userId) {
        ProfileDto profileDto = profileRepository.findByUserId(userId)
                .map(this::toProfileDto)
                .orElseGet(ProfileDto::defaultProfile);
        List<MemoryItemDto> memories = memoryRepository.findByUserIdOrderByPinnedDescIdDesc(userId)
                .stream()
                .map(this::toMemoryDto)
                .toList();
        return new PersonalizationStateDto(profileDto, memories);
    }

    @Transactional(readOnly = true)
    public List<MemoryItemDto> listMemories(Long userId, String category, boolean enabledOnly) {
        List<UserMemoryItem> rows = enabledOnly
                ? memoryRepository.findByUserIdAndEnabledTrueOrderByPinnedDescIdDesc(userId)
                : memoryRepository.findByUserIdOrderByPinnedDescIdDesc(userId);
        String catFilter = category == null ? "" : category.trim().toUpperCase(Locale.ROOT);
        return rows.stream()
                .filter(m -> catFilter.isEmpty() || catFilter.equalsIgnoreCase(m.getCategory()))
                .map(this::toMemoryDto)
                .toList();
    }

    /**
     * 读取当前用户的默认生效技能列表（供 BE-2 技能服务投影 isDefaultActive 使用，零写库）
     */
    @Transactional(readOnly = true)
    public List<String> getActiveSkillIds(Long userId) {
        if (userId == null) {
            return List.of();
        }
        return profileRepository.findByUserId(userId)
                .map(p -> parseActiveSkillIds(p.getActiveSkillIdsJson()))
                .orElse(List.of());
    }

    /**
     * 更新创作者画像（Java 直调便捷重载：非 null 字段更新；空串或 duration<=0 清空对应字段）
     */
    @Transactional
    public ProfileDto updateProfile(Long userId, UpdateProfileRequest req) {
        return updateProfile(userId, req, null);
    }

    /**
     * 更新创作者画像（支持部分更新与显式 JSON null 清空字段）
     */
    @Transactional
    public ProfileDto updateProfile(Long userId, UpdateProfileRequest req, Set<String> presentFields) {
        if (req == null) {
            throw new BusinessException("INVALID", "请求体不能为空");
        }
        LocalDateTime now = LocalDateTime.now();
        UserPersonalizationProfile entity = profileRepository.findByUserId(userId)
                .orElseGet(() -> UserPersonalizationProfile.builder()
                        .userId(userId)
                        .enabled(true)
                        .activeSkillIdsJson("[]")
                        .createdAt(now)
                        .updatedAt(now)
                        .build());

        if (hasField(presentFields, "enabled", req.enabled() != null) && req.enabled() != null) {
            entity.setEnabled(req.enabled());
        }
        if (hasField(presentFields, "aestheticDna", req.aestheticDna() != null)) {
            entity.setAestheticDna(validateTextField(req.aestheticDna(), MAX_AESTHETIC_DNA_LEN, "视觉美学"));
        }
        if (hasField(presentFields, "directorialVoice", req.directorialVoice() != null)) {
            entity.setDirectorialVoice(validateTextField(req.directorialVoice(), MAX_DIRECTORIAL_VOICE_LEN, "导演倾向"));
        }
        if (hasField(presentFields, "avoidanceRules", req.avoidanceRules() != null)) {
            entity.setAvoidanceRules(validateTextField(req.avoidanceRules(), MAX_AVOIDANCE_RULES_LEN, "创作禁忌"));
        }
        if (hasField(presentFields, "preferredAspectRatio", req.preferredAspectRatio() != null)) {
            entity.setPreferredAspectRatio(validateAspectRatio(req.preferredAspectRatio()));
        }
        if (hasField(presentFields, "preferredImageModel", req.preferredImageModel() != null)) {
            entity.setPreferredImageModel(validateModel(userId, req.preferredImageModel(), "IMAGE"));
        }
        if (hasField(presentFields, "preferredVideoModel", req.preferredVideoModel() != null)) {
            entity.setPreferredVideoModel(validateModel(userId, req.preferredVideoModel(), "VIDEO"));
        }
        if (hasField(presentFields, "preferredDurationSec", req.preferredDurationSec() != null)) {
            entity.setPreferredDurationSec(validateDurationSec(req.preferredDurationSec()));
        }
        if (hasField(presentFields, "activeSkillIds", req.activeSkillIds() != null)) {
            List<String> validated = validateActiveSkillIds(userId, req.activeSkillIds());
            entity.setActiveSkillIdsJson(writeJsonArray(validated));
        }

        entity.setUpdatedAt(now);
        UserPersonalizationProfile saved = profileRepository.save(entity);
        evictAfterCommit(userId);
        return toProfileDto(saved);
    }

    /**
     * 切换某个技能的「默认生效」状态（供 BE-2 {@code PATCH /api/skills/{id}/default-active} 调用）
     */
    @Transactional
    public List<String> setSkillDefaultActive(Long userId, String externalId, boolean active) {
        if (externalId == null || externalId.isBlank()) {
            throw new BusinessException("INVALID", "技能标识不能为空");
        }
        String normalized = externalId.trim();
        LocalDateTime now = LocalDateTime.now();
        Optional<UserPersonalizationProfile> existingOpt = profileRepository.findByUserId(userId);

        if (!active && existingOpt.isEmpty()) {
            evictAfterCommit(userId);
            return List.of();
        }

        UserPersonalizationProfile profile = existingOpt.orElseGet(() -> UserPersonalizationProfile.builder()
                .userId(userId)
                .enabled(true)
                .activeSkillIdsJson("[]")
                .createdAt(now)
                .updatedAt(now)
                .build());

        List<String> current = new ArrayList<>(parseActiveSkillIds(profile.getActiveSkillIdsJson()));
        if (active) {
            if (!current.contains(normalized)) {
                if (current.size() >= MAX_ACTIVE_SKILLS) {
                    throw new BusinessException("LIMIT_EXCEEDED",
                            "最多同时设置 " + MAX_ACTIVE_SKILLS + " 个默认生效技能，请先取消其他技能");
                }
                current.add(normalized);
            }
        } else {
            current.remove(normalized);
        }

        profile.setActiveSkillIdsJson(writeJsonArray(current));
        profile.setUpdatedAt(now);
        profileRepository.save(profile);
        evictAfterCommit(userId);
        return List.copyOf(current);
    }

    /**
     * 删除个人技能时，原子从画像默认生效列表中剔除该技能并失效缓存（供 BE-2 调用）
     */
    @Transactional
    public void removeSkillFromProfile(Long userId, String externalId) {
        if (userId == null || externalId == null || externalId.isBlank()) {
            return;
        }
        String normalized = externalId.trim();
        profileRepository.findByUserId(userId).ifPresent(profile -> {
            List<String> current = new ArrayList<>(parseActiveSkillIds(profile.getActiveSkillIdsJson()));
            if (current.remove(normalized)) {
                profile.setActiveSkillIdsJson(writeJsonArray(current));
                profile.setUpdatedAt(LocalDateTime.now());
                profileRepository.save(profile);
            }
        });
        evictAfterCommit(userId);
    }

    /**
     * 新建单条创作记忆（同内容幂等去重；上限 30 条总存储 / 20 条同时启用）
     */
    @Transactional
    public CreateMemoryResult createMemory(Long userId, CreateMemoryRequest req) {
        if (req == null) {
            throw new BusinessException("INVALID", "请求体不能为空");
        }
        String content = cleanSingleLine(req.content());
        if (content.isEmpty()) {
            throw new BusinessException("INVALID", "记忆内容不能为空");
        }
        if (content.length() > MAX_MEMORY_CONTENT_LEN) {
            throw new BusinessException("INVALID", "记忆内容不能超过 " + MAX_MEMORY_CONTENT_LEN + " 字");
        }

        // 幂等去重：同用户同正文直接返回已有条目
        Optional<UserMemoryItem> duplicate = memoryRepository.findFirstByUserIdAndContent(userId, content);
        if (duplicate.isPresent()) {
            return new CreateMemoryResult(toMemoryDto(duplicate.get()), false);
        }

        String category = validateMemoryCategory(req.category());
        String source = validateMemorySource(req.source());
        boolean enabled = !Boolean.FALSE.equals(req.enabled());
        boolean pinned = Boolean.TRUE.equals(req.pinned());

        if (memoryRepository.countByUserId(userId) >= MAX_STORED_MEMORIES) {
            throw new BusinessException("LIMIT_EXCEEDED",
                    "最多保存 " + MAX_STORED_MEMORIES + " 条创作记忆，请先清理旧条目");
        }
        if (enabled && memoryRepository.countByUserIdAndEnabledTrue(userId) >= MAX_ENABLED_MEMORIES) {
            throw new BusinessException("LIMIT_EXCEEDED",
                    "最多同时启用 " + MAX_ENABLED_MEMORIES + " 条创作记忆，请先停用或删除旧条目");
        }

        LocalDateTime now = LocalDateTime.now();
        UserMemoryItem saved = memoryRepository.save(UserMemoryItem.builder()
                .userId(userId)
                .category(category)
                .content(content)
                .enabled(enabled)
                .pinned(pinned)
                .source(source)
                .sourceProjectId(req.sourceProjectId())
                .createdAt(now)
                .updatedAt(now)
                .build());
        evictAfterCommit(userId);
        return new CreateMemoryResult(toMemoryDto(saved), true);
    }

    /**
     * 更新单条创作记忆（强校验归属；重新启用时校验 20 条上限）
     */
    @Transactional
    public MemoryItemDto updateMemory(Long userId, Long memoryId, UpdateMemoryRequest req) {
        if (req == null) {
            throw new BusinessException("INVALID", "请求体不能为空");
        }
        UserMemoryItem item = loadOwnedMemory(userId, memoryId);

        if (req.category() != null) {
            item.setCategory(validateMemoryCategory(req.category()));
        }
        if (req.content() != null) {
            String content = cleanSingleLine(req.content());
            if (content.isEmpty()) {
                throw new BusinessException("INVALID", "记忆内容不能为空");
            }
            if (content.length() > MAX_MEMORY_CONTENT_LEN) {
                throw new BusinessException("INVALID", "记忆内容不能超过 " + MAX_MEMORY_CONTENT_LEN + " 字");
            }
            item.setContent(content);
        }
        if (req.enabled() != null) {
            boolean wasEnabled = Boolean.TRUE.equals(item.getEnabled());
            boolean nextEnabled = Boolean.TRUE.equals(req.enabled());
            if (!wasEnabled && nextEnabled
                    && memoryRepository.countByUserIdAndEnabledTrue(userId) >= MAX_ENABLED_MEMORIES) {
                throw new BusinessException("LIMIT_EXCEEDED",
                        "最多同时启用 " + MAX_ENABLED_MEMORIES + " 条创作记忆");
            }
            item.setEnabled(nextEnabled);
        }
        if (req.pinned() != null) {
            item.setPinned(req.pinned());
        }

        item.setUpdatedAt(LocalDateTime.now());
        UserMemoryItem saved = memoryRepository.save(item);
        evictAfterCommit(userId);
        return toMemoryDto(saved);
    }

    /**
     * 删除（遗忘）单条创作记忆（强校验归属）
     */
    @Transactional
    public void deleteMemory(Long userId, Long memoryId) {
        UserMemoryItem item = loadOwnedMemory(userId, memoryId);
        memoryRepository.delete(item);
        evictAfterCommit(userId);
    }

    /**
     * SQLite WAL 安全缓存失效：立即失效（覆盖单测/无事务场景）并在事务提交后再次失效，
     * 防止并发 Flow 读线程在 COMMIT 前将旧快照重新回填进内存缓存。
     */
    private void evictAfterCommit(Long userId) {
        contextService.evict(userId);
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    contextService.evict(userId);
                }
            });
        }
    }

    // ==================== 校验与映射辅助 ====================

    private UserMemoryItem loadOwnedMemory(Long userId, Long memoryId) {
        UserMemoryItem item = memoryRepository.findById(memoryId)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "记忆条目不存在"));
        if (!Objects.equals(item.getUserId(), userId)) {
            throw new BusinessException("FORBIDDEN", "无权操作该记忆条目");
        }
        return item;
    }

    private static boolean hasField(Set<String> presentFields, String name, boolean nonNullFallback) {
        return presentFields != null ? presentFields.contains(name) : nonNullFallback;
    }

    private static String validateTextField(String raw, int maxLen, String label) {
        if (raw == null) {
            return null;
        }
        String cleaned = cleanSingleLine(raw);
        if (cleaned.isEmpty()) {
            return null;
        }
        if (cleaned.length() > maxLen) {
            throw new BusinessException("INVALID", label + "不能超过 " + maxLen + " 字");
        }
        return cleaned;
    }

    private static String validateAspectRatio(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        String trimmed = raw.trim();
        if (!ALLOWED_ASPECT_RATIOS.contains(trimmed)) {
            throw new BusinessException("INVALID", "不支持的画幅比例: " + trimmed);
        }
        return trimmed;
    }

    private static Integer validateDurationSec(Integer raw) {
        if (raw == null || raw <= 0) {
            return null;
        }
        if (raw < MIN_DURATION_SEC || raw > MAX_DURATION_SEC) {
            throw new BusinessException("INVALID",
                    "视频默认时长仅支持 " + MIN_DURATION_SEC + "-" + MAX_DURATION_SEC + " 秒");
        }
        return raw;
    }

    private String validateModel(Long userId, String raw, String expectedModality) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        String modelId = raw.trim();
        if (modelId.length() > 128) {
            throw new BusinessException("INVALID", "模型标识过长");
        }
        PlatformModelCatalog.PlatformModel pm = platformModelCatalog.get(modelId);
        if (pm != null && !platformModelCatalog.isDisabled(modelId)
                && expectedModality.equalsIgnoreCase(pm.modality())) {
            return modelId;
        }
        Optional<UserCustomModel> custom = userCustomModelRepository.findByUserIdAndModelId(userId, modelId);
        if (custom.isPresent() && expectedModality.equalsIgnoreCase(custom.get().getModality())) {
            return modelId;
        }
        throw new BusinessException("INVALID", "无效或未启用的默认模型: " + modelId);
    }

    private List<String> validateActiveSkillIds(Long userId, List<String> raw) {
        if (raw == null || raw.isEmpty()) {
            return List.of();
        }
        List<String> normalized = raw.stream()
                .filter(Objects::nonNull)
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .distinct()
                .toList();
        if (normalized.size() > MAX_ACTIVE_SKILLS) {
            throw new BusinessException("LIMIT_EXCEEDED",
                    "最多同时设置 " + MAX_ACTIVE_SKILLS + " 个默认生效技能");
        }
        if (normalized.isEmpty()) {
            return List.of();
        }
        List<SkillLibraryItem> found = skillLibraryRepository.findByExternalIdIn(normalized);
        Set<String> visibleIds = new HashSet<>();
        if (found != null) {
            for (SkillLibraryItem s : found) {
                if (s != null && s.getExternalId() != null
                        && (s.getOwnerId() == null || Objects.equals(s.getOwnerId(), userId))) {
                    visibleIds.add(s.getExternalId());
                }
            }
        }
        for (String id : normalized) {
            if (!visibleIds.contains(id)) {
                throw new BusinessException("FORBIDDEN", "包含不存在或无权访问的技能: " + id);
            }
        }
        return normalized;
    }

    private static String validateMemoryCategory(String raw) {
        if (raw == null || raw.isBlank()) {
            return "VISUAL";
        }
        String upper = raw.trim().toUpperCase(Locale.ROOT);
        if (!ALLOWED_MEMORY_CATEGORIES.contains(upper)) {
            throw new BusinessException("INVALID", "不支持的记忆分类: " + raw);
        }
        return upper;
    }

    private static String validateMemorySource(String raw) {
        if (raw == null || raw.isBlank()) {
            return "MANUAL";
        }
        String upper = raw.trim().toUpperCase(Locale.ROOT);
        if (!ALLOWED_MEMORY_SOURCES.contains(upper)) {
            throw new BusinessException("INVALID", "不支持的记忆来源: " + raw);
        }
        return upper;
    }

    private static String cleanSingleLine(String raw) {
        if (raw == null) {
            return "";
        }
        return raw.replaceAll("[\\u0000-\\u001F\\u007F\\u2028\\u2029\\r\\n\\t]+", " ")
                .replaceAll("\\s{2,}", " ")
                .trim();
    }

    private List<String> parseActiveSkillIds(String json) {
        if (json == null || json.isBlank() || "[]".equals(json.trim())) {
            return List.of();
        }
        try {
            List<String> list = objectMapper.readValue(json, new TypeReference<>() {});
            if (list == null) {
                return List.of();
            }
            return list.stream()
                    .filter(Objects::nonNull)
                    .map(String::trim)
                    .filter(s -> !s.isEmpty())
                    .distinct()
                    .limit(MAX_ACTIVE_SKILLS)
                    .toList();
        } catch (Exception e) {
            log.warn("Failed to parse activeSkillIdsJson: {}", e.getMessage());
            return List.of();
        }
    }

    private String writeJsonArray(List<String> items) {
        try {
            return objectMapper.writeValueAsString(items == null ? List.of() : items);
        } catch (Exception e) {
            return "[]";
        }
    }

    private ProfileDto toProfileDto(UserPersonalizationProfile p) {
        return new ProfileDto(
                !Boolean.FALSE.equals(p.getEnabled()),
                p.getAestheticDna() == null ? "" : p.getAestheticDna(),
                p.getDirectorialVoice() == null ? "" : p.getDirectorialVoice(),
                p.getAvoidanceRules() == null ? "" : p.getAvoidanceRules(),
                p.getPreferredAspectRatio(),
                p.getPreferredImageModel(),
                p.getPreferredVideoModel(),
                p.getPreferredDurationSec(),
                parseActiveSkillIds(p.getActiveSkillIdsJson()),
                p.getUpdatedAt()
        );
    }

    private MemoryItemDto toMemoryDto(UserMemoryItem m) {
        return new MemoryItemDto(
                m.getId(),
                m.getCategory() == null ? "VISUAL" : m.getCategory(),
                m.getContent() == null ? "" : m.getContent(),
                !Boolean.FALSE.equals(m.getEnabled()),
                Boolean.TRUE.equals(m.getPinned()),
                m.getSource() == null ? "MANUAL" : m.getSource(),
                m.getSourceProjectId(),
                m.getCreatedAt(),
                m.getUpdatedAt()
        );
    }
}
