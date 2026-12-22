import { api } from '../../../api/client'
import { findToolById, isProcessTool, resolveProcessSubTool } from '../../workspace/atomicTools'
import { LOCAL_INSPIRATION_CATALOG, pickInspirationCards } from '../../workspace/flow/flowInspirationCatalog'
import { resolveFlowModel } from '../../workspace/flow/flowModelResolver'
import { normalizeSlotKey } from '../../workspace/flow/flowSlotUtils'
import type { FlowToolCall } from '../../workspace/flow/flowTypes'
import { getToolInputParams, nodeMatchesModality, resolveInputBindings } from '../../workspace/toolInputs'
import { getNodeVideoEl } from '../components/VideoInlineScrubber'
import { useCanvasFlowStore } from '../stores/canvasFlowStore'
import {
  findFreeFlowBatchPositions,
  useCanvasGraphStore,
} from '../stores/canvasGraphStore'
import { useCanvasUiStore } from '../stores/canvasUiStore'
import { useCanvasVaultStore } from '../stores/canvasVaultStore'
import type { FlowCanvasNode, FlowVisualSwatch } from '../types'

export interface FlowExecContext {
  projectId: number
  hoveredNodeId: string | null
  createdNodeIds: string[]
  affectedNodeIds: string[]
  undoPushed: boolean
  inspectPayload: string | null
  cameraFocusIds: string[]
  requestFitAll: boolean
}

export interface FlowSingleExecResult {
  ok: boolean
  toolResultText: string
  uiSummary: string
  needsReActInspect?: boolean
}

export function createFlowExecContext(projectId: number, hoveredNodeId: string | null): FlowExecContext {
  return {
    projectId,
    hoveredNodeId,
    createdNodeIds: [],
    affectedNodeIds: [],
    undoPushed: false,
    inspectPayload: null,
    cameraFocusIds: [],
    requestFitAll: false,
  }
}

function ensureUndoOnce(ctx: FlowExecContext) {
  if (!ctx.undoPushed) {
    useCanvasGraphStore.getState().pushUndo()
    ctx.undoPushed = true
  }
}

function handleOf(nodeId: string): string {
  const map = useCanvasFlowStore.getState().stickyHandleByNodeId
  const n = map[nodeId]
  return n != null ? `#${n}` : nodeId
}

/** 将短句柄 (#1 / $FOCUS / $HOVERED / $CREATED_1 / $LAST_CREATED / 图1 / m12 / 名称) 解析为画布节点 */
function resolveNodeRef(
  raw: unknown,
  ctx: FlowExecContext,
  opts?: { allowCreateFromMaterial?: boolean },
): FlowCanvasNode | null {
  if (raw == null) return null
  const s = String(raw).trim()
  if (!s) return null

  const g = useCanvasGraphStore.getState()
  const f = useCanvasFlowStore.getState()
  const v = useCanvasVaultStore.getState()

  if (s === '$LAST_CREATED') {
    const lastId = ctx.createdNodeIds[ctx.createdNodeIds.length - 1]
    return lastId ? g.nodes.find((n) => n.id === lastId) || null : null
  }
  const createdMatch = s.match(/^\$CREATED_(\d+)$/i)
  if (createdMatch) {
    const idx = Number(createdMatch[1]) - 1
    const id = ctx.createdNodeIds[idx]
    return id ? g.nodes.find((n) => n.id === id) || null : null
  }
  if (s === '$HOVERED') {
    return ctx.hoveredNodeId ? g.nodes.find((n) => n.id === ctx.hoveredNodeId) || null : null
  }
  if (s === '$FOCUS') {
    const fid = f.focusNodeId || g.selectedIds[0] || ctx.createdNodeIds[ctx.createdNodeIds.length - 1]
    return fid ? g.nodes.find((n) => n.id === fid) || null : null
  }

  // 直接 ID 命中
  const direct = g.nodes.find((n) => n.id === s)
  if (direct) return direct

  // 短号 #N
  const hashMatch = s.match(/^#?(\d+)$/)
  if (hashMatch) {
    const num = Number(hashMatch[1])
    const foundEntry = Object.entries(f.stickyHandleByNodeId).find(([, vNum]) => vNum === num)
    if (foundEntry) {
      return g.nodes.find((n) => n.id === foundEntry[0]) || null
    }
  }

  // 灵感图短号 图N
  const inspMatch = s.match(/^图(\d+)$/)
  if (inspMatch) {
    const idx = Number(inspMatch[1]) - 1
    const inspList = g.nodes
      .filter((n) => n.isInspiration)
      .sort((a, b) => (f.stickyHandleByNodeId[a.id] ?? 999) - (f.stickyHandleByNodeId[b.id] ?? 999))
    if (inspList[idx]) return inspList[idx]
  }

  // 正式素材 mN
  const matMatch = s.match(/^m(\d+)$/i)
  if (matMatch) {
    const matId = Number(matMatch[1])
    const existing = g.nodes.find((n) => n.materialNodeId === matId)
    if (existing) return existing
    if (opts?.allowCreateFromMaterial) {
      const mat = v.materials.find((m) => m.id === matId)
      if (mat) {
        ensureUndoOnce(ctx)
        const newId = g.addSourceFromMaterial(mat)
        ctx.createdNodeIds.push(newId)
        return useCanvasGraphStore.getState().nodes.find((n) => n.id === newId) || null
      }
    }
  }

  // 按标题模糊匹配
  const low = s.toLowerCase()
  return (
    g.nodes.find((n) => n.title.toLowerCase() === low) ||
    g.nodes.find((n) => n.title.toLowerCase().includes(low)) ||
    null
  )
}

function resolveNodeList(rawList: unknown, ctx: FlowExecContext, allFilter?: (n: FlowCanvasNode) => boolean): FlowCanvasNode[] {
  const g = useCanvasGraphStore.getState()
  if (!Array.isArray(rawList)) return []
  if (rawList.some((x) => String(x).toUpperCase() === 'ALL')) {
    return allFilter ? g.nodes.filter(allFilter) : [...g.nodes]
  }
  const out: FlowCanvasNode[] = []
  const seen = new Set<string>()
  for (const item of rawList) {
    const hit = resolveNodeRef(item, ctx, { allowCreateFromMaterial: true })
    if (hit && !seen.has(hit.id)) {
      seen.add(hit.id)
      out.push(hit)
    }
  }
  return out
}

function formatNodeDetailsForReAct(nodes: FlowCanvasNode[]): string {
  const g = useCanvasGraphStore.getState()
  return nodes
    .map((n) => {
      const incoming = g.edges.filter((e) => e.to === n.id)
      const up = incoming
        .map((e) => g.nodes.find((u) => u.id === e.from))
        .filter((u): u is FlowCanvasNode => Boolean(u))
      const slotInfo =
        n.type === 'tool'
          ? getToolInputParams(n)
              .map((p) => {
                const bound = resolveInputBindings(n, up).find((b) => b.param.key === p.key)
                const vals = bound?.nodes.map((u) => handleOf(u.id)).join(',') || '空'
                return `${p.key}(${p.modality}${p.multiple ? '*' : ''})=${vals}`
              })
              .join('; ')
          : '源节点'
      const marks =
        n.markInSec != null || n.markOutSec != null
          ? ` marks=[${n.markInSec ?? '?'}s-${n.markOutSec ?? '?'}s]`
          : ''
      return `${handleOf(n.id)}「${n.title}」type=${n.type} tool=${n.toolId || '-'} model=${n.params?.model || '-'} ratio=${n.params?.ratio || '-'} res=${n.params?.resolution || '-'}${marks} slots=[${slotInfo}] prompt="${n.params?.prompt || ''}"`
    })
    .join('\n')
}

export async function executeFlowCanvasToolCall(
  call: FlowToolCall,
  ctx: FlowExecContext,
): Promise<FlowSingleExecResult> {
  const g = useCanvasGraphStore.getState()
  const f = useCanvasFlowStore.getState()
  const ui = useCanvasUiStore.getState()
  const v = useCanvasVaultStore.getState()
  const args = call.arguments || {}

  switch (call.name) {
    /* 1. 批量/单次新建工具节点 */
    case 'canvas_create_tool_node': {
      const toolId = String(args.tool_id || 'image.generate')
      if (toolId === 'edit.timeline') {
        ui.setTimelineOpen(true)
        return { ok: true, toolResultText: 'OK: opened timeline drawer', uiSummary: '打开时间轴剪辑台' }
      }
      const toolDef = findToolById(toolId)
      if (!toolDef) {
        return { ok: false, toolResultText: `ERROR: 未知工具 ${toolId}`, uiSummary: `未知工具 ${toolId}` }
      }
      const count = Math.max(1, Math.min(8, Number(args.count) || 1))
      const labels: string[] = Array.isArray(args.labels) ? args.labels.map(String) : []
      const singleLabel = typeof args.label === 'string' && args.label.trim() ? args.label.trim() : undefined
      const resolvedModel = args.model ? resolveFlowModel(String(args.model), toolDef.id, toolDef.kind)?.id : undefined

      const sources: FlowCanvasNode[] = []
      if (args.source) {
        const sNode = resolveNodeRef(args.source, ctx, { allowCreateFromMaterial: true })
        if (sNode) sources.push(sNode)
      }
      if (Array.isArray(args.sources)) {
        for (const sr of args.sources) {
          const sNode = resolveNodeRef(sr, ctx, { allowCreateFromMaterial: true })
          if (sNode && !sources.some((x) => x.id === sNode.id)) sources.push(sNode)
        }
      }

      ensureUndoOnce(ctx)
      const createdIds: string[] = []
      g.runTransaction(
        () => {
          const positions =
            count > 1
              ? findFreeFlowBatchPositions(useCanvasGraphStore.getState().nodes, count, { w: 412, h: 320 }, { cols: Math.min(3, count) })
              : []
          for (let i = 0; i < count; i++) {
            const id = useCanvasGraphStore.getState().addToolNode(toolDef, {
              sourceNodeId: sources[0]?.id || null,
              pos: positions[i],
              label: labels[i] || (count === 1 ? singleLabel : undefined),
              model: resolvedModel,
              prompt: typeof args.prompt === 'string' ? args.prompt : undefined,
              ratio: typeof args.ratio === 'string' ? args.ratio : undefined,
              resolution: typeof args.resolution === 'string' ? args.resolution : undefined,
              durationSec: args.duration_sec != null ? Number(args.duration_sec) : undefined,
              subTool: typeof args.sub_tool === 'string' ? args.sub_tool : undefined,
              openPanel: args.open_panel !== false,
            })
            createdIds.push(id)
            ctx.createdNodeIds.push(id)
            ctx.affectedNodeIds.push(id)

            // 额外 sources 连线
            const curToolNode = useCanvasGraphStore.getState().nodes.find((n) => n.id === id)
            const explicitSlot = args.slot ? normalizeSlotKey(String(args.slot), curToolNode) : undefined
            if (sources.length > 0 && explicitSlot) {
              useCanvasGraphStore.getState().connectEdge(sources[0].id, id, explicitSlot)
            }
            for (let si = 1; si < sources.length; si++) {
              useCanvasGraphStore.getState().connectEdge(sources[si].id, id, explicitSlot)
            }

            // inputs: [{source, slot}]
            if (Array.isArray(args.inputs)) {
              for (const b of args.inputs) {
                const src = resolveNodeRef(b?.source, ctx, { allowCreateFromMaterial: true })
                if (!src) continue
                const sk = b?.slot ? normalizeSlotKey(String(b.slot), curToolNode) : undefined
                useCanvasGraphStore.getState().connectEdge(src.id, id, sk)
              }
            }
          }
        },
        { skipUndo: true },
      )

      useCanvasFlowStore.getState().ensureStickyHandles(useCanvasGraphStore.getState().nodes.map((n) => n.id))
      const lastId = createdIds[createdIds.length - 1]
      if (lastId) f.setFocusNodeId(lastId)
      ctx.cameraFocusIds.push(...createdIds)
      const handles = createdIds.map(handleOf).join(',')
      return {
        ok: true,
        toolResultText: `OK: created ${createdIds.length} ${toolDef.id} node(s) [${handles}]`,
        uiSummary: `新建 ${count > 1 ? `${count} 个` : ''}${toolDef.label} ${handles}`,
      }
    }

    /* 2. 更新单个或多个节点 */
    case 'canvas_update_node': {
      const targets = Array.isArray(args.targets) && args.targets.length
        ? resolveNodeList(args.targets, ctx, (n) => n.type === 'tool')
        : (() => {
            const t = resolveNodeRef(args.target || '$FOCUS', ctx)
            return t ? [t] : []
          })()
      if (!targets.length) {
        return {
          ok: false,
          toolResultText: `ERROR: 未找到目标节点(${String(args.target || args.targets || '$FOCUS')})，请先确认短号`,
          uiSummary: '未找到目标节点',
        }
      }

      ensureUndoOnce(ctx)
      g.runTransaction(
        () => {
          for (const t of targets) {
            if (args.swap_material_id && t.type === 'source') {
              const mNum = Number(String(args.swap_material_id).replace(/^m/i, ''))
              const mat = v.materials.find((m) => m.id === mNum)
              if (mat) useCanvasGraphStore.getState().swapSourceMaterial(t.id, mat)
            }
            if (typeof args.label === 'string' && args.label.trim()) {
              useCanvasGraphStore.getState().updateNode(t.id, { title: args.label.trim() }, { skipUndo: true })
            }
            if (t.type === 'tool' && t.params) {
              if (typeof args.sub_tool === 'string' && isProcessTool(t.toolId)) {
                const sub = resolveProcessSubTool(t.toolId, args.sub_tool)
                if (sub) useCanvasGraphStore.getState().selectProcessSubTool(t.id, sub)
              }
              const patch: Record<string, any> = {}
              const curPrompt = t.params.prompt || ''
              if (typeof args.prompt === 'string') {
                patch.prompt = args.prompt
              } else if (typeof args.prompt_append === 'string' && args.prompt_append.trim()) {
                patch.prompt = curPrompt ? `${curPrompt}，${args.prompt_append.trim()}` : args.prompt_append.trim()
              } else if (typeof args.prompt_replace_from === 'string' && args.prompt_replace_from) {
                patch.prompt = curPrompt.split(args.prompt_replace_from).join(String(args.prompt_replace_to || ''))
              }
              if (typeof args.model === 'string' && args.model.trim()) {
                const rm = resolveFlowModel(args.model, t.toolId, t.kind)?.id
                if (rm) patch.model = rm
              }
              if (typeof args.ratio === 'string' && args.ratio.trim()) patch.ratio = args.ratio.trim()
              if (typeof args.resolution === 'string' && args.resolution.trim()) patch.resolution = args.resolution.trim()
              if (args.duration_sec != null) patch.durationSec = Math.max(4, Math.min(15, Number(args.duration_sec)))
              if (Object.keys(patch).length) {
                useCanvasGraphStore.getState().updateNodeParams(t.id, patch, { skipUndo: true })
              }
              if (args.open_panel === true) {
                const curExp = useCanvasGraphStore.getState().expandedIds
                useCanvasGraphStore.getState().setExpandedIds([...curExp, t.id])
              } else if (args.open_panel === false) {
                useCanvasGraphStore
                  .getState()
                  .setExpandedIds(useCanvasGraphStore.getState().expandedIds.filter((x) => x !== t.id))
              }
            }
            ctx.affectedNodeIds.push(t.id)
          }
        },
        { skipUndo: true },
      )

      const last = targets[targets.length - 1]
      f.setFocusNodeId(last.id)
      ctx.cameraFocusIds.push(...targets.map((x) => x.id))
      return {
        ok: true,
        toolResultText: `OK: updated ${targets.map((x) => handleOf(x.id)).join(',')}`,
        uiSummary: `更新 ${targets.map((x) => handleOf(x.id)).join('、')}`,
      }
    }

    /* 3. 声明式连线与槽位重组 */
    case 'canvas_rewire_input': {
      const target = resolveNodeRef(args.target || '$FOCUS', ctx)
      if (!target || target.type !== 'tool') {
        return { ok: false, toolResultText: 'ERROR: target 必须是已存在的工具节点', uiSummary: '目标非工具节点' }
      }
      const action = String(args.action || 'add')
      ensureUndoOnce(ctx)

      if (action === 'clear_all') {
        g.clearIncomingEdges(target.id)
        ctx.affectedNodeIds.push(target.id)
        return { ok: true, toolResultText: `OK: cleared all inputs of ${handleOf(target.id)}`, uiSummary: `清空 ${handleOf(target.id)} 连线` }
      }

      if (action === 'remove') {
        const oldNode = resolveNodeRef(args.from_old, ctx)
        if (!oldNode) return { ok: false, toolResultText: 'ERROR: 未找到要断开的 from_old 节点', uiSummary: '未找到原上游' }
        const edge = useCanvasGraphStore.getState().edges.find((e) => e.from === oldNode.id && e.to === target.id)
        if (edge) g.deleteEdge(edge.id)
        ctx.affectedNodeIds.push(target.id)
        return { ok: true, toolResultText: `OK: disconnected ${handleOf(oldNode.id)} -> ${handleOf(target.id)}`, uiSummary: `断开 ${handleOf(oldNode.id)}` }
      }

      const bindingsToApply: Array<{ source: FlowCanvasNode; slot?: string }> = []
      if (Array.isArray(args.bindings)) {
        for (const b of args.bindings) {
          const s = resolveNodeRef(b?.source, ctx, { allowCreateFromMaterial: true })
          if (s) bindingsToApply.push({ source: s, slot: b?.slot ? normalizeSlotKey(String(b.slot), target) : undefined })
        }
      } else if (Array.isArray(args.from_news)) {
        const sk = args.slot ? normalizeSlotKey(String(args.slot), target) : undefined
        for (const fn of args.from_news) {
          const s = resolveNodeRef(fn, ctx, { allowCreateFromMaterial: true })
          if (s) bindingsToApply.push({ source: s, slot: sk })
        }
      } else if (args.from_new) {
        const s = resolveNodeRef(args.from_new, ctx, { allowCreateFromMaterial: true })
        const sk = args.slot ? normalizeSlotKey(String(args.slot), target) : undefined
        if (s) bindingsToApply.push({ source: s, slot: sk })
      }

      if (!bindingsToApply.length) {
        const validSlots = getToolInputParams(target).map((p) => `${p.key}(${p.modality})`).join(',')
        return {
          ok: false,
          toolResultText: `ERROR: 缺少有效上游节点；${handleOf(target.id)} 可用槽位=[${validSlots}]`,
          uiSummary: '缺少有效上游',
        }
      }

      if (action === 'replace') {
        const oldNode = args.from_old ? resolveNodeRef(args.from_old, ctx) : null
        if (oldNode) {
          const oldEdge = useCanvasGraphStore.getState().edges.find((e) => e.from === oldNode.id && e.to === target.id)
          if (oldEdge) g.deleteEdge(oldEdge.id)
        } else if (!args.slot) {
          g.clearIncomingEdges(target.id)
        }
      }

      const failedMsgs: string[] = []
      for (const item of bindingsToApply) {
        const validParams = getToolInputParams(target)
        if (item.slot) {
          const p = validParams.find((x) => x.key === item.slot)
          if (!p || !nodeMatchesModality(item.source, p.modality)) {
            failedMsgs.push(
              `${handleOf(item.source.id)}(${item.source.kind}) 不兼容槽位 ${item.slot}；可用槽位=[${validParams.map((x) => `${x.key}:${x.modality}`).join(',')}]`,
            )
            continue
          }
        }
        useCanvasGraphStore.getState().connectEdge(item.source.id, target.id, item.slot)
      }

      if (failedMsgs.length) {
        return { ok: false, toolResultText: `ERROR: ${failedMsgs.join('; ')}`, uiSummary: '槽位不兼容' }
      }
      g.setInputPanelOpen(target.id, true)
      f.setFocusNodeId(target.id)
      ctx.affectedNodeIds.push(target.id)
      ctx.cameraFocusIds.push(target.id, ...bindingsToApply.map((x) => x.source.id))
      return {
        ok: true,
        toolResultText: `OK: wired ${bindingsToApply.map((x) => `${handleOf(x.source.id)}${x.slot ? `->${x.slot}` : ''}`).join(',')} into ${handleOf(target.id)}`,
        uiSummary: `已接入 ${handleOf(target.id)}`,
      }
    }

    /* 4. 拉取正式素材上画布 */
    case 'canvas_add_material_node': {
      const matId = Number(String(args.material_id || '').replace(/^m/i, ''))
      const mat = v.materials.find((m) => m.id === matId)
      if (!mat) {
        return { ok: false, toolResultText: `ERROR: 正式素材 m${matId} 不存在`, uiSummary: '未找到正式素材' }
      }
      ensureUndoOnce(ctx)
      const id = g.addSourceFromMaterial(mat)
      ctx.createdNodeIds.push(id)
      ctx.affectedNodeIds.push(id)
      if (args.connect_to) {
        const dst = resolveNodeRef(args.connect_to, ctx)
        if (dst && dst.type === 'tool') {
          const sk = args.slot ? normalizeSlotKey(String(args.slot), dst) : undefined
          g.connectEdge(id, dst.id, sk)
        }
      }
      f.setFocusNodeId(id)
      ctx.cameraFocusIds.push(id)
      return { ok: true, toolResultText: `OK: added material ${handleOf(id)}「${mat.title}」`, uiSummary: `拉入素材「${mat.title}」` }
    }

    /* 5. 复制分支节点 */
    case 'canvas_duplicate_node': {
      const target = resolveNodeRef(args.target || '$FOCUS', ctx)
      if (!target) return { ok: false, toolResultText: 'ERROR: 未找到复制源节点', uiSummary: '未找到源节点' }
      ensureUndoOnce(ctx)
      const newId = g.duplicateNode(target.id, args.with_incoming_edges !== false)
      if (!newId) return { ok: false, toolResultText: 'ERROR: 复制失败', uiSummary: '复制失败' }
      if (typeof args.label === 'string' && args.label.trim()) {
        g.updateNode(newId, { title: args.label.trim() }, { skipUndo: true })
      }
      const patch: Record<string, any> = {}
      if (typeof args.prompt === 'string') patch.prompt = args.prompt
      if (typeof args.ratio === 'string') patch.ratio = args.ratio
      if (typeof args.resolution === 'string') patch.resolution = args.resolution
      if (args.duration_sec != null) patch.durationSec = Number(args.duration_sec)
      if (typeof args.model === 'string') {
        const rm = resolveFlowModel(args.model, target.toolId, target.kind)?.id
        if (rm) patch.model = rm
      }
      if (Object.keys(patch).length) g.updateNodeParams(newId, patch, { skipUndo: true })
      ctx.createdNodeIds.push(newId)
      ctx.affectedNodeIds.push(newId)
      f.setFocusNodeId(newId)
      ctx.cameraFocusIds.push(newId)
      return { ok: true, toolResultText: `OK: duplicated ${handleOf(target.id)} -> ${handleOf(newId)}`, uiSummary: `创建副本 ${handleOf(newId)}` }
    }

    /* 6. 分组管理 */
    case 'canvas_group_manage': {
      const action = String(args.action || 'create')
      ensureUndoOnce(ctx)
      if (action === 'create') {
        const members = resolveNodeList(args.node_ids, ctx)
        if (!members.length) return { ok: false, toolResultText: 'ERROR: 未找到要编组的节点', uiSummary: '未找到节点' }
        const gid = g.createGroup(members.map((n) => n.id), typeof args.label === 'string' ? args.label : undefined, { skipUndo: true })
        if (args.auto_fit !== false) ctx.cameraFocusIds.push(...members.map((n) => n.id))
        return { ok: true, toolResultText: `OK: created group ${gid || ''} (${members.length} nodes)`, uiSummary: `编组 ${members.length} 个节点` }
      }
      const grpRef = String(args.group || '')
      const grpIdxMatch = grpRef.match(/^g(\d+)$/i)
      const grp = grpIdxMatch
        ? g.groups[Number(grpIdxMatch[1]) - 1]
        : g.groups.find((x) => x.id === grpRef || x.label === grpRef)
      if (!grp) return { ok: false, toolResultText: `ERROR: 未找到分组 ${grpRef}`, uiSummary: '未找到分组' }
      if (action === 'ungroup') {
        g.ungroup(grp.id)
        return { ok: true, toolResultText: `OK: ungrouped ${grp.label}`, uiSummary: `解散分组「${grp.label}」` }
      }
      if (typeof args.label === 'string' && args.label.trim()) g.renameGroup(grp.id, args.label.trim())
      if (typeof args.collapsed === 'boolean') {
        const curCol = Boolean(g.collapsedGroups[grp.id])
        if (curCol !== args.collapsed) g.toggleGroupCollapse(grp.id)
      }
      return { ok: true, toolResultText: `OK: updated group ${grp.label}`, uiSummary: `更新分组「${grp.label}」` }
    }

    /* 7. 打开工具面板或剪辑台 */
    case 'canvas_open_tool': {
      const toolId = String(args.tool_id || 'image.process')
      if (toolId === 'edit.timeline') {
        ui.setTimelineOpen(true)
        return { ok: true, toolResultText: 'OK: opened timeline drawer', uiSummary: '展开暗房剪辑台' }
      }
      const existing = args.target ? resolveNodeRef(args.target, ctx) : null
      if (existing && existing.type === 'tool') {
        g.setExpandedIds([...g.expandedIds, existing.id])
        f.setFocusNodeId(existing.id)
        ctx.cameraFocusIds.push(existing.id)
        return { ok: true, toolResultText: `OK: opened panel for ${handleOf(existing.id)}`, uiSummary: `展开 ${handleOf(existing.id)}` }
      }
      return executeFlowCanvasToolCall(
        {
          id: call.id,
          name: 'canvas_create_tool_node',
          arguments: {
            tool_id: toolId,
            sub_tool: args.sub_tool,
            source: args.source,
            label: args.label,
            open_panel: true,
          },
        },
        ctx,
      )
    }

    /* 8. 篇章 1：本地零积分灵感图墙（可实跑，运行时自动物化 fileRef） */
    case 'canvas_inspiration_board': {
      const action = String(args.action || 'show')
      ensureUndoOnce(ctx)
      if (action === 'clear') {
        const removed = g.clearInspirationNodes([])
        f.setActiveInspiration([], null)
        return { ok: true, toolResultText: `OK: cleared ${removed.length} inspiration cards`, uiSummary: `清空 ${removed.length} 张灵感图` }
      }

      const keepNodes = resolveNodeList(args.keep_refs, ctx)
      const keepIds = keepNodes.map((n) => n.id)
      const keepUrls = new Set(keepNodes.map((n) => n.outputUrl || ''))
      const baseCount = Math.max(2, Math.min(8, Number(args.count) || 4))
      const addCount = Math.max(0, Math.min(4, Number(args.add_count) || 0))
      const theme = typeof args.theme === 'string' ? args.theme : ''

      if (action === 'refresh') {
        g.clearInspirationNodes(keepIds)
      }

      const existingUrls = new Set(useCanvasGraphStore.getState().nodes.map((n) => n.outputUrl || ''))
      const needCount =
        action === 'add_more'
          ? Math.max(1, addCount || Number(args.count) || 2)
          : action === 'refresh'
            ? Math.max(1, baseCount - keepIds.length + addCount)
            : baseCount

      const excludeUrlSet = new Set([...keepUrls, ...existingUrls])
      const excludeIds = LOCAL_INSPIRATION_CATALOG.filter((c) => excludeUrlSet.has(c.url)).map((c) => c.id)
      const picks = pickInspirationCards({ theme, count: needCount, excludeIds })
      const finalPicks = picks.length
        ? picks
        : LOCAL_INSPIRATION_CATALOG.slice(0, needCount)

      const batchId = `insp_${Date.now()}`
      const positions = findFreeFlowBatchPositions(
        useCanvasGraphStore.getState().nodes,
        finalPicks.length,
        { w: 340, h: 192 },
        { cols: Math.min(3, finalPicks.length) },
      )
      const newIds: string[] = []
      g.runTransaction(
        () => {
          finalPicks.forEach((c, idx) => {
            const id = useCanvasGraphStore.getState().addInspirationNode(
              {
                title: c.title,
                url: c.url,
                styleTag: c.styleTag,
                promptHint: c.promptHint,
                batchId,
              },
              positions[idx],
            )
            newIds.push(id)
            ctx.createdNodeIds.push(id)
          })
          if (newIds.length >= 2) {
            useCanvasGraphStore.getState().createGroup(newIds, theme ? `灵感 · ${theme}` : '灵感参考', {
              skipUndo: true,
              draft: true,
              agentMeta: { batchId, hint: 'inspiration' },
            })
          }
        },
        { skipUndo: true },
      )
      const allInsp = [...keepIds, ...newIds]
      f.setActiveInspiration(allInsp, null)
      ctx.cameraFocusIds.push(...allInsp)
      return {
        ok: true,
        toolResultText: `OK: inspiration board ${action} (${newIds.length} shown, keep=${keepIds.length})`,
        uiSummary: action === 'refresh' ? `保留 ${keepIds.length} 张并换新 ${newIds.length} 张灵感图` : `铺开 ${newIds.length} 张灵感图`,
      }
    }

    /* 9. 跨画布搜索与批量替换对比 */
    case 'canvas_batch_search_replace': {
      const action = String(args.action || 'find')
      const query = String(args.query || '').trim().toLowerCase()
      const explicitTargets = Array.isArray(args.target_ids) ? resolveNodeList(args.target_ids, ctx) : []
      const hits = explicitTargets.length
        ? explicitTargets
        : g.nodes.filter((n) => {
            if (n.draft && n.agentMeta?.hint === 'compare') return false
            if (!query) return true
            return (
              n.title.toLowerCase().includes(query) ||
              (n.params?.prompt || '').toLowerCase().includes(query) ||
              (n.inspirationStyleTag || '').toLowerCase().includes(query)
            )
          })
      if (!hits.length) {
        return { ok: false, toolResultText: `ERROR: 未找到匹配「${query}」的画布节点`, uiSummary: `未找到「${query}」` }
      }
      const chosen = args.first_only ? [hits[0]] : hits
      if (action === 'find') {
        g.setSelectedIds(chosen.map((n) => n.id))
        f.setFocusNodeId(chosen[0].id)
        f.setSearchHighlightIds(chosen.map((n) => n.id))
        window.setTimeout(() => useCanvasFlowStore.getState().setSearchHighlightIds([]), 4500)
        ctx.cameraFocusIds.push(...chosen.map((n) => n.id))
        return {
          ok: true,
          toolResultText: `OK: found ${chosen.map((n) => handleOf(n.id)).join(',')}`,
          uiSummary: `定位到 ${chosen.map((n) => handleOf(n.id)).join('、')}`,
        }
      }

      // batch_update_compare：留存左侧旧版对照分支 + 批量更新提示词
      ensureUndoOnce(ctx)
      if (args.keep_old_compare !== false) {
        g.createOldBranchSnapshot(chosen.map((n) => n.id), '旧版')
      }
      for (const n of chosen) {
        if (n.type !== 'tool' || !n.params) continue
        let nextP = n.params.prompt || ''
        if (typeof args.prompt === 'string') nextP = args.prompt
        else if (typeof args.prompt_replace_from === 'string' && args.prompt_replace_from) {
          nextP = nextP.split(args.prompt_replace_from).join(String(args.prompt_replace_to || ''))
        } else if (typeof args.prompt_append === 'string') {
          nextP = nextP ? `${nextP}，${args.prompt_append}` : args.prompt_append
        }
        g.updateNodeParams(n.id, { prompt: nextP }, { skipUndo: true })
        ctx.affectedNodeIds.push(n.id)
      }
      ctx.cameraFocusIds.push(...chosen.map((n) => n.id))
      return {
        ok: true,
        toolResultText: `OK: batch updated ${chosen.length} nodes with old branch compare`,
        uiSummary: `批量改写 ${chosen.length} 个分镜并保留旧版对照`,
      }
    }

    /* 10. 选中 / 预聚焦 */
    case 'canvas_select_nodes': {
      const mode = String(args.mode || 'replace')
      if (mode === 'clear') {
        g.setSelectedIds([])
        return { ok: true, toolResultText: 'OK: cleared selection', uiSummary: '取消选中' }
      }
      const list = resolveNodeList(args.node_ids, ctx)
      if (!list.length) {
        return { ok: false, toolResultText: 'ERROR: 未找到要选中的节点', uiSummary: '未找到节点' }
      }
      const ids = list.map((n) => n.id)
      const next = mode === 'add' ? Array.from(new Set([...g.selectedIds, ...ids])) : ids
      g.setSelectedIds(next)
      f.setFocusNodeId(ids[0])
      ctx.cameraFocusIds.push(...ids)
      return { ok: true, toolResultText: `OK: selected ${ids.map(handleOf).join(',')}`, uiSummary: `选中 ${ids.map(handleOf).join('、')}` }
    }

    /* 11. 视口镜头与自动排版 */
    case 'canvas_fit_viewport': {
      const mode = String(args.mode || 'fit_all')
      if (mode === 'auto_layout') {
        ensureUndoOnce(ctx)
        const cnt = g.autoLayout({ skipUndo: true })
        return { ok: true, toolResultText: `OK: auto-layout ${cnt} nodes`, uiSummary: `整理 ${cnt} 个节点排版` }
      }
      if (mode === 'fit_all') {
        ctx.requestFitAll = true
        return { ok: true, toolResultText: 'OK: fit all', uiSummary: '适配全览视图' }
      }
      if (mode === 'zoom_in' || mode === 'zoom_out' || mode === 'reset_zoom') {
        g.requestCamera({ kind: mode })
        return { ok: true, toolResultText: `OK: ${mode}`, uiSummary: mode === 'zoom_in' ? '放大画布' : mode === 'zoom_out' ? '缩小画布' : '重置缩放' }
      }
      const list = resolveNodeList(args.target_ids, ctx)
      if (list.length) {
        ctx.cameraFocusIds.push(...list.map((n) => n.id))
        f.setFocusNodeId(list[0].id)
      } else {
        ctx.requestFitAll = true
      }
      return { ok: true, toolResultText: 'OK: focused viewport', uiSummary: '聚焦目标节点' }
    }

    /* 12. 只读节点详情观察（触发 ReAct 续接） */
    case 'canvas_inspect_nodes': {
      const targets =
        Array.isArray(args.node_ids) && args.node_ids.length
          ? resolveNodeList(args.node_ids, ctx)
          : g.nodes.slice(0, 16)
      const detail = formatNodeDetailsForReAct(targets)
      ctx.inspectPayload = detail
      return {
        ok: true,
        needsReActInspect: true,
        toolResultText: detail || '画布为空',
        uiSummary: `查看 ${targets.length} 个节点详情`,
      }
    }

    /* 13. 撤销 / 重做 */
    case 'canvas_undo_redo': {
      const action = String(args.action || 'undo')
      const steps = Math.max(1, Math.min(5, Number(args.steps) || 1))
      for (let i = 0; i < steps; i++) {
        if (action === 'redo') g.redo()
        else g.undo()
      }
      return { ok: true, toolResultText: `OK: ${action} x${steps}`, uiSummary: action === 'redo' ? `重做 ${steps} 步` : `撤销 ${steps} 步` }
    }

    /* 14. 预备运行（代码级安全闸门：绝不未经确认直接扣费） */
    case 'canvas_prepare_run': {
      const targets = resolveNodeList(args.node_ids, ctx, (n) => n.type === 'tool')
      const runnable = targets.filter((n) => n.type === 'tool')
      if (!runnable.length) {
        return { ok: false, toolResultText: 'ERROR: 未找到可运行的工具节点', uiSummary: '无可运行节点' }
      }
      const ids = runnable.map((n) => n.id)
      f.setReadyRunIds(ids)
      f.setStatus('confirming')
      f.setPendingConfirm({
        kind: 'run',
        nodeIds: ids,
        message: `准备并行运行 ${ids.length} 个生成节点（${ids.map(handleOf).join('、')}）`,
        confirmLabel: `确认运行 (${ids.length})`,
        onConfirm: () => {
          void useCanvasGraphStore.getState().runNodesBatch(ids)
        },
      })
      ctx.cameraFocusIds.push(...ids)
      return {
        ok: true,
        toolResultText: `OK: waiting user confirmation to run ${ids.map(handleOf).join(',')}`,
        uiSummary: `待确认运行 ${ids.length} 个节点`,
      }
    }

    /* 15. 删除节点（草稿态全部直删免确认 + 可 Undo；包含普通工作节点则保留安全确认闸门） */
    case 'canvas_delete_nodes': {
      const targets = resolveNodeList(args.node_ids, ctx)
      if (!targets.length) {
        return { ok: false, toolResultText: 'ERROR: 未找到要删除的节点', uiSummary: '未找到节点' }
      }
      const ids = targets.map((n) => n.id)
      const allDraft = targets.every((n) => Boolean(n.draft))
      if (allDraft) {
        g.deleteNodes(ids)
        return {
          ok: true,
          toolResultText: `OK: dismissed ${ids.length} draft node(s)`,
          uiSummary: `已清场 ${ids.length} 个草稿节点`,
        }
      }
      f.setDangerPreviewIds(ids)
      f.setStatus('confirming')
      f.setPendingConfirm({
        kind: 'delete',
        nodeIds: ids,
        message: `确认从画布删除 ${ids.length} 个节点（${ids.map(handleOf).join('、')}）？`,
        confirmLabel: `确认删除 (${ids.length})`,
        onConfirm: () => {
          useCanvasGraphStore.getState().deleteNodes(ids)
        },
      })
      ctx.cameraFocusIds.push(...ids)
      return {
        ok: true,
        toolResultText: `OK: waiting user confirmation to delete ${ids.length} node(s)`,
        uiSummary: `待确认删除 ${ids.length} 个节点`,
      }
    }

    /* 16. 字幕反问澄清（支持画布视觉色卡/选项小卡！） */
    case 'flow_clarify': {
      const question = String(args.question || '请补充说明你想调整的目标')
      const cands = resolveNodeList(args.candidate_node_ids, ctx)
      const badges: Record<string, number> = {}
      cands.slice(0, 5).forEach((n, idx) => {
        badges[n.id] = idx + 1
      })
      f.setCandidateBadges(badges)
      f.setAgentReply(question)
      f.setStatus('clarifying')

      if (Array.isArray(args.visual_swatches) && args.visual_swatches.length > 0) {
        const swatches: FlowVisualSwatch[] = args.visual_swatches.slice(0, 4).map((sw: any, i: number) => ({
          index: i + 1,
          label: String(sw?.label || `选项 ${i + 1}`),
          colorHex: typeof sw?.color_hex === 'string' ? sw.color_hex : undefined,
        }))
        f.setClarifySwatches({
          question,
          anchorNodeId: f.focusNodeId || g.selectedIds[0] || null,
          swatches,
          createdAt: Date.now(),
        })
      }
      return { ok: true, toolResultText: `OK: clarifying "${question}"`, uiSummary: question }
    }

    /* 17. 工具箱按需 VLM 识图（仅用户显式询问图片风格/画面时） */
    case 'toolbox_analyze_image_style': {
      const target = resolveNodeRef(args.target || '$FOCUS', ctx)
      if (!target) return { ok: false, toolResultText: 'ERROR: 未找到图片节点', uiSummary: '未找到图片' }
      let fileRef = target.outputFileRef || ''
      if (!fileRef && target.outputUrl && target.outputUrl.startsWith('/')) {
        const mat = await v.materializeLocalAssetUrl(target.outputUrl)
        if (mat) {
          fileRef = mat.fileRef
          g.updateNode(target.id, { outputFileRef: mat.fileRef }, { skipUndo: true })
        }
      }
      if (!fileRef) return { ok: false, toolResultText: 'ERROR: 该节点尚无可供分析的图片文件', uiSummary: '无图片文件' }
      try {
        const res = await api<{ answer: string }>(`/api/flow/projects/${ctx.projectId}/analyze-image`, {
          method: 'POST',
          body: JSON.stringify({ fileRef, question: String(args.question || '分析画面构图、色调与风格') }),
        })
        const ans = res?.answer || '已完成风格分析'
        f.setAgentReply(ans)
        return { ok: true, toolResultText: `OK: ${ans}`, uiSummary: ans.slice(0, 36) }
      } catch (e: any) {
        return { ok: false, toolResultText: `ERROR: 识图失败 ${e?.message || ''}`, uiSummary: '识图失败' }
      }
    }

    /* 18. 篇章 2：全局语义检索定位（画布节点 + 项目正式素材 Vault） */
    case 'canvas_search_nodes': {
      const query = String(args.query || '').trim().toLowerCase()
      const mod = String(args.modality || 'ALL').toUpperCase()
      const firstOnly = Boolean(args.first_only)
      const pullFromVault = args.pull_from_vault !== false

      const matchNode = (n: FlowCanvasNode) => {
        if (n.draft && n.agentMeta?.hint === 'compare') return false
        if (mod !== 'ALL' && n.kind !== mod) return false
        if (!query) return true
        return (
          n.title.toLowerCase().includes(query) ||
          (n.params?.prompt || '').toLowerCase().includes(query) ||
          (n.excerpt || '').toLowerCase().includes(query) ||
          (n.inspirationStyleTag || '').toLowerCase().includes(query)
        )
      }

      let hits = g.nodes.filter(matchNode)
      if (!hits.length && pullFromVault && query) {
        const vaultHits = v.materials.filter((m) => m.title.toLowerCase().includes(query))
        if (vaultHits.length) {
          ensureUndoOnce(ctx)
          const toPull = firstOnly ? [vaultHits[0]] : vaultHits.slice(0, 4)
          const pulledIds = toPull.map((m) => g.addSourceFromMaterial(m))
          ctx.createdNodeIds.push(...pulledIds)
          hits = useCanvasGraphStore.getState().nodes.filter((n) => pulledIds.includes(n.id))
        }
      }

      if (!hits.length) {
        return { ok: false, toolResultText: `ERROR: 未在画布或正式素材库找到匹配「${query}」的内容`, uiSummary: `未找到「${query}」` }
      }
      const chosen = firstOnly ? [hits[0]] : hits
      const ids = chosen.map((n) => n.id)
      g.setSelectedIds(ids)
      f.setFocusNodeId(ids[0])
      f.setSearchHighlightIds(ids)
      window.setTimeout(() => useCanvasFlowStore.getState().setSearchHighlightIds([]), 4500)
      ctx.cameraFocusIds.push(...ids)
      return {
        ok: true,
        toolResultText: `OK: located ${ids.map(handleOf).join(',')} (${chosen.map((n) => n.title).join(',')})`,
        uiSummary: `已定位 ${chosen[0].title}${chosen.length > 1 ? ` 等 ${chosen.length} 项` : ''}`,
      }
    }

    /* 19. 篇章 2：新旧版本对比分支管理 */
    case 'canvas_branch_compare': {
      const action = String(args.action || 'snapshot_old')
      if (action === 'swap_branch') {
        const ok = g.swapCompareBranch()
        return { ok, toolResultText: ok ? 'OK: swapped compare branch' : 'ERROR: 当前没有可切换的对比分支', uiSummary: ok ? '已切换新旧分支' : '无对比分支' }
      }
      if (action === 'sync_play') {
        g.triggerGroupSyncPlay()
        return { ok: true, toolResultText: 'OK: sync replay branch videos', uiSummary: '同步重播对比分镜' }
      }
      if (action === 'clear') {
        g.clearCompareBranch()
        return { ok: true, toolResultText: 'OK: cleared compare branch', uiSummary: '清理旧版对比分支' }
      }
      const list = resolveNodeList(args.node_ids, ctx)
      const targets = list.length ? list : g.nodes.filter((n) => g.selectedIds.includes(n.id))
      if (!targets.length) {
        return { ok: false, toolResultText: 'ERROR: 请指定要留存旧版对照的节点', uiSummary: '未指定对照节点' }
      }
      ensureUndoOnce(ctx)
      const br = g.createOldBranchSnapshot(
        targets.map((n) => n.id),
        typeof args.branch_label === 'string' ? args.branch_label : '旧版',
      )
      return {
        ok: Boolean(br),
        toolResultText: br ? `OK: created old branch snapshot (${targets.length} nodes)` : 'ERROR: 创建对比分支失败',
        uiSummary: `已整理 ${targets.length} 个旧版分镜对照`,
      }
    }

    /* 20. 篇章 3：视频播控、时间轴打点、全屏预览与摄像头录制 */
    case 'canvas_media_control': {
      const action = String(args.action || 'play')
      if (action === 'exit_hero_preview') {
        ui.openHeroPreview(null)
        return { ok: true, toolResultText: 'OK: exited hero preview', uiSummary: '返回画布工作流' }
      }
      const target = resolveNodeRef(args.target || '$FOCUS', ctx)
      if (action === 'open_webcam') {
        ui.openWebcamCapture(target?.id || null)
        return { ok: true, toolResultText: 'OK: opened webcam performance capture', uiSummary: '打开摄像头动作录制' }
      }
      if (!target) {
        return { ok: false, toolResultText: 'ERROR: 请先指定或选中一个媒体节点', uiSummary: '未找到媒体节点' }
      }
      if (action === 'hero_preview') {
        ui.openHeroPreview(target.id)
        return { ok: true, toolResultText: `OK: opened hero preview for ${handleOf(target.id)}`, uiSummary: `全屏预览 ${target.title}` }
      }
      const vEl = getNodeVideoEl(target.id)
      if (action === 'play') {
        if (vEl) void vEl.play().catch(() => {})
        return { ok: true, toolResultText: `OK: playing ${handleOf(target.id)}`, uiSummary: `播放 ${target.title}` }
      }
      if (action === 'pause') {
        if (vEl) vEl.pause()
        return { ok: true, toolResultText: `OK: paused ${handleOf(target.id)}`, uiSummary: `暂停 ${target.title}` }
      }
      if (action === 'clear_marks') {
        g.setNodeVideoMark(target.id, 'clear')
        return { ok: true, toolResultText: `OK: cleared marks on ${handleOf(target.id)}`, uiSummary: '清除时间轴标记' }
      }
      const sec = args.time_sec != null ? Number(args.time_sec) : Number((vEl?.currentTime ?? 0).toFixed(2))
      g.setNodeVideoMark(target.id, action === 'mark_out' ? 'out' : 'in', sec)
      return {
        ok: true,
        toolResultText: `OK: ${action} at ${sec.toFixed(1)}s on ${handleOf(target.id)}`,
        uiSummary: `${action === 'mark_out' ? '标记出点' : '标记入点'} ${sec.toFixed(1)}s`,
      }
    }

    default:
      return { ok: false, toolResultText: `ERROR: 未支持的工具 ${call.name}`, uiSummary: `未知工具 ${call.name}` }
  }
}

export function finalizeFlowExec(ctx: FlowExecContext) {
  const g = useCanvasGraphStore.getState()
  if (ctx.requestFitAll) {
    g.requestCamera({ kind: 'fit_all' })
  } else if (ctx.cameraFocusIds.length > 0) {
    g.requestCamera({ kind: 'focus', nodeIds: Array.from(new Set(ctx.cameraFocusIds)) })
  }
}
