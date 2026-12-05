import React from 'react'
import { motion, type Variants, type HTMLMotionProps } from 'motion/react'
import { prefersReducedMotion } from './config'

interface StaggerListProps extends Omit<HTMLMotionProps<'div'>, 'initial' | 'animate' | 'variants'> {
  /** Delay in seconds before stagger begins (default: 0) */
  delay?: number
  /** Time between each child's animation in seconds (default: 0.04) */
  stagger?: number
  /** Only animate when in viewport (default: true) */
  once?: boolean
}

const container: Variants = {
  hidden: {},
  visible: {
    transition: {
      staggerChildren: 0.04,
      delayChildren: 0.1,
    },
  },
}

const item: Variants = {
  hidden: { opacity: 0, scale: 0.92, y: 12 },
  visible: {
    opacity: 1,
    scale: 1,
    y: 0,
    transition: {
      type: 'spring',
      stiffness: 400,
      damping: 25,
      mass: 0.8,
    },
  },
}

export function StaggerContainer({ delay = 0, stagger = 0.04, once = true, children, style, ...rest }: StaggerListProps) {
  const v: Variants = prefersReducedMotion()
    ? { hidden: {}, visible: {} }
    : {
        hidden: {},
        visible: {
          transition: { staggerChildren: stagger, delayChildren: delay },
        },
      }

  return (
    <motion.div
      variants={v}
      initial="hidden"
      whileInView={!once ? 'visible' : undefined}
      animate={once ? 'visible' : undefined}
      viewport={{ once: true, margin: '-40px' }}
      style={style}
      {...rest}
    >
      {children}
    </motion.div>
  )
}

export const StaggerItem = React.forwardRef<HTMLDivElement, Omit<HTMLMotionProps<'div'>, 'initial' | 'animate' | 'variants'>>(
  ({ children, style, ...rest }, ref) => {
    const isReduced = prefersReducedMotion()

    return (
      <motion.div
        ref={ref}
        variants={item}
        initial="hidden"
        animate="visible"
        exit={{ opacity: 0, scale: 0.9 }}
        transition={isReduced ? { duration: 0 } : undefined}
        layout
        style={style}
        {...rest}
      >
        {children}
      </motion.div>
    )
  }
)
StaggerItem.displayName = 'StaggerItem'
