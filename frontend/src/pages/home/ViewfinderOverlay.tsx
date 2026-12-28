import { memo } from 'react'
import type { ViewfinderOverlayType } from './homeData'

/**
 * 纯黑白电影暗房光学取景器几何辅助线（0.5px 纤细纯白 SVG，仅卡片 Hover 时淡入）
 */
const ViewfinderOverlay = memo(function ViewfinderOverlay({
  type,
}: {
  type?: ViewfinderOverlayType
}) {
  if (!type) return null

  const stroke = 'rgba(255, 255, 255, 0.82)'
  const softStroke = 'rgba(255, 255, 255, 0.42)'

  return (
    <svg
      className="fh-arm-vf-svg"
      viewBox="0 0 160 90"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {type === 'thirds' && (
        <>
          <line x1="53.3" y1="0" x2="53.3" y2="90" stroke={stroke} strokeWidth="0.7" />
          <line x1="106.7" y1="0" x2="106.7" y2="90" stroke={stroke} strokeWidth="0.7" />
          <line x1="0" y1="30" x2="160" y2="30" stroke={stroke} strokeWidth="0.7" />
          <line x1="0" y1="60" x2="160" y2="60" stroke={stroke} strokeWidth="0.7" />
          <circle cx="53.3" cy="30" r="2.4" fill="none" stroke={stroke} strokeWidth="0.8" />
          <circle cx="106.7" cy="30" r="2.4" fill="none" stroke={stroke} strokeWidth="0.8" />
          <circle cx="53.3" cy="60" r="2.4" fill="none" stroke={stroke} strokeWidth="0.8" />
          <circle cx="106.7" cy="60" r="2.4" fill="none" stroke={stroke} strokeWidth="0.8" />
        </>
      )}

      {type === 'golden-spiral' && (
        <>
          <line x1="99" y1="0" x2="99" y2="90" stroke={softStroke} strokeWidth="0.6" strokeDasharray="2 2" />
          <line x1="99" y1="55.6" x2="160" y2="55.6" stroke={softStroke} strokeWidth="0.6" strokeDasharray="2 2" />
          <path
            d="M 0 90 A 90 90 0 0 1 90 0 M 90 0 A 55.6 55.6 0 0 1 145.6 55.6 A 34.4 34.4 0 0 1 111.2 90 A 21.2 21.2 0 0 1 90 68.8 A 13.1 13.1 0 0 1 103.1 55.6"
            fill="none"
            stroke={stroke}
            strokeWidth="0.8"
          />
          <circle cx="103.1" cy="55.6" r="2.2" fill="none" stroke={stroke} strokeWidth="0.8" />
        </>
      )}

      {type === 'center-cross' && (
        <>
          <line x1="80" y1="16" x2="80" y2="36" stroke={stroke} strokeWidth="0.75" />
          <line x1="80" y1="54" x2="80" y2="74" stroke={stroke} strokeWidth="0.75" />
          <line x1="56" y1="45" x2="71" y2="45" stroke={stroke} strokeWidth="0.75" />
          <line x1="89" y1="45" x2="104" y2="45" stroke={stroke} strokeWidth="0.75" />
          <circle cx="80" cy="45" r="9" fill="none" stroke={stroke} strokeWidth="0.75" />
          <circle cx="80" cy="45" r="1.5" fill={stroke} />
        </>
      )}

      {type === 'symmetry-axis' && (
        <>
          <line x1="80" y1="0" x2="80" y2="90" stroke={stroke} strokeWidth="0.8" strokeDasharray="3 2.5" />
          <line x1="0" y1="45" x2="160" y2="45" stroke={softStroke} strokeWidth="0.6" strokeDasharray="2 3" />
          <rect x="44" y="18" width="72" height="54" fill="none" stroke={softStroke} strokeWidth="0.65" />
        </>
      )}

      {type === 'one-point' && (
        <>
          <line x1="0" y1="0" x2="80" y2="45" stroke={stroke} strokeWidth="0.7" />
          <line x1="160" y1="0" x2="80" y2="45" stroke={stroke} strokeWidth="0.7" />
          <line x1="0" y1="90" x2="80" y2="45" stroke={stroke} strokeWidth="0.7" />
          <line x1="160" y1="90" x2="80" y2="45" stroke={stroke} strokeWidth="0.7" />
          <line x1="0" y1="45" x2="160" y2="45" stroke={softStroke} strokeWidth="0.6" strokeDasharray="2 2.5" />
          <circle cx="80" cy="45" r="3" fill="none" stroke={stroke} strokeWidth="0.85" />
        </>
      )}

      {type === 'two-point' && (
        <>
          <line x1="0" y1="45" x2="160" y2="45" stroke={softStroke} strokeWidth="0.6" strokeDasharray="2 2.5" />
          <line x1="14" y1="45" x2="112" y2="8" stroke={stroke} strokeWidth="0.7" />
          <line x1="14" y1="45" x2="112" y2="82" stroke={stroke} strokeWidth="0.7" />
          <line x1="146" y1="45" x2="54" y2="8" stroke={stroke} strokeWidth="0.7" />
          <line x1="146" y1="45" x2="54" y2="82" stroke={stroke} strokeWidth="0.7" />
          <circle cx="14" cy="45" r="2.2" fill="none" stroke={stroke} strokeWidth="0.8" />
          <circle cx="146" cy="45" r="2.2" fill="none" stroke={stroke} strokeWidth="0.8" />
        </>
      )}

      {type === 'diagonal' && (
        <>
          <line x1="0" y1="90" x2="160" y2="0" stroke={stroke} strokeWidth="0.8" />
          <line x1="0" y1="0" x2="160" y2="90" stroke={softStroke} strokeWidth="0.6" strokeDasharray="3 3" />
          <circle cx="80" cy="45" r="2.6" fill="none" stroke={stroke} strokeWidth="0.8" />
        </>
      )}

      {type === 'triangle' && (
        <>
          <polygon points="80,14 26,78 134,78" fill="none" stroke={stroke} strokeWidth="0.8" />
          <circle cx="80" cy="14" r="2.2" fill="none" stroke={stroke} strokeWidth="0.8" />
          <circle cx="26" cy="78" r="2.2" fill="none" stroke={stroke} strokeWidth="0.8" />
          <circle cx="134" cy="78" r="2.2" fill="none" stroke={stroke} strokeWidth="0.8" />
        </>
      )}

      {type === 'frame-in-frame' && (
        <>
          <rect x="20" y="12" width="120" height="66" fill="none" stroke={stroke} strokeWidth="0.75" />
          <rect x="42" y="24" width="76" height="42" fill="none" stroke={softStroke} strokeWidth="0.7" strokeDasharray="2.5 2" />
        </>
      )}

      {type === 'short-side' && (
        <>
          <line x1="34" y1="0" x2="34" y2="90" stroke={stroke} strokeWidth="0.8" />
          <line x1="34" y1="45" x2="10" y2="45" stroke={stroke} strokeWidth="0.8" />
          <polyline points="15,41 10,45 15,49" fill="none" stroke={stroke} strokeWidth="0.8" />
          <rect x="44" y="16" width="104" height="58" fill="none" stroke={softStroke} strokeWidth="0.65" strokeDasharray="3 2.5" />
        </>
      )}

      {type === 'lead-room' && (
        <>
          <line x1="48" y1="0" x2="48" y2="90" stroke={softStroke} strokeWidth="0.7" strokeDasharray="2 2" />
          <circle cx="48" cy="42" r="3" fill="none" stroke={stroke} strokeWidth="0.8" />
          <line x1="56" y1="42" x2="132" y2="42" stroke={stroke} strokeWidth="0.8" />
          <polyline points="126,38 132,42 126,46" fill="none" stroke={stroke} strokeWidth="0.8" />
        </>
      )}

      {type === 'shot-scale-guide' && (
        <>
          <rect x="14" y="10" width="132" height="70" fill="none" stroke={softStroke} strokeWidth="0.65" strokeDasharray="3 3" />
          <line x1="14" y1="10" x2="24" y2="10" stroke={stroke} strokeWidth="1" />
          <line x1="14" y1="10" x2="14" y2="20" stroke={stroke} strokeWidth="1" />
          <line x1="146" y1="10" x2="136" y2="10" stroke={stroke} strokeWidth="1" />
          <line x1="146" y1="10" x2="146" y2="20" stroke={stroke} strokeWidth="1" />
          <line x1="14" y1="80" x2="24" y2="80" stroke={stroke} strokeWidth="1" />
          <line x1="14" y1="80" x2="14" y2="70" stroke={stroke} strokeWidth="1" />
          <line x1="146" y1="80" x2="136" y2="80" stroke={stroke} strokeWidth="1" />
          <line x1="146" y1="80" x2="146" y2="70" stroke={stroke} strokeWidth="1" />
        </>
      )}
    </svg>
  )
})

export default ViewfinderOverlay
