package com.aigc.platform.shared.common;

import com.aigc.platform.shared.storage.AssetStorage;
import jakarta.servlet.http.HttpServletRequest;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.io.AbstractResource;
import org.springframework.core.io.InputStreamResource;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpRange;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;

import java.io.IOException;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.regex.Pattern;

/**
 * 统一媒体 HTTP 流式响应器：
 * - 支持 HTTP Byte-Range（206 Partial Content / Accept-Ranges: bytes / 416），兼容 Safari/iOS 视频播放与拖动
 * - 基于 FileChannel O(1) 定位分片流式输出，兼容 ResponseEntity<?>（规避 Spring 6 ResourceRegion 在通配返回类型下无法匹配转换器的问题）
 * - 支持 ETag + Last-Modified 条件缓存（304 Not Modified）
 * - 对不可变 UUID 文件名下发 1 年 immutable 缓存，非 UUID 路径保守缓存并走 ETag 校验
 */
@Slf4j
public final class MediaStreamingHelper {

    /** 开放式 Range（如 bytes=0-）对音视频的单次切片上限：4 MiB，避免单请求长时间占用 Tomcat 线程 */
    private static final long OPEN_RANGE_STREAM_CHUNK_BYTES = 4L * 1024 * 1024;

    private static final Pattern UUID_FILENAME_PATTERN = Pattern.compile(
            "^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\\.[a-zA-Z0-9]+$"
    );

    private MediaStreamingHelper() {
    }

    /**
     * 判断 fileRef 的文件名是否为不可变 UUID（仅 UUID 文件才允许下发 immutable 强缓存）
     */
    public static boolean isImmutableUuidFilename(String fileRef) {
        if (fileRef == null || fileRef.isBlank()) {
            return false;
        }
        int slash = fileRef.lastIndexOf('/');
        String fileName = slash >= 0 ? fileRef.substring(slash + 1) : fileRef;
        return UUID_FILENAME_PATTERN.matcher(fileName).matches();
    }

    /**
     * 从 AssetStorage 读取文件并以支持 Range/ETag 的方式输出；
     * 若自定义/Mock 存储未实现 getResource，则安全回退到 InputStreamResource。
     */
    public static ResponseEntity<?> serveStoredFile(
            AssetStorage assetStorage,
            String fileRef,
            MediaType mediaType,
            String contentDisposition,
            boolean immutable,
            HttpServletRequest request
    ) {
        Optional<Resource> resourceOpt = assetStorage.getResource(fileRef);
        if (resourceOpt.isPresent()) {
            return serveResource(resourceOpt.get(), mediaType, contentDisposition, immutable, request);
        }
        InputStream stream = assetStorage.get(fileRef);
        if (stream == null) {
            return ResponseEntity.notFound().build();
        }
        ResponseEntity.BodyBuilder builder = ResponseEntity.ok()
                .contentType(mediaType)
                .header(HttpHeaders.CACHE_CONTROL, cacheControlValue(immutable));
        if (contentDisposition != null && !contentDisposition.isBlank()) {
            builder.header(HttpHeaders.CONTENT_DISPOSITION, contentDisposition);
        }
        return builder.body(new InputStreamResource(stream));
    }

    /**
     * 以支持 Range (206/416)、ETag (304)、Content-Length 的方式输出本地/可随机访问 Resource
     */
    public static ResponseEntity<?> serveResource(
            Resource resource,
            MediaType mediaType,
            String contentDisposition,
            boolean immutable,
            HttpServletRequest request
    ) {
        if (resource == null || !resource.exists()) {
            return ResponseEntity.notFound().build();
        }

        final long contentLength;
        final long lastModified;
        try {
            contentLength = resource.contentLength();
            long lm = resource.lastModified();
            // HTTP 日期精度为秒，向下取整到秒便于与 If-Modified-Since 精确对齐
            lastModified = lm > 0 ? (lm / 1000L) * 1000L : 0L;
        } catch (IOException e) {
            log.warn("Failed to stat resource {}: {}", resource.getDescription(), e.getMessage());
            return ResponseEntity.notFound().build();
        }

        String eTag = "\"" + contentLength + "-" + lastModified + "\"";
        String cacheControl = cacheControlValue(immutable);
        String rangeHeader = request != null ? request.getHeader(HttpHeaders.RANGE) : null;

        // 仅在无 Range 请求时短路 304，避免干扰局部 Range 探测
        if ((rangeHeader == null || rangeHeader.isBlank()) && isNotModified(request, eTag, lastModified)) {
            ResponseEntity.BodyBuilder notMod = ResponseEntity.status(HttpStatus.NOT_MODIFIED)
                    .eTag(eTag)
                    .header(HttpHeaders.CACHE_CONTROL, cacheControl);
            if (lastModified > 0) {
                notMod.lastModified(lastModified);
            }
            return notMod.build();
        }

        if (rangeHeader != null && !rangeHeader.isBlank()) {
            return serveRange(resource, contentLength, lastModified, eTag, cacheControl, mediaType, contentDisposition, rangeHeader);
        }

        ResponseEntity.BodyBuilder ok = ResponseEntity.ok()
                .contentType(mediaType)
                .contentLength(contentLength)
                .eTag(eTag)
                .header(HttpHeaders.ACCEPT_RANGES, "bytes")
                .header(HttpHeaders.CACHE_CONTROL, cacheControl);
        if (lastModified > 0) {
            ok.lastModified(lastModified);
        }
        if (contentDisposition != null && !contentDisposition.isBlank()) {
            ok.header(HttpHeaders.CONTENT_DISPOSITION, contentDisposition);
        }
        return ok.body(resource);
    }

    private static ResponseEntity<?> serveRange(
            Resource resource,
            long contentLength,
            long lastModified,
            String eTag,
            String cacheControl,
            MediaType mediaType,
            String contentDisposition,
            String rangeHeader
    ) {
        if (contentLength <= 0) {
            return ResponseEntity.status(HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE)
                    .header(HttpHeaders.CONTENT_RANGE, "bytes */0")
                    .header(HttpHeaders.ACCEPT_RANGES, "bytes")
                    .build();
        }

        final List<HttpRange> ranges;
        try {
            ranges = HttpRange.parseRanges(rangeHeader);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE)
                    .header(HttpHeaders.CONTENT_RANGE, "bytes */" + contentLength)
                    .header(HttpHeaders.ACCEPT_RANGES, "bytes")
                    .build();
        }

        if (ranges.isEmpty()) {
            return ResponseEntity.status(HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE)
                    .header(HttpHeaders.CONTENT_RANGE, "bytes */" + contentLength)
                    .header(HttpHeaders.ACCEPT_RANGES, "bytes")
                    .build();
        }

        HttpRange range = ranges.get(0);
        final long start;
        final long end;
        try {
            start = range.getRangeStart(contentLength);
            end = range.getRangeEnd(contentLength);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.status(HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE)
                    .header(HttpHeaders.CONTENT_RANGE, "bytes */" + contentLength)
                    .header(HttpHeaders.ACCEPT_RANGES, "bytes")
                    .build();
        }

        if (start < 0 || start >= contentLength || end < start) {
            return ResponseEntity.status(HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE)
                    .header(HttpHeaders.CONTENT_RANGE, "bytes */" + contentLength)
                    .header(HttpHeaders.ACCEPT_RANGES, "bytes")
                    .build();
        }

        long requestedLen = end - start + 1;
        long count = requestedLen;
        if (isOpenEndedSingleRange(rangeHeader) && isStreamableMedia(mediaType)) {
            count = Math.min(requestedLen, OPEN_RANGE_STREAM_CHUNK_BYTES);
        }
        long sliceEnd = start + count - 1;

        Resource sliceResource = new RangeSliceResource(resource, start, count, contentLength);
        ResponseEntity.BodyBuilder partial = ResponseEntity.status(HttpStatus.PARTIAL_CONTENT)
                .contentType(mediaType)
                .contentLength(count)
                .eTag(eTag)
                .header(HttpHeaders.ACCEPT_RANGES, "bytes")
                .header(HttpHeaders.CONTENT_RANGE, "bytes " + start + "-" + sliceEnd + "/" + contentLength)
                .header(HttpHeaders.CACHE_CONTROL, cacheControl);
        if (lastModified > 0) {
            partial.lastModified(lastModified);
        }
        if (contentDisposition != null && !contentDisposition.isBlank()) {
            partial.header(HttpHeaders.CONTENT_DISPOSITION, contentDisposition);
        }
        return partial.body(sliceResource);
    }

    private static boolean isOpenEndedSingleRange(String rangeHeader) {
        String trimmed = rangeHeader.trim().toLowerCase(Locale.ROOT);
        if (!trimmed.startsWith("bytes=") || trimmed.contains(",")) {
            return false;
        }
        String spec = trimmed.substring("bytes=".length()).trim();
        int dash = spec.indexOf('-');
        return dash > 0 && dash == spec.length() - 1;
    }

    private static boolean isStreamableMedia(MediaType mediaType) {
        if (mediaType == null) {
            return false;
        }
        String type = mediaType.getType();
        return "video".equalsIgnoreCase(type) || "audio".equalsIgnoreCase(type);
    }

    private static boolean isNotModified(HttpServletRequest request, String eTag, long lastModified) {
        if (request == null) {
            return false;
        }
        String ifNoneMatch = request.getHeader(HttpHeaders.IF_NONE_MATCH);
        if (ifNoneMatch != null && !ifNoneMatch.isBlank()) {
            for (String candidate : ifNoneMatch.split(",")) {
                String token = candidate.trim();
                if ("*".equals(token)) {
                    return true;
                }
                if (token.startsWith("W/") || token.startsWith("w/")) {
                    token = token.substring(2).trim();
                }
                if (eTag.equals(token)) {
                    return true;
                }
            }
            return false;
        }
        if (lastModified > 0) {
            try {
                long ifModifiedSince = request.getDateHeader(HttpHeaders.IF_MODIFIED_SINCE);
                if (ifModifiedSince > 0 && lastModified <= ifModifiedSince) {
                    return true;
                }
            } catch (IllegalArgumentException ignored) {
                // 非法日期头按未命中缓存处理
            }
        }
        return false;
    }

    private static String cacheControlValue(boolean immutable) {
        return immutable ? "private, max-age=31536000, immutable" : "private, max-age=3600";
    }

    /**
     * 精确限定字节区间的 Resource 包装器：
     * - 本地文件走 FileChannel.position(start) O(1) 定位，零全量扫描、零堆内存缓冲
     * - 非本地文件回退为 skipNBytes + 定长 InputStream
     */
    private static final class RangeSliceResource extends AbstractResource {
        private final Resource delegate;
        private final long start;
        private final long count;
        private final long totalLength;

        private RangeSliceResource(Resource delegate, long start, long count, long totalLength) {
            this.delegate = delegate;
            this.start = start;
            this.count = count;
            this.totalLength = totalLength;
        }

        @Override
        public String getDescription() {
            return "Range [" + start + "-" + (start + count - 1) + "/" + totalLength + "] of " + delegate.getDescription();
        }

        @Override
        public long contentLength() {
            return count;
        }

        @Override
        public boolean exists() {
            return delegate.exists();
        }

        @Override
        public InputStream getInputStream() throws IOException {
            if (delegate.isFile()) {
                Path path = delegate.getFile().toPath();
                FileChannel channel = FileChannel.open(path, StandardOpenOption.READ);
                try {
                    channel.position(start);
                } catch (IOException e) {
                    channel.close();
                    throw e;
                }
                return new BoundedChannelInputStream(channel, count);
            }
            InputStream raw = delegate.getInputStream();
            try {
                raw.skipNBytes(start);
            } catch (IOException e) {
                raw.close();
                throw e;
            }
            return new BoundedStream(raw, count);
        }
    }

    private static final class BoundedChannelInputStream extends InputStream {
        private final FileChannel channel;
        private long remaining;

        private BoundedChannelInputStream(FileChannel channel, long count) {
            this.channel = channel;
            this.remaining = count;
        }

        @Override
        public int read() throws IOException {
            if (remaining <= 0) {
                return -1;
            }
            ByteBuffer one = ByteBuffer.allocate(1);
            int n = channel.read(one);
            if (n <= 0) {
                return -1;
            }
            remaining--;
            return one.get(0) & 0xFF;
        }

        @Override
        public int read(byte[] b, int off, int len) throws IOException {
            if (remaining <= 0) {
                return -1;
            }
            int toRead = (int) Math.min(len, remaining);
            ByteBuffer buf = ByteBuffer.wrap(b, off, toRead);
            int n = channel.read(buf);
            if (n <= 0) {
                return -1;
            }
            remaining -= n;
            return n;
        }

        @Override
        public void close() throws IOException {
            channel.close();
        }
    }

    private static final class BoundedStream extends InputStream {
        private final InputStream in;
        private long remaining;

        private BoundedStream(InputStream in, long count) {
            this.in = in;
            this.remaining = count;
        }

        @Override
        public int read() throws IOException {
            if (remaining <= 0) {
                return -1;
            }
            int v = in.read();
            if (v >= 0) {
                remaining--;
            }
            return v;
        }

        @Override
        public int read(byte[] b, int off, int len) throws IOException {
            if (remaining <= 0) {
                return -1;
            }
            int toRead = (int) Math.min(len, remaining);
            int n = in.read(b, off, toRead);
            if (n > 0) {
                remaining -= n;
            }
            return n;
        }

        @Override
        public void close() throws IOException {
            in.close();
        }
    }
}
