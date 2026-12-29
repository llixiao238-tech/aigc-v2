package com.aigc.platform.flow;

import java.util.*;

/**
 * Flow AI-Native 静态精简正交工具契约（16 工具，100% 静态列表命中百炼 KV Prefix Cache）。
 *
 * 关键设计：
 * 1. 所有入口（warmup / routeStream Pass 1 / Repair Pass 2）共享同一份不可变 STATIC_OPENAI_TOOLS 实例。
 * 2. 单一元数据真源：readOnly / stageLabel / thinkingBudgetHint 全部归口 ToolSpec，杜绝路由器侧硬编码工具名。
 * 3. 口语通道彻底解耦：canvas_create_tool_node 与 canvas_update_node 均不挂 say；
 *    flow_clarify 既可独立澄清（含色卡/光学冲突/BGM边界），也可在同轮写工具末尾并列调用输出 1 句 <=20 字推进短问或边界提醒。
 */
public final class FlowToolSchemas {

    private FlowToolSchemas() {}

    public record ToolSpec(
            String name,
            String mcpName,
            String riskLevel,
            boolean readOnly,
            String stageLabel,
            int thinkingBudgetHint,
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
            // 1. 单卡原子新建画布卡片（文档卡 / 表格卡 / 媒体卡，多卡共享 group_label 自动归入分组托盘）
            new ToolSpec(
                    "canvas_create_tool_node",
                    "canvas.create_tool_node",
                    "low",
                    false,
                    "落卡中",
                    0,
                    "新建画布卡片或流式排版展板：文档卡(doc) / 表格卡(table) / 多块排版展板(board，将 Markdown 的 #/##/正文/---/|表格| 实时流式拆解为独立可编辑原语，按内容自然取舍结构、不强塞多余章节) 或媒体生产工位卡（image.generate/video.generate 未运行前仅为空白黑框，严禁用空生成卡做方向探索展示；已有实图素材传 material_id）。同轮共享同一 group_label 自动归入同一展板，可用 column 控制通栏/左栏/右栏。",
                    obj(ordered(
                            "tool_id", prop("string", "工具ID（text.note | image.generate | image.process | video.generate | video.process | audio.tts；未传 material_id 时必填）"),
                            "group_label", prop("string", "可选：展板分组托盘名或已有分组短号(如g2)；同轮共享同一 group_label 自动归入同一展板，不擅自拆多个分组"),
                            "column", propEnum("可选板内栏目：full通栏(默认) / left左栏 / right右栏（支持左文右图、右侧拓宽区或左右对照）", List.of("full", "left", "right")),
                            "doc_kind", propEnum("可选：text.note 呈现形态 board多块流式排版展板(Markdown实时拆解为独立原语) / table表格卡 / doc带框长文档卡", List.of("board", "table", "doc")),
                            "label", prop("string", "可选：标题/编号"),
                            "count", prop("integer", "同质未命名卡数 1-16，默认 1（默认单轮 <=6，明确指定数量可突破）"),
                            "content", prop("string", "仅 text.note 正文（Markdown 表格自动成表格卡）"),
                            "prompt", prop("string", "正向物理画面/动作提示词或 audio.tts 纯台词"),
                            "sub_tool", prop("string", "image.process(edit/outpaint/upscale/crop/color_grade/relight) 或 video.process(edit/enhance；不支持lipsync/character_drive/video.crop)"),
                            "model", prop("string", "精确平台模型ID"),
                            "ratio", prop("string", "画幅比例（如 16:9 / 9:16 / 3:4 / 21:9）"),
                            "resolution", prop("string", "分辨率（图 1K/2K/4K；视频最高 4K，按所选模型上限收敛）"),
                            "duration_sec", prop("integer", "视频秒数 4-10"),
                            "audio_on", prop("boolean", "可选：video.generate 是否保留原生声音，默认 true"),
                            "scale", prop("string", "可选：upscale/enhance 倍率 2x | 4x"),
                            "inputs", inputBindingArray("上游连线数组 [{source,slot}]"),
                            "material_id", prop("string", "可选：正式素材短号 mN"),
                            "connect_to", prop("string", "可选：配合 material_id 直连的目标工具节点 #N"),
                            "slot", prop("string", "可选：仅配合 material_id+connect_to 指定目标槽位"),
                            "open_panel", prop("boolean", "是否展开工具面板"),
                            "open_spatial_mask", prop("boolean", "是否打开涂抹蒙版（仅限 sub_tool=edit）")
                    ), List.of())
            ),
            // 2. 更新单个或多个节点
            new ToolSpec(
                    "canvas_update_node",
                    "canvas.update_node",
                    "low",
                    false,
                    "修改中",
                    0,
                    "更新单个(target)或多个(targets)卡片或自由文本(tN)的提示词、文档/表格正文(支持 content_edits 多处替换)、标题、模型、参数、面板/蒙版、换料及 keep_old_compare（仅限非 error 已出图节点）。targets 仅用于共享参数或局部替换，改写多卡画面须逐卡调 target=\"#N\"。",
                    obj(ordered(
                            "target", prop("string", "单个节点短号如 #1、自由文本短号如 t3 或 $FOCUS"),
                            "targets", strArray("批量共享参数或局部替换节点/自由文本数组（勿配整段 prompt 覆写多卡）"),
                            "prompt", prop("string", "覆盖单卡提示词"),
                            "prompt_replace_from", prop("string", "局部替换原词"),
                            "prompt_replace_to", prop("string", "局部替换新词"),
                            "content", prop("string", "覆盖文档/表格正文"),
                            "content_append", prop("string", "文档末尾追加"),
                            "content_edits", contentEditArray("文档单处或多处原子替换 [{from,to}]"),
                            "label", prop("string", "重命名标题"),
                            "ratio", prop("string", "画幅比例"),
                            "resolution", prop("string", "分辨率"),
                            "duration_sec", prop("integer", "视频秒数 4-10"),
                            "audio_on", prop("boolean", "可选：video.generate 是否保留原生声音"),
                            "scale", prop("string", "可选：upscale/enhance 倍率 2x | 4x"),
                            "model", prop("string", "精确平台模型ID"),
                            "sub_tool", prop("string", "process 二级工具（图 edit/outpaint/upscale/crop/color_grade/relight；视频 edit/enhance）"),
                            "swap_material_id", prop("string", "素材卡换料 mN"),
                            "keep_old_compare", prop("boolean", "改写前保留旧版对照（仅限非 error 已出图节点）"),
                            "open_panel", prop("boolean", "展开/收起面板"),
                            "open_spatial_mask", prop("boolean", "打开涂抹蒙版")
                    ), List.of())
            ),
            // 3. 声明式连线与引用重组（收敛为唯一标准 bindings）
            new ToolSpec(
                    "canvas_rewire_input",
                    "canvas.rewire_input",
                    "low",
                    false,
                    null,
                    0,
                    "连线/换线/断线/清空输入：add追加 | replace替换 | remove断开 | clear_all清空；统一传 bindings=[{source:\"#N\",slot:\"...\"}]。",
                    obj(ordered(
                            "target", prop("string", "目标工具节点短号"),
                            "action", propEnum("动作：add追加 | replace替换 | remove断开 | clear_all清空", List.of("replace", "add", "remove", "clear_all")),
                            "bindings", inputBindingArray("连线数组 [{source,slot}]"),
                            "from_old", prop("string", "可选：replace/remove 指定的原上游短号")
                    ), List.of("target", "action"))
            ),
            // 4. 复制 / 实验分支
            new ToolSpec(
                    "canvas_duplicate_node",
                    "canvas.duplicate_node",
                    "low",
                    false,
                    null,
                    0,
                    "复制节点开实验分支，可选继承上游连线并同时改写提示词/模型/参数。",
                    obj(ordered(
                            "target", prop("string", "源节点短号"),
                            "with_incoming_edges", prop("boolean", "是否继承上游线"),
                            "prompt", prop("string", "新提示词"),
                            "label", prop("string", "新标题"),
                            "ratio", prop("string", "画幅比例"),
                            "resolution", prop("string", "分辨率"),
                            "duration_sec", prop("integer", "视频秒数4-10"),
                            "model", prop("string", "精确平台模型ID")
                    ), List.of("target"))
            ),
            // 5. 展板与分组统一管理
            new ToolSpec(
                    "canvas_group_manage",
                    "canvas.group_manage",
                    "low",
                    false,
                    "排版中",
                    0,
                    "分组托盘管理（纯托盘单层扁平容器，成组/更新自动按 layout 重排对齐并配大标题与分割线）：create新建(node_ids+label)；update改名/增删成员/切换layout/折叠(group传g1或组名)；ungroup仅撤分组托盘。",
                    obj(ordered(
                            "action", propEnum("动作", List.of("create", "update", "ungroup")),
                            "group", prop("string", "仅update/ungroup时填已有分组托盘短号g1或组名"),
                            "node_ids", strArray("create成员短号（支持卡片与自由文本/分割线）"),
                            "add_ids", strArray("update移入成员"),
                            "remove_ids", strArray("update移出成员"),
                            "label", prop("string", "新建或重命名时的分组托盘名"),
                            "layout", propEnum("可选板内排布方式：auto纵深杂志流(默认) / horizontal左右并排 / vertical上下纵排 / grid多卡网格", List.of("auto", "horizontal", "vertical", "grid")),
                            "collapsed", prop("boolean", "true折叠false展开"),
                            "auto_fit", prop("boolean", "create/update后整板居中聚焦，默认true")
                    ), List.of("action"))
            ),
            // 6. 平台画廊检索与灵感参考（零算力，作为草稿素材节点落在画布就近空地）
            new ToolSpec(
                    "canvas_inspiration_board",
                    "canvas.inspiration_board",
                    "low",
                    false,
                    "寻灵感",
                    0,
                    "按用户想法零成本检索平台画廊真实成品图/视频作为直观视觉参考（自动等视觉面积并左竖右横排布）：show检索展示/refresh换一批/add_more追加/clear清空。传 group_label 与 column=\"right\" 可直接并入当前主展板右侧作方向探索参考，不另起碎分组。",
                    obj(ordered(
                            "action", propEnum("动作", List.of("show", "refresh", "add_more", "clear")),
                            "theme", prop("string", "主题/风格/运镜/题材关键词"),
                            "count", prop("integer", "数量2-6"),
                            "group_label", prop("string", "可选：并入同一展板的 group_label（省略则独立铺在画布空地）"),
                            "column", propEnum("可选板内栏目（配合 group_label 使用）：full通栏 / left左栏 / right右栏", List.of("full", "left", "right")),
                            "keep_refs", strArray("保留的灵感编号如[\"图1\"]或[\"1\"]或节点短号"),
                            "add_count", prop("integer", "额外增加张数")
                    ), List.of("action"))
            ),
            // 7. 视口镜头控制、节点选中与显式并排审看
            new ToolSpec(
                    "canvas_fit_viewport",
                    "canvas.fit_viewport",
                    "low",
                    false,
                    null,
                    0,
                    "视口镜头、选中高亮、显式并排审看与自动整理排版：fit_all/focus/compare(2~4个已有画面全屏并排)/select(替换选中并聚焦，全选传[\"ALL\"])/select_add(追加选中)/select_clear(清空选中)/zoom_in/zoom_out/reset_zoom/auto_layout。",
                    obj(ordered(
                            "mode", propEnum("动作", List.of("fit_all", "focus", "compare", "select", "select_add", "select_clear", "zoom_in", "zoom_out", "reset_zoom", "auto_layout")),
                            "target_ids", strArray("focus/compare/select/select_add 节点或分组短号数组，全选传[\"ALL\"]"),
                            "group", prop("string", "focus分组短号")
                    ), List.of("mode"))
            ),
            // 8. 只读节点详情观察（ReAct 先读后改，支持画布#N、灵感隐藏配方与正式素材库文档mN）
            new ToolSpec(
                    "canvas_inspect_nodes",
                    "canvas.inspect_nodes",
                    "low",
                    true,
                    "读稿中",
                    384,
                    "只读查询指定或全部节点/展板的完整提示词、文本卡及板内自由文本完整正文、灵感图隐藏配方、正式素材库文档(mN)正文、参数与连线；需要核对长文或展板全文后再操作时先调用。",
                    obj(ordered(
                            "node_ids", strArray("可选：要查看的短号数组如[\"#1\",\"g1\",\"m5\"]；省略或[\"ALL\"]查焦点及主要节点")
                    ), List.of())
            ),
            // 9. 撤销 / 重做
            new ToolSpec(
                    "canvas_undo_redo",
                    "canvas.undo_redo",
                    "low",
                    false,
                    null,
                    0,
                    "撤销或重做画布操作。",
                    obj(ordered(
                            "action", propEnum("操作", List.of("undo", "redo")),
                            "steps", prop("integer", "步数1-5，默认1")
                    ), List.of("action"))
            ),
            // 10. 预备运行（安全闸门）
            new ToolSpec(
                    "canvas_prepare_run",
                    "canvas.prepare_run",
                    "high",
                    false,
                    null,
                    0,
                    "准备运行生成任务（不直接扣费，高亮待确认；全部传[\"ALL\"]，支持分组短号[\"g1\"]）。",
                    obj(ordered(
                            "node_ids", strArray("节点或分组短号数组，全部传[\"ALL\"]")
                    ), List.of("node_ids"))
            ),
            // 11. 删除确认（安全闸门）
            new ToolSpec(
                    "canvas_delete_nodes",
                    "canvas.delete_nodes",
                    "high",
                    false,
                    null,
                    0,
                    "删除节点/自由文本或清空画布（传[\"ALL\"]；支持节点短号#1与自由文本短号t3，勿传分组短号g1；无连线单节点与自由文本直删可撤销，带连线节点或清空全部标红待确认）。",
                    obj(ordered(
                            "node_ids", strArray("节点(#N)或自由文本(tN)短号数组（勿传分组ID g1），清空画布传[\"ALL\"]")
                    ), List.of("node_ids"))
            ),
            // 12. 轻量统一口语出口（可单独澄清，也可与建卡/操控工具同轮末尾并发输出1句<=20字推进短问或边界提醒）
            new ToolSpec(
                    "flow_clarify",
                    "flow.clarify",
                    "low",
                    false,
                    null,
                    0,
                    "唯一轻量口语出口（严格<=20字中文，随输入语言）：可单独澄清/接住情绪/拦高成本，也可与画布操作并发在末尾补 1 句推进短问或短答。visual_swatches 仅限画布主体色相歧义。",
                    obj(ordered(
                            "question", prop("string", "严格<=20字的短问或短答（禁内部模型ID）"),
                            "candidate_node_ids", strArray("候选短号数组"),
                            "visual_swatches", swatchArray("仅画面色相歧义时填 2-4 个色卡 [{label,color_hex}]")
                    ), List.of("question"))
            ),
            // 13. 工具箱按需识图
            new ToolSpec(
                    "toolbox_analyze_image_style",
                    "toolbox.analyze_image_style",
                    "toolbox",
                    true,
                    "识图中",
                    384,
                    "【工具箱】询问无标签图片风格/配色/画面内容，或仅需提取参考图光色质感而不带入原人物、审片排查一致性时调用。",
                    obj(ordered(
                            "target", prop("string", "图片节点短号"),
                            "question", prop("string", "风格、光影或画面问题")
                    ), List.of("target", "question"))
            ),
            // 14. 全局检索定位（画布节点 + 项目正式素材 Vault；默认 pull_from_vault=true 会写入画布，标为非只读避免误触发修复轨）
            new ToolSpec(
                    "canvas_search_nodes",
                    "canvas.search_nodes",
                    "low",
                    false,
                    null,
                    0,
                    "跨画布与项目正式素材库按精简关键词/角色名/镜头号/模态检索并雷达高亮聚焦；first_only=true 定位首次出现分镜（query 传核心短词勿塞长句）。",
                    obj(ordered(
                            "query", prop("string", "精简检索关键词（如角色名、场景词或镜头号）"),
                            "modality", propEnum("可选模态过滤", List.of("ALL", "IMAGE", "VIDEO", "AUDIO", "DOC")),
                            "first_only", prop("boolean", "是否仅聚焦首次出现项"),
                            "pull_from_vault", prop("boolean", "画布未命中但正式素材命中时自动拉上画布，默认true")
                    ), List.of("query"))
            ),
            // 15. 音视频播控、打点、摄像头录制与底部剪辑台统一控制
            new ToolSpec(
                    "canvas_media_control",
                    "canvas.media_control",
                    "low",
                    false,
                    null,
                    0,
                    "控制音视频播控(play/pause)、入出点打点(mark_in/mark_out/clear_marks)、全屏预览(hero_preview/exit_hero_preview)、摄像头录制(open_webcam，对着某镜录动作必传target如#1自动回连refVideo)以及底部剪辑台(仅打开查看用 timeline_open；汇入镜头/音频用 timeline_import 并可传 target/targets 指定节点或分组；回写时长 timeline_sync_durations；跳转播放头 timeline_seek；导出 timeline_export_mp4/jianying/srt；「导入并导出」同轮并发调 timeline_import 与 timeline_export_* 顺序执行)。",
                    obj(ordered(
                            "action", propEnum("动作", List.of("play", "pause", "mark_in", "mark_out", "clear_marks", "open_webcam", "hero_preview", "exit_hero_preview", "timeline_open", "timeline_import", "timeline_sync_durations", "timeline_seek", "timeline_export_mp4", "timeline_export_jianying", "timeline_export_srt")),
                            "target", prop("string", "可选：单个视频/图片/音频节点短号，默认$FOCUS；timeline_import 单节点导入时可直接传此字段"),
                            "targets", strArray("可选：timeline_import 导入多个指定节点或分组短号如[\"#1\",\"#2\"]或[\"g1\"]"),
                            "time_sec", prop("number", "可选：显式指定秒数；省略则取当前播放头位置")
                    ), List.of("action"))
            ),
            // 16. 独立平面排版元素（无框主标题/章节标题/板面正文 + 粗白横竖分割线，可带 group_label 实时流式落入展板）
            new ToolSpec(
                    "canvas_layout_element",
                    "canvas.layout_element",
                    "low",
                    false,
                    "排版中",
                    0,
                    "在画布或展板内放置/清理自由文本或分割线，与手动操作 100% 同构；传 group_label 可与同轮卡片共享同一展板托盘并按调用顺序从上往下流式纵深排布（适合板面大标题、导语、章节说明与粗白分割线）。",
                    obj(ordered(
                            "action", propEnum("动作", List.of("add", "clear")),
                            "kind", propEnum("原语类型：text自由文本 / divider分割线", List.of("text", "divider")),
                            "group_label", prop("string", "展板托盘名（同一展板内的所有自由文本、分割线、表格/视觉卡须传相同 group_label，不擅自拆多个分组）"),
                            "column", propEnum("可选板内栏目：full通栏(默认) / left左栏 / right右栏（可自由组合通栏标题+左文右图+通栏分镜表或右侧扩展栏）", List.of("full", "left", "right")),
                            "size", propEnum("kind=text 字号阶梯：display板面主标题(44px，限短标题) / title章节粗标题(28px) / body板面正文说明(18px)", List.of("display", "title", "body")),
                            "orientation", propEnum("kind=divider 方向（展板章节分隔默认 horizontal）", List.of("horizontal", "vertical")),
                            "text", prop("string", "kind=text 时的自由文本内容（支持 **加粗** 强调）"),
                            "anchor", prop("string", "可选：仅板外独立放置时填相对锚点，如 above:g1 / below:g1 / left:g1 / right:g1 / between:g1,g2"),
                            "group", prop("string", "可选：纳入已有分组托盘短号(如g1)")
                    ), List.of("action"))
            )
    );

    public static final String HANDOFF_TO_DIRECTOR_TOOL = "handoff_to_director";

    private static final ToolSpec HANDOFF_TO_DIRECTOR_SPEC = new ToolSpec(
            HANDOFF_TO_DIRECTOR_TOOL,
            "flow.handoff_to_director",
            "low",
            true,
            "构思中",
            0,
            "交棒给导演大脑处理（纯服务端无缝切换，不回显用户）：凡涉及剧情/镜头/角色/道具/节奏/风格的内容增删改、写方案/分镜/设定/脚本/长文、创意构思、审片建议、意图模糊或延续创作对话，必须直接调用本工具交棒，严禁自己硬写或半截改画布。按任务复杂度选 mode：常规结合上下文调整/整理用 direct（极速直出），深度创意/从零构思/全局重构用 think（深度思考）。",
            obj(ordered(
                    "mode", propEnum("导演档位：direct常规上下文调整与整理(关思考极速) / think深度创意构思与全局重构(开思考)", List.of("direct", "think")),
                    "reason", prop("string", "极简交棒原因（<=15字，如「减角色联动改表」「从零构思短片」）")
            ), List.of("mode", "reason"))
    );

    /** 快轨操控专用工具集（16 工具中物理移除 doc_kind=board，追加 handoff_to_director 交棒开关，100% 静态命中百炼 KV Cache） */
    private static final List<Map<String, Object>> STATIC_FAST_OPS_TOOLS;

    /** 深轨导演专用极简创作工具集（仅 9 个精简工具，剔除剪辑台/播控/摄像头/涂抹蒙版/超分/连线细节等机械噪音，大幅降低认知负担） */
    private static final List<Map<String, Object>> STATIC_DIRECTOR_TOOLS;

    private static final Map<String, ToolSpec> SPEC_BY_NAME;
    static {
        Map<String, ToolSpec> m = new LinkedHashMap<>();
        for (ToolSpec s : SPECS) {
            m.put(s.name(), s);
        }
        m.put(HANDOFF_TO_DIRECTOR_SPEC.name(), HANDOFF_TO_DIRECTOR_SPEC);
        SPEC_BY_NAME = Collections.unmodifiableMap(m);

        // 1. 快轨操控工具集：物理剥离内容阅读(canvas_inspect_nodes)及正文/提示词写作参数，彻底杜绝 3B 小模型劫持剧情修改或批建人物生成卡
        List<Map<String, Object>> fastList = new ArrayList<>(SPECS.size() + 1);
        fastList.add(HANDOFF_TO_DIRECTOR_SPEC.toOpenAiTool());
        for (ToolSpec s : SPECS) {
            if ("canvas_inspect_nodes".equals(s.name())) {
                // 凡需先读画布全文/表格再判断的任务一律由导演脑处理
                continue;
            }
            if ("canvas_create_tool_node".equals(s.name())) {
                ToolSpec fastCreate = new ToolSpec(
                        s.name(), s.mcpName(), s.riskLevel(), s.readOnly(), s.stageLabel(), s.thinkingBudgetHint(),
                        "仅用于建空白单卡或拉正式素材(material_id)。凡需写文案/表格/展板、或根据设定写提示词建生图/生视频节点，必须调 handoff_to_director。",
                        obj(ordered(
                                "tool_id", prop("string", "text.note | image.generate | image.process | video.generate | video.process | audio.tts"),
                                "doc_kind", propEnum("仅建空白卡：doc / table（写内容或展板请交棒）", List.of("table", "doc")),
                                "label", prop("string", "标题"),
                                "sub_tool", prop("string", "图 edit/outpaint/upscale/crop/color_grade/relight；视频 edit/enhance"),
                                "model", prop("string", "平台模型ID"),
                                "ratio", prop("string", "画幅如16:9/9:16"),
                                "resolution", prop("string", "分辨率"),
                                "duration_sec", prop("integer", "视频秒数4-10"),
                                "audio_on", prop("boolean", "视频保留原声"),
                                "scale", prop("string", "2x|4x"),
                                "inputs", inputBindingArray("上游连线[{source,slot}]"),
                                "material_id", prop("string", "正式素材mN"),
                                "connect_to", prop("string", "直连目标#N"),
                                "slot", prop("string", "目标槽位"),
                                "open_panel", prop("boolean", "展开面板"),
                                "open_spatial_mask", prop("boolean", "涂抹蒙版(仅edit)")
                        ), List.of())
                );
                fastList.add(fastCreate.toOpenAiTool());
            } else if ("canvas_update_node".equals(s.name())) {
                ToolSpec fastUpdate = new ToolSpec(
                        s.name(), s.mcpName(), s.riskLevel(), s.readOnly(), s.stageLabel(), s.thinkingBudgetHint(),
                        "仅更新机械参数（重命名、画幅、分辨率、时长、静音、倍率、模型、二级工具、换素材、面板/蒙版）。凡需修改文档/表格/自由文本正文或画面提示词，必须调 handoff_to_director。",
                        obj(ordered(
                                "target", prop("string", "单个节点短号如 #1 或 $FOCUS"),
                                "targets", strArray("批量修改机械参数的节点数组"),
                                "label", prop("string", "重命名标题"),
                                "ratio", prop("string", "画幅比例"),
                                "resolution", prop("string", "分辨率"),
                                "duration_sec", prop("integer", "视频秒数 4-10"),
                                "audio_on", prop("boolean", "视频保留原声"),
                                "scale", prop("string", "2x | 4x"),
                                "model", prop("string", "精确平台模型ID"),
                                "sub_tool", prop("string", "process 二级工具"),
                                "swap_material_id", prop("string", "素材卡换料 mN"),
                                "open_panel", prop("boolean", "展开/收起面板"),
                                "open_spatial_mask", prop("boolean", "打开涂抹蒙版")
                        ), List.of())
                );
                fastList.add(fastUpdate.toOpenAiTool());
            } else {
                fastList.add(s.toOpenAiTool());
            }
        }
        STATIC_FAST_OPS_TOOLS = Collections.unmodifiableList(fastList);

        // 2. 深轨导演精简创作工具集（9 工具，砍掉 7 个重型机械操控工具与冗余参数描述）
        List<ToolSpec> directorSpecs = List.of(
                new ToolSpec(
                        "canvas_create_tool_node", "canvas.create_tool_node", "low", false, "落卡中", 0,
                        "创建流式展板(doc_kind=board，用 Markdown 的 #/##/正文/---/|表格| 实时拆解为独立原语)、表格卡(table)、文档卡(doc)或媒体生产工位卡（image.generate/video.generate 未运行前为空白黑框，勿用于方向探索；已有实图传 material_id）。同轮共用同一 group_label 归入同一展板。",
                        obj(ordered(
                                "tool_id", prop("string", "text.note | image.generate | video.generate | audio.tts"),
                                "group_label", prop("string", "展板分组名（同主题共用同一名，不擅自拆碎组）"),
                                "column", propEnum("板内栏目：full通栏 / left左栏 / right右栏", List.of("full", "left", "right")),
                                "doc_kind", propEnum("text.note 形态：board多块流式展板 / table表格卡 / doc长文档卡", List.of("board", "table", "doc")),
                                "label", prop("string", "标题"),
                                "count", prop("integer", "同质卡数1-16"),
                                "content", prop("string", "text.note Markdown正文"),
                                "prompt", prop("string", "正向具体物理/光影/动作提示词或配音纯台词"),
                                "model", prop("string", "指定平台模型ID"),
                                "ratio", prop("string", "画幅比例"),
                                "resolution", prop("string", "分辨率（图 1K/2K/4K；视频最高 4K，按模型上限收敛）"),
                                "duration_sec", prop("integer", "视频秒数4-10"),
                                "audio_on", prop("boolean", "视频是否保留原生声音"),
                                "inputs", inputBindingArray("上游连线[{source,slot}]"),
                                "material_id", prop("string", "正式素材短号mN")
                        ), List.of())
                ),
                new ToolSpec(
                        "canvas_update_node", "canvas.update_node", "low", false, "修改中", 0,
                        "更新节点文案(content / content_append / content_edits)、提示词(prompt / prompt_replace_from+to)、标题、画幅/模型或保留旧版对照(keep_old_compare)。",
                        obj(ordered(
                                "target", prop("string", "单节点短号如#1"),
                                "targets", strArray("批量共享参数或局部替换节点数组"),
                                "content", prop("string", "覆盖正文"),
                                "content_append", prop("string", "末尾追加"),
                                "content_edits", contentEditArray("多处原子替换[{from,to}]"),
                                "prompt", prop("string", "覆盖单卡提示词"),
                                "prompt_replace_from", prop("string", "局部替换原词"),
                                "prompt_replace_to", prop("string", "局部替换新词"),
                                "label", prop("string", "重命名"),
                                "ratio", prop("string", "画幅"),
                                "model", prop("string", "模型ID"),
                                "keep_old_compare", prop("boolean", "保留旧版对照")
                        ), List.of())
                ),
                new ToolSpec(
                        "canvas_layout_element", "canvas.layout_element", "low", false, "排版中", 0,
                        "在画布或展板内放置无框自由文本(display 44px / title 28px / body 18px)或粗白分割线。",
                        obj(ordered(
                                "action", propEnum("add|clear", List.of("add", "clear")),
                                "kind", propEnum("text|divider", List.of("text", "divider")),
                                "group_label", prop("string", "归属展板名"),
                                "column", propEnum("full|left|right", List.of("full", "left", "right")),
                                "size", propEnum("display|title|body", List.of("display", "title", "body")),
                                "orientation", propEnum("horizontal|vertical", List.of("horizontal", "vertical")),
                                "text", prop("string", "文本内容（支持**加粗**）"),
                                "group", prop("string", "已有分组短号g1")
                        ), List.of("action"))
                ),
                new ToolSpec(
                        "canvas_inspiration_board", "canvas.inspiration_board", "low", false, "寻灵感", 0,
                        "零成本检索平台画廊真实成品图/视频作为直观视觉参考；传 group_label + column=\"right\" 可并入当前展板右侧。",
                        obj(ordered(
                                "action", propEnum("show|refresh|add_more|clear", List.of("show", "refresh", "add_more", "clear")),
                                "theme", prop("string", "主题/风格/运镜关键词"),
                                "count", prop("integer", "数量2-6"),
                                "group_label", prop("string", "可选：并入同一展板的group_label"),
                                "column", propEnum("full|left|right", List.of("full", "left", "right")),
                                "keep_refs", strArray("保留的灵感图如[\"图1\"]")
                        ), List.of("action"))
                ),
                new ToolSpec(
                        "canvas_group_manage", "canvas.group_manage", "low", false, "排版中", 0,
                        "将卡片归组、改名、调整展板排布(auto|horizontal|vertical|grid)或解散托盘。",
                        obj(ordered(
                                "action", propEnum("create|update|ungroup", List.of("create", "update", "ungroup")),
                                "group", prop("string", "已有分组g1或组名"),
                                "node_ids", strArray("成组成员短号"),
                                "add_ids", strArray("移入成员"),
                                "remove_ids", strArray("移出成员"),
                                "label", prop("string", "展板名"),
                                "layout", propEnum("auto|horizontal|vertical|grid", List.of("auto", "horizontal", "vertical", "grid"))
                        ), List.of("action"))
                ),
                new ToolSpec(
                        "canvas_delete_nodes", "canvas.delete_nodes", "high", false, null, 0,
                        "删除旧节点（仅传节点短号如#1，勿传g1；删旧建新时同轮并发）。",
                        obj(ordered("node_ids", strArray("节点短号数组，清空传[\"ALL\"]")), List.of("node_ids"))
                ),
                new ToolSpec(
                        "canvas_inspect_nodes", "canvas.inspect_nodes", "low", true, "读稿中", 384,
                        "只读查看节点(#N)、整块展板(gN含自由文本与表格)或素材库文档(mN)的完整全文。",
                        obj(ordered("node_ids", strArray("短号数组如[\"#1\",\"g1\",\"m5\"]")), List.of())
                ),
                new ToolSpec(
                        "toolbox_analyze_image_style", "toolbox.analyze_image_style", "toolbox", true, "识图中", 384,
                        "按需识别图片节点的光影、配色、构图或审片一致性。",
                        obj(ordered("target", prop("string", "图片短号#N"), "question", prop("string", "要看的问题")), List.of("target", "question"))
                ),
                new ToolSpec(
                        "flow_clarify", "flow.clarify", "low", false, null, 0,
                        "唯一口语出口（严格<=20字中文）：意图有歧义时优先用此精准反问确认；也可与写操作并发补1句短收口。",
                        obj(ordered(
                                "question", prop("string", "严格<=20字的短问或短答"),
                                "candidate_node_ids", strArray("候选短号"),
                                "visual_swatches", swatchArray("仅画面色相歧义时填2-4个色卡")
                        ), List.of("question"))
                )
        );
        STATIC_DIRECTOR_TOOLS = Collections.unmodifiableList(directorSpecs.stream().map(ToolSpec::toOpenAiTool).toList());
    }

    private static final List<Map<String, Object>> STATIC_OPENAI_TOOLS =
            Collections.unmodifiableList(SPECS.stream().map(ToolSpec::toOpenAiTool).toList());

    private static final List<Map<String, Object>> STATIC_MANIFEST =
            Collections.unmodifiableList(SPECS.stream().map(ToolSpec::toManifestEntry).toList());

    /** 返回 100% 静态不可变 16 标准画布工具列表 */
    public static List<Map<String, Object>> openAiTools() {
        return STATIC_OPENAI_TOOLS;
    }

    /** 快轨操控 + 自判交棒专用静态工具列表（物理剥离 board 整板创作 + 挂入 handoff_to_director） */
    public static List<Map<String, Object>> fastOpsTools() {
        return STATIC_FAST_OPS_TOOLS;
    }

    /** 深轨导演专用极简创作工具列表（9 工具，轻装释放原生思考智商） */
    public static List<Map<String, Object>> directorTools() {
        return STATIC_DIRECTOR_TOOLS;
    }

    public static List<Map<String, Object>> manifest() {
        return STATIC_MANIFEST;
    }

    public static ToolSpec specOf(String toolName) {
        return toolName == null ? null : SPEC_BY_NAME.get(toolName.trim());
    }

    public static boolean isReadOnly(String toolName) {
        ToolSpec s = specOf(toolName);
        return s != null && s.readOnly();
    }

    public static String stageLabel(String toolName) {
        ToolSpec s = specOf(toolName);
        return s != null ? s.stageLabel() : null;
    }

    public static int thinkingBudgetHint(String toolName) {
        ToolSpec s = specOf(toolName);
        return s != null ? s.thinkingBudgetHint() : 0;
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

    private static Map<String, Object> contentEditArray(String desc) {
        Map<String, Object> itemProps = ordered(
                "from", prop("string", "原文片段"),
                "to", prop("string", "替换为新片段（删除传空串）")
        );
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("type", "array");
        m.put("items", obj(itemProps, List.of("from", "to")));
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
