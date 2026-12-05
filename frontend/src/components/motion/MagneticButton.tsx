import { useRef } from 'react'
import { motion, useMotionValue, useSpring, type HTMLMotionProps } from 'motion/react'
import { springSnappy } from './config'

interface MagneticButtonProps extends HTMLMotionProps<'button'> {
  /** Max travel in px toward the cursor (default: 3) */
  strength?: number
}

/** Button that gently gravitates toward the cursor and compresses on press. */
export function MagneticButton({ strength = 3, children, style, onMouseMove, onMouseLeave, ...rest }: MagneticButtonProps) {
  const ref = useRef<HTMLButtonElement>(null)
  const mx = useMotionValue(0)
  const my = useMotionValue(0)
  const x = useSpring(mx, { stiffness: 260, damping: 18, mass: 0.6 })
  const y = useSpring(my, { stiffness: 260, damping: 18, mass: 0.6 })

  return (
    <motion.button
      ref={ref}
      style={{ x, y, ...style }}
      whileTap={{ scale: 0.97 }}
      transition={springSnappy}
      onMouseMove={(e) => {
        const r = ref.current?.getBoundingClientRect()
        if (r) {
          mx.set(((e.clientX - r.left) / r.width - 0.5) * strength * 2)
          my.set(((e.clientY - r.top) / r.height - 0.5) * strength * 2)
        }
        onMouseMove?.(e)
      }}
      onMouseLeave={(e) => {
        mx.set(0)
        my.set(0)
        onMouseLeave?.(e)
      }}
      {...rest}
    >
      {children}
    </motion.button>
  )
}
