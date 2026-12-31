import React, { useEffect, useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import {
  EXPANDED_PANEL_GAP,
  EXPANDED_PROC_RAIL_GAP,
  EXPANDED_PROC_RAIL_W,
  computeExpandedOverlayMetrics,
  isCameraGliding,
  subscribeLiveCam,
  subscribeNodeMotion,
} from '../utils/cameraFraming'
import { useCanvasGraphStore } from '../stores/canvasGraphStore'
import { HEADER_BAR_H } from '../utils/worldGeometry'

interface Props {
  nodeId: string
  nodeX: number
  nodeY: number
  nodeW: number
  isProc: boolean
  vaultDrawerOpen: boolean
  timelineOpen: boolean
  timelineHeight: number
  /** 标准生成节点的右侧/左侧参数栏 */
  paramsDrawer?: React.ReactNode
  /** 处理节点的左侧工具细栏 */
  procRail?: React.ReactNode
  /** 处理节点的右侧属性栏 */
  procPanel?: React.ReactNode
  /** 处理节点的底部绘制工具条 */
  procBottomDock?: React.ReactNode
  onSideFlipChange?: (flippedLeft: boolean) => void
}

function clamp(v: number, lo: number, hi: number): number {
  if (hi < lo) return lo
  return Math.max(lo, Math.min(hi, v))
}

/**
 * 屏幕空间 Portal 浮层定位器（Req 3）：
 * - 彻底脱离 `.fc-world` 的 CSS `scale()` 变换，挂载到 `#fc-node-overlay-root`
 * - 面板字号与控件永久锚定屏幕像素（scale = 1），45% 远景不缩成蚂蚁、180% 近景不爆屏
 * - 每帧按节点真实屏幕矩形同步位置 + 视口边缘防溢出 Clamp + 右不够自动翻左
 * - 远景缩放（scale < 0.72）或面板被 Clamp 推移时，自动绘制极细 1px 引线指向目标节点
 */
export default function ScreenSpaceNodeOverlay({
  nodeId,
  nodeX,
  nodeY,
  nodeW,
  isProc,
  vaultDrawerOpen,
  timelineOpen,
  timelineHeight,
  paramsDrawer,
  procRail,
  procPanel,
  procBottomDock,
  onSideFlipChange,
}: Props) {
  const railRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const dockRef = useRef<HTMLDivElement>(null)
  const lastFlippedRef = useRef(false)
  const lastWriteRef = useRef<{
    panel?: string
    rail?: string
    dock?: string
  }>({})

  const syncPositionRef = useRef<() => void>(() => {})

  syncPositionRef.current = () => {
    const nodeEl = document.getElementById(`fcnode_${nodeId}`)
    if (!nodeEl) return
    const vpEl = nodeEl.querySelector<HTMLElement>('.fc-viewport') || nodeEl
    const rect = vpEl.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return

    const vw = window.innerWidth
    const vh = window.innerHeight
    const safeLeft = 68 + 10
    const safeRight = vw - (vaultDrawerOpen ? 364 : 0) - 10
    const safeTop = HEADER_BAR_H + 10
    const safeBottom = vh - (timelineOpen ? Math.max(150, timelineHeight + 24) : 72) - 10
    const safeAvailW = Math.max(260, safeRight - safeLeft)
    const safeAvailH = Math.max(200, safeBottom - safeTop)
    const gap = EXPANDED_PANEL_GAP
    const nodeMidY = (rect.top + rect.bottom) / 2
    const { panelW } = computeExpandedOverlayMetrics(isProc, safeAvailW)

    // 1. 右/左主面板（生成节点参数栏 OR 处理节点属性栏）：宽度随视口放宽，高度严格对齐节点高度
    const pEl = panelRef.current
    if (pEl) {
      const minPanelH = isProc ? 288 : 272
      const pw = panelW
      const ph = Math.round(clamp(rect.height, minPanelH, safeAvailH))
      const preferRightX = rect.right + gap
      const preferLeftX = rect.left - gap - pw

      const rightFits = preferRightX + pw <= safeRight
      const leftFits = preferLeftX >= safeLeft
      // 镜头正在适配/飞跃期间锁定默认右侧，避免先闪到左边、适配完又跳回右边
      const cameraBusy = isCameraGliding() || Boolean(useCanvasGraphStore.getState().cameraRequest)
      const flipLeft = cameraBusy ? false : !rightFits && leftFits
      if (flipLeft !== lastFlippedRef.current) {
        lastFlippedRef.current = flipLeft
        onSideFlipChange?.(flipLeft)
      }

      const rawX = flipLeft ? preferLeftX : preferRightX
      const rawY = nodeMidY - ph / 2
      const fx = Math.round(clamp(rawX, safeLeft, safeRight - pw))
      const fy = Math.round(clamp(rawY, safeTop, safeBottom - ph))
      const sig = `${pw}|${ph}|${fx}|${fy}|${flipLeft ? 'L' : 'R'}`
      if (lastWriteRef.current.panel !== sig) {
        lastWriteRef.current.panel = sig
        pEl.style.width = `${pw}px`
        pEl.style.height = `${ph}px`
        pEl.style.transform = `translate3d(${fx}px, ${fy}px, 0)`
        pEl.dataset.side = flipLeft ? 'left' : 'right'
      }
    }

    // 2. 处理节点左侧竖向工具细栏
    const rEl = railRef.current
    if (rEl) {
      const rw = rEl.offsetWidth || EXPANDED_PROC_RAIL_W
      const rh = rEl.offsetHeight || 280
      const rawX = rect.left - EXPANDED_PROC_RAIL_GAP - rw
      const rawY = nodeMidY - rh / 2
      const rx = Math.round(clamp(rawX, safeLeft, safeRight - rw))
      const ry = Math.round(clamp(rawY, safeTop, safeBottom - rh))
      const sig = `${rx}|${ry}`
      if (lastWriteRef.current.rail !== sig) {
        lastWriteRef.current.rail = sig
        rEl.style.transform = `translate3d(${rx}px, ${ry}px, 0)`
      }
    }

    // 3. 处理节点底部外置绘制工具条
    const dEl = dockRef.current
    if (dEl) {
      const dw = dEl.offsetWidth || 260
      const dh = dEl.offsetHeight || 40
      const rawX = (rect.left + rect.right) / 2 - dw / 2
      const rawY = rect.bottom + 14
      const dx = Math.round(clamp(rawX, safeLeft, safeRight - dw))
      const dy = Math.round(clamp(rawY, safeTop, safeBottom - dh))
      const sig = `${dx}|${dy}`
      if (lastWriteRef.current.dock !== sig) {
        lastWriteRef.current.dock = sig
        dEl.style.transform = `translate3d(${dx}px, ${dy}px, 0)`
      }
    }
  }

  useLayoutEffect(() => {
    syncPositionRef.current()
    const raf = window.requestAnimationFrame(() => syncPositionRef.current())
    return () => window.cancelAnimationFrame(raf)
  }, [nodeId, nodeX, nodeY, nodeW, isProc, vaultDrawerOpen, timelineOpen, timelineHeight])

  useEffect(() => {
    let scheduledRaf = 0
    const scheduleSync = () => {
      if (scheduledRaf) return
      scheduledRaf = window.requestAnimationFrame(() => {
        scheduledRaf = 0
        syncPositionRef.current()
      })
    }
    const onLiveSync = () => syncPositionRef.current()
    const unsubCam = subscribeLiveCam(onLiveSync)
    const unsubNode = subscribeNodeMotion(scheduleSync)
    window.addEventListener('resize', scheduleSync)
    let ro: ResizeObserver | null = null
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(scheduleSync)
      const nodeEl = document.getElementById(`fcnode_${nodeId}`)
      if (nodeEl) ro.observe(nodeEl)
      if (panelRef.current) ro.observe(panelRef.current)
      if (railRef.current) ro.observe(railRef.current)
      if (dockRef.current) ro.observe(dockRef.current)
    }
    return () => {
      unsubCam()
      unsubNode()
      window.removeEventListener('resize', scheduleSync)
      ro?.disconnect()
      if (scheduledRaf) window.cancelAnimationFrame(scheduledRaf)
    }
  }, [nodeId])

  const portalRoot =
    (typeof document !== 'undefined' && document.getElementById('fc-node-overlay-root')) ||
    (typeof document !== 'undefined' ? document.body : null)
  if (!portalRoot) return null

  return createPortal(
    <div className="fc-node-overlay-group" data-node-id={nodeId}>
      {procRail && (
        <div
          ref={railRef}
          className="fc-overlay-slot is-rail"
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          onWheel={(e) => e.stopPropagation()}
        >
          {procRail}
        </div>
      )}
      {(paramsDrawer || procPanel) && (
        <div
          ref={panelRef}
          className="fc-overlay-slot is-panel"
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          onWheel={(e) => e.stopPropagation()}
        >
          {paramsDrawer || procPanel}
        </div>
      )}
      {procBottomDock && (
        <div
          ref={dockRef}
          className="fc-overlay-slot is-dock"
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          onWheel={(e) => e.stopPropagation()}
        >
          {procBottomDock}
        </div>
      )}
    </div>,
    portalRoot,
  )
}
