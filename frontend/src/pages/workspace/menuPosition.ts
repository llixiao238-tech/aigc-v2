/**
 * 获取 body 当前的 CSS zoom 缩放系数（例如 index.css 中的 body { zoom: 1.2 }）。
 * 在 Chromium 中：
 * - getBoundingClientRect() / clientX / clientY / window.innerWidth 返回真实视口 CSS 像素；
 * - 位于 body 内部的 position: fixed 元素的 left / top 会再乘以 body 的 zoom 系数。
 * 因此将视口坐标换算为 body 内 fixed 定位坐标时，必须除以该缩放系数。
 */
export function getBodyZoom(): number {
  if (typeof window === 'undefined' || !document.body) return 1
  const raw = window.getComputedStyle(document.body).zoom
  const z = Number.parseFloat(raw || '1')
  return Number.isFinite(z) && z > 0 ? z : 1
}

/** 将视口像素坐标换算为 body 内部 position: fixed 坐标系 */
export function toFixedCoord(viewportPx: number): number {
  return viewportPx / getBodyZoom()
}

/** 获取 body 内部 position: fixed 坐标系下的等效视口尺寸 */
export function getFixedViewport(): { width: number; height: number } {
  const z = getBodyZoom()
  return {
    width: window.innerWidth / z,
    height: window.innerHeight / z,
  }
}

/**
 * 基于真实视口锚点计算不溢出视口的 fixed 菜单位置（已自动兼容 body zoom）。
 */
export function clampFixedMenuPos(opts: {
  anchorX: number
  anchorY: number
  menuWidth: number
  menuHeight: number
  alignRight?: boolean
  openUpIfOverflow?: boolean
  anchorTopY?: number
  gap?: number
  margin?: number
}): { left: number; top: number; flipSubLeft: boolean } {
  const z = getBodyZoom()
  const margin = opts.margin ?? 10
  const gap = opts.gap ?? 6
  const vw = window.innerWidth / z
  const vh = window.innerHeight / z
  const x = opts.anchorX / z
  const y = opts.anchorY / z

  const rawLeft = opts.alignRight ? x - opts.menuWidth : x
  const left = Math.max(margin, Math.min(rawLeft, vw - opts.menuWidth - margin))

  let top: number
  if (opts.openUpIfOverflow && y + opts.menuHeight > vh - margin && opts.anchorTopY != null) {
    top = Math.max(margin, opts.anchorTopY / z - opts.menuHeight - gap)
  } else {
    top = Math.max(margin, Math.min(y, vh - opts.menuHeight - margin))
  }

  const flipSubLeft = left + opts.menuWidth + 196 > vw
  return { left, top, flipSubLeft }
}
