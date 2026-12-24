import { useEffect, useMemo, useRef, useState } from 'react'
import { resolveMediaUrl } from '../../../lib/mediaUrl'
import {
  findToolById,
  isProcessTool,
  resolveProcessSubTool,
} from '../../workspace/atomicTools'
import { resolveCropState } from '../../workspace/cropMath'
import {
  isMediaGenTool,
  isPortraitSideParams,
  mediaAspectCss,
} from '../../workspace/mediaRatios'
import {
  ModelBrandIcon,
  findModelCatalogItem,
  getModelsForTool,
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
import HomeAgentRefMenu from '../../home/HomeAgentRefMenu'
import { AGENT_REF_MAP, formatAgentRefSnippet, type AgentRefGroupKey, type HomeUserRef } from '../../home/homeData'
import '../../home/home.css'
import { useCanvasFlowStore } from '../stores/canvasFlowStore'
import { useCanvasGraphStore } from '../stores/canvasGraphStore'
import { useCanvasUiStore } from '../stores/canvasUiStore'
import { useCanvasVaultStore } from '../stores/canvasVaultStore'
import type { FlowCanvasNode } from '../types'
import { getVaultPointerId, resolveFlowInputBindings } from '../utils/nodeDerivation'
import {
  FlowMediaSettingsPopover,
  FlowModelPicker,
  FlowSlotVaultPicker,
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
import {
  SculptApertureIcon,
  SculptChevronIcon,
  SculptCloseIcon,
  SculptPlayIcon,
  SculptPlugIcon,
  SculptUndoIcon,
} from './FlowSculptIcons'
import FlowToolComposer, { type FlowRefPickItem } from './FlowToolComposer'

interface Props {
  node: FlowCanvasNode
  isDragging?: boolean
  wireHighlight?: 'compat' | 'dim' | null
  onStartDragNode: (nodeId: string, e: React.MouseEvent) => void
  onStartWireFromNode: (nodeId: string, e: React.MouseEvent) => void
  onStartWireFromInPort: (nodeId: string, slotKey: string | undefined, e: React.MouseEvent) => void
  onFinishWireToNode: (toNodeId: string, slotKey?: string) => void
  onFinishWireToSource: (fromNodeId: string) => void
  onContextMenu: (nodeId: string, e: React.MouseEvent) => void
}

const PROMPTLESS_TOOLS = new Set(['audio.process'])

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

export default function DarkroomToolNode({
  node,
  isDragging = false,
  wireHighlight = null,
  onStartDragNode,
  onStartWireFromNode,
  onStartWireFromInPort,
  onFinishWireToNode,
  onFinishWireToSource,
  onContextMenu,
}: Props) {
  const {
    nodes,
    edges,
    selectedIds,
    expandedIds,
    inputPanelOpen,
    setSelectedIds,
    toggleSelectId,
    toggleExpandedId,
    setInputPanelOpen,
    updateNodeParams,
    selectProcessSubTool,
    unbindSlotSource,
    addSourceFromMaterial,
    addEphemeralSourceNode,
    connectEdge,
    runNode,
    cancelNodeRun,
    requestCamera,
    framedPulse,
  } = useCanvasGraphStore()
  const {
    showIndexBadges,
    stickyHandleByNodeId,
    candidateBadges,
    dangerPreviewIds,
    readyRunIds,
    searchHighlightIds,
    recordPointerHover,
    setFocusNodeId,
  } = useCanvasFlowStore()
  const { materials, materializeLocalAssetUrl } = useCanvasVaultStore()
  const { openHeroPreview, locateInVault, setHoveredNodeId } = useCanvasUiStore()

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
  const relightTweenRef = useRef<number | null>(null)
  const relightLightsRef = useRef<RelightLight[]>([])
  const nameDownRef = useRef<{ x: number; y: number } | null>(null)
  const nameClickTimerRef = useRef<number | undefined>(undefined)

  const selected = selectedIds.includes(node.id)
  const expanded = expandedIds.includes(node.id)
  const inputsOpen = Boolean(inputPanelOpen[node.id])
  const isDanger = dangerPreviewIds.includes(node.id)
  const isReadyRun = readyRunIds.includes(node.id)
  const isSearchHit = searchHighlightIds.includes(node.id)
  const isRunning = node.status === 'running'
  const vaultId = getVaultPointerId(node)
  const isFramedPulse = framedPulse?.kind === 'node' && framedPulse.ids.includes(node.id)
  const handleNum = stickyHandleByNodeId[node.id]
  const candidateNum = candidateBadges[node.id]

  const toolDef = node.toolId ? findToolById(node.toolId) : undefined
  const toolId = toolDef?.id || node.toolId || 'image.generate'
  const isProc = isProcessTool(node.toolId)
  const activeSub = isProc ? resolveProcessSubTool(node.toolId, node.params?.extra?.subTool) : null
  const isProcExpanded = Boolean(isProc && expanded && activeSub)
  const isSideParams = Boolean(!isProc && expanded && isPortraitSideParams(node.toolId, node.params?.ratio))

  const isOutpaintStage = Boolean(isProcExpanded && activeSub?.id === 'outpaint' && node.kind === 'IMAGE')
  const isCropStage = Boolean(isProcExpanded && activeSub?.id === 'crop')
  const isRelightStage = Boolean(isProcExpanded && activeSub?.id === 'relight' && node.kind === 'IMAGE')

  const upstreamNodes = useMemo(() => {
    const ids = edges.filter((e) => e.to === node.id).map((e) => e.from)
    return ids
      .map((id) => nodes.find((n) => n.id === id))
      .filter((n): n is FlowCanvasNode => Boolean(n))
  }, [edges, nodes, node.id])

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

  // 处理节点尚未生成产物时，自动把首个接入的上游媒体回显在视口中供直接交互编辑
  const processSourcePreview = useMemo(() => {
    if (!isProc || (node.status === 'done' && node.outputUrl)) return null
    const primary = bindings[0]?.nodes?.[0] || upstreamNodes.find((u) => Boolean(u.outputUrl))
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

  // 绘制模式下按 Esc 优先退出绘制态
  useEffect(() => {
    if (!drawTool) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setDrawTool(null)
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
      node.toolId === 'video.process') &&
    (!modelItem || modelItem.backendReady === true || isProc)

  const mediaUrl = node.outputUrl ? resolveMediaUrl(node.outputUrl) : ''
  const procSrcUrl = processSourcePreview?.outputUrl ? resolveMediaUrl(processSourcePreview.outputUrl) : ''
  const processPreviewStyle = isProc ? buildProcessPreviewStyle(node, expanded) : undefined

  // 节点宽度：处理节点展开时给予舒适的 520px 工作室宽幅，竖屏生成节点收敛为 336px，其余维持默认宽度
  const computedWidth = (() => {
    if (isProc && expanded) return Math.max(node.w || 412, 520)
    if (isSideParams) return 336
    return node.w || 412
  })()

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
    const existing = nodes.find((n) => getVaultPointerId(n) === mat.id)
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

  const handleToggleAgentPreset = (presetId: string) => {
    const preset = AGENT_REF_MAP.get(presetId)
    if (!preset || !node.params) return
    let nextPrompt = node.params.prompt || ''
    const isOn = selectedAgentRefIds.includes(presetId)
    let nextIds: string[]
    if (isOn) {
      nextIds = selectedAgentRefIds.filter((id) => id !== presetId)
      nextPrompt = removePromptSnippet(nextPrompt, formatAgentRefSnippet(preset))
    } else {
      const sameGroup = selectedAgentRefIds.filter((id) => AGENT_REF_MAP.get(id)?.group === preset.group)
      for (const oldId of sameGroup) {
        const oldPreset = AGENT_REF_MAP.get(oldId)
        if (oldPreset) nextPrompt = removePromptSnippet(nextPrompt, formatAgentRefSnippet(oldPreset))
      }
      nextIds = [...selectedAgentRefIds.filter((id) => !sameGroup.includes(id)), presetId]
      nextPrompt = appendPromptSnippet(nextPrompt, formatAgentRefSnippet(preset))
    }
    updateNodeParams(node.id, {
      prompt: nextPrompt,
      extra: { ...(node.params.extra || {}), agentRefIds: nextIds },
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
    if (hadInputOpen || !wasExpanded) {
      window.requestAnimationFrame(() => window.requestAnimationFrame(fire))
    } else {
      fire()
    }
  }

  const viewportAspectStyle =
    !isProc && isMediaGenTool(toolId) && node.params?.ratio
      ? { aspectRatio: mediaAspectCss(node.params.ratio) }
      : undefined

  return (
    <div
      id={`fcnode_${node.id}`}
      className={`fc-node is-tool ${selected ? 'is-selected' : ''} ${expanded ? 'is-expanded' : ''} ${
        isSideParams ? 'is-side-params' : ''
      } ${isProcExpanded ? 'is-process-expanded' : ''} ${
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
            'button, input, textarea, select, [contenteditable], .fc-port-out, .fc-port-in, .fc-video-tl, .fc-proc-rail, .fc-proc-panel, .fc-proc-bottom-dock, .fc-proc-overlay, .fc-outpaint-stage, .fc-crop-stage, .fc-relight-stage',
          )
        ) {
          return
        }
        e.stopPropagation()
        e.preventDefault()
        setFocusNodeId(node.id)
        if (e.shiftKey || e.metaKey || e.ctrlKey) toggleSelectId(node.id)
        else if (!selected) setSelectedIds([node.id])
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

      {/* 极简外部顶栏：原厂模型 Logo + 可点击展合节点名 + 入库定位光点 */}
      <div
        className="fc-node-head"
        onMouseDown={(e) => {
          if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return
          nameDownRef.current = { x: e.clientX, y: e.clientY }
          e.stopPropagation()
          e.preventDefault()
          setFocusNodeId(node.id)
          if (e.shiftKey || e.metaKey || e.ctrlKey) toggleSelectId(node.id)
          else if (!selected) setSelectedIds([node.id])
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
          <ModelBrandIcon vendor={modelItem?.vendor} modelId={node.params?.model} size={15} />
          <span className="fc-node-name is-clickable">{node.title}</span>
        </div>

        <div className="fc-node-head-right">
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
          <span className="fc-node-meta">
            {activeSub?.isLocal ? '本地' : modelItem?.shortName || modelItem?.name || ''}
          </span>
        </div>
      </div>

      {/* 1. 无框画幅视口壳层（处理节点展开自动切入 扩图 / 裁切 / 3D重打光 / 原位标注 交互舞台） */}
      <div className="fc-viewport-shell">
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
          onDoubleClick={(e) => {
            if (
              (e.target as HTMLElement).closest(
                'button, input, textarea, select, .fc-outpaint-stage, .fc-crop-stage, .fc-relight-stage, .fc-proc-overlay.is-drawing',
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
          ) : mediaUrl && node.kind === 'VIDEO' ? (
            <video
              className="fc-media"
              src={mediaUrl}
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
          ) : mediaUrl ? (
            <img
              className="fc-media"
              src={mediaUrl}
              alt={node.title}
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
              <span className="fc-vp-src-pill">底图预览</span>
            </>
          ) : (
            <div className="fc-placeholder">
              <span className="fc-placeholder-ring" aria-hidden="true" />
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

      {/* 2. 接入参数栏 */}
      <div className="fc-inputs">
        <button
          type="button"
          className="fc-inputs-head"
          onClick={(e) => {
            e.stopPropagation()
            setInputPanelOpen(node.id, !inputsOpen)
          }}
        >
          {!inputsOpen && (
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
          )}

          <SculptPlugIcon size={13} active={allBoundNodes.length > 0} className="fc-inputs-ico" />
          <span className="fc-inputs-label">接入</span>

          <div className="fc-inputs-preview">
            {allBoundNodes.slice(0, 4).map((u) => (
              <span key={u.id} className="fc-inputs-mini-thumb" title={u.title}>
                {u.outputUrl && u.kind === 'VIDEO' ? (
                  <video src={resolveMediaUrl(u.outputUrl)} muted playsInline />
                ) : u.outputUrl ? (
                  <img src={resolveMediaUrl(u.outputUrl)} alt="" />
                ) : (
                  <span>{u.title.slice(0, 1)}</span>
                )}
              </span>
            ))}
            {allBoundNodes.length > 4 && (
              <span className="fc-inputs-more tabular">+{allBoundNodes.length - 4}</span>
            )}
          </div>

          <SculptChevronIcon size={12} dir={inputsOpen ? 'up' : 'down'} className="fc-inputs-chev" />
        </button>

        {inputsOpen && (
          <div className="fc-inputs-body">
            {bindings.map((b) => (
              <div
                key={b.param.key}
                className="fc-input-row"
                onMouseUp={(e) => {
                  e.stopPropagation()
                  onFinishWireToNode(node.id, b.param.key)
                }}
              >
                <span
                  className={`fc-port-in ${b.nodes.length > 0 ? 'is-bound' : ''} ${
                    wireHighlight === 'compat' ? 'is-wire-ready' : ''
                  }`}
                  data-port="in"
                  data-slot={b.param.key}
                  onMouseDown={(e) => {
                    if (e.button !== 0) return
                    e.stopPropagation()
                    e.preventDefault()
                    onStartWireFromInPort(node.id, b.param.key, e)
                  }}
                  onMouseUp={(e) => {
                    e.stopPropagation()
                    onFinishWireToNode(node.id, b.param.key)
                  }}
                />
                <span className="fc-input-name">{b.param.label}</span>
                <div className="fc-input-slots">
                  {b.nodes.map((u) => (
                    <div key={u.id} className="fc-input-thumb" title={u.title}>
                      {u.outputUrl && u.kind === 'VIDEO' ? (
                        <video src={resolveMediaUrl(u.outputUrl)} muted playsInline />
                      ) : u.outputUrl ? (
                        <img src={resolveMediaUrl(u.outputUrl)} alt={u.title} />
                      ) : (
                        <span className="fc-input-thumb-txt">{u.title.slice(0, 2)}</span>
                      )}
                      <button
                        type="button"
                        className="fc-input-thumb-rm"
                        aria-label="解除"
                        onClick={(e) => {
                          e.stopPropagation()
                          unbindSlotSource(node.id, b.param.key, u.id)
                        }}
                      >
                        <SculptCloseIcon size={9} />
                      </button>
                    </div>
                  ))}
                  <FlowSlotVaultPicker
                    accepts={[b.param.modality]}
                    vaultMaterials={materials}
                    canvasNodes={nodes}
                    excludeNodeIds={new Set([node.id, ...b.nodes.map((x) => x.id)])}
                    onPickCanvasNode={(picked) => connectEdge(picked.id, node.id, b.param.key)}
                    onPickMaterial={(mat) => void bindVaultMaterialToSlot(mat, b.param.key)}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 3A. 处理节点三段式编辑工作室（左工具细栏 + 右动态属性栏 + 底外置执行/绘制浮栏） */}
      {isProcExpanded && activeSub && (
        <>
          <FlowProcessToolRail
            toolId={node.toolId || toolId}
            activeSubId={activeSub.id}
            onSelectSubTool={(sub) => {
              selectProcessSubTool(node.id, sub)
              window.requestAnimationFrame(() =>
                window.requestAnimationFrame(() => {
                  requestCamera({ kind: 'focus', nodeIds: [node.id] })
                }),
              )
            }}
          />

          <FlowProcessInspectorPanel
            node={node}
            upstream={upstreamNodes}
            subTool={activeSub}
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
            onBindMaterial={(key, mat) => void bindVaultMaterialToSlot(mat, key)}
            onBindCanvasNode={(key, srcId) => connectEdge(srcId, node.id, key)}
            onUnbindInput={(key, srcId) => unbindSlotSource(node.id, key, srcId)}
            onSubmitRun={() => {
              if (!isRunning) void runNode(node.id)
            }}
          />

          <FlowProcessBottomDock
            node={node}
            subTool={activeSub}
            drawTool={drawTool}
            brushSize={brushSize}
            annotationCount={editAnnotations.length}
            areaAnnotationCount={areaAnnotationCount}
            invertMask={editInvertMask}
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
            onSetDrawTool={setDrawTool}
            onSetBrushSize={setBrushSize}
            onToggleInvertMask={handleToggleInvertMask}
            onUndoAnnotation={handleUndoAnnotation}
            onClearAnnotations={handleClearAnnotations}
            onResetOutpaint={handleResetOutpaint}
            onResetCrop={handleResetCrop}
            onRun={() => void runNode(node.id)}
          />
        </>
      )}

      {/* 3B. 普通工具节点提示词输入区（承袭旧版无内框一体化布局，竖屏自动侧置右侧，暗房质感升级） */}
      {!isProc && expanded && node.params && (
        <div
          className="fc-params-drawer"
          onClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <div className="fc-prompt-box">
            {!PROMPTLESS_TOOLS.has(toolId) && (
              <div className="fc-prompt-editor-wrap">
                <FlowToolComposer
                  nodeId={node.id}
                  value={node.params.prompt || ''}
                  placeholder="输入你的提示词，键入 @ 引用素材…"
                  refs={node.params.refs || []}
                  skills={node.params.skills || []}
                  upstreams={upstreamNodes}
                  allowedModalities={getAllowedRefModalities(node)}
                  hasCornerButton={node.kind === 'IMAGE' || node.kind === 'VIDEO'}
                  onChange={(next) => updateNodeParams(node.id, { prompt: next }, { skipUndo: true })}
                  onSkillsChange={(next) => updateNodeParams(node.id, { skills: next })}
                  onPickRefItem={handlePickComposerRef}
                  onSubmitRun={() => {
                    if (!isRunning && isBackendRunnable) void runNode(node.id)
                  }}
                />

                {(node.kind === 'IMAGE' || node.kind === 'VIDEO') && (
                  <button
                    type="button"
                    className={`fc-aperture-btn ${selectedAgentRefIds.length > 0 ? 'is-active' : ''}`}
                    title="镜头 · 运镜 · 布光 · 影调"
                    aria-label="打开影视术语库"
                    onClick={(e) => {
                      e.stopPropagation()
                      setRefMenuOpen(true)
                    }}
                  >
                    <SculptApertureIcon size={14} />
                  </button>
                )}
              </div>
            )}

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
      )}

      {/* 复用首页 6 类固定专业影视术语二级界面 */}
      {refMenuOpen && (
        <HomeAgentRefMenu
          open={refMenuOpen}
          activeGroup={refMenuGroup}
          onGroupChange={setRefMenuGroup}
          initialDetailPresetId={null}
          selectedIds={selectedAgentRefIds}
          onTogglePreset={handleToggleAgentPreset}
          userRefUrls={upstreamUrls}
          onToggleDemoAsUserRef={(ref) => void handleToggleDemoRef(ref)}
          onClose={() => setRefMenuOpen(false)}
        />
      )}
    </div>
  )
}
