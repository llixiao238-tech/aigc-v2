package com.aigc.platform.shared.model;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.aigc.platform.shared.storage.AssetStorage;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;

/**
 * Zealman 镜像 MiniMax H3 视频模型适配器（Fisher 优化加速版）
 * 调用 zealman 面板 API：提交工作流 -> 轮询结果 -> 下载产物
 *
 * 工作流路由：
 *  - 参考生视频（reference）：
 *      * 有参考图（1~3张） -> Fisher 多图参考分支（Ref2VA，3 个 LoadImage 槽位，不足时第 1 张补满）
 *      * 无参考图          -> Fisher 文生视频分支（T2VA，自动兜底）
 *  - 首帧/首尾帧（first-frame / first-last-frame）-> 原有 MiniMaxH3ImageToVideo 工作流（保留）
 */
@Slf4j
@Component
@ConditionalOnProperty(name = "app.model.zealman.base-url")
public class ZealmanVideoModelAdapter implements ModelAdapter {

    private final ObjectMapper objectMapper = new ObjectMapper();

    private final String baseUrl;
    private final String providerKey;
    private final ApiKeyResolver apiKeyResolver;

    // ---------- 首帧/首尾帧工作流（MiniMaxH3ImageToVideo，旧结构：146 prompt / 145 画幅 / 147 时长 / 129 种子） ----------
    private final String firstLastWorkflowId;
    private final String[] firstLastImageNodeFields;
    private final Map<String, Object> firstLastDefaultInputValues;
    private final String textNodeField;
    private final String seedNodeField;
    private final String widthNodeField;
    private final String heightNodeField;
    private final String durationNodeField;
    private final Map<String, String> aspectRatioMap;
    private final Map<String, Double> resolutionScale;

    // ---------- Fisher 文生视频分支（T2VA） ----------
    private final String fisherT2vWorkflowId;
    private final String fisherT2vPromptField;
    private final String fisherT2vAspectRatioField;
    private final String fisherT2vMegapixelsField;
    private final String fisherT2vDurationField;
    private final String fisherT2vSeedField;

    // ---------- Fisher 多图参考分支（Ref2VA，3 个 LoadImage 槽位） ----------
    private final String fisherRefWorkflowId;
    private final String fisherRefPromptField;
    private final String fisherRefAspectRatioField;
    private final String fisherRefMegapixelsField;
    private final String fisherRefDurationField;
    private final String fisherRefSeedField;
    private final String[] fisherRefImageNodeFields;

    /** 前端 aspectRatio（16:9 等） -> ResolutionSelector 预设字符串 */
    private final Map<String, String> fisherAspectRatioMap;
    /** 前端画质（720P 等） -> megapixels（H3 原生画布约 1.0MP@16:9 即 1344x768 上限） */
    private final Map<String, Double> fisherMegapixelsMap;

    private final RestClient restClient;
    private final AssetStorage assetStorage;
    private final HttpClient downloadClient;
    private final HttpClient uploadClient;

    /** 轮询间隔（秒） */
    private static final int POLL_INTERVAL_SECONDS = 3;
    /** 最大轮询时长（秒），默认 10 分钟 */
    private static final int MAX_POLL_SECONDS = 600;

    public ZealmanVideoModelAdapter(
            @Value("${app.model.zealman.base-url}") String baseUrl,
            @Value("${app.model.zealman.provider-key:zealman}") String providerKey,
            @Value("${app.model.zealman.first-last-workflow-id:minimax_h3_首尾帧生视频}") String firstLastWorkflowId,
            @Value("${app.model.zealman.first-last-image-node-fields:137:image,139:image}") List<String> firstLastImageNodeFieldList,
            @Value("#{${app.model.zealman.first-last-default-input-values:{}}}") Map<String, Object> firstLastDefaultInputValues,
            @Value("${app.model.zealman.text-node-field:146:prompt}") String textNodeField,
            @Value("${app.model.zealman.seed-node-field:129:noise_seed}") String seedNodeField,
            @Value("${app.model.zealman.width-node-field:145:自定义宽}") String widthNodeField,
            @Value("${app.model.zealman.height-node-field:145:自定义高}") String heightNodeField,
            @Value("${app.model.zealman.duration-node-field:147:value}") String durationNodeField,
            @Value("#{${app.model.zealman.aspect-ratio-map:{'16:9':'864,480','9:16':'480,864','1:1':'704,704'}}}") Map<String, String> aspectRatioMap,
            @Value("#{${app.model.zealman.resolution-scale:{'480P':'1.0','720P':'1.5','1080P':'2.25','4K':'4.5'}}}") Map<String, Double> resolutionScale,
            @Value("${app.model.zealman.fisher-t2v-workflow-id:minimax-h3-fisher-t2v}") String fisherT2vWorkflowId,
            @Value("${app.model.zealman.fisher-ref-workflow-id:minimax-h3-fisher-ref}") String fisherRefWorkflowId,
            @Value("${app.model.zealman.fisher-t2v-prompt-field:234:value}") String fisherT2vPromptField,
            @Value("${app.model.zealman.fisher-t2v-aspect-ratio-field:235:aspect_ratio}") String fisherT2vAspectRatioField,
            @Value("${app.model.zealman.fisher-t2v-megapixels-field:235:megapixels}") String fisherT2vMegapixelsField,
            @Value("${app.model.zealman.fisher-t2v-duration-field:236:value}") String fisherT2vDurationField,
            @Value("${app.model.zealman.fisher-t2v-seed-field:306:noise_seed}") String fisherT2vSeedField,
            @Value("${app.model.zealman.fisher-ref-prompt-field:339:value}") String fisherRefPromptField,
            @Value("${app.model.zealman.fisher-ref-aspect-ratio-field:340:aspect_ratio}") String fisherRefAspectRatioField,
            @Value("${app.model.zealman.fisher-ref-megapixels-field:340:megapixels}") String fisherRefMegapixelsField,
            @Value("${app.model.zealman.fisher-ref-duration-field:350:value}") String fisherRefDurationField,
            @Value("${app.model.zealman.fisher-ref-seed-field:348:noise_seed}") String fisherRefSeedField,
            @Value("${app.model.zealman.fisher-ref-image-node-fields:362:image,364:image,365:image}") List<String> fisherRefImageNodeFieldList,
            @Value("#{${app.model.zealman.fisher-aspect-ratio-map:{'16:9':'16:9 (Widescreen)','9:16':'9:16 (Portrait Widescreen)','1:1':'1:1 (Square)'}}}") Map<String, String> fisherAspectRatioMap,
            @Value("#{${app.model.zealman.fisher-megapixels-map:{'480P':'0.4','720P':'0.9','1080P':'1.0','4K':'1.0'}}}") Map<String, Double> fisherMegapixelsMap,
            ApiKeyResolver apiKeyResolver,
            AssetStorage assetStorage
    ) {
        this.baseUrl = baseUrl.endsWith("/") ? baseUrl.substring(0, baseUrl.length() - 1) : baseUrl;
        this.providerKey = providerKey;
        this.apiKeyResolver = apiKeyResolver;
        this.firstLastWorkflowId = firstLastWorkflowId;
        this.firstLastImageNodeFields = firstLastImageNodeFieldList != null
                ? firstLastImageNodeFieldList.stream().filter(s -> s != null && !s.isBlank()).toArray(String[]::new)
                : new String[0];
        this.firstLastDefaultInputValues = firstLastDefaultInputValues != null ? firstLastDefaultInputValues : Map.of();
        this.textNodeField = textNodeField;
        this.seedNodeField = seedNodeField;
        this.widthNodeField = widthNodeField;
        this.heightNodeField = heightNodeField;
        this.durationNodeField = durationNodeField;
        this.aspectRatioMap = aspectRatioMap != null ? aspectRatioMap : Map.of();
        this.resolutionScale = resolutionScale != null ? resolutionScale : Map.of();

        this.fisherT2vWorkflowId = fisherT2vWorkflowId;
        this.fisherT2vPromptField = fisherT2vPromptField;
        this.fisherT2vAspectRatioField = fisherT2vAspectRatioField;
        this.fisherT2vMegapixelsField = fisherT2vMegapixelsField;
        this.fisherT2vDurationField = fisherT2vDurationField;
        this.fisherT2vSeedField = fisherT2vSeedField;
        this.fisherRefWorkflowId = fisherRefWorkflowId;
        this.fisherRefPromptField = fisherRefPromptField;
        this.fisherRefAspectRatioField = fisherRefAspectRatioField;
        this.fisherRefMegapixelsField = fisherRefMegapixelsField;
        this.fisherRefDurationField = fisherRefDurationField;
        this.fisherRefSeedField = fisherRefSeedField;
        this.fisherRefImageNodeFields = fisherRefImageNodeFieldList != null
                ? fisherRefImageNodeFieldList.stream().filter(s -> s != null && !s.isBlank()).toArray(String[]::new)
                : new String[0];
        this.fisherAspectRatioMap = fisherAspectRatioMap != null ? fisherAspectRatioMap : Map.of();
        this.fisherMegapixelsMap = fisherMegapixelsMap != null ? fisherMegapixelsMap : Map.of();
        this.assetStorage = assetStorage;

        HttpClient httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(10))
                .build();

        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(httpClient);
        factory.setReadTimeout(Duration.ofSeconds(120));

        this.restClient = RestClient.builder()
                .baseUrl(this.baseUrl)
                .requestFactory(factory)
                .defaultHeader("Content-Type", "application/json")
                .build();

        this.downloadClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(10))
                .build();

        this.uploadClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(30))
                .build();

        log.info("ZealmanVideoModelAdapter initialized: baseUrl={}, firstLastWorkflow={} firstLastImageNodes={}, fisherT2v={}, fisherRef={} refImageNodes={}",
                this.baseUrl, firstLastWorkflowId, java.util.Arrays.toString(this.firstLastImageNodeFields),
                fisherT2vWorkflowId, fisherRefWorkflowId, java.util.Arrays.toString(this.fisherRefImageNodeFields));
    }

    @Override
    public Modality getModality() {
        return Modality.VIDEO;
    }

    @Override
    public String getProviderKey() {
        return providerKey;
    }

    @Override
    public ModelResponse invoke(ModelRequest request) {
        long invokeStart = System.currentTimeMillis();
        String scene = request.getScene() != null ? request.getScene() : "default";
        // 运行时解析接口地址：勾选的模型走用户自有配置，未勾选用平台默认（zealman 平台侧无 Key）
        ApiKeyResolver.ResolvedCredential cred = apiKeyResolver.resolve(request, providerKey);
        String effBase = cred.base();

        try {
            String mode = getStringParam(request, "mode", "reference");
            List<AssetRef> refs = request.getReferences();
            boolean hasRefs = refs != null && !refs.isEmpty();
            boolean isFirstLastMode = "first-frame".equals(mode) || "first-last-frame".equals(mode);

            log.info("Calling Zealman H3 Video API mode={} hasRefs={} scene={} promptLen={} keySource={}",
                    mode, hasRefs, scene,
                    request.getPrompt() != null ? request.getPrompt().length() : 0,
                    cred.userOwned() ? "USER" : "PLATFORM");

            Map<String, Object> inputValues;
            String effWorkflowId;

            if (isFirstLastMode) {
                if (!hasRefs) {
                    throw new RuntimeException("首尾帧模式必须上传参考图（首帧/尾帧）");
                }
                effWorkflowId = firstLastWorkflowId;
                inputValues = buildFirstLastInputValues(request, refs, effBase);
            } else if (hasRefs) {
                // 参考生视频（有图）-> Fisher 多图参考分支
                effWorkflowId = fisherRefWorkflowId;
                inputValues = buildFisherRefInputValues(request, refs, effBase);
            } else {
                // 参考生视频（无图）-> Fisher 文生视频分支兜底
                effWorkflowId = fisherT2vWorkflowId;
                inputValues = buildFisherT2vInputValues(request);
            }

            // 提交工作流
            Map<String, Object> requestBody = new HashMap<>();
            requestBody.put("workflow_id", effWorkflowId);
            requestBody.put("input_values", inputValues);

            String submitResponse = restClient.post()
                    .uri(URI.create(effBase + "/api/workflow/generate"))
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(requestBody)
                    .retrieve()
                    .body(String.class);

            JsonNode submitRoot = objectMapper.readTree(submitResponse);
            if (!submitRoot.path("success").asBoolean(false)) {
                throw new RuntimeException("Zealman API 提交任务失败: " + submitResponse);
            }
            String promptId = submitRoot.path("prompt_id").asText("");
            if (promptId.isEmpty()) {
                throw new RuntimeException("Zealman API 提交任务未返回 prompt_id: " + submitResponse);
            }
            log.info("Zealman H3 task submitted: workflow={} promptId={}", effWorkflowId, promptId);

            // 轮询结果
            String videoUrl = pollResultUntilDone(promptId, invokeStart, effBase);

            // 下载并存储
            String fileRef = downloadAndStore(videoUrl, request, effBase);

            log.info("Zealman H3 video stored as fileRef={}", fileRef);
            return ModelResponse.builder()
                    .content(fileRef)
                    .tokenCount(200)
                    .estimated(true)
                    .providerTaskId(promptId)
                    .build();

        } catch (Exception e) {
            log.error("Zealman H3 Video API call failed: {}", e.getMessage(), e);
            String message = "H3视频生成失败: " + e.getMessage();
            if (cred.userOwned()) {
                message += "\n[提示] 本次调用使用你在「账户中心 → 模型接入」配置的接口地址，请检查配置是否有效，或清除后恢复使用平台默认";
            }
            throw new RuntimeException(message, e);
        }
    }

    /**
     * 首帧/首尾帧工作流 input_values（MiniMaxH3ImageToVideo 旧结构）
     * first_frame/last_frame 必填：first-frame 两张都用第 1 张图；first-last-frame 第 1 张=首帧、第 2 张=尾帧
     */
    private Map<String, Object> buildFirstLastInputValues(ModelRequest request, List<AssetRef> refs, String effBase) {
        String mode = getStringParam(request, "mode", "reference");
        Map<String, Object> inputValues = new HashMap<>(firstLastDefaultInputValues);
        inputValues.put(textNodeField, request.getPrompt() != null ? request.getPrompt() : "");
        inputValues.put(seedNodeField, new Random().nextInt(999999999));

        // 画幅/画质：前端 aspectRatio + resolution -> 宽高写入动态节点
        String aspectRatio = getStringParam(request, "aspectRatio", "16:9");
        String resolution = getStringParam(request, "resolution", "720P");
        int[] wh = resolveWidthHeight(aspectRatio, resolution);
        if (wh != null) {
            inputValues.put(widthNodeField, wh[0]);
            inputValues.put(heightNodeField, wh[1]);
            log.info("H3 firstLast aspectRatio={} resolution={} -> {}x{}", aspectRatio, resolution, wh[0], wh[1]);
        }

        // 时长
        putDuration(inputValues, durationNodeField, request);

        // 图片：2 个节点
        int nodesToFill = Math.min(2, firstLastImageNodeFields.length);
        for (int i = 0; i < nodesToFill; i++) {
            int refIndex = "first-frame".equals(mode) ? 0 : Math.min(i, refs.size() - 1);
            String imageName = uploadImage(refs.get(refIndex), effBase);
            if (imageName == null) {
                throw new RuntimeException("参考图上传到 zealman 实例失败: " + refs.get(refIndex).getFileRef());
            }
            inputValues.put(firstLastImageNodeFields[i], imageName);
            log.info("H3 firstLast image[{}] <- ref[{}] node={} name={}", i, refIndex, firstLastImageNodeFields[i], imageName);
        }
        return inputValues;
    }

    /**
     * Fisher 多图参考分支（Ref2VA）input_values
     * 3 个 LoadImage 槽位（ref_image_0/1/2 已连死），不足 3 张时用第 1 张补满，避免空 LoadImage 报错
     */
    private Map<String, Object> buildFisherRefInputValues(ModelRequest request, List<AssetRef> refs, String effBase) {
        Map<String, Object> inputValues = new HashMap<>();
        inputValues.put(fisherRefPromptField, request.getPrompt() != null ? request.getPrompt() : "");
        inputValues.put(fisherRefSeedField, new Random().nextInt(999999999));

        // 画幅：aspect_ratio 预设字符串 + megapixels
        putAspectAndMegapixels(inputValues, fisherRefAspectRatioField, fisherRefMegapixelsField, request);
        // 时长
        putDuration(inputValues, fisherRefDurationField, request);

        // 图片：填满所有槽位，参考图不足时第 1 张兜底
        int refCount = refs.size();
        for (int i = 0; i < fisherRefImageNodeFields.length; i++) {
            int refIndex = Math.min(i, refCount - 1);
            String imageName = uploadImage(refs.get(refIndex), effBase);
            if (imageName == null) {
                throw new RuntimeException("参考图上传到 zealman 实例失败: " + refs.get(refIndex).getFileRef()
                        + "（Fisher 多图参考工作流 LoadImage 已清空默认图，图片必须上传成功，否则 ComfyUI 报 Is a directory 错误）");
            }
            inputValues.put(fisherRefImageNodeFields[i], imageName);
            log.info("H3 fisherRef image[{}] <- ref[{}] node={} name={}", i, refIndex, fisherRefImageNodeFields[i], imageName);
        }
        return inputValues;
    }

    /**
     * Fisher 文生视频分支（T2VA）input_values
     */
    private Map<String, Object> buildFisherT2vInputValues(ModelRequest request) {
        Map<String, Object> inputValues = new HashMap<>();
        inputValues.put(fisherT2vPromptField, request.getPrompt() != null ? request.getPrompt() : "");
        inputValues.put(fisherT2vSeedField, new Random().nextInt(999999999));
        putAspectAndMegapixels(inputValues, fisherT2vAspectRatioField, fisherT2vMegapixelsField, request);
        putDuration(inputValues, fisherT2vDurationField, request);
        return inputValues;
    }

    /**
     * 将前端画幅/画质映射为 ResolutionSelector 的 aspect_ratio 预设字符串 + megapixels
     */
    private void putAspectAndMegapixels(Map<String, Object> inputValues, String aspectField, String megapixelsField, ModelRequest request) {
        String aspectRatio = getStringParam(request, "aspectRatio", "16:9");
        String resolution = getStringParam(request, "resolution", "720P");

        String preset = fisherAspectRatioMap.getOrDefault(aspectRatio, "16:9 (Widescreen)");
        inputValues.put(aspectField, preset);

        double mp = 0.9;
        if (resolution != null) {
            Double m = fisherMegapixelsMap.get(resolution);
            if (m != null) mp = m;
        }
        inputValues.put(megapixelsField, mp);
        log.info("H3 fisher aspectRatio={} resolution={} -> preset={} megapixels={}", aspectRatio, resolution, preset, mp);
    }

    /**
     * 写入时长参数（秒），由工作流内的表达式节点自动换算帧数
     */
    private void putDuration(Map<String, Object> inputValues, String durationField, ModelRequest request) {
        if (request.getParams() != null && request.getParams().containsKey("duration")) {
            Object duration = request.getParams().get("duration");
            if (duration != null) {
                inputValues.put(durationField, duration);
                log.info("H3 duration={} -> {}={}", duration, durationField, duration);
            }
        }
    }

    /**
     * 轮询工作流结果直到完成或超时
     */
    private String pollResultUntilDone(String promptId, long invokeStart, String effBase) {
        int elapsed = 0;
        int pollCount = 0;
        while (elapsed < MAX_POLL_SECONDS) {
            try {
                Thread.sleep(POLL_INTERVAL_SECONDS * 1000L);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                throw new RuntimeException("H3视频生成轮询被中断", e);
            }
            elapsed += POLL_INTERVAL_SECONDS;
            pollCount++;

            try {
                String response = restClient.get()
                        .uri(URI.create(effBase + "/api/workflow/result?prompt_id=" + promptId))
                        .retrieve()
                        .body(String.class);

                JsonNode root = objectMapper.readTree(response);
                boolean pending = root.path("pending").asBoolean(true);
                log.info("Zealman H3 task {} pending={} (elapsed={}s, poll#{})", promptId, pending, elapsed, pollCount);

                if (!pending) {
                    JsonNode results = root.path("results");
                    if (results.isArray() && results.size() > 0) {
                        // 优先找 video 类型
                        for (JsonNode r : results) {
                            String type = r.path("type").asText("");
                            if ("video".equals(type)) {
                                String url = r.path("url").asText("");
                                if (!url.isEmpty()) return url;
                            }
                        }
                        // 没找到 video 类型，取第一个结果的 url
                        String url = results.get(0).path("url").asText("");
                        if (!url.isEmpty()) return url;
                    }
                    // pending=false 但无结果
                    throw new RuntimeException("H3视频生成完成但未返回结果: " + response);
                }
            } catch (RuntimeException e) {
                throw e;
            } catch (Exception e) {
                log.warn("Failed to parse poll response: {}", e.getMessage());
            }
        }

        throw new RuntimeException("H3视频生成超时（" + MAX_POLL_SECONDS + "秒）");
    }

    /**
     * 下载远程视频并存储到本地
     */
    private String downloadAndStore(String videoPath, ModelRequest request, String effBase) {
        try {
            String fullUrl = effBase + videoPath;
            Path tempFile = Files.createTempFile("zealman-h3-", ".mp4");

            HttpRequest downloadReq = HttpRequest.newBuilder()
                    .uri(URI.create(fullUrl))
                    .timeout(Duration.ofSeconds(120))
                    .GET()
                    .build();

            HttpResponse<Path> downloadResp = downloadClient.send(
                    downloadReq, HttpResponse.BodyHandlers.ofFile(tempFile));

            if (downloadResp.statusCode() != 200) {
                throw new RuntimeException("下载H3视频失败, HTTP " + downloadResp.statusCode());
            }

            try (InputStream is = Files.newInputStream(tempFile)) {
                String scope = "generated";
                String ownerKey = request.getJobId() != null ? String.valueOf(request.getJobId()) : "default";
                return assetStorage.put(is, "video/mp4", scope, ownerKey);
            } finally {
                Files.deleteIfExists(tempFile);
            }
        } catch (Exception e) {
            throw new RuntimeException("下载并存储H3视频失败: " + e.getMessage(), e);
        }
    }

    /**
     * 上传图片到 zealman 实例，返回 ComfyUI input 目录中的 name
     */
    private String uploadImage(AssetRef ref, String effBase) {
        try {
            if (ref.getFileRef() == null) return null;
            // 公网 URL 直接返回，无需上传
            if (ref.getFileRef().startsWith("http")) return ref.getFileRef();

            InputStream is = assetStorage.get(ref.getFileRef());
            byte[] bytes = is.readAllBytes();
            is.close();

            // 推断 MIME 类型
            String contentType = ref.getContentType();
            if (contentType == null || contentType.isEmpty()) {
                String lower = ref.getFileRef().toLowerCase();
                if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) contentType = "image/jpeg";
                else if (lower.endsWith(".webp")) contentType = "image/webp";
                else contentType = "image/png";
            }

            // 推断文件名
            String ext = ".png";
            String lower = ref.getFileRef().toLowerCase();
            if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) ext = ".jpg";
            else if (lower.endsWith(".webp")) ext = ".webp";
            String filename = "upload" + ext;

            // 构建 multipart/form-data 请求体
            String boundary = "----ZealmanBoundary" + System.currentTimeMillis();
            ByteArrayOutputStream body = new ByteArrayOutputStream();
            String header = "--" + boundary + "\r\n" +
                    "Content-Disposition: form-data; name=\"file\"; filename=\"" + filename + "\"\r\n" +
                    "Content-Type: " + contentType + "\r\n\r\n";
            body.write(header.getBytes(StandardCharsets.UTF_8));
            body.write(bytes);
            String footer = "\r\n--" + boundary + "--\r\n";
            body.write(footer.getBytes(StandardCharsets.UTF_8));

            HttpRequest uploadReq = HttpRequest.newBuilder()
                    .uri(URI.create(effBase + "/api/comfy/upload/file"))
                    .header("Content-Type", "multipart/form-data; boundary=" + boundary)
                    .timeout(Duration.ofSeconds(60))
                    .POST(HttpRequest.BodyPublishers.ofByteArray(body.toByteArray()))
                    .build();

            HttpResponse<String> uploadResp = uploadClient.send(uploadReq, HttpResponse.BodyHandlers.ofString());
            if (uploadResp.statusCode() != 200) {
                log.warn("Failed to upload image to zealman: HTTP {} - {}", uploadResp.statusCode(), uploadResp.body());
                return null;
            }

            JsonNode root = objectMapper.readTree(uploadResp.body());
            String name = root.path("name").asText("");
            log.info("Uploaded image to zealman: {} -> {}", ref.getFileRef(), name);
            return name.isEmpty() ? null : name;

        } catch (Exception e) {
            log.warn("Failed to upload image to zealman: {} - {}", ref.getFileRef(), e.getMessage());
            return null;
        }
    }

    private String getStringParam(ModelRequest request, String key, String defaultValue) {
        if (request.getParams() != null && request.getParams().containsKey(key)) {
            Object val = request.getParams().get(key);
            return val != null ? val.toString() : defaultValue;
        }
        return defaultValue;
    }

    /**
     * 根据画幅和画质计算实际宽高（对齐到 H3 latent 缩放倍数 32），首尾帧工作流使用
     */
    private int[] resolveWidthHeight(String aspectRatio, String resolution) {
        String base = aspectRatioMap.get(aspectRatio);
        if (base == null) {
            base = aspectRatioMap.getOrDefault("16:9", "864,480");
        }
        String[] parts = base.split(",");
        int baseW = Integer.parseInt(parts[0].trim());
        int baseH = Integer.parseInt(parts[1].trim());

        double scale = 1.0;
        if (resolution != null) {
            Double s = resolutionScale.get(resolution);
            if (s != null) scale = s;
        }

        int w = (int) Math.round(baseW * scale);
        int h = (int) Math.round(baseH * scale);
        w = Math.max(32, Math.round((float) w / 32) * 32);
        h = Math.max(32, Math.round((float) h / 32) * 32);
        return new int[]{w, h};
    }
}
