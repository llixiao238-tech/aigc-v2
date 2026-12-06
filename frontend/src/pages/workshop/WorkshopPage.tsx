import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Plus,
  Search,
  Trash2,
  Film,
  Check,
  X,
  AlertCircle,
  Clock,
  Wand2,
  ChevronDown,
  MoreHorizontal,
  Pencil,
  CircleCheck,
  RotateCcw,
  Upload,
  Sparkles,
  FileText,
} from 'lucide-react'
import { api } from '../../api/client'
import StylePickerModal, { type StyleSelection } from './StylePickerModal'
import TiltedCard from '../../components/TiltedCard'
import SideRays from '../../components/SideRays'
import { AnimatePresence, motion } from 'motion/react'
import { StaggerContainer, StaggerItem, Spinner } from '../../components/motion'
import { feedback } from '../../components/ui/feedback'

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
  coverImage?: string
  cover?: string
  thumbnail?: string
  thumb?: string
  episodesCount?: number
  settingsCount?: number
  createdAt?: string
  updatedAt?: string
}

/* ============================ Helpers ============================ */

const STATUS_META: Record<
  ProjectStatus,
  { label: string; tagClass: string; pulse: boolean }
> = {
  DRAFT: { label: '草稿', tagClass: 'tag tag-warning', pulse: false },
  ACTIVE: { label: '进行中', tagClass: 'tag tag-success', pulse: false },
  COMPLETED: { label: '已完成', tagClass: 'tag tag-success', pulse: false },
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
  if (/^(https?:|data:|blob:|mock:)/i.test(raw)) return raw
  return '/api/files/' + raw
}

/** 项目封面可能直接是视频（取最后一帧产物），需用 video 渲染而不是 img */
function isVideoRef(ref?: string): boolean {
  if (!ref) return false
  return /\.(mp4|webm|mov|mkv)$/i.test(ref.split('#')[0].split('?')[0])
}

function formatTime(t?: string): string {
  if (!t) return '—'
  const d = new Date(t)
  if (isNaN(d.getTime())) return String(t)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(
    d.getHours(),
  )}:${pad(d.getMinutes())}`
}

/* ============================ Page ============================ */

export default function WorkshopPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  // search
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput.trim()), 350)
    return () => clearTimeout(t)
  }, [searchInput])

  // status filter
  const [statusFilter, setStatusFilter] = useState<'ALL' | ProjectStatus>('ALL')
  const [filterOpen, setFilterOpen] = useState(false)

  // list query
  const { data: rawData, isLoading } = useQuery({
    queryKey: ['workshop-projects', search],
    queryFn: () =>
      api<Project[] | { items?: Project[]; data?: Project[]; list?: Project[] }>(
        '/api/workshop/projects' +
          (search ? `?name=${encodeURIComponent(search)}` : ''),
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

  // ---- create modal state ----
  const [demoLoading, setDemoLoading] = useState(false)
  const seedDemo = async () => {
    setDemoLoading(true)
    try {
      const res = await api<{ projectId: number; episodeId: number; shotCount: number; settingCount: number }>(
        '/api/workshop/demo/professional-case',
        { method: 'POST' },
      )
      await queryClient.invalidateQueries({ queryKey: ['workshop-projects'] })
      navigate(`/workshop/${res.projectId}`)
    } catch (err: any) {
      feedback.error(err?.message || '载入演示案例失败')
    } finally {
      setDemoLoading(false)
    }
  }
  const [form, setForm] = useState<{
    name: string
    aspectRatio: AspectRatio
    showType: ShowType
  }>({ name: '', aspectRatio: 'RATIO_16_9', showType: 'ANIMATION' })
  const [formError, setFormError] = useState('')
  // 创建项目：命名、剧目类型与画风 / 项目信息同在一个弹窗内完成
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

  // 创建第三步：剧本创作（项目已创建，可上传剧本 / 灵感创作 / 跳过）
  const [createdProject, setCreatedProject] = useState<{ id: string; name: string } | null>(null)
  const [scriptTab, setScriptTab] = useState<'upload' | 'inspire'>('upload')
  const [scriptText, setScriptText] = useState('')
  const [scriptFileName, setScriptFileName] = useState('')
  const [scriptParsing, setScriptParsing] = useState(false)
  const [inspireInput, setInspireInput] = useState('')
  const [scriptBusy, setScriptBusy] = useState(false)
  const [scriptError, setScriptError] = useState('')
  const [scriptStage, setScriptStage] = useState('')
  // 上传剧本后可直接顺带执行的后处理
  const [alsoExtract, setAlsoExtract] = useState(true)
  const [alsoSplit, setAlsoSplit] = useState(false)
  const [splitEpisodes, setSplitEpisodes] = useState(4)

  // ---- batch delete state ----
  const [batchMode, setBatchMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())

  // ---- single project actions ----
  const [renameTarget, setRenameTarget] = useState<Project | null>(null)
  const [renameValue, setRenameValue] = useState('')

  // ---- 回收站（WS-06 软删除）----
  const [trashOpen, setTrashOpen] = useState(false)
  const { data: trashProjects = [] } = useQuery({
    queryKey: ['workshop-projects-trash'],
    queryFn: () => api<Project[]>('/api/workshop/projects/trash'),
    enabled: trashOpen,
  })
  const restoreMutation = useMutation({
    mutationFn: (id: string) => api(`/api/workshop/projects/${id}/restore`, { method: 'POST' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['workshop-projects'] })
      queryClient.invalidateQueries({ queryKey: ['workshop-projects-trash'] })
    },
    onError: (err: any) => feedback.error(err?.message || '恢复失败'),
  })
  const purgeMutation = useMutation({
    mutationFn: (id: string) => api(`/api/workshop/projects/${id}/purge`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['workshop-projects-trash'] }),
    onError: (err: any) => feedback.error(err?.message || '彻底删除失败'),
  })

  // 进入项目 Home：项目 = 一部剧，先看剧集/剧本/主体，再进单集创作
  const enterProject = (id: string) => {
    navigate(`/workshop/${id}`)
  }

  const resetModal = () => {
    setStyleOpen(false)
    setForm({ name: '', aspectRatio: 'RATIO_16_9', showType: 'ANIMATION' })
    setFormError('')
  }

  /** 点击「新建项目」直接打开创建弹窗 */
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

  // mutations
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
      // 项目创建完成直接进入项目首页：剧本创作已由首页独立的创作台承接，不再走创建向导
      queryClient.invalidateQueries({ queryKey: ['workshop-projects'] })
      resetModal()
      enterProject(String(project.id))
    },
    onError: (err: any) => {
      setFormError(err?.message || '创建失败，请重试')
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
      setBatchMode(false)
      setSelectedIds(new Set())
    },
    onError: (err: any) => {
      feedback.error(err?.message || '删除失败')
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
    onError: (err: any) => feedback.error(err?.message || '重命名失败'),
  })

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: ProjectStatus }) =>
      api(`/api/workshop/projects/${id}/status`, {
        method: 'PUT',
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['workshop-projects'] }),
    onError: (err: any) => feedback.error(err?.message || '状态更新失败'),
  })

  const deleteOneMutation = useMutation({
    mutationFn: (id: string) => api(`/api/workshop/projects/${id}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['workshop-projects'] }),
    onError: (err: any) => feedback.error(err?.message || '删除失败'),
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
      message: `确认将项目「${p.name}」移入回收站？项目内容会完整保留，可在「回收站」中恢复。`,
      danger: true,
      confirmText: '删除',
    })
    if (!ok) return
    deleteOneMutation.mutate(p.id)
  }

  const handleToggleStatus = (p: Project) => {
    const next: ProjectStatus = p.status === 'COMPLETED' ? 'ACTIVE' : 'COMPLETED'
    statusMutation.mutate({ id: p.id, status: next })
  }

  // handlers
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

  /* ---- 第 3 步：剧本创作 ---- */
  const finishCreateFlow = () => {
    const id = createdProject?.id
    resetModal()
    setCreatedProject(null)
    setScriptTab('upload')
    setScriptText('')
    setScriptFileName('')
    setInspireInput('')
    setScriptError('')
    setScriptBusy(false)
    setScriptStage('')
    setAlsoExtract(true)
    setAlsoSplit(false)
    setSplitEpisodes(4)
    if (id) enterProject(id)
  }

  const parseScriptFile = async (file: File) => {
    setScriptParsing(true)
    setScriptError('')
    try {
      let text = ''
      if (file.name.toLowerCase().endsWith('.docx')) {
        // @ts-ignore mammoth 未内置类型声明，按需加载避免拖大首屏包体
        const mammoth = await import('mammoth')
        const result = await mammoth.default.extractRawText({ arrayBuffer: await file.arrayBuffer() })
        text = result?.value || ''
      } else {
        text = await file.text()
      }
      if (!text.trim()) {
        setScriptError('没有从文件中解析出文字，请检查文件内容')
        return
      }
      setScriptText(text)
      setScriptFileName(file.name)
    } catch {
      setScriptError('文件解析失败，请使用 txt / md / docx 格式')
    } finally {
      setScriptParsing(false)
    }
  }

  // 上传已有剧本（后端存为 UPLOAD 来源的项目剧本）
  const handleScriptUpload = async () => {
    if (!createdProject || scriptBusy) return
    if (!scriptText.trim()) {
      setScriptError('请选择剧本文件或粘贴剧本内容')
      return
    }
    setScriptBusy(true)
    setScriptError('')
    try {
      const saved = await api<{ id: number }>(`/api/workshop/projects/${createdProject.id}/scripts/upload`, {
        method: 'POST',
        body: JSON.stringify({ content: scriptText.trim() }),
      })

      const warnings: string[] = []

      // 顺带提取主体：角色 / 场景 / 物品直接写入主体库
      if (alsoExtract && saved?.id) {
        setScriptStage('正在提取主体…')
        try {
          const res = await api<{ settings?: { category: string; name: string; description?: string; imagePrompt?: string }[] }>(
            `/api/workshop/scripts/${saved.id}/extract-settings`,
            { method: 'POST' },
          )
          const list = Array.isArray(res?.settings) ? res.settings : []
          if (list.length) {
            await api(`/api/workshop/projects/${createdProject.id}/settings/batch`, {
              method: 'POST',
              body: JSON.stringify({ settings: list }),
            })
          }
        } catch {
          warnings.push('主体提取未完成，可稍后在「主体管理」中重试')
        }
      }

      // 顺带批量拆分分集：后台任务，完成后自动创建剧集与分集剧本
      if (alsoSplit) {
        setScriptStage(`正在拆分 ${splitEpisodes} 集…`)
        try {
          await api(`/api/workshop/projects/${createdProject.id}/scripts/ai-scriptize`, {
            method: 'POST',
            body: JSON.stringify({
              prompt: '请把这份剧本完整拆分为分集剧本：保留原有剧情、人物与台词，不新增情节，按集给出标题。',
              fileContent: scriptText.trim(),
              episodeCount: splitEpisodes,
              syncEpisodes: true,
            }),
          })
        } catch {
          warnings.push('分集任务提交失败，可稍后在「剧集管理」中重试')
        }
      }

      if (warnings.length) feedback.warning(warnings.join('\n'))
      finishCreateFlow()
    } catch (err: any) {
      setScriptError(err?.message || '剧本上传失败，请重试')
      setScriptBusy(false)
    } finally {
      setScriptStage('')
    }
  }

  // 灵感创作：AI 结合画风 + 三项项目看点生成第 1 集剧本（后台任务）
  const handleInspireCreate = async () => {
    if (!createdProject || scriptBusy) return
    if (!inspireInput.trim()) {
      setScriptError('先写一句灵感，比如主角是谁、遇到了什么事')
      return
    }
    setScriptBusy(true)
    setScriptError('')
    try {
      await api(`/api/workshop/projects/${createdProject.id}/scripts/ai-scriptize`, {
        method: 'POST',
        body: JSON.stringify({
          prompt: inspireInput.trim(),
          episodeCount: 1,
          syncEpisodes: true,
        }),
      })
      finishCreateFlow()
    } catch (err: any) {
      setScriptError(err?.message || '剧本生成任务创建失败，请重试')
      setScriptBusy(false)
    }
  }

  const handleCardClick = (p: Project) => {
    if (batchMode) {
      toggleSelect(p.id)
      return
    }
    enterProject(p.id)
  }

  const enterBatchMode = () => {
    setBatchMode(true)
    setSelectedIds(new Set())
  }

  const exitBatchMode = () => {
    setBatchMode(false)
    setSelectedIds(new Set())
  }

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const allSelected = projects.length > 0 && selectedIds.size === projects.length
  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds(new Set())
    } else {
      setSelectedIds(new Set(projects.map((p) => p.id)))
    }
  }

  const handleBatchDelete = () => {
    if (selectedIds.size === 0) return
    batchDeleteMutation.mutate(Array.from(selectedIds))
  }

  /* ============================ Render ============================ */

  return (
    <div style={{ position: 'relative', height: '100%', overflow: 'auto' }}>
      {/* 背景光线层 */}
      <SideRays
        speed={1.5}
        rayColor1="#7c3aed"
        rayColor2="#3b82f6"
        intensity={1.8}
        spread={2.5}
        origin="top-right"
        falloff={1.4}
        opacity={0.55}
      />
      <div style={{ position: 'relative', zIndex: 1, padding: 24, minHeight: '100%' }}>
      <style>{`
        .ws-card {
          cursor: pointer;
          transition: transform 300ms cubic-bezier(0.22,1,0.36,1), border-color 280ms ease, box-shadow 300ms ease;
          position: relative;
        }
        .ws-card:hover {
          transform: translateY(-4px);
          border-color: var(--border-default);
          box-shadow: var(--shadow-hover);
        }
        .ws-cover-img {
          transition: transform 600ms cubic-bezier(0.22,1,0.36,1), filter 280ms ease;
        }
        .ws-card:hover .ws-cover-img { transform: scale(1.04); }
        .ws-radio-card {
          cursor: pointer;
          transition: var(--transition-colors);
          border: 1px solid var(--border-strong);
          border-radius: var(--radius-input);
          padding: 10px 12px;
          display: flex;
          align-items: center;
          gap: 8px;
          background: var(--bg-card);
          font-size: 13px;
        }
        .ws-radio-card.active {
          border-color: var(--accent);
          background: var(--accent-light);
          color: var(--text-primary);
        }
        .ws-radio-dot {
          width: 14px; height: 14px; border-radius: 50%;
          border: 2px solid var(--border-strong);
          flex-shrink: 0;
          display: flex; align-items: center; justify-content: center;
        }
        .ws-radio-card.active .ws-radio-dot { border-color: var(--accent); }
        .ws-radio-card.active .ws-radio-dot::after {
          content: ''; width: 6px; height: 6px; border-radius: 50%; background: var(--accent);
        }
        .ws-modal-scroll { scrollbar-width: thin; }
        .ws-upload {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 12px 14px;
          border: 1px dashed var(--border-strong);
          border-radius: var(--radius-input);
          background: var(--bg-card);
          cursor: pointer;
          transition: var(--transition-colors);
        }
        .ws-upload:hover { border-color: var(--accent); }
      `}</style>

      {/* 版头：标题 + 计数 + 操作组（同一行垂直居中） */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 24,
          marginBottom: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 14 }}>
          <h1 className="page-title page-title-enter" style={{ margin: 0 }}>
            创作工坊
          </h1>
          <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
            {!isLoading && `共 ${projects.length} 个项目`}
            {isLoading && <Spinner size="sm" style={{ marginLeft: 6 }} />}
          </div>
        </div>

        {/* 操作组：胶囊搜索框 + 胶囊状态下拉筛选 */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button
            className="btn btn-secondary"
            onClick={seedDemo}
            disabled={demoLoading}
            title="一键生成包含专业分镜、设定集、配音字幕的演示项目"
            style={{ height: 38, padding: '0 14px', borderRadius: 9999, gap: 6 }}
          >
            {demoLoading ? <Spinner size="sm" /> : <Wand2 size={14} />}
            <span style={{ fontSize: 13 }}>演示案例</span>
          </button>
          <div style={{ position: 'relative', width: 240 }}>
            <Search
              size={15}
              style={{
                position: 'absolute',
                left: 14,
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-muted)',
                pointerEvents: 'none',
              }}
            />
            <input
              className="input ws-search"
              placeholder="搜索项目名称…"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              style={{ paddingLeft: 36, height: 38, borderRadius: 9999 }}
            />
            {searchInput && (
              <button
                onClick={() => setSearchInput('')}
                style={{
                  position: 'absolute',
                  right: 10,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--text-muted)',
                  cursor: 'pointer',
                  display: 'flex',
                  padding: 4,
                }}
                title="清除"
              >
                <X size={14} />
              </button>
            )}
          </div>

          {/* 状态下拉筛选 */}
          <div style={{ position: 'relative' }}>
            <button
              className="btn btn-secondary"
              onClick={() => setFilterOpen((v) => !v)}
              style={{ height: 38, padding: '0 14px', borderRadius: 9999, gap: 8 }}
            >
              <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                {statusFilter === 'ALL' ? '全部状态' : STATUS_META[statusFilter].label}
              </span>
              <ChevronDown
                size={14}
                style={{
                  transition: 'transform 200ms ease',
                  transform: filterOpen ? 'rotate(180deg)' : 'none',
                }}
              />
            </button>
            <AnimatePresence>
              {filterOpen && (
                <>
                  <div
                    style={{ position: 'fixed', inset: 0, zIndex: 999 }}
                    onClick={() => setFilterOpen(false)}
                  />
                  <motion.div
                    initial={{ opacity: 0, y: -6, scale: 0.94 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -6, scale: 0.94 }}
                    transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                    style={{
                      position: 'absolute',
                      top: 'calc(100% + 5px)',
                      right: 0,
                      minWidth: 140,
                      background: 'var(--bg-card)',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: 16,
                      boxShadow: 'var(--shadow-modal)',
                      backdropFilter: 'blur(20px)',
                      WebkitBackdropFilter: 'blur(20px)',
                      padding: 4,
                      zIndex: 1000,
                      transformOrigin: 'top',
                    }}
                  >
                  {([
                    { v: 'ALL' as const, label: '全部状态' },
                    { v: 'ACTIVE' as const, label: '进行中' },
                    { v: 'COMPLETED' as const, label: '已完成' },
                  ]).map((opt) => {
                    const isActive = statusFilter === opt.v
                    return (
                    <div
                      key={opt.v}
                      onClick={() => {
                        setStatusFilter(opt.v)
                        setFilterOpen(false)
                      }}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        padding: '8px 12px',
                        fontSize: 13,
                        borderRadius: 12,
                        cursor: 'pointer',
                        color: 'var(--text-primary)',
                        fontWeight: isActive ? 700 : 500,
                        background: isActive ? 'var(--accent-light)' : 'transparent',
                        transition: 'background 120ms ease',
                      }}
                      onMouseEnter={(e) => {
                        if (!isActive) e.currentTarget.style.background = 'var(--bg-hover)'
                      }}
                      onMouseLeave={(e) => {
                        if (!isActive) e.currentTarget.style.background = 'transparent'
                      }}
                    >
                      <span style={{ flex: 1 }}>{opt.label}</span>
                      {isActive && <Check size={13} color="var(--accent)" strokeWidth={3} />}
                    </div>
                    )
                  })}
                </motion.div>
              </>
            )}
            </AnimatePresence>
          </div>

          {/* 批量删除按钮 */}
          {!batchMode && (
            <button
              className="btn btn-secondary"
              onClick={enterBatchMode}
              style={{ height: 38, padding: '0 14px', borderRadius: 9999, gap: 8 }}
            >
              <Trash2 size={15} />
              <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>批量删除</span>
            </button>
          )}

          {/* 回收站入口 */}
          {!batchMode && (
            <button
              className="btn btn-secondary"
              onClick={() => setTrashOpen(true)}
              style={{ height: 38, padding: '0 14px', borderRadius: 9999, gap: 8 }}
              title="查看已删除的项目，可恢复或彻底删除"
            >
              <RotateCcw size={15} />
              <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>回收站</span>
            </button>
          )}
        </div>
      </div>

      <div style={{ height: 1, background: 'var(--border-subtle)', margin: '20px 0' }} />

      {/* Grid */}
      {isLoading ? (
        <SkeletonGrid />
      ) : projects.length === 0 && !search ? (
        <EmptyState onCreate={openCreate} hasSearch={!!search} />
      ) : (
        <AnimatePresence mode="popLayout">
        <StaggerContainer
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))',
            gap: 20,
          }}
        >
          {/* 新建项目卡片（固定首位，batchMode 下隐藏） */}
          {!batchMode && (
            <StaggerItem>
              <NewProjectCard onClick={openCreate} />
            </StaggerItem>
          )}
          {projects.map((p) => {
            const selected = selectedIds.has(p.id)
            return (
              <StaggerItem key={p.id} layout>
                {batchMode ? (
                  <ProjectCard
                    project={p}
                    onClick={() => handleCardClick(p)}
                    batchMode={batchMode}
                    selected={selected}
                    onRename={(target) => {
                      setRenameTarget(target)
                      setRenameValue(target.name)
                    }}
                    onToggleStatus={handleToggleStatus}
                    onDelete={handleDeleteOne}
                  />
                ) : (
                  <TiltedCard rotateAmplitude={16} scaleOnHover={1.06}>
                    <ProjectCard
                      project={p}
                      onClick={() => handleCardClick(p)}
                      onOpenNewWorkspace={() => navigate(`/workshop/${p.id}/workspace`)}
                      batchMode={false}
                      selected={false}
                      onRename={(target) => {
                        setRenameTarget(target)
                        setRenameValue(target.name)
                      }}
                      onToggleStatus={handleToggleStatus}
                      onDelete={handleDeleteOne}
                    />
                  </TiltedCard>
                )}
              </StaggerItem>
            )
          })}
        </StaggerContainer>
        </AnimatePresence>
      )}

      {/* 创建项目：命名、剧目类型、画风与项目信息在一个弹窗内完成 */}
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

      {/* 创建第三步：剧本创作（项目已创建，可上传剧本 / 灵感创作 / 跳过） */}
      <AnimatePresence>
        {createdProject && (
          <motion.div
            className="modal-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
          >
            <motion.div
              className="modal ws-modal-scroll"
              style={{ width: 'min(720px, 94vw)' }}
              onClick={(e) => e.stopPropagation()}
              initial={{ scale: 0.92, y: 18, opacity: 0 }}
              animate={{ scale: 1, y: 0, opacity: 1 }}
              exit={{ scale: 0.94, y: 10, opacity: 0 }}
              transition={{ type: 'spring', damping: 24, stiffness: 280 }}
            >
              {/* header */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  padding: '16px 20px',
                  borderBottom: '1px solid var(--border-default)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 800,
                      letterSpacing: '0.14em',
                      color: '#c4b5fd',
                      padding: '4px 9px',
                      borderRadius: 999,
                      border: '1px solid rgba(167,139,250,0.3)',
                      background: 'rgba(139,92,246,0.12)',
                      flexShrink: 0,
                    }}
                  >
                    STEP 3 / 3
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: 15 }}>剧本创作</div>
                    <div
                      style={{
                        fontSize: 11.5,
                        color: 'var(--text-tertiary)',
                        marginTop: 2,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      项目「{createdProject.name}」已创建，先定下剧本再进项目
                    </div>
                  </div>
                </div>
                <button
                  className="btn btn-ghost"
                  onClick={finishCreateFlow}
                  style={{ padding: 4, flexShrink: 0 }}
                  title="稍后写，直接进入项目"
                >
                  <X size={18} />
                </button>
              </div>

              <div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
                {/* 已选画风与项目看点（AI 会把这些一起写进剧本） */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  <span className="tag tag-info">
                    {STYLE_KEY_LABEL[styleValue.styleKey || ''] || '自动画风'}
                  </span>
                  <span className="tag tag-neutral">{RATIO_LABEL[styleValue.aspectRatio]}</span>
                  <span className="tag tag-neutral">{styleValue.episodeCount} 集</span>
                  <span className="tag tag-neutral">
                    {styleValue.episodeDuration ? `每集 ${styleValue.episodeDuration} 分钟` : '时长不限定'}
                  </span>
                  {styleValue.story && <span className="tag tag-neutral">核心看点 · {styleValue.story}</span>}
                </div>

                {/* 两种入口 */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div
                    className={`ws-radio-card${scriptTab === 'upload' ? ' active' : ''}`}
                    onClick={() => {
                      setScriptTab('upload')
                      setScriptError('')
                    }}
                  >
                    <span className="ws-radio-dot" />
                    <FileText size={15} />
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                      <span style={{ fontWeight: 600 }}>上传剧本</span>
                      <span style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>已有成稿，直接导入</span>
                    </div>
                  </div>
                  <div
                    className={`ws-radio-card${scriptTab === 'inspire' ? ' active' : ''}`}
                    onClick={() => {
                      setScriptTab('inspire')
                      setScriptError('')
                    }}
                  >
                    <span className="ws-radio-dot" />
                    <Sparkles size={15} />
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                      <span style={{ fontWeight: 600 }}>灵感创作</span>
                      <span style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>AI 结合画风与看点开写</span>
                    </div>
                  </div>
                </div>

                {scriptTab === 'upload' ? (
                  <>
                    <label className="ws-upload">
                      <Upload size={18} />
                      <div style={{ minWidth: 0 }}>
                        <div
                          style={{
                            fontSize: 13.5,
                            fontWeight: 600,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {scriptParsing ? '正在解析文件…' : scriptFileName || '选择剧本文件'}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--text-tertiary)', marginTop: 2 }}>
                          支持 .txt / .md / .docx，解析后可再修改
                        </div>
                      </div>
                      <input
                        type="file"
                        accept=".txt,.md,.markdown,.docx"
                        hidden
                        disabled={scriptParsing}
                        onChange={(e) => {
                          const file = e.target.files?.[0]
                          if (file) parseScriptFile(file)
                          e.target.value = ''
                        }}
                      />
                    </label>
                    <textarea
                      className="input"
                      rows={8}
                      value={scriptText}
                      onChange={(e) => setScriptText(e.target.value)}
                      placeholder="粘贴剧本正文，或从上方选择文件自动解析…"
                      style={{ width: '100%', resize: 'vertical', lineHeight: 1.75, padding: 12 }}
                    />
                    <div style={{ fontSize: 12, color: 'var(--text-tertiary)' }}>
                      {scriptText.trim().length} 字
                    </div>

                    {/* 保存后可直接执行的后处理 */}
                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 10,
                        padding: '10px 12px',
                        border: '1px solid var(--border-subtle)',
                        borderRadius: 'var(--radius-input)',
                        background: 'var(--bg-hover)',
                      }}
                    >
                      <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={alsoExtract}
                          onChange={(e) => setAlsoExtract(e.target.checked)}
                        />
                        同时提取主体（角色 / 场景 / 物品）到主体库
                      </label>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
                        <input type="checkbox" checked={alsoSplit} onChange={(e) => setAlsoSplit(e.target.checked)} />
                        同时拆分为
                        <input
                          className="input"
                          type="number"
                          min={2}
                          max={50}
                          value={splitEpisodes}
                          disabled={!alsoSplit}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => setSplitEpisodes(Math.max(2, Math.min(50, Number(e.target.value) || 2)))}
                          style={{ width: 64, height: 28, textAlign: 'center' }}
                        />
                        集（生成剧集 + 分集剧本）
                      </label>
                    </div>
                  </>
                ) : (
                  <>
                    <textarea
                      className="input"
                      rows={5}
                      value={inspireInput}
                      onChange={(e) => setInspireInput(e.target.value)}
                      placeholder="一句话灵感：比如「雨夜里捡到一只会说话的猫的少年，被迫卷入城市的秘密」"
                      style={{ width: '100%', resize: 'vertical', lineHeight: 1.75, padding: 12 }}
                    />
                    <div style={{ fontSize: 12, color: 'var(--text-tertiary)', lineHeight: 1.7 }}>
                      AI 会把你的灵感与画风、目标受众、情绪看点、故事看点一起写成第 1 集剧本；
                      生成在后台进行，可在项目中查看进度。生成完成后，还可在项目主页的「主体管理 / 剧集管理」一键提取主体、批量分集。
                    </div>
                  </>
                )}

                {scriptError && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      padding: '8px 12px',
                      background: 'var(--error-light)',
                      border: '1px solid rgba(239,68,68,0.35)',
                      borderRadius: 'var(--radius-input)',
                      color: 'var(--error)',
                      fontSize: 13,
                    }}
                  >
                    <AlertCircle size={15} />
                    {scriptError}
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '0 20px 20px' }}>
                <button className="btn btn-secondary" onClick={finishCreateFlow} disabled={scriptBusy}>
                  跳过，稍后写
                </button>
                <button
                  className="btn btn-primary"
                  style={{ marginLeft: 'auto' }}
                  onClick={scriptTab === 'upload' ? handleScriptUpload : handleInspireCreate}
                  disabled={scriptBusy || scriptParsing}
                >
                  {scriptBusy ? (
                    <Spinner size="sm" />
                  ) : scriptTab === 'upload' ? (
                    <Upload size={16} />
                  ) : (
                    <Sparkles size={16} />
                  )}
                  {scriptStage || (scriptTab === 'upload' ? '导入并进入项目' : 'AI 生成第 1 集')}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 重命名项目 */}
      <AnimatePresence>
        {renameTarget && (
          <motion.div
            className="modal-overlay"
            onClick={(e) => e.target === e.currentTarget && setRenameTarget(null)}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
          >
            <motion.div
              className="modal"
              style={{ width: 'min(440px, 92vw)', padding: 20 }}
              onClick={(e) => e.stopPropagation()}
              initial={{ scale: 0.94, y: 12, opacity: 0 }}
              animate={{ scale: 1, y: 0, opacity: 1 }}
              exit={{ scale: 0.96, y: 8, opacity: 0 }}
              transition={{ type: 'spring', damping: 24, stiffness: 300 }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
                <Pencil size={16} color="var(--accent)" />
                <span style={{ fontWeight: 600, fontSize: 15 }}>重命名项目</span>
              </div>
              <input
                className="input"
                autoFocus
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleRenameSubmit()
                  if (e.key === 'Escape') setRenameTarget(null)
                }}
                placeholder="输入新的项目名称"
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 18 }}>
                <button className="btn btn-secondary" onClick={() => setRenameTarget(null)}>
                  取消
                </button>
                <button
                  className="btn btn-primary"
                  disabled={!renameValue.trim() || renameMutation.isPending}
                  onClick={handleRenameSubmit}
                >
                  {renameMutation.isPending ? '保存中…' : '保存'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 回收站弹窗 */}
      <AnimatePresence>
        {trashOpen && (
          <motion.div
            className="modal-overlay"
            onClick={(e) => e.target === e.currentTarget && setTrashOpen(false)}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
          >
            <motion.div
              className="modal"
              style={{ width: 'min(560px, 94vw)', padding: 20 }}
              onClick={(e) => e.stopPropagation()}
              initial={{ scale: 0.94, y: 12, opacity: 0 }}
              animate={{ scale: 1, y: 0, opacity: 1 }}
              exit={{ scale: 0.96, y: 8, opacity: 0 }}
              transition={{ type: 'spring', damping: 24, stiffness: 300 }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
                <RotateCcw size={16} color="var(--accent)" />
                <span style={{ fontWeight: 600, fontSize: 15 }}>回收站</span>
              </div>
              <p style={{ margin: '0 0 14px', fontSize: 12, color: 'var(--text-secondary)' }}>
                删除的项目会暂存在这里，恢复后内容完整可用；彻底删除不可撤销。
              </p>
              {trashProjects.length === 0 ? (
                <div style={{ padding: '24px 0', textAlign: 'center', fontSize: 13, color: 'var(--text-secondary)' }}>
                  回收站是空的
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 360, overflowY: 'auto' }}>
                  {trashProjects.map((tp) => (
                    <div
                      key={tp.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        padding: '10px 12px',
                        borderRadius: 12,
                        border: '1px solid var(--border-subtle)',
                        background: 'var(--bg-tertiary)',
                      }}
                    >
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                        <span style={{ fontSize: 13, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {tp.name}
                        </span>
                        <span style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>
                          删除于 {formatTime((tp as any).deletedAt)}
                        </span>
                      </div>
                      <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                        <button
                          className="btn btn-secondary"
                          style={{ height: 30, padding: '0 10px', fontSize: 12 }}
                          disabled={restoreMutation.isPending}
                          onClick={() => restoreMutation.mutate(tp.id)}
                        >
                          恢复
                        </button>
                        <button
                          className="btn btn-danger"
                          style={{ height: 30, padding: '0 10px', fontSize: 12 }}
                          disabled={purgeMutation.isPending}
                          onClick={async () => {
                            const ok = await feedback.confirm({
                              title: '彻底删除',
                              message: `彻底删除「${tp.name}」？画布、分镜与生成记录都会一并清除，不可恢复。`,
                              danger: true,
                              confirmText: '删除',
                            })
                            if (ok) {
                              purgeMutation.mutate(tp.id)
                            }
                          }}
                        >
                          彻底删除
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
                <button className="btn btn-primary" onClick={() => setTrashOpen(false)}>
                  关闭
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 底部批量操作栏 */}
      <AnimatePresence>
        {batchMode && (
          <motion.div
            initial={{ y: 80, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 80, opacity: 0 }}
            transition={{ type: 'spring', damping: 26, stiffness: 280, mass: 0.8 }}
            style={{
              position: 'fixed',
              bottom: 28,
              left: '50%',
              transform: 'translateX(-50%)',
              zIndex: 100,
              display: 'flex',
              alignItems: 'center',
              gap: 20,
              padding: '14px 22px',
              background: 'var(--bg-card)',
              border: '1px solid var(--border-strong)',
              borderRadius: 9999,
              boxShadow: '0 12px 40px rgba(0,0,0,0.6)',
              backdropFilter: 'blur(12px)',
            }}
          >
            {/* 全选 */}
            <button
              onClick={toggleSelectAll}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                background: 'transparent',
                border: 'none',
                cursor: 'pointer',
                color: 'var(--text-secondary)',
                fontSize: 13,
                fontWeight: 600,
              }}
            >
              <span
                style={{
                  width: 18,
                  height: 18,
                  borderRadius: 5,
                  border: `2px solid ${allSelected ? 'var(--accent)' : 'var(--border-strong)'}`,
                  background: allSelected ? 'var(--accent)' : 'transparent',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  transition: 'var(--transition-colors)',
                }}
              >
                {allSelected && <Check size={12} color="#fff" strokeWidth={3} />}
              </span>
              全选
            </button>

            <div style={{ width: 1, height: 20, background: 'var(--border-default)' }} />

            {/* 已选计数 */}
            <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
              已选 <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{selectedIds.size}</span> 项
            </span>

            <div style={{ width: 1, height: 20, background: 'var(--border-default)' }} />

            {/* 取消 */}
            <button
              className="btn btn-secondary"
              onClick={exitBatchMode}
              style={{ height: 36, padding: '0 16px', borderRadius: 9999 }}
            >
              取消
            </button>

            {/* 确认删除 */}
            <button
              className="btn btn-danger"
              onClick={handleBatchDelete}
              disabled={selectedIds.size === 0 || batchDeleteMutation.isPending}
              style={{ height: 36, padding: '0 18px', borderRadius: 9999, gap: 8 }}
            >
              {batchDeleteMutation.isPending ? (
                <Spinner size="sm" />
              ) : (
                <Trash2 size={15} />
              )}
              确认删除
            </button>
          </motion.div>
        )}
      </AnimatePresence>
      </div>
    </div>
  )
}

/* ============================ Sub-components ============================ */

function ProjectCard({
  project,
  onClick,
  onOpenNewWorkspace,
  batchMode,
  selected,
  onRename,
  onToggleStatus,
  onDelete,
}: {
  project: Project
  onClick: () => void
  onOpenNewWorkspace?: () => void
  batchMode: boolean
  selected: boolean
  onRename: (p: Project) => void
  onToggleStatus: (p: Project) => void
  onDelete: (p: Project) => void
}) {
  const cover = getCover(project)
  const status = project.status || 'ACTIVE'
  const meta = STATUS_META[status] || STATUS_META.ACTIVE
  const [menuOpen, setMenuOpen] = useState(false)
  const [coverFailed, setCoverFailed] = useState(false)
  const lastActivity = project.updatedAt || project.createdAt
  const hasActivity = !!project.updatedAt

  const menuItem = (icon: ReactNode, label: string, action: () => void, danger = false) => (
    <div
      role="button"
      tabIndex={0}
      onClick={(e) => {
        e.stopPropagation()
        action()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          action()
        }
      }}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '8px 10px',
        borderRadius: 8,
        fontSize: 13,
        cursor: 'pointer',
        color: danger ? 'var(--error)' : 'var(--text-primary)',
      }}
      onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--bg-hover)')}
      onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
    >
      {icon}
      {label}
    </div>
  )

  return (
    <div
      className={`ws-card${selected ? ' ws-card-selected' : ''}`}
      onClick={onClick}
      style={{
        background: 'var(--bg-card)',
        border: selected
          ? '2px solid var(--accent)'
          : '1px solid var(--border-subtle)',
        borderRadius: 'var(--radius-card)',
        boxShadow: selected
          ? '0 0 0 1px var(--accent), 0 12px 32px rgba(124, 58, 237, 0.25)'
          : 'var(--shadow-card)',
        overflow: 'hidden',
        height: '100%',
        transition: 'transform 300ms cubic-bezier(0.22,1,0.36,1), border-color 280ms ease, box-shadow 300ms ease',
      }}
    >
      {/* cover */}
      <div
        style={{
          position: 'relative',
          aspectRatio: '16 / 9',
          background: 'var(--bg-secondary)',
          overflow: 'hidden',
        }}
      >
        {cover && !coverFailed ? (
          isVideoRef(cover) ? (
            <video
              src={cover + '#t=0.3'}
              muted
              playsInline
              preload="metadata"
              className="ws-cover-img"
              onError={() => setCoverFailed(true)}
              style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
            />
          ) : (
            <img
              src={cover}
              alt={project.name}
              className="ws-cover-img"
              onError={() => setCoverFailed(true)}
              style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
            />
          )
        ) : (
          <div
            className="ws-cover-img"
            style={{
              width: '100%',
              height: '100%',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              background:
                'linear-gradient(135deg, var(--accent-light), var(--bg-hover) 55%, var(--bg-secondary))',
            }}
          >
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: 14,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'var(--bg-card)',
                border: '1px solid var(--border-subtle)',
                fontSize: 20,
                fontWeight: 700,
                color: 'var(--accent)',
              }}
            >
              {project.name?.trim().slice(0, 1) || <Film size={20} color="var(--accent)" />}
            </div>
          </div>
        )}

        {/* status tag - 保留原有 pillnav 样式 */}
        <div style={{ position: 'absolute', top: 12, left: 12 }}>
          <span className={`${meta.tagClass}${meta.pulse ? ' pulse' : ''}`}>
            {meta.label}
          </span>
        </div>

        {/* batch select indicator - 胶囊化 + 模糊背景 */}
        {batchMode && (
          <div
            style={{
              position: 'absolute',
              top: 12,
              right: 12,
              width: 26,
              height: 26,
              borderRadius: '50%',
              background: selected ? 'var(--accent)' : 'rgba(0,0,0,0.28)',
              border: selected ? 'none' : '1.5px solid rgba(255,255,255,0.9)',
              backdropFilter: 'blur(6px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 1px 4px rgba(0,0,0,0.18)',
              transition: 'all 180ms ease',
            }}
          >
            {selected && <Check size={15} color="#fff" strokeWidth={3} />}
          </div>
        )}

        {/* 单项目操作菜单 */}
        {!batchMode && (
          <div
            style={{ position: 'absolute', top: 10, right: 10, zIndex: 5 }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              title="项目操作"
              aria-label="项目操作"
              onClick={(e) => {
                e.stopPropagation()
                setMenuOpen((v) => !v)
              }}
              style={{
                width: 28,
                height: 28,
                borderRadius: 9,
                border: 'none',
                background: 'rgba(0,0,0,0.42)',
                backdropFilter: 'blur(6px)',
                color: '#fff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              <MoreHorizontal size={16} />
            </button>
            {menuOpen && (
              <>
                <div
                  style={{ position: 'fixed', inset: 0, zIndex: 9 }}
                  onClick={(e) => {
                    e.stopPropagation()
                    setMenuOpen(false)
                  }}
                />
                <div
                  style={{
                    position: 'absolute',
                    right: 0,
                    top: 'calc(100% + 6px)',
                    minWidth: 152,
                    background: 'var(--bg-card)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 12,
                    boxShadow: 'var(--shadow-modal)',
                    padding: 4,
                    zIndex: 10,
                  }}
                >
                  {menuItem(<Pencil size={14} />, '重命名', () => {
                    setMenuOpen(false)
                    onRename(project)
                  })}
                  {menuItem(
                    status === 'COMPLETED' ? <RotateCcw size={14} /> : <CircleCheck size={14} />,
                    status === 'COMPLETED' ? '恢复进行中' : '标记为已完成',
                    () => {
                      setMenuOpen(false)
                      onToggleStatus(project)
                    },
                  )}
                  {menuItem(<Trash2 size={14} />, '删除项目', () => {
                    setMenuOpen(false)
                    onDelete(project)
                  }, true)}
                </div>
              </>
            )}
          </div>
        )}

      </div>

      {/* body */}
      <div style={{ padding: '18px 20px 16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <div
            style={{
              fontSize: 16.5,
              fontWeight: 700,
              letterSpacing: '-0.02em',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              flex: '1 1 auto',
              minWidth: 0,
            }}
          >
            {project.name}
          </div>
          {!batchMode && onOpenNewWorkspace && (
            <button
              className="btn btn-primary"
              style={{
                height: 26,
                padding: '0 10px',
                borderRadius: 999,
                fontSize: 11.5,
                fontWeight: 600,
                flexShrink: 0,
                marginLeft: 8,
              }}
              onClick={(e) => {
                e.stopPropagation()
                onOpenNewWorkspace()
              }}
              title="进入 Flova 风格新版统一项目工作台"
            >
              新版工作台
            </button>
          )}
        </div>

        <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: -6, marginBottom: 12 }}>
          {project.episodesCount ?? 0} 集 · {project.settingsCount ?? 0} 项设定
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 16,
            fontSize: 13,
            color: 'var(--text-secondary)',
            borderTop: '1px solid var(--border-subtle)',
            paddingTop: 14,
          }}
        >
          <div style={{ fontSize: 13, color: 'var(--text-secondary)', flexShrink: 0 }}>
            {RATIO_LABEL[project.aspectRatio || 'RATIO_16_9']} ·{' '}
            {SHOWTYPE_LABEL[project.showType || 'ANIMATION']}
          </div>
          <span
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 5,
              marginLeft: 'auto',
            }}
            title={formatTime(lastActivity)}
          >
            <Clock size={14} />
            {hasActivity ? '编辑于 ' : '创建于 '}
            {formatTime(lastActivity)}
          </span>
        </div>
      </div>
    </div>
  )
}

function EmptyState({ onCreate, hasSearch }: { onCreate: () => void; hasSearch: boolean }) {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '88px 24px',
        textAlign: 'center',
      }}
    >
      <motion.div
        animate={{ y: [0, -7, 0] }}
        transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
        style={{
          width: 76,
          height: 76,
          borderRadius: 22,
          background: 'var(--bg-card)',
          border: '1px solid var(--border-subtle)',
          boxShadow: 'var(--shadow-card)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: 18,
        }}
      >
        <Film size={32} color="var(--accent)" style={{ opacity: 0.75 }} />
      </motion.div>
      <div style={{ fontSize: 17, fontWeight: 700, color: 'var(--text-primary)', letterSpacing: '-0.02em', marginBottom: 7 }}>
        {hasSearch ? '没有找到匹配的项目' : '还没有项目'}
      </div>
      <div style={{ fontSize: 13.5, maxWidth: 380, lineHeight: 1.65, color: 'var(--text-secondary)', marginBottom: 22 }}>
        {hasSearch ? '试试更换关键词，或新建一个项目' : '新建你的第一个项目，在画布上开始创作'}
      </div>
      <button className="btn btn-primary ws-shine" data-tour="create-project" onClick={onCreate} style={{ height: 42, padding: '0 22px', gap: 6 }}>
        <Plus size={16} strokeWidth={2.5} />
        新建项目
      </button>
    </div>
  )
}

function SkeletonGrid() {
  return (
    <StaggerContainer
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))',
        gap: 20,
      }}
    >
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <StaggerItem key={i}>
          <div
            style={{
              background: 'var(--bg-card)',
              border: '1px solid var(--border-subtle)',
              borderRadius: 'var(--radius-card)',
              overflow: 'hidden',
            }}
          >
            <div className="ws-skeleton" style={{ aspectRatio: '16 / 9' }} />
            <div style={{ padding: 18 }}>
              <div className="ws-skeleton" style={{ height: 16, width: '70%', borderRadius: 6, marginBottom: 12 }} />
              <div className="ws-skeleton" style={{ height: 12, width: '40%', borderRadius: 5, marginBottom: 16 }} />
              <div style={{ display: 'flex', gap: 16, paddingTop: 14, borderTop: '1px solid var(--border-subtle)' }}>
                <div className="ws-skeleton" style={{ height: 13, width: 60, borderRadius: 5 }} />
                <div className="ws-skeleton" style={{ height: 13, width: 60, borderRadius: 5 }} />
                <div className="ws-skeleton" style={{ height: 13, width: 80, borderRadius: 5, marginLeft: 'auto' }} />
              </div>
            </div>
          </div>
        </StaggerItem>
      ))}
    </StaggerContainer>
  )
}

function NewProjectCard({ onClick }: { onClick: () => void }) {
  return (
    <div
      onClick={onClick}
      style={{
        height: '100%',
        cursor: 'pointer',
        background: 'var(--bg-card)',
        border: '1px dashed var(--border-strong)',
        borderRadius: 'var(--radius-card)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        transition: 'border-color 280ms ease, background 280ms ease, transform 300ms cubic-bezier(0.22,1,0.36,1)',
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.borderColor = 'var(--accent)'
        e.currentTarget.style.background = 'var(--accent-light)'
        e.currentTarget.style.transform = 'translateY(-4px)'
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.borderColor = 'var(--border-strong)'
        e.currentTarget.style.background = 'var(--bg-card)'
        e.currentTarget.style.transform = 'translateY(0)'
      }}
    >
      <div
        style={{
          width: 56,
          height: 56,
          borderRadius: 16,
          background: 'var(--accent-light)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: 16,
        }}
      >
        <Plus size={26} color="var(--accent)" />
      </div>
      <div style={{ fontSize: 16.5, fontWeight: 700, letterSpacing: '-0.02em', color: 'var(--text-primary)', marginBottom: 6 }}>
        新建项目
      </div>
      <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
        一块画布，即是你的整个创作空间
      </div>
    </div>
  )
}
