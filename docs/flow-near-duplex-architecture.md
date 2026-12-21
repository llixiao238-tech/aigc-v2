# Flow 接近全双工语音画布架构（v2）

> 本文档整理了当前业界主流开源实时语音 / 类 Skydive 智能体方案的核心原理与取舍，并记录最终落地在 **Flow 语音画布引擎 v2** 中的 6 层架构、延迟预算与复杂边界处理策略。

---

## 一、开源方案调研与取长补短矩阵

| 开源项目 / 范式 | 核心机制 | 适配我们画布的部分（**采纳**） | 不适配 / 明确舍弃的部分（**舍弃**） |
| --- | --- | --- | --- |
| **LiveKit Agents** | **Preemptive Generation（投机预推）** + `TurnDetector` + 失效状态校验 | 检测到 **220ms 本地短停顿**且语义像完整指令时，**后台抢跑发起流式 LLM 推理并缓存工具帧**；ASR `completed` 定稿若高相似命中（`>= 0.88` 且数字/否定词一致），**0 等待直接提交执行**；不匹配则立刻丢弃并重发。 | 舍弃云端托管 TurnDetector 服务与 `preemptive_tts`（我们零 TTS，无合成浪费；纯画布操作在定稿确认前只缓存在内存，零误改画布风险）。 |
| **Pipecat + Smart Turn v3** | 快声学 VAD + **语义轮次判断（EOU）** + 异步任务帧级取消 | 服务端 `server_vad` 压回 **450ms**；前端内置 **`< 1ms` 中文语义 EOU 分类器**（`FILLER` / `L0_EXACT` / `TRAILING_INCOMPLETE` / `COMPLETE_ACTIONABLE`），**只对真正没说完的悬垂子句做 450ms 微缓冲**，短令与完整指令零额外等待。 | 舍弃本地重型 ONNX Whisper-tiny 推理服务部署（Web 单仓无需额外部署 Python 推理进程，结合 DashScope `text`/`stash` 流式前缀与确定性 EOU 已足够覆盖画布指令）。 |
| **Freefall / SeedDive / Spacedive**（类 Skydive） | **逐行流式执行（Line-by-Line Streaming）** + 快慢脑分工 + 代码级安全闸门 | ① **端到端 SSE 逐工具流式下发**（`POST /api/flow/projects/{pid}/route/stream`），大模型吐完第 1 个工具 JSON 立刻落画布，不等整句结束；<br>② **符号引用链**（`$LAST_CREATED` / `$ACTIVE_DRAFT` / `$HOVERED`）串联多步动作；<br>③ **代码强制安全闸门**（`canvas_prepare_run` / `canvas_delete_nodes` 只高亮确认，绝不静默扣费/删除）。 | **坚决舍弃屏幕视频流 + VLM 视觉定位回路**。我们直接掌握结构化 Canvas Store 与统一项目记忆，确定性、速度与成本均远优于截屏-VLM 回合制。 |
| **TEN Framework & xiaozhi-esp32** | **DAG 帧级打断冲洗** + 端侧 DSP 前处理（AEC/降噪/抗丢字） | ① **`turnEpoch` 世代号硬打断状态机**：开口/新指令/Esc 立即自增世代号并中止上游 SSE + HTTP 流，杜绝迟到结果脏覆盖；<br>② **300ms Pre-Roll 环形缓冲**（开口不吞首字）；<br>③ **自适应噪声底噪 + 双阈值滞后门控**；<br>④ **PTT 待发音频队列 + 自由麦断线指数退避重连**。 | 舍弃硬件 ESP32 AEC 芯片与 RTC 音频路由（浏览器 `getUserMedia` 已自带回声消除，且我们无 TTS 播报回环）。 |
| **Moshi / Qwen-Omni**（原生全双工音频） | 多流神经音频编解码，端到端 `audio-in → audio-out` | 借鉴其“**用户边说、系统边感知反馈**”的心理延迟消除理念——改为**视觉全双工反馈**（说话中实时 `stable` + 半透明 `stash` 转写、`⚡ 预推` 状态灯、节点 `续接中` 高亮、`L0` 瞬时骨架节点、逐步执行胶囊）。 | 舍弃原生音视频端到端大模型做主控：严格多参数 JSON Tool Calling 精度不如快文本模型，且成本更高、无法直接复用统一的 CLI/MCP 契约。 |

---

## 二、Flow 引擎 v2：6 层接近全双工架构

```mermaid
flowchart TD
    Mic["1. 音频前处理层 (flowAudioEngine.ts)<br/>300ms Pre-Roll 缓冲 · 自适应底噪 · 滞后门控<br/>220ms 本地停顿探测 · 断线重连 · 热词 corpus"]
    Asr["2. 流式 ASR 代理层 (FlowAsrProxyHandler)<br/>qwen3-asr-flash-realtime · server_vad 450ms<br/>分离 stable(text) 与 stash · 领域热词增强"]
    Coord["3. 近全双工协调器 (flowDuplexCoordinator.ts)<br/>turnEpoch 世代号 · 中文语义 EOU 分类<br/>LiveKit 投机预推 · 在途 Cancel-and-Merge · 8s Active Draft 锚点"]
    L0["4. L0 瞬时确定性轨 (< 20ms, 零 LLM)<br/>标记起音回溯 · 视图/撤销/消歧/确认<br/>瞬时骨架节点 · 活跃草稿改参/撤回"]
    L1["5. L1 极速流式快轨 (FlowFastRouterService)<br/>100% 静态 System Prompt (KV 前缀缓存)<br/>逐工具 SSE 流式下发 (/route/stream) · 15+1 CLI/MCP 工具"]
    Canvas["6. 画布事务执行与视觉反馈 (flowToolExecutor.ts)<br/>$LAST_CREATED / $ACTIVE_DRAFT / $HOVERED<br/>单句多工具合并为 1 条 Undo · 续接草稿自动并入同一 Undo"]

    Mic --> Asr --> Coord
    Coord -->|"L0 命中 / 瞬时骨架 / 改参"| L0 --> Canvas
    Coord -->|"220ms 预推 / 定稿流式"| L1 -->|"event: tool_call (逐条即时执行)"| Canvas
```

### 核心延迟预算（热态，百炼直连 `qwen-flash`）

| 路径 | 典型体感延迟（说完 → 画布动） | 关键技术 |
| --- | --- | --- |
| **L0 起音打点（`"标记"`）** | `interim` 阶段即时落点，按 `t_onset` 回溯 | `flowL0Rules.ts` |
| **L0 短令 / 瞬时骨架 / 改参** | **ASR 尾 ~300–450ms** + 本地 **`< 15ms`**（文字直测 `< 5ms`） | `server_vad 450ms` + 零 LLM 直执行 |
| **L1 投机预推命中** | **相对定稿几乎 0～200ms**（省掉 **~300–650ms**） | `220ms` 本地停顿抢跑流式 LLM，定稿匹配即冲刷 |
| **L1 常规流式多步** | **首工具 ~500–750ms**（TTFT 受益于静态 System KV 前缀缓存） | 逐工具 JSON 完整即发射，边想边建边连线 |

---

## 三、复杂边界场景处理矩阵

| 复杂场景 | 引擎 v2 处理机制 | 用户看到的体验 |
| --- | --- | --- |
| **“帮我生成一个图像节点……（停 1.2s）……要做圣诞树”** | ① 第 1 句命中 **L0 瞬时骨架**，`< 15ms` 创建节点并挂 **8s `activeDraft` 锚点**（Undo 栈深度记录）；<br>② 节点显示 **`续接中`** 呼吸角标；<br>③ 第 2 句带着 `active_draft` 锚点调快轨，模型原地 `canvas_update_node_params` 且 **合并进同一条 Undo**。 | 先秒出一个空节点等你补充，接着提示词精准填进**同一个节点**，绝不新建第 2 个，按一次 `撤销` 整句还原。 |
| **说完前半句，LLM 还在飞行中用户又继续补充** | `inFlightLive` 触发 **Cancel-and-Merge**：中止旧 SSE/HTTP 流（世代号作废），将未发生画布变更的前半句与新句拼成完整句子重发一次。 | 不重复建节点、不白等旧结果、不被脏覆盖。 |
| **一句复合指令（建图节点 + 写提示词 + 接视频节点 + 编组）** | `/route/stream` 按完整工具 JSON 逐个发射 `event: tool_call`，配合 `$LAST_CREATED` 动态解析上一个刚创建节点的真实 ID，全部裹进 **1 条事务 Undo**。 | 肉眼可见“先出图节点 → 再接视频节点 → 自动编组聚焦”的流式跟手效果，一次 `撤销` 全部回退。 |
| **多轮代词与口语反悔（“它改成竖屏” / “不对，换成赛博朋克雨夜”）** | 前端维护最近 6 轮 `sessionTurns`（含 `createdNodeIds` / `affectedNodeIds` / `clarifyCandidates`）随请求送入动态 `user` 消息；纯改画幅/时长/分辨率甚至直接命中 **L0-patch**。 | 无需重复指代节点，说“竖屏”“不对换成…”都能准确落到刚才那个目标。 |
| **语气词 / 咳嗽 / 悬垂半句（“嗯……” / “帮我把那个…”）** | `isFillerOnly` 直接过滤零请求；`TRAILING_INCOMPLETE` 在自由麦下仅追加 **450ms** 微缓冲，不拖慢正常完整短令。 | 不误触发空白指令，也不会每句话都傻等 1.5 秒。 |
| **嘈杂教室 / 首字吞音 / 闲置断线** | 自适应底噪 + 双阈值滞后门控；300ms Pre-Roll 环回缓冲；自由麦断线自动指数退避重连；PTT 握手期间暂存待发音频块。 | 开口第一字不丢，环境噪音不易误唤醒，长时间停顿后继续说话自动恢复。 |
| **高风险扣费运行 / 删除** | 代码级强制只走 `canvas_prepare_run`（青绿脉冲 + 预估积分）和 `canvas_delete_nodes`（红虚线预览），必须口头/按键确认。 | 无论 `OK / 默契 / 导演` 哪种模式，绝不静默扣费或误删节点。 |
| **主控链路零 VLM 承诺** | 所有定位、编组、拉取正式素材、消歧全基于统一项目记忆（`WorkspaceNode` + 画布快照）；`toolbox_analyze_image_style` 仅在明确询问无标签图片风格/画面时触发。 | 快、稳、确定性高，成本可控。 |

---

## 四、统一工具契约（15 画布 + 1 工具箱 = 16 个 CLI/MCP 工具）

除原有 12+1 个工具外，v2 新增 3 个高频画布操作工具，并统一支持 `$LAST_CREATED` / `$ACTIVE_DRAFT` / `$HOVERED` 符号引用：
1. `canvas_add_material_node`（`canvas.add_material_node`）：从 `[正式素材清单]` 直接拉取素材上画布，并可选连线至目标节点指定槽位。
2. `canvas_duplicate_node`（`canvas.duplicate_node`）：基于已有节点克隆分支（可选继承上游连线、替换提示词/标题）。
3. `canvas_disconnect_nodes`（`canvas.disconnect_nodes`）：断开两个节点之间的连线。

---

## 五、Flow v3 重大升级（高理解力 + 极速瘦身 + 18/18 压测通过）

### 1. 模型升级：`qwen3.6-35b-a3b`（默认快轨）+ `qwen3.8-flash`（按需升级轨）
- 实测淘汰旧版 `qwen-flash`（2025-07）作为默认项，切换到新一代稀疏 MoE **`qwen3.6-35b-a3b`**（仅 3B 激活，关闭思考）。
- 保留 `flow_escalate_plan` 逃生舱：遇到极复杂且把握不足的指令时，服务端透明切换到 `qwen3.8-flash` 续流，客户端无感知保持单次 Undo。

### 2. 三大核心理解力突破
1. **节点中心化紧凑拓扑 + 短句柄协议（`#1/#2/g1/m12`）**：
   - 将每个节点的上游槽位（`startFrame/首帧`、`endFrame/尾帧`、`refImage/参考图`、`baseImage/底图`等真实 `toolInputs.ts` 键名）、`@引用`、可用槽位、下游出边与分组归属直接平铺在一行文本里，模型无需跨数组外键 JOIN，Input/Output Token 砍半。
2. **15 个正交创作者意图原语 + `canvas_run_steps` 流式数组解包**：
   - 用 **`canvas_rewire_input`** 替代分散的“断线+重连+换槽位+改 `@引用`”，一次搞定断旧线、自动继承原槽位、同步替换提示词 `@旧名 → @新名`，支持 `m12` 自动拉上画布，并在 2+ 上游轻度模糊时自动触发 **Soft-Commit（乐观软执行 + 一句“换另一个” `<10ms` 秒切）**。
   - **关键压测发现**：`qwen3.6-35b-a3b`、`qwen3.6-flash`、`qwen3.8-flash` 对“有顺序依赖的多步指令”都会在原生并行 `tool_calls` 上停在 `count=1`；因此新增 **`canvas_run_steps`** 宏工具，将 2+ 步动作写入 `steps` 数组一次输出，由服务端 SSE 增量扫描逐项解包为标准 `tool_call` 下发，彻底打通 3～5 步复合编排！
   - 合并 `canvas_group_manage`（`create`/`update`/`ungroup`），强化 `canvas_update_node`（支持 `prompt_replace_from/to` 局部替换与 `swap_material_id` 源节点换料保留下游线）。
3. **纯净静态 System Prompt + L0 短句柄槽位解析**：
   - 移除易诱导模型在 `content` 输出伪代码的 `fn(...)` 示例；省略空的 `[活跃草稿]`/`[近期对话]` 段落，彻底消除 `$ACTIVE_DRAFT` 误引。
   - 扩展 L0 本地确定性命令（`L0-cmd`，`<15ms`）：`选中#N`、`#1连到#2当首帧`、`#2前置连线换成#3`、`断开#1和#2`、`#1和#2编组叫X`、`复制这个节点`、`换另一个`。

### 3. 压测迭代修复记录与最终 18/18 实测成绩（`qwen3.6-35b-a3b`）
- **第 1 轮（14/18）**：捕获 3 类根因——`S02` 伪函数文本泄漏、`S14` 空草稿误用 `$ACTIVE_DRAFT`、`S11/S18` 顺序依赖多工具停在 `count=1`。
- **第 2 轮（14/18，语义 16/18）**：上线 `canvas_run_steps` 与纯净 Prompt 后，`S02/S18` 全部打通，并额外捕获 `model: "video-model"` 占位符污染与 `group/label` 别名错位，均在执行器与 Schema 层做好防御。
- **第 3 轮（16/18，语义 17/18）**：`S01–S12` 全绿、`S18` 主动先 `ungroup g1` 再新建 `"终版"` 分组；补充“整体推翻上一轮主题用 `prompt` 全量替换”规则。
- **最终第 4 轮（`18/18 PASS` + `ASR WS PASS` + 单元测试 `22/22 PASS`）**：
  - **TTFT**：avg **`744ms`** / p50 **`780ms`** / 最快 **`534ms`**（`S12`）
  - **首工具 / LLM 总耗时**：p50 **`1054ms` / `1067ms`**（单步 `S06/S08/S17` 仅 **`804–881ms`**）
  - **3 步复合 `S11`**：`1809ms`（1 轮完成新建图→接视频 6s→编组“开场”）
  - **5 步跨组 `S18`**：`2157ms`（1 轮完成换首帧→断参考图→接图像超分→拆旧组→建“终版”并聚焦）


---

## Flow Engine v4.5 架构升级与真实口语压测报告

### 核心架构突破（解决真实口语低达成率与“空嘴炮”幻觉）
1. **彻底移除画布 `AGENTS.md`（`type: 'spec'`）**：从 `workflowStore.ts`、`WorkflowCanvasView.tsx`、`FlowFastRouterService.buildMaterialIndex` 三端彻底摘除，不再霸占 `#1` 短句柄或混入 `[正式素材]`。
2. **会话内固定短句柄（Sticky `#1/#2/#3`）**：缩放、平移或移动节点不再全员重排编号，UI 与模型视野 1:1 锁定。
3. **真多轮 `tool_calls` + `tool` 消息历史**：废除纯文本摘要压缩历史（杜绝小模型通过 ICL 学会“只回文本不调工具”），以严格 OpenAI `assistant(tool_calls)` + `role="tool"` 重建多轮上下文，只沉淀有效轮次。
4. **反空嘴炮与防语法泄露修复轨**：Pass 1 缓存前 32 字并拦截过去时/现在进行时/未来承诺型空嘴炮及裸工具名泄露（如 `canvas_rewire_input`、`flow_clarify`），自动在同条 SSE 流内无缝切换 `qwen3.8-flash` 纠偏。
5. **动态工具裁剪（Dynamic Tool Scoping）**：核心工具常驻，专项工具（灵感图板、打开面板、批处理对比、分支复制、按需识图、多步宏）仅按语义/画布状态动态暴露，降低选错率与 TTFT。
6. **1 跳闭环 ReAct 执行自愈**：`bindWfInputSource` 返回真实 `boolean`，失败时输出结构化 `ERROR: ...`（附带可用槽位与模态），前端自动携带报错回炉修正 1 次（已验证视频误接 `startFrame` 自动改接 `refVideo`）。
7. **指针-语音时间轴对齐 & DAG 链路拓扑**：维护近 12s 鼠标悬停轨迹 `pointerTrail`（`近期鼠标指过:#1 → #2`）、`[工作流链路]`、`[上轮画布变更]` 与空闲槽位 `空槽:` 约束。
8. **口语噪声护盾**：前端 `correctAsrCanvasHomophones`（`<1ms` 修正 `树状节点/图样节点/手帧/阔图/口行同步/重打官/剪辑太/编租`），升级 `classifyChineseEou` 识别无动词悬垂名词短语并将合并微缓冲拉至 `850ms`，窗口失焦/切标签页自动静音自由麦。
9. **新增完整产品能力（18 工具契约）**：
   - `canvas_inspiration_board`：纯本地零积分灵感参考图墙（24 张已核验本地素材，支持 `show`/`refresh` 留图换一批加张数/`add_more`/`clear`）。
   - `canvas_open_tool`：选项 A 创建/切换/打开图像处理、视频处理（含 `open_spatial_mask` 涂抹蒙版）、音频工具及底部剪辑台（`edit.timeline`）。
   - `canvas_batch_search_replace`：跨全画布检索定位与批量替换并保留左侧 `旧版对照` 分组（1 次 Undo 回退）。
   - 智能意图运镜 `applyCameraIntent`：微调参数时若节点仍在视口内绝不乱跳视野。

### A/B 实测成绩单（26 条真实脏口语对抗用例 + 14 条真实 Store 不变量测试）
- **Suite B（真实 Zustand Store & 执行器）**：`14/14 PASS (100%)`
- **ASR WebSocket 实时握手**（`server_vad: 450ms` + `corpus.text`）：`PASS`（`session.created → session.updated`）
- **本地灵感静态资源 HTTP 探测**：`200 OK`
- **Suite A（26 条真实脏口语 + 无 Mock 5 轮连续会话）**：
  - **`qwen3.8-27b`（Dense 27B）**：**`26/26 (100%)`**，Repaired `0`，TTFT avg `1124ms` / p50 `895ms`（min `504ms`），LLM p50 `1379ms`。
  - **`qwen4-35b-a3b`（默认 · 2026 新 MoE）**：Round 2 `25/26 (96%)`（唯一漏网 C24 无括号工具名泄露已补齐裸工具名守卫正则），TTFT avg `932ms` / p50 `935ms`，LLM avg `1541ms` / p50 `1409ms`。

### 终轮查漏补缺与 Suite C 盲区全覆盖验证
- **4 项底层真实缺陷已修复**：
  1. `bindWfInputSource` 与 `performSingleRewire` 补上严格模态校验（拒绝把 VIDEO 强行写入 `startFrame(IMAGE)`，杜绝静默兜底绕过 1 跳 ReAct）。
  2. 1 跳 ReAct 重试改为传递 `ctx.undoPushed`（防止首跳未改画布时重试漏记 Undo 快照）。
  3. `L0-skeleton` / `L0-patch` / `L0-cmd` 同步维护 `focusNodeId`、`lastTurnDiff`、智能运镜意图 `applyCameraIntent('create')`，且仅将含真实 `executedToolCall` 的 L0 动作写入 `sessionTurns`。
  4. 系统提示词显式区分“清空临时灵感图 → `canvas_inspiration_board(action="clear")`”与普通节点删除确认。
- **最终成绩单**：
  - **Suite A（26 条真实脏口语对抗 + 无 Mock 5 轮连续会话）**：
    - `qwen4-35b-a3b`：**`26/26 (100%)`** | `Repaired=3` | TTFT avg `870ms` / p50 `844ms` | LLM avg `1511ms` / p50 `1452ms`
    - `qwen3.8-27b`：**`26/26 (100%)`** | `Repaired=0` | TTFT avg `1124ms` / p50 `895ms` | LLM avg `1851ms` / p50 `1379ms`
  - **Suite B（真实 Store & 执行器不变量）**：**`14/14 (100%)`**
  - **Suite C（全盲区端到端闭环实测）**：真实 8 轮灵感→生成→蒙版→清未连线→撤销闭环、硬打断与取消合并（`turnEpoch`）、自由麦 `850ms` 无动词悬垂合并、投机预推命中/数字失配作废、骨架→填词→改参单次撤销合并、真实 1 跳 ReAct 模态冲突自愈（`VIDEO → startFrame` 改为 `refVideo` 且保留 Undo）、`ok` 软执行 `"换另一个"`、`director` 反问 `"选第二个"`、防环拦截、失效焦点兜底、填充词过滤、实时多步撤销均已真实跑通。
  - **注记**：Suite C `G1` 在第 2 次复跑时偶发 1 次 `qwen4-35b-a3b` 单轮建图漏填 `source`（模型随机性波动）；对稳定性要求极致时，建议在胶囊设置内切换至实测零修复满分的 **`qwen3.8-27b`**。

---

## Flow Engine v4.6 连接层零重连与防超时加固

针对实际使用中的「首次进自由麦等待 ~10s」「切换说话模式 / 切窗口 / 切页面反复重连」「偶发 `ASR 握手超时`」三类痛点，完成全链路连接层重构：

1. **统一 `turn_detection: null` 双模式单连接协议（策略 A）**：
   - 百炼 `qwen3-asr-flash-realtime` 同一 WebSocket 禁止二次 `session.update`；改由 **PTT 与自由麦统一复用 `turn_detection: null` 手动 `commit`**，彻底删除 `setMode()` 中的 `closeWs()`。
   - 自由麦依托端侧自适应底噪双阈值滞后门控 + 300ms Pre-Roll + 220ms 投机预推 + 500ms 停顿 `commit`（实测 `commit → completed` 约 88ms）+ 单帧敲击过滤 + 25s 安全时长保护；**模式切换 0ms 零重连，静默期零音频计费**。
2. **全局常驻单例引擎 + Soft-Mute 软静音与 5 分钟热备麦**：
   - `FlowAudioEngine` 从 `FlowVoiceDock` 抽离为模块级单例（`attachFlowAudioConsumer`），脱离路由卸载与开发态 `<React.StrictMode>` 双挂载。
   - 切出画布路由、后台标签页或窗口失焦（失焦带 150ms 防抖）均只切换 **Soft-Mute 软静音**（停推音频帧、若句中则冲刷并丢弃半截缓冲，绝不断开 WS 或关麦）；离开画布超过 **5 分钟**后才自动 `releaseMic()` 熄灭浏览器红点。
3. **Single-Flight 握手 + `wsEpoch` 闭包隔离（根治 12s 死锁超时）**：
   - `ensureWs()` 维护唯一 `connectPromise`，覆盖 `CONNECTING` 与 `OPEN && !wsReady` 全部中间态；每条 WS 持有独立 `wsEpoch` 与 `sessionUpdateSent` 闭包，彻底消除旧连接抢写共享标志导致的 `session.update` 漏发死锁。
   - 后端 `proxy.error` 立即 reject 透传真实错误，配合自动 1 次重试（400ms 退避）与 `Promise.all([ensureMic(), ensureWs()])` 并行拉起。
4. **后端代理加固（串行队列 + 双层心跳 + 1 槽位热备预建连）**：
   - `FlowAsrProxyHandler` 固定 `HTTP/1.1`、6s 建连超时 + 1 次 300ms 退避重试，并在 `UpstreamRelay` 内建立异步串行发送队列，根除 JDK `HttpClient` `Send pending` 并发异常。
   - 服务端每 **20s** 向百炼发送协议层 `sendPing`（零计费），浏览器与代理间同步执行 `proxy.ping / proxy.pong` 心跳，假死 6s 自动无感自愈。
   - `POST /api/flow/warmup` 同步预热 **1 条热备上游连接**（25s TTL 自动回收），页面挂载拿到配置即完成后台预建连，点击自由麦直接秒开。
