import { isProcessTool } from '../../workspace/atomicTools'
import {
  PROC_PANEL_GAP,
  PROC_PANEL_WIDTH,
  PROC_RAIL_GAP,
  PROC_RAIL_WIDTH,
  SIDE_PARAMS_GAP,
  SIDE_PARAMS_WIDTH,
  isPortraitSideParams,
} from '../../workspace/mediaRatios'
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
  timelineOpen: boolean
  timelineHeight: number
}

export const NODE_EXTERNAL_HEAD_H = 28
export const GROUP_PAD_X = 28
export const GROUP_PAD_TOP = 48
export const GROUP_PAD_BOT = 28
export const GROUP_BAR_OVERHANG_H = 18

export const MIN_CAM_SCALE = 0.2
export const MAX_CAM_SCALE = 3.2

export type ZoomLodLevel = 'macro' | 'mid' | 'detail'

/** 语义缩放 LOD 分档：缩远鸟瞰去噪，近景聚焦全显（纯确定性前端反射，零模型负担） */
export function computeZoomLod(scale: number): ZoomLodLevel {
  if (scale < 0.52) return 'macro'
  if (scale < 0.82) return 'mid'
  return 'detail'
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
  const bottomDockH = ui.timelineOpen ? Math.max(150, ui.timelineHeight + 24) : 92
  const basePad = mode === 'node' ? 14 : mode === 'group' ? 18 : 22
  return {
    left: 68 + basePad,
    right: rightDrawerW + basePad,
    top: 56 + basePad,
    bottom: bottomDockH + basePad,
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
  let extraLeft = 0
  let extraRight = 0
  let extraBottom = 0
  if (expanded && node.type === 'tool') {
    if (isProcessTool(node.toolId)) {
      extraLeft = PROC_RAIL_WIDTH + PROC_RAIL_GAP
      extraRight = PROC_PANEL_WIDTH + PROC_PANEL_GAP + 4
      extraBottom = 56
    } else if (isPortraitSideParams(node.toolId, node.params?.ratio)) {
      extraRight = SIDE_PARAMS_WIDTH + SIDE_PARAMS_GAP
    }
  }
  return {
    minX: node.x - extraLeft,
    minY: node.y - (includeExternalHeader ? NODE_EXTERNAL_HEAD_H : 0),
    maxX: node.x + w + extraRight,
    maxY: node.y + h + extraBottom,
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

/** 计算分组聚焦包围盒（包含顶部悬浮 .fc-group-bar 胶囊） */
export function measureGroupWorldBox(
  group: FlowCanvasGroup,
  nodes: FlowCanvasNode[],
  expandedIds: string[],
): WorldBox | null {
  const rect = computeGroupFrameRect(group.nodeIds, nodes, expandedIds)
  if (!rect) return null
  return {
    minX: rect.x,
    minY: rect.y - GROUP_BAR_OVERHANG_H,
    maxX: rect.x + rect.w,
    maxY: rect.y + rect.h,
  }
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
 * 双档电影级光学平滑运镜核心（van Wijk & Nuij 投影对数插值 + 大跨度舒缓呼吸航拍弧）：
 * - 近距离微调（travelRatio <= 0.85）：敏捷利落的投影直线运镜（~320–480ms），无侧向香蕉弧；
 * - 大跨度飞跃（travelRatio > 0.85 或 gentle=true）：舒缓呼吸航拍弧（~680–860ms），
 *   中段极轻柔地略微抬高视野再落位，让余光看清空间去向，保护心理地图且零眩晕；
 * - 任意滚轮/拖拽/新运镜可随时零跳变中断，精准停在当前真实帧。
 */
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

  // 呼吸弧中段轻抬幅度：只退一点点让余光看清路径方向，绝不缩成蚂蚁
  const breathLift = useAerialArc ? Math.min(0.26, Math.max(0.08, panScreenDist * 0.1)) : 0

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
