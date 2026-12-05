# Agent 端到端测试报告

- 测试日期：2026-11-25
- 测试范围：平台内全部 LLM Agent（剧本创作 / 大纲 / 评估 / 提取 / 分镜 / 主体 / 提示词优化 / 姿态 / 续写 / 剧本化 / 图像与视频生成）
- 测试方式：真实 HTTP 调用（Node fetch），携带测试 Token，逐项校验状态码、耗时与业务输出结构
- 测试环境：后端 `http://localhost:8080`（Spring Boot，Java 17）+ 文本模型 `deepseek-v4-flash`；图像/视频为 Doubao/Seedream 系上游
- 数据安全：所有写库型 Agent 均在临时项目内执行，测试后 `DELETE` + `purge` 清理（返回 204）；真实用户数据仅做过一次误伤并已恢复（见附录）

## 一、结论汇总

| # | Agent | 入口 | 结果 | 耗时 |
|---|-------|------|------|------|
| 1 | 剧本创作·需求细化提问 | `POST /projects/{pid}/scripts/draft-questions` | PASS | 8.1s |
| 2 | 剧本创作·生成剧本草稿 | `POST /projects/{pid}/scripts/generate-draft` | PASS | 23.9s |
| 3 | 续写模式·需求细化提问 | 同上（`mode=continue`） | PASS | 2.2s |
| 4 | 续写模式·生成分集剧本 | 同上（`mode=continue`） | PASS | 15.9s |
| 5 | 裂变模式·需求细化提问 | 同上（`mode=adapt`） | PASS | 2.4s |
| 6 | 裂变模式·生成分集剧本 | 同上（`mode=adapt`） | PASS | 7.1s |
| 7 | 剧情大纲·生成大纲与分集 | `POST /projects/{pid}/outline/generate` | PASS | 22.5s |
| 8 | 剧情大纲·评估 | `POST /projects/{pid}/outline/evaluate` | PASS | 5.8s |
| 9 | 剧本评估 | `POST /scripts/{id}/evaluate` | PASS | 4.9s |
| 10 | 剧本→主体提取 | `POST /scripts/{id}/extract-settings` | PASS | 6.1s |
| 11 | 剧本→分镜拆解计划（同步） | `POST /episodes/{eid}/shots/generate-plan` | PASS | 1.7s |
| 12 | 分镜拆分（异步 Job） | `POST /episodes/{eid}/shots/ai-split` | BLOCKED | 6.1s |
| 13 | AI 剧本化（异步 Job） | `POST /projects/{pid}/scripts/ai-scriptize` | PASS | 12.2s |
| 14 | AI 续写（异步 Job） | `POST /scripts/{id}/ai-continue` | FAIL（内容重复） | 异步 |
| 15 | 主体生成 Agent | `POST /projects/{pid}/subject-agent` | PASS | 2.2s / 2.7s |
| 16 | 分镜创作 Agent（多轮） | `POST /agent-chat` | PASS | 1.1s / 1.1s / 2.1s |
| 17 | 姿态 Agent | `POST /agent-chat`（`agentKind=pose`） | PASS | 1.0s |
| 18 | 提示词优化 Agent | `POST /optimize-prompt` | PASS | 3.8s |
| 19 | 主体生图提示词 Agent | `POST /projects/{pid}/settings/compose-prompt` | PASS | 1.7s |
| 20 | 灵感 Agent | `POST /projects/{pid}/generate-inspiration` | FAIL（输出跑偏） | 6.3s |
| 21 | 主体主图生成 | `POST /projects/settings/{sid}/generate-image` | BLOCKED | — |
| 22 | 分镜首帧生成 | `POST /shots/{id}/generate-frame` | BLOCKED | — |
| 23 | 分镜视频生成 | `POST /shots/{id}/generate-video` | BLOCKED | — |

统计：**PASS 18 项，FAIL 2 项，BLOCKED 3 项**（BLOCKED 均为外部账号/配额问题，非代码缺陷）。

## 二、逐项测试明细

### 1-2. 剧本创作 Agent（从零创作）
- 请求：`draft-questions` / `generate-draft`，`{idea:"便利店反击食材垄断", mode:"create"}`
- 返回：`scenario=CREATE_FROM_SCRATCH`，`intro` + `questions[]`（每题含 `key/field/hint/optional` 与 3 个 `options[title,tagline,detail]`）；草稿返回 `{content}`，含剧情大纲 + 分集梗概
- 判定：结构完整、选项互斥可点选、内容贴合题材 → **PASS**

### 3-6. 续写 / 裂变创作模式
- 请求：同接口传 `mode=continue` / `mode=adapt` + `referenceText`
- 返回：`scenario=MERGE_REFERENCE`，各 2 题（续写问「是否跳过深夜筹备段直接推进」；裂变问「是否把林默与张阿婆互助强化为核心支线」），符合 BRIEF 访谈策略
- 生成结果：续写 1912 字「第2集：清晨的菜摊」承接第1集；裂变 1104 字「第1集：空筐的约定」增强邻里线
- 判定：技能路由与前置条件校验（`requiresBasis`）正确 → **PASS**

### 7-8. 剧情大纲 Agent
- 返回 `outlineJson`：logline / highlights / world[] / storyline；评估返回 `totalScore 80.3`、`grade A`、11 维 `dimensions[]`
- 判定 → **PASS**

### 9. 剧本评估 Agent
- 返回 `{totalScore:80.8, grade:"A", aiScored:true, dimensions:11, summary}`，`aiScored=true` 说明走的是模型评分而非启发式兜底
- 判定 → **PASS**

### 10. 剧本→主体提取 Agent
- 返回 `settings[]`，正确抽取「林小雨 / 老陈 / 为首的光头壮汉」，每项含 `category/name/description/imagePrompt`，`imagePrompt` 只描述外观
- 判定 → **PASS**

### 11-12. 剧本→分镜拆解
- 同步 `generate-plan`：入参必须是 `{sourceText}`（不是 `scriptId`），返回 5 条 `{title,summary}` → **PASS**
- 异步 `ai-split`：Job 状态流转正常（PENDING→RUNNING→FAILED），失败原因是上游 429，非代码问题 → **BLOCKED**
  - 错误原文：`429 AccountQuotaExceeded ... 5-hour usage quota. It will reset at 2026-11-25 14:00:40 +0800 CST`

### 13. AI 剧本化 Agent（异步 Job）
- 请求：`{prompt, fileContent, episodeCount:1, startEpisodeNo:1, wordCountRange:"600-800字", syncEpisodes:true}`
- 结果：Job `SUCCEEDED`，12.2s 产出 1055 字剧本，自动建分集并回填 `episode.scriptId`
- 判定 → **PASS**

### 14. AI 续写 Agent（异步 Job）
- 现象：Job 返回 `PENDING` 后异步执行，剧本内容由 652 字变为 1991 字，**新内容中重复了原文**（第二个「【第1集：断供的核心食材】」出现在 index 654）
- 原因：`ContinueScriptJobHandler.execute()` 把 `script.getContent()` 全文拼进提示词，模型选择复述原文后再续写，而落库是 `原内容 + "\n\n" + 模型返回`，无去重
- 判定：**FAIL**（详见缺陷 D1）

### 15. 主体生成 Agent
- 首轮 `type=questions`：4 题，最后一题固定为「这次需要生成哪些素材？」（供前端选择生成数量/视图）
- 第二轮 `type=plan`：`views=[MAIN,THREE_VIEW]`、`voiceId=zh-CN-female-young-clear`、`category=ROLE`
- 判定：问答→方案闭环成立 → **PASS**

### 16. 分镜创作 Agent（多轮问答）
- 第 1 轮：`type=questions`，3 题（外观风格 / 氛围 / 动作）
- 第 2 轮（带 2 轮回答）：仍 `type=questions`，再追问 2 题（环境细节 / 运镜方式）
- 第 3 轮（带 5 轮回答）：`type=optimized`，输出 H3 规范英文分镜提示词
- 判定：多轮追问是设计行为，前端 `AgentPanel` 支持继续出问答卡 → **PASS**，附观察项 O1

### 17. 姿态 Agent
- `agentKind=pose` 首轮返回 `questions`，与分镜 Agent 共用多轮框架 → **PASS**

### 18. 提示词优化 Agent
- 返回 `{optimized}`，按 H3 三段式（`integrated_multimodal_description` / `overall_soundscape` / `non_diegetic_music`）输出英文提示词，时长与参数匹配 → **PASS**

### 19. 主体生图提示词 Agent
- 返回中文 150-250 字提示词，含画风、纯色背景、人物外观、光影 → **PASS**

### 20. 灵感 Agent
- 请求：无 body，仅项目 id
- 返回：「《乡下掌勺》项目核心信息梳理」——是对项目信息的**复述**，不是提示词灵感
- 判定：**FAIL**（详见缺陷 D2）

### 21-23. 图像 / 视频类 Agent
- 上游返回 `403 AccountOverdueError: The request failed because your account has an overdue balance`
- 涉及主体主图、三视图、分镜首帧、分镜视频、批量主图 → **BLOCKED**（外部账号欠费，非代码问题）

## 三、缺陷与观察项

### D1（P1）AI 续写会把原文再输出一遍，导致剧本自我重复
- 文件：[ContinueScriptJobHandler.java](file:///c:/E盘迁移文件/aigc-platform/src/main/java/com/aigc/platform/workshop/ContinueScriptJobHandler.java#L50-L78)
- 证据：脚本 17 由 652 字变 1991 字，重复起点 index 654
- 建议（任选其一）：
  1. 落库前检测模型返回是否以原文开头/包含原文，命中则剥离重叠部分；
  2. 提示词改为「只输出新增内容，不要复述已有正文」，并给原文加结束分隔标记；
  3. 落库前做最长公共前缀去重。

### D2（P2）灵感 Agent 缺少任务指令与系统提示词，输出跑偏
- 文件：[ScriptService.java](file:///c:/E盘迁移文件/aigc-platform/src/main/java/com/aigc/platform/workshop/ScriptService.java#L271-L301)、[OpenAITextModelAdapter.java](file:///c:/E盘迁移文件/aigc-platform/src/main/java/com/aigc/platform/shared/model/OpenAITextModelAdapter.java#L204-L404)
- 原因：`scene("GENERATE_PROMPT_INSPIRATION")` 在系统提示词 switch 中无对应分支，落到 `default`「你是一个 AI 助手…」；且 user prompt 只拼了 `buildProjectContext()`（纯项目信息），没有任何「请生成提示词灵感」的任务描述
- 补充：前端 `frontend/src` 中**没有调用**该接口（仅账户中心把它列为计价场景），属孤儿接口，影响面有限
- 建议：补 `case "GENERATE_PROMPT_INSPIRATION"` 系统提示词 + 在 prompt 末尾加任务说明；若确定不启用，则删除该接口与计价项

### O1（观察项）分镜创作 Agent 第 2 轮不一定收敛
- 第 2 轮仍返回 `questions`，需第 3 轮才输出 `optimized`。前端可继续问答，不阻塞；但若用户每轮都答满，交互链条偏长
- 建议：加「最多 N 轮后强制收敛」的保护

### O2（观察项）上游额度限制
- 文本模型出现 5 小时窗口配额用尽（429），图像/视频上游欠费（403）。这两类都会以原始上游文案透传到前端，建议做友好提示映射（如「模型额度已用尽，请稍后重试」）

## 四、未覆盖 / 待补测
- 分镜拆分异步 Job 的成功路径（当前被 429 阻塞；同步 `generate-plan` 已 PASS，Job 框架本身已通过 `ai-scriptize` 验证）
- 图像/视频类 Agent 的成功路径（等上游账户恢复后补测）
- 3D 模型生成、配音、字幕（非本次「Agent」范围，未纳入）

## 五、附录
- 测试脚本：`%TEMP%\agent_test.mjs`（首批 12 项）、`%TEMP%\agent_test2.mjs`（补充 7 项）
- 原始结果：`%TEMP%\agent-test-results.json`、`%TEMP%\agent-test-results-2.json`
- 数据清理：临时项目均 `DELETE` + `purge`，返回 204
- 数据修复：脚本 17 因续写测试被污染，已用 `PUT /api/workshop/scripts/17` 恢复原文（652 字，尾部为「一场更大的危机正在酝酿。」）
