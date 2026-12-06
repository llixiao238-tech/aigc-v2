import { useRef, useState } from 'react';
import { motion, useMotionValue, useSpring } from 'motion/react';

export interface SpecularCard3DProps {
  children: React.ReactNode;
  maxTilt?: number;
  glareOpacity?: number;
  className?: string;
  style?: React.CSSProperties;
}

const TILT_SPRING = { stiffness: 280, damping: 26, mass: 0.7 };

/**
 * 双轴 3D 全息透视倾角 + 反向物理镜面高光追踪卡片
 */
export function SpecularCard3D({
  children,
  maxTilt = 11,
  glareOpacity = 0.24,
  className,
  style
}: SpecularCard3DProps) {
  const ref = useRef<HTMLDivElement>(null);
  const rx = useMotionValue(0);
  const ry = useMotionValue(0);
  const srx = useSpring(rx, TILT_SPRING);
  const sry = useSpring(ry, TILT_SPRING);
  const [glare, setGlare] = useState({ x: 50, y: 50, active: false });

  const onMove = (e: React.PointerEvent) => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const nx = (e.clientX - r.left) / r.width - 0.5;
    const ny = (e.clientY - r.top) / r.height - 0.5;
    rx.set(-ny * maxTilt * 2);
    ry.set(nx * maxTilt * 2);
    setGlare({ x: (nx + 0.5) * 100, y: (ny + 0.5) * 100, active: true });
  };

  const onLeave = () => {
    rx.set(0);
    ry.set(0);
    setGlare((g) => ({ ...g, active: false }));
  };

  return (
    <div style={{ perspective: 960 }}>
      <motion.div
        ref={ref}
        onPointerMove={onMove}
        onPointerLeave={onLeave}
        className={className}
        style={{
          position: 'relative',
          transformStyle: 'preserve-3d',
          rotateX: srx,
          rotateY: sry,
          overflow: 'hidden',
          ...style
        }}
      >
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            opacity: glare.active ? 1 : 0,
            transition: 'opacity 180ms ease',
            mixBlendMode: 'soft-light',
            background: `radial-gradient(260px circle at ${glare.x}% ${glare.y}%, rgba(255,255,255,${glareOpacity}), transparent 65%)`
          }}
        />
        {children}
      </motion.div>
    </div>
  );
}
