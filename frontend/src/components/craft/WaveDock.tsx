import { useRef } from 'react';
import { motion, useMotionValue, useSpring, useTransform, type MotionValue } from 'motion/react';

export interface WaveDockItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  active?: boolean;
  onClick?: () => void;
}

export interface WaveDockProps {
  items: WaveDockItem[];
  baseSize?: number;
  maxScale?: number;
  radius?: number;
  className?: string;
  style?: React.CSSProperties;
}

function DockIcon({
  item,
  mouseX,
  baseSize,
  maxScale,
  radius
}: {
  item: WaveDockItem;
  mouseX: MotionValue<number>;
  baseSize: number;
  maxScale: number;
  radius: number;
}) {
  const ref = useRef<HTMLButtonElement>(null);

  const dist = useTransform(mouseX, (val) => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return Infinity;
    return val - (r.left + r.width / 2);
  });

  const rawScale = useTransform(dist, (d) => {
    const abs = Math.abs(d);
    if (abs >= radius) return 1;
    const inf = 1 - abs / radius;
    return 1 + (maxScale - 1) * Math.pow(Math.cos((1 - inf) * Math.PI * 0.5), 2);
  });

  const scale = useSpring(rawScale, { stiffness: 360, damping: 24, mass: 0.5 });
  const liftY = useTransform(scale, (s) => -(s - 1) * 16);

  return (
    <motion.button
      ref={ref}
      type="button"
      title={item.label}
      aria-label={item.label}
      onClick={item.onClick}
      className="craft-focus-ring"
      style={{
        width: baseSize,
        height: baseSize,
        scale,
        y: liftY,
        transformOrigin: 'bottom center',
        borderRadius: 10,
        border: item.active ? '1px solid var(--craft-accent)' : '1px solid var(--craft-border-2)',
        background: item.active ? 'var(--craft-accent-soft)' : 'var(--craft-bg-2)',
        color: item.active ? 'var(--craft-accent)' : 'var(--craft-text-1)',
        display: 'grid',
        placeItems: 'center',
        cursor: 'pointer',
        position: 'relative',
        flexShrink: 0
      }}
    >
      {item.icon}
    </motion.button>
  );
}

/**
 * macOS 物理余弦距离核连续波浪放大 Dock（60/120fps 零 React 重渲染）
 */
export function WaveDock({
  items,
  baseSize = 40,
  maxScale = 1.56,
  radius = 128,
  className,
  style
}: WaveDockProps) {
  const mouseX = useMotionValue(Infinity);

  return (
    <div
      role="toolbar"
      onPointerMove={(e) => mouseX.set(e.clientX)}
      onPointerLeave={() => mouseX.set(Infinity)}
      className={className}
      style={{
        display: 'inline-flex',
        alignItems: 'flex-end',
        gap: 8,
        padding: '7px 12px',
        borderRadius: 16,
        background: 'rgba(17, 19, 24, 0.84)',
        border: '1px solid var(--craft-border-2)',
        backdropFilter: 'blur(16px) saturate(170%)',
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.12), 0 16px 36px rgba(0,0,0,0.42)',
        ...style
      }}
    >
      {items.map((item) => (
        <DockIcon
          key={item.id}
          item={item}
          mouseX={mouseX}
          baseSize={baseSize}
          maxScale={maxScale}
          radius={radius}
        />
      ))}
    </div>
  );
}
