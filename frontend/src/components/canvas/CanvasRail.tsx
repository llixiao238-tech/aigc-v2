/* ============================ 左侧竖排画布栏（N54/N57/N72） ============================ */
/* 画布管理的唯一入口：点切换 / 悬停「···」重命名/删除 / 底部「＋新建画布」。
   按创建时间倒序固定排列（不拖拽、不置顶）。主画布可改名、不可删。 */

import { useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Film, MoreHorizontal, Pencil, Plus, Trash2 } from 'lucide-react'
import { CANVAS_THEME } from './canvasTheme'

export type RailCanvas = {
  id: string
  title: string
  isMain?: boolean
  /** 创建时间（倒序排序用） */
  createdAt?: string
}

type Props = {
  canvases: RailCanvas[]
  activeId: string
  onSelect: (id: string) => void
  onRename: (id: string, title: string) => void
  onDelete: (canvas: RailCanvas) => void
  onCreate: () => void
  collapsed: boolean
  onToggleCollapse: () => void
}

export default function CanvasRail({ canvases, activeId, onSelect, onRename, onDelete, onCreate, collapsed, onToggleCollapse }: Props) {
  const [menuFor, setMenuFor] = useState<string | null>(null)
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  /* 创建时间倒序（N72：固定排列，无拖拽/置顶） */
  const ordered = useMemo(() => {
    return [...canvases].sort((a, b) => {
      if (a.isMain !== b.isMain) return a.isMain ? -1 : 1
      const ta = a.createdAt ? Date.parse(a.createdAt) : 0
      const tb = b.createdAt ? Date.parse(b.createdAt) : 0
      return tb - ta
    })
  }, [canvases])

  const startRename = (canvas: RailCanvas) => {
    setMenuFor(null)
    setRenamingId(canvas.id)
    setDraft(canvas.title)
    requestAnimationFrame(() => inputRef.current?.select())
  }

  const commitRename = () => {
    if (renamingId) {
      const trimmed = draft.trim()
      if (trimmed) onRename(renamingId, trimmed)
    }
    setRenamingId(null)
  }

  if (collapsed) {
    return (
      <div
        data-canvas-no-zoom
        style={{
          position: 'absolute',
          left: 12,
          top: 64,
          zIndex: 70,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 8,
        }}
      >
        <button
          title="展开画布栏"
          onClick={onToggleCollapse}
          style={{
            width: 34,
            height: 34,
            borderRadius: 10,
            border: `1px solid ${CANVAS_THEME.toolbar.border}`,
            background: CANVAS_THEME.toolbar.panel,
            color: CANVAS_THEME.node.muted,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <ChevronRight size={16} />
        </button>
      </div>
    )
  }

  return (
    <div
      data-canvas-no-zoom
      style={{
        position: 'absolute',
        left: 12,
        top: 64,
        bottom: 88,
        zIndex: 70,
        width: 196,
        display: 'flex',
        flexDirection: 'column',
        borderRadius: 12,
        border: `1px solid ${CANVAS_THEME.toolbar.border}`,
        background: CANVAS_THEME.toolbar.panel,
        overflow: 'hidden',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 10px 6px 12px' }}>
        <span style={{ color: CANVAS_THEME.node.muted, fontSize: 12, letterSpacing: 1 }}>画布</span>
        <button
          title="收起画布栏"
          onClick={onToggleCollapse}
          style={{ background: 'none', border: 'none', color: '#6b6b75', cursor: 'pointer', display: 'flex', padding: 4 }}
        >
          <ChevronLeft size={14} />
        </button>
      </div>

      <div style={{ flex: 1, overflowY: 'auto', padding: '0 6px 6px' }}>
        {ordered.map((canvas) => {
          const isActive = canvas.id === activeId
          return (
            <div
              key={canvas.id}
              style={{
                position: 'relative',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '7px 8px',
                marginBottom: 4,
                borderRadius: 9,
                cursor: 'pointer',
                background: isActive ? 'rgba(139,92,246,0.16)' : 'transparent',
                border: '1px solid ' + (isActive ? 'rgba(139,92,246,0.5)' : 'transparent'),
              }}
              onClick={() => !renamingId && onSelect(canvas.id)}
              onMouseEnter={() => setMenuFor(canvas.id)}
              onMouseLeave={() => {
                setMenuFor((m) => (m === canvas.id ? null : m))
              }}
            >
              <Film size={14} color={isActive ? CANVAS_THEME.toolbar.activeText : '#6b6b75'} style={{ flexShrink: 0 }} />
              {renamingId === canvas.id ? (
                <input
                  ref={inputRef}
                  value={draft}
                  autoFocus
                  onChange={(e) => setDraft(e.target.value)}
                  onBlur={commitRename}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitRename()
                    if (e.key === 'Escape') setRenamingId(null)
                    e.stopPropagation()
                  }}
                  onClick={(e) => e.stopPropagation()}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    background: CANVAS_THEME.node.fill,
                    border: '1px solid rgba(139,92,246,0.5)',
                    borderRadius: 6,
                    color: CANVAS_THEME.node.text,
                    fontSize: 12,
                    padding: '2px 6px',
                    outline: 'none',
                  }}
                />
              ) : (
                <div style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  <span style={{ color: isActive ? CANVAS_THEME.toolbar.activeText : CANVAS_THEME.node.muted, fontSize: 12 }}>{canvas.title || '未命名画布'}</span>
                  {canvas.isMain && <span style={{ color: '#6b6b75', fontSize: 10, marginLeft: 5 }}>主</span>}
                </div>
              )}
              {menuFor === canvas.id && renamingId !== canvas.id && (
                <button
                  title="画布操作"
                  onClick={(e) => {
                    e.stopPropagation()
                    setMenuFor(menuFor === canvas.id ? null : canvas.id)
                  }}
                  style={{ background: 'none', border: 'none', color: '#6b6b75', cursor: 'pointer', display: 'flex', padding: 2, flexShrink: 0 }}
                >
                  <MoreHorizontal size={14} />
                </button>
              )}
              {menuFor === canvas.id && (
                <div
                  style={{
                    position: 'absolute',
                    right: 6,
                    top: '100%',
                    zIndex: 10,
                    minWidth: 116,
                    borderRadius: 9,
                    border: `1px solid ${CANVAS_THEME.toolbar.border}`,
                    background: CANVAS_THEME.node.panel,
                    boxShadow: '0 8px 24px rgba(0,0,0,0.45)',
                    overflow: 'hidden',
                  }}
                  onMouseLeave={() => setMenuFor(null)}
                >
                  <button
                    style={menuItemStyle}
                    onClick={(e) => {
                      e.stopPropagation()
                      startRename(canvas)
                    }}
                  >
                    <Pencil size={13} /> 重命名
                  </button>
                  {!canvas.isMain && (
                    <button
                      style={{ ...menuItemStyle, color: '#f87171' }}
                      onClick={(e) => {
                        e.stopPropagation()
                        setMenuFor(null)
                        onDelete(canvas)
                      }}
                    >
                      <Trash2 size={13} /> 删除画布
                    </button>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>

      <button
        onClick={onCreate}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 6,
          margin: '0 8px 8px',
          padding: '7px 0',
          borderRadius: 9,
          border: `1px dashed ${CANVAS_THEME.toolbar.border}`,
          background: 'transparent',
          color: CANVAS_THEME.node.muted,
          fontSize: 12,
          cursor: 'pointer',
        }}
      >
        <Plus size={13} /> 新建画布
      </button>
    </div>
  )
}

const menuItemStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  width: '100%',
  padding: '8px 12px',
  background: 'none',
  border: 'none',
  color: CANVAS_THEME.node.muted,
  fontSize: 12,
  cursor: 'pointer',
  textAlign: 'left',
}
