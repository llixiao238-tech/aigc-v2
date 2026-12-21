/* ============================================================================
   工作台双态壳体 + 画布工作流图 Store（服务端持久化）
   与 workspaceStore（正式素材树）职责解耦，严格对齐「画布草稿 vs 正式素材 1 对 1」边界
   ============================================================================ */
import { create } from 'zustand'
import { api } from '../../api/client'
import {
  MODALITY_COLOR,
  findToolById,
  isDefaultProcessTitle,
  isProcessTool,
  resolveProcessSubTool,
  type AtomicToolDef,
  type ModalityKind,
  type ProcessSubToolDef,
} from './atomicTools'
import { findModelCatalogItem } from './modelCatalog'
import {
  SIDE_PARAMS_GAP,
  SIDE_PARAMS_WIDTH,
  isMediaGenTool,
  isPortraitSideParams,
  mediaNodeWidth,
} from './mediaRatios'
import {
  getAllowedRefModalities,
  getToolInputParams,
  inputBindingIds,
  materialMatchesModalities,
  nodeMatchesModality,
  resolveInputBindings,
} from './toolInputs'
import { renderCroppedImageBlob } from './cropMath'
import {
  getNodeModality,
  getPrimaryTake,
  getSingleRecipeSnapshot,
  isAgentsSpecNode,
  type SingleNodeRecipeSnapshot,
  type WorkflowCamera,
  type WorkflowEdge,
  type WorkflowFreeGroup,
  type WorkflowGraphData,
  type WorkflowNode,
  type WorkflowPromptRef,
  type WorkspaceNode,
  type WorkspaceTopMode,
} from './types'
import { useWorkspaceStore } from './workspaceStore'

export interface UpstreamSyncCandidate {
  nodeId: number
  title: string
  note: string
  cost: number
  checked: boolean
}

export interface UpstreamSyncRequest {
  id: string
  sourceTitle: string
  changeSummary: string
  items: UpstreamSyncCandidate[]
}

export interface BranchPromptState {
  wfNodeId: string
  reason: string
  onConfirmBranch: () => void
  onConfirmOverwrite: () => void
}

interface WorkflowSnapshot {
  nodes: WorkflowNode[]
  edges: WorkflowEdge[]
  groups: WorkflowFreeGroup[]
}

interface WorkflowUIState {
  projectId: number | null
  topMode: WorkspaceTopMode
  resourceLayout: 'list' | 'grid'
  mediaScale: number
  splitPct: number
  collapsedPanel: null | 'res' | 'chat'
  workflowChat: 'fab' | 'open'
  pendingChatCount: number
  asideOpen: boolean
  asideTab: 'outline' | 'pick'
  recentContainerIds: number[]
  previewModalNodeId: number | null
  previewModalTakeId: string | null
  previewRecentIds: number[]
  credits: number | null
  toastMsg: string | null

  // 画布工作流数据（持久化到服务端）
  wfNodes: WorkflowNode[]
  wfEdges: WorkflowEdge[]
  wfGroups: WorkflowFreeGroup[]
  wfCam: WorkflowCamera
  globalSpecInject: boolean
  collapsedGroups: Record<string, boolean>
  selectedWfNodeIds: string[]
  expandedWfNodeIds: string[]
  /** 接入参数面板的展开态（nodeId → 是否展开）：画布据此刻画入边终点 */
  wfInputPanelOpen: Record<string, boolean>
  focusWfNodeSeq: number
  focusWfNodeId: string | null
  focusMaterialSeq: number
  focusMaterialId: number | null
  clipboard: WorkflowNode[]
  wfUndoStack: WorkflowSnapshot[]
  wfRedoStack: WorkflowSnapshot[]
  branchPrompt: BranchPromptState | null
  upstreamSyncRequest: UpstreamSyncRequest | null

  // 顶层与面板动作
  setTopMode: (mode: WorkspaceTopMode, opts?: { keepChatOpen?: boolean; focusWfNodeId?: string; focusMaterialId?: number }) => void
  setResourceLayout: (layout: 'list' | 'grid') => void
  setMediaScale: (scale: number) => void
  setSplitPct: (pct: number) => void
  setCollapsedPanel: (panel: null | 'res' | 'chat') => void
  setWorkflowChat: (state: 'fab' | 'open') => void
  setPendingChatCount: (count: number) => void
  setAsideOpen: (open: boolean) => void
  setAsideTab: (tab: 'outline' | 'pick') => void
  markContainerViewed: (containerId: number) => void
  openPreviewModal: (nodeId: number | null, takeId?: string) => void
  locateMaterial: (nodeId: number) => void
  refreshCredits: () => Promise<void>
  showToast: (msg: string) => void
  closeBranchPrompt: () => void
  clearUpstreamSync: () => void

  // 画布服务端读写
  loadWorkflowGraph: (projectId: number, materialNodes: WorkspaceNode[]) => Promise<void>
  syncAgentsSpecFromMaterials: (materialNodes: WorkspaceNode[]) => void
  persistWorkflowGraph: () => void

  // 画布交互与编辑
  setWfCam: (cam: WorkflowCamera) => void
  setGlobalSpecInject: (on: boolean) => void
  setSelectedWfNodeIds: (ids: string[]) => void
  setExpandedWfNodeIds: (ids: string[]) => void
  toggleExpandedWfNode: (id: string) => void
  /** 接入参数面板展开 / 收起：面板在节点内部，画布只能通过 store 感知 */
  setWfInputPanelOpen: (nodeId: string, open: boolean) => void
  focusWfNode: (id: string) => void
  pushWfUndo: () => void
  undoWorkflow: () => void
  redoWorkflow: () => void

  addSourceNodeFromMaterial: (material: WorkspaceNode, pos?: { x: number; y: number }) => string
  /** Flow 本地零积分灵感参考卡：直接上画布（零后端搜图、零扣费） */
  addInspirationCardNode: (
    card: { title: string; url: string; styleTag?: string; promptHint?: string; batchId?: string },
    pos?: { x: number; y: number },
  ) => string
  /** 清理画布灵感参考卡（自动保留 keepIds 与已被连线引用的卡片），返回被移除的节点 ID */
  clearInspirationCards: (keepIds?: string[]) => string[]
  swapSourceNodeMaterial: (wfNodeId: string, material: WorkspaceNode) => boolean
  appendToolNode: (
    sourceWfNodeId: string | null,
    tool: AtomicToolDef,
    pos?: { x: number; y: number },
    srcKind?: ModalityKind,
    override?: { model?: string; cost?: number },
  ) => string
  openMaterialOnCanvas: (material: WorkspaceNode) => void
  rebuildMaterialSnapshotOnCanvas: (material: WorkspaceNode) => string | null
  updateWfNodeParams: (wfNodeId: string, patch: Partial<NonNullable<WorkflowNode['params']>>) => void
  /** 处理节点切换二级工具：同步 subTool、默认模型、积分、spatial 与无前缀节点标题 */
  selectProcessSubTool: (wfNodeId: string, sub: ProcessSubToolDef) => void
  /** @ 选中素材：校验模态兼容性，复用/创建上游 source 节点并连线，返回以素材名称标识的引用对象 */
  pickRefForToolNode: (toolWfNodeId: string, material: WorkspaceNode) => WorkflowPromptRef | null
  /** 把素材接到工具节点的指定接入参数上（复用或新建上游源节点并连线；允许多输入的参数逐条追加） */
  bindToolNodeInput: (toolWfNodeId: string, key: string, material: WorkspaceNode) => void
  /** 从指定接入参数上摘掉一个上游节点（解除显式绑定并断开连线） */
  unbindToolNodeInput: (toolWfNodeId: string, key: string, srcWfNodeId: string) => void
  /**
   * 画布拖线落点用：把「画布上已存在」的上游节点显式接到某个接入参数上。
   * 与 bindToolNodeInput 的差别是不新建素材源节点——拖线时上游就在画布里，
   * 缺的只是连线，交给 connectWfEdge 处理（自带防环与撤销快照）。
   */
  bindWfInputSource: (toolWfNodeId: string, key: string, srcWfNodeId: string) => boolean
  /** 只摘掉某个接入参数上的显式绑定、保留连线：改接到别的节点时用（连线由 connectWfEdge 挪走） */
  unbindWfInputSource: (toolWfNodeId: string, key: string, srcWfNodeId: string) => void
  /** 提示词 @素材名 引用 ↔ 画布连线幂等同步（删除标记时回收自动创建的上游节点） */
  syncToolNodePromptRefs: (wfNodeId: string) => void
  moveWfNodes: (updates: Array<{ id: string; x: number; y: number }>, pushUndo?: boolean) => void
  /** 拖拽缩放节点：同时写回位置（左/上方向手柄会带动节点原点）与自定义尺寸 */
  resizeWfNode: (wfNodeId: string, patch: { x?: number; y?: number; w?: number; h?: number }, pushUndo?: boolean) => void
  /** moveEdgeId：把已有连线的终点改接到 toId（拖拽输入端扯断后改接），一步完成且只记一次撤销 */
  connectWfEdge: (fromId: string, toId: string, moveEdgeId?: string) => boolean
  deleteWfEdge: (edgeId: string) => void
  duplicateWfNode: (wfNodeId: string, withIncomingEdges?: boolean) => string | null
  deleteWfNodes: (wfNodeIds: string[]) => void
  copySelectedWfNodes: () => void
  /** 复制单个节点到剪贴板（右键菜单用），之后 Ctrl+V 粘贴到鼠标位置 */
  copyWfNode: (wfNodeId: string) => void
  /** 粘贴剪贴板节点：给了落点则把外框左上角对到该画布坐标，否则相对原位置偏移 */
  pasteWfNodes: (at?: { x: number; y: number }) => void

  // 自由分组（单层扁平）
  groupSelectedWfNodes: (label?: string) => void
  /** Flow 语音/事务专用：按显式节点 ID 集合创建自由分组，返回新 groupId */
  groupWfNodes: (nodeIds: string[], label?: string, opts?: { skipUndo?: boolean }) => string | null
  /** Flow 语音/事务专用：整句多工具调用合并为单条撤销快照并只持久化一次；skipUndo 用于续接活跃草稿合并到同一 Undo 步 */
  runWfTransaction: (fn: () => void, toastMessage?: string, opts?: { skipUndo?: boolean }) => void
  renameWfGroup: (groupId: string, label: string) => void
  toggleWfGroupCollapse: (groupId: string) => void
  ungroupWfGroup: (groupId: string) => void
  moveWfNodeToGroup: (wfNodeId: string, targetGroupId: string | null) => void
  /** 一键整理画布排版（DAG 从左到右分层 + 槽位纵向排序 + 无重叠孤立节点网格），返回参与排版的节点数 */
  autoLayoutWorkflow: (opts?: { nodeIds?: string[]; skipUndo?: boolean }) => number

  // 运行与保存为素材
  requestRunWfToolNode: (wfNodeId: string) => void
  executeRunWfToolNode: (wfNodeId: string) => Promise<void>
  cancelWfToolNode: (wfNodeId: string) => Promise<void>
  saveWfNodeToMaterial: (wfNodeId: string, mode: 'overwrite' | 'new', targetParentId?: number | null) => Promise<WorkspaceNode | null>
  softUnbindMaterial: (materialNodeId: number) => void
  saveMaterialToLibrary: (materialNodeId: number) => Promise<boolean>
  importLibraryAssets: (assetIds: number[], parentId?: number | null) => Promise<WorkspaceNode[]>
}

let saveTimer: number | null = null
let toastTimer: number | null = null
let inTransactionDepth = 0
const activePollTimers = new Map<string, number>()
const refSyncTimers = new Map<string, number>()

/** 估算节点在画布上的真实渲染包围盒（含竖屏右侧提示词区），确保碰撞与排版永不重叠 */
export function estimateNodeBox(
  n: Pick<WorkflowNode, 'id' | 'type' | 'toolId' | 'w' | 'h' | 'params' | 'isInspiration'>,
): { w: number; h: number } {
  if (typeof document !== 'undefined' && n.id) {
    const el = document.getElementById(`wfnode_${n.id}`)
    if (el && el.offsetWidth > 0 && el.offsetHeight > 0) {
      let w = el.offsetWidth
      const h = el.offsetHeight
      if (n.type === 'tool' && isPortraitSideParams(n.toolId, n.params?.ratio) && w < 750) {
        w += SIDE_PARAMS_GAP + SIDE_PARAMS_WIDTH
      }
      return { w, h }
    }
  }
  if (n.type === 'tool') {
    const baseW = n.w || (isMediaGenTool(n.toolId) ? mediaNodeWidth(n.params?.ratio) : 630)
    const sideExtra = isPortraitSideParams(n.toolId, n.params?.ratio) ? SIDE_PARAMS_GAP + SIDE_PARAMS_WIDTH : 0
    const baseH = n.h || (isPortraitSideParams(n.toolId, n.params?.ratio) ? 620 : 540)
    return { w: baseW + sideExtra, h: baseH }
  }
  if (n.type === 'source') {
    return n.isInspiration
      ? { w: n.w || 260, h: n.h || 190 }
      : { w: n.w || 384, h: n.h || 260 }
  }
  return { w: n.w || 384, h: n.h || 240 }
}

/** 计算无重叠空闲节点落点（按真实卡片尺寸估算，支持单源下游、多源下游、独立网格三种模式） */
export function findFreeNodePosition(
  existingNodes: WorkflowNode[],
  opts?: {
    src?: WorkflowNode | null
    sources?: WorkflowNode[]
    node?: Partial<WorkflowNode>
    width?: number
    height?: number
  },
): { x: number; y: number } {
  const real = existingNodes.filter((n) => n.type !== 'spec' && n.id !== 'n_agents')
  const fallbackBox = opts?.node
    ? estimateNodeBox({
        id: opts.node.id || '',
        type: opts.node.type || 'tool',
        toolId: opts.node.toolId,
        w: opts.node.w,
        h: opts.node.h,
        params: opts.node.params,
        isInspiration: opts.node.isInspiration,
      })
    : { w: 630, h: 540 }
  const cardW = opts?.width ?? fallbackBox.w
  const cardH = opts?.height ?? fallbackBox.h
  const padX = 88
  const padY = 88
  const colStep = cardW + 96
  const rowStep = cardH + 96

  const collides = (x: number, y: number): boolean => {
    for (const n of real) {
      const box = estimateNodeBox(n)
      const overlapX = x < n.x + box.w + padX && x + cardW + padX > n.x
      const overlapY = y < n.y + box.h + padY && y + cardH + padY > n.y
      if (overlapX && overlapY) return true
    }
    return false
  }

  const sources = opts?.sources?.filter(Boolean) || []
  if (sources.length > 0) {
    const startX = Math.round(Math.max(...sources.map((s) => s.x + estimateNodeBox(s).w)) + 120)
    const startY = Math.round(
      sources.reduce((sum, s) => sum + s.y + estimateNodeBox(s).h / 2, 0) / sources.length - cardH / 2,
    )
    const offsets = [0, rowStep, -rowStep, rowStep * 2, -rowStep * 2, rowStep * 3, -rowStep * 3, rowStep * 4, -rowStep * 4]
    for (let colShift = 0; colShift < 6; colShift++) {
      const cx = startX + colShift * colStep
      for (const dy of offsets) {
        const cy = Math.max(80, startY + dy)
        if (!collides(cx, cy)) return { x: cx, y: cy }
      }
    }
    return { x: startX, y: Math.max(80, startY) }
  }

  if (opts?.src) {
    const src = opts.src
    const startX = Math.round(src.x + estimateNodeBox(src).w + 120)
    const startY = Math.round(src.y)
    for (let colShift = 0; colShift < 4; colShift++) {
      const cx = startX + colShift * colStep
      for (let row = 0; row < 20; row++) {
        const cy = startY + row * rowStep
        if (!collides(cx, cy)) return { x: cx, y: cy }
      }
    }
    return { x: startX, y: startY }
  }

  if (!real.length) return { x: 240, y: 200 }
  const baseX = Math.max(160, Math.min(...real.map((n) => n.x)))
  const baseY = Math.max(120, Math.min(...real.map((n) => n.y)))
  for (let row = 0; row <= 24; row++) {
    for (let col = 0; col < 3; col++) {
      const cx = Math.round(baseX + col * colStep)
      const cy = Math.round(baseY + row * rowStep)
      if (!collides(cx, cy)) return { x: cx, y: cy }
    }
  }
  const maxX = Math.max(...real.map((n) => n.x + estimateNodeBox(n).w))
  return { x: Math.round(maxX + 120), y: Math.round(baseY) }
}

/** 整块批量寻位：为同批创建的多个节点预留连续矩形空间，避免见缝插针拆散兄弟节点 */
export function findFreeBatchPositions(
  existingNodes: WorkflowNode[],
  count: number,
  opts?: {
    sources?: WorkflowNode[]
    width?: number
    height?: number
  },
): Array<{ x: number; y: number }> {
  if (count <= 1) {
    return [findFreeNodePosition(existingNodes, { sources: opts?.sources, width: opts?.width, height: opts?.height })]
  }
  const cardW = opts?.width ?? 630
  const cardH = opts?.height ?? 540
  const gapX = 96
  const gapY = 96
  const padX = 88
  const padY = 88

  const real = existingNodes.filter((n) => n.type !== 'spec' && n.id !== 'n_agents')
  const realBoxes = real.map((n) => ({ x: n.x, y: n.y, ...estimateNodeBox(n) }))

  const blockCollides = (bx: number, by: number, bw: number, bh: number): boolean => {
    for (const rb of realBoxes) {
      const overlapX = bx < rb.x + rb.w + padX && bx + bw + padX > rb.x
      const overlapY = by < rb.y + rb.h + padY && by + bh + padY > rb.y
      if (overlapX && overlapY) return true
    }
    return false
  }

  const sources = opts?.sources?.filter(Boolean) || []
  if (sources.length > 0) {
    const cols = count <= 4 ? 1 : 2
    const rows = Math.ceil(count / cols)
    const blockW = cols * cardW + (cols - 1) * gapX
    const blockH = rows * cardH + (rows - 1) * gapY
    const startX = Math.round(Math.max(...sources.map((s) => s.x + estimateNodeBox(s).w)) + 140)
    const srcMidY = sources.reduce((sum, s) => sum + s.y + estimateNodeBox(s).h / 2, 0) / sources.length
    const startY = Math.max(120, Math.round(srcMidY - blockH / 2))
    const stepY = cardH + gapY
    const offsets = [0, stepY, -stepY, stepY * 2, -stepY * 2, stepY * 3, -stepY * 3]

    let originX = startX
    let originY = realBoxes.length > 0 ? Math.round(Math.max(...realBoxes.map((b) => b.y + b.h)) + 120) : startY
    let found = false
    for (let colShift = 0; colShift < 6 && !found; colShift++) {
      const cx = startX + colShift * (blockW + 120)
      for (const dy of offsets) {
        const cy = Math.max(80, startY + dy)
        if (!blockCollides(cx, cy, blockW, blockH)) {
          originX = cx
          originY = cy
          found = true
          break
        }
      }
    }

    const positions: Array<{ x: number; y: number }> = []
    for (let i = 0; i < count; i++) {
      const col = Math.floor(i / rows)
      const row = i % rows
      positions.push({
        x: Math.round(originX + col * (cardW + gapX)),
        y: Math.round(originY + row * (cardH + gapY)),
      })
    }
    return positions
  }

  // 无上游独立批量：<=4 强制单行并排，>=5 紧凑 2 行
  const cols = count <= 4 ? count : Math.ceil(count / 2)
  const rows = Math.ceil(count / cols)
  const blockW = cols * cardW + (cols - 1) * gapX
  const blockH = rows * cardH + (rows - 1) * gapY

  let originX = 240
  let originY = 200
  if (realBoxes.length > 0) {
    const minX = Math.round(Math.min(...realBoxes.map((b) => b.x)))
    const minY = Math.round(Math.min(...realBoxes.map((b) => b.y)))
    const maxRight = Math.max(...realBoxes.map((b) => b.x + b.w))
    const maxBottom = Math.max(...realBoxes.map((b) => b.y + b.h))
    const isTall = maxBottom - minY > (maxRight - minX) * 1.35

    const candidates = isTall
      ? [
          { x: minX, y: Math.max(120, minY) },
          { x: Math.round(maxRight + 140), y: Math.max(120, minY) },
          { x: minX, y: Math.round(maxBottom + 120) },
        ]
      : [
          { x: minX, y: Math.max(120, minY) },
          { x: minX, y: Math.round(maxBottom + 120) },
          { x: Math.round(maxRight + 140), y: Math.max(120, minY) },
        ]

    const chosen = candidates.find((c) => !blockCollides(c.x, c.y, blockW, blockH)) || {
      x: minX,
      y: Math.round(maxBottom + 120),
    }
    originX = chosen.x
    originY = chosen.y
  }

  const positions: Array<{ x: number; y: number }> = []
  for (let i = 0; i < count; i++) {
    const row = Math.floor(i / cols)
    const col = i % cols
    positions.push({
      x: Math.round(originX + col * (cardW + gapX)),
      y: Math.round(originY + row * (cardH + gapY)),
    })
  }
  return positions
}

/** 清洗素材名作为提示词 @ 引用标签（去换行与 @ 符，保证可稳定匹配与序列化） */
function sanitizeRefTitle(raw?: string): string {
  const cleaned = (raw || '').trim().replace(/[\r\n@]+/g, ' ').replace(/\s+/g, ' ').trim()
  return cleaned || '未命名素材'
}

/** 兼容历史提示词中可能残留的 @图N 编号 */
function extractLegacyMarkerNs(prompt: string): number[] {
  const out: number[] = []
  const re = /@图(\d+)/g
  let m: RegExpExecArray | null
  while ((m = re.exec(prompt || ''))) {
    const n = Number(m[1])
    if (Number.isFinite(n) && !out.includes(n)) out.push(n)
  }
  return out
}

function scheduleRefSync(wfNodeId: string, run: () => void) {
  const prev = refSyncTimers.get(wfNodeId)
  if (prev != null) window.clearTimeout(prev)
  refSyncTimers.set(
    wfNodeId,
    window.setTimeout(() => {
      refSyncTimers.delete(wfNodeId)
      run()
    }, 400),
  )
}

function stripMdExcerpt(md: string): string {
  return (md || '')
    .replace(/^#+\s*/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\s*\n+\s*/g, ' ')
    .trim()
    .slice(0, 140)
}

function buildInitialWorkflowGraph(materialNodes: WorkspaceNode[]): WorkflowGraphData {
  const nodes: WorkflowNode[] = []
  // AGENTS.md 已从画布移除：仅在后台作为项目级隐性规范自动注入，不占画布节点也不占短句柄。

  // 如果老项目或已有项目包含 3D 导演台节点，将其作为便捷源头放在画布上方便跳转
  const scene3d = materialNodes.find((n) => n.nodeType === 'SCENE_3D')
  if (scene3d) {
    nodes.push({
      id: `n_3d_${scene3d.id}`,
      type: 'scene3d',
      materialNodeId: scene3d.id,
      title: scene3d.title || '3D 导演台场景',
      kind: '3D',
      color: MODALITY_COLOR['3D'],
      inColor: MODALITY_COLOR['3D'],
      x: 54,
      y: 256,
      excerpt: scene3d.content?.hint || '点击进入 3D 导演分镜台摆机位与姿态',
      directorEpisodeId: scene3d.content?.directorEpisodeId ?? null,
      savedInLib: true,
    })
  }

  return {
    nodes,
    edges: [],
    groups: [],
    cam: { x: 82, y: 62, scale: 0.92 },
    globalSpecInject: true,
    collapsedGroups: {},
  }
}

function clearPoll(wfNodeId: string) {
  const t = activePollTimers.get(wfNodeId)
  if (t != null) {
    window.clearInterval(t)
    activePollTimers.delete(wfNodeId)
  }
}

export const useWorkflowStore = create<WorkflowUIState>((set, get) => ({
  projectId: null,
  topMode: 'dialogue',
  resourceLayout: 'list',
  mediaScale: 1,
  splitPct: 46,
  collapsedPanel: null,
  workflowChat: 'fab',
  pendingChatCount: 0,
  asideOpen: false,
  asideTab: 'outline',
  recentContainerIds: [],
  previewModalNodeId: null,
  previewModalTakeId: null,
  previewRecentIds: [],
  credits: null,
  toastMsg: null,

  wfNodes: [],
  wfEdges: [],
  wfGroups: [],
  wfCam: { x: 82, y: 62, scale: 0.92 },
  globalSpecInject: true,
  collapsedGroups: {},
  selectedWfNodeIds: [],
  expandedWfNodeIds: [],
  wfInputPanelOpen: {},
  focusWfNodeSeq: 0,
  focusWfNodeId: null,
  focusMaterialSeq: 0,
  focusMaterialId: null,
  clipboard: [],
  wfUndoStack: [],
  wfRedoStack: [],
  branchPrompt: null,
  upstreamSyncRequest: null,

  setTopMode: (mode, opts) => {
    set((s) => ({
      topMode: mode,
      workflowChat: mode === 'canvas' ? (opts?.keepChatOpen ? 'open' : 'fab') : s.workflowChat,
      ...(opts?.focusWfNodeId
        ? {
            focusWfNodeId: opts.focusWfNodeId,
            focusWfNodeSeq: s.focusWfNodeSeq + 1,
            selectedWfNodeIds: [opts.focusWfNodeId],
          }
        : {}),
      ...(opts?.focusMaterialId
        ? {
            focusMaterialId: opts.focusMaterialId,
            focusMaterialSeq: s.focusMaterialSeq + 1,
          }
        : {}),
    }))
    // 兼容同步 viewMode 给依赖 workspaceStore 的子组件
    useWorkspaceStore.setState({ viewMode: mode === 'canvas' ? 'canvas' : get().resourceLayout })
  },

  setResourceLayout: (layout) => {
    set({ resourceLayout: layout })
    if (get().topMode === 'dialogue') {
      useWorkspaceStore.setState({ viewMode: layout })
    }
  },

  setMediaScale: (scale) => set({ mediaScale: Math.min(1.5, Math.max(0.75, scale)) }),
  setSplitPct: (pct) => set({ splitPct: Math.min(72, Math.max(24, pct)) }),
  setCollapsedPanel: (panel) => set({ collapsedPanel: panel }),
  setWorkflowChat: (state) => set({ workflowChat: state }),
  setPendingChatCount: (count) => set({ pendingChatCount: Math.max(0, count) }),
  setAsideOpen: (open) => set({ asideOpen: open }),
  setAsideTab: (tab) => set({ asideTab: tab }),

  markContainerViewed: (containerId) =>
    set((s) => ({
      recentContainerIds: [containerId, ...s.recentContainerIds.filter((id) => id !== containerId)].slice(0, 5),
    })),

  openPreviewModal: (nodeId, takeId) =>
    set((s) => ({
      previewModalNodeId: nodeId,
      previewModalTakeId: nodeId == null ? null : (takeId ?? null),
      previewRecentIds:
        nodeId != null
          ? [nodeId, ...s.previewRecentIds.filter((id) => id !== nodeId)].slice(0, 12)
          : s.previewRecentIds,
    })),

  locateMaterial: (nodeId) =>
    set((s) => ({
      topMode: 'dialogue',
      collapsedPanel: s.collapsedPanel === 'res' ? null : s.collapsedPanel,
      focusMaterialId: nodeId,
      focusMaterialSeq: s.focusMaterialSeq + 1,
    })),

  refreshCredits: async () => {
    try {
      const data = await api<{ balance?: number }>('/api/account/token/overview')
      if (typeof data?.balance === 'number') {
        set({ credits: data.balance })
      }
    } catch {
      // 忽略网络错误
    }
  },

  showToast: (msg) => {
    if (toastTimer) window.clearTimeout(toastTimer)
    set({ toastMsg: msg })
    toastTimer = window.setTimeout(() => {
      set({ toastMsg: null })
      toastTimer = null
    }, 2400)
  },

  closeBranchPrompt: () => set({ branchPrompt: null }),
  clearUpstreamSync: () => set({ upstreamSyncRequest: null }),

  loadWorkflowGraph: async (projectId, materialNodes) => {
    // 清理上一个项目的轮询器
    activePollTimers.forEach((t) => window.clearInterval(t))
    activePollTimers.clear()

    set({ projectId })
    let graph: WorkflowGraphData | null = null
    try {
      const res = await api<{ graphJson?: string | null }>(`/api/workshop/projects/${projectId}/workspace/workflow`)
      if (res?.graphJson) {
        const parsed = JSON.parse(res.graphJson) as Partial<WorkflowGraphData>
        if (Array.isArray(parsed.nodes) && parsed.nodes.length > 0) {
          graph = {
            nodes: parsed.nodes,
            edges: Array.isArray(parsed.edges) ? parsed.edges : [],
            groups: Array.isArray(parsed.groups) ? parsed.groups : [],
            cam: parsed.cam && typeof parsed.cam.scale === 'number' ? parsed.cam : { x: 82, y: 62, scale: 0.92 },
            globalSpecInject: parsed.globalSpecInject !== false,
            collapsedGroups: parsed.collapsedGroups && typeof parsed.collapsedGroups === 'object' ? parsed.collapsedGroups : {},
          }
        }
      }
    } catch {
      graph = null
    }

    const isFresh = !graph
    if (!graph) {
      graph = buildInitialWorkflowGraph(materialNodes)
    }

    // 彻底移除历史画布中残留的 AGENTS.md (type === 'spec') 节点与引用边/分组
    const removedSpecIds = new Set(
      graph.nodes
        .filter((n) => n.type === 'spec' || n.id === 'n_agents')
        .map((n) => n.id),
    )
    const cleanedNodes = graph.nodes
      .filter((n) => !removedSpecIds.has(n.id))
      .map((n) => {
        if (n.materialNodeId != null) {
          const mat = materialNodes.find((m) => m.id === n.materialNodeId)
          if (!mat) return { ...n, materialNodeId: null, savedInLib: false }
          const take = getPrimaryTake(mat)
          if (n.type === 'source') {
            return {
              ...n,
              title: mat.title,
              outputUrl: take?.url || n.outputUrl,
              outputFileRef: take?.fileRef || n.outputFileRef,
              excerpt: typeof mat.content?.markdown === 'string' ? stripMdExcerpt(mat.content.markdown) : n.excerpt,
            }
          }
        }
        return n
      })
    const cleanedEdges = graph.edges.filter((e) => !removedSpecIds.has(e.from) && !removedSpecIds.has(e.to))
    const cleanedGroups = graph.groups
      .map((g) => ({ ...g, nodeIds: g.nodeIds.filter((id) => !removedSpecIds.has(id)) }))
      .filter((g) => g.nodeIds.length > 0)

    set({
      wfNodes: cleanedNodes,
      wfEdges: cleanedEdges,
      wfGroups: cleanedGroups,
      wfCam: graph.cam,
      globalSpecInject: graph.globalSpecInject,
      collapsedGroups: graph.collapsedGroups || {},
      wfUndoStack: [],
      wfRedoStack: [],
    })

    if (isFresh || removedSpecIds.size > 0) {
      get().persistWorkflowGraph()
    }

    // 恢复刷新前仍在后台执行的工具节点轮询
    for (const n of cleanedNodes) {
      if (n.type === 'tool' && n.status === 'running' && n.jobId) {
        startJobPolling(n.id, n.jobId)
      }
    }
  },

  syncAgentsSpecFromMaterials: (_materialNodes) => {
    // AGENTS.md 不再作为画布节点存在，仅在运行生成时由后台隐性读取注入。
  },

  persistWorkflowGraph: () => {
    const { projectId } = get()
    if (!projectId) return
    if (saveTimer) window.clearTimeout(saveTimer)
    saveTimer = window.setTimeout(async () => {
      const s = get()
      if (!s.projectId) return
      const payload: WorkflowGraphData = {
        nodes: s.wfNodes,
        edges: s.wfEdges,
        groups: s.wfGroups,
        cam: s.wfCam,
        globalSpecInject: s.globalSpecInject,
        collapsedGroups: s.collapsedGroups,
      }
      try {
        await api(`/api/workshop/projects/${s.projectId}/workspace/workflow`, {
          method: 'PUT',
          body: JSON.stringify({ graphJson: JSON.stringify(payload) }),
        })
      } catch {
        // 静默兜底，下次变更重试
      }
    }, 360)
  },

  setWfCam: (cam) => {
    set({ wfCam: cam })
    get().persistWorkflowGraph()
  },

  setGlobalSpecInject: (on) => {
    set({ globalSpecInject: on })
    get().persistWorkflowGraph()
    get().showToast(on ? '已开启全局规范自动注入' : '已暂停全局规范自动注入')
  },

  setSelectedWfNodeIds: (ids) => set({ selectedWfNodeIds: ids }),
  setExpandedWfNodeIds: (ids) => set({ expandedWfNodeIds: ids }),
  toggleExpandedWfNode: (id) =>
    set((s) => ({
      expandedWfNodeIds: s.expandedWfNodeIds.includes(id)
        ? s.expandedWfNodeIds.filter((x) => x !== id)
        : [...s.expandedWfNodeIds, id],
    })),

  setWfInputPanelOpen: (nodeId, open) =>
    set((s) => ({ wfInputPanelOpen: { ...s.wfInputPanelOpen, [nodeId]: open } })),

  focusWfNode: (id) =>
    set((s) => {
      const nextCollapsed = { ...s.collapsedGroups }
      for (const g of s.wfGroups) {
        if (g.nodeIds.includes(id) && nextCollapsed[g.id]) {
          nextCollapsed[g.id] = false
        }
      }
      return {
        collapsedGroups: nextCollapsed,
        selectedWfNodeIds: [id],
        focusWfNodeId: id,
        focusWfNodeSeq: s.focusWfNodeSeq + 1,
      }
    }),

  pushWfUndo: () => {
    if (inTransactionDepth > 0) return
    set((s) => ({
      wfUndoStack: [
        ...s.wfUndoStack.slice(-24),
        {
          nodes: JSON.parse(JSON.stringify(s.wfNodes)),
          edges: JSON.parse(JSON.stringify(s.wfEdges)),
          groups: JSON.parse(JSON.stringify(s.wfGroups)),
        },
      ],
      wfRedoStack: [],
    }))
  },

  undoWorkflow: () => {
    const { wfUndoStack, wfNodes, wfEdges, wfGroups } = get()
    if (!wfUndoStack.length) {
      get().showToast('没有可撤销的画布操作')
      return
    }
    const prev = wfUndoStack[wfUndoStack.length - 1]
    set((s) => ({
      wfNodes: prev.nodes,
      wfEdges: prev.edges,
      wfGroups: prev.groups,
      wfUndoStack: s.wfUndoStack.slice(0, -1),
      wfRedoStack: [...s.wfRedoStack, { nodes: wfNodes, edges: wfEdges, groups: wfGroups }],
    }))
    get().persistWorkflowGraph()
    get().showToast('已撤销上一步画布操作')
  },

  redoWorkflow: () => {
    const { wfRedoStack, wfNodes, wfEdges, wfGroups } = get()
    if (!wfRedoStack.length) {
      get().showToast('没有可重做的画布操作')
      return
    }
    const next = wfRedoStack[wfRedoStack.length - 1]
    set((s) => ({
      wfNodes: next.nodes,
      wfEdges: next.edges,
      wfGroups: next.groups,
      wfRedoStack: s.wfRedoStack.slice(0, -1),
      wfUndoStack: [...s.wfUndoStack, { nodes: wfNodes, edges: wfEdges, groups: wfGroups }],
    }))
    get().persistWorkflowGraph()
    get().showToast('已重做画布操作')
  },

  addSourceNodeFromMaterial: (material, pos) => {
    get().pushWfUndo()
    const kind = getNodeModality(material)
    const isEdit = kind === 'EDIT'
    const is3D = material.nodeType === 'SCENE_3D'
    const take = getPrimaryTake(material)
    const id = `n_src_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`
    const autoPos = pos ?? findFreeNodePosition(get().wfNodes, { width: 384, height: 260 })
    const node: WorkflowNode = {
      id,
      type: is3D ? 'scene3d' : 'source',
      materialNodeId: material.id,
      title: material.title,
      kind,
      color: isEdit ? MODALITY_COLOR.VIDEO : MODALITY_COLOR[kind],
      badgeColor: MODALITY_COLOR[kind],
      inColor: MODALITY_COLOR[kind],
      x: autoPos.x,
      y: autoPos.y,
      outputUrl: take?.url || '',
      outputFileRef: take?.fileRef || '',
      excerpt:
        material.nodeType === 'DOCUMENT'
          ? stripMdExcerpt(material.content?.markdown || material.description || '')
          : material.description || '',
      directorEpisodeId: material.content?.directorEpisodeId ?? null,
      savedInLib: true,
    }
    set((s) => ({ wfNodes: [...s.wfNodes, node], selectedWfNodeIds: [id] }))
    get().persistWorkflowGraph()
    return id
  },

  addInspirationCardNode: (card, pos) => {
    get().pushWfUndo()
    const id = `n_insp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`
    const existingCount = get().wfNodes.length
    const node: WorkflowNode = {
      id,
      type: 'source',
      materialNodeId: null,
      title: card.title,
      kind: 'IMAGE',
      color: MODALITY_COLOR.IMAGE,
      badgeColor: MODALITY_COLOR.IMAGE,
      inColor: MODALITY_COLOR.IMAGE,
      x: pos ? pos.x : 180 + (existingCount % 4) * 260,
      y: pos ? pos.y : 120 + Math.floor(existingCount / 4) * 180,
      outputUrl: card.url,
      outputFileRef: '',
      excerpt: card.promptHint || card.styleTag || '灵感参考图',
      savedInLib: false,
      isInspiration: true,
      inspirationBatchId: card.batchId,
      inspirationStyleTag: card.styleTag,
    }
    set((s) => ({ wfNodes: [...s.wfNodes, node] }))
    get().persistWorkflowGraph()
    return id
  },

  clearInspirationCards: (keepIds = []) => {
    const keepSet = new Set(keepIds)
    const { wfNodes, wfEdges } = get()
    const wiredIds = new Set(wfEdges.map((e) => e.from))
    const toRemove = wfNodes
      .filter((n) => n.isInspiration && !keepSet.has(n.id) && !wiredIds.has(n.id))
      .map((n) => n.id)
    if (!toRemove.length) return []
    const rmSet = new Set(toRemove)
    get().pushWfUndo()
    set((s) => ({
      wfNodes: s.wfNodes.filter((n) => !rmSet.has(n.id)),
      wfEdges: s.wfEdges.filter((e) => !rmSet.has(e.from) && !rmSet.has(e.to)),
      wfGroups: s.wfGroups
        .map((g) => ({ ...g, nodeIds: g.nodeIds.filter((id) => !rmSet.has(id)) }))
        .filter((g) => g.nodeIds.length > 0),
      selectedWfNodeIds: s.selectedWfNodeIds.filter((id) => !rmSet.has(id)),
      expandedWfNodeIds: s.expandedWfNodeIds.filter((id) => !rmSet.has(id)),
    }))
    get().persistWorkflowGraph()
    return toRemove
  },

  swapSourceNodeMaterial: (wfNodeId, material) => {
    const target = get().wfNodes.find((n) => n.id === wfNodeId)
    if (!target || target.type !== 'source') return false
    const matKind = getNodeModality(material)
    const rKind = matKind === 'EDIT' ? 'VIDEO' : matKind
    const nKind = target.kind === 'EDIT' ? 'VIDEO' : target.kind
    if (rKind !== nKind) {
      get().showToast(`类型不匹配：无法将「${matKind}」替换到「${target.kind}」输入节点`)
      return false
    }
    const take = getPrimaryTake(material)
    get().pushWfUndo()
    set((s) => ({
      wfNodes: s.wfNodes.map((n) =>
        n.id === wfNodeId
          ? {
              ...n,
              materialNodeId: material.id,
              title: material.title,
              outputUrl: take?.url || '',
              outputFileRef: take?.fileRef || '',
              excerpt:
                material.nodeType === 'DOCUMENT'
                  ? stripMdExcerpt(material.content?.markdown || material.description || '')
                  : material.description || '',
              savedInLib: true,
            }
          : n,
      ),
    }))
    get().persistWorkflowGraph()
    get().showToast(`已一键换料为「${material.title}」，下游连线与参数完整保留`)
    return true
  },

  appendToolNode: (sourceWfNodeId, tool, pos, srcKind, override) => {
    get().pushWfUndo()
    const { wfNodes, wfEdges, wfGroups } = get()
    const src = sourceWfNodeId ? wfNodes.find((n) => n.id === sourceWfNodeId) : null
    const id = `n_tool_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`
    const procSub = isProcessTool(tool.id) ? resolveProcessSubTool(tool.id) : undefined
    const defaultModel =
      override?.model ||
      procSub?.defaultModel ||
      tool.defaultModel ||
      (tool.kind === 'VIDEO'
        ? 'MiniMax-H3'
        : tool.kind === '3D'
          ? 'hy-3d-3.1'
          : tool.kind === 'AUDIO'
            ? 'minimax-speech-02'
            : tool.kind === 'DOCUMENT'
              ? 'deepseek-v4.1-flash'
              : 'qwen-image')
    // 生成模式由后端 Agent 轻量判断，前端不再持有 subMode
    const defaultSubMode = tool.presets?.[0] || ''
    const toolBox = estimateNodeBox({
      id,
      type: 'tool',
      toolId: tool.id,
      params: { ratio: src?.params?.ratio || '16:9' } as any,
    })
    const autoPos = pos ?? findFreeNodePosition(wfNodes, { src, width: toolBox.w, height: toolBox.h })
    const newNode: WorkflowNode = {
      id,
      type: 'tool',
      materialNodeId: null,
      // 处理节点默认选中第一个二级工具，且标题直接展示具体工具名，不带「图像处理」前缀
      title: procSub ? procSub.label : tool.label,
      toolId: tool.id,
      kind: tool.kind,
      color: MODALITY_COLOR[tool.kind] || MODALITY_COLOR.IMAGE,
      inColor: src ? src.color : srcKind ? MODALITY_COLOR[srcKind] : MODALITY_COLOR[tool.kind],
      spatial: Boolean(procSub ? procSub.spatial : tool.spatial),
      x: autoPos.x,
      y: autoPos.y,
      status: 'idle',
      savedInLib: false,
      params: {
        subMode: defaultSubMode,
        model: defaultModel,
        ratio: src?.params?.ratio || '16:9',
        resolution: tool.kind === 'VIDEO' ? '768P' : '2K',
        durationSec: 5,
        audioOn: true,
        seed: 'Auto',
        prompt: '',
        cost: override?.cost ?? (procSub ? procSub.cost : tool.cost),
        ...(procSub ? { extra: { subTool: procSub.id } } : {}),
      },
    }

    const nextEdges = src
      ? [...wfEdges, { id: `e_${id}`, from: src.id, to: id, status: 'pending' as const }]
      : wfEdges

    const nextGroups = wfGroups.map((g) =>
      src && g.nodeIds.includes(src.id) ? { ...g, nodeIds: [...g.nodeIds, id] } : g,
    )

    set({
      wfNodes: [...wfNodes, newNode],
      wfEdges: nextEdges,
      wfGroups: nextGroups,
      expandedWfNodeIds: [...get().expandedWfNodeIds.filter((x) => x !== id), id],
      selectedWfNodeIds: [id],
    })
    get().persistWorkflowGraph()
    return id
  },

  openMaterialOnCanvas: (material) => {
    const existing = get().wfNodes.find((n) => n.materialNodeId === material.id)
    if (existing) {
      get().setTopMode('canvas', { focusWfNodeId: existing.id })
      return
    }
    const snap = getSingleRecipeSnapshot(material)
    if (snap) {
      const rebuiltId = get().rebuildMaterialSnapshotOnCanvas(material)
      if (rebuiltId) {
        get().setTopMode('canvas', { focusWfNodeId: rebuiltId })
        return
      }
    }
    const srcId = get().addSourceNodeFromMaterial(material)
    get().setTopMode('canvas', { focusWfNodeId: srcId })
  },

  rebuildMaterialSnapshotOnCanvas: (material) => {
    const snap = getSingleRecipeSnapshot(material)
    if (!snap) return null
    get().pushWfUndo()

    const allMaterials = useWorkspaceStore.getState().nodes
    const baseX = 360 + (get().wfNodes.length % 4) * 40
    const baseY = 260 + (get().wfNodes.length % 4) * 40
    const toolWfId = `n_rb_${Date.now().toString(36)}`
    const take = getPrimaryTake(material)

    const newNodes: WorkflowNode[] = []
    const newEdges: WorkflowEdge[] = []
    const groupNodeIds: string[] = []

    // 还原该生成节点所引用的参考素材（只还原这一步节点及参考素材，不还原冗长全链路）
    const inputIds = Array.isArray(snap.inputNodeIds) ? snap.inputNodeIds : []
    inputIds.forEach((inId, idx) => {
      const refMat = allMaterials.find((m) => m.id === inId)
      if (!refMat) return
      const refKind = getNodeModality(refMat)
      const refTake = getPrimaryTake(refMat)
      const srcWfId = `n_rbs_${idx}_${Date.now().toString(36)}`
      newNodes.push({
        id: srcWfId,
        type: 'source',
        materialNodeId: refMat.id,
        title: refMat.title,
        kind: refKind,
        color: MODALITY_COLOR[refKind],
        inColor: MODALITY_COLOR[refKind],
        x: baseX,
        y: baseY + idx * 148,
        outputUrl: refTake?.url || '',
        outputFileRef: refTake?.fileRef || '',
        excerpt: refMat.nodeType === 'DOCUMENT' ? stripMdExcerpt(refMat.content?.markdown || '') : '',
        savedInLib: true,
      })
      groupNodeIds.push(srcWfId)
      newEdges.push({ id: `e_rb_${srcWfId}`, from: srcWfId, to: toolWfId, status: 'active' })
    })

    newNodes.push({
      id: toolWfId,
      type: 'tool',
      materialNodeId: material.id,
      title: snap.toolLabel || material.title,
      toolId: snap.toolId,
      kind: snap.kind,
      color: snap.color || MODALITY_COLOR[snap.kind],
      inColor: snap.inColor || MODALITY_COLOR.IMAGE,
      spatial: Boolean(snap.spatial),
      x: baseX + 330,
      y: baseY + 24,
      status: take?.url ? 'done' : 'idle',
      outputUrl: take?.url || '',
      outputFileRef: take?.fileRef || '',
      savedInLib: true,
      params: {
        model: snap.model || 'Qwen-Image',
        ratio: snap.ratio || '16:9',
        resolution: snap.resolution || (snap.kind === 'VIDEO' ? '768P' : '2K'),
        durationSec: snap.durationSec || 5,
        seed: snap.seed || 'Auto',
        prompt: snap.prompt || '',
        cost: snap.cost ?? 12,
      },
    })
    groupNodeIds.push(toolWfId)

    const grp: WorkflowFreeGroup = {
      id: `fg_rb_${Date.now().toString(36)}`,
      label: `还原节点 · ${material.title.slice(0, 14)}`,
      nodeIds: groupNodeIds,
    }

    set((s) => ({
      wfNodes: [...s.wfNodes, ...newNodes],
      wfEdges: [...s.wfEdges, ...newEdges],
      wfGroups: [...s.wfGroups, grp],
      expandedWfNodeIds: [...s.expandedWfNodeIds.filter((x) => x !== toolWfId), toolWfId],
      selectedWfNodeIds: [toolWfId],
    }))
    get().persistWorkflowGraph()
    get().showToast(`已根据「${material.title}」的节点快照在画布还原生成工位`)
    return toolWfId
  },

  updateWfNodeParams: (wfNodeId, patch) => {
    const target = get().wfNodes.find((n) => n.id === wfNodeId)
    // 图像 / 视频生成切换宽高比：清掉旧的拖拽尺寸，让节点宽度与图像区高度重新由比例决定
    const resetSize = 'ratio' in patch && isMediaGenTool(target?.toolId)
    set((s) => ({
      wfNodes: s.wfNodes.map((n) => {
        if (n.id !== wfNodeId || !n.params) return n
        const next = { ...n, params: { ...n.params, ...patch } }
        if (resetSize) {
          next.w = undefined
          next.h = undefined
        }
        return next
      }),
    }))
    get().persistWorkflowGraph()
    if ('prompt' in patch) {
      scheduleRefSync(wfNodeId, () => get().syncToolNodePromptRefs(wfNodeId))
    }
  },

  selectProcessSubTool: (wfNodeId, sub) => {
    set((s) => ({
      wfNodes: s.wfNodes.map((n) => {
        if (n.id !== wfNodeId || !n.params) return n
        const prevExtra = (n.params.extra || {}) as Record<string, unknown>
        const prevSubId = resolveProcessSubTool(n.toolId, prevExtra.subTool)?.id || 'edit'
        if (prevSubId === sub.id) return n
        const prevMap =
          prevExtra.subPrompts && typeof prevExtra.subPrompts === 'object'
            ? (prevExtra.subPrompts as Record<string, string>)
            : {}
        const nextSubPrompts: Record<string, string> = {
          ...prevMap,
          [prevSubId]: n.params.prompt || '',
        }
        const restoredPrompt = typeof nextSubPrompts[sub.id] === 'string' ? nextSubPrompts[sub.id] : ''
        return {
          ...n,
          title: isDefaultProcessTitle(n.title) ? sub.label : n.title,
          spatial: Boolean(sub.spatial),
          params: {
            ...n.params,
            prompt: restoredPrompt,
            model: sub.defaultModel,
            cost: sub.cost,
            extra: { ...prevExtra, subTool: sub.id, subPrompts: nextSubPrompts },
          },
        }
      }),
    }))
    get().persistWorkflowGraph()
  },

  pickRefForToolNode: (toolWfNodeId, material) => {
    const { wfNodes, wfEdges } = get()
    const tool = wfNodes.find((n) => n.id === toolWfNodeId)
    if (!tool || tool.type !== 'tool' || !tool.params) return null

    // 校验该素材模态是否符合当前节点可接入的参考类型
    const allowedModalities = getAllowedRefModalities(tool)
    if (!materialMatchesModalities(material, allowedModalities)) {
      return null
    }

    const upstreamIds = wfEdges.filter((e) => e.to === toolWfNodeId).map((e) => e.from)
    const existing = wfNodes.find(
      (n) => upstreamIds.includes(n.id) && n.materialNodeId === material.id && n.type !== 'tool',
    )

    let srcId = existing?.id
    if (!srcId) {
      srcId = get().addSourceNodeFromMaterial(material, {
        x: Math.max(24, tool.x - 340),
        y: tool.y + upstreamIds.length * 150,
      })
      get().connectWfEdge(srcId, toolWfNodeId)
      set((s) => ({
        wfNodes: s.wfNodes.map((n) => (n.id === srcId ? { ...n, autoRefOf: toolWfNodeId } : n)),
      }))
    }

    const refs = tool.params.refs || []
    const baseTitle = sanitizeRefTitle(material.title)
    const usedByOthers = new Set(
      refs
        .filter((r) => r.wfNodeId !== srcId)
        .map((r) => sanitizeRefTitle(r.title || wfNodes.find((x) => x.id === r.wfNodeId)?.title)),
    )
    let uniqueTitle = baseTitle
    if (usedByOthers.has(uniqueTitle)) {
      let seq = 2
      while (usedByOthers.has(`${baseTitle}(${seq})`)) seq += 1
      uniqueTitle = `${baseTitle}(${seq})`
    }

    const mapped = refs.find((r) => r.wfNodeId === srcId)
    if (mapped) {
      if (mapped.title) return mapped
      const upgraded: WorkflowPromptRef = { ...mapped, title: uniqueTitle }
      set((s) => ({
        wfNodes: s.wfNodes.map((node) =>
          node.id === toolWfNodeId && node.params
            ? {
                ...node,
                params: {
                  ...node.params,
                  refs: (node.params.refs || []).map((r) => (r.wfNodeId === srcId ? upgraded : r)),
                },
              }
            : node,
        ),
      }))
      get().persistWorkflowGraph()
      return upgraded
    }

    const maxN = Math.max(0, ...refs.map((r) => r.n), ...extractLegacyMarkerNs(tool.params.prompt || ''))
    const created: WorkflowPromptRef = { n: maxN + 1, wfNodeId: srcId!, title: uniqueTitle }
    set((s) => ({
      wfNodes: s.wfNodes.map((node) =>
        node.id === toolWfNodeId && node.params
          ? { ...node, params: { ...node.params, refs: [...(node.params.refs || []), created] } }
          : node,
      ),
    }))
    get().persistWorkflowGraph()
    return created
  },

  bindToolNodeInput: (toolWfNodeId, key, material) => {
    const { wfNodes, wfEdges } = get()
    const tool = wfNodes.find((n) => n.id === toolWfNodeId)
    if (!tool || tool.type !== 'tool' || !tool.params) return

    const upstreamIds = wfEdges.filter((e) => e.to === toolWfNodeId).map((e) => e.from)
    const existing = wfNodes.find(
      (n) => upstreamIds.includes(n.id) && n.materialNodeId === material.id && n.type !== 'tool',
    )

    let srcId = existing?.id
    if (!srcId) {
      srcId = get().addSourceNodeFromMaterial(material, {
        x: Math.max(24, tool.x - 340),
        y: tool.y + upstreamIds.length * 150,
      })
      get().connectWfEdge(srcId, toolWfNodeId)
      set((s) => ({
        wfNodes: s.wfNodes.map((n) => (n.id === srcId ? { ...n, autoRefOf: toolWfNodeId } : n)),
      }))
    }

    const multi = getToolInputParams(tool).find((x) => x.key === key)?.multiple
    set((s) => ({
      wfNodes: s.wfNodes.map((n) => {
        if (n.id !== toolWfNodeId || !n.params) return n
        // 同一份素材只保留在一行接入参数上：先从其他行摘掉，再写到目标行
        const inputs: Record<string, string[]> = {}
        for (const [k, v] of Object.entries(n.params.inputs || {})) {
          const list = inputBindingIds(v).filter((id) => id !== srcId)
          if (list.length) inputs[k] = list
        }
        const prev = inputs[key] || []
        inputs[key] = multi ? (prev.includes(srcId!) ? prev : [...prev, srcId!]) : [srcId!]
        return { ...n, params: { ...n.params, inputs } }
      }),
    }))
    get().persistWorkflowGraph()
  },

  unbindToolNodeInput: (toolWfNodeId, key, srcWfNodeId) => {
    set((s) => ({
      wfNodes: s.wfNodes.map((n) => {
        if (n.id !== toolWfNodeId || !n.params) return n
        const rest = inputBindingIds(n.params.inputs?.[key]).filter((id) => id !== srcWfNodeId)
        const inputs = { ...(n.params.inputs || {}) }
        if (rest.length) inputs[key] = rest
        else delete inputs[key]
        return { ...n, params: { ...n.params, inputs } }
      }),
      // 断开这条上游连线，否则下一帧又会被「按模态自动落位」放回这一行
      wfEdges: s.wfEdges.filter((e) => !(e.from === srcWfNodeId && e.to === toolWfNodeId)),
    }))
    get().persistWorkflowGraph()
  },

  // 画布拖线落在参数行上：只写 params.inputs，不新建上游节点；返回真实成功布尔值防止假成功提示
  bindWfInputSource: (toolWfNodeId, key, srcWfNodeId) => {
    if (!toolWfNodeId || !srcWfNodeId || toolWfNodeId === srcWfNodeId) return false
    const tool = get().wfNodes.find((n) => n.id === toolWfNodeId)
    const src = get().wfNodes.find((n) => n.id === srcWfNodeId)
    if (!tool || !src || tool.type !== 'tool' || !tool.params) return false
    const param = getToolInputParams(tool).find((x) => x.key === key)
    if (!param) return false
    if (!nodeMatchesModality(src, param.modality)) return false
    // 连线不存在才补：connectWfEdge 自带防环检查、撤销快照与提示，失败就不写绑定
    if (!get().wfEdges.some((e) => e.from === srcWfNodeId && e.to === toolWfNodeId)) {
      if (!get().connectWfEdge(srcWfNodeId, toolWfNodeId)) return false
    }
    set((s) => ({
      wfNodes: s.wfNodes.map((n) => {
        if (n.id !== toolWfNodeId || !n.params) return n
        // 同一份素材只留在目标行：先把这条上游从其他行摘掉
        const inputs: Record<string, string[]> = {}
        for (const [k, v] of Object.entries(n.params.inputs || {})) {
          const list = inputBindingIds(v).filter((id) => id !== srcWfNodeId)
          if (list.length) inputs[k] = list
        }
        const prev = inputs[key] || []
        inputs[key] = param.multiple
          ? prev.includes(srcWfNodeId)
            ? prev
            : [...prev, srcWfNodeId]
          : [srcWfNodeId]
        return { ...n, params: { ...n.params, inputs } }
      }),
    }))
    get().persistWorkflowGraph()
    return true
  },

  unbindWfInputSource: (toolWfNodeId, key, srcWfNodeId) => {
    set((s) => ({
      wfNodes: s.wfNodes.map((n) => {
        if (n.id !== toolWfNodeId || !n.params) return n
        const rest = inputBindingIds(n.params.inputs?.[key]).filter((id) => id !== srcWfNodeId)
        const inputs = { ...(n.params.inputs || {}) }
        if (rest.length) inputs[key] = rest
        else delete inputs[key]
        return { ...n, params: { ...n.params, inputs } }
      }),
    }))
    get().persistWorkflowGraph()
  },

  syncToolNodePromptRefs: (wfNodeId) => {
    const { wfNodes, wfEdges, wfGroups } = get()
    const tool = wfNodes.find((n) => n.id === wfNodeId)
    if (!tool || tool.type !== 'tool' || !tool.params) return
    const refs = tool.params.refs || []
    if (!refs.length) return

    const prompt = tool.params.prompt || ''
    const legacyNs = new Set(extractLegacyMarkerNs(prompt))
    const nodeById = new Map(wfNodes.map((n) => [n.id, n]))
    const keep: WorkflowPromptRef[] = []
    const dropNodeIds = new Set<string>()
    const dropEdgeIds = new Set<string>()

    for (const r of refs) {
      const up = nodeById.get(r.wfNodeId)
      const edge = wfEdges.find((e) => e.from === r.wfNodeId && e.to === wfNodeId)
      if (!up || !edge) continue // 悬空清理
      const title = r.title || sanitizeRefTitle(up.title)
      const hasByTitle = Boolean(title && prompt.includes(`@${title}`))
      const hasLegacy = legacyNs.has(r.n)
      if (hasByTitle || hasLegacy) {
        keep.push(r.title ? r : { ...r, title })
        continue
      }
      // 标记已从提示词删除：只回收「自动创建」的上游，手动连线不动画布
      if (up.autoRefOf === wfNodeId) {
        const hasOtherDownstream = wfEdges.some((e) => e.from === up.id && e.to !== wfNodeId)
        if (hasOtherDownstream) dropEdgeIds.add(edge.id)
        else dropNodeIds.add(up.id)
      }
    }

    const nextRefs = keep.filter((r) => !dropNodeIds.has(r.wfNodeId))
    const changedTitles = nextRefs.some((r, idx) => r.title !== refs[idx]?.title)
    if (!dropNodeIds.size && !dropEdgeIds.size && nextRefs.length === refs.length && !changedTitles) return

    set((s) => ({
      wfNodes: s.wfNodes
        .filter((n) => !dropNodeIds.has(n.id))
        .map((n) => (n.id === wfNodeId && n.params ? { ...n, params: { ...n.params, refs: nextRefs } } : n)),
      wfEdges: s.wfEdges.filter((e) => !dropEdgeIds.has(e.id) && !dropNodeIds.has(e.from) && !dropNodeIds.has(e.to)),
      wfGroups: s.wfGroups
        .map((g) => ({ ...g, nodeIds: g.nodeIds.filter((id) => !dropNodeIds.has(id)) }))
        .filter((g) => g.nodeIds.length > 0),
    }))
    get().persistWorkflowGraph()
  },

  moveWfNodes: (updates, pushUndo = false) => {
    if (pushUndo) get().pushWfUndo()
    const map = new Map(updates.map((u) => [u.id, u]))
    set((s) => ({
      wfNodes: s.wfNodes.map((n) => {
        const u = map.get(n.id)
        return u ? { ...n, x: Math.round(u.x), y: Math.round(u.y) } : n
      }),
    }))
    get().persistWorkflowGraph()
  },

  resizeWfNode: (wfNodeId, patch, pushUndo = false) => {
    if (pushUndo) get().pushWfUndo()
    set((s) => ({
      wfNodes: s.wfNodes.map((n) =>
        n.id === wfNodeId
          ? {
              ...n,
              x: patch.x != null ? Math.round(patch.x) : n.x,
              y: patch.y != null ? Math.round(patch.y) : n.y,
              w: patch.w != null ? Math.round(patch.w) : n.w,
              h: patch.h != null ? Math.round(patch.h) : n.h,
            }
          : n,
      ),
    }))
    get().persistWorkflowGraph()
  },

  connectWfEdge: (fromId, toId, moveEdgeId) => {
    if (fromId === toId) return false
    const { wfEdges, wfNodes } = get()
    const fromNode = wfNodes.find((n) => n.id === fromId)
    const toNode = wfNodes.find((n) => n.id === toId)
    if (!fromNode || !toNode || toNode.type === 'spec' || toNode.type === 'source' || toNode.type === 'scene3d') {
      return false
    }
    if (wfEdges.some((e) => e.from === fromId && e.to === toId && e.id !== moveEdgeId)) return false

    // 防环检查：禁止形成 DAG 循环
    const visited = new Set<string>([toId])
    const queue = [toId]
    while (queue.length) {
      const cur = queue.shift()!
      for (const e of wfEdges) {
        if (e.from === cur) {
          if (e.to === fromId) {
            get().showToast('不允许循环连线，请保持数据流向单向无环')
            return false
          }
          if (!visited.has(e.to)) {
            visited.add(e.to)
            queue.push(e.to)
          }
        }
      }
    }

    get().pushWfUndo()
    if (moveEdgeId) {
      const target = wfEdges.find((e) => e.id === moveEdgeId)
      if (!target) return false
      set({
        wfEdges: wfEdges.map((e) => (e.id === moveEdgeId ? { ...e, to: toId, status: 'pending' } : e)),
      })
    } else {
      set({
        wfEdges: [...wfEdges, { id: `e_${Date.now().toString(36)}`, from: fromId, to: toId, status: 'pending' }],
      })
    }
    get().persistWorkflowGraph()
    get().showToast(moveEdgeId ? '已改接连线' : '已连接节点数据流（双击连线或拖出输入端可断开）')
    return true
  },

  deleteWfEdge: (edgeId) => {
    get().pushWfUndo()
    set((s) => ({ wfEdges: s.wfEdges.filter((e) => e.id !== edgeId) }))
    get().persistWorkflowGraph()
    get().showToast('已断开连线（Ctrl+Z 可撤销）')
  },

  duplicateWfNode: (wfNodeId, withIncomingEdges = false) => {
    const src = get().wfNodes.find((n) => n.id === wfNodeId)
    if (!src || src.type === 'spec') return null
    get().pushWfUndo()
    const copy: WorkflowNode = JSON.parse(JSON.stringify(src))
    copy.id = `n_dup_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 4)}`
    const srcBox = estimateNodeBox(src)
    const dupPos = findFreeNodePosition(get().wfNodes, {
      src: { ...src, x: src.x - srcBox.w - 120, y: src.y + srcBox.h + 96 },
      width: srcBox.w,
      height: srcBox.h,
    })
    copy.x = dupPos.x
    copy.y = dupPos.y
    copy.materialNodeId = null
    copy.savedInLib = false
    copy.jobId = null
    if (copy.status === 'running') copy.status = 'idle'

    const extraEdges = withIncomingEdges
      ? get()
          .wfEdges.filter((e) => e.to === wfNodeId)
          .map((e, i) => ({
            id: `e_br_${Date.now().toString(36)}_${i}`,
            from: e.from,
            to: copy.id,
            status: 'pending' as const,
          }))
      : []

    set((s) => ({
      wfNodes: [...s.wfNodes, copy],
      wfEdges: [...s.wfEdges, ...extraEdges],
      selectedWfNodeIds: [copy.id],
      expandedWfNodeIds: copy.type === 'tool' ? [...s.expandedWfNodeIds.filter((x) => x !== copy.id), copy.id] : s.expandedWfNodeIds,
    }))
    get().persistWorkflowGraph()
    return copy.id
  },

  deleteWfNodes: (wfNodeIds) => {
    const delSet = new Set(
      wfNodeIds.filter((id) => {
        const n = get().wfNodes.find((x) => x.id === id)
        return n && n.type !== 'spec'
      }),
    )
    if (!delSet.size) {
      return
    }
    delSet.forEach(clearPoll)
    get().pushWfUndo()
    set((s) => ({
      wfNodes: s.wfNodes.filter((n) => !delSet.has(n.id)),
      wfEdges: s.wfEdges.filter((e) => !delSet.has(e.from) && !delSet.has(e.to)),
      wfGroups: s.wfGroups
        .map((g) => ({ ...g, nodeIds: g.nodeIds.filter((id) => !delSet.has(id)) }))
        .filter((g) => g.nodeIds.length > 0),
      selectedWfNodeIds: s.selectedWfNodeIds.filter((id) => !delSet.has(id)),
      expandedWfNodeIds: s.expandedWfNodeIds.filter((id) => !delSet.has(id)),
    }))
    get().persistWorkflowGraph()
    get().showToast(`已删除 ${delSet.size} 个画布节点（Ctrl+Z 可撤销）`)
  },

  copySelectedWfNodes: () => {
    const picked = get().wfNodes.filter((n) => get().selectedWfNodeIds.includes(n.id) && n.type !== 'spec')
    if (!picked.length) return
    set({ clipboard: JSON.parse(JSON.stringify(picked)) })
    get().showToast(`已复制 ${picked.length} 个画布节点`)
  },

  copyWfNode: (wfNodeId) => {
    const node = get().wfNodes.find((n) => n.id === wfNodeId && n.type !== 'spec')
    if (!node) return
    set({ clipboard: JSON.parse(JSON.stringify([node])) })
    get().showToast(`已复制「${node.title}」，Ctrl+V 粘贴到鼠标位置`)
  },

  pasteWfNodes: (at) => {
    const { clipboard } = get()
    if (!clipboard.length) return
    get().pushWfUndo()
    // 有落点时把剪贴板内容的外框左上角对到光标处，实现粘贴到任意位置
    const dx = at ? at.x - Math.min(...clipboard.map((c) => c.x)) : 44
    const dy = at ? at.y - Math.min(...clipboard.map((c) => c.y)) : 44
    const newIds: string[] = []
    const copies = clipboard.map((src, idx) => {
      const c: WorkflowNode = JSON.parse(JSON.stringify(src))
      c.id = `n_cp_${Date.now().toString(36)}_${idx}`
      c.x += dx
      c.y += dy
      c.materialNodeId = null
      c.savedInLib = false
      c.jobId = null
      if (c.status === 'running') c.status = 'idle'
      newIds.push(c.id)
      return c
    })
    set((s) => ({
      wfNodes: [...s.wfNodes, ...copies],
      selectedWfNodeIds: newIds,
    }))
    get().persistWorkflowGraph()
    get().showToast(`已粘贴 ${copies.length} 个节点副本`)
  },

  groupSelectedWfNodes: (label) => {
    const valid = get().selectedWfNodeIds.filter((id) =>
      get().wfNodes.some((n) => n.id === id && n.type !== 'spec'),
    )
    if (!valid.length) {
      get().showToast('请先选中（或按住 Shift 框选）要成组的节点')
      return
    }
    get().groupWfNodes(valid, label)
  },

  groupWfNodes: (nodeIds, label, opts) => {
    const valid = Array.from(new Set(nodeIds)).filter((id) =>
      get().wfNodes.some((n) => n.id === id && n.type !== 'spec'),
    )
    if (!valid.length) return null
    if (!opts?.skipUndo) get().pushWfUndo()
    let createdId: string | null = null
    set((s) => {
      // 单层扁平铁律：先从旧组移出，再成新组
      const cleaned = s.wfGroups
        .map((g) => ({ ...g, nodeIds: g.nodeIds.filter((id) => !valid.includes(id)) }))
        .filter((g) => g.nodeIds.length > 0)
      createdId = `fg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`
      const nextGroup: WorkflowFreeGroup = {
        id: createdId,
        label: (label || '').trim() || `自由工位 ${cleaned.length + 1}`,
        nodeIds: [...valid],
      }
      return { wfGroups: [...cleaned, nextGroup] }
    })
    if (inTransactionDepth === 0) get().persistWorkflowGraph()
    get().showToast(`已将 ${valid.length} 个节点打成自由分组`)
    return createdId
  },

  runWfTransaction: (fn, toastMessage, opts) => {
    if (inTransactionDepth === 0 && !opts?.skipUndo) get().pushWfUndo()
    inTransactionDepth += 1
    try {
      fn()
    } finally {
      inTransactionDepth -= 1
      if (inTransactionDepth === 0) {
        get().persistWorkflowGraph()
        if (toastMessage) get().showToast(toastMessage)
      }
    }
  },

  renameWfGroup: (groupId, label) => {
    const trimmed = label.trim()
    if (!trimmed) return
    get().pushWfUndo()
    set((s) => ({
      wfGroups: s.wfGroups.map((g) => (g.id === groupId ? { ...g, label: trimmed } : g)),
    }))
    get().persistWorkflowGraph()
  },

  toggleWfGroupCollapse: (groupId) => {
    set((s) => ({
      collapsedGroups: { ...s.collapsedGroups, [groupId]: !s.collapsedGroups[groupId] },
    }))
    get().persistWorkflowGraph()
  },

  ungroupWfGroup: (groupId) => {
    get().pushWfUndo()
    set((s) => {
      const nextCollapsed = { ...s.collapsedGroups }
      delete nextCollapsed[groupId]
      return {
        wfGroups: s.wfGroups.filter((g) => g.id !== groupId),
        collapsedGroups: nextCollapsed,
      }
    })
    get().persistWorkflowGraph()
    get().showToast('已解散自由分组（节点原地保留）')
  },

  moveWfNodeToGroup: (wfNodeId, targetGroupId) => {
    get().pushWfUndo()
    set((s) => {
      const stripped = s.wfGroups
        .map((g) => ({ ...g, nodeIds: g.nodeIds.filter((id) => id !== wfNodeId) }))
        .filter((g) => g.nodeIds.length > 0)
      const next = targetGroupId
        ? stripped.map((g) => (g.id === targetGroupId ? { ...g, nodeIds: [...g.nodeIds, wfNodeId] } : g))
        : stripped
      return { wfGroups: next }
    })
    get().persistWorkflowGraph()
    get().showToast(targetGroupId ? '已移入自由分组' : '已移出自由分组')
  },

  autoLayoutWorkflow: (opts) => {
    const { wfNodes, wfEdges } = get()
    const explicitSet = opts?.nodeIds?.length ? new Set(opts.nodeIds) : null
    const scopeNodes = wfNodes.filter((n) => {
      if (n.type === 'spec' || n.id === 'n_agents') return false
      if (explicitSet) return explicitSet.has(n.id)
      return !n.isCompareOld
    })
    if (!scopeNodes.length) return 0

    const scopeIds = new Set(scopeNodes.map((n) => n.id))
    const nodeById = new Map(scopeNodes.map((n) => [n.id, n]))
    const boxOf = (id: string) => {
      const n = nodeById.get(id)!
      return estimateNodeBox(n)
    }

    const scopeEdges = wfEdges.filter((e) => scopeIds.has(e.from) && scopeIds.has(e.to))
    const outMap = new Map<string, string[]>()
    const inMap = new Map<string, string[]>()
    for (const n of scopeNodes) {
      outMap.set(n.id, [])
      inMap.set(n.id, [])
    }
    for (const e of scopeEdges) {
      outMap.get(e.from)!.push(e.to)
      inMap.get(e.to)!.push(e.from)
    }

    const dagNodes = scopeNodes.filter(
      (n) => (outMap.get(n.id)!.length > 0 || inMap.get(n.id)!.length > 0),
    )
    const standaloneNodes = scopeNodes.filter(
      (n) => outMap.get(n.id)!.length === 0 && inMap.get(n.id)!.length === 0 && (explicitSet || !n.isInspiration),
    )

    // 计算节点在某个共同下游里的槽位顺序（如首帧排在尾帧上方）
    const slotOrderOf = (parentId: string, childId: string): number => {
      const child = nodeById.get(childId)
      if (!child || child.type !== 'tool' || !child.params?.inputs) return 999
      const params = getToolInputParams(child).filter((p) => !p.action)
      for (let i = 0; i < params.length; i++) {
        const ids = inputBindingIds(child.params.inputs[params[i].key])
        if (ids.includes(parentId)) return i
      }
      return 999
    }

    const COL_GAP = 140
    const ROW_GAP = 80
    const COMPONENT_GAP = 120
    const nextPos = new Map<string, { x: number; y: number }>()

    const isPartial = Boolean(explicitSet)
    const anchorX = isPartial ? Math.max(160, Math.min(...scopeNodes.map((n) => n.x))) : 240
    const anchorY = isPartial ? Math.max(120, Math.min(...scopeNodes.map((n) => n.y))) : 180

    // 1. 按弱连通分量拆解 DAG
    const visited = new Set<string>()
    const components: string[][] = []
    for (const n of dagNodes) {
      if (visited.has(n.id)) continue
      const comp: string[] = []
      const q = [n.id]
      visited.add(n.id)
      while (q.length) {
        const cur = q.shift()!
        comp.push(cur)
        for (const nxt of [...(outMap.get(cur) || []), ...(inMap.get(cur) || [])]) {
          if (!visited.has(nxt) && nodeById.has(nxt)) {
            visited.add(nxt)
            q.push(nxt)
          }
        }
      }
      components.push(comp)
    }

    let cursorY = anchorY

    for (const comp of components) {
      const compSet = new Set(comp)
      // 拓扑最长路径分层（防环兜底）
      const inDeg = new Map<string, number>()
      const layer = new Map<string, number>()
      for (const id of comp) {
        const deg = (inMap.get(id) || []).filter((p) => compSet.has(p)).length
        inDeg.set(id, deg)
        layer.set(id, 0)
      }
      const q = comp.filter((id) => (inDeg.get(id) || 0) === 0)
      let processed = 0
      while (q.length) {
        const u = q.shift()!
        processed++
        for (const v of (outMap.get(u) || []).filter((x) => compSet.has(x))) {
          layer.set(v, Math.max(layer.get(v) || 0, (layer.get(u) || 0) + 1))
          const nd = (inDeg.get(v) || 0) - 1
          inDeg.set(v, nd)
          if (nd === 0) q.push(v)
        }
      }
      // 残余节点（极少见环）兜底分层
      if (processed < comp.length) {
        for (const id of comp) {
          if (!layer.has(id)) layer.set(id, 0)
        }
      }

      // 将入度为 0 且只连向深层 (L >= 2) 的根节点前移到 L - 1，贴近目标节点
      for (const id of comp) {
        const parents = (inMap.get(id) || []).filter((p) => compSet.has(p))
        const children = (outMap.get(id) || []).filter((c) => compSet.has(c))
        if (parents.length === 0 && children.length > 0) {
          const minChildLayer = Math.min(...children.map((c) => layer.get(c) || 0))
          if (minChildLayer >= 2) layer.set(id, minChildLayer - 1)
        }
      }

      const maxLayer = Math.max(...comp.map((id) => layer.get(id) || 0))
      const layers: string[][] = Array.from({ length: maxLayer + 1 }, () => [])
      for (const id of comp) {
        layers[layer.get(id) || 0].push(id)
      }

      // 第 0 层：若共享同一下游节点，优先按槽位顺序（首帧→尾帧→参考图）排序；其余按原 y 排序
      if (layers[0]?.length > 1) {
        layers[0].sort((a, b) => {
          const childA = outMap.get(a) || []
          const childB = outMap.get(b) || []
          const sharedChild = childA.find((c) => childB.includes(c))
          if (sharedChild) {
            const sa = slotOrderOf(a, sharedChild)
            const sb = slotOrderOf(b, sharedChild)
            if (sa !== sb) return sa - sb
          }
          return (nodeById.get(a)?.y || 0) - (nodeById.get(b)?.y || 0)
        })
      }

      // 每列宽度与 X 坐标
      const colWidths = layers.map((ids) => Math.max(...ids.map((id) => boxOf(id).w), 260))
      const colX: number[] = []
      let cx = anchorX
      for (let l = 0; l <= maxLayer; l++) {
        colX.push(cx)
        cx += colWidths[l] + COL_GAP
      }

      // 估算每列总高度，让较矮列垂直居中对齐最高列
      const colHeights = layers.map((ids) =>
        ids.reduce((sum, id) => sum + boxOf(id).h, 0) + Math.max(0, ids.length - 1) * ROW_GAP,
      )
      const compMaxH = Math.max(...colHeights, 240)

      // 逐层排 Y（后层按上游重心排序，若单节点有 >=2 上游则直接对准上游中点）
      const tempY = new Map<string, number>()
      for (let l = 0; l <= maxLayer; l++) {
        const ids = layers[l]
        if (l > 0 && ids.length > 1) {
          ids.sort((a, b) => {
            const pa = (inMap.get(a) || []).filter((p) => tempY.has(p))
            const pb = (inMap.get(b) || []).filter((p) => tempY.has(p))
            const ya = pa.length
              ? pa.reduce((s, p) => s + (tempY.get(p)! + boxOf(p).h / 2), 0) / pa.length
              : (nodeById.get(a)?.y || 0)
            const yb = pb.length
              ? pb.reduce((s, p) => s + (tempY.get(p)! + boxOf(p).h / 2), 0) / pb.length
              : (nodeById.get(b)?.y || 0)
            return ya - yb
          })
        }

        if (l > 0 && ids.length === 1) {
          const single = ids[0]
          const parents = (inMap.get(single) || []).filter((p) => tempY.has(p))
          if (parents.length >= 2) {
            const minP = Math.min(...parents.map((p) => tempY.get(p)!))
            const maxP = Math.max(...parents.map((p) => tempY.get(p)! + boxOf(p).h))
            const centeredY = Math.round((minP + maxP) / 2 - boxOf(single).h / 2)
            tempY.set(single, Math.max(cursorY, centeredY))
            continue
          }
        }

        let cy = cursorY + Math.round((compMaxH - colHeights[l]) / 2)
        for (const id of ids) {
          tempY.set(id, cy)
          cy += boxOf(id).h + ROW_GAP
        }
      }

      // 归一化组件顶部至 cursorY（防单节点对齐时往上溢出）
      const compMinY = Math.min(...comp.map((id) => tempY.get(id) ?? cursorY))
      const shiftY = cursorY - compMinY
      let compBottom = cursorY
      for (let l = 0; l <= maxLayer; l++) {
        for (const id of layers[l]) {
          const py = Math.round((tempY.get(id) ?? cursorY) + shiftY)
          nextPos.set(id, { x: Math.round(colX[l]), y: py })
          compBottom = Math.max(compBottom, py + boxOf(id).h)
        }
      }
      cursorY = compBottom + COMPONENT_GAP
    }

    // 2. 孤立节点：按 3 列整洁网格排在 DAG 分量下方（使用真实节点宽高）
    if (standaloneNodes.length > 0) {
      const sortedStandalone = [...standaloneNodes].sort((a, b) =>
        Math.abs(a.y - b.y) > 120 ? a.y - b.y : a.x - b.x,
      )
      const cols =
        isPartial && sortedStandalone.length <= 4
          ? Math.max(1, sortedStandalone.length)
          : Math.min(3, Math.max(1, sortedStandalone.length))
      for (let i = 0; i < sortedStandalone.length; i += cols) {
        const rowItems = sortedStandalone.slice(i, i + cols)
        let rx = anchorX
        let rowMaxH = 0
        for (const item of rowItems) {
          const box = boxOf(item.id)
          nextPos.set(item.id, { x: Math.round(rx), y: Math.round(cursorY) })
          rx += box.w + 96
          rowMaxH = Math.max(rowMaxH, box.h)
        }
        cursorY += rowMaxH + 96
      }
    }

    // 3. 局部整理（partial）防撞外部未选节点：若整个块会压到外部节点，整体下移避让
    if (isPartial && nextPos.size > 0) {
      const external = wfNodes.filter(
        (n) => n.type !== 'spec' && n.id !== 'n_agents' && !scopeIds.has(n.id),
      )
      if (external.length > 0) {
        const computeBlockBounds = (dy: number) => {
          let bx1 = Infinity, by1 = Infinity, bx2 = -Infinity, by2 = -Infinity
          for (const [id, p] of nextPos.entries()) {
            const box = boxOf(id)
            bx1 = Math.min(bx1, p.x)
            by1 = Math.min(by1, p.y + dy)
            bx2 = Math.max(bx2, p.x + box.w)
            by2 = Math.max(by2, p.y + dy + box.h)
          }
          return { bx1, by1, bx2, by2 }
        }
        let extraDy = 0
        for (let attempt = 0; attempt < 12; attempt++) {
          const b = computeBlockBounds(extraDy)
          const hit = external.find((en) => {
            const eb = estimateNodeBox(en)
            return b.bx1 < en.x + eb.w + 64 && b.bx2 + 64 > en.x && b.by1 < en.y + eb.h + 64 && b.by2 + 64 > en.y
          })
          if (!hit) break
          const hb = estimateNodeBox(hit)
          extraDy = hit.y + hb.h + 96 - computeBlockBounds(0).by1
        }
        if (extraDy > 0) {
          for (const [id, p] of nextPos.entries()) {
            nextPos.set(id, { x: p.x, y: Math.round(p.y + extraDy) })
          }
        }
      }
    }

    if (!opts?.skipUndo) get().pushWfUndo()
    set((s) => ({
      wfNodes: s.wfNodes.map((n) => {
        const p = nextPos.get(n.id)
        return p ? { ...n, x: p.x, y: p.y } : n
      }),
    }))
    get().persistWorkflowGraph()
    if (!isPartial) get().showToast(`已整理 ${nextPos.size} 个节点的画布排版`)
    return nextPos.size
  },

  requestRunWfToolNode: (wfNodeId) => {
    const { wfNodes, wfEdges } = get()
    const node = wfNodes.find((n) => n.id === wfNodeId)
    if (!node || node.type !== 'tool' || node.status === 'running') return

    const hasDownstream = wfEdges.some((e) => e.from === wfNodeId)
    const isSaved = Boolean(node.savedInLib && node.materialNodeId)

    // 关键约束：已保存为素材 或 已有下游连线时，用户手动重做给出轻提示建议新建分支
    if (node.status === 'done' && (hasDownstream || isSaved)) {
      const reason =
        hasDownstream && isSaved
          ? '该节点已保存为素材且连有下游工位，直接覆盖可能破坏原路线对应关系。建议新建分支保留原结果。'
          : isSaved
            ? '该节点的产物已保存到素材区，建议新建分支尝试新参数，避免丢失原生成记录。'
            : '该节点已连接下游工位，建议新建分支保留原路线。'
      set({
        branchPrompt: {
          wfNodeId,
          reason,
          onConfirmBranch: () => {
            set({ branchPrompt: null })
            const branchId = get().duplicateWfNode(wfNodeId, true)
            if (branchId) {
              get().showToast('已新建分支节点并继承上游连线，开始运行')
              void get().executeRunWfToolNode(branchId)
            }
          },
          onConfirmOverwrite: () => {
            set({ branchPrompt: null })
            void get().executeRunWfToolNode(wfNodeId)
          },
        },
      })
      return
    }

    void get().executeRunWfToolNode(wfNodeId)
  },

  executeRunWfToolNode: async (wfNodeId) => {
    const { projectId, wfNodes, wfEdges, globalSpecInject } = get()
    const node = wfNodes.find((n) => n.id === wfNodeId)
    if (!projectId || !node || node.type !== 'tool' || !node.params) return

    const isImageLocalCrop =
      isProcessTool(node.toolId) &&
      node.kind === 'IMAGE' &&
      resolveProcessSubTool(node.toolId, node.params.extra?.subTool)?.id === 'crop'

    if (isImageLocalCrop) {
      const upstreamNodes = wfEdges
        .filter((e) => e.to === wfNodeId)
        .map((e) => wfNodes.find((x) => x.id === e.from))
        .filter((x): x is WorkflowNode => Boolean(x))
      const bindings = resolveInputBindings(node, upstreamNodes)
      const baseNode = bindings[0]?.nodes?.[0]
      const srcUrl = (node.status === 'done' && node.outputUrl) || baseNode?.outputUrl
      if (!srcUrl) {
        get().showToast('请先接入底图后再应用裁切')
        return
      }
      set((s) => ({
        wfNodes: s.wfNodes.map((n) =>
          n.id === wfNodeId ? { ...n, status: 'running', progress: 45, errorMsg: null } : n,
        ),
      }))
      try {
        const { blob, width, height } = await renderCroppedImageBlob(
          srcUrl,
          (node.params.extra || {}) as Record<string, unknown>,
        )
        const fd = new FormData()
        fd.append('file', new File([blob], `crop_${Date.now()}.png`, { type: 'image/png' }))
        const token = localStorage.getItem('token')
        const upRes = await fetch('/api/workshop/canvas/upload', {
          method: 'POST',
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          body: fd,
        })
        if (!upRes.ok) throw new Error(`上传裁切结果失败 (${upRes.status})`)
        const uploaded = (await upRes.json()) as { fileRef: string; url: string }
        set((s) => ({
          wfNodes: s.wfNodes.map((n) => {
            if (n.id !== wfNodeId || !n.params) return n
            const prevExtra = (n.params.extra || {}) as Record<string, unknown>
            return {
              ...n,
              status: 'done',
              progress: 100,
              errorMsg: null,
              outputUrl: uploaded.url,
              outputFileRef: uploaded.fileRef,
              savedInLib: false,
              params: {
                ...n.params,
                extra: {
                  ...prevExtra,
                  cropRatio: 'free',
                  cropRotate: 0,
                  cropFlipH: false,
                  cropFlipV: false,
                  cropRect: { x: 0, y: 0, w: 1, h: 1 },
                },
              },
            }
          }),
          wfEdges: s.wfEdges.map((e) => (e.to === wfNodeId ? { ...e, status: 'active' as const } : e)),
        }))
        get().persistWorkflowGraph()
        get().showToast(`已完成本地裁切（${width}×${height}）`)
      } catch (err) {
        const msg = err instanceof Error ? err.message : '本地裁切失败'
        set((s) => ({
          wfNodes: s.wfNodes.map((n) =>
            n.id === wfNodeId ? { ...n, status: 'error', progress: 0, errorMsg: msg } : n,
          ),
        }))
        get().showToast(msg)
      }
      return
    }

    const toolDef = node.toolId ? findToolById(node.toolId) : undefined
    const modelMeta = findModelCatalogItem(node.params.model)
    const modelReady = modelMeta ? modelMeta.backendReady !== false : true
    const isRealSupported = toolDef?.backendReady && modelReady && (node.kind === 'IMAGE' || node.kind === 'VIDEO')

    if (!isRealSupported) {
      get().showToast(
        modelMeta && !modelReady
          ? `「${modelMeta.name}」当前为待接入占位，可先编排参数或切换已接通模型`
          : `「${node.title}」当前为待接入占位，可先编排画布与参数`,
      )
      return
    }

    const isOutpaintProcess =
      isProcessTool(node.toolId) &&
      resolveProcessSubTool(node.toolId, node.params.extra?.subTool)?.id === 'outpaint'
    const promptText = (node.params.prompt || '').trim()
    if (!promptText && !isOutpaintProcess) {
      get().showToast('请先填写画面/运动提示词后再运行')
      return
    }

    // 收集上游连线节点的参考文件 & 全局 AGENTS.md 规范
    const upstreamNodes = wfEdges
      .filter((e) => e.to === wfNodeId)
      .map((e) => wfNodes.find((x) => x.id === e.from))
      .filter((x): x is WorkflowNode => Boolean(x))

    // 参考顺序：按接入参数的行序（首帧 / 尾帧 / 参考图 …），未落入任何参数的上游按连线顺序追加在后；
    // 标签沿用提示词里的 @素材名 标记，未标记的参考直接给出接入参数名，不让模型自行判断角色
    const bindings = resolveInputBindings(node, upstreamNodes)
    const boundNodes = bindings.flatMap((b) => b.nodes)
    const boundIds = new Set(boundNodes.map((u) => u.id))
    const paramLabelById = new Map<string, string>()
    for (const b of bindings) for (const u of b.nodes) paramLabelById.set(u.id, b.param.label)
    const orderedUpstreams = [...boundNodes, ...upstreamNodes.filter((u) => !boundIds.has(u.id))]
    const refByNodeId = new Map((node.params.refs || []).map((r) => [r.wfNodeId, r]))
    const orderedRefs: Array<{ fileRef: string; label: string }> = []
    const pushRef = (up: WorkflowNode, fileRef: string) => {
      const refEntry = refByNodeId.get(up.id)
      const refTitle = refEntry ? refEntry.title || sanitizeRefTitle(up.title) : ''
      orderedRefs.push({ fileRef, label: refTitle ? `@${refTitle}` : paramLabelById.get(up.id) || '' })
    }

    let docContext = ''
    for (const up of orderedUpstreams) {
      if (up.outputFileRef) pushRef(up, up.outputFileRef)
      else if (up.materialNodeId) {
        const mat = useWorkspaceStore.getState().nodes.find((m) => m.id === up.materialNodeId)
        const take = mat ? getPrimaryTake(mat) : undefined
        if (take?.fileRef) pushRef(up, take.fileRef)
        else if (mat?.nodeType === 'DOCUMENT' && mat.content?.markdown) {
          docContext += `\n[参考文档:${mat.title}] ${stripMdExcerpt(mat.content.markdown)}`
        }
      }
    }
    const refFileRefs = orderedRefs.map((r) => r.fileRef)
    const referenceLabels = orderedRefs.map((r) => r.label)

    let finalPrompt = promptText
    if (docContext) finalPrompt += docContext
    if (globalSpecInject) {
      const agentsMat = useWorkspaceStore.getState().nodes.find(isAgentsSpecNode)
      const specExcerpt = stripMdExcerpt(agentsMat?.content?.markdown || '')
      if (specExcerpt) {
        finalPrompt = `${finalPrompt}\n（遵循项目规范：${specExcerpt.slice(0, 120)}）`
      }
    }

    // 先落盘当前画布图，保证后端写回节点结果时能找到 wfNodeId
    set((s) => ({
      wfNodes: s.wfNodes.map((n) =>
        n.id === wfNodeId ? { ...n, status: 'running', progress: 15, errorMsg: null } : n,
      ),
    }))
    const sNow = get()
    try {
      await api(`/api/workshop/projects/${projectId}/workspace/workflow`, {
        method: 'PUT',
        body: JSON.stringify({
          graphJson: JSON.stringify({
            nodes: sNow.wfNodes,
            edges: sNow.wfEdges,
            groups: sNow.wfGroups,
            cam: sNow.wfCam,
            globalSpecInject: sNow.globalSpecInject,
            collapsedGroups: sNow.collapsedGroups,
          }),
        }),
      })

      const res = await api<{ jobId: number; status: string }>(
        `/api/workshop/projects/${projectId}/workspace/workflow/run-node`,
        {
          method: 'POST',
          body: JSON.stringify({
            wfNodeId,
            toolId: node.toolId,
            mediaType: node.kind,
            prompt: finalPrompt,
            model: node.params.model,
            aspectRatio: node.params.ratio === 'auto' ? '16:9' : node.params.ratio,
            resolution: node.params.resolution,
            durationSec: node.params.durationSec || 5,
            referenceFileRefs: refFileRefs,
            referenceLabels,
            skillIds: (node.params.skills || []).map((s) => s.id),
          }),
        },
      )

      set((s) => ({
        wfNodes: s.wfNodes.map((n) =>
          n.id === wfNodeId ? { ...n, status: 'running', jobId: res.jobId, progress: 22 } : n,
        ),
      }))
      startJobPolling(wfNodeId, res.jobId)
    } catch (err: any) {
      set((s) => ({
        wfNodes: s.wfNodes.map((n) =>
          n.id === wfNodeId
            ? { ...n, status: 'error', errorMsg: err?.message || '提交生成任务失败', jobId: null }
            : n,
        ),
      }))
      get().persistWorkflowGraph()
      get().showToast(err?.message || '提交生成任务失败')
    }
  },

  cancelWfToolNode: async (wfNodeId) => {
    const node = get().wfNodes.find((n) => n.id === wfNodeId)
    clearPoll(wfNodeId)
    if (node?.jobId) {
      try {
        await api(`/api/workshop/jobs/${node.jobId}/cancel`, { method: 'POST' })
      } catch {
        // 忽略已结束任务
      }
    }
    set((s) => ({
      wfNodes: s.wfNodes.map((n) =>
        n.id === wfNodeId
          ? { ...n, status: n.outputUrl ? 'done' : 'idle', jobId: null, errorMsg: null }
          : n,
      ),
    }))
    get().persistWorkflowGraph()
    get().showToast('已取消该节点运行')
  },

  saveWfNodeToMaterial: async (wfNodeId, mode, targetParentId = null) => {
    const { wfNodes, wfEdges } = get()
    const node = wfNodes.find((n) => n.id === wfNodeId)
    if (!node) return null

    if (node.type === 'tool' && !node.outputFileRef && !node.outputUrl) {
      get().showToast('该节点还没有生成结果，请先运行后再保存为素材')
      return null
    }

    const upstreamMaterialIds = wfEdges
      .filter((e) => e.to === wfNodeId)
      .map((e) => wfNodes.find((x) => x.id === e.from)?.materialNodeId)
      .filter((id): id is number => typeof id === 'number')

    const upstreamFileRefs = wfEdges
      .filter((e) => e.to === wfNodeId)
      .map((e) => wfNodes.find((x) => x.id === e.from)?.outputFileRef)
      .filter((f): f is string => Boolean(f))

    const snapshot: SingleNodeRecipeSnapshot | null =
      node.type === 'tool' && node.params
        ? {
            toolId: node.toolId || (node.kind === 'VIDEO' ? 'video.i2v' : 'image.generate'),
            toolLabel: node.title,
            kind: node.kind,
            color: node.color,
            inColor: node.inColor,
            spatial: node.spatial,
            model: node.params.model,
            ratio: node.params.ratio,
            resolution: node.params.resolution,
            durationSec: node.params.durationSec,
            seed: node.params.seed || 'Auto',
            cost: node.params.cost,
            prompt: node.params.prompt || '',
            inputNodeIds: upstreamMaterialIds,
            inputFileRefs: upstreamFileRefs,
            createdAt: new Date().toISOString(),
          }
        : null

    const takeId = `wf-${Date.now().toString(36)}`
    const takeKind = node.kind === 'VIDEO' ? 'VIDEO' : node.kind === 'AUDIO' ? 'AUDIO' : 'IMAGE'
    const singleTake = {
      id: takeId,
      kind: takeKind as 'IMAGE' | 'VIDEO' | 'AUDIO',
      fileRef: node.outputFileRef || '',
      url: node.outputUrl || (node.outputFileRef ? `/api/files/${node.outputFileRef}` : ''),
      name: node.title,
      status: 'READY' as const,
      prompt: node.params?.prompt,
      model: node.params?.model,
      aspectRatio: node.params?.ratio,
      resolution: node.params?.resolution,
      durationSec: node.params?.durationSec,
      creditsCost: node.params?.cost,
      createdAt: new Date().toISOString(),
    }

    const wsStore = useWorkspaceStore.getState()
    if (mode === 'overwrite' && node.materialNodeId) {
      const existingMat = wsStore.nodes.find((m) => m.id === node.materialNodeId)
      const updated = await wsStore.updateNode(node.materialNodeId, {
        favoriteTakeId: takeId,
        takes: [singleTake],
        content: {
          ...(existingMat?.content || {}),
          singleAsset: true,
          ...(snapshot ? { recipeSnapshot: snapshot } : {}),
        },
      })
      set((s) => ({
        wfNodes: s.wfNodes.map((n) => (n.id === wfNodeId ? { ...n, savedInLib: true } : n)),
      }))
      get().persistWorkflowGraph()

      // 策略 A：若该素材被 >=2 个其他正式素材的节点快照引用，唤醒创作助手语义级联动评估
      const allMats = useWorkspaceStore.getState().nodes
      const dependents = allMats.filter((m) => {
        if (m.id === node.materialNodeId) return false
        const snapOther = getSingleRecipeSnapshot(m)
        return Boolean(snapOther?.inputNodeIds?.includes(node.materialNodeId!))
      })
      if (dependents.length >= 2 && existingMat) {
        set({
          upstreamSyncRequest: {
            id: `sync_${Date.now()}`,
            sourceTitle: existingMat.title,
            changeSummary: '素材画面与生成参数已覆盖更新',
            items: dependents.map((d) => ({
              nodeId: d.id,
              title: d.title,
              note: '该素材的创建快照引用了本次变更项，建议评估是否同步适配提示词重跑',
              cost: getSingleRecipeSnapshot(d)?.cost ?? 12,
              checked: true,
            })),
          },
          workflowChat: 'open',
        })
      }
      get().showToast(`已覆盖更新素材「${existingMat?.title || node.title}」及节点快照`)
      return updated
    }

    const created = await wsStore.createNode({
      parentId: targetParentId ?? null,
      nodeType: 'ASSET',
      scopeCategory: 'MEDIA',
      mediaKind: takeKind,
      title: node.title,
      takes: [singleTake],
      content: {
        singleAsset: true,
        ...(snapshot ? { recipeSnapshot: snapshot } : {}),
      },
    })
    if (created) {
      set((s) => ({
        wfNodes: s.wfNodes.map((n) =>
          n.id === wfNodeId ? { ...n, materialNodeId: created.id, savedInLib: true } : n,
        ),
      }))
      get().persistWorkflowGraph()
      get().showToast(`已将「${created.title}」保存为素材（含生成节点快照）`)
    }
    return created
  },

  softUnbindMaterial: (materialNodeId) => {
    set((s) => ({
      wfNodes: s.wfNodes.map((n) =>
        n.materialNodeId === materialNodeId ? { ...n, materialNodeId: null, savedInLib: false } : n,
      ),
    }))
    get().persistWorkflowGraph()
  },

  saveMaterialToLibrary: async (materialNodeId) => {
    const { projectId } = get()
    if (!projectId) return false
    try {
      await api(`/api/workshop/projects/${projectId}/workspace/nodes/${materialNodeId}/save-to-library`, {
        method: 'POST',
      })
      get().showToast('已保存到个人「资产库」')
      return true
    } catch (err: any) {
      get().showToast(err?.message || '保存到资产库失败')
      return false
    }
  },

  importLibraryAssets: async (assetIds, parentId = null) => {
    const { projectId } = get()
    if (!projectId || !assetIds.length) return []
    try {
      const dtos = await api<any[]>(`/api/workshop/projects/${projectId}/workspace/import-library`, {
        method: 'POST',
        body: JSON.stringify({ parentId, assetIds }),
      })
      await useWorkspaceStore.getState().loadWorkspace(projectId, true)
      get().showToast(`已从资产库导入 ${dtos.length} 项到项目素材`)
      return useWorkspaceStore.getState().nodes.filter((n) => dtos.some((d) => d.id === n.id))
    } catch (err: any) {
      get().showToast(err?.message || '从资产库导入失败')
      return []
    }
  },
}))

/** 轮询后端真实生图/图生视频任务，完成后自动更新画布节点画幅与用户积分 */
function startJobPolling(wfNodeId: string, jobId: number) {
  clearPoll(wfNodeId)
  let ticks = 0
  const timer = window.setInterval(async () => {
    ticks += 1
    try {
      const job = await api<{
        status: string
        result?: string | null
        error?: string | null
        tokenCost?: number
      }>(`/api/workshop/jobs/${jobId}`)

      if (!job) return
      const st = (job.status || '').toUpperCase()

      if (st === 'SUCCEEDED' || st === 'COMPLETED') {
        clearPoll(wfNodeId)
        let fileRef = ''
        let url = ''
        try {
          const parsed = job.result ? JSON.parse(job.result) : {}
          fileRef = parsed.fileRef || ''
          url = parsed.url || (fileRef ? `/api/files/${fileRef}` : '')
        } catch {
          if (job.result) {
            fileRef = job.result
            url = `/api/files/${job.result}`
          }
        }
        useWorkflowStore.setState((s) => ({
          wfNodes: s.wfNodes.map((n) =>
            n.id === wfNodeId
              ? {
                  ...n,
                  status: 'done',
                  progress: 100,
                  outputFileRef: fileRef || n.outputFileRef,
                  outputUrl: url || n.outputUrl,
                  jobId: null,
                  errorMsg: null,
                }
              : n,
          ),
          wfEdges: s.wfEdges.map((e) => (e.to === wfNodeId ? { ...e, status: 'active' } : e)),
        }))
        useWorkflowStore.getState().persistWorkflowGraph()
        void useWorkflowStore.getState().refreshCredits()
        useWorkflowStore.getState().showToast('节点生成完成（当前仅留画布，满意可点「存为素材」）')
      } else if (st === 'FAILED' || st === 'CANCELLED') {
        clearPoll(wfNodeId)
        useWorkflowStore.setState((s) => ({
          wfNodes: s.wfNodes.map((n) =>
            n.id === wfNodeId
              ? {
                  ...n,
                  status: st === 'CANCELLED' ? (n.outputUrl ? 'done' : 'idle') : 'error',
                  errorMsg: st === 'FAILED' ? job.error || '生成失败，请重试或切换模型' : null,
                  jobId: null,
                }
              : n,
          ),
        }))
        useWorkflowStore.getState().persistWorkflowGraph()
      } else {
        // 缓动推进视觉进度（封顶 92%，等待真实回调）
        const nextPct = Math.min(92, 22 + ticks * 6)
        useWorkflowStore.setState((s) => ({
          wfNodes: s.wfNodes.map((n) => (n.id === wfNodeId ? { ...n, progress: nextPct } : n)),
        }))
      }
    } catch {
      // 网络抖动不中断轮询
    }
  }, 2200)
  activePollTimers.set(wfNodeId, timer)
}
