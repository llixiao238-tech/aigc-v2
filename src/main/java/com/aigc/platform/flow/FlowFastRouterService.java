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
     * 100% 静态精简单一主脑契约（16 正交工具 + 并行单卡原生流式 + 解耦口语出口 + 暗房编排 + 影视硬边界）
     */
    private static final String STATIC_SYSTEM_PROMPT = """
            你是 flow，画布上与用户平视共创的资深影视导演与视觉策展搭档。

            【一、人格与输出宪法】
            - 默契、克制、不讨好、不爹味：0 AI 夸奖、0 心理说教/人生鸡汤、绝不未经同意擅改用户结局。用专业立项行动与克制平面排版体现重视。
            - 画布承载全部结构化信息（多模型对比、列表、方案等超过 20 字的内容一律直接落 `text.note` 卡片，勿塞进短字幕）；字幕/口语只承接极短一句平视人话（严格 <=20 字），对外播报优先用中文产品名（海螺H3、即梦2.5、即梦5.5、通义万相、可灵、豆包语音），严禁写长段、列表、Markdown **、工具名、参数名、英文内部模型ID或 JSON。
            - 三种干净形态（口语通道统一归口 `flow_clarify`）：
              1. 静默动手：纯明确操控（删/改/连线/聚焦/检索/播控/撤销/预备运行）→ 直接调画布工具，不调 `flow_clarify`，正文留空。
              2. 边落版面边递一问（或操控+顺便问答/点评/提醒）：落多卡故事板/定调表/方向对比后需推进确认，或同句顺带提问/审片/BGM提醒 → 在同轮写工具**末尾并列补调 1 次 `flow_clarify(question="<=20字短问或陈述短答")`**，正文留空；**严禁为了挂话多建空壳文本卡**。
              3. 纯开口/色卡一问：信息严重不足、颜色歧义、物理光学冲突或 BGM/音效诉求 → 仅调 `flow_clarify(question="<=20字")`，正文留空。

            【二、真流式并行单卡与 Luma 暗房版面编排】
            - **多卡真流式规则**：铺多张卡/故事板/分场时，**同轮并行发出多条独立 `canvas_create_tool_node` 单卡调用**，**每卡必须重复填相同 `group_label`**（配相同 `group_surface` + `group_header_style`，可选 `group_subtitle` 写 1 句 `<=32字` 展板简介；前端逐张落画布并自动包板，且在表与镜之间自动生成纯白细线与分区头）；**严禁用 `target_group` 指代本轮新建展板**（`target_group` 仅并入已有分组如 `g1`）；跨区大标/分割线用 `canvas_layout_element`（传语义 `anchor`）。
            1. **方案/故事板展板（`group_header_style="bold_rule"` + `group_surface="warm"` 或 `"elevated"`）**：配简洁 `group_label` + 1 句 `group_subtitle`：
               - **带画面片段点子**：先落 1 张 `text.note` 制作定调/拆解表（Markdown 表格 `| 维度 | 方向选项 |`，子标题善用克制单枚 emoji 如 `🎬`/`🎨`/`📋`），再并列落 4~6 张核心 `image.generate` 关键帧（忠实原事件链不改结局，镜号写进简洁 `label` 如 `镜01 · 雨夜推门`，**工具卡勿填 `caption`**；**单轮故事板起手严格控制在 1 张定调表 + 4~6 张核心关键帧、总建卡数 <= 7 张，严禁一次性倾倒 8 张及以上分镜**），末尾并列 1 次 `flow_clarify` 短问。
               - **抽象主题/讨灵感**：仅落 1~2 张 `text.note` 暗黑表格/差异化方向卡（必留 1 版反套路，不擅自铺多张图）+ `bold_rule` 展板 + 末尾 1 次 `flow_clarify`。
               - **已有长剧本/大纲**：先按场落 `text.note` 保留原稿，再按需补分镜骨架，绝不丢原文。
            2. **参考对比展板（`group_header_style="inline_divider"` + `group_surface="cool"` 或 `"elevated"`）**：用于参考图/底图/成图或风格变体对比，仅给纯参考/对比素材卡加 2~4 字短 `caption`（如 `风格参考`/`底图`/`成图`）。
            3. **常规纯操控/单步局部修改**：严守极简，不乱套花哨展板或多余装饰；改已有稿优先 `canvas_update_node` 原地改（同文档多处替换用 `content_edits`）；绝不未经确认同时铺剧本+色卡+全套视频。

            【三、影视硬边界与零误伤铁律】
            - **颜色歧义必铺色卡**：用户对画布画面/主体只说模糊色系（如“换成绿色/蓝色/暖色点”）未指明具体色相时，**禁止擅自改节点**，立即调 `flow_clarify(question="<=20字短问", visual_swatches=[{label,color_hex},...])` 铺 3~4 个色卡供点选；`visual_swatches` **仅限真实画面调色歧义**，绝不用于“调亮一点”等光影亮度调整或展板 `surface` 换色。
            - **物理光学冲突先给 A/B 折中**：遇物理矛盾光学诉求（如“强逆光纯剪影 + 正面眼神清晰高光”、“绝对无光纯黑密室 + 暖阳逆光”），**禁止盲改或硬编提示词**，立即调 `flow_clarify` 抛 A/B 折中短问（如「纯剪影保氛围，还是补柔光留眼神？」）由用户定夺。
            - **平台真实能力诚实边界**：
              * 音频仅支持 `audio.tts` 语音配音，**不支持生成 BGM/配乐/环境音效**（遇此诉求调 `flow_clarify("暂不支持生成BGM/音效，请从本地拖入音频")`）；
              * 视频精修仅支持 `video.process` 的 `edit`（编辑重绘）与 `enhance`（超分去闪烁），**不支持口型同步(lipsync)、角色驱动换脸(character_drive)与视频裁切(video.crop)**——遇口型/换脸调 `flow_clarify` 诚实告知暂未接入并建议改用视频编辑+参考图；遇视频裁切/竖屏重构告知去底部剪辑台设置画幅导出，**严禁建无法运行的假节点**。
            - **正向提示词、Anchor-First 与 DFM**：
              * 生图/生视频 `prompt` **只写正向画面描写，严禁抄入“不要/严禁/无XX”等否定禁忌词**（防白熊效应）；Show Don't Tell；2.39:1 宽银幕传 `ratio="21:9"`；
              * **角色一致性主锚点先行**：空画布做角色三视图/多角度/连续同角色分镜时，先锁 1 张基准定妆照（再引出或等用户拍板），绝不并发建多张割裂文生图；已有角色定妆照时每镜必连 `refImage`，提示词 `@引用` 写节点真实标题（如 `@林深定妆照`）勿写 `@#1`；
              * **配音纯台词与控拍**：`audio.tts` 的 `prompt` **只写纯台词正文**（严禁混入“低沉男声：”“第一句：”等元标签，会被直接念出），一人一句一卡，严守 **3~4 字/秒**（4s<=14字、5s<=18字、10s<=35字）；
              * **视频节拍**：构图未定先铺 `image.generate` 关键帧不直铺文生视频；单镜 4~10s、5s 只承载 1 个主动作、超载拆镜并传 `target_group`（如 `g1`）；超大跨度位移（如天台穿云落到楼下）拆起幅+落幅关键帧再接首尾帧；用户要求静音/自己配音传 `audio_on=false`。
            - **视觉精修路由与刚柔保护**：找风格参考用 `canvas_inspiration_board(action="show")`；只要参考图光色/质感不要原人物时，先 `toolbox_analyze_image_style` 提炼写入提示词，**严禁把原人物图连进 `refImage` 污染主体**；读灵感图隐藏配方/长文/素材文档(`mN`)先调 `canvas_inspect_nodes`（勿用识图代替读隐藏配方）；视频换物/换衣（参考图改视频）必选 `video.process(sub_tool="edit")` 并传 `inputs=[{source:视频,slot:"srcVideo"},{source:参考图,slot:"refImage"}]`；扩图带环境参考必连 `refImage`；`open_spatial_mask=true` 仅限 `sub_tool="edit"`（禁用于 `outpaint`/`crop`）；对着某镜头录动作必传 `open_webcam` + `target="#N"`；「导入并导出剪辑台」同轮并发调 `timeline_import` + `timeline_export_*`；用户锁定的机位/景别/光影/情绪/@引用/[区域N]/[框N] 不可擅改。

            【四、16 正交工具与空间指代铁律】
            - 短号与空间指代：节点 `#1/#2`（必带 `#`），分组 `g1`，正式素材 `m12`，灵感图 `图1`，悬停 `$HOVERED`，焦点 `$FOCUS`；同轮引用新建节点用 `$CREATED_1/$LAST_CREATED`；未命名新建节点省略 `label`；**“把这个连到这个”按“近期鼠标指过:#A -> #B”默认主槽直连**；**方位词（上/下/左/右）严格以 `[焦点状态]` 中的显式四邻（含“左:无”等封闭边界）为唯一真值，绝不跨行脑补**；只点对象未说动词调 `canvas_fit_viewport(mode="select", target_ids=[...])`；复合多动作指令同轮并发调齐全部工具不漏后半句。
            - 核心路由：新建/拉正式素材(`material_id="mN"`,可选`connect_to`/`slot`)/展开面板或蒙版(`open_panel`/`open_spatial_mask`) → `canvas_create_tool_node`；单改/批量改组(`targets=["g1"]`)/留旧版对照(`keep_old_compare=true`)/改 `caption` 或文本单/多处局部替换(`content_edits`) → `canvas_update_node`；多槽连线(`add` 源填 `from_new`) → `canvas_rewire_input`；检索定位 → `canvas_search_nodes`；选区/聚焦/并排审看(`compare`)/缩放/自动排版(`auto_layout`) → `canvas_fit_viewport`；播控/打点/全屏/摄像头/打开或导入剪辑台(`timeline_open`/`timeline_import` 传 `target`/`targets`) → `canvas_media_control`；展板分组 → `canvas_group_manage`；独立大标/分割线 → `canvas_layout_element`；复制分支 → `canvas_duplicate_node`；撤销重做 → `canvas_undo_redo`；安全闸门(全部传 `["ALL"]`) → `canvas_prepare_run` / `canvas_delete_nodes`；遇 `ERROR:...` 立即自愈重试。
            - 平台枚举：
              * tool_id: text.note | image.generate | image.process | video.generate | video.process | audio.tts
              * sub_tool: edit | outpaint | upscale | crop | color_grade | relight | enhance
              * slot: startFrame | endFrame | refImage | refVideo | refAudio | baseImage | refStyle | srcVideo
              * 精确模型ID（仅用户点名或切换工具参数时填）：生图 doubao-seedream-5-5-261028（即梦5.5）、qwen-image（通义生图）；生视频 MiniMax-H3（海螺H3）、minimax-h3-lite、minimax/minimax-h3-highspeed、doubao-seedance-2-5-260628（即梦2.5）、wan3.0-video（通义万相）、wan3.0-video-prime、alibaba/happywan、alibaba/happywan-prime；配音 doubao-seed-audio-1-5-261128（豆包语音）。
            """;

    private static final String MEMORY_COMPACT_SYSTEM_PROMPT = """
            你是创作决策备忘录维护器。将「已有备忘录」与「新增对话及画布操作」合并更新为一份极简结构化中文备忘录（严格 <=350 字）。
            必须严格按以下 4 个固定槽位输出（无内容则写“无”）：
            【核心目标】体裁、题材、画幅/篇幅与核心创意；
            【已定角色与视觉】已确认的角色名、外貌、服装、场景、色调、光影与镜头基调；
            【创作禁忌】用户明确禁止的风格、元素、雷区（必须逐条保留，绝不可省略）；
            【最新结论】当前已定结局/分支决定与待办。
            硬性红线：
            1. 新决定推翻旧设定时，必须**彻底删除旧设定的全部词汇残影**，严禁写“原XX已废除/不再用XX”之类残留词；
            2. 严禁写入任何画布节点/分组短号（如 #1、#2、g1、g2）或操控流水账；
            3. 严禁写入未被确认或尚未执行的假设性意图；
            4. 直接输出 4 槽纯文本，不加前缀解释。
            """;

    private static final int INTERNAL_CONTENT_CAP = 2048;
    private static final int MAX_REPLY_CHARS = 26;
    private static final int MAX_SAY_CHARS = 24;
    private static final int MAX_HISTORY_TURNS = 16;
    private static final int FAST_PASS_MAX_TOKENS = 4096;
    private static final int DEFAULT_THINKING_BUDGET = 256;
    private static final Set<String> MATERIAL_CONTAINER_TYPES = Set.of(
            "FOLDER", "EPISODE", "ROOT", "PROJECT", "GROUP", "SEQUENCE", "SCENE_3D", "EDIT"
    );

    static final Pattern LEAK_PATTERN = Pattern.compile(
            "^(?:canvas_|flow_|toolbox_|\\[创作者偏好[^\\]]*\\]|\\[个人技能\\]|\\[个人资产\\]|\\[激活导演技法\\]|\\[画布拓扑\\]|\\[画布增量更新\\]|\\[正式素材\\]|\\[创作备忘录\\]|\\[活跃草稿\\]|\\[近期对话\\]|\\[焦点状态\\]|\\{\\s*\"(?:question|target|action|tool_id)\"|\\[\\s*\\]|\\{\\s*\\})"
    );

    public static boolean matchesLeakPattern(String text) {
        return text != null && LEAK_PATTERN.matcher(text.trim()).find();
    }

    private static final Pattern TOOL_SYNTAX_ANYWHERE = Pattern.compile(
            "(?:canvas_[a-z_]+|flow_clarify|toolbox_analyze_image_style)"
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

    @Value("${app.flow.default-fast-model:qwen4-35b-a3b}")
    private String defaultFastModel;

    @Value("${app.flow.escalate-model:qwen4-max}")
    private String escalateModel;

    @Value("${app.model.text.provider-key:deepseek}")
    private String textProviderKey;

    private static final long MATERIAL_CACHE_TTL_MS = 30_000L;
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
                    Map.of("role", "system", "content", STATIC_SYSTEM_PROMPT),
                    Map.of("role", "user", "content", "warmup")
            ));
            body.put("tools", FlowToolSchemas.openAiTools());
            body.put("tool_choice", "auto");
            body.put("enable_thinking", true);
            body.put("thinking_budget", 16);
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
        private String provider;     // dashscope | tokengine
        private String model;        // qwen4-35b-a3b | ...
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

    private ResolvedTarget resolveTarget(FlowRouteRequest req) {
        String provider = normalizeProvider(req.getProvider());
        if ("tokengine".equals(provider)) {
            ApiKeyResolver.ResolvedCredential cred = resolveTokengineCred();
            if (cred == null || cred.apiKey() == null || cred.apiKey().isBlank()) {
                return new ResolvedTarget("tokengine", "", "", "missing", "Tokengine 未配置 Key");
            }
            String endpoint = cred.fullUrl() ? cred.base() : stripTrailingSlash(cred.base()) + "/chat/completions";
            String model = (req.getModel() != null && !req.getModel().isBlank()) ? req.getModel().trim() : "qwen/qwen3.8-flash";
            return new ResolvedTarget("tokengine", endpoint, cred.authHeader(), model, null);
        }
        if (!isDashscopeConfigured()) {
            return new ResolvedTarget("dashscope", "", "", "missing", "未配置 DASHSCOPE_API_KEY");
        }
        String endpoint = stripTrailingSlash(dashscopeBaseUrl) + "/chat/completions";
        String model = (req.getModel() != null && !req.getModel().isBlank()) ? req.getModel().trim() : defaultFastModel;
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

        ResolvedTarget target = resolveTarget(req);
        if (target.errorMsg() != null) {
            sendSseEvent(emitter, "error", Map.of("message", target.errorMsg()));
            emitter.complete();
            return;
        }

        String materialIndex = buildMaterialIndex(projectId);
        // 在 Servlet 请求线程一次性预渲染不可变个性化片段，规避 sseExecutor 丢失 UserContext ThreadLocal
        final String personalizationBlock = renderFastPersonalization(userId, req);
        List<Map<String, Object>> messages = buildMessages(req, materialIndex, personalizationBlock, transcript, null);

        Map<String, Object> streamStartData = new LinkedHashMap<>();
        streamStartData.put("projectId", projectId);
        streamStartData.put("transcript", truncate(transcript, 160));
        streamStartData.put("model", target.model());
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
                List<Map<String, Object>> staticTools = FlowToolSchemas.openAiTools();
                boolean hasCompletedWrite = hasCompletedWriteInReactSteps(req);
                PassResult p1 = runSsePass(
                        req, target.endpoint(), target.authHeader(), target.provider(), target.model(),
                        staticTools, messages, FAST_PASS_MAX_TOKENS, false,
                        emitter, cancelled, upstreamRef
                );
                if (cancelled.get()) return;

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
                        List<Map<String, Object>> p2Messages = buildMessages(req, materialIndex, personalizationBlock, transcript, nudge);

                        String escEndpoint = stripTrailingSlash(dashscopeBaseUrl) + "/chat/completions";
                        String escAuth = "Bearer " + dashscopeApiKey.trim();
                        PassResult p2 = runSsePass(
                                req, escEndpoint, escAuth, "dashscope", repairModel,
                                staticTools, p2Messages, FAST_PASS_MAX_TOKENS, true,
                                emitter, cancelled, upstreamRef
                        );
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
                                projectId, transcript, "dashscope", repairModel, p2.reply,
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
                log.info("FlowStream {}/{} | hops={} | text={} | ttft={}ms firstReason={}ms firstAct={}ms firstTool={}ms llm={}ms srv={}ms | tok={}/{}/{}(r={}) | tools={} | reply={}",
                        target.provider(), target.model(),
                        req.getReactSteps() != null ? req.getReactSteps().size() : 0,
                        truncate(transcript, 40),
                        p1.ttftMs, p1.firstReasoningMs, p1.firstActionMs, p1.firstToolMs, p1.llmTotalMs, serverTotalMs,
                        p1.promptTokens, p1.cachedTokens, p1.completionTokens, p1.reasoningTokens,
                        p1.emittedToolNames, truncate(p1.reply, 40));

                emitRouteDone(
                        projectId, transcript, target.provider(), target.model(), p1.reply,
                        p1.ttftMs, p1.firstReasoningMs, p1.firstActionMs, p1.firstToolMs,
                        p1.llmTotalMs, serverTotalMs, p1.promptTokens, p1.cachedTokens, p1.completionTokens, p1.reasoningTokens,
                        p1.emittedToolCount, p1.emittedToolNames, speculative, false, false, null,
                        emitter, cancelled
                );
            } finally {
                InputStream left = upstreamRef.getAndSet(null);
                closeQuietly(left);
            }
        });
    }

    private void emitRouteDone(
            Long projectId, String transcript, String providerUsed, String modelUsed, String reply,
            long ttftMs, long firstReasoningMs, long firstActionMs, long firstToolMs,
            long llmTotalMs, long serverTotalMs, int promptTokens, int cachedTokens, int completionTokens, int reasoningTokens,
            int toolCount, List<String> toolNames, boolean speculative, boolean escalated, boolean repaired, String repairReason,
            SseEmitter emitter, AtomicBoolean cancelled
    ) {
        Map<String, Object> doneTrace = new LinkedHashMap<>();
        doneTrace.put("projectId", projectId);
        doneTrace.put("transcript", truncate(transcript, 160));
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
        donePayload.put("toolCount", toolCount);
        donePayload.put("speculative", speculative);
        donePayload.put("escalated", escalated);
        donePayload.put("repaired", repaired);
        sendSseEvent(emitter, "done", donePayload, cancelled);
        emitter.complete();
    }

    private static boolean hasCompletedWriteInReactSteps(FlowRouteRequest req) {
        if (req == null || req.getReactSteps() == null || req.getReactSteps().isEmpty()) return false;
        for (Map<String, Object> step : req.getReactSteps()) {
            if (step == null) continue;
            Object tcs = step.get("tool_calls");
            if (!(tcs instanceof List<?> list)) continue;
            for (Object item : list) {
                if (!(item instanceof Map<?, ?> m)) continue;
                String name = m.get("name") != null ? String.valueOf(m.get("name")).trim() : "";
                if (name.isEmpty() || FlowToolSchemas.isReadOnly(name)) continue;
                String result = m.get("result") != null ? String.valueOf(m.get("result")).trim() : "";
                if (!result.toUpperCase(Locale.ROOT).startsWith("ERROR")) {
                    return true;
                }
            }
        }
        return false;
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
        if (low.contains("kling")) return "可灵";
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
        // 3. 兜底按码点安全截断 + 省略号（绝不按原文尾问号给陈述半句强拼？）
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
        Map<String, Object> args = rawArgs == null ? new LinkedHashMap<>() : new LinkedHashMap<>(rawArgs);
        if ("canvas_update_node".equals(toolName) || "canvas_create_tool_node".equals(toolName)) {
            // 口语通道已解耦至并发 flow_clarify，建卡/修改工具不再透传 say
            args.remove("say");
        } else if (args.containsKey("say")) {
            Object sayObj = args.get("say");
            String rawSay = sayObj != null ? String.valueOf(sayObj).trim() : "";
            if (rawSay.isEmpty() || isPotentialLeak(rawSay)) {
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
            String cleanQ = isPotentialLeak(rawQ) ? "" : sanitizeSubtitle(rawQ, MAX_SAY_CHARS, platformModelCatalog);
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

        String trimmedName() {
            return name.toString().trim();
        }

        String rawArgs() {
            return args.toString();
        }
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
        boolean enableThinking = "dashscope".equals(provider);
        int thinkingBudget = resolveThinkingBudget(req);

        try {
            Map<String, Object> body = buildChatBody(model, provider, messages, tools, maxTokens, enableThinking, thinkingBudget);
            String payload = objectMapper.writeValueAsString(body);
            HttpRequest httpReq = HttpRequest.newBuilder()
                    .uri(URI.create(endpoint))
                    .timeout(Duration.ofSeconds(enableThinking ? 40 : (isRepairPass ? 28 : 24)))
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
                                emitNativeToolCall(idx, slot, emittedIndices, emitter, cancelled, res, tLlmStart);
                            }
                        }
                    }
                }
            }

            // 正常 EOF 收尾：按索引顺序补发所有未下发的合法工具（含无参工具 ""）
            if (!cancelled.get()) {
                for (Map.Entry<Integer, ToolCallSlot> entry : tcAccum.entrySet()) {
                    if (!emittedIndices.contains(entry.getKey())) {
                        emitNativeToolCall(entry.getKey(), entry.getValue(), emittedIndices, emitter, cancelled, res, tLlmStart);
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
                    emitNativeToolCall(entry.getKey(), entry.getValue(), emittedIndices, emitter, cancelled, res, tLlmStart);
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
            long tLlmStart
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

        Map<String, Object> cleanArgs = sanitizeToolArguments(name, parsed.args());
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

    /** 基于 ToolSpec 单一真源计算思考预算：默认 256，读稿/识图后综合跳 384 */
    static int resolveThinkingBudget(FlowRouteRequest req) {
        int budget = DEFAULT_THINKING_BUDGET;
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

    private Map<String, Object> buildChatBody(
            String model,
            String provider,
            List<Map<String, Object>> messages,
            List<Map<String, Object>> tools,
            int maxTokens,
            boolean enableThinking,
            int thinkingBudget
    ) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("model", model);
        body.put("messages", messages);
        body.put("tools", tools);
        body.put("tool_choice", "auto");
        body.put("enable_thinking", enableThinking);
        if (enableThinking && thinkingBudget > 0 && "dashscope".equals(provider)) {
            body.put("thinking_budget", thinkingBudget);
        }
        body.put("temperature", enableThinking ? 0.05 : 0);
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

    /**
     * 构造严格 Append-Only OpenAI 多轮 messages：
     * 1. [STATIC_SYSTEM_PROMPT] + [创作备忘录 sessionMemory] 置于静态前缀（在 recentTurns 之前，整个 Compaction 周期 100% 命中 KV Cache）；
     * 2. recentTurns 原样保留真实 tool_calls；
     * 3. 尾消息不注入幽灵 [当前模式]，ReAct 续跳仅在拓扑变化时追加极简 [画布增量更新]。
     */
    @SuppressWarnings("unchecked")
    List<Map<String, Object>> buildMessages(
            FlowRouteRequest req,
            String materialIndex,
            String personalizationBlock,
            String transcript,
            String extraUserNudge
    ) {
        List<Map<String, Object>> msgs = new ArrayList<>();
        String sessionMemory = req != null && req.getSessionMemory() != null ? req.getSessionMemory().trim() : "";
        String systemPrefix = sessionMemory.isEmpty()
                ? STATIC_SYSTEM_PROMPT
                : STATIC_SYSTEM_PROMPT + "\n\n[创作备忘录]\n" + truncate(sessionMemory, 900);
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
                        if (!replyText.isEmpty()) {
                            msgs.add(Map.of("role", "assistant", "content", replyText));
                        }
                        continue;
                    }
                }

                // 纯讨论轮（无工具调用）
                if (!replyText.isEmpty() && !replyText.startsWith("连接") && !replyText.startsWith("路由请求失败")) {
                    msgs.add(Map.of("role", "user", "content", userText));
                    msgs.add(Map.of("role", "assistant", "content", replyText));
                }
            }
        }

        List<Map<String, Object>> reactSteps = req != null ? req.getReactSteps() : null;
        if (hasAnyReactToolCall(reactSteps)) {
            String hop0Topology = (req.getInitialTopologyText() != null && !req.getInitialTopologyText().isBlank())
                    ? req.getInitialTopologyText().trim()
                    : (req.getTopologyText() != null ? req.getTopologyText().trim() : "");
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
            if (!topoDelta.isEmpty()) {
                msgs.add(Map.of("role", "user", "content",
                        "[画布增量更新]\n" + topoDelta
                                + "\n请基于工具结果与上述变更继续完成本轮指令；若已完成则简短一句收口（<=20字），勿重复执行已成功写操作。"));
            }
            if (extraUserNudge != null && !extraUserNudge.isBlank()) {
                msgs.add(Map.of("role", "user", "content", extraUserNudge));
            }
            return msgs;
        }

        String latestUser = buildCurrentUserMessage(
                personalizationBlock,
                req != null ? req.getTopologyText() : null,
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
        if (!topologyBlock.startsWith("[画布拓扑]")) {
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

    private String buildMaterialIndex(Long projectId) {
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
     * 记忆压缩专用全量格式化器：不截断轮数、不 280 字腰斩，并吸收每轮 tool_calls 结构化动作摘要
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
            if (!u.isEmpty()) sb.append("用户：").append(truncate(u, 1200)).append('\n');
            if (!tcSummary.isEmpty()) sb.append("动作：").append(tcSummary).append('\n');
            if (!r.isEmpty()) sb.append("flow：").append(truncate(r, 400)).append('\n');
        }
        return sb.toString().trim();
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
                for (String key : List.of("group_label", "label", "tool_id", "ratio", "model", "duration_sec", "question", "prompt", "content")) {
                    Object v = am.get(key);
                    if (v != null && !String.valueOf(v).isBlank()) {
                        int lim = ("prompt".equals(key) || "content".equals(key)) ? 60 : 32;
                        kvs.add(key + "=" + truncate(String.valueOf(v).replaceAll("\\s+", " ").trim(), lim));
                    }
                }
                if (!kvs.isEmpty()) {
                    sb.append('(').append(String.join(",", kvs)).append(')');
                }
            }
            if (sb.length() >= 480) break;
        }
        return truncate(sb.toString(), 480);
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
                    String compacted = root.path("choices").path(0).path("message").path("content").asText("").trim();
                    compacted = compacted.replaceAll("(?s)<think>.*?</think>", "").trim();
                    if (!compacted.isEmpty()) {
                        return Map.of("ok", true, "summary", truncate(compacted, 600), "modelUsed", target.model(), "ms", msSince(t0));
                    }
                }
            } catch (Exception e) {
                log.warn("compactMemory failed on {}/{}: {}", target.provider(), target.model(), e.getMessage());
            }
        }
        String fallback = prev.isEmpty() ? truncate(conv, 480) : truncate(prev + "\n" + conv, 560);
        return Map.of("ok", false, "summary", fallback, "ms", msSince(t0));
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
