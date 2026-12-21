package com.aigc.platform.agent;

import com.aigc.platform.shared.model.ApiKeyResolver;
import com.aigc.platform.shared.model.Modality;
import com.aigc.platform.shared.model.ModelRequest;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageWriteParam;
import javax.imageio.ImageWriter;
import javax.imageio.stream.MemoryCacheImageOutputStream;
import java.awt.*;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.List;

/**
 * 视觉参考 VLM（多模态识图）服务：
 * 1. 上墙前「拼图看图验货」：将 4–6 张候选图拼成 1 张带编号的联络表（Contact Sheet），
 *    单次 VLM 调用选出最贴合目标描述的一张，淘汰电商图/地图/跑偏图。
 * 2. 选中后「看图反推特征」：仅对用户最终选定（或上传）的 1 张图提取结构化视觉特征，
 *    写入《视觉参考设定》并回传给纯文本导演 Agent 撰写精准生图提示词。
 *
 * 复用现有 TEXT / Tokengine 网关凭据，无需额外密钥；任何异常均平滑降级，绝不阻塞创作流程。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class VisualReferenceVlmService {

    private static final List<String> FALLBACK_VISION_MODELS = List.of(
            "qwen/qwen4-max",
            "kimi-k3",
            "z-ai/glm-5.4"
    );

    private final ApiKeyResolver apiKeyResolver;
    private final ObjectMapper objectMapper;

    @Value("${app.model.text.provider-key:deepseek}")
    private String textProviderKey;

    @Value("${app.visual-ref.vlm-enabled:true}")
    private boolean vlmEnabled;

    @Value("${app.visual-ref.vlm-rerank-enabled:true}")
    private boolean vlmRerankEnabled;

    @Value("${app.visual-ref.vlm-extract-enabled:true}")
    private boolean vlmExtractEnabled;

    @Value("${app.visual-ref.vlm-model:qwen/qwen4-max}")
    private String configuredVlmModel;

    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(8))
            .version(HttpClient.Version.HTTP_1_1)
            .build();

    /** 运行时缓存已验证支持识图的模型 ID；若网关暂不支持识图则短暂退避 5 分钟避免反复报错 */
    private volatile String verifiedVisionModel = null;
    private volatile Instant visionBackoffUntil = Instant.EPOCH;

    public record VisionSelection(int bestIndex, String reason, String modelUsed) {}

    /**
     * 工具箱显式按需工具：仅在用户明确针对外部无标签图片提问“是什么风格/画面”时调用。
     * 返回 1~2 句简短中文结论（<= 50 字），适合 Flow 底部字幕展示。
     */
    public Optional<String> analyzeImageStyle(byte[] imageBytes, String question) {
        if (!vlmEnabled || imageBytes == null || imageBytes.length < 128) {
            return Optional.empty();
        }
        if (Instant.now().isBefore(visionBackoffUntil)) {
            return Optional.empty();
        }
        try {
            byte[] jpeg = resizeToJpeg(imageBytes, 768);
            if (jpeg == null || jpeg.length < 128) {
                return Optional.empty();
            }
            String q = (question != null && !question.isBlank()) ? question.trim() : "这张图的视觉风格、配色与核心元素是什么？";
            String prompt = """
                    你是资深影视美术指导。请用简体中文简洁回答用户对这张参考图的提问：
                    问题：%s
                    要求：直接给结论（风格名称 + 2~3 个关键色彩/构图/材质特征），不超过 45 个汉字，不要Markdown，不要寒暄。
                    """.formatted(q);
            VlmReply reply = callVisionModel(prompt, jpeg, 160);
            if (reply == null || reply.content() == null || reply.content().isBlank()) {
                return Optional.empty();
            }
            String cleaned = reply.content().replaceAll("\\s+", " ").trim();
            return cleaned.isEmpty() ? Optional.empty() : Optional.of(cleaned);
        } catch (Exception e) {
            log.warn("analyzeImageStyle failed: {}", e.getMessage());
            return Optional.empty();
        }
    }

    public record ExtractedVisualTraits(
            String subjectVisuals,
            String costumeOrDetails,
            String lightingAndColor,
            String promptKeywordsEn,
            String modelUsed
    ) {
        public boolean hasContent() {
            return (subjectVisuals != null && !subjectVisuals.isBlank())
                    || (costumeOrDetails != null && !costumeOrDetails.isBlank())
                    || (lightingAndColor != null && !lightingAndColor.isBlank())
                    || (promptKeywordsEn != null && !promptKeywordsEn.isBlank());
        }
    }

    /**
     * 将 2~6 张候选参考图拼成 1 张带 #1~#N 编号的网格图，调用 VLM 选出最贴合目标描述的一张（返回 0-based 索引）
     */
    public Optional<VisionSelection> selectBestCandidate(
            String label,
            String summary,
            List<byte[]> candidateImageBytes
    ) {
        if (!vlmEnabled || !vlmRerankEnabled || candidateImageBytes == null || candidateImageBytes.size() < 2) {
            return Optional.empty();
        }
        if (Instant.now().isBefore(visionBackoffUntil)) {
            return Optional.empty();
        }

        try {
            byte[] sheetJpeg = buildContactSheetJpeg(candidateImageBytes);
            if (sheetJpeg == null || sheetJpeg.length < 256) {
                return Optional.empty();
            }
            int count = Math.min(6, candidateImageBytes.size());
            String prompt = """
                    你是资深影视美术指导。现在需要为目标方向挑选最贴合的视觉参考图：
                    - 方向名称：%s
                    - 画面描述：%s

                    附图中共有 %d 张候选图，每张左上角标有编号 #1 到 #%d。
                    请用人眼判断哪一张【主体形象、服饰/场景元素与整体氛围】最贴合目标描述。
                    必须严格排除：白底电商/Cosplay商品图、2D游戏地图/攻略UI截图、纯布料色卡、纯文字海报、与目标毫无关系的无关剧照。
                    请仅返回纯 JSON（不要 markdown 代码块）：
                    {"best": 1到%d之间的整数（如果全部严重跑偏返回0）, "reason": "15字以内中文理由"}
                    """.formatted(nz(label), nz(summary), count, count, count);

            VlmReply reply = callVisionModel(prompt, sheetJpeg, 180);
            if (reply == null || reply.content().isBlank()) return Optional.empty();

            JsonNode root = parseJsonLenient(reply.content());
            if (root == null) return Optional.empty();
            int best = root.path("best").asInt(0);
            String reason = root.path("reason").asText("").trim();
            if (best >= 1 && best <= count) {
                log.info("VLM rerank [{}] picked #{} via {}: {}", label, best, reply.modelUsed(), reason);
                return Optional.of(new VisionSelection(best - 1, reason, reply.modelUsed()));
            }
            log.info("VLM rerank [{}] rejected all candidates (best=0): {}", label, reason);
            return Optional.empty();
        } catch (Exception e) {
            log.warn("VLM contact-sheet rerank skipped for [{}]: {}", label, e.getMessage());
            return Optional.empty();
        }
    }

    /**
     * 对用户最终选定（或上传）的 1 张参考图提取结构化视觉特征，供项目设定文档与纯文本导演 Agent 使用
     */
    public Optional<ExtractedVisualTraits> extractVisualTraits(
            String dimension,
            String chosenLabel,
            String customNote,
            byte[] imageBytes
    ) {
        if (!vlmEnabled || !vlmExtractEnabled || imageBytes == null || imageBytes.length < 128) {
            return Optional.empty();
        }
        if (Instant.now().isBefore(visionBackoffUntil)) {
            return Optional.empty();
        }

        try {
            byte[] resized = resizeToJpeg(imageBytes, 768);
            if (resized == null || resized.length < 128) return Optional.empty();

            String noteLine = nz(customNote).isEmpty() ? "" : ("\n- 用户补充微调要求：" + customNote.trim());
            String prompt = """
                    你是资深影视概念美术与摄影指导。用户选定了这张参考图作为【%s（%s）】的视觉基准。%s
                    请仔细观察画面可见细节，提取可直接用于 AI 生图/生视频提示词的结构化视觉特征（只描述画面客观可见的视觉元素，不编造剧情）。
                    请仅返回纯 JSON（不要 markdown 代码块）：
                    {
                      "subject_visuals": "人物外貌/年龄/五官/胡须发型/神态，或场景建筑/地貌/空间结构（中文 30-70 字）",
                      "costume_or_details": "服饰款式/材质纹理/配饰道具，或核心环境细节（中文 20-55 字）",
                      "lighting_and_color": "主色调、光影方向、对比度、镜头景别与画面质感（中文 20-55 字）",
                      "prompt_keywords_en": "15-26 个精准英文视觉特征关键词，逗号分隔"
                    }
                    """.formatted(nz(dimension), nz(chosenLabel), noteLine);

            VlmReply reply = callVisionModel(prompt, resized, 420);
            if (reply == null || reply.content().isBlank()) return Optional.empty();

            JsonNode root = parseJsonLenient(reply.content());
            if (root == null) return Optional.empty();

            ExtractedVisualTraits traits = new ExtractedVisualTraits(
                    root.path("subject_visuals").asText("").trim(),
                    root.path("costume_or_details").asText("").trim(),
                    root.path("lighting_and_color").asText("").trim(),
                    root.path("prompt_keywords_en").asText("").trim(),
                    reply.modelUsed()
            );
            if (!traits.hasContent()) return Optional.empty();
            log.info("VLM extracted traits for [{}] via {} ({} chars)", dimension, reply.modelUsed(), traits.promptKeywordsEn().length());
            return Optional.of(traits);
        } catch (Exception e) {
            log.warn("VLM trait extraction skipped for [{}]: {}", dimension, e.getMessage());
            return Optional.empty();
        }
    }

    /* ==================== 拼图与压缩（纯 JDK BufferedImage，零外部依赖） ==================== */

    static byte[] buildContactSheetJpeg(List<byte[]> rawImages) {
        List<BufferedImage> decoded = new ArrayList<>();
        for (byte[] b : rawImages) {
            if (decoded.size() >= 6) break;
            if (b == null || b.length < 128) continue;
            try {
                BufferedImage img = ImageIO.read(new ByteArrayInputStream(b));
                if (img != null && img.getWidth() >= 32 && img.getHeight() >= 32) {
                    decoded.add(img);
                }
            } catch (Exception ignored) {}
        }
        if (decoded.size() < 2) return null;

        int count = decoded.size();
        int cols = count <= 2 ? 2 : 3;
        int rows = (int) Math.ceil(count / (double) cols);
        int cellW = 300;
        int cellH = 210;
        int gap = 8;
        int totalW = cols * cellW + (cols + 1) * gap;
        int totalH = rows * cellH + (rows + 1) * gap;

        BufferedImage sheet = new BufferedImage(totalW, totalH, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = sheet.createGraphics();
        try {
            g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
            g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
            g.setColor(new Color(24, 24, 27));
            g.fillRect(0, 0, totalW, totalH);

            Font badgeFont = new Font(Font.SANS_SERIF, Font.BOLD, 20);
            g.setFont(badgeFont);

            for (int i = 0; i < count; i++) {
                int r = i / cols;
                int c = i % cols;
                int x = gap + c * (cellW + gap);
                int y = gap + r * (cellH + gap);

                BufferedImage src = decoded.get(i);
                drawCenterCover(g, src, x, y, cellW, cellH);

                // 左上角高对比编号徽章 #1 ~ #6
                String tag = "#" + (i + 1);
                g.setColor(new Color(0, 0, 0, 210));
                g.fillRoundRect(x + 6, y + 6, 44, 30, 8, 8);
                g.setColor(Color.WHITE);
                g.drawString(tag, x + 15, y + 28);
            }
        } finally {
            g.dispose();
        }
        return encodeJpeg(sheet, 0.78f);
    }

    static byte[] resizeToJpeg(byte[] rawBytes, int maxSide) {
        try {
            BufferedImage src = ImageIO.read(new ByteArrayInputStream(rawBytes));
            if (src == null) return null;
            int w = src.getWidth();
            int h = src.getHeight();
            double scale = Math.min(1.0, (double) maxSide / Math.max(w, h));
            int nw = Math.max(1, (int) Math.round(w * scale));
            int nh = Math.max(1, (int) Math.round(h * scale));

            BufferedImage dst = new BufferedImage(nw, nh, BufferedImage.TYPE_INT_RGB);
            Graphics2D g = dst.createGraphics();
            try {
                g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
                g.setColor(Color.WHITE);
                g.fillRect(0, 0, nw, nh);
                g.drawImage(src, 0, 0, nw, nh, null);
            } finally {
                g.dispose();
            }
            return encodeJpeg(dst, 0.82f);
        } catch (Exception e) {
            return null;
        }
    }

    private static void drawCenterCover(Graphics2D g, BufferedImage src, int x, int y, int dstW, int dstH) {
        int sw = src.getWidth();
        int sh = src.getHeight();
        double srcRatio = (double) sw / sh;
        double dstRatio = (double) dstW / dstH;
        int sx, sy, cw, ch;
        if (srcRatio > dstRatio) {
            ch = sh;
            cw = Math.max(1, (int) Math.round(sh * dstRatio));
            sx = (sw - cw) / 2;
            sy = 0;
        } else {
            cw = sw;
            ch = Math.max(1, (int) Math.round(sw / dstRatio));
            sx = 0;
            sy = (sh - ch) / 2;
        }
        g.drawImage(src, x, y, x + dstW, y + dstH, sx, sy, sx + cw, sy + ch, null);
    }

    private static byte[] encodeJpeg(BufferedImage img, float quality) {
        try (ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
            Iterator<ImageWriter> writers = ImageIO.getImageWritersByFormatName("jpeg");
            if (writers.hasNext()) {
                ImageWriter writer = writers.next();
                try (MemoryCacheImageOutputStream out = new MemoryCacheImageOutputStream(baos)) {
                    writer.setOutput(out);
                    ImageWriteParam param = writer.getDefaultWriteParam();
                    if (param.canWriteCompressed()) {
                        param.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
                        param.setCompressionQuality(quality);
                    }
                    writer.write(null, new IIOImage(img, null, null), param);
                } finally {
                    writer.dispose();
                }
            } else {
                ImageIO.write(img, "jpg", baos);
            }
            return baos.toByteArray();
        } catch (Exception e) {
            return null;
        }
    }

    /* ==================== OpenAI 兼容多模态调用（含自动模型探测与退避） ==================== */

    private record VlmReply(String content, String modelUsed) {}

    private VlmReply callVisionModel(String prompt, byte[] jpegBytes, int maxTokens) {
        ModelRequest dummyReq = ModelRequest.builder()
                .modality(Modality.TEXT)
                .scene("VISUAL_REF_VLM")
                .build();
        ApiKeyResolver.ResolvedCredential cred = apiKeyResolver.resolve(dummyReq, textProviderKey);
        if (cred == null || nz(cred.base()).isEmpty() || nz(cred.apiKey()).isEmpty()) {
            return null;
        }
        String endpoint = cred.fullUrl() ? cred.base() : stripTrailingSlash(cred.base()) + "/chat/completions";
        String dataUrl = "data:image/jpeg;base64," + Base64.getEncoder().encodeToString(jpegBytes);

        List<String> candidates = new ArrayList<>();
        if (verifiedVisionModel != null && !verifiedVisionModel.isBlank()) {
            candidates.add(verifiedVisionModel);
        } else {
            if (!nz(configuredVlmModel).isEmpty()) candidates.add(configuredVlmModel.trim());
            for (String m : FALLBACK_VISION_MODELS) {
                if (!candidates.contains(m)) candidates.add(m);
            }
        }

        for (String modelId : candidates) {
            try {
                Map<String, Object> body = new LinkedHashMap<>();
                body.put("model", modelId);
                body.put("temperature", 0.1);
                body.put("max_tokens", maxTokens);
                body.put("thinking", Map.of("type", "disabled"));
                body.put("messages", List.of(Map.of(
                        "role", "user",
                        "content", List.of(
                                Map.of("type", "text", "text", prompt),
                                Map.of("type", "image_url", "image_url", Map.of("url", dataUrl))
                        )
                )));

                HttpRequest req = HttpRequest.newBuilder()
                        .uri(URI.create(endpoint))
                        .timeout(Duration.ofSeconds(18))
                        .header("Content-Type", "application/json")
                        .header("Authorization", cred.authHeader())
                        .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(body), StandardCharsets.UTF_8))
                        .build();

                HttpResponse<String> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
                if (resp.statusCode() >= 200 && resp.statusCode() < 300) {
                    JsonNode root = objectMapper.readTree(resp.body());
                    String content = root.path("choices").path(0).path("message").path("content").asText("").trim();
                    if (!content.isEmpty()) {
                        verifiedVisionModel = modelId;
                        return new VlmReply(content, modelId);
                    }
                } else {
                    log.debug("VLM model [{}] returned HTTP {}: {}", modelId, resp.statusCode(), truncate(resp.body(), 200));
                }
            } catch (Exception e) {
                log.debug("VLM model [{}] call failed: {}", modelId, e.getMessage());
            }
        }

        // 所有候选模型均不支持识图或超时，退避 5 分钟避免拖慢后续请求
        visionBackoffUntil = Instant.now().plus(Duration.ofMinutes(5));
        log.warn("No vision-capable model responded on gateway {}; backing off VLM for 5 minutes", endpoint);
        return null;
    }

    private JsonNode parseJsonLenient(String raw) {
        if (raw == null || raw.isBlank()) return null;
        String s = raw.trim();
        if (s.startsWith("```")) {
            int nl = s.indexOf('\n');
            if (nl > 0) s = s.substring(nl + 1);
            if (s.endsWith("```")) s = s.substring(0, s.length() - 3);
            s = s.trim();
        }
        int start = s.indexOf('{');
        int end = s.lastIndexOf('}');
        if (start >= 0 && end > start) {
            s = s.substring(start, end + 1);
        }
        try {
            return objectMapper.readTree(s);
        } catch (Exception e) {
            return null;
        }
    }

    private static String stripTrailingSlash(String s) {
        String r = nz(s);
        while (r.endsWith("/")) r = r.substring(0, r.length() - 1);
        return r;
    }

    private static String truncate(String s, int max) {
        if (s == null) return "";
        return s.length() <= max ? s : s.substring(0, max) + "...";
    }

    private static String nz(String s) {
        return s == null ? "" : s.trim();
    }
}
