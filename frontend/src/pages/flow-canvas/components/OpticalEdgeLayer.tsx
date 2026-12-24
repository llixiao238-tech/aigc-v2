import { useEffect, useLayoutEffect, useMemo, useState } from 'react'
import { estimateFlowNodeBox, useCanvasGraphStore } from '../stores/canvasGraphStore'
import { useCanvasUiStore } from '../stores/canvasUiStore'
import type { FlowCanvasNode } from '../types'
import { computeZoomLod } from '../utils/cameraFraming'
import {
  computeNodeOutDegree,
  getFlowToolInputParams,
  resolveFlowInputBindings,
} from '../utils/nodeDerivation'

interface Props {
  draftWire: { x1: number; y1: number; x2: number; y2: number; snapped?: boolean } | null
}

function bezierPath(x1: number, y1: number, x2: number, y2: number): string {
  const dx = Math.max(68, Math.abs(x2 - x1) * 0.45)
  return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`
}

/**
 * 亚像素级真实 DOM 端口世界坐标测量（对相机缩放、rAF 运镜、1:1/9:16 比例、抽屉展开与文本拖拽拉伸完全免疫）
 */
export function measurePortWorldPos(
  node: FlowCanvasNode,
  portEl: HTMLElement | null,
): { x: number; y: number } | null {
  if (!portEl || typeof document === 'undefined') return null
  const nodeEl = document.getElementById(`fcnode_${node.id}`)
  if (!nodeEl || nodeEl.offsetWidth <= 0 || nodeEl.offsetHeight <= 0) return null
  const nr = nodeEl.getBoundingClientRect()
  const pr = portEl.getBoundingClientRect()
  if (pr.width <= 0 && pr.height <= 0) return null
  const sx = nr.width / nodeEl.offsetWidth
  const sy = nr.height / nodeEl.offsetHeight
  if (sx <= 0.01 || sy <= 0.01) return null
  return {
    x: node.x + (pr.left + pr.width / 2 - nr.left) / sx,
    y: node.y + (pr.top + pr.height / 2 - nr.top) / sy,
  }
}

function fallbackViewportHeight(n: FlowCanvasNode, w: number): number {
  if (n.kind === 'DOCUMENT') return 224
  if (n.params?.ratio === '1:1') return w
  if (n.params?.ratio === '9:16') return Math.round((w * 16) / 9)
  return Math.round((w * 9) / 16)
}

function getOutAnchor(n: FlowCanvasNode, expanded: boolean): { x: number; y: number } {
  if (typeof document !== 'undefined') {
    const nodeEl = document.getElementById(`fcnode_${n.id}`)
    const portEl = nodeEl?.querySelector<HTMLElement>('[data-port="out"]') || null
    const measured = measurePortWorldPos(n, portEl)
    if (measured) return measured
  }
  const b = estimateFlowNodeBox(n, expanded)
  const vpH = fallbackViewportHeight(n, b.w)
  return { x: n.x + b.w, y: n.y + Math.round(vpH / 2) }
}

function getInAnchor(
  toNode: FlowCanvasNode,
  fromNodeId: string,
  allNodes: FlowCanvasNode[],
  edges: Array<{ from: string; to: string }>,
  inputOpen: boolean,
): { x: number; y: number } {
  const upstream = edges
    .filter((e) => e.to === toNode.id)
    .map((e) => allNodes.find((n) => n.id === e.from))
    .filter((n): n is FlowCanvasNode => Boolean(n))
  const bindings = resolveFlowInputBindings(toNode, upstream)
  const matchedBinding = bindings.find((bItem) => bItem.nodes.some((u) => u.id === fromNodeId))

  if (typeof document !== 'undefined') {
    const nodeEl = document.getElementById(`fcnode_${toNode.id}`)
    if (nodeEl) {
      let portEl: HTMLElement | null = null
      if (inputOpen && matchedBinding) {
        portEl = nodeEl.querySelector<HTMLElement>(
          `[data-port="in"][data-slot="${matchedBinding.param.key}"]`,
        )
      }
      if (!portEl) {
        portEl = nodeEl.querySelector<HTMLElement>('[data-port="in"]')
      }
      const measured = measurePortWorldPos(toNode, portEl)
      if (measured) return measured
      if (nodeEl.offsetHeight > 0) {
        return { x: toNode.x, y: toNode.y + Math.round(nodeEl.offsetHeight / 2) }
      }
    }
  }

  const b = estimateFlowNodeBox(toNode)
  const vpH = fallbackViewportHeight(toNode, b.w)
  if (!inputOpen) return { x: toNode.x, y: toNode.y + vpH + 19 }
  const params = getFlowToolInputParams(toNode)
  let rowIdx = matchedBinding
    ? bindings.findIndex((bItem) => bItem.param.key === matchedBinding.param.key)
    : -1
  if (rowIdx < 0) rowIdx = Math.max(0, params.length - 1)
  return { x: toNode.x, y: toNode.y + vpH + 38 + rowIdx * 40 + 20 }
}

export default function OpticalEdgeLayer({ draftWire }: Props) {
  const { nodes, edges, cam, selectedIds, expandedIds, inputPanelOpen, deleteEdge } =
    useCanvasGraphStore()
  const hoveredNodeId = useCanvasUiStore((s) => s.hoveredNodeId)
  const showToast = useCanvasUiStore((s) => s.showToast)

  const [, setLayoutTick] = useState(0)
  const lod = computeZoomLod(cam.scale)
  const nodeIdsKey = useMemo(
    () => nodes.map((n) => `${n.id}:${n.params?.ratio || ''}`).join(','),
    [nodes],
  )

  useLayoutEffect(() => {
    const raf = window.requestAnimationFrame(() => setLayoutTick((t) => t + 1))
    return () => window.cancelAnimationFrame(raf)
  }, [nodeIdsKey, edges.length, expandedIds, inputPanelOpen, lod])

  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => setLayoutTick((t) => t + 1))
    for (const n of nodes) {
      const el = document.getElementById(`fcnode_${n.id}`)
      if (el) ro.observe(el)
    }
    return () => ro.disconnect()
  }, [nodeIdsKey])

  const nodeMap = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes])
  const expandedSet = useMemo(() => new Set(expandedIds), [expandedIds])
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds])
  const outDegree = useMemo(() => computeNodeOutDegree(edges), [edges])

  return (
    <svg className="fc-edges-svg" aria-hidden="true">
      {edges.map((e) => {
        const from = nodeMap.get(e.from)
        const to = nodeMap.get(e.to)
        if (!from || !to) return null
        const p1 = getOutAnchor(from, expandedSet.has(from.id))
        const p2 = getInAnchor(to, from.id, nodes, edges, Boolean(inputPanelOpen[to.id]))
        const d = bezierPath(p1.x, p1.y, p2.x, p2.y)
        const mx = (p1.x + p2.x) / 2
        const my = (p1.y + p2.y) / 2
        const isRunning = to.status === 'running' || from.status === 'running'
        const isActive = e.status === 'active' || to.status === 'done'
        const isHighHub = (outDegree.get(e.from) || 0) >= 3
        const isFocused =
          hoveredNodeId === e.from ||
          hoveredNodeId === e.to ||
          selectedSet.has(e.from) ||
          selectedSet.has(e.to)
        const hubClass = isHighHub
          ? isFocused || isRunning
            ? 'is-hub-lit'
            : 'is-hub-dim'
          : ''
        return (
          <g
            key={e.id}
            className={`fc-edge-grp ${isRunning ? 'is-running' : ''} ${isActive ? 'is-active' : ''} ${hubClass}`}
            onDoubleClick={(ev) => {
              ev.stopPropagation()
              deleteEdge(e.id)
              showToast('已断开连线')
            }}
          >
            <path className="fc-edge-hit" d={d} />
            <path className="fc-edge-glow" d={d} />
            <path className="fc-edge-path" d={d} />
            <path className="fc-edge-ambient" d={d} />
            <path className="fc-edge-flow" d={d} />
            {isRunning && (
              <circle r="3.5" fill="#ffffff">
                <animateMotion dur="1.15s" repeatCount="indefinite" path={d} />
              </circle>
            )}
            <g
              className="fc-edge-del"
              transform={`translate(${mx}, ${my})`}
              onMouseDown={(ev) => ev.stopPropagation()}
              onClick={(ev) => {
                ev.stopPropagation()
                deleteEdge(e.id)
                showToast('已断开连线')
              }}
            >
              <circle r="10" className="fc-edge-del-bg" />
              <path d="M -3.5 -3.5 L 3.5 3.5 M 3.5 -3.5 L -3.5 3.5" className="fc-edge-del-x" />
            </g>
          </g>
        )
      })}

      {draftWire && (
        <g className={`fc-edge-draft-grp ${draftWire.snapped ? 'is-snapped' : ''}`}>
          <path
            className="fc-edge-draft"
            d={bezierPath(draftWire.x1, draftWire.y1, draftWire.x2, draftWire.y2)}
          />
          <circle cx={draftWire.x1} cy={draftWire.y1} r="4" fill="#ffffff" />
          <circle cx={draftWire.x2} cy={draftWire.y2} r={draftWire.snapped ? 5.5 : 4} fill="#ffffff" />
        </g>
      )}
    </svg>
  )
}
