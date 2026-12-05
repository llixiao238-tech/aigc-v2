package com.aigc.platform.workshop;

import com.aigc.platform.shared.context.UserContext;
import com.aigc.platform.shared.storage.AssetStorage;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/**
 * 无限画布控制器
 * 提供画布媒体上传（换取 fileRef）端点；画布布局持久化见 CanvasLayoutController
 */
@Slf4j
@RestController
@RequiredArgsConstructor
@RequestMapping("/api/workshop/canvas")
public class CanvasController {

    private final AssetStorage assetStorage;

    /**
     * 画布媒体上传：本地图片/视频/音频换取平台 fileRef（跨设备持久化）
     */
    @PostMapping("/upload")
    public ResponseEntity<CanvasUploadResponse> upload(@RequestParam("file") MultipartFile file) {
        try {
            String contentType = file.getContentType() != null ? file.getContentType() : "application/octet-stream";
            Long userId = UserContext.get();
            String ownerKey = userId != null ? String.valueOf(userId) : "anonymous";
            String fileRef = assetStorage.put(file.getInputStream(), contentType, "canvas", ownerKey);
            CanvasUploadResponse response = new CanvasUploadResponse(fileRef, assetStorage.previewUrl(fileRef));
            return ResponseEntity.ok(response);
        } catch (Exception e) {
            log.error("Failed to upload canvas media", e);
            throw new RuntimeException("Failed to upload canvas media: " + e.getMessage(), e);
        }
    }

    // --- DTO ---

    public static class CanvasUploadResponse {
        private String fileRef;
        private String url;

        public CanvasUploadResponse(String fileRef, String url) {
            this.fileRef = fileRef;
            this.url = url;
        }

        public String getFileRef() { return fileRef; }
        public void setFileRef(String fileRef) { this.fileRef = fileRef; }
        public String getUrl() { return url; }
        public void setUrl(String url) { this.url = url; }
    }
}
