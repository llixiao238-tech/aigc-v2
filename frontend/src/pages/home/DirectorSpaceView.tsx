import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { MotionConfig, motion } from 'motion/react'
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  Copy,
  Eye,
  EyeOff,
  Plus,
  RotateCcw,
  Search,
  X,
} from 'lucide-react'
import { resolveMediaUrl } from '../../lib/mediaUrl'
import {
  AGENT_REF_MAP,
  AGENT_REF_PRESETS,
  DIRECTOR_DIMENSIONS,
  MIXED_CATEGORIES,
  type AgentRefPreset,
  type ColorFilterTags,
  type CustomLightingPrompt,
  type DirectorDimensionKey,
  type HomeUserRef,
  type MixedCategoryKey,
} from './agentRefData'
import { DirectorDockNav } from './DirectorDockIcons'
import GuidePaintCanvas from './GuidePaintCanvas'
import ViewfinderOverlay from './ViewfinderOverlay'
import {
  evictVideoElement,
  setHomeFeedVideosPaused,
  useVideoLoadSlot,
  useVideoPlaybackSlot,
} from './videoLoadSlot'
import './director-space.css'

export type DirectorTabKey = DirectorDimensionKey | 'mixed'

export interface DirectorSpaceViewProps {
  mode: 'page' | 'overlay'
  initialTab?: DirectorTabKey
  initialDetailPresetId?: string | null
  selectedIds: string[]
  onTogglePreset: (id: string) => void
  onClearSelected?: () => void
  userRefUrls?: Set<string>
  onToggleDemoAsUserRef?: (ref: HomeUserRef) => void
  currentModality?: 'image' | 'video'
  customLightingPrompt?: CustomLightingPrompt | null
  onApplyCustomLighting?: (compiled: CustomLightingPrompt | null) => void
  onPrimaryAction?: (fusedPrompt: string) => void
  primaryActionLabel?: string
  onClose?: () => void
  onToast?: (msg: string) => void
}

type ColorAxisKey = keyof ColorFilterTags
type ColorFilterState = Record<ColorAxisKey, 0 | 1 | 2 | 3 | 4>

const GUIDE_SEEN_KEY = 'flow_director_space_guide_seen_v1'

const INITIAL_COLOR_FILTER: ColorFilterState = {
  temp: 0,
  contrast: 0,
  chroma: 0,
  stylization: 0,
}

const COLOR_AXES: Array<{
  key: ColorAxisKey
  label: string
  stops: [string, string, string, string, string]
}> = [
  { key: 'temp', label: '色温', stops: ['不限', '极冷', '微青', '对冲', '暖金'] },
  { key: 'contrast', label: '反差', stops: ['不限', '高明', '哑光', '均衡', '深黑'] },
  { key: 'chroma', label: '彩度', stops: ['不限', '无彩', '克制', '浓郁', '高纯'] },
  { key: 'stylization', label: '风格', stops: ['不限', '写实', '胶片', '印染', '先锋'] },
]

const COMP_SUBCATS = [
  { key: 'comp_shot_size', label: '景别' },
  { key: 'comp_angle', label: '机位' },
  {
    key: 'comp_framing',
    label: '构图与框景',
    children: [
      { key: 'comp_framing_a', label: '落点与几何平衡' },
      { key: 'comp_framing_b', label: '空间结构与画框' },
      { key: 'comp_framing_c', label: '人物关系与视角' },
    ],
  },
  {
    key: 'comp_lens',
    label: '焦段与景深',
    children: [
      { key: 'comp_lens_focal', label: '焦段' },
      { key: 'comp_lens_dof', label: '景深与焦点' },
    ],
  },
] as const

const LIGHT_SUBCATS = [
  { key: 'light_dir', label: '光照方向与塑形' },
  { key: 'light_hardness', label: '光质硬度' },
  { key: 'light_key', label: '影调与曝光' },
] as const

const MOVE_SUBCATS = [
  { key: 'move_rot', label: '定点与旋转' },
  { key: 'move_trans', label: '直线与位移' },
  { key: 'move_orbit', label: '环绕与跟拍' },
  { key: 'move_zoom', label: '变焦与体感' },
] as const

const STYLE_SUBCATS = [
  { key: 'style_live', label: '实拍与胶片' },
  { key: 'style_anime', label: '动漫与插画' },
  { key: 'style_trad', label: '传统绘画' },
  { key: 'style_craft', label: '定格与手作' },
  { key: 'style_3d', label: '三维与数字' },
] as const

const TAB_GUIDE_MEDIA: Record<
  DirectorTabKey,
  { label: string; kind: 'image' | 'video' | 'paint'; url?: string }
> = {
  composition: { label: '构图', kind: 'image', url: '/director-guide/composition.webp' },
  color: { label: '色彩', kind: 'image', url: '/director-guide/color.webp' },
  lighting: { label: '光影', kind: 'image', url: '/director-guide/lighting.webp' },
  movement: { label: '运镜', kind: 'video', url: '/director-guide/movement.mp4' },
  artStyle: { label: '画风', kind: 'paint' },
  mixed: { label: '混合风格', kind: 'image', url: '/director-guide/style-1.webp' },
}

function isVideoUrl(url: string): boolean {
  return /\.(mp4|webm|mov)(\?|$)/i.test(url)
}

function getVideoPosterUrl(url: string): string | undefined {
  if (/^\/(eyecandy-assets|vs-assets)\/.+\.mp4(\?|$)/i.test(url)) {
    return url.replace(/\.mp4(\?|$)/i, '.poster.webp$1')
  }
  return undefined
}

const PRESET_SEARCH_HAYSTACK = new Map<string, string>(
  AGENT_REF_PRESETS.map((p) => [
    p.id,
    `${p.label} ${p.tagline} ${p.summary} ${p.subcatLabel ?? ''} ${p.subGroupLabel ?? ''} ${p.promptText}`.toLowerCase(),
  ]),
)

export function buildDirectorFusedPrompt(
  selectedIds: string[],
  customLighting?: CustomLightingPrompt | null,
): string {
  const orderMap: Record<DirectorDimensionKey, number> = {
    composition: 1,
    lighting: 2,
    color: 3,
    movement: 4,
    artStyle: 5,
  }
  const subOrderMap: Record<string, number> = {
    comp_shot_size: 1,
    comp_angle: 2,
    comp_framing: 3,
    comp_lens: 4,
  }
  const presets = selectedIds
    .map((id) => AGENT_REF_MAP.get(id))
    .filter((p): p is AgentRefPreset => Boolean(p))
    .sort((a, b) => {
      const da = orderMap[a.dimensions[0]] ?? 9
      const db = orderMap[b.dimensions[0]] ?? 9
      if (da !== db) return da - db
      return (subOrderMap[a.vsSubcat ?? ''] ?? 9) - (subOrderMap[b.vsSubcat ?? ''] ?? 9)
    })

  const parts = presets
    .map((p) => (p.promptText || p.summary || p.label).trim().replace(/[。；.;]+$/, ''))
    .filter(Boolean)

  if (customLighting?.promptEn) {
    parts.push(customLighting.promptEn.trim().replace(/[。；.;]+$/, ''))
  }
  return parts.join('; ')
}

/** 02 色彩加粗整轨填充滑块（与 03 光影 / 画布媒体处理节点完全同源） */
const ColorBoldSlider = memo(function ColorBoldSlider({
  label,
  stops,
  value,
  onChange,
}: {
  label: string
  stops: [string, string, string, string, string]
  value: 0 | 1 | 2 | 3 | 4
  onChange: (next: 0 | 1 | 2 | 3 | 4) => void
}) {
  const trackRef = useRef<HTMLDivElement>(null)
  const [dragging, setDragging] = useState(false)

  const commitFromClientX = useCallback(
    (clientX: number) => {
      const rect = trackRef.current?.getBoundingClientRect()
      if (!rect || rect.width <= 0) return
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width))
      const stepped = Math.round(ratio * 4) as 0 | 1 | 2 | 3 | 4
      onChange(stepped)
    },
    [onChange],
  )

  const pct = (value / 4) * 100

  return (
    <div
      ref={trackRef}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={4}
      aria-valuenow={value}
      className={`ds-bold-slider is-color-bar ${value > 0 ? 'is-active' : ''} ${dragging ? 'is-dragging' : ''}`}
      onPointerDown={(e) => {
        e.preventDefault()
        e.currentTarget.setPointerCapture(e.pointerId)
        setDragging(true)
        commitFromClientX(e.clientX)
      }}
      onPointerMove={(e) => {
        if (!dragging) return
        commitFromClientX(e.clientX)
      }}
      onPointerUp={() => setDragging(false)}
      onPointerCancel={() => setDragging(false)}
    >
      <div className={`ds-bold-slider-bar ${pct < 8 ? 'is-tiny' : ''}`} style={{ width: `${pct}%` }}>
        <span className="ds-bold-slider-knob" aria-hidden="true" />
      </div>
      {[25, 50, 75].map((pos) => (
        <span key={pos} className="ds-bold-slider-mid" style={{ left: `${pos}%` }} aria-hidden="true" />
      ))}
      <span className="ds-bold-slider-label">{label}</span>
      <span className="ds-bold-slider-val">{stops[value]}</span>
    </div>
  )
})

const MediaThumb = memo(function MediaThumb({
  url,
  alt,
  playing,
  monochrome = false,
  eager = false,
}: {
  url: string
  alt: string
  playing: boolean
  monochrome?: boolean
  eager?: boolean
}) {
  const isVid = isVideoUrl(url)
  const resolved = resolveMediaUrl(url)
  const posterUrl = useMemo(() => {
    const p = getVideoPosterUrl(url)
    return p ? resolveMediaUrl(p) : undefined
  }, [url])
  const hostRef = useRef<HTMLDivElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const [visible, setVisible] = useState(eager)
  const [videoReady, setVideoReady] = useState(false)

  useEffect(() => {
    if (!isVid || eager) return
    const el = hostRef.current
    if (!el) return
    const io = new IntersectionObserver(
      (entries) => setVisible(Boolean(entries[0]?.isIntersecting)),
      { rootMargin: '120px 0px', threshold: 0.01 },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [isVid, eager])

  const loadGranted = useVideoLoadSlot(isVid && visible, videoReady, playing || eager ? 0 : 2)
  const playbackGranted = useVideoPlaybackSlot(isVid && visible && playing, 0, 'modal')
  const mountSrc = isVid && (loadGranted || playbackGranted || eager)

  useEffect(() => {
    const v = videoRef.current
    if (!v || !isVid) return
    if ((playbackGranted || eager) && mountSrc) {
      v.play().catch(() => {})
    } else if (!v.paused) {
      v.pause()
    }
  }, [isVid, playbackGranted, eager, mountSrc])

  useEffect(() => {
    const v = videoRef.current
    return () => {
      if (v) evictVideoElement(v)
    }
  }, [])

  return (
    <div ref={hostRef} className={`ds-thumb-wrap ${monochrome ? 'is-mono' : ''}`}>
      {isVid ? (
        <>
          {posterUrl && (
            <img
              src={posterUrl}
              alt={alt}
              className="ds-thumb-media"
              loading={eager ? 'eager' : 'lazy'}
              decoding="async"
            />
          )}
          {mountSrc && (
            <video
              ref={videoRef}
              src={resolved}
              poster={posterUrl}
              muted
              loop
              playsInline
              preload={eager ? 'auto' : 'metadata'}
              onCanPlay={() => setVideoReady(true)}
              className={`ds-thumb-media ds-thumb-video ${playbackGranted || eager ? 'is-live' : ''}`}
            />
          )}
        </>
      ) : (
        <img
          src={resolved}
          alt={alt}
          className="ds-thumb-media"
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
        />
      )}
    </div>
  )
})

const DirectorCard = memo(function DirectorCard({
  preset,
  selected,
  isLightingTab,
  isColorTab,
  isCompositionTab,
  onClickCard,
  onToggleSelect,
}: {
  preset: AgentRefPreset
  selected: boolean
  isLightingTab: boolean
  isColorTab: boolean
  isCompositionTab: boolean
  onClickCard: (preset: AgentRefPreset) => void
  onToggleSelect: (id: string) => void
}) {
  const [hovered, setHovered] = useState(false)
  const cover = preset.demos[0]

  return (
    <article
      className={`ds-card ${selected ? 'is-selected' : ''}`}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onClick={() => onClickCard(preset)}
    >
      <div className="ds-card-media">
        <MediaThumb
          url={cover.url}
          alt={preset.label}
          playing={hovered}
          monochrome={isLightingTab}
        />

        {isCompositionTab && preset.overlayType && hovered && (
          <ViewfinderOverlay type={preset.overlayType} />
        )}

        {/* 右上角极克制选入圆点 */}
        <button
          type="button"
          className={`ds-card-pick ${selected ? 'is-selected' : ''}`}
          aria-label={selected ? '移出组合' : '加入组合'}
          onClick={(e) => {
            e.stopPropagation()
            onToggleSelect(preset.id)
          }}
        >
          {selected ? <Check size={12} strokeWidth={2.5} /> : <Plus size={12} strokeWidth={2.1} />}
        </button>

        {/* 02 色彩底部 4px 5等宽光学色标带 */}
        {isColorTab && preset.swatch && preset.swatch.length === 5 && (
          <div className="ds-swatch-bar" aria-hidden="true">
            {preset.swatch.map((hex, i) => (
              <i key={i} style={{ backgroundColor: hex }} />
            ))}
          </div>
        )}
      </div>

      {/* 居中简洁卡片名 */}
      <div className="ds-card-title">{preset.label}</div>
    </article>
  )
})

/** 沿用原浮层版（fh-arm-ed-hero）的模态框内部沉浸式 L3 详情（不再叠套独立第二层浮层） */
const InlineDetailStage = memo(function InlineDetailStage({
  preset,
  selected,
  currentModality,
  userRefUrls,
  onToggleSelect,
  onToggleDemoAsUserRef,
  onBack,
  onClose,
}: {
  preset: AgentRefPreset
  selected: boolean
  currentModality?: 'image' | 'video'
  userRefUrls?: Set<string>
  onToggleSelect: (id: string) => void
  onToggleDemoAsUserRef?: (ref: HomeUserRef) => void
  onBack: () => void
  onClose?: () => void
}) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const galleryRef = useRef<HTMLElement>(null)
  const [heroScrolled, setHeroScrolled] = useState(false)

  const cover = preset.demos[0]
  const extraDemos = preset.demos.slice(1)
  const isMono = preset.tier === 'basic' && preset.dimensions[0] === 'lighting'

  return (
    <div className="ds-l3-inline">
      <div className="ds-l3-head">
        <button type="button" className="ds-l3-back" onClick={onBack}>
          <ArrowLeft size={14} strokeWidth={2} />
          <span>返回</span>
        </button>

        {onClose && (
          <button type="button" className="ds-lb-close" onClick={onClose} aria-label="关闭">
            <X size={15} strokeWidth={1.9} />
          </button>
        )}
      </div>

      <div
        ref={scrollRef}
        className="ds-lb-body"
        onScroll={(e) => setHeroScrolled(e.currentTarget.scrollTop > 24)}
      >
        {/* 1. 全幅电影沉浸 Hero（原浮层版 fh-arm-ed-hero 体验） */}
        <header className="ds-lb-hero">
          <div className="ds-lb-hero-bg">
            <MediaThumb url={cover.url} alt="" playing eager monochrome={isMono} />
          </div>
          {preset.dimensions[0] === 'composition' && preset.overlayType && (
            <ViewfinderOverlay type={preset.overlayType} />
          )}
          <span className="ds-lb-hero-scrim" aria-hidden="true" />

          <div className="ds-lb-hero-content">
            <h2 className="ds-lb-title">{preset.label}</h2>

            <div className="ds-lb-meta">
              <span>{preset.tier === 'mixed' ? '混合风格' : preset.groupLabel}</span>
              {preset.subcatLabel && (
                <>
                  <i>·</i>
                  <span>{preset.subcatLabel.replace(/^[A-E]\.\s*/, '')}</span>
                </>
              )}
              {currentModality === 'image' && preset.motionOnly && (
                <>
                  <i>·</i>
                  <span>动态视频</span>
                </>
              )}
            </div>

            {preset.swatch && preset.swatch.length === 5 && (
              <div className="ds-lb-swatch" aria-label="色带">
                {preset.swatch.map((hex, i) => (
                  <span key={i} style={{ backgroundColor: hex }} title={hex} />
                ))}
              </div>
            )}

            <p className="ds-lb-desc">{preset.description || preset.summary}</p>

            <button
              type="button"
              className={`ds-lb-apply ${selected ? 'is-selected' : ''}`}
              onClick={() => onToggleSelect(preset.id)}
            >
              {selected ? (
                <>
                  <Check size={16} strokeWidth={2.4} />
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

          {extraDemos.length > 0 && (
            <button
              type="button"
              className={`ds-lb-scroll-cue ${heroScrolled ? 'is-hidden' : ''}`}
              aria-label="向下查看参考图集"
              onClick={() => galleryRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
            >
              <span className="ds-lb-scroll-bar" aria-hidden="true" />
            </button>
          )}
        </header>

        {/* 2. 无框纯粹参考图集 */}
        {extraDemos.length > 0 && (
          <section ref={galleryRef} className="ds-lb-gallery" aria-label="参考图集">
            <div className="ds-lb-gallery-grid">
              {extraDemos.map((demo, idx) => {
                const usedAsRef = Boolean(userRefUrls?.has(demo.url))
                return (
                  <div key={`${preset.id}-d-${idx}`} className="ds-lb-demo">
                    <MediaThumb url={demo.url} alt={demo.caption} playing={false} monochrome={isMono} />
                    {onToggleDemoAsUserRef && (
                      <button
                        type="button"
                        className={`ds-lb-demo-ref ${usedAsRef ? 'is-active' : ''}`}
                        onClick={() =>
                          onToggleDemoAsUserRef({
                            id: `ds-demo-${preset.id}-${idx}`,
                            url: demo.url,
                            kind: isVideoUrl(demo.url) ? 'video' : 'image',
                            name: `${preset.label} · ${idx + 1}`,
                          })
                        }
                      >
                        {usedAsRef ? <Check size={12} /> : <Plus size={12} />}
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          </section>
        )}
      </div>
    </div>
  )
})

export default function DirectorSpaceView({
  mode,
  initialTab = 'composition',
  initialDetailPresetId = null,
  selectedIds,
  onTogglePreset,
  userRefUrls,
  onToggleDemoAsUserRef,
  currentModality,
  customLightingPrompt = null,
  onApplyCustomLighting,
  onPrimaryAction,
  primaryActionLabel,
  onClose,
  onToast,
}: DirectorSpaceViewProps) {
  const [activeTab, setActiveTab] = useState<DirectorTabKey>(initialTab)
  const [detailPresetId, setDetailPresetId] = useState<string | null>(initialDetailPresetId)

  const [guideOpen, setGuideOpen] = useState<boolean>(() => {
    if (initialDetailPresetId) return false
    try {
      return localStorage.getItem(GUIDE_SEEN_KEY) !== '1'
    } catch {
      return true
    }
  })

  const [compSubcat, setCompSubcat] = useState<string>('all')
  const [compSubGroup, setCompSubGroup] = useState<string>('all')
  const [lightSubcat, setLightSubcat] = useState<string>('all')
  const [moveSubcat, setMoveSubcat] = useState<string>('all')
  const [styleSubcat, setStyleSubcat] = useState<string>('all')
  const [mixedCat, setMixedCat] = useState<'all' | MixedCategoryKey>('all')

  const [colorFilter, setColorFilter] = useState<ColorFilterState>(INITIAL_COLOR_FILTER)

  const [searchOpen, setSearchOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [comboCopied, setComboCopied] = useState(false)

  const mainScrollRef = useRef<HTMLDivElement>(null)
  const savedScrollTopRef = useRef(0)

  useLayoutEffect(() => {
    if (!detailPresetId && mainScrollRef.current && savedScrollTopRef.current > 0) {
      mainScrollRef.current.scrollTop = savedScrollTopRef.current
    }
  }, [detailPresetId])

  useEffect(() => {
    const prevAttr = document.documentElement.dataset.directorSpace
    document.documentElement.dataset.directorSpace = '1'
    setHomeFeedVideosPaused(true)
    return () => {
      if (prevAttr === undefined) {
        delete document.documentElement.dataset.directorSpace
      } else {
        document.documentElement.dataset.directorSpace = prevAttr
      }
      setHomeFeedVideosPaused(false)
    }
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (detailPresetId) setDetailPresetId(null)
      else if (searchOpen && !query) setSearchOpen(false)
      else if (onClose) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [detailPresetId, searchOpen, query, onClose])

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds])
  const selectedPresets = useMemo(
    () =>
      selectedIds
        .map((id) => AGENT_REF_MAP.get(id))
        .filter((p): p is AgentRefPreset => Boolean(p)),
    [selectedIds],
  )

  const tabCounts = useMemo(() => {
    const counts: Record<DirectorTabKey, number> = {
      composition: 0,
      color: 0,
      lighting: 0,
      movement: 0,
      artStyle: 0,
      mixed: 0,
    }
    for (const p of AGENT_REF_PRESETS) {
      if (p.tier === 'mixed') counts.mixed++
      else counts[p.dimensions[0]]++
    }
    return counts
  }, [])

  const dockItems = useMemo(
    () => [
      ...DIRECTOR_DIMENSIONS.map((d) => ({
        key: d.key as DirectorTabKey,
        label: d.label,
        count: tabCounts[d.key],
      })),
      { key: 'mixed' as DirectorTabKey, label: '混合风格', count: tabCounts.mixed },
    ],
    [tabCounts],
  )

  const hasColorFilter =
    colorFilter.temp > 0 ||
    colorFilter.contrast > 0 ||
    colorFilter.chroma > 0 ||
    colorFilter.stylization > 0

  const visiblePresets = useMemo(() => {
    const q = query.trim().toLowerCase()
    return AGENT_REF_PRESETS.filter((p) => {
      if (q) {
        const hay = PRESET_SEARCH_HAYSTACK.get(p.id) || ''
        if (!hay.includes(q)) return false
      }
      if (activeTab === 'mixed') {
        if (p.tier !== 'mixed') return false
        if (mixedCat !== 'all' && p.mixedCategory !== mixedCat) return false
        return true
      }
      if (p.tier !== 'basic' || p.dimensions[0] !== activeTab) return false

      if (activeTab === 'composition') {
        if (compSubcat !== 'all' && p.vsSubcat !== compSubcat) return false
        if (compSubGroup !== 'all' && p.subGroup !== compSubGroup) return false
      } else if (activeTab === 'color' && hasColorFilter) {
        const cp = p.colorProfile
        if (!cp) return false
        if (colorFilter.temp > 0 && cp.temp !== colorFilter.temp) return false
        if (colorFilter.contrast > 0 && cp.contrast !== colorFilter.contrast) return false
        if (colorFilter.chroma > 0 && cp.chroma !== colorFilter.chroma) return false
        if (colorFilter.stylization > 0 && cp.stylization !== colorFilter.stylization) return false
      } else if (activeTab === 'lighting') {
        if (lightSubcat !== 'all' && p.vsSubcat !== lightSubcat) return false
      } else if (activeTab === 'movement') {
        if (moveSubcat !== 'all' && p.vsSubcat !== moveSubcat) return false
      } else if (activeTab === 'artStyle') {
        if (styleSubcat !== 'all' && p.vsSubcat !== styleSubcat) return false
      }
      return true
    })
  }, [
    query,
    activeTab,
    mixedCat,
    compSubcat,
    compSubGroup,
    hasColorFilter,
    colorFilter,
    lightSubcat,
    moveSubcat,
    styleSubcat,
  ])

  const handleCloseGuide = useCallback(() => {
    setGuideOpen(false)
    try {
      localStorage.setItem(GUIDE_SEEN_KEY, '1')
    } catch {
      // ignore
    }
  }, [])

  const handleSelectTab = useCallback((next: DirectorTabKey) => {
    setActiveTab(next)
    setDetailPresetId(null)
    savedScrollTopRef.current = 0
    if (mainScrollRef.current) mainScrollRef.current.scrollTop = 0
  }, [])

  const handleCardClick = useCallback((preset: AgentRefPreset) => {
    if (mainScrollRef.current) {
      savedScrollTopRef.current = mainScrollRef.current.scrollTop
    }
    setDetailPresetId(preset.id)
  }, [])

  const detailPreset = useMemo(
    () => (detailPresetId ? AGENT_REF_MAP.get(detailPresetId) ?? null : null),
    [detailPresetId],
  )

  const fusedComboPrompt = useMemo(
    () => buildDirectorFusedPrompt(selectedIds, customLightingPrompt),
    [selectedIds, customLightingPrompt],
  )

  const totalComboCount = selectedPresets.length + (customLightingPrompt ? 1 : 0)

  const handleCopyCombo = async () => {
    if (!fusedComboPrompt) return
    try {
      await navigator.clipboard.writeText(fusedComboPrompt)
      setComboCopied(true)
      onToast?.(`已复制 ${totalComboCount} 项导演组合`)
      window.setTimeout(() => setComboCopied(false), 1800)
    } catch {
      onToast?.('复制失败')
    }
  }

  const guideMedia = TAB_GUIDE_MEDIA[activeTab]

  return (
    <MotionConfig reducedMotion="user">
      <div
        className={`ds-modal-backdrop ${mode === 'overlay' ? 'is-overlay' : 'is-page'}`}
        onClick={() => {
          if (mode === 'overlay' && onClose) onClose()
        }}
      >
        <div
          className="ds-shell"
          role="dialog"
          aria-modal="true"
          aria-label="导演空间"
          onClick={(e) => e.stopPropagation()}
        >
          {detailPreset ? (
            <InlineDetailStage
              preset={detailPreset}
              selected={selectedSet.has(detailPreset.id)}
              currentModality={currentModality}
              userRefUrls={userRefUrls}
              onToggleSelect={onTogglePreset}
              onToggleDemoAsUserRef={onToggleDemoAsUserRef}
              onBack={() => setDetailPresetId(null)}
              onClose={onClose}
            />
          ) : (
            <>
              {/* ==================== 1. 极简顶栏（纯图标流体放大 Dock） ==================== */}
              <header className="ds-topbar">
                <div className="ds-top-left">
                  <div className={`ds-search-inline ${searchOpen || query ? 'is-open' : ''}`}>
                    <button
                      type="button"
                      className="ds-ghost-icon"
                      aria-label="搜索"
                      onClick={() => {
                        if (query) setQuery('')
                        else setSearchOpen((v) => !v)
                      }}
                    >
                      {query ? <X size={15} strokeWidth={1.6} /> : <Search size={16} strokeWidth={1.6} />}
                    </button>
                    {(searchOpen || query) && (
                      <input
                        type="text"
                        value={query}
                        placeholder="搜索…"
                        autoFocus
                        onChange={(e) => setQuery(e.target.value)}
                        onBlur={() => {
                          if (!query) setSearchOpen(false)
                        }}
                      />
                    )}
                  </div>
                </div>

                <DirectorDockNav
                  items={dockItems}
                  activeTab={activeTab}
                  onSelect={handleSelectTab}
                />

                <div className="ds-top-right">
                  {totalComboCount > 0 && (
                    <div className="ds-top-combo">
                      <div className="ds-top-thumbs">
                        {selectedPresets.slice(0, 3).map((p) => {
                          const rawUrl = p.demos[0].url
                          const thumb = isVideoUrl(rawUrl) ? getVideoPosterUrl(rawUrl) ?? rawUrl : rawUrl
                          return (
                            <button
                              key={p.id}
                              type="button"
                              className="ds-top-thumb"
                              title={`${p.label}（点击移除）`}
                              onClick={() => onTogglePreset(p.id)}
                            >
                              <img src={resolveMediaUrl(thumb)} alt={p.label} />
                            </button>
                          )
                        })}
                        {customLightingPrompt && (
                          <button
                            type="button"
                            className="ds-top-thumb"
                            title="自定义 3D 光影（点击移除）"
                            onClick={() => onApplyCustomLighting?.(null)}
                          >
                            <img src="/relight-stage/portrait/albedo.webp" alt="3D 光影" />
                          </button>
                        )}
                      </div>

                      <button
                        type="button"
                        className="ds-ghost-icon"
                        onClick={handleCopyCombo}
                        title="复制组合 Prompt"
                        aria-label="复制组合 Prompt"
                      >
                        {comboCopied ? <Check size={15} strokeWidth={1.8} /> : <Copy size={15} strokeWidth={1.6} />}
                      </button>

                      {onPrimaryAction && (
                        <button
                          type="button"
                          className="ds-top-apply"
                          onClick={() => onPrimaryAction(fusedComboPrompt)}
                        >
                          <span>{primaryActionLabel || (mode === 'overlay' ? '应用' : '带入创作')}</span>
                          <ArrowUpRight size={13} strokeWidth={1.8} />
                        </button>
                      )}
                    </div>
                  )}

                  {onClose && (
                    <button
                      type="button"
                      className="ds-ghost-icon"
                      onClick={onClose}
                      aria-label={mode === 'overlay' ? '关闭' : '返回首页'}
                    >
                      {mode === 'overlay' ? <X size={17} strokeWidth={1.7} /> : <ArrowLeft size={17} strokeWidth={1.7} />}
                    </button>
                  )}
                </div>
              </header>

              {/* ==================== 2. 主体双栏（紧凑左栏 + 右侧 3×2 矩阵） ==================== */}
              <div className="ds-body">
                <aside className={`ds-sidebar ${guideOpen ? 'is-guide' : ''}`}>
                  {/* 指导素材铺满左栏底层作为低亮度氛围背景，筛选/调节器始终清晰呈现 */}
                  {guideOpen && (
                    <div className="ds-guide-bg" aria-hidden="true">
                      {guideMedia.kind === 'paint' ? (
                        <GuidePaintCanvas />
                      ) : guideMedia.kind === 'video' ? (
                        <video
                          key={guideMedia.url}
                          src={guideMedia.url}
                          poster="/director-guide/lighting.webp"
                          autoPlay
                          muted
                          loop
                          playsInline
                          className="ds-guide-img"
                        />
                      ) : (
                        <img
                          key={guideMedia.url}
                          src={guideMedia.url}
                          alt=""
                          className="ds-guide-img"
                        />
                      )}
                      <div className="ds-guide-bg-scrim" />
                    </div>
                  )}

                  <div className="ds-controller-wrap">
                    <div className="ds-guide-head-row">
                      <h2 className="ds-guide-big-title">{guideMedia.label}</h2>
                      <button
                        type="button"
                        className="ds-guide-collapse-btn"
                        onClick={() => (guideOpen ? handleCloseGuide() : setGuideOpen(true))}
                        title={guideOpen ? '隐藏引导背景' : '显示引导背景'}
                        aria-label={guideOpen ? '隐藏引导背景' : '显示引导背景'}
                      >
                        {guideOpen ? <EyeOff size={15} strokeWidth={1.6} /> : <Eye size={15} strokeWidth={1.6} />}
                      </button>
                    </div>

                    <div className="ds-controller-inner">
                        {activeTab === 'composition' && (
                          <nav className="ds-editorial-nav" aria-label="构图筛选">
                            <button
                              type="button"
                              className={`ds-ed-item ${compSubcat === 'all' ? 'is-active' : ''}`}
                              onClick={() => {
                                setCompSubcat('all')
                                setCompSubGroup('all')
                              }}
                            >
                              {compSubcat === 'all' && (
                                <motion.span layoutId="ds-side-rail" className="ds-ed-rail" />
                              )}
                              <span>全部</span>
                            </button>

                            {COMP_SUBCATS.map((sub) => {
                              const active = compSubcat === sub.key
                              const children = 'children' in sub ? sub.children : null
                              return (
                                <div key={sub.key} className="ds-ed-group">
                                  <button
                                    type="button"
                                    className={`ds-ed-item ${active ? 'is-active' : ''}`}
                                    onClick={() => {
                                      setCompSubcat(sub.key)
                                      setCompSubGroup('all')
                                    }}
                                  >
                                    {active && compSubGroup === 'all' && (
                                      <motion.span layoutId="ds-side-rail" className="ds-ed-rail" />
                                    )}
                                    <span>{sub.label}</span>
                                  </button>

                                  {children && active && (
                                    <div className="ds-ed-children">
                                      {children.map((ch) => (
                                        <button
                                          key={ch.key}
                                          type="button"
                                          className={`ds-ed-subitem ${compSubGroup === ch.key ? 'is-active' : ''}`}
                                          onClick={() => {
                                            setCompSubcat(sub.key)
                                            setCompSubGroup(ch.key)
                                          }}
                                        >
                                          {compSubGroup === ch.key && (
                                            <motion.span layoutId="ds-side-rail" className="ds-ed-rail is-sub" />
                                          )}
                                          <span>{ch.label}</span>
                                        </button>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              )
                            })}
                          </nav>
                        )}

                        {activeTab === 'color' && (
                          <div className="ds-color-panel">
                            {hasColorFilter && (
                              <div className="ds-color-top-reset">
                                <button
                                  type="button"
                                  className="ds-ghost-icon"
                                  title="重置色彩筛选"
                                  aria-label="重置色彩筛选"
                                  onClick={() => setColorFilter(INITIAL_COLOR_FILTER)}
                                >
                                  <RotateCcw size={13} strokeWidth={1.7} />
                                </button>
                              </div>
                            )}
                            <div className="ds-color-sliders">
                              {COLOR_AXES.map((axis) => (
                                <ColorBoldSlider
                                  key={axis.key}
                                  label={axis.label}
                                  stops={axis.stops}
                                  value={colorFilter[axis.key]}
                                  onChange={(val) =>
                                    setColorFilter((prev) => ({ ...prev, [axis.key]: val }))
                                  }
                                />
                              ))}
                            </div>
                          </div>
                        )}

                        {activeTab === 'lighting' && (
                          <nav className="ds-editorial-nav" aria-label="光影筛选">
                            <button
                              type="button"
                              className={`ds-ed-item ${lightSubcat === 'all' ? 'is-active' : ''}`}
                              onClick={() => setLightSubcat('all')}
                            >
                              {lightSubcat === 'all' && <motion.span layoutId="ds-side-rail" className="ds-ed-rail" />}
                              <span>全部</span>
                            </button>
                            {LIGHT_SUBCATS.map((sub) => (
                              <button
                                key={sub.key}
                                type="button"
                                className={`ds-ed-item ${lightSubcat === sub.key ? 'is-active' : ''}`}
                                onClick={() => setLightSubcat(sub.key)}
                              >
                                {lightSubcat === sub.key && <motion.span layoutId="ds-side-rail" className="ds-ed-rail" />}
                                <span>{sub.label}</span>
                              </button>
                            ))}
                          </nav>
                        )}

                        {activeTab === 'movement' && (
                          <nav className="ds-editorial-nav" aria-label="运镜筛选">
                            <button
                              type="button"
                              className={`ds-ed-item ${moveSubcat === 'all' ? 'is-active' : ''}`}
                              onClick={() => setMoveSubcat('all')}
                            >
                              {moveSubcat === 'all' && <motion.span layoutId="ds-side-rail" className="ds-ed-rail" />}
                              <span>全部</span>
                            </button>
                            {MOVE_SUBCATS.map((sub) => (
                              <button
                                key={sub.key}
                                type="button"
                                className={`ds-ed-item ${moveSubcat === sub.key ? 'is-active' : ''}`}
                                onClick={() => setMoveSubcat(sub.key)}
                              >
                                {moveSubcat === sub.key && <motion.span layoutId="ds-side-rail" className="ds-ed-rail" />}
                                <span>{sub.label}</span>
                              </button>
                            ))}
                          </nav>
                        )}

                        {activeTab === 'artStyle' && (
                          <nav className="ds-editorial-nav" aria-label="画风筛选">
                            <button
                              type="button"
                              className={`ds-ed-item ${styleSubcat === 'all' ? 'is-active' : ''}`}
                              onClick={() => setStyleSubcat('all')}
                            >
                              {styleSubcat === 'all' && <motion.span layoutId="ds-side-rail" className="ds-ed-rail" />}
                              <span>全部</span>
                            </button>
                            {STYLE_SUBCATS.map((sub) => (
                              <button
                                key={sub.key}
                                type="button"
                                className={`ds-ed-item ${styleSubcat === sub.key ? 'is-active' : ''}`}
                                onClick={() => setStyleSubcat(sub.key)}
                              >
                                {styleSubcat === sub.key && <motion.span layoutId="ds-side-rail" className="ds-ed-rail" />}
                                <span>{sub.label}</span>
                              </button>
                            ))}
                          </nav>
                        )}

                        {activeTab === 'mixed' && (
                          <nav className="ds-editorial-nav" aria-label="混合风格筛选">
                            <button
                              type="button"
                              className={`ds-ed-item ${mixedCat === 'all' ? 'is-active' : ''}`}
                              onClick={() => setMixedCat('all')}
                            >
                              {mixedCat === 'all' && <motion.span layoutId="ds-side-rail" className="ds-ed-rail" />}
                              <span>全部</span>
                            </button>
                            {MIXED_CATEGORIES.map((cat) => (
                              <button
                                key={cat.key}
                                type="button"
                                className={`ds-ed-item ${mixedCat === cat.key ? 'is-active' : ''}`}
                                onClick={() => setMixedCat(cat.key)}
                              >
                                {mixedCat === cat.key && <motion.span layoutId="ds-side-rail" className="ds-ed-rail" />}
                                <span>{cat.label}</span>
                              </button>
                            ))}
                          </nav>
                        )}
                      </div>
                    </div>
                </aside>

                {/* 右侧主画廊：0 顶栏文字、精确 3×2 卡片矩阵、片名居中 */}
                <main ref={mainScrollRef} className="ds-main">
                  {visiblePresets.length === 0 ? (
                    <div className="ds-empty">
                      <button
                        type="button"
                        className="ds-empty-reset"
                        onClick={() => {
                          setQuery('')
                          setCompSubcat('all')
                          setCompSubGroup('all')
                          setLightSubcat('all')
                          setMoveSubcat('all')
                          setStyleSubcat('all')
                          setMixedCat('all')
                          setColorFilter(INITIAL_COLOR_FILTER)
                        }}
                      >
                        重置筛选
                      </button>
                    </div>
                  ) : (
                    <div className="ds-grid">
                      {visiblePresets.map((preset) => (
                        <DirectorCard
                          key={preset.id}
                          preset={preset}
                          selected={selectedSet.has(preset.id)}
                          isLightingTab={activeTab === 'lighting'}
                          isColorTab={activeTab === 'color'}
                          isCompositionTab={activeTab === 'composition'}
                          onClickCard={handleCardClick}
                          onToggleSelect={onTogglePreset}
                        />
                      ))}
                    </div>
                  )}
                </main>
              </div>
            </>
          )}
        </div>
      </div>
    </MotionConfig>
  )
}
