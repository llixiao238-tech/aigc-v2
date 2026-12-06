import { useMemo, useState } from 'react'
import {
  Box,
  FileText,
  Film,
  Heart,
  MessageSquarePlus,
  Music,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { computeTabMatchedIds, matchesNodeMediaFilters, matchesTakeMediaFilters, useWorkspaceStore } from './workspaceStore'
import { isContainerType, type WorkspaceNode, type WorkspaceTake } from './types'
import ResourceContextMenu, { type ResourceContextMenuState } from './ResourceContextMenu'

interface GridEntry {
  key: string
  node: WorkspaceNode
  take?: WorkspaceTake
  isFav: boolean
}

/**
 * 宫格展廊视图（方格 / 瀑布流切换已收归顶层栏，右下角悬浮缩放胶囊）
 */
export default function GridView() {
  const {
    nodes,
    scopeTab,
    pinnedTabs,
    searchQuery,
    mediaFilters,
    gridLayoutMode,
    gridScale,
    selectedIds,
    setGridScale,
    toggleSelectId,
    openPreview,
    setFavoriteTake,
    addNodesToChat,
    addNodesToTimeline,
  } = useWorkspaceStore()

  const [resourceMenu, setResourceMenu] = useState<ResourceContextMenuState | null>(null)

  const entries = useMemo<GridEntry[]>(() => {
    const tabMatched = computeTabMatchedIds(nodes, scopeTab, pinnedTabs)
    const q = searchQuery.trim().toLowerCase()
    const out: GridEntry[] = []
    for (const node of nodes) {
      if (isContainerType(node.nodeType)) continue
      if (tabMatched && !tabMatched.has(node.id)) continue
      if (q && !`${node.title} ${node.description || ''}`.toLowerCase().includes(q)) continue

      if (node.nodeType === 'ASSET') {
        for (const take of node.takes) {
          if (!matchesTakeMediaFilters(take, mediaFilters)) continue
          const isFav = node.favoriteTakeId === take.id
          out.push({ key: `${node.id}-${take.id}`, node, take, isFav })
        }
      } else {
        if (!matchesNodeMediaFilters(node, mediaFilters)) continue
        out.push({ key: `node-${node.id}`, node, isFav: false })
      }
    }
    return out
  }, [nodes, scopeTab, pinnedTabs, searchQuery, mediaFilters])

  const minCardWidth = Math.round(220 * gridScale)
  const masonryCols = Math.max(2, Math.min(6, Math.round(4 / gridScale)))

  return (
    <div className="fws-main-view">
      <div className="fws-grid-scroll">
        {entries.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '72px 20px', color: 'var(--ws-text-3)' }}>
            暂无可展示的媒体或文档卡片（空白占位分镜在宫格视图中自动隐藏）。
          </div>
        ) : (
          <div
            className={gridLayoutMode === 'square' ? 'fws-grid-square' : 'fws-grid-masonry'}
            style={
              gridLayoutMode === 'square'
                ? { gridTemplateColumns: `repeat(auto-fill, minmax(${minCardWidth}px, 1fr))` }
                : { columnCount: masonryCols }
            }
          >
            {entries.map((item) => {
              const selected = selectedIds.includes(item.node.id)
              return (
                <div
                  key={item.key}
                  className={`fws-grid-card ${selected ? 'is-selected' : ''}`}
                  onClick={(e) => {
                    toggleSelectId(item.node.id, e.metaKey || e.ctrlKey)
                    openPreview(item.node.id, item.take?.id)
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault()
                    setResourceMenu({ x: e.clientX, y: e.clientY, node: item.node, take: item.take })
                  }}
                >
                  <div className={`fws-grid-media ${gridLayoutMode === 'square' ? 'is-square' : ''}`}>
                    {item.take ? (
                      item.take.kind === 'VIDEO' ? (
                        <video src={item.take.url} muted playsInline preload="metadata" style={{ minHeight: 132 }} />
                      ) : item.take.kind === 'AUDIO' || item.take.kind === 'MUSIC' ? (
                        <div style={{ height: 132, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6, color: 'var(--ws-accent)' }}>
                          <Music size={26} />
                          <span style={{ fontSize: 11.5 }}>{item.take.name}</span>
                        </div>
                      ) : (
                        <img src={item.take.url} alt={item.take.name} decoding="sync" />
                      )
                    ) : item.node.nodeType === 'DOCUMENT' ? (
                      <div style={{ padding: 14, minHeight: 132, display: 'flex', flexDirection: 'column', gap: 6 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--ws-text-1)', fontWeight: 600 }}>
                          <FileText size={14} style={{ color: 'var(--ws-accent)' }} /> {item.node.title}
                        </div>
                        <div style={{ fontSize: 11.5, color: 'var(--ws-text-2)', lineHeight: 1.55, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 5, WebkitBoxOrient: 'vertical' }}>
                          {String(item.node.content?.markdown || item.node.description || '空白文档')}
                        </div>
                      </div>
                    ) : item.node.nodeType === 'SCENE_3D' ? (
                      <div style={{ height: 132, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6, color: 'var(--ws-sky)' }}>
                        <Box size={28} />
                        <span style={{ fontSize: 12 }}>3D 导演台场景</span>
                      </div>
                    ) : (
                      <div style={{ height: 132, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6, color: 'var(--ws-accent)' }}>
                        <Film size={28} />
                        <span style={{ fontSize: 12 }}>剪辑时间轴工程</span>
                      </div>
                    )}

                    <div className="fws-grid-hover-bar">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span className="fws-badge fws-mono" style={{ background: 'rgba(10,11,13,0.72)', color: '#eef1f5', borderColor: 'rgba(255,255,255,0.12)' }}>
                          {item.take ? item.take.kind : item.node.nodeType}
                        </span>
                        {item.take && (
                          <button
                            className={`fws-take-heart ${item.isFav ? 'is-fav' : ''}`}
                            style={{ position: 'static' }}
                            onClick={(e) => {
                              e.stopPropagation()
                              void setFavoriteTake(item.node.id, item.take!.id)
                            }}
                            title="标星定稿"
                          >
                            <Heart size={10.5} fill={item.isFav ? 'currentColor' : 'none'} />
                          </button>
                        )}
                      </div>

                      <div style={{ display: 'flex', gap: 5, justifyContent: 'flex-end' }}>
                        <button
                          className="fws-pill"
                          style={{ background: 'rgba(10,11,13,0.76)', color: '#eef1f5', borderColor: 'rgba(255,255,255,0.14)' }}
                          onClick={(e) => {
                            e.stopPropagation()
                            addNodesToChat([item.node.id])
                          }}
                        >
                          <MessageSquarePlus size={11} /> 对话
                        </button>
                        {item.take && (
                          <button
                            className="fws-pill"
                            style={{ background: 'rgba(10,11,13,0.76)', color: '#eef1f5', borderColor: 'rgba(255,255,255,0.14)' }}
                            onClick={(e) => {
                              e.stopPropagation()
                              void addNodesToTimeline([item.node.id])
                            }}
                          >
                            <Film size={11} /> 剪辑
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="fws-grid-footer">
                    <span style={{ fontWeight: 500, fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {item.node.title}
                    </span>
                    {item.take && (
                      <span className="fws-mono" style={{ fontSize: 10.5, color: 'var(--ws-text-3)', flexShrink: 0 }}>
                        {item.take.name}
                      </span>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* 右下角视图大小调整悬浮胶囊 */}
      <div className="fws-grid-zoom-hud">
        <button className="fws-btn is-sm is-square" onClick={() => setGridScale(gridScale - 0.15)} title="缩小卡片">
          <ZoomOut size={13.5} />
        </button>
        <span className="fws-mono" style={{ fontSize: 11.5, color: 'var(--ws-text-2)', minWidth: 38, textAlign: 'center' }}>
          {Math.round(gridScale * 100)}%
        </span>
        <button className="fws-btn is-sm is-square" onClick={() => setGridScale(gridScale + 0.15)} title="放大卡片">
          <ZoomIn size={13.5} />
        </button>
      </div>

      {/* 资源右键二级菜单 */}
      <ResourceContextMenu menu={resourceMenu} onClose={() => setResourceMenu(null)} />
    </div>
  )
}
