import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { ChevronLeft, ChevronRight, Copy, Plus } from 'lucide-react'
import {
  PERSONALIZATION_KEYS,
  fetchPersonalizationState,
  fetchSkillCategories,
  fetchSkills,
  forkSkill,
  normalizeSkillType,
  resolvePersonalFileUrl,
  toggleSkillDefaultActive,
  type SkillDetailDto,
  type SkillListResponse,
  type SkillSummaryDto,
  type SkillType,
} from '../../api/personalization'
import { resolveMediaUrl } from '../../lib/mediaUrl'
import { Spinner } from '../../components/motion'
import { usePersonalizationStore } from '../../stores/personalizationStore'
import SkillDetailDrawer, { type SkillDrawerMode } from './SkillDetailDrawer'

type SkillScope = 'mine' | 'catalog'
type MineTypeFilter = '' | SkillType

const PAGE_SIZE = 24

const MINE_TYPE_FILTERS: Array<{ value: MineTypeFilter; label: string }> = [
  { value: '', label: '全部' },
  { value: 'STYLE', label: '风格配方' },
  { value: 'WORKFLOW', label: '导演技法' },
]

function resolveSkillCover(skill: SkillSummaryDto): string {
  if (skill.coverUrl) {
    return resolveMediaUrl(resolvePersonalFileUrl(skill.coverUrl))
  }
  const firstRef = skill.refAssets?.[0]
  if (firstRef) {
    return resolveMediaUrl(resolvePersonalFileUrl(firstRef.previewUrl || firstRef.fileRef))
  }
  return ''
}

function getSkillExcerpt(skill: SkillSummaryDto): string {
  const raw =
    (skill.skillType === 'STYLE' ? skill.promptFragment : '') ||
    skill.description ||
    skill.inputHint ||
    ''
  return raw.trim() || '点击查看与配置技能内容'
}

interface PillNotice {
  message: string
  isError?: boolean
  actionLabel?: string
  onAction?: () => void
}

export default function PersonalSkillsSection({
  searchQuery,
  createTriggerSeq,
}: {
  searchQuery: string
  createTriggerSeq: number
}) {
  const queryClient = useQueryClient()

  const [scope, setScope] = useState<SkillScope>('mine')
  const [mineType, setMineType] = useState<MineTypeFilter>('')
  const [catalogCategory, setCatalogCategory] = useState('')
  const [page, setPage] = useState(0)
  const [debouncedSearch, setDebouncedSearch] = useState(searchQuery.trim())
  const [drawerState, setDrawerState] = useState<SkillDrawerMode>({ kind: 'closed' })
  const [togglingId, setTogglingId] = useState<number | null>(null)
  const [forkingId, setForkingId] = useState<number | null>(null)
  const [notice, setNotice] = useState<PillNotice | null>(null)

  const prevCreateSeqRef = useRef(createTriggerSeq)
  const noticeTimerRef = useRef<number | null>(null)

  const showNotice = useCallback((next: PillNotice) => {
    setNotice(next)
    if (noticeTimerRef.current != null) window.clearTimeout(noticeTimerRef.current)
    noticeTimerRef.current = window.setTimeout(() => {
      setNotice(null)
      noticeTimerRef.current = null
    }, 3600)
  }, [])

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current != null) window.clearTimeout(noticeTimerRef.current)
    }
  }, [])

  // Debounce header search input
  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedSearch(searchQuery.trim())
      setPage(0)
    }, 240)
    return () => window.clearTimeout(t)
  }, [searchQuery])

  // Open create drawer whenever header "+ 新建技能" increments createTriggerSeq
  useEffect(() => {
    if (createTriggerSeq === prevCreateSeqRef.current) return
    prevCreateSeqRef.current = createTriggerSeq
    setDrawerState({
      kind: 'create',
      initialType: scope === 'mine' && mineType ? mineType : 'STYLE',
    })
  }, [createTriggerSeq, scope, mineType])

  // Track global default-active count from personalization state
  const { data: persState } = useQuery({
    queryKey: PERSONALIZATION_KEYS.state,
    queryFn: fetchPersonalizationState,
    staleTime: 60 * 1000,
  })
  const activeCount = persState?.profile?.activeSkillIds?.length ?? 0

  // Catalog categories (only fetched when browsing platform catalog)
  const { data: categories = [] } = useQuery({
    queryKey: [...PERSONALIZATION_KEYS.skills, 'categories'],
    queryFn: fetchSkillCategories,
    enabled: scope === 'catalog',
    staleTime: 10 * 60 * 1000,
  })

  const listQueryKey = useMemo(
    () => [
      ...PERSONALIZATION_KEYS.skills,
      scope,
      scope === 'mine' ? mineType : '',
      scope === 'catalog' ? catalogCategory : '',
      debouncedSearch,
      page,
    ],
    [scope, mineType, catalogCategory, debouncedSearch, page],
  )

  const { data, isLoading, isFetching } = useQuery({
    queryKey: listQueryKey,
    queryFn: () =>
      fetchSkills({
        scope,
        skillType: scope === 'mine' ? mineType : '',
        category: scope === 'catalog' ? catalogCategory : '',
        q: debouncedSearch || undefined,
        page,
        size: PAGE_SIZE,
      }),
    staleTime: 30 * 1000,
  })

  const items = data?.items ?? []
  const total = data?.total ?? 0
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  const toggleDefaultMutation = useMutation({
    mutationFn: ({ skill, nextActive }: { skill: SkillSummaryDto; nextActive: boolean }) =>
      toggleSkillDefaultActive(skill.id, nextActive),
    onMutate: async ({ skill, nextActive }) => {
      setTogglingId(skill.id)
      await queryClient.cancelQueries({ queryKey: listQueryKey })
      const prevList = queryClient.getQueryData<SkillListResponse>(listQueryKey)
      if (prevList) {
        queryClient.setQueryData<SkillListResponse>(listQueryKey, {
          ...prevList,
          items: prevList.items.map((item) =>
            item.id === skill.id ? { ...item, isDefaultActive: nextActive } : item,
          ),
        })
      }
      return { prevList }
    },
    onSuccess: (res, { skill }) => {
      showNotice({
        message: res.isDefaultActive
          ? `已设「${skill.name}」为默认生效`
          : `已取消「${skill.name}」默认生效`,
      })
      void queryClient.invalidateQueries({ queryKey: PERSONALIZATION_KEYS.skills })
      void queryClient.invalidateQueries({ queryKey: PERSONALIZATION_KEYS.state })
      void usePersonalizationStore.getState().refreshSkills()
    },
    onError: (err, _vars, ctx) => {
      if (ctx?.prevList) {
        queryClient.setQueryData(listQueryKey, ctx.prevList)
      }
      showNotice({
        message: err instanceof Error ? err.message : '最多同时启用 3 个默认技能',
        isError: true,
      })
    },
    onSettled: () => {
      setTogglingId(null)
    },
  })

  const forkMutation = useMutation({
    mutationFn: (skill: SkillSummaryDto) => forkSkill(skill.id),
    onMutate: (skill) => {
      setForkingId(skill.id)
    },
    onSuccess: (forked) => {
      void queryClient.invalidateQueries({ queryKey: PERSONALIZATION_KEYS.skills })
      void queryClient.invalidateQueries({ queryKey: PERSONALIZATION_KEYS.state })
      void usePersonalizationStore.getState().refreshSkills()
      showNotice({
        message: `已收为我的技能「${forked.name}」`,
        actionLabel: '打开编辑',
        onAction: () => {
          setNotice(null)
          setScope('mine')
          setMineType('')
          setPage(0)
          setDrawerState({ kind: 'detail', skillId: forked.id, initialSummary: forked })
        },
      })
    },
    onError: (err) => {
      showNotice({
        message: err instanceof Error ? err.message : '收为我的失败',
        isError: true,
      })
    },
    onSettled: () => {
      setForkingId(null)
    },
  })

  const handleScopeChange = (nextScope: SkillScope) => {
    if (nextScope === scope) return
    setScope(nextScope)
    setPage(0)
  }

  const handleResetFilters = () => {
    setMineType('')
    setCatalogCategory('')
    setPage(0)
  }

  const handleDrawerCreatedOrForked = (skill: SkillDetailDto, action: 'create' | 'fork') => {
    setScope('mine')
    if (action === 'create') {
      setMineType('')
    }
    setPage(0)
    setDrawerState({ kind: 'detail', skillId: skill.id, initialSummary: skill })
  }

  const hasActiveFilter = Boolean(
    debouncedSearch || (scope === 'mine' ? mineType : catalogCategory),
  )

  return (
    <div>
      {/* Top inline filter strip */}
      <div className="pl-filter-bar">
        <div className="pl-filter-left">
          <div className="pl-scope-tabs" role="tablist" aria-label="技能库范围">
            <button
              type="button"
              role="tab"
              aria-selected={scope === 'mine'}
              className={`pl-scope-tab ${scope === 'mine' ? 'is-active' : ''}`}
              onClick={() => handleScopeChange('mine')}
            >
              我的技能
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={scope === 'catalog'}
              className={`pl-scope-tab ${scope === 'catalog' ? 'is-active' : ''}`}
              onClick={() => handleScopeChange('catalog')}
            >
              平台精选
            </button>
          </div>

          <span className="pl-vsep" aria-hidden="true" />

          {scope === 'mine' ? (
            <div className="pl-filter-pills" role="tablist" aria-label="技能类型筛选">
              {MINE_TYPE_FILTERS.map((f) => {
                const active = mineType === f.value
                return (
                  <button
                    key={f.value || 'all'}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    className={`pl-filter-pill ${active ? 'is-active' : ''}`}
                    onClick={() => {
                      setMineType(f.value)
                      setPage(0)
                    }}
                  >
                    {f.label}
                  </button>
                )
              })}
            </div>
          ) : (
            <div
              className="pl-filter-pills"
              role="tablist"
              aria-label="精选分类筛选"
              style={{ flexWrap: 'nowrap', overflowX: 'auto', maxWidth: '100%', paddingBottom: 2 }}
            >
              <button
                type="button"
                role="tab"
                aria-selected={catalogCategory === ''}
                className={`pl-filter-pill ${catalogCategory === '' ? 'is-active' : ''}`}
                onClick={() => {
                  setCatalogCategory('')
                  setPage(0)
                }}
              >
                全部
              </button>
              {categories.map((cat) => {
                const active = catalogCategory === cat.id
                return (
                  <button
                    key={cat.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    className={`pl-filter-pill ${active ? 'is-active' : ''}`}
                    onClick={() => {
                      setCatalogCategory(cat.id)
                      setPage(0)
                    }}
                  >
                    <span>{cat.name}</span>
                    {cat.count > 0 && (
                      <span className="pl-tabular" style={{ opacity: 0.52, fontSize: 11 }}>
                        {cat.count}
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          )}
        </div>

        <div className="pl-section-right">
          {activeCount > 0 && (
            <span className="pl-sync-whisper pl-tabular">默认生效 {activeCount}/3</span>
          )}
        </div>
      </div>

      {/* Main Grid / Skeleton / Empty */}
      {isLoading ? (
        <SkillsSkeletonGrid />
      ) : items.length === 0 ? (
        scope === 'mine' && !hasActiveFilter ? (
          <div className="pl-empty">
            <div className="pl-empty-frame" aria-hidden="true">
              <span className="pl-empty-corner tl" />
              <span className="pl-empty-corner tr" />
              <span className="pl-empty-corner bl" />
              <span className="pl-empty-corner br" />
              <span
                style={{
                  fontFamily: 'var(--pl-font-mono)',
                  fontSize: 22,
                  fontWeight: 500,
                  lineHeight: 1,
                }}
              >
                /
              </span>
            </div>
            <div className="pl-empty-title">还没有个人技能</div>
            <div className="pl-empty-sub">
              将常用的风格配方或导演技法沉淀为可复用的 /技能，在任意画布一键召唤。
            </div>
            <div className="pl-empty-actions">
              <button
                type="button"
                className="pl-primary-btn"
                style={{ height: 36, padding: '0 18px 0 14px' }}
                onClick={() => setDrawerState({ kind: 'create', initialType: 'STYLE' })}
              >
                <Plus size={14} strokeWidth={2.4} />
                <span>新建技能</span>
              </button>
              <button
                type="button"
                className="pl-ghost-btn"
                style={{ height: 36, padding: '0 14px' }}
                onClick={() => handleScopeChange('catalog')}
              >
                浏览平台精选
              </button>
            </div>
          </div>
        ) : (
          <div className="pl-empty">
            <div className="pl-empty-frame" aria-hidden="true">
              <span className="pl-empty-corner tl" />
              <span className="pl-empty-corner tr" />
              <span className="pl-empty-corner bl" />
              <span className="pl-empty-corner br" />
              <span style={{ fontFamily: 'var(--pl-font-mono)', fontSize: 20 }}>/</span>
            </div>
            <div className="pl-empty-title">没有匹配的技能</div>
            <div className="pl-empty-sub">
              {debouncedSearch
                ? '尝试更换关键词，或切换技能范围继续浏览。'
                : '当前筛选下暂无内容。'}
            </div>
            <div className="pl-empty-actions">
              {(mineType || catalogCategory) && (
                <button type="button" className="pl-secondary-btn" onClick={handleResetFilters}>
                  重置筛选
                </button>
              )}
              {scope === 'mine' && (
                <button
                  type="button"
                  className="pl-primary-btn"
                  onClick={() =>
                    setDrawerState({ kind: 'create', initialType: mineType || 'STYLE' })
                  }
                >
                  <Plus size={14} strokeWidth={2.4} />
                  <span>新建技能</span>
                </button>
              )}
            </div>
          </div>
        )
      ) : (
        <>
          <div
            className="pl-grid"
            style={{ opacity: isFetching ? 0.68 : 1, transition: 'opacity 180ms ease' }}
          >
            {items.map((skill) => (
              <SkillDarkroomCard
                key={skill.id}
                skill={skill}
                toggling={togglingId === skill.id}
                forking={forkingId === skill.id}
                onOpen={() =>
                  setDrawerState({ kind: 'detail', skillId: skill.id, initialSummary: skill })
                }
                onToggleDefault={() =>
                  toggleDefaultMutation.mutate({
                    skill,
                    nextActive: !skill.isDefaultActive,
                  })
                }
                onFork={() => forkMutation.mutate(skill)}
              />
            ))}
          </div>

          {totalPages > 1 && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 14,
                marginTop: 32,
              }}
            >
              <button
                type="button"
                className="pl-secondary-btn"
                style={{ height: 32, padding: '0 12px', fontSize: 12 }}
                disabled={page <= 0}
                onClick={() => {
                  setPage((p) => Math.max(0, p - 1))
                  document.querySelector('.pl-scroll')?.scrollTo({ top: 0, behavior: 'smooth' })
                }}
              >
                <ChevronLeft size={14} />
                <span>上一页</span>
              </button>
              <span className="pl-tabular" style={{ fontSize: 12, color: 'var(--pl-ink-3)' }}>
                {page + 1} / {totalPages}
              </span>
              <button
                type="button"
                className="pl-secondary-btn"
                style={{ height: 32, padding: '0 12px', fontSize: 12 }}
                disabled={page + 1 >= totalPages}
                onClick={() => {
                  setPage((p) => Math.min(totalPages - 1, p + 1))
                  document.querySelector('.pl-scroll')?.scrollTo({ top: 0, behavior: 'smooth' })
                }}
              >
                <span>下一页</span>
                <ChevronRight size={14} />
              </button>
            </div>
          )}
        </>
      )}

      {/* Floating Monochrome Detail / Editor Drawer */}
      <SkillDetailDrawer
        state={drawerState}
        onClose={() => setDrawerState({ kind: 'closed' })}
        onSkillCreatedOrForked={handleDrawerCreatedOrForked}
        onSkillDeleted={() => {
          setDrawerState({ kind: 'closed' })
        }}
        onFeedback={(message, isError) => showNotice({ message, isError })}
      />

      {/* Quiet Monochrome Bottom Feedback Pill */}
      {typeof document !== 'undefined' &&
        createPortal(
          <div className="pl-portal-root">
            <AnimatePresence>
              {notice && (
                <motion.div
                  key="pl-skill-notice"
                  className="pl-undo-pill"
                  role="status"
                  aria-live="polite"
                  initial={{ opacity: 0, y: 18, x: '-50%' }}
                  animate={{ opacity: 1, y: 0, x: '-50%' }}
                  exit={{ opacity: 0, y: 14, x: '-50%' }}
                  transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                  style={
                    notice.isError
                      ? {
                          borderColor: 'rgba(248, 113, 113, 0.42)',
                          color: 'var(--pl-danger)',
                        }
                      : undefined
                  }
                >
                  <span>{notice.message}</span>
                  {notice.actionLabel && notice.onAction && (
                    <button
                      type="button"
                      className="pl-undo-btn"
                      onClick={notice.onAction}
                    >
                      {notice.actionLabel}
                    </button>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>,
          document.body,
        )}
    </div>
  )
}

/* ============================ Sub-components ============================ */

function SkillDarkroomCard({
  skill,
  toggling,
  forking,
  onOpen,
  onToggleDefault,
  onFork,
}: {
  skill: SkillSummaryDto
  toggling: boolean
  forking: boolean
  onOpen: () => void
  onToggleDefault: () => void
  onFork: () => void
}) {
  const [imgFailed, setImgFailed] = useState(false)
  const coverSrc = resolveSkillCover(skill)
  const showImage = Boolean(coverSrc) && !imgFailed
  const type = normalizeSkillType(skill.skillType)
  const typeWord = type === 'STYLE' ? '风格' : '技法'

  useEffect(() => {
    setImgFailed(false)
  }, [coverSrc])

  return (
    <article
      className="pl-card"
      tabIndex={0}
      role="button"
      aria-label={`查看技能 ${skill.name}`}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onOpen()
        }
      }}
    >
      <div className="pl-frame-wrap">
        <div className="pl-frame">
          {showImage ? (
            <>
              <img
                src={coverSrc}
                alt={skill.name}
                loading="lazy"
                className="pl-media"
                onError={() => setImgFailed(true)}
              />
              <div className="pl-frame-vignette" aria-hidden="true" />
            </>
          ) : (
            <div className="pl-typo-cover">
              <span className="pl-typo-cover-mark">
                / {type === 'STYLE' ? 'STYLE' : 'WORKFLOW'}
              </span>
              <div className="pl-typo-cover-excerpt">{getSkillExcerpt(skill)}</div>
            </div>
          )}

          {/* Hover-only Fork button on catalog (non-owned) cards */}
          {!skill.isOwned && (
            <div className="pl-card-hover-acts">
              <button
                type="button"
                className="pl-card-act-btn"
                title="收为我的"
                aria-label={`将「${skill.name}」收为我的技能`}
                disabled={forking}
                onClick={(e) => {
                  e.stopPropagation()
                  onFork()
                }}
              >
                {forking ? (
                  <Spinner size="sm" color="currentColor" />
                ) : (
                  <Copy size={13} strokeWidth={1.9} />
                )}
              </button>
            </div>
          )}
        </div>

        {/* 4-corner monochrome optical hover brackets */}
        <div className="pl-hover-corners" aria-hidden="true">
          {(['tl', 'tr', 'bl', 'br'] as const).map((pos) => (
            <span key={pos} className={`pl-corner ${pos}`}>
              <span className="pl-corner-breath">
                <svg viewBox="0 0 30 30" width="30" height="30" fill="none">
                  <path
                    d="M 1.75 26.5 L 1.75 17 A 15.25 15.25 0 0 1 17 1.75 L 26.5 1.75"
                    stroke="currentColor"
                    strokeWidth="3.5"
                    strokeLinecap="round"
                  />
                </svg>
              </span>
            </span>
          ))}
        </div>
      </div>

      {/* Single-line monochrome footnote: Name + 1 muted word + inline default switch */}
      <div className="pl-meta">
        <div className="pl-title-row">
          <div className="pl-title-main">
            <span className="pl-name" title={skill.name}>
              {skill.name}
            </span>
            <span className="pl-role-label">{typeWord}</span>
          </div>

          <div
            className="pl-meta-right"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
          >
            <span
              className="pl-role-label"
              style={skill.isDefaultActive ? { color: 'var(--pl-ink-2)' } : undefined}
            >
              默认
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={skill.isDefaultActive}
              aria-label={
                skill.isDefaultActive
                  ? `取消「${skill.name}」默认生效`
                  : `设「${skill.name}」为默认生效`
              }
              title={
                skill.isDefaultActive
                  ? '默认生效中（点击取消）'
                  : '设为默认生效（最多 3 项）'
              }
              disabled={toggling}
              className={`pl-switch is-sm ${skill.isDefaultActive ? 'is-on' : ''}`}
              onClick={onToggleDefault}
            >
              <span className="pl-switch-thumb" />
            </button>
          </div>
        </div>
      </div>
    </article>
  )
}

function SkillsSkeletonGrid() {
  return (
    <div className="pl-grid" aria-label="加载技能中">
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <div key={i} className="pl-card" style={{ pointerEvents: 'none' }}>
          <div className="pl-skel-frame" />
          <div className="pl-meta">
            <div className="pl-title-row">
              <div className="pl-title-main">
                <div className="pl-skel-line" style={{ width: '54%' }} />
                <div className="pl-skel-line" style={{ width: 28, height: 11 }} />
              </div>
              <div className="pl-skel-line" style={{ width: 42, height: 16, borderRadius: 999 }} />
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}
