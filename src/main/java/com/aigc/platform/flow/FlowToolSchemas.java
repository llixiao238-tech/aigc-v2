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
                    "新建文本展板（doc/table/board）或媒体生产卡（图/视频/配音/素材）。同轮共享 group_label 自动归入同板；空生成卡仅在准备生产时创建。",
                    obj(ordered(
                            "tool_id", prop("string", "text.note | image.generate | image.process | video.generate | video.process | audio.tts（未传 material_id 时必填）"),
                            "group_label", prop("string", "可选：展板名或已有分组短号(如 g2)；同轮共享同名自动同板"),
                            "doc_kind", propEnum("可选：text.note 形态 board展板(#主标/##节/正文/---/表格) / table表格卡 / doc长文档卡", List.of("board", "table", "doc")),
                            "label", prop("string", "可选：标题/编号"),
                            "count", prop("integer", "同质未命名卡数 1-16，默认 1"),
                            "content", prop("string", "仅 text.note 正文（Markdown 表格自动成表）"),
                            "prompt", prop("string", "正向画面/动作提示词或 audio.tts 纯台词"),
                            "sub_tool", prop("string", "image.process(edit/outpaint/upscale/crop/color_grade/relight) 或 video.process(edit/enhance；不支持lipsync/character_drive/video.crop)"),
                            "model", prop("string", "精确平台模型ID"),
                            "ratio", prop("string", "画幅比例（如 16:9 / 9:16 / 3:4 / 21:9）"),
                            "resolution", prop("string", "分辨率（图 1K/2K/4K；视频最高 4K，按模型上限收敛）"),
                            "duration_sec", prop("integer", "视频秒数（按所选模型支持范围，2-45）"),
                            "audio_on", prop("boolean", "可选：video.generate 是否保留原声，默认 true"),
                            "scale", prop("string", "可选：upscale/enhance 倍率 2x | 4x"),
                            "inputs", inputBindingArray("上游连线数组 [{source,slot}]"),
                            "material_id", prop("string", "可选：正式素材短号 mN"),
                            "connect_to", prop("string", "可选：配合 material_id 接入已有节点 #N"),
                            "slot", prop("string", "可选：配合 material_id+connect_to 指定目标槽位"),
                            "open_panel", prop("boolean", "是否展开面板"),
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
                    "原地修改已有节点(#N)或自由文本(tN)的正文、表格、提示词(支持 content_edits 多处替换)、标题、参数、换料或保留旧版对照。多卡共享参数或局部替换用 targets，逐卡改写画面须单卡调 target。",
                    obj(ordered(
                            "target", prop("string", "单节点(#N)、自由文本(tN)或 $FOCUS"),
                            "targets", strArray("批量共享参数或局部替换的短号数组（勿配整段 prompt 覆写多卡）"),
                            "prompt", prop("string", "覆盖单卡提示词"),
                            "prompt_replace_from", prop("string", "提示词局部替换原词"),
                            "prompt_replace_to", prop("string", "提示词局部替换新词"),
                            "content", prop("string", "覆盖文档/表格/自由文本正文"),
                            "content_append", prop("string", "末尾追加正文"),
                            "content_edits", contentEditArray("多处原子替换 [{from,to}]（同时支持文档/自由文本与提示词）"),
                            "label", prop("string", "重命名标题"),
                            "ratio", prop("string", "画幅比例"),
                            "resolution", prop("string", "分辨率"),
                            "duration_sec", prop("integer", "视频秒数（按所选模型支持范围，2-45）"),
                            "audio_on", prop("boolean", "video.generate 是否保留原声"),
                            "scale", prop("string", "upscale/enhance 倍率 2x | 4x"),
                            "model", prop("string", "精确平台模型ID"),
                            "sub_tool", prop("string", "process 二级工具（图 edit/outpaint/upscale/crop/color_grade/relight；视频 edit/enhance）"),
                            "swap_material_id", prop("string", "素材卡换料 mN"),
                            "keep_old_compare", prop("boolean", "改写前保留旧版对照（仅非 error 已出图节点）"),
                            "open_panel", prop("boolean", "展开/收起面板"),
                            "open_spatial_mask", prop("boolean", "打开涂抹蒙版")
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
                    "管理节点输入连线：add追加 | replace替换 | remove断开 | clear_all清空。",
                    obj(ordered(
                            "target", prop("string", "目标工具节点短号"),
                            "action", propEnum("add | replace | remove | clear_all", List.of("replace", "add", "remove", "clear_all")),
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
                    "复制指定节点开分支，可选继承上游连线并同步改参数或提示词。",
                    obj(ordered(
                            "target", prop("string", "源节点短号"),
                            "with_incoming_edges", prop("boolean", "是否继承上游线"),
                            "prompt", prop("string", "新提示词"),
                            "label", prop("string", "新标题"),
                            "ratio", prop("string", "画幅比例"),
                            "resolution", prop("string", "分辨率"),
                            "duration_sec", prop("integer", "视频秒数（按所选模型支持范围，2-45）"),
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
                    "管理分组/展板托盘：create新建、update改名/增删成员/折叠/切排布、ungroup解散。",
                    obj(ordered(
                            "action", propEnum("动作", List.of("create", "update", "ungroup")),
                            "group", prop("string", "update/ungroup 时填已有分组短号 g1 或组名"),
                            "node_ids", strArray("create 成员短号"),
                            "add_ids", strArray("update 移入成员"),
                            "remove_ids", strArray("update 移出成员"),
                            "label", prop("string", "分组/展板名"),
                            "layout", propEnum("排布：auto默认 / horizontal并排 / vertical纵排 / grid网格", List.of("auto", "horizontal", "vertical", "grid")),
                            "collapsed", prop("boolean", "true折叠 false展开"),
                            "auto_fit", prop("boolean", "完成后聚焦整板，默认 true")
                    ), List.of("action"))
            ),
            // 6. 平台画廊检索与灵感参考
            new ToolSpec(
                    "canvas_inspiration_board",
                    "canvas.inspiration_board",
                    "low",
                    false,
                    "寻灵感",
                    0,
                    "零成本检索平台画廊成品图/视频作视觉参考：show展示 / refresh换一批 / add_more追加 / clear清空；传 group_label+column=\"right\" 可并入当前展板右侧。",
                    obj(ordered(
                            "action", propEnum("动作", List.of("show", "refresh", "add_more", "clear")),
                            "theme", prop("string", "主题/风格/运镜/题材关键词"),
                            "count", prop("integer", "展示或追加数量 2-6"),
                            "group_label", prop("string", "可选：并入同一展板的 group_label"),
                            "column", propEnum("可选板内栏目：full / left / right", List.of("full", "left", "right")),
                            "keep_refs", strArray("保留的灵感编号如 [\"图1\"] 或节点短号")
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
                    "视口与选中控制：fit_all全览 / focus聚焦 / compare(2~4卡并排审看) / select(全选传[\"ALL\"]) / select_add / select_clear / zoom_in / zoom_out / reset_zoom / auto_layout整理。",
                    obj(ordered(
                            "mode", propEnum("动作", List.of("fit_all", "focus", "compare", "select", "select_add", "select_clear", "zoom_in", "zoom_out", "reset_zoom", "auto_layout")),
                            "target_ids", strArray("节点或分组短号数组，全选传 [\"ALL\"]"),
                            "group", prop("string", "focus 分组短号")
                    ), List.of("mode"))
            ),
            // 8. 只读节点详情观察
            new ToolSpec(
                    "canvas_inspect_nodes",
                    "canvas.inspect_nodes",
                    "low",
                    true,
                    "读稿中",
                    384,
                    "只读查询节点(#N)、展板(gN)、正式素材(mN)或专业技法正文(s1~s4及子章如s3/acting)；仅在 [画布拓扑] 信息不足或需翻阅专业技法时调用。",
                    obj(ordered(
                            "node_ids", strArray("可选：短号数组如 [\"#1\",\"g1\",\"m5\",\"s3\",\"s4/repair\"]；省略查主要节点")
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
                    "撤销（undo）或重做（redo）画布操作。",
                    obj(ordered(
                            "action", propEnum("操作", List.of("undo", "redo")),
                            "steps", prop("integer", "步数 1-5，默认 1")
                    ), List.of("action"))
            ),
            // 10. 预备运行
            new ToolSpec(
                    "canvas_prepare_run",
                    "canvas.prepare_run",
                    "high",
                    false,
                    null,
                    0,
                    "预备运行生成任务（高亮待确认，不直接扣费）；支持 [\"ALL\"] 与分组短号 [\"g1\"]。",
                    obj(ordered(
                            "node_ids", strArray("节点或分组短号数组，全部传 [\"ALL\"]")
                    ), List.of("node_ids"))
            ),
            // 11. 删除确认
            new ToolSpec(
                    "canvas_delete_nodes",
                    "canvas.delete_nodes",
                    "high",
                    false,
                    null,
                    0,
                    "删除节点(#N)、自由文本(tN)或清空画布（传 [\"ALL\"]）。勿传分组短号 gN；务必填写简短 reason 向用户说明删除原因。",
                    obj(ordered(
                            "node_ids", strArray("节点(#N)或自由文本(tN)短号数组，清空传 [\"ALL\"]"),
                            "reason", prop("string", "删除原因（<=20字，展示给用户确认）")
                    ), List.of("node_ids"))
            ),
            // 12. 轻量统一口语出口
            new ToolSpec(
                    "flow_clarify",
                    "flow.clarify",
                    "low",
                    false,
                    null,
                    0,
                    "唯一口语出口（严格 <=20 字）：用于歧义反问、接住情绪、拦高成本，或在写操作末尾并列补 1 句轻推进短问。",
                    obj(ordered(
                            "question", prop("string", "严格 <=20 字短问或短答（禁内部模型ID）"),
                            "candidate_node_ids", strArray("候选短号数组"),
                            "visual_swatches", swatchArray("仅色相歧义时填 2-4 个色卡 [{label,color_hex}]")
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
                    "看图分析无标签图片的风格、配色、构图与画面内容，或提取光色质感、审片排查一致性。",
                    obj(ordered(
                            "target", prop("string", "图片节点短号"),
                            "question", prop("string", "风格、光影或画面问题")
                    ), List.of("target", "question"))
            ),
            // 14. 全局检索定位
            new ToolSpec(
                    "canvas_search_nodes",
                    "canvas.search_nodes",
                    "low",
                    false,
                    null,
                    0,
                    "按核心短词（角色名/镜头号/模态）跨画布与素材库检索并高亮聚焦；first_only=true 定位首次出现项。",
                    obj(ordered(
                            "query", prop("string", "核心检索短词"),
                            "modality", propEnum("可选模态过滤", List.of("ALL", "IMAGE", "VIDEO", "AUDIO", "DOC")),
                            "first_only", prop("boolean", "是否仅聚焦首次出现项"),
                            "pull_from_vault", prop("boolean", "素材库命中时自动拉上画布，默认 true")
                    ), List.of("query"))
            ),
            // 15. 音视频播控、打点、摄像头录制与剪辑台
            new ToolSpec(
                    "canvas_media_control",
                    "canvas.media_control",
                    "low",
                    false,
                    null,
                    0,
                    "音视频播控(play/pause)、打出入点(mark_in/mark_out/clear_marks)、全屏预览(hero_preview/exit_hero_preview)、摄像头录制(open_webcam)及剪辑台(timeline_open/import/sync_durations/seek/export_mp4/jianying/srt)。",
                    obj(ordered(
                            "action", propEnum("动作", List.of("play", "pause", "mark_in", "mark_out", "clear_marks", "open_webcam", "hero_preview", "exit_hero_preview", "timeline_open", "timeline_import", "timeline_sync_durations", "timeline_seek", "timeline_export_mp4", "timeline_export_jianying", "timeline_export_srt")),
                            "target", prop("string", "可选：单个媒体节点短号，默认 $FOCUS"),
                            "targets", strArray("可选：timeline_import 指定多个节点或分组短号"),
                            "time_sec", prop("number", "可选：指定秒数")
                    ), List.of("action"))
            ),
            // 16. 独立平面排版元素
            new ToolSpec(
                    "canvas_layout_element",
                    "canvas.layout_element",
                    "low",
                    false,
                    "排版中",
                    0,
                    "在画布空白区放置或清理独立自由文本/分割线（仅用于新建独立标题/批注/分区；修改已有展板文字必须用 canvas_update_node 传 tN）。",
                    obj(ordered(
                            "action", propEnum("动作", List.of("add", "clear")),
                            "kind", propEnum("text自由文本 / divider分割线", List.of("text", "divider")),
                            "group_label", prop("string", "可选：新建展板托盘名"),
                            "column", propEnum("可选板内栏目：full / left / right", List.of("full", "left", "right")),
                            "size", propEnum("字号：display主标题(限短题) / title章节标 / body正文(默认长文)", List.of("display", "title", "body")),
                            "orientation", propEnum("分割线方向", List.of("horizontal", "vertical")),
                            "text", prop("string", "自由文本内容（勿写 Markdown # 井号）"),
                            "anchor", prop("string", "可选：相对锚点如 above:g1 / below:g1 / between:g1,g2"),
                            "group", prop("string", "可选：纳入已有分组短号 g1")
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
            "交棒导演深脑（服务端无缝切换）。凡涉及剧情/正文/表格/提示词增删改、从零构思、创意审片或模糊意图，直接调用。",
            obj(ordered(
                    "mode", propEnum("direct常规上下文调整与整理 / think从零构思与深度重构", List.of("direct", "think")),
                    "reason", prop("string", "极简交棒原因（<=15字）")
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
                                "duration_sec", prop("integer", "视频秒数（按所选模型支持范围，2-45）"),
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
                                "duration_sec", prop("integer", "视频秒数（按所选模型支持范围，2-45）"),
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
            } else if ("canvas_duplicate_node".equals(s.name())) {
                ToolSpec fastDup = new ToolSpec(
                        s.name(), s.mcpName(), s.riskLevel(), s.readOnly(), s.stageLabel(), s.thinkingBudgetHint(),
                        "仅复制节点开分支并调整机械参数（改写画面提示词请调 handoff_to_director）。",
                        obj(ordered(
                                "target", prop("string", "源节点短号"),
                                "with_incoming_edges", prop("boolean", "是否继承上游线"),
                                "label", prop("string", "新标题"),
                                "ratio", prop("string", "画幅比例"),
                                "resolution", prop("string", "分辨率"),
                                "duration_sec", prop("integer", "视频秒数（按所选模型支持范围，2-45）"),
                                "model", prop("string", "精确平台模型ID")
                        ), List.of("target"))
                );
                fastList.add(fastDup.toOpenAiTool());
            } else {
                fastList.add(s.toOpenAiTool());
            }
        }
        STATIC_FAST_OPS_TOOLS = Collections.unmodifiableList(fastList);

        // 2. 深轨导演精简创作工具集（9 工具，零机械操控噪音）
        List<ToolSpec> directorSpecs = List.of(
                new ToolSpec(
                        "canvas_create_tool_node", "canvas.create_tool_node", "low", false, "落卡中", 0,
                        "新建展板(doc_kind=board，标准 Markdown 输出)、表格卡(table)、文档卡(doc)或媒体生产卡（空生成卡仅准备生产时创建；已有素材传 material_id）。同主题共用同一 group_label（追加入既有板可传 gN）。",
                        obj(ordered(
                                "tool_id", prop("string", "text.note | image.generate | video.generate | audio.tts"),
                                "group_label", prop("string", "展板名或已有分组短号 gN"),
                                "doc_kind", propEnum("board展板(#主标/##节/正文/---/表格) / table表格 / doc文档", List.of("board", "table", "doc")),
                                "label", prop("string", "标题"),
                                "content", prop("string", "text.note Markdown 正文"),
                                "prompt", prop("string", "正向画面/动作提示词或配音纯台词"),
                                "model", prop("string", "精确平台模型ID"),
                                "ratio", prop("string", "画幅比例"),
                                "resolution", prop("string", "分辨率（图 1K/2K/4K；视频最高 4K，按模型上限收敛）"),
                                "duration_sec", prop("integer", "视频秒数（按所选模型支持范围，2-45）"),
                                "audio_on", prop("boolean", "视频保留原声"),
                                "inputs", inputBindingArray("上游连线 [{source,slot}]"),
                                "material_id", prop("string", "正式素材短号 mN")
                        ), List.of())
                ),
                new ToolSpec(
                        "canvas_update_node", "canvas.update_node", "low", false, "修改中", 0,
                        "原地修改已有节点(#N)或自由文本(tN)的正文、表格、提示词、标题、画幅/模型或保留旧版对照。修改已有展板内容必须用本工具原地改写。",
                        obj(ordered(
                                "target", prop("string", "单节点(#N)或自由文本(tN)"),
                                "targets", strArray("批量共享参数或局部替换的短号数组"),
                                "content", prop("string", "覆盖正文/表格/自由文本（纯自由文本勿带 Markdown #）"),
                                "content_append", prop("string", "末尾追加"),
                                "content_edits", contentEditArray("多处原子替换 [{from,to}]（支持文档/自由文本与提示词）"),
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
                        "在画布空白区放置独立标题或分割线（修改已有展板内文本必须用 canvas_update_node 传 tN，勿用本工具叠加新段落）。",
                        obj(ordered(
                                "action", propEnum("add|clear", List.of("add", "clear")),
                                "kind", propEnum("text|divider", List.of("text", "divider")),
                                "group_label", prop("string", "归属新展板名"),
                                "column", propEnum("full|left|right", List.of("full", "left", "right")),
                                "size", propEnum("display|title|body", List.of("display", "title", "body")),
                                "orientation", propEnum("horizontal|vertical", List.of("horizontal", "vertical")),
                                "text", prop("string", "文本内容（勿写 Markdown #）"),
                                "group", prop("string", "已有分组短号 g1")
                        ), List.of("action"))
                ),
                new ToolSpec(
                        "canvas_inspiration_board", "canvas.inspiration_board", "low", false, "寻灵感", 0,
                        "零成本检索平台画廊成品图/视频作视觉参考；传 group_label+column=\"right\" 并入当前展板右侧。",
                        obj(ordered(
                                "action", propEnum("show|refresh|add_more|clear", List.of("show", "refresh", "add_more", "clear")),
                                "theme", prop("string", "主题/风格/运镜关键词"),
                                "count", prop("integer", "数量 2-6"),
                                "group_label", prop("string", "可选：并入同一展板的 group_label"),
                                "column", propEnum("full|left|right", List.of("full", "left", "right")),
                                "keep_refs", strArray("保留的灵感图如 [\"图1\"]")
                        ), List.of("action"))
                ),
                new ToolSpec(
                        "canvas_group_manage", "canvas.group_manage", "low", false, "排版中", 0,
                        "将卡片归组、改名、切排布(auto|horizontal|vertical|grid)或解散托盘。",
                        obj(ordered(
                                "action", propEnum("create|update|ungroup", List.of("create", "update", "ungroup")),
                                "group", prop("string", "已有分组 g1 或组名"),
                                "node_ids", strArray("成组成员短号"),
                                "add_ids", strArray("移入成员"),
                                "remove_ids", strArray("移出成员"),
                                "label", prop("string", "展板名"),
                                "layout", propEnum("auto|horizontal|vertical|grid", List.of("auto", "horizontal", "vertical", "grid"))
                        ), List.of("action"))
                ),
                new ToolSpec(
                        "canvas_delete_nodes", "canvas.delete_nodes", "high", false, null, 0,
                        "删除旧节点(#N)或自由文本(tN)，勿传 gN；删旧建新须同轮并发，并填写简短 reason 告知用户原因。",
                        obj(ordered(
                                "node_ids", strArray("短号数组，清空传 [\"ALL\"]"),
                                "reason", prop("string", "删除原因（<=20字，展示给用户确认）")
                        ), List.of("node_ids", "reason"))
                ),
                new ToolSpec(
                        "canvas_inspect_nodes", "canvas.inspect_nodes", "low", true, "读稿中", 384,
                        "只读查看节点(#N)、展板(gN)、素材文档(mN)或专业技法正文(s1~s4及子章如s3/acting)；仅在 [画布拓扑] 信息不足或需翻阅专业技法时调用。",
                        obj(ordered("node_ids", strArray("短号数组如 [\"#1\",\"g1\",\"m5\",\"s3\",\"s4/repair\"]")), List.of())
                ),
                new ToolSpec(
                        "toolbox_analyze_image_style", "toolbox.analyze_image_style", "toolbox", true, "识图中", 384,
                        "按需识别图片节点的光影、配色、构图或审片一致性。",
                        obj(ordered("target", prop("string", "图片短号 #N"), "question", prop("string", "要看的问题")), List.of("target", "question"))
                ),
                new ToolSpec(
                        "flow_clarify", "flow.clarify", "low", false, null, 0,
                        "唯一口语出口（严格 <=20 字）：歧义反问、接住情绪，或写操作末尾并列补 1 句轻推进短问。",
                        obj(ordered(
                                "question", prop("string", "严格 <=20 字短问或短答"),
                                "candidate_node_ids", strArray("候选短号"),
                                "visual_swatches", swatchArray("仅色相歧义时填 2-4 个色卡")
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
