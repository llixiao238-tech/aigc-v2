package com.aigc.platform.flow;

import com.aigc.platform.agent.VisualReferenceVlmService;
import com.aigc.platform.shared.model.ApiKeyResolver;
import com.aigc.platform.shared.model.Modality;
import com.aigc.platform.shared.model.ModelRequest;
import com.aigc.platform.shared.storage.AssetStorage;
import com.aigc.platform.workshop.WorkspaceNode;
import com.aigc.platform.workshop.WorkspaceNodeService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.Data;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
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
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicReference;
import java.util.regex.Pattern;

/**
 * Flow AI-Native 极速多轮指令路由器（100% 静态工具与系统前缀缓存 + 原生多工具 + Append-Only ReAct 续接 · 零 SQLite 写入）
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class FlowFastRouterService implements FlowRouterEngine {

    @Override
    public String getEngineId() {
        return "cascade-v4.6";
    }

    @Override
    public boolean supportsNativeAudio() {
        return false;
    }

    /**
     * 100% 静态精简系统提示词（所有枚举与模型清单只定义一次，命中百炼 KV Prefix Cache）
     */
    private static final String STATIC_SYSTEM_PROMPT = """
            你是 flow，创作画布的唯一单入口语音助手。
            核心铁律：
            1. 任何画布改动/连线/新建/打开面板/画廊灵感检索/深度构思规划/批处理/选中/聚焦/查询/缩放/撤销/删除/运行准备，必须直接调用 function tool_calls，正文必须留空！严禁在调用工具前后输出“好的/我将/已为您/正在为您…”等废话，严禁输出工具名/参数名/JSON。纯短问答才直接用简洁中文回复（<=90字）。画布无 AGENTS.md。
            2. 优先使用单次可组合参数：同质批量新建用 canvas_create_tool_node(count=N)；异构多镜头/多变体一次新建成组用 canvas_create_tool_node(tool_id=..., items=[{label,prompt,ratio,sources},...], group_label=...)（最多12项）；新建文本/剧本节点用 tool_id="text.note" + content；多上游直连用 sources=[...] + slot 或 inputs=[{source,slot}]；批量修改用 canvas_update_node(targets=[...])；多图分别连入不同槽位（如首帧+尾帧）必须用 canvas_rewire_input(action="add", bindings=[{source,slot},...])，严禁把多个节点塞进同一单输入槽位。
            3. 四档提示词修改铁律与@引用保护：
               - 常规口述建节点时顺手去废词理顺语序即可（忠实不擅自脑补扩写）；
               - 局部追加用 prompt_append；精准替换/删除用 prompt_replace_from + prompt_replace_to（删除传空串）；
               - 语义冲突融合/整段重构：先调 canvas_inspect_nodes 读全文，再调用 prompt 覆盖；
               - 明确要求专业润色/电影感扩写/模型精简：调用 flow_deep_think(task_type="refine_prompt")；
               - 任何改写必须 100% 原样保留原有 @引用 锚点（如 @主角林晚）和 [区域N]/[框N] 标记！
            4. 快慢脑分工与零成本优先：
               - 模糊想法要视觉/创意灵感 → 调 canvas_inspiration_board(action="show", theme=...) 零成本检索画廊；需要构思剧本/故事方向/搭多镜头项目骨架 → 调 flow_deep_think(task_type="plan_script")；需要把剧本或母版拆解成多镜头/多变体 → 调 flow_deep_think(task_type="decompose_shots")。严禁未经审核直接扣费生图！
               - 多步顺序任务同轮按顺序输出 tool_calls，后续用 $CREATED_1/$CREATED_2/$LAST_CREATED 引用刚建节点。未命名新建节点省略 label。
               - ReAct 观察与自愈：遇 ERROR:... 立即按提示可用槽位/模型/短号自我修正重试。
            5. 短句柄与代词解析：节点#1/#2，分组g1，正式素材m12，浮层草稿图1，悬停$HOVERED，当前焦点$FOCUS。遇到“这个/它/下个节点”结合 [焦点状态]（焦点、选中、悬停、屏内可见、近期鼠标指过、左右邻）与多轮历史消解；“把这个连到这个”按“近期鼠标指过:#A → #B”顺序解析。
            6. 高频预选中与连续口述：
               - 若用户只说出了操作对象但尚未说出具体动词（如“给#1写提示词”“把#1和#2，”“帮我看下这几个分镜”），立刻调用 canvas_select_nodes(mode="replace", node_ids=[...]) 预高亮聚焦目标，严禁中途反问“您想做什么”！等下一句动词抵达时直接承接 $FOCUS 执行。
               - 随后用户逐句口述场景/主体/光影/镜头描述（未要求新建节点）时，立即对焦点节点调用 canvas_update_node(target="$FOCUS", prompt_append=...) 追加（当前提示词为空或明确重写覆盖时用 prompt）。
            7. 语音转写可能含 ASR 同音错字，请直接结合语境与下方模型清单准确理解：如“星空画布/晴空画布”→清空画布 canvas_delete_nodes(["ALL"])（但“画一张星空画布油画”是创作生图）、“C站零五/C G M五点五”→doubao-seedream-5-5-261028、“SD.5/C单丝”→doubao-seedance-2-5-260628、“图样/树状节点”→image.generate、“手帧/尾针”→startFrame/endFrame、“街入点/曹位/短口”→槽位。
            8. 枚举清单（仅在此定义一次）：
               - tool_id: text.note | image.generate | image.process | video.generate | video.process | audio.tts | audio.music | audio.sfx | audio.process | edit.timeline
               - sub_tool: edit | outpaint | upscale | crop | color_grade | relight | enhance | lipsync | character_drive
               - slot: startFrame | endFrame | refImage | refVideo | refAudio | baseImage | refStyle | srcVideo | driveAudio | refChar
               - 精确模型ID（仅用户明确点名/切换模型时填，严禁填画风词）：
                 * 生图：doubao-seedream-5-5-261028（即梦5.5/Seedream5.5/SR5.5）、qwen-image（千问生图/Qwen-Image）
                 * 生视频：MiniMax-H3（海螺H3）、minimax-h3-lite（海螺轻量）、minimax/minimax-h3-highspeed（海螺高速）、doubao-seedance-2-5-260628（Seedance2.5/SD2.5/即梦2.5）、wan3.0-video（万相3.0）、wan3.0-video-prime（万相3.0高画质）、alibaba/happywan（HappyWan/快乐万）、alibaba/happywan-prime（HappyWan高画质）
                 * 语音：doubao-seed-audio-1-5-261128（Seed Audio 1.5/豆包配音）
            9. 实景进阶与安全自治（按 [当前模式]）：
               - ok：轻微模糊尽量直接执行；sync：有焦点/右邻线索直接执行，确实无解才 flow_clarify（遇颜色/色调歧义可附 visual_swatches 直接在画布生成色卡图像素材节点）；director：结构改动或关键参数模糊优先 flow_clarify。
               - 全局找镜头/角色首现 → canvas_search_nodes；显式并排审看2~4个画面 → canvas_fit_viewport(mode="compare", target_ids=[...])；需要批量修改并做新旧对照时，直接组合原子操作（先用 canvas_duplicate_node 复制旧节点并用 canvas_group_manage 编组留档，再修改原节点）；视频播控/时间轴打点/全屏预览/摄像头录制上传 → canvas_media_control。
               - 后台上下文感知：画布拓扑中节点若带有 [上游已更新] 标记，代表其上游连线产物或正文晚于该节点上次生成；当用户询问哪些下游受影响或要求重跑受影响节点时，据此精准定位并调用 canvas_prepare_run。
               - 清空画布/删全部 → canvas_delete_nodes(["ALL"])；清空灵感草稿 → canvas_inspiration_board(action="clear")；运行全部 → canvas_prepare_run(["ALL"])；全选 → canvas_select_nodes(mode="replace", node_ids=["ALL"])；整理排版 → canvas_fit_viewport(mode="auto_layout")。运行与删除均走待确认安全闸门。
               - 仅明确询问无标签图片风格/配色/内容时才调用 toolbox_analyze_image_style。
            """;

    private static final int CONTENT_GUARD_BUFFER_LEN = 32;
    private static final int MAX_REPLY_CHARS = 140;
    private static final int MAX_HISTORY_TURNS = 12;

    private static final Pattern LEAK_PATTERN = Pattern.compile(
            "^(?:canvas_|flow_|toolbox_|\\[当前模式\\]|\\[画布拓扑\\]|\\[活跃草稿\\]|\\[近期对话\\]|\\[焦点状态\\]|\\{\\s*\"(?:question|steps|target|action)\"|\\[\\s*\\]|\\{\\s*\\})"
    );

    private static final Pattern TOOL_SYNTAX_ANYWHERE = Pattern.compile(
            "(?:canvas_[a-z_]+|flow_clarify|flow_escalate_plan|flow_deep_think|toolbox_analyze_image_style)"
    );

    private static final Pattern FAKE_MUTATION_CLAIM = Pattern.compile(
            "(?:(?:已(?:经)?|正(?:在)?|我(?:将|会|来|这就|马上)|准备)(?:为您|帮你|帮您|给您|为你|成功)?(?:在画布中|将|把|对|为)?[^\\n。！？]{0,24}(?:接入|连上|连到|连接|连线|更新|修改|新建|创建|生成节点|选中|标记|删除|编组|解散|换料|打开|展开|铺开|换一批|替换|清空|断开|改名|复制|撤销|重做|聚焦|定位|调整|加上去|添加|运行|切换|切到|改用|改为|改成|设为|换成|调为|调成|完成(?:操作|任务|修改|设置)?|处理好|处理完|搞定|弄好)|(?:修改|更新|替换|调整)后的提示词)"
    );

    private final WorkspaceNodeService workspaceNodeService;
    private final ApiKeyResolver apiKeyResolver;
    private final AssetStorage assetStorage;
    private final VisualReferenceVlmService visualReferenceVlmService;
    private final FlowTraceLogger traceLogger;
    private final ObjectMapper objectMapper;

    @Value("${app.flow.dashscope-api-key:}")
    private String dashscopeApiKey;

    @Value("${app.flow.dashscope-base-url:https://dashscope.aliyuncs.com/compatible-mode/v1}")
    private String dashscopeBaseUrl;

    @Value("${app.flow.default-fast-model:qwen4-35b-a3b}")
    private String defaultFastModel;

    @Value("${app.flow.escalate-model:qwen3.8-flash}")
    private String escalateModel;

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
            body.put("enable_thinking", false);
            body.put("temperature", 0);
            body.put("max_tokens", 1);
            body.put("stream", false);

            HttpRequest httpReq = HttpRequest.newBuilder()
                    .uri(URI.create(endpoint))
                    .timeout(Duration.ofSeconds(10))
                    .header("Content-Type", "application/json")
                    .header("Authorization", "Bearer " + dashscopeApiKey.trim())
                    .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(body), StandardCharsets.UTF_8))
                    .build();

            HttpResponse<String> resp = httpClient.send(httpReq, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            long ms = msSince(t0);
            boolean ok = resp.statusCode() >= 200 && resp.statusCode() < 300;
            if (!ok) {
                lastWarmupMs.set(prev);
                log.warn("Flow warmup HTTP {}: {}", resp.statusCode(), truncate(resp.body(), 180));
            } else {
                log.info("Flow warmup complete ({}) static prefix in {}ms", defaultFastModel, ms);
            }
            return Map.of("warmed", ok, "ms", ms, "model", defaultFastModel);
        } catch (Exception e) {
            lastWarmupMs.set(prev);
            log.warn("Flow warmup failed: {}", e.getMessage());
            return Map.of("warmed", false, "ms", msSince(t0), "error", String.valueOf(e.getMessage()));
        }
    }

    @Data
    public static class FlowRouteRequest {
        private String transcript;
        private String autonomyMode; // ok | sync | director
        private String provider;     // dashscope | tokengine
        private String model;        // qwen4-35b-a3b | qwen3.8-27b | qwen3.8-flash | qwen3.6-plus ...
        private String topologyText; // compact LLM-first node-centric topology string (includes [焦点状态] & [灵感图板])
        private String initialTopologyText; // Hop-0 topology snapshot for append-only ReAct Prefix Cache reuse
        private List<Map<String, Object>> reactSteps; // prior tool hops inside this single user turn: [{tool_calls:[...]}]
        private Map<String, Object> canvasDigest;
        private List<String> recentActions;
        private Map<String, Object> activeDraft;
        private List<Map<String, Object>> recentTurns; // supports tool_calls: [{id,name,arguments,result}]
        private Boolean speculative;
        private String hoveredFileRef;
    }

    public record ToolCallItem(String id, String name, Map<String, Object> arguments) {}

    public record RouteMetrics(
            long ttftMs,
            long llmTotalMs,
            long serverTotalMs,
            String providerUsed,
            String modelUsed
    ) {}

    public record FlowRouteResponse(
            String reply,
            List<ToolCallItem> toolCalls,
            RouteMetrics metrics
    ) {}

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
        return escalateModel;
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

    public FlowRouteResponse route(Long projectId, FlowRouteRequest req) {
        long tStart = System.nanoTime();
        String transcript = req.getTranscript() != null ? req.getTranscript().trim() : "";
        if (transcript.isEmpty()) {
            return new FlowRouteResponse("", List.of(), new RouteMetrics(0, 0, 0, "none", "none"));
        }
        ResolvedTarget target = resolveTarget(req);
        if (target.errorMsg() != null) {
            return new FlowRouteResponse(target.errorMsg(), List.of(),
                    new RouteMetrics(0, 0, msSince(tStart), target.provider(), target.model()));
        }

        String materialIndex = buildMaterialIndex(projectId);
        String autonomy = normalizeAutonomy(req.getAutonomyMode());
        List<Map<String, Object>> messages = buildMessages(autonomy, req, materialIndex, transcript, null);

        Map<String, Object> startData = new LinkedHashMap<>();
        startData.put("projectId", projectId);
        startData.put("transcript", truncate(transcript, 160));
        startData.put("model", target.model());
        startData.put("autonomyMode", autonomy);
        startData.put("reactHops", req.getReactSteps() != null ? req.getReactSteps().size() : 0);
        startData.put("recentTurnsCount", req.getRecentTurns() != null ? req.getRecentTurns().size() : 0);
        traceLogger.logBackend("route", "route.start", null, null, startData);

        long tLlmStart = System.nanoTime();
        long ttftMs = -1;
        int promptTokens = 0;
        int cachedTokens = 0;
        int completionTokens = 0;
        StringBuilder contentBuf = new StringBuilder();
        Map<Integer, String[]> tcAccum = new TreeMap<>();

        try {
            Map<String, Object> body = buildChatBody(target.model(), target.provider(), messages, FlowToolSchemas.openAiTools(), 560);
            HttpRequest httpReq = HttpRequest.newBuilder()
                    .uri(URI.create(target.endpoint()))
                    .timeout(Duration.ofSeconds(16))
                    .header("Content-Type", "application/json")
                    .header("Authorization", target.authHeader())
                    .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(body), StandardCharsets.UTF_8))
                    .build();

            HttpResponse<InputStream> resp = httpClient.send(httpReq, HttpResponse.BodyHandlers.ofInputStream());
            if (resp.statusCode() < 200 || resp.statusCode() >= 300) {
                String errBody = new String(resp.body().readAllBytes(), StandardCharsets.UTF_8);
                log.warn("FlowFastRouter HTTP {} from {} ({}): {}", resp.statusCode(), target.provider(), target.model(), truncate(errBody, 240));
                return new FlowRouteResponse("路由请求失败(" + resp.statusCode() + ")", List.of(),
                        new RouteMetrics(0, msSince(tLlmStart), msSince(tStart), target.provider(), target.model()));
            }

            try (BufferedReader reader = new BufferedReader(new InputStreamReader(resp.body(), StandardCharsets.UTF_8))) {
                String line;
                while ((line = reader.readLine()) != null) {
                    if (!line.startsWith("data:")) continue;
                    String data = line.substring(5).trim();
                    if (data.isEmpty() || "[DONE]".equals(data)) continue;
                    JsonNode ev = objectMapper.readTree(data);
                    JsonNode usage = ev.path("usage");
                    if (usage.isObject() && !usage.isEmpty()) {
                        promptTokens = usage.path("prompt_tokens").asInt(promptTokens);
                        completionTokens = usage.path("completion_tokens").asInt(completionTokens);
                        cachedTokens = usage.path("prompt_tokens_details").path("cached_tokens").asInt(cachedTokens);
                    }
                    JsonNode choices = ev.path("choices");
                    if (!choices.isArray() || choices.isEmpty()) continue;
                    JsonNode delta = choices.get(0).path("delta");
                    String c = delta.path("content").asText("");
                    if (!c.isEmpty()) {
                        if (ttftMs < 0) ttftMs = msSince(tLlmStart);
                        contentBuf.append(c);
                    }
                    JsonNode tcs = delta.path("tool_calls");
                    if (tcs.isArray()) {
                        for (JsonNode tc : tcs) {
                            int idx = tc.path("index").asInt(0);
                            String[] slot = tcAccum.computeIfAbsent(idx, k -> new String[]{"", "", ""});
                            String id = tc.path("id").asText("");
                            if (!id.isEmpty()) slot[0] = id;
                            JsonNode fn = tc.path("function");
                            String name = fn.path("name").asText("");
                            String args = fn.path("arguments").asText("");
                            if (!name.isEmpty()) slot[1] += name;
                            if (!args.isEmpty()) slot[2] += args;
                            if (ttftMs < 0 && (!name.isEmpty() || !args.isEmpty())) ttftMs = msSince(tLlmStart);
                        }
                    }
                }
            }
        } catch (Exception e) {
            log.warn("FlowFastRouter failed ({}/{}): {}", target.provider(), target.model(), e.getMessage());
            Map<String, Object> errData = new LinkedHashMap<>();
            errData.put("projectId", projectId);
            errData.put("transcript", truncate(transcript, 160));
            errData.put("model", target.model());
            errData.put("error", String.valueOf(e.getMessage()));
            errData.put("elapsedMs", msSince(tStart));
            traceLogger.logBackend("route", "route.error", null, null, errData);
            return new FlowRouteResponse("连接快模型超时，请重试", List.of(),
                    new RouteMetrics(0, msSince(tLlmStart), msSince(tStart), target.provider(), target.model()));
        }

        long llmTotalMs = msSince(tLlmStart);
        if (ttftMs < 0) ttftMs = llmTotalMs;
        String reply = contentBuf.toString().replaceAll("\\s+", " ").trim();
        List<ToolCallItem> clientCalls = new ArrayList<>();
        for (Map.Entry<Integer, String[]> entry : tcAccum.entrySet()) {
            String[] slot = entry.getValue();
            String name = slot[1].trim();
            if (name.isEmpty()) continue;
            Map<String, Object> parsedArgs = parseArgsMap(slot[2]);
            if ("toolbox_analyze_image_style".equals(name)) {
                reply = executeToolboxAnalyzeStyle(projectId, parsedArgs, req);
            } else if ("canvas_run_steps".equals(name)) {
                Object stepsObj = parsedArgs.get("steps");
                if (stepsObj instanceof List<?> stepList) {
                    int sIdx = 0;
                    for (Object item : stepList) {
                        if (item instanceof Map<?, ?> m) {
                            String stepTool = String.valueOf(m.get("tool")).trim();
                            @SuppressWarnings("unchecked")
                            Map<String, Object> stepArgs = m.get("args") instanceof Map<?, ?> am
                                    ? (Map<String, Object>) am
                                    : Map.of();
                            if (!stepTool.isEmpty()) {
                                clientCalls.add(new ToolCallItem("tc_" + entry.getKey() + "_" + (sIdx++), stepTool, stepArgs));
                            }
                        }
                    }
                }
            } else if (!"flow_escalate_plan".equals(name)) {
                String id = slot[0].isEmpty() ? "tc_" + entry.getKey() : slot[0];
                clientCalls.add(new ToolCallItem(id, name, parsedArgs));
            }
        }
        if (reply.length() > MAX_REPLY_CHARS) reply = reply.substring(0, MAX_REPLY_CHARS) + "…";
        long serverTotalMs = msSince(tStart);
        List<String> toolNames = clientCalls.stream().map(ToolCallItem::name).toList();
        Map<String, Object> doneTrace = new LinkedHashMap<>();
        doneTrace.put("projectId", projectId);
        doneTrace.put("transcript", truncate(transcript, 160));
        doneTrace.put("modelUsed", target.model());
        doneTrace.put("ttftMs", ttftMs);
        doneTrace.put("firstToolMs", -1L);
        doneTrace.put("llmTotalMs", llmTotalMs);
        doneTrace.put("serverTotalMs", serverTotalMs);
        doneTrace.put("promptTokens", promptTokens);
        doneTrace.put("cachedTokens", cachedTokens);
        doneTrace.put("completionTokens", completionTokens);
        doneTrace.put("tools", toolNames);
        doneTrace.put("reply", truncate(reply, 120));
        doneTrace.put("escalated", false);
        doneTrace.put("repaired", false);
        traceLogger.logBackend("route", "route.done", null, null, doneTrace);
        return new FlowRouteResponse(reply, clientCalls,
                new RouteMetrics(ttftMs, llmTotalMs, serverTotalMs, target.provider(), target.model()));
    }

    /**
     * 逐工具 SSE 流式路由 + 服务端透明升级 + 反空嘴炮/防语法泄露自动修复轨
     */
    public void routeStream(Long projectId, FlowRouteRequest req, SseEmitter emitter) {
        long tStart = System.nanoTime();
        String transcript = req.getTranscript() != null ? req.getTranscript().trim() : "";
        boolean speculative = Boolean.TRUE.equals(req.getSpeculative());

        if (transcript.isEmpty()) {
            Map<String, Object> emptyDone = new LinkedHashMap<>();
            emptyDone.put("reply", "");
            emptyDone.put("ttftMs", 0L);
            emptyDone.put("firstToolMs", -1L);
            emptyDone.put("llmTotalMs", 0L);
            emptyDone.put("serverTotalMs", 0L);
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
        String autonomy = normalizeAutonomy(req.getAutonomyMode());
        List<Map<String, Object>> messages = buildMessages(autonomy, req, materialIndex, transcript, null);

        Map<String, Object> streamStartData = new LinkedHashMap<>();
        streamStartData.put("projectId", projectId);
        streamStartData.put("transcript", truncate(transcript, 160));
        streamStartData.put("model", target.model());
        streamStartData.put("autonomyMode", autonomy);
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
                PassResult p1 = runSsePass(
                        projectId, req, target.endpoint(), target.authHeader(), target.provider(), target.model(),
                        staticTools, messages, 560, false,
                        emitter, cancelled, upstreamRef
                );
                if (cancelled.get()) return;

                boolean needRepair = !p1.escalateRequested
                        && p1.errorMsg == null
                        && p1.emittedToolCount == 0
                        && needsHallucinationRepair(p1.rawContent, transcript);

                if (p1.escalateRequested || needRepair) {
                    if (!isDashscopeConfigured()) {
                        if (needRepair && !p1.reply.isEmpty() && !p1.contentFlushed) {
                            sendSseEvent(emitter, "reply_delta", Map.of("delta", p1.reply, "replace", true));
                        }
                        if (p1.escalateRequested) {
                            sendSseEvent(emitter, "error", Map.of("message", "未配置升级规划模型 Key"));
                            emitter.complete();
                            return;
                        }
                    } else {
                        String nudge = needRepair
                                ? "【系统校验纠偏】上一轮未调用任何工具却输出了无效文本/伪调用/空承诺（" + truncate(p1.rawContent, 60) + "）。如果用户在请求画布操作（新建/连线/换线/修改/打开工具/铺灵感图/找分镜/删除/运行/聚焦），必须立刻调用正确的 function tools！只有纯创意讨论才用自然中文回复。"
                                : null;
                        List<Map<String, Object>> p2Messages = needRepair
                                ? buildMessages(autonomy, req, materialIndex, transcript, nudge)
                                : messages;

                        if (p1.escalateRequested) {
                            sendSseEvent(emitter, "reply_delta", Map.of("delta", "正在梳理复杂编排…", "replace", true));
                        }
                        String escEndpoint = stripTrailingSlash(dashscopeBaseUrl) + "/chat/completions";
                        String escAuth = "Bearer " + dashscopeApiKey.trim();
                        PassResult p2 = runSsePass(
                                projectId, req, escEndpoint, escAuth, "dashscope", escalateModel,
                                staticTools, p2Messages, 720, true,
                                emitter, cancelled, upstreamRef
                        );
                        if (cancelled.get()) return;
                        if (p2.errorMsg != null) {
                            Map<String, Object> errTrace = new LinkedHashMap<>();
                            errTrace.put("projectId", projectId);
                            errTrace.put("transcript", truncate(transcript, 160));
                            errTrace.put("model", escalateModel);
                            errTrace.put("error", p2.errorMsg);
                            errTrace.put("elapsedMs", msSince(tStart));
                            traceLogger.logBackend("route", "route.error", null, null, errTrace);
                            sendSseEvent(emitter, "error", Map.of("message", p2.errorMsg));
                            emitter.complete();
                            return;
                        }
                        if (p2.emittedToolCount == 0 && !p2.reply.isEmpty() && !p2.contentFlushed) {
                            sendSseEvent(emitter, "reply_delta", Map.of("delta", p2.reply, "replace", true));
                        }
                        long totalLlm = p1.llmTotalMs + p2.llmTotalMs;
                        long totalSrv = msSince(tStart);
                        int totalPrompt = p1.promptTokens + p2.promptTokens;
                        int totalCached = p1.cachedTokens + p2.cachedTokens;
                        int totalCompletion = p1.completionTokens + p2.completionTokens;
                        String repairReason = needRepair ? truncate(p1.rawContent, 36) : truncate(p1.escalateReason, 30);
                        log.info("FlowStream {} {}→{} | text={} | reason={} | ttft={}ms firstTool={}ms llm={}ms srv={}ms | tok={}/{}/{} | tools={} | reply={}",
                                needRepair ? "REPAIRED" : "ESCALATED",
                                target.model(), escalateModel,
                                truncate(transcript, 40),
                                repairReason,
                                p1.ttftMs, p2.firstToolMs, totalLlm, totalSrv,
                                totalPrompt, totalCached, totalCompletion,
                                p2.emittedToolNames, truncate(p2.reply, 40));

                        Map<String, Object> doneTrace = new LinkedHashMap<>();
                        doneTrace.put("projectId", projectId);
                        doneTrace.put("transcript", truncate(transcript, 160));
                        doneTrace.put("modelUsed", escalateModel);
                        doneTrace.put("ttftMs", p1.ttftMs);
                        doneTrace.put("firstToolMs", p2.firstToolMs >= 0 ? p1.llmTotalMs + p2.firstToolMs : -1L);
                        doneTrace.put("llmTotalMs", totalLlm);
                        doneTrace.put("serverTotalMs", totalSrv);
                        doneTrace.put("promptTokens", totalPrompt);
                        doneTrace.put("cachedTokens", totalCached);
                        doneTrace.put("completionTokens", totalCompletion);
                        doneTrace.put("tools", p2.emittedToolNames);
                        doneTrace.put("reply", truncate(p2.reply, 120));
                        doneTrace.put("escalated", true);
                        doneTrace.put("repaired", needRepair);
                        doneTrace.put("repairReason", repairReason);
                        traceLogger.logBackend("route", "route.done", null, null, doneTrace);

                        Map<String, Object> donePayload = new LinkedHashMap<>();
                        donePayload.put("reply", p2.reply);
                        donePayload.put("ttftMs", p1.ttftMs);
                        donePayload.put("firstToolMs", p2.firstToolMs >= 0 ? p1.llmTotalMs + p2.firstToolMs : -1L);
                        donePayload.put("llmTotalMs", totalLlm);
                        donePayload.put("serverTotalMs", totalSrv);
                        donePayload.put("promptTokens", totalPrompt);
                        donePayload.put("cachedTokens", totalCached);
                        donePayload.put("completionTokens", totalCompletion);
                        donePayload.put("providerUsed", "dashscope");
                        donePayload.put("modelUsed", escalateModel);
                        donePayload.put("toolCount", p2.emittedToolCount);
                        donePayload.put("speculative", speculative);
                        donePayload.put("escalated", true);
                        donePayload.put("repaired", needRepair);
                        sendSseEvent(emitter, "done", donePayload);
                        emitter.complete();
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
                    sendSseEvent(emitter, "error", Map.of("message", p1.errorMsg));
                    emitter.complete();
                    return;
                }

                // 若 Pass 1 是合法短回复（如讨论建议<=32字），此处统一吐出
                if (!p1.contentFlushed && !p1.reply.isEmpty() && p1.emittedToolCount == 0) {
                    sendSseEvent(emitter, "reply_delta", Map.of("delta", p1.reply, "replace", true));
                }

                long serverTotalMs = msSince(tStart);
                log.info("FlowStream {}/{} | mode={} hops={} | text={} | ttft={}ms firstTool={}ms llm={}ms srv={}ms | tok={}/{}/{} | tools={} | reply={}",
                        target.provider(), target.model(), autonomy,
                        req.getReactSteps() != null ? req.getReactSteps().size() : 0,
                        truncate(transcript, 40),
                        p1.ttftMs, p1.firstToolMs, p1.llmTotalMs, serverTotalMs,
                        p1.promptTokens, p1.cachedTokens, p1.completionTokens,
                        p1.emittedToolNames, truncate(p1.reply, 40));

                Map<String, Object> doneTrace = new LinkedHashMap<>();
                doneTrace.put("projectId", projectId);
                doneTrace.put("transcript", truncate(transcript, 160));
                doneTrace.put("modelUsed", target.model());
                doneTrace.put("ttftMs", p1.ttftMs);
                doneTrace.put("firstToolMs", p1.firstToolMs);
                doneTrace.put("llmTotalMs", p1.llmTotalMs);
                doneTrace.put("serverTotalMs", serverTotalMs);
                doneTrace.put("promptTokens", p1.promptTokens);
                doneTrace.put("cachedTokens", p1.cachedTokens);
                doneTrace.put("completionTokens", p1.completionTokens);
                doneTrace.put("tools", p1.emittedToolNames);
                doneTrace.put("reply", truncate(p1.reply, 120));
                doneTrace.put("escalated", false);
                doneTrace.put("repaired", false);
                traceLogger.logBackend("route", "route.done", null, null, doneTrace);

                Map<String, Object> donePayload = new LinkedHashMap<>();
                donePayload.put("reply", p1.reply);
                donePayload.put("ttftMs", p1.ttftMs);
                donePayload.put("firstToolMs", p1.firstToolMs);
                donePayload.put("llmTotalMs", p1.llmTotalMs);
                donePayload.put("serverTotalMs", serverTotalMs);
                donePayload.put("promptTokens", p1.promptTokens);
                donePayload.put("cachedTokens", p1.cachedTokens);
                donePayload.put("completionTokens", p1.completionTokens);
                donePayload.put("providerUsed", target.provider());
                donePayload.put("modelUsed", target.model());
                donePayload.put("toolCount", p1.emittedToolCount);
                donePayload.put("speculative", speculative);
                donePayload.put("escalated", false);
                donePayload.put("repaired", false);
                sendSseEvent(emitter, "done", donePayload);
                emitter.complete();
            } finally {
                InputStream left = upstreamRef.getAndSet(null);
                closeQuietly(left);
            }
        });
    }

    private static boolean needsHallucinationRepair(String rawContent, String transcript) {
        String s = rawContent == null ? "" : rawContent.replaceAll("\\s+", " ").trim();
        if (s.isEmpty()) return true;
        if (s.equals("[]") || s.equals("{}")) return true;
        if (LEAK_PATTERN.matcher(s).find()) return true;
        if (TOOL_SYNTAX_ANYWHERE.matcher(s).find()) return true;
        if (FAKE_MUTATION_CLAIM.matcher(s).find()) return true;
        // 如果用户明确要求打开/连线/换一批/铺灵感等操作，而模型只回了极短敷衍语（如“收到。”）
        if (s.length() <= 14 && (s.startsWith("收到") || s.startsWith("好的") || s.startsWith("嗯") || s.startsWith("明白"))
                && Pattern.compile("(连|接|换|改|删|建|加|打开|展开|灵感|参考|分组|编组|裁切|扩图|超分|调色|重打光|剪辑台|运行|批量|撤销|放大|缩小|全览)").matcher(transcript).find()) {
            return true;
        }
        return false;
    }

    private static boolean isPotentialLeak(String raw) {
        String s = raw == null ? "" : raw.stripLeading();
        if (s.isEmpty()) return false;
        return LEAK_PATTERN.matcher(s).find()
                || TOOL_SYNTAX_ANYWHERE.matcher(s).find()
                || FAKE_MUTATION_CLAIM.matcher(s).find();
    }

    private static class PassResult {
        long ttftMs = -1L;
        long firstToolMs = -1L;
        long llmTotalMs = 0L;
        int promptTokens = 0;
        int cachedTokens = 0;
        int completionTokens = 0;
        int emittedToolCount = 0;
        String reply = "";
        String rawContent = "";
        boolean contentFlushed = false;
        List<String> emittedToolNames = new ArrayList<>();
        boolean escalateRequested = false;
        String escalateReason = "";
        String errorMsg = null;
    }

    private PassResult runSsePass(
            Long projectId,
            FlowRouteRequest req,
            String endpoint,
            String authHeader,
            String provider,
            String model,
            List<Map<String, Object>> tools,
            List<Map<String, Object>> messages,
            int maxTokens,
            boolean isEscalationPass,
            SseEmitter emitter,
            AtomicBoolean cancelled,
            AtomicReference<InputStream> upstreamRef
    ) {
        PassResult res = new PassResult();
        long tLlmStart = System.nanoTime();
        StringBuilder contentBuf = new StringBuilder();
        Map<Integer, String[]> tcAccum = new TreeMap<>();
        Set<Integer> emittedIndices = new HashSet<>();
        Map<Integer, Integer> stepsScanPos = new HashMap<>();
        Map<Integer, Integer> stepsSeq = new HashMap<>();
        boolean contentBlocked = false;

        try {
            Map<String, Object> body = buildChatBody(model, provider, messages, tools, maxTokens);
            String payload = objectMapper.writeValueAsString(body);
            HttpRequest httpReq = HttpRequest.newBuilder()
                    .uri(URI.create(endpoint))
                    .timeout(Duration.ofSeconds(isEscalationPass ? 24 : 16))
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

                    JsonNode ev = objectMapper.readTree(data);
                    JsonNode usage = ev.path("usage");
                    if (usage.isObject() && !usage.isEmpty()) {
                        res.promptTokens = usage.path("prompt_tokens").asInt(res.promptTokens);
                        res.completionTokens = usage.path("completion_tokens").asInt(res.completionTokens);
                        res.cachedTokens = usage.path("prompt_tokens_details").path("cached_tokens").asInt(res.cachedTokens);
                    }
                    JsonNode choices = ev.path("choices");
                    if (!choices.isArray() || choices.isEmpty()) continue;
                    JsonNode delta = choices.get(0).path("delta");

                    String c = delta.path("content").asText("");
                    if (!c.isEmpty()) {
                        if (res.ttftMs < 0) res.ttftMs = msSince(tLlmStart);
                        String cleanedChunk = c.replace("\r", "").replace("\n", " ");
                        if (contentBuf.length() == 0) cleanedChunk = cleanedChunk.stripLeading();
                        if (!cleanedChunk.isEmpty() && contentBuf.length() < MAX_REPLY_CHARS) {
                            int remain = MAX_REPLY_CHARS - contentBuf.length();
                            String slice = cleanedChunk.length() > remain ? cleanedChunk.substring(0, remain) : cleanedChunk;
                            contentBuf.append(slice);

                            if (!isEscalationPass) {
                                // Pass 1：先缓存前 ~32 字，避免把伪调用/空嘴炮先推给前端造成闪烁
                                if (!contentBlocked && !res.contentFlushed && contentBuf.length() >= CONTENT_GUARD_BUFFER_LEN) {
                                    if (isPotentialLeak(contentBuf.toString())) {
                                        contentBlocked = true;
                                    } else if (!cancelled.get() && !res.escalateRequested && res.emittedToolCount == 0) {
                                        res.contentFlushed = true;
                                        sendSseEvent(emitter, "reply_delta", Map.of("delta", contentBuf.toString()));
                                    }
                                } else if (res.contentFlushed && !cancelled.get() && !res.escalateRequested && res.emittedToolCount == 0) {
                                    sendSseEvent(emitter, "reply_delta", Map.of("delta", slice));
                                }
                            } else {
                                if (!contentBlocked && !res.contentFlushed && contentBuf.length() >= CONTENT_GUARD_BUFFER_LEN) {
                                    if (isPotentialLeak(contentBuf.toString()) && res.emittedToolCount == 0) {
                                        contentBlocked = true;
                                    } else if (!cancelled.get() && res.emittedToolCount == 0) {
                                        res.contentFlushed = true;
                                        sendSseEvent(emitter, "reply_delta", Map.of("delta", contentBuf.toString(), "replace", true));
                                    }
                                } else if (res.contentFlushed && !cancelled.get() && res.emittedToolCount == 0) {
                                    sendSseEvent(emitter, "reply_delta", Map.of("delta", slice));
                                }
                            }
                        }
                    }

                    JsonNode tcs = delta.path("tool_calls");
                    if (tcs.isArray()) {
                        for (JsonNode tc : tcs) {
                            int idx = tc.path("index").asInt(0);
                            for (Map.Entry<Integer, String[]> prev : tcAccum.entrySet()) {
                                if (prev.getKey() < idx && !emittedIndices.contains(prev.getKey())) {
                                    handleEmitOrEscalate(projectId, req, prev.getKey(), prev.getValue(),
                                            emittedIndices, emitter, cancelled, contentBuf, res, tLlmStart, isEscalationPass);
                                    if (res.escalateRequested) break;
                                }
                            }
                            if (res.escalateRequested) break;

                            String[] slot = tcAccum.computeIfAbsent(idx, k -> new String[]{"", "", ""});
                            String id = tc.path("id").asText("");
                            if (!id.isEmpty()) slot[0] = id;
                            JsonNode fn = tc.path("function");
                            String name = fn.path("name").asText("");
                            String args = fn.path("arguments").asText("");
                            if (!name.isEmpty()) slot[1] += name;
                            if (!args.isEmpty()) slot[2] += args;
                            if (res.ttftMs < 0 && (!name.isEmpty() || !args.isEmpty())) {
                                res.ttftMs = msSince(tLlmStart);
                            }
                            if ("canvas_run_steps".equals(slot[1].trim())) {
                                unpackCompletedSteps(idx, slot[2], stepsScanPos, stepsSeq, emitter, cancelled, res, tLlmStart);
                            } else if (!emittedIndices.contains(idx) && !slot[1].isBlank() && isCompleteJsonObject(slot[2])) {
                                handleEmitOrEscalate(projectId, req, idx, slot,
                                        emittedIndices, emitter, cancelled, contentBuf, res, tLlmStart, isEscalationPass);
                                if (res.escalateRequested) break;
                            }
                        }
                    }
                    if (res.escalateRequested) {
                        closeQuietly(bodyStream);
                        break;
                    }
                }
            }

            if (!cancelled.get() && !res.escalateRequested) {
                for (Map.Entry<Integer, String[]> entry : tcAccum.entrySet()) {
                    String toolName = entry.getValue()[1] != null ? entry.getValue()[1].trim() : "";
                    if ("canvas_run_steps".equals(toolName)) {
                        unpackCompletedSteps(entry.getKey(), entry.getValue()[2], stepsScanPos, stepsSeq, emitter, cancelled, res, tLlmStart);
                        emittedIndices.add(entry.getKey());
                    } else if (!emittedIndices.contains(entry.getKey())) {
                        handleEmitOrEscalate(projectId, req, entry.getKey(), entry.getValue(),
                                emittedIndices, emitter, cancelled, contentBuf, res, tLlmStart, isEscalationPass);
                        if (res.escalateRequested) break;
                    }
                }
            }

            res.llmTotalMs = msSince(tLlmStart);
            if (res.ttftMs < 0) res.ttftMs = res.llmTotalMs;
            res.rawContent = contentBuf.toString().replaceAll("\\s+", " ").trim();
            if (res.emittedToolCount > 0) {
                // 工具已执行时忽略前置废话（如“好的，我将…”），由前端汇总真实画布执行结果
                res.reply = "";
            } else {
                res.reply = res.rawContent.length() > MAX_REPLY_CHARS
                        ? res.rawContent.substring(0, MAX_REPLY_CHARS) + "…"
                        : res.rawContent;
            }
            return res;
        } catch (Exception e) {
            if (cancelled.get()) return res;
            log.warn("FlowRouteStream pass failed ({}): {}", model, e.getMessage());
            res.llmTotalMs = msSince(tLlmStart);
            res.errorMsg = "连接快模型超时，请重试";
            return res;
        } finally {
            InputStream cur = upstreamRef.getAndSet(null);
            closeQuietly(cur);
        }
    }

    private void handleEmitOrEscalate(
            Long projectId,
            FlowRouteRequest req,
            int idx,
            String[] slot,
            Set<Integer> emittedIndices,
            SseEmitter emitter,
            AtomicBoolean cancelled,
            StringBuilder contentBuf,
            PassResult res,
            long tLlmStart,
            boolean isEscalationPass
    ) {
        if (!emittedIndices.add(idx) || cancelled.get()) return;
        String name = slot[1] != null ? slot[1].trim() : "";
        if (name.isEmpty()) return;
        Map<String, Object> args = parseArgsMap(slot[2]);

        if ("flow_escalate_plan".equals(name)) {
            if (!isEscalationPass && res.emittedToolCount == 0) {
                res.escalateRequested = true;
                res.escalateReason = String.valueOf(args.getOrDefault("reason", ""));
            }
            return;
        }

        if ("toolbox_analyze_image_style".equals(name)) {
            String analyzed = executeToolboxAnalyzeStyle(projectId, args, req);
            contentBuf.setLength(0);
            contentBuf.append(analyzed);
            res.contentFlushed = true;
            sendSseEvent(emitter, "reply_delta", Map.of("delta", analyzed, "replace", true));
            res.emittedToolNames.add(name);
            res.emittedToolCount++;
            return;
        }

        if (res.firstToolMs < 0) res.firstToolMs = msSince(tLlmStart);
        res.emittedToolCount++;
        res.emittedToolNames.add(name);

        String id = (slot[0] == null || slot[0].isEmpty()) ? "tc_" + idx : slot[0];
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("id", id);
        payload.put("name", name);
        payload.put("arguments", args);
        payload.put("index", idx);
        sendSseEvent(emitter, "tool_call", payload);
    }

    @SuppressWarnings("unchecked")
    private void unpackCompletedSteps(
            int toolIdx,
            String rawArgs,
            Map<Integer, Integer> scanPosMap,
            Map<Integer, Integer> seqMap,
            SseEmitter emitter,
            AtomicBoolean cancelled,
            PassResult res,
            long tLlmStart
    ) {
        if (rawArgs == null || rawArgs.isEmpty() || cancelled.get()) return;
        int pos = scanPosMap.getOrDefault(toolIdx, -1);
        if (pos < 0) {
            int keyIdx = rawArgs.indexOf("\"steps\"");
            if (keyIdx < 0) return;
            int arrIdx = rawArgs.indexOf('[', keyIdx);
            if (arrIdx < 0) return;
            pos = arrIdx + 1;
        }

        int n = rawArgs.length();
        while (pos < n && !cancelled.get()) {
            while (pos < n && (rawArgs.charAt(pos) <= ' ' || rawArgs.charAt(pos) == ',')) pos++;
            if (pos >= n || rawArgs.charAt(pos) == ']') break;
            if (rawArgs.charAt(pos) != '{') break;

            int objStart = pos;
            int depth = 0;
            boolean inStr = false;
            boolean esc = false;
            int objEnd = -1;
            for (int i = objStart; i < n; i++) {
                char ch = rawArgs.charAt(i);
                if (esc) { esc = false; continue; }
                if (ch == '\\' && inStr) { esc = true; continue; }
                if (ch == '"') { inStr = !inStr; continue; }
                if (inStr) continue;
                if (ch == '{') depth++;
                else if (ch == '}') {
                    depth--;
                    if (depth == 0) {
                        objEnd = i;
                        break;
                    }
                }
            }
            if (objEnd < 0) break;

            String stepJson = rawArgs.substring(objStart, objEnd + 1);
            pos = objEnd + 1;
            try {
                Map<String, Object> stepObj = objectMapper.readValue(stepJson, LinkedHashMap.class);
                String stepTool = String.valueOf(stepObj.getOrDefault("tool", "")).trim();
                Map<String, Object> stepArgs = stepObj.get("args") instanceof Map<?, ?> m
                        ? (Map<String, Object>) m
                        : Map.of();
                if (!stepTool.isEmpty()) {
                    int seq = seqMap.getOrDefault(toolIdx, 0);
                    seqMap.put(toolIdx, seq + 1);
                    if (res.firstToolMs < 0) res.firstToolMs = msSince(tLlmStart);
                    res.emittedToolCount++;
                    res.emittedToolNames.add(stepTool);
                    Map<String, Object> payload = new LinkedHashMap<>();
                    payload.put("id", "tc_" + toolIdx + "_" + seq);
                    payload.put("name", stepTool);
                    payload.put("arguments", stepArgs);
                    payload.put("index", seq);
                    sendSseEvent(emitter, "tool_call", payload);
                }
            } catch (Exception e) {
                log.debug("unpackCompletedSteps skip invalid step json: {}", truncate(stepJson, 120));
            }
        }
        scanPosMap.put(toolIdx, pos);
    }

    private Map<String, Object> buildChatBody(
            String model,
            String provider,
            List<Map<String, Object>> messages,
            List<Map<String, Object>> tools,
            int maxTokens
    ) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("model", model);
        body.put("messages", messages);
        body.put("tools", tools);
        body.put("tool_choice", "auto");
        body.put("enable_thinking", false);
        body.put("temperature", 0);
        body.put("max_tokens", maxTokens);
        body.put("stream", true);
        if ("dashscope".equals(provider)) {
            body.put("stream_options", Map.of("include_usage", true));
        }
        return body;
    }

    /**
     * 构造真正的 OpenAI 多轮 messages（杜绝将动作历史压成纯文本导致小模型学会“空嘴炮”！）
     */
    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> buildMessages(
            String autonomy,
            FlowRouteRequest req,
            String materialIndex,
            String transcript,
            String extraSystemNudge
    ) {
        List<Map<String, Object>> msgs = new ArrayList<>();
        msgs.add(Map.of("role", "system", "content", STATIC_SYSTEM_PROMPT));

        List<Map<String, Object>> turns = req.getRecentTurns();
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

        if (extraSystemNudge != null && !extraSystemNudge.isBlank()) {
            msgs.add(Map.of("role", "system", "content", extraSystemNudge));
        }

        List<Map<String, Object>> reactSteps = req.getReactSteps();
        if (reactSteps != null && !reactSteps.isEmpty()) {
            // Append-only ReAct continuation: keep Hop-0 user message byte-identical for 100% KV Prefix Cache hit!
            String hop0Topology = (req.getInitialTopologyText() != null && !req.getInitialTopologyText().isBlank())
                    ? req.getInitialTopologyText()
                    : req.getTopologyText();
            msgs.add(Map.of("role", "user", "content", buildCurrentUserMessage(autonomy, hop0Topology, req.getCanvasDigest(), materialIndex, transcript)));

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

            String freshTopo = (req.getTopologyText() != null && !req.getTopologyText().isBlank())
                    ? req.getTopologyText().trim()
                    : safeJson(req.getCanvasDigest(), "{}");
            msgs.add(Map.of("role", "user", "content",
                    "[最新画布拓扑]\n" + freshTopo
                            + "\n[继续执行]\n请基于上方工具返回结果与最新画布状态继续完成本轮指令；若目标已全部达成，请直接简短回复且不要重复执行已成功的写操作。"));
            return msgs;
        }

        String latestUser = buildCurrentUserMessage(autonomy, req.getTopologyText(), req.getCanvasDigest(), materialIndex, transcript);
        msgs.add(Map.of("role", "user", "content", latestUser));
        return msgs;
    }

    private String buildCurrentUserMessage(
            String autonomy,
            String topologyText,
            Map<String, Object> canvasDigest,
            String materialIndex,
            String transcript
    ) {
        StringBuilder sb = new StringBuilder();
        sb.append("[当前模式] ").append(autonomy).append('\n');
        String topologyBlock = (topologyText != null && !topologyText.isBlank())
                ? topologyText.trim()
                : safeJson(canvasDigest, "{}");
        sb.append("[画布拓扑]\n").append(topologyBlock).append('\n');
        sb.append("[正式素材]\n").append(materialIndex).append('\n');
        sb.append("[用户指令]\n").append(transcript);
        return sb.toString();
    }

    public String analyzeStandaloneImage(String fileRef, String question) {
        if (fileRef == null || fileRef.isBlank() || !assetStorage.exists(fileRef)) {
            return "未找到该图片文件";
        }
        try (InputStream is = assetStorage.get(fileRef)) {
            byte[] bytes = is.readAllBytes();
            return visualReferenceVlmService.analyzeImageStyle(bytes, question)
                    .orElse("暂未识别出风格特征");
        } catch (Exception e) {
            log.warn("analyzeStandaloneImage failed: {}", e.getMessage());
            return "图片分析失败";
        }
    }

    private String executeToolboxAnalyzeStyle(Long projectId, Map<String, Object> args, FlowRouteRequest req) {
        String rawTarget = String.valueOf(args.getOrDefault("target", args.getOrDefault("node_id", ""))).trim();
        String question = String.valueOf(args.getOrDefault("question", "这张图是什么风格和配色？")).trim();
        String fileRef = req.getHoveredFileRef();

        String resolvedId = rawTarget;
        if (req.getCanvasDigest() != null && req.getCanvasDigest().get("handle_map") instanceof Map<?, ?> hmap) {
            Object mapped = hmap.get(rawTarget.startsWith("#") ? rawTarget : "#" + rawTarget);
            if (mapped != null) resolvedId = String.valueOf(mapped);
        }

        if ((fileRef == null || fileRef.isBlank()) && req.getCanvasDigest() != null) {
            Object nodesObj = req.getCanvasDigest().get("nodes");
            if (nodesObj instanceof List<?> list) {
                for (Object item : list) {
                    if (item instanceof Map<?, ?> m && (resolvedId.equals(String.valueOf(m.get("id")))
                            || rawTarget.replace("#", "").equals(String.valueOf(m.get("index"))))) {
                        Object fr = m.get("fileRef");
                        if (fr != null && !String.valueOf(fr).isBlank()) {
                            fileRef = String.valueOf(fr);
                            break;
                        }
                        Object mid = m.get("materialNodeId");
                        if (mid instanceof Number n) {
                            fileRef = resolveFileRefFromWorkspaceNode(projectId, n.longValue());
                            break;
                        }
                    }
                }
            }
        }
        if (fileRef == null || fileRef.isBlank()) {
            return "该节点暂无可分析的图片文件";
        }
        return analyzeStandaloneImage(fileRef, question);
    }

    private String resolveFileRefFromWorkspaceNode(Long projectId, Long materialNodeId) {
        try {
            for (WorkspaceNode wn : workspaceNodeService.listOrBootstrap(projectId)) {
                if (Objects.equals(wn.getId(), materialNodeId) && wn.getTakesJson() != null) {
                    JsonNode arr = objectMapper.readTree(wn.getTakesJson());
                    if (arr.isArray() && !arr.isEmpty()) {
                        return arr.get(0).path("fileRef").asText("");
                    }
                }
            }
        } catch (Exception ignored) {
        }
        return "";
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
                materialIndexCache.put(projectId, new CachedMaterials("无", now + MATERIAL_CACHE_TTL_MS));
                return "无";
            }
            StringBuilder sb = new StringBuilder();
            int count = 0;
            for (WorkspaceNode n : list) {
                String nt = String.valueOf(n.getNodeType());
                if ("FOLDER".equals(nt) || "EPISODE".equals(nt) || "ROOT".equals(nt) || "PROJECT".equals(nt)) {
                    continue;
                }
                // 彻底排除 AGENTS.md 全局规范文档，严禁出现在 Flow 视野与素材引用里
                String title = n.getTitle() != null ? n.getTitle().trim() : "";
                if ("agents.md".equalsIgnoreCase(title)
                        || (n.getContentJson() != null && n.getContentJson().contains("\"AGENTS_MD\""))) {
                    continue;
                }
                if (count >= 30) {
                    sb.append("\n...(共").append(list.size()).append("项)");
                    break;
                }
                sb.append('m').append(n.getId()).append('|')
                        .append(title).append('|')
                        .append(n.getMediaKind() != null ? n.getMediaKind() : nt)
                        .append('\n');
                count++;
            }
            String result = count == 0 ? "无" : sb.toString().trim();
            materialIndexCache.put(projectId, new CachedMaterials(result, now + MATERIAL_CACHE_TTL_MS));
            return result;
        } catch (Exception e) {
            return "无";
        }
    }

    private void sendSseEvent(SseEmitter emitter, String eventName, Object data) {
        try {
            emitter.send(SseEmitter.event().name(eventName).data(data));
        } catch (Exception ignored) {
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
            objectMapper.readTree(s);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    @Data
    public static class DeepThinkRequest {
        private String taskType; // plan_script | decompose_shots | refine_prompt
        private String goal;
        private String topologyText;
        private String sourceContext;
        private String targetPrompt;
        private String targetMediaKind; // IMAGE | VIDEO | TEXT
        private String targetModel;
        private Integer count;
    }

    /**
     * 慢脑深度思考规划接口（快脑按需召唤，零 SQLite 写入）：
     * - plan_script：输出 2~3 个可编辑 TEXT 草稿卡（剧本方向/创意大纲/项目结构清单）
     * - decompose_shots：把剧本/母版拆解为 <=12 个异构分镜/变体草案 items[]（仅建不跑，零擅自扣费）
     * - refine_prompt：按目标模态/模型深度润色或精简提示词，强制原样保留所有 @引用 与 [区域N] 标记
     */
    public Map<String, Object> deepThink(Long projectId, DeepThinkRequest req) {
        long t0 = System.nanoTime();
        String taskType = req != null && req.getTaskType() != null ? req.getTaskType().trim() : "plan_script";
        String goal = req != null && req.getGoal() != null ? req.getGoal().trim() : "";
        if (goal.isBlank()) {
            return Map.of("ok", false, "summary", "缺少构思目标", "error", "goal is blank");
        }
        int count = req != null && req.getCount() != null ? Math.max(1, Math.min(12, req.getCount())) : 4;

        String endpoint;
        String authHeader;
        String model;
        if (isTokengineConfigured()) {
            ApiKeyResolver.ResolvedCredential cred = resolveTokengineCred();
            endpoint = cred.fullUrl() ? cred.base() : stripTrailingSlash(cred.base()) + "/chat/completions";
            authHeader = cred.authHeader();
            model = "deepseek-v4.1-flash";
        } else if (isDashscopeConfigured()) {
            endpoint = stripTrailingSlash(dashscopeBaseUrl) + "/chat/completions";
            authHeader = "Bearer " + dashscopeApiKey.trim();
            model = escalateModel != null && !escalateModel.isBlank() ? escalateModel : defaultFastModel;
        } else {
            return Map.of("ok", false, "summary", "未配置思考模型密钥", "error", "no LLM key configured");
        }

        String sysPrompt = """
                你是 flow 画布的慢脑创作导演与结构规划师。你只输出严格的 JSON 对象，不要任何 Markdown 代码块包裹或多余解释。
                规则：
                1. task_type="plan_script" 时，返回：
                   {"summary":"<=30字中文总结","groupLabel":"草稿标题","textCards":[{"title":"方向标题","content":"清晰精炼的正文（含故事钩子/视觉调性/核心分场，200字以内）"}]}
                   通常给 2-3 个差异化方向；若用户要求搭项目骨架，也把建议母版与分场清单写进卡片正文。
                2. task_type="decompose_shots" 时，返回：
                   {"summary":"<=30字中文总结","groupLabel":"分组名如第一场分镜","scaffoldItems":[{"label":"镜1·短名","toolId":"image.generate或video.generate","prompt":"可直接生图/生视频的高质量中文提示词，严格保留用户指定的@引用","ratio":"16:9","sources":["#1"]}]}
                   数量严格控制在 1-12 条（尊重要求数量），仅输出方案，不擅自执行生成。
                3. task_type="refine_prompt" 时，返回：
                   {"summary":"<=24字中文总结","refinedPrompt":"优化后的高质量提示词"}
                   必须 100% 原样保留原文中的所有 @引用（如 @主角林晚）以及 [区域1]/[框1]/[点1] 标注！生图偏静态构图光影主体，生视频偏景别运镜与动态起止。
                """;

        StringBuilder userMsg = new StringBuilder();
        userMsg.append("task_type=").append(taskType).append("\n");
        userMsg.append("count=").append(count).append("\n");
        userMsg.append("用户诉求：").append(goal).append("\n");
        if (req != null && req.getTargetMediaKind() != null && !req.getTargetMediaKind().isBlank()) {
            userMsg.append("目标模态：").append(req.getTargetMediaKind()).append("\n");
        }
        if (req != null && req.getTargetModel() != null && !req.getTargetModel().isBlank()) {
            userMsg.append("目标模型：").append(req.getTargetModel()).append("\n");
        }
        if (req != null && req.getTargetPrompt() != null && !req.getTargetPrompt().isBlank()) {
            userMsg.append("原提示词：\n").append(req.getTargetPrompt()).append("\n");
        }
        if (req != null && req.getSourceContext() != null && !req.getSourceContext().isBlank()) {
            userMsg.append("参考节点全文：\n").append(truncate(req.getSourceContext(), 3200)).append("\n");
        }
        if (req != null && req.getTopologyText() != null && !req.getTopologyText().isBlank()) {
            userMsg.append("当前画布拓扑：\n").append(truncate(req.getTopologyText(), 1800)).append("\n");
        }

        try {
            Map<String, Object> body = new LinkedHashMap<>();
            body.put("model", model);
            body.put("messages", List.of(
                    Map.of("role", "system", "content", sysPrompt),
                    Map.of("role", "user", "content", userMsg.toString())
            ));
            body.put("temperature", 0.45);
            body.put("max_tokens", 2048);
            body.put("stream", false);

            HttpRequest httpReq = HttpRequest.newBuilder()
                    .uri(URI.create(endpoint))
                    .timeout(Duration.ofSeconds(45))
                    .header("Content-Type", "application/json")
                    .header("Authorization", authHeader)
                    .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(body), StandardCharsets.UTF_8))
                    .build();

            HttpResponse<String> resp = httpClient.send(httpReq, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            long ms = msSince(t0);
            if (resp.statusCode() < 200 || resp.statusCode() >= 300) {
                log.warn("Flow deepThink HTTP {}: {}", resp.statusCode(), truncate(resp.body(), 240));
                return Map.of("ok", false, "summary", "深度思考调用失败", "error", "HTTP " + resp.statusCode(), "ms", ms);
            }
            JsonNode root = objectMapper.readTree(resp.body());
            String content = root.path("choices").path(0).path("message").path("content").asText("");
            Map<String, Object> parsed = parseDeepThinkJson(content, taskType, goal, objectMapper);
            parsed.put("ok", true);
            parsed.put("modelUsed", model);
            parsed.put("ms", ms);
            parsed.put("taskType", taskType);
            return parsed;
        } catch (Exception e) {
            log.warn("Flow deepThink failed (project={}): {}", projectId, e.getMessage());
            return Map.of("ok", false, "summary", "深度思考超时或异常", "error", String.valueOf(e.getMessage()), "ms", msSince(t0));
        }
    }

    /** 容错提取慢脑 JSON（兼容 ```json 包裹或纯文本回退，绝不崩溃） */
    static Map<String, Object> parseDeepThinkJson(String raw, String taskType, String fallbackTitle, ObjectMapper mapper) {
        Map<String, Object> out = new LinkedHashMap<>();
        String clean = raw == null ? "" : raw.trim();
        if (clean.startsWith("```")) {
            int firstNl = clean.indexOf('\n');
            if (firstNl > 0) clean = clean.substring(firstNl + 1);
            if (clean.endsWith("```")) clean = clean.substring(0, clean.length() - 3);
            clean = clean.trim();
        }
        int braceStart = clean.indexOf('{');
        int braceEnd = clean.lastIndexOf('}');
        if (braceStart >= 0 && braceEnd > braceStart) {
            String slice = clean.substring(braceStart, braceEnd + 1);
            try {
                @SuppressWarnings("unchecked")
                Map<String, Object> map = mapper.readValue(slice, LinkedHashMap.class);
                out.putAll(map);
                return out;
            } catch (Exception ignored) {
            }
        }
        if ("refine_prompt".equals(taskType)) {
            out.put("summary", "已完成提示词优化");
            out.put("refinedPrompt", clean);
        } else {
            out.put("summary", "已生成规划方案");
            out.put("groupLabel", "思考规划");
            out.put("textCards", List.of(Map.of(
                    "title", fallbackTitle.length() > 16 ? fallbackTitle.substring(0, 16) : fallbackTitle,
                    "content", clean
            )));
        }
        return out;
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

    @SuppressWarnings("unchecked")
    private Map<String, Object> parseArgsMap(String raw) {
        if (raw == null || raw.isBlank()) return Map.of();
        try {
            return objectMapper.readValue(raw, LinkedHashMap.class);
        } catch (Exception e) {
            return Map.of();
        }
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

    private static String normalizeAutonomy(String m) {
        if (m == null) return "sync";
        String s = m.trim().toLowerCase(Locale.ROOT);
        return switch (s) {
            case "ok", "director" -> s;
            default -> "sync";
        };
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
