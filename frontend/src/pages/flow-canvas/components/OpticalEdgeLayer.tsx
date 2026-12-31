import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { estimateFlowNodeBox, useCanvasGraphStore } from '../stores/canvasGraphStore'
import { useCanvasUiStore } from '../stores/canvasUiStore'
import type { FlowCanvasNode } from '../types'
import { computeZoomLod } from '../utils/cameraFraming'
import { computeNodeOutDegree } from '../utils/nodeDerivation'

interface Props {
  draftWire: { x1: number; y1: number; x2: number; y2: number; snapped?: boolean } | null
}

interface PortOffsetEntry {
  outDx?: number
  outDy?: number
  inDx?: number
  inDy?: number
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

function measureLocalPortOffsets(nodeEl: HTMLElement): PortOffsetEntry | null {
  if (nodeEl.offsetWidth <= 0 || nodeEl.offsetHeight <= 0) return null
  const nr = nodeEl.getBoundingClientRect()
  const sx = nr.width / nodeEl.offsetWidth
  const sy = nr.height / nodeEl.offsetHeight
  if (sx <= 0.01 || sy <= 0.01) return null

  const entry: PortOffsetEntry = {}
  const outPort = nodeEl.querySelector<HTMLElement>('[data-port="out"]')
  if (outPort) {
    const pr = outPort.getBoundingClientRect()
    if (pr.width > 0 || pr.height > 0) {
      entry.outDx = (pr.left + pr.width / 2 - nr.left) / sx
      entry.outDy = (pr.top + pr.height / 2 - nr.top) / sy
    }
  }
  const inPort = nodeEl.querySelector<HTMLElement>('[data-port="in"]')
  if (inPort) {
    const pr = inPort.getBoundingClientRect()
    if (pr.width > 0 || pr.height > 0) {
      entry.inDx = (pr.left + pr.width / 2 - nr.left) / sx
      entry.inDy = (pr.top + pr.height / 2 - nr.top) / sy
    }
  } else {
    entry.inDx = 0
    entry.inDy = Math.round(nodeEl.offsetHeight / 2)
  }
  return entry
}

function fallbackViewportHeight(n: FlowCanvasNode, w: number): number {
  if (n.kind === 'DOCUMENT') return 224
  if (n.params?.ratio === '1:1') return w
  if (n.params?.ratio === '9:16') return Math.round((w * 16) / 9)
  return Math.round((w * 9) / 16)
}

function getOutAnchor(
  n: FlowCanvasNode,
  expanded: boolean,
  offsets: Map<string, PortOffsetEntry>,
): { x: number; y: number } {
  const cached = offsets.get(n.id)
  if (cached && cached.outDx != null && cached.outDy != null) {
    return { x: n.x + cached.outDx, y: n.y + cached.outDy }
  }
  const b = estimateFlowNodeBox(n, expanded)
  const vpH = fallbackViewportHeight(n, b.w)
  return { x: n.x + b.w, y: n.y + Math.round(vpH / 2) }
}

function getInAnchor(
  toNode: FlowCanvasNode,
  offsets: Map<string, PortOffsetEntry>,
): { x: number; y: number } {
  const cached = offsets.get(toNode.id)
  if (cached && cached.inDx != null && cached.inDy != null) {
    return { x: toNode.x + cached.inDx, y: toNode.y + cached.inDy }
  }
  const b = estimateFlowNodeBox(toNode)
  const vpH = fallbackViewportHeight(toNode, b.w)
  return { x: toNode.x, y: toNode.y + Math.round(vpH / 2) }
}

interface OpticalEdgeItemProps {
  id: string
  d: string
  mx: number
  my: number
  isRunning: boolean
  isActive: boolean
  hubClass: '' | 'is-hub-lit' | 'is-hub-dim'
  onDelete: (edgeId: string) => void
}

const OpticalEdgeItem = memo(function OpticalEdgeItem({
  id,
  d,
  mx,
  my,
  isRunning,
  isActive,
  hubClass,
  onDelete,
}: OpticalEdgeItemProps) {
  return (
    <g
      className={`fc-edge-grp ${isRunning ? 'is-running' : ''} ${isActive ? 'is-active' : ''} ${hubClass}`}
      onDoubleClick={(ev) => {
        ev.stopPropagation()
        onDelete(id)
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
          onDelete(id)
        }}
      >
        <circle r="10" className="fc-edge-del-bg" />
        <path d="M -3.5 -3.5 L 3.5 3.5 M 3.5 -3.5 L -3.5 3.5" className="fc-edge-del-x" />
      </g>
    </g>
  )
})

function OpticalEdgeLayer({ draftWire }: Props) {
  const { nodes, edges, groups, collapsedGroups, lod, selectedIds, expandedIds, inputPanelOpen, deleteEdge } =
    useCanvasGraphStore(
      useShallow((s) => ({
        nodes: s.nodes,
        edges: s.edges,
        groups: s.groups,
        collapsedGroups: s.collapsedGroups,
        lod: computeZoomLod(s.cam.scale),
        selectedIds: s.selectedIds,
        expandedIds: s.expandedIds,
        inputPanelOpen: s.inputPanelOpen,
        deleteEdge: s.deleteEdge,
      })),
    )
  const { hoveredNodeId, showToast } = useCanvasUiStore(
    useShallow((s) => {
      const hid = s.hoveredNodeId
      if (!hid) return { hoveredNodeId: null, showToast: s.showToast }
      const curEdges = useCanvasGraphStore.getState().edges
      let hasConnectedEdge = false
      for (let i = 0; i < curEdges.length; i++) {
        const e = curEdges[i]
        if (e.from === hid || e.to === hid) {
          hasConnectedEdge = true
          break
        }
      }
      return {
        hoveredNodeId: hasConnectedEdge ? hid : null,
        showToast: s.showToast,
      }
    }),
  )

  const handleDeleteEdge = useCallback(
    (edgeId: string) => {
      deleteEdge(edgeId)
      showToast('已断开连线')
    },
    [deleteEdge, showToast],
  )

  const portOffsetsRef = useRef<Map<string, PortOffsetEntry>>(new Map())
  const [, setLayoutTick] = useState(0)
  const hiddenByCollapse = useMemo(() => {
    const set = new Set<string>()
    for (const g of groups) {
      if (collapsedGroups[g.id]) {
        for (const id of g.nodeIds) set.add(id)
      }
    }
    return set
  }, [groups, collapsedGroups])
  const collapseKey = useMemo(
    () => groups.map((g) => `${g.id}:${collapsedGroups[g.id] ? 1 : 0}`).join(','),
    [groups, collapsedGroups],
  )
  const nodeIdsKey = useMemo(
    () => nodes.map((n) => `${n.id}:${n.params?.ratio || ''}:${n.w || ''}:${n.h || ''}`).join(','),
    [nodes],
  )

  const remeasurePorts = () => {
    if (typeof document === 'undefined') return
    const nextMap = portOffsetsRef.current
    const activeIds = new Set<string>()
    for (const n of nodes) {
      if (hiddenByCollapse.has(n.id)) continue
      activeIds.add(n.id)
      const el = document.getElementById(`fcnode_${n.id}`)
      if (!el) continue
      const measured = measureLocalPortOffsets(el)
      if (measured) nextMap.set(n.id, measured)
    }
    for (const id of Array.from(nextMap.keys())) {
      if (!activeIds.has(id)) nextMap.delete(id)
    }
  }

  useLayoutEffect(() => {
    const raf = window.requestAnimationFrame(() => {
      remeasurePorts()
      setLayoutTick((t) => t + 1)
    })
    return () => window.cancelAnimationFrame(raf)
  }, [nodeIdsKey, collapseKey, edges.length, expandedIds, inputPanelOpen, lod])

  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return
    let rafId = 0
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const el = entry.target as HTMLElement
        if (el.id.startsWith('fcnode_')) {
          const id = el.id.slice('fcnode_'.length)
          const measured = measureLocalPortOffsets(el)
          if (measured) portOffsetsRef.current.set(id, measured)
        }
      }
      if (!rafId) {
        rafId = window.requestAnimationFrame(() => {
          rafId = 0
          setLayoutTick((t) => t + 1)
        })
      }
    })
    for (const n of nodes) {
      if (hiddenByCollapse.has(n.id)) continue
      const el = document.getElementById(`fcnode_${n.id}`)
      if (el) ro.observe(el)
    }
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId)
      ro.disconnect()
    }
  }, [nodeIdsKey, collapseKey, hiddenByCollapse])

  const nodeMap = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes])
  const expandedSet = useMemo(() => new Set(expandedIds), [expandedIds])
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds])
  const outDegree = useMemo(() => computeNodeOutDegree(edges), [edges])

  return (
    <svg className="fc-edges-svg" aria-hidden="true">
      {edges.map((e) => {
        if (hiddenByCollapse.has(e.from) || hiddenByCollapse.has(e.to)) return null
        const from = nodeMap.get(e.from)
        const to = nodeMap.get(e.to)
        if (!from || !to) return null
        const p1 = getOutAnchor(from, expandedSet.has(from.id), portOffsetsRef.current)
        const p2 = getInAnchor(to, portOffsetsRef.current)
        const d = bezierPath(p1.x, p1.y, p2.x, p2.y)
        const mx = (p1.x + p2.x) / 2
        const my = (p1.y + p2.y) / 2
        const isRunning = to.status === 'running' || from.status === 'running'
        const isHighHub = (outDegree.get(e.from) || 0) >= 3
        const isFocused =
          hoveredNodeId === e.from ||
          hoveredNodeId === e.to ||
          selectedSet.has(e.from) ||
          selectedSet.has(e.to)
        const isActive = e.status === 'active' || to.status === 'done' || isFocused
        const hubClass: '' | 'is-hub-lit' | 'is-hub-dim' = isHighHub
          ? isFocused || isRunning
            ? 'is-hub-lit'
            : 'is-hub-dim'
          : ''
        return (
          <OpticalEdgeItem
            key={e.id}
            id={e.id}
            d={d}
            mx={mx}
            my={my}
            isRunning={isRunning}
            isActive={isActive}
            hubClass={hubClass}
            onDelete={handleDeleteEdge}
          />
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

export default memo(OpticalEdgeLayer)
