import type { FlowCanvasDigest } from '../../workspace/flow/flowTypes'
import { useCanvasFlowStore } from '../stores/canvasFlowStore'
import { useCanvasGraphStore } from '../stores/canvasGraphStore'
import type { FlowCanvasNode } from '../types'
import { getVisibleNodeIdsInViewport } from '../utils/cameraFraming'
import { getVaultPointerId, isNodeStale, resolveFlowInputBindings } from '../utils/nodeDerivation'

function clip(s: string | undefined | null, max: number): string {
  const clean = (s || '').replace(/\s+/g, ' ').trim()
  return clean.length > max ? `${clean.slice(0, max)}…` : clean
}

/**
 * 薄上下文宪法 v2.0（零标签硬编码、零行业类目表、纯事实裸传）：
 * - 若当前打开了统一聚焦浮层（FocusStage），置顶呈现浮层内的实时镜像与草稿项（图1/图2）
 * - 画布拓扑改用「按分组缩进树」呈现，已折叠分组压成 1 行摘要
 * - 为在屏可见节点标出 [可见] 物理视线锚点，配合焦点/选中/悬停/鼠标轨迹供模型精准指代消歧
 */
export function buildFlowCanvasDigest(hoveredNodeId: string | null): FlowCanvasDigest {
  const g = useCanvasGraphStore.getState()
  const f = useCanvasFlowStore.getState()

  f.ensureStickyHandles(g.nodes.map((n) => n.id))
  const handleById = useCanvasFlowStore.getState().stickyHandleByNodeId
  const handleMap: Record<string, string> = {}
  const idToHandle = new Map<string, string>()

  const sorted = [...g.nodes].sort((a, b) => (handleById[a.id] ?? 999) - (handleById[b.id] ?? 999))
  for (const n of sorted) {
    const num = handleById[n.id] ?? 0
    const h = `#${num}`
    handleMap[h] = n.id
    idToHandle.set(n.id, h)
  }

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1440
  const vh = typeof window !== 'undefined' ? window.innerHeight : 900
  const visibleSet = getVisibleNodeIdsInViewport(g.nodes, g.expandedIds, g.cam, vw, vh)

  const formatNodeLine = (n: FlowCanvasNode, indent = ''): string => {
    const h = idToHandle.get(n.id) || n.id
    const incoming = g.edges.filter((e) => e.to === n.id)
    const upstream = incoming
      .map((e) => g.nodes.find((u) => u.id === e.from))
      .filter((u): u is FlowCanvasNode => Boolean(u))
    const slotDesc =
      n.type === 'tool'
        ? resolveFlowInputBindings(n, upstream)
            .filter((b) => b.nodes.length > 0)
            .map((b) => `${b.param.key}=[${b.nodes.map((u) => idToHandle.get(u.id) || u.id).join(',')}]`)
            .join(' ')
        : ''

    const flags: string[] = []
    if (visibleSet.has(n.id)) flags.push('可见')
    if (n.draft) flags.push('草稿')
    if (isNodeStale(n, g.nodes, g.edges)) flags.push('上游已更新')
    if (n.markInSec != null || n.markOutSec != null) {
      flags.push(`标记[${n.markInSec?.toFixed(1) ?? '?'}s-${n.markOutSec?.toFixed(1) ?? '?'}s]`)
    }
    if (n.status === 'running') flags.push('运行中')
    if (n.status === 'error') flags.push('报错')

    const roleStr = n.type === 'tool' ? `${n.toolId || 'tool'}` : n.kind === 'DOCUMENT' ? 'TEXT' : `source:${n.kind}`
    const modelStr = n.params?.model ? ` model=${n.params.model}` : ''
    const paramStr = n.params ? ` ${n.params.ratio}/${n.params.resolution}` : ''
    const promptStr = n.params?.prompt ? ` prompt="${clip(n.params.prompt, 46)}"` : ''
    const textStr =
      n.kind === 'DOCUMENT' && (n.content || n.excerpt)
        ? ` text="${clip(n.content || n.excerpt, 52)}"`
        : ''
    const slotPart = slotDesc ? ` in(${slotDesc})` : ''
    const flagPart = flags.length ? ` [${flags.join('|')}]` : ''

    return `${indent}${h} [${roleStr}] 「${clip(n.title, 20)}」${modelStr}${paramStr}${slotPart}${promptStr}${textStr}${flagPart}`
  }

  const groupHandleMap: Record<string, string> = {}
  const groupedNodeIds = new Set<string>()
  const treeLines: string[] = []

  g.groups.forEach((grp, idx) => {
    const gh = `g${idx + 1}`
    handleMap[gh] = grp.id
    groupHandleMap[gh] = grp.id
    const members = grp.nodeIds
      .map((id) => g.nodes.find((n) => n.id === id))
      .filter((n): n is FlowCanvasNode => Boolean(n))
    for (const m of members) groupedNodeIds.add(m.id)
    if (g.collapsedGroups[grp.id]) {
      treeLines.push(`${gh}「${grp.label}」[折·${members.length}节点]`)
    } else {
      treeLines.push(`${gh}「${grp.label}」:`)
      for (const m of members) {
        treeLines.push(formatNodeLine(m, '  '))
      }
    }
  })

  const looseNodes = sorted.filter((n) => !groupedNodeIds.has(n.id))
  if (looseNodes.length) {
    if (g.groups.length > 0) treeLines.push('[散落节点]:')
    for (const n of looseNodes) {
      treeLines.push(formatNodeLine(n, g.groups.length > 0 ? '  ' : ''))
    }
  }

  const digestNodes: FlowCanvasDigest['nodes'] = sorted.map((n) => {
    const num = handleById[n.id] ?? 0
    return {
      id: n.id,
      index: num,
      title: n.title,
      type: n.type,
      kind: n.kind,
      region: visibleSet.has(n.id) ? 'visible' : 'offscreen',
      norm_xy: [Math.round(n.x), Math.round(n.y)],
      prompt_head: n.params?.prompt
        ? clip(n.params.prompt, 48)
        : n.content
          ? clip(n.content, 48)
          : undefined,
      model: n.params?.model,
      ratio: n.params?.ratio,
      materialNodeId: getVaultPointerId(n),
      fileRef: n.outputFileRef || undefined,
    }
  })

  // 物理注意力锚点：焦点、选中、悬停、近期鼠标轨迹与左右邻
  const focusId = f.focusNodeId || g.selectedIds[0] || null
  const focusNode = focusId ? g.nodes.find((n) => n.id === focusId) : null
  let leftNeighbor = ''
  let rightNeighbor = ''
  if (focusNode) {
    const others = g.nodes.filter((n) => n.id !== focusNode.id)
    const lefts = others.filter((n) => n.x < focusNode.x).sort((a, b) => focusNode.x - a.x - (focusNode.x - b.x))
    const rights = others.filter((n) => n.x > focusNode.x).sort((a, b) => a.x - focusNode.x - (b.x - focusNode.x))
    if (lefts[0]) leftNeighbor = idToHandle.get(lefts[0].id) || ''
    if (rights[0]) rightNeighbor = idToHandle.get(rights[0].id) || ''
  }

  const trailHandles = f
    .getRecentPointerTrail()
    .map((id) => idToHandle.get(id))
    .filter((h): h is string => Boolean(h))

  const focusParts: string[] = []
  if (focusId && idToHandle.has(focusId)) focusParts.push(`焦点:${idToHandle.get(focusId)}`)
  if (g.selectedIds.length) {
    focusParts.push(`选中:[${g.selectedIds.map((id) => idToHandle.get(id)).filter(Boolean).join(',')}]`)
  }
  if (hoveredNodeId && idToHandle.has(hoveredNodeId)) {
    focusParts.push(`悬停:${idToHandle.get(hoveredNodeId)}`)
  }
  if (trailHandles.length) focusParts.push(`近期鼠标指过:${trailHandles.join(' -> ')}`)
  if (leftNeighbor || rightNeighbor) {
    focusParts.push(`左邻:${leftNeighbor || '无'} 右邻:${rightNeighbor || '无'}`)
  }

  const sections: string[] = []
  sections.push(
    treeLines.length ? `[画布拓扑(${sorted.length}节点)]\n${treeLines.join('\n')}` : '[画布拓扑(空画布)]',
  )
  if (focusParts.length) sections.push(`[焦点状态] ${focusParts.join(' | ')}`)

  // 草稿灵感图映射（图1 / 图2 ...，方便口述「保留图1，其他换一批」）
  const inspNodes = sorted.filter((n) => n.draft && n.agentMeta?.hint?.startsWith('inspiration'))
  if (inspNodes.length) {
    sections.push(
      `[灵感草稿] ${inspNodes.map((n, i) => `图${i + 1}=${idToHandle.get(n.id)}「${clip(n.title, 12)}」`).join(' ')}`,
    )
  }

  return {
    topology_text: sections.join('\n'),
    handle_map: handleMap,
    group_handle_map: groupHandleMap,
    selected_ids: g.selectedIds,
    hovered_id: hoveredNodeId,
    focus_id: focusId,
    recent_created_ids: [],
    groups: g.groups.map((grp) => ({
      id: grp.id,
      name: grp.label,
      node_ids: grp.nodeIds,
      collapsed: Boolean(g.collapsedGroups[grp.id]),
    })),
    edges: g.edges.map((e) => ({ from: e.from, to: e.to })),
    nodes: digestNodes,
    pending_confirmation: f.pendingConfirm
      ? { kind: f.pendingConfirm.kind, node_ids: f.pendingConfirm.nodeIds, message: f.pendingConfirm.message }
      : null,
    clarify_candidates: Object.keys(f.candidateBadges).length ? f.candidateBadges : null,
  }
}
