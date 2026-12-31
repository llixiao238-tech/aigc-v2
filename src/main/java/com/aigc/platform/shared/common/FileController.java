package com.aigc.platform.shared.common;

import com.aigc.platform.shared.storage.AssetStorage;
import com.aigc.platform.workshop.ProjectAccessGuard;
import jakarta.servlet.http.HttpServletRequest;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Locale;
import java.util.Optional;

/**
 * 文件预览控制器
 * 提供 /api/files/{fileRef} 端点，从 AssetStorage 读取文件返回给前端。
 * 鉴权由 AuthInterceptor 完成（Cookie / Authorization / ?token=），
 * 本控制器再按 fileRef 的 scope 做归属校验，避免跨账号枚举他人文件。
 */
@Slf4j
@RestController
@RequestMapping("/api/files")
public class FileController {

    private final AssetStorage assetStorage;
    private final ProjectAccessGuard projectAccessGuard;
    private final ImageThumbnailCache imageThumbnailCache;

    @Autowired
    public FileController(
            AssetStorage assetStorage,
            ProjectAccessGuard projectAccessGuard,
            ImageThumbnailCache imageThumbnailCache
    ) {
        this.assetStorage = assetStorage;
        this.projectAccessGuard = projectAccessGuard;
        this.imageThumbnailCache = imageThumbnailCache;
    }

    /** 兼容单测 2 参构造（无缩略图缓存器时直接返回原文件） */
    public FileController(AssetStorage assetStorage, ProjectAccessGuard projectAccessGuard) {
        this(assetStorage, projectAccessGuard, null);
    }

    /** 兼容既有单测 1 参直接调用 */
    public ResponseEntity<?> getFile(HttpServletRequest request) {
        return getFile(request, null);
    }

    /**
     * 预览/下载文件（可选 ?w=960 自动返回磁盘缓存缩略图，显著降低画布显存与解码压力）
     * fileRef 路径中的 / 会被 Spring 当作多级路径，用 ** 通配匹配
     */
    @GetMapping("/**")
    public ResponseEntity<?> getFile(
            HttpServletRequest request,
            @RequestParam(value = "w", required = false) Integer width
    ) {
        // 从请求 URI 中提取 fileRef（去掉 /api/files/ 前缀）
        String uri = request.getRequestURI();
        String fileRef = uri.substring("/api/files/".length());

        Object userIdAttr = request.getAttribute("userId");
        if (!(userIdAttr instanceof Long userId)) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }

        if (!canAccess(fileRef, userId)) {
            log.warn("Forbidden file access: user={} fileRef={}", userId, fileRef);
            return ResponseEntity.status(HttpStatus.FORBIDDEN).build();
        }

        log.debug("Serving file: {}", fileRef);

        if (!assetStorage.exists(fileRef)) {
            log.warn("File not found: {}", fileRef);
            return ResponseEntity.notFound().build();
        }

        boolean immutable = MediaStreamingHelper.isImmutableUuidFilename(fileRef);
        if (imageThumbnailCache != null && width != null && width > 0 && ImageThumbnailCache.isResizableImage(fileRef)) {
            Optional<ImageThumbnailCache.ThumbResult> thumb =
                    imageThumbnailCache.getOrCreate(assetStorage, fileRef, width);
            if (thumb.isPresent()) {
                return MediaStreamingHelper.serveResource(
                        thumb.get().resource(), thumb.get().mediaType(), null, immutable, request
                );
            }
        }

        MediaType mediaType = guessMediaType(fileRef);
        return MediaStreamingHelper.serveStoredFile(
                assetStorage, fileRef, mediaType, null, immutable, request
        );
    }

    /**
     * 按 fileRef 的 scope/ownerKey 校验归属（默认拒绝）：
     * - project/{projectId}、workspace/{projectId}、voice/{projectId}、subtitle/{projectId} 走项目隔离守卫；
     * - episode/{episodeId}、generated/{jobId} 走剧集/任务隔离守卫；
     * - personal/{userId}、canvas/{userId} 仅本人可读；library/* 为平台历史公共素材（登录即可读）；
     * - 其余未知前缀一律拒绝，防止跨租户目录枚举。
     */
    public boolean canAccess(String fileRef, Long userId) {
        if (fileRef == null || fileRef.isBlank()
                || fileRef.contains("..")
                || fileRef.contains("\\")
                || fileRef.startsWith("/")) {
            return false;
        }
        String[] parts = fileRef.split("/");
        if (parts.length < 2) {
            return false;
        }
        String scope = parts[0];
        String owner = parts[1];
        try {
            return switch (scope) {
                case "project", "workspace", "voice", "subtitle" -> {
                    Long pid = parseId(owner);
                    if (pid == null) yield false;
                    projectAccessGuard.checkProject(pid);
                    yield true;
                }
                case "folder" -> {
                    Long fid = parseId(owner);
                    if (fid == null) yield false;
                    projectAccessGuard.checkFolder(fid);
                    yield true;
                }
                case "episode" -> {
                    Long eid = parseId(owner);
                    if (eid == null) yield false;
                    projectAccessGuard.checkEpisode(eid);
                    yield true;
                }
                case "generated" -> {
                    Long jid = parseId(owner);
                    if (jid == null) yield false;
                    projectAccessGuard.checkJob(jid);
                    yield true;
                }
                case "personal" -> userId != null && String.valueOf(userId).equals(owner);
                case "canvas" -> userId != null && String.valueOf(userId).equals(owner);
                case "library" -> true;
                default -> false;
            };
        } catch (BusinessException e) {
            return false;
        }
    }

    private Long parseId(String raw) {
        try {
            return Long.parseLong(raw);
        } catch (NumberFormatException e) {
            return null;
        }
    }

    /**
     * 根据文件扩展名推断 MIME 类型（刻意不包含 .svg，防止用户上传内联 SVG 触发 XSS）
     */
    public static MediaType guessMediaType(String fileRef) {
        if (fileRef == null) {
            return MediaType.APPLICATION_OCTET_STREAM;
        }
        String lower = fileRef.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".png")) return MediaType.IMAGE_PNG;
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return MediaType.IMAGE_JPEG;
        if (lower.endsWith(".gif")) return MediaType.IMAGE_GIF;
        if (lower.endsWith(".webp")) return MediaType.parseMediaType("image/webp");
        if (lower.endsWith(".avif")) return MediaType.parseMediaType("image/avif");
        if (lower.endsWith(".mp4")) return MediaType.parseMediaType("video/mp4");
        if (lower.endsWith(".webm")) return MediaType.parseMediaType("video/webm");
        if (lower.endsWith(".mov")) return MediaType.parseMediaType("video/quicktime");
        if (lower.endsWith(".m4v")) return MediaType.parseMediaType("video/x-m4v");
        if (lower.endsWith(".mp3")) return MediaType.parseMediaType("audio/mpeg");
        if (lower.endsWith(".wav")) return MediaType.parseMediaType("audio/wav");
        if (lower.endsWith(".m4a")) return MediaType.parseMediaType("audio/mp4");
        if (lower.endsWith(".aac")) return MediaType.parseMediaType("audio/aac");
        if (lower.endsWith(".ogg")) return MediaType.parseMediaType("audio/ogg");
        if (lower.endsWith(".flac")) return MediaType.parseMediaType("audio/flac");
        if (lower.endsWith(".glb")) return MediaType.parseMediaType("model/gltf-binary");
        if (lower.endsWith(".gltf")) return MediaType.parseMediaType("model/gltf+json");
        if (lower.endsWith(".obj")) return MediaType.parseMediaType("model/obj");
        if (lower.endsWith(".srt")) return MediaType.parseMediaType("application/x-subrip");
        if (lower.endsWith(".vtt")) return MediaType.parseMediaType("text/vtt");
        if (lower.endsWith(".json")) return MediaType.APPLICATION_JSON;
        if (lower.endsWith(".txt")) return MediaType.TEXT_PLAIN;
        return MediaType.APPLICATION_OCTET_STREAM;
    }
}
