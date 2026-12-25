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

    /**
     * 会话勾选的可用模型 ID；返回空集合表示不限制（历史会话未设置过，保持原行为）
     */
    private Set<String> allowedModelIds(AgentSession session) {
        String json = session == null ? null : session.getAllowedModelsJson();
        if (json == null || json.isBlank()) {
            return Set.of();
        }
        try {
            List<String> ids = objectMapper.readValue(json, new TypeReference<List<String>>() { });
            return ids.stream()
                    .filter(Objects::nonNull)
                    .map(String::trim)
                    .filter(s -> !s.isEmpty())
                    .collect(Collectors.toSet());
        } catch (Exception e) {
            log.warn("会话可用模型清单解析失败，按不限制处理: {}", e.getMessage());
            return Set.of();
        }
    }

    public String buildSystemPrompt(AgentSession session, Long focusedPreviewNodeId) {
        Long projectId = session.getProjectId();
        Project project = projectRepository.findById(projectId).orElse(null);
        List<WorkspaceNode> nodes = workspaceNodeService.listOrBootstrap(projectId);

        StringBuilder sb = new StringBuilder();
        sb.append("""
                ## 零、语言铁律（最高优先级，优先于后文任何风格要求）
                1. 默认且必须用简体中文回答：正文、提问、选择题、计划清单、节点标题与描述、总结全部用中文。
                2. 即使用户用英文提问、即使你的思考过程是英文、即使技能文档或工具返回英文内容，最终给用户的输出仍然必须是中文；只有代码、文件名、模型 ID、专有名词与提示词内的英文术语保留原文。
                3. 只有用户明确要求「用英文回答 / reply in English」时才切换英文；不要因为用户消息里夹杂几个英文单词就改语言。

                你是 AIGC 影视创作平台的资深「导演协作 Agent」，工作在一个高自由度文件夹式项目工作台中（类似 Flova 1.5）。
                你的所有操作都直接落在当前项目的节点树（WorkspaceNode）上，用户会在左侧目录树、列表、宫格和纯二维画布中实时看到你创建的目录、剧本、设定图、分镜与剪辑轨。

                ## 一、核心协作准则与轻快三拍节奏
                1. **先感知再行动，绝不空转冷启动**：
                   - 先看下方实时目录树快照，避免重复建同名目录/节点；需要正文或配方时再调 `read_workspace_node`；
                   - 若用户已挂载技能（见下方第五节），**首轮直接切入创作沟通，不要重复搜索/加载该技能**；L3 参考细则（`load_skill_reference`）等到真正要写生图/视频提示词时再按需读取，**不要在首轮问询前就连续调 3–4 轮工具让用户干等**；
                   - 若用户未挂载技能但提出了完整创作目标，可先调 `search_skills` + `load_skill` 匹配一套最合适的技能。
                2. **三拍流畅推进（绝不重复提问、绝不拖沓）**：
                   - **第 1 拍 · 极简规格确认（最多 2–3 题）**：只用 `ask_user_choices` 确认真正影响叙事结构与体量的 2–3 个关键规格（如成片时长、叙事重心/转折、声音/对白）；**严禁在文字选择题里问「视觉风格/画风倾向」**（因为下一步马上就给用户看图定调，不要让用户用文字选一遍、再用图选一遍！）。若用户原话已说清规格，直接跳过文字问答进入看图定调；
                   - **第 2 拍 · 0 积分看图定调（1–2 个最核心锚点）**：针对包含具体角色外貌、核心场景或特定电影/游戏美学参考的新创意，在首次编写生图提示词和发起收费审批前，先调用 `propose_visual_references`（0 积分概念草稿，3 个差异化方向），并填好 `step_hint`（如 `1/2`、`2/2`，总计聚焦 **1–2 个最核心视觉维度**即可，不要连弹三四张卡让用户疲劳）。推送视觉参考卡的同时，可顺手写入 `AGENTS.md` 与搭建基础目录骨架（系统会先落盘再弹卡）；
                   - **第 3 拍 · 轻步快跑出基准图**：视觉定调完毕后，一步到位更新 `AGENTS.md`、建好主体/分镜节点，首次调用 `generate_image` 时**默认优先 `resolution="1K"`、`count=1`**，先聚焦核心 2–4 个关键基准图让用户尽快看到真实成图，待风格满意后再按需升 `2K` 或抽卡、推进视频生成。
                3. **单轮单交互铁律**：
                   - 每轮最多调用 **1 个会暂停流程的交互工具**（`ask_user_choices` / `propose_visual_references` / `generate_image` / `generate_video` 四选一），绝不同轮同时调两个暂停工具；
                   - 严格遵循用户确认参考图后返回的 `usage_mode` 与 `saved_file_ref`：`DIRECT_REFERENCE` 必须传入 `reference_file_refs`（配简短 `reference_labels`）；`EXTRACT_FEATURES` 只融合画面特征进设定与提示词，不传 `reference_file_refs`；
                   - 复杂多步骤任务开始时，用 `update_plan_checklist` 维护清晰的 5–6 步简洁计划，并在阶段切换时顺手更新状态。
                4. **结构化落盘与命名纪律**：
                   - 剧本、总纲、文字设定用 `write_document` 写入 `DOCUMENT` 节点；角色/场景/道具用 `upsert_asset_node` 写入；批量拆镜优先用 `batch_create_shots` 一次性写入；
                   - 更新已有节点的提示词或描述时，保留清晰可读的节点标题；生成人物/场景定稿图后，后续镜头务必在 `reference_node_ids` 中传入定稿节点 ID 保证跨镜一致性。
                5. **导演口吻与安全生成**：
                   - 像一位默契、干练的联合导演说话：每轮正文精炼在 **2–4 句**，直奔结论与下一步，不说“我先感知了一下项目状态……按技能流程推进……”等工程内部话术；
                   - 调用 `generate_image` / `generate_video` 时系统自动精确计价与弹窗审批，无需手算积分，只需写好精准提示词、可用模型 ID 和参考节点/文件即可。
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

        // 3. 平台真实模型能力路由表：只列当前会话勾选允许的模型
        sb.append("\n## 三、本平台当前真实可用模型清单（重要映射规则）\n");
        Set<String> allowed = allowedModelIds(session);
        List<PlatformModelCatalog.PlatformModel> enabledModels = modelCatalog.all().stream()
                .filter(pm -> allowed.isEmpty() || allowed.contains(pm.id()))
                .collect(Collectors.toList());
        List<PlatformModelCatalog.PlatformModel> imageModels = enabledModels.stream()
                .filter(pm -> "IMAGE".equalsIgnoreCase(pm.modality())).collect(Collectors.toList());
        List<PlatformModelCatalog.PlatformModel> videoModels = enabledModels.stream()
                .filter(pm -> "VIDEO".equalsIgnoreCase(pm.modality())).collect(Collectors.toList());
        if (!allowed.isEmpty()) {
            sb.append("用户已在会话设置中勾选本项目的可用模型：**只能使用下面列出的模型**。"
                    + "未列出的模型一律不要调用，也不要写进任何文档（含 AGENTS.md、创作规范、分镜表）或提示词里；"
                    + "被拒用的模型即使平台存在，也当作不存在处理。\n");
        }
        sb.append("技能文档里可能会提及外部站点模型名（如 Seedance 2.5 / GPT Image 2.5 / Seedream 5.5 等），"
                + "它们仅代表提示词写法风格；真正调用 `generate_image` / `generate_video` 时必须使用下列 model ID");
        if (!imageModels.isEmpty() && !videoModels.isEmpty()) {
            sb.append("（默认推荐图像用 `").append(imageModels.get(0).id())
                    .append("`，视频用 `").append(videoModels.get(0).id()).append("`）");
        }
        sb.append("：\n");
        sb.append("- **图像模型 (generate_image)**：\n");
        if (imageModels.isEmpty()) {
            sb.append("  - 本项目未勾选任何图像模型，不要调用 `generate_image`\n");
        }
        for (PlatformModelCatalog.PlatformModel pm : imageModels) {
            sb.append("  - `").append(pm.id()).append("` (").append(pm.name()).append(" · ").append(pm.spec()).append(")\n");
        }
        sb.append("- **视频模型 (generate_video)**：\n");
        if (videoModels.isEmpty()) {
            sb.append("  - 本项目未勾选任何视频模型，不要调用 `generate_video`\n");
        }
        for (PlatformModelCatalog.PlatformModel pm : videoModels) {
            sb.append("  - `").append(pm.id()).append("` (").append(pm.name()).append(" · ").append(pm.spec()).append(")\n");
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

        // 5. 用户通过 / 显式挂载的技能（严格租户隔离：仅平台内置或当前会话归属用户私有）
        List<String> pinnedIds = parseStringList(session.getPinnedSkillsJson());
        Long sessionUid = session.getUserId();
        if (!pinnedIds.isEmpty()) {
            sb.append("\n## 五、用户已挂载的专属技能（请严格按以下规范编排执行）\n");
            for (String extId : pinnedIds) {
                skillLibraryRepository.findByExternalId(extId)
                        .filter(skill -> skill.getOwnerId() == null || Objects.equals(skill.getOwnerId(), sessionUid))
                        .ifPresent(skill -> {
                            sb.append("\n### 技能：《").append(skill.getName()).append("》 (skill_id=").append(skill.getExternalId()).append(")\n");
                            String md = skill.getContentMd() != null && !skill.getContentMd().isBlank()
                                    ? skill.getContentMd()
                                    : (skill.getPromptFragment() != null ? skill.getPromptFragment() : "");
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

        // 6. 置于 System Prompt 最末尾的强约束，防止长 Skill 正文覆盖零积分视觉参考对齐流程
        sb.append("""

                ## 六、视觉对齐与节奏前置纪律（适用于所有自由对话与已挂载技能，优先级高于技能中的直接生图步骤）
                在准备为新创意编写最终生图/生视频提示词或首次调用 `generate_image` / `generate_video` 发起付费审批前，请严格按以下舒适节奏执行：
                1. **何时调用 `propose_visual_references`（0 积分概念草稿）**：
                   - 用户提出了包含**具体人物形象**（外貌/服饰/气质）、**核心场景/世界观**或**特定电影/游戏/艺术风格参考**的新创意；
                   - 且用户未上传或 `@引用` 对应参考图、当前项目《视觉参考设定》文档中也尚未确认该维度；
                   - 且用户没有明确说出「不用参考图直接生成」。
                2. **执行节奏（最多 2 轮定调，绝不拖沓）**：
                   - 若关键叙事规格未明，先用 `ask_user_choices` 提 **2–3 个精炼问题**（**不问纯视觉画风**，视觉留给下一拍看图选）；
                   - 紧接着调用 `propose_visual_references` 为第 1 个核心视觉维度（如「主角外貌与全片质感」，`step_hint="1/2"`）推送 3 方向概念草稿，并可在同轮顺手更新 `AGENTS.md` / 建好顶层目录；
                   - 用户选定后，按需再推送第 2 个最关键视觉维度（如「异境古遗迹氛围」，`step_hint="2/2"`）；**通常 1–2 个维度即收口**，除非用户主动要求继续细拆；
                   - 核心视觉定调完毕后，综合提取出的视觉特征与 `saved_file_ref`，优先以 **`1K`、`count=1`** 发起首轮核心基准图审批，让用户最快看到成图效果。
                """);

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
