import { motion, type HTMLMotionProps } from 'motion/react'
import { prefersReducedMotion } from './config'

interface AnimatedCardProps extends Omit<HTMLMotionProps<'div'>, 'initial' | 'whileHover' | 'whileTap'> {
  /** Scale factor on hover (default: 1.02) */
  hoverScale?: number
  /** Scale factor on press (default: 0.98) */
  pressScale?: number
  /** Enable 3D tilt effect (default: false) */
  tilt?: boolean
}

export default function AnimatedCard({
  hoverScale = 1.02,
  pressScale = 0.98,
  tilt = false,
  children,
  style,
  ...rest
}: AnimatedCardProps) {
  const noMotion = prefersReducedMotion()

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-20px' }}
      whileHover={noMotion ? undefined : { scale: hoverScale, y: -2 }}
      whileTap={noMotion ? undefined : { scale: pressScale }}
      transition={{
        duration: noMotion ? 0 : 0.3,
        ease: [0.22, 1, 0.36, 1],
      }}
      style={{
        willChange: noMotion ? 'auto' : 'transform',
        ...style,
      }}
      {...rest}
    >
      {children}
    </motion.div>
  )
}
