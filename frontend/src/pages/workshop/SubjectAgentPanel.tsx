import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useQuery } from '@tanstack/react-query'
import {
  ArrowUp,
  AudioLines,
  Check,
  ImageIcon,
  ImagePlus,
  Layers,
  Loader2,
  Package,
  Palette,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  Upload,
  Users,
  X,
  Zap,
} from 'lucide-react'
import { api, uploadFile } from '../../api/client'

type Category = 'ROLE' | 'SCENE' | 'PROP'

export interface AgentSubject {
  id: number
  category: Category
  name: string
  description?: string
  imagePrompt?: string
  fileRef?: string
  threeViewRefs?: string | null
  refImageRefs?: string | null
  referenceAudioRef?: string | null
}

interface VoiceProfile {
  id: number
  settingId?: number | null
  voiceId: string
}

interface Props {
  projectId: string
  aspectRatio?: string
  /** 项目默认画风：作为风格 Tab 的首位默认项 */
  styleKey?: string | null
  styleSkillId?: number | null
  styleName?: string | null
  subjects: { role: AgentSubject[]; scene: AgentSubject[]; prop: AgentSubject[] }
  voiceProfiles: VoiceProfile[]
  onChanged: () => void
}

interface Question {
  question: string
  options: string[]
}

interface AgentPlan {
  category: Category
  name: string
  description: string
  imagePrompt: string
  views: string[]
  voiceId: string
  voiceLabel: string
  needAudio: boolean
  note: string
}

type Phase = 'input' | 'questions' | 'plan' | 'running' | 'done'

interface Row {
  key: string
  /** 对应的素材视图（一个视图可能生成多张） */
  view: string
  label: string
  status: 'idle' | 'running' | 'done' | 'failed'
  fileRef?: string
  error?: string
}

interface Session {
  idea: string
  phase: Phase
  questions: Question[]
  answers: Record<number, string>
  /** 已提交过的问答轮次（模型偶尔再追问时保留上下文） */
  history: { question: string; answer: string }[]
  note: string
  plan: AgentPlan | null
  views: string[]
  voiceId: string
  audioRef: string
  audioName: string
  /** 本地参考图（仅本次会话使用，生成时作为参考图传入） */
  uploads: { ref: string; name: string }[]
  rows: Row[]
  settingId: number | null
  error: string
}

/** 批量生成主图：每个主体一行，独立状态与重试 */
interface BatchRow {
  settingId: number
  name: string
  status: 'idle' | 'running' | 'done' | 'failed'
  fileRef?: string
  error?: string
  /** 生成前卡片已有的参考图，生成后与产物合并写回 */
  refs: string[]
}

interface BatchState {
  idea: string
  rows: BatchRow[]
  error: string
  running: boolean
}

/** 技能库中的画风技能（仅取生成所需的字段） */
interface StyleSkill {
  id: number
  name: string
  styleKey?: string | null
  description?: string | null
  promptFragment: string
  groupName?: string | null
}

/** /api/models 返回：平台预置 + 用户自定义 */
interface ModelItem {
  id: string
  name: string
  spec?: string | null
  modality: 'IMAGE' | 'VIDEO' | 'THREED'
}

interface ModelDirectory {
  platform: ModelItem[]
  custom: ModelItem[]
}

/** 生图价目（与实扣同源） */
interface RateCard {
  imageTokens?: number
  imageRates?: { model: string; tier: string; tokens: number; perReferenceTokens: number }[]
}

type PopKind = 'skills' | 'model' | 'params' | 'count' | null

/** 项目默认画风在技能库里没有对应技能时，用这个虚拟 id 占位 */
const PROJECT_STYLE_TAB_ID = -1

const VIEW_OPTIONS = [
  { key: 'MAIN', label: '主视图' },
  { key: 'THREE_VIEW', label: '三视图' },
  { key: 'CLOSEUP', label: '特写' },
  { key: 'CLOSEUP_MAIN', label: '特写+主视图' },
  { key: 'OUTFIT', label: '服身分离' },
  { key: 'CLOSEUP_THREE', label: '特写+三视图' },
  { key: 'GROUP', label: '群像' },
]

const VIEW_SUFFIX: Record<string, string> = {
  MAIN: '。全身主视图，正面站姿，完整展示体型、发型、服饰与配饰，纯白背景，专业设定稿，高清画质。',
  OUTFIT: '。服身分离视图：左侧主体全身，右侧单独平铺展示整套服装/外装，细节清晰，纯白背景。',
  CLOSEUP: '。面部/核心细节特写，仅保留主体重点区域，细节清晰，纯白背景，高清。',
  CLOSEUP_MAIN: '。同一画面并排展示特写与全身主视图，形象完全一致，纯白背景。',
  THREE_VIEW: '。三视图：正面、侧面、背面三个全身视角并排展示，形象完全一致，纯白背景。',
  CLOSEUP_THREE: '。四视图组合：正面、侧面、背面全身 + 重点特写，形象完全一致，纯白背景。',
  GROUP: '。群像构图，主要角色/主体同框，主次分明，背景简洁，光影统一。',
}

const VOICE_PRESETS = [
  { id: 'zh-CN-female-warm', label: '温暖女声' },
  { id: 'zh-CN-female-young-clear', label: '清亮少女' },
  { id: 'zh-CN-male-old-warm', label: '沧桑男声' },
  { id: 'zh-CN-male-steady', label: '沉稳男声' },
]

const CATEGORY_LABEL: Record<Category, string> = { ROLE: '角色', SCENE: '场景', PROP: '物品' }

const RATIO_OPTIONS = [
  { value: 'RATIO_16_9', label: '16:9' },
  { value: 'RATIO_9_16', label: '9:16' },
]

const QWEN_IMAGE_MODEL = 'qwen-image'
const PRO_IMAGE_MODEL = 'doubao-seedream-5-0-pro-260628'

/** 各图像模型可用的清晰度档位（与剧集创作的 Agent 参数一致） */
function resolutionOptionsFor(modelId: string): string[] {
  if (modelId === QWEN_IMAGE_MODEL) return ['1K', '2K']
  if (modelId === PRO_IMAGE_MODEL) return ['720P', '1080P']
  return ['720P', '1080P', '4K']
}

function defaultResolutionFor(modelId: string): string {
  return modelId === QWEN_IMAGE_MODEL ? '2K' : '1080P'
}

const COUNT_OPTIONS = [1, 2, 3, 4]

const emptySession = (): Session => ({
  idea: '',
  phase: 'input',
  questions: [],
  answers: {},
  history: [],
  note: '',
  plan: null,
  views: [],
  voiceId: '',
  audioRef: '',
  audioName: '',
  uploads: [],
  rows: [],
  settingId: null,
  error: '',
})

function assetUrl(fileRef?: string | null): string | undefined {
  if (!fileRef) return undefined
  if (/^(https?:|data:|blob:)/i.test(fileRef)) return fileRef
  return '/api/files/' + fileRef
}

function parseJson<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback
  try {
    return JSON.parse(value) as T
  } catch {
    return fallback
  }
}

/** 清晰度档位对应的出图像素面积（与后端 GenerateFrameJobHandler 同口径） */
function imageAreaFor(modelId: string, resolution: string): number {
  const is4K = resolution.toUpperCase() === '4K'
  if (modelId === PRO_IMAGE_MODEL) {
    if (is4K) return 4096 * 4096
    return resolution === '720P' ? 1024 * 1024 : 2048 * 2048
  }
  return is4K ? 5504 * 3040 : 2848 * 1600
}

/** 画面比例 + 清晰度 → 生图尺寸（Seedream 需要明确的宽高） */
function sizeForRatio(ratio: string, resolution: string, modelId: string): string {
  const ratioValue = ratio === 'RATIO_9_16' ? 9 / 16 : 16 / 9
  const area = imageAreaFor(modelId, resolution)
  const align16 = (value: number) => Math.max(256, Math.round(value / 16) * 16)
  return `${align16(Math.sqrt(area * ratioValue))}x${align16(Math.sqrt(area / ratioValue))}`
}

/* ============================ 主体选择弹层 ============================ */

function SubjectPicker({
  subjects,
  initialSelected = [],
  onPickOne,
  onPickMany,
  onClose,
}: {
  subjects: Props['subjects']
  initialSelected?: number[]
  onPickOne: (item: AgentSubject | null) => void
  onPickMany: (items: AgentSubject[]) => void
  onClose: () => void
}) {
  const [keyword, setKeyword] = useState('')
  const [selected, setSelected] = useState<number[]>(initialSelected)
  const kw = keyword.trim().toLowerCase()
  /** 三个分类做成切换页，新建卡片固定在各页首位 */
  const tabs: { key: string; label: string; newName: string; icon: ReactNode; items: AgentSubject[] }[] = [
    { key: 'role', label: '角色', newName: '新建角色', icon: <Users size={13} />, items: subjects.role },
    { key: 'scene', label: '场景', newName: '新建场景', icon: <ImageIcon size={13} />, items: subjects.scene },
    { key: 'prop', label: '道具', newName: '新建道具', icon: <Package size={13} />, items: subjects.prop },
  ]
  const [activeKey, setActiveKey] = useState(() => tabs.find((tab) => tab.items.length)?.key ?? 'role')
  const active = tabs.find((tab) => tab.key === activeKey) ?? tabs[0]
  const items = active.items.filter(
    (item) => !kw || item.name.toLowerCase().includes(kw) || (item.description || '').toLowerCase().includes(kw),
  )
  const allItems = tabs.flatMap((tab) => tab.items)
  const chosen = allItems.filter((item) => selected.includes(item.id))

  const toggle = (id: number) =>
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))

  return (
    <div className="ph-sa-mask" onClick={onClose}>
      <div className="ph-sa-picker" onClick={(e) => e.stopPropagation()}>
        <div className="ph-sa-picker-head">
          <div>
            <div className="ph-sa-picker-title">选择主体</div>
            <div className="ph-sa-picker-sub">新建一张卡片、选择已有主体补素材，或勾选多个主体批量生成主图</div>
          </div>
          <button className="ph-sa-x" onClick={onClose} aria-label="关闭">
            <X size={16} />
          </button>
        </div>

        <div className="ph-sa-search">
          <Search size={14} />
          <input value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="搜索主体名称或描述" />
          {keyword && (
            <button className="ph-search-clear" onClick={() => setKeyword('')} aria-label="清空">
              <X size={13} />
            </button>
          )}
        </div>

        <div className="ph-sa-picker-tabs" role="tablist" aria-label="主体分类">
          {tabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={tab.key === active.key}
              className={`ph-sa-picker-tab${tab.key === active.key ? ' is-active' : ''}`}
              onClick={() => setActiveKey(tab.key)}
            >
              {tab.icon}
              {tab.label}
              <span>{tab.items.length}</span>
            </button>
          ))}
        </div>

        <div className="ph-sa-picker-body" role="tabpanel">
          <div className="ph-sa-picker-grid">
            <button
              className="ph-sa-picker-card ph-sa-picker-card--new"
              onClick={() => {
                setSelected([])
                onPickOne(null)
              }}
            >
              <span className="ph-sa-picker-thumb ph-sa-picker-thumb--new">
                <Plus size={16} />
              </span>
              <span className="ph-sa-picker-info">
                <strong>{active.newName}</strong>
                <em>从零创建卡片，由 Agent 引导补齐素材</em>
              </span>
            </button>
            {items.map((item) => {
              const checked = selected.includes(item.id)
              return (
                <button
                  key={item.id}
                  className={`ph-sa-picker-card${checked ? ' is-checked' : ''}`}
                  aria-pressed={checked}
                  onClick={() => toggle(item.id)}
                >
                  <span className="ph-sa-picker-thumb">
                    {item.fileRef ? <img src={assetUrl(item.fileRef)} alt={item.name} /> : <Sparkles size={15} />}
                    {checked && (
                      <span className="ph-sa-picker-check">
                        <Check size={11} />
                      </span>
                    )}
                  </span>
                  <span className="ph-sa-picker-info">
                    <strong>{item.name}</strong>
                    <em>{item.description || '暂无描述'}</em>
                  </span>
                </button>
              )
            })}
          </div>
          {!items.length && (
            <div className="ph-sa-empty">
              {kw ? `没有匹配的${active.label}，换个关键词试试。` : `还没有${active.label}卡片，点击首位卡片新建。`}
            </div>
          )}
        </div>

        <div className="ph-sa-picker-foot">
          <div className="ph-sa-picker-chosen">
            {chosen.length ? (
              <>
                <span className="ph-sa-picker-count">已选 {chosen.length} 个</span>
                <span className="ph-sa-picker-names">{chosen.map((item) => item.name).join('、')}</span>
              </>
            ) : (
              <span className="ph-sa-picker-count">勾选 2 个以上主体可批量生成主图</span>
            )}
          </div>
          <div className="ph-sa-picker-actions">
            {chosen.length === 1 && (
              <button type="button" className="btn btn-secondary" onClick={() => onPickOne(chosen[0])}>
                为它生成素材
              </button>
            )}
            {chosen.length >= 2 && (
              <button type="button" className="btn btn-primary" onClick={() => onPickMany(chosen)}>
                <Layers size={13} />
                批量生成主图（{chosen.length}）
              </button>
            )}
            {chosen.length > 1 && (
              <button type="button" className="ph-sa-ghost" onClick={() => setSelected([])}>
                清空
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

/* ============================ 主体生成 Agent ============================ */

/** 下拉浮层：挂到 body 并用 fixed 定位，避免被外层 section 的 overflow 裁切 */
function PopLayer({
  open,
  anchorRef,
  side = 'up',
  align = 'right',
  children,
}: {
  open: boolean
  anchorRef: { current: HTMLElement | null }
  side?: 'up' | 'down'
  align?: 'left' | 'right'
  children: ReactNode
}) {
  const [pos, setPos] = useState<{ top?: number; bottom?: number; left?: number; right?: number } | null>(null)

  useEffect(() => {
    if (!open) {
      setPos(null)
      return
    }
    const update = () => {
      const rect = anchorRef.current?.getBoundingClientRect()
      if (!rect) return
      setPos({
        ...(side === 'up' ? { bottom: window.innerHeight - rect.top + 8 } : { top: rect.bottom + 8 }),
        ...(align === 'right' ? { right: window.innerWidth - rect.right } : { left: rect.left }),
      })
    }
    update()
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, true)
    return () => {
      window.removeEventListener('resize', update)
      window.removeEventListener('scroll', update, true)
    }
  }, [open, side, align, anchorRef])

  if (!open || !pos) return null
  return createPortal(
    <div className="ph-sa-pop-layer" data-sa-pop="" style={pos}>
      {children}
    </div>,
    document.body,
  )
}

export default function SubjectAgentPanel({
  projectId,
  aspectRatio,
  styleKey,
  styleSkillId,
  styleName,
  subjects,
  voiceProfiles,
  onChanged,
}: Props) {
  const [target, setTarget] = useState<AgentSubject | null>(null)
  /** 批量模式：勾选 2 个以上主体时为非空 */
  const [batchTargets, setBatchTargets] = useState<AgentSubject[]>([])
  const [batch, setBatch] = useState<BatchState | null>(null)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [sessions, setSessions] = useState<Record<string, Session>>({})
  const audioFiles = useRef<Record<string, File | null>>({})
  /** 本地参考图选择器与上传状态 */
  const refInputRef = useRef<HTMLInputElement | null>(null)
  const [refUploading, setRefUploading] = useState(false)

  /** 顶部：已选生成风格技能 */
  const [styleIds, setStyleIds] = useState<number[]>([])
  /** 底部：模型 / 清晰度 / 生成模式 / 画面比例 / 生成数量 */
  const [modelId, setModelId] = useState('')
  const [ratio, setRatio] = useState(aspectRatio === 'RATIO_9_16' ? 'RATIO_9_16' : 'RATIO_16_9')
  const [resolution, setResolution] = useState('1080P')
  const [genMode, setGenMode] = useState<'reference' | 'text'>('reference')
  const [count, setCount] = useState(1)
  const [pop, setPop] = useState<PopKind>(null)
  const footPopRef = useRef<HTMLDivElement | null>(null)
  const skillPopRef = useRef<HTMLDivElement | null>(null)
  const modelWrapRef = useRef<HTMLDivElement | null>(null)
  const paramsWrapRef = useRef<HTMLDivElement | null>(null)
  const countWrapRef = useRef<HTMLDivElement | null>(null)

  const activeKey = target ? `s${target.id}` : 'new'
  const session = sessions[activeKey] || emptySession()
  const patch = (partial: Partial<Session>) =>
    setSessions((prev) => ({
      ...prev,
      [activeKey]: { ...(prev[activeKey] || emptySession()), ...partial },
    }))

  const allSubjects = useMemo(
    () => [...subjects.role, ...subjects.scene, ...subjects.prop],
    [subjects],
  )

  /** 生成结束后用最新卡片数据刷新左侧缩略图 */
  const displayTarget = useMemo(
    () => (target ? allSubjects.find((item) => item.id === target.id) || target : null),
    [target, allSubjects],
  )

  /** 批量模式：勾选 2 个以上主体时启用；用最新卡片数据刷新选中项 */
  const batchMode = batchTargets.length > 1
  const batchItems = useMemo(
    () =>
      batchTargets
        .map((item) => allSubjects.find((subject) => subject.id === item.id) || item)
        .filter((item): item is AgentSubject => Boolean(item)),
    [batchTargets, allSubjects],
  )

  /* ---- 技能库：画风技能 ---- */
  const { data: styleSkills = [], isFetched: styleSkillsFetched } = useQuery({
    queryKey: ['workshop-skills', 'STYLE'],
    queryFn: () => api<StyleSkill[]>('/api/workshop/skills?category=STYLE'),
  })

  /** 项目默认画风：优先匹配项目绑定的技能，其次按 styleKey 匹配，最后用名称占位 */
  const projectStyleSkill = useMemo(() => {
    if (!styleSkills.length) return null
    if (styleSkillId) {
      const bound = styleSkills.find((skill) => skill.id === styleSkillId)
      if (bound) return bound
    }
    if (styleKey) return styleSkills.find((skill) => skill.styleKey === styleKey) || null
    return null
  }, [styleSkills, styleKey, styleSkillId])

  const projectStyleTab = useMemo(() => {
    const name = projectStyleSkill?.name || styleName?.trim()
    if (!name) return null
    return {
      id: projectStyleSkill?.id ?? PROJECT_STYLE_TAB_ID,
      name,
      description: projectStyleSkill?.description || '项目默认画风',
    }
  }, [projectStyleSkill, styleName])

  /** 默认选中项目画风（风格 Tab 首位） */
  const defaultStyleApplied = useRef(false)
  useEffect(() => {
    if (defaultStyleApplied.current || !styleSkillsFetched) return
    defaultStyleApplied.current = true
    if (projectStyleTab) setStyleIds([projectStyleTab.id])
  }, [styleSkillsFetched, projectStyleTab])

  const toggleStyle = (id: number) =>
    setStyleIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))

  /** 展示用 Tab：项目画风固定在首位，其余为已选技能 */
  const styleTabs = useMemo(() => {
    const tabs: { id: number; name: string; description?: string | null }[] = []
    if (projectStyleTab) tabs.push(projectStyleTab)
    styleSkills.forEach((skill) => {
      if (projectStyleTab && skill.id === projectStyleTab.id) return
      if (styleIds.includes(skill.id)) tabs.push({ id: skill.id, name: skill.name, description: skill.description })
    })
    return tabs
  }, [projectStyleTab, styleSkills, styleIds])

  /** 提交给 Agent 的风格约束 */
  const selectedStyles = useMemo(
    () =>
      styleTabs
        .filter((tab) => styleIds.includes(tab.id))
        .map((tab) => {
          const skill = styleSkills.find((item) => item.id === tab.id)
          return {
            name: tab.name,
            category: 'STYLE' as const,
            promptFragment: skill?.promptFragment || `整体画面风格：${tab.name}`,
          }
        }),
    [styleTabs, styleIds, styleSkills],
  )

  /* ---- 模型与价目 ---- */
  const { data: models } = useQuery({
    queryKey: ['model-directory'],
    queryFn: () => api<ModelDirectory>('/api/models'),
  })
  const { data: rateCard } = useQuery({
    queryKey: ['pricing-video-rates'],
    queryFn: () => api<RateCard>('/api/pricing/video-rates'),
  })
  const imageModels = useMemo(
    () => [
      ...(models?.platform || []).filter((m) => m.modality === 'IMAGE'),
      ...(models?.custom || []).filter((m) => m.modality === 'IMAGE'),
    ],
    [models],
  )
  useEffect(() => {
    if (modelId || !imageModels.length) return
    setModelId(imageModels[0].id)
  }, [imageModels, modelId])
  const currentModel = imageModels.find((m) => m.id === modelId)
  const isCustomModel = !!models?.custom.some((m) => m.id === modelId)

  /** 清晰度档位随模型变化，切换模型后落到该模型的默认档 */
  const resolutionOptions = useMemo(() => resolutionOptionsFor(modelId), [modelId])
  useEffect(() => {
    if (!resolutionOptions.includes(resolution)) setResolution(defaultResolutionFor(modelId))
  }, [modelId, resolution, resolutionOptions])

  /** 可用的参考图（已有主体卡片上的历史素材 + 本次上传的本地图） */
  const referenceRefs = useMemo(() => parseJson<string[]>(target?.refImageRefs, []), [target])
  const hasReference = referenceRefs.length + session.uploads.length > 0
  /** 切换主体时按是否有参考图给出默认生成模式 */
  useEffect(() => {
    setGenMode(hasReference ? 'reference' : 'text')
  }, [activeKey, hasReference])

  /** 上传本地参考图：仅加入本次会话，生成时随请求传给模型 */
  const uploadRefImages = async (files: FileList | null) => {
    if (!files || !files.length) return
    setRefUploading(true)
    try {
      const category = target?.category || session.plan?.category || 'ROLE'
      const baseName = session.plan?.name?.trim() || target?.name || '主体参考图'
      const added: { ref: string; name: string }[] = []
      for (const file of Array.from(files)) {
        const asset = await uploadFile(
          `/api/workshop/projects/${projectId}/assets/upload?category=${category}&name=${encodeURIComponent(baseName + '-参考图')}`,
          file,
        )
        if (asset.fileRef) added.push({ ref: asset.fileRef, name: file.name })
      }
      if (added.length) patch({ uploads: [...session.uploads, ...added] })
    } catch (err: any) {
      patch({ error: err?.message || '参考图上传失败' })
    } finally {
      setRefUploading(false)
      if (refInputRef.current) refInputRef.current.value = ''
    }
  }

  /** 单张预估积分：自定义模型走用户 Key，不消耗平台积分 */
  const perImage = useMemo(() => {
    if (isCustomModel) return 0
    const tier = resolution === '2K' || resolution === '4K' ? '2K' : '1K'
    const rate = rateCard?.imageRates?.find((r) => r.model === modelId && r.tier === tier)
    return rate?.tokens ?? rateCard?.imageTokens ?? 50
  }, [isCustomModel, rateCard, modelId, resolution])
  const totalImages = Math.max(1, session.views.length) * Math.max(1, count)
  /** 批量主图：每个主体固定 1 张 */
  const estimate = perImage * (batchMode ? batchItems.length : totalImages)

  /* ---- 弹层关闭 ---- */
  useEffect(() => {
    if (!pop) return
    const onDown = (e: MouseEvent) => {
      const node = e.target as Node
      // 下拉浮层通过 portal 渲染在 body 上，点击浮层内部不算「点外部」
      if (node instanceof Element && node.closest('[data-sa-pop]')) return
      if (pop === 'skills') {
        if (!skillPopRef.current?.contains(node)) setPop(null)
      } else if (!footPopRef.current?.contains(node)) {
        setPop(null)
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPop(null)
    }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [pop])

  /** 新建模式下方案名称与已有主体重名时，引导用户改为补素材 */
  const duplicate = useMemo(() => {
    if (target || !session.plan) return null
    const name = session.plan.name.trim()
    if (!name) return null
    return allSubjects.find((item) => item.name.trim() === name) || null
  }, [target, session.plan, allSubjects])

  const pick = (item: AgentSubject | null) => {
    setPickerOpen(false)
    setTarget(item)
    setBatchTargets([])
    setBatch(null)
    const key = item ? `s${item.id}` : 'new'
    setSessions((prev) => {
      if (prev[key]) return prev
      const base = emptySession()
      if (item) {
        base.audioRef = item.referenceAudioRef || ''
        base.audioName = item.referenceAudioRef ? '已绑定参考音频' : ''
        const profile = voiceProfiles.find((v) => Number(v.settingId) === item.id)
        if (profile) base.voiceId = profile.voiceId
      }
      return { ...prev, [key]: base }
    })
  }

  /** 批量模式：勾选多个已有主体，直接为每个主体生成一张主图 */
  const pickMany = (items: AgentSubject[]) => {
    if (items.length < 2) return
    setPickerOpen(false)
    setTarget(null)
    setBatchTargets(items)
    setBatch({ idea: '', rows: [], error: '', running: false })
    setPop(null)
  }

  /** 批量生成的提示词：卡片既有信息 + 用户补充要求 + 画风技能 + 主视图约束 */
  const batchPromptFor = (item: AgentSubject, idea: string) => {
    const detail = item.imagePrompt || item.description || ''
    const styles = selectedStyles.map((skill) => skill.promptFragment).join('；')
    const parts = [detail, idea.trim(), styles].filter(Boolean)
    return `${item.name}：${parts.join('；')}${VIEW_SUFFIX.MAIN}`
  }

  const batchImageParams = () => ({
    imageSize: sizeForRatio(ratio, resolution, modelId),
    aspectRatio: ratio === 'RATIO_9_16' ? '9:16' : '16:9',
    resolution,
    model: modelId || undefined,
  })

  /** 单个主体生成主图并写回卡片（新图作主图，旧图并入参考图组） */
  const generateBatchOne = async (item: AgentSubject, idea: string) => {
    const refs = parseJson<string[]>(item.refImageRefs, [])
    const res = await api<{ fileRef?: string }>(`/api/workshop/projects/settings/${item.id}/generate-image`, {
      method: 'POST',
      body: JSON.stringify({
        prompt: batchPromptFor(item, idea),
        ...batchImageParams(),
        refImageRefs: refs.length ? refs : undefined,
      }),
    })
    const fileRef = res?.fileRef || ''
    if (!fileRef) return { fileRef: '', refs }
    const extras = [...new Set([...refs, fileRef])].filter((ref) => ref !== fileRef)
    await api(`/api/workshop/projects/settings/${item.id}`, {
      method: 'PUT',
      body: JSON.stringify({
        fileRef,
        ...(extras.length ? { refImageRefs: JSON.stringify(extras) } : {}),
      }),
    })
    return { fileRef, refs }
  }

  const runBatch = async () => {
    if (!batch || batch.running || batchItems.length < 2) return
    const idea = batch.idea
    let rows: BatchRow[] = batchItems.map((item) => ({
      settingId: item.id,
      name: item.name,
      status: 'idle' as const,
      refs: parseJson<string[]>(item.refImageRefs, []),
    }))
    setBatch((prev) => ({ ...(prev || { idea, rows: [], error: '', running: false }), rows, running: true, error: '', idea }))

    for (let i = 0; i < rows.length; i += 1) {
      rows = rows.map((row, idx) => (idx === i ? { ...row, status: 'running', error: '' } : row))
      setBatch((prev) => (prev ? { ...prev, rows } : prev))
      try {
        const item = batchItems[i]
        const result = await generateBatchOne(item, idea)
        rows = rows.map((row, idx) =>
          idx === i
            ? {
                ...row,
                status: result.fileRef ? 'done' : 'failed',
                fileRef: result.fileRef,
                error: result.fileRef ? '' : '未返回图片',
              }
            : row,
        )
      } catch (err: any) {
        rows = rows.map((row, idx) =>
          idx === i ? { ...row, status: 'failed', error: err?.message || '生成失败' } : row,
        )
      }
      setBatch((prev) => (prev ? { ...prev, rows } : prev))
    }

    const failed = rows.filter((row) => row.status === 'failed').length
    setBatch((prev) =>
      prev ? { ...prev, rows, running: false, error: failed ? `${failed} 个主体生成失败，可单独重试。` : '' } : prev,
    )
    onChanged()
  }

  const retryBatchRow = async (settingId: number) => {
    if (!batch || batch.running) return
    const item = batchItems.find((subject) => subject.id === settingId)
    if (!item) return
    const mark = (patchRow: Partial<BatchRow>) =>
      setBatch((prev) =>
        prev
          ? { ...prev, rows: prev.rows.map((row) => (row.settingId === settingId ? { ...row, ...patchRow } : row)) }
          : prev,
      )
    mark({ status: 'running', error: '' })
    try {
      const result = await generateBatchOne(item, batch.idea)
      mark({
        status: result.fileRef ? 'done' : 'failed',
        fileRef: result.fileRef,
        error: result.fileRef ? '' : '未返回图片',
      })
    } catch (err: any) {
      mark({ status: 'failed', error: err?.message || '生成失败' })
    }
    onChanged()
  }

  const applyPlan = (plan: AgentPlan) => {
    patch({
      phase: 'plan',
      plan,
      views: session.views.length ? session.views : plan.views?.length ? plan.views : ['MAIN'],
      voiceId: plan.voiceId || session.voiceId,
      error: '',
    })
  }

  const callAgent = async (history: { question: string; answer: string }[]) => {
    const res = await api<{
      type?: string
      intro?: string
      questions?: Question[]
      plan?: AgentPlan
    }>(`/api/workshop/projects/${projectId}/subject-agent`, {
      method: 'POST',
      body: JSON.stringify({
        mode: target ? 'existing' : 'new',
        subjectId: target?.id ?? null,
        prompt: session.idea.trim(),
        history,
        skills: selectedStyles.map((skill) => ({
          name: skill.name,
          category: 'STYLE',
          promptFragment: skill.promptFragment,
        })),
      }),
    })
    if (res?.type === 'questions' && res.questions?.length) {
      patch({ phase: 'questions', questions: res.questions, answers: {}, history })
      return
    }
    if (res?.type === 'plan' && res.plan) {
      applyPlan(res.plan)
      return
    }
    patch({ error: 'AI 没有返回有效内容，请重试' })
  }

  const ask = async () => {
    if (!session.idea.trim() || busy) return
    setBusy(true)
    patch({ error: '' })
    try {
      await callAgent([])
    } catch (err: any) {
      patch({ error: err?.message || '请求失败，请重试' })
    } finally {
      setBusy(false)
    }
  }

  const finalize = async () => {
    if (!session.questions.length || busy) return
    const history = [
      ...session.history,
      ...session.questions.map((q, i) => ({
        question: q.question,
        answer: session.answers[i] || '交给 AI 决定',
      })),
    ]
    if (session.note.trim()) history.push({ question: '用户的补充说明', answer: session.note.trim() })
    setBusy(true)
    patch({ error: '' })
    try {
      await callAgent(history)
    } catch (err: any) {
      patch({ error: err?.message || '生成方案失败，请重试' })
    } finally {
      setBusy(false)
    }
  }

  const toggleView = (key: string) => {
    const next = session.views.includes(key)
      ? session.views.filter((v) => v !== key)
      : [...session.views, key]
    patch({ views: next })
  }

  const updatePlan = (partial: Partial<AgentPlan>) => {
    if (!session.plan) return
    patch({ plan: { ...session.plan, ...partial } })
  }

  const setRows = (rows: Row[]) => patch({ rows })

  const run = async () => {
    const plan = session.plan
    if (!plan || busy) return
    const views = session.views.length ? session.views : ['MAIN']
    const perView = Math.max(1, count)
    const name = plan.name.trim() || '未命名主体'
    const rows: Row[] = views.flatMap((view) => {
      const baseLabel = VIEW_OPTIONS.find((v) => v.key === view)?.label || view
      return Array.from({ length: perView }, (_, i) => ({
        key: perView > 1 ? `${view}#${i}` : view,
        view,
        label: perView > 1 ? `${baseLabel} ${i + 1}` : baseLabel,
        status: 'idle' as const,
      }))
    })

    setBusy(true)
    patch({ phase: 'running', rows, error: '' })

    let workingRows = rows
    const produced: string[] = []
    let settingId = target?.id || session.settingId || 0

    try {
      if (!settingId) {
        const created = await api<{ id: number }>(`/api/workshop/projects/${projectId}/settings`, {
          method: 'POST',
          body: JSON.stringify({ category: plan.category, name, description: plan.description }),
        })
        settingId = created.id
        patch({ settingId })
      }

      await api(`/api/workshop/projects/settings/${settingId}`, {
        method: 'PUT',
        body: JSON.stringify({ name, description: plan.description, imagePrompt: plan.imagePrompt }),
      })

      /* ---- 参考音频 ---- */
      let audioRef = session.audioRef
      const audioFile = audioFiles.current[activeKey]
      if (audioFile) {
        const asset = await uploadFile(
          `/api/workshop/projects/${projectId}/assets/upload?category=${plan.category}&name=${encodeURIComponent(name + '-参考音频')}`,
          audioFile,
        )
        audioRef = asset.fileRef || audioRef
        patch({ audioRef, audioName: audioFile.name })
      }
      if (audioRef) {
        await api(`/api/workshop/projects/settings/${settingId}`, {
          method: 'PUT',
          body: JSON.stringify({ referenceAudioRef: audioRef }),
        })
      }

      /* ---- 音色档案 ---- */
      if (plan.category === 'ROLE' && session.voiceId) {
        const profile = voiceProfiles.find((v) => Number(v.settingId) === settingId)
        const payload = {
          settingId,
          voiceId: session.voiceId,
          provider: 'placeholder',
          emotionDefault: '自然',
          speed: 1,
          pitch: 1,
        }
        await api(profile ? `/api/workshop/voice-profiles/${profile.id}` : `/api/workshop/projects/${projectId}/voice-profiles`, {
          method: profile ? 'PUT' : 'POST',
          body: JSON.stringify(payload),
        })
      }

      /* ---- 逐项生图（失败可单独重试） ---- */
      const base = `${name}：${plan.imagePrompt || plan.description || ''}`
      const refs = [
        ...(genMode === 'reference' ? referenceRefs : []),
        ...session.uploads.map((item) => item.ref),
      ]
      const imageParams = {
        imageSize: sizeForRatio(ratio, resolution, modelId),
        aspectRatio: ratio === 'RATIO_9_16' ? '9:16' : '16:9',
        resolution,
        model: modelId || undefined,
      }
      for (let i = 0; i < workingRows.length; i += 1) {
        workingRows = workingRows.map((row, idx) =>
          idx === i ? { ...row, status: 'running' } : row,
        )
        setRows(workingRows)
        try {
          const res = await api<{ fileRef?: string }>(`/api/workshop/projects/settings/${settingId}/generate-image`, {
            method: 'POST',
            body: JSON.stringify({
              prompt: base + (VIEW_SUFFIX[workingRows[i].view] || ''),
              ...imageParams,
              refImageRefs: refs.length ? refs : undefined,
            }),
          })
          const fileRef = res?.fileRef || ''
          if (fileRef) produced.push(fileRef)
          workingRows = workingRows.map((row, idx) =>
            idx === i ? { ...row, status: fileRef ? 'done' : 'failed', fileRef, error: fileRef ? '' : '未返回图片' } : row,
          )
        } catch (err: any) {
          workingRows = workingRows.map((row, idx) =>
            idx === i ? { ...row, status: 'failed', error: err?.message || '生成失败' } : row,
          )
        }
        setRows(workingRows)
      }

      // 主视图优先占用卡片主图：本次生成了 MAIN 就用新图，否则保留原主图
      const producedMain = workingRows.find((row) => row.view === 'MAIN' && row.fileRef)?.fileRef
      const mainRef = producedMain || target?.fileRef || produced[0] || ''
      // 其余产物写入额外视图，排除主图避免重复计数
      const extras = [...new Set([...refs, ...produced])].filter((ref) => ref !== mainRef)
      await api(`/api/workshop/projects/settings/${settingId}`, {
        method: 'PUT',
        body: JSON.stringify({
          ...(mainRef ? { fileRef: mainRef } : {}),
          ...(extras.length ? { refImageRefs: JSON.stringify(extras) } : {}),
        }),
      })

      const failed = workingRows.filter((row) => row.status === 'failed').length
      patch({
        phase: 'done',
        settingId,
        error: failed ? `${failed} 项素材生成失败，可以单独重试。` : '',
      })
    } catch (err: any) {
      patch({ phase: 'done', error: err?.message || '生成失败，请重试' })
    } finally {
      setBusy(false)
      onChanged()
    }
  }

  const retryRow = async (key: string) => {
    const settingId = target?.id || session.settingId
    const plan = session.plan
    const targetRow = session.rows.find((row) => row.key === key)
    if (!settingId || !plan || !targetRow) return
    setRows(session.rows.map((row) => (row.key === key ? { ...row, status: 'running', error: '' } : row)))
    try {
      const name = plan.name.trim() || '未命名主体'
      const refs = [
        ...(genMode === 'reference' ? referenceRefs : []),
        ...session.uploads.map((item) => item.ref),
      ]
      const res = await api<{ fileRef?: string }>(`/api/workshop/projects/settings/${settingId}/generate-image`, {
        method: 'POST',
        body: JSON.stringify({
          prompt: `${name}：${plan.imagePrompt || plan.description || ''}${VIEW_SUFFIX[targetRow.view] || ''}`,
          imageSize: sizeForRatio(ratio, resolution, modelId),
          aspectRatio: ratio === 'RATIO_9_16' ? '9:16' : '16:9',
          resolution,
          model: modelId || undefined,
          refImageRefs: refs.length ? refs : undefined,
        }),
      })
      const fileRef = res?.fileRef || ''
      setRows(
        session.rows.map((row) =>
          row.key === key
            ? { ...row, status: fileRef ? 'done' : 'failed', fileRef, error: fileRef ? '' : '未返回图片' }
            : row,
        ),
      )
      if (fileRef && (targetRow.view === 'MAIN' || !target?.fileRef)) {
        await api(`/api/workshop/projects/settings/${settingId}`, {
          method: 'PUT',
          body: JSON.stringify({ fileRef }),
        })
      }
      onChanged()
    } catch (err: any) {
      setRows(
        session.rows.map((row) =>
          row.key === key ? { ...row, status: 'failed', error: err?.message || '生成失败' } : row,
        ),
      )
    }
  }

  const restart = () => {
    if (target) {
      setSessions((prev) => ({
        ...prev,
        [activeKey]: { ...emptySession(), audioRef: target.referenceAudioRef || '' },
      }))
    } else {
      setSessions((prev) => ({ ...prev, new: emptySession() }))
      setTarget(null)
    }
  }

  const switchToExisting = (item: AgentSubject) => {
    const idea = session.idea
    setTarget(item)
    setSessions((prev) => ({
      ...prev,
      [`s${item.id}`]: { ...(prev[`s${item.id}`] || emptySession()), idea },
    }))
  }

  useEffect(() => {
    if (!pickerOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPickerOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [pickerOpen])

  const doneCount = session.rows.filter((row) => row.status === 'done').length

  /** 底部「积分/发送」：按阶段执行当前主操作 */
  const primary = () => {
    if (batchMode) {
      void runBatch()
      return
    }
    if (session.phase === 'input') void ask()
    else if (session.phase === 'questions') void finalize()
    else if (session.phase === 'plan') void run()
  }
  const sendDisabled = batchMode
    ? !batch || batch.running || batchItems.length < 2
    : busy ||
      session.phase === 'running' ||
      session.phase === 'done' ||
      (session.phase === 'input' && !session.idea.trim()) ||
      (session.phase === 'questions' && !session.questions.length) ||
      (session.phase === 'plan' && (!session.plan?.name.trim() || !session.views.length))
  const sendLabel = batchMode
    ? `批量生成 ${batchItems.length} 张主图`
    : session.phase === 'questions'
      ? '生成方案'
      : session.phase === 'plan'
        ? '确认并生成'
        : '开始提问'

  const viewsLabel = (session.views.length ? session.views : ['MAIN'])
    .map((key) => VIEW_OPTIONS.find((v) => v.key === key)?.label || key)
    .join('、')

  return (
    <>
      <style>{SA_CSS}</style>
      <div className="ph-sa">
        {/* 顶部：生成风格技能 */}
        <div className="ph-sa-tabs" role="tablist" aria-label="生成风格技能">
          {styleTabs.map((tab) => {
            const active = styleIds.includes(tab.id)
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                className={`ph-sa-tab${active ? ' is-active' : ''}`}
                title={`${tab.description || '风格技能'}（点击${active ? '取消' : '选用'}）`}
                onClick={() => toggleStyle(tab.id)}
              >
                <Palette size={13} />
                {tab.name}
              </button>
            )
          })}
          <div className="ph-sa-tab-add-wrap" ref={skillPopRef}>
            <button
              type="button"
              className={`ph-sa-tab-add${pop === 'skills' ? ' is-open' : ''}`}
              onClick={() => setPop((v) => (v === 'skills' ? null : 'skills'))}
              title="添加生成风格技能"
              aria-label="添加生成风格技能"
            >
              <Plus size={13} />
            </button>
            <PopLayer open={pop === 'skills'} anchorRef={skillPopRef} side="down" align="left">
              <div className="ph-sa-pop ph-sa-skill-pop">
                <div className="ph-sa-pop-title">生成风格技能</div>
                <div className="ph-sa-skill-list">
                  {styleSkills.map((skill) => {
                    const active = styleIds.includes(skill.id)
                    return (
                      <button
                        key={skill.id}
                        type="button"
                        className={`ph-sa-skill-opt${active ? ' is-active' : ''}`}
                        onClick={() => toggleStyle(skill.id)}
                      >
                        <span className="ph-sa-skill-copy">
                          <strong>{skill.name}</strong>
                          <em>{skill.groupName || skill.description || skill.promptFragment}</em>
                        </span>
                        {active && <Check size={13} />}
                      </button>
                    )
                  })}
                  {!styleSkills.length && <div className="ph-sa-pop-empty">技能库里还没有画风技能</div>}
                </div>
              </div>
            </PopLayer>
          </div>
        </div>

        {/* 主体：左卡片 + 右工作区 */}
        <div className="ph-sa-body">
          <button
            type="button"
            className={`ph-sa-card${batchMode ? ' is-batch' : ''}`}
            onClick={() => setPickerOpen(true)}
            title={batchMode ? `已选 ${batchItems.length} 个主体，点击调整` : '选择或新建主体'}
          >
            {batchMode ? (
              batchItems[0]?.fileRef ? (
                <img className="ph-sa-card-img" src={assetUrl(batchItems[0].fileRef)} alt={batchItems[0].name} />
              ) : (
                <span className="ph-sa-card-empty">
                  <Layers size={26} />
                  <em>{batchItems.length} 个主体</em>
                </span>
              )
            ) : displayTarget?.fileRef ? (
              <img className="ph-sa-card-img" src={assetUrl(displayTarget.fileRef)} alt={displayTarget.name} />
            ) : (
              <span className="ph-sa-card-empty">
                <Plus size={26} />
                <em>选择/新建主体</em>
              </span>
            )}
            {batchMode && <span className="ph-sa-card-badge">批量 {batchItems.length}</span>}
          </button>

          <div className="ph-sa-work">
            {batchMode && (
              <div className="ph-sa-batch">
                <div className="ph-sa-batch-head">
                  <strong>批量生成主图</strong>
                  <em>共 {batchItems.length} 个主体 · 每个主体 1 张主图</em>
                </div>
                <div className="ph-sa-batch-chips">
                  {batchItems.map((item) => (
                    <span key={item.id} className="ph-sa-batch-chip">
                      <span className="ph-sa-batch-thumb">
                        {item.fileRef ? <img src={assetUrl(item.fileRef)} alt={item.name} /> : <Sparkles size={12} />}
                      </span>
                      {item.name}
                    </span>
                  ))}
                  <button type="button" className="ph-sa-ghost ph-sa-ghost-sm" onClick={() => setPickerOpen(true)}>
                    调整主体
                  </button>
                </div>
                <textarea
                  className="ph-console-input ph-sa-batch-input"
                  rows={4}
                  value={batch?.idea || ''}
                  onChange={(e) => setBatch((prev) => (prev ? { ...prev, idea: e.target.value } : prev))}
                  placeholder="补充统一要求（可选）：例如统一纯白背景、同一画风与光影、半身构图…会与各主体卡片已有的描述共同作为提示词"
                />
                {batch && (batch.rows.length > 0 || batch.running) && (
                  <div className="ph-sa-run">
                    <div className="ph-sa-run-head">
                      <span>
                        {batch.running
                          ? '正在批量生成主图，请稍候…'
                          : `生成完成（${batch.rows.filter((row) => row.status === 'done').length}/${batch.rows.length}）`}
                      </span>
                      {batch.running && <Loader2 size={14} className="ph-spin" />}
                    </div>
                    <div className="ph-sa-rows">
                      {batch.rows.map((row) => (
                        <div key={row.settingId} className={`ph-sa-row ph-sa-row-${row.status}`}>
                          <span className="ph-sa-row-thumb">
                            {row.fileRef ? (
                              <img src={assetUrl(row.fileRef)} alt={row.name} />
                            ) : row.status === 'running' ? (
                              <Loader2 size={15} className="ph-spin" />
                            ) : row.status === 'failed' ? (
                              <X size={15} />
                            ) : (
                              <ImagePlus size={15} />
                            )}
                          </span>
                          <span className="ph-sa-row-info">
                            <strong>{row.name}</strong>
                            <em>
                              {row.status === 'done'
                                ? '主图已更新'
                                : row.status === 'running'
                                  ? '生成中…'
                                  : row.status === 'failed'
                                    ? row.error || '生成失败'
                                    : '等待中'}
                            </em>
                          </span>
                          {row.status === 'failed' && (
                            <button
                              className="ph-sa-ghost ph-sa-ghost-sm"
                              onClick={() => void retryBatchRow(row.settingId)}
                            >
                              重试
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {batch?.error && <div className="ph-sa-error">{batch.error}</div>}
                <div className="ph-sa-hint">
                  每个主体各生成 1 张主图，沿用卡片已有参考图与「生成参数」中的模型 / 清晰度 / 画幅。
                </div>
              </div>
            )}
            {!batchMode && session.uploads.length > 0 && (
              <div className="ph-sa-refs">
                {session.uploads.map((item) => (
                  <span key={item.ref} className="ph-sa-ref">
                    <img src={assetUrl(item.ref)} alt={item.name} title={item.name} />
                    <button
                      type="button"
                      className="ph-sa-ref-x"
                      title="移除参考图"
                      onClick={() => patch({ uploads: session.uploads.filter((u) => u.ref !== item.ref) })}
                    >
                      <X size={10} />
                    </button>
                  </span>
                ))}
                <span className="ph-sa-ref-hint">{session.uploads.length} 张本地参考图</span>
              </div>
            )}
            {!batchMode && session.phase === 'input' && (
              <>
                <textarea
                  className="ph-console-input ph-sa-input"
                  rows={6}
                  value={session.idea}
                  onChange={(e) => patch({ idea: e.target.value })}
                  placeholder={
                    target
                      ? '描述要为该主体补充的素材：所需角度或镜头、表情与动作、服装或道具变化、场景氛围等，Agent 会据此提问确认细节'
                      : '描述你要创建的主体：类别、身份与背景、外形与服饰特征、气质与标志性细节，Agent 会据此提问确认细节'
                  }
                />
                {session.error && <div className="ph-sa-error">{session.error}</div>}
              </>
            )}

            {!batchMode && session.phase === 'questions' && (
              <div className="ph-sa-questions">
                <div className="ph-sa-q-head">
                  <Sparkles size={15} />
                  <span>第 1 轮 · 明确细节</span>
                  <em>
                    {Object.values(session.answers).filter(Boolean).length}/{session.questions.length} 已回答
                  </em>
                </div>
                <div className="ph-sa-qs">
                  {session.questions.map((q, i) => (
                    <div className="ph-sa-q" key={i}>
                      <div className="ph-sa-q-title">
                        {i + 1}. {q.question}
                      </div>
                      <div className="ph-sa-opts">
                        {q.options.map((option) => (
                          <button
                            key={option}
                            className={`ph-sa-opt${session.answers[i] === option ? ' is-active' : ''}`}
                            onClick={() => patch({ answers: { ...session.answers, [i]: session.answers[i] === option ? '' : option } })}
                          >
                            {option}
                          </button>
                        ))}
                        <button
                          className={`ph-sa-opt ph-sa-opt-ai${session.answers[i] === '交给 AI 决定' ? ' is-active' : ''}`}
                          onClick={() =>
                            patch({
                              answers: {
                                ...session.answers,
                                [i]: session.answers[i] === '交给 AI 决定' ? '' : '交给 AI 决定',
                              },
                            })
                          }
                        >
                          交给 AI 决定
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                <input
                  className="input ph-sa-note"
                  value={session.note}
                  onChange={(e) => patch({ note: e.target.value })}
                  placeholder="补充说明（可选）：例如服装要便于打斗、场景是雨夜霓虹街头…"
                />
                <div className="ph-sa-actions">
                  <button className="ph-sa-ghost" onClick={() => patch({ phase: 'input' })}>
                    返回修改描述
                  </button>
                </div>
                {session.error && <div className="ph-sa-error">{session.error}</div>}
              </div>
            )}

            {!batchMode && session.phase === 'plan' && session.plan && (
              <div className="ph-sa-plan">
                <div className="ph-sa-plan-head">
                  <div className="ph-sa-plan-name">
                    <span className={`ph-sa-cat ph-sa-cat-${session.plan.category.toLowerCase()}`}>
                      {CATEGORY_LABEL[session.plan.category]}
                    </span>
                    <strong>{session.plan.name || '未命名主体'}</strong>
                    {target && <em>补充素材</em>}
                  </div>
                  <span className="tag tag-info">{totalImages} 张图片</span>
                </div>

                {duplicate && (
                  <div className="ph-sa-dup">
                    项目里已有同名主体「{duplicate.name}」
                    <button onClick={() => switchToExisting(duplicate)}>改为为它补素材</button>
                  </div>
                )}
                {session.plan.note && <div className="ph-sa-note-line">{session.plan.note}</div>}

                <div className="ph-sa-fields">
                  <label>
                    <span>名称</span>
                    <input
                      className="input"
                      value={session.plan.name}
                      onChange={(e) => updatePlan({ name: e.target.value })}
                    />
                  </label>
                  <label>
                    <span>设定描述</span>
                    <textarea
                      className="input"
                      rows={3}
                      value={session.plan.description}
                      onChange={(e) => updatePlan({ description: e.target.value })}
                    />
                  </label>
                  <label>
                    <span>生图提示词</span>
                    <textarea
                      className="input"
                      rows={4}
                      value={session.plan.imagePrompt}
                      onChange={(e) => updatePlan({ imagePrompt: e.target.value })}
                    />
                  </label>
                </div>

                <div className="ph-sa-materials">
                  <div className="ph-sa-materials-title">要生成的图片素材</div>
                  <div className="ph-sa-chip-row">
                    {session.views.map((key) => (
                      <span key={key} className="ph-sa-chip is-active">
                        <Check size={12} />
                        {VIEW_OPTIONS.find((v) => v.key === key)?.label || key}
                      </span>
                    ))}
                  </div>
                  <div className="ph-sa-hint">
                    {viewsLabel} · {resolution} · 每个视图 {count} 张，可在底部「生成参数 / 生成数量」中调整
                  </div>
                </div>

                {session.plan.category === 'ROLE' && (
                  <div className="ph-sa-audio">
                    <div className="ph-sa-materials-title">
                      <AudioLines size={13} /> 音频素材
                    </div>
                    <div className="ph-sa-audio-row">
                      <select
                        className="input ph-sa-select"
                        value={session.voiceId}
                        onChange={(e) => patch({ voiceId: e.target.value })}
                      >
                        <option value="">不绑定音色</option>
                        {VOICE_PRESETS.map((voice) => (
                          <option key={voice.id} value={voice.id}>
                            {voice.label}
                          </option>
                        ))}
                      </select>
                      <label className="btn btn-secondary ph-sa-upload">
                        <Upload size={13} />
                        {session.audioName || '上传参考音频'}
                        <input
                          type="file"
                          accept="audio/*"
                          hidden
                          onChange={(e) => {
                            const file = e.target.files?.[0]
                            if (file) {
                              audioFiles.current[activeKey] = file
                              patch({ audioName: file.name })
                            }
                            e.target.value = ''
                          }}
                        />
                      </label>
                      {(session.audioName || session.audioRef) && (
                        <button
                          className="ph-sa-ghost ph-sa-ghost-sm"
                          onClick={() => {
                            audioFiles.current[activeKey] = null
                            patch({ audioName: '', audioRef: '' })
                          }}
                        >
                          移除
                        </button>
                      )}
                    </div>
                    <div className="ph-sa-hint">音色档案会绑定到主体；参考音频将作为素材上传并与卡片关联。</div>
                  </div>
                )}

                <div className="ph-sa-actions">
                  <button
                    className="ph-sa-ghost"
                    onClick={() => patch({ phase: 'questions' })}
                    disabled={!session.questions.length}
                  >
                    返回问题
                  </button>
                </div>
                {session.error && <div className="ph-sa-error">{session.error}</div>}
              </div>
            )}

            {!batchMode && (session.phase === 'running' || session.phase === 'done') && (
              <div className="ph-sa-run">
                <div className="ph-sa-run-head">
                  <span>
                    {session.phase === 'running'
                      ? '正在生成素材，请稍候…'
                      : `生成完成（${doneCount}/${session.rows.length}）`}
                  </span>
                  {session.phase === 'running' && <Loader2 size={14} className="ph-spin" />}
                </div>
                <div className="ph-sa-rows">
                  {session.rows.map((row) => (
                    <div key={row.key} className={`ph-sa-row ph-sa-row-${row.status}`}>
                      <span className="ph-sa-row-thumb">
                        {row.fileRef ? (
                          <img src={assetUrl(row.fileRef)} alt={row.label} />
                        ) : row.status === 'running' ? (
                          <Loader2 size={15} className="ph-spin" />
                        ) : row.status === 'failed' ? (
                          <X size={15} />
                        ) : (
                          <ImagePlus size={15} />
                        )}
                      </span>
                      <span className="ph-sa-row-info">
                        <strong>{row.label}</strong>
                        <em>
                          {row.status === 'done'
                            ? '已完成'
                            : row.status === 'running'
                              ? '生成中…'
                              : row.status === 'failed'
                                ? row.error || '生成失败'
                                : '等待中'}
                        </em>
                      </span>
                      {row.status === 'failed' && (
                        <button className="ph-sa-ghost ph-sa-ghost-sm" onClick={() => retryRow(row.key)}>
                          重试
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                {session.error && <div className="ph-sa-error">{session.error}</div>}
                {session.phase === 'done' && (
                  <div className="ph-sa-actions">
                    <button className="ph-sa-ghost" onClick={restart}>
                      {target ? '再生成一批' : '重新开始'}
                    </button>
                    <button className="btn btn-primary ph-sa-primary" onClick={() => setPickerOpen(true)}>
                      选择其他主体
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* 底部：上传本地参考图 + 模型 / 参数 / 数量 / 积分发送 */}
        <div className="ph-sa-foot">
          <button
            type="button"
            className="ph-sa-plus"
            onClick={() => refInputRef.current?.click()}
            disabled={refUploading}
            title="上传本地参考图（仅本次生成使用）"
          >
            {refUploading ? <Loader2 size={14} className="ph-spin" /> : <Plus size={14} />}
          </button>
          <input
            ref={refInputRef}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(e) => uploadRefImages(e.target.files)}
          />

          <div className="ph-sa-foot-right" ref={footPopRef}>
            <div className="ph-sa-chip-wrap" ref={modelWrapRef}>
              <button
                type="button"
                className={`ph-sa-chip-btn${pop === 'model' ? ' is-open' : ''}`}
                onClick={() => setPop((v) => (v === 'model' ? null : 'model'))}
                title={currentModel?.name || '选择生图模型'}
              >
                <ImageIcon size={13} />
                <span className="ph-sa-chip-btn-text">{currentModel?.name || '模型选择'}</span>
              </button>
              <PopLayer open={pop === 'model'} anchorRef={modelWrapRef}>
                <div className="ph-sa-pop">
                  <div className="ph-sa-pop-title">生图模型</div>
                  <div className="ph-sa-model-list">
                    <div className="ph-sa-pop-group">平台模型</div>
                    {(models?.platform || [])
                      .filter((m) => m.modality === 'IMAGE')
                      .map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          className={`ph-sa-model-row${m.id === modelId ? ' is-active' : ''}`}
                          onClick={() => {
                            setModelId(m.id)
                            setPop(null)
                          }}
                        >
                          <span className="ph-sa-model-copy">
                            <strong>{m.name}</strong>
                            {m.spec && <em>{m.spec}</em>}
                          </span>
                          {m.id === modelId && <Check size={13} />}
                        </button>
                      ))}
                    <div className="ph-sa-pop-group">自定义模型</div>
                    {(models?.custom || []).filter((m) => m.modality === 'IMAGE').length ? (
                      (models?.custom || [])
                        .filter((m) => m.modality === 'IMAGE')
                        .map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            className={`ph-sa-model-row${m.id === modelId ? ' is-active' : ''}`}
                            onClick={() => {
                              setModelId(m.id)
                              setPop(null)
                            }}
                          >
                            <span className="ph-sa-model-copy">
                              <strong>{m.name}</strong>
                              <em>{m.spec || '使用自己的 Key，不消耗平台积分'}</em>
                            </span>
                            {m.id === modelId && <Check size={13} />}
                          </button>
                        ))
                    ) : (
                      <div className="ph-sa-pop-empty">暂无自定义模型</div>
                    )}
                  </div>
                </div>
              </PopLayer>
            </div>

            <div className="ph-sa-chip-wrap" ref={paramsWrapRef}>
              <button
                type="button"
                className={`ph-sa-chip-btn${pop === 'params' ? ' is-open' : ''}`}
                onClick={() => setPop((v) => (v === 'params' ? null : 'params'))}
                title="生成模式 / 清晰度 / 画面比例与素材视图"
              >
                <SlidersHorizontal size={13} />
                生成参数
              </button>
              <PopLayer open={pop === 'params'} anchorRef={paramsWrapRef}>
                <div className="ph-sa-pop ph-sa-params-pop">
                  <div className="ph-sa-pop-title">生成模式</div>
                  <div className="ph-sa-chips">
                    <button
                      type="button"
                      className={`ph-sa-chip${genMode === 'text' ? ' is-active' : ''}`}
                      onClick={() => setGenMode('text')}
                    >
                      {genMode === 'text' && <Check size={12} />}
                      文字生图
                    </button>
                    <button
                      type="button"
                      className={`ph-sa-chip${genMode === 'reference' ? ' is-active' : ''}`}
                      disabled={!hasReference}
                      onClick={() => setGenMode('reference')}
                    >
                      {genMode === 'reference' && <Check size={12} />}
                      参考生图
                    </button>
                  </div>
                  {genMode === 'reference' && !hasReference && (
                    <div className="ph-sa-hint">暂无可用参考图，可点左下角「+」上传本地图片</div>
                  )}

                  <div className="ph-sa-pop-title" style={{ marginTop: 12 }}>
                    清晰度
                  </div>
                  <div className="ph-sa-seg">
                    {resolutionOptions.map((option) => (
                      <button
                        key={option}
                        type="button"
                        className={`ph-sa-seg-btn${resolution === option ? ' is-active' : ''}`}
                        onClick={() => setResolution(option)}
                      >
                        {option}
                      </button>
                    ))}
                  </div>

                  <div className="ph-sa-pop-title" style={{ marginTop: 12 }}>
                    画面比例
                  </div>
                  <div className="ph-sa-seg">
                    {RATIO_OPTIONS.map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        className={`ph-sa-seg-btn${ratio === option.value ? ' is-active' : ''}`}
                        onClick={() => setRatio(option.value)}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                  {!batchMode && (
                    <>
                      <div className="ph-sa-pop-title" style={{ marginTop: 12 }}>
                        素材视图
                      </div>
                      <div className="ph-sa-chips">
                        {VIEW_OPTIONS.map((view) => {
                          const on = session.views.includes(view.key)
                          return (
                            <button
                              key={view.key}
                              type="button"
                              className={`ph-sa-chip${on ? ' is-active' : ''}`}
                              onClick={() => toggleView(view.key)}
                            >
                              {on && <Check size={12} />}
                              {view.label}
                            </button>
                          )
                        })}
                      </div>
                      {!session.views.length && <div className="ph-sa-hint">至少选择一项图片素材</div>}
                    </>
                  )}
                  {batchMode && <div className="ph-sa-hint" style={{ marginTop: 12 }}>批量模式固定为每个主体生成 1 张主图</div>}
                </div>
              </PopLayer>
            </div>

            {!batchMode && (
            <div className="ph-sa-chip-wrap" ref={countWrapRef}>
              <button
                type="button"
                className={`ph-sa-chip-btn${pop === 'count' ? ' is-open' : ''}`}
                onClick={() => setPop((v) => (v === 'count' ? null : 'count'))}
                title="每个视图生成的张数"
              >
                <Layers size={13} />
                生成数量 {count}
              </button>
              <PopLayer open={pop === 'count'} anchorRef={countWrapRef}>
                <div className="ph-sa-pop ph-sa-count-pop">
                  <div className="ph-sa-pop-title">每个视图生成张数</div>
                  <div className="ph-sa-seg">
                    {COUNT_OPTIONS.map((n) => (
                      <button
                        key={n}
                        type="button"
                        className={`ph-sa-seg-btn${count === n ? ' is-active' : ''}`}
                        onClick={() => {
                          setCount(n)
                          setPop(null)
                        }}
                      >
                        {n} 张
                      </button>
                    ))}
                  </div>
                </div>
              </PopLayer>
            </div>
            )}

            <button
              type="button"
              className="ph-sa-send"
              onClick={primary}
              disabled={sendDisabled}
              title={
                isCustomModel
                  ? `${sendLabel}（自定义模型不消耗平台积分）`
                  : `${sendLabel} · 预计消耗 ${estimate} 积分`
              }
            >
              {busy || session.phase === 'running' || batch?.running ? (
                <Loader2 size={15} className="ph-spin" />
              ) : (
                <>
                  <Zap size={12} />
                  <span className="ph-sa-send-num">{estimate}</span>
                  <span className="ph-sa-send-sep" />
                  <ArrowUp size={15} strokeWidth={2.6} />
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {pickerOpen &&
        createPortal(
          <SubjectPicker
            subjects={subjects}
            initialSelected={batchMode ? batchItems.map((item) => item.id) : []}
            onPickOne={pick}
            onPickMany={pickMany}
            onClose={() => setPickerOpen(false)}
          />,
          document.body,
        )}
    </>
  )
}

const SA_CSS = `
  .ph-sa { display: flex; flex-direction: column; gap: 14px; }

  /* 顶部：生成风格技能（沿用剧本创作 Agent 的 Tab 设计） */
  .ph-sa-tabs {
    display: flex; align-items: center; gap: 4px; margin: 0; padding-bottom: 1px;
    border-bottom: 1px solid var(--border-subtle); overflow-x: auto; scrollbar-width: none;
  }
  .ph-sa-tabs::-webkit-scrollbar { display: none; }
  .ph-sa-tab {
    position: relative; display: inline-flex; align-items: center; gap: 7px; height: 40px;
    padding: 0 14px; border: none; border-radius: 12px 12px 0 0; background: transparent;
    color: var(--text-secondary); font-size: 13.5px; font-weight: 600; white-space: nowrap;
    cursor: pointer; transition: color 200ms var(--ease-out), background 200ms var(--ease-out);
  }
  .ph-sa-tab:hover { color: var(--text-primary); background: var(--bg-hover); }
  .ph-sa-tab.is-active { color: color-mix(in srgb, var(--accent) 76%, var(--text-primary)); }
  .ph-sa-tab.is-active::after {
    content: ''; position: absolute; left: 14px; right: 14px; bottom: -1px;
    height: 2px; border-radius: 2px 2px 0 0; background: var(--accent);
  }
  .ph-sa-tab-add-wrap { position: relative; margin-left: 6px; flex-shrink: 0; }
  .ph-sa-tab-add {
    min-width: 64px; height: 40px; padding: 0 14px;
    display: inline-flex; align-items: center; justify-content: center;
    border-radius: 12px 12px 0 0; border: none; background: transparent;
    color: var(--text-secondary); font-size: 13.5px; font-weight: 600; cursor: pointer;
    transition: color 200ms var(--ease-out), background 200ms var(--ease-out);
  }
  .ph-sa-tab-add:hover, .ph-sa-tab-add.is-open {
    color: var(--text-primary); background: var(--bg-hover);
  }

  /* 主体：左卡片 + 右工作区 */
  .ph-sa-body { display: flex; gap: 16px; align-items: stretch; }
  .ph-sa-card {
    position: relative;
    width: 156px; flex-shrink: 0; padding: 0; display: flex; flex-direction: column;
    border: 1px solid var(--border-subtle); border-radius: 14px; overflow: hidden;
    background: var(--bg-card); cursor: pointer; transition: border-color 160ms ease;
  }
  .ph-sa-card.is-batch { border-color: color-mix(in srgb, var(--accent) 55%, var(--border-default)); }
  .ph-sa-card-badge {
    position: absolute; left: 8px; top: 8px; padding: 2px 8px; border-radius: 9999px;
    background: var(--accent); color: #fff; font-size: 11px; font-weight: 650;
  }
  .ph-sa-card:hover { border-color: color-mix(in srgb, var(--accent) 45%, var(--border-default)); }
  .ph-sa-card-img { flex: 1; width: 100%; height: auto; min-height: 168px; object-fit: cover; display: block; background: var(--bg-hover); }
  .ph-sa-card-empty {
    flex: 1; min-height: 168px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px;
    color: var(--text-muted); background: color-mix(in srgb, var(--bg-hover) 40%, transparent);
  }
  .ph-sa-card-empty em { font-style: normal; font-size: 12px; }
  .ph-sa-work { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 12px; }
  .ph-sa-input { min-height: 168px; width: 100%; }
  .ph-sa-error { font-size: 12px; color: #d9534f; }
  .ph-sa-refs { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
  .ph-sa-ref { position: relative; width: 52px; height: 52px; border-radius: 10px; overflow: hidden; border: 1px solid var(--border-subtle); background: var(--bg-hover); }
  .ph-sa-ref img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .ph-sa-ref-x {
    position: absolute; top: 2px; right: 2px; width: 16px; height: 16px;
    display: inline-flex; align-items: center; justify-content: center;
    border: none; border-radius: 50%; background: rgba(0, 0, 0, 0.55); color: #fff; cursor: pointer; padding: 0;
  }
  .ph-sa-ref-hint { font-size: 11.5px; color: var(--text-muted); }

  .ph-sa-questions, .ph-sa-plan, .ph-sa-run { display: flex; flex-direction: column; gap: 14px; }

  /* 批量生成主图 */
  .ph-sa-batch { display: flex; flex-direction: column; gap: 12px; }
  .ph-sa-batch-head { display: flex; align-items: baseline; gap: 10px; }
  .ph-sa-batch-head strong { font-size: 14px; font-weight: 600; color: var(--text-primary); }
  .ph-sa-batch-head em { font-style: normal; font-size: 11.5px; color: var(--text-muted); }
  .ph-sa-batch-chips { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
  .ph-sa-batch-chip {
    display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 10px 0 4px;
    border-radius: 9999px; border: 1px solid var(--border-subtle); background: var(--bg-card);
    font-size: 12px; color: var(--text-primary); max-width: 200px;
  }
  .ph-sa-batch-thumb {
    width: 22px; height: 22px; border-radius: 50%; overflow: hidden; flex-shrink: 0;
    display: inline-flex; align-items: center; justify-content: center;
    background: var(--bg-hover); color: var(--text-muted);
  }
  .ph-sa-batch-thumb img { width: 100%; height: 100%; object-fit: cover; }
  .ph-sa-batch-input { min-height: 96px; width: 100%; }
  .ph-sa-q-head { display: flex; align-items: center; gap: 8px; font-size: 14px; font-weight: 600; color: var(--text-primary); }
  .ph-sa-q-head svg { color: var(--accent); }
  .ph-sa-q-head em { margin-left: auto; font-style: normal; font-size: 11.5px; color: var(--text-muted); }
  .ph-sa-qs { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 12px; }
  .ph-sa-q {
    border: 1px solid var(--border-subtle); border-radius: 16px; padding: 14px 14px 12px;
    background: color-mix(in srgb, var(--bg-hover) 30%, var(--bg-card));
  }
  .ph-sa-q-title { font-size: 13px; font-weight: 600; line-height: 1.6; color: var(--text-primary); margin-bottom: 10px; }
  .ph-sa-opts { display: flex; flex-wrap: wrap; gap: 7px; }
  .ph-sa-opt {
    padding: 6px 11px; border-radius: 9999px; border: 1px solid var(--border-subtle); background: transparent;
    color: var(--text-secondary); font-size: 12px; cursor: pointer; transition: all 160ms ease;
  }
  .ph-sa-opt:hover { border-color: var(--border-default); color: var(--text-primary); }
  .ph-sa-opt.is-active { border-color: color-mix(in srgb, var(--accent) 60%, transparent); background: var(--accent-light); color: var(--text-primary); }
  .ph-sa-opt-ai.is-active { border-style: dashed; }
  .ph-sa-note { width: 100%; height: 38px; }

  .ph-sa-plan {
    border: 1px solid var(--border-subtle); border-radius: 18px; padding: 16px;
    background: color-mix(in srgb, var(--bg-hover) 26%, var(--bg-card));
  }
  .ph-sa-plan-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
  .ph-sa-plan-name { display: flex; align-items: center; gap: 8px; min-width: 0; }
  .ph-sa-plan-name strong { font-size: 15px; }
  .ph-sa-plan-name em { font-style: normal; font-size: 11px; color: var(--text-muted); border: 1px solid var(--border-subtle); border-radius: 9999px; padding: 1px 7px; }
  .ph-sa-cat { font-size: 11px; padding: 2px 8px; border-radius: 9999px; }
  .ph-sa-cat-role { background: color-mix(in srgb, #6c8cff 16%, transparent); color: #6c8cff; }
  .ph-sa-cat-scene { background: color-mix(in srgb, #27b48a 16%, transparent); color: #27b48a; }
  .ph-sa-cat-prop { background: color-mix(in srgb, #d9952b 16%, transparent); color: #d9952b; }
  .ph-sa-dup {
    display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 10px; padding: 8px 11px;
    border-radius: 10px; background: color-mix(in srgb, #d9952b 12%, transparent);
    color: var(--text-secondary); font-size: 12px;
  }
  .ph-sa-dup button { border: none; background: none; color: var(--accent); font-size: 12px; font-weight: 600; cursor: pointer; text-decoration: underline; }
  .ph-sa-note-line { font-size: 12px; color: var(--text-muted); margin-top: 8px; line-height: 1.6; }
  .ph-sa-fields { display: grid; grid-template-columns: 1fr; gap: 10px; margin-top: 12px; }
  .ph-sa-fields label { display: flex; flex-direction: column; gap: 6px; font-size: 12px; color: var(--text-secondary); }
  .ph-sa-fields .input { width: 100%; }
  .ph-sa-materials, .ph-sa-audio { margin-top: 14px; }
  .ph-sa-materials-title { display: flex; align-items: center; gap: 6px; font-size: 12.5px; font-weight: 600; color: var(--text-primary); margin-bottom: 8px; }
  .ph-sa-chips { display: flex; flex-wrap: wrap; gap: 7px; }
  .ph-sa-chip-row { display: flex; flex-wrap: wrap; gap: 7px; }
  .ph-sa-chip-row .ph-sa-chip { cursor: default; }
  .ph-sa-chip {
    display: inline-flex; align-items: center; gap: 5px; padding: 6px 11px; border-radius: 9999px;
    border: 1px solid var(--border-subtle); background: transparent; color: var(--text-secondary);
    font-size: 12px; cursor: pointer; transition: all 160ms ease;
  }
  .ph-sa-chip.is-active { border-color: color-mix(in srgb, var(--accent) 60%, transparent); background: var(--accent-light); color: var(--text-primary); }
  .ph-sa-chip:disabled { opacity: 0.45; cursor: not-allowed; }
  .ph-sa-audio-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .ph-sa-select { min-width: 150px; height: 34px; }
  .ph-sa-upload { cursor: pointer; }
  .ph-sa-hint { margin-top: 6px; font-size: 11.5px; color: var(--text-muted); }
  .ph-sa-actions { display: flex; align-items: center; justify-content: flex-end; gap: 10px; flex-wrap: wrap; }
  .ph-sa-primary { height: 36px; padding: 0 16px; border-radius: 9999px; display: inline-flex; align-items: center; gap: 6px; }
  .ph-sa-ghost {
    height: 34px; padding: 0 14px; border-radius: 9999px; border: 1px solid var(--border-subtle);
    background: transparent; color: var(--text-secondary); font-size: 12.5px; cursor: pointer; transition: all 160ms ease;
  }
  .ph-sa-ghost:hover:not(:disabled) { background: var(--bg-hover); color: var(--text-primary); }
  .ph-sa-ghost:disabled { opacity: 0.45; cursor: not-allowed; }
  .ph-sa-ghost-sm { height: 28px; padding: 0 10px; font-size: 11.5px; border-radius: 8px; }

  .ph-sa-run { border: 1px solid var(--border-subtle); border-radius: 18px; padding: 14px 16px; }
  .ph-sa-run-head { display: flex; align-items: center; gap: 8px; font-size: 13.5px; font-weight: 600; color: var(--text-primary); }
  .ph-sa-run-head svg { color: var(--accent); }
  .ph-sa-rows { display: flex; flex-direction: column; gap: 8px; margin-top: 12px; }
  .ph-sa-row { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 12px; border: 1px solid var(--border-subtle); }
  .ph-sa-row-done { background: color-mix(in srgb, #27b48a 6%, transparent); }
  .ph-sa-row-failed { background: color-mix(in srgb, #d9534f 7%, transparent); }
  .ph-sa-row-thumb { width: 44px; height: 44px; flex-shrink: 0; border-radius: 10px; overflow: hidden; display: inline-flex; align-items: center; justify-content: center; background: var(--bg-hover); color: var(--text-muted); }
  .ph-sa-row-thumb img { width: 100%; height: 100%; object-fit: cover; }
  .ph-sa-row-info { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .ph-sa-row-info strong { font-size: 12.5px; color: var(--text-primary); }
  .ph-sa-row-info em { font-style: normal; font-size: 11.5px; color: var(--text-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .ph-sa-row .ph-sa-ghost-sm { margin-left: auto; }

  /* 底部工具栏 */
  .ph-sa-foot { display: flex; align-items: center; gap: 8px; }
  .ph-sa-plus {
    width: 30px; height: 30px; flex-shrink: 0; display: inline-flex; align-items: center; justify-content: center;
    border-radius: 50%; border: 1px dashed color-mix(in srgb, var(--accent) 50%, transparent); background: transparent;
    color: var(--accent); cursor: pointer;
    transition: transform 280ms var(--ease-out), background 200ms ease, border-color 200ms ease, box-shadow 200ms ease;
  }
  .ph-sa-plus:hover {
    transform: rotate(90deg) scale(1.06);
    background: var(--accent-light); border-color: var(--accent); border-style: solid;
    box-shadow: 0 0 0 4px var(--accent-light);
  }
  .ph-sa-plus:active { transform: rotate(90deg) scale(0.94); }
  .ph-sa-plus:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
  .ph-sa-foot-right { margin-left: auto; display: flex; align-items: center; gap: 6px; min-width: 0; }
  .ph-sa-chip-wrap { position: relative; }
  .ph-sa-chip-btn {
    display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 12px;
    border-radius: 9999px; border: 1px solid var(--border-subtle); background: var(--bg-card);
    color: var(--text-secondary); font-size: 12px; cursor: pointer; transition: all 160ms ease;
    white-space: nowrap; max-width: 168px;
  }
  .ph-sa-chip-btn:hover { border-color: var(--border-default); color: var(--text-primary); }
  .ph-sa-chip-btn.is-open {
    color: var(--text-primary); background: var(--accent-light);
    border-color: color-mix(in srgb, var(--accent) 55%, transparent);
  }
  .ph-sa-chip-btn-text { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .ph-sa-send {
    display: inline-flex; align-items: center; gap: 6px; height: 34px; padding: 0 12px;
    border: none; border-radius: 9999px; color: #fff; cursor: pointer;
    background-color: var(--accent);
    background-image: linear-gradient(135deg, rgba(255,255,255,0.18), rgba(255,255,255,0) 62%);
    transition: filter 160ms ease, opacity 160ms ease;
  }
  .ph-sa-send:hover:not(:disabled) { filter: brightness(1.06); }
  .ph-sa-send:disabled { opacity: 0.42; cursor: not-allowed; }
  .ph-sa-send-num { font-size: 12px; font-weight: 700; font-variant-numeric: tabular-nums; letter-spacing: 0.2px; }
  .ph-sa-send-sep { width: 1px; height: 14px; background: rgba(255,255,255,0.35); }

  /* 弹出面板：外层 PopLayer 负责 fixed 定位，避免被 section 的 overflow 裁切 */
  .ph-sa-pop-layer { position: fixed; z-index: 1200; }
  .ph-sa-pop {
    min-width: 228px; max-height: 340px; overflow: auto; padding: 12px;
    border-radius: 14px; border: 1px solid var(--border-subtle); background: var(--bg-card);
    box-shadow: 0 22px 50px -26px rgba(0, 0, 0, 0.55);
    animation: ph-sa-pop-in 140ms var(--ease-out);
  }
  .ph-sa-skill-pop { width: 288px; }
  .ph-sa-params-pop { width: 300px; }
  .ph-sa-count-pop { width: 232px; }
  @keyframes ph-sa-pop-in {
    from { opacity: 0; transform: translateY(4px); }
    to { opacity: 1; transform: translateY(0); }
  }
  .ph-sa-pop-title { font-size: 12px; font-weight: 700; color: var(--text-primary); margin-bottom: 8px; }
  .ph-sa-pop-group { font-size: 10.5px; font-weight: 600; color: var(--text-muted); margin: 8px 0 4px; }
  .ph-sa-pop-empty { padding: 14px 0; text-align: center; font-size: 11.5px; color: var(--text-muted); }
  .ph-sa-skill-list, .ph-sa-model-list { display: flex; flex-direction: column; gap: 4px; }
  .ph-sa-skill-opt, .ph-sa-model-row {
    display: flex; align-items: center; gap: 8px; width: 100%; text-align: left;
    padding: 7px 8px; border-radius: 9px; border: 1px solid transparent; background: transparent;
    color: var(--text-primary); cursor: pointer; transition: all 150ms ease;
  }
  .ph-sa-skill-opt:hover, .ph-sa-model-row:hover { background: var(--bg-hover); }
  .ph-sa-skill-opt.is-active, .ph-sa-model-row.is-active {
    background: var(--accent-light); border-color: color-mix(in srgb, var(--accent) 45%, transparent);
  }
  .ph-sa-skill-copy, .ph-sa-model-copy { display: flex; flex-direction: column; gap: 2px; min-width: 0; flex: 1; }
  .ph-sa-skill-copy strong, .ph-sa-model-copy strong { font-size: 12.5px; font-weight: 600; }
  .ph-sa-skill-copy em, .ph-sa-model-copy em {
    font-style: normal; font-size: 10.5px; color: var(--text-muted);
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }
  .ph-sa-seg { display: flex; gap: 4px; padding: 3px; border-radius: 10px; background: var(--bg-hover); }
  .ph-sa-seg-btn {
    flex: 1; height: 26px; border: none; border-radius: 8px; background: transparent;
    color: var(--text-secondary); font-size: 11.5px; cursor: pointer; transition: all 150ms ease;
  }
  .ph-sa-seg-btn:hover { color: var(--text-primary); }
  .ph-sa-seg-btn.is-active { background: var(--bg-card); color: var(--text-primary); font-weight: 600; box-shadow: 0 1px 3px rgba(0,0,0,0.12); }

  .ph-sa-mask {
    position: fixed; inset: 0; z-index: 120; display: flex; align-items: center; justify-content: center;
    background: color-mix(in srgb, #000 55%, transparent); backdrop-filter: blur(3px); padding: 24px;
  }
  .ph-sa-picker {
    width: min(760px, 100%); max-height: min(80vh, 720px); display: flex; flex-direction: column; gap: 12px;
    padding: 20px; border-radius: 22px; background: var(--bg-card); border: 1px solid var(--border-subtle);
    box-shadow: 0 30px 80px -40px rgba(0, 0, 0, 0.6);
  }
  .ph-sa-picker-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
  .ph-sa-picker-title { font-size: 17px; font-weight: 600; color: var(--text-primary); }
  .ph-sa-picker-sub { margin-top: 4px; font-size: 12px; color: var(--text-muted); }
  .ph-sa-x {
    width: 30px; height: 30px; display: inline-flex; align-items: center; justify-content: center;
    border-radius: 9px; border: 1px solid var(--border-subtle); background: transparent;
    color: var(--text-secondary); cursor: pointer;
  }
  .ph-sa-x:hover { background: var(--bg-hover); color: var(--text-primary); }
  .ph-sa-search {
    display: flex; align-items: center; gap: 8px; height: 38px; padding: 0 12px; border-radius: 12px;
    border: 1px solid var(--border-subtle); background: color-mix(in srgb, var(--bg-hover) 45%, var(--bg-card)); color: var(--text-muted);
  }
  .ph-sa-search input { flex: 1; border: none; outline: none; background: transparent; color: var(--text-primary); font-size: 12.5px; }
  .ph-sa-picker-tabs { display: flex; gap: 4px; padding: 4px; border-radius: 12px; background: var(--bg-hover); }
  .ph-sa-picker-tab {
    flex: 1; height: 32px; display: inline-flex; align-items: center; justify-content: center; gap: 6px;
    border: none; border-radius: 9px; background: transparent; color: var(--text-secondary);
    font-size: 12.5px; font-weight: 600; cursor: pointer;
    transition: background 160ms ease, color 160ms ease, box-shadow 160ms ease;
  }
  .ph-sa-picker-tab span { font-size: 10.5px; font-weight: 500; color: var(--text-muted); }
  .ph-sa-picker-tab:hover { color: var(--text-primary); }
  .ph-sa-picker-tab.is-active { background: var(--bg-card); color: var(--text-primary); box-shadow: 0 1px 4px rgba(0, 0, 0, 0.08); }
  .ph-sa-picker-tab.is-active span { color: var(--accent); }
  .ph-sa-picker-body { overflow: auto; display: flex; flex-direction: column; gap: 12px; padding-right: 4px; }
  .ph-sa-picker-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 8px; }
  .ph-sa-picker-card {
    display: flex; align-items: center; gap: 10px; padding: 8px; border-radius: 12px;
    border: 1px solid var(--border-subtle); background: transparent; text-align: left; cursor: pointer; transition: all 160ms ease;
  }
  .ph-sa-picker-card:hover { border-color: color-mix(in srgb, var(--accent) 50%, transparent); background: var(--accent-light); }
  .ph-sa-picker-card.is-checked {
    border-color: var(--accent); background: var(--accent-light);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent) 55%, transparent);
  }
  .ph-sa-picker-thumb { position: relative; width: 42px; height: 42px; border-radius: 10px; overflow: hidden; flex-shrink: 0; display: inline-flex; align-items: center; justify-content: center; background: var(--bg-hover); color: var(--text-muted); }
  .ph-sa-picker-check {
    position: absolute; top: 2px; right: 2px; width: 16px; height: 16px; border-radius: 50%;
    display: inline-flex; align-items: center; justify-content: center;
    background: var(--accent); color: #fff;
  }
  .ph-sa-picker-foot {
    display: flex; align-items: center; gap: 12px; padding-top: 10px;
    border-top: 1px solid var(--border-subtle);
  }
  .ph-sa-picker-chosen { flex: 1; min-width: 0; display: flex; align-items: center; gap: 8px; }
  .ph-sa-picker-count { font-size: 12px; color: var(--text-secondary); white-space: nowrap; }
  .ph-sa-picker-names {
    font-size: 11.5px; color: var(--text-muted);
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }
  .ph-sa-picker-actions { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
  .ph-sa-picker-thumb img { width: 100%; height: 100%; object-fit: cover; }
  .ph-sa-picker-info { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .ph-sa-picker-info strong { font-size: 12.5px; color: var(--text-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .ph-sa-picker-info em { font-style: normal; font-size: 11px; color: var(--text-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .ph-sa-picker-card--new { border-style: dashed; border-color: color-mix(in srgb, var(--accent) 45%, var(--border-subtle)); background: var(--accent-light); }
  .ph-sa-picker-card--new:hover { border-color: var(--accent); background: var(--accent-light); }
  .ph-sa-picker-thumb--new { background: color-mix(in srgb, var(--accent) 18%, transparent); color: var(--accent); }
  .ph-sa-empty { padding: 28px 0; text-align: center; font-size: 12.5px; color: var(--text-muted); }
`
