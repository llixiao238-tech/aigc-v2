package com.aigc.platform.shared.storage;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * 本地文件系统存储实现
 * 文件存本地磁盘，按 scope + ownerKey 隔离物理目录
 */
@Slf4j
@Component
public class LocalFileStorage implements AssetStorage {

    private static final Pattern SAFE_SCOPE_PATTERN = Pattern.compile("^[a-zA-Z0-9_-]+$");
    private static final Pattern SAFE_OWNER_KEY_PATTERN = Pattern.compile("^[a-zA-Z0-9_-]+(?:/[a-zA-Z0-9_-]+)*$");
    private static final Set<String> SAFE_EXTENSIONS = Set.of(
            ".png", ".jpg", ".jpeg", ".gif", ".webp", ".avif",
            ".mp4", ".webm", ".mov", ".m4v",
            ".mp3", ".wav", ".m4a", ".aac", ".ogg", ".flac",
            ".json", ".txt", ".srt", ".vtt",
            ".glb", ".gltf", ".obj", ".bin"
    );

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
            if (".mp4".equals(ext)) {
                Mp4FaststartRemuxer.ensureFaststart(filePath);
            }
            log.debug("File stored: {}", fileRef);
            return fileRef;
        } catch (IOException e) {
            throw new RuntimeException("Failed to store file: " + fileRef, e);
        }
    }

    @Override
    public String linkOrCopy(String srcFileRef, String dstScope, String dstOwnerKey) throws IOException {
        if (srcFileRef == null || srcFileRef.isBlank()) {
            throw new IllegalArgumentException("源文件引用不能为空");
        }
        String trimmedSrc = srcFileRef.trim();
        String lowerSrc = trimmedSrc.toLowerCase(Locale.ROOT);
        if (lowerSrc.startsWith("mock:") || lowerSrc.startsWith("http://")
                || lowerSrc.startsWith("https://") || lowerSrc.contains("://")) {
            throw new IllegalArgumentException("仅支持本地存储文件归档: " + srcFileRef);
        }
        if (trimmedSrc.contains("..") || trimmedSrc.contains("\\") || trimmedSrc.startsWith("/")) {
            throw new IllegalArgumentException("非法的源文件引用: " + srcFileRef);
        }
        if (dstScope == null || !SAFE_SCOPE_PATTERN.matcher(dstScope).matches()) {
            throw new IllegalArgumentException("非法的目标存储范围: " + dstScope);
        }
        if (dstOwnerKey == null || dstOwnerKey.contains("..") || dstOwnerKey.contains("\\")
                || !SAFE_OWNER_KEY_PATTERN.matcher(dstOwnerKey).matches()) {
            throw new IllegalArgumentException("非法的目标归属键: " + dstOwnerKey);
        }

        Path root = Paths.get(rootDir).toAbsolutePath().normalize();
        Path src = root.resolve(trimmedSrc).normalize();
        if (!src.startsWith(root) || !Files.isRegularFile(src)) {
            throw new IOException("源文件不存在或路径越界: " + srcFileRef);
        }

        String ext = extractSafeExtension(src.getFileName().toString());
        String fileName = UUID.randomUUID() + ext;
        String dstFileRef = buildFileRef(dstScope, dstOwnerKey, fileName);
        Path dst = root.resolve(dstFileRef).normalize();
        if (!dst.startsWith(root)) {
            throw new IOException("目标路径越界: " + dstFileRef);
        }

        ensureDirectoryExists(dst.getParent());
        try {
            Files.createLink(dst, src);
            log.debug("File hard-linked: {} -> {}", trimmedSrc, dstFileRef);
        } catch (IOException | UnsupportedOperationException | SecurityException linkEx) {
            log.debug("Hard-link fallback to copy ({} -> {}): {}", trimmedSrc, dstFileRef, linkEx.getMessage());
            Files.copy(src, dst, StandardCopyOption.REPLACE_EXISTING);
        }
        return dstFileRef;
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
    public Optional<Resource> getResource(String fileRef) {
        try {
            Path path = resolvePath(fileRef);
            if (!Files.isRegularFile(path)) {
                return Optional.empty();
            }
            return Optional.of(new FileSystemResource(path));
        } catch (IllegalArgumentException e) {
            return Optional.empty();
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
        if (fileRef == null || fileRef.isBlank() || fileRef.contains("..")
                || fileRef.contains("\\") || fileRef.startsWith("/")) {
            return false;
        }
        try {
            Path root = Paths.get(rootDir).toAbsolutePath().normalize();
            Path target = root.resolve(fileRef).normalize();
            return target.startsWith(root) && Files.isRegularFile(target);
        } catch (Exception e) {
            return false;
        }
    }

    /**
     * 构建逻辑文件路径：{scope}/{ownerKey}/{fileName}
     */
    private String buildFileRef(String scope, String ownerKey, String fileName) {
        return scope + "/" + ownerKey + "/" + fileName;
    }

    /**
     * 将逻辑路径解析为物理路径（严格校验不越出 rootDir）
     */
    private Path resolvePath(String fileRef) {
        if (fileRef == null || fileRef.isBlank() || fileRef.contains("..")
                || fileRef.contains("\\") || fileRef.startsWith("/")) {
            throw new IllegalArgumentException("非法文件路径: " + fileRef);
        }
        Path root = Paths.get(rootDir).toAbsolutePath().normalize();
        Path resolved = root.resolve(fileRef).normalize();
        if (!resolved.startsWith(root)) {
            throw new IllegalArgumentException("非法文件路径（越界）: " + fileRef);
        }
        return resolved;
    }

    private String extractSafeExtension(String fileName) {
        if (fileName == null) return ".bin";
        int dot = fileName.lastIndexOf('.');
        if (dot < 0 || dot == fileName.length() - 1) return ".bin";
        String ext = fileName.substring(dot).toLowerCase(Locale.ROOT);
        return SAFE_EXTENSIONS.contains(ext) ? ext : ".bin";
    }

    private void ensureDirectoryExists(Path dir) {
        if (dir != null && !Files.exists(dir)) {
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
        String normalized = contentType.toLowerCase(Locale.ROOT).split(";")[0].trim();
        return switch (normalized) {
            case "image/png" -> ".png";
            case "image/jpeg", "image/jpg" -> ".jpg";
            case "image/gif" -> ".gif";
            case "image/webp" -> ".webp";
            case "image/avif" -> ".avif";
            case "video/mp4" -> ".mp4";
            case "video/webm" -> ".webm";
            case "video/quicktime" -> ".mov";
            case "audio/mpeg", "audio/mp3" -> ".mp3";
            case "audio/wav", "audio/x-wav" -> ".wav";
            case "audio/mp4", "audio/x-m4a", "audio/m4a" -> ".m4a";
            case "audio/aac" -> ".aac";
            case "audio/ogg" -> ".ogg";
            case "audio/flac" -> ".flac";
            case "application/json" -> ".json";
            case "text/plain" -> ".txt";
            case "model/gltf-binary" -> ".glb";
            case "model/gltf+json" -> ".gltf";
            case "model/obj" -> ".obj";
            default -> ".bin";
        };
    }
}
