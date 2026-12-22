import { X } from 'lucide-react'
import { useCanvasFlowStore } from '../stores/canvasFlowStore'
import type { FlowVisualSwatch } from '../types'

interface Props {
  onPickSwatch: (swatch: FlowVisualSwatch) => void
}

export default function ClarifySwatchesOverlay({ onPickSwatch }: Props) {
  const { clarifySwatches, setClarifySwatches } = useCanvasFlowStore()
  if (!clarifySwatches || !clarifySwatches.swatches.length) return null

  return (
    <div className="fc-swatch-strip" role="dialog" aria-label="视觉选项澄清">
      <div
        style={{
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <span style={{ fontSize: 13, fontWeight: 600, color: '#ffffff' }}>
          {clarifySwatches.question}（点击或语音说「第几个」）
        </span>
        <button
          type="button"
          className="fc-mini-pill"
          style={{ padding: '0 6px' }}
          onClick={() => setClarifySwatches(null)}
        >
          <X size={12} />
        </button>
      </div>

      <div className="fc-swatch-cards">
        {clarifySwatches.swatches.map((sw) => (
          <button
            key={sw.index}
            type="button"
            className="fc-swatch-card"
            onClick={() => onPickSwatch(sw)}
          >
            <span
              className="fc-candidate-badge"
              style={{ top: 6, right: 6, width: 22, height: 22, fontSize: 11 }}
            >
              {sw.index}
            </span>
            {sw.imageUrl ? (
              <img
                src={sw.imageUrl}
                alt={sw.label}
                style={{ width: '100%', height: 82, objectFit: 'cover', display: 'block' }}
              />
            ) : (
              <div
                className="fc-swatch-fill"
                style={{ background: sw.colorHex || '#3f3f46' }}
              />
            )}
            <div className="fc-swatch-label">{sw.label}</div>
          </button>
        ))}
      </div>
    </div>
  )
}
