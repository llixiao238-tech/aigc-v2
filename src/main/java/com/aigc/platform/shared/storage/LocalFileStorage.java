package com.aigc.platform.shared.storage;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.util.UUID;

/**
 * 本地文件系统存储实现
 * 文件存本地磁盘，按 scope + ownerKey 隔离物理目录
 */
@Slf4j
@Component
public class LocalFileStorage implements AssetStorage {

    private final String rootDir;

    public LocalFileStorage(@Value("${app.storage.root-dir:data}") String rootDir) {
        this.rootDir = rootDir;
        ensureDirectoryExists(Paths.get(rootDir));
        log.info("LocalFileStorage initialized, rootDir={}", Paths.get(rootDir).toAbsolutePath());
    }

    @Override
    public String put(InputStream data, String contentType, String scope, String ownerKey) {
        String ext = guessExtension(contentType);
        String fileName = UUID.randomUUID() + ext;
        String fileRef = buildFileRef(scope, ownerKey, fileName);

        Path filePath = resolvePath(fileRef);
        ensureDirectoryExists(filePath.getParent());

        try {
            Files.copy(data, filePath, StandardCopyOption.REPLACE_EXISTING);
            log.debug("File stored: {}", fileRef);
            return fileRef;
        } catch (IOException e) {
            throw new RuntimeException("Failed to store file: " + fileRef, e);
        }
    }

    @Override
    public InputStream get(String fileRef) {
        try {
            return Files.newInputStream(resolvePath(fileRef));
        } catch (IOException e) {
            throw new RuntimeException("File not found: " + fileRef, e);
        }
    }

    @Override
    public void delete(String fileRef) {
        try {
            Files.deleteIfExists(resolvePath(fileRef));
            log.debug("File deleted: {}", fileRef);
        } catch (IOException e) {
            log.warn("Failed to delete file: {} - {}", fileRef, e.getMessage());
        }
    }

    @Override
    public String previewUrl(String fileRef) {
        // 原型阶段：直接通过 API 端点暴露文件，后续可换 OSS 预签名
        return "/api/files/" + fileRef;
    }

    @Override
    public boolean exists(String fileRef) {
        return Files.exists(resolvePath(fileRef));
    }

    /**
     * 构建逻辑文件路径：{scope}/{ownerKey}/{fileName}
     */
    private String buildFileRef(String scope, String ownerKey, String fileName) {
        return scope + "/" + ownerKey + "/" + fileName;
    }

    /**
     * 将逻辑路径解析为物理路径
     */
    private Path resolvePath(String fileRef) {
        // 防止路径穿越攻击
        String safeRef = fileRef.replace("..", "").replace("\\", "/");
        return Paths.get(rootDir, safeRef);
    }

    private void ensureDirectoryExists(Path dir) {
        if (!Files.exists(dir)) {
            try {
                Files.createDirectories(dir);
            } catch (IOException e) {
                throw new RuntimeException("Failed to create directory: " + dir, e);
            }
        }
    }

    /**
     * 根据 MIME 类型猜测文件扩展名
     */
    private String guessExtension(String contentType) {
        if (contentType == null) return ".bin";
        return switch (contentType.toLowerCase()) {
            case "image/png" -> ".png";
            case "image/jpeg", "image/jpg" -> ".jpg";
            case "image/gif" -> ".gif";
            case "image/webp" -> ".webp";
            case "video/mp4" -> ".mp4";
            case "video/webm" -> ".webm";
            case "audio/mpeg", "audio/mp3" -> ".mp3";
            case "audio/wav" -> ".wav";
            case "application/json" -> ".json";
            case "text/plain" -> ".txt";
            case "model/gltf-binary" -> ".glb";
            case "model/gltf+json" -> ".gltf";
            case "model/obj" -> ".obj";
            default -> ".bin";
        };
    }
}
