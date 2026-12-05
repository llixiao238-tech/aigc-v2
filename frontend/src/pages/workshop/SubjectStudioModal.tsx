import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  AudioLines, Check, ChevronDown, ChevronRight, ImagePlus, Loader2, Play,
  RefreshCw, Sparkles, Upload, Wand2, X,
} from 'lucide-react'
import { api, uploadFile } from '../../api/client'
import { AppleModal, AppleSelect } from '../../components/ui/apple-ui'
import { feedback } from '../../components/ui/feedback'

/* ============================ 主体生成工作台 ============================ */

type Category = 'ROLE' | 'SCENE' | 'PROP'
type ViewKey = 'MAIN' | 'OUTFIT' | 'CLOSEUP' | 'CLOSEUP_MAIN' | 'THREE_VIEW' | 'CLOSEUP_THREE' | 'GROUP' | 'CUSTOM'
export type StudioMode = 'create' | 'complete' | 'batch'

export interface StudioSubject {
  id: number
  category: Category
  name: string
  description?: string
  imagePrompt?: string
  fileRef?: string
  threeViewRefs?: string | null
  refImageRefs?: string | null
}

interface ViewType {
  key: ViewKey
  label: string
  desc: string
  figures: number
  closeup?: boolean
}

/** 与参考图一致的 8 种生图类型 */
const VIEW_TYPES: ViewType[] = [
  { key: 'MAIN', label: '主视图', desc: '正面全身', figures: 1 },
  { key: 'OUTFIT', label: '服身分离', desc: '服装与身体分开', figures: 2 },
  { key: 'CLOSEUP', label: '特写', desc: '面部细节', figures: 1, closeup: true },
  { key: 'CLOSEUP_MAIN', label: '特写+主视图', desc: '组合展示', figures: 2, closeup: true },
  { key: 'THREE_VIEW', label: '三视图', desc: '正/侧/背并列', figures: 3 },
  { key: 'CLOSEUP_THREE', label: '特写+三视图', desc: '四视图组合', figures: 3, closeup: true },
  { key: 'GROUP', label: '群像', desc: '多主体同框', figures: 4 },
  { key: 'CUSTOM', label: '无预设', desc: '仅用提示词', figures: 0 },
]

/** 三档常用预设，避免默认铺开 8 个选项 */
const PRESETS: { key: string; label: string; desc: string; views: ViewKey[] }[] = [
  { key: 'basic', label: '基础', desc: '主视图', views: ['MAIN'] },
  { key: 'standard', label: '标准', desc: '主视图 + 三视图', views: ['MAIN', 'THREE_VIEW'] },
  { key: 'full', label: '全套', desc: '主 + 三视图 + 特写 + 服身 + 群像', views: ['MAIN', 'THREE_VIEW', 'CLOSEUP', 'OUTFIT', 'GROUP'] },
]

const VIEW_SUFFIX: Record<ViewKey, string> = {
  MAIN: '。全身主视图，正面站姿，完整展示体型、发型、服饰与配饰，纯白背景，专业设定稿，高清画质。',
  OUTFIT: '。服身分离视图：左侧主体全身，右侧单独平铺展示整套服装/外装，细节清晰，纯白背景。',
  CLOSEUP: '。面部/核心细节特写，仅保留主体重点区域，细节清晰，纯白背景，高清。',
  CLOSEUP_MAIN: '。同一画面并排展示特写与全身主视图，形象完全一致，纯白背景。',
  THREE_VIEW: '。三视图：正面、侧面、背面三个全身视角并排展示，形象完全一致，纯白背景。',
  CLOSEUP_THREE: '。四视图组合：正面、侧面、背面全身 + 重点特写，形象完全一致，纯白背景。',
  GROUP: '。群像构图，主要角色/主体同框，主次分明，背景简洁，光影统一。',
  CUSTOM: '',
}

const GUIDE_GROUPS: Record<Category, { label: string; options: string[] }[]> = {
  ROLE: [
    { label: '性别', options: ['男', '女'] },
    { label: '年龄', options: ['少年', '青年', '中年', '老年'] },
    { label: '风格', options: ['写实电影感', '国风动漫', '赛博朋克', '古风'] },
    { label: '服饰', options: ['现代都市', '古装', '科幻机甲', '制服'] },
  ],
  SCENE: [
    { label: '时间', options: ['清晨', '正午', '黄昏', '深夜'] },
    { label: '天气', options: ['晴', '雨', '雾', '雪'] },
    { label: '风格', options: ['写实电影感', '国风动漫', '赛博朋克', '末世废土'] },
  ],
  PROP: [
    { label: '材质', options: ['金属', '木质', '玉石', '科技感'] },
    { label: '风格', options: ['写实', '国风', '赛博朋克', '复古'] },
  ],
}

const VOICE_PRESETS = [
  { id: 'zh-CN-female-warm', label: '温暖女声' },
  { id: 'zh-CN-female-young-clear', label: '清亮少女' },
  { id: 'zh-CN-male-old-warm', label: '沧桑男声' },
  { id: 'zh-CN-male-steady', label: '沉稳男声' },
]

/** 当前生图模型最小像素要求为 3686400，以下是安全可用尺寸 */
const SIZE_OPTIONS = [
  { value: '2560x1440', label: '16:9 · 2560×1440' },
  { value: '1440x2560', label: '9:16 · 1440×2560' },
  { value: '2304x1728', label: '4:3 · 2304×1728' },
  { value: '1728x2304', label: '3:4 · 1728×2304' },
  { value: '2048x2048', label: '1:1 · 2048×2048' },
]

interface ModelDirectory {
  platform: { id: string; name: string; spec?: string | null; modality: string }[]
  custom: { id: string; name: string; spec?: string | null; modality: string }[]
}

interface OutputItem {
  key: ViewKey
  label: string
  fileRef: string
}

interface BatchState {
  status: 'pending' | 'running' | 'done' | 'failed'
  done: number
  total: number
  error?: string
}

function assetUrl(fileRef?: string): string | undefined {
  if (!fileRef) return undefined
  if (/^(https?:|data:|blob:)/i.test(fileRef)) return fileRef
  return '/api/files/' + fileRef
}

function defaultSize(aspectRatio?: string): string {
  if (!aspectRatio) return '2560x1440'
  if (aspectRatio.includes('9:16') || aspectRatio.includes('9_16')) return '1440x2560'
  if (aspectRatio.includes('1:1') || aspectRatio === 'RATIO_1_1') return '2048x2048'
  if (aspectRatio.includes('4:3') || aspectRatio.includes('4_3')) return '2304x1728'
  if (aspectRatio.includes('3:4') || aspectRatio.includes('3_4')) return '1728x2304'
  return '2560x1440'
}

function parseJson<T>(value?: string | null, fallback?: T): T {
  if (!value) return (fallback ?? ({} as T))
  try {
    return JSON.parse(value) as T
  } catch {
    return (fallback ?? ({} as T))
  }
}

/** 用纯 CSS 画的小人/构图缩略图，避免额外的占位图片资源 */
function ViewThumb({ type }: { type: ViewType }) {
  if (type.key === 'CUSTOM') return <div className="ss-thumb ss-thumb-custom">✦</div>
  const figures = Math.max(type.figures, 1)
  return (
    <div className="ss-thumb">
      {type.closeup && <span className="ss-head" />}
      <div className="ss-figures">
        {Array.from({ length: figures }).map((_, i) => (
          <span key={i} className="ss-figure" />
        ))}
      </div>
    </div>
  )
}

export function SubjectStudioModal({
  projectId,
  aspectRatio,
  mode,
  subjects = [],
  defaultCategory = 'ROLE',
  onClose,
  onDone,
}: {
  projectId: number | string
  aspectRatio?: string
  mode: StudioMode
  subjects?: StudioSubject[]
  defaultCategory?: Category
  onClose: () => void
  onDone: () => void
}) {
  const single = subjects[0]
  const initialCategory: Category = single?.category || defaultCategory

  /* ---- 新建主体信息 ---- */
  const [category, setCategory] = useState<Category>(initialCategory)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [guide, setGuide] = useState<Record<string, string>>({})
  const [prompt, setPrompt] = useState(mode === 'complete' ? single?.imagePrompt || '' : '')
  const [promptBusy, setPromptBusy] = useState(false)
  const [refs, setRefs] = useState<string[]>([])
  const [uploading, setUploading] = useState(false)
  const [voiceId, setVoiceId] = useState(VOICE_PRESETS[0].id)
  const [speed, setSpeed] = useState(1)
  const [pitch, setPitch] = useState(1)
  const [advancedOpen, setAdvancedOpen] = useState(false)

  /* ---- 视图与生成 ---- */
  const existingMain = single?.fileRef || ''
  const existingThree = useMemo(() => {
    const views = parseJson<Record<string, string>>(single?.threeViewRefs)
    return views.front || views.side || views.back || ''
  }, [single?.threeViewRefs])
  const initialViews = (): ViewKey[] => {
    if (mode === 'create') return ['MAIN', 'THREE_VIEW']
    const missing = PRESETS[1].views.filter((v) => !(v === 'MAIN' ? existingMain : v === 'THREE_VIEW' ? existingThree : false))
    return missing.length ? missing : ['CLOSEUP']
  }
  const [preset, setPreset] = useState<string>(() => {
    const init = initialViews()
    return PRESETS.find((p) => p.views.length === init.length && p.views.every((v) => init.includes(v)))?.key || 'custom'
  })
  const [views, setViews] = useState<ViewKey[]>(initialViews)
  const [outputs, setOutputs] = useState<OutputItem[]>([])
  const [viewState, setViewState] = useState<Record<string, 'idle' | 'running' | 'done' | 'failed'>>({})

  const [imageModel, setImageModel] = useState('')
  const [size, setSize] = useState(defaultSize(aspectRatio))

  const [generating, setGenerating] = useState(false)
  const [progressTip, setProgressTip] = useState('')
  const [result, setResult] = useState<{ settingId: number; outputs: OutputItem[] } | null>(null)
  const [batchState, setBatchState] = useState<Record<number, BatchState>>({})
  const [batchDone, setBatchDone] = useState(false)

  const { data: models } = useQuery({
    queryKey: ['subject-studio-models'],
    queryFn: () => api<ModelDirectory>('/api/models'),
  })

  const imageModels = useMemo(
    () => [...(models?.platform || []), ...(models?.custom || [])].filter((m) => m.modality === 'IMAGE'),
    [models],
  )

  useEffect(() => {
    if (!imageModel && imageModels.length) setImageModel(imageModels[0].id)
  }, [imageModel, imageModels])

  const categoryLabel = category === 'ROLE' ? '角色' : category === 'SCENE' ? '场景' : '物品'

  /** 已有视图（补全模式下显示为“已有”，不会重复生成） */
  const existingRef = (view: ViewKey): string | undefined => {
    if (view === 'MAIN') return existingMain
    if (view === 'THREE_VIEW') return existingThree
    return undefined
  }

  const setPresetAndViews = (key: string) => {
    setPreset(key)
    const found = PRESETS.find((p) => p.key === key)
    if (found) setViews(found.views)
  }

  const toggleView = (key: ViewKey) => {
    setPreset('custom')
    setViews((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]))
  }

  const toggleGuide = (label: string, option: string) => {
    setGuide((prev) => ({ ...prev, [label]: prev[label] === option ? '' : option }))
  }

  const answerText = () =>
    Object.entries(guide)
      .filter(([, v]) => v)
      .map(([k, v]) => `${k}：${v}`)
      .join('；')

  const composePrompt = async () => {
    const subjectName = mode === 'create' ? name.trim() : single?.name || ''
    if (!subjectName) {
      feedback.error('请先填写主体名称')
      return
    }
    setPromptBusy(true)
    try {
      const res = await api<{ prompt?: string }>(`/api/workshop/projects/${projectId}/settings/compose-prompt`, {
        method: 'POST',
        body: JSON.stringify({
          category,
          name: subjectName,
          description: description.trim(),
          answers: answerText(),
        }),
      })
      if (res?.prompt) setPrompt(res.prompt)
    } catch (err: any) {
      feedback.error(err?.message || 'AI 提示词生成失败，请重试')
    } finally {
      setPromptBusy(false)
    }
  }

  const uploadRef = async (file: File) => {
    if (refs.length >= 3) {
      feedback.error('参考图最多 3 张')
      return
    }
    setUploading(true)
    try {
      const asset = await uploadFile(
        `/api/workshop/projects/${projectId}/assets/upload?category=${category}&name=${encodeURIComponent((mode === 'create' ? name.trim() : single?.name) || '参考图')}`,
        file,
      )
      if (asset?.fileRef) setRefs((prev) => [...prev, asset.fileRef])
    } catch {
      feedback.error('参考图上传失败，请重试')
    } finally {
      setUploading(false)
    }
  }

  /** 生成单张视图并返回 fileRef */
  const generateOne = async (
    settingId: number,
    view: ViewKey,
    base: string,
    refList: string[],
  ): Promise<string | undefined> => {
    const res = await api<{ fileRef: string }>(
      `/api/workshop/projects/settings/${settingId}/generate-image`,
      {
        method: 'POST',
        body: JSON.stringify({
          prompt: base + VIEW_SUFFIX[view],
          imageSize: size,
          model: imageModel || null,
          refImageRefs: refList,
        }),
      },
    )
    return res?.fileRef
  }

  /** 新建 / 补全：单主体生成 */
  const runSingle = async () => {
    const subjectName = mode === 'create' ? name.trim() : single?.name || ''
    if (!subjectName) {
      feedback.error('请先填写主体名称')
      return
    }
    const targets = views.filter((v) => !existingRef(v))
    if (!targets.length) {
      feedback.error('所选视图都已存在，换个视图或直接编辑主体信息')
      return
    }
    setGenerating(true)
    setOutputs([])
    setViewState(Object.fromEntries(targets.map((v) => [v, 'idle'])))
    try {
      let settingId = single?.id || 0
      let refList = refs
      if (mode === 'create') {
        setProgressTip('创建主体…')
        const created = await api<{ id: number }>(`/api/workshop/projects/${projectId}/settings`, {
          method: 'POST',
          body: JSON.stringify({ category, name: subjectName, description: description.trim() }),
        })
        settingId = created.id
        await api(`/api/workshop/projects/settings/${settingId}`, {
          method: 'PUT',
          body: JSON.stringify({ imagePrompt: prompt.trim(), refImageRefs: JSON.stringify(refs) }),
        })
      } else {
        refList = [...parseJson<string[]>(single?.refImageRefs, []), ...refs]
        if (prompt.trim()) {
          await api(`/api/workshop/projects/settings/${settingId}`, {
            method: 'PUT',
            body: JSON.stringify({ imagePrompt: prompt.trim() }),
          })
        }
      }

      const base = `${subjectName}${prompt.trim() ? `：${prompt.trim()}` : description.trim() ? `：${description.trim()}` : single?.description ? `：${single.description}` : ''}`
      const produced: OutputItem[] = []
      for (let i = 0; i < targets.length; i++) {
        const view = targets[i]
        const label = VIEW_TYPES.find((v) => v.key === view)?.label || view
        setProgressTip(`生成「${label}」 ${i + 1}/${targets.length}`)
        setViewState((prev) => ({ ...prev, [view]: 'running' }))
        try {
          const fileRef = await generateOne(settingId, view, base, refList)
          if (fileRef) {
            produced.push({ key: view, label, fileRef })
            setOutputs((prev) => [...prev, { key: view, label, fileRef }])
            setViewState((prev) => ({ ...prev, [view]: 'done' }))
          } else {
            setViewState((prev) => ({ ...prev, [view]: 'failed' }))
          }
        } catch {
          setViewState((prev) => ({ ...prev, [view]: 'failed' }))
        }
      }

      const producedRefs = produced.map((o) => o.fileRef)
      const mainRef = mode === 'create'
        ? produced.find((o) => o.key === 'MAIN')?.fileRef || producedRefs[0]
        : single?.fileRef || produced.find((o) => o.key === 'MAIN')?.fileRef || producedRefs[0]
      const mergedRefs = mode === 'create'
        ? [...refs, ...producedRefs]
        : [...parseJson<string[]>(single?.refImageRefs, []), ...refs, ...producedRefs]
      await api(`/api/workshop/projects/settings/${settingId}`, {
        method: 'PUT',
        body: JSON.stringify({ fileRef: mainRef || '', refImageRefs: JSON.stringify(mergedRefs) }),
      })

      if (mode === 'create' && category === 'ROLE') {
        await api(`/api/workshop/projects/${projectId}/voice-profiles`, {
          method: 'POST',
          body: JSON.stringify({
            settingId,
            voiceId,
            emotionDefault: '自然',
            speed,
            pitch,
          }),
        })
      }

      if (produced.length) {
        setResult({ settingId, outputs: produced })
      } else {
        feedback.error('本次生成全部失败，请检查模型或稍后重试')
      }
    } catch (err: any) {
      feedback.error(err?.message || '生成失败，请重试')
    } finally {
      setGenerating(false)
      setProgressTip('')
    }
  }

  /** 批量：对选中的主体逐个补齐所选视图 */
  const runBatch = async () => {
    if (!subjects.length) return
    if (!views.length) {
      feedback.error('请至少选择一种视图')
      return
    }
    setGenerating(true)
    setBatchDone(false)
    const targetsFor = (s: StudioSubject) => {
      const three = parseJson<Record<string, string>>(s.threeViewRefs)
      return views.filter((v) => !(v === 'MAIN' && s.fileRef) && !(v === 'THREE_VIEW' && three.front))
    }
    const initial: Record<number, BatchState> = {}
    subjects.forEach((s) => {
      initial[s.id] = { status: 'pending', done: 0, total: targetsFor(s).length }
    })
    setBatchState(initial)
    try {
      for (const subject of subjects) {
        const targets = targetsFor(subject)
        if (!targets.length) {
          setBatchState((prev) => ({ ...prev, [subject.id]: { status: 'done', done: 0, total: 0 } }))
          continue
        }
        setBatchState((prev) => ({ ...prev, [subject.id]: { ...prev[subject.id], status: 'running' } }))
        const refList = parseJson<string[]>(subject.refImageRefs, [])
        const base = `${subject.name}${subject.imagePrompt ? `：${subject.imagePrompt}` : subject.description ? `：${subject.description}` : ''}`
        let done = 0
        let failed = 0
        for (const view of targets) {
          setProgressTip(`「${subject.name}」 ${VIEW_TYPES.find((v) => v.key === view)?.label || view}`)
          try {
            const fileRef = await generateOne(subject.id, view, base, refList)
            if (fileRef) {
              refList.push(fileRef)
              done++
            } else {
              failed++
            }
          } catch {
            failed++
          }
          setBatchState((prev) => ({
            ...prev,
            [subject.id]: { ...prev[subject.id], done, status: 'running' },
          }))
        }
        const mainRef = subject.fileRef || refList[0]
        await api(`/api/workshop/projects/settings/${subject.id}`, {
          method: 'PUT',
          body: JSON.stringify({ fileRef: mainRef || '', refImageRefs: JSON.stringify(refList) }),
        }).catch(() => null)
        setBatchState((prev) => ({
          ...prev,
          [subject.id]: {
            status: failed ? 'failed' : 'done',
            done,
            total: targets.length,
            error: failed ? `${failed} 张失败` : undefined,
          },
        }))
      }
      setBatchDone(true)
      onDone()
    } finally {
      setGenerating(false)
      setProgressTip('')
    }
  }

  const speak = () => {
    try {
      const subjectName = mode === 'create' ? name.trim() : single?.name || ''
      const text = `${subjectName}。${description || prompt}`.trim().slice(0, 80)
      const utter = new SpeechSynthesisUtterance(text || subjectName)
      utter.lang = 'zh-CN'
      utter.rate = speed
      utter.pitch = pitch
      window.speechSynthesis.cancel()
      window.speechSynthesis.speak(utter)
    } catch {
      feedback.error('当前浏览器不支持语音试听')
    }
  }

  const title =
    mode === 'create' ? '生成主体' : mode === 'complete' ? `补全「${single?.name || ''}」` : `批量生成视图（${subjects.length} 个）`

  const renderSlot = (view: ViewKey) => {
    const label = VIEW_TYPES.find((v) => v.key === view)?.label || view
    const state = viewState[view]
    const existing = existingRef(view)
    const output = outputs.find((o) => o.key === view)
    const img = output?.fileRef || existing
    return (
      <div key={view} className={`ss-slot${state === 'failed' ? ' failed' : ''}`}>
        {img ? (
          <img src={assetUrl(img)} alt={label} />
        ) : state === 'running' ? (
          <div className="ss-slot-empty"><Loader2 size={18} className="ph-spin" /></div>
        ) : (
          <div className="ss-slot-empty"><ImagePlus size={18} /></div>
        )}
        <div className="ss-slot-foot">
          <span>{label}</span>
          {existing && !output ? (
            <span className="ss-slot-tag">已有</span>
          ) : state === 'running' ? (
            <span className="ss-slot-tag">生成中</span>
          ) : state === 'failed' ? (
            <span className="ss-slot-tag ss-slot-tag-error">失败</span>
          ) : output ? (
            <span className="ss-slot-tag ss-slot-tag-ok">完成</span>
          ) : null}
        </div>
      </div>
    )
  }

  /* ---------------- 单主体生成结果 ---------------- */
  if (result) {
    const resultName = mode === 'create' ? name : single?.name || ''
    return (
      <AppleModal title="主体生成完成" icon={Sparkles} onClose={onClose} width={920}>
        <div style={{ display: 'grid', gridTemplateColumns: '1.15fr 0.85fr', gap: 16, maxHeight: '72vh' }}>
          <div className="ss-pane" style={{ overflowY: 'auto' }}>
            <div className="ss-slot-grid">
              {result.outputs.map((o) => (
                <div key={o.key} className="ss-slot">
                  <img src={assetUrl(o.fileRef)} alt={o.label} />
                  <div className="ss-slot-foot"><span>{o.label}</span><span className="ss-slot-tag ss-slot-tag-ok">完成</span></div>
                </div>
              ))}
            </div>
          </div>
          <div className="ss-pane" style={{ overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div className="ss-result-check"><Check size={15} /></div>
              <div>
                <div style={{ fontSize: 15.5, fontWeight: 700 }}>{resultName}</div>
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
                  {(mode === 'create' ? categoryLabel : single?.category === 'ROLE' ? '角色' : single?.category === 'SCENE' ? '场景' : '物品')} · 生成 {result.outputs.length} 张
                </div>
              </div>
            </div>
            {(description || single?.description) && (
              <div className="ss-result-block">
                <div className="ss-result-label">描述</div>
                <div className="ss-result-text">{description || single?.description}</div>
              </div>
            )}
            {prompt && (
              <div className="ss-result-block">
                <div className="ss-result-label">提示词</div>
                <div className="ss-result-text">{prompt}</div>
              </div>
            )}
            {mode === 'create' && category === 'ROLE' && (
              <div className="ss-audio-row">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <AudioLines size={15} color="var(--accent)" />
                  <span style={{ fontSize: 13, fontWeight: 600 }}>
                    {VOICE_PRESETS.find((v) => v.id === voiceId)?.label || voiceId}
                  </span>
                </div>
                <button className="btn btn-secondary" style={{ height: 28, padding: '0 10px', borderRadius: 9999, gap: 5, fontSize: 12 }} onClick={speak}>
                  <Play size={12} />试听
                </button>
                <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>音色已保存；试听使用浏览器本地语音。</span>
              </div>
            )}
            <div style={{ marginTop: 'auto', display: 'flex', justifyContent: 'flex-end' }}>
              <button className="btn btn-primary" style={{ height: 36, padding: '0 18px', borderRadius: 9999 }} onClick={() => { onDone(); onClose() }}>
                完成
              </button>
            </div>
          </div>
        </div>
      </AppleModal>
    )
  }

  return (
    <AppleModal title={title} icon={Sparkles} onClose={onClose} width={920}>
      <div style={{ display: 'grid', gridTemplateColumns: '1.15fr 0.85fr', gap: 16, maxHeight: '72vh' }}>
        {/* ==================== 左侧：预览 / 队列 ==================== */}
        <div className="ss-pane" style={{ overflowY: 'auto' }}>
          {mode === 'batch' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {subjects.map((s) => {
                const st = batchState[s.id]
                const done = st?.done || 0
                const total = st?.total || views.length
                return (
                  <div key={s.id} className="ss-queue-item">
                    <div className="ss-queue-thumb">
                      {s.fileRef ? <img src={assetUrl(s.fileRef)} alt={s.name} /> : <ImagePlus size={16} />}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13.5, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {s.name}
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                        {st?.status === 'running' ? `生成中 ${done}/${total}` : st?.status === 'done' ? '已完成' : st?.status === 'failed' ? st.error || '部分失败' : '等待生成'}
                      </div>
                      {st && st.status !== 'pending' && (
                        <div className="ss-queue-bar">
                          <div style={{ width: `${total ? Math.round((done / total) * 100) : 0}%` }} />
                        </div>
                      )}
                    </div>
                    {st?.status === 'done' && <Check size={15} color="#34c759" />}
                    {st?.status === 'failed' && <span style={{ fontSize: 11.5, color: '#ff3b30' }}>{st.error}</span>}
                  </div>
                )
              })}
            </div>
          ) : (
            <>
              {mode === 'complete' && single && (
                <div className="ss-subject-head">
                  <div className="ss-subject-avatar">
                    {single.fileRef ? <img src={assetUrl(single.fileRef)} alt={single.name} /> : <Sparkles size={16} />}
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 14.5, fontWeight: 700 }}>{single.name}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                      {single.category === 'ROLE' ? '角色' : single.category === 'SCENE' ? '场景' : '物品'}
                      {single.description ? ` · ${single.description}` : ''}
                    </div>
                  </div>
                </div>
              )}

              <div className="ss-preview-tip">
                {mode === 'create' ? '预览区会随生成逐格填充' : '已有视图会自动跳过，只补缺失项'}
              </div>
              <div className="ss-slot-grid">
                {views.map(renderSlot)}
              </div>
            </>
          )}
        </div>

        {/* ==================== 右侧：参数 ==================== */}
        <div className="ss-pane" style={{ overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 14 }}>
          {mode === 'create' && (
            <>
              <div className="ss-seg">
                {(['ROLE', 'SCENE', 'PROP'] as Category[]).map((c) => (
                  <button key={c} className={category === c ? 'active' : ''} onClick={() => setCategory(c)}>
                    {c === 'ROLE' ? '角色' : c === 'SCENE' ? '场景' : '物品'}
                  </button>
                ))}
              </div>
              <input
                className="input"
                placeholder={`${categoryLabel}名称`}
                value={name}
                onChange={(e) => setName(e.target.value)}
                style={{ height: 38 }}
              />
              <textarea
                className="input"
                rows={2}
                placeholder="一句话描述外观、性格或材质…"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                style={{ resize: 'vertical', lineHeight: 1.7, padding: 10 }}
              />
            </>
          )}

          {mode !== 'create' && (
            <div className="ss-info-note">
              补全只生成图片；名称、描述等请在卡片编辑中修改。
            </div>
          )}

          {mode !== 'batch' && (
          <div>
            <div className="ss-field-label" style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>外观提示词</span>
              <button
                className="ss-link"
                disabled={promptBusy}
                onClick={composePrompt}
              >
                {promptBusy ? <Loader2 size={11} className="ph-spin" /> : <Wand2 size={11} />}
                AI 帮我想
              </button>
            </div>
            <textarea
              className="input"
              rows={3}
              placeholder="可留空，由 AI 按名称和描述补全"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              style={{ width: '100%', resize: 'vertical', lineHeight: 1.7, padding: 10 }}
            />
            {mode === 'create' && (
              <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 7 }}>
                {GUIDE_GROUPS[category].map((g) => (
                  <div key={g.label} style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 11.5, color: 'var(--text-muted)', width: 34 }}>{g.label}</span>
                    {g.options.map((o) => (
                      <button
                        key={o}
                        className={`ss-chip${guide[g.label] === o ? ' active' : ''}`}
                        onClick={() => toggleGuide(g.label, o)}
                      >
                        {o}
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>
          )}

          <div>
            <div className="ss-field-label">视图预设</div>
            <div className="ss-preset-row">
              {PRESETS.map((p) => (
                <button
                  key={p.key}
                  className={`ss-preset${preset === p.key ? ' active' : ''}`}
                  onClick={() => setPresetAndViews(p.key)}
                >
                  <span>{p.label}</span>
                  <small>{p.desc}</small>
                </button>
              ))}
              <button
                className={`ss-preset${preset === 'custom' ? ' active' : ''}`}
                onClick={() => setPreset('custom')}
              >
                <span>自定义</span>
                <small>8 种视图任选</small>
              </button>
            </div>

            {preset === 'custom' && (
              <div className="ss-view-grid" style={{ marginTop: 10 }}>
                {VIEW_TYPES.map((v) => {
                  const active = views.includes(v.key)
                  return (
                    <button key={v.key} className={`ss-view${active ? ' active' : ''}`} onClick={() => toggleView(v.key)}>
                      <ViewThumb type={v} />
                      <div style={{ marginTop: 6, fontSize: 12, fontWeight: 600 }}>{v.label}</div>
                      {active && <span className="ss-view-check"><Check size={10} /></span>}
                    </button>
                  )
                })}
              </div>
            )}
          </div>

          <div>
            <div className="ss-field-label">模型与尺寸</div>
            <div style={{ display: 'flex', gap: 8 }}>
              <AppleSelect
                value={imageModel}
                onChange={setImageModel}
                options={imageModels.length ? imageModels.map((m) => ({ value: m.id, label: m.name })) : [{ value: '', label: '默认模型' }]}
                style={{ flex: 1.2 }}
              />
              <AppleSelect value={size} onChange={setSize} options={SIZE_OPTIONS} style={{ flex: 1 }} />
            </div>
          </div>

          {mode === 'create' && (
            <div>
              <button className="ss-advanced-toggle" onClick={() => setAdvancedOpen((v) => !v)}>
                {advancedOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                更多（参考图 / 音色）
              </button>
              {advancedOpen && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 10 }}>
                  <div>
                    <div className="ss-field-label">参考图（最多 3 张）</div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                      {refs.map((ref, i) => (
                        <div key={`${ref}-${i}`} className="ss-ref">
                          <img src={assetUrl(ref)} alt={`参考图 ${i + 1}`} />
                          <button onClick={() => setRefs((prev) => prev.filter((_, idx) => idx !== i))} title="移除">
                            <X size={11} />
                          </button>
                        </div>
                      ))}
                      {refs.length < 3 && (
                        <label className="ss-ref-add">
                          {uploading ? <Loader2 size={16} className="ph-spin" /> : <Upload size={16} />}
                          <input
                            type="file"
                            accept="image/*"
                            hidden
                            onChange={(e) => {
                              const file = e.target.files?.[0]
                              if (file) uploadRef(file)
                              e.target.value = ''
                            }}
                          />
                        </label>
                      )}
                    </div>
                  </div>
                  {category === 'ROLE' && (
                    <div>
                      <div className="ss-field-label">音色</div>
                      <AppleSelect
                        value={voiceId}
                        onChange={setVoiceId}
                        options={VOICE_PRESETS.map((v) => ({ value: v.id, label: v.label }))}
                        style={{ width: '100%' }}
                      />
                      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                        <div style={{ flex: 1 }}>
                          <div className="ss-field-label">语速</div>
                          <input className="input" type="number" step="0.1" min="0.5" max="2" value={speed} onChange={(e) => setSpeed(Number(e.target.value))} style={{ width: '100%', height: 34 }} />
                        </div>
                        <div style={{ flex: 1 }}>
                          <div className="ss-field-label">音高</div>
                          <input className="input" type="number" step="0.1" min="0.5" max="2" value={pitch} onChange={(e) => setPitch(Number(e.target.value))} style={{ width: '100%', height: 34 }} />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          <div style={{ marginTop: 'auto', display: 'flex', alignItems: 'center', gap: 10, justifyContent: 'flex-end' }}>
            {generating && (
              <span style={{ fontSize: 12, color: 'var(--text-muted)', marginRight: 'auto' }}>
                {progressTip}
              </span>
            )}
            <button className="btn btn-secondary" style={{ height: 36, padding: '0 16px', borderRadius: 9999 }} onClick={onClose} disabled={generating}>
              取消
            </button>
            <button
              className="btn btn-primary"
              style={{ height: 36, padding: '0 18px', borderRadius: 9999, gap: 6 }}
              disabled={generating || (mode === 'create' && !name.trim()) || !views.length}
              onClick={() => (mode === 'batch' ? runBatch() : runSingle())}
            >
              {generating ? <Loader2 size={15} className="ph-spin" /> : mode === 'batch' ? <RefreshCw size={15} /> : <Sparkles size={15} />}
              {generating ? '生成中…' : mode === 'batch' ? (batchDone ? '再次生成' : `开始批量（${subjects.length} 个）`) : `生成 ${views.length} 张`}
            </button>
          </div>
        </div>
      </div>

      <style>{`
        .ss-pane { min-width: 0; }
        .ss-seg { display: inline-flex; padding: 3px; border-radius: 9999px; background: var(--bg-hover); align-self: flex-start; }
        .ss-seg button { height: 28px; padding: 0 14px; border: none; border-radius: 9999px; background: transparent; color: var(--text-secondary); font-size: 12.5px; font-weight: 600; cursor: pointer; }
        .ss-seg button.active { background: var(--bg-card); color: var(--text-primary); box-shadow: 0 1px 4px rgba(0,0,0,.18); }
        .ss-field-label { font-size: 11.5px; color: var(--text-muted); font-weight: 600; margin-bottom: 5px; }
        .ss-link { display: inline-flex; align-items: center; gap: 4px; border: none; background: transparent; color: var(--accent); font-size: 11.5px; font-weight: 600; cursor: pointer; padding: 0; }
        .ss-chip { height: 24px; padding: 0 10px; border-radius: 9999px; border: 1px solid var(--border-subtle); background: transparent; color: var(--text-secondary); font-size: 11.5px; cursor: pointer; }
        .ss-chip.active { border-color: var(--accent); color: var(--accent); background: var(--accent-light); }
        .ss-preview-tip { font-size: 12px; color: var(--text-muted); margin-bottom: 10px; }
        .ss-subject-head { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; }
        .ss-subject-avatar { width: 42px; height: 42px; border-radius: 12px; overflow: hidden; background: var(--bg-hover); display: flex; align-items: center; justify-content: center; flex-shrink: 0; color: var(--text-muted); }
        .ss-subject-avatar img { width: 100%; height: 100%; object-fit: cover; }
        .ss-slot-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; }
        .ss-slot { position: relative; border-radius: 12px; overflow: hidden; border: 1px solid var(--border-subtle); background: var(--bg-hover); }
        .ss-slot.failed { border-color: #ff3b30; }
        .ss-slot img { width: 100%; aspect-ratio: 3 / 4; object-fit: cover; display: block; }
        .ss-slot-empty { width: 100%; aspect-ratio: 3 / 4; display: flex; align-items: center; justify-content: center; color: var(--text-muted); }
        .ss-slot-foot { position: absolute; left: 8px; right: 8px; bottom: 8px; display: flex; align-items: center; justify-content: space-between; gap: 6px; font-size: 11.5px; color: #fff; }
        .ss-slot-foot span:first-child { padding: 2px 8px; border-radius: 9999px; background: rgba(0,0,0,.55); }
        .ss-slot-tag { padding: 2px 7px; border-radius: 9999px; background: rgba(0,0,0,.55); font-size: 10.5px; }
        .ss-slot-tag-ok { background: rgba(52,199,89,.85); }
        .ss-slot-tag-error { background: rgba(255,59,48,.85); }
        .ss-preset-row { display: grid; grid-template-columns: repeat(2, 1fr); gap: 7px; }
        .ss-preset { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; padding: 8px 10px; border-radius: 10px; border: 1px solid var(--border-subtle); background: var(--bg-card); cursor: pointer; text-align: left; }
        .ss-preset span { font-size: 12.5px; font-weight: 600; color: var(--text-primary); }
        .ss-preset small { font-size: 10.5px; color: var(--text-muted); line-height: 1.4; }
        .ss-preset.active { border-color: var(--accent); box-shadow: 0 0 0 2px var(--accent-light); }
        .ss-view-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
        .ss-view { position: relative; padding: 6px 5px 7px; border: 1px solid var(--border-subtle); border-radius: 10px; background: var(--bg-card); cursor: pointer; text-align: center; }
        .ss-view.active { border-color: var(--accent); box-shadow: 0 0 0 2px var(--accent-light); }
        .ss-view-check { position: absolute; top: 4px; right: 4px; width: 14px; height: 14px; border-radius: 9999px; background: var(--accent); color: #fff; display: flex; align-items: center; justify-content: center; }
        .ss-thumb { position: relative; height: 46px; border-radius: 7px; background: var(--bg-hover); display: flex; align-items: flex-end; justify-content: center; padding: 4px; overflow: hidden; }
        .ss-thumb-custom { align-items: center; font-size: 17px; color: var(--text-muted); border: 1px dashed var(--border-default); background: transparent; }
        .ss-figures { display: flex; align-items: flex-end; justify-content: center; gap: 2px; width: 100%; height: 100%; }
        .ss-figure { width: 10px; height: 88%; border-radius: 5px 5px 2px 2px; background: linear-gradient(180deg, color-mix(in srgb, var(--accent) 55%, transparent), color-mix(in srgb, var(--accent) 18%, transparent)); }
        .ss-head { position: absolute; width: 10px; height: 10px; border-radius: 9999px; background: color-mix(in srgb, var(--accent) 70%, transparent); transform: translateY(-16px); }
        .ss-ref { position: relative; width: 50px; height: 50px; border-radius: 9px; overflow: hidden; border: 1px solid var(--border-subtle); }
        .ss-ref img { width: 100%; height: 100%; object-fit: cover; display: block; }
        .ss-ref button { position: absolute; top: 2px; right: 2px; width: 15px; height: 15px; border-radius: 9999px; border: none; background: rgba(0,0,0,.6); color: #fff; display: flex; align-items: center; justify-content: center; cursor: pointer; }
        .ss-ref-add { width: 50px; height: 50px; border-radius: 9px; border: 1px dashed var(--border-default); display: flex; align-items: center; justify-content: center; color: var(--text-muted); cursor: pointer; }
        .ss-advanced-toggle { display: inline-flex; align-items: center; gap: 4px; border: none; background: transparent; color: var(--text-secondary); font-size: 12px; font-weight: 600; cursor: pointer; padding: 0; }
        .ss-info-note { font-size: 12px; color: var(--text-muted); background: var(--bg-hover); border-radius: 10px; padding: 9px 11px; line-height: 1.6; }
        .ss-queue-item { display: flex; align-items: center; gap: 10px; padding: 10px; border: 1px solid var(--border-subtle); border-radius: 12px; background: var(--bg-card); }
        .ss-queue-thumb { width: 38px; height: 38px; border-radius: 9px; overflow: hidden; background: var(--bg-hover); display: flex; align-items: center; justify-content: center; color: var(--text-muted); flex-shrink: 0; }
        .ss-queue-thumb img { width: 100%; height: 100%; object-fit: cover; }
        .ss-queue-bar { height: 3px; border-radius: 9999px; background: var(--border-subtle); overflow: hidden; margin-top: 5px; }
        .ss-queue-bar div { height: 100%; background: var(--accent); border-radius: 9999px; transition: width 200ms ease; }
        .ss-result-check { width: 28px; height: 28px; border-radius: 9999px; background: #34c759; color: #fff; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
        .ss-result-block { border: 1px solid var(--border-subtle); border-radius: 12px; padding: 10px 12px; }
        .ss-result-label { font-size: 11.5px; font-weight: 700; color: var(--text-muted); margin-bottom: 4px; }
        .ss-result-text { font-size: 13px; line-height: 1.7; color: var(--text-secondary); white-space: pre-wrap; }
        .ss-audio-row { display: flex; align-items: center; gap: 9px; flex-wrap: wrap; border: 1px solid var(--border-subtle); border-radius: 12px; padding: 10px 12px; }
      `}</style>
    </AppleModal>
  )
}
