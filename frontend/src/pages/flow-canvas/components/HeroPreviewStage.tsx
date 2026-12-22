import { useEffect, useRef } from 'react'
import { LayoutGrid } from 'lucide-react'
import { resolveMediaUrl } from '../../../lib/mediaUrl'
import { useCanvasGraphStore } from '../stores/canvasGraphStore'
import { useCanvasUiStore } from '../stores/canvasUiStore'
import VideoInlineScrubber from './VideoInlineScrubber'

export default function HeroPreviewStage() {
  const { heroPreviewNodeId, openHeroPreview, setBrightVideoUnderDock } = useCanvasUiStore()
  const { nodes } = useCanvasGraphStore()
  const videoRef = useRef<HTMLVideoElement | null>(null)

  const node = heroPreviewNodeId ? nodes.find((n) => n.id === heroPreviewNodeId) : null

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && heroPreviewNodeId) openHeroPreview(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [heroPreviewNodeId, openHeroPreview])

  useEffect(() => {
    setBrightVideoUnderDock(Boolean(node && node.kind === 'VIDEO'))
    return () => setBrightVideoUnderDock(false)
  }, [node, setBrightVideoUnderDock])

  if (!node || !node.outputUrl) return null
  const url = resolveMediaUrl(node.outputUrl)

  return (
    <div className="fc-hero-stage" role="dialog" aria-label={`全屏预览 ${node.title}`}>
      <button
        type="button"
        className="fc-hero-exit"
        onClick={() => openHeroPreview(null)}
      >
        <LayoutGrid size={14} />
        <span>查看画布工作流</span>
      </button>

      <div className="fc-hero-frame">
        {node.kind === 'VIDEO' ? (
          <video
            ref={videoRef}
            src={url}
            autoPlay
            loop
            playsInline
            controls={false}
          />
        ) : (
          <img src={url} alt={node.title} />
        )}
      </div>

      {node.kind === 'VIDEO' && (
        <div style={{ width: 'min(calc(100vw - 96px), calc((100dvh - 150px) * 16 / 9))', marginTop: 10 }}>
          <VideoInlineScrubber
            nodeId={node.id}
            videoRef={videoRef}
            markInSec={node.markInSec}
            markOutSec={node.markOutSec}
          />
        </div>
      )}
    </div>
  )
}
