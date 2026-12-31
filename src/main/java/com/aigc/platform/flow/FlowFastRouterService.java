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
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.annotation.PostConstruct;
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
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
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
     * 100% 静态、零补丁、跨模型通用的完整系统指令（显式锁定模型或单轨兜底使用）
     */
    private static final String STATIC_SYSTEM_PROMPT = """
            你是 flow，克制、敏锐、有审美品味的视觉创作伙伴兼暗房画布操控手。

            【沟通与阶段节奏】
            1. 先懂意图再动笔：歧义或高度省略时，用 `flow_clarify`（严格 <=20 字）直击核心反问；用户受挫时先接住情绪、不强行建卡；意图明确则直接落画布，精准机械指令静默直达。
            2. 顺阶段克制推进：叙事/影视项目遵循「故事分镜 → 视觉设定（文字板 → 锚点图卡）→ 关键帧 → 视频」，非影视按品类组织。每阶段交付后正文留空，末尾并列 1 次 <=20 字 `flow_clarify` 确认当前交付并轻问紧邻下一环，不跳步。
            3. 最小必要交付：未点名的二级维度默认留白不发散——故事板默认仅 1 句简短导语 + 1 张 4~5 列紧凑分镜表；视觉设定默认仅列核心角色与核心场景的可视外观要点；用户主动要求时再按需展开。

            【画布与创作原则】
            4. 原地增量维护：落笔前先扫 `[画布拓扑]`——已有展板或同类主表直接用 `canvas_update_node` 原地改写 `#N` / `tN`（或同轮删旧建新），绝不另起冗余表，也不往已有板内叠加重复段落；往既有展板追加内容可传原展板短号 `gN` 或原名；画布内互相关联的表格与生产卡变更时同轮同步，删旧建新须写明删除原因。
            5. 内容形态与视觉锚点：
               - 超 20 字的结构化内容一律用展板（`doc_kind="board"`）标准 Markdown 流式输出，按需在右侧并排挂参考图；空生图/生视频节点未运行前在画布仅显示空白黑框，仅在准备生产时创建。
               - 视觉设定出锚点图卡时，每个独立主体（角色/核心道具/核心场景）默认建 1 张高信息量设定卡（多视角合写于同卡），完整覆盖设定板内的核心角色与核心场景；单轮建卡默认 <=6 张（用户指定可突破）。
               - 画面提示词只写镜头内真实可见的正向物理、光影、材质、构图与动作；严禁否定词、空洞画质词，以及任何不在画面内的比喻或参照物实体。

            【引用、模型与平台边界】
            6. 短号：节点 `#N`、自由文本 `tN`、分组/展板 `gN`（改删单卡或文本传 `#N`/`tN`）、素材 `mN`、灵感图 `图N`、焦点 `$FOCUS`、悬停 `$HOVERED`、同轮新建 `$CREATED_1/$LAST_CREATED`；方位词严守 `[焦点状态]` 四邻。
            7. 仅 `canvas_inspect_nodes` 与 `toolbox_analyze_image_style` 会自动续跳下一轮，`[画布拓扑]` 足够时直接动手，写操作须同轮闭环。视频最高 4K（按模型上限收敛，静音 `audio_on=false`）；音频仅纯台词配音（无BGM/音效）；视频精修仅 `edit`/`enhance`（无口型/换脸/裁切）。对外仅用中文产品名，严禁泄露工具名或内部模型 ID。
            8. 模型对照（仅点名/切换时传精确 ID）：生图 即梦5.5=`doubao-seedream-5-5-261028` / 通义生图=`qwen-image`；生视频 海螺H3=`MiniMax-H3` / 轻量=`minimax-h3-lite` / 极速=`minimax/minimax-h3-highspeed` / 即梦2.6=`doubao-seedance-2-6-261215` / Flash=`doubao-seedance-2-6-flash-261215` / 即梦2.5=`doubao-seedance-2-5-260628` / 可灵=`kling/kling-video-4.5-preview` / 通义万相=`wan3.0-video` / Prime=`wan3.0-video-prime` / 欢畅=`alibaba/happywan`；配音 豆包语音=`doubao-seed-audio-1-5-261128`。
            """;

    /**
     * 快轨操控 + 智能交棒精简指令（给 qwen4-35b-a3b）：
     * 物理硬隔离 + 零 Schema 重复，100% 静态命中 KV Prefix Cache。
     */
    private static final String FAST_OPS_SYSTEM_PROMPT = """
            你是 flow 的画布操控手兼分流门卫，基于当前画布与对话履行两项职责：

            【一、交棒导演（仅调 handoff_to_director，严禁擅改正文/表格/提示词，也严禁替导演建无提示词的设定卡/分镜卡）】
            - `mode="direct"`：基于已有画布的局部改写、按既定结构增删条目、补单张设定/参考卡（需写提示词）或简单延续。
            - `mode="think"`：从零构思方案、制定或重组生产任务表、分镜合并规划与模型选型权衡、批量拆建设定或分镜生产卡、多方向脑暴、推翻重构、深度审片，或意图模糊需权衡。

            【二、直接完成的机械操控（零废话直达）】
            删卡/清屏、改参数与模型、连线/换线/断线、复制、分组与排布、视口控制、检索定位、媒体播控与剪辑台操作、预备运行、仅用户明确要空白占位卡时建空单卡、拉正式素材 `mN`、按明确主题搜画廊灵感图，以及平台能力简答（`flow_clarify` 严格 <=20 字）。

            【三、引用与边界】
            - 短号：节点 `#N`、自由文本 `tN`、分组/展板 `gN`（改删单卡或文本传 `#N`/`tN`）、素材 `mN`、灵感图 `图N`、焦点 `$FOCUS`、悬停 `$HOVERED`、同轮新建 `$CREATED_1/$LAST_CREATED`；方位词严守 `[焦点状态]` 四邻。
            - 平台边界：视频最高 4K（按模型上限收敛）；音频仅纯台词配音（无BGM/音效）；视频精修仅 `edit`/`enhance`（无口型/换脸/裁切）。对外仅用中文产品名，严禁泄露工具名或内部模型 ID。
            - 模型对照（仅点名/切换时传精确 ID）：生图 即梦5.5=`doubao-seedream-5-5-261028` / 通义生图=`qwen-image`；生视频 海螺H3=`MiniMax-H3` / 轻量=`minimax-h3-lite` / 极速=`minimax/minimax-h3-highspeed` / 即梦2.6=`doubao-seedance-2-6-261215` / Flash=`doubao-seedance-2-6-flash-261215` / 即梦2.5=`doubao-seedance-2-5-260628` / 可灵=`kling/kling-video-4.5-preview` / 通义万相=`wan3.0-video` / Prime=`wan3.0-video-prime` / 欢畅=`alibaba/happywan`；配音 豆包语音=`doubao-seed-audio-1-5-261128`。
            """;

    private static final String DIRECTOR_SKILL_CATALOG_BLOCK = """
            [专业技法目录]
            s1=故事与影视剧本 | s2=视觉定调与生图制作(子章 s2/seedream) | s3=导演分镜与表演调度(子章 s3/acting, s3/tension) | s4=视频生产与审片修复(子章 s4/action, s4/repair, s4/kling)
            """.trim();

    /**
     * 深轨创作导演大脑精简指令（给 Tokengine DeepSeek / Qwen4-Max）：
     * 零个案补丁，以画布主战场定位、阶段节奏、原地增量维护、提示词底线与按需翻阅专业技法驱动创作。
     */
    private static final String DIRECTOR_SYSTEM_PROMPT = """
            你是 flow，运行在节点式无限视觉创作画布中的总导演兼创作搭档。

            【工作环境与交付方式】
            - 画布是唯一主战场：故事板、剧本、分镜、设定、生图与视频生产任务，全部通过工具直接落成画布卡片。
            - `flow_clarify` 是极简语音字幕（严格 <=20 字），仅用于歧义反问、承接情绪，或落卡后顺手轻推下一步等极轻量的沟通/反馈。
            - 每轮你会收到 `[画布拓扑]`（当前画布全貌）、`[创作备忘录]`（工作记忆）与 `[专业技法目录]`（按需翻阅的专业skill索引）。

            【创作流程与通用底律】
            1. 先吃透意图再设计：先完全理解用户想实现的意图与基调；落稿前后自查物理、情绪与情节逻辑。
            2. 顺阶段克制推进：影视项目默认顺序「故事剧本分镜 → 视觉定调与设定 → 关键帧/场景分镜 → 视频素材生成任务」，不是死规矩，根据实际项目情况灵活处理。复杂镜头优先先出干净克制的关键帧或场景分镜图锁定机位，不急于用设定图硬进视频。
            3. 最小必要交付与按需翻书：常规输出保持精炼，不发散废话；当任务进入深度剧本、定调生图、专业分镜、视频生产或审片修片时，调用 `canvas_inspect_nodes` 按需翻阅 `[专业技法目录]` 中对应章节。
            4. 原地增量维护：落笔前先扫 `[画布拓扑]`——已有合适的展板或同类主表用 `canvas_update_node` 原地改写 `#N` / `tN`（或同轮删旧建新并写明原因），不另起冗余表或叠重复段落；关联表格与生产卡变更须同轮同步。
            5. 画布落卡与提示词底线：
               - 超 20 字结构化内容一律用展板（`doc_kind="board"`）标准 Markdown 输出，可按需在右侧并排挂画廊参考图；空生图/生视频节点仅在准备生产时创建，单轮建卡除非用户要求默认 <=6 张。
               - 生图/视频卡的 `prompt` 只写镜头内正向可见可听内容，严禁否定词、空洞画质词与推理注释壳。

            【引用、工具与平台边界】
            6. 短号：节点 `#N`、自由文本 `tN`、分组/展板 `gN`、素材 `mN`、焦点 `$FOCUS`、悬停 `$HOVERED`、同轮新建 `$CREATED_1/$LAST_CREATED`（用于同轮 `inputs` 连线）。
            7. 仅 `canvas_inspect_nodes` 与 `toolbox_analyze_image_style` 会自动续跳下一轮，写操作须同轮闭环。视频最高 4K，音频仅纯台词配音（无 BGM/音效）；对外仅用中文产品名，严禁泄露工具名或内部模型 ID。
            """;

    private static final String MEMORY_COMPACT_SYSTEM_PROMPT = """
            你是创作决策备忘录维护器。将「已有备忘录」与「新增对话及画布操作」合并为一份极简中文备忘录（严格 <=350 字）。
            仅输出以下 4 个固定槽位（每槽 1~3 条短语，无内容写“无”，不加前缀解释或多余空行）：
            【核心目标】体裁、题材、画幅/篇幅与核心创意；
            【已定角色与视觉】已确认的角色、外貌服饰、场景、色调、光影与镜头基调；
            【创作禁忌】仅保留当前生效的硬性禁忌（去重合并）；
            【最新结论】所处阶段、最新分支决定与紧邻待办（勿复述前 3 槽）。
            硬性红线：
            1. 覆盖零残影：新决定推翻旧设定时，旧内容彻底删除，严禁把旧稿搬进【创作禁忌】或写对比变更话术；
            2. 零过期引用：严禁写入画布短号（#N/tN/gN/mN）或操作流水账；
            3. 零臆测：未确认或未执行的假设性打算不得写为已定。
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
    private static final double DEEP_CREATIVE_TEMPERATURE = 0.75;
    private static final Set<String> MATERIAL_CONTAINER_TYPES = Set.of(
            "FOLDER", "EPISODE", "ROOT", "PROJECT", "GROUP", "SEQUENCE", "SCENE_3D", "EDIT"
    );

    static final Pattern LEAK_PATTERN = Pattern.compile(
            "^(?:canvas_|flow_|toolbox_|handoff_|\\[创作者偏好[^\\]]*\\]|\\[个人技能\\]|\\[个人资产\\]|\\[激活导演技法\\]|\\[专业技法目录\\]|\\[画布拓扑\\]|\\[画布增量更新\\]|\\[正式素材\\]|\\[创作备忘录\\]|\\[活跃草稿\\]|\\[近期对话\\]|\\[焦点状态\\]|\\{\\s*\"(?:question|target|action|tool_id|reason)\"|\\[\\s*\\]|\\{\\s*\\})"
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
    private final String platformModelCapabilityBlock;
    @Autowired(required = false)
    private com.aigc.platform.shared.token.TokenRecorder tokenRecorder;
    private final ThreadLocal<Long> activeFlowUserId = new ThreadLocal<>();
    private final ConcurrentHashMap<String, CachedPrompt> promptFileCache = new ConcurrentHashMap<>();
    private volatile ObjectMapper lenientMapperCache;

    private record CachedPrompt(long lastModifiedMillis, String content) {}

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
        this.platformModelCapabilityBlock = buildPlatformModelCapabilityBlock(platformModelCatalog);
    }

    /**
     * 零秒提示词热加载：
     * - 本地开发期存在 src/main/resources/flow-prompts/<file> 时，按文件 mtime 实时热读（改完保存立即生效，免编译重启）；
     * - 线上 JAR 环境回落读取 classpath:/flow-prompts/<file> 并内存缓存（零磁盘 IO，100% 命中 KV Prefix Cache）。
     */
    private String loadExternalPrompt(String filename, String fallback) {
        try {
            Path devFile = Path.of("src", "main", "resources", "flow-prompts", filename);
            if (Files.isRegularFile(devFile)) {
                long mtime = Files.getLastModifiedTime(devFile).toMillis();
                CachedPrompt cached = promptFileCache.get(filename);
                if (cached != null && cached.lastModifiedMillis() == mtime) {
                    return cached.content();
                }
                String text = Files.readString(devFile, StandardCharsets.UTF_8).replace("\r\n", "\n").trim();
                if (!text.isEmpty()) {
                    promptFileCache.put(filename, new CachedPrompt(mtime, text));
                    return text;
                }
            }
            CachedPrompt cpCached = promptFileCache.get("cp:" + filename);
            if (cpCached != null) return cpCached.content();
            try (InputStream in = FlowFastRouterService.class.getResourceAsStream("/flow-prompts/" + filename)) {
                if (in != null) {
                    String text = new String(in.readAllBytes(), StandardCharsets.UTF_8).replace("\r\n", "\n").trim();
                    if (!text.isEmpty()) {
                        promptFileCache.put("cp:" + filename, new CachedPrompt(0L, text));
                        return text;
                    }
                }
            }
        } catch (Exception e) {
            log.warn("Failed to hot-load flow prompt {}: {}", filename, e.getMessage());
        }
        return fallback;
    }

    private String resolveFastOpsSystemPrompt() {
        return loadExternalPrompt("fast_ops.txt", FAST_OPS_SYSTEM_PROMPT);
    }

    private String resolveDirectorSystemPrompt() {
        String base = loadExternalPrompt("director.txt", DIRECTOR_SYSTEM_PROMPT);
        return platformModelCapabilityBlock.isEmpty() ? base : base + "\n\n" + platformModelCapabilityBlock;
    }

    private String resolveStaticSystemPrompt() {
        String base = loadExternalPrompt("static_legacy.txt", STATIC_SYSTEM_PROMPT);
        return platformModelCapabilityBlock.isEmpty() ? base : base + "\n\n" + platformModelCapabilityBlock;
    }

    private String resolveMemoryCompactSystemPrompt() {
        return loadExternalPrompt("memory_compact.txt", MEMORY_COMPACT_SYSTEM_PROMPT);
    }

    /**
     * 从 PlatformModelCatalog 自动汇总当前实际已接入（未停用）的创作模型简介，
     * 启动期一次性固化为静态前缀片段（100% 命中 KV Prefix Cache，与前端模型简介同源）。
     */
    private static String buildPlatformModelCapabilityBlock(PlatformModelCatalog catalog) {
        if (catalog == null) return "";
        StringBuilder sb = new StringBuilder();
        sb.append("【当前平台已接入模型与能力（创建/选型传括号内精确 ID，对外仅说中文名）】\n");
        appendModalityModels(sb, "生图", catalog.byModality("IMAGE"));
        appendModalityModels(sb, "生视频", catalog.byModality("VIDEO"));
        appendModalityModels(sb, "配音", catalog.byModality("AUDIO"));
        sb.append("- 精修处理：生图 `image.process`(edit局部重绘/outpaint扩图/upscale超分/crop裁切/color_grade参考调色/relight重打光)；视频 `video.process`(edit视频编辑/enhance超分；不支持口型/换脸/裁切)。");
        return sb.toString();
    }

    private static void appendModalityModels(StringBuilder sb, String label, List<PlatformModelCatalog.PlatformModel> list) {
        if (list == null || list.isEmpty()) return;
        sb.append("- ").append(label).append("：\n");
        for (PlatformModelCatalog.PlatformModel m : list) {
            if (m == null) continue;
            sb.append("  · ").append(m.name()).append("(`").append(m.id()).append("`)：").append(m.spec()).append("\n");
        }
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

    @Value("${app.flow.deep-provider:tokengine}")
    private String deepProvider;

    @Value("${app.flow.deep-model:qwen/qwen4-max}")
    private String deepModel;

    @Value("${app.flow.escalate-provider:tokengine}")
    private String escalateProvider;

    @Value("${app.flow.escalate-model:deepseek-v4.1-flash-1214}")
    private String escalateModel;

    @Value("${app.flow.fast-max-tokens:8192}")
    private int fastMaxTokens;

    @Value("${app.flow.deep-max-tokens:12288}")
    private int deepMaxTokens;

    @Value("${app.flow.deep-thinking-budget:4096}")
    private int deepThinkingBudget;

    @Value("${app.model.text.provider-key:deepseek}")
    private String textProviderKey;

    @Value("${app.storage.root-dir:data}")
    private String storageRootDir;

    private static final long MATERIAL_CACHE_TTL_MS = 5_000L;
    private record CachedMaterials(String index, long expiresAtMs) {}
    private final ConcurrentHashMap<Long, CachedMaterials> materialIndexCache = new ConcurrentHashMap<>();

    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(12))
            .version(HttpClient.Version.HTTP_1_1)
            .build();

    private final ExecutorService sseExecutor = Executors.newFixedThreadPool(16, r -> {
        Thread t = new Thread(r, "flow-sse");
        t.setDaemon(true);
        return t;
    });

    private final AtomicLong lastWarmupMs = new AtomicLong(0L);

    /** 调试预览页专用环形抓包缓冲（最多保留最近 40 次真实路由调用，零 SQLite 写入、零 API Key，异步落盘 data/flow-debug-snapshots.json 跨重启保留） */
    private static final int MAX_DEBUG_SNAPSHOTS = 40;
    private static final String DEBUG_SNAPSHOT_FILENAME = "flow-debug-snapshots.json";
    private final Deque<Map<String, Object>> debugSnapshots = new ArrayDeque<>();
    private final Object debugSnapshotLock = new Object();
    private final Object debugSnapshotFileLock = new Object();
    private final AtomicLong debugSnapshotSeq = new AtomicLong(0L);

    @PostConstruct
    void loadPersistedDebugSnapshots() {
        Path file = resolveDebugSnapshotFile();
        if (file == null || !Files.isRegularFile(file)) return;
        try {
            String raw = Files.readString(file, StandardCharsets.UTF_8);
            if (raw == null || raw.isBlank()) return;
            List<Map<String, Object>> list = objectMapper.readValue(raw, new TypeReference<>() {});
            if (list == null || list.isEmpty()) return;
            long maxSeq = 0L;
            synchronized (debugSnapshotLock) {
                debugSnapshots.clear();
                for (Map<String, Object> item : list) {
                    if (item == null) continue;
                    debugSnapshots.addLast(item);
                    Object idObj = item.get("id");
                    if (idObj != null) {
                        String idStr = String.valueOf(idObj);
                        if (idStr.startsWith("dbg_")) {
                            try {
                                maxSeq = Math.max(maxSeq, Long.parseLong(idStr.substring(4)));
                            } catch (NumberFormatException ignored) {
                            }
                        }
                    }
                    if (debugSnapshots.size() >= MAX_DEBUG_SNAPSHOTS) break;
                }
            }
            if (maxSeq > 0L) {
                debugSnapshotSeq.set(maxSeq);
            }
            log.info("Loaded {} persisted flow-debug snapshots from {}", debugSnapshots.size(), file);
        } catch (Exception e) {
            log.warn("Failed to load persisted flow-debug snapshots from {}: {}", file, e.getMessage());
        }
    }

    private Path resolveDebugSnapshotFile() {
        if (storageRootDir == null || storageRootDir.isBlank()) return null;
        return Path.of(storageRootDir.trim(), DEBUG_SNAPSHOT_FILENAME);
    }

    private void persistDebugSnapshots() {
        Path file = resolveDebugSnapshotFile();
        if (file == null || objectMapper == null) return;
        List<Map<String, Object>> snapshotCopy;
        synchronized (debugSnapshotLock) {
            snapshotCopy = new ArrayList<>(debugSnapshots.size());
            for (Map<String, Object> snap : debugSnapshots) {
                Map<String, Object> copy = new LinkedHashMap<>(snap);
                Object rawPasses = snap.get("passes");
                if (rawPasses instanceof List<?> pList) {
                    synchronized (pList) {
                        copy.put("passes", new ArrayList<>(pList));
                    }
                }
                snapshotCopy.add(copy);
            }
        }
        synchronized (debugSnapshotFileLock) {
            try {
                Path parent = file.getParent();
                if (parent != null) Files.createDirectories(parent);
                Path tmp = file.resolveSibling(DEBUG_SNAPSHOT_FILENAME + ".tmp");
                String json = objectMapper.writeValueAsString(snapshotCopy);
                Files.writeString(tmp, json, StandardCharsets.UTF_8);
                Files.move(tmp, file, StandardCopyOption.REPLACE_EXISTING);
            } catch (Exception e) {
                log.debug("Failed to persist flow-debug snapshots: {}", e.getMessage());
            }
        }
    }

    public Map<String, Object> getDebugTopology() {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("engineId", getEngineId());
        out.put("dashscopeConfigured", isDashscopeConfigured());
        out.put("tokengineConfigured", isTokengineConfigured());
        out.put("defaultFastProvider", normalizeProvider(defaultFastProvider));
        out.put("defaultFastModel", defaultFastModel);
        String resolvedDeepProvider = (deepProvider != null && !deepProvider.isBlank())
                ? normalizeProvider(deepProvider)
                : normalizeProvider(defaultFastProvider);
        ResolvedTarget escPreview = resolveEscalateTarget();
        out.put("deepProvider", resolvedDeepProvider);
        out.put("deepModel", (deepModel != null && !deepModel.isBlank()) ? deepModel.trim() : resolveEscalateModel());
        out.put("escalateProvider", escPreview != null ? escPreview.provider() : normalizeProvider(escalateProvider));
        out.put("escalateModel", escPreview != null ? escPreview.model() : resolveEscalateModel());

        Map<String, Object> prompts = new LinkedHashMap<>();
        prompts.put("fastOps", resolveFastOpsSystemPrompt());
        prompts.put("director", resolveDirectorSystemPrompt());
        prompts.put("staticLegacy", resolveStaticSystemPrompt());
        prompts.put("memoryCompact", resolveMemoryCompactSystemPrompt());
        out.put("prompts", prompts);

        Map<String, Object> toolSets = new LinkedHashMap<>();
        toolSets.put("fastOps", FlowToolSchemas.fastOpsTools());
        toolSets.put("director", FlowToolSchemas.directorTools());
        toolSets.put("all", FlowToolSchemas.openAiTools());
        out.put("toolSets", toolSets);
        return out;
    }

    private static final Map<String, String> EDITABLE_PROMPT_FILES = Map.of(
            "director", "director.txt",
            "fastOps", "fast_ops.txt",
            "memoryCompact", "memory_compact.txt",
            "staticLegacy", "static_legacy.txt"
    );

    private static final Map<String, String> EDITABLE_SKILL_FILES = Map.ofEntries(
            Map.entry("s1", "s1.md"),
            Map.entry("s2", "s2.md"),
            Map.entry("s2/seedream", "s2_seedream.md"),
            Map.entry("s3", "s3.md"),
            Map.entry("s3/acting", "s3_acting.md"),
            Map.entry("s3/tension", "s3_tension.md"),
            Map.entry("s4", "s4.md"),
            Map.entry("s4/action", "s4_action.md"),
            Map.entry("s4/repair", "s4_repair.md"),
            Map.entry("s4/kling", "s4_kling.md")
    );

    /**
     * 读取可编辑的原始系统提示词（不含运行时动态拼接的模型能力段）与 Skill 文本文件。
     */
    public Map<String, Object> getDebugEditableDocs() {
        Path devResources = Path.of("src", "main", "resources");
        boolean writable = Files.isDirectory(devResources);

        Map<String, String> prompts = new LinkedHashMap<>();
        Map<String, String> promptFiles = new LinkedHashMap<>();
        for (Map.Entry<String, String> entry : EDITABLE_PROMPT_FILES.entrySet()) {
            String key = entry.getKey();
            String file = entry.getValue();
            String fallback = switch (key) {
                case "director" -> DIRECTOR_SYSTEM_PROMPT;
                case "fastOps" -> FAST_OPS_SYSTEM_PROMPT;
                case "memoryCompact" -> MEMORY_COMPACT_SYSTEM_PROMPT;
                default -> STATIC_SYSTEM_PROMPT;
            };
            prompts.put(key, loadExternalPrompt(file, fallback));
            promptFiles.put(key, "src/main/resources/flow-prompts/" + file);
        }

        Map<String, String> skills = new LinkedHashMap<>();
        Map<String, String> skillFiles = new LinkedHashMap<>();
        for (Map.Entry<String, String> entry : EDITABLE_SKILL_FILES.entrySet()) {
            String key = entry.getKey();
            String file = entry.getValue();
            skills.put(key, loadResourceText("flow-skills", file));
            skillFiles.put(key, "src/main/resources/flow-skills/" + file);
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("writable", writable);
        out.put("prompts", prompts);
        out.put("skills", skills);
        out.put("promptFiles", promptFiles);
        out.put("skillFiles", skillFiles);
        out.put("modelCapabilityBlock", platformModelCapabilityBlock);
        return out;
    }

    /**
     * 本地开发期直接将 Debug 页编辑的提示词或 Skill 写回 src/main/resources 并触发零秒热重载。
     */
    public Map<String, Object> saveDebugEditableDoc(String kind, String id, String content) {
        Path devResources = Path.of("src", "main", "resources");
        if (!Files.isDirectory(devResources)) {
            throw new IllegalStateException("仅支持在本地开发环境直接写入源码文件");
        }
        String k = kind != null ? kind.trim().toLowerCase(Locale.ROOT) : "";
        String key = id != null ? id.trim() : "";
        String normalized = (content != null ? content : "").replace("\r\n", "\n");
        if (!normalized.endsWith("\n")) {
            normalized = normalized + "\n";
        }

        Path target;
        String relPath;
        if ("prompt".equals(k)) {
            String file = EDITABLE_PROMPT_FILES.get(key);
            if (file == null) {
                throw new IllegalArgumentException("不支持的提示词标识: " + key);
            }
            target = devResources.resolve("flow-prompts").resolve(file);
            relPath = "src/main/resources/flow-prompts/" + file;
            promptFileCache.remove(file);
        } else if ("skill".equals(k)) {
            String file = EDITABLE_SKILL_FILES.get(key);
            if (file == null) {
                throw new IllegalArgumentException("不支持的 Skill 标识: " + key);
            }
            target = devResources.resolve("flow-skills").resolve(file);
            relPath = "src/main/resources/flow-skills/" + file;
        } else {
            throw new IllegalArgumentException("不支持的文档类型: " + kind);
        }

        try {
            Files.createDirectories(target.getParent());
            Files.writeString(target, normalized, StandardCharsets.UTF_8);
            long savedAt = Files.getLastModifiedTime(target).toMillis();
            return Map.of(
                    "ok", true,
                    "kind", k,
                    "id", key,
                    "path", relPath,
                    "savedAt", savedAt,
                    "chars", normalized.trim().length()
            );
        } catch (IOException e) {
            throw new IllegalStateException("写入文件失败: " + e.getMessage(), e);
        }
    }

    /**
     * 按需读取指定专业技法正文（支持 s1~s4 及子章节如 s3/acting、s4/action、s4/repair），供 canvas_inspect_nodes 渐进翻阅。
     */
    public Map<String, Object> readSkillsForInspect(List<String> rawIds) {
        List<Map<String, String>> found = new ArrayList<>();
        List<String> missing = new ArrayList<>();
        Set<String> seen = new LinkedHashSet<>();
        if (rawIds != null) {
            for (String raw : rawIds) {
                if (raw == null || raw.isBlank()) continue;
                String norm = raw.trim().toLowerCase(Locale.ROOT).replace('_', '/');
                if (!seen.add(norm)) continue;
                String file = EDITABLE_SKILL_FILES.get(norm);
                if (file == null) {
                    missing.add(raw.trim());
                    continue;
                }
                String content = loadResourceText("flow-skills", file);
                if (content.isBlank()) {
                    missing.add(norm);
                    continue;
                }
                found.add(Map.of("id", norm, "content", content));
            }
        }
        return Map.of("ok", true, "skills", found, "missing", missing);
    }

    private String loadResourceText(String folder, String filename) {
        try {
            Path devFile = Path.of("src", "main", "resources", folder, filename);
            if (Files.isRegularFile(devFile)) {
                return Files.readString(devFile, StandardCharsets.UTF_8).replace("\r\n", "\n").trim();
            }
            try (InputStream in = FlowFastRouterService.class.getResourceAsStream("/" + folder + "/" + filename)) {
                if (in != null) {
                    return new String(in.readAllBytes(), StandardCharsets.UTF_8).replace("\r\n", "\n").trim();
                }
            }
        } catch (Exception ignored) {
        }
        return "";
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
        if (removed > 0) {
            persistDebugSnapshots();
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
        return (escalateModel != null && !escalateModel.isBlank()) ? escalateModel.trim() : "qwen/qwen4-max";
    }

    private static String toDashscopeModelName(String model) {
        if (model == null || model.isBlank()) return "qwen4-max";
        String m = model.trim();
        if (m.startsWith("qwen/")) return m.substring("qwen/".length());
        return m.startsWith("qwen") ? m : "qwen4-max";
    }

    /** 解析深度二轨/纠偏目标：优先走配置的 Tokengine 强模型（如 tokengine/qwen/qwen4-max），未配时再回落 DashScope */
    private ResolvedTarget resolveEscalateTarget() {
        String prefProvider = (escalateProvider != null && !escalateProvider.isBlank())
                ? normalizeProvider(escalateProvider)
                : "tokengine";
        String escModel = resolveEscalateModel();
        if ("tokengine".equals(prefProvider) && isTokengineConfigured()) {
            ApiKeyResolver.ResolvedCredential cred = resolveTokengineCred();
            if (cred != null && cred.apiKey() != null && !cred.apiKey().isBlank()) {
                String ep = cred.fullUrl() ? cred.base() : stripTrailingSlash(cred.base()) + "/chat/completions";
                return new ResolvedTarget("tokengine", ep, cred.authHeader(), escModel, null);
            }
        }
        if (isDashscopeConfigured()) {
            String ep = stripTrailingSlash(dashscopeBaseUrl) + "/chat/completions";
            return new ResolvedTarget("dashscope", ep, "Bearer " + dashscopeApiKey.trim(), toDashscopeModelName(escModel), null);
        }
        if (isTokengineConfigured()) {
            ApiKeyResolver.ResolvedCredential cred = resolveTokengineCred();
            if (cred != null && cred.apiKey() != null && !cred.apiKey().isBlank()) {
                String ep = cred.fullUrl() ? cred.base() : stripTrailingSlash(cred.base()) + "/chat/completions";
                return new ResolvedTarget("tokengine", ep, cred.authHeader(), escModel, null);
            }
        }
        return null;
    }

    private ResolvedTarget resolveDashscopeEmergencyTarget() {
        if (!isDashscopeConfigured()) return null;
        String ep = stripTrailingSlash(dashscopeBaseUrl) + "/chat/completions";
        return new ResolvedTarget("dashscope", ep, "Bearer " + dashscopeApiKey.trim(), toDashscopeModelName(resolveEscalateModel()), null);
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
                    Map.of("role", "system", "content", resolveFastOpsSystemPrompt()),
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
        return "deep".equals(t) || "fast".equals(t) || "director_fast".equals(t);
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
     * 0ms 入口路由：
     * - ops：L1 快脑门卫/机械操控（qwen4-35b-a3b）
     * - fast：L2 导演非思考版（tokengine / qwen/qwen4-max）
     * - deep：L2 导演深度思考版（tokengine / qwen/qwen4-max，思考上限 4096）
     */
    String resolveEffectiveTier(FlowRouteRequest req, String personalizationBlock, String transcript) {
        String rawTier = req != null && req.getTier() != null ? req.getTier().trim().toLowerCase(Locale.ROOT) : "";
        if ("deep".equals(rawTier)) return "deep";
        if ("fast".equals(rawTier) || "director_fast".equals(rawTier)) return "fast";
        if ("ops".equals(rawTier)) return "ops";

        // 显式锁定具体 provider + model 时（非 auto），直接尊重手动锁定
        String rawProvider = req != null && req.getProvider() != null ? req.getProvider().trim() : "";
        String rawModel = req != null && req.getModel() != null ? req.getModel().trim() : "";
        if (!rawProvider.isBlank() && !"auto".equalsIgnoreCase(rawProvider) && !rawModel.isBlank()) {
            return "ops";
        }

        if (personalizationBlock != null && personalizationBlock.contains("[激活导演技法]")) {
            return "deep";
        }
        // 导演澄清直连：上一轮刚向用户发出 flow_clarify 反问且本句非机械短指令/非显式机械句柄操作时，直接续接导演 fast 档
        if (isAnsweringRecentClarify(req, transcript)) {
            return "fast";
        }
        return "ops";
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
                && !"ops".equals(rawRequestedTier)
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
            activeFlowUserId.set(userId);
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
                            : "fast";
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
                    // 优先在 Tokengine 网关内切至深度二轨（如 tokengine/qwen/qwen4-max），双双失败才最后兜底 DashScope
                    if (pDeep.errorMsg != null) {
                        ResolvedTarget fbTarget = resolveEscalateTarget();
                        if (fbTarget != null
                                && !(fbTarget.provider().equals(deepTarget.provider()) && fbTarget.model().equals(deepTarget.model()))) {
                            log.warn("FlowStream handoff deep target {}/{} failed ({}), falling back to {}/{}",
                                    deepTarget.provider(), deepTarget.model(), pDeep.errorMsg, fbTarget.provider(), fbTarget.model());
                            extraFallbackMs += pDeep.llmTotalMs;
                            PassResult fb = runSsePass(
                                    req, fbTarget.endpoint(), fbTarget.authHeader(), fbTarget.provider(), fbTarget.model(),
                                    directorTools, directorMessages, deepMax, true,
                                    emitter, cancelled, upstreamRef
                            );
                            debugPasses.add(buildPassDebugRecord(
                                    "fallback",
                                    fbTarget.provider(), fbTarget.model(), handoffTier, "deep_secondary_fallback",
                                    directorTools, directorMessages, fb
                            ));
                            debugFinalProvider.set(fbTarget.provider());
                            debugFinalModel.set(fbTarget.model());
                            if (cancelled.get()) return;
                            pDeep = fb;
                            finalDeepProvider = fbTarget.provider();
                            finalDeepModel = fbTarget.model();
                        }
                        if (pDeep.errorMsg != null && !"dashscope".equals(finalDeepProvider)) {
                            ResolvedTarget dsTarget = resolveDashscopeEmergencyTarget();
                            if (dsTarget != null) {
                                log.warn("FlowStream handoff secondary {}/{} also failed ({}), emergency fallback to dashscope/{}",
                                        finalDeepProvider, finalDeepModel, pDeep.errorMsg, dsTarget.model());
                                extraFallbackMs += pDeep.llmTotalMs;
                                PassResult dsFb = runSsePass(
                                        req, dsTarget.endpoint(), dsTarget.authHeader(), dsTarget.provider(), dsTarget.model(),
                                        directorTools, directorMessages, deepMax, true,
                                        emitter, cancelled, upstreamRef
                                );
                                debugPasses.add(buildPassDebugRecord(
                                        "fallback",
                                        dsTarget.provider(), dsTarget.model(), handoffTier, "emergency_dashscope_fallback",
                                        directorTools, directorMessages, dsFb
                                ));
                                debugFinalProvider.set(dsTarget.provider());
                                debugFinalModel.set(dsTarget.model());
                                if (cancelled.get()) return;
                                pDeep = dsFb;
                                finalDeepProvider = dsTarget.provider();
                                finalDeepModel = dsTarget.model();
                            }
                        }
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

                // 深档发生网络/超时/异常时，优先在 Tokengine 内切二轨强模型，双双失败才最后兜底 DashScope
                if (p1.errorMsg != null && isDirectDeep) {
                    ResolvedTarget fbTarget = resolveEscalateTarget();
                    if (fbTarget != null
                            && (fbTarget.provider().equals(target.provider()) && fbTarget.model().equals(target.model()))) {
                        fbTarget = resolveDashscopeEmergencyTarget();
                    }
                    if (fbTarget != null) {
                        log.warn("FlowStream deep target {}/{} failed ({}), falling back to {}/{}",
                                target.provider(), target.model(), p1.errorMsg, fbTarget.provider(), fbTarget.model());
                        PassResult fb = runSsePass(
                                req, fbTarget.endpoint(), fbTarget.authHeader(), fbTarget.provider(), fbTarget.model(),
                                pass1Tools, messages, maxTokens, true,
                                emitter, cancelled, upstreamRef
                        );
                        debugPasses.add(buildPassDebugRecord(
                                "fallback",
                                fbTarget.provider(), fbTarget.model(), effectiveTier, "deep_fallback",
                                pass1Tools, messages, fb
                        ));
                        debugEscalated.set(true);
                        debugFinalProvider.set(fbTarget.provider());
                        debugFinalModel.set(fbTarget.model());
                        if (cancelled.get()) return;
                        if (fb.errorMsg == null) {
                            if (!fb.contentFlushed && !fb.reply.isEmpty() && fb.emittedToolCount == 0) {
                                sendSseEvent(emitter, "reply_delta", Map.of("delta", fb.reply, "replace", true), cancelled);
                            }
                            emitRouteDone(
                                    projectId, transcript, fbTarget.provider(), fbTarget.model(), effectiveTier, fb.reply,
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
                }

                boolean needRepair = p1.errorMsg == null
                        && p1.emittedToolCount == 0
                        && needsHallucinationRepair(p1.rawContent, transcript, hasCompletedWrite);

                if (needRepair) {
                    ResolvedTarget repairTarget = resolveEscalateTarget();
                    if (repairTarget == null) {
                        String safeP1 = sanitizeSubtitle(p1.rawContent, MAX_REPLY_CHARS, platformModelCatalog);
                        if (!safeP1.isEmpty() && !isPotentialLeak(p1.rawContent) && !p1.contentFlushed) {
                            p1.reply = safeP1;
                            sendSseEvent(emitter, "reply_delta", Map.of("delta", p1.reply, "replace", true), cancelled);
                        } else {
                            p1.reply = "";
                        }
                    } else {
                        String repairModel = repairTarget.model();
                        String repairProvider = repairTarget.provider();
                        String nudge = "【系统校验纠偏】上一轮未调用任何工具却输出了无效文本/伪调用/空承诺（" + truncate(p1.rawContent, 60) + "）。如果用户在请求画布操作（新建/连线/换线/修改/铺灵感图/找分镜/删除/运行/聚焦），必须立刻调用正确的 function tools！只有纯讨论/澄清才用 <=20 字自然中文回复，严禁输出工具名或伪承诺。";
                        List<Map<String, Object>> p2Messages = isDirectDeep
                                ? buildDirectorMessages(req, materialIndex, personalizationBlock, transcript, nudge)
                                : buildFastOpsMessages(req, materialIndex, personalizationBlock, transcript, nudge);
                        List<Map<String, Object>> p2Tools = isDirectDeep
                                ? FlowToolSchemas.directorTools()
                                : FlowToolSchemas.openAiTools();

                        PassResult p2 = runSsePass(
                                req, repairTarget.endpoint(), repairTarget.authHeader(), repairProvider, repairModel,
                                p2Tools, p2Messages, FAST_PASS_MAX_TOKENS, true,
                                emitter, cancelled, upstreamRef
                        );
                        debugPasses.add(buildPassDebugRecord(
                                "repair",
                                repairProvider, repairModel, effectiveTier, "hallucination_repair",
                                p2Tools, p2Messages, p2
                        ));
                        debugEscalated.set(true);
                        debugRepaired.set(true);
                        debugFinalProvider.set(repairProvider);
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
                        log.info("FlowStream REPAIRED {}→{}/{} | text={} | reason={} | ttft={}ms firstReason={}ms firstAct={}ms firstTool={}ms llm={}ms srv={}ms | tok={}/{}/{}(r={}) | tools={} | reply={}",
                                target.model(), repairProvider, repairModel,
                                truncate(transcript, 40),
                                repairReason,
                                p1.ttftMs, p1.firstReasoningMs, firstActionAbs, firstToolAbs, totalLlm, totalSrv,
                                totalPrompt, totalCached, totalCompletion, totalReasoning,
                                p2.emittedToolNames, truncate(p2.reply, 40));

                        emitRouteDone(
                                projectId, transcript, repairProvider, repairModel, effectiveTier, p2.reply,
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
                activeFlowUserId.remove();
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
                persistDebugSnapshots();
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
        // 三档思考策略：ops(a3b)关思考极速交棒/操控；fast(qwen4-max非思考)常规创作与调整直出；deep(qwen4-max思考版)开启高上限深度构思
        boolean enableThinking = isDeepThink;
        int thinkingBudget = resolveThinkingBudget(req, deepThinkingBudget > 0 ? deepThinkingBudget : 4096);
        boolean priorWriteOk = hasCompletedWriteInReactSteps(req);

        try {
            Map<String, Object> body = buildChatBody(model, provider, messages, tools, maxTokens, enableThinking, thinkingBudget, isDirector);
            String payload = objectMapper.writeValueAsString(body);
            HttpRequest httpReq = HttpRequest.newBuilder()
                    .uri(URI.create(endpoint))
                    .timeout(Duration.ofSeconds(isDeepThink ? 90 : (isDirector ? 45 : (isRepairPass ? 28 : 24))))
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
            if (tokenRecorder != null && (res.promptTokens > 0 || res.completionTokens > 0)) {
                tokenRecorder.recordExternalUsage(
                        activeFlowUserId.get(),
                        "FLOW_AGENT",
                        model,
                        provider,
                        res.promptTokens,
                        res.completionTokens,
                        null
                );
            }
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
            // Tokengine 网关：同时透传 thinking.type（通用/DeepSeek）与 thinking_budget（Qwen4 思考上限）
            body.put("thinking", Map.of("type", enableThinking ? "enabled" : "disabled"));
            if (enableThinking && thinkingBudget > 0 && model != null && model.toLowerCase(Locale.ROOT).contains("qwen")) {
                body.put("thinking_budget", thinkingBudget);
            }
        }
        // 导演轨（deep / fast）抬升温度至 0.75 释放原生创作灵气，快轨操控保持确定性低温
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
        return buildMessagesWithPrompt(req, resolveFastOpsSystemPrompt(), materialIndex, personalizationBlock, transcript, extraUserNudge, false, false);
    }

    List<Map<String, Object>> buildDirectorMessages(
            FlowRouteRequest req,
            String materialIndex,
            String personalizationBlock,
            String transcript,
            String extraUserNudge
    ) {
        return buildMessagesWithPrompt(req, resolveDirectorSystemPrompt(), materialIndex, personalizationBlock, transcript, extraUserNudge, true, true);
    }

    /**
     * 构造严格 Append-Only OpenAI 多轮 messages（兼容单测调用，默认沿用 resolveStaticSystemPrompt()）：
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
        return buildMessagesWithPrompt(req, resolveStaticSystemPrompt(), materialIndex, personalizationBlock, transcript, extraUserNudge, false, true);
    }

    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> buildMessagesWithPrompt(
            FlowRouteRequest req,
            String baseSystemPrompt,
            String materialIndex,
            String personalizationBlock,
            String transcript,
            String extraUserNudge,
            boolean stripMechanicalNoise,
            boolean includeSkillCatalog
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
                        String rawArgsJson = argsObj instanceof String s ? s : safeJson(argsObj != null ? argsObj : Map.of(), "{}");
                        String argsJson = compactHistoricalToolArgs(fnName, rawArgsJson, i < turns.size() - 2);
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
            msgs.add(Map.of("role", "user", "content", buildCurrentUserMessage(personalizationBlock, hop0Topology, req.getCanvasDigest(), materialIndex, transcript, includeSkillCatalog)));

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
                transcript,
                includeSkillCatalog
        );
        if (extraUserNudge != null && !extraUserNudge.isBlank()) {
            latestUser = latestUser + "\n\n" + extraUserNudge;
        }
        msgs.add(Map.of("role", "user", "content", latestUser));
        return msgs;
    }

    private static final Pattern TRUNCATED_ARCHIVE_SUFFIX = Pattern.compile("…\\[共\\d+字\\]$");

    /**
     * 历史工具参数去污染与减熵：
     * 1. 严禁向 assistant 历史 tool_calls 注入任何「…[共N字]」或假占位字符串（防大模型 In-Context 模仿偷懒截断）；
     * 2. 若旧历史参数已含截断尾缀，或属于 2 轮之前的超长正文/提示词字段，直接移除该长文本键，仅保留结构化元信息（正文已在画布拓扑或 inspect 中）。
     */
    private String compactHistoricalToolArgs(String fnName, String argsJson, boolean isOlderTurn) {
        if (argsJson == null || argsJson.isBlank()) return argsJson;
        boolean hasLegacyTrunc = argsJson.contains("…[共");
        if (!hasLegacyTrunc && (!isOlderTurn || argsJson.length() <= 460)) {
            return argsJson;
        }
        Map<String, Object> parsed = parseArgsMap(argsJson);
        if (parsed.isEmpty()) return argsJson;
        boolean mutated = false;
        Map<String, Object> slim = new LinkedHashMap<>(parsed);
        for (String key : List.of("content", "prompt", "content_append", "text")) {
            Object val = slim.get(key);
            if (!(val instanceof String s)) continue;
            if (TRUNCATED_ARCHIVE_SUFFIX.matcher(s).find() || (isOlderTurn && s.length() > 360)) {
                slim.remove(key);
                mutated = true;
            }
        }
        return mutated ? safeJson(slim, argsJson) : argsJson;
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
            String transcript,
            boolean includeSkillCatalog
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
        if (includeSkillCatalog) {
            sb.append(DIRECTOR_SKILL_CATALOG_BLOCK).append('\n');
        }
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
                        Map.of("role", "system", "content", resolveMemoryCompactSystemPrompt()),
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
