package com.aigc.platform.workshop;

import com.aigc.platform.shared.storage.AssetStorage;
import com.aigc.platform.shared.task.GenerationJob;
import com.aigc.platform.shared.task.JobHandler;
import com.aigc.platform.shared.task.JobType;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import ws.schild.jave.process.ffmpeg.DefaultFFMPEGLocator;

import java.io.*;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * 剧集拼接任务执行器
 * 将分集内所有定稿分镜视频按顺序拼接为完整剧集
 *
 * 使用 JAVE2 (DefaultFFMPEGLocator) 获取内置 FFmpeg 可执行文件路径，
 * 避免依赖系统安装 FFmpeg。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class ComposeEpisodeJobHandler implements JobHandler {

    private final ShotRepository shotRepository;
    private final OutputRepository outputRepository;
    private final AssetStorage assetStorage;
    private final ObjectMapper objectMapper;

    // #region debug-point helper:send-event
    private void sendDbgEvent(String runId, String hypothesisId, String location, String msg, Object data) {
        try {
            String json = "{\"sessionId\":\"compose-video-corrupt\",\"runId\":\"" + runId + "\",\"hypothesisId\":\"" + hypothesisId + "\",\"location\":\"" + location + "\",\"msg\":\"[DEBUG] " + msg + "\",\"data\":" + (data != null ? objectMapper.writeValueAsString(data) : "{}") + ",\"ts\":" + System.currentTimeMillis() + "}";
            HttpClient.newHttpClient().send(HttpRequest.newBuilder(URI.create("http://127.0.0.1:7777/event")).header("Content-Type", "application/json").POST(HttpRequest.BodyPublishers.ofString(json)).build(), HttpResponse.BodyHandlers.discarding());
        } catch (Exception ignored) {}
    }
    // #endregion

    @Override
    public JobType getJobType() {
        return JobType.COMPOSE_EPISODE;
    }

    @Override
    public String execute(GenerationJob job) {
        Long episodeId = job.getTargetId();
        int[] targetSize = resolveTargetSize(job.getInput());
        log.info("Compose episode {} starting, target={}x{}", episodeId, targetSize[0], targetSize[1]);

        // 1. 查询分集所有分镜（按序号排序）
        List<Shot> shots = shotRepository.findByEpisodeIdOrderBySortOrderAsc(episodeId);
        if (shots.isEmpty()) {
            throw new RuntimeException("分集 " + episodeId + " 没有分镜，无法拼接");
        }

        // 2. 收集定稿视频
        List<String> videoFileRefs = new ArrayList<>();
        for (Shot shot : shots) {
            if (shot.getFinalOutputId() == null) continue;
            Output output = outputRepository.findById(shot.getFinalOutputId()).orElse(null);
            if (output == null || output.getType() != Output.Type.VIDEO) continue;
            if (output.getStatus() != Output.Status.FINAL) continue;
            videoFileRefs.add(output.getFileRef());
        }

        if (videoFileRefs.isEmpty()) {
            // #region debug-point H1:empty-videos
            sendDbgEvent("pre", "H1", "ComposeEpisodeJobHandler.execute:65", "No finalized videos found", java.util.Map.of("episodeId", episodeId, "shotsCount", shots.size()));
            // #endregion
            throw new RuntimeException("分集 " + episodeId + " 没有定稿视频，无法拼接");
        }

        log.info("Compose episode {}: collected {} finalized videos", episodeId, videoFileRefs.size());
        // #region debug-point H4:file-refs
        sendDbgEvent("pre", "H4", "ComposeEpisodeJobHandler.execute:68", "Collected video file refs", java.util.Map.of("episodeId", episodeId, "count", videoFileRefs.size(), "refs", videoFileRefs));
        // #endregion

        // 3. 用 JAVE2 内置 FFmpeg 拼接
        String composedFileRef = concatWithJave2(videoFileRefs, episodeId, targetSize[0], targetSize[1]);

        // #region debug-point H1:result-check
        if (composedFileRef != null) {
            boolean looksLikeJson = composedFileRef.startsWith("[");
            sendDbgEvent("pre", "H1", "ComposeEpisodeJobHandler.execute:74", "Compose returned result", java.util.Map.of("episodeId", episodeId, "fileRef", composedFileRef, "looksLikeJson", looksLikeJson, "startsWithSlash", composedFileRef.startsWith("/")));
            log.info("Compose episode {}: concat success, fileRef={}", episodeId, composedFileRef);
            return composedFileRef;
        }
        sendDbgEvent("pre", "H1", "ComposeEpisodeJobHandler.execute:78", "Fallback path triggered (composedFileRef is null)", java.util.Map.of("episodeId", episodeId));
        // #endregion

        // 4. 降级：返回视频列表 JSON
        log.warn("Compose episode {}: FFmpeg concat failed, falling back to video list", episodeId);
        try {
            String fallbackJson = objectMapper.writeValueAsString(videoFileRefs);
            // #region debug-point H1:fallback-result
            sendDbgEvent("pre", "H1", "ComposeEpisodeJobHandler.execute:82", "Fallback returning JSON", java.util.Map.of("episodeId", episodeId, "fallbackJson", fallbackJson));
            // #endregion
            return fallbackJson;
        } catch (Exception e) {
            throw new RuntimeException("Failed to serialize video list", e);
        }
    }

    /**
     * 解析成片输出画幅：优先取任务参数（画幅 + 清晰度），缺省 16:9 / 1080P
     */
    private int[] resolveTargetSize(String jobInput) {
        String aspectRatio = "16:9";
        String resolution = "1080P";
        if (jobInput != null && !jobInput.isBlank()) {
            try {
                com.fasterxml.jackson.databind.JsonNode node = objectMapper.readTree(jobInput);
                if (node.hasNonNull("aspectRatio")) aspectRatio = node.get("aspectRatio").asText();
                if (node.hasNonNull("resolution")) resolution = node.get("resolution").asText();
            } catch (Exception e) {
                log.warn("Cannot parse compose input, fallback to 16:9/1080P: {}", e.getMessage());
            }
        }
        int shortSide = "720P".equalsIgnoreCase(resolution) ? 720
                : "480P".equalsIgnoreCase(resolution) ? 480
                : "360P".equalsIgnoreCase(resolution) ? 360
                : 1080;
        double ratio = 16.0 / 9.0;
        String r = aspectRatio == null ? "" : aspectRatio.trim().toUpperCase();
        if ("RATIO_9_16".equals(r)) {
            ratio = 9.0 / 16.0;
        } else if ("RATIO_16_9".equals(r)) {
            ratio = 16.0 / 9.0;
        } else if (r.contains(":")) {
            String[] parts = r.split(":");
            try {
                ratio = Double.parseDouble(parts[0].trim()) / Double.parseDouble(parts[1].trim());
            } catch (Exception ignored) {
                // 保持默认 16:9
            }
        }
        int width;
        int height;
        if (ratio >= 1) {
            height = shortSide;
            width = (int) Math.round(shortSide * ratio);
        } else {
            width = shortSide;
            height = (int) Math.round(shortSide / ratio);
        }
        // libx264 要求偶数尺寸
        return new int[]{ Math.max(2, width - (width % 2)), Math.max(2, height - (height % 2)) };
    }

    /**
     * 使用 JAVE2 提供的内置 FFmpeg 可执行文件拼接视频
     */
    private String concatWithJave2(List<String> fileRefs, Long episodeId, int outWidth, int outHeight) {
        Path tmpDir = null;
        try {
            tmpDir = Files.createTempDirectory("compose-" + episodeId + "-");

            // 查找内置 FFmpeg 可执行文件路径
            DefaultFFMPEGLocator locator = new DefaultFFMPEGLocator();
            String ffmpegPath = locator.getExecutablePath();
            log.info("Using JAVE2 bundled FFmpeg at: {}", ffmpegPath);
            // #region debug-point H2:locator-result
            sendDbgEvent("pre", "H2", "ComposeEpisodeJobHandler.concatWithJave2:97", "DefaultFFMPEGLocator result", java.util.Map.of("ffmpegPath", ffmpegPath, "fileExists", new java.io.File(ffmpegPath).exists()));
            // #endregion

            // 下载所有视频到临时目录
            List<Path> downloadedFiles = new ArrayList<>();
            Path concatFile = tmpDir.resolve("concat.cfg");  // .txt 在企业 DLP(绿盾) 下会被透明加密，ffmpeg 读到密文报 Invalid data

            try (Writer w = new FileWriter(concatFile.toFile())) {
                for (int i = 0; i < fileRefs.size(); i++) {
                    String ref = fileRefs.get(i);
                    if (ref.startsWith("mock://")) {
                        log.warn("Skip mock video fileRef={}", ref);
                        return null;
                    }
                    try (InputStream in = assetStorage.get(ref)) {
                        if (in == null) {
                            log.warn("Cannot read fileRef={}, skip concat", ref);
                            return null;
                        }
                        Path local = tmpDir.resolve("video-" + i + ".mp4");
                        Files.copy(in, local, StandardCopyOption.REPLACE_EXISTING);
                        downloadedFiles.add(local);
                        // #region debug-point H4:file-downloaded
                        sendDbgEvent("pre", "H4", "ComposeEpisodeJobHandler.concatWithJave2:119", "Video file downloaded", java.util.Map.of("index", i, "ref", ref, "localPath", local.toString(), "fileSize", local.toFile().length()));
                        // #endregion
                        // concat 文件中路径使用正斜杠
                        String escapedPath = local.toAbsolutePath().toString().replace("\\", "/");
                        w.write("file '" + escapedPath.replace("'", "'\\''") + "'\n");
                    }
                }
            }

            if (downloadedFiles.isEmpty()) {
                // #region debug-point H4:empty-downloads
                sendDbgEvent("pre", "H4", "ComposeEpisodeJobHandler.concatWithJave2:128", "No files downloaded after mock/empty checks", java.util.Map.of("episodeId", episodeId));
                // #endregion
                return null;
            }

            // 多段拼接与单段归一化统一走 filter_complex：
            // 不写临时列表文件（企业 DLP 会加密由 java 写出的临时文本，
            // ffmpeg 读到密文报 "unknown keyword"），改用多输入 filter_complex 直接拼接。
            // 目标画幅随项目比例与清晰度变化（竖屏 9:16 / 横屏 16:9，720P / 1080P）。
            Path outputPath = tmpDir.resolve("composed-" + episodeId + "-" + UUID.randomUUID().toString().substring(0, 8) + ".mp4");
            List<String> cmd = new ArrayList<>();
            cmd.add(ffmpegPath);
            cmd.add("-y");
            for (Path p : downloadedFiles) {
                cmd.add("-i");
                cmd.add(p.toAbsolutePath().toString());
            }
            // 各段分辨率/像素格式可能不同，先统一到目标画幅（等比缩放 + 居中补边）再 concat
            StringBuilder fc = new StringBuilder();
            for (int i = 0; i < downloadedFiles.size(); i++) {
                fc.append("[").append(i).append(":v]")
                  .append("scale=").append(outWidth).append(":").append(outHeight).append(":force_original_aspect_ratio=decrease,")
                  .append("pad=").append(outWidth).append(":").append(outHeight).append(":(ow-iw)/2:(oh-ih)/2,setsar=1[v").append(i).append("];");
            }
            for (int i = 0; i < downloadedFiles.size(); i++) {
                fc.append("[v").append(i).append("]");
            }
            fc.append("concat=n=").append(downloadedFiles.size()).append(":v=1:a=0[out]");
            cmd.add("-filter_complex");
            cmd.add(fc.toString());
            cmd.add("-map");
            cmd.add("[out]");
            cmd.add("-c:v");
            cmd.add("libx264");
            cmd.add("-preset");
            cmd.add("veryfast");
            cmd.add("-crf");
            cmd.add("20");
            cmd.add("-pix_fmt");
            cmd.add("yuv420p");
            cmd.add("-an");
            cmd.add(outputPath.toAbsolutePath().toString());
            ProcessBuilder pb = new ProcessBuilder(cmd);
            pb.redirectErrorStream(true);
            Process process = pb.start();
            // 读取并日志输出
            try (BufferedReader reader = new BufferedReader(new InputStreamReader(process.getInputStream()))) {
                String line;
                while ((line = reader.readLine()) != null) {
                    log.debug("ffmpeg: {}", line);
                }
            }
            int exitCode = process.waitFor();
            // #region debug-point H3:ffmpeg-result
            boolean outputExists = outputPath.toFile().exists();
            long outputSize = outputExists ? outputPath.toFile().length() : 0;
            sendDbgEvent("pre", "H3", "ComposeEpisodeJobHandler.concatWithJave2:155", "FFmpeg concat result", java.util.Map.of("exitCode", exitCode, "outputPath", outputPath.toString(), "outputExists", outputExists, "outputSize", outputSize, "outWidth", outWidth, "outHeight", outHeight));
            // #endregion
            if (exitCode != 0) {
                log.warn("ffmpeg exited with code {}", exitCode);
                return null;
            }

            // 存储合成后的文件
            try (InputStream in = new FileInputStream(outputPath.toFile())) {
                String storedRef = assetStorage.put(in, "video/mp4", "episode", String.valueOf(episodeId));
                // #region debug-point H1:stored-result
                sendDbgEvent("pre", "H1", "ComposeEpisodeJobHandler.concatWithJave2:163", "Stored composed file", java.util.Map.of("storedRef", storedRef, "inputFileSize", outputPath.toFile().length()));
                // #endregion
                return storedRef;
            }
        } catch (Exception e) {
            log.warn("FFmpeg concat failed: {}", e.getMessage());
            return null;
        } finally {
            if (tmpDir != null) {
                try {
                    try (var paths = Files.walk(tmpDir)) {
                        paths.sorted(java.util.Comparator.reverseOrder())
                                .forEach(p -> {
                                    try { Files.deleteIfExists(p); } catch (IOException ignored) {}
                                });
                    }
                } catch (Exception ignored) {}
            }
        }
    }

    @Override
    public long getTimeoutMs() {
        return 600_000; // 10 分钟
    }

    @Override
    public boolean isRetryable() {
        return false; // 拼接不重试，重新发起即可
    }
}
