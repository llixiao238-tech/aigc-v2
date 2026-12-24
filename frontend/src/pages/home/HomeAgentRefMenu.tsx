import { useEffect, useMemo, useRef, useState } from 'react'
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
  type AgentRefDemo,
  type AgentRefGroupKey,
  type CinemaDimensionKey,
  type HomeUserRef,
} from './homeData'

interface HomeAgentRefMenuProps {
  open: boolean
  activeGroup?: AgentRefGroupKey
  onGroupChange?: (group: AgentRefGroupKey) => void
  initialDetailPresetId: string | null
  selectedIds: string[]
  onTogglePreset: (id: string) => void
  userRefUrls: Set<string>
  onToggleDemoAsUserRef: (ref: HomeUserRef) => void
  onClose: () => void
}

function isVideoMediaUrl(url: string): boolean {
  return /\.(mp4|webm|mov)(\?|$)/i.test(url)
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

function DemoMedia({
  url,
  alt,
  className,
  ariaHidden,
}: {
  url: string
  alt: string
  className?: string
  ariaHidden?: boolean
}) {
  const src = resolveMediaUrl(url)
  if (isVideoMediaUrl(url)) {
    return (
      <video
        className={className}
        src={src}
        autoPlay
        loop
        muted
        playsInline
        preload="metadata"
        aria-hidden={ariaHidden}
        draggable={false}
      />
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
}

export default function HomeAgentRefMenu({
  open,
  initialDetailPresetId,
  selectedIds,
  onTogglePreset,
  userRefUrls,
  onToggleDemoAsUserRef,
  onClose,
}: HomeAgentRefMenuProps) {
  const searchInputRef = useRef<HTMLInputElement>(null)
  const bodyScrollRef = useRef<HTMLDivElement>(null)
  const assetsSectionRef = useRef<HTMLElement>(null)
  const [vp, setVp] = useState(() => getFixedViewport())
  const [detailPresetId, setDetailPresetId] = useState<string | null>(initialDetailPresetId)
  const [spotlightDemoId, setSpotlightDemoId] = useState<string | null>(null)
  const [heroScrolled, setHeroScrolled] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [filterOpen, setFilterOpen] = useState(false)
  const [activeDims, setActiveDims] = useState<CinemaDimensionKey[]>([])
  const [pinnedIdsSnapshot, setPinnedIdsSnapshot] = useState<string[]>([])
  const selectedIdsRef = useRef(selectedIds)
  selectedIdsRef.current = selectedIds

  const activeDimKey = activeDims.join(',')

  // 仅在打开、切换筛选、从详情返回或修改搜索词时刷新置顶快照；当前页点选时不立即跳动重排
  useEffect(() => {
    if (!open || detailPresetId) return
    setPinnedIdsSnapshot(selectedIdsRef.current)
  }, [open, activeDimKey, detailPresetId, searchQuery])

  // 打开时同步目标状态，并在窗口缩放时保持居中大画幅适配
  useEffect(() => {
    if (!open) return
    setVp(getFixedViewport())
    setDetailPresetId(initialDetailPresetId)
    setSpotlightDemoId(null)
    setSearchOpen(false)
    setSearchQuery('')
    setFilterOpen(false)
    setActiveDims([])
    const onResize = () => setVp(getFixedViewport())
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [open, initialDetailPresetId])

  // 切换筛选或进入三级详情时滚动回到顶部
  useEffect(() => {
    setHeroScrolled(false)
    if (bodyScrollRef.current) {
      bodyScrollRef.current.scrollTop = 0
    }
  }, [open, activeDimKey, detailPresetId, spotlightDemoId])

  useEffect(() => {
    if (searchOpen) {
      window.setTimeout(() => searchInputRef.current?.focus(), 40)
    }
  }, [searchOpen])

  // Escape 层级返回：大图预览 → 三级详情 → 搜索栏 → 筛选条 → 关闭二级界面
  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      if (spotlightDemoId) {
        setSpotlightDemoId(null)
      } else if (detailPresetId) {
        setDetailPresetId(null)
      } else if (searchOpen) {
        setSearchOpen(false)
        setSearchQuery('')
      } else if (filterOpen) {
        setFilterOpen(false)
      } else {
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, spotlightDemoId, detailPresetId, searchOpen, filterOpen, onClose])

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds])

  const detailPreset = useMemo(
    () => (detailPresetId ? AGENT_REF_MAP.get(detailPresetId) ?? null : null),
    [detailPresetId],
  )

  const extraDemos = useMemo(
    () => (detailPreset ? detailPreset.demos.slice(1) : []),
    [detailPreset],
  )

  const spotlightIndex = useMemo(() => {
    if (!spotlightDemoId) return -1
    return extraDemos.findIndex((d) => d.id === spotlightDemoId)
  }, [extraDemos, spotlightDemoId])

  const spotlightDemo: AgentRefDemo | null =
    spotlightIndex >= 0 ? extraDemos[spotlightIndex] : null

  // 全量扁平风格库 + 8 维度交集（AND）筛选 + 关键词搜索
  const visiblePresets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    const base = AGENT_REF_PRESETS.filter((p) => {
      if (activeDims.length > 0) {
        const pDims = getPresetDimensions(p)
        for (const d of activeDims) {
          if (!pDims.includes(d)) return false
        }
      }
      if (q) {
        const dimLabels = getPresetDimensions(p)
          .map((d) => CINEMA_DIMENSION_MAP.get(d)?.label ?? '')
          .join(' ')
        const hay = `${p.label} ${p.tagline} ${p.summary} ${p.description} ${p.groupLabel} ${dimLabels}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
    const pinnedSet = new Set(pinnedIdsSnapshot)
    return [...base].sort((a, b) => (pinnedSet.has(a.id) ? 0 : 1) - (pinnedSet.has(b.id) ? 0 : 1))
  }, [activeDims, searchQuery, pinnedIdsSnapshot])

  if (!open) return null

  const isMobileVp = vp.width <= 767
  const panelW = isMobileVp
    ? Math.max(300, vp.width - 20)
    : Math.min(1040, Math.max(360, vp.width - 56))
  const panelH = isMobileVp
    ? Math.min(640, Math.max(400, vp.height - 48))
    : Math.min(540, Math.max(360, vp.height - 72))

  const toggleDim = (key: CinemaDimensionKey) => {
    setActiveDims((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    )
  }

  const jumpToDimFilter = (key: CinemaDimensionKey) => {
    setDetailPresetId(null)
    setSpotlightDemoId(null)
    setActiveDims([key])
    setFilterOpen(true)
  }

  const toggleAssetRef = (presetId: string, presetLabel: string, demo: AgentRefDemo) => {
    onToggleDemoAsUserRef({
      id: `demo-${presetId}-${demo.id}`,
      url: demo.url,
      kind: isVideoMediaUrl(demo.url) ? 'video' : 'image',
      name: `${presetLabel} · ${demo.caption}`,
    })
  }

  const stepSpotlight = (delta: number) => {
    if (extraDemos.length === 0 || spotlightIndex < 0) return
    const total = extraDemos.length
    const nextIdx = (spotlightIndex + delta + total) % total
    setSpotlightDemoId(extraDemos[nextIdx].id)
  }

  const coverDemo = detailPreset ? detailPreset.demos[0] : null
  const detailDims = detailPreset ? getPresetDimensions(detailPreset) : []
  const showFilterBar = filterOpen || activeDims.length > 0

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
            <div className={`fh-arm-l3-shell ${spotlightDemo ? 'is-spotlight' : ''}`}>
              <div className={`fh-arm-head is-l3 ${spotlightDemo ? '' : 'is-overlay'}`}>
                <div className="fh-arm-head-left">
                  <button
                    type="button"
                    className="fh-arm-back-btn"
                    onClick={() => {
                      if (spotlightDemo) {
                        setSpotlightDemoId(null)
                      } else {
                        setDetailPresetId(null)
                      }
                    }}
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
                className={`fh-arm-body is-l3 ${spotlightDemo ? 'is-spotlight' : ''}`}
                onScroll={(e) => {
                  if (!spotlightDemo) {
                    setHeroScrolled(e.currentTarget.scrollTop > 24)
                  }
                }}
              >
                {spotlightDemo ? (
                  <div className="fh-arm-spotlight">
                    <div className="fh-arm-spotlight-stage">
                      <button
                        type="button"
                        className="fh-arm-spot-nav is-prev"
                        aria-label="上一条参考素材"
                        onClick={() => stepSpotlight(-1)}
                      >
                        <ChevronLeft size={18} strokeWidth={2.1} />
                      </button>

                      <div className="fh-arm-spotlight-frame">
                        <DemoMedia url={spotlightDemo.url} alt={spotlightDemo.caption} />
                      </div>

                      <button
                        type="button"
                        className="fh-arm-spot-nav is-next"
                        aria-label="下一条参考素材"
                        onClick={() => stepSpotlight(1)}
                      >
                        <ChevronRight size={18} strokeWidth={2.1} />
                      </button>
                    </div>

                    <div className="fh-arm-spot-bar">
                      <div className="fh-arm-spot-meta">
                        <span className="fh-arm-spot-cap">{spotlightDemo.caption}</span>
                        <span className="fh-arm-spot-note">{spotlightDemo.note}</span>
                      </div>

                      <button
                        type="button"
                        className={`fh-arm-cite-action ${userRefUrls.has(spotlightDemo.url) ? 'is-added' : ''}`}
                        onClick={() => toggleAssetRef(detailPreset.id, detailPreset.label, spotlightDemo)}
                      >
                        {userRefUrls.has(spotlightDemo.url) ? (
                          <>
                            <Check size={13} strokeWidth={2.6} />
                            <span>已加入参考素材</span>
                          </>
                        ) : (
                          <>
                            <Plus size={13} strokeWidth={2.4} />
                            <span>作为素材引用</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <header className="fh-arm-ed-hero">
                      {coverDemo && (
                        <DemoMedia
                          className="fh-arm-ed-hero-bg"
                          url={coverDemo.url}
                          alt=""
                          ariaHidden
                        />
                      )}
                      <span className="fh-arm-ed-hero-scrim" aria-hidden="true" />
                      <div className="fh-arm-ed-hero-content">
                        <h2 className="fh-arm-ed-title">{detailPreset.label}</h2>
                        {detailDims.length > 0 && (
                          <div className="fh-arm-hero-dims" aria-label="涉及的影像维度">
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
                        )}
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
                      <button
                        type="button"
                        className={`fh-arm-scroll-cue ${heroScrolled ? 'is-hidden' : ''}`}
                        aria-label="向下滚动查看参考素材"
                        onClick={() => {
                          assetsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                        }}
                      >
                        <span className="fh-arm-scroll-bar" aria-hidden="true" />
                      </button>
                    </header>

                    <section ref={assetsSectionRef} className="fh-arm-ed-assets" aria-label="更多参考素材">
                      <div className="fh-arm-ed-assets-head">
                        <span className="fh-arm-ed-assets-title">更多参考素材（{extraDemos.length}）</span>
                      </div>

                      <div className="fh-arm-ed-grid is-flat">
                        {extraDemos.map((demo) => {
                          const cited = userRefUrls.has(demo.url)
                          return (
                            <div
                              key={`${detailPreset.id}-asset-${demo.id}`}
                              role="button"
                              tabIndex={0}
                              className={`fh-arm-asset-media ${cited ? 'is-cited' : ''}`}
                              aria-label={`预览参考素材：${demo.caption}`}
                              onClick={() => setSpotlightDemoId(demo.id)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault()
                                  setSpotlightDemoId(demo.id)
                                }
                              }}
                            >
                              <DemoMedia url={demo.url} alt={demo.caption} />
                            </div>
                          )
                        })}
                      </div>
                    </section>
                  </>
                )}
              </div>
            </div>
          ) : (
            <>
              {/* 全幅顶栏：影像风格词库 + 实时数量 + 8 维度筛选按钮 + 搜索 + 关闭 */}
              <div className="fh-arm-head">
                <div className="fh-arm-head-left">
                  <div className="fh-arm-term-line">
                    <span className="fh-arm-term-name">影像风格词库</span>
                    <span className="fh-arm-term-desc">
                      {activeDims.length > 0 || searchQuery.trim()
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
                          onClick={() => setSearchQuery('')}
                        >
                          <X size={11} strokeWidth={2.4} />
                        </button>
                      )}
                    </div>
                  ) : null}

                  <button
                    type="button"
                    className={`fh-arm-filter-btn ${showFilterBar ? 'is-active' : ''} ${activeDims.length > 0 ? 'has-selection' : ''}`}
                    aria-expanded={showFilterBar}
                    title="按 8 大专业影视维度交集筛选"
                    onClick={() => setFilterOpen((v) => !v)}
                  >
                    <SlidersHorizontal size={13} strokeWidth={2.1} />
                    <span>筛选</span>
                    {activeDims.length > 0 && (
                      <span className="fh-arm-filter-badge fh-tabular">{activeDims.length}</span>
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

              {/* 8 维度单层交集筛选条（无二级细分） */}
              {showFilterBar && (
                <div className="fh-arm-dim-bar" role="group" aria-label="按 8 大影视维度交集筛选">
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
                  {activeDims.length > 0 && (
                    <button
                      type="button"
                      className="fh-arm-dim-clear"
                      onClick={() => setActiveDims([])}
                    >
                      清空
                    </button>
                  )}
                </div>
              )}

              {/* 二级正文：全幅 4 列风格卡片网格 */}
              <div ref={bodyScrollRef} className="fh-arm-body">
                {visiblePresets.length > 0 ? (
                  <div className="fh-arm-l2-grid is-flat">
                    {visiblePresets.map((preset) => {
                      const isSelected = selectedSet.has(preset.id)
                      const coverUrl = preset.demos[0].url
                      const openDetail = () => {
                        setDetailPresetId(preset.id)
                        setSpotlightDemoId(null)
                      }
                      return (
                        <div
                          key={preset.id}
                          className={`fh-arm-l2-card ${isSelected ? 'is-selected' : ''}`}
                        >
                          <div className="fh-arm-cover">
                            <DemoMedia url={coverUrl} alt={preset.label} />
                            <button
                              type="button"
                              className="fh-arm-cover-hit"
                              aria-label={`查看 ${preset.label} 详细内容`}
                              onClick={openDetail}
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
                              title="查看详细说明与更多参考素材"
                              aria-label={`查看 ${preset.label} 详细内容`}
                              onClick={(e) => {
                                e.stopPropagation()
                                openDetail()
                              }}
                            >
                              <ArrowUpRight size={16} strokeWidth={2.2} />
                            </button>
                          </div>

                          <div className="fh-arm-l2-label">{preset.label}</div>
                        </div>
                      )
                    })}
                  </div>
                ) : (
                  <div className="fh-arm-empty">
                    没有同时涉及所选维度的风格，试试减少筛选维度或清空关键词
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
