import { useEffect, useMemo, useRef, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { motion, useMotionValue, useSpring, useTransform, type MotionValue } from 'motion/react'
import { LocateFixed } from 'lucide-react'
import { resolveMediaUrl } from '../../../lib/mediaUrl'
import { mediaAspect } from '../../workspace/mediaRatios'
import { useCanvasGraphStore } from '../stores/canvasGraphStore'
import { useCanvasUiStore } from '../stores/canvasUiStore'
import type { FlowCanvasNode } from '../types'
import { SculptChevronIcon, SculptCloseIcon, SculptPlayIcon } from './FlowSculptIcons'
import VideoInlineScrubber from './VideoInlineScrubber'

const EMPTY_HERO_NODES: ReturnType<typeof useCanvasGraphStore.getState>['nodes'] = []
const STRIP_BASE_H = 42
const STRIP_MAX_VISIBLE = 8

function HeroFilmstripItem({
  item,
  active,
  mouseX,
  onSelect,
}: {
  item: FlowCanvasNode
  active: boolean
  mouseX: MotionValue<number>
  onSelect: () => void
}) {
  const btnRef = useRef<HTMLButtonElement>(null)
  const [natAspect, setNatAspect] = useState<number | null>(null)
  const fallbackAspect = item.params?.ratio ? mediaAspect(item.params.ratio) : 16 / 9
  const aspect = Math.max(0.55, Math.min(2.4, natAspect || fallbackAspect))
  const baseW = Math.max(26, Math.min(96, Math.round(STRIP_BASE_H * aspect)))

  const distance = useTransform(mouseX, (x) => {
    const el = btnRef.current
    if (!el || !Number.isFinite(x)) return 999
    const r = el.getBoundingClientRect()
    return x - (r.left + r.width / 2)
  })
  const rawScale = useTransform(distance, (d) => {
    if (!Number.isFinite(d) || Math.abs(d) > 210) return 1
    return 1 + 0.44 * Math.exp(-(d * d) / (2 * 62 * 62))
  })
  const scale = useSpring(rawScale, { stiffness: 400, damping: 28, mass: 0.5 })
  const y = useTransform(scale, (s) => -(s - 1) * 14)

  const url = resolveMediaUrl(
    item.outputUrl!,
    item.kind === 'IMAGE' ? { w: 320, kind: 'image' } : undefined,
  )

  return (
    <motion.button
      ref={btnRef}
      type="button"
      className={`fc-hero-thumb ${active ? 'is-active' : ''}`}
      style={{ width: baseW, height: STRIP_BASE_H, scale, y }}
      title={item.title}
      aria-label={`切换到 ${item.title}`}
      onClick={(e) => {
        e.stopPropagation()
        onSelect()
      }}
    >
      {item.kind === 'VIDEO' ? (
        <video
          src={url}
          muted
          playsInline
          preload="metadata"
          draggable={false}
          onLoadedMetadata={(e) => {
            const v = e.currentTarget
            if (v.videoWidth > 0 && v.videoHeight > 0) {
              setNatAspect(v.videoWidth / v.videoHeight)
            }
          }}
        />
      ) : (
        <img
          src={url}
          alt={item.title}
          loading="lazy"
          draggable={false}
          onLoad={(e) => {
            const im = e.currentTarget
            if (im.naturalWidth > 0 && im.naturalHeight > 0) {
              setNatAspect(im.naturalWidth / im.naturalHeight)
            }
          }}
        />
      )}
    </motion.button>
  )
}

function HeroFilmstrip({
  items,
  activeId,
  visible,
  onHoverChange,
  onSelect,
}: {
  items: FlowCanvasNode[]
  activeId: string
  visible: boolean
  onHoverChange: (hovering: boolean) => void
  onSelect: (id: string) => void
}) {
  const mouseX = useMotionValue(Number.POSITIVE_INFINITY)
  const visibleItems = useMemo(() => {
    if (items.length <= STRIP_MAX_VISIBLE) return items
    const idx = Math.max(0, items.findIndex((x) => x.id === activeId))
    const half = Math.floor(STRIP_MAX_VISIBLE / 2)
    const start = Math.max(0, Math.min(items.length - STRIP_MAX_VISIBLE, idx - half))
    return items.slice(start, start + STRIP_MAX_VISIBLE)
  }, [items, activeId])

  return (
    <div
      className={`fc-hero-strip-wrap ${visible ? 'is-visible' : ''}`}
      onMouseDown={(e) => e.stopPropagation()}
      onMouseEnter={() => onHoverChange(true)}
      onMouseMove={(e) => mouseX.set(e.clientX)}
      onMouseLeave={() => {
        mouseX.set(Number.POSITIVE_INFINITY)
        onHoverChange(false)
      }}
    >
      <div className="fc-hero-strip" role="listbox" aria-label="切换预览素材">
        {visibleItems.map((item) => (
          <HeroFilmstripItem
            key={item.id}
            item={item}
            active={item.id === activeId}
            mouseX={mouseX}
            onSelect={() => onSelect(item.id)}
          />
        ))}
      </div>
    </div>
  )
}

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
  const [stripActive, setStripActive] = useState(false)
  const [stripHover, setStripHover] = useState(false)
  const stripHideTimerRef = useRef<number | null>(null)

  const nudgeStripVisible = () => {
    setStripActive(true)
    if (stripHideTimerRef.current != null) window.clearTimeout(stripHideTimerRef.current)
    stripHideTimerRef.current = window.setTimeout(() => {
      setStripActive(false)
      stripHideTimerRef.current = null
    }, 1600)
  }

  useEffect(() => {
    return () => {
      if (stripHideTimerRef.current != null) window.clearTimeout(stripHideTimerRef.current)
    }
  }, [])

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
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        closeHeroStage()
      } else if (!isCompareMode && e.key === 'ArrowLeft') {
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
      onMouseMove={nudgeStripVisible}
      onMouseLeave={() => setStripActive(false)}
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
        initial={{ opacity: 0, scale: 0.98 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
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
          className={`fc-hero-scrubber-wrap ${queue.length >= 2 ? 'is-docked-left' : ''}`}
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

      {queue.length >= 2 && (
        <HeroFilmstrip
          items={queue}
          activeId={node.id}
          visible={stripActive || stripHover}
          onHoverChange={setStripHover}
          onSelect={(id) => openHeroPreview(id, queue.map((x) => x.id))}
        />
      )}
    </motion.div>
  )
}
