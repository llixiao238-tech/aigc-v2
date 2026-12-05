/* ============================ 画布小地图 ============================ */
/* 移植自 infinite-canvas 的 canvas-mini-map.tsx；颜色按节点类型区分 */

import { useCallback, useMemo, useRef, useState } from 'react'

import { CANVAS_THEME, NODE_MINIMAP_COLORS } from './canvasTheme'
import type { CanvasNodeData, ViewportTransform } from './canvasTypes'

const MINIMAP_WIDTH = 220
const MINIMAP_HEIGHT = 146

export function CanvasMiniMap({
  nodes,
  viewport,
  viewportSize,
  onViewportChange,
}: {
  nodes: CanvasNodeData[]
  viewport: ViewportTransform
  viewportSize: { width: number; height: number }
  onViewportChange: (viewport: ViewportTransform) => void
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [isDragging, setIsDragging] = useState(false)

  const { worldBounds, scale, offset } = useMemo(() => {
    if (!nodes.length) {
      return { worldBounds: { x: -500, y: -500, w: 1000, h: 1000 }, scale: 0.16, offset: { x: 40, y: 0 } }
    }
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    nodes.forEach((node) => {
      minX = Math.min(minX, node.position.x)
      minY = Math.min(minY, node.position.y)
      maxX = Math.max(maxX, node.position.x + node.width)
      maxY = Math.max(maxY, node.position.y + node.height)
    })
    minX -= 500
    minY -= 500
    maxX += 500
    maxY += 500
    const boundsWidth = maxX - minX
    const boundsHeight = maxY - minY
    const nextScale = Math.min(MINIMAP_WIDTH / boundsWidth, MINIMAP_HEIGHT / boundsHeight)
    return {
      worldBounds: { x: minX, y: minY, w: boundsWidth, h: boundsHeight },
      scale: nextScale,
      offset: { x: (MINIMAP_WIDTH - boundsWidth * nextScale) / 2, y: (MINIMAP_HEIGHT - boundsHeight * nextScale) / 2 },
    }
  }, [nodes])

  const toMinimap = useCallback(
    (worldX: number, worldY: number) => ({ x: (worldX - worldBounds.x) * scale + offset.x, y: (worldY - worldBounds.y) * scale + offset.y }),
    [offset.x, offset.y, scale, worldBounds.x, worldBounds.y],
  )

  const toWorld = useCallback(
    (minimapX: number, minimapY: number) => ({ x: (minimapX - offset.x) / scale + worldBounds.x, y: (minimapY - offset.y) / scale + worldBounds.y }),
    [offset.x, offset.y, scale, worldBounds.x, worldBounds.y],
  )

  const viewportRect = useMemo(() => {
    const vx = -viewport.x / viewport.k
    const vy = -viewport.y / viewport.k
    const vw = viewportSize.width / viewport.k
    const vh = viewportSize.height / viewport.k
    const p1 = toMinimap(vx, vy)
    const p2 = toMinimap(vx + vw, vy + vh)
    return { x: p1.x, y: p1.y, w: Math.max(p2.x - p1.x, 4), h: Math.max(p2.y - p1.y, 4) }
  }, [toMinimap, viewport.k, viewport.x, viewport.y, viewportSize.height, viewportSize.width])

  const updateViewportFromEvent = (event: React.PointerEvent) => {
    const rect = containerRef.current?.getBoundingClientRect()
    if (!rect) return
    const world = toWorld(event.clientX - rect.left, event.clientY - rect.top)
    onViewportChange({ x: viewportSize.width / 2 - world.x * viewport.k, y: viewportSize.height / 2 - world.y * viewport.k, k: viewport.k })
  }

  return (
    <div
      style={{
        position: 'absolute',
        bottom: 84,
        left: 20,
        zIndex: 50,
        width: MINIMAP_WIDTH,
        height: MINIMAP_HEIGHT,
        overflow: 'hidden',
        borderRadius: 10,
        border: `1px solid ${CANVAS_THEME.toolbar.border}`,
        background: CANVAS_THEME.toolbar.panel,
        boxShadow: '0 10px 30px rgba(0,0,0,.35)',
        backdropFilter: 'blur(8px)',
      }}
    >
      <div
        ref={containerRef}
        style={{ position: 'relative', width: '100%', height: '100%', cursor: 'crosshair' }}
        onPointerDown={(event) => {
          event.preventDefault()
          event.currentTarget.setPointerCapture(event.pointerId)
          setIsDragging(true)
          updateViewportFromEvent(event)
        }}
        onPointerMove={(event) => {
          if (isDragging) updateViewportFromEvent(event)
        }}
        onPointerUp={() => setIsDragging(false)}
        onPointerLeave={() => setIsDragging(false)}
      >
        {nodes.map((node) => {
          const pos = toMinimap(node.position.x, node.position.y)
          return (
            <div
              key={node.id}
              style={{
                position: 'absolute',
                borderRadius: 1,
                left: pos.x,
                top: pos.y,
                width: Math.max(node.width * scale, 2),
                height: Math.max(node.height * scale, 2),
                backgroundColor: NODE_MINIMAP_COLORS[node.type] || CANVAS_THEME.node.muted,
                opacity: 0.8,
              }}
            />
          )
        })}
        <div
          style={{
            position: 'absolute',
            pointerEvents: 'none',
            border: `1px solid ${CANVAS_THEME.node.activeStroke}`,
            background: `${CANVAS_THEME.node.activeStroke}18`,
            left: viewportRect.x,
            top: viewportRect.y,
            width: viewportRect.w,
            height: viewportRect.h,
          }}
        />
      </div>
    </div>
  )
}
