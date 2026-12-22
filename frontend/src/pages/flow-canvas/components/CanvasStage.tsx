import { useCallback, useEffect, useRef, useState } from 'react'
import {
  BookmarkPlus,
  Camera,
  Check,
  Copy,
  Film,
  FolderSearch,
  GitCompare,
  Image as ImageIcon,
  Layers,
  Maximize2,
  Music,
  Play,
  Sliders,
  Sparkles,
  Trash2,
} from 'lucide-react'
import { TOOL_BASE, findToolById } from '../../workspace/atomicTools'
import { LOCAL_INSPIRATION_CATALOG } from '../../workspace/flow/flowInspirationCatalog'
import { useCanvasFlowStore } from '../stores/canvasFlowStore'
import {
  estimateFlowNodeBox,
  findFreeFlowBatchPositions,
  useCanvasGraphStore,
} from '../stores/canvasGraphStore'
import { useCanvasUiStore } from '../stores/canvasUiStore'
import { useCanvasVaultStore } from '../stores/canvasVaultStore'
import type { WorkflowCamera } from '../types'
import {
  applyStageGridVars,
  clampCamScale,
  computeFittedCamera,
  computeGroupFrameRect,
  computeZoomAroundPoint,
  getSafeViewportInsets,
  isCameraNear,
  measureGroupWorldBox,
  measureNodesWorldBox,
  startOpticalCameraGlide,
} from '../utils/cameraFraming'
import { getVaultPointerId } from '../utils/nodeDerivation'
import DarkroomToolNode from './DarkroomToolNode'
import FramelessMediaNode from './FramelessMediaNode'
import GroupFrameLayer from './GroupFrameLayer'
import OpticalEdgeLayer from './OpticalEdgeLayer'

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
    addInspirationNode,
    connectEdge,
    duplicateNode,
    deleteNodes,
    runNode,
    archiveNodeToVault,
    createOldBranchSnapshot,
    promoteNodes,
    detachMovedDraftNodes,
    expandTakesToDraftGroup,
    createGroup,
  } = useCanvasGraphStore()
  const { ensureStickyHandles } = useCanvasFlowStore()
  const {
    contextMenu,
    addNodeMenu,
    setContextMenu,
    setAddNodeMenu,
    openHeroPreview,
    openWebcamCapture,
    openConfirm,
    locateInVault,
    showToast,
  } = useCanvasUiStore()
  const { materials, uploadToVault } = useCanvasVaultStore()

  const stageRef = useRef<HTMLDivElement>(null)
  const worldRef = useRef<HTMLDivElement>(null)
  const liveCamRef = useRef<WorkflowCamera>(cam)
  const cancelGlideRef = useRef<(() => WorkflowCamera) | null>(null)
  const prevCamBeforeFitRef = useRef<WorkflowCamera | null>(null)
  const [panning, setPanning] = useState(false)
  const [marquee, setMarquee] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null)
  const [draftWire, setDraftWire] = useState<{
    fromNodeId: string
    x1: number
    y1: number
    x2: number
    y2: number
  } | null>(null)

  const applyCameraDirect = useCallback((next: WorkflowCamera) => {
    liveCamRef.current = next
    if (worldRef.current) {
      worldRef.current.style.transform = `translate3d(${next.x}px, ${next.y}px, 0) scale(${next.scale})`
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

  // 非运镜态同步 store 相机到真实 DOM 与暗房点阵台面
  useEffect(() => {
    if (!cancelGlideRef.current) {
      liveCamRef.current = cam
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
      opts?: { instant?: boolean; pulse?: { kind: 'group' | 'node'; ids: string[] } },
    ) => {
      cancelGlideRef.current = startOpticalCameraGlide({
        from: startCam,
        to: targetCam,
        viewportW: vw,
        viewportH: vh,
        insets,
        instant: Boolean(opts?.instant || cameraRequest.instant),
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
        cam: computeFittedCamera(box, vw, vh, insets, { maxScale: 1.0, fillRatio: 0.9 }),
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
      const target = computeFittedCamera(box, vw, vh, insets, { maxScale: 1.18, fillRatio: 0.9 })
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
      const target = computeFittedCamera(box, vw, vh, insets, {
        maxScale: isSingle ? 1.36 : 1.15,
        fillRatio: isSingle ? 0.91 : 0.9,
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

  // 原生滚轮缩放（1:1 物理坐标，无 zoom 扭曲；任意滚轮零跳变接管进行中的运镜）
  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      if ((e.target as HTMLElement)?.closest('.fc-params-drawer, .fc-side-drawer, .fc-transcript-drawer')) return
      e.preventDefault()
      cancelActiveGlide()
      const rect = el.getBoundingClientRect()
      const cur = liveCamRef.current
      if (e.ctrlKey || e.metaKey || Math.abs(e.deltaY) >= 4) {
        const factor = e.deltaY < 0 ? 1.09 : 0.915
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

  // 舞台空白处鼠标按下：Shift 框选，否则平滑平移画布
  const handleStageMouseDown = (e: React.MouseEvent) => {
    setContextMenu(null)
    setAddNodeMenu(null)
    if (e.button !== 0 && e.button !== 1) return

    if (e.shiftKey && e.button === 0) {
      const startX = e.clientX
      const startY = e.clientY
      setMarquee({ x1: startX, y1: startY, x2: startX, y2: startY })
      const onMove = (ev: MouseEvent) => {
        setMarquee({ x1: startX, y1: startY, x2: ev.clientX, y2: ev.clientY })
      }
      const onUp = (ev: MouseEvent) => {
        window.removeEventListener('mousemove', onMove)
        window.removeEventListener('mouseup', onUp)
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

  // 拖拽节点（支持多选整批移动）
  const startDragNode = (nodeId: string, e: React.MouseEvent) => {
    cancelActiveGlide()
    const st = useCanvasGraphStore.getState()
    const movingIds = st.selectedIds.includes(nodeId) ? st.selectedIds : [nodeId]
    const origins = new Map(
      st.nodes.filter((n) => movingIds.includes(n.id)).map((n) => [n.id, { x: n.x, y: n.y }]),
    )
    const startX = e.clientX
    const startY = e.clientY
    let pushed = false
    const onMove = (ev: MouseEvent) => {
      const scale = Math.max(0.15, useCanvasGraphStore.getState().cam.scale)
      const dx = (ev.clientX - startX) / scale
      const dy = (ev.clientY - startY) / scale
      if (!pushed && (Math.abs(dx) > 2 || Math.abs(dy) > 2)) {
        pushed = true
        useCanvasGraphStore.getState().pushUndo()
      }
      if (!pushed) return
      const updates: Array<{ id: string; x: number; y: number }> = []
      for (const [id, orig] of origins.entries()) {
        updates.push({ id, x: orig.x + dx, y: orig.y + dy })
      }
      moveNodes(updates, false)
    }
    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      if (pushed) {
        detachMovedDraftNodes(movingIds)
      }
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  // 拖拽整组
  const startDragGroup = (_groupId: string, nodeIds: string[], e: React.MouseEvent) => {
    cancelActiveGlide()
    const st = useCanvasGraphStore.getState()
    const origins = new Map(
      st.nodes.filter((n) => nodeIds.includes(n.id)).map((n) => [n.id, { x: n.x, y: n.y }]),
    )
    const startX = e.clientX
    const startY = e.clientY
    let pushed = false
    const onMove = (ev: MouseEvent) => {
      const scale = Math.max(0.15, useCanvasGraphStore.getState().cam.scale)
      const dx = (ev.clientX - startX) / scale
      const dy = (ev.clientY - startY) / scale
      if (!pushed && (Math.abs(dx) > 2 || Math.abs(dy) > 2)) {
        pushed = true
        useCanvasGraphStore.getState().pushUndo()
      }
      if (!pushed) return
      const updates: Array<{ id: string; x: number; y: number }> = []
      for (const [id, orig] of origins.entries()) {
        updates.push({ id, x: orig.x + dx, y: orig.y + dy })
      }
      moveNodes(updates, false)
    }
    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  // 从输出端口拉线
  const startWireFromNode = (fromNodeId: string, e: React.MouseEvent) => {
    const st = useCanvasGraphStore.getState()
    const from = st.nodes.find((n) => n.id === fromNodeId)
    if (!from) return
    const b = estimateFlowNodeBox(from, st.expandedIds.includes(from.id))
    const vpH = Math.round((b.w * 9) / 16)
    const x1 = from.x + b.w
    const y1 = from.y + Math.round(Math.min(b.h, vpH) / 2)
    const p = screenToCanvas(e.clientX, e.clientY)
    setDraftWire({ fromNodeId, x1, y1, x2: p.x, y2: p.y })

    const onMove = (ev: MouseEvent) => {
      const pt = screenToCanvas(ev.clientX, ev.clientY)
      setDraftWire((cur) => (cur ? { ...cur, x2: pt.x, y2: pt.y } : null))
    }
    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      window.setTimeout(() => setDraftWire(null), 20)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  const finishWireToNode = (toNodeId: string, slotKey?: string) => {
    if (!draftWire || draftWire.fromNodeId === toNodeId) return
    connectEdge(draftWire.fromNodeId, toNodeId, slotKey)
    setDraftWire(null)
  }

  // 从正式素材抽屉或桌面文件拖放上画布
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
    for (const f of files) {
      const uploaded = await uploadToVault(f, null)
      if (uploaded) addSourceFromMaterial(uploaded, { x: pos.x - 180, y: pos.y - 100 })
    }
  }

  const quickShowInspiration = () => {
    const picks = LOCAL_INSPIRATION_CATALOG.slice(0, 4)
    const positions = findFreeFlowBatchPositions(nodes, picks.length, { w: 340, h: 192 }, { cols: 2 })
    const batchId = `insp_${Date.now()}`
    const ids: string[] = []
    let grpId: string | null = null
    useCanvasGraphStore.getState().runTransaction(() => {
      picks.forEach((c, i) => {
        ids.push(
          addInspirationNode(
            { title: c.title, url: c.url, styleTag: c.styleTag, promptHint: c.promptHint, batchId },
            positions[i],
          ),
        )
      })
      grpId = createGroup(ids, '灵感参考', {
        skipUndo: true,
        draft: true,
        agentMeta: { batchId, hint: 'inspiration' },
      })
    })
    window.requestAnimationFrame(() =>
      window.requestAnimationFrame(() => {
        if (grpId) useCanvasGraphStore.getState().requestCamera({ kind: 'focus_group', groupId: grpId })
        else useCanvasGraphStore.getState().requestCamera({ kind: 'focus', nodeIds: ids })
      }),
    )
  }

  const ctxNode = contextMenu?.nodeId ? nodes.find((n) => n.id === contextMenu.nodeId) : null

  return (
    <div
      ref={stageRef}
      className={`fc-stage ${panning ? 'is-panning' : ''}`}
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
      {/* 空画布雕塑感引导 */}
      {nodes.length === 0 && (
        <div className="fc-empty-guide">
          <h2 className="fc-empty-title">开口即画布</h2>
          <p className="fc-empty-sub">
            直接说出你的想法，或点击下方快捷入口起手创建节点与灵感参考墙。
          </p>
          <div className="fc-empty-actions">
            <button type="button" className="fc-empty-chip" onClick={quickShowInspiration}>
              <Sparkles size={14} />
              <span>铺一组灵感参考</span>
            </button>
            <button
              type="button"
              className="fc-empty-chip"
              onClick={() => {
                const t = findToolById('image.generate')
                if (t) addToolNode(t, { openPanel: true })
              }}
            >
              <ImageIcon size={14} />
              <span>图像生成</span>
            </button>
            <button
              type="button"
              className="fc-empty-chip"
              onClick={() => {
                const t = findToolById('video.generate')
                if (t) addToolNode(t, { openPanel: true })
              }}
            >
              <Film size={14} />
              <span>视频生成</span>
            </button>
            <button
              type="button"
              className="fc-empty-chip"
              onClick={() => openWebcamCapture(null)}
            >
              <Camera size={14} />
              <span>摄像头演示动作</span>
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
          if (node.type === 'tool') {
            return (
              <DarkroomToolNode
                key={node.id}
                node={node}
                onStartDragNode={startDragNode}
                onStartWireFromNode={startWireFromNode}
                onFinishWireToNode={finishWireToNode}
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
              onStartDragNode={startDragNode}
              onStartWireFromNode={startWireFromNode}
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

      {/* 添加节点菜单 */}
      {addNodeMenu && (
        <div
          className="fc-ctx-menu"
          style={{
            left: Math.min(addNodeMenu.x, window.innerWidth - 220),
            top: Math.min(addNodeMenu.y, window.innerHeight - 320),
          }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          {TOOL_BASE.filter((t) => t.id !== 'edit.timeline').map((tool) => (
            <button
              key={tool.id}
              type="button"
              className="fc-ctx-item"
              onClick={() => {
                addToolNode(tool, {
                  pos: { x: Math.round(addNodeMenu.canvasX), y: Math.round(addNodeMenu.canvasY) },
                  openPanel: true,
                })
                setAddNodeMenu(null)
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                {tool.kind === 'VIDEO' ? (
                  <Film size={13} />
                ) : tool.kind === 'AUDIO' ? (
                  <Music size={13} />
                ) : (
                  <ImageIcon size={13} />
                )}
                <span>{tool.label}</span>
              </span>
              {!tool.backendReady && (
                <span style={{ fontSize: 10, color: 'var(--fc-ink-3)' }}>规划中</span>
              )}
            </button>
          ))}
          <div className="fc-ctx-sep" />
          <button
            type="button"
            className="fc-ctx-item"
            onClick={() => {
              setAddNodeMenu(null)
              quickShowInspiration()
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <Sparkles size={13} />
              <span>铺一组灵感参考墙</span>
            </span>
          </button>
          <button
            type="button"
            className="fc-ctx-item"
            onClick={() => {
              setAddNodeMenu(null)
              openWebcamCapture(null)
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <Camera size={13} />
              <span>摄像头录制动作视频</span>
            </span>
          </button>
        </div>
      )}

      {/* 节点右键菜单 */}
      {contextMenu && ctxNode && (
        <div
          className="fc-ctx-menu"
          style={{
            left: Math.min(contextMenu.x, window.innerWidth - 220),
            top: Math.min(contextMenu.y, window.innerHeight - 320),
          }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          {ctxNode.type === 'tool' && (
            <>
              <button
                type="button"
                className="fc-ctx-item"
                onClick={() => {
                  toggleExpandedId(ctxNode.id)
                  setContextMenu(null)
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <Sliders size={13} />
                  <span>{expandedIds.includes(ctxNode.id) ? '折叠参数面板' : '展开参数面板'}</span>
                </span>
              </button>
              <button
                type="button"
                className="fc-ctx-item"
                onClick={() => {
                  setContextMenu(null)
                  void runNode(ctxNode.id)
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <Play size={13} />
                  <span>运行生成</span>
                </span>
              </button>
              <div className="fc-ctx-sep" />
            </>
          )}

          {ctxNode.outputUrl && (
            <button
              type="button"
              className="fc-ctx-item"
              onClick={() => {
                setContextMenu(null)
                openHeroPreview(ctxNode.id)
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <Maximize2 size={13} />
                <span>影院全屏预览</span>
              </span>
            </button>
          )}

          {ctxNode.kind === 'VIDEO' && (
            <button
              type="button"
              className="fc-ctx-item"
              onClick={() => {
                setContextMenu(null)
                openWebcamCapture(ctxNode.id)
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <Camera size={13} />
                <span>摄像头演示动作接入</span>
              </span>
            </button>
          )}

          <button
            type="button"
            className="fc-ctx-item"
            onClick={() => {
              duplicateNode(ctxNode.id, true)
              setContextMenu(null)
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <Copy size={13} />
              <span>创建实验分支副本</span>
            </span>
          </button>

          <button
            type="button"
            className="fc-ctx-item"
            onClick={() => {
              createOldBranchSnapshot([ctxNode.id], '旧版')
              setContextMenu(null)
              showToast('已留存左侧旧版对比节点')
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <GitCompare size={13} />
              <span>留存旧版对比分支</span>
            </span>
          </button>

          {ctxNode.draft && (
            <button
              type="button"
              className="fc-ctx-item"
              onClick={() => {
                promoteNodes([ctxNode.id])
                setContextMenu(null)
                showToast(`已留用：${ctxNode.title}`)
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <Check size={13} />
                <span>留用为普通节点</span>
              </span>
            </button>
          )}

          {ctxNode.type === 'tool' && (ctxNode.takes?.length || 0) >= 2 && (
            <button
              type="button"
              className="fc-ctx-item"
              onClick={() => {
                setContextMenu(null)
                expandTakesToDraftGroup(ctxNode.id)
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <Layers size={13} />
                <span>展开 {ctxNode.takes!.length} 条历史版本对比</span>
              </span>
            </button>
          )}

          {getVaultPointerId(ctxNode) != null && (
            <button
              type="button"
              className="fc-ctx-item"
              onClick={() => {
                const vid = getVaultPointerId(ctxNode)
                setContextMenu(null)
                if (vid != null) locateInVault(vid)
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <FolderSearch size={13} />
                <span>在正式素材库中定位</span>
              </span>
            </button>
          )}

          {(ctxNode.outputFileRef || ctxNode.outputUrl) && (
            <button
              type="button"
              className="fc-ctx-item"
              onClick={() => {
                setContextMenu(null)
                void archiveNodeToVault(ctxNode.id, getVaultPointerId(ctxNode) != null ? 'overwrite' : 'new')
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <BookmarkPlus size={13} />
                <span>{getVaultPointerId(ctxNode) != null ? '另存/更新到素材库' : '复制到正式素材库'}</span>
              </span>
            </button>
          )}

          <div className="fc-ctx-sep" />

          <button
            type="button"
            className="fc-ctx-item is-danger"
            onClick={() => {
              setContextMenu(null)
              if (ctxNode.draft) {
                deleteNodes([ctxNode.id])
                showToast(`已移除草稿：${ctxNode.title}`)
                return
              }
              openConfirm({
                title: '删除画布节点',
                message: `确认从画布移除「${ctxNode.title}」？`,
                confirmLabel: '删除',
                danger: true,
                onConfirm: () => deleteNodes([ctxNode.id]),
              })
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <Trash2 size={13} />
              <span>{ctxNode.draft ? '移除草稿' : '删除节点'}</span>
            </span>
          </button>
        </div>
      )}
    </div>
  )
}
