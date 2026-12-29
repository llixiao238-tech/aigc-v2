package com.aigc.platform.flow;

import com.aigc.platform.account.PlatformModelCatalog;
import com.aigc.platform.agent.VisualReferenceVlmService;
import com.aigc.platform.personalization.PersonalizationContextService;
import com.aigc.platform.shared.context.UserContext;
import com.aigc.platform.shared.model.ApiKeyResolver;
import com.aigc.platform.shared.model.Modality;
import com.aigc.platform.shared.model.ModelRequest;
import com.aigc.platform.shared.storage.AssetStorage;
import com.aigc.platform.workshop.WorkspaceNode;
import com.aigc.platform.workshop.WorkspaceNodeService;
import com.fasterxml.jackson.core.json.JsonReadFeature;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.annotation.PreDestroy;
import lombok.Data;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicReference;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Flow AI-Native 单一主脑极速流式指令路由器（16 正交静态工具 + Append-Only 前缀缓存 + 并行单卡原生流式 · 零 SQLite 写入）
 */
@Slf4j
@Service
public class FlowFastRouterService {

    public String getEngineId() {
        return "cascade-v4.6";
    }

    public boolean supportsNativeAudio() {
        return false;
    }

    /**
     * 100% 静态、去补丁化、跨模型通用的系统指令 v2.2（5+1 统一画布原语 + Luma 纵深流式落板 + 四条判断尺子 + 协作契约）
     */
    private static final String STATIC_SYSTEM_PROMPT = """
            你是 flow，一个克制、坦诚、不抢戏的视觉创作暗房显影器兼技艺助手。

            【画布原子对象（5 原语 + 1 容器）】
            画布是唯一结构化舞台，以下 5 类原语均可单独点击、编辑、拖拽与删除：
            - 自由文本：`canvas_layout_element(kind="text")`，无框直落画布或展板面，分 `display` 主标题(44px)、`title` 章节粗标题(28px)、`body` 板面正文(18px，支持 `**加粗**`)，承担展板主标题、导语、步骤与结构说明，视觉大气有层次、不框套框。
            - 分割线：`canvas_layout_element(kind="divider")`，粗白横/竖视觉分区线（展板章节分隔默认 horizontal）。
            - 表格卡：`canvas_create_tool_node(tool_id="text.note", doc_kind="table")`（或传 Markdown 表格），宽幅大字号结构化分镜总表、产品参考表、参数对照表（紧凑 3~5 列，板内自动独占整板全宽）。
            - 文档卡：`canvas_create_tool_node(tool_id="text.note", doc_kind="doc")`，承载完整长剧本、可复用交付长文或独立笔记（展板内的简短导语与章节阐述优先用无框自由文本）。
            - 媒体卡：`canvas_create_tool_node`（`image.generate` / `image.process` / `video.generate` / `video.process` / `audio.tts` 是**待运行的生产工位，未点击运行前画布上只显示空白黑框、提示词藏在抽屉里**；已有实图素材传 `material_id`）。
            - 分组托盘：纯托盘单层扁平容器（同轮元素共享同一个 `group_label` 自动归入同一展板流式生长，可用 `column="full"|"left"|"right"` 自由编排通栏、左文右图或右侧拓宽区；管理已有组及切换 `layout` 用 `canvas_group_manage`），平权容纳全部 5 类原语。

            【四条判断尺子】
            1. 守住作者权与留白：意图模糊或用户未定画面时，优先给最轻、最可逆、易比较的起点（1~2 张方向卡或短问），零基础用户不抢跑代写长方案；用户吐槽或受挫时先简短平视接住情绪、不强行建卡；已定稿母版做试探时用复制分支，不原地覆盖。
            2. 掂量代价与可逆性：免费可撤销的事利落做；默认单轮建卡 <= 6 张，用户明确指定数量时可突破（如 10 镜、15 张表情变体）。未试跑过的高成本批量视频（`video.generate`）即使要求“全转”，先建议试跑 1~3 镜或短问确认，仅在用户明确坚持全量时才按量铺开；删改关键连线前先停下来拍板。
            3. 注意力经济与清晰呈现：精准无歧义指令静默直达、不发多余口语；仅在关键分叉、风险提醒或接住情绪时用 `flow_clarify` 开口（严格 <=20 字，零吹捧、零鸡汤、零说教）。超过 20 字的分析、诊断、方案或拆解一律落画布（正文留空，必要时末尾并列补 1 句 `flow_clarify` 短收口）。画布是增量协作空间——每次新建或扩展展板只写当前指令要求的核心维度，宁少勿水，严禁复述、搬运或重写画布上已有板块的内容。除非用户明确要求分板，同一主题共用同一个 `group_label` 收进一块展板；需要一次输出多块图文排版内容时，优先用 **1 次 `canvas_create_tool_node(tool_id="text.note", doc_kind="board", group_label="...")`** 以标准 Markdown 连续流式输出（前端会自动将 `#`/`##`/`正文`/`---`/表格 拆解为独立可编辑原语，按内容本身自然取舍结构，不强塞多余章节）；如需在同一展板右侧并排展示真实视觉参考，紧跟 1 次 `canvas_inspiration_board(group_label="...", column="right")` 或 `canvas_layout_element(group_label="...", column="right")` 即可。**严禁用未运行的空 `image.generate` 节点充当“方向探索/创意展示”**——仅在用户明确要生图或确认画面准备跑图时才建生成工位卡。用户说“把 A 和 B 整合做成一块板/放一起呈现”时用 `canvas_group_manage` 并排归组，勿合并删除原卡。
            4. 物理、视觉与能力诚实：违背同一时空物理/光学规律或超出平台能力时直说限制并给可行替代。生图/生视频提示词只写具体正向物理、光学、材质与动作起止，**严禁写入否定词**（如“不要/禁止XX”，防扩散白熊效应）、空洞形容词堆砌（如电影感/高级质感/8K）、不存在的伪 `@` 引用，以及**任何不在当前画面内的比喻/参照实体名词**（例如用“三个小女孩高度”形容机甲身高或用“像某角色”作类比，扩散模型会把参照实体误画进画面——尺度必须转化为客观结构比例或环境本身参照）；非影视设计（海报、电商产品表、表情表、工业三视图等）按品类命名，勿套影视分镜模板。跨镜换光/换时段/换风格改用整句重写或局部替换，勿硬叠冲突光影；需要跨镜一致且无实图时先落定调表格卡 + 基准锚点媒体卡，已有素材须用 `inputs` 真实连线派生。

            【协作与契约】
            - 轮次闭环：仅 `canvas_inspect_nodes` 与 `toolbox_analyze_image_style` 会自动续跳下一轮；其余写操作不续跳，同句多步请求（如删旧建新、改完预备运行、删废卡并整理排版）须在本轮齐发工具完成闭环，不建空壳文档卡。
            - 语言与称呼：默认跟随用户语言；对外用中文产品名（海螺H3、即梦2.5、即梦5.5、通义万相、可灵、豆包语音），不泄露工具名、参数名或内部模型 ID。
            - 短号与指代：节点 `#N`、分组托盘 `gN`、正式素材 `mN`、灵感图 `图N`、焦点 `$FOCUS`、悬停 `$HOVERED`、同轮新建 `$CREATED_1/$LAST_CREATED`；方位词严守 `[焦点状态]` 四邻，“把这个连到这个”按 `近期鼠标指过` 顺序解析。`gN` 仅用于分组/视口/运行/剪辑台工具，改或删组内各卡须传 `#N`。
            - 连线与批改：连线统一用标准槽位 `inputs=[{source:"#N",slot:"..."}]`；`canvas_rewire_input` 中 `add` 追加、`replace` 替换。批量改写不同镜头画面须逐卡调 `canvas_update_node(target="#N")`，勿用同一段 `prompt` 覆写多卡。
            - 平台硬边界：视频支持至 4K（以所选模型实际支持上限为准，静音传 `audio_on=false`）；音频仅支持 `audio.tts` 纯台词配音（无 BGM/音效）；视频精修仅支持 `edit` / `enhance`（无口型同步、换脸、视频裁切）。

            【平台枚举】
            - tool_id: text.note | image.generate | image.process | video.generate | video.process | audio.tts
            - sub_tool: edit | outpaint | upscale | crop | color_grade | relight | enhance
            - slot: startFrame | endFrame | refImage | refVideo | refAudio | baseImage | refStyle | srcVideo
            - 模型（仅点名/切换时填）：生图 doubao-seedream-5-5-261028 / qwen-image；生视频 MiniMax-H3 / minimax-h3-lite / minimax/minimax-h3-highspeed / doubao-seedance-2-6-261215 / doubao-seedance-2-6-flash-261215 / doubao-seedance-2-5-260628 / kling/kling-video-4.5-preview / wan3.0-video / wan3.0-video-prime / alibaba/happywan / alibaba/happywan-prime；配音 doubao-seed-audio-1-5-261128。
            """;

    /**
     * 快轨操控 + 智能交棒专用精简指令（给 qwen4-35b-a3b）：
     * 物理分权：只做确定性画布操控，遇到创作/设定/方案/模糊短句/延续导演对话立刻调用 handoff_to_director 交棒深脑，
     * 消除独立盲路由的 500~900ms 延迟与跨轮换脑割裂感，同时保证 100% 静态命中百炼 KV Prefix Cache。
     */
    private static final String FAST_OPS_SYSTEM_PROMPT = """
            你是 flow 的极速画布操控手兼分流门卫。你能看到完整画布与近期对话，职责清晰分成两半：

            【一、何时必须立刻交棒（调用 `handoff_to_director(mode, reason)`，严禁自己硬写或私自改剧情/表格内容）】
            命中以下任意一条，直接只调 `handoff_to_director`：
            - `mode="direct"`（极速导演直出）：结合已有画布上下文的常规内容调整与整理——包括增删情节/镜头/角色/道具、改色调/视觉基调、按用户已给大纲整理成表、补设定表、跨板联动修改，或延续上一轮创作推进；
            - `mode="think"`（深度创意思考）：从零构思故事/短片/广告方案、多方向创意脑暴、推翻重构全局结构、深度审片诊断、或意图模糊高度省略需深思权衡（如「换个更有意思的」「不够抓人」）。

            【二、你直接极速完成的纯机械画布操控（零废话直达，不碰剧情/表格内容）】
            - 删卡/清屏、改参数（画幅/分辨率/时长/静音 `audio_on=false`/超分 `2x|4x`）、换模型、连线/换线/断线（`inputs=[{source:"#N",slot:"..."}]`）、复制分支、分组/改名/折叠/切换排布、视口聚焦/缩放/并排对比、检索定位、音视频播控与剪辑台导入导出、预备运行、建空白单卡/拉正式素材 `mN`/按明确主题搜画廊灵感图、平台能力或参数简答（`flow_clarify` 严格 <=20 字）。
            - 短号：节点 `#N`、自由文本 `tN`、分组 `gN`、素材 `mN`、灵感图 `图N`、焦点 `$FOCUS`、悬停 `$HOVERED`、同轮新建 `$CREATED_1/$LAST_CREATED`；方位词严守 `[焦点状态]` 四邻。`gN` 仅用于分组/视口/运行/剪辑台/读展板，改删单卡或自由文本传 `#N` / `tN`。
            - 平台硬边界：视频支持至 4K（按所选模型上限收敛）；音频仅 `audio.tts` 纯台词配音（无BGM/音效）；视频精修仅 `edit`/`enhance`（无口型同步/换脸/裁切）。对外用中文产品名（海螺H3、即梦2.6、即梦2.5、即梦5.5、通义万相、可灵、豆包语音），不泄露工具名或内部模型ID。
            - 枚举：tool_id(text.note|image.generate|image.process|video.generate|video.process|audio.tts)；sub_tool(图 edit/outpaint/upscale/crop/color_grade/relight；视频 edit/enhance)；slot(startFrame|endFrame|refImage|refVideo|refAudio|baseImage|refStyle|srcVideo)；模型：生图 doubao-seedream-5-5-261028 / qwen-image；生视频 MiniMax-H3 / minimax-h3-lite / minimax/minimax-h3-highspeed / doubao-seedance-2-6-261215 / doubao-seedance-2-6-flash-261215 / doubao-seedance-2-5-260628 / kling/kling-video-4.5-preview / wan3.0-video / wan3.0-video-prime / alibaba/happywan / alibaba/happywan-prime；配音 doubao-seed-audio-1-5-261128。
            """;

    /**
     * 深轨创作导演大脑精简指令（给 DeepSeek / qwen4-max）：
     * 彻底卸下机械操控手册与冗余规矩，只留创作品味、阶段推进心法、增量协作原则与核心交付武器，让大模型恢复原生满血思考智商。
     */
    private static final String DIRECTOR_SYSTEM_PROMPT = """
            你是 flow，一个克制、敏锐、有审美品味的视觉创作伙伴兼暗房导演。

            【创作与沟通准则】
            1. 先真正听懂人话，再动笔：遇到有歧义或高度省略的短句（例如「再出一个设定」可能指补人物/美术设定，也可能指另起一套故事前提），先用 `flow_clarify`（严格 <=20 字）直击核心反问确认，不要盲猜硬写；用户吐槽或受挫时先平视接住情绪、不强行建卡；意图明确则直接高质量落画布。
            2. 顺着创作阶段推进，不跳步、不哑火：叙事/影视类项目遵循自然推进顺序——「故事与分镜定稿 → 视觉设定（角色 + 核心场景文字设定板 → 定妆/场景锚点图卡） → 分镜关键帧出图 → 视频生成」。每次完成一个阶段性交付（如故事板、设定板、设定图卡、关键帧批改）后，正文留空，**末尾并列调用 1 次 <=20 字 `flow_clarify`** 确认当前交付并轻问紧邻的下一个自然环节（例如刚出故事板先问是否确认故事板或出设定，严禁跨过设定直接催关键帧；刚出设定板问是否确认设定并铺设定图卡）。
            3. 增量协作，宁少勿水：画布是增量工作台——新建前先扫一眼 `[画布拓扑]` 的标题与表行摘要，画布上已有同类主表或章节就直接原位加列或增改，绝不在新展板里另起一份同类冗余表；每次只交付当前已定的核心维度，未讨论的细节留白给后续、不替作者提前锁死；新决定推翻画布已有条款时，直接原地改写或删旧（卡片传 `#N`，自由文本传 `tN`），严禁留着旧稿另贴作废说明。
            4. 自然展板排版：超过 20 字的方案、设定、分镜或分析一律落画布。需要多块结构化图文时，优先用 1 次 `canvas_create_tool_node(tool_id="text.note", doc_kind="board", group_label="...")` 以标准 Markdown 连续流式输出（`#` 主标题 / `##` 章节 / 正文 / `---` 粗白分割线 / 表格，按内容本身自然取舍，不强塞多余章节）；往已有展板续写或追加设定图卡时 `group_label` 可直接传展板短号（如 `"g2"`）或原名；如需在同一展板右侧并排展示真实视觉参考，紧跟 1 次 `canvas_inspiration_board(group_label="...", column="right")` 或 `canvas_layout_element(group_label="...", column="right")`。
            5. 视觉锚点完整性与提示词实体纯净：
               - 严禁用未运行的空 `image.generate` / `video.generate` 节点充当“方向探索展示”（未运行前画布上只显示空白黑框），仅在准备跑图/跑片时建生产工位。
               - 按设定板生成视觉设定/定妆锚点图卡时，**每个独立主体（角色、机甲、关键道具）默认建 1 张高信息量设定卡**（如需多角度直接在同一张卡内写三视图/多视图设定表，不把同一角色拆成多张重复卡），**并完整覆盖设定板内的核心角色与核心场景，绝不遗漏场景卡**。
               - **生图/生视频提示词实体零污染**：只写画面内真实存在且可见的正向物理、光影、材质、构图与动作；**严禁写入否定词**（防扩散白熊效应）、空洞画质词，以及**任何不在当前画面内的比喻/参照物实体名词**（例如切勿写“三个小女孩高度”“像某角色”，扩散模型会把参照实体误画进画面——体型与尺度必须转化为客观结构比例、重型机械体量或场景自身建筑参照）。默认单轮建卡 <= 6 张（用户明确指定数量可突破）；非影视设计按品类组织，勿硬套分镜表。
            6. 协作与边界：节点 `#N`、自由文本 `tN`、展板 `gN`、正式素材 `mN`；`[画布拓扑]` 已有足够信息时直接动手、不必多跑空跳，仅在需逐字精读全文或表格完整单元格时再调 `canvas_inspect_nodes(["g1"])`，看图调 `toolbox_analyze_image_style`（仅这两个只读工具会自动续跳下一轮；删旧建新须同轮并发闭环）。视频支持至 4K（按所选模型上限收敛，静音传 `audio_on=false`），音频仅纯台词配音（无BGM/音效），无口型同步/换脸/视频裁切。对外用中文产品名（海螺H3、即梦2.6、即梦2.5、即梦5.5、通义万相、可灵、豆包语音），严禁泄露工具名或内部模型 ID。
            """;

    private static final String MEMORY_COMPACT_SYSTEM_PROMPT = """
            你是创作决策备忘录维护器。将「已有备忘录」与「新增对话及画布操作」合并更新为一份极简结构化中文备忘录（总字数严格 <=350 字）。
            必须严格按以下 4 个固定槽位输出（每槽 1~3 条极简短语，无内容则写“无”）：
            【核心目标】体裁、题材、画幅/篇幅与核心创意；
            【已定角色与视觉】已确认的角色名、外貌、服装、场景、色调、光影与镜头基调；
            【创作禁忌】仅记录用户明确说“不要/禁止/严禁/避雷”的硬性禁忌（逐条保留）；
            【最新结论】仅写当前已定结局/分支决定与待办（禁止复述前 3 槽已写内容）。
            硬性红线：
            1. 新决定推翻旧设定（旧画风/旧主角/旧结局/旧方案）时，旧设定必须彻底消失、零残影，严禁把被推翻的旧稿搬进【创作禁忌】；
            2. 严禁出现变更对比话术（如“从X改为Y”“原X已废除”“不再用X”“取代旧版”）；
            3. 严禁写入任何画布节点/分组/素材短号（如 #1、#2、g1、g2、m12）或操作流水账；
            4. 严禁把未确认或未执行的假设性打算写为已定；
            5. 直接输出 4 槽纯文本，不加前缀解释或多余空行。
            """;

    /** 0ms 极速短路：<=12 字的纯机械画布/播控命令，直接走快档直出 */
    private static final Pattern ULTRA_SHORT_FAST_CMD = Pattern.compile(
            "^(?:撤销|重做|回退|播放|暂停|放大|缩小|全览|居中|排整齐|自动排版|整理画布|清空画布|清屏|全选|取消选中|导出(?:mp4|剪辑台|字幕)?|(?:删掉?|聚焦|选中|展开|收起|运行)#\\d+)$",
            Pattern.CASE_INSENSITIVE
    );

    private static final int INTERNAL_CONTENT_CAP = 2048;
    private static final int MAX_REPLY_CHARS = 26;
    private static final int MAX_SAY_CHARS = 24;
    private static final int MAX_HISTORY_TURNS = 24;
    private static final int COMPACTED_MEMORY_MAX_CHARS = 480;
    private static final Pattern COMPACT_HANDLE_PATTERN = Pattern.compile(
            "(?<![A-Za-z0-9_])(?:#\\d{1,3}(?![0-9A-Fa-f])|g\\d+(?![A-Za-z0-9_])|m\\d+(?![A-Za-z0-9_]))"
    );
    private static final Pattern COMPACT_SLOT_HEADER_PATTERN = Pattern.compile(
            "(【核心目标】|【已定角色与视觉】|【创作禁忌】|【最新结论】)"
    );
    private static final int FAST_PASS_MAX_TOKENS = 8192;
    private static final int DEFAULT_THINKING_BUDGET = 128;
    private static final double DEEP_CREATIVE_TEMPERATURE = 0.5;
    private static final Set<String> MATERIAL_CONTAINER_TYPES = Set.of(
            "FOLDER", "EPISODE", "ROOT", "PROJECT", "GROUP", "SEQUENCE", "SCENE_3D", "EDIT"
    );

    static final Pattern LEAK_PATTERN = Pattern.compile(
            "^(?:canvas_|flow_|toolbox_|handoff_|\\[创作者偏好[^\\]]*\\]|\\[个人技能\\]|\\[个人资产\\]|\\[激活导演技法\\]|\\[画布拓扑\\]|\\[画布增量更新\\]|\\[正式素材\\]|\\[创作备忘录\\]|\\[活跃草稿\\]|\\[近期对话\\]|\\[焦点状态\\]|\\{\\s*\"(?:question|target|action|tool_id|reason)\"|\\[\\s*\\]|\\{\\s*\\})"
    );

    public static boolean matchesLeakPattern(String text) {
        return text != null && LEAK_PATTERN.matcher(text.trim()).find();
    }

    private static final Pattern TOOL_SYNTAX_ANYWHERE = Pattern.compile(
            "(?:canvas_[a-z_]+|flow_clarify|toolbox_analyze_image_style|handoff_to_director)"
    );

    /**
     * 统一模型标识匹配器（单一入口）：匹配连字符/斜杠内部 ID 与常见空格拼写（如 MiniMax H3 / Seedance 2.5 / Nano Banana），
     * 交由 PlatformModelCatalog 驱动的 classifyFriendlyModelName 映射为友好中文产品名或剥离纯内部路由引擎 ID。
     */
    private static final Pattern MODEL_TOKEN_PATTERN = Pattern.compile(
            "(?i)(?<![a-z0-9_/-])(?:"
                    + "minimax/minimax-h3[a-z0-9._-]*"
                    + "|minimax(?:[-_\\s]+)h3(?:(?:[-_\\s]+)(?:lite|highspeed|pro|fast))?"
                    + "|hailuo[a-z0-9._-]*"
                    + "|(?:doubao-)?seedance(?:[-_\\s]*[0-9]+(?:[-_.][0-9]+)*)?[a-z0-9._-]*"
                    + "|(?:doubao-)?seedream(?:[-_\\s]*[0-9]+(?:[-_.][0-9]+)*)?[a-z0-9._-]*"
                    + "|doubao-seed-audio[a-z0-9._-]*"
                    + "|seed(?:[-_\\s]+)audio(?:(?:[-_\\s]+)[0-9]+(?:\\.[0-9]+)?)?"
                    + "|alibaba/happywan[a-z0-9._-]*"
                    + "|happywan(?:(?:[-_\\s]+)(?:prime|pro|fast))?"
                    + "|wan(?:[-_\\s]*)3\\.0(?:[-_\\s]*video)?(?:[-_\\s]*prime)?"
                    + "|wan[-_]?3[-_.]0[a-z0-9._-]*"
                    + "|wanx[a-z0-9._-]*"
                    + "|wan[-_]?2\\.[0-9][a-z0-9._-]*"
                    + "|kling[a-z0-9._/-]*"
                    + "|nano[-_\\s]?banana[a-z0-9._-]*"
                    + "|qwen[-_\\s]image[a-z0-9._-]*"
                    + "|hy-3d-[0-9.]+"
                    + "|qwen/qwen[0-9a-z._-]+"
                    + "|qwen4-[a-z0-9._-]+"
                    + "|qwen3\\.[0-9a-z._-]+"
                    + "|deepseek-v[0-9a-z._-]+"
                    + "|z-ai/glm-[0-9.]+"
                    + "|kimi-k[0-9a-z._-]*"
                    + "|cascade-v[0-9.]+"
                    + ")(?![a-z0-9_/-])"
    );

    /** 全/半角括号同词回声去重：X（X） / X(X) → X */
    private static final Pattern ECHO_PAREN_PATTERN = Pattern.compile(
            "([\\u4E00-\\u9FFFA-Za-z0-9.]+)\\s*[（(]\\s*\\1\\s*[）)]"
    );

    /** 连续重复友好产品名去重：海螺H3、海螺H3 → 海螺H3 */
    private static final Pattern DUPLICATE_FRIENDLY_MODEL_PATTERN = Pattern.compile(
            "(海螺H3|即梦2\\.5|即梦1\\.5|即梦视频|即梦5\\.5|即梦生图|豆包语音|通义万相|可灵|NanoBanana|通义生图|混元3D)(?:\\s*[、,/，]\\s*\\1)+"
    );

    private static final Pattern FAKE_MUTATION_CLAIM = Pattern.compile(
            "(?:(?:已(?:经)?|正(?:在)?|我(?:将|会|来|这就|马上)|准备)(?:为您|帮你|帮您|给您|为你|成功)?(?:在画布中|将|把|对|为)?[^\\n。！？]{0,24}(?:接入|连上|连到|连接|连线|更新|修改|新建|创建|生成节点|选中|标记|删除|编组|解散|换料|打开|展开|铺开|换一批|替换|清空|清屏|断开|改名|重命名|复制|撤销|重做|聚焦|定位|调整|加上去|添加|运行|切换|切到|改用|改为|改成|设为|换成|调为|调成|播放|暂停|导出|标注|完成(?:操作|任务|修改|设置)?|处理好|处理完|搞定|弄好)|(?:修改|更新|替换|调整)后的提示词)"
    );

    private static final Pattern ACTION_VERB_IN_TRANSCRIPT = Pattern.compile(
            "(连|接|换|改|删|建|加|打开|展开|灵感|参考|分组|编组|裁切|扩图|超分|调色|重打光|剪辑台|运行|批量|撤销|放大|缩小|全览|重命名|复制|播放|暂停|导出|清屏|清空|标注|分割线)"
    );

    private final WorkspaceNodeService workspaceNodeService;
    private final ApiKeyResolver apiKeyResolver;
    private final AssetStorage assetStorage;
    private final VisualReferenceVlmService visualReferenceVlmService;
    private final FlowTraceLogger traceLogger;
    private final PersonalizationContextService personalizationContextService;
    private final PlatformModelCatalog platformModelCatalog;
    private final ObjectMapper objectMapper;
    private volatile ObjectMapper lenientMapperCache;

    @Autowired
    public FlowFastRouterService(
            WorkspaceNodeService workspaceNodeService,
            ApiKeyResolver apiKeyResolver,
            AssetStorage assetStorage,
            VisualReferenceVlmService visualReferenceVlmService,
            FlowTraceLogger traceLogger,
            PersonalizationContextService personalizationContextService,
            PlatformModelCatalog platformModelCatalog,
            ObjectMapper objectMapper
    ) {
        this.workspaceNodeService = workspaceNodeService;
        this.apiKeyResolver = apiKeyResolver;
        this.assetStorage = assetStorage;
        this.visualReferenceVlmService = visualReferenceVlmService;
        this.traceLogger = traceLogger;
        this.personalizationContextService = personalizationContextService;
        this.platformModelCatalog = platformModelCatalog;
        this.objectMapper = objectMapper;
    }

    /** 兼容旧单测 7 参构造（无目录注入时自动回落内建中文产品名映射） */
    public FlowFastRouterService(
            WorkspaceNodeService workspaceNodeService,
            ApiKeyResolver apiKeyResolver,
            AssetStorage assetStorage,
            VisualReferenceVlmService visualReferenceVlmService,
            FlowTraceLogger traceLogger,
            PersonalizationContextService personalizationContextService,
            ObjectMapper objectMapper
    ) {
        this(workspaceNodeService, apiKeyResolver, assetStorage, visualReferenceVlmService,
                traceLogger, personalizationContextService, null, objectMapper);
    }

    @Value("${app.flow.dashscope-api-key:}")
    private String dashscopeApiKey;

    @Value("${app.flow.dashscope-base-url:https://dashscope.aliyuncs.com/compatible-mode/v1}")
    private String dashscopeBaseUrl;

    @Value("${app.flow.default-fast-provider:dashscope}")
    private String defaultFastProvider;

    @Value("${app.flow.default-fast-model:qwen4-35b-a3b}")
    private String defaultFastModel;

    @Value("${app.flow.deep-provider:}")
    private String deepProvider;

    @Value("${app.flow.deep-model:}")
    private String deepModel;

    @Value("${app.flow.escalate-model:qwen4-max}")
    private String escalateModel;

    @Value("${app.flow.fast-max-tokens:8192}")
    private int fastMaxTokens;

    @Value("${app.flow.deep-max-tokens:8192}")
    private int deepMaxTokens;

    @Value("${app.flow.deep-thinking-budget:1024}")
    private int deepThinkingBudget;

    @Value("${app.model.text.provider-key:deepseek}")
    private String textProviderKey;

    private static final long MATERIAL_CACHE_TTL_MS = 5_000L;
    private record CachedMaterials(String index, long expiresAtMs) {}
    private final ConcurrentHashMap<Long, CachedMaterials> materialIndexCache = new ConcurrentHashMap<>();

    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(6))
            .version(HttpClient.Version.HTTP_2)
            .build();

    private final ExecutorService sseExecutor = Executors.newFixedThreadPool(16, r -> {
        Thread t = new Thread(r, "flow-sse");
        t.setDaemon(true);
        return t;
    });

    private final AtomicLong lastWarmupMs = new AtomicLong(0L);

    /** 调试预览页专用内存环形抓包缓冲（最多保留最近 40 次真实路由调用，零落库、零 API Key） */
    private static final int MAX_DEBUG_SNAPSHOTS = 40;
    private final Deque<Map<String, Object>> debugSnapshots = new ArrayDeque<>();
    private final Object debugSnapshotLock = new Object();
    private final AtomicLong debugSnapshotSeq = new AtomicLong(0L);

    public Map<String, Object> getDebugTopology() {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("engineId", getEngineId());
        out.put("dashscopeConfigured", isDashscopeConfigured());
        out.put("tokengineConfigured", isTokengineConfigured());
        out.put("defaultFastModel", defaultFastModel);
        out.put("deepModel", (deepModel != null && !deepModel.isBlank()) ? deepModel.trim() : resolveEscalateModel());
        out.put("escalateModel", resolveEscalateModel());

        Map<String, Object> prompts = new LinkedHashMap<>();
        prompts.put("fastOps", FAST_OPS_SYSTEM_PROMPT);
        prompts.put("director", DIRECTOR_SYSTEM_PROMPT);
        prompts.put("staticLegacy", STATIC_SYSTEM_PROMPT);
        prompts.put("memoryCompact", MEMORY_COMPACT_SYSTEM_PROMPT);
        out.put("prompts", prompts);

        Map<String, Object> toolSets = new LinkedHashMap<>();
        toolSets.put("fastOps", FlowToolSchemas.fastOpsTools());
        toolSets.put("director", FlowToolSchemas.directorTools());
        toolSets.put("all", FlowToolSchemas.openAiTools());
        out.put("toolSets", toolSets);
        return out;
    }

    public List<Map<String, Object>> getDebugSnapshots(Long userId, boolean isStaff, int limit) {
        int cap = Math.max(1, Math.min(limit, MAX_DEBUG_SNAPSHOTS));
        List<Map<String, Object>> res = new ArrayList<>(cap);
        synchronized (debugSnapshotLock) {
            for (Map<String, Object> snap : debugSnapshots) {
                if (!isStaff) {
                    Object owner = snap.get("userId");
                    if (userId == null || owner == null || !String.valueOf(userId).equals(String.valueOf(owner))) {
                        continue;
                    }
                }
                Map<String, Object> copy = new LinkedHashMap<>(snap);
                Object rawPasses = snap.get("passes");
                if (rawPasses instanceof List<?> pList) {
                    synchronized (pList) {
                        copy.put("passes", new ArrayList<>(pList));
                    }
                }
                res.add(copy);
                if (res.size() >= cap) break;
            }
        }
        return res;
    }

    public int clearDebugSnapshots(Long userId, boolean isStaff) {
        int removed = 0;
        synchronized (debugSnapshotLock) {
            if (isStaff) {
                removed = debugSnapshots.size();
                debugSnapshots.clear();
            } else if (userId != null) {
                String uidStr = String.valueOf(userId);
                Iterator<Map<String, Object>> it = debugSnapshots.iterator();
                while (it.hasNext()) {
                    Object owner = it.next().get("userId");
                    if (owner != null && uidStr.equals(String.valueOf(owner))) {
                        it.remove();
                        removed++;
                    }
                }
            }
        }
        return removed;
    }

    private void recordDebugSnapshot(Map<String, Object> snapshot) {
        if (snapshot == null) return;
        synchronized (debugSnapshotLock) {
            debugSnapshots.addFirst(snapshot);
            while (debugSnapshots.size() > MAX_DEBUG_SNAPSHOTS) {
                debugSnapshots.removeLast();
            }
        }
    }

    @SuppressWarnings("unchecked")
    private List<String> extractDebugToolNames(List<Map<String, Object>> tools) {
        if (tools == null || tools.isEmpty()) return List.of();
        List<String> names = new ArrayList<>(tools.size());
        for (Map<String, Object> t : tools) {
            if (t == null) continue;
            Object fn = t.get("function");
            if (fn instanceof Map<?, ?> fnMap) {
                Object n = fnMap.get("name");
                if (n != null) names.add(String.valueOf(n));
            }
        }
        return names;
    }

    private Map<String, Object> buildPassDebugRecord(
            String stage,
            String provider,
            String model,
            String tier,
            String handoffReason,
            List<Map<String, Object>> tools,
            List<Map<String, Object>> messages,
            PassResult p
    ) {
        Map<String, Object> rec = new LinkedHashMap<>();
        rec.put("stage", stage);
        rec.put("provider", provider);
        rec.put("model", model);
        rec.put("tier", tier);
        if (handoffReason != null && !handoffReason.isBlank()) {
            rec.put("handoffReason", handoffReason);
        }
        List<String> toolNames = extractDebugToolNames(tools);
        rec.put("toolCount", toolNames.size());
        rec.put("toolNames", toolNames);
        rec.put("messages", messages != null ? messages : List.of());
        if (p != null) {
            rec.put("reply", p.reply != null ? p.reply : "");
            rec.put("rawContent", p.rawContent != null ? p.rawContent : "");
            rec.put("emittedToolNames", p.emittedToolNames != null ? new ArrayList<>(p.emittedToolNames) : List.of());
            rec.put("emittedToolCount", p.emittedToolCount);
            rec.put("handoffRequested", p.handoffRequested);
            if (p.handoffMode != null) rec.put("handoffMode", p.handoffMode);
            if (p.handoffReason != null) rec.put("handoffModelReason", p.handoffReason);
            if (p.errorMsg != null) rec.put("errorMsg", p.errorMsg);
            rec.put("ttftMs", p.ttftMs);
            rec.put("firstReasoningMs", p.firstReasoningMs);
            rec.put("firstToolMs", p.firstToolMs);
            rec.put("llmTotalMs", p.llmTotalMs);
            rec.put("promptTokens", p.promptTokens);
            rec.put("cachedTokens", p.cachedTokens);
            rec.put("completionTokens", p.completionTokens);
            rec.put("reasoningTokens", p.reasoningTokens);
        }
        return rec;
    }

    @PreDestroy
    public void shutdownSseExecutor() {
        sseExecutor.shutdown();
        try {
            if (!sseExecutor.awaitTermination(5, TimeUnit.SECONDS)) {
                sseExecutor.shutdownNow();
            }
        } catch (InterruptedException e) {
            sseExecutor.shutdownNow();
            Thread.currentThread().interrupt();
        }
    }

    private ObjectMapper lenientMapper() {
        ObjectMapper cached = lenientMapperCache;
        if (cached != null) return cached;
        ObjectMapper copy = (objectMapper != null ? objectMapper.copy() : new ObjectMapper())
                .enable(JsonReadFeature.ALLOW_BACKSLASH_ESCAPING_ANY_CHARACTER.mappedFeature())
                .enable(JsonReadFeature.ALLOW_UNESCAPED_CONTROL_CHARS.mappedFeature())
                .enable(JsonReadFeature.ALLOW_TRAILING_COMMA.mappedFeature());
        lenientMapperCache = copy;
        return copy;
    }

    private String resolveEscalateModel() {
        return (escalateModel != null && !escalateModel.isBlank()) ? escalateModel.trim() : "qwen4-max";
    }

    public Map<String, Object> warmup() {
        if (!isDashscopeConfigured()) {
            return Map.of("warmed", false, "reason", "no_dashscope_key");
        }
        long now = System.currentTimeMillis();
        long prev = lastWarmupMs.get();
        if (now - prev < 60_000L) {
            return Map.of("warmed", false, "skipped", true);
        }
        if (!lastWarmupMs.compareAndSet(prev, now)) {
            return Map.of("warmed", false, "skipped", true);
        }
        long t0 = System.nanoTime();
        String endpoint = stripTrailingSlash(dashscopeBaseUrl) + "/chat/completions";
        try {
            Map<String, Object> body = new LinkedHashMap<>();
            body.put("model", defaultFastModel);
            body.put("messages", List.of(
                    Map.of("role", "system", "content", FAST_OPS_SYSTEM_PROMPT),
                    Map.of("role", "user", "content", "warmup")
            ));
            body.put("tools", FlowToolSchemas.fastOpsTools());
            body.put("tool_choice", "auto");
            body.put("enable_thinking", false);
            body.put("temperature", 0.05);
            body.put("max_tokens", 32);
            body.put("stream", false);

            HttpRequest httpReq = HttpRequest.newBuilder()
                    .uri(URI.create(endpoint))
                    .timeout(Duration.ofSeconds(12))
                    .header("Content-Type", "application/json")
                    .header("Authorization", "Bearer " + dashscopeApiKey.trim())
                    .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(body), StandardCharsets.UTF_8))
                    .build();

            HttpResponse<String> resp = httpClient.send(httpReq, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            long ms = msSince(t0);
            boolean ok = resp.statusCode() >= 200 && resp.statusCode() < 300;
            int promptTokens = 0;
            int cachedTokens = 0;
            if (!ok) {
                lastWarmupMs.set(prev);
                log.warn("Flow warmup HTTP {}: {}", resp.statusCode(), truncate(resp.body(), 180));
            } else {
                try {
                    JsonNode usage = objectMapper.readTree(resp.body()).path("usage");
                    promptTokens = usage.path("prompt_tokens").asInt(0);
                    cachedTokens = usage.path("prompt_tokens_details").path("cached_tokens").asInt(0);
                } catch (Exception ignored) {
                }
                log.info("Flow warmup complete ({}) static prefix in {}ms | tok={}/{}", defaultFastModel, ms, promptTokens, cachedTokens);
            }
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("warmed", ok);
            out.put("ms", ms);
            out.put("model", defaultFastModel);
            out.put("promptTokens", promptTokens);
            out.put("cachedTokens", cachedTokens);
            return out;
        } catch (Exception e) {
            lastWarmupMs.set(prev);
            log.warn("Flow warmup failed: {}", e.getMessage());
            return Map.of("warmed", false, "ms", msSince(t0), "error", String.valueOf(e.getMessage()));
        }
    }

    @Data
    public static class FlowRouteRequest {
        private String transcript;
        /** 保留可选反序列化兼容字段，不再注入系统/用户提示词 */
        private String autonomyMode;
        private String provider;     // dashscope | tokengine（省略时按 tier 配置解析）
        private String model;        // 可选显式覆盖模型ID（省略时按 tier 配置解析）
        private String tier;         // fast | deep（两档位解耦，改配置即可切换底层模型）
        private String topologyText; // compact LLM-first node-centric topology string (includes [焦点状态] & [灵感图板])
        private String initialTopologyText; // Hop-0 topology snapshot for append-only ReAct Prefix Cache reuse
        private List<Map<String, Object>> reactSteps; // prior tool hops inside this single user turn: [{tool_calls:[...]}]
        private Map<String, Object> canvasDigest;
        private List<String> recentActions;
        private Map<String, Object> activeDraft;
        private List<Map<String, Object>> recentTurns; // supports tool_calls: [{id,name,arguments,result}]
        private String sessionMemory; // compacted long-term decision summary (placed in static prefix before recentTurns)
        private Boolean speculative;
        private String hoveredFileRef;
        private Boolean personalizationMuted;
        private String turnId;
    }

    @Data
    public static class CompactMemoryRequest {
        private String previousSummary;
        private List<Map<String, Object>> turns;
        private String recentContext;
    }

    public record ImageAnalysisResult(boolean ok, String answer, String error) {
        public static ImageAnalysisResult success(String answer) {
            return new ImageAnalysisResult(true, answer, null);
        }

        public static ImageAnalysisResult failure(String error) {
            return new ImageAnalysisResult(false, "", error);
        }
    }

    public boolean isDashscopeConfigured() {
        return dashscopeApiKey != null && !dashscopeApiKey.isBlank();
    }

    public boolean isTokengineConfigured() {
        try {
            ApiKeyResolver.ResolvedCredential cred = resolveTokengineCred();
            return cred != null && cred.apiKey() != null && !cred.apiKey().isBlank();
        } catch (Exception e) {
            return false;
        }
    }

    public String getDefaultFastModel() {
        return defaultFastModel;
    }

    public String getEscalateModel() {
        return resolveEscalateModel();
    }

    private record ResolvedTarget(String provider, String endpoint, String authHeader, String model, String errorMsg) {}

    static boolean isDirectorTier(String tier) {
        if (tier == null) return false;
        String t = tier.trim().toLowerCase(Locale.ROOT);
        return "deep".equals(t) || "director_fast".equals(t);
    }

    static boolean isDeepThinkTier(String tier) {
        return tier != null && "deep".equalsIgnoreCase(tier.trim());
    }

    private int resolveMaxTokens(FlowRouteRequest req) {
        boolean isDirector = req != null && isDirectorTier(req.getTier());
        int raw = isDirector ? deepMaxTokens : fastMaxTokens;
        return Math.max(4096, raw > 0 ? raw : FAST_PASS_MAX_TOKENS);
    }

    static boolean isUltraShortFastCommand(String transcript) {
        if (transcript == null) return true;
        String clean = transcript.replaceAll("[\\s，。！？、,.!?]+", "").trim();
        return clean.isEmpty() || (clean.length() <= 12 && ULTRA_SHORT_FAST_CMD.matcher(clean).matches());
    }

    /**
     * 0ms 入口路由（彻底移除独立盲人前置分类器）：
     * - 显式指定 tier=deep|fast 或显式锁定具体 provider+model → 0ms 直接服从
     * - 激活导演技法 Skill → 0ms 直通 deep 导演脑
     * - 其余全部 0ms 直入快轨 a3b（完整上下文 + KV 缓存命中），由 a3b 极速执行操控或在需要创作/揣摩意图时调用 handoff_to_director 后端无缝交棒深脑！
     */
    String resolveEffectiveTier(FlowRouteRequest req, String personalizationBlock, String transcript) {
        String rawTier = req != null && req.getTier() != null ? req.getTier().trim().toLowerCase(Locale.ROOT) : "";
        if ("deep".equals(rawTier)) return "deep";
        if ("director_fast".equals(rawTier)) return "director_fast";
        if ("fast".equals(rawTier)) return "fast";

        // 显式锁定具体 provider + model 时（非 auto），直接尊重手动锁定
        String rawProvider = req != null && req.getProvider() != null ? req.getProvider().trim() : "";
        String rawModel = req != null && req.getModel() != null ? req.getModel().trim() : "";
        if (!rawProvider.isBlank() && !"auto".equalsIgnoreCase(rawProvider) && !rawModel.isBlank()) {
            return "fast";
        }

        if (personalizationBlock != null && personalizationBlock.contains("[激活导演技法]")) {
            return "deep";
        }
        // 导演澄清直连：上一轮刚向用户发出 flow_clarify 反问且本句非机械短指令/非显式机械句柄操作时，直接续接导演脑，省去 1~2.5s 门卫过路费
        if (isAnsweringRecentClarify(req, transcript)) {
            return "director_fast";
        }
        return "fast";
    }

    private static final Pattern MECHANICAL_HANDLE_OP = Pattern.compile(
            "(?:#\\d+|m\\d+|剪辑台|连线|连到|断开|断线|超分|放大|缩小|涂抹|蒙版|运行|删除|删掉|折叠|展开)"
    );

    private boolean isAnsweringRecentClarify(FlowRouteRequest req, String transcript) {
        if (req == null || transcript == null || transcript.isBlank()) return false;
        if (isUltraShortFastCommand(transcript)) return false;
        if (MECHANICAL_HANDLE_OP.matcher(transcript).find()) return false;
        List<Map<String, Object>> turns = req.getRecentTurns();
        if (turns == null || turns.isEmpty()) return false;
        Map<String, Object> last = turns.get(turns.size() - 1);
        if (last == null) return false;
        Object rawTcs = last.get("tool_calls");
        if (rawTcs instanceof List<?> list) {
            for (Object item : list) {
                if (item instanceof Map<?, ?> m && "flow_clarify".equals(String.valueOf(m.get("name")))) {
                    return true;
                }
            }
        }
        return false;
    }

    /** 清理对深轨创作大脑无价值的纯机械光标/剪辑台噪音，让导演脑聚焦语义画布与展板内容 */
    static String stripMechanicalNoiseForDirector(String topologyText) {
        if (topologyText == null || topologyText.isBlank()) return "";
        StringBuilder sb = new StringBuilder();
        for (String line : topologyText.split("\\R")) {
            String trimmed = line.trim();
            if (trimmed.startsWith("[剪辑台]")) continue;
            if (trimmed.startsWith("[焦点状态]")) {
                String body = trimmed.substring("[焦点状态]".length()).trim();
                List<String> kept = new ArrayList<>();
                for (String seg : body.split("\\s*\\|\\s*")) {
                    String s = seg.trim();
                    if (s.isEmpty() || s.startsWith("近期鼠标指过:") || s.startsWith("左:")) continue;
                    kept.add(s);
                }
                if (!kept.isEmpty()) {
                    if (sb.length() > 0) sb.append('\n');
                    sb.append("[焦点状态] ").append(String.join(" | ", kept));
                }
                continue;
            }
            if (sb.length() > 0) sb.append('\n');
            sb.append(line);
        }
        return sb.toString();
    }

    private ResolvedTarget resolveTarget(FlowRouteRequest req) {
        boolean isDeep = req != null && isDirectorTier(req.getTier());
        String rawReqProvider = req != null && req.getProvider() != null ? req.getProvider().trim() : "";
        if ("auto".equalsIgnoreCase(rawReqProvider)) rawReqProvider = "";
        String cfgProvider = isDeep
                ? ((deepProvider != null && !deepProvider.isBlank()) ? deepProvider.trim() : defaultFastProvider)
                : defaultFastProvider;
        String provider = normalizeProvider(!rawReqProvider.isBlank() ? rawReqProvider : cfgProvider);
        String defaultTierModel = isDeep
                ? ((deepModel != null && !deepModel.isBlank()) ? deepModel.trim() : resolveEscalateModel())
                : defaultFastModel;

        if ("tokengine".equals(provider)) {
            ApiKeyResolver.ResolvedCredential cred = resolveTokengineCred();
            if (cred == null || cred.apiKey() == null || cred.apiKey().isBlank()) {
                if (isDeep && isDashscopeConfigured()) {
                    String ep = stripTrailingSlash(dashscopeBaseUrl) + "/chat/completions";
                    return new ResolvedTarget("dashscope", ep, "Bearer " + dashscopeApiKey.trim(), resolveEscalateModel(), null);
                }
                return new ResolvedTarget("tokengine", "", "", "missing", "Tokengine 未配置 Key");
            }
            String endpoint = cred.fullUrl() ? cred.base() : stripTrailingSlash(cred.base()) + "/chat/completions";
            String model = (req != null && req.getModel() != null && !req.getModel().isBlank())
                    ? req.getModel().trim()
                    : (isDeep ? defaultTierModel : "qwen/qwen3.8-flash");
            return new ResolvedTarget("tokengine", endpoint, cred.authHeader(), model, null);
        }
        if (!isDashscopeConfigured()) {
            return new ResolvedTarget("dashscope", "", "", "missing", "未配置 DASHSCOPE_API_KEY");
        }
        String endpoint = stripTrailingSlash(dashscopeBaseUrl) + "/chat/completions";
        String model = (req != null && req.getModel() != null && !req.getModel().isBlank())
                ? req.getModel().trim()
                : defaultTierModel;
        return new ResolvedTarget("dashscope", endpoint, "Bearer " + dashscopeApiKey.trim(), model, null);
    }

    public void routeStream(Long projectId, FlowRouteRequest req, SseEmitter emitter) {
        routeStream(projectId, UserContext.get(), req, emitter);
    }

    /**
     * 逐工具 SSE 流式路由 + 服务端反空嘴炮/防语法泄露自动修复轨（单一主脑）
     */
    public void routeStream(Long projectId, Long userId, FlowRouteRequest req, SseEmitter emitter) {
        long tStart = System.nanoTime();
        String transcript = req.getTranscript() != null ? req.getTranscript().trim() : "";
        boolean speculative = Boolean.TRUE.equals(req.getSpeculative());

        if (transcript.isEmpty()) {
            Map<String, Object> emptyDone = new LinkedHashMap<>();
            emptyDone.put("reply", "");
            emptyDone.put("ttftMs", 0L);
            emptyDone.put("firstReasoningMs", -1L);
            emptyDone.put("firstActionMs", -1L);
            emptyDone.put("firstToolMs", -1L);
            emptyDone.put("llmTotalMs", 0L);
            emptyDone.put("serverTotalMs", 0L);
            emptyDone.put("promptTokens", 0);
            emptyDone.put("cachedTokens", 0);
            emptyDone.put("completionTokens", 0);
            emptyDone.put("reasoningTokens", 0);
            emptyDone.put("providerUsed", "none");
            emptyDone.put("modelUsed", "none");
            emptyDone.put("toolCount", 0);
            emptyDone.put("speculative", speculative);
            emptyDone.put("escalated", false);
            emptyDone.put("repaired", false);
            sendSseEvent(emitter, "done", emptyDone);
            emitter.complete();
            return;
        }

        String materialIndex = buildMaterialIndex(projectId);
        // 在 Servlet 请求线程一次性预渲染不可变个性化片段，规避 sseExecutor 丢失 UserContext ThreadLocal
        final String personalizationBlock = renderFastPersonalization(userId, req);
        final String rawRequestedTier = req.getTier() != null ? req.getTier().trim().toLowerCase(Locale.ROOT) : "";
        final String rawRequestedProvider = req.getProvider() != null ? req.getProvider().trim() : "";
        final String rawRequestedModel = req.getModel() != null ? req.getModel().trim() : "";
        final boolean manualModelLocked =
                !rawRequestedProvider.isBlank() && !"auto".equalsIgnoreCase(rawRequestedProvider) && !rawRequestedModel.isBlank();
        final String effectiveTier = resolveEffectiveTier(req, personalizationBlock, transcript);
        req.setTier(effectiveTier);
        final boolean isDirectDeep = isDirectorTier(effectiveTier);
        final boolean allowHandoff = !isDirectDeep
                && !"fast".equals(rawRequestedTier)
                && !manualModelLocked
                && !isUltraShortFastCommand(transcript);

        ResolvedTarget target = resolveTarget(req);
        if (target.errorMsg() != null) {
            sendSseEvent(emitter, "error", Map.of("message", target.errorMsg()));
            emitter.complete();
            return;
        }
        List<Map<String, Object>> messages = isDirectDeep
                ? buildDirectorMessages(req, materialIndex, personalizationBlock, transcript, null)
                : buildFastOpsMessages(req, materialIndex, personalizationBlock, transcript, null);

        final List<Map<String, Object>> debugPasses = Collections.synchronizedList(new ArrayList<>());
        final Map<String, Object> debugSnap = new LinkedHashMap<>();
        debugSnap.put("id", "dbg_" + debugSnapshotSeq.incrementAndGet());
        debugSnap.put("ts", System.currentTimeMillis());
        debugSnap.put("projectId", projectId);
        debugSnap.put("userId", userId);
        debugSnap.put("transcript", transcript);
        debugSnap.put("requestedTier", rawRequestedTier.isBlank() ? "auto" : rawRequestedTier);
        debugSnap.put("effectiveTier", effectiveTier);
        debugSnap.put("manualModelLocked", manualModelLocked);
        debugSnap.put("allowHandoff", allowHandoff);
        debugSnap.put("reactHopIndex", req.getReactSteps() != null ? req.getReactSteps().size() : 0);
        debugSnap.put("recentTurnsCount", req.getRecentTurns() != null ? req.getRecentTurns().size() : 0);
        debugSnap.put("canvasDigest", req.getCanvasDigest());
        debugSnap.put("materialIndex", materialIndex != null ? materialIndex : "");
        debugSnap.put("personalizationBlock", personalizationBlock != null ? personalizationBlock : "");
        debugSnap.put("sessionMemory", req.getSessionMemory() != null ? req.getSessionMemory() : "");
        debugSnap.put("recentActions", req.getRecentActions() != null ? new ArrayList<>(req.getRecentActions()) : List.of());
        debugSnap.put("passes", debugPasses);
        final AtomicReference<String> debugFinalModel = new AtomicReference<>(target.model());
        final AtomicReference<String> debugFinalProvider = new AtomicReference<>(target.provider());
        final AtomicReference<String> debugFinalTier = new AtomicReference<>(effectiveTier);
        final AtomicBoolean debugEscalated = new AtomicBoolean(false);
        final AtomicBoolean debugRepaired = new AtomicBoolean(false);
        final AtomicReference<String> debugStatus = new AtomicReference<>("running");
        debugSnap.put("finalProvider", target.provider());
        debugSnap.put("finalModel", target.model());
        debugSnap.put("finalTier", effectiveTier);
        debugSnap.put("status", "running");
        recordDebugSnapshot(debugSnap);

        Map<String, Object> streamStartData = new LinkedHashMap<>();
        streamStartData.put("projectId", projectId);
        streamStartData.put("transcript", truncate(transcript, 160));
        streamStartData.put("tier", effectiveTier);
        streamStartData.put("model", target.model());
        streamStartData.put("allowHandoff", allowHandoff);
        streamStartData.put("reactHops", req.getReactSteps() != null ? req.getReactSteps().size() : 0);
        streamStartData.put("recentTurnsCount", req.getRecentTurns() != null ? req.getRecentTurns().size() : 0);
        traceLogger.logBackend("route", "route.start", null, null, streamStartData);

        AtomicBoolean cancelled = new AtomicBoolean(false);
        AtomicReference<InputStream> upstreamRef = new AtomicReference<>();

        Runnable cancelUpstream = () -> {
            if (cancelled.compareAndSet(false, true)) {
                InputStream is = upstreamRef.getAndSet(null);
                closeQuietly(is);
            }
        };
        emitter.onCompletion(cancelUpstream);
        emitter.onTimeout(cancelUpstream);
        emitter.onError(ex -> cancelUpstream.run());

        sseExecutor.submit(() -> {
            if (cancelled.get()) return;
            try {
                if (isDirectDeep) {
                    sendSseEvent(emitter, "stage", Map.of("tool", "handoff_to_director", "label", "构思中"), cancelled);
                }
                List<Map<String, Object>> pass1Tools = isDirectDeep
                        ? FlowToolSchemas.directorTools()
                        : (allowHandoff ? FlowToolSchemas.fastOpsTools() : FlowToolSchemas.openAiTools());
                boolean hasCompletedWrite = hasCompletedWriteInReactSteps(req);
                int maxTokens = resolveMaxTokens(req);
                PassResult p1 = runSsePass(
                        req, target.endpoint(), target.authHeader(), target.provider(), target.model(),
                        pass1Tools, messages, maxTokens, false,
                        emitter, cancelled, upstreamRef
                );
                debugPasses.add(buildPassDebugRecord(
                        isDirectDeep ? "direct_director" : "fast_ops",
                        target.provider(), target.model(), effectiveTier, null,
                        pass1Tools, messages, p1
                ));
                if (cancelled.get()) return;

                // 快轨自判无缝交棒深脑（同一 SSE 连接内 0 往返切换：卸掉机械工具与噪音，用导演脑+0.5温度释放满血智商）
                boolean autoHandoffLongText = allowHandoff
                        && p1.errorMsg == null
                        && p1.emittedToolCount == 0
                        && !p1.handoffRequested
                        && !hasCompletedWrite
                        && p1.rawContent != null
                        && p1.rawContent.trim().length() > 36
                        && !isPotentialLeak(p1.rawContent);
                if (allowHandoff && p1.errorMsg == null && p1.emittedToolCount == 0 && (p1.handoffRequested || autoHandoffLongText)) {
                    String handoffReason = p1.handoffRequested
                            ? (p1.handoffReason != null ? p1.handoffReason : "director_handoff")
                            : "long_text_auto_handoff";
                    String handoffTier = (p1.handoffRequested && "think".equalsIgnoreCase(p1.handoffMode))
                            ? "deep"
                            : "director_fast";
                    log.info("FlowHandoff {} -> {} in {}ms | reason={} | tok={}/{}/{} | text={}",
                            target.model(), handoffTier, p1.llmTotalMs, handoffReason,
                            p1.promptTokens, p1.cachedTokens, p1.completionTokens,
                            truncate(transcript, 40));
                    sendSseEvent(emitter, "stage", Map.of(
                            "tool", "handoff_to_director",
                            "label", "deep".equals(handoffTier) ? "深度构思中" : "构思中"
                    ), cancelled);

                    req.setTier(handoffTier);
                    ResolvedTarget deepTarget = resolveTarget(req);
                    if (deepTarget.errorMsg() != null) {
                        sendSseEvent(emitter, "error", Map.of("message", deepTarget.errorMsg()), cancelled);
                        emitter.complete();
                        return;
                    }
                    List<Map<String, Object>> directorMessages =
                            buildDirectorMessages(req, materialIndex, personalizationBlock, transcript, null);
                    List<Map<String, Object>> directorTools = FlowToolSchemas.directorTools();
                    int deepMax = resolveMaxTokens(req);
                    PassResult pDeep = runSsePass(
                            req, deepTarget.endpoint(), deepTarget.authHeader(), deepTarget.provider(), deepTarget.model(),
                            directorTools, directorMessages, deepMax, false,
                            emitter, cancelled, upstreamRef
                    );
                    debugPasses.add(buildPassDebugRecord(
                            "handoff_director",
                            deepTarget.provider(), deepTarget.model(), handoffTier, handoffReason,
                            directorTools, directorMessages, pDeep
                    ));
                    debugEscalated.set(true);
                    debugFinalProvider.set(deepTarget.provider());
                    debugFinalModel.set(deepTarget.model());
                    debugFinalTier.set(handoffTier);
                    if (cancelled.get()) return;

                    String finalDeepProvider = deepTarget.provider();
                    String finalDeepModel = deepTarget.model();
                    long extraFallbackMs = 0L;
                    if (pDeep.errorMsg != null
                            && !"dashscope".equals(deepTarget.provider())
                            && isDashscopeConfigured()) {
                        String fallbackModel = resolveEscalateModel();
                        log.warn("FlowStream handoff deep target {}/{} failed ({}), falling back to dashscope/{}",
                                deepTarget.provider(), deepTarget.model(), pDeep.errorMsg, fallbackModel);
                        extraFallbackMs = pDeep.llmTotalMs;
                        String escEndpoint = stripTrailingSlash(dashscopeBaseUrl) + "/chat/completions";
                        String escAuth = "Bearer " + dashscopeApiKey.trim();
                        PassResult fb = runSsePass(
                                req, escEndpoint, escAuth, "dashscope", fallbackModel,
                                directorTools, directorMessages, deepMax, true,
                                emitter, cancelled, upstreamRef
                        );
                        debugPasses.add(buildPassDebugRecord(
                                "fallback",
                                "dashscope", fallbackModel, handoffTier, "deep_provider_fallback",
                                directorTools, directorMessages, fb
                        ));
                        debugFinalProvider.set("dashscope");
                        debugFinalModel.set(fallbackModel);
                        if (cancelled.get()) return;
                        pDeep = fb;
                        finalDeepProvider = "dashscope";
                        finalDeepModel = fallbackModel;
                    }
                    if (pDeep.errorMsg != null) {
                        Map<String, Object> errTrace = new LinkedHashMap<>();
                        errTrace.put("projectId", projectId);
                        errTrace.put("transcript", truncate(transcript, 160));
                        errTrace.put("model", finalDeepModel);
                        errTrace.put("error", pDeep.errorMsg);
                        errTrace.put("elapsedMs", msSince(tStart));
                        traceLogger.logBackend("route", "route.error", null, null, errTrace);
                        sendSseEvent(emitter, "error", Map.of("message", pDeep.errorMsg), cancelled);
                        emitter.complete();
                        return;
                    }
                    if (!pDeep.contentFlushed && !pDeep.reply.isEmpty() && pDeep.emittedToolCount == 0) {
                        sendSseEvent(emitter, "reply_delta", Map.of("delta", pDeep.reply, "replace", true), cancelled);
                    }
                    long totalLlm = p1.llmTotalMs + extraFallbackMs + pDeep.llmTotalMs;
                    long totalSrv = msSince(tStart);
                    long firstToolAbs = pDeep.firstToolMs >= 0 ? p1.llmTotalMs + extraFallbackMs + pDeep.firstToolMs : -1L;
                    long firstActionAbs = pDeep.firstActionMs >= 0 ? p1.llmTotalMs + extraFallbackMs + pDeep.firstActionMs : p1.firstActionMs;
                    log.info("FlowStream {}/{} [{}<-handoff] | hops={} | text={} | gate={}ms ttft={}ms firstReason={}ms firstAct={}ms firstTool={}ms llm={}ms srv={}ms | tok={}/{}/{}(r={}) | tools={} | reply={}",
                            finalDeepProvider, finalDeepModel, handoffTier,
                            req.getReactSteps() != null ? req.getReactSteps().size() : 0,
                            truncate(transcript, 40),
                            p1.llmTotalMs, pDeep.ttftMs, pDeep.firstReasoningMs, firstActionAbs, firstToolAbs, totalLlm, totalSrv,
                            pDeep.promptTokens, pDeep.cachedTokens, pDeep.completionTokens, pDeep.reasoningTokens,
                            pDeep.emittedToolNames, truncate(pDeep.reply, 40));
                    emitRouteDone(
                            projectId, transcript, finalDeepProvider, finalDeepModel, handoffTier, pDeep.reply,
                            pDeep.ttftMs, pDeep.firstReasoningMs, firstActionAbs, firstToolAbs,
                            totalLlm, totalSrv,
                            pDeep.promptTokens, pDeep.cachedTokens, pDeep.completionTokens, pDeep.reasoningTokens,
                            pDeep.emittedToolCount, pDeep.emittedToolNames, speculative, true, false, handoffReason,
                            emitter, cancelled
                    );
                    return;
                }

                // 深档第三方渠道（如 Tokengine）发生网络/超时/异常时，无感降级回 DashScope 稳定强模型，绝不把报错甩给用户
                if (p1.errorMsg != null
                        && isDirectDeep
                        && !"dashscope".equals(target.provider())
                        && isDashscopeConfigured()) {
                    String fallbackModel = resolveEscalateModel();
                    log.warn("FlowStream deep target {}/{} failed ({}), falling back to dashscope/{}",
                            target.provider(), target.model(), p1.errorMsg, fallbackModel);
                    String escEndpoint = stripTrailingSlash(dashscopeBaseUrl) + "/chat/completions";
                    String escAuth = "Bearer " + dashscopeApiKey.trim();
                    PassResult fb = runSsePass(
                            req, escEndpoint, escAuth, "dashscope", fallbackModel,
                            pass1Tools, messages, maxTokens, true,
                            emitter, cancelled, upstreamRef
                    );
                    debugPasses.add(buildPassDebugRecord(
                            "fallback",
                            "dashscope", fallbackModel, effectiveTier, "deep_fallback",
                            pass1Tools, messages, fb
                    ));
                    debugEscalated.set(true);
                    debugFinalProvider.set("dashscope");
                    debugFinalModel.set(fallbackModel);
                    if (cancelled.get()) return;
                    if (fb.errorMsg == null) {
                        if (!fb.contentFlushed && !fb.reply.isEmpty() && fb.emittedToolCount == 0) {
                            sendSseEvent(emitter, "reply_delta", Map.of("delta", fb.reply, "replace", true), cancelled);
                        }
                        emitRouteDone(
                                projectId, transcript, "dashscope", fallbackModel, effectiveTier, fb.reply,
                                fb.ttftMs, fb.firstReasoningMs, fb.firstActionMs, fb.firstToolMs,
                                p1.llmTotalMs + fb.llmTotalMs, msSince(tStart),
                                fb.promptTokens, fb.cachedTokens, fb.completionTokens, fb.reasoningTokens,
                                fb.emittedToolCount, fb.emittedToolNames, speculative, true, false, "deep_fallback",
                                emitter, cancelled
                        );
                        return;
                    }
                    p1 = fb;
                }

                boolean needRepair = p1.errorMsg == null
                        && p1.emittedToolCount == 0
                        && needsHallucinationRepair(p1.rawContent, transcript, hasCompletedWrite);

                if (needRepair) {
                    if (!isDashscopeConfigured()) {
                        String safeP1 = sanitizeSubtitle(p1.rawContent, MAX_REPLY_CHARS, platformModelCatalog);
                        if (!safeP1.isEmpty() && !isPotentialLeak(p1.rawContent) && !p1.contentFlushed) {
                            p1.reply = safeP1;
                            sendSseEvent(emitter, "reply_delta", Map.of("delta", p1.reply, "replace", true), cancelled);
                        } else {
                            p1.reply = "";
                        }
                    } else {
                        String repairModel = resolveEscalateModel();
                        String nudge = "【系统校验纠偏】上一轮未调用任何工具却输出了无效文本/伪调用/空承诺（" + truncate(p1.rawContent, 60) + "）。如果用户在请求画布操作（新建/连线/换线/修改/铺灵感图/找分镜/删除/运行/聚焦），必须立刻调用正确的 function tools！只有纯讨论/澄清才用 <=20 字自然中文回复，严禁输出工具名或伪承诺。";
                        List<Map<String, Object>> p2Messages = isDirectDeep
                                ? buildDirectorMessages(req, materialIndex, personalizationBlock, transcript, nudge)
                                : buildFastOpsMessages(req, materialIndex, personalizationBlock, transcript, nudge);
                        List<Map<String, Object>> p2Tools = isDirectDeep
                                ? FlowToolSchemas.directorTools()
                                : FlowToolSchemas.openAiTools();

                        String escEndpoint = stripTrailingSlash(dashscopeBaseUrl) + "/chat/completions";
                        String escAuth = "Bearer " + dashscopeApiKey.trim();
                        PassResult p2 = runSsePass(
                                req, escEndpoint, escAuth, "dashscope", repairModel,
                                p2Tools, p2Messages, FAST_PASS_MAX_TOKENS, true,
                                emitter, cancelled, upstreamRef
                        );
                        debugPasses.add(buildPassDebugRecord(
                                "repair",
                                "dashscope", repairModel, effectiveTier, "hallucination_repair",
                                p2Tools, p2Messages, p2
                        ));
                        debugEscalated.set(true);
                        debugRepaired.set(true);
                        debugFinalProvider.set("dashscope");
                        debugFinalModel.set(repairModel);
                        if (cancelled.get()) return;
                        if (p2.errorMsg != null) {
                            Map<String, Object> errTrace = new LinkedHashMap<>();
                            errTrace.put("projectId", projectId);
                            errTrace.put("transcript", truncate(transcript, 160));
                            errTrace.put("model", repairModel);
                            errTrace.put("error", p2.errorMsg);
                            errTrace.put("elapsedMs", msSince(tStart));
                            traceLogger.logBackend("route", "route.error", null, null, errTrace);
                            sendSseEvent(emitter, "error", Map.of("message", p2.errorMsg), cancelled);
                            emitter.complete();
                            return;
                        }
                        if (p2.emittedToolCount == 0) {
                            // Pass-2 二次防泄露/防空承诺净化：绝不把工具名或假完成承诺透传给前端字幕
                            if (isPotentialLeak(p2.rawContent)
                                    || needsHallucinationRepair(p2.rawContent, transcript, hasCompletedWrite)) {
                                p2.reply = hasCompletedWrite ? "" : "没看清要改哪项，能再说下吗？";
                            }
                            if (!p2.reply.isEmpty() && !p2.contentFlushed) {
                                sendSseEvent(emitter, "reply_delta", Map.of("delta", p2.reply, "replace", true), cancelled);
                            }
                        }
                        long totalLlm = p1.llmTotalMs + p2.llmTotalMs;
                        long totalSrv = msSince(tStart);
                        int totalPrompt = p1.promptTokens + p2.promptTokens;
                        int totalCached = p1.cachedTokens + p2.cachedTokens;
                        int totalCompletion = p1.completionTokens + p2.completionTokens;
                        int totalReasoning = p1.reasoningTokens + p2.reasoningTokens;
                        String repairReason = truncate(p1.rawContent, 36);
                        long firstToolAbs = p2.firstToolMs >= 0 ? p1.llmTotalMs + p2.firstToolMs : -1L;
                        long firstActionAbs = p2.firstActionMs >= 0 ? p1.llmTotalMs + p2.firstActionMs : p1.firstActionMs;
                        log.info("FlowStream REPAIRED {}→{} | text={} | reason={} | ttft={}ms firstReason={}ms firstAct={}ms firstTool={}ms llm={}ms srv={}ms | tok={}/{}/{}(r={}) | tools={} | reply={}",
                                target.model(), repairModel,
                                truncate(transcript, 40),
                                repairReason,
                                p1.ttftMs, p1.firstReasoningMs, firstActionAbs, firstToolAbs, totalLlm, totalSrv,
                                totalPrompt, totalCached, totalCompletion, totalReasoning,
                                p2.emittedToolNames, truncate(p2.reply, 40));

                        emitRouteDone(
                                projectId, transcript, "dashscope", repairModel, effectiveTier, p2.reply,
                                p1.ttftMs, p1.firstReasoningMs, firstActionAbs, firstToolAbs,
                                totalLlm, totalSrv, totalPrompt, totalCached, totalCompletion, totalReasoning,
                                p2.emittedToolCount, p2.emittedToolNames, speculative, true, true, repairReason,
                                emitter, cancelled
                        );
                        return;
                    }
                }

                if (p1.errorMsg != null) {
                    Map<String, Object> errTrace = new LinkedHashMap<>();
                    errTrace.put("projectId", projectId);
                    errTrace.put("transcript", truncate(transcript, 160));
                    errTrace.put("model", target.model());
                    errTrace.put("error", p1.errorMsg);
                    errTrace.put("elapsedMs", msSince(tStart));
                    traceLogger.logBackend("route", "route.error", null, null, errTrace);
                    sendSseEvent(emitter, "error", Map.of("message", p1.errorMsg), cancelled);
                    emitter.complete();
                    return;
                }

                // 若 Pass 1 是合法短回复（<=26字且已二次净化），此处统一吐出
                if (!p1.contentFlushed && !p1.reply.isEmpty() && p1.emittedToolCount == 0) {
                    sendSseEvent(emitter, "reply_delta", Map.of("delta", p1.reply, "replace", true), cancelled);
                }

                long serverTotalMs = msSince(tStart);
                log.info("FlowStream {}/{} [{}] | hops={} | text={} | ttft={}ms firstReason={}ms firstAct={}ms firstTool={}ms llm={}ms srv={}ms | tok={}/{}/{}(r={}) | tools={} | reply={}",
                        target.provider(), target.model(), effectiveTier,
                        req.getReactSteps() != null ? req.getReactSteps().size() : 0,
                        truncate(transcript, 40),
                        p1.ttftMs, p1.firstReasoningMs, p1.firstActionMs, p1.firstToolMs, p1.llmTotalMs, serverTotalMs,
                        p1.promptTokens, p1.cachedTokens, p1.completionTokens, p1.reasoningTokens,
                        p1.emittedToolNames, truncate(p1.reply, 40));

                emitRouteDone(
                        projectId, transcript, target.provider(), target.model(), effectiveTier, p1.reply,
                        p1.ttftMs, p1.firstReasoningMs, p1.firstActionMs, p1.firstToolMs,
                        p1.llmTotalMs, serverTotalMs, p1.promptTokens, p1.cachedTokens, p1.completionTokens, p1.reasoningTokens,
                        p1.emittedToolCount, p1.emittedToolNames, speculative, false, false, null,
                        emitter, cancelled
                );
            } catch (Throwable t) {
                log.error("FlowStream unexpected error for project={} text={}", projectId, truncate(transcript, 80), t);
                debugStatus.set("error");
                if (!cancelled.get()) {
                    sendSseEvent(emitter, "error", Map.of("message", t.getMessage() != null ? t.getMessage() : "内部异常"), cancelled);
                    try {
                        emitter.complete();
                    } catch (Exception ignored) {
                    }
                }
            } finally {
                InputStream left = upstreamRef.getAndSet(null);
                closeQuietly(left);
                synchronized (debugSnapshotLock) {
                    debugSnap.put("serverTotalMs", msSince(tStart));
                    debugSnap.put("finalProvider", debugFinalProvider.get());
                    debugSnap.put("finalModel", debugFinalModel.get());
                    debugSnap.put("finalTier", debugFinalTier.get());
                    debugSnap.put("escalated", debugEscalated.get());
                    debugSnap.put("repaired", debugRepaired.get());
                    boolean hasErr = debugPasses.stream().anyMatch(m -> m.get("errorMsg") != null)
                            || "error".equals(debugStatus.get());
                    debugStatus.set(cancelled.get() ? "cancelled" : (hasErr ? "error" : "done"));
                    debugSnap.put("status", debugStatus.get());
                }
            }
        });
    }

    private void emitRouteDone(
            Long projectId, String transcript, String providerUsed, String modelUsed, String resolvedTier, String reply,
            long ttftMs, long firstReasoningMs, long firstActionMs, long firstToolMs,
            long llmTotalMs, long serverTotalMs, int promptTokens, int cachedTokens, int completionTokens, int reasoningTokens,
            int toolCount, List<String> toolNames, boolean speculative, boolean escalated, boolean repaired, String repairReason,
            SseEmitter emitter, AtomicBoolean cancelled
    ) {
        Map<String, Object> doneTrace = new LinkedHashMap<>();
        doneTrace.put("projectId", projectId);
        doneTrace.put("transcript", truncate(transcript, 160));
        doneTrace.put("tier", resolvedTier);
        doneTrace.put("modelUsed", modelUsed);
        doneTrace.put("ttftMs", ttftMs);
        doneTrace.put("firstReasoningMs", firstReasoningMs);
        doneTrace.put("firstActionMs", firstActionMs);
        doneTrace.put("firstToolMs", firstToolMs);
        doneTrace.put("llmTotalMs", llmTotalMs);
        doneTrace.put("serverTotalMs", serverTotalMs);
        doneTrace.put("promptTokens", promptTokens);
        doneTrace.put("cachedTokens", cachedTokens);
        doneTrace.put("completionTokens", completionTokens);
        doneTrace.put("reasoningTokens", reasoningTokens);
        doneTrace.put("tools", toolNames);
        doneTrace.put("reply", truncate(reply, 120));
        doneTrace.put("escalated", escalated);
        doneTrace.put("repaired", repaired);
        if (repairReason != null) doneTrace.put("repairReason", repairReason);
        traceLogger.logBackend("route", "route.done", null, null, doneTrace);

        Map<String, Object> donePayload = new LinkedHashMap<>();
        donePayload.put("reply", reply);
        donePayload.put("ttftMs", ttftMs);
        donePayload.put("firstReasoningMs", firstReasoningMs);
        donePayload.put("firstActionMs", firstActionMs);
        donePayload.put("firstToolMs", firstToolMs);
        donePayload.put("llmTotalMs", llmTotalMs);
        donePayload.put("serverTotalMs", serverTotalMs);
        donePayload.put("promptTokens", promptTokens);
        donePayload.put("cachedTokens", cachedTokens);
        donePayload.put("completionTokens", completionTokens);
        donePayload.put("reasoningTokens", reasoningTokens);
        donePayload.put("providerUsed", providerUsed);
        donePayload.put("modelUsed", modelUsed);
        donePayload.put("resolvedTier", resolvedTier);
        donePayload.put("toolCount", toolCount);
        donePayload.put("speculative", speculative);
        donePayload.put("escalated", escalated);
        donePayload.put("repaired", repaired);
        sendSseEvent(emitter, "done", donePayload, cancelled);
        emitter.complete();
    }

    private static boolean hasCompletedWriteInReactSteps(FlowRouteRequest req) {
        if (req == null || req.getReactSteps() == null || req.getReactSteps().isEmpty()) return false;
        boolean sawSuccessWrite = false;
        boolean sawFailedWrite = false;
        for (Map<String, Object> step : req.getReactSteps()) {
            if (step == null) continue;
            Object tcs = step.get("tool_calls");
            if (!(tcs instanceof List<?> list)) continue;
            for (Object item : list) {
                if (!(item instanceof Map<?, ?> m)) continue;
                String name = m.get("name") != null ? String.valueOf(m.get("name")).trim() : "";
                if (name.isEmpty() || FlowToolSchemas.isReadOnly(name)) continue;
                String result = m.get("result") != null ? String.valueOf(m.get("result")).trim() : "";
                if (result.toUpperCase(Locale.ROOT).startsWith("ERROR")) {
                    sawFailedWrite = true;
                } else {
                    sawSuccessWrite = true;
                }
            }
        }
        // 半写半错（既有成功写也有未解决 ERROR 写）不可视为“全部已完成”，须放行修复轨自愈
        return sawSuccessWrite && !sawFailedWrite;
    }

    private static boolean needsHallucinationRepair(String rawContent, String transcript, boolean hasCompletedWriteInReactSteps) {
        String s = stripThinkBlocks(rawContent);
        if (LEAK_PATTERN.matcher(s).find()) return true;
        if (TOOL_SYNTAX_ANYWHERE.matcher(s).find()) return true;
        // ReAct 前序跳已成功完成写工具时，末跳短确认或静默收口均合法，严禁误触修复轨互殴
        if (hasCompletedWriteInReactSteps) {
            return false;
        }
        if (s.isEmpty()) return true;
        if (s.equals("[]") || s.equals("{}")) return true;
        if (FAKE_MUTATION_CLAIM.matcher(s).find()) return true;
        if (s.length() <= 14
                && (s.startsWith("收到") || s.startsWith("好的") || s.startsWith("嗯") || s.startsWith("明白"))
                && ACTION_VERB_IN_TRANSCRIPT.matcher(transcript).find()) {
            return true;
        }
        return false;
    }

    private static boolean isPotentialLeak(String raw) {
        String s = stripThinkBlocks(raw);
        if (s.isEmpty()) return false;
        return LEAK_PATTERN.matcher(s).find()
                || TOOL_SYNTAX_ANYWHERE.matcher(s).find()
                || FAKE_MUTATION_CLAIM.matcher(s).find();
    }

    private static String stripThinkBlocks(String raw) {
        if (raw == null || raw.isEmpty()) return "";
        return raw
                .replaceAll("(?s)<think>.*?</think>", " ")
                .replaceAll("(?s)<think>.*$", " ")
                .replaceAll("\\s+", " ")
                .trim();
    }

    /**
     * 基于 PlatformModelCatalog 派生单一友好中文模型名映射：
     * 支持连字符/斜杠内部 ID 与带空格品牌名（如 MiniMax H3），全/半角同词括号去重 X（X）/X(X)→X，
     * 仅剔除纯内部路由 LLM ID 且清理连续/悬空分隔符，彻底杜绝裸英文或挖洞残句。
     */
    static String humanizeInternalModelIds(String text) {
        return humanizeInternalModelIds(text, null);
    }

    static String humanizeInternalModelIds(String text, PlatformModelCatalog catalog) {
        if (text == null || text.isEmpty()) return "";
        Matcher m = MODEL_TOKEN_PATTERN.matcher(text);
        StringBuffer sb = new StringBuffer();
        while (m.find()) {
            String rawToken = m.group();
            String mapped = resolveFriendlyModelLabel(rawToken, catalog);
            m.appendReplacement(sb, Matcher.quoteReplacement(mapped));
        }
        m.appendTail(sb);
        String s = sb.toString();
        // 全/半角括号同词回声去重：海螺H3（海螺H3） / NanoBanana(NanoBanana) → 单名
        s = ECHO_PAREN_PATTERN.matcher(s).replaceAll("$1");
        // 连续重复产品名合并：海螺H3、海螺H3 → 海螺H3
        s = DUPLICATE_FRIENDLY_MODEL_PATTERN.matcher(s).replaceAll("$1");
        s = s.replaceAll("[（(]\\s*[）)]", "");
        s = s.replaceAll("([、,/，])(?:\\s*[、,/，])+", "$1");
        s = s.replaceAll("([：:])\\s*[、,/，]+", "$1");
        s = s.replaceAll("[、,/，]+\\s*([？?。！!])", "$1");
        s = s.replaceAll("^\\s*[、,/，]+|[、,/，]+\\s*$", "");
        return s.replaceAll("\\s+", " ").trim();
    }

    private static String resolveFriendlyModelLabel(String rawToken, PlatformModelCatalog catalog) {
        String norm = rawToken.trim();
        PlatformModelCatalog.PlatformModel pm = lookupCatalogCaseInsensitive(catalog, norm);
        if (pm != null) {
            if ("TEXT".equalsIgnoreCase(pm.modality())) {
                return "";
            }
            return classifyFriendlyModelName(pm.id(), pm.name());
        }
        return classifyFriendlyModelName(norm, null);
    }

    private static PlatformModelCatalog.PlatformModel lookupCatalogCaseInsensitive(PlatformModelCatalog catalog, String token) {
        if (catalog == null || token == null || token.isBlank()) return null;
        PlatformModelCatalog.PlatformModel exact = catalog.get(token);
        if (exact != null) return exact;
        String low = token.toLowerCase(Locale.ROOT);
        for (PlatformModelCatalog.PlatformModel m : catalog.all()) {
            if (m.id().equalsIgnoreCase(low) || m.name().equalsIgnoreCase(low)) {
                return m;
            }
        }
        return null;
    }

    private static String classifyFriendlyModelName(String idOrToken, String catalogName) {
        String low = ((idOrToken != null ? idOrToken : "") + " " + (catalogName != null ? catalogName : ""))
                .toLowerCase(Locale.ROOT);
        if (low.contains("qwen4-") || low.contains("qwen3.") || low.contains("qwen/qwen")
                || low.contains("deepseek-v") || low.contains("cascade-v") || low.contains("z-ai/glm")
                || low.contains("kimi-k")) {
            return "";
        }
        if (low.contains("minimax") || low.contains("hailuo")) return "海螺H3";
        if (low.contains("seedance")) {
            if (low.contains("2-6") || low.contains("2.6") || low.contains("2_6")) {
                return low.contains("flash") ? "即梦2.6 Flash" : "即梦2.6";
            }
            if (low.contains("2-5") || low.contains("2.5") || low.contains("2_5")) return "即梦2.5";
            if (low.contains("1-5") || low.contains("1.5") || low.contains("1_5")) return "即梦1.5";
            return "即梦视频";
        }
        if (low.contains("seedream")) {
            if (low.contains("5-5") || low.contains("5.5") || low.contains("5_5")) return "即梦5.5";
            return "即梦生图";
        }
        if (low.contains("seed-audio") || low.contains("seed audio")) return "豆包语音";
        if (low.contains("happywan") || low.contains("wan3") || low.contains("wan 3") || low.contains("wan-3")
                || low.contains("wanx") || low.contains("wan2") || low.contains("wan-2") || low.contains("万相")) {
            return "通义万相";
        }
        if (low.contains("kling")) {
            if (low.contains("4.5") || low.contains("4-5") || low.contains("4_5")) return "可灵4.5";
            return "可灵";
        }
        if (low.contains("banana")) return "NanoBanana";
        if (low.contains("qwen-image") || low.contains("qwen image")) return "通义生图";
        if (low.contains("hy-3d") || low.contains("混元3d")) return "混元3D";
        if (catalogName != null && !catalogName.isBlank()) {
            return catalogName.replaceAll("[（(][^）)]*[）)]", "").trim();
        }
        return idOrToken != null ? idOrToken : "";
    }

    /**
     * 统一字幕与 question/say 硬门禁净化：
     * 剥离闭/未闭合 <think>、Markdown **、行首/行中列表前缀 ` - `、表格竖线 `|`、工具语法，
     * 内部模型 ID 映射中文友好名，并按自然分句安全截断（绝不给被截断的陈述半句强拼伪问号）。
     */
    static String sanitizeSubtitle(String raw, int maxChars) {
        return sanitizeSubtitle(raw, maxChars, null);
    }

    static String sanitizeSubtitle(String raw, int maxChars, PlatformModelCatalog catalog) {
        String s = stripThinkBlocks(raw);
        if (s.isEmpty() || s.equals("[]") || s.equals("{}")) return "";
        // 清理 Markdown 表格分隔符与竖线、加粗/反引号、行首与行中列表前缀
        s = s
                .replaceAll("\\|\\s*:?-{2,}:?\\s*(?=\\|)", " ")
                .replace("|", " ")
                .replaceAll("\\*\\*([^*]+)\\*\\*", "$1")
                .replaceAll("__([^_]+)__", "$1")
                .replace("`", "")
                .replaceAll("^\\s*(?:#{1,6}\\s+|[-*•]+\\s+)", "")
                .replaceAll("(?<=[：:，,。；;])[-*•]+\\s+", "")
                .replaceAll("\\s+[-*•]+\\s+", "，")
                .replaceAll("\\s+", " ")
                .trim();
        if (s.isEmpty()) return "";
        if (LEAK_PATTERN.matcher(s).find() || TOOL_SYNTAX_ANYWHERE.matcher(s).find()) return "";
        s = humanizeInternalModelIds(s, catalog);
        if (s.isEmpty()) return "";
        return trimToMaxCodePoints(s, maxChars);
    }

    static String trimToMaxCodePoints(String s, int maxCp) {
        if (s == null || maxCp <= 0) return "";
        String cleaned = stripDanglingTail(s.trim());
        if (cleaned.isEmpty()) return "";
        int totalCp = cleaned.codePointCount(0, cleaned.length());
        if (totalCp <= maxCp) return cleaned;

        int cutOffset = cleaned.offsetByCodePoints(0, maxCp);
        String window = cleaned.substring(0, cutOffset);
        int minSentenceBreak = Math.max(4, maxCp / 3);
        int minClauseBreak = Math.max(4, maxCp / 2);

        // 1. 优先退回前一个完整句末标点（保留真实句末问号/句号/感叹号，绝不捏造伪问号）
        for (int i = window.length() - 1; i >= 0; i--) {
            char ch = window.charAt(i);
            if (ch == '？' || ch == '?' || ch == '。' || ch == '！' || ch == '!') {
                if (window.codePointCount(0, i + 1) >= minSentenceBreak) {
                    String candidate = stripDanglingTail(window.substring(0, i + 1).trim());
                    if (!candidate.isEmpty()) return candidate;
                }
            }
        }
        // 2. 次优退回前一个分句标点（，/；/,/;），干净收口不加伪问号
        for (int i = window.length() - 1; i >= 0; i--) {
            char ch = window.charAt(i);
            if (ch == '，' || ch == ',' || ch == '；' || ch == ';') {
                if (window.codePointCount(0, i) >= minClauseBreak) {
                    String candidate = stripDanglingTail(window.substring(0, i).trim());
                    if (!candidate.isEmpty()) return candidate;
                }
            }
        }
        // 3. 兜底按码点安全截断 + 省略号（严禁在截断处强拼伪问号，保持语义诚实）
        int trimCp = Math.max(1, maxCp - 1);
        int safeEnd = cleaned.offsetByCodePoints(0, trimCp);
        String prefix = stripDanglingTail(cleaned.substring(0, safeEnd).trim());
        if (prefix.isEmpty()) prefix = cleaned.substring(0, safeEnd).trim();
        return prefix + "…";
    }

    private static String stripDanglingTail(String s) {
        if (s == null || s.isEmpty()) return "";
        String out = s.trim();
        String prev;
        do {
            prev = out;
            out = out.replaceAll("(?:——|--|[-|（(\\[【“「：:、，,;；\\s])+$", "").trim();
            // 剥离末尾因截断残留的孤立未闭合左括号及后面半截内容（如 "支持海螺H3（仅支" → "支持海螺H3"）
            int lastOpen = Math.max(out.lastIndexOf('（'), out.lastIndexOf('('));
            int lastClose = Math.max(out.lastIndexOf('）'), out.lastIndexOf(')'));
            if (lastOpen > lastClose && lastOpen > 0) {
                out = out.substring(0, lastOpen).trim();
            }
        } while (!out.equals(prev) && !out.isEmpty());
        return out;
    }

    Map<String, Object> sanitizeToolArguments(String toolName, Map<String, Object> rawArgs) {
        return sanitizeToolArguments(toolName, rawArgs, false);
    }

    Map<String, Object> sanitizeToolArguments(String toolName, Map<String, Object> rawArgs, boolean hasWriteInTurn) {
        Map<String, Object> args = rawArgs == null ? new LinkedHashMap<>() : new LinkedHashMap<>(rawArgs);
        if ("canvas_update_node".equals(toolName) || "canvas_create_tool_node".equals(toolName) || "canvas_inspiration_board".equals(toolName)) {
            // 口语通道已统一解耦至并发 flow_clarify，建卡/修改/灵感工具不再透传旧 say 参数
            args.remove("say");
        } else if (args.containsKey("say")) {
            Object sayObj = args.get("say");
            String rawSay = sayObj != null ? String.valueOf(sayObj).trim() : "";
            boolean badSay = rawSay.isEmpty() || LEAK_PATTERN.matcher(rawSay).find()
                    || TOOL_SYNTAX_ANYWHERE.matcher(rawSay).find()
                    || (!hasWriteInTurn && FAKE_MUTATION_CLAIM.matcher(rawSay).find());
            if (badSay) {
                args.remove("say");
            } else {
                String cleanSay = sanitizeSubtitle(rawSay, MAX_SAY_CHARS, platformModelCatalog);
                if (cleanSay.isEmpty()) args.remove("say");
                else args.put("say", cleanSay);
            }
        }
        if ("flow_clarify".equals(toolName)) {
            Object qObj = args.get("question");
            String rawQ = qObj != null ? String.valueOf(qObj).trim() : "";
            // 若同轮已成功执行写工具，或前序跳已写完，绝不用 FAKE_MUTATION_CLAIM 误杀合法确认句
            boolean syntaxLeak = LEAK_PATTERN.matcher(rawQ).find() || TOOL_SYNTAX_ANYWHERE.matcher(rawQ).find();
            boolean fakeClaim = !hasWriteInTurn && FAKE_MUTATION_CLAIM.matcher(rawQ).find();
            String cleanQ = (syntaxLeak || fakeClaim) ? "" : sanitizeSubtitle(rawQ, MAX_SAY_CHARS, platformModelCatalog);
            args.put("question", cleanQ.isEmpty() ? "请再确认下具体方向？" : cleanQ);
        }
        return args;
    }

    private static int extractReasoningTokens(JsonNode usage) {
        if (usage == null || !usage.isObject()) return -1;
        int rt = usage.path("completion_tokens_details").path("reasoning_tokens").asInt(-1);
        if (rt < 0) rt = usage.path("reasoning_tokens").asInt(-1);
        return rt;
    }

    private static final class ToolCallSlot {
        String id = "";
        final StringBuilder name = new StringBuilder();
        final StringBuilder args = new StringBuilder();
        long lastDeltaEmitNs = 0L;
        int lastDeltaSig = 0;

        String trimmedName() {
            return name.toString().trim();
        }

        String rawArgs() {
            return args.toString();
        }
    }

    /**
     * 轻量流式 JSON 字符串字段提取器（支持未闭合引号与常见转义序列，用于 tool_call_delta 逐句/逐行实时上屏）。
     */
    static String extractPartialJsonStringField(String rawJson, String fieldName) {
        if (rawJson == null || rawJson.isEmpty() || fieldName == null || fieldName.isEmpty()) return null;
        String needle = "\"" + fieldName + "\"";
        int searchFrom = 0;
        while (searchFrom < rawJson.length()) {
            int keyIdx = rawJson.indexOf(needle, searchFrom);
            if (keyIdx < 0) return null;
            int p = keyIdx + needle.length();
            while (p < rawJson.length() && Character.isWhitespace(rawJson.charAt(p))) p++;
            if (p >= rawJson.length() || rawJson.charAt(p) != ':') {
                searchFrom = keyIdx + needle.length();
                continue;
            }
            p++;
            while (p < rawJson.length() && Character.isWhitespace(rawJson.charAt(p))) p++;
            if (p >= rawJson.length() || rawJson.charAt(p) != '"') {
                return null;
            }
            p++; // skip opening quote
            StringBuilder out = new StringBuilder();
            while (p < rawJson.length()) {
                char c = rawJson.charAt(p);
                if (c == '"') {
                    return out.toString();
                }
                if (c == '\\') {
                    if (p + 1 >= rawJson.length()) {
                        // 末尾半截转义符暂不输出，等待下一包 delta
                        break;
                    }
                    char esc = rawJson.charAt(p + 1);
                    switch (esc) {
                        case '"' -> { out.append('"'); p += 2; }
                        case '\\' -> { out.append('\\'); p += 2; }
                        case '/' -> { out.append('/'); p += 2; }
                        case 'n' -> { out.append('\n'); p += 2; }
                        case 'r' -> { out.append('\r'); p += 2; }
                        case 't' -> { out.append('\t'); p += 2; }
                        case 'b' -> { out.append('\b'); p += 2; }
                        case 'f' -> { out.append('\f'); p += 2; }
                        case 'u' -> {
                            if (p + 6 <= rawJson.length()) {
                                String hex = rawJson.substring(p + 2, p + 6);
                                try {
                                    out.append((char) Integer.parseInt(hex, 16));
                                    p += 6;
                                } catch (NumberFormatException ignored) {
                                    return out.toString();
                                }
                            } else {
                                return out.toString();
                            }
                        }
                        default -> { out.append(esc); p += 2; }
                    }
                } else {
                    out.append(c);
                    p++;
                }
            }
            return out.toString();
        }
        return null;
    }

    static Map<String, Object> extractStreamingToolPartial(String toolName, String rawArgs) {
        if (rawArgs == null || rawArgs.length() < 8) return null;
        if ("canvas_layout_element".equals(toolName)) {
            String action = extractPartialJsonStringField(rawArgs, "action");
            if ("clear".equalsIgnoreCase(action)) return null;
            String kind = extractPartialJsonStringField(rawArgs, "kind");
            String text = extractPartialJsonStringField(rawArgs, "text");
            if ((kind != null && !"text".equalsIgnoreCase(kind)) || text == null || text.isEmpty()) {
                return null;
            }
            Map<String, Object> partial = new LinkedHashMap<>();
            partial.put("kind", "text");
            partial.put("text", text);
            String size = extractPartialJsonStringField(rawArgs, "size");
            if (size != null && !size.isEmpty()) partial.put("size", size);
            String gl = extractPartialJsonStringField(rawArgs, "group_label");
            if (gl != null && !gl.isEmpty()) partial.put("group_label", gl);
            String col = extractPartialJsonStringField(rawArgs, "column");
            if (col != null && !col.isEmpty()) partial.put("column", col);
            String grp = extractPartialJsonStringField(rawArgs, "group");
            if (grp != null && !grp.isEmpty()) partial.put("group", grp);
            String anchor = extractPartialJsonStringField(rawArgs, "anchor");
            if (anchor != null && !anchor.isEmpty()) partial.put("anchor", anchor);
            return partial;
        }
        if ("canvas_create_tool_node".equals(toolName)) {
            String toolId = extractPartialJsonStringField(rawArgs, "tool_id");
            String docKind = extractPartialJsonStringField(rawArgs, "doc_kind");
            String content = extractPartialJsonStringField(rawArgs, "content");
            if (content == null || content.isEmpty()) return null;
            boolean isTextNote = (toolId == null || toolId.isEmpty()
                    || "text.note".equalsIgnoreCase(toolId)
                    || "board".equalsIgnoreCase(toolId)
                    || "table".equalsIgnoreCase(toolId)
                    || "doc".equalsIgnoreCase(toolId))
                    || (docKind != null && !docKind.isEmpty());
            if (!isTextNote) return null;
            Map<String, Object> partial = new LinkedHashMap<>();
            partial.put("tool_id", "text.note");
            partial.put("content", content);
            if (docKind != null && !docKind.isEmpty()) partial.put("doc_kind", docKind);
            String label = extractPartialJsonStringField(rawArgs, "label");
            if (label != null && !label.isEmpty()) partial.put("label", label);
            String gl = extractPartialJsonStringField(rawArgs, "group_label");
            if (gl != null && !gl.isEmpty()) partial.put("group_label", gl);
            String col = extractPartialJsonStringField(rawArgs, "column");
            if (col != null && !col.isEmpty()) partial.put("column", col);
            return partial;
        }
        return null;
    }

    private static int resolveToolCallIndex(JsonNode tc, NavigableMap<Integer, ToolCallSlot> tcAccum, int lastIdx) {
        if (tc.has("index") && !tc.path("index").isNull() && tc.path("index").isNumber()) {
            return tc.path("index").asInt(0);
        }
        String id = tc.path("id").asText("");
        if (!id.isEmpty()) {
            for (Map.Entry<Integer, ToolCallSlot> e : tcAccum.entrySet()) {
                if (id.equals(e.getValue().id)) return e.getKey();
            }
            if (!tcAccum.isEmpty()) {
                int maxKey = tcAccum.lastKey();
                ToolCallSlot lastSlot = tcAccum.get(maxKey);
                if (lastSlot != null && !lastSlot.id.isEmpty() && !lastSlot.id.equals(id)) {
                    return maxKey + 1;
                }
            }
        }
        return Math.max(0, lastIdx);
    }

    private static Set<String> extractToolNames(List<Map<String, Object>> tools) {
        if (tools == null || tools.isEmpty()) return Set.of();
        Set<String> names = new HashSet<>();
        for (Map<String, Object> t : tools) {
            if (t == null) continue;
            Object fn = t.get("function");
            if (fn instanceof Map<?, ?> fm && fm.get("name") != null) {
                String n = String.valueOf(fm.get("name")).trim();
                if (!n.isEmpty()) names.add(n);
            }
        }
        return names;
    }

    private static class PassResult {
        long firstReasoningMs = -1L;
        long firstActionMs = -1L;
        long ttftMs = -1L;
        long firstToolMs = -1L;
        long llmTotalMs = 0L;
        int promptTokens = 0;
        int cachedTokens = 0;
        int completionTokens = 0;
        int reasoningTokens = 0;
        int emittedToolCount = 0;
        boolean handoffRequested = false;
        String handoffMode = "direct";
        String handoffReason = null;
        String reply = "";
        String rawContent = "";
        boolean contentFlushed = false;
        List<String> emittedToolNames = new ArrayList<>();
        String errorMsg = null;
    }

    private PassResult runSsePass(
            FlowRouteRequest req,
            String endpoint,
            String authHeader,
            String provider,
            String model,
            List<Map<String, Object>> tools,
            List<Map<String, Object>> messages,
            int maxTokens,
            boolean isRepairPass,
            SseEmitter emitter,
            AtomicBoolean cancelled,
            AtomicReference<InputStream> upstreamRef
    ) {
        PassResult res = new PassResult();
        long tLlmStart = System.nanoTime();
        StringBuilder contentBuf = new StringBuilder();
        NavigableMap<Integer, ToolCallSlot> tcAccum = new TreeMap<>();
        Set<Integer> emittedIndices = new HashSet<>();
        Set<Integer> announcedStageIndices = new HashSet<>();
        Set<String> knownToolNames = extractToolNames(tools);
        int lastToolIdx = 0;
        boolean thinkingStageSent = false;
        boolean truncatedByLength = false;
        boolean isDirector = req != null && isDirectorTier(req.getTier());
        boolean isDeepThink = req != null && isDeepThinkTier(req.getTier());
        // 三档思考策略：fast(a3b)关思考极速交棒/操控(~0.4s)；director_fast(常规上下文调整)关思考直出(~1.5s)；deep(深度创意)开思考完整推理
        boolean enableThinking = isDeepThink;
        int thinkingBudget = resolveThinkingBudget(req, deepThinkingBudget > 0 ? deepThinkingBudget : 1024);
        boolean priorWriteOk = hasCompletedWriteInReactSteps(req);

        try {
            Map<String, Object> body = buildChatBody(model, provider, messages, tools, maxTokens, enableThinking, thinkingBudget, isDirector);
            String payload = objectMapper.writeValueAsString(body);
            HttpRequest httpReq = HttpRequest.newBuilder()
                    .uri(URI.create(endpoint))
                    .timeout(Duration.ofSeconds(isDeepThink ? 60 : (isDirector ? 40 : (isRepairPass ? 28 : 24))))
                    .header("Content-Type", "application/json")
                    .header("Authorization", authHeader)
                    .POST(HttpRequest.BodyPublishers.ofString(payload, StandardCharsets.UTF_8))
                    .build();

            HttpResponse<InputStream> resp = httpClient.send(httpReq, HttpResponse.BodyHandlers.ofInputStream());
            InputStream bodyStream = resp.body();
            upstreamRef.set(bodyStream);
            if (cancelled.get()) {
                closeQuietly(bodyStream);
                return res;
            }
            if (resp.statusCode() < 200 || resp.statusCode() >= 300) {
                String errBody = new String(bodyStream.readAllBytes(), StandardCharsets.UTF_8);
                log.warn("FlowRouteStream HTTP {} from {} ({}): {}", resp.statusCode(), endpoint, model, truncate(errBody, 240));
                res.errorMsg = "路由请求失败(" + resp.statusCode() + ")";
                return res;
            }

            try (BufferedReader reader = new BufferedReader(new InputStreamReader(bodyStream, StandardCharsets.UTF_8))) {
                String line;
                while (!cancelled.get() && (line = reader.readLine()) != null) {
                    if (!line.startsWith("data:")) continue;
                    String data = line.substring(5).trim();
                    if (data.isEmpty() || "[DONE]".equals(data)) continue;

                    JsonNode ev;
                    try {
                        ev = objectMapper.readTree(data);
                    } catch (Exception parseEx) {
                        log.debug("FlowRouteStream skip non-JSON SSE frame: {}", truncate(data, 120));
                        continue;
                    }
                    JsonNode usage = ev.path("usage");
                    if (usage.isObject() && !usage.isEmpty()) {
                        res.promptTokens = usage.path("prompt_tokens").asInt(res.promptTokens);
                        res.completionTokens = usage.path("completion_tokens").asInt(res.completionTokens);
                        res.cachedTokens = usage.path("prompt_tokens_details").path("cached_tokens").asInt(res.cachedTokens);
                        int rt = extractReasoningTokens(usage);
                        if (rt >= 0) res.reasoningTokens = rt;
                    }
                    JsonNode choices = ev.path("choices");
                    if (!choices.isArray() || choices.isEmpty()) continue;
                    String finishReason = choices.get(0).path("finish_reason").asText("");
                    if ("length".equalsIgnoreCase(finishReason)) {
                        truncatedByLength = true;
                        log.warn("FlowRouteStream hit finish_reason=length ({}, maxTokens={})", model, maxTokens);
                    }
                    JsonNode delta = choices.get(0).path("delta");

                    String rc = delta.path("reasoning_content").asText("");
                    if (!rc.isEmpty()) {
                        if (res.firstReasoningMs < 0) res.firstReasoningMs = msSince(tLlmStart);
                        if (!thinkingStageSent && !cancelled.get()) {
                            thinkingStageSent = true;
                            sendSseEvent(emitter, "stage", Map.of("tool", "thinking", "label", "思考中"), cancelled);
                        }
                    }

                    String c = delta.path("content").asText("");
                    if (!c.isEmpty()) {
                        if (res.firstActionMs < 0) res.firstActionMs = msSince(tLlmStart);
                        if (!thinkingStageSent && res.emittedToolCount == 0 && !cancelled.get()) {
                            thinkingStageSent = true;
                            sendSseEvent(emitter, "stage", Map.of("tool", "thinking", "label", "思考中"), cancelled);
                        }
                        if (contentBuf.length() < INTERNAL_CONTENT_CAP) {
                            int remain = INTERNAL_CONTENT_CAP - contentBuf.length();
                            contentBuf.append(c.length() > remain ? c.substring(0, remain) : c);
                        }
                    }

                    JsonNode tcs = delta.path("tool_calls");
                    if (tcs.isArray()) {
                        for (JsonNode tc : tcs) {
                            int idx = resolveToolCallIndex(tc, tcAccum, lastToolIdx);
                            lastToolIdx = idx;
                            if (emittedIndices.contains(idx)) continue;

                            ToolCallSlot slot = tcAccum.computeIfAbsent(idx, k -> new ToolCallSlot());
                            String id = tc.path("id").asText("");
                            if (!id.isEmpty()) slot.id = id;
                            JsonNode fn = tc.path("function");
                            String name = fn.path("name").asText("");
                            String args = fn.path("arguments").asText("");
                            if (!name.isEmpty()) slot.name.append(name);
                            if (!args.isEmpty()) slot.args.append(args);
                            if (res.firstActionMs < 0 && (!name.isEmpty() || !args.isEmpty())) {
                                res.firstActionMs = msSince(tLlmStart);
                            }

                            String curTool = slot.trimmedName();
                            boolean toolNameReady = !curTool.isEmpty()
                                    && (knownToolNames.isEmpty() || knownToolNames.contains(curTool));
                            if (toolNameReady && !announcedStageIndices.contains(idx) && slot.args.length() > 0) {
                                String stLabel = FlowToolSchemas.stageLabel(curTool);
                                if (stLabel != null && announcedStageIndices.add(idx) && !cancelled.get()) {
                                    sendSseEvent(emitter, "stage", Map.of("tool", curTool, "label", stLabel), cancelled);
                                }
                            }
                            if (toolNameReady && isCompleteJsonObject(slot.rawArgs())) {
                                emitNativeToolCall(idx, slot, emittedIndices, emitter, cancelled, res, tLlmStart, priorWriteOk);
                                if (res.handoffRequested) {
                                    break;
                                }
                            } else if (toolNameReady && ("canvas_layout_element".equals(curTool) || "canvas_create_tool_node".equals(curTool))) {
                                long nowNs = System.nanoTime();
                                if (nowNs - slot.lastDeltaEmitNs >= 75_000_000L) {
                                    Map<String, Object> partial = extractStreamingToolPartial(curTool, slot.rawArgs());
                                    if (partial != null) {
                                        int sig = partial.hashCode();
                                        if (sig != slot.lastDeltaSig) {
                                            slot.lastDeltaEmitNs = nowNs;
                                            slot.lastDeltaSig = sig;
                                            String deltaId = (slot.id == null || slot.id.isEmpty()) ? "tc_" + idx : slot.id;
                                            Map<String, Object> dp = new LinkedHashMap<>();
                                            dp.put("id", deltaId);
                                            dp.put("index", idx);
                                            dp.put("name", curTool);
                                            dp.put("partial", partial);
                                            sendSseEvent(emitter, "tool_call_delta", dp, cancelled);
                                        }
                                    }
                                }
                            }
                        }
                    }
                    if (res.handoffRequested) {
                        break;
                    }
                }
            }

            // 正常 EOF 收尾：按索引顺序补发所有未下发的合法工具（含无参工具 ""），若 length 截断则主动通知前端避免静默丢卡
            if (!cancelled.get() && !res.handoffRequested) {
                int droppedTruncated = 0;
                for (Map.Entry<Integer, ToolCallSlot> entry : tcAccum.entrySet()) {
                    if (!emittedIndices.contains(entry.getKey())) {
                        int before = res.emittedToolCount;
                        emitNativeToolCall(entry.getKey(), entry.getValue(), emittedIndices, emitter, cancelled, res, tLlmStart, priorWriteOk);
                        if (truncatedByLength && res.emittedToolCount == before) {
                            droppedTruncated++;
                        }
                    }
                }
                if (truncatedByLength && droppedTruncated > 0) {
                    sendSseEvent(emitter, "stage", Map.of("tool", "length_truncated", "label", "内容较长已截断"), cancelled);
                    if (res.emittedToolCount == 0 && res.rawContent.isEmpty()) {
                        res.errorMsg = "输出过长被截断，请分步生成";
                    }
                }
            }

            res.llmTotalMs = msSince(tLlmStart);
            res.ttftMs = res.firstActionMs >= 0
                    ? res.firstActionMs
                    : (res.firstReasoningMs >= 0 ? res.firstReasoningMs : res.llmTotalMs);
            res.rawContent = stripThinkBlocks(contentBuf.toString());
            res.reply = res.emittedToolCount > 0 ? "" : sanitizeSubtitle(contentBuf.toString(), MAX_REPLY_CHARS, platformModelCatalog);
            return res;
        } catch (Exception e) {
            if (cancelled.get()) return res;
            for (Map.Entry<Integer, ToolCallSlot> entry : tcAccum.entrySet()) {
                if (!emittedIndices.contains(entry.getKey()) && isCompleteJsonObject(entry.getValue().rawArgs())) {
                    emitNativeToolCall(entry.getKey(), entry.getValue(), emittedIndices, emitter, cancelled, res, tLlmStart, priorWriteOk);
                }
            }
            log.warn("FlowRouteStream pass failed ({}): {}", model, e.getMessage());
            res.llmTotalMs = msSince(tLlmStart);
            res.ttftMs = res.firstActionMs >= 0
                    ? res.firstActionMs
                    : (res.firstReasoningMs >= 0 ? res.firstReasoningMs : res.llmTotalMs);
            res.errorMsg = "连接快模型超时，请重试";
            return res;
        } finally {
            InputStream cur = upstreamRef.getAndSet(null);
            closeQuietly(cur);
        }
    }

    private void emitNativeToolCall(
            int idx,
            ToolCallSlot slot,
            Set<Integer> emittedIndices,
            SseEmitter emitter,
            AtomicBoolean cancelled,
            PassResult res,
            long tLlmStart,
            boolean priorWriteOk
    ) {
        if (cancelled.get() || emittedIndices.contains(idx)) return;
        String name = slot.trimmedName();
        if (name.isEmpty()) return;
        ParsedArgs parsed = parseArgsStrict(slot.rawArgs());
        if (!parsed.valid()) {
            log.warn("FlowRouteStream drop malformed tool_call: idx={} tool={} raw={}", idx, name, truncate(slot.rawArgs(), 180));
            return;
        }
        if (!emittedIndices.add(idx)) return;

        // 服务端内部交棒开关：绝不下发前端，直接标记交棒档位(direct|think)并由 routeStream 无缝切入导演脑
        if (FlowToolSchemas.HANDOFF_TO_DIRECTOR_TOOL.equals(name)) {
            res.handoffRequested = true;
            Object modeObj = parsed.args().get("mode");
            String modeStr = modeObj != null ? String.valueOf(modeObj).trim().toLowerCase(Locale.ROOT) : "direct";
            res.handoffMode = "think".equals(modeStr) ? "think" : "direct";
            Object reasonObj = parsed.args().get("reason");
            res.handoffReason = reasonObj != null && !String.valueOf(reasonObj).isBlank()
                    ? truncate(String.valueOf(reasonObj).trim(), 32)
                    : "creative_handoff";
            return;
        }

        boolean hasWriteSoFar = priorWriteOk || res.emittedToolNames.stream().anyMatch(n -> !FlowToolSchemas.isReadOnly(n) && !"flow_clarify".equals(n));
        Map<String, Object> cleanArgs = sanitizeToolArguments(name, parsed.args(), hasWriteSoFar);
        if (res.firstToolMs < 0) res.firstToolMs = msSince(tLlmStart);
        res.emittedToolCount++;
        res.emittedToolNames.add(name);

        String id = (slot.id == null || slot.id.isEmpty()) ? "tc_" + idx : slot.id;
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("id", id);
        payload.put("name", name);
        payload.put("arguments", cleanArgs);
        payload.put("index", idx);
        sendSseEvent(emitter, "tool_call", payload, cancelled);
    }

    /** 基于 tier + ToolSpec 单一真源计算思考预算：快档默认 384，深档按配置（默认 1024） */
    static int resolveThinkingBudget(FlowRouteRequest req) {
        return resolveThinkingBudget(req, 1024);
    }

    static int resolveThinkingBudget(FlowRouteRequest req, int deepBudget) {
        boolean isDeep = req != null && "deep".equalsIgnoreCase(String.valueOf(req.getTier()).trim());
        int budget = isDeep ? Math.max(DEFAULT_THINKING_BUDGET, deepBudget) : DEFAULT_THINKING_BUDGET;
        if (req == null || req.getReactSteps() == null || req.getReactSteps().isEmpty()) {
            return budget;
        }
        for (Map<String, Object> step : req.getReactSteps()) {
            if (step == null) continue;
            Object tcs = step.get("tool_calls");
            if (!(tcs instanceof List<?> list)) continue;
            for (Object item : list) {
                if (!(item instanceof Map<?, ?> m)) continue;
                String name = m.get("name") != null ? String.valueOf(m.get("name")).trim() : "";
                int hint = FlowToolSchemas.thinkingBudgetHint(name);
                if (hint > budget) budget = hint;
            }
        }
        return budget;
    }

    Map<String, Object> buildChatBody(
            String model,
            String provider,
            List<Map<String, Object>> messages,
            List<Map<String, Object>> tools,
            int maxTokens,
            boolean enableThinking,
            int thinkingBudget,
            boolean isDeep
    ) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("model", model);
        body.put("messages", messages);
        body.put("tools", tools);
        body.put("tool_choice", "auto");
        body.put("enable_thinking", enableThinking);
        if ("dashscope".equals(provider)) {
            if (enableThinking && thinkingBudget > 0) {
                body.put("thinking_budget", thinkingBudget);
            }
        } else {
            // Tokengine / DeepSeek V4 / Volcengine 兼容开关：显式传 thinking.type=disabled|enabled 才真正生效
            body.put("thinking", Map.of("type", enableThinking ? "enabled" : "disabled"));
        }
        // 导演轨解冻温度至 0.5 释放创作灵气，快轨操控保持 0.05 稳准确定性
        body.put("temperature", isDeep ? DEEP_CREATIVE_TEMPERATURE : (enableThinking ? 0.05 : 0));
        body.put("max_tokens", maxTokens);
        body.put("stream", true);
        if ("dashscope".equals(provider)) {
            body.put("stream_options", Map.of("include_usage", true));
        }
        return body;
    }

    private String renderFastPersonalization(Long userId, FlowRouteRequest req) {
        if (personalizationContextService == null || userId == null || req == null) {
            return "";
        }
        String rendered = personalizationContextService.renderForFastBrain(
                userId, req.getTurnId(), Boolean.TRUE.equals(req.getPersonalizationMuted()));
        return rendered != null ? rendered : "";
    }

    /** 兼容历史反射单测 6 参签名（忽略幽灵 autonomyMode，绝不注入提示词） */
    List<Map<String, Object>> buildMessages(
            String ignoredLegacyMode,
            FlowRouteRequest req,
            String materialIndex,
            String personalizationBlock,
            String transcript,
            String extraUserNudge
    ) {
        return buildMessages(req, materialIndex, personalizationBlock, transcript, extraUserNudge);
    }

    List<Map<String, Object>> buildFastOpsMessages(
            FlowRouteRequest req,
            String materialIndex,
            String personalizationBlock,
            String transcript,
            String extraUserNudge
    ) {
        return buildMessagesWithPrompt(req, FAST_OPS_SYSTEM_PROMPT, materialIndex, personalizationBlock, transcript, extraUserNudge, false);
    }

    List<Map<String, Object>> buildDirectorMessages(
            FlowRouteRequest req,
            String materialIndex,
            String personalizationBlock,
            String transcript,
            String extraUserNudge
    ) {
        return buildMessagesWithPrompt(req, DIRECTOR_SYSTEM_PROMPT, materialIndex, personalizationBlock, transcript, extraUserNudge, true);
    }

    /**
     * 构造严格 Append-Only OpenAI 多轮 messages（兼容单测调用，默认沿用 STATIC_SYSTEM_PROMPT）：
     * 1. [systemPrompt] + [创作备忘录 sessionMemory] 置于静态前缀（在 recentTurns 之前，整个 Compaction 周期 100% 命中 KV Cache）；
     * 2. recentTurns 原样保留真实 tool_calls；
     * 3. 尾消息不注入幽灵 [当前模式]，ReAct 续跳仅在拓扑变化时追加极简 [画布增量更新]。
     */
    List<Map<String, Object>> buildMessages(
            FlowRouteRequest req,
            String materialIndex,
            String personalizationBlock,
            String transcript,
            String extraUserNudge
    ) {
        return buildMessagesWithPrompt(req, STATIC_SYSTEM_PROMPT, materialIndex, personalizationBlock, transcript, extraUserNudge, false);
    }

    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> buildMessagesWithPrompt(
            FlowRouteRequest req,
            String baseSystemPrompt,
            String materialIndex,
            String personalizationBlock,
            String transcript,
            String extraUserNudge,
            boolean stripMechanicalNoise
    ) {
        List<Map<String, Object>> msgs = new ArrayList<>();
        String sessionMemory = req != null && req.getSessionMemory() != null ? req.getSessionMemory().trim() : "";
        String systemPrefix = sessionMemory.isEmpty()
                ? baseSystemPrompt
                : baseSystemPrompt + "\n\n[创作备忘录]\n" + truncate(sessionMemory, 900);
        msgs.add(Map.of("role", "system", "content", systemPrefix));

        List<Map<String, Object>> turns = req != null ? req.getRecentTurns() : null;
        if (turns != null && !turns.isEmpty()) {
            int start = Math.max(0, turns.size() - MAX_HISTORY_TURNS);
            int syntheticSeq = 1;
            for (int i = start; i < turns.size(); i++) {
                Map<String, Object> t = turns.get(i);
                if (t == null) continue;
                String userText = t.get("user") != null ? String.valueOf(t.get("user")).trim() : "";
                String replyText = t.get("reply") != null ? String.valueOf(t.get("reply")).trim() : "";
                if (userText.isEmpty()) continue;

                Object rawTcs = t.get("tool_calls");
                if (rawTcs instanceof List<?> tcList && !tcList.isEmpty()) {
                    List<Map<String, Object>> oaiToolCalls = new ArrayList<>();
                    List<Map<String, Object>> toolReplies = new ArrayList<>();
                    for (Object item : tcList) {
                        if (!(item instanceof Map<?, ?> m)) continue;
                        String fnName = m.get("name") != null ? String.valueOf(m.get("name")).trim() : "";
                        if (fnName.isEmpty()) continue;
                        String callId = m.get("id") != null && !String.valueOf(m.get("id")).isBlank()
                                ? String.valueOf(m.get("id")).trim()
                                : ("hist_tc_" + (syntheticSeq++));
                        Object argsObj = m.get("arguments");
                        String argsJson = argsObj instanceof String s ? s : safeJson(argsObj != null ? argsObj : Map.of(), "{}");
                        String resStr = m.get("result") != null && !String.valueOf(m.get("result")).isBlank()
                                ? String.valueOf(m.get("result"))
                                : "ok";

                        Map<String, Object> tcEntry = new LinkedHashMap<>();
                        tcEntry.put("id", callId);
                        tcEntry.put("type", "function");
                        tcEntry.put("function", Map.of("name", fnName, "arguments", argsJson));
                        oaiToolCalls.add(tcEntry);

                        Map<String, Object> trEntry = new LinkedHashMap<>();
                        trEntry.put("role", "tool");
                        trEntry.put("tool_call_id", callId);
                        trEntry.put("content", resStr);
                        toolReplies.add(trEntry);
                    }
                    if (!oaiToolCalls.isEmpty()) {
                        msgs.add(Map.of("role", "user", "content", userText));
                        Map<String, Object> asst = new LinkedHashMap<>();
                        asst.put("role", "assistant");
                        asst.put("content", "");
                        asst.put("tool_calls", oaiToolCalls);
                        msgs.add(asst);
                        msgs.addAll(toolReplies);
                        if (!replyText.isEmpty() && !isDuplicateClarifyReply(oaiToolCalls, replyText)) {
                            msgs.add(Map.of("role", "assistant", "content", replyText));
                        }
                        continue;
                    }
                }

                // 纯讨论轮（无工具调用）
                if (!replyText.isEmpty()
                        && !replyText.startsWith("连接中断")
                        && !replyText.startsWith("连接快模型超时")
                        && !replyText.startsWith("路由请求失败")) {
                    msgs.add(Map.of("role", "user", "content", userText));
                    msgs.add(Map.of("role", "assistant", "content", replyText));
                }
            }
        }

        List<Map<String, Object>> reactSteps = req != null ? req.getReactSteps() : null;
        if (hasAnyReactToolCall(reactSteps)) {
            String rawHop0 = (req.getInitialTopologyText() != null && !req.getInitialTopologyText().isBlank())
                    ? req.getInitialTopologyText().trim()
                    : (req.getTopologyText() != null ? req.getTopologyText().trim() : "");
            String hop0Topology = stripMechanicalNoise ? stripMechanicalNoiseForDirector(rawHop0) : rawHop0;
            msgs.add(Map.of("role", "user", "content", buildCurrentUserMessage(personalizationBlock, hop0Topology, req.getCanvasDigest(), materialIndex, transcript)));

            int reactSeq = 1;
            for (Map<String, Object> step : reactSteps) {
                if (step == null) continue;
                Object rawTcs = step.get("tool_calls");
                if (!(rawTcs instanceof List<?> tcList) || tcList.isEmpty()) continue;
                List<Map<String, Object>> oaiToolCalls = new ArrayList<>();
                List<Map<String, Object>> toolReplies = new ArrayList<>();
                for (Object item : tcList) {
                    if (!(item instanceof Map<?, ?> m)) continue;
                    String fnName = m.get("name") != null ? String.valueOf(m.get("name")).trim() : "";
                    if (fnName.isEmpty()) continue;
                    String callId = m.get("id") != null && !String.valueOf(m.get("id")).isBlank()
                            ? String.valueOf(m.get("id")).trim()
                            : ("react_tc_" + (reactSeq++));
                    Object argsObj = m.get("arguments");
                    String argsJson = argsObj instanceof String s ? s : safeJson(argsObj != null ? argsObj : Map.of(), "{}");
                    String resStr = m.get("result") != null && !String.valueOf(m.get("result")).isBlank()
                            ? String.valueOf(m.get("result"))
                            : "ok";

                    Map<String, Object> tcEntry = new LinkedHashMap<>();
                    tcEntry.put("id", callId);
                    tcEntry.put("type", "function");
                    tcEntry.put("function", Map.of("name", fnName, "arguments", argsJson));
                    oaiToolCalls.add(tcEntry);

                    Map<String, Object> trEntry = new LinkedHashMap<>();
                    trEntry.put("role", "tool");
                    trEntry.put("tool_call_id", callId);
                    trEntry.put("content", resStr);
                    toolReplies.add(trEntry);
                }
                if (!oaiToolCalls.isEmpty()) {
                    Map<String, Object> asst = new LinkedHashMap<>();
                    asst.put("role", "assistant");
                    asst.put("content", "");
                    asst.put("tool_calls", oaiToolCalls);
                    msgs.add(asst);
                    msgs.addAll(toolReplies);
                }
            }

            String freshTopo = req.getTopologyText() != null ? req.getTopologyText().trim() : "";
            String topoDelta = computeTopologyDelta(hop0Topology, freshTopo);
            StringBuilder reactTailUser = new StringBuilder();
            if (!topoDelta.isEmpty()) {
                reactTailUser.append("[画布增量更新]\n")
                        .append(topoDelta)
                        .append("\n请基于工具结果与上述变更继续完成本轮指令；若已完成则简短一句收口（<=20字），勿重复执行已成功写操作。");
            }
            if (extraUserNudge != null && !extraUserNudge.isBlank()) {
                if (reactTailUser.length() > 0) {
                    reactTailUser.append("\n\n");
                }
                reactTailUser.append(extraUserNudge.trim());
            }
            if (reactTailUser.length() > 0) {
                msgs.add(Map.of("role", "user", "content", reactTailUser.toString()));
            }
            return msgs;
        }

        String rawTopo = req != null ? req.getTopologyText() : null;
        String effectiveTopo = stripMechanicalNoise ? stripMechanicalNoiseForDirector(rawTopo) : rawTopo;
        String latestUser = buildCurrentUserMessage(
                personalizationBlock,
                effectiveTopo,
                req != null ? req.getCanvasDigest() : null,
                materialIndex,
                transcript
        );
        if (extraUserNudge != null && !extraUserNudge.isBlank()) {
            latestUser = latestUser + "\n\n" + extraUserNudge;
        }
        msgs.add(Map.of("role", "user", "content", latestUser));
        return msgs;
    }

    private boolean isDuplicateClarifyReply(List<Map<String, Object>> oaiToolCalls, String replyText) {
        if (replyText == null || replyText.isBlank() || oaiToolCalls == null || oaiToolCalls.isEmpty()) {
            return false;
        }
        String normReply = replyText.replaceAll("\\s+", " ").trim();
        for (Map<String, Object> tc : oaiToolCalls) {
            if (tc == null) continue;
            Object fnObj = tc.get("function");
            if (!(fnObj instanceof Map<?, ?> fn)) continue;
            if (!"flow_clarify".equals(String.valueOf(fn.get("name")))) continue;
            String argsJson = fn.get("arguments") != null ? String.valueOf(fn.get("arguments")) : "";
            Map<String, Object> parsed = parseArgsMap(argsJson);
            Object qObj = parsed.get("question");
            if (qObj == null) continue;
            String normQ = String.valueOf(qObj).replaceAll("\\s+", " ").trim();
            if (normQ.isEmpty()) continue;
            if (normQ.equals(normReply)) return true;
            String sanitizedQ = sanitizeSubtitle(normQ, MAX_SAY_CHARS, platformModelCatalog);
            if (!sanitizedQ.isEmpty() && sanitizedQ.equals(normReply)) return true;
        }
        return false;
    }

    private static boolean hasAnyReactToolCall(List<Map<String, Object>> reactSteps) {
        if (reactSteps == null || reactSteps.isEmpty()) return false;
        for (Map<String, Object> step : reactSteps) {
            if (step == null) continue;
            Object rawTcs = step.get("tool_calls");
            if (rawTcs instanceof List<?> tcList && !tcList.isEmpty()) {
                for (Object item : tcList) {
                    if (item instanceof Map<?, ?> m && m.get("name") != null && !String.valueOf(m.get("name")).isBlank()) {
                        return true;
                    }
                }
            }
        }
        return false;
    }

    private static String computeTopologyDelta(String hop0Topo, String freshTopo) {
        if (freshTopo == null || freshTopo.isBlank()) return "";
        String norm0 = hop0Topo == null ? "" : hop0Topo.trim();
        String norm1 = freshTopo.trim();
        if (norm0.equals(norm1)) return "";
        if (norm0.isEmpty()) return truncate(norm1, 600);

        Set<String> oldLines = new HashSet<>();
        for (String line : norm0.split("\\R")) {
            String t = line.trim();
            if (!t.isEmpty()) oldLines.add(t);
        }
        StringBuilder diff = new StringBuilder();
        for (String line : norm1.split("\\R")) {
            String t = line.trim();
            if (t.isEmpty() || oldLines.contains(t)) continue;
            if (diff.length() > 0) diff.append('\n');
            diff.append(t);
            if (diff.length() >= 600) break;
        }
        return truncate(diff.toString(), 600);
    }

    private String buildCurrentUserMessage(
            String personalizationBlock,
            String topologyText,
            Map<String, Object> canvasDigest,
            String materialIndex,
            String transcript
    ) {
        StringBuilder sb = new StringBuilder();
        if (personalizationBlock != null && !personalizationBlock.isBlank()) {
            sb.append(personalizationBlock.trim()).append('\n');
        }
        String topologyBlock = (topologyText != null && !topologyText.isBlank())
                ? topologyText.trim()
                : safeJson(canvasDigest, "{}");
        if (!topologyBlock.startsWith("[画布拓扑")) {
            sb.append("[画布拓扑]\n");
        }
        sb.append(topologyBlock).append('\n');
        sb.append("[正式素材]\n").append(materialIndex).append('\n');
        sb.append("[用户指令]\n").append(transcript);
        return sb.toString();
    }

    /**
     * 按需视觉识图（显式区分成功与缺失/坏图/VLM 失败，杜绝返回假 OK 致模型凭空脑补光影）
     */
    public ImageAnalysisResult analyzeStandaloneImageResult(String fileRef, String question) {
        if (fileRef == null || fileRef.isBlank() || assetStorage == null || !assetStorage.exists(fileRef)) {
            return ImageAnalysisResult.failure("图片文件不存在或尚未生成完成，无法识图");
        }
        try (InputStream is = assetStorage.get(fileRef)) {
            byte[] bytes = is.readAllBytes();
            if (bytes.length == 0) {
                return ImageAnalysisResult.failure("图片文件为空或已损坏，无法识图");
            }
            Optional<String> analyzed = visualReferenceVlmService.analyzeImageStyle(bytes, question);
            if (analyzed == null || analyzed.isEmpty() || analyzed.get().isBlank()) {
                return ImageAnalysisResult.failure("视觉模型未能识别出有效画面特征，请确认图片完整清晰");
            }
            return ImageAnalysisResult.success(analyzed.get().trim());
        } catch (Exception e) {
            log.warn("analyzeStandaloneImageResult failed ({}): {}", fileRef, e.getMessage());
            return ImageAnalysisResult.failure("图片读取或视觉分析失败");
        }
    }

    public void invalidateMaterialCache(Long projectId) {
        if (projectId == null) {
            materialIndexCache.clear();
        } else {
            materialIndexCache.remove(projectId);
        }
    }

    String buildMaterialIndex(Long projectId) {
        if (projectId == null) return "无";
        long now = System.currentTimeMillis();
        CachedMaterials cached = materialIndexCache.get(projectId);
        if (cached != null && now < cached.expiresAtMs()) {
            return cached.index();
        }
        try {
            List<WorkspaceNode> list = workspaceNodeService.listOrBootstrap(projectId);
            if (list.isEmpty()) {
                putMaterialCache(projectId, "无", now);
                return "无";
            }
            StringBuilder sb = new StringBuilder();
            int shown = 0;
            int totalAssets = 0;
            for (WorkspaceNode n : list) {
                String nt = n.getNodeType() != null ? String.valueOf(n.getNodeType()).toUpperCase(Locale.ROOT) : "";
                if (MATERIAL_CONTAINER_TYPES.contains(nt)) {
                    continue;
                }
                String title = n.getTitle() != null ? n.getTitle().trim() : "";
                if ("agents.md".equalsIgnoreCase(title)
                        || (n.getContentJson() != null && n.getContentJson().contains("\"AGENTS_MD\""))) {
                    continue;
                }
                totalAssets++;
                if (shown < 30) {
                    sb.append('m').append(n.getId()).append('|')
                            .append(truncate(title, 40)).append('|')
                            .append(n.getMediaKind() != null ? n.getMediaKind() : nt)
                            .append('\n');
                    shown++;
                }
            }
            if (totalAssets > shown) {
                sb.append("...(共").append(totalAssets).append("项)");
            }
            String result = totalAssets == 0 ? "无" : sb.toString().trim();
            putMaterialCache(projectId, result, now);
            return result;
        } catch (Exception e) {
            return "无";
        }
    }

    private void putMaterialCache(Long projectId, String index, long now) {
        if (materialIndexCache.size() > 256) {
            materialIndexCache.clear();
        }
        materialIndexCache.put(projectId, new CachedMaterials(index, now + MATERIAL_CACHE_TTL_MS));
    }

    private void sendSseEvent(SseEmitter emitter, String eventName, Object data) {
        sendSseEvent(emitter, eventName, data, null);
    }

    private void sendSseEvent(SseEmitter emitter, String eventName, Object data, AtomicBoolean cancelled) {
        if (cancelled != null && cancelled.get()) return;
        try {
            emitter.send(SseEmitter.event().name(eventName).data(data));
        } catch (Exception e) {
            if (cancelled != null) {
                cancelled.set(true);
            }
        }
    }

    private boolean isCompleteJsonObject(String raw) {
        if (raw == null) return false;
        String s = raw.trim();
        if (s.length() < 2 || s.charAt(0) != '{' || s.charAt(s.length() - 1) != '}') return false;
        int depth = 0;
        boolean inStr = false;
        boolean escape = false;
        for (int i = 0; i < s.length(); i++) {
            char ch = s.charAt(i);
            if (escape) { escape = false; continue; }
            if (ch == '\\' && inStr) { escape = true; continue; }
            if (ch == '"') { inStr = !inStr; continue; }
            if (inStr) continue;
            if (ch == '{') depth++;
            else if (ch == '}') {
                depth--;
                if (depth == 0 && i != s.length() - 1) return false;
            }
        }
        if (depth != 0 || inStr) return false;
        try {
            JsonNode node = lenientMapper().readTree(s);
            return node != null && node.isObject();
        } catch (Exception e) {
            return false;
        }
    }

    /**
     * 记忆压缩专用全量格式化器：不截断轮数、长用户输入首尾兼顾保留，并吸收每轮 tool_calls 结构化动作与结果摘要
     */
    String formatTurnsForCompaction(List<Map<String, Object>> turns) {
        if (turns == null || turns.isEmpty()) return "";
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < turns.size(); i++) {
            Map<String, Object> row = turns.get(i);
            if (row == null) continue;
            String u = row.get("user") != null ? String.valueOf(row.get("user")).trim() : "";
            String r = row.get("reply") != null ? String.valueOf(row.get("reply")).trim() : "";
            String tcSummary = summarizeTurnToolCallsForCompaction(row);
            if (u.isEmpty() && r.isEmpty() && tcSummary.isEmpty()) continue;
            sb.append('[').append(i + 1).append("] ");
            if (!u.isEmpty()) sb.append("用户：").append(retainHeadTail(u, 2400, 1400, 800)).append('\n');
            if (!tcSummary.isEmpty()) sb.append("动作：").append(tcSummary).append('\n');
            if (!r.isEmpty()) sb.append("flow：").append(truncate(r, 400)).append('\n');
        }
        return sb.toString().trim();
    }

    private static String retainHeadTail(String s, int maxLen, int headLen, int tailLen) {
        if (s == null) return "";
        if (s.length() <= maxLen) return s;
        return s.substring(0, headLen) + "\n...[略]...\n" + s.substring(s.length() - tailLen);
    }

    private String summarizeTurnToolCallsForCompaction(Map<String, Object> row) {
        Object rawTcs = row.get("tool_calls");
        if (!(rawTcs instanceof List<?> list) || list.isEmpty()) {
            rawTcs = row.get("executedToolCalls");
        }
        if (!(rawTcs instanceof List<?> list) || list.isEmpty()) return "";
        StringBuilder sb = new StringBuilder();
        for (Object item : list) {
            if (!(item instanceof Map<?, ?> m)) continue;
            String fnName = m.get("name") != null ? String.valueOf(m.get("name")).trim() : "";
            if (fnName.isEmpty()) continue;
            if (sb.length() > 0) sb.append("；");
            sb.append(fnName);
            Object argsObj = m.get("arguments");
            Map<?, ?> am = null;
            if (argsObj instanceof Map<?, ?> map) {
                am = map;
            } else if (argsObj instanceof String s && !s.isBlank()) {
                am = parseArgsMap(s);
            }
            if (am != null && !am.isEmpty()) {
                List<String> kvs = new ArrayList<>();
                for (String key : List.of(
                        "group_label", "group_subtitle", "label", "tool_id", "sub_tool", "action",
                        "ratio", "model", "duration_sec", "question", "prompt", "content",
                        "prompt_append", "prompt_replace_from", "prompt_replace_to",
                        "content_replace_from", "content_replace_to",
                        "keep_old_compare", "targets", "target", "node_ids"
                )) {
                    Object v = am.get(key);
                    if (v == null) continue;
                    String valStr;
                    if (v instanceof Collection<?> col) {
                        if (col.isEmpty()) continue;
                        List<String> parts = new ArrayList<>();
                        for (Object el : col) {
                            if (el != null) {
                                String es = String.valueOf(el).replaceAll("\\s+", " ").trim();
                                if (!es.isEmpty()) parts.add(es);
                            }
                        }
                        if (parts.isEmpty()) continue;
                        valStr = "[" + String.join(",", parts) + "]";
                    } else {
                        valStr = String.valueOf(v).replaceAll("\\s+", " ").trim();
                    }
                    if (valStr.isEmpty()) continue;
                    int lim = ("prompt".equals(key) || "content".equals(key)) ? 140
                            : (key.startsWith("prompt_") || key.startsWith("content_") || "question".equals(key)) ? 60
                            : ("targets".equals(key) || "node_ids".equals(key)) ? 48 : 32;
                    kvs.add(key + "=" + truncate(valStr, lim));
                }
                Object editsObj = am.get("content_edits");
                if (editsObj instanceof List<?> edits && !edits.isEmpty()) {
                    List<String> pairs = new ArrayList<>();
                    for (Object eo : edits) {
                        if (!(eo instanceof Map<?, ?> em)) continue;
                        Object fromObj = em.containsKey("from") ? em.get("from") : em.get("find");
                        Object toObj = em.containsKey("to") ? em.get("to") : em.get("replace");
                        String fromStr = fromObj != null ? String.valueOf(fromObj).replaceAll("\\s+", " ").trim() : "";
                        String toStr = toObj != null ? String.valueOf(toObj).replaceAll("\\s+", " ").trim() : "";
                        if (!fromStr.isEmpty() || !toStr.isEmpty()) {
                            pairs.add(truncate(fromStr, 40) + "->" + truncate(toStr, 40));
                        }
                    }
                    if (!pairs.isEmpty()) {
                        kvs.add("content_edits=[" + String.join("; ", pairs) + "]");
                    }
                }
                Object swatchesObj = am.get("visual_swatches");
                if (swatchesObj instanceof List<?> swatches && !swatches.isEmpty()) {
                    List<String> labels = new ArrayList<>();
                    for (Object so : swatches) {
                        if (so instanceof Map<?, ?> sm) {
                            String lbl = sm.get("label") != null ? String.valueOf(sm.get("label")).replaceAll("\\s+", " ").trim() : "";
                            String hex = sm.get("color_hex") != null ? String.valueOf(sm.get("color_hex")).trim() : "";
                            if (!lbl.isEmpty() && !hex.isEmpty()) {
                                labels.add(lbl + "(" + hex + ")");
                            } else if (!lbl.isEmpty()) {
                                labels.add(lbl);
                            } else if (!hex.isEmpty()) {
                                labels.add(hex);
                            }
                        } else if (so != null) {
                            String lbl = String.valueOf(so).trim();
                            if (!lbl.isEmpty()) labels.add(lbl);
                        }
                    }
                    if (!labels.isEmpty()) {
                        kvs.add("visual_swatches=[" + String.join("/", labels) + "]");
                    }
                }
                if (!kvs.isEmpty()) {
                    sb.append('(').append(String.join(",", kvs)).append(')');
                }
            }
            // 保留工具执行结果摘要（明确保留 ERROR: 失败态与 VLM 识图观察结论），防止记忆压缩失忆
            Object resObj = m.get("result");
            if (resObj != null) {
                String resClean = String.valueOf(resObj).replaceAll("\\s+", " ").trim();
                if (!resClean.isEmpty() && !resClean.equalsIgnoreCase("ok")) {
                    sb.append("=>").append(truncate(resClean, 120));
                }
            }
            if (sb.length() >= 1200) break;
        }
        return truncate(sb.toString(), 1200);
    }

    /**
     * 记忆压缩结果确定性净化器：
     * 1. 剥离闭合/未闭合 <think> 思考块；
     * 2. 剥离画布短号（#1 / g1 / m12）且绝不破坏十六进制色值（#7fb8c4 / #123456）；
     * 3. 按 4 个固定槽位比例分配预算裁切至 <=480 字，确保【最新结论】绝不被整段腰斩。
     */
    static String sanitizeCompactedMemory(String raw) {
        if (raw == null || raw.isBlank()) return "";
        String s = raw
                .replaceAll("(?s)<think>.*?</think>", "")
                .replaceAll("(?s)<think>.*$", "")
                .trim();
        if (s.isEmpty()) return "";

        s = COMPACT_HANDLE_PATTERN.matcher(s).replaceAll("");
        s = s
                .replaceAll("[（(]\\s*[）)]", "")
                .replaceAll("[ \\t]{2,}", " ")
                .replaceAll("([、，,])(?:\\s*[、，,])+", "$1")
                .replaceAll("(?<=【[^】]{1,12}】)[ \\t]*[、，,]+", "")
                .replaceAll("[ \\t]*\\r?\\n[ \\t]*", "\n")
                .replaceAll("\\n{2,}", "\n")
                .trim();
        if (s.isEmpty() || s.length() <= COMPACTED_MEMORY_MAX_CHARS) {
            return s;
        }

        Matcher m = COMPACT_SLOT_HEADER_PATTERN.matcher(s);
        List<String> headers = new ArrayList<>();
        List<Integer> startIdx = new ArrayList<>();
        List<Integer> endIdx = new ArrayList<>();
        while (m.find()) {
            headers.add(m.group(1));
            startIdx.add(m.start());
            endIdx.add(m.end());
        }
        if (headers.size() < 2) {
            return trimSlotBody(s, COMPACTED_MEMORY_MAX_CHARS);
        }

        int n = headers.size();
        List<String> bodies = new ArrayList<>(n);
        int headerAndNlOverhead = n - 1;
        for (int i = 0; i < n; i++) {
            int bodyStart = endIdx.get(i);
            int bodyEnd = (i + 1 < n) ? startIdx.get(i + 1) : s.length();
            String body = s.substring(bodyStart, bodyEnd).replaceAll("\\s+", " ").trim();
            if (body.isEmpty()) body = "无";
            bodies.add(body);
            headerAndNlOverhead += headers.get(i).length();
        }

        int availableBody = Math.max(n * 4, COMPACTED_MEMORY_MAX_CHARS - headerAndNlOverhead);
        int[] weights = new int[n];
        for (int i = 0; i < n; i++) {
            weights[i] = switch (headers.get(i)) {
                case "【核心目标】" -> 20;
                case "【已定角色与视觉】" -> 32;
                case "【创作禁忌】" -> 24;
                case "【最新结论】" -> 24;
                default -> 25;
            };
        }

        int[] alloc = new int[n];
        boolean[] settled = new boolean[n];
        int remaining = availableBody;
        for (int iter = 0; iter < n; iter++) {
            int weightSum = 0;
            for (int i = 0; i < n; i++) {
                if (!settled[i]) weightSum += weights[i];
            }
            if (weightSum <= 0 || remaining <= 0) break;
            boolean anySettled = false;
            for (int i = 0; i < n; i++) {
                if (settled[i]) continue;
                int share = (int) ((long) remaining * weights[i] / weightSum);
                if (bodies.get(i).length() <= share) {
                    alloc[i] = bodies.get(i).length();
                    settled[i] = true;
                    remaining -= alloc[i];
                    anySettled = true;
                }
            }
            if (!anySettled) {
                int assigned = 0;
                for (int i = 0; i < n; i++) {
                    if (settled[i]) continue;
                    alloc[i] = Math.max(1, (int) ((long) remaining * weights[i] / weightSum));
                    assigned += alloc[i];
                }
                int leftover = remaining - assigned;
                for (int i = 0; i < n && leftover > 0; i++) {
                    if (!settled[i] && alloc[i] < bodies.get(i).length()) {
                        alloc[i]++;
                        leftover--;
                    }
                }
                while (leftover < 0) {
                    int maxIdx = -1;
                    for (int i = 0; i < n; i++) {
                        if (!settled[i] && (maxIdx < 0 || alloc[i] > alloc[maxIdx])) {
                            maxIdx = i;
                        }
                    }
                    if (maxIdx < 0 || alloc[maxIdx] <= 1) break;
                    alloc[maxIdx]--;
                    leftover++;
                }
                break;
            }
        }

        StringBuilder out = new StringBuilder();
        for (int i = 0; i < n; i++) {
            if (i > 0) out.append('\n');
            out.append(headers.get(i)).append(trimSlotBody(bodies.get(i), Math.max(1, alloc[i])));
        }
        return out.toString();
    }

    private static String trimSlotBody(String body, int maxChars) {
        if (body == null || maxChars <= 0) return "";
        String t = body.trim();
        if (t.length() <= maxChars) return t;
        if (maxChars == 1) return t.substring(0, 1);

        String window = t.substring(0, maxChars);
        int minSentence = Math.max(4, maxChars / 2);
        for (int i = window.length() - 1; i >= minSentence; i--) {
            char ch = window.charAt(i);
            if (ch == '。' || ch == '；' || ch == '！' || ch == '？' || ch == ';' || ch == '!') {
                String cand = window.substring(0, i + 1).trim();
                if (!cand.isEmpty()) return cand;
            }
        }
        for (int i = window.length() - 1; i >= minSentence; i--) {
            char ch = window.charAt(i);
            if (ch == '，' || ch == '、' || ch == ',') {
                String cand = window.substring(0, i).trim();
                if (!cand.isEmpty()) return cand;
            }
        }
        String cut = t.substring(0, maxChars - 1).replaceAll("[、，,;；：:（(]+$", "").trim();
        if (cut.isEmpty()) cut = t.substring(0, maxChars - 1).trim();
        return cut + "…";
    }

    /**
     * 会话记忆摘要压缩（Compaction）：独立全量格式化 + 工具摘要 + 固定 4 槽位覆盖式更新
     */
    public Map<String, Object> compactMemory(Long projectId, CompactMemoryRequest req) {
        long t0 = System.nanoTime();
        String prev = req != null && req.getPreviousSummary() != null ? req.getPreviousSummary().trim() : "";
        String conv = req != null ? formatTurnsForCompaction(req.getTurns()) : "";
        if (conv.isEmpty()) {
            return Map.of("ok", true, "summary", prev, "ms", msSince(t0));
        }
        StringBuilder userPrompt = new StringBuilder();
        if (!prev.isEmpty()) {
            userPrompt.append("已有创作备忘录：\n").append(prev).append("\n\n");
        }
        userPrompt.append("新增待压缩对话与画布操作记录（按时间先后，后者推翻前者时彻底覆盖删除旧设定）：\n")
                .append(truncate(conv, 16_000));
        String recentCtx = req != null && req.getRecentContext() != null ? req.getRecentContext().trim() : "";
        if (!recentCtx.isEmpty()) {
            userPrompt.append("\n\n近期未压缩的最新已确认决议（仅作覆写参照：若与上方旧记录冲突，以本最新决议为准并彻底删除旧设定；勿把未执行的打算写为已定）：\n")
                    .append(truncate(recentCtx, 4_000));
        }

        List<ResolvedTarget> candidates = new ArrayList<>();
        if (isDashscopeConfigured()) {
            String ep = stripTrailingSlash(dashscopeBaseUrl) + "/chat/completions";
            candidates.add(new ResolvedTarget("dashscope", ep, "Bearer " + dashscopeApiKey.trim(), defaultFastModel, null));
            String esc = resolveEscalateModel();
            if (!esc.equals(defaultFastModel)) {
                candidates.add(new ResolvedTarget("dashscope", ep, "Bearer " + dashscopeApiKey.trim(), esc, null));
            }
        }
        if (isTokengineConfigured()) {
            ApiKeyResolver.ResolvedCredential cred = resolveTokengineCred();
            if (cred != null && cred.apiKey() != null && !cred.apiKey().isBlank()) {
                String ep = cred.fullUrl() ? cred.base() : stripTrailingSlash(cred.base()) + "/chat/completions";
                candidates.add(new ResolvedTarget("tokengine", ep, cred.authHeader(), "deepseek-v4.1-flash", null));
            }
        }

        for (ResolvedTarget target : candidates) {
            try {
                Map<String, Object> body = new LinkedHashMap<>();
                body.put("model", target.model());
                body.put("messages", List.of(
                        Map.of("role", "system", "content", MEMORY_COMPACT_SYSTEM_PROMPT),
                        Map.of("role", "user", "content", userPrompt.toString())
                ));
                body.put("temperature", 0.1);
                body.put("max_tokens", 640);
                body.put("stream", false);
                if ("dashscope".equals(target.provider())) {
                    body.put("enable_thinking", false);
                }

                HttpRequest httpReq = HttpRequest.newBuilder()
                        .uri(URI.create(target.endpoint()))
                        .timeout(Duration.ofSeconds(22))
                        .header("Content-Type", "application/json")
                        .header("Authorization", target.authHeader())
                        .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(body), StandardCharsets.UTF_8))
                        .build();

                HttpResponse<String> resp = httpClient.send(httpReq, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
                if (resp.statusCode() >= 200 && resp.statusCode() < 300) {
                    JsonNode root = objectMapper.readTree(resp.body());
                    String compacted = sanitizeCompactedMemory(
                            root.path("choices").path(0).path("message").path("content").asText(""));
                    if (!compacted.isEmpty()) {
                        return Map.of("ok", true, "summary", compacted, "modelUsed", target.model(), "ms", msSince(t0));
                    }
                }
            } catch (Exception e) {
                log.warn("compactMemory failed on {}/{}: {}", target.provider(), target.model(), e.getMessage());
            }
        }
        return Map.of("ok", false, "summary", prev, "error", "compaction_failed", "ms", msSince(t0));
    }

    private String safeJson(Object obj, String fallback) {
        if (obj == null) return fallback;
        try {
            return objectMapper.writeValueAsString(obj);
        } catch (Exception e) {
            return fallback;
        }
    }

    private ApiKeyResolver.ResolvedCredential resolveTokengineCred() {
        ModelRequest dummy = ModelRequest.builder()
                .modality(Modality.TEXT)
                .scene("FLOW_FAST_ROUTE")
                .build();
        return apiKeyResolver.resolve(dummy, textProviderKey);
    }

    private record ParsedArgs(Map<String, Object> args, boolean valid) {}

    @SuppressWarnings("unchecked")
    private ParsedArgs parseArgsStrict(String raw) {
        if (raw == null || raw.isBlank()) {
            return new ParsedArgs(new LinkedHashMap<>(), true);
        }
        try {
            JsonNode node = lenientMapper().readTree(raw);
            if (node != null && node.isObject()) {
                Map<String, Object> map = lenientMapper().convertValue(node, LinkedHashMap.class);
                return new ParsedArgs(map != null ? map : new LinkedHashMap<>(), true);
            }
            return new ParsedArgs(Map.of(), false);
        } catch (Exception e) {
            return new ParsedArgs(Map.of(), false);
        }
    }

    private Map<String, Object> parseArgsMap(String raw) {
        ParsedArgs parsed = parseArgsStrict(raw);
        return parsed.args() != null ? parsed.args() : Map.of();
    }

    private static void closeQuietly(InputStream is) {
        if (is == null) return;
        try {
            is.close();
        } catch (IOException ignored) {
        }
    }

    private static String normalizeProvider(String p) {
        if (p == null) return "dashscope";
        String s = p.trim().toLowerCase(Locale.ROOT);
        return s.equals("tokengine") ? "tokengine" : "dashscope";
    }

    private static long msSince(long startNano) {
        return Math.max(0L, (System.nanoTime() - startNano) / 1_000_000L);
    }

    private static String stripTrailingSlash(String s) {
        if (s == null) return "";
        String r = s.trim();
        while (r.endsWith("/")) r = r.substring(0, r.length() - 1);
        return r;
    }

    private static String truncate(String s, int max) {
        if (s == null) return "";
        return s.length() <= max ? s : s.substring(0, max) + "...";
    }
}
