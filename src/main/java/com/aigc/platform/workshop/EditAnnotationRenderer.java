package com.aigc.platform.workshop;

import lombok.extern.slf4j.Slf4j;
import ws.schild.jave.process.ffmpeg.DefaultFFMPEGLocator;

import javax.imageio.ImageIO;
import java.awt.*;
import java.awt.geom.Ellipse2D;
import java.awt.geom.Path2D;
import java.awt.geom.Rectangle2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;
import java.util.List;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Flow 画布后端几何/图像处理与 GFM 表格双向同步工具：
 * 1. 1:1 对齐前端 renderEditAnnotationsBlob 的纯 JDK BufferedImage + Graphics2D 局部标注图合成（支持反选红遮罩 DstOut 与二次贝塞尔平滑笔迹，WebP 自动通过 JAVE2 FFmpeg 转 PNG）
 * 2. 智能扩图（outpaint）外框白底画布离屏合成与方向编译
 * 3. GFM Markdown 表格 <-> FlowTableData ({ headers, rows }) 双向同步与加权列宽估算（对齐 tableDataUtils.ts）
 * 4. 基于 JAVE2 内置 FFmpeg 的媒体物理时长探针（用于 build-timeline）
 */
@Slf4j
public final class EditAnnotationRenderer {

    private static final Pattern SEP_RE = Pattern.compile("^\\s*\\|?\\s*:?-{1,}:?\\s*(?:\\|\\s*:?-{1,}:?\\s*)+\\|?\\s*$");
    private static final Pattern HEADING_RE = Pattern.compile("^#{1,4}\\s+.*");
    private static final Pattern DURATION_RE = Pattern.compile("Duration:\\s*(\\d{2}):(\\d{2}):(\\d{2}(?:\\.\\d+)?)");

    private static final Map<String, String> EDIT_COLOR_ZH = Map.of(
            "#3b82f6", "蓝色",
            "#10b981", "绿色",
            "#f97316", "橙色",
            "#8b5cf6", "紫色",
            "#ec4899", "粉色",
            "#06b6d4", "青色"
    );

    private EditAnnotationRenderer() {}

    public record Pt(double x, double y) {}

    public record EditAnnotation(
            String id,
            String kind,
            int index,
            String color,
            List<Pt> points,
            double stroke,
            Double x,
            Double y,
            Double w,
            Double h
    ) {}

    public record TableData(List<String> headers, List<List<String>> rows) {
        public Map<String, Object> toMap() {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("headers", headers);
            m.put("rows", rows);
            return m;
        }
    }

    public record OutpaintRenderResult(byte[] pngBytes, String ratioId, String dirHint) {}

    /* ==================== GFM Markdown Table 双向同步 ==================== */

    public static String escapeTableCell(String raw) {
        if (raw == null) return "";
        return raw.replace("\r\n", " ").replace('\n', ' ').replace('\r', ' ').replace("|", "\\|").trim();
    }

    public static String tableDataToMarkdown(TableData data) {
        if (data == null || data.headers() == null || data.headers().isEmpty()) {
            return "";
        }
        int colCount = Math.max(2, data.headers().size());
        List<String> headers = new ArrayList<>(colCount);
        List<String> sep = new ArrayList<>(colCount);
        for (int i = 0; i < colCount; i++) {
            String h = i < data.headers().size() ? data.headers().get(i) : "";
            String escaped = escapeTableCell(h);
            headers.add(escaped.isEmpty() ? ("列 " + (i + 1)) : escaped);
            sep.add("---");
        }
        StringBuilder sb = new StringBuilder();
        sb.append("| ").append(String.join(" | ", headers)).append(" |\n");
        sb.append("| ").append(String.join(" | ", sep)).append(" |");
        List<List<String>> rows = data.rows() != null ? data.rows() : List.of();
        for (List<String> r : rows) {
            List<String> cells = new ArrayList<>(colCount);
            for (int i = 0; i < colCount; i++) {
                String v = (r != null && i < r.size()) ? r.get(i) : "";
                cells.add(escapeTableCell(v));
            }
            sb.append("\n| ").append(String.join(" | ", cells)).append(" |");
        }
        return sb.toString();
    }

    public static TableData normalizeTableData(Object rawTableData) {
        if (!(rawTableData instanceof Map<?, ?> map)) return null;
        Object hObj = map.get("headers");
        if (!(hObj instanceof List<?> rawHeaders) || rawHeaders.isEmpty()) return null;
        List<String> headers = new ArrayList<>();
        for (int i = 0; i < rawHeaders.size(); i++) {
            String h = rawHeaders.get(i) == null ? "" : String.valueOf(rawHeaders.get(i)).trim();
            headers.add(h.isEmpty() ? ("列 " + (i + 1)) : h);
        }
        while (headers.size() < 2) {
            headers.add("列 " + (headers.size() + 1));
        }
        int colCount = headers.size();
        List<List<String>> rows = new ArrayList<>();
        Object rObj = map.get("rows");
        if (rObj instanceof List<?> rawRows) {
            for (Object rowItem : rawRows) {
                List<String> row = new ArrayList<>(colCount);
                if (rowItem instanceof List<?> cells) {
                    for (int i = 0; i < colCount; i++) {
                        String v = (i < cells.size() && cells.get(i) != null) ? String.valueOf(cells.get(i)).trim() : "";
                        row.add(v);
                    }
                } else {
                    for (int i = 0; i < colCount; i++) row.add("");
                }
                rows.add(row);
            }
        }
        return new TableData(headers, rows);
    }

    private static List<String> splitRow(String line) {
        String s = line.trim();
        if (s.startsWith("|")) s = s.substring(1);
        if (s.endsWith("|") && !s.endsWith("\\|")) s = s.substring(0, s.length() - 1);
        List<String> cells = new ArrayList<>();
        StringBuilder buf = new StringBuilder();
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c == '\\' && i + 1 < s.length() && s.charAt(i + 1) == '|') {
                buf.append('|');
                i++;
                continue;
            }
            if (c == '|') {
                cells.add(buf.toString().trim());
                buf.setLength(0);
                continue;
            }
            buf.append(c);
        }
        cells.add(buf.toString().trim());
        return cells;
    }

    public static TableData tryParseMarkdownTableData(String raw) {
        if (raw == null || raw.isBlank()) return null;
        String[] rawLines = raw.replace("\r\n", "\n").split("\n");
        List<String> lines = new ArrayList<>();
        for (String l : rawLines) {
            String t = l.trim();
            if (!t.isEmpty()) lines.add(t);
        }
        if (lines.size() < 2) return null;
        int start = 0;
        if (HEADING_RE.matcher(lines.get(0)).matches() && lines.size() >= 3) {
            start = 1;
        }
        if (!lines.get(start).contains("|") || !SEP_RE.matcher(lines.get(start + 1)).matches()) {
            return null;
        }
        List<String> headers = new ArrayList<>(splitRow(lines.get(start)));
        if (headers.size() < 2) return null;
        List<List<String>> rows = new ArrayList<>();
        for (int i = start + 2; i < lines.size(); i++) {
            if (!lines.get(i).contains("|")) return null;
            List<String> cells = new ArrayList<>(splitRow(lines.get(i)));
            while (headers.size() < cells.size()) {
                headers.add("列 " + (headers.size() + 1));
            }
            rows.add(cells);
        }
        int colCount = headers.size();
        for (int i = 0; i < colCount; i++) {
            if (headers.get(i) == null || headers.get(i).isEmpty()) {
                headers.set(i, "列 " + (i + 1));
            }
        }
        List<List<String>> paddedRows = new ArrayList<>(rows.size());
        for (List<String> r : rows) {
            List<String> p = new ArrayList<>(r);
            while (p.size() < colCount) p.add("");
            paddedRows.add(p);
        }
        return new TableData(headers, paddedRows);
    }

    public static TableData extractMarkdownTableData(String raw) {
        TableData strict = tryParseMarkdownTableData(raw);
        if (strict != null) return strict;
        if (raw == null || raw.isBlank()) return null;
        String[] lines = raw.replace("\r\n", "\n").split("\n");
        TableData best = null;
        for (int i = 0; i < lines.length - 1; i++) {
            String hLine = lines[i].trim();
            String sepLine = lines[i + 1].trim();
            if (!hLine.contains("|") || !SEP_RE.matcher(sepLine).matches()) continue;
            List<String> block = new ArrayList<>();
            block.add(hLine);
            block.add(sepLine);
            int j = i + 2;
            while (j < lines.length) {
                String cur = lines[j].trim();
                if (cur.isEmpty() || !cur.contains("|")) break;
                block.add(cur);
                j++;
            }
            if (block.size() >= 3) {
                TableData parsed = tryParseMarkdownTableData(String.join("\n", block));
                if (parsed != null && (best == null || parsed.rows().size() > best.rows().size())) {
                    best = parsed;
                }
                i = j - 1;
            }
        }
        return best;
    }

    /** 对齐前端 tableDataUtils.ts computeTableColumnMetrics，估算表格卡舒适宽度（620..1080） */
    public static int computeTableNaturalWidth(TableData data) {
        if (data == null || data.headers() == null || data.headers().isEmpty()) return 680;
        int colCount = Math.max(2, data.headers().size());
        double totalColW = 0;
        for (int ci = 0; ci < colCount; ci++) {
            String h = ci < data.headers().size() ? data.headers().get(ci) : ("列 " + (ci + 1));
            double headerPx = visualWidthPx(h);
            double maxCellPx = 0;
            for (List<String> r : data.rows()) {
                if (ci < r.size() && r.get(ci) != null) {
                    maxCellPx = Math.max(maxCellPx, visualWidthPx(r.get(ci)));
                }
            }
            double peak = Math.max(headerPx + 22, maxCellPx);
            double targetW;
            if (maxCellPx <= 66 && headerPx <= 74) {
                targetW = Math.max(76, Math.min(124, Math.round(peak + 34)));
            } else {
                targetW = Math.max(150, Math.min(420, Math.round(Math.max(headerPx + 36, maxCellPx * 0.98 + 32))));
            }
            totalColW += targetW;
        }
        return (int) Math.max(620, Math.min(1080, Math.round(totalColW + 44)));
    }

    private static double visualWidthPx(String text) {
        if (text == null) return 0;
        double w = 0;
        for (int i = 0; i < text.length(); i++) {
            w += text.charAt(i) > 255 ? 15.5 : 8.6;
        }
        return w;
    }

    /* ==================== 局部编辑标注解析与方位描述 ==================== */

    public static List<EditAnnotation> parseEditAnnotations(Object raw) {
        if (!(raw instanceof List<?> list) || list.isEmpty()) return List.of();
        List<EditAnnotation> out = new ArrayList<>();
        int fallbackIdx = 1;
        for (Object item : list) {
            if (!(item instanceof Map<?, ?> m)) continue;
            String kind = str(m.get("kind")).toLowerCase(Locale.ROOT);
            if (!"brush".equals(kind) && !"box".equals(kind) && !"point".equals(kind)) continue;
            int idx = toInt(m.get("index"), fallbackIdx);
            fallbackIdx = Math.max(fallbackIdx + 1, idx + 1);
            String id = str(m.get("id"));
            String color = str(m.get("color"));
            if (color.isEmpty()) color = "#F2B86B";
            double stroke = toDouble(m.get("stroke"), 5.5);
            List<Pt> pts = new ArrayList<>();
            if (m.get("points") instanceof List<?> rawPts) {
                for (Object ptObj : rawPts) {
                    if (ptObj instanceof Map<?, ?> pm) {
                        Double px = toNullableDouble(pm.get("x"));
                        Double py = toNullableDouble(pm.get("y"));
                        if (px != null && py != null) {
                            pts.add(new Pt(px, py));
                        }
                    }
                }
            }
            out.add(new EditAnnotation(
                    id, kind, idx, color, pts, stroke,
                    toNullableDouble(m.get("x")),
                    toNullableDouble(m.get("y")),
                    toNullableDouble(m.get("w")),
                    toNullableDouble(m.get("h"))
            ));
        }
        return out;
    }

    public static String annotationTokenOf(EditAnnotation a) {
        if (a == null) return "";
        return switch (a.kind()) {
            case "box" -> "[框" + a.index() + "]";
            case "point" -> "[点" + a.index() + "]";
            default -> "[区域" + a.index() + "]";
        };
    }

    public static String summarizeAnnotations(List<EditAnnotation> annotations, boolean invertMask) {
        if (annotations == null || annotations.isEmpty()) return "";
        List<String> tokens = new ArrayList<>();
        for (EditAnnotation a : annotations) {
            String t = switch (a.kind()) {
                case "box" -> "框" + a.index();
                case "point" -> "点" + a.index();
                default -> "区域" + a.index();
            };
            tokens.add(t);
        }
        String base = "标[" + String.join(",", tokens) + "]";
        return invertMask ? (base + " 反选") : base;
    }

    public static String compileEditAnnotationsSpatialHint(List<EditAnnotation> annotations) {
        if (annotations == null || annotations.isEmpty()) return "";
        List<String> parts = new ArrayList<>();
        for (EditAnnotation a : annotations) {
            String tag = annotationTokenOf(a);
            String colorZh = EDIT_COLOR_ZH.getOrDefault(a.color().toLowerCase(Locale.ROOT), "高亮");
            if ("brush".equals(a.kind()) && a.points() != null && !a.points().isEmpty()) {
                double minX = 100, maxX = 0, minY = 100, maxY = 0;
                for (Pt pt : a.points()) {
                    if (pt.x() < minX) minX = pt.x();
                    if (pt.x() > maxX) maxX = pt.x();
                    if (pt.y() < minY) minY = pt.y();
                    if (pt.y() > maxY) maxY = pt.y();
                }
                double strokePad = (a.stroke() > 0 ? a.stroke() : 5.5) * 0.5;
                double x1 = Math.max(0, minX - strokePad);
                double x2 = Math.min(100, maxX + strokePad);
                double y1 = Math.max(0, minY - strokePad);
                double y2 = Math.min(100, maxY + strokePad);
                double cx = (x1 + x2) / 2.0;
                double cy = (y1 + y2) / 2.0;
                long wPct = Math.max(3, Math.round(x2 - x1));
                long hPct = Math.max(3, Math.round(y2 - y1));
                parts.add(tag + "（" + colorZh + "涂抹，位于" + describeNormalizedPosition(cx, cy) + "，约占画幅 " + wPct + "%×" + hPct + "%）");
            } else if ("box".equals(a.kind()) && a.x() != null && a.y() != null && a.w() != null && a.h() != null) {
                double cx = a.x() + a.w() / 2.0;
                double cy = a.y() + a.h() / 2.0;
                long wPct = Math.max(2, Math.round(a.w()));
                long hPct = Math.max(2, Math.round(a.h()));
                parts.add(tag + "（" + colorZh + "方框，位于" + describeNormalizedPosition(cx, cy) + "，约占画幅 " + wPct + "%×" + hPct + "%）");
            } else if ("point".equals(a.kind()) && a.x() != null && a.y() != null) {
                parts.add(tag + "（" + colorZh + "圆点，位于" + describeNormalizedPosition(a.x(), a.y()) + "）");
            } else {
                parts.add(tag);
            }
        }
        return String.join("；", parts);
    }

    private static String describeNormalizedPosition(double cx, double cy) {
        String horiz = cx < 33 ? "左侧" : cx > 67 ? "右侧" : "水平居中";
        String vert = cy < 33 ? "上方" : cy > 67 ? "下方" : "垂直居中";
        if ("水平居中".equals(horiz) && "垂直居中".equals(vert)) return "画面正中央";
        if ("水平居中".equals(horiz)) return "画面中" + vert;
        if ("垂直居中".equals(vert)) return "画面" + horiz + "中部";
        return "画面" + horiz + vert;
    }

    /* ==================== 1:1 Graphics2D 局部标注图合成 ==================== */

    /**
     * 离屏合成局部涂抹/框选/打点标定参考图（PNG 字节数组），严格 1:1 对齐前端 renderEditAnnotationsBlob。
     * 若底图为 WebP 等 JDK ImageIO 原生不支持格式，自动经由 JAVE2 FFmpeg 转 PNG 后解码。
     */
    public static byte[] renderEditAnnotationsPng(
            byte[] srcImageBytes,
            String fileRefHint,
            List<EditAnnotation> annotations,
            boolean invertMask
    ) throws IOException {
        if (srcImageBytes == null || srcImageBytes.length == 0 || annotations == null || annotations.isEmpty()) {
            return null;
        }
        BufferedImage src = decodeImageWithFfmpegFallback(srcImageBytes, fileRefHint);
        if (src == null) {
            return null;
        }
        int nw = src.getWidth() > 0 ? src.getWidth() : 1024;
        int nh = src.getHeight() > 0 ? src.getHeight() : 576;
        double scale = Math.min(1.0, 1600.0 / Math.max(nw, nh));
        int w = Math.max(1, (int) Math.round(nw * scale));
        int h = Math.max(1, (int) Math.round(nh * scale));

        BufferedImage canvas = new BufferedImage(w, h, BufferedImage.TYPE_INT_ARGB);
        Graphics2D g = canvas.createGraphics();
        try {
            enableQualityHints(g);
            g.drawImage(src, 0, 0, w, h, null);

            List<EditAnnotation> areaAnnots = annotations.stream()
                    .filter(a -> "brush".equals(a.kind()) || "box".equals(a.kind()))
                    .toList();
            boolean effectiveInvert = invertMask && !areaAnnots.isEmpty();

            if (effectiveInvert) {
                BufferedImage mask = new BufferedImage(w, h, BufferedImage.TYPE_INT_ARGB);
                Graphics2D mg = mask.createGraphics();
                try {
                    enableQualityHints(mg);
                    mg.setColor(new Color(239, 68, 68, (int) Math.round(255 * 0.42)));
                    mg.fillRect(0, 0, w, h);
                    mg.setComposite(AlphaComposite.DstOut);
                    mg.setColor(Color.BLACK);
                    for (EditAnnotation a : areaAnnots) {
                        if ("brush".equals(a.kind()) && a.points() != null && !a.points().isEmpty()) {
                            float lw = (float) Math.max(4.0, ((a.stroke() > 0 ? a.stroke() : 5.5) / 100.0) * Math.min(w, h) * 1.15);
                            mg.setStroke(new BasicStroke(lw, BasicStroke.CAP_ROUND, BasicStroke.JOIN_ROUND));
                            mg.draw(buildSmoothBrushPath(a.points(), w, h));
                        } else if ("box".equals(a.kind()) && a.x() != null && a.y() != null && a.w() != null && a.h() != null) {
                            mg.fill(new Rectangle2D.Double(
                                    (a.x() / 100.0) * w, (a.y() / 100.0) * h,
                                    (a.w() / 100.0) * w, (a.h() / 100.0) * h
                            ));
                        }
                    }
                } finally {
                    mg.dispose();
                }
                g.drawImage(mask, 0, 0, null);
            }

            int badgeFontSize = Math.max(13, (int) Math.round(Math.min(w, h) * 0.026));
            Font badgeFont = new Font(Font.SANS_SERIF, Font.BOLD, badgeFontSize);

            for (EditAnnotation a : annotations) {
                Color color = parseHexColor(a.color(), new Color(0xF2, 0xB8, 0x6B));
                String tag = annotationTokenOf(a);
                double labelX = w * 0.5;
                double labelY = h * 0.5;

                if ("brush".equals(a.kind()) && a.points() != null && !a.points().isEmpty()) {
                    Path2D path = buildSmoothBrushPath(a.points(), w, h);
                    g.setColor(color);
                    if (effectiveInvert) {
                        g.setComposite(AlphaComposite.getInstance(AlphaComposite.SRC_OVER, 0.92f));
                        float lw = (float) Math.max(2.0, Math.round(Math.min(w, h) * 0.004));
                        g.setStroke(new BasicStroke(lw, BasicStroke.CAP_ROUND, BasicStroke.JOIN_ROUND, 10f, new float[]{8f, 5f}, 0f));
                    } else {
                        g.setComposite(AlphaComposite.getInstance(AlphaComposite.SRC_OVER, 0.52f));
                        float lw = (float) Math.max(4.0, ((a.stroke() > 0 ? a.stroke() : 5.5) / 100.0) * Math.min(w, h) * 1.15);
                        g.setStroke(new BasicStroke(lw, BasicStroke.CAP_ROUND, BasicStroke.JOIN_ROUND));
                    }
                    g.draw(path);
                    labelX = (a.points().get(0).x() / 100.0) * w;
                    labelY = (a.points().get(0).y() / 100.0) * h;
                } else if ("box".equals(a.kind()) && a.x() != null && a.y() != null && a.w() != null && a.h() != null) {
                    double bx = (a.x() / 100.0) * w;
                    double by = (a.y() / 100.0) * h;
                    double bw = (a.w() / 100.0) * w;
                    double bh = (a.h() / 100.0) * h;
                    Rectangle2D.Double rect = new Rectangle2D.Double(bx, by, bw, bh);
                    if (!effectiveInvert) {
                        g.setColor(color);
                        g.setComposite(AlphaComposite.getInstance(AlphaComposite.SRC_OVER, 0.16f));
                        g.fill(rect);
                    }
                    g.setColor(color);
                    g.setComposite(AlphaComposite.getInstance(AlphaComposite.SRC_OVER, 0.95f));
                    float lw = (float) Math.max(3.0, Math.round(Math.min(w, h) * 0.0045));
                    g.setStroke(new BasicStroke(lw));
                    g.draw(rect);
                    labelX = bx + 6;
                    labelY = Math.max(badgeFontSize + 6, by + badgeFontSize + 2);
                } else if ("point".equals(a.kind()) && a.x() != null && a.y() != null) {
                    double px = (a.x() / 100.0) * w;
                    double py = (a.y() / 100.0) * h;
                    double r = Math.max(8.0, Math.round(Math.min(w, h) * 0.015));
                    Ellipse2D.Double circle = new Ellipse2D.Double(px - r, py - r, r * 2, r * 2);
                    g.setComposite(AlphaComposite.getInstance(AlphaComposite.SRC_OVER, 0.95f));
                    g.setColor(color);
                    g.fill(circle);
                    g.setColor(Color.WHITE);
                    g.setStroke(new BasicStroke(2.5f));
                    g.draw(circle);
                    labelX = px + r + 4;
                    labelY = py + 4;
                }

                // 编号角标标签
                g.setComposite(AlphaComposite.getInstance(AlphaComposite.SRC_OVER, 0.96f));
                g.setFont(badgeFont);
                FontMetrics fm = g.getFontMetrics();
                int tw = fm.stringWidth(tag);
                int padX = 6;
                double bx = Math.max(4, Math.min(w - tw - padX * 2 - 4, labelX));
                double by = Math.max(badgeFontSize + 6, Math.min(h - 6, labelY));
                g.setColor(color);
                g.fill(new Rectangle2D.Double(bx, by - badgeFontSize - 2, tw + padX * 2, badgeFontSize + 8));
                g.setColor(Color.WHITE);
                g.drawString(tag, (float) (bx + padX), (float) by);
            }
        } finally {
            g.dispose();
        }

        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        ImageIO.write(canvas, "png", baos);
        return baos.toByteArray();
    }

    /** 智能扩图白底构图参考图离屏合成（支持 outpaintFrame {x, y, w, h} 与 outpaintRatio） */
    public static OutpaintRenderResult renderOutpaintCanvasPng(
            byte[] srcImageBytes,
            String fileRefHint,
            Map<String, Object> extraObj
    ) throws IOException {
        if (srcImageBytes == null || srcImageBytes.length == 0 || extraObj == null) return null;
        BufferedImage src = decodeImageWithFfmpegFallback(srcImageBytes, fileRefHint);
        if (src == null) return null;
        int nw = src.getWidth() > 0 ? src.getWidth() : 1024;
        int nh = src.getHeight() > 0 ? src.getHeight() : 576;

        double fx = 0, fy = 0, fw = 1, fh = 1;
        if (extraObj.get("outpaintFrame") instanceof Map<?, ?> fm) {
            fx = toDouble(fm.get("x"), 0);
            fy = toDouble(fm.get("y"), 0);
            fw = Math.max(0.1, toDouble(fm.get("w"), 1));
            fh = Math.max(0.1, toDouble(fm.get("h"), 1));
        } else {
            double zoom = Math.max(1.0, Math.min(3.0, toDouble(extraObj.get("outpaintZoom"), 1.0)));
            if (zoom > 1.01) {
                fw = zoom;
                fh = zoom;
                fx = -(zoom - 1.0) / 2.0;
                fy = -(zoom - 1.0) / 2.0;
            }
        }

        boolean expandLeft = fx < -0.02;
        boolean expandRight = (fx + fw) > 1.02;
        boolean expandTop = fy < -0.02;
        boolean expandBottom = (fy + fh) > 1.02;
        boolean hasCrop = fx > 0.02 || fy > 0.02 || (fx + fw) < 0.98 || (fy + fh) < 0.98;
        if (!expandLeft && !expandRight && !expandTop && !expandBottom && !hasCrop) {
            return null;
        }

        double targetW = nw * fw;
        double targetH = nh * fh;
        double outScale = Math.min(1.0, 1600.0 / Math.max(targetW, targetH));
        int outW = Math.max(64, (int) Math.round(targetW * outScale));
        int outH = Math.max(64, (int) Math.round(targetH * outScale));

        BufferedImage canvas = new BufferedImage(outW, outH, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = canvas.createGraphics();
        try {
            enableQualityHints(g);
            g.setColor(Color.WHITE);
            g.fillRect(0, 0, outW, outH);
            int drawX = (int) Math.round((-fx / fw) * outW);
            int drawY = (int) Math.round((-fy / fh) * outH);
            int drawW = (int) Math.round((1.0 / fw) * outW);
            int drawH = (int) Math.round((1.0 / fh) * outH);
            g.drawImage(src, drawX, drawY, drawW, drawH, null);
        } finally {
            g.dispose();
        }

        List<String> dirs = new ArrayList<>();
        if (expandLeft) dirs.add("向左");
        if (expandRight) dirs.add("向右");
        if (expandTop) dirs.add("向上");
        if (expandBottom) dirs.add("向下");
        String dirHint = dirs.isEmpty()
                ? "请按参考构图自然重绘裁剪画面并保持主体一致"
                : "图1为外扩构图参考（白色区域为待延展边界），请严格保持原图中心画面与主体不变，" + String.join("、", dirs) + "自然无缝延展背景与光影并彻底消除白边";

        String ratioId = str(extraObj.get("outpaintRatio"));
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        ImageIO.write(canvas, "png", baos);
        return new OutpaintRenderResult(baos.toByteArray(), ratioId, dirHint);
    }

    private static Path2D buildSmoothBrushPath(List<Pt> points, int w, int h) {
        Path2D.Double path = new Path2D.Double();
        double x0 = (points.get(0).x() / 100.0) * w;
        double y0 = (points.get(0).y() / 100.0) * h;
        path.moveTo(x0, y0);
        if (points.size() == 1) {
            path.lineTo(x0 + 0.5, y0 + 0.5);
        } else if (points.size() == 2) {
            path.lineTo((points.get(1).x() / 100.0) * w, (points.get(1).y() / 100.0) * h);
        } else {
            for (int i = 1; i < points.size() - 1; i++) {
                double cx = (points.get(i).x() / 100.0) * w;
                double cy = (points.get(i).y() / 100.0) * h;
                double nx = (points.get(i + 1).x() / 100.0) * w;
                double ny = (points.get(i + 1).y() / 100.0) * h;
                path.quadTo(cx, cy, (cx + nx) / 2.0, (cy + ny) / 2.0);
            }
            Pt last = points.get(points.size() - 1);
            path.lineTo((last.x() / 100.0) * w, (last.y() / 100.0) * h);
        }
        return path;
    }

    private static void enableQualityHints(Graphics2D g) {
        g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
        g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
        g.setRenderingHint(RenderingHints.KEY_TEXT_ANTIALIASING, RenderingHints.VALUE_TEXT_ANTIALIAS_ON);
    }

    private static BufferedImage decodeImageWithFfmpegFallback(byte[] bytes, String fileRefHint) throws IOException {
        try {
            BufferedImage img = ImageIO.read(new ByteArrayInputStream(bytes));
            if (img != null) return img;
        } catch (Exception e) {
            log.debug("ImageIO.read failed for {}, trying JAVE2 FFmpeg fallback: {}", fileRefHint, e.getMessage());
        }
        Path tmpDir = null;
        try {
            tmpDir = Files.createTempDirectory("aigc-img-dec-");
            String ext = guessExt(fileRefHint, ".img");
            Path inFile = tmpDir.resolve("in" + ext);
            Path outPng = tmpDir.resolve("out.png");
            Files.write(inFile, bytes);
            String ffmpeg = new DefaultFFMPEGLocator().getExecutablePath();
            ProcessBuilder pb = new ProcessBuilder(ffmpeg, "-nostdin", "-y", "-i", inFile.toString(), "-frames:v", "1", outPng.toString());
            pb.redirectErrorStream(true);
            Process p = pb.start();
            try (InputStream is = p.getInputStream()) {
                is.readAllBytes();
            }
            boolean finished = p.waitFor(15, TimeUnit.SECONDS);
            if (!finished) {
                p.destroyForcibly();
                return null;
            }
            if (Files.exists(outPng)) {
                return ImageIO.read(outPng.toFile());
            }
        } catch (Exception e) {
            log.warn("FFmpeg image decode fallback failed for {}: {}", fileRefHint, e.getMessage());
        } finally {
            deleteQuietly(tmpDir);
        }
        return null;
    }

    /* ==================== JAVE2 FFmpeg 物理时长探针 ==================== */

    /**
     * 使用 JAVE2 内置 FFmpeg 探针读取音/视频文件真实物理时长（秒），失败返回 null。
     */
    public static Double probeMediaDurationSec(byte[] mediaBytes, String fileRefHint) {
        if (mediaBytes == null || mediaBytes.length == 0) return null;
        Path tmpDir = null;
        try {
            tmpDir = Files.createTempDirectory("aigc-probe-");
            Path mediaFile = tmpDir.resolve("media" + guessExt(fileRefHint, ".mp4"));
            Files.write(mediaFile, mediaBytes);
            return probeMediaDurationSec(mediaFile);
        } catch (Exception e) {
            log.debug("probeMediaDurationSec(bytes) failed for {}: {}", fileRefHint, e.getMessage());
            return null;
        } finally {
            deleteQuietly(tmpDir);
        }
    }

    public static Double probeMediaDurationSec(Path mediaFile) {
        if (mediaFile == null || !Files.exists(mediaFile)) return null;
        Process p = null;
        try {
            String ffmpeg = new DefaultFFMPEGLocator().getExecutablePath();
            ProcessBuilder pb = new ProcessBuilder(ffmpeg, "-nostdin", "-hide_banner", "-i", mediaFile.toString());
            pb.redirectErrorStream(true);
            p = pb.start();
            byte[] outBytes;
            try (InputStream is = p.getInputStream()) {
                outBytes = is.readNBytes(32 * 1024);
            }
            p.waitFor(10, TimeUnit.SECONDS);
            String text = new String(outBytes, StandardCharsets.UTF_8);
            Matcher m = DURATION_RE.matcher(text);
            if (m.find()) {
                int hh = Integer.parseInt(m.group(1));
                int mm = Integer.parseInt(m.group(2));
                double ss = Double.parseDouble(m.group(3));
                double total = hh * 3600.0 + mm * 60.0 + ss;
                if (total > 0.05) {
                    return Math.round(total * 100.0) / 100.0;
                }
            }
        } catch (Exception e) {
            log.debug("probeMediaDurationSec failed for {}: {}", mediaFile, e.getMessage());
        } finally {
            if (p != null && p.isAlive()) {
                p.destroyForcibly();
            }
        }
        return null;
    }

    private static String guessExt(String hint, String fallback) {
        if (hint != null) {
            int dot = hint.lastIndexOf('.');
            if (dot >= 0 && dot < hint.length() - 1) {
                String ext = hint.substring(dot).toLowerCase(Locale.ROOT);
                if (ext.length() <= 6 && ext.matches("\\.[a-z0-9]+")) {
                    return ext;
                }
            }
        }
        return fallback;
    }

    private static void deleteQuietly(Path dir) {
        if (dir == null) return;
        try (var stream = Files.walk(dir)) {
            stream.sorted(Comparator.reverseOrder()).forEach(p -> {
                try {
                    Files.deleteIfExists(p);
                } catch (IOException ignored) {}
            });
        } catch (IOException ignored) {}
    }

    private static Color parseHexColor(String hex, Color fallback) {
        if (hex == null || hex.isBlank()) return fallback;
        String clean = hex.trim();
        if (clean.startsWith("#")) clean = clean.substring(1);
        try {
            if (clean.length() == 6) {
                return new Color(Integer.parseInt(clean, 16));
            }
            if (clean.length() == 3) {
                int r = Integer.parseInt("" + clean.charAt(0) + clean.charAt(0), 16);
                int g = Integer.parseInt("" + clean.charAt(1) + clean.charAt(1), 16);
                int b = Integer.parseInt("" + clean.charAt(2) + clean.charAt(2), 16);
                return new Color(r, g, b);
            }
        } catch (NumberFormatException ignored) {}
        return fallback;
    }

    private static String str(Object o) {
        return o == null ? "" : String.valueOf(o).trim();
    }

    private static int toInt(Object o, int fallback) {
        if (o instanceof Number n) return n.intValue();
        if (o == null) return fallback;
        try {
            return Integer.parseInt(String.valueOf(o).trim());
        } catch (NumberFormatException e) {
            return fallback;
        }
    }

    private static double toDouble(Object o, double fallback) {
        Double d = toNullableDouble(o);
        return d != null ? d : fallback;
    }

    private static Double toNullableDouble(Object o) {
        if (o instanceof Number n) {
            double v = n.doubleValue();
            return Double.isFinite(v) ? v : null;
        }
        if (o == null) return null;
        try {
            double v = Double.parseDouble(String.valueOf(o).trim());
            return Double.isFinite(v) ? v : null;
        } catch (NumberFormatException e) {
            return null;
        }
    }
}
