# AIGC 影视漫剧创作平台 — 设计规格

- **状态**：初稿（基线，可迭代）
- **日期**：2026-07-03
- **阶段**：原型 / 概念验证
- **定位**：面向 AIGC 影视漫剧创作者，从项目创建到分镜成品的全链路创作平台

> 本文档为初步设计基线，后续随产品认知深化可能调整。

---

## 1. 背景与目标

构建一个 AIGC 影视漫剧创作平台，集成大模型 API，支持创作者完成「项目 → 分集 → 分镜」三级结构的全链路创作。原型阶段以打通核心 happy path 为目标，同时架构上为多模式扩展、基础设施升级留好接口。

### 1.1 核心约束（已确认）

| 维度 | 决策 |
|---|---|
| 阶段 | 原型 / PoC，但需考虑扩展性 |
| 首个垂直切片 | 全流程 AI 生成（剧本→分镜→帧图/视频→成品） |
| 模型集成 | 国产供应商为主，可插拔适配层（具体供应商实现阶段定） |
| 算力管理 | 原型不重点做，仅留 Token 消耗记录与额度钩子 |
| 技术栈 | 后端 Java（Spring Boot）+ 前端 React + Vite + TypeScript |
| 用户模型 | 单用户，极简登录 |
| 基础设施 | SQLite + 本地文件系统 + 进程内异步，全部走可替换抽象 |

### 1.2 设计原则（源自产品框架）

1. **三级创作结构**：严格遵循「项目 → 分集 → 分镜」层级，不交叉。
2. **AI 辅助、人工主导**：所有 AI 产出均可编辑/替换，不强制使用 AI 结果。
3. **资产隔离**：项目内资源与个人资产库物理隔离，导入即复制，双向不同步。
4. **消耗全链路可追溯**：每次 AI 生成均记 Token 消耗并可回溯对应结果，无隐性消耗。

---

## 2. 总体架构

### 2.1 架构方案：项目=资产容器 + 可插拔「创作模式」

采用方案 C：项目持有资产与生成任务，「创作模式」为可插拔编排模板。当前 MVP 实现「全流程 AI 生成」一个模式，后续可新增「对话式创作」「素材增强」等模式而不动核心。

### 2.2 后端模块边界

```
com.aigc.platform
├── shared                    # 共享内核（跨子域基础能力）
│   ├── model                 # 模型适配层：ModelAdapter 接口 + 各供应商实现
│   ├── storage               # 存储抽象：AssetStorage 接口（LocalFileStorage / OssStorage）
│   ├── task                  # 异步任务：TaskRunner + Job 状态机 + 持久化
│   └── token                 # Token 记录：TokenRecorder（AOP 切面，自动记每次模型调用）
├── workshop                  # 创作工坊：项目/分集/分镜/剧本/项目内素材
├── library                   # 资产库：素材资产/作品成品（与项目隔离）
└── account                   # 账户中心：登录鉴权 + Token 总览/明细查询
```

**边界原则**：
- `workshop` 与 `library` 为独立子域，资产隔离通过显式「复制入库」操作实现（领域边界保证，非靠约定）。
- `shared/model` 是供应商唯一出入口；`workshop` 不直接调供应商 HTTP，只调 `ModelAdapter`。Token 记录、重试、切换供应商均收敛于此。
- `shared/token` 用 AOP 切面包住 `ModelAdapter.invoke()`，业务代码无感完成全链路消耗记录。

### 2.3 可替换抽象（换实现不换接口）

- 存储：`LocalFileStorage`（默认）→ `OssStorage`，业务无感。
- 数据库：SQLite（JPA 方言）→ Postgres，仅改配置。
- 任务：进程内 `TaskRunner`（DB 持久化 + 轮询调度）→ 后续消息队列。

### 2.4 前端结构（代码逻辑，UI 另行探讨）

```
src/
├── pages/
│   ├── login/                # 单用户登录
│   ├── workshop/             # 项目库 → 项目工作台 → 分集 → 分镜编辑
│   ├── library/              # 素材资产 / 作品成品
│   └── account/              # Token 总览 / 消耗明细
├── components/
├── api/                      # 统一 API 客户端（含 SSE/轮询拉取任务状态）
└── stores/
```

- 路由与三级创作结构对齐（详见 §6）。
- 服务端状态用 React Query，本地 UI 状态用 Zustand，不引入 Redux。
- 具体 UI / 界面布局留待后续单独探讨。

---

## 3. 领域模型与数据结构

### 3.1 实体关系

```
Project (项目)
 ├─ 1—* Setting        设定（角色/场景/道具/其他四类）
 │      └─ 1—* Asset   该设定对应的参考素材图（项目内）
 ├─ 1—* Script         项目级剧本（剧本化/续写/手动/上传）
 ├─ 1—* Episode        分集
 │      ├─ 1—1 Script   分集剧本（绑定）
 │      └─ 1—* Shot     分镜
 │             ├─ *—* Asset  匹配的角色/场景/道具素材（快照引用）
 │             └─ 1—* Output 帧图/短视频产出（草稿/定稿）
 └─ 1—* GenerationJob  项目维度的生成任务

Asset (素材，统一实体，scope 区分归属)
 ├─ scope=PROJECT → 归属某 Project，作为设定参考/分镜匹配
 └─ scope=LIBRARY → 归属用户，资产库原件
      ↑ 导入到项目时：复制成 scope=PROJECT 的新 Asset，
        source_library_asset_id 记录来源（仅溯源，不同步）

Output (成品) → 可保存至 Library 作品成品区（复制一份到 LIBRARY scope）
GenerationJob (生成任务) ─1—1→ TokenRecord
```

### 3.2 关键表字段

| 表 | 关键字段 |
|---|---|
| `project` | id, name, base_text, synopsis(JSON:世界观/势力/梗概/冲突), status, created_at |
| `setting` | id, project_id, category(ROLE/SCENE/PROP/OTHER), name, description |
| `script` | id, project_id, episode_id(nullable), scope(PROJECT/EPISODE), content, source(AI_SCRIPTIZE/AI_CONTINUE/MANUAL/UPLOAD) |
| `episode` | id, project_id, name, script_id, status, sort_order |
| `shot` | id, episode_id, sort_order, description, prompt, status, final_output_id |
| `asset` | id, scope(PROJECT/LIBRARY), project_id, category, name, file_ref, tags(JSON), source_library_asset_id |
| `output` | id, shot_id, type(FRAME/VIDEO), file_ref, status(DRAFT/FINAL), job_id |
| `generation_job` | id, type, target_type, target_id, status, provider, model_id, input(JSON), result(JSON), token_cost, error, timestamps |
| `token_record` | id, job_id, scene, token_count, occurred_at, result_file_ref |
| `user_account` | id, username, password_hash, token_balance |

### 3.3 资产隔离实现要点

- `Asset` 用 `scope` 字段统一两类，避免双套表；`source_library_asset_id` 仅溯源，**任何方向都不自动同步**——从数据模型层面锁死隔离规则。
- 导入 = 复制 `asset` 行 + 复制底层文件（`file_ref` 指向新副本），项目内编辑/删除物理上动不到库原件。
- 成品「保存至资产库」同理，复制一份 `output` 到 `LIBRARY` scope 的 `asset`。

### 3.4 分镜匹配素材快照

`shot` 与 `asset` 多对多，但分镜生成时 AI 匹配的是「那一刻的素材标签」，故关联表存匹配时的标签快照，避免后续素材标签变更影响历史分镜。

---

## 4. 核心流程与数据流

### 4.1 流程1｜建项目（AI 解析）

```
用户提交名称+基础文稿
  → 创建 Project(status=PARSING)
  → GenerationJob(type=PARSE_PROJECT) 入队
  → ModelAdapter(文本) 输出结构化 JSON：总纲 + 四类设定清单
  → 回写 project.synopsis + 批量 setting
  → Project(status=DRAFT) 返回用户预览编辑
  → 用户确认 → Project(status=ACTIVE)
```
失败则 Project 留在 PARSING、Job=FAILED，前端提示重试，不产生脏设定。

### 4.2 流程2｜剧本生产

项目级 / 分集级剧本。三种来源：AI 剧本化（可拆集，MVP 先单集）、AI 续写、手动编写。均落 `script` 表，`source` 标记来源。AI 调用走 GenerationJob + TokenRecord。

### 4.3 流程3｜素材生产

- AI 生成：GenerationJob(type=GENERATE_ASSET, 模态=图)，结果文件落 storage，建 `asset(scope=PROJECT)` 并关联对应 `setting`。
- 上传：直接落 storage + 建 asset。
- 库导入：复制库 asset 行 + 复制文件 → 项目 asset，`source_library_asset_id` 记源。

### 4.4 流程4｜分镜生成（复合 AI 步骤）

```
选中分集(已绑定分集剧本)
  → GenerationJob(type=SPLIT_STORYBOARD)
  → ModelAdapter(文本) 输入：分集剧本 + 该集涉及的设定/素材标签
  → 输出结构化 JSON：分镜数组 [{order, description, prompt, matchedAssetTags[]}]
  → 平台按 matchedAssetTags 匹配项目内 asset，写入 shot + shot_asset_snapshot(标签快照)
  → 设定标签在分镜文本中特殊标注（前端渲染）
```
一个 Job 产出多条 Shot。匹配阶段纯本地查库，不再调模型。

### 4.5 流程5｜分镜成品生成

```
单分镜 → 用户点「生成帧图/视频」
  → GenerationJob(type=GENERATE_FRAME | GENERATE_VIDEO)
  → ModelAdapter(图/视频) 输入：prompt + 参考素材
  → 产出 Output(status=DRAFT) 存该分集草稿库
  → 用户「定稿」→ Output(status=FINAL)，shot.final_output_id 指向它
```
可多次生成（多份 DRAFT），定稿唯一。

### 4.6 流程6｜成品沉淀

分镜定稿 / 分集成品 → 「保存至资产库」= 复制 output 文件 + 建 `asset(scope=LIBRARY, category=作品)`；同时支持本地下载。

### 4.7 贯穿切面｜Token

流程 1/2/3/4/5 每次调 ModelAdapter，AOP 自动写一条 `token_record(job_id, scene, token_count, result_file_ref)`。

### 4.8 GenerationJob 状态机

```
        ┌───────── retry(≤2, 指数退避) ─────────┐
        ↓                                       │
PENDING → RUNNING ──成功──→ SUCCEEDED
   │        │
   │        └──失败──→ FAILED ──重试耗尽──→ FAILED(终态)
   └──取消──→ CANCELLED
```

- **供应商异步**：图生视频类供应商多为「提交+轮询」。`ModelAdapter` 内部封装 submit→poll，对 `TaskRunner` 只暴露同步式 `invoke()`，Job 层不感知供应商异步细节。
- **执行模型**：进程内 `TaskRunner` 扫 PENDING Job → 标 RUNNING → 调 adapter → 写结果。DB 持久化保证进程重启后能恢复 RUNNING → 重跑或标记需人工处理。
- **前端感知**：Job 状态用 SSE 推送（或轻量轮询兜底），生成中展示进度，完成/失败即时反馈。

---

## 5. 模型适配层 + Token 消耗

### 5.1 ModelAdapter 接口（按模态归一）

```java
interface ModelAdapter {
  ModelResponse invoke(ModelRequest req);   // 同步式，内部封装供应商异步
}

record ModelRequest(
  Modality modality,         // TEXT / IMAGE / VIDEO
  String prompt,
  List<AssetRef> references, // 参考素材（图生视频、风格参考等）
  Map<String,Object> params, // 尺寸、时长、风格等
  String scene               // 消耗场景标签，直写 TokenRecord
);

record ModelResponse(
  String content,            // TEXT：文本/JSON；IMAGE/VIDEO：文件引用
  int tokenCount,            // 供应商返回的消耗（无则按规则估算）
  String providerTaskId      // 供应商侧任务号，便于排障
);
```

### 5.2 注册与路由

- 按 `(modality, providerKey)` 注册到 `AdapterRegistry`。
- 配置决定每个模态默认走哪个 provider，业务层只传 `modality`，不感知具体供应商。切换供应商改配置即可。
- 单个复合 Job（如分镜拆分）内部若需多模态（先文本后配图），由 Job 编排器依次调不同模态 adapter。

### 5.3 供应商实现（国产为主，MVP 先各模态接一个真供应商，其余留接口）

| 模态 | 候选默认供应商（可配置） | 用途 |
|---|---|---|
| TEXT | 智谱 GLM / 通义千问 / DeepSeek | 总纲解析、剧本化、分镜拆分 |
| IMAGE | 通义万相 / 即梦 / 智谱 CogView | 素材生成、分镜帧图 |
| VIDEO | 可灵 / 即梦 / Vidu | 分镜短视频 |

> 具体选哪家在实现阶段按可用性与价格定，架构不依赖具体供应商。每个 adapter 自带「submit→轮询」与失败重试封装。

### 5.4 Token 记录（AOP 切面，全链路无感）

```
@Around("execution(* ModelAdapter.invoke(..))")
  → 调用前：检查 user.token_balance 是否足够（不足抛 InsufficientTokenException）
  → 调用 adapter.invoke()
  → 成功：写 token_record(job_id, scene, token_count, result_file_ref)；扣减 token_balance
  → 失败：不扣 token（供应商未成功），记 job 失败原因
```

- `token_count` 优先用供应商返回值；不返回时按模态规则估算（文本按字符、图按张数、视频按时长），记录里标 `estimated=true`。
- `result_file_ref` 让「消耗明细 → 点开看原图/原文件」直接可回溯，满足「无隐性消耗」。
- 账户中心总览/明细查询直接读 `token_record` + 聚合。

### 5.5 配置与密钥

供应商 API Key、默认模型、模态路由存 `application.yml`（原型阶段）；后续可迁数据库。Key 不入库、不进前端。

---

## 6. 存储与资产管理

### 6.1 存储抽象（可替换）

```java
interface AssetStorage {
  String put(InputStream data, String contentType, String scope, String ownerKey);
  InputStream get(String fileRef);
  void delete(String fileRef);
  String previewUrl(String fileRef);   // 本地直链 / 后续 OSS 预签名
}
```

- 默认 `LocalFileStorage`，后续 `OssStorage` 实现同接口，业务零改动。
- `fileRef` 用逻辑路径（如 `project/{id}/asset/{uuid}.png`），不暴露物理绝对路径，迁移只搬对象不改引用。

### 6.2 本地文件目录组织

```
data/
├── project/{projectId}/
│   ├── asset/         项目内素材（含库导入的副本）
│   └── output/        分镜帧图/视频草稿与定稿
└── library/
    ├── asset/         资产库素材原件
    └── output/        从项目保存来的成品副本
```

按 scope + 归属隔离物理目录，与数据模型 `scope` 字段一一对应，隔离规则在文件层也成立。

### 6.3 资产操作流

- CRUD：标准增删改查；删除 asset 同步删底层文件（定稿被分镜引用时阻止删除并提示）。
- 标签：`asset.tags` 为 JSON 数组，支持按标签筛选；分镜匹配即按标签 + category 检索。
- 库→项目导入：`copyAssetToProject(libraryAssetId, projectId)` → 复制文件到 `project/{id}/asset/` + 新建 `asset(scope=PROJECT, source_library_asset_id=原id)`。之后两份独立。
- 成品→资产库：`saveOutputToLibrary(outputId)` → 复制文件到 `library/output/` + 新建 `asset(scope=LIBRARY)`。原 output 仍在分集草稿/定稿区。
- 预览：图片直接 `previewUrl`；视频取首帧作缩略图（生成时一并产出，避免实时抽帧）。

### 6.4 一致性

- 写：先写文件、成功后再写 DB；失败回滚删文件。
- 删：先标删 DB、后清文件，文件清理失败只记日志不阻断（DB 已无引用）。

---

## 7. 前端结构与交互（代码逻辑）

> 具体 UI / 界面布局留待后续单独探讨，本节仅定代码层面结构。

### 7.1 路由与页面层级

```
/login
/workshop                          项目库（卡片列表 + 新建）
/workshop/:projectId               项目工作台（Tab：剧本 / 素材 / 分集）
/workshop/:projectId/episode/:eid  分集详情（分镜列表 + 编辑）
/library                           资产库（Tab：素材资产 / 作品成品）
/account                           账户中心（Token 总览 / 消耗明细）
```

### 7.2 状态管理

- 服务端状态用 React Query（缓存 + 失效重取）。
- 本地 UI 状态用 Zustand。
- 不引入 Redux。

### 7.3 异步任务的前端感知

- 生成类操作提交后拿 `jobId`，用 SSE 订阅（或 3s 轮询兜底）Job 状态。
- 进行中：按钮 loading、列表项角标「生成中」；完成：刷新对应资源；失败：内联错误 + 重试按钮。
- 分镜批量拆分单 Job 产多 Shot，完成后整页刷新分镜列表。

---

## 8. 错误处理

- **模型调用失败**：adapter 内重试 ≤2 次（指数退避），耗尽后 Job=FAILED，前端内联提示 + 手动重试按钮。供应商未成功**不扣 Token**。
- **Token 不足**：AOP 切面调用前拦截，抛 `InsufficientTokenException`，前端弹窗提示，不发起 Job。
- **复合 Job（分镜拆分）部分失败**：MVP 走**全有或全无**——AI 返回 JSON 解析/结构校验失败则整 Job FAILED，不落半截 Shot；成功才批量写库。防脏数据。
- **存储与 DB 不一致**：写时「先文件后 DB，失败删文件」；删时「先标删 DB 后清文件」，文件清理失败只记日志不阻断。
- **供应商超时**：Job 超时阈值（可配置，视频类放宽），超时标 FAILED。
- **统一错误信封**：REST 一律返回 `{code, message, detail}`，前端按 code 路由提示（如 TOKEN_INSUFFICIENT、JOB_FAILED、NOT_FOUND）。

---

## 9. 测试策略

- **单元测试**：领域逻辑（资产隔离复制规则、分镜匹配快照、Token 估算、Job 状态机迁移）。adapter 全 mock。
- **契约测试**：为 `ModelAdapter` 定义契约测试套件，保证每个真供应商实现符合同一行为契约（输入/输出/异常）。
- **集成测试**：用 `MockModelAdapter`（返回预设结构化 JSON）跑通端到端主链路——建项目解析 → 剧本 → 素材 → 分镜拆分 → 帧图生成 → 成品入库。验证 Token 记录、资产隔离、文件落地。
- **存储测试**：`LocalFileStorage` 真实读写/删往返。
- **不进 CI**：真实供应商调用（花钱、不稳），仅手动验收；CI 全程用 Mock。

> 关键设计点：`MockModelAdapter` 是开发期与测试期主力，整条链路不依赖真供应商即可跑通与回归，真供应商仅在接入时手动验证。

---

## 10. 范围

### 10.1 MVP（本 spec 范围）

- 登录（单用户极简）
- 建项目：基础文稿 → AI 解析生成总纲 + 四类设定 → 确认入库
- 剧本：单集 AI 剧本化 / 手动编写（CRUD）
- 素材：AI 生成 / 上传 / 资产库导入（含隔离副本规则）+ 四类分类 + 标签
- 分集：CRUD + 制作状态
- 分镜：AI 拆镜头 + 素材匹配 + 提示词生成 → 用户编辑 → 单分镜生成帧图/视频 → 草稿/定稿
- 成品：保存至资产库作品成品区 + 本地下载
- 资产库：素材/成品两类，CRUD + 预览
- Token：总览 + 消耗明细（场景 + 数量 + 结果回链 + 筛选）
- 跨切面：资产隔离、Token 全链路记录

### 10.2 Phase 2（后续 spec）

- 分集连贯时间轴预览 + 时长调整/排序
- 大文稿批量多集拆分生成
- 素材高级检索、分组移动
- 多模式扩展（对话式 / 素材增强）
- 配额管控、多用户协作
- 具体界面 UI 设计（另行探讨）

---

## 11. 未决事项 / 待后续明确

- 各模态具体选用的国产供应商（实现阶段按可用性与价格定）。
- 前端具体 UI / 界面布局（后续单独探讨）。
- 单用户登录的鉴权方式细节（原型阶段极简，如本地账户 or 固定配置用户）。
- Token 余额的初始值与充值机制（原型阶段可配置初始额度）。
