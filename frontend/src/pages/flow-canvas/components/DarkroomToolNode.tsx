import { Suspense, lazy, memo, useEffect, useMemo, useRef, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { resolveMediaUrl } from '../../../lib/mediaUrl'
import {
  findToolById,
  isProcessTool,
  resolveProcessSubTool,
} from '../../workspace/atomicTools'
import { resolveCropState } from '../../workspace/cropMath'
import {
  isMediaGenTool,
  mediaAspect,
  mediaAspectCss,
  mediaRatio,
} from '../../workspace/mediaRatios'
import {
  findModelCatalogItem,
  getAcceptedRefModalitiesForModel,
  getModelParamSpec,
  getModelsForTool,
  resolveVideoModeForSpec,
  type ModelCatalogItem,
} from '../../workspace/modelCatalog'
import {
  analyzeOutpaintFrame,
  clampOutpaintPx,
  computeDefaultOutpaintFrame,
  resolveOutpaintState,
  resolveSourceSize,
  type OutpaintSize,
} from '../../workspace/outpaintMath'
import {
  clampNum,
  parseRelightLights,
  shortestAngleDelta,
  wrapAzimuth,
  type RelightLight,
} from '../../workspace/relightMath'
import { getAllowedRefModalities } from '../../workspace/toolInputs'
import { type WorkflowPromptRef, type WorkspaceNode } from '../../workspace/types'
import { formatAgentRefSnippet, type AgentRefGroupKey, type HomeUserRef } from '../../home/homeData'

const LazyHomeAgentRefMenu = lazy(() => import('./LazyHomeAgentRefMenu'))

const EMPTY_MATERIALS: WorkspaceNode[] = []
const EMPTY_NODES: FlowCanvasNode[] = []
import { useCanvasFlowStore } from '../stores/canvasFlowStore'
import { useCanvasGraphStore } from '../stores/canvasGraphStore'
import { useCanvasUiStore } from '../stores/canvasUiStore'
import { useCanvasVaultStore } from '../stores/canvasVaultStore'
import type { FlowCanvasNode } from '../types'
import { getVaultPointerId, resolveFlowInputBindings } from '../utils/nodeDerivation'
import {
  FlowMediaSettingsPopover,
  FlowModelPicker,
} from './FlowNodePopovers'
import {
  ANNOTATION_COLORS,
  FlowCropViewportStage,
  FlowOutpaintViewportStage,
  FlowProcessBottomDock,
  FlowProcessInspectorPanel,
  FlowProcessToolRail,
  FlowProcessViewportOverlay,
  annotationTokenOf,
  appendAnnotationToken,
  buildProcessPreviewStyle,
  extractAnnotationNumbers,
  parseEditAnnotations,
  removeAnnotationToken,
  stripAllAnnotationTokens,
  type DrawToolKind,
  type EditAnnotation,
} from './FlowProcessStudio'
import { FlowRelightViewportStage } from './FlowRelightStudio'
import AudioInlinePlayer from './AudioInlinePlayer'
import { computeAspectBalancedBounds } from '../utils/worldGeometry'
import { getCachedVideoPoster, requestVideoPoster, type VideoPosterEntry } from '../utils/videoPosterCache'
import NodeResizeCorners from './NodeResizeCorners'
import VideoInlineScrubber, { pauseNodeMedia } from './VideoInlineScrubber'
import {
  FlatAudioModIcon,
  FlatDocumentModIcon,
  FlatImageModIcon,
  FlatVideoModIcon,
  SculptApertureIcon,
  SculptCloseIcon,
  SculptPlayIcon,
  SculptUndoIcon,
} from './FlowSculptIcons'
import FlowToolComposer, { type FlowRefPickItem } from './FlowToolComposer'
import FlowUnifiedInputStrip from './FlowUnifiedInputStrip'
import ScreenSpaceNodeOverlay from './ScreenSpaceNodeOverlay'

interface Props {
  node: FlowCanvasNode
  isDragging?: boolean
  isOffscreen?: boolean
  wireHighlight?: 'compat' | 'dim' | null
  onStartDragNode: (nodeId: string, e: React.MouseEvent) => void
  onStartWireFromNode: (nodeId: string, e: React.MouseEvent) => void
  onStartWireFromInPort: (nodeId: string, slotKey: string | undefined, e: React.MouseEvent) => void
  onFinishWireToNode: (toNodeId: string, slotKey?: string) => void
  onFinishWireToSource: (fromNodeId: string) => void
  onContextMenu: (nodeId: string, e: React.MouseEvent) => void
}

const PROMPTLESS_TOOLS = new Set(['audio.process'])

/** 极简暗房空画幅 1.4px 几何轮廓图标（画幅取景框 / 35mm 胶片门 / 声波条，55% 缩放下依然清晰锐利） */
function EmptyFrameGlyph({ kind }: { kind: FlowCanvasNode['kind'] }) {
  if (kind === 'VIDEO') {
    return (
      <svg
        className="fc-empty-frame-icon"
        width="26"
        height="26"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <rect x="3" y="5" width="18" height="14" rx="2.2" />
        <line x1="7" y1="5" x2="7" y2="19" />
        <line x1="17" y1="5" x2="17" y2="19" />
        <line x1="3" y1="9.5" x2="7" y2="9.5" />
        <line x1="3" y1="14.5" x2="7" y2="14.5" />
        <line x1="17" y1="9.5" x2="21" y2="9.5" />
        <line x1="17" y1="14.5" x2="21" y2="14.5" />
      </svg>
    )
  }
  if (kind === 'AUDIO') {
    return (
      <svg
        className="fc-empty-frame-icon"
        width="26"
        height="26"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        aria-hidden="true"
      >
        <line x1="4.5" y1="10.5" x2="4.5" y2="13.5" />
        <line x1="8.25" y1="7.5" x2="8.25" y2="16.5" />
        <line x1="12" y1="5" x2="12" y2="19" />
        <line x1="15.75" y1="8.25" x2="15.75" y2="15.75" />
        <line x1="19.5" y1="10.5" x2="19.5" y2="13.5" />
      </svg>
    )
  }
  return (
    <svg
      className="fc-empty-frame-icon"
      width="26"
      height="26"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="3" y="5" width="18" height="14" rx="2.2" />
      <path d="M7.5 10V8.5H9" />
      <path d="M16.5 10V8.5H15" />
      <path d="M7.5 14V15.5H9" />
      <path d="M16.5 14V15.5H15" />
      <circle cx="12" cy="12" r="1.2" />
    </svg>
  )
}

function appendPromptSnippet(current: string, snippet: string): string {
  const cleanSnippet = snippet.trim()
  if (!cleanSnippet || current.includes(cleanSnippet)) return current
  const trimmed = current.trim()
  if (!trimmed) return cleanSnippet
  const needsSep = !/[，,。.；;！!？?\n]$/.test(trimmed)
  return `${trimmed}${needsSep ? '，' : ''}${cleanSnippet}`
}

function removePromptSnippet(current: string, snippet: string): string {
  const cleanSnippet = snippet.trim()
  if (!cleanSnippet || !current.includes(cleanSnippet)) return current
  return current
    .split(cleanSnippet)
    .join('')
    .replace(/[，,、；;]\s*[，,、；;]+/g, '，')
    .replace(/^[，,、；;\s]+/, '')
    .replace(/[，,、；;\s]+$/, '')
    .trim()
}

function DarkroomToolNode({
  node,
  isDragging = false,
  isOffscreen = false,
  wireHighlight = null,
  onStartDragNode,
  onStartWireFromNode,
  onStartWireFromInPort,
  onFinishWireToNode,
  onFinishWireToSource,
  onContextMenu,
}: Props) {
  const isProcNode = isProcessTool(node.toolId)
  const {
    upstreamKey,
    stale,
    allNodesKey,
    selected,
    expanded,
    isFramedPulse,
    setSelectedIds,
    toggleSelectId,
    toggleExpandedId,
    updateNodeParams,
    selectProcessSubTool,
    deleteEdge,
    addSourceFromMaterial,
    addEphemeralSourceNode,
    connectEdge,
    runNode,
    cancelNodeRun,
  } = useCanvasGraphStore(
    useShallow((s) => {
      const isExp = s.expandedIds.includes(node.id)
      const incomingIds: string[] = []
      for (let i = 0; i < s.edges.length; i++) {
        const e = s.edges[i]
        if (e.to === node.id) incomingIds.push(e.from)
      }

      let nextUpstreamKey = ''
      let nextStale = false
      if (incomingIds.length > 0) {
        const checkStale =
          node.type === 'tool' && Boolean(node.outputUrl) && node.status !== 'running'
        const byId = incomingIds.length > 1 ? new Map(s.nodes.map((n) => [n.id, n])) : null
        for (let i = 0; i < incomingIds.length; i++) {
          const uid = incomingIds[i]
          const u = byId ? byId.get(uid) : s.nodes.find((n) => n.id === uid)
          if (u) {
            nextUpstreamKey += `${u.id}\x1f${u.title}\x1f${u.kind}\x1f${u.status}\x1f${u.outputUrl || ''}\x1f${u.outputFileRef || ''}\x1f${u.outputUpdatedAt || 0}\x1f${u.content || ''};`
            if (
              checkStale &&
              !nextStale &&
              node.outputUpdatedAt != null &&
              node.outputUpdatedAt > 0 &&
              u.outputUpdatedAt &&
              u.outputUpdatedAt > node.outputUpdatedAt
            ) {
              nextStale = true
            }
          } else {
            nextUpstreamKey += `${uid}\x1fmissing;`
          }
        }
        if (checkStale && !nextStale && node.lastRunInputSignature != null) {
          const sortedIds = [...incomingIds].sort()
          const sigParts: string[] = []
          for (let i = 0; i < sortedIds.length; i++) {
            const uid = sortedIds[i]
            const u = byId ? byId.get(uid) : s.nodes.find((n) => n.id === uid)
            if (!u) sigParts.push(`${uid}:missing`)
            else {
              sigParts.push(
                `${uid}:${u.outputFileRef || u.outputUrl || ''}:${u.content || ''}:${u.outputUpdatedAt || 0}`,
              )
            }
          }
          if (sigParts.join('|') !== node.lastRunInputSignature) {
            nextStale = true
          }
        }
      }

      let nextAllNodesKey = ''
      if (isExp && !isProcNode) {
        const parts: string[] = []
        for (let i = 0; i < s.nodes.length; i++) {
          const n = s.nodes[i]
          parts.push(`${n.id}\x1f${n.title}\x1f${n.kind}\x1f${n.outputUrl || ''}`)
        }
        nextAllNodesKey = parts.join('|')
      }

      return {
        upstreamKey: nextUpstreamKey,
        stale: nextStale,
        allNodesKey: nextAllNodesKey,
        selected: s.selectedIds.includes(node.id),
        expanded: isExp,
        isFramedPulse: s.framedPulse?.kind === 'node' && s.framedPulse.ids.includes(node.id),
        setSelectedIds: s.setSelectedIds,
        toggleSelectId: s.toggleSelectId,
        toggleExpandedId: s.toggleExpandedId,
        updateNodeParams: s.updateNodeParams,
        selectProcessSubTool: s.selectProcessSubTool,
        deleteEdge: s.deleteEdge,
        addSourceFromMaterial: s.addSourceFromMaterial,
        addEphemeralSourceNode: s.addEphemeralSourceNode,
        connectEdge: s.connectEdge,
        runNode: s.runNode,
        cancelNodeRun: s.cancelNodeRun,
      }
    }),
  )
  const {
    showIndexBadges,
    handleNum,
    candidateNum,
    isDanger,
    isReadyRun,
    isSearchHit,
    recordPointerHover,
    setFocusNodeId,
  } = useCanvasFlowStore(
    useShallow((s) => ({
      showIndexBadges: s.showIndexBadges,
      handleNum: s.stickyHandleByNodeId[node.id],
      candidateNum: s.candidateBadges[node.id],
      isDanger: s.dangerPreviewIds.includes(node.id),
      isReadyRun: s.readyRunIds.includes(node.id),
      isSearchHit: s.searchHighlightIds.includes(node.id),
      recordPointerHover: s.recordPointerHover,
      setFocusNodeId: s.setFocusNodeId,
    })),
  )
  const materials = useCanvasVaultStore((s) => (expanded ? s.materials : EMPTY_MATERIALS))
  const materializeLocalAssetUrl = useCanvasVaultStore((s) => s.materializeLocalAssetUrl)
  const {
    openHeroPreview,
    locateInVault,
    setHoveredNodeId,
    vaultDrawerOpen,
    timelineOpen,
    timelineHeight,
    spatialMaskRequest,
    clearSpatialMaskRequest,
  } = useCanvasUiStore(
    useShallow((s) => ({
      openHeroPreview: s.openHeroPreview,
      locateInVault: s.locateInVault,
      setHoveredNodeId: s.setHoveredNodeId,
      vaultDrawerOpen: expanded ? s.vaultDrawerOpen : false,
      timelineOpen: expanded ? s.timelineOpen : false,
      timelineHeight: expanded ? s.timelineHeight : 0,
      spatialMaskRequest: s.spatialMaskRequest?.nodeId === node.id ? s.spatialMaskRequest : null,
      clearSpatialMaskRequest: s.clearSpatialMaskRequest,
    })),
  )

  // 电影光学预设菜单（复用首页 6 类固定专业术语卡）
  const [refMenuOpen, setRefMenuOpen] = useState(false)
  const [refMenuGroup, setRefMenuGroup] = useState<AgentRefGroupKey>('lens')

  // 处理节点交互态（原位标注、自然尺寸、重打光 60fps 本地态）
  const [drawTool, setDrawTool] = useState<DrawToolKind>(null)
  const [brushSize, setBrushSize] = useState<number>(5.5)
  const [hoveredAnnotN, setHoveredAnnotN] = useState<number | null>(null)
  const [srcNaturalSize, setSrcNaturalSize] = useState<OutpaintSize | null>(null)
  const [relightLiveLights, setRelightLiveLights] = useState<RelightLight[] | null>(null)
  const [activeRelightId, setActiveRelightId] = useState<string>('')
  const [insertRefTrigger, setInsertRefTrigger] = useState<{ seq: number; nodeId: string } | null>(null)
  const [sideFlippedLeft, setSideFlippedLeft] = useState<boolean>(false)
  const relightTweenRef = useRef<number | null>(null)
  const relightLightsRef = useRef<RelightLight[]>([])
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const vpDownRef = useRef<{ x: number; y: number } | null>(null)
  const nameDownRef = useRef<{ x: number; y: number } | null>(null)
  const nameClickTimerRef = useRef<number | undefined>(undefined)
  const titleInputRef = useRef<HTMLInputElement | null>(null)
  const titleUndoPushedRef = useRef(false)
  const [editingTitle, setEditingTitle] = useState(false)
  const [videoActive, setVideoActive] = useState(false)
  const autoPlayOnMountRef = useRef(false)
  const videoIdleTimerRef = useRef<number | null>(null)
  const [videoPoster, setVideoPoster] = useState<VideoPosterEntry | null>(() =>
    node.kind === 'VIDEO' && node.outputUrl ? getCachedVideoPoster(resolveMediaUrl(node.outputUrl)) : null,
  )

  useEffect(() => {
    if (!editingTitle) return
    const onOutsideMouseDown = (ev: MouseEvent) => {
      const target = ev.target as Node | null
      if (!target || titleInputRef.current?.contains(target)) return
      setEditingTitle(false)
      titleUndoPushedRef.current = false
    }
    window.addEventListener('mousedown', onOutsideMouseDown, true)
    return () => window.removeEventListener('mousedown', onOutsideMouseDown, true)
  }, [editingTitle])

  const isRunning = node.status === 'running'
  const vaultId = getVaultPointerId(node)

  const toolDef = node.toolId ? findToolById(node.toolId) : undefined
  const toolId = toolDef?.id || node.toolId || 'image.generate'
  const isProc = isProcNode
  const activeSub = isProc ? resolveProcessSubTool(node.toolId, node.params?.extra?.subTool) : null
  const isProcExpanded = Boolean(isProc && expanded && activeSub)
  const isSideParams = Boolean(!isProc && expanded && node.params)

  const isOutpaintStage = Boolean(isProcExpanded && activeSub?.id === 'outpaint' && node.kind === 'IMAGE')
  const isCropStage = Boolean(isProcExpanded && activeSub?.id === 'crop')
  const isRelightStage = Boolean(isProcExpanded && activeSub?.id === 'relight' && node.kind === 'IMAGE')

  const upstreamNodes = useMemo(() => {
    if (!upstreamKey) return EMPTY_NODES
    const st = useCanvasGraphStore.getState()
    const ids = st.edges.filter((e) => e.to === node.id).map((e) => e.from)
    if (!ids.length) return EMPTY_NODES
    const byId = ids.length > 1 ? new Map(st.nodes.map((n) => [n.id, n])) : null
    return ids
      .map((id) => (byId ? byId.get(id) : st.nodes.find((n) => n.id === id)))
      .filter((n): n is FlowCanvasNode => Boolean(n))
  }, [upstreamKey, node.id])

  const allNodes = useMemo(() => {
    if (!allNodesKey) return EMPTY_NODES
    return useCanvasGraphStore.getState().nodes
  }, [allNodesKey])

  const bindings = useMemo(() => resolveFlowInputBindings(node, upstreamNodes), [node, upstreamNodes])
  const allBoundNodes = useMemo(() => {
    const seen = new Set<string>()
    const out: FlowCanvasNode[] = []
    for (const b of bindings) {
      for (const u of b.nodes) {
        if (!seen.has(u.id)) {
          seen.add(u.id)
          out.push(u)
        }
      }
    }
    return out
  }, [bindings])

  // 处理节点尚未生成产物时，优先取显式绑定的底图/源视频槽位回显，避免误把参考图当底图
  const processSourcePreview = useMemo(() => {
    if (!isProc || (node.status === 'done' && node.outputUrl)) return null
    const baseBinding = bindings.find((b) => b.param.key === 'baseImage' || b.param.key === 'srcVideo')
    const primary =
      baseBinding?.nodes?.[0] ||
      bindings[0]?.nodes?.[0] ||
      upstreamNodes.find((u) => Boolean(u.outputUrl))
    return primary?.outputUrl ? primary : null
  }, [isProc, node.status, node.outputUrl, bindings, upstreamNodes])

  const stageMediaUrl =
    node.status === 'done' && node.outputUrl
      ? node.outputUrl
      : processSourcePreview?.outputUrl || null
  const stageMediaTitle =
    node.status === 'done' && node.outputUrl ? node.title : processSourcePreview?.title

  useEffect(() => {
    setSrcNaturalSize(null)
  }, [stageMediaUrl])

  // 重打光 60fps 实时本地状态管理
  const persistedRelightLights = useMemo(
    () => parseRelightLights(node.params?.extra?.relightSpots),
    [node.params?.extra?.relightSpots],
  )
  const effectiveRelightLights = relightLiveLights ?? persistedRelightLights
  relightLightsRef.current = effectiveRelightLights
  const effectiveActiveRelightId = useMemo(() => {
    if (effectiveRelightLights.some((l) => l.id === activeRelightId)) return activeRelightId
    return effectiveRelightLights[0]?.id || ''
  }, [effectiveRelightLights, activeRelightId])

  useEffect(() => {
    return () => {
      if (relightTweenRef.current) window.cancelAnimationFrame(relightTweenRef.current)
      if (nameClickTimerRef.current) window.clearTimeout(nameClickTimerRef.current)
    }
  }, [])

  useEffect(() => {
    if (!isRelightStage) {
      if (relightTweenRef.current) {
        window.cancelAnimationFrame(relightTweenRef.current)
        relightTweenRef.current = null
      }
      setRelightLiveLights(null)
    }
  }, [isRelightStage])

  useEffect(() => {
    if (!isProcExpanded || activeSub?.id !== 'edit') {
      setDrawTool(null)
      setHoveredAnnotN(null)
    }
  }, [isProcExpanded, activeSub?.id])

  // 响应语音/工具 open_spatial_mask: true 请求：自动激活原位涂抹画笔
  useEffect(() => {
    if (!spatialMaskRequest || spatialMaskRequest.nodeId !== node.id) return
    if (isProc && expanded && activeSub?.id === 'edit') {
      setDrawTool('brush')
      clearSpatialMaskRequest()
    }
  }, [spatialMaskRequest, node.id, isProc, expanded, activeSub?.id, clearSpatialMaskRequest])

  // 绘制模式下：Esc 退出绘制态；涂抹态按 [ / ] 顺滑切档笔刷粗细
  useEffect(() => {
    if (!drawTool) return
    const brushStops = [3, 5.5, 9, 13.5]
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setDrawTool(null)
        return
      }
      if (drawTool === 'brush' && (e.key === '[' || e.key === ']')) {
        const activeTag = (document.activeElement as HTMLElement | null)?.tagName
        if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || (document.activeElement as HTMLElement | null)?.isContentEditable) {
          return
        }
        e.preventDefault()
        e.stopPropagation()
        setBrushSize((cur) => {
          let nearest = 0
          for (let i = 1; i < brushStops.length; i++) {
            if (Math.abs(brushStops[i] - cur) < Math.abs(brushStops[nearest] - cur)) nearest = i
          }
          const nextIdx = e.key === ']' ? Math.min(brushStops.length - 1, nearest + 1) : Math.max(0, nearest - 1)
          return brushStops[nextIdx]
        })
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [drawTool])

  const outpaintResolved = useMemo(() => {
    if (!isOutpaintStage || !node.params) return null
    return resolveOutpaintState((node.params.extra || {}) as Record<string, unknown>, srcNaturalSize)
  }, [isOutpaintStage, node.params, srcNaturalSize])

  const cropResolved = useMemo(() => {
    if (!isCropStage || !node.params) return null
    return resolveCropState((node.params.extra || {}) as Record<string, unknown>, srcNaturalSize)
  }, [isCropStage, node.params, srcNaturalSize])

  const availableModels = useMemo(() => {
    if (isProc && activeSub) {
      if (activeSub.isLocal) return []
      const seen = new Set<string>()
      const merged: ModelCatalogItem[] = []
      for (const tid of activeSub.modelToolIds) {
        for (const m of getModelsForTool(tid)) {
          if (!seen.has(m.id)) {
            seen.add(m.id)
            merged.push(m)
          }
        }
      }
      const ready = merged.filter((m) => m.backendReady === true)
      return ready.length ? ready : merged
    }
    const raw = getModelsForTool(toolId)
    const ready = raw.filter((m) => m.backendReady === true)
    return ready.length ? ready : raw
  }, [isProc, activeSub, toolId])

  const modelItem = findModelCatalogItem(node.params?.model)
  const isBackendRunnable =
    (node.toolId === 'image.generate' ||
      node.toolId === 'video.generate' ||
      node.toolId === 'image.process' ||
      node.toolId === 'video.process' ||
      node.toolId === 'audio.tts') &&
    (!modelItem || modelItem.backendReady === true || isProc || node.toolId === 'audio.tts')

  useEffect(() => {
    if (isOffscreen && node.kind === 'VIDEO') {
      pauseNodeMedia(node.id)
      setVideoActive(false)
    }
  }, [isOffscreen, node.id, node.kind])

  useEffect(() => {
    return () => {
      if (videoIdleTimerRef.current != null) {
        window.clearTimeout(videoIdleTimerRef.current)
        videoIdleTimerRef.current = null
      }
    }
  }, [])

  const mediaUrl = node.outputUrl
    ? resolveMediaUrl(node.outputUrl, node.kind === 'IMAGE' ? { w: 960, kind: 'image' } : undefined)
    : ''
  const procSrcUrl = processSourcePreview?.outputUrl
    ? resolveMediaUrl(
        processSourcePreview.outputUrl,
        node.kind === 'IMAGE' ? { w: 960, kind: 'image' } : undefined,
      )
    : ''
  const cullMedia = isOffscreen && !selected && !expanded && !isRunning && !isDragging

  useEffect(() => {
    if (node.kind !== 'VIDEO' || !mediaUrl || cullMedia) return
    let cancelled = false
    const cached = getCachedVideoPoster(mediaUrl)
    if (cached) {
      setVideoPoster(cached)
      if (cached.width > 0 && cached.height > 0) setSrcNaturalSize({ w: cached.width, h: cached.height })
      if (cached.duration > 0 && node.mediaDurationSec !== cached.duration) {
        useCanvasGraphStore.getState().updateNode(node.id, { mediaDurationSec: cached.duration }, { skipUndo: true })
      }
      return
    }
    void requestVideoPoster(mediaUrl).then((entry) => {
      if (cancelled) return
      setVideoPoster(entry)
      if (entry.width > 0 && entry.height > 0) setSrcNaturalSize({ w: entry.width, h: entry.height })
      if (entry.duration > 0 && node.mediaDurationSec !== entry.duration) {
        useCanvasGraphStore.getState().updateNode(node.id, { mediaDurationSec: entry.duration }, { skipUndo: true })
      }
    })
    return () => {
      cancelled = true
    }
  }, [node.kind, node.id, node.mediaDurationSec, mediaUrl, cullMedia])

  const shouldMountLiveVideo =
    node.kind === 'VIDEO' &&
    Boolean(mediaUrl) &&
    !cullMedia &&
    (videoActive || isProcExpanded || Boolean(drawTool) || Boolean(videoPoster?.failed))

  useEffect(() => {
    if (!shouldMountLiveVideo || !autoPlayOnMountRef.current) return
    autoPlayOnMountRef.current = false
    const v = videoRef.current
    if (v && v.paused) {
      void v.play().catch(() => {})
    }
  }, [shouldMountLiveVideo])
  const processPreviewStyle = isProc ? buildProcessPreviewStyle(node, expanded) : undefined

  const toolAspectRatio =
    isProc && srcNaturalSize && srcNaturalSize.w > 0 && srcNaturalSize.h > 0
      ? srcNaturalSize.w / srcNaturalSize.h
      : mediaAspect(node.params?.ratio)
  const {
    defaultW: balancedW,
    minW: balancedMinW,
    maxW: balancedMaxW,
  } = computeAspectBalancedBounds(toolAspectRatio)
  // 节点本体宽度按恒定面积定律平衡（处理节点与生成节点完全一致），展开屏幕空间浮层绝不撑大节点或分组框
  const computedWidth = node.w || (node.kind === 'AUDIO' ? 412 : balancedW)

  const removeUpstreamConnection = (srcId: string) => {
    const matches = useCanvasGraphStore.getState().edges.filter((e) => e.from === srcId && e.to === node.id)
    for (const e of matches) deleteEdge(e.id)
  }

  const selectedAgentRefIds = useMemo(() => {
    const raw = node.params?.extra?.agentRefIds
    return Array.isArray(raw) ? (raw as string[]) : []
  }, [node.params?.extra?.agentRefIds])

  const upstreamUrls = useMemo(
    () => new Set(upstreamNodes.map((u) => u.outputUrl).filter((x): x is string => Boolean(x))),
    [upstreamNodes],
  )

  const extra = (node.params?.extra || {}) as Record<string, unknown>
  const updateExtraBatch = (patch: Record<string, unknown>) => {
    if (!node.params) return
    updateNodeParams(node.id, { extra: { ...extra, ...patch } })
  }

  const editAnnotations = parseEditAnnotations(extra.annotations)
  const areaAnnotationCount = editAnnotations.filter((a) => a.kind === 'brush' || a.kind === 'box').length
  const editInvertMask = Boolean(extra.editInvertMask) && areaAnnotationCount > 0

  const handleAddAnnotation = (draft: Omit<EditAnnotation, 'id' | 'n' | 'color'>) => {
    if (!node.params) return
    const existing = parseEditAnnotations(extra.annotations)
    const nextN = existing.reduce((mx, a) => Math.max(mx, a.n), 0) + 1
    const color = ANNOTATION_COLORS[(nextN - 1) % ANNOTATION_COLORS.length]
    const created: EditAnnotation = {
      id: `an_${Date.now().toString(36)}_${nextN}`,
      n: nextN,
      color,
      ...draft,
    }
    const token = annotationTokenOf(created)
    updateNodeParams(node.id, {
      prompt: appendAnnotationToken(node.params.prompt || '', token),
      extra: { ...extra, annotations: [...existing, created] },
    })
  }

  const handleDeleteAnnotation = (annotId: string) => {
    if (!node.params) return
    const existing = parseEditAnnotations(extra.annotations)
    const target = existing.find((a) => a.id === annotId)
    if (!target) return
    const nextList = existing.filter((a) => a.id !== annotId)
    const hasArea = nextList.some((a) => a.kind === 'brush' || a.kind === 'box')
    if (hoveredAnnotN === target.n) setHoveredAnnotN(null)
    updateNodeParams(node.id, {
      prompt: removeAnnotationToken(node.params.prompt || '', target.n),
      extra: { ...extra, annotations: nextList, editInvertMask: hasArea ? Boolean(extra.editInvertMask) : false },
    })
  }

  const handleToggleInvertMask = () => {
    if (areaAnnotationCount === 0) return
    updateExtraBatch({ editInvertMask: !editInvertMask })
  }

  const handleUndoAnnotation = () => {
    if (!node.params) return
    const existing = parseEditAnnotations(extra.annotations)
    if (!existing.length) return
    const removed = existing[existing.length - 1]
    const nextList = existing.slice(0, -1)
    const hasArea = nextList.some((a) => a.kind === 'brush' || a.kind === 'box')
    updateNodeParams(node.id, {
      prompt: removeAnnotationToken(node.params.prompt || '', removed.n),
      extra: { ...extra, annotations: nextList, editInvertMask: hasArea ? Boolean(extra.editInvertMask) : false },
    })
  }

  const handleClearAnnotations = () => {
    if (!node.params) return
    setHoveredAnnotN(null)
    updateNodeParams(node.id, {
      prompt: stripAllAnnotationTokens(node.params.prompt || ''),
      extra: { ...extra, annotations: [], editInvertMask: false },
    })
  }

  const handleEditPromptChange = (nextPrompt: string) => {
    const existing = parseEditAnnotations(extra.annotations)
    if (existing.length > 0) {
      const aliveNs = extractAnnotationNumbers(nextPrompt)
      const filtered = existing.filter((a) => aliveNs.has(a.n))
      if (filtered.length !== existing.length) {
        const hasArea = filtered.some((a) => a.kind === 'brush' || a.kind === 'box')
        updateNodeParams(node.id, {
          prompt: nextPrompt,
          extra: { ...extra, annotations: filtered, editInvertMask: hasArea ? Boolean(extra.editInvertMask) : false },
        })
        return
      }
    }
    updateNodeParams(node.id, { prompt: nextPrompt }, { skipUndo: true })
  }

  const handleResetOutpaint = () => {
    const src = resolveSourceSize(srcNaturalSize)
    const srcAspect = src.w / src.h
    const nextFrame = computeDefaultOutpaintFrame(srcAspect, srcAspect)
    updateExtraBatch({
      outpaintRatio: 'original',
      outpaintWidth: clampOutpaintPx(src.w),
      outpaintHeight: clampOutpaintPx(src.h),
      outpaintFrame: nextFrame,
      outpaintExpand: analyzeOutpaintFrame(nextFrame).expand,
    })
  }

  const handleResetCrop = () => {
    updateExtraBatch({
      cropRatio: 'free',
      cropRotate: 0,
      cropFlipH: false,
      cropFlipV: false,
      cropRect: { x: 0, y: 0, w: 1, h: 1 },
    })
  }

  const handleLiveUpdateRelight = (id: string, patch: Partial<RelightLight>) => {
    if (relightTweenRef.current) {
      window.cancelAnimationFrame(relightTweenRef.current)
      relightTweenRef.current = null
    }
    const next = relightLightsRef.current.map((l) => (l.id === id ? { ...l, ...patch } : l))
    relightLightsRef.current = next
    setRelightLiveLights(next)
  }

  const handleCommitRelight = (id: string, patch: Partial<RelightLight>) => {
    if (relightTweenRef.current) {
      window.cancelAnimationFrame(relightTweenRef.current)
      relightTweenRef.current = null
    }
    const next = relightLightsRef.current.map((l) => (l.id === id ? { ...l, ...patch } : l))
    relightLightsRef.current = next
    setRelightLiveLights(null)
    updateExtraBatch({ relightPreset: 'custom', relightSpots: next })
  }

  const handleReplaceRelightLights = (nextLights: RelightLight[], nextActiveId?: string) => {
    if (relightTweenRef.current) {
      window.cancelAnimationFrame(relightTweenRef.current)
      relightTweenRef.current = null
    }
    relightLightsRef.current = nextLights
    setRelightLiveLights(null)
    if (nextActiveId) setActiveRelightId(nextActiveId)
    updateExtraBatch({ relightPreset: 'custom', relightSpots: nextLights })
  }

  const handleAnimateRelightTo = (id: string, targetAzimuth: number, targetElevation: number) => {
    if (relightTweenRef.current) {
      window.cancelAnimationFrame(relightTweenRef.current)
      relightTweenRef.current = null
    }
    const target = relightLightsRef.current.find((l) => l.id === id)
    if (!target) return
    const startAz = target.azimuth
    const startEl = target.elevation
    const dAz = shortestAngleDelta(startAz, targetAzimuth)
    const dEl = targetElevation - startEl
    if (Math.abs(dAz) < 0.5 && Math.abs(dEl) < 0.5) return

    const startT = performance.now()
    const dur = 340
    const step = (now: number) => {
      const t = clampNum((now - startT) / dur, 0, 1)
      const ease = 1 - Math.pow(1 - t, 3)
      const curAz = wrapAzimuth(startAz + dAz * ease)
      const curEl = Math.round(clampNum(startEl + dEl * ease, -90, 90))
      const next = relightLightsRef.current.map((l) =>
        l.id === id ? { ...l, azimuth: curAz, elevation: curEl } : l,
      )
      relightLightsRef.current = next
      if (t < 1) {
        setRelightLiveLights(next)
        relightTweenRef.current = window.requestAnimationFrame(step)
      } else {
        relightTweenRef.current = null
        const snapped = relightLightsRef.current.map((l) =>
          l.id === id ? { ...l, azimuth: targetAzimuth, elevation: targetElevation } : l,
        )
        relightLightsRef.current = snapped
        setRelightLiveLights(null)
        updateExtraBatch({ relightPreset: 'custom', relightSpots: snapped })
      }
    }
    relightTweenRef.current = window.requestAnimationFrame(step)
  }

  const bindVaultMaterialToSlot = (mat: WorkspaceNode, slotKey?: string) => {
    const existing = useCanvasGraphStore.getState().nodes.find((n) => getVaultPointerId(n) === mat.id)
    const srcId =
      existing?.id ||
      addSourceFromMaterial(mat, {
        x: Math.round(node.x - 420),
        y: Math.round(node.y),
      })
    connectEdge(srcId, node.id, slotKey)
    return srcId
  }

  const handlePickComposerRef = (item: FlowRefPickItem): WorkflowPromptRef | null => {
    let srcId: string | null = null
    if (item.source === 'canvas' && item.canvasNode) {
      srcId = item.canvasNode.id
      connectEdge(srcId, node.id)
    } else if (item.source === 'vault' && item.vaultMat) {
      srcId = bindVaultMaterialToSlot(item.vaultMat)
    } else if (item.source === 'library' && item.libraryAsset) {
      const existing = useCanvasGraphStore
        .getState()
        .nodes.find((n) => n.libraryAssetId === item.libraryAsset!.id)
      srcId =
        existing?.id ||
        useCanvasGraphStore.getState().addSourceFromLibraryAsset(item.libraryAsset, {
          x: Math.round(node.x - 420),
          y: Math.round(node.y),
        })
      connectEdge(srcId, node.id)
    }
    if (!srcId) return null
    const existingRefs = node.params?.refs || []
    const hit = existingRefs.find((r) => r.wfNodeId === srcId)
    if (hit) return hit
    const nextRef: WorkflowPromptRef = {
      n: existingRefs.reduce((m, r) => Math.max(m, r.n), 0) + 1,
      wfNodeId: srcId,
      title: item.title,
    }
    updateNodeParams(node.id, { refs: [...existingRefs, nextRef] }, { skipUndo: true })
    return nextRef
  }

  const handleToggleAgentPreset = async (presetId: string) => {
    const { AGENT_REF_MAP } = await import('../../home/agentRefData')
    const preset = AGENT_REF_MAP.get(presetId)
    const latestNode = useCanvasGraphStore.getState().nodes.find((n) => n.id === node.id)
    if (!preset || !latestNode?.params) return
    const latestExtra = (latestNode.params.extra || {}) as Record<string, unknown>
    const currentIds = Array.isArray(latestExtra.agentRefIds) ? (latestExtra.agentRefIds as string[]) : []
    let nextPrompt = latestNode.params.prompt || ''
    const isOn = currentIds.includes(presetId)
    let nextIds: string[]
    if (isOn) {
      nextIds = currentIds.filter((id) => id !== presetId)
      nextPrompt = removePromptSnippet(nextPrompt, formatAgentRefSnippet(preset))
    } else {
      const sameGroup = currentIds.filter((id) => AGENT_REF_MAP.get(id)?.group === preset.group)
      for (const oldId of sameGroup) {
        const oldPreset = AGENT_REF_MAP.get(oldId)
        if (oldPreset) nextPrompt = removePromptSnippet(nextPrompt, formatAgentRefSnippet(oldPreset))
      }
      nextIds = [...currentIds.filter((id) => !sameGroup.includes(id)), presetId]
      nextPrompt = appendPromptSnippet(nextPrompt, formatAgentRefSnippet(preset))
    }
    updateNodeParams(node.id, {
      prompt: nextPrompt,
      extra: { ...latestExtra, agentRefIds: nextIds },
    })
  }

  const handleToggleDemoRef = async (ref: HomeUserRef) => {
    const uploaded = await materializeLocalAssetUrl(ref.url)
    if (!uploaded) return
    const srcId = addEphemeralSourceNode({
      title: ref.name,
      kind: 'IMAGE',
      fileRef: uploaded.fileRef,
      url: uploaded.url,
      pos: { x: Math.round(node.x - 420), y: Math.round(node.y) },
    })
    connectEdge(srcId, node.id)
  }

  const expandAndFocus = (source: 'head' | 'viewport') => {
    const st = useCanvasGraphStore.getState()
    const wasExpanded = st.expandedIds.includes(node.id)
    const hadInputOpen = Boolean(st.inputPanelOpen[node.id])
    if (hadInputOpen) st.setInputPanelOpen(node.id, false)
    if (!wasExpanded) st.toggleExpandedId(node.id)
    st.setSelectedIds([node.id])
    setFocusNodeId(node.id)
    const fire = () =>
      st.requestCamera({
        kind: 'focus',
        nodeIds: [node.id],
        toggleReturn: source === 'head' || !mediaUrl,
        onAlreadyFocused:
          source === 'viewport' && wasExpanded && mediaUrl && !isProc
            ? () => openHeroPreview(node.id)
            : undefined,
      })
    // 立即发出镜头适配请求（measureNodeWorldBox 直接读取 store 中的 expandedIds，无需等待 2 帧）
    fire()
  }

  const viewportAspectStyle = isProc
    ? { aspectRatio: `${toolAspectRatio}` }
    : isMediaGenTool(toolId) && node.params?.ratio
      ? { aspectRatio: mediaAspectCss(node.params.ratio) }
      : undefined

  return (
    <div
      id={`fcnode_${node.id}`}
      data-nw={computedWidth}
      className={`fc-node is-tool ${selected ? 'is-selected' : ''} ${expanded ? 'is-expanded' : ''} ${
        isSideParams ? 'is-side-params' : ''
      } ${sideFlippedLeft ? 'is-side-left' : ''} ${isProcExpanded ? 'is-process-expanded' : ''} ${
        isDragging ? 'is-dragging' : ''
      } ${isRunning ? 'is-running' : ''} ${isDanger ? 'is-danger' : ''} ${isReadyRun ? 'is-ready-run' : ''} ${
        isSearchHit ? 'is-search-hit' : ''
      } ${isFramedPulse ? 'is-framed-pulse' : ''} ${
        wireHighlight === 'compat' ? 'is-wire-compat' : wireHighlight === 'dim' ? 'is-wire-dim' : ''
      }`}
      style={{
        width: computedWidth,
        transform: `translate3d(${node.x}px, ${node.y}px, 0)`,
      }}
      onMouseEnter={() => {
        recordPointerHover(node.id)
        setHoveredNodeId(node.id)
      }}
      onMouseLeave={() => setHoveredNodeId(null)}
      onMouseDown={(e) => {
        if (e.button !== 0) return
        if (
          (e.target as HTMLElement).closest(
            'button, input, textarea, select, [contenteditable], .fc-port-out, .fc-port-in, .fc-video-tl, .fc-audio-player, .fc-proc-rail, .fc-proc-panel, .fc-proc-bottom-dock, .fc-proc-overlay, .fc-outpaint-stage, .fc-crop-stage, .fc-relight-stage',
          )
        ) {
          return
        }
        e.stopPropagation()
        e.preventDefault()
        setFocusNodeId(node.id)
        if (e.shiftKey || e.metaKey || e.ctrlKey) toggleSelectId(node.id)
        else {
          if (!selected) setSelectedIds([node.id])
          const st = useCanvasGraphStore.getState()
          const nextExpanded = st.expandedIds.filter((id) => id === node.id)
          if (nextExpanded.length !== st.expandedIds.length) st.setExpandedIds(nextExpanded)
          for (const [nid, isOpen] of Object.entries(st.inputPanelOpen)) {
            if (isOpen && nid !== node.id) st.setInputPanelOpen(nid, false)
          }
        }
        onStartDragNode(node.id, e)
      }}
      onMouseUp={() => {
        onFinishWireToNode(node.id)
        onFinishWireToSource(node.id)
      }}
      onContextMenu={(e) => {
        e.preventDefault()
        e.stopPropagation()
        if (!selected) setSelectedIds([node.id])
        onContextMenu(node.id, e)
      }}
    >
      {candidateNum != null && <span className="fc-candidate-badge">{candidateNum}</span>}

      {/* 极简外部顶栏：彩色实心扁平模态图标 + 可点击展合节点名 + 状态/入库定位光点（不展示模型图标与模型名） */}
      <div
        className="fc-node-head"
        onMouseDown={(e) => {
          if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return
          nameDownRef.current = { x: e.clientX, y: e.clientY }
          e.stopPropagation()
          e.preventDefault()
          setFocusNodeId(node.id)
          if (e.shiftKey || e.metaKey || e.ctrlKey) toggleSelectId(node.id)
          else {
            if (!selected) setSelectedIds([node.id])
            const st = useCanvasGraphStore.getState()
            const nextExpanded = st.expandedIds.filter((id) => id === node.id)
            if (nextExpanded.length !== st.expandedIds.length) st.setExpandedIds(nextExpanded)
            for (const [nid, isOpen] of Object.entries(st.inputPanelOpen)) {
              if (isOpen && nid !== node.id) st.setInputPanelOpen(nid, false)
            }
          }
          onStartDragNode(node.id, e)
        }}
        onClick={(e) => {
          if ((e.target as HTMLElement).closest('button')) return
          const d = nameDownRef.current
          nameDownRef.current = null
          if (d && (Math.abs(e.clientX - d.x) > 4 || Math.abs(e.clientY - d.y) > 4)) return
          e.stopPropagation()
          if (nameClickTimerRef.current) window.clearTimeout(nameClickTimerRef.current)
          nameClickTimerRef.current = window.setTimeout(() => {
            nameClickTimerRef.current = undefined
            toggleExpandedId(node.id)
          }, 190)
        }}
        onDoubleClick={(e) => {
          if ((e.target as HTMLElement).closest('button')) return
          e.stopPropagation()
          if (nameClickTimerRef.current) {
            window.clearTimeout(nameClickTimerRef.current)
            nameClickTimerRef.current = undefined
          }
          expandAndFocus('head')
        }}
      >
        <div className="fc-node-title-wrap">
          <span
            className={`fc-node-mod-ico ${
              node.kind === 'DOCUMENT'
                ? 'is-doc'
                : node.kind === 'VIDEO'
                  ? 'is-video'
                  : node.kind === 'AUDIO'
                    ? 'is-audio'
                    : 'is-image'
            }`}
            aria-hidden="true"
          >
            {node.kind === 'DOCUMENT' ? (
              <FlatDocumentModIcon size={15} />
            ) : node.kind === 'VIDEO' ? (
              <FlatVideoModIcon size={15} />
            ) : node.kind === 'AUDIO' ? (
              <FlatAudioModIcon size={15} />
            ) : (
              <FlatImageModIcon size={15} />
            )}
          </span>
          {editingTitle ? (
            <input
              ref={titleInputRef}
              className="fc-node-title-input"
              autoFocus
              value={node.title}
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              onDoubleClick={(e) => e.stopPropagation()}
              onBlur={() => {
                setEditingTitle(false)
                titleUndoPushedRef.current = false
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape' || e.key === 'Enter') {
                  e.stopPropagation()
                  setEditingTitle(false)
                  titleUndoPushedRef.current = false
                }
              }}
              onChange={(e) => {
                const st = useCanvasGraphStore.getState()
                if (!titleUndoPushedRef.current) {
                  st.pushUndo()
                  titleUndoPushedRef.current = true
                }
                st.updateNode(node.id, { title: e.target.value }, { skipUndo: true })
              }}
              placeholder="未命名"
            />
          ) : (
            <span
              className="fc-node-name is-clickable"
              onMouseDown={(e) => {
                if (e.button !== 0) return
                nameDownRef.current = { x: e.clientX, y: e.clientY }
              }}
              onClick={(e) => {
                const d = nameDownRef.current
                nameDownRef.current = null
                if (d && (Math.abs(e.clientX - d.x) > 4 || Math.abs(e.clientY - d.y) > 4)) return
                e.stopPropagation()
                if (nameClickTimerRef.current) {
                  window.clearTimeout(nameClickTimerRef.current)
                  nameClickTimerRef.current = undefined
                }
                titleUndoPushedRef.current = false
                setEditingTitle(true)
              }}
              onDoubleClick={(e) => {
                e.stopPropagation()
              }}
            >
              {node.title || '未命名'}
            </span>
          )}
        </div>

        {(stale || vaultId != null) && (
          <div className="fc-node-head-right">
            {stale && (
              <button
                type="button"
                className="fc-stale-dot-btn"
                title="上游已更新，点击确认重新生成"
                aria-label="上游已更新，重新生成"
                onClick={(e) => {
                  e.stopPropagation()
                  useCanvasUiStore.getState().openConfirm({
                    title: '重新生成节点',
                    message: `「${node.title || '当前节点'}」的上游输入已更新，确认重新生成？`,
                    confirmLabel: '重新生成',
                    onConfirm: () => {
                      void runNode(node.id)
                    },
                  })
                }}
              />
            )}
            {vaultId != null && (
              <button
                type="button"
                className="fc-vault-dot-btn"
                title="在素材库中定位"
                aria-label="在素材库中定位"
                onClick={(e) => {
                  e.stopPropagation()
                  locateInVault(vaultId)
                }}
              />
            )}
          </div>
        )}
      </div>

      {/* 1. 无框画幅视口壳层（左侧唯一统一接入圆点 + 右侧输出圆点，对称居中；四角同心圆弧伸缩手柄） */}
      <div className="fc-viewport-shell">
        <NodeResizeCorners
          nodeId={node.id}
          nodeX={node.x}
          nodeY={node.y}
          nodeW={computedWidth}
          mode="aspect"
          aspectRatio={toolAspectRatio}
          cornerRadius={20}
          minW={node.kind === 'AUDIO' ? 300 : balancedMinW}
          maxW={node.kind === 'AUDIO' ? 1100 : balancedMaxW}
          tone="light"
        />
        <span
          className={`fc-port-in ${allBoundNodes.length > 0 ? 'is-bound' : ''} ${
            wireHighlight === 'compat' ? 'is-wire-ready' : ''
          }`}
          data-port="in"
          onMouseDown={(e) => {
            if (e.button !== 0) return
            e.stopPropagation()
            e.preventDefault()
            onStartWireFromInPort(node.id, undefined, e)
          }}
          onMouseUp={(e) => {
            e.stopPropagation()
            onFinishWireToNode(node.id)
          }}
        />
        <span
          className={`fc-port-out ${wireHighlight === 'compat' ? 'is-wire-ready' : ''}`}
          data-port="out"
          onMouseDown={(e) => {
            if (e.button !== 0) return
            e.stopPropagation()
            e.preventDefault()
            onStartWireFromNode(node.id, e)
          }}
          onMouseUp={(e) => {
            e.stopPropagation()
            onFinishWireToSource(node.id)
          }}
        />

        <div
          className={`fc-viewport ${isOutpaintStage ? 'is-outpaint-stage' : ''} ${
            isCropStage ? 'is-crop-stage' : ''
          } ${isRelightStage ? 'is-relight-stage' : ''}`}
          style={viewportAspectStyle}
          onMouseDown={(e) => {
            if (e.button === 0) vpDownRef.current = { x: e.clientX, y: e.clientY }
          }}
          onClick={(e) => {
            if (
              node.kind !== 'VIDEO' ||
              !mediaUrl ||
              isProcExpanded ||
              drawTool ||
              (e.target as HTMLElement).closest(
                'button, input, textarea, select, .fc-video-mini-bar, .fc-port-in, .fc-port-out, .fc-outpaint-stage, .fc-crop-stage, .fc-relight-stage, .fc-proc-overlay.is-drawing',
              )
            ) {
              vpDownRef.current = null
              return
            }
            const d = vpDownRef.current
            vpDownRef.current = null
            if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4) return
            if (!shouldMountLiveVideo) {
              if (videoIdleTimerRef.current != null) {
                window.clearTimeout(videoIdleTimerRef.current)
                videoIdleTimerRef.current = null
              }
              autoPlayOnMountRef.current = true
              setVideoActive(true)
              return
            }
            const v = videoRef.current
            if (!v) return
            if (v.paused) void v.play().catch(() => {})
            else v.pause()
          }}
          onDoubleClick={(e) => {
            if (
              (e.target as HTMLElement).closest(
                'button, input, textarea, select, .fc-outpaint-stage, .fc-crop-stage, .fc-relight-stage, .fc-proc-overlay.is-drawing, .fc-audio-player',
              )
            ) {
              return
            }
            e.stopPropagation()
            expandAndFocus('viewport')
          }}
        >
          {showIndexBadges && handleNum != null && <span className="fc-handle-badge">#{handleNum}</span>}

          {isOutpaintStage ? (
            <FlowOutpaintViewportStage
              node={node}
              imageUrl={stageMediaUrl}
              imageTitle={stageMediaTitle}
              srcNaturalSize={srcNaturalSize}
              onSrcNaturalSize={setSrcNaturalSize}
              onUpdateExtra={updateExtraBatch}
            />
          ) : isCropStage ? (
            <FlowCropViewportStage
              node={node}
              imageUrl={stageMediaUrl}
              imageTitle={stageMediaTitle}
              srcNaturalSize={srcNaturalSize}
              smartTrack={node.kind === 'VIDEO' ? Boolean(extra.smartTrack ?? true) : false}
              onSrcNaturalSize={setSrcNaturalSize}
              onUpdateExtra={updateExtraBatch}
            />
          ) : isRelightStage ? (
            <FlowRelightViewportStage
              lights={effectiveRelightLights}
              activeLightId={effectiveActiveRelightId}
              imageUrl={stageMediaUrl}
              imageTitle={stageMediaTitle}
              srcNaturalSize={srcNaturalSize}
              onSrcNaturalSize={setSrcNaturalSize}
              onSelectLight={setActiveRelightId}
              onLiveUpdateLight={handleLiveUpdateRelight}
              onCommitLight={handleCommitRelight}
            />
          ) : cullMedia ? (
            <div className="fc-placeholder">
              <span className="fc-placeholder-ring" aria-hidden="true" />
            </div>
          ) : mediaUrl && node.kind === 'VIDEO' ? (
            shouldMountLiveVideo ? (
              <video
                ref={videoRef}
                className="fc-media"
                src={mediaUrl}
                poster={videoPoster?.posterUrl || undefined}
                muted
                loop
                playsInline
                preload="metadata"
                draggable={false}
                style={processPreviewStyle}
                onPlay={() => {
                  if (videoIdleTimerRef.current != null) {
                    window.clearTimeout(videoIdleTimerRef.current)
                    videoIdleTimerRef.current = null
                  }
                }}
                onPause={() => {
                  if (!videoPoster?.posterUrl || isProcExpanded || drawTool) return
                  if (videoIdleTimerRef.current != null) window.clearTimeout(videoIdleTimerRef.current)
                  videoIdleTimerRef.current = window.setTimeout(() => {
                    videoIdleTimerRef.current = null
                    if (videoRef.current?.paused) setVideoActive(false)
                  }, 2400)
                }}
                onLoadedMetadata={(e) => {
                  const v = e.currentTarget
                  if (v.videoWidth > 0 && v.videoHeight > 0) {
                    setSrcNaturalSize({ w: v.videoWidth, h: v.videoHeight })
                  }
                  if (Number.isFinite(v.duration) && v.duration > 0) {
                    const rounded = Number(v.duration.toFixed(2))
                    if (node.mediaDurationSec !== rounded) {
                      useCanvasGraphStore.getState().updateNode(node.id, { mediaDurationSec: rounded }, { skipUndo: true })
                    }
                  }
                }}
              />
            ) : videoPoster?.posterUrl ? (
              <img
                className="fc-media"
                src={videoPoster.posterUrl}
                alt={node.title}
                decoding="async"
                draggable={false}
                style={processPreviewStyle}
              />
            ) : (
              <div className="fc-placeholder">
                <span className="fc-placeholder-ring" aria-hidden="true" />
              </div>
            )
          ) : mediaUrl && node.kind === 'AUDIO' ? (
            <AudioInlinePlayer
              nodeId={node.id}
              src={mediaUrl}
              markInSec={node.markInSec}
              markOutSec={node.markOutSec}
            />
          ) : mediaUrl ? (
            <img
              className="fc-media"
              src={mediaUrl}
              alt={node.title}
              loading="lazy"
              decoding="async"
              draggable={false}
              style={processPreviewStyle}
              onLoad={(e) => {
                const im = e.currentTarget
                if (im.naturalWidth > 0 && im.naturalHeight > 0) {
                  setSrcNaturalSize({ w: im.naturalWidth, h: im.naturalHeight })
                }
              }}
            />
          ) : procSrcUrl ? (
            <>
              {node.kind === 'VIDEO' ? (
                <video
                  className="fc-media"
                  src={procSrcUrl}
                  muted
                  loop
                  playsInline
                  preload="metadata"
                  draggable={false}
                  style={processPreviewStyle}
                  onLoadedMetadata={(e) => {
                    const v = e.currentTarget
                    if (v.videoWidth > 0 && v.videoHeight > 0) {
                      setSrcNaturalSize({ w: v.videoWidth, h: v.videoHeight })
                    }
                  }}
                />
              ) : (
                <img
                  className="fc-media"
                  src={procSrcUrl}
                  alt={processSourcePreview?.title || node.title}
                  loading="lazy"
                  decoding="async"
                  draggable={false}
                  style={processPreviewStyle}
                  onLoad={(e) => {
                    const im = e.currentTarget
                    if (im.naturalWidth > 0 && im.naturalHeight > 0) {
                      setSrcNaturalSize({ w: im.naturalWidth, h: im.naturalHeight })
                    }
                  }}
                />
              )}
            </>
          ) : (
            <div className="fc-empty-frame">
              <EmptyFrameGlyph kind={node.kind} />
              <span className="fc-empty-frame-spec tabular">
                {node.kind === 'AUDIO'
                  ? 'AUDIO'
                  : node.kind === 'VIDEO'
                    ? `${mediaRatio(node.params?.ratio).label}${node.params?.durationSec ? ` · ${node.params.durationSec}s` : ''}`
                    : mediaRatio(node.params?.ratio).label}
              </span>
            </div>
          )}

          {/* 处理节点原位空间标注叠加层（涂抹 / 框选 / 标点 + 反选） */}
          {isProc && (
            <FlowProcessViewportOverlay
              node={node}
              isExpanded={expanded}
              drawTool={drawTool}
              brushSize={brushSize}
              hoveredAnnotN={hoveredAnnotN}
              invertMask={editInvertMask}
              onAddAnnotation={handleAddAnnotation}
              onDeleteAnnotation={handleDeleteAnnotation}
              onHoverAnnotation={setHoveredAnnotN}
              onToggleInvertMask={handleToggleInvertMask}
            />
          )}

          {/* 卡片内部底部极简发光进度条（仅挂载真视频后渲染，零外部高度） */}
          {shouldMountLiveVideo && !isProcExpanded && !drawTool && (
            <VideoInlineScrubber
              nodeId={node.id}
              videoRef={videoRef}
              markInSec={node.markInSec}
              markOutSec={node.markOutSec}
              minimal
            />
          )}

          {/* 媒体右下角悬浮预览钮：图片与视频统一使用两圆顶角放大图标 */}
          {mediaUrl && (node.kind === 'IMAGE' || node.kind === 'VIDEO') && !drawTool && (
            <button
              type="button"
              className="fc-node-preview-fab"
              title="大图预览"
              aria-label="大图预览"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation()
                openHeroPreview(node.id)
              }}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M13.8 4.2h3.4A2.6 2.6 0 0 1 19.8 6.8v3.4"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d="M10.2 19.8H6.8a2.6 2.6 0 0 1-2.6-2.6v-3.4"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
          )}

          {/* 极简光学曝光进尺 */}
          {isRunning && (
            <div className="fc-running-overlay">
              <span className="fc-running-pct tabular">{Math.round(node.progress || 12)}%</span>
              <div className="fc-prog-bar">
                <div className="fc-prog-fill" style={{ width: `${Math.round(node.progress || 12)}%` }} />
              </div>
              <button
                type="button"
                className="fc-running-cancel"
                title="取消"
                aria-label="取消"
                onClick={(e) => {
                  e.stopPropagation()
                  void cancelNodeRun(node.id)
                }}
              >
                <SculptCloseIcon size={12} />
              </button>
            </div>
          )}

          {/* 错误重试层 */}
          {node.status === 'error' && !isRunning && (
            <div className="fc-error-overlay">
              <div>{node.errorMsg || '生成失败'}</div>
              <button
                type="button"
                className="fc-mini-pill is-on"
                onClick={(e) => {
                  e.stopPropagation()
                  void runNode(node.id)
                }}
              >
                <SculptUndoIcon size={11} />
                <span>重试</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 2. 展开面板全部挂载到屏幕空间 Portal 浮层（scale=1 固定舒适像素、零碰撞面积、不撑大分组框） */}
      {(isProcExpanded && activeSub) || (!isProc && expanded && node.params) ? (
        <ScreenSpaceNodeOverlay
          nodeId={node.id}
          nodeX={node.x}
          nodeY={node.y}
          nodeW={computedWidth}
          isProc={isProc}
          vaultDrawerOpen={vaultDrawerOpen}
          timelineOpen={timelineOpen}
          timelineHeight={timelineHeight}
          onSideFlipChange={setSideFlippedLeft}
          procRail={
            isProcExpanded && activeSub ? (
              <FlowProcessToolRail
                toolId={node.toolId || toolId}
                activeSubId={activeSub.id}
                onSelectSubTool={(sub) => selectProcessSubTool(node.id, sub)}
              />
            ) : undefined
          }
          procPanel={
            isProcExpanded && activeSub ? (
              <FlowProcessInspectorPanel
                node={node}
                upstream={upstreamNodes}
                subTool={activeSub}
                sideLeft={sideFlippedLeft}
                srcNaturalSize={srcNaturalSize}
                relightLights={effectiveRelightLights}
                activeRelightId={effectiveActiveRelightId}
                onSelectRelight={setActiveRelightId}
                onReplaceRelightLights={handleReplaceRelightLights}
                onLiveUpdateRelight={handleLiveUpdateRelight}
                onCommitRelight={handleCommitRelight}
                onAnimateRelightTo={handleAnimateRelightTo}
                drawTool={drawTool}
                onToggleDrawTool={(t) => setDrawTool((prev) => (prev === t ? null : t))}
                onHoverAnnotation={setHoveredAnnotN}
                onPromptChange={handleEditPromptChange}
                onUpdateParams={(patch) => updateNodeParams(node.id, patch)}
                onUpdateExtra={updateExtraBatch}
                onPickRefItem={handlePickComposerRef}
                onAddCanvasNode={(picked) => connectEdge(picked.id, node.id)}
                onAddMaterial={(mat) => void bindVaultMaterialToSlot(mat)}
                onRemoveUpstream={removeUpstreamConnection}
                outpaintInfo={
                  outpaintResolved
                    ? {
                        isDefault: outpaintResolved.isDefault,
                        hasExpansion: outpaintResolved.analysis.hasExpansion,
                        expandAreaPct: outpaintResolved.analysis.expandAreaPct,
                        scaleFactor: outpaintResolved.analysis.scaleFactor,
                      }
                    : null
                }
                cropInfo={
                  cropResolved
                    ? {
                        isDefault: cropResolved.isDefault,
                        outPx: cropResolved.outPx,
                      }
                    : null
                }
                onResetOutpaint={handleResetOutpaint}
                onResetCrop={handleResetCrop}
                onSubmitRun={() => {
                  if (!isRunning) void runNode(node.id)
                }}
              />
            ) : undefined
          }
          procBottomDock={
            isProcExpanded && activeSub ? (
              <FlowProcessBottomDock
                drawTool={drawTool}
                brushSize={brushSize}
                annotationCount={editAnnotations.length}
                areaAnnotationCount={areaAnnotationCount}
                invertMask={editInvertMask}
                onSetDrawTool={setDrawTool}
                onSetBrushSize={setBrushSize}
                onToggleInvertMask={handleToggleInvertMask}
                onUndoAnnotation={handleUndoAnnotation}
                onClearAnnotations={handleClearAnnotations}
              />
            ) : undefined
          }
          paramsDrawer={
            !isProc && expanded && node.params ? (
              <div
                className={`fc-params-drawer is-portal ${sideFlippedLeft ? 'is-side-left' : ''}`}
                onClick={(e) => e.stopPropagation()}
                onMouseDown={(e) => e.stopPropagation()}
              >
                <div className="fc-prompt-box">
                  {(() => {
                    const modelVideoMode =
                      node.toolId === 'video.generate'
                        ? resolveVideoModeForSpec(
                            node.params.mode,
                            getModelParamSpec(node.params.model, 'VIDEO'),
                          )
                        : undefined
                    const effectiveAccepts =
                      node.toolId === 'image.generate' ||
                      node.toolId === 'video.generate' ||
                      node.toolId === 'audio.tts'
                        ? getAcceptedRefModalitiesForModel(node.params.model, node.kind, modelVideoMode)
                        : getAllowedRefModalities(node) || ['IMAGE', 'VIDEO', 'AUDIO']
                    return (
                      <>
                        <FlowUnifiedInputStrip
                          nodeId={node.id}
                          upstreams={upstreamNodes}
                          allNodes={allNodes}
                          vaultMaterials={materials}
                          accepts={effectiveAccepts}
                          videoMode={modelVideoMode}
                          onAddCanvasNode={(picked) => connectEdge(picked.id, node.id)}
                          onAddMaterial={(mat) => void bindVaultMaterialToSlot(mat)}
                          onRemoveUpstream={removeUpstreamConnection}
                          onClickInsertRef={(srcNode) =>
                            setInsertRefTrigger((prev) => ({ seq: (prev?.seq || 0) + 1, nodeId: srcNode.id }))
                          }
                          trailingAction={
                            node.kind === 'IMAGE' || node.kind === 'VIDEO' ? (
                              <button
                                type="button"
                                className={`fc-aperture-btn ${selectedAgentRefIds.length > 0 ? 'is-active' : ''}`}
                                title="导演空间 · 镜头 · 运镜 · 布光 · 影调"
                                aria-label="打开导演空间"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  setRefMenuOpen(true)
                                }}
                              >
                                <SculptApertureIcon size={17} />
                              </button>
                            ) : undefined
                          }
                        />
                        {!PROMPTLESS_TOOLS.has(toolId) && (
                          <div className="fc-prompt-editor-wrap">
                            <FlowToolComposer
                              nodeId={node.id}
                              value={node.params.prompt || ''}
                              placeholder={
                                toolId === 'audio.tts' || node.kind === 'AUDIO'
                                  ? '输入配音台词…'
                                  : '输入你的提示词，键入 @ 引用素材或 / 装载技能…'
                              }
                              refs={node.params.refs || []}
                              skills={toolId === 'audio.tts' || node.kind === 'AUDIO' ? [] : node.params.skills || []}
                              upstreams={upstreamNodes}
                              allowedModalities={effectiveAccepts}
                              disableSkills={toolId === 'audio.tts' || node.kind === 'AUDIO'}
                              hasCornerButton={false}
                              onChange={(next) => updateNodeParams(node.id, { prompt: next }, { skipUndo: true })}
                              onSkillsChange={(next) => updateNodeParams(node.id, { skills: next })}
                              onPickRefItem={handlePickComposerRef}
                              insertRefTrigger={insertRefTrigger}
                              onSubmitRun={() => {
                                if (!isRunning && isBackendRunnable) void runNode(node.id)
                              }}
                            />
                          </div>
                        )}
                      </>
                    )
                  })()}

                  <div className="fc-prompt-foot">
                    <div className="fc-params-controls">
                      {availableModels.length > 0 && (
                        <FlowModelPicker
                          value={node.params.model}
                          models={availableModels}
                          currentParams={node.params}
                          onSelect={(patch) => updateNodeParams(node.id, patch)}
                        />
                      )}

                      {(node.kind === 'IMAGE' || node.kind === 'VIDEO') && (
                        <FlowMediaSettingsPopover
                          kind={node.kind === 'VIDEO' ? 'video' : 'image'}
                          params={node.params}
                          onUpdate={(patch) => updateNodeParams(node.id, patch)}
                        />
                      )}
                    </div>

                    <button
                      type="button"
                      className="fc-run-pill"
                      disabled={isRunning || !isBackendRunnable}
                      title="生成 (Ctrl+Enter)"
                      aria-label="生成"
                      onClick={() => void runNode(node.id)}
                    >
                      <SculptPlayIcon size={12} />
                    </button>
                  </div>
                </div>
              </div>
            ) : undefined
          }
        />
      ) : null}

      {/* 复用首页 6 类固定专业影视术语二级界面（按需懒加载，不阻塞画布首屏） */}
      {refMenuOpen && (
        <Suspense fallback={null}>
          <LazyHomeAgentRefMenu
            open={refMenuOpen}
            activeGroup={refMenuGroup}
            onGroupChange={setRefMenuGroup}
            initialDetailPresetId={null}
            selectedIds={selectedAgentRefIds}
            onTogglePreset={(presetId) => void handleToggleAgentPreset(presetId)}
            userRefUrls={upstreamUrls}
            onToggleDemoAsUserRef={(ref) => void handleToggleDemoRef(ref)}
            onClose={() => setRefMenuOpen(false)}
          />
        </Suspense>
      )}
    </div>
  )
}

export default memo(DarkroomToolNode)
