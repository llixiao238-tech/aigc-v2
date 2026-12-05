import { useMemo, useRef, useState, type ReactNode } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { motion } from 'motion/react'
import {
  ArrowLeft,
  ArrowUp,
  Plus,
  Film,
  FileText,
  Users,
  Play,
  Pencil,
  Trash2,
  ChevronUp,
  ChevronDown,
  Coins,
  Clapperboard,
  Package,
  ImageIcon,
  X,
  Sparkles,
  Search,
  Upload,
  Eye,
  Loader2,
  ImagePlus,
  Palette,
  AudioLines,
  Zap,
} from 'lucide-react'
import { api, uploadFile } from '../../api/client'
import { feedback } from '../../components/ui/feedback'
import { AppleSelect } from '../../components/ui/apple-ui'
import StylePickerModal, { type StyleSelection } from './StylePickerModal'
import ScriptSkillEditorModal from './ScriptSkillEditorModal'
import { DEFAULT_SCRIPT_SKILLS, skillIcon, type ScriptSkill } from './scriptSkills'
import OutlineTab from './OutlineTab'
import ScriptReadingTab from './ScriptReadingTab'
import SubjectAudioCard from './SubjectAudioCard'
import { SubjectStudioModal } from './SubjectStudioModal'
import SubjectAgentPanel from './SubjectAgentPanel'

/* ============================ Types ============================ */

type ProjectStatus = 'DRAFT' | 'PARSING' | 'ACTIVE' | 'COMPLETED'
type AspectRatio = 'RATIO_16_9' | 'RATIO_9_16'
type ShowType = 'ANIMATION' | 'LIVE_ACTION'
type EpisodeStatus = 'PLANNING' | 'IN_PROGRESS' | 'COMPLETED'
type TabKey = 'episode' | 'script' | 'subject'

interface Project {
  id: number
  name: string
  status?: ProjectStatus
  aspectRatio?: AspectRatio
  styleKey?: string | null
  styleSkillId?: number | null
  lightingSkillId?: number | null
  textureSkillId?: number | null
  audience?: string | null
  emotion?: string | null
  story?: string | null
  episodeCount?: number | null
  episodeDuration?: number | null
  showType?: ShowType
  synopsis?: string
  outlineJson?: string | null
  coverImage?: string
  lastEpisodeId?: number | null
  lastOpenedAt?: string
  createdAt?: string
  updatedAt?: string
}

interface Episode {
  id: number
  name: string
  status: EpisodeStatus
  sortOrder: number
  shotCount?: number
  finalCount?: number
  pointsUsed?: number
  source?: 'SYSTEM' | 'USER'
  updatedAt?: string
}

interface ScriptSummary {
  id: number
  scope?: string
  source?: string
  episodeId?: number | null
  title?: string | null
  createdAt?: string
  preview: string
  wordCount: number
}

interface SubjectItem {
  id: number
  category: 'ROLE' | 'SCENE' | 'PROP'
  name: string
  description?: string
  imagePrompt?: string
  fileRef?: string
  threeViewRefs?: string | null
  refImageRefs?: string | null
  voiceId?: string | null
  referenceAudioRef?: string | null
  /** 多音频素材（JSON 数组字符串：[{name, fileRef}]） */
  audioRefs?: string | null
  updatedAt?: string
}

/** 从剧本提取出的主体条目（与后端 EXTRACT_SETTINGS 返回结构一致） */
interface ExtractedSetting {
  category: string
  name: string
  description?: string
  imagePrompt?: string
}

interface VoiceProfile {
  id: number
  projectId: number
  settingId?: number | null
  voiceId: string
  provider?: string | null
  speed?: number | null
  pitch?: number | null
  emotionDefault?: string | null
}

interface HomeStats {
  episodeCount: number
  scriptCount: number
  subjectCount: number
  shotCount: number
  finalCount: number
  pointsUsed: number
}

interface HomeData {
  project: Project
  stats: HomeStats
  scripts: ScriptSummary[]
  subjects: { role: SubjectItem[]; scene: SubjectItem[]; prop: SubjectItem[] }
  episodes: Episode[]
}

/* ============================ Helpers ============================ */

const STATUS_META: Record<EpisodeStatus, { label: string; cls: string }> = {
  PLANNING: { label: '未开始', cls: 'tag tag-neutral' },
  IN_PROGRESS: { label: '制作中', cls: 'tag tag-info' },
  COMPLETED: { label: '已完成', cls: 'tag tag-success' },
}

const PROJECT_STATUS_META: Record<ProjectStatus, { label: string; cls: string }> = {
  DRAFT: { label: '草稿', cls: 'tag tag-warning' },
  PARSING: { label: '解析中', cls: 'tag tag-neutral' },
  ACTIVE: { label: '进行中', cls: 'tag tag-success' },
  COMPLETED: { label: '已完成', cls: 'tag tag-success' },
}

const RATIO_LABEL: Record<AspectRatio, string> = { RATIO_16_9: '16:9', RATIO_9_16: '9:16' }
const SHOWTYPE_LABEL: Record<ShowType, string> = { ANIMATION: '动画漫剧', LIVE_ACTION: '仿真人剧' }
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

const SETTING_CATEGORY_LABEL: Record<string, string> = {
  ROLE: '角色',
  SCENE: '场景',
  PROP: '物品',
  OTHER: '其他',
}

const SUBJECT_SECTIONS: { key: keyof HomeData['subjects']; category: SubjectItem['category']; label: string; icon: ReactNode }[] = [
  { key: 'role', category: 'ROLE', label: '角色', icon: <Users size={15} /> },
  { key: 'scene', category: 'SCENE', label: '场景', icon: <ImageIcon size={15} /> },
  { key: 'prop', category: 'PROP', label: '物品', icon: <Package size={15} /> },
]

const THREE_VIEW_KEYS = ['front', 'side', 'back'] as const
const THREE_VIEW_LABEL = ['正面', '侧面', '背面']

const VOICE_PRESETS = [
  { id: 'zh-CN-female-warm', label: '温暖女声' },
  { id: 'zh-CN-female-young-clear', label: '清亮少女' },
  { id: 'zh-CN-male-old-warm', label: '沧桑男声' },
  { id: 'zh-CN-male-steady', label: '沉稳男声' },
]

/** 剧本创作台的技能：平台预置（创作 / 续写 / 裂变）+ 用户自定义工作流节点 */

/** 需求细化：模型给出的剧情设计方向（兼容旧接口） */
interface ConsoleDirection {
  title: string
  tagline?: string
  summary: string
}

/** 大纲访谈：每题对应一个剧情大纲字段 */
interface InterviewOption {
  title: string
  tagline?: string
  detail: string
}

interface InterviewQuestion {
  key: string
  field: string
  question: string
  hint?: string
  optional?: boolean
  options: InterviewOption[]
}

interface Interview {
  intro: string
  questions: InterviewQuestion[]
}

/** 创作台已挂载的参考内容（本地文件或项目剧本） */
interface ConsoleRef {
  key: string
  name: string
  content: string
  source: 'file' | 'script'
}

function parseViewRefs(raw?: string | null): Record<string, string> {
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function assetUrl(fileRef?: string): string | undefined {
  if (!fileRef) return undefined
  if (/^(https?:|data:|blob:)/i.test(fileRef)) return fileRef
  return '/api/files/' + fileRef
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
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const fmtPoints = (n?: number) => (n == null ? '0' : n.toLocaleString('zh-CN'))

/* ============================ Page ============================ */

export default function ProjectHomePage() {
  const { projectId = '' } = useParams<{ projectId: string }>()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()

  const tab: TabKey = (() => {
    const t = searchParams.get('tab')
    // 默认进入剧集管理，其余 Tab 通过 ?tab= 显式指定
    return t === 'script' || t === 'subject' ? t : 'episode'
  })()
  const setTab = (next: TabKey) => {
    setSearchParams(
      (prev) => {
        const p = new URLSearchParams(prev)
        if (next === 'episode') p.delete('tab')
        else p.set('tab', next)
        return p
      },
      { replace: true },
    )
  }

  const { data, isLoading, error } = useQuery({
    queryKey: ['project-home', projectId],
    queryFn: () => api<HomeData>(`/api/workshop/projects/${projectId}/home`),
    enabled: !!projectId,
  })

  const project = data?.project
  const episodes = data?.episodes ?? []
  const stats = data?.stats

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['project-home', projectId] })

  /* ---- 音色档案（项目级，按角色绑定） ---- */
  const { data: voiceProfiles = [] } = useQuery({
    queryKey: ['project-voice-profiles', projectId],
    queryFn: () => api<VoiceProfile[]>(`/api/workshop/projects/${projectId}/voice-profiles`),
    enabled: !!projectId,
  })

  /* ---- 新建剧集 ---- */
  const [createOpen, setCreateOpen] = useState(false)
  const [newName, setNewName] = useState('')
  const createMutation = useMutation({
    mutationFn: (name: string) =>
      api<Episode>(`/api/workshop/projects/${projectId}/episodes`, {
        method: 'POST',
        body: JSON.stringify({ name }),
      }),
    onSuccess: (ep) => {
      setCreateOpen(false)
      setNewName('')
      refresh()
      // 新建即进入该集分镜列表
      navigate(`/workshop/${projectId}/episodes/${ep.id}`)
    },
    onError: (err: any) => feedback.alert(err?.message || '新建剧集失败'),
  })

  /* ---- 编辑简介 ---- */
  const [synopsisOpen, setSynopsisOpen] = useState(false)
  const [synopsisDraft, setSynopsisDraft] = useState('')
  const openSynopsisEditor = () => {
    setSynopsisDraft(project?.synopsis || '')
    setSynopsisOpen(true)
  }
  const synopsisMutation = useMutation({
    mutationFn: async () => {
      await api(`/api/workshop/projects/${projectId}`, {
        method: 'PUT',
        body: JSON.stringify({ synopsis: synopsisDraft }),
      })
    },
    onSuccess: () => {
      setSynopsisOpen(false)
      refresh()
    },
    onError: (err: any) => feedback.alert(err?.message || '保存失败'),
  })

  /* ---- 画风 / 画面比例（项目默认权威值） ---- */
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
  const openStylePicker = () => {
    setStyleValue({
      styleKey: project?.styleKey || null,
      styleSkillId: project?.styleSkillId ?? null,
      lightingSkillId: project?.lightingSkillId ?? null,
      textureSkillId: project?.textureSkillId ?? null,
      aspectRatio: project?.aspectRatio || 'RATIO_16_9',
      episodeCount: project?.episodeCount ?? 12,
      episodeDuration: project?.episodeDuration ?? null,
      story: project?.story || '',
    })
    setStyleOpen(true)
  }
  const styleMutation = useMutation({
    mutationFn: (value: StyleSelection) =>
      api(`/api/workshop/projects/${projectId}/style`, {
        method: 'PUT',
        body: JSON.stringify(value),
      }),
    onSuccess: () => {
      setStyleOpen(false)
      refresh()
    },
    onError: (err: any) => feedback.alert(err?.message || '保存画风失败'),
  })

  /* ---- 重命名 / 删除剧集 ---- */
  const [renameTarget, setRenameTarget] = useState<Episode | null>(null)
  const [renameDraft, setRenameDraft] = useState('')
  const renameMutation = useMutation({
    mutationFn: ({ id, name }: { id: number; name: string }) =>
      api(`/api/workshop/episodes/${id}`, { method: 'PUT', body: JSON.stringify({ name }) }),
    onSuccess: () => {
      setRenameTarget(null)
      refresh()
    },
    onError: (err: any) => feedback.alert(err?.message || '重命名失败'),
  })
  const deleteMutation = useMutation({
    mutationFn: (id: number) => api(`/api/workshop/episodes/${id}`, { method: 'DELETE' }),
    onSuccess: refresh,
    onError: (err: any) => feedback.alert(err?.message || '删除失败'),
  })

  /* ---- 剧集排序 ---- */
  const reorderMutation = useMutation({
    mutationFn: (episodeIds: number[]) =>
      api(`/api/workshop/projects/${projectId}/episodes/reorder`, {
        method: 'PUT',
        body: JSON.stringify({ episodeIds }),
      }),
    onSuccess: refresh,
    onError: (err: any) => feedback.alert(err?.message || '排序失败'),
  })
  const moveEpisode = (index: number, delta: number) => {
    const next = [...episodes]
    const target = index + delta
    if (target < 0 || target >= next.length) return
    ;[next[index], next[target]] = [next[target], next[index]]
    reorderMutation.mutate(next.map((e) => e.id))
  }

  /* ---- 批量生成分集（把已有剧本拆成多集） ---- */
  const [splitOpen, setSplitOpen] = useState(false)
  const [splitScriptId, setSplitScriptId] = useState<number | null>(null)
  const [splitCount, setSplitCount] = useState(4)
  const [splitRange, setSplitRange] = useState('2000-4000')
  const [splitSubmitting, setSplitSubmitting] = useState(false)

  const openSplit = () => {
    if (!data?.scripts?.length) {
      feedback.alert('还没有剧本，请先在「剧本管理」导入或生成剧本')
      return
    }
    // 优先用项目级剧本作为分集源
    const source = data.scripts.find((s) => s.scope !== 'EPISODE') || data.scripts[0]
    setSplitScriptId(source.id)
    setSplitCount(Math.max(2, episodes.length || 4))
    setSplitRange('2000-4000')
    setSplitOpen(true)
  }

  const submitSplit = async () => {
    if (!splitScriptId || splitSubmitting) return
    setSplitSubmitting(true)
    try {
      const script = await api<{ content?: string }>(`/api/workshop/scripts/${splitScriptId}`)
      if (!script?.content?.trim()) {
        feedback.alert('该剧本内容为空，无法分集')
        return
      }
      await api(`/api/workshop/projects/${projectId}/scripts/ai-scriptize`, {
        method: 'POST',
        body: JSON.stringify({
          prompt: '请把这份剧本完整拆分为分集剧本：保留原有剧情、人物与台词，不新增情节，按集给出标题。',
          fileContent: script.content,
          episodeCount: splitCount,
          syncEpisodes: true,
          wordCountRange: splitRange,
        }),
      })
      setSplitOpen(false)
      feedback.alert(`已开始把剧本拆分为 ${splitCount} 集，完成后剧集与分集剧本会自动出现（稍等片刻或刷新）。`)
      // 后台任务完成前轮询刷新，最多约 2 分钟
      let tries = 0
      const timer = setInterval(() => {
        tries += 1
        refresh()
        if (tries >= 20) clearInterval(timer)
      }, 6000)
    } catch (err: any) {
      feedback.alert(err?.message || '批量生成分集失败')
    } finally {
      setSplitSubmitting(false)
    }
  }

  /* ---- 从剧本提取主体（角色 / 场景 / 物品） ---- */
  const [extractOpen, setExtractOpen] = useState(false)
  const [extractScriptId, setExtractScriptId] = useState<number | null>(null)
  const [extractLoading, setExtractLoading] = useState(false)
  const [extractSaving, setExtractSaving] = useState(false)
  const [extractItems, setExtractItems] = useState<ExtractedSetting[]>([])

  const openExtract = () => {
    if (!data?.scripts?.length) {
      feedback.alert('还没有剧本，请先导入或生成剧本后再提取主体')
      return
    }
    setExtractScriptId(data.scripts[0].id)
    setExtractItems([])
    setExtractOpen(true)
  }

  const runExtract = async () => {
    if (!extractScriptId || extractLoading) return
    setExtractLoading(true)
    setExtractItems([])
    try {
      const res = await api<{ settings?: ExtractedSetting[] }>(
        `/api/workshop/scripts/${extractScriptId}/extract-settings`,
        { method: 'POST' },
      )
      const list = Array.isArray(res?.settings) ? res.settings : []
      if (!list.length) {
        feedback.alert('没有从剧本中识别到角色 / 场景 / 物品')
        return
      }
      setExtractItems(list)
    } catch (err: any) {
      feedback.alert(err?.message || '提取失败')
    } finally {
      setExtractLoading(false)
    }
  }

  const saveExtracted = async () => {
    if (!extractItems.length || extractSaving) return
    setExtractSaving(true)
    try {
      // 跳过主体库已有的同名条目，避免重复入库
      const existing = new Set(
        [...(data?.subjects.role || []), ...(data?.subjects.scene || []), ...(data?.subjects.prop || [])].map((s) =>
          s.name.trim(),
        ),
      )
      const fresh = extractItems.filter((it) => it.name && !existing.has(it.name.trim()))
      if (!fresh.length) {
        feedback.alert('提取到的条目都已在主体库中')
        setExtractOpen(false)
        return
      }
      await api(`/api/workshop/projects/${projectId}/settings/batch`, {
        method: 'POST',
        body: JSON.stringify({ settings: fresh }),
      })
      setExtractOpen(false)
      setExtractItems([])
      refresh()
    } catch (err: any) {
      feedback.alert(err?.message || '保存失败')
    } finally {
      setExtractSaving(false)
    }
  }

  /* ---- 主体新增 / 删除 ---- */
  const [subjectModal, setSubjectModal] = useState<{ category: SubjectItem['category']; label: string } | null>(null)
  const [subjectForm, setSubjectForm] = useState({ name: '', description: '' })
  const createSubject = useMutation({
    mutationFn: (payload: { category: SubjectItem['category']; name: string; description: string }) =>
      api(`/api/workshop/projects/${projectId}/settings`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      setSubjectModal(null)
      setSubjectForm({ name: '', description: '' })
      refresh()
    },
    onError: (err: any) => feedback.alert(err?.message || '新增失败'),
  })
  const deleteSubject = useMutation({
    mutationFn: (id: number) => api(`/api/workshop/projects/settings/${id}`, { method: 'DELETE' }),
    onSuccess: refresh,
    onError: (err: any) => feedback.alert(err?.message || '删除失败'),
  })

  /* ---- 主体编辑：名称 / 参考图 / 音色 ---- */
  const [subjectEdit, setSubjectEdit] = useState<SubjectItem | null>(null)
  const [subjectDraft, setSubjectDraft] = useState({
    name: '',
    /** 以下三项不在弹窗中展示，保存时原样带回，避免覆盖已有数据 */
    description: '',
    imagePrompt: '',
    fileRef: '',
    /** 全部参考图（含三视图产出的引用，保存时原样写回） */
    refImageRefs: [] as string[],
    /** 角色多音频素材 */
    audioRefs: [] as { name: string; fileRef: string }[],
  })
  const [subjectUploading, setSubjectUploading] = useState(false)
  const [refUploading, setRefUploading] = useState(false)
  const [audioUploading, setAudioUploading] = useState(false)
  const openSubjectEdit = (item: SubjectItem) => {
    const parsedRefs = (() => {
      try {
        const arr = JSON.parse(item.refImageRefs || '[]')
        return Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string') : []
      } catch {
        return []
      }
    })()
    const parsedAudios = (() => {
      try {
        const arr = JSON.parse(item.audioRefs || '[]')
        if (!Array.isArray(arr)) return []
        return arr
          .filter((x: any) => x && typeof x.fileRef === 'string')
          .map((x: any) => ({ name: String(x.name || '音频文件'), fileRef: String(x.fileRef) }))
      } catch {
        return []
      }
    })()
    setSubjectDraft({
      name: item.name,
      description: item.description || '',
      imagePrompt: item.imagePrompt || '',
      fileRef: item.fileRef || '',
      refImageRefs: parsedRefs,
      audioRefs: parsedAudios.length
        ? parsedAudios
        : item.referenceAudioRef
          ? [{ name: '参考音频', fileRef: item.referenceAudioRef }]
          : [],
    })
    setSubjectEdit(item)
  }
  const saveSubject = useMutation({
    mutationFn: ({ id, data }: { id: number; data: Record<string, string> }) =>
      api(`/api/workshop/projects/settings/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    onSuccess: () => {
      setSubjectEdit(null)
      refresh()
    },
    onError: (err: any) => feedback.alert(err?.message || '保存失败'),
  })
  const uploadSubjectImage = async (file: File) => {
    if (!subjectEdit) return
    setSubjectUploading(true)
    try {
      const asset = await uploadFile(
        `/api/workshop/projects/${projectId}/assets/upload?category=${subjectEdit.category}&name=${encodeURIComponent(subjectDraft.name || '参考图')}`,
        file,
      )
      setSubjectDraft((d) => ({ ...d, fileRef: asset.fileRef || '' }))
    } catch {
      feedback.alert('参考图上传失败，请重试')
    } finally {
      setSubjectUploading(false)
    }
  }

  const uploadSubjectAudio = async (files: FileList) => {
    if (!subjectEdit) return
    setAudioUploading(true)
    try {
      const added: { name: string; fileRef: string }[] = []
      for (const file of Array.from(files)) {
        const asset = await uploadFile(
          `/api/workshop/projects/${projectId}/assets/upload?category=${subjectEdit.category}&name=${encodeURIComponent((subjectDraft.name || '主体') + '-音频')}`,
          file,
        )
        if (asset?.fileRef) {
          added.push({ name: file.name.replace(/\.[^.]+$/, '') || '音频文件', fileRef: asset.fileRef })
        }
      }
      if (added.length) setSubjectDraft((d) => ({ ...d, audioRefs: [...d.audioRefs, ...added] }))
    } catch {
      feedback.error('音频上传失败，请重试')
    } finally {
      setAudioUploading(false)
    }
  }

  const uploadSubjectRef = async (file: File) => {
    if (!subjectEdit) return
    setRefUploading(true)
    try {
      const asset = await uploadFile(
        `/api/workshop/projects/${projectId}/assets/upload?category=${subjectEdit.category}&name=${encodeURIComponent((subjectDraft.name || '主体') + '-参考图')}`,
        file,
      )
      if (asset?.fileRef) setSubjectDraft((d) => ({ ...d, refImageRefs: [...d.refImageRefs, asset.fileRef] }))
    } catch {
      feedback.error('参考图上传失败，请重试')
    } finally {
      setRefUploading(false)
    }
  }

  /* ---- 主体编辑：参考图 / 音色 ---- */
  const editViews = parseViewRefs(subjectEdit?.threeViewRefs)
  /** 「其他参考」排除三视图产出的引用（历史数据） */
  const editThreeViewSet = new Set(Object.values(editViews).filter(Boolean) as string[])
  const editExtraRefs = subjectDraft.refImageRefs.filter((ref) => !editThreeViewSet.has(ref))

  /* ---- 剧本导入 / 查看 / 删除 ---- */
  const [scriptImportOpen, setScriptImportOpen] = useState(false)
  const [scriptImportText, setScriptImportText] = useState('')
  const [scriptImportName, setScriptImportName] = useState('')
  const [scriptImportEpisodeId, setScriptImportEpisodeId] = useState<number | ''>('')
  const [scriptParsing, setScriptParsing] = useState(false)
  /* 顶部创作台：仅剧本 / 主体 Tab 展示 */
  const [consoleIdea, setConsoleIdea] = useState('')
  const [consoleBusy, setConsoleBusy] = useState(false)
  /* 剧本创作台：技能（平台预置 + 自定义）+ 已挂载的参考内容（本地文件 / 项目剧本） */
  const [consoleSkillId, setConsoleSkillId] = useState<number | null>(null)
  const [skillEditor, setSkillEditor] = useState<{ skill: ScriptSkill | null } | null>(null)
  const { data: scriptSkillsData } = useQuery<ScriptSkill[]>({
    queryKey: ['script-skills'],
    queryFn: () => api<ScriptSkill[]>('/api/workshop/script-skills'),
    staleTime: 60_000,
  })
  const scriptSkills = scriptSkillsData && scriptSkillsData.length ? scriptSkillsData : DEFAULT_SCRIPT_SKILLS
  const activeSkill = scriptSkills.find((s) => s.id === consoleSkillId) || scriptSkills[0] || DEFAULT_SCRIPT_SKILLS[0]
  /** 剧本生成预估消耗：与后端 SCRIPTIZE 计价同源 */
  const { data: rateCard } = useQuery<{ scriptTokens?: number }>({
    queryKey: ['pricing-video-rates'],
    queryFn: () => api<{ scriptTokens?: number }>('/api/pricing/video-rates'),
    staleTime: 60_000,
  })
  const scriptEstimate = rateCard?.scriptTokens ?? 80
  const [consoleRefs, setConsoleRefs] = useState<ConsoleRef[]>([])
  const [refPickerOpen, setRefPickerOpen] = useState(false)
  const consoleFileRef = useRef<HTMLInputElement>(null)
  /** 续写 / 裂变都以已有剧情为基础：需有剧情大纲（简介或大纲数据） + 分集，或已有承载大纲与分集的项目剧本 */
  const hasProjectScript = (data?.scripts || []).some((s) => s.scope === 'PROJECT')
  const hasEpisodeMaterial = episodes.length > 0 || (data?.scripts || []).some((s) => s.scope === 'EPISODE')
  const hasOutlineText = !!project?.synopsis?.trim() || !!project?.outlineJson?.trim()
  const canExtend = hasProjectScript || (hasOutlineText && hasEpisodeMaterial)
  /** 大纲访谈：逐题确认 + 答案回填大纲 */
  const [interview, setInterview] = useState<Interview | null>(null)
  const [interviewStep, setInterviewStep] = useState(0)
  const [interviewAnswers, setInterviewAnswers] = useState<Record<string, string>>({})
  const [customAnswer, setCustomAnswer] = useState('')
  const [confirmStage, setConfirmStage] = useState(false)
  const [outlineEpisodeCount, setOutlineEpisodeCount] = useState(3)
  /** 是否同时生成分集：已有剧集时默认只更新大纲 */
  const [alsoEpisodes, setAlsoEpisodes] = useState(false)
  /** 当前场景允许询问的生成项（由后端路由返回） */
  const [interviewOptions, setInterviewOptions] = useState<{
    askEpisodes: boolean
    askSubjects: boolean
    askStartPoint: boolean
  }>({ askEpisodes: true, askSubjects: true, askStartPoint: true })
  const [interviewScenario, setInterviewScenario] = useState('')

  const addConsoleRef = (ref: Omit<ConsoleRef, 'key'>) => {
    setConsoleRefs((prev) => {
      // 同一来源同名内容不重复挂载
      if (prev.some((r) => r.source === ref.source && r.name === ref.name)) return prev
      return [...prev, { ...ref, key: `${ref.source}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}` }]
    })
  }
  const removeConsoleRef = (key: string) =>
    setConsoleRefs((prev) => prev.filter((r) => r.key !== key))

  const handleConsoleRefUpload = async (file?: File | null) => {
    if (!file) return
    const isDocx = /\.docx$/i.test(file.name)
    if (/\.doc$/i.test(file.name)) {
      feedback.alert('暂不支持旧版 .doc，请另存为 .docx 或 .txt 后再上传')
      return
    }
    const isText =
      file.type.startsWith('text/') || /\.(txt|md|markdown|json|csv|log|rtf)$/i.test(file.name)
    if (!isText && !isDocx) {
      feedback.alert('请上传 txt / md / docx 等文本文件')
      return
    }
    try {
      let raw = ''
      if (isDocx) {
        // mammoth 的 ESM 默认导出在不同打包环境下可能挂在 default 上，做兼容取值
        // @ts-ignore mammoth 未内置类型声明，按需加载
        const mod: any = await import('mammoth')
        const mammoth = mod?.default ?? mod
        const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() })
        raw = (result?.value || '').trim()
      } else {
        raw = (await file.text()).replace(/^\uFEFF/, '').trim()
      }
      if (!raw) {
        feedback.alert('文件内容为空或无法解析出文本')
        return
      }
      const limited = raw.slice(0, 12000)
      addConsoleRef({ name: file.name, content: limited, source: 'file' })
      setRefPickerOpen(false)
      if (raw.length > 12000) feedback.alert('参考文本较长，已截取前 12000 字参与生成')
    } catch (err: any) {
      console.error('读取参考文件失败:', err)
      feedback.alert(`读取文件失败：${err?.message || err || '请确认文件未损坏后重试'}`)
    }
  }

  /** 从项目已有剧本中添加一份作为参考 */
  const addConsoleRefFromScript = async (s: ScriptSummary) => {
    try {
      const script = await api<{ content?: string }>(`/api/workshop/scripts/${s.id}`)
      const content = (script.content || '').trim()
      if (!content) {
        feedback.alert('该剧本内容为空')
        return
      }
      const name = (s.preview || '').split('\n')[0].slice(0, 16) || `剧本 #${s.id}`
      addConsoleRef({ name, content, source: 'script' })
      setRefPickerOpen(false)
    } catch (err: any) {
      feedback.alert(err?.message || '读取剧本失败')
    }
  }

  /** 点击「+」：不依赖已有剧情的技能直接选本地文件；依赖剧情的技能可选本地文件或项目剧本 */
  const openConsoleRefPicker = () => {
    if (!activeSkill?.requiresBasis) consoleFileRef.current?.click()
    else setRefPickerOpen(true)
  }
  /* 主体生成工作台 */
  const [subjectStudio, setSubjectStudio] = useState<{
    mode: 'create' | 'complete' | 'batch'
    subjects?: SubjectItem[]
    category?: 'ROLE' | 'SCENE' | 'PROP'
  } | null>(null)
  const [scriptView, setScriptView] = useState<{ id: number; content: string } | null>(null)
  /** 剧本管理下的两个子页：剧情大纲 / 分集剧本 */
  const [scriptSub, setScriptSub] = useState<'outline' | 'episodes'>('outline')

  const openScriptImport = () => {
    if (episodes.length === 0) {
      feedback.alert('还没有剧集，请先在「剧集管理」新建一集，再导入分集剧本')
      return
    }
    setScriptImportText('')
    setScriptImportName('')
    setScriptImportEpisodeId(episodes[0].id)
    setScriptImportOpen(true)
  }
  const importScript = useMutation({
    mutationFn: (payload: { content: string; scope: 'PROJECT' | 'EPISODE'; episodeId: number | null }) =>
      api(`/api/workshop/projects/${projectId}/scripts/manual`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      setScriptImportOpen(false)
      refresh()
    },
    onError: (err: any) => feedback.alert(err?.message || '导入失败'),
  })
  const deleteScript = useMutation({
    mutationFn: (id: number) => api(`/api/workshop/scripts/${id}`, { method: 'DELETE' }),
    onSuccess: refresh,
    onError: (err: any) => feedback.alert(err?.message || '删除失败'),
  })
  const openScriptView = async (id: number) => {
    try {
      const script = await api<{ content?: string }>(`/api/workshop/scripts/${id}`)
      setScriptView({ id, content: script.content || '' })
    } catch (err: any) {
      feedback.alert(err?.message || '读取剧本失败')
    }
  }
  const parseScriptFile = async (file: File) => {
    setScriptParsing(true)
    try {
      let text = ''
      if (file.name.toLowerCase().endsWith('.docx')) {
        // mammoth 的 ESM 默认导出在不同打包环境下可能挂在 default 上，做兼容取值
        // @ts-ignore mammoth 未内置类型声明，按需加载避免拖大首屏包体
        const mod: any = await import('mammoth')
        const mammoth = mod?.default ?? mod
        const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() })
        text = result?.value || ''
      } else {
        text = (await file.text()).replace(/^\uFEFF/, '')
      }
      if (!text.trim()) {
        feedback.alert('没有从文件中解析出文字，请检查文件内容')
        return
      }
      setScriptImportText(text)
      setScriptImportName(file.name)
    } catch (err: any) {
      console.error('解析剧本文件失败:', err)
      feedback.alert(`文件解析失败：${err?.message || '请使用 txt / md / docx 格式'}`)
    } finally {
      setScriptParsing(false)
    }
  }

  /** 关闭/重置访谈 */
  const closeInterview = () => {
    setInterview(null)
    setInterviewStep(0)
    setInterviewAnswers({})
    setCustomAnswer('')
    setConfirmStage(false)
  }

  /* 顶部创作台第一步：按技能策略生成访谈（FULL 完整访谈 / BRIEF 只问 1 题 / NONE 直接生成） */
  const startConsoleQuestions = async () => {
    if (consoleBusy) return
    const skill = activeSkill
    if (!skill) return
    if (skill.requiresBasis && !canExtend) {
      feedback.alert(`技能「${skill.name}」需要项目已有剧情大纲或分集剧本，请先用「创作」生成大纲与分集`)
      return
    }
    if (skill.interviewMode === 'NONE') {
      if (skill.autoPersist && skill.outputMode === 'OUTLINE_EPISODES') {
        await runOutlineGenerate(undefined, skill, 3, 'NONE', false, true)
      } else {
        await generateScriptFromConsole(undefined, skill, true)
      }
      return
    }
    setConsoleBusy(true)
    try {
      const res = await api<{
        intro?: string
        questions?: InterviewQuestion[]
        question?: string
        directions?: ConsoleDirection[]
        scenario?: string
        options?: { askEpisodes?: boolean; askSubjects?: boolean; askStartPoint?: boolean }
      }>(`/api/workshop/projects/${projectId}/scripts/draft-questions`, {
        method: 'POST',
        body: JSON.stringify({
          idea: consoleIdea.trim(),
          mode: skill.code || 'create',
          skillId: skill.id > 0 ? skill.id : undefined,
          referenceText: consoleRefs.map((r) => r.content).join('\n\n---\n\n'),
        }),
      })
      let questions = Array.isArray(res?.questions) ? res.questions : []
      // 兼容旧返回：把方向卡当作第一题
      if (!questions.length && Array.isArray(res?.directions) && res.directions.length) {
        questions = [
          {
            key: 'direction',
            field: '剧情方向',
            question: res?.question || '这次更想突出哪种剧情走向？',
            hint: '决定整体走向',
            optional: false,
            options: res.directions.map((d) => ({
              title: d.title,
              tagline: d.tagline,
              detail: d.summary,
            })),
          },
        ]
      }
      if (!questions.length) {
        feedback.alert('AI 未返回可确认的问题，请重试')
        return
      }
      setInterview({ intro: res?.intro || '先确认几个关键点，再生成大纲与前几集。', questions })
      setInterviewStep(0)
      setInterviewAnswers({})
      setCustomAnswer('')
      setConfirmStage(false)
      const opts = {
        askEpisodes: res?.options?.askEpisodes ?? true,
        askSubjects: res?.options?.askSubjects ?? true,
        askStartPoint: res?.options?.askStartPoint ?? true,
      }
      setInterviewOptions(opts)
      setInterviewScenario(res?.scenario || '')
      setAlsoEpisodes(opts.askEpisodes && episodes.length === 0)
    } catch (err: any) {
      feedback.alert(err?.message || '需求细化失败，请重试')
    } finally {
      setConsoleBusy(false)
    }
  }

  /** 记录一题答案并进入下一题；轻量访谈技能只问第一题后直接生成 */
  const answerInterview = (q: InterviewQuestion, answer: string, skip = false) => {
    const value = skip ? '' : answer.trim()
    if (!value && !q.optional) return
    const next = { ...interviewAnswers, [q.key]: value }
    setInterviewAnswers(next)
    setCustomAnswer('')
    const skill = activeSkill
    if (skill.interviewMode !== 'FULL') {
      if (skill.autoPersist && skill.outputMode === 'OUTLINE_EPISODES') {
        void runOutlineGenerate(next, skill, 3, 'NONE', false)
      } else {
        void generateScriptFromConsole(next, skill)
      }
      return
    }
    const total = interview?.questions.length ?? 0
    if (interviewStep + 1 < total) setInterviewStep(interviewStep + 1)
    else setConfirmStage(true)
  }

  /** 把访谈答案拼成给模型的补充要求 */
  const answersToText = (answers: Record<string, string>) => {
    if (!interview) return ''
    return interview.questions
      .filter((q) => (answers[q.key] || '').trim())
      .map((q) => `${q.field}：${answers[q.key]}`)
      .join('\n')
  }

  /* 顶部创作台：按技能模板生成剧本草稿，进入导入确认，不直接写库 */
  const generateScriptFromConsole = async (
    answers?: Record<string, string>,
    skillOverride?: ScriptSkill,
    force = false
  ) => {
    if (consoleBusy && !force) return
    const skill = skillOverride || activeSkill
    if (!skill) return
    if (skill.requiresBasis && !canExtend) {
      feedback.alert(`技能「${skill.name}」需要项目已有剧情大纲或分集剧本，请先用「创作」生成大纲与分集`)
      return
    }
    setConsoleBusy(true)
    try {
      const extra = answers ? answersToText(answers) : ''
      const idea = extra ? `${consoleIdea.trim()}\n\n【访谈确认】\n${extra}`.trim() : consoleIdea.trim()
      const res = await api<{ content?: string }>(
        `/api/workshop/projects/${projectId}/scripts/generate-draft`,
        {
          method: 'POST',
          body: JSON.stringify({
            idea,
            mode: skill.code || 'create',
            skillId: skill.id > 0 ? skill.id : undefined,
            // 多份参考内容按分隔符合并后提交
            referenceText: consoleRefs.map((r) => r.content).join('\n\n---\n\n'),
          }),
        }
      )
      const content = (res?.content || '').trim()
      if (!content) {
        feedback.alert('AI 未返回内容，请重试')
        return
      }
      closeInterview()
      setScriptImportText(content)
      setScriptImportName('')
      setScriptImportEpisodeId(episodes[0]?.id ?? '')
      setScriptImportOpen(true)
      setTab('script')
    } catch (err: any) {
      feedback.alert(err?.message || '生成失败，请重试')
    } finally {
      setConsoleBusy(false)
    }
  }

  /* 访谈结束：按技能产出「剧情大纲 + 分集剧本」并直接落库 */
  const runOutlineGenerate = async (
    answersMap: Record<string, string> | undefined,
    skill: ScriptSkill,
    episodeCount: number,
    subjectScope: 'NONE' | 'ALL' | 'CORE',
    appendEpisodes: boolean,
    force = false
  ) => {
    if (consoleBusy && !force) return
    setConsoleBusy(true)
    try {
      const answers = interview
        ? interview.questions
            .filter((q) => ((answersMap?.[q.key] || '') as string).trim())
            .map((q) => ({ field: q.field, question: q.question, answer: answersMap?.[q.key] || '' }))
        : []
      await api(`/api/workshop/projects/${projectId}/outline/generate`, {
        method: 'POST',
        body: JSON.stringify({
          idea: consoleIdea.trim(),
          direction: answersMap?.['direction'] || '',
          answers,
          subjectScope,
          appendEpisodes,
          episodeCount,
          skillId: skill.id > 0 ? skill.id : undefined,
        }),
      })
      closeInterview()
      refresh()
      setScriptSub('outline')
      setTab('script')
    } catch (err: any) {
      feedback.alert(err?.message || '生成大纲失败，请重试')
    } finally {
      setConsoleBusy(false)
    }
  }

  /* 创作 Agent：按访谈答案生成剧情大纲 + 前 N 集分集剧本（自动落库） */
  const generateOutlineAndEpisodes = async () => {
    if (consoleBusy || !interview) return
    // 仅分集产出的技能：走草稿导入
    if (activeSkill.outputMode === 'EPISODES') {
      await generateScriptFromConsole(interviewAnswers, activeSkill, true)
      return
    }
    const scopeAnswer = interviewAnswers['subjectScope'] || ''
    const subjectScope = !interviewOptions.askSubjects
      ? 'NONE'
      : scopeAnswer.startsWith('全域')
        ? 'ALL'
        : scopeAnswer.startsWith('核心')
          ? 'CORE'
          : 'NONE'
    await runOutlineGenerate(
      interviewAnswers,
      activeSkill,
      alsoEpisodes ? outlineEpisodeCount : 0,
      subjectScope as 'NONE' | 'ALL' | 'CORE',
      interviewScenario === 'EXPAND_EPISODES'
    )
  }

  const continueEpisodeId = useMemo(() => {
    if (project?.lastEpisodeId && episodes.some((e) => e.id === project.lastEpisodeId)) {
      return project.lastEpisodeId
    }
    return episodes[0]?.id
  }, [project?.lastEpisodeId, episodes])

  if (isLoading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', padding: '120px 0', color: 'var(--text-secondary)', fontSize: 14 }}>
        加载项目…
      </div>
    )
  }
  if (error || !data || !project) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16, padding: '120px 0' }}>
        <div style={{ color: 'var(--text-secondary)', fontSize: 14 }}>项目加载失败或不存在</div>
        <button className="btn btn-secondary" onClick={() => navigate('/workshop')}>
          返回项目列表
        </button>
      </div>
    )
  }

  return (
    <div className="ph-page" style={{ paddingBottom: 56 }}>
      {/* 顶部区域的色彩只保留在卡片内部，页面底色保持纯净 */}

      <button className="ph-back" onClick={() => navigate('/workshop')} title="返回项目列表" aria-label="返回项目列表">
        <ArrowLeft size={18} />
      </button>

      {/* 右侧悬浮：任意 Tab 都可一键继续创作（打开最近编辑的剧集） */}
      <button
        className="ph-continue-fab"
        disabled={!continueEpisodeId}
        onClick={() => continueEpisodeId && navigate(`/workshop/${projectId}/episodes/${continueEpisodeId}`)}
        title={continueEpisodeId ? '继续创作：打开最近编辑的剧集' : '还没有剧集，请先到剧集管理新建一集'}
        aria-label="继续创作"
      >
        <Play size={19} fill="currentColor" />
      </button>

      {/* ===== 顶部：剧集 Tab 保留项目信息；剧本 / 主体 Tab 换成创作台 ===== */}
      {tab === 'episode' && (
      <section className="ph-hero">
        <div className="ph-hero-cover">
          {project.coverImage ? (
            isVideoRef(project.coverImage) ? (
              <video
                src={(assetUrl(project.coverImage) || '') + '#t=0.3'}
                muted
                playsInline
                preload="metadata"
                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
              />
            ) : (
              <img src={assetUrl(project.coverImage)} alt={project.name} />
            )
          ) : (
            <Clapperboard size={34} />
          )}
        </div>

        <div className="ph-hero-main">
          <div className="ph-hero-tags">
            <span className={(project.status && PROJECT_STATUS_META[project.status]?.cls) || 'tag tag-neutral'}>
              {(project.status && PROJECT_STATUS_META[project.status]?.label) || '进行中'}
            </span>
            <button
              className="tag tag-neutral ph-tag-edit"
              onClick={openStylePicker}
              title="点击设置画风与画面比例"
            >
              <Palette size={12} />
              {project.styleKey ? STYLE_KEY_LABEL[project.styleKey] || project.styleKey : '自动适配'}
              <Pencil size={10} className="ph-tag-edit-icon" />
            </button>
            <button
              className="tag tag-neutral ph-tag-edit"
              onClick={openStylePicker}
              title="点击修改画面比例（项目默认）"
            >
              {RATIO_LABEL[project.aspectRatio || 'RATIO_16_9']}
              <Pencil size={10} className="ph-tag-edit-icon" />
            </button>
            <span className="tag tag-neutral">{SHOWTYPE_LABEL[project.showType || 'ANIMATION']}</span>
            <span className="ph-hero-divider" />
            <span className="ph-hero-meta-inline">创建于 {formatTime(project.createdAt)}</span>
          </div>

          <h1 className="ph-hero-title">{project.name}</h1>

          <p className="ph-hero-synopsis">
            {project.synopsis?.trim() ||
              '暂无剧情简介。写下本剧的故事背景与主线，团队就能在同一页对齐创作方向。'}
          </p>

          <div className="ph-hero-meta">最近更新 {formatTime(project.updatedAt)}</div>
        </div>

        <div className="ph-hero-actions">
          <button
            className="btn btn-secondary ph-hero-btn"
            onClick={openSynopsisEditor}
          >
            <Pencil size={15} />
            编辑简介
          </button>
        </div>
      </section>
      )}

      {/* ===== 剧本 / 主体 Tab：横向创作台 ===== */}
      {tab !== 'episode' && (
        <>
          {tab === 'script' ? (
            <div className="ph-console-hero">
              <h2 className="ph-console-hero-title">
                嗨！来一起写明天的<span className="ph-console-hero-em">爆款</span>吧
              </h2>
            </div>
          ) : (
            <div className="ph-console-hero">
              <h2 className="ph-console-hero-title">
                绘制你的<span className="ph-console-hero-em">剧中世界</span>
              </h2>
            </div>
          )}

          <section className={`ph-console${tab === 'script' ? ' is-script' : ''}`}>
            {tab === 'script' ? (
              <>
                <div className="ph-console-tabs" role="tablist" aria-label="剧本创作技能" data-tour="script-agent">
                  {scriptSkills.map((m) => {
                    // 需要项目已有剧情的技能：没有大纲 / 分集时不可用
                    const unavailable = !!m.requiresBasis && !canExtend
                    const isActive = activeSkill.id === m.id
                    return (
                      <span key={m.id} className={`ph-console-tab-wrap${isActive ? ' active' : ''}`}>
                        <button
                          type="button"
                          role="tab"
                          aria-selected={isActive}
                          className={isActive ? 'active' : ''}
                          disabled={unavailable}
                          title={
                            unavailable
                              ? '需先有剧情大纲与分集剧本，请先用「创作」生成'
                              : m.description || m.name
                          }
                          style={unavailable ? { opacity: 0.45, cursor: 'not-allowed' } : undefined}
                          onClick={() => {
                            if (unavailable) return
                            setConsoleSkillId(m.id)
                            closeInterview()
                          }}
                        >
                          {skillIcon(m)}
                          {m.name}
                          {isActive && (
                            <motion.span
                              layoutId="ph-console-tab-underline"
                              className="ph-console-tab-underline"
                              transition={{ type: 'spring', stiffness: 480, damping: 38, mass: 0.7 }}
                            />
                          )}
                        </button>
                        {!m.isSystem && (
                          <button
                            type="button"
                            className="ph-console-tab-edit"
                            title={`编辑技能「${m.name}」`}
                            aria-label="编辑技能"
                            onClick={() => setSkillEditor({ skill: m })}
                          >
                            <Pencil size={9} />
                          </button>
                        )}
                      </span>
                    )
                  })}
                  <button
                    type="button"
                    className="ph-console-tab-add"
                    title="新建自定义剧本创作技能"
                    aria-label="新建自定义剧本创作技能"
                    onClick={() => setSkillEditor({ skill: null })}
                  >
                    <Plus size={14} />
                  </button>
                </div>

                {interview ? (
                  <div className="ph-console-questions">
                    <div className="ph-console-q-head">
                      <Sparkles size={15} />
                      <span>
                        {confirmStage
                          ? activeSkill.outputMode === 'EPISODES'
                            ? '确认访谈结果，生成剧本草稿'
                            : '确认访谈结果，选择首批要生成的分集数量'
                          : `第 ${interviewStep + 1}/${interview.questions.length} 问 · ${interview.questions[interviewStep]?.field || ''}`}
                      </span>
                      <button
                        type="button"
                        className="ph-console-q-back"
                        onClick={closeInterview}
                        disabled={consoleBusy}
                      >
                        重新描述
                      </button>
                    </div>

                    {confirmStage ? (
                      <div className="ph-console-confirm">
                        <div className="ph-console-answers">
                          {interview.questions.map((q) => (
                            <div className="ph-console-answer-row" key={q.key}>
                              <span className="ph-console-answer-field">{q.field}</span>
                              <span className="ph-console-answer-value">{interviewAnswers[q.key] || '（跳过）'}</span>
                            </div>
                          ))}
                        </div>
                        {interviewOptions.askEpisodes && activeSkill.outputMode !== 'EPISODES' && (
                          <>
                            <label className="ph-console-toggle">
                              <input
                                type="checkbox"
                                checked={alsoEpisodes}
                                onChange={(e) => setAlsoEpisodes(e.target.checked)}
                                disabled={consoleBusy}
                              />
                              同时生成分集剧本（第一集从你选择的「故事起点」开始）
                            </label>
                            {alsoEpisodes && (
                              <div className="ph-console-count">
                                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>首批分集</span>
                                {[1, 2, 3, 4, 5].map((n) => (
                                  <button
                                    key={n}
                                    type="button"
                                    className={`ph-console-count-btn${outlineEpisodeCount === n ? ' active' : ''}`}
                                    onClick={() => setOutlineEpisodeCount(n)}
                                    disabled={consoleBusy}
                                  >
                                    {n} 集
                                  </button>
                                ))}
                              </div>
                            )}
                          </>
                        )}
                        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            disabled={consoleBusy}
                            onClick={() => {
                              setConfirmStage(false)
                              setInterviewStep(Math.max(0, interview.questions.length - 1))
                            }}
                          >
                            返回修改
                          </button>
                          <button
                            type="button"
                            className="btn btn-primary"
                            data-tour="outline-generate"
                            disabled={consoleBusy}
                            onClick={generateOutlineAndEpisodes}
                          >
                            {consoleBusy ? <Loader2 size={14} className="ph-spin" /> : <Sparkles size={14} />}
                            {consoleBusy
                              ? '生成中…'
                              : activeSkill.outputMode === 'EPISODES'
                                ? `生成剧本草稿`
                                : alsoEpisodes
                                  ? `生成大纲与前 ${outlineEpisodeCount} 集`
                                  : '更新剧情大纲'}
                          </button>
                        </div>
                      </div>
                    ) : (
                      (() => {
                        const q = interview.questions[interviewStep]
                        if (!q) return null
                        return (
                          <>
                            <div className="ph-console-q-intro">{interview.intro}</div>
                            <div className="ph-console-q-question">{q.question}</div>
                            {q.hint && <div className="ph-console-q-hint">对应大纲：{q.hint}</div>}
                            <div className="ph-console-q-grid">
                              {q.options.map((o, i) => (
                                <button
                                  key={`${o.title}-${i}`}
                                  type="button"
                                  className="ph-console-qcard"
                                  disabled={consoleBusy}
                                  onClick={() =>
                                    answerInterview(q, `${o.title}${o.tagline ? `｜${o.tagline}` : ''}\n${o.detail}`)
                                  }
                                >
                                  <span className="ph-console-qcard-index">选项 {i + 1}</span>
                                  <span className="ph-console-qcard-title">{o.title || '未命名选项'}</span>
                                  {o.tagline && <span className="ph-console-qcard-tagline">{o.tagline}</span>}
                                  <span className="ph-console-qcard-summary">{o.detail}</span>
                                </button>
                              ))}
                            </div>
                            <div className="ph-console-custom">
                              <input
                                value={customAnswer}
                                onChange={(e) => setCustomAnswer(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' && customAnswer.trim()) answerInterview(q, customAnswer)
                                }}
                                placeholder="或自己写一个答案，回车确认"
                                disabled={consoleBusy}
                              />
                              <button
                                type="button"
                                disabled={consoleBusy || !customAnswer.trim()}
                                onClick={() => answerInterview(q, customAnswer)}
                              >
                                使用
                              </button>
                            </div>
                            <div className="ph-console-step-nav">
                              <button
                                type="button"
                                disabled={consoleBusy || interviewStep === 0}
                                onClick={() => setInterviewStep((s) => Math.max(0, s - 1))}
                              >
                                上一题
                              </button>
                              {q.optional && (
                                <button type="button" disabled={consoleBusy} onClick={() => answerInterview(q, '', true)}>
                                  跳过这题
                                </button>
                              )}
                            </div>
                            {consoleBusy && (
                              <div className="ph-console-q-loading">
                                <Loader2 size={14} className="ph-spin" />
                                {`正在执行「${activeSkill.name}」…`}
                              </div>
                            )}
                          </>
                        )
                      })()
                    )}
                  </div>
                ) : (
                  <>
                    <textarea
                      className="ph-console-input"
                      rows={5}
                      value={consoleIdea}
                      onChange={(e) => setConsoleIdea(e.target.value)}
                      aria-label={activeSkill.name}
                      placeholder={activeSkill.placeholder || '说说你想写的故事…'}
                    />

                    <div className="ph-console-bar">
                      <div className="ph-console-tags">
                        <button
                          type="button"
                          className="ph-console-add"
                          onClick={openConsoleRefPicker}
                          title={
                            activeSkill.requiresBasis
                              ? '添加参考：本地文件或项目剧本'
                              : '上传参考文本（txt / md / docx）'
                          }
                          aria-label="添加参考内容"
                        >
                          <Plus size={15} />
                        </button>
                        <input
                          ref={consoleFileRef}
                          type="file"
                          accept=".txt,.md,.markdown,.json,.csv,.log,.rtf,.docx"
                          style={{ display: 'none' }}
                          onChange={(e) => {
                            handleConsoleRefUpload(e.target.files?.[0])
                            e.target.value = ''
                          }}
                        />
                        {consoleRefs.map((ref) => (
                          <span key={ref.key} className="tag tag-info ph-console-ref" title={ref.name}>
                            {ref.source === 'script' ? <FileText size={12} /> : <Upload size={12} />}
                            {ref.name}
                            <button
                              type="button"
                              className="ph-console-ref-x"
                              aria-label="移除参考内容"
                              onClick={() => removeConsoleRef(ref.key)}
                            >
                              <X size={11} />
                            </button>
                          </span>
                        ))}
                      </div>
                      <button
                        type="button"
                        className="ph-console-send-credit"
                        disabled={consoleBusy}
                        onClick={startConsoleQuestions}
                        title={`${activeSkill.sendLabel || activeSkill.name} · 预计消耗 ${scriptEstimate} 积分`}
                        aria-label={activeSkill.sendLabel || activeSkill.name}
                      >
                        {consoleBusy ? (
                          <Loader2 size={18} className="ph-spin" />
                        ) : (
                          <>
                            <Zap size={12} />
                            <span className="ph-console-send-credit-num">{scriptEstimate}</span>
                            <span className="ph-console-send-credit-sep" />
                            <ArrowUp size={17} strokeWidth={2.4} />
                          </>
                        )}
                      </button>
                    </div>
                  </>
                )}
              </>
            ) : (
              <SubjectAgentPanel
                projectId={projectId}
                aspectRatio={project?.aspectRatio}
                styleKey={project?.styleKey}
                styleSkillId={project?.styleSkillId}
                styleName={project?.styleKey ? STYLE_KEY_LABEL[project.styleKey] || project.styleKey : undefined}
                subjects={data.subjects}
                voiceProfiles={voiceProfiles}
                onChanged={() => {
                  refresh()
                  queryClient.invalidateQueries({ queryKey: ['project-voice-profiles', projectId] })
                }}
              />
            )}
          </section>
        </>
      )}

      {/* ===== 续写 / 裂变：添加参考内容（本地文件或项目剧本） ===== */}
      {refPickerOpen && (
        <Modal title="添加参考内容" onClose={() => setRefPickerOpen(false)} width={560}>
          <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginBottom: 12 }}>
            可上传本地文件，或选择一篇项目剧本作为「{activeSkill.name}」的参考。
          </div>
          <button
            className="btn btn-secondary"
            style={{ width: '100%', height: 40, borderRadius: 12, gap: 8, marginBottom: 16 }}
            onClick={() => consoleFileRef.current?.click()}
          >
            <Upload size={15} />
            上传本地文件（txt / md / docx）
          </button>

          <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 8 }}>
            从项目剧本选择
          </div>
          {data.scripts.length === 0 ? (
            <div style={{ padding: '24px 0', textAlign: 'center', fontSize: 13, color: 'var(--text-muted)' }}>
              还没有可选择的项目剧本，先上传或生成一份吧。
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 320, overflow: 'auto' }}>
              {data.scripts.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => addConsoleRefFromScript(s)}
                  style={{
                    textAlign: 'left',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '10px 12px',
                    borderRadius: 12,
                    border: '1px solid var(--border-subtle)',
                    background: 'var(--bg-card)',
                    cursor: 'pointer',
                  }}
                >
                  <FileText size={16} style={{ flexShrink: 0, color: 'var(--accent)' }} />
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 13, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {s.preview || '（空剧本）'}
                    </span>
                    <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                      {s.scope === 'EPISODE' ? '分集剧本' : '项目剧本'} · {fmtPoints(s.wordCount)} 字
                    </span>
                  </span>
                  <Plus size={15} style={{ flexShrink: 0, color: 'var(--text-muted)' }} />
                </button>
              ))}
            </div>
          )}
        </Modal>
      )}

      {/* 画风设定（项目默认技能 / 画面比例） */}
      <StylePickerModal
        open={styleOpen}
        value={styleValue}
        showRatio
        submitting={styleMutation.isPending}
        onCancel={() => setStyleOpen(false)}
        onConfirm={(v) => styleMutation.mutate(v)}
      />

      {/* ===== 统计（仅剧集管理展示） ===== */}
      {tab === 'episode' && (
        <div className="ph-stats">
          <StatCard label="剧集" value={stats?.episodeCount ?? 0} unit="集" />
          <StatCard label="分镜" value={stats?.shotCount ?? 0} unit="个" />
          <StatCard label="已定稿" value={stats?.finalCount ?? 0} unit="个" />
          <StatCard label="主体" value={stats?.subjectCount ?? 0} unit="个" />
          <StatCard label="累计消耗" value={fmtPoints(stats?.pointsUsed)} unit="积分" accent />
        </div>
      )}

      {/* ===== Tab ===== */}
      <div className="ph-tabs">
        {(
          [
            { key: 'episode' as const, label: '剧集管理', icon: <Film size={16} />, count: stats?.episodeCount },
            { key: 'script' as const, label: '剧本管理', icon: <FileText size={16} />, count: stats?.scriptCount },
            { key: 'subject' as const, label: '主体管理', icon: <Users size={16} />, count: stats?.subjectCount },
          ]
        ).map((t) => {
          const active = tab === t.key
          return (
            <button key={t.key} onClick={() => setTab(t.key)} className={`ph-tab${active ? ' active' : ''}`}>
              {t.icon}
              {t.label}
              <span className="ph-tab-count">{t.count ?? 0}</span>
            </button>
          )
        })}
      </div>

      {/* ===== 内容 ===== */}
      <div style={{ marginTop: 24 }}>
        {tab === 'episode' && (
          <EpisodeTab
            episodes={episodes}
            onBatchGenerate={openSplit}
            onOpen={(id) => navigate(`/workshop/${projectId}/episodes/${id}`)}
            onCreate={() => {
              setNewName(`第 ${episodes.length + 1} 集`)
              setCreateOpen(true)
            }}
            onRename={(ep) => {
              setRenameTarget(ep)
              setRenameDraft(ep.name)
            }}
            onDelete={async (ep) => {
              const ok = await feedback.confirm({
                title: '删除剧集',
                message: `确认删除剧集「${ep.name}」？该集分镜与画布内容将一并删除，不可恢复。`,
                danger: true,
                confirmText: '删除',
              })
              if (ok) deleteMutation.mutate(ep.id)
            }}
            onMove={moveEpisode}
          />
        )}

        {tab === 'script' && (
          <div>
            {/* 剧本管理：剧情大纲 / 分集剧本 */}
            <div
              style={{
                display: 'inline-flex',
                gap: 3,
                padding: 3,
                borderRadius: 9999,
                background: 'var(--bg-hover)',
                marginBottom: 18,
              }}
            >
              {([
                { key: 'outline', label: '剧情大纲' },
                { key: 'episodes', label: '分集剧本' },
              ] as const).map((t) => {
                const active = scriptSub === t.key
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setScriptSub(t.key)}
                    style={{
                      border: 'none',
                      cursor: 'pointer',
                      height: 32,
                      padding: '0 18px',
                      borderRadius: 9999,
                      fontSize: 12.5,
                      fontWeight: 650,
                      background: active ? 'var(--bg-card)' : 'transparent',
                      color: active ? 'var(--text-primary)' : 'var(--text-muted)',
                      boxShadow: active ? '0 2px 8px rgba(0,0,0,0.12)' : 'none',
                      transition: 'background 160ms ease, color 160ms ease',
                    }}
                  >
                    {t.label}
                  </button>
                )
              })}
            </div>

            {scriptSub === 'outline' ? (
              <OutlineTab
                project={project}
                episodes={episodes}
                roles={data.subjects.role}
                onToast={(msg) => feedback.alert(msg)}
                onOpenSubject={() => setTab('subject')}
              />
            ) : (
              <ScriptReadingTab
                scripts={data.scripts}
                episodes={episodes}
                onImport={openScriptImport}
                onOpenEpisode={(id) => navigate(`/workshop/${projectId}/episodes/${id}`)}
                onDelete={async (s) => {
                  const ok = await feedback.confirm({
                    title: '删除剧本',
                    message: `确认删除这份剧本（${fmtPoints(s.wordCount)} 字）？删除后不可恢复。`,
                    danger: true,
                    confirmText: '删除',
                  })
                  if (ok) deleteScript.mutate(s.id)
                }}
                onUpdated={refresh}
              />
            )}
          </div>
        )}

        {tab === 'subject' && (
          <SubjectTab
            subjects={data.subjects}
            voiceProfiles={voiceProfiles}
            onExtract={openExtract}
            onCreate={() => {
              setSubjectForm({ name: '', description: '' })
              setSubjectModal({ category: 'ROLE', label: '角色' })
            }}
            onCompleteSubject={(item) => setSubjectStudio({ mode: 'complete', subjects: [item] })}
            onBatchGenerate={(items) => setSubjectStudio({ mode: 'batch', subjects: items })}
            onEdit={(item) => openSubjectEdit(item)}
            onDelete={async (item) => {
              const label = item.category === 'ROLE' ? '角色' : item.category === 'SCENE' ? '场景' : '物品'
              const ok = await feedback.confirm({
                title: `删除${label}`,
                message: `确认删除${label}「${item.name}」？`,
                danger: true,
                confirmText: '删除',
              })
              if (ok) deleteSubject.mutate(item.id)
            }}
          />
        )}
      </div>

      {/* ===== 新建剧集弹窗 ===== */}
      {createOpen && (
        <Modal title="新建剧集" onClose={() => setCreateOpen(false)}>
          <label style={labelStyle}>剧集名称</label>
          <input
            className="input"
            autoFocus
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="例如：第 1 集 · 开端"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && newName.trim()) createMutation.mutate(newName.trim())
            }}
            style={{ width: '100%', height: 38 }}
          />
          <ModalActions
            onCancel={() => setCreateOpen(false)}
            onConfirm={() => newName.trim() && createMutation.mutate(newName.trim())}
            disabled={!newName.trim() || createMutation.isPending}
            confirmText={createMutation.isPending ? '创建中…' : '创建并进入'}
          />
        </Modal>
      )}

      {/* ===== 批量生成分集弹窗 ===== */}
      {splitOpen && (
        <Modal title="批量生成分集" onClose={() => setSplitOpen(false)} width={540}>
          <label style={labelStyle}>源剧本</label>
          <AppleSelect
            portal
            value={String(splitScriptId ?? '')}
            onChange={(v) => setSplitScriptId(Number(v))}
            options={(data?.scripts || []).map((s) => ({
              value: String(s.id),
              label: `${s.scope === 'EPISODE' ? '分集剧本' : '项目剧本'} · ${s.preview.slice(0, 16)}…（${fmtPoints(s.wordCount)} 字）`,
            }))}
            style={{ width: '100%' }}
          />
          <div style={{ display: 'flex', gap: 12, marginTop: 14 }}>
            <div style={{ flex: 1 }}>
              <label style={labelStyle}>拆分为几集</label>
              <input
                className="input"
                type="number"
                min={2}
                max={50}
                value={splitCount}
                onChange={(e) => setSplitCount(Math.max(2, Math.min(50, Number(e.target.value) || 2)))}
                style={{ width: '100%', height: 38 }}
              />
            </div>
            <div style={{ flex: 1 }}>
              <label style={labelStyle}>每集字数范围</label>
              <input
                className="input"
                value={splitRange}
                onChange={(e) => setSplitRange(e.target.value)}
                placeholder="2000-4000"
                style={{ width: '100%', height: 38 }}
              />
            </div>
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 10, lineHeight: 1.7 }}>
            AI 会保留原剧本的剧情、人物与台词进行分集，完成后自动创建剧集与分集剧本；任务在后台执行，稍后刷新即可看到。
          </div>
          <ModalActions
            onCancel={() => setSplitOpen(false)}
            onConfirm={submitSplit}
            disabled={splitSubmitting || !splitScriptId}
            confirmText={splitSubmitting ? '提交中…' : '开始生成'}
          />
        </Modal>
      )}

      {/* ===== 从剧本提取主体弹窗 ===== */}
      {extractOpen && (
        <Modal title="从剧本提取主体" onClose={() => setExtractOpen(false)} width={640}>
          <label style={labelStyle}>选择剧本</label>
          <AppleSelect
            portal
            value={String(extractScriptId ?? '')}
            onChange={(v) => {
              setExtractScriptId(Number(v))
              setExtractItems([])
            }}
            options={(data?.scripts || []).map((s) => ({
              value: String(s.id),
              label: `${s.scope === 'EPISODE' ? '分集剧本' : '项目剧本'} · ${s.preview.slice(0, 16)}…（${fmtPoints(s.wordCount)} 字）`,
            }))}
            style={{ width: '100%' }}
          />
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 10, lineHeight: 1.7 }}>
            AI 会读取剧本，提取角色、场景、物品，并补全描述与外观提示词；确认后才会写入主体库，同名条目会自动跳过。
          </div>

          {extractLoading && (
            <div style={{ padding: '28px 0', textAlign: 'center', fontSize: 13.5, color: 'var(--text-secondary)' }}>
              正在解析剧本，通常需要十几秒…
            </div>
          )}

          {extractItems.length > 0 && (
            <div
              style={{
                marginTop: 12,
                maxHeight: 300,
                overflow: 'auto',
                border: '1px solid var(--border-subtle)',
                borderRadius: 12,
              }}
            >
              {extractItems.map((it, i) => (
                <div
                  key={`${it.name}-${i}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '9px 12px',
                    borderBottom: i === extractItems.length - 1 ? 'none' : '1px solid var(--border-subtle)',
                  }}
                >
                  <span className="tag tag-info">{SETTING_CATEGORY_LABEL[it.category?.toUpperCase()] || '其他'}</span>
                  <span style={{ fontSize: 13.5, fontWeight: 600 }}>{it.name}</span>
                  <span
                    style={{
                      fontSize: 12,
                      color: 'var(--text-muted)',
                      marginLeft: 'auto',
                      maxWidth: '55%',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                    title={it.description || ''}
                  >
                    {it.description || ''}
                  </span>
                </div>
              ))}
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 20 }}>
            <button
              className="btn btn-secondary"
              onClick={() => setExtractOpen(false)}
              style={{ height: 36, padding: '0 16px', borderRadius: 9999 }}
            >
              取消
            </button>
            {extractItems.length === 0 ? (
              <button
                className="btn btn-primary"
                onClick={runExtract}
                disabled={extractLoading || !extractScriptId}
                style={{ height: 36, padding: '0 18px', borderRadius: 9999 }}
              >
                {extractLoading ? '提取中…' : '开始提取'}
              </button>
            ) : (
              <button
                className="btn btn-primary"
                onClick={saveExtracted}
                disabled={extractSaving}
                style={{ height: 36, padding: '0 18px', borderRadius: 9999 }}
              >
                {extractSaving ? '保存中…' : `保存 ${extractItems.length} 项到主体库`}
              </button>
            )}
          </div>
        </Modal>
      )}

      {/* ===== 重命名弹窗 ===== */}
      {renameTarget && (
        <Modal title="重命名剧集" onClose={() => setRenameTarget(null)}>
          <label style={labelStyle}>剧集名称</label>
          <input
            className="input"
            autoFocus
            value={renameDraft}
            onChange={(e) => setRenameDraft(e.target.value)}
            style={{ width: '100%', height: 38 }}
          />
          <ModalActions
            onCancel={() => setRenameTarget(null)}
            onConfirm={() => renameDraft.trim() && renameMutation.mutate({ id: renameTarget.id, name: renameDraft.trim() })}
            disabled={!renameDraft.trim() || renameMutation.isPending}
            confirmText="保存"
          />
        </Modal>
      )}

      {/* ===== 编辑简介弹窗 ===== */}
      {synopsisOpen && (
        <Modal title="编辑剧情简介" onClose={() => setSynopsisOpen(false)} width={700}>
          <label style={labelStyle}>简介 / 剧情大纲</label>
          <textarea
            className="input"
            autoFocus
            value={synopsisDraft}
            onChange={(e) => setSynopsisDraft(e.target.value)}
            rows={6}
            placeholder="用几句话说明本剧的故事背景、主要冲突与走向…"
            style={{ width: '100%', resize: 'vertical', lineHeight: 1.7, padding: 12 }}
          />

          <ModalActions
            onCancel={() => setSynopsisOpen(false)}
            onConfirm={() => synopsisMutation.mutate()}
            disabled={synopsisMutation.isPending}
            confirmText={synopsisMutation.isPending ? '保存中…' : '保存'}
          />
        </Modal>
      )}

      {/* ===== 主体生成工作台 ===== */}
      {subjectStudio && (
        <SubjectStudioModal
          projectId={projectId}
          aspectRatio={project.aspectRatio}
          mode={subjectStudio.mode}
          subjects={subjectStudio.subjects}
          defaultCategory={subjectStudio.category}
          onClose={() => setSubjectStudio(null)}
          onDone={refresh}
        />
      )}

      {/* ===== 新增主体弹窗 ===== */}
      {subjectModal && (
        <Modal title={`新增${subjectModal.label}`} onClose={() => setSubjectModal(null)}>
          <label style={labelStyle}>{subjectModal.label}名称</label>
          <input
            className="input"
            autoFocus
            value={subjectForm.name}
            onChange={(e) => setSubjectForm((f) => ({ ...f, name: e.target.value }))}
            style={{ width: '100%', height: 38 }}
          />
          <label style={{ ...labelStyle, marginTop: 14 }}>描述</label>
          <textarea
            className="input"
            value={subjectForm.description}
            onChange={(e) => setSubjectForm((f) => ({ ...f, description: e.target.value }))}
            rows={4}
            placeholder="外形、性格、材质、光线等视觉锚点…"
            style={{ width: '100%', resize: 'vertical', lineHeight: 1.7, padding: 12 }}
          />
          <ModalActions
            onCancel={() => setSubjectModal(null)}
            onConfirm={() =>
              subjectForm.name.trim() &&
              createSubject.mutate({
                category: subjectModal.category,
                name: subjectForm.name.trim(),
                description: subjectForm.description.trim(),
              })
            }
            disabled={!subjectForm.name.trim() || createSubject.isPending}
            confirmText="新增"
          />
        </Modal>
      )}

      {/* ===== 编辑主体弹窗 ===== */}
      {subjectEdit && (
        <Modal
          title={`编辑${subjectEdit.category === 'ROLE' ? '角色' : subjectEdit.category === 'SCENE' ? '场景' : '物品'}「${subjectEdit.name}」`}
          onClose={() => setSubjectEdit(null)}
          width={820}
        >
          {/* 第 1 行：主体名称 + 主体类型 */}
          <div className="ph-se-row1">
            <div className="ph-se-field">
              <label style={labelStyle}>主体名称</label>
              <input
                className="input"
                autoFocus
                value={subjectDraft.name}
                onChange={(e) => setSubjectDraft((d) => ({ ...d, name: e.target.value }))}
                style={{ width: '100%', height: 38 }}
              />
            </div>
            <div className="ph-se-field">
              <label style={labelStyle}>主体类型</label>
              <div className="ph-subject-type-chip">
                {subjectEdit.category === 'ROLE' ? '角色' : subjectEdit.category === 'SCENE' ? '场景' : '物品'}
              </div>
            </div>
          </div>

          {/* 第 2 行：主图 + 其他参考 */}
          <div className="ph-se-row2">
            <section className="ph-se-cell">
              <div className="ph-media-title">主图</div>
              <label className="ph-se-main" title={subjectDraft.fileRef ? '点击更换主图' : '点击上传主图'}>
                {subjectDraft.fileRef ? (
                  <img src={assetUrl(subjectDraft.fileRef)} alt="主图" />
                ) : (
                  <ImagePlus size={22} />
                )}
                {subjectUploading && (
                  <div className="ph-ref-loading">
                    <Loader2 size={18} className="ph-spin" />
                  </div>
                )}
                <input
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    if (file) uploadSubjectImage(file)
                    e.target.value = ''
                  }}
                />
                {subjectDraft.fileRef && (
                  <button
                    type="button"
                    className="ph-subject-ref-x"
                    title="移除主图"
                    onClick={(e) => {
                      e.preventDefault()
                      e.stopPropagation()
                      setSubjectDraft((d) => ({ ...d, fileRef: '' }))
                    }}
                  >
                    <X size={11} />
                  </button>
                )}
              </label>
            </section>

            <section className="ph-se-cell">
              <div className="ph-media-title">
                <span>其他参考</span>
                <label className="ph-media-add" title="上传参考图（可多选）">
                  {refUploading ? <Loader2 size={13} className="ph-spin" /> : <Plus size={13} />}
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    hidden
                    disabled={refUploading}
                    onChange={(e) => {
                      const files = e.target.files
                      if (files?.length) {
                        Array.from(files).forEach((file) => void uploadSubjectRef(file))
                      }
                      e.target.value = ''
                    }}
                  />
                </label>
              </div>
              <div className="ph-se-refs">
                {editExtraRefs.map((ref) => (
                  <div className="ph-subject-ref" key={ref}>
                    <img src={assetUrl(ref)} alt="参考图" />
                    <button
                      className="ph-subject-ref-x"
                      title="移除参考图"
                      onClick={() =>
                        setSubjectDraft((d) => ({ ...d, refImageRefs: d.refImageRefs.filter((r) => r !== ref) }))
                      }
                    >
                      <X size={11} />
                    </button>
                  </div>
                ))}
                {Array.from({ length: Math.max(0, 2 - editExtraRefs.length) }).map((_, i) => (
                  <div className="ph-se-slot" key={`ref-slot-${i}`} />
                ))}
              </div>
            </section>
          </div>

          {/* 第 3 行：音色（仅限角色主体） */}
          {subjectEdit.category === 'ROLE' && (
            <section className="ph-se-cell ph-se-audio-cell">
              <div className="ph-media-title">
                <span>音色</span>
                <em>（仅限角色主体）</em>
                <label className="ph-media-add" title="添加音频（支持多选）">
                  {audioUploading ? <Loader2 size={13} className="ph-spin" /> : <Plus size={13} />}
                  <input
                    type="file"
                    accept="audio/*"
                    multiple
                    hidden
                    disabled={audioUploading}
                    onChange={(e) => {
                      const files = e.target.files
                      if (files?.length) void uploadSubjectAudio(files)
                      e.target.value = ''
                    }}
                  />
                </label>
              </div>
              <div className="ph-se-audio">
                {subjectDraft.audioRefs.map((a, i) => (
                  <SubjectAudioCard
                    key={`${a.fileRef}-${i}`}
                    name={a.name}
                    url={assetUrl(a.fileRef) || ''}
                    onRemove={() =>
                      setSubjectDraft((d) => ({ ...d, audioRefs: d.audioRefs.filter((_, idx) => idx !== i) }))
                    }
                  />
                ))}
                {Array.from({ length: Math.max(0, 4 - subjectDraft.audioRefs.length) }).map((_, i) => (
                  <div className="ph-se-slot ph-se-audio-slot" key={`audio-slot-${i}`} />
                ))}
              </div>
            </section>
          )}
          <ModalActions
            onCancel={() => setSubjectEdit(null)}
            onConfirm={() =>
              subjectDraft.name.trim() &&
              saveSubject.mutate({
                id: subjectEdit.id,
                data: {
                  name: subjectDraft.name.trim(),
                  description: subjectDraft.description,
                  imagePrompt: subjectDraft.imagePrompt,
                  fileRef: subjectDraft.fileRef,
                  refImageRefs: JSON.stringify(subjectDraft.refImageRefs),
                  audioRefs: JSON.stringify(subjectDraft.audioRefs),
                  // 兼容旧字段：第一条音频作为参考音频
                  referenceAudioRef: subjectDraft.audioRefs[0]?.fileRef || '',
                },
              })
            }
            disabled={!subjectDraft.name.trim() || subjectUploading || saveSubject.isPending}
            confirmText={saveSubject.isPending ? '保存中…' : '保存'}
          />
        </Modal>
      )}

      {/* ===== 导入剧本弹窗 ===== */}
      {scriptImportOpen && (
        <Modal title="导入剧本" onClose={() => setScriptImportOpen(false)} width={640}>
          <div className="ph-import-drop">
            <Upload size={18} />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {scriptParsing ? '正在解析文件…' : scriptImportName || '选择剧本文件'}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>支持 .txt / .md / .docx，选择文件或直接粘贴剧本正文</div>
            </div>
            <label className="btn btn-secondary" style={{ marginLeft: 'auto', height: 32, padding: '0 14px', borderRadius: 9999, flexShrink: 0 }}>
              {scriptParsing ? '解析中…' : '选择文件'}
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
          </div>
          <label style={{ ...labelStyle, marginTop: 14 }}>剧本内容</label>
          <textarea
            className="input"
            rows={9}
            value={scriptImportText}
            onChange={(e) => setScriptImportText(e.target.value)}
            placeholder="粘贴剧本正文，或从上方选择文件自动解析…"
            style={{ width: '100%', resize: 'vertical', lineHeight: 1.75, padding: 12 }}
          />
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginTop: 12 }}>
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{scriptImportText.trim().length} 字</span>
          </div>
          {/* 大纲由创作 Agent 生成，导入只面向分集剧本 */}
          <label style={{ ...labelStyle, marginTop: 12 }}>归属剧集</label>
          <AppleSelect
            portal
            value={scriptImportEpisodeId === '' ? '' : String(scriptImportEpisodeId)}
            onChange={(v) => setScriptImportEpisodeId(v ? Number(v) : '')}
            options={[
              { value: '', label: '请选择剧集' },
              ...episodes.map((ep, i) => ({ value: String(ep.id), label: `第 ${i + 1} 集 · ${ep.name}` })),
            ]}
            style={{ width: '100%' }}
          />
          <ModalActions
            onCancel={() => setScriptImportOpen(false)}
            onConfirm={() =>
              importScript.mutate({
                content: scriptImportText.trim(),
                scope: 'EPISODE',
                episodeId: Number(scriptImportEpisodeId),
              })
            }
            disabled={
              !scriptImportText.trim() ||
              !scriptImportEpisodeId ||
              scriptParsing ||
              importScript.isPending
            }
            confirmText={importScript.isPending ? '导入中…' : '导入'}
          />
        </Modal>
      )}

      {/* ===== 剧本全文弹窗 ===== */}
      {scriptView && (
        <Modal title="剧本全文" onClose={() => setScriptView(null)} width={780}>
          <pre
            style={{
              margin: 0,
              maxHeight: '62vh',
              overflow: 'auto',
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
              fontSize: 13,
              lineHeight: 1.85,
              color: 'var(--text-secondary)',
              background: 'var(--bg-hover)',
              border: '1px solid var(--border-subtle)',
              borderRadius: 12,
              padding: 16,
            }}
          >
            {scriptView.content || '（空剧本）'}
          </pre>
        </Modal>
      )}

      {/* ===== 剧本创作技能编辑器（新建 / 编辑自定义技能） ===== */}
      {skillEditor && (
        <ScriptSkillEditorModal
          key={skillEditor.skill?.id ?? 'new'}
          skill={skillEditor.skill}
          onClose={() => setSkillEditor(null)}
          onSaved={(saved) => {
            queryClient.invalidateQueries({ queryKey: ['script-skills'] })
            setSkillEditor(null)
            setConsoleSkillId(saved.id > 0 ? saved.id : null)
          }}
        />
      )}

      <style>{`
        .ph-page {
          position: relative;
          max-width: 1240px;
          margin: 0 auto;
          padding-top: 22px;
          /* 卡片内部染色的次要色（深色偏青、浅色偏天蓝） */
          --ph-wash-2: color-mix(in srgb, #38bdf8 15%, transparent);
        }
        html[data-theme='light'] .ph-page {
          --ph-wash-2: color-mix(in srgb, #64d2ff 30%, transparent);
        }

        /* ---- 左右悬浮圆钮：返回（左）/ 继续创作（右），垂直居中对称 ---- */
        .ph-back,
        .ph-continue-fab {
          position: fixed;
          top: 50%;
          transform: translateY(-50%);
          z-index: 60;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 46px;
          height: 46px;
          border-radius: 50%;
          border: 1px solid color-mix(in srgb, var(--accent) 45%, transparent);
          background: var(--accent);
          color: #fff;
          cursor: pointer;
          box-shadow: 0 8px 22px color-mix(in srgb, var(--accent) 32%, transparent);
          transition: transform 150ms ease, box-shadow 150ms ease, background 150ms ease, opacity 150ms ease;
        }
        .ph-back { left: max(24px, calc((125vw - 1240px) / 4 - 23px)); }
        .ph-continue-fab { right: max(24px, calc((125vw - 1240px) / 4 - 23px)); }
        .ph-back:hover,
        .ph-continue-fab:hover:not(:disabled) {
          transform: translateY(-50%) scale(1.06);
          background: color-mix(in srgb, var(--accent) 88%, #000);
          box-shadow: 0 10px 26px color-mix(in srgb, var(--accent) 42%, transparent);
        }
        .ph-continue-fab:disabled {
          opacity: 0.4;
          cursor: not-allowed;
          box-shadow: none;
        }

        /* ---- 剧本 / 主体 Tab：横向创作台 ---- */
        .ph-console-hero {
          position: relative;
          margin: 40px 0 22px;
          text-align: center;
          animation: ph-rise 620ms var(--ease-out) both;
        }
        .ph-console-hero::before {
          content: '';
          position: absolute;
          left: 50%;
          top: 50%;
          width: min(600px, 84%);
          height: 150%;
          background: radial-gradient(closest-side, color-mix(in srgb, var(--accent) 20%, transparent), transparent 72%);
          filter: blur(20px);
          pointer-events: none;
          animation: ph-hero-glow 9s ease-in-out infinite alternate;
        }
        @keyframes ph-hero-glow {
          from { opacity: 0.32; transform: translate(-50%, -50%) scale(0.96); }
          to { opacity: 0.66; transform: translate(-50%, -50%) scale(1.06); }
        }
        .ph-console-hero-title {
          position: relative;
          margin: 0;
          font-size: clamp(26px, 3.1vw, 38px);
          line-height: 1.24;
          font-weight: 700;
          letter-spacing: -0.03em;
          color: var(--text-primary);
          text-wrap: balance;
          animation: ph-float 6s ease-in-out infinite;
        }
        @keyframes ph-float {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(-6px); }
        }
        .ph-console-hero-em {
          background-image: linear-gradient(100deg, #c4b5fd, #a78bfa 38%, #8b5cf6 62%, #c4b5fd);
          background-size: 240% 100%;
          -webkit-background-clip: text;
          background-clip: text;
          color: transparent;
          -webkit-text-fill-color: transparent;
          animation: ph-shimmer 7s ease-in-out infinite;
        }
        html[data-theme='light'] .ph-console-hero-em {
          background-image: linear-gradient(100deg, #007aff, #3395ff 42%, #5cb8ff 60%, #007aff);
        }
        @keyframes ph-shimmer {
          0%, 100% { background-position: 0% 50%; }
          50% { background-position: 100% 50%; }
        }
        @media (max-width: 720px) {
          .ph-console-hero { margin: 26px 0 16px; }
          .ph-console-hero-title { font-size: 24px; }
        }
        .ph-console {
          position: relative;
          isolation: isolate;
          padding: 22px 24px 20px;
          border: 1px solid var(--border-default);
          border-radius: 26px;
          background:
            radial-gradient(85% 110% at 6% -32%, color-mix(in srgb, var(--accent) 20%, transparent), transparent 62%),
            radial-gradient(60% 90% at 98% -6%, var(--ph-wash-2), transparent 68%),
            linear-gradient(180deg,
              var(--bg-card) 0%,
              color-mix(in srgb, var(--accent) 3%, var(--bg-card)) 58%,
              color-mix(in srgb, var(--accent) 10%, var(--bg-card)) 100%);
          box-shadow: var(--shadow-card), inset 0 1px 0 color-mix(in srgb, #fff 6%, transparent);
          overflow: hidden;
          animation: ph-rise 620ms var(--ease-out) 60ms both;
          transition: border-color 260ms var(--ease-out), box-shadow 260ms var(--ease-out);
        }
        .ph-console:hover { border-color: color-mix(in srgb, var(--accent) 24%, var(--border-default)); }
        /* 渐变发丝描边：顶部受光、两端收淡 */
        .ph-console::before {
          content: '';
          position: absolute;
          inset: 0;
          border-radius: inherit;
          padding: 1px;
          background: linear-gradient(135deg,
            color-mix(in srgb, var(--accent) 46%, transparent),
            transparent 34%,
            transparent 66%,
            color-mix(in srgb, var(--accent) 26%, transparent));
          -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
          -webkit-mask-composite: xor;
          mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
          mask-composite: exclude;
          opacity: 0.75;
          pointer-events: none;
        }
        .ph-console::after {
          content: '';
          position: absolute;
          top: -190px;
          right: -40px;
          width: 520px;
          height: 380px;
          background: radial-gradient(closest-side, color-mix(in srgb, var(--accent) 26%, transparent), transparent);
          opacity: 0.5;
          filter: blur(10px);
          pointer-events: none;
          animation: ph-aura 14s ease-in-out infinite alternate;
        }
        @keyframes ph-aura {
          from { transform: translate3d(0, 0, 0) scale(1); opacity: 0.4; }
          to { transform: translate3d(-64px, 44px) scale(1.12); opacity: 0.62; }
        }
        .ph-console > * { position: relative; z-index: 1; }

        .ph-console-head {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 16px;
          flex-wrap: wrap;
        }
        .ph-console-title { font-size: 21px; font-weight: 600; letter-spacing: -0.01em; color: var(--text-primary); }
        .ph-console-sub { margin-top: 5px; font-size: 12.5px; color: var(--text-muted); }
        .ph-console-tabs {
          display: flex;
          align-items: center;
          gap: 4px;
          margin: 0 0 18px;
          padding-bottom: 1px;
          border-bottom: 1px solid var(--border-subtle);
          overflow-x: auto;
          scrollbar-width: none;
          animation: ph-rise 620ms var(--ease-out) 120ms both;
        }
        .ph-console-tabs::-webkit-scrollbar { display: none; }
        .ph-console-tabs button {
          position: relative;
          display: inline-flex;
          align-items: center;
          gap: 7px;
          height: 40px;
          padding: 0 14px;
          border: none;
          border-radius: 12px 12px 0 0;
          background: transparent;
          color: var(--text-secondary);
          font-size: 13.5px;
          font-weight: 600;
          white-space: nowrap;
          cursor: pointer;
          transition: color 200ms var(--ease-out), background 200ms var(--ease-out);
        }
        .ph-console-tabs button svg { transition: transform 280ms var(--ease-out); }
        .ph-console-tabs button:hover { color: var(--text-primary); background: var(--bg-hover); }
        .ph-console-tabs button:hover svg { transform: translateY(-1px) rotate(-8deg); }
        .ph-console-tabs button.active { color: color-mix(in srgb, var(--accent) 76%, var(--text-primary)); }
        .ph-console-tabs button.active svg { transform: scale(1.1); }
        .ph-console-tab-underline {
          position: absolute;
          left: 12px;
          right: 12px;
          bottom: -1px;
          height: 2px;
          border-radius: 2px;
          background: linear-gradient(90deg, transparent, var(--accent) 22%, var(--accent) 78%, transparent);
          box-shadow: 0 0 12px color-mix(in srgb, var(--accent) 55%, transparent);
          pointer-events: none;
        }
        /* 自定义技能 Tab：hover 时右上角出现编辑入口 */
        .ph-console-tab-wrap {
          position: relative;
          display: inline-flex;
          align-items: center;
          flex-shrink: 0;
        }
        .ph-console-tabs .ph-console-tab-edit {
          position: absolute;
          top: 3px;
          right: 3px;
          width: 16px;
          height: 16px;
          padding: 0;
          border: none;
          border-radius: 50%;
          display: none;
          align-items: center;
          justify-content: center;
          background: var(--bg-hover);
          color: var(--text-muted);
          cursor: pointer;
          z-index: 2;
        }
        .ph-console-tab-wrap:hover .ph-console-tab-edit { display: inline-flex; }
        .ph-console-tabs .ph-console-tab-edit:hover { color: var(--accent); background: var(--bg-card); }
        .ph-console-tabs .ph-console-tab-edit:hover svg { transform: none; }
        /* 新建技能入口：完全复用 Tab 样式，仅补充居中与最小宽度 */
        .ph-console-tabs .ph-console-tab-add {
          justify-content: center;
          min-width: 64px;
          margin-left: 6px;
          flex-shrink: 0;
        }
        .ph-console-input {
          margin-top: 0;
          width: 100%;
          min-height: 190px;
          padding: 20px 22px;
          border: 1px solid var(--border-subtle);
          border-radius: 20px;
          background: linear-gradient(180deg,
            color-mix(in srgb, var(--bg-hover) 52%, var(--bg-card)),
            color-mix(in srgb, var(--bg-hover) 24%, var(--bg-card)));
          color: var(--text-primary);
          font-size: 15px;
          line-height: 1.9;
          font-family: inherit;
          letter-spacing: 0.004em;
          resize: vertical;
          outline: none;
          box-shadow: inset 0 1px 0 color-mix(in srgb, #fff 5%, transparent);
          transition: border-color 220ms var(--ease-out), box-shadow 220ms var(--ease-out), background 220ms var(--ease-out);
          animation: ph-rise 620ms var(--ease-out) 160ms both;
        }
        .ph-console-input:hover { border-color: var(--border-default); }
        .ph-console-input:focus {
          border-color: color-mix(in srgb, var(--accent) 55%, transparent);
          background: color-mix(in srgb, var(--bg-hover) 38%, var(--bg-card));
          box-shadow:
            0 0 0 3px var(--accent-light),
            0 18px 40px -26px color-mix(in srgb, var(--accent) 70%, transparent),
            inset 0 1px 0 color-mix(in srgb, #fff 7%, transparent);
        }
        .ph-console-input::placeholder { color: var(--text-muted); }

        /* ---- 需求细化：提问 + 3 个剧情方向卡片 ---- */
        .ph-console-questions {
          display: flex;
          flex-direction: column;
          gap: 16px;
          padding: 20px 4px 4px;
        }
        .ph-console-q-head {
          display: flex;
          align-items: center;
          gap: 10px;
          font-size: 15px;
          font-weight: 600;
          color: var(--text-primary);
          line-height: 1.6;
        }
        .ph-console-q-head > svg { color: var(--accent); flex-shrink: 0; }
        .ph-console-q-back {
          margin-left: auto;
          flex-shrink: 0;
          height: 32px;
          padding: 0 14px;
          border-radius: 9999px;
          border: 1px solid var(--border-subtle);
          background: transparent;
          color: var(--text-secondary);
          font-size: 12.5px;
          cursor: pointer;
          transition: background 160ms ease, color 160ms ease, border-color 160ms ease;
        }
        .ph-console-q-back:hover:not(:disabled) {
          background: var(--bg-hover);
          color: var(--text-primary);
          border-color: var(--border-default);
        }
        .ph-console-q-back:disabled { opacity: 0.5; cursor: default; }
        .ph-console-q-grid {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 12px;
        }
        .ph-console-qcard {
          display: flex;
          flex-direction: column;
          gap: 7px;
          min-height: 156px;
          padding: 18px 18px 16px;
          text-align: left;
          border-radius: 18px;
          border: 1px solid var(--border-subtle);
          background: var(--bg-card);
          color: var(--text-primary);
          cursor: pointer;
          transition: border-color 180ms ease, transform 180ms ease, box-shadow 180ms ease;
        }
        .ph-console-qcard:hover:not(:disabled) {
          border-color: color-mix(in srgb, var(--accent) 55%, transparent);
          transform: translateY(-2px);
          box-shadow: 0 18px 40px -26px color-mix(in srgb, var(--accent) 70%, transparent);
        }
        .ph-console-qcard:disabled { opacity: 0.55; cursor: default; }
        .ph-console-qcard-index {
          font-size: 10.5px;
          font-weight: 800;
          letter-spacing: 0.12em;
          color: var(--text-muted);
        }
        .ph-console-qcard-title {
          font-size: 16px;
          font-weight: 700;
          letter-spacing: -0.01em;
        }
        .ph-console-qcard-tagline {
          font-size: 12px;
          font-weight: 600;
          color: color-mix(in srgb, var(--accent) 78%, var(--text-primary));
        }
        .ph-console-qcard-summary {
          font-size: 12.5px;
          line-height: 1.7;
          color: var(--text-secondary);
        }
        .ph-console-q-loading {
          display: flex;
          align-items: center;
          gap: 7px;
          font-size: 12.5px;
          color: var(--text-muted);
        }
        /* 大纲访谈：问题、自定义答案、步进 */
        .ph-console-q-intro {
          font-size: 12px;
          color: var(--text-muted);
          line-height: 1.7;
        }
        .ph-console-q-question {
          font-size: 16px;
          font-weight: 700;
          color: var(--text-primary);
          line-height: 1.6;
          letter-spacing: -0.01em;
        }
        .ph-console-q-hint {
          font-size: 11.5px;
          color: color-mix(in srgb, var(--accent) 72%, var(--text-secondary));
        }
        .ph-console-custom {
          display: flex;
          gap: 8px;
          align-items: center;
        }
        .ph-console-custom input {
          flex: 1;
          height: 36px;
          padding: 0 12px;
          border-radius: 10px;
          border: 1px solid var(--border-subtle);
          background: var(--bg-card);
          color: var(--text-primary);
          font-size: 12.5px;
          outline: none;
        }
        .ph-console-custom input:focus {
          border-color: color-mix(in srgb, var(--accent) 55%, transparent);
        }
        .ph-console-custom button {
          height: 36px;
          padding: 0 16px;
          border-radius: 10px;
          border: 1px solid var(--border-subtle);
          background: var(--bg-hover);
          color: var(--text-secondary);
          font-size: 12.5px;
          font-weight: 650;
          cursor: pointer;
        }
        .ph-console-custom button:hover:not(:disabled) {
          color: var(--text-primary);
          border-color: var(--border-default);
        }
        .ph-console-custom button:disabled { opacity: 0.5; cursor: default; }
        .ph-console-step-nav {
          display: flex;
          gap: 8px;
        }
        .ph-console-step-nav button {
          height: 30px;
          padding: 0 14px;
          border-radius: 9999px;
          border: 1px solid var(--border-subtle);
          background: transparent;
          color: var(--text-secondary);
          font-size: 12px;
          cursor: pointer;
        }
        .ph-console-step-nav button:hover:not(:disabled) {
          background: var(--bg-hover);
          color: var(--text-primary);
        }
        .ph-console-step-nav button:disabled { opacity: 0.45; cursor: default; }
        .ph-console-answers {
          display: flex;
          flex-direction: column;
          gap: 8px;
          max-height: 260px;
          overflow-y: auto;
        }
        .ph-console-answer-row {
          display: flex;
          gap: 12px;
          padding: 9px 12px;
          border-radius: 11px;
          background: var(--bg-hover);
        }
        .ph-console-answer-field {
          width: 108px;
          flex-shrink: 0;
          font-size: 12px;
          font-weight: 700;
          color: var(--text-secondary);
        }
        .ph-console-answer-value {
          flex: 1;
          min-width: 0;
          font-size: 12px;
          line-height: 1.7;
          color: var(--text-primary);
          display: -webkit-box;
          -webkit-line-clamp: 3;
          -webkit-box-orient: vertical;
          overflow: hidden;
        }
        /* 选定方向后的生成确认区 */
        .ph-console-confirm {
          display: flex;
          flex-direction: column;
          gap: 16px;
          padding: 18px 20px;
          border-radius: 16px;
          border: 1px solid var(--border-subtle);
          background: var(--bg-card);
        }
        .ph-console-count {
          display: flex;
          align-items: center;
          gap: 7px;
          flex-wrap: wrap;
        }
        .ph-console-toggle {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          font-size: 12.5px;
          color: var(--text-secondary);
          cursor: pointer;
          user-select: none;
        }
        .ph-console-toggle input {
          width: 15px;
          height: 15px;
          accent-color: var(--accent, #a78bfa);
          cursor: pointer;
        }
        .ph-console-count-btn {
          height: 30px;
          padding: 0 14px;
          border-radius: 9999px;
          border: 1px solid var(--border-subtle);
          background: var(--bg-hover);
          color: var(--text-secondary);
          font-size: 12px;
          font-weight: 650;
          cursor: pointer;
          transition: border-color 150ms ease, background 150ms ease, color 150ms ease;
        }
        .ph-console-count-btn:hover:not(:disabled) {
          border-color: var(--border-default);
          color: var(--text-primary);
        }
        .ph-console-count-btn.active {
          border-color: var(--accent);
          background: color-mix(in srgb, var(--accent) 14%, transparent);
          color: var(--accent, #a78bfa);
        }
        @media (max-width: 860px) {
          .ph-console-q-grid { grid-template-columns: 1fr; }
          .ph-console-qcard { min-height: 0; }
        }
        .ph-console-bar {
          margin-top: 14px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          flex-wrap: wrap;
          animation: ph-rise 620ms var(--ease-out) 220ms both;
        }
        .ph-console-tags { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; min-height: 42px; }
        .ph-console-tags .tag { height: 26px; }
        .ph-console-ref {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          padding: 0 8px 0 9px;
          animation: ph-chip-in 320ms var(--ease-out) both;
          transition: background 180ms ease, color 180ms ease;
        }
        .ph-console-ref svg { opacity: 0.8; }
        .ph-console-ref-x {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 16px;
          height: 16px;
          margin-left: 1px;
          padding: 0;
          border: none;
          border-radius: 50%;
          background: transparent;
          color: inherit;
          opacity: 0.55;
          cursor: pointer;
          transition: opacity 150ms ease, background 150ms ease, color 150ms ease;
        }
        .ph-console-ref-x:hover { opacity: 1; background: color-mix(in srgb, var(--error) 22%, transparent); color: var(--error); }
        @keyframes ph-chip-in {
          from { opacity: 0; transform: scale(0.9) translateY(2px); }
          to { opacity: 1; transform: none; }
        }
        /* 发送按钮：预估积分与发送合并为一个胶囊，与主体生成保持一致 */
        .ph-console-send-credit {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          height: 38px;
          flex-shrink: 0;
          padding: 0 13px;
          border: none;
          border-radius: 9999px;
          /* 纯色打底，渐变只做光影；即使渐变失效按钮也始终可见 */
          background-color: var(--accent);
          background-image: linear-gradient(135deg, rgba(255, 255, 255, 0.18), rgba(255, 255, 255, 0) 62%);
          color: #fff;
          cursor: pointer;
          box-shadow: 0 8px 20px -8px rgba(0, 0, 0, 0.35);
          transition: transform 200ms var(--ease-out), filter 200ms var(--ease-out), opacity 200ms var(--ease-out);
        }
        .ph-console-send-credit-num {
          font-size: 12.5px;
          font-weight: 700;
          font-variant-numeric: tabular-nums;
          letter-spacing: 0.2px;
        }
        .ph-console-send-credit-sep {
          width: 1px;
          height: 14px;
          background: rgba(255, 255, 255, 0.35);
        }
        .ph-console-send-credit svg { transition: transform 220ms var(--ease-out); }
        .ph-console-send-credit:hover:not(:disabled) {
          transform: translateY(-2px);
          filter: brightness(1.06);
        }
        .ph-console-send-credit:hover:not(:disabled) svg:last-child { transform: translateY(-2px); }
        .ph-console-send-credit:active:not(:disabled) { transform: translateY(0) scale(0.97); }
        .ph-console-send-credit:disabled { opacity: 0.45; cursor: not-allowed; box-shadow: none; }
        .ph-console-send-credit:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
        .ph-console-add {
          position: relative;
          width: 30px;
          height: 30px;
          flex-shrink: 0;
          border-radius: 50%;
          border: 1px dashed color-mix(in srgb, var(--accent) 50%, transparent);
          background: transparent;
          color: var(--accent);
          display: inline-flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          transition:
            transform 280ms var(--ease-out),
            background 200ms ease,
            border-color 200ms ease,
            box-shadow 200ms ease;
        }
        .ph-console-add:hover {
          transform: rotate(90deg) scale(1.06);
          background: var(--accent-light);
          border-color: var(--accent);
          border-style: solid;
          box-shadow: 0 0 0 4px var(--accent-light);
        }
        .ph-console-add:active { transform: rotate(90deg) scale(0.94); }
        .ph-console-add:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
        .ph-console-send { height: 38px; padding: 0 20px; border-radius: 9999px; gap: 7px; }
        .ph-console-subject {
          margin-top: 18px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 18px;
          flex-wrap: wrap;
          padding: 20px;
          border: 1px dashed var(--border-default);
          border-radius: 18px;
          background: color-mix(in srgb, var(--bg-hover) 50%, transparent);
          transition: border-color 240ms var(--ease-out), background 240ms var(--ease-out);
          animation: ph-rise 620ms var(--ease-out) 140ms both;
        }
        .ph-console-subject:hover { border-color: color-mix(in srgb, var(--accent) 30%, var(--border-default)); }

        /* 入场动效与动效降级 */
        @keyframes ph-rise {
          from { opacity: 0; transform: translateY(12px); filter: blur(6px); }
          to { opacity: 1; transform: none; filter: none; }
        }
        /* 窄视口下为两侧悬浮圆钮留出安全间距，避免压住输入区文字 */
        @media (max-width: 1320px) {
          .ph-console { padding-left: 68px; padding-right: 68px; }
        }
        @media (max-width: 720px) {
          .ph-console { padding: 18px 16px 16px; border-radius: 22px; }
          .ph-console-input { min-height: 156px; padding: 16px 16px; font-size: 14.5px; }
        }
        @media (prefers-reduced-motion: reduce) {
          .ph-console-hero,
          .ph-console-hero-title,
          .ph-console,
          .ph-console-tabs,
          .ph-console-input,
          .ph-console-bar,
          .ph-console-subject,
          .ph-console-ref { animation: none; }
          .ph-console::after,
          .ph-console-hero::before,
          .ph-console-hero-em { animation: none; }
          .ph-console-add,
          .ph-console-send-credit,
          .ph-console-tabs button svg { transition: none; }
        }

        /* ---- 顶部信息 ---- */
        .ph-hero {
          position: relative;
          display: flex;
          align-items: flex-start;
          gap: 32px;
          padding: 36px 40px;
          border: 1px solid color-mix(in srgb, var(--accent) 18%, var(--border-subtle));
          border-radius: 28px;
          background:
            radial-gradient(72% 130% at 94% -18%, color-mix(in srgb, var(--accent) 26%, transparent), transparent 64%),
            radial-gradient(58% 108% at 2% -8%, var(--ph-wash-2), transparent 64%),
            linear-gradient(135deg,
              var(--bg-card) 0%,
              var(--bg-card) 56%,
              color-mix(in srgb, var(--accent) 8%, var(--bg-card)) 100%);
          overflow: hidden;
        }
        .ph-hero::after {
          content: '';
          position: absolute;
          top: -160px;
          right: 40px;
          width: 460px;
          height: 340px;
          background: radial-gradient(closest-side, color-mix(in srgb, var(--accent) 26%, transparent), transparent);
          opacity: 0.55;
          filter: blur(6px);
          pointer-events: none;
        }
        .ph-hero > * { position: relative; z-index: 1; }

        .ph-hero-cover {
          width: 248px;
          height: 156px;
          flex-shrink: 0;
          border-radius: 20px;
          overflow: hidden;
          background: var(--bg-hover);
          border: 1px solid var(--border-default);
          display: flex;
          align-items: center;
          justify-content: center;
          color: var(--text-muted);
          box-shadow: 0 16px 36px rgba(0, 0, 0, 0.28);
        }
        .ph-hero-cover img { width: 100%; height: 100%; object-fit: cover; }

        .ph-hero-main { flex: 1; min-width: 0; padding-top: 2px; }

        .ph-hero-tags { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
        .ph-hero-tags .tag { font-size: 12px; height: 24px; padding: 0 10px; display: inline-flex; align-items: center; }

        /* 可编辑标签：虚线圈 + 铅笔，明确「点我修改」 */
        .ph-tag-edit {
          border: 1px dashed var(--border-strong);
          background: transparent;
          color: var(--text-secondary);
          cursor: pointer;
          transition: color 160ms ease, border-color 160ms ease, background 160ms ease;
        }
        .ph-tag-edit:hover {
          color: var(--accent);
          border-color: color-mix(in srgb, var(--accent) 58%, transparent);
          background: var(--accent-light);
        }
        .ph-tag-edit:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
        .ph-tag-edit .ph-tag-edit-icon { opacity: 0.5; transition: opacity 160ms ease; flex-shrink: 0; }
        .ph-tag-edit:hover .ph-tag-edit-icon { opacity: 1; }

        .ph-hero-divider { width: 3px; height: 3px; border-radius: 50%; background: var(--border-strong); }
        .ph-hero-meta-inline { font-size: 12.5px; color: var(--text-muted); }

        .ph-hero-title {
          margin: 16px 0 0;
          font-size: 36px;
          line-height: 1.22;
          font-weight: 600;
          letter-spacing: -0.012em;
          color: var(--text-primary);
          text-wrap: balance;
        }
        .ph-hero-synopsis {
          margin: 16px 0 0;
          max-width: 760px;
          font-size: 15.5px;
          line-height: 2;
          color: var(--text-secondary);
          letter-spacing: 0.005em;
        }
        .ph-hero-meta { margin-top: 20px; font-size: 12.5px; color: var(--text-muted); letter-spacing: 0.01em; }

        .ph-hero-actions { display: flex; flex-direction: column; gap: 10px; flex-shrink: 0; }
        .ph-hero-btn { height: 44px; min-width: 136px; padding: 0 20px; border-radius: 9999px; gap: 8px; font-size: 14.5px; }

        /* ---- 统计 ---- */
        .ph-stats { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 16px; margin-top: 24px; }
        .ph-stat {
          position: relative;
          overflow: hidden;
          padding: 18px 20px;
          border: 1px solid color-mix(in srgb, var(--accent) 14%, var(--border-subtle));
          border-radius: 18px;
          background:
            radial-gradient(120% 130% at 100% 0%, color-mix(in srgb, var(--accent) 10%, transparent), transparent 62%),
            radial-gradient(100% 120% at 0% 100%, var(--ph-wash-2), transparent 66%),
            var(--bg-card);
          transition: border-color 220ms var(--ease-out), box-shadow 220ms var(--ease-out);
        }
        .ph-stat:hover {
          border-color: color-mix(in srgb, var(--accent) 32%, var(--border-subtle));
          box-shadow: 0 12px 28px -18px color-mix(in srgb, var(--accent) 55%, transparent);
        }
        .ph-stat.is-accent {
          background:
            radial-gradient(120% 130% at 100% 0%, color-mix(in srgb, var(--accent) 22%, transparent), transparent 66%),
            linear-gradient(150deg, color-mix(in srgb, var(--accent) 10%, var(--bg-card)) 0%, var(--bg-card) 72%);
        }
        .ph-stat-label { font-size: 12.5px; color: var(--text-muted); letter-spacing: 0.02em; }
        .ph-stat-value-row { margin-top: 10px; display: flex; align-items: baseline; gap: 5px; }
        .ph-stat-value { font-size: 27px; font-weight: 650; line-height: 1.1; color: var(--text-primary); }
        .ph-stat-unit { font-size: 12.5px; color: var(--text-muted); }
        .ph-stat.is-accent .ph-stat-value { color: var(--accent); }

        /* ---- Tab ---- */
        .ph-tabs {
          display: flex;
          align-items: center;
          gap: 6px;
          margin-top: 34px;
          padding: 0 2px;
          border-bottom: 1px solid var(--border-subtle);
        }
        .ph-tab {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          padding: 14px 20px;
          margin-bottom: -1px;
          background: transparent;
          border: none;
          border-bottom: 2px solid transparent;
          border-radius: 12px 12px 0 0;
          color: var(--text-secondary);
          font-size: 15px;
          font-weight: 500;
          cursor: pointer;
          transition: color 150ms ease, background 150ms ease;
        }
        /* 剧集管理固定在左侧，剧本 / 主体归到右侧 */
        .ph-tab:nth-child(2) { margin-left: auto; }
        .ph-tab:hover { color: var(--text-primary); background: var(--bg-hover); }
        .ph-tab.active { color: var(--text-primary); font-weight: 600; border-bottom-color: var(--accent); background: transparent; }
        .ph-tab-count {
          min-width: 24px;
          padding: 2px 8px;
          border-radius: 9999px;
          background: var(--bg-hover);
          font-size: 12px;
          font-weight: 500;
          color: var(--text-muted);
          line-height: 1.4;
        }
        .ph-tab.active .ph-tab-count { background: var(--accent-light); color: var(--accent); }

        /* ---- 主体库：分类 Tab / 工具栏 / 卡片 ---- */
        .ph-subject-tabs { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
        .ph-subject-tab {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          height: 36px;
          padding: 0 13px;
          border: 1px solid var(--border-subtle);
          border-radius: 9999px;
          background: var(--bg-card);
          color: var(--text-secondary);
          font-size: 13px;
          font-weight: 500;
          cursor: pointer;
          transition: color 150ms ease, background 150ms ease, border-color 150ms ease;
        }
        .ph-subject-tab:hover { color: var(--text-primary); border-color: var(--border-default); }
        .ph-subject-tab.active {
          color: var(--accent);
          font-weight: 600;
          border-color: color-mix(in srgb, var(--accent) 42%, transparent);
          background: color-mix(in srgb, var(--accent) 10%, var(--bg-card));
        }
        .ph-subject-count { font-size: 12px; font-weight: 500; color: var(--text-muted); }
        .ph-subject-tab.active .ph-subject-count { color: var(--accent); }

        .ph-subject-tools { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin: 16px 0 16px; }
        .ph-subject-tools-right {
          display: flex;
          align-items: center;
          justify-content: flex-end;
          gap: 10px;
          flex-wrap: wrap;
          flex: 1 1 auto;
          margin-left: auto;
        }
        .ph-subject-tools-right .ph-search { flex: 1 1 180px; max-width: 300px; }
        .ph-search { position: relative; flex: 1 1 240px; max-width: 340px; }
        .ph-search svg { position: absolute; left: 13px; top: 50%; transform: translateY(-50%); color: var(--text-muted); pointer-events: none; }
        .ph-search input {
          width: 100%;
          height: 36px;
          padding: 0 32px 0 34px;
          border: 1px solid var(--border-subtle);
          border-radius: 9999px;
          background: var(--bg-card);
          color: var(--text-primary);
          font-size: 13.5px;
          outline: none;
          transition: border-color 150ms ease;
        }
        .ph-search input::placeholder { color: var(--text-muted); }
        .ph-search input:focus { border-color: color-mix(in srgb, var(--accent) 50%, transparent); }
        .ph-search-clear {
          position: absolute;
          right: 8px;
          top: 50%;
          transform: translateY(-50%);
          display: flex;
          padding: 4px;
          border: none;
          border-radius: 50%;
          background: transparent;
          color: var(--text-muted);
          cursor: pointer;
        }
        .ph-search-clear:hover { color: var(--text-primary); background: var(--bg-hover); }

        .ph-subject-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 14px; }
        .ph-subject-card {
          display: flex;
          align-items: flex-start;
          gap: 12px;
          padding: 14px;
          border: 1px solid var(--border-subtle);
          border-radius: 16px;
          background: var(--bg-card);
          transition: border-color 150ms ease, background 150ms ease;
        }
        .ph-subject-card:hover { border-color: var(--border-default); background: var(--bg-hover); }
        /* 列表首位固定为「新增卡片」入口 */
        .ph-subject-newcard {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 8px;
          min-height: 142px;
          padding: 18px;
          border: 1px dashed color-mix(in srgb, var(--accent) 45%, var(--border-subtle));
          border-radius: 16px;
          background: var(--accent-light);
          color: var(--text-primary);
          cursor: pointer;
          transition: border-color 150ms ease, background 150ms ease;
        }
        .ph-subject-newcard:hover { border-color: var(--accent); background: var(--bg-hover); }
        .ph-subject-newcard-icon {
          width: 40px;
          height: 40px;
          border-radius: 12px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          background: color-mix(in srgb, var(--accent) 16%, transparent);
          color: var(--accent);
        }
        .ph-subject-newcard strong { font-size: 14px; font-weight: 600; }
        .ph-subject-newcard em { font-style: normal; font-size: 12px; color: var(--text-muted); }
        /* 主体图按 1:1 生成为主（三视图 1024x1024），预览统一方形展示避免裁切 */
        .ph-subject-thumb {
          width: 112px;
          aspect-ratio: 1 / 1;
          flex-shrink: 0;
          border-radius: 12px;
          overflow: hidden;
          background: var(--bg-hover);
          display: flex;
          align-items: center;
          justify-content: center;
          color: var(--text-muted);
        }
        .ph-subject-thumb img { width: 100%; height: 100%; object-fit: cover; }
        .ph-subject-desc {
          margin-top: 5px;
          font-size: 12.5px;
          line-height: 1.7;
          color: var(--text-muted);
          display: -webkit-box;
          -webkit-line-clamp: 4;
          -webkit-box-orient: vertical;
          overflow: hidden;
          word-break: break-word;
        }

        .ph-subject-add {
          display: flex;
          flex-direction: column;
          justify-content: center;
          gap: 8px;
          padding: 14px;
          border: 1px dashed var(--border-default);
          border-radius: 16px;
          background: transparent;
        }
        .ph-subject-add-head {
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: 13.5px;
          font-weight: 600;
          color: var(--text-secondary);
          margin-bottom: 2px;
        }
        .ph-subject-add-icon {
          display: flex;
          align-items: center;
          justify-content: center;
          width: 26px;
          height: 26px;
          border-radius: 50%;
          background: color-mix(in srgb, var(--accent) 12%, transparent);
          color: var(--accent);
        }
        .ph-subject-add-opt {
          display: flex;
          align-items: center;
          gap: 8px;
          width: 100%;
          padding: 8px 10px;
          border: 1px solid var(--border-subtle);
          border-radius: 10px;
          background: var(--bg-card);
          color: var(--text-secondary);
          font-size: 12.5px;
          cursor: pointer;
          text-align: left;
          transition: border-color 150ms ease, color 150ms ease, background 150ms ease;
        }
        .ph-subject-add-opt:hover {
          border-color: color-mix(in srgb, var(--accent) 55%, transparent);
          background: color-mix(in srgb, var(--accent) 6%, transparent);
          color: var(--text-primary);
        }
        .ph-subject-add-opt-icon {
          display: flex;
          align-items: center;
          justify-content: center;
          width: 22px;
          height: 22px;
          border-radius: 6px;
          background: var(--accent-light);
          color: var(--accent);
          flex-shrink: 0;
        }
        .ph-subject-add-opt-hint {
          margin-left: auto;
          font-size: 11px;
          color: var(--text-muted);
        }

        /* ---- 主体卡片：三视图 / 音色 ---- */
        .ph-subject-meta { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 8px; }
        .ph-subject-views { display: flex; gap: 4px; }
        .ph-subject-views img {
          width: 44px; height: 44px; border-radius: 8px; object-fit: cover;
          border: 1px solid var(--border-subtle); background: var(--bg-hover);
        }
        .ph-subject-voice {
          display: inline-flex; align-items: center; gap: 4px; height: 20px; padding: 0 8px;
          border-radius: 9999px; font-size: 11px; color: var(--accent); background: var(--accent-light);
        }

        /* ---- 剧集 / 主体 ---- */
        .ph-ep-row:hover { background: var(--bg-hover); }
        .ph-ep-row .ph-ep-actions { opacity: 0; transition: opacity 120ms ease; }
        .ph-ep-row:hover .ph-ep-actions { opacity: 1; }
        .ph-subject-card:hover .ph-subject-del { opacity: 1; }
        .ph-subject-del { opacity: 0; transition: opacity 120ms ease; }
        .ph-subject-card { cursor: pointer; }
        .ph-subject-card:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }

        /* ---- 剧本管理 ---- */
        .ph-script-tools { display: flex; align-items: center; gap: 12px; margin-bottom: 14px; }
        .ph-script-card {
          border: 1px solid var(--border-subtle);
          background: var(--bg-card);
          border-radius: 14px;
          padding: 16px;
          display: flex;
          flex-direction: column;
          gap: 10px;
          transition: border-color 140ms ease;
        }
        .ph-script-card:hover { border-color: color-mix(in srgb, var(--accent) 35%, var(--border-subtle)); }
        .ph-script-del { opacity: 0; transition: opacity 130ms ease, color 130ms ease; }
        .ph-script-card:hover .ph-script-del { opacity: 1; }
        .ph-script-del:hover { color: #ef4444 !important; }

        /* ---- 主体编辑 / 剧本导入 ---- */
        .ph-ref-preview {
          width: 120px;
          height: 120px;
          border-radius: 14px;
          border: 1px dashed var(--border-default);
          background: var(--bg-hover);
          display: flex;
          align-items: center;
          justify-content: center;
          color: var(--text-muted);
          overflow: hidden;
          position: relative;
        }
        .ph-ref-preview img { width: 100%; height: 100%; object-fit: cover; }
        .ph-ref-loading { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; background: rgba(0, 0, 0, 0.45); color: #fff; }

        /* ---- 主体编辑：名称/类型、主图 + 其他参考、音色 ---- */
        .ph-se-row1 { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
        .ph-se-field { min-width: 0; }
        .ph-subject-type-chip {
          display: inline-flex; align-items: center; justify-content: center;
          height: 38px; padding: 0 16px; border-radius: 10px;
          border: 1px solid var(--border-subtle); background: var(--bg-hover);
          font-size: 13px; font-weight: 600; color: var(--text-secondary);
        }
        .ph-se-row2 { display: grid; grid-template-columns: minmax(0, 0.38fr) minmax(0, 0.62fr); gap: 16px; margin-top: 16px; }
        .ph-se-cell { min-width: 0; }
        .ph-se-main {
          position: relative; display: block; aspect-ratio: 16 / 9; overflow: hidden;
          border: 1px dashed var(--border-default); border-radius: 12px;
          background: var(--bg-hover); color: var(--text-muted); cursor: pointer;
        }
        .ph-se-main img { width: 100%; height: 100%; object-fit: cover; }
        .ph-se-main > svg { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); }
        .ph-media-title {
          display: flex; align-items: center; gap: 5px; margin-bottom: 8px;
          font-size: 12.5px; font-weight: 600; color: var(--text-secondary);
        }
        .ph-media-title em { font-style: normal; font-size: 11.5px; font-weight: 400; color: var(--text-muted); }
        .ph-media-add {
          margin-left: auto; width: 22px; height: 22px; padding: 0;
          display: inline-flex; align-items: center; justify-content: center;
          border: none; border-radius: 50%; background: var(--accent);
          color: #fff; cursor: pointer;
          transition: transform 150ms var(--ease-out), background 150ms ease;
        }
        .ph-media-add:hover { transform: scale(1.08); background: color-mix(in srgb, var(--accent) 86%, #000); }
        .ph-se-refs { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
        .ph-subject-ref {
          position: relative; aspect-ratio: 16 / 9; overflow: hidden;
          border-radius: 12px; border: 1px solid var(--border-subtle); background: var(--bg-hover);
        }
        .ph-subject-ref img { width: 100%; height: 100%; object-fit: cover; }
        .ph-subject-ref-x {
          position: absolute; top: 4px; right: 4px; width: 18px; height: 18px; padding: 0;
          display: inline-flex; align-items: center; justify-content: center;
          border: none; border-radius: 50%; background: rgba(0, 0, 0, 0.5);
          color: #fff; cursor: pointer; opacity: 0; transition: opacity 130ms ease;
        }
        .ph-subject-ref:hover .ph-subject-ref-x,
        .ph-se-main:hover .ph-subject-ref-x { opacity: 1; }
        .ph-se-slot {
          aspect-ratio: 16 / 9; border: 1px dashed var(--border-default);
          border-radius: 12px; background: transparent;
        }
        .ph-se-audio-cell { margin-top: 16px; }
        .ph-se-audio { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
        .ph-se-audio-slot { aspect-ratio: auto; height: 58px; border-radius: 10px; }

        /* ---- 主体音色素材卡片 ---- */
        .ssa-card {
          position: relative; display: flex; flex-direction: column; justify-content: center; gap: 6px; min-width: 0;
          height: 58px; padding: 8px 20px 8px 9px; border-radius: 10px;
          border: 1px solid var(--border-subtle); background: var(--bg-card);
        }
        .ssa-name {
          font-size: 11px; color: var(--text-secondary);
          overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
        }
        .ssa-wave {
          display: flex; align-items: center; gap: 2px; height: 24px;
          cursor: pointer; border-radius: 4px;
        }
        .ssa-wave i {
          flex: 1; min-width: 2px; border-radius: 1px;
          background: color-mix(in srgb, var(--accent) 42%, transparent);
        }
        .ssa-wave i.is-played { background: var(--accent); }
        .ssa-x {
          position: absolute; top: 4px; right: 4px; width: 16px; height: 16px; padding: 0;
          display: inline-flex; align-items: center; justify-content: center;
          border: none; background: transparent; color: var(--text-muted);
          cursor: pointer; opacity: 0; transition: opacity 130ms ease, color 130ms ease;
        }
        .ssa-card:hover .ssa-x { opacity: 1; }
        .ssa-x:hover { color: var(--error); }
        .ph-spin { animation: ph-spin 900ms linear infinite; }
        @keyframes ph-spin { to { transform: rotate(360deg); } }
        .ph-import-drop {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 12px 14px;
          border: 1px dashed var(--border-default);
          border-radius: 14px;
          color: var(--text-secondary);
          background: var(--bg-hover);
        }
        .ph-scope {
          height: 30px;
          padding: 0 12px;
          border: 1px solid var(--border-subtle);
          border-radius: 9999px;
          background: var(--bg-card);
          color: var(--text-secondary);
          font-size: 12.5px;
          cursor: pointer;
          transition: all 120ms ease;
        }
        .ph-scope.active {
          border-color: color-mix(in srgb, var(--accent) 55%, transparent);
          background: color-mix(in srgb, var(--accent) 10%, transparent);
          color: var(--accent);
        }

        @media (max-width: 1120px) {
          .ph-hero { flex-wrap: wrap; padding: 28px; gap: 24px; }
          .ph-hero-actions { flex-direction: row; width: 100%; }
          .ph-hero-btn { flex: 1; justify-content: center; }
          .ph-hero-title { font-size: 30px; }
          .ph-stats { grid-template-columns: repeat(3, minmax(0, 1fr)); }
        }
        @media (max-width: 720px) {
          .ph-hero { padding: 22px; border-radius: 22px; }
          .ph-hero-cover { width: 100%; height: 180px; }
          .ph-hero-title { font-size: 26px; }
          .ph-hero-synopsis { font-size: 14.5px; line-height: 1.9; }
          .ph-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
          .ph-tab { padding: 12px 14px; font-size: 14px; }
        }
      `}</style>
    </div>
  )
}

/* ============================ 子组件 ============================ */

function StatCard({ label, value, unit, accent }: { label: string; value: number | string; unit?: string; accent?: boolean }) {
  return (
    <div className={`ph-stat${accent ? ' is-accent' : ''}`}>
      <div className="ph-stat-label">{label}</div>
      <div className="ph-stat-value-row">
        <span className="ph-stat-value">{value}</span>
        {unit && <span className="ph-stat-unit">{unit}</span>}
      </div>
    </div>
  )
}

function EmptyHint({ icon, title, desc, action }: { icon: ReactNode; title: string; desc: string; action?: ReactNode }) {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 12,
        padding: '76px 24px',
        border: '1px dashed var(--border-subtle)',
        borderRadius: 20,
        color: 'var(--text-muted)',
      }}
    >
      <div style={{ color: 'var(--text-secondary)' }}>{icon}</div>
      <div style={{ fontSize: 15, color: 'var(--text-primary)', fontWeight: 600 }}>{title}</div>
      <div style={{ fontSize: 13.5, lineHeight: 1.8 }}>{desc}</div>
      {action}
    </div>
  )
}

function EpisodeTab({
  episodes,
  onOpen,
  onCreate,
  onBatchGenerate,
  onRename,
  onDelete,
  onMove,
}: {
  episodes: Episode[]
  onOpen: (id: number) => void
  onCreate: () => void
  onBatchGenerate: () => void
  onRename: (ep: Episode) => void
  onDelete: (ep: Episode) => void
  onMove: (index: number, delta: number) => void
}) {
  const totalPoints = episodes.reduce((sum, e) => sum + (e.pointsUsed || 0), 0)
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
        <div style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>
          共 {episodes.length} 集 · 全剧累计消耗 <span style={{ color: 'var(--accent)', fontWeight: 700 }}>{fmtPoints(totalPoints)}</span> 积分
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            className="btn btn-secondary"
            onClick={onBatchGenerate}
            title="用 AI 把已有剧本拆分为多集"
            style={{ height: 38, padding: '0 16px', borderRadius: 9999, gap: 6 }}
          >
            <Sparkles size={15} />
            <span style={{ fontSize: 13.5 }}>批量生成分集</span>
          </button>
          <button className="btn btn-primary" onClick={onCreate} style={{ height: 38, padding: '0 16px', borderRadius: 9999, gap: 6 }}>
            <Plus size={15} />
            <span style={{ fontSize: 13.5 }}>新建剧集</span>
          </button>
        </div>
      </div>

      {episodes.length === 0 ? (
        <EmptyHint
          icon={<Film size={30} />}
          title="还没有剧集"
          desc="一部剧可以有很多集，创建第一集开始分镜创作。"
          action={
            <button className="btn btn-secondary" onClick={onCreate} style={{ marginTop: 6, height: 34, borderRadius: 9999, gap: 6 }}>
              <Plus size={14} />
              <span style={{ fontSize: 13 }}>新建剧集</span>
            </button>
          }
        />
      ) : (
        <div style={{ border: '1px solid var(--border-subtle)', borderRadius: 18, overflow: 'hidden', background: 'var(--bg-card)' }}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '56px minmax(180px, 1fr) 96px 76px 76px 130px 150px 132px',
              alignItems: 'center',
              gap: 8,
              padding: '12px 20px',
              fontSize: 12.5,
              color: 'var(--text-muted)',
              background: 'var(--bg-hover)',
              borderBottom: '1px solid var(--border-subtle)',
            }}
          >
            <span>集数</span>
            <span>剧集名称</span>
            <span>状态</span>
            <span>分镜</span>
            <span>定稿</span>
            <span>本集消耗</span>
            <span>更新时间</span>
            <span style={{ textAlign: 'right' }}>操作</span>
          </div>
          {episodes.map((ep, index) => {
            const meta = STATUS_META[ep.status] || STATUS_META.PLANNING
            return (
              <div
                key={ep.id}
                className="ph-ep-row"
                onClick={() => onOpen(ep.id)}
                style={{
                  display: 'grid',
                  gridTemplateColumns: '56px minmax(180px, 1fr) 96px 76px 76px 130px 150px 132px',
                  alignItems: 'center',
                  gap: 8,
                  padding: '15px 20px',
                  borderBottom: index === episodes.length - 1 ? 'none' : '1px solid var(--border-subtle)',
                  cursor: 'pointer',
                  transition: 'background 120ms ease',
                }}
              >
                <span style={{ fontSize: 13.5, color: 'var(--text-muted)', fontWeight: 600 }}>{index + 1}</span>
                <span style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                  <span
                    style={{
                      fontSize: 14.5,
                      fontWeight: 600,
                      color: 'var(--text-primary)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {ep.name}
                  </span>
                  {ep.source === 'SYSTEM' && <span className="tag tag-neutral">主画布</span>}
                </span>
                <span>
                  <span className={meta.cls}>{meta.label}</span>
                </span>
                <span style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>{ep.shotCount ?? 0}</span>
                <span style={{ fontSize: 13.5, color: ep.finalCount ? 'var(--accent)' : 'var(--text-secondary)' }}>{ep.finalCount ?? 0}</span>
                <span style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 13.5, color: 'var(--text-primary)' }}>
                  <Coins size={13} color="var(--accent)" />
                  {fmtPoints(ep.pointsUsed)}
                </span>
                <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>{formatTime(ep.updatedAt)}</span>
                <span className="ph-ep-actions" style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 4 }}>
                  <IconBtn title="上移" disabled={index === 0} onClick={(e) => { e.stopPropagation(); onMove(index, -1) }}>
                    <ChevronUp size={15} />
                  </IconBtn>
                  <IconBtn title="下移" disabled={index === episodes.length - 1} onClick={(e) => { e.stopPropagation(); onMove(index, 1) }}>
                    <ChevronDown size={15} />
                  </IconBtn>
                  <IconBtn title="重命名" onClick={(e) => { e.stopPropagation(); onRename(ep) }}>
                    <Pencil size={14} />
                  </IconBtn>
                  <IconBtn title="删除" danger onClick={(e) => { e.stopPropagation(); onDelete(ep) }}>
                    <Trash2 size={14} />
                  </IconBtn>
                </span>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

type SubjectFilter = 'all' | 'withImage'

const SUBJECT_FILTER_LABEL: Record<SubjectFilter, string> = {
  all: '全部',
  withImage: '有参考图',
}

function SubjectTab({
  subjects,
  voiceProfiles,
  onEdit,
  onDelete,
  onExtract,
  onCreate,
  onCompleteSubject,
  onBatchGenerate,
}: {
  subjects: HomeData['subjects']
  voiceProfiles: VoiceProfile[]
  onCompleteSubject: (item: SubjectItem) => void
  onBatchGenerate: (items: SubjectItem[]) => void
  onEdit: (item: SubjectItem) => void
  onDelete: (item: SubjectItem) => void
  onExtract: () => void
  onCreate: () => void
}) {
  const [activeKey, setActiveKey] = useState<keyof HomeData['subjects']>('role')
  const [keyword, setKeyword] = useState('')
  const [filter, setFilter] = useState<SubjectFilter>('all')
  const [selectMode, setSelectMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState<number[]>([])

  const section = SUBJECT_SECTIONS.find((s) => s.key === activeKey) || SUBJECT_SECTIONS[0]
  const all = subjects[activeKey] || []

  const visible = useMemo(() => {
    const kw = keyword.trim().toLowerCase()
    const time = (v?: string) => {
      const t = v ? new Date(v).getTime() : 0
      return isNaN(t) ? 0 : t
    }
    return all
      .filter((item) => {
        if (filter === 'withImage' && !item.fileRef) return false
        if (!kw) return true
        return item.name.toLowerCase().includes(kw) || (item.description || '').toLowerCase().includes(kw)
      })
      .sort((a, b) => time(b.updatedAt) - time(a.updatedAt) || b.id - a.id)
  }, [all, keyword, filter])

  const switchCategory = (key: keyof HomeData['subjects']) => {
    setActiveKey(key)
    setKeyword('')
    setFilter('all')
    setSelectedIds([])
  }

  return (
    <div>
      {/* 左侧主操作，搜索 / 分类 / 筛选靠右 */}
      <div className="ph-subject-tools">
        <button
          className="btn btn-primary"
          style={{ height: 32, padding: '0 14px', borderRadius: 9999, fontSize: 12.5 }}
          onClick={onExtract}
        >
          <Users size={13} />
          从剧本提取
        </button>

        <div className="ph-subject-tools-right">
          <div className="ph-search">
            <Search size={14} />
            <input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder={`搜索${section.label}名称或描述`}
            />
            {keyword && (
              <button className="ph-search-clear" onClick={() => setKeyword('')} title="清空">
                <X size={13} />
              </button>
            )}
          </div>

          <div className="ph-subject-tabs">
            {SUBJECT_SECTIONS.map((s) => {
              const active = s.key === activeKey
              return (
                <button key={s.key} onClick={() => switchCategory(s.key)} className={`ph-subject-tab${active ? ' active' : ''}`}>
                  {s.icon}
                  {s.label}
                  <span className="ph-subject-count">{(subjects[s.key] || []).length}</span>
                </button>
              )
            })}
          </div>

          <AppleSelect
            value={filter}
            onChange={(v) => setFilter(v as SubjectFilter)}
            options={(Object.keys(SUBJECT_FILTER_LABEL) as SubjectFilter[]).map((k) => ({
              value: k,
              label: SUBJECT_FILTER_LABEL[k],
            }))}
            style={{ width: 126 }}
          />

          <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
            {visible.length} / {all.length}
          </span>

          <button
            className="btn btn-secondary"
            style={{ height: 32, padding: '0 12px', borderRadius: 9999, fontSize: 12.5 }}
            onClick={() => {
              setSelectMode((v) => !v)
              setSelectedIds([])
            }}
          >
            {selectMode ? '取消多选' : '多选'}
          </button>
        </div>
      </div>

      {/* 列表 */}
      {all.length === 0 && (
        <div style={{ fontSize: 13.5, color: 'var(--text-muted)', marginBottom: 14 }}>
          还没有{section.label}，可以在上方 Agent 中生成，或点击「新增卡片」手动创建，或
          <button
            onClick={onExtract}
            style={{ border: 'none', background: 'transparent', color: 'var(--accent)', fontWeight: 600, cursor: 'pointer', padding: '0 2px', fontSize: 13.5 }}
          >
            从剧本提取
          </button>
          。
        </div>
      )}
      {all.length > 0 && visible.length === 0 && (
        <div style={{ padding: '32px 0', textAlign: 'center', fontSize: 13.5, color: 'var(--text-muted)' }}>
          没有匹配的{section.label}，换个关键词或筛选条件试试。
        </div>
      )}

      <div className="ph-subject-grid">
        <button type="button" className="ph-subject-newcard" onClick={onCreate}>
          <span className="ph-subject-newcard-icon">
            <Plus size={18} />
          </span>
          <strong>新增卡片</strong>
          <em>手动创建{section.label}并补充信息</em>
        </button>
        {visible.map((item) => {
          const img = assetUrl(item.fileRef)
          const incomplete = !item.fileRef || !(item.description || '').trim()
          const views = parseViewRefs(item.threeViewRefs)
          const viewRefs = THREE_VIEW_KEYS.map((k) => views[k]).filter(Boolean)
          let extraViewCount = 0
          try {
            const arr = JSON.parse(item.refImageRefs || '[]')
            if (Array.isArray(arr)) extraViewCount = arr.length
          } catch {
            extraViewCount = 0
          }
          const viewCount = (item.fileRef ? 1 : 0) + (viewRefs.length > 0 ? 1 : 0) + extraViewCount
          const selected = selectedIds.includes(item.id)
          const voice = voiceProfiles.find((v) => Number(v.settingId) === item.id)
          const voiceLabel = voice
            ? VOICE_PRESETS.find((v) => v.id === voice.voiceId)?.label || voice.voiceId
            : ''
          return (
            <div
              key={item.id}
              className="ph-subject-card"
              role="button"
              tabIndex={0}
              title={selectMode ? '点击选择' : '点击编辑'}
              style={{ position: 'relative', ...(selected ? { borderColor: 'var(--accent)', boxShadow: '0 0 0 2px var(--accent-light)' } : {}) }}
              onClick={() => {
                if (selectMode) {
                  setSelectedIds((prev) => (prev.includes(item.id) ? prev.filter((id) => id !== item.id) : [...prev, item.id]))
                } else {
                  onEdit(item)
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !selectMode) onEdit(item)
              }}
            >
              {selectMode && (
                <span
                  style={{
                    position: 'absolute', top: 8, left: 8, width: 18, height: 18, borderRadius: 9999,
                    border: '1px solid rgba(255,255,255,.7)', background: selected ? 'var(--accent)' : 'rgba(0,0,0,.35)',
                    color: '#fff', fontSize: 11, display: 'flex', alignItems: 'center', justifyContent: 'center',
                    zIndex: 2,
                  }}
                >
                  {selected ? '✓' : ''}
                </span>
              )}
              <div className="ph-subject-thumb">
                {img ? <img src={img} alt={item.name} /> : <Sparkles size={18} />}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span
                    style={{
                      fontSize: 14.5,
                      fontWeight: 600,
                      color: 'var(--text-primary)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {item.name}
                  </span>
                  {viewCount > 0 && <span className="tag tag-neutral">视图 {viewCount}</span>}
                  {incomplete && <span className="tag tag-warning">待完善</span>}
                </div>
                <div className="ph-subject-desc">{item.description || '暂无描述'}</div>
                {item.category === 'ROLE' && (viewRefs.length > 0 || voiceLabel) && (
                  <div className="ph-subject-meta">
                    {viewRefs.length > 0 && (
                      <div className="ph-subject-views" title={`已生成三视图 ${viewRefs.length}/3`}>
                        {THREE_VIEW_KEYS.map((k) =>
                          views[k] ? <img key={k} src={assetUrl(views[k])} alt={`${item.name}-${k}`} /> : null,
                        )}
                      </div>
                    )}
                    {voiceLabel && (
                      <span className="ph-subject-voice">
                        <AudioLines size={11} />
                        {voiceLabel}
                      </span>
                    )}
                  </div>
                )}
              </div>
              <button
                className="ph-subject-del"
                onClick={(e) => {
                  e.stopPropagation()
                  onCompleteSubject(item)
                }}
                title="补全视图"
                style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: 4 }}
              >
                <Sparkles size={14} />
              </button>
              <button
                className="ph-subject-del"
                onClick={(e) => {
                  e.stopPropagation()
                  onDelete(item)
                }}
                title="删除"
                style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: 4 }}
              >
                <Trash2 size={14} />
              </button>
            </div>
          )
        })}

      </div>

      {selectMode && (
        <div
          style={{
            position: 'sticky', bottom: 12, marginTop: 14, zIndex: 20,
            display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap',
            padding: '10px 14px', borderRadius: 14,
            background: 'var(--bg-card)', border: '1px solid var(--border-default)',
            boxShadow: 'var(--shadow-card)',
          }}
        >
          <span style={{ fontSize: 12.5 }}>已选 <strong>{selectedIds.length}</strong> 个</span>
          <button
            className="btn btn-ghost"
            style={{ height: 30, padding: '0 10px', fontSize: 12.5 }}
            onClick={() => setSelectedIds(visible.map((i) => i.id))}
          >
            全选当前
          </button>
          <button
            className="btn btn-ghost"
            style={{ height: 30, padding: '0 10px', fontSize: 12.5 }}
            onClick={() => setSelectedIds([])}
          >
            清空
          </button>
          <button
            className="btn btn-primary"
            style={{ height: 32, padding: '0 16px', borderRadius: 9999, gap: 6, marginLeft: 'auto' }}
            disabled={!selectedIds.length}
            onClick={() => onBatchGenerate(all.filter((i) => selectedIds.includes(i.id)))}
          >
            <Sparkles size={14} />
            批量生成视图
          </button>
        </div>
      )}
    </div>
  )
}

function IconBtn({
  children,
  title,
  onClick,
  disabled,
  danger,
}: {
  children: ReactNode
  title: string
  onClick: (e: React.MouseEvent) => void
  disabled?: boolean
  danger?: boolean
}) {
  return (
    <button
      title={title}
      disabled={disabled}
      onClick={onClick}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: 26,
        height: 26,
        borderRadius: 8,
        border: '1px solid var(--border-subtle)',
        background: 'var(--bg-card)',
        color: danger ? '#ef4444' : 'var(--text-secondary)',
        cursor: disabled ? 'not-allowed' : 'pointer',
        opacity: disabled ? 0.35 : 1,
      }}
    >
      {children}
    </button>
  )
}

const labelStyle: React.CSSProperties = {
  display: 'block',
  fontSize: 12,
  color: 'var(--text-secondary)',
  marginBottom: 6,
  fontWeight: 600,
}

function Modal({
  title,
  children,
  onClose,
  width = 480,
}: {
  title: string
  children: ReactNode
  onClose: () => void
  width?: number
}) {
  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'rgba(0,0,0,0.45)',
        backdropFilter: 'blur(4px)',
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width,
          maxWidth: '92vw',
          maxHeight: '86vh',
          overflow: 'auto',
          background: 'var(--bg-card)',
          border: '1px solid var(--border-subtle)',
          borderRadius: 18,
          boxShadow: 'var(--shadow-modal)',
          padding: 20,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
          <span style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>{title}</span>
          <button
            onClick={onClose}
            style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: 4 }}
          >
            <X size={16} />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

function ModalActions({
  onCancel,
  onConfirm,
  disabled,
  confirmText = '确定',
}: {
  onCancel: () => void
  onConfirm: () => void
  disabled?: boolean
  confirmText?: string
}) {
  return (
    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 20 }}>
      <button className="btn btn-secondary" onClick={onCancel} style={{ height: 36, padding: '0 16px', borderRadius: 9999 }}>
        取消
      </button>
      <button
        className="btn btn-primary"
        onClick={onConfirm}
        disabled={disabled}
        style={{ height: 36, padding: '0 18px', borderRadius: 9999 }}
      >
        {confirmText}
      </button>
    </div>
  )
}
