import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  Aperture,
  ArrowLeft,
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Contrast,
  Film,
  Plus,
  Search,
  Sun,
  Timer,
  X,
} from 'lucide-react'
import { getFixedViewport } from '../workspace/menuPosition'
import {
  AGENT_REF_GROUPS,
  AGENT_REF_MAP,
  AGENT_REF_PRESETS,
  type AgentRefDemo,
  type AgentRefGroupKey,
  type HomeUserRef,
} from './homeData'

interface HomeAgentRefMenuProps {
  open: boolean
  activeGroup: AgentRefGroupKey
  onGroupChange: (group: AgentRefGroupKey) => void
  initialDetailPresetId: string | null
  selectedIds: string[]
  onTogglePreset: (id: string) => void
  userRefUrls: Set<string>
  onToggleDemoAsUserRef: (ref: HomeUserRef) => void
  onClose: () => void
}

const GROUP_ICONS: Record<AgentRefGroupKey, typeof Aperture> = {
  lens: Aperture,
  camera: Clapperboard,
  shutter: Timer,
  light: Sun,
  tone: Contrast,
  medium: Film,
}

export default function HomeAgentRefMenu({
  open,
  activeGroup,
  onGroupChange,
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
  const [pinnedIdsSnapshot, setPinnedIdsSnapshot] = useState<string[]>([])
  const selectedIdsRef = useRef(selectedIds)
  selectedIdsRef.current = selectedIds

  // 仅在打开、切换分类、从详情返回或修改搜索词时刷新置顶快照；当前页面点选时不立即跳动重排
  useEffect(() => {
    if (!open || detailPresetId) return
    setPinnedIdsSnapshot(selectedIdsRef.current)
  }, [open, activeGroup, detailPresetId, searchQuery])

  // 打开时同步目标状态，并在窗口缩放时保持居中大画幅适配
  useEffect(() => {
    if (!open) return
    setVp(getFixedViewport())
    setDetailPresetId(initialDetailPresetId)
    setSpotlightDemoId(null)
    setSearchOpen(false)
    setSearchQuery('')
    const onResize = () => setVp(getFixedViewport())
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [open, initialDetailPresetId])

  // 切换二级分类或进入三级详情时滚动回到顶部
  useEffect(() => {
    setHeroScrolled(false)
    if (bodyScrollRef.current) {
      bodyScrollRef.current.scrollTop = 0
    }
  }, [open, activeGroup, detailPresetId, spotlightDemoId])

  useEffect(() => {
    if (searchOpen) {
      window.setTimeout(() => searchInputRef.current?.focus(), 40)
    }
  }, [searchOpen])

  // Escape 层级返回：大图预览 → 三级详情 → 搜索栏 → 关闭二级界面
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
      } else {
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, spotlightDemoId, detailPresetId, searchOpen, onClose])

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds])

  const countsByGroup = useMemo(() => {
    const map: Record<AgentRefGroupKey, number> = {
      lens: 0,
      camera: 0,
      shutter: 0,
      light: 0,
      tone: 0,
      medium: 0,
    }
    for (const id of selectedIds) {
      const preset = AGENT_REF_MAP.get(id)
      if (preset) map[preset.group] += 1
    }
    return map
  }, [selectedIds])

  const activeGroupMeta = useMemo(
    () => AGENT_REF_GROUPS.find((g) => g.key === activeGroup) ?? AGENT_REF_GROUPS[0],
    [activeGroup],
  )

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

  const visiblePresets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    const base = !q
      ? AGENT_REF_PRESETS.filter((p) => p.group === activeGroup)
      : AGENT_REF_PRESETS.filter(
          (p) =>
            p.label.toLowerCase().includes(q) ||
            p.tagline.toLowerCase().includes(q) ||
            p.summary.toLowerCase().includes(q) ||
            p.description.toLowerCase().includes(q) ||
            p.groupLabel.toLowerCase().includes(q),
        )
    const pinnedSet = new Set(pinnedIdsSnapshot)
    return [...base].sort((a, b) => (pinnedSet.has(a.id) ? 0 : 1) - (pinnedSet.has(b.id) ? 0 : 1))
  }, [activeGroup, searchQuery, pinnedIdsSnapshot])

  if (!open) return null

  // 大画幅居中二级界面尺寸（基于未缩放的固定视口，避免 body { zoom: 1.2 } 下溢出；移动端全宽堆叠适配）
  const isMobileVp = vp.width <= 767
  const panelW = isMobileVp
    ? Math.max(300, vp.width - 20)
    : Math.min(940, Math.max(360, vp.width - 56))
  const panelH = isMobileVp
    ? Math.min(620, Math.max(400, vp.height - 48))
    : Math.min(448, Math.max(340, vp.height - 76))

  const handleSelectGroup = (group: AgentRefGroupKey) => {
    onGroupChange(group)
    setDetailPresetId(null)
    setSpotlightDemoId(null)
    setSearchOpen(false)
    setSearchQuery('')
  }

  const toggleAssetRef = (presetId: string, presetLabel: string, demo: AgentRefDemo) => {
    onToggleDemoAsUserRef({
      id: `demo-${presetId}-${demo.id}`,
      url: demo.url,
      kind: 'image',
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
        className="fh-portal-pop fh-arm-panel"
        role="dialog"
        aria-modal="true"
        aria-label="风格与影像词库"
        style={{
          width: panelW,
          height: panelH,
        }}
        onClick={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
      >
        {/* ============ 左侧六类纵向导航栏（镜头 / 运镜 / 快门 / 布光 / 影调 / 介质） ============ */}
        <aside className="fh-arm-sidebar" aria-label="参考分类">
          <div className="fh-arm-nav-list" role="tablist" aria-orientation={isMobileVp ? 'horizontal' : 'vertical'}>
            {AGENT_REF_GROUPS.map((g) => {
              const Icon = GROUP_ICONS[g.key]
              const active = !detailPreset
                ? activeGroup === g.key
                : detailPreset.group === g.key
              const count = countsByGroup[g.key]
              return (
                <button
                  key={g.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={`fh-arm-nav-item ${active ? 'is-active' : ''}`}
                  onClick={() => handleSelectGroup(g.key)}
                >
                  <Icon size={16} strokeWidth={active ? 2.15 : 1.8} className="fh-arm-nav-ico" />
                  <span className="fh-arm-nav-label">{g.label}</span>
                  {count > 0 && <span className="fh-arm-nav-count fh-tabular">{count}</span>}
                </button>
              )
            })}
          </div>
        </aside>

        {/* ============ 右侧主内容画布：二级代表图画廊 / 三级居中编辑式详情页 ============ */}
        <div className="fh-arm-main">
          {detailPreset ? (
            <div className={`fh-arm-l3-shell ${spotlightDemo ? 'is-spotlight' : ''}`}>
              {/* 三级顶栏：在详情态浮于全幅背景图之上；灯箱态常规顶置 */}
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

              {/* 三级正文：单图灯箱预览 OR 全幅背景简介区 + 下滚提示条 + 极简参考素材画廊 */}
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
                        aria-label="上一张参考素材"
                        onClick={() => stepSpotlight(-1)}
                      >
                        <ChevronLeft size={18} strokeWidth={2.1} />
                      </button>

                      <div className="fh-arm-spotlight-frame">
                        <img src={spotlightDemo.url} alt={spotlightDemo.caption} draggable={false} />
                      </div>

                      <button
                        type="button"
                        className="fh-arm-spot-nav is-next"
                        aria-label="下一张参考素材"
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
                    {/* 1. 全幅背景简介区：封面代表图作为纯视觉背景占满整个右侧区域，不做预览与引用 */}
                    <header className="fh-arm-ed-hero">
                      {coverDemo && (
                        <img
                          className="fh-arm-ed-hero-bg"
                          src={coverDemo.url}
                          alt=""
                          aria-hidden="true"
                          draggable={false}
                        />
                      )}
                      <span className="fh-arm-ed-hero-scrim" aria-hidden="true" />
                      <div className="fh-arm-ed-hero-content">
                        <h2 className="fh-arm-ed-title">{detailPreset.label}</h2>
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

                    {/* 2. 下方其余参考素材（纯图无下方文字、无右侧提示文字；可预览大图与直接引用素材） */}
                    <section ref={assetsSectionRef} className="fh-arm-ed-assets" aria-label="更多参考素材">
                      <div className="fh-arm-ed-assets-head">
                        <span className="fh-arm-ed-assets-title">更多参考素材（{extraDemos.length}）</span>
                      </div>

                      <div className="fh-arm-ed-grid">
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
                              <img src={demo.url} alt={demo.caption} loading="lazy" draggable={false} />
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
              {/* 二级顶栏：大字号术语直观解读 + 右上搜索与关闭 */}
              <div className="fh-arm-head">
                <div className="fh-arm-head-left">
                  {searchQuery.trim() ? (
                    <div className="fh-arm-term-line">
                      <span className="fh-arm-term-name">搜索结果</span>
                      <span className="fh-arm-term-desc">
                        共找到 {visiblePresets.length} 项匹配「{searchQuery.trim()}」
                      </span>
                    </div>
                  ) : (
                    <div className="fh-arm-term-line">
                      <span className="fh-arm-term-name">{activeGroupMeta.label}</span>
                      <span className="fh-arm-term-desc">
                        {activeGroupMeta.subtitle} · {visiblePresets.length} 项
                      </span>
                    </div>
                  )}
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

              {/* 二级正文：单张代表图卡片网格 + 居中纯名称 + 悬浮中央动效加号 & 右下角打开图标 */}
              <div ref={bodyScrollRef} className="fh-arm-body">
                {visiblePresets.length > 0 ? (
                  <div className="fh-arm-l2-grid">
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
                            <img src={coverUrl} alt={preset.label} loading="lazy" draggable={false} />
                            <button
                              type="button"
                              className="fh-arm-cover-hit"
                              aria-label={`查看 ${preset.label} 详细内容`}
                              onClick={openDetail}
                            />
                            <span className="fh-arm-cover-veil" aria-hidden="true" />

                            {/* 已选中静态小圆标（非悬停时保持画面通透，悬停后由中央大按钮接管） */}
                            {isSelected && (
                              <span className="fh-arm-selected-mark" aria-hidden="true">
                                <Check size={12} strokeWidth={2.8} />
                              </span>
                            )}

                            {/* 卡片中央：单纯带交互动效的 + / ✓ 按钮（点一下直接写入/移除提示词） */}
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

                            {/* 卡片右下角：极简打开详情图标（进一步查看详情与参考素材） */}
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

                          {/* 卡片下方仅居中展示名称，不放多余描述 */}
                          <button type="button" className="fh-arm-l2-label" onClick={openDetail}>
                            {preset.label}
                          </button>
                        </div>
                      )
                    })}
                  </div>
                ) : (
                  <div className="fh-arm-empty">未找到匹配的词条，试试其他关键词</div>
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
