# 前端交互反馈规范（平台 UI）

> 生效范围：`frontend/src` 下的所有页面与组件。
> 目的：统一平台内的提示、确认与输入交互，禁止浏览器原生弹窗破坏视觉与体验。

## 1. 硬性要求

1. **禁止使用** `alert()`、`confirm()`、`window.alert()`、`window.confirm()`、`window.prompt()`。
2. 所有反馈统一从平台反馈系统引入：

   ```ts
   import { feedback } from '<相对路径>/components/ui/feedback'
   ```

   相对路径规则：
   - `src/pages/*.tsx` → `../components/ui/feedback`
   - `src/pages/<子目录>/*.tsx` → `../../components/ui/feedback`
   - `src/components/<子目录>/*.tsx` → `../ui/feedback`

3. 反馈宿主 `<FeedbackHost />` 已由 `App` 的 `<ToastProvider>` 全局挂载，页面内**不要**重复挂载。
4. 组件内已有的 `useToast()` 仍可用（内部已指向统一系统）；新代码优先使用 `feedback`。

## 2. 语义选择

| 场景 | 用法 | 示例 |
| --- | --- | --- |
| 操作成功 | `feedback.success` | 保存成功、已删除版本 v3、已导出 |
| 操作失败 / 校验 / 被拦截 | `feedback.error` | 生成失败、请先填写名称、参考图最多 3 张 |
| 中性说明 | `feedback.info` | 已开始拆分，稍后自动出现 |
| 风险提醒（非阻断） | `feedback.warning` | 参考文本较长，已截取前 12000 字 |

错误提示优先展示后端返回的 `err.message`，没有时再给兜底文案：

```ts
try {
  await api(...)
  feedback.success('已保存')
} catch (err: any) {
  feedback.error(err?.message || '保存失败，请重试')
}
```

`feedback.alert(message)` 仅用于历史代码的平滑迁移，会按文案自动归类；**新代码不要使用**。

## 3. 二次确认

删除、清空、回滚、移入回收站、禁用账号等不可逆或高风险操作，必须使用平台确认弹层：

```ts
const ok = await feedback.confirm({
  title: '删除剧集',
  message: `确认删除剧集「${ep.name}」？该集分镜与画布内容将一并删除，不可恢复。`,
  danger: true,
  confirmText: '删除',
})
if (!ok) return
```

约定：

- 标题用动作短语：`删除版本`、`清空画布`、`移入回收站`。
- 正文写清**影响范围**与**是否可恢复**。
- 破坏性操作用 `danger: true`，确认按钮文案用具体的动词（删除 / 清空 / 禁用）。
- 非破坏性确认（如恢复账号）不传 `danger`，确认按钮默认「确认」。
- `confirm` 返回 `Promise<boolean>`，调用处的函数需为 `async`，并 `await`。

## 4. 输入弹层

需要用户输入少量文本时使用 `feedback.prompt`，不要使用 `window.prompt`：

```ts
const name = await feedback.prompt({
  title: '重命名',
  message: '输入新的名称',
  defaultValue: current,
  placeholder: '例如：第一章',
  validate: (v) => (v.length > 30 ? '名称不能超过 30 个字符' : null),
})
if (name == null) return
```

返回 `string | null`；`null` 表示取消。`validate` 返回非空字符串时会在弹层内展示错误。

## 5. 视觉与文案约束

- 提示、确认弹层统一使用主题变量（`--bg-card`、`--border-subtle`、`--text-primary/secondary`、`--accent`、`--error`）。禁止自定义颜色体系。
- Toast 固定右上角堆叠，成功/中性 3.4 秒、错误 4.6 秒自动消失，可手动关闭。
- 文案使用短句，避免堆栈、接口路径、英文异常名；需要多行信息时使用换行而不是拼接长句。
- 同一操作不要连发多条提示；批量操作只在开始与结束各提示一次。

## 6. 自查清单（提交前）

```bash
# 在 frontend 下执行，结果应为空（脚本与注释除外）
grep -rn --include=*.tsx --include=*.ts -E "(^|[^.[:alnum:]_])(alert|confirm|prompt)\s*\(|window\.(alert|confirm|prompt)" src
```

- [ ] 没有原生弹窗调用
- [ ] 成功 / 失败 / 中性提示语义正确
- [ ] 破坏性操作有平台确认弹层且说明后果
- [ ] `confirm/prompt` 调用处已 `await`，所在函数为 `async`
- [ ] 未重复挂载 `FeedbackHost`
- [ ] `npx tsc --noEmit` 通过

## 7. 代码位置

- 反馈系统：`frontend/src/components/ui/feedback.tsx`
- 全局挂载：`frontend/src/components/Toast.tsx`（`ToastProvider` → `FeedbackHost`）
