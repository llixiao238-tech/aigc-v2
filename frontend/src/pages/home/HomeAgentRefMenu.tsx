import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, MotionConfig, motion } from 'motion/react'
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Plus,
  Search,
  X,
} from 'lucide-react'
import { getFixedViewport } from '../workspace/menuPosition'
import { resolveMediaUrl } from '../../lib/mediaUrl'
import {
  AGENT_REF_MAP,
  AGENT_REF_PRESETS,
  CINEMA_DIMENSION_MAP,
  CINEMA_DIMENSIONS,
  STYLE_TIER_MAP,
  type AgentRefGroupKey,
  type AgentRefPreset,
  type CinemaDimensionKey,
  type ColorFilterTags,
  type StyleTierKey,
} from './agentRefData'
import type { HomeUserRef } from './homeData'
import ViewfinderOverlay from './ViewfinderOverlay'
import {
  evictVideoElement,
  setHomeFeedVideosPaused,
  useVideoLoadSlot,
  useVideoPlaybackSlot,
} from './videoLoadSlot'

interface HomeAgentRefMenuProps {
  open: boolean
  activeGroup?: AgentRefGroupKey
  onGroupChange?: (group: AgentRefGroupKey) => void
  initialDetailPresetId: string | null
  selectedIds: string[]
  onTogglePreset: (id: string) => void
  userRefUrls?: Set<string>
  onToggleDemoAsUserRef?: (ref: HomeUserRef) => void
  /** 当前底部输入框选中的模型模态，用于在静态生图模式下对动态运镜/剪辑词给出轻提示 */
  currentModality?: 'image' | 'video'
  onClose: () => void
}

type RailSelection = 'all' | CinemaDimensionKey
type TierFilter = 'all' | StyleTierKey
type ColorAxisKey = keyof ColorFilterTags
type ColorFilterState = Record<ColorAxisKey, 0 | 1 | 2 | 3 | 4>

interface RailItem {
  key: RailSelection
  code: string
  label: string
  en: string
  hint: string
}

const RAIL_ITEMS: RailItem[] = [
  {
    key: 'all',
    code: '00',
    label: '全部',
    en: 'ALL',
    hint: '覆盖 10 大影视专业维度的完整镜头与美学词库',
  },
  ...CINEMA_DIMENSIONS.map((d) => ({
    key: d.key as RailSelection,
    code: d.code,
    label: d.label,
    en: d.en,
    hint: d.hint,
  })),
]

const RAIL_INDEX_MAP = new Map<RailSelection, number>(RAIL_ITEMS.map((item, i) => [item.key, i]))

const TIER_OPTIONS: Array<{ key: TierFilter; label: string }> = [
  { key: 'all', label: '全部' },
  { key: 'basic', label: '基础' },
  { key: 'mixed', label: '混合' },
]

const COLOR_AXES: Array<{
  key: ColorAxisKey
  label: string
  stops: [string, string, string, string, string]
}> = [
  { key: 'temp', label: '色温倾向', stops: ['不限', '极冷凛冽', '清冷微青', '冷暖对冲', '暖金炽热'] },
  { key: 'contrast', label: '明暗反差', stops: ['不限', '高明清透', '柔和哑光', '均衡自然', '深黑强反差'] },
  { key: 'chroma', label: '色彩浓度', stops: ['不限', '无彩单色', '克制限色', '饱满浓郁', '高纯绚烂'] },
  { key: 'stylization', label: '成像风格', stops: ['不限', '写实原色', '银盐胶片', '复古印染', '先锋异色'] },
]

const INITIAL_COLOR_FILTER: ColorFilterState = {
  temp: 0,
  contrast: 0,
  chroma: 0,
  stylization: 0,
}

const SPRING_GLIDE = { type: 'spring' as const, stiffness: 380, damping: 34, mass: 0.85 }

function isVideoMediaUrl(url: string): boolean {
  return /\.(mp4|webm|mov)(\?|$)/i.test(url)
}

/**
 * 契约：`/eyecandy-assets/` 与 `/vs-assets/` 下所有 `.mp4` 均配对同前缀 `.poster.webp` 静帧封面；
 * 若静态封面尚未就绪，DemoMedia 会通过 onError 优雅回退到受控 <video> 首帧。
 */
function getVideoPosterUrl(url: string): string | null {
  if (!/^\/(eyecandy-assets|vs-assets)\/.+\.mp4(\?|$)/i.test(url)) return null
  return url.replace(/\.mp4(\?|$)/i, '.poster.webp$1')
}

function getPresetDimensions(preset: Pick<AgentRefPreset, 'dimensions'>): CinemaDimensionKey[] {
  return preset.dimensions && preset.dimensions.length > 0 ? preset.dimensions : ['vfx']
}

function getPresetTier(preset: Pick<AgentRefPreset, 'tier'>): StyleTierKey {
  return preset.tier === 'mixed' ? 'mixed' : 'basic'
}

// 预计算词库小写搜索索引
const PRESET_SEARCH_HAYSTACK = new Map<string, string>(
  AGENT_REF_PRESETS.map((p) => {
    const tierLabel = STYLE_TIER_MAP.get(getPresetTier(p))?.label ?? ''
    const dimLabels = getPresetDimensions(p)
      .map((d) => {
        const meta = CINEMA_DIMENSION_MAP.get(d)
        return meta ? `${meta.label} ${meta.en}` : ''
      })
      .join(' ')
    const subLabel = p.subcatLabel ?? ''
    const hay = `${p.label} ${p.tagline} ${p.summary} ${p.description} ${p.groupLabel} ${subLabel} ${tierLabel} ${dimLabels}`.toLowerCase()
    return [p.id, hay]
  }),
)

/**
 * 复刻画布媒体处理节点 FlowFillSlider 的 0~4 离散填充拖动条
 * - 0 = 不限（width: 0%），1~4 = 25% / 50% / 75% / 100% 填充
 * - 支持按住左右拖动、点击跳档、双击归零回「不限」、键盘方向键微调
 */
const ColorDiscreteSlider = memo(function ColorDiscreteSlider({
  label,
  value,
  stops,
  onChange,
}: {
  label: string
  value: 0 | 1 | 2 | 3 | 4
  stops: [string, string, string, string, string]
  onChange: (next: 0 | 1 | 2 | 3 | 4) => void
}) {
  const trackRef = useRef<HTMLDivElement>(null)
  const [dragging, setDragging] = useState(false)
  const pct = value * 25
  const displayVal = stops[value]

  const resolveStepFromClientX = (clientX: number): 0 | 1 | 2 | 3 | 4 => {
    const el = trackRef.current
    if (!el) return value
    const rect = el.getBoundingClientRect()
    if (!rect.width) return value
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width))
    const raw = Math.round(ratio * 4)
    return Math.max(0, Math.min(4, raw)) as 0 | 1 | 2 | 3 | 4
  }

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    e.stopPropagation()
    e.preventDefault()
    setDragging(true)
    const startVal = resolveStepFromClientX(e.clientX)
    let moved = false
    if (startVal !== value) {
      onChange(startVal)
    }

    const onMove = (ev: MouseEvent) => {
      moved = true
      onChange(resolveStepFromClientX(ev.clientX))
    }
    const onUp = () => {
      setDragging(false)
      if (!moved && startVal === value && value !== 0) {
        // 点击已选中的同一档位时快捷退回「不限」
        onChange(0)
      }
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  return (
    <div
      ref={trackRef}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={4}
      aria-valuenow={value}
      aria-valuetext={displayVal}
      title="拖动或点击切档，双击重置为不限"
      className={`fh-arm-cslider ${dragging ? 'is-dragging' : ''} ${value > 0 ? 'is-active' : ''}`}
      onMouseDown={handleMouseDown}
      onDoubleClick={(e) => {
        e.stopPropagation()
        onChange(0)
      }}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
          e.preventDefault()
          onChange(Math.min(4, value + 1) as 0 | 1 | 2 | 3 | 4)
        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
          e.preventDefault()
          onChange(Math.max(0, value - 1) as 0 | 1 | 2 | 3 | 4)
        }
      }}
    >
      <div className={`fh-arm-cslider-bar ${pct < 6 ? 'is-tiny' : ''}`} style={{ width: `${pct}%` }} aria-hidden="true">
        <span className="fh-arm-cslider-knob" />
      </div>
      <span className="fh-arm-cslider-ticks" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      <span className="fh-arm-cslider-label">{label}</span>
      <span className="fh-arm-cslider-val">{displayVal}</span>
    </div>
  )
})

const DemoMedia = memo(function DemoMedia({
  url,
  alt,
  className,
  ariaHidden,
  scrollRootRef,
  hovered = false,
  priorityMode = 'tile',
  order = 0,
}: {
  url: string
  alt: string
  className?: string
  ariaHidden?: boolean
  scrollRootRef?: RefObject<HTMLDivElement>
  hovered?: boolean
  priorityMode?: 'hero' | 'tile'
  order?: number
}) {
  const isVid = isVideoMediaUrl(url)
  const src = resolveMediaUrl(url)
  const rawPoster = isVid ? getVideoPosterUrl(url) : null
  const posterSrc = rawPoster ? resolveMediaUrl(rawPoster) : null

  const hostRef = useRef<HTMLSpanElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const [inView, setInView] = useState(priorityMode === 'hero')
  const [posterFailed, setPosterFailed] = useState(false)
  const [videoReady, setVideoReady] = useState(false)

  useEffect(() => {
    setPosterFailed(false)
    setVideoReady(false)
  }, [url])

  useEffect(() => {
    if (!isVid) return
    const el = hostRef.current
    if (!el) return
    const io = new IntersectionObserver(
      ([entry]) => {
        setInView(entry.isIntersecting)
      },
      {
        root: scrollRootRef?.current ?? null,
        rootMargin: '40px 0px',
        threshold: 0.05,
      },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [isVid, scrollRootRef])

  const playPriority = priorityMode === 'hero' || hovered ? 0 : 2
  const canPlay = useVideoPlaybackSlot(isVid && inView, playPriority, 'modal', order)
  const canLoad = useVideoLoadSlot(isVid && inView && canPlay, videoReady, playPriority === 0 ? 0 : 3)
  const shouldPlayVideo = isVid && inView && canPlay && (canLoad || videoReady)

  useEffect(() => {
    const vid = videoRef.current
    if (!isVid) return
    if (shouldPlayVideo && vid) {
      vid.play().catch(() => {})
      return () => {
        evictVideoElement(vid)
      }
    }
    if (vid) {
      evictVideoElement(vid)
    }
    setVideoReady(false)
  }, [isVid, shouldPlayVideo, src])

  if (isVid) {
    const showPosterImg = Boolean(posterSrc && !posterFailed)
    const showFallbackMetadataVideo = !showPosterImg && !shouldPlayVideo && inView
    return (
      <span ref={hostRef} className={`fh-arm-media-host ${className || ''}`} aria-hidden={ariaHidden}>
        {showPosterImg && (
          <img
            className="fh-arm-media-el"
            src={posterSrc!}
            alt={alt}
            loading="lazy"
            decoding="async"
            aria-hidden={ariaHidden}
            draggable={false}
            onError={() => setPosterFailed(true)}
          />
        )}
        {shouldPlayVideo ? (
          <video
            ref={videoRef}
            className={`fh-arm-media-el ${showPosterImg ? 'fh-arm-vid-overlay' : ''} ${videoReady || !showPosterImg ? 'is-ready' : ''}`}
            src={src}
            loop
            muted
            playsInline
            preload="none"
            aria-hidden={ariaHidden}
            draggable={false}
            onCanPlay={() => setVideoReady(true)}
            onLoadedData={() => setVideoReady(true)}
          />
        ) : showFallbackMetadataVideo ? (
          <video
            className="fh-arm-media-el"
            src={src}
            muted
            playsInline
            preload="metadata"
            aria-hidden={ariaHidden}
            draggable={false}
          />
        ) : null}
      </span>
    )
  }

  return (
    <img
      className={className}
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      aria-hidden={ariaHidden}
      draggable={false}
    />
  )
})

/** L3 参考素材卡：视口外不挂载媒体 */
const LazyL3DemoCard = memo(function LazyL3DemoCard({
  url,
  alt,
  scrollRootRef,
  order,
}: {
  url: string
  alt: string
  scrollRootRef: RefObject<HTMLDivElement>
  order: number
}) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const [inView, setInView] = useState(false)
  const [hovered, setHovered] = useState(false)

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const io = new IntersectionObserver(
      ([entry]) => setInView(entry.isIntersecting),
      {
        root: scrollRootRef.current ?? null,
        rootMargin: '120px 0px',
        threshold: 0.01,
      },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [scrollRootRef])

  return (
    <div
      ref={wrapRef}
      className="fh-arm-asset-media is-static"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      {inView && (
        <DemoMedia
          url={url}
          alt={alt}
          scrollRootRef={scrollRootRef}
          hovered={hovered}
          order={order}
        />
      )}
    </div>
  )
})

const L2PresetCard = memo(function L2PresetCard({
  preset,
  index,
  isSelected,
  showSwatch,
  showMotionHint,
  scrollRootRef,
  measureRef,
  onOpenDetail,
  onTogglePreset,
}: {
  preset: AgentRefPreset
  index: number
  isSelected: boolean
  showSwatch: boolean
  showMotionHint: boolean
  scrollRootRef: RefObject<HTMLDivElement>
  measureRef?: (node: HTMLDivElement | null) => void
  onOpenDetail: (id: string) => void
  onTogglePreset: (id: string) => void
}) {
  const [hovered, setHovered] = useState(false)
  const coverUrl = preset.demos[0].url

  return (
    <div
      ref={measureRef}
      className={`fh-arm-l2-card ${isSelected ? 'is-selected' : ''} ${showMotionHint ? 'is-motion-hint' : ''}`}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <div className="fh-arm-cover">
        <DemoMedia
          url={coverUrl}
          alt={preset.label}
          scrollRootRef={scrollRootRef}
          hovered={hovered}
          order={index}
        />
        <ViewfinderOverlay type={preset.overlayType} />
        <button
          type="button"
          className="fh-arm-cover-hit"
          aria-label={`查看 ${preset.label} 详细内容`}
          onClick={() => onOpenDetail(preset.id)}
        />
        <span className="fh-arm-cover-veil" aria-hidden="true" />

        {showMotionHint && (
          <span className="fh-arm-motion-tag" title="该技法主要适用于视频模型">
            视频动态
          </span>
        )}

        {isSelected && (
          <span className="fh-arm-selected-mark" aria-hidden="true">
            <Check size={12} strokeWidth={2.8} />
          </span>
        )}

        <button
          type="button"
          className={`fh-arm-center-add ${isSelected ? 'is-selected' : ''}`}
          title={isSelected ? '点击从参考轨移除' : '点击加入风格参考'}
          aria-label={isSelected ? `移除 ${preset.label}` : `加入 ${preset.label}`}
          onClick={(e) => {
            e.stopPropagation()
            onTogglePreset(preset.id)
          }}
        >
          {isSelected ? (
            <Check size={24} strokeWidth={2.5} />
          ) : (
            <Plus size={26} strokeWidth={2} />
          )}
        </button>

        <button
          type="button"
          className="fh-arm-open-btn"
          title="查看详细说明"
          aria-label={`查看 ${preset.label} 详细内容`}
          onClick={(e) => {
            e.stopPropagation()
            onOpenDetail(preset.id)
          }}
        >
          <ArrowUpRight size={16} strokeWidth={2.2} />
        </button>

        {/* 07 色彩专属：底边严格 5 等宽主次光学色带 */}
        {showSwatch && preset.swatch && preset.swatch.length === 5 && (
          <span className="fh-arm-swatch-bar" aria-hidden="true">
            {preset.swatch.map((hex, idx) => (
              <i key={idx} style={{ backgroundColor: hex }} />
            ))}
          </span>
        )}
      </div>

      <div className="fh-arm-l2-label" onClick={() => onOpenDetail(preset.id)}>
        {preset.label}
      </div>
    </div>
  )
})

export default function HomeAgentRefMenu({
  open,
  initialDetailPresetId,
  selectedIds,
  onTogglePreset,
  currentModality = 'video',
  onClose,
}: HomeAgentRefMenuProps) {
  const searchInputRef = useRef<HTMLInputElement>(null)
  const bodyScrollRef = useRef<HTMLDivElement>(null)
  const l2WindowRef = useRef<HTMLDivElement>(null)
  const railScrollRef = useRef<HTMLDivElement>(null)
  const railBtnRefs = useRef<Map<RailSelection, HTMLButtonElement>>(new Map())
  const assetsSectionRef = useRef<HTMLElement>(null)
  const scrollRafRef = useRef<number | null>(null)
  const sampleCardElRef = useRef<HTMLDivElement | null>(null)
  const savedL2ScrollTopRef = useRef(0)

  const [vp, setVp] = useState(() => getFixedViewport())
  const [detailPresetId, setDetailPresetId] = useState<string | null>(initialDetailPresetId)
  const [heroScrolled, setHeroScrolled] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [activeDim, setActiveDim] = useState<RailSelection>('all')
  const [hoveredDim, setHoveredDim] = useState<RailSelection | null>(null)
  const [activeTier, setActiveTier] = useState<TierFilter>('all')
  const [colorFilter, setColorFilter] = useState<ColorFilterState>(INITIAL_COLOR_FILTER)
  const [relatedPage, setRelatedPage] = useState(0)
  const [pinnedIdsSnapshot, setPinnedIdsSnapshot] = useState<string[]>([])

  // L2 固定行窗口化测量状态
  const [l2ScrollTop, setL2ScrollTop] = useState(0)
  const [l2ViewportH, setL2ViewportH] = useState(400)
  const [l2GridWidth, setL2GridWidth] = useState(960)
  const [measuredCardH, setMeasuredCardH] = useState(0)

  const selectedIdsRef = useRef(selectedIds)
  selectedIdsRef.current = selectedIds

  const isColorStudio = activeDim === 'color' && !debouncedQuery
  const hasColorFilter =
    colorFilter.temp > 0 ||
    colorFilter.contrast > 0 ||
    colorFilter.chroma > 0 ||
    colorFilter.stylization > 0

  // 打开词库弹窗时挂起背景首页 Hero/瀑布流视频
  useEffect(() => {
    if (!open) return
    setHomeFeedVideosPaused(true)
    return () => {
      setHomeFeedVideosPaused(false)
    }
  }, [open])

  // 150ms 防抖搜索
  useEffect(() => {
    const trimmed = searchQuery.trim()
    if (!trimmed) {
      setDebouncedQuery('')
      return
    }
    const timer = window.setTimeout(() => {
      setDebouncedQuery(trimmed.toLowerCase())
    }, 150)
    return () => window.clearTimeout(timer)
  }, [searchQuery])

  // 仅在打开、切换标签/层级或修改搜索词时刷新置顶快照；从详情返回或当前页点选时不重排
  useEffect(() => {
    if (!open || detailPresetId) return
    setPinnedIdsSnapshot(selectedIdsRef.current)
  }, [open, activeDim, activeTier, debouncedQuery])

  // 打开时同步目标状态
  useEffect(() => {
    if (!open) return
    setVp(getFixedViewport())
    setDetailPresetId(initialDetailPresetId)
    setSearchOpen(false)
    setSearchQuery('')
    setDebouncedQuery('')
    setActiveDim('all')
    setHoveredDim(null)
    setActiveTier('all')
    setColorFilter(INITIAL_COLOR_FILTER)
    savedL2ScrollTopRef.current = 0
    const onResize = () => setVp(getFixedViewport())
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [open, initialDetailPresetId])

  // 切换标签/层级、色彩推子或搜索词时回到列表顶部
  useEffect(() => {
    savedL2ScrollTopRef.current = 0
    setL2ScrollTop(0)
    if (!detailPresetId && bodyScrollRef.current) {
      bodyScrollRef.current.scrollTop = 0
    }
  }, [
    open,
    activeDim,
    activeTier,
    debouncedQuery,
    colorFilter.temp,
    colorFilter.contrast,
    colorFilter.chroma,
    colorFilter.stylization,
  ])

  // 进入详情页时滚动到详情顶部；从详情页返回列表时恢复之前保存的滚动位置
  useLayoutEffect(() => {
    if (!open) return
    if (detailPresetId) {
      setHeroScrolled(false)
      setRelatedPage(0)
      if (bodyScrollRef.current) {
        bodyScrollRef.current.scrollTop = 0
      }
    } else {
      const targetTop = savedL2ScrollTopRef.current
      setL2ScrollTop(targetTop)
      if (bodyScrollRef.current) {
        bodyScrollRef.current.scrollTop = targetTop
      }
    }
  }, [open, detailPresetId])

  // 移动端或窄屏下，选中标尺刻度时平滑居中落焦
  useEffect(() => {
    if (!open || detailPresetId) return
    const btn = railBtnRefs.current.get(activeDim)
    if (btn && railScrollRef.current && railScrollRef.current.scrollWidth > railScrollRef.current.clientWidth + 4) {
      btn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' })
    }
  }, [open, detailPresetId, activeDim])

  useEffect(() => {
    if (searchOpen) {
      window.setTimeout(() => searchInputRef.current?.focus(), 60)
    }
  }, [searchOpen])

  // 测量 L2 滚动视口高度、网格宽度与首卡真实高度
  useEffect(() => {
    if (!open || detailPresetId) return
    const scroller = bodyScrollRef.current
    const wrap = l2WindowRef.current
    if (!scroller) return

    const syncMetrics = () => {
      if (scroller.clientHeight > 0) setL2ViewportH(scroller.clientHeight)
      if (wrap && wrap.clientWidth > 0) setL2GridWidth(wrap.clientWidth)
      const cardEl = sampleCardElRef.current
      if (cardEl && cardEl.offsetHeight > 0) {
        setMeasuredCardH(cardEl.offsetHeight)
      }
    }

    syncMetrics()
    const ro = new ResizeObserver(syncMetrics)
    ro.observe(scroller)
    if (wrap) ro.observe(wrap)
    if (sampleCardElRef.current) ro.observe(sampleCardElRef.current)
    return () => {
      ro.disconnect()
      if (scrollRafRef.current !== null) {
        window.cancelAnimationFrame(scrollRafRef.current)
        scrollRafRef.current = null
      }
    }
  }, [open, detailPresetId, activeDim, activeTier, isColorStudio])

  // 键盘交互：Escape 逐层返回；L2 非搜索态支持 ← / → 切换维度
  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        if (detailPresetId) {
          setDetailPresetId(null)
        } else if (searchOpen) {
          setSearchOpen(false)
          setSearchQuery('')
          setDebouncedQuery('')
        } else {
          onClose()
        }
        return
      }
      if (!detailPresetId && !searchOpen && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        const target = e.target as HTMLElement | null
        if (target?.closest('input, textarea, [role="slider"]')) return
        e.preventDefault()
        const curIdx = RAIL_INDEX_MAP.get(activeDim) ?? 0
        const nextIdx =
          e.key === 'ArrowRight'
            ? (curIdx + 1) % RAIL_ITEMS.length
            : (curIdx - 1 + RAIL_ITEMS.length) % RAIL_ITEMS.length
        setActiveDim(RAIL_ITEMS[nextIdx].key)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, detailPresetId, searchOpen, activeDim, onClose])

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds])

  const detailPreset = useMemo(
    () => (detailPresetId ? AGENT_REF_MAP.get(detailPresetId) ?? null : null),
    [detailPresetId],
  )

  const extraDemos = useMemo(
    () => (detailPreset ? detailPreset.demos.slice(1) : []),
    [detailPreset],
  )

  // 单素材「基础术语」详情页：优先展示同子类的其他基础术语
  const relatedBasicPresets = useMemo(() => {
    if (!detailPreset || extraDemos.length > 0) return []
    const mySubcat = detailPreset.vsSubcat
    const myDims = getPresetDimensions(detailPreset)
    const sameSubcat = mySubcat
      ? AGENT_REF_PRESETS.filter(
          (p) =>
            p.id !== detailPreset.id &&
            getPresetTier(p) === 'basic' &&
            p.vsSubcat === mySubcat,
        )
      : []
    if (sameSubcat.length > 0) return sameSubcat
    return AGENT_REF_PRESETS.filter((p) => {
      if (p.id === detailPreset.id) return false
      if (getPresetTier(p) !== 'basic') return false
      const pDims = getPresetDimensions(p)
      return myDims.some((d) => pDims.includes(d))
    })
  }, [detailPreset, extraDemos.length])

  const relatedPageSize = 3
  const relatedTotalPages = Math.max(1, Math.ceil(relatedBasicPresets.length / relatedPageSize))
  const safeRelatedPage = Math.min(relatedPage, relatedTotalPages - 1)
  const visibleRelatedBasic = useMemo(
    () =>
      relatedBasicPresets.slice(
        safeRelatedPage * relatedPageSize,
        safeRelatedPage * relatedPageSize + relatedPageSize,
      ),
    [relatedBasicPresets, safeRelatedPage],
  )

  // 按主维度 / 搜索词筛选
  const dimScopedPresets = useMemo(() => {
    const q = debouncedQuery
    return AGENT_REF_PRESETS.filter((p) => {
      if (q) {
        const hay = PRESET_SEARCH_HAYSTACK.get(p.id) || ''
        if (!hay.includes(q)) return false
      }
      if (activeDim !== 'all') {
        if (!getPresetDimensions(p).includes(activeDim)) return false
      }
      return true
    })
  }, [activeDim, debouncedQuery])

  // 当前维度是否定义了二级分组（如构图、镜头有显式分组，景别、机位保持平铺）
  const currentDimHasSubcats = useMemo(() => {
    if (activeDim === 'all') return false
    return dimScopedPresets.some((p) => getPresetTier(p) === 'basic' && Boolean(p.subcatLabel))
  }, [activeDim, dimScopedPresets])

  // 叠加「全部 / 基础 / 混合」与 07 色彩 4×4 推子过滤
  const visiblePresets = useMemo(() => {
    let base =
      activeTier === 'all'
        ? dimScopedPresets
        : dimScopedPresets.filter((p) => getPresetTier(p) === activeTier)

    if (isColorStudio && hasColorFilter) {
      base = base.filter((p) => {
        const cp = p.colorProfile
        if (!cp) return false
        if (colorFilter.temp > 0 && cp.temp !== colorFilter.temp) return false
        if (colorFilter.contrast > 0 && cp.contrast !== colorFilter.contrast) return false
        if (colorFilter.chroma > 0 && cp.chroma !== colorFilter.chroma) return false
        if (colorFilter.stylization > 0 && cp.stylization !== colorFilter.stylization) return false
        return true
      })
    }

    if (pinnedIdsSnapshot.length === 0) return base
    const pinnedSet = new Set(pinnedIdsSnapshot)
    return [...base].sort((a, b) => (pinnedSet.has(a.id) ? 0 : 1) - (pinnedSet.has(b.id) ? 0 : 1))
  }, [dimScopedPresets, activeTier, isColorStudio, hasColorFilter, colorFilter, pinnedIdsSnapshot])

  // 当维度显式定义了二级分组时，以极简章节分隔行展示（07 色彩由左侧 4×4 推子过滤，保持扁平）
  const showSectionedView =
    activeDim !== 'all' &&
    activeDim !== 'color' &&
    activeTier !== 'mixed' &&
    !debouncedQuery &&
    currentDimHasSubcats

  const groupedSections = useMemo(() => {
    if (!showSectionedView) return []
    const sections: Array<{ key: string; title: string; items: AgentRefPreset[] }> = []
    const byKey = new Map<string, { key: string; title: string; items: AgentRefPreset[] }>()
    const mixedBucket: AgentRefPreset[] = []

    for (const p of visiblePresets) {
      if (getPresetTier(p) === 'mixed') {
        mixedBucket.push(p)
        continue
      }
      const key = p.vsSubcat || 'default'
      const title = p.subcatLabel || '基础术语'
      let sec = byKey.get(key)
      if (!sec) {
        sec = { key, title, items: [] }
        byKey.set(key, sec)
        sections.push(sec)
      }
      sec.items.push(p)
    }

    if (mixedBucket.length > 0) {
      sections.push({
        key: 'cross-mixed',
        title: '跨维复合与混合风格',
        items: mixedBucket,
      })
    }
    return sections
  }, [showSectionedView, visiblePresets])

  const handleOpenDetail = useCallback((id: string) => {
    if (bodyScrollRef.current) {
      savedL2ScrollTopRef.current = bodyScrollRef.current.scrollTop
    }
    setDetailPresetId(id)
  }, [])

  const bindSampleCardRef = useCallback((node: HTMLDivElement | null) => {
    sampleCardElRef.current = node
    if (node && node.offsetHeight > 0) {
      setMeasuredCardH((prev) => (Math.abs(prev - node.offsetHeight) > 1 ? node.offsetHeight : prev))
    }
  }, [])

  const handleL2Scroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    const top = e.currentTarget.scrollTop
    if (scrollRafRef.current !== null) return
    scrollRafRef.current = window.requestAnimationFrame(() => {
      scrollRafRef.current = null
      setL2ScrollTop(top)
    })
  }, [])

  if (!open) return null

  const isMobileVp = vp.width <= 767
  const panelW = isMobileVp
    ? Math.max(300, vp.width - 20)
    : Math.min(1060, Math.max(360, vp.width - 56))

  // 列数：07 色彩桌面端切换为 3 列宽卡（左侧有 196px 推子栏），其余为 4 列
  const cols = isMobileVp ? 2 : isColorStudio ? 3 : 4
  const colGap = isMobileVp ? 12 : 14
  const rowGap = isMobileVp ? 12 : 16
  const fallbackGridW = Math.max(
    240,
    panelW - (isMobileVp ? 28 : isColorStudio ? 260 : 48),
  )
  const effectiveGridW = l2GridWidth > 0 ? l2GridWidth : fallbackGridW
  const estCardW = Math.max(80, (effectiveGridW - colGap * (cols - 1)) / cols)
  const estCardH = Math.ceil(estCardW * (9 / 16) + 8 + (isMobileVp ? 19 : 21))
  const cardH = measuredCardH > 40 ? measuredCardH : estCardH
  // 动态计算刚好完整容纳 2 行卡片（含完整名称与底部呼吸留白）的弹窗高度
  const chromeH = isMobileVp ? 136 : 156
  const twoRowPanelH = chromeH + cardH * 2 + rowGap
  const panelH = Math.min(
    Math.max(twoRowPanelH, isColorStudio && !isMobileVp ? 500 : 0),
    Math.max(360, vp.height - (isMobileVp ? 48 : 72)),
  )

  const rowStride = cardH + rowGap
  const totalRows = Math.ceil(visiblePresets.length / cols)
  const totalGridHeight = totalRows > 0 ? totalRows * rowStride - rowGap : 0
  const maxRowsToMount = 7
  const visibleRowSpan = Math.min(maxRowsToMount, Math.ceil(Math.max(320, l2ViewportH) / rowStride) + 2)
  const startRow = Math.max(0, Math.min(Math.max(0, totalRows - 1), Math.floor(l2ScrollTop / rowStride) - 1))
  const endRow = Math.min(totalRows, startRow + visibleRowSpan)
  const startIdx = startRow * cols
  const endIdx = Math.min(visiblePresets.length, endRow * cols)
  const windowedPresets = visiblePresets.slice(startIdx, endIdx)
  const offsetY = startRow * rowStride

  const jumpToTier = (tier: StyleTierKey) => {
    setDetailPresetId(null)
    setActiveDim('all')
    setActiveTier(tier)
  }

  const jumpToDim = (dim: CinemaDimensionKey) => {
    setDetailPresetId(null)
    setActiveDim(dim)
    setActiveTier('all')
  }

  const coverDemo = detailPreset ? detailPreset.demos[0] : null
  const detailTier = detailPreset ? getPresetTier(detailPreset) : 'basic'
  const detailTierMeta = STYLE_TIER_MAP.get(detailTier)
  const detailDims = detailPreset ? getPresetDimensions(detailPreset) : []
  const hasBelowHeroSection = extraDemos.length > 0 || relatedBasicPresets.length > 0
  const exposureKey = `${activeDim}-${activeTier}-${debouncedQuery ? 'q' : 'b'}-${colorFilter.temp}${colorFilter.contrast}${colorFilter.chroma}${colorFilter.stylization}`

  return createPortal(
    <MotionConfig reducedMotion="user">
      <div
        className="fh-portal-root fh-arm-backdrop fh-portal-pop"
        style={{ position: 'fixed', inset: 0, zIndex: 320 }}
        onClick={onClose}
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) {
            e.stopPropagation()
          }
        }}
      >
        <div
          className="fh-portal-pop fh-arm-panel is-flat"
          role="dialog"
          aria-modal="true"
          aria-label="影视风格词库"
          style={{
            width: panelW,
            height: panelH,
          }}
          onClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <div className="fh-arm-main">
            {detailPreset ? (
              <div className="fh-arm-l3-shell">
                <div className="fh-arm-head is-l3 is-overlay">
                  <div className="fh-arm-head-left">
                    <button
                      type="button"
                      className="fh-arm-back-btn"
                      onClick={() => setDetailPresetId(null)}
                    >
                      <ArrowLeft size={14} strokeWidth={2.1} />
                      <span>返回</span>
                    </button>
                  </div>

                  <div className="fh-arm-head-right">
                    <button
                      type="button"
                      className="fh-arm-icon-btn"
                      aria-label="关闭窗口"
                      onClick={onClose}
                    >
                      <X size={16} strokeWidth={2} />
                    </button>
                  </div>
                </div>

                <div
                  ref={bodyScrollRef}
                  className="fh-arm-body is-l3"
                  onScroll={(e) => {
                    setHeroScrolled(e.currentTarget.scrollTop > 24)
                  }}
                >
                  <header className="fh-arm-ed-hero">
                    {coverDemo && (
                      <DemoMedia
                        className="fh-arm-ed-hero-bg"
                        url={coverDemo.url}
                        alt=""
                        ariaHidden
                        scrollRootRef={bodyScrollRef}
                        priorityMode="hero"
                        order={0}
                      />
                    )}
                    <span className="fh-arm-ed-hero-scrim" aria-hidden="true" />
                    <div className="fh-arm-ed-hero-content">
                      <h2 className="fh-arm-ed-title">{detailPreset.label}</h2>

                      <div className="fh-arm-meta-line" aria-label="风格层级与影视维度">
                        {detailTierMeta && (
                          <button
                            type="button"
                            className="fh-arm-meta-link is-tier"
                            title={`查看全部「${detailTierMeta.label}」`}
                            onClick={() => jumpToTier(detailTier)}
                          >
                            {detailTierMeta.label}
                          </button>
                        )}
                        {detailDims.map((dk) => {
                          const meta = CINEMA_DIMENSION_MAP.get(dk)
                          if (!meta) return null
                          return (
                            <span key={dk} className="fh-arm-meta-item">
                              <span className="fh-arm-meta-dot" aria-hidden="true">
                                ·
                              </span>
                              <button
                                type="button"
                                className="fh-arm-meta-link"
                                title={`查看「${meta.label}」全部词条`}
                                onClick={() => jumpToDim(dk)}
                              >
                                {meta.label}
                              </button>
                            </span>
                          )
                        })}
                        {currentModality === 'image' && detailPreset.motionOnly && (
                          <span className="fh-arm-meta-item">
                            <span className="fh-arm-meta-dot" aria-hidden="true">
                              ·
                            </span>
                            <span className="fh-arm-meta-note">适用于动态视频</span>
                          </span>
                        )}
                      </div>

                      {detailPreset.swatch && detailPreset.swatch.length === 5 && (
                        <div className="fh-arm-hero-swatch" aria-label="主次色彩色带">
                          {detailPreset.swatch.map((hex, i) => (
                            <span key={i} style={{ backgroundColor: hex }} title={hex} />
                          ))}
                        </div>
                      )}

                      <p className="fh-arm-ed-desc">{detailPreset.description}</p>
                      <button
                        type="button"
                        className={`fh-arm-hero-apply ${selectedSet.has(detailPreset.id) ? 'is-selected' : ''}`}
                        title={
                          selectedSet.has(detailPreset.id)
                            ? '从参考轨移除此风格'
                            : '将此风格加入参考轨'
                        }
                        onClick={() => onTogglePreset(detailPreset.id)}
                      >
                        {selectedSet.has(detailPreset.id) ? (
                          <>
                            <Check size={16} strokeWidth={2.5} />
                            <span>已选入风格参考</span>
                          </>
                        ) : (
                          <>
                            <Plus size={16} strokeWidth={2.2} />
                            <span>选入风格参考</span>
                          </>
                        )}
                      </button>
                    </div>
                    {hasBelowHeroSection && (
                      <button
                        type="button"
                        className={`fh-arm-scroll-cue ${heroScrolled ? 'is-hidden' : ''}`}
                        aria-label={
                          extraDemos.length > 0 ? '向下滚动查看参考素材' : '向下滚动查看相关基础术语'
                        }
                        onClick={() => {
                          assetsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                        }}
                      >
                        <span className="fh-arm-scroll-bar" aria-hidden="true" />
                      </button>
                    )}
                  </header>

                  {extraDemos.length > 0 ? (
                    <section ref={assetsSectionRef} className="fh-arm-ed-assets" aria-label="更多参考素材">
                      <div className="fh-arm-ed-assets-head">
                        <span className="fh-arm-ed-assets-title">更多参考素材（{extraDemos.length}）</span>
                      </div>

                      <div className="fh-arm-ed-grid is-flat">
                        {extraDemos.map((demo, idx) => (
                          <LazyL3DemoCard
                            key={`${detailPreset.id}-asset-${demo.id}`}
                            url={demo.url}
                            alt={demo.caption}
                            scrollRootRef={bodyScrollRef}
                            order={idx + 1}
                          />
                        ))}
                      </div>
                    </section>
                  ) : relatedBasicPresets.length > 0 ? (
                    <section ref={assetsSectionRef} className="fh-arm-ed-assets" aria-label="相关基础术语">
                      <div className="fh-arm-ed-assets-head">
                        <span className="fh-arm-ed-assets-title">
                          相关基础术语（{relatedBasicPresets.length}）
                        </span>
                        {relatedTotalPages > 1 && (
                          <div className="fh-arm-rel-nav">
                            <button
                              type="button"
                              className="fh-arm-rel-btn"
                              aria-label="上一组相关术语"
                              onClick={() =>
                                setRelatedPage((p) => (p - 1 + relatedTotalPages) % relatedTotalPages)
                              }
                            >
                              <ChevronLeft size={14} strokeWidth={2.2} />
                            </button>
                            <span className="fh-arm-rel-page fh-tabular">
                              {safeRelatedPage + 1} / {relatedTotalPages}
                            </span>
                            <button
                              type="button"
                              className="fh-arm-rel-btn"
                              aria-label="下一组相关术语"
                              onClick={() => setRelatedPage((p) => (p + 1) % relatedTotalPages)}
                            >
                              <ChevronRight size={14} strokeWidth={2.2} />
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="fh-arm-ed-grid is-related-row">
                        {visibleRelatedBasic.map((rp, idx) => (
                          <button
                            key={rp.id}
                            type="button"
                            className="fh-arm-related-card"
                            onClick={() => setDetailPresetId(rp.id)}
                          >
                            <div className="fh-arm-asset-media">
                              <DemoMedia
                                url={rp.demos[0].url}
                                alt={rp.label}
                                scrollRootRef={bodyScrollRef}
                                order={idx + 1}
                              />
                            </div>
                            <span className="fh-arm-related-label">{rp.label}</span>
                          </button>
                        ))}
                      </div>
                    </section>
                  ) : null}
                </div>
              </div>
            ) : (
              <>
                {/* 极简轻盈顶栏 */}
                <div className="fh-arm-deck-head">
                  <div className="fh-arm-deck-left">
                    <span className="fh-arm-term-name">风格库</span>
                    <div className="fh-arm-readout" aria-live="polite">
                      <AnimatePresence mode="popLayout" initial={false}>
                        <motion.span
                          key={visiblePresets.length}
                          className="fh-arm-readout-num fh-tabular"
                          initial={{ opacity: 0, y: 5 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -5 }}
                          transition={{ duration: 0.16, ease: 'easeOut' }}
                        >
                          {visiblePresets.length}
                        </motion.span>
                      </AnimatePresence>
                    </div>
                  </div>

                  <div className="fh-arm-deck-right">
                    <div
                      className="fh-arm-tier-switch"
                      role="radiogroup"
                      aria-label="按基础术语或混合风格筛选"
                    >
                      {TIER_OPTIONS.map((opt) => {
                        const isActive = activeTier === opt.key
                        return (
                          <button
                            key={opt.key}
                            type="button"
                            role="radio"
                            aria-checked={isActive}
                            className={`fh-arm-tier-btn ${isActive ? 'is-active' : ''}`}
                            onClick={() => setActiveTier(opt.key)}
                          >
                            <span>{opt.label}</span>
                            {isActive && (
                              <motion.span
                                layoutId="arm-tier-glow"
                                className="fh-arm-tier-underline"
                                transition={SPRING_GLIDE}
                                aria-hidden="true"
                              />
                            )}
                          </button>
                        )
                      })}
                    </div>

                    <span className="fh-arm-head-sep" aria-hidden="true" />

                    <motion.div
                      className={`fh-arm-optics-search ${searchOpen ? 'is-open' : ''}`}
                      animate={{ width: searchOpen ? (isMobileVp ? 150 : 184) : 30 }}
                      transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                    >
                      <button
                        type="button"
                        className="fh-arm-optics-search-btn"
                        aria-label={searchOpen ? '收起搜索' : '搜索词条'}
                        title="搜索词条"
                        onClick={() => {
                          if (searchOpen && !searchQuery) {
                            setSearchOpen(false)
                          } else if (searchOpen && searchQuery) {
                            searchInputRef.current?.focus()
                          } else {
                            setSearchOpen(true)
                          }
                        }}
                      >
                        <Search size={14} strokeWidth={2} />
                      </button>

                      {searchOpen && (
                        <>
                          <input
                            ref={searchInputRef}
                            type="text"
                            className="fh-arm-optics-search-input"
                            value={searchQuery}
                            placeholder={`搜索 ${AGENT_REF_PRESETS.length} 项…`}
                            onChange={(e) => setSearchQuery(e.target.value)}
                          />
                          <button
                            type="button"
                            className="fh-arm-optics-search-clear"
                            aria-label="清空并收起搜索"
                            onClick={() => {
                              if (searchQuery) {
                                setSearchQuery('')
                                setDebouncedQuery('')
                                searchInputRef.current?.focus()
                              } else {
                                setSearchOpen(false)
                              }
                            }}
                          >
                            <X size={11} strokeWidth={2.4} />
                          </button>
                        </>
                      )}
                    </motion.div>

                    <button
                      type="button"
                      className="fh-arm-icon-btn"
                      aria-label="关闭窗口"
                      onClick={onClose}
                    >
                      <X size={16} strokeWidth={2} />
                    </button>
                  </div>
                </div>

                {/* 轻盈流光导航条：全部 + 10 维影视基础标签 */}
                <div className="fh-arm-rail-wrap">
                  <div
                    ref={railScrollRef}
                    className="fh-arm-rail"
                    role="tablist"
                    aria-label="10 大影视基础标签"
                    onMouseLeave={() => setHoveredDim(null)}
                  >
                    {RAIL_ITEMS.map((item) => {
                      const isActive = activeDim === item.key
                      const isHovered = hoveredDim === item.key

                      return (
                        <button
                          key={item.key}
                          ref={(node) => {
                            if (node) railBtnRefs.current.set(item.key, node)
                            else railBtnRefs.current.delete(item.key)
                          }}
                          type="button"
                          role="tab"
                          aria-selected={isActive}
                          title={item.hint}
                          className={`fh-arm-rail-item ${isActive ? 'is-active' : ''}`}
                          onMouseEnter={() => setHoveredDim(item.key)}
                          onClick={() => setActiveDim(item.key)}
                        >
                          {isHovered && !isActive && (
                            <motion.span
                              layoutId="arm-rail-hover"
                              className="fh-arm-rail-hover"
                              transition={{ type: 'spring', stiffness: 460, damping: 38 }}
                              aria-hidden="true"
                            />
                          )}
                          <span className="fh-arm-rail-text">{item.label}</span>
                          {isActive && (
                            <motion.span
                              layoutId="arm-rail-active"
                              className="fh-arm-rail-bar"
                              transition={SPRING_GLIDE}
                              aria-hidden="true"
                            />
                          )}
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* 二级正文区：07 色彩双栏调音台 / >=24 章节分组视图 / 窗口化极速画廊 */}
                {isColorStudio ? (
                  <div className="fh-arm-color-studio">
                    <aside className="fh-arm-color-mixer" aria-label="色彩直觉筛选">
                      <div className="fh-arm-color-mixer-head">
                        <span className="fh-arm-color-mixer-title">直觉筛选</span>
                        {hasColorFilter && (
                          <button
                            type="button"
                            className="fh-arm-color-reset"
                            onClick={() => setColorFilter(INITIAL_COLOR_FILTER)}
                          >
                            重置
                          </button>
                        )}
                      </div>
                      <div className="fh-arm-cslider-group">
                        {COLOR_AXES.map((axis) => (
                          <ColorDiscreteSlider
                            key={axis.key}
                            label={axis.label}
                            value={colorFilter[axis.key]}
                            stops={axis.stops}
                            onChange={(nextVal) =>
                              setColorFilter((prev) => ({ ...prev, [axis.key]: nextVal }))
                            }
                          />
                        ))}
                      </div>
                    </aside>

                    <div
                      ref={bodyScrollRef}
                      className="fh-arm-body is-color-pane"
                      onScroll={handleL2Scroll}
                    >
                      {visiblePresets.length > 0 ? (
                        <motion.div
                          key={exposureKey}
                          initial={{ opacity: 0.78, y: 4 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                          className="fh-arm-l2-grid is-three-col"
                        >
                          {visiblePresets.map((preset, idx) => (
                            <L2PresetCard
                              key={preset.id}
                              preset={preset}
                              index={idx}
                              isSelected={selectedSet.has(preset.id)}
                              showSwatch
                              showMotionHint={currentModality === 'image' && Boolean(preset.motionOnly)}
                              scrollRootRef={bodyScrollRef}
                              measureRef={idx === 0 ? bindSampleCardRef : undefined}
                              onOpenDetail={handleOpenDetail}
                              onTogglePreset={onTogglePreset}
                            />
                          ))}
                        </motion.div>
                      ) : (
                        <div className="fh-arm-empty">
                          <span>没有同时匹配所选色彩倾向的色卡</span>
                          <button
                            type="button"
                            className="fh-arm-empty-reset"
                            onClick={() => setColorFilter(INITIAL_COLOR_FILTER)}
                          >
                            重置筛选
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div ref={bodyScrollRef} className="fh-arm-body" onScroll={handleL2Scroll}>
                    {visiblePresets.length > 0 ? (
                      showSectionedView ? (
                        <motion.div
                          key={exposureKey}
                          initial={{ opacity: 0.78, y: 4 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                          className="fh-arm-sections-wrap"
                        >
                          {groupedSections.map((sec, sIdx) => (
                            <div key={sec.key} className="fh-arm-section-block">
                              <div className="fh-arm-section-divider">
                                <span className="fh-arm-section-title">{sec.title}</span>
                                <span className="fh-arm-section-count fh-tabular">{sec.items.length}</span>
                                <span className="fh-arm-section-line" aria-hidden="true" />
                              </div>
                              <div className="fh-arm-l2-grid is-flat">
                                {sec.items.map((preset, iIdx) => (
                                  <L2PresetCard
                                    key={preset.id}
                                    preset={preset}
                                    index={sIdx * 12 + iIdx}
                                    isSelected={selectedSet.has(preset.id)}
                                    showSwatch={Boolean(preset.swatch && getPresetDimensions(preset).includes('color'))}
                                    showMotionHint={currentModality === 'image' && Boolean(preset.motionOnly)}
                                    scrollRootRef={bodyScrollRef}
                                    measureRef={sIdx === 0 && iIdx === 0 ? bindSampleCardRef : undefined}
                                    onOpenDetail={handleOpenDetail}
                                    onTogglePreset={onTogglePreset}
                                  />
                                ))}
                              </div>
                            </div>
                          ))}
                        </motion.div>
                      ) : (
                        <div
                          ref={l2WindowRef}
                          className="fh-arm-l2-window"
                          style={{ height: `${totalGridHeight}px` }}
                        >
                          <div
                            className="fh-arm-l2-slice"
                            style={{ transform: `translate3d(0, ${offsetY}px, 0)` }}
                          >
                            <motion.div
                              key={exposureKey}
                              initial={{ opacity: 0.78, y: 4 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                              className="fh-arm-l2-grid is-flat"
                            >
                              {windowedPresets.map((preset, localIdx) => (
                                <L2PresetCard
                                  key={preset.id}
                                  preset={preset}
                                  index={startIdx + localIdx}
                                  isSelected={selectedSet.has(preset.id)}
                                  showSwatch={Boolean(preset.swatch && getPresetDimensions(preset).includes('color'))}
                                  showMotionHint={currentModality === 'image' && Boolean(preset.motionOnly)}
                                  scrollRootRef={bodyScrollRef}
                                  measureRef={localIdx === 0 ? bindSampleCardRef : undefined}
                                  onOpenDetail={handleOpenDetail}
                                  onTogglePreset={onTogglePreset}
                                />
                              ))}
                            </motion.div>
                          </div>
                        </div>
                      )
                    ) : (
                      <div className="fh-arm-empty">
                        <span>当前筛选下暂无词条</span>
                        {(activeDim !== 'all' || activeTier !== 'all' || debouncedQuery) && (
                          <button
                            type="button"
                            className="fh-arm-empty-reset"
                            onClick={() => {
                              setActiveDim('all')
                              setActiveTier('all')
                              setSearchQuery('')
                              setDebouncedQuery('')
                            }}
                          >
                            重置视图
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </MotionConfig>,
    document.body,
  )
}
