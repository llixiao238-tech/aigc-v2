# 再分镜工作台 · 右栏对话式 Agent 生成面板 — 设计文档

日期：2026-09-02
状态：已与用户逐项确认（布局线框 v1 → v2 → v3 + 类型/模式同行修正）

## 1. 背景与目标

现有分集详情页（再分镜工作台）右栏为"AI 生成"面板：生成模式 / 素材引用 / 提示词 / 参数等折叠区块 + 底部「立即生成」。已有一次性「提示词优化」按钮（`/api/workshop/optimize-prompt`，按 H3 规范重写）。

目标：将右栏整体重构为**对话式 AIGC 内容创作 Agent 面板**，以提示词对话为核心交互，参数与参考素材内联集成，形成「对话打磨 → 回填 → 生成 → 结果卡片」的闭环。

市场对标：即梦 AI 片场 Agent 模式 / Octo 叙事助手、花生AI 对话式编辑、驾驭AI 多轮提示词打磨。

## 2. 已确认的需求决策

| 决策点 | 结论 |
|---|---|
| 形态 | 不做双模式，右栏**直接重构**为对话式面板 |
| 生成闭环 | Agent 优化结果**自动回填输入框**；聊天区承载 Agent 提问、用户消息、生成结果卡片 |
| 参数 | **常驻紧凑参数条**（与生成按钮同行） |
| 操作区分 | 输入框配「**优化提示词**」「**生成**」两个按钮 |
| 参考素材 | **消息/卡片附件式**：输入框左侧参考卡片区 |
| 对话作用域 | **按分镜保存**（后端持久化，前端先行内存态按 shotId 隔离） |
| 结果卡片 | 点击预览 + **自动进中间素材区**（沿用现有 outputs 刷新机制） |
| 输入区 | 可**放大**（全屏编辑弹窗）+ 卡片**拖拽上边缘自由增高** |
| 参考卡片 | 正方形圆角卡片；未导入=虚线占位卡；多张**叠放**，**悬停垂直向上展开**，每张可删 |
| 类型/模式 | **生成类型（图片/视频/3D）与生成模式同行**展示 |
| 实现顺序 | **前端先行**，后端 AGENT_CHAT 多轮接口为第二阶段 |

## 3. 布局结构（自上而下）

```
┌─ 面板头 ────────────────────────────────┐
│ ●AI 创作 Agent   已接入分镜上下文  [清空对话] │
│ [🎬 3D导演台]（细条入口）                    │
├─ 聊天区（flex:1 滚动，卡片增高时让位）────────┤
│  Agent 欢迎语（无消息时静态展示）              │
│  用户消息（右紫色气泡 + 附件名 chips）         │
│  Agent 追问/优化结果（左白气泡，优化结果含     │
│   tinted 提示词块 + "✓已回填输入框"标记）     │
│  生成结果卡片（缩略图行 / 生成中占位 / 失败）  │
├─ ╔═ 生成大卡片（白色大圆角，浮于面板内）═════╗ │
│  ║ ── 拖拽条（上边缘，增高/降低卡片）──        ║ │
│  ║ [图片|视频|3D模型] [参考生|首帧生|首尾帧…] ║ │  ← 类型+模式同行
│  ║ [参考卡片区]  [提示词输入框(⛶放大)]       ║ │
│  ║   (叠放/悬停上展)  (设定标签可拖入)        ║ │
│  ║ [16:9][1080P][10s][×1][模型▾] [优化][生成]║ │  ← 参数+按钮同行
│  ╚═══════════════════════════════════════╝ │
└─────────────────────────────────────────┘
```

### 参考卡片区形态
- **multi**（图片生成/视频参考生/3D参考图）：叠放堆 + 计数徽标，点击开素材选择弹窗（多选），悬停向上展开成列（每张 ✕ 删除 + 顶部「＋添加」）
- **single**（视频首帧）：单张方形卡（占位/已选图）
- **dual**（视频首尾帧）：两张并排方形卡（首帧/尾帧标签）
- **inpaint**（图片局部重绘）：方形底图卡（更换/移除）+「框选区域」入口（沿用裁剪弹窗）
- 支持从中间素材区**拖拽 Output 到卡片**（沿用 handleDropOutput）

### 参数 chips（向上弹出 popover）
画幅 16:9/9:16 · 画质（按模型分组选项）· 时长 4-15s（步进器）· 数量 1/2/3 · 模型（当前类型模型列表）
3D 类型：生成类型（带纹理/白模）+ 高级参数（PBR/面数/多边形/格式）popover；输入方式（参考图/文字）作为模式 chips

## 4. 技术方案（方案1：后端会话持久化 + 同步调用）

### 4.1 前端（本阶段）

**新组件** `frontend/src/pages/workshop/AgentPanel.tsx`：
- 纯展示+交互组件，所有生成状态留在 `EpisodeDetail`（props 传入），保持 handleGenerate/轮询/弹窗不动
- 聊天状态组件内维护：`Record<shotId, ChatMsg[]>`（第二阶段换后端接口）
- `ChatMsg = { id, role: 'user'|'agent', kind: 'text'|'optimize'|'gen-result', content?, attachmentNames?, status?: 'generating'|'done'|'failed', outputIds?, ts }`
- 卡片高度 `cardH` state（clamp 230px ~ 面板75%），上边缘 pointer 拖拽

**EpisodeDetail 改动**：
- `motion.aside` 内部 JSX（头部/滚动区/生成footer）整体替换为 `<AgentPanel {...props} />`
- `handleOptimizePrompt` 拆为 `optimizePromptApi(prompt): Promise<string>`（返回结果由 AgentPanel 回填）
- 新增 `lastGenOutcome: 'success'|'fail'|null` 供结果卡片判定
- 保留：收起手柄、素材弹窗、裁剪弹窗、提示词放大弹窗、3D 弹窗、预览弹窗
- 移除：genSections/toggleGenSection、旧右栏 JSX、rightScrollRef/rightMask（若不再他用）

**闭环逻辑**：
- 优化：push 用户消息 → 调 `/api/workshop/optimize-prompt` → push Agent 消息（含优化文本）→ `setPrompt(optimized)` 回填
- 生成：push 用户消息 + gen-result(generating) → `handleGenerate()` → genJobId 完成（成功/失败由 lastGenOutcome）→ diff outputs 新增 id → 更新结果卡片缩略图 → 点击 `setPreviewOutput` 预览
- 消息新增自动滚动到底部

### 4.2 后端（第二阶段）

- `conversation` 表（shotId、role、kind、content、attachment_refs、output_ids、created_at）按分镜持久化
- `POST /api/workshop/shots/{id}/agent-chat`：增量消息 + 参数/附件上下文 → 后端拼历史注入分镜剧情/设定 → `AGENT_CHAT` scene（新增多轮 messages 支持于 OpenAITextModelAdapter）→ 返回回复 + 可选回填提示词
- Token 记账沿用 TokenRecorder；流式（SSE）为可选增强，不在首版

## 5. 错误处理

- 优化失败：Agent 消息显示错误态（红色文案），输入框保持原值
- 生成失败：结果卡片显示失败态 + 错误摘要（详情走现有 toast）
- 空提示词点优化/生成：沿用现有校验 toast
- 切换分镜：各自对话独立；未选中分镜时生成按钮禁用（沿用现有 disabled 逻辑）

## 6. 测试要点

- 三种类型 × 各模式切换时参考卡片区形态正确（multi/single/dual/inpaint）
- 卡片拖拽增高不越界、聊天区自动让位
- 优化回填、生成结果卡片（多张/视频/失败）、点击预览
- 拖拽 Output 到参考卡、拖拽设定名到提示词框
- 收起/展开右栏、3D 导演台入口、各弹窗正常
- `npm run build` 通过、无未使用变量告警
