import { useEffect, useRef } from 'react'
import { useCanvasGraphStore } from '../stores/canvasGraphStore'
import { emitNodeMotion } from '../utils/cameraFraming'

export type ResizeCorner = 'tl' | 'tr' | 'bl' | 'br'
export type NodeResizeMode = 'free' | 'aspect' | 'width'

interface NodeResizeCornersProps {
  nodeId: string
  nodeX: number
  nodeY: number
  nodeW: number
  nodeH?: number
  mode: NodeResizeMode
  aspectRatio?: number
  /** 与节点外壳 border-radius 对齐，绘制同心圆弧角标（媒体/工具 20，文本卡 22） */
  cornerRadius?: number
  minW: number
  maxW?: number
  minH?: number
  maxH?: number
  /** 浅色背景卡片（如宣纸文本卡）传 'dark' 使用深墨角标；暗底卡片传 'light' 使用纯白光弧 */
  tone?: 'light' | 'dark'
  onResizingChange?: (resizing: boolean) => void
}

const CORNERS: ResizeCorner[] = ['tl', 'tr', 'bl', 'br']

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v))
}

/**
 * 四角同心圆弧取景器伸缩手柄：
 * - 弧半径严格匹配节点真实圆角（外偏 3px 同心环绕，不切角、不外凸）
 * - 加粗描边 + 悬停具体角标/拖拽时触发柔光反馈，动效克制无过冲/无持续呼吸
 * - mode='free'：宽高独立自由伸缩（按住 Shift 临时切换等比）
 * - mode='aspect'：严格等比例伸缩（锁定对角点反推 x/y，触边界绝不滑走）
 * - mode='width'：仅水平调宽
 */
export default function NodeResizeCorners({
  nodeId,
  nodeX,
  nodeY,
  nodeW,
  nodeH,
  mode,
  aspectRatio = 16 / 9,
  cornerRadius = 20,
  minW,
  maxW = 1400,
  minH = 120,
  maxH = 2400,
  tone = 'light',
  onResizingChange,
}: NodeResizeCornersProps) {
  const cleanupRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    return () => {
      cleanupRef.current?.()
      cleanupRef.current = null
    }
  }, [])

  // 计算与卡片圆角严格同心的圆弧路径（SVG 外扩贴边 3px，直臂延伸 12px 便于视觉辨识与抓取）
  const strokeW = 3.6
  const pad = 2
  const arcR = cornerRadius + 3
  const armEnd = arcR + 12
  const size = Math.ceil(armEnd + strokeW + pad)
  const pathD = `M ${pad} ${armEnd} L ${pad} ${pad + arcR} A ${arcR} ${arcR} 0 0 1 ${pad + arcR} ${pad} L ${armEnd} ${pad}`

  const startResize = (corner: ResizeCorner, e: React.MouseEvent) => {
    if (e.button !== 0) return
    e.stopPropagation()
    e.preventDefault()

    cleanupRef.current?.()

    const nodeEl = document.getElementById(`fcnode_${nodeId}`)
    const startW = Math.max(minW, nodeEl?.offsetWidth || nodeW)
    // 测量节点本体高度（排除外置 .fc-node-caption 注脚与视频时间轴），消除带注脚卡片起拖瞬跳 +26px
    const bodyEl = nodeEl?.querySelector<HTMLElement>('.fc-viewport-shell')
    let measuredBodyH = bodyEl && bodyEl.offsetHeight > 0 ? bodyEl.offsetHeight : 0
    if (!measuredBodyH && nodeEl && nodeEl.offsetHeight > 0) {
      const captionEl = nodeEl.querySelector<HTMLElement>('.fc-node-caption')
      const captionH = captionEl
        ? captionEl.offsetHeight + (parseFloat(window.getComputedStyle(captionEl).marginTop) || 0)
        : 0
      measuredBodyH = Math.max(0, nodeEl.offsetHeight - captionH)
    }
    const startH = Math.max(
      minH,
      measuredBodyH || nodeH || Math.round(startW / Math.max(0.2, aspectRatio)),
    )
    const startX = nodeX
    const startY = nodeY
    const startClientX = e.clientX
    const startClientY = e.clientY
    const baseAspect =
      measuredBodyH > 0
        ? startW / Math.max(1, measuredBodyH)
        : Number.isFinite(aspectRatio) && aspectRatio > 0.1
          ? aspectRatio
          : startW / Math.max(1, startH)

    const isLeft = corner === 'tl' || corner === 'bl'
    const isTop = corner === 'tl' || corner === 'tr'

    const anchorX = isLeft ? startX + startW : startX
    const anchorY = isTop ? startY + startH : startY

    const storeBefore = useCanvasGraphStore.getState()
    const prevNode = storeBefore.nodes.find((n) => n.id === nodeId)
    const origPatch = {
      x: prevNode?.x ?? startX,
      y: prevNode?.y ?? startY,
      w: prevNode?.w,
      h: prevNode?.h,
    }
    const camScale = Math.max(0.15, storeBefore.cam.scale)

    let latest = { x: startX, y: startY, w: startW, h: startH }
    let changed = false
    let rafId = 0

    onResizingChange?.(true)
    if (nodeEl) nodeEl.classList.add('is-resizing')

    const flush = () => {
      rafId = 0
      const patch: { x?: number; y?: number; w?: number; h?: number } = {
        x: Math.round(latest.x),
        y: Math.round(latest.y),
        w: Math.round(latest.w),
      }
      if (mode === 'free') {
        patch.h = Math.round(latest.h)
      }
      useCanvasGraphStore.getState().resizeNode(nodeId, patch, { skipPersist: true })
      emitNodeMotion()
    }

    const onMove = (ev: MouseEvent) => {
      const dx = (ev.clientX - startClientX) / camScale
      const dy = (ev.clientY - startClientY) / camScale

      const rawW = isLeft ? startW - dx : startW + dx
      const rawH = isTop ? startH - dy : startH + dy

      let nextW = startW
      let nextH = startH

      if (mode === 'width') {
        nextW = clamp(rawW, minW, maxW)
        nextH = startH
      } else if (mode === 'aspect' || ev.shiftKey) {
        const effAspect = mode === 'free' ? startW / Math.max(1, startH) : baseAspect
        // 对角线正交投影：单调连续无分支切换，缩到最小再拉大绝不跳变
        const diagLenSq = startW * startW + startH * startH
        const scale = (rawW * startW + rawH * startH) / Math.max(1, diagLenSq)
        nextW = clamp(startW * scale, minW, maxW)
        nextH = nextW / Math.max(0.1, effAspect)
      } else {
        nextW = clamp(rawW, minW, maxW)
        nextH = clamp(rawH, minH, maxH)
      }

      const nextX = isLeft ? anchorX - nextW : anchorX
      const nextY = mode === 'width' ? startY : isTop ? anchorY - nextH : anchorY

      latest = { x: nextX, y: nextY, w: nextW, h: nextH }
      changed = Math.abs(nextW - startW) >= 1 || (mode === 'free' && Math.abs(nextH - startH) >= 1)

      if (!rafId) rafId = window.requestAnimationFrame(flush)
    }

    const finish = (commit: boolean) => {
      if (rafId) {
        window.cancelAnimationFrame(rafId)
        rafId = 0
      }
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      window.removeEventListener('blur', onBlur)
      window.removeEventListener('keydown', onKeyDown, true)
      if (nodeEl) nodeEl.classList.remove('is-resizing')
      onResizingChange?.(false)
      cleanupRef.current = null

      const st = useCanvasGraphStore.getState()
      if (!commit) {
        st.resizeNode(nodeId, origPatch, { skipPersist: true })
        return
      }
      if (!changed) return

      st.resizeNode(nodeId, origPatch, { skipPersist: true })
      st.pushUndo()
      const finalPatch: { x?: number; y?: number; w?: number; h?: number } = {
        x: Math.round(latest.x),
        y: Math.round(latest.y),
        w: Math.round(latest.w),
      }
      if (mode === 'free') {
        finalPatch.h = Math.round(latest.h)
      }
      st.resizeNode(nodeId, finalPatch, { skipPersist: false })
    }

    const onUp = () => finish(true)
    const onBlur = () => finish(true)
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.stopPropagation()
        ev.preventDefault()
        finish(false)
      }
    }

    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    window.addEventListener('blur', onBlur)
    window.addEventListener('keydown', onKeyDown, true)
    cleanupRef.current = () => finish(false)
  }

  return (
    <div className={`fc-resize-corners is-tone-${tone}`} aria-hidden="true">
      {CORNERS.map((pos) => (
        <span
          key={pos}
          className={`fc-resize-corner is-${pos}`}
          style={{ width: size, height: size }}
          onMouseDown={(e) => startResize(pos, e)}
          onDoubleClick={(e) => e.stopPropagation()}
        >
          <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} fill="none">
            <path
              d={pathD}
              stroke="currentColor"
              strokeWidth={strokeW}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
      ))}
    </div>
  )
}
