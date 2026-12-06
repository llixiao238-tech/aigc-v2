import { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';

export interface LiquidGlassPanelProps {
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * 光学折射液态玻璃容器（180%+ 饱和滤镜 + 双层镜面倒角高光边）
 */
export function LiquidGlassPanel({ children, className, style }: LiquidGlassPanelProps) {
  return (
    <div
      className={`craft-liquid-glass ${className || ''}`}
      style={{ borderRadius: 18, padding: 20, position: 'relative', ...style }}
    >
      {children}
    </div>
  );
}

export interface LiquidIslandProps {
  statusText: string;
  dotColor?: string;
  expandedContent?: React.ReactNode;
}

/**
 * Apple Dynamic Island 风格可液态展开任务胶囊
 */
export function LiquidIsland({ statusText, dotColor = '#4ADE80', expandedContent }: LiquidIslandProps) {
  const [open, setOpen] = useState(false);

  return (
    <motion.div
      layout
      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
      style={{
        display: 'inline-flex',
        flexDirection: 'column',
        borderRadius: 20,
        background: 'rgba(12, 15, 22, 0.82)',
        border: '1px solid rgba(255, 255, 255, 0.22)',
        backdropFilter: 'blur(18px) saturate(180%)',
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.32), 0 14px 32px rgba(0,0,0,0.42)',
        overflow: 'hidden',
        minWidth: open ? 252 : 210
      }}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="craft-focus-ring"
        style={{
          border: 0,
          background: 'transparent',
          color: '#F5F7FA',
          padding: '8px 14px',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          fontSize: 12,
          cursor: 'pointer'
        }}
      >
        <span style={{ width: 7, height: 7, borderRadius: '50%', background: dotColor, flexShrink: 0 }} />
        <span style={{ fontWeight: 500 }}>{statusText}</span>
        <span style={{ marginLeft: 'auto', opacity: 0.65, fontFamily: 'var(--craft-font-mono)' }}>{open ? '▴' : '▾'}</span>
      </button>
      <AnimatePresence initial={false}>
        {open && expandedContent && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            style={{ borderTop: '1px solid rgba(255,255,255,0.1)', padding: '10px 14px', fontSize: 12, color: 'rgba(245,247,250,0.82)' }}
          >
            {expandedContent}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
