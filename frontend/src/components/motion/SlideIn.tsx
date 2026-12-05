import { motion, type Variants, type HTMLMotionProps } from 'motion/react'
import { slideInLeft, slideInRight, slideUp, prefersReducedMotion } from './config'

type Direction = 'left' | 'right' | 'up' | 'down'

interface SlideInProps extends Omit<HTMLMotionProps<'div'>, 'initial' | 'animate' | 'exit' | 'variants'> {
  direction?: Direction
  delay?: number
  duration?: number
  once?: boolean
}

const directionVariants: Record<Direction, Variants> = {
  left: { hidden: { ...slideInLeft.hidden }, visible: { ...slideInLeft.visible } },
  right: { hidden: { ...slideInRight.hidden }, visible: { ...slideInRight.visible } },
  up: { hidden: { ...slideUp.hidden }, visible: { ...slideUp.visible } },
  down: { hidden: { opacity: 0, y: -20 }, visible: { opacity: 1, y: 0 } },
}

export default function SlideIn({ direction = 'up', delay = 0, duration, once = false, children, style, ...rest }: SlideInProps) {
  const t = prefersReducedMotion() ? 0 : (duration ?? 0.4)
  const v = directionVariants[direction]

  return (
    <motion.div
      variants={v}
      initial="hidden"
      whileInView={!once ? 'visible' : undefined}
      animate={once ? 'visible' : undefined}
      exit="hidden"
      viewport={{ once: true, margin: '-40px' }}
      transition={{ duration: t, ease: [0.22, 1, 0.36, 1], delay }}
      style={style}
      {...rest}
    >
      {children}
    </motion.div>
  )
}
