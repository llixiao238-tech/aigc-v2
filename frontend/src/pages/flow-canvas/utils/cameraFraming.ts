import { estimateFlowNodeBox } from '../stores/canvasGraphStore'
import type { FlowCanvasGroup, FlowCanvasNode, WorkflowCamera } from '../types'

export interface WorldBox {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

export interface SafeViewportInsets {
  left: number
  right: number
  top: number
  bottom: number
}

export interface UiLayoutSnapshot {
  vaultDrawerOpen: boolean
  historyDrawerOpen: boolean
  timelineOpen: boolean
  timelineHeight: number
}

export const NODE_EXTERNAL_HEAD_H = 28
export const GROUP_PAD_X = 28
export const GROUP_PAD_TOP = 48
export const GROUP_PAD_BOT = 28
export const GROUP_BAR_OVERHANG_H = 18

export const MIN_CAM_SCALE = 0.2
export const MAX_CAM_SCALE = 2.4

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
  const rightDrawerW = ui.vaultDrawerOpen || ui.historyDrawerOpen ? 356 : 0
  const bottomDockH = ui.timelineOpen ? Math.max(150, ui.timelineHeight + 28) : 138
  const basePad = mode === 'node' ? 28 : mode === 'group' ? 36 : 44
  return {
    left: 72 + basePad,
    right: rightDrawerW + basePad + 12,
    top: 64 + (mode === 'node' ? 20 : 28),
    bottom: bottomDockH + (mode === 'node' ? 18 : 24),
  }
}

/** 测量单个节点在世界坐标系中的真实包围盒（优先读真实 DOM 宽高，含外部上侧标题栏） */
export function measureNodeWorldBox(
  node: FlowCanvasNode,
  expanded: boolean,
  includeExternalHeader = true,
): WorldBox {
  const est = estimateFlowNodeBox(node, expanded)
  let w = est.w
  let h = est.h
  if (typeof document !== 'undefined') {
    const el = document.getElementById(`fcnode_${node.id}`)
    if (el && el.offsetWidth > 0 && el.offsetHeight > 0) {
      w = el.offsetWidth
      h = el.offsetHeight
    }
  }
  return {
    minX: node.x,
    minY: node.y - (includeExternalHeader ? NODE_EXTERNAL_HEAD_H : 0),
    maxX: node.x + w,
    maxY: node.y + h,
  }
}

/** 计算自由分组或对比分支框在世界坐标系中的精确外框（用于渲染与双击命中测试，单一数据源） */
export function computeGroupFrameRect(
  nodeIds: string[],
  nodes: FlowCanvasNode[],
  expandedIds: string[],
): { x: number; y: number; w: number; h: number; count: number } | null {
  const members = nodes.filter((n) => nodeIds.includes(n.id))
  if (!members.length) return null
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const m of members) {
    const box = measureNodeWorldBox(m, expandedIds.includes(m.id), true)
    minX = Math.min(minX, box.minX)
    minY = Math.min(minY, box.minY)
    maxX = Math.max(maxX, box.maxX)
    maxY = Math.max(maxY, box.maxY)
  }
  return {
    x: minX - GROUP_PAD_X,
    y: minY - (GROUP_PAD_TOP - NODE_EXTERNAL_HEAD_H),
    w: maxX - minX + GROUP_PAD_X * 2,
    h: maxY - minY + (GROUP_PAD_TOP - NODE_EXTERNAL_HEAD_H) + GROUP_PAD_BOT,
    count: members.length,
  }
}

/**
 * 计算分组聚焦包围盒（包含顶部悬浮 .fc-group-bar 胶囊；
 * 若分组带有配对关联 agentMeta.pairedNodeIds，自动把配对双方同屏纳入，一步进入对照视野）。
 */
export function measureGroupWorldBox(
  group: FlowCanvasGroup,
  nodes: FlowCanvasNode[],
  expandedIds: string[],
): WorldBox | null {
  const rect = computeGroupFrameRect(group.nodeIds, nodes, expandedIds)
  if (!rect) return null
  let minX = rect.x
  let minY = rect.y - GROUP_BAR_OVERHANG_H
  let maxX = rect.x + rect.w
  let maxY = rect.y + rect.h

  if (group.agentMeta?.pairedNodeIds?.length) {
    const paired = nodes.filter((n) => group.agentMeta!.pairedNodeIds!.includes(n.id))
    for (const m of paired) {
      const box = measureNodeWorldBox(m, expandedIds.includes(m.id), true)
      minX = Math.min(minX, box.minX)
      minY = Math.min(minY, box.minY)
      maxX = Math.max(maxX, box.maxX)
      maxY = Math.max(maxY, box.maxY)
    }
  }
  return { minX, minY, maxX, maxY }
}

/** 合并一组可见节点（及已折叠分组胶囊）的世界包围盒 */
export function measureNodesWorldBox(
  targets: FlowCanvasNode[],
  expandedIds: string[],
  collapsedGroups?: Array<{ group: FlowCanvasGroup; allNodes: FlowCanvasNode[] }>,
): WorldBox | null {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity

  for (const n of targets) {
    const box = measureNodeWorldBox(n, expandedIds.includes(n.id), true)
    minX = Math.min(minX, box.minX)
    minY = Math.min(minY, box.minY)
    maxX = Math.max(maxX, box.maxX)
    maxY = Math.max(maxY, box.maxY)
  }

  if (collapsedGroups?.length) {
    for (const item of collapsedGroups) {
      const rect = computeGroupFrameRect(item.group.nodeIds, item.allNodes, expandedIds)
      if (!rect) continue
      minX = Math.min(minX, rect.x)
      minY = Math.min(minY, rect.y)
      maxX = Math.max(maxX, rect.x + 220)
      maxY = Math.max(maxY, rect.y + 46)
    }
  }

  if (!Number.isFinite(minX)) return null
  return { minX, minY, maxX, maxY }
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
  const fill = opts?.fillRatio ?? 0.92
  const minScale = opts?.minScale ?? 0.22
  const maxScale = opts?.maxScale ?? 1.0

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
 * 光学直线平滑运镜核心（van Wijk & Nuij 投影对数插值 + rAF 直驱 GPU）：
 * - 对数缩放空间（s(t) = s0 * (s1/s0)^e），视觉放大速率恒定如电影变焦镜头；
 * - 投影校正世界中心插值，彻底消除 CSS transform 线性插值带来的侧向「香蕉弧漂移」；
 * - 自适应时长（280ms–540ms）+ 四次方平滑减速（无弹性抖动）；
 * - 任意滚轮/拖拽/新运镜可随时零跳变中断，精准停在当前真实帧。
 */
export function startOpticalCameraGlide(params: {
  from: WorkflowCamera
  to: WorkflowCamera
  viewportW: number
  viewportH: number
  insets: SafeViewportInsets
  instant?: boolean
  onFrame: (cam: WorkflowCamera) => void
  onComplete: (cam: WorkflowCamera) => void
}): () => WorkflowCamera {
  const { from, to, viewportW, viewportH, insets, instant, onFrame, onComplete } = params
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
    (Math.hypot(w1x - w0x, w1y - w0y) * Math.sqrt(s0 * s1)) / Math.max(400, Math.min(viewportW, viewportH))

  // 已经在终点或系统关闭动效：直接落点
  if (instant || reducedMotion || (logZoomDist < 0.004 && panScreenDist < 0.004)) {
    onFrame(to)
    onComplete(to)
    return () => to
  }

  // 自适应电影镜头时长：近距离微调敏捷利落（~290ms），跨画布大变焦舒展丝滑（~520ms）
  const durationMs = Math.max(280, Math.min(540, Math.round(250 + logZoomDist * 190 + panScreenDist * 170)))
  const startTime = performance.now()
  let rafId = 0
  let cancelled = false
  let current: WorkflowCamera = { ...from }

  const invS0 = 1 / s0
  const invS1 = 1 / s1
  const invDelta = invS1 - invS0
  const hasSignificantZoom = Math.abs(s1 / s0 - 1) > 0.03

  const step = (now: number) => {
    if (cancelled) return
    const rawT = Math.min(1, Math.max(0, (now - startTime) / durationMs))
    // 电影级阻尼减速（前 35% 响应干脆，后段零抖动落位）
    const ease = 1 - Math.pow(1 - rawT, 3.6)

    const s = s0 * Math.pow(s1 / s0, ease)
    // 投影直线中心权重：缩放变化显著时保证目标点在屏幕上走绝对直线
    const u = hasSignificantZoom ? (1 / s - invS0) / invDelta : ease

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
      current = to
      onFrame(to)
      onComplete(to)
    }
  }

  rafId = window.requestAnimationFrame(step)

  return () => {
    if (!cancelled) {
      cancelled = true
      if (rafId) window.cancelAnimationFrame(rafId)
    }
    return current
  }
}
