import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { useWorkspaceStore } from './workspaceStore'
import { useWorkflowStore } from './workflowStore'

/**
 * 新版工作台顶栏 (52px 暖纸白哑光)：
 * - 左侧：返回项目列表 + 薄荷青小球标识 + 项目名（点击行内重命名），无同步状态胶囊
 * - 中间：「对话 | 画布」实心图标分段切换器（支持 Tab 快捷键）
 * - 右侧：剪辑台开关（莓果粉色点）+ 实时积分余额，无演示按钮与主题切换
 */
export default function WorkspaceHeader() {
  const navigate = useNavigate()
  const { project, timelineOpen, toggleTimeline, renameProject } = useWorkspaceStore()
  const { topMode, setTopMode, credits } = useWorkflowStore()

  const [editingTitle, setEditingTitle] = useState(false)
  const [titleDraft, setTitleDraft] = useState('')

  const startRename = () => {
    setTitleDraft(project?.name || '')
    setEditingTitle(true)
  }

  const commitRename = async () => {
    setEditingTitle(false)
    if (titleDraft.trim() && titleDraft.trim() !== project?.name) {
      await renameProject(titleDraft.trim())
    }
  }

  return (
    <header className="studio-header">
      {/* 左区：返回 + 薄荷青小球 + 可编辑项目名 */}
      <div className="hdr-left">
        <button
          type="button"
          className="pill-btn is-soft hdr-back-btn"
          onClick={() => navigate('/workshop')}
          title="返回项目列表"
        >
          <ArrowLeft size={13.5} strokeWidth={2} />
          <span>项目</span>
        </button>

        <div className="brand-lockup">
          <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden="true" style={{ flexShrink: 0 }}>
            <circle cx="16" cy="16" r="14" fill="#4bb8a9" />
            <rect x="13" y="10" width="2.8" height="7" rx="1.4" fill="#ffffff" transform="rotate(-14 14 13)" />
            <rect x="19" y="9" width="2.8" height="7" rx="1.4" fill="#ffffff" transform="rotate(-14 20 12)" />
          </svg>
          {editingTitle ? (
            <input
              className="brand-name-input"
              value={titleDraft}
              autoFocus
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={() => void commitRename()}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void commitRename()
                if (e.key === 'Escape') setEditingTitle(false)
              }}
            />
          ) : (
            <button
              type="button"
              className="brand-name"
              onClick={startRename}
              title="点击重命名项目"
            >
              {project?.name || '未命名项目'}
            </button>
          )}
        </div>
      </div>

      {/* 中区：对话 | 画布 分段切换器 */}
      <div className="mode-switcher" data-mode={topMode === 'canvas' ? 'workflow' : 'resource'} role="tablist" aria-label="工作模式">
        <div className="mode-thumb" />
        <button
          type="button"
          role="tab"
          aria-selected={topMode === 'dialogue'}
          className={`mode-btn ${topMode === 'dialogue' ? 'is-active' : ''}`}
          onClick={() => setTopMode('dialogue')}
          title="对话 · 与创作助手协作推进"
        >
          <svg className="mode-ico" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
            <path d="M3.2 2.5h9.6a1.7 1.7 0 0 1 1.7 1.7v5.6a1.7 1.7 0 0 1-1.7 1.7H8.1l-2.9 2.4v-2.4H3.2a1.7 1.7 0 0 1-1.7-1.7V4.2a1.7 1.7 0 0 1 1.7-1.7Z" />
          </svg>
          <span>对话</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={topMode === 'canvas'}
          className={`mode-btn ${topMode === 'canvas' ? 'is-active' : ''}`}
          onClick={() => setTopMode('canvas')}
          title="画布 · 精细控制创作流程 (Tab)"
        >
          <svg className="mode-ico" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M6.4 4.3h3.7a2.2 2.2 0 0 1 2.2 2.2V9" fill="none" stroke="currentColor" strokeWidth="1.9" />
            <rect x="1" y="1.6" width="5.4" height="5.4" rx="1.6" fill="currentColor" />
            <rect x="9.6" y="9" width="5.4" height="5.4" rx="1.6" fill="currentColor" />
          </svg>
          <span>画布</span>
          <span className="mode-kbd">Tab</span>
        </button>
      </div>

      {/* 右区：剪辑台 + 积分余额 */}
      <div className="hdr-right">
        <button
          type="button"
          className={`pill-btn ${timelineOpen ? 'is-active-tl' : ''}`}
          onClick={() => toggleTimeline()}
          title="展开/收起底部多轨剪辑台"
        >
          <span style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--c-pink)', flexShrink: 0 }} />
          <span>剪辑台</span>
        </button>
        <div className="credit-pill tabular" title="当前可用积分余额">
          ⚡ <span>{credits != null ? credits.toLocaleString() : '—'}</span>
        </div>
      </div>
    </header>
  )
}
