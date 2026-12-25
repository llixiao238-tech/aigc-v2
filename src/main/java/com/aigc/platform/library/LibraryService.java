package com.aigc.platform.library;

import com.aigc.platform.account.UserAccount;
import com.aigc.platform.account.UserAccountRepository;
import com.aigc.platform.personalization.PersonalizationContextService;
import com.aigc.platform.shared.common.BusinessException;
import com.aigc.platform.shared.common.FileController;
import com.aigc.platform.shared.context.UserContext;
import com.aigc.platform.shared.storage.AssetStorage;
import com.aigc.platform.shared.task.GenerationJob;
import com.aigc.platform.shared.task.GenerationJobRepository;
import com.aigc.platform.shared.task.JobStatus;
import com.aigc.platform.shared.task.JobSubmissionGuard;
import com.aigc.platform.shared.task.JobType;
import com.aigc.platform.workshop.Asset;
import com.aigc.platform.workshop.AssetRepository;
import com.aigc.platform.workshop.Project;
import com.aigc.platform.workshop.ProjectRepository;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.time.LocalDateTime;
import java.util.*;
import java.util.stream.Collectors;

/**
 * 个人常驻资产库服务（租户隔离 + Copy-on-Archive 零拷贝归档）
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class LibraryService {

    public static final Set<String> ALLOWED_IP_KINDS = Set.of(
            "CHARACTER", "STYLE", "SCENE", "PROP", "VOICE"
    );
    private static final Set<Asset.Category> LEGACY_EXCLUDED_CATEGORIES = Set.of(
            Asset.Category.WORK,
            Asset.Category.THREE_D_MODEL,
            Asset.Category.SUBTITLE
    );
    private static final int MAX_NAME_LEN = 120;
    private static final int MAX_DESC_LEN = 240;
    private static final int MAX_META_LEN = 4096;
    private static final int MAX_TAGS_COUNT = 12;

    private final AssetRepository assetRepository;
    private final AssetStorage assetStorage;
    private final FileController fileController;
    private final GenerationJobRepository jobRepository;
    private final JobSubmissionGuard jobSubmissionGuard;
    private final ProjectRepository projectRepository;
    private final UserAccountRepository userAccountRepository;
    private final ObjectProvider<PersonalizationContextService> personalizationContextProvider;
    private final ObjectMapper objectMapper;

    public record ArchiveResult(Asset asset, boolean created) {}

    /**
     * 兼容旧签名查询
     */
    @Transactional(readOnly = true)
    public List<Asset> getLibraryAssets(Asset.Category category, String tag) {
        return getLibraryAssets(null, category, tag, null, null, null);
    }

    /**
     * 查询当前用户可见的资产库素材（租户隔离、默认排除历史 WORK/THREE_D_MODEL/SUBTITLE）
     */
    @Transactional(readOnly = true)
    public List<Asset> getLibraryAssets(String ipKind,
                                        Asset.Category category,
                                        String tag,
                                        String q,
                                        Boolean pinnedOnly,
                                        Boolean mineOnly) {
        Long uid = requireUserId();
        String targetIpKind = normalizeIpKindFilter(ipKind);

        List<Asset> assets = Boolean.TRUE.equals(mineOnly)
                ? assetRepository.findByScopeAndOwnerIdOrderByCreatedAtDesc(Asset.Scope.LIBRARY, uid)
                : assetRepository.findVisibleByScope(Asset.Scope.LIBRARY, uid);

        // 1. 类别过滤：显式指定 category 时精确过滤，否则自动排除旧成品/3D/字幕
        if (category != null) {
            assets = assets.stream()
                    .filter(a -> a.getCategory() == category)
                    .collect(Collectors.toList());
        } else {
            assets = assets.stream()
                    .filter(a -> a.getCategory() == null || !LEGACY_EXCLUDED_CATEGORIES.contains(a.getCategory()))
                    .collect(Collectors.toList());
        }

        // 2. IP 角色过滤（含历史 null 回退计算）
        if (targetIpKind != null) {
            assets = assets.stream()
                    .filter(a -> targetIpKind.equals(resolveEffectiveIpKind(a)))
                    .collect(Collectors.toList());
        }

        // 3. 置顶过滤
        if (Boolean.TRUE.equals(pinnedOnly)) {
            assets = assets.stream()
                    .filter(a -> Boolean.TRUE.equals(a.getPinned()))
                    .collect(Collectors.toList());
        }

        // 4. 标签过滤（解析 JSON 数组，忽略大小写精确匹配）
        if (tag != null && !tag.isBlank()) {
            String targetTag = tag.trim().toLowerCase(Locale.ROOT);
            assets = assets.stream()
                    .filter(a -> parseTags(a.getTags()).stream()
                            .anyMatch(t -> t.toLowerCase(Locale.ROOT).equals(targetTag)))
                    .collect(Collectors.toList());
        }

        // 5. 关键词搜索（名称 / 描述 / 标签）
        if (q != null && !q.isBlank()) {
            String kw = q.trim().toLowerCase(Locale.ROOT);
            assets = assets.stream()
                    .filter(a -> matchesKeyword(a, kw))
                    .collect(Collectors.toList());
        }

        // 6. 排序：pinned DESC, createdAt DESC, id DESC
        assets.sort(Comparator
                .comparing((Asset a) -> Boolean.TRUE.equals(a.getPinned())).reversed()
                .thenComparing(Asset::getCreatedAt, Comparator.nullsLast(Comparator.reverseOrder()))
                .thenComparing(Asset::getId, Comparator.nullsLast(Comparator.reverseOrder())));

        return assets.stream().map(LibraryService::toViewAsset).toList();
    }

    /**
     * 获取资产库素材详情（校验租户可读权限）
     */
    @Transactional(readOnly = true)
    public Asset getLibraryAsset(Long id) {
        Long uid = requireUserId();
        Asset asset = loadLibraryAssetEntity(id);
        assertReadable(asset, uid);
        return toViewAsset(asset);
    }

    /**
     * 兼容旧签名本地上传入库
     */
    @Transactional
    public Asset uploadLibraryAsset(MultipartFile file, String name,
                                    Asset.Category category, List<String> tags) {
        return uploadLibraryAsset(file, name, category, null, null, tags, null, null);
    }

    /**
     * 本地上传入库（支持 image/*、video/*、audio/*，含 WebP，存入 personal/{uid}/...）
     */
    @Transactional
    public Asset uploadLibraryAsset(MultipartFile file,
                                    String name,
                                    Asset.Category category,
                                    String ipKind,
                                    String description,
                                    List<String> tags,
                                    String metaJson,
                                    Boolean pinned) {
        Long uid = requireUserId();
        if (file == null || file.isEmpty()) {
            throw new BusinessException("INVALID", "上传文件不能为空");
        }
        String contentType = resolveUploadContentType(file.getContentType(), file.getOriginalFilename());
        if (!isAllowedMediaType(contentType)) {
            throw new BusinessException("INVALID", "仅支持上传图片、视频或音频文件（当前类型: " + contentType + "）");
        }

        String normalizedIpKind = normalizeIpKindNullable(ipKind);
        if (normalizedIpKind == null) {
            normalizedIpKind = inferIpKind(category, contentType);
        }
        Asset.Category resolvedCategory = category != null
                ? category
                : defaultCategoryForIpKind(normalizedIpKind, contentType);

        String cleanName = sanitizeName(name, file.getOriginalFilename());
        String cleanDesc = sanitizeDescription(description);
        String cleanMeta = sanitizeMetaJson(metaJson);

        try {
            String fileRef = assetStorage.put(
                    file.getInputStream(),
                    contentType,
                    "personal",
                    String.valueOf(uid)
            );

            Asset asset = Asset.builder()
                    .scope(Asset.Scope.LIBRARY)
                    .ownerId(uid)
                    .category(resolvedCategory)
                    .ipKind(normalizedIpKind)
                    .name(cleanName)
                    .fileRef(fileRef)
                    .tags(tagsToJson(tags))
                    .description(cleanDesc)
                    .metaJson(cleanMeta)
                    .pinned(Boolean.TRUE.equals(pinned))
                    .contentType(contentType)
                    .build();
            asset = assetRepository.save(asset);
            evictPersonalization(uid);
            log.info("Personal library asset uploaded: user={}, id={}, fileRef={}", uid, asset.getId(), fileRef);
            return toViewAsset(asset);
        } catch (IOException e) {
            throw new RuntimeException("Failed to upload library asset: " + e.getMessage(), e);
        }
    }

    /**
     * Copy-on-Archive：从画布/项目/已有引用一键归档到个人常驻资产库（零拷贝硬链接至 personal/{uid}/...）
     */
    @Transactional
    public ArchiveResult archiveFromRef(String srcFileRef,
                                        String name,
                                        String ipKind,
                                        Asset.Category category,
                                        String description,
                                        List<String> tags,
                                        String contentType,
                                        String thumbnailRef,
                                        String metaJson,
                                        Long sourceProjectId,
                                        Boolean pinned) {
        Long uid = requireUserId();
        String trimmedRef = normalizeFileRef(srcFileRef);
        if (trimmedRef == null) {
            throw new BusinessException("INVALID", "fileRef 不能为空");
        }

        // 1. 强防 IDOR：归档前必须校验当前用户对源 fileRef 的可读权
        if (!fileController.canAccess(trimmedRef, uid)) {
            throw new BusinessException("FORBIDDEN", "无权归档该文件引用");
        }

        String personalPrefix = "personal/" + uid + "/";
        String finalFileRef;

        if (trimmedRef.startsWith(personalPrefix)) {
            // 已在当前用户 personal/{uid}/ 下：优先幂等查重并直接复用
            Optional<Asset> existing = assetRepository.findFirstByScopeAndOwnerIdAndFileRef(
                    Asset.Scope.LIBRARY, uid, trimmedRef);
            if (existing.isPresent()) {
                return new ArchiveResult(toViewAsset(existing.get()), false);
            }
            if (!assetStorage.exists(trimmedRef)) {
                throw new BusinessException("NOT_FOUND", "源文件不存在: " + trimmedRef);
            }
            finalFileRef = trimmedRef;
        } else {
            // 非个人前缀：先查该用户是否已归档过同一源引用（防止双击产生重复卡片与冗余硬链接）
            Optional<Asset> existingBySource = findExistingBySourceRef(uid, trimmedRef);
            if (existingBySource.isPresent()) {
                return new ArchiveResult(toViewAsset(existingBySource.get()), false);
            }
            try {
                finalFileRef = assetStorage.linkOrCopy(trimmedRef, "personal", String.valueOf(uid));
            } catch (IllegalArgumentException iae) {
                throw new BusinessException("INVALID", iae.getMessage());
            } catch (IOException ioe) {
                throw new BusinessException("NOT_FOUND", "归档源文件失败: " + ioe.getMessage());
            }
            // 按 (LIBRARY, uid, finalFileRef) 再次幂等查重
            Optional<Asset> existingByFinal = assetRepository.findFirstByScopeAndOwnerIdAndFileRef(
                    Asset.Scope.LIBRARY, uid, finalFileRef);
            if (existingByFinal.isPresent()) {
                return new ArchiveResult(toViewAsset(existingByFinal.get()), false);
            }
        }

        // 可选缩略图引用：同样校验权限并归档到 personal/{uid}/
        String finalThumbRef = null;
        String trimmedThumb = normalizeFileRef(thumbnailRef);
        if (trimmedThumb != null) {
            if (!fileController.canAccess(trimmedThumb, uid)) {
                throw new BusinessException("FORBIDDEN", "无权归档该缩略图引用");
            }
            if (trimmedThumb.startsWith(personalPrefix)) {
                finalThumbRef = trimmedThumb;
            } else {
                try {
                    finalThumbRef = assetStorage.linkOrCopy(trimmedThumb, "personal", String.valueOf(uid));
                } catch (IllegalArgumentException | IOException e) {
                    log.warn("Skip archiving thumbnailRef {}: {}", trimmedThumb, e.getMessage());
                }
            }
        }

        String resolvedContentType = (contentType != null && !contentType.isBlank())
                ? contentType.trim()
                : guessMimeFromFileRef(finalFileRef);
        String normalizedIpKind = normalizeIpKindNullable(ipKind);
        if (normalizedIpKind == null) {
            normalizedIpKind = inferIpKind(category, resolvedContentType);
        }
        Asset.Category resolvedCategory = category != null
                ? category
                : defaultCategoryForIpKind(normalizedIpKind, resolvedContentType);

        String cleanName = sanitizeName(name, extractFilename(finalFileRef));
        String cleanDesc = sanitizeDescription(description);
        String mergedMeta = mergeSourceFileRefIntoMeta(sanitizeMetaJson(metaJson),
                trimmedRef.startsWith(personalPrefix) ? null : trimmedRef);

        Asset asset = Asset.builder()
                .scope(Asset.Scope.LIBRARY)
                .ownerId(uid)
                .category(resolvedCategory)
                .ipKind(normalizedIpKind)
                .name(cleanName)
                .fileRef(finalFileRef)
                .thumbnailRef(finalThumbRef)
                .tags(tagsToJson(tags))
                .description(cleanDesc)
                .pinned(Boolean.TRUE.equals(pinned))
                .sourceProjectId(sourceProjectId)
                .metaJson(mergedMeta)
                .contentType(resolvedContentType)
                .build();
        asset = assetRepository.save(asset);
        evictPersonalization(uid);
        log.info("Personal library asset archived from ref: user={}, id={}, src={}, dst={}",
                uid, asset.getId(), trimmedRef, finalFileRef);
        return new ArchiveResult(toViewAsset(asset), true);
    }

    /**
     * AI 生成入库（创建 GENERATE_ASSET Job，scope=LIBRARY；不加外层 @Transactional，避免持 DB 事务等锁与 BUSY_SNAPSHOT）
     */
    public GenerationJob generateLibraryAsset(String prompt, Asset.Category category, List<String> tags) {
        Long uid = requireUserId();
        try {
            var inputNode = objectMapper.createObjectNode();
            inputNode.put("scope", Asset.Scope.LIBRARY.name());
            inputNode.put("prompt", prompt != null ? prompt : "");
            inputNode.put("category", category != null ? category.name() : Asset.Category.OTHER.name());
            inputNode.set("tags", objectMapper.valueToTree(tags != null ? tags : List.of()));
            String input = objectMapper.writeValueAsString(inputNode);

            GenerationJob job = GenerationJob.builder()
                    .type(JobType.GENERATE_ASSET)
                    .targetType("Library")
                    .status(JobStatus.PENDING)
                    .userId(uid)
                    .input(input)
                    .build();
            GenerationJob saved = jobSubmissionGuard.checkAndSubmit(job, () -> jobRepository.save(job));
            log.info("Generate library asset job created for user {}", uid);
            return saved;
        } catch (BusinessException be) {
            throw be;
        } catch (Exception e) {
            throw new RuntimeException("Failed to create generate library asset job: " + e.getMessage(), e);
        }
    }

    /**
     * 兼容旧签名编辑
     */
    @Transactional
    public Asset updateLibraryAsset(Long id, String name, List<String> tags, Asset.Category category) {
        return updateLibraryAsset(id, name, tags, category, null, null, null, null);
    }

    /**
     * 编辑资产库素材（校验 owner 或 ADMIN）
     */
    @Transactional
    public Asset updateLibraryAsset(Long id,
                                    String name,
                                    List<String> tags,
                                    Asset.Category category,
                                    String ipKind,
                                    String description,
                                    String metaJson,
                                    Boolean pinned) {
        Long uid = requireUserId();
        Asset asset = loadLibraryAssetEntity(id);
        assertWritable(asset, uid);

        if (name != null && !name.isBlank()) {
            asset.setName(sanitizeName(name, asset.getName()));
        }
        if (tags != null) {
            asset.setTags(tagsToJson(tags));
        }
        if (category != null) {
            asset.setCategory(category);
        }
        if (ipKind != null && !ipKind.isBlank()) {
            String normalizedIpKind = normalizeIpKindNullable(ipKind);
            asset.setIpKind(normalizedIpKind);
            // 若未显式传 category 且非旧成品/3D/字幕，同步对应遗留枚举，保持一致
            if (category == null && (asset.getCategory() == null
                    || !LEGACY_EXCLUDED_CATEGORIES.contains(asset.getCategory()))) {
                asset.setCategory(defaultCategoryForIpKind(normalizedIpKind, asset.getContentType()));
            }
        }
        if (description != null) {
            asset.setDescription(sanitizeDescription(description));
        }
        if (metaJson != null) {
            asset.setMetaJson(sanitizeMetaJson(metaJson));
        }
        if (pinned != null) {
            asset.setPinned(pinned);
        }

        Asset saved = assetRepository.save(asset);
        evictPersonalization(saved.getOwnerId() != null ? saved.getOwnerId() : uid);
        return toViewAsset(saved);
    }

    /**
     * 置顶/取消置顶个人资产（校验 owner 或 ADMIN）
     */
    @Transactional
    public Map<String, Object> togglePin(Long id, Boolean pinned) {
        Long uid = requireUserId();
        Asset asset = loadLibraryAssetEntity(id);
        assertWritable(asset, uid);

        boolean nextPinned = Boolean.TRUE.equals(pinned);
        asset.setPinned(nextPinned);
        Asset saved = assetRepository.save(asset);
        evictPersonalization(saved.getOwnerId() != null ? saved.getOwnerId() : uid);
        return Map.of("id", saved.getId(), "pinned", nextPinned);
    }

    /**
     * 删除资产库素材（校验 owner 或 ADMIN；仅删除数据库记录，绝不删除物理文件，避免破坏历史画布引用）
     */
    @Transactional
    public void deleteLibraryAsset(Long id) {
        Long uid = requireUserId();
        Asset asset = loadLibraryAssetEntity(id);
        assertWritable(asset, uid);
        Long targetOwner = asset.getOwnerId() != null ? asset.getOwnerId() : uid;
        assetRepository.delete(asset);
        evictPersonalization(targetOwner);
    }

    /**
     * 获取作品成品（category=WORK，租户隔离，保留兼容旧版）
     */
    @Transactional(readOnly = true)
    public List<Map<String, Object>> getWorks() {
        Long uid = requireUserId();
        List<Asset> assets = assetRepository.findVisibleByScopeAndCategory(
                Asset.Scope.LIBRARY, Asset.Category.WORK, uid);
        Set<Long> projectIds = assets.stream()
                .map(Asset::getProjectId)
                .filter(Objects::nonNull)
                .collect(Collectors.toSet());
        Map<Long, String> projectNameMap = new HashMap<>();
        if (!projectIds.isEmpty()) {
            for (Project p : projectRepository.findAllById(projectIds)) {
                projectNameMap.put(p.getId(), p.getName());
            }
        }
        List<Map<String, Object>> works = new ArrayList<>();
        for (Asset asset : assets) {
            Map<String, Object> w = new LinkedHashMap<>();
            w.put("id", asset.getId());
            w.put("projectId", asset.getProjectId());
            w.put("projectName", asset.getProjectId() != null ? projectNameMap.get(asset.getProjectId()) : null);
            w.put("episodeName", asset.getName());
            w.put("type", asset.getContentType() != null && asset.getContentType().contains("video") ? "VIDEO" : "IMAGE");
            String ref = asset.getFileRef();
            if (ref != null && !ref.startsWith("http") && !ref.startsWith("mock:")) {
                ref = "/api/files/" + ref;
            }
            w.put("thumbnail", ref);
            w.put("url", ref);
            w.put("createdAt", asset.getCreatedAt());
            works.add(w);
        }
        return works;
    }

    /**
     * 获取 3D 模型列表（租户隔离，保留兼容旧版 DirectorConsole）
     */
    @Transactional(readOnly = true)
    public List<Asset> get3DModels() {
        Long uid = requireUserId();
        return assetRepository.findVisibleByScopeAndCategory(
                Asset.Scope.LIBRARY, Asset.Category.THREE_D_MODEL, uid);
    }

    /**
     * 生成3D模型（创建 GENERATE_3D_MODEL Job；不加外层 @Transactional，避免持 DB 事务等锁与 BUSY_SNAPSHOT）
     * 支持图生3D（传参考图）和文生3D（传提示词）
     */
    public GenerationJob generate3DModel(List<String> referenceImageRefs, String prompt,
                                         String name, List<String> tags,
                                         String modelVersion, String generateType, Boolean enablePBR,
                                         Integer faceCount, String polygonType, String resultFormat) {
        Long uid = requireUserId();
        try {
            var inputNode = objectMapper.createObjectNode();
            inputNode.put("scope", Asset.Scope.LIBRARY.name());
            inputNode.put("prompt", prompt != null ? prompt : "");
            inputNode.put("name", name != null ? name : "3D模型");
            inputNode.set("tags", objectMapper.valueToTree(tags != null ? tags : List.of()));
            inputNode.set("referenceImageRefs", objectMapper.valueToTree(referenceImageRefs != null ? referenceImageRefs : List.of()));
            if (modelVersion != null) inputNode.put("modelVersion", modelVersion);
            if (generateType != null) inputNode.put("generateType", generateType);
            if (enablePBR != null) inputNode.put("enablePBR", enablePBR);
            if (faceCount != null) inputNode.put("faceCount", faceCount);
            if (polygonType != null) inputNode.put("polygonType", polygonType);
            if (resultFormat != null) inputNode.put("resultFormat", resultFormat);
            String input = objectMapper.writeValueAsString(inputNode);

            GenerationJob job = GenerationJob.builder()
                    .type(JobType.GENERATE_3D_MODEL)
                    .targetType("Library")
                    .status(JobStatus.PENDING)
                    .userId(uid)
                    .input(input)
                    .build();
            GenerationJob saved = jobSubmissionGuard.checkAndSubmit(job, () -> jobRepository.save(job));
            log.info("Generate 3D model job created for user {}", uid);
            return saved;
        } catch (BusinessException be) {
            throw be;
        } catch (Exception e) {
            throw new RuntimeException("Failed to create generate 3D model job: " + e.getMessage(), e);
        }
    }

    // --- Helper Methods ---

    private Long requireUserId() {
        Long uid = UserContext.get();
        if (uid == null) {
            throw new BusinessException("UNAUTHORIZED", "请先登录");
        }
        return uid;
    }

    private Asset loadLibraryAssetEntity(Long id) {
        Asset asset = assetRepository.findById(id)
                .orElseThrow(() -> new BusinessException("NOT_FOUND", "资产库素材不存在: " + id));
        if (asset.getScope() != Asset.Scope.LIBRARY) {
            throw new BusinessException("INVALID", "素材不属于资产库: " + id);
        }
        return asset;
    }

    private boolean isAdmin(Long userId) {
        if (userId == null) return false;
        return userAccountRepository.findById(userId)
                .map(u -> u.getRole() == UserAccount.Role.ADMIN)
                .orElse(false);
    }

    private void assertReadable(Asset asset, Long uid) {
        if (asset.getOwnerId() == null) return;
        if (!Objects.equals(asset.getOwnerId(), uid)) {
            throw new BusinessException("FORBIDDEN", "无权访问该素材");
        }
    }

    private void assertWritable(Asset asset, Long uid) {
        if (asset.getOwnerId() == null) {
            if (!isAdmin(uid)) {
                throw new BusinessException("FORBIDDEN", "无权修改或删除平台公共素材");
            }
            return;
        }
        if (!Objects.equals(asset.getOwnerId(), uid)) {
            throw new BusinessException("FORBIDDEN", "无权修改或删除他人素材");
        }
    }

    private void evictPersonalization(Long userId) {
        if (userId == null) return;
        personalizationContextProvider.ifAvailable(svc -> {
            svc.evict(userId);
            if (TransactionSynchronizationManager.isSynchronizationActive()) {
                TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                    @Override
                    public void afterCommit() {
                        svc.evict(userId);
                    }
                });
            }
        });
    }

    private static String normalizeFileRef(String raw) {
        if (raw == null) return null;
        String trimmed = raw.trim();
        if (trimmed.isEmpty()) return null;
        if (trimmed.startsWith("/api/files/")) {
            trimmed = trimmed.substring("/api/files/".length()).trim();
        }
        return trimmed.isEmpty() ? null : trimmed;
    }

    public static String resolveEffectiveIpKind(Asset asset) {
        if (asset != null && asset.getIpKind() != null && !asset.getIpKind().isBlank()) {
            String upper = asset.getIpKind().trim().toUpperCase(Locale.ROOT);
            if (ALLOWED_IP_KINDS.contains(upper)) {
                return upper;
            }
        }
        return fallbackIpKind(asset != null ? asset.getCategory() : null);
    }

    public static String fallbackIpKind(Asset.Category category) {
        if (category == null) return "STYLE";
        return switch (category) {
            case ROLE -> "CHARACTER";
            case SCENE -> "SCENE";
            case PROP -> "PROP";
            case AUDIO -> "VOICE";
            default -> "STYLE";
        };
    }

    private static String normalizeIpKindFilter(String raw) {
        if (raw == null || raw.isBlank()) return null;
        String upper = raw.trim().toUpperCase(Locale.ROOT);
        if ("ALL".equals(upper)) return null;
        if (!ALLOWED_IP_KINDS.contains(upper)) {
            throw new BusinessException("INVALID", "不支持的资产分类 ipKind: " + raw);
        }
        return upper;
    }

    private static String normalizeIpKindNullable(String raw) {
        if (raw == null || raw.isBlank()) return null;
        String upper = raw.trim().toUpperCase(Locale.ROOT);
        if (!ALLOWED_IP_KINDS.contains(upper)) {
            throw new BusinessException("INVALID", "不支持的资产分类 ipKind: " + raw);
        }
        return upper;
    }

    private static String inferIpKind(Asset.Category category, String contentType) {
        if (contentType != null && contentType.toLowerCase(Locale.ROOT).startsWith("audio/")) {
            return "VOICE";
        }
        if (category != null) {
            return fallbackIpKind(category);
        }
        return "STYLE";
    }

    private static Asset.Category defaultCategoryForIpKind(String ipKind, String contentType) {
        if (ipKind == null) return Asset.Category.OTHER;
        return switch (ipKind) {
            case "CHARACTER" -> Asset.Category.ROLE;
            case "SCENE" -> Asset.Category.SCENE;
            case "PROP" -> Asset.Category.PROP;
            case "VOICE" -> Asset.Category.AUDIO;
            default -> (contentType != null && contentType.toLowerCase(Locale.ROOT).startsWith("video/"))
                    ? Asset.Category.VIDEO
                    : Asset.Category.OTHER;
        };
    }

    /**
     * 构造只读视图副本：补齐历史行 ipKind 回退值与 pinned 布尔值，且绝不污染 JPA 托管实体
     */
    private static Asset toViewAsset(Asset a) {
        return Asset.builder()
                .id(a.getId())
                .scope(a.getScope())
                .projectId(a.getProjectId())
                .category(a.getCategory())
                .name(a.getName())
                .fileRef(a.getFileRef())
                .tags(a.getTags() != null ? a.getTags() : "[]")
                .sourceLibraryAssetId(a.getSourceLibraryAssetId())
                .contentType(a.getContentType())
                .thumbnailRef(a.getThumbnailRef())
                .ownerId(a.getOwnerId())
                .ipKind(resolveEffectiveIpKind(a))
                .description(a.getDescription())
                .pinned(Boolean.TRUE.equals(a.getPinned()))
                .sourceProjectId(a.getSourceProjectId())
                .metaJson(a.getMetaJson())
                .createdAt(a.getCreatedAt() != null ? a.getCreatedAt() : LocalDateTime.now())
                .build();
    }

    private boolean matchesKeyword(Asset a, String kw) {
        if (a.getName() != null && a.getName().toLowerCase(Locale.ROOT).contains(kw)) {
            return true;
        }
        if (a.getDescription() != null && a.getDescription().toLowerCase(Locale.ROOT).contains(kw)) {
            return true;
        }
        for (String t : parseTags(a.getTags())) {
            if (t.toLowerCase(Locale.ROOT).contains(kw)) {
                return true;
            }
        }
        return false;
    }

    private List<String> parseTags(String rawTags) {
        if (rawTags == null || rawTags.isBlank()) return List.of();
        try {
            List<String> list = objectMapper.readValue(rawTags, new TypeReference<>() {});
            return list == null ? List.of() : list.stream()
                    .filter(Objects::nonNull)
                    .map(String::trim)
                    .filter(s -> !s.isEmpty())
                    .toList();
        } catch (Exception e) {
            return List.of();
        }
    }

    private Optional<Asset> findExistingBySourceRef(Long uid, String srcFileRef) {
        List<Asset> owned = assetRepository.findByScopeAndOwnerIdOrderByCreatedAtDesc(Asset.Scope.LIBRARY, uid);
        for (Asset item : owned) {
            if (srcFileRef.equals(item.getFileRef())) {
                return Optional.of(item);
            }
            String meta = item.getMetaJson();
            if (meta != null && meta.contains("sourceFileRef")) {
                try {
                    JsonNode node = objectMapper.readTree(meta);
                    if (srcFileRef.equals(node.path("sourceFileRef").asText(null))) {
                        return Optional.of(item);
                    }
                } catch (Exception ignored) {}
            }
        }
        return Optional.empty();
    }

    private String mergeSourceFileRefIntoMeta(String cleanMeta, String sourceFileRef) {
        if (sourceFileRef == null || sourceFileRef.isBlank()) {
            return cleanMeta;
        }
        try {
            ObjectNode obj;
            if (cleanMeta != null && !cleanMeta.isBlank()) {
                JsonNode parsed = objectMapper.readTree(cleanMeta);
                obj = parsed.isObject() ? (ObjectNode) parsed : objectMapper.createObjectNode();
            } else {
                obj = objectMapper.createObjectNode();
            }
            if (!obj.has("sourceFileRef")) {
                obj.put("sourceFileRef", sourceFileRef);
            }
            String serialized = objectMapper.writeValueAsString(obj);
            return serialized.length() <= MAX_META_LEN ? serialized : cleanMeta;
        } catch (Exception e) {
            return cleanMeta;
        }
    }

    private static String sanitizeName(String name, String fallback) {
        String candidate = (name != null && !name.isBlank()) ? name.trim() : fallback;
        if (candidate == null || candidate.isBlank()) {
            candidate = "未命名素材";
        }
        return candidate.length() > MAX_NAME_LEN ? candidate.substring(0, MAX_NAME_LEN) : candidate;
    }

    private static String sanitizeDescription(String desc) {
        if (desc == null) return null;
        String trimmed = desc.trim();
        if (trimmed.isEmpty()) return null;
        return trimmed.length() > MAX_DESC_LEN ? trimmed.substring(0, MAX_DESC_LEN) : trimmed;
    }

    private static String sanitizeMetaJson(String metaJson) {
        if (metaJson == null || metaJson.isBlank()) return null;
        String trimmed = metaJson.trim();
        if (trimmed.length() > MAX_META_LEN) {
            throw new BusinessException("INVALID", "metaJson 超过长度限制（最多 " + MAX_META_LEN + " 字符）");
        }
        return trimmed;
    }

    private static String resolveUploadContentType(String rawContentType, String filename) {
        String ct = rawContentType == null ? "" : rawContentType.toLowerCase(Locale.ROOT).split(";")[0].trim();
        if (!ct.isEmpty() && !"application/octet-stream".equals(ct)) {
            return ct;
        }
        return guessMimeFromFileRef(filename);
    }

    private static boolean isAllowedMediaType(String contentType) {
        if (contentType == null) return false;
        String lower = contentType.toLowerCase(Locale.ROOT);
        return lower.startsWith("image/") || lower.startsWith("video/") || lower.startsWith("audio/");
    }

    private static String guessMimeFromFileRef(String ref) {
        if (ref == null) return "application/octet-stream";
        String lower = ref.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".webp")) return "image/webp";
        if (lower.endsWith(".gif")) return "image/gif";
        if (lower.endsWith(".mp4") || lower.endsWith(".m4v")) return "video/mp4";
        if (lower.endsWith(".webm")) return "video/webm";
        if (lower.endsWith(".mov")) return "video/quicktime";
        if (lower.endsWith(".mp3")) return "audio/mpeg";
        if (lower.endsWith(".wav")) return "audio/wav";
        if (lower.endsWith(".m4a")) return "audio/mp4";
        if (lower.endsWith(".aac")) return "audio/aac";
        if (lower.endsWith(".ogg")) return "audio/ogg";
        if (lower.endsWith(".flac")) return "audio/flac";
        return "application/octet-stream";
    }

    private static String extractFilename(String ref) {
        if (ref == null || ref.isBlank()) return "常驻素材";
        int idx = ref.lastIndexOf('/');
        return idx >= 0 && idx < ref.length() - 1 ? ref.substring(idx + 1) : ref;
    }

    /**
     * 将标签列表序列化为 JSON 数组字符串（去空、去重、限长）
     */
    private String tagsToJson(List<String> tags) {
        if (tags == null || tags.isEmpty()) return "[]";
        List<String> cleaned = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        for (String raw : tags) {
            if (raw == null) continue;
            String t = raw.trim();
            if (t.isEmpty()) continue;
            if (t.length() > 32) t = t.substring(0, 32);
            String key = t.toLowerCase(Locale.ROOT);
            if (seen.add(key)) {
                cleaned.add(t);
                if (cleaned.size() >= MAX_TAGS_COUNT) break;
            }
        }
        try {
            return objectMapper.writeValueAsString(cleaned);
        } catch (Exception e) {
            return "[]";
        }
    }
}
