package com.aigc.platform.personalization;

import com.aigc.platform.personalization.PersonalizationDtos.*;
import com.aigc.platform.skills.SkillLibraryItem;
import com.aigc.platform.skills.SkillLibraryRepository;
import com.aigc.platform.workshop.Asset;
import com.aigc.platform.workshop.AssetRepository;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;

/**
 * 创作者个性化上下文热点服务（只读、零 SQLite 写入、有界内存缓存）
 *
 * <p>核心不变量：
 * <ul>
 *   <li>绝不污染 Flow 静态 System Prompt 与工具 Schema（所有动态内容仅拼入 User 消息）；</li>
 *   <li>快脑联合硬上限 {@code <= 300} 字（{@code [创作者偏好]} <= 180 字 + {@code [个人技能]} <= 60 字 + {@code [个人资产]} <= 60 字），
 *       关闭 / 静音 / 冷启动空画像严格输出 0 字节；</li>
 *   <li>服务端 {@code turnSnapshotCache (userId:turnId, 30s TTL)} 保证单轮 ReAct Hop-0..N 字节级稳定，不破坏 KV Prefix Cache；</li>
 *   <li>对所有用户可控字段执行提示词注入清洗，中和 {@code <think>} / {@code <|im_*|>} / 控制字符与伪造节头标记。</li>
 * </ul>
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class PersonalizationContextService {

    static final long BUNDLE_TTL_MS = 60_000L;
    static final long TURN_SNAPSHOT_TTL_MS = 30_000L;
    static final int MAX_CACHE_ENTRIES = 512;

    static final int FAST_COMBINED_CAP = 300;
    static final int FAST_PREF_CAP = 180;
    static final int FAST_SKILL_CAP = 60;
    static final int FAST_ASSET_CAP = 60;
    static final int FAST_MAX_SKILLS = 5;
    static final int FAST_MAX_ASSETS = 8;

    static final int SLOW_PREF_CAP = 280;
    static final int SLOW_SKILL_CAP = 100;
    static final int SLOW_ASSET_CAP = 120;
    static final int SLOW_MAX_SKILLS = 8;
    static final int SLOW_MAX_ASSETS = 12;

    static final int GEN_FULL_SUFFIX_CAP = 95;
    static final double TWO_GRAM_DEDUP_THRESHOLD = 0.60;

    static final String PREF_HEADER = "[创作者偏好(缺省基调，低于本轮指令与项目设定)]";
    static final String SKILL_HEADER = "[个人技能]";
    static final String ASSET_HEADER = "[个人资产]";

    private static final Pattern SPECIAL_TOKEN_PATTERN = Pattern.compile(
            "(?i)</?(?:think|tool_call|tool_response|system)>|<\\|[^|\\s]{1,32}\\|>|```"
    );

    private static final Pattern SPOOFED_HEADER_PATTERN = Pattern.compile(
            "\\[\\s*(?:当\\s*前\\s*模\\s*式|用\\s*户\\s*指\\s*令|画\\s*布\\s*拓\\s*扑|正\\s*式\\s*素\\s*材|创\\s*作\\s*备\\s*忘\\s*录|最\\s*新\\s*画\\s*布\\s*拓\\s*扑|焦\\s*点\\s*状\\s*态|活\\s*跃\\s*草\\s*稿|近\\s*期\\s*对\\s*话|继\\s*续\\s*执\\s*行|灵\\s*感\\s*图\\s*板|系\\s*统\\s*事\\s*件\\s*回\\s*执|创\\s*作\\s*者\\s*偏\\s*好[^\\]]*|个\\s*人\\s*技\\s*能[^\\]]*|个\\s*人\\s*资\\s*产[^\\]]*|激\\s*活\\s*导\\s*演\\s*技\\s*法[^\\]]*)\\s*\\]|【\\s*系\\s*统\\s*校\\s*验\\s*纠\\s*偏\\s*】"
    );

    private static final Pattern CONTROL_AND_WHITESPACE_PATTERN = Pattern.compile(
            "[\\u0000-\\u001F\\u007F\\u2028\\u2029\\r\\n\\t]+"
    );

    private static final Pattern MULTI_SPACE_PATTERN = Pattern.compile("\\s{2,}");

    private static final Pattern GRAM_STRIP_PATTERN = Pattern.compile(
            "[\\s,，.。;；:：、!！?？\"'“”‘’()（）\\[\\]{}<>《》\\-_/\\\\|]+"
    );

    private static final Set<Asset.Category> NON_IP_ASSET_CATEGORIES = Set.of(
            Asset.Category.WORK,
            Asset.Category.THREE_D_MODEL,
            Asset.Category.SUBTITLE
    );

    private final UserPersonalizationProfileRepository profileRepository;
    private final UserMemoryItemRepository memoryRepository;
    private final SkillLibraryRepository skillLibraryRepository;
    private final AssetRepository assetRepository;
    private final ObjectMapper objectMapper;

    private record CachedBundle(
            FlowPersonalizationBundle bundle,
            Map<String, String> activeSkillTypes,
            long expiresAtMs
    ) {
    }

    private record CachedSnapshot(String text, long expiresAtMs) {
    }

    private final ConcurrentHashMap<Long, CachedBundle> bundleCache = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, CachedSnapshot> turnSnapshotCache = new ConcurrentHashMap<>();

    /**
     * 获取用户运行态个性化快照（60s 内存缓存，冷启动零写库并返回静态 EMPTY 单例）
     */
    public FlowPersonalizationBundle getBundle(Long userId) {
        if (userId == null) {
            return FlowPersonalizationBundle.EMPTY;
        }
        return loadCachedEntry(userId).bundle();
    }

    /**
     * 渲染快脑动态上下文块（联合硬上限 <= 300 字；相同 userId+turnId 30s 内返回字节一致快照）
     */
    public String renderForFastBrain(Long userId, String turnId, boolean muted) {
        if (userId == null || muted) {
            return "";
        }
        String snapKey = normalizeTurnKey(userId, turnId);
        long now = System.currentTimeMillis();
        if (snapKey != null) {
            CachedSnapshot cached = turnSnapshotCache.get(snapKey);
            if (cached != null && now < cached.expiresAtMs()) {
                return cached.text();
            }
        }

        FlowPersonalizationBundle bundle = getBundle(userId);
        String rendered = renderFastInternal(bundle);

        if (snapKey != null) {
            putTurnSnapshot(snapKey, new CachedSnapshot(rendered, now + TURN_SNAPSHOT_TTL_MS), now);
        }
        return rendered;
    }

    /**
     * 渲染慢脑（导演 Sub-Agent / DeepThink）动态上下文块（仅注入 User 消息）
     */
    public String renderForSlowBrain(Long userId, boolean muted) {
        if (userId == null || muted) {
            return "";
        }
        FlowPersonalizationBundle bundle = getBundle(userId);
        if (!bundle.enabled()) {
            return "";
        }
        String pref = buildPreferenceBlock(bundle, SLOW_PREF_CAP, true);
        String skills = buildSkillIndexBlock(bundle.personalSkills(), SLOW_MAX_SKILLS, SLOW_SKILL_CAP);
        String assets = buildAssetIndexBlock(bundle.personalAssets(), SLOW_MAX_ASSETS, SLOW_ASSET_CAP);
        return joinBlocks(pref, skills, assets);
    }

    /**
     * 将视觉品味底色安全注入生图 / 生视频提示词末尾（严禁破坏前置 @引用 / [区域N]）。
     *
     * <p>规则：
     * <ul>
     *   <li>仅在 {@code image.generate} / {@code video.generate} 生效；{@code AUDIO} 与 {@code *.process} 原样返回；</li>
     *   <li>仅注入正向视觉审美基调（<= 95 字；严禁将 {@code avoidanceRules} / {@code AVOID} 否定禁忌以“避免：...”拼入正向扩散提示词，避免触发白熊效应；禁忌仅留在 Flow Agent 上下文中指导正向改写）；</li>
     *   <li>已挂载 {@code STYLE} 技能时压制默认视觉基调，原样返回；</li>
     *   <li>与原提示词 2-gram 重合度 >= 60% 的片段自动去重跳过。</li>
     * </ul>
     */
    public String applyToGenerationPrompt(
            Long userId,
            String mediaType,
            String toolId,
            String prompt,
            boolean hasStyleSkill,
            boolean muted
    ) {
        if (prompt == null || prompt.isBlank() || userId == null || muted || hasStyleSkill) {
            return prompt;
        }
        String mt = mediaType == null ? "" : mediaType.trim().toUpperCase(Locale.ROOT);
        if (!"IMAGE".equals(mt) && !"VIDEO".equals(mt)) {
            return prompt;
        }
        if (toolId != null && !toolId.isBlank()) {
            String tid = toolId.trim().toLowerCase(Locale.ROOT);
            if (!"image.generate".equals(tid) && !"video.generate".equals(tid)) {
                return prompt;
            }
        }

        FlowPersonalizationBundle bundle = getBundle(userId);
        if (!bundle.enabled()) {
            return prompt;
        }

        List<String> visualParts = new ArrayList<>();
        addIfNotOverlapping(visualParts, sanitize(bundle.aestheticDna()), prompt);
        for (MemoryItemDto mem : bundle.activeMemories()) {
            if ("VISUAL".equals(mem.category())) {
                addIfNotOverlapping(visualParts, sanitize(mem.content()), prompt);
            }
        }

        if (visualParts.isEmpty()) {
            return prompt;
        }
        String suffix = clip("风格基调：" + String.join("，", visualParts), GEN_FULL_SUFFIX_CAP);
        if (suffix.isEmpty()) {
            return prompt;
        }
        String trimmedPrompt = prompt.trim();
        String sep = endsWithPunctuation(trimmedPrompt) ? " " : "；";
        return trimmedPrompt + sep + suffix;
    }

    /**
     * 解析默认生成参数（画幅 / 默认生图与生视频模型 / 视频时长）
     */
    public GenerationDefaults resolveGenerationDefaults(Long userId, boolean muted) {
        if (userId == null || muted) {
            return GenerationDefaults.EMPTY;
        }
        FlowPersonalizationBundle bundle = getBundle(userId);
        if (!bundle.enabled()) {
            return GenerationDefaults.EMPTY;
        }
        return bundle.defaults();
    }

    /**
     * 解析当前默认生效技能 externalId 列表：
     * - AUDIO 模态不套用默认技能；
     * - IMAGE / VIDEO 生成仅透传 STYLE 类型（绝不将 WORKFLOW 长文档塞进生图/生视频）；
     * - 其他场景（Flow / null）返回全部生效技能。
     */
    public List<String> resolveActiveSkillIds(Long userId, String mediaType, boolean muted) {
        if (userId == null || muted) {
            return List.of();
        }
        String mt = mediaType == null ? "" : mediaType.trim().toUpperCase(Locale.ROOT);
        if ("AUDIO".equals(mt)) {
            return List.of();
        }
        CachedBundle entry = loadCachedEntry(userId);
        FlowPersonalizationBundle bundle = entry.bundle();
        if (!bundle.enabled() || bundle.activeSkillIds().isEmpty()) {
            return List.of();
        }
        if ("IMAGE".equals(mt) || "VIDEO".equals(mt)) {
            Map<String, String> types = entry.activeSkillTypes();
            List<String> filtered = new ArrayList<>();
            for (String extId : bundle.activeSkillIds()) {
                if ("STYLE".equalsIgnoreCase(types.get(extId))) {
                    filtered.add(extId);
                }
            }
            return List.copyOf(filtered);
        }
        return bundle.activeSkillIds();
    }

    /**
     * 写操作后同步失效用户上下文缓存（profile / memory / skill / asset 变更时调用）
     */
    public void evict(Long userId) {
        if (userId == null) {
            return;
        }
        bundleCache.remove(userId);
    }

    /**
     * 提示词注入清洗：剥离思考标签/特殊 token/控制字符与伪造系统节头，中和方括号。
     */
    public static String sanitize(String raw) {
        if (raw == null || raw.isBlank()) {
            return "";
        }
        String s = SPECIAL_TOKEN_PATTERN.matcher(raw).replaceAll(" ");
        s = CONTROL_AND_WHITESPACE_PATTERN.matcher(s).replaceAll(" ");
        s = SPOOFED_HEADER_PATTERN.matcher(s).replaceAll(" ");
        s = s.replace('[', '(')
                .replace(']', ')')
                .replace('【', '（')
                .replace('】', '）');
        s = MULTI_SPACE_PATTERN.matcher(s).replaceAll(" ").trim();
        return s;
    }

    /**
     * 计算候选片段对目标提示词的 2-gram 覆盖率（0.0 ~ 1.0），用于提示词去重。
     */
    static double twoGramOverlap(String candidate, String prompt) {
        String c = normalizeForGram(candidate);
        if (c.isEmpty()) {
            return 1.0;
        }
        String p = normalizeForGram(prompt);
        if (p.isEmpty()) {
            return 0.0;
        }
        if (c.length() == 1) {
            return p.contains(c) ? 1.0 : 0.0;
        }
        Set<String> cGrams = new HashSet<>();
        for (int i = 0; i < c.length() - 1; i++) {
            cGrams.add(c.substring(i, i + 2));
        }
        if (cGrams.isEmpty()) {
            return 0.0;
        }
        Set<String> pGrams = new HashSet<>();
        for (int i = 0; i < p.length() - 1; i++) {
            pGrams.add(p.substring(i, i + 2));
        }
        int hits = 0;
        for (String g : cGrams) {
            if (pGrams.contains(g)) {
                hits++;
            }
        }
        return (double) hits / cGrams.size();
    }

    // ==================== 内部实现 ====================

    private CachedBundle loadCachedEntry(Long userId) {
        long now = System.currentTimeMillis();
        CachedBundle cached = bundleCache.get(userId);
        if (cached != null && now < cached.expiresAtMs()) {
            return cached;
        }

        CachedBundle fresh = buildFreshEntry(userId, now);
        putBundle(userId, fresh, now);
        return fresh;
    }

    private CachedBundle buildFreshEntry(Long userId, long now) {
        Optional<UserPersonalizationProfile> profileOpt = profileRepository.findByUserId(userId);
        if (profileOpt.isPresent() && Boolean.FALSE.equals(profileOpt.get().getEnabled())) {
            return new CachedBundle(FlowPersonalizationBundle.EMPTY, Map.of(), now + BUNDLE_TTL_MS);
        }

        UserPersonalizationProfile profile = profileOpt.orElse(null);
        String aestheticDna = profile != null ? nullToEmpty(profile.getAestheticDna()) : "";
        String directorialVoice = profile != null ? nullToEmpty(profile.getDirectorialVoice()) : "";
        String avoidanceRules = profile != null ? nullToEmpty(profile.getAvoidanceRules()) : "";
        GenerationDefaults defaults = profile != null
                ? new GenerationDefaults(
                        blankToNull(profile.getPreferredAspectRatio()),
                        blankToNull(profile.getPreferredImageModel()),
                        blankToNull(profile.getPreferredVideoModel()),
                        profile.getPreferredDurationSec())
                : GenerationDefaults.EMPTY;
        List<String> activeSkillIds = profile != null
                ? parseStringList(profile.getActiveSkillIdsJson())
                : List.of();

        List<UserMemoryItem> memEntities = safeList(
                memoryRepository.findByUserIdAndEnabledTrueOrderByPinnedDescIdDesc(userId));
        List<MemoryItemDto> activeMemories = memEntities.stream()
                .map(m -> new MemoryItemDto(
                        m.getId(),
                        m.getCategory() == null ? "VISUAL" : m.getCategory(),
                        nullToEmpty(m.getContent()),
                        !Boolean.FALSE.equals(m.getEnabled()),
                        Boolean.TRUE.equals(m.getPinned()),
                        m.getSource() == null ? "MANUAL" : m.getSource(),
                        m.getSourceProjectId(),
                        m.getCreatedAt(),
                        m.getUpdatedAt()))
                .toList();

        List<SkillLibraryItem> ownedSkills = safeList(
                skillLibraryRepository.findByOwnerIdOrderByUpdatedAtDesc(userId));
        Map<String, SkillLibraryItem> skillByExtId = new LinkedHashMap<>();
        for (SkillLibraryItem s : ownedSkills) {
            if (s != null && s.getExternalId() != null) {
                skillByExtId.put(s.getExternalId(), s);
            }
        }
        if (!activeSkillIds.isEmpty()) {
            List<String> missing = activeSkillIds.stream()
                    .filter(id -> !skillByExtId.containsKey(id))
                    .toList();
            if (!missing.isEmpty()) {
                for (SkillLibraryItem s : safeList(skillLibraryRepository.findByExternalIdIn(missing))) {
                    if (s != null && s.getExternalId() != null
                            && (s.getOwnerId() == null || userId.equals(s.getOwnerId()))) {
                        skillByExtId.put(s.getExternalId(), s);
                    }
                }
            }
        }

        Map<String, String> activeSkillTypes = new HashMap<>();
        List<String> validActiveSkillIds = new ArrayList<>();
        List<SkillIndexEntry> skillIndex = new ArrayList<>();
        Set<String> addedSkillExtIds = new HashSet<>();

        // 1) 默认生效技能优先（仅保留对当前用户真实可见且未删除的技能）
        for (String extId : activeSkillIds) {
            SkillLibraryItem s = skillByExtId.get(extId);
            if (s != null) {
                String st = normalizeSkillType(s.getSkillType());
                activeSkillTypes.put(extId, st);
                validActiveSkillIds.add(extId);
                skillIndex.add(new SkillIndexEntry(s.getId(), s.getExternalId(), nullToEmpty(s.getName()), st, true));
                addedSkillExtIds.add(extId);
            }
        }
        Set<String> validActiveSet = new LinkedHashSet<>(validActiveSkillIds);
        // 2) 其余个人自建/派生技能按更新时间倒序补齐
        for (SkillLibraryItem s : ownedSkills) {
            if (s == null || s.getExternalId() == null || !addedSkillExtIds.add(s.getExternalId())) {
                continue;
            }
            skillIndex.add(new SkillIndexEntry(
                    s.getId(),
                    s.getExternalId(),
                    nullToEmpty(s.getName()),
                    normalizeSkillType(s.getSkillType()),
                    validActiveSet.contains(s.getExternalId())
            ));
        }

        List<Asset> ownedAssets = safeList(
                assetRepository.findByScopeAndOwnerIdOrderByCreatedAtDesc(Asset.Scope.LIBRARY, userId));
        List<AssetIndexEntry> assetIndex = ownedAssets.stream()
                .filter(Objects::nonNull)
                .filter(a -> a.getCategory() == null || !NON_IP_ASSET_CATEGORIES.contains(a.getCategory()))
                .sorted(Comparator
                        .comparing((Asset a) -> !Boolean.TRUE.equals(a.getPinned()))
                        .thenComparing(Asset::getCreatedAt, Comparator.nullsLast(Comparator.reverseOrder()))
                        .thenComparing(Asset::getId, Comparator.nullsLast(Comparator.reverseOrder())))
                .map(a -> new AssetIndexEntry(
                        a.getId(),
                        nullToEmpty(a.getName()),
                        resolveIpKind(a),
                        Boolean.TRUE.equals(a.getPinned())))
                .toList();

        boolean completelyEmpty = aestheticDna.isBlank()
                && directorialVoice.isBlank()
                && avoidanceRules.isBlank()
                && defaults.isEmpty()
                && validActiveSkillIds.isEmpty()
                && activeMemories.isEmpty()
                && skillIndex.isEmpty()
                && assetIndex.isEmpty();

        if (completelyEmpty) {
            return new CachedBundle(FlowPersonalizationBundle.EMPTY, Map.of(), now + BUNDLE_TTL_MS);
        }

        FlowPersonalizationBundle bundle = new FlowPersonalizationBundle(
                true,
                aestheticDna,
                directorialVoice,
                avoidanceRules,
                defaults,
                List.copyOf(validActiveSkillIds),
                List.copyOf(activeMemories),
                List.copyOf(skillIndex),
                List.copyOf(assetIndex)
        );
        return new CachedBundle(bundle, Map.copyOf(activeSkillTypes), now + BUNDLE_TTL_MS);
    }

    private String renderFastInternal(FlowPersonalizationBundle bundle) {
        if (!bundle.enabled()) {
            return "";
        }
        String pref = buildPreferenceBlock(bundle, FAST_PREF_CAP, false);
        int used = pref.length();

        String skills = "";
        int skillRemain = FAST_COMBINED_CAP - used - (used > 0 ? 1 : 0);
        if (skillRemain >= SKILL_HEADER.length() + 4) {
            skills = buildSkillIndexBlock(bundle.personalSkills(), FAST_MAX_SKILLS, Math.min(FAST_SKILL_CAP, skillRemain));
            if (!skills.isEmpty()) {
                used += (used > 0 ? 1 : 0) + skills.length();
            }
        }

        String assets = "";
        int assetRemain = FAST_COMBINED_CAP - used - (used > 0 ? 1 : 0);
        if (assetRemain >= ASSET_HEADER.length() + 4) {
            assets = buildAssetIndexBlock(bundle.personalAssets(), FAST_MAX_ASSETS, Math.min(FAST_ASSET_CAP, assetRemain));
        }

        String combined = joinBlocks(pref, skills, assets);
        return clip(combined, FAST_COMBINED_CAP);
    }

    private String buildPreferenceBlock(FlowPersonalizationBundle bundle, int maxChars, boolean includeDirectorial) {
        int defaultSlotCap = includeDirectorial ? 65 : 55;
        int dnaSlotCap = includeDirectorial ? 75 : 42;
        int dirSlotCap = 65;
        int avoidSlotCap = includeDirectorial ? 50 : 34;

        List<String> parts = new ArrayList<>();

        String defaultSpec = formatDefaults(bundle.defaults());
        if (!defaultSpec.isEmpty()) {
            parts.add(clip("默认:" + defaultSpec, defaultSlotCap));
        }
        String dna = sanitize(bundle.aestheticDna());
        if (!dna.isEmpty()) {
            parts.add(clip("审美:" + dna, dnaSlotCap));
        }
        if (includeDirectorial) {
            String dir = sanitize(bundle.directorialVoice());
            if (!dir.isEmpty()) {
                parts.add(clip("导演:" + dir, dirSlotCap));
            }
        }

        List<String> avoids = new ArrayList<>();
        String avoidRule = sanitize(bundle.avoidanceRules());
        if (!avoidRule.isEmpty()) {
            avoids.add(avoidRule);
        }
        List<String> memNotes = new ArrayList<>();
        for (MemoryItemDto m : bundle.activeMemories()) {
            String c = sanitize(m.content());
            if (c.isEmpty()) {
                continue;
            }
            if ("AVOID".equals(m.category())) {
                avoids.add(c);
            } else {
                memNotes.add(c);
            }
        }
        if (!avoids.isEmpty()) {
            parts.add(clip("禁忌:" + String.join("、", avoids), avoidSlotCap));
        }
        if (!memNotes.isEmpty()) {
            parts.add("记忆:" + String.join("；", memNotes));
        }

        if (parts.isEmpty()) {
            return "";
        }

        String prefix = PREF_HEADER + "\n";
        int bodyBudget = maxChars - prefix.length();
        if (bodyBudget <= 4) {
            return "";
        }

        StringBuilder body = new StringBuilder();
        for (String part : parts) {
            String sep = body.isEmpty() ? "" : " | ";
            if (body.length() + sep.length() + part.length() <= bodyBudget) {
                body.append(sep).append(part);
            } else {
                int remain = bodyBudget - body.length() - sep.length();
                if (remain >= 6) {
                    body.append(sep).append(clip(part, remain));
                }
                break;
            }
        }
        if (body.isEmpty()) {
            return "";
        }
        return clip(prefix + body, maxChars);
    }

    private String buildSkillIndexBlock(List<SkillIndexEntry> skills, int maxItems, int maxChars) {
        if (skills == null || skills.isEmpty() || maxChars <= SKILL_HEADER.length() + 2) {
            return "";
        }
        String prefix = SKILL_HEADER + " ";
        int bodyBudget = maxChars - prefix.length();
        StringBuilder body = new StringBuilder();
        int count = 0;
        for (SkillIndexEntry s : skills) {
            if (count >= maxItems) {
                break;
            }
            String name = sanitize(s.name());
            if (name.isEmpty()) {
                continue;
            }
            String token = s.defaultActive() ? name + "*" : name;
            String sep = body.isEmpty() ? "" : "、";
            if (body.length() + sep.length() + token.length() > bodyBudget) {
                if (body.isEmpty()) {
                    body.append(clip(token, bodyBudget));
                }
                break;
            }
            body.append(sep).append(token);
            count++;
        }
        return body.isEmpty() ? "" : clip(prefix + body, maxChars);
    }

    private String buildAssetIndexBlock(List<AssetIndexEntry> assets, int maxItems, int maxChars) {
        if (assets == null || assets.isEmpty() || maxChars <= ASSET_HEADER.length() + 2) {
            return "";
        }
        String prefix = ASSET_HEADER + " ";
        int bodyBudget = maxChars - prefix.length();
        StringBuilder body = new StringBuilder();
        int count = 0;
        for (AssetIndexEntry a : assets) {
            if (count >= maxItems) {
                break;
            }
            String name = sanitize(a.name());
            if (name.isEmpty()) {
                continue;
            }
            String role = ipKindShortLabel(a.ipKind());
            String token = role.isEmpty() ? name : (name + "(" + role + ")");
            String sep = body.isEmpty() ? "" : "、";
            if (body.length() + sep.length() + token.length() > bodyBudget) {
                if (body.isEmpty()) {
                    body.append(clip(token, bodyBudget));
                }
                break;
            }
            body.append(sep).append(token);
            count++;
        }
        return body.isEmpty() ? "" : clip(prefix + body, maxChars);
    }

    private void addIfNotOverlapping(List<String> target, String candidate, String prompt) {
        if (candidate == null || candidate.isEmpty()) {
            return;
        }
        if (twoGramOverlap(candidate, prompt) < TWO_GRAM_DEDUP_THRESHOLD) {
            target.add(candidate);
        }
    }

    private String formatDefaults(GenerationDefaults d) {
        if (d == null || d.isEmpty()) {
            return "";
        }
        List<String> items = new ArrayList<>();
        if (d.aspectRatio() != null && !d.aspectRatio().isBlank()) {
            items.add(sanitize(d.aspectRatio()));
        }
        if (d.durationSec() != null) {
            items.add(d.durationSec() + "s");
        }
        if (d.imageModel() != null && !d.imageModel().isBlank()) {
            items.add("图:" + sanitize(d.imageModel()));
        }
        if (d.videoModel() != null && !d.videoModel().isBlank()) {
            items.add("视:" + sanitize(d.videoModel()));
        }
        return String.join("/", items);
    }

    private void putBundle(Long userId, CachedBundle entry, long now) {
        if (bundleCache.size() >= MAX_CACHE_ENTRIES && !bundleCache.containsKey(userId)) {
            bundleCache.entrySet().removeIf(e -> now >= e.getValue().expiresAtMs());
            if (bundleCache.size() >= MAX_CACHE_ENTRIES) {
                Iterator<Long> it = bundleCache.keySet().iterator();
                if (it.hasNext()) {
                    it.next();
                    it.remove();
                }
            }
        }
        bundleCache.put(userId, entry);
    }

    private void putTurnSnapshot(String key, CachedSnapshot entry, long now) {
        if (turnSnapshotCache.size() >= MAX_CACHE_ENTRIES && !turnSnapshotCache.containsKey(key)) {
            turnSnapshotCache.entrySet().removeIf(e -> now >= e.getValue().expiresAtMs());
            if (turnSnapshotCache.size() >= MAX_CACHE_ENTRIES) {
                Iterator<String> it = turnSnapshotCache.keySet().iterator();
                if (it.hasNext()) {
                    it.next();
                    it.remove();
                }
            }
        }
        turnSnapshotCache.put(key, entry);
    }

    private List<String> parseStringList(String json) {
        if (json == null || json.isBlank() || "[]".equals(json.trim())) {
            return List.of();
        }
        try {
            List<String> raw = objectMapper.readValue(json, new TypeReference<>() {});
            if (raw == null || raw.isEmpty()) {
                return List.of();
            }
            return raw.stream()
                    .filter(Objects::nonNull)
                    .map(String::trim)
                    .filter(s -> !s.isEmpty())
                    .distinct()
                    .limit(3)
                    .toList();
        } catch (Exception e) {
            log.debug("Failed to parse active_skill_ids_json: {}", e.getMessage());
            return List.of();
        }
    }

    private static String normalizeTurnKey(Long userId, String turnId) {
        if (turnId == null || turnId.isBlank()) {
            return null;
        }
        return userId + ":" + turnId.trim();
    }

    private static String normalizeSkillType(String skillType) {
        if (skillType == null || skillType.isBlank()) {
            return "WORKFLOW";
        }
        String upper = skillType.trim().toUpperCase(Locale.ROOT);
        return "STYLE".equals(upper) ? "STYLE" : "WORKFLOW";
    }

    private static String resolveIpKind(Asset asset) {
        if (asset.getIpKind() != null && !asset.getIpKind().isBlank()) {
            return asset.getIpKind().trim().toUpperCase(Locale.ROOT);
        }
        if (asset.getCategory() == null) {
            return "STYLE";
        }
        return switch (asset.getCategory()) {
            case ROLE -> "CHARACTER";
            case SCENE -> "SCENE";
            case PROP -> "PROP";
            case AUDIO -> "VOICE";
            default -> "STYLE";
        };
    }

    private static String ipKindShortLabel(String ipKind) {
        if (ipKind == null) {
            return "";
        }
        return switch (ipKind.toUpperCase(Locale.ROOT)) {
            case "CHARACTER" -> "角色";
            case "STYLE" -> "风格";
            case "SCENE" -> "场景";
            case "PROP" -> "道具";
            case "VOICE" -> "声音";
            default -> "";
        };
    }

    private static String joinBlocks(String... blocks) {
        StringBuilder sb = new StringBuilder();
        for (String b : blocks) {
            if (b == null || b.isBlank()) {
                continue;
            }
            if (!sb.isEmpty()) {
                sb.append('\n');
            }
            sb.append(b);
        }
        return sb.toString();
    }

    private static String clip(String s, int maxChars) {
        if (s == null || s.isEmpty() || maxChars <= 0) {
            return "";
        }
        if (s.length() <= maxChars) {
            return s;
        }
        if (maxChars == 1) {
            return s.substring(0, 1);
        }
        return s.substring(0, maxChars - 1) + "…";
    }

    private static String normalizeForGram(String s) {
        if (s == null || s.isEmpty()) {
            return "";
        }
        return GRAM_STRIP_PATTERN.matcher(s.toLowerCase(Locale.ROOT)).replaceAll("");
    }

    private static boolean endsWithPunctuation(String s) {
        if (s == null || s.isEmpty()) {
            return false;
        }
        char last = s.charAt(s.length() - 1);
        return last == '。' || last == '；' || last == '，' || last == '！' || last == '？'
                || last == '.' || last == ';' || last == ',' || last == '!' || last == '?';
    }

    private static String nullToEmpty(String s) {
        return s == null ? "" : s;
    }

    private static String blankToNull(String s) {
        return (s == null || s.isBlank()) ? null : s.trim();
    }

    private static <T> List<T> safeList(List<T> list) {
        return list == null ? List.of() : list;
    }
}
