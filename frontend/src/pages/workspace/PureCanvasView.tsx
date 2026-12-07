import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowUpRight,
  Box,
  FileText,
  Film,
  Folder,
  FolderPlus,
  Heart,
  LayoutGrid,
  ListOrdered,
  Loader2,
  Maximize2,
  MessageSquarePlus,
  MessagesSquare,
  MoreHorizontal,
  Music,
  Pencil,
  Plus,
  Redo2,
  Trash2,
  Undo2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { computeTabMatchedIds, matchesNodeMediaFilters, useWorkspaceStore } from './workspaceStore'
import { getPrimaryTake, isContainerType, type ScopeCategory, type WorkspaceNode } from './types'
import { clampFixedMenuPos, getBodyZoom } from './menuPosition'
import ResourceContextMenu, { type ResourceContextMenuState } from './ResourceContextMenu'
import {
  CANVAS_GEOM,
  applyPatchesToVirtualNodes,
  collectSubtreeIds,
  computeAncestorEnvelopePatches,
  computeNodeDepthMap,
  mergeLayoutPatches,
  resolveDropTargetContainer,
  type LayoutPatchItem,
  type LayoutRect,
} from './canvasLayout'

/** 画布视口默认值（首次进入且没有历史视口时使用） */
const DEFAULT_CANVAS_VP = { x: 320, y: 40, k: 0.78 }
const CANVAS_VP_STORAGE_PREFIX = 'fws_canvas_viewport_'

/** 读取上次离开画布时的视口（按项目区分，会话级存储） */
function loadPersistedViewport(projectId: number | null) {
  try {
    const raw = sessionStorage.getItem(`${CANVAS_VP_STORAGE_PREFIX}${projectId ?? 'default'}`)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { x?: number; y?: number; k?: number }
    if (
      typeof parsed.x === 'number' && Number.isFinite(parsed.x) &&
      typeof parsed.y === 'number' && Number.isFinite(parsed.y) &&
      typeof parsed.k === 'number' && Number.isFinite(parsed.k) && parsed.k > 0
    ) {
      return { x: parsed.x, y: parsed.y, k: parsed.k }
    }
  } catch {
    // 忽略存储不可用或数据损坏
  }
  return null
}

interface DragDropFeedback {
  action: 'stay' | 'move_in' | 'move_out'
  targetParentId: number | null
  targetTitle?: string
  x: number
  y: number
}

interface ContainerMenuState {
  x: number
  y: number
  node: WorkspaceNode
  alignRight?: boolean
}

/**
 * 纯二维空间资源画布（纵向分层默认排版 × 自由拖拽/拖入拖出/自动包络 × 全链路 Zoom 校准）
 */
export default function PureCanvasView({ active = true }: { active?: boolean }) {
  const {
    projectId,
    nodes,
    scopeTab,
    pinnedTabs,
    searchQuery,
    mediaFilters,
    selectedIds,
    undoStack,
    redoStack,
    chatOpen,
    canvasChatRatio,
    canvasNavOpen,
    canvasFocusNodeId,
    canvasFocusSeq,
    setSelectedIds,
    toggleSelectId,
    clearSelection,
    openPreview,
    createNode,
    updateNode,
    deleteNodes,
    batchLayout,
    autoArrangeCanvas,
    autoArrangeContainer,
    uploadMediaFiles,
    addNodesToChat,
    startNewChatWithNodes,
    addNodesToTimeline,
    undo,
    redo,
    openConfirm,
  } = useWorkspaceStore()

  const viewportRef = useRef<HTMLDivElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const uploadTargetParentRef = useRef<number | null>(null)

  // 重新挂载（标签页切换/组件卸载重挂）时恢复上次视口，避免视图跳回默认大小
  const [restoredViewport] = useState(() => loadPersistedViewport(projectId))
  const [vpStorageKey] = useState(() => `${CANVAS_VP_STORAGE_PREFIX}${projectId ?? 'default'}`)
  const [vp, setVp] = useState(restoredViewport ?? DEFAULT_CANVAS_VP)
  const [spaceDown, setSpaceDown] = useState(false)
  const [panning, setPanning] = useState(false)
  const [arrangeMenu, setArrangeMenu] = useState<{ x: number; y: number; topY: number } | null>(null)
  const [blankMenu, setBlankMenu] = useState<{ screenX: number; screenY: number; worldX: number; worldY: number } | null>(null)
  const [containerMenu, setContainerMenu] = useState<ContainerMenuState | null>(null)
  const [resourceMenu, setResourceMenu] = useState<ResourceContextMenuState | null>(null)
  const [marquee, setMarquee] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null)
  const [dragOverrides, setDragOverrides] = useState<Record<number, Partial<LayoutRect>>>({})
  const [draggingIds, setDraggingIds] = useState<Set<number>>(new Set())
  const [dropFeedback, setDropFeedback] = useState<DragDropFeedback | null>(null)
  const [renamingId, setRenamingId] = useState<number | null>(null)
  const [renameDraft, setRenameDraft] = useState('')
  const [editingDescId, setEditingDescId] = useState<number | null>(null)
  const [descDraft, setDescDraft] = useState('')
  const [pendingFitSeq, setPendingFitSeq] = useState(0)

  const hasAutoFittedRef = useRef(restoredViewport !== null)
  const lastScopeTabRef = useRef(scopeTab)

  // 持续记录视口；有历史视口时跳过首次自动适配，保持用户离开时的缩放与位置
  useEffect(() => {
    try {
      sessionStorage.setItem(vpStorageKey, JSON.stringify(vp))
    } catch {
      // 忽略存储不可用
    }
  }, [vp, vpStorageKey])

  const depthMap = useMemo(() => computeNodeDepthMap(nodes), [nodes])

  // 计算每个容器下直属及后代非容器内容数，用于标题栏简洁计数
  const containerCountMap = useMemo(() => {
    const childrenByParent = new Map<number, WorkspaceNode[]>()
    for (const n of nodes) {
      if (n.parentId != null) {
        const list = childrenByParent.get(n.parentId) || []
        list.push(n)
        childrenByParent.set(n.parentId, list)
      }
    }
    const counts = new Map<number, number>()
    for (const n of nodes) {
      if (!isContainerType(n.nodeType)) continue
      counts.set(n.id, (childrenByParent.get(n.id) || []).length)
    }
    return counts
  }, [nodes])

  // 可见节点过滤：当开启搜索或媒体筛选时，自动剔除无命中子项的空容器以降低视觉噪音
  const visibleNodes = useMemo(() => {
    const tabMatched = computeTabMatchedIds(nodes, scopeTab, pinnedTabs)
    const q = searchQuery.trim().toLowerCase()
    const hasFilter = Boolean(q) || mediaFilters.length > 0
    const byId = new Map(nodes.map((n) => [n.id, n]))

    const scoped = nodes.filter((n) => !tabMatched || tabMatched.has(n.id))
    if (!hasFilter) return scoped

    const keepIds = new Set<number>()
    const keepWithAncestors = (node: WorkspaceNode) => {
      let cur: WorkspaceNode | undefined = node
      const guard = new Set<number>()
      while (cur && !guard.has(cur.id)) {
        guard.add(cur.id)
        if (!tabMatched || tabMatched.has(cur.id)) keepIds.add(cur.id)
        cur = cur.parentId != null ? byId.get(cur.parentId) : undefined
      }
    }

    for (const n of scoped) {
      if (isContainerType(n.nodeType)) {
        if (q && mediaFilters.length === 0 && `${n.title} ${n.description || ''}`.toLowerCase().includes(q)) {
          keepWithAncestors(n)
        }
      } else {
        const mediaOk = matchesNodeMediaFilters(n, mediaFilters)
        const queryOk = !q || `${n.title} ${n.description || ''}`.toLowerCase().includes(q)
        if (mediaOk && queryOk) keepWithAncestors(n)
      }
    }

    return scoped.filter((n) => keepIds.has(n.id))
  }, [nodes, scopeTab, pinnedTabs, searchQuery, mediaFilters])

  // 容器按嵌套深度升序排列，保证外层底板在下、内层分组在上
  const containers = useMemo(
    () =>
      visibleNodes
        .filter((n) => isContainerType(n.nodeType))
        .sort((a, b) => {
          const dd = (depthMap.get(a.id) ?? 0) - (depthMap.get(b.id) ?? 0)
          if (dd !== 0) return dd
          return a.sortOrder - b.sortOrder || a.id - b.id
        }),
    [visibleNodes, depthMap],
  )

  const leafNodes = useMemo(
    () => visibleNodes.filter((n) => !isContainerType(n.nodeType)),
    [visibleNodes],
  )

  const getRect = useCallback(
    (n: WorkspaceNode): LayoutRect => {
      const ov = dragOverrides[n.id]
      const container = isContainerType(n.nodeType)
      return {
        x: ov?.x ?? n.canvasX ?? CANVAS_GEOM.ORIGIN_X,
        y: ov?.y ?? n.canvasY ?? CANVAS_GEOM.ORIGIN_Y,
        w: ov?.w ?? n.canvasW ?? (container ? CANVAS_GEOM.MIN_CONTAINER_W : CANVAS_GEOM.LEAF_W),
        h: ov?.h ?? n.canvasH ?? (container ? CANVAS_GEOM.MIN_EMPTY_CONTAINER_H : CANVAS_GEOM.LEAF_H),
      }
    },
    [dragOverrides],
  )

  const getViewportMetrics = useCallback(() => {
    const el = viewportRef.current
    if (!el) return null
    const z = getBodyZoom()
    const rect = el.getBoundingClientRect()
    return {
      z,
      rect,
      width: el.clientWidth || rect.width / z,
      height: el.clientHeight || rect.height / z,
    }
  }, [])

  const clientToLocal = useCallback(
    (clientX: number, clientY: number) => {
      const m = getViewportMetrics()
      if (!m) return { x: 0, y: 0 }
      return {
        x: (clientX - m.rect.left) / m.z,
        y: (clientY - m.rect.top) / m.z,
      }
    },
    [getViewportMetrics],
  )

  const screenToWorld = useCallback(
    (clientX: number, clientY: number, curVp = vp) => {
      const local = clientToLocal(clientX, clientY)
      return {
        x: (local.x - curVp.x) / curVp.k,
        y: (local.y - curVp.y) / curVp.k,
      }
    },
    [clientToLocal, vp],
  )

  // 计算未被左侧悬浮导航与右侧悬浮对话遮挡的可视安全区
  const getSafeInsets = useCallback(
    (viewWidth: number) => {
      const leftInset = canvasNavOpen ? 304 : 74
      const rightInset = chatOpen ? Math.max(336, Math.round(viewWidth * canvasChatRatio) + 16) : 16
      return { leftInset, rightInset }
    },
    [canvasNavOpen, chatOpen, canvasChatRatio],
  )

  const fitView = useCallback(() => {
    const m = getViewportMetrics()
    if (!m || !visibleNodes.length) return
    const { leftInset, rightInset } = getSafeInsets(m.width)
    const safeW = Math.max(240, m.width - leftInset - rightInset)
    const safeH = Math.max(200, m.height - 86)

    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    for (const n of visibleNodes) {
      const r = getRect(n)
      minX = Math.min(minX, r.x)
      minY = Math.min(minY, r.y)
      maxX = Math.max(maxX, r.x + r.w)
      maxY = Math.max(maxY, r.y + r.h)
    }
    const contentW = Math.max(200, maxX - minX)
    const contentH = Math.max(160, maxY - minY)
    const padding = 44
    const k = Math.max(0.22, Math.min(0.96, Math.min((safeW - padding) / contentW, (safeH - padding) / contentH)))
    const cx = leftInset + safeW / 2
    const cy = 20 + safeH / 2
    // 若按舒适缩放下限渲染后纵向高度仍超过安全区，顶部留白对齐，避免裁切最上方的「文档与规范 / 主体设定」
    const renderedH = contentH * k
    const targetY = renderedH > safeH - 24
      ? Math.round(24 - minY * k)
      : Math.round(cy - ((minY + maxY) / 2) * k)
    setVp({
      x: Math.round(cx - ((minX + maxX) / 2) * k),
      y: targetY,
      k,
    })
  }, [getViewportMetrics, visibleNodes, getSafeInsets, getRect])

  // 首次进入画布、切换左侧范围 Tab 或执行一键整理后自动适配视口到可视安全区
  useEffect(() => {
    if (!visibleNodes.length) return
    if (!hasAutoFittedRef.current) {
      hasAutoFittedRef.current = true
      const id = requestAnimationFrame(() => fitView())
      return () => cancelAnimationFrame(id)
    }
  }, [visibleNodes.length, fitView])

  useEffect(() => {
    if (lastScopeTabRef.current !== scopeTab) {
      lastScopeTabRef.current = scopeTab
      const id = requestAnimationFrame(() => fitView())
      return () => cancelAnimationFrame(id)
    }
  }, [scopeTab, fitView])

  useEffect(() => {
    if (pendingFitSeq === 0) return
    const id = requestAnimationFrame(() => fitView())
    return () => cancelAnimationFrame(id)
  }, [pendingFitSeq, fitView])

  // 左侧画布导航树点击某节点时，把画布视口居中定位到该节点（全量 zoom 校准）
  useEffect(() => {
    if (!canvasFocusNodeId || canvasFocusSeq === 0) return
    const m = getViewportMetrics()
    const target = nodes.find((n) => n.id === canvasFocusNodeId)
    if (!m || !target) return
    const { leftInset, rightInset } = getSafeInsets(m.width)
    const safeW = Math.max(220, m.width - leftInset - rightInset)
    const safeH = Math.max(200, m.height - 86)
    const p = getRect(target)
    setVp((cur) => {
      const fitK = Math.min((safeW - 56) / Math.max(200, p.w), (safeH - 56) / Math.max(160, p.h))
      const targetK = Math.max(0.28, Math.min(1.0, fitK))
      const cx = leftInset + safeW / 2
      const cy = 20 + safeH / 2
      const renderedH = p.h * targetK
      const targetY = renderedH > safeH - 32
        ? Math.round(24 - p.y * targetK)
        : Math.round(cy - (p.y + p.h / 2) * targetK)
      return {
        x: Math.round(cx - (p.x + p.w / 2) * targetK),
        y: targetY,
        k: targetK,
      }
    })
  }, [canvasFocusNodeId, canvasFocusSeq, nodes, getViewportMetrics, getSafeInsets, getRect])

  useEffect(() => {
    if (!active) {
      setSpaceDown(false)
      return
    }
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName
      const isEditing = tag === 'INPUT' || tag === 'TEXTAREA' || (e.target as HTMLElement)?.isContentEditable
      if (e.code === 'Space' && !isEditing) {
        e.preventDefault()
        setSpaceDown(true)
      }
      if ((e.metaKey || e.ctrlKey) && e.key === '0') {
        e.preventDefault()
        fitView()
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !isEditing) {
        e.preventDefault()
        if (e.shiftKey) void redo()
        else void undo()
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && !isEditing && selectedIds.length > 0) {
        e.preventDefault()
        const idsToDelete = [...selectedIds]
        openConfirm({
          title: idsToDelete.length > 1 ? `确认删除 ${idsToDelete.length} 项内容` : '确认删除内容',
          message:
            idsToDelete.length > 1
              ? `确定要删除画布中选中的 ${idsToDelete.length} 项内容吗？若包含分组/序列，其内部资源也会一并移除，删除后无法恢复。`
              : '确定要删除选中的内容吗？若为分组/序列，其内部资源也会一并移除，删除后无法恢复。',
          confirmLabel: '确认删除',
          danger: true,
          onConfirm: () => deleteNodes(idsToDelete),
        })
      }
      if (e.key === 'Escape') {
        clearSelection()
        setArrangeMenu(null)
        setBlankMenu(null)
        setContainerMenu(null)
        setResourceMenu(null)
        setRenamingId(null)
        setEditingDescId(null)
      }
    }
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpaceDown(false)
    }
    const onPaste = (e: ClipboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA') return
      const text = e.clipboardData?.getData('text/plain')?.trim()
      if (text && text.length > 0) {
        const m = getViewportMetrics()
        const centerWorldX = m ? (m.width / 2 - vp.x) / vp.k - CANVAS_GEOM.LEAF_W / 2 : 160
        const centerWorldY = m ? (m.height / 2 - vp.y) / vp.k - CANVAS_GEOM.LEAF_H / 2 : 120
        void createNode({
          nodeType: 'DOCUMENT',
          scopeCategory: 'DOC',
          title: text.slice(0, 24) + (text.length > 24 ? '...' : ''),
          description: text.slice(0, 120),
          content: { docKind: 'NOTE', markdown: text },
          canvasX: Math.round(centerWorldX),
          canvasY: Math.round(centerWorldY),
        })
      }
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('paste', onPaste)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('paste', onPaste)
    }
  }, [active, fitView, undo, redo, deleteNodes, selectedIds, clearSelection, createNode, vp, openConfirm, getViewportMetrics])

  const handleViewportWheel = (e: React.WheelEvent) => {
    e.preventDefault()
    const m = getViewportMetrics()
    if (!m) return
    if (e.ctrlKey || e.metaKey) {
      const mx = (e.clientX - m.rect.left) / m.z
      const my = (e.clientY - m.rect.top) / m.z
      const factor = e.deltaY < 0 ? 1.1 : 0.91
      setVp((cur) => {
        const nextK = Math.max(0.2, Math.min(2.2, cur.k * factor))
        const ratio = nextK / cur.k
        return { x: mx - (mx - cur.x) * ratio, y: my - (my - cur.y) * ratio, k: nextK }
      })
    } else {
      setVp((cur) => ({ ...cur, x: cur.x - e.deltaX / m.z, y: cur.y - e.deltaY / m.z }))
    }
  }

  const startPanning = (e: React.MouseEvent) => {
    const m = getViewportMetrics()
    const z = m?.z ?? 1
    e.preventDefault()
    setPanning(true)
    const startX = e.clientX
    const startY = e.clientY
    const origX = vp.x
    const origY = vp.y
    const onMove = (ev: MouseEvent) => {
      setVp((cur) => ({
        ...cur,
        x: origX + (ev.clientX - startX) / z,
        y: origY + (ev.clientY - startY) / z,
      }))
    }
    const onUp = () => {
      setPanning(false)
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  const handleViewportMouseDown = (e: React.MouseEvent) => {
    setArrangeMenu(null)
    setBlankMenu(null)
    setContainerMenu(null)
    setResourceMenu(null)
    if (e.button === 1 || (e.button === 0 && spaceDown)) {
      startPanning(e)
      return
    }

    // 在空白区域左键拖出框选矩形
    if (e.button === 0 && e.target === e.currentTarget) {
      const local = clientToLocal(e.clientX, e.clientY)
      setMarquee({ x1: local.x, y1: local.y, x2: local.x, y2: local.y })
      if (!e.shiftKey && !e.metaKey && !e.ctrlKey) clearSelection()

      const onMove = (ev: MouseEvent) => {
        const cur = clientToLocal(ev.clientX, ev.clientY)
        setMarquee({ x1: local.x, y1: local.y, x2: cur.x, y2: cur.y })
      }
      const onUp = (ev: MouseEvent) => {
        const cur = clientToLocal(ev.clientX, ev.clientY)
        const minSX = Math.min(local.x, cur.x)
        const maxSX = Math.max(local.x, cur.x)
        const minSY = Math.min(local.y, cur.y)
        const maxSY = Math.max(local.y, cur.y)
        if (maxSX - minSX > 6 || maxSY - minSY > 6) {
          const wx1 = (minSX - vp.x) / vp.k
          const wy1 = (minSY - vp.y) / vp.k
          const wx2 = (maxSX - vp.x) / vp.k
          const wy2 = (maxSY - vp.y) / vp.k
          const hits = leafNodes
            .filter((n) => {
              const p = getRect(n)
              return p.x + p.w >= wx1 && p.x <= wx2 && p.y + p.h >= wy1 && p.y <= wy2
            })
            .map((n) => n.id)
          if (hits.length) {
            setSelectedIds(hits)
          } else {
            // 若未框中叶节点，则允许框选完整落入的容器
            const containerHits = containers
              .filter((c) => {
                const p = getRect(c)
                return p.x >= wx1 && p.x + p.w <= wx2 && p.y >= wy1 && p.y + p.h <= wy2
              })
              .map((c) => c.id)
            setSelectedIds(containerHits)
          }
        }
        setMarquee(null)
        window.removeEventListener('mousemove', onMove)
        window.removeEventListener('mouseup', onUp)
      }
      window.addEventListener('mousemove', onMove)
      window.addEventListener('mouseup', onUp)
    }
  }

  /**
   * 自由拖拽节点（支持卡片与容器、多选同移、最深层容器拖入、彻底移出脱离顶层、以及松手后自动包络祖先容器）
   */
  const startDragNode = (e: React.MouseEvent, node: WorkspaceNode) => {
    if (e.button === 1 || (e.button === 0 && spaceDown)) {
      startPanning(e)
      return
    }
    if (e.button !== 0) return
    e.stopPropagation()
    setArrangeMenu(null)
    setBlankMenu(null)
    setContainerMenu(null)
    setResourceMenu(null)

    const additive = e.metaKey || e.ctrlKey || e.shiftKey
    const isSelected = selectedIds.includes(node.id)
    const rawDragIds = isSelected && selectedIds.length > 1 ? [...selectedIds] : [node.id]
    if (!isSelected) toggleSelectId(node.id, additive)

    // 过滤出此次拖动的顶层代表节点（若同时选中父容器和其子节点，仅把父容器算作根拖曳项）
    const dragIdSet = new Set(rawDragIds)
    const rootDragIds = rawDragIds.filter((id) => {
      let cur = nodes.find((n) => n.id === id)
      while (cur && cur.parentId != null) {
        if (dragIdSet.has(cur.parentId)) return false
        cur = nodes.find((n) => n.id === cur!.parentId)
      }
      return true
    })

    // 收集所有连带平移的节点（含容器后代）
    const fullDragSet = new Set<number>()
    rootDragIds.forEach((id) => {
      collectSubtreeIds(nodes, id).forEach((sid) => fullDragSet.add(sid))
    })

    const initialRects = new Map<number, LayoutRect>()
    fullDragSet.forEach((id) => {
      const n = nodes.find((x) => x.id === id)
      if (n) initialRects.set(id, getRect(n))
    })

    const z = getBodyZoom()
    const startX = e.clientX
    const startY = e.clientY
    let moved = false
    let latestOverrides: Record<number, Partial<LayoutRect>> = {}
    let latestDrop: { targetParentId: number | null; action: 'stay' | 'move_in' | 'move_out' } = {
      targetParentId: node.parentId,
      action: 'stay',
    }

    const onMove = (ev: MouseEvent) => {
      const dx = (ev.clientX - startX) / (z * vp.k)
      const dy = (ev.clientY - startY) / (z * vp.k)
      if (!moved && Math.abs(dx) <= 3 && Math.abs(dy) <= 3) return
      if (!moved) {
        moved = true
        setDraggingIds(new Set(fullDragSet))
      }

      const nextOverrides: Record<number, Partial<LayoutRect>> = {}
      initialRects.forEach((orig, id) => {
        nextOverrides[id] = { x: Math.round(orig.x + dx), y: Math.round(orig.y + dy) }
      })
      latestOverrides = nextOverrides
      setDragOverrides(nextOverrides)

      // 实时计算最深层拖放目标（单节点或多选均以当前抓手节点为判定基准）
      const primaryOrig = initialRects.get(node.id)
      if (primaryOrig) {
        const draggedRect: LayoutRect = {
          x: Math.round(primaryOrig.x + dx),
          y: Math.round(primaryOrig.y + dy),
          w: primaryOrig.w,
          h: primaryOrig.h,
        }
        const pointerWorld = screenToWorld(ev.clientX, ev.clientY, vp)
        const resolved = resolveDropTargetContainer({
          draggedNode: node,
          draggedRect,
          pointerWorld,
          allNodes: nodes,
          containers,
          getRect: (c) => {
            const ov = nextOverrides[c.id]
            const base = getRect(c)
            return { x: ov?.x ?? base.x, y: ov?.y ?? base.y, w: ov?.w ?? base.w, h: ov?.h ?? base.h }
          },
        })
        latestDrop = resolved
        if (resolved.action === 'move_in' && resolved.targetParentId != null) {
          const targetNode = nodes.find((n) => n.id === resolved.targetParentId)
          setDropFeedback({
            action: 'move_in',
            targetParentId: resolved.targetParentId,
            targetTitle: targetNode?.title,
            x: draggedRect.x + draggedRect.w / 2,
            y: draggedRect.y - 10,
          })
        } else if (resolved.action === 'move_out') {
          setDropFeedback({
            action: 'move_out',
            targetParentId: null,
            x: draggedRect.x + draggedRect.w / 2,
            y: draggedRect.y - 10,
          })
        } else {
          setDropFeedback(null)
        }
      }
    }

    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      setDraggingIds(new Set())
      setDropFeedback(null)
      setDragOverrides({})

      if (!moved) {
        // 单击画布中的具体资源卡片时，直接打开/切换右侧预览区（同样兼容对比模式填槽与换槽）
        if (!additive && !isContainerType(node.nodeType) && node.nodeType !== 'EDIT') {
          const primary = getPrimaryTake(node)
          openPreview(node.id, primary?.id)
        }
        return
      }

      const baseItems: LayoutPatchItem[] = []
      const rootDragSet = new Set(rootDragIds)

      Object.entries(latestOverrides).forEach(([idStr, pos]) => {
        const id = Number(idStr)
        const orig = initialRects.get(id)
        if (!orig) return
        const entry: LayoutPatchItem = {
          id,
          canvasX: pos.x ?? orig.x,
          canvasY: pos.y ?? orig.y,
          canvasW: orig.w,
          canvasH: orig.h,
        }
        if (rootDragSet.has(id)) {
          if (latestDrop.action === 'move_in' && latestDrop.targetParentId != null) {
            // 防环：不能把祖先设成自己的后代
            if (!collectSubtreeIds(nodes, id).has(latestDrop.targetParentId)) {
              entry.parentId = latestDrop.targetParentId
            }
          } else if (latestDrop.action === 'move_out') {
            entry.clearParent = true
          }
        }
        baseItems.push(entry)
      })

      if (!baseItems.length) return

      // 沿父链自动扩张祖先容器，确保自由摆放后绝不穿模
      const virtualNodes = applyPatchesToVirtualNodes(nodes, baseItems)
      const ancestorPatches = computeAncestorEnvelopePatches(virtualNodes, rootDragIds)
      const merged = mergeLayoutPatches(baseItems, ancestorPatches)
      void batchLayout(merged)
    }

    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  /**
   * 自由拖拽容器右下角缩放尺寸
   */
  const startResizeContainer = (e: React.MouseEvent, container: WorkspaceNode) => {
    if (e.button !== 0 || spaceDown) return
    e.stopPropagation()
    e.preventDefault()

    const z = getBodyZoom()
    const orig = getRect(container)
    const startX = e.clientX
    const startY = e.clientY
    let latestW = orig.w
    let latestH = orig.h
    let moved = false

    const onMove = (ev: MouseEvent) => {
      const dw = (ev.clientX - startX) / (z * vp.k)
      const dh = (ev.clientY - startY) / (z * vp.k)
      if (!moved && Math.abs(dw) <= 2 && Math.abs(dh) <= 2) return
      moved = true
      latestW = Math.max(CANVAS_GEOM.MIN_CONTAINER_W, Math.round(orig.w + dw))
      latestH = Math.max(CANVAS_GEOM.MIN_EMPTY_CONTAINER_H, Math.round(orig.h + dh))
      setDragOverrides({ [container.id]: { w: latestW, h: latestH } })
    }

    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      setDragOverrides({})
      if (!moved) return

      const baseItem: LayoutPatchItem = {
        id: container.id,
        canvasX: orig.x,
        canvasY: orig.y,
        canvasW: latestW,
        canvasH: latestH,
      }
      const virtualNodes = applyPatchesToVirtualNodes(nodes, [baseItem])
      const ancestorPatches = computeAncestorEnvelopePatches(virtualNodes, [container.id])
      void batchLayout(mergeLayoutPatches([baseItem], ancestorPatches))
    }

    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  const commitRename = async (node: WorkspaceNode) => {
    const trimmed = renameDraft.trim()
    setRenamingId(null)
    if (trimmed && trimmed !== node.title) {
      await updateNode(node.id, { title: trimmed })
    }
  }

  const commitDesc = async (node: WorkspaceNode) => {
    const trimmed = descDraft.trim()
    setEditingDescId(null)
    if (trimmed !== (node.description || '').trim()) {
      await updateNode(node.id, { description: trimmed })
    }
  }

  const defaultScope = (): ScopeCategory => {
    const activeTab = pinnedTabs.find((t) => t.id === scopeTab)
    if (activeTab?.targetType === 'SCOPE' && activeTab.scopeCategory) return activeTab.scopeCategory
    if (activeTab?.targetType === 'NODE' && activeTab.nodeId != null) {
      return nodes.find((n) => n.id === activeTab.nodeId)?.scopeCategory ?? 'MEDIA'
    }
    return 'MEDIA'
  }

  const triggerArrange = async (mode: 'category' | 'grid' | 'horizontal' | 'vertical') => {
    setArrangeMenu(null)
    await autoArrangeCanvas(mode)
    setPendingFitSeq((s) => s + 1)
  }

  const hudLeftOffset = canvasNavOpen ? 304 : 74
  const hudRightOffset = chatOpen ? `max(336px, calc(${(canvasChatRatio * 100).toFixed(2)}% + 12px))` : '14px'

  return (
    <div className="fws-canvas-fullbleed">
      <div
        ref={viewportRef}
        className={`fws-canvas-viewport ${panning || spaceDown ? 'is-panning' : ''}`}
        onWheel={handleViewportWheel}
        onMouseDown={handleViewportMouseDown}
        onContextMenu={(e) => {
          if (e.target !== e.currentTarget) return
          e.preventDefault()
          setArrangeMenu(null)
          setContainerMenu(null)
          setResourceMenu(null)
          const world = screenToWorld(e.clientX, e.clientY)
          setBlankMenu({ screenX: e.clientX, screenY: e.clientY, worldX: Math.round(world.x), worldY: Math.round(world.y) })
        }}
      >
        <div className="fws-canvas-world" style={{ transform: `translate(${vp.x}px, ${vp.y}px) scale(${vp.k})` }}>
          {/* 1. 分层嵌套容器（按 depth 升序渲染，保证父底板在下、内层子组在上） */}
          {containers.map((c) => {
            const p = getRect(c)
            const depth = depthMap.get(c.id) ?? 0
            const isSeq = c.nodeType === 'SEQUENCE'
            const selected = selectedIds.includes(c.id)
            const isDragging = draggingIds.has(c.id)
            const dropTarget = dropFeedback?.action === 'move_in' && dropFeedback.targetParentId === c.id
            const childCount = containerCountMap.get(c.id) ?? 0
            const hasDesc = Boolean((c.description || '').trim())
            const depthClass = depth === 0 ? 'is-depth-0' : depth === 1 ? 'is-depth-1' : 'is-depth-2'
            const zIndex = isDragging ? 52 + depth : 2 + depth * 2

            return (
              <div
                key={c.id}
                className={`fws-cnode-container ${depthClass} ${isSeq ? 'is-sequence' : ''} ${selected ? 'is-selected' : ''} ${dropTarget ? 'is-drop-target' : ''} ${isDragging ? 'is-dragging' : ''}`}
                style={{ left: p.x, top: p.y, width: p.w, height: p.h, zIndex }}
                onMouseDown={(e) => {
                  if (spaceDown || e.button === 1) {
                    startPanning(e)
                    return
                  }
                  if (e.button === 0 && e.target === e.currentTarget) {
                    e.stopPropagation()
                    toggleSelectId(c.id, e.metaKey || e.ctrlKey || e.shiftKey)
                  }
                }}
                onContextMenu={(e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  setArrangeMenu(null)
                  setBlankMenu(null)
                  setResourceMenu(null)
                  setContainerMenu({ x: e.clientX, y: e.clientY, node: c })
                }}
              >
                <div
                  className="fws-cnode-container-head"
                  onMouseDown={(e) => startDragNode(e, c)}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, flex: 1 }}>
                    {isSeq ? (
                      <ListOrdered size={13.5} style={{ color: 'var(--ws-accent)', flexShrink: 0 }} />
                    ) : (
                      <Folder size={13.5} style={{ color: 'var(--ws-amber)', flexShrink: 0 }} />
                    )}
                    {renamingId === c.id ? (
                      <input
                        className="fws-list-group-rename-input"
                        style={{ flex: 1, minWidth: 60 }}
                        autoFocus
                        value={renameDraft}
                        onMouseDown={(e) => e.stopPropagation()}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        onBlur={() => void commitRename(c)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void commitRename(c)
                          if (e.key === 'Escape') setRenamingId(null)
                        }}
                      />
                    ) : (
                      <span
                        className="fws-cnode-container-title"
                        title="双击重命名，拖动标题栏移动整组"
                        onDoubleClick={(e) => {
                          e.stopPropagation()
                          setRenamingId(c.id)
                          setRenameDraft(c.title)
                        }}
                      >
                        {c.title}
                      </span>
                    )}
                    <span className="fws-cnode-count">{childCount}</span>
                    {isSeq && <span className="fws-badge is-seq">序列</span>}
                  </div>

                  <div style={{ display: 'flex', gap: 2, flexShrink: 0 }} onMouseDown={(e) => e.stopPropagation()}>
                    <button
                      className="fws-btn is-sm is-square"
                      title="更多操作"
                      onClick={(e) => {
                        e.stopPropagation()
                        const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
                        setArrangeMenu(null)
                        setBlankMenu(null)
                        setResourceMenu(null)
                        setContainerMenu({ x: rect.right, y: rect.bottom + 4, node: c, alignRight: true })
                      }}
                    >
                      <MoreHorizontal size={13} />
                    </button>
                  </div>
                </div>

                {/* 内联描述说明（支持双击直接编辑，与列表视图统一） */}
                {editingDescId === c.id ? (
                  <div className="fws-cnode-container-desc is-editing" onMouseDown={(e) => e.stopPropagation()}>
                    <textarea
                      className="fws-cnode-desc-textarea"
                      rows={3}
                      autoFocus
                      value={descDraft}
                      placeholder="添加分组或镜头设定说明..."
                      onChange={(e) => setDescDraft(e.target.value)}
                      onBlur={() => void commitDesc(c)}
                      onKeyDown={(e) => {
                        if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') void commitDesc(c)
                        if (e.key === 'Escape') setEditingDescId(null)
                      }}
                    />
                  </div>
                ) : hasDesc ? (
                  <div
                    className="fws-cnode-container-desc"
                    title={`${c.description}\n（双击编辑说明）`}
                    onMouseDown={(e) => e.stopPropagation()}
                    onDoubleClick={(e) => {
                      e.stopPropagation()
                      setEditingDescId(c.id)
                      setDescDraft(c.description || '')
                    }}
                  >
                    {c.description}
                  </div>
                ) : null}

                {childCount === 0 && !hasDesc && (
                  <div className="fws-cnode-container-empty">
                    拖入资源至此，或右键新建
                  </div>
                )}

                {/* 容器右下角自由缩放手柄 */}
                <div
                  className="fws-cnode-resize-handle"
                  title="拖动调整容器尺寸"
                  onMouseDown={(e) => startResizeContainer(e, c)}
                />
              </div>
            )
          })}

          {/* 2. 具体资源叶节点（图片/视频/音频/文档/3D/剪辑） */}
          {leafNodes.map((node) => {
            const p = getRect(node)
            const depth = depthMap.get(node.id) ?? 0
            const primary = getPrimaryTake(node)
            const selected = selectedIds.includes(node.id)
            const isDragging = draggingIds.has(node.id)
            const zIndex = isDragging ? 64 + depth : selected ? 36 + depth : 20 + depth

            return (
              <div
                key={node.id}
                className={`fws-cnode-card ${selected ? 'is-selected' : ''} ${isDragging ? 'is-dragging' : ''}`}
                style={{ left: p.x, top: p.y, width: p.w, height: p.h, zIndex }}
                onMouseDown={(e) => startDragNode(e, node)}
                onDoubleClick={(e) => {
                  e.stopPropagation()
                  openPreview(node.id)
                }}
                onContextMenu={(e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  setArrangeMenu(null)
                  setBlankMenu(null)
                  setContainerMenu(null)
                  setResourceMenu({ x: e.clientX, y: e.clientY, node, take: primary ?? undefined })
                }}
              >
                <div style={{ flex: 1, minHeight: 0, background: 'var(--ws-stage-matte)', position: 'relative', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  {primary && primary.status === 'GENERATING' ? (
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, color: 'var(--ws-accent)' }}>
                      <Loader2 size={20} className="fws-spin" />
                      <span style={{ fontSize: 11 }}>AI 生成中…</span>
                    </div>
                  ) : primary && primary.url && primary.status === 'READY' ? (
                    primary.kind === 'VIDEO' ? (
                      <video src={primary.url} muted preload="metadata" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : primary.kind === 'AUDIO' || primary.kind === 'MUSIC' ? (
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, color: 'var(--ws-accent)' }}>
                        <Music size={26} />
                        <span style={{ fontSize: 11, color: 'var(--ws-text-2)' }}>音频素材</span>
                      </div>
                    ) : (
                      <img src={primary.url} alt={node.title} draggable={false} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    )
                  ) : node.nodeType === 'DOCUMENT' ? (
                    <div style={{ padding: '10px 12px', width: '100%', height: '100%', overflow: 'hidden', display: 'flex', flexDirection: 'column', gap: 5 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 5, color: 'var(--ws-accent)', fontWeight: 600, fontSize: 11.5, flexShrink: 0 }}>
                        <FileText size={12.5} /> Markdown 文档
                      </div>
                      <div
                        style={{
                          fontSize: 11.5,
                          color: 'var(--ws-text-2)',
                          lineHeight: 1.5,
                          display: '-webkit-box',
                          WebkitLineClamp: 5,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden',
                        }}
                      >
                        {String(node.content?.markdown || node.description || '双击阅读或编辑...').replace(/[#*`]/g, '')}
                      </div>
                    </div>
                  ) : node.nodeType === 'SCENE_3D' ? (
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, color: 'var(--ws-sky)' }}>
                      <Box size={26} />
                      <span style={{ fontSize: 11.5 }}>3D 导演台</span>
                    </div>
                  ) : node.nodeType === 'EDIT' ? (
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, color: 'var(--ws-accent)' }}>
                      <Film size={26} />
                      <span style={{ fontSize: 11.5 }}>双击打开剪辑台</span>
                    </div>
                  ) : (
                    <div style={{ padding: 12, fontSize: 11.5, color: 'var(--ws-text-3)', textAlign: 'center' }}>
                      {node.description ? node.description.slice(0, 65) : '双击预览或上传素材'}
                    </div>
                  )}

                  {node.takes.length > 1 && (
                    <span className="fws-badge fws-mono" style={{ position: 'absolute', top: 6, left: 6, background: 'rgba(10,11,13,0.72)', color: '#eef1f5', borderColor: 'rgba(255,255,255,0.12)' }}>
                      {node.takes.length} 版
                    </span>
                  )}
                  {node.favoriteTakeId && (
                    <span className="fws-take-heart is-fav" style={{ pointerEvents: 'none' }}>
                      <Heart size={10} fill="currentColor" />
                    </span>
                  )}
                </div>

                <div style={{ height: 38, padding: '0 9px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, borderTop: '1px solid var(--ws-border-subtle)' }}>
                  <span style={{ fontWeight: 500, fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {node.title}
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 2, flexShrink: 0 }} onMouseDown={(e) => e.stopPropagation()}>
                    <button
                      className="fws-btn is-sm is-square"
                      style={{ width: 24, height: 24 }}
                      title="预览"
                      onClick={() => openPreview(node.id)}
                    >
                      <Maximize2 size={11.5} />
                    </button>
                    <button
                      className="fws-btn is-sm is-square"
                      style={{ width: 24, height: 24 }}
                      title="更多操作"
                      onClick={(e) => {
                        e.stopPropagation()
                        const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
                        setArrangeMenu(null)
                        setBlankMenu(null)
                        setContainerMenu(null)
                        setResourceMenu({ x: rect.right, y: rect.bottom + 4, node, take: primary ?? undefined })
                      }}
                    >
                      <MoreHorizontal size={12} />
                    </button>
                  </div>
                </div>
              </div>
            )
          })}

        {/* 3. 拖入/拖出容器实时状态提示浮标 */}
          {dropFeedback && (
            <div
              className={`fws-cnode-drop-pill ${dropFeedback.action === 'move_out' ? 'is-out' : 'is-in'}`}
              style={{ left: dropFeedback.x, top: dropFeedback.y, zIndex: 90 }}
            >
              {dropFeedback.action === 'move_in'
                ? `松开移入「${dropFeedback.targetTitle || '容器'}」`
                : '松开移出至画布顶层'}
            </div>
          )}
        </div>
      </div>

      {marquee && (
        <div
          className="fws-canvas-marquee"
          style={{
            left: Math.min(marquee.x1, marquee.x2),
            top: Math.min(marquee.y1, marquee.y2),
            width: Math.abs(marquee.x2 - marquee.x1),
            height: Math.abs(marquee.y2 - marquee.y1),
          }}
        />
      )}

      {/* 画布底部统一液态玻璃控制条（独立于 viewport 滚动层外，永远稳固贴底） */}
      <div
        className="fws-canvas-hud-dock"
        style={{ left: hudLeftOffset, right: hudRightOffset }}
      >
        <div className="fws-glass-pill" style={{ position: 'relative', pointerEvents: 'auto', maxWidth: '100%' }}>
          <button className="fws-btn is-sm is-square" onClick={() => setVp((c) => ({ ...c, k: Math.max(0.2, +(c.k - 0.12).toFixed(2)) }))} title="缩小">
            <ZoomOut size={13.5} />
          </button>
          <span className="fws-mono" style={{ fontSize: 11.5, minWidth: 38, textAlign: 'center', color: 'var(--ws-text-1)' }}>
            {Math.round(vp.k * 100)}%
          </span>
          <button className="fws-btn is-sm is-square" onClick={() => setVp((c) => ({ ...c, k: Math.min(2.2, +(c.k + 0.12).toFixed(2)) }))} title="放大">
            <ZoomIn size={13.5} />
          </button>
          <button className="fws-pill" onClick={fitView} title="适应全图 (Ctrl+0)">
            适应
          </button>

          <span className="fws-hud-sep" />

          <button className="fws-btn is-sm is-square" disabled={!undoStack.length} onClick={() => void undo()} title="撤销 (Ctrl+Z)">
            <Undo2 size={13} />
          </button>
          <button className="fws-btn is-sm is-square" disabled={!redoStack.length} onClick={() => void redo()} title="重做 (Ctrl+Shift+Z)">
            <Redo2 size={13} />
          </button>

          <button
            className="fws-pill"
            onClick={(e) => {
              e.stopPropagation()
              if (arrangeMenu) {
                setArrangeMenu(null)
                return
              }
              const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
              setBlankMenu(null)
              setContainerMenu(null)
              setResourceMenu(null)
              setArrangeMenu({ x: rect.right, y: rect.bottom + 6, topY: rect.top })
            }}
            title="一键整理画布排布"
          >
            <LayoutGrid size={12} /> 整理
          </button>

          <button
            className="fws-btn is-sm is-square"
            onClick={(e) => {
              e.stopPropagation()
              const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
              const world = screenToWorld(rect.left, rect.top - 140)
              setArrangeMenu(null)
              setContainerMenu(null)
              setResourceMenu(null)
              setBlankMenu({ screenX: rect.left, screenY: rect.top - 260, worldX: Math.round(world.x), worldY: Math.round(world.y) })
            }}
            title="在画布新建容器或上传"
          >
            <Plus size={13.5} />
          </button>
        </div>
      </div>

      {/* 底部「整理」菜单（fixed 定位 + 自动避让视口边界，与右侧对话和已选条零重叠） */}
      {arrangeMenu && (() => {
        const pos = clampFixedMenuPos({
          anchorX: arrangeMenu.x,
          anchorY: arrangeMenu.y,
          anchorTopY: arrangeMenu.topY,
          menuWidth: 196,
          menuHeight: 164,
          alignRight: true,
          openUpIfOverflow: true,
        })
        return (
          <>
            <div style={{ position: 'fixed', inset: 0, zIndex: 190 }} onClick={() => setArrangeMenu(null)} />
            <div className="fws-menu" style={{ left: pos.left, top: pos.top, width: 196 }}>
              <button className="fws-menu-item" onClick={() => void triggerArrange('category')}>
                纵向分区整理（推荐）
              </button>
              <button className="fws-menu-item" onClick={() => void triggerArrange('grid')}>
                紧凑多列看板排列
              </button>
              <button className="fws-menu-item" onClick={() => void triggerArrange('horizontal')}>
                水平分区一字排开
              </button>
              <button className="fws-menu-item" onClick={() => void triggerArrange('vertical')}>
                单列垂直紧凑排列
              </button>
            </div>
          </>
        )
      })()}

      {/* 空白画布右键菜单 / 底部新建菜单（已收敛移除旧 ASSET 槽位项与整理入口） */}
      {blankMenu && (() => {
        const pos = clampFixedMenuPos({
          anchorX: blankMenu.screenX,
          anchorY: blankMenu.screenY,
          menuWidth: 196,
          menuHeight: 232,
        })
        return (
          <>
            <div style={{ position: 'fixed', inset: 0, zIndex: 190 }} onClick={() => setBlankMenu(null)} />
            <div className="fws-menu" style={{ left: pos.left, top: pos.top }}>
              <button className="fws-menu-item" onClick={() => { setBlankMenu(null); void createNode({ nodeType: 'GROUP', scopeCategory: defaultScope(), title: '新建分组', canvasX: blankMenu.worldX, canvasY: blankMenu.worldY }) }}>
                <FolderPlus size={14} /> 新建分组
              </button>
              <button className="fws-menu-item" onClick={() => { setBlankMenu(null); void createNode({ nodeType: 'SEQUENCE', scopeCategory: 'STORYBOARD', title: '新建分镜序列', canvasX: blankMenu.worldX, canvasY: blankMenu.worldY }) }}>
                <ListOrdered size={14} /> 新建分镜序列
              </button>
              <button className="fws-menu-item" onClick={() => { setBlankMenu(null); void createNode({ nodeType: 'DOCUMENT', scopeCategory: 'DOC', title: '新建文档', canvasX: blankMenu.worldX, canvasY: blankMenu.worldY }) }}>
                <FileText size={14} /> 新建空白文档
              </button>
              <button className="fws-menu-item" onClick={() => { setBlankMenu(null); void createNode({ nodeType: 'SCENE_3D', scopeCategory: 'MEDIA', title: '新建 3D 场景', canvasX: blankMenu.worldX, canvasY: blankMenu.worldY }) }}>
                <Box size={14} /> 新建 3D 场景
              </button>
              <button className="fws-menu-item" onClick={() => { setBlankMenu(null); void createNode({ nodeType: 'EDIT', scopeCategory: 'EDIT', title: '新建剪辑', canvasX: blankMenu.worldX, canvasY: blankMenu.worldY }) }}>
                <Film size={14} /> 新建空白剪辑
              </button>
              <div className="fws-menu-sep" />
              <button
                className="fws-menu-item"
                onClick={() => {
                  setBlankMenu(null)
                  uploadTargetParentRef.current = null
                  fileInputRef.current?.click()
                }}
              >
                <Upload size={14} /> 上传本地文件
              </button>
            </div>
          </>
        )
      })()}

      {/* 容器右键 / 更多菜单 */}
      {containerMenu && (() => {
        const c = containerMenu.node
        const pos = clampFixedMenuPos({
          anchorX: containerMenu.x,
          anchorY: containerMenu.y,
          menuWidth: 204,
          menuHeight: 452,
          alignRight: containerMenu.alignRight,
        })
        return (
          <>
            <div style={{ position: 'fixed', inset: 0, zIndex: 190 }} onClick={() => setContainerMenu(null)} />
            <div className="fws-menu" style={{ left: pos.left, top: pos.top, width: 204, maxHeight: 'calc(100vh / 1.2 - 20px)', overflowY: 'auto' }}>
              <button
                className="fws-menu-item"
                onClick={() => {
                  setContainerMenu(null)
                  void autoArrangeContainer(c.id)
                }}
              >
                <LayoutGrid size={14} /> 整理此容器内部
              </button>
              <button
                className="fws-menu-item"
                onClick={() => {
                  setContainerMenu(null)
                  setRenamingId(c.id)
                  setRenameDraft(c.title)
                }}
              >
                <Pencil size={14} /> 重命名
              </button>
              <button
                className="fws-menu-item"
                onClick={() => {
                  setContainerMenu(null)
                  setEditingDescId(c.id)
                  setDescDraft(c.description || '')
                }}
              >
                <FileText size={14} /> 编辑说明文案
              </button>
              <div className="fws-menu-sep" />
              <button
                className="fws-menu-item"
                onClick={() => {
                  setContainerMenu(null)
                  void createNode({ parentId: c.id, nodeType: 'GROUP', scopeCategory: c.scopeCategory, title: '新建分组' })
                }}
              >
                <FolderPlus size={14} /> 新建子分组
              </button>
              <button
                className="fws-menu-item"
                onClick={() => {
                  setContainerMenu(null)
                  void createNode({ parentId: c.id, nodeType: 'SEQUENCE', scopeCategory: c.scopeCategory, title: '新建序列' })
                }}
              >
                <ListOrdered size={14} /> 新建子序列
              </button>
              <button
                className="fws-menu-item"
                onClick={() => {
                  setContainerMenu(null)
                  void createNode({ parentId: c.id, nodeType: 'DOCUMENT', scopeCategory: c.scopeCategory, title: '新建文档' })
                }}
              >
                <FileText size={14} /> 新建文档
              </button>
              <button
                className="fws-menu-item"
                onClick={() => {
                  setContainerMenu(null)
                  uploadTargetParentRef.current = c.id
                  fileInputRef.current?.click()
                }}
              >
                <Upload size={14} /> 上传文件至此分组
              </button>
              <div className="fws-menu-sep" />
              <button
                className="fws-menu-item"
                onClick={() => {
                  setContainerMenu(null)
                  addNodesToChat([c.id])
                }}
              >
                <MessageSquarePlus size={14} /> 添加到对话
              </button>
              <button
                className="fws-menu-item"
                onClick={() => {
                  setContainerMenu(null)
                  startNewChatWithNodes([c.id], c.title)
                }}
              >
                <MessagesSquare size={14} /> 由此开启新会话
              </button>
              <button
                className="fws-menu-item"
                onClick={() => {
                  setContainerMenu(null)
                  void addNodesToTimeline([c.id])
                }}
              >
                <Film size={14} /> 整组加入剪辑台
              </button>
              {c.parentId != null && (
                <button
                  className="fws-menu-item"
                  onClick={() => {
                    setContainerMenu(null)
                    void updateNode(c.id, { clearParent: true })
                  }}
                >
                  <ArrowUpRight size={14} /> 移出至画布顶层
                </button>
              )}
              <div className="fws-menu-sep" />
              <button
                className="fws-menu-item is-danger"
                onClick={() => {
                  setContainerMenu(null)
                  openConfirm({
                    title: `确认删除「${c.title}」`,
                    message: '确定要删除该容器吗？其内部的所有子分组与资源也会一并删除，删除后无法恢复。',
                    confirmLabel: '确认删除',
                    danger: true,
                    onConfirm: () => deleteNodes([c.id]),
                  })
                }}
              >
                <Trash2 size={14} /> 删除
              </button>
            </div>
          </>
        )
      })()}

      {/* 统一的具体资源节点右键菜单 */}
      <ResourceContextMenu menu={resourceMenu} onClose={() => setResourceMenu(null)} />

      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/*,video/*,audio/*"
        style={{ display: 'none' }}
        onChange={(e) => {
          const files = Array.from(e.target.files || [])
          const targetParent = uploadTargetParentRef.current
          uploadTargetParentRef.current = null
          if (files.length) void uploadMediaFiles(files, targetParent != null ? { parentId: targetParent } : undefined)
          e.target.value = ''
        }}
      />
    </div>
  )
}
