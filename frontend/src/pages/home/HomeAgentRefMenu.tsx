import { memo, useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Plus,
  Search,
  SlidersHorizontal,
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
  STYLE_TIERS,
  type AgentRefGroupKey,
  type AgentRefPreset,
  type CinemaDimensionKey,
  type StyleTierKey,
} from './agentRefData'
import type { HomeUserRef } from './homeData'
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
  onClose: () => void
}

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

const FALLBACK_GROUP_DIMS: Record<AgentRefGroupKey, CinemaDimensionKey[]> = {
  lens: ['lens', 'composition'],
  camera: ['movement', 'angle'],
  shutter: ['timeMedium', 'movement'],
  light: ['lighting'],
  tone: ['color', 'lighting'],
  medium: ['timeMedium', 'color'],
}

function getPresetDimensions(preset: { dimensions?: CinemaDimensionKey[]; group: AgentRefGroupKey }): CinemaDimensionKey[] {
  return preset.dimensions && preset.dimensions.length > 0
    ? preset.dimensions
    : FALLBACK_GROUP_DIMS[preset.group]
}

function getPresetTier(preset: { tier?: StyleTierKey }): StyleTierKey {
  return preset.tier === 'basic' ? 'basic' : 'mixed'
}

// 预计算 436 条词库的小写搜索索引，避免每次敲击重新拼接与遍历维度表
const PRESET_SEARCH_HAYSTACK = new Map<string, string>(
  AGENT_REF_PRESETS.map((p) => {
    const tierLabel = STYLE_TIER_MAP.get(getPresetTier(p))?.label ?? ''
    const dimLabels = getPresetDimensions(p)
      .map((d) => CINEMA_DIMENSION_MAP.get(d)?.label ?? '')
      .join(' ')
    const hay = `${p.label} ${p.tagline} ${p.summary} ${p.description} ${p.groupLabel} ${tierLabel} ${dimLabels}`.toLowerCase()
    return [p.id, hay]
  }),
)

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

/** L3 参考素材卡：视口外不挂载媒体（阻断离屏多张动图/视频同时解码） */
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
  scrollRootRef,
  measureRef,
  onOpenDetail,
  onTogglePreset,
}: {
  preset: AgentRefPreset
  index: number
  isSelected: boolean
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
      className={`fh-arm-l2-card ${isSelected ? 'is-selected' : ''}`}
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
        <button
          type="button"
          className="fh-arm-cover-hit"
          aria-label={`查看 ${preset.label} 详细内容`}
          onClick={() => onOpenDetail(preset.id)}
        />
        <span className="fh-arm-cover-veil" aria-hidden="true" />

        {isSelected && (
          <span className="fh-arm-selected-mark" aria-hidden="true">
            <Check size={12} strokeWidth={2.8} />
          </span>
        )}

        <button
          type="button"
          className={`fh-arm-center-add ${isSelected ? 'is-selected' : ''}`}
          title={isSelected ? '点击从提示词中移除' : '点击直接加入提示词'}
          aria-label={isSelected ? `从提示词移除 ${preset.label}` : `将 ${preset.label} 加入提示词`}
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
  onClose,
}: HomeAgentRefMenuProps) {
  const searchInputRef = useRef<HTMLInputElement>(null)
  const bodyScrollRef = useRef<HTMLDivElement>(null)
  const l2WindowRef = useRef<HTMLDivElement>(null)
  const assetsSectionRef = useRef<HTMLElement>(null)
  const scrollRafRef = useRef<number | null>(null)
  const sampleCardElRef = useRef<HTMLDivElement | null>(null)

  const [vp, setVp] = useState(() => getFixedViewport())
  const [detailPresetId, setDetailPresetId] = useState<string | null>(initialDetailPresetId)
  const [heroScrolled, setHeroScrolled] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [filterOpen, setFilterOpen] = useState(false)
  const [activeTier, setActiveTier] = useState<StyleTierKey | null>(null)
  const [activeDims, setActiveDims] = useState<CinemaDimensionKey[]>([])
  const [relatedPage, setRelatedPage] = useState(0)
  const [pinnedIdsSnapshot, setPinnedIdsSnapshot] = useState<string[]>([])

  // L2 固定行窗口化测量状态（ResizeObserver 实时适配流式 16:9 卡片与 4/2 列响应）
  const [l2ScrollTop, setL2ScrollTop] = useState(0)
  const [l2ViewportH, setL2ViewportH] = useState(460)
  const [l2GridWidth, setL2GridWidth] = useState(960)
  const [measuredCardH, setMeasuredCardH] = useState(0)

  const selectedIdsRef = useRef(selectedIds)
  selectedIdsRef.current = selectedIds

  const activeDimKey = activeDims.join(',')
  const activeFilterCount = (activeTier ? 1 : 0) + activeDims.length

  // 打开词库弹窗时挂起背景首页 Hero/瀑布流视频，关闭或卸载时恢复
  useEffect(() => {
    if (!open) return
    setHomeFeedVideosPaused(true)
    return () => {
      setHomeFeedVideosPaused(false)
    }
  }, [open])

  // 150ms 防抖搜索，避免每次输入同步重排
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

  // 仅在打开、切换筛选、从详情返回或修改搜索词时刷新置顶快照；当前页点选时不立即跳动重排
  useEffect(() => {
    if (!open || detailPresetId) return
    setPinnedIdsSnapshot(selectedIdsRef.current)
  }, [open, activeTier, activeDimKey, detailPresetId, debouncedQuery])

  // 打开时同步目标状态，并在窗口缩放时保持居中大画幅适配
  useEffect(() => {
    if (!open) return
    setVp(getFixedViewport())
    setDetailPresetId(initialDetailPresetId)
    setSearchOpen(false)
    setSearchQuery('')
    setDebouncedQuery('')
    setFilterOpen(false)
    setActiveTier(null)
    setActiveDims([])
    const onResize = () => setVp(getFixedViewport())
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [open, initialDetailPresetId])

  // 切换筛选、搜索词或进入/退出三级详情时滚动回到顶部并重置窗口偏移与关联轮播页码
  useEffect(() => {
    setHeroScrolled(false)
    setRelatedPage(0)
    setL2ScrollTop(0)
    if (bodyScrollRef.current) {
      bodyScrollRef.current.scrollTop = 0
    }
  }, [open, activeTier, activeDimKey, debouncedQuery, detailPresetId])

  useEffect(() => {
    if (searchOpen) {
      window.setTimeout(() => searchInputRef.current?.focus(), 40)
    }
  }, [searchOpen])

  // 测量 L2 滚动视口高度、网格宽度与首卡真实高度，精确驱动流式 16:9 行窗口化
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
  }, [open, detailPresetId, filterOpen, activeFilterCount])

  // Escape 层级返回：三级详情 → 搜索栏 → 筛选条 → 关闭二级界面
  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      if (detailPresetId) {
        setDetailPresetId(null)
      } else if (searchOpen) {
        setSearchOpen(false)
        setSearchQuery('')
        setDebouncedQuery('')
      } else if (filterOpen) {
        setFilterOpen(false)
      } else {
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, detailPresetId, searchOpen, filterOpen, onClose])

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds])

  const detailPreset = useMemo(
    () => (detailPresetId ? AGENT_REF_MAP.get(detailPresetId) ?? null : null),
    [detailPresetId],
  )

  const extraDemos = useMemo(
    () => (detailPreset ? detailPreset.demos.slice(1) : []),
    [detailPreset],
  )

  // 单素材「基础术语」详情页：对齐 Visual Sandbox 同类关联，仅展示同一子类的其他基础术语（单排 3 个，多于 3 个支持左右切换）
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

  // 全量扁平风格库 + 类型标签（基础术语 / 混合风格） + 8 维度交集（AND）筛选 + 预计算关键词搜索
  const visiblePresets = useMemo(() => {
    const q = debouncedQuery
    const base = AGENT_REF_PRESETS.filter((p) => {
      const pTier = getPresetTier(p)
      if (activeTier && pTier !== activeTier) return false
      if (activeDims.length > 0) {
        const pDims = getPresetDimensions(p)
        for (const d of activeDims) {
          if (!pDims.includes(d)) return false
        }
      }
      if (q) {
        const hay = PRESET_SEARCH_HAYSTACK.get(p.id) || ''
        if (!hay.includes(q)) return false
      }
      return true
    })
    if (pinnedIdsSnapshot.length === 0) return base
    const pinnedSet = new Set(pinnedIdsSnapshot)
    return [...base].sort((a, b) => (pinnedSet.has(a.id) ? 0 : 1) - (pinnedSet.has(b.id) ? 0 : 1))
  }, [activeTier, activeDims, debouncedQuery, pinnedIdsSnapshot])

  const handleOpenDetail = useCallback((id: string) => {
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
    : Math.min(1040, Math.max(360, vp.width - 56))
  const panelH = isMobileVp
    ? Math.min(640, Math.max(400, vp.height - 48))
    : Math.min(540, Math.max(360, vp.height - 72))

  // 固定行窗口计算：严格保证桌面端 <= 28 张挂载卡片（4 列 × <=7 行）、移动端 <= 14 张
  const cols = isMobileVp ? 2 : 4
  const colGap = isMobileVp ? 12 : 14
  const rowGap = isMobileVp ? 12 : 16
  const fallbackGridW = Math.max(240, panelW - (isMobileVp ? 28 : 48))
  const effectiveGridW = l2GridWidth > 0 ? l2GridWidth : fallbackGridW
  const estCardW = Math.max(80, (effectiveGridW - colGap * (cols - 1)) / cols)
  const estCardH = Math.ceil(estCardW * (9 / 16) + 8 + (isMobileVp ? 19 : 21))
  const cardH = measuredCardH > 40 ? measuredCardH : estCardH
  const rowStride = cardH + rowGap
  const totalRows = Math.ceil(visiblePresets.length / cols)
  const totalGridHeight = totalRows > 0 ? totalRows * rowStride - rowGap : 0
  const maxRowsToMount = cols === 4 ? 7 : 7
  const visibleRowSpan = Math.min(maxRowsToMount, Math.ceil(Math.max(320, l2ViewportH) / rowStride) + 2)
  const startRow = Math.max(0, Math.min(Math.max(0, totalRows - 1), Math.floor(l2ScrollTop / rowStride) - 1))
  const endRow = Math.min(totalRows, startRow + visibleRowSpan)
  const startIdx = startRow * cols
  const endIdx = Math.min(visiblePresets.length, endRow * cols)
  const windowedPresets = visiblePresets.slice(startIdx, endIdx)
  const offsetY = startRow * rowStride

  const toggleTier = (key: StyleTierKey) => {
    setActiveTier((prev) => (prev === key ? null : key))
  }

  const toggleDim = (key: CinemaDimensionKey) => {
    setActiveDims((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    )
  }

  const clearAllFilters = () => {
    setActiveTier(null)
    setActiveDims([])
  }

  const jumpToTierFilter = (key: StyleTierKey) => {
    setDetailPresetId(null)
    setActiveTier(key)
    setActiveDims([])
    setFilterOpen(true)
  }

  const jumpToDimFilter = (key: CinemaDimensionKey) => {
    setDetailPresetId(null)
    setActiveTier(null)
    setActiveDims([key])
    setFilterOpen(true)
  }

  const coverDemo = detailPreset ? detailPreset.demos[0] : null
  const detailTier = detailPreset ? getPresetTier(detailPreset) : 'mixed'
  const detailTierMeta = STYLE_TIER_MAP.get(detailTier)
  const detailDims = detailPreset ? getPresetDimensions(detailPreset) : []
  const showFilterBar = filterOpen || activeFilterCount > 0
  const hasBelowHeroSection = extraDemos.length > 0 || relatedBasicPresets.length > 0

  return createPortal(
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
        aria-label="影像风格词库"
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
                    <div className="fh-arm-hero-dims" aria-label="风格类型与涉及的影像维度">
                      {detailTierMeta && (
                        <button
                          type="button"
                          className={`fh-arm-dim-pill ${detailTier === 'basic' ? 'is-tier-basic' : 'is-tier-mixed'}`}
                          title={`查看所有「${detailTierMeta.label}」`}
                          onClick={() => jumpToTierFilter(detailTier)}
                        >
                          {detailTierMeta.label}
                        </button>
                      )}
                      {detailDims.map((dk) => {
                        const meta = CINEMA_DIMENSION_MAP.get(dk)
                        if (!meta) return null
                        return (
                          <button
                            key={dk}
                            type="button"
                            className="fh-arm-dim-pill"
                            title={`查看所有涉及「${meta.label}」的风格`}
                            onClick={() => jumpToDimFilter(dk)}
                          >
                            {meta.label}
                          </button>
                        )
                      })}
                    </div>
                    <p className="fh-arm-ed-desc">{detailPreset.description}</p>
                    <button
                      type="button"
                      className={`fh-arm-hero-apply ${selectedSet.has(detailPreset.id) ? 'is-selected' : ''}`}
                      title={selectedSet.has(detailPreset.id) ? '从提示词中移除此描述文本' : '将此效果描述文本加入提示词'}
                      onClick={() => onTogglePreset(detailPreset.id)}
                    >
                      {selectedSet.has(detailPreset.id) ? (
                        <>
                          <Check size={16} strokeWidth={2.5} />
                          <span>已写入提示词</span>
                        </>
                      ) : (
                        <>
                          <Plus size={16} strokeWidth={2.2} />
                          <span>写入提示词</span>
                        </>
                      )}
                    </button>
                  </div>
                  {hasBelowHeroSection && (
                    <button
                      type="button"
                      className={`fh-arm-scroll-cue ${heroScrolled ? 'is-hidden' : ''}`}
                      aria-label={extraDemos.length > 0 ? '向下滚动查看参考素材' : '向下滚动查看相关基础术语'}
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
                      <span className="fh-arm-ed-assets-title">相关基础术语（{relatedBasicPresets.length}）</span>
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
              {/* 全幅顶栏：影像风格词库 + 实时数量 + 筛选按钮 + 搜索 + 关闭 */}
              <div className="fh-arm-head">
                <div className="fh-arm-head-left">
                  <div className="fh-arm-term-line">
                    <span className="fh-arm-term-name">影像风格词库</span>
                    <span className="fh-arm-term-desc">
                      {activeFilterCount > 0 || debouncedQuery
                        ? `匹配 ${visiblePresets.length} 项${activeDims.length > 1 ? '（交集）' : ''}`
                        : `共 ${visiblePresets.length} 种技法与风格`}
                    </span>
                  </div>
                </div>

                <div className="fh-arm-head-right">
                  {searchOpen ? (
                    <div className="fh-arm-search-box">
                      <Search size={13} className="fh-arm-search-ico" />
                      <input
                        ref={searchInputRef}
                        type="text"
                        className="fh-arm-search-input"
                        value={searchQuery}
                        placeholder={`搜索 ${AGENT_REF_PRESETS.length} 种技法与风格…`}
                        onChange={(e) => setSearchQuery(e.target.value)}
                      />
                      {searchQuery && (
                        <button
                          type="button"
                          className="fh-arm-search-clear"
                          aria-label="清空搜索"
                          onClick={() => {
                            setSearchQuery('')
                            setDebouncedQuery('')
                          }}
                        >
                          <X size={11} strokeWidth={2.4} />
                        </button>
                      )}
                    </div>
                  ) : null}

                  <button
                    type="button"
                    className={`fh-arm-filter-btn ${showFilterBar ? 'is-active' : ''} ${activeFilterCount > 0 ? 'has-selection' : ''}`}
                    aria-expanded={showFilterBar}
                    title="按基础/混合类型与 8 大影视维度交集筛选"
                    onClick={() => setFilterOpen((v) => !v)}
                  >
                    <SlidersHorizontal size={13} strokeWidth={2.1} />
                    <span>筛选</span>
                    {activeFilterCount > 0 && (
                      <span className="fh-arm-filter-badge fh-tabular">{activeFilterCount}</span>
                    )}
                  </button>

                  <button
                    type="button"
                    className={`fh-arm-icon-btn ${searchOpen ? 'is-active' : ''}`}
                    aria-label="搜索词条"
                    title="搜索词条"
                    onClick={() => {
                      if (searchOpen) {
                        setSearchOpen(false)
                        setSearchQuery('')
                        setDebouncedQuery('')
                      } else {
                        setSearchOpen(true)
                      }
                    }}
                  >
                    <Search size={15} strokeWidth={2} />
                  </button>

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

              {/* 筛选条：左侧「基础术语 / 混合风格」 + 分隔线 + 右侧 8 维度单层交集筛选 */}
              {showFilterBar && (
                <div className="fh-arm-dim-bar" role="group" aria-label="按类型与 8 大影视维度交集筛选">
                  {STYLE_TIERS.map((t) => {
                    const active = activeTier === t.key
                    return (
                      <button
                        key={t.key}
                        type="button"
                        aria-pressed={active}
                        className={`fh-arm-dim-chip is-tier ${active ? 'is-active' : ''}`}
                        title={t.hint}
                        onClick={() => toggleTier(t.key)}
                      >
                        {t.label}
                      </button>
                    )
                  })}
                  <span className="fh-arm-dim-divider" aria-hidden="true" />
                  {CINEMA_DIMENSIONS.map((d) => {
                    const active = activeDims.includes(d.key)
                    return (
                      <button
                        key={d.key}
                        type="button"
                        aria-pressed={active}
                        className={`fh-arm-dim-chip ${active ? 'is-active' : ''}`}
                        title={d.hint}
                        onClick={() => toggleDim(d.key)}
                      >
                        {d.label}
                      </button>
                    )
                  })}
                  {activeFilterCount > 0 && (
                    <button
                      type="button"
                      className="fh-arm-dim-clear"
                      onClick={clearAllFilters}
                    >
                      清空
                    </button>
                  )}
                </div>
              )}

              {/* 二级正文：固定行窗口化 4 列风格卡片网格（同屏挂载 <= 28 卡，零全量 DOM 爆炸） */}
              <div ref={bodyScrollRef} className="fh-arm-body" onScroll={handleL2Scroll}>
                {visiblePresets.length > 0 ? (
                  <div
                    ref={l2WindowRef}
                    className="fh-arm-l2-window"
                    style={{ height: `${totalGridHeight}px` }}
                  >
                    <div
                      className="fh-arm-l2-grid is-flat fh-arm-l2-slice"
                      style={{ transform: `translate3d(0, ${offsetY}px, 0)` }}
                    >
                      {windowedPresets.map((preset, localIdx) => (
                        <L2PresetCard
                          key={preset.id}
                          preset={preset}
                          index={startIdx + localIdx}
                          isSelected={selectedSet.has(preset.id)}
                          scrollRootRef={bodyScrollRef}
                          measureRef={localIdx === 0 ? bindSampleCardRef : undefined}
                          onOpenDetail={handleOpenDetail}
                          onTogglePreset={onTogglePreset}
                        />
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="fh-arm-empty">
                    没有同时符合所选类型与维度的词条，试试减少筛选条件或清空关键词
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}
