/* ============================ 画布图层面板 ============================ */
/* 节点树列表：按渲染层级倒序（顶层在上）、分组子节点缩进、搜索过滤、
   显隐/锁定切换、点击选中、双击定位、置顶/置底 */

import { useMemo, useState } from 'react'
import { X, Search, Eye, EyeOff, Lock, Unlock, ArrowUpToLine, ArrowDownToLine, Boxes, Image as ImageIcon, Type as TypeIcon, Video as VideoIcon, Music2 } from 'lucide-react'

import { CANVAS_THEME } from './canvasTheme'
import type { CanvasNodeData } from './canvasTypes'
import { sortNodesForRender } from './canvasUtils'

const TYPE_ICONS = {
  image: ImageIcon,
  text: TypeIcon,
  video: VideoIcon,
  audio: Music2,
  group: Boxes,
} as const

export type LayersRow = {
  node: CanvasNodeData
  depth: number
}

type CanvasLayersPanelProps = {
  nodes: CanvasNodeData[]
  selectedNodeIds: Set<string>
  onSelect: (nodeId: string, additive: boolean) => void
  onFocus: (nodeId: string) => void
  onToggleHidden: (nodeId: string) => void
  onToggleLocked: (nodeId: string) => void
  onReorder: (nodeId: string, direction: 'front' | 'back') => void
  onClose: () => void
}

export function CanvasLayersPanel({ nodes, selectedNodeIds, onSelect, onFocus, onToggleHidden, onToggleLocked, onReorder, onClose }: CanvasLayersPanelProps) {
  const [keyword, setKeyword] = useState('')

  /* 行序：渲染顺序倒序（最上层排最前），分组子节点跟随其后缩进 */
  const rows = useMemo<LayersRow[]>(() => {
    const ordered = sortNodesForRender(nodes)
    const result: LayersRow[] = []
    const walk = (list: CanvasNodeData[], depth: number) => {
      for (const node of list) {
        result.push({ node, depth })
        if (node.type === 'group') {
          walk(nodes.filter((child) => child.metadata?.groupId === node.id), depth + 1)
        }
      }
    }
    walk(ordered.filter((node) => !node.metadata?.groupId || !nodes.some((g) => g.id === node.metadata?.groupId && g.type === 'group')), 0)
    return result.reverse()
  }, [nodes])

  const filtered = useMemo(() => {
    const kw = keyword.trim().toLowerCase()
    if (!kw) return rows
    return rows.filter((row) => row.node.title?.toLowerCase().includes(kw) || row.node.type.includes(kw))
  }, [keyword, rows])

  return (
    <div
      data-canvas-no-zoom
      style={{
        position: 'absolute',
        top: 68,
        right: 12,
        zIndex: 70,
        display: 'flex',
        flexDirection: 'column',
        width: 264,
        maxHeight: 'calc(100% - 180px)',
        borderRadius: 14,
        border: `1px solid ${CANVAS_THEME.toolbar.border}`,
        background: CANVAS_THEME.toolbar.panel,
        backdropFilter: 'blur(10px)',
        boxShadow: '0 8px 28px rgba(0,0,0,.30)',
      }}
    >
      {/* 头部 */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '10px 10px 6px' }}>
        <span style={{ fontSize: 12, fontWeight: 600, color: CANVAS_THEME.node.text, flex: 1 }}>图层</span>
        <span style={{ fontSize: 11, color: CANVAS_THEME.node.faint }}>{nodes.length}</span>
        <button
          type="button"
          title="关闭"
          style={{ border: 'none', background: 'transparent', color: CANVAS_THEME.node.muted, cursor: 'pointer', display: 'flex', padding: 2 }}
          onClick={onClose}
        >
          <X size={14} />
        </button>
      </div>

      {/* 搜索 */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, margin: '0 10px 8px', padding: '4px 8px', borderRadius: 8, background: CANVAS_THEME.toolbar.itemHover }}>
        <Search size={12} style={{ color: CANVAS_THEME.node.faint, flexShrink: 0 }} />
        <input
          value={keyword}
          placeholder="搜索节点…"
          style={{ flex: 1, minWidth: 0, border: 'none', background: 'transparent', color: CANVAS_THEME.node.text, fontSize: 12, outline: 'none' }}
          onChange={(event) => setKeyword(event.target.value)}
        />
        {keyword && (
          <button type="button" style={{ border: 'none', background: 'transparent', color: CANVAS_THEME.node.faint, cursor: 'pointer', display: 'flex', padding: 0 }} onClick={() => setKeyword('')}>
            <X size={12} />
          </button>
        )}
      </div>

      {/* 列表 */}
      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '0 6px 6px' }}>
        {filtered.length === 0 && (
          <div style={{ padding: '20px 0', textAlign: 'center', fontSize: 12, color: CANVAS_THEME.node.faint }}>暂无节点</div>
        )}
        {filtered.map(({ node, depth }) => {
          const Icon = TYPE_ICONS[node.type] ?? ImageIcon
          const selected = selectedNodeIds.has(node.id)
          return (
            <div
              key={node.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 4,
                paddingLeft: 6 + depth * 16,
                paddingRight: 4,
                height: 32,
                borderRadius: 8,
                background: selected ? CANVAS_THEME.toolbar.activeBg : 'transparent',
                opacity: node.hidden ? 0.45 : 1,
              }}
              onClick={(event) => onSelect(node.id, event.shiftKey || event.metaKey || event.ctrlKey)}
              onDoubleClick={() => onFocus(node.id)}
            >
              <Icon size={13} style={{ flexShrink: 0, color: node.type === 'group' ? 'rgba(139,92,246,0.9)' : CANVAS_THEME.node.muted }} />
              <span
                style={{
                  flex: 1,
                  minWidth: 0,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  fontSize: 12,
                  color: selected ? CANVAS_THEME.toolbar.activeText : CANVAS_THEME.node.text,
                  cursor: 'pointer',
                }}
                title={`${node.title}（双击定位）`}
              >
                {node.title || '未命名'}
              </span>
              <button
                type="button"
                title={node.locked ? '解锁' : '锁定'}
                style={rowActionBtn(!! node.locked)}
                onClick={(event) => {
                  event.stopPropagation()
                  onToggleLocked(node.id)
                }}
              >
                {node.locked ? <Lock size={12} /> : <Unlock size={12} />}
              </button>
              <button
                type="button"
                title={node.hidden ? '显示' : '隐藏'}
                style={rowActionBtn(Boolean(node.hidden))}
                onClick={(event) => {
                  event.stopPropagation()
                  onToggleHidden(node.id)
                }}
              >
                {node.hidden ? <EyeOff size={12} /> : <Eye size={12} />}
              </button>
            </div>
          )
        })}
      </div>

      {/* 底部：层级操作（作用于选中节点） */}
      <div
        style={{
          display: 'flex',
          gap: 4,
          padding: '8px 10px',
          borderTop: `1px solid ${CANVAS_THEME.toolbar.border}`,
          alignItems: 'center',
        }}
      >
        <button
          type="button"
          title="选中节点置顶"
          disabled={!selectedNodeIds.size}
          style={footerBtn(true)}
          onClick={() => selectedNodeIds.forEach((id) => onReorder(id, 'front'))}
        >
          <ArrowUpToLine size={13} />
        </button>
        <button
          type="button"
          title="选中节点置底"
          disabled={!selectedNodeIds.size}
          style={footerBtn(true)}
          onClick={() => selectedNodeIds.forEach((id) => onReorder(id, 'back'))}
        >
          <ArrowDownToLine size={13} />
        </button>
        <span style={{ flex: 1 }} />
        <span style={{ fontSize: 10.5, color: CANVAS_THEME.node.faint }}>双击行可定位</span>
      </div>
    </div>
  )
}

function rowActionBtn(active: boolean): React.CSSProperties {
  return {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: 22,
    height: 22,
    flexShrink: 0,
    border: 'none',
    borderRadius: 6,
    background: 'transparent',
    color: active ? 'rgba(139,92,246,0.95)' : CANVAS_THEME.node.faint,
    cursor: 'pointer',
  }
}

function footerBtn(iconOnly: boolean): React.CSSProperties {
  return {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: 28,
    height: 26,
    border: 'none',
    borderRadius: 7,
    background: 'transparent',
    color: CANVAS_THEME.node.muted,
    cursor: 'pointer',
  }
}
