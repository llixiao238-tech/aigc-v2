/**
 * 智能扩图（image.process:outpaint）核心几何与比例换算模块。
 *
 * 坐标系约定：
 * - 以源图（底图）自身为归一化参考系：[0, 0, 1, 1] 代表整张原图。
 * - OutpaintFrame { x, y, w, h } 表示目标取景框在原图参考系下的位置与尺寸：
 *   - x < 0 表示向左扩展，x + w > 1 表示向右扩展；
 *   - y < 0 表示向上扩展，y + h > 1 表示向下扩展；
 *   - x > 0 / y > 0 / x + w < 1 / y + h < 1 表示对应侧发生裁切（允许「边扩边裁」）。
 * - 物理宽高比换算：framePhysicalAspect = (w / h) * srcAspect === targetAspect。
 */

export interface OutpaintFrame {
  x: number
  y: number
  w: number
  h: number
}

export interface OutpaintSize {
  w: number
  h: number
}

export interface OutpaintRatioPreset {
  id: string
  label: string
  /** 视觉示意图的宽高比（original 会动态替换为源图比例） */
  w: number
  h: number
  /** 点选该预设时赋予的默认输出像素尺寸（3B：目标输出分辨率） */
  defaultW: number
  defaultH: number
}

export type OutpaintHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w'

export const OUTPAINT_MIN_PX = 256
export const OUTPAINT_MAX_PX = 4096
export const OUTPAINT_FALLBACK_SRC: OutpaintSize = { w: 1920, h: 1080 }

/** 预设画幅列表（与生成节点 MediaSettingsPopover 风格保持一致，增补常用摄影比例与「原图」） */
export const OUTPAINT_RATIOS: OutpaintRatioPreset[] = [
  { id: 'original', label: '原图', w: 16, h: 9, defaultW: 1920, defaultH: 1080 },
  { id: '1:1', label: '1:1', w: 1, h: 1, defaultW: 2048, defaultH: 2048 },
  { id: '16:9', label: '16:9', w: 16, h: 9, defaultW: 2848, defaultH: 1600 },
  { id: '9:16', label: '9:16', w: 9, h: 16, defaultW: 1600, defaultH: 2848 },
  { id: '4:3', label: '4:3', w: 4, h: 3, defaultW: 2304, defaultH: 1728 },
  { id: '3:4', label: '3:4', w: 3, h: 4, defaultW: 1728, defaultH: 2304 },
  { id: '3:2', label: '3:2', w: 3, h: 2, defaultW: 2496, defaultH: 1664 },
  { id: '2:3', label: '2:3', w: 2, h: 3, defaultW: 1664, defaultH: 2496 },
  { id: '21:9', label: '21:9', w: 21, h: 9, defaultW: 2688, defaultH: 1152 },
]

export function clampOutpaintPx(val: number): number {
  if (!Number.isFinite(val)) return 1024
  return Math.max(OUTPAINT_MIN_PX, Math.min(OUTPAINT_MAX_PX, Math.round(val)))
}

export function round4(n: number): number {
  return Math.round(n * 10000) / 10000
}

/** 获取源图安全尺寸（未接图或图片尚未加载完时回落至 1920×1080） */
export function resolveSourceSize(srcSize?: OutpaintSize | null): OutpaintSize {
  if (srcSize && srcSize.w > 0 && srcSize.h > 0) {
    return { w: Math.round(srcSize.w), h: Math.round(srcSize.h) }
  }
  return OUTPAINT_FALLBACK_SRC
}

/** 按指定宽高反查是否命中预设比例（允许 1.2% 容差，避免如 2848×1600 被误判为非 16:9） */
export function matchOutpaintRatioPreset(
  w: number,
  h: number,
  srcSize?: OutpaintSize | null,
): string {
  if (w <= 0 || h <= 0) return 'original'
  const aspect = w / h
  for (const preset of OUTPAINT_RATIOS) {
    if (preset.id === 'original') continue
    const pa = preset.w / preset.h
    if (Math.abs(aspect - pa) / pa <= 0.012) return preset.id
  }
  const src = resolveSourceSize(srcSize)
  const srcAspect = src.w / src.h
  if (Math.abs(aspect - srcAspect) / srcAspect <= 0.012) return 'original'
  return 'custom'
}

/** 计算给定预设对应的目标输出像素尺寸 */
export function getPresetOutputSize(
  ratioId: string,
  srcSize?: OutpaintSize | null,
): OutpaintSize {
  const src = resolveSourceSize(srcSize)
  if (ratioId === 'original') {
    return { w: clampOutpaintPx(src.w), h: clampOutpaintPx(src.h) }
  }
  const preset = OUTPAINT_RATIOS.find((p) => p.id === ratioId)
  if (preset) {
    return { w: preset.defaultW, h: preset.defaultH }
  }
  return { w: clampOutpaintPx(src.w), h: clampOutpaintPx(src.h) }
}

/**
 * 计算当前源图比例 + 目标比例下，扩图框允许的合法上下限（以原图参考系 w/h 表达）。
 * - 上限：单边最大 ~3.2x，总面积最大 ~4.5x（保证 16:9 ↔ 9:16 也能完整拉出纯扩图外接框，同时防止模型发散）。
 * - 下限：物理短边至少为原图短边的 45%，且单边至少 0.24 / 面积至少 0.22，避免缩成过小碎片。
 */
export function computeOutpaintBounds(srcAspect: number, targetAspect: number) {
  const safeSrc = Math.max(0.2, Math.min(5, srcAspect || 16 / 9))
  const safeTgt = Math.max(0.2, Math.min(5, targetAspect || safeSrc))
  // w / h = k
  const k = safeTgt / safeSrc

  const maxSide = 3.25
  const maxArea = 4.5
  let maxH = Math.min(maxSide, maxSide / k, Math.sqrt(maxArea / k))

  const srcShort = Math.min(safeSrc, 1)
  // 框体物理短边 = frameH * Math.min(safeTgt, 1)
  const minHByShort = (0.45 * srcShort) / Math.min(safeTgt, 1)
  const minHBySide = Math.max(0.24, 0.24 / k)
  const minHByArea = Math.sqrt(0.22 / k)
  let minH = Math.max(minHByShort, minHBySide, minHByArea)

  if (minH > maxH * 0.92) {
    maxH = Math.max(maxH, minH * 1.15)
    minH = maxH * 0.85
  }

  return {
    k,
    minW: round4(minH * k),
    minH: round4(minH),
    maxW: round4(maxH * k),
    maxH: round4(maxH),
  }
}

/**
 * 约束取景框的位置，防止拖离原图过远：
 * - 若该轴上框体 >= 原图（>= 1）：保证整张原图完整落在框内，可贴齐左/右（或上/下）实现单侧扩图；
 * - 若该轴上框体 < 原图（< 1）：允许在原图内自由平移并适度探出单侧边缘，但至少保留 55% 框体与原图重叠。
 */
export function clampOutpaintPosition(frame: OutpaintFrame): OutpaintFrame {
  const clampAxis = (pos: number, size: number) => {
    if (size >= 1) {
      return Math.max(1 - size, Math.min(0, pos))
    }
    const minPos = -size * 0.45
    const maxPos = 1 - size * 0.55
    return Math.max(minPos, Math.min(maxPos, pos))
  }
  return {
    x: round4(clampAxis(frame.x, frame.w)),
    y: round4(clampAxis(frame.y, frame.h)),
    w: round4(frame.w),
    h: round4(frame.h),
  }
}

/**
 * 根据源图比例和目标比例，计算默认居中取景框（方案 2A：允许边扩边裁）：
 * - 与原图同比例：默认居中 1.25× 延展，四周立即可见透明棋盘格；
 * - 比例接近（差异 <= 1.45×，如 16:9 → 21:9 / 4:3）：完整包裹原图并轻微留边，避免无意义裁切；
 * - 跨方向大幅变比（如 16:9 → 9:16，参考图 2）：呈现均衡的“上下延展 + 左右取景”居中构图。
 */
export function computeDefaultOutpaintFrame(
  srcAspect: number,
  targetAspect: number,
): OutpaintFrame {
  const { k, minH, maxH } = computeOutpaintBounds(srcAspect, targetAspect)
  const ratioDiff = Math.max(k, 1 / k)
  let h: number
  if (ratioDiff <= 1.03) {
    // 同比例默认 1.25× 四周扩图
    h = 1.25
  } else if (ratioDiff <= 1.48) {
    // 温和比例变化：包住原图并在扩图方向给出舒展余量
    h = k > 1 ? 1.04 : 1.04 / k
  } else if (k < 1) {
    // 横图转竖图（如图 2）：上下各探出约 14% 棋盘格，左右居中框选主体
    h = Math.min(1.32, Math.max(1.24, 1 / Math.pow(k, 0.25)))
  } else {
    // 竖图转横图：左右各探出约 14% 棋盘格，上下居中框选主体
    const w = Math.min(1.32, Math.max(1.24, Math.pow(k, 0.25)))
    h = w / k
  }
  h = Math.max(minH, Math.min(maxH, h))
  const w = h * k
  return clampOutpaintPosition({
    x: (1 - w) / 2,
    y: (1 - h) / 2,
    w,
    h,
  })
}

/** 校正任意已有框体，使其严格满足目标比例与上下限，尽量保持原中心与面积感 */
export function retargetOutpaintFrame(
  frame: OutpaintFrame | null | undefined,
  srcAspect: number,
  targetAspect: number,
): OutpaintFrame {
  if (!frame || !Number.isFinite(frame.w) || !Number.isFinite(frame.h) || frame.w <= 0 || frame.h <= 0) {
    return computeDefaultOutpaintFrame(srcAspect, targetAspect)
  }
  const { k, minH, maxH } = computeOutpaintBounds(srcAspect, targetAspect)
  const cx = frame.x + frame.w / 2
  const cy = frame.y + frame.h / 2
  const curArea = Math.max(0.25, frame.w * frame.h)
  const h = Math.max(minH, Math.min(maxH, Math.sqrt(curArea / k)))
  const w = h * k
  return clampOutpaintPosition({
    x: cx - w / 2,
    y: cy - h / 2,
    w,
    h,
  })
}

/** 严格锁定目标比例执行 8 向手柄缩放（对角/对边锚定不动） */
export function resizeOutpaintFrame(
  start: OutpaintFrame,
  handle: OutpaintHandle,
  dxSrc: number,
  dySrc: number,
  srcAspect: number,
  targetAspect: number,
): OutpaintFrame {
  const { k, minH, maxH } = computeOutpaintBounds(srcAspect, targetAspect)
  const cx = start.x + start.w / 2
  const cy = start.y + start.h / 2

  let nextH = start.h
  if (handle === 'n') {
    nextH = start.h - dySrc
  } else if (handle === 's') {
    nextH = start.h + dySrc
  } else if (handle === 'e') {
    nextH = (start.w + dxSrc) / k
  } else if (handle === 'w') {
    nextH = (start.w - dxSrc) / k
  } else {
    // 四角手柄：将水平/垂直拖拽量统一折算到 h 增量，取绝对值更大（更跟手）的轴
    const dhFromX = (handle.includes('e') ? dxSrc : -dxSrc) / k
    const dhFromY = handle.includes('s') ? dySrc : -dySrc
    const deltaH = Math.abs(dhFromX) >= Math.abs(dhFromY) ? dhFromX : dhFromY
    nextH = start.h + deltaH
  }

  nextH = Math.max(minH, Math.min(maxH, nextH))
  const nextW = nextH * k

  let nx = start.x
  let ny = start.y

  if (handle === 'nw') {
    nx = start.x + start.w - nextW
    ny = start.y + start.h - nextH
  } else if (handle === 'ne') {
    nx = start.x
    ny = start.y + start.h - nextH
  } else if (handle === 'se') {
    nx = start.x
    ny = start.y
  } else if (handle === 'sw') {
    nx = start.x + start.w - nextW
    ny = start.y
  } else if (handle === 'n') {
    nx = cx - nextW / 2
    ny = start.y + start.h - nextH
  } else if (handle === 's') {
    nx = cx - nextW / 2
    ny = start.y
  } else if (handle === 'e') {
    nx = start.x
    ny = cy - nextH / 2
  } else if (handle === 'w') {
    nx = start.x + start.w - nextW
    ny = cy - nextH / 2
  }

  return clampOutpaintPosition({ x: nx, y: ny, w: nextW, h: nextH })
}

/** 拖动取景框平移，并在贴近居中或原图边缘时轻吸附，返回实时对齐参考线位置 */
export function panOutpaintFrame(
  start: OutpaintFrame,
  dxSrc: number,
  dySrc: number,
  snapTol = 0.028,
): { frame: OutpaintFrame; snapX: number | null; snapY: number | null } {
  const clamped = clampOutpaintPosition({
    ...start,
    x: start.x + dxSrc,
    y: start.y + dySrc,
  })
  let x = clamped.x
  let y = clamped.y
  let snapX: number | null = null
  let snapY: number | null = null

  const centerX = (1 - clamped.w) / 2
  const centerY = (1 - clamped.h) / 2

  if (Math.abs(x - centerX) <= snapTol) {
    x = centerX
    snapX = 0.5
  } else if (Math.abs(x) <= snapTol) {
    x = 0
    snapX = 0
  } else if (Math.abs(x + clamped.w - 1) <= snapTol) {
    x = 1 - clamped.w
    snapX = 1
  }

  if (Math.abs(y - centerY) <= snapTol) {
    y = centerY
    snapY = 0.5
  } else if (Math.abs(y) <= snapTol) {
    y = 0
    snapY = 0
  } else if (Math.abs(y + clamped.h - 1) <= snapTol) {
    y = 1 - clamped.h
    snapY = 1
  }

  return {
    frame: clampOutpaintPosition({ ...clamped, x, y }),
    snapX,
    snapY,
  }
}

export function parseOutpaintFrame(raw: unknown): OutpaintFrame | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Partial<OutpaintFrame>
  if (
    typeof o.x === 'number' &&
    typeof o.y === 'number' &&
    typeof o.w === 'number' &&
    typeof o.h === 'number' &&
    Number.isFinite(o.x) &&
    Number.isFinite(o.y) &&
    Number.isFinite(o.w) &&
    Number.isFinite(o.h) &&
    o.w > 0 &&
    o.h > 0
  ) {
    return { x: o.x, y: o.y, w: o.w, h: o.h }
  }
  return null
}

/** 计算结构化扩展边距（供后端真实扩图 API 消费）及状态摘要 */
export function analyzeOutpaintFrame(frame: OutpaintFrame) {
  const eps = 0.004
  const left = Math.max(0, -frame.x)
  const top = Math.max(0, -frame.y)
  const right = Math.max(0, frame.x + frame.w - 1)
  const bottom = Math.max(0, frame.y + frame.h - 1)
  const hasExpansion = left > eps || top > eps || right > eps || bottom > eps
  const hasCrop = frame.x > eps || frame.y > eps || frame.x + frame.w < 1 - eps || frame.y + frame.h < 1 - eps

  // 计算帧内属于“扩展区域”的面积占比
  const ovL = Math.max(0, frame.x)
  const ovT = Math.max(0, frame.y)
  const ovR = Math.min(1, frame.x + frame.w)
  const ovB = Math.min(1, frame.y + frame.h)
  const ovArea = Math.max(0, ovR - ovL) * Math.max(0, ovB - ovT)
  const frameArea = Math.max(0.0001, frame.w * frame.h)
  const expandAreaPct = Math.round(Math.max(0, 1 - ovArea / frameArea) * 100)
  const scaleFactor = Number(Math.sqrt(frameArea).toFixed(2))

  return {
    expand: {
      left: round4(left),
      right: round4(right),
      top: round4(top),
      bottom: round4(bottom),
    },
    hasExpansion,
    hasCrop,
    expandAreaPct,
    scaleFactor,
  }
}

export interface ResolvedOutpaintState {
  src: OutpaintSize
  srcAspect: number
  ratioId: string
  width: number
  height: number
  targetAspect: number
  frame: OutpaintFrame
  analysis: ReturnType<typeof analyzeOutpaintFrame>
  isDefault: boolean
}

/** 从 node.params.extra 解析出完整且自洽的智能扩图状态 */
export function resolveOutpaintState(
  extra: Record<string, unknown>,
  srcSize?: OutpaintSize | null,
): ResolvedOutpaintState {
  const src = resolveSourceSize(srcSize)
  const srcAspect = src.w / src.h

  const rawRatio = typeof extra.outpaintRatio === 'string' ? extra.outpaintRatio : 'original'
  const rawW = typeof extra.outpaintWidth === 'number' && Number.isFinite(extra.outpaintWidth) ? extra.outpaintWidth : 0
  const rawH = typeof extra.outpaintHeight === 'number' && Number.isFinite(extra.outpaintHeight) ? extra.outpaintHeight : 0

  let width: number
  let height: number
  if (rawW >= OUTPAINT_MIN_PX && rawH >= OUTPAINT_MIN_PX) {
    width = clampOutpaintPx(rawW)
    height = clampOutpaintPx(rawH)
  } else {
    const presetSz = getPresetOutputSize(rawRatio, src)
    width = presetSz.w
    height = presetSz.h
  }

  const targetAspect = width / height
  const ratioId = rawRatio === 'custom' ? matchOutpaintRatioPreset(width, height, src) : rawRatio
  const savedFrame = parseOutpaintFrame(extra.outpaintFrame)
  const defaultFrame = computeDefaultOutpaintFrame(srcAspect, targetAspect)

  // 若已有保存框体且比例匹配（容差 1.5%），保留用户构图；否则按目标比例重新规范化
  let frame: OutpaintFrame
  if (savedFrame) {
    const curPhysicalAspect = (savedFrame.w / savedFrame.h) * srcAspect
    if (Math.abs(curPhysicalAspect - targetAspect) / targetAspect <= 0.015) {
      const { minH, maxH, k } = computeOutpaintBounds(srcAspect, targetAspect)
      const h = Math.max(minH, Math.min(maxH, savedFrame.h))
      frame = clampOutpaintPosition({ x: savedFrame.x, y: savedFrame.y, w: h * k, h })
    } else {
      frame = retargetOutpaintFrame(savedFrame, srcAspect, targetAspect)
    }
  } else {
    frame = defaultFrame
  }

  const origDefault = computeDefaultOutpaintFrame(srcAspect, srcAspect)
  const isDefault =
    ratioId === 'original' &&
    Math.abs(frame.x - origDefault.x) < 0.01 &&
    Math.abs(frame.y - origDefault.y) < 0.01 &&
    Math.abs(frame.w - origDefault.w) < 0.01 &&
    Math.abs(frame.h - origDefault.h) < 0.01

  return {
    src,
    srcAspect,
    ratioId,
    width,
    height,
    targetAspect,
    frame,
    analysis: analyzeOutpaintFrame(frame),
    isDefault,
  }
}

export interface StageRectPx {
  x: number
  y: number
  w: number
  h: number
}

export interface OutpaintStageMetrics {
  /** 源图在舞台内的像素矩形 */
  imgRect: StageRectPx
  /** 扩图框在舞台内的像素矩形 */
  frameRect: StageRectPx
  /** 原图宽度在舞台上的像素值（用于将鼠标位移 dx 换算回原图归一化坐标） */
  srcPxW: number
  /** 原图高度在舞台上的像素值 */
  srcPxH: number
}

/**
 * 视口内独立微缩舞台（方案 1A）布局换算：
 * 将「源图 + 扩图框」的并集整体居中并自适应缩放到视口内，预留四周拖拽呼吸边距。
 */
export function computeOutpaintStageMetrics(
  frame: OutpaintFrame,
  srcAspect: number,
  stageW: number,
  stageH: number,
): OutpaintStageMetrics {
  const safeW = Math.max(120, stageW)
  const safeH = Math.max(100, stageH)
  const safeAspect = Math.max(0.2, Math.min(5, srcAspect || 16 / 9))

  // 物理坐标系（高度以源图高度 = 1 基准，宽度以 srcAspect 基准）
  const uMinX = Math.min(0, frame.x) * safeAspect
  const uMaxX = Math.max(1, frame.x + frame.w) * safeAspect
  const uMinY = Math.min(0, frame.y)
  const uMaxY = Math.max(1, frame.y + frame.h)
  const uW = Math.max(0.01, uMaxX - uMinX)
  const uH = Math.max(0.01, uMaxY - uMinY)

  // 紧凑呼吸边距：仅预留足够容纳 8 向手柄与阴影的窄留白，让原图与扩图框尽可能饱满呈现
  const padX = Math.max(12, Math.round(safeW * 0.042))
  const padY = Math.max(11, Math.round(safeH * 0.055))

  const availW = Math.max(40, safeW - padX * 2)
  const availH = Math.max(40, safeH - padY * 2)
  const unitPx = Math.min(availW / uW, availH / uH)

  const contentW = uW * unitPx
  const contentH = uH * unitPx
  const offsetX = (safeW - contentW) / 2 - uMinX * unitPx
  const offsetY = (safeH - contentH) / 2 - uMinY * unitPx

  const srcPxW = safeAspect * unitPx
  const srcPxH = unitPx

  return {
    imgRect: {
      x: offsetX,
      y: offsetY,
      w: srcPxW,
      h: srcPxH,
    },
    frameRect: {
      x: offsetX + frame.x * srcPxW,
      y: offsetY + frame.y * srcPxH,
      w: frame.w * srcPxW,
      h: frame.h * srcPxH,
    },
    srcPxW,
    srcPxH,
  }
}
