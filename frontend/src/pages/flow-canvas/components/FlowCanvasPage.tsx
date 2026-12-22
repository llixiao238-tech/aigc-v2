import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import '../styles/flow-canvas.css'
import { useCanvasFlowStore } from '../stores/canvasFlowStore'
import { useCanvasGraphStore } from '../stores/canvasGraphStore'
import { useCanvasUiStore } from '../stores/canvasUiStore'
import { useCanvasVaultStore } from '../stores/canvasVaultStore'
import CanvasStage from './CanvasStage'
import CanvasToolRail from './CanvasToolRail'
import FlowHeaderBar from './FlowHeaderBar'
import FlowTimelineDrawer from './FlowTimelineDrawer'
import FlowVaultDrawer from './FlowVaultDrawer'
import FlowVoiceStage from './FlowVoiceStage'
import HeroPreviewStage from './HeroPreviewStage'
import VersionHistoryDrawer from './VersionHistoryDrawer'
import WebcamCaptureModal from './WebcamCaptureModal'

/**
 * Flow 全双工语音共场画布（新版主入口 /workshop/:projectId）
 * - 纯黑白光学暗房视觉（#060606 × #FFFFFF），1:1 物理坐标（解除全局 body zoom:1.2）
 * - 单一 Flow 交互入口（底部阴阳语音+文字舞台），顶栏正式素材抽屉 Vault（零 AGENTS.md）
 * - 旧版 v4 工作台完整保留在 /workshop/:projectId/legacy 可随时对照参考
 */
export default function FlowCanvasPage() {
  const { projectId: rawPid } = useParams<{ projectId: string }>()
  const pid = Number(rawPid) || null

  const { loadProjectVault, loading, error } = useCanvasVaultStore()
  const { loadGraph, disconnectSse } = useCanvasGraphStore()
  const { resetForProject, toggleDebugOpen } = useCanvasFlowStore()
  const {
    confirmDialog,
    closeConfirm,
    toastMsg,
    toggleVaultDrawer,
    resetTransientUi,
  } = useCanvasUiStore()
  const [confirmBusy, setConfirmBusy] = useState(false)

  // 画布路由专属：解除全局 body { zoom: 1.2 }，保证 1:1 物理像素坐标精准无漂移
  useEffect(() => {
    document.documentElement.dataset.flowCanvas = '1'
    return () => {
      delete document.documentElement.dataset.flowCanvas
    }
  }, [])

  // 加载项目正式素材 Vault + 画布工作流图谱 + 实时 SSE 通道
  useEffect(() => {
    if (!pid) return
    let cancelled = false
    resetForProject()
    resetTransientUi()

    void loadProjectVault(pid).then((mats) => {
      if (!cancelled) {
        void loadGraph(pid, mats)
      }
    })
    return () => {
      cancelled = true
      disconnectSse()
    }
  }, [pid, loadProjectVault, loadGraph, disconnectSse, resetForProject, resetTransientUi])

  // 全局画布快捷键（输入框内不拦截）
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      const inInput = Boolean(target?.closest('input, textarea, select, [contenteditable]'))

      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'd') {
        e.preventDefault()
        toggleDebugOpen()
        return
      }
      if (inInput) return

      const g = useCanvasGraphStore.getState()
      if (e.key === 'Tab') {
        e.preventDefault()
        toggleVaultDrawer()
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        if (g.selectedIds.length > 0) {
          g.requestCamera({ kind: 'focus', nodeIds: g.selectedIds, toggleReturn: true })
        } else {
          g.requestCamera({ kind: 'fit_all', toggleReturn: true })
        }
      } else if (e.shiftKey && !e.ctrlKey && !e.metaKey && (e.key === '!' || e.key === '1')) {
        e.preventDefault()
        g.requestCamera({ kind: 'fit_all' })
      } else if ((e.ctrlKey || e.metaKey || (!e.shiftKey && !e.altKey)) && e.key === '0') {
        e.preventDefault()
        g.requestCamera({ kind: 'reset_zoom' })
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) g.redo()
        else g.undo()
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        g.redo()
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'g') {
        e.preventDefault()
        if (g.selectedIds.length >= 2) g.createGroup(g.selectedIds)
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
        if (g.selectedIds.length > 0) g.copySelected()
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') {
        if (g.clipboard.length > 0) g.pasteClipboard()
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && g.selectedIds.length > 0) {
        e.preventDefault()
        const ids = [...g.selectedIds]
        const selectedNodes = g.nodes.filter((n) => ids.includes(n.id))
        const allDraft = selectedNodes.length > 0 && selectedNodes.every((n) => Boolean(n.draft))
        if (allDraft) {
          g.deleteNodes(ids)
          useCanvasUiStore.getState().showToast(`已清理 ${ids.length} 个草稿节点（Ctrl+Z 可撤销）`)
          return
        }
        useCanvasUiStore.getState().openConfirm({
          title: '删除所选节点',
          message: `确认从画布删除选中的 ${ids.length} 个节点？正式素材库内已存档资产不受影响。`,
          confirmLabel: '删除',
          danger: true,
          onConfirm: () => useCanvasGraphStore.getState().deleteNodes(ids),
        })
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [toggleDebugOpen, toggleVaultDrawer])

  return (
    <div className="fc-root">
      <FlowHeaderBar />

      {loading ? (
        <div
          style={{
            height: '100%',
            display: 'grid',
            placeItems: 'center',
            color: 'var(--fc-ink-3)',
            fontSize: 14,
          }}
        >
          正在载入 Flow 光学暗房画布…
        </div>
      ) : error ? (
        <div
          style={{
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 14,
            color: 'var(--fc-danger)',
          }}
        >
          <div>{error}</div>
          {pid && (
            <button
              type="button"
              className="fc-run-pill"
              onClick={() => void loadProjectVault(pid).then((m) => loadGraph(pid, m))}
            >
              重试加载
            </button>
          )}
        </div>
      ) : (
        <>
          <CanvasStage />
          <CanvasToolRail />
          <FlowVaultDrawer />
          <VersionHistoryDrawer />
          <FlowVoiceStage projectId={pid} />
          <HeroPreviewStage />
          <WebcamCaptureModal />
          <FlowTimelineDrawer />
        </>
      )}

      {/* 全局确认弹窗 */}
      {confirmDialog && (
        <div className="fc-backdrop" onClick={() => !confirmBusy && closeConfirm()}>
          <div className="fc-modal" style={{ width: 400 }} onClick={(e) => e.stopPropagation()}>
            <div className="fc-modal-head">
              <strong>{confirmDialog.title}</strong>
            </div>
            <div className="fc-modal-body" style={{ color: 'var(--fc-ink-2)', fontSize: 13.5, lineHeight: 1.65 }}>
              {confirmDialog.message}
            </div>
            <div className="fc-modal-foot">
              <button
                type="button"
                className="fc-hdr-pill"
                disabled={confirmBusy}
                onClick={closeConfirm}
              >
                取消
              </button>
              <button
                type="button"
                className="fc-run-pill"
                style={confirmDialog.danger ? { background: 'var(--fc-danger)', color: '#060606' } : undefined}
                disabled={confirmBusy}
                onClick={async () => {
                  setConfirmBusy(true)
                  try {
                    await confirmDialog.onConfirm()
                    closeConfirm()
                  } finally {
                    setConfirmBusy(false)
                  }
                }}
              >
                {confirmBusy ? '处理中…' : confirmDialog.confirmLabel || '确认'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 全局轻提示 */}
      {toastMsg && <div className="fc-toast">{toastMsg}</div>}
    </div>
  )
}
