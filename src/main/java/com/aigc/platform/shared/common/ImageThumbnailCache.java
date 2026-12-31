package com.aigc.platform.shared.common;

import com.aigc.platform.shared.storage.AssetStorage;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;

import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageWriteParam;
import javax.imageio.ImageWriter;
import javax.imageio.stream.ImageOutputStream;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.util.Iterator;
import java.util.Locale;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

/**
 * 本地磁盘图片缩略图缓存器（纯 JDK 17，零外部依赖）：
 * - 画布卡片默认拉取分档缩略图（320 / 640 / 960 / 1280 / 1600），大图预览仍拉原图；
 * - 离散宽度分档防止任意 ?w= 参数打爆磁盘；原子写盘 + 按键互斥防止并发读到半成品；
 * - 含透明通道输出 PNG，其余输出 0.86 品质 JPEG；原图宽度 <= 目标档位或格式不支持时安全回退原图。
 */
@Slf4j
@Component
public class ImageThumbnailCache {

    private static final int[] WIDTH_BUCKETS = {320, 640, 960, 1280, 1600};
    private static final float JPEG_QUALITY = 0.86f;

    private final Path cacheDir;
    private final ConcurrentHashMap<String, Object> keyLocks = new ConcurrentHashMap<>();

    public record ThumbResult(Resource resource, MediaType mediaType) {}

    public ImageThumbnailCache(@Value("${app.storage.root-dir:data}") String rootDir) {
        this.cacheDir = Paths.get(rootDir).toAbsolutePath().normalize().resolve(".thumb-cache");
        try {
            Files.createDirectories(cacheDir);
        } catch (IOException e) {
            log.warn("Failed to create thumbnail cache dir {}: {}", cacheDir, e.getMessage());
        }
    }

    public static boolean isResizableImage(String fileRef) {
        if (fileRef == null) return false;
        String lower = fileRef.toLowerCase(Locale.ROOT);
        return lower.endsWith(".png") || lower.endsWith(".jpg") || lower.endsWith(".jpeg") || lower.endsWith(".webp");
    }

    public static int bucketWidth(int requestedWidth) {
        for (int b : WIDTH_BUCKETS) {
            if (requestedWidth <= b) return b;
        }
        return WIDTH_BUCKETS[WIDTH_BUCKETS.length - 1];
    }

    public Optional<ThumbResult> getOrCreate(AssetStorage assetStorage, String fileRef, int requestedWidth) {
        if (!isResizableImage(fileRef) || requestedWidth <= 0) {
            return Optional.empty();
        }
        int targetW = bucketWidth(requestedWidth);
        String keyHash = sha256Hex(fileRef) + "_w" + targetW;

        long srcLastModified = resolveSourceLastModified(assetStorage, fileRef);
        Optional<ThumbResult> existing = findFreshCache(keyHash, srcLastModified);
        if (existing.isPresent()) {
            return existing;
        }

        Object lock = keyLocks.computeIfAbsent(keyHash, k -> new Object());
        try {
            synchronized (lock) {
                Optional<ThumbResult> doubleChecked = findFreshCache(keyHash, srcLastModified);
                if (doubleChecked.isPresent()) {
                    return doubleChecked;
                }
                return generateThumbnail(assetStorage, fileRef, targetW, keyHash);
            }
        } finally {
            keyLocks.remove(keyHash, lock);
        }
    }

    private long resolveSourceLastModified(AssetStorage assetStorage, String fileRef) {
        try {
            Optional<Resource> res = assetStorage.getResource(fileRef);
            if (res.isPresent() && res.get().exists()) {
                return res.get().lastModified();
            }
        } catch (Exception ignored) {
            // fallback
        }
        return 0L;
    }

    private Optional<ThumbResult> findFreshCache(String keyHash, long srcLastModified) {
        Path jpg = cacheDir.resolve(keyHash + ".jpg");
        if (isFresh(jpg, srcLastModified)) {
            return Optional.of(new ThumbResult(new FileSystemResource(jpg), MediaType.IMAGE_JPEG));
        }
        Path png = cacheDir.resolve(keyHash + ".png");
        if (isFresh(png, srcLastModified)) {
            return Optional.of(new ThumbResult(new FileSystemResource(png), MediaType.IMAGE_PNG));
        }
        return Optional.empty();
    }

    private boolean isFresh(Path path, long srcLastModified) {
        try {
            if (!Files.isRegularFile(path) || Files.size(path) <= 0) return false;
            if (srcLastModified <= 0) return true;
            return Files.getLastModifiedTime(path).toMillis() >= srcLastModified;
        } catch (IOException e) {
            return false;
        }
    }

    private Optional<ThumbResult> generateThumbnail(
            AssetStorage assetStorage,
            String fileRef,
            int targetW,
            String keyHash
    ) {
        BufferedImage srcImg;
        try (InputStream in = assetStorage.get(fileRef)) {
            if (in == null) return Optional.empty();
            srcImg = ImageIO.read(in);
        } catch (Exception e) {
            log.debug("Thumbnail read skipped for {}: {}", fileRef, e.getMessage());
            return Optional.empty();
        }
        if (srcImg == null) {
            // 例如未安装 WebP ImageIO 插件时安全回退原图
            return Optional.empty();
        }

        int srcW = srcImg.getWidth();
        int srcH = srcImg.getHeight();
        if (srcW <= 0 || srcH <= 0 || srcW <= targetW) {
            return Optional.empty();
        }

        int dstW = targetW;
        int dstH = Math.max(1, (int) Math.round((double) srcH * targetW / srcW));
        boolean keepAlpha = srcImg.getColorModel() != null && srcImg.getColorModel().hasAlpha();

        BufferedImage dst = new BufferedImage(
                dstW,
                dstH,
                keepAlpha ? BufferedImage.TYPE_INT_ARGB : BufferedImage.TYPE_INT_RGB
        );
        Graphics2D g = dst.createGraphics();
        try {
            g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
            g.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
            g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
            g.drawImage(srcImg, 0, 0, dstW, dstH, null);
        } finally {
            g.dispose();
        }

        String ext = keepAlpha ? ".png" : ".jpg";
        MediaType mediaType = keepAlpha ? MediaType.IMAGE_PNG : MediaType.IMAGE_JPEG;
        Path finalPath = cacheDir.resolve(keyHash + ext);
        Path tmpPath = cacheDir.resolve(keyHash + "." + Thread.currentThread().getId() + ".tmp" + ext);

        try {
            Files.createDirectories(cacheDir);
            if (keepAlpha) {
                ImageIO.write(dst, "png", tmpPath.toFile());
            } else {
                writeJpeg(dst, tmpPath.toFile(), JPEG_QUALITY);
            }
            Files.move(tmpPath, finalPath, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
        } catch (IOException atomicEx) {
            try {
                Files.move(tmpPath, finalPath, StandardCopyOption.REPLACE_EXISTING);
            } catch (IOException e) {
                log.warn("Failed to commit thumbnail {}: {}", finalPath.getFileName(), e.getMessage());
                deleteQuietly(tmpPath);
                return Optional.empty();
            }
        }
        return Optional.of(new ThumbResult(new FileSystemResource(finalPath), mediaType));
    }

    private void writeJpeg(BufferedImage image, File output, float quality) throws IOException {
        Iterator<ImageWriter> writers = ImageIO.getImageWritersByFormatName("jpg");
        if (!writers.hasNext()) {
            ImageIO.write(image, "jpg", output);
            return;
        }
        ImageWriter writer = writers.next();
        try (ImageOutputStream ios = ImageIO.createImageOutputStream(output)) {
            writer.setOutput(ios);
            ImageWriteParam param = writer.getDefaultWriteParam();
            if (param.canWriteCompressed()) {
                param.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
                param.setCompressionQuality(quality);
            }
            writer.write(null, new IIOImage(image, null, null), param);
        } finally {
            writer.dispose();
        }
    }

    private void deleteQuietly(Path p) {
        try {
            Files.deleteIfExists(p);
        } catch (IOException ignored) {
            // ignore
        }
    }

    private static String sha256Hex(String input) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] digest = md.digest(input.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder(digest.length * 2);
            for (byte b : digest) {
                sb.append(String.format("%02x", b));
            }
            return sb.toString();
        } catch (Exception e) {
            return Integer.toHexString(input.hashCode());
        }
    }
}
