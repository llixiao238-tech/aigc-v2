import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { resolveMediaUrl } from '../../../lib/mediaUrl'
import {
  findToolById,
  getProcessSubTools,
  getToolMenuGroups,
  isProcessTool,
} from '../../workspace/atomicTools'
import { ModelBrandIcon, getModelsForTool } from '../../workspace/modelCatalog'
import { isContainerType } from '../../workspace/types'
import { useCanvasFlowStore } from '../stores/canvasFlowStore'
import { estimateFlowNodeBox, useCanvasGraphStore } from '../stores/canvasGraphStore'
import { useCanvasUiStore } from '../stores/canvasUiStore'
import { useCanvasVaultStore } from '../stores/canvasVaultStore'
import type { ModalityKind, WorkflowCamera } from '../types'
import {
  applyStageGridVars,
  clampCamScale,
  computeFittedCamera,
  computeGroupFrameRect,
  computeZoomAroundPoint,
  computeZoomLod,
  getSafeViewportInsets,
  isBoxInSafeViewport,
  isCameraNear,
  measureGroupWorldBox,
  measureNodesWorldBox,
  startOpticalCameraGlide,
} from '../utils/cameraFraming'
import { galleryHitToDraftNode, searchPlatformGallery } from '../utils/gallerySearch'
import { canConnectFlowNodes, getVaultPointerId, hasAnyConnectedEdges } from '../utils/nodeDerivation'
import DarkroomToolNode from './DarkroomToolNode'
import { FlowModelSpecCard } from './FlowNodePopovers'
import {
  FlatAudioModIcon,
  FlatImageModIcon,
  FlatVideoModIcon,
  FlowOrbMark,
  SculptArchiveIcon,
  SculptAudioIcon,
  SculptBrushIcon,
  SculptCameraIcon,
  SculptCheckIcon,
  SculptChevronIcon,
  SculptCompareIcon,
  SculptCopyIcon,
  SculptDownloadIcon,
  SculptExpandIcon,
  SculptFolderIcon,
  SculptImageIcon,
  SculptPlayIcon,
  SculptSlidersIcon,
  SculptSparkIcon,
  SculptTextIcon,
  SculptTimelineIcon,
  SculptTrashIcon,
  SculptUploadIcon,
  SculptVideoIcon,
} from './FlowSculptIcons'
import FramelessMediaNode from './FramelessMediaNode'
import GroupFrameLayer from './GroupFrameLayer'
import OpticalEdgeLayer, { measurePortWorldPos } from './OpticalEdgeLayer'

interface DraftWireState {
  direction: 'out' | 'in'
  anchorNodeId: string
  slotKey?: string
  x1: number
  y1: number
  x2: number
  y2: number
  snapped?: boolean
}

export default function CanvasStage() {
  const {
    nodes,
    edges,
    groups,
    cam,
    selectedIds,
    expandedIds,
    collapsedGroups,
    cameraRequestSeq,
    cameraRequest,
    setCam,
    setSelectedIds,
    toggleExpandedId,
    moveNodes,
    addToolNode,
    addSourceFromMaterial,
    addEphemeralSourceNode,
    addTextNode,
    createDraftBoardOnCanvas,
    connectEdge,
    duplicateNode,
    copySelected,
    deleteNodes,
    createGroup,
    moveNodeToGroup,
    runNode,
    archiveNodeToVault,
  } = useCanvasGraphStore()
  const { ensureStickyHandles, setFocusNodeId, setTranscriptOpen, clearHistory } = useCanvasFlowStore()
  const {
    contextMenu,
    addNodeMenu,
    canvasPointerMode,
    setContextMenu,
    setAddNodeMenu,
    setHoveredNodeId,
    openHeroPreview,
    openHeroCompare,
    openWebcamCapture,
    openConfirm,
    locateInVault,
    sendNodesToTimeline,
    setTimelineOpen,
    showToast,
  } = useCanvasUiStore()
  const { materials, uploadEphemeralBlob } = useCanvasVaultStore()
  const [hoveredAddToolId, setHoveredAddToolId] = useState<string | null>(null)
  const [hoveredAddModelId, setHoveredAddModelId] = useState<string | null>(null)
  const [ctxFlyout, setCtxFlyout] = useState<'group' | 'save' | null>(null)

  const vaultFolders = useMemo(
    () => materials.filter((m) => isContainerType(m.nodeType)),
    [materials],
  )

  useEffect(() => {
    if (!addNodeMenu) {
      setHoveredAddToolId(null)
      setHoveredAddModelId(null)
    }
  }, [addNodeMenu])

  useEffect(() => {
    if (!contextMenu) setCtxFlyout(null)
  }, [contextMenu])

  const stageRef = useRef<HTMLDivElement>(null)
  const worldRef = useRef<HTMLDivElement>(null)
  const localUploadRef = useRef<HTMLInputElement>(null)
  const uploadPosRef = useRef<{ x: number; y: number } | null>(null)
  const liveCamRef = useRef<WorkflowCamera>(cam)
  const cancelGlideRef = useRef<(() => WorkflowCamera) | null>(null)
  const prevCamBeforeFitRef = useRef<WorkflowCamera | null>(null)
  const [panning, setPanning] = useState(false)
  const [spaceHeld, setSpaceHeld] = useState(false)
  const [draggingIds, setDraggingIds] = useState<string[]>([])
  const [marquee, setMarquee] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null)
  const [draftWire, setDraftWire] = useState<DraftWireState | null>(null)
  const draftWireRef = useRef<DraftWireState | null>(null)

  const setDraftWireSync = useCallback((next: DraftWireState | null) => {
    draftWireRef.current = next
    setDraftWire(next)
  }, [])

  const applyCameraDirect = useCallback((next: WorkflowCamera) => {
    liveCamRef.current = next
    if (worldRef.current) {
      worldRef.current.style.transform = `translate3d(${next.x}px, ${next.y}px, 0) scale(${next.scale})`
    }
    if (stageRef.current) {
      stageRef.current.dataset.lod = computeZoomLod(next.scale)
    }
    applyStageGridVars(stageRef.current, next)
  }, [])

  /** 零跳变中断进行中的 rAF 运镜：立即停在当前真实视觉帧并同步回 store */
  const cancelActiveGlide = useCallback(() => {
    if (!cancelGlideRef.current) return
    const snapped = cancelGlideRef.current()
    cancelGlideRef.current = null
    liveCamRef.current = snapped
    setCam(snapped, false)
  }, [setCam])

  // 非运镜态同步 store 相机到真实 DOM、语义缩放 LOD 与暗房点阵台面
  useEffect(() => {
    if (!cancelGlideRef.current) {
      liveCamRef.current = cam
      if (stageRef.current) {
        stageRef.current.dataset.lod = computeZoomLod(cam.scale)
      }
      applyStageGridVars(stageRef.current, cam)
    }
  }, [cam])

  useEffect(() => {
    return () => {
      if (cancelGlideRef.current) {
        cancelGlideRef.current()
        cancelGlideRef.current = null
      }
    }
  }, [])

  // 同步节点稳定短句柄 #1/#2（供语音指代）
  useEffect(() => {
    ensureStickyHandles(nodes.map((n) => n.id))
  }, [nodes, ensureStickyHandles])

  // Space 临时切换平移抓手（行业标准 Figma / Miro 手感）
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat) return
      const target = e.target as HTMLElement | null
      if (target?.closest('input, textarea, select, [contenteditable]')) return
      e.preventDefault()
      setSpaceHeld(true)
    }
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpaceHeld(false)
    }
    const onBlur = () => setSpaceHeld(false)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
    }
  }, [])

  // 隐藏已折叠分组的成员节点
  const hiddenByCollapse = new Set<string>()
  for (const g of groups) {
    if (collapsedGroups[g.id]) {
      for (const id of g.nodeIds) hiddenByCollapse.add(id)
    }
  }

  const screenToCanvas = useCallback((clientX: number, clientY: number) => {
    const rect = stageRef.current?.getBoundingClientRect()
    const sx = clientX - (rect?.left || 0)
    const sy = clientY - (rect?.top || 0)
    const curCam = liveCamRef.current
    return {
      x: (sx - curCam.x) / Math.max(0.15, curCam.scale),
      y: (sy - curCam.y) / Math.max(0.15, curCam.scale),
    }
  }, [])

  // 响应电影级光学直线 rAF 运镜请求（全画布 / 单节点 / 自由分组 / 对比分支 / 缩放 / 智能二次回退）
  useEffect(() => {
    if (!cameraRequestSeq || !cameraRequest || !stageRef.current) return
    const rect = stageRef.current.getBoundingClientRect()
    const vw = rect.width || window.innerWidth
    const vh = rect.height || window.innerHeight
    const s = useCanvasGraphStore.getState()
    const ui = useCanvasUiStore.getState()

    // 若上一次运镜尚未落位，先无缝从当前视觉帧接管
    let startCam: WorkflowCamera = liveCamRef.current
    if (cancelGlideRef.current) {
      startCam = cancelGlideRef.current()
      cancelGlideRef.current = null
    }

    const launchGlide = (
      targetCam: WorkflowCamera,
      insets: ReturnType<typeof getSafeViewportInsets>,
      opts?: { instant?: boolean; gentle?: boolean; pulse?: { kind: 'group' | 'node'; ids: string[] } },
    ) => {
      cancelGlideRef.current = startOpticalCameraGlide({
        from: startCam,
        to: targetCam,
        viewportW: vw,
        viewportH: vh,
        insets,
        instant: Boolean(opts?.instant || cameraRequest.instant),
        gentle: Boolean(opts?.gentle || cameraRequest.gentle),
        onFrame: (frameCam) => applyCameraDirect(frameCam),
        onComplete: (finalCam) => {
          cancelGlideRef.current = null
          liveCamRef.current = finalCam
          setCam(finalCam, false)
        },
      })
      if (opts?.pulse && opts.pulse.ids.length > 0) {
        s.triggerFramedPulse(opts.pulse.kind, opts.pulse.ids)
      }
    }

    const hiddenSet = new Set<string>()
    for (const g of s.groups) {
      if (s.collapsedGroups[g.id]) {
        for (const id of g.nodeIds) hiddenSet.add(id)
      }
    }

    const computeFitAllCam = () => {
      const visibleNodes = s.nodes.filter((n) => !hiddenSet.has(n.id))
      const collapsedList = s.groups
        .filter((g) => s.collapsedGroups[g.id])
        .map((group) => ({ group, allNodes: s.nodes }))
      const box = measureNodesWorldBox(visibleNodes, s.expandedIds, collapsedList)
      if (!box) return null
      const insets = getSafeViewportInsets(ui, 'all')
      return {
        cam: computeFittedCamera(box, vw, vh, insets, { maxScale: 2.35, fillRatio: 0.94 }),
        insets,
      }
    }

    if (cameraRequest.kind === 'set' && cameraRequest.cam) {
      launchGlide(cameraRequest.cam, getSafeViewportInsets(ui, 'all'))
      return
    }

    if (
      cameraRequest.kind === 'zoom_in' ||
      cameraRequest.kind === 'zoom_out' ||
      cameraRequest.kind === 'reset_zoom'
    ) {
      const insets = getSafeViewportInsets(ui, 'all')
      const nextScale =
        cameraRequest.kind === 'reset_zoom'
          ? 1
          : clampCamScale(startCam.scale * (cameraRequest.kind === 'zoom_in' ? 1.24 : 0.8))
      const anchorX =
        cameraRequest.anchorClient != null
          ? cameraRequest.anchorClient.x - rect.left
          : insets.left + Math.max(200, vw - insets.left - insets.right) / 2
      const anchorY =
        cameraRequest.anchorClient != null
          ? cameraRequest.anchorClient.y - rect.top
          : insets.top + Math.max(160, vh - insets.top - insets.bottom) / 2
      const next = computeZoomAroundPoint(startCam, nextScale, anchorX, anchorY)
      launchGlide(next, insets)
      return
    }

    if (cameraRequest.kind === 'focus_group' && cameraRequest.groupId) {
      const group = s.groups.find((g) => g.id === cameraRequest.groupId)
      if (!group) return
      const box = measureGroupWorldBox(group, s.nodes, s.expandedIds)
      if (!box) return
      const insets = getSafeViewportInsets(ui, 'group')
      const target = computeFittedCamera(box, vw, vh, insets, { maxScale: 2.35, fillRatio: 0.94 })
      if (isCameraNear(startCam, target)) {
        if (cameraRequest.onAlreadyFocused) {
          cameraRequest.onAlreadyFocused()
          return
        }
        if (cameraRequest.toggleReturn) {
          const fallback = prevCamBeforeFitRef.current && !isCameraNear(prevCamBeforeFitRef.current, target)
            ? prevCamBeforeFitRef.current
            : computeFitAllCam()?.cam
          if (fallback) {
            prevCamBeforeFitRef.current = null
            launchGlide(fallback, getSafeViewportInsets(ui, 'all'))
          }
          return
        }
      }
      prevCamBeforeFitRef.current = { ...startCam }
      launchGlide(target, insets, { pulse: { kind: 'group', ids: [group.id] } })
      return
    }

    if (cameraRequest.kind === 'focus' && cameraRequest.nodeIds?.length) {
      const targets = s.nodes.filter((n) => cameraRequest.nodeIds!.includes(n.id))
      if (!targets.length) return
      const isSingle = targets.length === 1
      const box = measureNodesWorldBox(targets, s.expandedIds)
      if (!box) return
      const insets = getSafeViewportInsets(ui, isSingle ? 'node' : 'group')

      // 反射 1 · 克制跟焦：目标已在当前安全视口内时绝不硬拽镜头，只闪纯白脉冲提示
      if (cameraRequest.restrained && isBoxInSafeViewport(box, startCam, vw, vh, insets)) {
        s.triggerFramedPulse('node', targets.map((t) => t.id))
        return
      }

      const target = computeFittedCamera(box, vw, vh, insets, {
        maxScale: isSingle ? 2.6 : 2.25,
        fillRatio: 0.94,
      })

      if (isCameraNear(startCam, target)) {
        if (cameraRequest.onAlreadyFocused) {
          cameraRequest.onAlreadyFocused()
          return
        }
        if (cameraRequest.toggleReturn) {
          const fallback = prevCamBeforeFitRef.current && !isCameraNear(prevCamBeforeFitRef.current, target)
            ? prevCamBeforeFitRef.current
            : computeFitAllCam()?.cam
          if (fallback) {
            prevCamBeforeFitRef.current = null
            launchGlide(fallback, getSafeViewportInsets(ui, 'all'))
          }
          return
        }
      }
      prevCamBeforeFitRef.current = { ...startCam }
      launchGlide(target, insets, { pulse: { kind: 'node', ids: targets.map((t) => t.id) } })
      return
    }

    // fit_all：适配全画布；若当前已在全画布适配态且开启 toggleReturn，则智能返回上一工作视野或 100% 锚点视图
    const fitAll = computeFitAllCam()
    if (!fitAll) return
    if (cameraRequest.toggleReturn && isCameraNear(startCam, fitAll.cam)) {
      if (prevCamBeforeFitRef.current && !isCameraNear(prevCamBeforeFitRef.current, fitAll.cam)) {
        const back = prevCamBeforeFitRef.current
        prevCamBeforeFitRef.current = null
        launchGlide(back, fitAll.insets)
        return
      }
      if (Math.abs(startCam.scale - 1) > 0.06) {
        const anchorX =
          cameraRequest.anchorClient != null ? cameraRequest.anchorClient.x - rect.left : vw / 2
        const anchorY =
          cameraRequest.anchorClient != null ? cameraRequest.anchorClient.y - rect.top : vh / 2
        prevCamBeforeFitRef.current = { ...startCam }
        launchGlide(computeZoomAroundPoint(startCam, 1, anchorX, anchorY), fitAll.insets)
        return
      }
    }
    if (!isCameraNear(startCam, fitAll.cam)) {
      prevCamBeforeFitRef.current = { ...startCam }
    }
    launchGlide(fitAll.cam, fitAll.insets)
  }, [cameraRequestSeq, cameraRequest, setCam, applyCameraDirect])

  // 原生滚轮平滑指数缩放（1:1 物理坐标，忽略浮层/文本卡滚动；任意滚轮零跳变接管进行中的运镜）
  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      if (
        (e.target as HTMLElement)?.closest(
          '.fc-params-drawer, .fc-side-drawer, .fc-transcript-drawer, .fc-text-card, .fc-focus-stage, .fc-spatial-modal, .fc-hero-stage, .fc-timeline-drawer',
        )
      ) {
        return
      }
      e.preventDefault()
      cancelActiveGlide()
      const rect = el.getBoundingClientRect()
      const cur = liveCamRef.current
      if (e.ctrlKey || e.metaKey || Math.abs(e.deltaY) >= 1) {
        const clampedDy = Math.max(-140, Math.min(140, e.deltaY))
        const factor = Math.exp(-clampedDy * 0.0018)
        const nextScale = clampCamScale(cur.scale * factor)
        const mx = e.clientX - rect.left
        const my = e.clientY - rect.top
        const next = computeZoomAroundPoint(cur, nextScale, mx, my)
        applyCameraDirect(next)
        setCam(next, false)
      }
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [setCam, cancelActiveGlide, applyCameraDirect])

  // 舞台空白处鼠标按下：支持「平移模式(默认)/框选模式」、Shift 框选、Space/中键平移
  const handleStageMouseDown = (e: React.MouseEvent) => {
    setContextMenu(null)
    setAddNodeMenu(null)
    if (e.button !== 0 && e.button !== 1) return

    const wantMarquee = e.button === 0 && !spaceHeld && (e.shiftKey || canvasPointerMode === 'select')
    if (wantMarquee) {
      e.preventDefault()
      const startX = e.clientX
      const startY = e.clientY
      setMarquee({ x1: startX, y1: startY, x2: startX, y2: startY })
      const onMove = (ev: MouseEvent) => {
        setMarquee({ x1: startX, y1: startY, x2: ev.clientX, y2: ev.clientY })
      }
      const onUp = (ev: MouseEvent) => {
        window.removeEventListener('mousemove', onMove)
        window.removeEventListener('mouseup', onUp)
        const dist = Math.hypot(ev.clientX - startX, ev.clientY - startY)
        if (dist < 4) {
          setSelectedIds([])
          setMarquee(null)
          return
        }
        const p1 = screenToCanvas(Math.min(startX, ev.clientX), Math.min(startY, ev.clientY))
        const p2 = screenToCanvas(Math.max(startX, ev.clientX), Math.max(startY, ev.clientY))
        const st = useCanvasGraphStore.getState()
        const hit = st.nodes
          .filter((n) => {
            const b = estimateFlowNodeBox(n, st.expandedIds.includes(n.id))
            return n.x + b.w >= p1.x && n.x <= p2.x && n.y + b.h >= p1.y && n.y <= p2.y
          })
          .map((n) => n.id)
        setSelectedIds(hit)
        setMarquee(null)
      }
      window.addEventListener('mousemove', onMove)
      window.addEventListener('mouseup', onUp)
      return
    }

    e.preventDefault()
    setSelectedIds([])
    cancelActiveGlide()
    setPanning(true)
    const startX = e.clientX
    const startY = e.clientY
    const origCam = { ...liveCamRef.current }
    const onMove = (ev: MouseEvent) => {
      const next = {
        ...origCam,
        x: origCam.x + (ev.clientX - startX),
        y: origCam.y + (ev.clientY - startY),
      }
      applyCameraDirect(next)
      setCam(next, false)
    }
    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      setPanning(false)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  // 拖拽节点（支持多选整批移动，120fps 跳过中间落盘，松手后单次持久化）
  const startDragNode = (nodeId: string, e: React.MouseEvent) => {
    if (e.button !== 0) return
    cancelActiveGlide()
    setContextMenu(null)
    setAddNodeMenu(null)
    setHoveredNodeId(null)
    const st = useCanvasGraphStore.getState()
    const movingIds = st.selectedIds.includes(nodeId) ? st.selectedIds : [nodeId]
    const origins = new Map(
      st.nodes.filter((n) => movingIds.includes(n.id)).map((n) => [n.id, { x: n.x, y: n.y }]),
    )
    const startX = e.clientX
    const startY = e.clientY
    let pushed = false
    const onMove = (ev: MouseEvent) => {
      const scale = Math.max(0.15, liveCamRef.current.scale)
      const dx = (ev.clientX - startX) / scale
      const dy = (ev.clientY - startY) / scale
      if (!pushed && (Math.abs(dx) > 2 || Math.abs(dy) > 2)) {
        pushed = true
        setDraggingIds(movingIds)
        useCanvasGraphStore.getState().pushUndo()
      }
      if (!pushed) return
      const updates: Array<{ id: string; x: number; y: number }> = []
      for (const [id, orig] of origins.entries()) {
        updates.push({ id, x: orig.x + dx, y: orig.y + dy })
      }
      moveNodes(updates, false, true)
    }
    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      setDraggingIds([])
      if (pushed) {
        void useCanvasGraphStore.getState().persistGraph()
      }
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  // 拖拽整组（120fps 跳过中间落盘，松手后单次持久化）
  const startDragGroup = (_groupId: string, nodeIds: string[], e: React.MouseEvent) => {
    if (e.button !== 0) return
    cancelActiveGlide()
    setContextMenu(null)
    setAddNodeMenu(null)
    const st = useCanvasGraphStore.getState()
    const origins = new Map(
      st.nodes.filter((n) => nodeIds.includes(n.id)).map((n) => [n.id, { x: n.x, y: n.y }]),
    )
    const startX = e.clientX
    const startY = e.clientY
    let pushed = false
    const onMove = (ev: MouseEvent) => {
      const scale = Math.max(0.15, liveCamRef.current.scale)
      const dx = (ev.clientX - startX) / scale
      const dy = (ev.clientY - startY) / scale
      if (!pushed && (Math.abs(dx) > 2 || Math.abs(dy) > 2)) {
        pushed = true
        setDraggingIds(nodeIds)
        useCanvasGraphStore.getState().pushUndo()
      }
      if (!pushed) return
      const updates: Array<{ id: string; x: number; y: number }> = []
      for (const [id, orig] of origins.entries()) {
        updates.push({ id, x: orig.x + dx, y: orig.y + dy })
      }
      moveNodes(updates, false, true)
    }
    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      setDraggingIds([])
      if (pushed) {
        void useCanvasGraphStore.getState().persistGraph()
      }
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  const activeWireCleanupRef = useRef<(() => void) | null>(null)
  const endActiveWire = useCallback(() => {
    if (activeWireCleanupRef.current) {
      const cleanup = activeWireCleanupRef.current
      activeWireCleanupRef.current = null
      cleanup()
    }
    if (draftWireRef.current) {
      setDraftWireSync(null)
    }
  }, [])

  // 从输出端口拉线（亚像素贴合当前端口白点中心 + 磁吸兼容下游 + 连线完成立即自动退出连线态）
  const startWireFromNode = (fromNodeId: string, e: React.MouseEvent) => {
    const st = useCanvasGraphStore.getState()
    const from = st.nodes.find((n) => n.id === fromNodeId)
    if (!from) return
    endActiveWire()
    setContextMenu(null)
    setAddNodeMenu(null)
    const portEl = e.currentTarget as HTMLElement
    const pr = portEl.getBoundingClientRect()
    const anchor =
      measurePortWorldPos(from, portEl) ||
      screenToCanvas(pr.left + pr.width / 2, pr.top + pr.height / 2)
    const startClientX = e.clientX
    const startClientY = e.clientY
    const p = screenToCanvas(e.clientX, e.clientY)
    let snappedTarget: { nodeId: string; slotKey?: string } | null = null

    setDraftWireSync({
      direction: 'out',
      anchorNodeId: fromNodeId,
      x1: anchor.x,
      y1: anchor.y,
      x2: p.x,
      y2: p.y,
      snapped: false,
    })

    const onMove = (ev: MouseEvent) => {
      if (!draftWireRef.current) return
      const pt = screenToCanvas(ev.clientX, ev.clientY)
      let x2 = pt.x
      let y2 = pt.y
      let snapped = false
      snappedTarget = null

      // 磁吸检测：光标悬停在兼容的下游节点或具体输入槽位上时，线头精准吸附到对应输入白点中心
      const hitEls = document.elementsFromPoint(ev.clientX, ev.clientY)
      const hitNodeEl = hitEls.find((el) => el.id?.startsWith('fcnode_')) as HTMLElement | undefined
      if (hitNodeEl) {
        const candId = hitNodeEl.id.slice('fcnode_'.length)
        const curState = useCanvasGraphStore.getState()
        const cand = curState.nodes.find((n) => n.id === candId)
        const src = curState.nodes.find((n) => n.id === fromNodeId)
        if (cand && src && canConnectFlowNodes(src, cand, curState.edges)) {
          const hitSlotPort = hitEls.find(
            (el) => (el as HTMLElement).dataset?.port === 'in',
          ) as HTMLElement | undefined
          const targetPort =
            hitSlotPort || hitNodeEl.querySelector<HTMLElement>('[data-port="in"]')
          const pos = measurePortWorldPos(cand, targetPort)
          if (pos) {
            x2 = pos.x
            y2 = pos.y
            snapped = true
            snappedTarget = { nodeId: candId, slotKey: hitSlotPort?.dataset?.slotKey || undefined }
          }
        }
      }

      setDraftWireSync({
        direction: 'out',
        anchorNodeId: fromNodeId,
        x1: anchor.x,
        y1: anchor.y,
        x2,
        y2,
        snapped,
      })
    }

    const onEsc = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') endActiveWire()
    }

    const onUp = (ev: MouseEvent) => {
      const still = draftWireRef.current
      const snap = snappedTarget
      endActiveWire()
      if (!still) return
      if (snap && snap.nodeId !== still.anchorNodeId) {
        connectEdge(still.anchorNodeId, snap.nodeId, snap.slotKey)
        return
      }
      const moved = Math.hypot(ev.clientX - startClientX, ev.clientY - startClientY)
      const droppedOnNode = Boolean((ev.target as HTMLElement | null)?.closest('.fc-node'))
      // 若线拖到了空白画布（位移 > 36px 且未落在已有节点上），在落点弹出快捷「新建并自动连线」菜单
      if (moved > 36 && !droppedOnNode) {
        const dropPt = screenToCanvas(ev.clientX, ev.clientY)
        setAddNodeMenu({
          x: ev.clientX,
          y: ev.clientY,
          canvasX: dropPt.x,
          canvasY: dropPt.y,
          fromNodeId: still.anchorNodeId,
        })
      }
    }

    const cleanup = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      window.removeEventListener('blur', endActiveWire)
      window.removeEventListener('keydown', onEsc)
    }
    activeWireCleanupRef.current = cleanup
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    window.addEventListener('blur', endActiveWire)
    window.addEventListener('keydown', onEsc)
  }

  // 从输入端口反向拉线（连向上游源节点或上游工具节点的输出口，连线完成立即结束连线态）
  const startWireFromInPort = (
    toNodeId: string,
    slotKey: string | undefined,
    e: React.MouseEvent,
  ) => {
    const st = useCanvasGraphStore.getState()
    const toNode = st.nodes.find((n) => n.id === toNodeId)
    if (!toNode) return
    endActiveWire()
    setContextMenu(null)
    setAddNodeMenu(null)
    const portEl = e.currentTarget as HTMLElement
    const pr = portEl.getBoundingClientRect()
    const anchor =
      measurePortWorldPos(toNode, portEl) ||
      screenToCanvas(pr.left + pr.width / 2, pr.top + pr.height / 2)
    const p = screenToCanvas(e.clientX, e.clientY)
    let snappedSourceId: string | null = null

    setDraftWireSync({
      direction: 'in',
      anchorNodeId: toNodeId,
      slotKey,
      x1: p.x,
      y1: p.y,
      x2: anchor.x,
      y2: anchor.y,
      snapped: false,
    })

    const onMove = (ev: MouseEvent) => {
      if (!draftWireRef.current) return
      const pt = screenToCanvas(ev.clientX, ev.clientY)
      let x1 = pt.x
      let y1 = pt.y
      let snapped = false
      snappedSourceId = null

      const hitEls = document.elementsFromPoint(ev.clientX, ev.clientY)
      const hitNodeEl = hitEls.find((el) => el.id?.startsWith('fcnode_')) as HTMLElement | undefined
      if (hitNodeEl) {
        const candId = hitNodeEl.id.slice('fcnode_'.length)
        const curState = useCanvasGraphStore.getState()
        const cand = curState.nodes.find((n) => n.id === candId)
        const dst = curState.nodes.find((n) => n.id === toNodeId)
        if (cand && dst && canConnectFlowNodes(cand, dst, curState.edges, slotKey)) {
          const outPort = hitNodeEl.querySelector<HTMLElement>('[data-port="out"]')
          const pos = measurePortWorldPos(cand, outPort)
          if (pos) {
            x1 = pos.x
            y1 = pos.y
            snapped = true
            snappedSourceId = candId
          }
        }
      }

      setDraftWireSync({
        direction: 'in',
        anchorNodeId: toNodeId,
        slotKey,
        x1,
        y1,
        x2: anchor.x,
        y2: anchor.y,
        snapped,
      })
    }

    const onEsc = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') endActiveWire()
    }

    const onUp = () => {
      const still = draftWireRef.current
      const srcId = snappedSourceId
      endActiveWire()
      if (still && srcId && srcId !== still.anchorNodeId) {
        connectEdge(srcId, still.anchorNodeId, still.slotKey)
      }
    }

    const cleanup = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      window.removeEventListener('blur', endActiveWire)
      window.removeEventListener('keydown', onEsc)
    }
    activeWireCleanupRef.current = cleanup
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    window.addEventListener('blur', endActiveWire)
    window.addEventListener('keydown', onEsc)
  }

  const finishWireToNode = (toNodeId: string, slotKey?: string) => {
    const w = draftWireRef.current
    if (!w || w.direction !== 'out' || w.anchorNodeId === toNodeId) return
    endActiveWire()
    connectEdge(w.anchorNodeId, toNodeId, slotKey)
  }

  const finishWireToSource = (fromNodeId: string) => {
    const w = draftWireRef.current
    if (!w || w.direction !== 'in' || w.anchorNodeId === fromNodeId) return
    endActiveWire()
    connectEdge(fromNodeId, w.anchorNodeId, w.slotKey)
  }

  // 从正式素材抽屉或桌面文件拖放上画布：
  // - .txt/.md → 0ms 本地直建一等公民 TEXT 宣纸节点
  // - 图像/视频/音频 → 走 uploadEphemeralBlob 画布临时工作区（不污染 Vault、0 自动 VLM）
  const handleStageDrop = async (e: React.DragEvent) => {
    e.preventDefault()
    const pos = screenToCanvas(e.clientX, e.clientY)
    const matIdRaw = e.dataTransfer.getData('application/x-flow-material')
    if (matIdRaw) {
      const mat = materials.find((m) => m.id === Number(matIdRaw))
      if (mat) addSourceFromMaterial(mat, { x: pos.x - 180, y: pos.y - 100 })
      return
    }
    const files = Array.from(e.dataTransfer.files || [])
    for (let i = 0; i < files.length; i++) {
      const f = files[i]
      const dropPos = { x: Math.round(pos.x - 180 + i * 44), y: Math.round(pos.y - 100 + i * 28) }
      if (/\.(txt|md|markdown)$/i.test(f.name) || f.type.startsWith('text/')) {
        const text = await f.text().catch(() => '')
        addTextNode({
          title: f.name.replace(/\.[^.]+$/, '') || '文本笔记',
          content: text,
          pos: dropPos,
        })
        showToast(`已载入文本节点：${f.name}`)
        continue
      }
      const up = await uploadEphemeralBlob(f, f.name)
      if (!up) continue
      const kind: ModalityKind = f.type.startsWith('video/')
        ? 'VIDEO'
        : f.type.startsWith('audio/')
          ? 'AUDIO'
          : 'IMAGE'
      addEphemeralSourceNode({
        title: f.name.replace(/\.[^.]+$/, '') || '画布素材',
        kind,
        fileRef: up.fileRef,
        url: up.url,
        pos: dropPos,
      })
      showToast(`已拖入画布工作区：${f.name}（未入正式素材库）`)
    }
  }

  const handleLocalUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || [])
    e.target.value = ''
    const base = uploadPosRef.current
    uploadPosRef.current = null
    for (let i = 0; i < files.length; i++) {
      const f = files[i]
      const pos = base ? { x: Math.round(base.x + i * 44), y: Math.round(base.y + i * 28) } : undefined
      if (/\.(txt|md|markdown)$/i.test(f.name) || f.type.startsWith('text/')) {
        const text = await f.text().catch(() => '')
        addTextNode({ title: f.name.replace(/\.[^.]+$/, '') || '文本笔记', content: text, pos })
        continue
      }
      const up = await uploadEphemeralBlob(f, f.name)
      if (!up) continue
      const kind: ModalityKind = f.type.startsWith('video/')
        ? 'VIDEO'
        : f.type.startsWith('audio/')
          ? 'AUDIO'
          : 'IMAGE'
      addEphemeralSourceNode({
        title: f.name.replace(/\.[^.]+$/, '') || '本地素材',
        kind,
        fileRef: up.fileRef,
        url: up.url,
        pos,
      })
    }
  }

  /** 零成本平台画廊检索 → 直接以草稿分组落在单画布就近空位 + 舒缓航拍运镜 */
  const quickShowInspiration = () => {
    const excludeUrls = new Set(nodes.map((n) => n.outputUrl || ''))
    const hits = searchPlatformGallery({ count: 4, excludeUrls })
    const draftItems = hits.map((h, i) => galleryHitToDraftNode(h, i))
    createDraftBoardOnCanvas({
      groupLabel: '画廊灵感',
      hint: 'inspiration',
      draftItems,
    })
  }

  const ctxNode = contextMenu?.nodeId ? nodes.find((n) => n.id === contextMenu.nodeId) : null
  const wireAnchorNode = draftWire ? nodes.find((n) => n.id === draftWire.anchorNodeId) : null
  const addMenuFromNode = addNodeMenu?.fromNodeId
    ? nodes.find((n) => n.id === addNodeMenu.fromNodeId)
    : null
  const draggingSet = new Set(draggingIds)

  const getWireHighlight = (node: (typeof nodes)[number]): 'compat' | 'dim' | null => {
    if (!draftWire || !wireAnchorNode) return null
    if (node.id === draftWire.anchorNodeId) return null
    const ok =
      draftWire.direction === 'out'
        ? canConnectFlowNodes(wireAnchorNode, node, edges)
        : canConnectFlowNodes(node, wireAnchorNode, edges, draftWire.slotKey)
    return ok ? 'compat' : 'dim'
  }

  return (
    <div
      ref={stageRef}
      className={`fc-stage ${panning ? 'is-panning' : ''} ${
        spaceHeld ? 'is-pan-ready' : canvasPointerMode === 'select' ? 'is-select-mode' : ''
      } ${draftWire ? 'is-wiring' : ''}`}
      onMouseDown={handleStageMouseDown}
      onDoubleClick={(e) => {
        if (
          (e.target as HTMLElement).closest(
            '.fc-node, .fc-group-bar, .fc-group-collapsed, .fc-empty-guide, .fc-ctx-menu, .fc-edge-hit, button, input, textarea, select',
          )
        ) {
          return
        }
        e.preventDefault()
        const st = useCanvasGraphStore.getState()
        const pt = screenToCanvas(e.clientX, e.clientY)

        // 1. 命中分组框内部空白（重叠时优先选最小面积分组；若携带配对关系自动同屏适配双侧）
        let hitGroup: { id: string; nodeIds: string[]; area: number } | null = null
        for (const g of st.groups) {
          if (st.collapsedGroups[g.id]) continue
          const box = computeGroupFrameRect(g.nodeIds, st.nodes, st.expandedIds)
          if (box && pt.x >= box.x && pt.x <= box.x + box.w && pt.y >= box.y && pt.y <= box.y + box.h) {
            const area = box.w * box.h
            if (!hitGroup || area < hitGroup.area) {
              hitGroup = { id: g.id, nodeIds: g.nodeIds, area }
            }
          }
        }
        if (hitGroup) {
          st.setSelectedIds(hitGroup.nodeIds)
          st.requestCamera({ kind: 'focus_group', groupId: hitGroup.id, toggleReturn: true })
          return
        }

        // 2. 真正画布空白处：智能适配全画布（已在全画布态时再次双击返回原工作视野或 100% 锚点）
        if (st.nodes.length > 0) {
          st.requestCamera({
            kind: 'fit_all',
            toggleReturn: true,
            anchorClient: { x: e.clientX, y: e.clientY },
          })
        }
      }}
      onContextMenu={(e) => {
        e.preventDefault()
        const pt = screenToCanvas(e.clientX, e.clientY)
        setAddNodeMenu({ x: e.clientX, y: e.clientY, canvasX: pt.x, canvasY: pt.y })
      }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => void handleStageDrop(e)}
    >
      {/* 空画布雕塑起手（纯黑白极简零噪） */}
      {nodes.length === 0 && (
        <div className="fc-empty-guide">
          <div className="fc-empty-orb-wrap" aria-hidden="true">
            <FlowOrbMark size={46} variant="light" />
          </div>
          <h2 className="fc-empty-title">开口即画布</h2>
          <div className="fc-empty-actions">
            <button type="button" className="fc-empty-chip" onClick={quickShowInspiration}>
              <SculptSparkIcon size={13} />
              <span>灵感</span>
            </button>
            <button
              type="button"
              className="fc-empty-chip"
              onClick={() => {
                const t = findToolById('image.generate')
                if (t) addToolNode(t, { openPanel: true })
              }}
            >
              <SculptImageIcon size={13} />
              <span>生图</span>
            </button>
            <button
              type="button"
              className="fc-empty-chip"
              onClick={() => {
                const t = findToolById('video.generate')
                if (t) addToolNode(t, { openPanel: true })
              }}
            >
              <SculptVideoIcon size={13} />
              <span>生视频</span>
            </button>
          </div>
        </div>
      )}

      {/* 世界坐标层（rAF 直驱 transform，彻底消除 CSS 批量跳变与香蕉弧漂移） */}
      <div
        ref={worldRef}
        className="fc-world"
        style={{
          transform: `translate3d(${cam.x}px, ${cam.y}px, 0) scale(${cam.scale})`,
        }}
      >
        <GroupFrameLayer onStartDragGroup={startDragGroup} />
        <OpticalEdgeLayer draftWire={draftWire} />

        {nodes.map((node) => {
          if (hiddenByCollapse.has(node.id)) return null
          const wh = getWireHighlight(node)
          if (node.type === 'tool') {
            return (
              <DarkroomToolNode
                key={node.id}
                node={node}
                isDragging={draggingSet.has(node.id)}
                wireHighlight={wh}
                onStartDragNode={startDragNode}
                onStartWireFromNode={startWireFromNode}
                onStartWireFromInPort={startWireFromInPort}
                onFinishWireToNode={finishWireToNode}
                onFinishWireToSource={finishWireToSource}
                onContextMenu={(id, ev) => {
                  const pt = screenToCanvas(ev.clientX, ev.clientY)
                  setContextMenu({ x: ev.clientX, y: ev.clientY, canvasX: pt.x, canvasY: pt.y, nodeId: id })
                }}
              />
            )
          }
          return (
            <FramelessMediaNode
              key={node.id}
              node={node}
              isDragging={draggingSet.has(node.id)}
              wireHighlight={wh}
              onStartDragNode={startDragNode}
              onStartWireFromNode={startWireFromNode}
              onFinishWireToSource={finishWireToSource}
              onContextMenu={(id, ev) => {
                const pt = screenToCanvas(ev.clientX, ev.clientY)
                setContextMenu({ x: ev.clientX, y: ev.clientY, canvasX: pt.x, canvasY: pt.y, nodeId: id })
              }}
            />
          )
        })}
      </div>

      {/* 框选矩形 */}
      {marquee && (
        <div
          className="fc-marquee"
          style={{
            left: Math.min(marquee.x1, marquee.x2),
            top: Math.min(marquee.y1, marquee.y2),
            width: Math.abs(marquee.x2 - marquee.x1),
            height: Math.abs(marquee.y2 - marquee.y1),
          }}
        />
      )}

      {/* 添加节点二级雕塑菜单（按模态与功能清晰隔开，对齐旧版画布全部工具与模型/子工具级联） */}
      <AnimatePresence>
        {addNodeMenu && (() => {
          const vw = window.innerWidth
          const vh = window.innerHeight
          const l1W = 212
          const l2W = 232
          const specW = 324
          const gap = 8

          const menuGroups = getToolMenuGroups(addMenuFromNode?.kind ?? null)
          const estItems = menuGroups.reduce((s, g) => s + g.totalCount, 0) + (addMenuFromNode ? 0 : 3)
          const estMenuH = Math.min(vh - 32, 36 + menuGroups.length * 28 + estItems * 36)
          const menuLeft = Math.max(12, Math.min(addNodeMenu.x, vw - l1W - 12))
          const menuTop = Math.max(14, Math.min(addNodeMenu.y, vh - estMenuH - 14))

          const hoveredTool = hoveredAddToolId ? findToolById(hoveredAddToolId) : null
          const isHoveredProc = Boolean(hoveredTool && isProcessTool(hoveredTool.id))
          const flyoutProcSubs = hoveredTool && isHoveredProc ? getProcessSubTools(hoveredTool.id) : []
          const flyoutModels = (() => {
            if (!hoveredTool || isHoveredProc || hoveredTool.tier === 'L0') return []
            const all = getModelsForTool(hoveredTool.id)
            const ready = all.filter((m) => m.backendReady)
            return ready.length > 0 ? ready : all
          })()
          const hasFlyout = flyoutModels.length > 0 || flyoutProcSubs.length > 0

          const flyoutLeft =
            menuLeft + l1W + gap + l2W <= vw - 12
              ? menuLeft + l1W + gap
              : Math.max(12, menuLeft - l2W - gap)
          const flyoutEstH = Math.min(390, (flyoutModels.length || flyoutProcSubs.length) * 38 + 20)
          const flyoutTop = Math.max(14, Math.min(menuTop, vh - flyoutEstH - 14))

          const hoveredModel =
            flyoutModels.length > 0 && hoveredAddModelId
              ? flyoutModels.find((m) => m.id === hoveredAddModelId) || null
              : null
          const minAll = Math.min(menuLeft, flyoutLeft)
          const maxAll = Math.max(menuLeft + l1W, flyoutLeft + l2W)
          const specLeft =
            maxAll + gap + specW <= vw - 12
              ? maxAll + gap
              : minAll - specW - gap >= 12
                ? minAll - specW - gap
                : Math.max(12, vw - specW - 12)
          const specTop = Math.max(14, Math.min(flyoutTop, vh - 316 - 14))

          return (
            <motion.div
              key="fc-add-menu-wrap"
              className="fc-add-menu-wrap"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.12 }}
              onMouseLeave={() => {
                setHoveredAddToolId(null)
                setHoveredAddModelId(null)
              }}
              onMouseDown={(e) => e.stopPropagation()}
            >
              <motion.div
                className="fc-ctx-menu"
                style={{ left: menuLeft, top: menuTop, width: l1W }}
                initial={{ opacity: 0, y: -6, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -4, scale: 0.97 }}
                transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
              >
                {addMenuFromNode && (
                  <div className="fc-ctx-head">从「{addMenuFromNode.title}」连出</div>
                )}

                {menuGroups.map((group, gIdx) => {
                  const items = group.sections.flatMap((s) => s.items)
                  return (
                    <div key={group.modality}>
                      {gIdx > 0 && <div className="fc-ctx-sep" />}
                      <div className="fc-ctx-sec-label">
                        {group.modality === 'IMAGE' ? (
                          <FlatImageModIcon size={11} />
                        ) : group.modality === 'VIDEO' ? (
                          <FlatVideoModIcon size={11} />
                        ) : group.modality === 'AUDIO' ? (
                          <FlatAudioModIcon size={11} />
                        ) : (
                          <SculptTimelineIcon size={11} />
                        )}
                        <span>{group.label}</span>
                      </div>

                      {items.map((tool) => {
                        const proc = isProcessTool(tool.id)
                        const hasSub =
                          proc ||
                          (tool.tier !== 'L0' &&
                            tool.id !== 'edit.timeline' &&
                            getModelsForTool(tool.id).length > 0)
                        return (
                          <button
                            key={tool.id}
                            type="button"
                            className={`fc-ctx-item ${hoveredAddToolId === tool.id ? 'is-open' : ''}`}
                            onMouseEnter={() => {
                              setHoveredAddToolId(hasSub ? tool.id : null)
                              setHoveredAddModelId(null)
                            }}
                            onClick={() => {
                              setHoveredAddToolId(null)
                              setHoveredAddModelId(null)
                              setAddNodeMenu(null)
                              if (tool.id === 'edit.timeline') {
                                setTimelineOpen(true)
                                return
                              }
                              addToolNode(tool, {
                                sourceNodeId: addNodeMenu.fromNodeId || null,
                                pos: { x: Math.round(addNodeMenu.canvasX), y: Math.round(addNodeMenu.canvasY) },
                                openPanel: true,
                              })
                            }}
                          >
                            <span className="fc-ctx-left">
                              {proc ? (
                                <SculptBrushIcon size={14} />
                              ) : tool.id === 'edit.timeline' ? (
                                <SculptTimelineIcon size={14} />
                              ) : tool.kind === 'VIDEO' ? (
                                <SculptVideoIcon size={14} />
                              ) : tool.kind === 'AUDIO' ? (
                                <SculptAudioIcon size={14} />
                              ) : (
                                <SculptImageIcon size={14} />
                              )}
                              <span>{tool.label}</span>
                            </span>
                            {hasSub && <SculptChevronIcon size={11} dir="right" />}
                          </button>
                        )
                      })}
                    </div>
                  )
                })}

                {!addMenuFromNode && (
                  <>
                    <div className="fc-ctx-sep" />
                    <div className="fc-ctx-sec-label">
                      <span>素材与文本</span>
                    </div>
                    <button
                      type="button"
                      className="fc-ctx-item"
                      onMouseEnter={() => {
                        setHoveredAddToolId(null)
                        setHoveredAddModelId(null)
                      }}
                      onClick={() => {
                        addTextNode({
                          title: '笔记',
                          content: '',
                          pos: { x: Math.round(addNodeMenu.canvasX), y: Math.round(addNodeMenu.canvasY) },
                        })
                        setAddNodeMenu(null)
                      }}
                    >
                      <span className="fc-ctx-left">
                        <SculptTextIcon size={14} />
                        <span>文本</span>
                      </span>
                    </button>
                    <button
                      type="button"
                      className="fc-ctx-item"
                      onMouseEnter={() => {
                        setHoveredAddToolId(null)
                        setHoveredAddModelId(null)
                      }}
                      onClick={() => {
                        uploadPosRef.current = {
                          x: Math.round(addNodeMenu.canvasX),
                          y: Math.round(addNodeMenu.canvasY),
                        }
                        setAddNodeMenu(null)
                        localUploadRef.current?.click()
                      }}
                    >
                      <span className="fc-ctx-left">
                        <SculptUploadIcon size={14} />
                        <span>上传本地</span>
                      </span>
                    </button>
                    <button
                      type="button"
                      className="fc-ctx-item"
                      onMouseEnter={() => {
                        setHoveredAddToolId(null)
                        setHoveredAddModelId(null)
                      }}
                      onClick={() => {
                        setAddNodeMenu(null)
                        openWebcamCapture(null, 'canvas')
                      }}
                    >
                      <span className="fc-ctx-left">
                        <SculptCameraIcon size={14} />
                        <span>录制视频</span>
                      </span>
                    </button>
                  </>
                )}
              </motion.div>

              {/* 三级浮层：生成节点 → 原厂品牌 Logo 模型直选 | 处理节点 → 内置二级处理工具直选 */}
              {hasFlyout && hoveredTool && (
                <motion.div
                  key={`fly_${hoveredTool.id}`}
                  className="fc-ctx-menu fc-ctx-models"
                  style={{ left: flyoutLeft, top: flyoutTop, width: l2W }}
                  initial={{ opacity: 0, x: -6, scale: 0.96 }}
                  animate={{ opacity: 1, x: 0, scale: 1 }}
                  exit={{ opacity: 0, x: -4, scale: 0.97 }}
                  transition={{ duration: 0.12, ease: [0.22, 1, 0.36, 1] }}
                >
                  {isHoveredProc
                    ? flyoutProcSubs.map((sub) => (
                        <button
                          key={sub.id}
                          type="button"
                          className="fc-ctx-item"
                          onClick={() => {
                            addToolNode(hoveredTool, {
                              sourceNodeId: addNodeMenu.fromNodeId || null,
                              pos: { x: Math.round(addNodeMenu.canvasX), y: Math.round(addNodeMenu.canvasY) },
                              subTool: sub.id,
                              model: sub.defaultModel,
                              openPanel: true,
                            })
                            setHoveredAddToolId(null)
                            setHoveredAddModelId(null)
                            setAddNodeMenu(null)
                          }}
                        >
                          <span className="fc-ctx-left">
                            <SculptBrushIcon size={13} />
                            <span>{sub.label}</span>
                          </span>
                        </button>
                      ))
                    : flyoutModels.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          className={`fc-ctx-item ${hoveredAddModelId === m.id ? 'is-open' : ''}`}
                          onMouseEnter={() => setHoveredAddModelId(m.id)}
                          onClick={() => {
                            addToolNode(hoveredTool, {
                              sourceNodeId: addNodeMenu.fromNodeId || null,
                              pos: { x: Math.round(addNodeMenu.canvasX), y: Math.round(addNodeMenu.canvasY) },
                              model: m.id,
                              openPanel: true,
                            })
                            setHoveredAddToolId(null)
                            setHoveredAddModelId(null)
                            setAddNodeMenu(null)
                          }}
                        >
                          <span className="fc-ctx-left">
                            <ModelBrandIcon vendor={m.vendor} modelId={m.id} size={18} />
                            <span>{m.name}</span>
                          </span>
                        </button>
                      ))}
                </motion.div>
              )}

              {/* 四级暗房模型规格预览卡（悬停任一生成模型时侧展，完整对齐旧画布） */}
              {hoveredModel && vw >= 780 && (
                <div className="fc-ctx-spec-wrap" style={{ left: specLeft, top: specTop }}>
                  <FlowModelSpecCard model={hoveredModel} />
                </div>
              )}
            </motion.div>
          )
        })()}
      </AnimatePresence>

      <input
        ref={localUploadRef}
        type="file"
        multiple
        accept="image/*,video/*,audio/*,.txt,.md"
        style={{ display: 'none' }}
        onChange={(e) => void handleLocalUpload(e)}
      />

      {/* 节点右键雕塑菜单（100% 对齐旧画布全部二级菜单能力：含自由分组与存为素材子菜单） */}
      <AnimatePresence>
        {contextMenu && ctxNode && (() => {
          const vw = window.innerWidth
          const vh = window.innerHeight
          const menuW = 212
          const subW = 214
          const left = Math.max(12, Math.min(contextMenu.x, vw - menuW - 12))
          const top = Math.max(14, Math.min(contextMenu.y, vh - 420))
          const subLeft =
            left + menuW + 8 + subW <= vw - 12 ? left + menuW + 8 : Math.max(12, left - subW - 8)
          const vaultId = getVaultPointerId(ctxNode)
          const inAnyGroup = groups.some((g) => g.nodeIds.includes(ctxNode.id))
          const canSaveMedia = Boolean(ctxNode.outputFileRef || ctxNode.outputUrl)

          return (
            <motion.div
              key="fc-node-ctx-wrap"
              className="fc-add-menu-wrap"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.12 }}
              onMouseLeave={() => setCtxFlyout(null)}
              onMouseDown={(e) => e.stopPropagation()}
            >
              <motion.div
                className="fc-ctx-menu"
                style={{ left, top, width: menuW }}
                initial={{ opacity: 0, y: -6, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -4, scale: 0.97 }}
                transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
              >
                {ctxNode.type === 'tool' && (
                  <>
                    <button
                      type="button"
                      className="fc-ctx-item"
                      onMouseEnter={() => setCtxFlyout(null)}
                      onClick={() => {
                        toggleExpandedId(ctxNode.id)
                        setContextMenu(null)
                      }}
                    >
                      <span className="fc-ctx-left">
                        <SculptSlidersIcon size={13} />
                        <span>{expandedIds.includes(ctxNode.id) ? '收起提示词' : '展开提示词'}</span>
                      </span>
                    </button>
                    <button
                      type="button"
                      className="fc-ctx-item"
                      onMouseEnter={() => setCtxFlyout(null)}
                      onClick={() => {
                        setContextMenu(null)
                        void runNode(ctxNode.id)
                      }}
                    >
                      <span className="fc-ctx-left">
                        <SculptPlayIcon size={12} />
                        <span>{ctxNode.status === 'done' ? '重新运行' : '运行节点'}</span>
                      </span>
                    </button>
                    <div className="fc-ctx-sep" />
                  </>
                )}

                <button
                  type="button"
                  className="fc-ctx-item"
                  onMouseEnter={() => setCtxFlyout(null)}
                  onClick={() => {
                    setSelectedIds([ctxNode.id])
                    setFocusNodeId(ctxNode.id)
                    setTranscriptOpen(true)
                    setContextMenu(null)
                    showToast(`已聚焦「${ctxNode.title}」到 Flow 对话`)
                  }}
                >
                  <span className="fc-ctx-left">
                    <SculptSparkIcon size={13} />
                    <span>添加到对话</span>
                  </span>
                </button>

                <button
                  type="button"
                  className="fc-ctx-item"
                  onMouseEnter={() => setCtxFlyout(null)}
                  onClick={() => {
                    clearHistory()
                    setSelectedIds([ctxNode.id])
                    setFocusNodeId(ctxNode.id)
                    setTranscriptOpen(true)
                    setContextMenu(null)
                    showToast(`已由「${ctxNode.title}」开启新会话`)
                  }}
                >
                  <span className="fc-ctx-left">
                    <SculptSparkIcon size={13} />
                    <span>由此开启新会话</span>
                  </span>
                </button>

                {ctxNode.outputUrl && (
                  <button
                    type="button"
                    className="fc-ctx-item"
                    onMouseEnter={() => setCtxFlyout(null)}
                    onClick={() => {
                      setContextMenu(null)
                      openHeroPreview(ctxNode.id)
                    }}
                  >
                    <span className="fc-ctx-left">
                      <SculptExpandIcon size={13} />
                      <span>全屏预览</span>
                    </span>
                  </button>
                )}

                {selectedIds.includes(ctxNode.id) && selectedIds.length >= 2 && selectedIds.length <= 4 && (
                  <button
                    type="button"
                    className="fc-ctx-item"
                    onMouseEnter={() => setCtxFlyout(null)}
                    onClick={() => {
                      setContextMenu(null)
                      openHeroCompare(selectedIds)
                    }}
                  >
                    <span className="fc-ctx-left">
                      <SculptCompareIcon size={13} />
                      <span>并排审看</span>
                    </span>
                  </button>
                )}

                {ctxNode.kind === 'VIDEO' && ctxNode.outputUrl && (
                  <button
                    type="button"
                    className="fc-ctx-item"
                    onMouseEnter={() => setCtxFlyout(null)}
                    onClick={() => {
                      setContextMenu(null)
                      sendNodesToTimeline([ctxNode.id])
                    }}
                  >
                    <span className="fc-ctx-left">
                      <SculptTimelineIcon size={13} />
                      <span>送剪辑台</span>
                    </span>
                  </button>
                )}

                <div className="fc-ctx-sep" />

                <button
                  type="button"
                  className="fc-ctx-item"
                  onMouseEnter={() => setCtxFlyout(null)}
                  onClick={() => {
                    duplicateNode(ctxNode.id, true)
                    setContextMenu(null)
                  }}
                >
                  <span className="fc-ctx-left">
                    <SculptCopyIcon size={13} />
                    <span>创建分支副本</span>
                  </span>
                </button>

                <button
                  type="button"
                  className="fc-ctx-item"
                  onMouseEnter={() => setCtxFlyout(null)}
                  onClick={() => {
                    setSelectedIds([ctxNode.id])
                    copySelected()
                    setContextMenu(null)
                  }}
                >
                  <span className="fc-ctx-left">
                    <SculptCopyIcon size={13} />
                    <span>复制</span>
                  </span>
                </button>

                {ctxNode.outputUrl && (
                  <button
                    type="button"
                    className="fc-ctx-item"
                    onMouseEnter={() => setCtxFlyout(null)}
                    onClick={() => {
                      const a = document.createElement('a')
                      a.href = resolveMediaUrl(ctxNode.outputUrl!)
                      a.download = ctxNode.title
                      a.target = '_blank'
                      a.click()
                      setContextMenu(null)
                    }}
                  >
                    <span className="fc-ctx-left">
                      <SculptDownloadIcon size={13} />
                      <span>下载</span>
                    </span>
                  </button>
                )}

                {vaultId != null && (
                  <button
                    type="button"
                    className="fc-ctx-item"
                    onMouseEnter={() => setCtxFlyout(null)}
                    onClick={() => {
                      setContextMenu(null)
                      locateInVault(vaultId)
                    }}
                  >
                    <span className="fc-ctx-left">
                      <SculptFolderIcon size={13} />
                      <span>在素材中定位</span>
                    </span>
                  </button>
                )}

                <div className="fc-ctx-sep" />

                <button
                  type="button"
                  className={`fc-ctx-item ${ctxFlyout === 'group' ? 'is-open' : ''}`}
                  onMouseEnter={() => setCtxFlyout('group')}
                  onClick={() => setCtxFlyout((cur) => (cur === 'group' ? null : 'group'))}
                >
                  <span className="fc-ctx-left">
                    <SculptFolderIcon size={13} />
                    <span>移动到自由分组</span>
                  </span>
                  <SculptChevronIcon size={11} dir="right" />
                </button>

                {canSaveMedia && (
                  <button
                    type="button"
                    className={`fc-ctx-item ${ctxFlyout === 'save' ? 'is-open' : ''}`}
                    onMouseEnter={() => setCtxFlyout('save')}
                    onClick={() => setCtxFlyout((cur) => (cur === 'save' ? null : 'save'))}
                  >
                    <span className="fc-ctx-left">
                      <SculptArchiveIcon size={13} />
                      <span>{vaultId != null ? '更新素材' : '存为素材'}</span>
                    </span>
                    <SculptChevronIcon size={11} dir="right" />
                  </button>
                )}

                <div className="fc-ctx-sep" />

                <button
                  type="button"
                  className="fc-ctx-item is-danger"
                  onMouseEnter={() => setCtxFlyout(null)}
                  onClick={() => {
                    setContextMenu(null)
                    if (!hasAnyConnectedEdges([ctxNode.id], edges)) {
                      deleteNodes([ctxNode.id])
                      return
                    }
                    openConfirm({
                      title: '删除节点',
                      message: `「${ctxNode.title}」存在连线，确认移除？`,
                      confirmLabel: '删除',
                      danger: true,
                      onConfirm: () => deleteNodes([ctxNode.id]),
                    })
                  }}
                >
                  <span className="fc-ctx-left">
                    <SculptTrashIcon size={13} />
                    <span>删除</span>
                  </span>
                </button>
              </motion.div>

              {/* 节点右键二级子菜单：移动到自由分组 / 存为素材目录直选 */}
              {ctxFlyout && (
                <motion.div
                  key={`ctx_fly_${ctxFlyout}`}
                  className="fc-ctx-menu fc-ctx-models"
                  style={{ left: subLeft, top: Math.max(14, Math.min(top + 120, vh - 280)), width: subW }}
                  initial={{ opacity: 0, x: -6, scale: 0.96 }}
                  animate={{ opacity: 1, x: 0, scale: 1 }}
                  exit={{ opacity: 0, x: -4, scale: 0.97 }}
                  transition={{ duration: 0.12, ease: [0.22, 1, 0.36, 1] }}
                >
                  {ctxFlyout === 'group' ? (
                    <>
                      <div className="fc-ctx-head">自由分组</div>
                      {groups.map((g) => {
                        const inGrp = g.nodeIds.includes(ctxNode.id)
                        return (
                          <button
                            key={g.id}
                            type="button"
                            className="fc-ctx-item"
                            onClick={() => {
                              moveNodeToGroup(ctxNode.id, g.id)
                              setContextMenu(null)
                            }}
                          >
                            <span className="fc-ctx-left">
                              <SculptFolderIcon size={13} />
                              <span>{g.label}</span>
                            </span>
                            {inGrp && <SculptCheckIcon size={12} />}
                          </button>
                        )
                      })}
                      {groups.length > 0 && <div className="fc-ctx-sep" />}
                      <button
                        type="button"
                        className="fc-ctx-item"
                        onClick={() => {
                          createGroup([ctxNode.id])
                          setContextMenu(null)
                        }}
                      >
                        <span>+ 新建自由分组</span>
                      </button>
                      {inAnyGroup && (
                        <button
                          type="button"
                          className="fc-ctx-item"
                          onClick={() => {
                            moveNodeToGroup(ctxNode.id, null)
                            setContextMenu(null)
                          }}
                        >
                          <span>移出当前分组</span>
                        </button>
                      )}
                    </>
                  ) : (
                    <>
                      <div className="fc-ctx-head">存为素材</div>
                      {vaultId != null && (
                        <button
                          type="button"
                          className="fc-ctx-item"
                          onClick={() => {
                            setContextMenu(null)
                            void archiveNodeToVault(ctxNode.id, 'overwrite')
                          }}
                        >
                          <span>覆盖更新原素材</span>
                        </button>
                      )}
                      <button
                        type="button"
                        className="fc-ctx-item"
                        onClick={() => {
                          setContextMenu(null)
                          void archiveNodeToVault(ctxNode.id, 'new', null)
                        }}
                      >
                        <span>另存到顶层目录</span>
                      </button>
                      {vaultFolders.length > 0 && <div className="fc-ctx-sep" />}
                      {vaultFolders.map((folder) => (
                        <button
                          key={folder.id}
                          type="button"
                          className="fc-ctx-item"
                          onClick={() => {
                            setContextMenu(null)
                            void archiveNodeToVault(ctxNode.id, 'new', folder.id)
                          }}
                        >
                          <span className="fc-ctx-left">
                            <SculptFolderIcon size={13} />
                            <span>另存到 · {folder.title}</span>
                          </span>
                        </button>
                      ))}
                    </>
                  )}
                </motion.div>
              )}
            </motion.div>
          )
        })()}
      </AnimatePresence>
    </div>
  )
}
