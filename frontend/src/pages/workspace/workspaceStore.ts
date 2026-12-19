/* ============================ 统一项目工作台 Store (Single Source of Truth) ============================ */
import { create } from 'zustand'
import { api } from '../../api/client'
import {
  type ChatRefItem,
  type MediaKind,
  type NodeType,
  type PinnedTab,
  type ProjectSummary,
  type ScopeCategory,
  type ScopeTabKey,
  type TimelineClip,
  type TimelineContent,
  type ViewMode,
  type WorkspaceNode,
  type WorkspaceNodeDTO,
  type WorkspaceRecipe,
  type WorkspaceTake,
  getPrimaryTake,
  isContainerType,
  parseNodeDTO,
} from './types'
import {
  CANVAS_GEOM,
  applyPatchesToVirtualNodes,
  computeAncestorEnvelopePatches,
  computeFullCanvasAutoLayout,
  computeNewChildPosition,
  computeSingleContainerAutoLayout,
  estimateContainerDescHeight,
} from './canvasLayout'

export type MediaFilterItem = 'IMAGE' | 'VIDEO' | 'AUDIO' | 'DOCUMENT' | 'SCENE_3D' | 'EDIT'
export type MediaFilterType = 'ALL' | MediaFilterItem

/** 对话区最小像素兜底宽度与最小比例（原 3:7 分栏下限） */
export const CHAT_MIN_WIDTH = 320
export const CHAT_MIN_RATIO = 0.3

/** 节点是否命中多选媒体筛选（空数组代表全部） */
export function matchesNodeMediaFilters(node: WorkspaceNode, filters: MediaFilterItem[]): boolean {
  if (!filters.length) return true
  return filters.some((f) => {
    if (f === 'DOCUMENT') return node.nodeType === 'DOCUMENT'
    if (f === 'SCENE_3D') return node.nodeType === 'SCENE_3D'
    if (f === 'EDIT') return node.nodeType === 'EDIT'
    if (f === 'IMAGE') return node.nodeType === 'ASSET' && (node.mediaKind === 'IMAGE' || node.mediaKind === 'MIXED')
    if (f === 'VIDEO') return node.nodeType === 'ASSET' && (node.mediaKind === 'VIDEO' || node.mediaKind === 'MIXED')
    if (f === 'AUDIO') return node.nodeType === 'ASSET' && (node.mediaKind === 'AUDIO' || node.mediaKind === 'MUSIC')
    return false
  })
}

/** 单个版本 Take 是否命中多选媒体筛选 */
export function matchesTakeMediaFilters(take: WorkspaceTake, filters: MediaFilterItem[]): boolean {
  if (!filters.length) return true
  return filters.some((f) => {
    if (f === 'IMAGE') return take.kind === 'IMAGE'
    if (f === 'VIDEO') return take.kind === 'VIDEO'
    if (f === 'AUDIO') return take.kind === 'AUDIO' || take.kind === 'MUSIC'
    return false
  })
}

export interface CreateNodeInput {
  parentId?: number | null
  nodeType: NodeType
  scopeCategory?: ScopeCategory
  mediaKind?: MediaKind
  title?: string
  description?: string
  canvasX?: number
  canvasY?: number
  canvasW?: number
  canvasH?: number
  takes?: WorkspaceTake[]
  recipes?: WorkspaceRecipe[]
  content?: Record<string, any>
}

export interface UpdateNodePatch {
  parentId?: number | null
  clearParent?: boolean
  scopeCategory?: ScopeCategory
  mediaKind?: MediaKind
  title?: string
  description?: string
  sortOrder?: number
  canvasX?: number
  canvasY?: number
  canvasW?: number
  canvasH?: number
  favoriteTakeId?: string
  takes?: WorkspaceTake[]
  recipes?: WorkspaceRecipe[]
  content?: Record<string, any>
}

export interface WorkspaceConfirmDialog {
  title: string
  message: string
  confirmLabel?: string
  danger?: boolean
  onConfirm: () => void | Promise<void>
}

interface WorkspaceState {
  projectId: number | null
  project: ProjectSummary | null
  nodes: WorkspaceNode[]
  loading: boolean
  error: string | null
  saveStatus: 'saved' | 'saving' | 'error'

  // 顶栏与面板开关
  viewMode: ViewMode
  scopeTab: ScopeTabKey
  pinnedTabs: PinnedTab[]
  navOpen: boolean
  navPinned: boolean
  navWidth: number
  timelineOpen: boolean
  timelineHeight: number
  activeEditId: number | null
  chatOpen: boolean
  chatWidth: number
  chatRatio: number
  canvasChatRatio: number
  canvasNavOpen: boolean
  canvasFocusNodeId: number | null
  canvasFocusSeq: number

  // 预览与选中态（预览收束至右侧「资源预览」会话）
  previewNodeId: number | null
  previewTakeId: string | null
  previewTriggerSeq: number
  previewWidth: number
  selectedIds: number[]

  // 过滤与视图设置
  searchQuery: string
  mediaFilters: MediaFilterItem[]
  gridLayoutMode: 'square' | 'masonry'
  gridScale: number
  collapsedIds: Record<number, boolean>

  // Agent 对话引用队列
  chatRefs: ChatRefItem[]
  newChatRequestSeq: number
  newChatRequestTitle: string | null

  // 全局确认弹窗（删除等高风险操作）
  confirmDialog: WorkspaceConfirmDialog | null

  // 本地撤销/重做栈（画布排布与节点变更快照）
  undoStack: WorkspaceNode[][]
  redoStack: WorkspaceNode[][]

  // Actions
  loadWorkspace: (projectId: number, silent?: boolean) => Promise<void>
  renameProject: (name: string) => Promise<void>

  setViewMode: (mode: ViewMode) => void
  setScopeTab: (tab: ScopeTabKey) => void
  addPinnedTab: (tab: Omit<PinnedTab, 'id'>) => PinnedTab
  removePinnedTab: (tabId: string) => void
  renamePinnedTab: (tabId: string, label: string) => void
  pinContainerNode: (node: WorkspaceNode) => void
  setNavOpen: (open: boolean) => void
  toggleNavPin: () => void
  setNavWidth: (w: number) => void
  toggleTimeline: (open?: boolean) => void
  setTimelineHeight: (h: number) => void
  setActiveEditId: (id: number | null) => void
  toggleChat: (open?: boolean) => void
  setChatWidth: (w: number) => void
  setChatRatio: (r: number) => void
  setCanvasChatRatio: (r: number) => void
  toggleCanvasNav: (open?: boolean) => void
  focusCanvasNode: (nodeId: number) => void

  openPreview: (nodeId: number, takeId?: string) => void
  closePreview: () => void
  setPreviewTakeId: (takeId: string | null) => void
  setPreviewWidth: (w: number) => void

  setSelectedIds: (ids: number[]) => void
  toggleSelectId: (id: number, additive?: boolean) => void
  clearSelection: () => void

  setSearchQuery: (q: string) => void
  toggleMediaFilter: (f: MediaFilterType) => void
  setMediaFilters: (filters: MediaFilterItem[]) => void
  setGridLayoutMode: (m: 'square' | 'masonry') => void
  setGridScale: (s: number) => void
  toggleCollapse: (id: number) => void
  collapseAll: (collapse: boolean) => void

  addChatRef: (ref: ChatRefItem) => void
  addNodesToChat: (nodeIds: number[]) => void
  startNewChatWithNodes: (nodeIds: number[], title?: string) => void
  startNewChatWithRef: (ref: ChatRefItem, title?: string) => void
  removeChatRef: (key: string) => void
  clearChatRefs: () => void

  openConfirm: (dialog: WorkspaceConfirmDialog) => void
  closeConfirm: () => void

  createNode: (input: CreateNodeInput) => Promise<WorkspaceNode | null>
  updateNode: (nodeId: number, patch: UpdateNodePatch) => Promise<WorkspaceNode | null>
  deleteNodes: (nodeIds: number[]) => Promise<void>
  duplicateNode: (nodeId: number) => Promise<WorkspaceNode | null>
  batchLayout: (items: Array<{ id: number; canvasX?: number; canvasY?: number; canvasW?: number; canvasH?: number; parentId?: number | null; clearParent?: boolean; sortOrder?: number }>) => Promise<void>
  uploadMediaFiles: (files: File[], opts?: { parentId?: number | null; targetNodeId?: number | null }) => Promise<WorkspaceNode[]>

  setFavoriteTake: (nodeId: number, takeId: string) => Promise<void>
  saveNewRecipe: (nodeId: number, recipe: Omit<WorkspaceRecipe, 'version' | 'createdAt'>) => Promise<void>
  appendNodeTake: (nodeId: number, take: WorkspaceTake, makeFavorite?: boolean) => Promise<void>

  groupNodes: (nodeIds: number[], title?: string) => Promise<WorkspaceNode | null>
  autoArrangeCanvas: (mode: 'category' | 'grid' | 'horizontal' | 'vertical') => Promise<void>
  autoArrangeContainer: (containerId: number) => Promise<void>
  addNodesToTimeline: (nodeIds: number[], targetEditId?: number) => Promise<void>

  undo: () => Promise<void>
  redo: () => Promise<void>
}

function pushUndo(stack: WorkspaceNode[][], snapshot: WorkspaceNode[]): WorkspaceNode[][] {
  const next = [...stack, snapshot.map((n) => ({ ...n }))]
  return next.length > 30 ? next.slice(next.length - 30) : next
}

const TABS_STORAGE_KEY = (pid: number) => `fws_pinned_tabs_${pid}`

function loadSavedTabs(pid: number): PinnedTab[] {
  try {
    const raw = localStorage.getItem(TABS_STORAGE_KEY(pid))
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function persistTabs(pid: number | null, tabs: PinnedTab[]) {
  if (!pid) return
  try {
    localStorage.setItem(TABS_STORAGE_KEY(pid), JSON.stringify(tabs))
  } catch {
    // 忽略存储配额错误
  }
}

/** 根据当前激活的左侧快捷 Tab 计算命中的节点 ID 集合（null 表示全部不过滤） */
export function computeTabMatchedIds(
  nodes: WorkspaceNode[],
  scopeTab: ScopeTabKey,
  pinnedTabs: PinnedTab[],
): Set<number> | null {
  if (scopeTab === 'ALL') return null
  const active = pinnedTabs.find((t) => t.id === scopeTab)
  if (!active) return null

  const matched = new Set<number>()
  if (active.targetType === 'NODE' && active.nodeId != null) {
    // 收集目标容器及其所有子孙节点
    const collect = (id: number) => {
      if (matched.has(id)) return
      matched.add(id)
      for (const n of nodes) {
        if (n.parentId === id) collect(n.id)
      }
    }
    collect(active.nodeId)
    return matched
  }

  if (active.targetType === 'SCOPE' && active.scopeCategory) {
    for (const n of nodes) {
      if (n.scopeCategory === active.scopeCategory) matched.add(n.id)
    }
    return matched
  }
  return null
}

export const useWorkspaceStore = create<WorkspaceState>((set, get) => ({
  projectId: null,
  project: null,
  nodes: [],
  loading: false,
  error: null,
  saveStatus: 'saved',

  viewMode: 'list',
  scopeTab: 'ALL',
  pinnedTabs: [],
  navOpen: true,
  navPinned: true,
  navWidth: 264,
  timelineOpen: false,
  timelineHeight: 280,
  activeEditId: null,
  chatOpen: true,
  chatWidth: 440,
  chatRatio: 0.5,
  canvasChatRatio: CHAT_MIN_RATIO,
  canvasNavOpen: true,
  canvasFocusNodeId: null,
  canvasFocusSeq: 0,

  previewNodeId: null,
  previewTakeId: null,
  previewTriggerSeq: 0,
  previewWidth: 420,
  selectedIds: [],

  searchQuery: '',
  mediaFilters: [],
  gridLayoutMode: 'masonry',
  gridScale: 1,
  collapsedIds: {},

  chatRefs: [],
  newChatRequestSeq: 0,
  newChatRequestTitle: null,
  confirmDialog: null,
  undoStack: [],
  redoStack: [],

  loadWorkspace: async (projectId, silent = false) => {
    if (!silent) {
      set({ loading: true, error: null, projectId })
    }
    try {
      const [project, dtos] = await Promise.all([
        api<ProjectSummary>(`/api/workshop/projects/${projectId}`),
        api<WorkspaceNodeDTO[]>(`/api/workshop/projects/${projectId}/workspace/nodes`),
      ])
      const nodes = (dtos || []).map(parseNodeDTO)
      const firstEdit = nodes.find((n) => n.nodeType === 'EDIT')
      const savedTabs = loadSavedTabs(projectId)
      const curTab = get().scopeTab
      const keepTab = silent && (curTab === 'ALL' || savedTabs.some((t) => t.id === curTab))
      // 进入项目时资源区分组文件夹默认收起（静默刷新保留用户的展开状态）
      const collapsedAll: Record<number, boolean> = {}
      if (!silent) {
        for (const n of nodes) {
          if (isContainerType(n.nodeType)) collapsedAll[n.id] = true
        }
      }
      set({
        project,
        nodes,
        pinnedTabs: savedTabs,
        scopeTab: keepTab ? curTab : 'ALL',
        loading: false,
        saveStatus: 'saved',
        activeEditId: get().activeEditId ?? firstEdit?.id ?? null,
        ...(silent ? {} : { undoStack: [], redoStack: [], collapsedIds: collapsedAll }),
      })
      void import('./workflowStore').then(({ useWorkflowStore }) => {
        const wf = useWorkflowStore.getState()
        if (!silent || wf.projectId !== projectId) {
          void wf.loadWorkflowGraph(projectId, nodes)
        } else {
          wf.syncAgentsSpecFromMaterials(nodes)
        }
        void wf.refreshCredits()
      })
    } catch (err: any) {
      if (!silent) {
        set({ loading: false, error: err?.message || '加载工作台失败' })
      }
    }
  },

  renameProject: async (name) => {
    const { projectId, project } = get()
    if (!projectId || !name.trim()) return
    set({ saveStatus: 'saving' })
    try {
      await api(`/api/workshop/projects/${projectId}`, {
        method: 'PUT',
        body: JSON.stringify({ name: name.trim() }),
      })
      set({ project: project ? { ...project, name: name.trim() } : null, saveStatus: 'saved' })
    } catch {
      set({ saveStatus: 'error' })
    }
  },

  setViewMode: (mode) =>
    set((s) => ({
      viewMode: mode,
      // 进入画布界面自动将对话区收到原来的最小宽度（30% 比例）
      canvasChatRatio: mode === 'canvas' ? CHAT_MIN_RATIO : s.canvasChatRatio,
    })),

  setScopeTab: (tab) => set({ scopeTab: tab }),

  addPinnedTab: (tabInput) => {
    const { projectId, pinnedTabs } = get()
    const newTab: PinnedTab = {
      ...tabInput,
      id: `tab-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    }
    const next = [...pinnedTabs, newTab]
    persistTabs(projectId, next)
    set({ pinnedTabs: next, scopeTab: newTab.id, navOpen: true })
    return newTab
  },

  removePinnedTab: (tabId) => {
    const { projectId, pinnedTabs, scopeTab } = get()
    const next = pinnedTabs.filter((t) => t.id !== tabId)
    persistTabs(projectId, next)
    set({
      pinnedTabs: next,
      scopeTab: scopeTab === tabId ? 'ALL' : scopeTab,
    })
  },

  renamePinnedTab: (tabId, label) => {
    const { projectId, pinnedTabs } = get()
    const trimmed = label.trim()
    if (!trimmed) return
    const next = pinnedTabs.map((t) => (t.id === tabId ? { ...t, label: trimmed } : t))
    persistTabs(projectId, next)
    set({ pinnedTabs: next })
  },

  pinContainerNode: (node) => {
    const { pinnedTabs, addPinnedTab, setScopeTab } = get()
    const existing = pinnedTabs.find((t) => t.targetType === 'NODE' && t.nodeId === node.id)
    if (existing) {
      setScopeTab(existing.id)
      return
    }
    addPinnedTab({
      label: node.title.slice(0, 4),
      iconKey: node.nodeType === 'SEQUENCE' ? 'sequence' : 'folder',
      targetType: 'NODE',
      nodeId: node.id,
    })
  },

  setNavOpen: (open) => set({ navOpen: open }),
  toggleNavPin: () => set((s) => ({ navPinned: !s.navPinned, navOpen: true })),
  setNavWidth: (w) => set({ navWidth: Math.max(200, Math.min(420, w)) }),

  toggleTimeline: (open) =>
    set((s) => {
      const nextOpen = open !== undefined ? open : !s.timelineOpen
      let activeEditId = s.activeEditId
      if (nextOpen && !activeEditId) {
        const firstEdit = s.nodes.find((n) => n.nodeType === 'EDIT')
        activeEditId = firstEdit?.id ?? null
      }
      return { timelineOpen: nextOpen, activeEditId }
    }),

  setTimelineHeight: (h) => set({ timelineHeight: Math.max(200, Math.min(520, h)) }),
  setActiveEditId: (id) => set({ activeEditId: id, timelineOpen: true }),
  toggleChat: (open) => set((s) => ({ chatOpen: open !== undefined ? open : !s.chatOpen })),
  setChatWidth: (w) => set({ chatWidth: Math.max(CHAT_MIN_WIDTH, Math.min(680, w)) }),
  setChatRatio: (r) => set({ chatRatio: Math.max(CHAT_MIN_RATIO, Math.min(0.7, r)) }),
  setCanvasChatRatio: (r) => set({ canvasChatRatio: Math.max(CHAT_MIN_RATIO, Math.min(0.7, r)) }),
  toggleCanvasNav: (open) => set((s) => ({ canvasNavOpen: open !== undefined ? open : !s.canvasNavOpen })),
  focusCanvasNode: (nodeId) => set((s) => ({ canvasFocusNodeId: nodeId, canvasFocusSeq: s.canvasFocusSeq + 1 })),

  openPreview: (nodeId, takeId) => {
    const node = get().nodes.find((n) => n.id === nodeId)
    if (!node) return
    if (node.nodeType === 'EDIT') {
      set({ activeEditId: node.id, timelineOpen: true })
      return
    }
    const targetTake = takeId ? node.takes.find((t) => t.id === takeId) : getPrimaryTake(node)
    const resolvedTake = targetTake?.id ?? null
    set((s) => ({
      previewNodeId: nodeId,
      previewTakeId: resolvedTake,
      previewTriggerSeq: s.previewTriggerSeq + 1,
    }))
    void import('./workflowStore').then(({ useWorkflowStore }) => {
      useWorkflowStore.getState().openPreviewModal(nodeId, resolvedTake ?? undefined)
    })
  },

  closePreview: () => set({ previewNodeId: null, previewTakeId: null }),
  setPreviewTakeId: (takeId) => set({ previewTakeId: takeId }),
  setPreviewWidth: (w) => set({ previewWidth: Math.max(340, Math.min(640, w)) }),

  setSelectedIds: (ids) => set({ selectedIds: ids }),
  toggleSelectId: (id, additive) =>
    set((s) => {
      if (!additive) return { selectedIds: [id] }
      const exists = s.selectedIds.includes(id)
      return { selectedIds: exists ? s.selectedIds.filter((x) => x !== id) : [...s.selectedIds, id] }
    }),
  clearSelection: () => set({ selectedIds: [] }),

  setSearchQuery: (q) => set({ searchQuery: q }),
  toggleMediaFilter: (f) =>
    set((s) => {
      if (f === 'ALL') return { mediaFilters: [] }
      const exists = s.mediaFilters.includes(f)
      return {
        mediaFilters: exists ? s.mediaFilters.filter((x) => x !== f) : [...s.mediaFilters, f],
      }
    }),
  setMediaFilters: (filters) => set({ mediaFilters: filters }),
  setGridLayoutMode: (m) => set({ gridLayoutMode: m }),
  setGridScale: (s) => set({ gridScale: Math.max(0.7, Math.min(1.4, s)) }),
  toggleCollapse: (id) =>
    set((s) => ({ collapsedIds: { ...s.collapsedIds, [id]: !s.collapsedIds[id] } })),
  collapseAll: (collapse) =>
    set((s) => {
      if (!collapse) return { collapsedIds: {} }
      const map: Record<number, boolean> = {}
      for (const n of s.nodes) {
        if (isContainerType(n.nodeType)) map[n.id] = true
      }
      return { collapsedIds: map }
    }),

  addChatRef: (ref) =>
    set((s) => {
      if (s.chatRefs.some((r) => r.key === ref.key)) {
        return { chatOpen: true }
      }
      return { chatRefs: [...s.chatRefs, ref], chatOpen: true }
    }),

  addNodesToChat: (nodeIds) => {
    const { nodes, chatRefs } = get()
    const next = [...chatRefs]
    for (const id of nodeIds) {
      const node = nodes.find((n) => n.id === id)
      if (!node) continue
      const primary = getPrimaryTake(node)
      const key = `node-${node.id}${primary ? `-${primary.id}` : ''}`
      if (next.some((r) => r.key === key)) continue
      next.push({
        key,
        nodeId: node.id,
        takeId: primary?.id,
        title: node.title,
        kind: primary?.kind ?? node.nodeType,
        fileRef: primary?.fileRef,
        url: primary?.url,
        snippet: node.nodeType === 'DOCUMENT' ? String(node.content?.markdown || '').slice(0, 160) : node.description || undefined,
      })
    }
    set({ chatRefs: next, chatOpen: true })
  },

  removeChatRef: (key) => set((s) => ({ chatRefs: s.chatRefs.filter((r) => r.key !== key) })),
  clearChatRefs: () => set({ chatRefs: [] }),

  startNewChatWithNodes: (nodeIds, title) => {
    const { nodes, newChatRequestSeq } = get()
    const next: ChatRefItem[] = []
    for (const id of nodeIds) {
      const node = nodes.find((n) => n.id === id)
      if (!node) continue
      const primary = getPrimaryTake(node)
      const key = `node-${node.id}${primary ? `-${primary.id}` : ''}`
      if (next.some((r) => r.key === key)) continue
      next.push({
        key,
        nodeId: node.id,
        takeId: primary?.id,
        title: node.title,
        kind: primary?.kind ?? node.nodeType,
        fileRef: primary?.fileRef,
        url: primary?.url,
        snippet: node.nodeType === 'DOCUMENT' ? String(node.content?.markdown || '').slice(0, 160) : node.description || undefined,
      })
    }
    set({
      chatRefs: next,
      chatOpen: true,
      newChatRequestSeq: newChatRequestSeq + 1,
      newChatRequestTitle: title ?? null,
    })
  },

  startNewChatWithRef: (ref, title) =>
    set((s) => ({
      chatRefs: [ref],
      chatOpen: true,
      newChatRequestSeq: s.newChatRequestSeq + 1,
      newChatRequestTitle: title ?? ref.title,
    })),

  openConfirm: (dialog) => set({ confirmDialog: dialog }),
  closeConfirm: () => set({ confirmDialog: null }),

  createNode: async (input) => {
    const { projectId, nodes, undoStack } = get()
    if (!projectId) return null
    set({ saveStatus: 'saving' })
    try {
      const container = isContainerType(input.nodeType)
      const cw = input.canvasW ?? (container ? (input.parentId != null ? CANVAS_GEOM.MIN_CONTAINER_W : 560) : CANVAS_GEOM.LEAF_W)
      const descH = container ? estimateContainerDescHeight(input.description, cw) : 0
      const ch = input.canvasH ?? (
        container
          ? input.parentId != null
            ? (descH > 0 ? CANVAS_GEOM.HEADER_H + descH + 34 : CANVAS_GEOM.MIN_EMPTY_CONTAINER_H)
            : Math.max(200, CANVAS_GEOM.HEADER_H + descH + 64)
          : CANVAS_GEOM.LEAF_H
      )

      // 若指定了父容器且未传入画布坐标，沿父容器内最后一个兄弟有序排布
      let cx = input.canvasX
      let cy = input.canvasY
      if ((cx === undefined || cy === undefined) && input.parentId != null) {
        const pos = computeNewChildPosition(nodes, input.parentId, cw, ch)
        cx = cx ?? pos.x
        cy = cy ?? pos.y
      }
      const payload = {
        parentId: input.parentId ?? null,
        nodeType: input.nodeType,
        scopeCategory: input.scopeCategory,
        mediaKind: input.mediaKind,
        title: input.title,
        description: input.description,
        canvasX: cx,
        canvasY: cy,
        canvasW: cw,
        canvasH: ch,
        takesJson: input.takes ? JSON.stringify(input.takes) : undefined,
        recipesJson: input.recipes ? JSON.stringify(input.recipes) : undefined,
        contentJson: input.content ? JSON.stringify(input.content) : undefined,
      }
      const created = parseNodeDTO(
        await api<WorkspaceNodeDTO>(`/api/workshop/projects/${projectId}/workspace/nodes`, {
          method: 'POST',
          body: JSON.stringify(payload),
        }),
      )
      const withCreated = [...nodes, created]
      const envPatches = created.parentId != null
        ? computeAncestorEnvelopePatches(withCreated, [created.id])
        : []
      const finalNodes = envPatches.length
        ? applyPatchesToVirtualNodes(withCreated, envPatches)
        : withCreated
      set({
        nodes: finalNodes,
        undoStack: pushUndo(undoStack, nodes),
        redoStack: [],
        saveStatus: 'saved',
      })
      if (created.nodeType === 'EDIT') {
        set({ activeEditId: created.id, timelineOpen: true })
      }
      return created
    } catch {
      set({ saveStatus: 'error' })
      return null
    }
  },

  updateNode: async (nodeId, patch) => {
    const { projectId, nodes, undoStack } = get()
    if (!projectId) return null
    const prev = nodes.find((n) => n.id === nodeId)
    if (!prev) return null

    // 乐观更新
    const optimistic = nodes.map((n) => {
      if (n.id !== nodeId) return n
      return {
        ...n,
        parentId: patch.clearParent ? null : patch.parentId !== undefined ? patch.parentId : n.parentId,
        scopeCategory: patch.scopeCategory ?? n.scopeCategory,
        mediaKind: patch.mediaKind ?? n.mediaKind,
        title: patch.title ?? n.title,
        description: patch.description !== undefined ? patch.description : n.description,
        sortOrder: patch.sortOrder ?? n.sortOrder,
        canvasX: patch.canvasX ?? n.canvasX,
        canvasY: patch.canvasY ?? n.canvasY,
        canvasW: patch.canvasW ?? n.canvasW,
        canvasH: patch.canvasH ?? n.canvasH,
        favoriteTakeId: patch.favoriteTakeId !== undefined ? patch.favoriteTakeId : n.favoriteTakeId,
        takes: patch.takes ?? n.takes,
        recipes: patch.recipes ?? n.recipes,
        content: patch.content ?? n.content,
      }
    })
    set({ nodes: optimistic, undoStack: pushUndo(undoStack, nodes), redoStack: [], saveStatus: 'saving' })

    try {
      const body: Record<string, any> = {}
      if (patch.clearParent) body.clearParent = true
      else if (patch.parentId !== undefined) body.parentId = patch.parentId
      if (patch.scopeCategory !== undefined) body.scopeCategory = patch.scopeCategory
      if (patch.mediaKind !== undefined) body.mediaKind = patch.mediaKind
      if (patch.title !== undefined) body.title = patch.title
      if (patch.description !== undefined) body.description = patch.description
      if (patch.sortOrder !== undefined) body.sortOrder = patch.sortOrder
      if (patch.canvasX !== undefined) body.canvasX = patch.canvasX
      if (patch.canvasY !== undefined) body.canvasY = patch.canvasY
      if (patch.canvasW !== undefined) body.canvasW = patch.canvasW
      if (patch.canvasH !== undefined) body.canvasH = patch.canvasH
      if (patch.favoriteTakeId !== undefined) body.favoriteTakeId = patch.favoriteTakeId
      if (patch.takes !== undefined) body.takesJson = JSON.stringify(patch.takes)
      if (patch.recipes !== undefined) body.recipesJson = JSON.stringify(patch.recipes)
      if (patch.content !== undefined) body.contentJson = JSON.stringify(patch.content)

      const saved = parseNodeDTO(
        await api<WorkspaceNodeDTO>(`/api/workshop/projects/${projectId}/workspace/nodes/${nodeId}`, {
          method: 'PUT',
          body: JSON.stringify(body),
        }),
      )
      const parentChanged = Boolean(patch.clearParent) || (patch.parentId !== undefined && patch.parentId !== prev.parentId)
      if (parentChanged) {
        // 后端会同步平移子树并扩张新祖先容器，直接拉取最新全量列表确保前后端坐标一致
        const latest = await api<WorkspaceNodeDTO[]>(`/api/workshop/projects/${projectId}/workspace/nodes`)
        set({ nodes: latest.map(parseNodeDTO), saveStatus: 'saved' })
      } else {
        set((s) => {
          const updated = s.nodes.map((n) => (n.id === nodeId ? saved : n))
          const envPatches = saved.parentId != null && (patch.description !== undefined || patch.canvasW !== undefined || patch.canvasH !== undefined)
            ? computeAncestorEnvelopePatches(updated, [saved.id])
            : []
          return {
            nodes: envPatches.length ? applyPatchesToVirtualNodes(updated, envPatches) : updated,
            saveStatus: 'saved',
          }
        })
      }
      return saved
    } catch {
      set({ nodes, saveStatus: 'error' })
      return null
    }
  },

  deleteNodes: async (nodeIds) => {
    const { projectId, nodes, undoStack, previewNodeId, activeEditId } = get()
    if (!projectId || !nodeIds.length) return
    // 收集子树 ID
    const toRemove = new Set<number>()
    const collect = (id: number) => {
      if (toRemove.has(id)) return
      toRemove.add(id)
      for (const n of nodes) {
        if (n.parentId === id) collect(n.id)
      }
    }
    nodeIds.forEach(collect)

    set({
      nodes: nodes.filter((n) => !toRemove.has(n.id)),
      selectedIds: [],
      previewNodeId: previewNodeId && toRemove.has(previewNodeId) ? null : previewNodeId,
      activeEditId: activeEditId && toRemove.has(activeEditId) ? null : activeEditId,
      undoStack: pushUndo(undoStack, nodes),
      redoStack: [],
      saveStatus: 'saving',
    })
    try {
      for (const id of nodeIds) {
        await api(`/api/workshop/projects/${projectId}/workspace/nodes/${id}`, { method: 'DELETE' })
      }
      set({ saveStatus: 'saved' })
    } catch {
      set({ nodes, saveStatus: 'error' })
    }
  },

  duplicateNode: async (nodeId) => {
    const { projectId, nodes, undoStack } = get()
    if (!projectId) return null
    set({ saveStatus: 'saving' })
    try {
      const copy = parseNodeDTO(
        await api<WorkspaceNodeDTO>(`/api/workshop/projects/${projectId}/workspace/nodes/${nodeId}/duplicate`, {
          method: 'POST',
        }),
      )
      set({
        nodes: [...nodes, copy],
        undoStack: pushUndo(undoStack, nodes),
        redoStack: [],
        saveStatus: 'saved',
      })
      return copy
    } catch {
      set({ saveStatus: 'error' })
      return null
    }
  },

  batchLayout: async (items) => {
    const { projectId, nodes, undoStack } = get()
    if (!projectId || !items.length) return
    const map = new Map(items.map((it) => [it.id, it]))
    const optimistic = nodes.map((n) => {
      const it = map.get(n.id)
      if (!it) return n
      return {
        ...n,
        canvasX: it.canvasX ?? n.canvasX,
        canvasY: it.canvasY ?? n.canvasY,
        canvasW: it.canvasW ?? n.canvasW,
        canvasH: it.canvasH ?? n.canvasH,
        sortOrder: it.sortOrder ?? n.sortOrder,
        parentId: it.clearParent ? null : it.parentId !== undefined ? it.parentId : n.parentId,
      }
    })
    set({ nodes: optimistic, undoStack: pushUndo(undoStack, nodes), redoStack: [], saveStatus: 'saving' })
    try {
      const saved = await api<WorkspaceNodeDTO[]>(`/api/workshop/projects/${projectId}/workspace/layout`, {
        method: 'PUT',
        body: JSON.stringify({ items }),
      })
      set({ nodes: saved.map(parseNodeDTO), saveStatus: 'saved' })
    } catch {
      set({ saveStatus: 'error' })
    }
  },

  uploadMediaFiles: async (files, opts) => {
    const { projectId } = get()
    if (!projectId || !files.length) return []
    const token = localStorage.getItem('token')
    const results: WorkspaceNode[] = []
    set({ saveStatus: 'saving' })
    try {
      for (const file of files) {
        const fd = new FormData()
        fd.append('file', file)
        const qs = new URLSearchParams()
        if (opts?.parentId) qs.set('parentId', String(opts.parentId))
        if (opts?.targetNodeId) qs.set('targetNodeId', String(opts.targetNodeId))
        const res = await fetch(`/api/workshop/projects/${projectId}/workspace/upload?${qs.toString()}`, {
          method: 'POST',
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          body: fd,
        })
        if (!res.ok) throw new Error('上传失败')
        const dto = (await res.json()) as WorkspaceNodeDTO
        const parsed = parseNodeDTO(dto)
        results.push(parsed)
        set((s) => {
          const exists = s.nodes.some((n) => n.id === parsed.id)
          const next = exists ? s.nodes.map((n) => (n.id === parsed.id ? parsed : n)) : [...s.nodes, parsed]
          const envPatches = parsed.parentId != null
            ? computeAncestorEnvelopePatches(next, [parsed.id])
            : []
          return {
            nodes: envPatches.length ? applyPatchesToVirtualNodes(next, envPatches) : next,
          }
        })
      }
      set({ saveStatus: 'saved' })
      return results
    } catch {
      set({ saveStatus: 'error' })
      return results
    }
  },

  setFavoriteTake: async (nodeId, takeId) => {
    await get().updateNode(nodeId, { favoriteTakeId: takeId })
    if (get().previewNodeId === nodeId) {
      set({ previewTakeId: takeId })
    }
  },

  saveNewRecipe: async (nodeId, recipeInput) => {
    const node = get().nodes.find((n) => n.id === nodeId)
    if (!node) return
    const nextVer = (node.recipes.reduce((m, r) => Math.max(m, r.version), 0) || 0) + 1
    const recipe: WorkspaceRecipe = {
      ...recipeInput,
      version: nextVer,
      label: recipeInput.label || `V${nextVer}`,
      createdAt: new Date().toISOString(),
    }
    await get().updateNode(nodeId, { recipes: [...node.recipes, recipe] })
  },

  appendNodeTake: async (nodeId, take, makeFavorite) => {
    const node = get().nodes.find((n) => n.id === nodeId)
    if (!node) return
    const nextTakes = [take, ...node.takes]
    const nextMediaKind: MediaKind =
      take.kind === 'VIDEO' ? 'VIDEO' : take.kind === 'AUDIO' || take.kind === 'MUSIC' ? 'AUDIO' : node.mediaKind === 'NONE' ? 'IMAGE' : node.mediaKind
    await get().updateNode(nodeId, {
      takes: nextTakes,
      mediaKind: nextMediaKind,
      favoriteTakeId: makeFavorite || !node.favoriteTakeId ? take.id : node.favoriteTakeId,
    })
  },

  groupNodes: async (nodeIds, title = '新建分组') => {
    const { nodes, createNode, batchLayout } = get()
    const picked = nodes.filter((n) => nodeIds.includes(n.id))
    if (!picked.length) return null
    const minX = Math.min(...picked.map((n) => n.canvasX ?? CANVAS_GEOM.ORIGIN_X))
    const minY = Math.min(...picked.map((n) => n.canvasY ?? CANVAS_GEOM.ORIGIN_Y))
    const maxX = Math.max(...picked.map((n) => (n.canvasX ?? CANVAS_GEOM.ORIGIN_X) + (n.canvasW ?? CANVAS_GEOM.LEAF_W)))
    const maxY = Math.max(...picked.map((n) => (n.canvasY ?? CANVAS_GEOM.ORIGIN_Y) + (n.canvasH ?? CANVAS_GEOM.LEAF_H)))
    const topAllowance = CANVAS_GEOM.HEADER_H + CANVAS_GEOM.PAD_TOP
    const grp = await createNode({
      parentId: picked[0].parentId,
      nodeType: 'GROUP',
      scopeCategory: picked[0].scopeCategory,
      title,
      canvasX: Math.round(minX - CANVAS_GEOM.PAD_X),
      canvasY: Math.round(minY - topAllowance),
      canvasW: Math.round(Math.max(CANVAS_GEOM.MIN_CONTAINER_W, maxX - minX + CANVAS_GEOM.PAD_X * 2)),
      canvasH: Math.round(Math.max(CANVAS_GEOM.MIN_EMPTY_CONTAINER_H, maxY - minY + topAllowance + CANVAS_GEOM.PAD_BOTTOM)),
    })
    if (!grp) return null
    const reparentItems = picked.map((n, idx) => ({
      id: n.id,
      parentId: grp.id,
      sortOrder: idx,
    }))
    const latestNodes = get().nodes
    const virtual = applyPatchesToVirtualNodes(latestNodes, reparentItems)
    const ancestorPatches = computeAncestorEnvelopePatches(virtual, [grp.id])
    await batchLayout([...reparentItems, ...ancestorPatches])
    set({ selectedIds: [grp.id] })
    return grp
  },

  autoArrangeCanvas: async (mode) => {
    const { nodes, batchLayout } = get()
    if (!nodes.length) return
    const items = computeFullCanvasAutoLayout(nodes, mode)
    if (items.length) {
      await batchLayout(items)
    }
  },

  autoArrangeContainer: async (containerId) => {
    const { nodes, batchLayout } = get()
    const items = computeSingleContainerAutoLayout(nodes, containerId)
    if (items.length) {
      await batchLayout(items)
    }
  },

  addNodesToTimeline: async (nodeIds, targetEditId) => {
    const { nodes, activeEditId, createNode, updateNode } = get()
    let editNode = nodes.find((n) => n.id === (targetEditId ?? activeEditId) && n.nodeType === 'EDIT')
      ?? nodes.find((n) => n.nodeType === 'EDIT')
    if (!editNode) {
      const created = await createNode({ nodeType: 'EDIT', scopeCategory: 'EDIT', title: '剪辑 1' })
      if (!created) return
      editNode = created
    }

    // 若选中的是分组/序列，展开其子节点（保持序列顺序）
    const expanded: WorkspaceNode[] = []
    const expand = (id: number) => {
      const n = nodes.find((x) => x.id === id)
      if (!n) return
      if (isContainerType(n.nodeType)) {
        nodes
          .filter((c) => c.parentId === n.id)
          .sort((a, b) => a.sortOrder - b.sortOrder)
          .forEach((c) => expand(c.id))
      } else if (n.nodeType === 'ASSET') {
        expanded.push(n)
      }
    }
    nodeIds.forEach(expand)
    if (!expanded.length) {
      set({ activeEditId: editNode.id, timelineOpen: true })
      return
    }

    const timeline: TimelineContent = {
      aspectRatio: (editNode.content?.aspectRatio as '16:9' | '9:16') || '16:9',
      fps: Number(editNode.content?.fps) || 24,
      tracks: Array.isArray(editNode.content?.tracks) && editNode.content.tracks.length
        ? JSON.parse(JSON.stringify(editNode.content.tracks))
        : [
            { id: 'track-v1', type: 'VIDEO', name: '主视频轨', muted: false, hidden: false, clips: [] },
            { id: 'track-a1', type: 'AUDIO', name: '配音轨', muted: false, hidden: false, clips: [] },
            { id: 'track-s1', type: 'SUBTITLE', name: '字幕轨', muted: false, hidden: false, clips: [] },
          ],
    }

    const videoTrack = timeline.tracks.find((t) => t.type === 'VIDEO') ?? timeline.tracks[0]
    const audioTrack = timeline.tracks.find((t) => t.type === 'AUDIO') ?? videoTrack

    for (const asset of expanded) {
      const take = getPrimaryTake(asset)
      const isAudio = take?.kind === 'AUDIO' || take?.kind === 'MUSIC' || asset.mediaKind === 'AUDIO'
      const track = isAudio ? audioTrack : videoTrack
      const endSec = track.clips.reduce((max, c) => Math.max(max, c.startSec + c.durationSec), 0)
      const dur = take?.durationSec || Number(asset.content?.durationSec) || 5
      const clip: TimelineClip = {
        id: `clip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        nodeId: asset.id,
        takeId: take?.id,
        title: asset.title,
        fileRef: take?.fileRef,
        url: take?.url,
        kind: isAudio ? 'AUDIO' : take?.kind === 'VIDEO' ? 'VIDEO' : 'IMAGE',
        startSec: endSec,
        durationSec: dur,
        trimIn: 0,
        trimOut: dur,
        volume: 1,
      }
      track.clips.push(clip)
    }

    await updateNode(editNode.id, { content: timeline })
    set({ activeEditId: editNode.id, timelineOpen: true })
  },

  undo: async () => {
    const { undoStack, redoStack, nodes, projectId } = get()
    if (!undoStack.length || !projectId) return
    const prev = undoStack[undoStack.length - 1]
    set({
      nodes: prev,
      undoStack: undoStack.slice(0, -1),
      redoStack: [...redoStack, nodes],
    })
    // 同步恢复坐标与层级到服务端
    await api(`/api/workshop/projects/${projectId}/workspace/layout`, {
      method: 'PUT',
      body: JSON.stringify({
        items: prev.map((n) => ({
          id: n.id,
          parentId: n.parentId,
          clearParent: n.parentId === null,
          sortOrder: n.sortOrder,
          canvasX: n.canvasX,
          canvasY: n.canvasY,
          canvasW: n.canvasW,
          canvasH: n.canvasH,
        })),
      }),
    }).catch(() => {})
  },

  redo: async () => {
    const { undoStack, redoStack, nodes, projectId } = get()
    if (!redoStack.length || !projectId) return
    const next = redoStack[redoStack.length - 1]
    set({
      nodes: next,
      redoStack: redoStack.slice(0, -1),
      undoStack: [...undoStack, nodes],
    })
    await api(`/api/workshop/projects/${projectId}/workspace/layout`, {
      method: 'PUT',
      body: JSON.stringify({
        items: next.map((n) => ({
          id: n.id,
          parentId: n.parentId,
          clearParent: n.parentId === null,
          sortOrder: n.sortOrder,
          canvasX: n.canvasX,
          canvasY: n.canvasY,
          canvasW: n.canvasW,
          canvasH: n.canvasH,
        })),
      }),
    }).catch(() => {})
  },
}))
