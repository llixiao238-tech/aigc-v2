import { useState, useRef, useEffect, useCallback } from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'motion/react'
import { ChevronDown, Check } from '../icons'

interface SelectOption {
  value: string
  label: string
  modelValue?: string
}

interface CustomSelectProps {
  value: string
  onChange: (value: string) => void
  options: SelectOption[]
  className?: string
  style?: React.CSSProperties
}

/**
 * Apple 风格下拉选择器
 * 规范对齐 components/ui/apple-ui 的 AppleSelect：
 *  - 胶囊形触发器（borderRadius 9999、var(--bg-card)、var(--border-default)）
 *  - 浮层面板（borderRadius 16、backdrop blur 20px、var(--shadow-modal)、padding 4）
 *  - 选项（borderRadius 12、激活态 var(--accent-light) + Check 图标、hover var(--bg-hover)）
 *  - scale + y 弹性入场动画（0.18s cubic-bezier(0.22,1,0.36,1)）
 * 保留 createPortal 定位以规避父级 overflow 裁剪。
 */
export default function CustomSelect({
  value,
  onChange,
  options,
  className = '',
  style,
}: CustomSelectProps) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const dropdownRef = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ top: 0, left: 0, width: 0 })

  const updatePosition = useCallback(() => {
    if (!triggerRef.current) return
    const rect = triggerRef.current.getBoundingClientRect()
    setPos({ top: rect.bottom + 5, left: rect.left, width: rect.width })
  }, [])

  useEffect(() => {
    if (open) {
      updatePosition()
      const onScroll = () => updatePosition()
      const onResize = () => updatePosition()
      window.addEventListener('scroll', onScroll, true)
      window.addEventListener('resize', onResize)
      return () => {
        window.removeEventListener('scroll', onScroll, true)
        window.removeEventListener('resize', onResize)
      }
    }
  }, [open, updatePosition])

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      const target = e.target as Node
      if (
        triggerRef.current?.contains(target) ||
        dropdownRef.current?.contains(target)
      ) {
        return
      }
      setOpen(false)
    }
    if (open) document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [open])

  const selected = options.find((o) => o.value === value)

  return (
    <div className={className} style={{ position: 'relative', ...style }}>
      {/* 触发器：Apple 胶囊形 */}
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(!open)}
        style={{
          width: '100%',
          display: 'inline-flex',
          alignItems: 'center',
          gap: 8,
          height: 38,
          padding: '0 14px 0 16px',
          borderRadius: 9999,
          border: '1px solid var(--border-default)',
          background: 'var(--bg-card)',
          color: 'var(--text-primary)',
          fontSize: 13,
          fontWeight: 600,
          cursor: 'pointer',
          whiteSpace: 'nowrap',
          fontFamily: 'inherit',
          outline: 'none',
          minWidth: 0,
          transition: 'border-color 180ms ease, background-color 180ms ease',
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.borderColor = 'var(--border-strong)'
          e.currentTarget.style.background = 'var(--bg-hover)'
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.borderColor = 'var(--border-default)'
          e.currentTarget.style.background = 'var(--bg-card)'
        }}
      >
        <span style={{ flex: 1, textAlign: 'left', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {selected?.label || value}
        </span>
        <motion.span
          animate={{ rotate: open ? 180 : 0 }}
          transition={{ duration: 0.18 }}
          style={{ display: 'flex', flexShrink: 0 }}
        >
          <ChevronDown size={13} style={{ color: 'var(--text-muted)' }} />
        </motion.span>
      </button>

      {/* 浮层面板：Apple 大圆角 + 模糊 + 柔和阴影 */}
      {createPortal(
        <AnimatePresence>
          {open && (
            <motion.div
              ref={dropdownRef}
              initial={{ opacity: 0, scale: 0.94, y: -6 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: -6 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              style={{
                position: 'fixed',
                top: pos.top,
                left: pos.left,
                width: pos.width,
                zIndex: 9999,
                background: 'var(--bg-card)',
                border: '1px solid var(--border-subtle)',
                borderRadius: 16,
                boxShadow: 'var(--shadow-modal)',
                backdropFilter: 'blur(20px)',
                WebkitBackdropFilter: 'blur(20px)',
                overflow: 'hidden',
                padding: 4,
                transformOrigin: 'top',
              }}
            >
              {options.map((opt) => {
                const isActive = opt.value === value
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      onChange(opt.value)
                      setOpen(false)
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      width: '100%',
                      padding: '8px 12px',
                      borderRadius: 12,
                      border: 'none',
                      background: isActive ? 'var(--accent-light)' : 'transparent',
                      color: 'var(--text-primary)',
                      fontSize: 13,
                      fontWeight: isActive ? 700 : 500,
                      cursor: 'pointer',
                      textAlign: 'left',
                      fontFamily: 'inherit',
                      transition: 'background 120ms ease',
                    }}
                    onMouseEnter={(e) => {
                      if (!isActive) e.currentTarget.style.background = 'var(--bg-hover)'
                    }}
                    onMouseLeave={(e) => {
                      if (!isActive) e.currentTarget.style.background = 'transparent'
                    }}
                  >
                    <span style={{ flex: 1 }}>{opt.label}</span>
                    {isActive && <Check size={13} color="var(--accent)" strokeWidth={3} />}
                  </button>
                )
              })}
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </div>
  )
}
