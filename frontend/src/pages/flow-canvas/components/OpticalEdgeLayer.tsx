import { useMemo } from 'react'
import { getToolInputParams, resolveInputBindings } from '../../workspace/toolInputs'
import { estimateFlowNodeBox, useCanvasGraphStore } from '../stores/canvasGraphStore'
import type { FlowCanvasNode } from '../types'

interface Props {
  draftWire: { x1: number; y1: number; x2: number; y2: number } | null
}

function bezierPath(x1: number, y1: number, x2: number, y2: number): string {
  const dx = Math.max(68, Math.abs(x2 - x1) * 0.45)
  return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`
}

function getOutAnchor(n: FlowCanvasNode, expanded: boolean): { x: number; y: number } {
  const b = estimateFlowNodeBox(n, expanded)
  const vpH = Math.round((b.w * 9) / 16)
  return { x: n.x + b.w, y: n.y + Math.round(Math.min(b.h, vpH) / 2) }
}

function getInAnchor(
  toNode: FlowCanvasNode,
  fromNodeId: string,
  allNodes: FlowCanvasNode[],
  edges: Array<{ from: string; to: string }>,
  inputOpen: boolean,
): { x: number; y: number } {
  const b = estimateFlowNodeBox(toNode)
  const vpH = Math.round((b.w * 9) / 16)
  if (!inputOpen) {
    // 接入参数收起态：连入 .fc-inputs-head 中心
    return { x: toNode.x, y: toNode.y + vpH + 19 }
  }
  const upstream = edges
    .filter((e) => e.to === toNode.id)
    .map((e) => allNodes.find((n) => n.id === e.from))
    .filter((n): n is FlowCanvasNode => Boolean(n))
  const bindings = resolveInputBindings(toNode, upstream)
  const params = getToolInputParams(toNode)
  let rowIdx = bindings.findIndex((bItem) => bItem.nodes.some((u) => u.id === fromNodeId))
  if (rowIdx < 0) rowIdx = Math.max(0, params.length - 1)
  return { x: toNode.x, y: toNode.y + vpH + 38 + rowIdx * 40 + 20 }
}

export default function OpticalEdgeLayer({ draftWire }: Props) {
  const { nodes, edges, expandedIds, inputPanelOpen, deleteEdge } = useCanvasGraphStore()

  const nodeMap = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes])
  const expandedSet = useMemo(() => new Set(expandedIds), [expandedIds])

  return (
    <svg className="fc-edges-svg" aria-hidden="true">
      {edges.map((e) => {
        const from = nodeMap.get(e.from)
        const to = nodeMap.get(e.to)
        if (!from || !to) return null
        const p1 = getOutAnchor(from, expandedSet.has(from.id))
        const p2 = getInAnchor(to, from.id, nodes, edges, Boolean(inputPanelOpen[to.id]))
        const d = bezierPath(p1.x, p1.y, p2.x, p2.y)
        const isRunning = to.status === 'running' || from.status === 'running'
        const isActive = e.status === 'active' || to.status === 'done'
        return (
          <g
            key={e.id}
            className={`fc-edge-grp ${isRunning ? 'is-running' : ''} ${isActive ? 'is-active' : ''}`}
            onDoubleClick={(ev) => {
              ev.stopPropagation()
              deleteEdge(e.id)
            }}
          >
            <path className="fc-edge-hit" d={d}>
              <title>双击断开连线</title>
            </path>
            <path className="fc-edge-glow" d={d} />
            <path className="fc-edge-path" d={d} />
            <path className="fc-edge-ambient" d={d} />
            <path className="fc-edge-flow" d={d} />
            {isRunning && (
              <circle r="3.5" fill="#ffffff">
                <animateMotion dur="1.15s" repeatCount="indefinite" path={d} />
              </circle>
            )}
          </g>
        )
      })}

      {draftWire && (
        <path
          className="fc-edge-draft"
          d={bezierPath(draftWire.x1, draftWire.y1, draftWire.x2, draftWire.y2)}
        />
      )}
    </svg>
  )
}
