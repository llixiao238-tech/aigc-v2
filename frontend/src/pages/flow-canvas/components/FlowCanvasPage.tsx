import { memo, useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { useShallow } from 'zustand/react/shallow'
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
import { FlowOrbMark } from './FlowSculptIcons'
import HeroPreviewStage from './HeroPreviewStage'
import WebcamCaptureModal from './WebcamCaptureModal'
import { HairstyleLibraryModal } from './HairstyleLibraryModal'
import { hasAnyConnectedEdges } from '../utils/nodeDerivation'

const FlowToastOverlay = memo(function FlowToastOverlay() {
  const toastMsg = useCanvasUiStore((s) => s.toastMsg)
  if (!toastMsg) return null
  return <div className="fc-toast">{toastMsg}</div>
})

const FlowConfirmOverlay = memo(function FlowConfirmOverlay() {
  const { confirmDialog, closeConfirm } = useCanvasUiStore(
    useShallow((s) => ({
      confirmDialog: s.confirmDialog,
      closeConfirm: s.closeConfirm,
    })),
  )
  const [confirmBusy, setConfirmBusy] = useState(false)

  if (!confirmDialog) return null

  return (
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
            className="fc-solid-cta"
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
  )
})

/**
 * Flow 全双工语音共场画布（新版主入口 /workshop/:projectId）
 * - 纯黑白光学暗房视觉（#060606 × #FFFFFF），1:1 物理坐标（解除全局 body zoom:1.2）
 * - 单一 Flow 交互入口（底部阴阳语音+文字舞台），顶栏正式素材抽屉 Vault（零 AGENTS.md）
 * - 旧版 v4 工作台完整保留在 /workshop/:projectId/legacy 可随时对照参考
 */
export default function FlowCanvasPage() {
  const { projectId: rawPid } = useParams<{ projectId: string }>()
  const pid = Number(rawPid) || null

  const { loadProjectVault, loading, error } = useCanvasVaultStore(
    useShallow((s) => ({
      loadProjectVault: s.loadProjectVault,
      loading: s.loading,
      error: s.error,
    })),
  )
  const { loadGraph, disconnectSse } = useCanvasGraphStore(
    useShallow((s) => ({
      loadGraph: s.loadGraph,
      disconnectSse: s.disconnectSse,
    })),
  )
  const { hydrateForProject, toggleDebugOpen } = useCanvasFlowStore(
    useShallow((s) => ({
      hydrateForProject: s.hydrateForProject,
      toggleDebugOpen: s.toggleDebugOpen,
    })),
  )
  const { toggleVaultDrawer, resetTransientUi } = useCanvasUiStore(
    useShallow((s) => ({
      toggleVaultDrawer: s.toggleVaultDrawer,
      resetTransientUi: s.resetTransientUi,
    })),
  )

  // 画布路由专属：解除全局 body { zoom: 1.2 }，保证 1:1 物理像素坐标精准无漂移
  useEffect(() => {
    document.documentElement.dataset.flowCanvas = '1'
    return () => {
      delete document.documentElement.dataset.flowCanvas
    }
  }, [])

  // 加载项目正式素材 Vault + 画布工作流图谱 + 恢复项目会话记忆 + 实时 SSE 通道
  useEffect(() => {
    if (!pid) return
    let cancelled = false
    hydrateForProject(pid)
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
  }, [pid, loadProjectVault, loadGraph, disconnectSse, hydrateForProject, resetTransientUi])

  // 多标签页协同：当本画布属于项目文件夹且窗口重新获得焦点时，静默同步共享项目素材库
  useEffect(() => {
    const syncSharedVault = () => {
      if (document.visibilityState === 'visible') {
        void useCanvasVaultStore.getState().refreshVaultMaterialsSilent()
      }
    }
    window.addEventListener('focus', syncSharedVault)
    document.addEventListener('visibilitychange', syncSharedVault)
    return () => {
      window.removeEventListener('focus', syncSharedVault)
      document.removeEventListener('visibilitychange', syncSharedVault)
    }
  }, [])

  // 全局画布快捷键：
  // 严格区分「画布缩放」与「浏览器缩放」——
  //   - 无 Ctrl/Cmd：单键 (= / + / - / 0 / F / Shift+1) 操作画布视图
  //   - 带 Ctrl/Cmd：全部归还浏览器原生缩放 (Ctrl+0 可随时将过大的外围 UI 归位 100%)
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
      const ui = useCanvasUiStore.getState()
      const inTimelineDrawer = Boolean(
        target?.closest('[data-timeline-drawer]') ||
        (document.activeElement as HTMLElement | null)?.closest('[data-timeline-drawer]'),
      )

      if (e.key === 'Tab') {
        e.preventDefault()
        toggleVaultDrawer()
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'h') {
        ui.setCanvasPointerMode(ui.canvasPointerMode === 'pan' ? 'select' : 'pan')
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'v') {
        ui.setCanvasPointerMode('select')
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
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey && (e.key === '=' || e.key === '+' || e.code === 'NumpadAdd')) {
        e.preventDefault()
        g.requestCamera({ kind: 'zoom_in' })
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey && (e.key === '-' || e.key === '_' || e.code === 'NumpadSubtract')) {
        e.preventDefault()
        g.requestCamera({ kind: 'zoom_out' })
      } else if (!e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey && (e.key === '0' || e.code === 'Numpad0')) {
        e.preventDefault()
        g.requestCamera({ kind: 'reset_zoom' })
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        if (e.defaultPrevented || inTimelineDrawer) return
        e.preventDefault()
        if (e.shiftKey) g.redo()
        else g.undo()
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        if (e.defaultPrevented || inTimelineDrawer) return
        e.preventDefault()
        g.redo()
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'g') {
        e.preventDefault()
        if (g.selectedIds.length >= 2) g.createGroup(g.selectedIds)
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && g.selectedIds.length > 0) {
        if (e.defaultPrevented || inTimelineDrawer) return
        e.preventDefault()
        const ids = [...g.selectedIds]
        if (!hasAnyConnectedEdges(ids, g.edges)) {
          g.deleteNodes(ids)
          return
        }
        ui.openConfirm({
          title: '删除所选节点',
          message: `所选的 ${ids.length} 个节点存在上下游连线，确认从画布删除？（可用 Ctrl+Z 撤销）`,
          confirmLabel: '删除',
          danger: true,
          onConfirm: () => useCanvasGraphStore.getState().deleteNodes(ids),
        })
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [toggleDebugOpen, toggleVaultDrawer])

  // 全局复制/粘贴解耦：
  // - Ctrl+C 复制画布节点时写入轻量内部标记，避免永久劫持外部剧本/文案的 Ctrl+V 粘贴
  // - Ctrl+V 优先识别粘贴图片文件或外部纯文本（>=8字直建 TEXT 宣纸卡），仅内部标记或空外部剪贴板才粘画布节点
  useEffect(() => {
    const INTERNAL_CLIP_MARKER = '__FLOW_CANVAS_NODES_CLIP__'

    const onCopy = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null
      if (target?.closest('input, textarea, select, [contenteditable]')) return
      const sel = window.getSelection()?.toString()
      if (sel && sel.trim().length > 0) return
      const g = useCanvasGraphStore.getState()
      if (g.selectedIds.length === 0) return
      e.preventDefault()
      g.copySelected()
      try {
        e.clipboardData?.setData('text/plain', INTERNAL_CLIP_MARKER)
      } catch {
        // ignore clipboard write failure
      }
    }

    const onPaste = async (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null
      if (target?.closest('input, textarea, select, [contenteditable]')) return
      const cd = e.clipboardData
      if (!cd) return

      const g = useCanvasGraphStore.getState()
      const v = useCanvasVaultStore.getState()

      // 1. 优先识别粘贴图片文件（走 upload-ephemeral，0 自动 VLM）
      const allFiles = Array.from(cd.files || [])
      const imageFiles = allFiles.filter((f) => f.type.startsWith('image/'))
      if (imageFiles.length > 0) {
        e.preventDefault()
        for (const f of imageFiles) {
          const up = await v.uploadEphemeralBlob(f, f.name || `paste-${Date.now()}.png`)
          if (up) {
            const id = g.addEphemeralSourceNode({
              title: f.name?.replace(/\.[^.]+$/, '') || '粘贴图片',
              kind: 'IMAGE',
              fileRef: up.fileRef,
              url: up.url,
            })
            g.requestCamera({ kind: 'focus', nodeIds: [id], restrained: true })
          }
        }
        return
      }
      if (allFiles.length > 0) {
        // 剪贴板包含非图片文件（如 .mp4）时不落入空文本分支误粘贴旧画布节点
        return
      }

      // 2. 识别纯文本：内部节点拷贝标记 → 粘画布节点；外部剧本/大纲文本（>=8字）→ 永远 0ms 直建 TEXT 宣纸卡
      const text = (cd.getData('text/plain') || '').trim()
      if (text === INTERNAL_CLIP_MARKER) {
        if (g.clipboard.length > 0) {
          e.preventDefault()
          g.pasteClipboard()
        }
        return
      }
      if (text.length >= 8) {
        e.preventDefault()
        const id = g.addTextNode({ content: text })
        g.requestCamera({ kind: 'focus', nodeIds: [id], restrained: true })
        return
      }
      if (!text && g.clipboard.length > 0) {
        e.preventDefault()
        g.pasteClipboard()
      }
    }
    window.addEventListener('copy', onCopy)
    window.addEventListener('paste', onPaste)
    return () => {
      window.removeEventListener('copy', onCopy)
      window.removeEventListener('paste', onPaste)
    }
  }, [])

  return (
    <div className="fc-root">
      <FlowHeaderBar />

      {loading ? (
        <div className="fc-stage-loader" role="status" aria-label="载入画布中">
          <span className="fc-loader-orb">
            <FlowOrbMark size={40} variant="light" />
          </span>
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
          <FlowVoiceStage projectId={pid} />
          <HeroPreviewStage />
          <WebcamCaptureModal />
          <HairstyleLibraryModal />
          <FlowTimelineDrawer />
        </>
      )}

      {/* 全局确认弹窗（独立订阅避免牵连 CanvasStage 重渲染） */}
      <FlowConfirmOverlay />

      {/* 全局轻提示（独立订阅避免牵连 CanvasStage 重渲染） */}
      <FlowToastOverlay />
    </div>
  )
}
