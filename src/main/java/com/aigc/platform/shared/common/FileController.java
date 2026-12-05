package com.aigc.platform.shared.common;

import com.aigc.platform.shared.storage.AssetStorage;
import com.aigc.platform.workshop.ProjectAccessGuard;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.io.InputStreamResource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.io.InputStream;

/**
 * 文件预览控制器
 * 提供 /api/files/{fileRef} 端点，从 AssetStorage 读取文件返回给前端。
 * 鉴权由 AuthInterceptor 完成（Cookie / Authorization / ?token=），
 * 本控制器再按 fileRef 的 scope 做归属校验，避免跨账号枚举他人文件。
 */
@Slf4j
@RestController
@RequestMapping("/api/files")
@RequiredArgsConstructor
public class FileController {

    private final AssetStorage assetStorage;
    private final ProjectAccessGuard projectAccessGuard;

    /**
     * 预览/下载文件
     * fileRef 路径中的 / 会被 Spring 当作多级路径，用 ** 通配匹配
     */
    @GetMapping("/**")
    public ResponseEntity<InputStreamResource> getFile(HttpServletRequest request) {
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

        InputStream stream = assetStorage.get(fileRef);
        MediaType mediaType = guessMediaType(fileRef);

        return ResponseEntity.ok()
                .contentType(mediaType)
                .header(HttpHeaders.CACHE_CONTROL, "private, max-age=3600")
                .body(new InputStreamResource(stream));
    }

    /**
     * 按 fileRef 的 scope/ownerKey 校验归属：
     * project/{projectId}、episode/{episodeId}、generated/{jobId} 走项目数据隔离守卫，
     * canvas/{userId} 仅本人可读，library/* 为全平台共享素材（登录即可读）。
     */
    private boolean canAccess(String fileRef, Long userId) {
        String[] parts = fileRef.split("/");
        if (parts.length < 2) {
            return false;
        }
        String scope = parts[0];
        String owner = parts[1];
        try {
            switch (scope) {
                case "project":
                    projectAccessGuard.checkProject(parseId(owner));
                    return true;
                case "episode":
                    projectAccessGuard.checkEpisode(parseId(owner));
                    return true;
                case "generated":
                    projectAccessGuard.checkJob(parseId(owner));
                    return true;
                case "canvas":
                    return String.valueOf(userId).equals(owner);
                case "library":
                    return true;
                default:
                    return true;
            }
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
     * 根据文件扩展名推断 MIME 类型
     */
    private MediaType guessMediaType(String fileRef) {
        String lower = fileRef.toLowerCase();
        if (lower.endsWith(".png")) return MediaType.IMAGE_PNG;
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return MediaType.IMAGE_JPEG;
        if (lower.endsWith(".gif")) return MediaType.IMAGE_GIF;
        if (lower.endsWith(".webp")) return MediaType.parseMediaType("image/webp");
        if (lower.endsWith(".mp4")) return MediaType.parseMediaType("video/mp4");
        if (lower.endsWith(".webm")) return MediaType.parseMediaType("video/webm");
        if (lower.endsWith(".mp3")) return MediaType.parseMediaType("audio/mpeg");
        if (lower.endsWith(".wav")) return MediaType.parseMediaType("audio/wav");
        if (lower.endsWith(".json")) return MediaType.APPLICATION_JSON;
        if (lower.endsWith(".txt")) return MediaType.TEXT_PLAIN;
        return MediaType.APPLICATION_OCTET_STREAM;
    }
}
