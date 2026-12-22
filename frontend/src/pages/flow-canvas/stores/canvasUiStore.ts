import { create } from 'zustand'
import type { CanvasPopupPos, FlowConfirmDialog } from '../types'

interface CanvasUiState {
  /** 顶栏右上「项目正式素材 (Vault)」抽屉 */
  vaultDrawerOpen: boolean
  vaultLayout: 'grid' | 'list'
  vaultSearch: string
  vaultFolderId: number | null
  /** 从画布节点弱指针一键定位到的正式素材 ID（瞬时高亮脉冲） */
  vaultHighlightId: number | null

  /** 历史版本快照抽屉 */
  historyDrawerOpen: boolean

  /** 底部暗房时间轴剪辑抽屉 */
  timelineOpen: boolean
  timelineHeight: number
  activeEditId: number | null

  /** 篇章 1 / 3：影院微留白全屏 Hero 预览节点 */
  heroPreviewNodeId: string | null

  /** 篇章 3：摄像头实时录制动作参考目标分镜节点 ID（空串表示独立录制落地） */
  webcamTargetNodeId: string | null
  webcamModalOpen: boolean

  /** 菜单与浮层 */
  contextMenu: CanvasPopupPos | null
  addNodeMenu: CanvasPopupPos | null
  confirmDialog: FlowConfirmDialog | null
  toastMsg: string | null

  /** 视频全屏/局部明暗状态，通知底部语音字幕自动反色 */
  brightVideoUnderDock: boolean

  setVaultDrawerOpen: (open: boolean) => void
  toggleVaultDrawer: () => void
  setVaultLayout: (layout: 'grid' | 'list') => void
  setVaultSearch: (q: string) => void
  setVaultFolderId: (id: number | null) => void
  locateInVault: (vaultNodeId: number) => void

  setHistoryDrawerOpen: (open: boolean) => void
  toggleHistoryDrawer: () => void

  setTimelineOpen: (open: boolean) => void
  toggleTimeline: () => void
  setTimelineHeight: (h: number) => void
  setActiveEditId: (id: number | null) => void

  openHeroPreview: (nodeId: string | null) => void
  openWebcamCapture: (targetNodeId?: string | null) => void
  closeWebcamCapture: () => void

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

  historyDrawerOpen: false,

  timelineOpen: false,
  timelineHeight: 286,
  activeEditId: null,

  heroPreviewNodeId: null,

  webcamTargetNodeId: null,
  webcamModalOpen: false,

  contextMenu: null,
  addNodeMenu: null,
  confirmDialog: null,
  toastMsg: null,

  brightVideoUnderDock: false,

  setVaultDrawerOpen: (open) =>
    set({ vaultDrawerOpen: open, ...(open ? { historyDrawerOpen: false } : {}) }),
  toggleVaultDrawer: () =>
    set((s) => ({
      vaultDrawerOpen: !s.vaultDrawerOpen,
      historyDrawerOpen: false,
    })),
  setVaultLayout: (layout) => set({ vaultLayout: layout }),
  setVaultSearch: (q) => set({ vaultSearch: q }),
  setVaultFolderId: (id) => set({ vaultFolderId: id }),
  locateInVault: (vaultNodeId) => {
    if (vaultLocateTimer != null) window.clearTimeout(vaultLocateTimer)
    set({
      vaultDrawerOpen: true,
      historyDrawerOpen: false,
      vaultSearch: '',
      vaultFolderId: null,
      vaultHighlightId: vaultNodeId,
    })
    vaultLocateTimer = window.setTimeout(() => {
      vaultLocateTimer = null
      set({ vaultHighlightId: null })
    }, 2600)
  },

  setHistoryDrawerOpen: (open) =>
    set({ historyDrawerOpen: open, ...(open ? { vaultDrawerOpen: false } : {}) }),
  toggleHistoryDrawer: () =>
    set((s) => ({
      historyDrawerOpen: !s.historyDrawerOpen,
      vaultDrawerOpen: false,
    })),

  setTimelineOpen: (open) => set({ timelineOpen: open }),
  toggleTimeline: () => set((s) => ({ timelineOpen: !s.timelineOpen })),
  setTimelineHeight: (h) => set({ timelineHeight: Math.max(200, Math.min(540, Math.round(h))) }),
  setActiveEditId: (id) => set({ activeEditId: id }),

  openHeroPreview: (nodeId) => set({ heroPreviewNodeId: nodeId, contextMenu: null, addNodeMenu: null }),
  openWebcamCapture: (targetNodeId = null) =>
    set({ webcamModalOpen: true, webcamTargetNodeId: targetNodeId, contextMenu: null }),
  closeWebcamCapture: () => set({ webcamModalOpen: false, webcamTargetNodeId: null }),

  setContextMenu: (pos) => set({ contextMenu: pos, ...(pos ? { addNodeMenu: null } : {}) }),
  setAddNodeMenu: (pos) => set({ addNodeMenu: pos, ...(pos ? { contextMenu: null } : {}) }),
  openConfirm: (dialog) => set({ confirmDialog: dialog }),
  closeConfirm: () => set({ confirmDialog: null }),

  showToast: (msg, durationMs = 2800) => {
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
      webcamModalOpen: false,
      webcamTargetNodeId: null,
    }),
}))
