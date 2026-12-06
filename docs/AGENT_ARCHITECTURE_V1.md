# AIGC 影视创作平台 — Workspace Agent V1 架构设计文档

> **设计定位**：围绕统一工作台节点树（`WorkspaceNode`）与 412 个渐进式披露技能库（`SkillLibraryItem` / `SkillReferenceItem`），构建一套**基于原子工具编排、可挂起/恢复状态机、严格积分审批闸门与双向实时协同**的影视导演 Agent 引擎。
>
> **默认驱动模型**：`deepseek-v4.1-flash`（原生 OpenAI 兼容流式 `tools` + `tool_calls` + `reasoning_content` 支持；复用现有 `ApiKeyResolver` 三级密钥解析）。

---

## 1. 核心架构总览

```
前端右侧导演协作栏 (WorkspaceChatPanel)
  ├─ @ 引用项目节点   ├─ / 显式挂载 Skill   ├─ 4 档权限 + 自动续跑开关
  └─ SSE 事件流订阅 (/agent/sessions/{id}/stream)
           │                                   ▲
     HTTP 命令接口                        SSE 实时事件流
  (turns / answer / approve /        (thinking/text/tool/plan/
   continue / cancel)                 workspace_mutated/cards)
           ▼                                   │
┌────────────────────────────────────────────────────────────────┐
│                  com.aigc.platform.agent                       │
│                                                                │
│  ┌──────────────────┐    ┌──────────────────────────────────┐  │
│  │ AgentContextBuilder│   │ AgentOrchestrator (ReAct 状态机)  │  │
│  │ • AGENTS.md 注入  │───▶│ RUNNING ↔ WAITING_USER_INPUT     │  │
│  │ • 轻量目录树快照   │    │       ↔ WAITING_APPROVAL         │  │
│  │ • 可用模型路由表   │    │       ↔ WAITING_JOBS             │  │
│  │ • 显式 Skill L2   │    │       ↔ AWAITING_REVIEW / DONE   │  │
│  └──────────────────┘    └───────────┬──────────────┬───────┘  │
│                                      │              │          │
│             ┌────────────────────────┘              │          │
│             ▼                                       ▼          │
│  ┌─────────────────────┐             ┌──────────────────────┐  │
│  │ AgentLlmClient      │             │ AgentToolRegistry    │  │
│  │ DeepSeek V4.1 Flash │             │ 14 个正交原子工具     │  │
│  │ Stream + tool_calls │             │ + 权限与积分审批闸门  │  │
│  │ + reasoning_content │             └──────────┬───────────┘  │
│  └─────────────────────┘                        │              │
└─────────────────────────────────────────────────┼──────────────┘
                                                  │
        ┌─────────────────────┬───────────────────┼───────────────────┐
        ▼                     ▼                   ▼                   ▼
 WorkspaceNodeService   SkillLibraryRepo    TaskRunner /        TokenPricing /
 (目录/文档/分镜/剪辑)   (412 Skills L1-L3)  WorkspaceMediaJobs  TokenRecorder AOP
```

### 工程约束（严格对齐现有后端规范）
1. **SQLite WAL 短事务纪律**：LLM 流式调用与工具网络调用**绝对不放在 `@Transactional` 内**；所有数据库读写通过 `TransactionTemplate` + `SqliteBusyRetry` 完成毫秒级落库。
2. **计费与风控单一真相源**：
   - 事前报价统一调 `TokenPricing.quote(...)`；
   - 实际生图/生视频复用 `AdapterRegistry.getAdapterForModel(...)` 自动触发 `TokenRecorder` AOP 扣费（含临时 Token 优先与用户自有 Key 零扣费）；
   - 任务提交复用 `JobSubmissionGuard`（模型停用拦截 + 单用户 12 并发守卫）。
3. **无侵入旧模块**：所有 Agent 新代码落在 `com.aigc.platform.agent`，保留旧 `PromptController` 正常运行。

---

## 2. 数据库设计（新增 3 张表 + 扩展 `JobType`）

JPA `ddl-auto: update` 自动建表，零破坏性迁移：

### 2.1 `agent_session`（项目内多会话持久化）
| 字段 | 类型 | 说明 |
| :--- | :--- | :--- |
| `id` | `BIGINT PK` | 会话 ID |
| `project_id` | `BIGINT NOT NULL` | 所属项目（索引） |
| `user_id` | `BIGINT NOT NULL` | 所属用户 |
| `title` | `VARCHAR(120)` | 会话标题（首轮自动提炼或手动重命名） |
| `permission_mode` | `VARCHAR(32)` | `AUTO` / `ASK_HIGH_COST` / `ASK_BEFORE_GEN` / `CUSTOM` |
| `custom_perms_json` | `TEXT` | 自定义模式下的分项开关（`allowStructure`, `allowDoc`, `allowImage`, `allowVideo`） |
| `auto_advance` | `BOOLEAN` | 异步任务完成后是否自动唤醒 Agent 进入下一步（默认 `false`） |
| `pinned_skills_json` | `TEXT` | 用户通过 `/` 显式挂载的技能 `externalId` 列表 |
| `summary_md` | `TEXT` | 长对话滚动压缩摘要 |
| `created_at` / `updated_at` | `DATETIME` | 创建/更新时间 |

### 2.2 `agent_run`（一次可挂起/可恢复的编排执行实例）
| 字段 | 类型 | 说明 |
| :--- | :--- | :--- |
| `id` | `BIGINT PK` | Run ID |
| `session_id` | `BIGINT NOT NULL` | 归属会话 |
| `project_id` | `BIGINT NOT NULL` | 归属项目 |
| `user_id` | `BIGINT NOT NULL` | 发起用户（供异步唤醒恢复 `UserContext`） |
| `status` | `VARCHAR(32)` | `RUNNING` / `WAITING_USER_INPUT` / `WAITING_APPROVAL` / `WAITING_JOBS` / `AWAITING_REVIEW` / `COMPLETED` / `FAILED` / `CANCELLED` |
| `step_count` | `INT` | 当前循环步数（上限 16 步防死循环） |
| `plan_json` | `TEXT` | 当前阶段计划清单（`[{id, title, status}]`） |
| `loaded_skills_json` | `TEXT` | 本 Run 已按需加载的 L2 Skill / L3 Ref 记录 |
| `pending_action_json` | `TEXT` | 挂起态上下文：待回答的问题卡 / 待审批的生成请求 / 等待中的 `jobIds` 列表与原 `toolCallId` |
| `cancel_requested` | `BOOLEAN` | 用户点击停止按钮时的协作取消标志 |
| `error` | `TEXT` | 失败原因 |
| `created_at` / `updated_at` | `DATETIME` | 时间戳 |

### 2.3 `agent_message`（持久化对话流 + 工具轨迹 + 交互卡片）
| 字段 | 类型 | 说明 |
| :--- | :--- | :--- |
| `id` | `BIGINT PK` | 消息 ID |
| `session_id` | `BIGINT NOT NULL` | 归属会话（索引） |
| `run_id` | `BIGINT` | 归属 Run |
| `role` | `VARCHAR(24)` | `USER` / `ASSISTANT` / `TOOL` / `SYSTEM_EVENT` |
| `content_text` | `TEXT` | 可见正文或 tool result 文本 |
| `reasoning_content` | `TEXT` | DeepSeek 思考过程（同轮 tool-calling 回传与前端折叠展示） |
| `tool_calls_json` | `TEXT` | Assistant 发出的 `tool_calls` 数组 JSON |
| `tool_call_id` | `VARCHAR(96)` | `TOOL` 消息对应的 call id |
| `tool_name` | `VARCHAR(64)` | 工具名 |
| `refs_json` | `TEXT` | 用户 `@引用` 的节点快照 |
| `ui_card_json` | `TEXT` | 持久化交互卡（问答卡 / 审批卡 / 任务进度卡 / 成果验收卡），刷新页面后状态完整还原 |
| `created_at` | `DATETIME` | 时间戳 |

### 2.4 复用 `generation_job`（仅新增两个 `JobType`）
在 `JobType` 枚举新增：
- `WORKSPACE_GENERATE_IMAGE`
- `WORKSPACE_GENERATE_VIDEO`

任务 `input` JSON 携带：`workspaceNodeId`, `takeId`, `agentRunId`（可空）, `prompt`, `model`, `aspectRatio`, `resolution`, `durationSec`, `mode`, `count`, `referenceFileRefs`。
执行完毕由 `WorkspaceMediaJobHandler` 直接回写对应 `WorkspaceNode.takesJson`（把占位 `GENERATING` take 更新为 `READY` 或 `FAILED`），并回调 `AgentJobWatcher.onJobFinished(job)`。

---

## 3. DeepSeek V4.1 Flash 流式 Tool-Calling 适配（`AgentLlmClient`）

1. **模型目录与密钥解析**：
   - 在 `PlatformModelCatalog` 登记 `deepseek-v4.1-flash`（`TEXT` 模态，`openai-text` 族）。
   - `AgentLlmClient` 复用 `ApiKeyResolver.resolve(textReq, "deepseek")`，自动支持用户自有 Key → 管理员系统配置 → `application.yml` 三级优先级。
2. **原生流式 SSE 解析**：
   - 使用 JDK `HttpClient.send(..., BodyHandlers.ofLines())` 发送 `stream: true` + `tools` + `tool_choice: "auto"`。
   - 实时消费 `data: {...}`：
     - `delta.reasoning_content` → 推 SSE `thinking_delta`；
     - `delta.content` → 推 SSE `text_delta`；
     - `delta.tool_calls` → 按 `index` 增量拼接 `id / function.name / function.arguments`。
3. **DeepSeek 多轮 Tool-Call 护栏**：
   - 在**同一用户轮次**的 ReAct 循环内，带 `tool_calls` 的 assistant 消息向 DeepSeek 回传时原样携带 `reasoning_content`（兼容推理模式 API 校验）；跨到**下一用户轮次**时不再回传历史 `reasoning_content`，节约上下文。
   - 参数 JSON 解析失败时，不中断对话，回传清晰 `tool_error` 给模型自纠重试。

---

## 4. 上下文组装与 412 技能三层渐进披露

每一步调用 LLM 前，由 `AgentContextBuilder` 动态组装 System Prompt：

1. **导演核心指令**：
   - 先读后写、避免重复造轮子；
   - 关键创意要素缺失（画风、角色外貌、画幅、受众、节奏）时，优先调用 `ask_user_choices` 询问，不静默瞎猜；
   - 遵守工作台文件化原则：把设定写入文档节点、把分镜建进序列、把多版候选挂在镜头节点下。
2. **平台真实模型能力路由表（解决 Skill 外部模型名不匹配）**：
   - 动态从 `PlatformModelCatalog.all()` 列出当前已启用的图像/视频模型 ID 与特性；
   - 明确规则：「Skill 文档中出现的外部模型名（如 Seedance 2.5、GPT Image 2.5 等）仅作风格与提示词技法参考，调用 `generate_image` / `generate_video` 时必须选用上述本平台可用模型 ID。」
3. **项目规范 `AGENTS.md`**：自动查项目内 `docKind=AGENTS_MD` 的节点全文注入。
4. **轻量工作空间目录树快照**：
   ```
   [1] GROUP 文档与规范 (scope=DOC)
     [2] DOCUMENT AGENTS.md
     [3] DOCUMENT 第1集剧本
   [4] GROUP 主体设定 (scope=SUBJECT)
     [5] GROUP 角色
       [12] ASSET 林风 (takes:2, fav:yes)
   [8] SEQUENCE 第1集·分镜序列 (scope=STORYBOARD)
     [15] ASSET 镜头01 · 雨夜回眸 (takes:1, fav:no)
   ```
   仅占约 300–600 token，让 Agent 永远对项目全貌了如指掌。
5. **双轨 Skill 加载（显式 `/` + 自动检索并存）**：
   - **显式挂载**：用户在输入框通过 `/` 挂载了技能 → 直接把该技能 L2 `SKILL.md` 注入上下文，并列出其可用 L3 参考文档名。
   - **自动发现**：用户自然语言提出需求 → Agent 自主调用 `search_skills`（L1 检索 Top 6）→ `load_skill`（L2 读 SOP）→ 走到具体工艺环节时再 `load_skill_reference`（L3 读细则）。

---

## 5. 14 个正交原子工具设计

严格控制在 14 个扁平 Schema 工具，兼顾高自由度与 DeepSeek Tool-Calling 稳定率：

### A. 感知与技能类（只读，自动执行）
| # | 工具名 | 核心参数 | 作用 |
| :--- | :--- | :--- | :--- |
| 1 | `read_workspace_node` | `node_id` | 读取文档全文、分镜描述、配方历史与定稿 `fileRef` |
| 2 | `search_skills` | `query`, `category?` | L1 检索 412 技能库（返回 id、名称、简介、示例、L3 目录名） |
| 3 | `load_skill` | `skill_id` | L2 加载 `SKILL.md` 全文与参考文档列表 |
| 4 | `load_skill_reference` | `skill_id`, `ref_name` | L3 按需加载某篇参考细则（如《三视图提示词》《剪辑交付》） |

### B. 工作台结构与编排类（低风险可撤回，默认自动执行）
| # | 工具名 | 核心参数 | 作用 |
| :--- | :--- | :--- | :--- |
| 5 | `create_container` | `title`, `container_type(GROUP\|SEQUENCE)`, `scope_category`, `parent_id?`, `description?` | 新建目录分组或分镜序列（自动计算防重叠画布坐标） |
| 6 | `write_document` | `title`, `markdown`, `doc_kind?`, `parent_id?`, `node_id?` | 新建或更新剧本、大纲、设定文档、或追加更新 `AGENTS.md` |
| 7 | `upsert_asset_node` | `title`, `parent_id?`, `scope_category?`, `media_kind?`, `description?`, `prompt?`, `node_id?` | 新建或更新角色/场景/道具/镜头节点与文字提示词 |
| 8 | `batch_create_shots` | `sequence_id`, `shots: [{title, description, prompt, media_kind?}]` | 批量写入分镜序列（1 次调用建 10+ 镜头，大幅降耗时与成本） |
| 9 | `organize_nodes` | `operations: [{node_id, new_parent_id?, new_title?, sort_order?}]` | 移动归类、重命名、重排顺序 |
| 10 | `assemble_timeline` | `edit_node_id?`, `title?`, `source_node_ids`, `favorite_only?` | 将定稿视频/图片按顺序写入剪辑台 `EDIT` 轨道 |

### C. 异步媒体生成类（高成本，受权限模式与积分审批闸门强制保护）
| # | 工具名 | 核心参数 | 作用 |
| :--- | :--- | :--- | :--- |
| 11 | `generate_image` | `tasks: [{target_node_id, prompt, model?, aspect_ratio?, resolution?, count?, reference_node_ids?}]` | 单张或批量生图；自动解析 `reference_node_ids` 定稿图为参考图 |
| 12 | `generate_video` | `tasks: [{target_node_id, prompt, model?, mode?, aspect_ratio?, resolution?, duration_sec?, reference_node_ids?}]` | 单条或批量生视频；支持文生/首帧/多图参考生视频 |

### D. 人机协作与进度可视类
| # | 工具名 | 核心参数 | 作用 |
| :--- | :--- | :--- | :--- |
| 13 | `ask_user_choices` | `title`, `questions: [{id, question, multi_select?, options[], allow_custom?}]` | 暂停 Run → `WAITING_USER_INPUT`，向用户弹出结构化选择题卡 |
| 14 | `update_plan_checklist` | `steps: [{id, title, status}]` | 更新本次创作任务的阶段进度条，前端实时置顶显示 |

---

## 6. 状态机、权限闸门与「可选自动续跑」闭环

```
用户发消息 ──▶ [RUNNING] ──(调用 ask_user_choices)──▶ [WAITING_USER_INPUT]
                  │                                           │ (用户提交选项)
                  │                                           ▼
                  │◀──────────────────────────────────── 恢复 [RUNNING]
                  │
                  ├──(调用 generate_image/video 且命中权限拦截)
                  │       ▼
                  │  [WAITING_APPROVAL] (弹出 TokenPricing 精确报价卡)
                  │       ├── 拒绝 ──▶ 返回 tool_result(rejected) ──▶ [RUNNING]
                  │       └── 批准 ──▶ 插入 GENERATING 占位 + 投递 Job ──▶ [WAITING_JOBS]
                  │
                  ├──(调用 generate_image/video 且权限放行)
                  │       └── 直接插入 GENERATING 占位 + 投递 Job ──▶ [WAITING_JOBS]
                  │
                  └──(全部 Job 到达终态)
                          ├── autoAdvance = false (默认人工把关)
                          │       └──▶ [AWAITING_REVIEW] (成果验收卡 + "继续下一步"按钮)
                          │                   └── 用户点继续 ──▶ 恢复 [RUNNING]
                          └── autoAdvance = true (自动推进)
                                  └──▶ 自动注入批次结果 ──▶ 恢复 [RUNNING]
```

### 4 档权限判定规则（对齐现有前端开关）
- **`ASK_BEFORE_GEN`（默认）**：所有 `generate_image` / `generate_video` 均触发积分审批卡。
- **`ASK_HIGH_COST`**：单批预估积分 `<= 150` 且不含视频时自动放行；超出则审批。
- **`AUTO`**：余额充足且未超并发上限时直接下单（若单批超 12 并发自动提示拆批）。
- **`CUSTOM`**：按 `allowStructure / allowDoc / allowImage / allowVideo` 独立判定。

---

## 7. API 与 SSE 实时协议

### REST 接口（前缀 `/api/workshop/projects/{projectId}/agent`）
- `GET /sessions` · `POST /sessions` · `PATCH /sessions/{sid}` · `DELETE /sessions/{sid}`
- `GET /sessions/{sid}/messages`（返回历史消息 + 当前活跃 `run` 状态，刷新页面无损恢复卡片）
- `GET /skills/quick-search?q=...`（前端 `/` 呼出技能快捷搜索）
- `POST /sessions/{sid}/turns`（发送用户消息 + `refs` + `pinnedSkillIds` + `permissionMode` + `autoAdvance`，返回 `runId`）
- `POST /runs/{runId}/answer`（提交 `ask_user_choices` 回答并继续）
- `POST /runs/{runId}/approve`（批准或拒绝审批卡，支持用户改选模型/勾选部分任务再批准）
- `POST /runs/{runId}/continue`（`AWAITING_REVIEW` 成果验收后推进下一步）
- `POST /runs/{runId}/cancel`（中断执行）

### SSE 事件流（`GET /sessions/{sid}/stream`）
- `thinking_delta` / `text_delta`：流式思考与正文
- `plan_updated`：更新阶段计划条
- `tool_start` / `tool_result`：工具调用折叠轨迹
- `workspace_mutated`：工作台节点已变更 → 前端静默刷新左侧目录树/列表/画布
- `ask_user` / `approval_required` / `jobs_dispatched` / `job_updated` / `review_ready`：交互卡片状态同步
- `run_done` / `run_error`：Run 终态通知

---

## 8. 前端协作面板升级（零破坏现有黑曜石 UI）

基于现有 [WorkspaceChatPanel.tsx](file:///d:/aigc-v2/aigc-v2-main/frontend/src/pages/workspace/WorkspaceChatPanel.tsx) 增量升级：
1. **双触发输入**：保留 `@` 引用项目资产，新增 **`/` 呼出 412 技能快捷选择器**，已挂技能在输入栏上方以翡翠绿胶囊展示。
2. **自动续跑开关**：在权限下拉旁新增轻量开关 `生完自动续跑`（默认关，人工把关；打开后批量出图/出视频完自动进入下一阶段）。
3. **6 种内联结构化卡片**（严格沿用 `workspace.css` 浮岛与翡翠绿/琥珀色语义，保持 Anti-Slop 100/100）：
   - 阶段进度条（`PlanChecklistCard`）
   - 可折叠思考链 + 工具执行轨迹（`ToolTraceAccordion`）
   - 导演澄清选择题卡（`AskUserCard`）
   - 积分明细审批卡（`ApprovalCard`，逐项展示模型、分辨率、时长与 `TokenPricing` 积分）
   - 批量生成实时进度卡（`JobBatchCard`）
   - 成果验收卡（`ReviewReadyCard`，带缩略图、定位到画布、一键「继续下一步」）

---

## 9. V1 实施路线（4 步增量交付）

1. **Step 1 · 基础设施与 DeepSeek 流式客户端**：建 3 张表实体与仓储、登记 `deepseek-v4.1-flash`、实现 `AgentLlmClient` 流式 Tool-Calling 与 `AgentSseHub`。
2. **Step 2 · 14 原子工具与媒体任务回填**：实现 `AgentToolRegistry` + 412 技能三层检索加载 + `WorkspaceMediaJobHandler`（`WORKSPACE_GENERATE_IMAGE` / `WORKSPACE_GENERATE_VIDEO` 结果回写 `WorkspaceNode.takes`）。
3. **Step 3 · 状态机编排与权限审批引擎**：实现 `AgentContextBuilder`、`AgentOrchestrator`、`AgentJobWatcher`（支持人工验收与自动续跑双模式）及全部 Controller 接口。
4. **Step 4 · 前端协作栏与交互卡片闭环 + 端到端联调**：接入持久化会话、`/` 技能选择器、SSE 实时驱动工作台刷新与 6 种卡片，完成真实端到端测试。
