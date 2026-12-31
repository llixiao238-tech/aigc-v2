import type { FlowCanvasNode, WorkflowCamera } from '../types'
import {
  HEADER_BAR_H,
  measureNodeWorldBox,
  type WorldBox,
} from './worldGeometry'

export {
  GROUP_BAR_OVERHANG_H,
  GROUP_PAD_BOT,
  GROUP_PAD_TOP,
  GROUP_PAD_X,
  HEADER_BAR_H,
  MAX_AUTO_TEXT_CARD_H,
  NODE_CAPTION_H,
  NODE_EXTERNAL_HEAD_H,
  VIDEO_SCRUBBER_H,
  computeGroupFrameRect,
  estimateNodeBox,
  estimateTextCardSize,
  getGroupMemberIds,
  getMaxAutoTextCardHeight,
  measureAnnotationWorldBox,
  measureGroupWorldBox,
  measureNodeWorldBox,
  measureNodesWorldBox,
  measureSceneWorldBox,
} from './worldGeometry'
export type {
  GroupFrameRect,
  MeasureNodeWorldBoxOptions,
  NodeBoxEstimate,
  NodeBoxInput,
  WorldBox,
} from './worldGeometry'

export interface SafeViewportInsets {
  left: number
  right: number
  top: number
  bottom: number
}

export interface UiLayoutSnapshot {
  vaultDrawerOpen: boolean
  timelineOpen: boolean
  timelineHeight: number
}

export const MIN_CAM_SCALE = 0.16
export const MAX_CAM_SCALE = 3.2

/** 轻量 120fps 实时相机广播通道（供屏幕空间 Portal 浮层在缩放/运镜/拖拽中零 React 重渲染跟随锚点） */
type LiveCamListener = (cam: WorkflowCamera) => void
const liveCamListeners = new Set<LiveCamListener>()

export function subscribeLiveCam(listener: LiveCamListener): () => void {
  liveCamListeners.add(listener)
  return () => {
    liveCamListeners.delete(listener)
  }
}

/** 轻量节点位移/尺寸广播通道（替代 ScreenSpaceNodeOverlay 60fps 空转 rAF 轮询） */
type NodeMotionListener = () => void
const nodeMotionListeners = new Set<NodeMotionListener>()

export function subscribeNodeMotion(listener: NodeMotionListener): () => void {
  nodeMotionListeners.add(listener)
  return () => {
    nodeMotionListeners.delete(listener)
  }
}

export function emitNodeMotion(): void {
  nodeMotionListeners.forEach((fn) => fn())
}

/** 记录用户最近一次主动平移/缩放画布的时间戳，供流式自动跟焦与收尾拉远检测“用户已接管镜头”并立即礼让 */
let lastUserCameraInteractionMs = 0

export function markUserCameraInteraction(): void {
  lastUserCameraInteractionMs = typeof performance !== 'undefined' ? performance.now() : Date.now()
}

export function getLastUserCameraInteractionAt(): number {
  return lastUserCameraInteractionMs
}

export function emitLiveCam(cam: WorkflowCamera): void {
  liveCamListeners.forEach((fn) => fn(cam))
}

export type ZoomLodLevel = 'macro' | 'mid' | 'detail'

/** 语义缩放 LOD 分档：缩远鸟瞰去噪，近景聚焦全显（纯确定性前端反射，零模型负担） */
export function computeZoomLod(scale: number): ZoomLodLevel {
  if (scale < 0.52) return 'macro'
  if (scale < 0.82) return 'mid'
  return 'detail'
}

export type NodeHeadTier = 'all' | 'hover' | 'select' | 'none'

/**
 * 节点外顶栏（彩色实心扁平图标 + 名称）三档显隐阈值：
 * - all    (默认常态): 节点屏幕宽 >= 260px 且缩放 >= 0.68（接近视图适配大小才常显）
 * - hover  (鼠标悬浮): 放宽至屏幕宽 >= 150px 且缩放 >= 0.38
 * - select (鼠标点击): 再放宽至屏幕宽 >= 72px 且缩放 >= 0.16
 * - none   (极远缩略): < 72px 时隐藏
 */
export function computeNodeHeadTier(nodeW: number, scale: number): NodeHeadTier {
  const safeScale = Math.max(0.05, scale)
  const screenW = Math.max(0, nodeW) * safeScale
  if (screenW >= 260 && safeScale >= 0.68) return 'all'
  if (screenW >= 150 && safeScale >= 0.38) return 'hover'
  if (screenW >= 72 && safeScale >= 0.16) return 'select'
  return 'none'
}

/**
 * 节点外顶栏反向缩放补偿：缩远时悬浮/点击显现的名称仍保持清晰可读字号
 */
export function computeNodeHeadScale(scale: number): number {
  const safeScale = Math.max(0.16, scale)
  if (safeScale >= 0.92) return 1
  return Math.min(3.5, Number((0.92 / safeScale).toFixed(3)))
}

/**
 * 媒体角标阻尼缩放补偿（亚线性幂函数 s^0.35）：
 * 缩远时不会小到点不到，拉近时不会跟着卡片膨胀成大图标
 */
export function computeNodeFabScale(scale: number): number {
  const safeScale = Math.max(0.16, scale)
  const targetScreenScale = Math.max(0.72, Math.min(1.38, Math.pow(safeScale, 0.35)))
  return Number((targetScreenScale / safeScale).toFixed(3))
}

const lastStageHeadScaleMap = new WeakMap<HTMLElement, number>()
const lastStageVarsMap = new WeakMap<
  HTMLElement,
  { headScale: string; headGap: string; fabScale: string }
>()

/**
 * 直接同步阶段 CSS 变量与各节点 data-head-tier（零 React 重渲染、零布局回流）
 * - 纯平移（scale 未变化且非强制刷新）O(1) 立即短路，彻底避免每帧全量 querySelectorAll 与样式失效
 */
export function applyStageHeadVars(
  stageEl: HTMLElement | null,
  worldEl: HTMLElement | null,
  scale: number,
  force = false,
): void {
  const qScale = Math.round(scale * 200) / 200
  if (stageEl && !force && lastStageHeadScaleMap.get(stageEl) === qScale) {
    return
  }
  if (stageEl) {
    lastStageHeadScaleMap.set(stageEl, qScale)
  }

  const headScale = computeNodeHeadScale(scale)
  const fabScale = computeNodeFabScale(scale)
  if (stageEl) {
    const hs = String(headScale)
    const hg = `${Math.round(8 * headScale)}px`
    const fs = String(fabScale)
    const prev = lastStageVarsMap.get(stageEl)
    if (!prev || prev.headScale !== hs) stageEl.style.setProperty('--fc-head-scale', hs)
    if (!prev || prev.headGap !== hg) stageEl.style.setProperty('--fc-head-gap', hg)
    if (!prev || prev.fabScale !== fs) stageEl.style.setProperty('--fc-fab-scale', fs)
    lastStageVarsMap.set(stageEl, { headScale: hs, headGap: hg, fabScale: fs })
  }
  if (worldEl) {
    const els = worldEl.querySelectorAll<HTMLElement>('.fc-node[data-nw]')
    for (let i = 0; i < els.length; i++) {
      const el = els[i]
      const nw = Number(el.dataset.nw) || 380
      const tier = computeNodeHeadTier(nw, scale)
      if (el.dataset.headTier !== tier) {
        el.dataset.headTier = tier
      }
    }
  }
}

/** 判断目标世界包围盒是否已完整处于当前无遮挡安全视口内（用于「克制跟焦」：在屏内不动镜头） */
export function isBoxInSafeViewport(
  box: WorldBox,
  cam: WorkflowCamera,
  viewportW: number,
  viewportH: number,
  insets: SafeViewportInsets,
): boolean {
  const sx1 = cam.x + box.minX * cam.scale
  const sy1 = cam.y + box.minY * cam.scale
  const sx2 = cam.x + box.maxX * cam.scale
  const sy2 = cam.y + box.maxY * cam.scale
  const margin = 12
  return (
    sx1 >= insets.left - margin &&
    sy1 >= insets.top - margin &&
    sx2 <= viewportW - insets.right + margin &&
    sy2 <= viewportH - insets.bottom + margin
  )
}

/** 判断单个节点是否在当前可见视口内（用于薄上下文 Digest 的 [可见] 视线锚点） */
export function getVisibleNodeIdsInViewport(
  nodes: FlowCanvasNode[],
  expandedIds: string[],
  cam: WorkflowCamera,
  viewportW: number,
  viewportH: number,
): Set<string> {
  const visible = new Set<string>()
  for (const n of nodes) {
    const box = measureNodeWorldBox(n, expandedIds.includes(n.id), true)
    const sx1 = cam.x + box.minX * cam.scale
    const sy1 = cam.y + box.minY * cam.scale
    const sx2 = cam.x + box.maxX * cam.scale
    const sy2 = cam.y + box.maxY * cam.scale
    if (sx2 >= 0 && sx1 <= viewportW && sy2 >= 0 && sy1 <= viewportH) {
      visible.add(n.id)
    }
  }
  return visible
}

export function clampCamScale(scale: number): number {
  return Math.max(MIN_CAM_SCALE, Math.min(MAX_CAM_SCALE, scale))
}

/**
 * 动态安全取景留白：实时扣减顶栏、左侧工具轨、右侧抽屉（正式素材/版本历史）、底部语音舞台或时间轴抽屉，
 * 确保任意节点、分组或全画布适配始终精准落在用户视线正中的无遮挡光学台面上。
 */
export function getSafeViewportInsets(
  ui: UiLayoutSnapshot,
  mode: 'all' | 'group' | 'node',
): SafeViewportInsets {
  const rightDrawerW = ui.vaultDrawerOpen ? 364 : 0
  const bottomDockH = ui.timelineOpen ? Math.max(150, ui.timelineHeight + 24) : 72
  const basePad = mode === 'node' ? 14 : mode === 'group' ? 18 : 22
  return {
    left: 68 + basePad,
    right: rightDrawerW + basePad,
    top: HEADER_BAR_H + basePad,
    bottom: bottomDockH + basePad,
  }
}

/** 根据目标世界包围盒与动态安全区，计算居中适配的目标相机 */
export function computeFittedCamera(
  box: WorldBox,
  viewportW: number,
  viewportH: number,
  insets: SafeViewportInsets,
  opts?: { maxScale?: number; minScale?: number; fillRatio?: number },
): WorkflowCamera {
  const availW = Math.max(260, viewportW - insets.left - insets.right)
  const availH = Math.max(200, viewportH - insets.top - insets.bottom)
  const bw = Math.max(120, box.maxX - box.minX)
  const bh = Math.max(90, box.maxY - box.minY)
  const fill = opts?.fillRatio ?? 0.88
  const minScale = opts?.minScale ?? MIN_CAM_SCALE
  const maxScale = opts?.maxScale ?? 1.35

  const rawScale = Math.min((availW * fill) / bw, (availH * fill) / bh)
  const scale = Number(Math.max(minScale, Math.min(maxScale, rawScale)).toFixed(4))

  const cx = insets.left + availW / 2
  const cy = insets.top + availH / 2
  const wx = (box.minX + box.maxX) / 2
  const wy = (box.minY + box.maxY) / 2

  return {
    scale,
    x: Number((cx - wx * scale).toFixed(2)),
    y: Number((cy - wy * scale).toFixed(2)),
  }
}

export const EXPANDED_PANEL_GAP = 14
export const EXPANDED_PROC_RAIL_W = 58
export const EXPANDED_PROC_RAIL_GAP = 18

/**
 * 展开节点屏幕空间浮层尺寸单一真源（取景适配与 Portal 渲染共用）：
 * 提示词区在节点左右两侧，与节点组合后比例更接近宽屏，因此给出更宽敞的输入宽度
 */
export function computeExpandedOverlayMetrics(
  isProc: boolean,
  availW: number,
): { panelW: number; leftExtraW: number; rightExtraW: number; totalExtraW: number } {
  const safeAvailW = Math.max(480, availW)
  const panelW = Math.round(Math.max(380, Math.min(560, safeAvailW * 0.34)))
  const leftExtraW = isProc ? EXPANDED_PROC_RAIL_W + EXPANDED_PROC_RAIL_GAP : 0
  const rightExtraW = EXPANDED_PANEL_GAP + panelW
  return {
    panelW,
    leftExtraW,
    rightExtraW,
    totalExtraW: leftExtraW + rightExtraW,
  }
}

/**
 * 双击展开媒体生成/处理节点的整体取景适配：
 * 将「世界坐标中的节点本体」与「屏幕固定像素尺寸的左侧工具栏/右侧提示词面板」作为一个光学整体计算缩放与居中偏移，
 * 确保拉近足够大、面板宽度充裕、整体严格居中且零遮挡。
 */
export function computeExpandedNodeCamera(
  nodeBox: WorldBox,
  viewportW: number,
  viewportH: number,
  insets: SafeViewportInsets,
  isProc: boolean,
  opts?: { maxScale?: number; minScale?: number; fillRatio?: number },
): WorkflowCamera {
  const availW = Math.max(260, viewportW - insets.left - insets.right)
  const availH = Math.max(200, viewportH - insets.top - insets.bottom)
  const bw = Math.max(120, nodeBox.maxX - nodeBox.minX)
  const bh = Math.max(90, nodeBox.maxY - nodeBox.minY)
  const fill = opts?.fillRatio ?? 0.9
  const minScale = opts?.minScale ?? MIN_CAM_SCALE
  const maxScale = opts?.maxScale ?? 2.4

  const { leftExtraW, rightExtraW, totalExtraW } = computeExpandedOverlayMetrics(isProc, availW)
  const usableWorldScreenW = Math.max(180, availW * fill - totalExtraW)
  const rawScale = Math.min(usableWorldScreenW / bw, (availH * fill) / bh)
  const scale = Number(Math.max(minScale, Math.min(maxScale, rawScale)).toFixed(4))

  const cx = insets.left + availW / 2
  const cy = insets.top + availH / 2
  const wx = (nodeBox.minX + nodeBox.maxX) / 2
  const wy = (nodeBox.minY + nodeBox.maxY) / 2
  const horizontalShift = (rightExtraW - leftExtraW) / 2

  return {
    scale,
    x: Number((cx - horizontalShift - wx * scale).toFixed(2)),
    y: Number((cy - wy * scale).toFixed(2)),
  }
}

/**
 * 展板智能取景（Luma 纵深阅读模式 · 优先保字号与大标题顶对齐）：
 * - 若整板在不压缩阅读字号的前提下能完整放进一屏（fullFitScale >= 0.84 且高不超视口），居中全览；
 * - 否则（所有纵深海报/长故事板/分镜总表）按板宽占安全视口 ~82%（缩放稳在舒适直读区）、顶部紧贴对齐大标题，
 *   让用户第一眼直读标题与导语，顺手滚轮/拖拽往下翻看正文与分镜表。
 */
export function computeBoardSmartCamera(
  box: WorldBox,
  viewportW: number,
  viewportH: number,
  insets: SafeViewportInsets,
  opts?: {
    maxScale?: number
    minScale?: number
    widthFillRatio?: number
    fitThreshold?: number
    fitMode?: 'smart' | 'top' | 'full'
  },
): WorkflowCamera {
  const availW = Math.max(260, viewportW - insets.left - insets.right)
  const availH = Math.max(200, viewportH - insets.top - insets.bottom)
  const bw = Math.max(120, box.maxX - box.minX)
  const bh = Math.max(90, box.maxY - box.minY)
  const minScale = opts?.minScale ?? MIN_CAM_SCALE
  const maxScale = opts?.maxScale ?? 1.28
  const widthFill = opts?.widthFillRatio ?? 0.92
  const mode = opts?.fitMode ?? 'smart'

  if (mode === 'full') {
    return computeFittedCamera(box, viewportW, viewportH, insets, {
      minScale,
      maxScale,
      fillRatio: 0.88,
    })
  }

  const widthFitScale = Number(Math.max(minScale, Math.min(maxScale, (availW * widthFill) / bw)).toFixed(4))
  if (mode !== 'top') {
    const fullFitScale = Math.min((availW * 0.90) / bw, (availH * 0.90) / bh)
    const readableFitFloor = opts?.fitThreshold ?? 0.72
    const fitsComfortablyInOneScreen =
      fullFitScale >= readableFitFloor && bh * fullFitScale <= availH * 0.92

    if (fitsComfortablyInOneScreen) {
      return computeFittedCamera(box, viewportW, viewportH, insets, {
        minScale,
        maxScale,
        fillRatio: 0.90,
      })
    }
  }

  const cx = insets.left + availW / 2
  const wx = (box.minX + box.maxX) / 2
  return {
    scale: widthFitScale,
    x: Number((cx - wx * widthFitScale).toFixed(2)),
    y: Number((insets.top + 8 - box.minY * widthFitScale).toFixed(2)),
  }
}

/**
 * 流式输出底边顺滑跟焦：保持当前缩放与水平居中不变，仅当展板底边超出当前可见安全区底线时平滑向下平移，
 * 避免流式生长期间忽大忽小或水平晃动；若底边仍在屏内返回 null（零扰动）。
 */
export function computeFollowBottomCamera(
  box: WorldBox,
  currentCam: WorkflowCamera,
  viewportH: number,
  insets: SafeViewportInsets,
): WorkflowCamera | null {
  const scale = Math.max(MIN_CAM_SCALE, currentCam.scale)
  const screenBottom = currentCam.y + box.maxY * scale
  const triggerBottom = viewportH - insets.bottom - 38
  if (screenBottom <= triggerBottom) return null

  const desiredBottom = viewportH - insets.bottom - 56
  const rawY = desiredBottom - box.maxY * scale
  // 不把展板顶边拖到顶栏安全线下方（短板保顶）
  const maxTopY = insets.top + 8 - box.minY * scale
  const nextY = Number(Math.min(maxTopY, rawY).toFixed(2))
  if (Math.abs(nextY - currentCam.y) < 12) return null

  return {
    scale: currentCam.scale,
    x: currentCam.x,
    y: nextY,
  }
}

/** 判断当前相机是否已经精准落在目标取景附近（用于智能二次双击：再点返回原视图或深化全屏预览） */
export function isCameraNear(
  current: WorkflowCamera,
  target: WorkflowCamera,
  tolerance?: { scaleRel?: number; px?: number },
): boolean {
  const scaleRel = tolerance?.scaleRel ?? 0.055
  const px = tolerance?.px ?? 22
  const ratioDiff = Math.abs(current.scale - target.scale) / Math.max(0.05, target.scale)
  if (ratioDiff > scaleRel) return false
  return Math.hypot(current.x - target.x, current.y - target.y) <= px
}

/** 以某屏幕点为锚点计算缩放后的相机（用于 1:1 放大或 +/- 按钮） */
export function computeZoomAroundPoint(
  current: WorkflowCamera,
  nextScale: number,
  anchorX: number,
  anchorY: number,
): WorkflowCamera {
  const s = Number(clampCamScale(nextScale).toFixed(4))
  const wx = (anchorX - current.x) / Math.max(0.1, current.scale)
  const wy = (anchorY - current.y) / Math.max(0.1, current.scale)
  return {
    scale: s,
    x: Number((anchorX - wx * s).toFixed(2)),
    y: Number((anchorY - wy * s).toFixed(2)),
  }
}

/**
 * 同步暗房光学点阵背景与世界相机，使缩放与平滑运镜拥有真实台面纵深感。
 * 自动在 16px–52px 间按 2× 倍频换档，避免缩小后产生摩尔纹。
 */
export function applyStageGridVars(stageEl: HTMLElement | null, cam: WorkflowCamera): void {
  if (!stageEl) return
  let step = 28 * cam.scale
  while (step < 16) step *= 2
  while (step > 52) step /= 2
  const gx = ((cam.x % step) + step) % step
  const gy = ((cam.y % step) + step) % step
  const alpha = Math.max(0.06, Math.min(0.18, 0.08 + cam.scale * 0.07))
  stageEl.style.setProperty('--cam-gx', `${gx.toFixed(2)}px`)
  stageEl.style.setProperty('--cam-gy', `${gy.toFixed(2)}px`)
  stageEl.style.setProperty('--cam-grid', `${step.toFixed(2)}px`)
  stageEl.style.setProperty('--cam-dot-alpha', alpha.toFixed(3))
}

/**
 * 双档电影级光学平滑运镜核心（van Wijk & Nuij 投影对数插值 + 大跨度舒缓呼吸航拍弧）：
 * - 近距离微调（travelRatio <= 0.85）：敏捷利落的投影直线运镜（~320–480ms），无侧向香蕉弧；
 * - 大跨度飞跃（travelRatio > 0.85 或 gentle=true）：舒缓呼吸航拍弧（~680–860ms），
 *   中段极轻柔地略微抬高视野再落位，让余光看清空间去向，保护心理地图且零眩晕；
 * - 任意滚轮/拖拽/新运镜可随时零跳变中断，精准停在当前真实帧。
 */
let activeGlideCount = 0

export function isCameraGliding(): boolean {
  return activeGlideCount > 0
}

export function startOpticalCameraGlide(params: {
  from: WorkflowCamera
  to: WorkflowCamera
  viewportW: number
  viewportH: number
  insets: SafeViewportInsets
  instant?: boolean
  gentle?: boolean
  onFrame: (cam: WorkflowCamera) => void
  onComplete: (cam: WorkflowCamera) => void
}): () => WorkflowCamera {
  const { from, to, viewportW, viewportH, insets, instant, gentle, onFrame, onComplete } = params
  const reducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

  const safeCx = insets.left + Math.max(200, viewportW - insets.left - insets.right) / 2
  const safeCy = insets.top + Math.max(160, viewportH - insets.top - insets.bottom) / 2

  const s0 = Math.max(MIN_CAM_SCALE, from.scale)
  const s1 = Math.max(MIN_CAM_SCALE, to.scale)
  const w0x = (safeCx - from.x) / s0
  const w0y = (safeCy - from.y) / s0
  const w1x = (safeCx - to.x) / s1
  const w1y = (safeCy - to.y) / s1

  const logZoomDist = Math.abs(Math.log(s1 / s0))
  const panScreenDist =
    (Math.hypot(w1x - w0x, w1y - w0y) * Math.sqrt(s0 * s1)) /
    Math.max(400, Math.min(viewportW, viewportH))

  // 已经在终点或系统关闭动效：直接落点
  if (instant || reducedMotion || (logZoomDist < 0.004 && panScreenDist < 0.004)) {
    onFrame(to)
    onComplete(to)
    return () => to
  }

  // 判断是否为大跨度跨区飞跃：自动启用舒缓呼吸航拍弧
  const useAerialArc = Boolean(gentle || panScreenDist > 0.85)
  const durationMs = useAerialArc
    ? Math.max(660, Math.min(880, Math.round(580 + panScreenDist * 130 + logZoomDist * 120)))
    : Math.max(300, Math.min(500, Math.round(260 + logZoomDist * 170 + panScreenDist * 160)))

  // 呼吸弧中段轻抬幅度：仅跨区平移时轻抬；纯拉远收镜(s1 < s0 * 0.92)保持单调舒展外拉，不回弹过冲
  const breathLift =
    useAerialArc && s1 >= s0 * 0.92 ? Math.min(0.24, Math.max(0.06, panScreenDist * 0.09)) : 0

  const startTime = performance.now()
  let rafId = 0
  let finished = false
  let current: WorkflowCamera = { ...from }
  activeGlideCount += 1
  const releaseGlide = () => {
    if (!finished) {
      finished = true
      activeGlideCount = Math.max(0, activeGlideCount - 1)
    }
  }

  const invS0 = 1 / s0
  const invS1 = 1 / s1
  const invDelta = invS1 - invS0
  const hasSignificantZoom = Math.abs(s1 / s0 - 1) > 0.03

  const step = (now: number) => {
    if (finished) return
    const rawT = Math.min(1, Math.max(0, (now - startTime) / durationMs))

    // 航拍模式用舒缓平滑起止（四次方对称缓入缓出，起飞与降落皆无顿挫）；近距保持干脆阻尼
    const ease = useAerialArc
      ? rawT < 0.5
        ? 8 * rawT * rawT * rawT * rawT
        : 1 - Math.pow(-2 * rawT + 2, 4) / 2
      : 1 - Math.pow(1 - rawT, 3.6)

    const baseScale = s0 * Math.pow(s1 / s0, ease)
    const s =
      breathLift > 0
        ? clampCamScale(baseScale * Math.exp(-breathLift * Math.sin(Math.PI * ease)))
        : baseScale

    // 世界中心插值：直线模式走严格投影直线；航拍模式与缓入缓出同步，视觉顺滑舒展
    const u = !useAerialArc && hasSignificantZoom ? (1 / baseScale - invS0) / invDelta : ease
    const wx = w0x + (w1x - w0x) * u
    const wy = w0y + (w1y - w0y) * u
    current = {
      scale: Number(s.toFixed(4)),
      x: Number((safeCx - wx * s).toFixed(2)),
      y: Number((safeCy - wy * s).toFixed(2)),
    }

    if (rawT < 1) {
      onFrame(current)
      rafId = window.requestAnimationFrame(step)
    } else {
      releaseGlide()
      current = to
      onFrame(to)
      onComplete(to)
    }
  }

  rafId = window.requestAnimationFrame(step)

  return () => {
    if (!finished) {
      releaseGlide()
      if (rafId) window.cancelAnimationFrame(rafId)
    }
    return current
  }
}
