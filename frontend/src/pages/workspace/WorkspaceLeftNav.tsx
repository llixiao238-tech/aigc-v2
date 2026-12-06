import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'motion/react'
import {
  Box,
  ChevronDown,
  ChevronRight,
  ChevronsUpDown,
  Clapperboard,
  Download,
  FileText,
  Film,
  Folder,
  FolderPlus,
  Image as ImageIcon,
  Layers,
  ListOrdered,
  Music,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Star,
  Trash2,
  Users,
  Video,
  X,
} from 'lucide-react'
import { computeTabMatchedIds, matchesNodeMediaFilters, useWorkspaceStore, type MediaFilterType } from './workspaceStore'
import { isContainerType, type PinnedTab, type ScopeCategory, type WorkspaceNode } from './types'
import { clampFixedMenuPos } from './menuPosition'

const SPRING_SNAPPY = { type: 'spring', stiffness: 460, damping: 36, mass: 0.8 } as const

const PRESET_SCOPES: Array<{ scope: ScopeCategory; label: string; title: string; iconKey: PinnedTab['iconKey'] }> = [
  { scope: 'DOC', label: '文档', title: '文档与规范', iconKey: 'doc' },
  { scope: 'SUBJECT', label: '主体', title: '主体设定', iconKey: 'users' },
  { scope: 'STORYBOARD', label: '分镜', title: '分镜序列', iconKey: 'sequence' },
  { scope: 'MEDIA', label: '素材', title: '素材与 3D', iconKey: 'image' },
  { scope: 'EDIT', label: '剪辑', title: '剪辑工程', iconKey: 'film' },
]

const MEDIA_FILTERS: Array<{ key: MediaFilterType; label: string }> = [
  { key: 'ALL', label: '全部' },
  { key: 'IMAGE', label: '图' },
  { key: 'VIDEO', label: '视频' },
  { key: 'AUDIO', label: '音频' },
  { key: 'DOCUMENT', label: '文档' },
  { key: 'SCENE_3D', label: '3D' },
]

function PinnedTabIcon({ iconKey }: { iconKey: PinnedTab['iconKey'] }) {
  switch (iconKey) {
    case 'sequence': return <Clapperboard size={16} strokeWidth={1.75} />
    case 'doc': return <FileText size={16} strokeWidth={1.75} />
    case 'users': return <Users size={16} strokeWidth={1.75} />
    case 'image': return <ImageIcon size={16} strokeWidth={1.75} />
    case 'film': return <Film size={16} strokeWidth={1.75} />
    case 'star': return <Star size={16} strokeWidth={1.75} />
    default: return <Folder size={16} strokeWidth={1.75} />
  }
}

function NodeIcon({ node }: { node: WorkspaceNode }) {
  if (node.nodeType === 'GROUP') return <Folder size={13} strokeWidth={1.75} style={{ color: 'var(--ws-amber)', flexShrink: 0 }} />
  if (node.nodeType === 'SEQUENCE') return <ListOrdered size={13} strokeWidth={1.75} style={{ color: 'var(--ws-accent)', flexShrink: 0 }} />
  if (node.nodeType === 'DOCUMENT') return <FileText size={13} strokeWidth={1.75} style={{ color: 'var(--ws-text-2)', flexShrink: 0 }} />
  if (node.nodeType === 'SCENE_3D') return <Box size={13} strokeWidth={1.75} style={{ color: 'var(--ws-sky)', flexShrink: 0 }} />
  if (node.nodeType === 'EDIT') return <Film size={13} strokeWidth={1.75} style={{ color: 'var(--ws-accent)', flexShrink: 0 }} />
  if (node.mediaKind === 'VIDEO') return <Video size={13} strokeWidth={1.75} style={{ color: 'var(--ws-sky)', flexShrink: 0 }} />
  if (node.mediaKind === 'AUDIO' || node.mediaKind === 'MUSIC') return <Music size={13} strokeWidth={1.75} style={{ color: 'var(--ws-accent)', flexShrink: 0 }} />
  return <ImageIcon size={13} strokeWidth={1.75} style={{ color: 'var(--ws-text-2)', flexShrink: 0 }} />
}

/**
 * 左侧定位导航：
 * - mode="embedded"（列表/宫格）：52px 快捷定位 Rail，无缝融合进统一的左侧圆角资源视图容器内
 * - mode="canvas"（无限画布）：浮层融合壳（52px 定位 Rail + 可折叠 236px 画布资源定位树，收纳搜索/筛选/新建/上传与一键居中定位）
 */
export default function WorkspaceLeftNav({ mode = 'embedded' }: { mode?: 'embedded' | 'canvas' }) {
  const {
    projectId,
    nodes,
    scopeTab,
    pinnedTabs,
    canvasNavOpen,
    searchQuery,
    mediaFilters,
    selectedIds,
    collapsedIds,
    setScopeTab,
    addPinnedTab,
    removePinnedTab,
    renamePinnedTab,
    pinContainerNode,
    toggleCanvasNav,
    setSearchQuery,
    toggleMediaFilter,
    toggleCollapse,
    collapseAll,
    toggleSelectId,
    focusCanvasNode,
    createNode,
  } = useWorkspaceStore()

  const [tabMenu, setTabMenu] = useState<{ x: number; y: number; tab: PinnedTab } | null>(null)
  const [pinPickerOpen, setPinPickerOpen] = useState<{ x: number; y: number } | null>(null)
  const [addMenuPos, setAddMenuPos] = useState<{ x: number; y: number } | null>(null)
  const [railHover, setRailHover] = useState(false)

  const pinMenuRef = useRef<HTMLDivElement>(null)
  const pinTriggerRef = useRef<HTMLButtonElement>(null)
  const addMenuRef = useRef<HTMLDivElement>(null)
  const addTriggerRef = useRef<HTMLButtonElement>(null)
  const tabMenuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!pinPickerOpen && !addMenuPos && !tabMenu) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPinPickerOpen(null)
        setAddMenuPos(null)
        setTabMenu(null)
      }
    }
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null
      if (!target) return
      if (pinPickerOpen) {
        const inMenu = pinMenuRef.current?.contains(target)
        const inTrigger = pinTriggerRef.current?.contains(target)
        if (!inMenu && !inTrigger) setPinPickerOpen(null)
      }
      if (addMenuPos) {
        const inMenu = addMenuRef.current?.contains(target)
        const inTrigger = addTriggerRef.current?.contains(target)
        if (!inMenu && !inTrigger) setAddMenuPos(null)
      }
      if (tabMenu) {
        const inMenu = tabMenuRef.current?.contains(target)
        if (!inMenu) setTabMenu(null)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    document.addEventListener('mousedown', onPointerDown, true)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('mousedown', onPointerDown, true)
    }
  }, [pinPickerOpen, addMenuPos, tabMenu])

  const portalTarget = typeof document !== 'undefined' ? (document.querySelector('.fws-root') ?? document.body) : null

  const totalLeafCount = useMemo(() => nodes.filter((n) => !isContainerType(n.nodeType)).length, [nodes])

  const tabCounts = useMemo(() => {
    const map: Record<string, number> = {}
    for (const tab of pinnedTabs) {
      const matched = computeTabMatchedIds(nodes, tab.id, pinnedTabs)
      map[tab.id] = matched
        ? nodes.filter((n) => !isContainerType(n.nodeType) && matched.has(n.id)).length
        : 0
    }
    return map
  }, [nodes, pinnedTabs])

  const containerNodes = useMemo(
    () => nodes.filter((n) => isContainerType(n.nodeType)).sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id),
    [nodes],
  )

  // 画布导航树计算
  const { visibleSet, rootNodes, childrenMap } = useMemo(() => {
    const byId = new Map(nodes.map((n) => [n.id, n]))
    const cMap = new Map<number | null, WorkspaceNode[]>()
    for (const n of nodes) {
      const key = n.parentId ?? null
      const arr = cMap.get(key) ?? []
      arr.push(n)
      cMap.set(key, arr)
    }
    for (const arr of cMap.values()) {
      arr.sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id)
    }

    const tabMatched = computeTabMatchedIds(nodes, scopeTab, pinnedTabs)
    const activeTab = pinnedTabs.find((t) => t.id === scopeTab)
    const q = searchQuery.trim().toLowerCase()

    const matchesLeaf = (n: WorkspaceNode): boolean => {
      if (tabMatched && !tabMatched.has(n.id)) return false
      if (!matchesNodeMediaFilters(n, mediaFilters)) return false
      if (q && !`${n.title} ${n.description || ''}`.toLowerCase().includes(q)) return false
      return true
    }

    const vis = new Set<number>()
    for (const n of nodes) {
      const matched = isContainerType(n.nodeType)
        ? !q && mediaFilters.length === 0 && (!tabMatched || tabMatched.has(n.id))
        : matchesLeaf(n)
      if (matched) {
        vis.add(n.id)
        let cur = n.parentId
        while (cur != null) {
          if (activeTab?.targetType === 'NODE' && activeTab.nodeId != null && cur === byId.get(activeTab.nodeId)?.parentId) {
            break
          }
          vis.add(cur)
          cur = byId.get(cur)?.parentId ?? null
        }
      }
    }

    const roots =
      activeTab?.targetType === 'NODE' && activeTab.nodeId != null
        ? nodes.filter((n) => n.id === activeTab.nodeId && vis.has(n.id))
        : (cMap.get(null) ?? []).filter((n) => vis.has(n.id))
    return { visibleSet: vis, rootNodes: roots, childrenMap: cMap }
  }, [nodes, scopeTab, pinnedTabs, searchQuery, mediaFilters])

  const activeTab = pinnedTabs.find((t) => t.id === scopeTab)
  const activeScopeTitle = activeTab ? activeTab.label : '项目文件'
  const defaultParentId = activeTab?.targetType === 'NODE' ? (activeTab.nodeId ?? null) : null
  const defaultScopeForCreate = (): ScopeCategory => {
    if (activeTab?.targetType === 'SCOPE' && activeTab.scopeCategory) return activeTab.scopeCategory
    if (activeTab?.targetType === 'NODE' && activeTab.nodeId != null) {
      return nodes.find((n) => n.id === activeTab.nodeId)?.scopeCategory ?? 'MEDIA'
    }
    return 'MEDIA'
  }

  const handleExportProjectZip = async () => {
    if (!projectId) return
    const token = localStorage.getItem('token')
    const res = await fetch(`/api/workshop/projects/${projectId}/workspace/export-project`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
    if (!res.ok) return
    const blob = await res.blob()
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `project_${projectId}_files.zip`
    a.click()
    URL.revokeObjectURL(url)
  }

  const renderCanvasTree = (list: WorkspaceNode[], depth = 0, parentType?: string) =>
    list.map((node, idx) => {
      const children = (childrenMap.get(node.id) ?? []).filter((c) => visibleSet.has(c.id))
      const container = isContainerType(node.nodeType)
      const collapsed = Boolean(collapsedIds[node.id])
      const selected = selectedIds.includes(node.id)
      return (
        <div key={node.id}>
          <div
            className={`fws-tree-row ${selected ? 'is-selected' : ''}`}
            style={{ paddingLeft: 7 + depth * 12 }}
            onClick={(e) => {
              toggleSelectId(node.id, e.metaKey || e.ctrlKey)
              focusCanvasNode(node.id)
            }}
            title={`点击定位画布到「${node.title}」`}
          >
            {container ? (
              <span
                onClick={(e) => {
                  e.stopPropagation()
                  toggleCollapse(node.id)
                }}
                style={{ display: 'inline-flex', color: 'var(--ws-text-3)' }}
              >
                {collapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
              </span>
            ) : (
              <span style={{ width: 13, flexShrink: 0 }} />
            )}
            <NodeIcon node={node} />
            {parentType === 'SEQUENCE' && !container && (
              <span className="fws-tree-meta" style={{ fontWeight: 600 }}>
                {String(idx + 1).padStart(2, '0')}
              </span>
            )}
            <span className="fws-tree-title">{node.title}</span>
            {node.takes.length > 0 && <span className="fws-tree-meta">{node.takes.length}</span>}
          </div>
          {container && !collapsed && children.length > 0 && renderCanvasTree(children, depth + 1, node.nodeType)}
        </div>
      )
    })

  const railExpanded = railHover || Boolean(pinPickerOpen || tabMenu)

  const railContent = (
    <aside
      className={`fws-rail ${mode === 'embedded' ? 'is-embedded' : 'is-in-shell'} ${
        mode === 'embedded' && railExpanded ? 'is-hovered' : ''
      }`}
      aria-label="目录快捷定位"
    >
      {/* 画布模式下：导航栏展开/收起开关固定在 Tab 列最顶部 */}
      {mode === 'canvas' && (
        <button
          className={`fws-rail-tab fws-rail-top-toggle ${canvasNavOpen ? 'is-active' : ''}`}
          onClick={() => toggleCanvasNav()}
          title={canvasNavOpen ? '收起画布目录树' : '展开画布目录树'}
        >
          {canvasNavOpen ? <PanelLeftClose size={15} /> : <PanelLeftOpen size={15} />}
        </button>
      )}

      {/* 导航 Tab 垂直居中组 */}
      <div className="fws-rail-center-group">
        {/* 固定「全部」Tab */}
        <button
          className={`fws-rail-tab ${scopeTab === 'ALL' ? 'is-active' : ''}`}
          onClick={() => setScopeTab('ALL')}
          title="查看全部项目文件"
        >
          {scopeTab === 'ALL' && (
            <motion.span
              layoutId={`fws-rail-active-bar-${mode}`}
              className="fws-rail-active-bar"
              transition={SPRING_SNAPPY}
            />
          )}
          <Layers size={16} strokeWidth={1.75} />
          <span className="fws-rail-label">全部</span>
          {totalLeafCount > 0 && <span className="fws-rail-badge">{totalLeafCount}</span>}
        </button>

        {/* 用户自定义固定定位 Tab */}
        {pinnedTabs.map((tab) => {
          const active = scopeTab === tab.id
          const count = tabCounts[tab.id] ?? 0
          return (
            <button
              key={tab.id}
              className={`fws-rail-tab ${active ? 'is-active' : ''}`}
              onClick={() => setScopeTab(tab.id)}
              onContextMenu={(e) => {
                e.preventDefault()
                setTabMenu({ x: e.clientX, y: e.clientY, tab })
              }}
              title={`${tab.label}（右键可重命名或取消固定）`}
            >
              {active && (
                <motion.span
                  layoutId={`fws-rail-active-bar-${mode}`}
                  className="fws-rail-active-bar"
                  transition={SPRING_SNAPPY}
                />
              )}
              <PinnedTabIcon iconKey={tab.iconKey} />
              <span className="fws-rail-label" style={{ maxWidth: 38, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {tab.label}
              </span>
              {count > 0 && <span className="fws-rail-badge">{count}</span>}
            </button>
          )
        })}

        {/* + 添加自定义定位标签 */}
        <button
          ref={pinTriggerRef}
          className={`fws-rail-tab ${pinPickerOpen ? 'is-active' : ''}`}
          onClick={(e) => {
            if (pinPickerOpen) {
              setPinPickerOpen(null)
              return
            }
            const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
            setPinPickerOpen({ x: rect.right + 8, y: rect.top })
          }}
          title="添加自定义快捷定位标签"
        >
          <Plus size={16} strokeWidth={1.75} />
          <span className="fws-rail-label">添加</span>
        </button>
      </div>

      <button
        className="fws-rail-tab fws-rail-pack-btn"
        onClick={handleExportProjectZip}
        title="打包下载项目全部文档与素材 (ZIP)"
      >
        <Download size={15} strokeWidth={1.75} />
        <span className="fws-rail-label">打包</span>
      </button>
    </aside>
  )

  return (
    <>
      {mode === 'embedded' ? (
        <div
          className={`fws-rail-hover-dock ${railExpanded ? 'is-open' : ''}`}
          onMouseEnter={() => setRailHover(true)}
          onMouseLeave={() => setRailHover(false)}
        >
          <div className="fws-rail-edge-trigger" aria-hidden="true">
            <span className="fws-rail-edge-pill" />
          </div>
          {railContent}
        </div>
      ) : (
        <div className="fws-island fws-canvas-nav-shell">
          {railContent}
          {canvasNavOpen && (
            <div className="fws-canvas-tree-pane">
              <div className="fws-nav-head">
                <div className="fws-nav-head-row">
                  <span style={{ fontWeight: 600, fontSize: 12.5, color: 'var(--ws-text-1)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {activeScopeTitle}
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                    <button
                      ref={addTriggerRef}
                      className="fws-btn is-sm is-square"
                      title="新建节点或容器"
                      onClick={(e) => {
                        if (addMenuPos) {
                          setAddMenuPos(null)
                          return
                        }
                        const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
                        setAddMenuPos({ x: rect.left, y: rect.bottom + 6 })
                      }}
                    >
                      <Plus size={14} />
                    </button>
                    <button
                      className="fws-btn is-sm is-square"
                      title="展开 / 折叠全部"
                      onClick={() => collapseAll(Object.keys(collapsedIds).length === 0)}
                    >
                      <ChevronsUpDown size={13} />
                    </button>
                  </div>
                </div>

                <div className="fws-search-box">
                  <Search size={12.5} />
                  <input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={`定位${activeScopeTitle}...`}
                  />
                  {searchQuery && (
                    <button
                      style={{ border: 'none', background: 'transparent', color: 'var(--ws-text-3)', cursor: 'pointer', padding: 0, display: 'inline-flex' }}
                      onClick={() => setSearchQuery('')}
                    >
                      <X size={11} />
                    </button>
                  )}
                </div>

                <div className="fws-filter-pills">
                  {MEDIA_FILTERS.map((f) => {
                    const active = f.key === 'ALL' ? mediaFilters.length === 0 : mediaFilters.includes(f.key)
                    return (
                      <button
                        key={f.key}
                        className={`fws-pill ${active ? 'is-active' : ''}`}
                        onClick={() => toggleMediaFilter(f.key)}
                      >
                        {f.label}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="fws-tree-scroll">
                {rootNodes.length > 0 ? (
                  renderCanvasTree(rootNodes)
                ) : (
                  <div style={{ padding: '24px 12px', textAlign: 'center', color: 'var(--ws-text-3)', fontSize: 12 }}>
                    暂无匹配节点
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 画布导航新建菜单 */}
      {addMenuPos && portalTarget && (() => {
        const pos = clampFixedMenuPos({
          anchorX: addMenuPos.x,
          anchorY: addMenuPos.y,
          menuWidth: 180,
          menuHeight: 126,
        })
        return createPortal(
          <div ref={addMenuRef} className="fws-menu" style={{ left: pos.left, top: pos.top, minWidth: 180 }}>
            <button className="fws-menu-item" onClick={() => { setAddMenuPos(null); void createNode({ parentId: defaultParentId, nodeType: 'SEQUENCE', scopeCategory: 'STORYBOARD', title: '新建分镜序列' }) }}>
              <ListOrdered size={14} style={{ color: 'var(--ws-accent)' }} /> 新建分镜序列
            </button>
            <button className="fws-menu-item" onClick={() => { setAddMenuPos(null); void createNode({ parentId: defaultParentId, nodeType: 'GROUP', scopeCategory: defaultScopeForCreate(), title: '新建分组文件夹' }) }}>
              <FolderPlus size={14} style={{ color: 'var(--ws-amber)' }} /> 新建分组文件夹
            </button>
            <button className="fws-menu-item" onClick={() => { setAddMenuPos(null); void createNode({ parentId: defaultParentId, nodeType: 'DOCUMENT', scopeCategory: 'DOC', title: '新建文档', content: { docKind: 'NOTE', markdown: '# 新建文档\n\n' } }) }}>
              <FileText size={14} /> 新建文本文档
            </button>
          </div>,
          portalTarget,
        )
      })()}

      {/* 添加快捷定位 Tab 菜单 */}
      {pinPickerOpen && portalTarget && (() => {
        const pos = clampFixedMenuPos({
          anchorX: pinPickerOpen.x,
          anchorY: pinPickerOpen.y,
          menuWidth: 210,
          menuHeight: 340,
        })
        return createPortal(
          <div
            ref={pinMenuRef}
            className="fws-menu fws-menu-scrollable"
            style={{
              left: pos.left,
              top: pos.top,
              maxHeight: 340,
              minWidth: 210,
            }}
            onWheel={(e) => e.stopPropagation()}
          >
            <div className="fws-menu-section-label">
              按分类固定
            </div>
            {PRESET_SCOPES.map((p) => (
              <button
                key={p.scope}
                className="fws-menu-item"
                onClick={() => {
                  addPinnedTab({
                    label: p.label,
                    iconKey: p.iconKey,
                    targetType: 'SCOPE',
                    scopeCategory: p.scope,
                  })
                  setPinPickerOpen(null)
                }}
              >
                <PinnedTabIcon iconKey={p.iconKey} />
                <span>{p.title}</span>
              </button>
            ))}
            {containerNodes.length > 0 && (
              <>
                <div className="fws-menu-sep" />
                <div className="fws-menu-section-label">
                  固定具体分组 / 序列
                </div>
                {containerNodes.map((c) => (
                  <button
                    key={c.id}
                    className="fws-menu-item"
                    onClick={() => {
                      pinContainerNode(c)
                      setPinPickerOpen(null)
                    }}
                  >
                    {c.nodeType === 'SEQUENCE' ? (
                      <ListOrdered size={13.5} style={{ color: 'var(--ws-accent)', flexShrink: 0 }} />
                    ) : (
                      <Folder size={13.5} style={{ color: 'var(--ws-amber)', flexShrink: 0 }} />
                    )}
                    <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.title}</span>
                  </button>
                ))}
              </>
            )}
          </div>,
          portalTarget,
        )
      })()}

      {/* 固定 Tab 右键菜单 */}
      {tabMenu && portalTarget && (() => {
        const pos = clampFixedMenuPos({
          anchorX: tabMenu.x,
          anchorY: tabMenu.y,
          menuWidth: 188,
          menuHeight: 88,
        })
        return createPortal(
          <div ref={tabMenuRef} className="fws-menu" style={{ left: pos.left, top: pos.top }}>
            <button
              className="fws-menu-item"
              onClick={() => {
                const next = window.prompt('重命名快捷定位标签（建议 2-4 字）：', tabMenu.tab.label)
                if (next?.trim()) renamePinnedTab(tabMenu.tab.id, next.trim())
                setTabMenu(null)
              }}
            >
              <FileText size={14} /> 重命名标签
            </button>
            <button
              className="fws-menu-item is-danger"
              onClick={() => {
                removePinnedTab(tabMenu.tab.id)
                setTabMenu(null)
              }}
            >
              <Trash2 size={14} /> 取消固定
            </button>
          </div>,
          portalTarget,
        )
      })()}
    </>
  )
}
