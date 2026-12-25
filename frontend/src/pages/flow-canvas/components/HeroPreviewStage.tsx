import { useEffect, useMemo, useRef } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { motion } from 'motion/react'
import { LocateFixed } from 'lucide-react'
import { resolveMediaUrl } from '../../../lib/mediaUrl'
import { useCanvasGraphStore } from '../stores/canvasGraphStore'
import { useCanvasUiStore } from '../stores/canvasUiStore'
import { SculptChevronIcon, SculptCloseIcon, SculptPlayIcon } from './FlowSculptIcons'
import VideoInlineScrubber from './VideoInlineScrubber'

const EMPTY_HERO_NODES: ReturnType<typeof useCanvasGraphStore.getState>['nodes'] = []

/**
 * 统一影院审片台（单镜全屏 + 2~4 画面跨区纯净并排对比）：
 * - 单镜模式：支持 ← / → 按空间序极速切镜，极简纯白关闭圆钮；
 * - 并排模式：不改动主画布任何节点坐标，纯净并排审看 2~4 个分散画面，支持同步重播与双击单镜放大。
 */
export default function HeroPreviewStage() {
  const {
    heroPreviewNodeId,
    heroPreviewQueueIds,
    heroCompareNodeIds,
    openHeroPreview,
    closeHeroStage,
    setBrightVideoUnderDock,
  } = useCanvasUiStore(
    useShallow((s) => ({
      heroPreviewNodeId: s.heroPreviewNodeId,
      heroPreviewQueueIds: s.heroPreviewQueueIds,
      heroCompareNodeIds: s.heroCompareNodeIds,
      openHeroPreview: s.openHeroPreview,
      closeHeroStage: s.closeHeroStage,
      setBrightVideoUnderDock: s.setBrightVideoUnderDock,
    })),
  )
  const heroOpen = Boolean(heroPreviewNodeId) || heroCompareNodeIds.length >= 2
  const { nodes, setSelectedIds, requestCamera } = useCanvasGraphStore(
    useShallow((s) => ({
      nodes: heroOpen ? s.nodes : EMPTY_HERO_NODES,
      setSelectedIds: s.setSelectedIds,
      requestCamera: s.requestCamera,
    })),
  )
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const compareVideosRef = useRef<Map<string, HTMLVideoElement>>(new Map())

  const replayCompareVideos = () => {
    for (const v of compareVideosRef.current.values()) {
      v.currentTime = 0
      void v.play().catch(() => {})
    }
  }

  const compareNodes = useMemo(() => {
    if (heroCompareNodeIds.length < 2) return []
    const byId = new Map(nodes.map((n) => [n.id, n]))
    return heroCompareNodeIds
      .map((id) => byId.get(id))
      .filter((n): n is NonNullable<typeof n> => Boolean(n && n.outputUrl))
  }, [heroCompareNodeIds, nodes])

  const isCompareMode = compareNodes.length >= 2

  const queue = useMemo(() => {
    const byId = new Map(nodes.map((n) => [n.id, n]))
    if (heroPreviewQueueIds.length >= 2) {
      const explicit = heroPreviewQueueIds
        .map((id) => byId.get(id))
        .filter((n): n is NonNullable<typeof n> => Boolean(n && n.outputUrl))
      if (explicit.length >= 2) return explicit
    }
    return nodes
      .filter((n) => Boolean(n.outputUrl) && (n.kind === 'IMAGE' || n.kind === 'VIDEO'))
      .sort((a, b) => Math.round(a.y / 260) - Math.round(b.y / 260) || a.x - b.x)
  }, [nodes, heroPreviewQueueIds])

  const node = !isCompareMode && heroPreviewNodeId ? nodes.find((n) => n.id === heroPreviewNodeId) : null
  const curIdx = node ? queue.findIndex((x) => x.id === node.id) : -1

  const stepQueue = (delta: number) => {
    if (queue.length < 2 || curIdx < 0) return
    const next = queue[(curIdx + delta + queue.length) % queue.length]
    if (next) openHeroPreview(next.id, queue.map((x) => x.id))
  }

  useEffect(() => {
    if (!heroPreviewNodeId && !isCompareMode) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeHeroStage()
      else if (!isCompareMode && e.key === 'ArrowLeft') {
        e.preventDefault()
        stepQueue(-1)
      } else if (!isCompareMode && e.key === 'ArrowRight') {
        e.preventDefault()
        stepQueue(1)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [heroPreviewNodeId, isCompareMode, curIdx, queue, closeHeroStage])

  useEffect(() => {
    const hasVideo = Boolean(
      (node && node.kind === 'VIDEO') ||
        (isCompareMode && compareNodes.some((n) => n.kind === 'VIDEO')),
    )
    setBrightVideoUnderDock(hasVideo)
    return () => setBrightVideoUnderDock(false)
  }, [node, isCompareMode, compareNodes, setBrightVideoUnderDock])

  // 并排纯净审看模式（2~4 画面）
  if (isCompareMode) {
    const videoCount = compareNodes.filter((n) => n.kind === 'VIDEO').length
    return (
      <motion.div
        className="fc-hero-stage"
        role="dialog"
        aria-label="并排审看"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) closeHeroStage()
        }}
      >
        <div className="fc-hero-top-acts">
          {videoCount >= 2 && (
            <button
              type="button"
              className="fc-hero-round-btn"
              title="同步播放"
              aria-label="同步播放"
              onClick={replayCompareVideos}
            >
              <SculptPlayIcon size={14} />
            </button>
          )}
          <button
            type="button"
            className="fc-hero-round-btn"
            aria-label="返回画布"
            onClick={closeHeroStage}
          >
            <SculptCloseIcon size={16} />
          </button>
        </div>

        <motion.div
          className={`fc-hero-compare-grid ${compareNodes.length <= 2 ? 'is-two' : 'is-quad'}`}
          initial={{ opacity: 0, scale: 0.97 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          {compareNodes.map((item) => {
            const url = resolveMediaUrl(item.outputUrl!)
            return (
              <figure
                key={item.id}
                className="fc-hero-compare-cell"
                onDoubleClick={() =>
                  openHeroPreview(item.id, compareNodes.map((x) => x.id))
                }
              >
                <div className="fc-hero-compare-frame">
                  {item.kind === 'VIDEO' ? (
                    <video
                      ref={(el) => {
                        if (el) compareVideosRef.current.set(item.id, el)
                        else compareVideosRef.current.delete(item.id)
                      }}
                      src={url}
                      autoPlay
                      loop
                      muted
                      playsInline
                    />
                  ) : (
                    <img src={url} alt={item.title} />
                  )}
                </div>
                <figcaption className="fc-hero-compare-cap">{item.title}</figcaption>
              </figure>
            )
          })}
        </motion.div>
      </motion.div>
    )
  }

  if (!node || !node.outputUrl) return null
  const url = resolveMediaUrl(node.outputUrl)

  return (
    <motion.div
      className="fc-hero-stage"
      role="dialog"
      aria-label={node.title}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) closeHeroStage()
      }}
    >
      <div className="fc-hero-meta-pill">
        <span>{node.title}</span>
        {queue.length >= 2 && curIdx >= 0 && (
          <span className="tabular" style={{ opacity: 0.52, fontFamily: 'var(--fc-font-mono)' }}>
            {curIdx + 1} / {queue.length}
          </span>
        )}
      </div>

      <div className="fc-hero-top-acts">
        <button
          type="button"
          className="fc-hero-round-btn"
          title="定位回画布"
          aria-label="定位回画布"
          onClick={() => {
            const targetId = node.id
            closeHeroStage()
            setSelectedIds([targetId])
            requestCamera({ kind: 'focus', nodeIds: [targetId] })
          }}
        >
          <LocateFixed size={15} strokeWidth={1.9} />
        </button>
        <button
          type="button"
          className="fc-hero-round-btn"
          aria-label="返回画布"
          onClick={closeHeroStage}
        >
          <SculptCloseIcon size={16} />
        </button>
      </div>

      {queue.length >= 2 && (
        <>
          <button
            type="button"
            className="fc-hero-nav is-prev"
            aria-label="上一镜"
            onClick={() => stepQueue(-1)}
          >
            <SculptChevronIcon size={18} dir="left" />
          </button>
          <button
            type="button"
            className="fc-hero-nav is-next"
            aria-label="下一镜"
            onClick={() => stepQueue(1)}
          >
            <SculptChevronIcon size={18} dir="right" />
          </button>
        </>
      )}

      <motion.div
        className="fc-hero-frame"
        key={node.id}
        initial={{ opacity: 0, scale: 0.975 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        {node.kind === 'VIDEO' ? (
          <video
            key={node.id}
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
      </motion.div>

      {node.kind === 'VIDEO' && (
        <div
          style={{ width: 'min(calc(100vw - 96px), calc((100vh - 150px) * 16 / 9))', marginTop: 10 }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <VideoInlineScrubber
            nodeId={node.id}
            videoRef={videoRef}
            markInSec={node.markInSec}
            markOutSec={node.markOutSec}
          />
        </div>
      )}
    </motion.div>
  )
}
