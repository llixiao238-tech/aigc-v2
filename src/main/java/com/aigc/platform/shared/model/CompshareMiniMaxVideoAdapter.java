package com.aigc.platform.shared.model;

import com.aigc.platform.shared.storage.AssetStorage;
import com.aigc.platform.shared.token.TokenPricing;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.awt.image.BufferedImage;
import javax.imageio.ImageIO;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * 视频适配器 —— 优云智算 MiniMax H3（providerKey = compshare-minimax）
 *
 * 协议（优云智算托管版 MiniMax H3 视频任务 API）：
 *   POST {base}/minimax/v2/video_generation            提交任务，返回 task_id
 *   GET  {base}/minimax/v2/query/video_generation/{id} 轮询状态，成功时 content.url 给视频地址
 *
 * 计费口径（与「不浪费额度」直接相关）：
 * - 创建时按预估消耗**预占**积分，任务 succeeded 才真扣；failed / cancelled / blocked 释放预占
 * - use_context_ir=true 每条任务额外 +5 积分，故默认关闭，由 params.useContextIr 显式开启
 * - 分辨率决定单价：480P 5 / 768P 10 / 1080P 19 / 2K 20 / 4K 22（积分每秒）
 *
 * 与 TokenHub 适配器的差别只在端点与响应外壳（本接口把任务对象包在 task 字段里）。
 */
@Slf4j
@Component
public class CompshareMiniMaxVideoAdapter implements ModelAdapter {

    private final ObjectMapper objectMapper = new ObjectMapper();

    private final ApiKeyResolver apiKeyResolver;
    private final AssetStorage assetStorage;

    /** 积分计价器：视频按供应商返回的档位 × 秒数计费 */
    private final TokenPricing tokenPricing;

    private final HttpClient httpClient;
    private final HttpClient downloadClient;

    private static final String PROVIDER_KEY = "compshare-minimax";
    private static final String DEFAULT_MODEL = "MiniMax-H3";
    private static final String LITE_MODEL = "minimax-h3-lite";
    private static final String SUBMIT_PATH = "/minimax/v2/video_generation";
    private static final String QUERY_PATH = "/minimax/v2/query/video_generation/";

    /** 轮询间隔（秒） */
    private static final int POLL_INTERVAL_SECONDS = 5;
    /** 最大轮询时长（秒）：H3 生成 + 超分排队，给 9 分钟 */
    private static final int MAX_POLL_SECONDS = 540;
    /** 档位无法识别时的兜底积分（与 TokenPricing 的兜底保持一致，避免两处口径漂移） */
    private static final int TOKEN_FALLBACK = 200;

    /* ============ 参考素材约束（优云 MiniMax H3「全能参考」官方上限）============ */
    /** 图片最多 9 张 */
    private static final int MAX_REF_IMAGES = 9;
    /** 视频最多 3 段（每段 2~15.08 秒，合计不超过 15.08 秒） */
    private static final int MAX_REF_VIDEOS = 3;
    /** 参考视频累计时长上限（秒）：供应商按 ReferenceVideoDuration 校验，超了直接 220 拒绝 */
    private static final double MAX_REF_VIDEO_SECONDS = 15.08;
    /** 音频最多 3 段 */
    private static final int MAX_REF_AUDIOS = 3;
    /** 素材合计最多 12 个 */
    private static final int MAX_REF_TOTAL = 12;
    /** 参考图宽高必须在 256~5760 像素 */
    private static final int MIN_IMAGE_SIDE = 256;
    private static final int MAX_IMAGE_SIDE = 5760;
    /** 参考图宽高比必须在 0.4~2.5 */
    private static final double MIN_IMAGE_ASPECT = 0.4;
    private static final double MAX_IMAGE_ASPECT = 2.5;
    /** 单个素材原始字节上限：视频走 Base64 内联，超过 20MB 会让请求体过大 */
    private static final long MAX_REF_BYTES = 20L * 1024 * 1024;

    private static final Set<String> IMAGE_EXTENSIONS = Set.of("png", "jpg", "jpeg", "webp", "bmp");
    private static final Set<String> VIDEO_EXTENSIONS = Set.of("mp4", "webm", "mov", "m4v");
    private static final Set<String> AUDIO_EXTENSIONS = Set.of("mp3", "wav", "m4a", "aac", "ogg");

    /** 成功状态（大小写不敏感） */
    private static final Set<String> SUCCESS_STATUS = Set.of("succeeded", "success", "completed", "done", "finished");
    /** 失败终态（blocked = 审核拦截，同样释放预占） */
    private static final Set<String> FAIL_STATUS = Set.of("failed", "fail", "error", "cancelled", "canceled", "blocked");

    /** 视频地址候选路径（成功时 content.url 是官方字段，其余为兼容兜底） */
    private static final String[] VIDEO_URL_PATHS = {
            "task.content.url", "content.url", "task.video_url", "video_url",
            "task.output.url", "output.url", "task.content.video_url", "url"
    };
    /** 失败原因候选路径 */
    private static final String[] ERROR_PATHS = {
            "task.error.message", "error.message", "task.error.code", "error.code",
            "Message", "message", "task.error"
    };

    /**
     * 供应商实扣计费参数候选路径。
     *
     * <p>优云 MiniMax H3 任务详情返回的是「实际下发的档位与秒数」，不是积分数字
     * （图像接口才回 point_cost）。所以视频侧按供应商返回的 resolution / duration
     * 复算：请求 10 秒被服务端截成 5 秒、或请求 720P 被归一为 768P，都以供应商为准，
     * 避免用请求参数计费造成的多扣 / 少扣。
     */
    private static final String[] PROVIDER_RESOLUTION_PATHS = {
            "task.resolution", "resolution", "task.video_resolution", "video_resolution"
    };
    private static final String[] PROVIDER_DURATION_PATHS = {
            "task.duration", "duration", "task.usage.total_seconds", "usage.total_seconds",
            "task.usage.output_seconds", "usage.output_seconds"
    };

    public CompshareMiniMaxVideoAdapter(ApiKeyResolver apiKeyResolver, AssetStorage assetStorage,
                                        TokenPricing tokenPricing) {
        this.apiKeyResolver = apiKeyResolver;
        this.assetStorage = assetStorage;
        this.tokenPricing = tokenPricing;

        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(10))
                .build();
        this.downloadClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(10))
                .build();

        log.info("CompshareMiniMaxVideoAdapter initialized (providerKey={})", PROVIDER_KEY);
    }

    @Override
    public Modality getModality() {
        return Modality.VIDEO;
    }

    @Override
    public String getProviderKey() {
        return PROVIDER_KEY;
    }

    @Override
    public ModelResponse invoke(ModelRequest request) {
        String scene = request.getScene() != null ? request.getScene() : "default";
        ApiKeyResolver.ResolvedCredential cred = apiKeyResolver.resolve(request, PROVIDER_KEY);
        String authHeader = cred.authHeader();

        String requestedModel = getStringParam(request, "model", "");
        String useModel = requestedModel;
        if (!isH3Model(useModel)) {
            // 平台未注册的通道（例如学生仍选着豆包 Seedance）会被路由回落本适配器，
            // 若把豆包的模型名原样发给优云，会被 400 拒绝（model must be "MiniMax-H3"）。
            // 这里按本通道的合法模型名纠正，保证「能出片」，并留日志便于排查。
            useModel = cred.modelId() != null && isH3Model(cred.modelId())
                    ? cred.modelId()
                    : DEFAULT_MODEL;
            if (!requestedModel.isBlank()) {
                log.warn("模型 {} 不属于 MiniMax H3 通道（仅支持 {} / {}），已按 {} 生成",
                        requestedModel, DEFAULT_MODEL, LITE_MODEL, useModel);
            }
        }

        String submitUrl = cred.fullUrl() ? cred.base() : cred.base() + SUBMIT_PATH;

        log.info("Calling Compshare MiniMax H3 model={} scene={} promptLen={} keySource={}",
                useModel, scene,
                request.getPrompt() != null ? request.getPrompt().length() : 0,
                cred.userOwned() ? "USER" : "PLATFORM");

        try {
            String prompt = request.getPrompt() != null ? request.getPrompt() : "";
            Map<String, Object> body = buildBody(request, useModel, prompt);

            HttpResponse<String> submitResp = postJson(submitUrl, authHeader, body);
            String submitBody = submitResp.body() == null ? "" : submitResp.body();

            // 降级：个别模式（如首尾帧）不接受 ratio，去掉后按服务端自适应重试一次，
            // 宁可比例不理想也不让学生直接看到任务失败。
            if (submitResp.statusCode() >= 400 && body.containsKey("ratio")) {
                log.warn("H3 带 ratio={} 提交被拒（HTTP {}），去掉 ratio 重试：{}",
                        body.get("ratio"), submitResp.statusCode(), snippet(submitBody));
                Map<String, Object> retryBody = new LinkedHashMap<>(body);
                retryBody.remove("ratio");
                submitResp = postJson(submitUrl, authHeader, retryBody);
                submitBody = submitResp.body() == null ? "" : submitResp.body();
            }

            if (submitResp.statusCode() >= 400) {
                throw new RuntimeException("提交任务被拒绝（HTTP " + submitResp.statusCode() + "）："
                        + readableError(submitBody));
            }

            JsonNode submitRoot = objectMapper.readTree(submitBody);
            String taskId = pickFirst(submitRoot, "task_id", "task.id", "id", "data.task_id", "data.id");
            if (taskId.isEmpty()) {
                throw new RuntimeException("提交任务未返回任务号: " + snippet(submitBody));
            }
            log.info("MiniMax H3 task submitted: taskId={} model={}", taskId, useModel);

            String queryUrl = cred.fullUrl()
                    ? submitUrl + "/" + taskId
                    : cred.base() + QUERY_PATH + taskId;
            VideoOutcome outcome = pollTask(queryUrl, authHeader, taskId);

            String fileRef = downloadAndStore(outcome.videoUrl(), request);
            log.info("MiniMax H3 video stored as fileRef={}", fileRef);

            // 按供应商返回的档位与秒数计费（拿不到时回落到请求参数），不再固定 200
            String billedResolution = outcome.resolution().isBlank()
                    ? getStringParam(request, "resolution", null)
                    : outcome.resolution();
            Integer billedDuration = outcome.duration() > 0
                    ? Integer.valueOf(outcome.duration())
                    : toInt(getParam(request, "duration"));
            String billedModel = getStringParam(request, "model", "MiniMax-H3");
            TokenPricing.Quote quote = tokenPricing.quoteVideo(billedModel, billedResolution, billedDuration, 1);
            int billedTokens = quote.fallback() ? TOKEN_FALLBACK : quote.tokens();
            log.info("MiniMax H3 billing: model={} providerResolution={} providerDuration={} -> tier={} seconds={} tokens={} fallback={}",
                    billedModel, outcome.resolution(), outcome.duration(), quote.tier(), quote.seconds(), billedTokens, quote.fallback());

            return ModelResponse.builder()
                    .content(fileRef)
                    .tokenCount(billedTokens)
                    .estimated(false)
                    .providerTaskId(taskId)
                    .model(billedModel)
                    .provider("compshare-minimax")
                    .build();

        } catch (Exception e) {
            log.error("Compshare MiniMax H3 call failed: {}", e.getMessage(), e);
            String detail = com.aigc.platform.shared.task.JobFailureTranslator.toFriendlyMessage(e.getMessage());
            String message = (detail.startsWith("视频生成失败") || detail.startsWith("触发"))
                    ? detail
                    : "视频生成失败: " + detail;
            if (cred.userOwned()) {
                message += "\n[提示] 本次调用使用你在「账户中心 → 模型接入」配置的自定义模型 API Key，请检查配置是否有效";
            }
            throw new RuntimeException(message, e);
        }
    }

    /**
     * 请求体（H3 content 数组格式）
     *
     * 参考素材按真实类型分流：图片走 image_url，视频走 video_url（role=reference_video），
     * 音频走 audio_url；首帧 / 首尾帧模式只接受图片（优云明确「首尾帧与参考素材不可混用」）。
     * 本地素材转 Base64 Data URI 内联，避免依赖平台公网可达性（/api/files 需要登录）。
     */
    private Map<String, Object> buildBody(ModelRequest request, String useModel, String prompt) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("model", useModel);

        List<Map<String, Object>> content = new ArrayList<>();
        content.add(Map.of("type", "text", "text", prompt));

        String mode = getStringParam(request, "mode", "reference");
        List<AssetRef> refs = request.getReferences();
        boolean hasRefs = refs != null && !refs.isEmpty();
        if (hasRefs) {
            switch (mode) {
                case "first-frame" -> addFrame(content, refs.get(0), "first_frame", "首帧");
                case "first-last-frame" -> {
                    addFrame(content, refs.get(0), "first_frame", "首帧");
                    if (refs.size() > 1) {
                        addFrame(content, refs.get(1), "last_frame", "尾帧");
                    }
                }
                default -> addReferences(content, refs);
            }
        }
        body.put("content", content);

        body.put("resolution", mapResolution(getStringParam(request, "resolution", null)));

        Integer duration = toInt(getParam(request, "duration"));
        body.put("duration", clampDuration(duration));

        // 画幅必须始终按用户选择下发。
        // 改造前是「有参考素材就不传 ratio，由服务端按素材自适应」，结果学生选了 9:16、
        // 参考图是横图，成片就变成 16:9（课堂实测反馈）。
        // 参考模式默认 adaptive（仍交给服务端按素材自适应），但用户明确选了比例时以用户为准；
        // 若供应商在某些模式不接受 ratio，提交处会去掉 ratio 自动重试一次。
        String ratio = getStringParam(request, "aspectRatio",
                getStringParam(request, "ratio", hasRefs ? "adaptive" : "16:9"));
        body.put("ratio", mapRatio(ratio));

        boolean audioOn = !Boolean.FALSE.equals(getParam(request, "audioOn"));
        body.put("mute_audio", !audioOn);
        body.put("aigc_watermark", false);
        // 提示词优化每条任务 +5 积分，默认关闭，需要时由调用方显式开启
        body.put("use_context_ir", "true".equalsIgnoreCase(getStringParam(request, "useContextIr", "false")));
        return body;
    }

    /* ============================ 参考素材 ============================ */

    /** 首帧 / 尾帧：只接受图片，视频或音频在这里就拦下，避免供应商返回难懂的 RetCode */
    private void addFrame(List<Map<String, Object>> content, AssetRef ref, String role, String roleLabel) {
        String name = displayName(ref);
        RefKind kind = kindOf(ref);
        if (kind != RefKind.IMAGE) {
            throw new RuntimeException(roleLabel + "必须是图片，「" + name + "」是"
                    + kindLabel(kind) + "；如需用视频定动作，请切换到「参考」模式");
        }
        content.add(Map.of(
                "type", "image_url",
                "image_url", Map.of("url", imageUrl(ref, name)),
                "role", role));
    }

    /**
     * 参考模式：按素材类型分别发送。
     *
     * 改造前所有素材一律当图片发（mime 硬编码 image/png），把 mp4 的字节塞进 image_url，
     * 优云按图片嗅探失败后返回 RetCode 230 ReferenceImageFileKind not available，
     * 学生看到的就是「用参考视频生视频必报错」。
     */
    private void addReferences(List<Map<String, Object>> content, List<AssetRef> refs) {
        int images = 0;
        int videos = 0;
        int audios = 0;
        double videoSeconds = 0;
        List<String> videoDurations = new ArrayList<>();
        List<String> rejected = new ArrayList<>();

        for (AssetRef ref : refs) {
            String name = displayName(ref);
            RefKind kind = kindOf(ref);

            if (kind == RefKind.UNSUPPORTED) {
                rejected.add(name);
                continue;
            }
            if (kind == RefKind.IMAGE) {
                if (images >= MAX_REF_IMAGES) {
                    throw new RuntimeException("参考图片最多 " + MAX_REF_IMAGES + " 张，「" + name
                            + "」已超出上限，请移除部分图片后再试");
                }
                content.add(Map.of(
                        "type", "image_url",
                        "image_url", Map.of("url", imageUrl(ref, name)),
                        "role", "reference_image"));
                images++;
            } else if (kind == RefKind.VIDEO) {
                if (videos >= MAX_REF_VIDEOS) {
                    throw new RuntimeException("参考视频最多 " + MAX_REF_VIDEOS + " 段，「" + name
                            + "」已超出上限，请移除部分视频后再试");
                }
                double seconds = referenceVideoSeconds(ref, name);
                if (seconds > 0) {
                    videoSeconds += seconds;
                    videoDurations.add(String.format(Locale.ROOT, "%s %.1f 秒", name, seconds));
                }
                content.add(Map.of(
                        "type", "video_url",
                        "video_url", Map.of("url", videoUrl(ref, name)),
                        "role", "reference_video"));
                videos++;
            } else {
                if (audios >= MAX_REF_AUDIOS) {
                    throw new RuntimeException("参考音频最多 " + MAX_REF_AUDIOS + " 段，「" + name
                            + "」已超出上限，请移除部分音频后再试");
                }
                content.add(Map.of(
                        "type", "audio_url",
                        "audio_url", Map.of("url", audioUrl(ref, name)),
                        "role", "reference_audio"));
                audios++;
            }

            if (images + videos + audios > MAX_REF_TOTAL) {
                throw new RuntimeException("参考素材合计最多 " + MAX_REF_TOTAL + " 个，当前已超出，请减少素材后再试");
            }
        }

        if (images + videos + audios == 0) {
            throw new RuntimeException("参考素材里没有可用的文件（" + String.join("、", rejected)
                    + "）。H3 只支持图片 / 视频 / 音频，请更换素材");
        }
        // 供应商按「参考视频累计时长」校验（ReferenceVideoDuration），超限返回 RetCode 220，
        // 报错文案是英文参数名，学生看不懂；这里提前拦下并给出可执行的改法
        if (videoSeconds > MAX_REF_VIDEO_SECONDS) {
            throw new RuntimeException("参考视频合计 "
                    + String.format(Locale.ROOT, "%.1f", videoSeconds)
                    + " 秒，超过 MiniMax H3 允许的 15 秒上限（" + String.join("、", videoDurations)
                    + "）。参考视频按累计时长计算，请裁剪到合计 15 秒以内，或只保留一段后重试");
        }
        log.info("H3 references resolved: images={}, videos={}, audios={}, skipped={}:{}",
                images, videos, audios, rejected.size(), rejected);
    }

    /** 图片：本地文件先校验尺寸与比例（优云要求 256~5760 像素、宽高比 0.4~2.5） */
    private String imageUrl(AssetRef ref, String name) {
        String fileRef = ref.getFileRef();
        if (fileRef == null) {
            throw new RuntimeException("参考图「" + name + "」没有文件地址");
        }
        if (fileRef.startsWith("http")) {
            return fileRef;
        }
        byte[] bytes = readAssetBytes(fileRef, name);
        int[] size = imageSize(bytes);
        if (size == null) {
            throw new RuntimeException("参考图「" + name + "」无法识别（文件可能损坏，或不是有效的图片格式）");
        }
        int width = size[0];
        int height = size[1];
        if (width <= 0 || height <= 0) {
            // 认得出是图片、但没解析出尺寸（少见编码），交给优云判，别在这里拦学生
            log.warn("参考图「{}」({}) 未解析出像素尺寸，跳过尺寸校验直接提交", name, imageMime(fileRef));
        } else {
            if (width < MIN_IMAGE_SIDE || height < MIN_IMAGE_SIDE
                    || width > MAX_IMAGE_SIDE || height > MAX_IMAGE_SIDE) {
                throw new RuntimeException("参考图「" + name + "」尺寸 " + width + "×" + height
                        + "，超出优云允许的 " + MIN_IMAGE_SIDE + "~" + MAX_IMAGE_SIDE + " 像素，请换一张或先裁剪");
            }
            double aspect = (double) width / (double) height;
            if (aspect < MIN_IMAGE_ASPECT || aspect > MAX_IMAGE_ASPECT) {
                throw new RuntimeException("参考图「" + name + "」宽高比 " + String.format(Locale.ROOT, "%.2f", aspect)
                        + "，超出允许的 " + MIN_IMAGE_ASPECT + "~" + MAX_IMAGE_ASPECT + "（太扁或太细长），请先裁剪");
            }
        }
        return "data:" + imageMime(fileRef) + ";base64," + Base64.getEncoder().encodeToString(bytes);
    }

    /**
     * 读取图片像素尺寸。返回 {宽, 高}；{0, 0} 表示认得出是图片但没解析出尺寸；null 表示完全认不出。
     *
     * 先用 ImageIO 兜 PNG/JPEG/GIF/BMP，失败再按文件头解析 —— JDK 默认不带 WEBP 解码器，
     * 而画布里的参考图有相当比例是 WEBP，只用 ImageIO 会把正常文件误判成「文件损坏」。
     */
    private static int[] imageSize(byte[] bytes) {
        if (bytes == null || bytes.length < 16) {
            return null;
        }
        try {
            BufferedImage image = ImageIO.read(new ByteArrayInputStream(bytes));
            if (image != null && image.getWidth() > 0 && image.getHeight() > 0) {
                return new int[]{image.getWidth(), image.getHeight()};
            }
        } catch (IOException | RuntimeException ignored) {
            // ImageIO 不认这个编码，转头部解析
        }
        return headerSize(bytes);
    }

    private static int[] headerSize(byte[] b) {
        // PNG：IHDR 的宽高固定在第 16~23 字节
        if (b.length >= 24 && (b[0] & 0xFF) == 0x89
                && b[1] == 'P' && b[2] == 'N' && b[3] == 'G') {
            return new int[]{be32(b, 16), be32(b, 20)};
        }
        // WEBP：RIFF....WEBP 后面是块列表
        if (b.length >= 20 && b[0] == 'R' && b[1] == 'I' && b[2] == 'F' && b[3] == 'F'
                && b[8] == 'W' && b[9] == 'E' && b[10] == 'B' && b[11] == 'P') {
            int[] webp = webpSize(b);
            return webp != null ? webp : new int[]{0, 0};
        }
        // GIF
        if (b.length >= 10 && b[0] == 'G' && b[1] == 'I' && b[2] == 'F') {
            return new int[]{le16(b, 6), le16(b, 8)};
        }
        // BMP
        if (b.length >= 26 && b[0] == 'B' && b[1] == 'M') {
            return new int[]{Math.abs(le32(b, 18)), Math.abs(le32(b, 22))};
        }
        // JPEG：扫到 SOFn 段才有宽高
        if (b.length >= 4 && (b[0] & 0xFF) == 0xFF && (b[1] & 0xFF) == 0xD8) {
            int[] jpeg = jpegSize(b);
            return jpeg != null ? jpeg : new int[]{0, 0};
        }
        return null;
    }

    /** WEBP 尺寸：VP8X 存画布尺寸，VP8（有损）/ VP8L（无损）存码流头 */
    private static int[] webpSize(byte[] b) {
        int pos = 12;
        while (pos + 8 <= b.length) {
            int data = pos + 8;
            boolean vp8x = b[pos] == 'V' && b[pos + 1] == 'P' && b[pos + 2] == '8' && b[pos + 3] == 'X';
            boolean vp8 = b[pos] == 'V' && b[pos + 1] == 'P' && b[pos + 2] == '8' && b[pos + 3] == ' ';
            boolean vp8l = b[pos] == 'V' && b[pos + 1] == 'P' && b[pos + 2] == '8' && b[pos + 3] == 'L';
            if (vp8x && data + 10 <= b.length) {
                int w = 1 + (b[data + 4] & 0xFF) + ((b[data + 5] & 0xFF) << 8) + ((b[data + 6] & 0xFF) << 16);
                int h = 1 + (b[data + 7] & 0xFF) + ((b[data + 8] & 0xFF) << 8) + ((b[data + 9] & 0xFF) << 16);
                if (w > 0 && h > 0) {
                    return new int[]{w, h};
                }
            }
            if (vp8 && data + 10 <= b.length) {
                int w = le16(b, data + 6) & 0x3FFF;
                int h = le16(b, data + 8) & 0x3FFF;
                if (w > 0 && h > 0) {
                    return new int[]{w, h};
                }
            }
            if (vp8l && data + 5 <= b.length) {
                long bits = (b[data + 1] & 0xFFL) | ((b[data + 2] & 0xFFL) << 8)
                        | ((b[data + 3] & 0xFFL) << 16) | ((b[data + 4] & 0xFFL) << 24);
                int w = (int) (bits & 0x3FFFL) + 1;
                int h = (int) ((bits >>> 14) & 0x3FFFL) + 1;
                if (w > 0 && h > 0) {
                    return new int[]{w, h};
                }
            }
            long chunkSize = le32u(b, pos + 4);
            long advance = 8 + chunkSize + (chunkSize & 1L);
            if (advance <= 8) {
                break;
            }
            pos += (int) advance;
        }
        return null;
    }

    /** JPEG 尺寸：逐段扫到 SOF0~SOF15（跳过 DHT / JPG / DAC） */
    private static int[] jpegSize(byte[] b) {
        int pos = 2;
        while (pos + 9 < b.length) {
            if ((b[pos] & 0xFF) != 0xFF) {
                pos++;
                continue;
            }
            int marker = b[pos + 1] & 0xFF;
            if (marker == 0xD8 || marker == 0x01 || (marker >= 0xD0 && marker <= 0xD7)) {
                pos += 2;
                continue;
            }
            int len = be16(b, pos + 2);
            if (len < 2) {
                break;
            }
            boolean isSof = marker >= 0xC0 && marker <= 0xCF
                    && marker != 0xC4 && marker != 0xC8 && marker != 0xCC;
            if (isSof) {
                return new int[]{be16(b, pos + 7), be16(b, pos + 5)};
            }
            pos += 2 + len;
        }
        return null;
    }

    private static int be16(byte[] b, int i) {
        return ((b[i] & 0xFF) << 8) | (b[i + 1] & 0xFF);
    }

    private static int be32(byte[] b, int i) {
        return ((b[i] & 0xFF) << 24) | ((b[i + 1] & 0xFF) << 16)
                | ((b[i + 2] & 0xFF) << 8) | (b[i + 3] & 0xFF);
    }

    private static int le16(byte[] b, int i) {
        return (b[i] & 0xFF) | ((b[i + 1] & 0xFF) << 8);
    }

    private static int le32(byte[] b, int i) {
        return (b[i] & 0xFF) | ((b[i + 1] & 0xFF) << 8)
                | ((b[i + 2] & 0xFF) << 16) | ((b[i + 3] & 0xFF) << 24);
    }

    private static long le32u(byte[] b, int i) {
        return (b[i] & 0xFFL) | ((b[i + 1] & 0xFFL) << 8)
                | ((b[i + 2] & 0xFFL) << 16) | ((b[i + 3] & 0xFFL) << 24);
    }

    /** 视频：只支持 MP4（优云参考视频走 MP4 Base64），webm/mov 需先转码 */
    private String videoUrl(AssetRef ref, String name) {
        String fileRef = ref.getFileRef();
        if (fileRef == null) {
            throw new RuntimeException("参考视频「" + name + "」没有文件地址");
        }
        if (fileRef.startsWith("http")) {
            return fileRef;
        }
        String ext = extensionOf(fileRef);
        if (!"mp4".equals(ext)) {
            throw new RuntimeException("参考视频「" + name + "」是 " + ext + " 格式，优云参考视频只接受 MP4，请先转成 MP4");
        }
        byte[] bytes = readAssetBytes(fileRef, name);
        if (bytes.length > MAX_REF_BYTES) {
            throw new RuntimeException("参考视频「" + name + "」约 " + (bytes.length / 1024 / 1024)
                    + "MB，超过单段 " + (MAX_REF_BYTES / 1024 / 1024) + "MB 上限，请换短一点的片段");
        }
        return "data:video/mp4;base64," + Base64.getEncoder().encodeToString(bytes);
    }

    /**
     * 读取本地参考视频的时长（秒）。远端地址或解析不出时返回 0（交给供应商判定，避免误拦）。
     */
    private double referenceVideoSeconds(AssetRef ref, String name) {
        String fileRef = ref.getFileRef();
        if (fileRef == null || fileRef.startsWith("http")) {
            return 0;
        }
        if (!"mp4".equals(extensionOf(fileRef))) {
            return 0;
        }
        try {
            return mp4DurationSeconds(readAssetBytes(fileRef, name));
        } catch (RuntimeException e) {
            log.warn("参考视频「{}」时长解析失败，跳过累计时长校验：{}", name, e.getMessage());
            return 0;
        }
    }

    /** 解析 MP4 的 moov/mvhd 得到时长（秒）；非 MP4 或解析失败返回 0 */
    private static double mp4DurationSeconds(byte[] data) {
        if (data == null || data.length < 16) {
            return 0;
        }
        int pos = 0;
        int end = data.length;
        while (pos + 8 <= end) {
            long size = readU32(data, pos);
            String type = new String(data, pos + 4, 4, StandardCharsets.ISO_8859_1);
            int header = 8;
            if (size == 1) {
                if (pos + 16 > end) {
                    break;
                }
                size = readU64(data, pos + 8);
                header = 16;
            } else if (size == 0) {
                size = end - pos;
            }
            int boxEnd = (int) Math.min(end, pos + size);
            if ("moov".equals(type)) {
                return mvhdDuration(data, pos + header, boxEnd);
            }
            if (size <= 0) {
                break;
            }
            pos += size;
        }
        return 0;
    }

    private static double mvhdDuration(byte[] data, int start, int end) {
        int pos = start;
        while (pos + 8 <= end) {
            long size = readU32(data, pos);
            String type = new String(data, pos + 4, 4, StandardCharsets.ISO_8859_1);
            int header = 8;
            if (size == 1) {
                if (pos + 16 > end) {
                    break;
                }
                size = readU64(data, pos + 8);
                header = 16;
            } else if (size == 0) {
                size = end - pos;
            }
            if ("mvhd".equals(type)) {
                int p = pos + header;
                if (p + 20 > data.length) {
                    return 0;
                }
                boolean v1 = (data[p] & 0xFF) == 1;
                long timescale = v1 ? readU32(data, p + 20) : readU32(data, p + 12);
                long duration = v1 ? readU64(data, p + 24) : readU32(data, p + 16);
                return timescale > 0 ? (double) duration / timescale : 0;
            }
            if (size <= 0) {
                break;
            }
            pos += size;
        }
        return 0;
    }

    private static long readU32(byte[] data, int pos) {
        if (pos + 4 > data.length) {
            return 0;
        }
        return ((long) (data[pos] & 0xFF) << 24)
                | ((long) (data[pos + 1] & 0xFF) << 16)
                | ((long) (data[pos + 2] & 0xFF) << 8)
                | (data[pos + 3] & 0xFF);
    }

    private static long readU64(byte[] data, int pos) {
        if (pos + 8 > data.length) {
            return 0;
        }
        return (readU32(data, pos) << 32) | readU32(data, pos + 4);
    }

    private String audioUrl(AssetRef ref, String name) {        String fileRef = ref.getFileRef();
        if (fileRef == null) {
            throw new RuntimeException("参考音频「" + name + "」没有文件地址");
        }
        if (fileRef.startsWith("http")) {
            return fileRef;
        }
        byte[] bytes = readAssetBytes(fileRef, name);
        if (bytes.length > MAX_REF_BYTES) {
            throw new RuntimeException("参考音频「" + name + "」超过单段 " + (MAX_REF_BYTES / 1024 / 1024) + "MB 上限");
        }
        return "data:" + audioMime(fileRef) + ";base64," + Base64.getEncoder().encodeToString(bytes);
    }

    private byte[] readAssetBytes(String fileRef, String name) {
        try (InputStream is = assetStorage.get(fileRef)) {
            if (is == null) {
                throw new RuntimeException("参考素材「" + name + "」文件不存在（" + fileRef + "）");
            }
            return is.readAllBytes();
        } catch (RuntimeException e) {
            throw e;
        } catch (Exception e) {
            throw new RuntimeException("参考素材「" + name + "」读取失败：" + e.getMessage());
        }
    }

    /** 本通道认的模型名（优云只接受 MiniMax-H3 与 minimax-h3-lite，大小写不敏感） */
    private static boolean isH3Model(String model) {
        if (model == null) {
            return false;
        }
        String m = model.trim().toLowerCase(Locale.ROOT).replace('_', '-');
        return DEFAULT_MODEL.toLowerCase(Locale.ROOT).equals(m) || LITE_MODEL.equals(m);
    }

    /** 素材类型判定：优先 contentType，缺失时按扩展名 */
    private static RefKind kindOf(AssetRef ref) {
        if (ref == null) {
            return RefKind.UNSUPPORTED;
        }
        // 扩展名优先：扩展名是用户实际拖进来的文件类型，比上游推测的 contentType 更可靠
        // （历史上 guessContentType 把所有未知扩展名兜底成 image/png，导致 mp4 被当图片）
        String ext = extensionOf(ref.getFileRef());
        if (IMAGE_EXTENSIONS.contains(ext)) return RefKind.IMAGE;
        if (VIDEO_EXTENSIONS.contains(ext)) return RefKind.VIDEO;
        if (AUDIO_EXTENSIONS.contains(ext)) return RefKind.AUDIO;
        String ct = ref.getContentType() == null ? "" : ref.getContentType().trim().toLowerCase(Locale.ROOT);
        if (ct.startsWith("image/")) return RefKind.IMAGE;
        if (ct.startsWith("video/")) return RefKind.VIDEO;
        if (ct.startsWith("audio/")) return RefKind.AUDIO;
        return RefKind.UNSUPPORTED;
    }

    private static String kindLabel(RefKind kind) {
        return switch (kind) {
            case IMAGE -> "图片";
            case VIDEO -> "视频";
            case AUDIO -> "音频";
            default -> "不支持的文件类型";
        };
    }

    private static String imageMime(String fileRef) {
        String ext = extensionOf(fileRef);
        return switch (ext) {
            case "jpg", "jpeg" -> "image/jpeg";
            case "webp" -> "image/webp";
            case "bmp" -> "image/bmp";
            default -> "image/png";
        };
    }

    private static String audioMime(String fileRef) {
        String ext = extensionOf(fileRef);
        return switch (ext) {
            case "wav" -> "audio/wav";
            case "m4a" -> "audio/mp4";
            case "aac" -> "audio/aac";
            case "ogg" -> "audio/ogg";
            default -> "audio/mpeg";
        };
    }

    private static String extensionOf(String fileRef) {
        if (fileRef == null) {
            return "";
        }
        String clean = fileRef;
        int q = clean.indexOf('?');
        if (q >= 0) {
            clean = clean.substring(0, q);
        }
        int dot = clean.lastIndexOf('.');
        return dot < 0 ? "" : clean.substring(dot + 1).toLowerCase(Locale.ROOT);
    }

    private static String displayName(AssetRef ref) {
        if (ref == null || ref.getFileRef() == null) {
            return "未命名素材";
        }
        String fileRef = ref.getFileRef();
        int slash = fileRef.lastIndexOf('/');
        return slash < 0 ? fileRef : fileRef.substring(slash + 1);
    }

    private enum RefKind { IMAGE, VIDEO, AUDIO, UNSUPPORTED }

    /**
     * 轮询任务直到终态或超时
     *
     * 状态机：queued / running 继续轮询；succeeded 取 content.url；failed / cancelled / blocked 终止。
     * 查询接口的 HTTP 错误不能直接判任务失败（官方文档明确），日志告警后继续轮询。
     */
    private VideoOutcome pollTask(String queryUrl, String authHeader, String taskId) {
        int elapsed = 0;
        while (elapsed < MAX_POLL_SECONDS) {
            try {
                Thread.sleep(POLL_INTERVAL_SECONDS * 1000L);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                throw new RuntimeException("视频生成轮询被中断", e);
            }
            elapsed += POLL_INTERVAL_SECONDS;

            HttpResponse<String> resp;
            try {
                resp = getJson(queryUrl, authHeader);
            } catch (Exception e) {
                log.warn("MiniMax H3 查询请求异常（继续轮询）: {}", e.getMessage());
                continue;
            }
            if (resp.statusCode() >= 400) {
                log.warn("MiniMax H3 查询返回 HTTP {}（继续轮询）: {}", resp.statusCode(), snippet(resp.body()));
                continue;
            }

            String pollBody = resp.body() == null ? "" : resp.body();
            try {
                JsonNode root = objectMapper.readTree(pollBody);
                String status = extractString(root, "task.status");
                if (status.isEmpty()) {
                    status = extractString(root, "status");
                }
                status = status.toLowerCase(Locale.ROOT);
                log.info("MiniMax H3 task {} status: {} (elapsed={}s)", taskId, status, elapsed);

                if (SUCCESS_STATUS.contains(status)) {
                    String videoUrl = pickFirst(root, VIDEO_URL_PATHS);
                    if (videoUrl.isEmpty()) {
                        throw new RuntimeException("视频生成成功但未返回视频地址: " + snippet(pollBody));
                    }
                    String providerResolution = pickFirst(root, PROVIDER_RESOLUTION_PATHS);
                    int providerDuration = parseIntSafe(pickFirst(root, PROVIDER_DURATION_PATHS));
                    log.info("MiniMax H3 task {} succeeded: videoUrl={}, providerResolution={}, providerDuration={}",
                            taskId, videoUrl, providerResolution, providerDuration);
                    return new VideoOutcome(videoUrl, providerResolution, providerDuration);
                }
                if (FAIL_STATUS.contains(status)) {
                    String errorMsg = pickFirst(root, ERROR_PATHS);
                    throw new RuntimeException("视频生成失败: " + (errorMsg.isEmpty() ? status : errorMsg));
                }
                // scheduled / moderating / queued / running 均为中间态，继续轮询
            } catch (RuntimeException e) {
                throw e;
            } catch (Exception e) {
                log.warn("解析轮询响应失败: {}", e.getMessage());
            }
        }
        throw new RuntimeException("视频生成超时（" + MAX_POLL_SECONDS + "秒）");
    }

    /** 下载远程视频并存入素材存储 */
    private String downloadAndStore(String videoUrl, ModelRequest request) {
        try {
            Path tempFile = Files.createTempFile("minimax-h3-", ".mp4");

            HttpRequest downloadReq = HttpRequest.newBuilder()
                    .uri(URI.create(videoUrl))
                    .timeout(Duration.ofSeconds(180))
                    .GET()
                    .build();

            HttpResponse<Path> downloadResp = downloadClient.send(
                    downloadReq, HttpResponse.BodyHandlers.ofFile(tempFile));
            if (downloadResp.statusCode() != 200) {
                throw new RuntimeException("下载视频失败, HTTP " + downloadResp.statusCode());
            }

            try (InputStream is = Files.newInputStream(tempFile)) {
                String ownerKey = request.getJobId() != null ? String.valueOf(request.getJobId()) : "default";
                return assetStorage.put(is, "video/mp4", "generated", ownerKey);
            } finally {
                Files.deleteIfExists(tempFile);
            }
        } catch (Exception e) {
            throw new RuntimeException("下载并存储视频失败: " + e.getMessage(), e);
        }
    }

    // ==================================================================
    // HTTP
    // ==================================================================

    private HttpResponse<String> postJson(String url, String authHeader, Object body) throws Exception {
        HttpRequest req = HttpRequest.newBuilder()
                .uri(URI.create(url))
                .timeout(Duration.ofSeconds(120))
                .header("Content-Type", "application/json")
                .header("Accept", "application/json")
                .header("Authorization", authHeader)
                .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(body)))
                .build();
        return httpClient.send(req, HttpResponse.BodyHandlers.ofString());
    }

    private HttpResponse<String> getJson(String url, String authHeader) throws Exception {
        HttpRequest req = HttpRequest.newBuilder()
                .uri(URI.create(url))
                .timeout(Duration.ofSeconds(30))
                .header("Accept", "application/json")
                .header("Authorization", authHeader)
                .GET()
                .build();
        return httpClient.send(req, HttpResponse.BodyHandlers.ofString());
    }

    /** 从两家错误外壳里取一句人话：CompShare 的 error.message 或下游业务的 Message */
    private String readableError(String body) {
        if (body == null || body.isBlank()) {
            return "无响应体";
        }
        try {
            JsonNode root = objectMapper.readTree(body);
            String msg = pickFirst(root, "error.message", "Message", "message", "error.code", "RetCode");
            if (!msg.isEmpty()) {
                return msg + " | " + snippet(body);
            }
        } catch (Exception ignored) {
            // 非 JSON，直接回原文片段
        }
        return snippet(body);
    }

    // ==================================================================
    // 参数映射
    // ==================================================================

    /**
     * 分辨率映射：优云智算只认 480P / 768P / 1080P / 2K / 4K。
     * 平台前端沿用 480P / 720P / 1080P / 4K，720P 落回原生 768P。
     */
    private static String mapResolution(String res) {
        String r = res == null ? "" : res.trim().toUpperCase(Locale.ROOT);
        return switch (r) {
            case "480P" -> "480P";
            case "720P", "768P", "" -> "768P";
            case "1080P" -> "1080P";
            case "2K" -> "2K";
            case "4K" -> "4K";
            default -> "768P";
        };
    }

    /** 画幅映射：只放行官方枚举，未知值回落 16:9 */
    private static String mapRatio(String ratio) {
        String r = ratio == null ? "" : ratio.trim().toLowerCase(Locale.ROOT);
        return switch (r) {
            case "adaptive", "21:9", "16:9", "4:3", "1:1", "3:4", "9:16" -> r;
            default -> "16:9";
        };
    }

    /** 时长限制在官方允许的 4~30 秒整数，未指定取 5 秒 */
    private static int clampDuration(Integer duration) {
        if (duration == null) {
            return 5;
        }
        return Math.max(4, Math.min(30, duration));
    }

    // ==================================================================
    // 工具
    // ==================================================================

    private static Integer toInt(Object val) {
        if (val == null) {
            return null;
        }
        if (val instanceof Number n) {
            return n.intValue();
        }
        try {
            return Integer.parseInt(val.toString().trim());
        } catch (NumberFormatException e) {
            return null;
        }
    }

    private static int parseIntSafe(String value) {
        if (value == null || value.isBlank()) {
            return 0;
        }
        try {
            return (int) Math.round(Double.parseDouble(value.trim()));
        } catch (NumberFormatException e) {
            return 0;
        }
    }

    /**
     * 轮询成功时带回的三要素：视频地址 + 供应商实际下发的档位与秒数（用于计费对推）。
     */
    private record VideoOutcome(String videoUrl, String resolution, int duration) {
    }

    private static String pickFirst(JsonNode root, String... paths) {
        for (String path : paths) {
            String value = extractString(root, path);
            if (!value.isEmpty()) {
                return value;
            }
        }
        return "";
    }

    private static String extractString(JsonNode root, String path) {
        JsonNode node = dig(root, path);
        if (node == null || node.isMissingNode() || node.isNull() || node.isContainerNode()) {
            return "";
        }
        return node.asText("");
    }

    private static JsonNode dig(JsonNode root, String path) {
        JsonNode cur = root;
        for (String seg : path.split("\\.")) {
            if (cur == null || cur.isMissingNode() || cur.isNull()) {
                return null;
            }
            int br = seg.indexOf('[');
            if (br >= 0) {
                String name = seg.substring(0, br);
                if (!name.isEmpty()) {
                    cur = cur.path(name);
                }
                int close = seg.indexOf(']', br);
                if (close > br + 1 && cur != null && cur.isArray()) {
                    try {
                        cur = cur.path(Integer.parseInt(seg.substring(br + 1, close).trim()));
                    } catch (NumberFormatException e) {
                        return null;
                    }
                } else {
                    return null;
                }
            } else {
                cur = cur.path(seg);
            }
        }
        return cur;
    }

    private static String snippet(String s) {
        if (s == null) {
            return "";
        }
        String compact = s.replaceAll("\\s+", " ").trim();
        return compact.length() > 300 ? compact.substring(0, 300) + "..." : compact;
    }

    private String getStringParam(ModelRequest request, String key, String defaultValue) {
        if (request.getParams() != null && request.getParams().containsKey(key)) {
            Object val = request.getParams().get(key);
            return val != null ? val.toString() : defaultValue;
        }
        return defaultValue;
    }

    private Object getParam(ModelRequest request, String key) {
        if (request.getParams() != null) {
            return request.getParams().get(key);
        }
        return null;
    }
}
