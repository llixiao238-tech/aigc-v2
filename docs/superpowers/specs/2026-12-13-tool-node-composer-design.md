# 工具节点输入框化改造设计

日期：2026-12-13
范围：画布工具节点卡片（前端）+ 工作流节点运行链路（后端）+ 视频/图片模型适配器

## 1. 背景与问题

1. **生成模式分段器是半失效的装饰**：`video.generate` 的「纯文生 / 首尾帧 / 多图参考 / 视频续写」由前端 `params.subMode` 直接透传到 `mode` 字段，画布节点运行链路里没有 Agent 参与。且前端传 `first_frame`（下划线），Ark 适配器只认 `first-frame` / `first-last-frame`（连字符），**选「首尾帧」实际全部落到 default 分支当普通参考图**；「视频续写」被前端直接映射成 `reference`。分段器既增加用户选择压力，又没真正生效。
2. **参考图单列占位**：参考类输入以槽位卡片单列，与对话输入框的 `@` 引用体验不一致，卡片被撑大。

## 2. 目标

- 去掉生成模式 UI，由 Agent 轻量判断模式。
- 参考类输入收进提示词输入框，用 `@图N` 标记；标记与画布连线幂等同步。
- 技能以 `/` 插入指令片段。
- `@图N` 真正绑定到具体参考图（适配器同步改）。

## 3. 非目标

- 不改必需输入槽位：待编辑底图、源视频、驱动音轨、换脸目标、空间涂抹蒙版按钮。
- 不改其他工具的模式分段器（image.edit、threed.generate、video.enhance 等）。
- 不改聊天 Agent 路径（`AgentToolRegistry` 仍由 LLM 自行选 mode）。

## 4. 数据模型

```ts
// types.ts
interface WorkflowNode {
  /** 该 source 节点由哪个工具节点通过 @ 标记自动创建；手动连线/拖拽创建的节点没有此字段 */
  autoRefOf?: string
  params?: {
    /** 标记 → 上游节点映射；n 为稳定编号 */
    refs?: Array<{ n: number; wfNodeId: string }>
  }
}
```

## 5. 标记语法与编号

- 语法：`@图N`，N 从 1 开始，**创建时取当前最大值 +1，永不复用**（删除后允许跳号，如 `@图1`、`@图3`）。
- 标记文本**原样随提示词发给模型**。
- 运行时参考顺序：有标记的按 `n` 升序在前，无标记的手动参考按连线顺序追加在后。

## 6. 交互

### 6.1 `@` 素材选择器
- 在输入框敲 `@` 弹出项目素材选择器（复用对话面板的候选逻辑）。
- 选中素材后：
  - 若已存在连到本节点、且 `materialNodeId` 相同的 source 节点 → **复用**（幂等，不新建节点）。
  - 否则 `addSourceNodeFromMaterial` 在本节点左侧创建 source 节点并 `connectWfEdge`，置 `autoRefOf = 本节点 id`。
  - 分配新编号 `n`，在光标处插入 `@图N`，写入 `params.refs`。

### 6.2 `/` 技能
- 敲 `/` 弹出技能面板（与对话同一套技能检索接口），选中后把该技能的指令片段插入提示词。
- 不改模型、不改参数、不产生画布副作用。

### 6.3 标记 ↔ 连线同步
提示词变化后 debounce 400ms 解析：

1. 解析文本中出现的 `@图(\d+)`（按首次出现顺序）。
2. `params.refs` 中存在但文本里已无该标记 → 移除映射，并处理对应上游：
   - 节点 `autoRefOf === 本节点 id` 且无其他下游连线 → 删除该节点；
   - 节点 `autoRefOf === 本节点 id` 但有其他下游 → 只删除本条连线；
   - 节点非自动创建（手动连线）→ **不动画布**，仅移除映射。
3. 映射指向的节点或连线已不存在 → 丢弃该映射（悬空清理）。
4. 手动连线且无标记的上游：完全不受提示词影响。

## 7. 模式判断（Agent）

- 前端不再提交 `mode`（或提交空串）。
- 后端 `WorkspaceWorkflowService.runNode`：mode 为空时调用 `AgentLlmClient` 做一次轻量判断，输入 = 提示词 + 参考素材的类型与数量 + 标记编号，输出适配器原生值 `text` / `first-frame` / `first-last-frame` / `reference`。
- 失败或超时 → 回退规则：无参考 → `text`，否则 `reference`。
- 判断结果写入 job input 的 `mode`，同时修正历史遗留的下划线取值（`first_frame` → `first-frame`）。

## 8. `@图N` 真正绑定（适配器同步改）

- run-node 请求新增 `referenceLabels: string[]`，与 `referenceFileRefs` 等长；无标记的参考传空串。
- job handler 把它放进 `params.referenceLabels`（不改 `AssetRef` 结构）。
- 适配器构建 content 时，**在每张参考图前插入对应文本项**（如 `@图1`），实现图文交错绑定：
  - Ark（Seedance）content 数组已支持图文交错，优先改它；
  - 其余视频/图片适配器按同一模式补齐；未补齐的退化为"按位置约定"。

## 9. 改动清单

前端：
- `pages/workspace/types.ts`：`autoRefOf`、`params.refs`
- `pages/workspace/WorkflowToolNodeBody.tsx`：删模式分段器与参考类槽位；提示词框升级为 composer（标记渲染层 + `@` 选择器 + `/` 技能）
- `pages/workspace/workflowStore.ts`：标记解析与同步、referenceFileRefs 按标记顺序组装、提交 `referenceLabels`、不再提交 `mode`
- `pages/workspace/workspace-v4.css`：composer 与标记 chip 样式

后端：
- `workshop/WorkspaceWorkflowService.java`：mode 为空时的 Agent 判断与回退、`referenceLabels` 透传
- `workshop/WorkspaceNodeController.java`：run-node 请求体新增 `referenceLabels`
- `agent/WorkspaceGenerateVideoJobHandler.java` / `WorkspaceGenerateImageJobHandler.java`：`params.referenceLabels`
- `shared/model/ArkVideoModelAdapter.java` 及后续补齐的适配器：图文交错标注

## 10. 风险与兜底

| 风险 | 兜底 |
| --- | --- |
| Agent 判断错模式，用户无 UI 可纠正 | 只能改提示词重跑；判断结果写进 job input 便于排查 |
| 编号跳号（`@图1`、`@图3`） | 稳定编号优先于连续编号，避免指代漂移 |
| 用户手打 `@图9` 但无对应参考 | 标记仅为文本，运行时忽略；不创建节点 |
| 同步误删手动连线的上游 | 只对 `autoRefOf === 本节点` 的节点做删除 |
| 适配器未全部补齐标注 | 未补齐的退化为按位置约定，不影响生成 |
