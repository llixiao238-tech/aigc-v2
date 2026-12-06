import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  Check,
  ChevronsUpDown,
  FileText,
  Filter,
  FolderPlus,
  Image as ImageIcon,
  LayoutGrid,
  ListOrdered,
  Plus,
  Rows3,
  Search,
  Upload,
  X,
} from 'lucide-react'
import { useWorkspaceStore, type MediaFilterType } from './workspaceStore'
import { isContainerType, type ScopeCategory } from './types'
import { clampFixedMenuPos, getBodyZoom } from './menuPosition'

const MEDIA_FILTERS: Array<{ key: MediaFilterType; label: string }> = [
  { key: 'ALL', label: '全部' },
  { key: 'IMAGE', label: '图' },
  { key: 'VIDEO', label: '视频' },
  { key: 'AUDIO', label: '音频' },
  { key: 'DOCUMENT', label: '文档' },
  { key: 'SCENE_3D', label: '3D' },
]

/**
 * 中央舞台唯一顶层工具栏（列表与宫格视图共用）：
 * - 搜索 + 多选媒体类型筛选（窄宽自动收归为筛选图标二级菜单）
 * - 宫格模式下在 + 按钮左侧放置纯图标「方格 / 瀑布流」切换
 * - 上传与新建合并为纯 + 图标按钮，二级菜单内选择上传或新建
 */
export default function WorkspaceStageFilterBar() {
  const {
    nodes,
    scopeTab,
    pinnedTabs,
    searchQuery,
    mediaFilters,
    viewMode,
    gridLayoutMode,
    collapsedIds,
    setSearchQuery,
    toggleMediaFilter,
    setGridLayoutMode,
    createNode,
    uploadMediaFiles,
    collapseAll,
  } = useWorkspaceStore()

  const toolbarRef = useRef<HTMLDivElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [toolbarWidth, setToolbarWidth] = useState(0)
  const addMenuRef = useRef<HTMLDivElement>(null)
  const [addMenuAnchor, setAddMenuAnchor] = useState<{ right: number; bottom: number } | null>(null)
  const [addMenuPos, setAddMenuPos] = useState<{ left: number; top: number } | null>(null)
  const [filterMenuPos, setFilterMenuPos] = useState<{ x: number; y: number } | null>(null)

  useEffect(() => {
    const el = toolbarRef.current
    if (!el) return
    const update = () => setToolbarWidth(el.clientWidth)
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // 菜单挂载后按按钮真实锚点做视口内钳制（已兼容 body zoom），避免窄资源区时菜单偏离 + 按钮
  useLayoutEffect(() => {
    const menu = addMenuRef.current
    if (!addMenuAnchor || !menu) return
    const z = getBodyZoom()
    const margin = 10
    const vw = window.innerWidth / z
    const vh = window.innerHeight / z
    const anchorRight = addMenuAnchor.right / z
    const anchorBottom = addMenuAnchor.bottom / z
    const maxLeft = Math.max(margin, vw - menu.offsetWidth - margin)
    setAddMenuPos({
      left: Math.min(Math.max(margin, anchorRight - menu.offsetWidth), maxLeft),
      top: Math.min(anchorBottom + 6, vh - menu.offsetHeight - margin),
    })
  }, [addMenuAnchor])

  const activeTab = pinnedTabs.find((t) => t.id === scopeTab)
  const activeScopeTitle = activeTab ? activeTab.label : '全部项目文件'

  const defaultScopeForCreate = (): ScopeCategory => {
    if (activeTab?.targetType === 'SCOPE' && activeTab.scopeCategory) return activeTab.scopeCategory
    if (activeTab?.targetType === 'NODE' && activeTab.nodeId != null) {
      return nodes.find((n) => n.id === activeTab.nodeId)?.scopeCategory ?? 'MEDIA'
    }
    return 'MEDIA'
  }

  const defaultParentId = activeTab?.targetType === 'NODE' ? (activeTab.nodeId ?? null) : null

  const containerNodes = nodes.filter((n) => isContainerType(n.nodeType))
  const allCollapsed = containerNodes.length > 0 && containerNodes.every((n) => collapsedIds[n.id])

  // 当资源区宽度被压缩到内联筛选项无法完整展示时，自动收归为筛选 icon 二级菜单
  const minInlineWidth = (viewMode === 'list' ? 126 : 102) + 405
  const compactFilters = toolbarWidth > 0 && toolbarWidth < minInlineWidth

  const isFilterActive = (key: MediaFilterType) =>
    key === 'ALL' ? mediaFilters.length === 0 : mediaFilters.includes(key)

  return (
    <>
      <div ref={toolbarRef} className="fws-stage-toolbar">
        {/* 左侧：搜索 + 媒体多选筛选（窄宽自适应折叠） */}
        <div className="fws-stage-toolbar-left">
          <div className="fws-stage-search">
            <Search size={13} style={{ flexShrink: 0 }} />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={`筛选${activeScopeTitle}...`}
            />
            {searchQuery && (
              <button
                style={{ border: 'none', background: 'transparent', color: 'var(--ws-text-3)', cursor: 'pointer', padding: 0, display: 'inline-flex' }}
                onClick={() => setSearchQuery('')}
              >
                <X size={11.5} />
              </button>
            )}
          </div>

          <div className={`fws-stage-filters-slot ${compactFilters ? 'is-compact' : 'is-expanded'}`}>
            <div className="fws-stage-filters">
              {MEDIA_FILTERS.map((f) => (
                <button
                  key={f.key}
                  className={`fws-pill ${isFilterActive(f.key) ? 'is-active' : ''}`}
                  tabIndex={compactFilters ? -1 : 0}
                  onClick={() => toggleMediaFilter(f.key)}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <button
              className={`fws-btn is-sm is-outline fws-filter-collapse-btn ${mediaFilters.length > 0 ? 'is-active' : ''}`}
              tabIndex={compactFilters ? 0 : -1}
              onClick={(e) => {
                const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
                setFilterMenuPos(filterMenuPos ? null : { x: rect.left, y: rect.bottom + 6 })
              }}
              title={mediaFilters.length > 0 ? `已选 ${mediaFilters.length} 项媒体筛选` : '筛选媒体类型'}
            >
              <Filter size={13} />
              {mediaFilters.length > 0 && (
                <span className="fws-filter-count fws-mono">{mediaFilters.length}</span>
              )}
            </button>
          </div>
        </div>

        {/* 右侧：列表收起全部 / 宫格精简图标切换 + 合并后的纯 + 号按钮 */}
        <div className="fws-stage-toolbar-right">
          {viewMode === 'list' && (
            <button
              className="fws-btn is-sm is-outline"
              disabled={containerNodes.length === 0}
              onClick={() => collapseAll(!allCollapsed)}
              title={allCollapsed ? '展开全部文件夹' : '收起全部文件夹'}
            >
              <ChevronsUpDown size={13} />
              <span>{allCollapsed ? '展开全部' : '收起全部'}</span>
            </button>
          )}

          {viewMode === 'grid' && (
            <div className="fws-grid-layout-switch" role="group" aria-label="宫格排布模式">
              <button
                className={`fws-btn is-sm is-square ${gridLayoutMode === 'square' ? 'is-active' : ''}`}
                onClick={() => setGridLayoutMode('square')}
                title="方格视图"
              >
                <LayoutGrid size={13.5} />
              </button>
              <button
                className={`fws-btn is-sm is-square ${gridLayoutMode === 'masonry' ? 'is-active' : ''}`}
                onClick={() => setGridLayoutMode('masonry')}
                title="瀑布流视图"
              >
                <Rows3 size={13.5} />
              </button>
            </div>
          )}

          <button
            className="fws-btn is-sm is-square is-cta"
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect()
              const initial = clampFixedMenuPos({
                anchorX: rect.right,
                anchorY: rect.bottom + 6,
                menuWidth: 185,
                menuHeight: 220,
                alignRight: true,
              })
              setAddMenuAnchor({ right: rect.right, bottom: rect.bottom })
              setAddMenuPos({ left: initial.left, top: initial.top })
            }}
            title="新建或上传"
            aria-label="新建或上传"
          >
            <Plus size={15} strokeWidth={2.2} />
          </button>
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/*,video/*,audio/*"
        style={{ display: 'none' }}
        onChange={(e) => {
          const files = Array.from(e.target.files || [])
          if (files.length) void uploadMediaFiles(files, { parentId: defaultParentId })
          e.target.value = ''
        }}
      />

      {/* 窄宽模式下的多选筛选二级菜单 */}
      {filterMenuPos && (() => {
        const pos = clampFixedMenuPos({
          anchorX: filterMenuPos.x,
          anchorY: filterMenuPos.y,
          menuWidth: 152,
          menuHeight: 210,
        })
        return (
        <>
          <div style={{ position: 'fixed', inset: 0, zIndex: 190 }} onClick={() => setFilterMenuPos(null)} />
          <div
            className="fws-menu"
            style={{ left: pos.left, top: pos.top, minWidth: 152 }}
          >
            {MEDIA_FILTERS.map((f) => {
              const active = isFilterActive(f.key)
              return (
                <button
                  key={f.key}
                  className={`fws-menu-item ${active ? 'is-active' : ''}`}
                  onClick={() => toggleMediaFilter(f.key)}
                >
                  <span style={{ flex: 1, textAlign: 'left' }}>{f.label}</span>
                  {active && <Check size={13} style={{ color: 'var(--ws-accent)' }} />}
                </button>
              )
            })}
          </div>
        </>
        )
      })()}

      {/* 合并后的 + 号二级菜单（上传 + 新建） */}
      {addMenuPos && (
        <>
          <div style={{ position: 'fixed', inset: 0, zIndex: 190 }} onClick={() => setAddMenuPos(null)} />
          <div
            ref={addMenuRef}
            className="fws-menu"
            style={{ left: addMenuPos.left, top: addMenuPos.top, minWidth: 185 }}
          >
            <button
              className="fws-menu-item"
              onClick={() => {
                setAddMenuPos(null)
                fileInputRef.current?.click()
              }}
            >
              <Upload size={14} style={{ color: 'var(--ws-accent)' }} /> 上传本地文件
            </button>
            <div className="fws-menu-divider" />
            <button
              className="fws-menu-item"
              onClick={() => {
                void createNode({
                  parentId: defaultParentId,
                  nodeType: 'SEQUENCE',
                  scopeCategory: 'STORYBOARD',
                  title: '新建分镜序列',
                })
                setAddMenuPos(null)
              }}
            >
              <ListOrdered size={14} style={{ color: 'var(--ws-accent)' }} /> 新建分镜序列
            </button>
            <button
              className="fws-menu-item"
              onClick={() => {
                void createNode({
                  parentId: defaultParentId,
                  nodeType: 'GROUP',
                  scopeCategory: defaultScopeForCreate(),
                  title: '新建分组文件夹',
                })
                setAddMenuPos(null)
              }}
            >
              <FolderPlus size={14} style={{ color: 'var(--ws-amber)' }} /> 新建分组文件夹
            </button>
            <button
              className="fws-menu-item"
              onClick={() => {
                void createNode({
                  parentId: defaultParentId,
                  nodeType: 'DOCUMENT',
                  scopeCategory: 'DOC',
                  title: '新建文档',
                  content: { docKind: 'NOTE', markdown: '# 新建文档\n\n在此输入剧本、人物设定或创作笔记...' },
                })
                setAddMenuPos(null)
              }}
            >
              <FileText size={14} /> 新建文本文档
            </button>
            <button
              className="fws-menu-item"
              onClick={() => {
                void createNode({
                  parentId: defaultParentId,
                  nodeType: 'ASSET',
                  scopeCategory: defaultScopeForCreate(),
                  mediaKind: 'IMAGE',
                  title: '新建素材槽位',
                })
                setAddMenuPos(null)
              }}
            >
              <ImageIcon size={14} /> 新建素材槽位
            </button>
          </div>
        </>
      )}
    </>
  )
}
