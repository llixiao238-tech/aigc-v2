import { useRef, useState } from 'react';

export interface KineticTextProps {
  text: string;
  mode?: 'proximity' | 'slot' | 'cipher';
  accentColor?: string;
  className?: string;
  style?: React.CSSProperties;
}

const GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/_#*';

/**
 * 3 合 1 动力学排版组件：
 * - proximity: 鼠标划过按高斯核实时抬升、缩放并染色字符
 * - slot: 悬停按 18ms 逐字错峰 3D 翻滚字轮
 * - cipher: 悬停/点击触发等宽字符矩阵由左至右解密锁定
 */
export function KineticText({
  text,
  mode = 'proximity',
  accentColor = 'var(--craft-accent)',
  className,
  style
}: KineticTextProps) {
  const wrapRef = useRef<HTMLSpanElement>(null);
  const [cipherText, setCipherText] = useState(text);
  const runIdRef = useRef(0);

  if (mode === 'slot') {
    return (
      <span className={`craft-slot-trigger craft-slot-link ${className || ''}`} style={{ position: 'relative', ...style }} aria-label={text}>
        <span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clipPath: 'inset(50%)', whiteSpace: 'nowrap' }}>
          {text}
        </span>
        <span aria-hidden="true" style={{ display: 'inline-flex' }}>
          {text.split('').map((c, i) => (
            <span key={i} className="craft-slot-col" style={{ '--char-i': i } as React.CSSProperties}>
              <span>{c === ' ' ? '\u00A0' : c}</span>
              <span style={{ color: accentColor }}>{c === ' ' ? '\u00A0' : c}</span>
            </span>
          ))}
        </span>
      </span>
    );
  }

  if (mode === 'cipher') {
    const trigger = () => {
      const id = ++runIdRef.current;
      let frame = 0;
      const tick = () => {
        if (runIdRef.current !== id) return;
        const locked = Math.floor(frame / 2);
        const next = text
          .split('')
          .map((ch, i) => (i < locked || ch === ' ' ? ch : GLYPHS[Math.floor(Math.random() * GLYPHS.length)]))
          .join('');
        setCipherText(next);
        if (locked <= text.length) {
          frame++;
          requestAnimationFrame(tick);
        }
      };
      tick();
    };
    return (
      <span
        onMouseEnter={trigger}
        onClick={trigger}
        className={`craft-tabular ${className || ''}`}
        style={{ fontFamily: 'var(--craft-font-mono)', cursor: 'pointer', whiteSpace: 'pre', ...style }}
      >
        {cipherText}
      </span>
    );
  }

  // proximity mode
  const onPointerMove = (e: React.PointerEvent) => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const chars = wrap.querySelectorAll<HTMLSpanElement>('[data-kc]');
    chars.forEach((ch) => {
      const r = ch.getBoundingClientRect();
      const d = Math.hypot(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2));
      const w = Math.exp(-(d * d) / (2 * 76 * 76));
      ch.style.transform = `translateY(${(-w * 9).toFixed(1)}px) scale(${(1 + w * 0.14).toFixed(3)})`;
      ch.style.color = w > 0.34 ? accentColor : '';
    });
  };

  const onPointerLeave = () => {
    const chars = wrapRef.current?.querySelectorAll<HTMLSpanElement>('[data-kc]');
    chars?.forEach((ch) => {
      ch.style.transform = '';
      ch.style.color = '';
    });
  };

  return (
    <span
      ref={wrapRef}
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
      className={className}
      style={{ display: 'inline-block', userSelect: 'none', cursor: 'default', ...style }}
    >
      {text.split('').map((c, i) => (
        <span
          key={i}
          data-kc
          style={{
            display: 'inline-block',
            transition: 'transform 160ms cubic-bezier(0.23, 1, 0.32, 1), color 160ms ease'
          }}
        >
          {c === ' ' ? '\u00A0' : c}
        </span>
      ))}
    </span>
  );
}
