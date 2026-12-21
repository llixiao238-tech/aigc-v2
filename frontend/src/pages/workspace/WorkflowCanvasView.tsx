import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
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
  CopyPlus,
  Download,
  ExternalLink,
  Filter,
  LayoutGrid,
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
  isProcessTool,
  resolveProcessSubTool,
  type ModalityKind,
  type ToolMenuModality,
} from './atomicTools'
import {
  ModelBrandIcon,
  getModelsForTool,
} from './modelCatalog'
import { getFixedViewport, toFixedCoord } from './menuPosition'
import ModelSpecCard from './ModelSpecCard'
import {
  PROC_PANEL_GAP,
  PROC_PANEL_WIDTH,
  PROC_RAIL_GAP,
  PROC_RAIL_WIDTH,
  SIDE_PARAMS_GAP,
  SIDE_PARAMS_WIDTH,
  isMediaGenTool,
  isPortraitSideParams,
  mediaAspect,
  mediaNodeWidth,
} from './mediaRatios'
import WorkflowToolNodeBody from './WorkflowToolNodeBody'
import { getToolInputParams, resolveInputBindings } from './toolInputs'
import {
  getNodeModality,
  isContainerType,
  type WorkflowEdge,
  type WorkflowNode,
  type WorkspaceNode,
} from './types'
import { useWorkspaceStore } from './workspaceStore'
import { useWorkflowStore } from './workflowStore'
import { FolderSvg, ModalityIcon, ModalitySolidIcon } from './MaterialPanel'
import FlowVoiceDock from './flow/FlowVoiceDock'
import { useFlowVoiceStore } from './flow/flowVoiceStore'
import { buildAsrHotwordCorpus } from './flow/flowTurnDetector'
import type { FlowCameraIntent, FlowCanvasCallbacks, FlowCanvasDigest, FlowNodeDigestItem } from './flow/flowTypes'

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
const CAM_MAX_SCALE = 2.0
/** 镜头缓动时长（毫秒），与 workspace-v4.css 的 .wf-canvas-world.is-gliding 保持一致 */
const CAM_GLIDE_MS = 380
const clampScale = (s: number) => Math.min(CAM_MAX_SCALE, Math.max(CAM_MIN_SCALE, s))
const GRID_STEP = 22
/** 入边终点在「总输入口 ↔ 参数行圆点」之间切换时的平移时长（毫秒），覆盖节点 top 与列表 240ms 过渡 */
const EDGE_ANCHOR_TWEEN_MS = 260

/** 节点八向缩放手柄与最小尺寸 */
type ResizeDir = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'
const RESIZE_DIRS: ResizeDir[] = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']
const NODE_MIN_W = 200
const NODE_MIN_H = 132
/** 工具节点的设计宽度与最小宽度（与 workspace-v4.css 的 .wf-node.is-tool 一致）：
 *  提示词区底部的参数行需要这个宽度才能一行放下，不被过度压缩 */
const TOOL_W = 630
const TOOL_MIN_W = 360
/** 展开参数面板时的最小尺寸基准：工具节点最小宽度、视口最小高度（参数行已收进二级浮层，不再需要设计宽度） */
const EXPANDED_MIN_W = TOOL_MIN_W
const VIEWPORT_MIN_H = 96

/** 节点未挂载到 DOM 时的估算尺寸 */
const nodeFallbackSize = (n: WorkflowNode) => ({
  w: n.type === 'tool' ? TOOL_W : 384,
  h: n.type === 'tool' ? 540 : n.type === 'source' ? 258 : 225,
})

const measureNode = (n: WorkflowNode) => {
  const el = document.getElementById(`wfnode_${n.id}`)
  const fb = nodeFallbackSize(n)
  return { w: el?.offsetWidth || fb.w, h: el?.offsetHeight || fb.h }
}

/**
 * 展开参数面板时的最小尺寸：宽度取工具节点设计宽度，高度 = 视口高度 + 参数面板完整内容高。
 * 视口高度沿用展开前的值（图像区不被挤压），多出来的高度全部让给参数区。
 */
const expandedMinSize = (nodeId: string, viewportH: number) => {
  const el = document.getElementById(`wfnode_${nodeId}`)
  const params = el?.querySelector('.krea-params') as HTMLElement | null
  if (!el || !params) return null
  // 接入参数块已独立于 .krea-params（卡片的第一块分区），算最小高度时要单独加回来
  const inputs = el.querySelector('.krea-inputs') as HTMLElement | null
  return {
    w: EXPANDED_MIN_W,
    h: Math.max(VIEWPORT_MIN_H, viewportH) + params.scrollHeight + (inputs?.scrollHeight || 0),
  }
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
    expandedWfNodeIds,
    wfInputPanelOpen,
    focusWfNodeId,
    focusWfNodeSeq,
    branchPrompt,
    setAsideOpen,
    setAsideTab,
    setWfCam,
    setGlobalSpecInject,
    setSelectedWfNodeIds,
    setExpandedWfNodeIds,
    toggleExpandedWfNode,
    focusWfNode,
    undoWorkflow,
    redoWorkflow,
    addSourceNodeFromMaterial,
    swapSourceNodeMaterial,
    appendToolNode,
    updateWfNodeParams,
    pickRefForToolNode,
    moveWfNodes,
    resizeWfNode,
    connectWfEdge,
    deleteWfEdge,
    duplicateWfNode,
    deleteWfNodes,
    copySelectedWfNodes,
    copyWfNode,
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
  const [resizingNodeId, setResizingNodeId] = useState<string | null>(null)
  const [glide, setGlide] = useState(false)
  /** 底部工具坞是否已「激活」：平移或缩放过画布后才出现；选中节点期间不显示，避免遮挡参数区 */
  const [hudArmed, setHudArmed] = useState(false)
  /** Flow 语音悬停节点追踪（纯 ref，避免 mousemove 触发组件重渲染） */
  const hoveredWfNodeIdRef = useRef<string | null>(null)
  const flowCandidateBadges = useFlowVoiceStore((s) => s.candidateBadges)
  const flowDangerIds = useFlowVoiceStore((s) => s.dangerPreviewIds)
  const flowReadyRunIds = useFlowVoiceStore((s) => s.readyRunIds)
  const flowShowIndexBadges = useFlowVoiceStore((s) => s.showIndexBadges)
  const flowFocusNodeId = useFlowVoiceStore((s) => s.focusNodeId)
  const stickyHandleMap = useFlowVoiceStore((s) => s.stickyHandleByNodeId)

  // 当用户单选某个节点时，同步更新 Flow 的持久话题焦点
  useEffect(() => {
    if (selectedWfNodeIds.length === 1) {
      const id = selectedWfNodeIds[0]
      const node = wfNodes.find((n) => n.id === id)
      if (node && node.type !== 'spec') {
        useFlowVoiceStore.getState().setFocusNodeId(id)
      }
    }
  }, [selectedWfNodeIds, wfNodes])

  // 为画布节点维护会话内固定短句柄（#1/#2/#3 绝不随缩放/平移重排）
  useEffect(() => {
    useFlowVoiceStore.getState().ensureStickyHandles(projectId, wfNodes)
  }, [projectId, wfNodes])
  /** 多选模式：点击节点即增删选择（不必按 Shift），Esc 退出 */
  const [multiSelectMode, setMultiSelectMode] = useState(false)
  /** 光标所在的画布坐标，Ctrl+V 粘贴到光标处用 */
  const mouseWorldRef = useRef<{ x: number; y: number } | null>(null)
  const glideTimerRef = useRef<number | undefined>(undefined)
  const glideRafRef = useRef<number | undefined>(undefined)
  const [viewport, setViewport] = useState({ w: 1200, h: 720 })
  const initialMountRef = useRef(true)
  const prevExpandedRef = useRef<string[]>(expandedWfNodeIds)
  /** 展开节点的视口（图像区）渲染高度，收起时据此写回节点高度，保证图像区高度不变 */
  const viewportHRef = useRef<Record<string, number>>({})
  /** 名称按下位置：区分「点击名称展开 / 收起」与「按住名称拖动节点」 */
  const nameDownRef = useRef<{ x: number; y: number } | null>(null)
  const nameClickTimerRef = useRef<number | undefined>(undefined)
  const [spacePan, setSpacePan] = useState(false)
  // 连线草稿：状态只保存「从哪个节点拉出」，几何走 ref + 直接写 SVG 属性，避免每次 mousemove 重渲染整块画布
  const [draftWireFromId, setDraftWireFromId] = useState<string | null>(null)
  const draftWireGeoRef = useRef<{ x1: number; y1: number; x2: number; y2: number } | null>(null)
  /** 正在被拖出（扯断）的连线 id：拖拽期间隐藏原连线，松手未落到节点上即删除 */
  const [detachingEdgeId, setDetachingEdgeId] = useState<string | null>(null)
  const draftPathRef = useRef<SVGPathElement | null>(null)
  const draftTipRef = useRef<SVGCircleElement | null>(null)
  const draftTipRingRef = useRef<SVGCircleElement | null>(null)
  const [marquee, setMarquee] = useState<{ x: number; y: number; w: number; h: number } | null>(null)
  const [pulseNodeId, setPulseNodeId] = useState<string | null>(null)
  const [draggingPickMat, setDraggingPickMat] = useState<WorkspaceNode | null>(null)
  const [measureTick, setMeasureTick] = useState(0)
  /** 鼠标悬浮在卡片及周围一圈的工具节点（运行按钮据此在卡片外侧出现） */
  const [nearRunId, setNearRunId] = useState<string | null>(null)

  /** 节点实测尺寸（运行按钮越界判断、悬浮范围判断用） */
  const nodeSizeMap = useMemo(() => {
    const m = new Map<string, { w: number; h: number }>()
    wfNodes.forEach((n) => m.set(n.id, measureNode(n)))
    return m
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wfNodes, measureTick])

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
    image: ['doubao-seedream-5-5-261028', 'qwen-image'],
    video: [
      'MiniMax-H3',
      'minimax-h3-lite',
      'doubao-seedance-2-5-260628',
      'wan3.0-video-prime',
      'wan3.0-video',
      'alibaba/happywan-prime',
      'alibaba/happywan',
      'minimax/minimax-h3-highspeed',
    ],
    threed: ['hy-3d-3.0', 'hy-3d-3.1'],
    text: ['deepseek-v4.1-flash', 'qwen/qwen4-max', 'z-ai/glm-5.4', 'kimi-k3'],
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
  }, [wfNodes, wfEdges, wfGroups, expandedWfNodeIds, collapsedGroups, topMode, wfInputPanelOpen])

  // 接入参数栏展开 / 收起伴随 240ms 的节点 top 平移与列表高度过渡：
  // 过渡全程逐帧刷新连线几何，并在结束后最终吸附，防止连线停留在旧位置或半路
  const inputPanelSyncMountedRef = useRef(false)
  useEffect(() => {
    if (!inputPanelSyncMountedRef.current) {
      inputPanelSyncMountedRef.current = true
      return
    }
    let raf = 0
    const t0 = performance.now()
    const step = () => {
      setMeasureTick((t) => t + 1)
      if (performance.now() - t0 < 300) {
        raf = window.requestAnimationFrame(step)
      }
    }
    raf = window.requestAnimationFrame(step)
    return () => {
      if (raf) window.cancelAnimationFrame(raf)
    }
  }, [wfInputPanelOpen])

  // 节点内容自身变高变矮（展开参数 / 接入参数、素材加载）后刷新连线端点与分组框：
  // 工具节点的高度是内容驱动的，不经过 wfNodes 更新
  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => setMeasureTick((t) => t + 1))
    wfNodes.forEach((n) => {
      const el = document.getElementById(`wfnode_${n.id}`)
      if (el) ro.observe(el)
    })
    return () => ro.disconnect()
  }, [wfNodes])

  // 每次渲染后记录展开节点的视口高度（收起发生在下一次渲染，需提前留档）
  useLayoutEffect(() => {
    for (const id of expandedWfNodeIds) {
      const vp = document.getElementById(`wfnode_${id}`)?.querySelector('.krea-viewport') as HTMLElement | null
      if (vp) viewportHRef.current[id] = vp.offsetHeight
    }
  })

  // 展开参数面板时节点自动变高、视口高度不变；收起时节点高度写回为视口高度，图像区不被拉高
  useEffect(() => {
    const prev = prevExpandedRef.current
    prevExpandedRef.current = expandedWfNodeIds
    const raf = window.requestAnimationFrame(() => {
      const st = useWorkflowStore.getState()
      // 新展开：收起态下视口占满节点，展开后视口高度不变，节点补上参数面板完整高度
      for (const id of expandedWfNodeIds) {
        if (prev.includes(id)) continue
        const node = st.wfNodes.find((n) => n.id === id)
        if (!node || (node.w == null && node.h == null)) continue
        const min = expandedMinSize(id, node.h ?? 0)
        if (!min) continue
        const patch: { w?: number; h?: number } = {}
        if (node.w != null && node.w < min.w) patch.w = min.w
        if (node.h != null && node.h < min.h) patch.h = min.h
        if (patch.w != null || patch.h != null) st.resizeWfNode(id, patch)
      }
      // 新收起：节点高度 = 视口高度（参数区占位被回收，图像区高度保持不变）
      for (const id of prev) {
        if (expandedWfNodeIds.includes(id)) continue
        const node = st.wfNodes.find((n) => n.id === id)
        const vh = viewportHRef.current[id]
        delete viewportHRef.current[id]
        if (!node || node.h == null || vh == null) continue
        if (node.h !== vh) st.resizeWfNode(id, { h: vh })
      }
    })
    return () => window.cancelAnimationFrame(raf)
  }, [expandedWfNodeIds])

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
  /** 带缓动的镜头移动（聚焦、适应画布、小地图跳转、按钮缩放） */
  const glideCam = (cam: { x: number; y: number; scale: number }) => {
    window.clearTimeout(glideTimerRef.current)
    window.cancelAnimationFrame(glideRafRef.current ?? 0)
    setGlide(true)
    // 过渡属性先落地一帧再改相机：同一帧内同时加过渡和改值，浏览器可能直接跳到终点
    glideRafRef.current = window.requestAnimationFrame(() => {
      glideRafRef.current = undefined
      setWfCam(cam)
      glideTimerRef.current = window.setTimeout(() => setGlide(false), CAM_GLIDE_MS + 60)
    })
  }

  const stopGlide = () => {
    window.clearTimeout(glideTimerRef.current)
    window.cancelAnimationFrame(glideRafRef.current ?? 0)
    glideRafRef.current = undefined
    setGlide(false)
  }

  /** 以指定屏幕点为锚点缩放（默认画布中心） */
  const zoomAt = (nextScale: number, clientX?: number, clientY?: number, smooth = false) => {
    const layer = layerRef.current
    if (!layer) return
    const cam = useWorkflowStore.getState().wfCam
    const s = Number(clampScale(nextScale).toFixed(3))
    if (s === cam.scale) return
    // 缩放过画布 → 激活底部工具坞
    setHudArmed(true)
    const anchor = clientX != null && clientY != null ? layerPoint(clientX, clientY) : null
    const px = anchor ? anchor.x : layer.clientWidth / 2
    const py = anchor ? anchor.y : layer.clientHeight / 2
    const wx = (px - cam.x) / cam.scale
    const wy = (py - cam.y) / cam.scale
    const next = { scale: s, x: Math.round(px - wx * s), y: Math.round(py - wy * s) }
    if (smooth) glideCam(next)
    else setWfCam(next)
  }

  /** 以整张节点卡片（含上侧外置标题；竖屏侧置提示词包含右侧面板；处理节点包含左细栏 + 主卡 + 右编辑栏整体）为参考单位取景 */
  const focusNodeView = (id: string) => {
    const layer = layerRef.current
    const st = useWorkflowStore.getState()
    const node = st.wfNodes.find((n) => n.id === id)
    if (!layer || !node) return
    const el = document.getElementById(`wfnode_${id}`)
    const fb = nodeFallbackSize(node)
    const w = el?.offsetWidth || fb.w
    // 按节点真实渲染高度取景（避免处理节点等紧凑卡片被 400px 兜底高度撑高，导致取景偏上且放大不足）
    const h = el?.offsetHeight || fb.h
    const titleH = 24 // 标题在节点外部上侧，取景框要把标题一起算进去
    const isNodeExpanded = st.expandedWfNodeIds.includes(id)
    const isProcExp = node.type === 'tool' && isNodeExpanded && isProcessTool(node.toolId)
    const sideParams =
      node.type === 'tool' &&
      isNodeExpanded &&
      !isProcExp &&
      isPortraitSideParams(node.toolId, node.params?.ratio)

    let leftExtra = 0
    let rightExtra = 0
    let extraTop = titleH
    let extraBottom = 0
    if (isProcExp) {
      const railEl = el?.querySelector('.krea-proc-rail') as HTMLElement | null
      const panelEl = el?.querySelector('.krea-proc-panel') as HTMLElement | null
      const dockEl = el?.querySelector('.krea-proc-bottom-dock') as HTMLElement | null
      leftExtra = PROC_RAIL_GAP + (railEl?.offsetWidth || PROC_RAIL_WIDTH)
      rightExtra = PROC_PANEL_GAP + (panelEl?.offsetWidth || PROC_PANEL_WIDTH)
      const sideMaxH = Math.max(panelEl?.offsetHeight || 0, railEl?.offsetHeight || 0)
      const verticalOverflow = Math.max(0, Math.ceil((sideMaxH - h) / 2))
      const dockExtra = dockEl ? 14 + dockEl.offsetHeight : 46
      extraTop = Math.max(titleH, verticalOverflow)
      extraBottom = Math.max(dockExtra, verticalOverflow)
    } else if (sideParams) {
      const sideEl = el?.querySelector('.krea-params') as HTMLElement | null
      rightExtra = SIDE_PARAMS_GAP + (sideEl?.offsetWidth || SIDE_PARAMS_WIDTH)
    }

    const bw = Math.max(1, leftExtra + w + rightExtra)
    const bh = Math.max(1, h + extraTop + extraBottom)
    const vw = layer.clientWidth || 1200
    const vh = layer.clientHeight || 720
    // 选中节点期间底部工具坞会自动隐藏，处理节点四边保持对称舒展边距，确保整套工作台居中且占据主体画面
    const leftInset = st.asideOpen ? 304 : isProcExp ? 24 : 16
    const rightInset = isProcExp ? 24 : 16
    const topInset = isProcExp ? 20 : 12
    const bottomInset = isProcExp ? 20 : 58
    const availW = Math.max(240, vw - leftInset - rightInset)
    const availH = Math.max(200, vh - topInset - bottomInset)
    const fillRatio = isProcExp ? 0.94 : 0.96
    const rawScale = Math.min((availW * fillRatio) / bw, (availH * fillRatio) / bh)
    const scale = Number(clampScale(Math.min(1.85, rawScale)).toFixed(3))
    const originX = node.x - leftExtra
    const originY = node.y - extraTop
    glideCam({
      scale,
      x: Math.round(leftInset + (availW - bw * scale) / 2 - originX * scale),
      y: Math.round(topInset + (availH - bh * scale) / 2 - originY * scale),
    })
  }

  /** 双击工具节点（图像区）：只展开提示词区、不展开接入参数栏，并将整张卡片居中适配为画面主体 */
  const expandAndFocus = (id: string) => {
    const st = useWorkflowStore.getState()
    const hadInputOpen = Boolean(st.wfInputPanelOpen[id])
    if (hadInputOpen) st.setWfInputPanelOpen(id, false)
    if (!st.expandedWfNodeIds.includes(id)) toggleExpandedWfNode(id)
    setSelectedWfNodeIds([id])
    // 若接入参数栏正在收起归位，等 260ms 稳定后再按仅展开提示词区的整卡尺寸取景
    if (hadInputOpen) {
      window.setTimeout(() => focusNodeView(id), 260)
    } else {
      window.requestAnimationFrame(() =>
        window.requestAnimationFrame(() => focusNodeView(id)),
      )
    }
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
        // 拖线中按 Esc：先取消这次拖线（含临时展开的卡片），别顺手把选中/展开态也一起清掉
        const d = dragRef.current
        if (d && (d.kind === 'wire' || d.kind === 'detach')) {
          endDraftWire()
          return
        }
        if (multiSelectMode) {
          setMultiSelectMode(false)
          return
        }
        if (addMenu || nodeMenu || filterOpen || spatialPaintNodeId) {
          setAddMenu(null)
          setNodeMenu(null)
          setFilterOpen(false)
          setSpatialPaintNodeId(null)
        } else {
          setSelectedWfNodeIds([])
          setExpandedWfNodeIds([])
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
        // 粘贴到光标处；还没移动过鼠标时退回画布中心
        const layer = layerRef.current
        const cam = useWorkflowStore.getState().wfCam
        const at =
          mouseWorldRef.current ||
          ({
            x: ((layer?.clientWidth || viewport.w) / 2 - cam.x) / cam.scale,
            y: ((layer?.clientHeight || viewport.h) / 2 - cam.y) / cam.scale,
          } as { x: number; y: number })
        pasteWfNodes(at)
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
  }, [topMode, selectedWfNodeIds, addMenu, nodeMenu, filterOpen, spatialPaintNodeId, multiSelectMode])

  // 拖拽状态机（pan / nodes / wire / marquee）
  const dragRef = useRef<
    | null
    | { kind: 'pan'; sx: number; sy: number; ox: number; oy: number; moved: boolean }
    | { kind: 'nodes'; sx: number; sy: number; origins: Array<{ id: string; ox: number; oy: number }>; moved: boolean }
    | { kind: 'wire'; fromId: string; x1: number; y1: number }
    /** 从下游参数行圆点拖出已有连线：toId 为原终点、paramKey 为原参数，落到别处松手即断开 / 改接 */
    | {
        kind: 'detach'
        fromId: string
        toId: string
        edgeId: string
        paramKey?: string
        x1: number
        y1: number
        sx: number
        sy: number
      }
    | { kind: 'marquee'; sx: number; sy: number }
    | {
        kind: 'resize'
        id: string
        dir: ResizeDir
        sx: number
        sy: number
        ow: number
        oh: number
        /** 拖拽开始时视口（图像区）的渲染高度，展开态下作为不可压缩的下限 */
        vh: number
        ox: number
        oy: number
        moved: boolean
      }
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

  /* ---------- 拖线落点：命中的参数行高亮 + 收起态卡片悬停自动展开 ---------- */

  /** 本次拖线期间被「悬停自动展开」的节点：只记在 ref 里，用户自己展开的卡片一律不碰 */
  const wireTempExpandedRef = useRef<Set<string>>(new Set())
  /** 当前高亮着的参数行 DOM：直接改 class，避免为了一次 hover 写入 store */
  const wireHoverRowRef = useRef<HTMLElement | null>(null)
  const wireHoverTargetRef = useRef<EventTarget | null>(null)
  const wireHoverRafRef = useRef(0)

  const setWireHoverRow = (rowEl: HTMLElement | null) => {
    if (wireHoverRowRef.current === rowEl) return
    wireHoverRowRef.current?.classList.remove('is-wire-target')
    rowEl?.classList.add('is-wire-target')
    wireHoverRowRef.current = rowEl
  }

  /** 指针下的「参数行 / 卡片」：高亮与松手落点用的是同一套判定，所见即所得 */
  const wireHitOf = (target: EventTarget | null) => {
    const el = target as HTMLElement | null
    const rowEl = el?.closest?.<HTMLElement>('[data-param-key]') ?? null
    const cardEl = el?.closest?.<HTMLElement>('.wf-node') ?? null
    const id = cardEl?.id || ''
    return { rowEl, nodeId: id.startsWith('wfnode_') ? id.slice('wfnode_'.length) : null }
  }

  /**
   * 拖线中的落点判定：高亮命中的参数行，松手即接到该参数；
   * 指针进入「收起态」的 tool 卡片时临时展开并打开参数面板，否则卡片上没有可落线的圆点。
   */
  const updateWireHover = (target: EventTarget | null) => {
    const d = dragRef.current
    if (!d || (d.kind !== 'wire' && d.kind !== 'detach')) return
    const { rowEl, nodeId } = wireHitOf(target)
    setWireHoverRow(rowEl)
    const temp = wireTempExpandedRef.current
    // 指针离开上一张临时展开的卡 → 收回
    for (const id of Array.from(temp)) {
      if (id === nodeId) continue
      temp.delete(id)
      const s = useWorkflowStore.getState()
      s.setExpandedWfNodeIds(s.expandedWfNodeIds.filter((x) => x !== id))
      s.setWfInputPanelOpen(id, false)
    }
    // 起点自己那张卡不展开：拖线一开始指针就压在它上面
    if (!nodeId || nodeId === d.fromId || temp.has(nodeId)) return
    const st = useWorkflowStore.getState()
    const node = st.wfNodes.find((n) => n.id === nodeId)
    if (!node || node.type !== 'tool' || st.expandedWfNodeIds.includes(nodeId)) return
    temp.add(nodeId)
    st.setExpandedWfNodeIds([...st.expandedWfNodeIds, nodeId])
    st.setWfInputPanelOpen(nodeId, true)
  }

  /** 每帧最多判定一次：mousemove 高频触发，closest 与 store 写入没必要跟着跑 */
  const scheduleWireHover = (target: EventTarget | null) => {
    wireHoverTargetRef.current = target
    if (wireHoverRafRef.current) return
    wireHoverRafRef.current = window.requestAnimationFrame(() => {
      wireHoverRafRef.current = 0
      updateWireHover(wireHoverTargetRef.current)
    })
  }

  /** 松手 / Esc / 取消拖线时统一收尾：清掉行高亮、待判定帧与所有临时展开的卡片 */
  const releaseWireHover = () => {
    wireHoverTargetRef.current = null
    if (wireHoverRafRef.current) {
      window.cancelAnimationFrame(wireHoverRafRef.current)
      wireHoverRafRef.current = 0
    }
    setWireHoverRow(null)
    const temp = wireTempExpandedRef.current
    if (!temp.size) return
    const st = useWorkflowStore.getState()
    st.setExpandedWfNodeIds(st.expandedWfNodeIds.filter((id) => !temp.has(id)))
    for (const id of temp) st.setWfInputPanelOpen(id, false)
    temp.clear()
  }

  /** 收尾草稿连线：清除几何、草稿节点与被扯断连线的标记 */
  const endDraftWire = () => {
    draftWireGeoRef.current = null
    setDraftWireFromId(null)
    setDetachingEdgeId(null)
    dragRef.current = null
    releaseWireHover()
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
          // 拖动过画布背景 → 激活底部工具坞
          setHudArmed(true)
        }
        setWfCam({
          ...useWorkflowStore.getState().wfCam,
          x: Math.round(d.ox + (e.clientX - d.sx) / lp.k),
          y: Math.round(d.oy + (e.clientY - d.sy) / lp.k),
        })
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
      } else if ((d.kind === 'wire' || d.kind === 'detach') && layerRef.current) {
        const cam = useWorkflowStore.getState().wfCam
        const x2 = (lp.x - cam.x) / cam.scale
        const y2 = (lp.y - cam.y) / cam.scale
        draftWireGeoRef.current = { x1: d.x1, y1: d.y1, x2, y2 }
        paintDraftWire()
        // 落点判定跟着指针走：高亮参数行 + 收起态卡片悬停自动展开
        scheduleWireHover(e.target)
      } else if (d.kind === 'marquee') {
        setMarquee({
          x: toFixedCoord(Math.min(e.clientX, d.sx)),
          y: toFixedCoord(Math.min(e.clientY, d.sy)),
          w: toFixedCoord(Math.abs(e.clientX - d.sx)),
          h: toFixedCoord(Math.abs(e.clientY - d.sy)),
        })
      } else if (d.kind === 'resize') {
        const cam = useWorkflowStore.getState().wfCam
        const dx = (e.clientX - d.sx) / (cam.scale * lp.k)
        const dy = (e.clientY - d.sy) / (cam.scale * lp.k)
        const west = d.dir.includes('w')
        const north = d.dir.includes('n')
        const east = d.dir.includes('e')
        const south = d.dir.includes('s')
        const patch: { x?: number; y?: number; w?: number; h?: number } = {}
        const st = useWorkflowStore.getState()
        const target = st.wfNodes.find((x) => x.id === d.id)
        const isTool = target?.type === 'tool'
        // 展开参数面板时最小尺寸放大到「视口原高度 + 参数区完整显示」所需大小，避免缩小后图像被挤压、参数被裁掉
        const isExpanded = st.expandedWfNodeIds.includes(d.id)
        const min = (isExpanded && expandedMinSize(d.id, d.vh)) || {
          w: isTool ? TOOL_MIN_W : NODE_MIN_W,
          h: NODE_MIN_H,
        }
        // 图像 / 视频生成：图像区高度由所选比例决定，节点只能等比例缩放（只写宽度，高度跟着比例走），
        // 否则手动拉宽拉高会让卡片里多出图像区之外的空余（留白）
        const lockedAspect = target && isMediaGenTool(target.toolId) ? mediaAspect(target.params?.ratio) : null
        if (lockedAspect) {
          // 横向位移直接改宽度；纵向位移按比例换算成宽度增量，取位移更大的那一轴
          const dwX = west ? -dx : east ? dx : 0
          const dwY = (north ? -dy : south ? dy : 0) * lockedAspect
          const dw = Math.abs(dwX) >= Math.abs(dwY) ? dwX : dwY
          const w = Math.max(min.w, d.ow + dw)
          patch.w = w
          // 左 / 上手柄拖拽时对边保持不动
          if (west) patch.x = d.ox + (d.ow - w)
          if (north) patch.y = d.oy - (w - d.ow) / lockedAspect
        } else {
          // 只写回被拖拽的那个维度，另一维保持内容自适应（展开态下不足最小尺寸时一并补齐）
          if (east || west) {
            const w = west ? d.ow - dx : d.ow + dx
            if (w < min.w) {
              patch.w = min.w
              if (west) patch.x = d.ox + (d.ow - min.w)
            } else {
              patch.w = w
              if (west) patch.x = d.ox + dx
            }
          } else if (d.ow < min.w) {
            patch.w = min.w
          }
          if (south || north) {
            const h = north ? d.oh - dy : d.oh + dy
            if (h < min.h) {
              patch.h = min.h
              if (north) patch.y = d.oy + (d.oh - min.h)
            } else {
              patch.h = h
              if (north) patch.y = d.oy + dy
            }
          } else if (d.oh < min.h) {
            patch.h = min.h
          }
        }
        const firstMove = !d.moved
        if (firstMove) {
          if (Math.abs(e.clientX - d.sx) < 2 && Math.abs(e.clientY - d.sy) < 2) return
          d.moved = true
          setResizingNodeId(d.id)
        }
        resizeWfNode(d.id, patch, firstMove)
      }
    }

    const onUp = (e: MouseEvent) => {
      const d = dragRef.current
      if (!d) return
      if (d.kind === 'pan' && !d.moved) {
        setSelectedWfNodeIds([])
        setExpandedWfNodeIds([])
      } else if (d.kind === 'wire') {
        endDraftWire()
      } else if (d.kind === 'detach') {
        // 拖出参数行后落在空白处 → 扯断；落在节点上（未命中合法目标）或原地松手 → 保留原连线
        const moved = Math.abs(e.clientX - d.sx) > 3 || Math.abs(e.clientY - d.sy) > 3
        const overNode = (e.target as HTMLElement | null)?.closest?.('.wf-node')
        endDraftWire()
        // 断开时把参数上的显式绑定一起摘掉，否则下次连回来会被它抢回原参数行
        if (moved && !overNode) {
          if (d.paramKey) useWorkflowStore.getState().unbindToolNodeInput(d.toId, d.paramKey, d.fromId)
          else useWorkflowStore.getState().deleteWfEdge(d.edgeId)
        }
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
      setResizingNodeId(null)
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
    setHudArmed(true)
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

  /** 平滑缩放并居中聚焦指定节点（未传或空数组则退回 fitView 适应全部） */
  const fitTargetNodes = (targetIds: string[], padding = 0.16) => {
    const layer = layerRef.current
    if (!layer) return
    const st = useWorkflowStore.getState()
    const targets = targetIds.length
      ? st.wfNodes.filter((n) => targetIds.includes(n.id))
      : []
    if (!targets.length) {
      fitView()
      return
    }
    setHudArmed(true)
    // 如果目标节点所在分组处于折叠态，自动展开
    const nextCollapsed = { ...st.collapsedGroups }
    let changedCollapse = false
    st.wfGroups.forEach((g) => {
      if (nextCollapsed[g.id] && g.nodeIds.some((id) => targetIds.includes(id))) {
        nextCollapsed[g.id] = false
        changedCollapse = true
      }
    })
    if (changedCollapse) useWorkflowStore.setState({ collapsedGroups: nextCollapsed })

    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    targets.forEach((n) => {
      const { w, h } = measureNode(n)
      minX = Math.min(minX, n.x)
      minY = Math.min(minY, n.y - 24)
      maxX = Math.max(maxX, n.x + w)
      maxY = Math.max(maxY, n.y + h)
    })
    const vw = layer.clientWidth || 1200
    const vh = layer.clientHeight || 720
    const padX = Math.max(48, vw * padding)
    const padY = Math.max(56, vh * padding)
    const leftInset = st.asideOpen ? 312 : padX
    const availW = Math.max(240, vw - leftInset - padX)
    const availH = Math.max(200, vh - padY - 128)
    const bw = Math.max(1, maxX - minX)
    const bh = Math.max(1, maxY - minY)
    const s = Number(clampScale(Math.min(availW / bw, availH / bh, 1.15)).toFixed(3))
    glideCam({
      scale: s,
      x: Math.round(leftInset + (availW - bw * s) / 2 - minX * s),
      y: Math.round(padY + (availH - bh * s) / 2 - minY * s),
    })
  }

  /** 判断给定节点是否全部舒适地处于当前视口内（用于避免微调参数时视野乱跳） */
  const areNodesInViewport = (targetIds: string[], marginPx = 44): boolean => {
    const layer = layerRef.current
    if (!layer || !targetIds.length) return false
    const st = useWorkflowStore.getState()
    const vw = layer.clientWidth || 1200
    const vh = layer.clientHeight || 720
    const leftInset = st.asideOpen ? 312 : marginPx
    const rightBound = vw - marginPx
    const topBound = marginPx
    const bottomBound = vh - 112
    for (const id of targetIds) {
      const n = st.wfNodes.find((x) => x.id === id)
      if (!n) return false
      const { w, h } = measureNode(n)
      const sx1 = n.x * st.wfCam.scale + st.wfCam.x
      const sy1 = n.y * st.wfCam.scale + st.wfCam.y
      const sx2 = (n.x + w) * st.wfCam.scale + st.wfCam.x
      const sy2 = (n.y + h) * st.wfCam.scale + st.wfCam.y
      if (sx1 < leftInset || sx2 > rightBound || sy1 < topBound || sy2 > bottomBound) {
        return false
      }
    }
    return true
  }

  /** 智能意图运镜调度：只在需要框选时平滑推拉，微调参数时不打扰当前视野 */
  const applyCameraIntent = (intent: FlowCameraIntent, targetIds: string[]) => {
    if (intent === 'none') return
    if (intent === 'fit_all') {
      fitView()
      return
    }
    if (!targetIds.length) return
    if (intent === 'param_patch') {
      if (areNodesInViewport(targetIds, 36)) return
      fitTargetNodes(targetIds, 0.24)
      return
    }
    if (intent === 'wire') {
      if (areNodesInViewport(targetIds, 36)) return
      fitTargetNodes(targetIds, 0.22)
      return
    }
    if (intent === 'inspiration' || intent === 'compare') {
      fitTargetNodes(targetIds, 0.14)
      return
    }
    if (intent === 'preview_focus') {
      fitTargetNodes(targetIds, 0.10)
      return
    }
    fitTargetNodes(targetIds, 0.20)
  }

  /** 展开并聚焦工具节点面板（支持直接呼起涂抹蒙版弹层或底部剪辑台） */
  const openToolPanel = (nodeId: string, opts?: { openSpatialPaint?: boolean; openTimeline?: boolean }) => {
    if (opts?.openTimeline) {
      useWorkspaceStore.getState().toggleTimeline(true)
    }
    const st = useWorkflowStore.getState()
    const node = st.wfNodes.find((n) => n.id === nodeId)
    if (!node) return
    if (node.type === 'tool') {
      if (!st.expandedWfNodeIds.includes(nodeId)) {
        st.setExpandedWfNodeIds([...st.expandedWfNodeIds, nodeId])
      }
    }
    st.setSelectedWfNodeIds([nodeId])
    useFlowVoiceStore.getState().setFocusNodeId(nodeId)
    if (opts?.openSpatialPaint && node.type === 'tool') {
      setSpatialPaintNodeId(nodeId)
    }
    window.requestAnimationFrame(() => applyCameraIntent('create', [nodeId]))
  }

  /** 兼容保留：按固定短句柄 map 暴露可见节点信息（绝不随视口重排编号！） */
  const visibleIndexMap = useMemo(() => {
    const cam = wfCam
    const vw = viewport.w || 1200
    const vh = viewport.h || 720
    const map = new Map<string, { index: number; nx: number; ny: number; region: string }>()
    for (const n of visibleNodes) {
      if (n.type === 'spec' || n.id === 'n_agents') continue
      const stickyNum = stickyHandleMap[n.id]
      if (stickyNum == null) continue
      const fb = nodeFallbackSize(n)
      const cx = (n.x + fb.w / 2) * cam.scale + cam.x
      const cy = (n.y + fb.h / 2) * cam.scale + cam.y
      const nx = cx / vw
      const ny = cy / vh
      const col = nx < 0.34 ? '左' : nx > 0.66 ? '右' : '中'
      const row = ny < 0.34 ? '上' : ny > 0.66 ? '下' : '中'
      const region = col === '中' && row === '中' ? '居中' : `${col}${row}`
      map.set(n.id, {
        index: stickyNum,
        nx: Number(Math.max(0, Math.min(1, nx)).toFixed(2)),
        ny: Number(Math.max(0, Math.min(1, ny)).toFixed(2)),
        region,
      })
    }
    return map
  }, [visibleNodes, wfCam, viewport.w, viewport.h, stickyHandleMap])

  const getViewportDigest = (): FlowCanvasDigest => {
    const st = useWorkflowStore.getState()
    const flowSt = useFlowVoiceStore.getState()
    const cleanNodes = st.wfNodes.filter((n) => n.type !== 'spec' && n.id !== 'n_agents')
    const stickyMap = flowSt.ensureStickyHandles(projectId, cleanNodes)
    const groupOfNode = new Map<string, string>()
    const groupHandleMap: Record<string, string> = {}
    const groupIdToHandle = new Map<string, string>()

    st.wfGroups.forEach((g, gi) => {
      const gh = `g${gi + 1}`
      groupHandleMap[gh] = g.id
      groupIdToHandle.set(g.id, gh)
      g.nodeIds.forEach((id) => groupOfNode.set(id, g.id))
    })

    const handleMap: Record<string, string> = {}
    const idToHandle = new Map<string, string>()
    const nodes: FlowNodeDigestItem[] = cleanNodes.map((n) => {
      const idx = stickyMap[n.id]
      const h = `#${idx}`
      handleMap[h] = n.id
      idToHandle.set(n.id, h)
      const vis = visibleIndexMap.get(n.id)
      const promptHead = n.params?.prompt ? n.params.prompt.replace(/\s+/g, ' ').trim().slice(0, 56) : undefined
      return {
        id: n.id,
        index: idx,
        title: n.title,
        type: n.type,
        kind: n.kind,
        region: vis?.region ?? '视口外',
        norm_xy: vis ? [vis.nx, vis.ny] : [-1, -1],
        group_id: groupOfNode.get(n.id) || null,
        ...(promptHead ? { prompt_head: promptHead } : {}),
        ...(n.params?.model ? { model: n.params.model } : {}),
        ...(n.params?.ratio ? { ratio: n.params.ratio } : {}),
        ...(n.materialNodeId != null ? { materialNodeId: n.materialNodeId } : {}),
        ...(n.outputFileRef ? { fileRef: n.outputFileRef } : {}),
        ...(n.isInspiration ? { isInspiration: true, inspirationStyleTag: n.inspirationStyleTag } : {}),
        ...(n.isCompareOld ? { isCompareOld: true } : {}),
      }
    })
    nodes.sort((a, b) => a.index - b.index)

    const nodeById = new Map(cleanNodes.map((n) => [n.id, n]))
    const hoveredId = hoveredWfNodeIdRef.current
    const focusId =
      (flowSt.focusNodeId && nodeById.has(flowSt.focusNodeId) ? flowSt.focusNodeId : null) ||
      (st.selectedWfNodeIds.length === 1 && nodeById.has(st.selectedWfNodeIds[0]) ? st.selectedWfNodeIds[0] : null)

    // 计算每个节点的左右空间邻居（帮模型秒懂“把这个节点和下个节点连起来”）
    const rightNeighborOf = new Map<string, string>()
    const leftNeighborOf = new Map<string, string>()
    for (const a of cleanNodes) {
      let bestRight: { id: string; score: number } | null = null
      let bestLeft: { id: string; score: number } | null = null
      for (const b of cleanNodes) {
        if (a.id === b.id || a.isCompareOld || b.isCompareOld) continue
        const dx = b.x - a.x
        const dy = Math.abs(b.y - a.y)
        if (dx > 40 && dy < 360) {
          const score = dx + dy * 1.4
          if (!bestRight || score < bestRight.score) bestRight = { id: b.id, score }
        }
        if (dx < -40 && dy < 360) {
          const score = -dx + dy * 1.4
          if (!bestLeft || score < bestLeft.score) bestLeft = { id: b.id, score }
        }
      }
      if (bestRight) rightNeighborOf.set(a.id, bestRight.id)
      if (bestLeft) leftNeighborOf.set(a.id, bestLeft.id)
    }

    // 面向 LLM 的「节点中心化紧凑拓扑文本」
    const topoLines: string[] = []

    // 顶部显式输出 [焦点状态]
    const focusParts: string[] = []
    if (focusId) {
      const fn = nodeById.get(focusId)!
      const emptyPromptNote = fn.type === 'tool' && !fn.params?.prompt?.trim() ? '(提示词为空)' : ''
      focusParts.push(`当前话题焦点:${idToHandle.get(focusId)}(${fn.title})${emptyPromptNote}`)
      const rId = rightNeighborOf.get(focusId)
      if (rId) {
        const rn = nodeById.get(rId)!
        focusParts.push(`焦点右邻/下个节点:${idToHandle.get(rId)}(${rn.title})`)
      }
      const lId = leftNeighborOf.get(focusId)
      if (lId) {
        const ln = nodeById.get(lId)!
        focusParts.push(`焦点左邻/上个节点:${idToHandle.get(lId)}(${ln.title})`)
      }
      const downIds = st.wfEdges.filter((e) => e.from === focusId).map((e) => e.to).filter((id) => nodeById.has(id))
      if (downIds.length) {
        focusParts.push(`焦点下游:${downIds.map((id) => idToHandle.get(id)).join(',')}`)
      }
    } else {
      focusParts.push('当前话题焦点:无')
    }
    if (st.selectedWfNodeIds.length) {
      focusParts.push(`选中:${st.selectedWfNodeIds.map((id) => idToHandle.get(id)).filter(Boolean).join(',')}`)
    }
    if (hoveredId && nodeById.has(hoveredId)) {
      focusParts.push(`悬停:${idToHandle.get(hoveredId)}`)
    }
    const nowTrail = Date.now()
    const trailHandles = flowSt.pointerTrail
      .filter((p) => nowTrail - p.ts < 12_000 && nodeById.has(p.nodeId))
      .map((p) => `${idToHandle.get(p.nodeId)}(${nodeById.get(p.nodeId)!.title})`)
    if (trailHandles.length >= 2) {
      focusParts.push(`近期鼠标指过:${trailHandles.join(' → ')}`)
    }
    topoLines.push(`[焦点状态] ${focusParts.join(' | ')}`)
    if (flowSt.lastTurnDiff) {
      topoLines.push(`[上轮画布变更] ${flowSt.lastTurnDiff}`)
    }

    for (const item of nodes.slice(0, 44)) {
      const n = nodeById.get(item.id)
      if (!n) continue
      const h = idToHandle.get(n.id) || `#${item.index}`
      const flags: string[] = []
      if (n.isInspiration) flags.push('灵感参考')
      else if (n.isCompareOld) flags.push('旧版对照')
      else if (n.type === 'source') flags.push(`源${n.kind === 'VIDEO' ? '视频' : n.kind === 'AUDIO' ? '音频' : n.kind === 'DOCUMENT' ? '文档' : '图'}`)
      else if (n.type === 'tool') {
        const sub = isProcessTool(n.toolId) ? resolveProcessSubTool(n.toolId, n.params?.extra?.subTool) : undefined
        const baseLabel =
          n.toolId === 'image.generate' ? '生图'
            : n.toolId === 'video.generate' ? '生视频'
              : n.toolId === 'audio.tts' ? '配音'
                : n.toolId === 'audio.music' ? '音乐'
                  : n.toolId === 'audio.sfx' ? '音效'
                    : n.toolId === 'edit.timeline' ? '剪辑台'
                      : n.kind
        flags.push(sub ? `${sub.label}` : baseLabel)
      } else {
        flags.push(n.kind)
      }
      if (focusId === n.id) flags.push('焦点')
      if (st.selectedWfNodeIds.includes(n.id)) flags.push('选中')
      if (hoveredId === n.id) flags.push('悬停')

      const meta: string[] = []
      if (n.params?.model) meta.push(`模型:${n.params.model}`)
      if (n.params?.ratio) meta.push(n.params.ratio)
      if (n.params?.resolution) meta.push(n.params.resolution)
      if (n.kind === 'VIDEO' && n.params?.durationSec) meta.push(`${n.params.durationSec}s`)

      const parts: string[] = [
        `${h} [${flags.join('·')}] ${n.title} (${item.region})${meta.length ? ` [${meta.join(' ')}]` : ''}`,
      ]
      if (n.inspirationStyleTag) parts.push(`风格:${n.inspirationStyleTag}`)
      if (n.params?.prompt && n.params.prompt.trim()) {
        const limit = focusId === n.id ? 200 : 56
        parts.push(`提示词:${n.params.prompt.replace(/\s+/g, ' ').trim().slice(0, limit)}`)
      }

      if (n.type === 'tool') {
        const upNodes = st.wfEdges
          .filter((e) => e.to === n.id)
          .map((e) => nodeById.get(e.from))
          .filter((x): x is typeof n => Boolean(x))
        if (upNodes.length > 0) {
          const bindings = resolveInputBindings(n, upNodes)
          const slotDesc = bindings
            .filter((b) => b.nodes.length > 0)
            .map((b) => {
              const ns = b.nodes.map((u) => `${idToHandle.get(u.id) || u.id}(${u.title})`).join(',')
              return `${b.param.key}/${b.param.label}:${ns}`
            })
          if (slotDesc.length) parts.push(`← ${slotDesc.join('; ')}`)
        }
        const refs = n.params?.refs || []
        if (refs.length > 0) {
          parts.push(`@引用:[${refs.map((r) => `${r.title || ''}:${idToHandle.get(r.wfNodeId) || r.wfNodeId}`).join(',')}]`)
        }
        const allParams = getToolInputParams(n)
        const orderedSlots = allParams.filter((p) => !p.action)
        const modLabelOf = (mod: string) =>
          mod === 'IMAGE' ? '图' : mod === 'VIDEO' ? '视频' : mod === 'AUDIO' ? '音' : mod
        if (orderedSlots.length > 0) {
          parts.push(`槽位:${orderedSlots.map((p, idx) => `${idx + 1}.${p.key}(${p.label}·${modLabelOf(p.modality)})`).join('/')}`)
        }
        const bindingsForSlots = upNodes.length > 0 ? resolveInputBindings(n, upNodes) : []
        const freeSlots = orderedSlots
          .filter((p) => {
            if (p.multiple) return true
            const b = bindingsForSlots.find((x) => x.param.key === p.key)
            return !b || b.nodes.length === 0
          })
          .map((p) => `${p.key}(${p.label}·${modLabelOf(p.modality)})`)
          .join('/')
        if (freeSlots) parts.push(`空槽:${freeSlots}`)
      }

      const downHandles = st.wfEdges
        .filter((e) => e.from === n.id)
        .map((e) => idToHandle.get(e.to))
        .filter((x): x is string => Boolean(x))
      if (downHandles.length > 0) parts.push(`→ ${downHandles.join(',')}`)

      const lnId = leftNeighborOf.get(n.id)
      const rnId = rightNeighborOf.get(n.id)
      if (lnId && idToHandle.get(lnId)) parts.push(`左邻:${idToHandle.get(lnId)}`)
      if (rnId && idToHandle.get(rnId)) parts.push(`右邻:${idToHandle.get(rnId)}`)

      const gid = groupOfNode.get(n.id)
      if (gid) {
        const gObj = st.wfGroups.find((x) => x.id === gid)
        const gh = groupIdToHandle.get(gid) || gid
        parts.push(`组:${gh}(${gObj?.label || ''})`)
      }

      topoLines.push(parts.join(' | '))
    }

    if (st.wfGroups.length > 0) {
      const gSummary = st.wfGroups.map((g, gi) => {
        const members = g.nodeIds.map((id) => idToHandle.get(id) || id).filter(Boolean).join(',')
        return `g${gi + 1}:${g.label}=[${members}]${st.collapsedGroups[g.id] ? '(折叠)' : ''}`
      })
      topoLines.push(`[分组] ${gSummary.join(' ; ')}`)
    }

    // 显式输出 [工作流链路]（DAG 链视角，方便理解上下游与末端）
    const validEdges = st.wfEdges.filter((e) => nodeById.has(e.from) && nodeById.has(e.to))
    if (validEdges.length > 0) {
      const edgeLabels = validEdges.slice(0, 14).map((e) => {
        const toNode = nodeById.get(e.to)!
        const upNodes = validEdges.filter((x) => x.to === e.to).map((x) => nodeById.get(x.from)!).filter(Boolean)
        const b = toNode.type === 'tool' ? resolveInputBindings(toNode, upNodes).find((x) => x.nodes.some((u) => u.id === e.from)) : undefined
        const lbl = b ? `--${b.param.label}-->` : '-->'
        return `${idToHandle.get(e.from)} ${lbl} ${idToHandle.get(e.to)}`
      })
      topoLines.push(`[工作流链路] ${edgeLabels.join(' ; ')}`)
    }

    // 显式输出当前灵感参考图板顺序映射，方便“保留第一张、用第五张风格”精确命中
    const liveInspIds = flowSt.activeInspirationNodeIds.filter((id) => nodeById.has(id))
    if (liveInspIds.length > 0) {
      const inspDesc = liveInspIds.map((id, i) => {
        const n = nodeById.get(id)!
        return `图${i + 1}=${idToHandle.get(id)}(${n.title}·${n.inspirationStyleTag || '参考'})`
      })
      topoLines.push(`[灵感图板] ${inspDesc.join(' | ')}`)
    }

    const recentCreated = [...cleanNodes]
      .slice(-3)
      .reverse()
      .map((n) => idToHandle.get(n.id) || n.id)

    return {
      topology_text: topoLines.join('\n'),
      handle_map: handleMap,
      group_handle_map: groupHandleMap,
      selected_ids: st.selectedWfNodeIds.map((id) => idToHandle.get(id) || id).filter(Boolean),
      hovered_id: hoveredId ? idToHandle.get(hoveredId) || hoveredId : null,
      focus_id: focusId ? idToHandle.get(focusId) || focusId : null,
      recent_created_ids: recentCreated,
      groups: st.wfGroups.map((g) => ({
        id: g.id,
        name: g.label,
        node_ids: g.nodeIds,
        collapsed: Boolean(st.collapsedGroups[g.id]),
      })),
      edges: st.wfEdges.map((e) => ({ from: e.from, to: e.to })),
      nodes: nodes.slice(0, 48),
      pending_confirmation: flowSt.pendingConfirm
        ? { kind: flowSt.pendingConfirm.kind, node_ids: flowSt.pendingConfirm.nodeIds, message: flowSt.pendingConfirm.message }
        : null,
      clarify_candidates: Object.keys(flowSt.candidateBadges).length ? flowSt.candidateBadges : null,
    }
  }

  const flowCallbacks: FlowCanvasCallbacks = {
    fitView,
    fitTargetNodes,
    applyCameraIntent,
    openToolPanel,
    zoomAt,
    getHoveredNodeId: () => hoveredWfNodeIdRef.current,
    getViewportDigest,
    getAsrHotwords: () => {
      const wfTitles = useWorkflowStore.getState().wfNodes.filter((n) => n.type !== 'spec').map((n) => n.title)
      const matTitles = useWorkspaceStore.getState().nodes
        .filter((n) => n.title.trim().toLowerCase() !== 'agents.md')
        .map((n) => n.title)
      return buildAsrHotwordCorpus(wfTitles, matTitles)
    },
  }

  // 滚轮以光标为锚点缩放；触控板横向滑动 / Shift+滚轮平移（原生非 passive 监听，阻止浏览器整页缩放）
  useEffect(() => {
    const el = layerRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      if (useWorkflowStore.getState().topMode !== 'canvas') return
      const target = e.target as HTMLElement | null
      if (target && target.closest('.wf-aside-drawer, .krea-prompt-box, .ctx-menu')) return
      e.preventDefault()
      stopGlide()
      const cam = useWorkflowStore.getState().wfCam
      const horizontalSwipe = !e.ctrlKey && Math.abs(e.deltaX) > Math.abs(e.deltaY) * 1.2
      if (e.shiftKey || horizontalSwipe) {
        const dx = horizontalSwipe ? e.deltaX : e.deltaY
        const dy = horizontalSwipe ? e.deltaY : 0
        setHudArmed(true)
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
      activeToolId: null,
      hoveredModelId: null,
    })
  }

  const getEdgeEndpoint = (nodeId: string, side: 'in' | 'out') => {
    const el = document.getElementById(`wfnode_${nodeId}`)
    if (el) {
      // 入边终点优先落在接入参数摘要栏的端口圆点上（收起态也在），量不到再回落卡片左边框中点
      if (side === 'in') {
        const portEl = el.querySelector<HTMLElement>('.port-in')
        const portRect = portEl?.getBoundingClientRect()
        if (portRect && portRect.width) {
          const nodeRect = el.getBoundingClientRect()
          // 缩放取自节点自身的视口宽/布局宽，不依赖 wfCam 的写入时机
          const scale = nodeRect.width / (el.offsetWidth || 1) || wfCam.scale || 1
          return {
            x: el.offsetLeft + (portRect.left + portRect.width / 2 - nodeRect.left) / scale,
            y: el.offsetTop + (portRect.top + portRect.height / 2 - nodeRect.top) / scale,
            collapsedGroup: null as string | null,
          }
        }
      }
      return {
        x: side === 'out' ? el.offsetLeft + el.offsetWidth : el.offsetLeft,
        y: el.offsetTop + el.offsetHeight / 2,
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
    const { w, h } = nodeFallbackSize(n)
    return { x: side === 'out' ? n.x + w : n.x, y: n.y + h / 2, collapsedGroup: null }
  }

  /**
   * 入边终点：目标节点的「接入参数」面板展开时，终点落到这条边实际归属的参数行圆点上；
   * 面板收起时回落到卡片左侧的端口圆点（摘要栏那个示意圆点，同样在卡片左边框上）。
   * 边本身不带参数归属，靠 resolveInputBindings 从「参数 → 上游节点」反查，
   * 避免给 WorkflowEdge 加持久化字段。
   */
  const inAnchor = (
    edge: WorkflowEdge,
  ): { x: number; y: number; kind: 'port' | 'mid'; collapsedGroup: string | null } | null => {
    const mid = getEdgeEndpoint(edge.to, 'in')
    if (!mid) return null
    const fallback = { x: mid.x, y: mid.y, kind: 'mid' as const, collapsedGroup: mid.collapsedGroup }
    if (!wfInputPanelOpen[edge.to]) return fallback
    const nodeEl = document.getElementById(`wfnode_${edge.to}`)
    const toNode = wfNodes.find((n) => n.id === edge.to)
    if (!nodeEl || !toNode) return fallback
    const upstream = wfEdges
      .filter((e) => e.to === edge.to)
      .map((e) => wfNodes.find((n) => n.id === e.from))
      .filter((n): n is WorkflowNode => Boolean(n))
    const row = resolveInputBindings(toNode, upstream).find((b) => b.nodes.some((n) => n.id === edge.from))
    if (!row) return fallback
    // param key 可能带特殊字符，按 data 属性逐个比对，省掉 CSS.escape
    const rowEl = Array.from(nodeEl.querySelectorAll<HTMLElement>('[data-param-key]')).find(
      (el) => el.dataset.paramKey === row.param.key,
    )
    const portEl = rowEl?.querySelector<HTMLElement>('.krea-input-port')
    if (!portEl) return fallback
    const nodeRect = nodeEl.getBoundingClientRect()
    const portRect = portEl.getBoundingClientRect()
    // 行被压扁时圆点几何不可信（收起动画中），此时宁可回落
    if (!portRect.height) return fallback
    // 缩放取自节点自身的视口宽/布局宽，不依赖 wfCam 的写入时机
    const scale = nodeRect.width / (nodeEl.offsetWidth || 1) || wfCam.scale || 1
    return {
      x: nodeEl.offsetLeft + (portRect.left + portRect.width / 2 - nodeRect.left) / scale,
      y: nodeEl.offsetTop + (portRect.top + portRect.height / 2 - nodeRect.top) / scale,
      kind: 'port' as const,
      collapsedGroup: null,
    }
  }

  /**
   * 入边终点的渲染坐标：只在锚点归属（总输入口 ↔ 参数行圆点）切换时补间，
   * 其余坐标变化（拖动节点、展开过程中高度变化）直接吸附——用户明确不要拖尾。
   */
  const edgeAnchorAnimRef = useRef<
    Map<string, { x: number; y: number; kind: 'port' | 'mid'; t0: number; fromX: number; fromY: number }>
  >(new Map())
  const edgeAnchorRafRef = useRef(0)
  const [, setEdgeAnchorTick] = useState(0)
  const resolveInPoint = (edge: WorkflowEdge) => {
    const target = inAnchor(edge)
    if (!target) return null
    const collapsedGroup = target.collapsedGroup
    const anim = edgeAnchorAnimRef.current
    const prev = anim.get(edge.id)
    if (!prev) {
      // 首帧不跳动：直接登记当前目标
      anim.set(edge.id, { x: target.x, y: target.y, kind: target.kind, t0: 0, fromX: target.x, fromY: target.y })
      return { x: target.x, y: target.y, collapsedGroup }
    }
    if (prev.kind !== target.kind) {
      prev.kind = target.kind
      prev.fromX = prev.x
      prev.fromY = prev.y
      prev.t0 = performance.now()
    }
    if (prev.t0) {
      const t = Math.min(1, (performance.now() - prev.t0) / EDGE_ANCHOR_TWEEN_MS)
      const e = 1 - Math.pow(1 - t, 3)
      prev.x = prev.fromX + (target.x - prev.fromX) * e
      prev.y = prev.fromY + (target.y - prev.fromY) * e
      if (t < 1) {
        // 补间期间逐帧重渲染，跑完自动停掉，不常驻 rAF 空转
        if (!edgeAnchorRafRef.current) {
          edgeAnchorRafRef.current = window.requestAnimationFrame(() => {
            edgeAnchorRafRef.current = 0
            setEdgeAnchorTick((v) => v + 1)
          })
        }
      } else {
        prev.t0 = 0
      }
      return { x: prev.x, y: prev.y, collapsedGroup }
    }
    prev.x = target.x
    prev.y = target.y
    return { x: prev.x, y: prev.y, collapsedGroup }
  }

  /** 从参数行圆点按下：把这条上游连线「拿起来」，拖到别处松手即断开 / 改接 */
  const startParamDetach = (e: React.MouseEvent, toolNodeId: string, paramKey: string, srcNodeId: string) => {
    if (e.button !== 0) return
    // 拦在节点拖动之前：圆点是「拿线」手柄
    e.stopPropagation()
    const edge = useWorkflowStore.getState().wfEdges.find((x) => x.from === srcNodeId && x.to === toolNodeId)
    if (!edge) return
    stopGlide()
    const p1 = getEdgeEndpoint(edge.from, 'out')
    if (!p1) return
    dragRef.current = {
      kind: 'detach',
      fromId: edge.from,
      toId: toolNodeId,
      edgeId: edge.id,
      paramKey,
      x1: p1.x,
      y1: p1.y,
      sx: e.clientX,
      sy: e.clientY,
    }
    draftWireGeoRef.current = { x1: p1.x, y1: p1.y, x2: p1.x, y2: p1.y }
    setDraftWireFromId(edge.from)
    setDetachingEdgeId(edge.id)
  }

  /**
   * 松手落在某个接入参数行上：新建连线就写这条参数，从圆点拖出的连线则改接到这条参数。
   * 写入统一走 store（bindWfInputSource / unbindWfInputSource），参数面板里的 Add file
   * 与拖线共用同一份落位规则，不存在两套写法。
   */
  const dropWireOnParam = (targetNodeId: string, paramKey: string) => {
    const d = dragRef.current
    if (!d || (d.kind !== 'wire' && d.kind !== 'detach')) return
    const st = useWorkflowStore.getState()
    if (d.kind === 'detach') {
      // 原地松手（同一节点同一参数）＝ 取消，原样保留
      if (d.toId === targetNodeId && d.paramKey === paramKey) return
      // 改接到另一个节点：先把连线挪过去（防环失败就整个放弃），再摘掉原参数上的绑定
      if (d.toId !== targetNodeId) {
        if (!st.connectWfEdge(d.fromId, targetNodeId, d.edgeId)) return
        if (d.paramKey) st.unbindWfInputSource(d.toId, d.paramKey, d.fromId)
      }
    }
    st.bindWfInputSource(targetNodeId, paramKey, d.fromId)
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
  }, [wfGroups, wfNodes, collapsedGroups, expandedWfNodeIds, measureTick])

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
  const activeAddTool = useMemo(() => {
    if (!addMenu?.activeToolId) return null
    for (const grp of addMenuGroups) {
      for (const sec of grp.sections) {
        const hit = sec.items.find((t) => t.id === addMenu.activeToolId)
        if (hit) return hit
      }
    }
    return null
  }, [addMenu?.activeToolId, addMenuGroups])
  const activeToolModels = useMemo(() => {
    if (!activeAddTool || activeAddTool.tier === 'L0' || isProcessTool(activeAddTool.id)) return []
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

  return (
    <section
      ref={layerRef}
      className={[
        'workflow-layer',
        panning ? 'is-panning' : '',
        spacePan ? 'is-space-pan' : '',
        draftWireFromId ? 'is-wiring' : '',
        nodeDragging ? 'is-node-dragging' : '',
        multiSelectMode ? 'is-multiselect' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      style={{
        ['--cam-x' as string]: `${Math.round(wfCam.x)}px`,
        ['--cam-y' as string]: `${Math.round(wfCam.y)}px`,
        ['--cam-grid' as string]: `${gridStepPx}px`,
        ['--cam-dot-alpha' as string]: String(gridDotAlpha),
      }}
      onDoubleClick={(e) => {
        if (
          (e.target as HTMLElement).closest(
            '.wf-node, .wf-aside-drawer, .wf-left-solo, .wf-bottom-hud, .flow-voice-dock, .wf-sel-bar, .wf-group-bar, .wf-group-collapsed, .wf-empty-guide, .wf-minimap, .wf-edge-hit, button, input, textarea',
          )
        )
          return
        e.preventDefault()
        fitView()
      }}
      onContextMenu={(e) => {
        if ((e.target as HTMLElement).closest('.wf-node, .wf-aside-drawer, .wf-left-solo, .wf-bottom-hud, .flow-voice-dock, .wf-sel-bar, .wf-group-bar, .wf-group-collapsed, .wf-empty-guide')) return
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
        if (!isMiddle && !spacePan && (e.target as HTMLElement).closest('.wf-node, .wf-group-bar, .wf-group-collapsed, .wf-aside-drawer, .wf-left-solo, .wf-bottom-hud, .flow-voice-dock, .wf-sel-bar, .wf-empty-guide')) return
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
      onMouseMove={(e) => {
        const lp = layerPoint(e.clientX, e.clientY)
        const cam0 = useWorkflowStore.getState().wfCam
        mouseWorldRef.current = { x: (lp.x - cam0.x) / cam0.scale, y: (lp.y - cam0.y) / cam0.scale }
        if (dragRef.current) return
        const cam = useWorkflowStore.getState().wfCam
        const wx = (lp.x - cam.x) / cam.scale
        const wy = (lp.y - cam.y) / cam.scale
        const layerW = layerRef.current?.clientWidth || viewport.w
        const padV = 26 / cam.scale
        let hit: string | null = null
        for (const n of wfNodes) {
          if (n.type !== 'tool') continue
          const size = nodeSizeMap.get(n.id)
          const w = size?.w || 328
          const h = size?.h || 262
          // 卡片周围 26px 内算悬浮；运行按钮所在一侧再多覆盖一段，保证鼠标能移到按钮上
          const onLeft = cam.x + (n.x + w + 148) * cam.scale > layerW - 8
          const padL = (onLeft ? 160 : 26) / cam.scale
          const padR = (onLeft ? 26 : 160) / cam.scale
          if (wx >= n.x - padL && wx <= n.x + w + padR && wy >= n.y - padV && wy <= n.y + h + padV) {
            hit = n.id
            break
          }
        }
        setNearRunId((prev) => (prev === hit ? prev : hit))
      }}
      onMouseLeave={() => setNearRunId(null)}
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
      {/* 画布世界容器：使用纯 2D translate + 整数像素对齐，避免 translate3d 强制 3D 位图缓存导致放大模糊 */}
      <div
        className={`wf-canvas-world ${panning ? 'is-panning' : ''} ${glide ? 'is-gliding' : ''}`}
        style={{ transform: `translate(${Math.round(wfCam.x)}px, ${Math.round(wfCam.y)}px) scale(${wfCam.scale})` }}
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
                      <div style={{ fontSize: 11, color: 'var(--ink-3)' }}>{group.nodeIds.length} 节点</div>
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
            const p2 = resolveInPoint(edge)
            if (!p1 || !p2) return null
            if (edge.id === detachingEdgeId) return null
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
            const isExp = n.type === 'tool' && expandedWfNodeIds.includes(n.id)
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
            const hoverHint =
              n.type === 'tool'
                ? '双击展开 · 右键菜单'
                : n.type === 'scene3d'
                  ? '右键菜单'
                  : '双击预览 · 右键菜单'

            return (
              <div
                key={n.id}
                id={`wfnode_${n.id}`}
                className={[
                  'wf-node',
                  n.type === 'tool' ? 'is-tool' : '',
                  isExp ? 'is-expanded' : '',
                  n.type === 'tool' && isExp && isProcessTool(n.toolId) ? 'is-process-expanded' : '',
                  n.type === 'tool' && isExp && !isProcessTool(n.toolId) && isPortraitSideParams(n.toolId, n.params?.ratio) ? 'is-side-params' : '',
                  isSel ? 'is-selected' : '',
                  isSel && nodeDragging ? 'is-dragging' : '',
                  n.h != null || (isMediaGenTool(n.toolId) && n.w != null) ? 'is-sized' : '',
                  resizingNodeId === n.id ? 'is-resizing' : '',
                  n.status === 'running' ? 'is-running' : '',
                  n.status === 'error' ? 'is-error' : '',
                  pulseNodeId === n.id ? 'is-pulse' : '',
                  isWireTarget ? 'is-wire-target' : '',
                  flowCandidateBadges[n.id] != null ? 'is-flow-candidate' : '',
                  flowDangerIds.includes(n.id) ? 'is-flow-danger' : '',
                  flowReadyRunIds.includes(n.id) ? 'is-flow-ready' : '',
                  flowFocusNodeId === n.id ? 'is-flow-focus' : '',
                  n.isInspiration ? 'is-flow-inspiration' : '',
                  n.isCompareOld ? 'is-flow-compare-old' : '',
                  dropState,
                ]
                  .filter(Boolean)
                  .join(' ')}
                style={{
                  left: n.x,
                  top: n.y,
                  // 图像 / 视频生成按宽高比自动定宽（用户手动缩放过的以自定义宽度为准）
                  width: n.w ?? (isMediaGenTool(n.toolId) ? mediaNodeWidth(n.params?.ratio) : undefined),
                  // 工具节点的自定义高度只作下限：参数区完整铺开不滚动，内容变高时节点跟着长；
                  // 图像 / 视频生成的高度完全由「图像区比例 + 参数区」撑开，不吃自定义高度，卡片内不会留白
                  ...(n.type !== 'tool'
                    ? { height: n.h }
                    : isMediaGenTool(n.toolId)
                      ? {}
                      : { minHeight: n.h }),
                  ['--node-accent' as string]: n.badgeColor || n.color,
                  ['--enter-delay' as string]: enterDelay,
                }}
                onMouseEnter={(e) => {
                  hoveredWfNodeIdRef.current = n.id
                  if (n.type !== 'spec' && n.id !== 'n_agents') {
                    useFlowVoiceStore.getState().recordPointerHover(n.id)
                  }
                  const hint = e.currentTarget.querySelector<HTMLElement>('.wf-node-hint')
                  const lr = layerRef.current?.getBoundingClientRect()
                  if (!hint || !lr) return
                  const r = e.currentTarget.getBoundingClientRect()
                  hint.classList.toggle('is-above', lr.bottom - r.bottom < 44)
                }}
                onMouseLeave={() => {
                  if (hoveredWfNodeIdRef.current === n.id) hoveredWfNodeIdRef.current = null
                }}
                onMouseDown={(e) => {
                  if (e.button !== 0 || spacePan) return
                  if (
                    (e.target as HTMLElement).closest(
                      'button, textarea, select, input, label, video, .port-in, .port-out, .np-toggle-cell, .wf-rs, .krea-proc-rail, .krea-proc-panel, .krea-proc-overlay, .krea-proc-bottom-dock',
                    )
                  )
                    return
                  e.stopPropagation()
                  stopGlide()
                  let nextSel = selectedWfNodeIds
                  const mod = e.shiftKey || e.ctrlKey || e.metaKey || multiSelectMode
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
                  if (!d || (d.kind !== 'wire' && d.kind !== 'detach')) return
                  if (n.type !== 'tool' || d.fromId === n.id) return
                  e.stopPropagation()
                  // 松手落在某条接入参数行上：按参数写入（从圆点拖出的线在这里改接 / 原地松手即取消）
                  const paramKey = (e.target as HTMLElement | null)?.closest?.<HTMLElement>('[data-param-key]')
                    ?.dataset.paramKey
                  if (paramKey) {
                    dropWireOnParam(n.id, paramKey)
                    endDraftWire()
                    return
                  }
                  // 拖回原终点节点视为取消，保持原连线
                  if (d.kind === 'detach' && d.toId === n.id) {
                    endDraftWire()
                    return
                  }
                  if (d.kind === 'detach') connectWfEdge(d.fromId, n.id, d.edgeId)
                  else connectWfEdge(d.fromId, n.id)
                  endDraftWire()
                }}
                onDoubleClick={(e) => {
                  if (
                    (e.target as HTMLElement).closest(
                      'button, textarea, select, input, label, .krea-params, .krea-inputs, .wf-rs, .wf-node-name, .krea-proc-rail, .krea-proc-panel, .krea-proc-bottom-dock, .krea-annot-del, .krea-invert-pill',
                    )
                  )
                    return
                  if (n.type === 'tool') expandAndFocus(n.id)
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
                {/* 输出端口（输入端已在「接入参数」摘要栏里，且只做示意，不挂事件） */}
                {n.type !== 'spec' && (
                  <div
                    className="port-out"
                    style={{ background: n.color }}
                    title="输出端口（按住拖线连接下游工具）"
                    onMouseDown={(e) => {
                      if (e.button !== 0) return
                      e.stopPropagation()
                      stopGlide()
                      const el = document.getElementById(`wfnode_${n.id}`)
                      const fb = nodeFallbackSize(n)
                      const x1 = n.x + (el?.offsetWidth || fb.w)
                      const y1 = n.y + (el?.offsetHeight || fb.h) / 2
                      dragRef.current = { kind: 'wire', fromId: n.id, x1, y1 }
                      draftWireGeoRef.current = { x1, y1, x2: x1, y2: y1 }
                      setDraftWireFromId(n.id)
                    }}
                  />
                )}

                {/* 节点标题：置于节点外部上侧（实心模态图标 + 名称 + ⚡积分） */}
                <div className="wf-node-head">
                  <div className="wf-node-title-wrap">
                    <ModalitySolidIcon kind={n.kind} color={n.badgeColor || n.color} size={14} />
                    <span
                      className={`wf-node-name ${n.type === 'tool' ? 'is-clickable' : ''}`}
                      onMouseEnter={(e) => {
                        if (n.type !== 'tool') return
                        const tip = e.currentTarget.parentElement?.querySelector<HTMLElement>('.wf-name-tip')
                        const lr = layerRef.current?.getBoundingClientRect()
                        if (!tip || !lr) return
                        const r = e.currentTarget.getBoundingClientRect()
                        tip.classList.toggle('is-below', r.top - lr.top < 36)
                        tip.classList.toggle('is-right', lr.right - r.left < 110)
                      }}
                      onMouseDown={(e) => {
                        nameDownRef.current = { x: e.clientX, y: e.clientY }
                      }}
                      onClick={(e) => {
                        if (n.type !== 'tool') return
                        e.stopPropagation()
                        const d = nameDownRef.current
                        nameDownRef.current = null
                        // 按住名称拖动节点时不触发展开 / 收起
                        if (d && (Math.abs(e.clientX - d.x) > 4 || Math.abs(e.clientY - d.y) > 4)) return
                        // 延后执行：若紧接着触发双击则改为「展开并聚焦视图」
                        window.clearTimeout(nameClickTimerRef.current)
                        nameClickTimerRef.current = window.setTimeout(() => {
                          nameClickTimerRef.current = undefined
                          toggleExpandedWfNode(n.id)
                        }, 200)
                      }}
                      onDoubleClick={(e) => {
                        if (n.type !== 'tool') return
                        e.stopPropagation()
                        window.clearTimeout(nameClickTimerRef.current)
                        nameClickTimerRef.current = undefined
                        expandAndFocus(n.id)
                      }}
                    >
                      {n.title}
                    </span>
                    {n.type === 'tool' && <span className="wf-name-tip">{isExp ? '点击收起参数' : '点击展开参数'}</span>}
                  </div>
                  <div className="wf-node-right">
                    {n.type === 'tool' && n.params && (() => {
                      const procSub = isProcessTool(n.toolId)
                        ? resolveProcessSubTool(n.toolId, n.params.extra?.subTool)
                        : undefined
                      const isLoc = procSub ? Boolean(procSub.isLocal) : toolDef?.tier === 'L0'
                      return (
                        <span className="node-cu">
                          {isLoc ? '本地' : `⚡${n.params.cost}`}
                        </span>
                      )
                    })()}
                  </div>
                </div>

                {/* 节点正文 */}
                {n.type === 'spec' && (
                  <div className="wf-node-body" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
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
                      <span>全局注入</span>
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
                  <div className="wf-node-body" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {n.excerpt && (
                      <div style={{ fontSize: 11.5, color: 'var(--c-violet)', background: 'var(--c-violet-soft)', padding: '9px 10px', borderRadius: 10, lineHeight: 1.5 }}>
                        {n.excerpt}
                      </div>
                    )}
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
                    <div className="wf-node-body" style={{ fontSize: 12, color: 'var(--ink-2)', lineHeight: 1.55 }}>
                      {n.excerpt || '空文档'}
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
                    onUpdateParams={(patch) => updateWfNodeParams(n.id, patch)}
                    onPickRefMaterial={(mat) => pickRefForToolNode(n.id, mat)}
                    onOpenSpatialPaint={() => setSpatialPaintNodeId(n.id)}
                    onDragParamWire={(e, key, srcId) => startParamDetach(e, n.id, key, srcId)}
                    onProcessSubToolChanged={() => {
                      window.requestAnimationFrame(() =>
                        window.requestAnimationFrame(() => focusNodeView(n.id)),
                      )
                    }}
                    onRun={() => requestRunWfToolNode(n.id)}
                    onCancel={() => void cancelWfToolNode(n.id)}
                  />
                )}

                {/* 运行按钮：处理节点展开态由 ProcessBottomDock 在底部外侧居中独立渲染（与涂鸦选项条互斥）；其余态悬浮靠近浮现 */}
                {n.type === 'tool' && !(isExp && isProcessTool(n.toolId)) && (() => {
                  const size = nodeSizeMap.get(n.id)
                  const isProc = isProcessTool(n.toolId)
                  const procSub = isProc ? resolveProcessSubTool(n.toolId, n.params?.extra?.subTool) : undefined
                  const rightEdge = wfCam.x + (n.x + (size?.w || 328) + 148) * wfCam.scale
                  const onLeft = rightEdge > viewport.w - 8
                  return (
                    <button
                      type="button"
                      className={`wf-run-fab ${onLeft ? 'is-left' : 'is-right'} ${nearRunId === n.id ? 'is-near' : ''}`}
                      title={n.status === 'done' ? '重新运行' : '运行节点'}
                      disabled={n.status === 'running'}
                      onClick={(e) => {
                        e.stopPropagation()
                        requestRunWfToolNode(n.id)
                      }}
                    >
                      <Play size={11} />
                      <span>{n.status === 'done' ? '重新运行' : '运行节点'}</span>
                      <span className="tabular">{procSub?.isLocal ? '本地' : `⚡${n.params?.cost}`}</span>
                    </button>
                  )
                })()}

                {/* 八向缩放手柄：悬浮/选中时浮现，按住拖拽自由伸缩节点 */}
                {RESIZE_DIRS.map((dir) => (
                  <span
                    key={dir}
                    className={`wf-rs is-${dir}`}
                    onMouseDown={(e) => {
                      if (e.button !== 0) return
                      e.preventDefault()
                      e.stopPropagation()
                      stopGlide()
                      const el = document.getElementById(`wfnode_${n.id}`)
                      const fb = nodeFallbackSize(n)
                      const viewportEl = el?.querySelector('.krea-viewport') as HTMLElement | null
                      dragRef.current = {
                        kind: 'resize',
                        id: n.id,
                        dir,
                        sx: e.clientX,
                        sy: e.clientY,
                        ow: el?.offsetWidth || fb.w,
                        oh: el?.offsetHeight || fb.h,
                        vh: viewportEl?.offsetHeight || VIEWPORT_MIN_H,
                        ox: n.x,
                        oy: n.y,
                        moved: false,
                      }
                      setSelectedWfNodeIds([n.id])
                    }}
                  />
                ))}

                {/* Flow 语音固定短句柄 (#1/#2) 或歧义候选脉冲编号 */}
                {(flowCandidateBadges[n.id] != null || (flowShowIndexBadges && stickyHandleMap[n.id] != null && n.type !== 'spec')) && (
                  <span
                    className={`flow-node-badge ${flowCandidateBadges[n.id] != null ? 'is-candidate' : ''}`}
                  >
                    #{flowCandidateBadges[n.id] ?? stickyHandleMap[n.id]}
                  </span>
                )}
                {n.isInspiration && (
                  <span className="flow-insp-pill">{n.inspirationStyleTag || '灵感'}</span>
                )}
                {n.isCompareOld && (
                  <span className="flow-compare-pill">旧版对照</span>
                )}

                {/* 悬浮提示：说明缩放 / 展开 / 菜单的可用操作 */}
                <div className="wf-node-hint" role="tooltip">
                  {hoverHint}
                </div>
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
          <div className="wf-empty-title">从这里编排工作流</div>
          <div className="wf-empty-desc">右键添加节点，或拖入素材</div>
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

      {/* 底部极简悬浮工作坞：添加节点 · 撤销/重做 · 缩放与适应画布
          只在平移 / 缩放过画布后出现，选中节点期间隐藏（避免遮挡节点下方的参数区） */}
      <div
        className={`wf-bottom-hud${hudArmed && !selectedWfNodeIds.length ? '' : ' is-away'}`}
        aria-hidden={!(hudArmed && !selectedWfNodeIds.length)}
        onClick={(e) => e.stopPropagation()}
      >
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
          onClick={() => {
            const moved = useWorkflowStore.getState().autoLayoutWorkflow()
            if (moved > 0) window.requestAnimationFrame(() => fitView())
          }}
          title="一键整理画布排版"
          aria-label="一键整理布局"
        >
          <LayoutGrid size={13.5} />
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

      {/* Flow 单入口语音画布 MVP 胶囊 */}
      <FlowVoiceDock projectId={projectId} callbacks={flowCallbacks} />

      {/* 框选矩形（Portal 保证与鼠标 1:1 零偏移） */}
      {marquee &&
        createPortal(
          <div className="ws-v4-root" style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 250 }}>
            <div className="marquee-box" style={{ left: marquee.x, top: marquee.y, width: marquee.w, height: marquee.h }} />
          </div>,
          document.body,
        )}

      {/* 添加节点单层直选清单（悬停生成节点时按需展出一层模型清单与模型简介卡） */}
      {addMenu &&
        createPortal(
          (() => {
            const menuScale = Math.max(0.68, Math.min(1.06, Number((0.35 + wfCam.scale * 0.65).toFixed(3))))
            const l1W = 246
            const l3W = 248
            const specW = 316
            const l1VisW = Math.round(l1W * menuScale)
            const l3VisW = Math.round(l3W * menuScale)
            const specVisW = Math.round(specW * menuScale)
            const gap = Math.max(4, Math.round(6 * menuScale))
            const { width: vw, height: vh } = getFixedViewport()

            const totalItems = addMenuGroups.reduce((s, g) => s + g.totalCount, 0)
            const isHudAbove = addMenu.anchor === 'above'
            const estL1VisH = Math.round((54 + addMenuGroups.length * 24 + totalItems * 34) * menuScale)
            const flipL1Up = isHudAbove || addMenu.y + estL1VisH > vh - 12
            const flipL3Up = isHudAbove || flipL1Up || addMenu.y + Math.round(400 * menuScale) > vh - 12
            const flipSpecUp = isHudAbove || flipL3Up || addMenu.y + Math.round(370 * menuScale) > vh - 12

            const l1Left = Math.max(10, Math.min(addMenu.x, vw - l1VisW - 10))
            const l3Left =
              l1Left + l1VisW + gap + l3VisW <= vw - 10
                ? l1Left + l1VisW + gap
                : Math.max(10, l1Left - l3VisW - gap)

            const minAll = Math.min(l1Left, l3Left)
            const maxAll = Math.max(l1Left + l1VisW, l3Left + l3VisW)
            const specLeft =
              maxAll + gap + specVisW <= vw - 10
                ? maxAll + gap
                : minAll - specVisW - gap >= 10
                  ? minAll - specVisW - gap
                  : Math.max(10, vw - specVisW - 12)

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

            const l1MaxH = isHudAbove ? maxHAboveHud : Math.min(520, maxHFull)
            const l3MaxH = isHudAbove ? maxHAboveHud : Math.min(430, maxHFull)

            return (
              <div
                className="ws-v4-root"
                style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 290 }}
                onClick={(e) => e.stopPropagation()}
                onWheel={(e) => e.stopPropagation()}
              >
                {/* 单层直选清单：按模态分组平铺，点击即建节点 */}
                <div style={panelWrapStyle(l1Left, flipL1Up, true)}>
                  <div
                    className="ctx-menu tool-sub ws-menu-reveal"
                    style={{ position: 'static', width: l1W, minWidth: l1W, maxHeight: l1MaxH, overflowY: 'auto' }}
                  >
                    <div className="ctx-head">
                      <span>{addMenuSourceNode ? '串联下游节点' : '添加节点'}</span>
                      <span>{totalItems}</span>
                    </div>
                    {addMenuGroups.map((group, gIdx) => {
                      const items = group.sections.flatMap((s) => s.items)
                      return (
                        <div key={group.modality} className={gIdx > 0 ? 'ctx-sec-group' : undefined}>
                          <div className="ctx-sec-label" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                            <ModalityIcon kind={group.modality} size={12} />
                            <span>{group.label}</span>
                          </div>
                          {items.map((tool) => {
                            const isProc = isProcessTool(tool.id)
                            const hasModels =
                              !isProc &&
                              tool.tier !== 'L0' &&
                              getModelsForTool(tool.id, tool.catalogKey ? modelCatalog[tool.catalogKey] : []).length > 0
                            const isOpenTool = activeAddTool?.id === tool.id
                            return (
                              <button
                                type="button"
                                key={tool.id}
                                className={`ctx-item ${isOpenTool ? 'is-open' : ''} ${!tool.backendReady && !isProc ? 'is-planned' : ''}`}
                                title={
                                  isProc
                                    ? `点击挂载「${tool.label}」，双击节点可在左侧切换内置处理工具`
                                    : hasModels
                                      ? `点击直接添加默认模型（${tool.defaultModel}），悬停右侧可选具体模型`
                                      : tool.label
                                }
                                onMouseEnter={() =>
                                  setAddMenu((cur) =>
                                    cur
                                      ? {
                                          ...cur,
                                          activeModality: group.modality,
                                          activeToolId: hasModels ? tool.id : null,
                                          hoveredModelId: null,
                                        }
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
                                  if (isProc) {
                                    window.requestAnimationFrame(() =>
                                      window.requestAnimationFrame(() => focusNodeView(newId)),
                                    )
                                  } else {
                                    focusWfNode(newId)
                                  }
                                  showToast(
                                    isProc
                                      ? `已添加「${tool.label}」，可在左侧细栏切换具体工具`
                                      : tool.backendReady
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
                                <span
                                  className={`ctx-sub ${
                                    tool.id === 'edit.timeline' || isProc
                                      ? 'is-local'
                                      : !tool.backendReady
                                        ? 'is-planned'
                                        : tool.tier === 'L0'
                                          ? 'is-local'
                                          : ''
                                  }`}
                                >
                                  {tool.id === 'edit.timeline'
                                    ? '剪辑台'
                                    : isProc
                                      ? '多工具'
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
                      )
                    })}
                  </div>
                </div>

                {/* 侧栏：生成节点可选主流模型清单（带各模型品牌图标，悬停显示模型简介卡） */}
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

                {/* 侧边模型简介预览卡（悬停任一模型时浮现） */}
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
                {ctxNode.type === 'tool' && (
                  <>
                    <button type="button" className="ctx-item" onClick={() => { setNodeMenu(null); requestRunWfToolNode(ctxNode.id) }}>
                      <span className="ctx-item-left"><Play size={14} /><span>{ctxNode.status === 'done' ? '重新运行' : '运行此节点'}</span></span>
                      <span className="ctx-sub">⚡{ctxNode.params?.cost ?? 0}</span>
                    </button>
                    <div className="ctx-divider" />
                  </>
                )}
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
                <button type="button" className="ctx-item is-danger" onClick={() => { setNodeMenu(null); deleteWfNodes([ctxNode.id]) }}>
                  <span className="ctx-item-left"><Trash2 size={14} /><span>删除</span></span>
                </button>
                <button type="button" className="ctx-item" onClick={() => { setNodeMenu(null); duplicateWfNode(ctxNode.id, true); showToast(`已创建「${ctxNode.title}」分支副本`) }}>
                  <span className="ctx-item-left"><Copy size={14} /><span>创建分支副本</span></span>
                </button>
                <button type="button" className="ctx-item" onClick={() => { setNodeMenu(null); copyWfNode(ctxNode.id) }}>
                  <span className="ctx-item-left"><CopyPlus size={14} /><span>复制</span></span>
                </button>
                <button type="button" className="ctx-item" onClick={() => {
                  setNodeMenu(null)
                  const next = !multiSelectMode
                  setMultiSelectMode(next)
                  showToast(next ? '多选模式已开启：点击节点增删选择，Esc 退出' : '已退出多选模式')
                }}>
                  <span className="ctx-item-left"><ListChecks size={14} /><span>{multiSelectMode ? '退出多选模式' : '多选模式'}</span></span>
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
