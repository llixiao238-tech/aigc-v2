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
            // 1. 单卡原子新建工具/文本/正式素材节点（多卡/故事板同轮并行调用多次并共享展板参数实现真流式）
            new ToolSpec(
                    "canvas_create_tool_node",
                    "canvas.create_tool_node",
                    "low",
                    false,
                    "落卡中",
                    0,
                    "新建单个创作/处理/文本(text.note，支持暗黑Markdown表格)节点，或通过 material_id(如m5)直接拉取正式素材上画布并可选 connect_to/slot 直连；需创建多张卡/故事板/分场时同轮并行调用多次本工具，每张卡都必须重复填写相同 group_label（配 group_surface+group_header_style）实现真流式自动成展板，严禁用 target_group 指代本轮新建展板；落完卡需顺嘴提1句<=20字推进短问时在同轮末尾并列补调1次 flow_clarify（严禁多建空壳文本卡）；拆镜并入画布已有分组传 target_group(如g1)；支持 source/sources+slot 或 inputs 多槽位直连、open_panel 展开面板及 open_spatial_mask 涂抹蒙版。",
                    obj(ordered(
                            "tool_id", prop("string", "工具类型ID（text.note | image.generate | image.process | video.generate | video.process | audio.tts；新建节点必填，仅拉取 material_id 正式素材时可省略）"),
                            "count", prop("integer", "同质未命名节点数量1-12，默认1（多张异构或具名卡片请并行多次调用本工具）"),
                            "label", prop("string", "可选：仅用户明确起名或指定主题/镜号时填，未命名必须省略，禁止填'新建图像节点'等占位词"),
                            "caption", prop("string", "可选：仅用于纯参考/对比素材卡的2~6字极短角色标（如「风格参考」「底图」「成图」），生图/生视频等工具卡勿填caption（镜号/标题直接写label）"),
                            "content", prop("string", "仅 tool_id=text.note 时的正文（支持暗黑 Markdown 表格 | 列1 | 列2 |、标题与列表）"),
                            "prompt", prop("string", "提示词（生图/生视频/处理/配音台词；生图生视频只写正向画面描写，严禁抄入“不要/严禁/无XX”等否定禁忌词；audio.tts 只写纯台词正文，严禁夹带“低沉男声：”“第一句：”等元标签）"),
                            "sub_tool", prop("string", "image.process二级工具(edit/outpaint/upscale/crop/color_grade/relight)或video.process二级工具(edit/enhance；不支持lipsync/character_drive/video.crop)"),
                            "model", prop("string", "精确平台模型ID"),
                            "ratio", prop("string", "画幅比例（2.39:1宽银幕传21:9；outpaint/crop时自动同步目标构图比例）"),
                            "resolution", prop("string", "分辨率"),
                            "duration_sec", prop("integer", "视频秒数4-10"),
                            "audio_on", prop("boolean", "可选：仅 video.generate 是否保留原生声音，默认true，用户要求静音/自己配音时传false"),
                            "scale", prop("string", "可选：仅 image.process(upscale) / video.process(enhance) 的放大倍率如 2x | 4x"),
                            "source", prop("string", "单个上游短号如#1、m5或$CREATED_1"),
                            "sources", strArray("多个上游短号如[\"#1\",\"#2\"]"),
                            "inputs", inputBindingArray("多槽位连线数组[{source,slot}]"),
                            "slot", prop("string", "上游槽位键名（配合 source/sources 或 material_id+connect_to 使用）"),
                            "material_id", prop("string", "可选：拉取正式素材短号mN上画布，可配 connect_to 与 slot 直连已有工具节点"),
                            "connect_to", prop("string", "可选：配合 material_id 使用，将拉取的正式素材直连到已有工具节点短号如#1"),
                            "open_panel", prop("boolean", "是否展开工具面板"),
                            "open_spatial_mask", prop("boolean", "是否打开涂抹蒙版（仅限 image.process/video.process 且 sub_tool=edit，严禁用于 outpaint/crop/upscale/relight/color_grade）"),
                            "group_label", prop("string", "可选：同轮并行新建多张卡时，每张卡都必须重复填写同一 group_label 自动成暗房展板"),
                            "group_subtitle", prop("string", "可选：bold_rule 展板主标题下的1句<=32字极简创意概述（仅新建 bold_rule 展板首卡或各卡携带）"),
                            "group_surface", propEnum("可选展板暗房面色：elevated默认柔和暗灰/warm暖灰聚焦核心待拍板/cool冷灰参考灵感/done橄榄定稿/outline极简虚框", List.of("elevated", "warm", "cool", "done", "outline")),
                            "group_header_style", propEnum("可选展板标头风格：bold_rule内置纯白粗标+全宽细白线(故事板/方案)/inline_divider居中细分割线(参考对比)/minimal极简角标", List.of("inline_divider", "bold_rule", "minimal")),
                            "target_group", prop("string", "可选：仅用于并入画布已有分组短号(如g1)或已有组名，严禁用来指代本轮新建展板")
                    ), List.of())
            ),
            // 2. 更新单个或多个节点（含 DOCUMENT 文本卡原子多处替换 content_edits、分组 targets、保留旧版对照与面板/蒙版切换）
            new ToolSpec(
                    "canvas_update_node",
                    "canvas.update_node",
                    "low",
                    false,
                    "修改中",
                    0,
                    "修改单个(target)或多个(targets，支持分组短号如[\"g1\"]、DOCUMENT 文本卡及全部[\"ALL\"])节点：提示词覆盖/追加/局部替换（改写必须原样保留@引用，正向提示词不抄否定禁忌词）、文本正文 content 覆盖/追加/单处局部替换或原子多处替换 content_edits、标题/底边注脚 caption、模型、参数、二级工具、展开/收起面板、打开处理节点涂抹蒙版、源节点换料，以及 keep_old_compare=true 批量修改并保留旧版对照。",
                    obj(ordered(
                            "target", prop("string", "单个节点短号如#1或$FOCUS"),
                            "targets", strArray("批量节点或分组短号数组如[\"#1\",\"#2\"]或[\"g1\"]；全部传[\"ALL\"]，完整支持 DOCUMENT 文本卡"),
                            "prompt", prop("string", "整体覆盖提示词（必须保留原有@引用，只写正向描写）"),
                            "prompt_append", prop("string", "末尾追加提示词"),
                            "prompt_replace_from", prop("string", "局部替换原词"),
                            "prompt_replace_to", prop("string", "局部替换新词（删除传空串）"),
                            "content", prop("string", "整体覆盖 DOCUMENT 文本节点正文"),
                            "content_append", prop("string", "在 DOCUMENT 文本节点末尾追加段落"),
                            "content_replace_from", prop("string", "DOCUMENT 文本节点单处局部替换原文片段"),
                            "content_replace_to", prop("string", "DOCUMENT 文本节点单处局部替换新片段（删除传空串）"),
                            "content_edits", contentEditArray("DOCUMENT 文本节点原子多处局部替换数组[{from,to}]（同一文档同时改多处时优先使用，to传空串表示删除）"),
                            "label", prop("string", "重命名标题"),
                            "caption", prop("string", "节点底边无框极简注脚（清空传空串）"),
                            "ratio", prop("string", "画幅比例"),
                            "resolution", prop("string", "分辨率"),
                            "duration_sec", prop("integer", "视频秒数4-10"),
                            "audio_on", prop("boolean", "可选：仅 video.generate 是否保留原生声音（静音传false）"),
                            "scale", prop("string", "可选：仅 upscale/enhance 放大倍率 2x | 4x"),
                            "model", prop("string", "精确平台模型ID"),
                            "sub_tool", prop("string", "process二级工具（图像edit/outpaint/upscale/crop/color_grade/relight；视频仅edit/enhance）"),
                            "swap_material_id", prop("string", "源节点换料mN"),
                            "keep_old_compare", prop("boolean", "批量/单点改写前先复制旧节点留档对照（默认false）"),
                            "open_panel", prop("boolean", "是否展开/收起已有工具节点面板"),
                            "open_spatial_mask", prop("boolean", "是否打开已有处理节点(sub_tool=edit)涂抹蒙版（源节点请用 canvas_create_tool_node 挂 image.process/video.process）")
                    ), List.of())
            ),
            // 3. 声明式连线与引用重组
            new ToolSpec(
                    "canvas_rewire_input",
                    "canvas.rewire_input",
                    "low",
                    false,
                    null,
                    0,
                    "连线/换线/断线/清空前置：target=接收输入的工具节点；action=\"add\" 时源节点填 from_new；多上游分别接不同槽位(如首尾帧)必须传bindings=[{source,slot},...]；replace省略from_old可自动定位。",
                    obj(ordered(
                            "target", prop("string", "目标工具节点短号"),
                            "action", propEnum("动作", List.of("replace", "add", "remove", "clear_all")),
                            "from_new", prop("string", "新上游短号或mN（action=\"add\" 时源节点必须填 from_new）"),
                            "from_old", prop("string", "仅 replace/remove 时填写的原上游短号"),
                            "from_news", strArray("仅多上游接同一多输入槽位(如refImage)时用；分别接不同槽位必须用bindings"),
                            "bindings", inputBindingArray("一次将多个上游连入不同槽位，如首尾帧[{source:\"#1\",slot:\"startFrame\"},{source:\"#2\",slot:\"endFrame\"}]"),
                            "slot", prop("string", "目标槽位键名"),
                            "sync_prompt_ref", prop("boolean", "同步@引用，默认true")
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
                    "展板/分组管理：create新建(node_ids+label+可选subtitle/surface/header_style，组名填label而非group)；update改名/改简介subtitle/增删/折叠/调整暗房底色与标头风格(group传g1或组名)；ungroup解散。",
                    obj(ordered(
                            "action", propEnum("动作", List.of("create", "update", "ungroup")),
                            "group", prop("string", "仅update/ungroup时填已有分组短号g1或组名"),
                            "node_ids", strArray("create节点短号"),
                            "add_ids", strArray("update移入节点"),
                            "remove_ids", strArray("update移出节点"),
                            "label", prop("string", "新建或重命名时的组名/展板标题"),
                            "subtitle", prop("string", "可选：展板主标题下的1句<=32字极简创意概述（传空串清空）"),
                            "surface", propEnum("暗房展板面色", List.of("elevated", "warm", "cool", "done", "outline")),
                            "header_style", propEnum("展板标头风格", List.of("inline_divider", "bold_rule", "minimal")),
                            "collapsed", prop("boolean", "true折叠false展开"),
                            "auto_fit", prop("boolean", "create后聚焦")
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
                    "按用户模糊想法零成本检索平台画廊作品与运镜/光影案例，作为灵感素材节点铺在画布就近空地：show检索展示/refresh换一批/add_more追加/clear清空；需铺完后顺嘴问一句时可在同轮末尾并列补调 flow_clarify。",
                    obj(ordered(
                            "action", propEnum("动作", List.of("show", "refresh", "add_more", "clear")),
                            "theme", prop("string", "主题/风格/运镜/题材关键词"),
                            "count", prop("integer", "数量2-6"),
                            "keep_refs", strArray("保留的灵感编号如[\"图1\"]或[\"1\"]或节点短号"),
                            "add_count", prop("integer", "额外增加张数"),
                            "say", prop("string", "可选兼容：铺完灵感后的<=20字引导短问")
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
                    "只读查询指定或全部节点的完整提示词、文本卡完整正文、灵感图隐藏配方、正式素材库文档(mN)正文、参数与连线；需要核对长文或细节后再操作时先调用。",
                    obj(ordered(
                            "node_ids", strArray("可选：要查看的短号数组如[\"#1\",\"m5\"]；省略或[\"ALL\"]查焦点及主要节点")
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
                    "删除节点或清空画布（传[\"ALL\"]；无连线孤立单节点直删可撤销，带连线节点或清空全部标红待确认）。",
                    obj(ordered(
                            "node_ids", strArray("节点短号数组，清空画布传[\"ALL\"]")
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
                    "轻量口语出口（严格<=20字中文）：1) 单独澄清信息不足、光学冲突、BGM边界或颜色歧义；2) 与多卡立项/故事板或「操控+顺便问答/简短点评/边界提醒」同轮末尾并发补调1次，递出推进短问、陈述短答或提醒（纯明确操控保持静默，勿调本工具；严禁为挂话多建空壳文本卡）。visual_swatches 仅限画布画面/主体色相歧义（如“换成绿色/蓝色”），绝不用于“调亮一点”或展板 surface 换色。",
                    obj(ordered(
                            "question", prop("string", "严格<=20字的极简中文短问或陈述短答（含操控+顺便问答/简短点评/边界提醒时亦可同轮并列发1句<=20字短答；用中文产品名，禁英文内部模型ID）"),
                            "candidate_node_ids", strArray("候选短号数组"),
                            "visual_swatches", swatchArray("仅画布画面/主体色相歧义时必填：2-4个色卡素材节点[{label,color_hex}]，绝不用于调亮/曝光或展板surface换色")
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
            // 14. 全局检索定位（画布节点 + 项目正式素材 Vault）
            new ToolSpec(
                    "canvas_search_nodes",
                    "canvas.search_nodes",
                    "low",
                    true,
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
            // 16. 独立平面排版元素（无框章节标题/文字 + 横竖分割/引导线，语义相对定位由引擎自动对齐）
            new ToolSpec(
                    "canvas_layout_element",
                    "canvas.layout_element",
                    "low",
                    false,
                    "排版中",
                    0,
                    "在画布放置或清理独立平面排版元素（无框章节大标/说明文字 或 横竖分割/引导线），用于强化大分区或跨展板章节感（若节点刚成展板已带 bold_rule 标头勿重复加标题线）；传语义相对锚点(anchor)，前端自动算精确对齐坐标与跨度。",
                    obj(ordered(
                            "action", propEnum("动作", List.of("add", "clear")),
                            "kind", propEnum("元素类型：text独立无框文本 / divider分割引导线", List.of("text", "divider")),
                            "anchor", prop("string", "相对定位锚点：如 above:g1 / below:g1 / left:g1 / right:g1 / above:#1 / below:#1 / between:g1,g2 / canvas_top"),
                            "text", prop("string", "kind=text 时的无框正文或章节大标"),
                            "label", prop("string", "kind=divider 时可选居中短标题（如 Examples / 第一幕）"),
                            "size", propEnum("kind=text 字号档位", List.of("display", "title", "body", "caption")),
                            "bold", prop("boolean", "kind=text 是否加粗"),
                            "orientation", propEnum("kind=divider 方向", List.of("horizontal", "vertical")),
                            "weight", prop("integer", "kind=divider 线粗细 1 | 2 | 3 (px)"),
                            "tone", propEnum("受控暗房色板：primary纯白/subtle柔灰/warm暖琥珀/cool冷青/done定稿绿", List.of("primary", "subtle", "warm", "cool", "done"))
                    ), List.of("action"))
            )
    );

    private static final Map<String, ToolSpec> SPEC_BY_NAME;
    static {
        Map<String, ToolSpec> m = new LinkedHashMap<>();
        for (ToolSpec s : SPECS) {
            m.put(s.name(), s);
        }
        SPEC_BY_NAME = Collections.unmodifiableMap(m);
    }

    private static final List<Map<String, Object>> STATIC_OPENAI_TOOLS =
            Collections.unmodifiableList(SPECS.stream().map(ToolSpec::toOpenAiTool).toList());

    private static final List<Map<String, Object>> STATIC_MANIFEST =
            Collections.unmodifiableList(SPECS.stream().map(ToolSpec::toManifestEntry).toList());

    /** 返回 100% 静态不可变工具列表，保证 KV Prefix Cache 稳定命中 */
    public static List<Map<String, Object>> openAiTools() {
        return STATIC_OPENAI_TOOLS;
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
