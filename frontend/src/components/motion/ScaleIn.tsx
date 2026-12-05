import { motion, type HTMLMotionProps } from 'motion/react'
import { scaleIn, prefersReducedMotion } from './config'

interface ScaleInProps extends Omit<HTMLMotionProps<'div'>, 'initial' | 'animate' | 'exit'> {
  delay?: number
  duration?: number
}

export default function ScaleIn({ delay = 0, duration, children, style, ...rest }: ScaleInProps) {
  const t = prefersReducedMotion() ? 0 : (duration ?? 0.35)

  return (
    <motion.div
      initial={scaleIn.hidden}
      animate={scaleIn.visible}
      exit={scaleIn.hidden}
      transition={{ duration: t, ease: [0.22, 1, 0.36, 1], delay }}
      style={style}
      {...rest}
    >
      {children}
    </motion.div>
  )
}
