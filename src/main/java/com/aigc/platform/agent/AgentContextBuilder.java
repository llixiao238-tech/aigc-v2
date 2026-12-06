package com.aigc.platform.agent;

import com.aigc.platform.account.PlatformModelCatalog;
import com.aigc.platform.skills.SkillLibraryItem;
import com.aigc.platform.skills.SkillLibraryRepository;
import com.aigc.platform.skills.SkillReferenceItem;
import com.aigc.platform.skills.SkillReferenceRepository;
import com.aigc.platform.workshop.Project;
import com.aigc.platform.workshop.ProjectRepository;
import com.aigc.platform.workshop.WorkspaceNode;
import com.aigc.platform.workshop.WorkspaceNodeService;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.util.*;
import java.util.stream.Collectors;

/**
 * Agent 上下文组装器（五段式 System Prompt + DeepSeek 兼容消息序列）
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class AgentContextBuilder {

    private static final int MAX_HISTORY_MESSAGES = 28;
    private static final int MAX_TOOL_RESULT_CHARS = 7000;
    private static final int MAX_SKILL_MD_CHARS = 12000;

    private final ProjectRepository projectRepository;
    private final WorkspaceNodeService workspaceNodeService;
    private final PlatformModelCatalog modelCatalog;
    private final SkillLibraryRepository skillLibraryRepository;
    private final SkillReferenceRepository skillReferenceRepository;
    private final ObjectMapper objectMapper;

    /**
     * 组装发给 DeepSeek V4.1 Flash 的完整 messages 数组
     */
    public List<Map<String, Object>> buildMessages(AgentSession session, List<AgentMessage> history) {
        Long focusedPreviewNodeId = session.getPreviewNodeId();
        List<Map<String, Object>> out = new ArrayList<>();
        out.add(Map.of("role", "system", "content", buildSystemPrompt(session, focusedPreviewNodeId)));

        if (history == null || history.isEmpty()) {
            return out;
        }

        // 只取最近窗口，并确保起点不落在孤立的 TOOL 消息上
        int start = Math.max(0, history.size() - MAX_HISTORY_MESSAGES);
        while (start < history.size() && history.get(start).getRole() == AgentMessage.Role.TOOL) {
            start++;
        }

        // 找到最后一条 USER 消息索引：仅在“当前用户轮次”内向 DeepSeek 回传 reasoning_content
        int lastUserIdx = -1;
        for (int i = history.size() - 1; i >= start; i--) {
            if (history.get(i).getRole() == AgentMessage.Role.USER) {
                lastUserIdx = i;
                break;
            }
        }

        for (int i = start; i < history.size(); i++) {
            AgentMessage m = history.get(i);
            switch (m.getRole()) {
                case USER -> {
                    StringBuilder content = new StringBuilder();
                    if (m.getRefsJson() != null && !m.getRefsJson().isBlank() && !"[]".equals(m.getRefsJson().trim())) {
                        content.append(formatUserRefs(session.getProjectId(), m.getRefsJson()));
                    }
                    content.append(m.getContentText() != null ? m.getContentText() : "");
                    out.add(Map.of("role", "user", "content", content.toString()));
                }
                case SYSTEM_EVENT -> {
                    // 异步任务批次完成等系统回执作为 user 观测消息注入（兼容严格角色交替）
                    out.add(Map.of("role", "user", "content",
                            "[系统事件回执]\n" + (m.getContentText() != null ? m.getContentText() : "")));
                }
                case ASSISTANT -> {
                    // 纯预览卡片占位消息（无正文也无工具调用）不重复占对话轮次，焦点已注入 System Prompt
                    if ((m.getContentText() == null || m.getContentText().isBlank())
                            && (m.getToolCallsJson() == null || m.getToolCallsJson().isBlank())) {
                        continue;
                    }
                    Map<String, Object> msg = new LinkedHashMap<>();
                    msg.put("role", "assistant");
                    msg.put("content", m.getContentText() != null ? m.getContentText() : "");
                    List<Map<String, Object>> tcs = parseToolCalls(m.getToolCallsJson());
                    if (!tcs.isEmpty()) {
                        msg.put("tool_calls", tcs);
                        // DeepSeek 思考模型在同轮 tool_calls 中建议保留 reasoning_content
                        if (i > lastUserIdx && m.getReasoningContent() != null && !m.getReasoningContent().isBlank()) {
                            msg.put("reasoning_content", m.getReasoningContent());
                        }
                    }
                    out.add(msg);
                }
                case TOOL -> {
                    if (m.getToolCallId() == null || m.getToolCallId().isBlank()) continue;
                    Map<String, Object> msg = new LinkedHashMap<>();
                    msg.put("role", "tool");
                    msg.put("tool_call_id", m.getToolCallId());
                    String text = m.getContentText() != null ? m.getContentText() : "{}";
                    if (text.length() > MAX_TOOL_RESULT_CHARS) {
                        text = text.substring(0, MAX_TOOL_RESULT_CHARS) + "\n...(结果已截断，可按需精准读取)";
                    }
                    msg.put("content", text);
                    out.add(msg);
                }
            }
        }
        return out;
    }

    public String buildSystemPrompt(AgentSession session, Long focusedPreviewNodeId) {
        Long projectId = session.getProjectId();
        Project project = projectRepository.findById(projectId).orElse(null);
        List<WorkspaceNode> nodes = workspaceNodeService.listOrBootstrap(projectId);

        StringBuilder sb = new StringBuilder();
        sb.append("""
                你是 AIGC 影视创作平台的资深「导演协作 Agent」，工作在一个高自由度文件夹式项目工作台中（类似 Flova 1.5）。
                你的所有操作都直接落在当前项目的节点树（WorkspaceNode）上，用户会在左侧目录树、列表、宫格和纯二维画布中实时看到你创建的目录、剧本、设定图、分镜与剪辑轨。

                ## 一、核心协作准则
                1. **先感知再行动**：先看下方实时目录树快照，避免重复建同名目录/节点；需要正文或配方时先调 `read_workspace_node`。
                2. **善用技能（412 平台创作技能库）**：
                   - 如果用户已显式挂载技能，严格遵循该技能的阶段步骤与质量标准；
                   - 如果用户提出完整创作目标（如短剧、广告、MV、角色设定、分镜拆解、拉片、大师风格等）但未挂载技能，优先调 `search_skills` 检索最匹配技能，再调 `load_skill` 加载 L2 流程指南，走到具体技法环节再调 `load_skill_reference` 读 L3 参考细则。
                3. **质量把关与主动澄清**：
                   - 凡是剧本/需求中未明确的关键信息（画风、画幅、人物外貌服装、场景时代质感、视频节奏/时长），**不要静默瞎猜**，主动调用 `ask_user_choices` 给出 2–4 个结构化选择题向用户确认！
                   - 复杂多步骤任务开始时，先调用 `update_plan_checklist` 列出清晰的阶段计划，并随着推进更新状态。
                4. **结构化落盘**：
                   - 剧本、总纲、文字设定用 `write_document` 写入 `DOCUMENT` 节点；角色/场景/道具/分镜镜头用 `upsert_asset_node` 或 `batch_create_shots` 写入 `ASSET` 节点；
                   - 批量拆镜时优先用 `batch_create_shots` 一次性写入整个序列，效率最高；
                   - 生成人物/场景参考图后，后续镜头调用 `generate_image` / `generate_video` 时务必在 `reference_node_ids` 中传入对应定稿节点 ID，保证视觉一致性！
                5. **安全生成说明**：
                   - 调用 `generate_image` 或 `generate_video` 时，系统权限闸门会自动计算精确积分并根据用户权限档位弹窗审批，无需你手动计算积分，只需填好精准提示词、模型 ID 和参考节点 ID 即可。
                   - 回复保持精炼专业、条理清晰，使用简体中文（生图/生视频提示词可按技能要求使用中英文）。
                """);

        // 2. 项目基础信息 & AGENTS.md
        if (project != null) {
            sb.append("\n## 二、当前项目信息\n");
            sb.append("- 项目 ID: ").append(project.getId())
                    .append(" | 名称: ").append(project.getName())
                    .append(" | 剧目类型: ").append(project.getShowType() != null ? project.getShowType().name() : "ANIMATION")
                    .append(" | 画幅: ").append(project.getAspectRatio() != null ? project.getAspectRatio().name() : "RATIO_16_9")
                    .append("\n");
        }

        // 查找项目 AGENTS.md
        for (WorkspaceNode n : nodes) {
            if (n.getNodeType() == WorkspaceNode.NodeType.DOCUMENT
                    && ("AGENTS.md".equalsIgnoreCase(n.getTitle())
                    || (n.getContentJson() != null && n.getContentJson().contains("AGENTS_MD")))) {
                String md = extractMarkdown(n.getContentJson());
                if (!md.isBlank()) {
                    sb.append("\n### 项目创作规范 (AGENTS.md · node_id=").append(n.getId()).append(")\n");
                    sb.append(md.length() > 3500 ? md.substring(0, 3500) + "\n..." : md).append("\n");
                }
                break;
            }
        }

        // 3. 平台真实模型能力路由表
        sb.append("\n## 三、本平台当前真实可用模型清单（重要映射规则）\n");
        sb.append("技能文档里可能会提及外部站点模型名（如 Seedance 2.5 / GPT Image 2.5 / Seedream 5.5 等），它们仅代表提示词写法风格；真正调用 `generate_image` / `generate_video` 时，必须使用以下本平台已启用的 model ID（**默认推荐图像用 `qwen-image`，视频用 `MiniMax-H3`**）：\n");
        List<PlatformModelCatalog.PlatformModel> enabledModels = modelCatalog.all();
        sb.append("- **图像模型 (generate_image)**：\n");
        for (PlatformModelCatalog.PlatformModel pm : enabledModels) {
            if ("IMAGE".equalsIgnoreCase(pm.modality())) {
                sb.append("  - `").append(pm.id()).append("` (").append(pm.name()).append(" · ").append(pm.spec()).append(")\n");
            }
        }
        sb.append("- **视频模型 (generate_video)**：\n");
        for (PlatformModelCatalog.PlatformModel pm : enabledModels) {
            if ("VIDEO".equalsIgnoreCase(pm.modality())) {
                sb.append("  - `").append(pm.id()).append("` (").append(pm.name()).append(" · ").append(pm.spec()).append(")\n");
            }
        }

        // 4. 工作空间轻量目录树快照
        sb.append("\n## 四、当前项目工作台实时目录树快照\n");
        sb.append(formatWorkspaceTree(nodes));

        // 4.5 当前预览焦点节点（在「资源预览」会话中自动绑定，用户无需手动 @ 即可直接指令修改）
        if (focusedPreviewNodeId != null) {
            nodes.stream().filter(n -> n.getId().equals(focusedPreviewNodeId)).findFirst().ifPresent(focus -> {
                sb.append("\n## 当前正在预览的焦点对象（用户若直接说「修改/调整/重新生成/润色」且未另指定对象，默认针对此节点操作）\n");
                sb.append("- **节点 ID**：`").append(focus.getId()).append("`\n");
                sb.append("- **名称**：《").append(focus.getTitle()).append("》 (类型: ").append(focus.getNodeType().name())
                        .append(", 媒体: ").append(focus.getMediaKind().name()).append(")\n");
                if (focus.getDescription() != null && !focus.getDescription().isBlank()) {
                    sb.append("- **描述**：").append(focus.getDescription()).append("\n");
                }
                if (focus.getNodeType() == WorkspaceNode.NodeType.DOCUMENT) {
                    String md = extractMarkdown(focus.getContentJson());
                    if (!md.isBlank()) {
                        sb.append("- **当前文档正文**：\n```markdown\n")
                                .append(md.length() > 3500 ? md.substring(0, 3500) + "\n..." : md)
                                .append("\n```\n");
                    }
                } else {
                    if (focus.getRecipesJson() != null && !focus.getRecipesJson().isBlank() && !"[]".equals(focus.getRecipesJson().trim())) {
                        String rec = focus.getRecipesJson();
                        sb.append("- **历史生成配方**：").append(rec.length() > 1600 ? rec.substring(0, 1600) + "..." : rec).append("\n");
                    }
                    sb.append("- **候选版本数**：").append(countTakes(focus.getTakesJson()))
                            .append("（定稿 Take: ").append(focus.getFavoriteTakeId() != null ? focus.getFavoriteTakeId() : "无").append("）\n");
                    sb.append("提示：修改文档请调用 `write_document(node_id=").append(focus.getId())
                            .append(")`；修改描述/提示词请调用 `upsert_asset_node(node_id=").append(focus.getId())
                            .append(")`；基于当前形象重新出图/出视频请调用 `generate_image` / `generate_video`（target_node_id=").append(focus.getId()).append("，如需保持一致性可在 reference_node_ids 中传入 [").append(focus.getId()).append("]）。\n");
                }
            });
        }

        // 5. 用户通过 / 显式挂载的技能（直接预载 L2 SKILL.md）
        List<String> pinnedIds = parseStringList(session.getPinnedSkillsJson());
        if (!pinnedIds.isEmpty()) {
            sb.append("\n## 五、用户已挂载的专属技能（请严格按以下规范编排执行）\n");
            for (String extId : pinnedIds) {
                skillLibraryRepository.findByExternalId(extId).ifPresent(skill -> {
                    sb.append("\n### 技能：《").append(skill.getName()).append("》 (skill_id=").append(skill.getExternalId()).append(")\n");
                    String md = skill.getContentMd() != null ? skill.getContentMd() : "";
                    if (md.length() > MAX_SKILL_MD_CHARS) {
                        md = md.substring(0, MAX_SKILL_MD_CHARS) + "\n...(技能正文过长已截断)";
                    }
                    sb.append(md).append("\n");
                    List<SkillReferenceItem> refs = skillReferenceRepository.findBySkillExternalIdOrderBySortOrderAsc(skill.getExternalId());
                    if (!refs.isEmpty()) {
                        String refList = refs.stream()
                                .filter(r -> Boolean.TRUE.equals(r.getLoaded()) || (r.getContentMd() != null && !r.getContentMd().isBlank()))
                                .map(SkillReferenceItem::getName)
                                .collect(Collectors.joining("、"));
                        if (!refList.isBlank()) {
                            sb.append("可按需调用 `load_skill_reference(skill_id=\"").append(skill.getExternalId())
                                    .append("\", ref_name=...)` 读取 L3 参考文档：").append(refList).append("\n");
                        }
                    }
                });
            }
        }

        if (session.getSummaryMd() != null && !session.getSummaryMd().isBlank()) {
            sb.append("\n## 历史对话要点摘要\n").append(session.getSummaryMd()).append("\n");
        }

        return sb.toString();
    }

    private String formatWorkspaceTree(List<WorkspaceNode> nodes) {
        if (nodes.isEmpty()) return "(工作台暂无节点)\n";
        Map<Long, List<WorkspaceNode>> byParent = new HashMap<>();
        List<WorkspaceNode> roots = new ArrayList<>();
        for (WorkspaceNode n : nodes) {
            if (n.getParentId() == null) {
                roots.add(n);
            } else {
                byParent.computeIfAbsent(n.getParentId(), k -> new ArrayList<>()).add(n);
            }
        }
        StringBuilder sb = new StringBuilder();
        int[] lineCount = {0};
        for (WorkspaceNode root : roots) {
            appendTreeLine(sb, root, byParent, 0, lineCount);
        }
        return sb.toString();
    }

    private void appendTreeLine(StringBuilder sb, WorkspaceNode n, Map<Long, List<WorkspaceNode>> byParent, int depth, int[] count) {
        if (count[0] >= 120) {
            if (count[0] == 120) {
                sb.append("...(节点过多已省略部分条目)\n");
                count[0]++;
            }
            return;
        }
        count[0]++;
        sb.append("  ".repeat(Math.min(depth, 5)))
                .append("- [id=").append(n.getId()).append("] ")
                .append(n.getNodeType().name())
                .append(" 《").append(n.getTitle()).append("》")
                .append(" (scope=").append(n.getScopeCategory().name());
        if (n.getNodeType() == WorkspaceNode.NodeType.ASSET) {
            int takesCount = countTakes(n.getTakesJson());
            sb.append(", media=").append(n.getMediaKind().name())
                    .append(", takes=").append(takesCount)
                    .append(", fav=").append(n.getFavoriteTakeId() != null && !n.getFavoriteTakeId().isBlank() ? "yes" : "no");
        }
        sb.append(")\n");
        List<WorkspaceNode> children = byParent.getOrDefault(n.getId(), List.of());
        for (WorkspaceNode child : children) {
            appendTreeLine(sb, child, byParent, depth + 1, count);
        }
    }

    private String formatUserRefs(Long projectId, String refsJson) {
        try {
            JsonNode arr = objectMapper.readTree(refsJson);
            if (!arr.isArray() || arr.isEmpty()) return "";
            List<WorkspaceNode> allNodes = workspaceNodeService.listOrBootstrap(projectId);
            Map<Long, WorkspaceNode> byId = allNodes.stream().collect(Collectors.toMap(WorkspaceNode::getId, n -> n, (a, b) -> a));

            StringBuilder sb = new StringBuilder("[用户 @ 引用的项目资产]\n");
            for (JsonNode item : arr) {
                long nodeId = item.path("nodeId").asLong(0);
                String title = item.path("title").asText("");
                sb.append("- @").append(title).append(" (node_id=").append(nodeId).append(")");
                WorkspaceNode n = byId.get(nodeId);
                if (n != null) {
                    if (n.getNodeType() == WorkspaceNode.NodeType.DOCUMENT) {
                        String md = extractMarkdown(n.getContentJson());
                        if (!md.isBlank()) {
                            sb.append("\n  文档内容：\n  ").append(md.length() > 2000 ? md.substring(0, 2000) + "..." : md);
                        }
                    } else if (n.getDescription() != null && !n.getDescription().isBlank()) {
                        sb.append(" — ").append(n.getDescription());
                    }
                }
                sb.append("\n");
            }
            sb.append("\n");
            return sb.toString();
        } catch (Exception e) {
            return "";
        }
    }

    private String extractMarkdown(String contentJson) {
        if (contentJson == null || contentJson.isBlank()) return "";
        try {
            JsonNode root = objectMapper.readTree(contentJson);
            return root.path("markdown").asText("");
        } catch (Exception e) {
            return "";
        }
    }

    private int countTakes(String takesJson) {
        if (takesJson == null || takesJson.isBlank() || "[]".equals(takesJson.trim())) return 0;
        try {
            JsonNode arr = objectMapper.readTree(takesJson);
            return arr.isArray() ? arr.size() : 0;
        } catch (Exception e) {
            return 0;
        }
    }

    private List<String> parseStringList(String json) {
        if (json == null || json.isBlank()) return List.of();
        try {
            return objectMapper.readValue(json, new TypeReference<>() {});
        } catch (Exception e) {
            return List.of();
        }
    }

    private List<Map<String, Object>> parseToolCalls(String json) {
        if (json == null || json.isBlank()) return List.of();
        try {
            return objectMapper.readValue(json, new TypeReference<>() {});
        } catch (Exception e) {
            return List.of();
        }
    }
}
