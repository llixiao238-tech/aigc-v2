import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react'

/* ============================================================
   平台统一反馈系统
   - toast：成功 / 失败 / 一般提示 / 警告
   - confirm：替代 window.confirm，返回 Promise<boolean>
   - prompt：替代 window.prompt，返回 Promise<string | null>
   任何页面都不应再使用浏览器原生 alert / confirm / prompt。
   ============================================================ */

export type FeedbackType = 'success' | 'error' | 'info' | 'warning'

export interface ConfirmOptions {
  title?: string
  message: string
  confirmText?: string
  cancelText?: string
  /** 危险操作（删除、清空等）用红色确认按钮 */
  danger?: boolean
}

export interface PromptOptions {
  title?: string
  message?: string
  placeholder?: string
  defaultValue?: string
  confirmText?: string
  cancelText?: string
  validate?: (value: string) => string | null
}

interface ToastItem {
  id: number
  type: FeedbackType
  message: string
}

type DialogState =
  | { kind: 'confirm'; options: ConfirmOptions; resolve: (value: boolean) => void }
  | { kind: 'prompt'; options: PromptOptions; resolve: (value: string | null) => void }

interface Snapshot {
  toasts: ToastItem[]
  dialog: DialogState | null
}

let toastList: ToastItem[] = []
let dialogState: DialogState | null = null
let seq = 0
let snapshot: Snapshot = { toasts: [], dialog: null }
const listeners = new Set<() => void>()

function emit() {
  snapshot = { toasts: toastList, dialog: dialogState }
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function dismissToast(id: number) {
  toastList = toastList.filter((item) => item.id !== id)
  emit()
}

function pushToast(type: FeedbackType, message: string) {
  const id = ++seq
  toastList = [...toastList, { id, type, message }]
  emit()
  window.setTimeout(() => dismissToast(id), type === 'error' ? 4600 : 3400)
}

/** 仅用于兼容历史 alert 文案：按关键词归类，新代码请显式指定类型 */
function detectType(message: string): FeedbackType {
  if (/(失败|错误|异常|无法|不能|不可|请先|请填写|请选择|请上传|不支持|为空|没有|不存在|超出|最多|最少|已存在)/.test(message)) {
    return 'error'
  }
  if (/^已(保存|删除|复制|完成|生成|导出|发布|更新|添加|恢复|创建|绑定|同步|上传|开始|取消|退出|移入|重命名|排序)/.test(message)) {
    return 'success'
  }
  return 'info'
}

function settleDialog(value: boolean | string | null) {
  const current = dialogState
  dialogState = null
  emit()
  if (!current) return
  if (current.kind === 'confirm') current.resolve(value === true)
  else current.resolve(typeof value === 'string' ? value : null)
}

function openDialog(next: DialogState) {
  if (dialogState) {
    const previous = dialogState
    dialogState = null
    if (previous.kind === 'confirm') previous.resolve(false)
    else previous.resolve(null)
  }
  dialogState = next
  emit()
}

export const feedback = {
  success: (message: string) => pushToast('success', message),
  error: (message: string) => pushToast('error', message),
  info: (message: string) => pushToast('info', message),
  warning: (message: string) => pushToast('warning', message),
  /** 兼容原 alert 的调用方式；type 不传时按文案自动归类 */
  alert: (message: string, type?: FeedbackType) => pushToast(type || detectType(message), message),
  confirm: (options: string | ConfirmOptions) =>
    new Promise<boolean>((resolve) => {
      openDialog({
        kind: 'confirm',
        options: typeof options === 'string' ? { message: options } : options,
        resolve,
      })
    }),
  prompt: (options: PromptOptions) =>
    new Promise<string | null>((resolve) => {
      openDialog({ kind: 'prompt', options, resolve })
    }),
}

/* ============================ 视觉 ============================ */

const TOAST_STYLE: Record<FeedbackType, { icon: string; border: string; bg: string }> = {
  success: { icon: 'var(--success)', border: 'rgba(52,211,153,0.35)', bg: 'var(--success-light)' },
  error: { icon: 'var(--error)', border: 'rgba(248,113,113,0.35)', bg: 'var(--error-light)' },
  info: { icon: 'var(--accent)', border: 'rgba(59,130,246,0.32)', bg: 'var(--accent-light)' },
  warning: { icon: '#f59e0b', border: 'rgba(245,158,11,0.35)', bg: 'rgba(245,158,11,0.12)' },
}

const TOAST_ICONS: Record<FeedbackType, typeof CheckCircle2> = {
  success: CheckCircle2,
  error: AlertCircle,
  info: Info,
  warning: AlertTriangle,
}

function DialogLayer({ dialog }: { dialog: DialogState }) {
  const isPrompt = dialog.kind === 'prompt'
  const options = dialog.options as ConfirmOptions & PromptOptions
  const [value, setValue] = useState(isPrompt ? options.defaultValue || '' : '')
  const [error, setError] = useState('')
  const inputRef = useRef<HTMLInputElement | null>(null)
  const confirmRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    const target = isPrompt ? inputRef.current : confirmRef.current
    const timer = window.setTimeout(() => target?.focus(), 40)
    return () => window.clearTimeout(timer)
  }, [isPrompt])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        settleDialog(isPrompt ? null : false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isPrompt])

  const submit = () => {
    if (!isPrompt) {
      settleDialog(true)
      return
    }
    const err = options.validate ? options.validate(value) : value.trim() ? null : '内容不能为空'
    if (err) {
      setError(err)
      inputRef.current?.focus()
      return
    }
    settleDialog(value.trim())
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18 }}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) settleDialog(isPrompt ? null : false)
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 10000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
        background: 'rgba(8, 10, 14, 0.52)',
        backdropFilter: 'blur(6px)',
      }}
    >
      <motion.div
        role="alertdialog"
        aria-modal="true"
        initial={{ opacity: 0, y: 14, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 10, scale: 0.98 }}
        transition={{ type: 'spring', damping: 26, stiffness: 320 }}
        onMouseDown={(event) => event.stopPropagation()}
        style={{
          width: 'min(430px, 100%)',
          padding: 22,
          borderRadius: 20,
          background: 'var(--bg-card)',
          border: '1px solid var(--border-subtle)',
          boxShadow: '0 30px 70px -30px rgba(0,0,0,0.55)',
        }}
      >
        <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600, color: 'var(--text-primary)', lineHeight: 1.5 }}>
          {options.title || (isPrompt ? '请输入' : '请确认')}
        </h3>
        {dialog.kind === 'confirm' || options.message ? (
          <p
            style={{
              margin: '8px 0 0',
              fontSize: 13,
              lineHeight: 1.7,
              color: 'var(--text-secondary)',
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
            }}
          >
            {options.message}
          </p>
        ) : null}

        {isPrompt && (
          <input
            ref={inputRef}
            value={value}
            onChange={(event) => {
              setValue(event.target.value)
              if (error) setError('')
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                submit()
              }
            }}
            placeholder={options.placeholder}
            style={{
              marginTop: 14,
              width: '100%',
              height: 40,
              padding: '0 12px',
              borderRadius: 12,
              border: `1px solid ${error ? 'var(--error)' : 'var(--border-default)'}`,
              background: 'var(--bg-hover)',
              color: 'var(--text-primary)',
              fontSize: 13,
              outline: 'none',
            }}
          />
        )}
        {error && <div style={{ marginTop: 6, fontSize: 12, color: 'var(--error)' }}>{error}</div>}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 20 }}>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ height: 34, borderRadius: 9999, padding: '0 16px', fontSize: 12.5 }}
            onClick={() => settleDialog(isPrompt ? null : false)}
          >
            {options.cancelText || '取消'}
          </button>
          <button
            ref={confirmRef}
            type="button"
            className={`btn ${dialog.kind === 'confirm' && options.danger ? 'btn-danger' : 'btn-primary'}`}
            style={{ height: 34, borderRadius: 9999, padding: '0 18px', fontSize: 12.5 }}
            onClick={submit}
          >
            {options.confirmText || (dialog.kind === 'confirm' && options.danger ? '确认删除' : '确认')}
          </button>
        </div>
      </motion.div>
    </motion.div>
  )
}

/** 全局挂载一次：Toast 视口 + 确认/输入弹层 */
export function FeedbackHost() {
  const [state, setState] = useState<Snapshot>(snapshot)
  useEffect(() => subscribe(() => setState(snapshot)), [])

  return createPortal(
    <>
      <div
        aria-live="polite"
        style={{
          position: 'fixed',
          top: 16,
          right: 16,
          zIndex: 9999,
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
          pointerEvents: 'none',
          maxWidth: 'min(380px, 92vw)',
        }}
      >
        <AnimatePresence>
          {state.toasts.map((toast) => {
            const Icon = TOAST_ICONS[toast.type]
            const colors = TOAST_STYLE[toast.type]
            return (
              <motion.div
                key={toast.id}
                layout
                initial={{ opacity: 0, x: 40, scale: 0.94 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={{ opacity: 0, x: 40, scale: 0.94 }}
                transition={{ type: 'spring', damping: 24, stiffness: 320 }}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 10,
                  padding: '11px 14px',
                  borderRadius: 12,
                  background: 'var(--bg-card)',
                  border: `1px solid ${colors.border}`,
                  boxShadow: 'var(--shadow-modal)',
                  pointerEvents: 'auto',
                  backdropFilter: 'blur(8px)',
                }}
              >
                <span
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: 22,
                    height: 22,
                    borderRadius: '50%',
                    background: colors.bg,
                    flexShrink: 0,
                    marginTop: 1,
                  }}
                >
                  <Icon size={14} color={colors.icon} />
                </span>
                <div
                  style={{
                    flex: 1,
                    paddingTop: 2,
                    fontSize: 13,
                    lineHeight: 1.55,
                    color: 'var(--text-primary)',
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-word',
                  }}
                >
                  {toast.message}
                </div>
                <button
                  type="button"
                  onClick={() => dismissToast(toast.id)}
                  aria-label="关闭"
                  style={{
                    marginTop: 1,
                    padding: 2,
                    border: 'none',
                    background: 'transparent',
                    color: 'var(--text-muted)',
                    cursor: 'pointer',
                    display: 'flex',
                    flexShrink: 0,
                  }}
                >
                  <X size={14} />
                </button>
              </motion.div>
            )
          })}
        </AnimatePresence>
      </div>

      <AnimatePresence>{state.dialog && <DialogLayer key="dialog" dialog={state.dialog} />}</AnimatePresence>
    </>,
    document.body,
  )
}
