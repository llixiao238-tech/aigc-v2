/* ============================ 无限画布容器（视口/平移缩放/网格） ============================ */
/* 纯 DOM + CSS transform 渲染。移植自 infinite-canvas 的 infinite-canvas.tsx，剥离 antd/i18n/tailwind */

import React, { useEffect, useReducer, useRef, useState } from 'react'

import { CANVAS_THEME } from './canvasTheme'
import type { ViewportTransform } from './canvasTypes'
import type { CanvasBackgroundMode } from './canvasTypes'

const MIN_SCALE = 0.05
const MAX_SCALE = 5
/** 弹层选择器：这些区域内的滚轮/点击不触发画布缩放与平移 */
const OVERLAY_SELECTOR = '[data-canvas-no-zoom]'

type InfiniteCanvasProps = {
  containerRef: React.RefObject<HTMLDivElement>
  viewport: ViewportTransform
  backgroundMode?: CanvasBackgroundMode
  onViewportChange: (viewport: ViewportTransform) => void
  onCanvasMouseDown?: (event: React.PointerEvent<HTMLDivElement>) => void
  onCanvasDeselect?: () => void
  onCanvasDoubleClick?: (event: React.MouseEvent<HTMLDivElement>) => void
  onContextMenu?: (event: React.MouseEvent) => void
  onDrop?: (event: React.DragEvent<HTMLDivElement>) => void
  children: React.ReactNode
}

/** 无限画布：滚轮缩放（指针锚点）、中键/空格/Ctrl 平移、点阵/线格背景 */
export function InfiniteCanvas({
  containerRef,
  viewport,
  backgroundMode = 'dots',
  onViewportChange,
  onCanvasMouseDown,
  onCanvasDeselect,
  onCanvasDoubleClick,
  onContextMenu,
  onDrop,
  children,
}: InfiniteCanvasProps) {
  // 全局日间/夜间切换时强制重绘画布（画布主题在读取时解析当前 data-theme）
  const [, forceThemeRender] = useReducer((x: number) => x + 1, 0)
  useEffect(() => {
    const observer = new MutationObserver(() => forceThemeRender())
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => observer.disconnect()
  }, [])

  const panState = useRef({ isPanning: false, startX: 0, startY: 0, initialX: 0, initialY: 0, hasMoved: false, startedOnBackground: false, button: 0, suppressContextMenu: false })
  const scaleRef = useRef(viewport.k)
  const frameRef = useRef<number | null>(null)
  const nextViewportRef = useRef<ViewportTransform | null>(null)
  const [isSpacePressed, setIsSpacePressed] = useState(false)
  const [isPanning, setIsPanning] = useState(false)

  useEffect(() => {
    scaleRef.current = viewport.k
  }, [viewport.k])

  useEffect(() => () => { if (frameRef.current) cancelAnimationFrame(frameRef.current) }, [])

  /* 空格键临时切换平移工具 */
  useEffect(() => {
    const isEditableTarget = (target: EventTarget | null) => {
      const el = target instanceof Element ? target : null
      return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement || !!el?.closest("[contenteditable='true']")
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.code !== 'Space' || isEditableTarget(event.target)) return
      event.preventDefault()
      setIsSpacePressed(true)
    }
    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.code === 'Space' && !isEditableTarget(event.target)) event.preventDefault()
      setIsSpacePressed(false)
    }
    const handleBlur = () => {
      setIsSpacePressed(false)
      panState.current.isPanning = false
      setIsPanning(false)
      document.body.style.cursor = ''
    }
    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('keyup', handleKeyUp)
    window.addEventListener('blur', handleBlur)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('keyup', handleKeyUp)
      window.removeEventListener('blur', handleBlur)
    }
  }, [])

  /* 滚轮缩放（以指针为锚点） */
  const handleWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    const target = event.target instanceof Element ? event.target : null
    if (target?.closest(OVERLAY_SELECTOR)) return

    const delta = -event.deltaY
    const factor = Math.pow(1.1, delta / 100)
    const newScale = Math.min(Math.max(viewport.k * factor, MIN_SCALE), MAX_SCALE)
    const rect = containerRef.current?.getBoundingClientRect()
    if (!rect) return

    const mouseX = event.clientX - rect.left
    const mouseY = event.clientY - rect.top
    const worldX = (mouseX - viewport.x) / viewport.k
    const worldY = (mouseY - viewport.y) / viewport.k

    onViewportChange({ x: mouseX - worldX * newScale, y: mouseY - worldY * newScale, k: newScale })
  }

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    const target = event.target instanceof Element ? event.target : null
    if (target?.closest(OVERLAY_SELECTOR)) return
    const isBackgroundClick = !target?.closest('[data-node-id],[data-connection-id]')
    /* 右键拖动平移（仅空白区起始；节点上按下由节点自身处理），右键原地点击仍弹右键菜单 */
    const shouldPan = event.button === 1 || event.button === 2 || (event.button === 0 && isSpacePressed && isBackgroundClick)

    if (shouldPan) {
      event.preventDefault()
      event.currentTarget.setPointerCapture(event.pointerId)
      panState.current = {
        isPanning: true,
        startX: event.clientX,
        startY: event.clientY,
        initialX: viewport.x,
        initialY: viewport.y,
        hasMoved: false,
        startedOnBackground: isBackgroundClick,
        button: event.button,
        suppressContextMenu: event.button === 2,
      }
      setIsPanning(true)
      document.body.style.cursor = 'grabbing'
      return
    }

    /* 空白处按下：启动框选（由父组件处理） */
    if (event.button === 0 && isBackgroundClick) {
      event.preventDefault()
      event.currentTarget.setPointerCapture(event.pointerId)
      onCanvasMouseDown?.(event)
    }
  }

  const handleDoubleClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const target = event.target instanceof Element ? event.target : null
    if (target?.closest(`${OVERLAY_SELECTOR},[data-node-id],[data-connection-id]`)) return
    onCanvasDoubleClick?.(event)
  }

  /* 右键拖动平移后抑制右键菜单（未拖动则照常弹出） */
  const handleContextMenu = (event: React.MouseEvent<HTMLDivElement>) => {
    if (panState.current.isPanning || (panState.current.suppressContextMenu && panState.current.hasMoved)) {
      event.preventDefault()
      event.stopPropagation()
      panState.current.suppressContextMenu = false
      return
    }
    onContextMenu?.(event)
  }

  /* 平移：rAF 节流 */
  useEffect(() => {
    const handlePointerMove = (event: PointerEvent) => {
      if (!panState.current.isPanning) return
      const dx = event.clientX - panState.current.startX
      const dy = event.clientY - panState.current.startY
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) panState.current.hasMoved = true

      nextViewportRef.current = { x: panState.current.initialX + dx, y: panState.current.initialY + dy, k: scaleRef.current }
      if (frameRef.current) return
      frameRef.current = requestAnimationFrame(() => {
        frameRef.current = null
        if (nextViewportRef.current) onViewportChange(nextViewportRef.current)
      })
    }
    const handlePointerUp = () => {
      if (!panState.current.isPanning) return
      /* 右键原地点击（未拖动）不取消选中，交由右键菜单；拖动过的右键 suppress 后续 contextmenu */
      if (!panState.current.hasMoved && panState.current.startedOnBackground && panState.current.button !== 2) onCanvasDeselect?.()
      if (panState.current.button !== 2 || !panState.current.hasMoved) panState.current.suppressContextMenu = false
      panState.current.isPanning = false
      setIsPanning(false)
      document.body.style.cursor = ''
    }
    window.addEventListener('pointermove', handlePointerMove)
    window.addEventListener('pointerup', handlePointerUp)
    window.addEventListener('pointercancel', handlePointerUp)
    return () => {
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', handlePointerUp)
      window.removeEventListener('pointercancel', handlePointerUp)
      document.body.style.cursor = ''
    }
  }, [onCanvasDeselect, onViewportChange])

  /* 阻止画布滚动冒泡移动页面（弹层内正常滚动） */
  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const preventWheelScroll = (event: WheelEvent) => {
      const target = event.target instanceof Element ? event.target : null
      if (target?.closest(OVERLAY_SELECTOR)) return
      event.preventDefault()
    }
    container.addEventListener('wheel', preventWheelScroll, { passive: false })
    return () => container.removeEventListener('wheel', preventWheelScroll)
  }, [containerRef])

  const cursor = isPanning ? 'grabbing' : isSpacePressed ? 'grab' : undefined

  return (
    <div
      ref={containerRef}
      style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden', userSelect: 'none', background: CANVAS_THEME.canvas.background, cursor }}
      onPointerDown={handlePointerDown}
      onDoubleClick={handleDoubleClick}
      onWheel={handleWheel}
      onContextMenu={handleContextMenu}
      onDragOver={(event) => event.preventDefault()}
      onDrop={onDrop}
    >
      <CanvasGrid viewport={viewport} mode={backgroundMode} />
      {/* 世界坐标系容器：整体 transform 实现视口变换 */}
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          transformOrigin: 'top left',
          transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.k})`,
        }}
      >
        {children}
      </div>
    </div>
  )
}

/* 点阵 / 线格背景：随视口平移缩放 */
function CanvasGrid({ viewport, mode }: { viewport: ViewportTransform; mode: CanvasBackgroundMode }) {
  if (mode === 'blank') return null
  const gridSize = 48 * viewport.k
  const x = viewport.x % gridSize
  const y = viewport.y % gridSize
  const dotSize = viewport.k < 0.12 ? 0.8 : 1.15
  const backgroundImage =
    mode === 'dots'
      ? `radial-gradient(circle, ${CANVAS_THEME.canvas.dot} ${dotSize}px, transparent ${dotSize + 0.2}px)`
      : `linear-gradient(${CANVAS_THEME.canvas.line} 1px, transparent 1px), linear-gradient(90deg, ${CANVAS_THEME.canvas.line} 1px, transparent 1px)`

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        opacity: 0.4,
        pointerEvents: 'none',
        backgroundImage,
        backgroundSize: `${gridSize}px ${gridSize}px`,
        backgroundPosition: `${x}px ${y}px`,
      }}
    />
  )
}
