import { useScroll, useTransform, useMotionTemplate, type MotionValue } from 'motion/react'
import type { RefObject } from 'react'

/**
 * iOS-style scroll edge fade driven by scroll position.
 * Returns a maskImage MotionValue to spread into a scroll container's style:
 * top fade appears once scrolled down, bottom fade disappears at the end.
 */
export function useScrollFade(
  ref: RefObject<HTMLElement | null>,
  size = 24
): MotionValue<string> {
  const { scrollY, scrollYProgress } = useScroll({ container: ref })
  const top = useTransform(scrollY, [0, size], [0, size], { clamp: true })
  const bottom = useTransform(scrollYProgress, [0.96, 1], [size, 0], { clamp: true })
  return useMotionTemplate`linear-gradient(to bottom, transparent 0px, #000 ${top}px, #000 calc(100% - ${bottom}px), transparent 100%)`
}
