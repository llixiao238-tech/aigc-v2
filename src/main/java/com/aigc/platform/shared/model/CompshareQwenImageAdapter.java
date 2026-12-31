package com.aigc.platform.shared.model;

import com.aigc.platform.shared.storage.AssetStorage;
import com.aigc.platform.shared.token.TokenPricing;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * 图像适配器 —— 优云智算 Qwen-Image（providerKey = compshare-image）
 *
 * <p>协议（优云智算图片生成任务 API，与 MiniMax H3 视频同一个积分账户）：
 * <pre>
 *   GET  {base}/image/v1/config              服务配置与价格（零消耗，可用作探针）
 *   POST {base}/image/v1/tasks               提交任务，必带 Idempotency-Key，返回 task_id
 *   GET  {base}/image/v1/tasks/{id}          轮询，成功后 output_url 给 PNG 地址
 *   POST {base}/image/v1/upload_urls         参考图三步上传第 1 步：换上传地址
 *   PUT  {upload_url}                        第 2 步：直传（签名头，不带模型 Key）
 *   POST {base}/image/v1/assets              第 3 步：登记素材，返回 asset_id
 * </pre>
 *
 * <p>计费对齐：任务终态带 {@code point_cost}（供应商实扣积分），本适配器把它乘换算系数
 * 作为 {@code tokenCount} 返回，TokenRecorder 据此多退少补 —— 平台积分除以系数就是优云
 * 后台的实扣积分，账目可逐条对推。取不到 point_cost 时才回落到 {@link TokenPricing} 的报价。
 *
 * <p>两个刻意的取舍：
 * <ul>
 *   <li>{@code optimize_prompt} 默认关闭。教学场景的提示词是人写给人看的，开启后优云会把
 *       中文改写成一大段英文描述再出图，人物与场景细节会被改写，跨镜头一致性直接崩掉。</li>
 *   <li>参考图必须先在优云侧登记成 asset_id，不像方舟能直接塞 base64；超过 10 张的部分
 *       会被截断并记日志，前端也会按该上限收敛。</li>
 * </ul>
 */
@Slf4j
@Component
public class CompshareQwenImageAdapter implements ModelAdapter {

    private final ObjectMapper objectMapper = new ObjectMapper();

    private final ApiKeyResolver apiKeyResolver;
    private final AssetStorage assetStorage;
    private final TokenPricing tokenPricing;

    private final HttpClient httpClient;
    private final HttpClient downloadClient;

    private static final String PROVIDER_KEY = "compshare-image";

    /** 优云支持的 7 种画幅，其余一律回落 16:9 */
    private static final List<String> ALLOWED_RATIOS = List.of("1:1", "4:3", "3:4", "3:2", "2:3", "16:9", "9:16");

    private static final Set<String> SUCCESS_STATUS = Set.of("succeeded", "success", "completed", "done", "finished");
    private static final Set<String> FAIL_STATUS = Set.of("failed", "fail", "error", "blocked", "cancelled", "canceled");

    /** 轮询间隔（秒）：实测 1K 约 13 秒、2K 约 16 秒出图 */
    private static final int POLL_INTERVAL_SECONDS = 2;
    /** 最大轮询时长（秒）：须小于 Job 超时（120s），留出下载与入库余量 */
    private static final int MAX_POLL_SECONDS = 100;

    public CompshareQwenImageAdapter(ApiKeyResolver apiKeyResolver,
                                     AssetStorage assetStorage,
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

        log.info("CompshareQwenImageAdapter initialized (providerKey={})", PROVIDER_KEY);
    }

    @Override
    public Modality getModality() {
        return Modality.IMAGE;
    }

    @Override
    public String getProviderKey() {
        return PROVIDER_KEY;
    }

    @Override
    public ModelResponse invoke(ModelRequest request) {
        String scene = request.getScene() != null ? request.getScene() : "default";
        ApiKeyResolver.ResolvedCredential cred = apiKeyResolver.resolve(request, PROVIDER_KEY);
        String auth = cred.authHeader();

        log.info("Calling Compshare Qwen-Image scene={} promptLen={} refs={} keySource={}",
                scene,
                request.getPrompt() != null ? request.getPrompt().length() : 0,
                request.getReferences() == null ? 0 : request.getReferences().size(),
                cred.userOwned() ? "USER" : "PLATFORM");

        try {
            String prompt = request.getPrompt() != null ? request.getPrompt().trim() : "";
            if (prompt.isEmpty()) {
                throw new IllegalArgumentException("提示词为空，Qwen-Image 不接受空提示词");
            }

            // 参考图先在优云侧登记成 asset_id（最多 10 张，超出截断）
            List<String> assetIds = registerReferences(request, cred, auth);
            String finalPrompt = TokengineImageAdapter.enrichPromptWithReferenceLabels(prompt, request, assetIds.size());

            Map<String, Object> body = new LinkedHashMap<>();
            body.put("prompt", finalPrompt);
            body.put("aspect_ratio", mapAspectRatio(getStringParam(request, "aspectRatio", null),
                    getStringParam(request, "size", null)));
            body.put("resolution", mapResolution(getStringParam(request, "resolution", null)));
            // 默认不改写提示词：教学场景的提示词是「人写的」，改写会带走一致性
            body.put("optimize_prompt", "true".equalsIgnoreCase(getStringParam(request, "optimizePrompt", "false")));
            if (!assetIds.isEmpty()) {
                List<Map<String, String>> refs = new ArrayList<>();
                for (String id : assetIds) {
                    refs.add(Map.of("asset_id", id));
                }
                body.put("reference_images", refs);
            }

            String submitUrl = cred.base() + "/image/v1/tasks";
            HttpResponse<String> submitResp = sendJson("POST", submitUrl, auth, body,
                    Map.of("Idempotency-Key", "aigc-" + UUID.randomUUID()));
            String submitBody = submitResp.body() == null ? "" : submitResp.body();

            if (submitResp.statusCode() >= 400) {
                throw new RuntimeException("提交图片任务被拒绝（HTTP " + submitResp.statusCode() + "）："
                        + readableError(submitBody));
            }

            JsonNode submitRoot = objectMapper.readTree(submitBody);
            String taskId = text(submitRoot, "task_id");
            if (taskId.isBlank()) {
                taskId = text(submitRoot, "task.task_id");
            }
            if (taskId.isBlank()) {
                throw new RuntimeException("提交图片任务未返回任务号: " + snippet(submitBody));
            }
            log.info("Qwen-Image task submitted: taskId={} tier={} refs={}", taskId,
                    body.get("resolution"), assetIds.size());

            JsonNode task = pollTask(cred.base() + "/image/v1/tasks/" + taskId, auth, taskId);

            String outputUrl = text(task, "output_url");
            if (outputUrl.isBlank()) {
                throw new RuntimeException("任务成功但未返回图片地址: " + snippet(task.toString()));
            }

            String fileRef = downloadAndStore(outputUrl, request);
            log.info("Qwen-Image stored as fileRef={} size={}", fileRef, text(task, "output_size"));

            // 实扣对齐：优云返回的 point_cost × 换算系数；缺字段才回落到报价
            int providerPoints = task.hasNonNull("point_cost") ? task.get("point_cost").asInt() : -1;
            int tokens;
            boolean estimated;
            if (providerPoints > 0) {
                tokens = providerPoints * tokensPerProviderPoint();
                estimated = false;
            } else {
                TokenPricing.Quote quote = tokenPricing.quoteImage(
                        TokenPricing.QWEN_IMAGE_MODEL,
                        (String) body.get("resolution"),
                        assetIds.size());
                tokens = quote.tokens();
                estimated = true;
                log.warn("Qwen-Image 未返回 point_cost，按报价估算 {} 积分（tier={} refs={}）",
                        tokens, body.get("resolution"), assetIds.size());
            }

            return ModelResponse.builder()
                    .content(fileRef)
                    .tokenCount(tokens)
                    .estimated(estimated)
                    .providerTaskId(taskId)
                    .model(TokenPricing.QWEN_IMAGE_MODEL)
                    .provider("compshare-image")
                    .build();

        } catch (Exception e) {
            log.error("Compshare Qwen-Image call failed: {}", e.getMessage(), e);
            String message = "图片生成失败: " + e.getMessage();
            if (cred.userOwned()) {
                message += "\n[提示] 本次调用使用你在「账户中心 → 模型接入」配置的自定义模型 API Key，请检查配置是否有效";
            }
            throw new RuntimeException(message, e);
        }
    }

    /* ============================ 参考图三步上传 ============================ */

    /**
     * 把本地参考图登记为优云素材，返回 asset_id 列表。
     * 单张失败不阻断整单：记警告后跳过，避免「一张 webp 拖垮整次生成」。
     */
    private List<String> registerReferences(ModelRequest request, ApiKeyResolver.ResolvedCredential cred, String auth) {
        List<String> ids = new ArrayList<>();
        List<AssetRef> refs = request.getReferences();
        if (refs == null || refs.isEmpty()) {
            return ids;
        }
        int limit = Math.min(refs.size(), TokenPricing.QWEN_IMAGE_MAX_REFERENCES);
        if (refs.size() > limit) {
            log.warn("Qwen-Image 最多支持 {} 张参考图，本次传入 {} 张，已截断", limit, refs.size());
        }
        for (int i = 0; i < limit; i++) {
            String fileRef = refs.get(i) == null ? null : refs.get(i).getFileRef();
            if (fileRef == null || fileRef.isBlank() || fileRef.startsWith("mock://")) {
                continue;
            }
            try {
                String assetId = uploadReference(fileRef, cred, auth);
                if (assetId != null && !assetId.isBlank()) {
                    ids.add(assetId);
                }
            } catch (Exception e) {
                log.warn("参考图上传失败（已跳过）fileRef={} err={}", fileRef, e.getMessage());
            }
        }
        return ids;
    }

    private String uploadReference(String fileRef, ApiKeyResolver.ResolvedCredential cred, String auth) throws Exception {
        byte[] bytes;
        try (InputStream is = assetStorage.get(fileRef)) {
            bytes = is.readAllBytes();
        }
        if (bytes.length == 0) {
            throw new RuntimeException("参考图内容为空");
        }

        String contentType = guessContentType(fileRef);
        String fileName = fileNameOf(fileRef, contentType);

        // 宽高必须与真实像素一致，否则优云登记会拒绝
        BufferedImage img = ImageIO.read(new ByteArrayInputStream(bytes));
        if (img == null) {
            throw new RuntimeException("参考图格式无法解析（" + contentType + "），请转成 PNG/JPG 后再用");
        }

        // ① 换上传地址
        Map<String, Object> urlBody = new LinkedHashMap<>();
        urlBody.put("file_name", fileName);
        urlBody.put("content_type", contentType);
        urlBody.put("file_size", bytes.length);
        HttpResponse<String> urlResp = sendJson("POST", cred.base() + "/image/v1/upload_urls", auth, urlBody, Map.of());
        String urlText = urlResp.body() == null ? "" : urlResp.body();
        if (urlResp.statusCode() >= 400) {
            throw new RuntimeException("申请上传地址失败（HTTP " + urlResp.statusCode() + "）：" + readableError(urlText));
        }
        JsonNode urlRoot = objectMapper.readTree(urlText);
        String objectKey = text(urlRoot, "object_key");
        String uploadUrl = text(urlRoot, "upload_url");
        String signature = text(urlRoot, "authorization");
        String bucket = text(urlRoot, "bucket");
        String region = text(urlRoot, "region");
        if (objectKey.isBlank() || uploadUrl.isBlank()) {
            throw new RuntimeException("上传地址响应缺字段: " + snippet(urlText));
        }

        // ② 直传（签名头，不带模型 Key）
        HttpRequest.Builder put = HttpRequest.newBuilder()
                .uri(URI.create(uploadUrl))
                .timeout(Duration.ofSeconds(60))
                .header("Content-Type", contentType)
                .PUT(HttpRequest.BodyPublishers.ofByteArray(bytes));
        if (!signature.isBlank()) put.header("Authorization", signature);
        if (!bucket.isBlank()) put.header("bucket", bucket);
        if (!region.isBlank()) put.header("ufile_indicated_region", region);
        HttpResponse<String> putResp = httpClient.send(put.build(), HttpResponse.BodyHandlers.ofString());
        if (putResp.statusCode() >= 400) {
            throw new RuntimeException("参考图上传失败（HTTP " + putResp.statusCode() + "）");
        }

        // ③ 登记素材换 asset_id
        Map<String, Object> assetBody = new LinkedHashMap<>();
        assetBody.put("object_key", objectKey);
        assetBody.put("file_name", fileName);
        assetBody.put("content_type", contentType);
        assetBody.put("file_size", bytes.length);
        assetBody.put("width", img.getWidth());
        assetBody.put("height", img.getHeight());
        HttpResponse<String> assetResp = sendJson("POST", cred.base() + "/image/v1/assets", auth, assetBody, Map.of());
        String assetText = assetResp.body() == null ? "" : assetResp.body();
        if (assetResp.statusCode() >= 400) {
            throw new RuntimeException("登记参考图失败（HTTP " + assetResp.statusCode() + "）：" + readableError(assetText));
        }
        JsonNode assetRoot = objectMapper.readTree(assetText);
        String assetId = text(assetRoot, "reference.asset_id");
        if (assetId.isBlank()) {
            assetId = text(assetRoot, "asset_id");
        }
        log.info("Reference image registered: fileRef={} assetId={} {}x{}", fileRef, assetId, img.getWidth(), img.getHeight());
        return assetId;
    }

    /* ============================ 轮询 ============================ */

    private JsonNode pollTask(String queryUrl, String auth, String taskId) {
        int elapsed = 0;
        while (elapsed < MAX_POLL_SECONDS) {
            try {
                Thread.sleep(POLL_INTERVAL_SECONDS * 1000L);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                throw new RuntimeException("图片生成轮询被中断", e);
            }
            elapsed += POLL_INTERVAL_SECONDS;

            HttpResponse<String> resp;
            try {
                resp = sendJson("GET", queryUrl, auth, null, Map.of());
            } catch (Exception e) {
                log.warn("Qwen-Image 查询请求异常（继续轮询）: {}", e.getMessage());
                continue;
            }
            if (resp.statusCode() >= 400) {
                log.warn("Qwen-Image 查询返回 HTTP {}（继续轮询）: {}", resp.statusCode(), snippet(resp.body()));
                continue;
            }

            String pollBody = resp.body() == null ? "" : resp.body();
            try {
                JsonNode root = objectMapper.readTree(pollBody);
                JsonNode task = root.has("task") && root.get("task").isObject() ? root.get("task") : root;
                String status = text(task, "status").toLowerCase(Locale.ROOT);

                if (SUCCESS_STATUS.contains(status)) {
                    return task;
                }
                if (FAIL_STATUS.contains(status)) {
                    String reason = text(task, "error.message");
                    if (reason.isBlank()) reason = text(task, "error.code");
                    if (reason.isBlank()) reason = text(task, "moderation_stage");
                    throw new RuntimeException("图片生成未通过（" + status + "）"
                            + (reason.isBlank() ? "" : "：" + reason));
                }
            } catch (RuntimeException e) {
                throw e;
            } catch (Exception e) {
                log.warn("Qwen-Image 轮询响应解析失败（继续轮询）: {}", e.getMessage());
            }
        }
        throw new RuntimeException("图片生成超时（已等待 " + MAX_POLL_SECONDS + " 秒）");
    }

    /* ============================ 下载入库 ============================ */

    private String downloadAndStore(String imageUrl, ModelRequest request) {
        try {
            Path tempFile = Files.createTempFile("qwen-image-", ".png");
            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create(imageUrl))
                    .timeout(Duration.ofSeconds(60))
                    .GET()
                    .build();
            HttpResponse<Path> resp = downloadClient.send(req, HttpResponse.BodyHandlers.ofFile(tempFile));
            if (resp.statusCode() != 200) {
                Files.deleteIfExists(tempFile);
                throw new RuntimeException("下载图片失败, HTTP " + resp.statusCode());
            }
            try (InputStream is = Files.newInputStream(tempFile)) {
                String ownerKey = request.getJobId() != null ? String.valueOf(request.getJobId()) : "default";
                return assetStorage.put(is, "image/png", "generated", ownerKey);
            } finally {
                Files.deleteIfExists(tempFile);
            }
        } catch (Exception e) {
            throw new RuntimeException("下载并存储图片失败: " + e.getMessage(), e);
        }
    }

    /* ============================ 参数映射 ============================ */

    /**
     * 画幅：优先取 aspectRatio；没有就按 size（"宽x高"）折算成最接近的标准画幅。
     * 优云只认 7 种固定画幅，非标值一律回落 16:9（与前端默认一致）。
     */
    static String mapAspectRatio(String aspectRatio, String size) {
        String ratio = aspectRatio == null ? "" : aspectRatio.trim();
        if (ALLOWED_RATIOS.contains(ratio)) {
            return ratio;
        }
        if (size != null && size.toLowerCase(Locale.ROOT).contains("x")) {
            try {
                String[] parts = size.toLowerCase(Locale.ROOT).split("x");
                double w = Double.parseDouble(parts[0].trim());
                double h = Double.parseDouble(parts[1].trim());
                if (w > 0 && h > 0) {
                    return nearestRatio(w / h);
                }
            } catch (Exception ignored) {
                // 落到默认值
            }
        }
        return "16:9";
    }

    private static String nearestRatio(double target) {
        String best = "16:9";
        double bestDiff = Double.MAX_VALUE;
        for (String candidate : ALLOWED_RATIOS) {
            String[] p = candidate.split(":");
            double ratio = Double.parseDouble(p[0]) / Double.parseDouble(p[1]);
            double diff = Math.abs(Math.log(ratio / target));
            if (diff < bestDiff) {
                bestDiff = diff;
                best = candidate;
            }
        }
        return best;
    }

    /** 画质：只有 1K / 2K 两档（与 TokenPricing.normalizeImageTier 同口径） */
    static String mapResolution(String resolution) {
        return TokenPricing.normalizeImageTier(resolution);
    }

    /* ============================ 工具 ============================ */

    private int tokensPerProviderPoint() {
        return tokenPricing.rateCard().tokensPerProviderPoint();
    }

    private HttpResponse<String> sendJson(String method, String url, String auth,
                                          Map<String, Object> body, Map<String, String> extraHeaders) throws Exception {
        HttpRequest.Builder builder = HttpRequest.newBuilder()
                .uri(URI.create(url))
                .timeout(Duration.ofSeconds(30))
                .header("Authorization", auth)
                .header("Accept", "application/json");
        extraHeaders.forEach(builder::header);

        if ("GET".equals(method)) {
            builder.GET();
        } else {
            builder.header("Content-Type", "application/json")
                    .method(method, HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(body)));
        }
        return httpClient.send(builder.build(), HttpResponse.BodyHandlers.ofString());
    }

    private String getStringParam(ModelRequest request, String key, String defaultValue) {
        if (request.getParams() != null && request.getParams().get(key) != null) {
            String v = request.getParams().get(key).toString();
            return v.isBlank() ? defaultValue : v;
        }
        return defaultValue;
    }

    /** 按 "a.b.c" 路径取字符串，缺失返回空串 */
    private static String text(JsonNode node, String path) {
        if (node == null || path == null) return "";
        JsonNode cur = node;
        for (String seg : path.split("\\.")) {
            if (cur == null) return "";
            cur = cur.get(seg);
        }
        return cur == null || cur.isMissingNode() || cur.isNull() ? "" : cur.asText("");
    }

    private static String snippet(String s) {
        if (s == null) return "";
        String t = s.replaceAll("\\s+", " ").trim();
        return t.length() > 300 ? t.substring(0, 300) + "…" : t;
    }

    private static String readableError(String body) {
        if (body == null || body.isBlank()) return "无响应内容";
        try {
            JsonNode root = new ObjectMapper().readTree(body);
            for (String p : new String[]{"error.message", "message", "Message", "error.code", "error"}) {
                String v = text(root, p);
                if (!v.isBlank()) return v;
            }
        } catch (Exception ignored) {
            // 非 JSON，直接截断返回
        }
        return snippet(body);
    }

    private static String guessContentType(String fileRef) {
        String lower = fileRef.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".webp")) return "image/webp";
        return "image/png";
    }

    private static String fileNameOf(String fileRef, String contentType) {
        String name = fileRef.substring(fileRef.lastIndexOf('/') + 1);
        if (name.contains(".")) return name;
        return name + switch (contentType) {
            case "image/jpeg" -> ".jpg";
            case "image/webp" -> ".webp";
            default -> ".png";
        };
    }
}
