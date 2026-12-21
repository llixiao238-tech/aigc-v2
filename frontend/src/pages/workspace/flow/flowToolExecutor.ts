import { findToolById, getProcessSubTools } from '../atomicTools'
import { getToolInputParams, nodeMatchesModality, resolveInputBindings } from '../toolInputs'
import type { WorkflowNode, WorkspaceNode } from '../types'
import { estimateNodeBox, findFreeBatchPositions, findFreeNodePosition, useWorkflowStore } from '../workflowStore'
import { useWorkspaceStore } from '../workspaceStore'
import { pickInspirationCards } from './flowInspirationCatalog'
import { buildModelParamPatch, listActiveModelsSummary, resolveFlowModel } from './flowModelResolver'
import { normalizeSlotKey, SLOT_ZH_LABEL, syncPromptRefOnRewire } from './flowSlotUtils'
import type {
  FlowCameraIntent,
  FlowCanvasCallbacks,
  FlowExecutedToolCallRecord,
  FlowToolCall,
} from './flowTypes'
import { useFlowVoiceStore } from './flowVoiceStore'

export interface FlowFailedStep {
  id: string
  tool: string
  args: Record<string, any>
  reason: string
}

export interface ExecuteResult {
  reply: string
  appliedTools: string[]
  executedToolCalls: FlowExecutedToolCallRecord[]
  failedSteps: FlowFailedStep[]
  diffSummary: string
  canvasExecMs: number
  clarifying?: boolean
  confirming?: boolean
  createdNodeIds: string[]
  affectedNodeIds: string[]
  lastCreatedNodeId: string | null
  lastCreatedToolId?: string
  lastCreatedTitle?: string
  focusNodeId?: string | null
  undoStackLenAfter?: number
  inspectedNodes?: boolean
  hasMutatedCanvas?: boolean
}

export interface FlowStreamExecContext {
  t0: number
  handleMap: Record<string, string>
  groupHandleMap: Record<string, string>
  idToHandle: Map<string, string>
  lastCreatedNodeId: string | null
  lastCreatedToolId?: string
  lastCreatedTitle?: string
  focusNodeId: string | null
  createdNodeIds: string[]
  affectedNodeIds: string[]
  appliedTools: string[]
  executedToolCalls: FlowExecutedToolCallRecord[]
  failedSteps: FlowFailedStep[]
  autoFocusIds: string[]
  cameraIntent: FlowCameraIntent
  reply: string
  clarifying: boolean
  confirming: boolean
  inspectedNodes: boolean
  undoPushed: boolean
  mergeWithDraftUndo: boolean
  activeDraftNodeId: string | null
  hasMutatedCanvas: boolean
  undoStackLenAfter?: number
}

const VALID_TOOL_IDS = new Set([
  'image.generate',
  'image.process',
  'video.generate',
  'video.process',
  'audio.tts',
  'audio.music',
  'audio.sfx',
  'audio.process',
  'edit.timeline',
])

const MUTATING_TOOLS = new Set([
  'canvas_rewire_input',
  'canvas_create_tool_node',
  'canvas_update_node',
  'canvas_add_material_node',
  'canvas_duplicate_node',
  'canvas_group_manage',
  'canvas_open_tool',
  'canvas_inspiration_board',
  'canvas_batch_search_replace',
  // legacy aliases
  'canvas_group_nodes',
  'canvas_update_group',
  'canvas_ungroup',
  'canvas_connect_nodes',
  'canvas_disconnect_nodes',
  'canvas_update_node_params',
])

const CN_ORDINAL: Record<string, number> = {
  一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8,
}

const TOOL_ALIASES: Record<string, { id: string; sub?: string }> = {
  image_gen: { id: 'image.generate' },
  text_to_image: { id: 'image.generate' },
  video_gen: { id: 'video.generate' },
  text_to_video: { id: 'video.generate' },
  upscale_image: { id: 'image.process', sub: 'upscale' },
  image_upscale: { id: 'image.process', sub: 'upscale' },
  image_super_resolution: { id: 'image.process', sub: 'upscale' },
  image_edit: { id: 'image.process', sub: 'edit' },
  outpaint: { id: 'image.process', sub: 'outpaint' },
  image_outpaint: { id: 'image.process', sub: 'outpaint' },
  crop: { id: 'image.process', sub: 'crop' },
  image_crop: { id: 'image.process', sub: 'crop' },
  color_grade: { id: 'image.process', sub: 'color_grade' },
  relight: { id: 'image.process', sub: 'relight' },
  video_upscale: { id: 'video.process', sub: 'enhance' },
  video_enhance: { id: 'video.process', sub: 'enhance' },
  video_edit: { id: 'video.process', sub: 'edit' },
  lipsync: { id: 'video.process', sub: 'lipsync' },
  character_drive: { id: 'video.process', sub: 'character_drive' },
  video_crop: { id: 'video.process', sub: 'crop' },
  tts: { id: 'audio.tts' },
  music: { id: 'audio.music' },
  sfx: { id: 'audio.sfx' },
  timeline: { id: 'edit.timeline' },
}

const CAMERA_PRIORITY: Record<FlowCameraIntent, number> = {
  none: 0,
  param_patch: 1,
  wire: 2,
  create: 3,
  group: 4,
  inspiration: 5,
  compare: 5,
  preview_focus: 4,
  fit_all: 6,
}

function setCameraIntent(ctx: FlowStreamExecContext, intent: FlowCameraIntent, ids?: string[]) {
  if (ids && ids.length) {
    ctx.autoFocusIds = Array.from(new Set([...ctx.autoFocusIds, ...ids]))
  }
  if (CAMERA_PRIORITY[intent] >= CAMERA_PRIORITY[ctx.cameraIntent]) {
    ctx.cameraIntent = intent
  }
}

export function createStreamExecContext(opts?: {
  activeDraftNodeId?: string | null
  mergeWithDraftUndo?: boolean
  undoPushed?: boolean
  handleMap?: Record<string, string>
  groupHandleMap?: Record<string, string>
}): FlowStreamExecContext {
  const handleMap = { ...(opts?.handleMap || {}) }
  const idToHandle = new Map<string, string>()
  for (const [h, id] of Object.entries(handleMap)) {
    idToHandle.set(id, h)
  }
  const focus = useFlowVoiceStore.getState().focusNodeId
  return {
    t0: performance.now(),
    handleMap,
    groupHandleMap: { ...(opts?.groupHandleMap || {}) },
    idToHandle,
    lastCreatedNodeId: null,
    focusNodeId: focus,
    createdNodeIds: [],
    affectedNodeIds: [],
    appliedTools: [],
    executedToolCalls: [],
    failedSteps: [],
    autoFocusIds: [],
    cameraIntent: 'none',
    reply: '',
    clarifying: false,
    confirming: false,
    inspectedNodes: false,
    undoPushed: Boolean(opts?.undoPushed),
    mergeWithDraftUndo: Boolean(opts?.mergeWithDraftUndo),
    activeDraftNodeId: opts?.activeDraftNodeId ?? null,
    hasMutatedCanvas: false,
  }
}

/** 容错解析句柄列表（支持数组、JSON 字符串数组、逗号/顿号分隔字符串、单值） */
function normalizeHandleList(raw: unknown): string[] {
  if (raw == null) return []
  if (Array.isArray(raw)) {
    return raw.map((x) => String(x ?? '').trim()).filter(Boolean)
  }
  if (typeof raw === 'string') {
    const s = raw.trim()
    if (!s) return []
    if (s.startsWith('[') && s.endsWith(']')) {
      try {
        const parsed = JSON.parse(s)
        if (Array.isArray(parsed)) return parsed.map((x) => String(x ?? '').trim()).filter(Boolean)
      } catch {
        // fall through to delimiter split
      }
    }
    if (/[，,、]/.test(s)) {
      return s.split(/[，,、]/).map((x) => x.trim()).filter(Boolean)
    }
    return [s]
  }
  return [String(raw).trim()].filter(Boolean)
}

function registerNewHandle(id: string, ctx: FlowStreamExecContext) {
  if (ctx.idToHandle.has(id)) return ctx.idToHandle.get(id)!
  const st = useFlowVoiceStore.getState()
  const wf = useWorkflowStore.getState()
  const map = st.ensureStickyHandles(st.stickyProjectId, wf.wfNodes)
  const num = map[id]
  if (num != null) {
    const h = `#${num}`
    ctx.handleMap[h] = id
    ctx.idToHandle.set(id, h)
    return h
  }
  return id
}

function labelHandle(id: string, ctx: FlowStreamExecContext): string {
  return ctx.idToHandle.get(id) || id
}

function findMaterial(raw: any): WorkspaceNode | null {
  const s = typeof raw === 'string' ? raw.trim() : String(raw ?? '').trim()
  if (!s) return null
  const nodes = useWorkspaceStore.getState().nodes.filter((n) => n.title.trim().toLowerCase() !== 'agents.md')
  const mNum = s.match(/^m?(\d+)$/i)
  if (mNum) {
    const id = Number(mNum[1])
    const hit = nodes.find((n) => n.id === id)
    if (hit) return hit
  }
  return nodes.find((n) => n.title === s) || nodes.find((n) => n.title.includes(s)) || null
}

function ensureMaterialOnCanvas(raw: any, ctx: FlowStreamExecContext): string {
  const mat = findMaterial(raw)
  if (!mat) return ''
  const wf = useWorkflowStore.getState()
  const existing = wf.wfNodes.find((n) => n.materialNodeId === mat.id && n.type === 'source')
  if (existing) return existing.id
  const newId = wf.addSourceNodeFromMaterial(mat)
  registerNewHandle(newId, ctx)
  ctx.createdNodeIds.push(newId)
  return newId
}

/** 解析“第一张 / 图1 / #5 / 标题”格式的灵感图引用 */
function resolveInspirationRef(raw: string, ctx: FlowStreamExecContext, callbacks: FlowCanvasCallbacks): string {
  const s = raw.trim()
  const flow = useFlowVoiceStore.getState()
  const wfNodes = useWorkflowStore.getState().wfNodes
  const liveInsp = flow.activeInspirationNodeIds.filter((id) => wfNodes.some((n) => n.id === id))
  if (liveInsp.length > 0) {
    const figMatch = s.match(/^(?:图|第)?([1-8]|[一二两三四五六七八])(?:张|个)?$/)
    if (figMatch) {
      const k = /^\d+$/.test(figMatch[1]) ? Number(figMatch[1]) : CN_ORDINAL[figMatch[1]]
      if (k && k >= 1 && k <= liveInsp.length) return liveInsp[k - 1]
    }
  }
  return resolveNodeId(raw, ctx, callbacks)
}

export function resolveNodeId(raw: any, ctx: FlowStreamExecContext, callbacks: FlowCanvasCallbacks): string {
  const s = typeof raw === 'string' ? raw.trim() : String(raw ?? '').trim()
  if (!s) return ''
  const flow = useFlowVoiceStore.getState()
  const wfNodes = useWorkflowStore.getState().wfNodes.filter((n) => n.type !== 'spec' && n.id !== 'n_agents')

  if (s === '$LAST_CREATED') return ctx.lastCreatedNodeId || ctx.activeDraftNodeId || ''
  if (s === '$ACTIVE_DRAFT') return ctx.activeDraftNodeId || ctx.createdNodeIds[0] || ctx.lastCreatedNodeId || ''
  if (s === '$FOCUS') {
    const fid = ctx.focusNodeId || flow.focusNodeId
    if (fid && wfNodes.some((n) => n.id === fid)) return fid
    return useWorkflowStore.getState().selectedWfNodeIds[0] || ctx.lastCreatedNodeId || ''
  }
  const createdMatch = s.match(/^\$CREATED_(\d+)$/)
  if (createdMatch) {
    const i = Number(createdMatch[1]) - 1
    if (i >= 0 && i < ctx.createdNodeIds.length) return ctx.createdNodeIds[i]
  }
  if (s === '$HOVERED') return callbacks.getHoveredNodeId() || ''
  if (s === '$SELECTED_0') return useWorkflowStore.getState().selectedWfNodeIds[0] || ''

  // 灵感图序数引用（“图1”、“第一张”、“第2张”）
  const liveInsp = flow.activeInspirationNodeIds.filter((id) => wfNodes.some((n) => n.id === id))
  const figMatch = s.match(/^(?:图|第)([1-8]|[一二两三四五六七八])张?$/)
  if (figMatch && liveInsp.length > 0) {
    const k = /^\d+$/.test(figMatch[1]) ? Number(figMatch[1]) : CN_ORDINAL[figMatch[1]]
    if (k && k >= 1 && k <= liveInsp.length) return liveInsp[k - 1]
  }

  // #1 / #2 固定短句柄映射
  const hKey = s.startsWith('#') ? s : /^\d+$/.test(s) ? `#${s}` : ''
  if (hKey) {
    if (ctx.handleMap[hKey] && wfNodes.some((n) => n.id === ctx.handleMap[hKey])) {
      return ctx.handleMap[hKey]
    }
    const num = Number(hKey.slice(1))
    const stickyHit = Object.entries(flow.stickyHandleByNodeId).find(([, v]) => v === num)
    if (stickyHit && wfNodes.some((n) => n.id === stickyHit[0])) return stickyHit[0]
    const digest = callbacks.getViewportDigest()
    if (digest.handle_map[hKey]) return digest.handle_map[hKey]
  }

  // 直接按节点 ID 匹配
  if (wfNodes.some((n) => n.id === s)) return s
  // 标题精确匹配
  const byTitle = wfNodes.find((n) => n.title === s)
  if (byTitle) return byTitle.id
  // 模糊子串兜底（优先非旧版对照节点）
  const low = s.toLowerCase()
  const fuzzy = wfNodes.filter(
    (n) =>
      !n.isCompareOld &&
      (n.title.toLowerCase().includes(low) ||
        (n.inspirationStyleTag || '').toLowerCase().includes(low)),
  )
  if (fuzzy.length === 1) return fuzzy[0].id
  if (fuzzy.length > 1) return fuzzy[0].id
  return ''
}

function resolveSourceOrMaterialId(raw: any, ctx: FlowStreamExecContext, callbacks: FlowCanvasCallbacks): string {
  const s = typeof raw === 'string' ? raw.trim() : String(raw ?? '').trim()
  if (!s) return ''
  if (/^m\d+$/i.test(s)) {
    return ensureMaterialOnCanvas(s, ctx)
  }
  return resolveNodeId(s, ctx, callbacks)
}

function resolveGroupId(raw: any, ctx: FlowStreamExecContext): string {
  const s = typeof raw === 'string' ? raw.trim() : String(raw ?? '').trim()
  if (!s) return ''
  if (ctx.groupHandleMap[s]) return ctx.groupHandleMap[s]
  const groups = useWorkflowStore.getState().wfGroups
  const hit = groups.find((g) => g.id === s) || groups.find((g) => g.label === s)
  return hit ? hit.id : ''
}

function findSlotOfUpstream(targetNode: WorkflowNode, upstreamId: string): string | undefined {
  const wf = useWorkflowStore.getState()
  const upNodes = wf.wfEdges
    .filter((e) => e.to === targetNode.id)
    .map((e) => wf.wfNodes.find((n) => n.id === e.from))
    .filter((x): x is WorkflowNode => Boolean(x))
  const bindings = resolveInputBindings(targetNode, upNodes)
  for (const b of bindings) {
    if (b.nodes.some((n) => n.id === upstreamId)) return b.param.key
  }
  return undefined
}

/** 当未显式指定槽位时，自动为新上游挑选第一个空闲且模态兼容的槽位 */
function pickSmartSlotForAdd(targetNode: WorkflowNode, srcNode: WorkflowNode): string | undefined {
  const wf = useWorkflowStore.getState()
  const upNodes = wf.wfEdges
    .filter((e) => e.to === targetNode.id)
    .map((e) => wf.wfNodes.find((n) => n.id === e.from))
    .filter((x): x is WorkflowNode => Boolean(x))
  const bindings = resolveInputBindings(targetNode, upNodes)
  // 1. 优先选完全空闲的单输入槽位（如 startFrame / endFrame / baseImage / srcVideo / driveAudio）
  const freeSingle = bindings.find(
    (b) => !b.param.action && !b.param.multiple && b.nodes.length === 0 && nodeMatchesModality(srcNode, b.param.modality),
  )
  if (freeSingle) return freeSingle.param.key
  // 2. 否则选模态兼容的多输入槽位（如 refImage / refVideo / refAudio）
  const multi = bindings.find(
    (b) => !b.param.action && b.param.multiple && nodeMatchesModality(srcNode, b.param.modality),
  )
  if (multi) return multi.param.key
  // 3. 兜底首个模态匹配槽位
  const anyMatch = bindings.find((b) => !b.param.action && nodeMatchesModality(srcNode, b.param.modality))
  return anyMatch?.param.key
}

function performSingleRewire(
  targetId: string,
  oldId: string | null,
  newId: string | null,
  explicitSlot: string | undefined,
  syncRef: boolean,
): { slotUsed?: string; ok: boolean; error?: string } {
  const wf = useWorkflowStore.getState()
  const target = wf.wfNodes.find((n) => n.id === targetId)
  if (!target || target.type !== 'tool') return { ok: false, error: '目标不是工具节点' }
  if (newId && newId === targetId) return { ok: false, error: '不能将节点连向自身' }

  const oldNode = oldId ? wf.wfNodes.find((n) => n.id === oldId) || null : null
  const newNode = newId ? wf.wfNodes.find((n) => n.id === newId) || null : null

  const inheritedSlot = oldId ? findSlotOfUpstream(target, oldId) : undefined
  const autoAddSlot = !explicitSlot && !inheritedSlot && newNode ? pickSmartSlotForAdd(target, newNode) : undefined
  const slotToUse = explicitSlot || inheritedSlot || autoAddSlot

  if (oldId) {
    if (inheritedSlot) {
      wf.unbindToolNodeInput(targetId, inheritedSlot, oldId)
    } else {
      const edge = useWorkflowStore.getState().wfEdges.find((e) => e.from === oldId && e.to === targetId)
      if (edge) wf.deleteWfEdge(edge.id)
    }
  }

  if (newId && newNode) {
    if (slotToUse) {
      const paramDef = getToolInputParams(target).find((p) => p.key === slotToUse)
      if (paramDef && !nodeMatchesModality(newNode, paramDef.modality)) {
        return {
          ok: false,
          error: `${newNode.title}(${newNode.kind}) 与槽位 ${paramDef.label}(${paramDef.modality}) 模态不匹配`,
        }
      }
      // 显式指定单输入槽位（如首帧/尾帧/底图）且该槽位已有其他上游时，先干净摘除被顶替者，避免它溢出到相邻槽位
      if (!oldId && explicitSlot && paramDef && !paramDef.multiple) {
        const freshTarget = useWorkflowStore.getState().wfNodes.find((n) => n.id === targetId)
        const existingBound = freshTarget?.params?.inputs?.[slotToUse]
        const existingList = Array.isArray(existingBound)
          ? existingBound
          : typeof existingBound === 'string' && existingBound
            ? [existingBound]
            : []
        for (const prevId of existingList) {
          if (prevId && prevId !== newId) {
            const boundElsewhere = Object.entries(freshTarget?.params?.inputs || {}).some(
              ([k, v]) => k !== slotToUse && (Array.isArray(v) ? v.includes(prevId) : v === prevId),
            )
            if (boundElsewhere) {
              wf.unbindWfInputSource(targetId, slotToUse, prevId)
            } else {
              wf.unbindToolNodeInput(targetId, slotToUse, prevId)
            }
          }
        }
      }
    }
    const ok = slotToUse
      ? wf.bindWfInputSource(targetId, slotToUse, newId)
      : wf.connectWfEdge(newId, targetId)
    if (!ok) {
      // 仅在未指定显式槽位或非模态冲突时才尝试普通无槽位连线兜底
      if (slotToUse && !getToolInputParams(target).some((p) => p.key === slotToUse && !nodeMatchesModality(newNode, p.modality))) {
        if (wf.connectWfEdge(newId, targetId)) return { slotUsed: undefined, ok: true }
      }
      return { ok: false, error: '连线被防环规则或类型约束拒绝' }
    }
  }

  if (syncRef && oldNode && target.params) {
    const freshTarget = useWorkflowStore.getState().wfNodes.find((n) => n.id === targetId)
    if (freshTarget?.params) {
      const synced = syncPromptRefOnRewire(freshTarget.params.prompt || '', freshTarget.params.refs, oldNode, newNode)
      if (
        synced.prompt !== (freshTarget.params.prompt || '') ||
        JSON.stringify(synced.refs) !== JSON.stringify(freshTarget.params.refs || [])
      ) {
        useWorkflowStore.setState((s) => ({
          wfNodes: s.wfNodes.map((n) =>
            n.id === targetId && n.params ? { ...n, params: { ...n.params, prompt: synced.prompt, refs: synced.refs } } : n,
          ),
        }))
      }
    }
  }
  return { slotUsed: slotToUse, ok: true }
}

/** 过滤模型误填的无意义占位标题（如“新建图像节点”、“图片节点1”），保留用户真实命名 */
const GENERIC_PLACEHOLDER_TITLE_RE =
  /^(?:新建|创建|生成)?(?:的)?(?:图像|图片|生图|视频|生视频|音频|语音|工具)?(?:生成)?(?:节点|卡片|工位)?\s*\d*$/

function sanitizeCreateLabel(raw: string): string {
  const s = (raw || '').trim()
  if (!s) return ''
  if (GENERIC_PLACEHOLDER_TITLE_RE.test(s)) return ''
  return s
}

/** 连线后自动检测所属连通子图是否反向/错位/重叠，若是则执行局部顺滑 DAG 排版 */
function alignConnectedPipelineIfMessy(targetId: string): string[] {
  const st = useWorkflowStore.getState()
  const realNodes = st.wfNodes.filter((n) => n.type !== 'spec' && n.id !== 'n_agents')
  const byId = new Map(realNodes.map((n) => [n.id, n]))
  if (!byId.has(targetId)) return [targetId]

  const comp: string[] = []
  const visited = new Set<string>([targetId])
  const q = [targetId]
  while (q.length && comp.length < 12) {
    const cur = q.shift()!
    comp.push(cur)
    for (const e of st.wfEdges) {
      const nb = e.from === cur ? e.to : e.to === cur ? e.from : ''
      if (nb && !visited.has(nb) && byId.has(nb)) {
        visited.add(nb)
        q.push(nb)
      }
    }
  }
  if (comp.length < 2) return comp

  const compSet = new Set(comp)
  const compEdges = st.wfEdges.filter((e) => compSet.has(e.from) && compSet.has(e.to))
  let messy = false

  // 1. 任意连线反向（上游在下游右侧或侵入下游）
  for (const e of compEdges) {
    const u = byId.get(e.from)!
    const v = byId.get(e.to)!
    if (u.x + estimateNodeBox(u).w + 24 > v.x) {
      messy = true
      break
    }
  }

  // 2. 同一目标的多个上游横排在同一行（未上下对齐）
  if (!messy) {
    const parentsByTo = new Map<string, WorkflowNode[]>()
    for (const e of compEdges) {
      const u = byId.get(e.from)!
      const list = parentsByTo.get(e.to) || []
      list.push(u)
      parentsByTo.set(e.to, list)
    }
    for (const parents of parentsByTo.values()) {
      for (let i = 0; i < parents.length && !messy; i++) {
        for (let j = i + 1; j < parents.length; j++) {
          const a = parents[i]
          const b = parents[j]
          if (Math.abs(a.y - b.y) < 180 && Math.abs(a.x - b.x) > 180) {
            messy = true
            break
          }
        }
      }
    }
  }

  // 3. 子图内任意两节点包围盒重叠
  if (!messy) {
    for (let i = 0; i < comp.length && !messy; i++) {
      const a = byId.get(comp[i])!
      const ab = estimateNodeBox(a)
      for (let j = i + 1; j < comp.length; j++) {
        const b = byId.get(comp[j])!
        const bb = estimateNodeBox(b)
        const ox = a.x < b.x + bb.w + 24 && a.x + ab.w + 24 > b.x
        const oy = a.y < b.y + bb.h + 24 && a.y + ab.h + 24 > b.y
        if (ox && oy) {
          messy = true
          break
        }
      }
    }
  }

  if (messy) {
    st.autoLayoutWorkflow({ nodeIds: comp, skipUndo: true })
  }
  return comp
}

/** 分组散落规整：当分组成员重叠、包进无关外部节点，或无连线小分组斜向散落时，自动整理为整齐布局 */
function tidyGroupNodesIfScattered(memberIds: string[]) {
  const st = useWorkflowStore.getState()
  const memberSet = new Set(memberIds)
  const members = st.wfNodes.filter(
    (n) => memberSet.has(n.id) && n.type !== 'spec' && n.id !== 'n_agents',
  )
  if (members.length < 2) return

  const cleanIds = members.map((n) => n.id)
  const cleanSet = new Set(cleanIds)
  let gMinX = Infinity
  let gMinY = Infinity
  let gMaxX = -Infinity
  let gMaxY = -Infinity
  let minNodeX = Infinity
  let maxNodeX = -Infinity
  let minNodeY = Infinity
  let maxNodeY = -Infinity

  for (const n of members) {
    const b = estimateNodeBox(n)
    gMinX = Math.min(gMinX, n.x)
    gMinY = Math.min(gMinY, n.y)
    gMaxX = Math.max(gMaxX, n.x + b.w)
    gMaxY = Math.max(gMaxY, n.y + b.h)
    minNodeX = Math.min(minNodeX, n.x)
    maxNodeX = Math.max(maxNodeX, n.x)
    minNodeY = Math.min(minNodeY, n.y)
    maxNodeY = Math.max(maxNodeY, n.y)
  }

  let scattered = false

  // 1. 分组外接包围盒吞进了非分组成员的外部节点
  const externals = st.wfNodes.filter(
    (n) => n.type !== 'spec' && n.id !== 'n_agents' && !cleanSet.has(n.id),
  )
  for (const en of externals) {
    const eb = estimateNodeBox(en)
    if (gMinX < en.x + eb.w && gMaxX > en.x && gMinY < en.y + eb.h && gMaxY > en.y) {
      scattered = true
      break
    }
  }

  // 2. 分组内任意两节点包围盒重叠
  if (!scattered) {
    for (let i = 0; i < members.length && !scattered; i++) {
      const a = members[i]
      const ab = estimateNodeBox(a)
      for (let j = i + 1; j < members.length; j++) {
        const b = members[j]
        const bb = estimateNodeBox(b)
        const ox = a.x < b.x + bb.w + 24 && a.x + ab.w + 24 > b.x
        const oy = a.y < b.y + bb.h + 24 && a.y + ab.h + 24 > b.y
        if (ox && oy) {
          scattered = true
          break
        }
      }
    }
  }

  // 3. 分组内无任何内部连线且 <=4 个节点，既不在同一水平行也不在同一垂直列
  if (!scattered && cleanIds.length <= 4) {
    const hasInternalEdge = st.wfEdges.some((e) => cleanSet.has(e.from) && cleanSet.has(e.to))
    if (!hasInternalEdge && maxNodeY - minNodeY > 80 && maxNodeX - minNodeX > 80) {
      scattered = true
    }
  }

  if (scattered) {
    st.autoLayoutWorkflow({ nodeIds: cleanIds, skipUndo: true })
  }
}

/** 判定参数是否表达「全部 / 整个画布」选择语义 */
function isAllSelector(raw: unknown): boolean {
  const s = String(raw ?? '').trim().toLowerCase()
  return s === 'all' || s === '*' || s === '全部' || s === '所有' || s === '画布' || s === '全部节点' || s === '所有节点'
}

/** 计算画布空白处放置灵感参考墙或对比组的起始坐标 */
function computeBlankAreaOrigin(existing: WorkflowNode[]): { x: number; y: number } {
  const real = existing.filter((n) => n.type !== 'spec' && n.id !== 'n_agents')
  if (!real.length) return { x: 160, y: 120 }
  let maxX = -Infinity
  let minY = Infinity
  for (const n of real) {
    maxX = Math.max(maxX, n.x + (n.w || 280))
    minY = Math.min(minY, n.y)
  }
  return { x: Math.round(maxX + 120), y: Math.round(Math.max(80, minY)) }
}

/**
 * 逐工具流式执行单条 CLI/MCP 契约工具调用（v4：18 工具 + 严格返回校验 + 真实多轮 tool_calls 记录 + 智能运镜）
 */
export function executeSingleFlowToolCall(
  tc: FlowToolCall,
  ctx: FlowStreamExecContext,
  callbacks: FlowCanvasCallbacks,
): { stepLabel?: string; mutated: boolean } {
  const flow = useFlowVoiceStore.getState()
  const wf = useWorkflowStore.getState()
  const a = tc.arguments || {}

  if (tc.name !== 'flow_clarify') {
    flow.setCandidateBadges({})
  }

  const isMutating = MUTATING_TOOLS.has(tc.name)
  let stepLabel: string | undefined
  let toolResultSummary = 'ok'
  let actuallyMutated = false

  const execInner = () => {
    switch (tc.name) {
      /* ===================== 0. 宏工具 fallback ===================== */
      case 'canvas_run_steps': {
        const steps = Array.isArray(a.steps) ? a.steps : []
        for (let i = 0; i < steps.length; i++) {
          const s = steps[i]
          if (s && typeof s.tool === 'string' && s.tool.trim()) {
            const subRes = executeSingleFlowToolCall(
              { id: `${tc.id}_${i}`, name: s.tool.trim(), arguments: s.args && typeof s.args === 'object' ? s.args : {} },
              ctx,
              callbacks,
            )
            if (subRes.stepLabel) stepLabel = subRes.stepLabel
            if (subRes.mutated) actuallyMutated = true
          }
        }
        toolResultSummary = `已执行 ${steps.length} 个组合步骤`
        break
      }

      /* ===================== 1. 声明式连线与引用重组（含反向容错 + 真成功校验） ===================== */
      case 'canvas_rewire_input': {
        const action = String(a.action || 'replace')
        const syncRef = a.sync_prompt_ref !== false
        let targetId = resolveNodeId(a.target || '$FOCUS', ctx, callbacks)
        let target = useWorkflowStore.getState().wfNodes.find((n) => n.id === targetId)

        // 反向连线自动纠偏：若用户说“把视频连上圣诞老人”，模型可能把源节点填进 target
        if (action === 'add' && (!target || target.type !== 'tool') && a.from_new) {
          const altTargetId = resolveSourceOrMaterialId(a.from_new, ctx, callbacks)
          const altTarget = useWorkflowStore.getState().wfNodes.find((n) => n.id === altTargetId)
          if (altTarget && altTarget.type === 'tool' && targetId) {
            const swapped = targetId
            targetId = altTargetId
            target = altTarget
            a.from_new = swapped
          }
        }

        if (!target || target.type !== 'tool') {
          const toolCandidates = useWorkflowStore.getState().wfNodes
            .filter((n) => n.type === 'tool')
            .slice(0, 5)
            .map((n) => `${labelHandle(n.id, ctx)}(${n.title})`)
            .join(',')
          toolResultSummary = `ERROR: 目标不是可接收连线的工具节点。可选工具节点: ${toolCandidates || '无'}`
          ctx.reply = '未找到可连线的目标工具节点'
          break
        }

        const normSlot = normalizeSlotKey(typeof a.slot === 'string' ? a.slot : undefined, target)

        if (action === 'clear_all') {
          const incoming = useWorkflowStore.getState().wfEdges.filter((e) => e.to === targetId).map((e) => e.from)
          for (const upId of incoming) {
            performSingleRewire(targetId, upId, null, undefined, syncRef)
          }
          ctx.affectedNodeIds.push(targetId, ...incoming)
          ctx.focusNodeId = targetId
          setCameraIntent(ctx, 'wire', [targetId])
          ctx.appliedTools.push('canvas.rewire_input')
          actuallyMutated = incoming.length > 0
          toolResultSummary = `已清空 ${labelHandle(targetId, ctx)} 的 ${incoming.length} 条前置连线`
          ctx.reply = toolResultSummary
          stepLabel = '清空前置线'
          break
        }

        if (action === 'add') {
          const availSlotsDesc = () =>
            getToolInputParams(target).map((p) => `${p.key}(${p.label}·${p.modality}${p.multiple ? '·多选' : '·单选'})`).join('/')

          const explicitBindings: Array<{ rawSrc: string; rawSlot?: string }> = []
          if (Array.isArray(a.bindings)) {
            for (const item of a.bindings) {
              if (item && typeof item === 'object') {
                const m = item as Record<string, any>
                const rawSrc = String(m.source ?? m.from ?? m.from_new ?? m.node_id ?? '').trim()
                const rawSlot = typeof (m.slot ?? m.input_key) === 'string' ? String(m.slot ?? m.input_key).trim() : undefined
                if (rawSrc) explicitBindings.push({ rawSrc, rawSlot })
              }
            }
          }

          const rawNews = Array.from(new Set([
            ...normalizeHandleList(a.from_news),
            ...normalizeHandleList(a.from_new),
          ]))

          // 物理防呆：拒绝在同一次 add 里把多个源节点塞进同一个单输入槽位（如 startFrame）
          if (explicitBindings.length === 0 && rawNews.length > 1 && normSlot) {
            const paramDef = getToolInputParams(target).find((p) => p.key === normSlot)
            if (paramDef && !paramDef.multiple) {
              toolResultSummary = `ERROR: 槽位 ${paramDef.key}(${paramDef.label}) 是单输入槽位，不能同时接入多个节点(${rawNews.join(',')})！若要分别接入不同槽位（如首帧+尾帧），请改用 bindings=[{source,slot},...]。${labelHandle(targetId, ctx)} 可用槽位: ${availSlotsDesc()}`
              ctx.reply = `槽位「${paramDef.label}」仅支持单个节点，正在重新分配…`
              break
            }
          }

          const toWire: Array<{ rawSrc: string; slot?: string }> = explicitBindings.length > 0
            ? explicitBindings.map((b) => ({
                rawSrc: b.rawSrc,
                slot: b.rawSlot ? normalizeSlotKey(b.rawSlot, target) : normSlot,
              }))
            : rawNews.map((rawSrc) => ({ rawSrc, slot: normSlot }))

          if (toWire.length === 0) {
            toolResultSummary = 'ERROR: 未提供要接入的上游节点 bindings 或 from_new/from_news'
            ctx.reply = '未找到要接入的上游节点'
            break
          }

          const wiredSummaries: string[] = []
          const wireErrors: string[] = []
          const wiredIds: string[] = []
          for (const item of toWire) {
            const newId = resolveSourceOrMaterialId(item.rawSrc, ctx, callbacks)
            if (!newId) {
              wireErrors.push(`未找到上游「${item.rawSrc}」`)
              continue
            }
            const addRes = performSingleRewire(targetId, null, newId, item.slot, syncRef)
            if (addRes.ok) {
              actuallyMutated = true
              wiredIds.push(newId)
              ctx.affectedNodeIds.push(newId)
              const slotZh = addRes.slotUsed ? SLOT_ZH_LABEL[addRes.slotUsed] || addRes.slotUsed : '前置'
              wiredSummaries.push(`${labelHandle(newId, ctx)}→${slotZh}`)
            } else {
              wireErrors.push(`${labelHandle(newId, ctx)}:${addRes.error || '无法连接'}`)
            }
          }
          if (wiredIds.length > 0) {
            ctx.affectedNodeIds.push(targetId)
            ctx.focusNodeId = targetId
            const compIds = alignConnectedPipelineIfMessy(targetId)
            setCameraIntent(ctx, 'wire', Array.from(new Set([...wiredIds, targetId, ...compIds])))
            ctx.appliedTools.push('canvas.rewire_input')
            toolResultSummary = wiredIds.length === 1 && wireErrors.length === 0
              ? `已将 ${wiredSummaries[0].replace('→', ` 接入 ${labelHandle(targetId, ctx)} 的`)}`
              : `已接入 ${labelHandle(targetId, ctx)}：${wiredSummaries.join('、')}${wireErrors.length ? `（部分失败：${wireErrors.join('; ')}）` : ''}`
            ctx.reply = toolResultSummary
            stepLabel = wiredIds.length === 1 ? `接入 ${wiredSummaries[0]}` : `接入 ${wiredIds.length} 条线`
          } else {
            toolResultSummary = `ERROR: 连线失败(${wireErrors.join('; ')})。${labelHandle(targetId, ctx)} 可用槽位: ${availSlotsDesc()}`
            ctx.reply = `连线失败：${wireErrors[0] || '无法连接'}`
          }
          break
        }

        // action === 'remove' | 'replace'
        const incomingEdges = useWorkflowStore.getState().wfEdges.filter((e) => e.to === targetId)
        const upNodes = incomingEdges
          .map((e) => useWorkflowStore.getState().wfNodes.find((n) => n.id === e.from))
          .filter((x): x is WorkflowNode => Boolean(x))

        let oldId = a.from_old ? resolveNodeId(a.from_old, ctx, callbacks) : ''
        if (oldId && !incomingEdges.some((e) => e.from === oldId)) oldId = ''

        if (!oldId && normSlot) {
          const bindings = resolveInputBindings(target, upNodes)
          const hit = bindings.find((b) => b.param.key === normSlot)?.nodes?.[0]
          if (hit) oldId = hit.id
        }

        const newId = action === 'replace' ? resolveSourceOrMaterialId(a.from_new, ctx, callbacks) : null
        if (action === 'replace' && !newId) {
          toolResultSummary = '失败：未找到要替换的新节点'
          ctx.reply = '未找到要替换的新节点'
          break
        }

        if (!oldId && upNodes.length === 1) oldId = upNodes[0].id

        if (!oldId && upNodes.length === 0 && action === 'replace' && newId) {
          const directRes = performSingleRewire(targetId, null, newId, normSlot, syncRef)
          if (directRes.ok) {
            actuallyMutated = true
            ctx.affectedNodeIds.push(targetId, newId)
            ctx.focusNodeId = targetId
            setCameraIntent(ctx, 'wire', [newId, targetId])
            ctx.appliedTools.push('canvas.rewire_input')
            const slotZh = directRes.slotUsed ? SLOT_ZH_LABEL[directRes.slotUsed] || directRes.slotUsed : '前置'
            toolResultSummary = `已将 ${labelHandle(newId, ctx)} 接入 ${labelHandle(targetId, ctx)} 的${slotZh}`
            ctx.reply = toolResultSummary
            stepLabel = `接入${slotZh}`
          } else {
            toolResultSummary = `连线失败：${directRes.error || '无法连接'}`
            ctx.reply = toolResultSummary
          }
          break
        }

        let softAltNode: WorkflowNode | null = null
        let primaryOldNode: WorkflowNode | null = oldId ? upNodes.find((u) => u.id === oldId) || null : null
        if (!primaryOldNode && upNodes.length >= 2) {
          const bindings = resolveInputBindings(target, upNodes)
          const prioritySlot = bindings.find(
            (b) => (b.param.key === 'startFrame' || b.param.key === 'baseImage' || b.param.key === 'srcVideo') && b.nodes.length > 0,
          )
          primaryOldNode = prioritySlot?.nodes[0] || upNodes[0]
          softAltNode = upNodes.find((u) => u.id !== primaryOldNode!.id) || null
          oldId = primaryOldNode.id
        }

        if (!oldId) {
          toolResultSummary = `${labelHandle(targetId, ctx)} 暂无前置连线`
          ctx.reply = toolResultSummary
          break
        }

        const primaryRes = performSingleRewire(targetId, oldId, newId, normSlot, syncRef)
        if (!primaryRes.ok) {
          toolResultSummary = `改线失败：${primaryRes.error || '无法连接'}`
          ctx.reply = toolResultSummary
          break
        }
        actuallyMutated = true
        const slotZh = primaryRes.slotUsed ? SLOT_ZH_LABEL[primaryRes.slotUsed] || primaryRes.slotUsed : '前置'
        const oldH = labelHandle(oldId, ctx)
        const newH = newId ? labelHandle(newId, ctx) : ''

        if (softAltNode) {
          const altId = softAltNode.id
          const altH = labelHandle(altId, ctx)
          const undoLenNow = useWorkflowStore.getState().wfUndoStack.length
          flow.setSoftCommitAlt({
            summary: action === 'replace' ? `改换 ${altH} → ${newH}` : `改移除 ${altH}`,
            altLabel: `改换 ${altH}`,
            expiresAt: Date.now() + 10_000,
            undoStackLenAfter: undoLenNow,
            applyAlternative: () => {
              useWorkflowStore.getState().undoWorkflow()
              useWorkflowStore.getState().runWfTransaction(() => {
                performSingleRewire(targetId, altId, newId, undefined, syncRef)
              })
              return action === 'replace' ? `已改换 ${altH} → ${newH}` : `已改移除 ${altH}`
            },
          })
          toolResultSummary = action === 'replace'
            ? `已换${slotZh} ${oldH}→${newH}（若指${altH}说「换另一个」）`
            : `已取消${slotZh} ${oldH}（若指${altH}说「换另一个」）`
        } else {
          toolResultSummary = action === 'replace'
            ? `已将 ${labelHandle(targetId, ctx)} 的${slotZh} ${oldH} 换成 ${newH}`
            : `已取消 ${oldH} 对 ${labelHandle(targetId, ctx)} 的${slotZh}引用`
        }

        ctx.reply = toolResultSummary
        ctx.affectedNodeIds.push(targetId, oldId, ...(newId ? [newId] : []))
        ctx.focusNodeId = targetId
        const compIds = newId ? alignConnectedPipelineIfMessy(targetId) : [targetId]
        setCameraIntent(ctx, 'wire', newId ? Array.from(new Set([newId, targetId, ...compIds])) : [targetId])
        ctx.appliedTools.push('canvas.rewire_input')
        stepLabel = action === 'replace' ? `换${slotZh}→${newH}` : `取消${oldH}`
        break
      }

      /* ===================== 2. 新建工具节点（支持 count 批量与多上游 inputs/sources 直连） ===================== */
      case 'canvas_create_tool_node': {
        const rawTool = String(a.tool_id || 'image.generate').trim()
        const alias = TOOL_ALIASES[rawTool.toLowerCase()]
        const toolId = alias ? alias.id : VALID_TOOL_IDS.has(rawTool) ? rawTool : 'image.generate'
        const effectiveSubTool = typeof a.sub_tool === 'string' ? a.sub_tool : alias?.sub
        const toolDef = findToolById(toolId)
        if (!toolDef) break

        const count = Math.max(1, Math.min(8, Number.isFinite(Number(a.count)) ? Math.round(Number(a.count)) : 1))
        let rawLabels = normalizeHandleList(a.labels)
        let rawBaseLabel = typeof a.label === 'string' ? a.label.trim() : ''
        // 容错：若模型误把 JSON 数组字符串填进单个 label 字段，拆解回 labels 数组
        if (rawLabels.length === 0 && rawBaseLabel.startsWith('[') && rawBaseLabel.endsWith(']')) {
          rawLabels = normalizeHandleList(rawBaseLabel)
          rawBaseLabel = ''
        }
        const labels = rawLabels.map(sanitizeCreateLabel)
        const baseLabel = sanitizeCreateLabel(rawBaseLabel)
        const resolvedCreateModel =
          typeof a.model === 'string' ? resolveFlowModel(a.model, toolId, toolDef.kind) : null

        // 解析单源 / 多源 / 多槽位输入绑定
        const inputEntries: Array<{ srcId: string; rawSlot?: string }> = []
        const seenPairs = new Set<string>()
        const pushInput = (rawSrc: unknown, rawSlot?: unknown) => {
          const sid = resolveSourceOrMaterialId(rawSrc, ctx, callbacks)
          if (!sid) return
          const slotStr = typeof rawSlot === 'string' && rawSlot.trim() ? rawSlot.trim() : undefined
          const key = `${sid}::${slotStr || ''}`
          if (seenPairs.has(key)) return
          seenPairs.add(key)
          inputEntries.push({ srcId: sid, rawSlot: slotStr })
        }

        if (Array.isArray(a.inputs)) {
          for (const item of a.inputs) {
            if (item && typeof item === 'object') {
              const m = item as Record<string, any>
              pushInput(m.source ?? m.from ?? m.node_id, m.slot ?? m.input_key)
            }
          }
        }
        const defaultSlot = a.slot ?? a.input_key
        for (const s of normalizeHandleList(a.sources)) {
          pushInput(s, defaultSlot)
        }
        const rawSingleSrc = a.source ?? a.source_node_id
        if (rawSingleSrc) {
          for (const s of normalizeHandleList(rawSingleSrc)) {
            pushInput(s, defaultSlot)
          }
        }

        const batchCreatedIds: string[] = []
        const batchSummaryParts: string[] = []

        const freshNodesInit = useWorkflowStore.getState().wfNodes
        const initSrcNodes = inputEntries
          .map((e) => freshNodesInit.find((n) => n.id === e.srcId))
          .filter((x): x is WorkflowNode => Boolean(x))
        const initBox = estimateNodeBox({
          id: '',
          type: 'tool',
          toolId,
          params: { ratio: typeof a.ratio === 'string' ? a.ratio : (initSrcNodes[0]?.params?.ratio || '16:9') } as any,
        })

        let batchPositions: Array<{ x: number; y: number }>
        if (count > 1) {
          batchPositions = findFreeBatchPositions(freshNodesInit, count, {
            sources: initSrcNodes.length > 0 ? initSrcNodes : undefined,
            width: initBox.w,
            height: initBox.h,
          })
        } else if (
          initSrcNodes.length === 0 &&
          ctx.createdNodeIds.length > 0 &&
          ctx.createdNodeIds.length % 4 !== 0
        ) {
          const prevId = ctx.createdNodeIds[ctx.createdNodeIds.length - 1]
          const prevNode = freshNodesInit.find((n) => n.id === prevId)
          const wfEdgesNow = useWorkflowStore.getState().wfEdges
          const prevIsStandalone = Boolean(prevNode && !wfEdgesNow.some((e) => e.from === prevId || e.to === prevId))
          let placedBeside = false
          let besidePos = { x: 0, y: 0 }
          if (prevNode && prevIsStandalone) {
            const prevBox = estimateNodeBox(prevNode)
            const candX = Math.round(prevNode.x + prevBox.w + 96)
            const candY = Math.round(prevNode.y)
            const padX = 88
            const padY = 88
            const collides = freshNodesInit
              .filter((n) => n.type !== 'spec' && n.id !== 'n_agents')
              .some((n) => {
                const nb = estimateNodeBox(n)
                return candX < n.x + nb.w + padX && candX + initBox.w + padX > n.x && candY < n.y + nb.h + padY && candY + initBox.h + padY > n.y
              })
            if (!collides) {
              besidePos = { x: candX, y: candY }
              placedBeside = true
            }
          }
          batchPositions = [
            placedBeside
              ? besidePos
              : findFreeNodePosition(freshNodesInit, { width: initBox.w, height: initBox.h }),
          ]
        } else {
          batchPositions = [
            findFreeNodePosition(freshNodesInit, {
              sources: initSrcNodes.length > 0 ? initSrcNodes : undefined,
              width: initBox.w,
              height: initBox.h,
            }),
          ]
        }

        for (let i = 0; i < count; i++) {
          const autoPos = batchPositions[i]

          const firstSrcId = inputEntries.length === 1 ? inputEntries[0].srcId : null
          const newId = wf.appendToolNode(
            firstSrcId,
            toolDef,
            autoPos,
            undefined,
            resolvedCreateModel ? { model: resolvedCreateModel.id, cost: resolvedCreateModel.cost } : undefined,
          )
          const h = registerNewHandle(newId, ctx)
          batchCreatedIds.push(newId)
          ctx.lastCreatedNodeId = newId
          ctx.lastCreatedToolId = toolId
          ctx.createdNodeIds.push(newId)
          ctx.affectedNodeIds.push(newId)
          actuallyMutated = true

          if (effectiveSubTool && (toolId === 'image.process' || toolId === 'video.process')) {
            const sub = getProcessSubTools(toolId).find((s) => s.id === effectiveSubTool)
            if (sub) {
              wf.selectProcessSubTool(newId, sub)
            }
          }

          const createdNode = useWorkflowStore.getState().wfNodes.find((n) => n.id === newId)
          // 绑定全部上游（单源已由 appendToolNode 建边，此处补 slot 绑定；多源逐一建边并智能选槽）
          if (createdNode) {
            for (const entry of inputEntries) {
              const srcNode = useWorkflowStore.getState().wfNodes.find((n) => n.id === entry.srcId)
              if (!srcNode) continue
              const normSlot =
                normalizeSlotKey(entry.rawSlot, createdNode) ||
                pickSmartSlotForAdd(createdNode, srcNode)
              const ok = normSlot
                ? wf.bindWfInputSource(newId, normSlot, entry.srcId)
                : wf.connectWfEdge(entry.srcId, newId)
              if (ok) ctx.affectedNodeIds.push(entry.srcId)
            }
          }

          const patch: Record<string, any> = {}
          if (typeof a.prompt === 'string') patch.prompt = a.prompt
          if (typeof a.ratio === 'string') patch.ratio = a.ratio
          if (typeof a.resolution === 'string') patch.resolution = a.resolution
          if (typeof a.duration_sec === 'number' && Number.isFinite(a.duration_sec)) {
            patch.durationSec = Math.max(4, Math.min(15, Math.round(a.duration_sec)))
          }
          if (resolvedCreateModel) {
            Object.assign(patch, buildModelParamPatch(resolvedCreateModel, { ...createdNode?.params, ...patch }))
          }
          if (Object.keys(patch).length) wf.updateWfNodeParams(newId, patch)

          const finalTitle =
            labels[i] ||
            (count > 1 && baseLabel ? `${baseLabel} ${i + 1}` : baseLabel) ||
            (count > 1 ? `${toolDef.label} ${i + 1}` : (effectiveSubTool ? (createdNode?.title || toolDef.label) : toolDef.label))
          if (finalTitle) {
            useWorkflowStore.setState((s) => ({
              wfNodes: s.wfNodes.map((n) => (n.id === newId ? { ...n, title: finalTitle } : n)),
            }))
          }
          ctx.lastCreatedTitle = finalTitle
          batchSummaryParts.push(`${h}「${finalTitle}」`)
        }

        if (batchCreatedIds.length > 0) {
          wf.setSelectedWfNodeIds(batchCreatedIds)
          ctx.focusNodeId = batchCreatedIds[0]
          if (a.open_panel || a.open_spatial_mask || toolId === 'image.process' || toolId === 'video.process' || toolId === 'edit.timeline') {
            callbacks.openToolPanel(batchCreatedIds[0], {
              openSpatialPaint: Boolean(a.open_spatial_mask),
              openTimeline: toolId === 'edit.timeline',
            })
          }
          setCameraIntent(ctx, 'create', batchCreatedIds)
          ctx.appliedTools.push('canvas.create_tool_node')
          toolResultSummary = batchCreatedIds.length === 1
            ? `已新建 ${batchSummaryParts[0]}`
            : `已新建 ${batchCreatedIds.length} 个节点：${batchSummaryParts.join('、')}`
          ctx.reply = toolResultSummary
          stepLabel = batchCreatedIds.length === 1
            ? `新建「${ctx.lastCreatedTitle}」`
            : `新建 ${batchCreatedIds.length} 个节点`
        }
        break
      }

      /* ===================== 3. 更新单个或多个节点 ===================== */
      case 'canvas_update_node':
      case 'canvas_update_node_params': {
        const rawTargets = [
          ...normalizeHandleList(a.targets),
          ...normalizeHandleList(a.target_ids),
          ...normalizeHandleList(a.target),
          ...normalizeHandleList(a.node_id),
        ]
        if (rawTargets.length === 0) rawTargets.push('$FOCUS')

        const allRealTools = useWorkflowStore.getState().wfNodes.filter(
          (n) => n.type === 'tool' && !n.isCompareOld,
        )
        const targetIds: string[] = []
        const seenIds = new Set<string>()
        for (const rt of rawTargets) {
          if (isAllSelector(rt)) {
            for (const n of allRealTools) {
              if (!seenIds.has(n.id)) {
                seenIds.add(n.id)
                targetIds.push(n.id)
              }
            }
          } else {
            const rid = resolveNodeId(rt, ctx, callbacks)
            if (rid && !seenIds.has(rid)) {
              seenIds.add(rid)
              targetIds.push(rid)
            }
          }
        }

        if (targetIds.length === 0) {
          const allHandles = useWorkflowStore.getState().wfNodes
            .filter((n) => n.type !== 'spec' && n.id !== 'n_agents')
            .slice(0, 6)
            .map((n) => `${labelHandle(n.id, ctx)}(${n.title})`)
            .join(',')
          toolResultSummary = `ERROR: 未找到要更新的节点。画布现有节点: ${allHandles || '无'}`
          ctx.reply = '未找到要更新的节点'
          break
        }

        const updatedLabels: string[] = []
        const updateErrors: string[] = []
        let lastSwitchedModelName: string | null = null

        for (const nid of targetIds) {
          const node = useWorkflowStore.getState().wfNodes.find((n) => n.id === nid)
          if (!node) continue

          if (a.swap_material_id && node.type === 'source') {
            const mat = findMaterial(a.swap_material_id)
            if (mat) {
              const ok = wf.swapSourceNodeMaterial(nid, mat)
              if (ok) {
                actuallyMutated = true
                ctx.affectedNodeIds.push(nid)
                updatedLabels.push(`${labelHandle(nid, ctx)}换料「${mat.title}」`)
              }
              continue
            }
          }

          if (typeof a.sub_tool === 'string' && node.toolId) {
            const sub = getProcessSubTools(node.toolId).find((s) => s.id === a.sub_tool)
            if (sub) wf.selectProcessSubTool(nid, sub)
          }

          const patch: Record<string, any> = {}
          if (typeof a.prompt_replace_from === 'string' && a.prompt_replace_from) {
            const prev = node.params?.prompt || ''
            const to = typeof a.prompt_replace_to === 'string' ? a.prompt_replace_to : ''
            patch.prompt = prev.includes(a.prompt_replace_from)
              ? prev.replace(a.prompt_replace_from, to)
              : to
                ? prev ? `${prev}，${to}` : to
                : prev
          } else if (typeof a.prompt === 'string') {
            patch.prompt = a.prompt
          } else if (typeof a.prompt_append === 'string' && a.prompt_append.trim()) {
            const prev = node.params?.prompt || ''
            const add = a.prompt_append.trim().replace(/^[，,。.\s]+/, '')
            patch.prompt = prev ? `${prev}，${add}` : add
          }

          if (typeof a.ratio === 'string') patch.ratio = a.ratio
          if (typeof a.resolution === 'string') patch.resolution = a.resolution
          if (typeof a.duration_sec === 'number' && Number.isFinite(a.duration_sec)) {
            patch.durationSec = Math.max(4, Math.min(15, Math.round(a.duration_sec)))
          }

          const hasOtherUpdate =
            Object.keys(patch).length > 0 ||
            (typeof a.label === 'string' && Boolean(a.label.trim())) ||
            typeof a.sub_tool === 'string' ||
            Boolean(a.open_panel) ||
            Boolean(a.open_spatial_mask)
          let switchedModelName: string | null = null
          if (typeof a.model === 'string' && a.model.trim()) {
            const resolvedModel = resolveFlowModel(a.model, node.toolId, node.kind)
            if (resolvedModel) {
              Object.assign(patch, buildModelParamPatch(resolvedModel, { ...node.params, ...patch }))
              switchedModelName = resolvedModel.shortName || resolvedModel.name
              lastSwitchedModelName = switchedModelName
            } else if (!hasOtherUpdate) {
              updateErrors.push(`未识别模型「${a.model}」。${labelHandle(nid, ctx)} 可用模型: ${listActiveModelsSummary(node.toolId, node.kind)}`)
              continue
            }
          }

          if (Object.keys(patch).length) wf.updateWfNodeParams(nid, patch)
          if (typeof a.label === 'string' && a.label.trim() && targetIds.length === 1) {
            useWorkflowStore.setState((s) => ({
              wfNodes: s.wfNodes.map((n) => (n.id === nid ? { ...n, title: a.label.trim() } : n)),
            }))
          }
          if (a.open_panel || a.open_spatial_mask) {
            callbacks.openToolPanel(nid, { openSpatialPaint: Boolean(a.open_spatial_mask) })
          }
          actuallyMutated = true
          ctx.affectedNodeIds.push(nid)
          const title = typeof a.label === 'string' && a.label.trim() && targetIds.length === 1 ? a.label.trim() : node.title
          updatedLabels.push(switchedModelName ? `${labelHandle(nid, ctx)}「${title}」→${switchedModelName}` : `${labelHandle(nid, ctx)}「${title}」`)
        }

        if (updatedLabels.length === 0 && updateErrors.length > 0) {
          toolResultSummary = `ERROR: ${updateErrors.join('; ')}`
          ctx.reply = updateErrors[0]
          break
        }

        ctx.focusNodeId = targetIds[0]
        setCameraIntent(ctx, 'param_patch', targetIds)
        ctx.appliedTools.push('canvas.update_node')
        if (updatedLabels.length === 1) {
          if (lastSwitchedModelName && !a.prompt && !a.prompt_append && !a.prompt_replace_from && !a.label) {
            toolResultSummary = `已将 ${updatedLabels[0].split('→')[0]} 模型切换为「${lastSwitchedModelName}」`
            stepLabel = `切换「${lastSwitchedModelName}」`
          } else {
            toolResultSummary = `已更新 ${updatedLabels[0]}`
            stepLabel = `更新 ${labelHandle(targetIds[0], ctx)}`
          }
        } else {
          toolResultSummary = `已批量更新 ${updatedLabels.length} 个节点：${updatedLabels.join('、')}`
          stepLabel = `批量更新 ${updatedLabels.length} 个`
        }
        ctx.reply = toolResultSummary
        break
      }

      /* ===================== 4. 拉取正式素材上画布 ===================== */
      case 'canvas_add_material_node': {
        const rawMid = a.material_id ?? a.material_node_id
        const mat = findMaterial(rawMid)
        if (!mat) {
          toolResultSummary = '未找到对应正式素材'
          ctx.reply = toolResultSummary
          break
        }
        const existing = useWorkflowStore.getState().wfNodes.find((n) => n.materialNodeId === mat.id && n.type === 'source')
        const srcWfId = existing ? existing.id : wf.addSourceNodeFromMaterial(mat)
        const h = registerNewHandle(srcWfId, ctx)
        ctx.lastCreatedNodeId = srcWfId
        ctx.lastCreatedTitle = mat.title
        ctx.focusNodeId = srcWfId
        if (!existing) ctx.createdNodeIds.push(srcWfId)
        ctx.affectedNodeIds.push(srcWfId)
        actuallyMutated = true

        const connectTo = resolveNodeId(a.connect_to ?? a.connect_to_node_id, ctx, callbacks)
        if (connectTo) {
          const targetNode = useWorkflowStore.getState().wfNodes.find((n) => n.id === connectTo)
          const normSlot = normalizeSlotKey(typeof (a.slot ?? a.input_key) === 'string' ? (a.slot ?? a.input_key) : undefined, targetNode)
          if (normSlot) wf.bindWfInputSource(connectTo, normSlot, srcWfId)
          else wf.connectWfEdge(srcWfId, connectTo)
          ctx.affectedNodeIds.push(connectTo)
          ctx.focusNodeId = connectTo
          setCameraIntent(ctx, 'wire', [srcWfId, connectTo])
        } else {
          setCameraIntent(ctx, 'create', [srcWfId])
        }
        ctx.appliedTools.push('canvas.add_material_node')
        toolResultSummary = `已拉取 ${h}「${mat.title}」`
        ctx.reply = toolResultSummary
        stepLabel = `拉取「${mat.title}」`
        break
      }

      /* ===================== 5. 打开/创建平台工具面板（选项 A） ===================== */
      case 'canvas_open_tool': {
        const rawTool = String(a.tool_id || 'image.process').trim()
        const alias = TOOL_ALIASES[rawTool.toLowerCase()]
        const toolId = alias ? alias.id : VALID_TOOL_IDS.has(rawTool) ? rawTool : 'image.process'
        const effectiveSubTool = typeof a.sub_tool === 'string' ? a.sub_tool : alias?.sub
        const openMask = Boolean(a.open_spatial_mask)

        if (toolId === 'edit.timeline') {
          useWorkspaceStore.getState().toggleTimeline(true)
          const existingEdit = useWorkflowStore.getState().wfNodes.find((n) => n.toolId === 'edit.timeline')
          if (existingEdit) {
            callbacks.openToolPanel(existingEdit.id, { openTimeline: true })
          }
          actuallyMutated = true
          ctx.appliedTools.push('canvas.open_tool')
          toolResultSummary = '已打开剪辑台时间线面板'
          ctx.reply = toolResultSummary
          stepLabel = '打开剪辑台'
          break
        }

        let targetId = a.target ? resolveNodeId(a.target, ctx, callbacks) : ''
        let targetNode = targetId ? useWorkflowStore.getState().wfNodes.find((n) => n.id === targetId && n.type === 'tool') : undefined

        if (!targetNode || targetNode.toolId !== toolId) {
          const toolDef = findToolById(toolId)
          if (!toolDef) break
          const srcId = a.source
            ? resolveSourceOrMaterialId(a.source, ctx, callbacks) || null
            : targetId && useWorkflowStore.getState().wfNodes.some((n) => n.id === targetId)
              ? targetId
              : null
          const newId = wf.appendToolNode(srcId, toolDef)
          registerNewHandle(newId, ctx)
          ctx.lastCreatedNodeId = newId
          ctx.lastCreatedToolId = toolId
          ctx.createdNodeIds.push(newId)
          if (srcId) ctx.affectedNodeIds.push(srcId)
          targetId = newId
          targetNode = useWorkflowStore.getState().wfNodes.find((n) => n.id === newId)
        }

        if (!targetNode) break
        let panelLabel = targetNode.title
        if (effectiveSubTool && (toolId === 'image.process' || toolId === 'video.process')) {
          const sub = getProcessSubTools(toolId).find((s) => s.id === effectiveSubTool)
          if (sub) {
            wf.selectProcessSubTool(targetId, sub)
            panelLabel = sub.label
          }
        }
        if (typeof a.label === 'string' && a.label.trim()) {
          panelLabel = a.label.trim()
          useWorkflowStore.setState((s) => ({
            wfNodes: s.wfNodes.map((n) => (n.id === targetId ? { ...n, title: panelLabel } : n)),
          }))
        }

        ctx.lastCreatedTitle = panelLabel
        ctx.focusNodeId = targetId
        ctx.affectedNodeIds.push(targetId)
        actuallyMutated = true
        callbacks.openToolPanel(targetId, { openSpatialPaint: openMask })
        setCameraIntent(ctx, 'create', [targetId])
        ctx.appliedTools.push('canvas.open_tool')
        toolResultSummary = `已打开 ${labelHandle(targetId, ctx)}「${panelLabel}」${openMask ? '并开启涂抹蒙版' : '面板'}`
        ctx.reply = toolResultSummary
        stepLabel = `打开「${panelLabel}」`
        break
      }

      /* ===================== 6. 本地零积分灵感参考图墙 ===================== */
      case 'canvas_inspiration_board': {
        const action = String(a.action || 'show')
        const theme = typeof a.theme === 'string' ? a.theme.trim() : ''
        const batchId = `insp_${Date.now().toString(36)}`
        const allNodes = useWorkflowStore.getState().wfNodes
        const curInspIds = flow.activeInspirationNodeIds.filter((id) => allNodes.some((n) => n.id === id))

        if (action === 'clear') {
          const keepIds = Array.isArray(a.keep_refs)
            ? a.keep_refs.map((r) => resolveInspirationRef(String(r), ctx, callbacks)).filter(Boolean)
            : []
          const removed = wf.clearInspirationCards(keepIds)
          const remaining = curInspIds.filter((id) => !removed.includes(id))
          if (remaining.length) flow.setInspirationState(remaining, flow.activeInspirationGroupId)
          else flow.clearInspirationState()
          actuallyMutated = removed.length > 0
          ctx.appliedTools.push('canvas.inspiration_board')
          toolResultSummary = removed.length
            ? `已清理 ${removed.length} 张未连线灵感参考图`
            : '当前没有可清理的灵感参考图'
          ctx.reply = toolResultSummary
          stepLabel = '清理灵感图'
          break
        }

        if (action === 'refresh') {
          const keepIds = Array.isArray(a.keep_refs)
            ? a.keep_refs.map((r) => resolveInspirationRef(String(r), ctx, callbacks)).filter(Boolean)
            : []
          const wiredIds = new Set(useWorkflowStore.getState().wfEdges.map((e) => e.from))
          const effectiveKeep = curInspIds.filter((id) => keepIds.includes(id) || wiredIds.has(id))
          wf.clearInspirationCards(effectiveKeep)

          const addCount = typeof a.add_count === 'number' && a.add_count > 0 ? Math.min(4, Math.round(a.add_count)) : 0
          const targetTotal = typeof a.count === 'number' && a.count > 0
            ? Math.max(effectiveKeep.length + 1, Math.min(8, Math.round(a.count)))
            : Math.max(effectiveKeep.length + 1, Math.min(8, (curInspIds.length || 4) + addCount))
          const needNew = Math.max(1, targetTotal - effectiveKeep.length)

          const cards = pickInspirationCards({
            theme,
            count: needNew,
            excludeIds: flow.inspirationPoolShownIds,
          })

          // 围绕保留卡片（或画布空白区）重新整齐排版
          const anchorNodes = useWorkflowStore.getState().wfNodes.filter((n) => effectiveKeep.includes(n.id))
          const origin = anchorNodes.length
            ? { x: Math.min(...anchorNodes.map((n) => n.x)), y: Math.min(...anchorNodes.map((n) => n.y)) }
            : computeBlankAreaOrigin(useWorkflowStore.getState().wfNodes)

          const cols = Math.min(4, Math.max(2, Math.ceil(Math.sqrt(effectiveKeep.length + cards.length))))
          const colW = 280
          const rowH = 200
          const newIds: string[] = []
          effectiveKeep.forEach((id, idx) => {
            wf.moveWfNodes([{ id, x: origin.x + (idx % cols) * colW, y: origin.y + Math.floor(idx / cols) * rowH }])
          })
          cards.forEach((card, i) => {
            const slotIdx = effectiveKeep.length + i
            const nid = wf.addInspirationCardNode(
              { title: card.title, url: card.url, styleTag: card.styleTag, promptHint: card.promptHint, batchId },
              { x: origin.x + (slotIdx % cols) * colW, y: origin.y + Math.floor(slotIdx / cols) * rowH },
            )
            registerNewHandle(nid, ctx)
            newIds.push(nid)
            ctx.createdNodeIds.push(nid)
          })
          const finalIds = [...effectiveKeep, ...newIds]
          let grpId = flow.activeInspirationGroupId
          if (grpId && useWorkflowStore.getState().wfGroups.some((g) => g.id === grpId)) {
            newIds.forEach((id) => wf.moveWfNodeToGroup(id, grpId!))
          } else {
            grpId = wf.groupWfNodes(finalIds, '灵感参考', { skipUndo: true })
          }
          flow.setInspirationState(finalIds, grpId, cards.map((c) => c.id))
          ctx.affectedNodeIds.push(...finalIds)
          ctx.focusNodeId = finalIds[0] || null
          setCameraIntent(ctx, 'inspiration', finalIds)
          actuallyMutated = true
          ctx.appliedTools.push('canvas.inspiration_board')
          toolResultSummary = `已保留 ${effectiveKeep.length} 张并换新 ${newIds.length} 张灵感图（共 ${finalIds.length} 张）`
          ctx.reply = toolResultSummary
          stepLabel = `换一批灵感(${finalIds.length})`
          break
        }

        // show | add_more
        const isAddMore = action === 'add_more' && curInspIds.length > 0
        const count = typeof a.count === 'number' && a.count > 0
          ? Math.max(1, Math.min(8, Math.round(a.count)))
          : isAddMore
            ? (typeof a.add_count === 'number' && a.add_count > 0 ? Math.min(4, Math.round(a.add_count)) : 2)
            : 4

        const cards = pickInspirationCards({
          theme,
          count,
          excludeIds: isAddMore ? flow.inspirationPoolShownIds : [],
        })
        const existingInspNodes = useWorkflowStore.getState().wfNodes.filter((n) => curInspIds.includes(n.id))
        const origin = isAddMore && existingInspNodes.length
          ? { x: Math.min(...existingInspNodes.map((n) => n.x)), y: Math.min(...existingInspNodes.map((n) => n.y)) }
          : computeBlankAreaOrigin(useWorkflowStore.getState().wfNodes)
        const baseCount = isAddMore ? existingInspNodes.length : 0
        const cols = Math.min(4, Math.max(2, baseCount + cards.length <= 4 ? baseCount + cards.length : 3))
        const colW = 280
        const rowH = 200

        const addedIds: string[] = []
        cards.forEach((card, i) => {
          const slotIdx = baseCount + i
          const nid = wf.addInspirationCardNode(
            { title: card.title, url: card.url, styleTag: card.styleTag, promptHint: card.promptHint, batchId },
            { x: origin.x + (slotIdx % cols) * colW, y: origin.y + Math.floor(slotIdx / cols) * rowH },
          )
          registerNewHandle(nid, ctx)
          addedIds.push(nid)
          ctx.createdNodeIds.push(nid)
        })

        const finalIds = isAddMore ? [...curInspIds, ...addedIds] : addedIds
        let grpId = isAddMore ? flow.activeInspirationGroupId : null
        if (grpId && useWorkflowStore.getState().wfGroups.some((g) => g.id === grpId)) {
          addedIds.forEach((id) => wf.moveWfNodeToGroup(id, grpId!))
        } else {
          grpId = wf.groupWfNodes(finalIds, theme ? `灵感·${theme.slice(0, 6)}` : '灵感参考', { skipUndo: true })
        }
        flow.setInspirationState(finalIds, grpId, cards.map((c) => c.id))
        ctx.affectedNodeIds.push(...finalIds)
        ctx.focusNodeId = addedIds[0] || null
        setCameraIntent(ctx, 'inspiration', finalIds)
        actuallyMutated = true
        ctx.appliedTools.push('canvas.inspiration_board')
        toolResultSummary = isAddMore
          ? `已新增 ${addedIds.length} 张本地灵感图（共 ${finalIds.length} 张）`
          : `已在画布铺开 ${addedIds.length} 张${theme ? `「${theme}」` : ''}灵感参考图`
        ctx.reply = toolResultSummary
        stepLabel = isAddMore ? `追加灵感+${addedIds.length}` : `灵感墙(${addedIds.length})`
        break
      }

      /* ===================== 7. 全局跨节点检索 & 批量替换对照 ===================== */
      case 'canvas_batch_search_replace': {
        const action = String(a.action || 'find')
        const query = typeof a.query === 'string' ? a.query.trim() : ''
        const wfNodes = useWorkflowStore.getState().wfNodes.filter(
          (n) => n.type !== 'spec' && n.id !== 'n_agents' && !n.isCompareOld,
        )

        let matched: WorkflowNode[] = []
        if (Array.isArray(a.target_ids) && a.target_ids.length) {
          const ids = a.target_ids.map((x) => resolveNodeId(x, ctx, callbacks)).filter(Boolean)
          matched = wfNodes.filter((n) => ids.includes(n.id))
        } else if (query) {
          const low = query.toLowerCase()
          matched = wfNodes.filter((n) => {
            const hay = `${n.title} ${n.params?.prompt || ''} ${n.excerpt || ''} ${n.inspirationStyleTag || ''}`.toLowerCase()
            return hay.includes(low)
          })
        }

        if (!matched.length) {
          toolResultSummary = query ? `未找到包含「${query}」的节点` : '未找到匹配节点'
          ctx.reply = toolResultSummary
          break
        }

        if (action === 'find') {
          const targets = a.first_only ? [matched[0]] : matched
          const targetIds = targets.map((n) => n.id)
          wf.setSelectedWfNodeIds(targetIds)
          ctx.focusNodeId = targetIds[0]
          ctx.affectedNodeIds.push(...targetIds)
          setCameraIntent(ctx, 'preview_focus', targetIds)
          ctx.appliedTools.push('canvas.batch_search_replace')
          toolResultSummary = a.first_only
            ? `已定位首个匹配节点 ${labelHandle(targetIds[0], ctx)}「${targets[0].title}」`
            : `已找到并选中 ${targetIds.length} 个匹配节点（${targetIds.map((id) => labelHandle(id, ctx)).join(', ')}）`
          ctx.reply = toolResultSummary
          stepLabel = `找到 ${targetIds.length} 处`
          break
        }

        // batch_update_compare
        const keepOld = a.keep_old_compare !== false
        const replaceFrom = typeof a.prompt_replace_from === 'string' && a.prompt_replace_from
          ? a.prompt_replace_from
          : query
        const replaceTo = typeof a.prompt_replace_to === 'string' ? a.prompt_replace_to : ''
        const append = typeof a.prompt_append === 'string' ? a.prompt_append.trim() : ''
        const fullPrompt = typeof a.prompt === 'string' ? a.prompt : undefined

        const oldIds: string[] = []
        const newIds: string[] = []

        if (keepOld) {
          const minX = Math.min(...matched.map((n) => n.x))
          const minY = Math.min(...matched.map((n) => n.y))
          matched.forEach((orig, idx) => {
            const cloneId = `n_old_${Date.now().toString(36)}_${idx}`
            const clone: WorkflowNode = {
              ...JSON.parse(JSON.stringify(orig)),
              id: cloneId,
              title: `旧版·${orig.title}`,
              x: minX - 380,
              y: minY + idx * 210,
              materialNodeId: null,
              savedInLib: false,
              isCompareOld: true,
              status: orig.status === 'running' ? 'idle' : orig.status,
            }
            useWorkflowStore.setState((s) => ({ wfNodes: [...s.wfNodes, clone] }))
            registerNewHandle(cloneId, ctx)
            oldIds.push(cloneId)
          })
          wf.groupWfNodes(oldIds, '旧版对照', { skipUndo: true })
        }

        matched.forEach((n) => {
          const prev = n.params?.prompt || ''
          let nextPrompt = prev
          if (fullPrompt !== undefined) {
            nextPrompt = fullPrompt
          } else if (replaceFrom && replaceTo) {
            nextPrompt = prev.includes(replaceFrom) ? prev.split(replaceFrom).join(replaceTo) : `${prev}${prev ? '，' : ''}${replaceTo}`
          } else if (append) {
            nextPrompt = prev ? `${prev}，${append}` : append
          }
          if (n.type === 'tool') {
            wf.updateWfNodeParams(n.id, { prompt: nextPrompt })
          }
          newIds.push(n.id)
        })

        ctx.affectedNodeIds.push(...oldIds, ...newIds)
        ctx.focusNodeId = newIds[0]
        setCameraIntent(ctx, 'compare', [...oldIds, ...newIds])
        actuallyMutated = true
        ctx.appliedTools.push('canvas.batch_search_replace')
        toolResultSummary = keepOld
          ? `已批量更新 ${newIds.length} 个节点，并将 ${oldIds.length} 份旧版整理到左侧「旧版对照」组`
          : `已批量更新 ${newIds.length} 个节点`
        ctx.reply = toolResultSummary
        stepLabel = `批量对比(${newIds.length})`
        break
      }

      /* ===================== 8. 复制 / 实验分支 ===================== */
      case 'canvas_duplicate_node': {
        const srcId = resolveNodeId(a.target ?? a.node_id ?? '$FOCUS', ctx, callbacks)
        if (!srcId) break
        const dupId = wf.duplicateWfNode(srcId, Boolean(a.with_incoming_edges))
        if (!dupId) break
        const h = registerNewHandle(dupId, ctx)
        ctx.lastCreatedNodeId = dupId
        ctx.focusNodeId = dupId
        ctx.createdNodeIds.push(dupId)
        ctx.affectedNodeIds.push(dupId)
        actuallyMutated = true
        const patch: Record<string, any> = {}
        if (typeof a.prompt === 'string') patch.prompt = a.prompt
        if (typeof a.ratio === 'string') patch.ratio = a.ratio
        if (typeof a.resolution === 'string') patch.resolution = a.resolution
        if (typeof a.duration_sec === 'number' && Number.isFinite(a.duration_sec)) {
          patch.durationSec = Math.max(4, Math.min(15, Math.round(a.duration_sec)))
        }
        if (typeof a.model === 'string' && a.model.trim()) {
          const dupNode = useWorkflowStore.getState().wfNodes.find((n) => n.id === dupId)
          const resolvedDupModel = resolveFlowModel(a.model, dupNode?.toolId, dupNode?.kind)
          if (resolvedDupModel) {
            Object.assign(patch, buildModelParamPatch(resolvedDupModel, { ...dupNode?.params, ...patch }))
          }
        }
        if (Object.keys(patch).length) wf.updateWfNodeParams(dupId, patch)
        if (typeof a.label === 'string' && a.label.trim()) {
          ctx.lastCreatedTitle = a.label.trim()
          useWorkflowStore.setState((s) => ({
            wfNodes: s.wfNodes.map((n) => (n.id === dupId ? { ...n, title: a.label.trim() } : n)),
          }))
        }
        setCameraIntent(ctx, 'create', [dupId])
        ctx.appliedTools.push('canvas.duplicate_node')
        toolResultSummary = `已创建分支节点 ${h}`
        ctx.reply = toolResultSummary
        stepLabel = '新建分支'
        break
      }

      /* ===================== 9. 分组统一管理 ===================== */
      case 'canvas_group_manage': {
        const action = String(a.action || 'create')
        if (action === 'create') {
          let ids = Array.isArray(a.node_ids)
            ? a.node_ids.map((x) => resolveNodeId(x, ctx, callbacks)).filter(Boolean)
            : []
          if (ids.length === 0 && ctx.createdNodeIds.length >= 2) {
            ids = [...ctx.createdNodeIds]
          }
          const rawLabel = typeof a.label === 'string' && a.label.trim()
            ? a.label.trim()
            : typeof a.group === 'string' && a.group.trim() && !/^g\d+$/i.test(a.group.trim())
              ? a.group.trim()
              : ''
          const label = rawLabel || '新建分组'
          const gid = wf.groupWfNodes(ids, label, { skipUndo: true })
          if (gid) {
            tidyGroupNodesIfScattered(ids)
            actuallyMutated = true
            ctx.appliedTools.push('canvas.group_manage')
            ctx.affectedNodeIds.push(...ids)
            if (a.auto_fit !== false) setCameraIntent(ctx, 'group', ids)
            toolResultSummary = `已编组「${label}」`
            ctx.reply = toolResultSummary
            stepLabel = `编组「${label}」`
          }
        } else if (action === 'update') {
          const gid = resolveGroupId(a.group ?? a.group_id, ctx)
          const target = useWorkflowStore.getState().wfGroups.find((g) => g.id === gid)
          if (!target) {
            toolResultSummary = '未找到对应分组'
            ctx.reply = toolResultSummary
            break
          }
          const prevMemberIds = [...target.nodeIds]
          const addedIds: string[] = []
          if (typeof a.label === 'string' && a.label.trim()) wf.renameWfGroup(target.id, a.label.trim())
          if (Array.isArray(a.add_ids)) {
            for (const nid of a.add_ids) {
              const rid = resolveNodeId(nid, ctx, callbacks)
              if (rid) {
                wf.moveWfNodeToGroup(rid, target.id)
                if (!prevMemberIds.includes(rid) && !addedIds.includes(rid)) addedIds.push(rid)
              }
            }
          }
          if (Array.isArray(a.remove_ids)) {
            for (const nid of a.remove_ids) {
              const rid = resolveNodeId(nid, ctx, callbacks)
              if (rid) wf.moveWfNodeToGroup(rid, null)
            }
          }
          if (addedIds.length > 0) {
            const stNow = useWorkflowStore.getState()
            const prevMembers = stNow.wfNodes.filter(
              (n) => prevMemberIds.includes(n.id) && n.type !== 'spec' && n.id !== 'n_agents',
            )
            if (prevMembers.length > 0) {
              const prevMinY = Math.min(...prevMembers.map((n) => n.y))
              const prevMaxY = Math.max(...prevMembers.map((n) => n.y))
              if (prevMaxY - prevMinY <= 80) {
                let cursorRight = Math.max(...prevMembers.map((n) => n.x + estimateNodeBox(n).w))
                const rowY = Math.round(prevMinY)
                const updates: Array<{ id: string; x: number; y: number }> = []
                const placedTemp: Array<{ x: number; y: number; w: number; h: number; id: string }> = []
                for (const aid of addedIds) {
                  const hasEdge = stNow.wfEdges.some((e) => e.from === aid || e.to === aid)
                  const addedNode = stNow.wfNodes.find((n) => n.id === aid)
                  if (!addedNode || hasEdge) continue
                  const ab = estimateNodeBox(addedNode)
                  const candX = Math.round(cursorRight + 96)
                  const candY = rowY
                  const padX = 88
                  const padY = 88
                  const collidesExisting = stNow.wfNodes
                    .filter((n) => n.type !== 'spec' && n.id !== 'n_agents' && n.id !== aid)
                    .some((n) => {
                      const nb = estimateNodeBox(n)
                      return candX < n.x + nb.w + padX && candX + ab.w + padX > n.x && candY < n.y + nb.h + padY && candY + ab.h + padY > n.y
                    })
                  const collidesTemp = placedTemp.some(
                    (p) => candX < p.x + p.w + padX && candX + ab.w + padX > p.x && candY < p.y + p.h + padY && candY + ab.h + padY > p.y,
                  )
                  if (!collidesExisting && !collidesTemp) {
                    updates.push({ id: aid, x: candX, y: candY })
                    placedTemp.push({ id: aid, x: candX, y: candY, w: ab.w, h: ab.h })
                    cursorRight = candX + ab.w
                  }
                }
                if (updates.length > 0) {
                  wf.moveWfNodes(updates, false)
                }
              }
            }
          }
          const updatedGroup = useWorkflowStore.getState().wfGroups.find((g) => g.id === target.id)
          if (updatedGroup && updatedGroup.nodeIds.length >= 2) {
            tidyGroupNodesIfScattered(updatedGroup.nodeIds)
          }
          if (typeof a.collapsed === 'boolean') {
            const curCollapsed = Boolean(useWorkflowStore.getState().collapsedGroups[target.id])
            if (curCollapsed !== a.collapsed) wf.toggleWfGroupCollapse(target.id)
          }
          actuallyMutated = true
          ctx.appliedTools.push('canvas.group_manage')
          const name = typeof a.label === 'string' && a.label.trim() ? a.label.trim() : target.label
          toolResultSummary = `已更新分组「${name}」`
          ctx.reply = toolResultSummary
          stepLabel = `更新组「${name}」`
        } else if (action === 'ungroup') {
          const gid = resolveGroupId(a.group ?? a.group_id, ctx)
          const target = useWorkflowStore.getState().wfGroups.find((g) => g.id === gid)
          if (target) {
            wf.ungroupWfGroup(target.id)
            actuallyMutated = true
            ctx.appliedTools.push('canvas.group_manage')
            toolResultSummary = `已解散「${target.label}」`
            ctx.reply = toolResultSummary
            stepLabel = `解散「${target.label}」`
          }
        }
        break
      }

      /* ===================== 10. 选中 / 视口 / 撤销 / 安全闸门 / 澄清 ===================== */
      case 'canvas_select_nodes': {
        const mode = String(a.mode || 'replace')
        const rawIds = Array.isArray(a.node_ids) ? a.node_ids : []
        const selectAll = mode === 'all' || rawIds.some(isAllSelector)
        const ids = selectAll
          ? useWorkflowStore.getState().wfNodes
              .filter((n) => n.type !== 'spec' && n.id !== 'n_agents')
              .map((n) => n.id)
          : rawIds.map((x) => resolveNodeId(x, ctx, callbacks)).filter(Boolean)
        if (mode === 'clear') {
          wf.setSelectedWfNodeIds([])
          toolResultSummary = '已清空选中'
          stepLabel = '清空选中'
        } else if (selectAll) {
          wf.setSelectedWfNodeIds(ids)
          if (ids.length) ctx.focusNodeId = ids[0]
          toolResultSummary = ids.length ? `已全选 ${ids.length} 个节点` : '画布暂无可选节点'
          stepLabel = `全选 ${ids.length}`
        } else if (mode === 'add') {
          const cur = useWorkflowStore.getState().selectedWfNodeIds
          wf.setSelectedWfNodeIds(Array.from(new Set([...cur, ...ids])))
          if (ids.length) ctx.focusNodeId = ids[ids.length - 1]
          toolResultSummary = `已追加选中 ${ids.length} 个节点`
          stepLabel = `选中 +${ids.length}`
        } else {
          wf.setSelectedWfNodeIds(ids)
          if (ids.length) {
            ctx.focusNodeId = ids[0]
            setCameraIntent(ctx, 'preview_focus', ids)
          }
          if (ids.length === 1) {
            const picked = useWorkflowStore.getState().wfNodes.find((n) => n.id === ids[0])
            const emptyHint = picked?.type === 'tool' && !picked.params?.prompt?.trim() ? '（请继续说提示词内容）' : ''
            toolResultSummary = `已定位 ${labelHandle(ids[0], ctx)}「${picked?.title || ids[0]}」${emptyHint}`
            stepLabel = `定位 ${labelHandle(ids[0], ctx)}`
          } else {
            toolResultSummary = `已选中 ${ids.length} 个节点`
            stepLabel = `选中 ${ids.length}`
          }
        }
        ctx.reply = toolResultSummary
        ctx.affectedNodeIds.push(...ids)
        ctx.appliedTools.push('canvas.select_nodes')
        break
      }

      /* ===================== 10.5 只读节点详情观察（ReAct 先读后改） ===================== */
      case 'canvas_inspect_nodes': {
        const stNodes = useWorkflowStore.getState().wfNodes.filter(
          (n) => n.type !== 'spec' && n.id !== 'n_agents',
        )
        const rawIds = normalizeHandleList(a.node_ids)
        let targetNodes: WorkflowNode[] = []
        if (rawIds.length === 0 || rawIds.some(isAllSelector)) {
          const fid = ctx.focusNodeId || flow.focusNodeId
          const ordered = [...stNodes].sort((x, y) => (x.id === fid ? -1 : y.id === fid ? 1 : 0))
          targetNodes = ordered.slice(0, 8)
        } else {
          const ids = rawIds.map((x) => resolveNodeId(x, ctx, callbacks)).filter(Boolean)
          targetNodes = stNodes.filter((n) => ids.includes(n.id))
        }
        if (!targetNodes.length) {
          toolResultSummary = 'ERROR: 未找到可查询的节点'
          ctx.reply = '未找到可查询的节点'
          break
        }
        const edges = useWorkflowStore.getState().wfEdges
        const details = targetNodes.map((n) => {
          const h = labelHandle(n.id, ctx)
          const up = edges
            .filter((e) => e.to === n.id)
            .map((e) => labelHandle(e.from, ctx))
            .join(',')
          const parts = [
            `${h} 「${n.title}」 [${n.toolId || n.type}/${n.kind}]`,
          ]
          if (n.params?.model) parts.push(`model=${n.params.model}`)
          if (n.params?.ratio) parts.push(`ratio=${n.params.ratio}`)
          if (n.params?.resolution) parts.push(`res=${n.params.resolution}`)
          if (n.kind === 'VIDEO' && n.params?.durationSec) parts.push(`dur=${n.params.durationSec}s`)
          parts.push(`提示词=${n.params?.prompt?.trim() ? n.params.prompt.trim().slice(0, 600) : '(空)'}`)
          if (up) parts.push(`上游=${up}`)
          if (n.type === 'tool') {
            const slots = getToolInputParams(n).filter((p) => !p.action).map((p) => `${p.key}(${p.label}·${p.modality})`).join('/')
            if (slots) parts.push(`可用槽位=${slots}`)
            parts.push(`可用模型=${listActiveModelsSummary(n.toolId, n.kind)}`)
          }
          return parts.join(' | ')
        })
        ctx.inspectedNodes = true
        ctx.appliedTools.push('canvas.inspect_nodes')
        toolResultSummary = details.join('\n')
        ctx.reply = `已查看 ${targetNodes.length} 个节点详情`
        stepLabel = `查看 ${targetNodes.length} 个节点`
        break
      }

      case 'canvas_fit_viewport': {
        const mode = String(a.mode || 'focus')
        if (mode === 'auto_layout') {
          if (!ctx.undoPushed && !ctx.mergeWithDraftUndo) {
            wf.pushWfUndo()
            ctx.undoPushed = true
          }
          const moved = wf.autoLayoutWorkflow({ skipUndo: true })
          actuallyMutated = moved > 0
          ctx.hasMutatedCanvas = ctx.hasMutatedCanvas || actuallyMutated
          ctx.undoStackLenAfter = useWorkflowStore.getState().wfUndoStack.length
          setCameraIntent(ctx, 'fit_all')
          toolResultSummary = moved > 0 ? `已一键整理 ${moved} 个节点的排版并适配视图` : '画布暂无可整理的节点'
          stepLabel = '一键整理'
        } else if (mode === 'fit_all') {
          setCameraIntent(ctx, 'fit_all')
          toolResultSummary = '已适应画布'
          stepLabel = '适应画布'
        } else if (mode === 'zoom_in') {
          callbacks.zoomAt(useWorkflowStore.getState().wfCam.scale + 0.22, undefined, undefined, true)
          toolResultSummary = '已放大'
          stepLabel = '放大'
        } else if (mode === 'zoom_out') {
          callbacks.zoomAt(useWorkflowStore.getState().wfCam.scale - 0.22, undefined, undefined, true)
          toolResultSummary = '已缩小'
          stepLabel = '缩小'
        } else if (mode === 'reset_zoom') {
          callbacks.zoomAt(1, undefined, undefined, true)
          toolResultSummary = '已重置 100%'
          stepLabel = '重置缩放'
        } else {
          let targets: string[] = Array.isArray(a.target_ids)
            ? a.target_ids.map((x) => resolveNodeId(x, ctx, callbacks)).filter(Boolean)
            : []
          const gRef = a.group ?? a.group_id
          if (!targets.length && typeof gRef === 'string') {
            const gid = resolveGroupId(gRef, ctx)
            const g = useWorkflowStore.getState().wfGroups.find((x) => x.id === gid)
            if (g) targets = g.nodeIds
          }
          if (targets.length) {
            setCameraIntent(ctx, 'preview_focus', targets)
            ctx.focusNodeId = targets[0]
            toolResultSummary = `已聚焦 ${targets.map((id) => labelHandle(id, ctx)).join(',')}`
            stepLabel = '聚焦目标'
          } else {
            setCameraIntent(ctx, 'fit_all')
            toolResultSummary = '已适应画布'
            stepLabel = '适应画布'
          }
        }
        ctx.reply = toolResultSummary
        ctx.appliedTools.push('canvas.fit_viewport')
        break
      }

      case 'canvas_undo_redo': {
        const steps = Math.max(1, Math.min(5, Number(a.steps) || 1))
        const isRedo = String(a.action) === 'redo'
        for (let i = 0; i < steps; i++) {
          if (isRedo) wf.redoWorkflow()
          else wf.undoWorkflow()
        }
        ctx.appliedTools.push('canvas.undo_redo')
        toolResultSummary = isRedo ? '已重做' : '已撤销'
        ctx.reply = toolResultSummary
        stepLabel = toolResultSummary
        break
      }

      case 'canvas_prepare_run': {
        const rawIds = Array.isArray(a.node_ids) ? a.node_ids : []
        const runAll = rawIds.some(isAllSelector)
        const nodes = runAll
          ? useWorkflowStore.getState().wfNodes.filter(
              (n) => n.type === 'tool' && !n.isInspiration && !n.isCompareOld,
            )
          : (() => {
              const ids = rawIds.map((x) => resolveNodeId(x, ctx, callbacks)).filter(Boolean)
              return useWorkflowStore.getState().wfNodes.filter((n) => ids.includes(n.id) && n.type === 'tool')
            })()
        if (!nodes.length) {
          toolResultSummary = '没有可运行的工具节点'
          ctx.reply = toolResultSummary
          break
        }
        const targetIds = nodes.map((n) => n.id)
        const estCredits = nodes.reduce((sum, n) => sum + (n.params?.cost || 0), 0)
        flow.setReadyRunIds(targetIds)
        flow.setDangerPreviewIds([])
        const msg = `准备运行 ${targetIds.length} 个节点（约 ${estCredits} 积分），说「确认」执行`
        flow.setPendingConfirm({
          kind: 'run',
          nodeIds: targetIds,
          message: msg,
          confirmLabel: '确认运行',
          onConfirm: () => {
            targetIds.forEach((id) => useWorkflowStore.getState().requestRunWfToolNode(id))
          },
        })
        setCameraIntent(ctx, 'wire', targetIds)
        ctx.affectedNodeIds.push(...targetIds)
        ctx.focusNodeId = targetIds[0]
        ctx.confirming = true
        toolResultSummary = msg
        ctx.reply = msg
        ctx.appliedTools.push('canvas.prepare_run')
        stepLabel = '待确认运行'
        break
      }

      case 'canvas_delete_nodes': {
        const rawIds = Array.isArray(a.node_ids) ? a.node_ids : []
        const clearAll = a.clear_all === true || rawIds.some(isAllSelector)
        const valid = clearAll
          ? useWorkflowStore.getState().wfNodes
              .filter((n) => n.type !== 'spec' && n.id !== 'n_agents')
              .map((n) => n.id)
          : (() => {
              const ids = rawIds.map((x) => resolveNodeId(x, ctx, callbacks)).filter(Boolean)
              return ids.filter((id) =>
                useWorkflowStore.getState().wfNodes.some((n) => n.id === id && n.type !== 'spec' && n.id !== 'n_agents'),
              )
            })()
        if (!valid.length) {
          toolResultSummary = clearAll ? '画布已经是空的' : '未找到可删除的节点'
          ctx.reply = toolResultSummary
          break
        }
        flow.setDangerPreviewIds(valid)
        flow.setReadyRunIds([])
        const msg = clearAll
          ? `确认清空画布（删除全部 ${valid.length} 个标红节点）？说「确认」删除`
          : `确认删除 ${valid.length} 个标红节点？说「确认」删除`
        flow.setPendingConfirm({
          kind: 'delete',
          nodeIds: valid,
          message: msg,
          confirmLabel: clearAll ? '确认清空' : '确认删除',
          onConfirm: () => {
            useWorkflowStore.getState().deleteWfNodes(valid)
          },
        })
        setCameraIntent(ctx, clearAll ? 'fit_all' : 'wire', valid)
        ctx.affectedNodeIds.push(...valid)
        ctx.confirming = true
        toolResultSummary = msg
        ctx.reply = msg
        ctx.appliedTools.push('canvas.delete_nodes')
        stepLabel = clearAll ? '待确认清空' : '待确认删除'
        break
      }

      case 'flow_clarify': {
        const q = typeof a.question === 'string' && a.question.trim() ? a.question.trim() : '你指的是哪一个？'
        const cands = Array.isArray(a.candidate_node_ids)
          ? a.candidate_node_ids.map((x) => resolveNodeId(x, ctx, callbacks)).filter(Boolean)
          : []
        const badgeMap: Record<string, number> = {}
        cands.forEach((id, i) => {
          badgeMap[id] = i + 1
        })
        flow.setCandidateBadges(badgeMap)
        if (cands.length) {
          setCameraIntent(ctx, 'wire', cands)
          ctx.affectedNodeIds.push(...cands)
        }
        toolResultSummary = `已反问澄清：${q}`
        ctx.reply = q
        ctx.clarifying = true
        ctx.appliedTools.push('flow.clarify')
        stepLabel = '反问澄清'
        break
      }

      /* ===================== 兼容旧别名 ===================== */
      case 'canvas_connect_nodes':
        return executeSingleFlowToolCall(
          { ...tc, name: 'canvas_rewire_input', arguments: { target: a.to_node_id || '$FOCUS', action: 'add', from_new: a.from_node_id, slot: a.input_key } },
          ctx,
          callbacks,
        )
      case 'canvas_disconnect_nodes':
        return executeSingleFlowToolCall(
          { ...tc, name: 'canvas_rewire_input', arguments: { target: a.to_node_id, action: 'remove', from_old: a.from_node_id } },
          ctx,
          callbacks,
        )
      case 'canvas_group_nodes':
        return executeSingleFlowToolCall({ ...tc, name: 'canvas_group_manage', arguments: { ...a, action: 'create' } }, ctx, callbacks)
      case 'canvas_update_group':
        return executeSingleFlowToolCall({ ...tc, name: 'canvas_group_manage', arguments: { ...a, action: 'update', group: a.group_id, label: a.rename } }, ctx, callbacks)
      case 'canvas_ungroup':
        return executeSingleFlowToolCall({ ...tc, name: 'canvas_group_manage', arguments: { ...a, action: 'ungroup', group: a.group_id } }, ctx, callbacks)

      default:
        break
    }
  }

  if (isMutating) {
    if (!ctx.undoPushed && !ctx.mergeWithDraftUndo) {
      wf.pushWfUndo()
      ctx.undoPushed = true
    }
    wf.runWfTransaction(execInner, undefined, { skipUndo: true })
    if (actuallyMutated) ctx.hasMutatedCanvas = true
    ctx.undoStackLenAfter = useWorkflowStore.getState().wfUndoStack.length
  } else {
    execInner()
  }

  if (tc.name !== 'canvas_run_steps') {
    const callId = tc.id || `tc_${ctx.executedToolCalls.length + 1}`
    ctx.executedToolCalls.push({
      id: callId,
      name: tc.name,
      arguments: a,
      result: toolResultSummary,
    })
    if (toolResultSummary.startsWith('ERROR:')) {
      ctx.failedSteps.push({
        id: callId,
        tool: tc.name,
        args: a,
        reason: toolResultSummary,
      })
    }
  }

  return { stepLabel, mutated: actuallyMutated }
}

export function finalizeStreamExec(
  ctx: FlowStreamExecContext,
  serverReply: string,
  callbacks: FlowCanvasCallbacks,
): ExecuteResult {
  const flow = useFlowVoiceStore.getState()
  if (ctx.focusNodeId) {
    flow.setFocusNodeId(ctx.focusNodeId)
  }
  if (ctx.cameraIntent !== 'none') {
    const intent = ctx.cameraIntent
    const ids = [...ctx.autoFocusIds]
    window.requestAnimationFrame(() => callbacks.applyCameraIntent(intent, ids))
  }
  const finalReply = ctx.appliedTools.length > 0
    ? (ctx.reply || (serverReply || '').trim() || '已完成')
    : ((serverReply || '').trim() || ctx.reply || '已完成')
  const diffParts: string[] = []
  if (ctx.createdNodeIds.length) {
    diffParts.push(`新建 ${ctx.createdNodeIds.map((id) => labelHandle(id, ctx)).join(',')}`)
  }
  if (ctx.appliedTools.length) {
    diffParts.push(`${ctx.appliedTools.join('+')} → ${finalReply}`)
  }
  const diffSummary = diffParts.join(' | ')
  if (ctx.appliedTools.length) {
    flow.pushRecentAction(diffSummary)
    flow.setLastTurnDiff(diffSummary)
  }
  return {
    reply: finalReply,
    appliedTools: [...ctx.appliedTools],
    executedToolCalls: [...ctx.executedToolCalls],
    failedSteps: [...ctx.failedSteps],
    diffSummary,
    canvasExecMs: Math.round(performance.now() - ctx.t0),
    clarifying: ctx.clarifying,
    confirming: ctx.confirming,
    createdNodeIds: Array.from(new Set(ctx.createdNodeIds)),
    affectedNodeIds: Array.from(new Set(ctx.affectedNodeIds)),
    lastCreatedNodeId: ctx.lastCreatedNodeId,
    lastCreatedToolId: ctx.lastCreatedToolId,
    lastCreatedTitle: ctx.lastCreatedTitle,
    focusNodeId: ctx.focusNodeId,
    undoStackLenAfter: ctx.undoStackLenAfter,
    inspectedNodes: ctx.inspectedNodes,
    hasMutatedCanvas: ctx.hasMutatedCanvas,
  }
}

export function executeFlowToolCalls(
  calls: FlowToolCall[],
  serverReply: string,
  callbacks: FlowCanvasCallbacks,
): ExecuteResult {
  const digest = callbacks.getViewportDigest()
  const ctx = createStreamExecContext({
    handleMap: digest.handle_map,
    groupHandleMap: digest.group_handle_map,
  })
  for (const tc of calls || []) {
    executeSingleFlowToolCall(tc, ctx, callbacks)
  }
  return finalizeStreamExec(ctx, serverReply, callbacks)
}
