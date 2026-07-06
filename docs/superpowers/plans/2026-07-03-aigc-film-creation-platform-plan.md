# AIGC 影视漫剧创作平台 — 实现计划

- **关联 Spec**：[2026-07-03-aigc-film-creation-platform-design.md](../specs/2026-07-03-aigc-film-creation-platform-design.md)
- **日期**：2026-07-03
- **目标**：按 spec 实现 MVP，打通「项目→分集→分镜」全流程 AI 生成垂直切片

---

## 实现策略

- **后端先行 + 垂直切片**：每个阶段产出可独立验证的功能单元，优先打通后端骨架与 Mock 链路，再补前端。
- **Mock 优先**：`MockModelAdapter` 贯穿全程，真供应商仅在最后手动接入验证。
- **每阶段交付物**：可运行的代码 + 单元/集成测试 + 简要验证方式。
- **依赖关系**：阶段编号即推荐实现顺序；同阶段内任务可并行。

---

## 阶段 0：后端工程脚手架

**目标**：Spring Boot 工程可启动，基础设施就位。

### 任务
- 0.1 初始化 Spring Boot 3 项目（Maven/Gradle），JDK 17+
- 0.2 引入依赖：Spring Web、Spring Data JPA、SQLite JDBC driver、Spring AOP、Lombok、Validation
- 0.3 配置 `application.yml`：SQLite 数据源（`jdbc:sqlite:data/app.db`）、JPA `hibernate.ddl-auto=update`、文件存储根目录 `data/`
- 0.4 全局异常处理 + 统一错误信封 `{code, message, detail}`（`GlobalExceptionHandler`）
- 0.5 包结构搭建：`shared / workshop / library / account` 四个子域包
- 0.6 基础配置类：CORS、Jackson（JSON 序列化兼容 SQLite JSON 字段）

### 交付物
- `mvn spring-boot:run` 可启动，访问健康检查 200
- 统一错误信封单元测试

---

## 阶段 1：共享内核 — 存储与任务

**目标**：存储抽象、异步任务引擎、Job 状态机就位（暂不含模型层）。

### 任务
- 1.1 `AssetStorage` 接口 + `LocalFileStorage` 实现（put/get/delete/previewUrl）
  - 逻辑路径规则：`{scope}/{ownerKey}/{category}/{uuid}.{ext}`
  - 单元测试：写/读/删往返，文件不存在时异常
- 1.2 `GenerationJob` 实体 + Repository（字段见 spec §3.2）
- 1.3 Job 状态机枚举：`PENDING / RUNNING / SUCCEEDED / FAILED / CANCELLED`
- 1.4 `TaskRunner`：轮询 `PENDING` Job → 标 `RUNNING` → 执行 → 写结果/失败
  - `@Scheduled` 固定间隔扫描
  - 重试 ≤2 次指数退避（1s → 2s）
  - 超时阈值（可配置，默认文本 60s / 视频 300s）
  - DB 持久化，进程重启后 `RUNNING` 标记需人工处理（转 `FAILED` 并记原因）
- 1.5 Job 执行器抽象 `JobHandler` 接口 + `JobHandlerRegistry`（按 `type` 路由）

### 交付物
- TaskRunner 单元测试：mock handler 跑通 PENDING→SUCCEEDED、失败重试、超时
- LocalFileStorage 单元测试

---

## 阶段 2：共享内核 — 模型适配层 + Token

**目标**：`ModelAdapter` 接口 + Mock 实现 + Token AOP 切面。

### 任务
- 2.1 `ModelRequest` / `ModelResponse` / `Modality` / `AssetRef` 数据结构
- 2.2 `ModelAdapter` 接口
- 2.3 `AdapterRegistry`：按 `(modality, providerKey)` 注册，按 modality 路由默认 provider
- 2.4 `MockModelAdapter`：按 modality 返回预设响应
  - TEXT：返回结构化 JSON（可配模板：总纲模板、分镜数组模板等）
  - IMAGE：返回测试图片文件引用
  - VIDEO：返回测试视频文件引用
  - tokenCount 返回固定值
- 2.5 `TokenRecorder` AOP 切面：`@Around` 包住 `ModelAdapter.invoke()`
  - 调用前检查 `token_balance`，不足抛 `InsufficientTokenException`
  - 成功：写 `token_record` + 扣减 `token_balance`
  - 失败：不扣 token
  - 估算逻辑：供应商未返回时按模态估算并标 `estimated=true`
- 2.6 `TokenRecord` 实体 + Repository

### 交付物
- MockModelAdapter 契约测试套件
- TokenRecorder 单元测试：成功扣减、失败不扣、余额不足拦截

---

## 阶段 3：账户子域 — 登录与 Token 查询

**目标**：单用户登录鉴权 + Token 总览/明细。

### 任务
- 3.1 `UserAccount` 实体 + Repository
- 3.2 初始化：应用启动时若无线程账户，创建默认账户（用户名/密码可配置，初始 token_balance 可配置）
- 3.3 极简鉴权：登录返回 JWT（或简单 session token），`AuthFilter` 校验
- 3.4 `AccountController`：
  - `POST /api/login` → 返回 token
  - `GET /api/account/token/overview` → 剩余/今日消耗/本月消耗
  - `GET /api/account/token/records` → 分页明细，支持按时间范围 + 场景筛选
  - `GET /api/account/token/records/{id}/result` → 查看 result_file_ref 对应文件

### 交付物
- 登录 + Token 查询接口集成测试
- 余额不足时模型调用被拦截的集成测试

---

## 阶段 4：创作工坊 — 项目与设定

**目标**：项目库 CRUD + 建项目 AI 解析流程。

### 任务
- 4.1 `Project` 实体 + Repository（`synopsis` 用 JSON 字段存总纲）
- 4.2 `Setting` 实体 + Repository（category 枚举 ROLE/SCENE/PROP/OTHER）
- 4.3 `ProjectController`：
  - `GET /api/workshop/projects`（列表 + 名称搜索）
  - `POST /api/workshop/projects`（提交名称+基础文稿，触发解析）
  - `GET /api/workshop/projects/{id}`
  - `PUT /api/workshop/projects/{id}`（编辑总纲/确认入库）
  - `DELETE /api/workshop/projects/{id}`
- 4.4 `ParseProjectJobHandler`：调 `ModelAdapter(TEXT)` 解析文稿 → 写 `synopsis` + 批量 `setting` → Project 转 DRAFT
  - 失败：Project 留 PARSING，Job=FAILED，不产生脏设定
- 4.5 `SettingController`：设定 CRUD（编辑/删除）

### 交付物
- 建项目→AI解析→确认入库 全链路集成测试（Mock adapter）
- 项目列表/删除测试

---

## 阶段 5：创作工坊 — 剧本

**目标**：剧本 CRUD + AI 剧本化/续写 + 手动编写。

### 任务
- 5.1 `Script` 实体 + Repository（scope=PROJECT/EPISODE，source 枚举）
- 5.2 `ScriptController`：
  - 项目级剧本 CRUD
  - `POST /api/workshop/projects/{pid}/scripts/ai-scriptize`（AI 剧本化，MVP 单集）
  - `POST /api/workshop/scripts/{id}/ai-continue`（AI 续写）
  - 手动编写 = 直接 PUT content
- 5.3 `ScriptizeJobHandler` / `ContinueScriptJobHandler`

### 交付物
- 剧本三种来源集成测试（Mock adapter）

---

## 阶段 6：创作工坊 — 素材（项目内）

**目标**：项目内素材 CRUD + 三种生产方式 + 标签 + 四类分类。

### 任务
- 6.1 `Asset` 实体 + Repository（scope=PROJECT，category，tags JSON，file_ref，source_library_asset_id）
- 6.2 `AssetController`（项目维度）：
  - `GET /api/workshop/projects/{pid}/assets`（按 category / tag 筛选）
  - `POST /api/workshop/projects/{pid}/assets/upload`（手动上传）
  - `POST /api/workshop/projects/{pid}/assets/generate`（AI 生成，关联 setting）
  - `POST /api/workshop/projects/{pid}/assets/import-from-library`（库导入 = 复制）
  - CRUD（编辑/删除，删除时校验是否被分镜引用）
- 6.3 `GenerateAssetJobHandler`：调 IMAGE adapter → 落 storage → 建 asset
- 6.4 库导入逻辑：复制文件 + 复制 asset 行（source_library_asset_id 记源）

### 交付物
- 素材三种生产方式 + 标签筛选 + 隔离副本规则测试

---

## 阶段 7：创作工坊 — 分集与分镜

**目标**：分集 CRUD + 分镜 AI 拆分 + 编辑 + 素材匹配快照。

### 任务
- 7.1 `Episode` 实体 + Repository（绑定 1 份分集剧本，status，sort_order）
- 7.2 `Shot` 实体 + Repository（description, prompt, status, final_output_id）
- 7.3 `shot_asset_snapshot` 关联表（分镜-素材多对多 + 标签快照）
- 7.4 `EpisodeController`：分集 CRUD + 制作状态标记
- 7.5 `ShotController`：
  - `POST /api/workshop/episodes/{eid}/shots/ai-split`（AI 拆分分镜）
  - `GET /api/workshop/episodes/{eid}/shots`（列表）
  - `PUT /api/workshop/shots/{id}`（编辑描述/提示词）
  - 分镜关联素材增删
  - 拖拽排序（更新 sort_order）
- 7.6 `SplitStoryboardJobHandler`：
  - 调 TEXT adapter，输入分集剧本 + 涉及设定/素材标签
  - 输出分镜数组 JSON
  - 按标签本地匹配 asset，写 shot + snapshot
  - 全有或全无：JSON 解析失败整 Job FAILED

### 交付物
- 分镜 AI 拆分 + 素材匹配 + 编辑 + 排序集成测试（Mock adapter）

---

## 阶段 8：创作工坊 — 成品生成与定稿

**目标**：单分镜生成帧图/视频 + 草稿/定稿 + 成品沉淀。

### 任务
- 8.1 `Output` 实体 + Repository（type=FRAME/VIDEO，status=DRAFT/FINAL，job_id）
- 8.2 `OutputController`：
  - `POST /api/workshop/shots/{id}/generate-frame`
  - `POST /api/workshop/shots/{id}/generate-video`
  - `GET /api/workshop/shots/{id}/outputs`（草稿列表）
  - `PUT /api/workshop/outputs/{id}/finalize`（定稿，shot.final_output_id 指向它）
  - `POST /api/workshop/outputs/{id}/save-to-library`（成品入库）
  - 本地下载接口
- 8.3 `GenerateFrameJobHandler` / `GenerateVideoJobHandler`
  - 调 IMAGE/VIDEO adapter，prompt + 参考素材
  - 产出 Output(DRAFT)
- 8.4 成品入库：复制文件到 library/output + 建 asset(scope=LIBRARY)

### 交付物
- 生成→草稿→定稿→入库 全链路集成测试（Mock adapter）
- 多次生成多草稿、定稿唯一性测试

---

## 阶段 9：资产库子域

**目标**：资产库素材/成品 CRUD + 预览，与项目隔离。

### 任务
- 9.1 `LibraryController`：
  - `GET /api/library/assets`（按 category/tag 筛选，scope=LIBRARY）
  - `POST /api/library/assets/upload`（本地上传入库）
  - `POST /api/library/assets/generate`（AI 生成入库）
  - CRUD + 预览
- 9.2 作品成品区：从工坊 save-to-library 的 asset（category=作品），按项目/分集维度展示
- 9.3 隔离校验：库 asset 编辑/删除不影响已导入项目副本（集成测试验证）

### 交付物
- 资产库完整 CRUD + 隔离规则验证测试

---

## 阶段 10：前端工程脚手架

**目标**：React + Vite + TS 可运行，基础设施就位。

### 任务
- 10.1 初始化 Vite + React + TS 项目（`frontend/` 目录）
- 10.2 依赖：React Query、Zhoustand、React Router、Axios、Ant Design（或等价 UI 库，待 UI 设计时定）
- 10.3 API 客户端 `src/api/`：统一 baseURL、请求拦截（注入 auth token）、错误信封解析
- 10.4 SSE/轮询工具：Job 状态订阅 hook `useJobStatus(jobId)`
- 10.5 路由骨架 + 鉴权守卫
- 10.6 全局布局（导航：创作工坊 / 资产库 / 账户中心）

### 交付物
- `npm run dev` 可启动，路由可切换，登录页可调后端

---

## 阶段 11：前端 — 账户中心

**目标**：登录 + Token 总览/明细页。

### 任务
- 11.1 登录页 → 调 `/api/login` → 存 token → 跳转工坊
- 11.2 Token 总览页：剩余/今日/本月消耗
- 11.3 消耗明细页：分页表格 + 时间/场景筛选 + 点击查看结果文件

### 交付物
- 登录到 Token 查看完整流程可走通

---

## 阶段 12：前端 — 创作工坊

**目标**：项目库 → 项目工作台 → 分集 → 分镜编辑器全链路 UI。

### 任务
- 12.1 项目库：卡片列表 + 搜索 + 新建（基础文稿表单）
- 12.2 项目创建流程：提交 → 展示 AI 解析中的 Job 状态 → 预览总纲/设定 → 编辑确认入库
- 12.3 项目工作台：Tab 切换（剧本/素材/分集）
  - 剧本 Tab：列表 + AI 剧本化/续写/手动编辑
  - 素材 Tab：四类分类筛选 + 标签 + 上传/AI生成/库导入 + CRUD
  - 分集 Tab：分集列表 + 状态标记 + CRUD
- 12.4 分集详情页：分镜列表（可拖拽排序）+ AI 拆分 + 单分镜编辑面板
  - 分镜编辑：描述/提示词/关联素材/草稿历史/定稿/生成帧图视频
  - 设定标签高亮（按 category 着色）
- 12.5 成品操作：保存至资产库 / 本地下载

### 交付物
- 从建项目到分镜定稿的完整前端流程可走通（Mock adapter 后端）

---

## 阶段 13：前端 — 资产库

**目标**：资产库素材/成品管理 UI。

### 任务
- 13.1 素材资产 Tab：列表 + 上传/AI生成 + CRUD + 预览
- 13.2 作品成品 Tab：按项目/分集维度展示 + 预览/下载/重命名/删除

### 交付物
- 资产库完整 UI 可用

---

## 阶段 14：端到端集成 + 真供应商接入

**目标**：Mock 全链路回归 + 接入一个真供应商验证。

### 任务
- 14.1 端到端集成测试（Mock adapter）：
  - 建项目解析 → 剧本 → 素材 → 分镜拆分 → 帧图生成 → 成品入库
  - 验证 Token 记录、资产隔离、文件落地
- 14.2 真供应商接入（各模态选一个）：
  - TEXT：智谱/通义/DeepSeek 选一
  - IMAGE：通义万相/即梦/CogView 选一
  - VIDEO：可灵/即梦/Vidu 选一
  - 实现对应 adapter（含 submit→poll），手动验证
- 14.3 SSE Job 状态推送：后端 SSE 端点 + 前端订阅（替代/补充轮询）
- 14.4 部署文档：本地运行步骤、配置说明

### 交付物
- 端到端 Mock 回归测试通过
- 至少一个真供应商各模态可调通（手动验证记录）
- 可本地运行的开发环境

---

## 依赖关系图

```
阶段0 (脚手架)
  ↓
阶段1 (存储/任务) → 阶段2 (模型/Token)
  ↓                    ↓
阶段3 (账户) ←─────────┘
  ↓
阶段4 (项目/设定) → 阶段5 (剧本) → 阶段6 (素材)
  ↓                                      ↓
阶段7 (分集/分镜) ←───────────────────────┘
  ↓
阶段8 (成品生成)
  ↓
阶段9 (资产库)
  ↓
阶段10 (前端脚手架) → 阶段11 (账户UI) → 阶段12 (工坊UI) → 阶段13 (资产库UI)
  ↓
阶段14 (集成 + 真供应商)
```

---

## 风险与注意事项

1. **SQLite + JPA JSON 字段**：SQLite 无原生 JSON 类型，用 TEXT 存 + Jackson 序列化，需验证 Hibernate 方言兼容性（阶段0优先验证）。
2. **进程内 TaskRunner 并发**：原型阶段单线程串行执行 Job 即可，避免并发复杂度；后续换队列再考虑并发。
3. **供应商 API 差异**：各供应商「提交+轮询」模式差异大，adapter 实现需各自处理；Mock 优先保证主链路不阻塞。
4. **前端 UI 库选型**：本计划未定死 UI 库，待 UI 设计探讨时确定（Ant Design / shadcn 等）。
5. **文件一致性**：严格遵循「先文件后 DB，失败删文件」原则，阶段1打好基础后续复用。
