import { create } from 'zustand'
import type { CanvasPopupPos, FlowConfirmDialog } from '../types'

export type TimelineActionKind =
  | 'import_all'
  | 'sync_durations'
  | 'seek'
  | 'export_mp4'
  | 'export_jianying'
  | 'export_srt'

export type PendingTimelineOp =
  | { kind: 'import_nodes'; nodeIds: string[]; seq: number }
  | { kind: TimelineActionKind; sec?: number; seq: number }

interface CanvasUiState {
  /** 顶栏右上「项目正式素材 (Vault)」抽屉 */
  vaultDrawerOpen: boolean
  vaultLayout: 'grid' | 'list'
  vaultSearch: string
  vaultFolderId: number | null
  vaultHighlightId: number | null

  /** 底部暗房时间轴剪辑抽屉 */
  timelineOpen: boolean
  timelineHeight: number
  activeEditId: number | null
  pendingTimelineQueue: PendingTimelineOp[]
  pendingTimelineNodeIds: string[]
  pendingTimelineSeq: number
  pendingTimelineAction: { kind: TimelineActionKind; sec?: number; seq: number } | null

  /** 影院全屏审片（支持单镜 ←/→ 切镜，或 2~4 画面跨区纯净并排对比，零坐标扰动） */
  heroPreviewNodeId: string | null
  heroPreviewQueueIds: string[]
  heroCompareNodeIds: string[]

  /** 摄像头实时录制（作为视频素材上传方式之一） */
  webcamTargetNodeId: string | null
  webcamDestination: 'canvas' | 'vault'
  webcamModalOpen: boolean

  /** 动画角色 200 款发型三视图图鉴 */
  hairstyleLibOpen: boolean
  hairstyleLibPos: { x: number; y: number } | null

  /** 无框沉浸式空间精修画板 */
  spatialEditorNodeId: string | null

  /** 语音/工具触发自动打开节点原位涂抹蒙版 */
  spatialMaskRequest: { nodeId: string; seq: number } | null

  /** 当前悬停节点 ID（供 OpticalEdgeLayer 悬停点亮高出度母版连线） */
  hoveredNodeId: string | null

  /** 画布左键交互模式：pan（默认平移，Shift 框选）| select（框选，Space/中键平移） */
  canvasPointerMode: 'pan' | 'select'

  /** 菜单与浮层 */
  contextMenu: CanvasPopupPos | null
  addNodeMenu: CanvasPopupPos | null
  confirmDialog: FlowConfirmDialog | null
  toastMsg: string | null
  brightVideoUnderDock: boolean

  setVaultDrawerOpen: (open: boolean) => void
  toggleVaultDrawer: () => void
  setVaultLayout: (layout: 'grid' | 'list') => void
  setVaultSearch: (q: string) => void
  setVaultFolderId: (id: number | null) => void
  locateInVault: (vaultNodeId: number) => void

  setTimelineOpen: (open: boolean) => void
  toggleTimeline: () => void
  setTimelineHeight: (h: number) => void
  setActiveEditId: (id: number | null) => void
  sendNodesToTimeline: (nodeIds: string[]) => void
  consumePendingTimelineNodes: () => void
  triggerTimelineAction: (kind: TimelineActionKind, sec?: number) => void
  consumeTimelineAction: () => void
  consumeTimelineQueue: () => PendingTimelineOp[]

  openHeroPreview: (nodeId: string | null, queueIds?: string[]) => void
  openHeroCompare: (nodeIds: string[]) => void
  closeHeroStage: () => void

  openWebcamCapture: (targetNodeId?: string | null, destination?: 'canvas' | 'vault') => void
  closeWebcamCapture: () => void
  openHairstyleLib: (pos?: { x: number; y: number } | null) => void
  closeHairstyleLib: () => void
  openSpatialEditor: (nodeId: string | null) => void
  requestSpatialMask: (nodeId: string) => void
  clearSpatialMaskRequest: () => void

  setHoveredNodeId: (id: string | null) => void
  setCanvasPointerMode: (mode: 'pan' | 'select') => void
  setContextMenu: (pos: CanvasPopupPos | null) => void
  setAddNodeMenu: (pos: CanvasPopupPos | null) => void
  openConfirm: (dialog: FlowConfirmDialog) => void
  closeConfirm: () => void
  showToast: (msg: string, durationMs?: number) => void
  setBrightVideoUnderDock: (on: boolean) => void
  resetTransientUi: () => void
}

let toastTimer: number | null = null
let vaultLocateTimer: number | null = null

export const useCanvasUiStore = create<CanvasUiState>((set, get) => ({
  vaultDrawerOpen: false,
  vaultLayout: 'grid',
  vaultSearch: '',
  vaultFolderId: null,
  vaultHighlightId: null,

  timelineOpen: false,
  timelineHeight: 286,
  activeEditId: null,
  pendingTimelineQueue: [],
  pendingTimelineNodeIds: [],
  pendingTimelineSeq: 0,
  pendingTimelineAction: null,

  heroPreviewNodeId: null,
  heroPreviewQueueIds: [],
  heroCompareNodeIds: [],

  webcamTargetNodeId: null,
  webcamDestination: 'canvas',
  webcamModalOpen: false,

  hairstyleLibOpen: false,
  hairstyleLibPos: null,
  spatialEditorNodeId: null,
  spatialMaskRequest: null,

  hoveredNodeId: null,
  canvasPointerMode: 'select',

  contextMenu: null,
  addNodeMenu: null,
  confirmDialog: null,
  toastMsg: null,
  brightVideoUnderDock: false,

  setVaultDrawerOpen: (open) => set({ vaultDrawerOpen: open }),
  toggleVaultDrawer: () => set((s) => ({ vaultDrawerOpen: !s.vaultDrawerOpen })),
  setVaultLayout: (layout) => set({ vaultLayout: layout }),
  setVaultSearch: (q) => set({ vaultSearch: q }),
  setVaultFolderId: (id) => set({ vaultFolderId: id }),
  locateInVault: (vaultNodeId) => {
    if (vaultLocateTimer != null) window.clearTimeout(vaultLocateTimer)
    set({
      vaultDrawerOpen: true,
      vaultSearch: '',
      vaultFolderId: null,
      vaultHighlightId: vaultNodeId,
    })
    vaultLocateTimer = window.setTimeout(() => {
      vaultLocateTimer = null
      set({ vaultHighlightId: null })
    }, 2600)
  },

  setTimelineOpen: (open) => set({ timelineOpen: open }),
  toggleTimeline: () => set((s) => ({ timelineOpen: !s.timelineOpen })),
  setTimelineHeight: (h) => set({ timelineHeight: Math.max(200, Math.min(540, Math.round(h))) }),
  setActiveEditId: (id) => set({ activeEditId: id }),
  sendNodesToTimeline: (nodeIds) =>
    set((s) => {
      const nextSeq = s.pendingTimelineSeq + 1
      return {
        timelineOpen: true,
        pendingTimelineNodeIds: nodeIds,
        pendingTimelineSeq: nextSeq,
        pendingTimelineQueue: [
          ...s.pendingTimelineQueue,
          { kind: 'import_nodes', nodeIds: [...nodeIds], seq: nextSeq },
        ],
      }
    }),
  consumePendingTimelineNodes: () => set({ pendingTimelineNodeIds: [] }),
  triggerTimelineAction: (kind, sec) =>
    set((s) => {
      const nextSeq = s.pendingTimelineSeq + 1
      return {
        timelineOpen: true,
        pendingTimelineSeq: nextSeq,
        pendingTimelineAction: { kind, sec, seq: nextSeq },
        pendingTimelineQueue: [...s.pendingTimelineQueue, { kind, sec, seq: nextSeq }],
      }
    }),
  consumeTimelineAction: () => set({ pendingTimelineAction: null }),
  consumeTimelineQueue: () => {
    const ops = get().pendingTimelineQueue
    if (!ops.length) return []
    set({
      pendingTimelineQueue: [],
      pendingTimelineNodeIds: [],
      pendingTimelineAction: null,
    })
    return ops
  },

  openHeroPreview: (nodeId, queueIds) =>
    set({
      heroPreviewNodeId: nodeId,
      heroPreviewQueueIds: nodeId ? queueIds || [] : [],
      heroCompareNodeIds: [],
      contextMenu: null,
      addNodeMenu: null,
    }),

  openHeroCompare: (nodeIds) =>
    set({
      heroPreviewNodeId: null,
      heroPreviewQueueIds: [],
      heroCompareNodeIds: Array.from(new Set(nodeIds)).slice(0, 4),
      contextMenu: null,
      addNodeMenu: null,
    }),

  closeHeroStage: () =>
    set({
      heroPreviewNodeId: null,
      heroPreviewQueueIds: [],
      heroCompareNodeIds: [],
    }),

  openWebcamCapture: (targetNodeId = null, destination = 'canvas') =>
    set({
      webcamModalOpen: true,
      webcamTargetNodeId: targetNodeId,
      webcamDestination: destination,
      contextMenu: null,
    }),
  closeWebcamCapture: () =>
    set({ webcamModalOpen: false, webcamTargetNodeId: null, webcamDestination: 'canvas' }),
  openSpatialEditor: (nodeId) =>
    set({ spatialEditorNodeId: nodeId, contextMenu: null, addNodeMenu: null }),
  openHairstyleLib: (pos = null) =>
    set({ hairstyleLibOpen: true, hairstyleLibPos: pos, contextMenu: null, addNodeMenu: null }),
  closeHairstyleLib: () => set({ hairstyleLibOpen: false, hairstyleLibPos: null }),
  requestSpatialMask: (nodeId) =>
    set((s) => ({
      spatialMaskRequest: { nodeId, seq: (s.spatialMaskRequest?.seq || 0) + 1 },
    })),
  clearSpatialMaskRequest: () => set({ spatialMaskRequest: null }),

  setHoveredNodeId: (id) => set({ hoveredNodeId: id }),
  setCanvasPointerMode: (mode) => set({ canvasPointerMode: mode }),
  setContextMenu: (pos) => set({ contextMenu: pos, ...(pos ? { addNodeMenu: null } : {}) }),
  setAddNodeMenu: (pos) => set({ addNodeMenu: pos, ...(pos ? { contextMenu: null } : {}) }),
  openConfirm: (dialog) => set({ confirmDialog: dialog }),
  closeConfirm: () => set({ confirmDialog: null }),

  showToast: (msg, durationMs = 2400) => {
    if (toastTimer != null) window.clearTimeout(toastTimer)
    set({ toastMsg: msg })
    toastTimer = window.setTimeout(() => {
      toastTimer = null
      set({ toastMsg: null })
    }, durationMs)
  },

  setBrightVideoUnderDock: (on) => set({ brightVideoUnderDock: on }),

  resetTransientUi: () => {
    if (toastTimer != null) {
      window.clearTimeout(toastTimer)
      toastTimer = null
    }
    if (vaultLocateTimer != null) {
      window.clearTimeout(vaultLocateTimer)
      vaultLocateTimer = null
    }
    set({
      vaultDrawerOpen: false,
      vaultSearch: '',
      vaultFolderId: null,
      vaultHighlightId: null,
      timelineOpen: false,
      activeEditId: null,
      pendingTimelineQueue: [],
      pendingTimelineNodeIds: [],
      pendingTimelineAction: null,
      contextMenu: null,
      addNodeMenu: null,
      confirmDialog: null,
      toastMsg: null,
      heroPreviewNodeId: null,
      heroPreviewQueueIds: [],
      heroCompareNodeIds: [],
      webcamModalOpen: false,
      webcamTargetNodeId: null,
      webcamDestination: 'canvas',
      hairstyleLibOpen: false,
      hairstyleLibPos: null,
      spatialEditorNodeId: null,
      spatialMaskRequest: null,
      hoveredNodeId: null,
    })
  },
}))
