# DESIGN.md — AIGC Agent Studio (`ai-agent-canvas`)

> 定位：多栏流式 AI 协作与产物预览工作台
> 适用场景：AIGC 创作平台、多模态 Agent 工作台、对话+代码/文档/画布联动产品
> 标杆参考：Vercel AI Chatbot · Cursor · Claude Artifacts · Lobe UI
> 场景类型：`workbench` | 美学流派：`linear-dark` | 信息密度：`balanced` | 默认模式：`dark`

## 1. 色彩与表面策略（Strict Palette）
- **Canvas 底色**：`#0C0E0F`
- **Surface 面板**：`#131618`
- **Elevated 抬升层**：`#1B2023`
- **主文字 / 次级 / 弱信息**：`#EFF2F4` / `#93A0A8` / `#5E6B73`
- **1px 细边框（默认 / 强化）**：`rgba(230, 244, 241, 0.08)` / `rgba(230, 244, 241, 0.16)`
- **唯一强调色（面积严格 ≤ 10%）**：`#10B981`（浅底 `rgba(16, 185, 129, 0.14)`）
- **表面法则**：微带青墨色调的深炭基底 + 翡翠绿运行态强调，严格区分对话流区域与右侧 Artifact 产物画布

## 2. 排版与圆角阶梯
- **Display**：`'Geist', 'PingFang SC', 'Noto Sans SC', sans-serif`
- **UI Sans**：`'Geist', 'PingFang SC', 'Noto Sans SC', sans-serif`
- **Mono（代码/数字/元信息）**：`'JetBrains Mono', monospace`
- **圆角阶梯（遵循同心圆角）**：`6px` / `9px` / `12px`
- **数字纪律**：所有统计、金额、时间戳、ID 强制开启 `font-variant-numeric: tabular-nums`。

## 3. 布局骨架要求
1. 左栏 220px 会话历史与预设工作流入口，支持一键折叠扩大画布
2. 中栏流式对话区（含可折叠 Thinking 链条 + Tool Call 紧凑状态胶囊 + 底部锚定 Prompt Composer）
3. 右栏实时 Artifact 预览器（支持 预览 / 代码 切换、版本对比与一键复制）

## 4. 动效与微交互纪律
- Thinking 推理块用 CSS Grid Accordion 200ms 展开；流式输出区稳定防抖动
- 禁止 `transition: all`；仅过渡 `transform` / `opacity` / `background-color` / `border-color`。
- 弹出层从触发点 `transform-origin` 由 `scale(0.95) -> 1` 展开，退场比入场更快（`110ms`）。
- 全局必含 `@media (prefers-reduced-motion: reduce)` 与 `:focus-visible` 焦点环。

## 5. Anti-Slop 绝对禁令
- 禁止紫蓝对角渐变、漂浮光斑、无意义毛玻璃背景与 >2 层圆角卡片套娃。
- 禁止空洞占位英文文案与“技能百分比进度条”。
- 任何列表/数据区必须同步实现 **Loading 骨架态、Empty 引导态、Error 重试态、长文本截断保护**。

## 6. CSS Variables 直接复用块
```css
/* Design Tokens — AIGC Agent Studio (ai-agent-canvas) */
/* 兼顾原生 CSS / CSS Modules / Tailwind 项目，严格遵循 Anti-Slop 与 Emil 动效纪律 */
:root {
  /* Surface & Neutrals (微染色中性阶，禁用死板纯黑纯白) */
  --bg-canvas: #0C0E0F;
  --bg-surface: #131618;
  --bg-elevated: #1B2023;

  /* Typography Ink */
  --text-primary: #EFF2F4;
  --text-secondary: #93A0A8;
  --text-muted: #5E6B73;

  /* Hairline Borders */
  --border-subtle: rgba(230, 244, 241, 0.08);
  --border-strong: rgba(230, 244, 241, 0.16);

  /* Single Functional Accent (≤ 10% surface area) */
  --accent: #10B981;
  --accent-soft: rgba(16, 185, 129, 0.14);

  /* Semantic Status Only */
  --status-success: #10B981;
  --status-warning: #F59E0B;
  --status-danger: #EF4444;

  /* Concentric Radii */
  --radius-sm: 6px;
  --radius-md: 9px;
  --radius-lg: 12px;

  /* Font Stacks */
  --font-display: 'Geist', 'PingFang SC', 'Noto Sans SC', sans-serif;
  --font-sans: 'Geist', 'PingFang SC', 'Noto Sans SC', sans-serif;
  --font-mono: 'JetBrains Mono', monospace;

  /* Emil Kowalski Motion Curves */
  --ease-out-expo: cubic-bezier(0.16, 1, 0.3, 1);
  --ease-out-quint: cubic-bezier(0.23, 1, 0.32, 1);
  --ease-swift: cubic-bezier(0.22, 1, 0.36, 1);
  --dur-fast: 140ms;
  --dur-normal: 180ms;
}

.tabular-nums {
  font-variant-numeric: tabular-nums;
}

:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
}
```
