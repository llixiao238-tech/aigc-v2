# Flow 画布 Agent 上下文架构清单（单一主脑 · 极简正交版）

> **核心主旨**：维持创作画布极简零噪与低耦合的关键，不在于堆砌重型前置状态机或多脑中继，而在于**单一主脑 + 清晰上下文分层 + 100% 静态 KV Prefix Cache 命中**。只向模型提供它“天生不知道、且当下决策真正需要”的最小事实与私有边界。

---

## 一、总原则

1. **单一主脑极速流式架构（废除旧版快慢双脑 `/director/stream` & `/deep-think`）**
   - **唯一主脑路由器（`FlowFastRouterService`，SSE `/api/flow/projects/{projectId}/route/stream`）**：由强原生函数调用模型直接承接口语操控、画布指代消解、故事板并行单卡真流式落卡、暗房展板编排与多跳 ReAct 读写协作；仅在首跳无工具且出现语法泄露或空口承诺时自动触发单轨纠偏重试。
   - **16 个正交静态工具（`FlowToolSchemas.ToolSpec` 单一真源）**：所有工具元数据（`readOnly`、`stageLabel`、`thinkingBudgetHint`）统一收口在 `ToolSpec`；全链路共享 100% 不可变 `STATIC_OPENAI_TOOLS` 稳定命中百炼 KV Prefix Cache；日常默认 `DEFAULT_THINKING_BUDGET = 256`，仅在 `canvas_inspect_nodes` / `toolbox_analyze_image_style` 观测后的综合跳自动升至 `384`。
   - **口语通道彻底解耦**：`canvas_create_tool_node` 与 `canvas_update_node` 均不承载 `say` 参数；纯操控保持静默零废话，多卡立项/故事板或混合问答需附 1 句 `<=20字` 推进短问或边界提醒时，在同轮写工具末尾并列补调 1 次 `flow_clarify(question)`（严禁为挂话多建空壳文本卡）。
   - **Append-Only 前缀缓存 + 固定 4 槽位 Compaction**：早期对话通过 `/compact-memory` 异步覆盖压缩为「【核心目标】【已定角色与视觉】【创作禁忌】【最新结论】」4 槽位备忘录（`<=350字`，严禁残留被推翻旧词、`#N/gN` 短号与未执行意图），并置于 `STATIC_SYSTEM_PROMPT` 后、`recentTurns` 前的静态系统前缀位，让整个 Compaction 周期 100% 命中 KV Prefix Cache。
2. **三问判别公式（任何新上下文入场前必过）**
   - **Q1**：换一个裸的前沿大模型，不告诉它这件事，它会犯错吗？（不会 → 不写）
   - **Q2**：日常高频操控（连线 / 改参 / 缩放 / 落卡）用得到吗？（不用 → 绝不常驻 System Prompt）
   - **Q3**：单条超过 100 字或需要看像素吗？（是 → 只传薄索引，正文/看图一律走工具按需 Pull）

---

## 二、Agent 全部 5 类上下文全景清单

| 序号 | 上下文类型 | 具体包含内容 | 供给方式 | 是否写死 |
|---|---|---|---|---|
| **1** | **平台物理契约、DFM 与硬红线**<br>*(Static Contract)* | • 16 个正交静态工具 Schema（`FlowToolSchemas`，不膨胀工具数；Batch 4 在 `canvas_create_tool_node` / `canvas_update_node` 补齐正交可选参数 `audio_on` 视频静音开关与 `scale` 放大倍率 `2x\|4x`）<br>• 输出与口语宪法（静默动手 / 同轮并发 `flow_clarify` / `<=20字` 纯中文友好产品名；超 20 字对比与列表一律落 `text.note` 卡片）<br>• 并行单卡真流式与展板规则（同轮并行多卡每张重复填相同 `group_label`，禁用 `target_group` 指代新板）<br>• 影视、平台真实能力与安全硬红线（正向 `prompt` 禁写否定禁忌词防白熊效应、色相歧义必铺 `visual_swatches`、光学冲突给 A/B 折中、BGM 边界提醒、`video.process` 仅开放 `edit`/`enhance` 诚实边界且禁建 `lipsync`/`character_drive`/`video.crop` 假节点、`open_spatial_mask` 仅限 `sub_tool="edit"`、`audio.tts` 纯台词正文 3~4 字/秒、视频 4~10s、运行与带连线删除走安全闸门、保留 `@引用`/`[区域N]`）<br>• 空间指代铁律（`近期鼠标指过:#A -> #B` 默认主槽直连；四邻以 `[焦点状态]` 含 `左:无` 为唯一真值）<br>• 平台私有枚举与精确模型 ID | 静态 `system` 前缀（常驻，命中 KV Cache） | **✅ 必须写死** |
| **2** | **长期创作备忘录**<br>*(Session Memory Compaction)* | • 固定 4 槽位「创作决策备忘录」（核心目标 / 已定角色与视觉 / 创作禁忌 / 最新结论），由 `/compact-memory` 覆盖式更新，彻底清除被推翻的旧设定词残影与 `#N/gN` 短号 | 紧接 `STATIC_SYSTEM_PROMPT` 置于 `system` 前缀、位于 `recentTurns` 之前（整 Compaction 周期命中 KV Cache） | **❌ 动态覆盖** |
| **3** | **会话窗口与 ReAct 轨迹**<br>*(Append-Only History)* | • 最近最多 16 轮对话原文 + 真实 `tool_calls` 与工具返回（严格 Append-Only）<br>• 单轮多跳 ReAct 中保留 Hop-0 初始拓扑，仅在画布发生变更时追加极简 `[画布增量更新]` | 动态滑窗 + 后台异步压缩；定稿落画布 `text.note` 卡作永久外存 | **❌ 动态流动** |
| **4** | **实时画布事实快照**<br>*(Live Canvas Digest)* | • 画布拓扑树（节点短号 `#1`、类型、标题、连线槽位、分组 `g1`、折叠摘要；处理节点输出 `[image.process:subTool]` / `[video.process:subTool]` 薄索引，附 `outpaintRatio`/`cropRatio`/`scaleFactor`/`vScale` 等核心精修参数）<br>• 物理视线锚点（`焦点 / 选中 / 悬停 / 屏内可见 / 近期鼠标指过 / 显式四邻含边界"无"`）<br>• 节点纯事实态（`[未生成 / 已出图 / 已出片]`、空间蒙版标注薄索引 `标[区域1,框2]` + `反选`、视频静音 `静音`、文本卡 `[N字]`、灵感图 `idea` 摘要、`[运行中]`、`[报错:短因]`）<br>• 正式素材库薄索引（`m1\|标题\|模态`，30s 缓存，支持 `inspect` / `material_id` 拉取）<br>• *（剪辑台打开时）* 附 1 行轨道摘要 | 每轮尾消息动态推送（Push），严守 `<=3500` 字预算与两阶段裁剪，不注入幽灵 `[当前模式]` | **❌ 内容动态**<br>**✅ 压缩格式写死** |
| **5** | **重型全文与视觉观测**<br>*(On-Demand Deep Context)* | • 画布文本卡完整正文、工具节点长提示词、灵感图隐藏配方、正式素材文档（`mN`）正文、以及精修节点完整 `subTool`/`durationSec`/`audioOn`/空间标注 `annotations`/`invertMask` 与 `extra` 详情（`canvas_inspect_nodes`）<br>• 图片画面像素观测（`toolbox_analyze_image_style` → `/analyze-image`；缺失/坏图/VLM 失败显式返回 HTTP 422 + `{ok:false, error}`，严禁假 OK 诱发模型脑补） | **按需工具拉取（Pull）**，触发后下一综合跳自动提升 `thinkingBudget` 至 `384` | **❌ 严禁常驻推入** |
| **—** | **通用影视理论与审美套话**<br>*(Generic Domain Priors)* | • 三幕剧公式、景别百科、180° 轴线教材、短剧钩子套路、通用风格词典 | **不注入**（依赖模型先验；平台独家配方按需通过 Skill 注入） | **🚫 坚决不写死、不注入** |

---

## 三、核心反回归红线（防回流备忘）

以下设计与历史债均已明确排除或清除，严禁回流：

1. **严禁复活快慢双脑与倒置接口**：不回流 `/director/stream`、`/deep-think`、同步 `route()`、`DIRECTOR_SPECS` 与单实现倒置接口 `FlowRouterEngine`。
2. **严禁复活幽灵开关与重型状态机**：不注入无行为定义的 `[当前模式] ok/sync/director`；不建 `L0~L4` 强制向导页、`currentStage` 状态机、`Slot DAG Matrix` 与前端审批弹窗。
3. **严禁污染口语与字幕门禁**：
   - `canvas_create_tool_node` / `canvas_update_node` 不回流 `say` 参数；
   - `sanitizeSubtitle` / `trimToMaxCodePoints` 严禁给被截断的陈述半句强拼伪问号 `？`，必须清除 `|` 与 ` - ` 并剥离悬空未闭合括号；
   - 对外中文模型名统一由 `PlatformModelCatalog` 派生单一映射，禁止堆砌散落正则或泄露裸英文模型 ID / `X（X）` 括号回声。
4. **严禁破坏图持久化 CAS 与观测诚实性**：
   - 不在 `updateWorkflowNodeState` 中绕过 `version` 覆写 `graph_json`（运行态统一在读侧从 `generation_job` 投影合并）；
   - `/analyze-image` 遇到文件缺失、空文件或 VLM 无结果时必须显式返回错误态（HTTP 422 + `ok: false`），绝不包装假 OK。
5. **无图形学空转与黑盒扣费**：不做 3D 机位平面图、2.5D 取景器、双栏刚柔 UI、强制越轴弹窗、无人值守 Vision QA 自动扣费回滚。
6. **严禁向扩散正提示词回灌否定禁忌（防白熊效应）**：
   - `PersonalizationContextService.applyToGenerationPrompt` 仅允许向 `image.generate` / `video.generate` 正提示词末尾注入正向视觉审美基调（`<=95` 字，已挂载显式 `STYLE` 技能时直接原样返回），**严禁**将 `avoidanceRules` 或 `AVOID` 记忆以 `"避免：..."` 形式拼入扩散模型正提示词；
   - 用户否定禁忌仅保留在 Agent 上下文（`renderForFastBrain` / `renderForSlowBrain` 的 `禁忌:` 字段与 4 槽位备忘录 `【创作禁忌】`）中，由主脑在生成提示词阶段转为正向画面描写。
7. **严禁虚标未接通子工具与绕过统一槽位/模式路由**：
   - `FlowToolSchemas` 严格维持 16 正交静态工具，精修刚需通过正交可选参数（`audio_on` / `scale`）承载；`video.process` 仅开放真实可运行的 `edit` / `enhance`，严禁将未接通的 `lipsync` / `character_drive` / `video.crop` 列为可用 `sub_tool` 诱导建假死节点；
   - `WorkspaceWorkflowService.resolveModeFast` 遇 `hasStartFrame=true` 且传多于 1 张参考图（如首帧 + 角色参考）时，必须安全路由至 `mode="reference"` 保留全部参考图，防止 `first-frame` 模式静默丢弃额外角色参考。
