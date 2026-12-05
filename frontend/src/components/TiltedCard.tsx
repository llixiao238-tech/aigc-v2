import { useRef, useState, type ReactNode } from 'react'
import { motion, useMotionValue, useSpring } from 'motion/react'
import './TiltedCard.css'

const springValues = {
  damping: 18,
  stiffness: 220,
  mass: 1.2,
}

interface TiltedCardProps {
  children: ReactNode
  rotateAmplitude?: number
  scaleOnHover?: number
  containerWidth?: string
  containerHeight?: string
}

/**
 * TiltedCard — 参考 React Bits TiltedCard，适配项目卡片。
 * 鼠标移动时卡片随光标 3D 倾斜 + 缩放，离开复位。
 */
export default function TiltedCard({
  children,
  rotateAmplitude = 10,
  scaleOnHover = 1.03,
  containerWidth = '100%',
  containerHeight = '100%',
}: TiltedCardProps) {
  const ref = useRef<HTMLDivElement>(null)
  const rotateX = useSpring(useMotionValue(0), springValues)
  const rotateY = useSpring(useMotionValue(0), springValues)
  const scale = useSpring(1, springValues)
  const [lastY, setLastY] = useState(0)

  function handleMouse(e: React.MouseEvent<HTMLDivElement>) {
    if (!ref.current) return
    const rect = ref.current.getBoundingClientRect()
    const offsetX = e.clientX - rect.left - rect.width / 2
    const offsetY = e.clientY - rect.top - rect.height / 2

    const rotationX = (offsetY / (rect.height / 2)) * -rotateAmplitude
    const rotationY = (offsetX / (rect.width / 2)) * rotateAmplitude

    rotateX.set(rotationX)
    rotateY.set(rotationY)
    setLastY(offsetY)
  }

  function handleMouseEnter() {
    scale.set(scaleOnHover)
  }

  function handleMouseLeave() {
    scale.set(1)
    rotateX.set(0)
    rotateY.set(0)
  }

  return (
    <div
      ref={ref}
      className="tilted-card-figure"
      style={{ width: containerWidth, height: containerHeight }}
      onMouseMove={handleMouse}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      <motion.div
        className="tilted-card-inner"
        style={{
          rotateX,
          rotateY,
          scale,
          width: '100%',
          height: '100%',
        }}
      >
        {children}
      </motion.div>
    </div>
  )
}
