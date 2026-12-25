import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { MoreHorizontal, Plus, Search, Upload, X } from 'lucide-react'
import CreatorDnaSection from './CreatorDnaSection'
import PersonalSkillsSection from './PersonalSkillsSection'
import PersonalAssetsSection from './PersonalAssetsSection'
import './personalization.css'

export type PersonalizationTab = 'taste' | 'skills' | 'assets'

const PILLARS: Array<{ id: PersonalizationTab; label: string }> = [
  { id: 'taste', label: '品味与记忆' },
  { id: 'skills', label: '个人技能' },
  { id: 'assets', label: '常驻资产' },
]

export default function LibraryPage({ initialTab }: { initialTab?: PersonalizationTab }) {
  const location = useLocation()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()

  const scrollRef = useRef<HTMLDivElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)

  const [scrolled, setScrolled] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [batchMode, setBatchMode] = useState(false)

  const [captureTriggerSeq, setCaptureTriggerSeq] = useState(0)
  const [createSkillSeq, setCreateSkillSeq] = useState(0)
  const [uploadAssetSeq, setUploadAssetSeq] = useState(0)

  const rawTabParam = searchParams.get('tab')

  const derivedTab: PersonalizationTab = useMemo(() => {
    if (location.pathname.startsWith('/skills')) return 'skills'
    if (rawTabParam === 'skills' || rawTabParam === 'presets') return 'skills'
    if (rawTabParam === 'assets' || rawTabParam === 'works') return 'assets'
    if (rawTabParam === 'taste') return 'taste'
    return initialTab ?? 'taste'
  }, [initialTab, location.pathname, rawTabParam])

  const [activeTab, setActiveTab] = useState<PersonalizationTab>(derivedTab)

  // Redirect legacy query params (?tab=presets -> skills, ?tab=works -> assets)
  useEffect(() => {
    if (rawTabParam === 'presets') {
      navigate('/library?tab=skills', { replace: true })
    } else if (rawTabParam === 'works') {
      navigate('/library?tab=assets', { replace: true })
    }
  }, [rawTabParam, navigate])

  useEffect(() => {
    setActiveTab(derivedTab)
  }, [derivedTab])

  const selectTab = (next: PersonalizationTab) => {
    if (next === activeTab && !location.pathname.startsWith('/skills')) return
    setActiveTab(next)
    setSearchQuery('')
    setSearchOpen(false)
    setBatchMode(false)
    if (scrollRef.current) scrollRef.current.scrollTop = 0
    setScrolled(false)
    if (next === 'taste') {
      navigate('/library', { replace: true })
    } else {
      navigate(`/library?tab=${next}`, { replace: true })
    }
  }

  const showSearch = activeTab === 'skills' || activeTab === 'assets'

  // Global keyboard shortcuts: '/' opens search; Esc peels search / batchMode when no drawer/modal is open
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      const inInput = Boolean(target?.closest('input, textarea, select, [contenteditable]'))

      if (e.key === '/' && showSearch && !inInput && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault()
        setSearchOpen(true)
        window.requestAnimationFrame(() => searchInputRef.current?.focus())
        return
      }

      if (e.key === 'Escape') {
        // Yield to active slide-over drawers, confirm modals, or popovers
        if (document.querySelector('.pl-drawer, .pl-modal, .pl-popover')) return
        if (searchOpen || searchQuery) {
          setSearchQuery('')
          setSearchOpen(false)
          searchInputRef.current?.blur()
        } else if (batchMode) {
          setBatchMode(false)
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [showSearch, searchOpen, searchQuery, batchMode])

  const handlePrimaryAction = () => {
    if (activeTab === 'taste') {
      setCaptureTriggerSeq((n) => n + 1)
    } else if (activeTab === 'skills') {
      setCreateSkillSeq((n) => n + 1)
    } else {
      setUploadAssetSeq((n) => n + 1)
    }
  }

  const primaryLabel =
    activeTab === 'taste' ? '记一条' : activeTab === 'skills' ? '新建技能' : '上传资产'

  return (
    <div className="pl-root">
      <div
        ref={scrollRef}
        className="pl-scroll"
        onScroll={(e) => {
          const next = e.currentTarget.scrollTop > 8
          if (next !== scrolled) setScrolled(next)
        }}
      >
        <header className={`pl-header ${scrolled ? 'is-scrolled' : ''}`}>
          <div className="pl-header-inner">
            <div className="pl-head-left">
              <h1 className="pl-title">个性化</h1>
              <span className="pl-vsep" aria-hidden="true" />
              <div className="pl-tabs" role="tablist" aria-label="个性化分区">
                {PILLARS.map((pillar) => {
                  const isActive = activeTab === pillar.id
                  return (
                    <button
                      key={pillar.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      className={`pl-tab ${isActive ? 'is-active' : ''}`}
                      onClick={() => selectTab(pillar.id)}
                    >
                      {pillar.label}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="pl-head-right">
              {showSearch && (
                <div className={`pl-search-shell ${searchOpen || searchQuery ? 'is-open' : ''}`}>
                  <button
                    type="button"
                    className="pl-search-trigger"
                    aria-label="搜索"
                    title="搜索 (/)"
                    onClick={() => {
                      setSearchOpen(true)
                      window.requestAnimationFrame(() => searchInputRef.current?.focus())
                    }}
                  >
                    <Search size={14} strokeWidth={1.85} />
                  </button>
                  <input
                    ref={searchInputRef}
                    className="pl-search-input"
                    value={searchQuery}
                    placeholder={activeTab === 'skills' ? '搜索技能…' : '搜索资产或标签…'}
                    aria-label={activeTab === 'skills' ? '搜索技能' : '搜索资产或标签'}
                    onFocus={() => setSearchOpen(true)}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onBlur={() => {
                      if (!searchQuery.trim()) setSearchOpen(false)
                    }}
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      className="pl-search-clear"
                      aria-label="清除搜索"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setSearchQuery('')
                        searchInputRef.current?.focus()
                      }}
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
              )}

              {activeTab === 'assets' && (
                <button
                  type="button"
                  className={`pl-icon-btn ${batchMode ? 'is-active' : ''}`}
                  aria-label="批量管理"
                  aria-pressed={batchMode}
                  title={batchMode ? '退出批量管理' : '批量管理'}
                  onClick={() => setBatchMode((v) => !v)}
                >
                  <MoreHorizontal size={15} strokeWidth={1.85} />
                </button>
              )}

              <button
                type="button"
                className="pl-primary-btn"
                onClick={handlePrimaryAction}
              >
                {activeTab === 'assets' ? (
                  <Upload size={13.5} strokeWidth={2.2} />
                ) : (
                  <Plus size={14} strokeWidth={2.3} />
                )}
                <span>{primaryLabel}</span>
              </button>
            </div>
          </div>
        </header>

        <div className="pl-content">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            >
              {activeTab === 'taste' ? (
                <CreatorDnaSection captureTriggerSeq={captureTriggerSeq} />
              ) : activeTab === 'skills' ? (
                <PersonalSkillsSection
                  searchQuery={searchQuery}
                  createTriggerSeq={createSkillSeq}
                />
              ) : (
                <PersonalAssetsSection
                  searchQuery={searchQuery}
                  uploadTriggerSeq={uploadAssetSeq}
                  batchMode={batchMode}
                  onBatchModeChange={setBatchMode}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </div>
  )
}
