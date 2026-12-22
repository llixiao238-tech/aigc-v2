import { create } from 'zustand'
import { api } from '../../../api/client'
import {
  MODALITY_COLOR,
  findToolById,
  isProcessTool,
  resolveProcessSubTool,
  type AtomicToolDef,
  type ModalityKind,
  type ProcessSubToolDef,
} from '../../workspace/atomicTools'
import { findModelCatalogItem } from '../../workspace/modelCatalog'
import {
  getToolInputParams,
  inputBindingIds,
  nodeMatchesModality,
  resolveInputBindings,
} from '../../workspace/toolInputs'
import {
  getNodeModality,
  getPrimaryTake,
  getSingleRecipeSnapshot,
} from '../../workspace/types'
import type {
  FlowAgentMeta,
  FlowCanvasGroup,
  FlowCanvasNode,
  FlowGraphPayload,
  FlowNodeTake,
  FlowVersionSummary,
  ServerNodeRunState,
  SingleNodeRecipeSnapshot,
  WorkflowCamera,
  WorkflowEdge,
  WorkflowNodeParams,
  WorkspaceNode,
} from '../types'
import { computeGroupFrameRect } from '../utils/cameraFraming'
import { computeUpstreamSignature, getVaultPointerId, hasGroupPairRelation } from '../utils/nodeDerivation'
import { useCanvasUiStore } from './canvasUiStore'
import { useCanvasVaultStore } from './canvasVaultStore'

interface GraphUndoSnapshot {
  nodes: FlowCanvasNode[]
  edges: WorkflowEdge[]
  groups: FlowCanvasGroup[]
}

const MAX_TAKES_PER_NODE = 12

function recordNodeTake(
  node: FlowCanvasNode,
  entry: { url: string; fileRef?: string; prompt?: string; model?: string; cost?: number },
): Partial<FlowCanvasNode> {
  const url = entry.url || node.outputUrl || ''
  const fileRef = entry.fileRef || node.outputFileRef || ''
  if (!url) return {}
  const prev = Array.isArray(node.takes) ? [...node.takes] : []
  // 首次追加前，若节点已有旧产物但尚未入栈，自动补录为 Take 1，防止覆盖丢失
  if (prev.length === 0 && node.outputUrl && (node.outputUrl !== url || (node.outputFileRef && node.outputFileRef !== fileRef))) {
    prev.push({
      id: `tk_init_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      url: node.outputUrl,
      fileRef: node.outputFileRef || undefined,
      prompt: node.params?.prompt,
      model: node.params?.model,
      cost: node.lastCost,
      createdAt: new Date(node.outputUpdatedAt || Date.now() - 1000).toISOString(),
    })
  }
  const existing = prev.find((t) => (fileRef && t.fileRef === fileRef) || t.url === url)
  let activeTakeId: string
  let nextTakes: FlowNodeTake[]
  if (existing) {
    activeTakeId = existing.id
    nextTakes = prev
  } else {
    const newTake: FlowNodeTake = {
      id: `tk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      url,
      fileRef: fileRef || undefined,
      prompt: entry.prompt ?? node.params?.prompt,
      model: entry.model ?? node.params?.model,
      cost: entry.cost,
      createdAt: new Date().toISOString(),
    }
    activeTakeId = newTake.id
    nextTakes = [...prev, newTake].slice(-MAX_TAKES_PER_NODE)
  }
  return {
    outputUrl: url,
    outputFileRef: fileRef || node.outputFileRef,
    takes: nextTakes,
    activeTakeId,
    outputUpdatedAt: Date.now(),
  }
}

interface GraphLoadResp {
  projectId: number
  graphJson: string | null
  version?: number
  updatedAt?: string | null
  nodeRuns?: Record<string, ServerNodeRunState>
}

const MAX_UNDO = 40
const SAVE_DEBOUNCE_MS = 420

let saveTimer: number | null = null
let sseSource: EventSource | null = null
let sseReconnectTimer: number | null = null
let inTxDepth = 0
let txDirty = false
const progressTimers = new Map<string, number>()

export function estimateFlowNodeBox(
  n: Pick<FlowCanvasNode, 'id' | 'type' | 'toolId' | 'w' | 'h' | 'params' | 'isInspiration'>,
  expanded = false,
): { w: number; h: number } {
  if (typeof document !== 'undefined' && n.id) {
    const el = document.getElementById(`fcnode_${n.id}`)
    if (el && el.offsetWidth > 0 && el.offsetHeight > 0) {
      return { w: el.offsetWidth, h: el.offsetHeight }
    }
  }
  if (n.type === 'tool') {
    const w = n.w || 412
    const h = n.h || (expanded ? 470 : 284)
    return { w, h }
  }
  const w = n.w || (n.isInspiration ? 340 : 380)
  const h = n.h || Math.round((w * 9) / 16)
  return { w, h }
}

function boxesOverlap(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number },
  gap = 28,
): boolean {
  return !(
    a.x + a.w + gap <= b.x ||
    b.x + b.w + gap <= a.x ||
    a.y + a.h + gap <= b.y ||
    b.y + b.h + gap <= a.y
  )
}

export function findFreeFlowPosition(
  existing: FlowCanvasNode[],
  prefer: { x: number; y: number },
  box: { w: number; h: number },
  gap = 32,
): { x: number; y: number } {
  const rects = existing.map((n) => {
    const b = estimateFlowNodeBox(n)
    return { x: n.x, y: n.y, w: b.w, h: b.h }
  })
  const fits = (x: number, y: number) =>
    !rects.some((r) => boxesOverlap({ x, y, w: box.w, h: box.h }, r, gap))

  const sx = Math.round(prefer.x)
  const sy = Math.round(prefer.y)
  if (fits(sx, sy)) return { x: sx, y: sy }

  const stepX = box.w + gap + 12
  const stepY = box.h + gap + 16
  for (let ring = 1; ring <= 10; ring++) {
    for (let dy = -ring; dy <= ring; dy++) {
      for (let dx = -ring; dx <= ring; dx++) {
        if (Math.abs(dx) !== ring && Math.abs(dy) !== ring) continue
        const cx = sx + dx * stepX
        const cy = sy + dy * stepY
        if (fits(cx, cy)) return { x: cx, y: cy }
      }
    }
  }
  return { x: sx + 80, y: sy + 80 }
}

export function findFreeFlowBatchPositions(
  existing: FlowCanvasNode[],
  count: number,
  box: { w: number; h: number },
  opts?: { cols?: number; gapX?: number; gapY?: number; prefer?: { x: number; y: number } },
): Array<{ x: number; y: number }> {
  const cols = Math.max(1, opts?.cols || Math.min(3, count))
  const gapX = opts?.gapX ?? 34
  const gapY = opts?.gapY ?? 40
  const rows = Math.ceil(count / cols)
  const totalW = cols * box.w + (cols - 1) * gapX
  const totalH = rows * box.h + (rows - 1) * gapY
  const prefer = opts?.prefer || { x: 180, y: 160 }
  const anchor = findFreeFlowPosition(existing, prefer, { w: totalW, h: totalH }, 40)
  const out: Array<{ x: number; y: number }> = []
  for (let i = 0; i < count; i++) {
    const r = Math.floor(i / cols)
    const c = i % cols
    out.push({
      x: Math.round(anchor.x + c * (box.w + gapX)),
      y: Math.round(anchor.y + r * (box.h + gapY)),
    })
  }
  return out
}

function wouldCreateCycle(edges: WorkflowEdge[], from: string, to: string): boolean {
  if (from === to) return true
  const adj = new Map<string, string[]>()
  for (const e of edges) {
    const list = adj.get(e.from) || []
    list.push(e.to)
    adj.set(e.from, list)
  }
  const visited = new Set<string>()
  const stack = [to]
  while (stack.length) {
    const cur = stack.pop()!
    if (cur === from) return true
    if (visited.has(cur)) continue
    visited.add(cur)
    const nexts = adj.get(cur) || []
    for (const n of nexts) stack.push(n)
  }
  return false
}

function parseGraphPayload(raw: string | null): Partial<FlowGraphPayload> | null {
  if (!raw || !raw.trim()) return null
  try {
    return JSON.parse(raw) as Partial<FlowGraphPayload>
  } catch {
    return null
  }
}

function defaultNodeParams(tool: AtomicToolDef, override?: { model?: string; cost?: number }): WorkflowNodeParams {
  const model = override?.model || tool.defaultModel
  const sub = isProcessTool(tool.id) ? resolveProcessSubTool(tool.id, undefined) : null
  const isVideo = tool.kind === 'VIDEO'
  return {
    model,
    ratio: '16:9',
    resolution: isVideo ? '768P' : '2K',
    durationSec: isVideo ? 5 : undefined,
    audioOn: isVideo ? true : undefined,
    prompt: '',
    cost: override?.cost ?? sub?.cost ?? tool.cost,
    refs: [],
    inputs: {},
    skills: [],
    extra: sub ? { subTool: sub.id } : {},
  }
}

interface CanvasGraphState {
  projectId: number | null
  version: number
  saving: boolean
  lastSavedAt: string | null
  sseConnected: boolean
  versions: FlowVersionSummary[]

  nodes: FlowCanvasNode[]
  edges: WorkflowEdge[]
  groups: FlowCanvasGroup[]
  cam: WorkflowCamera
  collapsedGroups: Record<string, boolean>

  selectedIds: string[]
  expandedIds: string[]
  inputPanelOpen: Record<string, boolean>
  clipboard: FlowCanvasNode[]
  undoStack: GraphUndoSnapshot[]
  redoStack: GraphUndoSnapshot[]

  /** 镜头动效事件流：供 CanvasStage 执行光学直线平滑运镜 */
  cameraRequestSeq: number
  cameraRequest: {
    kind: 'fit_all' | 'focus' | 'focus_group' | 'zoom_in' | 'zoom_out' | 'reset_zoom' | 'set'
    nodeIds?: string[]
    groupId?: string
    cam?: WorkflowCamera
    instant?: boolean
    /** 若当前已在目标视野内，是否二次双击智能回退到上一视野或 100% */
    toggleReturn?: boolean
    /** 二次双击锚点（屏幕坐标） */
    anchorClient?: { x: number; y: number }
    /** 若当前已聚焦在目标视野内，优先执行深化回调（例如升级进入全屏 Hero 预览） */
    onAlreadyFocused?: () => void
  } | null

  /** 镜头锁定后的瞬时光学微脉冲反馈（极简黑白呼吸环） */
  framedPulse: { kind: 'group' | 'node'; ids: string[]; seq: number } | null
  triggerFramedPulse: (kind: 'group' | 'node', ids: string[]) => void

  /** 分组内多视频同步重播信号（能力推导：任意含 >=2 视频的分组均可触发） */
  syncPlaySeq: number
  syncPlayGroupId: string | null

  // 服务端加载、持久化、SSE 与版本历史
  loadGraph: (projectId: number, materials: WorkspaceNode[]) => Promise<void>
  persistGraph: (opts?: { immediate?: boolean; force?: boolean }) => Promise<void>
  connectSse: (projectId: number) => void
  disconnectSse: () => void
  loadVersions: () => Promise<FlowVersionSummary[]>
  createSnapshot: (label?: string, triggerType?: string) => Promise<FlowVersionSummary | null>
  restoreVersion: (versionId: number) => Promise<boolean>

  // 相机与视图
  setCam: (cam: WorkflowCamera, persist?: boolean) => void
  requestCamera: (req: NonNullable<CanvasGraphState['cameraRequest']>) => void
  setSelectedIds: (ids: string[]) => void
  toggleSelectId: (id: string) => void
  setExpandedIds: (ids: string[]) => void
  toggleExpandedId: (id: string) => void
  setInputPanelOpen: (nodeId: string, open: boolean) => void

  // 撤销/重做与原子事务
  pushUndo: () => void
  undo: () => void
  redo: () => void
  runTransaction: (fn: () => void, opts?: { skipUndo?: boolean; toast?: string }) => void

  // 节点 CRUD
  addSourceFromMaterial: (mat: WorkspaceNode, pos?: { x: number; y: number }) => string
  addInspirationNode: (
    card: { title: string; url: string; styleTag?: string; promptHint?: string; batchId?: string },
    pos?: { x: number; y: number },
  ) => string
  clearInspirationNodes: (keepIds?: string[]) => string[]
  addWebcamVideoNode: (
    opts: { title: string; fileRef: string; url: string },
    targetShotNodeId?: string | null,
  ) => string
  addToolNode: (
    tool: AtomicToolDef,
    opts?: {
      sourceNodeId?: string | null
      pos?: { x: number; y: number }
      label?: string
      model?: string
      prompt?: string
      ratio?: string
      resolution?: string
      durationSec?: number
      subTool?: string
      openPanel?: boolean
    },
  ) => string
  rebuildRecipeOnCanvas: (mat: WorkspaceNode) => string | null
  swapSourceMaterial: (nodeId: string, mat: WorkspaceNode) => boolean
  updateNode: (nodeId: string, patch: Partial<FlowCanvasNode>, opts?: { skipUndo?: boolean }) => void
  updateNodeParams: (nodeId: string, patch: Partial<WorkflowNodeParams>, opts?: { skipUndo?: boolean }) => void
  selectProcessSubTool: (nodeId: string, sub: ProcessSubToolDef) => void
  setNodeVideoMark: (nodeId: string, kind: 'in' | 'out' | 'clear', timeSec?: number) => void
  moveNodes: (updates: Array<{ id: string; x: number; y: number }>, pushUndo?: boolean) => void
  resizeNode: (nodeId: string, patch: { x?: number; y?: number; w?: number; h?: number }) => void
  duplicateNode: (nodeId: string, withIncomingEdges?: boolean) => string | null
  deleteNodes: (nodeIds: string[]) => void
  copySelected: () => void
  pasteClipboard: (at?: { x: number; y: number }) => void

  // 连线与槽位绑定
  connectEdge: (fromId: string, toId: string, slotKey?: string, moveEdgeId?: string) => boolean
  deleteEdge: (edgeId: string) => void
  bindSlotSource: (toolNodeId: string, slotKey: string, srcNodeId: string) => boolean
  unbindSlotSource: (toolNodeId: string, slotKey: string, srcNodeId: string) => void
  clearIncomingEdges: (toolNodeId: string) => void

  // 分组、草稿转正与排版
  promoteNodes: (nodeIds: string[], opts?: { skipUndo?: boolean }) => void
  detachMovedDraftNodes: (nodeIds: string[]) => void
  createGroup: (
    nodeIds: string[],
    label?: string,
    opts?: { skipUndo?: boolean; draft?: boolean; agentMeta?: FlowAgentMeta },
  ) => string | null
  renameGroup: (groupId: string, label: string) => void
  toggleGroupCollapse: (groupId: string) => void
  ungroup: (groupId: string) => void
  /** 草稿分组一键清场：仅删除组内仍为 draft 的成员，自动保留已转正节点 */
  closeDraftGroup: (groupId: string) => { removed: number; kept: number }
  autoLayout: (opts?: { nodeIds?: string[]; skipUndo?: boolean }) => number

  // 单节点多条 Take 历史栈
  selectNodeTake: (nodeId: string, takeId: string) => void
  expandTakesToDraftGroup: (nodeId: string) => string | null

  // 对比配对与分组视频同步播控（均基于统一草稿分组原语实现，零硬编码分支类型）
  createOldBranchSnapshot: (nodeIds: string[], label?: string) => FlowCanvasGroup | null
  swapCompareBranch: (groupId?: string) => boolean
  triggerGroupSyncPlay: (groupId?: string) => void
  clearCompareBranch: (groupId?: string) => void

  // 运行与入库
  runNode: (nodeId: string) => Promise<boolean>
  runNodesBatch: (nodeIds: string[]) => Promise<{ submitted: number; failed: number }>
  cancelNodeRun: (nodeId: string) => Promise<void>
  archiveNodeToVault: (nodeId: string, mode: 'new' | 'overwrite') => Promise<WorkspaceNode | null>
  applyServerRunEvent: (
    ev: 'job_submitted' | 'job_succeeded' | 'job_failed' | 'job_cancelled',
    payload: Record<string, any>,
  ) => void
}

function startSyntheticProgress(nodeId: string) {
  stopSyntheticProgress(nodeId)
  const id = window.setInterval(() => {
    const st = useCanvasGraphStore.getState()
    const node = st.nodes.find((n) => n.id === nodeId)
    if (!node || node.status !== 'running') {
      stopSyntheticProgress(nodeId)
      return
    }
    const cur = node.progress ?? 8
    const step = cur < 50 ? 6 : cur < 80 ? 3 : 1
    const next = Math.min(93, cur + step)
    useCanvasGraphStore.setState((s) => ({
      nodes: s.nodes.map((n) => (n.id === nodeId ? { ...n, progress: next } : n)),
    }))
  }, 1600)
  progressTimers.set(nodeId, id)
}

function stopSyntheticProgress(nodeId: string) {
  const t = progressTimers.get(nodeId)
  if (t != null) {
    window.clearInterval(t)
    progressTimers.delete(nodeId)
  }
}

function stopAllProgressTimers() {
  for (const t of progressTimers.values()) window.clearInterval(t)
  progressTimers.clear()
}

export const useCanvasGraphStore = create<CanvasGraphState>((set, get) => ({
  projectId: null,
  version: 0,
  saving: false,
  lastSavedAt: null,
  sseConnected: false,
  versions: [],

  nodes: [],
  edges: [],
  groups: [],
  cam: { x: 80, y: 80, scale: 1 },
  collapsedGroups: {},

  selectedIds: [],
  expandedIds: [],
  inputPanelOpen: {},
  clipboard: [],
  undoStack: [],
  redoStack: [],

  cameraRequestSeq: 0,
  cameraRequest: null,
  framedPulse: null,

  syncPlaySeq: 0,
  syncPlayGroupId: null,

  loadGraph: async (projectId, materials) => {
    stopAllProgressTimers()
    set({
      projectId,
      selectedIds: [],
      expandedIds: [],
      undoStack: [],
      redoStack: [],
    })
    try {
      const resp = await api<GraphLoadResp>(
        `/api/workshop/projects/${projectId}/workspace/workflow`,
      )
      const parsed = parseGraphPayload(resp?.graphJson || null)
      const matById = new Map(materials.map((m) => [m.id, m]))
      const nodeRuns = resp?.nodeRuns || {}

      // 彻底剔除旧版 AGENTS.md / spec 节点，规范化旧标记到统一 draft + vaultNodeId + agentMeta 模型
      const rawNodes = Array.isArray(parsed?.nodes) ? parsed!.nodes : []
      const nodes: FlowCanvasNode[] = rawNodes
        .filter((n) => n && n.type !== 'spec')
        .map((n: any) => {
          const copy: FlowCanvasNode = { ...n }
          const vaultId = getVaultPointerId(copy)
          if (vaultId != null && matById.has(vaultId)) {
            copy.vaultNodeId = vaultId
            copy.materialNodeId = vaultId
            copy.savedInLib = true
            // Copy-on-Archive：仅在画布节点缺图时补齐 URL，不强行覆盖用户在画布侧的编辑
            if (!copy.outputUrl) {
              const take = getPrimaryTake(matById.get(vaultId)!)
              if (take?.url) copy.outputUrl = take.url
              if (take?.fileRef) copy.outputFileRef = take.fileRef
            }
          } else {
            copy.vaultNodeId = null
            copy.savedInLib = false
          }

          // 向后兼容旧字段迁移到统一 draft + agentMeta
          if (copy.draft == null) {
            if (n.isInspiration || n.isCompareOld || n.isWebcamCapture) {
              copy.draft = true
            }
          }
          if (!copy.agentMeta && (n.isInspiration || n.isCompareOld || n.isWebcamCapture || n.compareOriginNodeId || n.inspirationBatchId)) {
            copy.agentMeta = {
              batchId: n.inspirationBatchId || undefined,
              originNodeId: n.compareOriginNodeId || undefined,
              hint: n.isCompareOld
                ? 'compare'
                : n.isInspiration
                  ? n.inspirationStyleTag || 'inspiration'
                  : n.isWebcamCapture
                    ? 'webcam'
                    : undefined,
            }
          }

          const run = nodeRuns[copy.id]
          if (run) {
            copy.status = run.status
            copy.jobId = run.status === 'running' ? run.jobId : null
            if (run.status === 'done' && run.outputFileRef) {
              const url = run.outputUrl || `/api/files/${run.outputFileRef}`
              Object.assign(
                copy,
                recordNodeTake(copy, {
                  url,
                  fileRef: run.outputFileRef,
                  cost: typeof run.cost === 'number' && run.cost > 0 ? run.cost : copy.lastCost,
                }),
              )
              copy.errorMsg = null
              copy.progress = 100
              if (typeof run.cost === 'number' && run.cost > 0) copy.lastCost = run.cost
            } else if (run.status === 'error') {
              copy.errorMsg = run.errorMsg || '生成失败'
              copy.progress = 0
            } else if (run.status === 'running') {
              copy.progress = Math.max(12, copy.progress || 18)
            }
          } else if (copy.type === 'tool' && copy.outputUrl && (!copy.takes || copy.takes.length === 0)) {
            copy.takes = [
              {
                id: `tk_seed_${copy.id}`,
                url: copy.outputUrl,
                fileRef: copy.outputFileRef || undefined,
                prompt: copy.params?.prompt,
                model: copy.params?.model,
                cost: copy.lastCost,
                createdAt: new Date(copy.outputUpdatedAt || Date.now()).toISOString(),
              },
            ]
            copy.activeTakeId = copy.takes[0].id
          }
          return copy
        })

      const liveIds = new Set(nodes.map((n) => n.id))
      const edges: WorkflowEdge[] = (Array.isArray(parsed?.edges) ? parsed!.edges : []).filter(
        (e) => e && liveIds.has(e.from) && liveIds.has(e.to),
      )
      const groups: FlowCanvasGroup[] = (Array.isArray(parsed?.groups) ? parsed!.groups : [])
        .map((g) => ({
          ...g,
          nodeIds: (g.nodeIds || []).filter((id) => liveIds.has(id)),
          agentMeta: g.agentMeta?.pairedNodeIds
            ? { ...g.agentMeta, pairedNodeIds: g.agentMeta.pairedNodeIds.filter((id) => liveIds.has(id)) }
            : g.agentMeta,
        }))
        .filter((g) => g.nodeIds.length > 0)

      // 兼容迁移旧版 branches[] 为统一 draft FlowCanvasGroup
      const legacyBranches = Array.isArray(parsed?.branches) ? parsed!.branches : []
      for (const b of legacyBranches) {
        const oldIds = (b.oldNodeIds || []).filter((id) => liveIds.has(id))
        const newIds = (b.newNodeIds || []).filter((id) => liveIds.has(id))
        if (!oldIds.length || groups.some((g) => g.id === b.id)) continue
        groups.push({
          id: b.id,
          label: b.label || '旧版',
          nodeIds: oldIds,
          draft: true,
          agentMeta: {
            pairedNodeIds: newIds,
            swapped: Boolean(b.swapped),
            hint: 'compare',
          },
        })
      }

      set({
        projectId,
        version: typeof resp?.version === 'number' ? resp.version : 0,
        lastSavedAt: resp?.updatedAt || null,
        nodes,
        edges,
        groups,
        cam: parsed?.cam && Number.isFinite(parsed.cam.scale) ? parsed.cam : { x: 80, y: 80, scale: 1 },
        collapsedGroups: parsed?.collapsedGroups || {},
      })

      for (const n of nodes) {
        if (n.status === 'running') startSyntheticProgress(n.id)
      }

      if (nodes.length > 0) {
        get().requestCamera({ kind: 'fit_all', instant: true })
      }
      get().connectSse(projectId)
      void get().loadVersions()
    } catch (e: any) {
      useCanvasUiStore.getState().showToast(e?.message || '加载画布工作流失败')
    }
  },

  persistGraph: async (opts) => {
    const pid = get().projectId
    if (!pid) return
    if (inTxDepth > 0 && !opts?.immediate) {
      txDirty = true
      return
    }

    const doSave = async () => {
      const s = get()
      if (!s.projectId) return
      const payload: FlowGraphPayload = {
        nodes: s.nodes,
        edges: s.edges,
        groups: s.groups,
        cam: s.cam,
        globalSpecInject: false,
        collapsedGroups: s.collapsedGroups,
      }
      set({ saving: true })
      try {
        const res = await api<{ version?: number; updatedAt?: string }>(
          `/api/workshop/projects/${s.projectId}/workspace/workflow`,
          {
            method: 'PUT',
            body: JSON.stringify({
              graphJson: JSON.stringify(payload),
              expectedVersion: opts?.force ? undefined : s.version,
              force: Boolean(opts?.force),
            }),
          },
        )
        set({
          saving: false,
          version: typeof res?.version === 'number' ? res.version : s.version + 1,
          lastSavedAt: res?.updatedAt || new Date().toISOString(),
        })
      } catch (err: any) {
        set({ saving: false })
        const msg = String(err?.message || '')
        if (msg.includes('版本') || msg.includes('CONFLICT')) {
          // CAS 冲突保护：强制拉取最新版本号提示用户，或提供平滑重保存
          useCanvasUiStore.getState().showToast('检测到其他窗口更新，正在同步最新版本…')
          const mats = useCanvasVaultStore.getState().materials
          await get().loadGraph(s.projectId, mats)
        }
      }
    }

    if (saveTimer != null) {
      window.clearTimeout(saveTimer)
      saveTimer = null
    }
    if (opts?.immediate) {
      await doSave()
    } else {
      saveTimer = window.setTimeout(() => {
        saveTimer = null
        void doSave()
      }, SAVE_DEBOUNCE_MS)
    }
  },

  connectSse: (projectId) => {
    get().disconnectSse()
    const token = localStorage.getItem('token') || ''
    const url = `/api/workshop/projects/${projectId}/workspace/workflow/events${
      token ? `?token=${encodeURIComponent(token)}` : ''
    }`
    const es = new EventSource(url)
    sseSource = es

    es.addEventListener('connected', () => {
      set({ sseConnected: true })
    })

    const bindJobEvent = (evName: 'job_submitted' | 'job_succeeded' | 'job_failed' | 'job_cancelled') => {
      es.addEventListener(evName, (ev: MessageEvent) => {
        try {
          const data = JSON.parse(ev.data || '{}')
          get().applyServerRunEvent(evName, data)
        } catch {
          // ignore malformed SSE frame
        }
      })
    }
    bindJobEvent('job_submitted')
    bindJobEvent('job_succeeded')
    bindJobEvent('job_failed')
    bindJobEvent('job_cancelled')

    es.addEventListener('graph_restored', () => {
      const pid = get().projectId
      if (pid) {
        void get().loadGraph(pid, useCanvasVaultStore.getState().materials)
      }
    })

    es.onerror = () => {
      set({ sseConnected: false })
      es.close()
      if (sseSource === es) sseSource = null
      if (sseReconnectTimer != null) window.clearTimeout(sseReconnectTimer)
      sseReconnectTimer = window.setTimeout(() => {
        sseReconnectTimer = null
        const curPid = get().projectId
        if (curPid === projectId) get().connectSse(projectId)
      }, 3000)
    }
  },

  disconnectSse: () => {
    if (sseReconnectTimer != null) {
      window.clearTimeout(sseReconnectTimer)
      sseReconnectTimer = null
    }
    if (sseSource) {
      sseSource.close()
      sseSource = null
    }
    set({ sseConnected: false })
  },

  loadVersions: async () => {
    const pid = get().projectId
    if (!pid) return []
    try {
      const list = await api<FlowVersionSummary[]>(
        `/api/workshop/projects/${pid}/workspace/workflow/versions`,
      )
      const arr = Array.isArray(list) ? list : []
      set({ versions: arr })
      return arr
    } catch {
      return []
    }
  },

  createSnapshot: async (label, triggerType = 'MANUAL') => {
    const pid = get().projectId
    if (!pid) return null
    await get().persistGraph({ immediate: true })
    try {
      const created = await api<FlowVersionSummary>(
        `/api/workshop/projects/${pid}/workspace/workflow/versions`,
        {
          method: 'POST',
          body: JSON.stringify({ label: label || '手动快照', triggerType }),
        },
      )
      await get().loadVersions()
      useCanvasUiStore.getState().showToast(`已创建版本快照：${created.label}`)
      return created
    } catch (e: any) {
      useCanvasUiStore.getState().showToast(e?.message || '创建快照失败')
      return null
    }
  },

  restoreVersion: async (versionId) => {
    const pid = get().projectId
    if (!pid) return false
    try {
      await api(`/api/workshop/projects/${pid}/workspace/workflow/versions/${versionId}/restore`, {
        method: 'POST',
      })
      await get().loadGraph(pid, useCanvasVaultStore.getState().materials)
      useCanvasUiStore.getState().showToast('已恢复历史快照（原画布已自动备份）')
      return true
    } catch (e: any) {
      useCanvasUiStore.getState().showToast(e?.message || '恢复快照失败')
      return false
    }
  },

  setCam: (cam, persist = false) => {
    set({ cam })
    if (persist) void get().persistGraph()
  },

  requestCamera: (req) =>
    set((s) => ({ cameraRequestSeq: s.cameraRequestSeq + 1, cameraRequest: req })),

  triggerFramedPulse: (kind, ids) => {
    const seq = Date.now()
    set({ framedPulse: { kind, ids, seq } })
    window.setTimeout(() => {
      if (get().framedPulse?.seq === seq) set({ framedPulse: null })
    }, 580)
  },

  setSelectedIds: (ids) => set({ selectedIds: Array.from(new Set(ids)) }),

  toggleSelectId: (id) =>
    set((s) => ({
      selectedIds: s.selectedIds.includes(id)
        ? s.selectedIds.filter((x) => x !== id)
        : [...s.selectedIds, id],
    })),

  setExpandedIds: (ids) => set({ expandedIds: Array.from(new Set(ids)) }),

  toggleExpandedId: (id) =>
    set((s) => ({
      expandedIds: s.expandedIds.includes(id)
        ? s.expandedIds.filter((x) => x !== id)
        : [...s.expandedIds, id],
    })),

  setInputPanelOpen: (nodeId, open) =>
    set((s) => ({ inputPanelOpen: { ...s.inputPanelOpen, [nodeId]: open } })),

  pushUndo: () => {
    if (inTxDepth > 0) return
    const s = get()
    const snap: GraphUndoSnapshot = {
      nodes: structuredClone(s.nodes),
      edges: structuredClone(s.edges),
      groups: structuredClone(s.groups),
    }
    set({
      undoStack: [...s.undoStack.slice(-(MAX_UNDO - 1)), snap],
      redoStack: [],
    })
  },

  undo: () => {
    const s = get()
    if (!s.undoStack.length) {
      useCanvasUiStore.getState().showToast('没有可撤销的操作')
      return
    }
    const prev = s.undoStack[s.undoStack.length - 1]
    const curSnap: GraphUndoSnapshot = {
      nodes: structuredClone(s.nodes),
      edges: structuredClone(s.edges),
      groups: structuredClone(s.groups),
    }
    set({
      nodes: prev.nodes,
      edges: prev.edges,
      groups: prev.groups,
      undoStack: s.undoStack.slice(0, -1),
      redoStack: [...s.redoStack.slice(-(MAX_UNDO - 1)), curSnap],
    })
    void get().persistGraph()
  },

  redo: () => {
    const s = get()
    if (!s.redoStack.length) {
      useCanvasUiStore.getState().showToast('没有可重做的操作')
      return
    }
    const next = s.redoStack[s.redoStack.length - 1]
    const curSnap: GraphUndoSnapshot = {
      nodes: structuredClone(s.nodes),
      edges: structuredClone(s.edges),
      groups: structuredClone(s.groups),
    }
    set({
      nodes: next.nodes,
      edges: next.edges,
      groups: next.groups,
      redoStack: s.redoStack.slice(0, -1),
      undoStack: [...s.undoStack.slice(-(MAX_UNDO - 1)), curSnap],
    })
    void get().persistGraph()
  },

  runTransaction: (fn, opts) => {
    const outer = inTxDepth === 0
    if (outer && !opts?.skipUndo) get().pushUndo()
    inTxDepth += 1
    try {
      fn()
    } finally {
      inTxDepth = Math.max(0, inTxDepth - 1)
      if (inTxDepth === 0) {
        if (txDirty) {
          txDirty = false
          void get().persistGraph()
        }
        if (opts?.toast) useCanvasUiStore.getState().showToast(opts.toast)
      }
    }
  },

  addSourceFromMaterial: (mat, pos) => {
    get().pushUndo()
    const s = get()
    const kind = getNodeModality(mat)
    const take = getPrimaryTake(mat)
    const id = `src_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
    const box = { w: 380, h: 214 }
    const placed = pos || findFreeFlowPosition(s.nodes, { x: 180, y: 180 }, box)
    const node: FlowCanvasNode = {
      id,
      type: 'source',
      materialNodeId: mat.id,
      vaultNodeId: mat.id,
      title: mat.title,
      kind,
      color: MODALITY_COLOR[kind] || '#ffffff',
      inColor: MODALITY_COLOR[kind] || '#ffffff',
      x: Math.round(placed.x),
      y: Math.round(placed.y),
      w: box.w,
      status: 'done',
      outputUrl: take?.url || '',
      outputFileRef: take?.fileRef || '',
      outputUpdatedAt: Date.now(),
      excerpt: mat.content?.markdown ? String(mat.content.markdown).slice(0, 260) : undefined,
      savedInLib: true,
    }
    set((cur) => ({ nodes: [...cur.nodes, node], selectedIds: [id] }))
    void get().persistGraph()
    return id
  },

  addInspirationNode: (card, pos) => {
    const s = get()
    const id = `insp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
    const box = { w: 340, h: 192 }
    const placed = pos || findFreeFlowPosition(s.nodes, { x: 180, y: 160 }, box)
    const node: FlowCanvasNode = {
      id,
      type: 'source',
      materialNodeId: null,
      vaultNodeId: null,
      title: card.title,
      kind: 'IMAGE',
      color: '#ffffff',
      inColor: '#ffffff',
      x: Math.round(placed.x),
      y: Math.round(placed.y),
      w: box.w,
      status: 'done',
      outputUrl: card.url,
      outputFileRef: '',
      outputUpdatedAt: Date.now(),
      excerpt: card.promptHint,
      savedInLib: false,
      draft: true,
      agentMeta: {
        batchId: card.batchId,
        hint: card.styleTag ? `inspiration:${card.styleTag}` : 'inspiration',
      },
      inspirationStyleTag: card.styleTag,
    }
    set((cur) => ({ nodes: [...cur.nodes, node] }))
    void get().persistGraph()
    return id
  },

  clearInspirationNodes: (keepIds = []) => {
    const s = get()
    const keepSet = new Set(keepIds)
    const wired = new Set<string>()
    for (const e of s.edges) {
      wired.add(e.from)
      wired.add(e.to)
    }
    const removed = s.nodes
      .filter(
        (n) =>
          n.draft &&
          (n.agentMeta?.hint?.startsWith('inspiration') || n.isInspiration) &&
          !keepSet.has(n.id) &&
          !wired.has(n.id),
      )
      .map((n) => n.id)
    if (!removed.length) return []
    const rmSet = new Set(removed)
    get().pushUndo()
    set((cur) => ({
      nodes: cur.nodes.filter((n) => !rmSet.has(n.id)),
      groups: cur.groups
        .map((g) => ({ ...g, nodeIds: g.nodeIds.filter((id) => !rmSet.has(id)) }))
        .filter((g) => g.nodeIds.length > 0),
      selectedIds: cur.selectedIds.filter((id) => !rmSet.has(id)),
    }))
    void get().persistGraph()
    return removed
  },

  addWebcamVideoNode: ({ title, fileRef, url }, targetShotNodeId) => {
    get().pushUndo()
    const s = get()
    const target = targetShotNodeId ? s.nodes.find((n) => n.id === targetShotNodeId) : null
    const id = `cam_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
    const box = { w: 348, h: 196 }
    const prefer = target
      ? { x: Math.max(40, target.x - box.w - 96), y: target.y + 40 }
      : { x: 180, y: 200 }
    const placed = findFreeFlowPosition(s.nodes, prefer, box)
    const node: FlowCanvasNode = {
      id,
      type: 'source',
      materialNodeId: null,
      vaultNodeId: null,
      title: title || '录制动作视频',
      kind: 'VIDEO',
      color: '#ffffff',
      inColor: '#ffffff',
      x: Math.round(placed.x),
      y: Math.round(placed.y),
      w: box.w,
      status: 'done',
      outputFileRef: fileRef,
      outputUrl: url,
      outputUpdatedAt: Date.now(),
      savedInLib: false,
      draft: !target,
      agentMeta: { hint: 'webcam' },
    }
    set((cur) => ({ nodes: [...cur.nodes, node], selectedIds: [id] }))

    // 若指定了原分镜目标：自动用纯白光学连线接入 refVideo，并把标记时间区间注入提示词
    if (target) {
      let dstId = target.id
      if (target.type !== 'tool') {
        const vidTool = findToolById('video.generate')
        if (vidTool) {
          const markPrefix =
            target.markInSec != null && target.markOutSec != null
              ? `锁定原分镜视频 0–${target.markInSec.toFixed(1)}s 画面不变，仅重绘 [${target.markInSec.toFixed(1)}s–${target.markOutSec.toFixed(1)}s] 区间内动作，直接复刻 @${node.title} 的肢体与节奏。`
              : `基于 @${target.title} 与 @${node.title} 的动作参考进行视频编辑重绘。`
          dstId = get().addToolNode(vidTool, {
            sourceNodeId: target.id,
            pos: { x: target.x + 480, y: target.y },
            label: `${target.title}（动作重绘）`,
            model: 'doubao-seedance-2-5-260628',
            prompt: markPrefix,
            openPanel: true,
          })
          get().bindSlotSource(dstId, 'refVideo', target.id)
        }
      } else {
        const markHint =
          target.markInSec != null && target.markOutSec != null
            ? `仅重绘 [${target.markInSec.toFixed(1)}s–${target.markOutSec.toFixed(1)}s] 区间动作，复刻 @${node.title} 动作节奏。`
            : `复刻 @${node.title} 动作节奏。`
        const curPrompt = target.params?.prompt || ''
        if (!curPrompt.includes(node.title)) {
          get().updateNodeParams(
            dstId,
            { prompt: curPrompt ? `${curPrompt} ${markHint}` : markHint },
            { skipUndo: true },
          )
        }
      }
      get().bindSlotSource(dstId, 'refVideo', id)
      set((cur) => ({
        inputPanelOpen: { ...cur.inputPanelOpen, [dstId]: true },
        expandedIds: Array.from(new Set([...cur.expandedIds, dstId])),
      }))
      get().requestCamera({ kind: 'focus', nodeIds: [id, dstId] })
    } else {
      get().requestCamera({ kind: 'focus', nodeIds: [id] })
    }
    void get().persistGraph()
    return id
  },

  addToolNode: (tool, opts) => {
    get().pushUndo()
    const s = get()
    const src = opts?.sourceNodeId ? s.nodes.find((n) => n.id === opts.sourceNodeId) : null
    const id = `tool_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
    const params = defaultNodeParams(tool, { model: opts?.model })
    if (opts?.prompt) params.prompt = opts.prompt
    if (opts?.ratio) params.ratio = opts.ratio
    if (opts?.resolution) params.resolution = opts.resolution
    if (opts?.durationSec) params.durationSec = opts.durationSec
    if (opts?.subTool && isProcessTool(tool.id)) {
      const sub = resolveProcessSubTool(tool.id, opts.subTool)
      if (sub) {
        params.extra = { ...(params.extra || {}), subTool: sub.id }
        params.model = opts?.model || sub.defaultModel
        params.cost = sub.cost
      }
    }
    const subDef = isProcessTool(tool.id)
      ? resolveProcessSubTool(tool.id, params.extra?.subTool)
      : null
    const title = opts?.label?.trim() || subDef?.label || tool.label

    const box = { w: 412, h: opts?.openPanel ? 470 : 284 }
    const prefer =
      opts?.pos ||
      (src
        ? { x: src.x + (src.w || 380) + 110, y: src.y }
        : { x: Math.round((-s.cam.x + 320) / Math.max(0.25, s.cam.scale)), y: Math.round((-s.cam.y + 180) / Math.max(0.25, s.cam.scale)) })
    const placed = opts?.pos ? opts.pos : findFreeFlowPosition(s.nodes, prefer, box)

    const node: FlowCanvasNode = {
      id,
      type: 'tool',
      materialNodeId: null,
      title,
      toolId: tool.id,
      kind: tool.kind,
      color: MODALITY_COLOR[tool.kind] || '#ffffff',
      inColor: src ? src.color : MODALITY_COLOR[tool.accepts[0] || tool.kind] || '#ffffff',
      spatial: Boolean(subDef?.spatial || tool.spatial),
      x: Math.round(placed.x),
      y: Math.round(placed.y),
      w: box.w,
      status: 'idle',
      progress: 0,
      savedInLib: false,
      params,
    }

    const nextEdges = [...s.edges]
    if (src) {
      nextEdges.push({
        id: `edge_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        from: src.id,
        to: id,
        status: 'pending',
      })
    }

    set((cur) => ({
      nodes: [...cur.nodes, node],
      edges: nextEdges,
      selectedIds: [id],
      expandedIds: opts?.openPanel ? Array.from(new Set([...cur.expandedIds, id])) : cur.expandedIds,
    }))
    void get().persistGraph()
    return id
  },

  rebuildRecipeOnCanvas: (mat) => {
    const snap = getSingleRecipeSnapshot(mat)
    if (!snap) return null
    const tool = findToolById(snap.toolId)
    if (!tool) return null
    let createdToolId: string | null = null
    get().runTransaction(() => {
      const mats = useCanvasVaultStore.getState().materials
      const srcIds: string[] = []
      for (const inputMatId of snap.inputNodeIds || []) {
        const inputMat = mats.find((m) => m.id === inputMatId)
        if (!inputMat) continue
        const existing = get().nodes.find((n) => n.type === 'source' && n.materialNodeId === inputMatId)
        srcIds.push(existing ? existing.id : get().addSourceFromMaterial(inputMat))
      }
      createdToolId = get().addToolNode(tool, {
        sourceNodeId: srcIds[0] || null,
        label: `${mat.title}（配方重建）`,
        model: snap.model,
        prompt: snap.prompt,
        ratio: snap.ratio,
        resolution: snap.resolution,
        durationSec: snap.durationSec,
        openPanel: true,
      })
      for (let i = 1; i < srcIds.length; i++) {
        get().connectEdge(srcIds[i], createdToolId)
      }
    }, { toast: `已在画布重建配方：${mat.title}` })
    if (createdToolId) get().requestCamera({ kind: 'focus', nodeIds: [createdToolId] })
    return createdToolId
  },

  swapSourceMaterial: (nodeId, mat) => {
    const s = get()
    const target = s.nodes.find((n) => n.id === nodeId)
    if (!target || target.type !== 'source') return false
    const matKind = getNodeModality(mat)
    if (target.kind !== matKind && !(target.kind === 'VIDEO' && matKind === 'EDIT')) {
      useCanvasUiStore.getState().showToast('跨模态素材不可直接替换该源节点')
      return false
    }
    const take = getPrimaryTake(mat)
    get().pushUndo()
    set((cur) => ({
      nodes: cur.nodes.map((n) =>
        n.id === nodeId
          ? {
              ...n,
              materialNodeId: mat.id,
              vaultNodeId: mat.id,
              title: mat.title,
              outputUrl: take?.url || '',
              outputFileRef: take?.fileRef || '',
              outputUpdatedAt: Date.now(),
              savedInLib: true,
              draft: false,
            }
          : n,
      ),
    }))
    void get().persistGraph()
    useCanvasUiStore.getState().showToast(`已一键换料：${mat.title}`)
    return true
  },

  updateNode: (nodeId, patch, opts) => {
    if (!opts?.skipUndo) get().pushUndo()
    set((s) => ({
      nodes: s.nodes.map((n) => (n.id === nodeId ? { ...n, ...patch } : n)),
    }))
    void get().persistGraph()
  },

  updateNodeParams: (nodeId, patch, opts) => {
    if (!opts?.skipUndo) get().pushUndo()
    set((s) => ({
      nodes: s.nodes.map((n) =>
        n.id === nodeId && n.params ? { ...n, draft: false, params: { ...n.params, ...patch } } : n,
      ),
    }))
    void get().persistGraph()
  },

  selectProcessSubTool: (nodeId, sub) => {
    get().pushUndo()
    set((s) => ({
      nodes: s.nodes.map((n) => {
        if (n.id !== nodeId || !n.params) return n
        return {
          ...n,
          title: sub.label,
          spatial: Boolean(sub.spatial),
          params: {
            ...n.params,
            model: sub.defaultModel,
            cost: sub.cost,
            extra: { ...(n.params.extra || {}), subTool: sub.id },
          },
        }
      }),
    }))
    void get().persistGraph()
  },

  setNodeVideoMark: (nodeId, kind, timeSec) => {
    const s = get()
    const node = s.nodes.find((n) => n.id === nodeId)
    if (!node) return
    if (kind === 'clear') {
      set((cur) => ({
        nodes: cur.nodes.map((n) =>
          n.id === nodeId ? { ...n, markInSec: null, markOutSec: null } : n,
        ),
      }))
      void get().persistGraph()
      return
    }
    const sec = Number((Math.max(0, timeSec ?? 0)).toFixed(2))
    set((cur) => ({
      nodes: cur.nodes.map((n) => {
        if (n.id !== nodeId) return n
        if (kind === 'in') {
          const out = n.markOutSec != null && n.markOutSec > sec ? n.markOutSec : null
          return { ...n, markInSec: sec, markOutSec: out }
        }
        const markIn = n.markInSec ?? 0
        if (sec < markIn) return { ...n, markInSec: sec, markOutSec: markIn }
        return { ...n, markOutSec: sec }
      }),
    }))
    void get().persistGraph()
  },

  moveNodes: (updates, pushUndo = false) => {
    if (!updates.length) return
    if (pushUndo) get().pushUndo()
    const map = new Map(updates.map((u) => [u.id, u]))
    set((s) => ({
      nodes: s.nodes.map((n) => {
        const u = map.get(n.id)
        return u ? { ...n, x: Math.round(u.x), y: Math.round(u.y) } : n
      }),
    }))
    void get().persistGraph()
  },

  resizeNode: (nodeId, patch) => {
    set((s) => ({
      nodes: s.nodes.map((n) => (n.id === nodeId ? { ...n, ...patch } : n)),
    }))
    void get().persistGraph()
  },

  duplicateNode: (nodeId, withIncomingEdges = false) => {
    const s = get()
    const orig = s.nodes.find((n) => n.id === nodeId)
    if (!orig) return null
    get().pushUndo()
    const newId = `${orig.type === 'tool' ? 'tool' : 'src'}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
    const box = estimateFlowNodeBox(orig)
    const placed = findFreeFlowPosition(s.nodes, { x: orig.x + 48, y: orig.y + box.h + 44 }, box)
    const copy: FlowCanvasNode = {
      ...structuredClone(orig),
      id: newId,
      title: orig.title.includes('副本') ? orig.title : `${orig.title} · 分支`,
      x: Math.round(placed.x),
      y: Math.round(placed.y),
      status: orig.type === 'tool' ? 'idle' : orig.status,
      jobId: null,
      errorMsg: null,
      savedInLib: false,
    }
    const extraEdges: WorkflowEdge[] = withIncomingEdges
      ? s.edges
          .filter((e) => e.to === nodeId)
          .map((e) => ({
            id: `edge_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            from: e.from,
            to: newId,
            status: 'pending',
          }))
      : []
    set((cur) => ({
      nodes: [...cur.nodes, copy],
      edges: [...cur.edges, ...extraEdges],
      selectedIds: [newId],
    }))
    void get().persistGraph()
    return newId
  },

  deleteNodes: (nodeIds) => {
    const del = new Set(nodeIds)
    if (!del.size) return
    get().pushUndo()
    for (const id of del) stopSyntheticProgress(id)
    set((s) => ({
      nodes: s.nodes
        .filter((n) => !del.has(n.id))
        .map((n) => {
          if (!n.params?.inputs) return n
          const nextInputs: Record<string, string[]> = {}
          for (const [k, vals] of Object.entries(n.params.inputs)) {
            const kept = inputBindingIds(vals).filter((id) => !del.has(id))
            if (kept.length) nextInputs[k] = kept
          }
          return { ...n, params: { ...n.params, inputs: nextInputs } }
        }),
      edges: s.edges.filter((e) => !del.has(e.from) && !del.has(e.to)),
      groups: s.groups
        .map((g) => ({
          ...g,
          nodeIds: g.nodeIds.filter((id) => !del.has(id)),
          agentMeta: g.agentMeta?.pairedNodeIds
            ? { ...g.agentMeta, pairedNodeIds: g.agentMeta.pairedNodeIds.filter((id) => !del.has(id)) }
            : g.agentMeta,
        }))
        .filter((g) => g.nodeIds.length > 0),
      selectedIds: s.selectedIds.filter((id) => !del.has(id)),
      expandedIds: s.expandedIds.filter((id) => !del.has(id)),
    }))
    void get().persistGraph()
  },

  copySelected: () => {
    const s = get()
    const picked = s.nodes.filter((n) => s.selectedIds.includes(n.id))
    if (!picked.length) return
    set({ clipboard: structuredClone(picked) })
    useCanvasUiStore.getState().showToast(`已复制 ${picked.length} 个节点`)
  },

  pasteClipboard: (at) => {
    const s = get()
    if (!s.clipboard.length) return
    get().pushUndo()
    const minX = Math.min(...s.clipboard.map((n) => n.x))
    const minY = Math.min(...s.clipboard.map((n) => n.y))
    const dx = at ? at.x - minX : 60
    const dy = at ? at.y - minY : 60
    const newNodes: FlowCanvasNode[] = s.clipboard.map((n) => ({
      ...structuredClone(n),
      id: `${n.type === 'tool' ? 'tool' : 'src'}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      x: Math.round(n.x + dx),
      y: Math.round(n.y + dy),
      status: n.type === 'tool' ? 'idle' : n.status,
      jobId: null,
      savedInLib: false,
    }))
    set((cur) => ({
      nodes: [...cur.nodes, ...newNodes],
      selectedIds: newNodes.map((n) => n.id),
    }))
    void get().persistGraph()
  },

  connectEdge: (fromId, toId, slotKey, moveEdgeId) => {
    const s = get()
    const from = s.nodes.find((n) => n.id === fromId)
    const to = s.nodes.find((n) => n.id === toId)
    if (!from || !to || to.type !== 'tool') return false
    const filteredEdges = moveEdgeId ? s.edges.filter((e) => e.id !== moveEdgeId) : s.edges
    if (wouldCreateCycle(filteredEdges, fromId, toId)) {
      useCanvasUiStore.getState().showToast('禁止循环连线')
      return false
    }
    const params = getToolInputParams(to)
    if (slotKey) {
      const pDef = params.find((p) => p.key === slotKey)
      if (!pDef || !nodeMatchesModality(from, pDef.modality)) {
        useCanvasUiStore.getState().showToast(`模态不匹配：该槽位仅支持 ${pDef?.modality || '指定'} 输入`)
        return false
      }
    } else if (!params.some((p) => !p.action && nodeMatchesModality(from, p.modality))) {
      useCanvasUiStore.getState().showToast(`${to.title} 不接受 ${from.kind} 类型输入`)
      return false
    }

    get().pushUndo()
    const exists = filteredEdges.some((e) => e.from === fromId && e.to === toId)
    const nextEdges = exists
      ? filteredEdges
      : [
          ...filteredEdges,
          {
            id: `edge_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            from: fromId,
            to: toId,
            status: 'pending' as const,
          },
        ]

    let nextNodes = s.nodes
    if (slotKey && to.params) {
      const pDef = params.find((p) => p.key === slotKey)
      const curInputs = { ...(to.params.inputs || {}) }
      // 从其他槽位移除该上游，防止重复占用
      for (const [k, vals] of Object.entries(curInputs)) {
        curInputs[k] = inputBindingIds(vals).filter((id) => id !== fromId)
      }
      const prev = inputBindingIds(curInputs[slotKey])
      if (pDef?.multiple) {
        curInputs[slotKey] = Array.from(new Set([...prev, fromId]))
      } else {
        // 单槽位替换时，若原上游不再被任何其他槽位占用，顺带清理旧边
        const replaced = prev.filter((id) => id !== fromId)
        curInputs[slotKey] = [fromId]
        for (const oldSrc of replaced) {
          const stillUsed = Object.values(curInputs).some((arr) => arr.includes(oldSrc))
          if (!stillUsed) {
            const idx = nextEdges.findIndex((e) => e.from === oldSrc && e.to === toId)
            if (idx >= 0) nextEdges.splice(idx, 1)
          }
        }
      }
      nextNodes = s.nodes.map((n) =>
        n.id === toId && n.params ? { ...n, draft: false, params: { ...n.params, inputs: curInputs } } : n,
      )
    }

    // 隐式自动转正：草稿节点一旦接入工作流连线，立即褪去草稿态成为普通工作节点
    nextNodes = nextNodes.map((n) =>
      (n.id === fromId || n.id === toId) && n.draft ? { ...n, draft: false } : n,
    )

    set({ nodes: nextNodes, edges: nextEdges })
    void get().persistGraph()
    return true
  },

  deleteEdge: (edgeId) => {
    const s = get()
    const target = s.edges.find((e) => e.id === edgeId)
    if (!target) return
    get().pushUndo()
    set((cur) => ({
      edges: cur.edges.filter((e) => e.id !== edgeId),
      nodes: cur.nodes.map((n) => {
        if (n.id !== target.to || !n.params?.inputs) return n
        const nextInputs: Record<string, string[]> = {}
        for (const [k, vals] of Object.entries(n.params.inputs)) {
          const kept = inputBindingIds(vals).filter((id) => id !== target.from)
          if (kept.length) nextInputs[k] = kept
        }
        return { ...n, params: { ...n.params, inputs: nextInputs } }
      }),
    }))
    void get().persistGraph()
  },

  bindSlotSource: (toolNodeId, slotKey, srcNodeId) => get().connectEdge(srcNodeId, toolNodeId, slotKey),

  unbindSlotSource: (toolNodeId, slotKey, srcNodeId) => {
    const s = get()
    const tool = s.nodes.find((n) => n.id === toolNodeId)
    if (!tool?.params) return
    get().pushUndo()
    const nextInputs: Record<string, string[]> = { ...(tool.params.inputs || {}) }
    nextInputs[slotKey] = inputBindingIds(nextInputs[slotKey]).filter((id) => id !== srcNodeId)
    if (!nextInputs[slotKey].length) delete nextInputs[slotKey]
    const stillBound = Object.values(nextInputs).some((arr) => arr.includes(srcNodeId))
    set((cur) => ({
      nodes: cur.nodes.map((n) =>
        n.id === toolNodeId && n.params ? { ...n, params: { ...n.params, inputs: nextInputs } } : n,
      ),
      edges: stillBound
        ? cur.edges
        : cur.edges.filter((e) => !(e.from === srcNodeId && e.to === toolNodeId)),
    }))
    void get().persistGraph()
  },

  clearIncomingEdges: (toolNodeId) => {
    get().pushUndo()
    set((cur) => ({
      edges: cur.edges.filter((e) => e.to !== toolNodeId),
      nodes: cur.nodes.map((n) =>
        n.id === toolNodeId && n.params ? { ...n, params: { ...n.params, inputs: {} } } : n,
      ),
    }))
    void get().persistGraph()
  },

  promoteNodes: (nodeIds, opts) => {
    const idSet = new Set(nodeIds)
    const s = get()
    const hasDraft = s.nodes.some((n) => idSet.has(n.id) && n.draft)
    if (!hasDraft) return
    if (!opts?.skipUndo) get().pushUndo()
    const nextNodes = s.nodes.map((n) => (idSet.has(n.id) ? { ...n, draft: false } : n))
    // 若某个草稿分组的所有成员都已转正，分组本身也自然褪去草稿标
    const draftIds = new Set(nextNodes.filter((n) => n.draft).map((n) => n.id))
    const nextGroups = s.groups.map((g) =>
      g.draft && !g.nodeIds.some((id) => draftIds.has(id)) ? { ...g, draft: false } : g,
    )
    set({ nodes: nextNodes, groups: nextGroups })
    void get().persistGraph()
  },

  detachMovedDraftNodes: (nodeIds) => {
    const movedSet = new Set(nodeIds)
    const s = get()
    const draftGroups = s.groups.filter((g) => g.draft && g.nodeIds.some((id) => movedSet.has(id)))
    if (!draftGroups.length) return
    const toPromote = new Set<string>()
    const detachFromGroup = new Map<string, Set<string>>()

    for (const g of draftGroups) {
      const stillInside = g.nodeIds.filter((id) => !movedSet.has(id))
      if (!stillInside.length) continue
      const anchorBox = computeGroupFrameRect(stillInside, s.nodes, s.expandedIds)
      if (!anchorBox) continue
      for (const id of g.nodeIds) {
        if (!movedSet.has(id)) continue
        const n = s.nodes.find((item) => item.id === id)
        if (!n || !n.draft) continue
        const nb = estimateFlowNodeBox(n, s.expandedIds.includes(n.id))
        const cx = n.x + nb.w / 2
        const cy = n.y + nb.h / 2
        const margin = 90
        const outside =
          cx < anchorBox.x - margin ||
          cx > anchorBox.x + anchorBox.w + margin ||
          cy < anchorBox.y - margin ||
          cy > anchorBox.y + anchorBox.h + margin
        if (outside) {
          toPromote.add(id)
          const setForG = detachFromGroup.get(g.id) || new Set<string>()
          setForG.add(id)
          detachFromGroup.set(g.id, setForG)
        }
      }
    }
    if (!toPromote.size) return
    set((cur) => ({
      nodes: cur.nodes.map((n) => (toPromote.has(n.id) ? { ...n, draft: false } : n)),
      groups: cur.groups
        .map((g) => {
          const rm = detachFromGroup.get(g.id)
          return rm ? { ...g, nodeIds: g.nodeIds.filter((id) => !rm.has(id)) } : g
        })
        .filter((g) => g.nodeIds.length > 0),
    }))
    void get().persistGraph()
    useCanvasUiStore.getState().showToast(`已拖出草稿组并留用（${toPromote.size} 项）`)
  },

  createGroup: (nodeIds, label, opts) => {
    const s = get()
    const valid = Array.from(new Set(nodeIds)).filter((id) => s.nodes.some((n) => n.id === id))
    if (valid.length < 1) return null
    if (!opts?.skipUndo) get().pushUndo()
    const validSet = new Set(valid)
    const id = `grp_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`
    const cleaned = s.groups
      .map((g) => ({ ...g, nodeIds: g.nodeIds.filter((nid) => !validSet.has(nid)) }))
      .filter((g) => g.nodeIds.length > 0)
    const nextGroup: FlowCanvasGroup = {
      id,
      label: label?.trim() || `分组 ${cleaned.length + 1}`,
      nodeIds: valid,
      draft: opts?.draft,
      agentMeta: opts?.agentMeta,
    }
    set({ groups: [...cleaned, nextGroup] })
    void get().persistGraph()
    return id
  },

  renameGroup: (groupId, label) => {
    const clean = label.trim()
    if (!clean) return
    get().pushUndo()
    set((s) => ({
      groups: s.groups.map((g) => (g.id === groupId ? { ...g, label: clean } : g)),
    }))
    void get().persistGraph()
  },

  toggleGroupCollapse: (groupId) => {
    set((s) => ({
      collapsedGroups: { ...s.collapsedGroups, [groupId]: !s.collapsedGroups[groupId] },
    }))
    void get().persistGraph()
  },

  ungroup: (groupId) => {
    get().pushUndo()
    set((s) => {
      const nextCol = { ...s.collapsedGroups }
      delete nextCol[groupId]
      return {
        groups: s.groups.filter((g) => g.id !== groupId),
        collapsedGroups: nextCol,
      }
    })
    void get().persistGraph()
  },

  closeDraftGroup: (groupId) => {
    const s = get()
    const grp = s.groups.find((g) => g.id === groupId)
    if (!grp) return { removed: 0, kept: 0 }
    const memberSet = new Set(grp.nodeIds)
    const toDelete = new Set(
      s.nodes.filter((n) => memberSet.has(n.id) && Boolean(n.draft)).map((n) => n.id),
    )
    const kept = grp.nodeIds.length - toDelete.size

    get().pushUndo()
    for (const id of toDelete) stopSyntheticProgress(id)

    set((cur) => {
      const nextCol = { ...cur.collapsedGroups }
      delete nextCol[groupId]
      return {
        nodes: cur.nodes
          .filter((n) => !toDelete.has(n.id))
          .map((n) => {
            if (!n.params?.inputs || !toDelete.size) return n
            const nextInputs: Record<string, string[]> = {}
            for (const [k, vals] of Object.entries(n.params.inputs)) {
              const remain = inputBindingIds(vals).filter((id) => !toDelete.has(id))
              if (remain.length) nextInputs[k] = remain
            }
            return { ...n, params: { ...n.params, inputs: nextInputs } }
          }),
        edges: cur.edges.filter((e) => !toDelete.has(e.from) && !toDelete.has(e.to)),
        groups: cur.groups
          .filter((g) => g.id !== groupId)
          .map((g) => ({
            ...g,
            nodeIds: g.nodeIds.filter((id) => !toDelete.has(id)),
            agentMeta: g.agentMeta?.pairedNodeIds
              ? { ...g.agentMeta, pairedNodeIds: g.agentMeta.pairedNodeIds.filter((id) => !toDelete.has(id)) }
              : g.agentMeta,
          }))
          .filter((g) => g.nodeIds.length > 0),
        collapsedGroups: nextCol,
        selectedIds: cur.selectedIds.filter((id) => !toDelete.has(id)),
        expandedIds: cur.expandedIds.filter((id) => !toDelete.has(id)),
      }
    })
    void get().persistGraph()
    const msg =
      toDelete.size > 0
        ? kept > 0
          ? `已清场 ${toDelete.size} 个草稿，保留 ${kept} 个已留用节点`
          : `已清场 ${toDelete.size} 个草稿（Ctrl+Z 可撤销）`
        : '已解散分组'
    useCanvasUiStore.getState().showToast(msg)
    return { removed: toDelete.size, kept }
  },

  autoLayout: (opts) => {
    const s = get()
    const scope = opts?.nodeIds?.length
      ? s.nodes.filter((n) => opts.nodeIds!.includes(n.id))
      : s.nodes
    if (scope.length === 0) return 0
    if (!opts?.skipUndo) get().pushUndo()

    const scopeSet = new Set(scope.map((n) => n.id))
    const inDeg = new Map<string, number>()
    const outMap = new Map<string, string[]>()
    for (const n of scope) {
      inDeg.set(n.id, 0)
      outMap.set(n.id, [])
    }
    for (const e of s.edges) {
      if (!scopeSet.has(e.from) || !scopeSet.has(e.to)) continue
      outMap.get(e.from)!.push(e.to)
      inDeg.set(e.to, (inDeg.get(e.to) || 0) + 1)
    }

    // Kahn 拓扑分层
    const depth = new Map<string, number>()
    const queue = scope.filter((n) => (inDeg.get(n.id) || 0) === 0).map((n) => n.id)
    queue.forEach((id) => depth.set(id, 0))
    const visited = new Set<string>()
    while (queue.length) {
      const u = queue.shift()!
      if (visited.has(u)) continue
      visited.add(u)
      const du = depth.get(u) || 0
      for (const v of outMap.get(u) || []) {
        depth.set(v, Math.max(depth.get(v) || 0, du + 1))
        inDeg.set(v, (inDeg.get(v) || 1) - 1)
        if ((inDeg.get(v) || 0) <= 0) queue.push(v)
      }
    }
    for (const n of scope) {
      if (!depth.has(n.id)) depth.set(n.id, 0)
    }

    const cols = new Map<number, FlowCanvasNode[]>()
    for (const n of scope) {
      const d = depth.get(n.id) || 0
      const list = cols.get(d) || []
      list.push(n)
      cols.set(d, list)
    }

    const colKeys = Array.from(cols.keys()).sort((a, b) => a - b)
    const updates = new Map<string, { x: number; y: number }>()
    let curX = 140
    for (const colIdx of colKeys) {
      const list = cols.get(colIdx)!.sort((a, b) => a.y - b.y || a.x - b.x)
      let curY = 140
      let maxW = 360
      for (const n of list) {
        const b = estimateFlowNodeBox(n, s.expandedIds.includes(n.id))
        updates.set(n.id, { x: curX, y: curY })
        curY += b.h + 54
        maxW = Math.max(maxW, b.w)
      }
      curX += maxW + 128
    }

    set((cur) => ({
      nodes: cur.nodes.map((n) => {
        const u = updates.get(n.id)
        return u ? { ...n, x: u.x, y: u.y } : n
      }),
    }))
    void get().persistGraph()
    get().requestCamera({ kind: 'fit_all' })
    return scope.length
  },

  selectNodeTake: (nodeId, takeId) => {
    const s = get()
    const node = s.nodes.find((n) => n.id === nodeId)
    const targetTake = node?.takes?.find((t) => t.id === takeId)
    if (!node || !targetTake) return
    if (node.activeTakeId === takeId) return
    get().pushUndo()
    set((cur) => ({
      nodes: cur.nodes.map((n) =>
        n.id === nodeId
          ? {
              ...n,
              activeTakeId: targetTake.id,
              outputUrl: targetTake.url,
              outputFileRef: targetTake.fileRef || n.outputFileRef,
              outputUpdatedAt: Date.now(),
            }
          : n,
      ),
    }))
    void get().persistGraph()
  },

  expandTakesToDraftGroup: (nodeId) => {
    const s = get()
    const node = s.nodes.find((n) => n.id === nodeId)
    const takes = node?.takes || []
    if (!node || takes.length < 2) {
      useCanvasUiStore.getState().showToast('该节点目前只有 1 个版本，无需展开对比')
      return null
    }
    get().pushUndo()
    const cardW = 300
    const cardH = 172
    const cols = Math.min(3, takes.length)
    const gapX = 22
    const gapY = 46
    const startX = Math.round(node.x + (node.w || 412) + 88)
    const startY = Math.round(node.y)
    const batchId = `takes_${Date.now()}`
    const created: FlowCanvasNode[] = takes.map((tk, idx) => {
      const r = Math.floor(idx / cols)
      const c = idx % cols
      return {
        id: `tknode_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
        type: 'source',
        materialNodeId: null,
        vaultNodeId: null,
        title: `${node.title} · Take ${idx + 1}`,
        kind: node.kind,
        color: '#ffffff',
        inColor: '#ffffff',
        x: startX + c * (cardW + gapX),
        y: startY + r * (cardH + gapY),
        w: cardW,
        status: 'done',
        outputUrl: tk.url,
        outputFileRef: tk.fileRef || '',
        outputUpdatedAt: Date.now(),
        excerpt: tk.prompt,
        savedInLib: false,
        draft: true,
        agentMeta: {
          batchId,
          originNodeId: node.id,
          hint: 'takes',
        },
      }
    })
    const grpId = `grp_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`
    const grp: FlowCanvasGroup = {
      id: grpId,
      label: `${node.title} · 历史版本`,
      nodeIds: created.map((n) => n.id),
      draft: true,
      agentMeta: {
        batchId,
        originNodeId: node.id,
        hint: 'takes',
      },
    }
    set((cur) => ({
      nodes: [...cur.nodes, ...created],
      groups: [...cur.groups, grp],
    }))
    void get().persistGraph()
    window.requestAnimationFrame(() =>
      window.requestAnimationFrame(() => {
        get().requestCamera({ kind: 'focus_group', groupId: grpId })
      }),
    )
    useCanvasUiStore.getState().showToast(`已展开 ${created.length} 条历史版本为草稿分组`)
    return grpId
  },

  createOldBranchSnapshot: (nodeIds, label = '旧版') => {
    const s = get()
    const targets = s.nodes.filter(
      (n) => nodeIds.includes(n.id) && !(n.draft && n.agentMeta?.hint === 'compare'),
    )
    if (!targets.length) return null
    get().pushUndo()

    const groupId = `grp_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`
    const minX = Math.min(...targets.map((n) => n.x))
    const minY = Math.min(...targets.map((n) => n.y))
    const cols = Math.min(3, targets.length)
    const cardW = 264
    const cardH = 172
    const gapX = 20
    const gapY = 38
    const branchW = cols * cardW + (cols - 1) * gapX + 56
    const startX = Math.round(minX - branchW - 96)
    const startY = Math.round(minY)

    const oldNodes: FlowCanvasNode[] = targets.map((orig, idx) => {
      const r = Math.floor(idx / cols)
      const c = idx % cols
      return {
        ...structuredClone(orig),
        id: `old_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
        type: 'source',
        title: `${orig.title}（旧）`,
        x: startX + c * (cardW + gapX),
        y: startY + r * (cardH + gapY),
        w: cardW,
        status: 'done',
        jobId: null,
        draft: true,
        vaultNodeId: null,
        materialNodeId: null,
        savedInLib: false,
        takes: undefined,
        activeTakeId: null,
        params: undefined,
        agentMeta: {
          pairGroupId: groupId,
          originNodeId: orig.id,
          hint: 'compare',
        },
      }
    })

    const draftGroup: FlowCanvasGroup = {
      id: groupId,
      label,
      nodeIds: oldNodes.map((n) => n.id),
      draft: true,
      agentMeta: {
        pairedNodeIds: targets.map((n) => n.id),
        swapped: false,
        hint: 'compare',
      },
    }

    set((cur) => ({
      nodes: [...cur.nodes, ...oldNodes],
      groups: [...cur.groups, draftGroup],
    }))
    void get().persistGraph()
    window.requestAnimationFrame(() =>
      window.requestAnimationFrame(() => {
        get().requestCamera({ kind: 'focus_group', groupId })
      }),
    )
    return draftGroup
  },

  swapCompareBranch: (groupId) => {
    const s = get()
    const pairedGroups = s.groups.filter((g) => hasGroupPairRelation(g))
    const grp = groupId
      ? pairedGroups.find((g) => g.id === groupId)
      : pairedGroups[pairedGroups.length - 1]
    if (!grp) return false
    get().pushUndo()
    const pairs: Array<[string, string]> = []
    for (const oldId of grp.nodeIds) {
      const oldNode = s.nodes.find((n) => n.id === oldId)
      if (oldNode?.agentMeta?.originNodeId) {
        pairs.push([oldId, oldNode.agentMeta.originNodeId])
      }
    }
    if (!pairs.length) return false

    const now = Date.now()
    const map = new Map(s.nodes.map((n) => [n.id, { ...n }]))
    for (const [oldId, newId] of pairs) {
      const a = map.get(oldId)
      const b = map.get(newId)
      if (!a || !b) continue
      const tmpUrl = a.outputUrl
      const tmpRef = a.outputFileRef
      a.outputUrl = b.outputUrl
      a.outputFileRef = b.outputFileRef
      a.outputUpdatedAt = now
      b.outputUrl = tmpUrl
      b.outputFileRef = tmpRef
      b.outputUpdatedAt = now
    }
    const nextSwapped = !grp.agentMeta?.swapped
    set((cur) => ({
      nodes: cur.nodes.map((n) => map.get(n.id) || n),
      groups: cur.groups.map((g) =>
        g.id === grp.id ? { ...g, agentMeta: { ...(g.agentMeta || {}), swapped: nextSwapped } } : g,
      ),
    }))
    void get().persistGraph()
    useCanvasUiStore.getState().showToast(nextSwapped ? '已切换为对照快照版本' : '已切回原工作版本')
    return true
  },

  triggerGroupSyncPlay: (groupId) =>
    set((s) => {
      const fallback =
        s.groups.filter((g) => hasGroupPairRelation(g)).slice(-1)[0]?.id ||
        s.groups[s.groups.length - 1]?.id ||
        null
      return {
        syncPlaySeq: s.syncPlaySeq + 1,
        syncPlayGroupId: groupId || fallback,
      }
    }),

  clearCompareBranch: (groupId) => {
    const s = get()
    const pairedGroups = s.groups.filter((g) => hasGroupPairRelation(g))
    const grp = groupId
      ? pairedGroups.find((g) => g.id === groupId)
      : pairedGroups[pairedGroups.length - 1]
    if (!grp) return
    get().closeDraftGroup(grp.id)
  },

  runNode: async (nodeId) => {
    const s = get()
    const pid = s.projectId
    const node = s.nodes.find((n) => n.id === nodeId)
    if (!pid || !node || node.type !== 'tool' || !node.params) return false

    const toolDef = node.toolId ? findToolById(node.toolId) : undefined
    const modelMeta = findModelCatalogItem(node.params.model)
    const isMediaGen = node.toolId === 'image.generate' || node.toolId === 'video.generate'
    // 严格校验 backendReady === true，杜绝占位模型误发后端
    const modelReady = !modelMeta || modelMeta.backendReady === true
    if (!isMediaGen || !toolDef?.backendReady || !modelReady) {
      useCanvasUiStore
        .getState()
        .showToast(`「${node.title}」当前仅开放参数编排，后端执行通道将于 Phase 3 接入`)
      return false
    }

    const prompt = (node.params.prompt || '').trim()
    if (!prompt) {
      useCanvasUiStore.getState().showToast(`请先为「${node.title}」填写或口述提示词`)
      return false
    }

    // 解析有序输入绑定；若上游包含本地静态灵感图 (/home-showcase/*)，自动物化为真实后端 fileRef！
    const upstreamIds = s.edges.filter((e) => e.to === nodeId).map((e) => e.from)
    const upstreamNodes = upstreamIds
      .map((id) => s.nodes.find((n) => n.id === id))
      .filter((n): n is FlowCanvasNode => Boolean(n))
    const bindings = resolveInputBindings(node, upstreamNodes)

    const referenceFileRefs: string[] = []
    const referenceLabels: string[] = []
    let hasStartFrame = false
    let hasEndFrame = false
    let hasRefVideo = false

    for (const b of bindings) {
      if (b.param.action) continue
      for (const u of b.nodes) {
        let ref = u.outputFileRef || ''
        if (!ref && u.outputUrl && u.outputUrl.startsWith('/')) {
          const mat = await useCanvasVaultStore.getState().materializeLocalAssetUrl(u.outputUrl)
          if (mat?.fileRef) {
            ref = mat.fileRef
            get().updateNode(u.id, { outputFileRef: mat.fileRef }, { skipUndo: true })
          }
        }
        if (!ref) continue
        if (b.param.key === 'startFrame') hasStartFrame = true
        if (b.param.key === 'endFrame') hasEndFrame = true
        if (b.param.key === 'refVideo' || u.kind === 'VIDEO') hasRefVideo = true
        referenceFileRefs.push(ref)
        referenceLabels.push(u.title || '')
      }
    }

    // 若聚焦节点或其参考视频带有语音时间轴打点 [markIn - markOut]，自动补足精准区间上下文
    let effectivePrompt = prompt
    const markedRef = upstreamNodes.find((u) => u.markInSec != null && u.markOutSec != null)
    const markSrc = node.markInSec != null && node.markOutSec != null ? node : markedRef
    if (markSrc && markSrc.markInSec != null && markSrc.markOutSec != null) {
      const tag = `[${markSrc.markInSec.toFixed(1)}s–${markSrc.markOutSec.toFixed(1)}s]`
      if (!effectivePrompt.includes(tag) && !effectivePrompt.includes(`${markSrc.markInSec.toFixed(1)}s`)) {
        effectivePrompt = `${effectivePrompt}（重点修改区间 ${tag}）`
      }
    }

    // 记录本次提交时的上游输入签名（供纯前端实时推导 Stale 过时提醒），同时隐式转正
    const latestState = get()
    const inputSig = computeUpstreamSignature(nodeId, latestState.nodes, latestState.edges)

    // 立即落盘最新画布结构（不阻塞并发），再提交 per-node 并行任务
    await get().persistGraph({ immediate: true })

    set((cur) => ({
      nodes: cur.nodes.map((n) =>
        n.id === nodeId
          ? {
              ...n,
              draft: false,
              status: 'running',
              progress: 10,
              errorMsg: null,
              lastRunInputSignature: inputSig,
            }
          : n,
      ),
    }))
    startSyntheticProgress(nodeId)

    try {
      const res = await api<{ jobId: number }>(`/api/workshop/projects/${pid}/workspace/workflow/run-node`, {
        method: 'POST',
        body: JSON.stringify({
          wfNodeId: nodeId,
          toolId: node.toolId,
          mediaType: node.kind === 'VIDEO' ? 'VIDEO' : 'IMAGE',
          prompt: effectivePrompt,
          model: node.params.model,
          aspectRatio: node.params.ratio || '16:9',
          resolution: node.params.resolution || (node.kind === 'VIDEO' ? '768P' : '2K'),
          durationSec: node.params.durationSec || 5,
          hasStartFrame,
          hasEndFrame,
          hasRefVideo,
          referenceFileRefs,
          referenceLabels,
          skillIds: (node.params.skills || []).map((sk) => sk.id),
        }),
      })
      set((cur) => ({
        nodes: cur.nodes.map((n) =>
          n.id === nodeId ? { ...n, jobId: res.jobId, status: 'running' } : n,
        ),
      }))
      return true
    } catch (e: any) {
      stopSyntheticProgress(nodeId)
      const msg = e?.message || '提交生成任务失败'
      set((cur) => ({
        nodes: cur.nodes.map((n) =>
          n.id === nodeId ? { ...n, status: 'error', errorMsg: msg, progress: 0, jobId: null } : n,
        ),
      }))
      useCanvasUiStore.getState().showToast(msg)
      return false
    }
  },

  runNodesBatch: async (nodeIds) => {
    const unique = Array.from(new Set(nodeIds))
    const results = await Promise.all(unique.map((id) => get().runNode(id)))
    const submitted = results.filter(Boolean).length
    const failed = results.length - submitted
    if (submitted > 0) {
      useCanvasUiStore
        .getState()
        .showToast(`已并行提交 ${submitted} 个生成任务${failed > 0 ? `（${failed} 个跳过）` : ''}`)
    }
    return { submitted, failed }
  },

  cancelNodeRun: async (nodeId) => {
    const node = get().nodes.find((n) => n.id === nodeId)
    if (!node?.jobId) return
    try {
      await api(`/api/workshop/jobs/${node.jobId}/cancel`, { method: 'POST' })
      stopSyntheticProgress(nodeId)
      set((cur) => ({
        nodes: cur.nodes.map((n) =>
          n.id === nodeId ? { ...n, status: 'idle', jobId: null, progress: 0 } : n,
        ),
      }))
      useCanvasUiStore.getState().showToast(`已取消任务：${node.title}`)
    } catch (e: any) {
      useCanvasUiStore.getState().showToast(e?.message || '取消任务失败')
    }
  },

  archiveNodeToVault: async (nodeId, mode) => {
    const s = get()
    const node = s.nodes.find((n) => n.id === nodeId)
    if (!node) return null
    let fileRef = node.outputFileRef || ''
    let url = node.outputUrl || ''
    if (!fileRef && url && url.startsWith('/')) {
      const mat = await useCanvasVaultStore.getState().materializeLocalAssetUrl(url)
      if (mat) {
        fileRef = mat.fileRef
        url = mat.url
      }
    }
    if (!fileRef) {
      useCanvasUiStore.getState().showToast('该节点尚无已生成的正式媒体文件')
      return null
    }
    const upstreamIds = s.edges.filter((e) => e.to === nodeId).map((e) => e.from)
    const upstreamNodes = upstreamIds
      .map((id) => s.nodes.find((n) => n.id === id))
      .filter((n): n is FlowCanvasNode => Boolean(n))
    const recipeSnapshot: SingleNodeRecipeSnapshot | null =
      node.type === 'tool' && node.params
        ? {
            toolId: node.toolId || 'image.generate',
            toolLabel: node.title,
            kind: node.kind,
            color: node.color,
            inColor: node.inColor,
            spatial: node.spatial,
            model: node.params.model,
            ratio: node.params.ratio,
            resolution: node.params.resolution,
            durationSec: node.params.durationSec,
            cost: node.lastCost ?? node.params.cost,
            prompt: node.params.prompt,
            inputNodeIds: upstreamNodes
              .map((u) => u.materialNodeId)
              .filter((id): id is number => id != null),
            inputFileRefs: upstreamNodes
              .map((u) => u.outputFileRef)
              .filter((r): r is string => Boolean(r)),
            createdAt: new Date().toISOString(),
          }
        : null

    const kind: 'IMAGE' | 'VIDEO' | 'AUDIO' =
      node.kind === 'VIDEO' ? 'VIDEO' : node.kind === 'AUDIO' ? 'AUDIO' : 'IMAGE'
    const saved = await useCanvasVaultStore.getState().archiveCanvasOutputToVault({
      title: node.title,
      kind,
      fileRef,
      url,
      recipeSnapshot,
      overwriteNodeId: mode === 'overwrite' ? node.materialNodeId : null,
    })
    if (saved) {
      set((cur) => ({
        nodes: cur.nodes.map((n) =>
          n.id === nodeId
            ? {
                ...n,
                materialNodeId: saved.id,
                vaultNodeId: saved.id,
                savedInLib: true,
                draft: false,
                outputFileRef: fileRef,
                outputUrl: url,
              }
            : n,
        ),
      }))
      void get().persistGraph()
    }
    return saved
  },

  applyServerRunEvent: (ev, payload) => {
    const wfNodeId = String(payload?.wfNodeId || '')
    if (!wfNodeId) return
    if (ev === 'job_submitted') {
      startSyntheticProgress(wfNodeId)
      set((s) => ({
        nodes: s.nodes.map((n) =>
          n.id === wfNodeId
            ? { ...n, status: 'running', jobId: Number(payload.jobId) || n.jobId, errorMsg: null, progress: Math.max(12, n.progress || 12) }
            : n,
        ),
      }))
      return
    }
    stopSyntheticProgress(wfNodeId)
    if (ev === 'job_succeeded') {
      const ref = String(payload.outputFileRef || '')
      const url = String(payload.outputUrl || (ref ? `/api/files/${ref}` : ''))
      const cost = Number(payload.cost || 0)
      set((s) => ({
        nodes: s.nodes.map((n) => {
          if (n.id !== wfNodeId) return n
          const takePatch = recordNodeTake(n, {
            url: url || n.outputUrl || '',
            fileRef: ref || n.outputFileRef || '',
            prompt: n.params?.prompt,
            model: n.params?.model,
            cost: cost || n.lastCost,
          })
          return {
            ...n,
            ...takePatch,
            status: 'done',
            progress: 100,
            lastCost: cost || n.lastCost,
            errorMsg: null,
            jobId: null,
          }
        }),
        edges: s.edges.map((e) => (e.to === wfNodeId ? { ...e, status: 'active' } : e)),
      }))
      void get().persistGraph()
      void useCanvasVaultStore.getState().refreshCredits()
      const node = get().nodes.find((n) => n.id === wfNodeId)
      if (node) useCanvasUiStore.getState().showToast(`暗房曝光完成：${node.title}`)
      return
    }
    if (ev === 'job_failed') {
      set((s) => ({
        nodes: s.nodes.map((n) =>
          n.id === wfNodeId
            ? {
                ...n,
                status: 'error',
                progress: 0,
                errorMsg: String(payload.errorMsg || '生成失败，请重试或切换模型'),
                jobId: null,
              }
            : n,
        ),
      }))
      return
    }
    if (ev === 'job_cancelled') {
      set((s) => ({
        nodes: s.nodes.map((n) =>
          n.id === wfNodeId ? { ...n, status: 'idle', progress: 0, jobId: null } : n,
        ),
      }))
    }
  },
}))
