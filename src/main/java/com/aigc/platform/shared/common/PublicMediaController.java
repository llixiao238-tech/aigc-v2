package com.aigc.platform.shared.common;

import com.aigc.platform.shared.storage.AssetStorage;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * 短期签名公网图片直链端点（仅供上游视频模型回源拉取首尾帧等位图）
 * 不依赖登录态，完全由 HMAC-SHA256 签名 + 过期时间 + 位图白名单保护。
 */
@Slf4j
@RestController
@RequiredArgsConstructor
public class PublicMediaController {

    private final SignedMediaUrlService signedMediaUrlService;
    private final AssetStorage assetStorage;

    @GetMapping("/api/public/media")
    public ResponseEntity<?> getSignedMedia(
            @RequestParam("ref") String fileRef,
            @RequestParam("exp") long exp,
            @RequestParam("sig") String sig,
            HttpServletRequest request
    ) {
        if (!signedMediaUrlService.verify(fileRef, exp, sig)) {
            log.warn("Rejected signed media request: ref={} exp={}", fileRef, exp);
            return ResponseEntity.status(HttpStatus.FORBIDDEN).build();
        }
        String trimmed = fileRef.trim();
        if (!assetStorage.exists(trimmed)) {
            return ResponseEntity.notFound().build();
        }
        MediaType mediaType = FileController.guessMediaType(trimmed);
        return MediaStreamingHelper.serveStoredFile(
                assetStorage, trimmed, mediaType, null, false, request
        );
    }
}
