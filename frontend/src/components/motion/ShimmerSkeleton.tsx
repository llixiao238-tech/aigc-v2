import type { CSSProperties } from 'react'

interface ShimmerSkeletonProps {
  /** Width (CSS value, default: '100%') */
  width?: string
  /** Height (CSS value, default: '20px') */
  height?: string
  /** Border radius (CSS value, default: 'var(--radius-btn)') */
  radius?: string
  className?: string
  style?: CSSProperties
}

export default function ShimmerSkeleton({
  width = '100%',
  height = '20px',
  radius = 'var(--radius-btn)',
  className = '',
  style,
}: ShimmerSkeletonProps) {
  return (
    <div
      className={`shimmer-skeleton ${className}`}
      style={{
        width,
        height,
        borderRadius: radius,
        background: `linear-gradient(90deg, var(--bg-card) 0%, var(--bg-hover) 40%, var(--bg-card) 80%)`,
        backgroundSize: '400px 100%',
        animation: 'shimmer-sweep 1.5s ease-in-out infinite',
        ...style,
      }}
    >
      <style>{`
        @keyframes shimmer-sweep {
          0%   { background-position: 200% 0; }
          100% { background-position: -200% 0; }
        }
      `}</style>
    </div>
  )
}
