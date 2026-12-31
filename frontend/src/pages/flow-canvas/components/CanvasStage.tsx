import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useShallow } from 'zustand/react/shallow'
import { AnimatePresence, motion } from 'motion/react'
import { createSkill, type AssetIpKind, type SkillDefaultParams } from '../../../api/personalization'
import { resolveMediaUrl } from '../../../lib/mediaUrl'
import { usePersonalizationStore } from '../../../stores/personalizationStore'
import {
  findToolById,
  getProcessSubTools,
  getToolMenuGroups,
  isProcessTool,
} from '../../workspace/atomicTools'
import { ModelBrandIcon, getModelsForTool } from '../../workspace/modelCatalog'
import { isContainerType } from '../../workspace/types'
import { useCanvasFlowStore } from '../stores/canvasFlowStore'
import { markCameraRequestConsumed, useCanvasGraphStore } from '../stores/canvasGraphStore'
import { useCanvasUiStore } from '../stores/canvasUiStore'
import { useCanvasVaultStore } from '../stores/canvasVaultStore'
import type { CameraRequest, ModalityKind, WorkflowCamera } from '../types'
import {
  applyStageGridVars,
  applyStageHeadVars,
  clampCamScale,
  computeBoardSmartCamera,
  computeExpandedNodeCamera,
  computeFittedCamera,
  computeFollowBottomCamera,
  computeGroupFrameRect,
  computeZoomAroundPoint,
  computeZoomLod,
  emitLiveCam,
  emitNodeMotion,
  estimateNodeBox,
  getGroupMemberIds,
  getSafeViewportInsets,
  getVisibleNodeIdsInViewport,
  isBoxInSafeViewport,
  isCameraNear,
  markUserCameraInteraction,
  measureAnnotationWorldBox,
  measureGroupWorldBox,
  measureNodesWorldBox,
  measureSceneWorldBox,
  startOpticalCameraGlide,
} from '../utils/cameraFraming'
import { galleryHitToDraftNode, searchPlatformGalleryAsync } from '../utils/gallerySearch'
import { canConnectFlowNodes, getVaultPointerId, hasAnyConnectedEdges } from '../utils/nodeDerivation'
import CanvasAnnotationLayer from './CanvasAnnotationLayer'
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
  SculptCloseIcon,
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
import GroupFrameLayer, { GROUP_SURFACE_SWATCHES } from './GroupFrameLayer'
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

const EMPTY_IDS: string[] = []

export default function CanvasStage() {
  const {
    nodes,
    edges,
    groups,
    annotations,
    cam,
    selectedIds,
    expandedIds,
    collapsedGroups,
    graphLoadedForProjectId,
    cameraRequestSeq,
    cameraRequest,
    setCam,
    setSelectedIds,
    setSelectedAnnotationId,
    toggleExpandedId,
    moveNodes,
    addToolNode,
    addSourceFromMaterial,
    addSourceFromLibraryAsset,
    addEphemeralSourceNode,
    addTextNode,
    addTableNode,
    addAnnotation,
    createDraftBoardOnCanvas,
    connectEdge,
    duplicateNode,
    convertNodeType,
    copySelected,
    deleteNodes,
    createGroup,
    moveNodeToGroup,
    renameGroup,
    updateGroupStyle,
    toggleGroupCollapse,
    ungroup,
    runNode,
    archiveNodeToVault,
  } = useCanvasGraphStore(
    useShallow((s) => ({
      nodes: s.nodes,
      edges: s.edges,
      groups: s.groups,
      annotations: s.annotations,
      cam: s.cam,
      selectedIds: s.selectedIds,
      expandedIds: s.expandedIds,
      collapsedGroups: s.collapsedGroups,
      graphLoadedForProjectId: s.graphLoadedForProjectId,
      cameraRequestSeq: s.cameraRequestSeq,
      cameraRequest: s.cameraRequest,
      setCam: s.setCam,
      setSelectedIds: s.setSelectedIds,
      setSelectedAnnotationId: s.setSelectedAnnotationId,
      toggleExpandedId: s.toggleExpandedId,
      moveNodes: s.moveNodes,
      addToolNode: s.addToolNode,
      addSourceFromMaterial: s.addSourceFromMaterial,
      addSourceFromLibraryAsset: s.addSourceFromLibraryAsset,
      addEphemeralSourceNode: s.addEphemeralSourceNode,
      addTextNode: s.addTextNode,
      addTableNode: s.addTableNode,
      addAnnotation: s.addAnnotation,
      createDraftBoardOnCanvas: s.createDraftBoardOnCanvas,
      connectEdge: s.connectEdge,
      duplicateNode: s.duplicateNode,
      convertNodeType: s.convertNodeType,
      copySelected: s.copySelected,
      deleteNodes: s.deleteNodes,
      createGroup: s.createGroup,
      moveNodeToGroup: s.moveNodeToGroup,
      renameGroup: s.renameGroup,
      updateGroupStyle: s.updateGroupStyle,
      toggleGroupCollapse: s.toggleGroupCollapse,
      ungroup: s.ungroup,
      runNode: s.runNode,
      archiveNodeToVault: s.archiveNodeToVault,
    })),
  )
  const { activeProjectId, ensureStickyHandles, setFocusNodeId, setTranscriptOpen, clearHistory } = useCanvasFlowStore(
    useShallow((s) => ({
      activeProjectId: s.activeProjectId,
      ensureStickyHandles: s.ensureStickyHandles,
      setFocusNodeId: s.setFocusNodeId,
      setTranscriptOpen: s.setTranscriptOpen,
      clearHistory: s.clearHistory,
    })),
  )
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
    openHairstyleLib,
    openConfirm,
    locateInVault,
    sendNodesToTimeline,
    setTimelineOpen,
    showToast,
  } = useCanvasUiStore(
    useShallow((s) => ({
      contextMenu: s.contextMenu,
      addNodeMenu: s.addNodeMenu,
      canvasPointerMode: s.canvasPointerMode,
      setContextMenu: s.setContextMenu,
      setAddNodeMenu: s.setAddNodeMenu,
      setHoveredNodeId: s.setHoveredNodeId,
      openHeroPreview: s.openHeroPreview,
      openHeroCompare: s.openHeroCompare,
      openWebcamCapture: s.openWebcamCapture,
      openHairstyleLib: s.openHairstyleLib,
      openConfirm: s.openConfirm,
      locateInVault: s.locateInVault,
      sendNodesToTimeline: s.sendNodesToTimeline,
      setTimelineOpen: s.setTimelineOpen,
      showToast: s.showToast,
    })),
  )
  const { projectId, materials, uploadEphemeralBlob, archiveRefToPersonalLibrary } = useCanvasVaultStore(
    useShallow((s) => ({
      projectId: s.projectId,
      materials: s.materials,
      uploadEphemeralBlob: s.uploadEphemeralBlob,
      archiveRefToPersonalLibrary: s.archiveRefToPersonalLibrary,
    })),
  )
  const [hoveredAddToolId, setHoveredAddToolId] = useState<string | null>(null)
  const [hoveredAddModelId, setHoveredAddModelId] = useState<string | null>(null)
  const [ctxFlyout, setCtxFlyout] = useState<{
    kind: 'group' | 'save' | 'convert'
    anchorTop: number
  } | null>(null)
  const ctxFlyoutCloseTimerRef = useRef<number | null>(null)
  const cancelCloseCtxFlyout = useCallback(() => {
    if (ctxFlyoutCloseTimerRef.current != null) {
      window.clearTimeout(ctxFlyoutCloseTimerRef.current)
      ctxFlyoutCloseTimerRef.current = null
    }
  }, [])
  const scheduleCloseCtxFlyout = useCallback(
    (delayMs = 170) => {
      cancelCloseCtxFlyout()
      ctxFlyoutCloseTimerRef.current = window.setTimeout(() => {
        ctxFlyoutCloseTimerRef.current = null
        setCtxFlyout(null)
      }, delayMs)
    },
    [cancelCloseCtxFlyout],
  )
  const openCtxFlyout = useCallback(
    (kind: 'group' | 'save' | 'convert', anchorEl: HTMLElement) => {
      cancelCloseCtxFlyout()
      const rect = anchorEl.getBoundingClientRect()
      setCtxFlyout({ kind, anchorTop: rect.top })
    },
    [cancelCloseCtxFlyout],
  )
  const [saveSkillPop, setSaveSkillPop] = useState<{
    x: number
    y: number
    name: string
    prompt: string
    defaultParams?: SkillDefaultParams
    saving: boolean
  } | null>(null)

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
    if (!contextMenu) {
      cancelCloseCtxFlyout()
      setCtxFlyout(null)
      setGroupRenamingId(null)
    }
  }, [contextMenu, cancelCloseCtxFlyout])

  useEffect(() => () => cancelCloseCtxFlyout(), [cancelCloseCtxFlyout])

  useEffect(() => {
    if (!saveSkillPop) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setSaveSkillPop(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [saveSkillPop])

  const submitSaveSkill = async () => {
    if (!saveSkillPop || saveSkillPop.saving) return
    const cleanName = saveSkillPop.name.trim()
    const cleanPrompt = saveSkillPop.prompt.trim().slice(0, 400)
    if (!cleanName || !cleanPrompt) return
    setSaveSkillPop((cur) => (cur ? { ...cur, saving: true } : null))
    try {
      await createSkill({
        name: cleanName,
        skillType: 'STYLE',
        promptFragment: cleanPrompt,
        defaultParams: saveSkillPop.defaultParams,
      })
      void usePersonalizationStore.getState().refreshSkills()
      setSaveSkillPop(null)
      showToast('已存为个人技能')
    } catch (e: any) {
      setSaveSkillPop((cur) => (cur ? { ...cur, saving: false } : null))
      showToast(e?.message || '存为个人技能失败')
    }
  }

  const stageRef = useRef<HTMLDivElement>(null)
  const gridRef = useRef<HTMLDivElement>(null)
  const worldRef = useRef<HTMLDivElement>(null)
  const localUploadRef = useRef<HTMLInputElement>(null)
  const uploadPosRef = useRef<{ x: number; y: number } | null>(null)
  const liveCamRef = useRef<WorkflowCamera>(cam)
  const camCommitTimerRef = useRef<number | null>(null)
  const interactTimerRef = useRef<number | null>(null)
  const wheelRafRef = useRef<number>(0)
  const pendingWheelCamRef = useRef<WorkflowCamera | null>(null)
  const cancelGlideRef = useRef<(() => WorkflowCamera) | null>(null)
  const activeGlideKindRef = useRef<CameraRequest['kind'] | null>(null)
  const prevCamBeforeFitRef = useRef<WorkflowCamera | null>(null)
  const [stageSize, setStageSize] = useState<{ w: number; h: number }>({
    w: typeof window !== 'undefined' ? window.innerWidth : 1440,
    h: typeof window !== 'undefined' ? window.innerHeight : 900,
  })
  const [panning, setPanning] = useState(false)
  const [spaceHeld, setSpaceHeld] = useState(false)
  const [draggingIds, setDraggingIds] = useState<string[]>(EMPTY_IDS)
  const [detachingNodeIds, setDetachingNodeIds] = useState<string[]>(EMPTY_IDS)
  const [detachingGhostRects, setDetachingGhostRects] = useState<
    Record<string, { x: number; y: number; w: number; h: number; count: number }> | null
  >(null)
  const [dropTargetGroupId, setDropTargetGroupId] = useState<string | null>(null)
  const [marquee, setMarquee] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null)
  const [draftWire, setDraftWire] = useState<DraftWireState | null>(null)
  const draftWireRef = useRef<DraftWireState | null>(null)
  const activeDragCleanupRef = useRef<(() => void) | null>(null)
  const activeWireCleanupRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    return () => {
      activeDragCleanupRef.current?.()
      activeDragCleanupRef.current = null
      activeWireCleanupRef.current?.()
      activeWireCleanupRef.current = null
    }
  }, [])

  const setDraftWireSync = useCallback((next: DraftWireState | null) => {
    draftWireRef.current = next
    setDraftWire(next)
  }, [])

  const markStageInteracting = useCallback((active: boolean, autoClearMs?: number) => {
    if (interactTimerRef.current != null) {
      window.clearTimeout(interactTimerRef.current)
      interactTimerRef.current = null
    }
    const el = stageRef.current
    if (!el) return
    if (active) {
      el.classList.add('is-interacting')
      if (autoClearMs && autoClearMs > 0) {
        interactTimerRef.current = window.setTimeout(() => {
          interactTimerRef.current = null
          stageRef.current?.classList.remove('is-interacting')
        }, autoClearMs)
      }
    } else {
      el.classList.remove('is-interacting')
    }
  }, [])

  const applyCameraDirect = useCallback((next: WorkflowCamera) => {
    liveCamRef.current = next
    if (worldRef.current) {
      worldRef.current.style.transform = `translate3d(${next.x}px, ${next.y}px, 0) scale(${next.scale})`
    }
    const nextLod = computeZoomLod(next.scale)
    if (stageRef.current && stageRef.current.dataset.lod !== nextLod) {
      stageRef.current.dataset.lod = nextLod
    }
    // 点阵背景落在独立兄弟层 .fc-stage-grid，不污染 .fc-stage / .fc-world 样式继承
    applyStageGridVars(gridRef.current, next)
    // scale 未变（纯平移）时内部 O(1) 短路，零 CSS 变量写入与零节点 DOM 扫描
    applyStageHeadVars(stageRef.current, worldRef.current, next.scale)
    emitLiveCam(next)
  }, [])

  /** 滚轮缩放期间仅直驱 DOM transform，120ms 防抖后再同步 store（消除逐像素整树重渲染与同步回流） */
  const scheduleCamCommit = useCallback(
    (delayMs = 120) => {
      if (camCommitTimerRef.current != null) {
        window.clearTimeout(camCommitTimerRef.current)
      }
      camCommitTimerRef.current = window.setTimeout(() => {
        camCommitTimerRef.current = null
        setCam(liveCamRef.current, false)
      }, delayMs)
    },
    [setCam],
  )

  const flushCamCommit = useCallback(() => {
    if (camCommitTimerRef.current != null) {
      window.clearTimeout(camCommitTimerRef.current)
      camCommitTimerRef.current = null
    }
    setCam(liveCamRef.current, false)
  }, [setCam])

  /** 零跳变中断进行中的 rAF 运镜：立即停在当前真实视觉帧并同步回 store */
  const cancelActiveGlide = useCallback(() => {
    if (camCommitTimerRef.current != null) {
      window.clearTimeout(camCommitTimerRef.current)
      camCommitTimerRef.current = null
    }
    if (!cancelGlideRef.current) return
    const snapped = cancelGlideRef.current()
    cancelGlideRef.current = null
    activeGlideKindRef.current = null
    liveCamRef.current = snapped
    setCam(snapped, false)
  }, [setCam])

  useEffect(() => {
    const el = stageRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect
      if (r && r.width > 0 && r.height > 0) {
        setStageSize({ w: Math.round(r.width), h: Math.round(r.height) })
      }
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    return () => {
      if (camCommitTimerRef.current != null) {
        window.clearTimeout(camCommitTimerRef.current)
        camCommitTimerRef.current = null
      }
      if (interactTimerRef.current != null) {
        window.clearTimeout(interactTimerRef.current)
        interactTimerRef.current = null
      }
      if (wheelRafRef.current) {
        window.cancelAnimationFrame(wheelRafRef.current)
        wheelRafRef.current = 0
      }
    }
  }, [])

  const nodeIdsKey = useMemo(() => nodes.map((n) => n.id).join(','), [nodes])
  const nodeWidthKey = useMemo(() => nodes.map((n) => `${n.id}:${n.w || 0}`).join(','), [nodes])

  // 非运镜态同步 store 相机到真实 DOM、语义缩放 LOD 与暗房点阵台面
  useEffect(() => {
    if (!cancelGlideRef.current) {
      liveCamRef.current = cam
      const nextLod = computeZoomLod(cam.scale)
      if (stageRef.current && stageRef.current.dataset.lod !== nextLod) {
        stageRef.current.dataset.lod = nextLod
      }
      applyStageGridVars(gridRef.current, cam)
      applyStageHeadVars(stageRef.current, worldRef.current, cam.scale)
    }
  }, [cam])

  // 仅在节点新增/删除/调整宽度或缩放变化时同步外顶栏阈值（拖拽节点 x/y 零扫描）
  useLayoutEffect(() => {
    applyStageHeadVars(stageRef.current, worldRef.current, liveCamRef.current.scale, true)
  }, [cam.scale, nodeWidthKey])

  useEffect(() => {
    return () => {
      if (cancelGlideRef.current) {
        cancelGlideRef.current()
        cancelGlideRef.current = null
      }
    }
  }, [])

  // 同步节点稳定短句柄 #1/#2（仅监听节点 ID 集合变化，拖拽坐标移动不重复触发）
  useEffect(() => {
    if (graphLoadedForProjectId == null || graphLoadedForProjectId !== activeProjectId) return
    ensureStickyHandles(useCanvasGraphStore.getState().nodes.map((n) => n.id))
  }, [nodeIdsKey, graphLoadedForProjectId, activeProjectId, ensureStickyHandles])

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

  // 隐藏已折叠分组的成员节点与标注
  const hiddenByCollapse = new Set<string>()
  for (const g of groups) {
    if (collapsedGroups[g.id]) {
      for (const id of getGroupMemberIds(g)) hiddenByCollapse.add(id)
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
    markCameraRequestConsumed(cameraRequestSeq)

    // 被动底边跟滚绝不抢占正在飞行的主运镜（如首屏锁顶 focus_group），避免中途打断重启
    if (
      cameraRequest.kind === 'follow_group_bottom' &&
      cancelGlideRef.current &&
      activeGlideKindRef.current !== 'follow_group_bottom'
    ) {
      return
    }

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
      activeGlideKindRef.current = null
    }

    const launchGlide = (
      targetCam: WorkflowCamera,
      insets: ReturnType<typeof getSafeViewportInsets>,
      opts?: { instant?: boolean; gentle?: boolean; pulse?: { kind: 'group' | 'node'; ids: string[] } },
    ) => {
      activeGlideKindRef.current = cameraRequest.kind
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
          activeGlideKindRef.current = null
          liveCamRef.current = finalCam
          setCam(finalCam, false)
        },
      })
      if (opts?.pulse && opts.pulse.ids.length > 0) {
        s.triggerFramedPulse(opts.pulse.kind, opts.pulse.ids)
      }
    }

    const computeFitAllCam = () => {
      const box = measureSceneWorldBox(
        s.nodes,
        s.groups,
        s.annotations,
        s.expandedIds,
        s.collapsedGroups,
      )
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

    if (cameraRequest.kind === 'focus_world_box' && cameraRequest.box) {
      const box = cameraRequest.box
      if (
        !Number.isFinite(box.minX) ||
        !Number.isFinite(box.minY) ||
        !Number.isFinite(box.maxX) ||
        !Number.isFinite(box.maxY)
      ) {
        return
      }
      const insets = getSafeViewportInsets(ui, 'group')
      if (cameraRequest.restrained && isBoxInSafeViewport(box, startCam, vw, vh, insets)) {
        return
      }
      const target = computeBoardSmartCamera(box, vw, vh, insets, {
        maxScale: 1.24,
        widthFillRatio: 0.88,
        fitThreshold: 0.86,
      })
      if (!isCameraNear(startCam, target)) {
        prevCamBeforeFitRef.current = { ...startCam }
      }
      launchGlide(target, insets, { gentle: cameraRequest.gentle ?? true })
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

    if (cameraRequest.kind === 'follow_group_bottom' && cameraRequest.groupId) {
      const group = s.groups.find((g) => g.id === cameraRequest.groupId)
      if (!group) return
      const box = measureGroupWorldBox(group, s.nodes, s.expandedIds, s.annotations)
      if (!box) return
      const insets = getSafeViewportInsets(ui, 'group')
      const target = computeFollowBottomCamera(box, startCam, vh, insets)
      if (!target) return
      launchGlide(target, insets, { gentle: false })
      return
    }

    if (cameraRequest.kind === 'focus_group' && cameraRequest.groupId) {
      const group = s.groups.find((g) => g.id === cameraRequest.groupId)
      if (!group) return
      const box = measureGroupWorldBox(group, s.nodes, s.expandedIds, s.annotations)
      if (!box) return
      const insets = getSafeViewportInsets(ui, 'group')
      if (cameraRequest.restrained && isBoxInSafeViewport(box, startCam, vw, vh, insets)) {
        s.triggerFramedPulse('group', [group.id])
        return
      }
      const target = computeBoardSmartCamera(box, vw, vh, insets, {
        maxScale: 1.28,
        widthFillRatio: 0.92,
        fitThreshold: 0.72,
        fitMode: cameraRequest.fitMode ?? 'smart',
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
      // （例外：单张文本卡若当前缩放太远 < 0.78 看不清字，仍柔和拉近到舒适阅读比例）
      const singleTextTooSmall = isSingle && targets[0].kind === 'DOCUMENT' && startCam.scale < 0.78
      if (cameraRequest.restrained && !singleTextTooSmall && isBoxInSafeViewport(box, startCam, vw, vh, insets)) {
        s.triggerFramedPulse('node', targets.map((t) => t.id))
        return
      }

      const isSingleExpanded = isSingle && s.expandedIds.includes(targets[0].id)
      const target = isSingleExpanded
        ? computeExpandedNodeCamera(box, vw, vh, insets, isProcessTool(targets[0].toolId), {
            maxScale: 3.0,
            fillRatio: 0.95,
          })
        : isSingle
          ? computeFittedCamera(box, vw, vh, insets, {
              maxScale: 1.8,
              fillRatio: 0.84,
            })
          : computeBoardSmartCamera(box, vw, vh, insets, {
              maxScale: 1.35,
              widthFillRatio: 0.86,
              fitThreshold: 0.72,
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
      // Ctrl/Cmd + 滚轮全部归还浏览器原生缩放，避免与画布滚轮缩放混淆或锁死外围 UI 缩放
      if (e.ctrlKey || e.metaKey) return
      if (
        (e.target as HTMLElement)?.closest(
          '.fc-params-drawer, .fc-side-drawer, .fc-transcript-drawer, .fc-text-card, .fc-focus-stage, .fc-spatial-modal, .fc-hero-stage, .fc-timeline-drawer',
        )
      ) {
        return
      }
      e.preventDefault()
      markUserCameraInteraction()
      cancelActiveGlide()
      const rect = el.getBoundingClientRect()
      const cur = liveCamRef.current
      if (Math.abs(e.deltaY) >= 1) {
        const clampedDy = Math.max(-140, Math.min(140, e.deltaY))
        const factor = Math.exp(-clampedDy * 0.0018)
        const base = pendingWheelCamRef.current || cur
        const nextScale = clampCamScale(base.scale * factor)
        const mx = e.clientX - rect.left
        const my = e.clientY - rect.top
        pendingWheelCamRef.current = computeZoomAroundPoint(base, nextScale, mx, my)
        markStageInteracting(true, 150)
        if (!wheelRafRef.current) {
          wheelRafRef.current = window.requestAnimationFrame(() => {
            wheelRafRef.current = 0
            const pending = pendingWheelCamRef.current
            pendingWheelCamRef.current = null
            if (pending) applyCameraDirect(pending)
          })
        }
        scheduleCamCommit(120)
      }
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [scheduleCamCommit, cancelActiveGlide, applyCameraDirect, markStageInteracting])

  const collapseAllPanels = () => {
    const cur = useCanvasGraphStore.getState()
    if (cur.expandedIds.length > 0) cur.setExpandedIds([])
    for (const [nid, isOpen] of Object.entries(cur.inputPanelOpen)) {
      if (isOpen) cur.setInputPanelOpen(nid, false)
    }
  }

  // 舞台空白处鼠标按下：支持「平移模式(默认)/框选模式」、Shift 框选、Space/中键平移
  const handleStageMouseDown = (e: React.MouseEvent) => {
    setContextMenu(null)
    setAddNodeMenu(null)
    setSaveSkillPop(null)
    setSelectedAnnotationId(null)
    if (e.button !== 0 && e.button !== 1) return

    const wantMarquee = e.button === 0 && !spaceHeld && (e.shiftKey || canvasPointerMode === 'select')
    if (!wantMarquee && e.button === 0 && !spaceHeld) {
      const pt = screenToCanvas(e.clientX, e.clientY)
      const st = useCanvasGraphStore.getState()
      const borderHit = 22 / Math.max(0.25, liveCamRef.current.scale)
      let hitBorderGrp: { id: string; memberIds: string[]; area: number } | null = null
      for (const g of st.groups) {
        if (st.collapsedGroups[g.id]) continue
        const mIds = getGroupMemberIds(g)
        const box = computeGroupFrameRect(mIds, st.nodes, st.expandedIds, st.annotations)
        if (!box) continue
        const inside = pt.x >= box.x && pt.x <= box.x + box.w && pt.y >= box.y && pt.y <= box.y + box.h
        if (!inside) continue
        const nearEdge =
          pt.x - box.x <= borderHit ||
          box.x + box.w - pt.x <= borderHit ||
          pt.y - box.y <= borderHit ||
          box.y + box.h - pt.y <= borderHit
        if (!nearEdge) continue
        const area = box.w * box.h
        if (!hitBorderGrp || area < hitBorderGrp.area) {
          hitBorderGrp = { id: g.id, memberIds: mIds, area }
        }
      }
      if (hitBorderGrp) {
        e.preventDefault()
        startDragGroup(hitBorderGrp.id, hitBorderGrp.memberIds, e)
        return
      }
    }
    if (wantMarquee) {
      e.preventDefault()
      activeDragCleanupRef.current?.()
      activeDragCleanupRef.current = null
      const startX = e.clientX
      const startY = e.clientY
      let finished = false
      setMarquee({ x1: startX, y1: startY, x2: startX, y2: startY })
      const onMove = (ev: MouseEvent) => {
        if (finished) return
        setMarquee({ x1: startX, y1: startY, x2: ev.clientX, y2: ev.clientY })
      }
      const detachListeners = () => {
        window.removeEventListener('mousemove', onMove)
        window.removeEventListener('mouseup', onUp)
        window.removeEventListener('blur', onBlur)
      }
      const onBlur = () => {
        if (finished) return
        finished = true
        detachListeners()
        if (activeDragCleanupRef.current === abortCleanup) {
          activeDragCleanupRef.current = null
        }
        setMarquee(null)
      }
      const onUp = (ev: MouseEvent) => {
        if (finished) return
        finished = true
        detachListeners()
        if (activeDragCleanupRef.current === abortCleanup) {
          activeDragCleanupRef.current = null
        }
        const dist = Math.hypot(ev.clientX - startX, ev.clientY - startY)
        if (dist < 4) {
          setSelectedIds([])
          collapseAllPanels()
          setMarquee(null)
          return
        }
        const p1 = screenToCanvas(Math.min(startX, ev.clientX), Math.min(startY, ev.clientY))
        const p2 = screenToCanvas(Math.max(startX, ev.clientX), Math.max(startY, ev.clientY))
        const st = useCanvasGraphStore.getState()
        const hitNodes = st.nodes
          .filter((n) => {
            const b = estimateNodeBox(n, st.expandedIds.includes(n.id))
            return n.x + b.w >= p1.x && n.x <= p2.x && n.y + b.h >= p1.y && n.y <= p2.y
          })
          .map((n) => n.id)
        const hitAnns = st.annotations
          .filter((a) => {
            const ab = measureAnnotationWorldBox(a, true)
            return ab.maxX >= p1.x && ab.minX <= p2.x && ab.maxY >= p1.y && ab.minY <= p2.y
          })
          .map((a) => a.id)
        setSelectedIds([...hitNodes, ...hitAnns])
        setMarquee(null)
      }
      const abortCleanup = () => {
        if (finished) return
        finished = true
        detachListeners()
      }
      activeDragCleanupRef.current = abortCleanup
      window.addEventListener('mousemove', onMove)
      window.addEventListener('mouseup', onUp)
      window.addEventListener('blur', onBlur)
      return
    }

    e.preventDefault()
    activeDragCleanupRef.current?.()
    activeDragCleanupRef.current = null
    setSelectedIds([])
    cancelActiveGlide()
    setPanning(true)
    markStageInteracting(true)
    const startX = e.clientX
    const startY = e.clientY
    const origCam = { ...liveCamRef.current }
    let finished = false
    let panRafId = 0
    let latestPanCam: WorkflowCamera | null = null
    const flushPan = () => {
      panRafId = 0
      if (latestPanCam) {
        const next = latestPanCam
        latestPanCam = null
        applyCameraDirect(next)
      }
    }
    const onMove = (ev: MouseEvent) => {
      if (finished) return
      if (Math.hypot(ev.clientX - startX, ev.clientY - startY) > 4) {
        markUserCameraInteraction()
      }
      latestPanCam = {
        ...origCam,
        x: origCam.x + (ev.clientX - startX),
        y: origCam.y + (ev.clientY - startY),
      }
      if (!panRafId) panRafId = window.requestAnimationFrame(flushPan)
    }
    const detachListeners = () => {
      if (panRafId) {
        window.cancelAnimationFrame(panRafId)
        panRafId = 0
      }
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      window.removeEventListener('blur', onBlur)
    }
    const onBlur = () => {
      if (finished) return
      finished = true
      flushPan()
      detachListeners()
      if (activeDragCleanupRef.current === abortCleanup) {
        activeDragCleanupRef.current = null
      }
      markStageInteracting(false)
      flushCamCommit()
      setPanning(false)
    }
    const onUp = (ev: MouseEvent) => {
      if (finished) return
      finished = true
      flushPan()
      detachListeners()
      if (activeDragCleanupRef.current === abortCleanup) {
        activeDragCleanupRef.current = null
      }
      const dist = Math.hypot(ev.clientX - startX, ev.clientY - startY)
      if (dist < 4) {
        collapseAllPanels()
      }
      markStageInteracting(false)
      flushCamCommit()
      setPanning(false)
    }
    const abortCleanup = () => {
      if (finished) return
      finished = true
      detachListeners()
      markStageInteracting(false)
    }
    activeDragCleanupRef.current = abortCleanup
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    window.addEventListener('blur', onBlur)
  }

  // 拖拽节点（支持多选整批移动、拖出展板自动脱离 >28px、拖入另一展板自动归入，120fps 跳过中间落盘，松手单帧 Undo + 单次持久化）
  const startDragNode = (nodeId: string, e: React.MouseEvent) => {
    if (e.button !== 0) return
    activeDragCleanupRef.current?.()
    activeDragCleanupRef.current = null
    cancelActiveGlide()
    setContextMenu(null)
    setAddNodeMenu(null)
    setHoveredNodeId(null)
    const st = useCanvasGraphStore.getState()
    const DETACH_THRESHOLD = 28
    const movingIds = st.selectedIds.includes(nodeId) ? st.selectedIds : [nodeId]
    const origins = new Map<string, { x: number; y: number; halfW: number; halfH: number }>()
    for (const n of st.nodes) {
      if (!movingIds.includes(n.id)) continue
      const est = estimateNodeBox(n, st.expandedIds.includes(n.id))
      const el = typeof document !== 'undefined' ? document.getElementById(`fcnode_${n.id}`) : null
      const cardW = el && el.offsetWidth > 0 ? el.offsetWidth : est.w
      const cardH = el && el.offsetHeight > 0 ? el.offsetHeight : est.h
      origins.set(n.id, { x: n.x, y: n.y, halfW: cardW / 2, halfH: cardH / 2 })
    }

    // 记录所有未折叠分组的起拖初始世界矩形（冻结快照：拖动组内单个子节点时底框绝对不动！）
    const origGroupRects = new Map<string, { x: number; y: number; w: number; h: number; count: number }>()
    const origGroupByNodeId = new Map<string, string>()
    for (const g of st.groups) {
      if (st.collapsedGroups[g.id]) continue
      const mIds = getGroupMemberIds(g)
      const rect = computeGroupFrameRect(mIds, st.nodes, st.expandedIds, st.annotations)
      if (rect) {
        origGroupRects.set(g.id, { x: rect.x, y: rect.y, w: rect.w, h: rect.h, count: rect.count })
      }
      for (const mid of mIds) {
        if (origins.has(mid)) origGroupByNodeId.set(mid, g.id)
      }
    }

    const isInsideRect = (
      cx: number,
      cy: number,
      r: { x: number; y: number; w: number; h: number },
    ) => cx >= r.x && cx <= r.x + r.w && cy >= r.y && cy <= r.y + r.h

    const isOutsideWithMargin = (
      cx: number,
      cy: number,
      r: { x: number; y: number; w: number; h: number },
      margin: number,
    ) =>
      cx < r.x - margin ||
      cx > r.x + r.w + margin ||
      cy < r.y - margin ||
      cy > r.y + r.h + margin

    const findTargetGroup = (cx: number, cy: number, excludeGroupId?: string): string | null => {
      let bestId: string | null = null
      let bestArea = Infinity
      for (const [gid, r] of origGroupRects.entries()) {
        if (gid === excludeGroupId) continue
        if (isInsideRect(cx, cy, r)) {
          const area = r.w * r.h
          if (area < bestArea) {
            bestArea = area
            bestId = gid
          }
        }
      }
      return bestId
    }

    const evaluateMembership = (dx: number, dy: number) => {
      const nextDetaching: string[] = []
      const targetByNode = new Map<string, string>()
      for (const [id, orig] of origins.entries()) {
        const cx = orig.x + dx + orig.halfW
        const cy = orig.y + dy + orig.halfH
        const origGid = origGroupByNodeId.get(id)
        const origRect = origGid ? origGroupRects.get(origGid) : undefined
        // 仅当节点原本散落或已离开原属展板范围时，才允许吸附进另一展板（防止重叠展板内微调被邻居误吸）
        if (origGid && origRect && isInsideRect(cx, cy, origRect)) {
          continue
        }
        const targetGid = findTargetGroup(cx, cy, origGid)
        if (targetGid) {
          targetByNode.set(id, targetGid)
          if (origGid) nextDetaching.push(id)
          continue
        }
        if (origGid && origRect && isOutsideWithMargin(cx, cy, origRect, DETACH_THRESHOLD)) {
          nextDetaching.push(id)
        }
      }
      const primaryTarget = targetByNode.get(nodeId) ?? (targetByNode.values().next().value || null)
      return { nextDetaching, targetByNode, primaryTarget }
    }

    const startX = e.clientX
    const startY = e.clientY
    let pushed = false
    let finished = false
    let lastDx = 0
    let lastDy = 0
    let prevDetachingKey = ''
    let prevDropTarget: string | null = null
    let ghostSnapshotCommitted = false
    let dragRafId = 0
    let pendingClientX = startX
    let pendingClientY = startY

    const flushDragFrame = () => {
      dragRafId = 0
      if (finished) return
      const scale = Math.max(0.15, liveCamRef.current.scale)
      const dx = (pendingClientX - startX) / scale
      const dy = (pendingClientY - startY) / scale
      if (!pushed && (Math.abs(dx) > 2 || Math.abs(dy) > 2)) {
        pushed = true
        setDraggingIds(movingIds)
        useCanvasGraphStore.getState().pushUndo()
        if (!ghostSnapshotCommitted && origGroupRects.size > 0) {
          ghostSnapshotCommitted = true
          setDetachingGhostRects(Object.fromEntries(origGroupRects.entries()))
        }
      }
      if (!pushed) return
      lastDx = dx
      lastDy = dy
      const updates: Array<{ id: string; x: number; y: number }> = []
      for (const [id, orig] of origins.entries()) {
        updates.push({ id, x: orig.x + dx, y: orig.y + dy })
      }
      moveNodes(updates, false, true)
      emitNodeMotion()

      const { nextDetaching, primaryTarget } = evaluateMembership(dx, dy)
      const nextKey = nextDetaching.join(',')
      if (nextKey !== prevDetachingKey) {
        prevDetachingKey = nextKey
        setDetachingNodeIds(nextDetaching)
      }
      if (primaryTarget !== prevDropTarget) {
        prevDropTarget = primaryTarget
        setDropTargetGroupId(primaryTarget)
      }
    }

    const onMove = (ev: MouseEvent) => {
      if (finished) return
      pendingClientX = ev.clientX
      pendingClientY = ev.clientY
      if (!dragRafId) dragRafId = window.requestAnimationFrame(flushDragFrame)
    }

    const detachListeners = () => {
      if (dragRafId) {
        window.cancelAnimationFrame(dragRafId)
        dragRafId = 0
      }
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      window.removeEventListener('blur', onUp)
    }

    const onUp = () => {
      if (finished) return
      if (dragRafId) {
        window.cancelAnimationFrame(dragRafId)
        dragRafId = 0
        flushDragFrame()
      }
      finished = true
      detachListeners()
      if (activeDragCleanupRef.current === abortCleanup) {
        activeDragCleanupRef.current = null
      }
      setDraggingIds((prev) => (prev.length ? EMPTY_IDS : prev))
      setDetachingNodeIds((prev) => (prev.length ? EMPTY_IDS : prev))
      setDetachingGhostRects(null)
      setDropTargetGroupId(null)
      if (pushed) {
        const { nextDetaching, targetByNode } = evaluateMembership(lastDx, lastDy)
        const detachedSet = new Set(nextDetaching)
        const storeNow = useCanvasGraphStore.getState()
        for (const id of origins.keys()) {
          const targetGid = targetByNode.get(id)
          if (targetGid) {
            storeNow.moveNodeToGroup(id, targetGid, { skipUndo: true })
          } else if (detachedSet.has(id)) {
            const origGid = origGroupByNodeId.get(id)
            storeNow.removeNodeFromGroup(id, origGid, { skipUndo: true })
          }
        }
        void useCanvasGraphStore.getState().persistGraph()
      }
    }

    const abortCleanup = () => {
      if (finished) return
      finished = true
      detachListeners()
    }

    activeDragCleanupRef.current = abortCleanup
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    window.addEventListener('blur', onUp)
  }

  // 拖拽整组（同步带动 memberIds 中全部节点、自由文本与分割线 120fps 随动，松手后单帧 Undo + 单次持久化）
  const startDragGroup = useCallback(
    (groupId: string, memberIds: string[], e: React.MouseEvent) => {
      if (e.button !== 0) return
      activeDragCleanupRef.current?.()
      activeDragCleanupRef.current = null
      cancelActiveGlide()
      setContextMenu(null)
      setAddNodeMenu(null)
      const st = useCanvasGraphStore.getState()
      const grp = st.groups.find((g) => g.id === groupId)
      const allIds = grp ? getGroupMemberIds(grp) : memberIds
      const idSet = new Set(allIds)
      const origins = new Map(
        st.nodes.filter((n) => idSet.has(n.id)).map((n) => [n.id, { x: n.x, y: n.y }]),
      )
      const annOrigins = new Map(
        st.annotations.filter((a) => idSet.has(a.id)).map((a) => [a.id, { x: a.x, y: a.y }]),
      )
      const startX = e.clientX
      const startY = e.clientY
      let pushed = false
      let finished = false
      const onMove = (ev: MouseEvent) => {
        if (finished) return
        if (!pushed && Math.hypot(ev.clientX - startX, ev.clientY - startY) <= 4) return
        const scale = Math.max(0.15, liveCamRef.current.scale)
        const dx = (ev.clientX - startX) / scale
        const dy = (ev.clientY - startY) / scale
        const curStore = useCanvasGraphStore.getState()
        if (!pushed) {
          pushed = true
          setDraggingIds(allIds)
          curStore.pushUndo()
        }
        const updates: Array<{ id: string; x: number; y: number }> = []
        for (const [id, orig] of origins.entries()) {
          updates.push({ id, x: orig.x + dx, y: orig.y + dy })
        }
        curStore.moveNodes(updates, false, true)
        if (annOrigins.size > 0) {
          const annUpdates: Array<{ id: string; x: number; y: number }> = []
          for (const [id, orig] of annOrigins.entries()) {
            annUpdates.push({ id, x: orig.x + dx, y: orig.y + dy })
          }
          curStore.moveAnnotations(annUpdates, false, true)
        }
      }
      const detachListeners = () => {
        window.removeEventListener('mousemove', onMove)
        window.removeEventListener('mouseup', onUp)
        window.removeEventListener('blur', onUp)
      }
      const onUp = () => {
        if (finished) return
        finished = true
        detachListeners()
        if (activeDragCleanupRef.current === abortCleanup) {
          activeDragCleanupRef.current = null
        }
        setDraggingIds((prev) => (prev.length ? EMPTY_IDS : prev))
        if (pushed) {
          void useCanvasGraphStore.getState().persistGraph()
        }
      }
      const abortCleanup = () => {
        if (finished) return
        finished = true
        detachListeners()
      }
      activeDragCleanupRef.current = abortCleanup
      window.addEventListener('mousemove', onMove)
      window.addEventListener('mouseup', onUp)
      window.addEventListener('blur', onUp)
    },
    [cancelActiveGlide, setContextMenu, setAddNodeMenu],
  )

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
            snappedTarget = { nodeId: candId, slotKey: hitSlotPort?.dataset?.slot || undefined }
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

  const resolveDroppedMediaKind = (f: File): ModalityKind | null => {
    if (f.type.startsWith('video/') || /\.(mp4|mov|webm|mkv|m4v)$/i.test(f.name)) return 'VIDEO'
    if (f.type.startsWith('audio/') || /\.(mp3|wav|m4a|aac|ogg|flac|opus)$/i.test(f.name)) return 'AUDIO'
    if (f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|avif|svg)$/i.test(f.name)) return 'IMAGE'
    return null
  }

  // 从正式素材抽屉或桌面文件拖放上画布：
  // - .txt/.md → 0ms 本地直建一等公民 TEXT 宣纸节点
  // - 图像/视频/音频 → 走 uploadEphemeralBlob 画布临时工作区（不污染 Vault、0 自动 VLM）
  // - .docx/.pdf 等暂不支持直解的二进制文档 → 明确提示，严禁误建假图片节点
  const handleStageDrop = async (e: React.DragEvent) => {
    e.preventDefault()
    const pos = screenToCanvas(e.clientX, e.clientY)
    const libAssetIdRaw = e.dataTransfer.getData('application/x-flow-library-asset')
    if (libAssetIdRaw) {
      const asset = usePersonalizationStore
        .getState()
        .personalAssets.find((a) => a.id === Number(libAssetIdRaw))
      if (asset) addSourceFromLibraryAsset(asset, { x: Math.round(pos.x - 180), y: Math.round(pos.y - 100) })
      return
    }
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
      const kind = resolveDroppedMediaKind(f)
      if (!kind) {
        showToast(`暂不支持直接拖入「${f.name}」，请拖入 .txt/.md 或复制正文后按 Ctrl+V`)
        continue
      }
      const up = await uploadEphemeralBlob(f, f.name)
      if (!up) continue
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
      const kind = resolveDroppedMediaKind(f)
      if (!kind) {
        showToast(`暂不支持直接上传「${f.name}」，请上传图片/音视频/.txt/.md 或直接 Ctrl+V 粘贴正文`)
        continue
      }
      const up = await uploadEphemeralBlob(f, f.name)
      if (!up) continue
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
  const quickShowInspiration = async () => {
    const excludeUrls = new Set(useCanvasGraphStore.getState().nodes.map((n) => n.outputUrl || ''))
    const hits = await searchPlatformGalleryAsync({ count: 4, excludeUrls })
    const draftItems = hits.map((h, i) => galleryHitToDraftNode(h, i))
    createDraftBoardOnCanvas({
      groupLabel: '画廊灵感',
      hint: 'inspiration',
      draftItems,
    })
  }

  const [groupRenamingId, setGroupRenamingId] = useState<string | null>(null)
  const [groupLabelDraft, setGroupLabelDraft] = useState('')
  const ctxNode = contextMenu?.nodeId ? nodes.find((n) => n.id === contextMenu.nodeId) : null
  const ctxGroup = contextMenu?.groupId ? groups.find((g) => g.id === contextMenu.groupId) : null
  const wireAnchorNode = draftWire ? nodes.find((n) => n.id === draftWire.anchorNodeId) : null
  const addMenuFromNode = addNodeMenu?.fromNodeId
    ? nodes.find((n) => n.id === addNodeMenu.fromNodeId)
    : null
  const draggingSet = useMemo(() => new Set(draggingIds), [draggingIds])

  // 视口裁剪（0.45 倍视口外扩 overscan）：>6 个节点即激活离屏裁剪，提前释放屏外图片光栅化与视频解码压力
  const inViewportIds = useMemo(() => {
    if (nodes.length <= 6) return null
    const vw = stageSize.w
    const vh = stageSize.h
    const padX = Math.round(vw * 0.45)
    const padY = Math.round(vh * 0.45)
    return getVisibleNodeIdsInViewport(
      nodes,
      expandedIds,
      { x: cam.x + padX, y: cam.y + padY, scale: cam.scale },
      vw + padX * 2,
      vh + padY * 2,
    )
  }, [nodes, expandedIds, cam, stageSize.w, stageSize.h])

  const startDragNodeRef = useRef(startDragNode)
  startDragNodeRef.current = startDragNode
  const startWireFromNodeRef = useRef(startWireFromNode)
  startWireFromNodeRef.current = startWireFromNode
  const startWireFromInPortRef = useRef(startWireFromInPort)
  startWireFromInPortRef.current = startWireFromInPort
  const finishWireToNodeRef = useRef(finishWireToNode)
  finishWireToNodeRef.current = finishWireToNode
  const finishWireToSourceRef = useRef(finishWireToSource)
  finishWireToSourceRef.current = finishWireToSource

  const handleStartDragNode = useCallback(
    (nodeId: string, e: React.MouseEvent) => startDragNodeRef.current(nodeId, e),
    [],
  )
  const handleStartWireFromNode = useCallback(
    (fromNodeId: string, e: React.MouseEvent) => startWireFromNodeRef.current(fromNodeId, e),
    [],
  )
  const handleStartWireFromInPort = useCallback(
    (toNodeId: string, slotKey: string | undefined, e: React.MouseEvent) =>
      startWireFromInPortRef.current(toNodeId, slotKey, e),
    [],
  )
  const handleFinishWireToNode = useCallback(
    (toNodeId: string, slotKey?: string) => finishWireToNodeRef.current(toNodeId, slotKey),
    [],
  )
  const handleFinishWireToSource = useCallback(
    (fromNodeId: string) => finishWireToSourceRef.current(fromNodeId),
    [],
  )
  const handleGroupContextMenu = useCallback(
    (groupId: string, ev: React.MouseEvent) => {
      const pt = screenToCanvas(ev.clientX, ev.clientY)
      setAddNodeMenu(null)
      setContextMenu({ x: ev.clientX, y: ev.clientY, canvasX: pt.x, canvasY: pt.y, groupId })
    },
    [screenToCanvas, setAddNodeMenu, setContextMenu],
  )

  const handleNodeContextMenu = useCallback(
    (id: string, ev: React.MouseEvent) => {
      const pt = screenToCanvas(ev.clientX, ev.clientY)
      setContextMenu({ x: ev.clientX, y: ev.clientY, canvasX: pt.x, canvasY: pt.y, nodeId: id })
    },
    [screenToCanvas, setContextMenu],
  )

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
            '.fc-node, .fc-ann, .fc-group-bar, .fc-group-collapsed, .fc-empty-guide, .fc-ctx-menu, .fc-edge-hit, button, input, textarea, select',
          )
        ) {
          return
        }
        e.preventDefault()
        const st = useCanvasGraphStore.getState()
        const pt = screenToCanvas(e.clientX, e.clientY)

        // 双击画布背景：收起所有节点的展开栏（含处理节点的左工具栏与右属性栏）及接入展开态
        const hadExpanded =
          st.expandedIds.length > 0 || Object.values(st.inputPanelOpen).some(Boolean)
        if (st.expandedIds.length > 0) st.setExpandedIds([])
        for (const [nid, isOpen] of Object.entries(st.inputPanelOpen)) {
          if (isOpen) st.setInputPanelOpen(nid, false)
        }

        // 1. 命中分组框内部空白（重叠时优先选最小面积分组）
        let hitGroup: { id: string; memberIds: string[]; area: number } | null = null
        for (const g of st.groups) {
          if (st.collapsedGroups[g.id]) continue
          const mIds = getGroupMemberIds(g)
          const box = computeGroupFrameRect(mIds, st.nodes, [], st.annotations)
          if (box && pt.x >= box.x && pt.x <= box.x + box.w && pt.y >= box.y && pt.y <= box.y + box.h) {
            const area = box.w * box.h
            if (!hitGroup || area < hitGroup.area) {
              hitGroup = { id: g.id, memberIds: mIds, area }
            }
          }
        }
        if (hitGroup) {
          st.setSelectedIds(hitGroup.memberIds)
          const fireGroup = () =>
            useCanvasGraphStore
              .getState()
              .requestCamera({ kind: 'focus_group', groupId: hitGroup!.id, toggleReturn: true })
          if (hadExpanded) window.requestAnimationFrame(() => window.requestAnimationFrame(fireGroup))
          else fireGroup()
          return
        }

        // 2. 真正画布空白处：智能适配全画布（兼容纯标注画布；已在全画布态时再次双击返回原工作视野或 100% 锚点）
        if (st.nodes.length > 0 || st.annotations.length > 0) {
          const anchor = { x: e.clientX, y: e.clientY }
          const fireFit = () =>
            useCanvasGraphStore.getState().requestCamera({
              kind: 'fit_all',
              toggleReturn: true,
              anchorClient: anchor,
            })
          if (hadExpanded) window.requestAnimationFrame(() => window.requestAnimationFrame(fireFit))
          else fireFit()
        }
      }}
      onContextMenu={(e) => {
        e.preventDefault()
        const pt = screenToCanvas(e.clientX, e.clientY)
        const st = useCanvasGraphStore.getState()
        let hitGroup: { id: string; area: number } | null = null
        for (const g of st.groups) {
          if (st.collapsedGroups[g.id]) continue
          const mIds = getGroupMemberIds(g)
          const box = computeGroupFrameRect(mIds, st.nodes, st.expandedIds, st.annotations)
          if (box && pt.x >= box.x && pt.x <= box.x + box.w && pt.y >= box.y && pt.y <= box.y + box.h) {
            const area = box.w * box.h
            if (!hitGroup || area < hitGroup.area) {
              hitGroup = { id: g.id, area }
            }
          }
        }
        if (hitGroup) {
          setAddNodeMenu(null)
          setContextMenu({ x: e.clientX, y: e.clientY, canvasX: pt.x, canvasY: pt.y, groupId: hitGroup.id })
          return
        }
        setContextMenu(null)
        setAddNodeMenu({ x: e.clientX, y: e.clientY, canvasX: pt.x, canvasY: pt.y })
      }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => void handleStageDrop(e)}
    >
      {/* 独立点阵背景层：与 .fc-world 兄弟隔离，平移/缩放写入 --cam-* 变量绝不触发画布整树样式重算 */}
      <div ref={gridRef} className="fc-stage-grid" aria-hidden="true" />

      {/* 空画布雕塑起手（纯黑白极简零噪） */}
      {nodes.length === 0 && annotations.length === 0 && (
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
        <GroupFrameLayer
          onStartDragGroup={startDragGroup}
          onGroupContextMenu={handleGroupContextMenu}
          frozenGroupRects={detachingGhostRects}
          detachingNodeIds={detachingNodeIds}
          dropTargetGroupId={dropTargetGroupId}
        />
        <OpticalEdgeLayer draftWire={draftWire} />
        <CanvasAnnotationLayer />

        {nodes.map((node) => {
          if (hiddenByCollapse.has(node.id)) return null
          const wh = getWireHighlight(node)
          const isOffscreen = inViewportIds !== null && !inViewportIds.has(node.id)
          if (node.type === 'tool') {
            return (
              <DarkroomToolNode
                key={node.id}
                node={node}
                isDragging={draggingSet.has(node.id)}
                isOffscreen={isOffscreen}
                wireHighlight={wh}
                onStartDragNode={handleStartDragNode}
                onStartWireFromNode={handleStartWireFromNode}
                onStartWireFromInPort={handleStartWireFromInPort}
                onFinishWireToNode={handleFinishWireToNode}
                onFinishWireToSource={handleFinishWireToSource}
                onContextMenu={handleNodeContextMenu}
              />
            )
          }
          return (
            <FramelessMediaNode
              key={node.id}
              node={node}
              isDragging={draggingSet.has(node.id)}
              isOffscreen={isOffscreen}
              wireHighlight={wh}
              onStartDragNode={handleStartDragNode}
              onStartWireFromNode={handleStartWireFromNode}
              onFinishWireToSource={handleFinishWireToSource}
              onContextMenu={handleNodeContextMenu}
            />
          )
        })}
      </div>

      {/* 屏幕空间 Portal 浮层根容器：彻底脱离 .fc-world scale() 变换，确保展开面板字号恒定舒适且零碰撞面积 */}
      <div id="fc-node-overlay-root" className="fc-node-overlay-root" />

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

      {/* 添加节点二级雕塑菜单（双列紧凑布局：音频生成合并为单入口，移除剪辑台，导入与采集独立分区） */}
      <AnimatePresence>
        {addNodeMenu && (() => {
          const vw = window.innerWidth
          const vh = window.innerHeight
          const l1W = 304
          const l2W = 232
          const specW = 344
          const gap = 8

          const AUDIO_GEN_IDS = new Set(['audio.tts', 'audio.music', 'audio.sfx'])
          const rawGroups = getToolMenuGroups(addMenuFromNode?.kind ?? null)
          const menuGroups = rawGroups.filter((g) => g.modality !== 'EDIT')
          const audioGenTools = menuGroups
            .filter((g) => g.modality === 'AUDIO')
            .flatMap((g) => g.sections.flatMap((s) => s.items))
            .filter((t) => AUDIO_GEN_IDS.has(t.id))
          const estRows =
            menuGroups.length * 2 + (addMenuFromNode ? 0 : 4)
          const estMenuH = Math.min(vh - 32, 32 + estRows * 36)
          const menuLeft = Math.max(12, Math.min(addNodeMenu.x, vw - l1W - 12))
          const menuTop = Math.max(14, Math.min(addNodeMenu.y, vh - estMenuH - 14))

          const isHoveredAudioGroup = hoveredAddToolId === '__audio_generate__'
          const isHoveredCharTools = hoveredAddToolId === '__character_tools__'
          const hoveredTool =
            !isHoveredAudioGroup && !isHoveredCharTools && hoveredAddToolId
              ? findToolById(hoveredAddToolId)
              : null
          const isHoveredProc = Boolean(hoveredTool && isProcessTool(hoveredTool.id))
          const flyoutProcSubs = hoveredTool && isHoveredProc ? getProcessSubTools(hoveredTool.id) : []
          const flyoutModels = (() => {
            if (!hoveredTool || isHoveredProc || hoveredTool.tier === 'L0') return []
            const all = getModelsForTool(hoveredTool.id)
            const ready = all.filter((m) => m.backendReady)
            return ready.length > 0 ? ready : all
          })()
          const hasFlyout =
            (isHoveredAudioGroup && audioGenTools.length > 0) ||
            isHoveredCharTools ||
            flyoutModels.length > 0 ||
            flyoutProcSubs.length > 0

          const flyoutLeft =
            menuLeft + l1W + gap + l2W <= vw - 12
              ? menuLeft + l1W + gap
              : Math.max(12, menuLeft - l2W - gap)
          const flyoutCount = isHoveredAudioGroup
            ? audioGenTools.length
            : isHoveredCharTools
              ? 1
              : flyoutModels.length || flyoutProcSubs.length
          const flyoutEstH = Math.min(390, flyoutCount * 38 + 20)
          const flyoutTop = isHoveredCharTools
            ? Math.max(14, Math.min(menuTop + estMenuH - flyoutEstH - 12, vh - flyoutEstH - 14))
            : Math.max(14, Math.min(menuTop, vh - flyoutEstH - 14))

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
                  const rawItems = group.sections
                    .flatMap((s) => s.items)
                    .filter((t) => t.id !== 'edit.timeline')
                  const isAudioGroup = group.modality === 'AUDIO'
                  const visibleItems = isAudioGroup
                    ? rawItems.filter((t) => !AUDIO_GEN_IDS.has(t.id))
                    : rawItems
                  const showMergedAudioGen = isAudioGroup && audioGenTools.length > 0
                  if (!showMergedAudioGen && visibleItems.length === 0) return null

                  return (
                    <div key={group.modality}>
                      {gIdx > 0 && <div className="fc-ctx-sep" />}
                      <div className="fc-ctx-sec-label">
                        {group.modality === 'IMAGE' ? (
                          <FlatImageModIcon size={11} />
                        ) : group.modality === 'VIDEO' ? (
                          <FlatVideoModIcon size={11} />
                        ) : (
                          <FlatAudioModIcon size={11} />
                        )}
                        <span>{group.label}</span>
                      </div>

                      <div className="fc-ctx-grid">
                        {showMergedAudioGen && (
                          <button
                            type="button"
                            className={`fc-ctx-item ${isHoveredAudioGroup ? 'is-open' : ''}`}
                            onMouseEnter={() => {
                              setHoveredAddToolId('__audio_generate__')
                              setHoveredAddModelId(null)
                            }}
                            onClick={() => {
                              const defTool = audioGenTools[0]
                              setHoveredAddToolId(null)
                              setHoveredAddModelId(null)
                              setAddNodeMenu(null)
                              if (defTool) {
                                addToolNode(defTool, {
                                  sourceNodeId: addNodeMenu.fromNodeId || null,
                                  pos: { x: Math.round(addNodeMenu.canvasX), y: Math.round(addNodeMenu.canvasY) },
                                  openPanel: true,
                                })
                              }
                            }}
                          >
                            <span className="fc-ctx-left">
                              <SculptAudioIcon size={14} />
                              <span>音频生成</span>
                            </span>
                            <SculptChevronIcon size={11} dir="right" />
                          </button>
                        )}

                        {visibleItems.map((tool) => {
                          const proc = isProcessTool(tool.id)
                          const hasSub =
                            proc ||
                            (tool.tier !== 'L0' && getModelsForTool(tool.id).length > 0)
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
                    </div>
                  )
                })}

                {!addMenuFromNode && (
                  <>
                    <div className="fc-ctx-sep" />
                    <div className="fc-ctx-sec-label">
                      <span>文本与标注</span>
                    </div>
                    <div className="fc-ctx-grid">
                      <button
                        type="button"
                        className="fc-ctx-item"
                        onMouseEnter={() => {
                          setHoveredAddToolId(null)
                          setHoveredAddModelId(null)
                        }}
                        onClick={() => {
                          addTextNode({
                            title: '文档',
                            docKind: 'doc',
                            content: '',
                            pos: { x: Math.round(addNodeMenu.canvasX), y: Math.round(addNodeMenu.canvasY) },
                          })
                          setAddNodeMenu(null)
                        }}
                      >
                        <span className="fc-ctx-left">
                          <SculptTextIcon size={14} />
                          <span>文档卡</span>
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
                          addTableNode({
                            title: '表格',
                            pos: { x: Math.round(addNodeMenu.canvasX), y: Math.round(addNodeMenu.canvasY) },
                          })
                          setAddNodeMenu(null)
                        }}
                      >
                        <span className="fc-ctx-left">
                          <span className="fc-ctx-mono-ico">▦</span>
                          <span>表格卡</span>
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
                          addAnnotation(
                            {
                              kind: 'text',
                              x: Math.round(addNodeMenu.canvasX),
                              y: Math.round(addNodeMenu.canvasY),
                              w: 420,
                              text: '章节标题',
                              size: 'display',
                              bold: true,
                              tone: 'primary',
                            },
                            { select: true },
                          )
                          setAddNodeMenu(null)
                        }}
                      >
                        <span className="fc-ctx-left">
                          <span className="fc-ctx-mono-ico">Aa</span>
                          <span>自由文本</span>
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
                          addAnnotation(
                            {
                              kind: 'divider',
                              x: Math.round(addNodeMenu.canvasX),
                              y: Math.round(addNodeMenu.canvasY),
                              w: 520,
                              orientation: 'horizontal',
                              weight: 2,
                              tone: 'primary',
                            },
                            { select: true },
                          )
                          setAddNodeMenu(null)
                        }}
                      >
                        <span className="fc-ctx-left">
                          <span className="fc-ctx-mono-ico">—</span>
                          <span>分割线</span>
                        </span>
                      </button>
                    </div>

                    <div className="fc-ctx-sep" />
                    <div className="fc-ctx-sec-label">
                      <span>导入与采集</span>
                    </div>
                    <div className="fc-ctx-grid">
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
                      <button
                        type="button"
                        className={`fc-ctx-item ${isHoveredCharTools ? 'is-open' : ''}`}
                        onMouseEnter={() => {
                          setHoveredAddToolId('__character_tools__')
                          setHoveredAddModelId(null)
                        }}
                        onClick={() => {
                          const pos = {
                            x: Math.round(addNodeMenu.canvasX),
                            y: Math.round(addNodeMenu.canvasY),
                          }
                          setHoveredAddToolId(null)
                          setHoveredAddModelId(null)
                          setAddNodeMenu(null)
                          openHairstyleLib(pos)
                        }}
                      >
                        <span className="fc-ctx-left">
                          <SculptImageIcon size={14} />
                          <span>角色参考</span>
                        </span>
                        <SculptChevronIcon size={11} dir="right" />
                      </button>
                    </div>
                  </>
                )}
              </motion.div>

              {/* 二级浮层：音频生成子类 | 角色参考图鉴 | 生成节点原厂品牌 Logo 模型直选 | 处理节点内置二级处理工具直选 */}
              {hasFlyout && (isHoveredAudioGroup || isHoveredCharTools || hoveredTool) && (
                <motion.div
                  key={`fly_${hoveredAddToolId}`}
                  className="fc-ctx-menu fc-ctx-models"
                  style={{ left: flyoutLeft, top: flyoutTop, width: l2W }}
                  initial={{ opacity: 0, x: -6, scale: 0.96 }}
                  animate={{ opacity: 1, x: 0, scale: 1 }}
                  exit={{ opacity: 0, x: -4, scale: 0.97 }}
                  transition={{ duration: 0.12, ease: [0.22, 1, 0.36, 1] }}
                >
                  {isHoveredCharTools ? (
                    <button
                      type="button"
                      className="fc-ctx-item"
                      onClick={() => {
                        const pos = {
                          x: Math.round(addNodeMenu.canvasX),
                          y: Math.round(addNodeMenu.canvasY),
                        }
                        setHoveredAddToolId(null)
                        setHoveredAddModelId(null)
                        setAddNodeMenu(null)
                        openHairstyleLib(pos)
                      }}
                    >
                      <span className="fc-ctx-left">
                        <SculptImageIcon size={14} />
                        <span>动画发型库</span>
                      </span>
                      <span style={{ fontSize: 11, color: 'var(--fc-ink-3)' }}>200 款</span>
                    </button>
                  ) : isHoveredAudioGroup
                    ? audioGenTools.map((tool) => (
                        <button
                          key={tool.id}
                          type="button"
                          className="fc-ctx-item"
                          onClick={() => {
                            addToolNode(tool, {
                              sourceNodeId: addNodeMenu.fromNodeId || null,
                              pos: { x: Math.round(addNodeMenu.canvasX), y: Math.round(addNodeMenu.canvasY) },
                              openPanel: true,
                            })
                            setHoveredAddToolId(null)
                            setHoveredAddModelId(null)
                            setAddNodeMenu(null)
                          }}
                        >
                          <span className="fc-ctx-left">
                            <SculptAudioIcon size={14} />
                            <span>{tool.label}</span>
                          </span>
                        </button>
                      ))
                    : isHoveredProc
                      ? flyoutProcSubs.map((sub) => (
                          <button
                            key={sub.id}
                            type="button"
                            className="fc-ctx-item"
                            onClick={() => {
                              if (!hoveredTool) return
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
                              if (!hoveredTool) return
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
                <div className="fc-ctx-spec-wrap" style={{ left: specLeft, top: specTop, width: specW }}>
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

      {/* 节点右键精简菜单：高频核心 + 多选批量下载/分组/删除 */}
      <AnimatePresence>
        {contextMenu && ctxNode && (() => {
          const vw = window.innerWidth
          const vh = window.innerHeight
          const menuW = 204
          const subW = 224
          const subGap = 6
          const left = Math.max(12, Math.min(contextMenu.x, vw - menuW - 12))
          const top = Math.max(14, Math.min(contextMenu.y, vh - 340))
          const openRight = left + menuW + subGap + subW <= vw - 12
          const subLeft = openRight
            ? left + menuW + subGap
            : Math.max(12, left - subW - subGap)
          const subEstH = ctxFlyout?.kind === 'convert' ? 350 : 240
          const subTop = ctxFlyout
            ? Math.max(14, Math.min(ctxFlyout.anchorTop - 6, vh - subEstH - 14))
            : top
          const bridgeLeft = openRight ? left + menuW - 2 : subLeft + subW - 2
          const bridgeW = subGap + 6
          const vaultId = getVaultPointerId(ctxNode)
          const ctxTargets =
            selectedIds.includes(ctxNode.id) && selectedIds.length > 1
              ? nodes.filter((n) => selectedIds.includes(n.id))
              : [ctxNode]
          const ctxTargetIds = ctxTargets.map((n) => n.id)
          const isMulti = ctxTargets.length > 1
          const inAnyGroup = groups.some((g) => ctxTargetIds.some((id) => g.nodeIds.includes(id)))
          const canSaveMedia =
            !isMulti && Boolean(ctxNode.outputFileRef || ctxNode.outputUrl || ctxNode.kind === 'DOCUMENT')
          const canConvertNode =
            !isMulti && (ctxNode.kind === 'IMAGE' || ctxNode.kind === 'VIDEO') && Boolean(ctxNode.outputUrl)
          const downloadable = ctxTargets.filter((n) => Boolean(n.outputUrl) || n.kind === 'DOCUMENT')
          const allDocs = downloadable.length > 0 && downloadable.every((n) => n.kind === 'DOCUMENT')
          const downloadLabel =
            downloadable.length > 1
              ? allDocs
                ? `批量导出 (${downloadable.length})`
                : `批量下载 (${downloadable.length})`
              : allDocs
                ? '导出 Markdown'
                : '下载'

          const triggerDownload = () => {
            setContextMenu(null)
            const triggerOne = (target: (typeof downloadable)[number]) => {
              if (target.kind === 'DOCUMENT') {
                const blob = new Blob([target.content ?? target.excerpt ?? ''], {
                  type: 'text/markdown;charset=utf-8',
                })
                const url = URL.createObjectURL(blob)
                const a = document.createElement('a')
                a.href = url
                a.download = target.title.endsWith('.md')
                  ? target.title
                  : `${target.title || '文本笔记'}.md`
                a.click()
                window.setTimeout(() => URL.revokeObjectURL(url), 1500)
              } else if (target.outputUrl) {
                const a = document.createElement('a')
                a.href = resolveMediaUrl(target.outputUrl)
                a.download = target.title || 'media'
                a.target = '_blank'
                a.click()
              }
            }
            if (downloadable.length === 1) {
              triggerOne(downloadable[0])
            } else {
              downloadable.forEach((target, idx) => {
                window.setTimeout(() => triggerOne(target), idx * 180)
              })
              showToast(`正在下载 ${downloadable.length} 项`)
            }
          }

          return (
            <motion.div
              key="fc-node-ctx-wrap"
              className="fc-add-menu-wrap"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.12 }}
              onMouseDown={(e) => e.stopPropagation()}
            >
              <motion.div
                className="fc-ctx-menu"
                style={{ left, top, width: menuW }}
                initial={{ opacity: 0, y: -6, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -4, scale: 0.97 }}
                transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
                onMouseEnter={cancelCloseCtxFlyout}
                onMouseLeave={() => scheduleCloseCtxFlyout(180)}
              >
                {!isMulti && (
                  <>
                    <button
                      type="button"
                      className="fc-ctx-item"
                      onMouseEnter={() => scheduleCloseCtxFlyout(140)}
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

                    {(ctxNode.kind === 'VIDEO' || ctxNode.kind === 'IMAGE' || ctxNode.kind === 'AUDIO') && ctxNode.outputUrl && (
                      <button
                        type="button"
                        className="fc-ctx-item"
                        onMouseEnter={() => scheduleCloseCtxFlyout(140)}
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
                      onMouseEnter={() => scheduleCloseCtxFlyout(140)}
                      onClick={() => {
                        duplicateNode(ctxNode.id, true)
                        setContextMenu(null)
                      }}
                    >
                      <span className="fc-ctx-left">
                        <SculptCopyIcon size={13} />
                        <span>分支副本</span>
                      </span>
                    </button>

                    {canConvertNode && (
                      <button
                        type="button"
                        className={`fc-ctx-item ${ctxFlyout?.kind === 'convert' ? 'is-open' : ''}`}
                        onMouseEnter={(e) => openCtxFlyout('convert', e.currentTarget)}
                        onClick={(e) => {
                          if (ctxFlyout?.kind === 'convert') {
                            cancelCloseCtxFlyout()
                            setCtxFlyout(null)
                          } else {
                            openCtxFlyout('convert', e.currentTarget)
                          }
                        }}
                      >
                        <span className="fc-ctx-left">
                          <SculptSlidersIcon size={13} />
                          <span>切换节点类型</span>
                        </span>
                        <SculptChevronIcon size={11} dir="right" />
                      </button>
                    )}
                  </>
                )}

                {downloadable.length > 0 && (
                  <button
                    type="button"
                    className="fc-ctx-item"
                    onMouseEnter={() => scheduleCloseCtxFlyout(140)}
                    onClick={triggerDownload}
                  >
                    <span className="fc-ctx-left">
                      <SculptDownloadIcon size={13} />
                      <span>{downloadLabel}</span>
                    </span>
                  </button>
                )}

                {canSaveMedia && (
                  <button
                    type="button"
                    className={`fc-ctx-item ${ctxFlyout?.kind === 'save' ? 'is-open' : ''}`}
                    onMouseEnter={(e) => openCtxFlyout('save', e.currentTarget)}
                    onClick={(e) => {
                      if (ctxFlyout?.kind === 'save') {
                        cancelCloseCtxFlyout()
                        setCtxFlyout(null)
                      } else {
                        openCtxFlyout('save', e.currentTarget)
                      }
                    }}
                  >
                    <span className="fc-ctx-left">
                      <SculptArchiveIcon size={13} />
                      <span>{vaultId != null ? '更新素材' : '存为素材'}</span>
                    </span>
                    <SculptChevronIcon size={11} dir="right" />
                  </button>
                )}

                <button
                  type="button"
                  className={`fc-ctx-item ${ctxFlyout?.kind === 'group' ? 'is-open' : ''}`}
                  onMouseEnter={(e) => openCtxFlyout('group', e.currentTarget)}
                  onClick={(e) => {
                    if (ctxFlyout?.kind === 'group') {
                      cancelCloseCtxFlyout()
                      setCtxFlyout(null)
                    } else {
                      openCtxFlyout('group', e.currentTarget)
                    }
                  }}
                >
                  <span className="fc-ctx-left">
                    <SculptFolderIcon size={13} />
                    <span>{isMulti ? `移动到分组 (${ctxTargetIds.length})` : '移动到分组'}</span>
                  </span>
                  <SculptChevronIcon size={11} dir="right" />
                </button>

                <div className="fc-ctx-sep" />

                <button
                  type="button"
                  className="fc-ctx-item is-danger"
                  onMouseEnter={() => scheduleCloseCtxFlyout(140)}
                  onClick={() => {
                    setContextMenu(null)
                    if (!hasAnyConnectedEdges(ctxTargetIds, edges)) {
                      deleteNodes(ctxTargetIds)
                      return
                    }
                    openConfirm({
                      title: isMulti ? '删除所选节点' : '删除节点',
                      message: isMulti
                        ? `所选 ${ctxTargetIds.length} 个节点存在连线，确认移除？`
                        : `「${ctxNode.title}」存在连线，确认移除？`,
                      confirmLabel: '删除',
                      danger: true,
                      onConfirm: () => deleteNodes(ctxTargetIds),
                    })
                  }}
                >
                  <span className="fc-ctx-left">
                    <SculptTrashIcon size={13} />
                    <span>{isMulti ? `删除 (${ctxTargetIds.length})` : '删除'}</span>
                  </span>
                </button>
              </motion.div>

              {/* 隐形鼠标桥接带：无缝连接一级与二级菜单间隙，水平/斜向移动绝不丢失悬停态 */}
              {ctxFlyout && (
                <div
                  aria-hidden="true"
                  style={{
                    position: 'fixed',
                    left: bridgeLeft,
                    top: Math.min(top, subTop),
                    width: bridgeW,
                    height: Math.max(360, subEstH + 40),
                    pointerEvents: 'auto',
                    zIndex: 91,
                  }}
                  onMouseEnter={cancelCloseCtxFlyout}
                  onMouseLeave={() => scheduleCloseCtxFlyout(180)}
                />
              )}

              {/* 节点右键二级子菜单：紧贴对应菜单项对齐弹出 */}
              {ctxFlyout && (
                <motion.div
                  key={`ctx_fly_${ctxFlyout.kind}`}
                  className="fc-ctx-menu fc-ctx-models"
                  style={{
                    left: subLeft,
                    top: subTop,
                    width: subW,
                  }}
                  initial={{ opacity: 0, x: openRight ? -6 : 6, scale: 0.96 }}
                  animate={{ opacity: 1, x: 0, scale: 1 }}
                  exit={{ opacity: 0, x: openRight ? -4 : 4, scale: 0.97 }}
                  transition={{ duration: 0.12, ease: [0.22, 1, 0.36, 1] }}
                  onMouseEnter={cancelCloseCtxFlyout}
                  onMouseLeave={() => scheduleCloseCtxFlyout(180)}
                >
                  {ctxFlyout.kind === 'convert' ? (
                    <>
                      <div className="fc-ctx-head">切换节点类型</div>
                      {ctxNode.kind === 'IMAGE' ? (
                        <>
                          {ctxNode.toolId !== 'image.generate' && (
                            <button
                              type="button"
                              className="fc-ctx-item"
                              onClick={() => {
                                convertNodeType(ctxNode.id, 'image.generate')
                                setContextMenu(null)
                                showToast('已切换为图像生成节点')
                              }}
                            >
                              <span>图像生成</span>
                            </button>
                          )}
                          {getProcessSubTools('image.process').map((sub) => (
                            <button
                              key={`cvt_img_${sub.id}`}
                              type="button"
                              className="fc-ctx-item"
                              onClick={() => {
                                convertNodeType(ctxNode.id, 'image.process', { subTool: sub.id })
                                setContextMenu(null)
                                showToast(`已切换为「${sub.label}」`)
                              }}
                            >
                              <span>{sub.label}</span>
                            </button>
                          ))}
                          <div className="fc-ctx-sep" />
                          <button
                            type="button"
                            className="fc-ctx-item"
                            onClick={() => {
                              convertNodeType(ctxNode.id, 'video.generate')
                              setContextMenu(null)
                              showToast('已切换为视频生成节点')
                            }}
                          >
                            <span>视频生成</span>
                          </button>
                        </>
                      ) : (
                        <>
                          {ctxNode.toolId !== 'video.generate' && (
                            <button
                              type="button"
                              className="fc-ctx-item"
                              onClick={() => {
                                convertNodeType(ctxNode.id, 'video.generate')
                                setContextMenu(null)
                                showToast('已切换为视频生成节点')
                              }}
                            >
                              <span>视频生成</span>
                            </button>
                          )}
                          {getProcessSubTools('video.process').map((sub) => (
                            <button
                              key={`cvt_vid_${sub.id}`}
                              type="button"
                              className="fc-ctx-item"
                              onClick={() => {
                                convertNodeType(ctxNode.id, 'video.process', { subTool: sub.id })
                                setContextMenu(null)
                                showToast(`已切换为「${sub.label}」`)
                              }}
                            >
                              <span>{sub.label}</span>
                            </button>
                          ))}
                          <div className="fc-ctx-sep" />
                          <button
                            type="button"
                            className="fc-ctx-item"
                            onClick={() => {
                              convertNodeType(ctxNode.id, 'image.generate')
                              setContextMenu(null)
                              showToast('已切换为图像生成节点')
                            }}
                          >
                            <span>图像生成</span>
                          </button>
                        </>
                      )}
                      {ctxNode.type === 'tool' && (
                        <>
                          <div className="fc-ctx-sep" />
                          <button
                            type="button"
                            className="fc-ctx-item"
                            onClick={() => {
                              convertNodeType(ctxNode.id, 'source')
                              setContextMenu(null)
                              showToast('已转为纯净媒体卡')
                            }}
                          >
                            <span>纯净媒体卡</span>
                          </button>
                        </>
                      )}
                    </>
                  ) : ctxFlyout.kind === 'group' ? (
                    <>
                      <div className="fc-ctx-head">{isMulti ? `分组 (${ctxTargetIds.length})` : '分组'}</div>
                      {groups.map((g) => {
                        const allInGrp = ctxTargetIds.every((id) => g.nodeIds.includes(id))
                        return (
                          <button
                            key={g.id}
                            type="button"
                            className="fc-ctx-item"
                            onClick={() => {
                              ctxTargetIds.forEach((id) => moveNodeToGroup(id, g.id))
                              setContextMenu(null)
                            }}
                          >
                            <span className="fc-ctx-left">
                              <SculptFolderIcon size={13} />
                              <span>{g.label}</span>
                            </span>
                            {allInGrp && <SculptCheckIcon size={12} />}
                          </button>
                        )
                      })}
                      {groups.length > 0 && <div className="fc-ctx-sep" />}
                      <button
                        type="button"
                        className="fc-ctx-item"
                        onClick={() => {
                          createGroup(ctxTargetIds)
                          setContextMenu(null)
                        }}
                      >
                        <span>{isMulti ? `+ 新建分组 (${ctxTargetIds.length})` : '+ 新建分组'}</span>
                      </button>
                      {inAnyGroup && (
                        <button
                          type="button"
                          className="fc-ctx-item"
                          onClick={() => {
                            ctxTargetIds.forEach((id) => moveNodeToGroup(id, null))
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
                      {ctxNode.outputFileRef && (
                        <>
                          <div className="fc-ctx-sep" />
                          <button
                            type="button"
                            className="fc-ctx-item"
                            onClick={() => {
                              const ref = ctxNode.outputFileRef
                              if (!ref) return
                              const ipKind: AssetIpKind = ctxNode.kind === 'AUDIO' ? 'VOICE' : 'STYLE'
                              setContextMenu(null)
                              void archiveRefToPersonalLibrary({
                                fileRef: ref,
                                name: ctxNode.title || '常驻资产',
                                ipKind,
                                sourceProjectId: projectId ?? undefined,
                              })
                            }}
                          >
                            <span className="fc-ctx-left">
                              <SculptArchiveIcon size={13} />
                              <span>收入常驻资产</span>
                            </span>
                          </button>
                        </>
                      )}
                    </>
                  )}
                </motion.div>
              )}
            </motion.div>
          )
        })()}
      </AnimatePresence>

      {/* 分组右键菜单（原左上角胶囊的全部能力收口于此：名称/计数、底色、重命名、折叠、送剪辑台、解散） */}
      <AnimatePresence>
        {contextMenu && ctxGroup && (() => {
          const vw = window.innerWidth
          const vh = window.innerHeight
          const menuW = 204
          const left = Math.max(12, Math.min(contextMenu.x, vw - menuW - 12))
          const top = Math.max(14, Math.min(contextMenu.y, vh - 280))
          const memberIds = getGroupMemberIds(ctxGroup)
          const surface = ctxGroup.surface || 'elevated'
          const isCollapsed = Boolean(collapsedGroups[ctxGroup.id])
          const groupVisuals = nodes.filter(
            (n) =>
              memberIds.includes(n.id) &&
              (n.kind === 'VIDEO' || n.kind === 'IMAGE' || n.kind === 'AUDIO') &&
              Boolean(n.outputUrl),
          )
          const isRenaming = groupRenamingId === ctxGroup.id

          return (
            <motion.div
              key="fc-group-ctx-wrap"
              className="fc-add-menu-wrap"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.12 }}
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
                <div className="fc-ctx-group-head">
                  {isRenaming ? (
                    <input
                      className="fc-group-input"
                      value={groupLabelDraft}
                      autoFocus
                      onChange={(e) => setGroupLabelDraft(e.target.value)}
                      onBlur={() => {
                        renameGroup(ctxGroup.id, groupLabelDraft)
                        setGroupRenamingId(null)
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          renameGroup(ctxGroup.id, groupLabelDraft)
                          setGroupRenamingId(null)
                          setContextMenu(null)
                        }
                        if (e.key === 'Escape') {
                          setGroupRenamingId(null)
                        }
                      }}
                    />
                  ) : (
                    <span
                      className="fc-ctx-group-title"
                      title="点击重命名"
                      onClick={() => {
                        setGroupLabelDraft(ctxGroup.label)
                        setGroupRenamingId(ctxGroup.id)
                      }}
                    >
                      {ctxGroup.label}
                    </span>
                  )}
                  <span className="fc-group-count tabular">{memberIds.length}</span>
                </div>

                <div className="fc-group-swatch-row fc-ctx-group-swatches" aria-label="分组底色">
                  {GROUP_SURFACE_SWATCHES.map((sw) => (
                    <button
                      key={sw.id}
                      type="button"
                      className={`fc-group-swatch ${sw.id === 'outline' ? 'is-outline' : ''} ${surface === sw.id ? 'is-on' : ''}`}
                      style={sw.id !== 'outline' ? { backgroundColor: sw.color } : undefined}
                      title={sw.title}
                      onClick={() => updateGroupStyle(ctxGroup.id, { surface: sw.id })}
                    />
                  ))}
                </div>

                <div className="fc-ctx-sep" />

                <button
                  type="button"
                  className="fc-ctx-item"
                  onClick={() => {
                    setGroupLabelDraft(ctxGroup.label)
                    setGroupRenamingId(ctxGroup.id)
                  }}
                >
                  <span className="fc-ctx-left">
                    <span>重命名</span>
                  </span>
                </button>

                <button
                  type="button"
                  className="fc-ctx-item"
                  onClick={() => {
                    toggleGroupCollapse(ctxGroup.id)
                    setContextMenu(null)
                  }}
                >
                  <span className="fc-ctx-left">
                    <span>{isCollapsed ? '展开' : '折叠'}</span>
                  </span>
                </button>

                {groupVisuals.length > 0 && (
                  <button
                    type="button"
                    className="fc-ctx-item"
                    onClick={() => {
                      sendNodesToTimeline(groupVisuals.map((v) => v.id))
                      setContextMenu(null)
                    }}
                  >
                    <span className="fc-ctx-left">
                      <span>送剪辑台</span>
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  className="fc-ctx-item is-danger"
                  onClick={() => {
                    ungroup(ctxGroup.id)
                    setContextMenu(null)
                  }}
                >
                  <span className="fc-ctx-left">
                    <span>解散</span>
                  </span>
                </button>
              </motion.div>
            </motion.div>
          )
        })()}
      </AnimatePresence>

      {/* 紧凑暗房浮层：从工具节点存为个人风格技能（STYLE） */}
      {saveSkillPop &&
        createPortal(
          <div
            className="fc-portal-root"
            style={{ position: 'fixed', inset: 0, zIndex: 344 }}
            onMouseDown={() => setSaveSkillPop(null)}
          >
            <motion.div
              className="fc-skill-save-pop"
              style={{
                left: Math.max(14, Math.min(saveSkillPop.x, window.innerWidth - 318)),
                top: Math.max(14, Math.min(saveSkillPop.y, window.innerHeight - 252)),
              }}
              initial={{ opacity: 0, y: -6, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
              onMouseDown={(e) => e.stopPropagation()}
            >
              <div className="fc-skill-save-head">
                <span>存为个人技能</span>
                <button
                  type="button"
                  className="fc-drawer-icon-btn"
                  aria-label="关闭"
                  onClick={() => setSaveSkillPop(null)}
                >
                  <SculptCloseIcon size={12} />
                </button>
              </div>
              <input
                className="fc-skill-save-input"
                autoFocus
                placeholder="技能名称"
                maxLength={64}
                value={saveSkillPop.name}
                onChange={(e) => setSaveSkillPop((cur) => (cur ? { ...cur, name: e.target.value } : null))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    void submitSaveSkill()
                  }
                }}
              />
              <textarea
                className="fc-skill-save-textarea"
                placeholder="风格提示词片段（<=400字）"
                maxLength={400}
                value={saveSkillPop.prompt}
                onChange={(e) => setSaveSkillPop((cur) => (cur ? { ...cur, prompt: e.target.value } : null))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault()
                    void submitSaveSkill()
                  }
                }}
              />
              <div className="fc-skill-save-foot">
                <span className="fc-skill-save-hint tabular">{saveSkillPop.prompt.trim().length}/400</span>
                <div className="fc-skill-save-acts">
                  <button
                    type="button"
                    className="fc-hdr-pill"
                    style={{ height: 28, padding: '0 10px', fontSize: 12 }}
                    onClick={() => setSaveSkillPop(null)}
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    className="fc-solid-cta"
                    style={{ height: 28, padding: '0 12px', fontSize: 12 }}
                    disabled={saveSkillPop.saving || !saveSkillPop.name.trim() || !saveSkillPop.prompt.trim()}
                    onClick={() => void submitSaveSkill()}
                  >
                    {saveSkillPop.saving ? '保存中…' : '保存'}
                  </button>
                </div>
              </div>
            </motion.div>
          </div>,
          document.body,
        )}
    </div>
  )
}
