import React, { useEffect, useId, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import {
  BookmarkPlus,
  Box,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Film,
  FolderInput,
  Heart,
  Image as ImageIcon,
  Info,
  Library,
  ListChecks,
  MessageSquarePlus,
  Music,
  Pencil,
  Plus,
  Quote,
  Scissors,
  Search,
  Trash2,
  Upload,
  Video,
} from 'lucide-react'
import { api } from '../../api/client'
import { MODALITY_COLOR, type ModalityKind } from './atomicTools'
import { getFixedViewport, toFixedCoord } from './menuPosition'
import {
  getNodeModality,
  getPrimaryTake,
  getSingleRecipeSnapshot,
  isAgentsSpecNode,
  isContainerType,
  type WorkspaceNode,
} from './types'
import { useWorkspaceStore } from './workspaceStore'
import { useWorkflowStore } from './workflowStore'

type ListCat = 'DOC' | 'VIDEO' | 'IMAGE' | 'OTHER'
const LIST_CATS: ListCat[] = ['DOC', 'VIDEO', 'IMAGE', 'OTHER']

function catOfNode(node: WorkspaceNode): ListCat {
  const m = getNodeModality(node)
  if (m === 'DOCUMENT') return 'DOC'
  if (m === 'VIDEO') return 'VIDEO'
  if (m === 'IMAGE') return 'IMAGE'
  return 'OTHER'
}

/** 剪辑工程（EDIT）是时间轴的工程文件而非素材，素材区一律不展示、不计数 */
const isHiddenLeaf = (node: WorkspaceNode) => node.nodeType === 'EDIT'

export function FolderSvg({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="#fef6e6" stroke="#f59e0b" strokeWidth="1.9" style={{ flexShrink: 0 }}>
      <path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z" />
    </svg>
  )
}

export function ModalityIcon({ kind, size = 16 }: { kind: ModalityKind; size?: number }) {
  const color = MODALITY_COLOR[kind] || MODALITY_COLOR.IMAGE
  if (kind === 'VIDEO') return <Video size={size} strokeWidth={1.9} style={{ color, flexShrink: 0 }} />
  if (kind === 'AUDIO') return <Music size={size} strokeWidth={1.9} style={{ color, flexShrink: 0 }} />
  if (kind === 'DOCUMENT') return <FileText size={size} strokeWidth={1.9} style={{ color, flexShrink: 0 }} />
  if (kind === 'EDIT') return <Film size={size} strokeWidth={1.9} style={{ color, flexShrink: 0 }} />
  if (kind === '3D') return <Box size={size} strokeWidth={1.9} style={{ color, flexShrink: 0 }} />
  return <ImageIcon size={size} strokeWidth={1.9} style={{ color, flexShrink: 0 }} />
}

/** 节点标题用的实心模态图标：造型与占位符图标一致，但采用对应模态色实心填充 + 透明负空间镂空 */
export function ModalitySolidIcon({
  kind,
  color,
  size = 14,
}: {
  kind: ModalityKind
  color?: string
  size?: number
}) {
  const maskId = useId()
  const fill = color || MODALITY_COLOR[kind] || MODALITY_COLOR.IMAGE
  const common = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none' as const,
    style: { color: fill, flexShrink: 0, display: 'block' },
    'aria-hidden': true,
  }
  if (kind === 'VIDEO') {
    return (
      <svg {...common}>
        <rect x="2" y="5" width="14" height="14" rx="3" fill="currentColor" />
        <path
          d="M17.4 10.1l3.6-2.2A1 1 0 0 1 22.5 8.75v6.5a1 1 0 0 1-1.5.85l-3.6-2.2a1 1 0 0 1 0-1.8Z"
          fill="currentColor"
        />
      </svg>
    )
  }
  if (kind === '3D') {
    return (
      <svg {...common}>
        <path d="M12 2.2 20.6 6.9 12 11.6 3.4 6.9Z" fill="currentColor" />
        <path d="M2.6 8.3 11.1 13v8.8L2.6 17.1Z" fill="currentColor" />
        <path d="M21.4 8.3 12.9 13v8.8l8.5-4.7Z" fill="currentColor" />
      </svg>
    )
  }
  if (kind === 'AUDIO') {
    return (
      <svg {...common}>
        <path
          d="M19.8 3.2A1.5 1.5 0 0 0 18 2.05l-8.2 1.85A1.5 1.5 0 0 0 8.6 5.36v9.8a3.4 3.4 0 1 0 2 3.1V9.3l7.4-1.66v5.52a3.4 3.4 0 1 0 2 3.1V4.6a1.5 1.5 0 0 0-.2-1.4Z"
          fill="currentColor"
        />
      </svg>
    )
  }
  if (kind === 'DOCUMENT') {
    return (
      <svg {...common}>
        <defs>
          <mask id={maskId}>
            <rect width="24" height="24" fill="white" />
            <path d="M14 2.5V8h5.5" stroke="black" strokeWidth="2" strokeLinejoin="round" />
            <line x1="8" y1="13" x2="16" y2="13" stroke="black" strokeWidth="2.1" strokeLinecap="round" />
            <line x1="8" y1="17" x2="13.5" y2="17" stroke="black" strokeWidth="2.1" strokeLinecap="round" />
          </mask>
        </defs>
        <path
          d="M6.5 2.5h8l5 5v12a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2v-15a2 2 0 0 1 2-2Z"
          fill="currentColor"
          mask={`url(#${maskId})`}
        />
      </svg>
    )
  }
  if (kind === 'EDIT') {
    return (
      <svg {...common}>
        <defs>
          <mask id={maskId}>
            <rect width="24" height="24" fill="white" />
            <rect x="4.4" y="6" width="2.4" height="2.4" rx="0.5" fill="black" />
            <rect x="4.4" y="10.8" width="2.4" height="2.4" rx="0.5" fill="black" />
            <rect x="4.4" y="15.6" width="2.4" height="2.4" rx="0.5" fill="black" />
            <rect x="17.2" y="6" width="2.4" height="2.4" rx="0.5" fill="black" />
            <rect x="17.2" y="10.8" width="2.4" height="2.4" rx="0.5" fill="black" />
            <rect x="17.2" y="15.6" width="2.4" height="2.4" rx="0.5" fill="black" />
            <line x1="8.8" y1="12" x2="15.2" y2="12" stroke="black" strokeWidth="1.9" strokeLinecap="round" />
          </mask>
        </defs>
        <rect x="2.5" y="3.5" width="19" height="17" rx="3" fill="currentColor" mask={`url(#${maskId})`} />
      </svg>
    )
  }
  // IMAGE：实心圆角画框 + 透明镂空太阳与山峰轮廓（与 ImageIcon 占位符造型一致）
  return (
    <svg {...common}>
      <defs>
        <mask id={maskId}>
          <rect width="24" height="24" fill="white" />
          <circle cx="8.6" cy="8.6" r="2.1" fill="black" />
          <path
            d="M21 15.8 16.3 11.1a1.5 1.5 0 0 0-2.12 0L6.6 18.7"
            stroke="black"
            strokeWidth="2.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </mask>
      </defs>
      <rect x="2.5" y="2.5" width="19" height="19" rx="3.5" fill="currentColor" mask={`url(#${maskId})`} />
    </svg>
  )
}

export function KindBadge({ kind }: { kind: ModalityKind }) {
  const cls =
    kind === 'DOCUMENT'
      ? 'is-doc'
      : kind === 'VIDEO'
        ? 'is-video'
        : kind === 'AUDIO'
          ? 'is-audio'
          : kind === 'EDIT'
            ? 'is-edit'
            : kind === '3D'
              ? 'is-3d'
              : 'is-image'
  const text =
    kind === 'DOCUMENT'
      ? '文档'
      : kind === 'VIDEO'
        ? '视频'
        : kind === 'AUDIO'
          ? '音频'
          : kind === 'EDIT'
            ? '剪辑'
            : kind === '3D'
              ? '3D'
              : '图像'
  return <span className={`kind-tag ${cls}`}>{text}</span>
}

function docExcerpt(node: WorkspaceNode): string {
  const raw = typeof node.content?.markdown === 'string' ? node.content.markdown : node.description || ''
  const cleaned = raw.replace(/^#+\s*/gm, '').replace(/\*\*([^*]+)\*\*/g, '$1').replace(/\s*\n+\s*/g, ' ').trim()
  return cleaned || (isAgentsSpecNode(node) ? '项目全局创作规范（单击编辑内容）' : '（空文档，单击开始编辑）')
}

interface CtxMenuState {
  kind: 'container' | 'item' | 'blank'
  nodeId?: number
  x: number
  y: number
  flyout?: 'new' | 'move' | 'edit' | null
}

interface InfoPopState {
  nodeId: number
  x: number
  y: number
}

interface LibraryAssetItem {
  id: number
  name: string
  category: string
  fileRef: string
  contentType?: string
}

/**
 * 左侧素材区（成果保险箱 · 自由嵌套容器 · 列表/宫格双视图 · 右键并排二级浮层）
 */
export default function MaterialPanel() {
  const navigate = useNavigate()
  const {
    projectId,
    nodes,
    selectedIds,
    collapsedIds,
    setSelectedIds,
    toggleSelectId,
    clearSelection,
    toggleCollapse,
    collapseAll,
    createNode,
    updateNode,
    deleteNodes,
    duplicateNode,
    uploadMediaFiles,
    addNodesToChat,
    startNewChatWithNodes,
    addNodesToTimeline,
    toggleTimeline,
    openConfirm,
  } = useWorkspaceStore()

  const {
    resourceLayout,
    mediaScale,
    recentContainerIds,
    focusMaterialId,
    focusMaterialSeq,
    wfNodes,
    setResourceLayout,
    setMediaScale,
    setCollapsedPanel,
    markContainerViewed,
    openPreviewModal,
    openMaterialOnCanvas,
    softUnbindMaterial,
    saveMaterialToLibrary,
    importLibraryAssets,
    showToast,
  } = useWorkflowStore()

  const [query, setQuery] = useState('')
  const [recentOpen, setRecentOpen] = useState(false)
  const [showZoom, setShowZoom] = useState(false)
  const [dragOver, setDragOver] = useState(false)
  const [flashId, setFlashId] = useState<number | null>(null)
  const [ctxMenu, setCtxMenu] = useState<CtxMenuState | null>(null)
  const [infoPop, setInfoPop] = useState<InfoPopState | null>(null)
  const [libModal, setLibModal] = useState<{ parentId: number | null; items: LibraryAssetItem[]; loading: boolean; picked: number[] } | null>(null)
  const [scrollWidth, setScrollWidth] = useState(520)

  const scrollRef = useRef<HTMLDivElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const uploadTargetParentRef = useRef<number | null>(null)
  const clickTimerRef = useRef<number | null>(null)

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect?.width
      if (w && w > 0) setScrollWidth(w)
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    const close = () => {
      setCtxMenu(null)
      setInfoPop(null)
    }
    window.addEventListener('click', close)
    return () => window.removeEventListener('click', close)
  }, [])

  // 从画布或对话点击跳转定位到某条素材
  useEffect(() => {
    if (!focusMaterialId) return
    const target = nodes.find((n) => n.id === focusMaterialId)
    if (!target) return
    // 自动展开祖先容器
    let pid = target.parentId
    while (pid != null) {
      if (collapsedIds[pid]) toggleCollapse(pid)
      pid = nodes.find((n) => n.id === pid)?.parentId ?? null
    }
    setSelectedIds([focusMaterialId])
    setFlashId(focusMaterialId)
    requestAnimationFrame(() => {
      document.getElementById(`ws-mat-${focusMaterialId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    })
    const t = window.setTimeout(() => setFlashId(null), 950)
    return () => window.clearTimeout(t)
  }, [focusMaterialSeq, focusMaterialId])

  const childrenMap = useMemo(() => {
    const map = new Map<number | null, WorkspaceNode[]>()
    for (const n of nodes) {
      const key = n.parentId ?? null
      const arr = map.get(key) || []
      arr.push(n)
      map.set(key, arr)
    }
    map.forEach((arr) => arr.sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id))
    return map
  }, [nodes])

  const allContainers = useMemo(() => {
    const out: Array<{ node: WorkspaceNode; path: string[]; depth: number }> = []
    const walk = (parentId: number | null, path: string[], depth: number) => {
      const kids = childrenMap.get(parentId) || []
      for (const n of kids) {
        if (isContainerType(n.nodeType)) {
          const nextPath = [...path, n.title]
          out.push({ node: n, path: nextPath, depth })
          walk(n.id, nextPath, depth + 1)
        }
      }
    }
    walk(null, [], 0)
    return out
  }, [childrenMap])

  const subtreeLeafCount = (containerId: number): number => {
    const kids = childrenMap.get(containerId) || []
    let count = 0
    for (const k of kids) {
      if (isContainerType(k.nodeType)) count += subtreeLeafCount(k.id)
      else if (!isHiddenLeaf(k)) count += 1
    }
    return count
  }

  const qLower = query.trim().toLowerCase()
  const matchesQuery = (node: WorkspaceNode): boolean => {
    if (!qLower) return true
    if (node.title.toLowerCase().includes(qLower)) return true
    if (node.nodeType === 'DOCUMENT' && typeof node.content?.markdown === 'string') {
      if (node.content.markdown.toLowerCase().includes(qLower)) return true
    }
    return false
  }

  const anyContainerOpen = allContainers.some((c) => !collapsedIds[c.node.id])

  const openLibraryPicker = async (parentId: number | null) => {
    setLibModal({ parentId, items: [], loading: true, picked: [] })
    try {
      const assets = await api<LibraryAssetItem[]>('/api/library/assets')
      setLibModal({ parentId, items: Array.isArray(assets) ? assets : [], loading: false, picked: [] })
    } catch {
      setLibModal({ parentId, items: [], loading: false, picked: [] })
      showToast('加载个人资产库失败')
    }
  }

  const triggerUpload = (parentId: number | null) => {
    uploadTargetParentRef.current = parentId
    fileInputRef.current?.click()
  }

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || [])
    e.target.value = ''
    if (!files.length) return
    const created = await uploadMediaFiles(files, { parentId: uploadTargetParentRef.current })
    if (created.length) {
      if (uploadTargetParentRef.current && collapsedIds[uploadTargetParentRef.current]) {
        toggleCollapse(uploadTargetParentRef.current)
      }
      showToast(`已上传 ${created.length} 个文件到项目素材`)
    }
  }

  const handleCreateContainer = async (parentId: number | null) => {
    const name = window.prompt(parentId ? '新建子容器名称：' : '新建顶层容器名称：', parentId ? '新子容器' : '新分组')
    if (!name || !name.trim()) return
    const created = await createNode({
      parentId,
      nodeType: 'GROUP',
      scopeCategory: 'OTHER',
      title: name.trim(),
    })
    if (created) {
      if (parentId && collapsedIds[parentId]) toggleCollapse(parentId)
      markContainerViewed(created.id)
      showToast(`已新建容器「${created.title}」`)
    }
  }

  const handleCreateBlankDoc = async (parentId: number | null) => {
    const created = await createNode({
      parentId,
      nodeType: 'DOCUMENT',
      scopeCategory: 'DOC',
      title: '未命名文档',
      content: { docKind: 'NOTE', markdown: '' },
    })
    if (created) {
      if (parentId && collapsedIds[parentId]) toggleCollapse(parentId)
      openPreviewModal(created.id)
      showToast('已新建空白文档，可直接编辑内容')
    }
  }

  const handleCreate3DScene = async (parentId: number | null) => {
    const created = await createNode({
      parentId,
      nodeType: 'SCENE_3D',
      scopeCategory: 'MEDIA',
      title: '3D 导演台场景',
      content: { hint: '点击进入 3D 导演分镜台摆机位与姿态' },
    })
    if (created) {
      if (parentId && collapsedIds[parentId]) toggleCollapse(parentId)
      showToast('已创建 3D 导演台场景节点')
    }
  }

  const handleDeleteMaterial = (node: WorkspaceNode) => {
    if (isAgentsSpecNode(node)) {
      showToast('AGENTS.md 为项目全局规范，不可删除（可点击编辑内容）')
      return
    }
    const isFolder = isContainerType(node.nodeType)
    openConfirm({
      title: isFolder ? `删除容器「${node.title}」？` : `移出素材「${node.title}」？`,
      message: isFolder
        ? '删除容器会同时移出其内部素材（画布上已引用的节点将保留快照，不会断开）。'
        : '仅将其移出项目素材区；画布上引用它的节点会自动软解绑保留本地快照，不破坏工作流。',
      confirmLabel: '确认移出',
      danger: true,
      onConfirm: async () => {
        await deleteNodes([node.id])
        softUnbindMaterial(node.id)
        showToast(`已移出「${node.title}」`)
      },
    })
  }

  const handleItemClick = (e: React.MouseEvent, node: WorkspaceNode) => {
    e.stopPropagation()
    if (e.ctrlKey || e.metaKey) {
      toggleSelectId(node.id, true)
      return
    }
    if (clickTimerRef.current) window.clearTimeout(clickTimerRef.current)
    clickTimerRef.current = window.setTimeout(() => {
      if (node.parentId) markContainerViewed(node.parentId)
      setSelectedIds([node.id])
      if (node.nodeType === 'EDIT') {
        toggleTimeline(true)
      } else {
        openPreviewModal(node.id)
      }
    }, 180)
  }

  const handleItemDblClick = (e: React.MouseEvent, node: WorkspaceNode) => {
    e.stopPropagation()
    if (clickTimerRef.current) {
      window.clearTimeout(clickTimerRef.current)
      clickTimerRef.current = null
    }
    if (node.nodeType === 'EDIT') {
      toggleTimeline(true)
      return
    }
    if (node.nodeType === 'SCENE_3D' && projectId) {
      const epId = node.content?.directorEpisodeId || 1
      navigate(`/workshop/${projectId}/episodes/${epId}/director`)
      return
    }
    openMaterialOnCanvas(node)
  }

  const handleDownloadNode = (node: WorkspaceNode) => {
    if (node.nodeType === 'DOCUMENT') {
      const blob = new Blob([String(node.content?.markdown || '')], { type: 'text/markdown;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = node.title.endsWith('.md') ? node.title : `${node.title}.md`
      a.click()
      URL.revokeObjectURL(url)
      return
    }
    const take = getPrimaryTake(node)
    if (take?.url) {
      const a = document.createElement('a')
      a.href = take.url
      a.download = node.title
      a.target = '_blank'
      a.click()
    } else {
      showToast('该素材暂无可下载文件')
    }
  }

  const toggleLike = async (node: WorkspaceNode) => {
    const nextLiked = !node.content?.liked
    await updateNode(node.id, { content: { ...(node.content || {}), liked: nextLiked } })
    showToast(nextLiked ? `已标记喜欢「${node.title}」` : '已取消喜欢')
  }

  const renderItemGroupList = (items: WorkspaceNode[]) => {
    if (!items.length) return null
    return (
      <div className="res-list">
        {LIST_CATS.map((cat) => {
          const group = items.filter((n) => catOfNode(n) === cat)
          if (!group.length) return null
          return (
            <div className="res-cat-row" key={cat}>
              <div className={`res-cat-tiles ${cat === 'DOC' ? 'is-doc' : ''}`}>
                {group.map((node) => {
                  const isSel = selectedIds.includes(node.id)
                  const isFlash = flashId === node.id
                  if (cat === 'DOC') {
                    return (
                      <div
                        key={node.id}
                        id={`ws-mat-${node.id}`}
                        className={`res-doc ${isSel ? 'is-selected' : ''} ${isFlash ? 'is-flash' : ''}`}
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData('application/x-ws-node-id', String(node.id))
                          e.dataTransfer.effectAllowed = 'copy'
                        }}
                        title={isAgentsSpecNode(node) ? 'AGENTS.md · 全局规范（单击编辑）' : node.title}
                        onClick={(e) => handleItemClick(e, node)}
                        onDoubleClick={(e) => handleItemDblClick(e, node)}
                        onContextMenu={(e) => {
                          e.preventDefault()
                          e.stopPropagation()
                          setInfoPop(null)
                          setCtxMenu({
                            kind: 'item',
                            nodeId: node.id,
                            x: Math.min(toFixedCoord(e.clientX) + 4, getFixedViewport().width - 245),
                            y: Math.max(8, Math.min(toFixedCoord(e.clientY) + 4, getFixedViewport().height - 380)),
                            flyout: null,
                          })
                        }}
                      >
                        <span className="res-doc-ico">
                          <ModalityIcon kind="DOCUMENT" size={17} />
                        </span>
                        <span className="res-doc-text">{docExcerpt(node)}</span>
                      </div>
                    )
                  }

                  const kind = getNodeModality(node)
                  const take = getPrimaryTake(node)
                  const hasMedia = (kind === 'IMAGE' || kind === 'VIDEO') && Boolean(take?.url)
                  return (
                    <div
                      key={node.id}
                      id={`ws-mat-${node.id}`}
                      className={`res-tile ${hasMedia ? 'is-media' : ''} ${isSel ? 'is-selected' : ''} ${isFlash ? 'is-flash' : ''}`}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData('application/x-ws-node-id', String(node.id))
                        e.dataTransfer.effectAllowed = 'copy'
                      }}
                      title={node.title}
                      onClick={(e) => handleItemClick(e, node)}
                      onDoubleClick={(e) => handleItemDblClick(e, node)}
                      onContextMenu={(e) => {
                        e.preventDefault()
                        e.stopPropagation()
                        setInfoPop(null)
                        setCtxMenu({
                          kind: 'item',
                          nodeId: node.id,
                          x: Math.min(toFixedCoord(e.clientX) + 4, getFixedViewport().width - 245),
                          y: Math.max(8, Math.min(toFixedCoord(e.clientY) + 4, getFixedViewport().height - 380)),
                          flyout: null,
                        })
                      }}
                    >
                      <div className={`tile-cover ${hasMedia ? '' : 'is-icon'}`}>
                        {hasMedia ? (
                          kind === 'VIDEO' ? (
                            <video src={take!.url} muted playsInline preload="metadata" />
                          ) : (
                            <img src={take!.url} alt={node.title} loading="lazy" />
                          )
                        ) : (
                          <ModalityIcon kind={kind} size={34} />
                        )}
                      </div>
                      <div className="tile-name">{node.title}</div>
                    </div>
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>
    )
  }

  const renderContainerNode = (container: WorkspaceNode): React.ReactNode => {
    const kids = childrenMap.get(container.id) || []
    const childContainers = kids.filter((k) => isContainerType(k.nodeType))
    const childLeaves = kids.filter((k) => !isContainerType(k.nodeType) && !isHiddenLeaf(k) && matchesQuery(k))
    const renderedSubContainers = childContainers.map(renderContainerNode).filter(Boolean)

    if (qLower && !childLeaves.length && !renderedSubContainers.length && !container.title.toLowerCase().includes(qLower)) {
      return null
    }

    const folded = !qLower && Boolean(collapsedIds[container.id])
    return (
      <div
        key={container.id}
        id={`ws-sec-${container.id}`}
        className={`res-section ${flashId === container.id ? 'is-flash' : ''}`}
      >
        <div
          className="sec-head"
          onClick={() => {
            toggleCollapse(container.id)
            markContainerViewed(container.id)
          }}
          onContextMenu={(e) => {
            e.preventDefault()
            e.stopPropagation()
            setInfoPop(null)
            setCtxMenu({
              kind: 'container',
              nodeId: container.id,
              x: Math.min(toFixedCoord(e.clientX) + 4, getFixedViewport().width - 245),
              y: Math.max(8, Math.min(toFixedCoord(e.clientY) + 4, getFixedViewport().height - 400)),
              flyout: null,
            })
          }}
        >
          <div className="sec-head-left">
            <span className={`sec-chev ${folded ? 'is-fold' : ''}`}>
              <ChevronDown size={14} />
            </span>
            <FolderSvg size={17} />
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{container.title}</span>
          </div>
        </div>
        {!folded && (
          <div className="sec-body">
            {renderedSubContainers}
            {renderItemGroupList(childLeaves)}
            {!renderedSubContainers.length && !childLeaves.length && (
              <div style={{ fontSize: 12, color: 'var(--ink-3)', padding: '6px 4px' }}>空容器（右键可新建子容器、空白文档或上传素材）</div>
            )}
          </div>
        )}
      </div>
    )
  }

  // 宫格视图：深度优先平铺所有叶子素材（纯视觉瀑布流）
  const masonryColumns = useMemo(() => {
    const leaves: WorkspaceNode[] = []
    const walk = (parentId: number | null) => {
      const kids = childrenMap.get(parentId) || []
      const ownLeaves = kids.filter((k) => !isContainerType(k.nodeType) && !isHiddenLeaf(k) && matchesQuery(k))
      LIST_CATS.forEach((cat) => ownLeaves.filter((k) => catOfNode(k) === cat).forEach((k) => leaves.push(k)))
      kids.filter((k) => isContainerType(k.nodeType)).forEach((c) => walk(c.id))
    }
    walk(null)

    const gap = 14
    const baseW = 180
    const avail = Math.max(baseW, scrollWidth - 28)
    const wantW = baseW * mediaScale
    const colCount = Math.max(1, Math.floor((avail + gap) / (wantW + gap)))
    const colW = (avail - gap * (colCount - 1)) / colCount
    const cols: Array<{ h: number; items: WorkspaceNode[] }> = Array.from({ length: colCount }, () => ({ h: 0, items: [] }))

    leaves.forEach((item) => {
      const kind = getNodeModality(item)
      const take = getPrimaryTake(item)
      const hasMedia = (kind === 'IMAGE' || kind === 'VIDEO') && Boolean(take?.url)
      const ratioStr = take?.aspectRatio || ''
      const m = /^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/.exec(ratioStr)
      const ratio = hasMedia ? (m ? Number(m[1]) / Number(m[2]) : 4 / 3) : 4 / 3
      const h = colW / ratio
      const targetCol = cols.reduce((a, b) => (b.h < a.h ? b : a))
      targetCol.items.push(item)
      targetCol.h += h + gap
    })
    return cols
  }, [childrenMap, qLower, scrollWidth, mediaScale])

  const rootKids = childrenMap.get(null) || []
  const rootLeaves = rootKids.filter((k) => !isContainerType(k.nodeType) && !isHiddenLeaf(k) && matchesQuery(k))
  const rootContainers = rootKids.filter((k) => isContainerType(k.nodeType))

  const recentList = recentContainerIds
    .map((id) => allContainers.find((c) => c.node.id === id))
    .filter((x): x is { node: WorkspaceNode; path: string[]; depth: number } => Boolean(x))

  const ctxTargetNode = ctxMenu?.nodeId ? nodes.find((n) => n.id === ctxMenu.nodeId) : undefined
  const infoTargetNode = infoPop ? nodes.find((n) => n.id === infoPop.nodeId) : undefined

  const locateContainer = (cId: number) => {
    setRecentOpen(false)
    markContainerViewed(cId)
    let cur: number | null = cId
    while (cur != null) {
      if (collapsedIds[cur]) toggleCollapse(cur)
      cur = nodes.find((n) => n.id === cur)?.parentId ?? null
    }
    setFlashId(cId)
    requestAnimationFrame(() => {
      document.getElementById(`ws-sec-${cId}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
    window.setTimeout(() => setFlashId(null), 950)
  }

  return (
    <aside
      className={`resource-panel ${dragOver ? 'is-dragover' : ''}`}
      onDragOver={(e) => {
        if (e.dataTransfer?.types?.includes('Files')) {
          e.preventDefault()
          setDragOver(true)
        }
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={async (e) => {
        e.preventDefault()
        setDragOver(false)
        const files = Array.from(e.dataTransfer?.files || [])
        if (files.length) {
          const created = await uploadMediaFiles(files, { parentId: null })
          if (created.length) showToast(`已拖入 ${created.length} 个本地素材`)
        }
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/*,video/*,audio/*"
        style={{ display: 'none' }}
        onChange={handleFileChange}
      />

      {/* 顶部栏：搜索 + 列表/宫格切换 + 收拢素材区 */}
      <div className="panel-head">
        <div className="panel-head-left">
          <div className="search-input-wrap">
            <Search size={13} strokeWidth={2} />
            <input
              value={query}
              placeholder="搜索素材 · 单击看预览与快照 · 右键呼出菜单"
              onFocus={() => {
                if (!query.trim()) setRecentOpen(true)
              }}
              onClick={() => {
                if (!query.trim()) setRecentOpen(true)
              }}
              onChange={(e) => {
                setQuery(e.target.value)
                setRecentOpen(false)
              }}
              onBlur={() => window.setTimeout(() => setRecentOpen(false), 180)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setRecentOpen(false)
              }}
            />
            {recentOpen && !query.trim() && (
              <div className="recent-pop">
                <div className="recent-pop-head">
                  <span>最近查看</span>
                  <span>快捷定位</span>
                </div>
                {recentList.length ? (
                  recentList.map((entry) => (
                    <button
                      type="button"
                      key={entry.node.id}
                      className="recent-item"
                      onMouseDown={(e) => {
                        e.preventDefault()
                        locateContainer(entry.node.id)
                      }}
                    >
                      <FolderSvg size={14} />
                      <span className="recent-item-title">{entry.path.join(' / ')}</span>
                      <span className="recent-item-meta">{subtreeLeafCount(entry.node.id)} 项</span>
                    </button>
                  ))
                ) : (
                  <div className="recent-empty">还没有查看过的容器</div>
                )}
              </div>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <div className="subview-switch" role="tablist">
            <button
              type="button"
              className={`subview-btn ${resourceLayout === 'list' ? 'is-on' : ''}`}
              onClick={() => setResourceLayout('list')}
            >
              列表
            </button>
            <button
              type="button"
              className={`subview-btn ${resourceLayout === 'grid' ? 'is-on' : ''}`}
              onClick={() => setResourceLayout('grid')}
            >
              宫格
            </button>
          </div>

          <button
            type="button"
            className="icon-plain"
            onClick={() => setCollapsedPanel('res')}
            title="收拢素材区"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="3" width="18" height="18" rx="2" />
              <path d="M9 3v18" />
              <path d="m16 15-3-3 3-3" />
            </svg>
          </button>
        </div>
      </div>

      {/* 多选操作栏 */}
      {selectedIds.length > 1 && (
        <div className="bulk-bar">
          <span>已选 {selectedIds.length} 项（多图组合请进画布）</span>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className="pill-btn"
              style={{ height: 25, fontSize: 11 }}
              onClick={() => {
                addNodesToChat(selectedIds)
                clearSelection()
                showToast('已批量添加到对话引用')
              }}
            >
              添加到对话
            </button>
            <button
              type="button"
              className="pill-btn"
              style={{ height: 25, fontSize: 11, color: 'var(--c-red)' }}
              onClick={() => {
                const removable = selectedIds.filter((id) => {
                  const n = nodes.find((x) => x.id === id)
                  return n && !isAgentsSpecNode(n)
                })
                if (!removable.length) {
                  showToast('AGENTS.md 不可删除')
                  return
                }
                openConfirm({
                  title: `移出所选 ${removable.length} 项素材？`,
                  message: '画布上已引用的节点将自动软解绑保留快照，不破坏工作流。',
                  confirmLabel: '确认移出',
                  danger: true,
                  onConfirm: async () => {
                    await deleteNodes(removable)
                    removable.forEach(softUnbindMaterial)
                    clearSelection()
                  },
                })
              }}
            >
              移出素材
            </button>
            <button type="button" className="pill-btn" style={{ height: 25, fontSize: 11 }} onClick={clearSelection}>
              取消
            </button>
          </div>
        </div>
      )}

      {/* 主体滚动区 */}
      <div
        className="res-body"
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect()
          const near = e.clientX - rect.left < 280 && rect.bottom - e.clientY < 72
          setShowZoom(near)
        }}
        onMouseLeave={() => setShowZoom(false)}
      >
        {/* 顶层「项目素材」顶栏：标明这里是最外层容器，右键即可新建容器或资源 */}
        <div
          className="res-root-bar"
          onContextMenu={(e) => {
            e.preventDefault()
            setInfoPop(null)
            setCtxMenu({
              kind: 'blank',
              x: Math.min(toFixedCoord(e.clientX) + 4, getFixedViewport().width - 235),
              y: Math.max(8, Math.min(toFixedCoord(e.clientY) + 4, getFixedViewport().height - 240)),
              flyout: null,
            })
          }}
        >
          <FolderSvg size={17} />
          <span className="res-root-bar-title">项目素材</span>
        </div>

        <div
          ref={scrollRef}
          className="res-scroll"
          style={{ ['--media-scale' as string]: mediaScale }}
          onContextMenu={(e) => {
            if ((e.target as HTMLElement).closest('.res-doc, .res-tile, .sec-head, .gal-card')) return
            e.preventDefault()
            setInfoPop(null)
            setCtxMenu({
              kind: 'blank',
              x: Math.min(toFixedCoord(e.clientX) + 4, getFixedViewport().width - 235),
              y: Math.max(8, Math.min(toFixedCoord(e.clientY) + 4, getFixedViewport().height - 240)),
              flyout: null,
            })
          }}
        >
          {resourceLayout === 'grid' ? (
            <div className="res-gallery">
              {masonryColumns.map((col, idx) => (
                <div className="gal-col" key={idx}>
                  {col.items.map((node) => {
                    const kind = getNodeModality(node)
                    const take = getPrimaryTake(node)
                    const hasMedia = (kind === 'IMAGE' || kind === 'VIDEO') && Boolean(take?.url)
                    const isSel = selectedIds.includes(node.id)
                    const isFlash = flashId === node.id
                    return (
                      <div
                        key={node.id}
                        id={`ws-mat-${node.id}`}
                        className={`gal-card ${isSel ? 'is-selected' : ''} ${isFlash ? 'is-flash' : ''}`}
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData('application/x-ws-node-id', String(node.id))
                          e.dataTransfer.effectAllowed = 'copy'
                        }}
                        title={node.title}
                        onClick={(e) => handleItemClick(e, node)}
                        onDoubleClick={(e) => handleItemDblClick(e, node)}
                        onContextMenu={(e) => {
                          e.preventDefault()
                          e.stopPropagation()
                          setInfoPop(null)
                          setCtxMenu({
                            kind: 'item',
                            nodeId: node.id,
                            x: Math.min(toFixedCoord(e.clientX) + 4, getFixedViewport().width - 245),
                            y: Math.max(8, Math.min(toFixedCoord(e.clientY) + 4, getFixedViewport().height - 380)),
                            flyout: null,
                          })
                        }}
                      >
                        {hasMedia ? (
                          kind === 'VIDEO' ? (
                            <video className="gal-cover" src={take!.url} muted playsInline preload="metadata" />
                          ) : (
                            <img className="gal-cover" src={take!.url} alt={node.title} loading="lazy" />
                          )
                        ) : (
                          <div className="gal-placeholder">
                            <ModalityIcon kind={kind} size={26} />
                            <span className="gal-placeholder-name">{node.title}</span>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              ))}
            </div>
          ) : (
            <>
              {renderItemGroupList(rootLeaves)}
              {rootContainers.map(renderContainerNode)}
              <div className="res-root-actions">
                <button type="button" className="pill-btn is-soft" style={{ height: 28, fontSize: 11.5 }} onClick={() => void handleCreateContainer(null)}>
                  <Plus size={13} />
                  <span>新建容器</span>
                </button>
                <button type="button" className="pill-btn is-soft" style={{ height: 28, fontSize: 11.5 }} onClick={() => triggerUpload(null)}>
                  <Upload size={13} />
                  <span>上传素材</span>
                </button>
                <button type="button" className="pill-btn is-soft" style={{ height: 28, fontSize: 11.5 }} onClick={() => void openLibraryPicker(null)}>
                  <Library size={13} />
                  <span>从资产库导入</span>
                </button>
              </div>
            </>
          )}
        </div>

        {/* 右上角收起/展开全部容器按钮（列表视图且有容器时显示） */}
        {resourceLayout === 'list' && allContainers.length > 0 && (
          <button
            type="button"
            className="icon-plain res-sec-toggle"
            onClick={() => collapseAll(anyContainerOpen)}
            title={anyContainerOpen ? '收起全部容器' : '展开全部容器'}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="m7 15 5 5 5-5" />
              <path d="m7 9 5-5 5 5" />
            </svg>
          </button>
        )}

        {/* 左下角悬停媒体缩放条 */}
        <div className={`res-zoom ${showZoom ? 'is-show' : ''}`} title="缩放素材大小">
          <button type="button" className="res-zoom-btn" onClick={() => setMediaScale(mediaScale - 0.1)} aria-label="缩小">
            −
          </button>
          <input
            type="range"
            min={75}
            max={150}
            step={5}
            value={Math.round(mediaScale * 100)}
            onChange={(e) => setMediaScale(Number(e.target.value) / 100)}
            aria-label="素材缩放"
          />
          <button type="button" className="res-zoom-btn" onClick={() => setMediaScale(mediaScale + 0.1)} aria-label="放大">
            +
          </button>
          <span className="res-zoom-val tabular">{Math.round(mediaScale * 100)}%</span>
        </div>
      </div>

      {/* 右键菜单（Portal 到 body，避免被左侧面板 stacking context 遮挡或裁切） */}
      {ctxMenu &&
        createPortal(
          <div className="ws-v4-root" style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 280 }} onClick={(e) => e.stopPropagation()}>
            <div className="ctx-menu" style={{ left: ctxMenu.x, top: ctxMenu.y, maxHeight: '78vh', overflowY: 'auto', pointerEvents: 'auto' }}>
            {ctxMenu.kind === 'blank' && (
              <>
                <button type="button" className="ctx-item" onClick={() => { setCtxMenu(null); void handleCreateContainer(null) }}>
                  <span className="ctx-item-left"><FolderSvg size={15} /><span>新建容器</span></span>
                </button>
                <button type="button" className="ctx-item" onClick={() => { setCtxMenu(null); void handleCreateBlankDoc(null) }}>
                  <span className="ctx-item-left"><FileText size={14} /><span>新建空白文档</span></span>
                </button>
                <button type="button" className="ctx-item" onClick={() => { setCtxMenu(null); void handleCreate3DScene(null) }}>
                  <span className="ctx-item-left"><Box size={14} style={{ color: 'var(--c-violet)' }} /><span>新建 3D 导演分镜</span></span>
                </button>
                <div className="ctx-divider" />
                <button type="button" className="ctx-item" onClick={() => { setCtxMenu(null); triggerUpload(null) }}>
                  <span className="ctx-item-left"><Upload size={14} /><span>上传本地素材</span></span>
                </button>
                <button type="button" className="ctx-item" onClick={() => { setCtxMenu(null); void openLibraryPicker(null) }}>
                  <span className="ctx-item-left"><Library size={14} /><span>从资产库导入</span></span>
                </button>
              </>
            )}

            {ctxMenu.kind === 'container' && ctxTargetNode && (
              <>
                <button type="button" className="ctx-item" onClick={() => { setCtxMenu(null); addNodesToChat([ctxTargetNode.id]); showToast(`已引用「${ctxTargetNode.title}」到对话`) }}>
                  <span className="ctx-item-left"><Quote size={14} /><span>添加到对话</span></span>
                </button>
                <button type="button" className="ctx-item" onClick={() => { setCtxMenu(null); startNewChatWithNodes([ctxTargetNode.id], ctxTargetNode.title) }}>
                  <span className="ctx-item-left"><MessageSquarePlus size={14} /><span>由此开启新会话</span></span>
                </button>
                <div className="ctx-divider" />
                <button type="button" className="ctx-item" onClick={() => {
                  setCtxMenu(null)
                  const next = window.prompt('重命名容器：', ctxTargetNode.title)
                  if (next && next.trim()) void updateNode(ctxTargetNode.id, { title: next.trim() })
                }}>
                  <span className="ctx-item-left"><Pencil size={14} /><span>重命名</span></span>
                </button>
                <button type="button" className="ctx-item is-danger" onClick={() => { setCtxMenu(null); handleDeleteMaterial(ctxTargetNode) }}>
                  <span className="ctx-item-left"><Trash2 size={14} /><span>删除</span></span>
                </button>
                <button type="button" className="ctx-item" onClick={() => { setCtxMenu(null); void duplicateNode(ctxTargetNode.id); showToast(`已创建「${ctxTargetNode.title}」副本`) }}>
                  <span className="ctx-item-left"><Copy size={14} /><span>创建副本</span></span>
                </button>
                <div className="ctx-divider" />
                <button type="button" className={`ctx-item ${ctxMenu.flyout === 'new' ? 'is-open' : ''}`} onClick={() => setCtxMenu({ ...ctxMenu, flyout: 'new' })}>
                  <span className="ctx-item-left"><Plus size={14} /><span>新建</span></span>
                  <ChevronRight size={13} />
                </button>
                <button type="button" className="ctx-item" onClick={() => { setCtxMenu(null); triggerUpload(ctxTargetNode.id) }}>
                  <span className="ctx-item-left"><Upload size={14} /><span>上传本地素材</span></span>
                </button>
                <button type="button" className="ctx-item" onClick={() => { setCtxMenu(null); void openLibraryPicker(ctxTargetNode.id) }}>
                  <span className="ctx-item-left"><Library size={14} /><span>从资产库导入</span></span>
                </button>
                <div className="ctx-divider" />
                <button type="button" className={`ctx-item ${ctxMenu.flyout === 'move' ? 'is-open' : ''}`} onClick={() => setCtxMenu({ ...ctxMenu, flyout: 'move' })}>
                  <span className="ctx-item-left"><FolderInput size={14} /><span>移动到容器</span></span>
                  <ChevronRight size={13} />
                </button>
                <button type="button" className="ctx-item" onClick={() => { setCtxMenu(null); void addNodesToTimeline([ctxTargetNode.id]); showToast(`已将「${ctxTargetNode.title}」加入剪辑时间轴`) }}>
                  <span className="ctx-item-left"><Scissors size={14} /><span>整组加入剪辑台</span></span>
                </button>
              </>
            )}

            {ctxMenu.kind === 'item' && ctxTargetNode && (
              <>
                <button type="button" className="ctx-item" onClick={() => { setCtxMenu(null); addNodesToChat([ctxTargetNode.id]); showToast(`已引用「${ctxTargetNode.title}」到对话`) }}>
                  <span className="ctx-item-left"><Quote size={14} /><span>添加到对话</span></span>
                </button>
                <button type="button" className="ctx-item" onClick={() => { setCtxMenu(null); startNewChatWithNodes([ctxTargetNode.id], ctxTargetNode.title) }}>
                  <span className="ctx-item-left"><MessageSquarePlus size={14} /><span>由此开启新会话</span></span>
                </button>
                <div className="ctx-divider" />
                {!isAgentsSpecNode(ctxTargetNode) && (
                  <button type="button" className="ctx-item is-danger" onClick={() => { setCtxMenu(null); handleDeleteMaterial(ctxTargetNode) }}>
                    <span className="ctx-item-left"><Trash2 size={14} /><span>删除</span></span>
                  </button>
                )}
                <button type="button" className="ctx-item" onClick={() => { setCtxMenu(null); void duplicateNode(ctxTargetNode.id); showToast(`已创建「${ctxTargetNode.title}」副本`) }}>
                  <span className="ctx-item-left"><Copy size={14} /><span>创建副本</span></span>
                </button>
                <div className="ctx-divider" />
                <button type="button" className="ctx-item" onClick={() => { setCtxMenu(null); handleDownloadNode(ctxTargetNode) }}>
                  <span className="ctx-item-left"><Download size={14} /><span>下载</span></span>
                </button>
                <button type="button" className="ctx-item" onClick={() => { setCtxMenu(null); void toggleLike(ctxTargetNode) }}>
                  <span className="ctx-item-left">
                    <Heart size={14} fill={ctxTargetNode.content?.liked ? '#4bc068' : 'none'} style={{ color: ctxTargetNode.content?.liked ? '#4bc068' : 'currentColor' }} />
                    <span>{ctxTargetNode.content?.liked ? '已喜欢' : '喜欢'}</span>
                  </span>
                </button>
                <button type="button" className="ctx-item" onClick={() => { setCtxMenu(null); toggleSelectId(ctxTargetNode.id, true) }}>
                  <span className="ctx-item-left"><ListChecks size={14} /><span>多选</span></span>
                </button>
                <div className="ctx-divider" />
                <button type="button" className={`ctx-item ${ctxMenu.flyout === 'move' ? 'is-open' : ''}`} onClick={() => setCtxMenu({ ...ctxMenu, flyout: 'move' })}>
                  <span className="ctx-item-left"><FolderInput size={14} /><span>移动到容器</span></span>
                  <ChevronRight size={13} />
                </button>
                {ctxTargetNode.nodeType === 'ASSET' && (
                  <button type="button" className="ctx-item" onClick={() => { setCtxMenu(null); void saveMaterialToLibrary(ctxTargetNode.id) }}>
                    <span className="ctx-item-left"><BookmarkPlus size={14} /><span>保存到资产库</span></span>
                  </button>
                )}
                <div className="ctx-divider" />
                <button type="button" className="ctx-item" onClick={() => {
                  const pos = { x: ctxMenu.x, y: ctxMenu.y }
                  setCtxMenu(null)
                  setInfoPop({ nodeId: ctxTargetNode.id, ...pos })
                }}>
                  <span className="ctx-item-left"><Info size={14} /><span>信息</span></span>
                </button>
                <button type="button" className="ctx-item" onClick={() => { setCtxMenu(null); openMaterialOnCanvas(ctxTargetNode) }}>
                  <span className="ctx-item-left"><ExternalLink size={14} /><span>在画布打开</span></span>
                </button>
                {ctxTargetNode.nodeType === 'SCENE_3D' && projectId && (
                  <button type="button" className="ctx-item" onClick={() => {
                    setCtxMenu(null)
                    const epId = ctxTargetNode.content?.directorEpisodeId || 1
                    navigate(`/workshop/${projectId}/episodes/${epId}/director`)
                  }}>
                    <span className="ctx-item-left"><Box size={14} style={{ color: 'var(--c-violet)' }} /><span>进入 3D 导演分镜</span></span>
                  </button>
                )}
              </>
            )}
          </div>

          {/* 并排二级浮层 */}
          {ctxMenu.flyout && ctxTargetNode && (
            <div
              className="ctx-menu"
              style={{
                left: ctxMenu.x + 232 > getFixedViewport().width - 220 ? Math.max(8, ctxMenu.x - 232) : ctxMenu.x + 228,
                top: Math.max(10, Math.min(ctxMenu.y, getFixedViewport().height - 280)),
                maxHeight: '60vh',
                overflowY: 'auto',
                pointerEvents: 'auto',
              }}
            >
              {ctxMenu.flyout === 'new' && (
                <>
                  <button type="button" className="ctx-item" onClick={() => { setCtxMenu(null); void handleCreateContainer(ctxTargetNode.id) }}>
                    <span className="ctx-item-left"><FolderSvg size={15} /><span>子容器</span></span>
                  </button>
                  <button type="button" className="ctx-item" onClick={() => { setCtxMenu(null); void handleCreateBlankDoc(ctxTargetNode.id) }}>
                    <span className="ctx-item-left"><FileText size={14} /><span>空白文档</span></span>
                  </button>
                  <button type="button" className="ctx-item" onClick={() => { setCtxMenu(null); void handleCreate3DScene(ctxTargetNode.id) }}>
                    <span className="ctx-item-left"><Box size={14} style={{ color: 'var(--c-violet)' }} /><span>3D 导演分镜</span></span>
                  </button>
                </>
              )}

              {ctxMenu.flyout === 'move' && (
                <>
                  <button
                    type="button"
                    className="ctx-item"
                    onClick={() => {
                      setCtxMenu(null)
                      void updateNode(ctxTargetNode.id, { clearParent: true })
                      showToast(`已将「${ctxTargetNode.title}」移至顶层`)
                    }}
                  >
                    <span className="ctx-item-left"><span>顶层（根目录）</span></span>
                    {ctxTargetNode.parentId == null && <Check size={13} />}
                  </button>
                  {allContainers
                    .filter((c) => c.node.id !== ctxTargetNode.id)
                    .map((c) => (
                      <button
                        type="button"
                        key={c.node.id}
                        className="ctx-item"
                        onClick={() => {
                          setCtxMenu(null)
                          void updateNode(ctxTargetNode.id, { parentId: c.node.id })
                          showToast(`已移动到「${c.path.join(' / ')}」`)
                        }}
                      >
                        <span className="ctx-item-left">
                          <FolderSvg size={14} />
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.path.join(' / ')}</span>
                        </span>
                        {ctxTargetNode.parentId === c.node.id && <Check size={13} />}
                      </button>
                    ))}
                </>
              )}
            </div>
          )}
          </div>,
          document.body,
        )}

      {/* 右键「信息」气泡（Portal 到 body） */}
      {infoPop &&
        infoTargetNode &&
        createPortal(
          (() => {
            const kind = getNodeModality(infoTargetNode)
            const take = getPrimaryTake(infoTargetNode)
            const snap = getSingleRecipeSnapshot(infoTargetNode)
            const parentEntry = allContainers.find((c) => c.node.id === infoTargetNode.parentId)
            const onCanvas = wfNodes.some((n) => n.materialNodeId === infoTargetNode.id)
            return (
              <div className="ws-v4-root" style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 285 }}>
                <div className="info-pop" style={{ left: infoPop.x, top: infoPop.y, pointerEvents: 'auto' }} onClick={(e) => e.stopPropagation()}>
                  <div className="info-pop-head">
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{infoTargetNode.title}</span>
                    <KindBadge kind={kind} />
                  </div>
                  <div className="info-pop-row"><span className="info-pop-k">所属位置</span><span className="info-pop-v">{parentEntry ? parentEntry.path.join(' / ') : '顶层根目录'}</span></div>
                  {take?.model && <div className="info-pop-row"><span className="info-pop-k">模型</span><span className="info-pop-v">{take.model}</span></div>}
                  {(take?.aspectRatio || take?.resolution) && (
                    <div className="info-pop-row"><span className="info-pop-k">规格</span><span className="info-pop-v">{[take.aspectRatio, take.resolution].filter(Boolean).join(' · ')}</span></div>
                  )}
                  <div className="info-pop-row"><span className="info-pop-k">节点快照</span><span className="info-pop-v">{snap ? '有 · 可在画布还原' : '无'}</span></div>
                  <div className="info-pop-row"><span className="info-pop-k">画布引用</span><span className="info-pop-v">{onCanvas ? '已在画布' : '未入画布'}</span></div>
                </div>
              </div>
            )
          })(),
          document.body,
        )}

      {/* 个人资产库导入弹窗（Portal 全屏居中） */}
      {libModal &&
        createPortal(
          <div className="ws-v4-root">
            <div className="modal-backdrop" onClick={() => setLibModal(null)}>
          <div className="modal-card" style={{ width: 580 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <strong>从个人资产库导入</strong>
              <button type="button" className="icon-mini" onClick={() => setLibModal(null)}>✕</button>
            </div>
            <div className="modal-body" style={{ background: 'var(--bg-surface)', display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
              {libModal.loading ? (
                <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: 28, color: 'var(--ink-3)' }}>正在加载资产库...</div>
              ) : !libModal.items.length ? (
                <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: 28, color: 'var(--ink-3)' }}>个人资产库暂无可用素材</div>
              ) : (
                libModal.items.map((item) => {
                  const picked = libModal.picked.includes(item.id)
                  const isVid = item.category === 'VIDEO' || item.category === 'WORK'
                  const url = item.fileRef ? `/api/files/${item.fileRef}` : ''
                  return (
                    <button
                      type="button"
                      key={item.id}
                      className={`lib-item ${picked ? 'is-on' : ''}`}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 9,
                        padding: 8,
                        borderRadius: 10,
                        border: picked ? '1.5px solid var(--c-mint)' : '1px solid var(--bd-subtle)',
                        background: picked ? 'var(--c-mint-soft)' : 'var(--bg-surface)',
                        textAlign: 'left',
                        cursor: 'pointer',
                      }}
                      onClick={() =>
                        setLibModal((cur) =>
                          cur
                            ? {
                                ...cur,
                                picked: cur.picked.includes(item.id)
                                  ? cur.picked.filter((id) => id !== item.id)
                                  : [...cur.picked, item.id],
                              }
                            : null,
                        )
                      }
                    >
                      <span style={{ width: 44, height: 34, borderRadius: 6, overflow: 'hidden', background: 'var(--bg-well)', flexShrink: 0, display: 'grid', placeItems: 'center' }}>
                        {url && !isVid ? <img src={url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <ModalityIcon kind={isVid ? 'VIDEO' : 'IMAGE'} size={16} />}
                      </span>
                      <span style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontSize: 12, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.name}</div>
                        <div style={{ fontSize: 10.5, color: 'var(--ink-3)' }}>{item.category}</div>
                      </span>
                    </button>
                  )
                })
              )}
            </div>
            <div className="modal-foot">
              <button type="button" className="pill-btn" onClick={() => setLibModal(null)}>取消</button>
              <button
                type="button"
                className="dark-cta"
                disabled={!libModal.picked.length}
                onClick={async () => {
                  const { picked, parentId } = libModal
                  setLibModal(null)
                  await importLibraryAssets(picked, parentId)
                }}
              >
                导入 {libModal.picked.length} 项到素材
              </button>
            </div>
          </div>
        </div>
          </div>,
          document.body,
        )}
    </aside>
  )
}
