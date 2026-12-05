import { motion, type Variants, type HTMLMotionProps } from 'motion/react'
import { fadeIn, prefersReducedMotion } from './config'

interface FadeInProps extends Omit<HTMLMotionProps<'div'>, 'initial' | 'animate' | 'exit' | 'variants'> {
  /** Delay in seconds before animation starts (default: 0) */
  delay?: number
  /** Duration in seconds (default: config duration) */
  duration?: number
  /** Only animate when element enters viewport (default: false) */
  once?: boolean
}

const variants: Variants = {
  hidden: { ...fadeIn.hidden },
  visible: { ...fadeIn.visible },
}

export default function FadeIn({ delay = 0, duration, once = false, children, style, ...rest }: FadeInProps) {
  const t = prefersReducedMotion() ? 0 : (duration ?? 0.4)

  return (
    <motion.div
      variants={variants}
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
