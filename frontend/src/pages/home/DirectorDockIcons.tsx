import { memo, useRef, useState } from 'react'
import { motion } from 'motion/react'
import type { DirectorTabKey } from './DirectorSpaceView'

interface DockItemDef {
  key: DirectorTabKey
  label: string
  count: number
}

/** 6 枚定制极简光学/影视几何图标（1.4px 统一线宽，无廉价装饰矢量） */
export const DirectorTabIcon = memo(function DirectorTabIcon({
  tab,
  active,
}: {
  tab: DirectorTabKey
  active: boolean
}) {
  const sw = active ? 1.65 : 1.35

  switch (tab) {
    /* 01 构图：莱卡光学取景器四角框 + 黄金偏心对焦点 */
    case 'composition':
      return (
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" aria-hidden="true">
          <path
            d="M4 8.5V5.5C4 4.67 4.67 4 5.5 4H8.5M15.5 4H18.5C19.33 4 20 4.67 20 5.5V8.5M20 15.5V18.5C20 19.33 19.33 20 18.5 20H15.5M8.5 20H5.5C4.67 20 4 19.33 4 18.5V15.5"
            stroke="currentColor"
            strokeWidth={sw}
            strokeLinecap="round"
          />
          <line x1="9.5" y1="6.5" x2="9.5" y2="17.5" stroke="currentColor" strokeWidth="0.9" strokeOpacity="0.34" />
          <line x1="6.5" y1="14.5" x2="17.5" y2="14.5" stroke="currentColor" strokeWidth="0.9" strokeOpacity="0.34" />
          <circle cx="9.5" cy="14.5" r="1.7" fill="currentColor" />
        </svg>
      )

    /* 02 色彩：三原色光学重叠色环（包豪斯/莱卡几何） */
    case 'color':
      return (
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" aria-hidden="true">
          <circle cx="12" cy="8.8" r="4.6" stroke="currentColor" strokeWidth={sw} />
          <circle cx="8.8" cy="14.4" r="4.6" stroke="currentColor" strokeWidth={sw} strokeOpacity="0.82" />
          <circle cx="15.2" cy="14.4" r="4.6" stroke="currentColor" strokeWidth={sw} strokeOpacity="0.82" />
        </svg>
      )

    /* 03 光影：明暗交界球体（半明半暗电影塑形光） */
    case 'lighting':
      return (
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" aria-hidden="true">
          <circle cx="12" cy="12" r="8" stroke="currentColor" strokeWidth={sw} />
          <path
            d="M12 4A8 8 0 0 1 12 20C14.8 18.2 16 15.3 16 12C16 8.7 14.8 5.8 12 4Z"
            fill="currentColor"
            fillOpacity={active ? '0.92' : '0.72'}
          />
        </svg>
      )

    /* 04 运镜：三维轨道弧线 + 游动镜头焦球 */
    case 'movement':
      return (
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" aria-hidden="true">
          <path
            d="M3.5 14.5C6.2 8.2 14.6 6.2 19.8 10.6"
            stroke="currentColor"
            strokeWidth={sw}
            strokeLinecap="round"
          />
          <path
            d="M16.2 11.2L20.2 10.8L19.1 7"
            stroke="currentColor"
            strokeWidth={sw}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="7.5" cy="16.2" r="2.3" stroke="currentColor" strokeWidth={sw} />
          <path
            d="M10.8 17.3C14 17.8 17.5 17 20.5 15.2"
            stroke="currentColor"
            strokeWidth="1.05"
            strokeOpacity="0.38"
            strokeLinecap="round"
            strokeDasharray="2 2.4"
          />
        </svg>
      )

    /* 05 画风：极简雕塑笔锋（单笔流畅造型） */
    case 'artStyle':
      return (
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" aria-hidden="true">
          <path
            d="M18.6 4.4C19.5 5.3 19.4 6.8 18.4 7.8L11.2 15C10.5 15.7 9.6 16.2 8.6 16.4L5 17.2L5.8 13.6C6 12.6 6.5 11.7 7.2 11L14.4 3.8C15.4 2.8 16.9 2.7 17.8 3.6L18.6 4.4Z"
            stroke="currentColor"
            strokeWidth={sw}
            strokeLinejoin="round"
          />
          <path
            d="M5 19.6C8.2 18.7 11.4 20.5 14.8 19.5C16.6 19 18 18.2 19.2 17.4"
            stroke="currentColor"
            strokeWidth="1.2"
            strokeOpacity="0.48"
            strokeLinecap="round"
          />
        </svg>
      )

    /* 混合风格：多维交叠菱面层（拒绝星芒，纯粹空间复合几何） */
    case 'mixed':
      return (
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" aria-hidden="true">
          <rect
            x="4.5"
            y="8.2"
            width="10.2"
            height="10.2"
            rx="2.2"
            stroke="currentColor"
            strokeWidth={sw}
            strokeOpacity="0.62"
          />
          <rect
            x="9.3"
            y="4.6"
            width="10.2"
            height="10.2"
            rx="2.2"
            fill="#08080a"
            fillOpacity="0.55"
            stroke="currentColor"
            strokeWidth={sw}
          />
        </svg>
      )
  }
})

/**
 * 顶部流体放大图标 Dock：
 * - 平时仅呈现 6 枚定制光学图标（0 文本、0 计数、0 胶囊）
 * - 鼠标经过时基于连续水平距离呈高斯波浪流体放大，仅在当前悬停项下方浮现「标签名 · 数量」
 */
export const DirectorDockNav = memo(function DirectorDockNav({
  items,
  activeTab,
  onSelect,
}: {
  items: DockItemDef[]
  activeTab: DirectorTabKey
  onSelect: (tab: DirectorTabKey) => void
}) {
  const dockRef = useRef<HTMLDivElement>(null)
  const btnRefs = useRef<Map<DirectorTabKey, HTMLButtonElement>>(new Map())
  const [pointerX, setPointerX] = useState<number | null>(null)
  const [hoveredKey, setHoveredKey] = useState<DirectorTabKey | null>(null)

  const getScaleAndLift = (key: DirectorTabKey) => {
    if (pointerX === null) return { scale: 1, y: 0 }
    const el = btnRefs.current.get(key)
    if (!el) return { scale: 1, y: 0 }
    const rect = el.getBoundingClientRect()
    const center = rect.left + rect.width * 0.5
    const dist = Math.abs(pointerX - center)
    // Smooth macOS-style Gaussian magnification curve
    const influence = Math.exp(-(dist * dist) / (2 * 52 * 52))
    const scale = 1 + influence * 0.46
    const y = -influence * 3.5
    return { scale, y }
  }

  return (
    <nav
      ref={dockRef}
      className="ds-dock"
      aria-label="导演空间维度切换"
      onMouseMove={(e) => setPointerX(e.clientX)}
      onMouseLeave={() => {
        setPointerX(null)
        setHoveredKey(null)
      }}
    >
      {items.map((item, idx) => {
        const active = activeTab === item.key
        const hovered = hoveredKey === item.key
        const { scale, y } = getScaleAndLift(item.key)
        const isMixed = item.key === 'mixed'

        return (
          <div key={item.key} className="ds-dock-slot">
            {isMixed && idx > 0 && <span className="ds-dock-sep" aria-hidden="true" />}

            <button
              ref={(node) => {
                if (node) btnRefs.current.set(item.key, node)
                else btnRefs.current.delete(item.key)
              }}
              type="button"
              role="tab"
              aria-selected={active}
              aria-label={`${item.label}（${item.count}）`}
              className={`ds-dock-btn ${active ? 'is-active' : ''} ${hovered ? 'is-hovered' : ''}`}
              onMouseEnter={() => setHoveredKey(item.key)}
              onClick={() => onSelect(item.key)}
            >
              <motion.span
                className="ds-dock-glyph"
                animate={{ scale, y }}
                transition={{ type: 'spring', stiffness: 420, damping: 28, mass: 0.55 }}
              >
                <DirectorTabIcon tab={item.key} active={active} />
              </motion.span>

              {/* 激活态极简 4px 纯白光点 */}
              {active && (
                <motion.span
                  layoutId="ds-dock-active-dot"
                  className="ds-dock-dot"
                  transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                  aria-hidden="true"
                />
              )}

              {/* 仅在鼠标悬停时柔和显现无框标签名称与数量 */}
              <span className={`ds-dock-float-label ${hovered ? 'is-visible' : ''}`}>
                {item.label}
                <i>{item.count}</i>
              </span>
            </button>
          </div>
        )
      })}
    </nav>
  )
})
