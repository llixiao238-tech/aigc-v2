import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useShallow } from 'zustand/react/shallow'
import { useCanvasUiStore } from '../stores/canvasUiStore'
import { useCanvasVaultStore } from '../stores/canvasVaultStore'
import {
  SculptCheckIcon,
  SculptChevronIcon,
  SculptCreditGemIcon,
  SculptBackIcon,
  SculptPlusIcon,
  SculptTimelineIcon,
  SculptVaultIcon,
} from './FlowSculptIcons'

/**
 * 极简零噪浮顶栏：
 * - 左右两座独立黑曜石磨砂浮岛，中央完全敞开归还给无限画布
 * - 左岛：返回画布集（或所属项目文件夹） + 面包屑 / 就地点击命名画布 + 同项目画布快切
 * - 右岛：素材（雕塑图标 + 纯数字）| 剪辑台 | 静默算力余额
 */
export default function FlowHeaderBar() {
  const navigate = useNavigate()
  const {
    projectId,
    projectName,
    folderId,
    folderName,
    siblingCanvases,
    assetCount,
    credits,
    renameProject,
    refreshSiblingCanvases,
    createSiblingCanvas,
  } = useCanvasVaultStore(
    useShallow((s) => ({
      projectId: s.projectId,
      projectName: s.projectName,
      folderId: s.folderId,
      folderName: s.folderName,
      siblingCanvases: s.siblingCanvases,
      assetCount: s.materials.filter((m) => m.nodeType !== 'GROUP' && m.nodeType !== 'SEQUENCE').length,
      credits: s.credits,
      renameProject: s.renameProject,
      refreshSiblingCanvases: s.refreshSiblingCanvases,
      createSiblingCanvas: s.createSiblingCanvas,
    })),
  )
  const { vaultDrawerOpen, toggleVaultDrawer, timelineOpen, toggleTimeline } = useCanvasUiStore(
    useShallow((s) => ({
      vaultDrawerOpen: s.vaultDrawerOpen,
      toggleVaultDrawer: s.toggleVaultDrawer,
      timelineOpen: s.timelineOpen,
      toggleTimeline: s.toggleTimeline,
    })),
  )

  const [editingTitle, setEditingTitle] = useState(false)
  const [titleDraft, setTitleDraft] = useState('')
  const [switcherOpen, setSwitcherOpen] = useState(false)
  const [creatingSibling, setCreatingSibling] = useState(false)
  const switcherRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!switcherOpen) return
    const onPointerDown = (e: MouseEvent) => {
      if (switcherRef.current && !switcherRef.current.contains(e.target as Node)) {
        setSwitcherOpen(false)
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSwitcherOpen(false)
    }
    window.addEventListener('mousedown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('mousedown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [switcherOpen])

  const commitTitle = () => {
    setEditingTitle(false)
    const clean = titleDraft.trim()
    if (clean && clean !== projectName) {
      void renameProject(clean)
    }
  }

  const backTarget = folderId != null ? `/workshop?folder=${folderId}` : '/workshop'

  return (
    <header className="fc-header">
      {/* 左上角无胶囊极简导航：返回按钮 + [项目名 /] 画布名称 + 同项目秒切 */}
      <div className="fc-hdr-left">
        <div className="fc-hdr-bare-left" ref={switcherRef}>
          <button
            type="button"
            className="fc-hdr-bare-back"
            title={folderId != null ? `返回项目「${folderName || '项目'}」` : '画布集'}
            aria-label={folderId != null ? '返回所属项目' : '返回画布集'}
            onClick={() => navigate(backTarget)}
          >
            <SculptBackIcon size={17} />
          </button>

          {folderId != null && (
            <>
              <button
                type="button"
                className="fc-hdr-bare-folder"
                title={`进入项目「${folderName || '项目'}」`}
                onClick={() => navigate(backTarget)}
              >
                {folderName || '项目'}
              </button>
              <span className="fc-hdr-bare-slash" aria-hidden="true">/</span>
            </>
          )}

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
                setSwitcherOpen(false)
                setTitleDraft(projectName || '')
                setEditingTitle(true)
              }}
            >
              {projectName || '未命名画布'}
            </button>
          )}

          {folderId != null && !editingTitle && (
            <div className="fc-hdr-switch-wrap">
              <button
                type="button"
                className={`fc-hdr-switch-btn ${switcherOpen ? 'is-open' : ''}`}
                title="切换同项目画布"
                aria-label="切换同项目画布"
                aria-expanded={switcherOpen}
                aria-haspopup="menu"
                onClick={() => {
                  const next = !switcherOpen
                  setSwitcherOpen(next)
                  if (next) void refreshSiblingCanvases()
                }}
              >
                <SculptChevronIcon size={13} dir={switcherOpen ? 'up' : 'down'} />
              </button>

              {switcherOpen && (
                <div className="fc-hdr-switch-menu" role="menu" aria-label="项目内画布列表">
                  <div className="fc-hdr-switch-head">
                    <span>{folderName || '项目'}</span>
                    <span className="tabular">{siblingCanvases.length}</span>
                  </div>
                  <div className="fc-hdr-switch-list">
                    {siblingCanvases.map((c) => {
                      const active = c.id === projectId
                      return (
                        <button
                          key={c.id}
                          type="button"
                          role="menuitem"
                          className={`fc-hdr-switch-item ${active ? 'is-active' : ''}`}
                          onClick={() => {
                            setSwitcherOpen(false)
                            if (!active) navigate(`/workshop/${c.id}`)
                          }}
                        >
                          <span className="fc-hdr-switch-name">{c.name}</span>
                          {active && <SculptCheckIcon size={13} />}
                        </button>
                      )
                    })}
                  </div>
                  <div className="fc-hdr-switch-sep" />
                  <button
                    type="button"
                    role="menuitem"
                    className="fc-hdr-switch-item is-create"
                    disabled={creatingSibling}
                    onClick={async () => {
                      if (creatingSibling) return
                      setCreatingSibling(true)
                      try {
                        const newId = await createSiblingCanvas()
                        setSwitcherOpen(false)
                        if (newId != null) navigate(`/workshop/${newId}`)
                      } finally {
                        setCreatingSibling(false)
                      }
                    }}
                  >
                    <SculptPlusIcon size={13} />
                    <span>{creatingSibling ? '创建中…' : '新建同项目画布'}</span>
                  </button>
                </div>
              )}
            </div>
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
            title={folderId != null ? `项目共享素材 · ${folderName || '项目'} (Tab)` : '素材 (Tab)'}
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
            title="剪辑台（当前画布）"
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
