import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ArrowLeft,
  Camera,
  Film,
  FolderOpen,
  History,
  MoreHorizontal,
  Sparkles,
  Terminal,
  ExternalLink,
} from 'lucide-react'
import type { FlowAutonomyMode } from '../../workspace/flow/flowTypes'
import { useCanvasFlowStore } from '../stores/canvasFlowStore'
import { useCanvasGraphStore } from '../stores/canvasGraphStore'
import { useCanvasUiStore } from '../stores/canvasUiStore'
import { useCanvasVaultStore } from '../stores/canvasVaultStore'

const AUTONOMY_MODES: Array<{ id: FlowAutonomyMode; label: string; tip: string }> = [
  { id: 'ok', label: 'OK', tip: 'OK 模式：低打扰极速推进，仅扣费/删除审批' },
  { id: 'sync', label: '默契', tip: '默契模式：有上下文线索直接执行，强歧义才发问' },
  { id: 'director', label: '导演', tip: '导演模式：结构改动或关键参数模糊优先核查' },
]

export default function FlowHeaderBar() {
  const navigate = useNavigate()
  const { projectId, projectName, materials, credits, renameProject } = useCanvasVaultStore()
  const { saving, sseConnected, version, createSnapshot, autoLayout } = useCanvasGraphStore()
  const { autonomyMode, setAutonomyMode, debugOpen, toggleDebugOpen } = useCanvasFlowStore()
  const {
    vaultDrawerOpen,
    toggleVaultDrawer,
    historyDrawerOpen,
    toggleHistoryDrawer,
    timelineOpen,
    toggleTimeline,
    openWebcamCapture,
  } = useCanvasUiStore()

  const [editingTitle, setEditingTitle] = useState(false)
  const [titleDraft, setTitleDraft] = useState('')
  const [moreOpen, setMoreOpen] = useState(false)
  const moreRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!moreOpen) return
    const onDown = (e: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) {
        setMoreOpen(false)
      }
    }
    window.addEventListener('mousedown', onDown)
    return () => window.removeEventListener('mousedown', onDown)
  }, [moreOpen])

  const commitTitle = () => {
    setEditingTitle(false)
    if (titleDraft.trim() && titleDraft.trim() !== projectName) {
      void renameProject(titleDraft.trim())
    }
  }

  const assetCount = materials.filter((m) => m.nodeType !== 'GROUP' && m.nodeType !== 'SEQUENCE').length

  return (
    <header className="fc-header">
      <div className="fc-hdr-left">
        <button
          type="button"
          className="fc-back-btn"
          title="返回项目工坊"
          aria-label="返回项目工坊"
          onClick={() => navigate('/workshop')}
        >
          <ArrowLeft size={16} />
        </button>

        <div className="fc-brand-lockup">
          <svg width="24" height="24" viewBox="0 0 32 32" aria-hidden="true">
            <circle cx="16" cy="16" r="14.5" fill="#ffffff" />
            <rect x="12.2" y="10" width="3" height="7.6" rx="1.5" fill="#060606" transform="rotate(-14 13.7 13.8)" />
            <rect x="18.6" y="8.8" width="3" height="7.6" rx="1.5" fill="#060606" transform="rotate(-14 20.1 12.6)" />
          </svg>
          <span className="fc-brand-wordmark">flow</span>
          <span className="fc-brand-divider" aria-hidden="true" />

          {editingTitle ? (
            <input
              className="fc-project-title-input"
              value={titleDraft}
              autoFocus
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={commitTitle}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitTitle()
                if (e.key === 'Escape') setEditingTitle(false)
              }}
            />
          ) : (
            <button
              type="button"
              className="fc-project-title-btn"
              title="点击重命名项目"
              onClick={() => {
                setTitleDraft(projectName)
                setEditingTitle(true)
              }}
            >
              {projectName || '未命名项目'}
            </button>
          )}
        </div>

        <span
          className={`fc-save-dot tabular ${sseConnected ? 'is-live' : ''}`}
          title={sseConnected ? `实时通道已连接 · 版本 v${version}` : '实时通道重连中'}
        >
          {saving ? '保存中…' : `v${version}`}
        </span>
      </div>

      <div className="fc-hdr-right">
        {/* 自主模式切换（OK / 默契 / 导演） */}
        <div className="fc-mode-seg" role="group" aria-label="Flow 自主模式">
          {AUTONOMY_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              className={autonomyMode === m.id ? 'is-active' : ''}
              title={m.tip}
              onClick={() => setAutonomyMode(m.id)}
            >
              {m.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          className={`fc-hdr-pill ${vaultDrawerOpen ? 'is-active' : ''}`}
          onClick={toggleVaultDrawer}
          title="展开项目正式素材保险箱 (Tab)"
        >
          <FolderOpen size={14} />
          <span>素材</span>
          <span className="fc-badge">{assetCount}</span>
        </button>

        <button
          type="button"
          className={`fc-hdr-pill ${timelineOpen ? 'is-active' : ''}`}
          onClick={toggleTimeline}
          title="展开多轨时间轴剪辑抽屉"
        >
          <Film size={14} />
          <span>剪辑台</span>
        </button>

        <button
          type="button"
          className={`fc-hdr-pill ${historyDrawerOpen ? 'is-active' : ''}`}
          onClick={toggleHistoryDrawer}
          title="查看画布版本快照历史"
        >
          <History size={14} />
          <span>版本</span>
        </button>

        {credits != null && (
          <span className="fc-credit-pill tabular" title="剩余算力积分">
            <Sparkles size={13} />
            {credits.toLocaleString()}
          </span>
        )}

        <div className="fc-more-wrap" ref={moreRef}>
          <button
            type="button"
            className="fc-back-btn"
            title="更多操作"
            aria-label="更多操作"
            onClick={() => setMoreOpen((v) => !v)}
          >
            <MoreHorizontal size={16} />
          </button>

          {moreOpen && (
            <div className="fc-more-menu">
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false)
                  void createSnapshot('手动保存快照', 'MANUAL')
                }}
              >
                <span>保存当前版本快照</span>
                <History size={13} />
              </button>
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false)
                  autoLayout()
                }}
              >
                <span>一键整理画布排版</span>
                <Sparkles size={13} />
              </button>
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false)
                  openWebcamCapture(null)
                }}
              >
                <span>摄像头录制动作参考</span>
                <Camera size={13} />
              </button>
              <div className="fc-menu-sep" />
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false)
                  toggleDebugOpen()
                }}
              >
                <span>{debugOpen ? '隐藏语音调试面板' : '显示语音调试面板'}</span>
                <Terminal size={13} />
              </button>
              {projectId != null && (
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false)
                    navigate(`/workshop/${projectId}/legacy`)
                  }}
                >
                  <span>打开旧版 v4 工作台对照</span>
                  <ExternalLink size={13} />
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  )
}
