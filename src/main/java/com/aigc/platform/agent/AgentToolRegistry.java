package com.aigc.platform.agent;

import com.aigc.platform.account.PlatformModelCatalog;
import com.aigc.platform.shared.common.BusinessException;
import com.aigc.platform.shared.common.SqliteBusyRetry;
import com.aigc.platform.shared.storage.AssetStorage;
import com.aigc.platform.shared.task.GenerationJob;
import com.aigc.platform.shared.task.GenerationJobRepository;
import com.aigc.platform.shared.task.JobStatus;
import com.aigc.platform.shared.task.JobSubmissionGuard;
import com.aigc.platform.shared.task.JobType;
import com.aigc.platform.shared.token.TokenPricing;
import com.aigc.platform.skills.SkillLibraryItem;
import com.aigc.platform.skills.SkillLibraryRepository;
import com.aigc.platform.skills.SkillReferenceItem;
import com.aigc.platform.skills.SkillReferenceRepository;
import com.aigc.platform.workshop.WorkspaceNode;
import com.aigc.platform.workshop.WorkspaceNodeController;
import com.aigc.platform.workshop.WorkspaceNodeService;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.stream.Collectors;

/**
 * 工作台 Agent 14 个正交原子工具注册表与执行引擎
 *
 * 分类：
 * A. 感知与技能（4）：read_workspace_node, search_skills, load_skill, load_skill_reference
 * B. 工作台编排（6）：create_container, write_document, upsert_asset_node, batch_create_shots, organize_nodes, assemble_timeline
 * C. 异步生成（2）：generate_image, generate_video（自动映射平台模型 + TokenPricing 报价 + 权限审批闸门）
 * D. 交互与计划（2）：ask_user_choices, update_plan_checklist
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class AgentToolRegistry {

    private static final DateTimeFormatter ISO_FMT = DateTimeFormatter.ISO_LOCAL_DATE_TIME;
    private static final int HIGH_COST_AUTO_THRESHOLD = 150;

    private final WorkspaceNodeService workspaceNodeService;
    private final SkillLibraryRepository skillLibraryRepository;
    private final SkillReferenceRepository skillReferenceRepository;
    private final PlatformModelCatalog modelCatalog;
    private final TokenPricing tokenPricing;
    private final GenerationJobRepository jobRepository;
    private final JobSubmissionGuard jobSubmissionGuard;
    private final TransactionTemplate transactionTemplate;
    private final SqliteBusyRetry sqliteBusyRetry;
    private final ObjectMapper objectMapper;
    private final VisualReferenceSearchService visualReferenceSearchService;
    private final AssetStorage assetStorage;

    public enum OutcomeKind {
        COMPLETED,
        NEED_USER_INPUT,
        NEED_APPROVAL,
        DISPATCHED_JOBS
    }

    public record ToolOutcome(
            OutcomeKind kind,
            String resultJson,
            boolean workspaceMutated,
            Map<String, Object> pausePayload,
            List<Map<String, Object>> planSteps
    ) {
        public static ToolOutcome ok(String resultJson, boolean mutated) {
            return new ToolOutcome(OutcomeKind.COMPLETED, resultJson, mutated, null, null);
        }

        public static ToolOutcome planUpdated(String resultJson, List<Map<String, Object>> steps) {
            return new ToolOutcome(OutcomeKind.COMPLETED, resultJson, false, null, steps);
        }

        public static ToolOutcome needUserInput(Map<String, Object> payload) {
            return new ToolOutcome(OutcomeKind.NEED_USER_INPUT, null, false, payload, null);
        }

        public static ToolOutcome needApproval(Map<String, Object> payload) {
            return new ToolOutcome(OutcomeKind.NEED_APPROVAL, null, false, payload, null);
        }

        public static ToolOutcome dispatchedJobs(Map<String, Object> payload) {
            return new ToolOutcome(OutcomeKind.DISPATCHED_JOBS, null, true, payload, null);
        }
    }

    public boolean isPauseToolName(String name) {
        if (name == null) return false;
        return switch (name) {
            case "ask_user_choices", "propose_visual_references", "generate_image", "generate_video" -> true;
            default -> false;
        };
    }

    /**
     * OpenAI 兼容 tools Schema 定义（严格扁平、描述精炼，提升 DeepSeek V4.1 Flash 调用准确率）
     */
    public List<Map<String, Object>> getToolSchemas() {
        List<Map<String, Object>> tools = new ArrayList<>();

        // 1. read_workspace_node
        tools.add(fn("read_workspace_node",
                "读取工作台单个节点的完整信息（文档 Markdown 正文、分镜描述、历史生成版本 takes 与配方 recipes）",
                obj(Map.of("node_id", prop("integer", "节点 ID")), List.of("node_id"))));

        // 2. search_skills
        tools.add(fn("search_skills",
                "L1 检索平台 412 个创作技能库，返回最匹配的技能名称、简介、分类、使用提示和参考文档名列表",
                obj(Map.of(
                        "query", prop("string", "搜索关键词，如 '短剧'、'分镜'、'角色三视图'、'广告'、'王家卫'"),
                        "category", prop("string", "可选分类过滤，留空搜全部")
                ), List.of("query"))));

        // 3. load_skill
        tools.add(fn("load_skill",
                "L2 加载指定技能的完整 SKILL.md 工作流指南和参考文档目录（用于严格按专业流程编排）",
                obj(Map.of("skill_id", prop("string", "技能的 externalId（由 search_skills 返回）")), List.of("skill_id"))));

        // 4. load_skill_reference
        tools.add(fn("load_skill_reference",
                "L3 按需加载某技能下的具体参考细则文档（如提示词写作规范、三视图模板、剪辑交付标准）",
                obj(Map.of(
                        "skill_id", prop("string", "技能的 externalId"),
                        "ref_name", prop("string", "参考文档名称")
                ), List.of("skill_id", "ref_name"))));

        // 5. create_container
        tools.add(fn("create_container",
                "在工作台创建文件夹分组（GROUP）或有序分镜序列（SEQUENCE）",
                obj(Map.of(
                        "title", prop("string", "目录或序列名称"),
                        "container_type", propEnum("string", "容器类型：GROUP=普通目录分组，SEQUENCE=有序分镜序列", List.of("GROUP", "SEQUENCE")),
                        "scope_category", propEnum("string", "归属分类", List.of("DOC", "SUBJECT", "STORYBOARD", "MEDIA", "EDIT", "OTHER")),
                        "parent_id", prop("integer", "可选父容器节点 ID，不传则建在根目录"),
                        "description", prop("string", "可选：仅在确有跨镜头约束时填写简短说明，普通分类分组留空")
                ), List.of("title", "container_type", "scope_category"))));

        // 6. write_document
        tools.add(fn("write_document",
                "新建或更新项目文档节点（剧本、大纲、人物设定文稿、创作笔记或更新 AGENTS.md）",
                obj(Map.of(
                        "title", prop("string", "文档标题，如 '第1集剧本'、'人物文字设定' 或 'AGENTS.md'"),
                        "markdown", prop("string", "Markdown 正文内容"),
                        "doc_kind", propEnum("string", "文档类型", List.of("SCRIPT", "OUTLINE", "AGENTS_MD", "SKILL", "NOTE")),
                        "parent_id", prop("integer", "可选父目录 ID（新建时生效，推荐放入『文档与规范』分组）"),
                        "node_id", prop("integer", "可选：传入已有文档节点 ID 则原地更新")
                ), List.of("title", "markdown"))));

        // 7. upsert_asset_node
        tools.add(fn("upsert_asset_node",
                "创建或更新单个主体/素材/分镜镜头节点（可同时写入文字描述与画面/视频提示词配方）",
                obj(Map.of(
                        "title", prop("string", "节点名称，如 '林风（主角）' 或 '01 雨夜追逐'"),
                        "parent_id", prop("integer", "所属目录或分镜序列 ID"),
                        "scope_category", propEnum("string", "归属分类", List.of("SUBJECT", "STORYBOARD", "MEDIA", "OTHER")),
                        "media_kind", propEnum("string", "主要媒体类型", List.of("IMAGE", "VIDEO", "AUDIO", "MIXED")),
                        "description", prop("string", "画面/角色/剧情描述与台词"),
                        "prompt", prop("string", "可选：AI 生图或生视频提示词（会自动保存为配方）"),
                        "node_id", prop("integer", "可选：传入已有节点 ID 则原地更新")
                ), List.of("title"))));

        // 8. batch_create_shots
        tools.add(fn("batch_create_shots",
                "一次性向指定分镜序列批量写入多条分镜镜头（拆镜时强烈优先使用，避免逐条循环调用）",
                obj(Map.of(
                        "sequence_id", prop("integer", "目标 SEQUENCE 分镜序列节点 ID"),
                        "shots", Map.of(
                                "type", "array",
                                "description", "按顺序排列的分镜数组",
                                "items", obj(Map.of(
                                        "title", prop("string", "镜号与简短标题，如 '01 雨夜街头全景'"),
                                        "description", prop("string", "景别、构图、人物动作、台词与音效描述"),
                                        "prompt", prop("string", "用于生成首帧或视频的专业提示词"),
                                        "duration_sec", prop("integer", "预计秒数，默认 5"),
                                        "media_kind", propEnum("string", "默认 IMAGE", List.of("IMAGE", "VIDEO", "MIXED"))
                                ), List.of("title", "description"))
                        )
                ), List.of("sequence_id", "shots"))));

        // 9. organize_nodes
        tools.add(fn("organize_nodes",
                "批量移动节点所属目录、重命名或调整顺序",
                obj(Map.of(
                        "operations", Map.of(
                                "type", "array",
                                "items", obj(Map.of(
                                        "node_id", prop("integer", "要调整的节点 ID"),
                                        "new_parent_id", prop("integer", "新父容器 ID（可选）"),
                                        "new_title", prop("string", "新标题（可选）"),
                                        "sort_order", prop("integer", "新排序号（可选）")
                                ), List.of("node_id"))
                        )
                ), List.of("operations"))));

        // 10. assemble_timeline
        tools.add(fn("assemble_timeline",
                "将指定分镜/素材节点的定稿视频或画面按顺序组装到剪辑台 EDIT 主视频轨",
                obj(Map.of(
                        "source_node_ids", Map.of("type", "array", "items", Map.of("type", "integer"), "description", "按成片顺序排列的源节点 ID 列表"),
                        "edit_node_id", prop("integer", "可选已有剪辑工程 EDIT 节点 ID，不传则使用首个或自动新建"),
                        "title", prop("string", "新建剪辑工程时的标题，如 '第1集粗剪'"),
                        "favorite_only", prop("boolean", "是否仅采纳标星定稿，默认 false（无标星时自动取最新 READY 版本）")
                ), List.of("source_node_ids"))));

        // 11. generate_image
        tools.add(fn("generate_image",
                "为一个或多个已有工作台节点批量生成图片（角色三视图、场景基准图、分镜关键帧）。自动受权限与积分审批保护。【节奏建议】首次为角色/场景出基准图时优先使用 resolution='1K'、count=1 轻步快跑，待用户确认风格满意后再按需升 2K 或抽卡；若是新创意首次生成核心角色或场景且尚未看图定调，请先调用 0 积分的 `propose_visual_references`",
                obj(Map.of(
                        "tasks", Map.of(
                                "type", "array",
                                "description", "生图任务列表（单次建议 1-5 项）",
                                "items", obj(Map.of(
                                        "target_node_id", prop("integer", "产物挂载的目标 ASSET 节点 ID"),
                                        "prompt", prop("string", "完整生图提示词"),
                                        "model", prop("string", "平台可用图像模型 ID（如 doubao-seedream-5-5-261028 / qwen-image），留空用默认"),
                                        "aspect_ratio", prop("string", "画幅，如 16:9 / 9:16 / 1:1 / 3:4"),
                                        "resolution", propEnum("string", "分辨率档位（首轮基准图推荐 1K，定稿精修再用 2K）", List.of("1K", "2K")),
                                        "count", prop("integer", "生成张数 1-4，默认 1（首轮基准图推荐 1，用户可在审批卡自行加抽）"),
                                        "reference_node_ids", Map.of("type", "array", "items", Map.of("type", "integer"), "description", "可选参考图来源节点 ID（如角色设定节点、场景设定节点）"),
                                        "reference_file_refs", Map.of("type", "array", "items", Map.of("type", "string"), "description", "可选：用户已确认『直接作为参考』的视觉参考图 fileRef 列表（来自 propose_visual_references 返回的 saved_file_ref）"),
                                        "reference_labels", Map.of("type", "array", "items", Map.of("type", "string"), "description", "可选：与 reference_file_refs 对应的简短中文标签，如 '主角外貌参考'")
                                ), List.of("target_node_id", "prompt"))
                        )
                ), List.of("tasks"))));

        // 12. generate_video
        tools.add(fn("generate_video",
                "为一个或多个已有分镜节点批量生成视频（文生/首帧/参考生视频）。自动受权限与积分审批保护",
                obj(Map.of(
                        "tasks", Map.of(
                                "type", "array",
                                "description", "生视频任务列表（单次建议 1-6 项）",
                                "items", obj(Map.of(
                                        "target_node_id", prop("integer", "产物挂载的目标 ASSET 节点 ID"),
                                        "prompt", prop("string", "完整视频运镜与动作提示词"),
                                        "model", prop("string", "平台可用视频模型 ID（如 MiniMax-H3 / doubao-seedance-2-0-260128 / wan3.0-video），留空用默认"),
                                        "mode", propEnum("string", "生成模式：reference=参考生视频，first_frame=首帧生视频，text=文生视频", List.of("reference", "first_frame", "text")),
                                        "aspect_ratio", prop("string", "画幅，如 16:9 / 9:16"),
                                        "resolution", propEnum("string", "清晰度", List.of("480P", "768P", "1080P")),
                                        "duration_sec", prop("integer", "时长秒数（4-10，默认 5）"),
                                        "reference_node_ids", Map.of("type", "array", "items", Map.of("type", "integer"), "description", "参考图/首帧来源节点 ID 列表（不传时若目标节点已有图片会自动采用）"),
                                        "reference_file_refs", Map.of("type", "array", "items", Map.of("type", "string"), "description", "可选：用户已确认『直接作为参考』的视觉参考图 fileRef 列表"),
                                        "reference_labels", Map.of("type", "array", "items", Map.of("type", "string"), "description", "可选：与 reference_file_refs 对应的简短中文标签")
                                ), List.of("target_node_id", "prompt"))
                        )
                ), List.of("tasks"))));

        // 13. ask_user_choices
        tools.add(fn("ask_user_choices",
                "当需求存在关键未明确项（如画风、人物特征、叙事节奏、确认方向）时，暂停流程并向用户弹出清晰的选择题交互卡",
                obj(Map.of(
                        "title", prop("string", "卡片标题，如 '请确认短片视觉风格与规格'"),
                        "questions", Map.of(
                                "type", "array",
                                "description", "1-4 个关键澄清问题",
                                "items", obj(Map.of(
                                        "id", prop("string", "问题唯一标识，如 q1"),
                                        "question", prop("string", "简明扼要的问题"),
                                        "multi_select", prop("boolean", "是否支持多选，默认 false"),
                                        "allow_custom", prop("boolean", "是否允许用户手填补充，默认 true"),
                                        "options", Map.of("type", "array", "items", Map.of("type", "string"), "description", "2-5 个选项，推荐项可放首位")
                                ), List.of("id", "question", "options"))
                        )
                ), List.of("title", "questions"))));

        // 14. update_plan_checklist
        tools.add(fn("update_plan_checklist",
                "向用户展示或更新当前创作任务的阶段进度清单（开始多步骤工作流时和每完成一阶段时调用）",
                obj(Map.of(
                        "steps", Map.of(
                                "type", "array",
                                "items", obj(Map.of(
                                        "id", prop("string", "步骤 ID"),
                                        "title", prop("string", "简短步骤名称（4-12 字）"),
                                        "status", propEnum("string", "状态", List.of("pending", "in_progress", "done", "skipped"))
                                ), List.of("id", "title", "status"))
                        )
                ), List.of("steps"))));

        // 15. propose_visual_references
        tools.add(fn("propose_visual_references",
                "【0 用户积分 · 强烈推荐】在写生图提示词和发起收费生成前，针对单个关键视觉维度（如全片质感/主角外貌、核心场景风格），并行生成 3 张有明显方向差异的概念草图，弹出可视化选型卡让用户直观选图及选择使用方式（只提取特征 或 直接作为参考图）",
                obj(Map.of(
                        "dimension", prop("string", "当前要确认的单个视觉维度，如 '主角外貌 · 披兜帽欧洲老人' 或 '异境美术 · 古遗迹氛围'"),
                        "title", prop("string", "可选卡片标题，如 '视觉定调 · 主角形象（0 积分草稿）'"),
                        "step_hint", prop("string", "可选进度徽标，如 '1/2' 或 '2/2'，让用户清楚还剩几步定调"),
                        "question", prop("string", "给用户的简短中文引导说明（1 句话即可，不要啰嗦）"),
                        "aspect_hint", propEnum("string", "推荐的参考图构图比例", List.of("portrait", "landscape", "square")),
                        "default_usage_mode", propEnum("string", "默认勾选的使用方式：EXTRACT_FEATURES=只提取视觉特征写提示词，DIRECT_REFERENCE=同时将参考图直接传入后续生图", List.of("EXTRACT_FEATURES", "DIRECT_REFERENCE")),
                        "directions", Map.of(
                                "type", "array",
                                "description", "3 个有明显视觉差异的创作方向（至少 2 个，最多 4 个）",
                                "items", obj(Map.of(
                                        "label", prop("string", "方向短名（4-10 字中文），如 '粗砺极地求生者'、'中世纪朝圣隐士'、'暗黑史诗先知'"),
                                        "summary", prop("string", "该方向完整具体的中文画面描述（将直接用于生成概念草图：写清人物年龄/外貌/胡须/服饰材质/场景环境/光影色调/电影写实质感，中文 35-80 字）"),
                                        "search_query", prop("string", "可选：补充英文视觉短语或备用检索词"),
                                        "visual_tags", Map.of("type", "array", "items", Map.of("type", "string"), "description", "3-6 个中英文核心视觉标签（用于强化画面元素与写入设定）")
                                ), List.of("label", "summary"))
                        )
                ), List.of("dimension", "question", "directions"))));

        return tools;
    }

    /**
     * 执行指定工具调用
     */
    public ToolOutcome execute(AgentSession session, AgentRun run, AgentLlmClient.ToolCall call) {
        JsonNode args;
        try {
            args = objectMapper.readTree(call.arguments());
        } catch (Exception e) {
            return ToolOutcome.ok(toJson(Map.of(
                    "error", "参数 JSON 格式无效，请修正后重试: " + e.getMessage()
            )), false);
        }

        try {
            return switch (call.name()) {
                case "read_workspace_node" -> execReadNode(session.getProjectId(), args);
                case "search_skills" -> execSearchSkills(session.getUserId(), args);
                case "load_skill" -> execLoadSkill(session.getUserId(), args);
                case "load_skill_reference" -> execLoadSkillRef(session.getUserId(), args);
                case "create_container" -> execCreateContainer(session.getProjectId(), args);
                case "write_document" -> execWriteDocument(session.getProjectId(), args);
                case "upsert_asset_node" -> execUpsertAsset(session.getProjectId(), args);
                case "batch_create_shots" -> execBatchCreateShots(session.getProjectId(), args);
                case "organize_nodes" -> execOrganizeNodes(session.getProjectId(), args);
                case "assemble_timeline" -> execAssembleTimeline(session.getProjectId(), args);
                case "generate_image" -> execGenerateMedia(session, run, call, "IMAGE", args);
                case "generate_video" -> execGenerateMedia(session, run, call, "VIDEO", args);
                case "ask_user_choices" -> execAskUserChoices(call, args);
                case "update_plan_checklist" -> execUpdatePlan(args);
                case "propose_visual_references" -> execProposeVisualReferences(session.getProjectId(), call, args);
                default -> ToolOutcome.ok(toJson(Map.of("error", "未知工具名: " + call.name())), false);
            };
        } catch (BusinessException be) {
            return ToolOutcome.ok(toJson(Map.of("error", be.getMessage(), "code", be.getCode())), false);
        } catch (Exception e) {
            log.warn("Tool {} execution failed: {}", call.name(), e.getMessage(), e);
            return ToolOutcome.ok(toJson(Map.of("error", "工具执行失败: " + e.getMessage())), false);
        }
    }

    /* ==================== A. 感知与技能 ==================== */

    private ToolOutcome execReadNode(Long projectId, JsonNode args) {
        long nodeId = args.path("node_id").asLong(0);
        List<WorkspaceNode> all = workspaceNodeService.listOrBootstrap(projectId);
        WorkspaceNode target = all.stream().filter(n -> n.getId().equals(nodeId)).findFirst().orElse(null);
        if (target == null) {
            return ToolOutcome.ok(toJson(Map.of("error", "未找到节点 id=" + nodeId)), false);
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", target.getId());
        out.put("parentId", target.getParentId());
        out.put("nodeType", target.getNodeType().name());
        out.put("scopeCategory", target.getScopeCategory().name());
        out.put("mediaKind", target.getMediaKind().name());
        out.put("title", target.getTitle());
        out.put("description", target.getDescription());
        out.put("favoriteTakeId", target.getFavoriteTakeId());
        out.put("content", parseJsonSafe(target.getContentJson()));
        out.put("takes", parseJsonSafe(target.getTakesJson()));
        out.put("recipes", parseJsonSafe(target.getRecipesJson()));
        List<Map<String, Object>> children = all.stream()
                .filter(c -> Objects.equals(c.getParentId(), nodeId))
                .map(c -> Map.<String, Object>of("id", c.getId(), "nodeType", c.getNodeType().name(), "title", c.getTitle()))
                .toList();
        if (!children.isEmpty()) out.put("children", children);
        return ToolOutcome.ok(toJson(out), false);
    }

    private ToolOutcome execSearchSkills(Long userId, JsonNode args) {
        String query = args.path("query").asText("").trim();
        String category = args.path("category").asText("").trim();

        List<SkillLibraryItem> hits = skillLibraryRepository
                .searchVisible(userId, "all", "", category, query, PageRequest.of(0, 6))
                .getContent();

        // 若多词未命中，按空格拆分首个关键词回退
        if (hits.isEmpty() && query.contains(" ")) {
            String first = query.split("\\s+")[0];
            hits = skillLibraryRepository
                    .searchVisible(userId, "all", "", category, first, PageRequest.of(0, 6))
                    .getContent();
        }
        // 仍然空则按热门/前 6 条兜底
        if (hits.isEmpty()) {
            hits = skillLibraryRepository
                    .searchVisible(userId, "all", "", category, "", PageRequest.of(0, 6))
                    .getContent();
        }

        List<Map<String, Object>> items = new ArrayList<>();
        for (SkillLibraryItem s : hits) {
            List<String> refNames = skillReferenceRepository
                    .findBySkillExternalIdOrderBySortOrderAsc(s.getExternalId())
                    .stream().map(SkillReferenceItem::getName).toList();
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("skill_id", s.getExternalId());
            m.put("name", s.getName());
            m.put("category", s.getCategoryName());
            m.put("description", s.getDescription());
            m.put("input_hint", s.getInputHint());
            m.put("references", refNames);
            items.add(m);
        }
        return ToolOutcome.ok(toJson(Map.of("count", items.size(), "skills", items)), false);
    }

    private ToolOutcome execLoadSkill(Long userId, JsonNode args) {
        String skillId = args.path("skill_id").asText("").trim();
        SkillLibraryItem skill = skillLibraryRepository.findByExternalId(skillId)
                .filter(s -> s.getOwnerId() == null || Objects.equals(s.getOwnerId(), userId))
                .orElse(null);
        if (skill == null) {
            return ToolOutcome.ok(toJson(Map.of("error", "未找到技能 skill_id=" + skillId)), false);
        }
        List<Map<String, Object>> refs = skillReferenceRepository
                .findBySkillExternalIdOrderBySortOrderAsc(skillId)
                .stream()
                .map(r -> Map.<String, Object>of(
                        "name", r.getName(),
                        "tokenEstimate", r.getTokenEstimate() != null ? r.getTokenEstimate() : 0,
                        "available", r.getContentMd() != null && !r.getContentMd().isBlank()
                ))
                .toList();
        String md = skill.getContentMd() != null && !skill.getContentMd().isBlank()
                ? skill.getContentMd()
                : (skill.getPromptFragment() != null ? skill.getPromptFragment() : "");
        if (md.length() > 14000) {
            md = md.substring(0, 14000) + "\n...(正文过长已截断)";
        }
        Map<String, Object> res = new LinkedHashMap<>();
        res.put("skill_id", skill.getExternalId());
        res.put("name", skill.getName());
        res.put("category", skill.getCategoryName());
        res.put("skill_md", md);
        res.put("references", refs);
        return ToolOutcome.ok(toJson(res), false);
    }

    private ToolOutcome execLoadSkillRef(Long userId, JsonNode args) {
        String skillId = args.path("skill_id").asText("").trim();
        String refName = args.path("ref_name").asText("").trim();
        SkillLibraryItem ownerCheck = skillLibraryRepository.findByExternalId(skillId)
                .filter(s -> s.getOwnerId() == null || Objects.equals(s.getOwnerId(), userId))
                .orElse(null);
        if (ownerCheck == null) {
            return ToolOutcome.ok(toJson(Map.of("error", "未找到技能 skill_id=" + skillId)), false);
        }
        List<SkillReferenceItem> all = skillReferenceRepository.findBySkillExternalIdOrderBySortOrderAsc(skillId);
        SkillReferenceItem found = all.stream()
                .filter(r -> r.getName().equalsIgnoreCase(refName))
                .findFirst()
                .orElseGet(() -> all.stream()
                        .filter(r -> r.getName().toLowerCase(Locale.ROOT).contains(refName.toLowerCase(Locale.ROOT)))
                        .findFirst().orElse(null));
        if (found == null) {
            List<String> names = all.stream().map(SkillReferenceItem::getName).toList();
            return ToolOutcome.ok(toJson(Map.of("error", "未找到参考文档: " + refName, "available_references", names)), false);
        }
        String md = found.getContentMd() != null ? found.getContentMd() : "(该参考文档暂无正文)";
        if (md.length() > 10000) md = md.substring(0, 10000) + "\n...(已截断)";
        return ToolOutcome.ok(toJson(Map.of("skill_id", skillId, "ref_name", found.getName(), "content_md", md)), false);
    }

    /* ==================== B. 工作台结构与编排 ==================== */

    private ToolOutcome execCreateContainer(Long projectId, JsonNode args) {
        String title = args.path("title").asText("新建目录").trim();
        WorkspaceNode.NodeType type = "SEQUENCE".equalsIgnoreCase(args.path("container_type").asText("GROUP"))
                ? WorkspaceNode.NodeType.SEQUENCE : WorkspaceNode.NodeType.GROUP;
        WorkspaceNode.ScopeCategory scope = parseScope(args.path("scope_category").asText("MEDIA"));
        Long parentId = args.hasNonNull("parent_id") && args.get("parent_id").asLong(0) > 0
                ? args.get("parent_id").asLong() : null;

        WorkspaceNodeController.CreateNodeRequest req = new WorkspaceNodeController.CreateNodeRequest();
        req.setParentId(parentId);
        req.setNodeType(type);
        req.setScopeCategory(scope);
        req.setTitle(title);
        req.setDescription(args.path("description").asText(""));
        WorkspaceNode created = workspaceNodeService.createNode(projectId, req);

        return ToolOutcome.ok(toJson(Map.of(
                "ok", true,
                "node_id", created.getId(),
                "title", created.getTitle(),
                "node_type", created.getNodeType().name(),
                "parent_id", created.getParentId() != null ? created.getParentId() : 0
        )), true);
    }

    private ToolOutcome execWriteDocument(Long projectId, JsonNode args) {
        String rawTitle = args.hasNonNull("title") ? args.path("title").asText("").trim() : "";
        String title = rawTitle.isEmpty() ? "未命名文档" : rawTitle;
        String markdown = args.path("markdown").asText("");
        String docKind = args.path("doc_kind").asText("NOTE").toUpperCase(Locale.ROOT);
        Long nodeId = args.hasNonNull("node_id") && args.get("node_id").asLong(0) > 0
                ? args.get("node_id").asLong() : null;
        Long parentId = args.hasNonNull("parent_id") && args.get("parent_id").asLong(0) > 0
                ? args.get("parent_id").asLong() : null;

        // 若写 AGENTS.md 且没传 node_id，自动命中现有 AGENTS.md 避免重复创建
        if (nodeId == null && ("AGENTS_MD".equals(docKind) || "AGENTS.md".equalsIgnoreCase(title))) {
            nodeId = workspaceNodeService.listOrBootstrap(projectId).stream()
                    .filter(n -> n.getNodeType() == WorkspaceNode.NodeType.DOCUMENT
                            && ("AGENTS.md".equalsIgnoreCase(n.getTitle())
                            || (n.getContentJson() != null && n.getContentJson().contains("AGENTS_MD"))))
                    .map(WorkspaceNode::getId).findFirst().orElse(null);
        }

        // 未指定父目录时，默认放进「文档与规范」分组
        if (nodeId == null && parentId == null) {
            parentId = workspaceNodeService.listOrBootstrap(projectId).stream()
                    .filter(n -> n.getNodeType() == WorkspaceNode.NodeType.GROUP
                            && n.getScopeCategory() == WorkspaceNode.ScopeCategory.DOC)
                    .map(WorkspaceNode::getId).findFirst().orElse(null);
        }

        String contentJson = toJson(Map.of("docKind", docKind, "markdown", markdown));
        WorkspaceNode saved;
        if (nodeId != null) {
            WorkspaceNodeController.UpdateNodeRequest upd = new WorkspaceNodeController.UpdateNodeRequest();
            if (!rawTitle.isEmpty()) upd.setTitle(rawTitle);
            upd.setContentJson(contentJson);
            saved = workspaceNodeService.updateNode(projectId, nodeId, upd);
        } else {
            WorkspaceNodeController.CreateNodeRequest req = new WorkspaceNodeController.CreateNodeRequest();
            req.setParentId(parentId);
            req.setNodeType(WorkspaceNode.NodeType.DOCUMENT);
            req.setScopeCategory(WorkspaceNode.ScopeCategory.DOC);
            req.setMediaKind(WorkspaceNode.MediaKind.NONE);
            req.setTitle(title);
            req.setDescription(markdown.length() > 80 ? markdown.substring(0, 80) + "..." : markdown);
            req.setContentJson(contentJson);
            saved = workspaceNodeService.createNode(projectId, req);
        }

        return ToolOutcome.ok(toJson(Map.of(
                "ok", true,
                "action", nodeId != null ? "updated" : "created",
                "node_id", saved.getId(),
                "title", saved.getTitle()
        )), true);
    }

    private ToolOutcome execUpsertAsset(Long projectId, JsonNode args) {
        String rawTitle = args.hasNonNull("title") ? args.path("title").asText("").trim() : "";
        String title = rawTitle.isEmpty() ? "新素材" : rawTitle;
        Long nodeId = args.hasNonNull("node_id") && args.get("node_id").asLong(0) > 0
                ? args.get("node_id").asLong() : null;
        Long parentId = args.hasNonNull("parent_id") && args.get("parent_id").asLong(0) > 0
                ? args.get("parent_id").asLong() : null;
        String desc = args.has("description") ? args.path("description").asText("") : null;
        String prompt = args.has("prompt") ? args.path("prompt").asText("").trim() : "";
        WorkspaceNode.MediaKind mediaKind = parseMediaKind(args.path("media_kind").asText("IMAGE"));

        WorkspaceNode saved;
        if (nodeId != null) {
            WorkspaceNodeController.UpdateNodeRequest upd = new WorkspaceNodeController.UpdateNodeRequest();
            // 仅在显式传入非空 title 时才改名，防止只更新 prompt 时把原节点名称误覆盖成“新素材”
            if (!rawTitle.isEmpty()) upd.setTitle(rawTitle);
            if (desc != null) upd.setDescription(desc);
            if (parentId != null) upd.setParentId(parentId);
            if (args.hasNonNull("media_kind")) upd.setMediaKind(mediaKind);
            if (!prompt.isBlank()) {
                WorkspaceNode existing = workspaceNodeService.listOrBootstrap(projectId).stream()
                        .filter(n -> n.getId().equals(nodeId)).findFirst().orElse(null);
                List<Map<String, Object>> recipes = existing != null ? parseMapList(existing.getRecipesJson()) : new ArrayList<>();
                recipes.add(0, buildRecipeMap(recipes.size() + 1, prompt, mediaKind == WorkspaceNode.MediaKind.VIDEO ? "video" : "image"));
                upd.setRecipesJson(toJson(recipes));
            }
            saved = workspaceNodeService.updateNode(projectId, nodeId, upd);
        } else {
            WorkspaceNodeController.CreateNodeRequest req = new WorkspaceNodeController.CreateNodeRequest();
            req.setParentId(parentId);
            req.setNodeType(WorkspaceNode.NodeType.GROUP);
            if (args.hasNonNull("scope_category")) {
                req.setScopeCategory(parseScope(args.path("scope_category").asText("MEDIA")));
            }
            req.setMediaKind(WorkspaceNode.MediaKind.NONE);
            req.setTitle(title);
            req.setDescription(desc != null ? desc : "");
            if (!prompt.isBlank()) {
                req.setRecipesJson(toJson(List.of(buildRecipeMap(1, prompt, mediaKind == WorkspaceNode.MediaKind.VIDEO ? "video" : "image"))));
            }
            saved = workspaceNodeService.createNode(projectId, req);
        }

        return ToolOutcome.ok(toJson(Map.of(
                "ok", true,
                "action", nodeId != null ? "updated" : "created",
                "node_id", saved.getId(),
                "title", saved.getTitle()
        )), true);
    }

    private ToolOutcome execBatchCreateShots(Long projectId, JsonNode args) {
        long seqId = args.path("sequence_id").asLong(0);
        JsonNode shotsArr = args.path("shots");
        if (seqId <= 0 || !shotsArr.isArray() || shotsArr.isEmpty()) {
            return ToolOutcome.ok(toJson(Map.of("error", "需要有效的 sequence_id 和非空 shots 数组")), false);
        }

        List<Map<String, Object>> createdList = new ArrayList<>();
        int idx = 1;
        for (JsonNode s : shotsArr) {
            String title = s.path("title").asText(String.format("%02d 分镜", idx)).trim();
            String desc = s.path("description").asText("");
            String prompt = s.path("prompt").asText("").trim();
            int durSec = Math.max(2, Math.min(30, s.path("duration_sec").asInt(5)));
            WorkspaceNode.MediaKind mk = parseMediaKind(s.path("media_kind").asText("IMAGE"));

            WorkspaceNodeController.CreateNodeRequest req = new WorkspaceNodeController.CreateNodeRequest();
            req.setParentId(seqId);
            req.setNodeType(WorkspaceNode.NodeType.GROUP);
            req.setScopeCategory(WorkspaceNode.ScopeCategory.STORYBOARD);
            req.setMediaKind(WorkspaceNode.MediaKind.NONE);
            req.setTitle(title);
            req.setDescription(desc);
            req.setContentJson(toJson(Map.of("shotCode", String.format("%02d", idx), "durationSec", durSec)));
            if (!prompt.isBlank()) {
                req.setRecipesJson(toJson(List.of(buildRecipeMap(1, prompt, mk == WorkspaceNode.MediaKind.VIDEO ? "video" : "image"))));
            }
            WorkspaceNode node = workspaceNodeService.createNode(projectId, req);
            createdList.add(Map.of("node_id", node.getId(), "title", node.getTitle()));
            idx++;
        }

        return ToolOutcome.ok(toJson(Map.of(
                "ok", true,
                "sequence_id", seqId,
                "created_count", createdList.size(),
                "shots", createdList
        )), true);
    }

    private ToolOutcome execOrganizeNodes(Long projectId, JsonNode args) {
        JsonNode ops = args.path("operations");
        if (!ops.isArray() || ops.isEmpty()) {
            return ToolOutcome.ok(toJson(Map.of("error", "operations 不能为空")), false);
        }
        int updated = 0;
        for (JsonNode op : ops) {
            long id = op.path("node_id").asLong(0);
            if (id <= 0) continue;
            WorkspaceNodeController.UpdateNodeRequest req = new WorkspaceNodeController.UpdateNodeRequest();
            if (op.hasNonNull("new_parent_id")) req.setParentId(op.get("new_parent_id").asLong());
            if (op.hasNonNull("new_title")) req.setTitle(op.get("new_title").asText());
            if (op.hasNonNull("sort_order")) req.setSortOrder(op.get("sort_order").asInt());
            workspaceNodeService.updateNode(projectId, id, req);
            updated++;
        }
        return ToolOutcome.ok(toJson(Map.of("ok", true, "updated_count", updated)), updated > 0);
    }

    private ToolOutcome execAssembleTimeline(Long projectId, JsonNode args) {
        JsonNode idsNode = args.path("source_node_ids");
        if (!idsNode.isArray() || idsNode.isEmpty()) {
            return ToolOutcome.ok(toJson(Map.of("error", "source_node_ids 不能为空")), false);
        }
        boolean favOnly = args.path("favorite_only").asBoolean(false);
        Long editNodeId = args.hasNonNull("edit_node_id") && args.get("edit_node_id").asLong(0) > 0
                ? args.get("edit_node_id").asLong() : null;

        List<WorkspaceNode> all = workspaceNodeService.listOrBootstrap(projectId);
        Map<Long, WorkspaceNode> byId = all.stream().collect(Collectors.toMap(WorkspaceNode::getId, n -> n, (a, b) -> a));

        WorkspaceNode editNode = editNodeId != null ? byId.get(editNodeId)
                : all.stream().filter(n -> n.getNodeType() == WorkspaceNode.NodeType.EDIT).findFirst().orElse(null);

        if (editNode == null) {
            WorkspaceNodeController.CreateNodeRequest createReq = new WorkspaceNodeController.CreateNodeRequest();
            createReq.setNodeType(WorkspaceNode.NodeType.EDIT);
            createReq.setScopeCategory(WorkspaceNode.ScopeCategory.EDIT);
            createReq.setTitle(args.path("title").asText("Agent 粗剪工程"));
            editNode = workspaceNodeService.createNode(projectId, createReq);
        }

        List<Map<String, Object>> clips = new ArrayList<>();
        double cursor = 0.0;
        for (JsonNode idEl : idsNode) {
            WorkspaceNode src = byId.get(idEl.asLong(0));
            if (src == null) continue;
            Map<String, Object> take = selectBestTake(src, favOnly);
            if (take == null) continue;
            double dur = take.get("durationSec") instanceof Number n ? n.doubleValue() : 5.0;
            if (dur <= 0) dur = 5.0;
            String kind = String.valueOf(take.getOrDefault("kind", "VIDEO"));
            Map<String, Object> clip = new LinkedHashMap<>();
            clip.put("id", "clip-" + UUID.randomUUID().toString().substring(0, 8));
            clip.put("nodeId", src.getId());
            clip.put("takeId", take.get("id"));
            clip.put("title", src.getTitle());
            clip.put("fileRef", take.get("fileRef"));
            clip.put("url", take.get("url"));
            clip.put("kind", kind);
            clip.put("startSec", cursor);
            clip.put("durationSec", dur);
            clip.put("trimIn", 0.0);
            clip.put("trimOut", dur);
            clip.put("volume", 1.0);
            clips.add(clip);
            cursor += dur;
        }

        Map<String, Object> timeline = Map.of(
                "aspectRatio", "16:9",
                "fps", 24,
                "tracks", List.of(
                        Map.of("id", "track-v1", "type", "VIDEO", "name", "主视频轨", "muted", false, "hidden", false, "clips", clips),
                        Map.of("id", "track-a1", "type", "AUDIO", "name", "配音轨", "muted", false, "hidden", false, "clips", List.of()),
                        Map.of("id", "track-a2", "type", "AUDIO", "name", "背景音乐", "muted", false, "hidden", false, "clips", List.of()),
                        Map.of("id", "track-s1", "type", "SUBTITLE", "name", "字幕轨", "muted", false, "hidden", false, "clips", List.of())
                )
        );
        WorkspaceNodeController.UpdateNodeRequest upd = new WorkspaceNodeController.UpdateNodeRequest();
        upd.setContentJson(toJson(timeline));
        workspaceNodeService.updateNode(projectId, editNode.getId(), upd);

        return ToolOutcome.ok(toJson(Map.of(
                "ok", true,
                "edit_node_id", editNode.getId(),
                "clips_count", clips.size(),
                "total_duration_sec", cursor
        )), true);
    }

    /* ==================== C. 异步媒体生成（含模型路由 + 报价 + 权限审批闸门） ==================== */

    private ToolOutcome execGenerateMedia(AgentSession session, AgentRun run, AgentLlmClient.ToolCall call,
                                          String mediaType, JsonNode args) {
        JsonNode tasksNode = args.path("tasks");
        if (!tasksNode.isArray() || tasksNode.isEmpty()) {
            return ToolOutcome.ok(toJson(Map.of("error", "tasks 不能为空")), false);
        }

        List<WorkspaceNode> allNodes = workspaceNodeService.listOrBootstrap(session.getProjectId());
        Map<Long, WorkspaceNode> byId = allNodes.stream().collect(Collectors.toMap(WorkspaceNode::getId, n -> n, (a, b) -> a));

        List<Map<String, Object>> normalizedTasks = new ArrayList<>();
        int totalEstimatedCredits = 0;

        for (int i = 0; i < tasksNode.size(); i++) {
            JsonNode t = tasksNode.get(i);
            long targetNodeId = t.path("target_node_id").asLong(0);
            WorkspaceNode targetNode = byId.get(targetNodeId);
            if (targetNode == null) {
                return ToolOutcome.ok(toJson(Map.of("error", "任务 #" + (i + 1) + " 指向不存在的节点 target_node_id=" + targetNodeId)), false);
            }
            String prompt = t.path("prompt").asText("").trim();
            if (prompt.isBlank()) {
                return ToolOutcome.ok(toJson(Map.of("error", "任务 #" + (i + 1) + " 的 prompt 不能为空")), false);
            }

            // 映射模型 ID 到本平台真实可用模型
            String requestedModel = t.path("model").asText("").trim();
            String resolvedModel = resolvePlatformModel(mediaType, requestedModel);

            // 解析参考图来源节点 -> 真实 fileRef
            List<String> refFileRefs = new ArrayList<>();
            List<String> refNodeTitles = new ArrayList<>();
            if (t.has("reference_node_ids") && t.get("reference_node_ids").isArray()) {
                for (JsonNode rn : t.get("reference_node_ids")) {
                    WorkspaceNode refNode = byId.get(rn.asLong(0));
                    if (refNode != null) {
                        Map<String, Object> take = selectBestTake(refNode, false);
                        if (take != null && take.get("fileRef") != null && !String.valueOf(take.get("fileRef")).isBlank()) {
                            refFileRefs.add(String.valueOf(take.get("fileRef")));
                            refNodeTitles.add(refNode.getTitle());
                        }
                    }
                }
            }
            // 解析用户已确认「直接作为参考」的视觉参考图 fileRef（仅允许本项目或公共图库路径）
            if (t.has("reference_file_refs") && t.get("reference_file_refs").isArray()) {
                JsonNode refLabelsNode = t.get("reference_labels");
                int rIdx = 0;
                for (JsonNode rf : t.get("reference_file_refs")) {
                    String f = rf.asText("").trim();
                    if (f.isBlank()) {
                        rIdx++;
                        continue;
                    }
                    boolean allowedScope = f.startsWith("project/" + session.getProjectId() + "/")
                            || f.startsWith("library/");
                    if (allowedScope && !refFileRefs.contains(f) && assetStorage.exists(f)) {
                        refFileRefs.add(f);
                        String label = (refLabelsNode != null && refLabelsNode.isArray() && rIdx < refLabelsNode.size())
                                ? refLabelsNode.get(rIdx).asText("").trim() : "";
                        refNodeTitles.add(label.isBlank() ? ("视觉参考 #" + (rIdx + 1)) : label);
                    }
                    rIdx++;
                }
            }
            // 生视频未显式传参考图时，若目标节点本身已有首帧图，自动带上
            if ("VIDEO".equals(mediaType) && refFileRefs.isEmpty()) {
                Map<String, Object> ownImage = selectBestImageTake(targetNode);
                if (ownImage != null && ownImage.get("fileRef") != null) {
                    refFileRefs.add(String.valueOf(ownImage.get("fileRef")));
                    refNodeTitles.add(targetNode.getTitle() + "(首帧)");
                }
            }

            String aspectRatio = t.path("aspect_ratio").asText("16:9");
            String resolution = "IMAGE".equals(mediaType)
                    ? t.path("resolution").asText("1K")
                    : t.path("resolution").asText("768P");
            int count = "IMAGE".equals(mediaType) ? Math.max(1, Math.min(4, t.path("count").asInt(1))) : 1;
            int durationSec = "VIDEO".equals(mediaType) ? Math.max(4, Math.min(10, t.path("duration_sec").asInt(5))) : 0;
            String mode = t.path("mode").asText(refFileRefs.isEmpty() ? "text" : "reference");

            int credits;
            if ("IMAGE".equals(mediaType)) {
                TokenPricing.Quote q = tokenPricing.quoteImage(resolvedModel, resolution, refFileRefs.size());
                credits = q.tokens() * count;
            } else {
                TokenPricing.Quote q = tokenPricing.quoteVideo(resolution, durationSec, 1);
                credits = q.tokens();
            }
            totalEstimatedCredits += credits;

            Map<String, Object> item = new LinkedHashMap<>();
            item.put("itemId", "item-" + (i + 1));
            item.put("mediaType", mediaType);
            item.put("targetNodeId", targetNodeId);
            item.put("targetNodeTitle", targetNode.getTitle());
            item.put("prompt", prompt);
            item.put("model", resolvedModel);
            item.put("aspectRatio", aspectRatio);
            item.put("resolution", resolution);
            item.put("count", count);
            item.put("durationSec", durationSec);
            item.put("mode", mode);
            item.put("referenceFileRefs", refFileRefs);
            item.put("referenceTitles", refNodeTitles);
            item.put("estimatedCredits", credits);
            normalizedTasks.add(item);
        }

        // 检查权限模式：是否需要拦截弹出审批卡
        boolean needsApproval = shouldRequireApproval(session, mediaType, totalEstimatedCredits);
        Map<String, Object> proposal = new LinkedHashMap<>();
        proposal.put("cardType", "approval");
        proposal.put("toolCallId", call.id());
        proposal.put("toolName", call.name());
        proposal.put("mediaType", mediaType);
        proposal.put("totalCredits", totalEstimatedCredits);
        proposal.put("items", normalizedTasks);
        proposal.put("status", "PENDING");

        if (needsApproval) {
            return ToolOutcome.needApproval(proposal);
        }

        // 直接放行：立即投递异步生成任务
        Map<String, Object> batchPayload = dispatchGenerationBatch(session, run, call.id(), call.name(), normalizedTasks);
        return ToolOutcome.dispatchedJobs(batchPayload);
    }

    /**
     * 实际投递一批异步生图/生视频任务（用于自动放行或用户点击「批准执行」后调用）
     */
    @SuppressWarnings("unchecked")
    public Map<String, Object> dispatchGenerationBatch(
            AgentSession session,
            AgentRun run,
            String toolCallId,
            String toolName,
            List<Map<String, Object>> approvedItems
    ) {
        List<Map<String, Object>> jobRecords = new ArrayList<>();
        List<Long> jobIds = new ArrayList<>();

        for (Map<String, Object> item : approvedItems) {
            String mediaType = String.valueOf(item.getOrDefault("mediaType", "IMAGE"));
            long targetNodeId = ((Number) item.get("targetNodeId")).longValue();
            String targetTitle = String.valueOf(item.getOrDefault("targetNodeTitle", "节点#" + targetNodeId));
            String prompt = String.valueOf(item.getOrDefault("prompt", ""));
            String model = resolvePlatformModel(mediaType, String.valueOf(item.getOrDefault("model", "")));
            String aspectRatio = String.valueOf(item.getOrDefault("aspectRatio", "16:9"));
            String resolution = String.valueOf(item.getOrDefault("resolution", "IMAGE".equals(mediaType) ? "1K" : "768P"));
            int count = item.get("count") instanceof Number n ? n.intValue() : 1;
            int durationSec = item.get("durationSec") instanceof Number n ? n.intValue() : 5;
            String mode = String.valueOf(item.getOrDefault("mode", "reference"));
            List<String> refFileRefs = item.get("referenceFileRefs") instanceof List<?> l
                    ? l.stream().map(String::valueOf).toList() : List.of();
            List<String> refTitles = item.get("referenceTitles") instanceof List<?> l
                    ? l.stream().map(String::valueOf).toList() : List.of();

            String takeId = "agent-" + UUID.randomUUID().toString().substring(0, 10);
            JobType jobType = "VIDEO".equals(mediaType)
                    ? JobType.WORKSPACE_GENERATE_VIDEO
                    : JobType.WORKSPACE_GENERATE_IMAGE;

            Map<String, Object> jobInput = new LinkedHashMap<>();
            jobInput.put("projectId", session.getProjectId());
            jobInput.put("workspaceNodeId", targetNodeId);
            jobInput.put("agentRunId", run.getId());
            jobInput.put("sessionId", session.getId());
            jobInput.put("takeId", takeId);
            jobInput.put("prompt", prompt);
            jobInput.put("model", model);
            jobInput.put("aspectRatio", aspectRatio);
            jobInput.put("resolution", resolution);
            jobInput.put("count", count);
            jobInput.put("durationSec", durationSec);
            jobInput.put("mode", mode);
            jobInput.put("referenceFileRefs", refFileRefs);
            if (!refTitles.isEmpty()) {
                jobInput.put("referenceLabels", refTitles);
            }

            GenerationJob job = GenerationJob.builder()
                    .userId(session.getUserId())
                    .type(jobType)
                    .targetType("WORKSPACE_NODE")
                    .targetId(targetNodeId)
                    .status(JobStatus.PENDING)
                    .modelId(model)
                    .input(toJson(jobInput))
                    .build();

            GenerationJob savedJob = jobSubmissionGuard.checkAndSubmit(job, () ->
                    sqliteBusyRetry.execute("agent.submit-job", () ->
                            transactionTemplate.execute(s -> jobRepository.save(job))));

            // 立刻往目标工作台节点插入 GENERATING 占位版本，让用户在画布/列表秒看正在生成
            Map<String, Object> placeholderTake = new LinkedHashMap<>();
            placeholderTake.put("id", takeId);
            placeholderTake.put("kind", mediaType);
            placeholderTake.put("fileRef", "");
            placeholderTake.put("url", "");
            placeholderTake.put("name", "AI " + ("VIDEO".equals(mediaType) ? "视频" : "画面"));
            placeholderTake.put("status", "GENERATING");
            placeholderTake.put("jobId", savedJob.getId());
            placeholderTake.put("prompt", prompt);
            placeholderTake.put("model", model);
            placeholderTake.put("aspectRatio", aspectRatio);
            placeholderTake.put("resolution", resolution);
            if ("VIDEO".equals(mediaType)) placeholderTake.put("durationSec", durationSec);
            placeholderTake.put("refFileRefs", refFileRefs);
            placeholderTake.put("createdAt", LocalDateTime.now().format(ISO_FMT));

            Map<String, Object> recipe = new LinkedHashMap<>();
            recipe.put("prompt", prompt);
            recipe.put("model", model);
            recipe.put("aspectRatio", aspectRatio);
            recipe.put("resolution", resolution);
            if ("VIDEO".equals(mediaType)) recipe.put("durationSec", durationSec);
            recipe.put("mode", mediaType.toLowerCase(Locale.ROOT));
            recipe.put("refFileRefs", refFileRefs);
            recipe.put("createdAt", LocalDateTime.now().format(ISO_FMT));

            workspaceNodeService.appendPlaceholderTake(session.getProjectId(), targetNodeId, placeholderTake, recipe);

            jobIds.add(savedJob.getId());
            Map<String, Object> rec = new LinkedHashMap<>();
            rec.put("jobId", savedJob.getId());
            rec.put("workspaceNodeId", targetNodeId);
            rec.put("nodeTitle", targetTitle);
            rec.put("takeId", takeId);
            rec.put("mediaType", mediaType);
            rec.put("model", model);
            rec.put("status", "PENDING");
            rec.put("url", "");
            rec.put("error", "");
            jobRecords.add(rec);
        }

        Map<String, Object> batch = new LinkedHashMap<>();
        batch.put("cardType", "job_batch");
        batch.put("toolCallId", toolCallId);
        batch.put("toolName", toolName);
        batch.put("jobIds", jobIds);
        batch.put("jobs", jobRecords);
        batch.put("total", jobRecords.size());
        batch.put("completed", 0);
        batch.put("failed", 0);
        return batch;
    }

    /* ==================== C2. 审批阶段的参数覆盖与重新计价 ==================== */

    private static final Set<String> ALLOWED_ASPECT_RATIOS = Set.of("16:9", "9:16", "1:1", "4:3", "3:4");
    private static final Set<String> ALLOWED_IMAGE_RESOLUTIONS = Set.of("1K", "2K");
    private static final Set<String> ALLOWED_VIDEO_RESOLUTIONS = Set.of("480P", "768P", "1080P", "2K", "4K");
    public static final int MIN_VIDEO_SECONDS = 4;
    public static final int MAX_VIDEO_SECONDS = 10;
    public static final int MAX_IMAGE_COUNT = 4;

    /**
     * 应用用户在审批卡里做的参数覆盖（提示词 / 模型 / 画幅 / 清晰度 / 时长 / 数量）。
     * 非法值一律忽略并保留 Agent 原值，避免用户误改导致任务失败；
     * 随后按最终参数重新计价（模型或档位变化会改变积分），返回本批总积分。
     */
    public int applyItemOverridesAndReprice(List<Map<String, Object>> items,
                                            Map<String, Map<String, Object>> overrides) {
        int total = 0;
        for (Map<String, Object> item : items) {
            String itemId = String.valueOf(item.get("itemId"));
            Map<String, Object> ov = overrides != null ? overrides.get(itemId) : null;
            String mediaType = String.valueOf(item.getOrDefault("mediaType", "IMAGE"));
            boolean video = "VIDEO".equalsIgnoreCase(mediaType);

            if (ov != null) {
                if (ov.get("prompt") instanceof String s && !s.isBlank()) {
                    item.put("prompt", s.trim());
                }
                if (ov.get("model") instanceof String s && !s.isBlank()) {
                    item.put("model", resolvePlatformModel(mediaType, s.trim()));
                }
                if (ov.get("aspectRatio") instanceof String s
                        && ALLOWED_ASPECT_RATIOS.contains(s.trim().toUpperCase(Locale.ROOT))) {
                    item.put("aspectRatio", s.trim().toUpperCase(Locale.ROOT));
                }
                if (ov.get("resolution") instanceof String s) {
                    String norm = s.trim().toUpperCase(Locale.ROOT);
                    Set<String> allowed = video ? ALLOWED_VIDEO_RESOLUTIONS : ALLOWED_IMAGE_RESOLUTIONS;
                    if (allowed.contains(norm)) {
                        item.put("resolution", norm);
                    }
                }
                if (video && ov.get("durationSec") instanceof Number n) {
                    item.put("durationSec", Math.max(MIN_VIDEO_SECONDS, Math.min(MAX_VIDEO_SECONDS, n.intValue())));
                }
                if (!video && ov.get("count") instanceof Number n) {
                    item.put("count", Math.max(1, Math.min(MAX_IMAGE_COUNT, n.intValue())));
                }
            }

            String prompt = String.valueOf(item.getOrDefault("prompt", "")).trim();
            if (prompt.isBlank()) {
                throw new BusinessException("INVALID_PROMPT", "生成提示词不能为空，请补充描述后再批准");
            }
            item.put("prompt", prompt);

            String model = resolvePlatformModel(mediaType, String.valueOf(item.getOrDefault("model", "")));
            item.put("model", model);

            String resolution = String.valueOf(item.getOrDefault("resolution", video ? "768P" : "1K"))
                    .trim().toUpperCase(Locale.ROOT);
            int count = item.get("count") instanceof Number n ? n.intValue() : 1;
            count = video ? 1 : Math.max(1, Math.min(MAX_IMAGE_COUNT, count));
            item.put("count", count);

            int durationSec = item.get("durationSec") instanceof Number n ? n.intValue() : 5;
            durationSec = video ? Math.max(MIN_VIDEO_SECONDS, Math.min(MAX_VIDEO_SECONDS, durationSec)) : 0;
            item.put("durationSec", durationSec);

            int refCount = item.get("referenceFileRefs") instanceof List<?> l ? l.size() : 0;
            int credits = video
                    ? tokenPricing.quoteVideo(resolution, durationSec, 1).tokens()
                    : tokenPricing.quoteImage(model, resolution, refCount).tokens() * count;
            item.put("estimatedCredits", credits);
            total += credits;
        }
        return total;
    }

    /* ==================== D. 人机交互与计划 ==================== */

    private ToolOutcome execAskUserChoices(AgentLlmClient.ToolCall call, JsonNode args) {
        String title = args.path("title").asText("请确认以下细节").trim();
        JsonNode qArr = args.path("questions");
        if (!qArr.isArray() || qArr.isEmpty()) {
            return ToolOutcome.ok(toJson(Map.of("error", "questions 不能为空")), false);
        }
        List<Map<String, Object>> questions = new ArrayList<>();
        int idx = 1;
        for (JsonNode q : qArr) {
            List<String> opts = new ArrayList<>();
            if (q.has("options") && q.get("options").isArray()) {
                for (JsonNode o : q.get("options")) {
                    if (!o.asText("").isBlank()) opts.add(o.asText().trim());
                }
            }
            if (opts.isEmpty()) continue;
            Map<String, Object> qm = new LinkedHashMap<>();
            qm.put("id", q.path("id").asText("q" + idx));
            qm.put("question", q.path("question").asText("请选择"));
            qm.put("multiSelect", q.path("multi_select").asBoolean(false));
            qm.put("allowCustom", q.path("allow_custom").asBoolean(true));
            qm.put("options", opts);
            questions.add(qm);
            idx++;
        }
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("cardType", "ask_user");
        payload.put("toolCallId", call.id());
        payload.put("title", title);
        payload.put("questions", questions);
        payload.put("status", "PENDING");
        return ToolOutcome.needUserInput(payload);
    }

    private ToolOutcome execUpdatePlan(JsonNode args) {
        JsonNode stepsNode = args.path("steps");
        if (!stepsNode.isArray()) {
            return ToolOutcome.ok(toJson(Map.of("error", "steps 必须是数组")), false);
        }
        List<Map<String, Object>> steps = new ArrayList<>();
        int i = 1;
        for (JsonNode s : stepsNode) {
            steps.add(Map.of(
                    "id", s.path("id").asText(String.valueOf(i++)),
                    "title", s.path("title").asText("阶段"),
                    "status", s.path("status").asText("pending")
            ));
        }
        return ToolOutcome.planUpdated(toJson(Map.of("ok", true, "steps_count", steps.size())), steps);
    }

    private ToolOutcome execProposeVisualReferences(Long projectId, AgentLlmClient.ToolCall call, JsonNode args) {
        String dimension = args.path("dimension").asText("视觉风格").trim();
        String title = args.path("title").asText("").trim();
        if (title.isBlank()) {
            title = "视觉参考确认 · " + dimension;
        }
        String stepHint = args.path("step_hint").asText("").trim();
        String question = args.path("question").asText("请选择最贴近你想象的视觉参考方向（不消耗积分）：").trim();
        String aspectHint = args.path("aspect_hint").asText("landscape").trim().toLowerCase(Locale.ROOT);
        if (!Set.of("portrait", "landscape", "square").contains(aspectHint)) {
            aspectHint = "landscape";
        }
        String defaultUsageMode = args.path("default_usage_mode").asText("EXTRACT_FEATURES").trim().toUpperCase(Locale.ROOT);
        if (!"DIRECT_REFERENCE".equals(defaultUsageMode)) {
            defaultUsageMode = "EXTRACT_FEATURES";
        }

        JsonNode dirsNode = args.path("directions");
        if (!dirsNode.isArray() || dirsNode.isEmpty()) {
            return ToolOutcome.ok(toJson(Map.of("error", "directions 不能为空，请提供 2-4 个有区分度的视觉方向")), false);
        }

        List<VisualReferenceSearchService.DirectionInput> dirs = new ArrayList<>();
        int idx = 1;
        for (JsonNode d : dirsNode) {
            if (dirs.size() >= 4) break;
            String label = d.path("label").asText("").trim();
            String summary = d.path("summary").asText("").trim();
            String query = d.path("search_query").asText("").trim();
            String fallbackZh = d.path("fallback_query_zh").asText("").trim();
            if (label.isBlank() && query.isBlank()) continue;
            if (label.isBlank()) label = "方向 " + idx;
            if (query.isBlank()) query = label;
            List<String> tags = new ArrayList<>();
            if (d.has("visual_tags") && d.get("visual_tags").isArray()) {
                for (JsonNode t : d.get("visual_tags")) {
                    String s = t.asText("").trim();
                    if (!s.isBlank()) tags.add(s);
                }
            }
            dirs.add(new VisualReferenceSearchService.DirectionInput("dir-" + idx, label, summary, query, tags, fallbackZh));
            idx++;
        }
        if (dirs.isEmpty()) {
            return ToolOutcome.ok(toJson(Map.of("error", "directions 缺少有效的 label 或 search_query")), false);
        }

        boolean progressiveDraft = visualReferenceSearchService.isDraftMode();
        List<Map<String, Object>> options = progressiveDraft
                ? visualReferenceSearchService.buildPendingDraftOptions(dirs)
                : visualReferenceSearchService.searchForDirections(projectId, dirs, aspectHint, 0, Set.of());

        List<String> seenUrls = new ArrayList<>();
        for (Map<String, Object> opt : options) {
            String orig = String.valueOf(opt.getOrDefault("originalUrl", ""));
            String ref = String.valueOf(opt.getOrDefault("fileRef", ""));
            if (!orig.isBlank()) seenUrls.add(orig);
            else if (!ref.isBlank()) seenUrls.add(ref);
        }

        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("cardType", "visual_choice");
        payload.put("toolCallId", call.id());
        payload.put("toolName", "propose_visual_references");
        payload.put("dimension", dimension);
        payload.put("title", title);
        if (!stepHint.isBlank()) payload.put("stepHint", stepHint);
        payload.put("question", question);
        payload.put("aspectHint", aspectHint);
        payload.put("defaultUsageMode", defaultUsageMode);
        payload.put("page", 0);
        payload.put("options", options);
        payload.put("seenUrls", seenUrls);
        payload.put("progressiveDraft", progressiveDraft);
        payload.put("status", "PENDING");
        return ToolOutcome.needUserInput(payload);
    }

    /* ==================== 内部辅助 ==================== */

    private boolean shouldRequireApproval(AgentSession session, String mediaType, int totalCredits) {
        AgentSession.PermissionMode mode = session.getPermissionMode() != null
                ? session.getPermissionMode() : AgentSession.PermissionMode.ASK_BEFORE_GEN;
        return switch (mode) {
            case AUTO -> false;
            case ASK_BEFORE_GEN -> true;
            case ASK_HIGH_COST -> "VIDEO".equals(mediaType) || totalCredits > HIGH_COST_AUTO_THRESHOLD;
            case CUSTOM -> {
                try {
                    if (session.getCustomPermsJson() != null && !session.getCustomPermsJson().isBlank()) {
                        JsonNode c = objectMapper.readTree(session.getCustomPermsJson());
                        if ("IMAGE".equals(mediaType)) yield !c.path("allowImage").asBoolean(false);
                        if ("VIDEO".equals(mediaType)) yield !c.path("allowVideo").asBoolean(false);
                    }
                } catch (Exception ignored) {}
                yield true;
            }
        };
    }

    private String resolvePlatformModel(String mediaType, String requested) {
        List<PlatformModelCatalog.PlatformModel> enabled = modelCatalog.all().stream()
                .filter(m -> mediaType.equalsIgnoreCase(m.modality()))
                .toList();
        if (requested != null && !requested.isBlank()) {
            for (PlatformModelCatalog.PlatformModel m : enabled) {
                if (m.id().equalsIgnoreCase(requested) || m.name().equalsIgnoreCase(requested)) {
                    return m.id();
                }
            }
            // 模糊匹配（例如 skill 写了 Seedance 2.5 -> 映射到本平台 Seedance 2.0）
            String low = requested.toLowerCase(Locale.ROOT);
            for (PlatformModelCatalog.PlatformModel m : enabled) {
                if ((low.contains("seedance") && m.id().toLowerCase(Locale.ROOT).contains("seedance"))
                        || (low.contains("seedream") && m.id().toLowerCase(Locale.ROOT).contains("seedream"))
                        || (low.contains("qwen") && m.id().toLowerCase(Locale.ROOT).contains("qwen"))
                        || (low.contains("minimax") && m.id().toLowerCase(Locale.ROOT).contains("minimax"))
                        || (low.contains("wan") && m.id().toLowerCase(Locale.ROOT).contains("wan"))) {
                    return m.id();
                }
            }
        }
        // 优先回退到已配置好的优云智算 Qwen-Image / MiniMax-H3
        if ("IMAGE".equalsIgnoreCase(mediaType)) {
            for (PlatformModelCatalog.PlatformModel m : enabled) {
                if ("qwen-image".equalsIgnoreCase(m.id())) return m.id();
            }
            return enabled.isEmpty() ? "qwen-image" : enabled.get(0).id();
        }
        for (PlatformModelCatalog.PlatformModel m : enabled) {
            if ("MiniMax-H3".equalsIgnoreCase(m.id())) return m.id();
        }
        return enabled.isEmpty() ? "MiniMax-H3" : enabled.get(0).id();
    }

    private Map<String, Object> selectBestTake(WorkspaceNode node, boolean favoriteOnly) {
        List<Map<String, Object>> takes = parseMapList(node.getTakesJson());
        if (takes.isEmpty()) return null;
        if (node.getFavoriteTakeId() != null && !node.getFavoriteTakeId().isBlank()) {
            for (Map<String, Object> t : takes) {
                if (node.getFavoriteTakeId().equals(String.valueOf(t.get("id")))
                        && "READY".equalsIgnoreCase(String.valueOf(t.get("status")))) {
                    return t;
                }
            }
        }
        if (favoriteOnly) return null;
        for (Map<String, Object> t : takes) {
            if ("READY".equalsIgnoreCase(String.valueOf(t.get("status")))
                    && t.get("fileRef") != null && !String.valueOf(t.get("fileRef")).isBlank()) {
                return t;
            }
        }
        return null;
    }

    private Map<String, Object> selectBestImageTake(WorkspaceNode node) {
        List<Map<String, Object>> takes = parseMapList(node.getTakesJson());
        for (Map<String, Object> t : takes) {
            if ("IMAGE".equalsIgnoreCase(String.valueOf(t.get("kind")))
                    && "READY".equalsIgnoreCase(String.valueOf(t.get("status")))
                    && t.get("fileRef") != null && !String.valueOf(t.get("fileRef")).isBlank()) {
                return t;
            }
        }
        return null;
    }

    private Map<String, Object> buildRecipeMap(int ver, String prompt, String mode) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("version", ver);
        m.put("label", "V" + ver + " 导演配方");
        m.put("prompt", prompt);
        m.put("model", "video".equals(mode) ? resolvePlatformModel("VIDEO", "") : resolvePlatformModel("IMAGE", ""));
        m.put("aspectRatio", "16:9");
        m.put("resolution", "video".equals(mode) ? "768P" : "1K");
        m.put("mode", mode);
        m.put("refFileRefs", List.of());
        m.put("createdAt", LocalDateTime.now().format(ISO_FMT));
        return m;
    }

    private WorkspaceNode.ScopeCategory parseScope(String raw) {
        try { return WorkspaceNode.ScopeCategory.valueOf(raw.trim().toUpperCase(Locale.ROOT)); }
        catch (Exception e) { return WorkspaceNode.ScopeCategory.MEDIA; }
    }

    private WorkspaceNode.MediaKind parseMediaKind(String raw) {
        try { return WorkspaceNode.MediaKind.valueOf(raw.trim().toUpperCase(Locale.ROOT)); }
        catch (Exception e) { return WorkspaceNode.MediaKind.IMAGE; }
    }

    private Object parseJsonSafe(String json) {
        if (json == null || json.isBlank()) return null;
        try { return objectMapper.readValue(json, Object.class); }
        catch (Exception e) { return json; }
    }

    private List<Map<String, Object>> parseMapList(String json) {
        if (json == null || json.isBlank()) return new ArrayList<>();
        try { return objectMapper.readValue(json, new TypeReference<>() {}); }
        catch (Exception e) { return new ArrayList<>(); }
    }

    private String toJson(Object obj) {
        try { return objectMapper.writeValueAsString(obj); }
        catch (Exception e) { return "{}"; }
    }

    /* Schema helpers */
    private static Map<String, Object> fn(String name, String desc, Map<String, Object> params) {
        return Map.of("type", "function", "function", Map.of(
                "name", name, "description", desc, "parameters", params));
    }

    private static Map<String, Object> obj(Map<String, Object> props, List<String> required) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("type", "object");
        m.put("properties", props);
        if (required != null && !required.isEmpty()) m.put("required", required);
        return m;
    }

    private static Map<String, Object> prop(String type, String desc) {
        return Map.of("type", type, "description", desc);
    }

    private static Map<String, Object> propEnum(String type, String desc, List<String> values) {
        return Map.of("type", type, "description", desc, "enum", values);
    }
}
