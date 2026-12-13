import { useEffect, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { useWorkspaceStore } from './workspaceStore'
import { useWorkflowStore } from './workflowStore'
import WorkspaceHeader from './WorkspaceHeader'
import MaterialPanel from './MaterialPanel'
import MaterialPreviewModal from './MaterialPreviewModal'
import WorkflowCanvasView from './WorkflowCanvasView'
import TimelineDrawer from './TimelineDrawer'
import WorkspaceChatPanel from './WorkspaceChatPanel'
import './workspace.css'
import './workspace-v4.css'

/**
 * 统一项目工作台 v4（暖纸白哑光 · 对话 / 画布双态）：
 * - 对话模式：左侧「素材」+ 可拖拽分隔条 + 右侧「创作助手」，支持互斥单区收拢（收起一侧另一侧铺满）
 * - 画布模式：铺满全项目单画布工作流 + 左上角「导航」抽屉 + 右下角变形悬浮胶囊「创作助手」（零卸载）
 * - 全局底部剪辑台抽屉 + 智能对照预览弹窗（支持文档就地编辑）
 */
export default function ProjectWorkspacePage() {
  const { projectId } = useParams<{ projectId: string }>()
  const { loadWorkspace, loading, error, timelineOpen, confirmDialog, closeConfirm } = useWorkspaceStore()
  const {
    topMode,
    splitPct,
    collapsedPanel,
    workflowChat,
    pendingChatCount,
    toastMsg,
    setTopMode,
    setSplitPct,
    setCollapsedPanel,
    setWorkflowChat,
  } = useWorkflowStore()

  const stageRef = useRef<HTMLDivElement>(null)
  const [resizingSplit, setResizingSplit] = useState(false)
  const [confirmBusy, setConfirmBusy] = useState(false)

  useEffect(() => {
    const pid = Number(projectId)
    if (pid > 0) void loadWorkspace(pid)
  }, [projectId, loadWorkspace])

  // Tab 快捷切换「对话 ↔ 画布」（输入框内不拦截）
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (el && el.closest('input, textarea, select, [contenteditable]')) return
      if (e.key === 'Tab') {
        e.preventDefault()
        const cur = useWorkflowStore.getState().topMode
        setTopMode(cur === 'dialogue' ? 'canvas' : 'dialogue')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [setTopMode])

  const startPanelResize = (e: React.MouseEvent) => {
    if (topMode !== 'dialogue' || collapsedPanel || !stageRef.current) return
    e.preventDefault()
    const rect = stageRef.current.getBoundingClientRect()
    const minRes = 300
    const minChat = 360
    setResizingSplit(true)
    document.body.style.cursor = 'col-resize'

    const onMove = (ev: MouseEvent) => {
      const px = Math.max(minRes + 16, Math.min(rect.width - minChat - 16, ev.clientX - rect.left))
      setSplitPct(Number(((px / rect.width) * 100).toFixed(2)))
    }
    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      setResizingSplit(false)
      document.body.style.cursor = ''
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  const modeAttr = topMode === 'canvas' ? 'workflow' : 'resource'
  const collapseAttr = topMode === 'dialogue' ? (collapsedPanel || 'none') : 'none'

  return (
    <div className="fws-root ws-v4-root">
      <WorkspaceHeader />

      <main
        ref={stageRef}
        className={`stage-viewport ${resizingSplit ? 'is-resizing' : ''}`}
        data-mode={modeAttr}
        data-collapse={collapseAttr}
        style={{ ['--split' as string]: `${splitPct}%` }}
      >
        {loading ? (
          <div style={{ height: '100%', display: 'grid', placeItems: 'center', color: 'var(--ink-2)', fontSize: 13 }}>
            正在载入工作台...
          </div>
        ) : error ? (
          <div style={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, color: 'var(--c-red)' }}>
            <div>{error}</div>
            <button type="button" className="dark-cta" onClick={() => projectId && void loadWorkspace(Number(projectId))}>
              重试加载
            </button>
          </div>
        ) : (
          <>
            {/* 2A. 态 A：左侧素材区 */}
            <MaterialPanel />

            {/* 2B. 态 B：全项目单画布工作流 */}
            <WorkflowCanvasView />

            {/* 2C. 右侧对话区 ↔ 画布模式右下角悬浮胶囊（同一 React 实例，零卸载闪烁） */}
            <div
              className="chat-morph-shell"
              data-chat={workflowChat}
              onClick={() => {
                if (topMode === 'canvas' && workflowChat === 'fab') {
                  setWorkflowChat('open')
                }
              }}
            >
              <div className="chat-fab-face">
                <svg width="20" height="20" viewBox="0 0 32 32" aria-hidden="true">
                  <circle cx="16" cy="16" r="14" fill="#4bb8a9" />
                  <rect x="13" y="10" width="2.8" height="7" rx="1.4" fill="#fff" transform="rotate(-14 14 13)" />
                  <rect x="19" y="9" width="2.8" height="7" rx="1.4" fill="#fff" transform="rotate(-14 20 12)" />
                </svg>
                <span style={{ fontSize: 12.5, fontWeight: 700 }}>创作助手</span>
                {pendingChatCount > 0 && <span className="fab-badge">{pendingChatCount}</span>}
              </div>

              <div className="chat-full-face">
                <WorkspaceChatPanel floating={topMode === 'canvas'} />
              </div>
            </div>

            {/* 2D. 对话模式拖拽分隔条 + 收拢后的角标悬浮按钮 */}
            {topMode === 'dialogue' && !collapsedPanel && (
              <div
                className={`stage-divider ${resizingSplit ? 'is-dragging' : ''}`}
                onMouseDown={startPanelResize}
                title="拖动调整素材区与对话区宽度"
              />
            )}

            <button
              type="button"
              className="solo-fab is-res"
              onClick={() => setCollapsedPanel(null)}
              title="展开素材区"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="3" y="3" width="18" height="18" rx="3" />
                <line x1="9" y1="3" x2="9" y2="21" />
              </svg>
              <span>素材</span>
            </button>

            <button
              type="button"
              className="solo-fab is-chat"
              onClick={() => setCollapsedPanel(null)}
              title="展开创作助手"
            >
              <svg width="20" height="20" viewBox="0 0 32 32" aria-hidden="true">
                <circle cx="16" cy="16" r="14" fill="#4bb8a9" />
                <rect x="13" y="10" width="2.8" height="7" rx="1.4" fill="#fff" transform="rotate(-14 14 13)" />
                <rect x="19" y="9" width="2.8" height="7" rx="1.4" fill="#fff" transform="rotate(-14 20 12)" />
              </svg>
              <span>创作助手</span>
              {pendingChatCount > 0 && <span className="fab-badge">{pendingChatCount}</span>}
            </button>
          </>
        )}
      </main>

      {/* 全局底部时间轴剪辑抽屉 */}
      {timelineOpen && <TimelineDrawer />}

      {/* 全局素材智能对照预览弹窗（含文档就地编辑） */}
      <MaterialPreviewModal />

      {/* 全局删除/高风险操作确认弹窗 */}
      {confirmDialog && (
        <div
          className="modal-backdrop"
          style={{ zIndex: 400 }}
          onClick={() => !confirmBusy && closeConfirm()}
        >
          <div className="modal-card" style={{ width: 390 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <strong>{confirmDialog.title}</strong>
              <button type="button" className="icon-mini" disabled={confirmBusy} onClick={closeConfirm}>✕</button>
            </div>
            <div className="modal-body" style={{ background: 'var(--bg-surface)', fontSize: 13, color: 'var(--ink-2)', lineHeight: 1.6 }}>
              {confirmDialog.message}
            </div>
            <div className="modal-foot">
              <button type="button" className="pill-btn is-soft" disabled={confirmBusy} onClick={closeConfirm}>
                取消
              </button>
              <button
                type="button"
                className="dark-cta"
                style={confirmDialog.danger ? { background: 'var(--c-red)' } : undefined}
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
                {confirmBusy ? '处理中...' : confirmDialog.confirmLabel || '确认'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 全局轻提示 Toast */}
      {toastMsg && <div className="ws-toast">{toastMsg}</div>}
    </div>
  )
}
