export function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

const reducedTween = { type: 'tween' as const, duration: 0 }

export const springConfig = prefersReducedMotion()
  ? reducedTween
  : ({ type: 'spring' as const, damping: 25, stiffness: 300, mass: 1 })

export const springGentle = prefersReducedMotion()
  ? reducedTween
  : ({ type: 'spring' as const, damping: 25, stiffness: 200, mass: 1.2 })

export const springBouncy = prefersReducedMotion()
  ? reducedTween
  : ({ type: 'spring' as const, damping: 18, stiffness: 350, mass: 0.8 })

/** Snappy — 干脆利落，适合按钮 hover/tap、小型 UI 反馈 */
export const springSnappy = prefersReducedMotion()
  ? reducedTween
  : ({ type: 'spring' as const, damping: 30, stiffness: 500, mass: 0.8 })

/** Stiff — 僵硬/快速回位，适合拖拽释放、开关切换 */
export const springStiff = prefersReducedMotion()
  ? reducedTween
  : ({ type: 'spring' as const, damping: 40, stiffness: 800, mass: 0.5 })

/** Heavy — 沉重，适合大块内容移动、全屏过渡 */
export const springHeavy = prefersReducedMotion()
  ? reducedTween
  : ({ type: 'spring' as const, damping: 20, stiffness: 100, mass: 2 })

/** Smooth — 丝滑，适合 layout 动画、面板过渡 */
export const springSmooth = prefersReducedMotion()
  ? reducedTween
  : ({ type: 'spring' as const, damping: 30, stiffness: 200, mass: 1 })

export const easeOut = [0.22, 1, 0.36, 1] as const

export const duration = {
  instant: 0.12,
  fast: 0.2,
  normal: 0.32,
  slow: 0.5,
} as const

export const fadeIn = {
  hidden: { opacity: 0, y: 8 },
  visible: { opacity: 1, y: 0 },
}

export const slideUp = {
  hidden: { opacity: 0, y: 20 },
  visible: { opacity: 1, y: 0 },
}

export const scaleIn = {
  hidden: { opacity: 0, scale: 0.92 },
  visible: { opacity: 1, scale: 1 },
}

export const slideInLeft = {
  hidden: { opacity: 0, x: -16 },
  visible: { opacity: 1, x: 0 },
}

export const slideInRight = {
  hidden: { opacity: 0, x: 16 },
  visible: { opacity: 1, x: 0 },
}

export const staggerContainer = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.04, delayChildren: 0.1 } },
}

export const staggerItem = {
  hidden: { opacity: 0, y: 10 },
  visible: { opacity: 1, y: 0 },
}
