import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  CheckSquare,
  CircleCheck,
  Film,
  FolderInput,
  FolderOutput,
  FolderPlus,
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
import { normalizeMediaUrl } from '../../lib/mediaUrl'
import { clampFixedMenuPos } from '../workspace/menuPosition'
import './workshop.css'

/* ============================ Types ============================ */

type ProjectStatus = 'DRAFT' | 'ACTIVE' | 'COMPLETED'
type AspectRatio = 'RATIO_16_9' | 'RATIO_9_16'
type ShowType = 'ANIMATION' | 'LIVE_ACTION'

interface Project {
  id: string
  name: string
  folderId?: number | null
  folderName?: string | null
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

interface ProjectFolder {
  id: number
  name: string
  status?: ProjectStatus
  coverImage?: string | null
  coverPreviews?: string[]
  coverSource?: 'vault' | 'canvas' | 'empty'
  canvasCount?: number
  materialCount?: number
  createdAt?: string
  updatedAt?: string
  deletedAt?: string
}

type CardMenuState =
  | { kind: 'canvas'; project: Project; left: number; top: number }
  | { kind: 'folder'; folder: ProjectFolder; left: number; top: number }

type RenameTarget =
  | { kind: 'canvas'; id: string; name: string }
  | { kind: 'folder'; id: number; name: string }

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

function getCover(p: Project): string | undefined {
  const raw = p.coverImage || p.cover || p.thumbnail || p.thumb
  if (!raw) return undefined
  const url = normalizeMediaUrl(raw, { w: 640 })
  return url || undefined
}

function normalizePreview(raw?: string | null): string | undefined {
  if (!raw) return undefined
  const url = normalizeMediaUrl(raw, { w: 640 })
  return url || undefined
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
  const [searchParams, setSearchParams] = useSearchParams()
  const queryClient = useQueryClient()

  const rawFolderParam = searchParams.get('folder')
  const activeFolderId = useMemo(() => {
    if (!rawFolderParam) return null
    const n = Number(rawFolderParam)
    return Number.isFinite(n) && n > 0 ? n : null
  }, [rawFolderParam])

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

  // 项目文件夹列表
  const { data: allFolders = [], isLoading: foldersLoading } = useQuery({
    queryKey: ['workshop-folders', search],
    queryFn: () =>
      api<ProjectFolder[]>(
        '/api/workshop/folders' + (search ? `?name=${encodeURIComponent(search)}` : ''),
      ),
  })

  // 全部活跃文件夹（供“移入项目”选择，不受搜索词影响）
  const { data: allFoldersForPicker = [] } = useQuery({
    queryKey: ['workshop-folders', ''],
    queryFn: () => api<ProjectFolder[]>('/api/workshop/folders'),
  })

  // 画布列表查询
  const { data: rawData, isLoading: projectsLoading } = useQuery({
    queryKey: ['workshop-projects', search, activeFolderId],
    queryFn: () => {
      const params = new URLSearchParams()
      if (search) params.set('name', search)
      if (activeFolderId != null) params.set('folderId', String(activeFolderId))
      const qs = params.toString()
      return api<Project[] | { items?: Project[]; data?: Project[]; list?: Project[] }>(
        '/api/workshop/projects' + (qs ? `?${qs}` : ''),
      )
    },
  })

  const isLoading = projectsLoading || (activeFolderId == null && foldersLoading)

  const allProjects: Project[] = useMemo(() => {
    if (!rawData) return []
    if (Array.isArray(rawData)) return rawData
    return rawData.items || rawData.data || rawData.list || []
  }, [rawData])

  const activeFolder: ProjectFolder | null = useMemo(() => {
    if (activeFolderId == null) return null
    return (
      allFoldersForPicker.find((f) => f.id === activeFolderId) ||
      allFolders.find((f) => f.id === activeFolderId) ||
      null
    )
  }, [activeFolderId, allFolders, allFoldersForPicker])

  const visibleFolders: ProjectFolder[] = useMemo(() => {
    if (activeFolderId != null) return []
    if (statusFilter === 'ALL') return allFolders
    return allFolders.filter((f) => (f.status || 'ACTIVE') === statusFilter)
  }, [activeFolderId, allFolders, statusFilter])

  const visibleProjects: Project[] = useMemo(() => {
    const base =
      activeFolderId != null
        ? allProjects
        : search
          ? allProjects
          : allProjects.filter((p) => p.folderId == null)
    if (statusFilter === 'ALL') return base
    return base.filter((p) => (p.status || 'ACTIVE') === statusFilter)
  }, [activeFolderId, allProjects, search, statusFilter])

  const totalVisibleCount = visibleFolders.length + visibleProjects.length

  const [utilMenuPos, setUtilMenuPos] = useState<UtilityMenuPos | null>(null)
  const [cardMenu, setCardMenu] = useState<CardMenuState | null>(null)

  const [batchMode, setBatchMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())

  // 拖拽独立画布移入项目文件夹
  const [draggingCanvasId, setDraggingCanvasId] = useState<string | null>(null)
  const [dragOverFolderId, setDragOverFolderId] = useState<number | null>(null)

  // 新建项目后卡片就地命名（零弹窗）
  const [inlineEditFolderId, setInlineEditFolderId] = useState<number | null>(null)
  // 项目文件夹内顶栏面包屑就地重命名
  const [editingBreadcrumb, setEditingBreadcrumb] = useState(false)
  const [breadcrumbDraft, setBreadcrumbDraft] = useState('')

  // 菜单触发重命名
  const [renameTarget, setRenameTarget] = useState<RenameTarget | null>(null)
  const [renameValue, setRenameValue] = useState('')

  // 移入项目极简选择浮层
  const [moveTarget, setMoveTarget] = useState<Project | null>(null)
  const [inlineNewFolderName, setInlineNewFolderName] = useState('')

  // 回收站
  const [trashOpen, setTrashOpen] = useState(false)
  const { data: trashProjects = [] } = useQuery({
    queryKey: ['workshop-projects-trash'],
    queryFn: () => api<Project[]>('/api/workshop/projects/trash'),
    enabled: trashOpen || utilMenuPos !== null,
  })
  const { data: trashFolders = [] } = useQuery({
    queryKey: ['workshop-folders-trash'],
    queryFn: () => api<ProjectFolder[]>('/api/workshop/folders/trash'),
    enabled: trashOpen || utilMenuPos !== null,
  })
  const totalTrashCount = trashProjects.length + trashFolders.length

  const invalidateAllWorkshop = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ['workshop-projects'] })
    queryClient.invalidateQueries({ queryKey: ['workshop-folders'] })
    queryClient.invalidateQueries({ queryKey: ['workshop-projects-trash'] })
    queryClient.invalidateQueries({ queryKey: ['workshop-folders-trash'] })
  }, [queryClient])

  const openFolder = useCallback(
    (folderId: number) => {
      setBatchMode(false)
      setSelectedIds(new Set())
      setInlineEditFolderId(null)
      setEditingBreadcrumb(false)
      setSearchInput('')
      setSearch('')
      setSearchOpen(false)
      setSearchParams({ folder: String(folderId) })
      if (scrollRef.current) scrollRef.current.scrollTop = 0
    },
    [setSearchParams],
  )

  const exitFolder = useCallback(() => {
    setBatchMode(false)
    setSelectedIds(new Set())
    setEditingBreadcrumb(false)
    setSearchInput('')
    setSearch('')
    setSearchOpen(false)
    setSearchParams({})
    if (scrollRef.current) scrollRef.current.scrollTop = 0
  }, [setSearchParams])

  const enterProject = useCallback(
    (id: string) => {
      navigate(`/workshop/${id}`)
    },
    [navigate],
  )

  /* ============================ Mutations ============================ */

  const createCanvasMutation = useMutation({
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
      folderId?: number | null
    }) =>
      api<Project>('/api/workshop/projects', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: (project) => {
      invalidateAllWorkshop()
      enterProject(String(project.id))
    },
    onError: (err: unknown) => {
      feedback.error(err instanceof Error ? err.message : '创建画布失败')
    },
  })

  const createCanvasInFolder = (folderId: number | null = activeFolderId) => {
    if (createCanvasMutation.isPending) return
    createCanvasMutation.mutate({
      name: '未命名画布',
      aspectRatio: 'RATIO_16_9',
      showType: 'LIVE_ACTION',
      styleKey: null,
      styleSkillId: null,
      lightingSkillId: null,
      textureSkillId: null,
      episodeCount: 12,
      episodeDuration: null,
      story: '人物成长',
      folderId,
    })
  }

  // 零弹窗：直接创建项目并激活卡片标题就地命名
  const createFolderMutation = useMutation({
    mutationFn: () =>
      api<ProjectFolder>('/api/workshop/folders', {
        method: 'POST',
        body: JSON.stringify({ name: '未命名项目' }),
      }),
    onSuccess: (folder) => {
      setStatusFilter('ALL')
      invalidateAllWorkshop()
      setInlineEditFolderId(folder.id)
      if (scrollRef.current) scrollRef.current.scrollTo({ top: 0, behavior: 'smooth' })
    },
    onError: (err: unknown) => {
      feedback.error(err instanceof Error ? err.message : '创建项目失败')
    },
  })

  const moveCanvasMutation = useMutation({
    mutationFn: ({ canvasId, folderId }: { canvasId: string; folderId: number | null }) =>
      api(`/api/workshop/projects/${canvasId}/folder`, {
        method: 'PUT',
        body: JSON.stringify({ folderId }),
      }),
    onSuccess: (_data, vars) => {
      invalidateAllWorkshop()
      setMoveTarget(null)
      setInlineNewFolderName('')
      if (vars.folderId == null) {
        feedback.success('已移出项目')
      } else {
        const target = allFoldersForPicker.find((f) => f.id === vars.folderId)
        feedback.success(target ? `已移入「${target.name}」` : '已移入项目')
      }
    },
    onError: (err: unknown) => {
      feedback.error(err instanceof Error ? err.message : '移动失败')
    },
  })

  const createFolderAndMoveMutation = useMutation({
    mutationFn: async ({ canvasId, folderName }: { canvasId: string; folderName: string }) => {
      const folder = await api<ProjectFolder>('/api/workshop/folders', {
        method: 'POST',
        body: JSON.stringify({ name: folderName }),
      })
      await api(`/api/workshop/projects/${canvasId}/folder`, {
        method: 'PUT',
        body: JSON.stringify({ folderId: folder.id }),
      })
      return folder
    },
    onSuccess: (folder) => {
      invalidateAllWorkshop()
      setMoveTarget(null)
      setInlineNewFolderName('')
      feedback.success(`已移入「${folder.name}」`)
    },
    onError: (err: unknown) => {
      feedback.error(err instanceof Error ? err.message : '操作失败')
    },
  })

  const batchDeleteMutation = useMutation({
    mutationFn: async (ids: string[]) => {
      for (const id of ids) {
        await api(`/api/workshop/projects/${id}`, { method: 'DELETE' })
      }
    },
    onSuccess: () => {
      invalidateAllWorkshop()
      setBatchMode(false)
      setSelectedIds(new Set())
    },
    onError: (err: unknown) => {
      feedback.error(err instanceof Error ? err.message : '删除失败')
    },
  })

  const renameMutation = useMutation({
    mutationFn: (target: { kind: 'canvas' | 'folder'; id: string | number; name: string }) =>
      target.kind === 'folder'
        ? api(`/api/workshop/folders/${target.id}`, {
            method: 'PUT',
            body: JSON.stringify({ name: target.name }),
          })
        : api(`/api/workshop/projects/${target.id}`, {
            method: 'PUT',
            body: JSON.stringify({ name: target.name }),
          }),
    onSuccess: () => {
      invalidateAllWorkshop()
      setRenameTarget(null)
      setRenameValue('')
    },
    onError: (err: unknown) =>
      feedback.error(err instanceof Error ? err.message : '重命名失败'),
  })

  const statusMutation = useMutation({
    mutationFn: (target: { kind: 'canvas' | 'folder'; id: string | number; status: ProjectStatus }) =>
      target.kind === 'folder'
        ? api(`/api/workshop/folders/${target.id}`, {
            method: 'PUT',
            body: JSON.stringify({ status: target.status }),
          })
        : api(`/api/workshop/projects/${target.id}/status`, {
            method: 'PUT',
            body: JSON.stringify({ status: target.status }),
          }),
    onSuccess: invalidateAllWorkshop,
    onError: (err: unknown) =>
      feedback.error(err instanceof Error ? err.message : '状态更新失败'),
  })

  const deleteCanvasMutation = useMutation({
    mutationFn: (id: string) => api(`/api/workshop/projects/${id}`, { method: 'DELETE' }),
    onSuccess: invalidateAllWorkshop,
    onError: (err: unknown) =>
      feedback.error(err instanceof Error ? err.message : '删除失败'),
  })

  const deleteFolderMutation = useMutation({
    mutationFn: (id: number) => api(`/api/workshop/folders/${id}`, { method: 'DELETE' }),
    onSuccess: (_data, id) => {
      invalidateAllWorkshop()
      if (activeFolderId === id) {
        exitFolder()
      }
    },
    onError: (err: unknown) =>
      feedback.error(err instanceof Error ? err.message : '删除失败'),
  })

  const restoreCanvasMutation = useMutation({
    mutationFn: (id: string) => api(`/api/workshop/projects/${id}/restore`, { method: 'POST' }),
    onSuccess: invalidateAllWorkshop,
    onError: (err: unknown) =>
      feedback.error(err instanceof Error ? err.message : '恢复失败'),
  })

  const purgeCanvasMutation = useMutation({
    mutationFn: (id: string) => api(`/api/workshop/projects/${id}/purge`, { method: 'DELETE' }),
    onSuccess: invalidateAllWorkshop,
    onError: (err: unknown) =>
      feedback.error(err instanceof Error ? err.message : '彻底删除失败'),
  })

  const restoreFolderMutation = useMutation({
    mutationFn: (id: number) => api(`/api/workshop/folders/${id}/restore`, { method: 'POST' }),
    onSuccess: invalidateAllWorkshop,
    onError: (err: unknown) =>
      feedback.error(err instanceof Error ? err.message : '恢复失败'),
  })

  const purgeFolderMutation = useMutation({
    mutationFn: (id: number) => api(`/api/workshop/folders/${id}/purge`, { method: 'DELETE' }),
    onSuccess: invalidateAllWorkshop,
    onError: (err: unknown) =>
      feedback.error(err instanceof Error ? err.message : '彻底删除失败'),
  })

  /* ============================ Handlers ============================ */

  const handleRenameSubmit = () => {
    if (!renameTarget) return
    const name = renameValue.trim()
    if (!name) return
    renameMutation.mutate({ kind: renameTarget.kind, id: renameTarget.id, name })
  }

  const commitInlineFolderName = (folder: ProjectFolder, nextName: string) => {
    setInlineEditFolderId(null)
    const clean = nextName.trim()
    if (clean && clean !== folder.name) {
      renameMutation.mutate({ kind: 'folder', id: folder.id, name: clean })
    }
  }

  const commitBreadcrumbName = () => {
    setEditingBreadcrumb(false)
    const clean = breadcrumbDraft.trim()
    if (activeFolder && clean && clean !== activeFolder.name) {
      renameMutation.mutate({ kind: 'folder', id: activeFolder.id, name: clean })
    }
  }

  const handleDeleteCanvas = async (p: Project) => {
    const ok = await feedback.confirm({
      title: '移入回收站',
      message: `将画布「${p.name}」移入回收站？`,
      danger: true,
      confirmText: '移入回收站',
    })
    if (!ok) return
    deleteCanvasMutation.mutate(p.id)
  }

  const handleDeleteFolder = async (f: ProjectFolder) => {
    const count = f.canvasCount ?? 0
    const ok = await feedback.confirm({
      title: '移入回收站',
      message: count > 0 ? `将项目「${f.name}」及其中 ${count} 张画布移入回收站？` : `将项目「${f.name}」移入回收站？`,
      danger: true,
      confirmText: '移入回收站',
    })
    if (!ok) return
    deleteFolderMutation.mutate(f.id)
  }

  const handleToggleCanvasStatus = (p: Project) => {
    const next: ProjectStatus = p.status === 'COMPLETED' ? 'ACTIVE' : 'COMPLETED'
    statusMutation.mutate({ kind: 'canvas', id: p.id, status: next })
  }

  const handleToggleFolderStatus = (f: ProjectFolder) => {
    const next: ProjectStatus = f.status === 'COMPLETED' ? 'ACTIVE' : 'COMPLETED'
    statusMutation.mutate({ kind: 'folder', id: f.id, status: next })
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

  const allSelected = visibleProjects.length > 0 && selectedIds.size === visibleProjects.length
  const toggleSelectAll = () => {
    if (allSelected) setSelectedIds(new Set())
    else setSelectedIds(new Set(visibleProjects.map((p) => p.id)))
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

  const openCanvasMenuAt = (project: Project, anchorX: number, anchorY: number, anchorTopY?: number) => {
    const pos = clampFixedMenuPos({
      anchorX,
      anchorY,
      anchorTopY,
      menuWidth: 168,
      menuHeight: project.folderId != null ? 224 : 192,
      alignRight: anchorTopY !== undefined,
      openUpIfOverflow: true,
    })
    setCardMenu({ kind: 'canvas', project, left: pos.left, top: pos.top })
  }

  const openFolderMenuAt = (folder: ProjectFolder, anchorX: number, anchorY: number, anchorTopY?: number) => {
    const pos = clampFixedMenuPos({
      anchorX,
      anchorY,
      anchorTopY,
      menuWidth: 168,
      menuHeight: 192,
      alignRight: anchorTopY !== undefined,
      openUpIfOverflow: true,
    })
    setCardMenu({ kind: 'folder', folder, left: pos.left, top: pos.top })
  }

  // 键盘快捷键：/ 唤起搜索，Escape 逐层收起
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      const inEditable =
        !!target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)

      if (e.key === '/' && !inEditable && !renameTarget && !trashOpen && !moveTarget) {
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
        } else if (moveTarget) {
          setMoveTarget(null)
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
  }, [cardMenu, utilMenuPos, moveTarget, renameTarget, trashOpen, batchMode, searchOpen, searchInput])

  // 与首页一致的平滑连续呼吸滚屏动效 + 顶栏滚动态检测
  const gridKeySig = useMemo(
    () =>
      `f:${visibleFolders.map((f) => f.id).join(',')}|p:${visibleProjects.map((p) => p.id).join(',')}`,
    [visibleFolders, visibleProjects],
  )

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
  }, [gridKeySig, isLoading])

  /* ============================ Render ============================ */

  const showSearchField = searchOpen || searchInput.length > 0

  return (
    <div className="wp-root">
      <div ref={scrollRef} className="wp-scroll">
        <header className={`wp-header ${scrolled ? 'is-scrolled' : ''}`}>
          <div className="wp-header-inner">
            <div className="wp-head-left">
              {activeFolderId != null ? (
                <div className="wp-breadcrumb">
                  <button
                    type="button"
                    className="wp-back-btn"
                    aria-label="返回画布集"
                    onClick={exitFolder}
                  >
                    <ArrowLeft size={15} strokeWidth={2} />
                  </button>
                  <button type="button" className="wp-crumb-root" onClick={exitFolder}>
                    画布集
                  </button>
                  <span className="wp-crumb-slash" aria-hidden="true">/</span>
                  {editingBreadcrumb ? (
                    <input
                      className="wp-crumb-input"
                      autoFocus
                      maxLength={80}
                      value={breadcrumbDraft}
                      onFocus={(e) => e.currentTarget.select()}
                      onChange={(e) => setBreadcrumbDraft(e.target.value)}
                      onBlur={commitBreadcrumbName}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') commitBreadcrumbName()
                        if (e.key === 'Escape') setEditingBreadcrumb(false)
                      }}
                    />
                  ) : (
                    <button
                      type="button"
                      className="wp-title wp-crumb-folder"
                      onClick={() => {
                        if (!activeFolder) return
                        setBreadcrumbDraft(activeFolder.name)
                        setEditingBreadcrumb(true)
                      }}
                    >
                      {activeFolder?.name || '项目'}
                    </button>
                  )}
                  <span className="wp-count wp-tabular">
                    {isLoading ? '…' : String(visibleProjects.length)}
                  </span>
                </div>
              ) : (
                <div className="wp-title-group">
                  <h1 className="wp-title">画布集</h1>
                  <span className="wp-count wp-tabular">
                    {isLoading ? '…' : String(totalVisibleCount)}
                  </span>
                </div>
              )}

              <span className="wp-vsep" aria-hidden="true" />

              <div className="wp-tabs" role="tablist" aria-label="状态筛选">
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
                  <div className={`wp-search-shell ${showSearchField ? 'is-open' : ''}`}>
                    <button
                      type="button"
                      className="wp-search-trigger"
                      aria-label="搜索"
                      title="搜索 (/)"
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
                          placeholder={activeFolderId != null ? '搜索画布…' : '搜索…'}
                          aria-label="搜索"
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

                  <button
                    ref={utilBtnRef}
                    type="button"
                    className={`wp-icon-btn ${utilMenuPos ? 'is-active' : ''}`}
                    aria-label="更多操作"
                    aria-expanded={utilMenuPos !== null}
                    onClick={openUtilityMenu}
                  >
                    <MoreHorizontal size={15} strokeWidth={2} />
                  </button>

                  {activeFolderId == null && (
                    <button
                      type="button"
                      className="wp-secondary-btn"
                      disabled={createFolderMutation.isPending}
                      onClick={() => createFolderMutation.mutate()}
                    >
                      {createFolderMutation.isPending ? (
                        <Spinner size="sm" />
                      ) : (
                        <FolderPlus size={14} strokeWidth={1.9} />
                      )}
                      <span>新建项目</span>
                    </button>
                  )}

                  <button
                    type="button"
                    className="wp-primary-btn"
                    disabled={createCanvasMutation.isPending}
                    onClick={() => createCanvasInFolder(activeFolderId)}
                  >
                    {createCanvasMutation.isPending ? (
                      <Spinner size="sm" />
                    ) : (
                      <Plus size={14} strokeWidth={2.5} />
                    )}
                    <span>{createCanvasMutation.isPending ? '创建中…' : '新建画布'}</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </header>

        <div className="wp-content">
          {isLoading ? (
            <SkeletonGrid />
          ) : totalVisibleCount === 0 ? (
            <EmptyState
              inFolder={activeFolderId != null}
              hasSearch={!!search}
              hasStatusFilter={statusFilter !== 'ALL'}
              onResetFilter={() => {
                setSearchInput('')
                setSearch('')
                setStatusFilter('ALL')
              }}
              onCreate={() => createCanvasInFolder(activeFolderId)}
              creating={createCanvasMutation.isPending}
            />
          ) : (
            <div className="wp-grid">
              {visibleFolders.map((f, idx) => (
                <div
                  key={`folder-${f.id}`}
                  className="wp-breath-item"
                  data-wp-breath
                  data-wp-col={idx % 3}
                >
                  <FolderCard
                    folder={f}
                    menuOpen={cardMenu?.kind === 'folder' && cardMenu.folder.id === f.id}
                    dropActive={dragOverFolderId === f.id && draggingCanvasId !== null}
                    editingName={inlineEditFolderId === f.id}
                    onCommitName={(name) => commitInlineFolderName(f, name)}
                    onCancelName={() => setInlineEditFolderId(null)}
                    onClick={() => openFolder(f.id)}
                    onOpenMenu={(anchorX, anchorY, anchorTopY) =>
                      openFolderMenuAt(f, anchorX, anchorY, anchorTopY)
                    }
                    onDragOver={(e) => {
                      if (!draggingCanvasId) return
                      e.preventDefault()
                      e.dataTransfer.dropEffect = 'move'
                      if (dragOverFolderId !== f.id) setDragOverFolderId(f.id)
                    }}
                    onDragLeave={() => {
                      if (dragOverFolderId === f.id) setDragOverFolderId(null)
                    }}
                    onDrop={(e) => {
                      e.preventDefault()
                      const droppedId = draggingCanvasId || e.dataTransfer.getData('text/wp-canvas-id')
                      setDraggingCanvasId(null)
                      setDragOverFolderId(null)
                      if (droppedId) {
                        moveCanvasMutation.mutate({ canvasId: droppedId, folderId: f.id })
                      }
                    }}
                  />
                </div>
              ))}

              {visibleProjects.map((p, pIdx) => {
                const idx = visibleFolders.length + pIdx
                const canDragToFolder =
                  activeFolderId == null && p.folderId == null && !batchMode && visibleFolders.length > 0
                return (
                  <div
                    key={`canvas-${p.id}`}
                    className="wp-breath-item"
                    data-wp-breath
                    data-wp-col={idx % 3}
                  >
                    <ProjectCard
                      project={p}
                      folderLabel={activeFolderId == null && search ? p.folderName || undefined : undefined}
                      batchMode={batchMode}
                      selected={selectedIds.has(p.id)}
                      menuOpen={cardMenu?.kind === 'canvas' && cardMenu.project.id === p.id}
                      draggable={canDragToFolder}
                      onDragStart={(e) => {
                        if (!canDragToFolder) return
                        setDraggingCanvasId(p.id)
                        e.dataTransfer.setData('text/wp-canvas-id', p.id)
                        e.dataTransfer.effectAllowed = 'move'
                      }}
                      onDragEnd={() => {
                        setDraggingCanvasId(null)
                        setDragOverFolderId(null)
                      }}
                      onClick={() => handleCardClick(p)}
                      onOpenMenu={(anchorX, anchorY, anchorTopY) =>
                        openCanvasMenuAt(p, anchorX, anchorY, anchorTopY)
                      }
                    />
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>

      {/* 顶栏更多管理菜单 */}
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
                disabled={visibleProjects.length === 0}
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
                {totalTrashCount > 0 && (
                  <span className="wp-pop-badge wp-tabular">{totalTrashCount}</span>
                )}
              </button>
            </div>
          </div>,
          document.body,
        )}

      {/* 卡片菜单 */}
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
              style={{ left: cardMenu.left, top: cardMenu.top, width: 168 }}
            >
              {cardMenu.kind === 'folder' ? (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    className="wp-pop-item"
                    onClick={() => {
                      const fid = cardMenu.folder.id
                      setCardMenu(null)
                      openFolder(fid)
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
                      const fid = cardMenu.folder.id
                      setCardMenu(null)
                      createCanvasInFolder(fid)
                    }}
                  >
                    <Plus size={14} strokeWidth={2} />
                    <span>新建画布</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="wp-pop-item"
                    onClick={() => {
                      const f = cardMenu.folder
                      setCardMenu(null)
                      setInlineEditFolderId(f.id)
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
                      const f = cardMenu.folder
                      setCardMenu(null)
                      handleToggleFolderStatus(f)
                    }}
                  >
                    {cardMenu.folder.status === 'COMPLETED' ? (
                      <RotateCcw size={14} strokeWidth={1.9} />
                    ) : (
                      <CircleCheck size={14} strokeWidth={1.9} />
                    )}
                    <span>
                      {cardMenu.folder.status === 'COMPLETED' ? '恢复进行中' : '标记已完成'}
                    </span>
                  </button>
                  <div className="wp-pop-sep" />
                  <button
                    type="button"
                    role="menuitem"
                    className="wp-pop-item is-danger"
                    onClick={() => {
                      const f = cardMenu.folder
                      setCardMenu(null)
                      void handleDeleteFolder(f)
                    }}
                  >
                    <Trash2 size={14} strokeWidth={1.9} />
                    <span>移入回收站</span>
                  </button>
                </>
              ) : (
                <>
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
                    <span>打开画布</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="wp-pop-item"
                    onClick={() => {
                      const target = cardMenu.project
                      setCardMenu(null)
                      setRenameTarget({ kind: 'canvas', id: target.id, name: target.name })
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
                      setInlineNewFolderName('')
                      setMoveTarget(target)
                    }}
                  >
                    <FolderInput size={14} strokeWidth={1.9} />
                    <span>{cardMenu.project.folderId != null ? '移到其他项目' : '移入项目'}</span>
                  </button>
                  {cardMenu.project.folderId != null && (
                    <button
                      type="button"
                      role="menuitem"
                      className="wp-pop-item"
                      onClick={() => {
                        const target = cardMenu.project
                        setCardMenu(null)
                        moveCanvasMutation.mutate({ canvasId: target.id, folderId: null })
                      }}
                    >
                      <FolderOutput size={14} strokeWidth={1.9} />
                      <span>移出项目</span>
                    </button>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    className="wp-pop-item"
                    onClick={() => {
                      const target = cardMenu.project
                      setCardMenu(null)
                      handleToggleCanvasStatus(target)
                    }}
                  >
                    {cardMenu.project.status === 'COMPLETED' ? (
                      <RotateCcw size={14} strokeWidth={1.9} />
                    ) : (
                      <CircleCheck size={14} strokeWidth={1.9} />
                    )}
                    <span>
                      {cardMenu.project.status === 'COMPLETED' ? '恢复进行中' : '标记已完成'}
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
                      void handleDeleteCanvas(target)
                    }}
                  >
                    <Trash2 size={14} strokeWidth={1.9} />
                    <span>移入回收站</span>
                  </button>
                </>
              )}
            </div>
          </div>,
          document.body,
        )}

      {/* 极简项目选择浮层（零描述文案 · 单步直达） */}
      {createPortal(
        <AnimatePresence>
          {moveTarget && (
            <motion.div
              className="wp-modal-overlay wp-portal-root"
              onClick={(e) => e.target === e.currentTarget && setMoveTarget(null)}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.14 }}
            >
              <motion.div
                className="wp-modal wp-move-palette"
                role="dialog"
                aria-modal="true"
                aria-label="移入项目"
                onClick={(e) => e.stopPropagation()}
                initial={{ scale: 0.96, y: 8, opacity: 0 }}
                animate={{ scale: 1, y: 0, opacity: 1 }}
                exit={{ scale: 0.97, y: 4, opacity: 0 }}
                transition={{ type: 'spring', damping: 30, stiffness: 380 }}
              >
                <div className="wp-move-head">
                  <span className="wp-move-title">移入项目</span>
                  <button
                    type="button"
                    className="wp-modal-close"
                    aria-label="关闭"
                    onClick={() => setMoveTarget(null)}
                  >
                    <X size={14} />
                  </button>
                </div>

                {allFoldersForPicker.filter((f) => f.id !== moveTarget.folderId).length > 0 && (
                  <div className="wp-folder-picker-list">
                    {allFoldersForPicker
                      .filter((f) => f.id !== moveTarget.folderId)
                      .map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          className="wp-folder-picker-item"
                          disabled={moveCanvasMutation.isPending}
                          onClick={() =>
                            moveCanvasMutation.mutate({ canvasId: moveTarget.id, folderId: f.id })
                          }
                        >
                          <span className="wp-folder-picker-name">{f.name}</span>
                          <span className="wp-folder-picker-meta wp-tabular">
                            {f.canvasCount ?? 0}
                          </span>
                        </button>
                      ))}
                  </div>
                )}

                <div className="wp-inline-create-folder">
                  <input
                    className="wp-move-input"
                    autoFocus={allFoldersForPicker.filter((f) => f.id !== moveTarget.folderId).length === 0}
                    maxLength={80}
                    value={inlineNewFolderName}
                    onChange={(e) => setInlineNewFolderName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && inlineNewFolderName.trim()) {
                        createFolderAndMoveMutation.mutate({
                          canvasId: moveTarget.id,
                          folderName: inlineNewFolderName.trim(),
                        })
                      }
                    }}
                    placeholder="新建项目并移入"
                  />
                  <button
                    type="button"
                    className="wp-move-submit"
                    aria-label="确认新建并移入"
                    disabled={!inlineNewFolderName.trim() || createFolderAndMoveMutation.isPending}
                    onClick={() =>
                      createFolderAndMoveMutation.mutate({
                        canvasId: moveTarget.id,
                        folderName: inlineNewFolderName.trim(),
                      })
                    }
                  >
                    <Check size={14} strokeWidth={2.4} />
                  </button>
                </div>

                {moveTarget.folderId != null && (
                  <button
                    type="button"
                    className="wp-move-detach"
                    disabled={moveCanvasMutation.isPending}
                    onClick={() =>
                      moveCanvasMutation.mutate({ canvasId: moveTarget.id, folderId: null })
                    }
                  >
                    <FolderOutput size={13} strokeWidth={1.9} />
                    <span>移出项目</span>
                  </button>
                )}
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}

      {/* 重命名弹窗 */}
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
                aria-label="重命名"
                onClick={(e) => e.stopPropagation()}
                initial={{ scale: 0.96, y: 10, opacity: 0 }}
                animate={{ scale: 1, y: 0, opacity: 1 }}
                exit={{ scale: 0.97, y: 6, opacity: 0 }}
                transition={{ type: 'spring', damping: 28, stiffness: 340 }}
              >
                <div className="wp-modal-head">
                  <span className="wp-modal-title">重命名</span>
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
                  onFocus={(e) => e.currentTarget.select()}
                  onChange={(e) => setRenameValue(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleRenameSubmit()
                    if (e.key === 'Escape') setRenameTarget(null)
                  }}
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
                    保存
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}

      {/* 回收站弹窗 */}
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
                    aria-label="关闭"
                    onClick={() => setTrashOpen(false)}
                  >
                    <X size={15} />
                  </button>
                </div>

                {totalTrashCount === 0 ? (
                  <div className="wp-trash-empty">回收站为空</div>
                ) : (
                  <div className="wp-trash-list">
                    {trashFolders.map((tf) => (
                      <div key={`tf-${tf.id}`} className="wp-trash-row">
                        <div className="wp-trash-info">
                          <span className="wp-trash-name">
                            <span className="wp-trash-kind-tag">项目</span>
                            {tf.name}
                          </span>
                          <span className="wp-trash-time wp-tabular">
                            {formatFullTime(tf.deletedAt)}
                          </span>
                        </div>
                        <div className="wp-trash-btns">
                          <button
                            type="button"
                            className="wp-secondary-btn"
                            style={{ height: 30, padding: '0 12px', fontSize: 12 }}
                            disabled={restoreFolderMutation.isPending}
                            onClick={() => restoreFolderMutation.mutate(tf.id)}
                          >
                            恢复
                          </button>
                          <button
                            type="button"
                            className="wp-danger-btn"
                            style={{ height: 30, padding: '0 12px', fontSize: 12 }}
                            disabled={purgeFolderMutation.isPending}
                            onClick={async () => {
                              const ok = await feedback.confirm({
                                title: '彻底删除',
                                message: `彻底删除项目「${tf.name}」及全部画布与素材？不可恢复。`,
                                danger: true,
                                confirmText: '彻底删除',
                              })
                              if (ok) purgeFolderMutation.mutate(tf.id)
                            }}
                          >
                            彻底删除
                          </button>
                        </div>
                      </div>
                    ))}

                    {trashProjects.map((tp) => (
                      <div key={`tp-${tp.id}`} className="wp-trash-row">
                        <div className="wp-trash-info">
                          <span className="wp-trash-name">{tp.name}</span>
                          <span className="wp-trash-time wp-tabular">
                            {formatFullTime(tp.deletedAt)}
                          </span>
                        </div>
                        <div className="wp-trash-btns">
                          <button
                            type="button"
                            className="wp-secondary-btn"
                            style={{ height: 30, padding: '0 12px', fontSize: 12 }}
                            disabled={restoreCanvasMutation.isPending}
                            onClick={() => restoreCanvasMutation.mutate(tp.id)}
                          >
                            恢复
                          </button>
                          <button
                            type="button"
                            className="wp-danger-btn"
                            style={{ height: 30, padding: '0 12px', fontSize: 12 }}
                            disabled={purgeCanvasMutation.isPending}
                            onClick={async () => {
                              const ok = await feedback.confirm({
                                title: '彻底删除',
                                message: `彻底删除「${tp.name}」？不可恢复。`,
                                danger: true,
                                confirmText: '彻底删除',
                              })
                              if (ok) purgeCanvasMutation.mutate(tp.id)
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

function FolderCard({
  folder,
  menuOpen,
  dropActive,
  editingName,
  onCommitName,
  onCancelName,
  onClick,
  onOpenMenu,
  onDragOver,
  onDragLeave,
  onDrop,
}: {
  folder: ProjectFolder
  menuOpen: boolean
  dropActive: boolean
  editingName: boolean
  onCommitName: (name: string) => void
  onCancelName: () => void
  onClick: () => void
  onOpenMenu: (anchorX: number, anchorY: number, anchorTopY?: number) => void
  onDragOver: (e: React.DragEvent) => void
  onDragLeave: () => void
  onDrop: (e: React.DragEvent) => void
}) {
  const [draft, setDraft] = useState(folder.name)
  const [scrubIdx, setScrubIdx] = useState(0)
  const [hovering, setHovering] = useState(false)
  const [failedUrls, setFailedUrls] = useState<Set<string>>(() => new Set())

  useEffect(() => {
    if (editingName) setDraft(folder.name)
  }, [editingName, folder.name])

  const previews = useMemo(
    () =>
      (folder.coverPreviews || [])
        .map((r) => normalizePreview(r))
        .filter((u): u is string => typeof u === 'string' && u.length > 0 && !failedUrls.has(u))
        .slice(0, 5),
    [folder.coverPreviews, failedUrls],
  )
  const activeIdx = previews.length > 0 ? Math.min(scrubIdx, previews.length - 1) : 0
  const activeCover = previews[activeIdx]
  const activeIsVideo = Boolean(activeCover && isVideoRef(activeCover))
  const status: ProjectStatus = folder.status || 'ACTIVE'
  const lastActivity = folder.updatedAt || folder.createdAt
  const canvasCount = folder.canvasCount ?? 0

  const handleScrubMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (previews.length <= 1) return
    const rect = e.currentTarget.getBoundingClientRect()
    if (rect.width <= 0) return
    const ratio = Math.max(0, Math.min(0.999, (e.clientX - rect.left) / rect.width))
    const nextIdx = Math.floor(ratio * previews.length)
    if (nextIdx !== scrubIdx) setScrubIdx(nextIdx)
  }

  return (
    <article
      className={`wp-card wp-folder-card ${dropActive ? 'is-drop-target' : ''}`}
      onClick={() => {
        if (!editingName) onClick()
      }}
      onMouseEnter={() => setHovering(true)}
      onMouseLeave={() => {
        setHovering(false)
        setScrubIdx(0)
      }}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      onContextMenu={(e) => {
        e.preventDefault()
        onOpenMenu(e.clientX, e.clientY)
      }}
    >
      <div className="wp-frame-wrap wp-folder-frame-wrap">
        {/* 建筑暗房胶片叠层背板：满幅项目资产剧照 + 后层叠片，零文字零徽章 */}
        <span className="wp-folder-plate back" aria-hidden="true" />
        <span className="wp-folder-plate mid" aria-hidden="true" />

        <div className="wp-frame wp-folder-frame" onMouseMove={handleScrubMove}>
          {activeCover ? (
            activeIsVideo ? (
              <video
                key={activeCover}
                src={`${activeCover}#t=0.3`}
                muted
                playsInline
                autoPlay={hovering}
                loop
                preload="metadata"
                className="wp-cover wp-folder-hero-media"
                onError={() => setFailedUrls((prev) => new Set(prev).add(activeCover))}
              />
            ) : (
              <img
                key={activeCover}
                src={activeCover}
                alt={folder.name}
                loading="lazy"
                decoding="async"
                className="wp-cover wp-folder-hero-media"
                onError={() => setFailedUrls((prev) => new Set(prev).add(activeCover))}
              />
            )
          ) : (
            <div className="wp-folder-slate" aria-hidden="true">
              <div className="wp-folder-slate-grid">
                <span />
                <span />
                <span />
                <span />
              </div>
            </div>
          )}

          {activeCover && <div className="wp-frame-vignette" aria-hidden="true" />}

          {/* 极细胶片刮擦微光轨（仅多资产悬停划看时淡入，静置完全隐形） */}
          {previews.length > 1 && (
            <div className={`wp-folder-scrub-rail ${hovering ? 'is-visible' : ''}`} aria-hidden="true">
              {previews.map((_, idx) => (
                <span
                  key={idx}
                  className={`wp-folder-scrub-seg ${idx === activeIdx ? 'is-active' : ''}`}
                />
              ))}
            </div>
          )}

          <button
            type="button"
            className={`wp-more-btn ${menuOpen ? 'is-open' : ''}`}
            aria-label={`项目「${folder.name}」操作`}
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
        </div>

        <div className="wp-hover-corners" aria-hidden="true">
          {(['tl', 'tr', 'bl', 'br'] as const).map((pos) => (
            <span key={pos} className={`wp-corner ${pos}`}>
              <span className="wp-corner-breath">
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

      <div className="wp-meta">
        <div className="wp-title-row">
          <div className="wp-title-main">
            {editingName ? (
              <input
                className="wp-card-inline-input"
                autoFocus
                maxLength={80}
                value={draft}
                onClick={(e) => e.stopPropagation()}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => setDraft(e.target.value)}
                onBlur={() => onCommitName(draft)}
                onKeyDown={(e) => {
                  e.stopPropagation()
                  if (e.key === 'Enter') onCommitName(draft)
                  if (e.key === 'Escape') onCancelName()
                }}
              />
            ) : (
              <span className="wp-name" title={folder.name}>
                {folder.name}
              </span>
            )}
            <span className="wp-status-inline wp-tabular">
              {status === 'COMPLETED' ? (
                <Check size={11} strokeWidth={2.6} aria-hidden="true" />
              ) : (
                <span className="wp-status-dot" aria-hidden="true" />
              )}
              <span>{canvasCount}</span>
            </span>
          </div>
          <span className="wp-time wp-tabular" title={formatFullTime(lastActivity)}>
            {formatCompactTime(lastActivity)}
          </span>
        </div>
      </div>
    </article>
  )
}

function ProjectCard({
  project,
  folderLabel,
  batchMode,
  selected,
  menuOpen,
  draggable,
  onDragStart,
  onDragEnd,
  onClick,
  onOpenMenu,
}: {
  project: Project
  folderLabel?: string
  batchMode: boolean
  selected: boolean
  menuOpen: boolean
  draggable?: boolean
  onDragStart?: (e: React.DragEvent) => void
  onDragEnd?: () => void
  onClick: () => void
  onOpenMenu: (anchorX: number, anchorY: number, anchorTopY?: number) => void
}) {
  const cover = getCover(project)
  const isVideo = isVideoRef(cover)
  const cardRef = useRef<HTMLElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const [coverFailed, setCoverFailed] = useState(false)
  const [videoPlaying, setVideoPlaying] = useState(false)
  const [videoActivated, setVideoActivated] = useState(false)

  useEffect(() => {
    if (!isVideo || !cover || videoActivated) return
    const el = cardRef.current
    if (!el || typeof IntersectionObserver === 'undefined') {
      setVideoActivated(true)
      return
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVideoActivated(true)
          io.disconnect()
        }
      },
      { rootMargin: '160px 0px' },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [isVideo, cover, videoActivated])

  const status: ProjectStatus = project.status || 'ACTIVE'
  const lastActivity = project.updatedAt || project.createdAt

  const handleMouseEnter = () => {
    if (isVideo) {
      if (!videoActivated) setVideoActivated(true)
      if (videoRef.current) {
        videoRef.current
          .play()
          .then(() => setVideoPlaying(true))
          .catch(() => {})
      }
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
      ref={cardRef}
      draggable={draggable}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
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
      <div className="wp-frame-wrap">
        <div className="wp-frame">
          {cover && !coverFailed ? (
            isVideo ? (
              <video
                ref={videoRef}
                src={videoActivated ? `${cover}#t=0.3` : undefined}
                muted
                playsInline
                loop
                preload={videoActivated ? 'metadata' : 'none'}
                className="wp-cover"
                onError={() => setCoverFailed(true)}
              />
            ) : (
              <img
                src={cover}
                alt={project.name}
                loading="lazy"
                decoding="async"
                className="wp-cover"
                onError={() => setCoverFailed(true)}
              />
            )
          ) : (
            <div className="wp-slate" aria-hidden="true" />
          )}

          {cover && !coverFailed && (
            <div className="wp-frame-vignette" aria-hidden="true" />
          )}

          {isVideo && !coverFailed && (
            <span
              className={`wp-video-pill ${videoPlaying ? 'is-playing' : ''}`}
              aria-hidden="true"
            >
              <Play size={9} fill="currentColor" strokeWidth={0} style={{ marginLeft: 1 }} />
            </span>
          )}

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
              aria-label={`画布「${project.name}」操作`}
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

        <div className="wp-hover-corners" aria-hidden="true">
          {(['tl', 'tr', 'bl', 'br'] as const).map((pos) => (
            <span key={pos} className={`wp-corner ${pos}`}>
              <span className="wp-corner-breath">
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

      <div className="wp-meta">
        <div className="wp-title-row">
          <div className="wp-title-main">
            <span className="wp-name" title={project.name}>
              {project.name}
            </span>
            <span className="wp-status-inline">
              {status === 'COMPLETED' ? (
                <Check size={11} strokeWidth={2.6} aria-hidden="true" />
              ) : (
                <span
                  className={`wp-status-dot ${status === 'DRAFT' ? 'is-draft' : ''}`}
                  aria-hidden="true"
                />
              )}
              <span>{folderLabel || STATUS_LABEL[status] || STATUS_LABEL.ACTIVE}</span>
            </span>
          </div>
          <span className="wp-time wp-tabular" title={formatFullTime(lastActivity)}>
            {formatCompactTime(lastActivity)}
          </span>
        </div>
      </div>
    </article>
  )
}

function EmptyState({
  inFolder,
  hasSearch,
  hasStatusFilter,
  onResetFilter,
  onCreate,
  creating,
}: {
  inFolder: boolean
  hasSearch: boolean
  hasStatusFilter: boolean
  onResetFilter: () => void
  onCreate: () => void
  creating?: boolean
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
        {isFiltered ? '无匹配结果' : inFolder ? '暂无画布' : '还没有画布'}
      </div>
      {isFiltered ? (
        <button type="button" className="wp-secondary-btn" onClick={onResetFilter}>
          查看全部
        </button>
      ) : (
        <button
          type="button"
          className="wp-primary-btn"
          style={{ height: 38, padding: '0 20px 0 16px' }}
          disabled={creating}
          onClick={onCreate}
        >
          {creating ? <Spinner size="sm" /> : <Plus size={15} strokeWidth={2.5} />}
          <span>{creating ? '创建中…' : '新建画布'}</span>
        </button>
      )}
    </div>
  )
}

function SkeletonGrid() {
  return (
    <div className="wp-grid" aria-label="加载中">
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <div key={i} className="wp-card">
          <div className="wp-skel-frame" />
          <div className="wp-meta">
            <div className="wp-title-row">
              <div className="wp-title-main" style={{ flex: 1 }}>
                <div className="wp-skel-line" style={{ width: '48%' }} />
                <div className="wp-skel-line" style={{ width: 42, height: 11 }} />
              </div>
              <div className="wp-skel-line" style={{ width: 38, height: 11 }} />
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}
