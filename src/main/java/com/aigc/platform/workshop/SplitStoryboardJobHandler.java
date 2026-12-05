package com.aigc.platform.workshop;

import com.aigc.platform.shared.model.AdapterRegistry;
import com.aigc.platform.shared.model.ModelAdapter;
import com.aigc.platform.shared.model.ModelRequest;
import com.aigc.platform.shared.model.ModelResponse;
import com.aigc.platform.shared.model.Modality;
import com.aigc.platform.shared.task.GenerationJob;
import com.aigc.platform.shared.task.JobHandler;
import com.aigc.platform.shared.task.JobType;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.List;

/**
 * AI 拆分分镜任务执行器
 * Phase 4（PB1/PB2）：拆分源 = job.input 中的 sourceText（前端直传的文本节点正文），
 * 不再读分集绑定剧本、不再拼项目设定/素材标签；matchedTags 自动参考绑定停止接线
 * （快照表与列保留，不再写入）。拆分结果继续由后端建 Shot 行（= 自动登记），
 * description 语义降级为"仅供前端一次性拷进组内文本节点的初始内容"。
 *
 * 注意：execute() 不加 @Transactional，避免 LLM 调用期间持有 SQLite 写锁
 * DB 操作封装在 saveShots() 的小事务中
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class SplitStoryboardJobHandler implements JobHandler {

    private final EpisodeRepository episodeRepository;
    private final ShotRepository shotRepository;
    private final AdapterRegistry adapterRegistry;
    private final ObjectMapper objectMapper;
    private final TransactionTemplate transactionTemplate;

    @Override
    public JobType getJobType() {
        return JobType.SPLIT_STORYBOARD;
    }

    @Override
    public String execute(GenerationJob job) {
        try {
            // 从 job.input 解析 episodeId、sourceText 和 plan
            JsonNode input = objectMapper.readTree(job.getInput());
            Long episodeId = input.get("episodeId").asLong();
            JsonNode planNode = input.get("plan"); // 用户确认的分镜计划（可选）
            String sourceText = input.hasNonNull("sourceText") ? input.get("sourceText").asText() : null;

            episodeRepository.findById(episodeId)
                    .orElseThrow(() -> new IllegalStateException("Episode not found: " + episodeId));

            // Phase 4：拆分源必须由前端直传
            if (sourceText == null || sourceText.isBlank()) {
                throw new IllegalStateException("Missing sourceText in job input (episode " + episodeId + ")");
            }

            // 拼接提示词：拆分源正文（不再拼剧本实体 / 设定 / 素材标签）
            StringBuilder promptBuilder = new StringBuilder();
            promptBuilder.append("剧本内容：\n").append(sourceText).append("\n\n");

            // 如果用户确认了 plan，加入提示词作为约束
            if (planNode != null && planNode.isArray() && planNode.size() > 0) {
                promptBuilder.append("\n用户确认的分镜计划（请严格按照此计划生成，不要增减分镜）：\n");
                int idx = 1;
                for (JsonNode p : planNode) {
                    String title = p.has("title") ? p.get("title").asText() : "";
                    String summary = p.has("summary") ? p.get("summary").asText() : "";
                    promptBuilder.append("  ").append(idx).append(". ").append(title);
                    if (!summary.isBlank()) promptBuilder.append("（").append(summary).append("）");
                    promptBuilder.append("\n");
                    idx++;
                }
                promptBuilder.append("\n");
            }

            // 专业分镜稿格式指令
            promptBuilder.append("\n请将剧本拆分为分镜，每个分镜的 description 字段采用以下中文结构化格式：\n")
                    .append("【标签描述】\n")
                    .append("站位：人物站位\n")
                    .append("机位：镜头机位（如远景/中景/近景/特写/俯拍/仰拍）\n")
                    .append("轴线：画面轴线关系\n")
                    .append("动作末状态：该镜结束时的画面定格状态\n")
                    .append("光效继承：继承前一镜的光效\n")
                    .append("连续性确认：与前后镜的连续性要点\n")
                    .append("禁止：本镜禁止出现的元素或动作\n")
                    .append("【时间轴】时长：N秒\n")
                    .append("0-5秒：该区间画面内容\n")
                    .append("5-10秒：该区间画面内容（按时长划分区间，每5秒一段）\n\n")
                    .append("prompt 字段为中文生成提示词，与 description 内容一致。\n")
                    .append("framePrompt 字段为该分镜首帧的图片生成提示词，描述画面的静态视觉内容（构图、人物、场景、光影、关键道具），不包含时间轴和动态描述，50-150字中文。\n")
                    .append("title 字段为该分镜的简短标题（4-12字，如「城门告示柱特写」「宁姆格福苏醒」），用于列表展示。\n")
                    .append("返回 JSON 格式：{\"shots\":[{\"title\":\"...\",\"description\":\"...\",\"prompt\":\"...\",\"framePrompt\":\"...\"}]},")
                    .append("description 中保留换行符。");

            // 调用文本模型拆分分镜（无事务，避免长时间持有 SQLite 写锁）
            ModelAdapter adapter = adapterRegistry.getAdapter(Modality.TEXT);
            ModelRequest request = ModelRequest.builder()
                    .modality(Modality.TEXT)
                    .prompt(promptBuilder.toString())
                    .scene("SPLIT_STORYBOARD")
                    .jobId(job.getId())
                    .build();

            ModelResponse response = adapter.invoke(request);
            String content = response.getContent();

            // 稳健解析：兼容截断、全角冒号分隔符、外层包裹文本等畸形输出
            JsonNode root = parseStoryboardJson(content, response.isTruncated(), episodeId);

            JsonNode shotsNode = root.get("shots");
            if (shotsNode == null || !shotsNode.isArray() || shotsNode.size() == 0) {
                throw new RuntimeException("Invalid AI response: missing or empty shots array");
            }

            if (response.isTruncated()) {
                log.warn("Storyboard split for episode {} was TRUNCATED, saved {} shots (partial result)",
                        episodeId, shotsNode.size());
            }

            // DB 操作封装在小事务中（编程式事务，避免同类内部调用 @Transactional 不生效）
            transactionTemplate.executeWithoutResult(status -> {
                saveShotsInTransaction(episodeId, shotsNode);
            });

            log.info("Storyboard split for episode {}, {} shots generated (truncated={})",
                    episodeId, shotsNode.size(), response.isTruncated());
            return content;

        } catch (Exception e) {
            throw new RuntimeException("Failed to split storyboard: " + e.getMessage(), e);
        }
    }

    /**
     * 保存分镜到数据库（在 TransactionTemplate 事务中调用）
     * Phase 4（PB2）：matchedTags 自动参考绑定停止接线 —— 不再匹配项目 Asset、
     * 不再写 ShotAssetSnapshot（快照表与 matchedTags 列保留不读）。
     */
    private void saveShotsInTransaction(Long episodeId, JsonNode shotsNode) {
        // 获取当前最大 sortOrder，新分镜追加在后面
        List<Shot> existingShots = shotRepository.findByEpisodeIdOrderBySortOrderAsc(episodeId);
        int order = existingShots.stream().mapToInt(Shot::getSortOrder).max().orElse(0);

        for (JsonNode shotNode : shotsNode) {
            order++;
            String title = shotNode.has("title") ? shotNode.get("title").asText() : "";
            String description = shotNode.has("description") ? shotNode.get("description").asText() : "";
            String shotPrompt = shotNode.has("prompt") ? shotNode.get("prompt").asText() : "";
            String framePrompt = shotNode.has("framePrompt") ? shotNode.get("framePrompt").asText() : "";

            // 创建分镜（= 自动登记；description 仅供前端拷进组内文本节点）
            Shot shot = Shot.builder()
                    .episodeId(episodeId)
                    .sortOrder(order)
                    .title(title)
                    .description(description)
                    .prompt(shotPrompt)
                    .framePrompt(framePrompt)
                    .status(Shot.Status.DRAFT)
                    .build();
            shotRepository.save(shot);
        }
    }

    /**
     * 修复截断的 JSON：通过跟踪大括号深度，找到最后一个完整的 shot 对象边界，
     * 然后关闭 shots 数组和根对象。
     *
     * 示例截断 JSON: {"shots":[{"order":1,...},{"order":2,...
     * 修复后:        {"shots":[{"order":1,...}]}
     */
    private String repairTruncatedJson(String content) {
        if (content == null || content.isBlank()) return content;
        String trimmed = content.trim();

        // 先尝试简单的补全闭合括号
        for (String suffix : List.of("]}", "}")) {
            try {
                String candidate = trimmed + suffix;
                objectMapper.readTree(candidate);
                return candidate;
            } catch (Exception ignored) {}
        }

        // 更精细的修复：通过大括号深度找到最后一个完整的 shot 对象
        int depth = 0;
        int lastShotEnd = -1;
        boolean inString = false;
        char stringChar = 0;

        for (int i = 0; i < trimmed.length(); i++) {
            char c = trimmed.charAt(i);

            if (inString) {
                if (c == '\\' && i + 1 < trimmed.length()) {
                    i++; // 跳过转义字符
                    continue;
                }
                if (c == stringChar) {
                    inString = false;
                }
                continue;
            }

            if (c == '"' || c == '\'') {
                inString = true;
                stringChar = c;
            } else if (c == '{') {
                depth++;
            } else if (c == '}') {
                depth--;
                // depth==1 表示回到 shots 数组层级，即刚关闭了一个 shot 对象
                if (depth == 1) {
                    lastShotEnd = i;
                }
            }
        }

        if (lastShotEnd > 0) {
            String repaired = trimmed.substring(0, lastShotEnd + 1) + "]}";
            try {
                objectMapper.readTree(repaired);
                return repaired;
            } catch (Exception ignored) {}
        }

        // 无法修复，返回原始内容
        log.error("Failed to repair truncated JSON, returning original content");
        return content;
    }

    /**
     * 稳健解析分镜 JSON：按候选顺序依次尝试严格解析，全部失败才抛异常。
     * 候选顺序（越靠前越保真，仅在前一个失败时才降级）：
     *   1. 原始内容
     *   2. 截取最外层 {..}（去掉模型可能包裹的解释性文本/markdown）
     *   3. 全角冒号分隔符修复（模型偶发把 "key":" 写成 "key："）
     *   4/5. 截断修复（仅在 response.isTruncated() 时）
     */
    private JsonNode parseStoryboardJson(String content, boolean truncated, Long episodeId) throws Exception {
        List<String> candidates = new ArrayList<>();
        candidates.add(content);
        String obj = extractJsonObject(content);
        if (!obj.equals(content)) candidates.add(obj);
        String regexFixed = repairFullWidthColonSeparators(obj);
        candidates.add(regexFixed);
        String colonFixed = repairColonDelimiters(regexFixed);
        candidates.add(colonFixed);
        candidates.add(repairColonDelimiters(obj));
        if (truncated) {
            String trunc = repairTruncatedJson(obj);
            candidates.add(trunc);
            String truncRegex = repairFullWidthColonSeparators(trunc);
            candidates.add(truncRegex);
            candidates.add(repairColonDelimiters(truncRegex));
            candidates.add(repairColonDelimiters(trunc));
        }

        Exception last = null;
        for (int i = 0; i < candidates.size(); i++) {
            try {
                JsonNode r = objectMapper.readTree(candidates.get(i));
                if (r != null && r.get("shots") != null && r.get("shots").isArray() && r.get("shots").size() > 0) {
                    if (i > 0) {
                        log.info("Storyboard JSON for episode {} parsed via repair candidate #{} (truncated={})",
                                episodeId, i, truncated);
                    }
                    return r;
                }
            } catch (Exception e) {
                last = e;
            }
        }

        log.warn("All storyboard JSON parse candidates failed for episode {}", episodeId);
        if (last != null) throw last;
        throw new RuntimeException("Invalid AI response: missing shots array");
    }

    /**
     * 截取最外层 {..}，去掉模型可能包裹在 JSON 前后的解释性文本或 markdown 代码块围栏。
     */
    private String extractJsonObject(String content) {
        if (content == null) return "";
        int start = content.indexOf('{');
        int end = content.lastIndexOf('}');
        if (start >= 0 && end > start) return content.substring(start, end + 1);
        return content;
    }

    /**
     * 修复全角冒号键值分隔符：模型偶发把 "key":"value" 写成 "key："value"（引号错位 + 全角冒号）。
     * 保守匹配：仅替换紧跟在合法 JSON 键名之后、且以引号收尾的全角冒号，
     * 不误伤正文中的中文冒号（如 "站位：xxx"、"禁止：xxx"）。
     */
    private String repairFullWidthColonSeparators(String content) {
        if (content == null || content.isEmpty()) return content;
        return content.replaceAll("\"([A-Za-z_][A-Za-z0-9_]*)：\"", "\"$1\":\"");
    }

    /**
     * 结构化冒号修复（状态机）：仅改写「对象键之后必须出现冒号」的结构位置。
     * 覆盖两类畸形：冒号被写成逗号（"key","val"，job 112 实证）、冒号缺失（"key""val"）。
     * 数组内与字符串内部的逗号/冒号一律原样保留（正文中文冒号不受影响）；
     * 无法处理的位置保持原样，交由后续候选或原样失败。仅作为严格解析失败后的兜底候选。
     */
    private String repairColonDelimiters(String content) {
        if (content == null || content.isEmpty()) return content;
        StringBuilder out = new StringBuilder(content.length() + 16);
        Deque<Boolean> objStack = new ArrayDeque<>(); // true=对象，false=数组
        boolean inString = false;
        boolean escaped = false;
        boolean strIsKey = false;   // 当前字符串是否占据对象键位
        boolean expectColon = false; // 刚结束一个键，此处结构上必须出现冒号
        boolean keyPos = false;      // 当前位于对象的键位（{ 或 , 之后）
        for (int i = 0; i < content.length(); i++) {
            char c = content.charAt(i);
            if (inString) {
                out.append(c);
                if (escaped) {
                    escaped = false;
                } else if (c == '\\') {
                    escaped = true;
                } else if (c == '"') {
                    inString = false;
                    if (strIsKey) {
                        strIsKey = false;
                        expectColon = true;
                    }
                }
                continue;
            }
            boolean inObject = Boolean.TRUE.equals(objStack.peek());
            if (c == '"') {
                if (expectColon) {
                    out.append(':'); // 键后直接跟值字符串 → 补 ":"
                    expectColon = false;
                    keyPos = false;
                    strIsKey = false;
                } else {
                    strIsKey = inObject && keyPos;
                }
                inString = true;
                out.append(c);
                continue;
            }
            if (c == '{') {
                if (expectColon) { out.append(':'); expectColon = false; }
                objStack.push(Boolean.TRUE);
                keyPos = true;
                out.append(c);
                continue;
            }
            if (c == '[') {
                if (expectColon) { out.append(':'); expectColon = false; }
                objStack.push(Boolean.FALSE);
                keyPos = false;
                out.append(c);
                continue;
            }
            if (c == '}' || c == ']') {
                if (!objStack.isEmpty()) objStack.pop();
                keyPos = false;
                expectColon = false;
                out.append(c);
                continue;
            }
            if (c == ':') {
                expectColon = false;
                keyPos = false;
                out.append(c);
                continue;
            }
            if (c == ',') {
                if (expectColon) {
                    out.append(':'); // 冒号被写成逗号 → 改写为 ":"
                    expectColon = false;
                    keyPos = false;
                } else {
                    out.append(c);
                    keyPos = inObject;
                }
                continue;
            }
            if (!Character.isWhitespace(c)) {
                if (expectColon) {
                    out.append(':'); // 键后跟数字/字面量 → 补 ":"
                    expectColon = false;
                    keyPos = false;
                }
                out.append(c);
                continue;
            }
            out.append(c);
        }
        return out.toString();
    }

    @Override
    public long getTimeoutMs() {
        return 120_000; // 分镜拆分给 2 分钟
    }
}
