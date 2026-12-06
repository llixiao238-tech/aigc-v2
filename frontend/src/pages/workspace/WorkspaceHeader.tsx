import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'motion/react'
import {
  ArrowLeft,
  Clapperboard,
  Film,
  LayoutGrid,
  List,
  Map as CanvasIcon,
  MessageSquare,
  Moon,
  Sun,
} from 'lucide-react'
import { getStoredTheme, setTheme, type ThemeMode } from '../../lib/theme'
import { useWorkspaceStore } from './workspaceStore'
import type { ViewMode } from './types'

const SPRING_SNAPPY = { type: 'spring', stiffness: 460, damping: 36, mass: 0.8 } as const

/**
 * 统一工作台顶栏 (48px Studio Chrome):
 * - 左区：返回 + 品牌标识 + 项目名行内重命名 + 保存状态胶囊
 * - 中区（严格居中）：列表 | 宫格 | 画布 三选一互斥切换（Motion v12 弹簧滑块）
 * - 右区：⌘K 快捷检索 + 剪辑台开关 + Agent 对话开关 + 深浅色切换
 */
export default function WorkspaceHeader() {
  const navigate = useNavigate()
  const {
    project,
    saveStatus,
    viewMode,
    timelineOpen,
    chatOpen,
    chatRefs,
    setViewMode,
    toggleTimeline,
    toggleChat,
    renameProject,
  } = useWorkspaceStore()

  const [editingTitle, setEditingTitle] = useState(false)
  const [titleDraft, setTitleDraft] = useState('')
  const [theme, setThemeState] = useState<ThemeMode>(getStoredTheme)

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

  const handleToggleTheme = () => {
    const next: ThemeMode = theme === 'dark' ? 'light' : 'dark'
    setThemeState(next)
    setTheme(next)
  }

  const views: Array<{ key: ViewMode; label: string; icon: React.ReactNode }> = [
    { key: 'list', label: '列表', icon: <List size={14} strokeWidth={1.75} /> },
    { key: 'grid', label: '宫格', icon: <LayoutGrid size={14} strokeWidth={1.75} /> },
    { key: 'canvas', label: '画布', icon: <CanvasIcon size={14} strokeWidth={1.75} /> },
  ]

  return (
    <header className="fws-header">
      {/* 左区：返回 + 品牌点 + 项目名 + 实时同步胶囊 */}
      <div className="fws-header-left">
        <button
          className="fws-btn is-sm"
          onClick={() => navigate('/workshop')}
          title="返回项目列表"
        >
          <ArrowLeft size={14} strokeWidth={1.75} />
          <span>项目</span>
        </button>

        <span style={{ color: 'var(--ws-border-strong)', fontSize: 12 }}>/</span>

        <span className="fws-brand-mark" aria-hidden="true">
          <Clapperboard size={12} strokeWidth={2} />
        </span>

        {editingTitle ? (
          <input
            className="fws-title-input"
            value={titleDraft}
            autoFocus
            onChange={(e) => setTitleDraft(e.target.value)}
            onBlur={commitRename}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void commitRename()
              if (e.key === 'Escape') setEditingTitle(false)
            }}
          />
        ) : (
          <button
            className="fws-project-title-btn"
            onClick={startRename}
            title="点击重命名项目"
          >
            {project?.name || '未命名项目'}
          </button>
        )}

        <span
          className="fws-save-pill"
          title={
            saveStatus === 'saved'
              ? '所有更改已自动同步'
              : saveStatus === 'saving'
                ? '正在保存...'
                : '同步失败，请稍后重试'
          }
        >
          <span className={`fws-save-dot ${saveStatus}`} />
          <span>{saveStatus === 'saved' ? '已同步' : saveStatus === 'saving' ? '保存中' : '未同步'}</span>
        </span>
      </div>

      {/* 中区：纯粹三选一互斥主视图切换（弹簧滑块） */}
      <div className="fws-header-center">
        <div className="fws-segmented" role="tablist" aria-label="主视图模式">
          {views.map((v) => {
            const active = viewMode === v.key
            return (
              <button
                key={v.key}
                role="tab"
                aria-selected={active}
                className={`fws-segmented-btn ${active ? 'is-active' : ''}`}
                onClick={() => setViewMode(v.key)}
              >
                {active && (
                  <motion.span
                    layoutId="fws-view-indicator"
                    className="fws-segmented-indicator"
                    transition={SPRING_SNAPPY}
                  />
                )}
                {v.icon}
                <span>{v.label}</span>
              </button>
            )
          })}
        </div>
      </div>

      {/* 右区：剪辑台开关 + 对话栏开关 + 主题切换 */}
      <div className="fws-header-right">
        <button
          className={`fws-btn is-sm ${timelineOpen ? 'is-active' : ''}`}
          onClick={() => toggleTimeline()}
          title="展开/收起底部多轨剪辑台（含导出）"
        >
          {timelineOpen && <span className="fws-active-dot" />}
          <Film size={14} strokeWidth={1.75} />
          <span>剪辑</span>
        </button>

        <button
          className={`fws-btn is-sm ${chatOpen ? 'is-active' : ''}`}
          onClick={() => toggleChat()}
          title="展开/收起右侧 Agent 对话栏"
        >
          {chatOpen && <span className="fws-active-dot" />}
          <MessageSquare size={14} strokeWidth={1.75} />
          <span>对话</span>
          {chatRefs.length > 0 && (
            <span className="fws-kbd" style={{ color: 'var(--ws-accent)', borderColor: 'var(--ws-accent-border)' }}>
              {chatRefs.length}
            </span>
          )}
        </button>

        <button
          className="fws-btn is-sm is-square"
          onClick={handleToggleTheme}
          title={theme === 'dark' ? '切换浅色模式' : '切换深色模式'}
        >
          {theme === 'dark' ? <Sun size={14} strokeWidth={1.75} /> : <Moon size={14} strokeWidth={1.75} />}
        </button>
      </div>
    </header>
  )
}
