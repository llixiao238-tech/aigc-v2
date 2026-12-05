# AIGC 影视创作平台 — 前端 UI 动效优化计划

> 编制日期：2026-07-11 | 基于项目前端代码全量审计

---

## 一、项目结构概览

```
frontend/src/
├── api/client.ts                  # API 请求封装
├── stores/auth.ts                 # Zustand 认证状态
├── main.tsx                       # 入口
├── App.tsx                        # 路由 + Layout 包裹
├── index.css                      # 全局样式（CSS 变量 / 基础类名）
├── components/
│   ├── Layout.tsx                 # 顶部导航栏 + 品牌标识
│   ├── PillNav.tsx / .css         # 胶囊导航（GSAP 驱动）
│   ├── TiltedCard.tsx / .css      # 3D 倾斜卡片（Motion 驱动）
│   ├── SideRays.tsx / .css        # WebGL 光线背景（OGL 驱动）
│   └── GenerateImageModal.tsx     # AI 图片生成弹窗
└── pages/
    ├── LoginPage.tsx              # 登录页（电影感设计，纯 CSS @keyframes）
    ├── LibraryPage.tsx            # 资产库（Tab 切换 / 筛选 / CRUD）
    ├── AccountPage.tsx            # 账户中心（Token 总览 / 消耗明细表格）
    └── workshop/
        ├── WorkshopPage.tsx       # 创作工坊首页（项目卡片网格 + 建项目弹窗）
        ├── ProjectWorkspace.tsx   # 项目工作空间（剧本编辑 / 设定管理 / 分集管理）
        ├── EpisodeDetail.tsx      # 分镜工作台（分镜卡片 / AI 操作 / 时间线）
        └── DirectorConsole.tsx    # 3D 导演台（R3F / 人物 / 道具 / 机位）
```

### 技术栈

| 类别 | 技术 | 版本 |
|------|------|------|
| 框架 | React + TypeScript | 18.3 |
| 构建 | Vite | 5.4 |
| 路由 | react-router-dom | 6.26 |
| 状态 | Zustand + React Query | 4.5 / 5.51 |
| 图标 | lucide-react | 0.427 |
| **动效** | **motion (Framer Motion)** | **12.42** |
| **动效** | **GSAP** | **3.15** |
| **动效** | **Three.js / R3F / Drei** | **0.185 / 8.18 / 9.122** |
| **WebGL** | **OGL** | **1.0** |
| 文档解析 | mammoth | 1.12 |

---

## 二、现有动效资产盘点

### 已有动效及其分布

| 动效 | 位置 | 技术 | 复杂度 | 质量 |
|------|------|------|--------|------|
| 登录页胶片颗粒 | LoginPage | CSS `@keyframes` | 中 | 优秀 |
| 登录页镜头光晕扫描 | LoginPage | CSS `@keyframes` | 高 | 优秀 |
| 登录页字幕黑条展开 | LoginPage | CSS `@keyframes` | 低 | 良好 |
| 登录页片头文字升起 | LoginPage | CSS `@keyframes` | 中 | 优秀 |
| 登录页胶片片孔滚动 | LoginPage | CSS `@keyframes` | 中 | 良好 |
| 胶囊导航 hover 圆形扩散 | PillNav | GSAP Timeline | 高 | 优秀 |
| 导航栏入场展开 | PillNav | GSAP `width: 0 → auto` | 低 | 良好 |
| 项目卡片 3D 倾斜 | TiltedCard | Motion Spring | 中 | 良好 |
| Workshop 背景 SideRays | WorkshopPage | OGL WebGL Shader | 高 | 优秀 |
| Modal 弹性缩放入场 | WorkshopPage | Motion `AnimatePresence` | 中 | 良好 |
| 批量操作栏上滑入场 | WorkshopPage | Motion `AnimatePresence` | 低 | 良好 |
| 项目卡片网格交错入场 | WorkshopPage | CSS `animation-delay` | 低 | 基础 |
| 卡片封面图 hover 缩放 | WorkshopPage | CSS `transition` | 低 | 基础 |
| 新建项目卡 hover 上浮 | WorkshopPage | CSS `transition` | 低 | 基础 |
| Loader 旋转 | 全局 | CSS `animation: spin` | 低 | 基础 |
| 状态标签脉冲 | WorkshopPage | CSS `.pulse` | 低 | 基础 |
| 3D 导演台闪光 | DirectorConsole | CSS `@keyframes dc-fade` | 低 | 基础 |
| 3D 场景交互 | DirectorConsole | R3F OrbitControls | 高 | 良好 |

### 未覆盖动效（明显缺失）

- **页面路由切换过渡** — 无任何 route transition
- **Tab 切换过渡** — LibraryPage / AccountPage 的 Tab 切换无动画
- **列表项增删过渡** — 项目卡片增删无 layout animation
- **下拉菜单动画** — WorkshopPage 状态筛选下拉无动效
- **表格行入场** — AccountPage 消耗明细表格无 stagger 入场
- **按钮微交互** — 除 hover 变色外无 press ripple / scale 反馈
- **输入框聚焦** — 除 LoginPage 外，表单输入框聚焦无动效
- **Toast / 通知动画** — 目前使用 `alert()` 无动效
- **进度条动画** — 解析进度条仅有 CSS transition，无流光/发光效果
- **加载骨架屏脉冲** — WorkshopPage 的骨架屏缺少 shimmer 效果
- **ProjectWorkspace 页面** — 作为最复杂的工作空间，几乎没有动效
- **EpisodeDetail 分镜工作台** — 2500+ 行组件，动效极少

---

## 三、动效优化计划

### Phase 1：基础设施（1-2 天）

> 目标：统一动效工具链，建立可复用的动效原语，消除重复代码。

#### 1.1 动效工具统一与清理

**问题**：项目同时使用三套动效库（Motion / GSAP / OGL），职责边界不清晰。

**方案**：

| 动效类型 | 推荐库 | 理由 |
|---------|--------|------|
| UI 组件动效（进场 / 退场 / 布局 / 手势） | **Motion** | React 声明式，layout animation 原生支持 |
| 复杂时间线编排放（导航特效 / 序列动效） | **GSAP** | Timeline 精确控制，ScrollTrigger 生态 |
| WebGL / 着色器视觉效果 | **OGL** | 已有 SideRays 实现，轻量 |
| 3D 交互场景 | **Three.js / R3F** | DirectorConsole 已依赖 |

**行动项**：
- [ ] 将所有页面入场动画从 CSS `animation` + `animation-delay` 迁移到 Motion `<motion.div>` + `variants` + `stagger`
- [ ] 统一 Motion spring 参数为全局配置（`springConfig`），避免各页面各自硬编码
- [ ] CSS `transition` 保留用于 hover / focus 微交互（这是最佳实践）

#### 1.2 提取可复用动效组件

新建 `frontend/src/components/motion/` 目录：

```
motion/
├── PageTransition.tsx    # 路由切换过渡包裹器
├── StaggerList.tsx       # 列表交错入场容器
├── FadeIn.tsx            # 基础淡入 + 上移
├── ScaleIn.tsx           # 弹性缩放入场
├── SlideIn.tsx           # 方向滑入
├── AnimatedCard.tsx      # 卡片悬停统一封装（替代各页重复的 hover CSS）
├── ShimmerSkeleton.tsx   # 骨架屏流光效果
└── config.ts             # 统一 spring / ease / duration 配置
```

#### 1.3 全局动效 Token

在 `index.css` 的 CSS 变量中补充动效相关 token：

```css
:root {
  /* 时长 */
  --duration-instant: 100ms;
  --duration-fast: 200ms;
  --duration-normal: 300ms;
  --duration-slow: 500ms;

  /* 缓动 */
  --ease-out: cubic-bezier(0.22, 1, 0.36, 1);
  --ease-in-out: cubic-bezier(0.65, 0, 0.35, 1);
  --ease-spring: cubic-bezier(0.34, 1.56, 0.64, 1);

  /* 现有 --transition 和 --transition-colors 保留 */
}
```

---

### Phase 2：全局交互动效（2-3 天）

> 目标：覆盖所有页面通用的微交互和结构动效。

#### 2.1 路由过渡

**现状**：路由切换无任何过渡，页面直接替换。

**方案**：

```tsx
// App.tsx 中使用 AnimatePresence + motion.div 包裹 Routes
<AnimatePresence mode="wait">
  <motion.div
    key={location.pathname}
    initial={{ opacity: 0, y: 8 }}
    animate={{ opacity: 1, y: 0 }}
    exit={{ opacity: 0, y: -8 }}
    transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
  >
    <Routes>...</Routes>
  </motion.div>
</AnimatePresence>
```

**注意**：需要将 `App.tsx` 中 `Suspense fallback` 与 `AnimatePresence` 配合。

#### 2.2 页面入场统一化

**现状**：各页面入场方式不统一 — WorkshopPage 用 CSS `animation-delay`，LoginPage 用 CSS `@keyframes dc-fade-up`，其他页面无入场动效。

**方案**：使用 `FadeIn` 组件包裹每个页面的标题区和主内容区：

- WorkshopPage / LibraryPage / AccountPage：标题行 `FadeIn delay=0`，内容区 `StaggerList delay=0.1`
- ProjectWorkspace / EpisodeDetail：侧边栏 + 主区域分别 `SlideIn` 左/右

#### 2.3 列表 Layout Animation

**现状**：项目卡片网格、资产卡片网格增删时其他卡片不会重新排列（无 layout 动画）。

**方案**：

```tsx
<motion.div layout className="ws-card" transition={{ layout: { duration: 0.3 } }}>
```

配合 `AnimatePresence` 实现删除时卡片先缩小淡出，剩余卡片平滑重排。

#### 2.4 下拉菜单动画

**现状**：WorkshopPage 的状态筛选下拉直接 `display` 切换，无动效。

**方案**：用 Motion `AnimatePresence` 替换条件渲染：

```tsx
<AnimatePresence>
  {filterOpen && (
    <motion.div
      initial={{ opacity: 0, y: -6, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -6, scale: 0.96 }}
      transition={{ duration: 0.15 }}
    >
      {/* dropdown content */}
    </motion.div>
  )}
</AnimatePresence>
```

#### 2.5 Modal 过渡统一

**现状**：WorkshopPage 的 Modal 用了 `AnimatePresence`，但 LibraryPage / AccountPage 的 Modal 仍为静态显示/隐藏。

**方案**：提取统一的 `Modal` 组件（带 Motion 入场/退场），替代所有页面内联的 modal 实现。

#### 2.6 Tab 切换过渡

**现状**：LibraryPage / AccountPage 的 Tab 内容区直接替换。

**方案**：Tab 内容区包裹 `AnimatePresence` + 淡入淡出 + 轻微 Y 偏移。

---

### Phase 3：组件级微交互（1-2 天）

> 目标：提升高频交互的触感反馈。

#### 3.1 按钮交互增强

**现状**：所有按钮仅有 CSS `transition` 颜色变化，无按压反馈。

**方案**：

- 主按钮 (`btn-primary`) 添加 `active: scale(0.97)` + `transition: transform 100ms`
- 危险按钮 (`btn-danger`) 添加确认时的轻微抖动
- 所有按钮添加 `focus-visible` 的 ring 动画

#### 3.2 输入框聚焦增强

**现状**：除 LoginPage 有焦点底部渐变线外，其他页面输入框聚焦无动效。

**方案**：

- 将 LoginPage 的 `dc-field` 聚焦效果抽象为全局 `.input:focus` 样式
- 添加 placeholder 文字 focus 时的淡出/上移效果（Motion `AnimatePresence`）

#### 3.3 骨架屏 Shimmer

**现状**：WorkshopPage 骨架屏是纯灰色块，缺少流光效果。

**方案**：

```css
.ws-skeleton {
  background: linear-gradient(
    90deg,
    var(--bg-hover) 25%,
    var(--bg-card) 50%,
    var(--bg-hover) 75%
  );
  background-size: 200% 100%;
  animation: skeleton-shimmer 1.5s ease-in-out infinite;
}
@keyframes skeleton-shimmer {
  0% { background-position: 200% 0; }
  100% { background-position: -200% 0; }
}
```

#### 3.4 进度条增强

**现状**：解析进度条仅有 CSS `width transition`。

**方案**：

- 添加渐变流光效果（`background-position` 动画）
- 进度到 100% 时添加闪光脉冲
- Motion 控制进度数值的计数动画（`useMotionValue` + `useSpring`）

#### 3.5 Loader 统一化

**现状**：Loader 散布各处，实现方式不一致（`animate-spin` vs `className="spinner"` + 内联 `animation`）。

**方案**：提取统一的 `<Spinner />` 组件，支持 `size` / `color` / `variant`（spinner / dots / pulse）。

---

### Phase 4：页面级深度优化（3-4 天）

> 目标：为复杂工作页面添加场景化动效。

#### 4.1 WorkshopPage 创作工坊

| 优化点 | 方案 | 优先级 |
|--------|------|--------|
| 卡片网格入场 | `StaggerList` + scale + fade，stagger 40ms | P0 |
| 空状态动画 | 空状态图标添加轻微浮动（Motion `animate={{ y: [0, -6, 0] }}` loop） | P1 |
| 筛选切换 | 切换时卡片 grid `layout` animation 平滑过渡 | P1 |
| 创建弹窗步骤切换 | 步骤 1→2→3 内容区 slide 过渡（目前是直接替换） | P1 |
| 卡片删除动画 | `AnimatePresence exit={{ scale: 0.8, opacity: 0 }}` | P2 |

#### 4.2 ProjectWorkspace 项目工作空间

> 这是目前动效最薄弱的页面（零动效），需要重点优化。

| 优化点 | 方案 | 优先级 |
|--------|------|--------|
| 侧栏折叠/展开 | Motion `layout` + 内容区跟随调整宽度 | P0 |
| Tab 切换（剧本/设定/分集） | 内容区 fade + slide | P0 |
| 设定卡片入场 | `StaggerList` | P1 |
| 分集列表展开/折叠 | `AnimatePresence` + `motion.div layout` | P1 |
| AI 操作按钮反馈 | 点击后添加 loading → success 状态切换动画 | P1 |
| 剧本编辑区 | 输入区域 focus 时轻微发光边框 | P2 |

#### 4.3 EpisodeDetail 分镜工作台

> 最复杂的页面（2500+ 行），动效需求最大。

| 优化点 | 方案 | 优先级 |
|--------|------|--------|
| 分镜卡片列表 | `StaggerList` 入场 + `layout` 重排 | P0 |
| 分镜状态变化 | 状态标签切换时的弹性缩放 | P1 |
| AI 生成操作 | 生成中状态添加进度指示 + 完成时卡片闪光 | P1 |
| 展开分镜详情 | `AnimatePresence` + 高度动画（`motion.div` + `layout`） | P1 |
| 时间线/排序拖拽 | 如果有拖拽排序，添加 `layout` animation | P2 |

#### 4.4 LibraryPage 资产库

| 优化点 | 方案 | 优先级 |
|--------|------|--------|
| Tab 切换过渡 | fade + slide | P0 |
| 筛选切换 | 卡片网格 `layout` 动画 | P1 |
| 卡片 hover 效果增强 | 统一使用 `AnimatedCard`（scale + shadow + cover zoom） | P1 |
| 预览弹窗 | 图片加载时的 blur → clear 过渡 | P2 |
| 批量选择动画 | 选中勾选标记的弹性缩放 | P2 |

#### 4.5 AccountPage 账户中心

| 优化点 | 方案 | 优先级 |
|--------|------|--------|
| Token 数值动画 | `useMotionValue` + `useSpring` 驱动数字滚动 | P1 |
| 消耗分布条 | 初次渲染时宽度从 0 展开的 stagger 动画 | P1 |
| 表格行入场 | `StaggerList` 逐行淡入 | P2 |
| 分页切换 | 内容区 fade 过渡 | P2 |

#### 4.6 DirectorConsole 3D 导演台

| 优化点 | 方案 | 优先级 |
|--------|------|--------|
| 工具栏按钮 hover | 添加 scale + background 变色 | P1 |
| 选中对象高亮 | 选中环添加脉冲动画（Motion loop） | P2 |
| 截图闪光增强 | 当前闪光过于简单，添加快门声音效提示的视觉强化 | P2 |

---

### Phase 5：性能与无障碍（1 天）

#### 5.1 性能保障

- [ ] 对 SideRays 的 WebGL shader 确保 `IntersectionObserver` 可见性检测（已有，验证完善）
- [ ] 对不在视口内的卡片，使用 `whileInView` 替代立即触发动画
- [ ] R3F DirectorConsole 使用 `frameloop="demand"` 替代持续渲染（仅在交互时重绘）
- [ ] GSAP 动画确保 `kill()` 清理（PillNav 已实现，验证其他潜在 GSAP 用法）
- [ ] `prefers-reduced-motion` 全局降级：LoginPage 已实现，需扩展至全局

```css
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
  }
}
```

#### 5.2 Motion 全局降级

在 `config.ts` 中导出：

```tsx
export const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

export const springConfig = prefersReducedMotion()
  ? { type: 'tween', duration: 0 }
  : { type: 'spring', damping: 25, stiffness: 300 }
```

---

## 四、优先级总结

| 优先级 | 内容 | 预估工时 |
|--------|------|---------|
| **P0** | Phase 1 基础设施 + Phase 2 路由/列表过渡 + Phase 3 骨架屏/Loader | 3-4 天 |
| **P1** | Phase 2 下拉/Modal/Tab + Phase 4 各页面深度优化 | 3-4 天 |
| **P2** | Phase 4 精细动效 + Phase 5 性能/无障碍 | 1-2 天 |
| **总计** | | **7-10 天** |

---

## 五、验收标准

1. 全局页面切换有统一的 fade + slide 过渡
2. 所有列表/卡片有 stagger 入场和 layout 动画
3. Modal / Dropdown / Tab 切换均有出入场动效
4. 骨架屏有 shimmer 流光效果
5. 进度条有渐变流光 + 完成闪光
6. 所有 Loader 统一为 `<Spinner />` 组件
7. 按钮有 active 按压反馈
8. `prefers-reduced-motion` 全局降级生效
9. SideRays / R3F 在不可见时停止渲染
10. 无新增 CLS（Cumulative Layout Shift），首屏加载无回归

---

## 六、参考与灵感

- Motion 官方文档：https://motion.dev/
- GSAP ScrollTrigger（可用于未来滚动驱动动效）
- Linear / Vercel / Stripe 的 Dashboard 动效风格作为交互参考
- 现有 LoginPage 的电影感设计语言作为品牌动效基调
