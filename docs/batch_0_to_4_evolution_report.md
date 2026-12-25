# Flow 画布 Agent 架构演进与 Batch 0–4 全栈测试总结报告

> **日期**：2026-12-25  
> **范围**：`aigc-platform`（Flow 画布 `/workshop/:projectId` 及全栈前后端底座）  
> **方法论**：自底向上分批穷举测试（Batch 0 → Batch 1 → Batch 1.5 → Batch 2 → Batch 2.5 → Batch 3 调研 → Batch 4 调研与底盘修复），每批先做第一性原理架构反思与门禁封板，拒绝头痛医头打补丁。  
> **核心原则**：遵循 [AGENTS.md](../AGENTS.md) 与 [flow_agent_context_spec.md](./flow_agent_context_spec.md)（奥卡姆剃刀、上下文优先、极简零噪、单一主脑 + 100% 静态 KV Prefix Cache）。

---

## 一、演进全景与健康度总览

| 阶段 | 核心主题 | 测试规模与覆盖 | 关键成果与门禁状态 |
|---|---|---|---|
| **Batch 0** | 底层协议、原生流式、KV 缓存与数据安全 | 工具契约收敛 + SSE/ASR/单测 | **20 → 16 个正交静态工具**；废除手写 `items[]` 伪流式改原生并行单卡流式；统一 `ToolSpec` 单一元数据真源；锁定 `DEFAULT_THINKING_BUDGET=256`（识图/读稿后 `384`）；消灭 SSE 500 空体 — **🟢 封板** |
| **Batch 1** | 空间上下文、可拖出/拖入 Frame 展板与 16 原子操控 | Digest 预算压测 + 2D 四邻 + 拖拽事务 | `flowDigest.ts` 严格锁定 `<=3,500` 字预算与两阶段裁剪（先保 `[焦点状态]`/`刚建`/`[平面元素]`）；世界包围盒封闭四邻；故事板升级为可拖出（`>28px` 实时收缩脱离）/拖入 Frame 容器 + 单步 `Ctrl+Z` — **🟢 封板** |
| **Batch 1.5** | 红队复合审计与全栈架构优雅收敛 | 前后端深度红队 + 并发/孤儿/CAS 压测 | **净删 ~1,900+ LOC 历史债**（废除快慢双脑 `/director/stream`/`/deep-think`、`FlowRouterEngine`、幽灵 `autonomyMode`）；口语通道彻底解耦至 `flow_clarify`；`sessionMemory` 移入静态前缀（KV 命中 `95%~98.8%`）；`ProjectService` 6 表+磁盘级联删除 0 孤儿；9/9 任务提交统一原子 `JobSubmissionGuard`；前端唯一几何真源 `worldGeometry.ts` + 纯派生展板分割线 + 全仓 `useShallow` 隔离 20Hz 渲染 — **🟢 封板（91/100）** |
| **Batch 2 & 2.5** | Luma 海报级暗房视觉、活体展板全局运镜与网络韧性 | 12 路终极综合验收（U1–U9）+ 实测 | 极简空态占位 `.fc-empty-frame`（去提示词倾倒）；聚焦白框像素级贴合 `.fc-viewport`；`bold_rule` 海报级展板（`36px/800` + `2px` 纯白分割线 + `148px` 双带呼吸净空 + Band 1/2 像素齐宽）；首卡即建活体展板并触发单次全局舞台运镜 + 双向隐式归组；故事板 `<=7` 卡硬上限；ASR/SSE 断线重试与静音门控；浮空用户长字幕严格限定语音态 — **🟢 封板（98/100，22/22 后端单测、`tsc -b`、`vite build` 全绿）** |
| **Batch 3** | 导演人格与全光谱开局策略 | **60 个真实 API 场景**（15 场景族 × 4 例 + 多轮复测） | **已完成全景调研（0 代码改动，待主观拍板）**：🟢 40 例（66.7%）自然专业默契、🟡 14 例（23.3%）主观存疑、🔴 6 例（10.0%）结构短板 |
| **Batch 4** | 影视工艺与图像+视频精修闭环 | **139 个真实 API 场景**（15 赛道，0 报错，0 白熊泄露）+ **7 层全栈源码/适配器审计** | **已完成全景调研 + 核心底盘修复落盘（15 文件已落盘，余 3 文件待收口与编包回归）** |

---

## 二、Batch 0–2.5 封板成果摘要（底层基座）

1. **单一主脑极速流式架构**：
   - `FlowToolSchemas` 锁定 16 个正交静态工具，`openAiTools()` 全链路共享不可变实例；Warmup KV Cache 命中 `98.2%`（`7936/8085`），`sessionMemory` 置入静态系统前缀位使整 Compaction 周期稳定 `95%+` 命中。
   - `canvas_create_tool_node` 与 `canvas_update_node` 彻底剥离 `say`，口语出口统一归口 `flow_clarify(question <= 20字)`，支持纯操控静默与多卡立项同轮并发短问。
2. **数据安全与持久化零回归**：
   - `ProjectService.deleteProject` 完整级联清理 6 表 + 4 类磁盘目录，消灭 SQLite ID 复用导致的旧图/文件复活；
   - `WorkspaceWorkflowService` 废除绕过 CAS 的 `updateWorkflowNodeState`，改读侧合并 `nodeRuns`；40/40 并发写入 `0×503`。
3. **Luma 暗房视觉与唯一几何真源**：
   - `worldGeometry.ts` 统一 4 处包围盒计算，自动分区线纯派生渲染（0 僵尸标注膨胀）；
   - 首卡即建活体展板 + 全局舞台单次舒缓运镜，消灭流式建卡时的镜头乒乓。

---

## 三、Batch 3 调研结论（导演人格与全光谱开局 · 60 场景）

直连 `localhost:8080/api/flow/projects/{pid}/route/stream` 覆盖模糊种子、具体点子、长剧本、推翻重来、情绪吐槽、中英混合等 15 大场景族，提炼出 **5 项待拍板底层问题**：

1. **「推翻重来 / 失败重跑」半截子断流**（`C29` / `C28`）：`canvas_delete_nodes` 不触发 ReAct 续跳，导致模型删完旧板即结束回合晾着用户；需允许同轮 `delete` + `create` 或 `update` + `prepare_run` 一步到位。
2. **空画布 `@图片1` 语法幻觉 & 角色一致性顺序**（`C11` / `C14`）：空画布无节点时偶发 `@图片1`；表情表/三视图未先锁基准定妆照（Anchor-First）。
3. **导演人格「坦诚度 / 共情度」盲区**（`C38` / `C45` / `C46`）：对老套创意闪避不敢直评、对情绪吐槽秒变工作狂、对“你是谁”直接反问未自我介绍。
4. **对比卡 / 单帧种子落卡后是否补极短收口问**（`C04` / `C23` / `C33` / `C35` / `C37`）：需拍板偏好「静默看卡」还是「补 `<=12` 字推进短问」。
5. **细节习惯微调**：`canvas_inspiration_board` 遗留 `say` 收口、非影视海报卡片标题自适应（避免硬套 `镜01`）、“整理画布”区分 `auto_layout` 与 `fit_all`、英文输入跟随语言策略。

---

## 四、Batch 4 调研与底盘修复进展（影视工艺与精修闭环 · 139 场景 + 7 层审计）

### 1. 实测表现（139 场景 · 0 SSE 报错 · 0/139 白熊否定词泄露）
- **视听与光学（36 例）**：ECU/EWS/OTS/POV/荷兰角/移轴/伦勃朗光/希区柯克变焦/120fps 升格/Show-Don't-Tell 转译专业；色卡歧义（`LC-04/05`）与亮度/展板换色（`LC-06/07`）0 误伤；逆光剪影光学冲突（`LC-08`）精准抛 A/B 折中。
- **参考链与防污染（27 例）**：首尾帧 `bindings`/替换/断线/素材直连与 2 跳自愈（`SB-01~09`）全准；「只要光色不要原人」（`SLK-01`）先识图再仅连男主 0 污染；`@引用`/`[区域1]`/`keep_old_compare` 保护全过。
- **精修、配音与剪辑台（76 例）**：局部蒙版开窗、扩图 vs 裁切选型、迁色 `refStyle` 绑定、BGM/SFX 边界零幻觉、视频打点/上游 Stale 级联/并排审片与剪辑台单步操控稳定。

### 2. 深挖出的 P0/P1 根因与修复落盘状态

| 类别 | 根因问题 | 修复落盘状态 |
|---|---|---|
| **P0 · 假死能力断崖** | `FlowToolSchemas` 仍暴露未接通的 `video.process` 子工具（`lipsync`/`character_drive`/`crop`），实测 100% 建出无法运行的假死节点 | **✅ 已落盘**：`FlowToolSchemas.java`、`FlowFastRouterService.java`、`atomicTools.ts`、`flowModelResolver.ts` 已剔除并对齐真实模型；`flowExecutor.ts` 运行时拦截待补 |
| **P0 · 后端回灌白熊词** | `PersonalizationContextService.applyToGenerationPrompt` 暗中往扩散正提示词尾部拼 `"避免：..."` | **✅ 已落盘**：已彻底停止拼接并清理死代码，同步更新 `PersonalizationBackendTest.java` |
| **P0 · 手动调色必拦停 & 扩图/裁切比例撕裂** | `color_grade` 无 `refStyle` 被守卫硬拦；`params.ratio` 未同步写 `extra.outpaintRatio`/`cropRatio` 导致扩图乱扩、裁切空转 | **✅ 已落盘**：`canvasGraphStore.ts` 已修复 `color_grade` 纯 prompt 放行、`addToolNode`/`updateNodeParams`/`selectProcessSubTool` 单一真源同步 `extra` 与清理脏槽位 |
| **P0 · 建卡绕过 `connectEdge` & 视频多图/配音静默丢参** | `addToolNode` 直推边绕过校验与 `refs` 登记；`first-frame`+`refImage` 静默丢第 2 张图；`CompshareSeedAudioAdapter` 未读 `refAudio` | **✅ 后端与 Store 已落盘**：`WorkspaceWorkflowService.java`（`startFrame`+多图安全转 `reference`）、`canvasGraphStore.ts`（统一走 `connectEdge` + 单首帧模型/配音参考音频诚实提示）、`PlatformModelCatalog.java` & `CompshareSeedAudioAdapter.java`；`flowExecutor.ts` 预校验待补 |
| **P1 · Agent 精修态失明** | `flowDigest` 与 `canvas_inspect_nodes` 不显示 `subTool`、空间标注、`invertMask`、`audioOn`、`errorMsg` | **✅ Digest 已落盘**：`flowDigest.ts` 已支持 `[tool:subTool]`、蒙版标注与静音/报错薄索引（过 `tsc --noEmit` & 15/15 校验）；`flowExecutor.ts` Inspect 详情待补 |
| **P1 · 剪辑台导入+导出竞态 & 音轨叠轨** | 首次打开剪辑台同轮导入+导出存在异步竞态；全部音频串行进 `track-a1`；拖拽缺 `window.blur` | **✅ 已落盘**：`canvasUiStore.ts` + `FlowTimelineDrawer.tsx` 已改为 FIFO `pendingTimelineQueue` 顺序消费、TTS/BGM 双轨分流与 5 处 `window.blur` 清理 |
| **P1 · 工艺纪律与路由细节** | TTS 混入“低沉男声：/第一句：”标签及超拍；`open_spatial_mask` 误开到 `outpaint`/`crop`；`open_webcam` 漏 `target`；`video.process` 跨模态换装错选 `image.process` | **✅ Prompt/Schema 已落盘**：`FlowFastRouterService.java`、`FlowToolSchemas.java`、`FlowCanvasBackendRefactorTest.java`、`flow_agent_context_spec.md` 已更新 |

---

## 五、后续待办（Next Steps）

1. **Batch 4 收口**：补齐剩余 3 个前端文件（`flowExecutor.ts`、`DarkroomToolNode.tsx`、`FlowProcessStudio.tsx`），执行全量 `mvn clean package` + `tsc -b` + `vite build`，重启服务并跑完 Batch 4 自动化回归套件。
2. **Batch 3 拍板落地**：确认 Batch 3 的 5 项导演人格/开局体验取舍后统一合入。
3. **Batch 5 长会话与端到端实测**：20+ 轮完整商业短片多轮 Compaction、多展板策展、剪辑台成片导出与真实浏览器 E2E 验收。
