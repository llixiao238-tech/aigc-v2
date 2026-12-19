import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import {
  ArrowUpRight,
  Check,
  CheckSquare,
  CircleCheck,
  Film,
  MoreHorizontal,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import { api } from '../../api/client'
import { Spinner } from '../../components/motion'
import { feedback } from '../../components/ui/feedback'
import { clampFixedMenuPos } from '../workspace/menuPosition'
import StylePickerModal, { type StyleSelection } from './StylePickerModal'
import './workshop.css'

/* ============================ Types ============================ */

type ProjectStatus = 'DRAFT' | 'ACTIVE' | 'COMPLETED'
type AspectRatio = 'RATIO_16_9' | 'RATIO_9_16'
type ShowType = 'ANIMATION' | 'LIVE_ACTION'

interface Project {
  id: string
  name: string
  status?: ProjectStatus
  aspectRatio?: AspectRatio
  showType?: ShowType
  styleKey?: string | null
  coverImage?: string
  cover?: string
  thumbnail?: string
  thumb?: string
  episodesCount?: number
  settingsCount?: number
  createdAt?: string
  updatedAt?: string
  deletedAt?: string
}

interface CardMenuState {
  project: Project
  left: number
  top: number
}

interface UtilityMenuPos {
  left: number
  top: number
}

/* ============================ Constants & Helpers ============================ */

const STATUS_TABS: Array<{ value: 'ALL' | ProjectStatus; label: string }> = [
  { value: 'ALL', label: '全部' },
  { value: 'ACTIVE', label: '进行中' },
  { value: 'COMPLETED', label: '已完成' },
]

const STATUS_LABEL: Record<ProjectStatus, string> = {
  DRAFT: '草稿',
  ACTIVE: '进行中',
  COMPLETED: '已完成',
}

const RATIO_LABEL: Record<AspectRatio, string> = {
  RATIO_16_9: '16:9',
  RATIO_9_16: '9:16',
}

const SHOWTYPE_LABEL: Record<ShowType, string> = {
  ANIMATION: '动画漫剧',
  LIVE_ACTION: '仿真人剧',
}

const STYLE_KEY_LABEL: Record<string, string> = {
  guofeng: '国风动漫',
  anime: '日系赛璐璐',
  pixar: '皮克斯 3D',
  realistic: '写实电影',
  ink: '水墨丹青',
  cyberpunk: '赛博朋克',
  'hk-comic': '港漫武侠',
  'picture-book': '治愈绘本',
  clay: '黏土定格',
  'hk-film': '港风胶片',
  korean: '韩式清透',
  epic: '古装史诗',
  noir: '悬疑暗调',
  urban: '都市轻喜',
  documentary: '纪实手持',
  action: '硬派动作',
}

function getCover(p: Project): string | undefined {
  const raw = p.coverImage || p.cover || p.thumbnail || p.thumb
  if (!raw) return undefined
  if (/^(https?:|data:|blob:|mock:|\/)/i.test(raw)) return raw
  return '/api/files/' + raw
}

function isVideoRef(ref?: string): boolean {
  if (!ref) return false
  return /\.(mp4|webm|mov|mkv)$/i.test(ref.split('#')[0].split('?')[0])
}

function formatFullTime(t?: string): string {
  if (!t) return '—'
  const d = new Date(t)
  if (Number.isNaN(d.getTime())) return String(t)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function formatCompactTime(t?: string): string {
  if (!t) return '—'
  const d = new Date(t)
  if (Number.isNaN(d.getTime())) return String(t)
  const diffMs = Date.now() - d.getTime()
  const diffMin = Math.floor(diffMs / 60_000)
  if (diffMin < 1) return '刚刚'
  if (diffMin < 60) return `${diffMin}分钟前`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${diffHr}小时前`
  const diffDay = Math.floor(diffHr / 24)
  if (diffDay === 1) return '昨天'
  if (diffDay < 7) return `${diffDay}天前`
  const pad = (n: number) => String(n).padStart(2, '0')
  const now = new Date()
  if (d.getFullYear() === now.getFullYear()) {
    return `${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
  }
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/* ============================ Page ============================ */

export default function WorkshopPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  const scrollRef = useRef<HTMLDivElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const utilBtnRef = useRef<HTMLButtonElement>(null)

  const [scrolled, setScrolled] = useState(false)

  // 可折叠极简搜索
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  useEffect(() => {
    const t = window.setTimeout(() => setSearch(searchInput.trim()), 280)
    return () => window.clearTimeout(t)
  }, [searchInput])

  // 内联状态切换
  const [statusFilter, setStatusFilter] = useState<'ALL' | ProjectStatus>('ALL')

  // 项目列表查询
  const { data: rawData, isLoading } = useQuery({
    queryKey: ['workshop-projects', search],
    queryFn: () =>
      api<Project[] | { items?: Project[]; data?: Project[]; list?: Project[] }>(
        '/api/workshop/projects' + (search ? `?name=${encodeURIComponent(search)}` : ''),
      ),
  })

  const allProjects: Project[] = useMemo(() => {
    if (!rawData) return []
    if (Array.isArray(rawData)) return rawData
    return rawData.items || rawData.data || rawData.list || []
  }, [rawData])

  const projects: Project[] = useMemo(() => {
    if (statusFilter === 'ALL') return allProjects
    return allProjects.filter((p) => (p.status || 'ACTIVE') === statusFilter)
  }, [allProjects, statusFilter])

  // 新建项目弹窗
  const [form, setForm] = useState<{
    name: string
    aspectRatio: AspectRatio
    showType: ShowType
  }>({ name: '', aspectRatio: 'RATIO_16_9', showType: 'ANIMATION' })
  const [formError, setFormError] = useState('')
  const [styleOpen, setStyleOpen] = useState(false)
  const [styleValue, setStyleValue] = useState<StyleSelection>({
    styleKey: null,
    styleSkillId: null,
    lightingSkillId: null,
    textureSkillId: null,
    aspectRatio: 'RATIO_16_9',
    episodeCount: 12,
    episodeDuration: null,
    story: '人物成长',
  })

  // 顶栏更多菜单（收纳批量选择 + 回收站）
  const [utilMenuPos, setUtilMenuPos] = useState<UtilityMenuPos | null>(null)

  // 单卡片操作菜单（Portal，支持点击 ··· 与右键）
  const [cardMenu, setCardMenu] = useState<CardMenuState | null>(null)

  // 批量选择状态
  const [batchMode, setBatchMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())

  // 重命名
  const [renameTarget, setRenameTarget] = useState<Project | null>(null)
  const [renameValue, setRenameValue] = useState('')

  // 回收站
  const [trashOpen, setTrashOpen] = useState(false)
  const { data: trashProjects = [] } = useQuery({
    queryKey: ['workshop-projects-trash'],
    queryFn: () => api<Project[]>('/api/workshop/projects/trash'),
    enabled: trashOpen || utilMenuPos !== null,
  })

  const restoreMutation = useMutation({
    mutationFn: (id: string) => api(`/api/workshop/projects/${id}/restore`, { method: 'POST' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['workshop-projects'] })
      queryClient.invalidateQueries({ queryKey: ['workshop-projects-trash'] })
    },
    onError: (err: unknown) =>
      feedback.error(err instanceof Error ? err.message : '恢复失败'),
  })

  const purgeMutation = useMutation({
    mutationFn: (id: string) => api(`/api/workshop/projects/${id}/purge`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['workshop-projects-trash'] }),
    onError: (err: unknown) =>
      feedback.error(err instanceof Error ? err.message : '彻底删除失败'),
  })

  const enterProject = useCallback(
    (id: string) => {
      navigate(`/workshop/${id}`)
    },
    [navigate],
  )

  const resetModal = () => {
    setStyleOpen(false)
    setForm({ name: '', aspectRatio: 'RATIO_16_9', showType: 'ANIMATION' })
    setFormError('')
  }

  const openCreate = () => {
    resetModal()
    setStyleValue({
      styleKey: null,
      styleSkillId: null,
      lightingSkillId: null,
      textureSkillId: null,
      aspectRatio: 'RATIO_16_9',
      episodeCount: 12,
      episodeDuration: null,
      story: '人物成长',
    })
    setStyleOpen(true)
  }

  const createMutation = useMutation({
    mutationFn: (payload: {
      name: string
      aspectRatio: AspectRatio
      showType: ShowType
      styleKey: string | null
      styleSkillId: number | null
      lightingSkillId: number | null
      textureSkillId: number | null
      episodeCount: number
      episodeDuration: number | null
      story: string
    }) =>
      api<Project>('/api/workshop/projects', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: (project) => {
      queryClient.invalidateQueries({ queryKey: ['workshop-projects'] })
      resetModal()
      enterProject(String(project.id))
    },
    onError: (err: unknown) => {
      setFormError(err instanceof Error ? err.message : '创建失败，请重试')
    },
  })

  const batchDeleteMutation = useMutation({
    mutationFn: async (ids: string[]) => {
      for (const id of ids) {
        await api(`/api/workshop/projects/${id}`, { method: 'DELETE' })
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['workshop-projects'] })
      queryClient.invalidateQueries({ queryKey: ['workshop-projects-trash'] })
      setBatchMode(false)
      setSelectedIds(new Set())
    },
    onError: (err: unknown) => {
      feedback.error(err instanceof Error ? err.message : '删除失败')
    },
  })

  const renameMutation = useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) =>
      api(`/api/workshop/projects/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ name }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['workshop-projects'] })
      setRenameTarget(null)
      setRenameValue('')
    },
    onError: (err: unknown) =>
      feedback.error(err instanceof Error ? err.message : '重命名失败'),
  })

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: ProjectStatus }) =>
      api(`/api/workshop/projects/${id}/status`, {
        method: 'PUT',
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['workshop-projects'] }),
    onError: (err: unknown) =>
      feedback.error(err instanceof Error ? err.message : '状态更新失败'),
  })

  const deleteOneMutation = useMutation({
    mutationFn: (id: string) => api(`/api/workshop/projects/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['workshop-projects'] })
      queryClient.invalidateQueries({ queryKey: ['workshop-projects-trash'] })
    },
    onError: (err: unknown) =>
      feedback.error(err instanceof Error ? err.message : '删除失败'),
  })

  const handleRenameSubmit = () => {
    if (!renameTarget) return
    const name = renameValue.trim()
    if (!name) return
    renameMutation.mutate({ id: renameTarget.id, name })
  }

  const handleDeleteOne = async (p: Project) => {
    const ok = await feedback.confirm({
      title: '移入回收站',
      message: `确认将项目「${p.name}」移入回收站？内容会完整保留，可在回收站中随时恢复。`,
      danger: true,
      confirmText: '移入回收站',
    })
    if (!ok) return
    deleteOneMutation.mutate(p.id)
  }

  const handleToggleStatus = (p: Project) => {
    const next: ProjectStatus = p.status === 'COMPLETED' ? 'ACTIVE' : 'COMPLETED'
    statusMutation.mutate({ id: p.id, status: next })
  }

  const handleCreateWithStyle = (style: StyleSelection) => {
    setFormError('')
    if (!form.name.trim()) {
      setFormError('请输入项目名称')
      return
    }
    createMutation.mutate({
      name: form.name.trim(),
      aspectRatio: style.aspectRatio,
      showType: form.showType,
      styleKey: style.styleKey,
      styleSkillId: style.styleSkillId,
      lightingSkillId: style.lightingSkillId,
      textureSkillId: style.textureSkillId,
      episodeCount: style.episodeCount,
      episodeDuration: style.episodeDuration,
      story: style.story,
    })
  }

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const handleCardClick = (p: Project) => {
    if (batchMode) {
      toggleSelect(p.id)
      return
    }
    enterProject(p.id)
  }

  const exitBatchMode = () => {
    setBatchMode(false)
    setSelectedIds(new Set())
  }

  const allSelected = projects.length > 0 && selectedIds.size === projects.length
  const toggleSelectAll = () => {
    if (allSelected) setSelectedIds(new Set())
    else setSelectedIds(new Set(projects.map((p) => p.id)))
  }

  const handleBatchDelete = () => {
    if (selectedIds.size === 0) return
    batchDeleteMutation.mutate(Array.from(selectedIds))
  }

  const openUtilityMenu = () => {
    if (utilMenuPos) {
      setUtilMenuPos(null)
      return
    }
    const btn = utilBtnRef.current
    if (!btn) return
    const r = btn.getBoundingClientRect()
    const pos = clampFixedMenuPos({
      anchorX: r.right,
      anchorY: r.bottom + 6,
      anchorTopY: r.top,
      menuWidth: 168,
      menuHeight: 92,
      alignRight: true,
      openUpIfOverflow: true,
    })
    setUtilMenuPos({ left: pos.left, top: pos.top })
  }

  const openCardMenuAt = (project: Project, anchorX: number, anchorY: number, anchorTopY?: number) => {
    const pos = clampFixedMenuPos({
      anchorX,
      anchorY,
      anchorTopY,
      menuWidth: 164,
      menuHeight: 158,
      alignRight: anchorTopY !== undefined,
      openUpIfOverflow: true,
    })
    setCardMenu({ project, left: pos.left, top: pos.top })
  }

  // 键盘快捷键：/ 唤起搜索，Escape 逐层收起
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      const inEditable =
        !!target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)

      if (e.key === '/' && !inEditable && !styleOpen && !renameTarget && !trashOpen) {
        e.preventDefault()
        setSearchOpen(true)
        window.setTimeout(() => searchInputRef.current?.focus(), 40)
        return
      }
      if (e.key === 'Escape') {
        if (cardMenu) {
          setCardMenu(null)
        } else if (utilMenuPos) {
          setUtilMenuPos(null)
        } else if (renameTarget) {
          setRenameTarget(null)
        } else if (trashOpen) {
          setTrashOpen(false)
        } else if (batchMode) {
          exitBatchMode()
        } else if (searchOpen && !searchInput) {
          setSearchOpen(false)
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [cardMenu, utilMenuPos, renameTarget, trashOpen, batchMode, searchOpen, searchInput, styleOpen])

  // 与首页一致的平滑连续呼吸滚屏动效 + 顶栏滚动态检测
  const projectKeySig = useMemo(() => projects.map((p) => p.id).join(','), [projects])

  useEffect(() => {
    const scroller = scrollRef.current
    if (!scroller) return

    const onScrollHeader = () => {
      setScrolled(scroller.scrollTop > 8)
    }
    onScrollHeader()
    scroller.addEventListener('scroll', onScrollHeader, { passive: true })

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return () => scroller.removeEventListener('scroll', onScrollHeader)
    }

    interface BreathState {
      el: HTMLElement
      col: number
      o: number
      y: number
      s: number
      rx: number
      to: number
      ty: number
      ts: number
      trx: number
    }

    const states: BreathState[] = Array.from(
      scroller.querySelectorAll<HTMLElement>('[data-wp-breath]'),
    ).map((el) => ({
      el,
      col: Number(el.dataset.wpCol || '0') || 0,
      o: 1,
      y: 0,
      s: 1,
      rx: 0,
      to: 1,
      ty: 0,
      ts: 1,
      trx: 0,
    }))

    let rafId: number | null = null

    const applyVisual = (st: BreathState) => {
      st.el.style.opacity = st.o.toFixed(3)
      st.el.style.transform = `perspective(1200px) translate3d(0, ${st.y.toFixed(1)}px, 0) scale(${st.s.toFixed(4)}) rotateX(${st.rx.toFixed(2)}deg)`
    }

    const computeTargets = (snap: boolean) => {
      const sRect = scroller.getBoundingClientRect()
      const vh = Math.max(1, sRect.height)
      const enterBand = vh * 0.48
      const exitBand = vh * 0.34

      for (const st of states) {
        const r = st.el.getBoundingClientRect()
        const relTop = r.top - sRect.top
        const relBot = r.bottom - sRect.top
        const stagger = st.col * 36

        const enterRaw = Math.max(0, Math.min(1, (vh + 28 - (relTop + stagger)) / enterBand))
        const exitRaw = Math.max(0, Math.min(1, (relBot + 16) / exitBand))
        const raw = Math.min(enterRaw, exitRaw)
        const eased = raw * raw * (3 - 2 * raw)

        st.to = 0.14 + 0.86 * eased
        if (enterRaw < exitRaw) {
          st.ts = 0.93 + 0.07 * eased
          st.ty = (1 - eased) * 34
          st.trx = (1 - eased) * 3.4
        } else if (exitRaw < enterRaw) {
          st.ts = 0.945 + 0.055 * eased
          st.ty = -(1 - eased) * 20
          st.trx = -(1 - eased) * 2.4
        } else {
          st.ts = 1
          st.ty = 0
          st.trx = 0
        }

        if (snap) {
          st.o = st.to
          st.y = st.ty
          st.s = st.ts
          st.rx = st.trx
          applyVisual(st)
        }
      }
    }

    const tick = () => {
      let moving = false
      const damp = 0.14
      for (const st of states) {
        const doVal = st.to - st.o
        const dyVal = st.ty - st.y
        const dsVal = st.ts - st.s
        const drxVal = st.trx - st.rx
        if (
          Math.abs(doVal) > 0.002 ||
          Math.abs(dyVal) > 0.08 ||
          Math.abs(dsVal) > 0.0004 ||
          Math.abs(drxVal) > 0.02
        ) {
          st.o += doVal * damp
          st.y += dyVal * damp
          st.s += dsVal * damp
          st.rx += drxVal * damp
          moving = true
        } else {
          st.o = st.to
          st.y = st.ty
          st.s = st.ts
          st.rx = st.trx
        }
        applyVisual(st)
      }
      if (moving) rafId = window.requestAnimationFrame(tick)
      else rafId = null
    }

    const schedule = () => {
      computeTargets(false)
      if (rafId === null) rafId = window.requestAnimationFrame(tick)
    }

    computeTargets(true)
    scroller.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    return () => {
      scroller.removeEventListener('scroll', onScrollHeader)
      scroller.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      if (rafId !== null) window.cancelAnimationFrame(rafId)
      for (const st of states) {
        st.el.style.opacity = ''
        st.el.style.transform = ''
      }
    }
  }, [projectKeySig, isLoading])

  /* ============================ Render ============================ */

  const showSearchField = searchOpen || searchInput.length > 0

  return (
    <div className="wp-root">
      <div ref={scrollRef} className="wp-scroll">
        {/* 极简粘性顶栏（单行紧凑 · 无演示案例 · 仅保留高频直达动作） */}
        <header className={`wp-header ${scrolled ? 'is-scrolled' : ''}`}>
          <div className="wp-header-inner">
            <div className="wp-head-left">
              <div className="wp-title-group">
                <h1 className="wp-title">项目</h1>
                <span className="wp-count wp-tabular">
                  {isLoading ? '…' : String(projects.length)}
                </span>
              </div>

              <span className="wp-vsep" aria-hidden="true" />

              <div className="wp-tabs" role="tablist" aria-label="项目状态筛选">
                {STATUS_TABS.map((tab) => {
                  const active = statusFilter === tab.value
                  return (
                    <button
                      key={tab.value}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      className={`wp-tab ${active ? 'is-active' : ''}`}
                      onClick={() => setStatusFilter(tab.value)}
                    >
                      {active && (
                        <motion.span
                          layoutId="wp-status-pill"
                          className="wp-tab-bg"
                          transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                        />
                      )}
                      <span className="wp-tab-label">{tab.label}</span>
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="wp-head-right">
              {batchMode ? (
                <button
                  type="button"
                  className="wp-secondary-btn"
                  onClick={exitBatchMode}
                >
                  完成选择
                </button>
              ) : (
                <>
                  {/* 可折叠搜索胶囊 */}
                  <div className={`wp-search-shell ${showSearchField ? 'is-open' : ''}`}>
                    <button
                      type="button"
                      className="wp-search-trigger"
                      aria-label="搜索项目"
                      title="搜索项目 (/)"
                      onClick={() => {
                        setSearchOpen(true)
                        window.setTimeout(() => searchInputRef.current?.focus(), 40)
                      }}
                    >
                      <Search size={14} strokeWidth={2} />
                    </button>
                    {showSearchField && (
                      <>
                        <input
                          ref={searchInputRef}
                          type="text"
                          className="wp-search-input"
                          placeholder="搜索项目…"
                          aria-label="搜索项目名称"
                          value={searchInput}
                          onChange={(e) => setSearchInput(e.target.value)}
                          onBlur={() => {
                            if (!searchInput.trim()) setSearchOpen(false)
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') {
                              if (searchInput) setSearchInput('')
                              else setSearchOpen(false)
                            }
                          }}
                        />
                        {searchInput && (
                          <button
                            type="button"
                            className="wp-search-clear"
                            aria-label="清除搜索"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => {
                              setSearchInput('')
                              searchInputRef.current?.focus()
                            }}
                          >
                            <X size={12} />
                          </button>
                        )}
                      </>
                    )}
                  </div>

                  {/* 更多管理菜单（收敛批量选择与回收站） */}
                  <button
                    ref={utilBtnRef}
                    type="button"
                    className={`wp-icon-btn ${utilMenuPos ? 'is-active' : ''}`}
                    aria-label="更多管理操作"
                    aria-expanded={utilMenuPos !== null}
                    title="更多管理操作"
                    onClick={openUtilityMenu}
                  >
                    <MoreHorizontal size={15} strokeWidth={2} />
                  </button>

                  {/* 唯一纯白高反差主操作 */}
                  <button
                    type="button"
                    className="wp-primary-btn"
                    data-tour="create-project"
                    onClick={openCreate}
                  >
                    <Plus size={14} strokeWidth={2.5} />
                    <span>新建项目</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </header>

        {/* 主画幅区 */}
        <div className="wp-content">
          {isLoading ? (
            <SkeletonGrid />
          ) : projects.length === 0 ? (
            <EmptyState
              hasSearch={!!search}
              hasStatusFilter={statusFilter !== 'ALL'}
              onResetFilter={() => {
                setSearchInput('')
                setSearch('')
                setStatusFilter('ALL')
              }}
              onCreate={openCreate}
            />
          ) : (
            <div className="wp-grid">
              {projects.map((p, idx) => (
                <div
                  key={p.id}
                  className="wp-breath-item"
                  data-wp-breath
                  data-wp-col={idx % 3}
                >
                  <ProjectCard
                    project={p}
                    batchMode={batchMode}
                    selected={selectedIds.has(p.id)}
                    menuOpen={cardMenu?.project.id === p.id}
                    onClick={() => handleCardClick(p)}
                    onOpenMenu={(anchorX, anchorY, anchorTopY) =>
                      openCardMenuAt(p, anchorX, anchorY, anchorTopY)
                    }
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 顶栏更多管理菜单 Portal */}
      {utilMenuPos &&
        createPortal(
          <div className="wp-portal-root">
            <div className="wp-popover-backdrop" onClick={() => setUtilMenuPos(null)} />
            <div
              className="wp-popover"
              role="menu"
              style={{ left: utilMenuPos.left, top: utilMenuPos.top, width: 168 }}
            >
              <button
                type="button"
                role="menuitem"
                className="wp-pop-item"
                disabled={projects.length === 0}
                onClick={() => {
                  setUtilMenuPos(null)
                  setBatchMode(true)
                  setSelectedIds(new Set())
                }}
              >
                <CheckSquare size={14} strokeWidth={1.9} />
                <span>批量选择</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="wp-pop-item"
                onClick={() => {
                  setUtilMenuPos(null)
                  setTrashOpen(true)
                }}
              >
                <RotateCcw size={14} strokeWidth={1.9} />
                <span>回收站</span>
                {trashProjects.length > 0 && (
                  <span className="wp-pop-badge wp-tabular">{trashProjects.length}</span>
                )}
              </button>
            </div>
          </div>,
          document.body,
        )}

      {/* 单项目右键 / 更多操作菜单 Portal */}
      {cardMenu &&
        createPortal(
          <div className="wp-portal-root">
            <div
              className="wp-popover-backdrop"
              onClick={() => setCardMenu(null)}
              onContextMenu={(e) => {
                e.preventDefault()
                setCardMenu(null)
              }}
            />
            <div
              className="wp-popover"
              role="menu"
              style={{ left: cardMenu.left, top: cardMenu.top, width: 164 }}
            >
              <button
                type="button"
                role="menuitem"
                className="wp-pop-item"
                onClick={() => {
                  const id = cardMenu.project.id
                  setCardMenu(null)
                  enterProject(id)
                }}
              >
                <ArrowUpRight size={14} strokeWidth={1.9} />
                <span>打开项目</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="wp-pop-item"
                onClick={() => {
                  const target = cardMenu.project
                  setCardMenu(null)
                  setRenameTarget(target)
                  setRenameValue(target.name)
                }}
              >
                <Pencil size={14} strokeWidth={1.9} />
                <span>重命名</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="wp-pop-item"
                onClick={() => {
                  const target = cardMenu.project
                  setCardMenu(null)
                  handleToggleStatus(target)
                }}
              >
                {cardMenu.project.status === 'COMPLETED' ? (
                  <RotateCcw size={14} strokeWidth={1.9} />
                ) : (
                  <CircleCheck size={14} strokeWidth={1.9} />
                )}
                <span>
                  {cardMenu.project.status === 'COMPLETED' ? '恢复进行中' : '标记为已完成'}
                </span>
              </button>
              <div className="wp-pop-sep" />
              <button
                type="button"
                role="menuitem"
                className="wp-pop-item is-danger"
                onClick={() => {
                  const target = cardMenu.project
                  setCardMenu(null)
                  handleDeleteOne(target)
                }}
              >
                <Trash2 size={14} strokeWidth={1.9} />
                <span>移入回收站</span>
              </button>
            </div>
          </div>,
          document.body,
        )}

      {/* 创建项目弹窗（暗房纯黑白视觉） */}
      <StylePickerModal
        open={styleOpen}
        mode="create"
        name={form.name}
        showType={form.showType}
        createError={formError}
        onNameChange={(v) => setForm((prev) => ({ ...prev, name: v }))}
        onShowTypeChange={(v) => setForm((prev) => ({ ...prev, showType: v }))}
        value={styleValue}
        showRatio
        submitting={createMutation.isPending}
        onCancel={() => {
          setStyleOpen(false)
          setFormError('')
        }}
        onConfirm={handleCreateWithStyle}
      />

      {/* 重命名弹窗（Portal 脱离主内容列裁切，始终居中覆盖整视口） */}
      {createPortal(
        <AnimatePresence>
          {renameTarget && (
            <motion.div
              className="wp-modal-overlay wp-portal-root"
              onClick={(e) => e.target === e.currentTarget && setRenameTarget(null)}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
            >
              <motion.div
                className="wp-modal"
                role="dialog"
                aria-modal="true"
                aria-label="重命名项目"
                onClick={(e) => e.stopPropagation()}
                initial={{ scale: 0.96, y: 10, opacity: 0 }}
                animate={{ scale: 1, y: 0, opacity: 1 }}
                exit={{ scale: 0.97, y: 6, opacity: 0 }}
                transition={{ type: 'spring', damping: 28, stiffness: 340 }}
              >
                <div className="wp-modal-head">
                  <span className="wp-modal-title">
                    <Pencil size={15} strokeWidth={2} />
                    重命名项目
                  </span>
                  <button
                    type="button"
                    className="wp-modal-close"
                    aria-label="关闭"
                    onClick={() => setRenameTarget(null)}
                  >
                    <X size={15} />
                  </button>
                </div>
                <input
                  className="wp-text-input"
                  autoFocus
                  value={renameValue}
                  onChange={(e) => setRenameValue(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleRenameSubmit()
                    if (e.key === 'Escape') setRenameTarget(null)
                  }}
                  placeholder="输入新的项目名称"
                />
                <div className="wp-modal-actions">
                  <button
                    type="button"
                    className="wp-secondary-btn"
                    onClick={() => setRenameTarget(null)}
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    className="wp-primary-btn"
                    style={{ padding: '0 18px' }}
                    disabled={!renameValue.trim() || renameMutation.isPending}
                    onClick={handleRenameSubmit}
                  >
                    {renameMutation.isPending ? '保存中…' : '保存'}
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}

      {/* 回收站弹窗（Portal 脱离主内容列裁切，始终居中覆盖整视口） */}
      {createPortal(
        <AnimatePresence>
          {trashOpen && (
            <motion.div
              className="wp-modal-overlay wp-portal-root"
              onClick={(e) => e.target === e.currentTarget && setTrashOpen(false)}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
            >
              <motion.div
                className="wp-modal is-wide"
                role="dialog"
                aria-modal="true"
                aria-label="回收站"
                onClick={(e) => e.stopPropagation()}
                initial={{ scale: 0.96, y: 10, opacity: 0 }}
                animate={{ scale: 1, y: 0, opacity: 1 }}
                exit={{ scale: 0.97, y: 6, opacity: 0 }}
                transition={{ type: 'spring', damping: 28, stiffness: 340 }}
              >
                <div className="wp-modal-head">
                  <span className="wp-modal-title">
                    <RotateCcw size={15} strokeWidth={2} />
                    回收站
                  </span>
                  <button
                    type="button"
                    className="wp-modal-close"
                    aria-label="关闭回收站"
                    onClick={() => setTrashOpen(false)}
                  >
                    <X size={15} />
                  </button>
                </div>
                <p className="wp-modal-desc">
                  已删除的项目会暂存于此，恢复后内容完整可用；彻底删除不可撤销。
                </p>

                {trashProjects.length === 0 ? (
                  <div className="wp-trash-empty">回收站为空</div>
                ) : (
                  <div className="wp-trash-list">
                    {trashProjects.map((tp) => (
                      <div key={tp.id} className="wp-trash-row">
                        <div className="wp-trash-info">
                          <span className="wp-trash-name">{tp.name}</span>
                          <span className="wp-trash-time wp-tabular">
                            删除于 {formatFullTime(tp.deletedAt)}
                          </span>
                        </div>
                        <div className="wp-trash-btns">
                          <button
                            type="button"
                            className="wp-secondary-btn"
                            style={{ height: 30, padding: '0 12px', fontSize: 12 }}
                            disabled={restoreMutation.isPending}
                            onClick={() => restoreMutation.mutate(tp.id)}
                          >
                            恢复
                          </button>
                          <button
                            type="button"
                            className="wp-danger-btn"
                            style={{ height: 30, padding: '0 12px', fontSize: 12 }}
                            disabled={purgeMutation.isPending}
                            onClick={async () => {
                              const ok = await feedback.confirm({
                                title: '彻底删除',
                                message: `彻底删除「${tp.name}」？画布、分镜与生成记录都会一并清除，不可恢复。`,
                                danger: true,
                                confirmText: '彻底删除',
                              })
                              if (ok) purgeMutation.mutate(tp.id)
                            }}
                          >
                            彻底删除
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="wp-modal-actions">
                  <button
                    type="button"
                    className="wp-primary-btn"
                    style={{ padding: '0 18px' }}
                    onClick={() => setTrashOpen(false)}
                  >
                    完成
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}

      {/* 底部批量选择浮动胶囊 */}
      <AnimatePresence>
        {batchMode && (
          <motion.div
            className="wp-batch-dock"
            initial={{ y: 64, x: '-50%', opacity: 0 }}
            animate={{ y: 0, x: '-50%', opacity: 1 }}
            exit={{ y: 64, x: '-50%', opacity: 0 }}
            transition={{ type: 'spring', damping: 28, stiffness: 320 }}
          >
            <button type="button" className="wp-batch-all" onClick={toggleSelectAll}>
              <span className={`wp-batch-box ${allSelected ? 'is-checked' : ''}`}>
                {allSelected && <Check size={11} strokeWidth={3} />}
              </span>
              <span>全选</span>
            </button>

            <span className="wp-vsep" aria-hidden="true" />

            <span className="wp-batch-count wp-tabular">
              已选 <strong>{selectedIds.size}</strong> 项
            </span>

            <span className="wp-vsep" aria-hidden="true" />

            <button
              type="button"
              className="wp-secondary-btn"
              style={{ height: 32, padding: '0 14px' }}
              onClick={exitBatchMode}
            >
              取消
            </button>
            <button
              type="button"
              className="wp-danger-btn"
              style={{ height: 32, padding: '0 15px' }}
              disabled={selectedIds.size === 0 || batchDeleteMutation.isPending}
              onClick={handleBatchDelete}
            >
              {batchDeleteMutation.isPending ? (
                <Spinner size="sm" />
              ) : (
                <Trash2 size={13} strokeWidth={2} />
              )}
              <span>移入回收站</span>
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

/* ============================ Sub-components ============================ */

function ProjectCard({
  project,
  batchMode,
  selected,
  menuOpen,
  onClick,
  onOpenMenu,
}: {
  project: Project
  batchMode: boolean
  selected: boolean
  menuOpen: boolean
  onClick: () => void
  onOpenMenu: (anchorX: number, anchorY: number, anchorTopY?: number) => void
}) {
  const cover = getCover(project)
  const isVideo = isVideoRef(cover)
  const videoRef = useRef<HTMLVideoElement>(null)
  const [coverFailed, setCoverFailed] = useState(false)
  const [videoPlaying, setVideoPlaying] = useState(false)

  const status: ProjectStatus = project.status || 'ACTIVE'
  const ratioText = RATIO_LABEL[project.aspectRatio || 'RATIO_16_9']
  const showTypeText = SHOWTYPE_LABEL[project.showType || 'ANIMATION']
  const styleLabel = project.styleKey ? STYLE_KEY_LABEL[project.styleKey] : undefined
  const lastActivity = project.updatedAt || project.createdAt
  const monogram = project.name?.trim().slice(0, 1).toUpperCase() || 'F'

  const metaParts: string[] = [showTypeText]
  if (styleLabel) metaParts.push(styleLabel)
  if ((project.episodesCount ?? 0) > 0) metaParts.push(`${project.episodesCount} 集`)
  if ((project.settingsCount ?? 0) > 0) metaParts.push(`${project.settingsCount} 设定`)

  const handleMouseEnter = () => {
    if (isVideo && videoRef.current) {
      videoRef.current
        .play()
        .then(() => setVideoPlaying(true))
        .catch(() => {})
    }
  }

  const handleMouseLeave = () => {
    if (isVideo && videoRef.current) {
      videoRef.current.pause()
      setVideoPlaying(false)
    }
  }

  return (
    <article
      className={`wp-card ${selected ? 'is-selected' : ''}`}
      onClick={onClick}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onContextMenu={(e) => {
        if (batchMode) return
        e.preventDefault()
        onOpenMenu(e.clientX, e.clientY)
      }}
    >
      <div className="wp-frame">
        {cover && !coverFailed ? (
          isVideo ? (
            <video
              ref={videoRef}
              src={`${cover}#t=0.3`}
              muted
              playsInline
              loop
              preload="metadata"
              className="wp-cover"
              onError={() => setCoverFailed(true)}
            />
          ) : (
            <img
              src={cover}
              alt={project.name}
              loading="lazy"
              className="wp-cover"
              onError={() => setCoverFailed(true)}
            />
          )
        ) : (
          <div className="wp-slate" aria-hidden="true">
            <div className="wp-slate-grid" />
            <span className="wp-slate-corner tl" />
            <span className="wp-slate-corner tr" />
            <span className="wp-slate-corner bl" />
            <span className="wp-slate-corner br" />
            <span className="wp-slate-glyph">{monogram}</span>
          </div>
        )}

        <div className="wp-frame-vignette" aria-hidden="true" />

        {isVideo && !coverFailed && (
          <span
            className={`wp-video-pill ${videoPlaying ? 'is-playing' : ''}`}
            aria-hidden="true"
          >
            <Play size={9} fill="currentColor" strokeWidth={0} style={{ marginLeft: 1 }} />
          </span>
        )}

        <span className="wp-ratio-stamp wp-tabular">{ratioText}</span>

        {batchMode ? (
          <span
            className={`wp-select-check ${selected ? 'is-selected' : ''}`}
            aria-hidden="true"
          >
            {selected && <Check size={13} strokeWidth={3} />}
          </span>
        ) : (
          <button
            type="button"
            className={`wp-more-btn ${menuOpen ? 'is-open' : ''}`}
            aria-label={`项目「${project.name}」操作`}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={(e) => {
              e.stopPropagation()
              const r = e.currentTarget.getBoundingClientRect()
              onOpenMenu(r.right, r.bottom + 6, r.top)
            }}
          >
            <MoreHorizontal size={15} strokeWidth={2} />
          </button>
        )}
      </div>

      <div className="wp-meta">
        <div className="wp-title-row">
          <span className="wp-name" title={project.name}>
            {project.name}
          </span>
          <span className="wp-time wp-tabular" title={formatFullTime(lastActivity)}>
            {formatCompactTime(lastActivity)}
          </span>
        </div>

        <div className="wp-sub-row">
          <span className="wp-status-inline">
            {status === 'COMPLETED' ? (
              <Check size={11} strokeWidth={2.6} aria-hidden="true" />
            ) : (
              <span
                className={`wp-status-dot ${status === 'DRAFT' ? 'is-draft' : ''}`}
                aria-hidden="true"
              />
            )}
            <span>{STATUS_LABEL[status] || STATUS_LABEL.ACTIVE}</span>
          </span>
          {metaParts.map((part) => (
            <span key={part} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <span className="wp-dot-sep" aria-hidden="true">
                ·
              </span>
              <span>{part}</span>
            </span>
          ))}
        </div>
      </div>
    </article>
  )
}

function EmptyState({
  hasSearch,
  hasStatusFilter,
  onResetFilter,
  onCreate,
}: {
  hasSearch: boolean
  hasStatusFilter: boolean
  onResetFilter: () => void
  onCreate: () => void
}) {
  const isFiltered = hasSearch || hasStatusFilter
  return (
    <div className="wp-empty">
      <div className="wp-empty-frame" aria-hidden="true">
        <span className="wp-slate-corner tl" style={{ top: 7, left: 7, width: 8, height: 8 }} />
        <span className="wp-slate-corner tr" style={{ top: 7, right: 7, width: 8, height: 8 }} />
        <span className="wp-slate-corner bl" style={{ bottom: 7, left: 7, width: 8, height: 8 }} />
        <span className="wp-slate-corner br" style={{ bottom: 7, right: 7, width: 8, height: 8 }} />
        <Film size={22} strokeWidth={1.6} />
      </div>
      <div className="wp-empty-title">
        {isFiltered ? '没有匹配的项目' : '还没有项目'}
      </div>
      <div className="wp-empty-sub">
        {isFiltered
          ? '尝试调整关键词或切换状态筛选，也可以直接新建一个项目。'
          : '新建你的第一个创作项目，进入无界画布开始制作。'}
      </div>
      {isFiltered ? (
        <button type="button" className="wp-secondary-btn" onClick={onResetFilter}>
          查看全部项目
        </button>
      ) : (
        <button
          type="button"
          className="wp-primary-btn"
          data-tour="create-project"
          style={{ height: 38, padding: '0 20px 0 16px' }}
          onClick={onCreate}
        >
          <Plus size={15} strokeWidth={2.5} />
          <span>新建项目</span>
        </button>
      )}
    </div>
  )
}

function SkeletonGrid() {
  return (
    <div className="wp-grid" aria-label="加载项目中">
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <div key={i} className="wp-card">
          <div className="wp-skel-frame" />
          <div className="wp-meta">
            <div className="wp-title-row">
              <div className="wp-skel-line" style={{ width: '58%' }} />
              <div className="wp-skel-line" style={{ width: 44 }} />
            </div>
            <div className="wp-skel-line" style={{ width: '36%', height: 11, marginTop: 4 }} />
          </div>
        </div>
      ))}
    </div>
  )
}
