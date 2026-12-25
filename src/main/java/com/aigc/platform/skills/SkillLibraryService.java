package com.aigc.platform.skills;

import com.aigc.platform.personalization.PersonalizationContextService;
import com.aigc.platform.personalization.PersonalizationService;
import com.aigc.platform.shared.common.BusinessException;
import com.aigc.platform.shared.common.FileController;
import com.aigc.platform.shared.context.UserContext;
import com.aigc.platform.shared.storage.AssetStorage;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.Data;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.multipart.MultipartFile;

import java.io.InputStream;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.*;

/**
 * 统一技能库服务（平台精选只读 + 个人技能 CRUD / Fork / 默认启用 / 参考图绑定）。
 *
 * <p>默认启用状态以 {@code user_personalization_profile.active_skill_ids_json} 为唯一真相源，
 * 支持同时默认启用个人技能与平台内置技能，零跨租户写污染。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class SkillLibraryService {

    private static final int MAX_REF_ASSETS = 3;
    private static final long MAX_UPLOAD_BYTES = 10L * 1024 * 1024;
    private static final int MAX_NAME_CHARS = 200;
    private static final int MAX_DESC_CHARS = 1000;
    private static final int MAX_HINT_CHARS = 1000;
    private static final int MAX_FRAGMENT_CHARS = 800;
    private static final int MAX_CONTENT_MD_CHARS = 40_000;
    private static final Set<String> ALLOWED_SKILL_TYPES = Set.of("STYLE", "WORKFLOW");
    private static final Set<String> ALLOWED_PARAM_KEYS = Set.of(
            "aspectRatio", "model", "resolution", "durationSec", "appliesTo"
    );
    private static final Set<String> ALLOWED_IMAGE_MIMES = Set.of(
            "image/png", "image/jpeg", "image/jpg", "image/webp"
    );
    private static final DateTimeFormatter ISO_FMT = DateTimeFormatter.ISO_LOCAL_DATE_TIME;

    private final SkillLibraryRepository skillRepository;
    private final SkillReferenceRepository referenceRepository;
    private final PersonalizationService personalizationService;
    private final PersonalizationContextService personalizationContextService;
    private final AssetStorage assetStorage;
    private final FileController fileController;
    private final ObjectMapper objectMapper;

    /* ============================ Read APIs ============================ */

    @Transactional(readOnly = true)
    public Map<String, Object> list(String scope, String type, String categoryId, String q, int page, int size) {
        return list(scope, type, categoryId, q, false, page, size);
    }

    @Transactional(readOnly = true)
    public Map<String, Object> list(String scope, String type, String categoryId, String q,
                                    boolean defaultOnly, int page, int size) {
        Long uid = requireUserId();
        String safeScope = normalizeScope(scope);
        String safeType = normalizeOptionalType(type);
        String safeCategory = categoryId == null ? "" : categoryId.trim();
        String safeQ = q == null ? "" : q.trim();
        int safePage = Math.max(page, 0);
        int safeSize = Math.min(Math.max(size, 1), 60);

        List<String> activeList = safeActiveSkillIds(uid);
        Set<String> activeIds = new HashSet<>(activeList);

        if (defaultOnly) {
            if (activeList.isEmpty()) {
                return Map.of("items", List.of(), "total", 0L, "page", safePage, "size", safeSize);
            }
            Set<String> allowedTypes = safeType.isEmpty() ? Set.of() : Set.of(safeType);
            Map<String, SkillLibraryItem> byExt = new HashMap<>();
            for (SkillLibraryItem s : skillRepository.findVisibleByExternalIdIn(uid, activeList)) {
                byExt.put(s.getExternalId(), s);
            }
            List<SkillLibraryItem> matched = new ArrayList<>();
            for (String extId : activeList) {
                SkillLibraryItem s = byExt.get(extId);
                if (s == null) continue;
                if ("mine".equals(safeScope) && !uid.equals(s.getOwnerId())) continue;
                if ("catalog".equals(safeScope) && s.getOwnerId() != null) continue;
                if (!matchesFilter(s, safeQ, allowedTypes, safeCategory)) continue;
                matched.add(s);
            }
            int from = Math.min(safePage * safeSize, matched.size());
            int to = Math.min(from + safeSize, matched.size());
            List<Map<String, Object>> pageItems = matched.subList(from, to).stream()
                    .map(s -> toSummaryMap(s, uid, activeIds))
                    .toList();
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("items", pageItems);
            out.put("total", (long) matched.size());
            out.put("page", safePage);
            out.put("size", safeSize);
            return out;
        }

        Sort sort = "mine".equals(safeScope)
                ? Sort.by(Sort.Direction.DESC, "updatedAt").and(Sort.by(Sort.Direction.DESC, "id"))
                : Sort.by(Sort.Direction.DESC, "id");

        Page<SkillLibraryItem> result = skillRepository.searchVisible(
                uid, safeScope, safeType, safeCategory, safeQ, PageRequest.of(safePage, safeSize, sort));

        List<Map<String, Object>> items = result.getContent().stream()
                .map(s -> toSummaryMap(s, uid, activeIds))
                .toList();

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("items", items);
        out.put("total", result.getTotalElements());
        out.put("page", result.getNumber());
        out.put("size", result.getSize());
        return out;
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> categories() {
        requireUserId();
        return skillRepository.countByCategory().stream()
                .map(row -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("id", row[0]);
                    m.put("name", row[1] == null ? "" : row[1]);
                    m.put("count", row[2]);
                    return m;
                })
                .sorted((a, b) -> Long.compare(((Number) b.get("count")).longValue(), ((Number) a.get("count")).longValue()))
                .toList();
    }

    @Transactional(readOnly = true)
    public Map<String, Object> detail(Long id) {
        Long uid = requireUserId();
        SkillLibraryItem s = requireVisibleSkill(id, uid);
        Set<String> activeIds = new HashSet<>(safeActiveSkillIds(uid));
        return toDetailMap(s, uid, activeIds);
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> references(Long id) {
        Long uid = requireUserId();
        SkillLibraryItem s = requireVisibleSkill(id, uid);
        return referenceRepository.findBySkillExternalIdOrderBySortOrderAsc(s.getExternalId()).stream()
                .map(r -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("id", r.getId());
                    m.put("name", r.getName());
                    m.put("tokenEstimate", r.getTokenEstimate() == null ? 0 : r.getTokenEstimate());
                    m.put("loaded", Boolean.TRUE.equals(r.getLoaded()));
                    return m;
                })
                .toList();
    }

    @Transactional(readOnly = true)
    public Map<String, Object> referenceContent(Long id, Long refId) {
        Long uid = requireUserId();
        SkillLibraryItem s = requireVisibleSkill(id, uid);
        SkillReferenceItem r = referenceRepository.findById(refId)
                .filter(item -> item.getSkillExternalId().equals(s.getExternalId()))
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "参考文档不存在"));
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", r.getId());
        m.put("name", r.getName());
        m.put("loaded", Boolean.TRUE.equals(r.getLoaded()));
        m.put("contentMd", nullToEmpty(r.getContentMd()));
        return m;
    }

    /**
     * 轻量快速搜索（供 FlowToolComposer `/` 及旧 Agent 面板使用）：
     * 严格租户隔离（仅本人 + 平台内置），按「当前默认启用 → 我的其他技能 → 平台精选」稳定排序。
     */
    @Transactional(readOnly = true)
    public Map<String, Object> quickSearch(String q, String types, String category, int page, int size) {
        Long uid = requireUserId();
        String safeQ = q == null ? "" : q.trim();
        String safeCat = category == null ? "" : category.trim();
        int safePage = Math.max(page, 0);
        int safeSize = Math.min(Math.max(size, 1), 500);
        Set<String> allowedTypes = parseTypesCsv(types);
        String singleType = allowedTypes.size() == 1 ? allowedTypes.iterator().next() : "";

        List<String> activeOrder = safeActiveSkillIds(uid);
        Set<String> activeSet = new HashSet<>(activeOrder);

        // 1. 收集当前用户个人技能 + 默认启用的平台内置技能（均轻量，通常 <= 50 条）
        List<SkillLibraryItem> mineAll = skillRepository.findByOwnerIdOrderByUpdatedAtDesc(uid);
        List<SkillLibraryItem> activeCatalog = new ArrayList<>();
        if (!activeOrder.isEmpty()) {
            Map<String, SkillLibraryItem> byExt = new HashMap<>();
            for (SkillLibraryItem item : skillRepository.findVisibleByExternalIdIn(uid, activeOrder)) {
                if (item.getOwnerId() == null) {
                    byExt.put(item.getExternalId(), item);
                }
            }
            for (String extId : activeOrder) {
                SkillLibraryItem item = byExt.get(extId);
                if (item != null && matchesFilter(item, safeQ, allowedTypes, safeCat)) {
                    activeCatalog.add(item);
                }
            }
        }

        List<SkillLibraryItem> prioritized = new ArrayList<>();
        Set<String> prioritizedIds = new LinkedHashSet<>();

        // 1a. 默认启用的个人技能
        for (SkillLibraryItem s : mineAll) {
            if (activeSet.contains(s.getExternalId()) && matchesFilter(s, safeQ, allowedTypes, safeCat)) {
                if (prioritizedIds.add(s.getExternalId())) {
                    prioritized.add(s);
                }
            }
        }
        // 1b. 默认启用的平台内置技能
        for (SkillLibraryItem s : activeCatalog) {
            if (prioritizedIds.add(s.getExternalId())) {
                prioritized.add(s);
            }
        }
        // 1c. 其他个人技能（按 updatedAt DESC）
        long matchedPersonalCount = 0;
        for (SkillLibraryItem s : mineAll) {
            if (matchesFilter(s, safeQ, allowedTypes, safeCat)) {
                matchedPersonalCount++;
                if (prioritizedIds.add(s.getExternalId())) {
                    prioritized.add(s);
                }
            }
        }

        // 2. 分页检索平台内置技能
        Page<SkillLibraryItem> catalogPage = skillRepository.searchVisible(
                uid, "catalog", singleType, safeCat, safeQ,
                PageRequest.of(safePage, safeSize, Sort.by(Sort.Direction.ASC, "name")));

        List<SkillLibraryItem> merged = new ArrayList<>(safeSize);
        if (safePage == 0) {
            for (SkillLibraryItem s : prioritized) {
                if (merged.size() >= safeSize) break;
                merged.add(s);
            }
            for (SkillLibraryItem s : catalogPage.getContent()) {
                if (merged.size() >= safeSize) break;
                if (!prioritizedIds.contains(s.getExternalId())) {
                    merged.add(s);
                }
            }
        } else {
            for (SkillLibraryItem s : catalogPage.getContent()) {
                if (!prioritizedIds.contains(s.getExternalId())) {
                    merged.add(s);
                }
            }
        }

        long total = catalogPage.getTotalElements() + matchedPersonalCount;
        boolean hasMore = safePage == 0
                ? (merged.size() < total && (catalogPage.hasNext() || prioritized.size() + catalogPage.getContent().size() > safeSize))
                : catalogPage.hasNext();

        List<Map<String, Object>> items = merged.stream()
                .map(s -> toQuickMap(s, uid, activeSet))
                .toList();

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("items", items);
        out.put("total", total);
        out.put("page", safePage);
        out.put("size", safeSize);
        out.put("hasMore", hasMore);
        return out;
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> resolveVisibleByExternalIds(Collection<String> externalIds) {
        Long uid = requireUserId();
        if (externalIds == null || externalIds.isEmpty()) return List.of();
        Set<String> activeSet = new HashSet<>(safeActiveSkillIds(uid));
        return skillRepository.findVisibleByExternalIdIn(uid, externalIds).stream()
                .map(s -> toQuickMap(s, uid, activeSet))
                .toList();
    }

    /* ============================ Write APIs ============================ */

    @Transactional
    public Map<String, Object> create(UpsertSkillRequest req) {
        Long uid = requireUserId();
        if (req == null) {
            throw new BusinessException("INVALID", "请求体不能为空");
        }
        String name = trimAndCheck(req.getName(), MAX_NAME_CHARS, "技能名称");
        if (name.isEmpty()) {
            throw new BusinessException("INVALID", "技能名称不能为空");
        }

        String skillType = resolveSkillTypeForCreate(req);
        String promptFragment = trimAndLimit(req.getPromptFragment(), MAX_FRAGMENT_CHARS);
        String contentMd = trimAndLimit(req.getContentMd(), MAX_CONTENT_MD_CHARS);
        String description = trimAndLimit(req.getDescription(), MAX_DESC_CHARS);
        if (description.isEmpty()) {
            String src = "STYLE".equals(skillType) && !promptFragment.isEmpty() ? promptFragment : contentMd;
            description = buildAutoDescription(src);
        }
        String inputHint = trimAndLimit(req.getInputHint(), MAX_HINT_CHARS);
        String coverUrl = validateSafeUrl(req.getCoverUrl(), "封面图");
        String sourceUrl = validateSafeUrl(req.getSourceUrl(), "来源链接");

        List<Map<String, Object>> normalizedRefs = normalizeAndBindRefAssets(req.getRefAssets(), uid);
        if (coverUrl.isEmpty() && !normalizedRefs.isEmpty()) {
            String firstFileRef = String.valueOf(normalizedRefs.get(0).get("fileRef"));
            coverUrl = "/api/files/" + firstFileRef;
        }
        String refAssetsJson = toJson(normalizedRefs, "[]");
        String defaultParamsJson = toJson(sanitizeDefaultParams(req.getDefaultParams()), "{}");

        String externalId = generateUserExternalId(uid);
        LocalDateTime now = LocalDateTime.now();

        SkillLibraryItem saved = skillRepository.save(SkillLibraryItem.builder()
                .externalId(externalId)
                .skillKey(externalId)
                .ownerId(uid)
                .name(name)
                .description(description)
                .categoryId("cat_custom")
                .categoryName("我的技能")
                .authorName("我的技能")
                .inputHint(inputHint)
                .coverUrl(coverUrl)
                .skillType(skillType)
                .promptFragment(promptFragment)
                .refAssetsJson(refAssetsJson)
                .defaultParamsJson(defaultParamsJson)
                .contentMd(contentMd)
                .sourceUrl(sourceUrl)
                .refCount(0)
                .tokenEstimate(estimateTokens(promptFragment, contentMd))
                .createdAt(now)
                .updatedAt(now)
                .build());

        if (Boolean.TRUE.equals(req.resolvedDefaultActive())) {
            personalizationService.setSkillDefaultActive(uid, saved.getExternalId(), true);
        }
        evictAfterCommit(uid);

        Set<String> activeIds = new HashSet<>(safeActiveSkillIds(uid));
        return toDetailMap(saved, uid, activeIds);
    }

    @Transactional
    public Map<String, Object> update(Long id, UpsertSkillRequest req) {
        Long uid = requireUserId();
        if (req == null) {
            throw new BusinessException("INVALID", "请求体不能为空");
        }
        SkillLibraryItem item = requireOwnedSkill(id, uid);

        if (req.getName() != null) {
            String name = trimAndCheck(req.getName(), MAX_NAME_CHARS, "技能名称");
            if (name.isEmpty()) {
                throw new BusinessException("INVALID", "技能名称不能为空");
            }
            item.setName(name);
        }
        if (req.getSkillType() != null && !req.getSkillType().isBlank()) {
            item.setSkillType(validateStrictSkillType(req.getSkillType()));
        }
        if (req.getDescription() != null) {
            item.setDescription(trimAndLimit(req.getDescription(), MAX_DESC_CHARS));
        }
        if (req.getInputHint() != null) {
            item.setInputHint(trimAndLimit(req.getInputHint(), MAX_HINT_CHARS));
        }
        if (req.getPromptFragment() != null) {
            item.setPromptFragment(trimAndLimit(req.getPromptFragment(), MAX_FRAGMENT_CHARS));
        }
        if (req.getContentMd() != null) {
            item.setContentMd(trimAndLimit(req.getContentMd(), MAX_CONTENT_MD_CHARS));
        }
        if (req.getCoverUrl() != null) {
            item.setCoverUrl(validateSafeUrl(req.getCoverUrl(), "封面图"));
        }
        if (req.getSourceUrl() != null) {
            item.setSourceUrl(validateSafeUrl(req.getSourceUrl(), "来源链接"));
        }
        if (req.getRefAssets() != null) {
            List<Map<String, Object>> normalizedRefs = normalizeAndBindRefAssets(req.getRefAssets(), uid);
            item.setRefAssetsJson(toJson(normalizedRefs, "[]"));
            if ((item.getCoverUrl() == null || item.getCoverUrl().isBlank()) && !normalizedRefs.isEmpty()) {
                item.setCoverUrl("/api/files/" + normalizedRefs.get(0).get("fileRef"));
            }
        }
        if (req.getDefaultParams() != null) {
            item.setDefaultParamsJson(toJson(sanitizeDefaultParams(req.getDefaultParams()), "{}"));
        }

        item.setTokenEstimate(estimateTokens(item.getPromptFragment(), item.getContentMd()));
        item.setUpdatedAt(LocalDateTime.now());
        SkillLibraryItem saved = skillRepository.save(item);

        Boolean reqDefaultActive = req.resolvedDefaultActive();
        if (reqDefaultActive != null) {
            personalizationService.setSkillDefaultActive(uid, saved.getExternalId(), reqDefaultActive);
        }
        evictAfterCommit(uid);

        Set<String> activeIds = new HashSet<>(safeActiveSkillIds(uid));
        return toDetailMap(saved, uid, activeIds);
    }

    @Transactional
    public Map<String, Object> fork(Long id) {
        return fork(id, null);
    }

    @Transactional
    public Map<String, Object> fork(Long id, String customName) {
        Long uid = requireUserId();
        SkillLibraryItem source = requireVisibleSkill(id, uid);

        String newExternalId = generateUserExternalId(uid);
        String trimmedCustom = customName == null ? "" : trimAndCheck(customName, MAX_NAME_CHARS, "技能名称");
        String newName = !trimmedCustom.isEmpty()
                ? trimmedCustom
                : (uid.equals(source.getOwnerId())
                        ? trimAndLimit(source.getName() + "（副本）", MAX_NAME_CHARS)
                        : source.getName());

        List<Map<String, Object>> clonedRefs = cloneRefAssetsForUser(source.getRefAssetsJson(), uid);
        LocalDateTime now = LocalDateTime.now();

        List<SkillReferenceItem> srcRefs = referenceRepository.findBySkillExternalIdOrderBySortOrderAsc(source.getExternalId());
        int refTokenSum = 0;
        for (SkillReferenceItem sr : srcRefs) {
            int tok = sr.getTokenEstimate() != null ? sr.getTokenEstimate() : 0;
            refTokenSum += tok;
            referenceRepository.save(SkillReferenceItem.builder()
                    .skillExternalId(newExternalId)
                    .name(sr.getName())
                    .path(sr.getPath())
                    .tokenEstimate(tok)
                    .sortOrder(sr.getSortOrder())
                    .contentMd(sr.getContentMd())
                    .loaded(Boolean.TRUE.equals(sr.getLoaded()))
                    .createdAt(now)
                    .build());
        }

        int tokenEst = refTokenSum > 0 ? refTokenSum : estimateTokens(source.getPromptFragment(), source.getContentMd());
        SkillLibraryItem saved = skillRepository.save(SkillLibraryItem.builder()
                .externalId(newExternalId)
                .skillKey(newExternalId)
                .ownerId(uid)
                .name(newName)
                .description(source.getDescription())
                .categoryId("cat_custom")
                .categoryName("我的技能")
                .authorName("我的技能")
                .inputHint(source.getInputHint())
                .coverUrl(source.getCoverUrl())
                .modelTags(source.getModelTags())
                .skillType(source.effectiveSkillType())
                .promptFragment(source.getPromptFragment())
                .refAssetsJson(toJson(clonedRefs, "[]"))
                .defaultParamsJson(source.getDefaultParamsJson() != null ? source.getDefaultParamsJson() : "{}")
                .contentMd(source.getContentMd())
                .sourceUrl(source.getSourceUrl())
                .forkedFromId(source.getId())
                .refCount(srcRefs.size())
                .tokenEstimate(tokenEst)
                .createdAt(now)
                .updatedAt(now)
                .build());

        evictAfterCommit(uid);
        Set<String> activeIds = new HashSet<>(safeActiveSkillIds(uid));
        return toDetailMap(saved, uid, activeIds);
    }

    @Transactional
    public Map<String, Object> toggleDefaultActive(Long id, boolean active) {
        Long uid = requireUserId();
        SkillLibraryItem item = requireVisibleSkill(id, uid);
        List<String> updatedActive = personalizationService.setSkillDefaultActive(uid, item.getExternalId(), active);
        evictAfterCommit(uid);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", item.getId());
        out.put("externalId", item.getExternalId());
        out.put("isDefaultActive", updatedActive.contains(item.getExternalId()));
        out.put("activeSkillIds", updatedActive);
        return out;
    }

    @Transactional
    public void delete(Long id) {
        Long uid = requireUserId();
        SkillLibraryItem item = requireOwnedSkill(id, uid);
        String extId = item.getExternalId();

        referenceRepository.deleteBySkillExternalId(extId);
        // 仅删数据库记录，不物理删除文件，避免历史项目画布节点断链
        skillRepository.delete(item);
        personalizationService.removeSkillFromProfile(uid, extId);
        evictAfterCommit(uid);
    }

    /**
     * SQLite WAL 事务提交后再二次失效缓存，防止事务未提交前的并发读把旧技能重新灌回 60s 缓存。
     */
    private void evictAfterCommit(Long uid) {
        if (uid == null) return;
        personalizationContextService.evict(uid);
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    personalizationContextService.evict(uid);
                }
            });
        }
    }

    /** 上传技能参考图（PNG/JPG/WebP <= 10MB → personal/{uid}/skills/...） */
    public Map<String, Object> uploadRefImage(MultipartFile file) {
        Long uid = requireUserId();
        if (file == null || file.isEmpty()) {
            throw new BusinessException("INVALID", "请选择要上传的参考图");
        }
        if (file.getSize() > MAX_UPLOAD_BYTES) {
            throw new BusinessException("INVALID", "参考图大小不能超过 10MB");
        }
        String mime = resolveAllowedImageMime(file.getContentType(), file.getOriginalFilename());
        if (mime == null) {
            throw new BusinessException("INVALID", "仅支持 PNG / JPG / WebP 格式图片");
        }
        try (InputStream is = file.getInputStream()) {
            String fileRef = assetStorage.put(is, mime, "personal", uid + "/skills");
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("fileRef", fileRef);
            out.put("previewUrl", "/api/files/" + fileRef);
            return out;
        } catch (BusinessException be) {
            throw be;
        } catch (Exception e) {
            log.warn("Skill ref image upload failed for user {}: {}", uid, e.getMessage());
            throw new BusinessException("INTERNAL", "参考图上传失败");
        }
    }

    /* ============================ Mapping Helpers ============================ */

    private Map<String, Object> toSummaryMap(SkillLibraryItem s, Long uid, Set<String> activeIds) {
        boolean owned = s.getOwnerId() != null && s.getOwnerId().equals(uid);
        boolean builtin = s.getOwnerId() == null;
        boolean defaultActive = activeIds.contains(s.getExternalId());

        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", s.getId());
        m.put("externalId", nullToEmpty(s.getExternalId()));
        m.put("name", nullToEmpty(s.getName()));
        m.put("description", nullToEmpty(s.getDescription()));
        m.put("categoryId", nullToEmpty(s.getCategoryId()));
        m.put("categoryName", nullToEmpty(s.getCategoryName()));
        m.put("authorName", nullToEmpty(s.getAuthorName()));
        m.put("inputHint", nullToEmpty(s.getInputHint()));
        m.put("coverUrl", nullToEmpty(s.getCoverUrl()));
        m.put("refCount", s.getRefCount() == null ? 0 : s.getRefCount());
        m.put("tokenEstimate", s.getTokenEstimate() == null ? 0 : s.getTokenEstimate());
        m.put("skillType", s.effectiveSkillType());
        m.put("promptFragment", nullToEmpty(s.getPromptFragment()));
        m.put("refAssets", parseRefAssetsWithPreview(s.getRefAssetsJson()));
        m.put("defaultParams", parseJsonObject(s.getDefaultParamsJson()));
        m.put("isOwned", owned);
        m.put("isBuiltin", builtin);
        m.put("isDefaultActive", defaultActive);
        m.put("forkedFromId", s.getForkedFromId());
        m.put("updatedAt", s.getUpdatedAt() != null ? s.getUpdatedAt().format(ISO_FMT) : null);
        return m;
    }

    private Map<String, Object> toDetailMap(SkillLibraryItem s, Long uid, Set<String> activeIds) {
        Map<String, Object> m = toSummaryMap(s, uid, activeIds);
        m.put("authorAvatar", nullToEmpty(s.getAuthorAvatar()));
        m.put("modelTags", nullToEmpty(s.getModelTags()));
        m.put("contentMd", nullToEmpty(s.getContentMd()));
        m.put("sourceUrl", nullToEmpty(s.getSourceUrl()));
        return m;
    }

    private Map<String, Object> toQuickMap(SkillLibraryItem s, Long uid, Set<String> activeIds) {
        boolean owned = s.getOwnerId() != null && s.getOwnerId().equals(uid);
        boolean builtin = s.getOwnerId() == null;
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", s.getId());
        m.put("externalId", nullToEmpty(s.getExternalId()));
        m.put("name", nullToEmpty(s.getName()));
        m.put("categoryId", nullToEmpty(s.getCategoryId()));
        m.put("categoryName", nullToEmpty(s.getCategoryName()));
        m.put("description", nullToEmpty(s.getDescription()));
        m.put("inputHint", nullToEmpty(s.getInputHint()));
        m.put("coverUrl", nullToEmpty(s.getCoverUrl()));
        m.put("refCount", s.getRefCount() == null ? 0 : s.getRefCount());
        m.put("skillType", s.effectiveSkillType());
        m.put("isOwned", owned);
        m.put("isBuiltin", builtin);
        m.put("isDefaultActive", activeIds.contains(s.getExternalId()));
        return m;
    }

    /* ============================ Validation & Security Helpers ============================ */

    private Long requireUserId() {
        Long uid = UserContext.get();
        if (uid == null) {
            throw new BusinessException("UNAUTHORIZED", "请先登录");
        }
        return uid;
    }

    private SkillLibraryItem requireVisibleSkill(Long id, Long uid) {
        SkillLibraryItem s = skillRepository.findById(id)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "技能不存在"));
        if (s.getOwnerId() != null && !s.getOwnerId().equals(uid)) {
            throw new BusinessException("FORBIDDEN", "无权访问该技能");
        }
        return s;
    }

    private SkillLibraryItem requireOwnedSkill(Long id, Long uid) {
        SkillLibraryItem s = skillRepository.findById(id)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "技能不存在"));
        if (s.getOwnerId() == null) {
            throw new BusinessException("FORBIDDEN", "内置技能不可修改或删除，请先复制为我的技能");
        }
        if (!s.getOwnerId().equals(uid)) {
            throw new BusinessException("FORBIDDEN", "无权修改或删除他人的技能");
        }
        return s;
    }

    private List<String> safeActiveSkillIds(Long uid) {
        List<String> ids = personalizationService.getActiveSkillIds(uid);
        return ids == null ? List.of() : ids;
    }

    private List<Map<String, Object>> normalizeAndBindRefAssets(List<RefAssetInput> inputs, Long uid) {
        if (inputs == null || inputs.isEmpty()) {
            return List.of();
        }
        if (inputs.size() > MAX_REF_ASSETS) {
            throw new BusinessException("INVALID", "单个技能最多绑定 " + MAX_REF_ASSETS + " 张参考图");
        }
        List<Map<String, Object>> out = new ArrayList<>(inputs.size());
        Set<String> seenRefs = new HashSet<>();
        String personalPrefix = "personal/" + uid + "/";
        for (RefAssetInput in : inputs) {
            if (in == null || in.getFileRef() == null || in.getFileRef().isBlank()) continue;
            String rawRef = normalizeFileRef(in.getFileRef());
            if (!fileController.canAccess(rawRef, uid)) {
                throw new BusinessException("FORBIDDEN", "无权绑定该参考图文件");
            }
            String boundRef = rawRef;
            if (!rawRef.startsWith(personalPrefix) && !rawRef.startsWith("library/")) {
                try {
                    boundRef = assetStorage.linkOrCopy(rawRef, "personal", uid + "/skills");
                } catch (Exception e) {
                    log.warn("Skill ref linkOrCopy failed for user={} ref={}: {}", uid, rawRef, e.getMessage());
                    throw new BusinessException("INVALID", "参考图归档失败：" + e.getMessage());
                }
            }
            if (!seenRefs.add(boundRef)) continue;
            Map<String, Object> entry = new LinkedHashMap<>();
            entry.put("fileRef", boundRef);
            entry.put("label", trimAndLimit(in.getLabel(), 64));
            if (in.getLibraryAssetId() != null) {
                entry.put("libraryAssetId", in.getLibraryAssetId());
            }
            out.add(entry);
        }
        return out;
    }

    private List<Map<String, Object>> cloneRefAssetsForUser(String refAssetsJson, Long uid) {
        List<Map<String, Object>> raw = parseJsonList(refAssetsJson);
        if (raw.isEmpty()) return List.of();
        List<RefAssetInput> inputs = new ArrayList<>();
        for (Map<String, Object> row : raw) {
            Object fr = row.get("fileRef");
            if (fr == null || String.valueOf(fr).isBlank()) continue;
            RefAssetInput in = new RefAssetInput();
            in.setFileRef(String.valueOf(fr));
            in.setLabel(row.get("label") != null ? String.valueOf(row.get("label")) : "");
            Object libId = row.get("libraryAssetId");
            if (libId instanceof Number n) {
                in.setLibraryAssetId(n.longValue());
            }
            inputs.add(in);
            if (inputs.size() >= MAX_REF_ASSETS) break;
        }
        return normalizeAndBindRefAssets(inputs, uid);
    }

    private List<Map<String, Object>> parseRefAssetsWithPreview(String refAssetsJson) {
        List<Map<String, Object>> raw = parseJsonList(refAssetsJson);
        if (raw.isEmpty()) return List.of();
        List<Map<String, Object>> out = new ArrayList<>(raw.size());
        for (Map<String, Object> row : raw) {
            String fr = row.get("fileRef") != null ? String.valueOf(row.get("fileRef")).trim() : "";
            if (fr.isEmpty()) continue;
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("fileRef", fr);
            item.put("label", row.get("label") != null ? String.valueOf(row.get("label")) : "");
            if (row.get("libraryAssetId") != null) {
                item.put("libraryAssetId", row.get("libraryAssetId"));
            }
            item.put("previewUrl", "/api/files/" + fr);
            out.add(item);
        }
        return out;
    }

    private Map<String, Object> sanitizeDefaultParams(Map<String, Object> raw) {
        if (raw == null || raw.isEmpty()) return Map.of();
        Map<String, Object> out = new LinkedHashMap<>();
        for (Map.Entry<String, Object> e : raw.entrySet()) {
            if (e.getKey() == null || !ALLOWED_PARAM_KEYS.contains(e.getKey()) || e.getValue() == null) continue;
            if ("durationSec".equals(e.getKey())) {
                if (e.getValue() instanceof Number n) {
                    int sec = n.intValue();
                    if (sec >= 2 && sec <= 15) out.put("durationSec", sec);
                }
            } else {
                String val = String.valueOf(e.getValue()).trim();
                if (!val.isEmpty() && val.length() <= 128) {
                    out.put(e.getKey(), val);
                }
            }
        }
        return out;
    }

    private String normalizeFileRef(String raw) {
        String s = raw.trim();
        if (s.startsWith("/api/files/")) {
            s = s.substring("/api/files/".length());
        }
        if (s.isEmpty() || s.contains("..") || s.contains("\\") || s.startsWith("/")
                || s.startsWith("http://") || s.startsWith("https://") || s.startsWith("mock://")) {
            throw new BusinessException("INVALID", "非法的参考图文件路径");
        }
        return s;
    }

    private String validateSafeUrl(String raw, String fieldName) {
        if (raw == null || raw.isBlank()) return "";
        String s = raw.trim();
        if (s.length() > 1000) {
            throw new BusinessException("INVALID", fieldName + " URL 过长");
        }
        for (int i = 0; i < s.length(); i++) {
            char ch = s.charAt(i);
            if (ch < 0x20 || ch == 0x7F) {
                throw new BusinessException("INVALID", fieldName + " URL 含非法控制字符");
            }
        }
        String lower = s.toLowerCase(Locale.ROOT);
        if (lower.startsWith("http://") || lower.startsWith("https://") || s.startsWith("/api/files/")) {
            return s;
        }
        throw new BusinessException("INVALID", fieldName + " 仅支持 http(s):// 或 /api/files/ 路径");
    }

    private String resolveSkillTypeForCreate(UpsertSkillRequest req) {
        if (req.getSkillType() != null && !req.getSkillType().isBlank()) {
            return validateStrictSkillType(req.getSkillType());
        }
        boolean hasFragment = req.getPromptFragment() != null && !req.getPromptFragment().isBlank();
        boolean hasMd = req.getContentMd() != null && !req.getContentMd().isBlank();
        return (hasFragment && !hasMd) ? "STYLE" : "WORKFLOW";
    }

    private String validateStrictSkillType(String raw) {
        String upper = raw.trim().toUpperCase(Locale.ROOT);
        if (!ALLOWED_SKILL_TYPES.contains(upper)) {
            throw new BusinessException("INVALID", "技能类型仅支持 STYLE 或 WORKFLOW");
        }
        return upper;
    }

    private String normalizeScope(String raw) {
        if (raw == null || raw.isBlank()) return "all";
        return switch (raw.trim().toLowerCase(Locale.ROOT)) {
            case "mine", "catalog", "all" -> raw.trim().toLowerCase(Locale.ROOT);
            default -> "all";
        };
    }

    private String normalizeOptionalType(String raw) {
        if (raw == null || raw.isBlank()) return "";
        String upper = raw.trim().toUpperCase(Locale.ROOT);
        if (!ALLOWED_SKILL_TYPES.contains(upper)) {
            throw new BusinessException("INVALID", "技能类型筛选仅支持 STYLE 或 WORKFLOW");
        }
        return upper;
    }

    private Set<String> parseTypesCsv(String raw) {
        if (raw == null || raw.isBlank()) return Set.of();
        Set<String> set = new LinkedHashSet<>();
        for (String part : raw.split(",")) {
            String u = part.trim().toUpperCase(Locale.ROOT);
            if (ALLOWED_SKILL_TYPES.contains(u)) {
                set.add(u);
            }
        }
        return set;
    }

    private boolean matchesFilter(SkillLibraryItem s, String q, Set<String> allowedTypes, String category) {
        if (!allowedTypes.isEmpty() && !allowedTypes.contains(s.effectiveSkillType())) {
            return false;
        }
        if (!category.isEmpty() && !category.equals(s.getCategoryId())) {
            return false;
        }
        if (q.isEmpty()) return true;
        String low = q.toLowerCase(Locale.ROOT);
        return containsIgnoreCase(s.getName(), low)
                || containsIgnoreCase(s.getDescription(), low)
                || containsIgnoreCase(s.getAuthorName(), low)
                || containsIgnoreCase(s.getPromptFragment(), low);
    }

    private boolean containsIgnoreCase(String text, String lowerNeedle) {
        return text != null && text.toLowerCase(Locale.ROOT).contains(lowerNeedle);
    }

    private String resolveAllowedImageMime(String contentType, String filename) {
        if (contentType != null && !contentType.isBlank()) {
            String base = contentType.split(";")[0].trim().toLowerCase(Locale.ROOT);
            if (ALLOWED_IMAGE_MIMES.contains(base)) {
                return "image/jpg".equals(base) ? "image/jpeg" : base;
            }
        }
        if (filename != null) {
            String low = filename.trim().toLowerCase(Locale.ROOT);
            if (low.endsWith(".png")) return "image/png";
            if (low.endsWith(".jpg") || low.endsWith(".jpeg")) return "image/jpeg";
            if (low.endsWith(".webp")) return "image/webp";
        }
        return null;
    }

    private String generateUserExternalId(Long uid) {
        return "usr_" + uid + "_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
    }

    private static int estimateTokens(String promptFragment, String contentMd) {
        int len = (promptFragment == null ? 0 : promptFragment.length())
                + (contentMd == null ? 0 : contentMd.length());
        return len == 0 ? 0 : Math.max(20, len / 2);
    }

    private static String buildAutoDescription(String raw) {
        if (raw == null || raw.isBlank()) return "";
        String cleaned = raw.replaceAll("[#*>\\r\\n]+", " ").replaceAll("\\s+", " ").trim();
        return cleaned.length() > 180 ? cleaned.substring(0, 180) + "…" : cleaned;
    }

    private static String trimAndCheck(String raw, int maxLen, String fieldLabel) {
        if (raw == null) return "";
        String s = raw.trim();
        if (s.length() > maxLen) {
            throw new BusinessException("INVALID", fieldLabel + "长度不能超过 " + maxLen + " 字");
        }
        return s;
    }

    private static String trimAndLimit(String raw, int maxLen) {
        if (raw == null) return "";
        String s = raw.trim();
        return s.length() > maxLen ? s.substring(0, maxLen) : s;
    }

    private List<Map<String, Object>> parseJsonList(String json) {
        if (json == null || json.isBlank() || "[]".equals(json.trim())) return List.of();
        try {
            return objectMapper.readValue(json, new TypeReference<>() {});
        } catch (Exception e) {
            return List.of();
        }
    }

    private Map<String, Object> parseJsonObject(String json) {
        if (json == null || json.isBlank() || "{}".equals(json.trim())) return Map.of();
        try {
            return objectMapper.readValue(json, new TypeReference<>() {});
        } catch (Exception e) {
            return Map.of();
        }
    }

    private String toJson(Object obj, String fallback) {
        try {
            return objectMapper.writeValueAsString(obj);
        } catch (Exception e) {
            return fallback;
        }
    }

    private static String nullToEmpty(String value) {
        return value == null ? "" : value;
    }

    /* ============================ Request DTOs ============================ */

    @Data
    @JsonIgnoreProperties(ignoreUnknown = true)
    public static class RefAssetInput {
        private String fileRef;
        private String label;
        private Long libraryAssetId;
    }

    @Data
    @JsonIgnoreProperties(ignoreUnknown = true)
    public static class UpsertSkillRequest {
        private String name;
        private String description;
        private String skillType;
        private String promptFragment;
        private String contentMd;
        private String inputHint;
        private String coverUrl;
        private String sourceUrl;
        private List<RefAssetInput> refAssets;
        private Map<String, Object> defaultParams;
        private Boolean defaultActive;
        private Boolean isDefaultActive;

        public Boolean resolvedDefaultActive() {
            return defaultActive != null ? defaultActive : isDefaultActive;
        }
    }

    @Data
    @JsonIgnoreProperties(ignoreUnknown = true)
    public static class ForkSkillRequest {
        private String name;
    }

    @Data
    @JsonIgnoreProperties(ignoreUnknown = true)
    public static class ToggleDefaultActiveRequest {
        private Boolean active;
        private Boolean defaultActive;
        private Boolean isDefaultActive;

        public boolean resolvedActive() {
            if (active != null) return active;
            if (defaultActive != null) return defaultActive;
            return Boolean.TRUE.equals(isDefaultActive);
        }
    }
}
