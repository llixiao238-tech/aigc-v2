/**
 * 画面裁切（image.process:crop）核心几何换算与本地 Canvas 裁切执行模块。
 *
 * 坐标系约定：
 * - CropRect { x, y, w, h } 均定义在「旋转与翻转之后」的有效图像归一化空间 [0, 1] × [0, 1] 内。
 * - 变换顺序（预览 CSS 与 Canvas 导出严格 1:1 一致）：
 *   先绕中心顺时针旋转 cropRotate（0 / 90 / 180 / 270°），再按屏幕坐标执行水平/垂直镜像翻转。
 */

import type { OutpaintHandle, OutpaintSize, StageRectPx } from './outpaintMath'

export interface CropRect {
  x: number
  y: number
  w: number
  h: number
}

export interface CropRatioPreset {
  id: string
  label: string
  /** 可视化示意比例；free 表示自由比例 */
  w: number
  h: number
  aspect: number | null
}

export const CROP_RATIOS: CropRatioPreset[] = [
  { id: 'free', label: '自由', w: 4, h: 3, aspect: null },
  { id: '1:1', label: '1:1', w: 1, h: 1, aspect: 1 },
  { id: '16:9', label: '16:9', w: 16, h: 9, aspect: 16 / 9 },
  { id: '9:16', label: '9:16', w: 9, h: 16, aspect: 9 / 16 },
  { id: '4:3', label: '4:3', w: 4, h: 3, aspect: 4 / 3 },
  { id: '3:4', label: '3:4', w: 3, h: 4, aspect: 3 / 4 },
]

export const CROP_FALLBACK_SRC: OutpaintSize = { w: 1920, h: 1080 }
const MIN_CROP_NORM = 0.12

function round4(n: number): number {
  return Math.round(n * 10000) / 10000
}

/** 将任意角度归一化到 0 / 90 / 180 / 270 */
export function normalizeCropRotate(deg: unknown): 0 | 90 | 180 | 270 {
  const n = Number(deg)
  if (!Number.isFinite(n)) return 0
  const snapped = (Math.round(n / 90) * 90) % 360
  const norm = ((snapped % 360) + 360) % 360
  if (norm === 90 || norm === 180 || norm === 270) return norm
  return 0
}

/** 获取旋转后的有效图像像素尺寸（90° / 270° 时宽高互换） */
export function resolveEffectiveCropSize(
  srcSize: OutpaintSize | null | undefined,
  rotate: 0 | 90 | 180 | 270,
): OutpaintSize {
  const base =
    srcSize && srcSize.w > 0 && srcSize.h > 0
      ? { w: Math.round(srcSize.w), h: Math.round(srcSize.h) }
      : CROP_FALLBACK_SRC
  if (rotate === 90 || rotate === 270) {
    return { w: base.h, h: base.w }
  }
  return base
}

export function getCropRatioAspect(ratioId: string): number | null {
  return CROP_RATIOS.find((r) => r.id === ratioId)?.aspect ?? null
}

/** 计算给定比例在有效图像内的最大居中裁切框 */
export function computeDefaultCropRect(effAspect: number, ratioId: string): CropRect {
  const target = getCropRatioAspect(ratioId)
  if (!target) {
    return { x: 0, y: 0, w: 1, h: 1 }
  }
  const safeEff = Math.max(0.15, Math.min(6, effAspect || 16 / 9))
  // 归一化空间内：w / h = target / effAspect
  const k = target / safeEff
  let w: number
  let h: number
  if (k <= 1) {
    h = 1
    w = k
  } else {
    w = 1
    h = 1 / k
  }
  return {
    x: round4((1 - w) / 2),
    y: round4((1 - h) / 2),
    w: round4(w),
    h: round4(h),
  }
}

export function parseCropRect(raw: unknown): CropRect | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Partial<CropRect>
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

/** 约束裁切框严格位于 [0, 1] × [0, 1] 内部 */
export function clampCropRect(rect: CropRect): CropRect {
  const w = Math.max(MIN_CROP_NORM, Math.min(1, rect.w))
  const h = Math.max(MIN_CROP_NORM, Math.min(1, rect.h))
  const x = Math.max(0, Math.min(1 - w, rect.x))
  const y = Math.max(0, Math.min(1 - h, rect.y))
  return { x: round4(x), y: round4(y), w: round4(w), h: round4(h) }
}

/** 平移裁切框，严格限制在图像边界内 */
export function panCropRect(start: CropRect, dxNorm: number, dyNorm: number): CropRect {
  return {
    x: round4(Math.max(0, Math.min(1 - start.w, start.x + dxNorm))),
    y: round4(Math.max(0, Math.min(1 - start.h, start.y + dyNorm))),
    w: round4(start.w),
    h: round4(start.h),
  }
}

/** 8 向手柄拖拽调整裁切框（支持自由裁切与严格锁定目标比例，对角/对边锚定且绝不越出图像边缘） */
export function resizeCropRect(
  start: CropRect,
  handle: OutpaintHandle,
  dxNorm: number,
  dyNorm: number,
  effAspect: number,
  targetAspect: number | null,
): CropRect {
  // 1) 自由模式：各边独立伸缩
  if (!targetAspect) {
    let left = start.x
    let top = start.y
    let right = start.x + start.w
    let bottom = start.y + start.h

    if (handle.includes('w')) {
      left = Math.max(0, Math.min(right - MIN_CROP_NORM, start.x + dxNorm))
    }
    if (handle.includes('e')) {
      right = Math.min(1, Math.max(left + MIN_CROP_NORM, start.x + start.w + dxNorm))
    }
    if (handle.includes('n')) {
      top = Math.max(0, Math.min(bottom - MIN_CROP_NORM, start.y + dyNorm))
    }
    if (handle.includes('s')) {
      bottom = Math.min(1, Math.max(top + MIN_CROP_NORM, start.y + start.h + dyNorm))
    }
    return clampCropRect({ x: left, y: top, w: right - left, h: bottom - top })
  }

  // 2) 锁定比例模式：w = h * k，严格锚定对角 / 对边中点并受 [0, 1] 边界约束
  const safeEff = Math.max(0.15, Math.min(6, effAspect || 16 / 9))
  const k = targetAspect / safeEff
  const minH = Math.max(MIN_CROP_NORM, MIN_CROP_NORM / k)
  const cx = start.x + start.w / 2
  const cy = start.y + start.h / 2
  const right0 = start.x + start.w
  const bottom0 = start.y + start.h

  let rawH = start.h
  if (handle === 'n') {
    rawH = start.h - dyNorm
  } else if (handle === 's') {
    rawH = start.h + dyNorm
  } else if (handle === 'e') {
    rawH = (start.w + dxNorm) / k
  } else if (handle === 'w') {
    rawH = (start.w - dxNorm) / k
  } else {
    const dhFromX = (handle.includes('e') ? dxNorm : -dxNorm) / k
    const dhFromY = handle.includes('s') ? dyNorm : -dyNorm
    const deltaH = Math.abs(dhFromX) >= Math.abs(dhFromY) ? dhFromX : dhFromY
    rawH = start.h + deltaH
  }

  let maxH = 1
  if (handle === 'se') {
    maxH = Math.min(1 - start.y, (1 - start.x) / k)
  } else if (handle === 'nw') {
    maxH = Math.min(bottom0, right0 / k)
  } else if (handle === 'ne') {
    maxH = Math.min(bottom0, (1 - start.x) / k)
  } else if (handle === 'sw') {
    maxH = Math.min(1 - start.y, right0 / k)
  } else if (handle === 'n') {
    maxH = Math.min(bottom0, (2 * Math.min(cx, 1 - cx)) / k)
  } else if (handle === 's') {
    maxH = Math.min(1 - start.y, (2 * Math.min(cx, 1 - cx)) / k)
  } else if (handle === 'e') {
    maxH = Math.min(2 * Math.min(cy, 1 - cy), (1 - start.x) / k)
  } else if (handle === 'w') {
    maxH = Math.min(2 * Math.min(cy, 1 - cy), right0 / k)
  }

  const nextH = Math.max(Math.min(minH, maxH), Math.min(maxH, rawH))
  const nextW = nextH * k

  let nx = start.x
  let ny = start.y
  if (handle === 'nw') {
    nx = right0 - nextW
    ny = bottom0 - nextH
  } else if (handle === 'ne') {
    nx = start.x
    ny = bottom0 - nextH
  } else if (handle === 'se') {
    nx = start.x
    ny = start.y
  } else if (handle === 'sw') {
    nx = right0 - nextW
    ny = start.y
  } else if (handle === 'n') {
    nx = cx - nextW / 2
    ny = bottom0 - nextH
  } else if (handle === 's') {
    nx = cx - nextW / 2
    ny = start.y
  } else if (handle === 'e') {
    nx = start.x
    ny = cy - nextH / 2
  } else if (handle === 'w') {
    nx = right0 - nextW
    ny = cy - nextH / 2
  }

  return clampCropRect({ x: nx, y: ny, w: nextW, h: nextH })
}

export interface ResolvedCropState {
  ratioId: string
  rotate: 0 | 90 | 180 | 270
  flipH: boolean
  flipV: boolean
  effSize: OutpaintSize
  effAspect: number
  rect: CropRect
  outPx: OutpaintSize
  isDefault: boolean
}

export function resolveCropState(
  extra: Record<string, unknown>,
  srcSize?: OutpaintSize | null,
): ResolvedCropState {
  const ratioId = typeof extra.cropRatio === 'string' && CROP_RATIOS.some((r) => r.id === extra.cropRatio)
    ? extra.cropRatio
    : 'free'
  const rotate = normalizeCropRotate(extra.cropRotate)
  const flipH = Boolean(extra.cropFlipH)
  const flipV = Boolean(extra.cropFlipV)
  const effSize = resolveEffectiveCropSize(srcSize, rotate)
  const effAspect = effSize.w / effSize.h
  const targetAspect = getCropRatioAspect(ratioId)
  const saved = parseCropRect(extra.cropRect)

  let rect: CropRect
  if (saved) {
    const clamped = clampCropRect(saved)
    if (targetAspect) {
      const curPhysical = (clamped.w / clamped.h) * effAspect
      if (Math.abs(curPhysical - targetAspect) / targetAspect <= 0.02) {
        rect = clamped
      } else {
        rect = computeDefaultCropRect(effAspect, ratioId)
      }
    } else {
      rect = clamped
    }
  } else {
    rect = computeDefaultCropRect(effAspect, ratioId)
  }

  const outPx: OutpaintSize = {
    w: Math.max(1, Math.round(rect.w * effSize.w)),
    h: Math.max(1, Math.round(rect.h * effSize.h)),
  }

  const isDefault =
    ratioId === 'free' &&
    rotate === 0 &&
    !flipH &&
    !flipV &&
    rect.x <= 0.005 &&
    rect.y <= 0.005 &&
    rect.w >= 0.995 &&
    rect.h >= 0.995

  return {
    ratioId,
    rotate,
    flipH,
    flipV,
    effSize,
    effAspect,
    rect,
    outPx,
    isDefault,
  }
}

/** 计算有效图像在裁切舞台中的居中自适应像素矩形（窄留白，保证手柄不被裁剪） */
export function computeCropStageImageRect(
  effAspect: number,
  stageW: number,
  stageH: number,
): StageRectPx {
  const safeW = Math.max(120, stageW)
  const safeH = Math.max(100, stageH)
  const safeAspect = Math.max(0.15, Math.min(6, effAspect || 16 / 9))
  const padX = Math.max(12, Math.round(safeW * 0.035))
  const padY = Math.max(11, Math.round(safeH * 0.048))
  const availW = Math.max(40, safeW - padX * 2)
  const availH = Math.max(40, safeH - padY * 2)

  let w = availW
  let h = w / safeAspect
  if (h > availH) {
    h = availH
    w = h * safeAspect
  }
  return {
    x: (safeW - w) / 2,
    y: (safeH - h) / 2,
    w,
    h,
  }
}

/** 在浏览器本地 Canvas 中执行真实旋转 + 翻转 + 裁切，导出 PNG Blob */
export async function renderCroppedImageBlob(
  imageUrl: string,
  extra: Record<string, unknown>,
): Promise<{ blob: Blob; width: number; height: number }> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image()
    el.crossOrigin = 'anonymous'
    el.onload = () => resolve(el)
    el.onerror = () => reject(new Error('底图加载失败，无法执行本地裁切'))
    el.src = imageUrl
  })

  const natW = img.naturalWidth || img.width
  const natH = img.naturalHeight || img.height
  if (!natW || !natH) throw new Error('底图尺寸无效')

  const state = resolveCropState(extra, { w: natW, h: natH })

  // 1) 先在中间画布上完成旋转 + 屏幕空间镜像翻转
  const transCanvas = document.createElement('canvas')
  transCanvas.width = state.effSize.w
  transCanvas.height = state.effSize.h
  const tctx = transCanvas.getContext('2d')
  if (!tctx) throw new Error('浏览器不支持 Canvas 2D 渲染')

  tctx.save()
  tctx.translate(transCanvas.width / 2, transCanvas.height / 2)
  tctx.scale(state.flipH ? -1 : 1, state.flipV ? -1 : 1)
  tctx.rotate((state.rotate * Math.PI) / 180)
  tctx.drawImage(img, -natW / 2, -natH / 2, natW, natH)
  tctx.restore()

  // 2) 按裁切框精确裁出最终画布
  const sx = Math.max(0, Math.min(transCanvas.width - 1, Math.round(state.rect.x * transCanvas.width)))
  const sy = Math.max(0, Math.min(transCanvas.height - 1, Math.round(state.rect.y * transCanvas.height)))
  const sw = Math.max(1, Math.min(transCanvas.width - sx, Math.round(state.rect.w * transCanvas.width)))
  const sh = Math.max(1, Math.min(transCanvas.height - sy, Math.round(state.rect.h * transCanvas.height)))

  const outCanvas = document.createElement('canvas')
  outCanvas.width = sw
  outCanvas.height = sh
  const octx = outCanvas.getContext('2d')
  if (!octx) throw new Error('浏览器不支持 Canvas 2D 输出')
  octx.drawImage(transCanvas, sx, sy, sw, sh, 0, 0, sw, sh)

  const blob = await new Promise<Blob>((resolve, reject) => {
    outCanvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('裁切图片导出失败'))),
      'image/png',
    )
  })
  return { blob, width: sw, height: sh }
}
