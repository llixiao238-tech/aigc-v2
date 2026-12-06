import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { useWorkspaceStore } from './workspaceStore'
import WorkspaceHeader from './WorkspaceHeader'
import WorkspaceLeftNav from './WorkspaceLeftNav'
import WorkspaceStageFilterBar from './WorkspaceStageFilterBar'
import ListView from './ListView'
import GridView from './GridView'
import PureCanvasView from './PureCanvasView'
import TimelineDrawer from './TimelineDrawer'
import WorkspaceChatPanel from './WorkspaceChatPanel'
import CommandPalette from './CommandPalette'
import './workspace.css'

/**
 * 统一项目工作台：
 * - 列表 / 宫格模式：左侧「定位 Tab Rail + 资源视图」融合为单一圆角矩形，与右侧对话区默认 1:1（可拖至 3:7 ~ 7:3）
 * - 无限画布模式：画布铺满全屏，左侧定位导航树与右侧对话区以浮层叠盖在画布之上，画布顶部零冗余工具条
 */
export default function ProjectWorkspacePage() {
  const { projectId } = useParams<{ projectId: string }>()
  const { loadWorkspace, loading, error, viewMode, timelineOpen, confirmDialog, closeConfirm } = useWorkspaceStore()
  const [cmdOpen, setCmdOpen] = useState(false)
  const [confirmBusy, setConfirmBusy] = useState(false)

  useEffect(() => {
    const pid = Number(projectId)
    if (pid > 0) void loadWorkspace(pid)
  }, [projectId, loadWorkspace])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setCmdOpen((v) => !v)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const isCanvas = viewMode === 'canvas' && !loading && !error

  // 视图保活集合：首次访问后再挂载，切换 列表/宫格/画布 时仅隐藏不卸载，
  // 避免图片/视频封面重复解码闪烁，并保留滚动位置与画布视口状态
  const [visitedViews, setVisitedViews] = useState<{ list: boolean; grid: boolean; canvas: boolean }>(() => ({
    list: viewMode === 'list',
    grid: viewMode === 'grid',
    canvas: viewMode === 'canvas',
  }))

  useEffect(() => {
    setVisitedViews((prev) => (prev[viewMode] ? prev : { ...prev, [viewMode]: true }))
  }, [viewMode])

  const showCanvasLayer = (visitedViews.canvas || isCanvas) && !loading && !error

  return (
    <div className="fws-root">
      <WorkspaceHeader />

      {/* 统一单分支容器：确保 WorkspaceChatPanel（及内部预览视频/图片/WebGL 背景）在切换 列表/宫格/画布 时绝不卸载重挂 */}
      <div className={`fws-body ${isCanvas ? 'is-canvas-mode' : ''}`}>
        {showCanvasLayer && (
          <div className="fws-canvas-layer" style={isCanvas ? undefined : { display: 'none' }}>
            {/* 铺满全屏的无限二维画布 */}
            <PureCanvasView active={isCanvas} />

            {/* 左侧浮层：融合式定位 Rail + 可折叠画布目录树 */}
            <div className="fws-canvas-left-overlay">
              <WorkspaceLeftNav mode="canvas" />
            </div>

            {/* 底部浮层剪辑台 */}
            {timelineOpen && (
              <div className="fws-canvas-timeline-overlay">
                <TimelineDrawer />
              </div>
            )}
          </div>
        )}

        <div className="fws-center-col" style={isCanvas ? { display: 'none' } : undefined}>
          {loading ? (
            <div className="fws-island fws-main-view">
              <div className="fws-skeleton-grid">
                <div className="fws-skeleton-bar" style={{ width: '32%', height: 18 }} />
                <div className="fws-skeleton-bar" style={{ width: '88%', height: 56 }} />
                <div className="fws-skeleton-bar" style={{ width: '74%', height: 56 }} />
                <div className="fws-skeleton-bar" style={{ width: '82%', height: 56 }} />
              </div>
            </div>
          ) : error ? (
            <div className="fws-island fws-main-view" style={{ alignItems: 'center', justifyContent: 'center', gap: 12, color: 'var(--ws-danger)' }}>
              <div>{error}</div>
              <button className="fws-btn is-cta" onClick={() => projectId && void loadWorkspace(Number(projectId))}>
                重试加载
              </button>
            </div>
          ) : (
            <>
              {/* 左侧 Tab Rail + 资源筛选 + 列表/宫格 融合为单一圆角矩形 */}
              <div className="fws-island fws-resource-shell">
                <WorkspaceLeftNav mode="embedded" />
                <div className="fws-resource-main">
                  <WorkspaceStageFilterBar />
                  {visitedViews.list && (
                    <div className="fws-view-keepalive" style={viewMode === 'list' ? undefined : { display: 'none' }}>
                      <ListView />
                    </div>
                  )}
                  {visitedViews.grid && (
                    <div className="fws-view-keepalive" style={viewMode === 'grid' ? undefined : { display: 'none' }}>
                      <GridView />
                    </div>
                  )}
                </div>
              </div>

              {!isCanvas && <TimelineDrawer />}
            </>
          )}
        </div>

        {/* 右侧导演对话与资源预览：始终保持在同一 React 节点位置，切换视图零重载、零闪烁 */}
        <WorkspaceChatPanel floating={isCanvas} />
      </div>

      <CommandPalette open={cmdOpen} onClose={() => setCmdOpen(false)} />

      {/* 全局删除/高风险操作确认弹窗 */}
      {confirmDialog && (
        <div
          className="fws-modal-backdrop"
          style={{ zIndex: 400, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          onClick={() => !confirmBusy && closeConfirm()}
        >
          <div
            className="fws-menu"
            style={{
              position: 'relative',
              width: 360,
              maxWidth: '90vw',
              padding: '16px 18px',
              gap: 12,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--ws-text-1)' }}>
              {confirmDialog.title}
            </div>
            <div style={{ fontSize: 12.5, lineHeight: 1.55, color: 'var(--ws-text-2)' }}>
              {confirmDialog.message}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
              <button
                className="fws-btn is-sm is-outline"
                disabled={confirmBusy}
                onClick={() => closeConfirm()}
              >
                取消
              </button>
              <button
                className={`fws-btn is-sm ${confirmDialog.danger ? 'is-danger' : 'is-cta'}`}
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
                {confirmBusy ? '处理中...' : (confirmDialog.confirmLabel || '确认删除')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
