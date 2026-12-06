import { useRef } from 'react';

export interface HardwareKnobProps {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  accent?: boolean;
  hapticSound?: boolean;
  formatValue?: (v: number) => string;
  onChange: (next: number) => void;
}

let sharedAudio: AudioContext | null = null;

export function playHardwareTick(freq = 1320) {
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    if (!sharedAudio) sharedAudio = new AC();
    if (sharedAudio.state === 'suspended') sharedAudio.resume();
    const now = sharedAudio.currentTime;
    const osc = sharedAudio.createOscillator();
    const gain = sharedAudio.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(280, now + 0.012);
    gain.gain.setValueAtTime(0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.014);
    osc.connect(gain);
    gain.connect(sharedAudio.destination);
    osc.start(now);
    osc.stop(now + 0.016);
  } catch {
    // AudioContext blocked or unavailable
  }
}

/**
 * Teenage Engineering / Dieter Rams 工业冷铝物理阻尼旋钮
 * 支持指针上下拖拽 + 键盘方向键无障碍调节 + 12ms Web Audio 零素材机械棘轮声
 */
export function HardwareKnob({
  label,
  value,
  min = 0,
  max = 100,
  step = 1,
  accent = false,
  hapticSound = true,
  formatValue,
  onChange
}: HardwareKnobProps) {
  const dialRef = useRef<HTMLDivElement>(null);
  const ratio = Math.max(0, Math.min(1, (value - min) / Math.max(max - min, 1)));
  const deg = -135 + ratio * 270;

  const clampStep = (raw: number) => {
    const clamped = Math.max(min, Math.min(max, raw));
    return Math.round(clamped / step) * step;
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const startY = e.clientY;
    const startVal = value;
    let lastTick = Math.round(ratio * 24);

    const onMove = (ev: PointerEvent) => {
      const deltaRatio = (startY - ev.clientY) / 140;
      const next = clampStep(startVal + deltaRatio * (max - min));
      const nextRatio = (next - min) / Math.max(max - min, 1);
      const tickBucket = Math.round(nextRatio * 24);
      if (tickBucket !== lastTick) {
        lastTick = tickBucket;
        if (hapticSound) playHardwareTick(1050 + nextRatio * 550);
      }
      onChange(next);
    };

    const onUp = () => {
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
    };
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
      e.preventDefault();
      if (hapticSound) playHardwareTick(1360);
      onChange(clampStep(value + step));
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
      e.preventDefault();
      if (hapticSound) playHardwareTick(1120);
      onChange(clampStep(value - step));
    }
  };

  return (
    <div style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center', gap: 7, userSelect: 'none' }}>
      <div
        ref={dialRef}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        onPointerDown={onPointerDown}
        onKeyDown={onKeyDown}
        className="craft-focus-ring"
        style={{
          width: 56,
          height: 56,
          borderRadius: '50%',
          cursor: 'ns-resize',
          position: 'relative',
          touchAction: 'none',
          transform: `rotate(${deg}deg)`,
          background: accent
            ? 'radial-gradient(circle at 30% 26%, #FF7738, #FF4F00 66%, #C73B00)'
            : 'radial-gradient(circle at 30% 26%, #F6F7F8, #CFD3D7 68%, #B2B6BC)',
          border: accent ? '1px solid rgba(120,32,0,0.45)' : '1px solid rgba(0,0,0,0.24)',
          boxShadow: '0 6px 14px rgba(0,0,0,0.2), inset 0 1px 1px rgba(255,255,255,0.85)'
        }}
      >
        <span
          style={{
            position: 'absolute',
            top: 6,
            left: '50%',
            width: 3,
            height: 14,
            marginLeft: -1.5,
            borderRadius: 2,
            background: accent ? '#FFF8F5' : '#161719'
          }}
        />
      </div>
      <span style={{ fontFamily: 'var(--craft-font-mono)', fontSize: 10, letterSpacing: '0.06em', opacity: 0.72 }}>{label}</span>
      <span className="craft-tabular" style={{ fontFamily: 'var(--craft-font-mono)', fontSize: 12, fontWeight: 600 }}>
        {formatValue ? formatValue(value) : String(value)}
      </span>
    </div>
  );
}
