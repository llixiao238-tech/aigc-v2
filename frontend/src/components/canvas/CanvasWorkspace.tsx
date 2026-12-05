/* ============================ 画布工作区（Phase 4 · 编排中枢） ============================
   范式反转：画布即真相、节点即内容。
   - 默认注入（N5）：仅新建项目主画布 = 素材区组 + 剧本文本节点 + 创作区组，一次固化
   - kind 收敛（N35）：只剩 shot-group；内容/来路全在节点 metadata，不再回写实体
   - 对账（PF6）：新 Shot 补组+文本节点（description 一次性拷入）；Shot 消失只清登记标记；
     组名 = 分镜标题同一字段双向同步（N56）
   - 连线（N34）：线 = refNodeIds 的派生渲染（真相只在 refNodeIds）；右端口拖出建引用；
     四档显示（N33）；入向线只读
   - 生成（N42/N48/N70）：节点三态 + 画布内重试（按 lastGen 原参数重发）
   - 成片（N50）：顶栏「成片」→ 画布右下角成片段节点承载进度/预览/下载
   - 撤销（N58/N59）：会话内内存栈 ≥100 步，只回退布局不碰文件
   - 一键整理（N68）：只对选中范围生效
   - 左侧画布栏（N54/N57/N72）承担画布切换/新建/改名/删除 */

import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react'
import {
  Copy, Trash2, Crosshair, Type as TypeIcon, Image as ImageIcon, Video as VideoIcon, Music2, Download, Boxes, Group, Ungroup,
  ArrowUpToLine, ArrowDownToLine, Lock, Unlock, LayoutGrid, FolderInput, List as ListIcon, Sparkles, Star, Eye,
  RefreshCw, Info, Clapperboard, Plus,
} from 'lucide-react'

import { CanvasNode } from './CanvasNode'
import { CanvasMiniMap } from './CanvasMiniMap'
import { CanvasContextMenu, CanvasToolbar, CanvasZoomControls, type CanvasContextMenuAction } from './CanvasToolbar'
import CanvasVersionPanel from './CanvasVersionPanel'
import { CanvasLayersPanel } from './CanvasLayersPanel'
import { CanvasAlignToolbar, type AlignAction } from './CanvasAlignToolbar'
import { CanvasContentPicker, type PickedItem } from './CanvasContentPicker'
import CanvasLightbox from './CanvasLightbox'
import CanvasRail from './CanvasRail'
import GenerationDetailCard from './GenerationDetailCard'
import { feedback } from '../ui/feedback'
import { ActiveConnectionPath, ConnectionPath } from './CanvasConnections'
import { InfiniteCanvas } from './InfiniteCanvas'
import { useCanvasStore, isBizInitialized } from './canvasStore'
import { CANVAS_THEME } from './canvasTheme'
import {
  equalAreaSize, groupGridPosition, isShotGroup, makeGroupNode, makeMediaNode, makeShotGroupNode, makeTextNode,
  nextNodeTitle, nextShotGroupPosition, shotIdOfGroup, SHOT_GROUP_GAP, TEXT_NODE_W, TEXT_NODE_H, type ShotLite,
} from './canvasEntities'
import type {
  CanvasBackgroundMode,
  CanvasHistoryEntry,
  CanvasNodeData,
  CanvasNodeType,
  ConnectionDisplayMode,
  ConnectionHandle,
  ContextMenuState,
  GenFailKind,
  LightboxTarget,
  NodeLastGen,
  Position,
  SelectionBox,
  ViewportTransform,
} from './canvasTypes'
import {
  clamp, downloadUrl, getConnectionTargetAnchor, mediaKindFromFile, nodesBounds, uid,
  findGroupDropTarget, snapNodesIntoGroup, findContainingGroupId, computeGroupFit, sortNodesForRender, reorderZ,
  alignNodes, distributeNodes, gridLayoutNodes, buildLayoutUnits, applyUnitUpdates,
} from './canvasUtils'
import { api, uploadFile } from '../../api/client'
import { classifyJobError } from '../../utils/jobFailure'
import { readAudioMeta, readImageMeta, readVideoMeta, resolveStorageUrl, cleanupUnusedMedia } from './mediaStorage'

type CanvasWorkspaceProps = {
  /** 进入时默认打开的画布 id（episode-<eid>） */
  defaultProjectId: string
  defaultProjectTitle?: string
  projectId?: number
  /** 项目画面比例（N63：defaultGen 初始参数） */
  aspectRatio?: string
  /** 当前画布的分镜列表（对账来源：补组/清标记/标题同步） */
  shots?: ShotLite[]
  onActiveNodeChange?: (node: CanvasNodeData | null) => void
  /** 双击图/视频/空占位节点：请求宿主展开右栏（N51） */
  onOpenAgentPanel?: () => void
  /** 文本节点右键「AI 拆分镜」（仅单选文本节点可触发，N66；宿主负责 8000 字截断提示 N22 与计划弹窗 N45） */
  onSplitStoryboard?: (sourceText: string, nodeId: string) => void
  /** 删已登记分镜组：确认后由宿主调 DELETE /shots/{id} 解除登记（N55/PB3） */
  onDeleteShotUnregister?: (shotId: number) => void
  /** 组右键「在列表中打开」 */
  onOpenShotInList?: (shotId: number) => void
  /** 组改名同步分镜标题（N56） */
  onRenameShotTitle?: (shotId: number, title: string) => void
  /** 画布文本（分镜稿）改动回写 Shot.description（画布 → 分镜表） */
  onUpdateShotDescription?: (shotId: number, description: string) => void
  /** 成片输出清晰度（720P / 1080P），与项目画幅共同决定成片分辨率 */
  composeResolution?: '720P' | '1080P'
  onComposeResolutionChange?: (value: '720P' | '1080P') => void
  /** 左侧画布栏：新建画布（宿主建 Episode 后导航） */
  onCreateCanvas?: () => void
  /** 左侧画布栏：删除画布（宿主走 PB12 级联解除登记后刷新） */
  onDeleteCanvas?: (episodeId: number, title: string) => void
  onToast?: (msg: string, type?: 'success' | 'error' | 'info') => void
}

/** 生成结果落位项（宿主轮询任务完成后回写画布） */
export type GeneratedOutputItem = {
  id: number
  fileRef: string
  type: 'FRAME' | 'VIDEO' | string
}

/** 暴露给父组件的命令式 API */
export type CanvasWorkspaceApi = {
  /** 宿主发起生成：落点节点置生成中态；nodeId=null 时在视口中心新建空占位节点。返回实际落点节点 id */
  markNodeGenerating: (nodeId: string | null, jobId: number, lastGen: NodeLastGen, refNodeIds?: string[]) => string
  /** 生成成功：第一项覆盖目标节点，其余就近新建（N31） */
  applyGeneratedOutputs: (targetNodeId: string, outputs: GeneratedOutputItem[], refNodeIds?: string[]) => void
  /** 生成失败：三类分类标记（N70） */
  markNodeFailed: (nodeId: string, failKind: GenFailKind, error?: string, failLabel?: string) => void
  /** 视口居中到指定分镜组（列表「在画布中定位」）；命中返回 true，未就绪可重试 */
  focusShotGroup: (shotId: number) => boolean
  /** 取节点所在已登记分镜组的 Shot.id（生成请求 shotId 用；未登记返回 null） */
  getNodeShotId: (nodeId: string) => number | null
  /** 取节点参考线（refNodeIds）指向节点的 fileRef 列表，生成时作为参考图直传 */
  getNodeRefFileRefs: (nodeId: string) => string[]
  /** 外部（列表「＋添加素材」）把导入内容直接落进指定分镜组（N62） */
  addContentToGroup: (groupId: string, items: PickedItem[]) => void
  /** 列表三段式：读指定分镜组的组内节点（同源单份数据，N56） */
  getGroupNodes: (groupId: string) => CanvasNodeData[]
  /** 列表三段式：改节点正文（同一份布局，双向同源） */
  updateNodeContent: (nodeId: string, content: string) => void
  /** 节点独立 agent 记忆：把提示词草稿/参考条写入节点 metadata（切换选中零丢失） */
  setNodeAgentMemory: (nodeId: string, memory: { prompt: string; refs: { key: string; fileRef: string; name: string }[] }) => void
}

const CONNECTION_NODE_HIT_PADDING = 32
const MIN_SCALE = 0.05
const MAX_SCALE = 5
const HISTORY_LIMIT = 99 /* 撤销栈 ≥100 步（N58） */
const SPLIT_TEXT_LIMIT = 8000 /* N22 */

const CanvasWorkspace = forwardRef<CanvasWorkspaceApi, CanvasWorkspaceProps>(function CanvasWorkspace(
  {
    defaultProjectId,
    defaultProjectTitle = '画布',
    projectId,
    aspectRatio = '16:9',
    shots,
    onActiveNodeChange,
    onOpenAgentPanel,
    onSplitStoryboard,
    onDeleteShotUnregister,
    onOpenShotInList,
    onRenameShotTitle,
    onUpdateShotDescription,
    composeResolution = '1080P',
    onComposeResolutionChange,
    onCreateCanvas,
    onDeleteCanvas,
    onToast,
  },
  ref,
) {
  const containerRef = useRef<HTMLDivElement>(null)
  const hydrated = useCanvasStore((s) => s.hydrated)
  const hydrateFailed = useCanvasStore((s) => s.hydrateFailed)
  const hydratedProjectId = useCanvasStore((s) => s.hydratedProjectId)
  const storeProjects = useCanvasStore((s) => s.projects)
  const conflictCanvasId = useCanvasStore((s) => s.conflictCanvasId)
  const saveStatusMap = useCanvasStore((s) => s.saveStatus)
  /* 项目上下文就绪 = 服务端布局已按「本项目」拉取成功。
     未就绪前禁止 restore / 写回：否则会用其他项目的上下文（或空布局）加载并覆盖当前画布 */
  const contextReady = hydrated && !hydrateFailed && hydratedProjectId === (projectId ?? null)

  const [activeProjectId, setActiveProjectId] = useState(defaultProjectId)
  const [nodes, setNodes] = useState<CanvasNodeData[]>([])
  const [viewport, setViewport] = useState<ViewportTransform>({ x: 0, y: 0, k: 1 })
  const [size, setSize] = useState({ width: 1200, height: 720 })
  const [selectedNodeIds, setSelectedNodeIds] = useState<Set<string>>(new Set())
  const [selectedConnection, setSelectedConnection] = useState<{ from: string; to: string } | null>(null)
  const [selectionBox, setSelectionBox] = useState<SelectionBox | null>(null)
  const [connectingParams, setConnectingParams] = useState<ConnectionHandle | null>(null)
  const [connectionTargetNodeId, setConnectionTargetNodeId] = useState<string | null>(null)
  const [mouseWorld, setMouseWorld] = useState<Position>({ x: 0, y: 0 })
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null)
  const [backgroundMode, setBackgroundMode] = useState<CanvasBackgroundMode>('dots')
  const [showImageInfo, setShowImageInfo] = useState(false)
  const [isMiniMapOpen, setIsMiniMapOpen] = useState(true)
  const [isLayersOpen, setIsLayersOpen] = useState(false)
  // CV-01：画布历史版本面板
  const [historyPanelOpen, setHistoryPanelOpen] = useState(false)
  const [isRailCollapsed, setIsRailCollapsed] = useState(true) /* 默认收起画布列表，减少视野遮挡 */
  const [connectionMode, setConnectionMode] = useState<ConnectionDisplayMode>('innermost')
  const [projectLoaded, setProjectLoaded] = useState(false)
  const [historyState, setHistoryState] = useState({ canUndo: false, canRedo: false })
  const [reloadTick, setReloadTick] = useState(0)
  const [lightbox, setLightbox] = useState<LightboxTarget | null>(null)
  const [genDetailNodeId, setGenDetailNodeId] = useState<string | null>(null)
  const [composing, setComposing] = useState(false)
  /* 内容导入选择器状态（四入口共用，N53/N62） */
  const [contentPicker, setContentPicker] = useState<
    | { mode: 'add-at'; position: Position }
    | { mode: 'fill-node'; nodeId: string }
    | { mode: 'into-group'; groupId: string }
    | null
  >(null)
  /* 连线松开到画布空白处：「以此节点生成」菜单（x/y = 屏幕坐标） */
  const [linkDropMenu, setLinkDropMenu] = useState<{ sourceNodeId: string; x: number; y: number } | null>(null)
  const linkDropMenuRef = useRef<HTMLDivElement>(null)

  const nodesRef = useRef(nodes)
  const selectedNodeIdsRef = useRef(selectedNodeIds)
  const viewportRef = useRef(viewport)
  const connectingParamsRef = useRef(connectingParams)
  const connectionTargetNodeIdRef = useRef(connectionTargetNodeId)
  const selectionBoxRef = useRef(selectionBox)
  const clipboardRef = useRef<CanvasNodeData[] | null>(null)
  const historyRef = useRef<{ past: CanvasHistoryEntry[]; future: CanvasHistoryEntry[] }>({ past: [], future: [] })
  const lastHistoryRef = useRef<CanvasHistoryEntry | null>(null)
  const historyCommitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const historyPausedRef = useRef(false)
  const applyingHistoryRef = useRef(false)
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const viewportSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const rafRef = useRef<number | null>(null)
  const dragRef = useRef<{ isDraggingNode: boolean; hasMoved: boolean; startX: number; startY: number; originNodeId: string; initialSelectedNodes: { id: string; x: number; y: number }[] }>({
    isDraggingNode: false,
    hasMoved: false,
    startX: 0,
    startY: 0,
    originNodeId: '',
    initialSelectedNodes: [],
  })
  const didInitialCenterRef = useRef(false)
  /* 生成中任务轮询：nodeId → jobId（含刷新恢复） */
  const pollingJobsRef = useRef<Map<string, number>>(new Map())

  const currentProject = storeProjects.find((p) => p.id === activeProjectId) || null
  const nodeById = useMemo(() => new Map(nodes.map((node) => [node.id, node])), [nodes])
  const activeEpisodeId = useMemo(() => {
    const match = /^episode-(\d+)$/.exec(activeProjectId)
    return match ? Number(match[1]) : undefined
  }, [activeProjectId])

  /* 内容导入选择器所属分镜：从入口节点 / 分组反查 shotId（画布侧的分镜级素材/产出） */
  const pickerShotId = useMemo(() => {
    if (!contentPicker || contentPicker.mode === 'add-at') return undefined
    const node = nodeById.get(contentPicker.mode === 'fill-node' ? contentPicker.nodeId : contentPicker.groupId)
    if (!node) return undefined
    const group = node.metadata?.kind === 'shot-group' ? node : node.metadata?.groupId ? nodeById.get(node.metadata.groupId) : node
    const raw = group?.metadata?.shotId ?? group?.metadata?.entityId
    const value = Number(raw)
    return Number.isFinite(value) && value > 0 ? value : undefined
  }, [contentPicker, nodeById])

  /* ============================ 坐标换算 / 容器尺寸 ============================ */

  const screenToCanvas = useCallback((clientX: number, clientY: number) => {
    const rect = containerRef.current?.getBoundingClientRect()
    const currentViewport = viewportRef.current
    const localX = clientX - (rect?.left || 0)
    const localY = clientY - (rect?.top || 0)
    return { x: (localX - currentViewport.x) / currentViewport.k, y: (localY - currentViewport.y) / currentViewport.k }
  }, [])

  const getCanvasCenter = useCallback(() => {
    const rect = containerRef.current?.getBoundingClientRect()
    return screenToCanvas((rect?.left || 0) + (rect?.width || size.width) / 2, (rect?.top || 0) + (rect?.height || size.height) / 2)
  }, [screenToCanvas, size.height, size.width])

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const updateSize = () => {
      const rect = el.getBoundingClientRect()
      setSize({ width: rect.width, height: rect.height })
    }
    updateSize()
    const resizeObserver = new ResizeObserver(updateSize)
    resizeObserver.observe(el)
    return () => resizeObserver.disconnect()
  }, [])

  /* ============================ 项目加载 / 保存 ============================ */

  useEffect(() => {
    const state = useCanvasStore.getState()
    /* hydrateFailed 时也重拉：上次上下文加载失败，本次进入需要重试 */
    if (state.hydrated && !state.hydrateFailed && state.hydratedProjectId === (projectId ?? null)) return
    void useCanvasStore.getState().loadContext(projectId)
  }, [projectId])

  /* 挂载时确保默认画布存在（幂等；上下文未就绪时不动作，避免基于其他项目的画布列表误建/误判） */
  useEffect(() => {
    if (!contextReady) return
    useCanvasStore.getState().flushAll()
    const exists = useCanvasStore.getState().projects.some((p) => p.id === defaultProjectId)
    if (!exists) useCanvasStore.getState().createProject(defaultProjectTitle, defaultProjectId)
  }, [contextReady, defaultProjectId, defaultProjectTitle])

  /* 当前 nodes 已通过 restore 落地的画布 id：写回 store 前必须匹配，
     防止加载完成前（或从其他画布残留状态）把空/旧布局存回去 */
  const loadedCanvasIdRef = useRef<string | null>(null)
  const pendingSaveRef = useRef<{ canvasId: string; nodes: CanvasNodeData[]; backgroundMode: CanvasBackgroundMode } | null>(null)
  const pendingViewportSaveRef = useRef<{ canvasId: string; viewport: ViewportTransform } | null>(null)

  const flushPendingSave = useCallback(() => {
    const pending = pendingSaveRef.current
    if (pending) {
      pendingSaveRef.current = null
      useCanvasStore.getState().updateProject(pending.canvasId, { nodes: pending.nodes, backgroundMode: pending.backgroundMode })
    }
    const pendingViewport = pendingViewportSaveRef.current
    if (pendingViewport) {
      pendingViewportSaveRef.current = null
      useCanvasStore.getState().updateProject(pendingViewport.canvasId, { viewport: pendingViewport.viewport })
    }
  }, [])

  /* 分镜业务回调 ref 化 */
  const onDeleteShotUnregisterRef = useRef(onDeleteShotUnregister)
  const onOpenShotInListRef = useRef(onOpenShotInList)
  const onRenameShotTitleRef = useRef(onRenameShotTitle)
  const onUpdateShotDescriptionRef = useRef(onUpdateShotDescription)
  const onSplitStoryboardRef = useRef(onSplitStoryboard)
  const onOpenAgentPanelRef = useRef(onOpenAgentPanel)
  const onToastRef = useRef(onToast)
  /** 画布 → Shot.description 的回写防抖（分镜稿连续输入时只落最后一次） */
  const shotDocSaveTimersRef = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map())
  useLayoutEffect(() => {
    onDeleteShotUnregisterRef.current = onDeleteShotUnregister
    onOpenShotInListRef.current = onOpenShotInList
    onRenameShotTitleRef.current = onRenameShotTitle
    onUpdateShotDescriptionRef.current = onUpdateShotDescription
    onSplitStoryboardRef.current = onSplitStoryboard
    onOpenAgentPanelRef.current = onOpenAgentPanel
    onToastRef.current = onToast
  })

  /** 延迟回写分镜稿正文；600ms 内的连续输入合并为一次 PUT */
  const queueShotDocWrite = useCallback((shotId: number, description: string) => {
    if (!onUpdateShotDescriptionRef.current) return
    const timers = shotDocSaveTimersRef.current
    const prev = timers.get(shotId)
    if (prev) clearTimeout(prev)
    timers.set(
      shotId,
      setTimeout(() => {
        timers.delete(shotId)
        onUpdateShotDescriptionRef.current?.(shotId, description)
      }, 600),
    )
  }, [])

  useEffect(
    () => () => {
      shotDocSaveTimersRef.current.forEach((timer) => clearTimeout(timer))
      shotDocSaveTimersRef.current.clear()
    },
    [],
  )

  /* 加载激活画布（含遗留 objectURL 重建）；上下文未就绪时不读任何画布数据 */
  useEffect(() => {
    if (!contextReady) return
    flushPendingSave()
    setProjectLoaded(false)
    const project = useCanvasStore.getState().projects.find((p) => p.id === activeProjectId)
    if (!project) {
      loadedCanvasIdRef.current = activeProjectId
      setProjectLoaded(true)
      return
    }
    const restore = async () => {
      const restoredNodes = await Promise.all(
        project.nodes.map(async (node) => {
          if (node.metadata?.storageKey && !node.metadata.content) {
            const content = await resolveStorageUrl(node.metadata.storageKey)
            if (content) return { ...node, metadata: { ...node.metadata, content, status: 'success' as const } }
            return { ...node, metadata: { ...node.metadata, content: '' } }
          }
          return node
        }),
      )
      /* 切画布撤销栈清空（N58：会话内按画布隔离） */
      setNodes(restoredNodes)
      setSelectedNodeIds(new Set())
      setSelectedConnection(null)
      setBackgroundMode(project.backgroundMode)
      setConnectionMode(project.connectionMode || 'innermost')
      setViewport(project.viewport)
      historyRef.current = { past: [], future: [] }
      if (historyCommitTimerRef.current) {
        clearTimeout(historyCommitTimerRef.current)
        historyCommitTimerRef.current = null
      }
      lastHistoryRef.current = { nodes: restoredNodes, connections: [] }
      setHistoryState({ canUndo: false, canRedo: false })
      didInitialCenterRef.current = Boolean(project.viewport && (project.viewport.x !== 0 || project.viewport.y !== 0))
      /* 布局已落地：此后才允许把 nodes 写回 store（loadedCanvasIdRef 与画布 id 匹配） */
      loadedCanvasIdRef.current = activeProjectId
      /* 恢复生成中任务轮询（N42 刷新恢复） */
      pollingJobsRef.current.clear()
      restoredNodes.forEach((n) => {
        if (n.metadata?.genStatus === 'generating' && n.metadata.genJobId) {
          pollingJobsRef.current.set(n.id, n.metadata.genJobId)
        }
      })
      setProjectLoaded(true)
    }
    void restore()
  }, [contextReady, activeProjectId, reloadTick, flushPendingSave])

  /* 并发冲突(409)：重拉最新布局并重载 */
  useEffect(() => {
    if (!conflictCanvasId || conflictCanvasId !== activeProjectId) return
    void (async () => {
      await useCanvasStore.getState().loadContext(projectId)
      useCanvasStore.setState({ conflictCanvasId: null })
      pendingSaveRef.current = null
      pendingViewportSaveRef.current = null
      /* 重拉期间禁止写回（nodes 已不代表最新服务端布局） */
      loadedCanvasIdRef.current = null
      setReloadTick((tick) => tick + 1)
      feedback.info('画布已在其他窗口被修改，已为您加载最新版本')
    })()
  }, [conflictCanvasId, activeProjectId, projectId])

  /* nodes → store（防抖）；仅当当前 nodes 确实来自本画布的 restore 才允许写回 */
  useEffect(() => {
    if (!projectLoaded || applyingHistoryRef.current) return
    if (loadedCanvasIdRef.current !== activeProjectId) return
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
    pendingSaveRef.current = { canvasId: activeProjectId, nodes, backgroundMode }
    saveTimerRef.current = setTimeout(() => {
      saveTimerRef.current = null
      flushPendingSave()
    }, 500)
    return () => {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current)
        saveTimerRef.current = null
      }
    }
  }, [nodes, backgroundMode, activeProjectId, projectLoaded, flushPendingSave])

  /* viewport → store（防抖；同样仅在已加载本画布后写回） */
  useEffect(() => {
    if (!projectLoaded) return
    if (loadedCanvasIdRef.current !== activeProjectId) return
    if (viewportSaveTimerRef.current) clearTimeout(viewportSaveTimerRef.current)
    pendingViewportSaveRef.current = { canvasId: activeProjectId, viewport: viewportRef.current }
    viewportSaveTimerRef.current = setTimeout(() => {
      viewportSaveTimerRef.current = null
      const pendingViewport = pendingViewportSaveRef.current
      if (pendingViewport) {
        pendingViewportSaveRef.current = null
        useCanvasStore.getState().updateProject(pendingViewport.canvasId, { viewport: pendingViewport.viewport })
      }
    }, 500)
    return () => {
      if (viewportSaveTimerRef.current) {
        clearTimeout(viewportSaveTimerRef.current)
        viewportSaveTimerRef.current = null
      }
    }
  }, [viewport, activeProjectId, projectLoaded])

  /* 关系线档位 → store（记忆在画布根，N33） */
  const changeConnectionMode = useCallback((mode: ConnectionDisplayMode) => {
    setConnectionMode(mode)
    useCanvasStore.getState().updateProject(activeProjectId, { connectionMode: mode })
  }, [activeProjectId])

  /* ============================ 默认注入（N5/PF1） ============================ */

  const businessInitDoneRef = useRef<Set<string>>(new Set())
  useEffect(() => {
    if (!projectLoaded || !hydrated) return
    if (!activeProjectId.startsWith('episode-')) return
    if (businessInitDoneRef.current.has(activeProjectId)) return
    if (nodesRef.current.length > 0) return
    if (isBizInitialized(activeProjectId)) return
    businessInitDoneRef.current.add(activeProjectId)
    const isMain = Boolean(useCanvasStore.getState().projects.find((p) => p.id === activeProjectId)?.isMain)
    if (!isMain) {
      /* 非主画布：空白开始，仅固化标记（N5） */
      useCanvasStore.getState().updateProject(activeProjectId, { bizInit: true })
      return
    }
    /* 主画布默认注入：素材区（含"剧本"文本节点）+ 创作区（N5） */
    const material = makeGroupNode('素材区', { x: 0, y: 0 }, 960, 800)
    const script = makeTextNode({ x: 40, y: 64 }, { title: '剧本', groupId: material.id, width: TEXT_NODE_W, height: 520 })
    const creation = makeGroupNode('创作区', { x: 1120, y: 0 }, 2000, 1400)
    setNodes([material, script, creation])
    setSelectedNodeIds(new Set())
    /* 画布根 defaultGen 初始默认（N63：项目画幅） */
    useCanvasStore.getState().updateProject(activeProjectId, {
      nodes: [material, script, creation],
      bizInit: true,
      defaultGen: { type: 'image', aspectRatio },
    })
  }, [projectLoaded, hydrated, activeProjectId, aspectRatio])

  /* ============================ shots 对账（PF6） ============================ */

  useEffect(() => {
    if (!projectLoaded || !hydrated) return
    if (!activeProjectId.startsWith('episode-')) return

    const orderedShots = (shots || []).slice().sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
    /* 分镜列表尚未加载（进入画布时 react-query 初始为空）时禁止对账：
       空列表会被误判为"所有分镜已删除"，将已有分镜组的登记标记全部清除，
       待分镜到达后又全量补建新组 → 每次退出重进都复制一份（2026-10-12 修复） */
    if (orderedShots.length === 0) return
    const shotById = new Map(orderedShots.map((s) => [s.id, s]))
    const all = nodesRef.current
    const groupNodes = all.filter(isShotGroup)
    const groupByShotId = new Map<number, CanvasNodeData>()
    groupNodes.forEach((g) => {
      const sid = shotIdOfGroup(g)
      if (sid != null) groupByShotId.set(sid, g)
    })

    const updatedById = new Map<string, CanvasNodeData>()
    const addNodes: CanvasNodeData[] = []

    /* 组内文本节点索引：分镜稿正文 = 标记为 shotDoc 的文本节点（存量数据回退为组内首个文本节点） */
    const textNodesByGroup = new Map<string, CanvasNodeData[]>()
    all.forEach((n) => {
      const gid = n.metadata?.groupId
      if (gid && n.type === 'text') {
        const list = textNodesByGroup.get(gid) || []
        list.push(n)
        textNodesByGroup.set(gid, list)
      }
    })
    const shotDocNodeOf = (groupId: string) => {
      const list = textNodesByGroup.get(groupId)
      if (!list || !list.length) return undefined
      return list.find((n) => n.metadata?.shotDoc) || list[0]
    }

    /* 1) Shot 消失 → 只清登记标记，组与内容保留（N16） */
    groupNodes.forEach((group) => {
      const sid = shotIdOfGroup(group)!
      if (shotById.has(sid)) return
      const meta = { ...group.metadata }
      delete meta.kind
      delete meta.shotId
      delete meta.entityId
      delete meta.shotIndex
      delete meta.isFinal
      updatedById.set(group.id, { ...group, metadata: meta })
    })

    /* 2) 既有组：刷新序号；组名 = 分镜标题同一字段跟随（N56，画布改名走 PUT 后 invalidate 回流一致） */
    orderedShots.forEach((shot, index) => {
      const group = groupByShotId.get(shot.id)
      if (!group) return
      const shotSize = (shot as any).shotSize || undefined
      const shotCameraMove = (shot as any).cameraMove || undefined
      const shotDuration = (shot as any).durationSec ?? undefined
      const nextTitle = shot.title || '未命名分镜'
      if (group.title !== nextTitle || group.metadata?.shotIndex !== index || group.metadata?.shotSize !== shotSize || group.metadata?.shotCameraMove !== shotCameraMove || group.metadata?.shotDuration !== shotDuration) {
        updatedById.set(group.id, {
          ...group,
          title: nextTitle,
          metadata: { ...group.metadata, shotId: shot.id, kind: 'shot-group', shotIndex: index, shotSize, shotCameraMove, shotDuration },
        })
      }

      /* 2.1) Shot.description ↔ 组内分镜稿文本节点双向同步 */
      const docNode = shotDocNodeOf(group.id)
      if (!docNode) return
      const currentContent = docNode.metadata?.content ?? ''
      const synced = docNode.metadata?.shotDocSynced
      const shotDesc = shot.description ?? ''
      const nextMeta = { ...docNode.metadata, shotDoc: true }
      let nextContent: string | null = null
      if (synced === undefined) {
        /* 存量画布首次接管：画布已有正文则以画布为准回写 Shot，空正文则采用 Shot */
        if (currentContent.trim() && currentContent !== shotDesc) {
          nextMeta.shotDocSynced = currentContent
          queueShotDocWrite(shot.id, currentContent)
        } else {
          nextMeta.shotDocSynced = shotDesc
          if (currentContent !== shotDesc) nextContent = shotDesc
        }
      } else if (shotDesc !== synced) {
        if (currentContent === synced) {
          /* 分镜表改动 → 回写画布 */
          nextContent = shotDesc
          nextMeta.shotDocSynced = shotDesc
        } else {
          /* 两边都改过：以画布当前内容为准回写 Shot，避免覆盖用户正在编辑的稿子 */
          nextMeta.shotDocSynced = currentContent
          queueShotDocWrite(shot.id, currentContent)
        }
      }
      if (nextContent !== null) nextMeta.content = nextContent
      if (
        !docNode.metadata?.shotDoc ||
        nextMeta.shotDocSynced !== docNode.metadata?.shotDocSynced ||
        (nextContent !== null && nextContent !== currentContent)
      ) {
        updatedById.set(docNode.id, { ...docNode, metadata: nextMeta })
      }
    })

    /* 3) 新 Shot（拆分镜产出 / 列表新增）→ 补建组 + 组内文本节点（description 一次性拷入，N9/PB2） */
    const missing = orderedShots.filter((shot) => !groupByShotId.has(shot.id))
    if (missing.length) {
      let base = nextShotGroupPosition(all)
      missing.forEach((shot) => {
        const group = makeShotGroupNode(shot, orderedShots.indexOf(shot), base)
        const docContent = shot.description || ''
        const textNode = makeTextNode({ x: base.x + 24, y: base.y + 56 }, {
          title: nextNodeTitle(addNodes.length ? [...all, ...addNodes] : all, 'text'),
          content: docContent,
          groupId: group.id,
          width: 360,
          height: 400, /* 分镜稿完整显示（原 200 的 200%） */
        })
        /* 标记为分镜稿节点：后续与 Shot.description 双向同步 */
        textNode.metadata = { ...textNode.metadata, shotDoc: true, shotDocSynced: docContent }
        /* 组默认自适应内容大小：与「适应子节点大小」同一算法，不再用固定 760×560 */
        const fit = computeGroupFit([group, textNode], group.id)
        if (fit) {
          group.position = fit.position
          group.width = fit.width
          group.height = fit.height
        }
        addNodes.push(group, textNode)
        base = { x: group.position.x + group.width + SHOT_GROUP_GAP, y: base.y }
      })
    }

    if (!updatedById.size && !addNodes.length) return
    setNodes((prev) => {
      let next = prev.map((n) => updatedById.get(n.id) || n)
      if (addNodes.length) next = [...next, ...addNodes]
      return next
    })
  }, [projectLoaded, hydrated, activeProjectId, shots, queueShotDocWrite])

  /* 选中节点 → 宿主联动（AgentPanel 落点） */
  const onActiveNodeChangeRef = useRef(onActiveNodeChange)
  useLayoutEffect(() => {
    onActiveNodeChangeRef.current = onActiveNodeChange
  })
  const lastActiveNodeSigRef = useRef('')
  useEffect(() => {
    const cb = onActiveNodeChangeRef.current
    if (!cb) return
    const activeId = selectedNodeIds.size === 1 ? Array.from(selectedNodeIds)[0] : null
    const node = activeId ? nodes.find((n) => n.id === activeId) : null
    const ctxNode = node && node.type !== 'group' ? node : null
    const sig = ctxNode ? `${ctxNode.id}|${ctxNode.type}|${ctxNode.title}` : ''
    if (sig === lastActiveNodeSigRef.current) return
    lastActiveNodeSigRef.current = sig
    cb(ctxNode)
  }, [selectedNodeIds, nodes])

  /* 卸载冲刷 */
  useEffect(() => {
    return () => {
      flushPendingSave()
    }
  }, [flushPendingSave])

  /* 首次就绪时定位视口：有节点则 fit 全节点包围盒，等待默认注入落地 */
  const activeBizInit = Boolean(storeProjects.find((p) => p.id === activeProjectId)?.bizInit)
  useEffect(() => {
    if (!projectLoaded || didInitialCenterRef.current) return
    const rect = containerRef.current?.getBoundingClientRect()
    if (!rect?.width) return
    const centerFallback = () => ({ x: rect.width / 2 - 200, y: rect.height / 2 - 260, k: 1 })
    if (nodes.length === 0) {
      /* 默认注入尚未执行（无节点且未固化）：等注入提交后随 deps 变化重跑 */
      if (!activeBizInit) return
      didInitialCenterRef.current = true
      setViewport(centerFallback())
      return
    }
    didInitialCenterRef.current = true
    const bounds = nodesBounds(nodes)
    if (!bounds) {
      setViewport(centerFallback())
      return
    }
    const w = Math.max(bounds.maxX - bounds.minX, 1)
    const h = Math.max(bounds.maxY - bounds.minY, 1)
    const pad = 160
    const k = clamp(Math.min((rect.width - pad) / w, (rect.height - pad) / h), 0.25, 1)
    setViewport({ x: rect.width / 2 - (bounds.minX + w / 2) * k, y: rect.height / 2 - (bounds.minY + h / 2) * k, k })
  }, [projectLoaded, size.width, nodes, activeBizInit])

  useLayoutEffect(() => {
    nodesRef.current = nodes
    selectedNodeIdsRef.current = selectedNodeIds
    viewportRef.current = viewport
    connectingParamsRef.current = connectingParams
    connectionTargetNodeIdRef.current = connectionTargetNodeId
  }, [nodes, selectedNodeIds, viewport, connectingParams, connectionTargetNodeId])

  useLayoutEffect(() => {
    selectionBoxRef.current = selectionBox
  }, [selectionBox])

  /* ============================ 撤销 / 重做（N58 ≥100 步） ============================ */

  const applyHistory = useCallback((entry: CanvasHistoryEntry) => {
    if (historyCommitTimerRef.current) {
      clearTimeout(historyCommitTimerRef.current)
      historyCommitTimerRef.current = null
    }
    applyingHistoryRef.current = true
    setNodes(entry.nodes)
    setSelectedNodeIds(new Set())
    setSelectedConnection(null)
    setContextMenu(null)
    setTimeout(() => {
      lastHistoryRef.current = entry
      applyingHistoryRef.current = false
      setHistoryState({ canUndo: historyRef.current.past.length > 0, canRedo: historyRef.current.future.length > 0 })
    })
  }, [])

  const undoCanvas = useCallback(() => {
    const previous = historyRef.current.past.pop()
    const current = lastHistoryRef.current
    if (!previous || !current) return
    historyRef.current.future.push(current)
    applyHistory(previous)
  }, [applyHistory])

  const redoCanvas = useCallback(() => {
    const next = historyRef.current.future.pop()
    const current = lastHistoryRef.current
    if (!next || !current) return
    historyRef.current.past.push(current)
    applyHistory(next)
  }, [applyHistory])

  useEffect(() => {
    if (!projectLoaded || applyingHistoryRef.current || historyPausedRef.current) return
    const next: CanvasHistoryEntry = { nodes, connections: [] }
    const previous = lastHistoryRef.current
    if (previous && previous.nodes === next.nodes) return
    if (historyCommitTimerRef.current) clearTimeout(historyCommitTimerRef.current)
    historyCommitTimerRef.current = setTimeout(() => {
      const last = lastHistoryRef.current
      if (!last) return
      historyRef.current.past = [...historyRef.current.past.slice(-HISTORY_LIMIT), last]
      historyRef.current.future = []
      setHistoryState({ canUndo: true, canRedo: false })
      lastHistoryRef.current = { nodes: nodesRef.current, connections: [] }
      historyCommitTimerRef.current = null
    }, 180)
    return () => {
      if (historyCommitTimerRef.current) {
        clearTimeout(historyCommitTimerRef.current)
        historyCommitTimerRef.current = null
      }
    }
  }, [nodes, projectLoaded])

  /* ============================ 组工具 ============================ */

  /** 组祖先链（含自身） */
  const groupChainOf = useCallback((nodes: CanvasNodeData[], nodeId: string): string[] => {
    const chain: string[] = []
    let current = nodes.find((n) => n.id === nodeId)
    while (current?.metadata?.groupId) {
      chain.push(current.metadata.groupId)
      current = nodes.find((n) => n.id === current!.metadata!.groupId)
    }
    return chain
  }, [])

  /** 递归收集组的全部后代 id（含嵌套子组，N11） */
  const descendantIdsOf = useCallback((nodes: CanvasNodeData[], groupId: string): Set<string> => {
    const result = new Set<string>()
    const queue = [groupId]
    while (queue.length) {
      const gid = queue.shift()!
      nodes.forEach((n) => {
        if (n.metadata?.groupId === gid && !result.has(n.id)) {
          result.add(n.id)
          if (n.type === 'group') queue.push(n.id)
        }
      })
    }
    return result
  }, [])

  /** 自底向上收紧受影响组（递归包围盒，N11） */
  const fitGroupsRecursive = useCallback((nodes: CanvasNodeData[], affectedGroupIds: Set<string>): CanvasNodeData[] => {
    if (!affectedGroupIds.size) return nodes
    /* 按嵌套深度降序：先收紧最内层 */
    const depth = (gid: string): number => groupChainOf(nodes, gid).length
    const ordered = Array.from(affectedGroupIds).sort((a, b) => depth(b) - depth(a))
    let next = nodes
    ordered.forEach((gid) => {
      const fit = computeGroupFit(next, gid)
      if (fit) next = next.map((n) => (n.id === gid ? { ...n, position: fit.position, width: fit.width, height: fit.height } : n))
    })
    return next
  }, [groupChainOf])

  const fitGroupToChildren = useCallback((groupId: string) => {
    setNodes((prev) => fitGroupsRecursive(prev, new Set([groupId])))
  }, [fitGroupsRecursive])

  /* ============================ 节点创建 / 内容编辑 ============================ */

  const createNode = useCallback(
    (type: CanvasNodeType, position?: Position) => {
      const targetPosition = position || getCanvasCenter()
      const spec = type === 'text' ? { width: TEXT_NODE_W, height: TEXT_NODE_H } : type === 'image' ? { width: 300, height: 240 } : type === 'video' ? { width: 320, height: 220 } : { width: 340, height: 120 }
      const id = uid(type)
      const newNode: CanvasNodeData = {
        id,
        type,
        title: nextNodeTitle(nodesRef.current, type),
        position: { x: targetPosition.x - spec.width / 2, y: targetPosition.y - spec.height / 2 },
        width: spec.width,
        height: spec.height,
        metadata: { content: '', status: 'idle', ...(type === 'text' ? { fontSize: 14 } : {}) },
      }
      setNodes((prev) => [...prev, newNode])
      setSelectedNodeIds(new Set([id]))
      setSelectedConnection(null)
      setContextMenu(null)
      return newNode
    },
    [getCanvasCenter],
  )

  /** 内容编辑写布局；分镜稿节点（shotDoc）同时回写 Shot.description（画布 → 分镜表） */
  const handleNodeContentChange = useCallback(
    (nodeId: string, content: string) => {
      const all = nodesRef.current
      const node = all.find((n) => n.id === nodeId)
      const isShotDoc = !!node && node.type === 'text' && !!node.metadata?.shotDoc
      setNodes((prev) =>
        prev.map((n) =>
          n.id === nodeId
            ? { ...n, metadata: { ...n.metadata, content, ...(isShotDoc ? { shotDocSynced: content } : {}) } }
            : n,
        ),
      )
      if (!isShotDoc || !node) return
      const groupId = node.metadata?.groupId
      if (!groupId) return
      const group = all.find((g) => g.id === groupId)
      if (!group || !isShotGroup(group)) return
      const sid = shotIdOfGroup(group)
      if (sid != null) queueShotDocWrite(sid, content)
    },
    [queueShotDocWrite],
  )

  /** 节点/组改名：分镜组同步分镜标题（N56，防抖由宿主 mutation 承担） */
  const handleNodeTitleChange = useCallback(
    (nodeId: string, title: string) => {
      setNodes((prev) => prev.map((n) => (n.id === nodeId ? { ...n, title } : n)))
      const node = nodesRef.current.find((n) => n.id === nodeId)
      if (node && isShotGroup(node)) {
        const sid = shotIdOfGroup(node)
        if (sid != null) onRenameShotTitleRef.current?.(sid, title)
      }
    },
    [],
  )

  /* 本地文件 → fileRef（N53：导入不建 Output 行） */
  const uploadCanvasFile = useCallback(async (file: File) => {
    const res = await uploadFile('/api/workshop/canvas/upload', file)
    if (!res?.fileRef) throw new Error('上传失败')
    return { fileRef: String(res.fileRef), url: String(res.url || `/api/files/${res.fileRef}`) }
  }, [])

  /** 媒体文件落成节点：等面积尺寸（N69）+ importedFrom（N73）+ 落点组归属 */
  const createMediaNodeFromFile = useCallback(async (file: File, position: Position, groupId?: string) => {
    const isVideo = file.type.startsWith('video/') || /\.(mp4|webm|mov|mkv)$/i.test(file.name)
    const isImage = file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/i.test(file.name)
    const type: 'image' | 'video' = isVideo ? 'video' : isImage ? 'image' : 'image'
    const objectUrl = URL.createObjectURL(file)
    const meta = isVideo ? await readVideoMeta(objectUrl) : await readImageMeta(objectUrl)
    URL.revokeObjectURL(objectUrl)
    const uploaded = await uploadCanvasFile(file)
    const nodeSize = equalAreaSize(meta?.width || 1024, meta?.height || 1024)
    const title = nextNodeTitle(nodesRef.current, type)
    const node = makeMediaNode(type, { x: position.x - nodeSize.width / 2, y: position.y - nodeSize.height / 2 }, {
      title,
      groupId,
      fileRef: uploaded.fileRef,
      importedFrom: { source: '本地上传', fileName: file.name, importedAt: new Date().toISOString() },
      width: nodeSize.width,
      height: nodeSize.height,
    })
    node.metadata!.naturalWidth = meta?.width
    node.metadata!.naturalHeight = meta?.height
    node.metadata!.bytes = file.size
    node.metadata!.mimeType = file.type
    node.metadata!.durationMs = isVideo ? (meta as { durationMs?: number } | null)?.durationMs : undefined
    setNodes((prev) => [...prev, node])
    return node
  }, [uploadCanvasFile])

  const importFiles = useCallback(
    async (files: File[], position: Position, groupId?: string) => {
      for (let i = 0; i < files.length; i++) {
        const file = files[i]
        const kind = mediaKindFromFile(file)
        const offset = { x: position.x + i * 32, y: position.y + i * 32 }
        if (kind === 'image' || kind === 'video') await createMediaNodeFromFile(file, offset, groupId)
        else if (kind === 'audio') {
          const objectUrl = URL.createObjectURL(file)
          const meta = await readAudioMeta(objectUrl)
          URL.revokeObjectURL(objectUrl)
          const uploaded = await uploadCanvasFile(file)
          const id = uid('audio')
          setNodes((prev) => [
            ...prev,
            {
              id,
              type: 'audio',
              title: nextNodeTitle(nodesRef.current, 'audio'),
              position: { x: offset.x - 170, y: offset.y - 60 },
              width: 340,
              height: 120,
              metadata: { content: uploaded.url, fileRef: uploaded.fileRef, status: 'success', bytes: file.size, mimeType: file.type || 'audio/mpeg', durationMs: meta.durationMs },
            },
          ])
        }
      }
    },
    [createMediaNodeFromFile, uploadCanvasFile],
  )

  /** 选择器导入落位（N53/N62：媒体成节点、文本成文本节点；importedFrom 记来源） */
  const applyPickedItems = useCallback((items: PickedItem[], position: Position, groupId?: string) => {
    const addNodes: CanvasNodeData[] = []
    items.forEach((item, i) => {
      const offset = { x: position.x + i * 32, y: position.y + i * 32 }
      if (item.kind === 'text') {
        addNodes.push(makeTextNode({ x: offset.x - TEXT_NODE_W / 2, y: offset.y - 160 }, {
          title: item.name || nextNodeTitle([...nodesRef.current, ...addNodes], 'text'),
          content: item.text || '',
          groupId,
        }))
      } else {
        const node = makeMediaNode(item.kind, { x: offset.x - 150, y: offset.y - 120 }, {
          title: item.name || nextNodeTitle([...nodesRef.current, ...addNodes], item.kind),
          groupId,
          fileRef: item.fileRef,
          importedFrom: { source: item.source, fileName: item.name, importedAt: new Date().toISOString() },
        })
        /* 读真实尺寸做等面积适配 */
        if (item.kind === 'image') {
          const image = new Image()
          image.onload = () => {
            const sz = equalAreaSize(image.naturalWidth, image.naturalHeight)
            setNodes((prev) => prev.map((n) => (n.id === node.id ? { ...n, width: sz.width, height: sz.height, position: { x: offset.x - sz.width / 2, y: offset.y - sz.height / 2 }, metadata: { ...n.metadata, naturalWidth: image.naturalWidth, naturalHeight: image.naturalHeight } } : n)))
          }
          image.src = `/api/files/${item.fileRef}`
        }
        addNodes.push(node)
      }
    })
    if (!addNodes.length) return
    setNodes((prev) => [...prev, ...addNodes])
    setSelectedNodeIds(new Set(addNodes.map((n) => n.id)))
    setSelectedConnection(null)
  }, [])

  /* ============================ 删除 / 复制（N55/N58/N71） ============================ */

  const deleteNodes = useCallback(async (ids: Set<string>) => {
    if (!ids.size) return
    const all = nodesRef.current
    const targets = all.filter((node) => ids.has(node.id))

    /* 选区内已登记分镜组：删除组 = 解除登记，支持一个选区含多个登记组（N55/PB3） */
    const registeredGroups = targets.filter(isShotGroup)
    const registeredShotIds = registeredGroups
      .map((g) => shotIdOfGroup(g))
      .filter((sid): sid is number => sid != null)

    /* 计算删除集合：选中节点 + 选中组的全部后代 */
    const removeIds = new Set(ids)
    targets.forEach((t) => {
      if (t.type === 'group') descendantIdsOf(all, t.id).forEach((cid) => removeIds.add(cid))
    })

    /* 单个普通分组框：解散保留子节点，不弹确认 */
    if (targets.length === 1 && targets[0].type === 'group' && !registeredGroups.length) {
      const gid = targets[0].id
      setNodes((prev) => prev.filter((n) => n.id !== gid).map((n) => (n.metadata?.groupId === gid ? { ...n, metadata: { ...n.metadata, groupId: undefined } } : n)))
      setNodes((prev) => prev.map((n) => (n.metadata?.refNodeIds?.length ? { ...n, metadata: { ...n.metadata, refNodeIds: n.metadata.refNodeIds.filter((r) => !ids.has(r)) } } : n)))
      setSelectedNodeIds(new Set())
      setSelectedConnection(null)
      setContextMenu(null)
      return
    }

    /* 二次确认：写明分镜登记与节点影响（§3.11）；单个普通节点不弹确认，靠撤销兜底 */
    let ok = true
    if (registeredGroups.length === 1 && ids.size === 1) {
      const group = registeredGroups[0]
      const index = group.metadata?.shotIndex
      ok = await feedback.confirm({
        title: '删除节点',
        message: `该组是分镜列表第 ${(index ?? 0) + 1} 条，删除会一并移除这一行${removeIds.size > 1 ? `（组内 ${removeIds.size - 1} 个节点将一起删除）` : ''}。确定删除？`,
        danger: true,
        confirmText: '删除',
      })
    } else if (ids.size > 1 || registeredGroups.length) {
      const shotNote = registeredShotIds.length ? `其中 ${registeredGroups.length} 个分镜组将从分镜列表一并移除，` : ''
      ok = await feedback.confirm({
        title: '删除节点',
        message: `确定删除选中的 ${removeIds.size} 个节点？${shotNote}可通过 Ctrl+Z 撤销布局（分镜登记不可撤销）`,
        danger: true,
        confirmText: '删除',
      })
    }
    if (!ok) return

    setNodes((prev) => prev.filter((n) => !removeIds.has(n.id)))
    /* 清理引用：被删节点从其他节点 refNodeIds 中移除 */
    setNodes((prev) => prev.map((n) => (n.metadata?.refNodeIds?.length ? { ...n, metadata: { ...n.metadata, refNodeIds: n.metadata.refNodeIds.filter((r) => !ids.has(r)) } } : n)))
    registeredShotIds.forEach((sid) => onDeleteShotUnregisterRef.current?.(sid))
    setSelectedNodeIds(new Set())
    setSelectedConnection(null)
    setContextMenu(null)
  }, [descendantIdsOf])

  /* 复制：选中集合含组时自动携带全部后代；跨画布粘贴登记不跟走（N71） */
  const copySelectedNodes = useCallback(() => {
    const selectedIds = selectedNodeIdsRef.current
    if (!selectedIds.size) return
    const allNodes = nodesRef.current
    const ids = new Set(selectedIds)
    allNodes.forEach((node) => {
      if (node.type === 'group' && ids.has(node.id)) descendantIdsOf(allNodes, node.id).forEach((cid) => ids.add(cid))
    })
    clipboardRef.current = allNodes
      .filter((node) => ids.has(node.id))
      .map((node) => ({ ...node, position: { ...node.position }, metadata: node.metadata ? { ...node.metadata } : undefined }))
  }, [descendantIdsOf])

  const pasteCopiedNodes = useCallback((): boolean => {
    const clipboard = clipboardRef.current
    if (!clipboard?.length) return false
    const center = getCanvasCenter()
    const bounds = clipboard.reduce(
      (acc, node) => ({
        left: Math.min(acc.left, node.position.x),
        top: Math.min(acc.top, node.position.y),
        right: Math.max(acc.right, node.position.x + node.width),
        bottom: Math.max(acc.bottom, node.position.y + node.height),
      }),
      { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity },
    )
    const dx = center.x - (bounds.left + bounds.right) / 2 + 40
    const dy = center.y - (bounds.top + bounds.bottom) / 2 + 40
    const idMap = new Map<string, string>()
    const nextNodes = clipboard.map((node) => {
      const id = uid(node.type)
      idMap.set(node.id, id)
      return {
        ...node,
        id,
        title: node.title.endsWith(' 副本') ? node.title : `${node.title} 副本`,
        position: { x: node.position.x + dx, y: node.position.y + dy },
        metadata: node.metadata ? { ...node.metadata } : undefined,
      }
    })
    /* 分组关系重映射；登记标记不跟走（N71）；refNodeIds 重映射（引用不在集合内则丢弃） */
    let hadRegistration = false
    nextNodes.forEach((node) => {
      const groupId = node.metadata?.groupId
      if (groupId) node.metadata = { ...node.metadata, groupId: idMap.get(groupId) ?? undefined }
      if (node.type === 'group' && (node.metadata?.shotId || node.metadata?.kind === 'shot-group')) {
        hadRegistration = true
        const meta = { ...node.metadata }
        delete meta.kind
        delete meta.shotId
        delete meta.entityId
        delete meta.shotIndex
        delete meta.isFinal
        node.metadata = meta
      }
      if (node.metadata?.refNodeIds?.length) {
        node.metadata = { ...node.metadata, refNodeIds: node.metadata.refNodeIds.map((r) => idMap.get(r)).filter((r): r is string => Boolean(r)) }
      }
      if (node.metadata?.isFinal) {
        const meta = { ...node.metadata }
        delete meta.isFinal
        node.metadata = meta
      }
    })
    setNodes((prev) => [...prev, ...nextNodes])
    setSelectedNodeIds(new Set(nextNodes.map((n) => n.id)))
    setSelectedConnection(null)
    setContextMenu(null)
    if (hadRegistration) onToastRef.current?.('已粘贴为普通组（分镜登记不跟走，如需分镜请重新传入列表）', 'info')
    return true
  }, [getCanvasCenter])

  const pasteSystemClipboard = useCallback(async () => {
    if (!navigator.clipboard || !navigator.clipboard.read) return
    try {
      const items = await navigator.clipboard.read()
      const imageItem = items.find((item) => item.types.some((type) => type.startsWith('image/')))
      if (imageItem) {
        const imageType = imageItem.types.find((type) => type.startsWith('image/'))
        if (!imageType) return
        const blob = await imageItem.getType(imageType)
        const file = new File([blob], 'clipboard-image.png', { type: imageType })
        await createMediaNodeFromFile(file, getCanvasCenter())
        return
      }
      const text = await navigator.clipboard.readText()
      if (text.trim()) {
        const node = makeTextNode({ x: getCanvasCenter().x - TEXT_NODE_W / 2, y: getCanvasCenter().y - 160 }, { title: nextNodeTitle(nodesRef.current, 'text'), content: text })
        setNodes((prev) => [...prev, node])
      }
    } catch {
      /* 无剪贴板权限时静默 */
    }
  }, [createMediaNodeFromFile, getCanvasCenter])

  /* Ctrl+D 复制副本（§3.10：副本不带登记） */
  const duplicateSelected = useCallback(() => {
    copySelectedNodes()
    pasteCopiedNodes()
  }, [copySelectedNodes, pasteCopiedNodes])

  /* ============================ 选中 / 框选 / 拖拽 ============================ */

  const handleCanvasMouseDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      setContextMenu(null)
      if (event.button !== 0) return
      const world = screenToCanvas(event.clientX, event.clientY)
      const nextSelectionBox: SelectionBox = {
        startWorldX: world.x,
        startWorldY: world.y,
        currentWorldX: world.x,
        currentWorldY: world.y,
        additive: event.shiftKey,
        initialSelectedNodeIds: event.shiftKey ? Array.from(selectedNodeIdsRef.current) : [],
      }
      selectionBoxRef.current = nextSelectionBox
      setSelectionBox(nextSelectionBox)
      if (!event.shiftKey) setSelectedNodeIds(new Set())
      setSelectedConnection(null)
    },
    [screenToCanvas],
  )

  const selectNodeByEvent = useCallback((event: Pick<ReactMouseEvent, 'shiftKey' | 'metaKey' | 'ctrlKey'>, nodeId: string) => {
    const nextSelected = new Set(selectedNodeIdsRef.current)
    if (event.shiftKey || event.metaKey || event.ctrlKey) {
      if (nextSelected.has(nodeId)) nextSelected.delete(nodeId)
      else nextSelected.add(nodeId)
    } else if (!nextSelected.has(nodeId)) {
      nextSelected.clear()
      nextSelected.add(nodeId)
    }
    setSelectedNodeIds(nextSelected)
    return nextSelected
  }, [])

  const pendingSelectionRef = useRef<Set<string> | null>(null)
  const handleNodeSelectCapture = useCallback(
    (event: ReactMouseEvent, nodeId: string) => {
      if (event.button !== 0) return
      setContextMenu(null)
      setSelectedConnection(null)
      const node = nodesRef.current.find((item) => item.id === nodeId)
      if (node?.locked) {
        pendingSelectionRef.current = null
        return
      }
      pendingSelectionRef.current = selectNodeByEvent(event, nodeId)
    },
    [selectNodeByEvent],
  )

  const handleNodeMouseDown = useCallback(
    (event: ReactMouseEvent, nodeId: string) => {
      event.stopPropagation()
      const node = nodesRef.current.find((item) => item.id === nodeId)
      if (node?.locked) return
      const nextSelected = pendingSelectionRef.current ?? selectNodeByEvent(event, nodeId)
      pendingSelectionRef.current = null
      const allNodes = nodesRef.current
      /* 整组拖动：选中集合含分组时递归携带全部后代（N11 嵌套组） */
      const dragIds = new Set(nextSelected)
      allNodes.forEach((item) => {
        if (item.type === 'group' && dragIds.has(item.id)) descendantIdsOf(allNodes, item.id).forEach((cid) => dragIds.add(cid))
      })
      dragRef.current = {
        isDraggingNode: true,
        hasMoved: false,
        startX: event.clientX,
        startY: event.clientY,
        originNodeId: nodeId,
        initialSelectedNodes: allNodes.filter((item) => dragIds.has(item.id)).map((item) => ({ id: item.id, x: item.position.x, y: item.position.y })),
      }
      historyPausedRef.current = true
    },
    [descendantIdsOf, selectNodeByEvent],
  )

  /* ============================ 分组操作 ============================ */

  const groupSelectedNodes = useCallback(() => {
    const selectedIds = selectedNodeIdsRef.current
    if (selectedIds.size < 2) return /* 编组需 ≥2（N43） */
    const all = nodesRef.current
    const targets = all.filter((node) => selectedIds.has(node.id) && node.type !== 'group')
    if (!targets.length) return
    const bounds = nodesBounds(targets)
    if (!bounds) return
    const pad = 48
    const groupId = uid('group')
    const groupNode: CanvasNodeData = {
      id: groupId,
      type: 'group',
      title: `分组 ${all.filter((node) => node.type === 'group').length + 1}`,
      position: { x: bounds.minX - pad, y: bounds.minY - pad },
      width: bounds.maxX - bounds.minX + pad * 2,
      height: bounds.maxY - bounds.minY + pad * 2,
    }
    setNodes((prev) => [
      ...prev.map((node) => (targets.some((target) => target.id === node.id) ? { ...node, metadata: { ...node.metadata, groupId } } : node)),
      groupNode,
    ])
    setSelectedNodeIds(new Set([groupId]))
    setContextMenu(null)
  }, [])

  const ungroupSelectedGroups = useCallback(() => {
    const selectedIds = selectedNodeIdsRef.current
    const groups = nodesRef.current.filter((node) => node.type === 'group' && selectedIds.has(node.id))
    if (!groups.length) return
    const removeIds = new Set(groups.map((g) => g.id))
    /* 解散 = 删组框保留子节点（子组解一层） */
    setNodes((prev) =>
      prev
        .filter((n) => !removeIds.has(n.id))
        .map((n) => (n.metadata?.groupId && removeIds.has(n.metadata.groupId) ? { ...n, metadata: { ...n.metadata, groupId: undefined } } : n)),
    )
    setContextMenu(null)
  }, [])

  const toggleNodeHidden = useCallback((nodeId: string) => {
    setNodes((prev) => prev.map((node) => (node.id === nodeId ? { ...node, hidden: !node.hidden } : node)))
  }, [])

  const toggleNodeLocked = useCallback((nodeId: string) => {
    setNodes((prev) => prev.map((node) => (node.id === nodeId ? { ...node, locked: !node.locked } : node)))
  }, [])

  const reorderSelected = useCallback((direction: 'front' | 'back') => {
    const selectedIds = selectedNodeIdsRef.current
    if (!selectedIds.size) return
    const updates = reorderZ(nodesRef.current, Array.from(selectedIds), direction)
    setNodes((prev) => prev.map((node) => (updates[node.id] != null ? { ...node, zOrder: updates[node.id] } : node)))
  }, [])

  const finishNodeDrag = useCallback((clientX?: number, clientY?: number) => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
    if (!dragRef.current.isDraggingNode) return
    const currentViewport = viewportRef.current
    const dx = clientX == null ? 0 : (clientX - dragRef.current.startX) / currentViewport.k
    const dy = clientY == null ? 0 : (clientY - dragRef.current.startY) / currentViewport.k
    const initialPositions = dragRef.current.initialSelectedNodes
    const movedIds = new Set(initialPositions.map((item) => item.id))

    historyPausedRef.current = false
    if (dragRef.current.hasMoved && clientX != null && clientY != null) {
      setNodes((prev) => {
        /* 1) 应用位移 */
        let next = prev.map((node) => {
          const initial = initialPositions.find((item) => item.id === node.id)
          return initial ? { ...node, position: { x: initial.x + dx, y: initial.y + dy } } : node
        })
        /* 2) 更新归属分组（拖出边界自动解组 / 拖入新分组自动成组；组可嵌套 N11）
           需求2：内部节点移动不再自动收紧组框，分组尺寸仅由点击选中/手动缩放决定 */
        next = next.map((node) => {
          if (!movedIds.has(node.id) || node.type === 'group') return node
          const containing = findContainingGroupId(node, next)
          if (containing === node.metadata?.groupId) return node
          return { ...node, metadata: { ...node.metadata, groupId: containing } }
        })
        /* 3) 吸附进分组（组本身被拖动时也可落进父组；目标不能是自身后代，防环） */
        const dropTargetNode = findGroupDropTarget(movedIds, next)
        if (dropTargetNode) {
          const dropTarget = dropTargetNode.id
          const dropTargetIsDescendantOfMovedGroup = Array.from(movedIds).some(
            (mid) => next.find((n) => n.id === mid)?.type === 'group' && descendantIdsOf(next, mid).has(dropTarget),
          )
          if (!movedIds.has(dropTarget) && !dropTargetIsDescendantOfMovedGroup) {
            next = snapNodesIntoGroup(movedIds, next, dropTargetNode)
          }
        }
        return next
      })
    } else if (!dragRef.current.hasMoved && clientX != null) {
      /* 需求2：手动点击（未移动）选中分组框时，按内容自动适配一次大小 */
      const originId = dragRef.current.originNodeId
      if (originId && nodesRef.current.find((n) => n.id === originId)?.type === 'group') fitGroupToChildren(originId)
    }
    dragRef.current.isDraggingNode = false
    dragRef.current.hasMoved = false
    dragRef.current.originNodeId = ''
    dragRef.current.initialSelectedNodes = []
  }, [descendantIdsOf, fitGroupToChildren])

  /* ============================ 参考线（N34：真相在 refNodeIds） ============================ */

  const handleConnectStart = useCallback(
    (event: ReactMouseEvent, nodeId: string, handleType: 'source' | 'target') => {
      event.stopPropagation()
      setMouseWorld(screenToCanvas(event.clientX, event.clientY))
      connectingParamsRef.current = { nodeId, handleType }
      setConnectingParams({ nodeId, handleType })
      connectionTargetNodeIdRef.current = null
      setConnectionTargetNodeId(null)
      setSelectedConnection(null)
    },
    [screenToCanvas],
  )

  const getConnectionDropTarget = useCallback(
    (clientX: number, clientY: number, current: ConnectionHandle): { nodeId: string | null } => {
      const world = screenToCanvas(clientX, clientY)
      const scale = Math.max(viewportRef.current.k, MIN_SCALE)
      const padding = CONNECTION_NODE_HIT_PADDING / scale
      let bestNodeId: string | null = null
      ;[...nodesRef.current].reverse().forEach((node) => {
        if (bestNodeId) return
        if (node.id === current.nodeId) return
        if (node.type === 'group') return
        const hitsInside = world.x >= node.position.x - padding && world.x <= node.position.x + node.width + padding && world.y >= node.position.y - padding && world.y <= node.position.y + node.height + padding
        if (hitsInside) bestNodeId = node.id
      })
      return { nodeId: bestNodeId }
    },
    [screenToCanvas],
  )

  /** 最近一次连线的落点：用于「未选中节点」时仍能把这条线的参考图同步到右栏 */
  const [lineSyncTargetId, setLineSyncTargetId] = useState<string | null>(null)

  /** 从 X 右端口拖到 Y：语义「以 X 为参考生成 Y」→ Y.refNodeIds += X（N34） */
  const connectNodes = useCallback((current: ConnectionHandle, targetNodeId: string) => {
    if (current.nodeId === targetNodeId) return
    setNodes((prev) =>
      prev.map((n) => {
        if (n.id !== targetNodeId) return n
        const refs = n.metadata?.refNodeIds || []
        if (refs.includes(current.nodeId)) return n
        return { ...n, metadata: { ...n.metadata, refNodeIds: [...refs, current.nodeId] } }
      }),
    )
    setLineSyncTargetId(targetNodeId)
    setContextMenu(null)
  }, [])

  /** 删除参考线 = 从目标节点 refNodeIds 移除（§3.9：删线不丢引用是反的——线即引用，删线即删引用） */
  const deleteReference = useCallback((fromNodeId: string, toNodeId: string) => {
    setNodes((prev) =>
      prev.map((n) => (n.id === toNodeId ? { ...n, metadata: { ...n.metadata, refNodeIds: (n.metadata?.refNodeIds || []).filter((r) => r !== fromNodeId) } } : n)),
    )
    setSelectedConnection(null)
    setContextMenu(null)
  }, [])

  /* ============================ 参考线 → 右栏 Agent 参考条 ============================
     连线（refNodeIds）此前只在提交生成时被取用，参考条里看不到，用户会误以为参考没生效。
     这里把「当前节点 / 画布全部参考线」上的图片节点同步给 EpisodeDetail，由它替换
     line: 前缀的参考项：连线出现即显示、删线即消失、切换节点只显示当前节点的参考。
     只取 image 节点：视频/音频的 fileRef 传给图片模型会被判 400（同 getNodeRefFileRefs）。 */
  const syncLineRefFileRefs = useMemo(() => {
    const activeId = selectedNodeIds.size === 1 ? Array.from(selectedNodeIds)[0] : null
    // 只同步「当前选中节点」或「刚连线的落点」，绝不把全画布连线一次性灌进参考条：
    // 否则别的分镜的参考图会被带进本次生成，改变原有生成结果。
    const targetId = activeId || lineSyncTargetId
    if (!targetId) return []
    const target = nodes.find((n) => n.id === targetId)
    if (!target?.metadata?.refNodeIds?.length) return []
    return Array.from(new Set(target.metadata.refNodeIds))
      .map((id) => nodes.find((n) => n.id === id))
      .filter((n): n is CanvasNodeData => Boolean(n && n.type === 'image' && n.metadata?.fileRef))
      .map((n) => n.metadata!.fileRef!)
  }, [nodes, selectedNodeIds, lineSyncTargetId])
  const syncLineRefSignature = syncLineRefFileRefs.join('|')

  useEffect(() => {
    // 父组件的事件监听在挂载后才注册；延后一拍，保证画布上已有的历史连线也能回填
    const timer = window.setTimeout(() => {
      window.dispatchEvent(new CustomEvent('canvas-ref-lines-sync', { detail: syncLineRefFileRefs }))
    }, 80)
    return () => window.clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [syncLineRefSignature])

  /* ============================ 连线落空 → 以此节点生成（拖线松开空白处） ============================ */

  const createLinkedNode = useCallback(
    (sourceNodeId: string, kind: 'text' | 'image' | 'video' | 'audio', clientX: number, clientY: number) => {
      const source = nodesRef.current.find((n) => n.id === sourceNodeId)
      if (!source) return
      const world = screenToCanvas(clientX, clientY)
      const groupId = source.metadata?.groupId
      let node: CanvasNodeData
      if (kind === 'text') {
        node = makeTextNode({ x: world.x - TEXT_NODE_W / 2, y: world.y - 80 }, { title: nextNodeTitle(nodesRef.current, 'text'), groupId })
      } else if (kind === 'audio') {
        node = makeMediaNode('audio', { x: world.x - 170, y: world.y - 60 }, { title: nextNodeTitle(nodesRef.current, 'audio'), groupId })
      } else {
        node = makeMediaNode(kind, { x: world.x - 150, y: world.y - 110 }, { title: nextNodeTitle(nodesRef.current, kind), groupId })
      }
      /* 引用连线：线即引用（N34），Agent 打开时可回溯来源 */
      node.metadata = { ...node.metadata, refNodeIds: [sourceNodeId] }
      setNodes((prev) => [...prev, node])
      /* 纳入原节点的最小分组（若有），加入后收紧组框 */
      if (groupId) setNodes((prev) => fitGroupsRecursive(prev, new Set([groupId])))
      /* 节点 agent 记忆：源为图/视频时预置其内容为参考条（提示词不预置） */
      if ((source.type === 'image' || source.type === 'video') && source.metadata?.fileRef) {
        const fileRef = source.metadata.fileRef
        setNodes((prev) => prev.map((n) => (n.id === node.id ? { ...n, metadata: { ...n.metadata, agentRefs: [{ key: 'canvas-' + fileRef, fileRef, name: source.title || '参考' }] } } : n)))
      }
      setSelectedNodeIds(new Set([node.id]))
      setSelectedConnection(null)
      setLinkDropMenu(null)
      onOpenAgentPanelRef.current?.()
    },
    [fitGroupsRecursive, screenToCanvas],
  )

  /* ============================ 全局鼠标事件 ============================ */

  useEffect(() => {
    const handleGlobalMouseMove = (event: MouseEvent) => {
      const currentViewport = viewportRef.current
      if (dragRef.current.isDraggingNode) {
        const dx = (event.clientX - dragRef.current.startX) / currentViewport.k
        const dy = (event.clientY - dragRef.current.startY) / currentViewport.k
        if (Math.abs(event.clientX - dragRef.current.startX) > 3 || Math.abs(event.clientY - dragRef.current.startY) > 3) dragRef.current.hasMoved = true
        const initialPositions = dragRef.current.initialSelectedNodes
        if (rafRef.current) cancelAnimationFrame(rafRef.current)
        rafRef.current = requestAnimationFrame(() => {
          setNodes((prev) =>
            prev.map((node) => {
              const initial = initialPositions.find((item) => item.id === node.id)
              return initial ? { ...node, position: { x: initial.x + dx, y: initial.y + dy } } : node
            }),
          )
          rafRef.current = null
        })
        return
      }

      if (connectingParamsRef.current) {
        const dropTarget = getConnectionDropTarget(event.clientX, event.clientY, connectingParamsRef.current)
        connectionTargetNodeIdRef.current = dropTarget.nodeId
        setConnectionTargetNodeId(dropTarget.nodeId)
        setMouseWorld(screenToCanvas(event.clientX, event.clientY))
      }
    }

    const handleGlobalPointerMove = (event: PointerEvent) => {
      const currentSelection = selectionBoxRef.current
      if (!currentSelection) return
      if (event.buttons === 0) {
        selectionBoxRef.current = null
        setSelectionBox(null)
        return
      }
      const world = screenToCanvas(event.clientX, event.clientY)
      const rectX = Math.min(currentSelection.startWorldX, world.x)
      const rectY = Math.min(currentSelection.startWorldY, world.y)
      const rectW = Math.abs(world.x - currentSelection.startWorldX)
      const rectH = Math.abs(world.y - currentSelection.startWorldY)
      const nextSelected = new Set<string>(currentSelection.additive ? currentSelection.initialSelectedNodeIds : [])
      nodesRef.current.forEach((node) => {
        if (node.locked) return
        const intersects = rectX < node.position.x + node.width && rectX + rectW > node.position.x && rectY < node.position.y + node.height && rectY + rectH > node.position.y
        if (intersects) nextSelected.add(node.id)
      })
      const nextSelectionBox = { ...currentSelection, currentWorldX: world.x, currentWorldY: world.y }
      selectionBoxRef.current = nextSelectionBox
      setSelectionBox(nextSelectionBox)
      setSelectedNodeIds(nextSelected)
    }

    const handleGlobalMouseUp = (event: MouseEvent) => {
      finishNodeDrag(event.clientX, event.clientY)
      selectionBoxRef.current = null
      setSelectionBox(null)

      const currentConnection = connectingParamsRef.current
      if (currentConnection) {
        const dropTarget = getConnectionDropTarget(event.clientX, event.clientY, currentConnection)
        if (dropTarget.nodeId) {
          connectNodes(currentConnection, dropTarget.nodeId)
        } else if (containerRef.current?.contains(event.target as Node)) {
          /* 松开在画布空白处：弹「以此节点生成」菜单 */
          setLinkDropMenu({ sourceNodeId: currentConnection.nodeId, x: event.clientX, y: event.clientY })
        }
        connectingParamsRef.current = null
        setConnectingParams(null)
        connectionTargetNodeIdRef.current = null
        setConnectionTargetNodeId(null)
      }
    }

    const cancelNodeDrag = () => finishNodeDrag()

    window.addEventListener('mousemove', handleGlobalMouseMove)
    window.addEventListener('mouseup', handleGlobalMouseUp)
    window.addEventListener('pointerup', handleGlobalMouseUp)
    window.addEventListener('pointercancel', cancelNodeDrag)
    window.addEventListener('blur', cancelNodeDrag)
    window.addEventListener('pointermove', handleGlobalPointerMove)
    return () => {
      window.removeEventListener('mousemove', handleGlobalMouseMove)
      window.removeEventListener('mouseup', handleGlobalMouseUp)
      window.removeEventListener('pointerup', handleGlobalMouseUp)
      window.removeEventListener('pointercancel', cancelNodeDrag)
      window.removeEventListener('blur', cancelNodeDrag)
      window.removeEventListener('pointermove', handleGlobalPointerMove)
    }
  }, [connectNodes, finishNodeDrag, getConnectionDropTarget, screenToCanvas])

  /* ============================ 快捷键（N60：输入框内不劫持） ============================ */

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target instanceof Element ? event.target : null
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLSelectElement || target?.closest("[contenteditable='true'],[data-canvas-no-zoom]")) return

      const key = event.key.toLowerCase()
      const isModifierShortcut = event.metaKey || event.ctrlKey

      if (isModifierShortcut && !event.altKey && key === 'c' && window.getSelection()?.toString()) return

      if (isModifierShortcut && !event.altKey && key === 'z') {
        event.preventDefault()
        if (event.shiftKey) redoCanvas()
        else undoCanvas()
        return
      }
      if (isModifierShortcut && !event.altKey && key === 'y') {
        event.preventDefault()
        redoCanvas()
        return
      }
      if (isModifierShortcut && !event.altKey && key === 'a') {
        event.preventDefault()
        setSelectedNodeIds(new Set(nodesRef.current.map((node) => node.id)))
        setSelectedConnection(null)
        setContextMenu(null)
        return
      }
      if (isModifierShortcut && !event.altKey && key === 'c') {
        event.preventDefault()
        copySelectedNodes()
        return
      }
      if (isModifierShortcut && !event.altKey && key === 'v') {
        event.preventDefault()
        if (!pasteCopiedNodes()) void pasteSystemClipboard()
        return
      }
      /* Ctrl+D 复制副本（副本不带登记，N71/§3.10） */
      if (isModifierShortcut && !event.altKey && key === 'd') {
        event.preventDefault()
        duplicateSelected()
        return
      }
      /* Ctrl+G 编组 / Ctrl+Shift+G 解组 */
      if (isModifierShortcut && !event.altKey && key === 'g') {
        event.preventDefault()
        if (event.shiftKey) ungroupSelectedGroups()
        else groupSelectedNodes()
        return
      }
      if (isModifierShortcut && (event.key === ']' || event.key === '[')) {
        event.preventDefault()
        reorderSelected(event.key === ']' ? 'front' : 'back')
        return
      }
      if (event.key === 'Delete' || event.key === 'Backspace') {
        if (selectedNodeIdsRef.current.size) {
          event.preventDefault()
          deleteNodes(new Set(selectedNodeIdsRef.current))
        } else if (selectedConnection) {
          event.preventDefault()
          deleteReference(selectedConnection.from, selectedConnection.to)
        }
        return
      }
      if (event.key === 'Escape') {
        setSelectedNodeIds(new Set())
        setSelectedConnection(null)
        setContextMenu(null)
        setSelectionBox(null)
        setLightbox(null)
        setLinkDropMenu(null)
        connectingParamsRef.current = null
        setConnectingParams(null)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [copySelectedNodes, deleteNodes, deleteReference, duplicateSelected, groupSelectedNodes, pasteCopiedNodes, pasteSystemClipboard, redoCanvas, reorderSelected, selectedConnection, undoCanvas, ungroupSelectedGroups])

  /* 连线生成菜单：点击菜单外部关闭 */
  useEffect(() => {
    if (!linkDropMenu) return
    const handlePointerDown = (event: PointerEvent) => {
      if (linkDropMenuRef.current && event.target instanceof Node && linkDropMenuRef.current.contains(event.target)) return
      setLinkDropMenu(null)
    }
    window.addEventListener('pointerdown', handlePointerDown)
    return () => window.removeEventListener('pointerdown', handlePointerDown)
  }, [linkDropMenu])

  /* ============================ 文件拖放（N53：拖放点落节点，落在组内则归组） ============================ */

  const jsonInputRef = useRef<HTMLInputElement>(null)

  const handleAddNodeRequest = useCallback(
    (type: CanvasNodeType) => {
      /* 新建空白占位节点（本地导入统一走「添加内容…」/ 文件拖放） */
      createNode(type)
    },
    [createNode],
  )

  const handleDrop = useCallback(
    (event: React.DragEvent<HTMLDivElement>) => {
      event.preventDefault()
      const files = Array.from(event.dataTransfer.files || [])
      if (!files.length) return
      const world = screenToCanvas(event.clientX, event.clientY)
      /* 拖放点落在组内 → 节点归入该组（§3.10） */
      const hitNode = nodesRef.current.find((n) => {
        if (n.type !== 'group') return false
        return world.x >= n.position.x && world.x <= n.position.x + n.width && world.y >= n.position.y && world.y <= n.position.y + n.height
      })
      void importFiles(files, world, hitNode?.id)
    },
    [importFiles, screenToCanvas],
  )

  /* ============================ 视口操作 ============================ */

  const setZoomScale = useCallback(
    (nextScale: number) => {
      const clampedScale = clamp(nextScale, MIN_SCALE, MAX_SCALE)
      setViewport((prev) => ({
        x: size.width / 2 - ((size.width / 2 - prev.x) / prev.k) * clampedScale,
        y: size.height / 2 - ((size.height / 2 - prev.y) / prev.k) * clampedScale,
        k: clampedScale,
      }))
    },
    [size.height, size.width],
  )

  const resetViewport = useCallback(() => {
    setViewport({ x: size.width / 2, y: size.height / 2, k: 1 })
    setContextMenu(null)
  }, [size.height, size.width])

  const fitViewport = useCallback(() => {
    const bounds = nodesBounds(nodesRef.current)
    if (!bounds) {
      resetViewport()
      return
    }
    const w = bounds.maxX - bounds.minX
    const h = bounds.maxY - bounds.minY
    const pad = 120
    const k = clamp(Math.min((size.width - pad) / w, (size.height - pad) / h), MIN_SCALE, MAX_SCALE)
    setViewport({ x: size.width / 2 - (bounds.minX + w / 2) * k, y: size.height / 2 - (bounds.minY + h / 2) * k, k })
  }, [resetViewport, size.height, size.width])

  const focusNode = useCallback((nodeId: string) => {
    const node = nodesRef.current.find((item) => item.id === nodeId)
    if (!node) return
    const targetScale = clamp(Math.min(size.width / (node.width + 320), size.height / (node.height + 320), 1.5), MIN_SCALE, MAX_SCALE)
    setViewport({
      x: size.width / 2 - (node.position.x + node.width / 2) * targetScale,
      y: size.height / 2 - (node.position.y + node.height / 2) * targetScale,
      k: targetScale,
    })
  }, [size.height, size.width])

  /* ============================ 整理（N68：只对选区） ============================ */

  const applyPositionDeltas = useCallback((prev: CanvasNodeData[], updates: Record<string, Position>) => {
    if (!Object.keys(updates).length) return prev
    return prev.map((node) => {
      const delta = updates[node.id]
      if (!delta) return node
      return { ...node, position: { x: node.position.x + delta.x, y: node.position.y + delta.y } }
    })
  }, [])

  const fitGroupsAfterLayout = useCallback((prev: CanvasNodeData[], affectedGroupIds: Set<string>): CanvasNodeData[] => fitGroupsRecursive(prev, affectedGroupIds), [fitGroupsRecursive])

  const handleAlignAction = useCallback((action: AlignAction) => {
    const selectedIds = selectedNodeIdsRef.current
    const all = nodesRef.current
    const targets = all.filter((node) => selectedIds.has(node.id))
    if (!targets.length) return
    const selectedGroups = targets.filter((node) => node.type === 'group')
    if (selectedGroups.length) {
      const unitIds = new Set<string>()
      all.forEach((node) => {
        if (node.type === 'group' && selectedIds.has(node.id)) unitIds.add(node.id)
        else if (node.type !== 'group' && selectedIds.has(node.id) && !node.metadata?.groupId) unitIds.add(node.id)
      })
      const units = buildLayoutUnits(all).filter((unit) => unitIds.has(unit.id))
      if (!units.length) return
      let updates: Record<string, Position> = {}
      if (action === 'distributeX') updates = distributeNodes(units, 'x')
      else if (action === 'distributeY') updates = distributeNodes(units, 'y')
      else if (action === 'grid') updates = gridLayoutNodes(units, { cols: 4, gap: 60 })
      else updates = alignNodes(units, action)
      setNodes((prev) => applyUnitUpdates(prev, units, updates))
    } else {
      let updates: Record<string, Position> = {}
      if (action === 'distributeX') updates = distributeNodes(targets, 'x')
      else if (action === 'distributeY') updates = distributeNodes(targets, 'y')
      else if (action === 'grid') updates = gridLayoutNodes(targets, { cols: 4, gap: 60 })
      else updates = alignNodes(targets, action)
      const affectedGroups = new Set(targets.map((node) => node.metadata?.groupId).filter((groupId): groupId is string => Boolean(groupId)))
      setNodes((prev) => fitGroupsAfterLayout(applyPositionDeltas(prev, updates), affectedGroups))
    }
    setContextMenu(null)
  }, [applyPositionDeltas, fitGroupsAfterLayout])

  /* 一键整理：只对选中范围生效（N68），未选中提示先框选 */
  const tidyUpSelection = useCallback(() => {
    const selectedIds = selectedNodeIdsRef.current
    if (!selectedIds.size) {
      onToastRef.current?.('先框选要整理的节点', 'info')
      return
    }
    handleAlignAction('grid')
  }, [handleAlignAction])

  /* ============================ 生成（节点态 + 轮询 + 原参数重试） ============================ */

  const toast = useCallback((msg: string, type: 'success' | 'error' | 'info' = 'info') => onToastRef.current?.(msg, type), [])

  /** 失败分类兜底：后端已随任务下发 failureKind，这里只兜住旧接口缺字段的情况 */
  const classifyFail = useCallback((error?: string): GenFailKind => classifyJobError(error), [])

  /** 落点节点置生成中态；nodeId=null 视口中心新建空占位（N42） */
  const markNodeGeneratingImpl = useCallback((nodeId: string | null, jobId: number, lastGen: NodeLastGen, refNodeIds?: string[]): string => {
    let targetId = nodeId
    if (!targetId) {
      const center = getCanvasCenter()
      const type = lastGen.type === 'video' ? 'video' : lastGen.type === 'text' ? 'text' : 'image'
      const spec = type === 'video' ? { width: 320, height: 220 } : type === 'text' ? { width: TEXT_NODE_W, height: TEXT_NODE_H } : { width: 300, height: 240 }
      const newNode: CanvasNodeData = {
        id: uid(type),
        type,
        title: nextNodeTitle(nodesRef.current, type),
        position: { x: center.x - spec.width / 2, y: center.y - spec.height / 2 },
        width: spec.width,
        height: spec.height,
        metadata: { content: '', status: 'idle' },
      }
      setNodes((prev) => [...prev, newNode])
      targetId = newNode.id
    }
    const finalId = targetId
    setNodes((prev) =>
      prev.map((n) =>
        n.id === finalId
          ? {
              ...n,
              metadata: {
                ...n.metadata,
                genJobId: jobId,
                genStatus: 'generating',
                lastGen,
                refNodeIds: refNodeIds && refNodeIds.length ? refNodeIds : n.metadata?.refNodeIds,
              },
            }
          : n,
      ),
    )
    pollingJobsRef.current.set(finalId, jobId)
    return finalId
  }, [getCanvasCenter])

  /** 生成成功落位：第一项覆盖目标节点，其余就近新建（N31） */
  const applyGeneratedOutputsImpl = useCallback((targetNodeId: string, outputs: GeneratedOutputItem[], refNodeIds?: string[]) => {
    if (!outputs.length) return
    const target = nodesRef.current.find((n) => n.id === targetNodeId)
    const applyOne = (nodeId: string, fileRef: string, type: 'image' | 'video') => {
      const url = `/api/files/${fileRef}`
      setNodes((prev) =>
        prev.map((n) =>
          n.id === nodeId
            ? {
                ...n,
                type: type === 'video' ? 'video' : 'image',
                metadata: {
                  ...n.metadata,
                  content: url,
                  fileRef,
                  outputId: undefined,
                  status: 'success',
                  genJobId: undefined,
                  genStatus: undefined,
                  genFailKind: undefined,
                  genFailLabel: undefined,
                  genError: undefined,
                  refNodeIds: refNodeIds && refNodeIds.length ? refNodeIds : n.metadata?.refNodeIds,
                },
              }
            : n,
        ),
      )
    }
    const first = outputs[0]
    const firstType: 'image' | 'video' = first.type === 'VIDEO' ? 'video' : 'image'
    if (target) {
      /* 读真实尺寸做等面积适配（N69） */
      if (firstType === 'image') {
        const image = new Image()
        image.onload = () => {
          const sz = equalAreaSize(image.naturalWidth, image.naturalHeight)
          setNodes((prev) => prev.map((n) => (n.id === targetNodeId ? { ...n, width: sz.width, height: sz.height, metadata: { ...n.metadata, naturalWidth: image.naturalWidth, naturalHeight: image.naturalHeight } } : n)))
        }
        image.src = `/api/files/${first.fileRef}`
      }
      applyOne(targetNodeId, first.fileRef, firstType)
    }
    /* 其余产出就近新建 */
    if (outputs.length > 1 && target) {
      const extra = outputs.slice(1)
      const addNodes: CanvasNodeData[] = []
      extra.forEach((out, i) => {
        const type: 'image' | 'video' = out.type === 'VIDEO' ? 'video' : 'image'
        const node = makeMediaNode(type, { x: target.position.x + target.width + 40 + i * 340, y: target.position.y }, {
          title: nextNodeTitle([...nodesRef.current, ...addNodes], type),
          groupId: target.metadata?.groupId,
          fileRef: out.fileRef,
        })
        addNodes.push(node)
      })
      setNodes((prev) => [...prev, ...addNodes])
    }
    pollingJobsRef.current.delete(targetNodeId)
  }, [])

  const markNodeFailedImpl = useCallback((nodeId: string, failKind: GenFailKind, error?: string, failLabel?: string) => {
    setNodes((prev) =>
      prev.map((n) =>
        n.id === nodeId
          ? { ...n, metadata: { ...n.metadata, genStatus: 'failed', genFailKind: failKind, genFailLabel: failLabel, genError: error } }
          : n,
      ),
    )
    pollingJobsRef.current.delete(nodeId)
  }, [])

  /** 节点原参数重新生成 / 重试（N46/N70）：画布内直接重发画布生成接口 */
  const retryGenerate = useCallback(async (nodeId: string) => {
    const node = nodesRef.current.find((n) => n.id === nodeId)
    if (!node) return
    const lastGen = node.metadata?.lastGen
    if (!lastGen || !lastGen.prompt) {
      toast('该节点没有生成记录，请从右侧生成栏发起', 'info')
      return
    }
    /* 同节点任务未结束时入口置灰（N48） */
    if (node.metadata?.genStatus === 'generating') return
    const kind = node.type === 'video' ? 'video' : 'image'
    /* 参考图只取参考线上的图片节点（视频/音频文件的 fileRef 不能当参考图传给模型） */
    const refs = Array.from(
      new Set(
        (node.metadata?.refNodeIds || [])
          .map((id) => nodesRef.current.find((n) => n.id === id))
          .filter((n): n is CanvasNodeData => Boolean(n && n.type === 'image' && n.metadata?.fileRef))
          .map((n) => n.metadata!.fileRef!),
      ),
    )
    /* 落点所在已登记分镜组 → shotId（产出归属） */
    let shotId: number | null = null
    if (node.metadata?.groupId) {
      const group = nodesRef.current.find((n) => n.id === node.metadata!.groupId)
      if (group && isShotGroup(group)) shotId = shotIdOfGroup(group)
    }
    const body: Record<string, unknown> = {
      prompt: lastGen.prompt,
      aspectRatio: lastGen.aspectRatio || aspectRatio,
      count: 1,
      shotId: shotId ?? 0,
    }
    /* 空值不下发：model/resolution 为空时交给后端取默认值，
       否则模型接口会收到空 model 直接 400（前端统一显示「模型出错，请重试」） */
    if (lastGen.model) body.model = lastGen.model
    if (lastGen.resolution) body.resolution = lastGen.resolution
    if (lastGen.duration) body.duration = lastGen.duration
    if (lastGen.mode) body.mode = lastGen.mode
    /* 种子原样下发：同提示词 + 同参数 + 同种子可确定性复现同一结果 */
    if (lastGen.seed != null) body.seed = lastGen.seed
    if (refs.length) body.referenceFileRefs = refs
    try {
      const job = await api<{ id: number }>(`/api/workshop/canvas/generate-${kind}`, { method: 'POST', body: JSON.stringify(body) })
      markNodeGeneratingImpl(nodeId, job.id, lastGen, node.metadata?.refNodeIds)
    } catch (err: any) {
      toast(err?.message || '发起生成失败', 'error')
    }
  }, [aspectRatio, markNodeGeneratingImpl, toast])

  /* 生成任务轮询（含刷新恢复；N42/N48） */
  useEffect(() => {
    if (!projectLoaded) return
    const timer = setInterval(async () => {
      if (pollingJobsRef.current.size === 0) return
      const entries = Array.from(pollingJobsRef.current.entries())
      for (const [nodeId, jobId] of entries) {
        try {
          const job = await api<{ status: string; error?: string; failureKind?: GenFailKind; failureLabel?: string }>(
            `/api/workshop/jobs/${jobId}`,
          )
          if (job.status === 'SUCCEEDED') {
            const outputs = await api<GeneratedOutputItem[]>(`/api/workshop/jobs/${jobId}/outputs`)
            applyGeneratedOutputsImpl(nodeId, outputs || [])
          } else if (job.status === 'FAILED' || job.status === 'CANCELLED') {
            markNodeFailedImpl(nodeId, job.failureKind || classifyFail(job.error), job.error, job.failureLabel)
          }
        } catch {
          /* 网络抖动下轮次跳过 */
        }
      }
    }, 2500)
    return () => clearInterval(timer)
  }, [projectLoaded, applyGeneratedOutputsImpl, markNodeFailedImpl, classifyFail])

  /* ============================ 成片（N50：右下角成片段节点） ============================ */

  const handleCompose = useCallback(async () => {
    const eid = activeEpisodeId
    if (!eid) return
    setComposing(true)
    try {
      const resp = await api<{ jobId?: number; status?: string; error?: string }>(`/api/workshop/episodes/${eid}/compose`, {
        method: 'POST',
        body: JSON.stringify({ aspectRatio, resolution: composeResolution }),
      })
      if (resp.error) {
        toast(resp.error, 'error')
        setComposing(false)
        return
      }
      if (!resp.jobId) {
        setComposing(false)
        return
      }
      /* 复用已有成片段节点（不堆叠）；否则画布右下角新建 */
      let composeNode = nodesRef.current.find((n) => n.metadata?.composeJobId != null)
      let nodeId: string
      if (composeNode) {
        nodeId = composeNode.id
      } else {
        const rect = containerRef.current?.getBoundingClientRect()
        const pos = screenToCanvas((rect?.left || 0) + (rect?.width || size.width) - 200, (rect?.top || 0) + (rect?.height || size.height) - 150)
        const node = makeMediaNode('video', { x: pos.x - 160, y: pos.y - 110 }, { title: '成片段' })
        node.metadata = { ...node.metadata, composeJobId: resp.jobId, composeStatus: 'generating' }
        setNodes((prev) => [...prev, node])
        nodeId = node.id
      }
      setNodes((prev) => prev.map((n) => (n.id === nodeId ? { ...n, metadata: { ...n.metadata, composeJobId: resp.jobId, composeStatus: 'generating', genStatus: undefined, fileRef: undefined, content: '' } } : n)))
      /* 轮询 compose-status（复用上一次 jobId 节点） */
      const poll = setInterval(async () => {
        try {
          const st = await api<{ status: string; result?: string; error?: string }>(`/api/workshop/episodes/${eid}/compose-status`)
          if (st.status === 'SUCCEEDED' && st.result && !st.result.startsWith('[')) {
            clearInterval(poll)
            setComposing(false)
            setNodes((prev) =>
              prev.map((n) => (n.id === nodeId ? { ...n, metadata: { ...n.metadata, composeStatus: undefined, fileRef: st.result, content: `/api/files/${st.result}`, status: 'success' } } : n)),
            )
          } else if (st.status === 'SUCCEEDED') {
            /* 降级列表模式（无拼接文件）：节点呈现失败态提示手动下载各段 */
            clearInterval(poll)
            setComposing(false)
            setNodes((prev) => prev.map((n) => (n.id === nodeId ? { ...n, metadata: { ...n.metadata, composeStatus: 'failed', genError: '拼接降级为分段列表，请逐段下载' } } : n)))
          } else if (st.status === 'FAILED') {
            clearInterval(poll)
            setComposing(false)
            setNodes((prev) => prev.map((n) => (n.id === nodeId ? { ...n, metadata: { ...n.metadata, composeStatus: 'failed', genError: st.error || '拼接失败' } } : n)))
          }
        } catch {
          /* 轮询跳过 */
        }
      }, 2000)
    } catch (err: any) {
      toast(err?.message || '成片发起失败', 'error')
      setComposing(false)
    }
  }, [activeEpisodeId, screenToCanvas, size.height, size.width, toast, aspectRatio, composeResolution])

  /* ============================ 定稿（N36/N44：本地写 isFinal，后端 PUT 派生） ============================ */

  const toggleFinalize = useCallback((nodeId: string) => {
    const node = nodesRef.current.find((n) => n.id === nodeId)
    if (!node) return
    if (node.type !== 'video') {
      toast('成片按视频拼接，图片不能定稿', 'info')
      return
    }
    /* 仅已登记组内可定稿（N13） */
    const groupId = node.metadata?.groupId
    const group = groupId ? nodesRef.current.find((n) => n.id === groupId) : null
    if (!group || !isShotGroup(group)) {
      toast('请先把所在组传入分镜列表，再设为定稿', 'info')
      return
    }
    const next = !node.metadata?.isFinal
    setNodes((prev) =>
      prev.map((n) => {
        if (n.id === nodeId) {
          const meta = { ...n.metadata }
          if (next) meta.isFinal = true
          else delete meta.isFinal
          return { ...n, metadata: meta }
        }
        /* 同组设新清旧（N36） */
        if (next && n.metadata?.isFinal && n.metadata?.groupId === groupId) {
          const meta = { ...n.metadata }
          delete meta.isFinal
          return { ...n, metadata: meta }
        }
        /* 组头定稿星标 */
        if (n.id === groupId) {
          return { ...n, metadata: { ...n.metadata, isFinal: next } }
        }
        return n
      }),
    )
    toast(next ? '已设为定稿（保存后生效）' : '已取消定稿', 'success')
  }, [toast])

  /* ============================ 登记分镜（N7/N65：空组也可登记） ============================ */

  const registerShotGroup = useCallback(async (groupId: string) => {
    const group = nodesRef.current.find((n) => n.id === groupId)
    if (!group || group.type !== 'group') return
    /* 已登记 → 禁用；分镜内不得再登记（N35） */
    if (isShotGroup(group)) return
    let parent = group.metadata?.groupId ? nodesRef.current.find((n) => n.id === group.metadata!.groupId) : null
    while (parent && !isShotGroup(parent)) {
      parent = parent.metadata?.groupId ? nodesRef.current.find((n) => n.id === parent!.metadata!.groupId) : null
    }
    if (parent && isShotGroup(parent)) {
      toast('分镜内不得再登记分镜', 'info')
      return
    }
    if (!activeEpisodeId) return
    try {
      /* 画布 → Shot：登记时把组内分镜稿正文一并写入 description */
      const docNode =
        nodesRef.current.find((n) => n.type === 'text' && n.metadata?.groupId === groupId && n.metadata?.shotDoc) ||
        nodesRef.current.find((n) => n.type === 'text' && n.metadata?.groupId === groupId)
      const description = docNode?.metadata?.content || ''
      const shot = await api<{ id: number }>(`/api/workshop/episodes/${activeEpisodeId}/shots`, {
        method: 'POST',
        body: JSON.stringify({ title: group.title || '未命名分镜', description }),
      })
      setNodes((prev) =>
        prev.map((n) => {
          if (n.id === groupId) {
            return { ...n, title: n.title || '未命名分镜', metadata: { ...n.metadata, kind: 'shot-group', shotId: shot.id } }
          }
          if (docNode && n.id === docNode.id) {
            return { ...n, metadata: { ...n.metadata, shotDoc: true, shotDocSynced: description } }
          }
          return n
        }),
      )
      toast('已传入分镜列表', 'success')
    } catch (err: any) {
      toast(err?.message || '登记失败', 'error')
    }
  }, [activeEpisodeId, toast])

  /* ============================ 导入 / 导出 JSON ============================ */

  const exportCanvasJson = useCallback(async () => {
    const project = useCanvasStore.getState().projects.find((p) => p.id === activeProjectId)
    const payload: Record<string, unknown> = {
      version: 2,
      title: project?.title || '画布',
      exportedAt: new Date().toISOString(),
      nodes: nodesRef.current.map((node) => {
        const metadata = { ...node.metadata }
        delete metadata.storageKey
        return { ...node, metadata }
      }),
    }
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    downloadUrl(url, `${project?.title || '画布'}-${new Date().toISOString().slice(0, 10)}.json`)
    setTimeout(() => URL.revokeObjectURL(url), 5000)
    setContextMenu(null)
  }, [activeProjectId])

  const importCanvasJson = useCallback(
    async (file: File) => {
      try {
        const text = await file.text()
        const payload = JSON.parse(text) as { nodes?: CanvasNodeData[] }
        if (!Array.isArray(payload.nodes)) throw new Error('文件格式不正确')
        const restored = payload.nodes
          .filter((node) => node && typeof node.id === 'string' && node.type)
          .map((node) => ({ ...node, id: uid(node.type || 'node'), metadata: node.metadata ? { ...node.metadata } : undefined }))
        setNodes((prev) => [...prev, ...restored])
        setSelectedNodeIds(new Set(restored.map((n) => n.id)))
      } catch (err) {
        feedback.error(err instanceof Error ? `导入失败：${err.message}` : '导入失败')
      }
    },
    [],
  )

  /* ============================ 右键菜单（§3.10 矩阵） ============================ */

  const handleBackgroundContextMenu = useCallback((event: React.MouseEvent) => {
    event.preventDefault()
    setContextMenu({ type: 'background', x: event.clientX, y: event.clientY, worldX: screenToCanvas(event.clientX, event.clientY).x, worldY: screenToCanvas(event.clientX, event.clientY).y })
  }, [screenToCanvas])

  const handleNodeContextMenu = useCallback((event: ReactMouseEvent, nodeId: string) => {
    event.preventDefault()
    event.stopPropagation()
    setContextMenu({ type: 'node', x: event.clientX, y: event.clientY, nodeId })
  }, [])

  const handleConnectionContextMenu = useCallback((event: ReactMouseEvent<SVGPathElement>, from: string, to: string) => {
    event.preventDefault()
    setSelectedConnection({ from, to })
    setContextMenu({ type: 'connection', x: event.clientX, y: event.clientY, fromNodeId: from, toNodeId: to })
  }, [])

  const downloadNode = useCallback((nodeId: string) => {
    const node = nodesRef.current.find((item) => item.id === nodeId)
    if (!node?.metadata?.content) return
    const ext = node.type === 'video' ? 'mp4' : node.type === 'audio' ? 'mp3' : node.metadata.mimeType?.includes('png') ? 'png' : 'jpg'
    downloadUrl(node.metadata.content, `${node.title || node.type}-${node.id}.${ext}`)
  }, [])

  /** 保存到资产库（复用 /outputs/{id}/save-to-library，仅产出节点） */
  const saveNodeToLibrary = useCallback(async (nodeId: string) => {
    const node = nodesRef.current.find((n) => n.id === nodeId)
    if (!node?.metadata?.outputId) {
      toast('该节点没有产出记录，无法入库（导入的节点不入图库）', 'info')
      return
    }
    try {
      await api(`/api/workshop/outputs/${node.metadata.outputId}/save-to-library`, { method: 'POST' })
      toast('已保存到资产库', 'success')
    } catch (err: any) {
      toast(err?.message || '入库失败', 'error')
    }
  }, [toast])

  /* ============================ 灯箱（N51/N52） ============================ */

  const openLightbox = useCallback((nodeId: string) => {
    const node = nodesRef.current.find((n) => n.id === nodeId)
    if (!node?.metadata?.content) return
    setLightbox({
      kind: node.type === 'video' ? 'video' : 'image',
      src: node.metadata.content,
      title: node.title,
    })
  }, [])

  /** 文本节点放大预览并编辑（灯箱内草稿态，保存回写节点正文） */
  const openTextPreview = useCallback((nodeId: string) => {
    const node = nodesRef.current.find((n) => n.id === nodeId)
    if (!node) return
    setLightbox({
      kind: 'text',
      src: '',
      content: node.metadata?.content || '',
      title: node.title,
      nodeId,
    })
  }, [])

  const contextMenuActions = useMemo<CanvasContextMenuAction[]>(() => {
    if (!contextMenu) return []
    if (contextMenu.type === 'node') {
      const node = nodesRef.current.find((item) => item.id === contextMenu.nodeId)
      if (!node) return []
      const actions: CanvasContextMenuAction[] = []
      const selectedIds = selectedNodeIdsRef.current
      const multi = selectedIds.size > 1 && selectedIds.has(node.id)

      if (node.type === 'group') {
        const registered = isShotGroup(node)
        const sid = registered ? shotIdOfGroup(node) : null
        if (registered && sid != null) {
          actions.push({ key: 'open-in-list', label: '在列表中打开', icon: <ListIcon size={14} />, onClick: () => onOpenShotInListRef.current?.(sid!) })
          actions.push({ key: 'unregister', label: '从分镜列表移除（内容保留）', icon: <Ungroup size={14} />, onClick: () => onDeleteShotUnregisterRef.current?.(sid!) })
          actions.push({ key: 'divider-s', divider: true, label: '' })
        } else {
          actions.push({ key: 'register', label: '传入分镜列表', icon: <Clapperboard size={14} />, onClick: () => void registerShotGroup(node.id) })
        }
        actions.push({ key: 'import-into-group', label: '导入内容到组…', icon: <FolderInput size={14} />, onClick: () => setContentPicker({ mode: 'into-group', groupId: node.id }) })
        actions.push({ key: 'select-children', label: '全选组内节点', icon: <Boxes size={14} />, onClick: () => setSelectedNodeIds(new Set(descendantIdsOf(nodesRef.current, node.id))) })
        actions.push({ key: 'fit-group', label: '适应子节点大小', icon: <Crosshair size={14} />, onClick: () => fitGroupToChildren(node.id) })
        if (!registered) actions.push({ key: 'ungroup', label: '解散分组（保留子节点）', icon: <Ungroup size={14} />, onClick: () => { setSelectedNodeIds(new Set([node.id])); ungroupSelectedGroups() } })
        actions.push({ key: 'divider-z', divider: true, label: '' })
      } else if (multi) {
        /* 多选右键 = 编组与批量操作（N43） */
        actions.push({ key: 'group', label: '编组（输入组名=组标题）', icon: <Group size={14} />, onClick: groupSelectedNodes })
        actions.push({ key: 'align', label: '一键对齐 / 网格整理', icon: <LayoutGrid size={14} />, onClick: () => handleAlignAction('grid') })
        actions.push({ key: 'as-refs', label: '一起作为参考源（填入右栏参考条）', icon: <Sparkles size={14} />, onClick: () => {
          const fileRefs = nodesRef.current.filter((n) => selectedIds.has(n.id) && n.metadata?.fileRef).map((n) => n.metadata!.fileRef!)
          if (!fileRefs.length) {
            toast('选中节点里没有可作参考的图片/视频', 'info')
            return
          }
          window.dispatchEvent(new CustomEvent('canvas-refs-to-agent', { detail: fileRefs }))
          onOpenAgentPanelRef.current?.()
        } })
        actions.push({ key: 'split-disabled', label: 'AI 拆分镜（只能对一个文本节点）', icon: <Sparkles size={14} />, disabled: true })
        actions.push({ key: 'divider-z', divider: true, label: '' })
      } else {
        /* 单选节点：按类型给菜单（§3.10） */
        if (node.type === 'text') {
          const content = node.metadata?.content || ''
          const splitDisabled = !content.trim()
          actions.push({
            key: 'preview-edit',
            label: '放大预览并编辑',
            icon: <Eye size={14} />,
            onClick: () => openTextPreview(node.id),
          })
          actions.push({
            key: 'split',
            label: splitDisabled ? 'AI 拆分镜（正文为空）' : 'AI 拆分镜',
            icon: <Sparkles size={14} />,
            disabled: splitDisabled,
            onClick: () => onSplitStoryboardRef.current?.(content.slice(0, SPLIT_TEXT_LIMIT), node.id),
          })
        }
        actions.push({ key: 'import-content', label: node.type === 'text' ? '导入内容…' : '替换图片/视频…', icon: <FolderInput size={14} />, onClick: () => setContentPicker({ mode: 'fill-node', nodeId: node.id }) })
        if (node.metadata?.lastGen || node.metadata?.importedFrom || node.metadata?.outputId) {
          actions.push({ key: 'gen-detail', label: '生成详情', icon: <Info size={14} />, onClick: () => setGenDetailNodeId(node.id) })
        }
        if (node.metadata?.lastGen?.prompt) {
          actions.push({ key: 'regen', label: '按原参数重新生成', icon: <RefreshCw size={14} />, onClick: () => void retryGenerate(node.id) })
        }
        if (node.type === 'image' || node.type === 'video') {
          actions.push({ key: 'save-library', label: '保存到资产库', icon: <Star size={14} />, onClick: () => void saveNodeToLibrary(node.id) })
          actions.push({
            key: 'finalize',
            label: node.metadata?.isFinal ? '取消定稿' : '设为定稿',
            icon: <Star size={14} />,
            disabled: node.type !== 'video',
            onClick: () => toggleFinalize(node.id),
          })
        }
        if (node.metadata?.content) {
          if (node.type === 'image' || node.type === 'video') {
            actions.push({ key: 'preview', label: node.type === 'video' ? '播放（灯箱）' : '查看大图（灯箱）', icon: <Eye size={14} />, onClick: () => openLightbox(node.id) })
          }
          actions.push({ key: 'download', label: '下载内容', icon: <Download size={14} />, onClick: () => downloadNode(node.id) })
        }
        actions.push({ key: 'copy', label: '创建副本', icon: <Copy size={14} />, onClick: () => { setSelectedNodeIds(new Set([node.id])); duplicateSelected() } })
        actions.push({ key: 'divider-z', divider: true, label: '' })
      }
      actions.push({ key: 'front', label: '置顶', icon: <ArrowUpToLine size={14} />, onClick: () => { setSelectedNodeIds(new Set([node.id])); reorderSelected('front') } })
      actions.push({ key: 'back', label: '置底', icon: <ArrowDownToLine size={14} />, onClick: () => { setSelectedNodeIds(new Set([node.id])); reorderSelected('back') } })
      actions.push(
        node.locked
          ? { key: 'unlock', label: '解锁节点', icon: <Unlock size={14} />, onClick: () => toggleNodeLocked(node.id) }
          : { key: 'lock', label: '锁定节点', icon: <Lock size={14} />, onClick: () => toggleNodeLocked(node.id) },
      )
      const registeredGroup = isShotGroup(node)
      actions.push({
        key: 'delete',
        label: registeredGroup ? '删除分镜组（含列表登记与组内节点）' : node.type === 'group' ? '删除组（含组内节点）' : multi ? '删除选中节点' : '删除节点',
        icon: <Trash2 size={14} />,
        danger: true,
        onClick: () => deleteNodes(new Set([node.id])),
      })
      return actions
    }
    if (contextMenu.type === 'connection') {
      return [{ key: 'delete-ref', label: '删除参考关系', icon: <Trash2 size={14} />, danger: true, onClick: () => deleteReference(contextMenu.fromNodeId, contextMenu.toNodeId) }]
    }
    /* 空白右键：添加内容 + 新建（本地导入统一走「添加内容…」/ 文件拖放，N53） */
    return [
      { key: 'add-content', label: '添加内容…（用户 / 项目 / 分镜素材与产出）', icon: <Plus size={14} />, onClick: () => setContentPicker({ mode: 'add-at', position: { x: contextMenu.worldX, y: contextMenu.worldY } }) },
      { key: 'divider-0', divider: true, label: '' },
      { key: 'text', label: '新建文本节点', icon: <TypeIcon size={14} />, onClick: () => createNode('text', { x: contextMenu.worldX, y: contextMenu.worldY }) },
      { key: 'image', label: '新建图片节点', icon: <ImageIcon size={14} />, onClick: () => createNode('image', { x: contextMenu.worldX, y: contextMenu.worldY }) },
      { key: 'video', label: '新建视频节点', icon: <VideoIcon size={14} />, onClick: () => createNode('video', { x: contextMenu.worldX, y: contextMenu.worldY }) },
      { key: 'audio', label: '新建音频节点', icon: <Music2 size={14} />, onClick: () => createNode('audio', { x: contextMenu.worldX, y: contextMenu.worldY }) },
      { key: 'group', label: '新建分组框', icon: <Boxes size={14} />, onClick: () => createNode('group', { x: contextMenu.worldX, y: contextMenu.worldY }) },
      { key: 'divider-1', divider: true, label: '' },
      { key: 'group-selection', label: '编组选中节点 (Ctrl+G)', icon: <Group size={14} />, onClick: groupSelectedNodes },
      { key: 'fit', label: '适配全部内容', icon: <Crosshair size={14} />, onClick: fitViewport },
    ]
  }, [contextMenu, createNode, deleteNodes, deleteReference, downloadNode, duplicateSelected, fitGroupToChildren, fitViewport, groupSelectedNodes, handleAlignAction, openLightbox, openTextPreview, registerShotGroup, retryGenerate, saveNodeToLibrary, toggleFinalize, ungroupSelectedGroups, descendantIdsOf, toast])

  /* 画布列表（仅 episode-* 键；自由画布已退役 PF13） */
  const railCanvases = useMemo(
    () =>
      storeProjects
        .filter((p) => p.id.startsWith('episode-'))
        .map((p) => ({ id: p.id, title: p.title, isMain: p.isMain, createdAt: p.createdAt })),
    [storeProjects],
  )

  const handleRailSelect = useCallback((id: string) => {
    if (id === activeProjectId) return
    const eid = /^episode-(\d+)$/.exec(id)
    if (!eid) return
    /* 画布 = Episode：切换走路由（宿主页导航），本地仅透传 */
    window.dispatchEvent(new CustomEvent('canvas-switch-episode', { detail: Number(eid[1]) }))
  }, [activeProjectId])

  const handleRailRename = useCallback((id: string, title: string) => {
    useCanvasStore.getState().renameProject(id, title)
    const eid = /^episode-(\d+)$/.exec(id)
    if (eid) {
      void api(`/api/workshop/episodes/${eid[1]}`, { method: 'PUT', body: JSON.stringify({ name: title }) }).catch(() => undefined)
    }
  }, [])

  const handleRailDelete = useCallback((canvas: { id: string; title: string }) => {
    const eid = /^episode-(\d+)$/.exec(canvas.id)
    if (!eid) return
    onDeleteCanvas?.(Number(eid[1]), canvas.title)
  }, [onDeleteCanvas])

  /* ============================ 外部 API ============================ */

  useImperativeHandle(ref, () => ({
    markNodeGenerating: markNodeGeneratingImpl,
    applyGeneratedOutputs: applyGeneratedOutputsImpl,
    markNodeFailed: markNodeFailedImpl,
    focusShotGroup: (shotId: number): boolean => {
      const group = nodesRef.current.find((n) => isShotGroup(n) && shotIdOfGroup(n) === shotId)
      const rect = containerRef.current?.getBoundingClientRect()
      if (!group || !rect?.width) return false
      const k = 0.6
      setViewport({ k, x: rect.width / 2 - (group.position.x + group.width / 2) * k, y: rect.height / 2 - (group.position.y + group.height / 2) * k })
      setSelectedNodeIds(new Set([group.id]))
      setSelectedConnection(null)
      return true
    },
    getNodeShotId: (nodeId: string): number | null => {
      const node = nodesRef.current.find((n) => n.id === nodeId)
      if (!node?.metadata?.groupId) return null
      const group = nodesRef.current.find((n) => n.id === node.metadata!.groupId)
      if (!group || !isShotGroup(group)) return null
      return shotIdOfGroup(group)
    },
    getNodeRefFileRefs: (nodeId: string): string[] => {
      const node = nodesRef.current.find((n) => n.id === nodeId)
      if (!node?.metadata?.refNodeIds?.length) return []
      const refs = node.metadata.refNodeIds
        .map((id) => nodesRef.current.find((n) => n.id === id))
        /* 参考图只取图片节点：视频/音频节点的 fileRef 传给图片模型会直接被判 400 */
        .filter((n): n is CanvasNodeData => Boolean(n && n.type === 'image' && n.metadata?.fileRef))
        .map((n) => n.metadata!.fileRef!)
      return Array.from(new Set(refs))
    },
    addContentToGroup: (groupId: string, items: PickedItem[]) => {
      const group = nodesRef.current.find((n) => n.id === groupId)
      if (!group) return
      const existing = nodesRef.current.filter((n) => n.metadata?.groupId === groupId).length
      items.forEach((item, i) => {
        const pos = groupGridPosition(existing + i, group)
        if (item.kind === 'text') {
          setNodes((prev) => [...prev, makeTextNode(pos, { title: item.name || nextNodeTitle(prev, 'text'), content: item.text || '', groupId })])
        } else {
          const mediaKind: 'image' | 'video' | 'audio' = item.kind === 'video' ? 'video' : item.kind === 'audio' ? 'audio' : 'image'
          setNodes((prev) => [...prev, makeMediaNode(mediaKind, pos, { title: item.name || nextNodeTitle(prev, mediaKind), groupId, fileRef: item.fileRef, importedFrom: { source: item.source, fileName: item.name, importedAt: new Date().toISOString() } })])
        }
      })
      setNodes((prev) => fitGroupsRecursive(prev, new Set([groupId])))
    },
    getGroupNodes: (groupId: string) => nodesRef.current.filter((n) => n.metadata?.groupId === groupId),
    updateNodeContent: (nodeId: string, content: string) => {
      handleNodeContentChange(nodeId, content)
    },
    setNodeAgentMemory: (nodeId: string, memory: { prompt: string; refs: { key: string; fileRef: string; name: string }[] }) => {
      setNodes((prev) => {
        const node = prev.find((n) => n.id === nodeId)
        if (!node) return prev
        const samePrompt = (node.metadata?.agentPrompt ?? '') === memory.prompt
        const sameRefs = JSON.stringify(node.metadata?.agentRefs ?? []) === JSON.stringify(memory.refs)
        if (samePrompt && sameRefs) return prev
        return prev.map((n) => (n.id === nodeId ? { ...n, metadata: { ...n.metadata, agentPrompt: memory.prompt, agentRefs: memory.refs } } : n))
      })
    },
  }), [applyGeneratedOutputsImpl, markNodeFailedImpl, markNodeGeneratingImpl, handleNodeContentChange])

  /* ============================ 连线派生渲染（N33 四档 / N34） ============================ */

  /** 组祖先链集合（判定两节点是否同组） */
  const ancestorSets = useMemo(() => {
    const map = new Map<string, Set<string>>()
    nodes.forEach((node) => {
      const chain = new Set<string>()
      let current: CanvasNodeData | undefined = node
      while (current?.metadata?.groupId) {
        chain.add(current.metadata.groupId)
        current = nodes.find((n) => n.id === current!.metadata!.groupId)
      }
      map.set(node.id, chain)
    })
    return map
  }, [nodes])

  const visibleConnections = useMemo(() => {
    const list: { id: string; fromNodeId: string; toNodeId: string }[] = []
    nodes.forEach((node) => {
      const refs = node.metadata?.refNodeIds || []
      refs.forEach((refId) => {
        if (refId === node.id) return
        const from = nodeById.get(refId)
        if (!from) return
        if (connectionMode === 'none') return
        if (connectionMode === 'innermost') {
          /* 仅当两节点直接同组（同一个最内层组） */
          if (node.metadata?.groupId !== from.metadata?.groupId) return
        } else if (connectionMode === 'all-groups') {
          /* 有共同组祖先（含嵌套） */
          const a = ancestorSets.get(node.id)
          const b = ancestorSets.get(from.id)
          const sameGroup = node.metadata?.groupId && node.metadata.groupId === from.metadata?.groupId
          const sharedAncestor = a && b && Array.from(a).some((g) => b.has(g))
          if (!sameGroup && !sharedAncestor) return
        }
        list.push({ id: `ref-${refId}-${node.id}`, fromNodeId: refId, toNodeId: node.id })
      })
    })
    return list
  }, [nodes, nodeById, ancestorSets, connectionMode])

  /* 被引用角标（N34：节点上显示被引用计数，悬停高亮相关线） */
  const referencedCounts = useMemo(() => {
    const counts = new Map<string, number>()
    nodes.forEach((node) => {
      ;(node.metadata?.refNodeIds || []).forEach((refId) => {
        counts.set(refId, (counts.get(refId) || 0) + 1)
      })
    })
    return counts
  }, [nodes])
  void referencedCounts /* 角标由节点组件后续接入（视觉细节，§12-5 实施方拍板） */

  /* ============================ 渲染 ============================ */

  const relatedHighlight = useMemo(() => {
    const nodeIds = new Set<string>()
    const activeNodeId = selectedNodeIds.size === 1 ? Array.from(selectedNodeIds)[0] : null
    if (!activeNodeId) return nodeIds
    nodeIds.add(activeNodeId)
    visibleConnections.forEach((conn) => {
      if (conn.fromNodeId !== activeNodeId && conn.toNodeId !== activeNodeId) return
      nodeIds.add(conn.fromNodeId)
      nodeIds.add(conn.toNodeId)
    })
    return nodeIds
  }, [visibleConnections, selectedNodeIds])

  const groupChildCounts = useMemo(() => {
    const counts = new Map<string, number>()
    nodes.forEach((node) => {
      const groupId = node.metadata?.groupId
      if (groupId) counts.set(groupId, (counts.get(groupId) || 0) + 1)
    })
    return counts
  }, [nodes])

  const renderOrderedNodes = useMemo(() => sortNodesForRender(nodes).filter((node) => !node.hidden), [nodes])

  const saveStatus = saveStatusMap[activeProjectId] || 'saved'
  const canCompose = Boolean(activeEpisodeId) && (shots || []).some((s) => s.finalOutputId)

  return (
    <div style={{ position: 'relative', flex: 1, display: 'flex', minWidth: 0, minHeight: 0 }}>
      <InfiniteCanvas
        containerRef={containerRef}
        viewport={viewport}
        backgroundMode={backgroundMode}
        onViewportChange={(next) => {
          setViewport(next)
          setContextMenu(null)
        }}
        onCanvasMouseDown={handleCanvasMouseDown}
        onCanvasDeselect={() => {
          setSelectedNodeIds(new Set())
          setSelectedConnection(null)
        }}
        onContextMenu={handleBackgroundContextMenu}
        onDrop={handleDrop}
      >
        {/* 连线层（refNodeIds 派生，四档过滤） */}
        <svg
          style={{ position: 'absolute', left: 0, top: 0, width: 10000, height: 10000, overflow: 'visible', pointerEvents: 'none', zIndex: 0, transform: 'translateZ(0)' }}
        >
          {visibleConnections.map((connection) => {
            const from = nodeById.get(connection.fromNodeId)
            const to = nodeById.get(connection.toNodeId)
            if (!from || !to) return null
            return (
              <ConnectionPath
                key={connection.id}
                connection={connection}
                from={from}
                to={to}
                active={selectedConnection?.from === connection.fromNodeId && selectedConnection?.to === connection.toNodeId}
                onSelect={() => {
                  setSelectedConnection({ from: connection.fromNodeId, to: connection.toNodeId })
                  setSelectedNodeIds(new Set())
                }}
                onContextMenu={(event) => handleConnectionContextMenu(event, connection.fromNodeId, connection.toNodeId)}
              />
            )
          })}
          {connectingParams && (
            <ActiveConnectionPath
              node={nodeById.get(connectingParams.nodeId)}
              handle={connectingParams}
              mouseWorld={mouseWorld}
              target={connectionTargetNodeId ? nodeById.get(connectionTargetNodeId) : undefined}
            />
          )}
        </svg>

        {/* 节点 */}
        {renderOrderedNodes.map((node) => (
          <CanvasNode
            key={node.id}
            data={node}
            scale={viewport.k}
            isSelected={selectedNodeIds.has(node.id)}
            isRelated={relatedHighlight.has(node.id) && !selectedNodeIds.has(node.id)}
            isConnectionTarget={connectionTargetNodeId === node.id}
            isConnecting={connectingParams != null}
            showImageInfo={showImageInfo}
            groupChildCount={node.type === 'group' ? groupChildCounts.get(node.id) || 0 : undefined}
            onMouseDown={handleNodeMouseDown}
            onSelectCapture={handleNodeSelectCapture}
            onConnectStart={handleConnectStart}
            onResize={(nodeId, width, height, position) =>
              setNodes((prev) => prev.map((n) => (n.id === nodeId ? { ...n, width, height, position: position || n.position } : n)))
            }
            onContentChange={handleNodeContentChange}
            onTitleChange={handleNodeTitleChange}
            onOpenGenerator={(nodeId) => {
              setSelectedNodeIds(new Set([nodeId]))
              onOpenAgentPanelRef.current?.()
            }}
            onPreview={openLightbox}
            onRetryGenerate={(nodeId) => void retryGenerate(nodeId)}
            onContextMenu={handleNodeContextMenu}
          />
        ))}

        {/* 框选矩形 */}
        {selectionBox && (
          <svg
            style={{
              position: 'absolute',
              pointerEvents: 'none',
              zIndex: 100,
              overflow: 'visible',
              left: Math.min(selectionBox.startWorldX, selectionBox.currentWorldX),
              top: Math.min(selectionBox.startWorldY, selectionBox.currentWorldY),
              width: Math.abs(selectionBox.currentWorldX - selectionBox.startWorldX),
              height: Math.abs(selectionBox.currentWorldY - selectionBox.startWorldY),
            }}
          >
            <rect width="100%" height="100%" fill={CANVAS_THEME.canvas.selectionFill} stroke={CANVAS_THEME.canvas.selectionStroke} strokeOpacity={0.55} strokeWidth={1 / viewport.k} strokeDasharray={`${6 / viewport.k} ${4 / viewport.k}`} />
          </svg>
        )}
      </InfiniteCanvas>

      {/* 顶部工具栏（Phase 4：画布名/保存状态/成片/四档/整理选区） */}
      <CanvasToolbar
        nodeCount={nodes.length}
        canvasTitle={currentProject?.title || defaultProjectTitle}
        saveStatus={saveStatus}
        onRetrySave={() => useCanvasStore.getState().retrySave(activeProjectId)}
        composing={composing}
        canCompose={canCompose}
        onCompose={() => void handleCompose()}
        composeResolution={composeResolution}
        onComposeResolutionChange={onComposeResolutionChange}
        connectionMode={connectionMode}
        onConnectionModeChange={changeConnectionMode}
        canUndo={historyState.canUndo}
        canRedo={historyState.canRedo}
        onUndo={undoCanvas}
        onRedo={redoCanvas}
        onAddNode={handleAddNodeRequest}
        backgroundMode={backgroundMode}
        onBackgroundModeChange={(mode) => setBackgroundMode(mode)}
        showImageInfo={showImageInfo}
        onToggleImageInfo={() => setShowImageInfo((v) => !v)}
        onClear={async () => {
          const ok = await feedback.confirm({
            title: '清空画布',
            message: '确定清空当前画布的所有节点？（可通过 Ctrl+Z 撤销；已生成文件不会删除）',
            danger: true,
            confirmText: '删除',
          })
          if (!ok) return
          setNodes([])
          setSelectedNodeIds(new Set())
          setSelectedConnection(null)
          setContextMenu(null)
          useCanvasStore.getState().updateProject(activeProjectId, { nodes: [] })
          void cleanupUnusedMedia({ projects: useCanvasStore.getState().projects })
        }}
        isLayersOpen={isLayersOpen}
        onToggleLayers={() => setIsLayersOpen((v) => !v)}
        onExportJson={() => void exportCanvasJson()}
        onImportJson={() => jsonInputRef.current?.click()}
        onTidyUp={tidyUpSelection}
        hasSelection={selectedNodeIds.size > 0}
        onOpenHistory={() => setHistoryPanelOpen(true)}
      />

      {/* 历史版本面板（CV-01） */}
      <CanvasVersionPanel
        canvasKey={activeProjectId}
        open={historyPanelOpen}
        onClose={() => setHistoryPanelOpen(false)}
      />

      {/* 左侧竖排画布栏（N54/N57/N72） */}
      <CanvasRail
        canvases={railCanvases}
        activeId={activeProjectId}
        onSelect={handleRailSelect}
        onRename={handleRailRename}
        onDelete={handleRailDelete}
        onCreate={() => onCreateCanvas?.()}
        collapsed={isRailCollapsed}
        onToggleCollapse={() => setIsRailCollapsed((v) => !v)}
      />

      {/* 左下缩放控件 */}
      <CanvasZoomControls
        scale={viewport.k}
        onScaleChange={setZoomScale}
        onReset={resetViewport}
        onFit={fitViewport}
        isMiniMapOpen={isMiniMapOpen}
        onToggleMiniMap={() => setIsMiniMapOpen((v) => !v)}
      />

      {/* 小地图（N61） */}
      {isMiniMapOpen && <CanvasMiniMap nodes={nodes} viewport={viewport} viewportSize={size} onViewportChange={setViewport} />}

      {/* 图层面板 */}
      {isLayersOpen && (
        <CanvasLayersPanel
          nodes={nodes}
          selectedNodeIds={selectedNodeIds}
          onSelect={(nodeId, additive) => {
            setSelectedNodeIds((prev) => {
              const next = new Set(additive ? prev : [])
              if (additive) {
                if (next.has(nodeId)) next.delete(nodeId)
                else next.add(nodeId)
              } else {
                next.add(nodeId)
              }
              return next
            })
            setSelectedConnection(null)
          }}
          onFocus={focusNode}
          onToggleHidden={toggleNodeHidden}
          onToggleLocked={toggleNodeLocked}
          onReorder={(nodeId, direction) => {
            const next = new Set(selectedNodeIdsRef.current)
            if (!next.has(nodeId)) {
              next.clear()
              next.add(nodeId)
              setSelectedNodeIds(next)
            }
            const updates = reorderZ(nodesRef.current, Array.from(next.size ? next : [nodeId]), direction)
            setNodes((prev) => prev.map((node) => (updates[node.id] != null ? { ...node, zOrder: updates[node.id] } : node)))
          }}
          onClose={() => setIsLayersOpen(false)}
        />
      )}

      {/* 对齐/整理工具条（N68：仅选中范围） */}
      <CanvasAlignToolbar count={selectedNodeIds.size} onAction={handleAlignAction} />

      {/* 灯箱（N51/N52；文本 = 放大预览并编辑，保存回写节点正文） */}
      {lightbox && (
        <CanvasLightbox
          target={lightbox}
          onClose={() => setLightbox(null)}
          onSave={
            lightbox.kind === 'text'
              ? (content) => {
                  const id = lightbox.nodeId
                  if (id) handleNodeContentChange(id, content)
                }
              : undefined
          }
        />
      )}

      {/* 生成详情卡（N49/N73） */}
      {genDetailNodeId && nodeById.get(genDetailNodeId) && (
        <GenerationDetailCard
          node={nodeById.get(genDetailNodeId)!}
          nodeById={nodeById}
          onJumpTo={focusNode}
          onClose={() => setGenDetailNodeId(null)}
        />
      )}

      {/* 内容导入选择器（四入口共用） */}
      {contentPicker && (
        <CanvasContentPicker
          open
          accept={contentPicker.mode === 'fill-node' ? (nodeById.get(contentPicker.nodeId)?.type === 'text' ? 'text' : nodeById.get(contentPicker.nodeId)?.type === 'video' ? 'video' : nodeById.get(contentPicker.nodeId)?.type === 'audio' ? 'audio' : 'image') : 'any'}
          multiple={contentPicker.mode !== 'fill-node'}
          projectId={projectId}
          shotId={pickerShotId}
          title={contentPicker.mode === 'into-group' ? '导入内容到组' : contentPicker.mode === 'add-at' ? '添加内容' : '导入内容到节点'}
          onClose={() => setContentPicker(null)}
          onPick={(items) => {
            if (contentPicker.mode === 'fill-node') {
              const item = items[0]
              const nodeId = contentPicker.nodeId
              setNodes((prev) =>
                prev.map((n) => {
                  if (n.id !== nodeId) return n
                  if (item.kind === 'text') {
                    return { ...n, title: n.metadata?.content ? n.title : item.name, metadata: { ...n.metadata, content: item.text || '' } }
                  }
                  return { ...n, type: item.kind, metadata: { ...n.metadata, content: `/api/files/${item.fileRef}`, fileRef: item.fileRef, importedFrom: { source: item.source, fileName: item.name, importedAt: new Date().toISOString() }, status: 'success' } }
                }),
              )
            } else if (contentPicker.mode === 'add-at') {
              applyPickedItems(items, contentPicker.position)
            } else {
              const group = nodesRef.current.find((n) => n.id === contentPicker.groupId)
              if (group) {
                const existing = nodesRef.current.filter((n) => n.metadata?.groupId === group.id).length
                const addNodes: CanvasNodeData[] = []
                items.forEach((item, i) => {
                  const pos = groupGridPosition(existing + i, group)
                  if (item.kind === 'text') addNodes.push(makeTextNode(pos, { title: item.name || nextNodeTitle([...nodesRef.current, ...addNodes], 'text'), content: item.text || '', groupId: group.id }))
                  else addNodes.push(makeMediaNode(item.kind, pos, { title: item.name || nextNodeTitle([...nodesRef.current, ...addNodes], item.kind), groupId: group.id, fileRef: item.fileRef, importedFrom: { source: item.source, fileName: item.name, importedAt: new Date().toISOString() } }))
                })
                setNodes((prev) => [...prev, ...addNodes])
                setNodes((prev2) => fitGroupsRecursive(prev2, new Set([group.id])))
              }
            }
            setContentPicker(null)
          }}
        />
      )}

      {/* 右键菜单 */}
      {contextMenu && <CanvasContextMenu menu={contextMenu} actions={contextMenuActions} onClose={() => setContextMenu(null)} />}

      {/* 连线松开到空白：「以此节点生成」菜单 */}
      {linkDropMenu && (
        <div
          ref={linkDropMenuRef}
          data-canvas-no-zoom
          style={{
            position: 'fixed',
            left: Math.min(linkDropMenu.x, window.innerWidth - 200),
            top: Math.min(linkDropMenu.y, window.innerHeight - 200),
            zIndex: 260,
            minWidth: 176,
            padding: 4,
            borderRadius: 12,
            border: `1px solid ${CANVAS_THEME.toolbar.border}`,
            background: CANVAS_THEME.node.panel,
            boxShadow: '0 18px 50px rgba(0,0,0,.55)',
          }}
          onContextMenu={(e) => e.preventDefault()}
        >
          <div style={{ padding: '7px 10px 5px', fontSize: 11, color: CANVAS_THEME.node.muted }}>以此节点生成</div>
          {([
            ['text', '文本节点', TypeIcon],
            ['image', '图片节点', ImageIcon],
            ['video', '视频节点', VideoIcon],
            ['audio', '音频节点', Music2],
          ] as const).map(([kind, label, Icon]) => (
            <button
              key={kind}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = 'rgba(139,92,246,0.16)'
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = 'transparent'
              }}
              onClick={() => createLinkedNode(linkDropMenu.sourceNodeId, kind, linkDropMenu.x, linkDropMenu.y)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                width: '100%',
                padding: '8px 10px',
                border: 'none',
                borderRadius: 8,
                background: 'transparent',
                color: CANVAS_THEME.node.muted,
                fontSize: 12,
                cursor: 'pointer',
                textAlign: 'left',
              }}
            >
              <Icon size={14} /> {label}
            </button>
          ))}
        </div>
      )}

      {/* 隐藏文件选择器（画布 JSON 导入） */}
      <input
        ref={jsonInputRef}
        type="file"
        accept="application/json,.json"
        style={{ display: 'none' }}
        onChange={(event) => {
          const file = event.target.files?.[0]
          if (file) void importCanvasJson(file)
          event.target.value = ''
        }}
      />
    </div>
  )
})

export default CanvasWorkspace
