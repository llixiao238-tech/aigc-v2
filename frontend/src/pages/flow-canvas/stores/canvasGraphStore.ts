import { create } from 'zustand'
import { api } from '../../../api/client'
import { resolveMediaUrl } from '../../../lib/mediaUrl'
import { resolveCropState } from '../../workspace/cropMath'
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
  inputBindingIds,
  nodeMatchesModality,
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
  FlowVersionSummary,
  FocusStageScaffoldItem,
  ServerNodeRunState,
  SingleNodeRecipeSnapshot,
  WorkflowCamera,
  WorkflowEdge,
  WorkflowNodeParams,
  WorkspaceNode,
} from '../types'
import {
  computeUpstreamSignature,
  getFlowToolInputParams,
  getVaultPointerId,
  resolveFlowInputBindings,
} from '../utils/nodeDerivation'
import { useCanvasUiStore } from './canvasUiStore'
import { useCanvasVaultStore } from './canvasVaultStore'

interface GraphUndoSnapshot {
  nodes: FlowCanvasNode[]
  edges: WorkflowEdge[]
  groups: FlowCanvasGroup[]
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
    if (isProcessTool(n.toolId) && expanded) {
      return { w: Math.max(n.w || 412, 520), h: n.h || 348 }
    }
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

const NODE_HEAD_CLEARANCE = 30

export function findFreeFlowPosition(
  existing: FlowCanvasNode[],
  prefer: { x: number; y: number },
  box: { w: number; h: number },
  gap = 36,
  expandedIds?: string[],
): { x: number; y: number } {
  const expandedSet = expandedIds?.length ? new Set(expandedIds) : null
  const rects = existing.map((n) => {
    const b = estimateFlowNodeBox(n, Boolean(expandedSet?.has(n.id)))
    return { x: n.x, y: n.y - NODE_HEAD_CLEARANCE, w: b.w, h: b.h + NODE_HEAD_CLEARANCE }
  })
  const fits = (x: number, y: number) =>
    !rects.some((r) =>
      boxesOverlap(
        { x, y: y - NODE_HEAD_CLEARANCE, w: box.w, h: box.h + NODE_HEAD_CLEARANCE },
        r,
        gap,
      ),
    )

  const sx = Math.round(prefer.x)
  const sy = Math.round(prefer.y)
  if (fits(sx, sy)) return { x: sx, y: sy }

  // 1. 优先贴近碰撞节点的四周空位（右 / 下 / 上 / 左），保持离期望落点最近且零重叠
  const edgeCandidates: Array<{ x: number; y: number }> = []
  for (const r of rects) {
    if (
      boxesOverlap(
        { x: sx, y: sy - NODE_HEAD_CLEARANCE, w: box.w, h: box.h + NODE_HEAD_CLEARANCE },
        r,
        gap,
      )
    ) {
      edgeCandidates.push(
        { x: Math.round(r.x + r.w + gap), y: sy },
        { x: Math.round(r.x + r.w + gap), y: Math.round(r.y + NODE_HEAD_CLEARANCE) },
        { x: sx, y: Math.round(r.y + r.h + gap + NODE_HEAD_CLEARANCE) },
        { x: Math.round(r.x), y: Math.round(r.y + r.h + gap + NODE_HEAD_CLEARANCE) },
        { x: Math.round(r.x - box.w - gap), y: sy },
        { x: sx, y: Math.round(r.y - box.h - gap) },
      )
    }
  }
  edgeCandidates.sort(
    (a, b) => Math.hypot(a.x - sx, a.y - sy) - Math.hypot(b.x - sx, b.y - sy),
  )
  for (const cand of edgeCandidates) {
    if (fits(cand.x, cand.y)) return cand
  }

  // 2. 按欧氏距离排序的螺旋网格回退搜索
  const stepX = Math.max(180, Math.round(box.w * 0.65 + gap))
  const stepY = Math.max(140, Math.round(box.h * 0.65 + gap))
  for (let ring = 1; ring <= 12; ring++) {
    const ringPts: Array<{ x: number; y: number; dist: number }> = []
    for (let dy = -ring; dy <= ring; dy++) {
      for (let dx = -ring; dx <= ring; dx++) {
        if (Math.abs(dx) !== ring && Math.abs(dy) !== ring) continue
        const cx = sx + dx * stepX
        const cy = sy + dy * stepY
        ringPts.push({ x: cx, y: cy, dist: Math.hypot(cx - sx, cy - sy) })
      }
    }
    ringPts.sort((a, b) => a.dist - b.dist)
    for (const pt of ringPts) {
      if (fits(pt.x, pt.y)) return { x: pt.x, y: pt.y }
    }
  }
  return { x: sx + box.w + gap, y: sy }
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
    /** 克制跟焦：若目标包围盒已在当前安全视口内，则不动镜头仅闪光学脉冲 */
    restrained?: boolean
    /** 大跨度跳转启用舒缓呼吸航拍弧 */
    gentle?: boolean
  } | null

  /** 镜头锁定后的瞬时光学微脉冲反馈（极简黑白呼吸环） */
  framedPulse: { kind: 'group' | 'node'; ids: string[]; seq: number } | null
  triggerFramedPulse: (kind: 'group' | 'node', ids: string[]) => void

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
  addEphemeralSourceNode: (opts: {
    title: string
    kind: ModalityKind
    fileRef: string
    url: string
    pos?: { x: number; y: number }
  }) => string
  addTextNode: (opts: {
    title?: string
    content: string
    pos?: { x: number; y: number }
    draft?: boolean
  }) => string
  commitDraftToCanvas: (
    draftNode: FlowCanvasNode,
    opts?: { pos?: { x: number; y: number }; connectTo?: string; slot?: string },
  ) => string
  createDraftBoardOnCanvas: (opts: {
    groupLabel: string
    hint?: string
    draftItems?: FlowCanvasNode[]
    scaffoldItems?: FocusStageScaffoldItem[]
    resolveSourceId?: (rawRef: string) => string | null
  }) => { nodeIds: string[]; groupId: string | null }
  createBatchToolNodes: (opts: {
    defaultToolId: string
    items: FocusStageScaffoldItem[]
    groupLabel?: string
    resolveSourceId?: (rawRef: string) => string | null
  }) => { nodeIds: string[]; groupId: string | null }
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
  moveNodes: (updates: Array<{ id: string; x: number; y: number }>, pushUndo?: boolean, skipPersist?: boolean) => void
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
  createGroup: (
    nodeIds: string[],
    label?: string,
    opts?: { skipUndo?: boolean; agentMeta?: FlowAgentMeta },
  ) => string | null
  renameGroup: (groupId: string, label: string) => void
  toggleGroupCollapse: (groupId: string) => void
  ungroup: (groupId: string) => void
  moveNodeToGroup: (nodeId: string, groupId: string | null) => void
  autoLayout: (opts?: { nodeIds?: string[]; skipUndo?: boolean }) => number

  // 运行与入库
  runNode: (nodeId: string) => Promise<boolean>
  runNodesBatch: (nodeIds: string[]) => Promise<{ submitted: number; failed: number }>
  cancelNodeRun: (nodeId: string) => Promise<void>
  archiveNodeToVault: (
    nodeId: string,
    mode: 'new' | 'overwrite',
    parentId?: number | null,
  ) => Promise<WorkspaceNode | null>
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
              copy.outputFileRef = run.outputFileRef
              copy.outputUrl = run.outputUrl || `/api/files/${run.outputFileRef}`
              copy.outputUpdatedAt = Date.now()
              copy.errorMsg = null
              copy.progress = 100
              if (typeof run.cost === 'number' && run.cost > 0) copy.lastCost = run.cost
            } else if (run.status === 'error') {
              copy.errorMsg = run.errorMsg || '生成失败'
              copy.progress = 0
            } else if (run.status === 'running') {
              copy.progress = Math.max(12, copy.progress || 18)
            }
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
        }))
        .filter((g) => g.nodeIds.length > 0)

      // 兼容迁移旧版 branches[] 为普通分组（不再维护独立对比分支状态机）
      const legacyBranches = Array.isArray(parsed?.branches) ? parsed!.branches : []
      for (const b of legacyBranches) {
        const oldIds = (b.oldNodeIds || []).filter((id) => liveIds.has(id))
        if (!oldIds.length || groups.some((g) => g.id === b.id)) continue
        groups.push({
          id: b.id,
          label: b.label || '旧版',
          nodeIds: oldIds,
          agentMeta: { hint: 'compare' },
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
    const placed = findFreeFlowPosition(s.nodes, pos || { x: 180, y: 180 }, box, 36, s.expandedIds)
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

  addEphemeralSourceNode: ({ title, kind, fileRef, url, pos }) => {
    get().pushUndo()
    const s = get()
    const id = `src_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
    const box = { w: 380, h: 214 }
    const placed = findFreeFlowPosition(s.nodes, pos || { x: 180, y: 180 }, box, 36, s.expandedIds)
    const node: FlowCanvasNode = {
      id,
      type: 'source',
      materialNodeId: null,
      vaultNodeId: null,
      title: title || '本地素材',
      kind,
      color: MODALITY_COLOR[kind] || '#ffffff',
      inColor: MODALITY_COLOR[kind] || '#ffffff',
      x: Math.round(placed.x),
      y: Math.round(placed.y),
      w: box.w,
      status: 'done',
      outputUrl: url,
      outputFileRef: fileRef,
      outputUpdatedAt: Date.now(),
      savedInLib: false,
    }
    set((cur) => ({ nodes: [...cur.nodes, node], selectedIds: [id] }))
    void get().persistGraph()
    return id
  },

  addTextNode: ({ title, content, pos, draft }) => {
    get().pushUndo()
    const s = get()
    const clean = (content || '').trim()
    const firstLine = clean.split(/\r?\n/).find((l) => l.trim().length > 0)?.replace(/^#+\s*/, '').trim() || '文本笔记'
    const autoTitle = (title || '').trim() || (firstLine.length > 18 ? `${firstLine.slice(0, 18)}…` : firstLine)
    const id = `txt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
    const box = { w: 348, h: 228 }
    const placed = findFreeFlowPosition(s.nodes, pos || { x: 180, y: 180 }, box, 36, s.expandedIds)
    const node: FlowCanvasNode = {
      id,
      type: 'source',
      materialNodeId: null,
      vaultNodeId: null,
      title: autoTitle,
      kind: 'DOCUMENT',
      color: '#ffffff',
      inColor: '#ffffff',
      x: Math.round(placed.x),
      y: Math.round(placed.y),
      w: box.w,
      status: 'done',
      content: clean,
      excerpt: clean.slice(0, 220),
      outputUpdatedAt: Date.now(),
      savedInLib: false,
      draft: Boolean(draft),
    }
    set((cur) => ({ nodes: [...cur.nodes, node], selectedIds: [id] }))
    void get().persistGraph()
    return id
  },

  commitDraftToCanvas: (draftNode, opts) => {
    get().pushUndo()
    const s = get()
    const isDoc = draftNode.kind === 'DOCUMENT'
    const box = isDoc ? { w: 348, h: 228 } : { w: draftNode.w || 360, h: 204 }
    const placed = findFreeFlowPosition(s.nodes, opts?.pos || { x: 200, y: 180 }, box, 36, s.expandedIds)
    const newId = `${isDoc ? 'txt' : 'src'}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
    const committed: FlowCanvasNode = {
      ...structuredClone(draftNode),
      id: newId,
      x: Math.round(placed.x),
      y: Math.round(placed.y),
      w: box.w,
      draft: false,
      outputUpdatedAt: Date.now(),
    }
    set((cur) => ({ nodes: [...cur.nodes, committed], selectedIds: [newId] }))
    if (opts?.connectTo) {
      get().connectEdge(newId, opts.connectTo, opts.slot)
    }
    void get().persistGraph()
    return newId
  },

  createDraftBoardOnCanvas: ({ groupLabel, hint = 'draft', draftItems = [], scaffoldItems = [], resolveSourceId }) => {
    const s = get()
    const totalCount = draftItems.length + Math.min(12, scaffoldItems.length)
    if (totalCount === 0) return { nodeIds: [], groupId: null }

    const vw = typeof window !== 'undefined' ? window.innerWidth : 1440
    const vh = typeof window !== 'undefined' ? window.innerHeight : 900
    // 优先落在当前视野右侧就近空地，缩短航拍飞行距离
    const prefer = {
      x: Math.round((-s.cam.x + vw * 0.55) / Math.max(0.25, s.cam.scale)),
      y: Math.round((-s.cam.y + vh * 0.22) / Math.max(0.25, s.cam.scale)),
    }

    const cols = totalCount <= 2 ? totalCount : totalCount <= 4 ? 2 : 3
    const boxSize = scaffoldItems.length > 0 ? { w: 412, h: 300 } : { w: 360, h: 240 }
    const positions = findFreeFlowBatchPositions(s.nodes, totalCount, boxSize, {
      cols,
      gapX: 44,
      gapY: 56,
      prefer,
    })

    const batchId = `draft_${Date.now()}`
    const createdIds: string[] = []
    let grpId: string | null = null

    get().runTransaction(() => {
      let posIdx = 0
      for (const raw of draftItems) {
        const pos = positions[posIdx++] || prefer
        const isDoc = raw.kind === 'DOCUMENT'
        const nid = `${isDoc ? 'txt' : 'insp'}_${Date.now()}_${posIdx}_${Math.random().toString(36).slice(2, 5)}`
        const node: FlowCanvasNode = {
          ...structuredClone(raw),
          id: nid,
          x: Math.round(pos.x),
          y: Math.round(pos.y),
          w: isDoc ? 356 : raw.w || 356,
          draft: true,
          savedInLib: false,
          outputUpdatedAt: Date.now(),
          agentMeta: { ...(raw.agentMeta || {}), batchId, hint },
        }
        set((cur) => ({ nodes: [...cur.nodes, node] }))
        createdIds.push(nid)
      }

      for (const item of scaffoldItems.slice(0, 12)) {
        const pos = positions[posIdx++] || prefer
        const tid = item.toolId || 'image.generate'
        if (tid === 'text.note') {
          const id = get().addTextNode({
            title: item.label,
            content: item.content || item.prompt || '',
            pos,
            draft: true,
          })
          createdIds.push(id)
        } else {
          const toolDef = findToolById(tid) || findToolById('image.generate')
          if (!toolDef) continue
          const id = get().addToolNode(toolDef, {
            pos,
            label: item.label,
            prompt: item.prompt,
            ratio: item.ratio,
            openPanel: false,
          })
          set((cur) => ({
            nodes: cur.nodes.map((n) =>
              n.id === id ? { ...n, draft: true, agentMeta: { batchId, hint } } : n,
            ),
          }))
          createdIds.push(id)
          if (Array.isArray(item.sources) && resolveSourceId) {
            for (const rawSrc of item.sources) {
              const srcId = resolveSourceId(rawSrc)
              if (srcId) get().connectEdge(srcId, id)
            }
          }
        }
      }

      if (createdIds.length >= 2 && hint !== 'inspiration' && hint !== 'swatch') {
        grpId = get().createGroup(createdIds, groupLabel, {
          skipUndo: true,
          agentMeta: { batchId, hint },
        })
      }
    })

    set({ selectedIds: createdIds })

    window.requestAnimationFrame(() =>
      window.requestAnimationFrame(() => {
        if (grpId) get().requestCamera({ kind: 'focus_group', groupId: grpId, gentle: true })
        else if (createdIds.length) get().requestCamera({ kind: 'focus', nodeIds: createdIds, gentle: true })
      }),
    )
    return { nodeIds: createdIds, groupId: grpId }
  },

  createBatchToolNodes: ({ defaultToolId, items, groupLabel, resolveSourceId }) => {
    const capped = (items || []).slice(0, 12)
    if (!capped.length) return { nodeIds: [], groupId: null }
    const createdIds: string[] = []
    let grpId: string | null = null

    get().runTransaction(() => {
      const cols = Math.min(3, capped.length)
      const positions = findFreeFlowBatchPositions(
        get().nodes,
        capped.length,
        { w: 412, h: 300 },
        { cols, gapX: 48, gapY: 64 },
      )
      capped.forEach((item, idx) => {
        const tid = item.toolId || defaultToolId || 'image.generate'
        if (tid === 'text.note') {
          const id = get().addTextNode({
            title: item.label,
            content: item.content || item.prompt || '',
            pos: positions[idx],
          })
          createdIds.push(id)
          return
        }
        const toolDef = findToolById(tid) || findToolById('image.generate')
        if (!toolDef) return
        const id = get().addToolNode(toolDef, {
          pos: positions[idx],
          label: item.label,
          prompt: item.prompt,
          ratio: item.ratio,
          openPanel: false,
        })
        createdIds.push(id)
        if (Array.isArray(item.sources) && item.sources.length && resolveSourceId) {
          for (const rawSrc of item.sources) {
            const srcId = resolveSourceId(rawSrc)
            if (srcId) get().connectEdge(srcId, id)
          }
        }
      })
      if (createdIds.length >= 2 && groupLabel) {
        grpId = get().createGroup(createdIds, groupLabel, { skipUndo: true })
      }
    })

    if (grpId) {
      window.requestAnimationFrame(() =>
        window.requestAnimationFrame(() => {
          get().requestCamera({ kind: 'focus_group', groupId: grpId! })
        }),
      )
    } else if (createdIds.length > 0) {
      get().requestCamera({ kind: 'focus', nodeIds: createdIds })
    }
    return { nodeIds: createdIds, groupId: grpId }
  },

  addInspirationNode: (card, pos) => {
    const s = get()
    const id = `insp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
    const box = { w: 340, h: 192 }
    const placed = findFreeFlowPosition(s.nodes, pos || { x: 180, y: 160 }, box, 36, s.expandedIds)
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
    const placed = findFreeFlowPosition(s.nodes, prefer, box, 36, s.expandedIds)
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

    const isProcCreate = isProcessTool(tool.id)
    const box = isProcCreate
      ? { w: opts?.openPanel ? 520 : 412, h: opts?.openPanel ? 380 : 284 }
      : { w: 412, h: opts?.openPanel ? 484 : 284 }
    const collisionBox =
      isProcCreate && opts?.openPanel ? { w: box.w + 340, h: box.h + 56 } : box
    const prefer =
      opts?.pos ||
      (src
        ? { x: src.x + (src.w || 380) + 110, y: src.y }
        : { x: Math.round((-s.cam.x + 320) / Math.max(0.25, s.cam.scale)), y: Math.round((-s.cam.y + 180) / Math.max(0.25, s.cam.scale)) })
    const placed = findFreeFlowPosition(s.nodes, prefer, collisionBox, 36, s.expandedIds)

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
    const bumpOutput =
      patch.content !== undefined || patch.outputUrl !== undefined || patch.outputFileRef !== undefined
    set((s) => ({
      nodes: s.nodes.map((n) =>
        n.id === nodeId
          ? {
              ...n,
              ...patch,
              ...(patch.content !== undefined ? { excerpt: patch.content.slice(0, 220), draft: false } : {}),
              ...(bumpOutput ? { outputUpdatedAt: Date.now() } : {}),
            }
          : n,
      ),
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

  moveNodes: (updates, pushUndo = false, skipPersist = false) => {
    if (!updates.length) return
    if (pushUndo) get().pushUndo()
    const map = new Map(updates.map((u) => [u.id, u]))
    set((s) => ({
      nodes: s.nodes.map((n) => {
        const u = map.get(n.id)
        return u ? { ...n, x: Math.round(u.x), y: Math.round(u.y) } : n
      }),
    }))
    if (!skipPersist) void get().persistGraph()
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
    const box = estimateFlowNodeBox(orig, s.expandedIds.includes(orig.id))
    const placed = findFreeFlowPosition(s.nodes, { x: orig.x + 48, y: orig.y + box.h + 44 }, box, 36, s.expandedIds)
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
    const maxX = Math.max(...s.clipboard.map((n) => n.x + estimateFlowNodeBox(n).w))
    const maxY = Math.max(...s.clipboard.map((n) => n.y + estimateFlowNodeBox(n).h))
    const prefer = at || { x: minX + 64, y: minY + 64 }
    const placed = findFreeFlowPosition(
      s.nodes,
      prefer,
      { w: Math.max(200, maxX - minX), h: Math.max(160, maxY - minY) },
      36,
      s.expandedIds,
    )
    const dx = placed.x - minX
    const dy = placed.y - minY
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
    const params = getFlowToolInputParams(to)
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
    set({ nodes: s.nodes.map((n) => (idSet.has(n.id) ? { ...n, draft: false } : n)) })
    void get().persistGraph()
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

  moveNodeToGroup: (nodeId, groupId) => {
    get().pushUndo()
    set((s) => {
      const stripped = s.groups
        .map((g) => ({ ...g, nodeIds: g.nodeIds.filter((id) => id !== nodeId) }))
        .filter((g) => g.nodeIds.length > 0 || g.id === groupId)
      if (!groupId) return { groups: stripped }
      return {
        groups: stripped.map((g) =>
          g.id === groupId && !g.nodeIds.includes(nodeId)
            ? { ...g, nodeIds: [...g.nodeIds, nodeId] }
            : g,
        ),
      }
    })
    void get().persistGraph()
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

  runNode: async (nodeId) => {
    const s = get()
    const pid = s.projectId
    const node = s.nodes.find((n) => n.id === nodeId)
    if (!pid || !node || node.type !== 'tool' || !node.params) return false

    const isProcess = node.toolId === 'image.process' || node.toolId === 'video.process'
    const subTool = isProcess ? String(node.params.extra?.subTool || 'edit') : ''
    const extraObj = (node.params.extra || {}) as Record<string, unknown>

    const upstreamIds = s.edges.filter((e) => e.to === nodeId).map((e) => e.from)
    const upstreamNodes = upstreamIds
      .map((id) => s.nodes.find((n) => n.id === id))
      .filter((n): n is FlowCanvasNode => Boolean(n))

    // 图像处理节点本地 0 算力直出通道：画面裁切（crop）与手动调色（color_grade / custom）
    if (
      node.toolId === 'image.process' &&
      (subTool === 'crop' || (subTool === 'color_grade' && String(extraObj.cgTab || 'reference') === 'custom'))
    ) {
      const bindingsLocal = resolveFlowInputBindings(node, upstreamNodes)
      const srcNode = bindingsLocal[0]?.nodes?.[0] || upstreamNodes.find((u) => u.kind === 'IMAGE' && u.outputUrl)
      const srcUrl = (node.status === 'done' && node.outputUrl) || srcNode?.outputUrl || ''
      if (!srcUrl) {
        useCanvasUiStore.getState().showToast('请先接入底图再执行处理')
        return false
      }
      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const im = new Image()
          im.crossOrigin = 'anonymous'
          im.onload = () => resolve(im)
          im.onerror = () => reject(new Error('底图加载失败'))
          im.src = resolveMediaUrl(srcUrl)
        })
        const nw = img.naturalWidth || 1024
        const nh = img.naturalHeight || 576
        const outCanvas = document.createElement('canvas')
        if (subTool === 'crop') {
          const cropState = resolveCropState(extraObj, { w: nw, h: nh })
          const rotCanvas = document.createElement('canvas')
          const quarter = cropState.rotate === 90 || cropState.rotate === 270
          rotCanvas.width = quarter ? nh : nw
          rotCanvas.height = quarter ? nw : nh
          const rctx = rotCanvas.getContext('2d')!
          rctx.translate(rotCanvas.width / 2, rotCanvas.height / 2)
          rctx.scale(cropState.flipH ? -1 : 1, cropState.flipV ? -1 : 1)
          rctx.rotate((cropState.rotate * Math.PI) / 180)
          rctx.drawImage(img, -nw / 2, -nh / 2, nw, nh)

          const sx = Math.round(cropState.rect.x * rotCanvas.width)
          const sy = Math.round(cropState.rect.y * rotCanvas.height)
          const sw = Math.max(1, Math.round(cropState.rect.w * rotCanvas.width))
          const sh = Math.max(1, Math.round(cropState.rect.h * rotCanvas.height))
          outCanvas.width = sw
          outCanvas.height = sh
          outCanvas.getContext('2d')!.drawImage(rotCanvas, sx, sy, sw, sh, 0, 0, sw, sh)
        } else {
          outCanvas.width = nw
          outCanvas.height = nh
          const ctx = outCanvas.getContext('2d')!
          const bri = Number(extraObj.cgBrightness ?? extraObj.cgExposure ?? 0)
          const con = Number(extraObj.cgContrast ?? 0)
          const sat = Number(extraObj.cgSaturation ?? 0)
          const warm = Number(extraObj.cgWarmth ?? 0)
          const hi = Number(extraObj.cgHighlights ?? 0)
          const sh = Number(extraObj.cgShadows ?? 0)
          const effBri = Math.max(0.2, 1 + (bri + hi * 0.25 + sh * 0.25) / 140)
          const effCon = Math.max(0.2, 1 + (con + hi * 0.15 - sh * 0.18) / 140)
          const parts = [`brightness(${effBri.toFixed(2)})`, `contrast(${effCon.toFixed(2)})`]
          if (sat !== 0) parts.push(`saturate(${Math.max(0, 1 + sat / 100).toFixed(2)})`)
          if (warm > 0) parts.push(`sepia(${(warm / 180).toFixed(2)})`)
          if (warm < 0) parts.push(`hue-rotate(${Math.round(warm * 0.35)}deg)`)
          ctx.filter = parts.join(' ')
          ctx.drawImage(img, 0, 0, nw, nh)
        }
        const blob = await new Promise<Blob | null>((res) => outCanvas.toBlob(res, 'image/png'))
        if (!blob) throw new Error('图像导出失败')
        const up = await useCanvasVaultStore.getState().uploadEphemeralBlob(blob, `${subTool}-${Date.now()}.png`)
        if (!up) throw new Error('上传处理结果失败')
        get().updateNode(nodeId, {
          outputFileRef: up.fileRef,
          outputUrl: up.url,
          status: 'done',
          progress: 100,
          errorMsg: null,
        })
        useCanvasUiStore.getState().showToast(subTool === 'crop' ? '已完成本地裁切' : '已完成本地调色')
        return true
      } catch (e: any) {
        useCanvasUiStore.getState().showToast(e?.message || '本地处理失败')
        return false
      }
    }

    const isRunnableTool =
      node.toolId === 'image.generate' ||
      node.toolId === 'video.generate' ||
      (node.toolId === 'image.process' && ['edit', 'outpaint', 'relight', 'upscale', 'color_grade'].includes(subTool)) ||
      (node.toolId === 'video.process' && ['edit', 'enhance'].includes(subTool))

    const modelMeta = findModelCatalogItem(node.params.model)
    const modelReady = !modelMeta || modelMeta.backendReady === true || isProcess
    if (!isRunnableTool || !modelReady) {
      useCanvasUiStore
        .getState()
        .showToast(`「${node.title}」当前子工具暂未开放云端执行通道`)
      return false
    }

    // 防空跑保护：若上游存在尚未生成产物的工具节点，直接拦停提醒先跑上游
    const emptyUpstream = upstreamNodes.find(
      (u) => u.type === 'tool' && u.kind !== 'DOCUMENT' && !u.outputUrl && !u.outputFileRef,
    )
    if (emptyUpstream) {
      useCanvasUiStore
        .getState()
        .showToast(`上游节点「${emptyUpstream.title}」尚未生成，请先运行上游节点`)
      return false
    }

    // 拼接上游 TEXT 文本节点上下文（若用户直接连了剧本/大纲卡）
    const upstreamTextContext = upstreamNodes
      .filter((u) => u.kind === 'DOCUMENT' && (u.content || u.excerpt))
      .map((u) => `${u.title}：${(u.content || u.excerpt || '').trim()}`)
      .join('\n')

    const basePrompt = (node.params.prompt || '').trim()
    const processAutoHint =
      isProcess && !basePrompt
        ? subTool === 'upscale'
          ? '保持原图主体、构图与色彩完全一致，极致提升清晰度与纹理细节至超清画质。'
          : subTool === 'outpaint'
            ? '自然延展原图边缘画面，保持光影、透视与画风完全连贯。'
            : subTool === 'relight'
              ? '保持原图主体结构与姿态不变，重新打造电影级质感布光与立体阴影。'
              : subTool === 'color_grade'
                ? '保持原图主体、构图与细节完全不变，精准迁移参考图的色调、对比度与电影光影氛围。'
                : ''
        : ''

    const prompt = basePrompt || processAutoHint || upstreamTextContext.slice(0, 600)
    if (!prompt) {
      useCanvasUiStore.getState().showToast(`请先为「${node.title}」填写或口述提示词`)
      return false
    }

    const bindings = resolveFlowInputBindings(node, upstreamNodes)

    const referenceFileRefs: string[] = []
    const referenceLabels: string[] = []
    let hasStartFrame = false
    let hasEndFrame = false
    let hasRefVideo = false

    for (const b of bindings) {
      if (b.param.action) continue
      for (const u of b.nodes) {
        if (u.kind === 'DOCUMENT') continue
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

    // 局部空间涂抹参考图（若用户在 DarkroomSpatialOverlay 画了涂抹/框选标记）
    const annotatedRef = typeof node.params.extra?.annotatedFileRef === 'string' ? node.params.extra.annotatedFileRef : ''
    if (annotatedRef && !referenceFileRefs.includes(annotatedRef)) {
      referenceFileRefs.push(annotatedRef)
      referenceLabels.push('空间红框标定区域参考')
    }

    let effectivePrompt = prompt
    if (upstreamTextContext && basePrompt && !effectivePrompt.includes(upstreamTextContext.slice(0, 24))) {
      effectivePrompt = `${effectivePrompt}\n（参考设定：${upstreamTextContext.slice(0, 480)}）`
    }
    if (annotatedRef) {
      effectivePrompt = `严格保持原图未标记区域的构图、主体与光影不变，仅按用户要求修改参考图中高亮标定区域（[区域]/[框]/[点]）：${effectivePrompt}`
    }

    const markedRef = upstreamNodes.find((u) => u.markInSec != null && u.markOutSec != null)
    const markSrc = node.markInSec != null && node.markOutSec != null ? node : markedRef
    if (markSrc && markSrc.markInSec != null && markSrc.markOutSec != null) {
      const tag = `[${markSrc.markInSec.toFixed(1)}s–${markSrc.markOutSec.toFixed(1)}s]`
      if (!effectivePrompt.includes(tag) && !effectivePrompt.includes(`${markSrc.markInSec.toFixed(1)}s`)) {
        effectivePrompt = `${effectivePrompt}（重点修改区间 ${tag}）`
      }
    }

    // 处理节点自动路由到后端真实可用的旗舰图像/视频模型
    const effectiveModel = isProcess
      ? node.kind === 'VIDEO'
        ? 'doubao-seedance-2-5-260628'
        : 'doubao-seedream-5-5-260128'
      : node.params.model

    const latestState = get()
    const inputSig = computeUpstreamSignature(nodeId, latestState.nodes, latestState.edges)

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
          model: effectiveModel,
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

  archiveNodeToVault: async (nodeId, mode, parentId = null) => {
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
      parentId: mode === 'overwrite' ? undefined : parentId,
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
        nodes: s.nodes.map((n) =>
          n.id === wfNodeId
            ? {
                ...n,
                status: 'done',
                progress: 100,
                outputFileRef: ref || n.outputFileRef,
                outputUrl: url || n.outputUrl,
                outputUpdatedAt: Date.now(),
                lastCost: cost || n.lastCost,
                errorMsg: null,
                jobId: null,
              }
            : n,
        ),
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
