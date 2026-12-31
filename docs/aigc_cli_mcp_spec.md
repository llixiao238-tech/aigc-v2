# AIGC 平台 CLI & MCP 需求与架构设计规格（v1.1 定稿）

> **核心定位**：让 Antigravity（反重力）等顶级外部模型直接接管本平台的 Flow 画布完成端到端影视创作（剧本 → 设定 → 分镜 → 生图/修图 → 审片返工 → 生视频 → 剪辑导出），告别“在反重力做好内容再手动复制粘贴到平台”的割裂体验。
>
> **总架构原则**：遵循「一核两壳、奥卡姆剃刀、上下文优先、双屏各司其职」——**单一服务端声明式内核**驱动 **Phase 1（零依赖 `aigc` CLI + Antigravity Skill）**，**Phase 2 按需半天套薄 MCP Server 壳**。

---

## 一、为什么采用「一核两壳（先 CLI + Skill，后薄 MCP）」？

1. **拒绝双套维护**：CLI 与 MCP 共享同一套后端声明式画布 API 与客户端逻辑，绝不在 CLI/MCP 侧手拼裸 `graphJson` 或重复实现排版、连线槽位与时间线探针。
2. **在 Antigravity 里，CLI + Skill 是体验最优解**：
   - **零常驻上下文税**：平时 0 Token 占用，创作时按需读取 `.agents/skills/aigc-canvas/SKILL.md`；
   - **大文本与批量铺板零失真**：数千字中文剧本、多行分镜表、多节点连线通过本地 JSON（支持 `contentFile`/`promptFile`）或严格 YAML 子集蓝图一次 `aigc canvas apply -f board.json` 原子落盘，无 PowerShell 引号转义或编码乱码，支持幂等重推；
   - **原生多模态审片闭环**：CLI 将成图/成片拉取到本地审片目录后，Antigravity 直接用原生 `read_file`（高清看图 / 视频抽帧音频）亲眼审片，无需把大体积 Base64 塞进 MCP 响应；
   - **长耗时生成零超时**：生视频耗时 2–5 分钟，天然适配后台任务异步唤醒，规避单次工具调用超时断连。
3. **Phase 2 薄 MCP 的价值**：面向无终端客户端（Claude Desktop、第三方 App）分发时，直接复用 `scripts/aigc-cli/src/` 内核收束为 8 个粗粒度 MCP 工具，零返工。

---

## 二、核心体验设计：双屏信息分工契约

用户典型创作姿势：**一侧是 Antigravity 对话区，另一侧是浏览器打开的 Flow 画布**（`/workshop/:projectId`），实时双向联动。

遵循「在对的时机，把对的输出，放到对的位置」原则，严格区分**对话区**与**画布**的职责，杜绝两边重复倾倒：

| 创作环节 | Antigravity 对话区（导演指挥台） | 浏览器 Flow 画布（唯一资产真源） |
| :--- | :--- | :--- |
| **1. 构思与方向拍板** | 对齐题材、视觉基调、角色数量、篇幅与预算；需要做选择题时给出精简选项 | 暂不乱铺空壳节点（除非明确要求“出 3 套方向横向对比”，则直接落 3 列展板） |
| **2. 剧本 / 设定 / 分镜落卡** | **严禁在对话区全文复读剧本和大表格**；只输出 5–8 行「落卡回执」（展板名、`#N [key]`、关键连线、下一步建议） | 通过 SSE `graph_updated` **实时无刷新长出展板**（文档卡、可编辑分镜表、连好线的生成卡），并礼让式柔缓跟镜 |
| **3. 扣积分生产（生图/视频/配音）** | 先展示 `--dry-run` 极简账单（节点清单、模型、分辨率/时长、预估积分、当前余额），**确认后提交**；等待完成后汇报结果摘要 | 节点实时转入运行态，出图/出片后自动刷新画面与状态 |
| **4. 亲眼审片与品控（Visual QC）** | `media pull` 拉取成品到本地后用 `read_file` 亲眼看图/看片，输出逐镜品控简报（✅ 达标 / ❌ 穿帮原因 + 修改建议），确认后再返工 | 开启 `--keep-old`（`keepOldCompare`）时自动保留旧版同屏并排对比 |
| **5. 精细手操接力（涂抹/微调）** | 建好 `image.process(edit)` 节点并 `canvas focus` 聚焦，点名引导用户在画布涂抹；收到回复后接力写精准词并触发运行 | 用户直接涂抹蒙版、拖拽微调、手改台词或拖入本地图，改动自动回写，反重力下轮 `digest` 立即可见 |
| **6. 剪辑与交付** | 汇报时间线编排摘要与本地交付文件路径（MP4 / 剪映草稿 ZIP / 项目包） | 剪辑工程同步入库（`EDIT` 节点），可随时在画布剪辑台继续精剪 |

---

## 三、总体技术架构

```mermaid
flowchart LR
    User["创作者（双屏协作）"]
    AGY["Antigravity + aigc-canvas Skill"]
    CLI["aigc CLI (零依赖 ESM .mjs)"]
    MCP["Phase 2: 薄 MCP Server"]
    API["Spring Boot 声明式画布 API\n/workspace/workflow/{digest,inspect,ops,run-nodes,build-timeline}"]
    DB["SQLite\nworkflow_graph + version + job"]
    SSE["WorkflowSseHub\n(graph_updated / focus_hint / job_*)"]
    UI["浏览器 Flow 画布\n(syncRemoteGraph + 全交互防冲突 + 礼让跟镜)"]

    User <--> AGY
    User <--> UI
    AGY --> CLI
    CLI --> API
    MCP -. Phase 2 .-> API
    API <--> DB
    API --> SSE
    SSE --> UI
    UI <--> API
```

---

## 四、后端声明式内核契约（Java）

所有新增能力全部收口在现有 `WorkspaceNodeController`（根前缀 `/api/workshop/projects/{projectId}/workspace`）、`WorkspaceWorkflowService` 与 `AccountController` 上，**严格遵守 CAS 乐观锁与读侧合并 `nodeRuns` 的反回归红线**。

### 4.1 鉴权：长效 CLI Token（复用 `POST /api/login`）
- 复用既有 `POST /api/login`，支持可选字段 `"clientType": "cli"` 签发 **90 天**有效期的 Bearer Token，并在响应体附加 `expiresAt` 与 `ttlSeconds`（保留原全部字段 100% 兼容）；不新建独立 `/api/auth/cli-token` 或管理表。
- 全链路端点（`/api/workshop/**`、`/api/models`、`/api/skills`、`/api/account/token/overview`、`/api/files/**`）均支持 `Authorization: Bearer <token>`。

### 4.2 低噪感知接口

#### 1) `GET /api/workshop/projects/{projectId}/workspace/workflow/digest`
输出面向大模型的极简画布拓扑（杜绝吐出数 MB 裸 `graphJson`），包含：
- `project`: `{ id, name, version, updatedAt, activeNodeCount }`
- `credits`: 当前账户剩余积分
- `groups`: 每个分组的 `{ shortId: "g1", id, key, label, layout, memberShortIds, collapsed }`（`key` 来自 `agentMeta.externalKey`）
- `nodes`: 按图内稳定序编号为 `#1..#N` 的薄索引（已合并读侧最新 `nodeRuns`）：
  - `shortId`, `id`, `key`（`agentMeta.externalKey`）, `type`, `toolId`, `subTool`, `kind`, `docKind`, `title`, `groupId`, `status`
  - `model`, `ratio`, `resolution`, `durationSec`, `audioOn`, `scale`
  - `inputs`: `[{ fromShortId, fromId, slot }]`
  - `preview`: 正文/Prompt 摘要或表格行列数
  - `hasOutput`, `outputFileRef`, `mediaType`, `hasAnnotations`, `annotationSummary`, `errorMsg`
- `vaultSummary`: 非容器/非 EDIT 素材库薄索引（`[{ materialId: "m1", nodeId, title, mediaKind, fileRef }]`）
- `edits`: 已有剪辑工程薄索引（`[{ editId, title, clipCount, totalDurationSec }]`）

#### 2) `GET /api/workshop/projects/{projectId}/workspace/workflow/inspect?ids=#1,g2,m1,s01_img`
按需拉取指定节点/分组/素材的重型详情（寻址统一兼容 `key` / `#N` / `gN` / `mN` / 真实 `id`）：
- 文本/表格卡：完整 `content`、`docKind`、`tableData`；
- 生产/加工卡：完整 `prompt`、全部 `params` 与 `extra`（含局部编辑 `annotations`、`editInvertMask`、重打光/扩图参数）、`outputFileRef`、`outputUrl`、最近一次 `jobId` 与详细 `errorMsg`；
- 素材库节点：完整元数据与 `fileRef`。

### 4.3 声明式批量操作接口：`POST /api/workshop/projects/{projectId}/workspace/workflow/ops`

- **请求体**：`{ expectedVersion?, snapshotLabel?, createSnapshot?, focus?, ops: [...] }`
- **7 个正交原子操作**：
  1. `upsert_group`：按 `key`（`agentMeta.externalKey`）/ `id` / `label` 建或改展板（支持 `layout: grid|horizontal|vertical`、`surface` 12 受控色阶、`collapsed` 写入根级 `collapsedGroups`）；同时维护非空单层 `nodeIds` 与 `memberIds`，批次结束自动清理空分组。
  2. `upsert_node`：按 `key`（`agentMeta.externalKey`）/ `id` 建或改节点：
     - `toolId: "text.note"` 落盘为前端精确 Schema：`type: "source"`, `kind: "DOCUMENT"`（**不写 `toolId`**）, `docKind: "doc"|"table"`, `materialNodeId: null`, `vaultNodeId: null`, `status: "done"`, `savedInLib: false`, `color: "#ffffff"`, `inColor: "#ffffff"`, `excerpt: content.slice(0, 220)`；表格卡双向同步规范化 GFM `content` 与 `tableData: { headers, rows }`；
     - 工具节点落盘为 `type: "tool"`，严格拒绝 `video.process` 的非法 `subTool`（仅放行 `edit` / `enhance`）；支持 `audioOn`、`scale`、`skills`、`promptEdits` 与 `keepOldCompare`。
  3. `delete_nodes`：删除指定节点/分组并自动清理悬空连线与 `params.inputs`。
  4. `set_edges`：声明式管理入边（`replace` / `add` / `remove` / `clear_all`），双写 `edges[]` 与 `target.params.inputs[slot]` 并防环；严格使用 8 个规范槽位键：`startFrame`、`endFrame`、`refImage`、`baseImage`、`refStyle`、`srcVideo`、`refVideo`、`refAudio`（拒绝 `audio`）。
  5. `attach_asset`：将已上传的 `fileRef` 落成 `type: "source"` 素材节点并可选归入展板、直连目标节点槽位。
  6. `auto_layout`：按 `worldGeometry.ts` 恒定面积公式 `defaultW = round(sqrt(160000 * aspect))`（16:9 ≈ `533×300`、9:16 ≈ `300×533`、1:1 = `400×400`、`audio.tts` 宽 `412`、文档 `420~620`、表格 `620~1080`、`GROUP_PAD = 44`）确定性无碰撞重排；原地更新节点绝不改坐标。
  7. `focus_hint`：不写库、不递增 `version`、不落快照，直接经 SSE 广播独立 `focus_hint` 事件引导浏览器柔缓聚焦。
- **服务端保障**：
  - 在 `lockForProject(projectId)` 内执行 + CAS 乐观锁（不匹配返回 `409 CONFLICT` 附 `detail: { currentVersion, expectedVersion }`）；
  - 原样透传 `cam`、`annotations`、`collapsedGroups` 及节点未知扩展字段；
  - **防爆仓自动快照**：仅在显式传 `snapshotLabel` 或含结构性变更（增/删节点或 `ops.size() >= 2`）且未显式 `createSnapshot: false` 时自动写入 `EXTERNAL_AGENT` 快照；
  - **双 SSE 事件分离**：发生图变更时广播 `graph_updated`（`{ version, source: "external", summary, focus, focusGroupId, focusNodeIds }`）；纯聚焦广播 `focus_hint`（`{ source: "external", focusGroupId, focusNodeIds, summary }`）。普通浏览器 `PUT /workflow` 不广播 `graph_updated`，快照恢复沿用既有 `graph_restored`。

### 4.4 服务端节点直跑与成本试算：`POST /api/workshop/projects/{projectId}/workspace/workflow/run-nodes`

- **输入**：`{ targets: ["#5", "#6"], groupId?: "g2", dryRun: true|false, skipDefaultSkills?: false }`
- **后端统一完成**：
  1. 执行读侧合并 `collectLatestNodeRuns(projectId)` 后，按 `edges` 与 8 个规范槽位提取上游已完成 `outputFileRef` 与 `referenceLabels`；上游未就绪返回 `400 UPSTREAM_NOT_READY`（`detail: { nodeId, shortId, missingSources }`）；
  2. `image.process(edit)` 若含 `extra.annotations`，后端使用纯 JDK `Graphics2D` 1:1 对齐前端 `renderEditAnnotationsBlob` 离屏合成标定图（`scale = min(1, 1600/max(nw,nh))`、`0~100` 百分比、笔宽 `max(4,(stroke/100)*min(w,h)*1.15)`、二次贝塞尔中点平滑、`rgba(239,68,68,0.42)` + `DstOut` 反选、无上游回退自身 `outputFileRef`、WebP 经 JAVE2 转 PNG 或降级附 warning）并组装方位图序 Prompt；纯前端 `image.process(crop)` 诚实报错；
  3. **`dryRun: true`**：不建任务、不扣费，经 `TokenPricing` 返回 `{ dryRun: true, totalCredits, balance, sufficient, blockers, items: [{ shortId, nodeId, key, title, toolId, subTool, model, ratio, resolution, durationSec, refCount, estimatedCredits, ready, blockingReason }] }`；
  4. **`dryRun: false`**：余额不足返回 `402 INSUFFICIENT_CREDITS`（`detail: { required, balance }`）；余额充足则逐卡复用 `runCanvasToolNode()` 入队执行，返回 `{ dryRun: false, submitted: [{ shortId, nodeId, key, title, jobId, status }] }`。

### 4.5 剪辑台组装接口：`POST /api/workshop/projects/{projectId}/workspace/workflow/build-timeline`

- **输入**：`{ title, targets, groupId?, audioTargets?, aspectRatio?, fps? }`
- **逻辑**：读侧合并 `nodeRuns` 提取已出片/出图/配音 `fileRef`，用既有 JAVE2 FFmpeg 探针精确探测物理时长，按模态组装 `track-v1` / `track-a1` 创建 `WorkspaceNode(EDIT)`，返回 `{ editId, title, clipCount, totalDurationSec }`，直接无缝衔接既有 `POST .../workspace/edits/{editId}/export-video`、`export-jianying` 与 `render-to-canvas`。

### 4.6 复用既有端点（零重复造轮子）
- `GET /api/models`（`ModelDirectoryController`，返回 `{ platform, custom }`）
- `GET /api/skills`（`SkillLibraryController`，支持 `scope/type/q/page/size`）
- `GET /api/account/token/overview`（积分余额）
- `GET/POST /api/workshop/projects`、`GET /api/workshop/projects/{id}`
- `GET /api/workshop/jobs/{id}`、`POST /api/workshop/jobs/{id}/cancel`
- `GET /api/files/{fileRef}`（支持 `?w=<width>` 磁盘缩略图缓存）
- `POST .../workspace/upload` & `upload-ephemeral`、`POST .../workspace/edits/{editId}/export-video` & `export-jianying` & `render-to-canvas`、`GET .../workspace/export-project`、`GET/POST .../workspace/workflow/versions` & `/{versionId}/restore`

---

## 五、前端 Flow 画布实时热同步设计

修改集中在 `frontend/src/pages/flow-canvas/`（`types.ts`、`canvasGraphStore.ts`）：

1. **`FlowAgentMeta.externalKey` 透传**：补声明 `externalKey?: string` 并在节点/分组归一化与保存链路中完整保留。
2. **独立轻同步 `syncRemoteGraph`（绝不复调 `loadGraph`）**：
   - 监听 `graph_updated`：若 `version <= localVersion` 直接忽略；空闲时调用 `syncRemoteGraph` 拉取最新图与 `nodeRuns` 平滑合入 store，完整保留当前 `cam`、合法 `selectedIds`/`expandedIds`/`inputPanelOpen` 与进度状态，**绝不反调 `persistGraph`**。
   - 监听 `focus_hint`：不触发 GET 同步，直接执行礼让式柔缓跟镜。
3. **全交互面防冲突暂挂队列**：命中任意忙态（`saveTimer != null`、`saveQueued`、`activeSavePromise != null`、`inTxDepth > 0`、`activePointerOps > 0`、焦点在 `INPUT/TEXTAREA/[contenteditable]` 或空间编辑器打开）时，仅暂挂 `pendingRemoteSync`，待交互结束/保存收尾后自动排空合并。
4. **极简零噪礼让跟镜（不新增常驻开关按钮）**：
   - 复用 `getLastUserCameraInteractionAt()`：若用户近 **6 秒内**操作过画布，或正处于全屏审片/空间编辑器/展开编辑面板，自动礼让不动镜头；
   - 允许跟镜时使用 `requestCamera({ ..., gentle: true, restrained: true })` + `triggerFramedPulse`，仅配合 2.2s 轻量 Toast（`useCanvasUiStore.showToast`）。

---

## 六、`aigc` CLI 规范（零依赖纯 ESM `.mjs`）

存放于 `scripts/aigc-cli/`，零外部运行时依赖，通过 `scripts/aigc-cli/aigc.cmd`（与 `aigc.ps1`）自动调用项目根目录 `node\node-v20.18.0-win-x64\node.exe`（回退系统 `node`），免 `npm install`、免编译。

- **全局约定**：`--json`（纯净 JSON stdout，进度日志走 stderr）、`--profile <name>`、`--project <id>`、`--url <baseUrl>`；配置文件位于 `~/.aigc/config.json`（可用 `AIGC_CONFIG` 覆盖）；自动剥离 UTF-8 BOM；清晰退出码（`0` 成功、`1` 通用/网络错误、`2` 参数/校验错误、`3` 未登录/401、`4` 版本冲突/409、`5` 积分不足/402）。

```text
# 1. 多环境鉴权与项目上下文
aigc auth login [--url http://localhost:8080] --user <u> [--password <p> | --password-stdin] [--profile local]
aigc auth switch <profile>
aigc auth status | logout
aigc project list [--name <q>]
aigc project create <name> [--ratio 16:9|9:16] [--show-type <type>] [--use]
aigc project use <projectId>
aigc project current

# 2. 平台实时能力目录
aigc catalog models [--modality IMAGE|VIDEO|AUDIO] [--raw]
aigc catalog skills [--type STYLE|WORKFLOW|...] [--q <keyword>] [--raw]

# 3. 画布感知与声明式编排
aigc canvas digest
aigc canvas inspect <ids...>
aigc canvas apply -f <blueprint.json|yaml|-> [--no-focus] [--no-snapshot] [--snapshot-label <text>] [--expected-version <v>]
aigc canvas focus <ids...> [--summary <text>]
aigc canvas layout [--group <gN|key|id>]
aigc canvas snapshots
aigc canvas rollback <versionId>

# 4. 单步节点操控（均走 /workspace/workflow/ops；不设冗余 node create）
aigc node update <id> [--title ...] [--prompt ...] [--prompt-file <f>] [--prompt-replace "old=>new"]
                      [--content ...] [--content-file <f>] [--doc-kind doc|table]
                      [--model ...] [--ratio ...] [--resolution ...] [--duration <sec>]
                      [--audio-on true|false] [--scale 2x|4x] [--sub-tool <st>] [--keep-old] [--no-focus]
aigc node connect <target> --from <src:slot> [--from ...] [--mode replace|add|remove|clear_all]
aigc node delete <ids...>

# 5. 生产执行与任务监控
aigc run [ids...] [--group <gN|key|id>] [--dry-run] [--wait] [--timeout 600] [--skip-default-skills]
aigc job status <jobIds...>
aigc job wait <jobIds...> [--timeout 600]
aigc job cancel <jobIds...>

# 6. 双向媒体与审片闭环
aigc media pull <ids...> [--out ./.aigc-review/<projectId>] [--thumb <width>]
aigc asset push <localFile> [--title ...] [--ephemeral] [--group <gN|key|id>] [--connect <target:slot>] [--key <key>]

# 7. 剪辑台与成片交付
aigc timeline list
aigc timeline build <title> [--from <ids...>] [--group <gN|key|id>] [--audio <ids...>] [--ratio 16:9] [--fps 24] [--render-to-canvas]
aigc export mp4 <editId> --out ./deliver/film.mp4
aigc export jianying <editId> --out ./deliver/film-jianying.zip
aigc export project --out ./deliver/project-bundle.zip
```

### Blueprint 蓝图格式（双支持）
1. **JSON（主规范）**：原生零依赖解析，支持 `contentFile` / `promptFile` 相对路径引入外部 UTF-8 Markdown 剧本与分镜表，彻底消灭多行中文转义风险；同时支持高阶 `{ groups, nodes, deletes }` 声明与底层 `{ ops }` 直通。
2. **严格受限 YAML 子集**：内置零依赖解析器，支持缩进映射、序列、引号标量、`|\>` 块标量与简单单行流式数组；注释仅认行首 `#` 或空白夹持的 `# ` 以保护 `"#2"` / `#2` / `#ffffff`；遇 Tab、锚点/别名/标签等高级语法精确报 1-based 行号快速失败。
3. **前置安全校验**：CLI 在发请求前即拦截非法槽位（含误写 `audio` 提示改用 `refAudio`）与 `video.process` 非法 `subTool`。

---

## 七、Antigravity Skill（`.agents/skills/aigc-canvas/SKILL.md`）

精炼控制在 `<= 150` 行内，仅沉淀平台私有事实与协作纪律（严禁堆砌通用影视教材、严禁硬编码模型 ID 与价格）：
1. Windows PowerShell 5.1 调用与中文 UTF-8 文件传递纪律；
2. 双屏分工回执纪律（长文/表格只落画布，对话区只给 5–8 行回执）；
3. 先 `canvas digest` + `catalog models` 再动手，用 `key` 做蓝图幂等更新；
4. 扣费前必跑 `run --dry-run` 确认，严禁无人值守循环重跑，扩散正提示词禁写否定词；
5. `media pull` + 原生 `read_file` 亲眼审片 SOP 与 `image.process(edit)` + `canvas focus` 人机涂抹接力闭环。

---

## 八、Phase 2：MCP 薄壳演进预留

Phase 1 跑通真实创作闭环后，Phase 2 可直接复用 `scripts/aigc-cli/src/{config,http,blueprint}.mjs` 包装标准 stdio MCP Server（仅暴露 8 个粗粒度工具：`canvas_digest`、`canvas_inspect`、`canvas_apply`、`canvas_run`、`job_status`、`asset_upload`、`catalog_list`、`project_switch`）。

---

## 九、反回归红线核对

- **不破坏旧版工作台**：所有改动仅扩展 Flow 画布工作流接口与 SSE 事件，不影响 `/legacy`。
- **不破坏 CAS 与读侧投影**：`/ops` 走 `projectSaveLocks` + 递增 `version`；`/run-nodes` 与 `/build-timeline` 统一读侧合并 `nodeRuns`，不覆写运行态进 `graph_json`。
- **不虚标未接通能力**：模型清单实时读 `GET /api/models`；`video.process` 仅放行 `edit` / `enhance`；`image.process(crop)` 诚实报错。
- **无黑盒自动扣费**：`run` 具备 `--dry-run` 试算边界与 `402` 余额守卫，Skill 禁止无人值守自动重绘扣费。
