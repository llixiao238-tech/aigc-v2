import type { CSSProperties } from 'react'

type SpinnerVariant = 'spinner' | 'dots' | 'pulse'
type SpinnerSize = 'sm' | 'md' | 'lg'

interface SpinnerProps {
  variant?: SpinnerVariant
  size?: SpinnerSize
  color?: string
  className?: string
  style?: CSSProperties
}

const sizeMap: Record<SpinnerSize, number> = {
  sm: 14,
  md: 20,
  lg: 28,
}

const pulseSizeMap: Record<SpinnerSize, number> = {
  sm: 20,
  md: 32,
  lg: 44,
}

export default function Spinner({ variant = 'spinner', size = 'md', color, className = '', style }: SpinnerProps) {
  const c = color ?? 'var(--accent)'
  const s = sizeMap[size]

  if (variant === 'dots') {
    return (
      <div className={`spinner-dots ${className}`} style={{ display: 'flex', gap: 4, alignItems: 'center', ...style }}>
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            style={{
              width: s * 0.35,
              height: s * 0.35,
              borderRadius: '50%',
              background: c,
              animation: 'spinner-dot-bounce 1.2s ease-in-out infinite',
              animationDelay: `${i * 0.15}s`,
            }}
          />
        ))}
        <style>{`
          @keyframes spinner-dot-bounce {
            0%, 80%, 100% { opacity: 0.3; transform: scale(0.8); }
            40% { opacity: 1; transform: scale(1); }
          }
        `}</style>
      </div>
    )
  }

  if (variant === 'pulse') {
    const ps = pulseSizeMap[size]
    return (
      <div
        className={`spinner-pulse ${className}`}
        style={{
          width: ps,
          height: ps,
          borderRadius: '50%',
          border: `3px solid ${c}`,
          borderTopColor: 'transparent',
          animation: 'spin 0.8s linear infinite',
          ...style,
        }}
      />
    )
  }

  // Default: spinner (border arc)
  return (
    <div
      className={`spinner ${className}`}
      style={{
        width: s,
        height: s,
        borderRadius: '50%',
        border: `2px solid var(--border-strong)`,
        borderTopColor: c,
        animation: 'spin 0.6s linear infinite',
        ...style,
      }}
    />
  )
}
