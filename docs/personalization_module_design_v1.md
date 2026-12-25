# 个性化模块（`/library`）产品架构与工程落地规范（终版 v1.0）

> **核心哲学（奥卡姆剃刀 × Context-First × 单色暗房美学）**：
> 1. **平台第三支柱心智**：与画廊（`/home` · 世界怎么拍）和画布（`/workshop/:id` · 拍当下这一部）正交，**个性化（`/library`）= 创作者的跨项目创作身份与常驻工具箱（让 Flow 越用越懂我）**。唯一准入测试：*“我是否希望下一个完全无关的新项目，也能默认记住或直接召唤它？”*
> 2. **上下文优先与 KV Prefix Cache 铁律**：所有用户态个性化信息**严禁**写入静态 System Prompt 或修改静态工具集（20 快脑 + 8 导演工具零增删）；统一经内存缓存、零 SQLite 写锁的 `PersonalizationContextService` 动态拼入 `user` 消息，快脑联合硬上限 **`<= 300 中文字符`（`<= 250 tokens`）**，空白或静音时严格 **`0 bytes`**。
> 3. **彻底消除双轨脑裂与多租户漏洞**：将旧版割裂的「创作技能（`/api/skills`）」与「风格预设（`/api/workshop/skills`）」收口为唯一骨架 `SkillLibraryItem`（仅 `STYLE | WORKFLOW` 两态 + Profile 单源 `active_skill_ids_json`）；补齐 `Asset` 与 `SkillLibraryItem` 的 `owner_id` 及 `personal/{userId}/...` 存储级租户隔离；修复 `withSkillContext()` 双重拼接提示词与倾倒 6k Markdown 到扩散模型的线上缺陷。

---

## 一、产品定位与信息架构（Product IA）

### 1. 平台四空间边界划分

| 空间路由 | 作用范围 | 核心权责（Owns） | 严禁越界（Must NOT Own） |
| :--- | :--- | :--- | :--- |
| **画廊 `/home`** | 公共灵感 | 精选展示流、`AGENT_REF` 技法词典、即时生图/视频台 | 个人存储、单项目状态 |
| **画布 `/workshop/:id` + Vault** | 单项目创作 | 无限画布节点（`1 节点 = 1 素材`）、临时上传、项目目录树/多版本/剪辑台/成品导出 | 跨项目创作者身份、全局技能管理 |
| **个性化 `/library`**（别名 `/skills`） | **跨项目个人** | **品味与记忆**、**个人技能**、**常驻资产** | 项目成品垃圾桶、多层文件夹树、计费与密钥 |
| **设置 `/settings`**（`AccountPage`） | 账号与运维 | 积分、消耗记录、BYOK API Key、配额申请、账号安全 | 创作品味、个人技能、IP 资产 |

### 2. 三大严格正交顶层支柱（与 `PersonalizationIcon`「核芯 + 双轨」1:1 映射）

```text
┌─────────────────────────────────────────────────────────────────────────┐
│                     个性化模块 · /library（暗房单色统一壳层）              │
├──────────────────────┬──────────────────────────┬───────────────────────┤
│ 1. 品味与记忆 (?tab=taste) │ 2. 个人技能 (?tab=skills) │ 3. 常驻资产 (?tab=assets) │
│   默认首屏 · 隐式核芯       │   显式技法轨道 (/skills)    │   显式实体轨道           │
│ ──────────────────── │ ──────────────────────── │ ───────────────────── │
│ • 创作底色 (美学/导演/禁忌) │ • 合并旧技能+旧风格预设     │ • 跨项目 IP / 风格母版   │
│ • 默认画幅/模型/时长       │ • 仅 2 类: STYLE|WORKFLOW  │ • 5 类: 角色/风格/场景/  │
│ • 可编辑原子记忆条         │ • 我的技能 | 平台精选       │   道具/声音             │
│ • 被动注入 (<=300c, 可静音)│ • `/` 挂载 + 最多3个默认生效 │ • `@` 召唤 + Vault 切换 │
└──────────────────────┴──────────────────────────┴───────────────────────┘
```

- **路由向后兼容**：
  - `/library` 默认落焦 `?tab=taste`（`品味与记忆`），彻底告别冷冰冰的旧版「资产」仓库印象。
  - `/skills` 与 `/library?tab=skills` → `个人技能`；旧参数 `?tab=presets` 自动重定向至 `skills`。
  - `/library?tab=assets` → `常驻资产`；旧参数 `?tab=works` 自动回落至 `assets`。
  - **影院暗房壳层对齐**：将 `/library` 与 `/skills` 纳入 `frontend/src/routeLoaders.ts` 的 `isCinemaRoute()` 及 `frontend/src/App.tsx` 的 `isFullViewportStage`，消除 `#0a0a0a` 非影院色差与双重滚动条。

### 3. 跨页创作闭环（Phase 2 落地范围）

1. **`/library` → `/workshop/:projectId`（零摩擦唤醒）**：
   - **被动底色**：进入任意 Flow 画布，已启用的 `品味与记忆` 自动注入 Flow Agent 动态上下文（支持单画布 1 秒静音）；新建工具节点未显式传参时，静默回填默认 `aspectRatio / model / durationSec`。
   - **主动 `/技能`**：`FlowToolComposer` `/` 弹窗优先排序用户默认生效与个人技能；后端执行 `image.generate` / `video.generate` 时自动合并默认生效技能（最多 3 个，画布节点提示词框**不平铺默认胶囊**保持零噪）。
   - **主动 `@资产` 与 Vault 切换**：`FlowToolComposer` `@` 弹窗追加 `常驻资产` 分组；`FlowVaultDrawer` 顶栏内置 `本项目 | 常驻资产` 双段切换，双击或拖拽直接复用 `fileRef` 落画布（零存储复制、零项目 Vault 污染）。
2. **`/workshop/:projectId` → `/library`（低摩擦沉淀回流）**：
   - **记忆捕获**：`FlowVoiceStage` 展开态对话流中，悬停用户发言显示极淡 `记为偏好` 按钮 → 行内 1 行可编辑输入，回车即写入 `user_memory_item`（零弹窗、4s 撤销条）。
   - **技能沉淀**：画布工具节点右键菜单新增 `存为个人技能` → 紧凑暗房浮层预填标题与提示词（`STYLE`），回车即存入。
   - **IP 归档（Copy-on-Archive）**：画布媒体/成片节点右键 `save` 菜单与 Vault 归档路径新增 `收入常驻资产` → 硬链接/拷贝至 `personal/{userId}/...`，跨项目永久可读且脱离原项目生命周期。
3. **Phase 2 延后项（明确不阻塞 MVP）**：`/home` 反向读取默认规格、`/library` 多项目 `?summonAssetId=` 选择浮层延后至 Post-MVP。

### 4. 奥卡姆减法边界（旧版 `/library` 明确砍除项）

- **砍除 `WorksTab`（作品成品 Tab）**：与 `/workshop` 项目列表及项目 Vault 重复（后端 `/api/library/works` 保留被动兼容并补齐 `owner_id` 隔离，供旧版 `OutputController`）。
- **砍除双技能 Tab 割裂（`SkillsPage` vs `account/SkillsPanel`）与彩虹 `SkillPoster`**：前端合二为一；后端 `/api/workshop/skills` 原样保留不破坏 `/workshop/:id/legacy` 的 `StylePickerModal.tsx`，并做一次性幂等迁移把用户自建旧预设迁移至 `skill_library_item`。
- **砍除 4 张 KPI `StatCard`、彩色分类徽章、卡片常驻 4 按钮底栏、`AssetUploadModal` 及嵌套 `AppleModal`**。
- **不在 `/library` 暴露 3D 模型与死端点 UI**：保留 `/api/library/3d-models*` 及 `Generate3DModelJobHandler` 供旧版 `DirectorConsole.tsx` 无回归运行（补齐 `owner_id` 落库）；默认资产查询过滤 `WORK / THREE_D_MODEL / SUBTITLE`。

---

## 二、创作者品味 DNA 与记忆引擎（Creator DNA & Memory）

### 1. 严格优先级与 1 秒跨题材逃生阀

为杜绝“周一拍暗黑科幻、周二拍明快母婴”的跨题材品味绑架，锁定四级不可逆优先级：

```text
本轮显式指令 / 节点显式参数  >  节点显式挂载 `/skill`  >  Profile 默认生效技能 (<=3)  >  全局品味 DNA 与记忆
```

- **单画布 1 秒静音（`personalizationMuted`）**：`FlowVoiceStage` 展开态头部（`OK / 默契 / 导演` 旁）仅放置 1 个极简 `28×28` 图标按钮，展开浮层仅含 **`本画布启用品味` 开关** + **`管理个性化 ↗` 链接**（折叠态 Dock 保持 100% 零改动）。静音态按 `projectId` 持久化至 `sessionStorage`，开启后该画布向 Flow 与 `run-node` 传 `personalizationMuted: true`，注入 **0 bytes** 且不删除任何 `/library` 数据。
- **全局总开关（`profile.enabled`）**：`/library?tab=taste` 顶栏 `默认生效` 开关可一键暂停全站品味注入。
- **挂载 `/skill` 自动让位**：节点挂载任意 `STYLE` 技能时，生图/生视频提示词自动跳过全局 `aestheticDna`，仅保留高 ROI 的 `avoidanceRules`。

### 2. 极简创作底色 + 原子记忆模型（无问卷、无滑块、无黑盒）

- **创作底色（`user_personalization_profile`，1:1 per user，懒创建：GET 不落库）**：
  - 文本品味（3 条自然语言，零硬编码美学枚举）：
    - `aestheticDna`（`<= 160` 字）：视觉质感、光比、色调、颗粒与镜头语言。
    - `directorialVoice`（`<= 120` 字）：叙事节奏、景别倾向与留白克制。
    - `avoidanceRules`（`<= 120` 字）：全局负面禁忌（防塑料 HDR / 杂散光 / 过度对称等）。
  - 默认媒体规格（4 个轻量可选值，均为 `nullable`）：
    - `preferredAspectRatio`：`16:9 | 9:16 | 1:1 | 4:3 | 3:4 | 21:9`
    - `preferredImageModel` / `preferredVideoModel`：校验自 `PlatformModelCatalog` + 用户 `UserCustomModel`（已下线模型静默跳过）
    - `preferredDurationSec`：`4..10`（空则走平台默认 `5s`）
  - 控制与默认技能单源：`enabled`（默认 `true`）、`activeSkillIds`（`active_skill_ids_json`，最多 **3** 个 `externalId`）。
- **创作记忆（`user_memory_item`，单用户上限 30 条存储 / 20 条启用）**：
  - 仅 3 类语义：`VISUAL`（视觉）| `DIRECTING`（运镜）| `AVOID`（禁忌）；快速输入默认静默归类为 `VISUAL`（无需强制选下拉框）。
  - 单条 `content` 硬上限 `120` 字（推荐 `<= 80` 字）；支持 `enabled` 暂停不删、`pinned` 置顶优先吃配额、行内编辑、删除后 4 秒底部撤销条（`已遗忘 · 撤销`）。
  - **严禁黑盒静默写入**：绝不把单项目 `/compact-memory` 或未确认对话自动写入全局记忆；严禁画布中途弹窗询问“是否记住此偏好”；严禁引入向量库/Embedding/后台聚类 Job。

---

## 三、个人技能与风格配方（Personal Skills）

### 1. 唯一骨架与极简二元分类（`STYLE | WORKFLOW`）

统一收口至 `skill_library_item`（`/api/skills`），彻底砍除 `SNIPPET` / `PROMPT` 第三态及 `Pin` 收藏态，全系统仅保留 **两个用户动词**：**「拥有/复制为我的（Own/Fork）」** 与 **「设为默认生效（Default-Active，上限 3）」**。

| `skillType` | UI 标签 | 核心载荷 | 运行时消费路径 | 严禁事项 |
| :--- | :--- | :--- | :--- | :--- |
| **`STYLE`** | **风格配方** | `promptFragment`（`<= 400` 字）+ `refAssets`（`0–3` 张参考图）+ 可选 `defaultParamsJson`（`aspectRatio / durationSec` 等） | `image.generate` / `video.generate` 提示词拼装 + 合法模式参考图附带；Flow 规划分镜时参考 | 0 图的 `STYLE` 本身即轻指令片段，不再单拆 `SNIPPET` |
| **`WORKFLOW`** | **导演技法** | `contentMd`（`SKILL.md`）+ 可选 L3 `SkillReferenceItem` | 仅作用于 Flow Agent / 慢脑规划与旧版 Director Agent 按需读取 | **严禁**把多页 `contentMd` 倾倒进图像/视频扩散模型提示词！ |

- **历史存量默认语义**：412 条平台预置技能（`skill_type IS NULL`）在 Java 层统一回落为 `"WORKFLOW"`，杜绝误注入扩散模型。
- **默认生效单源真相（Single Source of Truth）**：
  - `skill_library_item` **不新增 `default_active` 列**；统一由 `user_personalization_profile.active_skill_ids_json`（最多 3 个 `externalId`）承载，天然同时支持**个人技能**与**平台精选技能**一键设为默认而无需强迫 Fork 或污染公共行。
  - `/api/skills*` 响应由后端结合缓存 Profile 动态投影 `isDefaultActive`；删除个人技能时原子从 `active_skill_ids_json` 剔除其 `externalId`。

### 2. 修复 `WorkspaceWorkflowService.withSkillContext()` 线上缺陷与运行规则

Phase 1 审计发现现有 `withSkillContext()` 存在两大严重缺陷：① 将用户 `prompt` 首尾拼接两遍；② 将长达 `6,000` 字的多步 Agent `SKILL.md` 原文塞入 Seedream/Seedance 等扩散模型。Phase 2 执行以下强约束编译逻辑：

1. **租户校验**：`findByExternalIdIn(ids)` 必须过滤 `ownerId == null || ownerId.equals(userId)`。
2. **模态与工具门控**：
   - `AUDIO`（含 `audio.tts`）：完全跳过技能与 DNA；前端 `DarkroomToolNode` 在 `audio.tts` 同步关闭 `/` 技能触发，避免误导。
   - `image.process` / `video.process`：仅生效用户显式挂载的 `req.skillIds`，不注入默认技能与 DNA。
   - `image.generate` / `video.generate`：合并显式 `req.skillIds` + Profile `activeSkillIds`（若未 `personalizationMuted` 且未 `skipDefaultSkills`；若已显式挂载 `STYLE`，自动抑制默认 `STYLE`）。
3. **提示词单次输出与硬上限（技能总增量 `<= 1,000` 字）**：
   - 用户原始 `prompt` 仅在开头输出 **1 次**（完整保留 `@引用` / `[区域N]` / `[框N]`）。
   - 仅对 `STYLE`（或显式填了 `promptFragment` 的技能）追加 `\n[视觉风格参考：{name}] {promptFragment}`（单技能 `<= 400` 字）；`WORKFLOW`（含历史 `null`）**绝不倾倒 `contentMd`**。
   - 技能之后调用 `PersonalizationContextService.applyToGenerationPrompt(...)` 追加视觉基调后缀（`<= 95` 字；若 `hasStyleSkill == true` 仅保留 `<= 40` 字禁忌；若与 `prompt` 的 2-gram 重合度 `>= 60%` 则自动去重跳过）。
4. **参考图模式顺序防错（关键工程裁决）**：
   - 必须在附加任何 `STYLE` 技能 `refAssets` **之前**计算 `resolvedMode`！
   - 仅当 `"IMAGE".equals(mediaType) || "reference".equals(resolvedMode)` 且当前 `refs.size() < 6` 时，才追加经 `fileController.canAccess()` 校验通过的技能参考图（绝不污染 `first-frame` / `first-last-frame` / `text` 模式）。
5. **技能绑定参考图存储隔离**：通过 `POST /api/skills/upload-ref` 上传（PNG/JPG/WebP `<= 10MB`）或创建/编辑时对外部 `fileRef` 校验 `canAccess` 后 `AssetStorage.linkOrCopy` 至 `personal/{userId}/skills/{uuid}.{ext}`；删除技能仅删 DB 行与关联 L3 `SkillReferenceItem`，不物理删除文件以防历史画布引用失效。

### 3. 种子安全与旧预设一次性迁移

- **启动顺序锁**：`DatabaseMigrationRunner` 标注 `@Order(1)`，`SkillSeedRunner` 标注 `@Order(2)`，消除列迁移与种子查询竞态。
- **防覆盖保护**：个人技能统一生成 `externalId = "usr_" + userId + "_" + uuid12`；`SkillSeedRunner` 将 `count() > 0` 改为 `countByOwnerIdIsNull() > 0`，并在 `seedSnapshot` 内跳过 `item.getOwnerId() != null` 行。
- **旧 `workshop.skill` 一次性迁移**：在 `DatabaseMigrationRunner` 中检查 `sqlite_master` 存在 `skill` 表时，将用户自建行（`owner_id IS NOT NULL AND (is_system = 0 OR is_system IS NULL)`）幂等迁入 `skill_library_item`（`external_id = 'usr_' || owner_id || '_legacy_' || id`, `skill_type = 'STYLE'`, `ref_count = 0`, `token_estimate = 0`, 时间格式 `yyyy-MM-dd HH:mm:ss.SSS`）。

---

## 四、跨项目个人资产与 IP 库（Personal Assets / IP）

### 1. 三级渐进晋升模型（消除双资产库心智负担）

单项目创作者默认全程停留在 **画布节点 → 项目 Vault**，系统**绝不**在保存时弹出“存到项目还是个人库？”选择窗：

1. **画布节点（`FlowCanvasNode`）**：即时草稿与算子（`1 节点 = 1 素材`，临时上传走 `upload-ephemeral`）。
2. **项目正式素材（`workspace_node` / `canvasVaultStore`）**：单项目内文件夹、多版本、配方与打包交付。
3. **常驻资产 / IP 库（`asset` 中 `scope=LIBRARY, owner_id=uid`）**：仅当创作者明确希望跨项目复用主角形象、固定风格参考、高频场景、标志道具或专属音色时，通过右键 `收入常驻资产` 或 `/library?tab=assets` 拖入沉淀。

### 2. 零重复存储、多租户隔离与删除安全

- **修复 P0 跨租户越权漏洞**：旧版 `asset` 表无 `owner_id` 且 `FileController.canAccess` 对 `case "library"` 无条件放行。Phase 2 统一引入 **`personal/{userId}/...`** 租户私有前缀：
  - `FileController.canAccess(fileRef, userId)`：先严格拒绝 `fileRef.contains("..") || fileRef.contains("\\") || fileRef.startsWith("/")`；新增 `case "personal" -> userId != null && String.valueOf(userId).equals(owner);`（保留 `case "library" -> true` 兼容历史公开文件）。
- **硬链接零冗余归档（`AssetStorage.linkOrCopy`）**：
  - 新增 `AssetStorage.linkOrCopy(String srcFileRef, String dstScope, String dstOwnerKey)`。
  - `LocalFileStorage` 实现：规范化 `root = Paths.get(rootDir).toAbsolutePath().normalize()`，拒绝非本地/遍历路径（`mock://` / `http(s)://` / 逃逸 `root`），校验扩展名白名单；若 `srcFileRef` 已属 `personal/{uid}/...` 则直接幂等复用；否则优先调用 `Files.createLink(dst, src)`（Windows NTFS 与 Linux 同盘 **0 额外字节、O(1) 瞬时完成**），捕获 `IOException | UnsupportedOperationException | SecurityException` 时透明回退 `Files.copy(..., REPLACE_EXISTING)`。
  - **收益**：既实现跨项目 `personal/{uid}/...` 强隔离、原项目删除后常驻资产仍 100% 存活，又避免磁盘物理拷贝翻倍。
- **召唤零拷贝与删行不断链**：
  - 从 `/library`、`FlowVaultDrawer`（`常驻资产` 切页）或 `FlowToolComposer` `@` 菜单召唤至画布时，前端调用 `canvasGraphStore.addSourceFromLibraryAsset(asset, pos)` 直接复用 `asset.fileRef` 并记录弱指针 `libraryAssetId: asset.id`（零存储复制、不污染项目 Vault）。
  - `DELETE /api/library/assets/{id}` 仅删除 DB 记录，**不删除物理文件**，确保已引用该文件的历史画布/项目 Vault 永不断链。

### 3. 扁平 5 类 IP 分类与零噪筛选

- 严格锁定 5 个 `ipKind`（`ip_kind VARCHAR(24)`，不改 `Asset.Category` 枚举）：
  - **`CHARACTER`（角色）** · **`STYLE`（风格）** · **`SCENE`（场景）** · **`PROP`（道具）** · **`VOICE`（声音）**
  - 历史 `ip_kind IS NULL` 数据在读取时自动映射：`ROLE→CHARACTER`、`SCENE→SCENE`、`PROP→PROP`、`AUDIO→VOICE`、`OTHER/VIDEO→STYLE`；写入时反向映射合法旧 `Asset.Category` 以通过现有 SQLite `CHECK` 约束。
- 砍除文件夹树、标签管理弹窗及 `palette://inline` 色板子系统；顶部仅留 6 枚单色胶囊（`全部` + 5 类）+ 可展开搜索 + 无标签时自动隐藏的扁平 `#tag` 过滤行（最多 8 个高频标签）。

---

## 五、后端数据模型与 REST API 契约（Backend Schema & API）

### 1. SQLite / Hibernate `ddl-auto: update` 安全铁律

1. **严禁对新增/扩展枚举字段使用 `@Enumerated(EnumType.STRING)`**：Hibernate 在 `SQLiteDialect` 下会生成无法 `ALTER` 的 `CHECK` 约束；全部采用 `VARCHAR(24/32)` 配合 Java 白名单校验，且**绝不修改** `Asset.Scope` 与 `Asset.Category` 枚举定义。
2. **存量表加列全可空**：`skill_library_item` 与 `asset` 新增列必须全部为可空包装类型（`Long / Boolean / String / Integer`），并在 `DatabaseMigrationRunner`（`@Order(1)`）中配对幂等 `ensureColumnExists(...)` + `CREATE INDEX IF NOT EXISTS`。
3. **写锁与事务纪律**：所有本地 DB 写方法使用**方法级 `@Transactional`**（确保 `SqliteBusyRetryAspect` 8 次重试拦截生效，避免类内 `this.` 自调用）；**严禁**在任何上游 LLM/HTTP 调用方法上加 `@Transactional`。

### 2. 数据库表结构契约（2 张新表 + 2 张存量表各扩 6 个可空列）

#### A. 新表 `user_personalization_profile`（13 列，1:1 per user）

| 列名 | SQLite / JPA 类型 | 约束 / 默认值 | JSON 字段名 |
| :--- | :--- | :--- | :--- |
| `id` | `BIGINT` PK AUTO | `NOT NULL` | *(响应省略)* |
| `user_id` | `BIGINT` | `NOT NULL UNIQUE` (`uk_user_pers_profile_user`) | *(鉴权隐式)* |
| `enabled` | `BOOLEAN` | `NOT NULL DEFAULT 1` | `enabled` |
| `aesthetic_dna` | `VARCHAR(160)` | nullable | `aestheticDna` |
| `directorial_voice` | `VARCHAR(120)` | nullable | `directorialVoice` |
| `avoidance_rules` | `VARCHAR(120)` | nullable | `avoidanceRules` |
| `preferred_aspect_ratio` | `VARCHAR(16)` | nullable（白名单 `16:9\|9:16\|1:1\|4:3\|3:4\|21:9`） | `preferredAspectRatio` |
| `preferred_image_model` | `VARCHAR(128)` | nullable（目录+自定义模型校验） | `preferredImageModel` |
| `preferred_video_model` | `VARCHAR(128)` | nullable（目录+自定义模型校验） | `preferredVideoModel` |
| `preferred_duration_sec` | `INTEGER` | nullable（`4..10`） | `preferredDurationSec` |
| `active_skill_ids_json` | `TEXT` | `NOT NULL DEFAULT '[]'`（最多 3 个 `externalId`） | `activeSkillIds` (`string[]`) |
| `created_at` / `updated_at` | `DATETIME` | `NOT NULL`（`LocalDateTimeConverter`） | `updatedAt` |

*(注：已彻底砍除 `creative_manifesto`、`auto_apply_to_generation`、`preferred_resolution`、`pinned_skill_ids_json`。)*

#### B. 新表 `user_memory_item`（10 列，索引 `idx_user_memory_user_active (user_id, enabled, pinned, id)`）

| 列名 | SQLite / JPA 类型 | 约束 / 默认值 | JSON 字段名 |
| :--- | :--- | :--- | :--- |
| `id` | `BIGINT` PK AUTO | `NOT NULL` | `id` |
| `user_id` | `BIGINT` | `NOT NULL` | *(隐式)* |
| `category` | `VARCHAR(24)` | `NOT NULL DEFAULT 'VISUAL'`（`VISUAL\|DIRECTING\|AVOID`） | `category` |
| `content` | `VARCHAR(120)` | `NOT NULL`（单用户上限 30 存 / 20 启用） | `content` |
| `enabled` | `BOOLEAN` | `NOT NULL DEFAULT 1` | `enabled` |
| `pinned` | `BOOLEAN` | `NOT NULL DEFAULT 0` | `pinned` |
| `source` | `VARCHAR(24)` | `NOT NULL DEFAULT 'MANUAL'`（`MANUAL\|FLOW_TURN\|CANVAS_NODE`） | `source` |
| `source_project_id` | `BIGINT` | nullable | `sourceProjectId` |
| `created_at` / `updated_at` | `DATETIME` | `NOT NULL` | `createdAt` / `updatedAt` |

#### C. 存量表 `skill_library_item` 扩展（6 个可空列 + `idx_skill_library_owner (owner_id)`）

| 新增列 | Java 字段 / 类型 | 语义与空值回落 |
| :--- | :--- | :--- |
| `owner_id BIGINT` | `ownerId: Long` | `NULL` = 平台精选（只读）；非空 = 个人技能（`externalId = "usr_" + uid + "_" + uuid12`） |
| `skill_type VARCHAR(24)` | `skillType: String` | 白名单 `STYLE \| WORKFLOW`，`null` 回落 `"WORKFLOW"` |
| `prompt_fragment TEXT` | `promptFragment: String` | `STYLE` 扩散模型提示词配方（`<= 400` 字） |
| `ref_assets_json TEXT` | `refAssetsJson: String` | JSON 数组（最多 3 项）：`[{ fileRef, label?, libraryAssetId? }]` |
| `default_params_json TEXT` | `defaultParamsJson: String` | JSON 对象：`{ aspectRatio?, model?, durationSec?, appliesTo? }` |
| `forked_from_id BIGINT` | `forkedFromId: Long` | 复制来源技能 ID |

#### D. 存量表 `asset` 扩展（6 个可空列 + `idx_asset_scope_owner_kind (scope, owner_id, ip_kind)`）

| 新增列 | Java 字段 / 类型 | 语义与空值回落 |
| :--- | :--- | :--- |
| `owner_id BIGINT` | `ownerId: Long` | 租户归属（`UserContext.get()` / `job.getUserId()`） |
| `ip_kind VARCHAR(24)` | `ipKind: String` | 白名单 `CHARACTER \| STYLE \| SCENE \| PROP \| VOICE` |
| `description VARCHAR(240)` | `description: String` | IP 一致性特征描述（推荐 `<= 200` 字） |
| `pinned INTEGER` | `pinned: Boolean` | 置顶标记（空回落 `false`） |
| `source_project_id BIGINT` | `sourceProjectId: Long` | 归档来源项目弱指针（保持 `project_id = NULL`） |
| `meta_json TEXT` | `metaJson: String` | 轻量扩展元数据（如来源节点/音色配置，`<= 4KB`） |

### 3. 锁定 REST API 契约（全路径经 `AuthInterceptor` 自动鉴权，严禁信任前端传 `userId`）

#### A. `/api/personalization`（`PersonalizationController`）

| Method & Path | 请求载荷 | 响应 JSON | 权限与边界 |
| :--- | :--- | :--- | :--- |
| `GET /api/personalization` | — | `{ profile: ProfileDto, memories: MemoryItemDto[] }` | 懒读取零写库；冷启动返回干净默认空态 |
| `PUT /api/personalization/profile` | 部分 `UpdateProfileRequest`（含 `enabled`, DNA 3 字段, 4 默认规格, `activeSkillIds?`） | `ProfileDto` | 校验比例/模型/时长与 `activeSkillIds.size() <= 3`；驱逐缓存 |
| `POST /api/personalization/memories` | `{ category?, content, pinned?, enabled?, source?, sourceProjectId? }` | `MemoryItemDto` (`201`/去重 `200`) | 默认 `VISUAL`；校验 30 存 / 20 启上限；驱逐缓存 |
| `PUT /api/personalization/memories/{id}` | `{ category?, content?, enabled?, pinned? }` | `MemoryItemDto` | 强校验 `userId` 归属（跨租户 403/404）；驱逐缓存 |
| `DELETE /api/personalization/memories/{id}` | — | `204 No Content` | 强校验 `userId` 归属；驱逐缓存 |

#### B. `/api/skills`（`SkillLibraryController` + 同步加固 `AgentController:/skills/*`）

| Method & Path | 请求 / 查询参数 | 响应 JSON |
| :--- | :--- | :--- |
| `GET /api/skills` | `?scope=all\|mine\|catalog&skillType=&category=&q=&defaultOnly=false&page=0&size=24` | `{ items: SkillSummaryDto[], total, page, size }` |
| `GET /api/skills/categories` | —（仅统计 `ownerId IS NULL` 平台分类） | `Array<{ id, name, count }>` |
| `GET /api/skills/quick-search` | `?q=&types=&size=16`（排序：默认生效 → 个人最近 → 平台精选） | `{ items: QuickSkillDto[], total, hasMore }` |
| `GET /api/skills/{id}` (+ `/references*`) | —（校验 `ownerId IS NULL \|\| ownerId == uid`） | `SkillDetailDto` / 原 L3 响应 |
| `POST /api/skills` | `UpsertSkillRequest`（`coverUrl` 限 `http(s)://` 或 `/api/files/`；`refAssets <= 3` 经 `canAccess` + `linkOrCopy`） | `SkillDetailDto` (`201`) |
| `PUT /api/skills/{id}` | 部分 `UpsertSkillRequest`（非本人 `403`） | `SkillDetailDto` |
| `PATCH /api/skills/{id}/default-active` | `{ active: boolean }`（委托 `PersonalizationService.setSkillDefaultActive`，上限 3） | `{ id, externalId, isDefaultActive, activeSkillIds }` |
| `POST /api/skills/{id}/fork` | `{ name?: string }`（克隆技能 + L3 `SkillReferenceItem` 至 `ownerId = uid`） | `SkillDetailDto` (`201`) |
| `DELETE /api/skills/{id}` | —（非本人 `403`；删 L3 引用 + 从 Profile 剔除 `externalId`，不删物理文件） | `204 No Content` |
| `POST /api/skills/upload-ref` | Multipart `file`（PNG/JPG/WebP `<= 10MB`） | `{ fileRef, previewUrl }`（落盘 `personal/{uid}/skills/...`） |

- **DTO 字段增量（100% 向后兼容）**：
  - `SkillSummaryDto`：`{ id, externalId, name, description, categoryId, categoryName, authorName, inputHint, coverUrl, refCount, tokenEstimate, skillType, promptFragment, refAssets, defaultParams, isOwned, isBuiltin, isDefaultActive, forkedFromId, updatedAt }`
  - `SkillDetailDto`：`SkillSummaryDto` + `{ authorAvatar, modelTags, contentMd, sourceUrl }`
  - **租户加固同步点**：`AgentController`（`/skills/quick-search`, `/skills/resolve`, `/skills/custom` 落库 `ownerId`, `/skills/categories`）、`AgentContextBuilder`（`findByExternalId` 按 `ownerId` 过滤）、`AgentToolRegistry`（搜索/加载全量带租户隔离）。

#### C. `/api/library/assets`（`LibraryController`，旧 `/works` 与 `/3d-models*` 保留并补齐租户隔离）

| Method & Path | 请求 / 查询参数 | 响应 JSON |
| :--- | :--- | :--- |
| `GET /api/library/assets` | `?ipKind=&category=&tag=&q=&pinnedOnly=false&mineOnly=false`（默认排除 `WORK/THREE_D_MODEL/SUBTITLE`；排序 `pinned DESC, createdAt DESC, id DESC`） | `LibraryAssetDto[]` |
| `GET /api/library/assets/{id}` | —（校验 `ownerId == null \|\| ownerId == uid`） | `LibraryAssetDto` |
| `POST /api/library/assets/upload` | Multipart `file`（`image/*, video/*, audio/*`，含 WebP）+ 可选 `name, category, ipKind, description, tags, metaJson, pinned` | `LibraryAssetDto`（落盘 `personal/{uid}/...`） |
| `POST /api/library/assets/from-ref` | `{ fileRef, name, ipKind, description?, tags?, contentType?, thumbnailRef?, metaJson?, sourceProjectId?, pinned? }` | `LibraryAssetDto`（校验 `canAccess` → `linkOrCopy` → 幂等去重） |
| `PUT /api/library/assets/{id}` | `{ name?, category?, ipKind?, description?, tags?, metaJson?, pinned? }`（本人或 ADMIN） | `LibraryAssetDto` |
| `PATCH /api/library/assets/{id}/pin` | `{ pinned: boolean }`（本人或 ADMIN） | `{ id, pinned }` |
| `DELETE /api/library/assets/{id}` | —（本人或 ADMIN；仅删 DB 行，保留物理文件） | `204 No Content` |

---

## 六、Flow 上下文注入与 KV Cache 规范（Flow Context Injection）

### 1. KV Prefix Cache 不可变红线与线程安全架构

```text
HTTP Servlet Thread (FlowVoiceController)
  ├─ 1. Long userId = accessGuard.requireUserId()   ← 同步捕获，杜绝 flow-sse 池 ThreadLocal 丢失
  ├─ 2. String block = personalizationContextService.renderForFastBrain(userId, turnId, muted)
  │     └─ RAM ConcurrentHashMap (60s TTL, max 512) + turnSnapshotCache (userId:turnId, 30s TTL)
  │        → <0.1ms 命中 · 0 SQLite 写 · ReAct Hop-0..N & Pass-1/Pass-2 100% 字节一致
  └─ 3. sseExecutor.submit(...) → buildMessages(STATIC_SYSTEM_PROMPT[0], recentTurns[1..k], userMsg[last])
                                      ↑ 100% 全局跨用户常量                  ↑ 唯一允许注入点
```

- **绝对禁止修改的全局静态前缀**：
  - `FlowFastRouterService.STATIC_SYSTEM_PROMPT`、`DIRECTOR_SUBAGENT_SYSTEM_PROMPT`、`SLOW_BRAIN_PLAYBOOK_AND_DFM`；
  - `FlowToolSchemas.openAiTools()`（20 工具）与 `directorOpenAiTools()`（8 工具）—— Phase 2 **新增 0 个工具**，确保 `warmup()` 全局跨用户 KV Cache 命中率 100% 与 `FlowCanvasBackendRefactorTest` 零扰动。
- **修复 Pass-2 幻觉纠偏 ThreadLocal 隐患**：`FlowFastRouterService` 的 Pass-2 纠偏在 `sseExecutor` 异步线程内调用 `buildMessages(...)`，因此必须在 Servlet 线程预渲染不可变 `personalizationBlock` 并显式传入 Pass-1 与 Pass-2（同时同步接入 `buildDirectorMessages` 与 `deepThink`）。
- **请求 DTO 零破坏扩展**：
  - `FlowRouteRequest`：`+ Boolean personalizationMuted`, `+ String turnId`（前端同轮 ReAct Hop-0..N 复用同一 `turnId`）。
  - `DirectorStreamRequest` / `DeepThinkRequest`：`+ Boolean personalizationMuted`。
  - `RunCanvasToolRequest`：`+ Boolean personalizationMuted`, `+ Boolean skipDefaultSkills`。

### 2. 三层注入预算与精确线缆格式

| 注入层级 | 硬上限 | 包含字段 | 静音 / 空态表现 |
| :--- | :--- | :--- | :--- |
| **Tier 1 · 快脑（`route` / `routeStream`）** | **联合 `<= 300` 中文字符（`<= 250 tokens`）** | ① `[创作者偏好(缺省基调，低于本轮指令与项目设定)]`（`<= 180c`：默认规格 + 美学 + 禁忌 + 置顶记忆贪心填充）<br>② 可选超薄 `[个人技能]`（最多 5 条，`<= 60c`）<br>③ 可选超薄 `[个人资产]`（最多 8 条，`<= 60c`） | 严格 **`""`（0 bytes）**，不输出空标题 |
| **Tier 2 · 慢脑（`directorStream` / `deepThink`）** | **`<= 280` 字符（DNA/记忆）** + 薄索引 | 完整底色（含 `directorialVoice`）+ 最多 8 条启用的记忆卡 + 技能/资产薄索引 | 严格 **`""`（0 bytes）** |
| **Tier 3 · 图像/视频生成（`WorkspaceWorkflowService`）** | **`<= 95` 字符**（挂 `STYLE` 时 `<= 40c`） | 仅 `image.generate` / `video.generate`：视觉向 `aestheticDna` + `avoidanceRules` + 最多 2 条置顶 `VISUAL/AVOID` 记忆；**绝不注入** `directorialVoice` / `DIRECTING` 记忆 | 静音/关闭/`AUDIO`/`*.process` 原样返回 `prompt` |

```text
[当前模式] sync
[创作者偏好(缺省基调，低于本轮指令与项目设定)]
默认: 9:16 | 生图=doubao-seedream-5-5-261028 | 生视频=doubao-seedance-2-5-260628 | 5s
美学: 胶片暗房冷青阴影配暖钠灯高光，35mm颗粒感
禁忌: 禁用塑料HDR、荧光赛博、对称证件照构图
记忆: 夜戏暗部保留青灰层次；主角首镜优先背面切入
[个人技能]
暗房黑白胶片(STYLE/默认); 15s强钩子(WORKFLOW)
[个人资产]
林晚(角色); 冷调胶片(风格); 沉稳男旁白(声音)
[创作备忘录]
...
```

### 3. Prompt-Injection 防护与防泄露规范

- **输入净化（`PersonalizationContextService`）**：所有用户文本在拼装前统一剥离 `<think>`、`</think>`、`<|im_start|>`、`<|im_end|>`、ASCII 控制符与换行符；中性化可伪造协议头（`[当前模式]`、`[用户指令]`、`[画布拓扑]`、`[正式素材]`、`[创作备忘录]`、`[最新画布拓扑]`、`【系统校验纠偏】`、`[创作者偏好`、`[个人技能`、`[个人资产`），防止通过个人记忆提权篡改 `autonomyMode` 或伪造用户指令。
- **字幕防泄露同步**：在 `FlowFastRouterService.LEAK_PATTERN` 中追加 `\[创作者偏好[^\]]*\]|\[个人技能\]|\[个人资产\]|\[激活导演技法\]`。
- **日志脱敏**：严禁将原始个人品味/记忆/技能文本写入 Staff 可见的 `FlowTraceLogger`（`/api/flow/trace/recent`）。

---

## 七、前端暗房 UI/UX 与组件规范（Frontend UI/UX）

### 1. 暗房单色设计系统（锁定 `.pl-*` 作用域，100% 对齐 `/workshop`）

- **壳层与滚动**：`routeLoaders.ts` 与 `App.tsx` 将 `/library`、`/skills` 加入影院路由与全视口舞台，依托 `AppSidebar` 72px 左侧三岛悬浮栏（`.has-rail-gutter`），内部独占 `.pl-root` + `.pl-scroll`（最大宽度 `1320px`，`padding-inline: clamp(16px, 2.4vw, 32px)`）。
- **核心 Tokens（严格零紫色、零彩色 Chrome，仅用户媒体载色）**：
  - 表面层级：`#060606`（void）→ `#111111`（surface）→ `#18181b`（elevated）→ `#222226`（hover）；悬浮抽屉 `rgba(11,11,14,0.94)` + `blur(32px) saturate(145%)` + 顶光细边 `inset 0 1px 0 rgba(255,255,255,0.09)`。
  - 文字墨阶：`#ffffff`（主）/ `#a8a8a8`（次）/ `#787878`（弱）；唯一反转主按钮 `#ffffff` 底 / `#060606` 字（每页顶栏最多 1 枚）；危险态唯一语义色 `#f87171`。
  - 细线与圆角：`rgba(255,255,255, 0.09 | 0.18 | 0.42)`；胶囊/开关 `999px`、无框卡片 `14px`、浮层菜单 `13px`、右侧悬浮抽屉 `24px`。
  - 标志动效：复用 `/workshop` 四角呼吸取景框（`.pl-corner`，`640ms cubic-bezier(0.22, 1.95, 0.36, 1.28)`）、`38×22px` 单色开关 `.pl-switch`、`prefers-reduced-motion` 全量降级。
- **Zoom & Portal 安全**：全局桌面端 `body { zoom: 1.2 }` 下，所有浮层菜单与右侧抽屉**必须**通过 `createPortal(..., document.body)` 挂载于 `.pl-portal-root` 内，且定位使用 `clampFixedMenuPos`；避免跨轴 Framer `layoutId` FLIP 失真；**严禁复用** `components/ui/apple-ui.tsx`（含硬编码紫色 `--accent`）。

### 2. `/library` 单行吸顶顶栏与三支柱微交互

- **单行吸顶顶栏**：左 `个性化`（`20px/600`）+ `1×14px` 细竖线 + 3 枚单色 Tab（`品味与记忆` | `个人技能` | `常驻资产`）；右按需显露可折叠搜索胶囊（`/` 快捷键，仅技能/资产页显示）+ 资产页批量 `···` + 单一纯白 CTA（`+ 记一条` / `+ 新建技能` / `+ 上传资产`）。
- **Pillar 1 · `品味与记忆`（`CreatorDnaSection.tsx`）**：
  - 居中编辑栏（`max-width: 920px`），**无“保存”按钮**（防抖/失焦乐观自动保存 + 右上角 1.4s 静默 `已同步` 微提示）。
  - **创作底色**：顶栏 `默认生效` 开关 + 3 行细线内联编辑（`视觉美学` / `导演倾向` / `创作禁忌`）+ 紧凑单色默认规格条（画幅胶囊、从 `modelCatalog.ts` 读取的默认生图/生视频模型、时长胶囊）。冷启动空白时提供 3 枚单色一键启蒙胶囊。
  - **创作记忆**：顶部常驻 1 行快速回车录入框（静默默认 `VISUAL`，附轻量 3 胶囊 `视觉|运镜|禁忌`）+ 扁平细线记忆列表（行内点改、点击切换分类、置顶、单行开关、悬停删除触发底部 4 秒 `已遗忘 · 撤销` 胶囊）。
- **Pillar 2 · `个人技能`（`PersonalSkillsSection.tsx` + `SkillDetailDrawer.tsx`）**：
  - 顶栏范围切换 **`我的技能`**（默认，3 枚单色过滤：`全部 · 风格配方 · 导演技法`）| **`平台精选`**（平台分类横滑胶囊）。
  - 无框暗房卡片网格 + `.pl-corner` 悬停四角框（无图技能呈现纯单色排版标本板，彻底消灭彩虹海报）；底部单行信息（名称 + `风格`/`技法` + 跨个人/平台通用的内联 `默认` 开关 + 平台卡片悬停 `收为我的` Fork 图标）。
  - 单一悬浮抽屉 `SkillDetailDrawer`（`min(640px, 92vw)`，支持新建/编辑/平台只读+一键 Fork）：`STYLE` 展示 `promptFragment`（`<= 400` 字）+ `0–3` 张参考图条（直传或选常驻资产）+ 轻量 `defaultParams`；`WORKFLOW` 展示 Markdown 编辑/安全预览（严禁未清洗 `dangerouslySetInnerHTML`）+ 折叠式 L3 `references`。
- **Pillar 3 · `常驻资产`（`PersonalAssetsSection.tsx`）**：
  - **零上传弹窗**：顶部 `+ 上传资产` 直接拉起原生多选文件选择器 + 全区域拖拽上传（`.is-dragover` 白边反馈），支持 `image/*, video/*, audio/*`（含 WebP），按类型自动推断 `ipKind`。
  - 6 枚单色过滤胶囊（`全部 · 角色 · 风格 · 场景 · 道具 · 声音`）+ 有标签时自动显现的扁平 `#tag` 行。
  - 4 列无框接触印样网格（图像/视频/音频单色波形 + `.pl-corner`）+ 单行底注（双击行内重命名 + 角色词 + 置顶 5px 白点）+ 悬停右上角置顶/`···` 菜单；批量模式底部浮现 `.pl-batch-dock` 并以串行 `for...of` 删除避免 SQLite 写锁竞争。
  - 点击卡片展开 `460px` 右侧悬浮详情抽屉：原比例媒体预览/音频播放器 + 名称、`ipKind` 5 胶囊、IP 一致性说明（`<= 200` 字）、行内 `#tag`（最多 5 个）自动保存 + 下载/删除（温和提示*“仅移出常驻资产，不影响历史项目画布与素材”*）。

### 3. Flow Canvas 零噪集成触点（严禁新增画布常驻按钮/红点）

1. **`FlowToolComposer.tsx` & `DarkroomToolNode.tsx`**：`@` 菜单追加 `常驻资产` 分组，选中后经 `addSourceFromLibraryAsset` 直接连线复用 `fileRef`；`/` 菜单接入 `/api/skills/quick-search`（个人与默认技能置顶，5px 白点标识）；修复外部清空 `skills` 时 `hasContent` 未重置的旧 bug；`audio.tts` 禁用 `/` 技能误触。
2. **`FlowVaultDrawer.tsx`**：抽屉头新增 `本项目 | 常驻资产` 双段单色切换，直接双击/拖入画布，取代重型导入弹窗。
3. **`CanvasStage.tsx`**：复用现有节点右键 `save` 菜单，媒体节点追加 `收入常驻资产`，有词工具节点追加 `存为个人技能` 紧凑浮层。
4. **`FlowVoiceStage.tsx` & `flowCoordinator.ts`**：折叠态 Dock 0 改动；展开态头栏加 1 枚极简图标弹窗（仅 `本画布启用品味` 开关 + `管理个性化 ↗`）；展开态用户消息悬停显露 `记为偏好` 行内 1 行快录；`streamFlowRoute` 透传 `personalizationMuted` 与同轮稳定的 `turnId`。

---

## 八、红队裁决与防回流红线（Red-Team Decisions）

经 `redteam-occam`（产品/奥卡姆）与 `redteam-eng`（工程/安全/SQLite）两轮红队对抗审视，以下裁决为 Phase 2 及后续演进的**不可违背防回流红线**：

| 编号 | 裁决项 | 最终决定（Binding Ruling） | 核心理由 |
| :--- | :--- | :--- | :--- |
| **RT-01** | Profile 冗余字段与开关 | **砍除** `creativeManifesto`、`autoApplyToGeneration`、`preferredResolution` | 消除与 `directorialVoice`/记忆卡/全局+单画布静音的重叠，避免跨模型分辨率失效 |
| **RT-02** | 技能多态与收藏三态混乱 | **砍除** `SNIPPET`/`PROMPT` 与 `pinned_skill_ids_json`；锁定 **2 态（`STYLE\|WORKFLOW`）+ 单源 `active_skill_ids_json`** | 消灭“该建记忆还是片段”的脑裂；同时支持个人与平台精选技能设为默认 |
| **RT-03** | 语音偏好捕获工具 | **否决新增 Flow 工具**（0 新工具，保持 20+8 静态工具集） | 守住全局 KV Cache 字节不变，杜绝小模型把单项目口语误写入全局品味与热路径写 SQLite |
| **RT-04** | 过早优化接口与小工具 | **砍除** `/insights`、`/distill`、UI 端 `context-preview` 调试抽屉、`palette://inline` 色板工坊、画布右键 VLM 提炼、节点平铺默认技能胶囊、`AssetUploadModal` | 严守奥卡姆剃刀与暗房零噪美学，防止额外 LLM 账单与 UI 膨胀 |
| **RT-05** | 快脑联合 Token 天花板 | 锁定联合硬上限 **`<= 300 中文字符`（`<= 250 tokens`）**（偏好 `<=180c` + 技能 `<=60c` + 资产 `<=60c`），空/静音 `0 bytes` | 阻止三支柱各自叠加突破 340+ tokens 拖慢 300–500ms 快脑路由 |
| **RT-06** | SQLite 并发与迁移安全 | 零 `@Enumerated` 新增列；存量表全可空 + `DatabaseMigrationRunner(@Order(1))`；`@Transactional` 仅包短本地写（严禁包 HTTP） | 杜绝 SQLite `CHECK` 锁死、`ADD COLUMN NOT NULL` 崩溃与 `BUSY_SNAPSHOT` 触发 8 次重复计费 |
| **RT-07** | 存储级多租户与 IDOR | 全新 `personal/{uid}/...` 前缀 + `AssetStorage.linkOrCopy` + `FileController.canAccess` 禁 `..`/`\`/前导 `/` + 归档前必验权 | 封堵 `Asset`/`SkillLibraryItem`/`library/*` 历史全站跨用户越权漏洞，且零磁盘拷贝冗余 |
| **RT-08** | 扩散模型安全与模式顺序 | 修复 `withSkillContext` 双倍 prompt；严禁向扩散 API 倾倒 `WORKFLOW` `contentMd`；先算 `resolvedMode` 再按条件挂 `STYLE` 参考图 | 防止破坏首尾帧槽位、防止 `@引用`/`[区域N]` 失效及扩散模型退化 |
| **RT-09** | SSE ThreadLocal 与 ReAct 缓存 | Servlet 线程同步捕获 `userId` 并预渲染 `personalizationBlock` 传入 Pass-1/2；`turnId` 30s 服务端冻结 Hop-0..N；同步 `LEAK_PATTERN` | 解决 `flow-sse` 线程池丢失 `UserContext` 及 ReAct 跨跳 KV Cache 击穿 |
| **RT-10** | 历史遗留零回归与 CSS 统一 | 保留 `/api/workshop/skills`、`/api/library/works`、`/api/library/3d-models*` 及 `/workshop/:id/legacy`；锁定统一 `.pl-*` CSS 前缀 | 保障旧版工作台、导演台与样式选择器 100% 不回归；顺带修复 `flowDigest.ts` 既有 TDZ 缺陷 |

---

## 九、Phase 2 零冲突并行切分与验证矩阵（File-Ownership Split & QA）

### 1. 零冲突文件所有权矩阵（10 条并行实施泳道 + 1 条 QA 泳道）

> **铁律**：每条泳道严格独占下表所列文件，严禁越界编辑他组文件；保护文件（`api/client.ts`、`index.css`、`theme.css`、`AppSidebar.*`、`pages/workspace/*`、`pages/workshop/*`、`AccountPage.tsx`、`FlowToolSchemas.java`、旧版 `workshop/Skill*`）全员只读。

| 泳道 | 负责人 | 独占文件清单（新建 / 修改） | 依赖关系 |
| :--- | :--- | :--- | :--- |
| **BE-1** | `be-prep` | *(全绿地新建)* `src/main/java/com/aigc/platform/personalization/`：`UserPersonalizationProfile.java`, `UserPersonalizationProfileRepository.java`, `UserMemoryItem.java`, `UserMemoryItemRepository.java`, `PersonalizationDtos.java`, `PersonalizationService.java`, `PersonalizationContextService.java`, `PersonalizationController.java` | 无（首波启动） |
| **BE-2** | `arch-skills` | `skills/SkillLibraryItem.java`, `SkillLibraryRepository.java`, `SkillLibraryService.java` *(新)*, `SkillLibraryController.java`, `SkillSeedRunner.java`; 租户加固：`agent/AgentController.java`, `AgentContextBuilder.java`, `AgentToolRegistry.java` | 依赖 BE-1 Service 签名 |
| **BE-3** | `arch-assets-ip` | `asset/Asset.java`, `AssetRepository.java`, `storage/AssetStorage.java`, `LocalFileStorage.java`, `file/FileController.java`, `library/LibraryService.java`, `LibraryController.java`, `job/Generate3DModelJobHandler.java` *(及 `GenerateAssetJobHandler.java` 如存在)* | 依赖 BE-1 `evict` |
| **BE-4** | `arch-dna-memory` | `config/DatabaseMigrationRunner.java`, `flow/FlowRouterEngine.java`, `FlowFastRouterService.java`, `FlowVoiceController.java`, `workshop/WorkspaceWorkflowService.java` *(及 `WorkspaceWorkflowController.java` 如含请求 DTO)* | 依赖 BE-1/2/3 契约 |
| **FE-1** | `fe-prep` | `frontend/src/api/personalization.ts` *(新)*, `stores/personalizationStore.ts` *(新)*, `pages/library/personalization.css` *(新)*, `pages/library/LibraryPage.tsx` *(新)*, `pages/LibraryPage.tsx` *(1 行转发)*, `routeLoaders.ts`, `App.tsx` | 无（锁 TS 契约与 `.pl-*`） |
| **FE-2** | `arch-vision` | `frontend/src/pages/library/CreatorDnaSection.tsx` *(新)* | 依赖 FE-1 锁定接口 |
| **FE-3** | `arch-ui-ux` | `frontend/src/pages/library/PersonalSkillsSection.tsx` *(新)*, `SkillDetailDrawer.tsx` *(新)* | 依赖 FE-1 锁定接口 |
| **FE-4** | `audit-library` | `frontend/src/pages/library/PersonalAssetsSection.tsx` *(新)* | 依赖 FE-1 锁定接口 |
| **FE-5a** | `audit-skills` | `pages/flow-canvas/types.ts`, `components/FlowToolComposer.tsx`, `components/DarkroomToolNode.tsx`, `stores/canvasGraphStore.ts` | 依赖 FE-1 锁定接口 |
| **FE-5b** | `audit-flow-ctx` | `pages/flow-canvas/stores/canvasVaultStore.ts`, `components/FlowVaultDrawer.tsx`, `components/CanvasStage.tsx`, `components/FlowVoiceStage.tsx`, `flow-engine/flowCoordinator.ts`, `flow-engine/flowDigest.ts` *(含 TDZ 修复)*, `styles/flow-canvas.css` *(仅文末追加)* | 依赖 FE-1 + FE-5a `addSourceFromLibraryAsset` |
| **QA** | `qa-verifier` | `src/test/java/com/aigc/platform/personalization/PersonalizationBackendTest.java` *(新)*, `src/test/java/com/aigc/platform/flow/FlowCanvasBackendRefactorTest.java` *(同步构造 Mock)* | BE-1..4 与 FE-1..5 汇总后全量门禁 |

### 2. Phase 2 强制验收门禁（Verification Matrix）

所有命令基于 Windows PowerShell 5.1（使用 `;` 分隔，绝不使用 `&&`/`||`；所有单测必须运行在隔离临时 SQLite，严禁触碰 `data/app.db`）：

1. **后端 JUnit 5 全量测试（保留既有 15 项 + 新增 `PersonalizationBackendTest`）**：
   - 命令：`$env:JAVA_HOME=(Resolve-Path "jdk\jdk-17.0.9+9").Path; $env:Path="$env:JAVA_HOME\bin;$env:Path"; & ".\maven\apache-maven-3.9.6\bin\mvn.cmd" -B "-Dfile.encoding=UTF-8" test`
   - **Gate 1 · CRUD 与约束**：冷启动 GET 零落库、记忆 30/20 与默认技能上限 3 校验、写操作缓存即时驱逐。
   - **Gate 2 · 多租户强隔离**：User B 访问/修改/删除 User A 的 Profile、Memory、Personal Skill、Personal Asset 全返回 `403`/`404`；`FileController.canAccess("personal/{uid}/...")` 跨租户与 `..`/`\`/前导 `/` 路径遍历全拒。
   - **Gate 3 · KV Cache 与生成安全**：不同用户调用 `FlowFastRouterService` 时 `messages[0]` 与 `STATIC_SYSTEM_PROMPT` 100% 字节相等、工具数恒定 20+8；同 `turnId` ReAct Hop-0..N 字节冻结；快脑总块 `<= 300` 中文字符；Prompt-Injection 标记剥离与 `LEAK_PATTERN` 命中；`withSkillContext` 单次 prompt、绝不倾倒 `WORKFLOW` `contentMd`、`resolvedMode` 先于 `STYLE` 参考图判定。
   - **Gate 4 · SQLite 全新与老库迁移**：模拟 Phase 1 旧版 `asset` / `skill_library_item` / `skill` 临时 SQLite 文件启动 `DatabaseMigrationRunner` + `SkillSeedRunner`，验证零 `CHECK` 异常、旧预设幂等迁移且不覆写个人技能。
2. **前端严格类型检查与生产构建**：
   - 命令：`Push-Location frontend; npm run build; Pop-Location`（执行 `tsc -b && vite build`），要求 `EXIT 0`、零 TypeScript 严格模式错误、`/library` 与 `/skills` 懒加载分块正常。
3. **端到端暗房美学与闭环验收**：
   - 冷启动 `/library` 呈现纯黑白暗房单色 UI（零紫色/零 KPI 卡片/零 `WorksTab`/零彩虹海报），3 支柱内联编辑、直接上传、拖拽归档、4s 撤销全部闭环；
   - 画布端 `@` 召唤常驻资产、`/` 挂载个人技能、`FlowVaultDrawer` 切换、右键归档/存技能、`FlowVoiceStage` 展开态静音与悬停 `记为偏好` 全部生效；
   - 双账号实测零串号，`/workshop/:id/legacy`、`/settings`、`/home` 零回归。
