import { resolveInputBindings } from '../../workspace/toolInputs'
import type { FlowCanvasDigest } from '../../workspace/flow/flowTypes'
import { useCanvasFlowStore } from '../stores/canvasFlowStore'
import { useCanvasGraphStore } from '../stores/canvasGraphStore'
import { getVaultPointerId, hasGroupPairRelation, isNodeStale } from '../utils/nodeDerivation'

function clip(s: string | undefined | null, max: number): string {
  const clean = (s || '').replace(/\s+/g, ' ').trim()
  return clean.length > max ? `${clean.slice(0, max)}…` : clean
}

/**
 * 从域拆分 Store 构造紧凑、LLM 友好的画布拓扑摘要（供 FlowFastRouterService 路由与 ReAct）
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

  const groupLines: string[] = []
  const groupHandleMap: Record<string, string> = {}
  g.groups.forEach((grp, idx) => {
    const gh = `g${idx + 1}`
    handleMap[gh] = grp.id
    groupHandleMap[gh] = grp.id
    const members = grp.nodeIds.map((id) => idToHandle.get(id)).filter(Boolean).join(',')
    const draftTag = grp.draft ? '[草稿]' : ''
    const pairTag = hasGroupPairRelation(grp)
      ? `↔(${grp.agentMeta!.pairedNodeIds!.map((id) => idToHandle.get(id)).filter(Boolean).join(',')})`
      : ''
    groupLines.push(`${gh}「${grp.label}」${draftTag}(${members})${pairTag}${g.collapsedGroups[grp.id] ? '[折]' : ''}`)
  })

  const nodeLines: string[] = []
  const digestNodes: FlowCanvasDigest['nodes'] = []

  for (const n of sorted) {
    const num = handleById[n.id] ?? 0
    const h = `#${num}`
    const incoming = g.edges.filter((e) => e.to === n.id)
    const upstream = incoming
      .map((e) => g.nodes.find((u) => u.id === e.from))
      .filter((u): u is typeof n => Boolean(u))
    const slotDesc =
      n.type === 'tool'
        ? resolveInputBindings(n, upstream)
            .filter((b) => b.nodes.length > 0)
            .map((b) => `${b.param.key}=[${b.nodes.map((u) => idToHandle.get(u.id) || u.id).join(',')}]`)
            .join(' ')
        : ''

    const tags: string[] = []
    if (n.draft) tags.push('草稿')
    if (n.agentMeta?.hint) tags.push(n.agentMeta.hint)
    if (isNodeStale(n, g.nodes, g.edges)) tags.push('上游已更新')
    if ((n.takes?.length || 0) >= 2) tags.push(`${n.takes!.length}版Take`)
    if (n.markInSec != null || n.markOutSec != null) {
      tags.push(`标记[${n.markInSec?.toFixed(1) ?? '?'}s-${n.markOutSec?.toFixed(1) ?? '?'}s]`)
    }
    if (n.status === 'running') tags.push('运行中')
    if (n.status === 'error') tags.push('报错')

    const roleStr = n.type === 'tool' ? `${n.toolId || 'tool'}` : `source:${n.kind}`
    const modelStr = n.params?.model ? ` model=${n.params.model}` : ''
    const paramStr = n.params ? ` ${n.params.ratio}/${n.params.resolution}` : ''
    const promptStr = n.params?.prompt ? ` prompt="${clip(n.params.prompt, 46)}"` : ''
    const slotPart = slotDesc ? ` in(${slotDesc})` : ''
    const tagPart = tags.length ? ` <${tags.join('|')}>` : ''

    nodeLines.push(`${h} [${roleStr}] 「${clip(n.title, 20)}」${modelStr}${paramStr}${slotPart}${promptStr}${tagPart}`)

    const isInsp = Boolean(n.draft && n.agentMeta?.hint?.startsWith('inspiration'))
    const isCompare = Boolean(n.draft && n.agentMeta?.hint === 'compare')
    digestNodes.push({
      id: n.id,
      index: num,
      title: n.title,
      type: n.type,
      kind: n.kind,
      region: 'center',
      norm_xy: [Math.round(n.x), Math.round(n.y)],
      prompt_head: n.params?.prompt ? clip(n.params.prompt, 48) : undefined,
      model: n.params?.model,
      ratio: n.params?.ratio,
      materialNodeId: getVaultPointerId(n),
      fileRef: n.outputFileRef || undefined,
      isInspiration: isInsp,
      inspirationStyleTag: n.inspirationStyleTag,
      isCompareOld: isCompare,
    })
  }

  // 焦点、选中、悬停、近期鼠标轨迹与左右邻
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

  // 草稿灵感参考映射（图1 / 图2 ...）
  const inspNodes = sorted.filter((n) => n.draft && n.agentMeta?.hint?.startsWith('inspiration'))
  const inspLine = inspNodes.length
    ? inspNodes.map((n, i) => `图${i + 1}=${idToHandle.get(n.id)}「${clip(n.title, 12)}」`).join(' ')
    : ''

  // 配对对照分组摘要（从统一 groups 能力推导，无独立 branches）
  const pairedGroups = g.groups.filter((grp) => hasGroupPairRelation(grp))
  const branchLine = pairedGroups.length
    ? pairedGroups
        .map(
          (grp, i) =>
            `pair${i + 1}「${grp.label}」旧(${grp.nodeIds.map((id) => idToHandle.get(id)).filter(Boolean).join(',')})↔新(${(grp.agentMeta?.pairedNodeIds || []).map((id) => idToHandle.get(id)).filter(Boolean).join(',')})`,
        )
        .join(' ; ')
    : ''

  const sections: string[] = []
  sections.push(nodeLines.length ? `[画布拓扑(${nodeLines.length}节点)]\n${nodeLines.join('\n')}` : '[画布拓扑(空画布)]')
  if (groupLines.length) sections.push(`[分组] ${groupLines.join(' ; ')}`)
  if (focusParts.length) sections.push(`[焦点状态] ${focusParts.join(' | ')}`)
  if (inspLine) sections.push(`[灵感图板] ${inspLine}`)
  if (branchLine) sections.push(`[对比分支] ${branchLine}`)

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
