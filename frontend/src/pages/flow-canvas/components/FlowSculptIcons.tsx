import { useId } from 'react'
import type { FlowAutonomyMode } from '../../workspace/flow/flowTypes'

export interface SculptIconProps {
  size?: number
  active?: boolean
  className?: string
}

export type FlowOrbMood =
  | 'awake'
  | 'listening'
  | 'thinking'
  | 'drowsy'
  | 'sleeping'
  | 'waking'
  | 'dragging'

/**
 * 3D 珍珠白 / 黑曜石 Flow 雕塑球体徽标（与登录页、落地页、侧栏 1:1 同源）
 * 支持可选的活体情绪态（眨眼、倾听、思索、犯困、深度休眠、苏醒、拖拽追视）
 */
export function FlowOrbMark({
  size = 24,
  variant = 'light',
  mood,
  autonomyMode,
  lookOffset,
  className,
}: {
  size?: number
  variant?: 'light' | 'dark'
  mood?: FlowOrbMood
  autonomyMode?: FlowAutonomyMode
  lookOffset?: { x: number; y: number }
  className?: string
}) {
  const uid = useId().replace(/:/g, '')
  const gradId = `fc-orb-${variant}-${uid}`
  const isDark = variant === 'dark'
  const eyeFill = isDark ? '#ffffff' : '#08080a'
  const isSleeping = mood === 'sleeping'
  const isDrowsy = mood === 'drowsy'
  const isActiveBusy = mood === 'listening' || mood === 'thinking' || mood === 'dragging'
  const isOkSmile = autonomyMode === 'ok' && !isSleeping && !isDrowsy && !isActiveBusy
  const isDirectorPoise = autonomyMode === 'director' && !isSleeping && !isDrowsy
  const lx = lookOffset ? Math.max(-5, Math.min(5, lookOffset.x)) : 0
  const ly = lookOffset ? Math.max(-4, Math.min(4, lookOffset.y)) : 0

  return (
    <svg
      width={size}
      height={size}
      viewBox="-36 -36 72 72"
      aria-hidden="true"
      data-mood={mood || undefined}
      data-autonomy={autonomyMode || undefined}
      className={`fc-orb-svg ${mood ? `is-mood-${mood}` : ''} ${autonomyMode ? `is-autonomy-${autonomyMode}` : ''} ${className || ''}`.trim()}
      style={{ display: 'block', flexShrink: 0 }}
    >
      <defs>
        <radialGradient id={gradId} cx="34%" cy="26%" r="74%">
          {isDark ? (
            <>
              <stop offset="0%" stopColor={isDirectorPoise ? '#353540' : '#2e2e36'} />
              <stop offset="56%" stopColor="#101014" />
              <stop offset="100%" stopColor="#040406" />
            </>
          ) : (
            <>
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="58%" stopColor="#ededf3" />
              <stop offset="100%" stopColor="#bebecb" />
            </>
          )}
        </radialGradient>
      </defs>
      <circle cx="0" cy="0" r="31" fill={`url(#${gradId})`} />
      {/* 导演模式内精密光学微环：传递高掌控与精准凝视（黑白双版本自适应） */}
      {isDirectorPoise && (
        <circle
          className="fc-orb-director-ring"
          cx="0"
          cy="0"
          r="26.8"
          fill="none"
          stroke={isDark ? 'rgba(255,255,255,0.22)' : 'rgba(8,8,10,0.20)'}
          strokeWidth="1.25"
          strokeDasharray="3.4 4.6"
        />
      )}
      {/* 休眠态球面柔和月光高光弧 */}
      {isSleeping && isDark && (
        <path
          d="M -18 -19 A 26 26 0 0 1 16 -21"
          fill="none"
          stroke="rgba(255,255,255,0.16)"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      )}
      <g
        className="fc-orb-face"
        style={{
          transform: `translate(${(1.2 + lx).toFixed(2)}px, ${(-0.6 + ly).toFixed(2)}px)`,
          transition: mood === 'dragging' ? 'none' : 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        {isSleeping ? (
          /* 深度休眠：双眸分明、饱满柔润的实心弯月睡眼（8.4 单位清晰眼距 + -12° 原生斜角） */
          <g className="fc-orb-sleep-eyes" transform="rotate(-12 0 0)">
            <path
              d="M -12.6 0.4 C -10.8 4.4 -5.6 4.4 -3.8 0.4 C -3.4 -0.5 -4.5 -1.3 -5.3 -0.4 C -6.8 1.4 -9.6 1.4 -11.1 -0.4 C -11.9 -1.3 -13.0 -0.5 -12.6 0.4 Z"
              fill={eyeFill}
              fillOpacity="0.92"
            />
            <path
              d="M 3.8 -1.4 C 5.6 2.6 10.8 2.6 12.6 -1.4 C 13.0 -2.3 11.9 -3.1 11.1 -2.2 C 9.6 -0.4 6.8 -0.4 5.3 -2.2 C 4.5 -3.1 3.4 -2.3 3.8 -1.4 Z"
              fill={eyeFill}
              fillOpacity="0.92"
            />
          </g>
        ) : isOkSmile ? (
          /* OK 模式：笃定轻快的上扬微笑双眸（-10° 原生斜角，传达自主推进的松弛自信） */
          <g className="fc-orb-eyes" transform="rotate(-10 0 0)">
            <path
              d="M -12.4 2.2 C -10.5 -3.2 -5.5 -3.2 -3.6 2.2"
              fill="none"
              stroke={eyeFill}
              strokeWidth="4.4"
              strokeLinecap="round"
            />
            <path
              d="M 3.6 0.6 C 5.5 -4.8 10.5 -4.8 12.4 0.6"
              fill="none"
              stroke={eyeFill}
              strokeWidth="4.4"
              strokeLinecap="round"
            />
          </g>
        ) : (
          <g className="fc-orb-eyes">
            <rect
              className="fc-orb-eye"
              x={isDirectorPoise ? '-9.2' : '-9.4'}
              y={isDrowsy ? '-1.6' : isDirectorPoise ? '-9.1' : '-8.4'}
              width={isDrowsy ? '6.8' : isDirectorPoise ? '5.6' : '6.4'}
              height={isDrowsy ? '5.8' : isDirectorPoise ? '17.8' : '16.4'}
              rx={isDrowsy ? '2.9' : isDirectorPoise ? '2.8' : '3.2'}
              fill={eyeFill}
              transform="rotate(-12 -6.2 -0.2)"
            />
            <rect
              className="fc-orb-eye"
              x={isDirectorPoise ? '3.6' : '3.2'}
              y={isDrowsy ? '-3.8' : isDirectorPoise ? '-11.3' : '-10.6'}
              width={isDrowsy ? '6.8' : isDirectorPoise ? '5.6' : '6.4'}
              height={isDrowsy ? '5.8' : isDirectorPoise ? '17.8' : '16.4'}
              rx={isDrowsy ? '2.9' : isDirectorPoise ? '2.8' : '3.2'}
              fill={eyeFill}
              transform="rotate(-12 6.4 -2.4)"
            />
          </g>
        )}
      </g>
    </svg>
  )
}

/** 返回箭头（圆润雕塑体） */
export function SculptBackIcon({ size = 16, className }: SculptIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path
        d="M14.8 6.2 8.8 12l6 5.8"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M19 12H9.6"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeOpacity="0.45"
      />
    </svg>
  )
}

/** 素材保险箱（叠层暗房底片夹） */
export function SculptVaultIcon({ size = 16, active = false, className }: SculptIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path
        d="M4.2 7.5A2.7 2.7 0 0 1 6.9 4.8h3.3c.7 0 1.35.34 1.74.91l.82 1.19h4.34a2.7 2.7 0 0 1 2.7 2.7v1.1H4.2V7.5Z"
        fill="currentColor"
        fillOpacity={active ? 0.32 : 0.24}
      />
      <rect
        x="3.4"
        y="8.4"
        width="17.2"
        height="11.2"
        rx="3.4"
        fill={active ? 'currentColor' : 'currentColor'}
        fillOpacity={active ? 0.96 : 0.14}
        stroke="currentColor"
        strokeWidth={active ? 1.4 : 1.7}
      />
      <rect
        x="8.8"
        y="12.6"
        width="6.4"
        height="2.1"
        rx="1.05"
        fill={active ? '#060606' : 'currentColor'}
        fillOpacity={active ? 0.85 : 0.78}
      />
    </svg>
  )
}

/** 剪辑台（三轨电影胶片轨道） */
export function SculptTimelineIcon({ size = 16, active = false, className }: SculptIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <rect
        x="3"
        y="4.5"
        width="18"
        height="15"
        rx="3.6"
        fill="currentColor"
        fillOpacity={active ? 0.95 : 0.12}
        stroke="currentColor"
        strokeWidth={active ? 1.3 : 1.65}
      />
      <rect
        x="5.8"
        y="8.2"
        width="7.4"
        height="2.5"
        rx="1.25"
        fill={active ? '#060606' : 'currentColor'}
      />
      <rect
        x="14.5"
        y="8.2"
        width="3.7"
        height="2.5"
        rx="1.25"
        fill={active ? '#060606' : 'currentColor'}
        fillOpacity={active ? 0.45 : 0.48}
      />
      <rect
        x="8.2"
        y="13.2"
        width="9.8"
        height="2.5"
        rx="1.25"
        fill={active ? '#060606' : 'currentColor'}
        fillOpacity={active ? 0.72 : 0.72}
      />
      <line
        x1="12"
        y1="5.2"
        x2="12"
        y2="18.8"
        stroke={active ? '#060606' : 'currentColor'}
        strokeWidth="1.4"
        strokeOpacity="0.55"
      />
    </svg>
  )
}

/** 光学能量算力棱晶 */
export function SculptCreditGemIcon({ size = 14, className }: SculptIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path
        d="M12 2.4 18.8 12 12 21.6 5.2 12 12 2.4Z"
        fill="currentColor"
        fillOpacity="0.18"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <path d="M12 2.4 15.2 12 12 21.6 8.8 12 12 2.4Z" fill="currentColor" fillOpacity="0.88" />
    </svg>
  )
}

/** 加号（圆润雕塑十字） */
export function SculptPlusIcon({ size = 18, className }: SculptIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path
        d="M12 5.2v13.6M5.2 12h13.6"
        stroke="currentColor"
        strokeWidth="2.35"
        strokeLinecap="round"
      />
    </svg>
  )
}

/** 平移抓手（圆润雕塑手掌） */
export function SculptHandIcon({ size = 16, active = false, className }: SculptIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path
        d="M8.5 11.5V6.6a1.3 1.3 0 0 1 2.6 0v4.2m0-4.2V5.3a1.3 1.3 0 0 1 2.6 0v5.5m0-4.4a1.3 1.3 0 0 1 2.6 0v5.1m0-3.1a1.3 1.3 0 0 1 2.6 0v5.8c0 3.7-2.7 6.3-6.4 6.3h-.7c-2.6 0-4.7-1.5-5.7-3.8l-1.5-3.4a1.35 1.35 0 0 1 2.2-1.5l1.7 1.6v-1.9Z"
        fill="currentColor"
        fillOpacity={active ? 0.24 : 0.08}
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/** 框选指针（建筑锐角箭头） */
export function SculptCursorIcon({ size = 16, active = false, className }: SculptIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path
        d="M5.6 4.2 18.6 10.6c.85.42.73 1.68-.18 1.93l-5.05 1.38-2.42 4.65c-.44.84-1.69.72-1.95-.2L5.05 5.4c-.23-.8.6-1.54.55-1.2Z"
        fill="currentColor"
        fillOpacity={active ? 0.92 : 0.16}
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/** 撤销弧箭 */
export function SculptUndoIcon({ size = 16, className }: SculptIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path
        d="M8.4 6.5 4.5 10.4l3.9 3.9"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M5.2 10.4h9.2a5.1 5.1 0 1 1 0 10.2h-2.8"
        stroke="currentColor"
        strokeWidth="1.85"
        strokeLinecap="round"
        strokeOpacity="0.86"
      />
    </svg>
  )
}

/** 重做弧箭 */
export function SculptRedoIcon({ size = 16, className }: SculptIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path
        d="m15.6 6.5 3.9 3.9-3.9 3.9"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M18.8 10.4H9.6a5.1 5.1 0 1 0 0 10.2h2.8"
        stroke="currentColor"
        strokeWidth="1.85"
        strokeLinecap="round"
        strokeOpacity="0.86"
      />
    </svg>
  )
}

/** 雕塑图像画幅图标 */
export function SculptImageIcon({ size = 16, active = false, className }: SculptIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <rect
        x="3.2"
        y="4.2"
        width="17.6"
        height="15.6"
        rx="4"
        fill="currentColor"
        fillOpacity={active ? 0.24 : 0.12}
        stroke="currentColor"
        strokeWidth="1.7"
      />
      <circle cx="9" cy="9.4" r="1.85" fill="currentColor" />
      <path
        d="M5.4 17.4 10.4 12.6a1.4 1.4 0 0 1 1.96 0l1.9 1.85 1.82-1.7a1.3 1.3 0 0 1 1.8 0l2.12 2.1v1.4a2.2 2.2 0 0 1-2.2 2.2H7.2a2.2 2.2 0 0 1-1.8-1.05Z"
        fill="currentColor"
        fillOpacity="0.62"
      />
    </svg>
  )
}

/** 雕塑电影视频图标 */
export function SculptVideoIcon({ size = 16, active = false, className }: SculptIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <rect
        x="2.8"
        y="5.6"
        width="13.4"
        height="12.8"
        rx="3.6"
        fill="currentColor"
        fillOpacity={active ? 0.92 : 0.16}
        stroke="currentColor"
        strokeWidth="1.7"
      />
      <path
        d="m16.4 10.2 3.8-2.3a1.1 1.1 0 0 1 1.65.95v6.3a1.1 1.1 0 0 1-1.65.95l-3.8-2.3v-3.6Z"
        fill="currentColor"
        fillOpacity={active ? 0.92 : 0.62}
      />
    </svg>
  )
}

/** 雕塑音频声波图标 */
export function SculptAudioIcon({ size = 16, className }: SculptIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <rect x="4" y="9.5" width="2.6" height="5" rx="1.3" fill="currentColor" fillOpacity="0.48" />
      <rect x="8.4" y="6" width="2.6" height="12" rx="1.3" fill="currentColor" fillOpacity="0.88" />
      <rect x="12.8" y="3.8" width="2.6" height="16.4" rx="1.3" fill="currentColor" />
      <rect x="17.2" y="8" width="2.6" height="8" rx="1.3" fill="currentColor" fillOpacity="0.66" />
    </svg>
  )
}

/** 雕塑宣纸文本图标 */
export function SculptTextIcon({ size = 16, className }: SculptIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <rect
        x="4.5"
        y="3.2"
        width="15"
        height="17.6"
        rx="3.6"
        fill="currentColor"
        fillOpacity="0.14"
        stroke="currentColor"
        strokeWidth="1.7"
      />
      <path
        d="M8.5 9h7M8.5 12.6h7M8.5 16.2h4.2"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  )
}

/** 雕塑精修光笔图标 */
export function SculptBrushIcon({ size = 15, className }: SculptIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path
        d="M18.6 4.4a2.2 2.2 0 0 1 3.1 3.1l-8.4 8.4-3.7.6.6-3.7 8.4-8.4Z"
        fill="currentColor"
        fillOpacity="0.22"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path
        d="M9.4 15.8c-.7 2.1-2.2 3.3-4.6 3.5.6-1.4.8-2.9 1.6-4.1.7-1.05 2.2-1.1 3 .6Z"
        fill="currentColor"
      />
    </svg>
  )
}

/** 雕塑灵感光星图标 */
export function SculptSparkIcon({ size = 15, className }: SculptIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path
        d="M12 2.8c.7 4.7 4.5 8.5 9.2 9.2-4.7.7-8.5 4.5-9.2 9.2-.7-4.7-4.5-8.5-9.2-9.2 4.7-.7 8.5-4.5 9.2-9.2Z"
        fill="currentColor"
        fillOpacity="0.88"
      />
    </svg>
  )
}

/** 雕塑光圈叶片图标（镜头/布光/影调预设入口） */
export function SculptApertureIcon({ size = 15, className }: SculptIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <circle cx="12" cy="12" r="8.8" fill="currentColor" fillOpacity="0.1" stroke="currentColor" strokeWidth="1.7" />
      <path
        d="m14.3 8 4.4 7.6M9.7 8h8.8M7.4 12l4.4-7.6M9.7 16 5.3 8.4M14.3 16H5.5M16.6 12l-4.4 7.6"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeOpacity="0.82"
      />
    </svg>
  )
}

/** 雕塑级麦克风胶囊 */
export function SculptMicIcon({ size = 16, active = false, muted = false, className }: SculptIconProps & { muted?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <rect
        x="8.4"
        y="3.2"
        width="7.2"
        height="11.2"
        rx="3.6"
        fill="currentColor"
        fillOpacity={active ? 0.96 : 0.24}
        stroke="currentColor"
        strokeWidth="1.75"
      />
      <path
        d="M5.6 11.4a6.4 6.4 0 0 0 12.8 0M12 17.8v3"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      {muted && (
        <path
          d="M4.6 4.6 19.4 19.4"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
        />
      )}
    </svg>
  )
}

/** 雕塑实心播放三角（圆角光学播放键） */
export function SculptPlayIcon({ size = 13, className }: SculptIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path
        d="M7.6 5.3c0-1.15 1.24-1.86 2.23-1.27l9.8 5.84a1.48 1.48 0 0 1 0 2.54l-9.8 5.84c-.99.59-2.23-.12-2.23-1.27V5.3Z"
        fill="currentColor"
      />
    </svg>
  )
}

/** 雕塑双柱暂停图标 */
export function SculptPauseIcon({ size = 13, className }: SculptIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <rect x="6.5" y="4.8" width="4" height="14.4" rx="2" fill="currentColor" />
      <rect x="13.5" y="4.8" width="4" height="14.4" rx="2" fill="currentColor" />
    </svg>
  )
}

/** 雕塑停止方块 */
export function SculptStopIcon({ size = 12, className }: SculptIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <rect x="5.5" y="5.5" width="13" height="13" rx="3.4" fill="currentColor" />
    </svg>
  )
}

/** 雕塑上行发送箭 */
export function SculptSendIcon({ size = 15, className }: SculptIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path
        d="M12 18.6V5.8M6.6 11 12 5.4l5.4 5.6"
        stroke="currentColor"
        strokeWidth="2.25"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/** 雕塑上传箭头 */
export function SculptUploadIcon({ size = 15, className }: SculptIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path
        d="M12 15.2V5.2M7.8 9.2 12 5l4.2 4.2"
        stroke="currentColor"
        strokeWidth="1.95"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M4.8 14.8v2.4a2.4 2.4 0 0 0 2.4 2.4h9.6a2.4 2.4 0 0 0 2.4-2.4v-2.4"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeOpacity="0.62"
      />
    </svg>
  )
}

/** 雕塑下载箭头 */
export function SculptDownloadIcon({ size = 15, className }: SculptIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path
        d="M12 4.8v10M7.8 11l4.2 4.2L16.2 11"
        stroke="currentColor"
        strokeWidth="1.95"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M4.8 15.4v1.8a2.4 2.4 0 0 0 2.4 2.4h9.6a2.4 2.4 0 0 0 2.4-2.4v-1.8"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeOpacity="0.62"
      />
    </svg>
  )
}

/** 雕塑摄像头图标 */
export function SculptCameraIcon({ size = 15, className }: SculptIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path
        d="M5.8 7.5h2.1l1.2-1.9a1.4 1.4 0 0 1 1.18-.65h3.44c.48 0 .92.24 1.18.65l1.2 1.9h2.1a2.6 2.6 0 0 1 2.6 2.6v6.9a2.6 2.6 0 0 1-2.6 2.6H5.8a2.6 2.6 0 0 1-2.6-2.6v-6.9a2.6 2.6 0 0 1 2.6-2.6Z"
        fill="currentColor"
        fillOpacity="0.16"
        stroke="currentColor"
        strokeWidth="1.7"
      />
      <circle cx="12" cy="13.2" r="3.1" fill="currentColor" fillOpacity="0.88" />
    </svg>
  )
}

/** 雕塑并排审看双画幅 */
export function SculptCompareIcon({ size = 15, className }: SculptIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <rect x="3.2" y="5" width="7.6" height="14" rx="2.6" fill="currentColor" fillOpacity="0.85" />
      <rect
        x="13.2"
        y="5"
        width="7.6"
        height="14"
        rx="2.6"
        fill="currentColor"
        fillOpacity="0.18"
        stroke="currentColor"
        strokeWidth="1.65"
      />
    </svg>
  )
}

/** 雕塑全屏展开 */
export function SculptExpandIcon({ size = 15, className }: SculptIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path
        d="M14.5 4.8h4.7v4.7M9.5 19.2H4.8v-4.7M19 5l-5.2 5.2M5 19l5.2-5.2"
        stroke="currentColor"
        strokeWidth="1.85"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/** 雕塑网格视图 */
export function SculptGridIcon({ size = 15, active = false, className }: SculptIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <rect x="3.8" y="3.8" width="7" height="7" rx="2.2" fill="currentColor" fillOpacity={active ? 1 : 0.72} />
      <rect x="13.2" y="3.8" width="7" height="7" rx="2.2" fill="currentColor" fillOpacity={active ? 0.65 : 0.36} />
      <rect x="3.8" y="13.2" width="7" height="7" rx="2.2" fill="currentColor" fillOpacity={active ? 0.65 : 0.36} />
      <rect x="13.2" y="13.2" width="7" height="7" rx="2.2" fill="currentColor" fillOpacity={active ? 1 : 0.72} />
    </svg>
  )
}

/** 雕塑列表视图 */
export function SculptListIcon({ size = 15, active = false, className }: SculptIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <rect x="4" y="5.5" width="3.2" height="3.2" rx="1.1" fill="currentColor" />
      <rect x="9.5" y="6.1" width="10.5" height="2" rx="1" fill="currentColor" fillOpacity={active ? 0.95 : 0.75} />
      <rect x="4" y="10.4" width="3.2" height="3.2" rx="1.1" fill="currentColor" fillOpacity="0.65" />
      <rect x="9.5" y="11" width="10.5" height="2" rx="1" fill="currentColor" fillOpacity={active ? 0.72 : 0.52} />
      <rect x="4" y="15.3" width="3.2" height="3.2" rx="1.1" fill="currentColor" fillOpacity="0.45" />
      <rect x="9.5" y="15.9" width="7.8" height="2" rx="1" fill="currentColor" fillOpacity={active ? 0.56 : 0.42} />
    </svg>
  )
}

/** 雕塑删除图标 */
export function SculptTrashIcon({ size = 14, className }: SculptIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path d="M4.8 7h14.4M9.4 7V5.4a1.6 1.6 0 0 1 1.6-1.6h2a1.6 1.6 0 0 1 1.6 1.6V7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path
        d="M6.8 7.5h10.4l-.8 10.7a2.4 2.4 0 0 1-2.4 2.2H10a2.4 2.4 0 0 1-2.4-2.2L6.8 7.5Z"
        fill="currentColor"
        fillOpacity="0.16"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/** 雕塑切分剪刀图标 */
export function SculptSplitIcon({ size = 14, className }: SculptIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <circle cx="6.8" cy="7.2" r="2.6" stroke="currentColor" strokeWidth="1.75" />
      <circle cx="6.8" cy="16.8" r="2.6" stroke="currentColor" strokeWidth="1.75" />
      <path d="M9 8.8 19.2 15.8M19.2 8.2 9 15.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  )
}

/** 雕塑字幕轨图标 */
export function SculptSubtitleIcon({ size = 14, className }: SculptIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <rect
        x="3"
        y="5.2"
        width="18"
        height="13.6"
        rx="3.4"
        fill="currentColor"
        fillOpacity="0.14"
        stroke="currentColor"
        strokeWidth="1.7"
      />
      <path d="M6.8 12.2h6.2M15.4 12.2h1.8M6.8 15.4h2.4M11.6 15.4h5.6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  )
}

/** 雕塑文件夹容器图标（无廉价亮黄，统一光学单色质感） */
export function SculptFolderIcon({ size = 15, open = false, className }: SculptIconProps & { open?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path
        d="M3.6 7.4a2.6 2.6 0 0 1 2.6-2.6h3.2c.72 0 1.38.35 1.78.95l.8 1.2h5.82a2.6 2.6 0 0 1 2.6 2.6v7.1a2.6 2.6 0 0 1-2.6 2.6H6.2a2.6 2.6 0 0 1-2.6-2.6V7.4Z"
        fill="currentColor"
        fillOpacity={open ? 0.28 : 0.16}
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/** 雕塑收藏心形 */
export function SculptHeartIcon({ size = 14, active = false, className }: SculptIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path
        d="M12 20.2s-7.4-4.7-9.1-9C1.7 8.1 3.7 4.8 7 4.8c2 0 3.7 1.1 5 2.8 1.3-1.7 3-2.8 5-2.8 3.3 0 5.3 3.3 4.1 6.4-1.7 4.3-9.1 9-9.1 9Z"
        fill="currentColor"
        fillOpacity={active ? 1 : 0.14}
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/** 雕塑资产库书架图标 */
export function SculptLibraryIcon({ size = 15, className }: SculptIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <rect x="3.5" y="4.5" width="4.2" height="15" rx="1.6" fill="currentColor" fillOpacity="0.88" />
      <rect x="9.6" y="4.5" width="4.2" height="15" rx="1.6" fill="currentColor" fillOpacity="0.48" />
      <path
        d="M15.8 5.2a1.6 1.6 0 0 1 2-.9l2.2.7a1.6 1.6 0 0 1 1 2l-3.4 11.4a1.6 1.6 0 0 1-2 .9l-2.2-.7a1.6 1.6 0 0 1-1-2l3.4-11.4Z"
        fill="currentColor"
        fillOpacity="0.24"
        stroke="currentColor"
        strokeWidth="1.5"
      />
    </svg>
  )
}

/** 雕塑入库指针图标 */
export function SculptArchiveIcon({ size = 15, className }: SculptIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path
        d="M6.4 4.2h11.2a2.2 2.2 0 0 1 2.2 2.2v13.8l-7.8-4.4-7.8 4.4V6.4a2.2 2.2 0 0 1 2.2-2.2Z"
        fill="currentColor"
        fillOpacity="0.18"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <path d="M12 8v4.6M9.7 10.3h4.6" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  )
}

/** 雕塑打点书签图标 */
export function SculptMarkIcon({ size = 13, active = false, className }: SculptIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path
        d="M7 4.2h10a1.8 1.8 0 0 1 1.8 1.8v14.2L12 16.4l-6.8 3.8V6A1.8 1.8 0 0 1 7 4.2Z"
        fill="currentColor"
        fillOpacity={active ? 1 : 0.16}
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/** 雕塑缩放适配图标 */
export function SculptFitIcon({ size = 14, className }: SculptIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path
        d="M4.5 9V6.5a2 2 0 0 1 2-2H9M15 4.5h2.5a2 2 0 0 1 2 2V9M19.5 15v2.5a2 2 0 0 1-2 2H15M9 19.5H6.5a2 2 0 0 1-2-2V15"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <rect x="9.2" y="9.2" width="5.6" height="5.6" rx="1.6" fill="currentColor" fillOpacity="0.72" />
    </svg>
  )
}

/** 雕塑参数连线锚点图标 */
export function SculptPlugIcon({ size = 14, active = false, className }: SculptIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <circle
        cx="6.8"
        cy="12"
        r="3.2"
        fill="currentColor"
        fillOpacity={active ? 1 : 0.2}
        stroke="currentColor"
        strokeWidth="1.75"
      />
      <circle
        cx="17.2"
        cy="12"
        r="3.2"
        fill="currentColor"
        fillOpacity={active ? 0.85 : 0.14}
        stroke="currentColor"
        strokeWidth="1.75"
      />
      <path d="M10 12h4" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
    </svg>
  )
}

/** 雕塑分组框图标 */
export function SculptGroupIcon({ size = 14, className }: SculptIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <rect
        x="3.5"
        y="4.5"
        width="17"
        height="15"
        rx="4"
        fill="currentColor"
        fillOpacity="0.12"
        stroke="currentColor"
        strokeWidth="1.7"
      />
      <rect x="6.5" y="8" width="4.8" height="4.8" rx="1.5" fill="currentColor" fillOpacity="0.86" />
      <rect x="12.7" y="11.2" width="4.8" height="4.8" rx="1.5" fill="currentColor" fillOpacity="0.54" />
    </svg>
  )
}

/** 雕塑关闭叉号 */
export function SculptCloseIcon({ size = 14, className }: SculptIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path d="M6.8 6.8 17.2 17.2M17.2 6.8 6.8 17.2" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
    </svg>
  )
}

/** 雕塑对勾 */
export function SculptCheckIcon({ size = 14, className }: SculptIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path d="m5.5 12.6 4.4 4.4 8.6-9.4" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/** 雕塑复制双叠卡片 */
export function SculptCopyIcon({ size = 14, className }: SculptIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <rect x="8.2" y="8.2" width="11.6" height="11.6" rx="3" fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth="1.7" />
      <path d="M15.4 8.2V6.4a2.4 2.4 0 0 0-2.4-2.4H6.4A2.4 2.4 0 0 0 4 6.4V13a2.4 2.4 0 0 0 2.4 2.4h1.8" stroke="currentColor" strokeWidth="1.7" strokeOpacity="0.6" />
    </svg>
  )
}

/** 雕塑滑块调参图标 */
export function SculptSlidersIcon({ size = 14, className }: SculptIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path d="M4.5 7.5h15M4.5 16.5h15" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeOpacity="0.45" />
      <circle cx="9.2" cy="7.5" r="2.7" fill="currentColor" />
      <circle cx="15" cy="16.5" r="2.7" fill="currentColor" />
    </svg>
  )
}

/** 雕塑搜索镜 */
export function SculptSearchIcon({ size = 14, className }: SculptIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <circle cx="10.8" cy="10.8" r="6.4" fill="currentColor" fillOpacity="0.1" stroke="currentColor" strokeWidth="1.85" />
      <path d="m15.6 15.6 4.1 4.1" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
    </svg>
  )
}

/** 直观四向移动 / 画布拖拽图标（一眼可读：上下左右箭头放射） */
export function SculptPanMoveIcon({ size = 17, className }: SculptIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path
        d="M12 3.2v17.6M3.2 12h17.6"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M9.2 6.2 12 3.2l2.8 3M9.2 17.8 12 20.8l2.8-3M6.2 9.2 3.2 12l3 2.8M17.8 9.2 20.8 12l-3 2.8"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/** 扁平化纯白实心图片模态标记 */
export function FlatImageModIcon({ size = 14, className }: SculptIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M5.2 3.6h13.6A2.6 2.6 0 0 1 21.4 6.2v11.6a2.6 2.6 0 0 1-2.6 2.6H5.2a2.6 2.6 0 0 1-2.6-2.6V6.2a2.6 2.6 0 0 1 2.6-2.6Zm3.4 4.1a1.9 1.9 0 1 0 0 3.8 1.9 1.9 0 0 0 0-3.8Zm-3.6 9.8h14l-4.5-6.2a.9.9 0 0 0-1.45 0l-2.65 3.65-1.55-1.95a.9.9 0 0 0-1.42.02L5 17.5Z"
      />
    </svg>
  )
}

/** 扁平化纯白实心视频模态标记 */
export function FlatVideoModIcon({ size = 14, className }: SculptIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <rect x="2.4" y="5.4" width="13.4" height="13.2" rx="3" />
      <path d="M17 9.6 21.1 7.1a1 1 0 0 1 1.5.86v8.08a1 1 0 0 1-1.5.86L17 14.4V9.6Z" />
    </svg>
  )
}

/** 扁平化纯白实心音频模态标记 */
export function FlatAudioModIcon({ size = 14, className }: SculptIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <rect x="3.5" y="9.5" width="2.6" height="5" rx="1.3" />
      <rect x="8.1" y="5.5" width="2.6" height="13" rx="1.3" />
      <rect x="12.7" y="3.5" width="2.6" height="17" rx="1.3" />
      <rect x="17.3" y="7.8" width="2.6" height="8.4" rx="1.3" />
    </svg>
  )
}

/** 扁平化实心文档/文本模态标记（配合外层颜色类呈现橘黄色） */
export function FlatDocumentModIcon({ size = 14, className }: SculptIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M6.4 2.8h7.1a2 2 0 0 1 1.42.59l4.29 4.29a2 2 0 0 1 .59 1.42v9.5a2.6 2.6 0 0 1-2.6 2.6H6.4a2.6 2.6 0 0 1-2.6-2.6V5.4a2.6 2.6 0 0 1 2.6-2.6ZM7.8 9.2a.95.95 0 0 0 0 1.9h8.4a.95.95 0 1 0 0-1.9H7.8Zm0 3.7a.95.95 0 0 0 0 1.9h8.4a.95.95 0 1 0 0-1.9H7.8Zm0 3.7a.95.95 0 0 0 0 1.9h5.2a.95.95 0 1 0 0-1.9H7.8Z"
      />
    </svg>
  )
}

/** 雕塑方向小箭头（支持上下左右旋转） */
export function SculptChevronIcon({
  size = 13,
  dir = 'down',
  className,
}: SculptIconProps & { dir?: 'up' | 'down' | 'left' | 'right' }) {
  const rot = dir === 'up' ? 180 : dir === 'left' ? 90 : dir === 'right' ? -90 : 0
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={className}
      style={{ transform: rot ? `rotate(${rot}deg)` : undefined, transition: 'transform 180ms cubic-bezier(0.22,1,0.36,1)' }}
    >
      <path d="m6.8 9.4 5.2 5.4 5.2-5.4" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/** 局部编辑 · 雕塑涂抹画笔（圆润饱满刷头 + 流畅墨迹弧带） */
export function SculptMaskBrushIcon({ size = 14, className }: SculptIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      {/* 柔和涂抹光带 */}
      <path
        d="M4.2 18.8c1.9.9 4.5.7 6.3-.6 1.2-.85 1.8-2.05 1.5-3.15-.25-.95-1.15-1.55-2.1-1.45-1.45.15-2.25 1.3-3.1 2.25-.95 1.05-2.1 1.6-2.8 1.95-.45.22-.35.78.2 1Z"
        fill="currentColor"
        fillOpacity="0.34"
      />
      {/* 雕塑笔杆与斜切金属套箍 */}
      <path
        d="M19.55 4.45a2.1 2.1 0 0 0-2.97 0l-6.6 6.6a1.4 1.4 0 0 0-.34.57l-.72 2.48a.75.75 0 0 0 .93.93l2.48-.72a1.4 1.4 0 0 0 .57-.34l6.65-6.55a2.1 2.1 0 0 0 0-2.97Z"
        fill="currentColor"
      />
      <path
        d="M13.7 7.35 16.65 10.3"
        stroke="currentColor"
        strokeOpacity="0.35"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  )
}

/** 局部编辑 · 光学电影取景框选（精密 L 型四角标 + 内层通透选区面） */
export function SculptMarqueeBoxIcon({ size = 14, className }: SculptIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      {/* 内层通透选区面 */}
      <rect x="6.5" y="6.5" width="11" height="11" rx="2.4" fill="currentColor" fillOpacity="0.22" />
      {/* 四角精密 L 型取景角标 */}
      <path
        d="M4.2 9V6.8A2.6 2.6 0 0 1 6.8 4.2H9M15 4.2h2.2a2.6 2.6 0 0 1 2.6 2.6V9M19.8 15v2.2a2.6 2.6 0 0 1-2.6 2.6H15M9 19.8H6.8a2.6 2.6 0 0 1-2.6-2.6V15"
        stroke="currentColor"
        strokeWidth="2.15"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/** 局部编辑 · 光学靶心标点（外准星环 + 四向刻痕 + 实心高亮微核） */
export function SculptTargetPinIcon({ size = 14, className }: SculptIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <circle cx="12" cy="12" r="7.2" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="1.95" />
      <path
        d="M12 2.8v2.7M12 18.5v2.7M2.8 12h2.7M18.5 12h2.7"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="12" cy="12" r="2.65" fill="currentColor" />
    </svg>
  )
}

/** 局部编辑 · 反选蒙版（外实内透圆角镂空体块） */
export function SculptInvertMaskIcon({ size = 13, className }: SculptIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M5.6 3.6h12.8a2 2 0 0 1 2 2v12.8a2 2 0 0 1-2 2H5.6a2 2 0 0 1-2-2V5.6a2 2 0 0 1 2-2Zm2.8 4.2a1.4 1.4 0 0 0-1.4 1.4v5.6a1.4 1.4 0 0 0 1.4 1.4h7.2a1.4 1.4 0 0 0 1.4-1.4V9.2a1.4 1.4 0 0 0-1.4-1.4H8.4Z"
        fill="currentColor"
      />
      <rect x="8.8" y="9.6" width="6.4" height="4.8" rx="0.9" fill="currentColor" fillOpacity="0.22" />
    </svg>
  )
}
