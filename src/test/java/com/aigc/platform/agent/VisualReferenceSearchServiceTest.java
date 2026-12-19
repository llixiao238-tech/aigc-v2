package com.aigc.platform.agent;

import com.aigc.platform.account.SystemApiConfigService;
import com.aigc.platform.account.SystemApiSlots;
import com.aigc.platform.shared.common.BusinessException;
import com.aigc.platform.shared.storage.AssetStorage;
import com.aigc.platform.workshop.Asset;
import com.aigc.platform.workshop.AssetRepository;
import com.aigc.platform.workshop.WorkspaceNodeService;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class VisualReferenceSearchServiceTest {

    private AssetRepository assetRepository;
    private AssetStorage assetStorage;
    private WorkspaceNodeService workspaceNodeService;
    private SystemApiConfigService systemApiConfigService;
    private VisualReferenceVlmService vlmService;
    private VisualReferenceDraftService draftService;
    private VisualReferenceSearchService service;

    @BeforeEach
    void setUp() {
        assetRepository = mock(AssetRepository.class);
        assetStorage = mock(AssetStorage.class);
        workspaceNodeService = mock(WorkspaceNodeService.class);
        systemApiConfigService = mock(SystemApiConfigService.class);
        vlmService = mock(VisualReferenceVlmService.class);
        draftService = mock(VisualReferenceDraftService.class);

        when(systemApiConfigService.resolve(SystemApiSlots.VISUAL_SEARCH)).thenReturn(Optional.empty());
        when(vlmService.selectBestCandidate(any(), any(), any())).thenReturn(Optional.empty());

        service = new VisualReferenceSearchService(
                assetRepository,
                assetStorage,
                workspaceNodeService,
                systemApiConfigService,
                vlmService,
                draftService,
                new ObjectMapper()
        );
        ReflectionTestUtils.setField(service, "visualRefMode", "search");
        ReflectionTestUtils.setField(service, "fallbackProvider", "serper");
        ReflectionTestUtils.setField(service, "fallbackBaseUrl", "https://google.serper.dev/images");
        ReflectionTestUtils.setField(service, "fallbackApiKey", "");
        ReflectionTestUtils.setField(service, "bingEnabled", false);
    }

    @Test
    void detectProviderMatchesExpectedEngines() {
        assertEquals("serper", VisualReferenceSearchService.detectProvider("serper", "https://google.serper.dev/images"));
        assertEquals("pexels", VisualReferenceSearchService.detectProvider("auto", "https://api.pexels.com/v1/search"));
        assertEquals("unsplash", VisualReferenceSearchService.detectProvider("unsplash", "https://api.unsplash.com/search/photos"));
    }

    @Test
    void normalizesOverseasBingThumbUrlToDomesticCnBing() {
        String normalized = VisualReferenceSearchService.normalizeBingThumbUrl(
                "https://ts3.mm.bing.net/th?id=OIP.QntaZl9bx9g5LX0joPck7AHaEK&pid=15.1");
        assertEquals("https://cn.bing.com/th?id=OIP.QntaZl9bx9g5LX0joPck7AHaEK&w=960&rs=1&pid=ImgDetMain", normalized);
    }

    @Test
    void sanitizesVerbosePromptIntoCompactSearchKeywords() {
        String clean = VisualReferenceSearchService.sanitizeSearchQuery(
                "weathered old European man fur hood heavy wool cloak snowstorm frozen beard cinematic film still cold blue light");
        String[] words = clean.split("\\s+");
        assertTrue(words.length <= 6, "Expected <= 6 words, got: " + clean);
        assertFalse(clean.toLowerCase().contains("cinematic"));
        assertFalse(clean.toLowerCase().contains("lighting"));
    }

    @Test
    void ranksRelevantTitlesFirstAndDropsZeroMatchNoise() {
        VisualReferenceSearchService.CandidateImage starLord = new VisualReferenceSearchService.CandidateImage(
                "https://upload.wikimedia.org/wikipedia/en/b/b2/Chris_Pratt_as_Peter_Quill.jpeg",
                "https://cn.bing.com/th?id=OIP.abc", "",
                "Peter Quill Beziehungen | Woher kommt Peter Quills Vater?", "BING", "网络参考", "");
        VisualReferenceSearchService.CandidateImage hoodedOldMan = new VisualReferenceSearchService.CandidateImage(
                "https://example.com/old-man-hood-snow.jpg",
                "https://cn.bing.com/th?id=OIP.def", "",
                "Weathered Old Man Wearing Fur Hood In Snowstorm", "BING", "网络参考", "");

        List<VisualReferenceSearchService.CandidateImage> ranked = service.rankByRelevance(
                List.of(starLord, hoodedOldMan),
                Set.of("old", "man", "hood", "snow")
        );
        assertEquals(1, ranked.size());
        assertEquals("https://example.com/old-man-hood-snow.jpg", ranked.get(0).originalUrl());
    }

    @Test
    void matchesPlatformLibraryImagesAndDeduplicates() {
        Asset a1 = Asset.builder()
                .id(1L)
                .scope(Asset.Scope.LIBRARY)
                .category(Asset.Category.ROLE)
                .name("暴风雪兜帽欧洲老人")
                .fileRef("library/asset/oldman.jpg")
                .contentType("image/jpeg")
                .tags("[\"老人\",\"兜帽\",\"风雪\"]")
                .build();
        Asset a2 = Asset.builder()
                .id(2L)
                .scope(Asset.Scope.LIBRARY)
                .category(Asset.Category.SCENE)
                .name("古遗迹巨石拱门")
                .fileRef("library/asset/ruins.png")
                .contentType("image/png")
                .tags("[\"遗迹\",\"拱门\",\"雾气\"]")
                .build();
        when(assetRepository.findByScope(Asset.Scope.LIBRARY)).thenReturn(List.of(a1, a2));
        when(assetStorage.exists("library/asset/oldman.jpg")).thenReturn(true);
        when(assetStorage.exists("library/asset/ruins.png")).thenReturn(true);

        List<VisualReferenceSearchService.DirectionInput> dirs = List.of(
                new VisualReferenceSearchService.DirectionInput(
                        "dir-1", "苍老兜帽旅人", "风霜满面", "old hooded man", List.of("老人", "兜帽")),
                new VisualReferenceSearchService.DirectionInput(
                        "dir-2", "苔藓古遗迹", "巨石拱门与金色雾气", "ancient stone ruins", List.of("遗迹", "拱门"))
        );

        List<Map<String, Object>> opts = service.searchForDirections(10L, dirs, "landscape", 0, Set.of());
        assertEquals(2, opts.size());
        assertEquals("LIBRARY", opts.get(0).get("sourceType"));
        assertEquals("/api/files/library/asset/oldman.jpg", opts.get(0).get("imageUrl"));
        assertEquals("LIBRARY", opts.get(1).get("sourceType"));
        assertEquals("/api/files/library/asset/ruins.png", opts.get(1).get("imageUrl"));
    }

    @Test
    void proxyRejectsUnknownPid() {
        assertThrows(BusinessException.class, () -> service.fetchProxiedPreview("unknown-pid-1234", false));
    }

    @Test
    void buildsValidContactSheetJpegForVlmRerank() throws Exception {
        java.awt.image.BufferedImage img1 = new java.awt.image.BufferedImage(120, 90, java.awt.image.BufferedImage.TYPE_INT_RGB);
        java.awt.image.BufferedImage img2 = new java.awt.image.BufferedImage(120, 90, java.awt.image.BufferedImage.TYPE_INT_RGB);
        java.io.ByteArrayOutputStream b1 = new java.io.ByteArrayOutputStream();
        java.io.ByteArrayOutputStream b2 = new java.io.ByteArrayOutputStream();
        javax.imageio.ImageIO.write(img1, "jpg", b1);
        javax.imageio.ImageIO.write(img2, "jpg", b2);

        byte[] sheet = VisualReferenceVlmService.buildContactSheetJpeg(List.of(b1.toByteArray(), b2.toByteArray()));
        assertNotNull(sheet);
        assertTrue(sheet.length > 500);
        // JPEG magic bytes FF D8 FF
        assertEquals((byte) 0xFF, sheet[0]);
        assertEquals((byte) 0xD8, sheet[1]);
    }

    @Test
    void generatesDraftImagesInPureDraftModeWithoutSearchEngine() {
        ReflectionTestUtils.setField(service, "visualRefMode", "draft");
        when(draftService.generateDraft(eq(5L), anyString(), eq("portrait")))
                .thenReturn(new VisualReferenceDraftService.DraftResult("project/5/d1.png", "/api/files/project/5/d1.png", "t-1"))
                .thenReturn(new VisualReferenceDraftService.DraftResult("project/5/d2.png", "/api/files/project/5/d2.png", "t-2"));

        List<VisualReferenceSearchService.DirectionInput> dirs = List.of(
                new VisualReferenceSearchService.DirectionInput("dir-1", "粗砺极地求生者", "60岁欧洲老人，磨损羊毛兜帽，暴风雪", "", List.of("老人", "兜帽")),
                new VisualReferenceSearchService.DirectionInput("dir-2", "中世纪朝圣隐士", "花白长须，粗麻兜帽，木杖", "", List.of("隐士", "粗麻"))
        );

        List<Map<String, Object>> opts = service.searchForDirections(5L, dirs, "portrait", 0, Set.of());
        assertEquals(2, opts.size());
        assertEquals("DRAFT", opts.get(0).get("sourceType"));
        assertEquals("概念草稿", opts.get(0).get("sourceLabel"));
        assertTrue(String.valueOf(opts.get(0).get("imageUrl")).startsWith("/api/files/project/5/"));
        verify(assetRepository, never()).findByScope(any());
    }

    @Test
    void buildsProgressiveDraftPlaceholdersAndSingleDraftOutcome() {
        ReflectionTestUtils.setField(service, "visualRefMode", "draft");
        assertTrue(service.isDraftMode());

        VisualReferenceSearchService.DirectionInput d1 = new VisualReferenceSearchService.DirectionInput(
                "dir-1", "极地纪实", "北欧老人，粗麻兜帽", "", List.of("写实"));
        VisualReferenceSearchService.DirectionInput d2 = new VisualReferenceSearchService.DirectionInput(
                "dir-2", "史诗冷调", "冰原剪影，低机位", "", List.of("史诗"));

        List<Map<String, Object>> placeholders = service.buildPendingDraftOptions(List.of(d1, d2));
        assertEquals(2, placeholders.size());
        assertEquals(Boolean.TRUE, placeholders.get(0).get("generating"));
        assertEquals("GENERATING", placeholders.get(0).get("sourceType"));

        when(draftService.generateDraft(eq(5L), anyString(), eq("portrait")))
                .thenReturn(new VisualReferenceDraftService.DraftResult("project/5/s1.png", "/api/files/project/5/s1.png", "t-1"))
                .thenThrow(new RuntimeException("Qwen-Image 草稿生成超时 (75s)"));

        Map<String, Object> okOpt = service.generateSingleDraftOption(5L, d1, "portrait", 0);
        assertEquals(Boolean.FALSE, okOpt.get("generating"));
        assertEquals("DRAFT", okOpt.get("sourceType"));
        assertEquals("/api/files/project/5/s1.png", okOpt.get("imageUrl"));

        Map<String, Object> failOpt = service.generateSingleDraftOption(5L, d2, "portrait", 0);
        assertEquals(Boolean.FALSE, failOpt.get("generating"));
        assertEquals("FAILED", failOpt.get("sourceType"));
        assertTrue(String.valueOf(failOpt.get("error")).contains("重试"));
    }

    @Test
    void liveBingSmokeTestWhenEnabledBySystemProperty() {
        if (!Boolean.getBoolean("visualRefLiveTest")) {
            return;
        }
        ReflectionTestUtils.setField(service, "bingEnabled", true);
        when(assetRepository.findByScope(Asset.Scope.LIBRARY)).thenReturn(List.of());

        List<VisualReferenceSearchService.DirectionInput> dirs = List.of(
                new VisualReferenceSearchService.DirectionInput(
                        "dir-1", "粗砺写实求生者", "风霜满面、厚重羊毛兜帽",
                        "weathered old European man wool hood snowstorm cinematic portrait",
                        List.of("老人", "兜帽", "暴风雪")),
                new VisualReferenceSearchService.DirectionInput(
                        "dir-2", "神秘中世纪隐士", "长白须、深色斗篷、幽暗氛围",
                        "mysterious medieval old hermit hooded cloak winter cinematic",
                        List.of("隐士", "中世纪")),
                new VisualReferenceSearchService.DirectionInput(
                        "dir-3", "劳弗古遗迹奇观", "绿意石柱、柔和金雾、巨石废墟",
                        "Elden Ring Rauh Ruins concept art overgrown stone arches golden mist",
                        List.of("艾尔登法环", "劳弗古遗迹"))
        );

        List<Map<String, Object>> opts = service.searchForDirections(1L, dirs, "landscape", 0, Set.of());
        assertEquals(3, opts.size());
        for (Map<String, Object> opt : opts) {
            System.out.println("OPT: " + opt.get("label") + " | src=" + opt.get("sourceType")
                    + " | pid=" + opt.get("proxyId") + " | orig=" + opt.get("originalUrl"));
            assertEquals("BING", opt.get("sourceType"), "Expected Bing hit for " + opt.get("label"));
            String pid = String.valueOf(opt.get("proxyId"));
            assertFalse(pid.isBlank());
            VisualReferenceSearchService.CachedBytes img = service.fetchProxiedPreview(pid, false);
            assertTrue(img.bytes().length > 1000, "Expected valid image bytes for " + opt.get("label"));
            assertTrue(img.contentType().startsWith("image/"));
        }
    }
}
