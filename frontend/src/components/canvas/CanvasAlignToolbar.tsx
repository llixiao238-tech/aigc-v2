/* ============================ 画布整理浮动工具条 ============================ */
/* 选中 ≥2 个节点时显示：六向对齐 / 双轴等距分布 / 网格化整理 */

import type { ReactNode } from 'react'
import {
  AlignStartVertical, AlignCenterVertical, AlignEndVertical,
  AlignStartHorizontal, AlignCenterHorizontal, AlignEndHorizontal,
  AlignHorizontalSpaceAround, AlignVerticalSpaceAround, LayoutGrid,
} from 'lucide-react'

import { CANVAS_THEME } from './canvasTheme'

export type AlignAction =
  | 'left' | 'centerX' | 'right'
  | 'top' | 'centerY' | 'bottom'
  | 'distributeX' | 'distributeY'
  | 'grid'

type CanvasAlignToolbarProps = {
  count: number
  onAction: (action: AlignAction) => void
}

export function CanvasAlignToolbar({ count, onAction }: CanvasAlignToolbarProps) {
  if (count < 2) return null
  const buttons: { key: AlignAction; title: string; icon: ReactNode; disabled?: boolean }[] = [
    { key: 'left', title: '左对齐', icon: <AlignStartVertical size={15} /> },
    { key: 'centerX', title: '水平居中', icon: <AlignCenterVertical size={15} /> },
    { key: 'right', title: '右对齐', icon: <AlignEndVertical size={15} /> },
    { key: 'top', title: '顶对齐', icon: <AlignStartHorizontal size={15} /> },
    { key: 'centerY', title: '垂直居中', icon: <AlignCenterHorizontal size={15} /> },
    { key: 'bottom', title: '底对齐', icon: <AlignEndHorizontal size={15} /> },
    { key: 'distributeX', title: '水平等距分布', icon: <AlignHorizontalSpaceAround size={15} />, disabled: count < 3 },
    { key: 'distributeY', title: '垂直等距分布', icon: <AlignVerticalSpaceAround size={15} />, disabled: count < 3 },
    { key: 'grid', title: '网格化整理（4列）', icon: <LayoutGrid size={15} /> },
  ]
  return (
    <div
      data-canvas-no-zoom
      style={{
        position: 'absolute',
        bottom: 16,
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 65,
        display: 'flex',
        alignItems: 'center',
        gap: 2,
        height: 44,
        padding: '0 8px',
        borderRadius: 12,
        border: `1px solid ${CANVAS_THEME.toolbar.border}`,
        background: CANVAS_THEME.toolbar.panel,
        backdropFilter: 'blur(10px)',
        boxShadow: '0 8px 28px rgba(0,0,0,.30)',
      }}
    >
      <span style={{ fontSize: 11, color: CANVAS_THEME.node.faint, padding: '0 6px', whiteSpace: 'nowrap' }}>{count} 个节点</span>
      {buttons.map((button) => (
        <button
          key={button.key}
          type="button"
          title={button.title}
          disabled={button.disabled}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 32,
            height: 32,
            border: 'none',
            borderRadius: 8,
            background: 'transparent',
            color: CANVAS_THEME.toolbar.item,
            cursor: button.disabled ? 'default' : 'pointer',
            opacity: button.disabled ? 0.3 : 1,
          }}
          onMouseEnter={(event) => {
            if (!button.disabled) event.currentTarget.style.background = CANVAS_THEME.toolbar.itemHover
          }}
          onMouseLeave={(event) => {
            event.currentTarget.style.background = 'transparent'
          }}
          onClick={() => onAction(button.key)}
        >
          {button.icon}
        </button>
      ))}
    </div>
  )
}
