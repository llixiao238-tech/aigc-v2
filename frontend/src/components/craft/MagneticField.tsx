import { useRef } from 'react';
import { motion, useMotionValue, useSpring } from 'motion/react';

export interface MagneticFieldProps {
  children: React.ReactNode;
  strength?: number;
  innerStrength?: number;
  className?: string;
  style?: React.CSSProperties;
  onClick?: () => void;
  as?: 'button' | 'div';
}

const SPRING = { stiffness: 320, damping: 22, mass: 0.6 };

/**
 * 真双层向量磁吸容器（外层 + 内层双速视差，Motion v12 物理弹簧零重渲染）
 */
export function MagneticField({
  children,
  strength = 0.28,
  innerStrength = 0.16,
  className,
  style,
  onClick,
  as = 'div'
}: MagneticFieldProps) {
  const ref = useRef<HTMLDivElement>(null);
  const ox = useMotionValue(0);
  const oy = useMotionValue(0);
  const ix = useMotionValue(0);
  const iy = useMotionValue(0);

  const sx = useSpring(ox, SPRING);
  const sy = useSpring(oy, SPRING);
  const six = useSpring(ix, SPRING);
  const siy = useSpring(iy, SPRING);

  const handleMove = (e: React.PointerEvent) => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const dx = e.clientX - (r.left + r.width / 2);
    const dy = e.clientY - (r.top + r.height / 2);
    ox.set(dx * strength);
    oy.set(dy * strength);
    ix.set(dx * innerStrength);
    iy.set(dy * innerStrength);
  };

  const handleLeave = () => {
    ox.set(0);
    oy.set(0);
    ix.set(0);
    iy.set(0);
  };

  const Comp = as === 'button' ? motion.button : motion.div;

  return (
    <Comp
      ref={ref as never}
      type={as === 'button' ? 'button' : undefined}
      onClick={onClick}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      className={className}
      style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', x: sx, y: sy, ...style }}
    >
      <motion.span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, x: six, y: siy }}>
        {children}
      </motion.span>
    </Comp>
  );
}
