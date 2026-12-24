import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useCanvasUiStore } from '../stores/canvasUiStore'
import { useCanvasVaultStore } from '../stores/canvasVaultStore'
import {
  SculptCreditGemIcon,
  SculptBackIcon,
  SculptTimelineIcon,
  SculptVaultIcon,
} from './FlowSculptIcons'

/**
 * 极简零噪浮顶栏：
 * - 左右两座独立黑曜石磨砂浮岛，中央完全敞开归还给无限画布
 * - 左岛：返回画布集 + 3D 珍珠白 flow 雕塑球 + 就地点击命名画布标题
 * - 右岛：素材（雕塑图标 + 纯数字）| 剪辑台 | 静默算力余额
 */
export default function FlowHeaderBar() {
  const navigate = useNavigate()
  const { projectName, materials, credits, renameProject } = useCanvasVaultStore()
  const { vaultDrawerOpen, toggleVaultDrawer, timelineOpen, toggleTimeline } = useCanvasUiStore()

  const [editingTitle, setEditingTitle] = useState(false)
  const [titleDraft, setTitleDraft] = useState('')

  const commitTitle = () => {
    setEditingTitle(false)
    const clean = titleDraft.trim()
    if (clean && clean !== projectName) {
      void renameProject(clean)
    }
  }

  const assetCount = materials.filter((m) => m.nodeType !== 'GROUP' && m.nodeType !== 'SEQUENCE').length

  return (
    <header className="fc-header">
      {/* 左上角无胶囊极简导航：返回按钮 + 画布名称（悬停微发光） */}
      <div className="fc-hdr-left">
        <div className="fc-hdr-bare-left">
          <button
            type="button"
            className="fc-hdr-bare-back"
            title="画布集"
            aria-label="返回画布集"
            onClick={() => navigate('/workshop')}
          >
            <SculptBackIcon size={17} />
          </button>

          {editingTitle ? (
            <input
              className="fc-project-title-input"
              value={titleDraft}
              autoFocus
              maxLength={48}
              placeholder="未命名画布"
              onFocus={(e) => e.currentTarget.select()}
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
              className="fc-hdr-bare-title"
              title="点击命名画布"
              aria-label="点击命名画布"
              onClick={() => {
                setTitleDraft(projectName || '')
                setEditingTitle(true)
              }}
            >
              {projectName || '未命名画布'}
            </button>
          )}
        </div>
      </div>

      {/* 右浮岛：素材 · 剪辑台 · 算力 */}
      <div className="fc-hdr-right">
        <div className="fc-hdr-island is-tools">
          <button
            type="button"
            className={`fc-hdr-pill ${vaultDrawerOpen ? 'is-active' : ''}`}
            onClick={toggleVaultDrawer}
            title="素材 (Tab)"
            aria-expanded={vaultDrawerOpen}
          >
            <SculptVaultIcon size={15} active={vaultDrawerOpen} />
            <span>素材</span>
            {assetCount > 0 && <span className="fc-badge tabular">{assetCount}</span>}
          </button>

          <button
            type="button"
            className={`fc-hdr-pill ${timelineOpen ? 'is-active' : ''}`}
            onClick={toggleTimeline}
            title="剪辑台"
            aria-expanded={timelineOpen}
          >
            <SculptTimelineIcon size={15} active={timelineOpen} />
            <span>剪辑台</span>
          </button>

          {credits != null && (
            <>
              <span className="fc-hdr-sep" aria-hidden="true" />
              <span className="fc-credit-pill tabular" title="可用算力">
                <SculptCreditGemIcon size={13} />
                <span>{credits.toLocaleString()}</span>
              </span>
            </>
          )}
        </div>
      </div>
    </header>
  )
}
