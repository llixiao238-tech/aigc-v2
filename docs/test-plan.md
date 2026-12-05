# AIGC 影视创作平台 — 测试计划

> 版本：0.1.0 | 编写日期：2026-07-12

---

## 1. 项目概述

AIGC 影视创作平台是一个 AI 驱动的影视/漫画创作工具，用户可通过自然语言描述创建项目，利用 AI 完成剧本生成、设定提取、分镜拆分、图像生成、视频生成、剧集合成等全流程创作。

### 1.1 技术栈

| 层级 | 技术 |
|------|------|
| 前端 | React 18 + TypeScript + Vite + TanStack Query + Zustand + React Router 6 + Three.js + Motion |
| 后端 | Spring Boot 3.4 + Spring Data JPA + SQLite + Lombok + JAVE2(FFmpeg) |
| AI 模型 | 火山引擎 Ark (文本：doubao-seed-2.0-mini / 图像：doubao-seedream-5-0 / 视频：doubao-seedance-2-0) |
| 存储 | 本地文件系统 (LocalFileStorage) |
| 数据库 | SQLite (WAL 模式, busy_timeout=30000) |

### 1.2 系统架构

```
┌─────────────────────────────────────────────────┐
│                    前端 (React)                   │
│  LoginPage / WorkshopPage / ProjectWorkspace     │
│  EpisodeDetail / DirectorConsole / LibraryPage   │
│  AccountPage                                     │
└────────────────────┬────────────────────────────┘
                     │ HTTP / REST API
┌────────────────────▼────────────────────────────┐
│              后端 (Spring Boot)                   │
│  ┌──────────┐ ┌──────────┐ ┌──────────────────┐ │
│  │ Account  │ │ Workshop │ │   Shared          │ │
│  │ 模块     │ │ 模块     │ │ (Storage/Task/   │ │
│  │          │ │          │ │  Model/Token)     │ │
│  └──────────┘ └──────────┘ └──────────────────┘ │
│         │           │              │              │
│    AuthInterceptor  JobHandler   ModelAdapter    │
│    TokenRecorder    TaskRunner   AdapterRegistry  │
└────────────────────┬────────────────────────────┘
                     │
        ┌────────────┼────────────┐
        ▼            ▼            ▼
   SQLite DB    Local FS    火山引擎 Ark API
```

---

## 2. 测试范围

### 2.1 测试范围内

| 模块 | 范围 |
|------|------|
| 前端页面 | 登录页、工作坊首页、项目工作区、剧集详情、导演控制台、媒体库、账户页 |
| 前端组件 | Layout、GenerateImageModal、PillNav、SideRays、TiltedCard、Motion 动画组件 |
| 前端状态 | Zustand auth store、TanStack Query 缓存与轮询 |
| 后端 API | 全部 Controller 层接口（Account / Project / Script / Episode / Shot / Asset / Output / Library / Job / File / Health） |
| 后端业务 | Service 层全部业务逻辑 |
| 异步任务 | 全部 JobHandler（ParseProject / Scriptize / ContinueScript / SplitStoryboard / GenerateFrame / GenerateVideo / GenerateAsset / ComposeEpisode） |
| AI 模型适配 | OpenAITextModelAdapter / ArkImageModelAdapter / ArkVideoModelAdapter / Mock 适配器 |
| 基础设施 | 认证拦截器 / Token 计费 / 文件存储 / 任务调度 / 异常处理 |

### 2.2 测试范围外

| 项目 | 原因 |
|------|------|
| 第三方 SDK 内部逻辑 | 火山引擎 Ark API 属外部服务，不测其内部 |
| 浏览器兼容性 | 原型阶段，暂不做全浏览器矩阵测试 |
| 性能压测 | 原型阶段，暂不做大规模并发压测 |
| 安全渗透测试 | 原型阶段，仅做基本安全验证 |

---

## 3. 测试策略

### 3.1 测试层级

```
┌─────────────────────────────────┐
│     E2E 测试 (端到端)           │  ← 关键业务流程验证
├─────────────────────────────────┤
│     集成测试 (Integration)      │  ← API 接口 + 组件协作
├─────────────────────────────────┤
│     单元测试 (Unit)             │  ← 函数/方法级别验证
└─────────────────────────────────┘
```

### 3.2 测试类型分布

| 测试类型 | 占比 | 目标 |
|----------|------|------|
| 单元测试 | 40% | 核心业务逻辑、数据转换、状态管理 |
| 集成测试 | 35% | API 接口正确性、组件间协作、数据库交互 |
| E2E 测试 | 15% | 用户核心流程端到端验证 |
| 回归测试 | 10% | 缺陷修复验证、已知问题复现 |

---

## 4. 功能模块测试详细设计

### 4.1 账户与认证模块

#### 4.1.1 登录功能

| 编号 | 测试项 | 前置条件 | 测试步骤 | 预期结果 | 优先级 |
|------|--------|----------|----------|----------|--------|
| AUTH-001 | 正常登录 | 系统存在默认账户 admin/admin123 | 输入正确用户名和密码，点击登录 | 跳转至工作坊首页，localStorage 存储有效 token | P0 |
| AUTH-002 | 空用户名登录 | - | 用户名留空，点击登录 | 前端提示用户名不能为空，不发请求 | P1 |
| AUTH-003 | 空密码登录 | - | 密码留空，点击登录 | 前端提示密码不能为空，不发请求 | P1 |
| AUTH-004 | 错误密码登录 | - | 输入正确用户名但错误密码 | 返回 401，提示用户名或密码错误 | P0 |
| AUTH-005 | 不存在的用户登录 | - | 输入不存在的用户名 | 返回 401，提示用户名或密码错误 | P1 |
| AUTH-006 | Token 过期访问 | Token 已过期 | 携带过期 token 访问任意 API | 返回 401，前端跳转至登录页 | P0 |

#### 4.1.2 认证拦截器

| 编号 | 测试项 | 测试步骤 | 预期结果 | 优先级 |
|------|--------|----------|----------|--------|
| AUTH-007 | 无 Token 访问受保护接口 | 不带 Authorization 头访问 /api/projects | 返回 401 | P0 |
| AUTH-008 | 无效 Token 访问 | 携带无效 JWT 访问受保护接口 | 返回 401 | P0 |
| AUTH-009 | 有效 Token 访问 | 携带有效 JWT 访问受保护接口 | 正常返回数据 | P0 |
| AUTH-010 | 白名单路径跳过认证 | 访问 /api/auth/login、/health | 不需要 token 即可访问 | P0 |

#### 4.1.3 账户管理

| 编号 | 测试项 | 测试步骤 | 预期结果 | 优先级 |
|------|--------|----------|----------|--------|
| AUTH-011 | 查看 Token 总览 | 登录后访问账户页 | 显示当前余额、今日消费、本月消费 | P1 |
| AUTH-012 | Token 消耗明细查询 | 选择时间范围和场景筛选 | 返回分页的消耗记录列表 | P1 |
| AUTH-013 | 登出 | 点击登出按钮 | 清除本地 token，跳转至登录页 | P0 |

---

### 4.2 项目管理模块

#### 4.2.1 项目 CRUD

| 编号 | 测试项 | 测试步骤 | 预期结果 | 优先级 |
|------|--------|----------|----------|--------|
| PROJ-001 | 创建项目（输入描述） | 输入项目描述（如"一个关于太空探险的短片"），点击创建 | 创建成功，跳转至项目工作区，自动触发 AI 解析任务 | P0 |
| PROJ-002 | 创建项目（空描述） | 不输入描述直接创建 | 前端验证提示描述不能为空 | P1 |
| PROJ-003 | 查看项目列表 | 进入工作坊首页 | 正确显示所有项目卡片（封面、标题、描述、状态） | P0 |
| PROJ-004 | 查看项目详情 | 点击项目卡片 | 跳转至项目工作区，显示项目完整信息（设定、分集数量） | P0 |
| PROJ-005 | 编辑项目 | 修改项目标题或描述 | 保存成功，界面即时更新 | P1 |
| PROJ-006 | 删除项目 | 点击删除按钮，确认删除 | 项目及关联的设定、分集、素材、成品全部删除 | P0 |
| PROJ-007 | 删除项目 — 级联验证 | 删除含有多集多分镜的项目 | 所有关联数据（Episode、Shot、Script、Asset、Output）均被清理 | P0 |

#### 4.2.2 项目 AI 解析（ParseProjectJobHandler）

| 编号 | 测试项 | 测试步骤 | 预期结果 | 优先级 |
|------|--------|----------|----------|--------|
| PROJ-008 | AI 解析正常完成 | 创建项目后等待解析完成 | 自动生成剧本、提取角色/场景/道具设定、创建分集 | P0 |
| PROJ-009 | AI 解析 — LLM 返回异常格式 | 模拟 LLM 返回非 JSON 内容 | 任务标记为 FAILED，不损坏已有数据 | P0 |
| PROJ-010 | AI 解析 — LLM 超时 | 模拟 LLM 响应超时 | 任务标记为 FAILED，错误信息记录 | P1 |
| PROJ-011 | AI 解析 — Markdown 代码块包裹 | LLM 返回 ```json...``` 格式 | 正确剥离 Markdown 代码块，解析成功 | P0 |

---

### 4.3 剧本模块

#### 4.3.1 剧本管理

| 编号 | 测试项 | 测试步骤 | 预期结果 | 优先级 |
|------|--------|----------|----------|--------|
| SCRP-001 | 查看剧本列表 | 进入项目工作区，切换到剧本视图 | 按作用域显示剧本列表 | P0 |
| SCRP-002 | 手动创建剧本 | 点击新增，填写剧本内容 | 创建成功，列表更新 | P1 |
| SCRP-003 | 从文件上传剧本 | 上传 .docx 文件 | 使用 mammoth 解析文档内容，创建剧本 | P1 |
| SCRP-004 | 上传非 docx 文件 | 上传 .pdf 或 .txt | 前端提示仅支持 docx 格式 | P2 |

#### 4.3.2 AI 剧本处理

| 编号 | 测试项 | 测试步骤 | 预期结果 | 优先级 |
|------|--------|----------|----------|--------|
| SCRP-005 | AI 剧本化（Scriptize） | 点击 AI 剧本化按钮 | 触发异步任务，完成后生成结构化剧本 | P0 |
| SCRP-006 | AI 续写剧本 | 选择已有剧本，点击续写 | 触发异步任务，在原剧本后追加续写内容 | P0 |
| SCRP-007 | AI 提取设定 | 点击提取设定按钮 | 同步返回角色/场景/道具设定结构化数据 | P0 |
| SCRP-008 | 生成提示词灵感 | 点击生成灵感按钮 | 结合项目信息返回提示词建议 | P1 |
| SCRP-009 | 续写 — deepseek reasoning_content 回退 | 模拟 content 为空但 reasoning_content 有值 | 正确从 reasoning_content 提取内容 | P0 |
| SCRP-010 | 剧本化 — 多集拆分 | 输入含多集结构的剧本 | 正确拆分为多个 Episode | P1 |

---

### 4.4 分集模块

| 编号 | 测试项 | 测试步骤 | 预期结果 | 优先级 |
|------|--------|----------|----------|--------|
| EP-001 | 查看分集列表 | 进入项目工作区 | 显示所有分集（标题、描述） | P0 |
| EP-002 | 手动创建分集 | 填写标题和描述，创建 | 新分集出现在列表 | P1 |
| EP-003 | 编辑分集 | 修改分集标题或描述 | 更新成功 | P1 |
| EP-004 | 删除分集 | 点击删除，确认 | 分集及其关联分镜/成品被删除 | P0 |
| EP-005 | 删除分集 — 空分集 | 删除无关联数据的分集 | 删除成功，无副作用 | P1 |
| EP-006 | 剧集拼接（ComposeEpisode） | 选择分集，点击拼接 | 触发异步任务，使用 FFmpeg 拼接视频 | P0 |
| EP-007 | 拼接 — 无可用视频 | 分集下无已生成视频的分镜 | 任务标记 FAILED，提示无可用视频 | P1 |
| EP-008 | 拼接 — FFmpeg 处理失败 | 模拟视频文件损坏 | 任务标记 FAILED，错误信息记录 | P0 |

---

### 4.5 分镜模块

#### 4.5.1 分镜 CRUD

| 编号 | 测试项 | 测试步骤 | 预期结果 | 优先级 |
|------|--------|----------|----------|--------|
| SHOT-001 | 查看分集分镜列表 | 进入剧集详情页 | 显示分镜列表（标题、描述、标签） | P0 |
| SHOT-002 | 手动新增分镜 | 点击新增，填写信息 | 新分镜出现在列表末尾 | P1 |
| SHOT-003 | 编辑分镜 | 修改分镜描述/标签 | 更新成功 | P1 |
| SHOT-004 | 删除单个分镜 | 点击删除按钮 | 分镜从列表移除 | P1 |
| SHOT-005 | 批量删除分镜 | 勾选多个分镜，批量删除 | 所有选中分镜被删除 | P0 |
| SHOT-006 | 拖拽排序分镜 | 拖拽分镜到新位置 | 顺序更新，序号重新排列 | P1 |

#### 4.5.2 AI 分镜处理

| 编号 | 测试项 | 测试步骤 | 预期结果 | 优先级 |
|------|--------|----------|----------|--------|
| SHOT-007 | AI 生成分镜计划 | 点击生成分镜计划 | 同步调用 LLM，返回标题列表 | P0 |
| SHOT-008 | AI 拆分分镜（SplitStoryboard） | 点击拆分分镜 | 触发异步任务，完成后生成完整分镜 | P0 |
| SHOT-009 | 拆分 — LLM 返回非法格式 | 模拟 LLM 返回非 JSON | 任务 FAILED，不产生脏数据 | P0 |

#### 4.5.3 分镜素材绑定

| 编号 | 测试项 | 测试步骤 | 预期结果 | 优先级 |
|------|--------|----------|----------|--------|
| SHOT-010 | 查看分镜已绑定素材 | 进入分镜详情 | 显示当前分镜关联的素材 ID 列表 | P1 |
| SHOT-011 | 导入项目设定素材到分镜 | 从设定库选择素材绑定 | 素材关联成功，快照记录 | P0 |
| SHOT-012 | 从设定库导入设定素材 | 从全局设定库选择素材绑定 | 素材关联成功 | P1 |

---

### 4.6 素材模块

#### 4.6.1 素材管理

| 编号 | 测试项 | 测试步骤 | 预期结果 | 优先级 |
|------|--------|----------|----------|--------|
| ASSET-001 | 查询素材列表 | 进入素材管理区 | 按类别/标签筛选，返回素材列表 | P0 |
| ASSET-002 | 手动上传素材 | 上传图片/视频文件 | 文件存储到本地，素材记录创建 | P1 |
| ASSET-003 | 编辑素材 | 修改素材名称/标签 | 更新成功 | P1 |
| ASSET-004 | 删除素材 | 点击删除 | 素材记录和文件均被删除 | P0 |
| ASSET-005 | 从资产库导入 | 选择资产库素材导入项目 | 创建素材引用，不复制文件 | P1 |

#### 4.6.2 AI 生成素材

| 编号 | 测试项 | 测试步骤 | 预期结果 | 优先级 |
|------|--------|----------|----------|--------|
| ASSET-006 | AI 生成设定图片（单个） | 选择设定，点击生成图片 | 触发异步任务，后端构建完整 prompt（风格前缀 + 描述 + 类别后缀 + 约束），生成图片 | P0 |
| ASSET-007 | AI 批量生成设定图片 | 批量选择设定，一键生成 | 为每个设定触发独立生成任务 | P0 |
| ASSET-008 | 角色设定 — prompt 约束 | 生成角色图片 | prompt 包含"three views, no background" | P0 |
| ASSET-009 | 道具设定 — prompt 约束 | 生成道具图片 | prompt 包含"no background" | P0 |
| ASSET-010 | 生成 — 图片尺寸合规 | 使用标准尺寸生成 | 不使用超过 2560x1440 的分辨率，防止 API 错误 | P0 |

---

### 4.7 成品模块（Output）

#### 4.7.1 帧图生成

| 编号 | 测试项 | 测试步骤 | 预期结果 | 优先级 |
|------|--------|----------|----------|--------|
| OUT-001 | 生成分镜帧图 | 选择分镜，点击生成帧图 | 触发异步任务，前端添加风格前缀后传给后端 | P0 |
| OUT-002 | 帧图生成 — 首帧模式 | 使用参考图 + prompt 生成 | 使用 reference 模式调用图像模型 | P0 |
| OUT-003 | 帧图生成 — 纯 prompt 模式 | 不提供参考图，纯文本生成 | 使用 text-to-image 模式 | P1 |

#### 4.7.2 视频生成

| 编号 | 测试项 | 测试步骤 | 预期结果 | 优先级 |
|------|--------|----------|----------|--------|
| OUT-004 | 生成分镜视频 | 选择分镜，点击生成视频 | 触发异步任务，前端添加风格前缀 | P0 |
| OUT-005 | 视频 — 首帧模式 | 提供首帧参考图 | 使用 first-frame 模式生成 | P0 |
| OUT-006 | 视频 — 首尾帧模式 | 提供首帧和尾帧参考图 | 使用 first-last-frame 模式生成 | P0 |
| OUT-007 | 视频 — AI 编辑模式 | 选择 AI 编辑模式 | 使用 ai-edit 模式生成 | P1 |
| OUT-008 | 视频 — Mini 模型分辨率限制 | 使用 doubao-seedance-2-0-mini 模型 | 仅允许 720P 分辨率 | P0 |
| OUT-009 | 视频 — 分辨率选项 | 查看分辨率下拉 | 仅显示 720P 和 1080P，不显示 4K | P0 |
| OUT-010 | 视频 — 使用 size 参数 | 触发视频生成 | 请求参数使用 `size` 而非 `image_size` | P0 |
| OUT-011 | 视频 — 默认参数 | 不修改默认参数生成 | 默认使用 Mini 模型、5 秒时长 | P1 |
| OUT-012 | 视频生成 — 大分辨率失败 | 尝试使用超大分辨率 | API 返回错误，任务 FAILED | P0 |

#### 4.7.3 成品管理

| 编号 | 测试项 | 测试步骤 | 预期结果 | 优先级 |
|------|--------|----------|----------|--------|
| OUT-013 | 查看分镜成品列表 | 进入分镜详情 | 显示所有帧图/视频成品 | P0 |
| OUT-014 | 定稿成品 | 点击定稿按钮 | 成品标记为定稿状态 | P1 |
| OUT-015 | 取消定稿 | 点击取消定稿 | 定稿状态移除 | P1 |
| OUT-016 | 成品入库 | 点击入库按钮 | 成品保存至资产库 | P0 |
| OUT-017 | 删除成品 | 点击删除 | 成品记录和文件均被删除 | P0 |
| OUT-018 | 下载成品 | 点击下载按钮 | 文件以正确格式下载 | P1 |
| OUT-019 | 下载 — DELETE 接口空响应 | 调用删除接口 | 返回 204 No Content，前端不尝试解析 JSON | P0 |

---

### 4.8 资产库模块（Library）

| 编号 | 测试项 | 测试步骤 | 预期结果 | 优先级 |
|------|--------|----------|----------|--------|
| LIB-001 | 查询资产库列表 | 进入媒体库页面 | 按类别/标签筛选，返回素材列表 | P0 |
| LIB-002 | 获取资产详情 | 点击素材卡片 | 显示素材完整信息 | P1 |
| LIB-003 | 本地上传入库 | 上传图片/视频 | 文件存储到本地，入库记录创建 | P0 |
| LIB-004 | AI 生成入库 | 输入描述，AI 生成图片 | 触发异步任务，完成后入库 | P1 |
| LIB-005 | 编辑资产 | 修改名称/标签 | 更新成功 | P1 |
| LIB-006 | 删除资产 | 点击删除 | 资产记录和文件均被删除 | P0 |
| LIB-007 | 查看作品成品 | 切换到成品标签 | 显示所有已入库的成品列表 | P1 |

---

### 4.9 异步任务模块

#### 4.9.1 任务调度

| 编号 | 测试项 | 测试步骤 | 预期结果 | 优先级 |
|------|--------|----------|----------|--------|
| JOB-001 | 查询单个任务状态 | 查询 Job 状态 | 返回正确状态（PENDING/RUNNING/SUCCESS/FAILED） | P0 |
| JOB-002 | 查询项目活跃任务 | 查询项目下所有活跃任务 | 返回 PENDING/RUNNING 状态的任务列表 | P0 |
| JOB-003 | 任务生命周期 | 创建任务 → 调度 → 执行 → 完成 | 状态按 PENDING → RUNNING → SUCCESS/FAILED 流转 | P0 |
| JOB-004 | 任务失败重试 | 任务 FAILED 后前端重新触发 | 创建新任务执行 | P1 |
| JOB-005 | 前端轮询获取最新任务 | 前端使用 refetchInterval: 3000 | 每 3 秒自动获取最新任务状态，使用 jobRes[0]（按 createdAt DESC） | P0 |
| JOB-006 | 并发任务执行 | 同时触发多个生成任务 | TaskRunner 使用 3 线程池并行执行 | P1 |

#### 4.9.2 各 JobHandler 测试

| 编号 | JobHandler | 关键验证点 | 优先级 |
|------|------------|------------|--------|
| JOB-007 | ParseProjectJobHandler | 解析项目描述、生成剧本和设定、创建分集 | P0 |
| JOB-008 | ScriptizeJobHandler | 剧本结构化处理、Markdown 剥离、JSON 解析 | P0 |
| JOB-009 | ContinueScriptJobHandler | 续写内容拼接、reasoning_content 回退 | P0 |
| JOB-010 | SplitStoryboardJobHandler | 分镜拆分、创建 Shot 记录 | P0 |
| JOB-011 | GenerateFrameJobHandler | 帧图 prompt 构造、图像模型调用 | P0 |
| JOB-012 | GenerateVideoJobHandler | 不使用 @Transactional 包整个方法、仅在 repo 操作时包裹小事务、后台线程执行、size 参数 | P0 |
| JOB-013 | GenerateAssetJobHandler | prompt 构建（风格前缀 + 类别后缀 + 约束） | P0 |
| JOB-014 | ComposeEpisodeJobHandler | FFmpeg 视频拼接、视频文件损坏容错 | P0 |

---

### 4.10 AI 模型适配模块

| 编号 | 测试项 | 测试步骤 | 预期结果 | 优先级 |
|------|--------|----------|----------|--------|
| MODEL-001 | OpenAITextModelAdapter — 正常调用 | 发送文本生成请求 | 返回文本内容 | P0 |
| MODEL-002 | OpenAITextModelAdapter — reasoning_content 回退 | 模拟 content 为空 | 从 reasoning_content 提取内容 | P0 |
| MODEL-003 | OpenAITextModelAdapter — max_tokens=16384 | 检查 deepseek 模型请求参数 | 确保 max_tokens 设置为 16384 | P0 |
| MODEL-004 | ArkImageModelAdapter — 正常调用 | 发送图像生成请求 | 返回图片 URL | P0 |
| MODEL-005 | ArkImageModelAdapter — 大分辨率拒绝 | 发送超大分辨率请求 | API 返回错误，适配器正确处理 | P0 |
| MODEL-006 | ArkVideoModelAdapter — 正常调用 | 发送视频生成请求 | 返回视频 URL | P0 |
| MODEL-007 | ArkVideoModelAdapter — 使用 size 参数 | 检查视频生成请求体 | 使用 size 而非 image_size | P0 |
| MODEL-008 | MockImageModelAdapter | 使用 Mock 模式生成 | 返回模拟图片 | P1 |
| MODEL-009 | MockTextModelAdapter | 使用 Mock 模式生成 | 返回模拟文本 | P1 |
| MODEL-010 | MockVideoModelAdapter | 使用 Mock 模式生成 | 返回模拟视频 | P1 |
| MODEL-011 | AdapterRegistry — 按类型获取适配器 | 通过 Registry 获取各类型适配器 | 返回正确的适配器实例 | P0 |
| MODEL-012 | HTTPS 请求 — JdkClientHttpRequestFactory | 检查 HTTP 客户端配置 | 使用 JdkClientHttpRequestFactory 支持 SSL/HTTP2 | P1 |

---

### 4.11 Token 计费模块

| 编号 | 测试项 | 测试步骤 | 预期结果 | 优先级 |
|------|--------|----------|----------|--------|
| TK-001 | Token 扣费 — 正常扣减 | 执行 AI 生成任务 | Token 余额正确扣减，记录消费明细 | P0 |
| TK-002 | Token 不足 | 余额为 0 时触发 AI 生成 | 抛出 InsufficientTokenException，任务失败 | P0 |
| TK-003 | Token 消费记录 | 查看消费明细 | 按场景（文本/图像/视频）和时间正确记录 | P1 |
| TK-004 | 初始余额 | 新用户创建 | 默认 1,000,000 Token 余额 | P1 |

---

### 4.12 文件存储模块

| 编号 | 测试项 | 测试步骤 | 预期结果 | 优先级 |
|------|--------|----------|----------|--------|
| FS-001 | 文件上传 | 上传图片/视频 | 文件存储到 data/ 目录，返回可访问路径 | P0 |
| FS-002 | 文件读取 | 通过 URL 访问已上传文件 | 正确返回文件内容，Content-Type 正确 | P0 |
| FS-003 | 文件删除 | 删除已上传文件 | 文件从磁盘移除，访问返回 404 | P0 |
| FS-004 | 大文件上传 | 上传接近 100MB 的文件 | 上传成功（受 max-file-size=100MB 限制） | P1 |
| FS-005 | 超大文件上传 | 上传超过 100MB 的文件 | 上传失败，返回 413 错误 | P1 |
| FS-006 | 文件路径安全 | 尝试访问 ../etc/passwd 等路径 | 拒绝访问，不允许路径遍历 | P0 |

---

### 4.13 前端 UI/UX 测试

#### 4.13.1 页面布局与滚动

| 编号 | 测试项 | 测试步骤 | 预期结果 | 优先级 |
|------|--------|----------|----------|--------|
| UI-001 | 全页面高度链 | 检查 html → body → #root → App → Layout → 子组件 | flex 容器高度约束贯穿整个组件层级 | P0 |
| UI-002 | 三栏独立滚动 | 在剧集详情页，三栏内容超出视口 | 每栏独立滚动，不互相影响，不拉长页面 | P0 |
| UI-003 | motion.div 高度继承 | 页面切换动画 | motion.div 具有 height:100%，不阻断高度链 | P0 |
| UI-004 | 页面切换动画 | 在页面间导航 | 过渡动画流畅，无闪烁或跳动 | P1 |

#### 4.13.2 组件一致性

| 编号 | 测试项 | 测试步骤 | 预期结果 | 优先级 |
|------|--------|----------|----------|--------|
| UI-005 | 按钮 padding 一致性 | 检查全站按钮 | 同类按钮 padding/尺寸一致 | P1 |
| UI-006 | 搜索框样式统一 | 检查 LibraryPage / ProjectWorkspace 搜索框 | 样式统一（边框、圆角、高度） | P1 |
| UI-007 | 返回按钮图标大小 | 检查 ProjectWorkspace 返回按钮 | 图标大小与其他页面一致 | P2 |
| UI-008 | 过渡动画统一 | 检查全站 transition | 使用统一的 CSS 变量控制过渡时长 | P2 |
| UI-009 | 3D 导演控制台 | 进入导演控制台 | Xbot.glb 模型正确加载，14 姿态参数映射 Mixamo 骨骼 | P1 |
| UI-010 | 骨架屏加载 | 访问数据加载中的页面 | 显示 ShimmerSkeleton 占位，数据到达后替换 | P2 |
| UI-011 | 剧集导航胶囊组件 | 在剧集详情页切换分集 | 胶囊样式下拉组件正确显示和选择 | P1 |

---

## 5. 核心业务流程测试（E2E）

### 5.1 完整创作流程

```
登录 → 创建项目 → AI 解析 → 查看/编辑剧本 → AI 剧本化
→ 提取设定 → AI 生成设定图片 → 创建分集 → AI 生成分镜
→ 绑定素材到分镜 → 生成帧图 → 生成视频 → 定稿 → 拼接剧集 → 入库
```

| 编号 | 流程名称 | 步骤 | 预期结果 | 优先级 |
|------|----------|------|----------|--------|
| E2E-001 | 完整短片创作 | 执行上述全流程 | 从项目创建到视频入库全部成功 | P0 |
| E2E-002 | 项目创建 → AI 解析 → 查看 | 创建项目，等待解析完成 | 剧本、设定、分集自动生成 | P0 |
| E2E-003 | 设定 → 图片生成 → 绑定分镜 | 选择设定生成图片，绑定到分镜 | 图片显示在分镜素材区 | P0 |
| E2E-004 | 分镜 → 帧图 → 视频 → 拼接 | 为分镜生成帧图和视频，然后拼接 | 剧集视频生成并可下载 | P0 |
| E2E-005 | 剧本续写 → 分镜拆分 | 续写剧本后拆分新分镜 | 新分镜正确关联到当前分集 | P0 |
| E2E-006 | 成品入库 → 资产库查看 | 将成品入库后在资产库查看 | 成品出现在资产库列表 | P1 |

### 5.2 异常流程

| 编号 | 流程名称 | 步骤 | 预期结果 | 优先级 |
|------|----------|------|----------|--------|
| E2E-007 | AI 任务失败 → 重试 | 触发生成任务，模拟失败，重新触发 | 新任务创建并执行 | P0 |
| E2E-008 | Token 不足 → 生成失败 | 消耗所有 Token 后尝试生成 | 提示余额不足，任务失败 | P0 |
| E2E-009 | 并发创建多个项目 | 同时创建 2 个项目 | 两个项目均创建成功，SQLite 不死锁 | P1 |
| E2E-010 | 长时间 AI 任务 → 数据库锁 | 视频生成耗时较长 | SQLite busy_timeout 防止写锁冲突，其他请求正常响应 | P0 |

---

## 6. 已知缺陷与回归测试

基于项目历史记录，以下为已修复的问题，需在回归测试中验证：

| 编号 | 问题描述 | 验证方法 | 优先级 |
|------|----------|----------|--------|
| REG-001 | koa-connect 包装导致 ctx 泄漏 | 确认后端使用原生 Koa 中间件（注：当前后端为 Spring Boot，此问题已不存在） | P2 |
| REG-002 | SideRays WebGL 背景滚动时不可见 | 滚动页面，检查 SideRays 组件使用 fixed 定位保持可见 | P1 |
| REG-003 | showType 为 null 时 switch NPE | 测试设定类型为 null 时不崩溃 | P0 |
| REG-004 | 大分辨率值导致 Ark API 错误 | 确认分辨率限制在 720P/1080P | P0 |
| REG-005 | @Transactional 方法内长时间任务导致 SQLite 写锁 | 确认 GenerateVideoJobHandler 不使用 @Transactional 包裹整个方法 | P0 |
| REG-006 | flex 容器高度链断裂导致 overflowY:auto 失效 | 确认从 html 到子组件的高度约束完整 | P0 |
| REG-007 | DELETE 接口返回 204 空响应体导致 JSON 解析错误 | 确认前端正确处理 204 No Content | P0 |
| REG-008 | Markdown 代码块未从 AI 响应中剥离 | 确认 AI 响应解析前先剥离 ```json...``` | P0 |

---

## 7. 数据模型完整性测试

| 编号 | 测试项 | 验证点 | 优先级 |
|------|--------|--------|--------|
| DATA-001 | 级联删除 — Project → Episode → Shot → Output | 删除项目时所有关联数据被清理 | P0 |
| DATA-002 | 级联删除 — Project → Script | 删除项目时剧本被清理 | P0 |
| DATA-003 | 级联删除 — Project → Setting → Asset | 删除项目时设定和素材被清理 | P0 |
| DATA-004 | Shot → ShotAssetSnapshot 一致性 | 素材快照正确记录分镜绑定的素材版本 | P1 |
| DATA-005 | GenerationJob 状态一致性 | 任务状态只允许合法转换 | P0 |
| DATA-006 | SQLite WAL 模式 | 并发读写不冲突 | P1 |
| DATA-007 | 数据库自动迁移 | 启动时 DDL-auto:update 正确创建/更新表结构 | P1 |

---

## 8. API 接口清单

### 8.1 认证相关

| 方法 | 路径 | 功能 | 认证 |
|------|------|------|------|
| POST | /api/auth/login | 登录 | 否 |
| GET | /api/auth/token-overview | Token 总览 | 是 |
| GET | /api/auth/token-records | Token 消耗明细 | 是 |

### 8.2 项目相关

| 方法 | 路径 | 功能 | 认证 |
|------|------|------|------|
| GET | /api/projects | 项目列表 | 是 |
| GET | /api/projects/{id} | 项目详情 | 是 |
| POST | /api/projects | 创建项目 | 是 |
| PUT | /api/projects/{id} | 编辑项目 | 是 |
| DELETE | /api/projects/{id} | 删除项目 | 是 |

### 8.3 剧本相关

| 方法 | 路径 | 功能 | 认证 |
|------|------|------|------|
| GET | /api/projects/{projectId}/scripts | 剧本列表 | 是 |
| GET | /api/scripts/{id} | 剧本详情 | 是 |
| POST | /api/projects/{projectId}/scripts | 手动创建剧本 | 是 |
| POST | /api/scripts/upload | 上传剧本文件 | 是 |
| POST | /api/scripts/{id}/scriptize | AI 剧本化 | 是 |
| POST | /api/scripts/{id}/continue | AI 续写 | 是 |
| POST | /api/scripts/{id}/extract-settings | 提取设定 | 是 |
| POST | /api/scripts/{id}/inspiration | 生成灵感 | 是 |

### 8.4 分集相关

| 方法 | 路径 | 功能 | 认证 |
|------|------|------|------|
| GET | /api/projects/{projectId}/episodes | 分集列表 | 是 |
| POST | /api/projects/{projectId}/episodes | 创建分集 | 是 |
| PUT | /api/episodes/{id} | 编辑分集 | 是 |
| DELETE | /api/episodes/{id} | 删除分集 | 是 |
| POST | /api/episodes/{id}/compose | 剧集拼接 | 是 |

### 8.5 分镜相关

| 方法 | 路径 | 功能 | 认证 |
|------|------|------|------|
| GET | /api/episodes/{episodeId}/shots | 分镜列表 | 是 |
| GET | /api/shots/{shotId}/assets | 分镜已绑定素材 | 是 |
| POST | /api/episodes/{episodeId}/shots/plan | AI 生成分镜计划 | 是 |
| POST | /api/episodes/{episodeId}/shots/split | AI 拆分分镜 | 是 |
| POST | /api/episodes/{episodeId}/shots | 手动新增分镜 | 是 |
| PUT | /api/shots/{id} | 编辑分镜 | 是 |
| DELETE | /api/shots/{id} | 删除分镜 | 是 |
| PUT | /api/shots/reorder | 拖拽排序 | 是 |
| POST | /api/shots/{shotId}/import-project-settings | 导入项目设定 | 是 |
| POST | /api/shots/{shotId}/import-settings | 从设定库导入 | 是 |

### 8.6 素材相关

| 方法 | 路径 | 功能 | 认证 |
|------|------|------|------|
| GET | /api/projects/{projectId}/assets | 素材列表 | 是 |
| GET | /api/assets/{id} | 素材详情 | 是 |
| POST | /api/projects/{projectId}/assets/upload | 手动上传 | 是 |
| POST | /api/projects/{projectId}/assets/generate | AI 生成 | 是 |
| POST | /api/projects/{projectId}/assets/import | 从资产库导入 | 是 |
| PUT | /api/assets/{id} | 编辑素材 | 是 |
| DELETE | /api/assets/{id} | 删除素材 | 是 |

### 8.7 成品相关

| 方法 | 路径 | 功能 | 认证 |
|------|------|------|------|
| POST | /api/shots/{shotId}/frames | 生成帧图 | 是 |
| POST | /api/shots/{shotId}/videos | 生成视频 | 是 |
| GET | /api/shots/{shotId}/outputs | 成品列表 | 是 |
| PUT | /api/outputs/{id}/finalize | 定稿 | 是 |
| PUT | /api/outputs/{id}/unfinalize | 取消定稿 | 是 |
| POST | /api/outputs/{id}/library | 成品入库 | 是 |
| DELETE | /api/outputs/{id} | 删除成品 | 是 |
| GET | /api/outputs/{id}/download | 下载成品 | 是 |

### 8.8 资产库相关

| 方法 | 路径 | 功能 | 认证 |
|------|------|------|------|
| GET | /api/library | 资产库列表 | 是 |
| GET | /api/library/{id} | 资产详情 | 是 |
| POST | /api/library/upload | 本地上传入库 | 是 |
| POST | /api/library/generate | AI 生成入库 | 是 |
| PUT | /api/library/{id} | 编辑资产 | 是 |
| DELETE | /api/library/{id} | 删除资产 | 是 |
| GET | /api/library/outputs | 作品成品列表 | 是 |

### 8.9 任务相关

| 方法 | 路径 | 功能 | 认证 |
|------|------|------|------|
| GET | /api/jobs/{id} | 查询任务状态 | 是 |
| GET | /api/projects/{projectId}/jobs | 项目活跃任务 | 是 |

### 8.10 其他

| 方法 | 路径 | 功能 | 认证 |
|------|------|------|------|
| GET | /health | 健康检查 | 否 |
| GET/POST | /api/files/** | 文件访问 | 否 |

---

## 9. 现有测试覆盖分析

### 9.1 已有测试

| 测试类 | 覆盖内容 | 类型 |
|--------|----------|------|
| AigcPlatformApplicationTests | 应用上下文启动 | 集成测试 |
| MockModelAdapterTest | Mock 模型适配器行为 | 单元测试 |
| LocalFileStorageTest | 本地文件存储 CRUD | 单元测试 |
| GenerationJobTest | 任务生命周期与状态 | 单元测试 |
| JobStatusTest | 任务状态枚举与转换 | 单元测试 |

### 9.2 覆盖缺口

以下模块目前无任何测试覆盖：

| 缺口模块 | 风险等级 | 建议优先补充 |
|----------|----------|-------------|
| 全部 Controller 层 | 高 | 优先补充集成测试 |
| 全部 Service 层 | 高 | 优先补充单元测试 |
| 全部 JobHandler | 高 | 优先补充单元测试（Mock AI 模型） |
| TokenRecorder | 高 | 补充单元测试 |
| AuthInterceptor | 高 | 补充单元测试 |
| ArkImageModelAdapter / ArkVideoModelAdapter | 中 | 补充集成测试（使用 Mock 服务端） |
| OpenAITextModelAdapter | 中 | 补充集成测试 |
| 级联删除逻辑 | 高 | 补充集成测试 |
| 前端页面 | 中 | 补充组件测试 + E2E 测试 |
| 前端 API client | 中 | 补充单元测试 |

---

## 10. 测试环境

### 10.1 环境配置

| 环境 | 用途 | 数据库 | AI 模型 |
|------|------|--------|---------|
| 开发环境 | 开发调试 | SQLite (local) | Mock 适配器 / 真实 API |
| 测试环境 | 自动化测试 | SQLite (in-memory/test) | Mock 适配器 |
| 预发布环境 | 验收测试 | SQLite (staging) | 真实 API |

### 10.2 测试工具

| 类别 | 工具 | 用途 |
|------|------|------|
| 后端单元测试 | JUnit 5 + Mockito | Service / Handler / Adapter 测试 |
| 后端集成测试 | Spring Boot Test + @WebMvcTest | Controller 层 API 测试 |
| 前端单元测试 | Vitest + React Testing Library | 组件 / Hook 测试 |
| 前端 E2E 测试 | Playwright | 全流程端到端测试 |
| API 测试 | Postman / curl | 手动接口验证 |
| 数据库测试 | @DataJpaTest | Repository 层测试 |

---

## 11. 测试执行计划

### 11.1 阶段划分

| 阶段 | 内容 | 目标 |
|------|------|------|
| 阶段一 | 补充后端核心单元测试 | Service + JobHandler + ModelAdapter + TokenRecorder + AuthInterceptor |
| 阶段二 | 补充后端集成测试 | Controller 层全部 API + 级联删除验证 |
| 阶段三 | 补充前端测试 | API client + 核心 Page 组件 + auth store |
| 阶段四 | E2E 测试 | 完整创作流程 + 异常流程 |
| 阶段五 | 回归测试 | 验证已知缺陷修复 + UI 一致性 |

### 11.2 准入/准出标准

| 标准 | 要求 |
|------|------|
| 准入 | 代码编译通过、无阻断性 Bug |
| 准出 | P0 测试用例 100% 通过、P1 测试用例 ≥ 95% 通过、无 P0/P1 未修复缺陷 |
| 回归通过 | 全部回归测试用例通过、已知缺陷不复现 |

---

## 12. 风险与缓解

| 风险 | 影响 | 缓解措施 |
|------|------|----------|
| AI 模型 API 不稳定 | 依赖真实 API 的测试不稳定 | 测试环境使用 Mock 适配器，仅预发布环境使用真实 API |
| SQLite 并发限制 | 并发测试可能出现锁超时 | 使用 WAL 模式 + busy_timeout=30000，测试中控制并发度 |
| Token 消耗 | 真实 AI 调用消耗 Token | 测试环境使用 Mock，真实 API 测试限定 Token 预算 |
| 视频生成耗时长 | E2E 测试执行时间过长 | 使用 Mini 模型 + 5s 时长 + 720P，或使用 Mock |
| FFmpeg 依赖 | 剧集拼接测试依赖 FFmpeg | 确保测试环境安装 JAVE2 依赖，准备损坏视频测试文件 |
