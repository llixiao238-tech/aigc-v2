/* ============================================================
   平台共享 UI 组件 — Apple 风格
   依赖：motion（布局/入场/交互）、gsap（数字滚动）
   视觉 token 来自 index.css 主题变量（支持白天 html[data-theme='light'] / 夜间默认）
   ============================================================ */

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'
import gsap from 'gsap'
import { X, Check, ChevronDown, type LucideIcon } from 'lucide-react'

/* ---------------- CountUp：GSAP 数字滚动 ---------------- */

export function CountUp({
  value,
  format = (n: number) => Math.round(n).toLocaleString('zh-CN'),
  duration = 0.9,
  style,
  className,
}: {
  value: number | null | undefined
  format?: (n: number) => string
  duration?: number
  style?: React.CSSProperties
  className?: string
}) {
  const ref = useRef<HTMLSpanElement>(null)
  const prev = useRef(0)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (value == null || isNaN(value)) {
      el.textContent = '–'
      return
    }
    const from = prev.current
    const obj = { n: from }
    const tween = gsap.to(obj, {
      n: value,
      duration,
      ease: 'power2.out',
      onUpdate: () => {
        el.textContent = format(obj.n)
      },
      onComplete: () => {
        prev.current = value
      },
    })
    return () => {
      tween.kill()
      prev.current = value
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])

  return (
    <span ref={ref} className={className} style={{ fontVariantNumeric: 'tabular-nums', ...style }}>
      {value == null ? '–' : format(0)}
    </span>
  )
}

/* ---------------- SegmentedControl：Apple 分段选择器 ---------------- */

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  size = 'md',
  idPrefix,
}: {
  options: { value: T; label: ReactNode }[]
  value: T
  onChange: (v: T) => void
  size?: 'sm' | 'md'
  idPrefix: string
}) {
  const pad = size === 'sm' ? 3 : 4
  return (
    <div
      role="tablist"
      style={{
        display: 'inline-flex',
        padding: pad,
        gap: 2,
        background: 'rgba(0,0,0,0.055)',
        borderRadius: 9999,
        position: 'relative',
      }}
    >
      {options.map((opt) => {
        const active = opt.value === value
        return (
          <button
            key={opt.value}
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.value)}
            style={{
              position: 'relative',
              border: 'none',
              background: 'transparent',
              padding: size === 'sm' ? '5px 14px' : '7px 18px',
              borderRadius: 9999,
              fontSize: size === 'sm' ? 12 : 13,
              fontWeight: active ? 600 : 500,
              color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
              cursor: 'pointer',
              zIndex: 1,
              transition: 'color 180ms ease',
              whiteSpace: 'nowrap',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            {active && (
              <motion.span
                layoutId={`seg-${idPrefix}`}
                transition={{ type: 'spring', damping: 32, stiffness: 420, mass: 0.9 }}
                style={{
                  position: 'absolute',
                  inset: 0,
                  background: '#fff',
                  borderRadius: 9999,
                  boxShadow: '0 1px 3px rgba(0,0,0,0.12), 0 0 0 0.5px rgba(0,0,0,0.04)',
                  zIndex: -1,
                }}
              />
            )}
            {opt.label}
          </button>
        )
      })}
    </div>
  )
}

/* ---------------- Modal：Apple 风格弹窗 ---------------- */

export function AppleModal({
  title,
  icon: Icon,
  onClose,
  children,
  width = 480,
}: {
  title: string
  icon?: LucideIcon
  onClose: () => void
  children: ReactNode
  width?: number
}) {
  /* Esc 关闭：弹窗内容较长时不必滚到顶部去点关闭按钮 */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return createPortal(
    <motion.div
      className="modal-overlay"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <motion.div
        className="modal"
        style={{ width: `min(${width}px, 92vw)` }}
        initial={{ scale: 0.92, y: 24, opacity: 0 }}
        animate={{ scale: 1, y: 0, opacity: 1 }}
        exit={{ scale: 0.94, y: 12, opacity: 0 }}
        transition={{ type: 'spring', damping: 26, stiffness: 320, mass: 0.9 }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '18px 22px 0',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            {Icon && <Icon size={17} color="var(--accent)" />}
            <span style={{ fontWeight: 700, fontSize: 17, letterSpacing: '-0.02em' }}>{title}</span>
          </div>
          <button
            className="btn btn-ghost"
            style={{ padding: 5, borderRadius: 9999 }}
            onClick={onClose}
            aria-label="关闭弹窗"
          >
            <X size={17} />
          </button>
        </div>
        <div style={{ padding: '18px 22px 22px', display: 'flex', flexDirection: 'column', gap: 16 }}>
          {children}
        </div>
      </motion.div>
    </motion.div>,
    document.body,
  )
}

/* ---------------- Field：表单字段 ---------------- */

export function Field({
  label,
  required,
  children,
}: {
  label: string
  required?: boolean
  children: ReactNode
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
      <label style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)', letterSpacing: '-0.01em' }}>
        {label}
        {required && <span style={{ color: 'var(--error)', marginLeft: 3 }}>*</span>}
      </label>
      {children}
    </div>
  )
}

/* ---------------- EmptyState：空状态 ---------------- */

export function EmptyState({
  icon: Icon,
  title,
  desc,
  action,
}: {
  icon: LucideIcon
  title: string
  desc?: string
  action?: ReactNode
}) {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '88px 24px',
        textAlign: 'center',
      }}
    >
      <motion.div
        animate={{ y: [0, -7, 0] }}
        transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
        style={{
          width: 76,
          height: 76,
          borderRadius: 22,
          background: 'var(--bg-card)',
          border: '1px solid var(--border-subtle)',
          boxShadow: 'var(--shadow-card)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: 18,
        }}
      >
        <Icon size={32} color="var(--accent)" style={{ opacity: 0.75 }} />
      </motion.div>
      <div style={{ fontSize: 17, fontWeight: 700, color: 'var(--text-primary)', letterSpacing: '-0.02em' }}>
        {title}
      </div>
      {desc && (
        <div style={{ fontSize: 13.5, marginTop: 7, maxWidth: 380, lineHeight: 1.65, color: 'var(--text-secondary)' }}>
          {desc}
        </div>
      )}
      {action && <div style={{ marginTop: 22 }}>{action}</div>}
    </div>
  )
}

/* ---------------- SectionCard：分区卡片 ---------------- */

export function SectionCard({
  title,
  extra,
  children,
  padding = 22,
  style,
}: {
  title?: ReactNode
  extra?: ReactNode
  children: ReactNode
  padding?: number
  style?: React.CSSProperties
}) {
  const hasHeader = Boolean(title || extra)
  const headerPad = padding || 22
  return (
    <div
      style={{
        background: 'var(--bg-card)',
        border: '1px solid var(--border-subtle)',
        borderRadius: 'var(--radius-card)',
        boxShadow: 'var(--shadow-card)',
        padding: 0,
        ...style,
      }}
    >
      {hasHeader && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: `${headerPad}px ${headerPad}px 0`,
            marginBottom: 18,
          }}
        >
          <div style={{ fontSize: 16, fontWeight: 700, letterSpacing: '-0.02em' }}>{title}</div>
          {extra}
        </div>
      )}
      <div style={{ padding: hasHeader ? `0 ${padding}px ${padding}px` : padding }}>{children}</div>
    </div>
  )
}

/* ---------------- ErrorBanner：错误提示条 ---------------- */

export function ErrorBanner({ message }: { message: string }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '10px 14px',
        background: 'var(--error-light)',
        borderRadius: 'var(--radius-input)',
        color: 'var(--error-strong)',
        fontSize: 13,
        fontWeight: 600,
      }}
    >
      {message}
    </motion.div>
  )
}

/* ---------------- IconBadge：圆角图标徽章 ---------------- */

export function IconBadge({
  icon: Icon,
  color = 'var(--accent)',
  bg,
  size = 40,
  iconSize = 19,
  radius = 13,
}: {
  icon: LucideIcon
  color?: string
  bg?: string
  size?: number
  iconSize?: number
  radius?: number
}) {
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        flexShrink: 0,
        background: bg ?? `color-mix(in srgb, ${color} 12%, transparent)`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Icon size={iconSize} color={color} />
    </div>
  )
}

/* ---------------- HoverLift：悬浮提升容器 ---------------- */

export function HoverLift({
  children,
  onClick,
  style,
  lift = -3,
}: {
  children: ReactNode
  onClick?: () => void
  style?: React.CSSProperties
  lift?: number
}) {
  const [hover, setHover] = useState(false)
  return (
    <div
      onClick={onClick}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        cursor: onClick ? 'pointer' : undefined,
        transform: hover ? `translateY(${lift}px)` : 'none',
        boxShadow: hover ? 'var(--shadow-hover)' : undefined,
        transition: 'transform 260ms cubic-bezier(0.22,1,0.36,1), box-shadow 260ms ease, border-color 260ms ease',
        ...style,
      }}
    >
      {children}
    </div>
  )
}

/* ---------------- FadeSwitch：内容淡入切换 ---------------- */

export function FadeSwitch({ k, children }: { k: string; children: ReactNode }) {
  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={k}
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -8 }}
        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  )
}

/* ---------------- AppleSelect：自定义下拉选择器 ---------------- */

export function AppleSelect<T extends string>({
  options,
  value,
  onChange,
  placeholder,
  style,
  size = 'md',
  portal = false,
  disabled = false,
}: {
  options: { value: T; label: ReactNode }[]
  value: T
  onChange: (v: T) => void
  placeholder?: string
  style?: React.CSSProperties
  /** sm：30px 紧凑版，用于表格/工具栏；md：38px 标准版 */
  size?: 'sm' | 'md'
  /** 父级有 overflow 裁剪时（弹窗、表格）开启，菜单挂载到 body */
  portal?: boolean
  disabled?: boolean
}) {
  const [open, setOpen] = useState(false)
  const wrapperRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ top: 0, left: 0, width: 0, up: false })

  const compact = size === 'sm'

  const updatePosition = useCallback(() => {
    if (!triggerRef.current) return
    const rect = triggerRef.current.getBoundingClientRect()
    const estimated = Math.min(options.length, 8) * (compact ? 30 : 35) + 10
    const up = window.innerHeight - rect.bottom < estimated && rect.top > estimated
    setPos({
      top: up ? rect.top - 5 : rect.bottom + 5,
      left: rect.left,
      width: rect.width,
      up,
    })
  }, [options.length, compact])

  useEffect(() => {
    if (portal && open) {
      updatePosition()
      const onChangePos = () => updatePosition()
      window.addEventListener('scroll', onChangePos, true)
      window.addEventListener('resize', onChangePos)
      return () => {
        window.removeEventListener('scroll', onChangePos, true)
        window.removeEventListener('resize', onChangePos)
      }
    }
  }, [portal, open, updatePosition])

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      const target = e.target as Node
      if (wrapperRef.current?.contains(target) || menuRef.current?.contains(target)) return
      setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    if (open) {
      document.addEventListener('mousedown', handler)
      document.addEventListener('keydown', onKey)
    }
    return () => {
      document.removeEventListener('mousedown', handler)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const selectedLabel = options.find((o) => o.value === value)?.label

  const menu = (
    <AnimatePresence>
      {open && (
        <motion.div
          ref={menuRef}
          role="listbox"
          initial={{ opacity: 0, scale: 0.94, y: portal ? 0 : -6 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.94, y: portal ? 0 : -6 }}
          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          style={{
            ...(portal
              ? { position: 'fixed' as const, top: pos.top, left: pos.left, minWidth: pos.width }
              : { position: 'absolute' as const, top: 'calc(100% + 5px)', left: 0, right: 0 }),
            zIndex: 1200,
            maxHeight: 292,
            overflowY: 'auto',
            background: 'var(--bg-elevated, var(--bg-card))',
            border: '1px solid var(--border-subtle)',
            borderRadius: 16,
            boxShadow: 'var(--shadow-modal)',
            backdropFilter: 'blur(20px)',
            WebkitBackdropFilter: 'blur(20px)',
            padding: 4,
            transformOrigin: portal ? (pos.up ? 'bottom' : 'top') : 'top',
          }}
        >
          {options.map((opt) => {
            const active = opt.value === value
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={active}
                onClick={() => {
                  onChange(opt.value)
                  setOpen(false)
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  width: '100%',
                  padding: compact ? '6px 10px' : '8px 12px',
                  borderRadius: compact ? 10 : 12,
                  border: 'none',
                  background: active ? 'var(--accent-light)' : 'transparent',
                  color: 'var(--text-primary)',
                  fontSize: compact ? 12.5 : 13,
                  fontWeight: active ? 700 : 500,
                  cursor: 'pointer',
                  textAlign: 'left',
                  fontFamily: 'inherit',
                  whiteSpace: 'nowrap',
                  transition: 'background 120ms ease',
                }}
                onMouseEnter={(e) => { if (!active) e.currentTarget.style.background = 'var(--bg-hover)' }}
                onMouseLeave={(e) => { if (!active) e.currentTarget.style.background = 'transparent' }}
              >
                <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis' }}>{opt.label}</span>
                {active && <Check size={compact ? 12 : 13} color="var(--accent)" strokeWidth={3} />}
              </button>
            )
          })}
        </motion.div>
      )}
    </AnimatePresence>
  )

  return (
    <div ref={wrapperRef} style={{ position: 'relative', ...style }}>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => { if (!disabled) setOpen((v) => !v) }}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: compact ? 6 : 8,
          height: compact ? 30 : 38,
          padding: compact ? '0 10px 0 12px' : '0 14px 0 16px',
          borderRadius: 9999,
          border: '1px solid var(--border-default)',
          background: 'var(--bg-card)',
          color: 'var(--text-primary)',
          fontSize: compact ? 12.5 : 13,
          fontWeight: 600,
          cursor: disabled ? 'not-allowed' : 'pointer',
          opacity: disabled ? 0.55 : 1,
          whiteSpace: 'nowrap',
          fontFamily: 'inherit',
          outline: 'none',
          minWidth: 0,
          width: '100%',
          transition: 'border-color 180ms ease, background-color 180ms ease',
        }}
        onMouseEnter={(e) => {
          if (disabled) return
          e.currentTarget.style.borderColor = 'var(--border-strong)'
          e.currentTarget.style.background = 'var(--bg-hover)'
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.borderColor = 'var(--border-default)'
          e.currentTarget.style.background = 'var(--bg-card)'
        }}
      >
        <span style={{ flex: 1, textAlign: 'left', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {selectedLabel ?? placeholder ?? '选择'}
        </span>
        <motion.span animate={{ rotate: open ? 180 : 0 }} transition={{ duration: 0.18 }} style={{ display: 'flex', flexShrink: 0 }}>
          <ChevronDown size={compact ? 12 : 13} color="var(--text-muted)" />
        </motion.span>
      </button>

      {portal ? createPortal(menu, document.body) : menu}
    </div>
  )
}
