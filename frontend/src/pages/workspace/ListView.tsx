import { useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  BookmarkPlus,
  Box,
  ChevronDown,
  ChevronRight,
  Copy,
  FileText,
  Film,
  Folder,
  FolderInput,
  FolderPlus,
  Heart,
  Image as ImageIcon,
  Library,
  ListOrdered,
  MessageSquarePlus,
  MessagesSquare,
  MoreHorizontal,
  Music,
  Pencil,
  Pin,
  Plus,
  Quote,
  Scissors,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import { computeTabMatchedIds, matchesNodeMediaFilters, useWorkspaceStore } from './workspaceStore'
import { isContainerType, type WorkspaceNode } from './types'
import ResourceContextMenu, { type ResourceContextMenuState } from './ResourceContextMenu'
import { clampFixedMenuPos } from './menuPosition'

/**
 * 列表视图（Flova 1.5 沉静编辑流，零卡片套娃，承担原分镜工作表职能）：
 * - 用 1px 细线与视觉缩进替代厚重嵌套卡片，内容与画面缩略图成为唯一视觉主角
 * - 容器操作与行操作默认静默，悬停或选中时干脆显现，大幅降噪
 * - 支持多选媒体筛选、双击行内编辑描述、标星定稿（翡翠绿边框）
 */
export default function ListView() {
  const navigate = useNavigate()
  const {
    projectId,
    nodes,
    scopeTab,
    pinnedTabs,
    searchQuery,
    mediaFilters,
    selectedIds,
    collapsedIds,
    toggleCollapse,
    toggleSelectId,
    openPreview,
    createNode,
    updateNode,
    deleteNodes,
    duplicateNode,
    setFavoriteTake,
    uploadMediaFiles,
    addNodesToChat,
    startNewChatWithNodes,
    addNodesToTimeline,
    pinContainerNode,
    removePinnedTab,
    openConfirm,
  } = useWorkspaceStore()

  const [editingDescId, setEditingDescId] = useState<number | null>(null)
  const [descDraft, setDescDraft] = useState('')
  const [renamingId, setRenamingId] = useState<number | null>(null)
  const [renameDraft, setRenameDraft] = useState('')
  const [containerMenu, setContainerMenu] = useState<{
    x: number
    y: number
    topY: number
    container: WorkspaceNode
    itemCount: number
  } | null>(null)
  const [activeSubmenu, setActiveSubmenu] = useState<'new' | 'move' | 'edit' | null>(null)
  const [libraryImportTarget, setLibraryImportTarget] = useState<WorkspaceNode | null>(null)
  const [resourceMenu, setResourceMenu] = useState<ResourceContextMenuState | null>(null)
  const uploadInputRef = useRef<HTMLInputElement>(null)
  const uploadTargetNodeId = useRef<number | null>(null)
  const uploadParentContainerId = useRef<number | null>(null)

  const { rootContainers, subContainersMap, standaloneLeaves, childrenMap } = useMemo(() => {
    const tabMatched = computeTabMatchedIds(nodes, scopeTab, pinnedTabs)
    const q = searchQuery.trim().toLowerCase()
    const matchNode = (n: WorkspaceNode): boolean => {
      if (tabMatched && !tabMatched.has(n.id)) return false
      if (!matchesNodeMediaFilters(n, mediaFilters)) return false
      if (q) {
        const hay = `${n.title} ${n.description || ''}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    }

    const cMap = new Map<number, WorkspaceNode[]>()
    for (const n of nodes) {
      if (n.parentId != null) {
        const list = cMap.get(n.parentId) ?? []
        list.push(n)
        cMap.set(n.parentId, list)
      }
    }
    for (const list of cMap.values()) {
      list.sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id)
    }

    const allContainers = nodes
      .filter((n) => isContainerType(n.nodeType))
      .filter((n) => !tabMatched || tabMatched.has(n.id))
      .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id)

    const filteredLeavesMap = new Map<number, WorkspaceNode[]>()
    for (const c of allContainers) {
      const directLeaves = (cMap.get(c.id) ?? []).filter((ch) => !isContainerType(ch.nodeType) && matchNode(ch))
      filteredLeavesMap.set(c.id, directLeaves)
    }

    const allContainerIds = new Set(allContainers.map((c) => c.id))
    const visibleContainerIds = new Set<number>()
    const hasFilter = Boolean(q || mediaFilters.length > 0)

    const checkVisible = (cid: number): boolean => {
      if (visibleContainerIds.has(cid)) return true
      if (!allContainerIds.has(cid)) return false
      const c = allContainers.find((x) => x.id === cid)
      if (!hasFilter) {
        visibleContainerIds.add(cid)
        return true
      }
      const leaves = filteredLeavesMap.get(cid) ?? []
      const containerTextMatch = Boolean(
        q && mediaFilters.length === 0 && c && `${c.title} ${c.description || ''}`.toLowerCase().includes(q),
      )
      const directSubContainers = (cMap.get(cid) ?? []).filter((ch) => isContainerType(ch.nodeType) && allContainerIds.has(ch.id))
      let anySubVisible = false
      for (const sub of directSubContainers) {
        if (checkVisible(sub.id)) anySubVisible = true
      }
      if (leaves.length > 0 || containerTextMatch || anySubVisible) {
        visibleContainerIds.add(cid)
        return true
      }
      return false
    }

    for (const c of allContainers) {
      checkVisible(c.id)
    }

    const subMap = new Map<number, WorkspaceNode[]>()
    for (const c of allContainers) {
      if (!visibleContainerIds.has(c.id)) continue
      const subs = (cMap.get(c.id) ?? []).filter(
        (ch) => isContainerType(ch.nodeType) && visibleContainerIds.has(ch.id),
      )
      subMap.set(c.id, subs)
    }

    const roots = allContainers.filter(
      (c) => visibleContainerIds.has(c.id) && (c.parentId == null || !visibleContainerIds.has(c.parentId)),
    )

    const standalones = nodes
      .filter((n) => n.parentId === null && !isContainerType(n.nodeType) && matchNode(n))
      .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id)

    return {
      rootContainers: roots,
      subContainersMap: subMap,
      standaloneLeaves: standalones,
      childrenMap: filteredLeavesMap,
    }
  }, [nodes, scopeTab, pinnedTabs, searchQuery, mediaFilters])

  const triggerUploadTake = (nodeId: number) => {
    uploadParentContainerId.current = null
    uploadTargetNodeId.current = nodeId
    uploadInputRef.current?.click()
  }

  const triggerUploadToContainer = (containerId: number) => {
    uploadTargetNodeId.current = null
    uploadParentContainerId.current = containerId
    uploadInputRef.current?.click()
  }

  const closeContainerMenu = () => {
    setContainerMenu(null)
    setActiveSubmenu(null)
  }

  const getValidMoveTargets = (sourceId: number) => {
    const descendants = new Set<number>([sourceId])
    let grew = true
    while (grew) {
      grew = false
      for (const n of nodes) {
        if (n.parentId != null && descendants.has(n.parentId) && !descendants.has(n.id)) {
          descendants.add(n.id)
          grew = true
        }
      }
    }
    return nodes
      .filter((n) => isContainerType(n.nodeType) && !descendants.has(n.id))
      .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id)
  }

  const editProjects = useMemo(
    () => nodes.filter((n) => n.nodeType === 'EDIT').sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id),
    [nodes],
  )

  const libraryAssets = useMemo(
    () =>
      nodes
        .filter((n) => n.nodeType === 'ASSET' && (n.takes.length > 0 || n.scopeCategory === 'MEDIA'))
        .sort((a, b) => b.id - a.id),
    [nodes],
  )

  const handleSaveContainerToLibrary = async (container: WorkspaceNode) => {
    const directAssets = nodes.filter((n) => n.parentId === container.id && n.nodeType === 'ASSET')
    if (directAssets.length > 0) {
      for (const asset of directAssets) {
        await createNode({
          parentId: null,
          nodeType: 'ASSET',
          scopeCategory: 'MEDIA',
          mediaKind: asset.mediaKind,
          title: `${asset.title} · 资产库`,
          description: asset.description ?? undefined,
          takes: asset.takes.map((t) => ({
            ...t,
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          })),
          recipes: asset.recipes,
        })
      }
    } else {
      await createNode({
        parentId: null,
        nodeType: container.nodeType,
        scopeCategory: 'MEDIA',
        title: `${container.title} · 资产库`,
        description: container.description ?? undefined,
      })
    }
  }

  const renderLeafRow = (node: WorkspaceNode, idx: number, isSequence: boolean) => {
    const selected = selectedIds.includes(node.id)
    const numLabel = isSequence
      ? String(idx + 1).padStart(2, '0')
      : node.nodeType === 'DOCUMENT'
        ? 'MD'
        : node.nodeType === 'SCENE_3D'
          ? '3D'
          : node.nodeType === 'EDIT'
            ? 'ED'
            : '··'

    return (
      <div
        key={node.id}
        className={`fws-shot-row ${selected ? 'is-selected' : ''}`}
        onClick={(e) => {
          toggleSelectId(node.id, e.metaKey || e.ctrlKey)
          openPreview(node.id)
        }}
        onContextMenu={(e) => {
          // 仅对具体单个资源（文档/3D/剪辑/单版本媒体）触发右键菜单；多版本资源行请右键具体缩略图
          if (node.nodeType === 'ASSET' && node.takes.length !== 1) return
          e.preventDefault()
          closeContainerMenu()
          setResourceMenu({
            x: e.clientX,
            y: e.clientY,
            node,
            take: node.nodeType === 'ASSET' ? node.takes[0] : undefined,
          })
        }}
      >
        <div className="fws-shot-num">{numLabel}</div>

        <div className="fws-shot-main">
          <div className="fws-shot-header-line">
            <span className="fws-shot-title">{node.title}</span>
            {node.recipes.length > 0 && (
              <span className="fws-badge fws-mono">V{node.recipes.length}</span>
            )}
            {node.content?.durationSec && node.nodeType === 'ASSET' && (
              <span className="fws-badge fws-mono">{node.content.durationSec}s</span>
            )}
          </div>

          {editingDescId === node.id ? (
            <textarea
              className="fws-textarea"
              rows={3}
              value={descDraft}
              autoFocus
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => setDescDraft(e.target.value)}
              onBlur={() => {
                setEditingDescId(null)
                void updateNode(node.id, { description: descDraft })
              }}
            />
          ) : (
            <div
              className="fws-shot-desc"
              onDoubleClick={(e) => {
                e.stopPropagation()
                setEditingDescId(node.id)
                setDescDraft(node.description || '')
              }}
              title="双击编辑内容描述"
            >
              {node.nodeType === 'DOCUMENT'
                ? String(node.content?.markdown || node.description || '空白文档 · 点击右侧面板阅读或编辑').slice(0, 220)
                : node.description || '双击补充镜头描述、动作与台词...'}
            </div>
          )}

          <div className="fws-take-strip" onClick={(e) => e.stopPropagation()}>
              {node.nodeType === 'SCENE_3D' ? (
                <button
                  className="fws-btn is-sm is-outline"
                  onClick={() => {
                    const epId = node.content?.directorEpisodeId
                    if (projectId && epId) navigate(`/workshop/${projectId}/episodes/${epId}/director`)
                    else openPreview(node.id)
                  }}
                >
                  <Box size={13} style={{ color: 'var(--ws-sky)' }} /> 启动 3D 导演台
                </button>
              ) : node.nodeType === 'DOCUMENT' ? (
                <button className="fws-btn is-sm is-outline" onClick={() => openPreview(node.id)}>
                  <FileText size={13} /> 打开文档编辑器
                </button>
              ) : node.nodeType === 'EDIT' ? (
                <button className="fws-btn is-sm is-outline" onClick={() => openPreview(node.id)}>
                  <Film size={13} style={{ color: 'var(--ws-accent)' }} /> 在底部剪辑台打开
                </button>
              ) : (
                <>
                  {node.takes.map((take) => {
                    const isFav = node.favoriteTakeId === take.id
                    return (
                      <div
                        key={take.id}
                        className={`fws-take-thumb ${isFav ? 'is-fav' : ''}`}
                        onClick={() => openPreview(node.id, take.id)}
                        onContextMenu={(e) => {
                          e.preventDefault()
                          e.stopPropagation()
                          closeContainerMenu()
                          setResourceMenu({ x: e.clientX, y: e.clientY, node, take })
                        }}
                        title={`${take.name}${isFav ? '（定稿版本）' : ''}`}
                      >
                        {take.kind === 'VIDEO' ? (
                          <video src={take.url} muted playsInline preload="metadata" />
                        ) : take.kind === 'AUDIO' || take.kind === 'MUSIC' ? (
                          <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--ws-accent)' }}>
                            <Music size={20} />
                          </div>
                        ) : (
                          <img src={take.url} alt={take.name} decoding="sync" />
                        )}
                        <button
                          className={`fws-take-heart ${isFav ? 'is-fav' : ''}`}
                          title={isFav ? '当前定稿版本' : '标星喜欢设为定稿'}
                          onClick={(e) => {
                            e.stopPropagation()
                            void setFavoriteTake(node.id, take.id)
                          }}
                        >
                          <Heart size={10.5} fill={isFav ? 'currentColor' : 'none'} />
                        </button>
                        <span className="fws-take-label">{take.name}</span>
                      </div>
                    )
                  })}
                  <button
                    className="fws-empty-slot"
                    onClick={() => triggerUploadTake(node.id)}
                    title="上传候选版本图/视频/音频"
                  >
                    <Upload size={13} />
                    <span>上传版本</span>
                  </button>
                </>
              )}
          </div>
        </div>

        {/* 悬停显现的轻量行操作 */}
        <div className="fws-shot-actions" onClick={(e) => e.stopPropagation()}>
          <button className="fws-btn is-sm is-square" title="添加到对话" onClick={() => addNodesToChat([node.id])}>
            <MessageSquarePlus size={13.5} />
          </button>
          {node.nodeType === 'ASSET' && (
            <button className="fws-btn is-sm is-square" title="添加到剪辑台" onClick={() => void addNodesToTimeline([node.id])}>
              <Film size={13.5} />
            </button>
          )}
          <button
            className="fws-btn is-sm is-square is-danger"
            title="删除"
            onClick={() =>
              openConfirm({
                title: '确认删除资源',
                message: `确定要删除「${node.title}」吗？删除后无法恢复。`,
                confirmLabel: '确认删除',
                danger: true,
                onConfirm: () => deleteNodes([node.id]),
              })
            }
          >
            <Trash2 size={13.5} />
          </button>
        </div>
      </div>
    )
  }

  const renderContainer = (container: WorkspaceNode, depth = 0) => {
    const isSeq = container.nodeType === 'SEQUENCE'
    const collapsed = Boolean(collapsedIds[container.id])
    const items = childrenMap.get(container.id) ?? []
    const mediaNodes = items.filter((it) => it.nodeType === 'ASSET' && it.takes.length > 0)
    const otherLeaves = items.filter((it) => it.nodeType !== 'ASSET')
    const subContainers = subContainersMap.get(container.id) ?? []
    const mediaEntries: Array<{ key: string; node: WorkspaceNode; take: WorkspaceNode['takes'][number] }> = [
      ...container.takes.map((take) => ({ key: `c-${container.id}-${take.id}`, node: container, take })),
      ...mediaNodes.flatMap((m) => m.takes.map((take) => ({ key: `m-${m.id}-${take.id}`, node: m, take }))),
    ]
    const totalCount = mediaEntries.length + otherLeaves.length + subContainers.length

    return (
      <section key={container.id} className={`fws-list-group ${depth > 0 ? 'is-nested' : ''}`}>
        <div className="fws-list-group-head">
          <div className="fws-list-group-title" onClick={() => renamingId !== container.id && toggleCollapse(container.id)}>
            {collapsed ? (
              <ChevronRight size={14} style={{ color: 'var(--ws-text-3)' }} />
            ) : (
              <ChevronDown size={14} style={{ color: 'var(--ws-text-3)' }} />
            )}
            {isSeq ? (
              <ListOrdered size={14} style={{ color: 'var(--ws-accent)' }} />
            ) : (
              <Folder size={14} style={{ color: 'var(--ws-amber)' }} />
            )}
            {renamingId === container.id ? (
              <input
                className="fws-list-group-rename-input"
                value={renameDraft}
                autoFocus
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => setRenameDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    const nextTitle = renameDraft.trim()
                    setRenamingId(null)
                    if (nextTitle && nextTitle !== container.title) {
                      void updateNode(container.id, { title: nextTitle })
                    }
                  } else if (e.key === 'Escape') {
                    setRenamingId(null)
                  }
                }}
                onBlur={() => {
                  const nextTitle = renameDraft.trim()
                  setRenamingId(null)
                  if (nextTitle && nextTitle !== container.title) {
                    void updateNode(container.id, { title: nextTitle })
                  }
                }}
              />
            ) : (
              <span>{container.title}</span>
            )}
            <span className="fws-list-group-count">{totalCount}</span>
          </div>

          {(() => {
            const isPinned = pinnedTabs.some((t) => t.targetType === 'NODE' && t.nodeId === container.id)
            const isMenuOpen = containerMenu?.container.id === container.id
            return (
              <div
                className={`fws-list-group-actions ${isMenuOpen ? 'is-menu-open' : ''}`}
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  className={`fws-btn is-sm is-square ${isPinned ? 'is-active' : ''}`}
                  onClick={() => {
                    const existing = pinnedTabs.find((t) => t.targetType === 'NODE' && t.nodeId === container.id)
                    if (existing) removePinnedTab(existing.id)
                    else pinContainerNode(container)
                  }}
                  title={isPinned ? '取消固定到左侧导航' : '固定到左侧导航'}
                >
                  <Pin size={13} />
                </button>
                <button
                  className={`fws-btn is-sm is-square ${isMenuOpen ? 'is-active' : ''}`}
                  onClick={(e) => {
                    e.stopPropagation()
                    if (isMenuOpen) {
                      closeContainerMenu()
                      return
                    }
                    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
                    setActiveSubmenu(null)
                    setContainerMenu({
                      x: rect.right,
                      y: rect.bottom + 4,
                      topY: rect.top,
                      container,
                      itemCount: totalCount,
                    })
                  }}
                  title="更多操作"
                >
                  <MoreHorizontal size={13.5} />
                </button>
              </div>
            )
          })()}
        </div>

        {!collapsed && (
          <>
            {/* 分组/序列默认文本介绍（点击行内编辑，可替代 ASSET 简介承载角色/镜头设定） */}
            <div className="fws-list-group-desc-wrap">
              {editingDescId === container.id ? (
                <textarea
                  className="fws-textarea fws-list-group-desc-input"
                  rows={2}
                  value={descDraft}
                  placeholder={isSeq ? '填写序列说明、场次氛围或镜头要点...' : '填写分组介绍、角色设定或素材说明...'}
                  autoFocus
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => setDescDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                      setEditingDescId(null)
                      void updateNode(container.id, { description: descDraft.trim() })
                    } else if (e.key === 'Escape') {
                      setEditingDescId(null)
                    }
                  }}
                  onBlur={() => {
                    setEditingDescId(null)
                    if (descDraft.trim() !== (container.description || '').trim()) {
                      void updateNode(container.id, { description: descDraft.trim() })
                    }
                  }}
                />
              ) : (
                <div
                  className={`fws-list-group-desc ${container.description?.trim() ? '' : 'is-empty'}`}
                  onClick={() => {
                    setEditingDescId(container.id)
                    setDescDraft(container.description || '')
                  }}
                  title="点击编辑文本介绍"
                >
                  {container.description?.trim() || (isSeq ? '添加序列介绍或场次说明...' : '添加分组介绍或设定说明...')}
                </div>
              )}
            </div>

            {mediaEntries.length > 0 && (
              <div className="fws-group-media-strip">
                {mediaEntries.map(({ key, node: mNode, take }) => {
                  const isFav = mNode.favoriteTakeId === take.id
                  const selected = selectedIds.includes(mNode.id)
                  return (
                    <div
                      key={key}
                      className={`fws-take-thumb ${isFav ? 'is-fav' : ''} ${selected ? 'is-selected' : ''}`}
                      onClick={(e) => {
                        toggleSelectId(mNode.id, e.metaKey || e.ctrlKey)
                        openPreview(mNode.id, take.id)
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault()
                        e.stopPropagation()
                        closeContainerMenu()
                        setResourceMenu({ x: e.clientX, y: e.clientY, node: mNode, take })
                      }}
                      title={`${take.name || mNode.title}${isFav ? '（定稿版本）' : ''}`}
                    >
                      {take.kind === 'VIDEO' ? (
                        <video src={take.url} muted playsInline preload="metadata" />
                      ) : take.kind === 'AUDIO' || take.kind === 'MUSIC' ? (
                        <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--ws-accent)' }}>
                          <Music size={20} />
                        </div>
                      ) : (
                        <img src={take.url} alt={take.name || mNode.title} decoding="sync" />
                      )}
                      <button
                        className={`fws-take-heart ${isFav ? 'is-fav' : ''}`}
                        title={isFav ? '当前定稿版本' : '标星喜欢设为定稿'}
                        onClick={(e) => {
                          e.stopPropagation()
                          void setFavoriteTake(mNode.id, take.id)
                        }}
                      >
                        <Heart size={10.5} fill={isFav ? 'currentColor' : 'none'} />
                      </button>
                      <span className="fws-take-label">{take.name || mNode.title}</span>
                    </div>
                  )
                })}
              </div>
            )}

            {otherLeaves.length > 0 && <div>{otherLeaves.map((item, idx) => renderLeafRow(item, idx, isSeq))}</div>}

            {subContainers.length > 0 && (
              <div className="fws-list-nested-children">
                {subContainers.map((sub) => renderContainer(sub, depth + 1))}
              </div>
            )}

            {mediaEntries.length === 0 && otherLeaves.length === 0 && subContainers.length === 0 && (
              <div className="fws-list-empty-line">
                <span>暂无内容</span>
                <button
                  className="fws-btn is-sm"
                  onClick={() => triggerUploadToContainer(container.id)}
                >
                  <Upload size={12} /> 上传素材
                </button>
                <button
                  className="fws-btn is-sm"
                  onClick={() =>
                    void createNode({
                      parentId: container.id,
                      nodeType: 'GROUP',
                      scopeCategory: container.scopeCategory,
                      title: '新建子分组',
                    })
                  }
                >
                  <FolderPlus size={12} /> 新建子分组
                </button>
              </div>
            )}
          </>
        )}
      </section>
    )
  }

  return (
    <div className="fws-main-view">
      {/* 沉静编辑树流 */}
      <div className="fws-list-scroll">
        {rootContainers.map((container) => renderContainer(container, 0))}

        {standaloneLeaves.length > 0 && (
          <section className="fws-list-group">
            <div className="fws-list-group-head">
              <div className="fws-list-group-title">
                <Folder size={14} style={{ color: 'var(--ws-text-3)' }} />
                <span>未归类项</span>
                <span className="fws-list-group-count">{standaloneLeaves.length}</span>
              </div>
            </div>
            <div>{standaloneLeaves.map((item, idx) => renderLeafRow(item, idx, false))}</div>
          </section>
        )}

        {rootContainers.length === 0 && standaloneLeaves.length === 0 && (
          <div style={{ textAlign: 'center', padding: '72px 20px', color: 'var(--ws-text-3)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
            <div>当前筛选条件下暂无项目内容</div>
            <button
              className="fws-btn is-sm is-cta"
              onClick={() => void createNode({ nodeType: 'SEQUENCE', scopeCategory: 'STORYBOARD', title: '第 1 集 · 分镜序列' })}
            >
              <Plus size={13} /> 新建分镜序列
            </button>
          </div>
        )}
      </div>

      <input
        ref={uploadInputRef}
        type="file"
        multiple
        accept="image/*,video/*,audio/*"
        style={{ display: 'none' }}
        onChange={(e) => {
          const files = Array.from(e.target.files || [])
          if (files.length) {
            if (uploadTargetNodeId.current) {
              void uploadMediaFiles(files, { targetNodeId: uploadTargetNodeId.current })
            } else if (uploadParentContainerId.current) {
              void uploadMediaFiles(files, { parentId: uploadParentContainerId.current })
            }
          }
          e.target.value = ''
        }}
      />

      {/* 分组 / 序列「其他」二级菜单 */}
      {containerMenu && (() => {
        const { container, itemCount } = containerMenu
        const isSeq = container.nodeType === 'SEQUENCE'
        const menuW = 204
        const { left, top, flipSubLeft } = clampFixedMenuPos({
          anchorX: containerMenu.x,
          anchorY: containerMenu.y,
          anchorTopY: containerMenu.topY,
          menuWidth: menuW,
          menuHeight: 372,
          alignRight: true,
          openUpIfOverflow: true,
        })
        const moveTargets = getValidMoveTargets(container.id)

        return (
          <>
            <div style={{ position: 'fixed', inset: 0, zIndex: 190 }} onClick={closeContainerMenu} />
            <div
              className="fws-menu"
              style={{ left, top, minWidth: menuW }}
              onClick={(e) => e.stopPropagation()}
            >
              <button
                className="fws-menu-item"
                onMouseEnter={() => setActiveSubmenu(null)}
                onClick={() => {
                  addNodesToChat([container.id])
                  closeContainerMenu()
                }}
              >
                <Quote size={14} />
                <span className="fws-menu-item-label">添加到对话</span>
              </button>
              <button
                className="fws-menu-item"
                onMouseEnter={() => setActiveSubmenu(null)}
                onClick={() => {
                  startNewChatWithNodes([container.id], container.title)
                  closeContainerMenu()
                }}
              >
                <MessagesSquare size={14} />
                <span className="fws-menu-item-label">由此开启新会话</span>
              </button>

              <div className="fws-menu-sep" />

              <button
                className="fws-menu-item"
                onMouseEnter={() => setActiveSubmenu(null)}
                onClick={() => {
                  setRenamingId(container.id)
                  setRenameDraft(container.title)
                  closeContainerMenu()
                }}
              >
                <Pencil size={14} />
                <span className="fws-menu-item-label">重命名</span>
              </button>
              <button
                className="fws-menu-item is-danger"
                onMouseEnter={() => setActiveSubmenu(null)}
                onClick={() => {
                  closeContainerMenu()
                  openConfirm({
                    title: isSeq ? '确认删除序列' : '确认删除分组',
                    message:
                      itemCount > 0
                        ? `「${container.title}」内包含 ${itemCount} 项内容，删除后将一并移除且无法恢复，确定继续吗？`
                        : `确定要删除「${container.title}」吗？删除后无法恢复。`,
                    confirmLabel: '确认删除',
                    danger: true,
                    onConfirm: () => deleteNodes([container.id]),
                  })
                }}
              >
                <Trash2 size={14} />
                <span className="fws-menu-item-label">删除</span>
              </button>
              <button
                className="fws-menu-item"
                onMouseEnter={() => setActiveSubmenu(null)}
                onClick={() => {
                  void duplicateNode(container.id)
                  closeContainerMenu()
                }}
              >
                <Copy size={14} />
                <span className="fws-menu-item-label">创建副本</span>
              </button>

              <div className="fws-menu-sep" />

              <div
                className="fws-menu-sub-wrap"
                onMouseEnter={() => setActiveSubmenu('new')}
              >
                <button
                  className={`fws-menu-item ${activeSubmenu === 'new' ? 'is-active' : ''}`}
                  onClick={() => setActiveSubmenu((cur) => (cur === 'new' ? null : 'new'))}
                >
                  <Plus size={14} />
                  <span className="fws-menu-item-label">新建</span>
                  <ChevronRight size={13} style={{ color: 'var(--ws-text-3)' }} />
                </button>
                {activeSubmenu === 'new' && (
                  <div className={`fws-menu-submenu ${flipSubLeft ? 'is-left' : ''}`}>
                    <button
                      className="fws-menu-item"
                      onClick={() => {
                        if (collapsedIds[container.id]) toggleCollapse(container.id)
                        void createNode({
                          parentId: container.id,
                          nodeType: 'GROUP',
                          scopeCategory: container.scopeCategory,
                          title: '新建子分组',
                        })
                        closeContainerMenu()
                      }}
                    >
                      <FolderPlus size={13.5} style={{ color: 'var(--ws-amber)' }} />
                      <span className="fws-menu-item-label">新建子分组</span>
                    </button>
                    <button
                      className="fws-menu-item"
                      onClick={() => {
                        if (collapsedIds[container.id]) toggleCollapse(container.id)
                        void createNode({
                          parentId: container.id,
                          nodeType: 'SEQUENCE',
                          scopeCategory: 'STORYBOARD',
                          title: '新建子序列',
                        })
                        closeContainerMenu()
                      }}
                    >
                      <ListOrdered size={13.5} style={{ color: 'var(--ws-accent)' }} />
                      <span className="fws-menu-item-label">新建子序列</span>
                    </button>
                    <button
                      className="fws-menu-item"
                      onClick={() => {
                        if (collapsedIds[container.id]) toggleCollapse(container.id)
                        void createNode({
                          parentId: container.id,
                          nodeType: 'DOCUMENT',
                          scopeCategory: 'DOC',
                          title: '新建文档',
                          content: { docKind: 'NOTE', markdown: '# 新建文档\n\n' },
                        })
                        closeContainerMenu()
                      }}
                    >
                      <FileText size={13.5} />
                      <span className="fws-menu-item-label">新建文档</span>
                    </button>
                  </div>
                )}
              </div>

              <button
                className="fws-menu-item"
                onMouseEnter={() => setActiveSubmenu(null)}
                onClick={() => {
                  closeContainerMenu()
                  triggerUploadToContainer(container.id)
                }}
              >
                <Upload size={14} />
                <span className="fws-menu-item-label">上传本地素材</span>
              </button>

              <button
                className="fws-menu-item"
                onMouseEnter={() => setActiveSubmenu(null)}
                onClick={() => {
                  setLibraryImportTarget(container)
                  closeContainerMenu()
                }}
              >
                <Library size={14} />
                <span className="fws-menu-item-label">从资产库导入</span>
              </button>

              <div className="fws-menu-sep" />

              <div
                className="fws-menu-sub-wrap"
                onMouseEnter={() => setActiveSubmenu('move')}
              >
                <button
                  className={`fws-menu-item ${activeSubmenu === 'move' ? 'is-active' : ''}`}
                  onClick={() => setActiveSubmenu((cur) => (cur === 'move' ? null : 'move'))}
                >
                  <FolderInput size={14} />
                  <span className="fws-menu-item-label">移动到分组或序列</span>
                  <ChevronRight size={13} style={{ color: 'var(--ws-text-3)' }} />
                </button>
                {activeSubmenu === 'move' && (
                  <div className={`fws-menu-submenu ${flipSubLeft ? 'is-left' : ''}`}>
                    {container.parentId != null && (
                      <button
                        className="fws-menu-item"
                        onClick={() => {
                          void updateNode(container.id, { clearParent: true })
                          closeContainerMenu()
                        }}
                      >
                        <Folder size={13.5} style={{ color: 'var(--ws-text-3)' }} />
                        <span className="fws-menu-item-label">移至项目根目录</span>
                      </button>
                    )}
                    {moveTargets.length > 0 ? (
                      moveTargets.map((target) => (
                        <button
                          key={target.id}
                          className="fws-menu-item"
                          onClick={() => {
                            void updateNode(container.id, { parentId: target.id })
                            closeContainerMenu()
                          }}
                        >
                          {target.nodeType === 'SEQUENCE' ? (
                            <ListOrdered size={13.5} style={{ color: 'var(--ws-accent)' }} />
                          ) : (
                            <Folder size={13.5} style={{ color: 'var(--ws-amber)' }} />
                          )}
                          <span className="fws-menu-item-label">{target.title}</span>
                        </button>
                      ))
                    ) : (
                      <div style={{ padding: '6px 9px', fontSize: 11.5, color: 'var(--ws-text-3)' }}>
                        暂无可移动的目标容器
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div
                className="fws-menu-sub-wrap"
                onMouseEnter={() => setActiveSubmenu('edit')}
              >
                <button
                  className={`fws-menu-item ${activeSubmenu === 'edit' ? 'is-active' : ''}`}
                  onClick={() => setActiveSubmenu((cur) => (cur === 'edit' ? null : 'edit'))}
                >
                  <Scissors size={14} />
                  <span className="fws-menu-item-label">添加到剪辑工程</span>
                  <ChevronRight size={13} style={{ color: 'var(--ws-text-3)' }} />
                </button>
                {activeSubmenu === 'edit' && (
                  <div className={`fws-menu-submenu ${flipSubLeft ? 'is-left' : ''}`}>
                    {editProjects.map((ep) => (
                      <button
                        key={ep.id}
                        className="fws-menu-item"
                        onClick={() => {
                          void addNodesToTimeline([container.id], ep.id)
                          closeContainerMenu()
                        }}
                      >
                        <Film size={13.5} style={{ color: 'var(--ws-accent)' }} />
                        <span className="fws-menu-item-label">{ep.title}</span>
                      </button>
                    ))}
                    {editProjects.length > 0 && <div className="fws-menu-sep" />}
                    <button
                      className="fws-menu-item"
                      onClick={() => {
                        void addNodesToTimeline([container.id])
                        closeContainerMenu()
                      }}
                    >
                      <Plus size={13.5} />
                      <span className="fws-menu-item-label">新建剪辑工程并添加</span>
                    </button>
                  </div>
                )}
              </div>

              <button
                className="fws-menu-item"
                onMouseEnter={() => setActiveSubmenu(null)}
                onClick={() => {
                  void handleSaveContainerToLibrary(container)
                  closeContainerMenu()
                }}
              >
                <BookmarkPlus size={14} />
                <span className="fws-menu-item-label">保存到资产库</span>
              </button>
            </div>
          </>
        )
      })()}

      {/* 从资产库导入轻量弹窗 */}
      {libraryImportTarget && (
        <div className="fws-modal-backdrop" onClick={() => setLibraryImportTarget(null)}>
          <div
            className="fws-menu"
            style={{
              position: 'relative',
              width: 380,
              maxWidth: '90vw',
              maxHeight: '70vh',
              padding: 12,
              gap: 8,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 2px' }}>
              <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--ws-text-1)' }}>
                从资产库导入到「{libraryImportTarget.title}」
              </span>
              <button className="fws-btn is-sm is-square" onClick={() => setLibraryImportTarget(null)}>
                <X size={13} />
              </button>
            </div>
            <div style={{ overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 340 }}>
              {libraryAssets.length === 0 ? (
                <div style={{ padding: '24px 12px', textAlign: 'center', fontSize: 12, color: 'var(--ws-text-3)' }}>
                  资产库中暂无可导入的素材
                </div>
              ) : (
                libraryAssets.map((asset) => {
                  const thumb = asset.takes[0]
                  return (
                    <button
                      key={asset.id}
                      className="fws-menu-item"
                      style={{ height: 42, padding: '0 8px' }}
                      onClick={() => {
                        void createNode({
                          parentId: libraryImportTarget.id,
                          nodeType: 'ASSET',
                          scopeCategory: libraryImportTarget.scopeCategory,
                          mediaKind: asset.mediaKind,
                          title: asset.title,
                          description: asset.description ?? undefined,
                          takes: asset.takes.map((t) => ({
                            ...t,
                            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                          })),
                          recipes: asset.recipes,
                        })
                        setLibraryImportTarget(null)
                      }}
                    >
                      {thumb?.kind === 'IMAGE' ? (
                        <img
                          src={thumb.url}
                          alt={asset.title}
                          style={{ width: 28, height: 28, borderRadius: 5, objectFit: 'cover', flexShrink: 0 }}
                        />
                      ) : (
                        <ImageIcon size={15} style={{ color: 'var(--ws-text-3)' }} />
                      )}
                      <span className="fws-menu-item-label">{asset.title}</span>
                      <span className="fws-mono" style={{ fontSize: 10.5, color: 'var(--ws-text-3)', flexShrink: 0 }}>
                        {asset.takes.length} 版
                      </span>
                    </button>
                  )
                })
              )}
            </div>
          </div>
        </div>
      )}
      {/* 资源右键二级菜单 */}
      <ResourceContextMenu menu={resourceMenu} onClose={() => setResourceMenu(null)} />
    </div>
  )
}
