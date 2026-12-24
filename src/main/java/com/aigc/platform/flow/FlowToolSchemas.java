package com.aigc.platform.flow;

import java.util.*;

/**
 * Flow AI-Native 静态精简正交工具契约（17 工具，100% 静态列表命中百炼 KV Prefix Cache）。
 *
 * 关键设计：
 * 1. 所有入口（warmup / route / routeStream Pass 1 / Repair Pass 2）共享同一份不可变
 *    STATIC_OPENAI_TOOLS 实例，彻底消除按关键词动态增删工具导致的 Prefix Cache 失效与隐藏工具误伤。
 * 2. 去除重复的长枚举数组（tool_id / sub_tool / slot / 长 model 描述统一在 STATIC_SYSTEM_PROMPT 定义一次），
 *    显著压缩输入 token。
 * 3. 可组合原语升级：
 *    - canvas_create_tool_node：支持 count (1-8)、labels[]、sources[]、inputs[{source,slot}]、open_spatial_mask
 *    - canvas_update_node：支持 targets[] 批量修改与 open_panel/open_spatial_mask
 *    - canvas_rewire_input：支持 from_news[] 批量接入
 *    - 新增只读观察工具 canvas_inspect_nodes（支持 ReAct 先读后改）
 */
public final class FlowToolSchemas {

    private FlowToolSchemas() {}

    public record ToolSpec(
            String name,
            String mcpName,
            String riskLevel,
            String description,
            Map<String, Object> parameters
    ) {
        public Map<String, Object> toOpenAiTool() {
            Map<String, Object> fn = new LinkedHashMap<>();
            fn.put("name", name);
            fn.put("description", description);
            fn.put("parameters", parameters);
            Map<String, Object> tool = new LinkedHashMap<>();
            tool.put("type", "function");
            tool.put("function", fn);
            return Collections.unmodifiableMap(tool);
        }

        public Map<String, Object> toManifestEntry() {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("name", name);
            m.put("mcpName", mcpName);
            m.put("riskLevel", riskLevel);
            m.put("description", description);
            m.put("parameters", parameters);
            return m;
        }
    }

    private static final List<ToolSpec> SPECS = List.of(
            // 1. 新建工具/文本节点（支持批量 count、异构 items[] 最多12个、自动成组与多上游直连）
            new ToolSpec(
                    "canvas_create_tool_node",
                    "canvas.create_tool_node",
                    "low",
                    "新建1~12个创作/处理/文本(text.note)节点；同质批量用count，异构多镜头/多变体用items[]+group_label一次单事务成组；支持source/sources+slot或inputs多槽位直连。",
                    obj(ordered(
                            "tool_id", prop("string", "工具类型ID（含 text.note 创建可编辑文本节点）"),
                            "count", prop("integer", "同质数量1-12，默认1"),
                            "items", batchItemArray("异构批量节点数组（最多12项）：[{label,prompt,content,ratio,tool_id,sources}]"),
                            "group_label", prop("string", "可选：为本次新建节点自动成组的分组名"),
                            "sub_tool", prop("string", "process二级工具"),
                            "source", prop("string", "单个上游短号"),
                            "sources", strArray("多个上游短号如[\"#1\",\"#2\"]"),
                            "inputs", inputBindingArray("多槽位连线数组[{source,slot}]"),
                            "slot", prop("string", "上游槽位"),
                            "prompt", prop("string", "提示词"),
                            "content", prop("string", "仅 tool_id=text.note 时的文本正文"),
                            "ratio", prop("string", "画幅比例"),
                            "resolution", prop("string", "分辨率"),
                            "duration_sec", prop("integer", "视频秒数4-15"),
                            "model", prop("string", "精确平台模型ID"),
                            "label", prop("string", "可选：仅用户明确起名或指定主题时填，未命名必须省略，禁止填'新建图像节点'等占位词"),
                            "labels", strArray("可选：批量新建且明确命名时填"),
                            "open_panel", prop("boolean", "是否展开工具面板"),
                            "open_spatial_mask", prop("boolean", "是否打开涂抹蒙版")
                    ), List.of("tool_id"))
            ),
            // 2. 更新单个或多个节点
            new ToolSpec(
                    "canvas_update_node",
                    "canvas.update_node",
                    "low",
                    "修改单个(target)或多个(targets)节点：提示词覆盖/追加/局部替换（改写必须原样保留@引用）、文本正文content、模型、参数、标题、二级工具、展开面板或源节点换料。",
                    obj(ordered(
                            "target", prop("string", "单个节点短号如#1或$FOCUS"),
                            "targets", strArray("批量节点短号数组；全部工具节点传[\"ALL\"]"),
                            "prompt", prop("string", "整体覆盖提示词（必须保留原有@引用）"),
                            "prompt_append", prop("string", "末尾追加提示词"),
                            "prompt_replace_from", prop("string", "局部替换原词"),
                            "prompt_replace_to", prop("string", "局部替换新词（删除传空串）"),
                            "content", prop("string", "更新 TEXT 文本节点正文"),
                            "label", prop("string", "重命名标题"),
                            "ratio", prop("string", "画幅比例"),
                            "resolution", prop("string", "分辨率"),
                            "duration_sec", prop("integer", "视频秒数4-15"),
                            "model", prop("string", "精确平台模型ID"),
                            "sub_tool", prop("string", "process二级工具"),
                            "swap_material_id", prop("string", "源节点换料mN"),
                            "open_panel", prop("boolean", "是否展开工具面板"),
                            "open_spatial_mask", prop("boolean", "是否打开涂抹蒙版")
                    ), List.of())
            ),
            // 3. 声明式连线与引用重组
            new ToolSpec(
                    "canvas_rewire_input",
                    "canvas.rewire_input",
                    "low",
                    "连线/换线/断线/清空前置：target=接收输入的工具节点；多上游分别接不同槽位(如首尾帧)必须传bindings=[{source,slot},...]；replace省略from_old可自动定位。",
                    obj(ordered(
                            "target", prop("string", "目标工具节点短号"),
                            "action", propEnum("动作", List.of("replace", "add", "remove", "clear_all")),
                            "from_old", prop("string", "原上游短号"),
                            "from_new", prop("string", "新上游短号或mN"),
                            "from_news", strArray("仅多上游接同一多输入槽位(如refImage)时用；分别接不同槽位必须用bindings"),
                            "bindings", inputBindingArray("一次将多个上游连入不同槽位，如首尾帧[{source:\"#1\",slot:\"startFrame\"},{source:\"#2\",slot:\"endFrame\"}]"),
                            "slot", prop("string", "目标槽位键名"),
                            "sync_prompt_ref", prop("boolean", "同步@引用，默认true")
                    ), List.of("target", "action"))
            ),
            // 4. 从正式素材库拉取资产
            new ToolSpec(
                    "canvas_add_material_node",
                    "canvas.add_material_node",
                    "low",
                    "拉取[正式素材]mN上画布，可选直连connect_to指定槽位。",
                    obj(ordered(
                            "material_id", prop("string", "素材短号mN"),
                            "connect_to", prop("string", "可选：目标工具节点短号"),
                            "slot", prop("string", "可选：目标槽位键名")
                    ), List.of("material_id"))
            ),
            // 5. 复制 / 实验分支
            new ToolSpec(
                    "canvas_duplicate_node",
                    "canvas.duplicate_node",
                    "low",
                    "复制节点开实验分支，可选继承上游连线并同时改写提示词/模型/参数。",
                    obj(ordered(
                            "target", prop("string", "源节点短号"),
                            "with_incoming_edges", prop("boolean", "是否继承上游线"),
                            "prompt", prop("string", "新提示词"),
                            "label", prop("string", "新标题"),
                            "ratio", prop("string", "画幅比例"),
                            "resolution", prop("string", "分辨率"),
                            "duration_sec", prop("integer", "视频秒数4-15"),
                            "model", prop("string", "精确平台模型ID")
                    ), List.of("target"))
            ),
            // 6. 分组统一管理
            new ToolSpec(
                    "canvas_group_manage",
                    "canvas.group_manage",
                    "low",
                    "分组管理：create新建(node_ids+label)；update改名/增删/折叠；ungroup解散。",
                    obj(ordered(
                            "action", propEnum("动作", List.of("create", "update", "ungroup")),
                            "group", prop("string", "分组短号g1或组名"),
                            "node_ids", strArray("create节点短号"),
                            "add_ids", strArray("update移入节点"),
                            "remove_ids", strArray("update移出节点"),
                            "label", prop("string", "组名"),
                            "collapsed", prop("boolean", "true折叠false展开"),
                            "auto_fit", prop("boolean", "create后聚焦")
                    ), List.of("action"))
            ),
            // 7. 打开/创建并展开平台工具面板
            new ToolSpec(
                    "canvas_open_tool",
                    "canvas.open_tool",
                    "low",
                    "打开或创建图像/视频处理面板、涂抹蒙版(open_spatial_mask=true)、音频工具或剪辑台(edit.timeline)。",
                    obj(ordered(
                            "target", prop("string", "可选：已有节点短号"),
                            "source", prop("string", "可选：新建时接入的上游"),
                            "tool_id", prop("string", "工具类型ID"),
                            "sub_tool", prop("string", "process二级工具"),
                            "open_spatial_mask", prop("boolean", "打开涂抹蒙版"),
                            "label", prop("string", "可选：标题")
                    ), List.of("tool_id"))
            ),
            // 8. 平台画廊检索与灵感参考（零算力，作为草稿素材节点落在画布就近空地）
            new ToolSpec(
                    "canvas_inspiration_board",
                    "canvas.inspiration_board",
                    "low",
                    "按用户模糊想法零成本检索平台画廊作品与运镜/光影案例，作为灵感素材节点铺在画布就近空地：show检索展示/refresh换一批/add_more追加/clear清空。",
                    obj(ordered(
                            "action", propEnum("动作", List.of("show", "refresh", "add_more", "clear")),
                            "theme", prop("string", "主题/风格/运镜/题材关键词"),
                            "count", prop("integer", "数量2-6"),
                            "keep_refs", strArray("保留的编号或短号"),
                            "add_count", prop("integer", "额外增加张数")
                    ), List.of("action"))
            ),
            // 9. 全局跨节点搜索与批量替换对比
            new ToolSpec(
                    "canvas_batch_search_replace",
                    "canvas.batch_search_replace",
                    "low",
                    "跨画布检索定位(find，first_only仅首个)或批量修改并留旧版对照(batch_update_compare)。",
                    obj(ordered(
                            "action", propEnum("动作", List.of("find", "batch_update_compare")),
                            "query", prop("string", "检索关键词"),
                            "first_only", prop("boolean", "仅定位首个"),
                            "target_ids", strArray("显式指定短号"),
                            "prompt_replace_from", prop("string", "替换原词"),
                            "prompt_replace_to", prop("string", "替换新词"),
                            "prompt_append", prop("string", "追加词"),
                            "prompt", prop("string", "覆盖词"),
                            "keep_old_compare", prop("boolean", "保留左侧旧版对照，默认true")
                    ), List.of("action"))
            ),
            // 10. 选中 / 高亮 / 聚焦
            new ToolSpec(
                    "canvas_select_nodes",
                    "canvas.select_nodes",
                    "low",
                    "选中/追加/清空选中节点并聚焦（全选传[\"ALL\"]）。",
                    obj(ordered(
                            "mode", propEnum("模式", List.of("replace", "add", "clear")),
                            "node_ids", strArray("节点短号数组")
                    ), List.of("mode"))
            ),
            // 11. 视口镜头控制与显式并排审看
            new ToolSpec(
                    "canvas_fit_viewport",
                    "canvas.fit_viewport",
                    "low",
                    "镜头控制、显式并排审看与自动整理排版：fit_all/focus/compare(将2~4个已有画面节点全屏并排审看)/zoom_in/zoom_out/reset_zoom/auto_layout。",
                    obj(ordered(
                            "mode", propEnum("动作", List.of("fit_all", "focus", "compare", "zoom_in", "zoom_out", "reset_zoom", "auto_layout")),
                            "target_ids", strArray("focus或compare节点短号"),
                            "group", prop("string", "focus分组短号")
                    ), List.of("mode"))
            ),
            // 12. 只读节点详情观察（ReAct 先读后改）
            new ToolSpec(
                    "canvas_inspect_nodes",
                    "canvas.inspect_nodes",
                    "low",
                    "只读查询指定或全部节点的完整提示词、参数、连线与可用模型/槽位；需要核对长提示词或细节后再操作时先调用。",
                    obj(ordered(
                            "node_ids", strArray("可选：要查看的短号数组；省略或[\"ALL\"]查焦点及主要节点")
                    ), List.of())
            ),
            // 13. 撤销 / 重做
            new ToolSpec(
                    "canvas_undo_redo",
                    "canvas.undo_redo",
                    "low",
                    "撤销或重做画布操作。",
                    obj(ordered(
                            "action", propEnum("操作", List.of("undo", "redo")),
                            "steps", prop("integer", "步数")
                    ), List.of("action"))
            ),
            // 14. 预备运行（安全闸门）
            new ToolSpec(
                    "canvas_prepare_run",
                    "canvas.prepare_run",
                    "high",
                    "准备运行生成任务（不直接扣费，高亮待确认；全部传[\"ALL\"]）。",
                    obj(ordered(
                            "node_ids", strArray("节点短号数组"),
                            "reason", prop("string", "简短说明")
                    ), List.of("node_ids"))
            ),
            // 15. 删除确认（安全闸门）
            new ToolSpec(
                    "canvas_delete_nodes",
                    "canvas.delete_nodes",
                    "high",
                    "请求删除节点或清空画布（传[\"ALL\"]；标红待确认）。",
                    obj(ordered(
                            "node_ids", strArray("节点短号数组")
                    ), List.of("node_ids"))
            ),
            // 16. 字幕反问澄清（支持在画布上铺出纯色色卡素材节点）
            new ToolSpec(
                    "flow_clarify",
                    "flow.clarify",
                    "low",
                    "仅强歧义且上下文无法判断时简短反问并高亮候选；涉及颜色/色调方向时可传 visual_swatches 直接在画布生成对应色卡图像素材节点供审看与连线。",
                    obj(ordered(
                            "question", prop("string", "极简反问<=24字"),
                            "candidate_node_ids", strArray("候选短号数组"),
                            "visual_swatches", swatchArray("可选：2-4个画布色卡素材节点[{label,color_hex}]，如墨绿/薄荷绿/橄榄绿/祖母绿")
                    ), List.of("question"))
            ),
            // 17. 工具箱按需识图
            new ToolSpec(
                    "toolbox_analyze_image_style",
                    "toolbox.analyze_image_style",
                    "toolbox",
                    "【工具箱】仅用户明确询问无标签图片风格/配色/画面内容时调用。",
                    obj(ordered(
                            "target", prop("string", "图片节点短号"),
                            "question", prop("string", "风格或画面问题")
                    ), List.of("target", "question"))
            ),
            // 18. 全局语义检索定位（画布节点 + 项目正式素材 Vault）
            new ToolSpec(
                    "canvas_search_nodes",
                    "canvas.search_nodes",
                    "low",
                    "跨画布与项目正式素材库按关键词/角色名/镜头号/模态检索并雷达高亮聚焦；first_only=true 定位首次出现分镜。",
                    obj(ordered(
                            "query", prop("string", "检索关键词或角色/镜头描述"),
                            "modality", propEnum("可选模态过滤", List.of("ALL", "IMAGE", "VIDEO", "AUDIO", "DOC")),
                            "first_only", prop("boolean", "是否仅聚焦首次出现项"),
                            "pull_from_vault", prop("boolean", "画布未命中但正式素材命中时自动拉上画布，默认true")
                    ), List.of("query"))
            ),
            // 19. 视频播控、时间轴语音打点与摄像头录制上传
            new ToolSpec(
                    "canvas_media_control",
                    "canvas.media_control",
                    "low",
                    "控制焦点视频节点的播放/暂停、时间轴入出点标记(mark_in/mark_out/clear_marks)、成品全屏影院预览(hero_preview)或打开摄像头录制视频素材(open_webcam)。",
                    obj(ordered(
                            "action", propEnum("动作", List.of("play", "pause", "mark_in", "mark_out", "clear_marks", "open_webcam", "hero_preview", "exit_hero_preview")),
                            "target", prop("string", "可选：视频或图片节点短号，默认$FOCUS"),
                            "time_sec", prop("number", "可选：显式指定秒数；省略则取当前播放头位置")
                    ), List.of("action"))
            ),
            // 20. 慢脑深度思考规划工具（零扣费生图：剧本创意规划、剧本拆解分镜、多物料搭底子、深度专业润色）
            new ToolSpec(
                    "flow_deep_think",
                    "flow.deep_think",
                    "low",
                    "召唤强推理慢脑执行需要深度构思的零成本任务：plan_script（构思剧本/创意方向/项目骨架落为画布TEXT节点）、decompose_shots（把剧本或母版拆解为1-12个待确认分镜/变体节点）、refine_prompt（深度专业润色或精简目标节点提示词并严格保留@引用）。",
                    obj(ordered(
                            "task_type", propEnum("思考任务类型", List.of("plan_script", "decompose_shots", "refine_prompt")),
                            "goal", prop("string", "用户的具体构思/拆解/润色诉求"),
                            "source_node_ids", strArray("可选：需读取全文的上游节点短号如[\"#1\"]"),
                            "target_node_id", prop("string", "可选：refine_prompt 时的目标节点短号，默认$FOCUS"),
                            "count", prop("integer", "可选：拆解目标数量1-12")
                    ), List.of("task_type", "goal"))
            )
    );

    private static final List<Map<String, Object>> STATIC_OPENAI_TOOLS =
            Collections.unmodifiableList(SPECS.stream().map(ToolSpec::toOpenAiTool).toList());

    private static final List<Map<String, Object>> STATIC_MANIFEST =
            Collections.unmodifiableList(SPECS.stream().map(ToolSpec::toManifestEntry).toList());

    /** 返回 100% 静态不可变工具列表，保证 KV Prefix Cache 稳定命中 */
    public static List<Map<String, Object>> openAiTools() {
        return STATIC_OPENAI_TOOLS;
    }

    public static List<Map<String, Object>> openAiToolsWithoutEscalation() {
        return STATIC_OPENAI_TOOLS;
    }

    /** 兼容旧签名：不再按关键词裁剪，统一返回静态完整工具列表 */
    public static List<Map<String, Object>> scopedOpenAiTools(
            String transcript,
            String topologyText,
            String materialIndex,
            boolean allowEscalation
    ) {
        return STATIC_OPENAI_TOOLS;
    }

    public static List<Map<String, Object>> manifest() {
        return STATIC_MANIFEST;
    }

    private static Map<String, Object> ordered(Object... kv) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) {
            m.put((String) kv[i], kv[i + 1]);
        }
        return m;
    }

    private static Map<String, Object> prop(String type, String desc) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("type", type);
        m.put("description", desc);
        return m;
    }

    private static Map<String, Object> propEnum(String desc, List<String> values) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("type", "string");
        m.put("description", desc);
        m.put("enum", values);
        return m;
    }

    private static Map<String, Object> strArray(String desc) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("type", "array");
        m.put("items", Map.of("type", "string"));
        m.put("description", desc);
        return m;
    }

    private static Map<String, Object> inputBindingArray(String desc) {
        Map<String, Object> itemProps = ordered(
                "source", prop("string", "上游短号"),
                "slot", prop("string", "可选：槽位键名")
        );
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("type", "array");
        m.put("items", obj(itemProps, List.of("source")));
        m.put("description", desc);
        return m;
    }

    private static Map<String, Object> batchItemArray(String desc) {
        Map<String, Object> itemProps = ordered(
                "label", prop("string", "节点标题"),
                "prompt", prop("string", "该节点提示词"),
                "content", prop("string", "仅文本节点时的正文"),
                "ratio", prop("string", "可选画幅比例"),
                "tool_id", prop("string", "可选覆盖工具类型ID"),
                "sources", strArray("可选上游短号数组")
        );
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("type", "array");
        m.put("items", obj(itemProps, List.of("label")));
        m.put("description", desc);
        return m;
    }

    private static Map<String, Object> swatchArray(String desc) {
        Map<String, Object> itemProps = ordered(
                "label", prop("string", "选项短名称如「薄荷绿」"),
                "color_hex", prop("string", "十六进制色值如#98e2c6")
        );
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("type", "array");
        m.put("items", obj(itemProps, List.of("label")));
        m.put("description", desc);
        return m;
    }

    private static Map<String, Object> obj(Map<String, Object> props, List<String> required) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("type", "object");
        m.put("properties", props);
        if (required != null && !required.isEmpty()) {
            m.put("required", required);
        }
        return m;
    }
}
