import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import {
  MagneticButton,
  Spinner,
  springGentle,
  springSmooth,
  springBouncy,
  springStiff,
  springSnappy,
} from '../../components/motion'
import {
  Sparkles,
  X,
  Plus,
  Play,
  Maximize2,
  AlertCircle,
  Check,
  ImageIcon,
  Box,
  SlidersHorizontal,
  LayoutGrid,
  PencilLine,
  Send,
  ArrowLeft,
  Zap,
  Info,
} from '../../icons'
import { Search, Palette, Sun, Layers, type LucideIcon } from 'lucide-react'
import { api } from '../../api/client'
import { CustomModelModal, type CustomModelView } from '../account/ApiKeysPanel'

import './agent-panel.css'
import { ParticlesOrb, type OrbState } from './ParticlesOrb'

/** Agent 模型清单接口返回（平台预置 + 当前用户自定义） */
interface ModelDirectoryResponse {
  platform: { id: string; name: string; spec: string | null; modality: 'IMAGE' | 'VIDEO' | 'THREED' }[]
  custom: { id: string; name: string; spec: string | null; modality: 'IMAGE' | 'VIDEO' | 'THREED' }[]
}

/* ============================ Types ============================ */

export type AgentMediaType = 'image' | 'video' | 'threed'
export type AgentSlotMode = 'multi' | 'single' | 'dual' | 'none'

export interface AgentRefAsset {
  id: number
  name: string
  fileRef: string
  thumbnailRef?: string
}

export interface AgentOutputItem {
  id: number
  type: string
  fileRef: string
  name?: string | null
  status: string
}

interface ChatMsg {
  id: number
  role: 'user' | 'agent'
  kind: 'text' | 'optimize' | 'gen-result' | 'error' | 'qa-round' | 'qa-answer'
  content?: string
  /** qa-round：Agent 提出的问题清单 */
  questions?: AgentChatQuestion[]
  /** qa-answer：用户的回答清单 */
  answers?: { question: string; answer: string }[]
  /** optimize：用户是否已确认该版提示词 */
  confirmed?: boolean
  attachmentNames?: string[]
  status?: 'generating' | 'done' | 'failed'
  outputIds?: number[]
  startIds?: number[]
  ts: number
}

/* ---- 智能优化多轮问答 ---- */

/** Agent 提出的单个澄清问题（含 2 个预设选项） */
export interface AgentChatQuestion {
  question: string
  options: string[]
}

/** 后端 agent-chat 接口返回：问题轮 或 优化版提示词 */
export type AgentChatResult =
  | { type: 'questions'; questions: AgentChatQuestion[] }
  | { type: 'optimized'; prompt: string }

/** 调用 agent-chat 的载荷（无状态：每次携带完整问答历史） */
export interface AgentChatPayload {
  prompt: string
  history: { question: string; answer: string }[]
  feedback?: string
  skills?: SkillLite[]
}

/** 技能（纯提示词技能：片段 + 推荐参数） */
export interface SkillLite {
  id?: number
  name: string
  category: 'STYLE' | 'LIGHTING' | 'TEXTURE' | 'OTHER'
  promptFragment: string
  appliesTo?: string | null
  defaultResolution?: string | null
  defaultDuration?: number | null
  description?: string | null
}

/** 进行中的一轮问答卡片状态 */
interface QARound {
  questions: AgentChatQuestion[]
  /** 与 questions 等长；null = 未作答 */
  answers: (string | null)[]
  /** 当前题下标；=== questions.length 表示全部作答完毕（提交态） */
  idx: number
}

interface InpaintCtrl {
  imageUrl?: string
  hasImage: boolean
  onSelectImage: () => void
  onRemoveImage: () => void
  onCrop: () => void
  hasCoords: boolean
}

interface ThreedParams {
  genType: string
  onGenTypeChange: (v: string) => void
  enablePBR: boolean
  onEnablePBRChange: (v: boolean) => void
  faceCount: number
  onFaceCountChange: (v: number) => void
  polygonType: string
  onPolygonTypeChange: (v: string) => void
  resultFormat: string
  onResultFormatChange: (v: string) => void
}

export interface AgentPanelProps {
  shotId: number | null
  shotTitle?: string
  /** 所属项目（用于加载项目默认画风技能） */
  projectId?: string
  // 生成类型 / 模式
  mediaType: AgentMediaType
  onMediaTypeChange: (t: AgentMediaType) => void
  modeChips: { value: string; label: string }[]
  activeChip: string
  onChipChange: (v: string) => void
  // 参考素材
  refAssets: AgentRefAsset[]
  slotMode: AgentSlotMode
  onOpenPicker: (slotIndex: number | null) => void
  onRemoveRef: (slotIndex: number) => void
  onDropOutput: (outputId: number, slotIndex?: number) => void
  /** 画布节点拖入参考条（多图模式，直传 fileRef） */
  onDropCanvasRef?: (fileRef: string) => void
  inpaint?: InpaintCtrl
  // 提示词
  prompt: string
  onPromptChange: (v: string) => void
  promptLabel: string
  promptPlaceholder: string
  onExpandPrompt: () => void
  // 智能优化多轮问答（LLM 驱动：返回澄清问题或优化版提示词）
  agentChat: (payload: AgentChatPayload) => Promise<AgentChatResult>
  // 生成参数
  model: string
  onModelChange: (v: string) => void
  /** 锁定模型（如局部重绘仅支持 Seedream 5.0 Pro）：仅展示该模型，不可切换 */
  lockedModel?: string
  aspectRatio: string
  onAspectRatioChange: (v: string) => void
  resolution: string
  onResolutionChange: (v: string) => void
  resolutionOptions: string[]
  /** 当前模型允许的参考图上限（优云 Qwen-Image 为 10）；不传则不显示计数 */
  refLimit?: number
  duration: number
  onDurationChange: (v: number) => void
  count: number
  onCountChange: (v: number) => void
  /** 随机种子（留空 = 每次随机；固定后同提示词 + 同参数可确定性复现） */
  seed?: string
  onSeedChange?: (v: string) => void
  threedParams?: ThreedParams
  // 生成动作
  onGenerate: () => void
  generating: boolean
  genJobId: number | null
  lastGenOutcome: 'success' | 'fail' | null
  tokenEstimate: number
  /** 当前积分余额（与账户中心同源），展示在面板头 */
  creditBalance?: number | null
  // 生成结果
  outputs: AgentOutputItem[]
  onPreviewOutput: (outputId: number) => void
  // 其他入口
  onToast: (msg: string, type: 'success' | 'error' | 'info') => void
}

/* ============================ Helpers ============================ */

function fileUrl(fileRef?: string): string | undefined {
  if (!fileRef) return undefined
  if (/^https?:\/\//.test(fileRef)) return fileRef
  if (/^mock:\/\//.test(fileRef)) return fileRef
  return '/api/files/' + fileRef
}

// 卡片高度下限：26(内边距) + 88(提示词区) + 9(间距) + 34(参数/发送行) + 冗余
const MIN_CARD_H = 175
// 显示参考条时下限再加 64px 参考条与行间距，保证底部参数/发送行始终完整可见
const MIN_CARD_H_REF = 245

/** 技能分类的视觉标识（颜色 / 底色 / 图标） */
const SKILL_CAT_META: Record<string, { label: string; color: string; tint: string; Icon: LucideIcon }> = {
  STYLE: { label: '画风', color: '#a78bfa', tint: 'rgba(167,139,250,0.14)', Icon: Palette },
  LIGHTING: { label: '光影', color: '#fbbf24', tint: 'rgba(251,191,36,0.14)', Icon: Sun },
  TEXTURE: { label: '质感', color: '#22d3ee', tint: 'rgba(34,211,238,0.14)', Icon: Layers },
  OTHER: { label: '其他', color: '#94a3b8', tint: 'rgba(148,163,184,0.14)', Icon: Sparkles },
}

/** 生成数量：图片 / 视频均可一次出多条，胶囊样式与模型 / 参数一致，保持同一行 */
function CountChip({
  count,
  onChange,
  unit,
}: {
  count: number
  onChange: (v: number) => void
  unit: '张' | '条'
}) {
  const [open, setOpen] = useState(false)
  const btnRef = useRef<HTMLButtonElement | null>(null)
  return (
    <div style={{ position: 'relative', flexShrink: 0 }}>
      <button
        ref={btnRef}
        className="agp-trigger"
        onClick={() => setOpen((v) => !v)}
        title="生成数量"
        style={{ width: 'auto', paddingRight: 10 }}
      >
        <Layers size={12} style={{ color: 'var(--accent)', flexShrink: 0 }} />
        <span style={{ fontVariantNumeric: 'tabular-nums' }}>
          {count} {unit}
        </span>
      </button>
      <AnchoredPopover anchorRef={btnRef} open={open} onClose={() => setOpen(false)} align="right" width={176}>
        <div className="agp-pop-col">
          <PopSection title="生成数量">
            <div className="agp-seg">
              {[1, 2, 3, 4].map((n) => (
                <button
                  key={n}
                  className={`agp-seg-btn${count === n ? ' active' : ''}`}
                  onClick={() => {
                    onChange(n)
                    setOpen(false)
                  }}
                >
                  {n}
                </button>
              ))}
            </div>
          </PopSection>
          <div style={{ fontSize: 10.5, color: 'var(--text-muted)', lineHeight: 1.5 }}>
            每条单独计费，预计消耗随数量增加
          </div>
        </div>
      </AnchoredPopover>
    </div>
  )
}

/** 技能分类筛选胶囊 */
function SkillCatPill({
  label,
  count,
  accent,
  active,
  onClick,
}: {
  label: string
  count: number
  accent?: string
  active: boolean
  onClick: () => void
}) {
  const tone = accent || 'var(--accent)'
  return (
    <button
      onClick={onClick}
      style={{
        border: `1px solid ${active ? `${accent || 'var(--accent)'}55` : 'transparent'}`,
        cursor: 'pointer',
        height: 22,
        padding: '0 9px',
        borderRadius: 9999,
        fontSize: 10.5,
        fontWeight: 650,
        display: 'inline-flex',
        alignItems: 'center',
        gap: 4,
        background: active ? (accent ? `${accent}22` : 'var(--accent-light)') : 'transparent',
        color: active ? tone : 'var(--text-muted)',
        transition: 'background 150ms ease, color 150ms ease, border-color 150ms ease',
      }}
    >
      {label}
      <span style={{ fontSize: 9.5, opacity: 0.6 }}>{count}</span>
    </button>
  )
}

/** 技能条目：分类图标 + 名称 / 描述 + 选中态 */
function SkillRow({ skill, active, onToggle }: { skill: SkillLite; active: boolean; onToggle: () => void }) {
  const meta = SKILL_CAT_META[skill.category || 'OTHER'] || SKILL_CAT_META.OTHER
  const Icon = meta.Icon
  return (
    <motion.button
      whileHover={{ x: 2 }}
      whileTap={{ scale: 0.99 }}
      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
      onClick={onToggle}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 9,
        textAlign: 'left',
        border: `1px solid ${active ? `${meta.color}55` : 'transparent'}`,
        background: active ? meta.tint : 'transparent',
        borderRadius: 10,
        padding: '6px 8px',
        cursor: 'pointer',
        color: 'var(--text-primary)',
        width: '100%',
        transition: 'background 150ms ease, border-color 150ms ease',
      }}
    >
      <span
        style={{
          width: 26,
          height: 26,
          borderRadius: 8,
          background: meta.tint,
          color: meta.color,
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}
      >
        <Icon size={14} />
      </span>
      <span style={{ display: 'flex', flexDirection: 'column', gap: 1, minWidth: 0, flex: 1 }}>
        <span
          style={{
            fontSize: 12,
            fontWeight: 650,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {skill.name}
        </span>
        {skill.description && (
          <span
            style={{
              fontSize: 10.5,
              color: 'var(--text-muted)',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {skill.description}
          </span>
        )}
      </span>
      <span
        style={{
          width: 16,
          height: 16,
          borderRadius: '50%',
          border: `1.5px solid ${active ? 'var(--accent)' : 'var(--border-strong)'}`,
          background: active ? 'var(--accent)' : 'transparent',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
          transition: 'background 150ms ease, border-color 150ms ease',
        }}
      >
        {active && <Check size={10} color="#fff" />}
      </span>
    </motion.button>
  )
}

/** 画幅预设（w/h 为示意小图形尺寸，adaptive 用图标表示） */
const RATIO_OPTIONS: { value: string; label: string; w: number; h: number }[] = [
  { value: 'adaptive', label: '自适应', w: 0, h: 0 },
  { value: '16:9', label: '16:9', w: 18, h: 11 },
  { value: '4:3', label: '4:3', w: 16, h: 12 },
  { value: '1:1', label: '1:1', w: 13, h: 13 },
  { value: '3:4', label: '3:4', w: 11, h: 15 },
  { value: '9:16', label: '9:16', w: 9, h: 16 },
  { value: '21:9', label: '21:9', w: 20, h: 9 },
]

/** 视频时长可选范围（秒）：Seedance / MiniMax 等视频模型统一支持 4-15s 自由取值 */
const DURATION_MIN = 4
const DURATION_MAX = 15

/* ============================ 子组件 ============================ */

/**
 * 锚定在触发按钮上方的浮层（fixed 定位，不受生成卡片 overflow 裁剪）
 * align: left = 浮层左缘对齐按钮左缘；right = 浮层右缘对齐按钮右缘
 */
function AnchoredPopover({
  anchorRef,
  open,
  onClose,
  align = 'left',
  width,
  children,
}: {
  anchorRef: React.RefObject<HTMLButtonElement | null>
  open: boolean
  onClose: () => void
  align?: 'left' | 'right'
  width: number
  children: React.ReactNode
}) {
  const [rect, setRect] = useState<{ left: number; top: number; right: number } | null>(null)
  useEffect(() => {
    if (!open) return
    const update = () => {
      if (anchorRef.current) {
        const r = anchorRef.current.getBoundingClientRect()
        setRect({ left: r.left, top: r.top, right: r.right })
      }
    }
    update()
    // 窗口尺寸变化时重新锚定，避免浮层飘离触发按钮
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [open, anchorRef])
  if (!open || !rect) return null
  // 挂到 body：Agent 侧栏带 transform / overflow:hidden，会让 fixed 浮层被裁剪并被预览区盖住
  return createPortal(
    <>
      <div style={{ position: 'fixed', inset: 0, zIndex: 90 }} onClick={onClose} />
      <motion.div
        className="agp-popover"
        initial={{ opacity: 0, y: 5, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={springSnappy}
        style={{
          position: 'fixed',
          left: align === 'left' ? Math.max(8, rect.left) : undefined,
          right: align === 'right' ? Math.max(8, window.innerWidth - rect.right) : undefined,
          bottom: window.innerHeight - rect.top + 8,
          width,
          zIndex: 91,
          maxHeight: Math.min(430, window.innerHeight * 0.62),
          transformOrigin: align === 'left' ? 'bottom left' : 'bottom right',
        }}
      >
        {children}
      </motion.div>
    </>,
    document.body
  )
}

/** 参数卡片内的分组标题 */
function PopSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="agp-pop-sec">
      <span className="agp-pop-title">{title}</span>
      {children}
    </div>
  )
}

/** 左侧：模型按钮 + 上方模型卡片（生成类型 tab + 平台模型 / 自定义模型分组清单） */
function ModelSelectChip({
  mediaType,
  onMediaTypeChange,
  model,
  onModelChange,
  lockedModel,
}: {
  mediaType: AgentMediaType
  onMediaTypeChange: (t: AgentMediaType) => void
  model: string
  onModelChange: (v: string) => void
  lockedModel?: string
}) {
  const [open, setOpen] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  const queryClient = useQueryClient()
  const btnRef = useRef<HTMLButtonElement | null>(null)

  // 模型清单：平台预置 + 当前用户自定义（账户中心添加后实时可见）
  const { data } = useQuery({
    queryKey: ['model-directory'],
    queryFn: () => api<ModelDirectoryResponse>('/api/models'),
  })

  const modality: 'IMAGE' | 'VIDEO' | 'THREED' =
    mediaType === 'video' ? 'VIDEO' : mediaType === 'threed' ? 'THREED' : 'IMAGE'
  const platformModels = useMemo(
    () => (data?.platform ?? []).filter((p) => p.modality === modality),
    [data, modality],
  )
  const customModels = useMemo(
    () => (data?.custom ?? []).filter((c) => c.modality === modality),
    [data, modality],
  )
  /**
   * 锁定模型时仅展示该模型（如局部重绘锁 Seedream 5.0 Pro）
   *
   * 锁定模型若已被平台停用（欠费 / 下线，目录里不再返回），不能继续锁：
   * 否则下拉里一个选项都没有、点生成也只会报错。此时退回普通列表，
   * 由下面的自动纠正逻辑把当前模型切到该类型第一个可用模型。
   */
  const effectiveLock = lockedModel && platformModels.some((p) => p.id === lockedModel)
    ? lockedModel
    : undefined
  const visiblePlatform = effectiveLock ? platformModels.filter((p) => p.id === effectiveLock) : platformModels
  const visibleCustom = effectiveLock ? [] : customModels
  const current =
    platformModels.find((p) => p.id === model) ??
    customModels.find((c) => c.id === model)

  /* 模型与当前生成类型不匹配（例如选中画布图片节点后模型仍是上一个视频模型）时自动纠正：
     否则会把视频模型 ID 发给图片接口，模型侧直接 400，前端只会显示「模型出错，请重试」 */
  useEffect(() => {
    if (effectiveLock || !data) return
    if (current) return
    const fallback = platformModels[0]?.id ?? customModels[0]?.id
    if (fallback) onModelChange(fallback)
  }, [current, customModels, data, effectiveLock, onModelChange, platformModels])
  const typeIcon =
    mediaType === 'video' ? <Play size={12} /> : mediaType === 'threed' ? <Box size={12} /> : <ImageIcon size={12} />
  const types: { key: AgentMediaType; label: string; icon: React.ReactNode }[] = [
    { key: 'image', label: '图片', icon: <ImageIcon size={12} /> },
    { key: 'video', label: '视频', icon: <Play size={12} /> },
    { key: 'threed', label: '3D', icon: <Box size={12} /> },
  ]

  const renderRow = (id: string, name: string, spec: string | null) => {
    const active = id === model
    return (
      <button
        key={id}
        className={`agp-model-row${active ? ' active' : ''}`}
        onClick={() => {
          onModelChange(id)
          setOpen(false)
        }}
      >
        <span className="agp-model-ic">{typeIcon}</span>
        <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
          <span className="agp-model-name">{name}</span>
          {spec && <span className="agp-model-spec">{spec}</span>}
        </span>
        {active && <Check size={13} style={{ color: 'var(--accent)', flexShrink: 0 }} />}
      </button>
    )
  }

  return (
    <div style={{ position: 'relative', flexShrink: 0 }}>
      <button
        ref={btnRef}
        className="agp-trigger"
        onClick={() => setOpen((v) => !v)}
        title={current?.name || '选择模型 / 生成类型'}
        style={{ width: 124 }}
      >
        <span style={{ display: 'inline-flex', color: 'var(--accent)', flexShrink: 0 }}>{typeIcon}</span>
        <span style={{ minWidth: 0, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {current?.name || '选择模型'}
        </span>
      </button>
      <AnchoredPopover anchorRef={btnRef} open={open} onClose={() => setOpen(false)} align="left" width={268}>
        <div className="agp-pop-col" style={{ gap: 8 }}>
          {/* 生成类型 tab */}
          <div className="agp-seg">
            {types.map((t) => {
              const active = mediaType === t.key
              return (
                <button
                  key={t.key}
                  className={`agp-seg-btn${active ? ' active' : ''}`}
                  onClick={() => onMediaTypeChange(t.key)}
                >
                  {t.icon}
                  {t.label}
                </button>
              )
            })}
          </div>

          {/* 模型清单：平台模型 / 自定义模型（自定义走用户自己的 Key，不消耗平台积分） */}
          <div className="agp-model-list">
            <div className="agp-model-group">平台模型</div>
            {visiblePlatform.map((p) => renderRow(p.id, p.name, p.spec))}
            {!effectiveLock && (
              <>
                <div className="agp-model-group">
                  自定义模型
                  <span
                    className="agp-info-ic"
                    title="自定义模型使用你在账户中心配置的端点与 API Key 调用，不消耗平台积分"
                  >
                    <Info size={11} />
                  </span>
                </div>
                {visibleCustom.length > 0 ? (
                  visibleCustom.map((c) => renderRow(c.id, c.name, c.spec || c.id))
                ) : (
                  <div className="agp-model-empty">暂无自定义模型，点下方「添加模型」接入</div>
                )}
              </>
            )}
          </div>

          {!effectiveLock && (
            <button
              className="agp-model-add"
              onClick={() => {
                setOpen(false)
                setAddOpen(true)
              }}
            >
              <Plus size={12} />
              添加模型
            </button>
          )}
        </div>
      </AnchoredPopover>

      {/* Agent 内直接弹添加表单；保存后刷新清单并自动选中新模型 */}
      {addOpen && (
        <CustomModelModal
          editing={null}
          onClose={() => setAddOpen(false)}
          onSaved={(created?: CustomModelView) => {
            setAddOpen(false)
            queryClient.invalidateQueries({ queryKey: ['model-directory'] })
            queryClient.invalidateQueries({ queryKey: ['custom-models'] })
            if (created && created.modality === modality) onModelChange(created.modelId)
          }}
        />
      )}
    </div>
  )
}

/** 右侧：参数按钮 + 上方参数卡片（内容随当前生成类型变化） */
function ParamsChip({
  mediaType,
  modeChips,
  activeChip,
  onChipChange,
  aspectRatio,
  onAspectRatioChange,
  resolution,
  onResolutionChange,
  resolutionOptions,
  duration,
  onDurationChange,
  seed,
  onSeedChange,
  threedParams,
}: {
  mediaType: AgentMediaType
  modeChips: { value: string; label: string }[]
  activeChip: string
  onChipChange: (v: string) => void
  aspectRatio: string
  onAspectRatioChange: (v: string) => void
  resolution: string
  onResolutionChange: (v: string) => void
  resolutionOptions: string[]
  duration: number
  onDurationChange: (v: number) => void
  seed?: string
  onSeedChange?: (v: string) => void
  threedParams?: ThreedParams
}) {
  const [open, setOpen] = useState(false)
  const btnRef = useRef<HTMLButtonElement | null>(null)
  const modeLabel = modeChips.find((c) => c.value === activeChip)?.label || activeChip
  const ratioLabel = aspectRatio === 'adaptive' ? '自适应' : aspectRatio
  const summary =
    mediaType === 'video'
      ? `${modeLabel} · ${ratioLabel} · ${resolution} · ${duration}s`
      : mediaType === 'threed'
        ? `${modeLabel} · ${threedParams?.genType === 'Geometry' ? '白模' : '带纹理'}`
        : `${modeLabel} · ${ratioLabel} · ${resolution}`
  const p = threedParams
  return (
    <div style={{ position: 'relative', flexShrink: 0 }}>
      <button
        ref={btnRef}
        className="agp-trigger"
        onClick={() => setOpen((v) => !v)}
        title="生成参数"
        style={{ width: 172 }}
      >
        <SlidersHorizontal size={12} style={{ color: 'var(--accent)', flexShrink: 0 }} />
        <span style={{ minWidth: 0, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis' }}>{summary}</span>
      </button>
      <AnchoredPopover anchorRef={btnRef} open={open} onClose={() => setOpen(false)} align="right" width={276}>
        <div className="agp-pop-col">
          {/* 生成方式 */}
          <PopSection title="生成方式">
            <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
              {modeChips.map((c) => {
                const active = activeChip === c.value
                return (
                  <button
                    key={c.value}
                    className={`agp-opt agp-opt-row-only${active ? ' active' : ''}`}
                    onClick={() => onChipChange(c.value)}
                    style={{ minWidth: 76 }}
                  >
                    {c.label}
                  </button>
                )
              })}
            </div>
          </PopSection>

          {mediaType !== 'threed' ? (
            <>
              {/* 画幅 */}
              <PopSection title="画幅">
                <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                  {RATIO_OPTIONS.map((r) => {
                    const active = aspectRatio === r.value
                    return (
                      <button
                        key={r.value}
                        className={`agp-opt${active ? ' active' : ''}`}
                        onClick={() => onAspectRatioChange(r.value)}
                        title={r.label}
                        style={{ minWidth: 54 }}
                      >
                        {r.value === 'adaptive' ? (
                          <LayoutGrid size={14} />
                        ) : (
                          <span className="agp-ratio-rect" style={{ width: r.w, height: r.h }} />
                        )}
                        {r.label}
                      </button>
                    )
                  })}
                </div>
              </PopSection>
              {/* 清晰度 */}
              <PopSection title="清晰度">
                <div className="agp-seg">
                  {resolutionOptions.map((r) => {
                    const active = r === resolution
                    return (
                      <button
                        key={r}
                        className={`agp-seg-btn${active ? ' active' : ''}`}
                        onClick={() => onResolutionChange(r)}
                      >
                        {r}
                      </button>
                    )
                  })}
                </div>
              </PopSection>
              {/* 随机种子（固定后同提示词 + 同参数可确定性复现） */}
              {onSeedChange && (
                <PopSection title="随机种子">
                  <input
                    className="agp-input"
                    type="text"
                    inputMode="numeric"
                    value={seed ?? ''}
                    placeholder="留空 = 每次随机"
                    onChange={(e) => onSeedChange(e.target.value.replace(/[^0-9]/g, ''))}
                  />
                </PopSection>
              )}
              {/* 时长（仅视频）：4-15s 自由取值 */}
              {mediaType === 'video' && (
                <PopSection title="时长">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <input
                      type="range"
                      min={DURATION_MIN}
                      max={DURATION_MAX}
                      step={1}
                      value={Math.min(DURATION_MAX, Math.max(DURATION_MIN, duration))}
                      onChange={(e) => onDurationChange(Number(e.target.value))}
                      style={{ flex: 1, accentColor: 'var(--accent)', cursor: 'pointer' }}
                    />
                    <span style={{ minWidth: 34, textAlign: 'right', fontSize: 12, fontWeight: 600, color: 'var(--text-primary)', fontVariantNumeric: 'tabular-nums' }}>
                      {Math.min(DURATION_MAX, Math.max(DURATION_MIN, duration))}s
                    </span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 2, fontSize: 10.5, color: 'var(--text-muted)' }}>
                    <span>{DURATION_MIN}s</span>
                    <span>{DURATION_MAX}s</span>
                  </div>
                </PopSection>
              )}
            </>
          ) : p ? (
            <>
              {/* 模型类型 */}
              <PopSection title="模型类型">
                <div style={{ display: 'flex', gap: 5 }}>
                  {[
                    { v: 'Normal', l: '带纹理' },
                    { v: 'Geometry', l: '白模' },
                  ].map((o) => {
                    const active = p.genType === o.v
                    return (
                      <button
                        key={o.v}
                        className={`agp-opt agp-opt-row-only${active ? ' active' : ''}`}
                        onClick={() => p.onGenTypeChange(o.v)}
                      >
                        {o.l}
                      </button>
                    )
                  })}
                </div>
              </PopSection>
              {p.genType === 'Normal' && (
                <label className="agp-check">
                  <input type="checkbox" checked={p.enablePBR} onChange={(e) => p.onEnablePBRChange(e.target.checked)} />
                  启用 PBR 材质
                </label>
              )}
              {/* 面数 */}
              <PopSection title="面数">
                <input
                  className="agp-input"
                  type="number"
                  value={p.faceCount}
                  min={10000}
                  step={10000}
                  onChange={(e) => p.onFaceCountChange(Number(e.target.value) || 0)}
                />
              </PopSection>
              {/* 多边形（仅白模） */}
              {p.genType === 'Geometry' && (
                <PopSection title="多边形">
                  <div style={{ display: 'flex', gap: 5 }}>
                    {[
                      { v: 'triangle', l: '三角面' },
                      { v: 'quadrilateral', l: '四边面' },
                    ].map((o) => {
                      const active = p.polygonType === o.v
                      return (
                        <button
                          key={o.v}
                          className={`agp-opt agp-opt-row-only${active ? ' active' : ''}`}
                          onClick={() => p.onPolygonTypeChange(o.v)}
                        >
                          {o.l}
                        </button>
                      )
                    })}
                  </div>
                </PopSection>
              )}
              {/* 输出格式 */}
              <PopSection title="输出格式">
                <div style={{ display: 'flex', gap: 5 }}>
                  {['glb', 'FBX', 'STL', 'USDZ'].map((f) => {
                    const active = p.resultFormat === f
                    return (
                      <button
                        key={f}
                        className={`agp-opt agp-opt-row-only${active ? ' active' : ''}`}
                        onClick={() => p.onResultFormatChange(f)}
                      >
                        {f}
                      </button>
                    )
                  })}
                </div>
              </PopSection>
            </>
          ) : null}
        </div>
      </AnchoredPopover>
    </div>
  )
}

/** 技能库选择面板：已挂载技能为多选，勾选即挂载 / 取消 */
function SkillPickerPanel({
  skills,
  selectedIds,
  onToggle,
  onClear,
}: {
  skills: SkillLite[]
  selectedIds: Set<number>
  onToggle: (id: number) => void
  onClear: () => void
}) {
  const [query, setQuery] = useState('')
  const [cat, setCat] = useState<'ALL' | 'STYLE' | 'LIGHTING' | 'TEXTURE'>('ALL')

  const selected = useMemo(() => skills.filter((s) => s.id != null && selectedIds.has(s.id)), [skills, selectedIds])

  const counts = useMemo(() => {
    const map: Record<string, number> = { STYLE: 0, LIGHTING: 0, TEXTURE: 0 }
    for (const s of skills) if (s.category && map[s.category] != null) map[s.category] += 1
    return map
  }, [skills])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return skills.filter((s) => {
      if (cat !== 'ALL' && s.category !== cat) return false
      if (!q) return true
      return (s.name || '').toLowerCase().includes(q) || (s.description || '').toLowerCase().includes(q)
    })
  }, [skills, cat, query])

  return (
    <div className="agp-pop-col" style={{ gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <span className="agp-pop-title">技能库</span>
        {selected.length > 0 && (
          <button
            onClick={onClear}
            style={{
              marginLeft: 'auto',
              border: 'none',
              background: 'transparent',
              color: 'var(--text-muted)',
              fontSize: 10,
              cursor: 'pointer',
              padding: 0,
            }}
          >
            清空
          </button>
        )}
      </div>

      {/* 已挂载技能：分类色 chip，可直接移除 */}
      {selected.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
          {selected.map((s) => {
            const meta = SKILL_CAT_META[s.category || 'OTHER'] || SKILL_CAT_META.OTHER
            return (
              <span
                key={s.id}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  height: 22,
                  padding: '0 3px 0 8px',
                  borderRadius: 9999,
                  background: meta.tint,
                  border: `1px solid ${meta.color}33`,
                  color: 'var(--text-primary)',
                  fontSize: 11,
                  fontWeight: 600,
                }}
              >
                <span style={{ width: 5, height: 5, borderRadius: '50%', background: meta.color, flexShrink: 0 }} />
                {s.name}
                <button
                  onClick={() => s.id != null && onToggle(s.id)}
                  style={{
                    border: 'none',
                    background: 'transparent',
                    color: 'var(--text-muted)',
                    cursor: 'pointer',
                    display: 'flex',
                    padding: 2,
                    borderRadius: 999,
                  }}
                  title="移除技能"
                >
                  <X size={10} />
                </button>
              </span>
            )
          })}
        </div>
      )}

      {/* 搜索 */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 7,
          height: 30,
          padding: '0 9px',
          borderRadius: 8,
          border: '1px solid var(--border-subtle)',
          background: 'var(--bg-secondary)',
        }}
      >
        <Search size={12} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="搜索技能名称或描述…"
          style={{
            flex: 1,
            minWidth: 0,
            border: 'none',
            background: 'transparent',
            outline: 'none',
            color: 'var(--text-primary)',
            fontSize: 11.5,
            fontFamily: 'inherit',
          }}
        />
        {query && (
          <button
            onClick={() => setQuery('')}
            style={{ border: 'none', background: 'transparent', color: 'var(--text-muted)', cursor: 'pointer', display: 'flex', padding: 2 }}
            title="清空"
          >
            <X size={11} />
          </button>
        )}
      </div>

      {/* 分类 */}
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
        <SkillCatPill label="全部" count={skills.length} active={cat === 'ALL'} onClick={() => setCat('ALL')} />
        {(['STYLE', 'LIGHTING', 'TEXTURE'] as const).map((c) => (
          <SkillCatPill
            key={c}
            label={SKILL_CAT_META[c].label}
            count={counts[c]}
            accent={SKILL_CAT_META[c].color}
            active={cat === c}
            onClick={() => setCat(c)}
          />
        ))}
      </div>

      {/* 列表 */}
      <div
        className="fancy-scroll"
        style={{
          maxHeight: 208,
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: 2,
          margin: '0 -4px',
          padding: '0 4px',
        }}
      >
        {filtered.length === 0 && (
          <div style={{ padding: '14px 0', textAlign: 'center', fontSize: 11, color: 'var(--text-tertiary)' }}>
            没有匹配的技能
          </div>
        )}
        {filtered.map((s) => (
          <SkillRow
            key={s.id}
            skill={s}
            active={s.id != null && selectedIds.has(s.id)}
            onToggle={() => s.id != null && onToggle(s.id)}
          />
        ))}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 10, color: 'var(--text-tertiary)' }}>
        <Info size={10} />
        勾选即挂载，可多选
        <span style={{ marginLeft: 'auto' }}>已挂载 {selected.length}</span>
      </div>
    </div>
  )
}

/** 单个技能详情：点击已挂载 Tab 查看 */
function SkillDetailCard({ skill }: { skill: SkillLite }) {
  const meta = SKILL_CAT_META[skill.category || 'OTHER'] || SKILL_CAT_META.OTHER
  return (
    <div className="agp-pop-col" style={{ gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <span
          className="agp-pop-title"
          style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
        >
          {skill.name}
        </span>
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            height: 20,
            padding: '0 7px',
            borderRadius: 9999,
            background: meta.tint,
            border: `1px solid ${meta.color}33`,
            color: meta.color,
            fontSize: 10,
            fontWeight: 600,
            flexShrink: 0,
          }}
        >
          {meta.label}
        </span>
      </div>
      <div style={{ fontSize: 11.5, lineHeight: 1.65, color: 'var(--text-secondary)' }}>
        {skill.description || '暂无描述'}
      </div>
      {skill.promptFragment && (
        <div
          className="fancy-scroll"
          style={{
            maxHeight: 156,
            overflowY: 'auto',
            padding: '8px 9px',
            borderRadius: 8,
            border: '1px solid var(--border-subtle)',
            background: 'var(--bg-secondary)',
            fontSize: 11,
            lineHeight: 1.6,
            color: 'var(--text-tertiary)',
            whiteSpace: 'pre-wrap',
          }}
        >
          {skill.promptFragment}
        </div>
      )}
      <div style={{ fontSize: 10, color: 'var(--text-tertiary)' }}>悬停 Tab 左上角 × 可移除该技能</div>
    </div>
  )
}

/** 已挂载技能：Tab 行 + 末尾「+」从技能库添加；点击 Tab 查看详情 */
function SkillMountTabs({
  skills,
  selectedIds,
  onToggle,
  onClear,
}: {
  skills: SkillLite[]
  selectedIds: Set<number>
  onToggle: (id: number) => void
  onClear: () => void
}) {
  const addRef = useRef<HTMLButtonElement | null>(null)
  const viewRef = useRef<HTMLButtonElement | null>(null)
  const [addOpen, setAddOpen] = useState(false)
  const [viewSkill, setViewSkill] = useState<SkillLite | null>(null)

  const mounted = useMemo(
    () => skills.filter((s) => s.id != null && selectedIds.has(s.id)),
    [skills, selectedIds],
  )

  return (
    <div className="agp-skill-row">
      <div className="agp-skill-tabs fancy-scroll">
        {mounted.map((s) => (
          <span key={s.id} className="agp-skill-tab-wrap">
            <button
              type="button"
              className="agp-skill-tab"
              title={`${s.name}（点击查看）`}
              onClick={(e) => {
                viewRef.current = e.currentTarget
                setViewSkill(s)
              }}
            >
              <Sparkles size={11} />
              <span className="agp-skill-tab-name">{s.name}</span>
            </button>
            <button
              type="button"
              className="agp-skill-tab-x"
              title="移除技能"
              aria-label={`移除技能 ${s.name}`}
              onClick={(e) => {
                e.stopPropagation()
                if (s.id != null) onToggle(s.id)
              }}
            >
              <X size={9} />
            </button>
          </span>
        ))}
        <button
          ref={addRef}
          type="button"
          className="agp-skill-add"
          title="从技能库添加技能"
          aria-label="添加技能"
          onClick={() => setAddOpen((v) => !v)}
        >
          <Plus size={14} />
        </button>
      </div>

      <AnchoredPopover anchorRef={addRef} open={addOpen} onClose={() => setAddOpen(false)} align="left" width={320}>
        <SkillPickerPanel skills={skills} selectedIds={selectedIds} onToggle={onToggle} onClear={onClear} />
      </AnchoredPopover>

      <AnchoredPopover anchorRef={viewRef} open={!!viewSkill} onClose={() => setViewSkill(null)} align="left" width={300}>
        {viewSkill && <SkillDetailCard skill={viewSkill} />}
      </AnchoredPopover>
    </div>
  )
}

/** 问答卡片：智能优化时占据提示词框区域，切换式逐题作答（2 个预设选项 + 其他自由填写） */
function QACard({
  round,
  busy,
  onSelect,
  onOther,
  onPrev,
  onJump,
  onSubmit,
  onExit,
}: {
  round: QARound
  busy: boolean
  onSelect: (qi: number, answer: string) => void
  onOther: (qi: number, text: string) => void
  onPrev: () => void
  onJump: (qi: number) => void
  onSubmit: () => void
  onExit: () => void
}) {
  const [otherText, setOtherText] = useState('')
  const total = round.questions.length
  const done = round.idx >= total
  const qi = round.idx
  const q = done ? null : round.questions[qi]
  const current = done ? null : round.answers[qi]
  const isCustom = !!current && !!q && !q.options.includes(current)

  // 切题 / 进入提交态时重置「其他」输入框；回看自定义作答的题时回填
  useEffect(() => {
    setOtherText(isCustom && current ? current : '')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qi, done])

  const submitOther = () => {
    const t = otherText.trim()
    if (t && !busy) onOther(qi, t)
  }

  return (
    <div className="agp-qa-card">
      {/* 头部：进度 + 退出 */}
      <div className="agp-qa-hd">
        <Sparkles size={12} style={{ color: 'var(--accent)', flexShrink: 0 }} />
        <span className="agp-qa-hd-title">
          {done ? '已完成全部问题，确认后提交' : `Agent 需要确认 ${qi + 1}/${total}`}
        </span>
        <button className="agp-icon-btn" onClick={onExit} title="退出问答（本次智能优化中止）">
          <X size={11} />
        </button>
      </div>

      {done ? (
        <>
          {/* 提交态：全部问答摘要，点击可回改 */}
          <div className="agp-qa-sum">
            {round.questions.map((qq, i) => (
              <button
                key={i}
                className="agp-qa-sum-row"
                onClick={() => onJump(i)}
                disabled={busy}
                title={`${qq.question}\n${round.answers[i]}`}
              >
                <span className="agp-qa-sum-q">Q{i + 1}</span>
                <span className="agp-qa-sum-text">{qq.question}</span>
                <span className="agp-qa-sum-ans">{round.answers[i]}</span>
              </button>
            ))}
          </div>
          <div className="agp-qa-hint-row">
            <span className="agp-qa-hint-label">点击任意一条可返回修改</span>
            <button onClick={onSubmit} disabled={busy} className="btn btn-primary agp-btn-sm" style={{ marginLeft: 'auto' }}>
              {busy ? <Spinner size="sm" /> : <Send size={11} />}
              提交回答
            </button>
          </div>
        </>
      ) : (
        q && (
          <>
            {/* 问题 */}
            <div className="agp-qa-q">{q.question}</div>
            {/* 预设选项：点选即跳下一题 */}
            <div className="agp-qa-opts">
              {q.options.map((opt) => {
                const active = current === opt
                return (
                  <button
                    key={opt}
                    className={`agp-qa-opt${active ? ' active' : ''}`}
                    onClick={() => !busy && onSelect(qi, opt)}
                    title={opt}
                    disabled={busy}
                  >
                    {opt}
                  </button>
                )
              })}
            </div>
            {/* 其他：自由填写（输入框与确认按钮同行） */}
            <div className="agp-qa-othrow">
              <input
                className="agp-input"
                value={otherText}
                onChange={(e) => setOtherText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') submitOther()
                }}
                placeholder="其他：自定义回答…"
                disabled={busy}
                style={{ flex: 1, minWidth: 0, width: 'auto' }}
              />
              <button
                onClick={submitOther}
                disabled={busy || !otherText.trim()}
                className="btn agp-btn-xs"
                style={{ fontSize: 10.5, padding: '4px 10px', flexShrink: 0 }}
              >
                确认
              </button>
            </div>
            {/* 底部：上一题 + 进度点 */}
            <div className="agp-qa-hint-row" style={{ marginTop: 'auto' }}>
              <button onClick={onPrev} disabled={qi === 0 || busy} className="btn agp-btn-xs">
                <ArrowLeft size={10} />
                上一题
              </button>
              <div className="agp-nav">
                {round.questions.map((_, i) => (
                  <button
                    key={i}
                    className={`agp-nav-dot${round.answers[i] ? ' on' : ''}${i === qi ? ' cur' : ''}`}
                    onClick={() => !busy && onJump(i)}
                    disabled={busy}
                    title={`第 ${i + 1} 题`}
                  />
                ))}
              </div>
            </div>
          </>
        )
      )}
    </div>
  )
}

/**
 * Agent 轨道星环头像（SVG compact 版）：
 * 用于消息行 / 空状态等小尺寸场景（27px），两条虚线椭圆环 + 呼吸核心，
 * 与面板头 ParticlesOrb 粒子球同属「发光核心」意象语言。
 * 状态切换纯 CSS 变量驱动（周期 + 颜色），prefers-reduced-motion 停帧留静态构图。
 */
function AgentOrb({ state = 'idle' }: { state?: 'idle' | 'busy' | 'gen' }) {
  return (
    <span className={`agp-orb agp-orb--${state}`} aria-hidden>
      <svg viewBox="0 0 24 24" width="100%" height="100%">
        {/* 核心光晕：最底层，随呼吸扩散，状态变色 */}
        <circle className="agp-orb-core-halo" cx="12" cy="12" r="4.6" />
        {/* 环 A（主环，带卫星）：倾斜 24° */}
        <g transform="rotate(24 12 12)">
          <g className="agp-orb-ring agp-orb-ring-a">
            <ellipse className="agp-orb-track" cx="12" cy="12" rx="10.4" ry="4.2" />
            <circle className="agp-orb-sat" cx="22.4" cy="12" r="1.3" />
          </g>
        </g>
        {/* 环 B（带小卫星）：倾斜 -48°，反向 */}
        <g transform="rotate(-48 12 12)">
          <g className="agp-orb-ring agp-orb-ring-b">
            <ellipse className="agp-orb-track" cx="12" cy="12" rx="8.8" ry="3.5" />
            <circle className="agp-orb-sat agp-orb-sat-sm" cx="20.8" cy="12" r="1" />
          </g>
        </g>
        {/* 呼吸核心 + 固定高光（球体感光源） */}
        <circle className="agp-orb-core" cx="12" cy="12" r="3" />
        <circle className="agp-orb-core-hl" cx="10.9" cy="10.7" r="1" />
      </svg>
    </span>
  )
}

/** 输入框内的单张素材缩略图：圆角矩形，悬停显示删除 */
function AssetThumb({
  url,
  name,
  size = 34,
  onClick,
  onClear,
  onDropOutput,
  onDropCanvasRef,
}: {
  url?: string
  name?: string
  size?: number
  onClick: () => void
  onClear?: () => void
  onDropOutput?: (outputId: number) => void
  onDropCanvasRef?: (fileRef: string) => void
}) {
  const [hover, setHover] = useState(false)
  return (
    <div
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onClick={onClick}
      onDragOver={(e) => {
        e.preventDefault()
        e.dataTransfer.dropEffect = 'copy'
      }}
      onDrop={(e) => {
        e.preventDefault()
        const id = e.dataTransfer.getData('application/x-output-id')
        if (id && onDropOutput) {
          onDropOutput(Number(id))
          return
        }
        const canvasRef = e.dataTransfer.getData('application/x-canvas-ref')
        if (canvasRef && onDropCanvasRef) onDropCanvasRef(canvasRef)
      }}
      title={name || '素材'}
      style={{
        position: 'relative',
        width: size,
        height: size,
        borderRadius: 9,
        overflow: 'hidden',
        flexShrink: 0,
        cursor: 'pointer',
        border: url ? '1px solid var(--border-default)' : '1px dashed var(--border-strong)',
        background: url ? 'var(--bg-secondary)' : 'transparent',
        transition: 'border-color 150ms var(--ease-out)',
      }}
    >
      {url ? (
        <img src={url} alt={name || ''} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} draggable={false} />
      ) : (
        <span style={{ display: 'flex', width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)' }}>
          <Plus size={13} />
        </span>
      )}
      {url && onClear && hover && (
        <button
          onClick={(e) => {
            e.stopPropagation()
            onClear()
          }}
          title="移除"
          style={{
            position: 'absolute',
            top: 1,
            right: 1,
            width: 14,
            height: 14,
            borderRadius: '50%',
            border: 'none',
            background: 'rgba(0,0,0,0.62)',
            color: '#fff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            padding: 0,
          }}
        >
          <X size={9} />
        </button>
      )}
    </div>
  )
}

/** 素材入口：圆形 + 按钮，放在底部控件行最左侧 */
function MaterialAddButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      className="agp-material-add"
      onClick={onClick}
      title="导入素材：支持画布节点 / 生成结果 / 本地文件"
      aria-label="导入素材"
    >
      <Plus size={15} />
    </button>
  )
}

/** 输入框内的素材行：已导入素材横向排列 */
function MaterialDock({
  inpaint,
  slotMode,
  refAssets,
  onOpenPicker,
  onRemoveRef,
  onDropOutput,
  onDropCanvasRef,
  refLimit,
}: {
  inpaint?: {
    imageUrl?: string
    hasImage: boolean
    onSelectImage: () => void
    onRemoveImage: () => void
    onCrop: () => void
    hasCoords: boolean
  }
  slotMode: AgentSlotMode
  refAssets: AgentRefAsset[]
  onOpenPicker: (index: number | null) => void
  onRemoveRef: (index: number) => void
  onDropOutput: (outputId: number, slotIndex?: number) => void
  onDropCanvasRef?: (fileRef: string) => void
  refLimit?: number
}) {
  return (
    <div
      style={{
        position: 'absolute',
        left: 8,
        right: 8,
        bottom: 5,
        zIndex: 7,
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        overflowX: 'auto',
        overflowY: 'hidden',
        scrollbarWidth: 'none',
      }}
    >
      {inpaint ? (
        <AssetThumb
          url={inpaint.imageUrl}
          name="局部重绘底图"
          onClick={inpaint.onSelectImage}
          onClear={inpaint.hasImage ? inpaint.onRemoveImage : undefined}
        />
      ) : slotMode === 'dual' ? (
        [0, 1].map((i) => (
          <AssetThumb
            key={i}
            url={fileUrl(refAssets[i]?.thumbnailRef || refAssets[i]?.fileRef)}
            name={refAssets[i]?.name || (i === 0 ? '首帧' : '尾帧')}
            onClick={() => onOpenPicker(i)}
            onClear={refAssets[i] ? () => onRemoveRef(i) : undefined}
            onDropOutput={(id) => onDropOutput(id, i)}
          />
        ))
      ) : slotMode === 'single' ? (
        <AssetThumb
          url={fileUrl(refAssets[0]?.thumbnailRef || refAssets[0]?.fileRef)}
          name={refAssets[0]?.name || '参考图'}
          onClick={() => onOpenPicker(0)}
          onClear={refAssets[0] ? () => onRemoveRef(0) : undefined}
          onDropOutput={(id) => onDropOutput(id, 0)}
        />
      ) : (
        refAssets.map((a, i) => (
          <AssetThumb
            key={a.id}
            url={fileUrl(a.thumbnailRef || a.fileRef)}
            name={a.name}
            onClick={() => onOpenPicker(null)}
            onClear={() => onRemoveRef(i)}
            onDropOutput={(id) => onDropOutput(id)}
            onDropCanvasRef={onDropCanvasRef}
          />
        ))
      )}

      {inpaint && (
        <button
          onClick={inpaint.onCrop}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            height: 22,
            padding: '0 7px',
            flexShrink: 0,
            borderRadius: 9999,
            border: '1px solid var(--border-default)',
            background: 'transparent',
            color: 'var(--text-secondary)',
            fontSize: 10,
            cursor: 'pointer',
            whiteSpace: 'nowrap',
          }}
        >
          <PencilLine size={9} />
          {inpaint.hasCoords ? '重新框选' : '框选'}
        </button>
      )}

      {!inpaint && refLimit != null && refLimit > 0 && slotMode === 'multi' && (
        <span
          title={`该模型最多 ${refLimit} 张参考图`}
          style={{
            fontSize: 10,
            color: refAssets.length >= refLimit ? 'var(--error)' : 'var(--text-muted)',
            whiteSpace: 'nowrap',
            flexShrink: 0,
            paddingLeft: 2,
          }}
        >
          {refAssets.length}/{refLimit}
        </span>
      )}
    </div>
  )
}

/** 聊天生成结果缩略图 */
function ResultThumb({
  output,
  index,
  onClick,
}: {
  output: AgentOutputItem
  /** 出场 stagger 序号 */
  index?: number
  onClick: () => void
}) {
  const [err, setErr] = useState(false)
  const url = fileUrl(output.fileRef)
  const isVideo = output.type === 'VIDEO'
  return (
    <motion.div
      className="agp-thumb"
      onClick={onClick}
      title={output.name || (isVideo ? '视频' : '图片')}
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.9 }}
      transition={{ ...springBouncy, delay: (index ?? 0) * 0.05 }}
      whileHover={{ scale: 1.05 }}
      whileTap={{ scale: 0.96 }}
    >
      {isVideo ? (
        <video src={url} muted playsInline preload="metadata" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      ) : err || !url ? (
        <ImageIcon size={14} />
      ) : (
        <img src={url} alt="" onError={() => setErr(true)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} draggable={false} />
      )}
      {isVideo && (
        <div className="agp-thumb-play">
          <Play size={13} color="#fff" />
        </div>
      )}
    </motion.div>
  )
}

/* ============================ 主组件 ============================ */

let msgSeq = 1

export default function AgentPanel(props: AgentPanelProps) {
  const {
    shotId,
    shotTitle,
    projectId,
    mediaType,
    onMediaTypeChange,
    modeChips,
    activeChip,
    onChipChange,
    refAssets,
    slotMode,
    onOpenPicker,
    onRemoveRef,
    onDropOutput,
    onDropCanvasRef,
    inpaint,
    prompt,
    onPromptChange,
    promptLabel,
    promptPlaceholder,
    onExpandPrompt,
    agentChat,
    model,
    onModelChange,
    lockedModel,
    aspectRatio,
    onAspectRatioChange,
    resolution,
    onResolutionChange,
    resolutionOptions,
    refLimit,
    duration,
    onDurationChange,
    count,
    onCountChange,
    seed,
    onSeedChange,
    threedParams,
    onGenerate,
    generating,
    genJobId,
    lastGenOutcome,
    tokenEstimate,
    creditBalance,
    outputs,
    onPreviewOutput,
    onToast,
  } = props

  /* ---- 聊天状态（按分镜隔离，前端内存态；后端持久化为第二阶段） ---- */
  const [chatsByShot, setChatsByShot] = useState<Record<number, ChatMsg[]>>({})
  const messages = (shotId != null && chatsByShot[shotId]) || []
  const chatScrollRef = useRef<HTMLDivElement | null>(null)

  const pushMsg = (msg: Omit<ChatMsg, 'id' | 'ts'>) => {
    if (shotId == null) return
    setChatsByShot((prev) => ({
      ...prev,
      [shotId]: [...(prev[shotId] || []), { ...msg, id: msgSeq++, ts: Date.now() }],
    }))
  }
  const patchMsgById = (id: number, patch: Partial<ChatMsg>) => {
    if (shotId == null) return
    setChatsByShot((prev) => {
      if (shotId == null) return prev
      const list = prev[shotId] || []
      const idx = list.findIndex((m) => m.id === id)
      if (idx === -1) return prev
      const next = [...list]
      next[idx] = { ...next[idx], ...patch }
      return { ...prev, [shotId]: next }
    })
  }
  const patchLastGenResult = (patch: Partial<ChatMsg>) => {
    if (shotId == null) return
    setChatsByShot((prev) => {
      const list = prev[shotId] || []
      const idx = [...list].reverse().findIndex((m) => m.kind === 'gen-result' && m.status === 'generating')
      if (idx === -1) return prev
      const realIdx = list.length - 1 - idx
      const next = [...list]
      next[realIdx] = { ...next[realIdx], ...patch }
      return { ...prev, [shotId]: next }
    })
  }

  /* ---- 生成卡片高度（拖拽上边缘调节） ---- */
  const [cardH, setCardH] = useState(240)
  const dragRef = useRef<{ startY: number; startH: number } | null>(null)
  const onHandlePointerDown = (e: React.PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    dragRef.current = { startY: e.clientY, startH: cardH }
  }
  const onHandlePointerMove = (e: React.PointerEvent) => {
    if (!dragRef.current) return
    const delta = dragRef.current.startY - e.clientY
    const minH = showRefArea ? MIN_CARD_H_REF : MIN_CARD_H
    const maxH = Math.max(minH + 60, window.innerHeight * 0.72)
    setCardH(Math.min(Math.max(dragRef.current.startH + delta, minH), maxH))
  }
  const onHandlePointerUp = () => {
    dragRef.current = null
  }

  /* ---- 智能优化（多轮问答 -> 优化版确认 -> 生成） ---- */
  const [smartOpt, setSmartOpt] = useState(false)

  /* ---- 技能（纯提示词技能：项目默认画风自动带入，选中片段拼进 prompt） ---- */
  const [selectedSkillIds, setSelectedSkillIds] = useState<Set<number>>(new Set())
  const skillDefaultKeyRef = useRef('')
  const resolutionTouchedRef = useRef(false)
  const durationTouchedRef = useRef(false)

  const mediaSkillKey = mediaType === 'video' ? 'VIDEO' : mediaType === 'threed' ? 'THREED' : 'IMAGE'
  const { data: allSkills = [] } = useQuery({
    queryKey: ['workshop-skills'],
    queryFn: () => api<SkillLite[]>('/api/workshop/skills'),
    staleTime: 30_000,
  })
  const { data: projectStyle } = useQuery({
    queryKey: ['project-style', projectId],
    queryFn: () =>
      api<{
        styleKey?: string | null
        styleSkillId?: number | null
        lightingSkillId?: number | null
        textureSkillId?: number | null
      }>(`/api/workshop/projects/${projectId}/style`),
    enabled: !!projectId,
  })

  const skillApplies = (s: SkillLite) => {
    if (!s.appliesTo) return true
    return s.appliesTo.split(',').map((x) => x.trim().toUpperCase()).includes(mediaSkillKey)
  }
  const visibleSkills = useMemo(() => allSkills.filter(skillApplies), [allSkills, mediaSkillKey])
  const selectedSkills = useMemo(
    () => visibleSkills.filter((s) => s.id != null && selectedSkillIds.has(s.id)),
    [visibleSkills, selectedSkillIds],
  )

  /** 去掉文本中已有的技能片段（避免反复勾选时重复叠加） */
  const stripSkillFragments = (text: string) => {
    let t = text
    for (const s of allSkills) {
      if (!s.promptFragment) continue
      t = t.split(s.promptFragment).join('')
    }
    return t.replace(/^[，,、\s]+|[，,、\s]+$/g, '')
  }

  /** 拼装：画风在前、光影/质感在后，最后接原始提示词 */
  const composeSkillPrompt = (text: string, ids: Set<number>) => {
    const picked = allSkills.filter((s) => s.id != null && ids.has(s.id))
    const styles = picked.filter((s) => s.category === 'STYLE').map((s) => s.promptFragment)
    const others = picked.filter((s) => s.category !== 'STYLE').map((s) => s.promptFragment)
    const base = stripSkillFragments(text)
    return [...styles, ...others, base].filter(Boolean).join('，')
  }

  const applySkillDefaults = (ids: Set<number>) => {
    const style = allSkills.find((s) => s.category === 'STYLE' && s.id != null && ids.has(s.id))
    if (style?.defaultResolution && !resolutionTouchedRef.current) onResolutionChange(style.defaultResolution)
    if (style?.defaultDuration && !durationTouchedRef.current) onDurationChange(style.defaultDuration)
  }

  // 项目默认画风：首次进入某分镜/类型时自动选中并拼装一次
  useEffect(() => {
    if (!projectStyle || allSkills.length === 0) return
    const key = `${projectId || ''}:${shotId ?? 'x'}:${mediaType}`
    if (skillDefaultKeyRef.current === key) return
    skillDefaultKeyRef.current = key
    const ids = [projectStyle.styleSkillId, projectStyle.lightingSkillId, projectStyle.textureSkillId]
      .filter((id): id is number => typeof id === 'number')
    const valid = ids.filter((id) => allSkills.some((s) => s.id === id && skillApplies(s)))
    if (!valid.length) return
    const next = new Set(valid)
    setSelectedSkillIds(next)
    applySkillDefaults(next)
    const composed = composeSkillPrompt(prompt, next)
    if (composed !== prompt) onPromptChange(composed)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectStyle, allSkills, projectId, shotId, mediaType])

  const toggleSkill = (id: number) => {
    const next = new Set(selectedSkillIds)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setSelectedSkillIds(next)
    if (next.has(id) && !selectedSkillIds.has(id)) applySkillDefaults(next)
    const composed = composeSkillPrompt(prompt, next)
    if (composed !== prompt) onPromptChange(composed)
  }

  const selectedSkillPayload: SkillLite[] = selectedSkills.map((s) => ({
    name: s.name,
    category: s.category,
    promptFragment: s.promptFragment,
  }))

  /* 提示词框滚动条：仅在滚动时浮现（配合 .fancy-scroll CSS） */
  const [taScrolling, setTaScrolling] = useState(false)
  const taScrollTimer = useRef<number | undefined>(undefined)
  const handleTaScroll = () => {
    setTaScrolling(true)
    window.clearTimeout(taScrollTimer.current)
    taScrollTimer.current = window.setTimeout(() => setTaScrolling(false), 700)
  }

  /* 聊天区滚动条：同上，仅在滚动时浮现 */
  const [chatScrolling, setChatScrolling] = useState(false)
  const chatScrollTimer = useRef<number | undefined>(undefined)
  const handleChatScroll = () => {
    setChatScrolling(true)
    window.clearTimeout(chatScrollTimer.current)
    chatScrollTimer.current = window.setTimeout(() => setChatScrolling(false), 700)
  }

  const [smartBusy, setSmartBusy] = useState(false)
  const [qaRound, setQaRound] = useState<QARound | null>(null)
  /** 本轮智能优化会话：触发时的原始提示词 + 累计问答历史 */
  const [smartPrompt, setSmartPrompt] = useState('')
  const [qaHistory, setQaHistory] = useState<{ question: string; answer: string }[]>([])
  /** 「继续调整」输入态：目标优化版消息 id */
  const [adjustMsgId, setAdjustMsgId] = useState<number | null>(null)
  const [adjustText, setAdjustText] = useState('')
  const [adjustBusy, setAdjustBusy] = useState(false)

  /** 最新一条未确认的优化版消息 id（只有它显示「确认并生成」） */
  const lastOptimizeId = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i]
      if (m.kind === 'optimize' && !m.confirmed) return m.id
    }
    return null
  }, [messages])

  /** 应用 agent-chat 结果：新一轮问题（弹出问答卡片）或优化版提示词 */
  const applyAgentResult = (res: AgentChatResult) => {
    if (res.type === 'questions' && res.questions.length > 0) {
      pushMsg({ role: 'agent', kind: 'qa-round', questions: res.questions })
      setQaRound({ questions: res.questions, answers: res.questions.map(() => null), idx: 0 })
    } else if (res.type === 'optimized' && res.prompt) {
      setQaRound(null)
      pushMsg({ role: 'agent', kind: 'optimize', content: res.prompt })
    } else {
      setQaRound(null)
      pushMsg({ role: 'agent', kind: 'error', content: '优化结果为空，请重试' })
    }
  }

  /** 发送图标：智能优化开 -> 启动问答；关 -> 直接生成 */
  const handleSend = () => {
    if (smartBusy || qaRound || generating) return
    if (smartOpt) void startSmart()
    else handleGenerateClick()
  }

  /** Agent 模式开关：关闭时退出进行中的问答，恢复提示词输入框 */
  const toggleAgentMode = () => {
    const next = !smartOpt
    setSmartOpt(next)
    if (!next) setQaRound(null)
  }

  /** 统一发送禁用态：仅忙态（生成中 / Agent 忙 / 问答中）禁用，生成前提由 handleGenerate 提示 */
  const sendDisabled = generating || smartBusy || !!qaRound

  /** 面板头头像状态：最近一次生成失败 → error（直到下次生成成功或新的生成覆盖） */
  const orbState: OrbState = useMemo(() => {
    if (generating) return 'gen'
    if (smartBusy) return 'busy'
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i]
      if (m.kind === 'gen-result') return m.status === 'failed' ? 'error' : 'idle'
    }
    return 'idle'
  }, [generating, smartBusy, messages])

  /** 启动智能优化：发送原始提示词给 Agent */
  const startSmart = async () => {
    const p = prompt.trim()
    if (!p) {
      onToast('请先输入提示词', 'error')
      return
    }
    pushMsg({ role: 'user', kind: 'text', content: p, attachmentNames: refAssets.map((a) => a.name) })
    setSmartPrompt(p)
    setQaHistory([])
    setAdjustMsgId(null)
    setQaRound(null)
    setSmartBusy(true)
    try {
      const res = await agentChat({ prompt: p, history: [], skills: selectedSkillPayload })
      applyAgentResult(res)
    } catch (err) {
      setQaRound(null)
      pushMsg({ role: 'agent', kind: 'error', content: err instanceof Error ? err.message : '智能优化失败，请重试' })
    } finally {
      setSmartBusy(false)
    }
  }

  /** 问答卡片：选中预设选项 / 填写其他（自动跳下一题） */
  const handleQAAnswer = (qi: number, answer: string) => {
    setQaRound((r) => {
      if (!r) return r
      const answers = [...r.answers]
      answers[qi] = answer
      return { ...r, answers, idx: Math.min(qi + 1, r.questions.length) }
    })
  }

  /** 提交全部回答：写入聊天 + 累计历史，请求下一轮（追问或优化版） */
  const submitQA = async () => {
    if (!qaRound || smartBusy) return
    const pairs: { question: string; answer: string }[] = []
    qaRound.questions.forEach((q, i) => {
      const a = qaRound.answers[i]
      if (a) pairs.push({ question: q.question, answer: a })
    })
    if (pairs.length < qaRound.questions.length) {
      const firstEmpty = qaRound.answers.findIndex((a) => !a)
      onToast('还有未作答的问题', 'error')
      setQaRound((r) => (r ? { ...r, idx: firstEmpty } : r))
      return
    }
    pushMsg({ role: 'user', kind: 'qa-answer', answers: pairs })
    const history = [...qaHistory, ...pairs]
    setQaHistory(history)
    setSmartBusy(true)
    try {
      const res = await agentChat({ prompt: smartPrompt, history, skills: selectedSkillPayload })
      applyAgentResult(res)
    } catch (err) {
      setQaRound(null)
      pushMsg({ role: 'agent', kind: 'error', content: err instanceof Error ? err.message : '智能优化失败，请重试' })
    } finally {
      setSmartBusy(false)
    }
  }

  /** 确认优化版：回填提示词并触发生成 */
  const confirmOptimize = (msg: ChatMsg) => {
    if (!msg.content) return
    patchMsgById(msg.id, { confirmed: true })
    setAdjustMsgId(null)
    onPromptChange(msg.content)
    onGenerate()
  }

  /** 继续调整：提交修改意见，请求新的优化版 */
  const submitAdjust = async () => {
    const fb = adjustText.trim()
    if (!fb || adjustBusy) return
    setAdjustBusy(true)
    try {
      const res = await agentChat({ prompt: smartPrompt, history: qaHistory, feedback: fb, skills: selectedSkillPayload })
      setAdjustMsgId(null)
      setAdjustText('')
      applyAgentResult(res)
    } catch (err) {
      pushMsg({ role: 'agent', kind: 'error', content: err instanceof Error ? err.message : '调整失败，请重试' })
    } finally {
      setAdjustBusy(false)
    }
  }

  /* ---- 生成动作：点击时记录用户消息，Job 启动后追加结果卡片 ---- */
  const handleGenerateClick = () => {
    pushMsg({
      role: 'user',
      kind: 'text',
      content: prompt.trim() || `（${promptLabel}为空，直接使用当前参数与参考素材生成）`,
      attachmentNames: refAssets.map((a) => a.name),
    })
    onGenerate()
  }
  const prevJobRef = useRef<number | null>(null)
  useEffect(() => {
    if (genJobId != null && prevJobRef.current == null) {
      // Job 刚启动：记录启动时的成品快照，用于完成后 diff 新结果
      pushMsg({ role: 'agent', kind: 'gen-result', status: 'generating', startIds: outputs.map((o) => o.id) })
    }
    if (genJobId == null && prevJobRef.current != null) {
      // Job 刚结束：按结果标记成功/失败，并尝试立即挂上新增成品
      const startIds: number[] = []
      setChatsByShot((prev) => {
        if (shotId == null) return prev
        const list = prev[shotId] || []
        const idx = [...list].reverse().findIndex((m) => m.kind === 'gen-result' && m.status === 'generating')
        if (idx === -1) return prev
        const realIdx = list.length - 1 - idx
        const m = list[realIdx]
        ;(m.startIds || []).forEach((id) => startIds.push(id))
        const newIds = outputs.filter((o) => !(m.startIds || []).includes(o.id)).map((o) => o.id)
        const next = [...list]
        next[realIdx] = {
          ...m,
          status: lastGenOutcome === 'fail' ? 'failed' : 'done',
          outputIds: lastGenOutcome === 'fail' ? [] : newIds,
        }
        return { ...prev, [shotId]: next }
      })
    }
    prevJobRef.current = genJobId
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [genJobId, lastGenOutcome])

  // 成品列表刷新后，给还没挂上缩略图的已完成结果卡片补挂
  useEffect(() => {
    if (shotId == null) return
    setChatsByShot((prev) => {
      const list = prev[shotId] || []
      let changed = false
      const next = list.map((m) => {
        if (m.kind === 'gen-result' && m.status === 'done' && (!m.outputIds || m.outputIds.length === 0)) {
          const newIds = outputs.filter((o) => !(m.startIds || []).includes(o.id)).map((o) => o.id)
          if (newIds.length > 0) {
            changed = true
            return { ...m, outputIds: newIds }
          }
        }
        return m
      })
      return changed ? { ...prev, [shotId]: next } : prev
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outputs])

  // 新消息自动滚到底部（平滑滚动）
  useEffect(() => {
    const el = chatScrollRef.current
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
  }, [messages.length, messages[messages.length - 1]?.status, messages[messages.length - 1]?.outputIds?.length])

  const clearChat = () => {
    if (shotId == null) return
    setChatsByShot((prev) => ({ ...prev, [shotId]: [] }))
  }

  const outputsById = useMemo(() => {
    const map = new Map<number, AgentOutputItem>()
    outputs.forEach((o) => map.set(o.id, o))
    return map
  }, [outputs])

  /* ---- 参考区形态 ---- */
  const showRefArea =
    !!inpaint ||
    (slotMode === 'multi' || slotMode === 'single' || slotMode === 'dual')

  /** 是否已有素材缩略图：没有时不占位、不渲染素材行 */
  const hasRefThumbs = inpaint ? !!inpaint.imageUrl : refAssets.some(Boolean)

  /** 素材入口：按当前参考模式打开对应的选择器 */
  const handleAddMaterial = () => {
    if (inpaint) inpaint.onSelectImage()
    else if (slotMode === 'dual') onOpenPicker(refAssets[0] ? 1 : 0)
    else if (slotMode === 'single') onOpenPicker(0)
    else onOpenPicker(null)
  }

  /* 卡片下限随参考条显隐变化：切换类型/模式抬升高度时自动补足，防止底部行被挤出；问答阶段也用大下限给提问区留足空间 */
  const minCardH = showRefArea || qaRound ? MIN_CARD_H_REF : MIN_CARD_H
  useEffect(() => {
    setCardH((h) => (h < minCardH ? minCardH : h))
  }, [minCardH])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      {/* ===== 面板头 ===== */}
      <div className="agp-head">
        <div className="agp-avatar agp-avatar-lg">
          <ParticlesOrb state={orbState} />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="agp-title">
            创作 Agent
            <span
              className={`agp-mode-switch${smartOpt ? ' on' : ''}`}
              role="switch"
              aria-checked={smartOpt}
              aria-label="Agent 模式"
              tabIndex={0}
              title={smartOpt ? 'Agent 模式已开启：发送后先通过问答细化提示词' : 'Agent 模式已关闭：发送后直接生成'}
              onClick={toggleAgentMode}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  toggleAgentMode()
                }
              }}
            >
              <motion.span
                className="agp-mode-thumb"
                animate={{ x: smartOpt ? 13 : 0 }}
                transition={springStiff}
              />
            </span>
          </div>
          <div className="agp-sub">
            已接入分镜剧情 / 设定 / 素材上下文{shotTitle ? ` · ${shotTitle}` : ''}
          </div>
        </div>
        {/* 积分余额：与账户中心同源，生成结束后自动刷新 */}
        {typeof creditBalance === 'number' && (
          <span className="agp-credit" title={`当前积分余额 ${creditBalance.toLocaleString()}`}>
            <span className="agp-credit-ico">
              <svg width="13" height="13" fill="currentColor" viewBox="0 0 256 256" aria-hidden="true">
                <path d="M219.71,117.38a12,12,0,0,0-7.25-8.52L161.28,88.39l10.59-70.61a12,12,0,0,0-20.64-10l-112,120a12,12,0,0,0,4.31,19.33l51.18,20.47L84.13,238.22a12,12,0,0,0,20.64,10l112-120A12,12,0,0,0,219.71,117.38ZM113.6,203.55l6.27-41.77a12,12,0,0,0-7.41-12.92L68.74,131.37,142.4,52.45l-6.27,41.77a12,12,0,0,0,7.41,12.92l43.72,17.49Z" />
              </svg>
            </span>
            <b>{creditBalance.toLocaleString()}</b>
          </span>
        )}
      </div>

      {/* ===== 聊天区 ===== */}
      <div
        ref={chatScrollRef}
        className={`agp-chat fancy-scroll${chatScrolling ? ' scrolling' : ''}`}
        onScroll={handleChatScroll}
      >
        {messages.length === 0 && (
          <motion.div
            className="agp-row-agent"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={springGentle}
          >
            <div className="agp-avatar">
              <AgentOrb />
            </div>
            <div className="agp-empty-card">
              <div className="agp-empty-title">
                <Sparkles size={12} />
                从一句想法开始
              </div>
              <div className="agp-empty-body">
                开启标题旁的 Agent 模式开关后发送，我会先用几个问题帮你补全想法，再给出优化版提示词，确认后自动生成；关闭则直接按当前提示词生成，结果自动存入素材区。
              </div>
            </div>
          </motion.div>
        )}
        {messages.map((m) => {
          if (m.role === 'user') {
            return (
              <motion.div
                key={m.id}
                className="agp-row-user"
                initial={{ opacity: 0, y: 8, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={springGentle}
              >
                {m.kind === 'qa-answer' ? (
                  <div className="agp-bubble-user" style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                    {(m.answers || []).map((a, i) => (
                      <div key={i} className="agp-ans-row">
                        <span className="agp-ans-num">Q{i + 1}</span>
                        <span className="agp-ans-val">{a.answer}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="agp-bubble-user">{m.content}</div>
                )}
                {!!m.attachmentNames?.length && (
                  <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', justifyContent: 'flex-end', maxWidth: '80%' }}>
                    {m.attachmentNames.map((n, i) => (
                      <span key={i} className="agp-chip" title={n}>
                        {n}
                      </span>
                    ))}
                  </div>
                )}
              </motion.div>
            )
          }
          // agent 消息
          return (
            <motion.div
              key={m.id}
              className="agp-row-agent"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={springGentle}
            >
              <div className="agp-avatar">
                <AgentOrb />
              </div>
              <div className="agp-bubble-agent">
                {m.kind === 'qa-round' ? (
                  <>
                    <div className="agp-msg-label">我需要先确认几个细节：</div>
                    <div className="agp-qa-list">
                      {(m.questions || []).map((q, i) => (
                        <div key={i} className="agp-qa-item">
                          <span className="agp-qa-num">Q{i + 1}</span>
                          <span>
                            {q.question}
                            {!!q.options?.length && <span className="agp-qa-hint">（{q.options.join(' / ')}）</span>}
                          </span>
                        </div>
                      ))}
                    </div>
                  </>
                ) : m.kind === 'optimize' && m.content ? (
                  <>
                    <div className="agp-msg-label" style={{ marginBottom: 6 }}>优化版提示词</div>
                    <div className="agp-opt-block">{m.content}</div>
                    {m.confirmed ? (
                      <div className="agp-ok-row" style={{ marginTop: 8 }}>
                        <Check size={11} />
                        已确认并开始生成
                      </div>
                    ) : m.id === lastOptimizeId ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8 }}>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button
                            onClick={() => confirmOptimize(m)}
                            className="btn btn-primary agp-btn-sm"
                          >
                            <Play size={10} />
                            确认并生成
                          </button>
                          <button
                            onClick={() => {
                              setAdjustMsgId(adjustMsgId === m.id ? null : m.id)
                              setAdjustText('')
                            }}
                            className="btn agp-btn-xs"
                          >
                            继续调整
                          </button>
                        </div>
                        {adjustMsgId === m.id && (
                          <div style={{ display: 'flex', gap: 6 }}>
                            <input
                              value={adjustText}
                              onChange={(e) => setAdjustText(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' && !e.nativeEvent.isComposing) void submitAdjust()
                              }}
                              className="agp-input"
                              placeholder="想调整什么？例如：风格更写实一点"
                              autoFocus
                              style={{ flex: 1, minWidth: 0 }}
                            />
                            <button
                              onClick={() => void submitAdjust()}
                              disabled={adjustBusy || !adjustText.trim()}
                              className="btn btn-primary"
                              style={{ fontSize: 10.5, padding: '4px 10px', display: 'inline-flex', alignItems: 'center', gap: 4, flexShrink: 0 }}
                            >
                              {adjustBusy ? <Spinner size="sm" /> : <Send size={10} />}
                              发送
                            </button>
                          </div>
                        )}
                      </div>
                    ) : null}
                  </>
                ) : m.kind === 'gen-result' ? (
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.div
                      key={m.status}
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={springSmooth}
                      style={{ display: 'contents' }}
                    >
                      {m.status === 'generating' && (
                        <div className="agp-gen-wait">
                          <div className="agp-wait-row">
                            <div className="agp-dots">
                              <i />
                              <i />
                              <i />
                            </div>
                            正在生成，请稍候…
                          </div>
                          <div className="agp-skel-thumbs">
                            {Array.from({ length: Math.min(3, Math.max(1, count)) }).map((_, i) => (
                              <div key={i} className="agp-skel-thumb" style={{ animationDelay: `${i * 0.18}s` }} />
                            ))}
                          </div>
                        </div>
                      )}
                      {m.status === 'done' && (
                        <>
                          <div className="agp-ok-row">
                            <motion.span
                              initial={{ scale: 0 }}
                              animate={{ scale: 1 }}
                              transition={{ ...springBouncy, delay: 0.05 }}
                              style={{ display: 'inline-flex' }}
                            >
                              <Check size={11} />
                            </motion.span>
                            生成完成 · 已自动存入素材区
                          </div>
                          {!!m.outputIds?.length && (
                            <div style={{ display: 'flex', gap: 6, marginTop: 7, flexWrap: 'wrap' }}>
                              {m.outputIds.map((id, i) => {
                                const o = outputsById.get(id)
                                if (!o) return null
                                return <ResultThumb key={id} output={o} index={i} onClick={() => onPreviewOutput(id)} />
                              })}
                            </div>
                          )}
                        </>
                      )}
                      {m.status === 'failed' && (
                        <div className="agp-fail-row">
                          <AlertCircle size={11} />
                          生成失败，请重试
                        </div>
                      )}
                    </motion.div>
                  </AnimatePresence>
                ) : m.kind === 'error' ? (
                  <div className="agp-err-row">
                    <AlertCircle size={11} />
                    {m.content}
                  </div>
                ) : (
                  <span style={{ whiteSpace: 'pre-wrap' }}>{m.content}</span>
                )}
              </div>
            </motion.div>
          )
        })}
      </div>

      {/* ===== 生成大卡片 ===== */}
      <div style={{ padding: '8px 16px 16px', flexShrink: 0 }}>
        <div className="agp-gen-card" style={{ height: cardH }}>
          {/* 上边缘拖拽条 */}
          <div
            className="agp-drag-handle"
            onPointerDown={onHandlePointerDown}
            onPointerMove={onHandlePointerMove}
            onPointerUp={onHandlePointerUp}
            onPointerCancel={onHandlePointerUp}
            title="拖拽调节高度"
          />

          <div
            className="fancy-scroll"
            style={{
              flex: 1,
              minHeight: 0,
              overflowY: 'auto',
              padding: '16px 12px 10px',
              display: 'flex',
              flexDirection: 'column',
              gap: 9,
            }}
          >
            {/* 行2：提示词 / 智能优化问答卡片 / Agent 分析中 */}
            <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 88 }}>
              {qaRound ? (
                  <QACard
                    round={qaRound}
                    busy={smartBusy}
                    onSelect={handleQAAnswer}
                    onOther={handleQAAnswer}
                    onPrev={() => setQaRound((r) => (r ? { ...r, idx: Math.max(0, r.idx - 1) } : r))}
                    onJump={(qi) => setQaRound((r) => (r ? { ...r, idx: qi } : r))}
                    onSubmit={() => void submitQA()}
                    onExit={() => setQaRound(null)}
                  />
                ) : smartBusy ? (
                  <div className="agp-analyzing">
                    <div className="agp-analyzing-hd">
                      <span className="agp-analyzing-ic">
                        <Sparkles size={12} />
                      </span>
                      Agent 正在分析你的提示词
                      <span className="agp-dots">
                        <i />
                        <i />
                        <i />
                      </span>
                    </div>
                    <div className="agp-skel-col">
                      <div className="agp-skel" style={{ width: '86%' }} />
                      <div className="agp-skel" style={{ width: '64%', animationDelay: '0.15s' }} />
                      <div className="agp-skel" style={{ width: '42%', animationDelay: '0.3s' }} />
                    </div>
                  </div>
                ) : (
                  <>
                    <SkillMountTabs
                      skills={visibleSkills}
                      selectedIds={selectedSkillIds}
                      onToggle={toggleSkill}
                      onClear={() => setSelectedSkillIds(new Set())}
                    />
                    <div style={{ position: 'relative', flex: 1, minHeight: 88 }}>
                      <textarea
                        className={`textarea fancy-scroll${taScrolling ? ' scrolling' : ''}`}
                        placeholder={promptPlaceholder}
                        value={prompt}
                        onChange={(e) => onPromptChange(e.target.value)}
                        onScroll={handleTaScroll}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                            e.preventDefault()
                            if (!sendDisabled) handleSend()
                          }
                        }}
                        onDragOver={(e) => {
                          e.preventDefault()
                          e.dataTransfer.dropEffect = 'copy'
                        }}
                        onDrop={(e) => {
                          e.preventDefault()
                          const name = e.dataTransfer.getData('text/plain')
                          if (!name) return
                          const ta = e.currentTarget
                          const start = ta.selectionStart
                          const end = ta.selectionEnd
                          const newVal = ta.value.substring(0, start) + name + ta.value.substring(end)
                          onPromptChange(newVal)
                          requestAnimationFrame(() => {
                            ta.selectionStart = ta.selectionEnd = start + name.length
                            ta.focus()
                          })
                        }}
                        style={{ height: '100%', minHeight: 88, resize: 'none', paddingBottom: showRefArea && hasRefThumbs ? 42 : undefined }}
                      />
                      {showRefArea && hasRefThumbs && (
                        <MaterialDock
                          inpaint={inpaint}
                          slotMode={slotMode}
                          refAssets={refAssets}
                          onOpenPicker={onOpenPicker}
                          onRemoveRef={onRemoveRef}
                          onDropOutput={onDropOutput}
                          onDropCanvasRef={onDropCanvasRef}
                          refLimit={refLimit}
                        />
                      )}
                      <button onClick={onExpandPrompt} title="放大编辑" className="agp-expand">
                        <Maximize2 size={11} />
                      </button>
                    </div>
                  </>
                )}
            </div>

            {/* 行3：素材入口（最左）+ 模型 / 参数右移紧贴发送；技能已移到输入框上方；问答阶段隐藏 */}
            {!qaRound && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              {showRefArea && <MaterialAddButton onClick={handleAddMaterial} />}
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginLeft: 'auto', flexShrink: 0 }}>
                <ModelSelectChip
                  mediaType={mediaType}
                  onMediaTypeChange={onMediaTypeChange}
                  model={model}
                  onModelChange={onModelChange}
                  lockedModel={lockedModel}
                />
                <div className="agp-sep" />
                <ParamsChip
                  mediaType={mediaType}
                  modeChips={modeChips}
                  activeChip={activeChip}
                  onChipChange={onChipChange}
                  aspectRatio={aspectRatio}
                  onAspectRatioChange={onAspectRatioChange}
                  resolution={resolution}
                  onResolutionChange={(v) => {
                    resolutionTouchedRef.current = true
                    onResolutionChange(v)
                  }}
                  resolutionOptions={resolutionOptions}
                  duration={duration}
                  onDurationChange={(v) => {
                    durationTouchedRef.current = true
                    onDurationChange(v)
                  }}
                  seed={seed}
                  onSeedChange={onSeedChange}
                  threedParams={threedParams}
                />
                {mediaType !== 'threed' && (
                  <>
                    <div className="agp-sep" />
                    <CountChip count={count} onChange={onCountChange} unit={mediaType === 'video' ? '条' : '张'} />
                  </>
                )}
                {/* 发送按钮：预估积分与发送合并为一个胶囊 */}
                <MagneticButton
                  className="btn btn-primary"
                  onClick={handleSend}
                  disabled={sendDisabled}
                  strength={4}
                  title={`预计消耗 ${tokenEstimate} 积分 · ${
                    smartOpt
                      ? '发送给 Agent（问答细化后生成）'
                      : mediaType === 'image' && activeChip === 'inpaint'
                        ? '发送（局部重绘）'
                        : '发送并生成'
                  }`}
                  style={{ height: 34, borderRadius: 10, padding: '0 9px', gap: 6, flexShrink: 0, display: 'inline-flex', alignItems: 'center' }}
                >
                  {generating || smartBusy ? (
                    <Spinner size="sm" />
                  ) : (
                    <>
                      <Zap size={11} style={{ opacity: 0.9 }} />
                      <span style={{ fontSize: 12, fontWeight: 700, fontVariantNumeric: 'tabular-nums', letterSpacing: '0.2px' }}>
                        {tokenEstimate}
                      </span>
                      <span style={{ width: 1, height: 14, background: 'rgba(255,255,255,0.34)' }} />
                      <Send size={13} />
                    </>
                  )}
                </MagneticButton>
              </div>
            </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
