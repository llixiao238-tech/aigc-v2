import React, { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import {
  Bookmark,
  Box,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  Filter,
  Heart,
  ListChecks,
  MessageSquarePlus,
  Minus,
  Play,
  Plus,
  Quote,
  Redo2,
  Scan,
  Search,
  Settings,
  Trash2,
  Undo2,
} from 'lucide-react'
import { api } from '../../api/client'
import {
  MODALITY_COLOR,
  findToolById,
  getToolMenuGroups,
  type ModalityKind,
  type ToolMenuModality,
} from './atomicTools'
import {
  ModelBrandIcon,
  getModelsForTool,
} from './modelCatalog'
import { getFixedViewport, toFixedCoord } from './menuPosition'
import ModelSpecCard from './ModelSpecCard'
import WorkflowToolNodeBody from './WorkflowToolNodeBody'
import {
  getNodeModality,
  isContainerType,
  type WorkflowNode,
  type WorkspaceNode,
} from './types'
import { useWorkspaceStore } from './workspaceStore'
import { useWorkflowStore } from './workflowStore'
import { FolderSvg, ModalityIcon } from './MaterialPanel'

interface AvailableModelLite {
  id: string
  name: string
  modality: string
}

interface AddNodeMenuState {
  x: number
  y: number
  anchor: 'cursor' | 'above'
  sourceWfNodeId: string | null
  pos: { x: number; y: number } | null
  activeModality: ToolMenuModality | null
  activeToolId: string | null
  hoveredModelId: string | null
}

interface NodeCtxMenuState {
  nodeId: string
  x: number
  y: number
  flyout: 'group' | 'save' | null
}

const CAM_MIN_SCALE = 0.3
const CAM_MAX_SCALE = 1.6
const clampScale = (s: number) => Math.min(CAM_MAX_SCALE, Math.max(CAM_MIN_SCALE, s))
const GRID_STEP = 22
const MM_W = 176
const MM_H = 112

/** 节点未挂载到 DOM 时的估算尺寸 */
const nodeFallbackSize = (n: WorkflowNode) => ({
  w: n.type === 'tool' ? 328 : 256,
  h: n.type === 'tool' ? 262 : n.type === 'source' ? 172 : 150,
})

const measureNode = (n: WorkflowNode) => {
  const el = document.getElementById(`wfnode_${n.id}`)
  const fb = nodeFallbackSize(n)
  return { w: el?.offsetWidth || fb.w, h: el?.offsetHeight || fb.h }
}

/**
 * 视口像素（clientX / getBoundingClientRect）→ 元素本地布局像素（offsetWidth / 相机平移量）。
 * 两套坐标之间隔着 body 的 CSS zoom（index.css 里 zoom: 1.2）以及祖先 transform 缩放，
 * 这里直接实测两者比值 k，换算时统一除以 k，线头、节点拖拽、平移才不会整体偏离鼠标。
 */
const localPoint = (el: HTMLElement, clientX: number, clientY: number) => {
  const r = el.getBoundingClientRect()
  const k = el.offsetWidth > 0 ? r.width / el.offsetWidth : 1
  return { x: (clientX - r.left) / k, y: (clientY - r.top) / k, k }
}

/**
 * 全项目单画布工作流（自由分组 · 折叠跨组连线收敛 · Krea×Pika 节点 · 零脏标记）
 */
export default function WorkflowCanvasView() {
  const navigate = useNavigate()
  const { projectId, nodes: materialNodes, addNodesToChat, startNewChatWithNodes, toggleTimeline } = useWorkspaceStore()
  const {
    topMode,
    workflowChat,
    asideOpen,
    asideTab,
    wfNodes,
    wfEdges,
    wfGroups,
    wfCam,
    wfUndoStack,
    wfRedoStack,
    globalSpecInject,
    collapsedGroups,
    selectedWfNodeIds,
    expandedWfNodeId,
    focusWfNodeId,
    focusWfNodeSeq,
    branchPrompt,
    setAsideOpen,
    setAsideTab,
    setWfCam,
    setGlobalSpecInject,
    setSelectedWfNodeIds,
    setExpandedWfNodeId,
    focusWfNode,
    undoWorkflow,
    redoWorkflow,
    addSourceNodeFromMaterial,
    swapSourceNodeMaterial,
    appendToolNode,
    updateWfNodeParams,
    pickRefForToolNode,
    toggleWfNodeSettings,
    toggleWfNodeLiked,
    moveWfNodes,
    connectWfEdge,
    deleteWfEdge,
    duplicateWfNode,
    deleteWfNodes,
    copySelectedWfNodes,
    pasteWfNodes,
    groupSelectedWfNodes,
    renameWfGroup,
    toggleWfGroupCollapse,
    ungroupWfGroup,
    moveWfNodeToGroup,
    requestRunWfToolNode,
    cancelWfToolNode,
    saveWfNodeToMaterial,
    locateMaterial,
    openPreviewModal,
    closeBranchPrompt,
    setWorkflowChat,
    showToast,
  } = useWorkflowStore()

  const layerRef = useRef<HTMLDivElement>(null)
  /** 视口坐标 → 画布层本地坐标（含 zoom 换算），层不存在时原样返回 */
  const layerPoint = (clientX: number, clientY: number) => {
    const layer = layerRef.current
    return layer ? localPoint(layer, clientX, clientY) : { x: clientX, y: clientY, k: 1 }
  }
  const [panning, setPanning] = useState(false)
  const [nodeDragging, setNodeDragging] = useState(false)
  const [glide, setGlide] = useState(false)
  const glideTimerRef = useRef<number | undefined>(undefined)
  const [viewport, setViewport] = useState({ w: 1200, h: 720 })
  const initialMountRef = useRef(true)
  const [spacePan, setSpacePan] = useState(false)
  const minimapDragRef = useRef(false)
  // 连线草稿：状态只保存「从哪个节点拉出」，几何走 ref + 直接写 SVG 属性，避免每次 mousemove 重渲染整块画布
  const [draftWireFromId, setDraftWireFromId] = useState<string | null>(null)
  const draftWireGeoRef = useRef<{ x1: number; y1: number; x2: number; y2: number } | null>(null)
  const draftPathRef = useRef<SVGPathElement | null>(null)
  const draftTipRef = useRef<SVGCircleElement | null>(null)
  const draftTipRingRef = useRef<SVGCircleElement | null>(null)
  const [marquee, setMarquee] = useState<{ x: number; y: number; w: number; h: number } | null>(null)
  const [pulseNodeId, setPulseNodeId] = useState<string | null>(null)
  const [draggingPickMat, setDraggingPickMat] = useState<WorkspaceNode | null>(null)
  const [measureTick, setMeasureTick] = useState(0)

  // 左侧抽屉搜索与筛选
  const [asideSearch, setAsideSearch] = useState('')
  const [asideCollapsed, setAsideCollapsed] = useState<Record<string, boolean>>({})
  const [filterOpen, setFilterOpen] = useState(false)
  const [filterPos, setFilterPos] = useState<{ left: number; top: number }>({ left: 224, top: 108 })
  const filterBtnRef = useRef<HTMLButtonElement>(null)
  const [outlineRole, setOutlineRole] = useState<'ALL' | 'TOOL' | 'INPUT'>('ALL')
  const [outlineStatus, setOutlineStatus] = useState<'ALL' | 'TODO' | 'UNSAVED' | 'SAVED'>('ALL')
  const [outlineKind, setOutlineKind] = useState<'ALL' | ModalityKind>('ALL')
  const [pickScope, setPickScope] = useState<'ALL' | 'NOT_ON_CANVAS'>('ALL')
  const [pickKind, setPickKind] = useState<'ALL' | ModalityKind>('ALL')

  // 菜单与涂抹浮层
  const [addMenu, setAddMenu] = useState<AddNodeMenuState | null>(null)
  const [nodeMenu, setNodeMenu] = useState<NodeCtxMenuState | null>(null)
  const [spatialPaintNodeId, setSpatialPaintNodeId] = useState<string | null>(null)
  const paintCanvasRef = useRef<HTMLCanvasElement>(null)
  const paintingRef = useRef(false)

  // 平台可用真实模型目录（按模态分组，直接作为工具节点的模型下拉源）
  const [modelCatalog, setModelCatalog] = useState<Record<'image' | 'video' | 'threed' | 'text' | 'audio', string[]>>({
    image: ['qwen-image', 'doubao-seedream-5-0-260128'],
    video: ['MiniMax-H3', 'doubao-seedance-2-0-260128', 'wan3.0-video'],
    threed: ['hy-3d-3.0', 'hy-3d-3.1'],
    text: ['deepseek-v4.1-flash', 'doubao-seed-2.0-mini'],
    audio: [],
  })

  useEffect(() => {
    if (!projectId) return
    api<{
      image?: AvailableModelLite[]
      video?: AvailableModelLite[]
      threed?: AvailableModelLite[]
      text?: AvailableModelLite[]
      audio?: AvailableModelLite[]
    }>(`/api/workshop/projects/${projectId}/agent/models`)
      .then((res) => {
        setModelCatalog((prev) => ({
          image: Array.isArray(res?.image) && res.image.length ? res.image.map((m) => m.id) : prev.image,
          video: Array.isArray(res?.video) && res.video.length ? res.video.map((m) => m.id) : prev.video,
          threed: Array.isArray(res?.threed) && res.threed.length ? res.threed.map((m) => m.id) : prev.threed,
          text: Array.isArray(res?.text) && res.text.length ? res.text.map((m) => m.id) : prev.text,
          audio: Array.isArray(res?.audio) && res.audio.length ? res.audio.map((m) => m.id) : prev.audio,
        }))
      })
      .catch(() => {})
  }, [projectId])

  // 节点尺寸变化后刷新分组框与连线几何
  useEffect(() => {
    const raf = window.requestAnimationFrame(() => setMeasureTick((t) => t + 1))
    return () => window.cancelAnimationFrame(raf)
  }, [wfNodes, wfEdges, wfGroups, expandedWfNodeId, collapsedGroups, topMode])

  // 视口尺寸（小地图取景框、适应画布计算）
  useEffect(() => {
    const el = layerRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => setViewport({ w: el.clientWidth || 1200, h: el.clientHeight || 720 }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // 首屏节点错落入场只在初次载入时生效，之后新增节点立即弹入
  useEffect(() => {
    const t = window.setTimeout(() => {
      initialMountRef.current = false
    }, 900)
    return () => window.clearTimeout(t)
  }, [])

  /** 带缓动的镜头移动（聚焦、适应画布、小地图跳转、按钮缩放） */
  const glideCam = (cam: { x: number; y: number; scale: number }) => {
    window.clearTimeout(glideTimerRef.current)
    setGlide(true)
    setWfCam(cam)
    glideTimerRef.current = window.setTimeout(() => setGlide(false), 480)
  }

  const stopGlide = () => {
    window.clearTimeout(glideTimerRef.current)
    setGlide(false)
  }

  /** 以指定屏幕点为锚点缩放（默认画布中心） */
  const zoomAt = (nextScale: number, clientX?: number, clientY?: number, smooth = false) => {
    const layer = layerRef.current
    if (!layer) return
    const cam = useWorkflowStore.getState().wfCam
    const s = Number(clampScale(nextScale).toFixed(3))
    if (s === cam.scale) return
    const anchor = clientX != null && clientY != null ? layerPoint(clientX, clientY) : null
    const px = anchor ? anchor.x : layer.clientWidth / 2
    const py = anchor ? anchor.y : layer.clientHeight / 2
    const wx = (px - cam.x) / cam.scale
    const wy = (py - cam.y) / cam.scale
    const next = { scale: s, x: Math.round(px - wx * s), y: Math.round(py - wy * s) }
    if (smooth) glideCam(next)
    else setWfCam(next)
  }

  // 聚焦并高亮目标节点
  useEffect(() => {
    if (!focusWfNodeId || topMode !== 'canvas') return
    const target = wfNodes.find((n) => n.id === focusWfNodeId)
    if (!target || !layerRef.current) return
    const vw = layerRef.current.clientWidth || 1200
    const vh = layerRef.current.clientHeight || 720
    const scale = Math.max(useWorkflowStore.getState().wfCam.scale, 0.92)
    const size = measureNode(target)
    glideCam({
      scale,
      x: Math.round((vw + (asideOpen ? 290 : 0)) * 0.5 - (target.x + size.w / 2) * scale),
      y: Math.round(vh * 0.46 - (target.y + Math.min(size.h, 420) / 2) * scale),
    })
    setPulseNodeId(focusWfNodeId)
    const t = window.setTimeout(() => setPulseNodeId(null), 820)
    return () => window.clearTimeout(t)
  }, [focusWfNodeSeq, focusWfNodeId, topMode])

  useEffect(() => {
    const close = () => {
      setAddMenu(null)
      setNodeMenu(null)
      setFilterOpen(false)
    }
    window.addEventListener('click', close)
    return () => window.removeEventListener('click', close)
  }, [])

  // 画布键盘快捷键
  useEffect(() => {
    if (topMode !== 'canvas') return
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      if (target && target.closest('input, textarea, select, [contenteditable]')) return
      if (e.key === 'Escape') {
        if (addMenu || nodeMenu || filterOpen || spatialPaintNodeId) {
          setAddMenu(null)
          setNodeMenu(null)
          setFilterOpen(false)
          setSpatialPaintNodeId(null)
        } else {
          setSelectedWfNodeIds([])
          setExpandedWfNodeId(null)
        }
        return
      }
      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault()
        setSpacePan(true)
        return
      }
      if ((e.ctrlKey || e.metaKey) && e.key === '0') {
        e.preventDefault()
        zoomAt(1, undefined, undefined, true)
        return
      }
      if (!e.ctrlKey && !e.metaKey && !e.altKey && (e.key === '=' || e.key === '+')) {
        e.preventDefault()
        zoomAt(useWorkflowStore.getState().wfCam.scale + 0.14, undefined, undefined, true)
        return
      }
      if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key === '-') {
        e.preventDefault()
        zoomAt(useWorkflowStore.getState().wfCam.scale - 0.14, undefined, undefined, true)
        return
      }
      if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        fitView()
        return
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'g') {
        e.preventDefault()
        groupSelectedWfNodes()
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault()
        undoWorkflow()
      } else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) {
        e.preventDefault()
        redoWorkflow()
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c' && selectedWfNodeIds.length) {
        copySelectedWfNodes()
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') {
        pasteWfNodes()
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedWfNodeIds.length) {
        e.preventDefault()
        deleteWfNodes(selectedWfNodeIds)
      }
    }
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePan(false)
    }
    const onBlur = () => setSpacePan(false)
    window.addEventListener('keydown', onKey)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
    }
  }, [topMode, selectedWfNodeIds, addMenu, nodeMenu, filterOpen, spatialPaintNodeId])

  // 拖拽状态机（pan / nodes / wire / marquee）
  const dragRef = useRef<
    | null
    | { kind: 'pan'; sx: number; sy: number; ox: number; oy: number; moved: boolean }
    | { kind: 'nodes'; sx: number; sy: number; origins: Array<{ id: string; ox: number; oy: number }>; moved: boolean }
    | { kind: 'wire'; fromId: string; x1: number; y1: number }
    | { kind: 'marquee'; sx: number; sy: number }
  >(null)

  /** 直接改写草稿连线 SVG 属性（不经过 React），保证指针与线头同帧跟手 */
  const paintDraftWire = () => {
    const g = draftWireGeoRef.current
    const path = draftPathRef.current
    if (!g || !path) return
    const ctrl = Math.max(46, Math.abs(g.x2 - g.x1) * 0.44)
    path.setAttribute('d', `M ${g.x1} ${g.y1} C ${g.x1 + ctrl} ${g.y1}, ${g.x2 - ctrl} ${g.y2}, ${g.x2} ${g.y2}`)
    for (const tip of [draftTipRef.current, draftTipRingRef.current]) {
      if (!tip) continue
      tip.setAttribute('cx', String(g.x2))
      tip.setAttribute('cy', String(g.y2))
    }
  }

  // 拖动期间若有其他状态引发重渲染，重绘一次草稿线，防止被 React 回写成旧几何
  useEffect(() => {
    if (draftWireFromId) paintDraftWire()
  })

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const d = dragRef.current
      if (!d) return
      // 鼠标位移与相机平移量分属视口像素与本地像素两套坐标，统一按实测比值 k 换算
      const lp = layerPoint(e.clientX, e.clientY)
      if (d.kind === 'pan') {
        if (!d.moved && (Math.abs(e.clientX - d.sx) > 3 || Math.abs(e.clientY - d.sy) > 3)) {
          d.moved = true
        }
        setWfCam({ ...useWorkflowStore.getState().wfCam, x: d.ox + (e.clientX - d.sx) / lp.k, y: d.oy + (e.clientY - d.sy) / lp.k })
      } else if (d.kind === 'nodes') {
        const cam = useWorkflowStore.getState().wfCam
        const dx = (e.clientX - d.sx) / (cam.scale * lp.k)
        const dy = (e.clientY - d.sy) / (cam.scale * lp.k)
        const firstMove = !d.moved
        if (firstMove) {
          if (Math.abs(e.clientX - d.sx) < 2 && Math.abs(e.clientY - d.sy) < 2) return
          d.moved = true
          setNodeDragging(true)
        }
        moveWfNodes(
          d.origins.map((o) => ({ id: o.id, x: o.ox + dx, y: o.oy + dy })),
          firstMove,
        )
      } else if (d.kind === 'wire' && layerRef.current) {
        const cam = useWorkflowStore.getState().wfCam
        const x2 = (lp.x - cam.x) / cam.scale
        const y2 = (lp.y - cam.y) / cam.scale
        draftWireGeoRef.current = { x1: d.x1, y1: d.y1, x2, y2 }
        paintDraftWire()
      } else if (d.kind === 'marquee') {
        setMarquee({
          x: toFixedCoord(Math.min(e.clientX, d.sx)),
          y: toFixedCoord(Math.min(e.clientY, d.sy)),
          w: toFixedCoord(Math.abs(e.clientX - d.sx)),
          h: toFixedCoord(Math.abs(e.clientY - d.sy)),
        })
      }
    }

    const onUp = (e: MouseEvent) => {
      minimapDragRef.current = false
      const d = dragRef.current
      if (!d) return
      if (d.kind === 'pan' && !d.moved) {
        setSelectedWfNodeIds([])
        setExpandedWfNodeId(null)
      } else if (d.kind === 'wire') {
        draftWireGeoRef.current = null
        setDraftWireFromId(null)
      } else if (d.kind === 'marquee') {
        const left = Math.min(e.clientX, d.sx)
        const right = Math.max(e.clientX, d.sx)
        const top = Math.min(e.clientY, d.sy)
        const bottom = Math.max(e.clientY, d.sy)
        setMarquee(null)
        const picked: string[] = []
        for (const n of useWorkflowStore.getState().wfNodes) {
          const el = document.getElementById(`wfnode_${n.id}`)
          if (!el) continue
          const nr = el.getBoundingClientRect()
          if (nr.left < right && nr.right > left && nr.top < bottom && nr.bottom > top) {
            picked.push(n.id)
          }
        }
        if (picked.length) {
          setSelectedWfNodeIds(picked)
          showToast(`已框选 ${picked.length} 个节点（按 Ctrl+G 可成自由分组）`)
        }
      }
      setPanning(false)
      setNodeDragging(false)
      dragRef.current = null
    }

    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    return () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
  }, [])

  const hiddenNodeIds = useMemo(() => {
    const s = new Set<string>()
    wfGroups.forEach((g) => {
      if (collapsedGroups[g.id]) g.nodeIds.forEach((id) => s.add(id))
    })
    return s
  }, [wfGroups, collapsedGroups])

  const visibleNodes = useMemo(() => wfNodes.filter((n) => !hiddenNodeIds.has(n.id)), [wfNodes, hiddenNodeIds])

  /** 适应画布：把全部可见节点收进视口（避开左侧抽屉与底部控制条） */
  const fitView = () => {
    const layer = layerRef.current
    if (!layer) return
    const st = useWorkflowStore.getState()
    const hidden = new Set<string>()
    st.wfGroups.forEach((g) => {
      if (st.collapsedGroups[g.id]) g.nodeIds.forEach((id) => hidden.add(id))
    })
    const ns = st.wfNodes.filter((n) => !hidden.has(n.id))
    if (!ns.length) {
      glideCam({ x: 82, y: 62, scale: 0.92 })
      return
    }
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    ns.forEach((n) => {
      const { w, h } = measureNode(n)
      minX = Math.min(minX, n.x)
      minY = Math.min(minY, n.y - 24)
      maxX = Math.max(maxX, n.x + w)
      maxY = Math.max(maxY, n.y + h)
    })
    const vw = layer.clientWidth || 1200
    const vh = layer.clientHeight || 720
    const leftInset = st.asideOpen ? 312 : 40
    const topInset = 40
    const availW = Math.max(240, vw - leftInset - 40)
    const availH = Math.max(200, vh - topInset - 96)
    const bw = Math.max(1, maxX - minX)
    const bh = Math.max(1, maxY - minY)
    const s = Number(clampScale(Math.min(availW / bw, availH / bh, 1.05)).toFixed(3))
    glideCam({
      scale: s,
      x: Math.round(leftInset + (availW - bw * s) / 2 - minX * s),
      y: Math.round(topInset + (availH - bh * s) / 2 - minY * s),
    })
  }

  // 滚轮以光标为锚点缩放；触控板横向滑动 / Shift+滚轮平移（原生非 passive 监听，阻止浏览器整页缩放）
  useEffect(() => {
    const el = layerRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      if (useWorkflowStore.getState().topMode !== 'canvas') return
      const target = e.target as HTMLElement | null
      if (target && target.closest('.wf-aside-drawer, .krea-prompt-box, .ctx-menu, .wf-minimap')) return
      e.preventDefault()
      stopGlide()
      const cam = useWorkflowStore.getState().wfCam
      const horizontalSwipe = !e.ctrlKey && Math.abs(e.deltaX) > Math.abs(e.deltaY) * 1.2
      if (e.shiftKey || horizontalSwipe) {
        const dx = horizontalSwipe ? e.deltaX : e.deltaY
        const dy = horizontalSwipe ? e.deltaY : 0
        setWfCam({ ...cam, x: Math.round(cam.x - dx), y: Math.round(cam.y - dy) })
        return
      }
      const delta = Math.max(-120, Math.min(120, e.deltaY * (e.deltaMode === 1 ? 16 : 1)))
      const factor = Math.exp(-delta * (e.ctrlKey ? 0.006 : 0.0016))
      zoomAt(cam.scale * factor, e.clientX, e.clientY)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  // 小地图：按节点 + 当前视口的包围盒自适应取景
  const minimap = useMemo(() => {
    void measureTick
    const vx = -wfCam.x / wfCam.scale
    const vy = -wfCam.y / wfCam.scale
    const vW = viewport.w / wfCam.scale
    const vH = viewport.h / wfCam.scale
    let minX = vx
    let minY = vy
    let maxX = vx + vW
    let maxY = vy + vH
    const rects = visibleNodes.map((n) => {
      const { w, h } = measureNode(n)
      minX = Math.min(minX, n.x)
      minY = Math.min(minY, n.y)
      maxX = Math.max(maxX, n.x + w)
      maxY = Math.max(maxY, n.y + h)
      return { id: n.id, x: n.x, y: n.y, w, h, color: n.color }
    })
    const pad = 10
    const bw = Math.max(1, maxX - minX)
    const bh = Math.max(1, maxY - minY)
    const s = Math.min((MM_W - pad * 2) / bw, (MM_H - pad * 2) / bh)
    const ox = pad + (MM_W - pad * 2 - bw * s) / 2 - minX * s
    const oy = pad + (MM_H - pad * 2 - bh * s) / 2 - minY * s
    return { s, ox, oy, rects, view: { x: vx * s + ox, y: vy * s + oy, w: vW * s, h: vH * s } }
  }, [visibleNodes, wfCam, viewport, measureTick])

  const openAddMenuAt = (
    e: React.MouseEvent,
    sourceWfNodeId: string | null,
    customPos?: { x: number; y: number } | null,
    mode: 'context' | 'button' | 'hud' = 'button',
  ) => {
    e.stopPropagation()
    let pos = customPos ?? null
    if (!pos && !sourceWfNodeId && layerRef.current) {
      pos = {
        x: Math.round((layerRef.current.clientWidth * 0.5 - wfCam.x) / wfCam.scale) - 164,
        y: Math.round((layerRef.current.clientHeight * 0.5 - wfCam.y) / wfCam.scale) - 110,
      }
    }
    const srcNode = sourceWfNodeId ? wfNodes.find((n) => n.id === sourceWfNodeId) : null
    const groups = getToolMenuGroups(srcNode?.kind ?? null)
    const firstGroup = groups[0] ?? null
    const firstTool = firstGroup?.sections[0]?.items[0] ?? null
    const btnRect = mode !== 'context' ? (e.currentTarget as HTMLElement).getBoundingClientRect() : null
    const anchorX =
      mode === 'context'
        ? e.clientX
        : mode === 'hud' && btnRect
          ? btnRect.left
          : btnRect
            ? btnRect.right + 6
            : e.clientX
    const anchorY =
      mode === 'context'
        ? e.clientY
        : mode === 'hud' && btnRect
          ? btnRect.top
          : btnRect
            ? btnRect.top
            : e.clientY
    setNodeMenu(null)
    setFilterOpen(false)
    // 锚点是视口像素，菜单走 body 内 fixed 定位（body 带 zoom），先换算再夹取才不会偏离鼠标
    setAddMenu({
      x: toFixedCoord(anchorX),
      y: toFixedCoord(anchorY),
      anchor: mode === 'hud' ? 'above' : 'cursor',
      sourceWfNodeId,
      pos,
      activeModality: firstGroup?.modality ?? 'IMAGE',
      activeToolId: firstTool && firstTool.tier !== 'L0' ? firstTool.id : null,
      hoveredModelId: null,
    })
  }

  const getEdgeEndpoint = (nodeId: string, side: 'in' | 'out') => {
    const el = document.getElementById(`wfnode_${nodeId}`)
    if (el) {
      return {
        x: side === 'out' ? el.offsetLeft + el.offsetWidth : el.offsetLeft,
        y: el.offsetTop + 102,
        collapsedGroup: null as string | null,
      }
    }
    const grp = wfGroups.find((g) => collapsedGroups[g.id] && g.nodeIds.includes(nodeId))
    if (grp) {
      const colEl = document.getElementById(`wfgrp_col_${grp.id}`)
      const first = wfNodes.find((n) => n.id === grp.nodeIds[0])
      const gx = colEl ? colEl.offsetLeft : first?.x ?? 180
      const gy = colEl ? colEl.offsetTop : first?.y ?? 140
      const gw = colEl ? colEl.offsetWidth : 262
      const gh = colEl ? colEl.offsetHeight : 62
      return {
        x: side === 'out' ? gx + gw : gx,
        y: gy + gh / 2,
        collapsedGroup: grp.id,
      }
    }
    const n = wfNodes.find((x) => x.id === nodeId)
    if (!n) return null
    const w = n.type === 'tool' ? 328 : 256
    return { x: side === 'out' ? n.x + w : n.x, y: n.y + 102, collapsedGroup: null }
  }

  // 计算自由分组包围盒
  const groupBoxes = useMemo(() => {
    void measureTick
    const padX = 22
    const padTop = 32
    const padB = 20
    return wfGroups.map((g) => {
      if (collapsedGroups[g.id]) {
        const first = wfNodes.find((n) => n.id === g.nodeIds[0])
        return { group: g, collapsed: true, x: first?.x ?? 180, y: first?.y ?? 140, w: 262, h: 62 }
      }
      let minX = Infinity
      let minY = Infinity
      let maxX = -Infinity
      let maxY = -Infinity
      g.nodeIds.forEach((id) => {
        const n = wfNodes.find((x) => x.id === id)
        if (!n) return
        const el = document.getElementById(`wfnode_${id}`)
        const w = el?.offsetWidth || (n.type === 'tool' ? 328 : 256)
        const h = el?.offsetHeight || 220
        minX = Math.min(minX, n.x)
        minY = Math.min(minY, n.y)
        maxX = Math.max(maxX, n.x + w)
        maxY = Math.max(maxY, n.y + h)
      })
      if (!Number.isFinite(minX)) return null
      return {
        group: g,
        collapsed: false,
        x: minX - padX,
        y: minY - padTop,
        w: maxX - minX + padX * 2,
        h: maxY - minY + padTop + padB,
      }
    })
  }, [wfGroups, wfNodes, collapsedGroups, expandedWfNodeId, measureTick])

  // 左侧抽屉数据
  const qLower = asideSearch.trim().toLowerCase()
  const groupedIdSet = new Set(wfGroups.flatMap((g) => g.nodeIds))
  const isNodeTodo = (n: WorkflowNode) => n.type === 'tool' && (n.status === 'idle' || n.status === 'running' || n.status === 'error')
  const matchOutlineNode = (n: WorkflowNode) => {
    if (qLower && !n.title.toLowerCase().includes(qLower) && !(n.params?.model || '').toLowerCase().includes(qLower)) return false
    if (outlineRole === 'TOOL' && n.type !== 'tool') return false
    if (outlineRole === 'INPUT' && n.type === 'tool') return false
    if (outlineStatus === 'TODO' && !isNodeTodo(n)) return false
    if (outlineStatus === 'UNSAVED' && !(n.type === 'tool' && n.status === 'done' && !n.savedInLib)) return false
    if (outlineStatus === 'SAVED' && !n.savedInLib) return false
    if (outlineKind !== 'ALL' && n.kind !== outlineKind) return false
    return true
  }

  const outlineFilterCnt = (outlineRole !== 'ALL' ? 1 : 0) + (outlineStatus !== 'ALL' ? 1 : 0) + (outlineKind !== 'ALL' ? 1 : 0)
  const pickFilterCnt = (pickScope !== 'ALL' ? 1 : 0) + (pickKind !== 'ALL' ? 1 : 0)

  const pickMaterials = useMemo(() => {
    return materialNodes
      .filter((m) => !isContainerType(m.nodeType))
      .filter((m) => !qLower || m.title.toLowerCase().includes(qLower))
      .filter((m) => pickKind === 'ALL' || getNodeModality(m) === pickKind)
      .filter((m) => pickScope === 'ALL' || !wfNodes.some((n) => n.materialNodeId === m.id))
  }, [materialNodes, qLower, pickKind, pickScope, wfNodes])

  const projectContainers = useMemo(
    () => materialNodes.filter((m) => isContainerType(m.nodeType)),
    [materialNodes],
  )

  const ctxNode = nodeMenu ? wfNodes.find((n) => n.id === nodeMenu.nodeId) ?? null : null
  const paintNode = spatialPaintNodeId ? wfNodes.find((n) => n.id === spatialPaintNodeId) ?? null : null

  const addMenuSourceNode = addMenu?.sourceWfNodeId ? wfNodes.find((n) => n.id === addMenu.sourceWfNodeId) ?? null : null
  const addMenuGroups = useMemo(
    () => (addMenu ? getToolMenuGroups(addMenuSourceNode?.kind ?? null) : []),
    [addMenu, addMenuSourceNode?.kind],
  )
  const activeAddGroup = addMenu
    ? addMenuGroups.find((g) => g.modality === addMenu.activeModality) ?? addMenuGroups[0] ?? null
    : null
  const activeAddTool = useMemo(() => {
    if (!addMenu?.activeToolId || !activeAddGroup) return null
    for (const sec of activeAddGroup.sections) {
      const hit = sec.items.find((t) => t.id === addMenu.activeToolId)
      if (hit) return hit
    }
    return null
  }, [addMenu?.activeToolId, activeAddGroup])
  const activeToolModels = useMemo(() => {
    if (!activeAddTool || activeAddTool.tier === 'L0') return []
    const backendIds = activeAddTool.catalogKey ? modelCatalog[activeAddTool.catalogKey] : []
    return getModelsForTool(activeAddTool.id, backendIds)
  }, [activeAddTool, modelCatalog])
  const hoveredMenuModel = useMemo(
    () =>
      addMenu?.hoveredModelId
        ? activeToolModels.find((m) => m.id === addMenu.hoveredModelId) ?? null
        : null,
    [addMenu?.hoveredModelId, activeToolModels],
  )

  const gridStepPx = Math.max(12, Number((GRID_STEP * wfCam.scale).toFixed(2)))
  const gridDotAlpha = Math.max(0.045, Math.min(0.145, Number((0.04 + wfCam.scale * 0.095).toFixed(3))))
  const hasWorkflowContent = wfNodes.some((n) => n.type !== 'spec')

  const panToMinimapPoint = (clientX: number, clientY: number, minimapEl: HTMLElement, smooth: boolean) => {
    if (!layerRef.current) return
    const p = localPoint(minimapEl, clientX, clientY)
    const wx = (p.x - minimap.ox) / minimap.s
    const wy = (p.y - minimap.oy) / minimap.s
    const vw = layerRef.current.clientWidth || viewport.w
    const vh = layerRef.current.clientHeight || viewport.h
    const next = {
      ...wfCam,
      x: Math.round(vw * 0.5 - wx * wfCam.scale),
      y: Math.round(vh * 0.5 - wy * wfCam.scale),
    }
    if (smooth) glideCam(next)
    else setWfCam(next)
  }

  return (
    <section
      ref={layerRef}
      className={[
        'workflow-layer',
        panning ? 'is-panning' : '',
        spacePan ? 'is-space-pan' : '',
        draftWireFromId ? 'is-wiring' : '',
        nodeDragging ? 'is-node-dragging' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      style={{
        ['--cam-x' as string]: `${Math.round(wfCam.x)}px`,
        ['--cam-y' as string]: `${Math.round(wfCam.y)}px`,
        ['--cam-grid' as string]: `${gridStepPx}px`,
        ['--cam-dot-alpha' as string]: String(gridDotAlpha),
      }}
      onContextMenu={(e) => {
        if ((e.target as HTMLElement).closest('.wf-node, .wf-aside-drawer, .wf-left-solo, .wf-bottom-hud, .wf-sel-bar, .wf-minimap, .wf-group-bar, .wf-group-collapsed, .wf-empty-guide')) return
        e.preventDefault()
        if (!layerRef.current) return
        const lp = layerPoint(e.clientX, e.clientY)
        openAddMenuAt(
          e,
          null,
          {
            x: Math.round((lp.x - wfCam.x) / wfCam.scale),
            y: Math.round((lp.y - wfCam.y) / wfCam.scale),
          },
          'context',
        )
      }}
      onMouseDown={(e) => {
        const isMiddle = e.button === 1
        if (!isMiddle && !spacePan && (e.target as HTMLElement).closest('.wf-node, .wf-group-bar, .wf-group-collapsed, .wf-aside-drawer, .wf-left-solo, .wf-bottom-hud, .wf-sel-bar, .wf-minimap, .wf-empty-guide')) return
        if (e.button !== 0 && !isMiddle) return
        stopGlide()
        if (e.shiftKey && !isMiddle && !spacePan) {
          dragRef.current = { kind: 'marquee', sx: e.clientX, sy: e.clientY }
          setMarquee({ x: toFixedCoord(e.clientX), y: toFixedCoord(e.clientY), w: 0, h: 0 })
        } else {
          if (isMiddle) e.preventDefault()
          dragRef.current = { kind: 'pan', sx: e.clientX, sy: e.clientY, ox: wfCam.x, oy: wfCam.y, moved: false }
          setPanning(true)
        }
      }}
      onDragOver={(e) => {
        if (draggingPickMat) e.preventDefault()
      }}
      onDrop={(e) => {
        if (!draggingPickMat || !layerRef.current) return
        e.preventDefault()
        const mat = draggingPickMat
        setDraggingPickMat(null)
        const targetEl = (e.target as HTMLElement).closest('.wf-node')
        if (targetEl) {
          const targetId = targetEl.id.replace('wfnode_', '')
          const targetNode = wfNodes.find((n) => n.id === targetId)
          if (targetNode && targetNode.type === 'source') {
            swapSourceNodeMaterial(targetId, mat)
            return
          }
        }
        const lp = layerPoint(e.clientX, e.clientY)
        const wx = Math.round((lp.x - wfCam.x) / wfCam.scale)
        const wy = Math.round((lp.y - wfCam.y) / wfCam.scale)
        addSourceNodeFromMaterial(mat, { x: wx, y: wy })
        showToast(`已将「${mat.title}」作为引用源头放入画布`)
      }}
    >
      {/* 画布世界容器 */}
      <div
        className={`wf-canvas-world ${panning ? 'is-panning' : ''} ${glide ? 'is-gliding' : ''}`}
        style={{ transform: `translate3d(${wfCam.x}px, ${wfCam.y}px, 0) scale(${wfCam.scale})` }}
      >
        {/* 自由分组层 */}
        <div>
          {groupBoxes.map((box) => {
            if (!box) return null
            const { group } = box
            if (box.collapsed) {
              return (
                <div
                  key={group.id}
                  id={`wfgrp_col_${group.id}`}
                  className="wf-group-collapsed"
                  style={{ left: box.x, top: box.y }}
                  onClick={() => toggleWfGroupCollapse(group.id)}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                    <FolderSvg size={16} />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 12.5, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{group.label}</div>
                      <div style={{ fontSize: 11, color: 'var(--ink-3)' }}>已折叠 {group.nodeIds.length} 节点 · 跨组连线已收敛</div>
                    </div>
                  </div>
                  <span className="count-pill">展开</span>
                </div>
              )
            }
            const isHi = group.nodeIds.some((id) => selectedWfNodeIds.includes(id))
            return (
              <div
                key={group.id}
                className={`wf-group-frame ${isHi ? 'is-highlight' : ''}`}
                style={{ left: box.x, top: box.y, width: box.w, height: box.h }}
              >
                <div className="wf-group-bar">
                  <span
                    className="wf-group-pill"
                    title="拖动整组平移 · 双击重命名"
                    onMouseDown={(e) => {
                      e.stopPropagation()
                      setSelectedWfNodeIds([...group.nodeIds])
                      const origins = group.nodeIds
                        .map((id) => wfNodes.find((n) => n.id === id))
                        .filter((n): n is WorkflowNode => Boolean(n))
                        .map((n) => ({ id: n.id, ox: n.x, oy: n.y }))
                      dragRef.current = { kind: 'nodes', sx: e.clientX, sy: e.clientY, origins, moved: false }
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation()
                      const next = window.prompt('重命名自由分组：', group.label)
                      if (next && next.trim()) renameWfGroup(group.id, next.trim())
                    }}
                  >
                    <FolderSvg size={13} />
                    <span>{group.label}</span>
                    <span className="wf-group-cnt tabular">{group.nodeIds.length}</span>
                  </span>
                  <div className="wf-group-actions">
                    <button
                      type="button"
                      className="grp-mini-btn"
                      onClick={(e) => {
                        e.stopPropagation()
                        showToast(`已选中「${group.label}」→ Skill 沉淀入口（下阶段展开三态标参）`)
                      }}
                    >
                      沉淀 Skill
                    </button>
                    <button
                      type="button"
                      className="grp-mini-btn"
                      onClick={(e) => {
                        e.stopPropagation()
                        toggleWfGroupCollapse(group.id)
                      }}
                    >
                      折叠
                    </button>
                    <button
                      type="button"
                      className="grp-mini-btn"
                      onClick={(e) => {
                        e.stopPropagation()
                        ungroupWfGroup(group.id)
                      }}
                    >
                      解散
                    </button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>

        {/* SVG 连线层（折叠组自动收敛跨组连线 · 宽点击热区 · 选中/运行信号高亮） */}
        <svg className="wf-edges-svg">
          {wfEdges.map((edge) => {
            const p1 = getEdgeEndpoint(edge.from, 'out')
            const p2 = getEdgeEndpoint(edge.to, 'in')
            if (!p1 || !p2) return null
            if (p1.collapsedGroup && p1.collapsedGroup === p2.collapsedGroup) return null
            const fromNode = wfNodes.find((n) => n.id === edge.from)
            const toNode = wfNodes.find((n) => n.id === edge.to)
            const dx = Math.max(56, Math.abs(p2.x - p1.x) * 0.44)
            const d = `M ${p1.x} ${p1.y} C ${p1.x + dx} ${p1.y}, ${p2.x - dx} ${p2.y}, ${p2.x} ${p2.y}`
            const isEdgeSelected = selectedWfNodeIds.includes(edge.from) || selectedWfNodeIds.includes(edge.to)
            const isEdgeRunning = toNode?.status === 'running'
            const isDim = selectedWfNodeIds.length > 0 && !isEdgeSelected && !isEdgeRunning
            const edgeColor = fromNode?.color || 'var(--ink-1)'
            return (
              <g
                key={edge.id}
                className={[
                  'wf-edge-grp',
                  edge.status === 'pending' ? 'is-pending' : '',
                  isEdgeSelected ? 'is-selected' : '',
                  isEdgeRunning ? 'is-running' : '',
                  isDim ? 'is-dim' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                style={{ ['--edge-color' as string]: edgeColor }}
              >
                <path className="wf-edge-hit" d={d} onDoubleClick={() => deleteWfEdge(edge.id)}>
                  <title>双击断开连线</title>
                </path>
                {(isEdgeSelected || isEdgeRunning) && <path className="wf-edge-glow" d={d} />}
                <path
                  className={`wf-edge-path ${edge.status === 'pending' ? 'is-pending' : ''}`}
                  d={d}
                />
                {isEdgeRunning && <path className="wf-edge-flow" d={d} />}
              </g>
            )
          })}
          {draftWireFromId && (
            <g className="wf-draft-grp">
              <path ref={draftPathRef} className="wf-edge-draft" />
              <circle ref={draftTipRingRef} className="wf-draft-tip-ring" r={9} />
              <circle ref={draftTipRef} className="wf-draft-tip" r={4.5} />
            </g>
          )}
        </svg>

        {/* 节点层 */}
        <div>
          {visibleNodes.map((n, idx) => {
            const isSel = selectedWfNodeIds.includes(n.id)
            const isExp = n.type === 'tool' && expandedWfNodeId === n.id
            const isWireTarget = Boolean(draftWireFromId && n.type === 'tool' && draftWireFromId !== n.id)
            const dropState = (() => {
              if (!draggingPickMat || n.type !== 'source') return ''
              const mk = getNodeModality(draggingPickMat)
              const rKind = mk === 'EDIT' ? 'VIDEO' : mk
              const nKind = n.kind === 'EDIT' ? 'VIDEO' : n.kind
              return rKind === nKind ? 'is-drop-ok' : 'is-drop-bad'
            })()
            const inSources = wfEdges
              .filter((e) => e.to === n.id)
              .map((e) => wfNodes.find((x) => x.id === e.from))
              .filter((x): x is WorkflowNode => Boolean(x))
            const toolDef = n.toolId ? findToolById(n.toolId) : undefined
            const catalogModels = toolDef?.catalogKey ? modelCatalog[toolDef.catalogKey] : []
            const enterDelay = initialMountRef.current ? `${Math.min(idx, 6) * 28}ms` : '0ms'

            return (
              <div
                key={n.id}
                id={`wfnode_${n.id}`}
                className={[
                  'wf-node',
                  n.type === 'tool' ? 'is-tool' : '',
                  isExp ? 'is-expanded' : '',
                  isSel ? 'is-selected' : '',
                  isSel && nodeDragging ? 'is-dragging' : '',
                  n.status === 'running' ? 'is-running' : '',
                  n.status === 'error' ? 'is-error' : '',
                  pulseNodeId === n.id ? 'is-pulse' : '',
                  isWireTarget ? 'is-wire-target' : '',
                  dropState,
                ]
                  .filter(Boolean)
                  .join(' ')}
                style={{
                  left: n.x,
                  top: n.y,
                  ['--node-accent' as string]: n.badgeColor || n.color,
                  ['--enter-delay' as string]: enterDelay,
                }}
                onMouseDown={(e) => {
                  if (e.button !== 0 || spacePan) return
                  if (
                    (e.target as HTMLElement).closest(
                      'button, textarea, select, input, label, video, .port-in, .port-out, .np-toggle-cell, .slot-well.is-clickable, .krea-compact-bar',
                    )
                  )
                    return
                  e.stopPropagation()
                  stopGlide()
                  let nextSel = selectedWfNodeIds
                  const mod = e.shiftKey || e.ctrlKey || e.metaKey
                  if (mod && selectedWfNodeIds.includes(n.id)) {
                    nextSel = selectedWfNodeIds.filter((id) => id !== n.id)
                    setSelectedWfNodeIds(nextSel)
                    return
                  }
                  if (!selectedWfNodeIds.includes(n.id)) {
                    nextSel = mod ? [...selectedWfNodeIds, n.id] : [n.id]
                    setSelectedWfNodeIds(nextSel)
                  }
                  const origins = nextSel
                    .map((id) => wfNodes.find((x) => x.id === id))
                    .filter((x): x is WorkflowNode => Boolean(x))
                    .map((x) => ({ id: x.id, ox: x.x, oy: x.y }))
                  dragRef.current = { kind: 'nodes', sx: e.clientX, sy: e.clientY, origins, moved: false }
                }}
                onMouseUp={(e) => {
                  const d = dragRef.current
                  if (d && d.kind === 'wire' && n.type === 'tool' && d.fromId !== n.id) {
                    e.stopPropagation()
                    connectWfEdge(d.fromId, n.id)
                    draftWireGeoRef.current = null
                    setDraftWireFromId(null)
                    dragRef.current = null
                  }
                }}
                onDoubleClick={(e) => {
                  if ((e.target as HTMLElement).closest('button, textarea, select, input, .krea-params')) return
                  if (n.type === 'tool') setExpandedWfNodeId(isExp ? null : n.id)
                  else if ((n.type === 'spec' || n.type === 'source') && n.materialNodeId) openPreviewModal(n.materialNodeId)
                }}
                onContextMenu={(e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  if (!selectedWfNodeIds.includes(n.id)) setSelectedWfNodeIds([n.id])
                  setAddMenu(null)
                  setNodeMenu({
                    nodeId: n.id,
                    x: toFixedCoord(e.clientX),
                    y: toFixedCoord(e.clientY),
                    flyout: null,
                  })
                }}
              >
                {/* 输入/输出端口与快捷串联按钮 */}
                {n.type === 'tool' && (
                  <div
                    className="port-in"
                    style={{ background: n.inColor || n.color }}
                    title="输入端口"
                    onMouseUp={(e) => {
                      const d = dragRef.current
                      if (!d || d.kind !== 'wire' || d.fromId === n.id) return
                      e.stopPropagation()
                      connectWfEdge(d.fromId, n.id)
                      draftWireGeoRef.current = null
                      setDraftWireFromId(null)
                      dragRef.current = null
                    }}
                  />
                )}
                {n.type !== 'spec' && (
                  <>
                    <div
                      className="port-out"
                      style={{ background: n.color }}
                      title="输出端口（按住拖线连接下游工具）"
                      onMouseDown={(e) => {
                        if (e.button !== 0) return
                        e.stopPropagation()
                        stopGlide()
                        const el = document.getElementById(`wfnode_${n.id}`)
                        const w = el?.offsetWidth || (n.type === 'tool' ? 328 : 256)
                        const x1 = n.x + w
                        const y1 = n.y + 102
                        dragRef.current = { kind: 'wire', fromId: n.id, x1, y1 }
                        draftWireGeoRef.current = { x1, y1, x2: x1, y2: y1 }
                        setDraftWireFromId(n.id)
                      }}
                    />
                    <button
                      type="button"
                      className="add-downstream-btn"
                      title="串联下游原子工具"
                      onClick={(e) => openAddMenuAt(e, n.id, null, 'button')}
                    >
                      +
                    </button>
                  </>
                )}

                {/* 顶栏：极简降噪（色点 + 模型品牌标 + 名称 + ⚡积分） */}
                <div className="wf-node-head">
                  <div className="wf-node-title-wrap">
                    <span className="node-color-dot" style={{ background: n.badgeColor || n.color }} />
                    {n.type === 'tool' && n.params?.model && toolDef?.tier !== 'L0' && (
                      <ModelBrandIcon modelId={n.params.model} size={15} />
                    )}
                    <span className="wf-node-name">{n.title}</span>
                  </div>
                  <div className="wf-node-right">
                    {n.liked && <span style={{ color: 'var(--c-green)', fontSize: 12 }} title="已喜欢">♥</span>}
                    {n.type === 'tool' && n.params && (
                      <span className="node-cu">
                        {toolDef?.tier === 'L0' ? '本地' : `⚡${n.params.cost}`}
                      </span>
                    )}
                  </div>
                </div>

                {/* 节点正文 */}
                {n.type === 'spec' && (
                  <div style={{ padding: '0 11px 11px', display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div
                      style={{ fontSize: 11.5, color: 'var(--c-brown)', background: 'var(--c-brown-soft)', padding: '8px 10px', borderRadius: 10, lineHeight: 1.5, cursor: 'pointer' }}
                      onClick={(e) => {
                        e.stopPropagation()
                        if (n.materialNodeId) openPreviewModal(n.materialNodeId)
                      }}
                      title="点击编辑 AGENTS.md 全局规范"
                    >
                      {n.excerpt}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 11.5, fontWeight: 600 }}>
                      <span>自动全局注入工具与助手</span>
                      <button
                        type="button"
                        className={`pika-toggle ${globalSpecInject ? 'is-on' : ''}`}
                        onClick={(e) => {
                          e.stopPropagation()
                          setGlobalSpecInject(!globalSpecInject)
                        }}
                      />
                    </div>
                  </div>
                )}

                {n.type === 'scene3d' && (
                  <div style={{ padding: '0 11px 11px', display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ fontSize: 11.5, color: 'var(--c-violet)', background: 'var(--c-violet-soft)', padding: '9px 10px', borderRadius: 10, lineHeight: 1.5 }}>
                      {n.excerpt || '进入 3D 导演分镜台摆机位与 14 关节姿态'}
                    </div>
                    {projectId && (
                      <button
                        type="button"
                        className="pill-btn is-soft"
                        style={{ justifyContent: 'center', height: 30, fontSize: 11.5, fontWeight: 600 }}
                        onClick={(e) => {
                          e.stopPropagation()
                          navigate(`/workshop/${projectId}/episodes/${n.directorEpisodeId || 1}/director`)
                        }}
                      >
                        <Box size={13} style={{ color: 'var(--c-violet)' }} />
                        <span>打开 3D 导演分镜 ↗</span>
                      </button>
                    )}
                  </div>
                )}

                {n.type === 'source' && (
                  n.kind === 'DOCUMENT' ? (
                    <div style={{ margin: '0 10px 10px', padding: '9px 10px', borderRadius: 11, background: 'var(--bg-well)', fontSize: 12, color: 'var(--ink-2)', lineHeight: 1.55 }}>
                      {n.excerpt || '文档参考源'}
                    </div>
                  ) : (
                    <div className="krea-viewport is-short" title="右键呼出节点菜单 · 拖入同类型素材可一键换料">
                      {n.outputUrl ? (
                        n.kind === 'VIDEO' ? <video src={n.outputUrl} muted playsInline preload="metadata" /> : <img src={n.outputUrl} alt={n.title} />
                      ) : (
                        <ModalityIcon kind={n.kind} size={30} />
                      )}
                      {n.kind === 'EDIT' && <span className="vp-bottom-tag">剪辑流</span>}
                    </div>
                  )
                )}

                {n.type === 'tool' && n.params && (
                  <WorkflowToolNodeBody
                    node={n}
                    isExpanded={isExp}
                    inSources={inSources}
                    backendModelIds={catalogModels}
                    globalSpecInject={globalSpecInject}
                    hasDownstream={wfEdges.some((e) => e.from === n.id)}
                    onExpand={() => {
                      setExpandedWfNodeId(n.id)
                      setSelectedWfNodeIds([n.id])
                    }}
                    onUpdateParams={(patch) => updateWfNodeParams(n.id, patch)}
                    onPickRefMaterial={(mat) => pickRefForToolNode(n.id, mat)}
                    onToggleSettings={() => toggleWfNodeSettings(n.id)}
                    onOpenSpatialPaint={() => setSpatialPaintNodeId(n.id)}
                    onRun={() => requestRunWfToolNode(n.id)}
                    onCancel={() => void cancelWfToolNode(n.id)}
                  />
                )}
              </div>
            )
          })}
        </div>
      </div>

      {/* 左上角收起态：单个干净的「导航」按钮 */}
      <div className="wf-left-solo" data-open={String(asideOpen)}>
        <button type="button" className="nav-expand-solo-btn" onClick={() => setAsideOpen(true)} title="展开导航：定位工作流与取用素材">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <rect x="3" y="3" width="18" height="18" rx="3" />
            <line x1="9" y1="3" x2="9" y2="21" />
          </svg>
          <span>导航</span>
        </button>
      </div>

      {/* 展开态：「导航 | 素材」双页签抽屉（点画布空白处绝不自动收起） */}
      <aside className="wf-aside-drawer" data-open={String(asideOpen)}>
        <div className="panel-head" style={{ height: 46, padding: '0 10px' }}>
          <div className="aside-tabs" role="tablist">
            <button type="button" className={`aside-tab-btn ${asideTab === 'outline' ? 'is-on' : ''}`} onClick={() => setAsideTab('outline')}>
              导航
            </button>
            <button type="button" className={`aside-tab-btn ${asideTab === 'pick' ? 'is-on' : ''}`} onClick={() => setAsideTab('pick')}>
              素材
            </button>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
            <button type="button" className="icon-mini" onClick={(e) => openAddMenuAt(e, null, null, 'button')} title="添加工具节点">
              <Plus size={14} />
            </button>
            <button
              type="button"
              className="icon-mini"
              onClick={() => {
                const keys = [...wfGroups.map((g) => g.id), '__ungrouped__']
                const anyOpen = keys.some((k) => !asideCollapsed[k])
                const next: Record<string, boolean> = {}
                keys.forEach((k) => { next[k] = anyOpen })
                setAsideCollapsed(next)
              }}
              title="全部展开 / 折叠"
            >
              <ChevronDown size={14} />
            </button>
            <button type="button" className="icon-mini" onClick={() => setAsideOpen(false)} title="收起导航">
              <ChevronLeft size={14} />
            </button>
          </div>
        </div>

        <div className="aside-search-row">
          <div className="search-input-wrap" style={{ height: 29 }}>
            <Search size={12} />
            <input value={asideSearch} onChange={(e) => setAsideSearch(e.target.value)} placeholder="搜索..." />
          </div>
          <button
            ref={filterBtnRef}
            type="button"
            className={`aside-filter-btn ${(asideTab === 'outline' ? outlineFilterCnt : pickFilterCnt) > 0 ? 'is-active' : ''}`}
            onClick={(e) => {
              e.stopPropagation()
              const r = e.currentTarget.getBoundingClientRect()
              const { width: vw, height: vh } = getFixedViewport()
              setFilterPos({
                left: Math.max(10, Math.min(toFixedCoord(r.left), vw - 240)),
                top: Math.max(10, Math.min(toFixedCoord(r.bottom) + 6, vh - 380)),
              })
              setFilterOpen((v) => !v)
            }}
          >
            <Filter size={11.5} />
            <span>筛选</span>
            {(asideTab === 'outline' ? outlineFilterCnt : pickFilterCnt) > 0 && (
              <span className="aside-filter-cnt">{asideTab === 'outline' ? outlineFilterCnt : pickFilterCnt}</span>
            )}
          </button>
        </div>

        <div className="aside-tree-scroll">
          {asideTab === 'outline' ? (
            <>
              {wfGroups.map((g) => {
                const members = g.nodeIds
                  .map((id) => wfNodes.find((n) => n.id === id))
                  .filter((n): n is WorkflowNode => Boolean(n))
                  .filter(matchOutlineNode)
                if ((qLower || outlineFilterCnt > 0) && !members.length) return null
                const fold = Boolean(asideCollapsed[g.id])
                return (
                  <div key={g.id} style={{ marginBottom: 5 }}>
                    <div className="aside-grp-head" onClick={() => g.nodeIds[0] && focusWfNode(g.nodeIds[0])}>
                      <span className="aside-grp-left">
                        <span
                          onClick={(e) => {
                            e.stopPropagation()
                            setAsideCollapsed((c) => ({ ...c, [g.id]: !c[g.id] }))
                          }}
                        >
                          <ChevronDown size={12} style={{ transform: fold ? 'rotate(-90deg)' : 'none', transition: 'transform 160ms' }} />
                        </span>
                        <FolderSvg size={14} />
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{g.label}</span>
                      </span>
                      <span className="aside-item-cnt">{members.length}</span>
                    </div>
                    {!fold &&
                      members.map((n) => (
                        <button
                          type="button"
                          key={n.id}
                          className={`aside-tree-item ${selectedWfNodeIds.includes(n.id) ? 'is-active' : ''}`}
                          onClick={() => focusWfNode(n.id)}
                        >
                          <ModalityIcon kind={n.kind} size={13.5} />
                          <span className="aside-tree-label">{n.title}</span>
                          {n.status === 'running' ? (
                            <span className="aside-status-dot is-running" title="生成中" />
                          ) : isNodeTodo(n) ? (
                            <span className="aside-status-dot" title="待处理" />
                          ) : null}
                        </button>
                      ))}
                  </div>
                )
              })}

              {(() => {
                const ungrouped = wfNodes.filter((n) => !groupedIdSet.has(n.id)).filter(matchOutlineNode)
                if (!ungrouped.length) return null
                const fold = Boolean(asideCollapsed.__ungrouped__)
                return (
                  <div style={{ marginTop: 6 }}>
                    <div className="aside-grp-head" onClick={() => setAsideCollapsed((c) => ({ ...c, __ungrouped__: !c.__ungrouped__ }))}>
                      <span className="aside-grp-left">
                        <ChevronDown size={12} style={{ transform: fold ? 'rotate(-90deg)' : 'none' }} />
                        <span style={{ color: 'var(--ink-2)' }}>未分组节点</span>
                      </span>
                      <span className="aside-item-cnt">{ungrouped.length}</span>
                    </div>
                    {!fold &&
                      ungrouped.map((n) => (
                        <button
                          type="button"
                          key={n.id}
                          className={`aside-tree-item ${selectedWfNodeIds.includes(n.id) ? 'is-active' : ''}`}
                          onClick={() => focusWfNode(n.id)}
                        >
                          <ModalityIcon kind={n.kind} size={13.5} />
                          <span className="aside-tree-label">{n.title}</span>
                          {n.status === 'running' ? (
                            <span className="aside-status-dot is-running" title="生成中" />
                          ) : isNodeTodo(n) ? (
                            <span className="aside-status-dot" title="待处理" />
                          ) : null}
                        </button>
                      ))}
                  </div>
                )
              })()}
            </>
          ) : (
            <>
              {pickMaterials.length ? (
                pickMaterials.map((mat) => {
                  const kind = getNodeModality(mat)
                  const existing = wfNodes.find((n) => n.materialNodeId === mat.id)
                  return (
                    <div
                      key={mat.id}
                      className="pick-row"
                      draggable
                      onDragStart={() => setDraggingPickMat(mat)}
                      onDragEnd={() => setDraggingPickMat(null)}
                    >
                      <ModalityIcon kind={kind} size={14} />
                      <span className="aside-tree-label" style={{ fontSize: 12, color: 'var(--ink-1)' }}>{mat.title}</span>
                      {existing ? (
                        <button type="button" className="pick-badge" onClick={() => focusWfNode(existing.id)} title="定位已有节点（仍可拖出新引用）">
                          在画布
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="pick-add-btn"
                          onClick={() => {
                            const id = addSourceNodeFromMaterial(mat)
                            focusWfNode(id)
                          }}
                        >
                          + 放入
                        </button>
                      )}
                    </div>
                  )
                })
              ) : (
                <div style={{ padding: '24px 12px', textAlign: 'center', fontSize: 12, color: 'var(--ink-3)' }}>暂无可取用素材</div>
              )}
            </>
          )}
        </div>
      </aside>

      {/* 抽屉筛选浮层（Portal 到 body 防止被画布容器偏移与裁切） */}
      {filterOpen &&
        asideOpen &&
        createPortal(
          <div className="ws-v4-root" style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 280 }}>
            <div
              className="ctx-menu"
              style={{ left: filterPos.left, top: filterPos.top, maxHeight: '72vh', overflowY: 'auto', pointerEvents: 'auto' }}
              onClick={(e) => e.stopPropagation()}
            >
              {asideTab === 'outline' ? (
                <>
                  <div className="ctx-head"><span>节点角色</span></div>
                  {([['ALL', '全部节点'], ['TOOL', '工具'], ['INPUT', '输入']] as const).map(([id, label]) => (
                    <button type="button" key={id} className="ctx-item" onClick={() => setOutlineRole(id)}>
                      <span>{label}</span>
                      {outlineRole === id && <Check size={13} />}
                    </button>
                  ))}
                  <div className="ctx-divider" />
                  <div className="ctx-head" style={{ border: 'none' }}><span>运行与保存状态</span></div>
                  {([['ALL', '全部状态'], ['TODO', '待处理'], ['UNSAVED', '已完成 · 未存素材'], ['SAVED', '已存素材']] as const).map(([id, label]) => (
                    <button type="button" key={id} className="ctx-item" onClick={() => setOutlineStatus(id)}>
                      <span>{label}</span>
                      {outlineStatus === id && <Check size={13} />}
                    </button>
                  ))}
                  <div className="ctx-divider" />
                  <div className="ctx-head" style={{ border: 'none' }}><span>模态类型</span></div>
                  {(['ALL', 'IMAGE', 'VIDEO', 'AUDIO', 'DOCUMENT', 'EDIT', '3D'] as const).map((k) => (
                    <button type="button" key={k} className="ctx-item" onClick={() => setOutlineKind(k)}>
                      <span className="ctx-item-left">
                        <span className="sec-dot" style={{ background: k === 'ALL' ? '#1a1a1a' : MODALITY_COLOR[k] }} />
                        <span>{k === 'ALL' ? '全模态' : k}</span>
                      </span>
                      {outlineKind === k && <Check size={13} />}
                    </button>
                  ))}
                </>
              ) : (
                <>
                  <div className="ctx-head"><span>画布使用状态</span></div>
                  {([['ALL', '全部素材'], ['NOT_ON_CANVAS', '仅未入画布']] as const).map(([id, label]) => (
                    <button type="button" key={id} className="ctx-item" onClick={() => setPickScope(id)}>
                      <span>{label}</span>
                      {pickScope === id && <Check size={13} />}
                    </button>
                  ))}
                  <div className="ctx-divider" />
                  <div className="ctx-head" style={{ border: 'none' }}><span>模态类型</span></div>
                  {(['ALL', 'IMAGE', 'VIDEO', 'AUDIO', 'DOCUMENT', 'EDIT', '3D'] as const).map((k) => (
                    <button type="button" key={k} className="ctx-item" onClick={() => setPickKind(k)}>
                      <span className="ctx-item-left">
                        <span className="sec-dot" style={{ background: k === 'ALL' ? '#1a1a1a' : MODALITY_COLOR[k] }} />
                        <span>{k === 'ALL' ? '全模态' : k}</span>
                      </span>
                      {pickKind === k && <Check size={13} />}
                    </button>
                  ))}
                </>
              )}
            </div>
          </div>,
          document.body,
        )}

      {/* 空画布轻引导（当画布尚未放置任何工具/源头节点时出现，保持暖纸白克制留白） */}
      {!hasWorkflowContent && (
        <div className="wf-empty-guide" onClick={(e) => e.stopPropagation()}>
          <div className="wf-empty-motif" aria-hidden="true">
            <span className="wf-em-dot is-img" />
            <span className="wf-em-wire" />
            <span className="wf-em-dot is-vid" />
            <span className="wf-em-wire" />
            <span className="wf-em-dot is-3d" />
          </div>
          <div className="wf-empty-title">从这里编排你的创作工作流</div>
          <div className="wf-empty-desc">右键任意空白处添加工具，或将素材从左侧抽屉直接拖入画布</div>
          <div className="wf-empty-quick">
            {(['image.generate', 'video.generate', 'threed.generate'] as const).map((tid) => {
              const t = findToolById(tid)
              if (!t) return null
              return (
                <button
                  key={tid}
                  type="button"
                  className="wf-empty-quick-btn"
                  onClick={() => {
                    const layer = layerRef.current
                    const cx = layer ? Math.round((layer.clientWidth * 0.5 - wfCam.x) / wfCam.scale) - 164 : 260
                    const cy = layer ? Math.round((layer.clientHeight * 0.44 - wfCam.y) / wfCam.scale) - 120 : 160
                    const newId = appendToolNode(null, t, { x: cx, y: cy })
                    focusWfNode(newId)
                  }}
                >
                  <span className="sec-dot" style={{ background: MODALITY_COLOR[t.kind] }} />
                  <span>{t.label}</span>
                </button>
              )
            })}
          </div>
        </div>
      )}

      {/* 多选上下文悬浮操作条（框选或 Shift 多选 ≥2 个节点时柔和浮现） */}
      {selectedWfNodeIds.length >= 2 && (
        <div className="wf-sel-bar" onClick={(e) => e.stopPropagation()}>
          <span className="wf-sel-cnt tabular">已选 {selectedWfNodeIds.length} 个节点</span>
          <span className="hud-sep" />
          <button
            type="button"
            className="hud-btn"
            onClick={() => groupSelectedWfNodes()}
            title="将选中节点打包为自由分组 (Ctrl+G)"
          >
            <FolderSvg size={13} />
            <span>成自由分组</span>
          </button>
          <button
            type="button"
            className="hud-btn is-danger"
            onClick={() => deleteWfNodes(selectedWfNodeIds)}
            title="删除选中节点 (Delete)"
          >
            <Trash2 size={13} />
            <span>删除</span>
          </button>
          <button
            type="button"
            className="hud-btn is-muted"
            onClick={() => setSelectedWfNodeIds([])}
            title="取消选择 (Esc)"
          >
            取消
          </button>
        </div>
      )}

      {/* 底部极简悬浮工作坞：添加节点 · 撤销/重做 · 缩放与适应画布 */}
      <div className="wf-bottom-hud" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="hud-btn is-dark" onClick={(e) => openAddMenuAt(e, null, null, 'hud')}>
          <Plus size={14} strokeWidth={2.3} />
          <span>添加节点</span>
        </button>
        <span className="hud-sep" />
        <button
          type="button"
          className="hud-btn is-icon"
          disabled={!wfUndoStack.length}
          onClick={() => undoWorkflow()}
          title="撤销 (Ctrl+Z)"
          aria-label="撤销"
        >
          <Undo2 size={14} />
        </button>
        <button
          type="button"
          className="hud-btn is-icon"
          disabled={!wfRedoStack.length}
          onClick={() => redoWorkflow()}
          title="重做 (Ctrl+Y)"
          aria-label="重做"
        >
          <Redo2 size={14} />
        </button>
        <span className="hud-sep" />
        <button
          type="button"
          className="hud-btn is-icon"
          onClick={() => zoomAt(wfCam.scale - 0.14, undefined, undefined, true)}
          title="缩小"
          aria-label="缩小"
        >
          <Minus size={13.5} />
        </button>
        <button
          type="button"
          className="hud-zoom-readout tabular"
          onClick={() => zoomAt(1, undefined, undefined, true)}
          title="点击重置 100% 视图 (Ctrl+0)"
        >
          {Math.round(wfCam.scale * 100)}%
        </button>
        <button
          type="button"
          className="hud-btn is-icon"
          onClick={() => zoomAt(wfCam.scale + 0.14, undefined, undefined, true)}
          title="放大"
          aria-label="放大"
        >
          <Plus size={13.5} />
        </button>
        <button
          type="button"
          className="hud-btn is-icon"
          onClick={() => fitView()}
          title="适应全部节点 (F)"
          aria-label="适应画布"
        >
          <Scan size={13.5} />
        </button>
      </div>

      {/* 右下角自适应全景小地图（实时视口取景框 · 支持点击定位与拖拽漫游 · 对话浮窗展开时自动避让） */}
      <div
        className="wf-minimap"
        data-chat={workflowChat}
        title="点击或拖拽快速漫游画布"
        onMouseDown={(e) => {
          e.stopPropagation()
          minimapDragRef.current = true
          panToMinimapPoint(e.clientX, e.clientY, e.currentTarget, true)
        }}
        onMouseMove={(e) => {
          if (!minimapDragRef.current) return
          e.stopPropagation()
          stopGlide()
          panToMinimapPoint(e.clientX, e.clientY, e.currentTarget, false)
        }}
      >
        <div className="wf-minimap-bar">
          <span className="wf-minimap-label">全景缩略</span>
          <span className="wf-minimap-cnt tabular">{visibleNodes.length}</span>
        </div>
        <svg width={MM_W} height={MM_H} className="wf-minimap-svg">
          {groupBoxes.map((box) => {
            if (!box || box.collapsed) return null
            return (
              <rect
                key={box.group.id}
                x={box.x * minimap.s + minimap.ox}
                y={box.y * minimap.s + minimap.oy}
                width={Math.max(6, box.w * minimap.s)}
                height={Math.max(6, box.h * minimap.s)}
                rx={3}
                fill="rgba(26, 26, 24, 0.04)"
                stroke="rgba(26, 26, 24, 0.14)"
                strokeWidth={0.8}
                strokeDasharray="2 2"
              />
            )
          })}
          {wfEdges.map((edge) => {
            const r1 = minimap.rects.find((r) => r.id === edge.from)
            const r2 = minimap.rects.find((r) => r.id === edge.to)
            if (!r1 || !r2) return null
            return (
              <line
                key={edge.id}
                x1={(r1.x + r1.w) * minimap.s + minimap.ox}
                y1={(r1.y + r1.h * 0.4) * minimap.s + minimap.oy}
                x2={r2.x * minimap.s + minimap.ox}
                y2={(r2.y + r2.h * 0.4) * minimap.s + minimap.oy}
                stroke="rgba(26, 26, 24, 0.22)"
                strokeWidth={0.9}
              />
            )
          })}
          {minimap.rects.map((r) => {
            const sel = selectedWfNodeIds.includes(r.id)
            return (
              <rect
                key={r.id}
                x={r.x * minimap.s + minimap.ox}
                y={r.y * minimap.s + minimap.oy}
                width={Math.max(6, r.w * minimap.s)}
                height={Math.max(5, r.h * minimap.s)}
                rx={2.5}
                fill={sel ? '#181818' : r.color}
                opacity={sel ? 0.95 : 0.78}
              />
            )
          })}
          <rect
            className="wf-minimap-lens"
            x={minimap.view.x}
            y={minimap.view.y}
            width={Math.max(12, minimap.view.w)}
            height={Math.max(10, minimap.view.h)}
            rx={3}
          />
        </svg>
      </div>

      {/* 框选矩形（Portal 保证与鼠标 1:1 零偏移） */}
      {marquee &&
        createPortal(
          <div className="ws-v4-root" style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 250 }}>
            <div className="marquee-box" style={{ left: marquee.x, top: marquee.y, width: marquee.w, height: marquee.h }} />
          </div>,
          document.body,
        )}

      {/* 添加节点三级工具菜单（Portal 到 body：精准落点于鼠标/按钮处，底部按钮向上锚定绝不溢出，且随画布缩放平滑适配大小） */}
      {addMenu &&
        createPortal(
          (() => {
            // 随画布远近视图平滑缩放菜单比例（远距离缩小时菜单自动缩小，保持清晰可读）
            const menuScale = Math.max(0.66, Math.min(1.06, Number((0.35 + wfCam.scale * 0.65).toFixed(3))))
            const l1W = 192
            const l2W = 264
            const l3W = 248
            const specW = 316
            const l1VisW = Math.round(l1W * menuScale)
            const l2VisW = Math.round(l2W * menuScale)
            const l3VisW = Math.round(l3W * menuScale)
            const specVisW = Math.round(specW * menuScale)
            const gap = Math.max(4, Math.round(6 * menuScale))
            const { width: vw, height: vh } = getFixedViewport()

            const isHudAbove = addMenu.anchor === 'above'
            // 一级菜单严格在鼠标处打开；仅当鼠标离底边太近放不下一级菜单时向上翻转
            const estL1VisH = Math.round((46 + addMenuGroups.length * 36) * menuScale)
            const flipL1Up = isHudAbove || addMenu.y + estL1VisH > vh - 12
            const flipL2Up = isHudAbove || flipL1Up || addMenu.y + Math.round(440 * menuScale) > vh - 12
            const flipL3Up = isHudAbove || flipL2Up || addMenu.y + Math.round(400 * menuScale) > vh - 12
            const flipSpecUp = isHudAbove || flipL3Up || addMenu.y + Math.round(370 * menuScale) > vh - 12

            const l1Left = Math.max(10, Math.min(addMenu.x, vw - l1VisW - 10))
            const l2RightFit = l1Left + l1VisW + gap + l2VisW <= vw - 10
            const l2Left = l2RightFit ? l1Left + l1VisW + gap : Math.max(10, l1Left - l2VisW - gap)

            const min12 = Math.min(l1Left, l2Left)
            const max12 = Math.max(l1Left + l1VisW, l2Left + l2VisW)
            const l3Left =
              max12 + gap + l3VisW <= vw - 10
                ? max12 + gap
                : Math.max(10, min12 - l3VisW - gap)

            const minAll = Math.min(min12, l3Left)
            const maxAll = Math.max(max12, l3Left + l3VisW)
            const specLeft =
              maxAll + gap + specVisW <= vw - 10
                ? maxAll + gap
                : minAll - specVisW - gap >= 10
                  ? minAll - specVisW - gap
                  : Math.max(10, vw - specVisW - 12)

            // 使用 CSS bottom 向上锚定时，底部位置物理锁死在按钮/底边上方，绝不超出画面
            const hudBottomOffset = Math.max(12, vh - addMenu.y + 8)
            const cursorBottomOffset = Math.max(12, vh - addMenu.y)
            const maxHAboveHud = Math.max(180, Math.floor((addMenu.y - 20) / menuScale))
            const maxHFull = Math.max(180, Math.floor((vh - 24) / menuScale))

            const panelWrapStyle = (
              left: number,
              flipUp: boolean,
              anchorToCursorBottom: boolean,
            ): React.CSSProperties => {
              if (isHudAbove) {
                return {
                  position: 'fixed',
                  left,
                  bottom: hudBottomOffset,
                  transform: `scale(${menuScale})`,
                  transformOrigin: 'bottom left',
                  pointerEvents: 'auto',
                }
              }
              if (flipUp) {
                return {
                  position: 'fixed',
                  left,
                  bottom: anchorToCursorBottom ? cursorBottomOffset : 12,
                  transform: `scale(${menuScale})`,
                  transformOrigin: 'bottom left',
                  pointerEvents: 'auto',
                }
              }
              return {
                position: 'fixed',
                left,
                top: Math.max(12, addMenu.y),
                transform: `scale(${menuScale})`,
                transformOrigin: 'top left',
                pointerEvents: 'auto',
              }
            }

            const l1MaxH = isHudAbove
              ? maxHAboveHud
              : flipL1Up
                ? Math.max(160, Math.floor((addMenu.y - 16) / menuScale))
                : Math.max(160, Math.floor((vh - addMenu.y - 16) / menuScale))
            const l2MaxH = isHudAbove ? maxHAboveHud : Math.min(460, maxHFull)
            const l3MaxH = isHudAbove ? maxHAboveHud : Math.min(430, maxHFull)

            return (
              <div
                className="ws-v4-root"
                style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 290 }}
                onClick={(e) => e.stopPropagation()}
                onWheel={(e) => e.stopPropagation()}
              >
                {/* 一级：模态 */}
                <div style={panelWrapStyle(l1Left, flipL1Up, true)}>
                  <div
                    className="ctx-menu ws-menu-reveal"
                    style={{ position: 'static', width: l1W, minWidth: l1W, maxHeight: l1MaxH, overflowY: 'auto' }}
                  >
                    <div className="ctx-head">
                      <span>{addMenuSourceNode ? `串联下游` : '添加工具节点'}</span>
                      <span>{addMenuGroups.reduce((s, g) => s + g.totalCount, 0)}</span>
                    </div>
                    {addMenuGroups.map((group) => (
                      <button
                        type="button"
                        key={group.modality}
                        className={`ctx-item ${activeAddGroup?.modality === group.modality ? 'is-open' : ''}`}
                        onMouseEnter={() => {
                          const firstT = group.sections[0]?.items[0]
                          setAddMenu((cur) =>
                            cur
                              ? {
                                  ...cur,
                                  activeModality: group.modality,
                                  activeToolId: firstT && firstT.tier !== 'L0' ? firstT.id : null,
                                  hoveredModelId: null,
                                }
                              : null,
                          )
                        }}
                        onClick={() => {
                          const firstT = group.sections[0]?.items[0]
                          setAddMenu((cur) =>
                            cur
                              ? {
                                  ...cur,
                                  activeModality: group.modality,
                                  activeToolId: firstT && firstT.tier !== 'L0' ? firstT.id : null,
                                  hoveredModelId: null,
                                }
                              : null,
                          )
                        }}
                      >
                        <span className="ctx-item-left">
                          <ModalityIcon kind={group.modality} size={14} />
                          <span>{group.label}</span>
                        </span>
                        <span className="ctx-sub">
                          {group.totalCount}
                          <ChevronRight size={11} />
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* 二级：工具（按生成 / 专用模型 / 媒体工具显式分隔） */}
                {activeAddGroup && (
                  <div style={panelWrapStyle(l2Left, flipL2Up, flipL1Up)}>
                    <div
                      className="ctx-menu tool-sub ws-menu-reveal"
                      style={{ position: 'static', width: l2W, minWidth: l2W, maxHeight: l2MaxH }}
                    >
                      <div className="ctx-head">
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <span className="sec-dot" style={{ background: activeAddGroup.color }} />
                          <span>{activeAddGroup.label}工具</span>
                        </span>
                        <span>{activeAddGroup.totalCount}</span>
                      </div>
                      {activeAddGroup.sections.map((sec, secIdx) => (
                        <div key={sec.section} className={secIdx > 0 ? 'ctx-sec-group' : undefined}>
                          <div className="ctx-sec-label">{sec.label}</div>
                          {sec.items.map((tool) => {
                            const hasModels =
                              tool.tier !== 'L0' &&
                              getModelsForTool(tool.id, tool.catalogKey ? modelCatalog[tool.catalogKey] : []).length > 0
                            const isOpenTool = activeAddTool?.id === tool.id
                            return (
                              <button
                                type="button"
                                key={tool.id}
                                className={`ctx-item ${isOpenTool ? 'is-open' : ''} ${!tool.backendReady ? 'is-planned' : ''}`}
                                title={`点击直接添加默认模型（${tool.defaultModel}），悬停右侧可选具体模型`}
                                onMouseEnter={() =>
                                  setAddMenu((cur) =>
                                    cur
                                      ? { ...cur, activeToolId: hasModels ? tool.id : null, hoveredModelId: null }
                                      : null,
                                  )
                                }
                                onClick={() => {
                                  const ctx = addMenu
                                  setAddMenu(null)
                                  if (tool.id === 'edit.timeline') {
                                    toggleTimeline(true)
                                    return
                                  }
                                  const newId = appendToolNode(ctx.sourceWfNodeId, tool, ctx.pos || undefined)
                                  focusWfNode(newId)
                                  showToast(
                                    tool.backendReady
                                      ? `已在画布挂载「${tool.label}」并展开调参`
                                      : `已挂载「${tool.label}」（待接入后端，可先编排参数）`,
                                  )
                                }}
                              >
                                <span className="ctx-item-left" style={{ overflow: 'hidden' }}>
                                  <span className="sec-dot" style={{ background: MODALITY_COLOR[tool.kind] }} />
                                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{tool.label}</span>
                                  {tool.sourceHint && <span className="tool-hint-chip">{tool.sourceHint}</span>}
                                </span>
                                <span className={`ctx-sub ${tool.id === 'edit.timeline' ? 'is-local' : !tool.backendReady ? 'is-planned' : tool.tier === 'L0' ? 'is-local' : ''}`}>
                                  {tool.id === 'edit.timeline'
                                    ? '剪辑'
                                    : !tool.backendReady
                                      ? '待接入'
                                      : tool.tier === 'L0'
                                        ? '本地'
                                        : `⚡${tool.cost}`}
                                  {hasModels && <ChevronRight size={11} style={{ color: 'var(--ink-3)' }} />}
                                </span>
                              </button>
                            )
                          })}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* 三级：该工具可选主流模型清单（带各模型品牌图标，悬停显示 Krea 风格模型简介卡） */}
                {activeAddTool && activeToolModels.length > 0 && (
                  <div style={panelWrapStyle(l3Left, flipL3Up, flipL1Up)}>
                    <div
                      className="ctx-menu model-sub ws-menu-reveal"
                      style={{ position: 'static', width: l3W, minWidth: l3W, maxHeight: l3MaxH }}
                    >
                      <div className="ctx-head">
                        <span>{activeAddTool.label} · 模型</span>
                        <span>{activeToolModels.length}</span>
                      </div>
                      {activeToolModels.map((m) => (
                        <button
                          type="button"
                          key={m.id}
                          className={`ctx-item ${hoveredMenuModel?.id === m.id ? 'is-open' : ''} ${!m.backendReady ? 'is-planned' : ''}`}
                          onMouseEnter={() =>
                            setAddMenu((cur) => (cur ? { ...cur, hoveredModelId: m.id } : null))
                          }
                          onClick={() => {
                            const ctx = addMenu
                            const tool = activeAddTool
                            setAddMenu(null)
                            const newId = appendToolNode(ctx.sourceWfNodeId, tool, ctx.pos || undefined, undefined, {
                              model: m.id,
                              cost: m.cost,
                            })
                            focusWfNode(newId)
                            showToast(
                              m.backendReady && tool.backendReady
                                ? `已挂载「${tool.label} · ${m.shortName || m.name}」`
                                : `已挂载「${tool.label} · ${m.shortName || m.name}」（待接入后端，可先编排参数）`,
                            )
                          }}
                        >
                          <span className="ctx-item-left" style={{ overflow: 'hidden' }}>
                            <ModelBrandIcon vendor={m.vendor} size={17} />
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {m.name}
                            </span>
                          </span>
                          <span className={`ctx-sub ${m.backendReady ? '' : 'is-planned'}`}>
                            {m.backendReady ? `⚡${m.cost}` : '待接入'}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* 侧边 Krea 风格模型简介预览卡（悬停三级菜单任一模型时浮现） */}
                {hoveredMenuModel && (
                  <div style={{ ...panelWrapStyle(specLeft, flipSpecUp, flipL1Up), zIndex: 295 }}>
                    <ModelSpecCard
                      model={hoveredMenuModel}
                      className="ws-menu-reveal"
                      style={{ width: specW }}
                    />
                  </div>
                )}
              </div>
            )
          })(),
          document.body,
        )}

      {/* 节点右键菜单（Portal 到 body，精准落在鼠标处并随画布缩放适配大小） */}
      {nodeMenu &&
        ctxNode &&
        createPortal(
          (() => {
            const menuScale = Math.max(0.66, Math.min(1.06, Number((0.35 + wfCam.scale * 0.65).toFixed(3))))
            const menuW = 224
            const menuVisW = Math.round(menuW * menuScale)
            const { width: vw, height: vh } = getFixedViewport()
            const flipUp = nodeMenu.y + Math.round(360 * menuScale) > vh - 12
            const left = Math.max(10, Math.min(nodeMenu.x, vw - menuVisW - 10))
            const flyoutLeft =
              left + menuVisW + 6 + menuVisW <= vw - 10 ? left + menuVisW + 6 : Math.max(10, left - menuVisW - 6)
            const wrapStyle = (x: number): React.CSSProperties =>
              flipUp
                ? {
                    position: 'fixed',
                    left: x,
                    bottom: Math.max(12, vh - nodeMenu.y),
                    transform: `scale(${menuScale})`,
                    transformOrigin: 'bottom left',
                    pointerEvents: 'auto',
                  }
                : {
                    position: 'fixed',
                    left: x,
                    top: Math.max(12, nodeMenu.y),
                    transform: `scale(${menuScale})`,
                    transformOrigin: 'top left',
                    pointerEvents: 'auto',
                  }
            return (
              <div
                className="ws-v4-root"
                style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 290 }}
                onClick={(e) => e.stopPropagation()}
              >
                <div style={wrapStyle(left)}>
                  <div className="ctx-menu ws-menu-reveal" style={{ position: 'static', maxHeight: Math.floor((vh - 24) / menuScale), overflowY: 'auto' }}>
            {ctxNode.type === 'spec' ? (
              <>
                <button type="button" className="ctx-item" onClick={() => { setNodeMenu(null); setGlobalSpecInject(!globalSpecInject) }}>
                  <span className="ctx-item-left"><Settings size={14} /><span>{globalSpecInject ? '暂停全局自动注入' : '开启全局自动注入'}</span></span>
                </button>
                {ctxNode.materialNodeId && (
                  <>
                    <button type="button" className="ctx-item" onClick={() => { setNodeMenu(null); openPreviewModal(ctxNode.materialNodeId!) }}>
                      <span className="ctx-item-left"><ExternalLink size={14} /><span>编辑 AGENTS.md</span></span>
                    </button>
                    <button type="button" className="ctx-item" onClick={() => { setNodeMenu(null); locateMaterial(ctxNode.materialNodeId!) }}>
                      <span className="ctx-item-left"><Search size={14} /><span>在素材中定位</span></span>
                    </button>
                  </>
                )}
              </>
            ) : (
              <>
                <button type="button" className="ctx-item" onClick={() => {
                  setNodeMenu(null)
                  if (ctxNode.materialNodeId) addNodesToChat([ctxNode.materialNodeId])
                  setWorkflowChat('open')
                  showToast(`已将「${ctxNode.title}」引用到对话`)
                }}>
                  <span className="ctx-item-left"><Quote size={14} /><span>添加到对话</span></span>
                </button>
                <button type="button" className="ctx-item" onClick={() => {
                  setNodeMenu(null)
                  if (ctxNode.materialNodeId) startNewChatWithNodes([ctxNode.materialNodeId], ctxNode.title)
                  setWorkflowChat('open')
                }}>
                  <span className="ctx-item-left"><MessageSquarePlus size={14} /><span>由此开启新会话</span></span>
                </button>
                <div className="ctx-divider" />
                {ctxNode.type === 'tool' && (
                  <>
                    <button type="button" className="ctx-item" onClick={() => { setNodeMenu(null); setExpandedWfNodeId(expandedWfNodeId === ctxNode.id ? null : ctxNode.id) }}>
                      <span className="ctx-item-left"><Settings size={14} /><span>{expandedWfNodeId === ctxNode.id ? '折叠参数面板' : '展开参数面板'}</span></span>
                    </button>
                    <button type="button" className="ctx-item" onClick={() => { setNodeMenu(null); requestRunWfToolNode(ctxNode.id) }}>
                      <span className="ctx-item-left"><Play size={14} /><span>{ctxNode.status === 'done' ? '重新运行' : '运行此节点'}</span></span>
                      <span className="ctx-sub">⚡{ctxNode.params?.cost ?? 0}</span>
                    </button>
                    <div className="ctx-divider" />
                  </>
                )}
                <button type="button" className="ctx-item is-danger" onClick={() => { setNodeMenu(null); deleteWfNodes([ctxNode.id]) }}>
                  <span className="ctx-item-left"><Trash2 size={14} /><span>删除</span></span>
                </button>
                <button type="button" className="ctx-item" onClick={() => { setNodeMenu(null); duplicateWfNode(ctxNode.id, true); showToast(`已创建「${ctxNode.title}」分支副本`) }}>
                  <span className="ctx-item-left"><Copy size={14} /><span>创建分支副本</span></span>
                </button>
                <div className="ctx-divider" />
                {ctxNode.outputUrl && (
                  <button type="button" className="ctx-item" onClick={() => {
                    setNodeMenu(null)
                    const a = document.createElement('a')
                    a.href = ctxNode.outputUrl!
                    a.download = ctxNode.title
                    a.target = '_blank'
                    a.click()
                  }}>
                    <span className="ctx-item-left"><Download size={14} /><span>下载</span></span>
                  </button>
                )}
                <button type="button" className="ctx-item" onClick={() => { setNodeMenu(null); toggleWfNodeLiked(ctxNode.id) }}>
                  <span className="ctx-item-left">
                    <Heart size={14} fill={ctxNode.liked ? '#4bc068' : 'none'} style={{ color: ctxNode.liked ? '#4bc068' : 'currentColor' }} />
                    <span>{ctxNode.liked ? '已喜欢' : '喜欢'}</span>
                  </span>
                </button>
                <button type="button" className="ctx-item" onClick={() => { setNodeMenu(null); showToast('按住 Shift 点击或框选更多节点，按 Ctrl+G 成自由分组') }}>
                  <span className="ctx-item-left"><ListChecks size={14} /><span>多选（Ctrl+G 成组）</span></span>
                </button>
                {ctxNode.materialNodeId && (
                  <button type="button" className="ctx-item" onClick={() => { setNodeMenu(null); locateMaterial(ctxNode.materialNodeId!) }}>
                    <span className="ctx-item-left"><ExternalLink size={14} /><span>在素材中定位</span></span>
                  </button>
                )}
                <div className="ctx-divider" />
                <button type="button" className={`ctx-item ${nodeMenu.flyout === 'group' ? 'is-open' : ''}`} onClick={() => setNodeMenu({ ...nodeMenu, flyout: 'group' })}>
                  <span className="ctx-item-left"><FolderSvg size={14} /><span>移动到自由分组</span></span>
                  <ChevronRight size={13} />
                </button>
                {ctxNode.type === 'tool' && (
                  <button type="button" className={`ctx-item ${nodeMenu.flyout === 'save' ? 'is-open' : ''}`} onClick={() => setNodeMenu({ ...nodeMenu, flyout: 'save' })}>
                    <span className="ctx-item-left"><Bookmark size={14} /><span>{ctxNode.savedInLib ? '更新素材' : '存为素材'}</span></span>
                    <ChevronRight size={13} />
                  </button>
                )}
              </>
            )}
                  </div>
                </div>

                {nodeMenu.flyout && (
                  <div style={wrapStyle(flyoutLeft)}>
                    <div
                      className="ctx-menu ws-menu-reveal"
                      style={{
                        position: 'static',
                        maxHeight: '55vh',
                        overflowY: 'auto',
                      }}
                    >
              {nodeMenu.flyout === 'group' && (
                <>
                  <div className="ctx-head"><span>自由分组</span></div>
                  {wfGroups.map((g) => (
                    <button type="button" key={g.id} className="ctx-item" onClick={() => { setNodeMenu(null); moveWfNodeToGroup(ctxNode.id, g.id) }}>
                      <span className="ctx-item-left"><FolderSvg size={13} /><span>{g.label}</span></span>
                      {g.nodeIds.includes(ctxNode.id) && <Check size={13} />}
                    </button>
                  ))}
                  <div className="ctx-divider" />
                  <button type="button" className="ctx-item" onClick={() => { setNodeMenu(null); setSelectedWfNodeIds([ctxNode.id]); groupSelectedWfNodes() }}>
                    <span>+ 新建自由分组</span>
                  </button>
                  {wfGroups.some((g) => g.nodeIds.includes(ctxNode.id)) && (
                    <button type="button" className="ctx-item" onClick={() => { setNodeMenu(null); moveWfNodeToGroup(ctxNode.id, null) }}>
                      <span>移出当前分组</span>
                    </button>
                  )}
                </>
              )}

              {nodeMenu.flyout === 'save' && (
                <>
                  <div className="ctx-head"><span>存为素材（附带单节点快照）</span></div>
                  {ctxNode.materialNodeId && (
                    <button type="button" className="ctx-item" onClick={() => { setNodeMenu(null); void saveWfNodeToMaterial(ctxNode.id, 'overwrite') }}>
                      <span>覆盖更新原素材</span>
                    </button>
                  )}
                  <button type="button" className="ctx-item" onClick={() => { setNodeMenu(null); void saveWfNodeToMaterial(ctxNode.id, 'new', null) }}>
                    <span>另存为新素材 → 顶层目录</span>
                  </button>
                  {projectContainers.map((c) => (
                    <button type="button" key={c.id} className="ctx-item" onClick={() => { setNodeMenu(null); void saveWfNodeToMaterial(ctxNode.id, 'new', c.id) }}>
                      <span className="ctx-item-left"><FolderSvg size={13} /><span>另存到 → {c.title}</span></span>
                    </button>
                  ))}
                </>
              )}
                    </div>
                  </div>
                )}
              </div>
            )
          })(),
          document.body,
        )}

      {/* 分支保护轻提示弹窗（Portal 覆盖全视口居中） */}
      {branchPrompt &&
        createPortal(
          <div className="ws-v4-root">
            <div className="modal-backdrop" onClick={closeBranchPrompt}>
              <div className="modal-card" style={{ width: 430 }} onClick={(e) => e.stopPropagation()}>
                <div className="modal-head">
                  <strong>建议新建分支以保留原路线</strong>
                  <button type="button" className="icon-mini" onClick={closeBranchPrompt}>✕</button>
                </div>
                <div className="modal-body" style={{ background: 'var(--bg-surface)', fontSize: 13, color: 'var(--ink-2)', lineHeight: 1.6 }}>
                  {branchPrompt.reason}
                </div>
                <div className="modal-foot">
                  <button type="button" className="pill-btn is-soft" onClick={branchPrompt.onConfirmOverwrite}>
                    仍原位覆盖
                  </button>
                  <button type="button" className="dark-cta" onClick={branchPrompt.onConfirmBranch}>
                    新建分支并运行（推荐）
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )}

      {/* 空间涂抹 Mask 编辑浮层（Portal 覆盖全视口居中） */}
      {paintNode &&
        createPortal(
          <div className="ws-v4-root">
            <div className="modal-backdrop" onClick={() => setSpatialPaintNodeId(null)}>
              <div className="modal-card" style={{ width: 640 }} onClick={(e) => e.stopPropagation()}>
                <div className="modal-head">
                  <strong>空间涂抹重绘 · {paintNode.title}</strong>
                  <button type="button" className="icon-mini" onClick={() => setSpatialPaintNodeId(null)}>✕</button>
                </div>
                <div className="modal-body">
                  <div style={{ fontSize: 12, color: 'var(--ink-2)' }}>按住鼠标左键涂抹局部重绘区域（Mask），确认后回填至画布节点：</div>
                  <div style={{ position: 'relative', width: '100%', height: 280, borderRadius: 14, overflow: 'hidden', background: '#1c222a', cursor: 'crosshair' }}>
                    {paintNode.outputUrl && <img src={paintNode.outputUrl} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain' }} />}
                    <canvas
                      ref={paintCanvasRef}
                      width={600}
                      height={280}
                      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
                      onMouseDown={(e) => {
                        const cv = paintCanvasRef.current
                        const ctx = cv?.getContext('2d')
                        if (!cv || !ctx) return
                        paintingRef.current = true
                        const r = cv.getBoundingClientRect()
                        ctx.beginPath()
                        ctx.moveTo((e.clientX - r.left) * (600 / r.width), (e.clientY - r.top) * (280 / r.height))
                      }}
                      onMouseMove={(e) => {
                        if (!paintingRef.current || !paintCanvasRef.current) return
                        const cv = paintCanvasRef.current
                        const ctx = cv.getContext('2d')
                        if (!ctx) return
                        const r = cv.getBoundingClientRect()
                        ctx.strokeStyle = 'rgba(58,130,246,0.72)'
                        ctx.lineWidth = 26
                        ctx.lineCap = 'round'
                        ctx.lineTo((e.clientX - r.left) * (600 / r.width), (e.clientY - r.top) * (280 / r.height))
                        ctx.stroke()
                      }}
                      onMouseUp={() => { paintingRef.current = false }}
                      onMouseLeave={() => { paintingRef.current = false }}
                    />
                  </div>
                </div>
                <div className="modal-foot" style={{ justifyContent: 'space-between' }}>
                  <button type="button" className="pill-btn is-soft" onClick={() => paintCanvasRef.current?.getContext('2d')?.clearRect(0, 0, 600, 280)}>
                    清空涂抹
                  </button>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button type="button" className="pill-btn" onClick={() => setSpatialPaintNodeId(null)}>取消</button>
                    <button type="button" className="dark-cta" onClick={() => { const id = paintNode.id; setSpatialPaintNodeId(null); requestRunWfToolNode(id) }}>
                      确认 Mask 并运行
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </section>
  )
}
