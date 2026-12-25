package com.aigc.platform.agent;

import com.aigc.platform.account.SystemApiConfigService;
import com.aigc.platform.account.SystemApiSlots;
import com.aigc.platform.shared.common.BusinessException;
import com.aigc.platform.shared.context.UserContext;
import com.aigc.platform.shared.storage.AssetStorage;
import com.aigc.platform.workshop.Asset;
import com.aigc.platform.workshop.AssetRepository;
import com.aigc.platform.workshop.WorkspaceNode;
import com.aigc.platform.workshop.WorkspaceNodeController;
import com.aigc.platform.workshop.WorkspaceNodeService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.InetAddress;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 零积分视觉参考检索、代理缓存、用户上传与项目设定文档沉淀服务
 *
 * 图源优先级：
 * 1. 平台自有资产库（Asset.Scope.LIBRARY 语义/标签匹配，0 外网耗时、无版权风险）
 * 2. 管理后台配置槽位（visual_search：支持 Serper Google Images / Pexels / Unsplash）
 * 3. 内置零门槛必应图片检索（cn.bing.com/images/async，国内直连免 Key 开箱即用）
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class VisualReferenceSearchService {

    private static final String USER_AGENT =
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    private static final int MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10MB
    private static final int MAX_PROXY_CACHE_ENTRIES = 2400;
    private static final int MAX_PREVIEW_BYTES_CACHE = 120;
    private static final int MAX_CACHED_PREVIEW_BYTES = 700 * 1024;
    private static final Duration PROXY_TTL = Duration.ofHours(4);
    private static final DateTimeFormatter DOC_TIME_FMT = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm");

    /** 过滤明显带水印图库域名与非照片/无关壁纸/电商服装商品/布料色卡源 */
    private static final List<String> BLOCKED_HOST_SNIPPETS = List.of(
            "shutterstock.", "gettyimages.", "istockphoto.", "alamy.", "123rf.",
            "dreamstime.", "depositphotos.", "vecteezy.", "vcg.com", "58pic.com",
            "nipic.com", "veer.com", "quanjing.com", "hellorf.com", "699pic.com",
            "ibaotu.com", "tukuppt.com", "pikbest.com", "lovepik.com", "pngtree.com",
            "ebayimg.com", "livewallpapers.com", "wallpaperaccess.com", "wallpapercave.com",
            "m.media-amazon.com", "images-na.ssl-images-amazon.com", "aliexpress.",
            "alicdn.com/kf/", "etsy.com", "usakilts.com", "walmartimages.com"
    );

    /** 标题/URL 出现以下电商/地图/色卡噪音词时做降权惩罚 */
    private static final List<String> NOISE_KEYWORDS = List.of(
            "tartan", "swatch", "fabric", "costume", "cosplay", "amazon", "buy now",
            "for sale", "postcard", "main-map", "world-map", "interactive map", "walkthrough-map",
            "wallpaper", "clipart", "vector", "png icon"
    );

    /** 高审美概念设计 / 影视 / 摄影域名小幅加权（仅作同分微调，不再包含 wikimedia 避免百科头像误伤） */
    private static final List<String> PREFERRED_HOST_SNIPPETS = List.of(
            "artstation.com", "cdnb.artstation.com", "cdna.artstation.com",
            "behance.net", "pinimg.com", "unsplash.com", "pexels.com",
            "ignimgs.com", "gamerantimages.com"
    );

    /** 生图提示词常见渲染/镜头修饰词：搜索引擎不认这些词，清洗掉以免稀释核心主体 */
    private static final Set<String> PROMPT_FILLER_WORDS = Set.of(
            "cinematic", "movie", "film", "still", "photo", "photography", "photograph",
            "realistic", "photorealistic", "hyperrealistic", "ultra", "detailed", "detail",
            "high", "quality", "masterpiece", "8k", "4k", "hd", "uhd", "raw",
            "lighting", "light", "side", "rim", "backlight", "chiaroscuro", "dramatic",
            "atmosphere", "atmospheric", "moody", "epic", "shot", "frame", "angle",
            "composition", "depth", "field", "bokeh", "grain", "35mm", "lens",
            "muted", "tones", "tone", "color", "palette", "cold", "warm", "blue",
            "style", "aesthetic", "render", "rendered", "octane", "unreal", "engine",
            "the", "and", "with", "for", "from", "into", "of", "in", "on", "at", "by", "a", "an",
            "heavy", "coarse", "very", "deep", "soft", "strong", "subtle", "painterly"
    );

    private static final Set<String> GENERIC_STOP_WORDS = Set.of(
            "cinematic", "movie", "film", "still", "concept", "art", "style", "photo",
            "portrait", "landscape", "image", "realistic", "high", "detail", "detailed",
            "dramatic", "lighting", "scene", "character", "environment", "shot", "frame",
            "the", "and", "with", "for", "from", "into", "dark", "light", "epic", "wallpaper",
            "电影", "电影级", "概念", "参考", "风格", "画面", "场景", "角色", "人物", "氛围", "光影", "质感", "写实"
    );

    private static final Pattern BING_M_ATTR_DOUBLE = Pattern.compile("\\bm=\"(\\{[^\"<>]*?murl[^\"<>]*?\\})\"");
    private static final Pattern BING_M_ATTR_SINGLE = Pattern.compile("\\bm='(\\{[^'<>]*?murl[^'<>]*?\\})'");
    private static final Pattern BING_TH_ID = Pattern.compile("[?&]id=([^&]+)");

    private final AssetRepository assetRepository;
    private final AssetStorage assetStorage;
    private final WorkspaceNodeService workspaceNodeService;
    private final SystemApiConfigService systemApiConfigService;
    private final VisualReferenceVlmService vlmService;
    private final VisualReferenceDraftService draftService;
    private final ObjectMapper objectMapper;

    @Value("${app.visual-ref.mode:draft}")
    private String visualRefMode;

    @Value("${app.visual-search.provider:auto}")
    private String fallbackProvider;

    @Value("${app.visual-search.base-url:https://google.serper.dev/images}")
    private String fallbackBaseUrl;

    @Value("${app.visual-search.api-key:}")
    private String fallbackApiKey;

    @Value("${app.visual-search.bing-enabled:true}")
    private boolean bingEnabled;

    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(6))
            .followRedirects(HttpClient.Redirect.NORMAL)
            .version(HttpClient.Version.HTTP_1_1)
            .build();

    private final ExecutorService searchExecutor = Executors.newFixedThreadPool(6, new ThreadFactory() {
        private final AtomicInteger seq = new AtomicInteger(1);
        @Override
        public Thread newThread(Runnable r) {
            Thread t = new Thread(r, "visual-ref-search-" + seq.getAndIncrement());
            t.setDaemon(true);
            return t;
        }
    });

    /** 仅允许代理本站检索出来的白名单候选图（杜绝任意 URL SSRF 开放代理） */
    private final Map<String, ProxyEntry> proxyRegistry = new ConcurrentHashMap<>();
    private final Map<String, CachedBytes> previewBytesCache = new ConcurrentHashMap<>();

    public record DirectionInput(
            String id,
            String label,
            String summary,
            String searchQuery,
            List<String> visualTags,
            String fallbackQueryZh
    ) {
        public DirectionInput(String id, String label, String summary, String searchQuery, List<String> visualTags) {
            this(id, label, summary, searchQuery, visualTags, "");
        }
    }

    public record CandidateImage(
            String originalUrl,
            String thumbUrl,
            String sourcePageUrl,
            String title,
            String sourceType,    // LIBRARY | SERPER | PEXELS | UNSPLASH | BING
            String sourceLabel,   // 平台图库 | Google图搜 | Pexels | Unsplash | 必应图搜
            String fileRef        // 仅 LIBRARY 时非空
    ) {}

    public record CachedBytes(byte[] bytes, String contentType, Instant cachedAt) {}

    private record ProxyEntry(String originalUrl, String thumbUrl, String referer, Instant createdAt) {}

    public record PersistedRef(String fileRef, String url, String contentType) {}

    public record DocWriteResult(Long docNodeId, String docTitle) {}

    public boolean isDraftMode() {
        return "draft".equalsIgnoreCase(nz(visualRefMode));
    }

    public ExecutorService getDraftExecutor() {
        return searchExecutor;
    }

    /**
     * 渐进式草稿初始占位列表：让前端在 200ms 内先渲染 3 个方向卡与微光骨架，再逐张 SSE 推图
     */
    public List<Map<String, Object>> buildPendingDraftOptions(List<DirectionInput> directions) {
        if (directions == null || directions.isEmpty()) return List.of();
        List<Map<String, Object>> out = new ArrayList<>();
        for (int i = 0; i < directions.size(); i++) {
            DirectionInput dir = directions.get(i);
            Map<String, Object> opt = new LinkedHashMap<>();
            opt.put("id", dir.id() != null && !dir.id().isBlank() ? dir.id() : ("dir-" + (i + 1)));
            opt.put("label", dir.label());
            opt.put("summary", dir.summary());
            opt.put("searchQuery", dir.searchQuery());
            opt.put("fallbackQueryZh", nz(dir.fallbackQueryZh()));
            opt.put("visualTags", dir.visualTags() != null ? dir.visualTags() : List.of());
            opt.put("imageUrl", "");
            opt.put("fileRef", "");
            opt.put("proxyId", "");
            opt.put("originalUrl", "");
            opt.put("thumbUrl", "");
            opt.put("sourceType", "GENERATING");
            opt.put("sourceLabel", "生成草稿中");
            opt.put("imageTitle", dir.label());
            opt.put("generating", true);
            opt.put("error", "");
            out.add(opt);
        }
        return out;
    }

    /**
     * 为单个视觉方向生成 1 张 0 用户积分概念草稿，用于逐张渐进式更新与单槽重试
     */
    public Map<String, Object> generateSingleDraftOption(
            Long projectId,
            DirectionInput dir,
            String aspectHint,
            int pageOffset
    ) {
        Map<String, Object> opt = new LinkedHashMap<>();
        opt.put("id", dir.id() != null && !dir.id().isBlank() ? dir.id() : "dir-1");
        opt.put("label", dir.label());
        opt.put("summary", dir.summary());
        opt.put("searchQuery", dir.searchQuery());
        opt.put("fallbackQueryZh", nz(dir.fallbackQueryZh()));
        opt.put("visualTags", dir.visualTags() != null ? dir.visualTags() : List.of());
        opt.put("proxyId", "");
        opt.put("originalUrl", "");
        opt.put("thumbUrl", "");
        opt.put("generating", false);

        try {
            String prompt = buildDraftPrompt(dir, pageOffset);
            VisualReferenceDraftService.DraftResult draft = draftService.generateDraft(projectId, prompt, aspectHint);
            if (draft != null && !nz(draft.fileRef()).isEmpty()) {
                opt.put("imageUrl", draft.url());
                opt.put("fileRef", draft.fileRef());
                opt.put("sourceType", "DRAFT");
                opt.put("sourceLabel", "概念草稿");
                opt.put("imageTitle", dir.label());
                opt.put("error", "");
                return opt;
            }
            opt.put("imageUrl", "");
            opt.put("fileRef", "");
            opt.put("sourceType", "FAILED");
            opt.put("sourceLabel", "生成失败");
            opt.put("imageTitle", "");
            opt.put("error", "未返回图片");
            return opt;
        } catch (Exception e) {
            log.warn("Visual ref single draft failed for [{}]: {}", dir.label(), e.getMessage());
            opt.put("imageUrl", "");
            opt.put("fileRef", "");
            opt.put("sourceType", "FAILED");
            opt.put("sourceLabel", "生成失败");
            opt.put("imageTitle", "");
            String msg = nz(e.getMessage());
            if (msg.contains("超时")) {
                opt.put("error", "队列忙，可重试");
            } else if (msg.contains("未配置")) {
                opt.put("error", "通道未配置");
            } else {
                opt.put("error", "生成失败");
            }
            return opt;
        }
    }

    /* ==================== 1. 为 2~4 个差异化视觉方向并行检索参考图 ==================== */

    public List<Map<String, Object>> searchForDirections(
            Long projectId,
            List<DirectionInput> directions,
            String aspectHint,
            int pageOffset,
            Set<String> excludeUrls
    ) {
        if (directions == null || directions.isEmpty()) return List.of();

        // 纯草稿生成模式（默认）：直接并行调用 Qwen-Image 1K 生成 3 张 0 用户积分概念草稿，取消搜索引擎路径
        if ("draft".equalsIgnoreCase(nz(visualRefMode))) {
            return generateDraftOptions(projectId, directions, aspectHint, pageOffset);
        }

        Set<String> globalExcludes = ConcurrentHashMap.newKeySet();
        if (excludeUrls != null) {
            for (String u : excludeUrls) {
                if (u != null && !u.isBlank()) globalExcludes.add(u.trim());
            }
        }

        // 预先查一次平台公共资产库图片（避免每个方向重复查库）
        List<Asset> libraryImages = loadLibraryImageAssets();

        // 并行拉取各方向的候选列表（每个方向返回 3~6 张候选，最后按顺序去重分配，保证 3 张图绝不重复）
        List<CompletableFuture<List<CandidateImage>>> futures = new ArrayList<>();
        for (DirectionInput dir : directions) {
            futures.add(CompletableFuture.supplyAsync(() -> {
                try {
                    return searchCandidatesForDirection(dir, aspectHint, pageOffset, libraryImages, globalExcludes);
                } catch (Exception e) {
                    log.warn("Visual ref search failed for [{}]: {}", dir.label(), e.getMessage());
                    return List.of();
                }
            }, searchExecutor));
        }

        // 并行拉取各方向的候选列表（含 VLM 拼图验货，适当放宽等待超时到 22s）
        List<List<CandidateImage>> allCandidates = new ArrayList<>();
        for (CompletableFuture<List<CandidateImage>> f : futures) {
            try {
                allCandidates.add(f.get(22, TimeUnit.SECONDS));
            } catch (Exception e) {
                log.warn("Visual ref search timed out or failed: {}", e.getMessage());
                allCandidates.add(List.of());
            }
        }

        List<Map<String, Object>> resultOptions = new ArrayList<>();
        Set<String> pickedDedup = new HashSet<>(globalExcludes);

        for (int i = 0; i < directions.size(); i++) {
            DirectionInput dir = directions.get(i);
            List<CandidateImage> cands = i < allCandidates.size() ? allCandidates.get(i) : List.of();
            CandidateImage chosen = null;
            for (CandidateImage c : cands) {
                String dedupKey = dedupKey(c);
                if (!dedupKey.isEmpty() && !pickedDedup.contains(dedupKey)) {
                    chosen = c;
                    pickedDedup.add(dedupKey);
                    break;
                }
            }
            if (chosen == null && !cands.isEmpty()) {
                chosen = cands.get(0);
            }

            Map<String, Object> opt = new LinkedHashMap<>();
            opt.put("id", dir.id() != null && !dir.id().isBlank() ? dir.id() : ("dir-" + (i + 1)));
            opt.put("label", dir.label());
            opt.put("summary", dir.summary());
            opt.put("searchQuery", dir.searchQuery());
            opt.put("fallbackQueryZh", nz(dir.fallbackQueryZh()));
            opt.put("visualTags", dir.visualTags() != null ? dir.visualTags() : List.of());

            if (chosen != null) {
                if ("LIBRARY".equals(chosen.sourceType()) && chosen.fileRef() != null && !chosen.fileRef().isBlank()) {
                    opt.put("imageUrl", "/api/files/" + chosen.fileRef());
                    opt.put("fileRef", chosen.fileRef());
                    opt.put("proxyId", "");
                    opt.put("originalUrl", "");
                    opt.put("thumbUrl", "");
                } else {
                    String pid = registerProxy(chosen.originalUrl(), chosen.thumbUrl(), chosen.sourcePageUrl());
                    opt.put("imageUrl", "/api/workshop/projects/" + projectId + "/agent/visual-ref/proxy?pid=" + pid);
                    opt.put("fileRef", "");
                    opt.put("proxyId", pid);
                    opt.put("originalUrl", nz(chosen.originalUrl()));
                    opt.put("thumbUrl", nz(chosen.thumbUrl()));
                }
                opt.put("sourceType", chosen.sourceType());
                opt.put("sourceLabel", chosen.sourceLabel());
                opt.put("imageTitle", nz(chosen.title()));
            } else {
                opt.put("imageUrl", "");
                opt.put("fileRef", "");
                opt.put("proxyId", "");
                opt.put("originalUrl", "");
                opt.put("thumbUrl", "");
                opt.put("sourceType", "NONE");
                opt.put("sourceLabel", "暂未匹配到图片");
                opt.put("imageTitle", "");
            }
            resultOptions.add(opt);
        }

        return resultOptions;
    }

    /**
     * 纯概念草稿模式：并行调用优云 Qwen-Image（1K，0 用户积分）为 3 个差异化方向生成专属视觉示意图
     */
    private List<Map<String, Object>> generateDraftOptions(
            Long projectId,
            List<DirectionInput> directions,
            String aspectHint,
            int pageOffset
    ) {
        List<CompletableFuture<VisualReferenceDraftService.DraftResult>> futures = new ArrayList<>();
        for (DirectionInput dir : directions) {
            String prompt = buildDraftPrompt(dir, pageOffset);
            futures.add(CompletableFuture.supplyAsync(() -> {
                try {
                    return draftService.generateDraft(projectId, prompt, aspectHint);
                } catch (Exception e) {
                    log.warn("Visual ref draft generation failed for [{}]: {}", dir.label(), e.getMessage());
                    return null;
                }
            }, searchExecutor));
        }

        List<Map<String, Object>> out = new ArrayList<>();
        for (int i = 0; i < directions.size(); i++) {
            DirectionInput dir = directions.get(i);
            VisualReferenceDraftService.DraftResult draft = null;
            try {
                draft = futures.get(i).get(115, TimeUnit.SECONDS);
            } catch (Exception e) {
                log.warn("Visual ref draft timed out for [{}]: {}", dir.label(), e.getMessage());
            }

            Map<String, Object> opt = new LinkedHashMap<>();
            opt.put("id", dir.id() != null && !dir.id().isBlank() ? dir.id() : ("dir-" + (i + 1)));
            opt.put("label", dir.label());
            opt.put("summary", dir.summary());
            opt.put("searchQuery", dir.searchQuery());
            opt.put("fallbackQueryZh", nz(dir.fallbackQueryZh()));
            opt.put("visualTags", dir.visualTags() != null ? dir.visualTags() : List.of());

            if (draft != null && !nz(draft.fileRef()).isEmpty()) {
                opt.put("imageUrl", draft.url());
                opt.put("fileRef", draft.fileRef());
                opt.put("proxyId", "");
                opt.put("originalUrl", "");
                opt.put("thumbUrl", "");
                opt.put("sourceType", "DRAFT");
                opt.put("sourceLabel", "概念草稿");
                opt.put("imageTitle", dir.label());
            } else {
                opt.put("imageUrl", "");
                opt.put("fileRef", "");
                opt.put("proxyId", "");
                opt.put("originalUrl", "");
                opt.put("thumbUrl", "");
                opt.put("sourceType", "NONE");
                opt.put("sourceLabel", "草稿生成失败");
                opt.put("imageTitle", "");
            }
            out.add(opt);
        }
        return out;
    }

    static String buildDraftPrompt(DirectionInput dir, int pageOffset) {
        StringBuilder sb = new StringBuilder();
        String summary = nz(dir.summary());
        String label = nz(dir.label());
        String query = nz(dir.searchQuery());

        if (!summary.isEmpty()) {
            if (!label.isEmpty() && !summary.contains(label)) {
                sb.append(label).append("，");
            }
            sb.append(summary);
        } else if (!query.isEmpty()) {
            sb.append(query);
        } else {
            sb.append(label);
        }

        if (dir.visualTags() != null && !dir.visualTags().isEmpty()) {
            sb.append("。核心视觉要素：").append(String.join("、", dir.visualTags()));
        }

        if (pageOffset > 0) {
            String[] variants = {
                    "不同角度构图与光影变体",
                    "中近景细节特写构图变体",
                    "更具戏剧张力的侧逆光构图变体"
            };
            sb.append("。").append(variants[(pageOffset - 1) % variants.length]);
        }

        sb.append("。单画面电影概念设定图，无文字、无水印、无多格拼贴。");
        return sb.toString();
    }

    private List<CandidateImage> searchCandidatesForDirection(
            DirectionInput dir,
            String aspectHint,
            int pageOffset,
            List<Asset> libraryImages,
            Set<String> excludes
    ) {
        List<CandidateImage> out = new ArrayList<>();

        // 1. 优先检索平台自有资产库（仅第一页或精准命中时放前面）
        if (!libraryImages.isEmpty()) {
            List<CandidateImage> libHits = matchLibraryAssets(dir, libraryImages, excludes);
            if (pageOffset == 0 && !libHits.isEmpty()) {
                out.addAll(libHits);
            }
        }

        String rawQuery = nz(dir.searchQuery());
        if (rawQuery.isEmpty()) {
            rawQuery = nz(dir.label());
        }
        // 第一档优化：自动把 Agent 可能写长的生图提示词清洗为 3–6 个高信息密度检索短词
        String query = sanitizeSearchQuery(rawQuery);
        Set<String> coreTerms = extractCoreEntityTerms(query, dir);

        // 2. 若管理员在系统配置或 application.yml 配置了外部搜索 API（Serper / Pexels / Unsplash），优先使用
        SearchConfig cfg = resolveSearchConfig();
        if (cfg.hasApiKey()) {
            try {
                List<CandidateImage> apiHits = switch (cfg.provider()) {
                    case "pexels" -> searchPexels(cfg, query, aspectHint, pageOffset, excludes);
                    case "unsplash" -> searchUnsplash(cfg, query, aspectHint, pageOffset, excludes);
                    default -> searchSerper(cfg, query, pageOffset, excludes);
                };
                out.addAll(rankByRelevance(apiHits, coreTerms));
            } catch (Exception e) {
                log.warn("Configured visual search API [{}] failed, falling back: {}", cfg.provider(), e.getMessage());
            }
        }

        // 3. 兜底：内置零门槛必应图片检索（免 Key、国内直连；不再施加过严的 aspect-tall/wide 硬过滤）
        if (out.size() < 3 && bingEnabled) {
            try {
                List<CandidateImage> bingHits = searchBingImages(query, pageOffset, excludes);
                List<CandidateImage> ranked = rankByRelevance(bingHits, coreTerms);

                // 若英文结果里连 1 条命中核心词的都没有，尝试用中文短词二次检索补充
                boolean hasStrongHit = !ranked.isEmpty() && computeRelevanceScore(ranked.get(0), coreTerms) > 0;
                String zhFallback = !nz(dir.fallbackQueryZh()).isEmpty()
                        ? nz(dir.fallbackQueryZh())
                        : buildChineseFallbackQuery(dir);
                if (!hasStrongHit && !zhFallback.isEmpty() && !zhFallback.equals(query)) {
                    List<CandidateImage> zhHits = searchBingImages(zhFallback, pageOffset, excludes);
                    Set<String> zhTerms = extractCoreEntityTerms(zhFallback, dir);
                    List<CandidateImage> zhRanked = rankByRelevance(zhHits, zhTerms);
                    if (!zhRanked.isEmpty()) {
                        out.addAll(zhRanked);
                    }
                }
                out.addAll(ranked);
            } catch (Exception e) {
                log.warn("Bing image search failed for [{}]: {}", query, e.getMessage());
            }
        }

        // 4. 第二档优化：对前 6 张网络候选图拼成 1 张联络表交由 VLM「看图验货」，把最贴合描述的图置顶
        if (out.size() >= 2 && !"LIBRARY".equals(out.get(0).sourceType())) {
            out = rerankWithVlmContactSheet(dir, out);
        }

        return out;
    }

    private List<CandidateImage> rerankWithVlmContactSheet(DirectionInput dir, List<CandidateImage> candidates) {
        int inspectCount = Math.min(6, candidates.size());
        List<CandidateImage> slice = candidates.subList(0, inspectCount);

        // 并行拉取前 6 张高速缩略图（cn.bing.com/th 单张约 120ms）
        List<CompletableFuture<byte[]>> thumbFutures = new ArrayList<>(inspectCount);
        for (CandidateImage c : slice) {
            thumbFutures.add(CompletableFuture.supplyAsync(() -> {
                if ("LIBRARY".equals(c.sourceType()) && !nz(c.fileRef()).isEmpty()) {
                    return readStoredImageBytes(c.fileRef());
                }
                String url = !nz(c.thumbUrl()).isEmpty() ? c.thumbUrl() : c.originalUrl();
                if (nz(url).isEmpty()) return null;
                try {
                    return downloadExternalImage(url, c.sourcePageUrl(), 4).bytes();
                } catch (Exception e) {
                    return null;
                }
            }, searchExecutor));
        }

        List<CandidateImage> validCands = new ArrayList<>();
        List<byte[]> validBytes = new ArrayList<>();
        for (int i = 0; i < inspectCount; i++) {
            try {
                byte[] b = thumbFutures.get(i).get(5, TimeUnit.SECONDS);
                if (b != null && b.length >= 256) {
                    validCands.add(slice.get(i));
                    validBytes.add(b);
                }
            } catch (Exception ignored) {}
        }

        if (validBytes.size() < 2) return candidates;

        Optional<VisualReferenceVlmService.VisionSelection> picked =
                vlmService.selectBestCandidate(dir.label(), dir.summary(), validBytes);
        if (picked.isEmpty()) return candidates;

        int winIdx = picked.get().bestIndex();
        if (winIdx < 0 || winIdx >= validCands.size()) return candidates;
        CandidateImage winner = validCands.get(winIdx);

        List<CandidateImage> reordered = new ArrayList<>(candidates.size());
        reordered.add(winner);
        for (CandidateImage c : candidates) {
            if (c != winner) reordered.add(c);
        }
        return reordered;
    }

    /**
     * 读取已持久化在 AssetStorage 中的图片字节（供 VLM 反推特征用）
     */
    public byte[] readStoredImageBytes(String fileRef) {
        if (nz(fileRef).isEmpty() || !assetStorage.exists(fileRef)) return null;
        try (InputStream in = assetStorage.get(fileRef); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buf = new byte[8192];
            int total = 0;
            int n;
            while ((n = in.read(buf)) != -1) {
                total += n;
                if (total > MAX_IMAGE_BYTES) return null;
                out.write(buf, 0, n);
            }
            return out.toByteArray();
        } catch (Exception e) {
            return null;
        }
    }

    /* ==================== 2. 平台资产库检索 ==================== */

    private List<Asset> loadLibraryImageAssets() {
        try {
            Long currentUid = UserContext.get();
            List<Asset> all = assetRepository.findByScope(Asset.Scope.LIBRARY);
            List<Asset> images = new ArrayList<>();
            for (Asset a : all) {
                if (a.getOwnerId() != null && !Objects.equals(a.getOwnerId(), currentUid)) {
                    continue;
                }
                String ref = nz(a.getFileRef());
                if (ref.isEmpty() || ref.startsWith("mock:") || ref.startsWith("http")) continue;
                String ct = nz(a.getContentType()).toLowerCase(Locale.ROOT);
                String lowRef = ref.toLowerCase(Locale.ROOT);
                boolean isImg = ct.startsWith("image/")
                        || lowRef.endsWith(".png") || lowRef.endsWith(".jpg")
                        || lowRef.endsWith(".jpeg") || lowRef.endsWith(".webp");
                if (isImg && assetStorage.exists(ref)) {
                    images.add(a);
                }
            }
            return images;
        } catch (Exception e) {
            log.debug("Load library assets skipped: {}", e.getMessage());
            return List.of();
        }
    }

    private List<CandidateImage> matchLibraryAssets(DirectionInput dir, List<Asset> libraryImages, Set<String> excludes) {
        Set<String> tokens = extractSearchTokens(dir);
        if (tokens.isEmpty()) return List.of();

        record Scored(Asset asset, int score) {}
        List<Scored> scored = new ArrayList<>();
        for (Asset a : libraryImages) {
            if (excludes.contains(a.getFileRef())) continue;
            String haystack = (nz(a.getName()) + " " + nz(a.getTags())).toLowerCase(Locale.ROOT);
            int score = 0;
            for (String tok : tokens) {
                if (haystack.contains(tok)) {
                    score += tok.length() >= 4 ? 2 : 1;
                }
            }
            if (score >= 2) {
                scored.add(new Scored(a, score));
            }
        }
        scored.sort((x, y) -> Integer.compare(y.score(), x.score()));
        List<CandidateImage> out = new ArrayList<>();
        for (int i = 0; i < Math.min(3, scored.size()); i++) {
            Asset a = scored.get(i).asset();
            out.add(new CandidateImage(
                    "", "", "",
                    nz(a.getName()),
                    "LIBRARY", "平台图库",
                    a.getFileRef()
            ));
        }
        return out;
    }

    private Set<String> extractSearchTokens(DirectionInput dir) {
        Set<String> tokens = new LinkedHashSet<>();
        List<String> sources = new ArrayList<>();
        if (dir.visualTags() != null) sources.addAll(dir.visualTags());
        if (dir.label() != null) sources.add(dir.label());
        if (dir.searchQuery() != null) sources.add(dir.searchQuery());

        for (String src : sources) {
            if (src == null) continue;
            for (String part : src.toLowerCase(Locale.ROOT).split("[\\s,，、·/|()（）]+")) {
                String p = part.trim();
                if (p.length() < 2) continue;
                if (p.matches("^[a-z0-9-]+$") && p.length() < 3) continue;
                if (GENERIC_STOP_WORDS.contains(p)) continue;
                tokens.add(p);
            }
        }
        return tokens;
    }

    /* ==================== 3. 外部搜索 API（Serper / Pexels / Unsplash） ==================== */

    private record SearchConfig(String provider, String baseUrl, String apiKey) {
        boolean hasApiKey() {
            return apiKey != null && !apiKey.isBlank();
        }
    }

    private SearchConfig resolveSearchConfig() {
        Optional<SystemApiConfigService.RuntimeCredential> dbCred =
                systemApiConfigService.resolve(SystemApiSlots.VISUAL_SEARCH);
        String baseUrl = fallbackBaseUrl;
        String apiKey = fallbackApiKey;
        String provider = fallbackProvider;

        if (dbCred.isPresent()) {
            SystemApiConfigService.RuntimeCredential c = dbCred.get();
            if (!nz(c.baseUrl()).isEmpty()) baseUrl = c.baseUrl().trim();
            if (!nz(c.apiKey()).isEmpty()) apiKey = c.apiKey().trim();
            if (!nz(c.modelId()).isEmpty()) provider = c.modelId().trim();
        }

        String detected = detectProvider(provider, baseUrl);
        return new SearchConfig(detected, nz(baseUrl), nz(apiKey));
    }

    public static String detectProvider(String modelOrProvider, String baseUrl) {
        String p = nz(modelOrProvider).toLowerCase(Locale.ROOT);
        String u = nz(baseUrl).toLowerCase(Locale.ROOT);
        if (p.contains("pexels") || u.contains("pexels.com")) return "pexels";
        if (p.contains("unsplash") || u.contains("unsplash.com")) return "unsplash";
        return "serper";
    }

    private List<CandidateImage> searchSerper(SearchConfig cfg, String query, int pageOffset, Set<String> excludes) throws Exception {
        String endpoint = cfg.baseUrl().isEmpty() ? "https://google.serper.dev/images" : cfg.baseUrl();
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("q", query);
        body.put("num", 12);
        if (pageOffset > 0) body.put("page", pageOffset + 1);

        HttpRequest req = HttpRequest.newBuilder()
                .uri(URI.create(endpoint))
                .timeout(Duration.ofSeconds(8))
                .header("X-API-KEY", cfg.apiKey())
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(body), StandardCharsets.UTF_8))
                .build();

        HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        if (resp.statusCode() < 200 || resp.statusCode() >= 300) {
            throw new IllegalStateException("Serper HTTP " + resp.statusCode());
        }
        JsonNode images = objectMapper.readTree(resp.body()).path("images");
        if (!images.isArray()) return List.of();

        List<CandidateImage> raw = new ArrayList<>();
        for (JsonNode img : images) {
            String murl = img.path("imageUrl").asText("").trim();
            String turl = img.path("thumbnailUrl").asText("").trim();
            String purl = img.path("link").asText("").trim();
            String title = img.path("title").asText("").trim();
            if (!isAcceptableImageUrl(murl, turl, excludes)) continue;
            raw.add(new CandidateImage(murl, turl.isEmpty() ? murl : turl, purl, title, "SERPER", "全网图搜", ""));
        }
        return raw;
    }

    private List<CandidateImage> searchPexels(SearchConfig cfg, String query, String aspectHint, int pageOffset, Set<String> excludes) throws Exception {
        String base = cfg.baseUrl().isEmpty() ? "https://api.pexels.com/v1/search" : stripTrailingSlash(cfg.baseUrl());
        StringBuilder url = new StringBuilder(base)
                .append("?query=").append(URLEncoder.encode(query, StandardCharsets.UTF_8))
                .append("&per_page=12&page=").append(pageOffset + 1);
        if ("portrait".equalsIgnoreCase(aspectHint)) url.append("&orientation=portrait");
        else if ("landscape".equalsIgnoreCase(aspectHint)) url.append("&orientation=landscape");
        else if ("square".equalsIgnoreCase(aspectHint)) url.append("&orientation=square");

        HttpRequest req = HttpRequest.newBuilder()
                .uri(URI.create(url.toString()))
                .timeout(Duration.ofSeconds(8))
                .header("Authorization", cfg.apiKey())
                .GET()
                .build();

        HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        if (resp.statusCode() < 200 || resp.statusCode() >= 300) {
            throw new IllegalStateException("Pexels HTTP " + resp.statusCode());
        }
        JsonNode photos = objectMapper.readTree(resp.body()).path("photos");
        if (!photos.isArray()) return List.of();

        List<CandidateImage> out = new ArrayList<>();
        for (JsonNode p : photos) {
            String orig = p.path("src").path("large").asText(p.path("src").path("original").asText("")).trim();
            String thumb = p.path("src").path("medium").asText(orig).trim();
            String purl = p.path("url").asText("").trim();
            String alt = p.path("alt").asText("").trim();
            if (!isAcceptableImageUrl(orig, thumb, excludes)) continue;
            out.add(new CandidateImage(orig, thumb, purl, alt, "PEXELS", "Pexels 图库", ""));
        }
        return out;
    }

    private List<CandidateImage> searchUnsplash(SearchConfig cfg, String query, String aspectHint, int pageOffset, Set<String> excludes) throws Exception {
        String base = cfg.baseUrl().isEmpty() ? "https://api.unsplash.com/search/photos" : stripTrailingSlash(cfg.baseUrl());
        StringBuilder url = new StringBuilder(base)
                .append("?query=").append(URLEncoder.encode(query, StandardCharsets.UTF_8))
                .append("&per_page=12&page=").append(pageOffset + 1);
        if ("portrait".equalsIgnoreCase(aspectHint)) url.append("&orientation=portrait");
        else if ("landscape".equalsIgnoreCase(aspectHint)) url.append("&orientation=landscape");
        else if ("square".equalsIgnoreCase(aspectHint)) url.append("&orientation=squarish");

        HttpRequest req = HttpRequest.newBuilder()
                .uri(URI.create(url.toString()))
                .timeout(Duration.ofSeconds(8))
                .header("Authorization", "Client-ID " + cfg.apiKey())
                .GET()
                .build();

        HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        if (resp.statusCode() < 200 || resp.statusCode() >= 300) {
            throw new IllegalStateException("Unsplash HTTP " + resp.statusCode());
        }
        JsonNode results = objectMapper.readTree(resp.body()).path("results");
        if (!results.isArray()) return List.of();

        List<CandidateImage> out = new ArrayList<>();
        for (JsonNode r : results) {
            String orig = r.path("urls").path("regular").asText("").trim();
            String thumb = r.path("urls").path("small").asText(orig).trim();
            String purl = r.path("links").path("html").asText("").trim();
            String alt = r.path("alt_description").asText(r.path("description").asText("")).trim();
            if (!isAcceptableImageUrl(orig, thumb, excludes)) continue;
            out.add(new CandidateImage(orig, thumb, purl, alt, "UNSPLASH", "Unsplash 图库", ""));
        }
        return out;
    }

    /* ==================== 4. 内置零门槛必应图片检索 ==================== */

    private List<CandidateImage> searchBingImages(String query, int pageOffset, Set<String> excludes) throws Exception {
        int first = 1 + Math.max(0, pageOffset) * 10;
        StringBuilder url = new StringBuilder("https://cn.bing.com/images/async?q=")
                .append(URLEncoder.encode(query, StandardCharsets.UTF_8))
                .append("&first=").append(first)
                .append("&count=24&adlt=moderate&mmasync=1");

        // 仅过滤极小尺寸图标，不再加 aspect-tall/wide 硬过滤以免砍掉高相关影视剧照与概念原画
        url.append("&qft=").append(URLEncoder.encode("+filterui:imagesize-medium", StandardCharsets.UTF_8));

        HttpRequest req = HttpRequest.newBuilder()
                .uri(URI.create(url.toString()))
                .timeout(Duration.ofSeconds(7))
                .header("User-Agent", USER_AGENT)
                .header("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8")
                .header("Accept-Language", "zh-CN,zh;q=0.9,en;q=0.8")
                .GET()
                .build();

        HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        if (resp.statusCode() < 200 || resp.statusCode() >= 300) {
            log.warn("Bing image search HTTP {}", resp.statusCode());
            return List.of();
        }
        String html = resp.body();
        if (html == null || html.isBlank()) return List.of();

        List<CandidateImage> raw = new ArrayList<>();
        Set<String> localSeen = new HashSet<>();
        extractBingCandidates(html, BING_M_ATTR_DOUBLE, excludes, localSeen, raw);
        if (raw.isEmpty()) {
            extractBingCandidates(html, BING_M_ATTR_SINGLE, excludes, localSeen, raw);
        }
        return raw;
    }

    private void extractBingCandidates(
            String html,
            Pattern pattern,
            Set<String> excludes,
            Set<String> localSeen,
            List<CandidateImage> out
    ) {
        Matcher m = pattern.matcher(html);
        while (m.find() && out.size() < 16) {
            String rawJson = unescapeHtml(m.group(1));
            try {
                JsonNode node = objectMapper.readTree(rawJson);
                String murl = node.path("murl").asText("").trim();
                String turl = normalizeBingThumbUrl(node.path("turl").asText("").trim());
                String purl = node.path("purl").asText("").trim();
                String title = node.path("t").asText("").trim();
                if (!isAcceptableImageUrl(murl, turl, excludes)) continue;
                if (!localSeen.add(murl)) continue;
                out.add(new CandidateImage(
                        murl,
                        turl.isEmpty() ? murl : turl,
                        purl,
                        title,
                        "BING",
                        "网络参考",
                        ""
                ));
            } catch (Exception ignored) {
                // 跳过单条畸形元数据
            }
        }
    }

    private boolean isAcceptableImageUrl(String murl, String turl, Set<String> excludes) {
        String primary = !nz(murl).isEmpty() ? murl : nz(turl);
        if (primary.isEmpty()) return false;
        String low = primary.toLowerCase(Locale.ROOT);
        if (!low.startsWith("http://") && !low.startsWith("https://")) return false;
        if (low.endsWith(".svg") || low.contains(".svg?") || low.endsWith(".gif") || low.endsWith(".ico")) {
            return false;
        }
        // 过滤 Wiki 极小缩略图（如 185px / 268px icon）
        if (low.contains("scale-to-width-down/1") || low.contains("scale-to-width-down/2")) {
            return false;
        }
        if (excludes != null && (excludes.contains(murl) || (!nz(turl).isEmpty() && excludes.contains(turl)))) {
            return false;
        }
        for (String blocked : BLOCKED_HOST_SNIPPETS) {
            if (low.contains(blocked)) return false;
        }
        return true;
    }

    /**
     * 将海外易被重置的 Bing 缩略图域名（ts*.mm.bing.net / tse*.mm.bing.net）
     * 规范化为国内直连高可用的 cn.bing.com/th 高清地址，大幅降低 403 与 TLS 超时率。
     */
    static String normalizeBingThumbUrl(String rawTurl) {
        String u = nz(rawTurl);
        if (u.isEmpty()) return "";
        String low = u.toLowerCase(Locale.ROOT);
        if (low.contains("mm.bing.net/th")) {
            Matcher idMatcher = BING_TH_ID.matcher(u);
            if (idMatcher.find()) {
                return "https://cn.bing.com/th?id=" + idMatcher.group(1) + "&w=960&rs=1&pid=ImgDetMain";
            }
        }
        return u;
    }

    /**
     * 将 Agent 可能写得过长的「生图提示词」自动清洗压缩为 3–6 个高信息密度搜索引擎短词，
     * 防止 15–20 词长句触发搜索引擎松散 OR 召回导致文不对图。
     */
    static String sanitizeSearchQuery(String raw) {
        String s = nz(raw).replaceAll("[,，。；;|/()（）\\[\\]\"]+", " ").replaceAll("\\s+", " ").trim();
        if (s.isEmpty()) return "";
        // 中文为主的短语直接保留前 22 字
        boolean hasCjk = s.codePoints().anyMatch(cp -> cp >= 0x4E00 && cp <= 0x9FFF);
        if (hasCjk) {
            return s.length() > 24 ? s.substring(0, 24).trim() : s;
        }
        String[] parts = s.split("\\s+");
        if (parts.length <= 6) {
            return s;
        }
        List<String> kept = new ArrayList<>();
        for (String p : parts) {
            String low = p.toLowerCase(Locale.ROOT);
            if (low.length() < 2) continue;
            if (PROMPT_FILLER_WORDS.contains(low)) continue;
            if (!kept.contains(p)) kept.add(p);
            if (kept.size() >= 6) break;
        }
        if (kept.size() < 2) {
            // 全是修饰词时退回取前 5 个原词
            return String.join(" ", Arrays.copyOf(parts, Math.min(5, parts.length)));
        }
        return String.join(" ", kept);
    }

    private Set<String> extractCoreEntityTerms(String sanitizedQuery, DirectionInput dir) {
        Set<String> terms = new LinkedHashSet<>();
        for (String part : nz(sanitizedQuery).toLowerCase(Locale.ROOT).split("[\\s,，、·/|()（）]+")) {
            String p = part.trim();
            if (p.length() < 2) continue;
            if (p.matches("^[a-z0-9-]+$") && p.length() < 3) continue;
            if (GENERIC_STOP_WORDS.contains(p) || PROMPT_FILLER_WORDS.contains(p)) continue;
            terms.add(p);
        }
        if (dir.visualTags() != null) {
            for (String tag : dir.visualTags()) {
                for (String part : nz(tag).toLowerCase(Locale.ROOT).split("[\\s,，、·/|()（）]+")) {
                    String p = part.trim();
                    if (p.length() < 2) continue;
                    if (p.matches("^[a-z0-9-]+$") && p.length() < 3) continue;
                    if (GENERIC_STOP_WORDS.contains(p) || PROMPT_FILLER_WORDS.contains(p)) continue;
                    terms.add(p);
                }
            }
        }
        return terms;
    }

    private String buildChineseFallbackQuery(DirectionInput dir) {
        StringBuilder sb = new StringBuilder();
        if (!nz(dir.label()).isEmpty()) sb.append(dir.label().trim());
        if (dir.visualTags() != null) {
            int added = 0;
            for (String t : dir.visualTags()) {
                String clean = nz(t);
                boolean hasCjk = clean.codePoints().anyMatch(cp -> cp >= 0x4E00 && cp <= 0x9FFF);
                if (hasCjk && !sb.toString().contains(clean)) {
                    if (sb.length() > 0) sb.append(" ");
                    sb.append(clean);
                    if (++added >= 2) break;
                }
            }
        }
        String res = sb.toString().trim();
        return res.length() > 20 ? res.substring(0, 20).trim() : res;
    }

    /**
     * 按核心实体词在图片标题 + URL 中的命中率重排，并淘汰明显跑偏的 0 命中结果（如星爵/恐怖壁纸）
     */
    List<CandidateImage> rankByRelevance(List<CandidateImage> list, Set<String> coreTerms) {
        if (list == null || list.isEmpty()) return List.of();
        record Scored(CandidateImage item, int rel, int domainBonus, int origIdx) {}
        List<Scored> scored = new ArrayList<>(list.size());
        boolean anyPositive = false;
        for (int i = 0; i < list.size(); i++) {
            CandidateImage c = list.get(i);
            int rel = computeRelevanceScore(c, coreTerms);
            if (rel > 0) anyPositive = true;
            scored.add(new Scored(c, rel, domainBonus(c), i));
        }
        List<Scored> filtered = new ArrayList<>();
        for (Scored s : scored) {
            // 只要有命中核心词的候选，就直接淘汰 0 命中的跑偏图
            if (anyPositive && s.rel() == 0) continue;
            filtered.add(s);
        }
        filtered.sort((a, b) -> {
            int scoreA = a.rel() * 10 + a.domainBonus() - a.origIdx();
            int scoreB = b.rel() * 10 + b.domainBonus() - b.origIdx();
            return Integer.compare(scoreB, scoreA);
        });
        List<CandidateImage> out = new ArrayList<>(filtered.size());
        for (Scored s : filtered) out.add(s.item());
        return out;
    }

    int computeRelevanceScore(CandidateImage c, Set<String> coreTerms) {
        if (coreTerms == null || coreTerms.isEmpty()) return 1;
        String title = nz(c.title()).toLowerCase(Locale.ROOT);
        String urlText = (nz(c.originalUrl()) + " " + nz(c.sourcePageUrl())).toLowerCase(Locale.ROOT);
        String combined = title + " " + urlText;
        int score = 0;
        for (String term : coreTerms) {
            if (title.contains(term)) {
                score += 2;
            } else if (urlText.contains(term)) {
                score += 1;
            }
        }
        // 电商服装/布料色卡/2D 地图等噪音降权
        for (String noise : NOISE_KEYWORDS) {
            if (combined.contains(noise)) {
                score -= 3;
            }
        }
        return Math.max(0, score);
    }

    private int domainBonus(CandidateImage c) {
        int bonus = 0;
        String low = nz(c.originalUrl()).toLowerCase(Locale.ROOT);
        String page = nz(c.sourcePageUrl()).toLowerCase(Locale.ROOT);
        for (String pref : PREFERRED_HOST_SNIPPETS) {
            if (low.contains(pref) || page.contains(pref)) {
                bonus += 2;
                break;
            }
        }
        if (nz(c.thumbUrl()).contains("cn.bing.com/th")) {
            bonus += 1;
        }
        return bonus;
    }

    /* ==================== 5. 安全防盗链图片代理（白名单 proxyId） ==================== */

    public String registerProxy(String originalUrl, String thumbUrl, String referer) {
        cleanupExpiredProxies();
        String pid = UUID.randomUUID().toString().replace("-", "").substring(0, 16);
        proxyRegistry.put(pid, new ProxyEntry(nz(originalUrl), nz(thumbUrl), nz(referer), Instant.now()));
        return pid;
    }

    public CachedBytes fetchProxiedPreview(String proxyId, boolean preferOriginal) {
        if (proxyId == null || proxyId.isBlank()) {
            throw new BusinessException("INVALID_PROXY", "无效的图片代理标识");
        }
        ProxyEntry entry = proxyRegistry.get(proxyId.trim());
        if (entry == null || Instant.now().isAfter(entry.createdAt().plus(PROXY_TTL))) {
            throw new BusinessException("PROXY_EXPIRED", "参考图预览已过期，请点击「换一批」刷新");
        }

        String cacheKey = proxyId + (preferOriginal ? ":orig" : ":thumb");
        CachedBytes cached = previewBytesCache.get(cacheKey);
        if (cached != null) return cached;

        // 列表预览优先走缩略图（CDN 快、不 403），灯箱或持久化优先原图
        String first = preferOriginal ? entry.originalUrl() : (!entry.thumbUrl().isEmpty() ? entry.thumbUrl() : entry.originalUrl());
        String second = preferOriginal ? entry.thumbUrl() : entry.originalUrl();

        CachedBytes fetched = downloadWithFallback(first, second, entry.referer());
        if (fetched.bytes().length <= MAX_CACHED_PREVIEW_BYTES) {
            if (previewBytesCache.size() >= MAX_PREVIEW_BYTES_CACHE) {
                previewBytesCache.clear();
            }
            previewBytesCache.put(cacheKey, fetched);
        }
        return fetched;
    }

    /* ==================== 6. 确认选中时永久缓存到项目存储 / 用户上传 ==================== */

    /**
     * 将选中的外部参考图永久转存到 AssetStorage（project/{projectId}/...），
     * 保证对话历史、项目设定文档以及后续生图参考永远可用且不依赖外网。
     */
    public PersistedRef persistExternalImage(Long projectId, String originalUrl, String thumbUrl, String proxyId) {
        String primary = nz(originalUrl);
        String fallback = nz(thumbUrl);
        String referer = "";
        if (!nz(proxyId).isEmpty()) {
            ProxyEntry pe = proxyRegistry.get(proxyId.trim());
            if (pe != null) {
                if (primary.isEmpty()) primary = pe.originalUrl();
                if (fallback.isEmpty()) fallback = pe.thumbUrl();
                referer = pe.referer();
            }
        }
        if (primary.isEmpty() && fallback.isEmpty()) {
            throw new BusinessException("IMAGE_EMPTY", "未找到可保存的参考图地址");
        }
        CachedBytes img = downloadWithFallback(primary, fallback, referer);
        String fileRef = assetStorage.put(
                new ByteArrayInputStream(img.bytes()),
                img.contentType(),
                "project",
                String.valueOf(projectId)
        );
        return new PersistedRef(fileRef, "/api/files/" + fileRef, img.contentType());
    }

    /**
     * 用户在图文选型卡内直接上传自己的参考图（仅入项目文件存储，不污染左侧素材目录树）
     */
    public PersistedRef uploadUserReferenceImage(Long projectId, MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new BusinessException("EMPTY_FILE", "请选择要上传的参考图片");
        }
        if (file.getSize() > MAX_IMAGE_BYTES) {
            throw new BusinessException("FILE_TOO_LARGE", "参考图不能超过 10MB");
        }
        try {
            byte[] bytes = file.getBytes();
            String ct = detectImageContentType(file.getContentType(), bytes);
            if (ct == null) {
                throw new BusinessException("INVALID_IMAGE", "仅支持 PNG / JPG / WEBP 格式的参考图片");
            }
            String fileRef = assetStorage.put(
                    new ByteArrayInputStream(bytes),
                    ct,
                    "project",
                    String.valueOf(projectId)
            );
            return new PersistedRef(fileRef, "/api/files/" + fileRef, ct);
        } catch (BusinessException be) {
            throw be;
        } catch (Exception e) {
            throw new BusinessException("UPLOAD_FAILED", "参考图上传失败: " + e.getMessage());
        }
    }

    /* ==================== 7. 自动沉淀到项目《视觉参考设定》文档 ==================== */

    public DocWriteResult appendConfirmedReferenceToDoc(
            Long projectId,
            String dimension,
            String chosenLabel,
            String summary,
            List<String> visualTags,
            String usageMode,
            String customNote,
            String fileRef,
            VisualReferenceVlmService.ExtractedVisualTraits vlmTraits
    ) {
        List<WorkspaceNode> allNodes = workspaceNodeService.listOrBootstrap(projectId);
        WorkspaceNode existingDoc = allNodes.stream()
                .filter(n -> n.getNodeType() == WorkspaceNode.NodeType.DOCUMENT
                        && ("视觉参考设定".equals(n.getTitle())
                        || (n.getContentJson() != null && n.getContentJson().contains("\"VISUAL_REF\""))))
                .findFirst()
                .orElse(null);

        String usageText = "DIRECT_REFERENCE".equalsIgnoreCase(usageMode)
                ? "直接作为生图参考（生成对应主体/场景时自动带入参考图）"
                : "仅提取视觉特征（写入设定与提示词，不直接垫图）";

        StringBuilder entry = new StringBuilder();
        entry.append("\n\n---\n\n");
        entry.append("## ").append(nz(dimension).isEmpty() ? "视觉参考" : dimension.trim())
                .append(" · ").append(nz(chosenLabel).isEmpty() ? "已选方向" : chosenLabel.trim())
                .append("\n\n");
        entry.append("- **确认时间**：").append(LocalDateTime.now().format(DOC_TIME_FMT)).append("\n");
        entry.append("- **使用方式**：").append(usageText).append("\n");
        if (!nz(summary).isEmpty()) {
            entry.append("- **视觉特征**：").append(summary.trim()).append("\n");
        }
        if (visualTags != null && !visualTags.isEmpty()) {
            entry.append("- **视觉标签**：").append(String.join(" / ", visualTags)).append("\n");
        }
        if (!nz(customNote).isEmpty()) {
            entry.append("- **导演补充**：").append(customNote.trim()).append("\n");
        }
        if (vlmTraits != null && vlmTraits.hasContent()) {
            entry.append("- **VLM 画面反推特征**（`").append(nz(vlmTraits.modelUsed())).append("`）：\n");
            if (!nz(vlmTraits.subjectVisuals()).isEmpty()) {
                entry.append("  - 主体外观/结构：").append(vlmTraits.subjectVisuals()).append("\n");
            }
            if (!nz(vlmTraits.costumeOrDetails()).isEmpty()) {
                entry.append("  - 服饰/环境细节：").append(vlmTraits.costumeOrDetails()).append("\n");
            }
            if (!nz(vlmTraits.lightingAndColor()).isEmpty()) {
                entry.append("  - 光影与色调：").append(vlmTraits.lightingAndColor()).append("\n");
            }
            if (!nz(vlmTraits.promptKeywordsEn()).isEmpty()) {
                entry.append("  - 提示词关键词：`").append(vlmTraits.promptKeywordsEn()).append("`\n");
            }
        }
        if (!nz(fileRef).isEmpty()) {
            entry.append("- **参考图标识**：`").append(fileRef).append("`\n\n");
            entry.append("![").append(escapeMdAlt(dimension + " - " + chosenLabel))
                    .append("](/api/files/").append(fileRef).append(")\n");
        }

        if (existingDoc != null) {
            String prevMd = extractMarkdown(existingDoc.getContentJson());
            String nextMd = (prevMd.isBlank() ? "# 项目视觉参考设定\n\n> 记录创作前期确认的视觉情绪板与参考基准，供剧本设定、提示词编写与生成参考使用。" : prevMd.trim())
                    + entry;
            WorkspaceNodeController.UpdateNodeRequest upd = new WorkspaceNodeController.UpdateNodeRequest();
            upd.setTitle(existingDoc.getTitle());
            upd.setContentJson(toJson(Map.of("docKind", "VISUAL_REF", "markdown", nextMd)));
            WorkspaceNode saved = workspaceNodeService.updateNode(projectId, existingDoc.getId(), upd);
            return new DocWriteResult(saved.getId(), saved.getTitle());
        }

        Long docGroupId = allNodes.stream()
                .filter(n -> n.getNodeType() == WorkspaceNode.NodeType.GROUP
                        && n.getScopeCategory() == WorkspaceNode.ScopeCategory.DOC)
                .map(WorkspaceNode::getId)
                .findFirst()
                .orElse(null);

        String initialMd = "# 项目视觉参考设定\n\n> 记录创作前期通过零积分图搜/上传确认的视觉基准与使用方式。" + entry;
        WorkspaceNodeController.CreateNodeRequest req = new WorkspaceNodeController.CreateNodeRequest();
        req.setParentId(docGroupId);
        req.setNodeType(WorkspaceNode.NodeType.DOCUMENT);
        req.setScopeCategory(WorkspaceNode.ScopeCategory.DOC);
        req.setMediaKind(WorkspaceNode.MediaKind.NONE);
        req.setTitle("视觉参考设定");
        req.setDescription("前期确认的视觉参考图与画面风格特征记录");
        req.setContentJson(toJson(Map.of("docKind", "VISUAL_REF", "markdown", initialMd)));
        WorkspaceNode created = workspaceNodeService.createNode(projectId, req);
        return new DocWriteResult(created.getId(), created.getTitle());
    }

    /* ==================== 8. 安全下载工具（含 SSRF 校验与魔数识别） ==================== */

    private CachedBytes downloadWithFallback(String primaryUrl, String fallbackUrl, String referer) {
        Exception lastErr = null;
        boolean hasFallback = !nz(fallbackUrl).isEmpty() && !nz(fallbackUrl).equals(nz(primaryUrl));
        List<String> candidates = hasFallback ? List.of(nz(primaryUrl), nz(fallbackUrl)) : List.of(nz(primaryUrl));
        for (int i = 0; i < candidates.size(); i++) {
            String candidate = candidates.get(i);
            if (candidate.isEmpty()) continue;
            // 有备用地址时给首选设较短超时（4s），避免海外原站卡死拖慢用户交互
            int timeoutSec = (i == 0 && hasFallback) ? 4 : 8;
            try {
                return downloadExternalImage(candidate, referer, timeoutSec);
            } catch (Exception e) {
                lastErr = e;
                log.debug("Download visual ref [{}] failed: {}", candidate, e.getMessage());
            }
        }
        throw new BusinessException("IMAGE_FETCH_FAILED",
                "参考图拉取失败" + (lastErr != null ? ": " + lastErr.getMessage() : ""));
    }

    private CachedBytes downloadExternalImage(String rawUrl, String referer, int timeoutSec) throws Exception {
        URI uri = URI.create(rawUrl);
        String scheme = nz(uri.getScheme()).toLowerCase(Locale.ROOT);
        if (!"http".equals(scheme) && !"https".equals(scheme)) {
            throw new IllegalArgumentException("仅允许 http/https 图片地址");
        }
        String host = uri.getHost();
        if (host == null || host.isBlank()) {
            throw new IllegalArgumentException("无效图片域名");
        }
        assertPublicHost(host);

        HttpRequest.Builder builder = HttpRequest.newBuilder()
                .uri(uri)
                .timeout(Duration.ofSeconds(timeoutSec))
                .header("User-Agent", USER_AGENT)
                .header("Accept", "image/avif,image/webp,image/apng,image/*,*/*;q=0.8");
        if (!nz(referer).isEmpty() && (referer.startsWith("http://") || referer.startsWith("https://"))) {
            builder.header("Referer", referer);
        }

        HttpResponse<InputStream> resp = httpClient.send(builder.build(), HttpResponse.BodyHandlers.ofInputStream());
        int code = resp.statusCode();
        if (code < 200 || code >= 300) {
            throw new IllegalStateException("HTTP " + code);
        }

        byte[] bytes;
        try (InputStream in = resp.body(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buf = new byte[8192];
            int total = 0;
            int n;
            while ((n = in.read(buf)) != -1) {
                total += n;
                if (total > MAX_IMAGE_BYTES) {
                    throw new IllegalStateException("图片体积超出限制");
                }
                out.write(buf, 0, n);
            }
            bytes = out.toByteArray();
        }

        if (bytes.length < 128) {
            throw new IllegalStateException("返回内容过小，非有效图片");
        }
        String headerCt = resp.headers().firstValue("content-type").orElse("");
        String contentType = detectImageContentType(headerCt, bytes);
        if (contentType == null) {
            throw new IllegalStateException("响应不是有效的图片格式");
        }
        return new CachedBytes(bytes, contentType, Instant.now());
    }

    private void assertPublicHost(String host) throws Exception {
        String low = host.toLowerCase(Locale.ROOT);
        if ("localhost".equals(low) || low.endsWith(".local") || low.endsWith(".internal")) {
            throw new IllegalArgumentException("禁止访问内网地址");
        }
        InetAddress[] addrs = InetAddress.getAllByName(host);
        for (InetAddress addr : addrs) {
            if (addr.isAnyLocalAddress()
                    || addr.isLoopbackAddress()
                    || addr.isLinkLocalAddress()
                    || addr.isSiteLocalAddress()
                    || addr.isMulticastAddress()) {
                throw new IllegalArgumentException("禁止访问私有网段地址");
            }
        }
    }

    private static String detectImageContentType(String headerCt, byte[] bytes) {
        if (bytes != null && bytes.length >= 12) {
            // PNG: 89 50 4E 47
            if ((bytes[0] & 0xFF) == 0x89 && bytes[1] == 0x50 && bytes[2] == 0x4E && bytes[3] == 0x47) {
                return "image/png";
            }
            // JPEG: FF D8 FF
            if ((bytes[0] & 0xFF) == 0xFF && (bytes[1] & 0xFF) == 0xD8 && (bytes[2] & 0xFF) == 0xFF) {
                return "image/jpeg";
            }
            // WEBP: RIFF....WEBP
            if (bytes[0] == 'R' && bytes[1] == 'I' && bytes[2] == 'F' && bytes[3] == 'F'
                    && bytes[8] == 'W' && bytes[9] == 'E' && bytes[10] == 'B' && bytes[11] == 'P') {
                return "image/webp";
            }
        }
        String low = nz(headerCt).toLowerCase(Locale.ROOT);
        if (low.startsWith("image/jpeg") || low.startsWith("image/jpg")) return "image/jpeg";
        if (low.startsWith("image/png")) return "image/png";
        if (low.startsWith("image/webp")) return "image/webp";
        return null;
    }

    private void cleanupExpiredProxies() {
        if (proxyRegistry.size() < MAX_PROXY_CACHE_ENTRIES) return;
        Instant cutoff = Instant.now().minus(PROXY_TTL);
        proxyRegistry.entrySet().removeIf(e -> e.getValue().createdAt().isBefore(cutoff));
        if (proxyRegistry.size() >= MAX_PROXY_CACHE_ENTRIES) {
            proxyRegistry.clear();
        }
    }

    private static String dedupKey(CandidateImage c) {
        if (!nz(c.fileRef()).isEmpty()) return "lib:" + c.fileRef();
        if (!nz(c.originalUrl()).isEmpty()) return c.originalUrl().trim();
        return nz(c.thumbUrl()).trim();
    }

    private static String unescapeHtml(String s) {
        if (s == null) return "";
        return s.replace("&quot;", "\"")
                .replace("&amp;", "&")
                .replace("&#39;", "'")
                .replace("&apos;", "'")
                .replace("&lt;", "<")
                .replace("&gt;", ">");
    }

    private String extractMarkdown(String contentJson) {
        if (contentJson == null || contentJson.isBlank()) return "";
        try {
            return objectMapper.readTree(contentJson).path("markdown").asText("");
        } catch (Exception e) {
            return "";
        }
    }

    private String toJson(Object obj) {
        try {
            return objectMapper.writeValueAsString(obj);
        } catch (Exception e) {
            return "{}";
        }
    }

    private static String escapeMdAlt(String s) {
        return nz(s).replace("[", "(").replace("]", ")").replace("\n", " ").trim();
    }

    private static String stripTrailingSlash(String s) {
        String r = nz(s);
        while (r.endsWith("/")) r = r.substring(0, r.length() - 1);
        return r;
    }

    private static String nz(String s) {
        return s == null ? "" : s.trim();
    }
}
