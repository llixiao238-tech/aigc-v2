import { useRef, useState } from 'react';

export interface XRaySpotlightCardProps {
  children: React.ReactNode;
  underlay: React.ReactNode;
  radius?: number;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Nothing OS 风格光学透视蓝图卡（60fps CSS radial-gradient mask 揭露底层结构）
 */
export function XRaySpotlightCard({
  children,
  underlay,
  radius = 148,
  className,
  style
}: XRaySpotlightCardProps) {
  const underRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(false);

  const updatePos = (clientX: number, clientY: number, el: HTMLDivElement) => {
    const r = el.getBoundingClientRect();
    const x = clientX - r.left;
    const y = clientY - r.top;
    underRef.current?.style.setProperty('--mx', `${x}px`);
    underRef.current?.style.setProperty('--my', `${y}px`);
    if (ringRef.current) {
      ringRef.current.style.transform = `translate3d(${x - radius * 0.65}px, ${y - radius * 0.65}px, 0)`;
    }
    if (!active) setActive(true);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    updatePos(e.clientX, e.clientY, e.currentTarget);
  };

  const onPointerLeave = () => {
    underRef.current?.style.setProperty('--mx', '-999px');
    underRef.current?.style.setProperty('--my', '-999px');
    setActive(false);
  };

  return (
    <div
      onPointerMove={onPointerMove}
      onPointerEnter={onPointerMove}
      onPointerLeave={onPointerLeave}
      className={className}
      style={{
        position: 'relative',
        overflow: 'hidden',
        borderRadius: 16,
        border: active ? '1px solid rgba(251, 146, 60, 0.55)' : '1px solid var(--craft-border-2)',
        background: 'var(--craft-bg-1)',
        cursor: 'crosshair',
        transition: 'border-color 140ms ease',
        ...style
      }}
    >
      <div style={{ position: 'relative', zIndex: 1 }}>{children}</div>
      <div
        ref={underRef}
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: 0,
          zIndex: 2,
          pointerEvents: 'none',
          background: 'repeating-linear-gradient(0deg, rgba(251, 146, 60, 0.12) 0 1px, transparent 1px 16px), #140D09',
          WebkitMaskImage: `radial-gradient(${radius}px circle at var(--mx, -999px) var(--my, -999px), #000 0%, #000 66%, transparent 100%)`,
          maskImage: `radial-gradient(${radius}px circle at var(--mx, -999px) var(--my, -999px), #000 0%, #000 66%, transparent 100%)`
        }}
      >
        {underlay}
      </div>
      <div
        ref={ringRef}
        aria-hidden="true"
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: radius * 1.3,
          height: radius * 1.3,
          borderRadius: '50%',
          border: '1px solid rgba(251, 146, 60, 0.48)',
          boxShadow: '0 0 24px rgba(251, 146, 60, 0.18)',
          pointerEvents: 'none',
          zIndex: 3,
          opacity: active ? 1 : 0,
          transition: 'opacity 140ms ease'
        }}
      />
    </div>
  );
}
