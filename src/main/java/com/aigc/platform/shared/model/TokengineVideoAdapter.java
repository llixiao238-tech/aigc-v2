package com.aigc.platform.shared.model;

import com.aigc.platform.shared.common.SignedMediaUrlService;
import com.aigc.platform.shared.storage.AliyunOssService;
import com.aigc.platform.shared.storage.AssetStorage;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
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
 * Tokengine AI 网关视频适配器（万相 3.0 / Seedance 2.0 & 2.5 & 2.6 / Kling 4.5 / HappyWan / MiniMax H3）
 *
 * <p>网关按 OpenAI Video 协议暴露 {@code POST /v1/videos} 提交、{@code GET /v1/videos/{id}} 轮询：
 * 提交返回 {@code {"id":"task_xxx","status":"queued"}}，完成（status=completed）时若响应体
 * 不带产物直链，走 {@code GET /v1/videos/{id}/content} 流式取二进制。
 *
 * <p>安全与轮询规则（依据《Seedance 视频模型接入文档》）：
 * <ul>
 *   <li>创建任务无客户端幂等键，POST 超时或网络抖动时切勿盲目自动重试，避免重复建单扣费</li>
 *   <li>留存响应头 {@code X-Oneapi-Request-Id} 以便排障与对账</li>
 *   <li>固定 HTTP/1.1 避免 HTTP/2 长连接复用复位连带打掉同批请求</li>
 *   <li>切勿向第三方下载直链发送平台 Authorization 头</li>
 * </ul>
 *
 * <p>参数约束按上游分别处理，见 {@link #buildBody}。
 */
@Slf4j
@Component
public class TokengineVideoAdapter implements ModelAdapter {

    public static final String PROVIDER_KEY = "tokengine-video";

    private final ObjectMapper objectMapper = new ObjectMapper();
    private final ApiKeyResolver apiKeyResolver;
    private final AssetStorage assetStorage;
    private final SignedMediaUrlService signedMediaUrlService;
    private final AliyunOssService aliyunOssService;
    @Autowired(required = false)
    private com.aigc.platform.shared.token.TokenPricing tokenPricing;

    private final RestClient restClient;
    private final HttpClient downloadClient;

    /** 轮询初始间隔（秒），随等待时长退避至 15 秒 */
    private static final int POLL_INITIAL_SECONDS = 5;
    /** 最大轮询时长（秒），9 分钟；万相排队较久，留足余量 */
    private static final int MAX_POLL_SECONDS = 540;

    private static final Set<String> SUCCESS_STATUS = Set.of("succeeded", "success", "completed", "done", "finished");
    private static final Set<String> FAIL_STATUS = Set.of("failed", "fail", "error", "cancelled", "canceled");

    private static final Set<String> ALLOWED_RATIOS = Set.of("16:9", "9:16", "1:1", "4:3", "3:4", "adaptive");
    /** MiniMax / Seedance 的上游额外接受 21:9，万相不接受（传了会整单被拒） */
    private static final Set<String> ALLOWED_RATIOS_WIDE = Set.of(
            "16:9", "9:16", "1:1", "4:3", "3:4", "21:9", "adaptive");
    private static final Set<String> ALLOWED_RESOLUTIONS = Set.of("480P", "720P", "1080P");

    private static final String[] VIDEO_URL_PATHS = {
            "url", "video_url", "output.url", "output.video_url", "result.url", "result.video_url",
            "data.url", "data.video_url", "content.url", "metadata.url"
    };
    private static final String[] ERROR_PATHS = {
            "error.message", "message", "error", "detail", "data.error.message"
    };

    public TokengineVideoAdapter(ApiKeyResolver apiKeyResolver, AssetStorage assetStorage) {
        this(apiKeyResolver, assetStorage, null, null);
    }

    public TokengineVideoAdapter(ApiKeyResolver apiKeyResolver,
                                 AssetStorage assetStorage,
                                 SignedMediaUrlService signedMediaUrlService) {
        this(apiKeyResolver, assetStorage, signedMediaUrlService, null);
    }

    @Autowired
    public TokengineVideoAdapter(ApiKeyResolver apiKeyResolver,
                                 AssetStorage assetStorage,
                                 SignedMediaUrlService signedMediaUrlService,
                                 AliyunOssService aliyunOssService) {
        this.apiKeyResolver = apiKeyResolver;
        this.assetStorage = assetStorage;
        this.signedMediaUrlService = signedMediaUrlService;
        this.aliyunOssService = aliyunOssService;

        // 固定 HTTP/1.1：网关对 HTTP/2 长连接复用在并发时易发生 Connection reset
        HttpClient httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(10))
                .version(HttpClient.Version.HTTP_1_1)
                .build();
        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(httpClient);
        factory.setReadTimeout(Duration.ofSeconds(120));
        this.restClient = RestClient.builder()
                .requestFactory(factory)
                .defaultHeader("Content-Type", "application/json")
                .build();
        this.downloadClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(10))
                .version(HttpClient.Version.HTTP_1_1)
                .followRedirects(HttpClient.Redirect.NORMAL)
                .build();

        log.info("TokengineVideoAdapter initialized (provider={})", PROVIDER_KEY);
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
        ApiKeyResolver.ResolvedCredential cred = apiKeyResolver.resolve(request, PROVIDER_KEY);
        if (cred.apiKey() == null || cred.apiKey().isBlank()) {
            throw new RuntimeException("Tokengine 视频未配置 API Key，请管理员在「系统配置 → Tokengine 网关」中填写");
        }
        String submitUrl = videosUrl(cred.baseUrl(), "");
        String useModel = getStringParam(request, "model",
                cred.modelId() != null ? cred.modelId() : "");
        if (useModel.isBlank()) {
            throw new RuntimeException("未指定视频模型，请在节点或审批卡中选择一个 Tokengine 视频模型");
        }
        String prompt = request.getPrompt() != null ? request.getPrompt() : "";

        log.info("Calling Tokengine video model={} promptLen={} keySource={}",
                useModel, prompt.length(), cred.userOwned() ? "USER" : "PLATFORM");

        try {
            Map<String, Object> body = buildBody(request, useModel, prompt);
            // 注意：/v1/videos 创建任务无客户端幂等键，POST 超时绝不盲目重试，防止重复建单扣费
            String[] submitReqId = {""};
            String submitResponse = restClient.post()
                    .uri(URI.create(submitUrl))
                    .headers(h -> h.set("Authorization", cred.authHeader()))
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(body)
                    .exchange((req, resp) -> {
                        String rid = resp.getHeaders().getFirst("X-Oneapi-Request-Id");
                        if (rid != null && !rid.isBlank()) {
                            submitReqId[0] = rid;
                        }
                        String respBody = new String(resp.getBody().readAllBytes(), java.nio.charset.StandardCharsets.UTF_8);
                        if (resp.getStatusCode().isError()) {
                            throw new RuntimeException("HTTP " + resp.getStatusCode().value()
                                    + (rid != null && !rid.isBlank() ? " [reqId=" + rid + "]" : "")
                                    + ": " + snippet(respBody));
                        }
                        return respBody;
                    });

            JsonNode submitRoot = objectMapper.readTree(submitResponse);
            String taskId = pickFirst(submitRoot, "id", "task_id", "data.id", "data.task_id");
            if (taskId.isEmpty()) {
                throw new RuntimeException("提交任务未返回任务号"
                        + (!submitReqId[0].isEmpty() ? " [reqId=" + submitReqId[0] + "]" : "")
                        + ": " + snippet(submitResponse));
            }
            log.info("Tokengine video task submitted: taskId={} model={} reqId={}",
                    taskId, useModel, submitReqId[0].isEmpty() ? "-" : submitReqId[0]);

            String fileRef = pollAndStore(submitUrl + "/" + taskId, cred.authHeader(), taskId, request);
            int billedTokens = 200;
            boolean estimated = true;
            if (tokenPricing != null) {
                var q = tokenPricing.quoteVideo(
                        useModel,
                        getStringParam(request, "resolution", null),
                        toInt(getParam(request, "duration")),
                        1);
                billedTokens = q.tokens();
                estimated = q.fallback();
            }
            return ModelResponse.builder()
                    .content(fileRef)
                    .tokenCount(billedTokens)
                    .estimated(estimated)
                    .providerTaskId(taskId)
                    .model(useModel)
                    .provider(PROVIDER_KEY)
                    .build();
        } catch (Exception e) {
            log.error("Tokengine video call failed: {}", e.getMessage(), e);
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
     * 组装请求体：仅下发网关认识的字段，避免整个请求被参数校验挡回。
     *
     * <p>同一网关下几类上游的参数口径不同：
     * <ul>
     *   <li>万相：size 仅 480P/720P/1080P，时长 2~30，画幅不支持 21:9</li>
     *   <li>HappyWan：size 仅 480P/720P/1080P，时长 2~45，画幅同样不支持 21:9</li>
     *   <li>MiniMax：size 仅 480P/768P，时长 4~15</li>
     *   <li>Seedance（按官方《Seedance 视频模型接入文档》）：
     *       参考媒体统一放 {@code metadata.content}（严禁顶层 content）；
     *       分辨率放 {@code metadata.resolution}（480p/720p/1080p/4k）；
     *       时长放顶层 {@code seconds}（支持 -1 自动时长，2.5 上限 30s，2.0 上限 15s）；
     *       <b>首帧与首尾帧模式必须省略 ratio</b>（输出比例由首帧决定）。</li>
     * </ul>
     */
    Map<String, Object> buildBody(ModelRequest request, String useModel, String prompt) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("model", useModel);
        body.put("prompt", prompt);

        boolean minimax = isMiniMax(useModel);
        boolean seedance = isSeedance(useModel);
        boolean happywan = isHappyWan(useModel);
        boolean kling = isKling(useModel);
        boolean kling45 = isKling45Preview(useModel);

        List<AssetRef> refs = request.getReferences();
        boolean hasVideoRef = refs != null && refs.stream().anyMatch(TokengineVideoAdapter::isVideoRef);
        String rawMode = getStringParam(request, "mode", "reference").toLowerCase(Locale.ROOT);
        String normalizedMode = normalizeMode(rawMode);

        if (seedance) {
            return buildSeedanceBody(body, request, useModel, prompt, refs, hasVideoRef, normalizedMode);
        }
        if (kling45) {
            return buildKling45Body(body, request, refs, hasVideoRef, normalizedMode);
        }

        Integer duration = toInt(getParam(request, "duration"));
        if (duration != null && duration > 0) {
            int min = kling ? 3 : (minimax ? 4 : 2);
            int max = minimax ? 15 : ((happywan || kling) ? 45 : 30);
            body.put("seconds", Math.max(min, Math.min(max, duration)));
        }

        String resolution = getStringParam(request, "resolution", null);
        if (resolution != null && !resolution.isBlank()) {
            String mapped = minimax ? mapMiniMaxResolution(resolution) : mapResolution(resolution);
            if (mapped != null) {
                body.put("size", mapped);
            }
        }

        String ratio = getStringParam(request, "aspectRatio", getStringParam(request, "ratio", null));
        Set<String> ratios = (minimax || kling) ? ALLOWED_RATIOS_WIDE : ALLOWED_RATIOS;
        if (ratio != null && ratios.contains(ratio)) {
            body.put("ratio", ratio);
        }

        if (refs != null && !refs.isEmpty()) {
            String image = null;
            for (AssetRef ref : refs) {
                if (isVideoRef(ref)) {
                    // 万相 / HappyWan / MiniMax(Tokengine) 仅开放文生与首帧图生
                    throw new RuntimeException("该视频模型暂不支持参考视频素材，请改用「首帧生成」、文生视频或切换 Seedance 2.0 / 2.5 / 2.6");
                }
                if (image == null) {
                    image = toImageUrl(ref.getFileRef());
                }
            }
            if (image != null) {
                body.put("image", image);
            }
        }
        return body;
    }

    /**
     * 按 Tokengine《Seedance 视频模型接入文档》组装 /v1/videos 请求体：
     * - O1 文生：seconds + metadata.{resolution, ratio, watermark}
     * - O2 首帧 / 首尾帧：metadata.content 使用 role=first_frame / last_frame，且严格省略 ratio
     * - O3 参考图 / 参考视频：metadata.content 使用 role=reference_image / reference_video；
     *   支持显式 seconds，也支持 seconds=-1 自动时长（仅当调用方未指定正数时长或传 -1 时使用）
     */
    private Map<String, Object> buildSeedanceBody(Map<String, Object> body,
                                                  ModelRequest request,
                                                  String useModel,
                                                  String prompt,
                                                  List<AssetRef> refs,
                                                  boolean hasVideoRef,
                                                  String normalizedMode) {
        int maxSec = isSeedance25(useModel) ? 30 : 15;
        Integer duration = toInt(getParam(request, "duration"));
        if (duration != null && duration == -1) {
            body.put("seconds", -1);
        } else if (duration != null && duration > 0) {
            body.put("seconds", Math.max(2, Math.min(maxSec, duration)));
        } else if ("ai-edit".equals(normalizedMode) && hasVideoRef) {
            // 仅在「编辑原视频且未显式指定时长」时回退自动时长 -1
            body.put("seconds", -1);
        }

        Map<String, Object> metadata = new LinkedHashMap<>();
        metadata.put("watermark", false);

        String resolution = getStringParam(request, "resolution", null);
        if (resolution != null && !resolution.isBlank()) {
            String mappedRes = mapSeedanceResolution(useModel, resolution);
            if (mappedRes != null) {
                metadata.put("resolution", mappedRes);
            }
        }

        boolean hasImages = refs != null && refs.stream().anyMatch(r -> !isVideoRef(r));
        boolean isFirstFrameMode = !hasVideoRef && hasImages && "first-frame".equals(normalizedMode);
        boolean isFirstLastMode = !hasVideoRef && hasImages && "first-last-frame".equals(normalizedMode);

        // 关键规则：首帧 / 首尾帧模式由首帧决定宽高比，严禁在顶层或 metadata 中设置 ratio
        if (!isFirstFrameMode && !isFirstLastMode) {
            String ratio = getStringParam(request, "aspectRatio", getStringParam(request, "ratio", null));
            if (ratio != null && ALLOWED_RATIOS_WIDE.contains(ratio) && !"adaptive".equals(ratio)) {
                metadata.put("ratio", ratio);
            }
        }

        if (refs != null && !refs.isEmpty()) {
            List<Map<String, Object>> content = new ArrayList<>();
            if (isFirstFrameMode) {
                String firstImg = firstValidImageUrl(refs);
                if (firstImg != null) {
                    content.add(Map.of(
                            "type", "image_url",
                            "role", "first_frame",
                            "image_url", Map.of("url", firstImg)
                    ));
                }
            } else if (isFirstLastMode) {
                List<String> imgUrls = collectValidImageUrls(refs);
                if (!imgUrls.isEmpty()) {
                    content.add(Map.of(
                            "type", "image_url",
                            "role", "first_frame",
                            "image_url", Map.of("url", imgUrls.get(0))
                    ));
                }
                if (imgUrls.size() >= 2) {
                    content.add(Map.of(
                            "type", "image_url",
                            "role", "last_frame",
                            "image_url", Map.of("url", imgUrls.get(1))
                    ));
                }
            } else {
                for (AssetRef ref : refs) {
                    if (isVideoRef(ref)) {
                        String videoUrl = toVideoUrl(ref.getFileRef());
                        if (videoUrl != null) {
                            content.add(Map.of(
                                    "type", "video_url",
                                    "role", "reference_video",
                                    "video_url", Map.of("url", videoUrl)
                            ));
                        }
                    } else {
                        String imgUrl = toImageUrl(ref.getFileRef());
                        if (imgUrl != null) {
                            content.add(Map.of(
                                    "type", "image_url",
                                    "role", "reference_image",
                                    "image_url", Map.of("url", imgUrl)
                            ));
                        }
                    }
                }
            }
            if (!content.isEmpty()) {
                metadata.put("content", content);
            }
        }

        body.put("metadata", metadata);
        return body;
    }

    private String firstValidImageUrl(List<AssetRef> refs) {
        for (AssetRef ref : refs) {
            if (!isVideoRef(ref)) {
                String u = toImageUrl(ref.getFileRef());
                if (u != null) return u;
            }
        }
        return null;
    }

    private List<String> collectValidImageUrls(List<AssetRef> refs) {
        List<String> out = new ArrayList<>();
        for (AssetRef ref : refs) {
            if (!isVideoRef(ref)) {
                String u = toImageUrl(ref.getFileRef());
                if (u != null) out.add(u);
            }
        }
        return out;
    }

    private static String normalizeMode(String rawMode) {
        if (rawMode == null || rawMode.isBlank()) return "reference";
        String m = rawMode.trim().toLowerCase(Locale.ROOT).replace('_', '-');
        return switch (m) {
            case "first-frame", "firstframe", "i2v" -> "first-frame";
            case "first-last-frame", "firstlastframe", "fl2v" -> "first-last-frame";
            case "ai-edit", "edit", "v2v" -> "ai-edit";
            case "text", "t2v" -> "text";
            default -> "reference";
        };
    }

    private static boolean isSeedance25(String model) {
        if (model == null) return false;
        String m = model.toLowerCase(Locale.ROOT);
        return m.startsWith("doubao-seedance-2-5") || m.startsWith("doubao-seedance-2-6");
    }

    /** 按能力矩阵映射 Seedance 分辨率：旗舰 2.6 / 2.5 / 2.0 放开至 4K；2.6 Flash 放开至 1080P；2.5/2.6 实测不支持 480p 自动抬升 720p */
    private static String mapSeedanceResolution(String model, String resolution) {
        String r = resolution.trim().toLowerCase(Locale.ROOT);
        String m = model == null ? "" : model.toLowerCase(Locale.ROOT);
        boolean supports4k = m.startsWith("doubao-seedance-2-6-261215")
                || m.startsWith("doubao-seedance-2-5-260628")
                || m.startsWith("doubao-seedance-2-0-260128");
        boolean supports1080 = supports4k || m.startsWith("doubao-seedance-2-6-flash");
        boolean supports480 = !m.startsWith("doubao-seedance-2-6") && !m.startsWith("doubao-seedance-2-5");
        return switch (r) {
            case "4k", "2160p" -> supports4k ? "4k" : (supports1080 ? "1080p" : "720p");
            case "1080p", "1080" -> supports1080 ? "1080p" : "720p";
            case "720p", "768p", "720", "768" -> "720p";
            case "480p", "480" -> supports480 ? "480p" : "720p";
            default -> null;
        };
    }

    private static boolean isMiniMax(String model) {
        if (model == null) return false;
        String m = model.toLowerCase(Locale.ROOT);
        return m.startsWith("minimax/") || m.equals("minimax-h3") || m.startsWith("minimax-h3-");
    }

    private static boolean isSeedance(String model) {
        return model != null && model.toLowerCase(Locale.ROOT).startsWith("doubao-seedance");
    }

    /** 网关上的 HappyWan（万相快乐版）：模型 ID 为 alibaba/happywan 与 alibaba/happywan-prime */
    private static boolean isHappyWan(String model) {
        return model != null && model.toLowerCase(Locale.ROOT).contains("happywan");
    }

    /**
     * 按 Tokengine《可灵（Kling）系列视频模型接入文档》组装 4.5 Preview /v1/videos 请求体：
     * - 所有生成参数必须放 JSON 顶层（resolution / seconds / aspect_ratio / first_frame / last_frame），严禁包入 settings 或 metadata
     * - 仅支持 480p（默认）与 1080p，时长 3~45 秒，不支持参考视频
     */
    private Map<String, Object> buildKling45Body(Map<String, Object> body,
                                                 ModelRequest request,
                                                 List<AssetRef> refs,
                                                 boolean hasVideoRef,
                                                 String normalizedMode) {
        if (hasVideoRef) {
            throw new RuntimeException("可灵 Kling 4.5 暂不支持参考视频素材，请改用文生、首帧或首尾帧生成");
        }

        Integer duration = toInt(getParam(request, "duration"));
        if (duration != null && duration > 0) {
            body.put("seconds", Math.max(3, Math.min(45, duration)));
        }

        String resolution = getStringParam(request, "resolution", null);
        if (resolution != null && !resolution.isBlank()) {
            String mappedRes = mapKling45Resolution(resolution);
            if (mappedRes != null) {
                body.put("resolution", mappedRes);
            }
        }

        List<String> imgUrls = (refs != null && !refs.isEmpty()) ? collectHttpsImageUrls(refs) : List.of();

        // 与 Seedance 一致：首帧 / 首尾帧模式由首帧决定画幅，省略 aspect_ratio 避免上游拒单
        if (imgUrls.isEmpty()) {
            String ratio = getStringParam(request, "aspectRatio", getStringParam(request, "ratio", null));
            if (ratio != null && ALLOWED_RATIOS_WIDE.contains(ratio) && !"adaptive".equals(ratio)) {
                body.put("aspect_ratio", ratio);
            }
        } else {
            body.put("first_frame", imgUrls.get(0));
            if ("first-last-frame".equals(normalizedMode) && imgUrls.size() >= 2) {
                body.put("last_frame", imgUrls.get(1));
            }
        }

        return body;
    }

    private List<String> collectHttpsImageUrls(List<AssetRef> refs) {
        List<String> out = new ArrayList<>();
        for (AssetRef ref : refs) {
            if (isVideoRef(ref)) {
                continue;
            }
            String u = toHttpsImageUrl(ref.getFileRef());
            if (u != null) {
                out.add(u);
            }
        }
        return out;
    }

    /** 严格解析 HTTPS 图片地址（Kling 4.5 拒收 Base64 Data URI 与非 HTTPS 地址） */
    private String toHttpsImageUrl(String fileRef) {
        if (fileRef == null || fileRef.isBlank() || fileRef.startsWith("mock://")) {
            return null;
        }
        String trimmed = fileRef.trim();
        if (trimmed.startsWith("https://")) {
            return trimmed;
        }
        if (trimmed.startsWith("http://")) {
            throw new RuntimeException("可灵 Kling 4.5 首尾帧仅支持 HTTPS 图片地址，当前地址为 HTTP");
        }
        if (aliyunOssService != null && aliyunOssService.isConfigured()) {
            try (InputStream is = assetStorage.get(trimmed)) {
                byte[] bytes = is.readAllBytes();
                String lower = trimmed.toLowerCase(Locale.ROOT);
                String mime = "image/png";
                String ext = ".png";
                if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) {
                    mime = "image/jpeg";
                    ext = ".jpg";
                } else if (lower.endsWith(".webp")) {
                    mime = "image/webp";
                    ext = ".webp";
                } else if (lower.endsWith(".gif")) {
                    mime = "image/gif";
                    ext = ".gif";
                }
                String url = aliyunOssService.uploadBytesAndPresign(bytes, mime, ext);
                if (url != null) {
                    return url;
                }
            } catch (RuntimeException e) {
                throw e;
            } catch (Exception e) {
                throw new RuntimeException("读取图片并上传 OSS 失败（" + trimmed + "）：" + e.getMessage(), e);
            }
        }
        if (signedMediaUrlService != null) {
            String signed = signedMediaUrlService.buildPublicImageUrl(trimmed);
            if (signed != null) {
                return signed;
            }
        }
        throw new RuntimeException("可灵 Kling 4.5 首尾帧需要公网 HTTPS 图片地址，请先在服务端配置 OSS 或 APP_PUBLIC_MEDIA_BASE_URL");
    }

    private static String mapKling45Resolution(String resolution) {
        String r = resolution.trim().toLowerCase(Locale.ROOT);
        return switch (r) {
            case "1080p", "1080", "2k", "4k", "2160p" -> "1080p";
            case "480p", "480", "720p", "720", "768p", "768" -> "480p";
            default -> null;
        };
    }

    /** 网关上的可灵 Kling 4.5 Preview 视频模型：参数须放顶层，支持首帧与首尾帧 */
    private static boolean isKling45Preview(String model) {
        if (model == null) return false;
        String m = model.toLowerCase(Locale.ROOT);
        return m.equals("kling/kling-video-4.5-preview")
                || m.contains("kling-video-4.5")
                || m.contains("kling-4.5");
    }

    /** 网关上的可灵 Kling 视频模型：模型 ID 如 kling/kling-video-4.5-preview */
    private static boolean isKling(String model) {
        if (model == null) return false;
        String m = model.toLowerCase(Locale.ROOT);
        return m.startsWith("kling/") || m.contains("kling-video");
    }

    /** MiniMax H3 只认 480P / 768P：720P 与 1080P 以上统一降到 768P，避免整单被拒 */
    private static String mapMiniMaxResolution(String resolution) {
        String r = resolution.trim().toUpperCase(Locale.ROOT);
        return "480P".equals(r) || "480".equals(r) ? "480P" : "768P";
    }

    /** 轮询任务；按文档建议 5-10s 退避至 15s；成功后优先下载直链，失败回退 /content 流式落盘 */
    private String pollAndStore(String queryUrl, String authHeader, String taskId, ModelRequest request) {
        int elapsed = 0;
        int interval = POLL_INITIAL_SECONDS;
        while (elapsed < MAX_POLL_SECONDS) {
            try {
                Thread.sleep(interval * 1000L);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                throw new RuntimeException("视频生成轮询被中断", e);
            }
            elapsed += interval;
            interval = elapsed < 60 ? 5 : (elapsed < 180 ? 8 : (elapsed < 300 ? 10 : 15));

            String pollResponse;
            try {
                pollResponse = restClient.get()
                        .uri(URI.create(queryUrl))
                        .headers(h -> h.set("Authorization", authHeader))
                        .retrieve()
                        .body(String.class);
            } catch (Exception e) {
                // 轮询是只读 GET，瞬态网络抖动继续下一轮
                log.warn("Tokengine video poll transient error (taskId={}, elapsed={}s): {}", taskId, elapsed, e.getMessage());
                continue;
            }

            try {
                JsonNode root = objectMapper.readTree(pollResponse);
                String status = extractString(root, "status");
                if (status.isEmpty()) {
                    status = extractString(root, "data.status");
                }
                status = status.toLowerCase(Locale.ROOT);
                log.info("Tokengine video task {} status: {} (elapsed={}s)", taskId, status, elapsed);

                if (SUCCESS_STATUS.contains(status)) {
                    String videoUrl = pickFirst(root, VIDEO_URL_PATHS);
                    if (!videoUrl.isEmpty()) {
                        log.info("Tokengine video task {} succeeded: {}", taskId, videoUrl);
                        try {
                            return downloadAndStore(videoUrl, request);
                        } catch (Exception dlErr) {
                            log.warn("Direct download failed for taskId={}, falling back to /content: {}", taskId, dlErr.getMessage());
                        }
                    }
                    // 完成但无直链或直链失效：走代理内容端点（流式落盘）
                    return fetchContent(queryUrl + "/content", authHeader, request);
                }
                if (FAIL_STATUS.contains(status)) {
                    String errorMsg = pickFirst(root, ERROR_PATHS);
                    throw new RuntimeException(errorMsg.isEmpty() ? status : errorMsg);
                }
                // queued / running / processing / in_progress / NOT_START 继续轮询
            } catch (RuntimeException e) {
                throw e;
            } catch (Exception e) {
                log.warn("Failed to parse Tokengine poll response: {}", e.getMessage());
            }
        }
        throw new RuntimeException("视频生成超时（" + MAX_POLL_SECONDS + "秒，taskId=" + taskId + "）");
    }

    /** 从 /v1/videos/{id}/content 流式拉取视频二进制并落库（带简单重试） */
    private String fetchContent(String contentUrl, String authHeader, ModelRequest request) {
        Exception last = null;
        for (int attempt = 1; attempt <= 3; attempt++) {
            Path tempFile = null;
            try {
                tempFile = Files.createTempFile("tokengine-content-", ".mp4");
                HttpRequest req = HttpRequest.newBuilder()
                        .uri(URI.create(contentUrl))
                        .header("Authorization", authHeader)
                        .timeout(Duration.ofMinutes(3))
                        .GET()
                        .build();
                HttpResponse<Path> resp = downloadClient.send(req, HttpResponse.BodyHandlers.ofFile(tempFile));
                String contentType = resp.headers().firstValue("Content-Type").orElse("");
                if (resp.statusCode() != 200) {
                    String errBody = Files.exists(tempFile) ? Files.readString(tempFile) : "";
                    throw new RuntimeException("获取视频内容失败, HTTP " + resp.statusCode() + ": " + snippet(errBody));
                }
                if (contentType.contains("json")) {
                    String errBody = Files.exists(tempFile) ? Files.readString(tempFile) : "";
                    throw new RuntimeException("视频任务完成但未返回视频地址: " + snippet(errBody));
                }
                try (InputStream is = Files.newInputStream(tempFile)) {
                    String ownerKey = request.getJobId() != null ? String.valueOf(request.getJobId()) : "default";
                    return assetStorage.put(is, "video/mp4", "generated", ownerKey);
                }
            } catch (Exception e) {
                last = e;
                if (attempt < 3) {
                    log.warn("Tokengine /content fetch attempt {}/3 failed: {}", attempt, e.getMessage());
                    try {
                        Thread.sleep(attempt * 2000L);
                    } catch (InterruptedException ie) {
                        Thread.currentThread().interrupt();
                        break;
                    }
                }
            } finally {
                if (tempFile != null) {
                    try { Files.deleteIfExists(tempFile); } catch (Exception ignored) {}
                }
            }
        }
        throw new RuntimeException("获取视频内容失败: " + (last != null ? last.getMessage() : "unknown"), last);
    }

    /** 下载第三方直链（严禁附带平台 Authorization 头），带瞬态重试 */
    private String downloadAndStore(String videoUrl, ModelRequest request) {
        Exception last = null;
        for (int attempt = 1; attempt <= 2; attempt++) {
            Path tempFile = null;
            try {
                tempFile = Files.createTempFile("tokengine-video-", ".mp4");
                HttpRequest downloadReq = HttpRequest.newBuilder()
                        .uri(URI.create(videoUrl))
                        .timeout(Duration.ofMinutes(3))
                        .GET()
                        .build();
                HttpResponse<Path> resp = downloadClient.send(downloadReq, HttpResponse.BodyHandlers.ofFile(tempFile));
                if (resp.statusCode() != 200) {
                    throw new RuntimeException("下载视频失败, HTTP " + resp.statusCode());
                }
                try (InputStream is = Files.newInputStream(tempFile)) {
                    String ownerKey = request.getJobId() != null ? String.valueOf(request.getJobId()) : "default";
                    return assetStorage.put(is, "video/mp4", "generated", ownerKey);
                }
            } catch (Exception e) {
                last = e;
                if (attempt < 2) {
                    log.warn("Tokengine video direct download retry {}/2: {}", attempt, e.getMessage());
                    try { Thread.sleep(1500L); } catch (InterruptedException ie) {
                        Thread.currentThread().interrupt();
                        break;
                    }
                }
            } finally {
                if (tempFile != null) {
                    try { Files.deleteIfExists(tempFile); } catch (Exception ignored) {}
                }
            }
        }
        throw new RuntimeException("下载并存储视频失败: " + (last != null ? last.getMessage() : "unknown"), last);
    }

    /** 拼接网关视频端点：兼容用户把 Base URL 填成根域或已带 /v1 两种写法 */
    private static String videosUrl(String baseUrl, String suffix) {
        String base = baseUrl == null ? "" : baseUrl.trim();
        while (base.endsWith("/")) {
            base = base.substring(0, base.length() - 1);
        }
        if (base.isEmpty()) {
            throw new RuntimeException("Tokengine 网关未配置接口地址，请管理员在「系统配置 → Tokengine 网关」中填写");
        }
        if (!base.endsWith("/v1")) {
            base = base + "/v1";
        }
        return base + "/videos" + suffix;
    }

    private static String mapResolution(String resolution) {
        String r = resolution.trim().toUpperCase(Locale.ROOT);
        if ("4K".equals(r)) {
            // 万相只到 1080P，4K 请求按 1080P 下发，避免整单被拒
            return "1080P";
        }
        return ALLOWED_RESOLUTIONS.contains(r) ? r : null;
    }

    private static boolean isVideoRef(AssetRef ref) {
        String fileRef = ref.getFileRef();
        if (fileRef != null) {
            String lowerAll = fileRef.toLowerCase(Locale.ROOT);
            String clean = lowerAll.split("\\?")[0];
            if (clean.endsWith(".mp4") || clean.endsWith(".mov") || clean.endsWith(".webm") || clean.endsWith(".m4v")
                    || lowerAll.contains("content-type=video") || lowerAll.contains("video%2fmp4")) {
                return true;
            }
        }
        String type = ref.getContentType();
        return type != null && type.startsWith("video/");
    }

    /** 参考视频地址：http(s) / asset:// 直传，本地文件尝试 Base64 Data URI 内联 */
    private String toVideoUrl(String fileRef) {
        if (fileRef == null || fileRef.isBlank() || fileRef.startsWith("mock://")) {
            return null;
        }
        if (fileRef.startsWith("http://") || fileRef.startsWith("https://") || fileRef.startsWith("asset://")) {
            return fileRef;
        }
        try (InputStream is = assetStorage.get(fileRef)) {
            byte[] bytes = is.readAllBytes();
            String lower = fileRef.toLowerCase(Locale.ROOT);
            String mime = lower.endsWith(".mov") ? "video/quicktime"
                    : lower.endsWith(".webm") ? "video/webm" : "video/mp4";
            return "data:" + mime + ";base64," + Base64.getEncoder().encodeToString(bytes);
        } catch (Exception e) {
            throw new RuntimeException("读取参考视频失败（" + fileRef + "）：" + e.getMessage(), e);
        }
    }

    /** 本地 fileRef 转图片地址：http 直链透传，其余转 Base64 Data URI */
    private String toImageUrl(String fileRef) {
        if (fileRef == null || fileRef.startsWith("mock://")) {
            return null;
        }
        if (fileRef.startsWith("http")) {
            return fileRef;
        }
        try (InputStream is = assetStorage.get(fileRef)) {
            byte[] bytes = is.readAllBytes();
            String lower = fileRef.toLowerCase(Locale.ROOT);
            String mime = "image/png";
            if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) {
                mime = "image/jpeg";
            } else if (lower.endsWith(".webp")) {
                mime = "image/webp";
            }
            return "data:" + mime + ";base64," + Base64.getEncoder().encodeToString(bytes);
        } catch (Exception e) {
            log.warn("Failed to convert fileRef to base64: {} - {}", fileRef, e.getMessage());
            return null;
        }
    }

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
        return s.length() > 300 ? s.substring(0, 300) + "..." : s;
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
