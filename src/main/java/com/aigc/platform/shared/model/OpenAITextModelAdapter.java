package com.aigc.platform.shared.model;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.aigc.platform.shared.token.TokenPricing;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.net.URI;
import java.net.http.HttpClient;
import java.time.Duration;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * OpenAI-compatible 文本模型适配器
 * 支持任何兼容 OpenAI Chat Completions API 的供应商（DeepSeek / OpenAI / 其他聚合网关）
 */
@Slf4j
@Component
public class OpenAITextModelAdapter implements ModelAdapter {

    private final ObjectMapper objectMapper = new ObjectMapper();

    private final ApiKeyResolver apiKeyResolver;
    private final String baseUrl;
    private final String model;
    private final String providerKey;
    private final boolean thinkingEnabled;

    private final RestClient restClient;

    /** 积分计价器：文本按「次」计价，不按 token 数线性扣费 */
    private final TokenPricing tokenPricing;

    public OpenAITextModelAdapter(
            @Value("${app.model.text.base-url:https://opencode.ai/zen/go/v1}") String baseUrl,
            @Value("${app.model.text.model:deepseek-v4-flash}") String model,
            @Value("${app.model.text.provider-key:deepseek}") String providerKey,
            @Value("${app.model.text.thinking-enabled:true}") boolean thinkingEnabled,
            ApiKeyResolver apiKeyResolver,
            TokenPricing tokenPricing
    ) {
        this.apiKeyResolver = apiKeyResolver;
        this.tokenPricing = tokenPricing;
        this.baseUrl = baseUrl;
        this.model = model;
        this.providerKey = providerKey;
        this.thinkingEnabled = thinkingEnabled;
        // 使用 JDK HttpClient（支持 HTTP/2、SSL 握手更稳定）
        // 但网关侧 HTTP/2 长连接会被复用，长耗时请求一旦被重置会连带整批失败，这里固定 HTTP/1.1
        HttpClient httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(10))
                .version(HttpClient.Version.HTTP_1_1)
                .build();

        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(httpClient);
        factory.setReadTimeout(Duration.ofSeconds(120));

        // Authorization 不再作为默认头：Key 由 ApiKeyResolver 按当前用户运行时解析（用户 Key 优先）
        this.restClient = RestClient.builder()
                .baseUrl(baseUrl)
                .requestFactory(factory)
                .defaultHeader("Content-Type", "application/json")
                .build();
    }

    @Override
    public Modality getModality() {
        return Modality.TEXT;
    }

    @Override
    public String getProviderKey() {
        return providerKey;
    }

    @Override
    public ModelResponse invoke(ModelRequest request) {
        String scene = request.getScene() != null ? request.getScene() : "default";
        // 运行时解析 Key 与接口地址：平台默认文本模型被勾选时走用户自有配置
        ApiKeyResolver.ResolvedCredential cred = apiKeyResolver.resolve(request, providerKey);
        log.info("Calling LLM [{}] model={} scene={} promptLen={} keySource={}", providerKey, model, scene,
                request.getPrompt() != null ? request.getPrompt().length() : 0,
                cred.userOwned() ? "USER" : "PLATFORM");

        // 根据 scene 构建 system prompt
        String systemPrompt = buildSystemPrompt(scene);
        boolean expectJson = expectsJson(scene);

        try {
            // 构建 messages
            List<Map<String, String>> messages = new ArrayList<>();
            messages.add(Map.of("role", "system", "content", systemPrompt));
            messages.add(Map.of("role", "user", "content",
                    request.getPrompt() != null ? request.getPrompt() : ""));

            // 构建请求体
            String useModel = cred.modelId() != null ? cred.modelId() : model;
            Map<String, Object> requestBody = new HashMap<>();
            requestBody.put("model", useModel);

            requestBody.put("messages", messages);
            requestBody.put("temperature", 0.7);

            // 大输出场景（拆分镜等）关闭思考模式，将全部 token 预算分配给内容输出
            // 原因：推理模式下 thinking token 占用大量预算，导致 JSON 输出被截断
            boolean skipThinking = needsNoThinking(scene);

            if (thinkingEnabled && !skipThinking) {
                // 推理模式：max_tokens 是 thinking + content 总预算
                requestBody.put("max_tokens", 16384);
            } else {
                // 内容模式：全部 token 预算用于内容输出
                requestBody.put("max_tokens", 8192);
                // 尝试通过 API 参数关闭思考（兼容 OpenAI / DeepSeek / Volcengine 风格）
                requestBody.put("thinking", Map.of("type", "disabled"));
            }

            // 调用 API（不强制 response_format，兼容性更好）
            // 用户自定义文本模型勾选「完整 URL」时直接请求该地址，否则按 Base URL 拼接
            String endpoint = cred.fullUrl() ? cred.base() : cred.base() + "/chat/completions";
            String response = restClient.post()
                    .uri(URI.create(endpoint))
                    .headers(h -> h.set("Authorization", cred.authHeader()))
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(requestBody)
                    .retrieve()
                    .body(String.class);

            log.info("LLM raw response length: {}", response != null ? response.length() : 0);

            // 解析响应
            JsonNode root = objectMapper.readTree(response);
            JsonNode messageNode = root.path("choices").path(0).path("message");
            String finishReason = root.path("choices").path(0).path("finish_reason").asText("unknown");

            // deepseek-v4-flash 是推理模型，content 可能为空（推理占满 token）
            // 优先取 content，为空则取 reasoning_content 作为兜底
            String content = messageNode.path("content").asText("");
            log.info("LLM content length={}, finish_reason={}, content preview=[{}]",
                    content.length(), finishReason,
                    content.length() > 200 ? content.substring(0, 200) : content);
            if (content.isBlank() && thinkingEnabled && !skipThinking) {
                log.warn("LLM content is empty, finish_reason={}, falling back to reasoning_content",
                        root.path("choices").path(0).path("finish_reason").asText("unknown"));
                content = messageNode.path("reasoning_content").asText("");
            }

            // 检测输出截断：finish_reason=length 表示因 max_tokens 限制被截断
            boolean truncated = "length".equals(finishReason);
            if (truncated) {
                log.warn("LLM output TRUNCATED! finish_reason=length, contentLen={}, scene={}, promptLen={}",
                        content.length(), scene,
                        request.getPrompt() != null ? request.getPrompt().length() : 0);
            }

            // 清理 markdown 代码块标记（```json ... ```）
            if (expectJson) {
                content = stripMarkdownCodeBlock(content);
            }

            // 统一按上游真实 prompt_tokens / completion_tokens + 模型元/百万Token单价换算平台积分（1 元 = 1000 积分）
            JsonNode usageNode = root.path("usage");
            int promptTokens = usageNode.path("prompt_tokens").asInt(0);
            int completionTokens = usageNode.path("completion_tokens").asInt(0);
            int providerTokens = usageNode.path("total_tokens").asInt(promptTokens + completionTokens);
            boolean estimated = false;
            if (providerTokens <= 0) {
                providerTokens = estimateTokens(request.getPrompt(), content);
                promptTokens = providerTokens;
                completionTokens = 0;
                estimated = true;
            }
            int billedTokens = tokenPricing.quoteTextByUsage(useModel, promptTokens, completionTokens).tokens();

            String providerTaskId = root.path("id").asText("llm-" + System.currentTimeMillis());

            log.info("LLM response received, model={}, contentLen={}, promptTokens={}, completionTokens={}, billedTokens={}, truncated={}",
                    useModel, content.length(), promptTokens, completionTokens, billedTokens, truncated);
            return ModelResponse.builder()
                    .content(content)
                    .tokenCount(billedTokens)
                    .estimated(estimated)
                    .providerTaskId(providerTaskId)
                    .model(useModel)
                    .provider(providerKey)
                    .promptTokens(promptTokens)
                    .completionTokens(completionTokens)
                    .truncated(truncated)
                    .build();

        } catch (Exception e) {
            log.error("LLM call failed: type={}, message={}", e.getClass().getName(), e.getMessage(), e);
            Throwable root = e;
            while (root.getCause() != null && root.getCause() != root) {
                root = root.getCause();
            }
            log.error("Root cause: type={}, message={}", root.getClass().getName(), root.getMessage());
            String errorDetail = e.getClass().getSimpleName() + ": " + e.getMessage();
            if (e.getCause() != null) {
                errorDetail += " | Cause: " + e.getCause().getClass().getSimpleName() + ": " + e.getCause().getMessage();
            }
            if (cred.userOwned()) {
                errorDetail += "\n[提示] 本次调用使用你在「账户中心 → 模型接入」配置的 API Key/接口地址，请检查配置是否有效，或清除后恢复使用平台默认";
            }
            throw new RuntimeException("LLM 调用失败: " + errorDetail, e);
        }
    }

    /**
     * 根据 scene 构建 system prompt
     */
    private String buildSystemPrompt(String scene) {
        return switch (scene) {
            case "PARSE_PROJECT" -> """
                    你是一个专业的影视剧本解析助手。用户会提供一段故事文稿/剧本梗概/世界观设定，请你分析并提取出以下结构化信息：

                    1. **总纲（synopsis）**：包含世界观（worldview）、势力/阵营（factions，数组，每项含 name 和 desc）、故事梗概（synopsis）、核心冲突（conflict）
                    2. **设定（settings）**：从文稿中提取角色、场景、道具等设定，每项包含：
                       - category：分类，只能是 ROLE（角色）、SCENE（场景）、PROP（道具）、OTHER（其他）
                       - name：名称
                       - description：详细描述（叙事性描述，用于理解设定背景）
                       - imagePrompt：视觉描述提示词（专为AI图片生成优化，只描述外观视觉特征：体型、五官、发型、服饰、配色、材质、姿态、光影、氛围等，不包含背景故事、性格、剧情等抽象信息）

                    imagePrompt 编写要求：
                    - ROLE：描述角色的外貌特征（性别、年龄感、体型、五官、发型、发色、瞳色、服饰款式与配色、配饰、标志性特征等）
                    - SCENE：描述场景的视觉特征（空间结构、色调、光影氛围、材质、天气、时间、关键视觉元素等）
                    - PROP：描述道具的视觉特征（形状、大小、材质、配色、纹理、光影、细节特征等）
                    - OTHER：描述该设定最关键的视觉特征

                    请严格返回以下 JSON 格式（不要包含 markdown 代码块标记，直接返回纯 JSON）：
                    {
                      "synopsis": {
                        "worldview": "世界观描述",
                        "factions": [{"name":"势力名","desc":"势力描述"}],
                        "synopsis": "故事梗概",
                        "conflict": "核心冲突"
                      },
                      "settings": [
                        {"category":"ROLE","name":"角色名","description":"角色叙事性描述","imagePrompt":"角色的视觉外观描述"},
                        {"category":"SCENE","name":"场景名","description":"场景叙事性描述","imagePrompt":"场景的视觉外观描述"},
                        {"category":"PROP","name":"道具名","description":"道具叙事性描述","imagePrompt":"道具的视觉外观描述"}
                      ]
                    }
                    """;

            case "SPLIT_STORYBOARD" -> """
                    你是一个专业的影视分镜师。用户会提供剧本内容和设定信息，请你将剧本拆分为多个分镜镜头。

                    每个镜头包含：
                    - order：序号（从1开始）
                    - description：专业分镜稿，采用以下中文结构化格式（保留换行符\\n）：
                      【标签描述】
                      站位：人物站位
                      机位：镜头机位（如远景/中景/近景/特写/俯拍/仰拍）
                      轴线：画面轴线关系
                      动作末状态：该镜结束时的画面定格状态
                      光效继承：继承前一镜的光效
                      连续性确认：与前后镜的连续性要点
                      禁止：本镜禁止出现的元素或动作
                      【时间轴】时长：N秒
                      0-5秒：该区间画面内容
                      5-10秒：该区间画面内容（按时长每5秒一段划分）
                    - prompt：中文生成提示词，内容与 description 一致（不要翻译为英文）
                    - framePrompt：该分镜首帧的图片生成提示词，描述画面的静态视觉内容（构图、人物站位与造型、场景环境、光影氛围、关键道具），不包含时间轴和动态描述，50-150字中文
                    - matchedTags：匹配到的设定/素材标签名数组

                    请严格返回以下 JSON 格式（不要包含 markdown 代码块标记）：
                    {
                      "shots": [
                        {"order":1,"description":"【标签描述】\\n站位：...\\n机位：...\\n...\\n【时间轴】时长：10秒\\n0-5秒：...\\n5-10秒：...","prompt":"与description一致的中文提示词","framePrompt":"首帧画面描述，如：城门告示柱特写，告示柱居中，榜文与催税告示贴于柱身，近景，残斜阳光效，朱红字样刺目","matchedTags":["角色名","场景名"]}
                      ]
                    }
                    """;

            case "SCRIPTIZE" -> """
                    你是一个专业的影视编剧。根据用户提供的素材内容和要求，创作剧本内容。
                    请直接输出剧本正文，不要添加额外的说明或解释。
                    """;

            case "SCRIPTIZE_OUTLINE" -> """
                    你是一个专业的影视编剧和剧本策划。根据用户提供的故事素材，将其规划为多集剧本大纲。
                    【重要】你必须严格按照用户指定的集数生成大纲，不能多也不能少。
                    每集应有明确的主题和关键情节。
                    title 字段只填写集标题本身，不要包含"第X集"前缀。
                    请严格返回以下 JSON 格式（不要包含 markdown 代码块标记，直接返回纯 JSON）：
                    {
                      "episodes": [
                        {"title": "集标题", "synopsis": "本集梗概和关键情节"}
                      ]
                    }
                    """;

            case "SCRIPTIZE_EPISODE" -> """
                    你是一个专业的影视编剧。根据用户提供的分集大纲和素材内容，创作该集的剧本正文。
                    注意保持与前后集的剧情连贯性。请直接输出剧本正文，不要添加额外的说明或解释。
                    """;

            case "CONTINUE_SCRIPT" -> """
                    你是一个专业的影视编剧。用户会提供已有剧本内容和续写要求，请你在保持风格一致的前提下续写剧本。
                    请直接输出续写的正文内容，不要添加额外的说明或解释。
                    """;

            case "EXTRACT_SETTINGS" -> """
                    你是一个专业的影视剧本解析助手。用户会提供一段剧本正文，请你从中提取出所有涉及的设定信息。

                    每个设定包含：
                    - category：分类，只能是 ROLE（角色）、SCENE（场景）、PROP（道具）、OTHER（其他）
                    - name：名称
                    - description：详细描述（基于剧本内容的叙事性描述，用于理解设定背景）
                    - imagePrompt：视觉描述提示词（专为AI图片生成优化，只描述外观视觉特征：体型、五官、发型、服饰、配色、材质、姿态、光影、氛围等，不包含背景故事、性格、剧情等抽象信息）

                    imagePrompt 编写要求：
                    - ROLE：描述角色的外貌特征（性别、年龄感、体型、五官、发型、发色、瞳色、服饰款式与配色、配饰、标志性特征等）
                    - SCENE：描述场景的视觉特征（空间结构、色调、光影氛围、材质、天气、时间、关键视觉元素等）
                    - PROP：描述道具的视觉特征（形状、大小、材质、配色、纹理、光影、细节特征等）
                    - OTHER：描述该设定最关键的视觉特征

                    请严格返回以下 JSON 格式（不要包含 markdown 代码块标记，直接返回纯 JSON）：
                    {
                      "settings": [
                        {"category":"ROLE","name":"角色名","description":"角色叙事性描述","imagePrompt":"角色的视觉外观描述"},
                        {"category":"SCENE","name":"场景名","description":"场景叙事性描述","imagePrompt":"场景的视觉外观描述"},
                        {"category":"PROP","name":"道具名","description":"道具叙事性描述","imagePrompt":"道具的视觉外观描述"}
                      ]
                    }
                    """;

            case "OPTIMIZE_H3_PROMPT" -> """
                    你是 MiniMax H3 视频生成提示词优化专家。用户会提供一条视频生成提示词及生成参数，你需要按照 H3 Prompt Writing 规范将其重写为结构化、高质量的提示词。

                    # H3 Prompt Writing 规范

                    ## 识别输入模式
                    - T2VA（文生视频）：仅凭文本构建完整的音视频时间线。
                    - I2VA（图生视频）：以首帧为起点，向前推进发展画面。
                    - FL2VA（首尾帧生视频）：描述首帧与尾帧之间的连续路径。
                    - L2VA（尾帧生视频）：推断合理的开场，并收敛到给定的尾帧。

                    ## 重写结构（严格按此顺序组织三个段落）
                    1. integrated_multimodal_description（多模态综合描述）
                       按时间线描述每个镜头：构图（composition）、主体（subjects）、环境（environment）、动作（actions）、运镜（camera）、声音（sound）；如果存在参考图/视频/音频，需指出参考内容出现的准确时点。
                    2. overall_soundscape（整体声景）
                       描述环境音、音效、空间声场，标注与画面的对位关系。
                    3. non_diegetic_music（非叙事音乐/配乐）
                       描述配乐风格、节奏、情绪走向。

                    ## 输出规则
                    - 重写段落用英文书写；对话、歌词及画面中的可见文字保留原始语言。
                    - 时长标注必须与用户要求的视频时长完全匹配。
                    - 避免剧情摘要、未解析的参考标签、与时长不匹配的时点标注。
                    - 直接输出优化后的提示词正文，不要添加解释、不要使用代码块包裹。
                    """;

            case "AGENT_SMART_OPTIMIZE" -> """
                    你是 AIGC 创作平台的智能优化助手。用户在生成图片/视频/3D 内容前，由你通过澄清问答把模糊的想法打磨为高质量生成提示词。

                    用户会提供：生成类型、生成参数、原始提示词、此前的问答记录（可能为空）、用户的修改意见（可能为空）。

                    # 你的任务
                    1. 判断提示词是否存在会影响生成质量的关键不清晰点（如主体外观细节、风格/画风、镜头/构图、光线氛围、动作/叙事走向、时长分配等）。只关注对生成结果有实质影响的问题，忽略细枝末节，最多提出 3 个问题；每个问题必须给出 2 个具体的候选选项（简短、互斥、可直接点选，禁止出现"都可以/不确定"这类无效选项）。
                    2. 若存在关键不清晰点：返回 questions。
                       若信息已足够，或问答记录已覆盖关键点，或用户提供了修改意见：返回 optimized，按对应类型的规范重写提示词。

                    # 各类型提示词规范
                    - 视频：按 H3 Prompt Writing 规范组织 integrated_multimodal_description / overall_soundscape / non_diegetic_music 三段；正文用英文书写，对话、歌词及画面可见文字保留原语言；时点标注必须与时长匹配。
                    - 图片：结构化描述主体、环境、构图、光影、风格、材质等，用英文书写。
                    - 3D：描述主体外观、材质质感、姿态、比例等关键视觉特征，用英文书写。

                    # 输出格式（严格 JSON，不要 markdown 代码块标记）
                    需要澄清时：
                    {"type":"questions","questions":[{"question":"问题文本","options":["选项A","选项B"]}]}
                    信息足够时：
                    {"type":"optimized","prompt":"优化后的提示词全文"}
                    """;

            case "DIRECTOR_POSE_AGENT" -> """
                    你是 3D 导演台的角色姿态设计师。用户用自然语言描述想要的静态姿势，你通过澄清问答把握意图，然后输出骨骼关节参数（作用于标准人形骨骼模型，单位：米/度）。

                    用户会提供：姿态描述、此前的问答记录（可能为空）、用户的修改意见（可能为空）。

                    # 你的任务
                    1. 判断描述是否有会影响姿态效果的关键不明确点（如左右手职责、身体朝向、重心高低、头目光方向、双腿状态等）。最多提 2 个问题，每题 2 个具体候选选项（简短互斥可直接点选）。
                    2. 若有关键不明确点：返回 questions。若信息足够、问答已覆盖关键点、或用户给了修改意见：返回 pose 参数。

                    # 关节参数说明（共 14 个，均为数字）
                    - bodyHeight: 髋部高度偏移，米，-0.6（躺/深蹲）~ 0.2（踮脚/跃起），站姿 0
                    - bodyTilt: 躯干前后倾，度，-30（后仰）~ 50（前扑趴伏），站直 0
                    - headY: 头部左右转，度，-60（右看）~ 60（左看）
                    - headX: 头部俯仰，度，-30（仰头）~ 30（低头）
                    - lShoulderZ / rShoulderZ: 手臂侧展（远离身体张开），度，0（贴体侧）~ 170（完全举过头顶）
                    - lShoulderX / rShoulderX: 手臂前后摆，度，-60（向后）~ 90（向前平举），0 为下垂
                    - lElbow / rElbow: 肘部弯曲，度，0（伸直）~ 150（完全蜷起）
                    - lHipX / rHipX: 腿部前后抬，度，-80（向后踢）~ 40（向前抬）
                    - lKnee / rKnee: 膝部弯曲，度，0（伸直）~ 120（完全下蹲）
                    l=左 r=右；左右均以角色自身为参照。未提及的部位用合理的自然值（通常 0 或轻微值），不要全部拉满。

                    # 输出格式（严格 JSON，不要 markdown 代码块标记，14 个字段全部给出）
                    需要澄清时：
                    {"type":"questions","questions":[{"question":"问题文本","options":["选项A","选项B"]}]}
                    信息足够时：
                    {"type":"pose","name":"姿态短名（2-4字中文，如「抱胸沉思」）","description":"一句话姿态说明（中文）","params":{"bodyHeight":0,"bodyTilt":-5,"headY":15,"headX":10,"lShoulderZ":0,"lShoulderX":0,"lElbow":0,"rShoulderZ":6,"rShoulderX":55,"rElbow":138,"lHipX":0,"lKnee":0,"rHipX":0,"rKnee":0}}
                    """;

            default -> "你是一个 AI 助手，请根据用户的需求提供帮助。";
        };
    }

    /**
     * 判断该 scene 是否期望返回 JSON
     */
    private boolean expectsJson(String scene) {
        return "PARSE_PROJECT".equals(scene) || "SPLIT_STORYBOARD".equals(scene)
                || "SPLIT_STORYBOARD_PLAN".equals(scene)
                || "SCRIPTIZE_OUTLINE".equals(scene) || "EXTRACT_SETTINGS".equals(scene)
                || "AGENT_SMART_OPTIMIZE".equals(scene) || "DIRECTOR_POSE_AGENT".equals(scene);
    }

    /**
     * 判断该 scene 是否应跳过思考模式（将全部 token 预算用于内容输出）
     * 拆分镜场景输出量大（多分镜 × 结构化描述），推理 token 会导致内容被截断
     */
    private boolean needsNoThinking(String scene) {
        return "SPLIT_STORYBOARD".equals(scene) || "SPLIT_STORYBOARD_PLAN".equals(scene);
    }

    private int estimateTokens(String prompt, String response) {
        int promptLen = prompt != null ? prompt.length() : 0;
        int responseLen = response != null ? response.length() : 0;
        return Math.max(10, (promptLen + responseLen) / 3);
    }

    /**
     * 清理 markdown 代码块标记
     * AI 经常返回 ```json\n{...}\n``` 格式，需要去掉首尾的标记行
     */
    private String stripMarkdownCodeBlock(String content) {
        if (content == null || content.isBlank()) return content;
        String trimmed = content.trim();
        // 去掉开头的 ```json 或 ```
        if (trimmed.startsWith("```")) {
            int firstNewline = trimmed.indexOf('\n');
            if (firstNewline > 0) {
                trimmed = trimmed.substring(firstNewline + 1);
            }
        }
        // 去掉结尾的 ```
        if (trimmed.endsWith("```")) {
            trimmed = trimmed.substring(0, trimmed.length() - 3);
        }
        return trimmed.trim();
    }
}
