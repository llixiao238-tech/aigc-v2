import { create } from 'zustand'
import type { CanvasPopupPos, FlowConfirmDialog } from '../types'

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
  pendingTimelineNodeIds: string[]
  pendingTimelineSeq: number

  /** 影院全屏审片（支持单镜 ←/→ 切镜，或 2~4 画面跨区纯净并排对比，零坐标扰动） */
  heroPreviewNodeId: string | null
  heroPreviewQueueIds: string[]
  heroCompareNodeIds: string[]

  /** 摄像头实时录制（作为视频素材上传方式之一） */
  webcamTargetNodeId: string | null
  webcamDestination: 'canvas' | 'vault'
  webcamModalOpen: boolean

  /** 无框沉浸式空间精修画板 */
  spatialEditorNodeId: string | null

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

  openHeroPreview: (nodeId: string | null, queueIds?: string[]) => void
  openHeroCompare: (nodeIds: string[]) => void
  closeHeroStage: () => void

  openWebcamCapture: (targetNodeId?: string | null, destination?: 'canvas' | 'vault') => void
  closeWebcamCapture: () => void
  openSpatialEditor: (nodeId: string | null) => void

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

export const useCanvasUiStore = create<CanvasUiState>((set) => ({
  vaultDrawerOpen: false,
  vaultLayout: 'grid',
  vaultSearch: '',
  vaultFolderId: null,
  vaultHighlightId: null,

  timelineOpen: false,
  timelineHeight: 286,
  activeEditId: null,
  pendingTimelineNodeIds: [],
  pendingTimelineSeq: 0,

  heroPreviewNodeId: null,
  heroPreviewQueueIds: [],
  heroCompareNodeIds: [],

  webcamTargetNodeId: null,
  webcamDestination: 'canvas',
  webcamModalOpen: false,
  spatialEditorNodeId: null,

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
    set((s) => ({
      timelineOpen: true,
      pendingTimelineNodeIds: nodeIds,
      pendingTimelineSeq: s.pendingTimelineSeq + 1,
    })),
  consumePendingTimelineNodes: () => set({ pendingTimelineNodeIds: [] }),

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

  resetTransientUi: () =>
    set({
      contextMenu: null,
      addNodeMenu: null,
      confirmDialog: null,
      heroPreviewNodeId: null,
      heroPreviewQueueIds: [],
      heroCompareNodeIds: [],
      webcamModalOpen: false,
      webcamTargetNodeId: null,
      spatialEditorNodeId: null,
      hoveredNodeId: null,
    }),
}))
