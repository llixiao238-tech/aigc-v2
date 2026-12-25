package com.aigc.platform.shared.storage;

import lombok.extern.slf4j.Slf4j;
import ws.schild.jave.process.ffmpeg.DefaultFFMPEGLocator;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.util.List;
import java.util.concurrent.TimeUnit;

/**
 * MP4 无损 faststart 重封装工具：
 * - 纯 Java 扫描顶层 MP4 Box（O(1) 内存、<1ms），仅当检测到 moov 位于 mdat 之后才调用 FFmpeg
 * - 使用 `-c copy -movflags +faststart` 零重编码快速把 moov 移至文件头，使浏览器首帧秒开与 Range 拖动无需尾探
 * - 任何异常均静默回退保留原文件，绝不阻断生成或上传流程
 */
@Slf4j
public final class Mp4FaststartRemuxer {

    private static final int BOX_MOOV = 0x6D6F6F76; // "moov"
    private static final int BOX_MDAT = 0x6D646174; // "mdat"
    private static final long REMUX_TIMEOUT_SECONDS = 15L;

    private Mp4FaststartRemuxer() {
    }

    /**
     * 快速检测 MP4 文件是否非 faststart（moov 在 mdat 之后）。
     * 对非 MP4、损坏文件或已 faststart 文件返回 false。
     */
    public static boolean isMoovAtEnd(Path mp4Path) {
        if (mp4Path == null || !Files.isRegularFile(mp4Path)) {
            return false;
        }
        try (FileChannel ch = FileChannel.open(mp4Path, StandardOpenOption.READ)) {
            long fileSize = ch.size();
            if (fileSize < 16) {
                return false;
            }
            ByteBuffer hdr = ByteBuffer.allocate(8);
            ByteBuffer ext = ByteBuffer.allocate(8);
            long pos = 0;
            long moovPos = -1;
            long mdatPos = -1;
            int guard = 0;
            while (pos + 8 <= fileSize && guard++ < 256) {
                hdr.clear();
                if (ch.read(hdr, pos) < 8) {
                    break;
                }
                hdr.flip();
                long boxSize = Integer.toUnsignedLong(hdr.getInt());
                int boxType = hdr.getInt();
                if (boxSize == 1) {
                    if (pos + 16 > fileSize) {
                        break;
                    }
                    ext.clear();
                    if (ch.read(ext, pos + 8) < 8) {
                        break;
                    }
                    ext.flip();
                    boxSize = ext.getLong();
                } else if (boxSize == 0) {
                    boxSize = fileSize - pos;
                }
                if (boxSize < 8) {
                    break;
                }
                if (boxType == BOX_MOOV && moovPos < 0) {
                    moovPos = pos;
                } else if (boxType == BOX_MDAT && mdatPos < 0) {
                    mdatPos = pos;
                }
                if (moovPos >= 0 && mdatPos >= 0) {
                    break;
                }
                pos += boxSize;
            }
            return moovPos >= 0 && mdatPos >= 0 && moovPos > mdatPos;
        } catch (IOException e) {
            return false;
        }
    }

    /**
     * 若 MP4 为 moov_at_end，则原地无损重封装为 faststart。
     *
     * @return true 表示已执行重封装并替换成功；false 表示无需处理或回退保留原文件
     */
    public static boolean ensureFaststart(Path mp4Path) {
        if (!isMoovAtEnd(mp4Path)) {
            return false;
        }
        Path tmpOut = null;
        try {
            String ffmpeg = new DefaultFFMPEGLocator().getExecutablePath();
            Path parent = mp4Path.getParent();
            tmpOut = Files.createTempFile(parent, "faststart-", ".mp4");
            ProcessBuilder pb = new ProcessBuilder(List.of(
                    ffmpeg, "-y",
                    "-i", mp4Path.toAbsolutePath().toString(),
                    "-c", "copy",
                    "-movflags", "+faststart",
                    tmpOut.toAbsolutePath().toString()
            ));
            pb.redirectErrorStream(true);
            Process proc = pb.start();
            try (BufferedReader br = new BufferedReader(new InputStreamReader(proc.getInputStream()))) {
                while (br.readLine() != null) {
                    // 排空输出防止子进程阻塞
                }
            }
            boolean finished = proc.waitFor(REMUX_TIMEOUT_SECONDS, TimeUnit.SECONDS);
            if (!finished) {
                proc.destroyForcibly();
                log.warn("MP4 faststart remux timed out for {}", mp4Path.getFileName());
                return false;
            }
            if (proc.exitValue() == 0 && Files.exists(tmpOut) && Files.size(tmpOut) > 0 && !isMoovAtEnd(tmpOut)) {
                try {
                    Files.move(tmpOut, mp4Path, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
                } catch (IOException atomicUnsupported) {
                    Files.move(tmpOut, mp4Path, StandardCopyOption.REPLACE_EXISTING);
                }
                log.debug("Remuxed MP4 to faststart: {}", mp4Path.getFileName());
                return true;
            }
            return false;
        } catch (Throwable t) {
            log.warn("MP4 faststart remux skipped for {}: {}", mp4Path.getFileName(), t.getMessage());
            return false;
        } finally {
            if (tmpOut != null) {
                try {
                    Files.deleteIfExists(tmpOut);
                } catch (IOException ignored) {
                }
            }
        }
    }
}
