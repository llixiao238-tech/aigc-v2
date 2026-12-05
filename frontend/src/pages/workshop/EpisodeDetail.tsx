import { useEffect, useMemo, useRef, useState, useCallback } from 'react'
import { createPortal } from 'react-dom'
import { useParams, useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery, useQueries, useMutation, useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion, LayoutGroup, MotionConfig, useScroll, useSpring, useTransform } from 'motion/react'
import { StaggerContainer, StaggerItem, Spinner, MagneticButton, useScrollFade } from '../../components/motion'
import { springSnappy, springSmooth, springGentle, easeOut, duration as durations } from '../../components/motion/config'
import {
  ArrowLeft,
  Copy,
  MoreVertical,
  Upload,
  ImageIcon,
  Video,
  Sparkles,
  X,
  Check,
  Plus,
  ChevronUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  AlertCircle,
  Download,
  Trash2,
  Bookmark,
  Play,
  CheckSquare,
  Box,
  Loader2,
  PencilLine,
  Minus,
  Info,
  List,
  LayoutGrid,
  Crosshair,
} from '../../icons'
import { IconContext } from '@phosphor-icons/react'
import { api, uploadFile } from '../../api/client'
import AgentPanel, { type AgentChatResult, type AgentRefAsset } from './AgentPanel'
import EpisodeStoryboardView from './EpisodeStoryboardView'
import EpisodeTimeline from './EpisodeTimeline'
import { Maximize2, Scissors, Table2 } from 'lucide-react'
import ProfessionalDrawer from './ProfessionalDrawer'
import CanvasWorkspace, { type CanvasWorkspaceApi } from '../../components/canvas/CanvasWorkspace'
import { feedback } from '../../components/ui/feedback'
import { CanvasContentPicker, type PickedItem } from '../../components/canvas/CanvasContentPicker'
import type { CanvasNodeData } from '../../components/canvas/canvasTypes'
import CanvasLightbox, { type LightboxTarget } from '../../components/canvas/CanvasLightbox'
import GenerationDetailCard from '../../components/canvas/GenerationDetailCard'
import { useCanvasStore } from '../../components/canvas/canvasStore'

/* ============================ Types ============================ */

type ShotStatus = 'DRAFT' | 'READY' | 'GENERATING' | 'COMPLETED'
type EpisodeStatus = 'PLANNING' | 'IN_PROGRESS' | 'COMPLETED'
type OutputType = 'FRAME' | 'VIDEO'
type ProjectAspectRatio = 'RATIO_16_9' | 'RATIO_9_16'
type GenMediaType = 'image' | 'video' | 'threed'
type GenMode = 'reference' | 'first-frame' | 'first-last-frame' | 'ai-edit'
type TabKey = 'all' | 'image' | 'video'

interface Shot {
  id: number
  episodeId: number
  sortOrder: number
  title?: string
  description?: string
  prompt?: string
  framePrompt?: string
  status: ShotStatus
  finalOutputId?: number
  createdAt?: string
  updatedAt?: string
  /* ---- 专业镜头语言字段（null = 未补齐） ---- */
  shotSize?: string | null
  cameraAngle?: string | null
  cameraMove?: string | null
  composition?: string | null
  lighting?: string | null
  colorTone?: string | null
  action?: string | null
  dialogue?: string | null
  narration?: string | null
  soundEffect?: string | null
  bgm?: string | null
  durationSec?: number | null
  emotion?: string | null
  transition?: string | null
  settingIds?: string | null
  autoFilled?: number | null
}

interface Episode {
  id: number
  projectId: number
  name: string
  scriptId?: number
  status: EpisodeStatus
  sortOrder: number
  episodeNo?: number
}

interface Output {
  id: number
  shotId: number
  type: OutputType
  fileRef: string
  name?: string | null
  status: string
  jobId?: number
  createdAt?: string
}

/** 项目素材条目（GET /projects/{pid}/assets，Asset scope=PROJECT/LIBRARY） */
interface ProjectAssetItem {
  id: number
  name: string
  fileRef?: string
  contentType?: string
  category?: string
  /** 归属：PROJECT = 项目素材，LIBRARY = 用户素材库 */
  scope?: string
  /** 标签（JSON 数组字符串） */
  tags?: string
  createdAt?: string
}

/** 隐性素材库条目（GET /projects/{pid}/canvas-contents） */
interface CanvasContentItem {
  nodeId?: string
  nodeTitle?: string
  type: 'image' | 'video' | 'text'
  fileRef?: string
  excerpt?: string
  canvasTitle?: string
}

interface Project {
  id: string | number
  name?: string
  aspectRatio?: ProjectAspectRatio
  showType?: 'ANIMATION' | 'LIVE_ACTION'
}

/* ============================ Constants ============================ */

const SHOT_STATUS_META: Record<
  ShotStatus,
  { label: string; tagClass: string; pulse: boolean; check: boolean; glow: string }
> = {
  DRAFT: { label: '草稿', tagClass: 'tag tag-info', pulse: false, check: false, glow: 'rgba(120, 130, 160, 0.10)' },
  READY: { label: '待生成', tagClass: 'tag tag-neutral', pulse: false, check: false, glow: 'rgba(56, 189, 248, 0.12)' },
  GENERATING: {
    label: '生成中',
    tagClass: 'tag tag-info pulse',
    pulse: true,
    check: false,
    glow: 'rgba(245, 158, 11, 0.14)',
  },
  COMPLETED: {
    label: '定稿',
    tagClass: 'tag tag-success',
    pulse: false,
    check: true,
    glow: 'rgba(139, 92, 246, 0.14)',
  },
}

const EPISODE_STATUS_META: Record<EpisodeStatus, { label: string; tagClass: string }> = {
  PLANNING: { label: '未开始', tagClass: 'tag tag-neutral' },
  IN_PROGRESS: { label: '制作中', tagClass: 'tag tag-info' },
  COMPLETED: { label: '已完成', tagClass: 'tag tag-success' },
}

// 模型清单由「账户中心 → 模型接入」动态提供（平台预置 + 用户自定义），
// Agent 侧通过 GET /api/models 拉取并按生成类型过滤；模型值统一为真实 model ID。

const IMAGE_MODES = [
  { value: 'generate', label: '图片生成' },
  { value: 'inpaint', label: '局部重绘' },
]

/** 各类型默认模型（真实 model ID，与平台目录一致） */
const DEFAULT_IMAGE_MODEL = 'doubao-seedream-5-0-260128'
const DEFAULT_VIDEO_MODEL = 'MiniMax-H3'
const DEFAULT_THREED_MODEL = 'hy-3d-3.0'
/** 局部重绘锁定模型（平台仅 Seedream 5.0 Pro 支持 bbox 区域重绘） */
const INPAINT_MODEL = 'doubao-seedream-5-0-pro-260628'
/** 优云 Qwen-Image：画质只有 1K/2K 两档，参考图最多 10 张 */
const QWEN_IMAGE_MODEL = 'qwen-image'
const QWEN_RESOLUTIONS = ['1K', '2K']

const THREED_GEN_TYPES = [
  { value: 'Normal', label: '带纹理模型' },
  { value: 'Geometry', label: '白模（无纹理）' },
]

const THREED_POLYGON_TYPES = [
  { value: 'triangle', label: '三角面' },
  { value: 'quadrilateral', label: '四边面混合' },
]
const THREED_RESULT_FORMATS = [
  { value: 'glb', label: 'GLB（默认）' },
  { value: 'FBX', label: 'FBX' },
  { value: 'STL', label: 'STL' },
  { value: 'USDZ', label: 'USDZ' },
]

const RESOLUTION_OPTIONS = ['720P', '1080P', '4K']
// 视频模型分辨率选项（按后端模型分组）：
//  - std/h3（Seedance 2.0 标准、MiniMax H3）→ 480P/720P/1080P
//  - fast/mini（Seedance 2.0 快速、Mini）→ 480P/720P
const VIDEO_RESOLUTION_STD = ['480P', '720P', '1080P']
const VIDEO_RESOLUTION_FAST_MIN = ['480P', '720P']
const COUNT_OPTIONS = [1, 2, 3]

/** 右侧 Agent 生成面板宽度（aside 与边缘收起手柄共用，改宽度时同步生效） */
const AGENT_PANEL_W = 560

/** 各生成模式的最大参考图数量 */
const MODE_MAX_IMAGES: Record<string, number> = {
  IMAGE_GENERATE: 14,
  VIDEO_FIRST_FRAME: 1,
  VIDEO_FIRST_LAST_FRAME: 2,
  VIDEO_REFERENCE: 9,
  THREED_IMAGE: 1,
}

/** 根据前端状态计算后端 mediaType key */
function getMediaTypeKey(mediaType: string, imageMode: string, activeMode: string): string | null {
  if (mediaType === 'image' && imageMode === 'generate') return 'IMAGE_GENERATE'
  if (mediaType === 'video' && activeMode === 'first-frame') return 'VIDEO_FIRST_FRAME'
  if (mediaType === 'video' && activeMode === 'first-last-frame') return 'VIDEO_FIRST_LAST_FRAME'
  if (mediaType === 'video' && activeMode === 'reference') return 'VIDEO_REFERENCE'
  if (mediaType === 'threed') return 'THREED_IMAGE'
  return null
}

/* ============================ Helpers ============================ */

function assetUrl(fileRef?: string): string | undefined {
  if (!fileRef) return undefined
  if (/^https?:\/\//.test(fileRef)) return fileRef
  if (/^mock:\/\//.test(fileRef)) return fileRef
  return '/api/files/' + fileRef
}

/** 素材/产出的媒体类型：仅图片、视频可作参考素材 */
function mediaKindOf(fileRef?: string, contentType?: string): 'image' | 'video' | null {
  if (contentType?.startsWith('image/')) return 'image'
  if (contentType?.startsWith('video/')) return 'video'
  if (/\.(png|jpe?g|webp|gif)$/i.test(fileRef || '')) return 'image'
  if (/\.(mp4|webm|mov|mkv)$/i.test(fileRef || '')) return 'video'
  return null
}

/** 素材来源层级文案 */
const ASSET_SCOPE_LABEL: Record<string, string> = { LIBRARY: '用户素材库', PROJECT: '项目素材' }
/** 素材类别文案 */
const ASSET_CATEGORY_LABEL: Record<string, string> = {
  ROLE: '角色',
  SCENE: '场景',
  PROP: '道具',
  OTHER: '其他',
  WORK: '作品',
  THREE_D_MODEL: '3D模型',
  AUDIO: '音频',
  VIDEO: '视频',
  SUBTITLE: '字幕',
}

/** 素材来源描述（层级 · 类别） */
function assetSourceText(asset: ProjectAssetItem): string {
  const scope = ASSET_SCOPE_LABEL[asset.scope || ''] || '项目素材'
  const category = ASSET_CATEGORY_LABEL[asset.category || ''] || (mediaKindOf(asset.fileRef, asset.contentType) === 'video' ? '视频' : '图片')
  return `${scope} · ${category}`
}

/** 主体分类文案（角色 / 场景 / 道具） */
const SUBJECT_CAT_OPTIONS = [
  { value: 'ROLE', label: '角色' },
  { value: 'SCENE', label: '场景' },
  { value: 'PROP', label: '道具' },
] as const
const SUBJECT_CAT_LABEL: Record<'ROLE' | 'SCENE' | 'PROP', string> = { ROLE: '角色', SCENE: '场景', PROP: '道具' }

/** 解析素材标签 JSON */
function assetTagList(tags?: string): string[] {
  if (!tags) return []
  try {
    const parsed = JSON.parse(tags)
    return Array.isArray(parsed) ? parsed.map((tag) => String(tag)) : []
  } catch {
    return []
  }
}

/** 素材预览类型：图片 / 视频 / 音频 */
function assetPreviewKind(asset: ProjectAssetItem): 'image' | 'video' | 'audio' {
  const kind = mediaKindOf(asset.fileRef, asset.contentType)
  if (kind) return kind
  return 'audio'
}

/** 导入参考素材弹窗的三维筛选行（层级 / 形式 / 类型） */
function RefFilterRow({
  label,
  options,
  value,
  onChange,
  divider,
}: {
  label: string
  options: { value: string; label: string; disabled?: boolean; title?: string }[]
  value: string
  onChange: (value: string) => void
  /** 与前一筛选组之间显示分隔线 */
  divider?: boolean
}) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        flexShrink: 0,
        ...(divider ? { borderLeft: '1px solid var(--border-subtle)', paddingLeft: 14 } : null),
      }}
    >
      <span style={{ fontSize: 11, color: 'var(--text-muted)', letterSpacing: 0.4 }}>{label}</span>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 2,
          padding: 2,
          borderRadius: 9,
          background: 'var(--bg-hover)',
        }}
      >
        {options.map((option) => {
          const active = value === option.value
          return (
            <button
              key={option.value}
              type="button"
              disabled={option.disabled}
              title={option.title}
              onClick={() => onChange(option.value)}
              style={{
                padding: '3px 10px',
                borderRadius: 7,
                border: 'none',
                background: active ? 'var(--bg-card)' : 'transparent',
                color: active ? 'var(--accent)' : 'var(--text-secondary)',
                cursor: option.disabled ? 'not-allowed' : 'pointer',
                fontSize: 11.5,
                fontWeight: active ? 600 : 500,
                opacity: option.disabled ? 0.4 : 1,
                boxShadow: active ? 'var(--shadow-card, 0 1px 2px rgba(0,0,0,0.12))' : 'none',
                transition: 'background 0.15s ease, color 0.15s ease',
                whiteSpace: 'nowrap',
              }}
            >
              {option.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** 画幅偏好：按项目记住用户上次选的画幅，避免每次生成都要重新点一次比例 */
const ASPECT_RATIO_STORAGE_KEY = 'aigc.workshop.aspectRatio'

function aspectRatioStorageKey(scope?: string): string {
  return scope ? `${ASPECT_RATIO_STORAGE_KEY}.${scope}` : ASPECT_RATIO_STORAGE_KEY
}

function readStoredAspectRatio(scope?: string): string | null {
  try {
    const v = localStorage.getItem(aspectRatioStorageKey(scope))
    return v && v.trim() ? v : null
  } catch {
    return null
  }
}

function writeStoredAspectRatio(v: string, scope?: string) {
  try {
    localStorage.setItem(aspectRatioStorageKey(scope), v)
  } catch {
    /* 无痕模式 / 存储被禁用时忽略 */
  }
}

function ratioLabel(r?: ProjectAspectRatio): string {
  return r === 'RATIO_9_16' ? '9:16' : '16:9'
}

function ratioCss(r?: ProjectAspectRatio): string {
  return r === 'RATIO_9_16' ? '9 / 16' : '16 / 9'
}

/** 价目表（来自后端 /api/pricing/video-rates，与实扣同源） */
interface VideoRateCard {
  tiers: { tier: string; pointsPerSecond: number; tokensPerSecond: number }[]
  minSeconds: number
  maxSeconds: number
  defaultSeconds: number
  tokensPerProviderPoint: number
  imageTokens: number
  /** 按模型 + 档位给出的生图单价（目前只有优云 Qwen-Image 有；缺失的模型走 imageTokens） */
  imageRates?: {
    model: string
    tier: string
    providerPoints: number
    tokens: number
    perReferencePoints: number
    perReferenceTokens: number
  }[]
  /** 优云 Qwen-Image 参考图上限 */
  imageMaxReferences?: number
  /** 视频档位无法识别时的兜底积分（与后端 FALLBACK_VIDEO_TOKENS 同源） */
  fallbackVideoTokens?: number
  threedTokens: number
}

/** 分辨率归一：与后端 TokenPricing.normalizeTier 保持一致（720P 按 768P 计价）；无法识别返回 null */
function pricingTier(resolution: string): string | null {
  const r = (resolution || '').trim().toUpperCase()
  if (r === '480P' || r === '480') return '480P'
  if (r === '720P' || r === '768P' || r === '720' || r === '768' || r === '') return '768P'
  if (r === '1080P' || r === '1080') return '1080P'
  if (r === '2K' || r === '1440P') return '2K'
  if (r === '4K' || r === '2160P') return '4K'
  return null
}

/**
 * 预估消耗：视频按「档位每秒积分 × 秒数 × 条数 × 换算系数」计算，
 * 图像按「模型 + 档位 + 参考图张数」计算，均与后端实扣同一口径。
 * 价目表由后端下发，前端不再自带一套公式。
 */
function estimateToken(params: {
  resolution: string
  duration: number
  count: number
  mediaType: GenMediaType
  model: string
  references: number
}, card?: VideoRateCard | null): number {
  if (params.mediaType === 'image') {
    // 图像按张计费：后端 count 张会逐张调用模型、逐张扣费，预计消耗要乘上张数
    const copies = Math.max(1, params.count)
    const tier = params.resolution === '2K' || params.resolution === '4K' ? '2K' : '1K'
    const rate = card?.imageRates?.find((r) => r.model === params.model && r.tier === tier)
    if (rate) {
      const limit = card?.imageMaxReferences ?? 10
      const refs = Math.max(0, Math.min(limit, params.references))
      return (rate.tokens + rate.perReferenceTokens * refs) * copies
    }
    // 方舟 Seedream 按 token 计费拿不到可对推的单价，沿用固定值
    return (card?.imageTokens ?? 50) * copies
  }
  if (params.mediaType !== 'video') return card?.threedTokens ?? 200

  const tier = pricingTier(params.resolution)
  if (!tier) {
    // 档位无法识别：用后端下发的兜底价，避免前端按 768P 显示、后端按兜底价实扣
    return (card?.fallbackVideoTokens ?? 200) * Math.max(1, params.count)
  }
  const minSec = card?.minSeconds ?? 4
  const maxSec = card?.maxSeconds ?? 30
  const raw = params.duration > 0 ? params.duration : (card?.defaultSeconds ?? 5)
  const seconds = Math.max(minSec, Math.min(maxSec, raw))
  const rate = card?.tiers.find((t) => t.tier === tier)?.tokensPerSecond
  const perSecond = rate == null ? 50 : rate
  return perSecond * seconds * Math.max(1, params.count)
}

function isParseJsonError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err)
  return /JSON|Unexpected end/i.test(msg)
}

/** 从 description 兜底解析短标题：优先取【标签描述】后的第一句，否则取首行 12 字内 */
function extractTitle(description?: string, fallbackTitle?: string): string {
  if (fallbackTitle && fallbackTitle.trim()) return fallbackTitle.trim()
  if (!description) return '未命名分镜'
  const t = description.trim()
  // 1) 【标签描述】xxx 站位：... -> 取 xxx
  const m = t.match(/【标签描述】\s*([^\n\r【]+)/)
  if (m && m[1].trim()) {
    const s = m[1].trim().replace(/[，。,.；;]$/, '')
    return s.length > 16 ? s.slice(0, 16) + '…' : s
  }
  // 2) 首行 / 首句
  const firstLine = t.split(/[\n\r]/)[0].trim()
  const firstSentence = firstLine.split(/[。！？\n\r]/)[0].trim()
  const candidate = firstSentence || firstLine || '未命名分镜'
  return candidate.length > 16 ? candidate.slice(0, 16) + '…' : candidate
}

/** 相对时间格式化 */
function formatRelativeTime(s?: string): string {
  if (!s) return ''
  const d = new Date(s)
  if (isNaN(d.getTime())) return ''
  const diff = Date.now() - d.getTime()
  const min = Math.floor(diff / 60000)
  if (min < 1) return '刚刚'
  if (min < 60) return `${min} 分钟前`
  const hr = Math.floor(min / 60)
  if (hr < 24) return `${hr} 小时前`
  const day = Math.floor(hr / 24)
  if (day < 30) return `${day} 天前`
  return `${Math.floor(day / 30)} 个月前`
}

/* ============================ Page ============================ */

export default function EpisodeDetail() {
  const { projectId, eid } = useParams<{ projectId: string; eid: string }>()
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  // ---- local UI state ----
  const [selectedShotId, setSelectedShotId] = useState<number | null>(null)
  const [activeTab, setActiveTab] = useState<TabKey>('all')
  const [activeMode, setActiveMode] = useState<GenMode>('reference')
  const [mediaType, setMediaType] = useState<GenMediaType>('video')
  const [description, setDescription] = useState('')
  const [prompt, setPrompt] = useState('')
  const [model, setModel] = useState<string>(DEFAULT_VIDEO_MODEL)
  /* 画幅：优先沿用本项目上次选择（localStorage），其次项目默认 */
  const aspectRatioScope = projectId ? `p${projectId}` : undefined
  const [aspectRatio, setAspectRatioState] = useState<string>(() => readStoredAspectRatio(aspectRatioScope) || '16:9')
  const setAspectRatio = (v: string) => {
    setAspectRatioState(v)
    writeStoredAspectRatio(v, aspectRatioScope)
  }
  const [resolution, setResolution] = useState<string>('720P')
  const [duration, setDuration] = useState<number>(5)
  const [count, setCount] = useState<number>(1)
  /* 生成数量：图片 / 视频支持一次出多条；3D 固定 1 个，切过去时归一避免多倍计费 */
  useEffect(() => {
    if (mediaType === 'threed') setCount(1)
  }, [mediaType])
  /* 随机种子：留空 = 每次生成随机（实际值记录在 lastGen，便于原参复现）；填写后同参可复现 */
  const [seed, setSeed] = useState<string>('')
  /* 成片输出清晰度（画幅沿用项目画面比例，默认 1080P） */
  const [composeResolution, setComposeResolution] = useState<'720P' | '1080P'>('1080P')
  const [threedGenType, setThreedGenType] = useState('Normal')
  const [threedEnablePBR, setThreedEnablePBR] = useState(false)
  const [threedInputMode, setThreedInputMode] = useState<'image' | 'text'>('image')
  const [threedAdvancedOpen, setThreedAdvancedOpen] = useState(false)
  const [threedFaceCount, setThreedFaceCount] = useState(500000)
  const [threedPolygonType, setThreedPolygonType] = useState('triangle')
  const [threedResultFormat, setThreedResultFormat] = useState('glb')
  // 局部重绘相关状态
  const [imageMode, setImageMode] = useState<'generate' | 'inpaint'>('generate')
  const [editOutputId, setEditOutputId] = useState<number | null>(null)
  const [editOutputOverride, setEditOutputOverride] = useState<{ fileRef: string; name: string } | null>(null)
  const [editBox, setEditBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null)
  const [editCoords, setEditCoords] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null)
  const [showCropModal, setShowCropModal] = useState(false)
  const editImgWrapRef = useRef<HTMLDivElement>(null)
  const cropImgWrapRef = useRef<HTMLDivElement>(null)
  const [isDrawingBox, setIsDrawingBox] = useState(false)
  const [drawStart, setDrawStart] = useState<{ x: number; y: number } | null>(null)
  const [cropBox, setCropBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null)
  const [cropDrawing, setCropDrawing] = useState(false)
  const [cropStart, setCropStart] = useState<{ x: number; y: number } | null>(null)
  const [threedPrompt, setThreedPrompt] = useState('')
  const [threedDone, setThreedDone] = useState(false)
  const [threedModalStep, setThreedModalStep] = useState<'closed' | 'generating' | 'preview'>('closed')
  const [threedResult, setThreedResult] = useState<{ assetId: number; name: string; thumbnailRef: string | null; fileRef: string } | null>(null)
  const [threedProgress, setThreedProgress] = useState(0)
  const [menuOpenId, setMenuOpenId] = useState<number | null>(null)
  const [episodeDropdownOpen, setEpisodeDropdownOpen] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [genJobId, setGenJobId] = useState<number | null>(null)
  const [genSlotCount, setGenSlotCount] = useState(0)
  const [slotPickerIndex, setSlotPickerIndex] = useState<number | null>(null)
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' | 'info' } | null>(null)
  const [uploading, setUploading] = useState(false)
  const [showAssetModal, setShowAssetModal] = useState(false)
  /* 分镜详情「素材区」：从素材库绑定素材到本镜 */
  const [bindPickerOpen, setBindPickerOpen] = useState(false)
  /* 分镜详情「素材区」：素材预览 */
  const [previewMaterial, setPreviewMaterial] = useState<ProjectAssetItem | null>(null)
  /* 导入参考素材：一级来源（主体 / 分集素材 / 本地文件）+ 二级筛选 */
  const [modalSource, setModalSource] = useState<'subject' | 'shot' | 'local'>('subject')
  const [modalSubjectScope, setModalSubjectScope] = useState<'user' | 'project'>('project')
  const [modalSubjectCat, setModalSubjectCat] = useState<'ROLE' | 'SCENE' | 'PROP'>('ROLE')
  const [modalKind, setModalKind] = useState<'asset' | 'output'>('asset')
  const [modalForm, setModalForm] = useState<'image' | 'video'>('image')
  const [modalDragging, setModalDragging] = useState(false)
  const [modalEditMode, setModalEditMode] = useState(false)  // 局部重绘选底图模式
  const [modalSelectedIds, setModalSelectedIds] = useState<string[]>([])
  const [modalUploading, setModalUploading] = useState(false)
  const lastSyncedRef = useRef<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const modalFileInputRef = useRef<HTMLInputElement | null>(null)
  const centerScrollRef = useRef<HTMLDivElement | null>(null)
  const { scrollYProgress } = useScroll({ container: centerScrollRef })
  const smoothProgress = useSpring(scrollYProgress, { stiffness: 100, damping: 30, restDelta: 0.001 })
  const progressWidth = useTransform(smoothProgress, [0, 1], ['0%', '100%'])
  const leftScrollRef = useRef<HTMLDivElement | null>(null)
  const centerMask = useScrollFade(centerScrollRef)
  const leftMask = useScrollFade(leftScrollRef)
  const [editingDesc, setEditingDesc] = useState(false)
  const [showPromptExpand, setShowPromptExpand] = useState(false)
  const [episodeTimelineOpen, setEpisodeTimelineOpen] = useState(false)
  const [batchMode, setBatchMode] = useState(false)
  const [selectedBatchIds, setSelectedBatchIds] = useState<number[]>([])
  /* 批量生成：串行队列进度 + 失败分镜原位重试 */
  const [batchGenRunning, setBatchGenRunning] = useState(false)
  const [batchGenProgress, setBatchGenProgress] = useState({ done: 0, total: 0 })
  const [failedGenShots, setFailedGenShots] = useState<Record<number, 'image' | 'video'>>({})
  const [retryingShotId, setRetryingShotId] = useState<number | null>(null)
  const [descOpen, setDescOpen] = useState(true)
  // 面板整体收起/展开
  const [shotListCollapsed, setShotListCollapsed] = useState(false)
  const [genPanelCollapsed, setGenPanelCollapsed] = useState(false)
  // 列表 / 画布 视图切换
  // 单集默认进入「分镜列表」；画布降级为视图（?view=canvas），URL 为单一事实来源，便于分享/刷新
  const [searchParams, setSearchParams] = useSearchParams()
  const viewMode: 'list' | 'canvas' = searchParams.get('view') === 'canvas' ? 'canvas' : 'list'
  const setViewMode = useCallback(
    (mode: 'list' | 'canvas') => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          if (mode === 'canvas') next.set('view', 'canvas')
          else next.delete('view')
          return next
        },
        { replace: true },
      )
    },
    [setSearchParams],
  )
  // 列表视图的「镜头编排」阅读模式：左剧本正文、右镜头列表，隐藏左分镜列表与 Agent
  const [storyboardOpen, setStoryboardOpen] = useState(false)
  const [professionalOpen, setProfessionalOpen] = useState(false)
  // 画布模式：Agent 参考条状态（统一以 fileRef 直传，不入库素材）
  const [canvasExtraRefs, setCanvasExtraRefs] = useState<{ key: string; fileRef: string; name: string }[]>([])
  const canvasApiRef = useRef<CanvasWorkspaceApi>(null)
  // 画布模式：单选节点上下文（Phase 4：落点 = 当前选中节点）
  const [activeCanvasNode, setActiveCanvasNode] = useState<CanvasNodeData | null>(null)
  /* 分镜列表 → 画布定位 */
  // hover 触发的浮动按钮显隐
  const [hoverCollapseLeft, setHoverCollapseLeft] = useState(false)
  const [hoverCollapseRight, setHoverCollapseRight] = useState(false)
  const [hoverExpandLeft, setHoverExpandLeft] = useState(false)
  const [hoverExpandRight, setHoverExpandRight] = useState(false)
  /* 弹窗打开时重置筛选：默认主体（项目 · 角色） */
  useEffect(() => {
    if (showAssetModal) {
      setModalSource('subject')
      setModalSubjectScope(projectId ? 'project' : 'user')
      setModalSubjectCat('ROLE')
      setModalKind('asset')
      setModalForm('image')
      setModalEditMode(false)
      setModalDragging(false)
    }
  }, [showAssetModal, projectId])

  // 分镜计划弹窗状态
  const [showSplitModal, setShowSplitModal] = useState(false)
  const [splitPlanLoading, setSplitPlanLoading] = useState(false)
  const [splitPlanConfirming, setSplitPlanConfirming] = useState(false)
  const [splitPlan, setSplitPlan] = useState<{ title: string; summary: string }[]>([])

  // auto-dismiss toast
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 2600)
    return () => clearTimeout(t)
  }, [toast])

  // ---- queries ----
  const { data: project } = useQuery({
    queryKey: ['project', projectId],
    queryFn: () => api<Project>('/api/workshop/projects/' + projectId),
    enabled: !!projectId,
  })

  const { data: episodes } = useQuery({
    queryKey: ['project-episodes', projectId],
    queryFn: () => api<Episode[]>('/api/workshop/projects/' + projectId + '/episodes'),
    enabled: !!projectId,
  })

  const { data: shotsRaw, isLoading: shotsLoading } = useQuery({
    queryKey: ['episode-shots', eid],
    queryFn: () =>
      api<Shot[] | { items?: Shot[]; data?: Shot[] }>(
        '/api/workshop/episodes/' + eid + '/shots',
      ),
    enabled: !!eid,
    // 持续轮询，确保拆分完成后自动刷新分镜列表
    refetchInterval: 3000,
  })

  const shots: Shot[] = useMemo(() => {
    if (!shotsRaw) return []
    if (Array.isArray(shotsRaw)) return shotsRaw
    return shotsRaw.items || shotsRaw.data || []
  }, [shotsRaw])

  /* 本项目隐性素材库（N18/N53：全部画布内容聚合，参考素材 project 来源） */
  const { data: canvasContentsRaw } = useQuery({
    queryKey: ['project-canvas-contents', projectId],
    queryFn: () =>
      api<CanvasContentItem[] | { items?: CanvasContentItem[]; data?: CanvasContentItem[] }>(
        '/api/workshop/projects/' + projectId + '/canvas-contents',
      ),
    enabled: !!projectId,
  })

  const canvasContents: CanvasContentItem[] = useMemo(() => {
    if (!canvasContentsRaw) return []
    if (Array.isArray(canvasContentsRaw)) return canvasContentsRaw
    return canvasContentsRaw.items || canvasContentsRaw.data || []
  }, [canvasContentsRaw])

  /* 列表视图「AI 拆分镜」的拆分源：画布即真相，从当前集画布读取文本节点 */
  const { data: canvasLayoutsRaw } = useQuery({
    queryKey: ['project-canvas-layouts', projectId],
    queryFn: () =>
      api<{ canvasKey: string; layoutJson?: string }[] | { items?: { canvasKey: string; layoutJson?: string }[] }>(
        '/api/workshop/canvas-layouts?projectId=' + projectId,
      ),
    enabled: !!projectId && viewMode !== 'canvas',
  })

  const canvasLayouts = useMemo(() => {
    if (!canvasLayoutsRaw) return []
    if (Array.isArray(canvasLayoutsRaw)) return canvasLayoutsRaw
    return canvasLayoutsRaw.items || []
  }, [canvasLayoutsRaw])

  /* 创作 Agent 素材导入：主体（用户 / 项目）/ 分集素材 / 本地文件 */
  const { data: libraryAssetsRaw } = useQuery({
    queryKey: ['asset-modal-library'],
    enabled: showAssetModal,
    staleTime: 30_000,
    queryFn: () => api<ProjectAssetItem[] | { items?: ProjectAssetItem[] }>('/api/library/assets'),
  })

  const { data: projectAssetsRaw } = useQuery({
    queryKey: ['asset-modal-project-assets', projectId],
    enabled: showAssetModal && !!projectId,
    staleTime: 30_000,
    queryFn: () => api<ProjectAssetItem[]>('/api/workshop/projects/' + projectId + '/assets'),
  })

  /* 项目主体（设定）：主图 / 三视图 / 参考图存在 Setting 上，需合并进项目素材列表 */
  const { data: projectSubjectsRaw } = useQuery({
    queryKey: ['project-subject-settings', projectId],
    enabled: showAssetModal && !!projectId,
    staleTime: 30_000,
    queryFn: () =>
      api<
        { id: number; name: string; category?: string; fileRef?: string | null; threeViewRefs?: string | null; refImageRefs?: string | null }[]
      >('/api/workshop/projects/' + projectId + '/settings'),
  })

  /* 分镜素材：当前分镜已绑定的素材（shot_asset_snapshot 投影），供详情页素材区与导入弹窗共用 */
  const { data: shotAssetsRaw } = useQuery({
    queryKey: ['shot-assets', selectedShotId],
    enabled: !!selectedShotId,
    staleTime: 30_000,
    queryFn: async () => {
      const groups = await api<Record<string, number[]>>(`/api/workshop/shots/${selectedShotId}/asset-ids`).catch(
        () => ({}) as Record<string, number[]>,
      )
      const assetIds = Array.from(new Set(Object.values(groups).flat()))
      if (!assetIds.length) return [] as ProjectAssetItem[]
      const assets = await Promise.all(assetIds.map((id) => api<ProjectAssetItem>(`/api/workshop/assets/${id}`).catch(() => null)))
      return assets.filter((asset): asset is ProjectAssetItem => Boolean(asset))
    },
  })

  const libraryRefItems = useMemo(() => {
    const list = Array.isArray(libraryAssetsRaw) ? libraryAssetsRaw : libraryAssetsRaw?.items || []
    return list
      .filter((a) => a.fileRef && mediaKindOf(a.fileRef, a.contentType))
      .map((a) => ({ key: 'lib-' + a.id, fileRef: a.fileRef!, name: a.name, kind: mediaKindOf(a.fileRef, a.contentType)!, category: a.category }))
  }, [libraryAssetsRaw])

  const projectAssetRefItems = useMemo(() => {
    const list = Array.isArray(projectAssetsRaw) ? projectAssetsRaw : []
    return list
      .filter((a) => a.fileRef && mediaKindOf(a.fileRef, a.contentType))
      .map((a) => ({ key: 'pa-' + a.id, fileRef: a.fileRef!, name: a.name, kind: mediaKindOf(a.fileRef, a.contentType)!, category: a.category }))
  }, [projectAssetsRaw])

  const shotAssetRefItems = useMemo(() => {
    const list = Array.isArray(shotAssetsRaw) ? shotAssetsRaw : []
    return list
      .filter((a) => a.fileRef && mediaKindOf(a.fileRef, a.contentType))
      .map((a) => ({ key: 'ea-' + a.id, fileRef: a.fileRef!, name: a.name, kind: mediaKindOf(a.fileRef, a.contentType)! }))
  }, [shotAssetsRaw])

  /** 项目主体图（主图 / 三视图 / 参考图），并入项目素材列表 */
  const projectSubjectRefItems = useMemo(() => {
    const list = Array.isArray(projectSubjectsRaw) ? projectSubjectsRaw : []
    const rows: { key: string; fileRef: string; name: string; kind: 'image'; category?: string }[] = []
    const seen = new Set<string>()
    const push = (key: string, fileRef: string, name: string, category?: string) => {
      if (seen.has(fileRef)) return
      seen.add(fileRef)
      rows.push({ key, fileRef, name, kind: 'image', category })
    }
    list.forEach((subject) => {
      if (subject.fileRef) push(`st-${subject.id}-main`, subject.fileRef, `${subject.name} · 主图`, subject.category)
      try {
        const views = JSON.parse(subject.threeViewRefs || '{}') as Record<string, unknown>
        Object.entries(views || {}).forEach(([k, v], idx) => {
          if (typeof v === 'string' && v) push(`st-${subject.id}-tv${idx}`, v, `${subject.name} · 三视图·${k}`, subject.category)
        })
      } catch {
        /* 忽略损坏的 JSON */
      }
      try {
        const refs = JSON.parse(subject.refImageRefs || '[]')
        if (Array.isArray(refs)) {
          refs.forEach((v, idx) => {
            if (typeof v === 'string' && v) push(`st-${subject.id}-ref${idx}`, v, `${subject.name} · 参考图 ${idx + 1}`, subject.category)
          })
        }
      } catch {
        /* 忽略损坏的 JSON */
      }
    })
    return rows
  }, [projectSubjectsRaw])

  /* 绑定素材到当前分镜（shot_asset_snapshot） */
  const bindMaterialsToShot = useCallback(
    async (items: PickedItem[]) => {
      if (!selectedShotId) return
      const assetIds = Array.from(new Set(items.map((item) => item.assetId).filter((id): id is number => typeof id === 'number')))
      const settingIds = Array.from(new Set(items.map((item) => item.settingId).filter((id): id is number => typeof id === 'number')))
      if (!assetIds.length && !settingIds.length) {
        setToast({ msg: '请选择资产库 / 项目 / 分镜中的素材（产出与本地文件请先上传为项目素材）', type: 'info' })
        return
      }
      const total = assetIds.length + settingIds.length
      try {
        await api(`/api/workshop/shots/${selectedShotId}/import-assets`, {
          method: 'POST',
          body: JSON.stringify({ assetIds, settingIds }),
        })
        queryClient.invalidateQueries({ queryKey: ['shot-assets', selectedShotId] })
        setToast({ msg: `已绑定 ${total} 个素材到本镜`, type: 'success' })
      } catch (err: any) {
        setToast({ msg: err?.message || '绑定素材失败', type: 'error' })
      }
    },
    [selectedShotId, queryClient],
  )

  const selectedShot = useMemo(
    () => shots.find((s) => s.id === selectedShotId) || null,
    [shots, selectedShotId],
  )

  const { data: outputs } = useQuery({
    queryKey: ['shot-outputs', selectedShotId],
    queryFn: () =>
      api<Output[] | { items?: Output[]; data?: Output[] }>(
        '/api/workshop/shots/' + selectedShotId + '/outputs',
      ),
    enabled: selectedShotId != null,
    refetchInterval: 3000,
  })

  const outputList: Output[] = useMemo(() => {
    if (!outputs) return []
    if (Array.isArray(outputs)) return outputs
    return outputs.items || outputs.data || []
  }, [outputs])

  // 画布全量产出（分镜组产出节点对账来源）
  const { data: episodeOutputsRaw } = useQuery({
    queryKey: ['episode-outputs', eid],
    queryFn: () =>
      api<Output[] | { items?: Output[]; data?: Output[] }>(
        '/api/workshop/episodes/' + eid + '/outputs',
      ),
    enabled: !!eid,
    // 列表视图的「产出区」由 episode-outputs 同步进分镜组，生成完成后必须自动可见，
    // 因此两种视图都轮询（此前仅画布视图轮询，导致列表页生成完必须退出重进才能看到产出）
    refetchInterval: 3000,
  })

  const episodeOutputs: Output[] = useMemo(() => {
    if (!episodeOutputsRaw) return []
    if (Array.isArray(episodeOutputsRaw)) return episodeOutputsRaw
    return episodeOutputsRaw.items || episodeOutputsRaw.data || []
  }, [episodeOutputsRaw])

  /* 导入参考素材弹窗：按「来源 + 二级筛选」过滤后的条目 */
  const modalItems = useMemo(() => {
    type RefItem = { key: string; fileRef: string; name: string; kind: 'image' | 'video'; outputId?: number }
    if (modalSource === 'local') return []
    const inCat = (category?: string) => (category || '').toUpperCase() === modalSubjectCat

    if (modalSource === 'subject') {
      let rows: RefItem[] = []
      if (modalSubjectScope === 'user') {
        rows = libraryRefItems.filter((item) => item.kind === 'image' && inCat(item.category))
      } else {
        const assetRows = projectAssetRefItems.filter((item) => item.kind === 'image' && inCat(item.category))
        const seenRefs = new Set(assetRows.map((row) => row.fileRef))
        rows = [
          ...assetRows.map((item) => ({ key: item.key, fileRef: item.fileRef, name: item.name, kind: item.kind })),
          ...projectSubjectRefItems
            .filter((item) => inCat(item.category) && !seenRefs.has(item.fileRef))
            .map((item) => ({ key: item.key, fileRef: item.fileRef, name: item.name, kind: 'image' as const })),
        ]
      }
      return rows.map((item) => ({ ...item, outputId: undefined }))
    }

    let rows: RefItem[] = []
    if (modalKind === 'asset') {
      rows = (selectedShotId ? shotAssetRefItems : projectAssetRefItems).map((item) => ({ ...item, outputId: undefined }))
    } else if (selectedShotId) {
      rows = outputList
        .filter((output) => output.fileRef)
        .map((output) => ({
          key: 'so-' + output.id,
          fileRef: output.fileRef,
          name: output.name || `产出 #${output.id}`,
          kind: (output.type === 'VIDEO' ? 'video' : 'image') as 'image' | 'video',
          outputId: output.id,
        }))
    } else {
      rows = canvasContents
        .filter((item) => item.fileRef && item.type !== 'text')
        .map((item) => ({
          key: 'cc-' + (item.nodeId || item.fileRef),
          fileRef: item.fileRef!,
          name: item.nodeTitle || '未命名',
          kind: item.type as 'image' | 'video',
          outputId: undefined,
        }))
    }
    return rows.filter((item) => item.kind === modalForm)
  }, [modalSource, modalSubjectScope, modalSubjectCat, modalKind, modalForm, selectedShotId, libraryRefItems, projectAssetRefItems, projectSubjectRefItems, shotAssetRefItems, canvasContents, outputList])

  // 产出实体变化时同时失效画布全量产出（对账用）
  const invalidateEpisodeOutputs = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ['episode-outputs', eid] })
  }, [queryClient, eid])

  // 积分余额：与账户中心共享缓存（queryKey 相同），生成结束后失效刷新
  const { data: creditOverview } = useQuery({
    queryKey: ['token-overview'],
    queryFn: () => api<{ balance?: number }>('/api/account/token/overview'),
    staleTime: 30_000,
  })

  // 当前分镜的活跃生成任务（离开后回来恢复占位卡片用）
  const { data: activeShotJobs } = useQuery({
    queryKey: ['shot-active-jobs', selectedShotId],
    queryFn: () =>
      api<any[]>('/api/workshop/jobs/active?targetType=Shot&targetId=' + selectedShotId).then(
        (r) => (Array.isArray(r) ? r : (r as any).items || []),
      ),
    enabled: selectedShotId != null,
    refetchInterval: (q) => {
      const jobs = q.state.data as any[] | undefined
      const active = jobs?.some(
        (j: any) => j.status === 'PENDING' || j.status === 'RUNNING',
      )
      return active ? 3000 : false
    },
  })
  // 检测到活跃生成任务时恢复 genJobId/genSlotCount（页面重新进入时）
  useEffect(() => {
    if (!activeShotJobs || activeShotJobs.length === 0 || genJobId != null) return
    const active = activeShotJobs.find(
      (j: any) => j.status === 'PENDING' || j.status === 'RUNNING',
    )
    if (active) {
      setGenJobId(active.id)
      setGenSlotCount(active.type === 'GENERATE_VIDEO' ? 1 : (active.targetCount || 1))
    }
  }, [activeShotJobs, genJobId])

  // 切换分镜时清除生成状态，防止占位符泄漏到其他分镜
  useEffect(() => {
    setGenJobId(null)
    setGenSlotCount(0)
  }, [selectedShotId])

  const currentEpisode = useMemo(
    () => (episodes || []).find((e) => String(e.id) === String(eid)) || null,
    [episodes, eid],
  )

  // Phase 4（N2）：剧本绑定链路退役——Script 查询与绑定弹窗已删除，正文在画布文本节点

  const [previewOutput, setPreviewOutput] = useState<Output | null>(null)
  const [sourceInfo, setSourceInfo] = useState<any | null>(null)
  const [sourceLoading, setSourceLoading] = useState(false)
  const [sourceName, setSourceName] = useState('')
  const [sourceNameSaving, setSourceNameSaving] = useState(false)
  const previewVideoRef = useRef<HTMLVideoElement>(null)

  // 预览灯箱：用户点击手势后尝试带声音播放，被浏览器策略拒绝时降级为静音播放
  useEffect(() => {
    if (previewOutput?.type === 'VIDEO') {
      const v = previewVideoRef.current
      if (v) {
        v.play().catch(() => {
          v.muted = true
          v.play().catch(() => {})
        })
      }
    }
  }, [previewOutput])

  // auto-select first shot
  useEffect(() => {
    if (selectedShotId == null && shots.length > 0) {
      setSelectedShotId(shots[0].id)
    }
    if (selectedShotId != null && shots.length > 0 && !shots.some((s) => s.id === selectedShotId)) {
      setSelectedShotId(shots[0].id)
    }
  }, [shots, selectedShotId])

  // inherit aspect ratio from project（用户已显式选过画幅时不再被项目默认覆盖）
  useEffect(() => {
    if (!project?.aspectRatio) return
    if (readStoredAspectRatio(aspectRatioScope)) return
    setAspectRatioState(ratioLabel(project.aspectRatio))
  }, [project?.aspectRatio, aspectRatioScope])

  // sync description / prompt when selected shot or mode changes
  useEffect(() => {
    if (selectedShotId == null) return
    const syncKey = `${selectedShotId}-${mediaType}-${imageMode}`
    if (lastSyncedRef.current === syncKey) return
    const s = shots.find((sh) => sh.id === selectedShotId)
    if (s) {
      setDescription(s.description || '')
      if (mediaType === 'image' && imageMode === 'generate') {
        setPrompt(s.framePrompt || s.description || '')
      } else if ((mediaType === 'image' && imageMode === 'inpaint') || mediaType === 'threed') {
        setPrompt('')
      } else {
        setPrompt(s.description || '')
      }
      // 切换模式时清除局部重绘状态
      if (mediaType !== 'image' || imageMode !== 'inpaint') {
        setEditOutputId(null)
        setEditOutputOverride(null)
        setEditBox(null)
      }
      lastSyncedRef.current = syncKey
    }
  }, [selectedShotId, mediaType, imageMode, shots])

  // 当前生成模式对应的 mediaType key（提前定义，供 mutations 使用）
  const currentMediaTypeKey = getMediaTypeKey(mediaType, imageMode, activeMode)

  // ---- mutations ----
  // 拆分源正文（Phase 4 PB1：文本节点正文直传；保存节点 id 供 ai-split 附带）
  const splitSourceRef = useRef<{ text: string; nodeId: string | null }>({ text: '', nodeId: null })
  const generatePlanMutation = useMutation({
    mutationFn: (sourceText: string) =>
      api<{ title: string; summary: string }[]>(
        '/api/workshop/episodes/' + eid + '/shots/generate-plan',
        { method: 'POST', body: JSON.stringify({ sourceText }) },
      ),
    onSuccess: (data) => {
      const plan = Array.isArray(data) ? data : (data as any)?.plan || []
      setSplitPlan(plan)
      setSplitPlanLoading(false)
    },
    onError: (err: unknown) => {
      setSplitPlanLoading(false)
      const msg = err instanceof Error ? err.message : '生成分镜计划失败'
      setToast({ msg, type: 'error' })
      setShowSplitModal(false)
    },
  })

  const confirmSplitMutation = useMutation({
    mutationFn: (plan: { title: string; summary: string }[]) =>
      api('/api/workshop/episodes/' + eid + '/shots/ai-split', {
        method: 'POST',
        body: JSON.stringify({ sourceText: splitSourceRef.current.text, plan }),
        headers: { 'Content-Type': 'application/json' },
      }),
    onSuccess: () => {
      setSplitPlanConfirming(false)
      setShowSplitModal(false)
      setSplitPlan([])
      setToast({ msg: 'AI 拆分镜已提交，分镜将陆续生成', type: 'success' })
      queryClient.invalidateQueries({ queryKey: ['episode-split-job', eid] })
    },
    onError: (err: unknown) => {
      setSplitPlanConfirming(false)
      const msg = err instanceof Error ? err.message : 'AI 拆分镜失败'
      setToast({ msg, type: 'error' })
    },
  })

  // AI 拆分镜持久状态：查询当前画布的活跃 SPLIT_STORYBOARD Job
  const { data: splitJob } = useQuery({
    queryKey: ['episode-split-job', eid],
    queryFn: () =>
      api<any[]>('/api/workshop/jobs/active?targetType=Episode&targetId=' + eid).then(
        (r) => (Array.isArray(r) ? r : (r as any).items || []),
      ),
    enabled: !!eid,
    refetchInterval: (q) => {
      const jobs = q.state.data as any[] | undefined
      const active = jobs?.some(
        (j: any) => j.type === 'SPLIT_STORYBOARD' && (j.status === 'PENDING' || j.status === 'RUNNING'),
      )
      return active ? 2000 : false
    },
  })
  const splitStoryboardActive = (splitJob || []).some(
    (j: any) => j.type === 'SPLIT_STORYBOARD' && (j.status === 'PENDING' || j.status === 'RUNNING'),
  )
  // SB-03：拆分镜取消中
  const [cancellingSplit, setCancellingSplit] = useState(false)
  useEffect(() => {
    if (splitStoryboardActive) {
      queryClient.invalidateQueries({ queryKey: ['episode-shots', eid] })
    }
  }, [splitStoryboardActive, eid, queryClient])

  // 生成任务轮询：查 genJobId 的状态，完成后刷新成品列表
  const { data: genJobData } = useQuery({
    queryKey: ['gen-job', genJobId],
    queryFn: () => api<any>('/api/workshop/jobs/' + genJobId),
    enabled: genJobId != null,
    refetchInterval: (q) => {
      const job = q.state.data as any
      if (job && (job.status === 'SUCCEEDED' || job.status === 'FAILED')) return false
      return 3000
    },
  })
  useEffect(() => {
    if (!genJobData) return
    if (genJobData.status === 'SUCCEEDED') {
      setLastGenOutcome('success')
      if (mediaType === 'threed') {
        // 获取生成的3D模型详情
        const assetId = genJobData.result
        if (assetId) {
          api<any>('/api/workshop/assets/' + assetId).then((asset) => {
            setThreedResult({
              assetId: Number(assetId),
              name: asset.name || '3D模型',
              thumbnailRef: asset.thumbnailRef,
              fileRef: asset.fileRef,
            })
            setThreedModalStep('preview')
          }).catch(() => {
            setThreedModalStep('preview') // 即使获取详情失败也显示预览
          })
        }
      } else {
        setToast({ msg: '生成完成', type: 'success' })
        queryClient.invalidateQueries({ queryKey: ['shot-outputs', selectedShotId] })
        invalidateEpisodeOutputs()
        /* 生成成功则清掉该分镜的失败标记 */
        if (selectedShotId != null) {
          setFailedGenShots((prev) => {
            if (!(selectedShotId in prev)) return prev
            const next = { ...prev }
            delete next[selectedShotId]
            return next
          })
        }
        /* 产出落位到分镜组（素材区=画布组媒体节点）：右侧生成结果与分镜素材区保持一致 */
        if (selectedShotId != null) {
          const finishedJobId = genJobData.id ?? genJobId
          void (async () => {
            /* 画布上下文若尚未 hydrate（列表页首次进入就生成），落位会因为找不到分镜组而静默失败，
               表现为「生成完看不到，退出重进才有」——这里先补一次加载再落位 */
            const store = useCanvasStore.getState()
            const pid = Number(projectId)
            if (Number.isFinite(pid) && (!store.hydrated || store.hydrateFailed || store.hydratedProjectId !== pid)) {
              await store.loadContext(pid)
            }
            await ensureShotOutputsInGroup(finishedJobId, selectedShotId)
            /* 落位后立即同步一次产出列表，避免依赖下一轮轮询 */
            queryClient.invalidateQueries({ queryKey: ['episode-outputs', eid] })
          })()
        }
      }
      // 生成结束（成功扣费/失败退款都会变动余额），刷新积分余额
      queryClient.invalidateQueries({ queryKey: ['token-overview'] })
      setGenJobId(null)
      setGenSlotCount(0)
    } else if (genJobData.status === 'FAILED') {
      setLastGenOutcome('fail')
      if (mediaType === 'threed') {
        setThreedModalStep('closed')
      }
      // 只显示后端归好的类型名；供应商原始报错留给任务中心的管理端查看
      setToast({ msg: genJobData.failureLabel || '生成失败', type: 'error' })
      /* 单镜生成失败：在分镜卡片上留下重试入口 */
      if (selectedShotId != null && mediaType !== 'threed') {
        setFailedGenShots((prev) => ({ ...prev, [selectedShotId]: mediaType === 'video' ? 'video' : 'image' }))
      }
      setGenJobId(null)
      setGenSlotCount(0)
    }
  }, [genJobData, selectedShotId, queryClient, mediaType])

  useEffect(() => {
    if (threedModalStep !== 'generating') return
    const timer = setInterval(() => {
      setThreedProgress(prev => {
        if (prev >= 92) return prev
        return prev + Math.random() * 8
      })
    }, 800)
    return () => clearInterval(timer)
  }, [threedModalStep])

  const createShotMutation = useMutation({
    mutationFn: () =>
      api<Shot>('/api/workshop/episodes/' + eid + '/shots', {
        method: 'POST',
        body: JSON.stringify({ title: '', description: '', prompt: '' }),
      }),
    onSuccess: (shot) => {
      queryClient.invalidateQueries({ queryKey: ['episode-shots', eid] })
      queryClient.invalidateQueries({ queryKey: ['project-episodes', projectId] })
      setSelectedShotId(shot.id)
      setToast({ msg: '已新增分镜', type: 'success' })
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : '新增分镜失败'
      setToast({ msg, type: 'error' })
    },
  })

  const deleteShotMutation = useMutation({
    mutationFn: (id: number) =>
      api('/api/workshop/shots/' + id, { method: 'DELETE' }).catch((err) => {
        if (isParseJsonError(err)) return
        throw err
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['episode-shots', eid] })
      queryClient.invalidateQueries({ queryKey: ['project-episodes', projectId] })
      invalidateEpisodeOutputs()
      setMenuOpenId(null)
      setToast({ msg: '分镜已删除', type: 'success' })
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : '删除分镜失败'
      setToast({ msg, type: 'error' })
    },
  })

  const deleteBatchMutation = useMutation({
    mutationFn: async (ids: number[]) => {
      // SQLite 数据库单写锁：串行逐个删除，避免并发写触发 database is locked
      for (const id of ids) {
        try {
          await api('/api/workshop/shots/' + id, { method: 'DELETE' })
        } catch (err) {
          if (isParseJsonError(err)) continue
          throw err
        }
      }
    },
    onSuccess: (_data, ids) => {
      queryClient.invalidateQueries({ queryKey: ['episode-shots', eid] })
      queryClient.invalidateQueries({ queryKey: ['project-episodes', projectId] })
      invalidateEpisodeOutputs()
      setSelectedBatchIds([])
      setBatchMode(false)
      setToast({ msg: '已删除 ' + ids.length + ' 个分镜', type: 'success' })
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : '批量删除失败'
      setToast({ msg, type: 'error' })
    },
  })

  const updateShotMutation = useMutation({
    mutationFn: (payload: { id: number; title?: string; description?: string; prompt?: string; framePrompt?: string }) =>
      api<Shot>('/api/workshop/shots/' + payload.id, {
        method: 'PUT',
        body: JSON.stringify({
          title: payload.title,
          description: payload.description,
          prompt: payload.prompt,
          framePrompt: payload.framePrompt,
        }),
      }),
    onSuccess: () => {
      /* 回写成功立即刷新分镜列表：画布双向同步 / 表格编辑都依赖这份数据 */
      queryClient.invalidateQueries({ queryKey: ['episode-shots', eid] })
    },
  })

  const reorderMutation = useMutation({
    mutationFn: (shotIds: number[]) =>
      api('/api/workshop/episodes/' + eid + '/shots/reorder', {
        method: 'PUT',
        body: JSON.stringify({ shotIds }),
      }).catch((err) => {
        if (isParseJsonError(err)) return
        throw err
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['episode-shots', eid] })
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : '排序失败'
      setToast({ msg, type: 'error' })
    },
  })

  // ---- handlers ----
  const showToast = (msg: string, type: 'success' | 'error') => setToast({ msg, type })

  const handleDescriptionChange = (v: string) => {
    setDescription(v)
    setPrompt(v)
  }

  const handleSaveDescription = () => {
    if (!selectedShot) return
    if (mediaType === 'image' && imageMode === 'generate') {
      updateShotMutation.mutate({
        id: selectedShot.id,
        framePrompt: prompt,
      })
    } else {
      updateShotMutation.mutate({
        id: selectedShot.id,
        description,
        prompt,
      })
    }
  }

  const handleCopyShot = async (shot: Shot) => {
    setMenuOpenId(null)
    try {
      const created = await api<Shot>('/api/workshop/episodes/' + eid + '/shots', {
        method: 'POST',
        body: JSON.stringify({
          description: shot.description ? shot.description + '（副本）' : '',
          prompt: shot.prompt || '',
        }),
      })
      queryClient.invalidateQueries({ queryKey: ['episode-shots', eid] })
      setSelectedShotId(created.id)
      setToast({ msg: '已复制分镜', type: 'success' })
    } catch (err) {
      const msg = err instanceof Error ? err.message : '复制失败'
      setToast({ msg, type: 'error' })
    }
  }

  const handleMove = (shot: Shot, dir: -1 | 1) => {
    const ordered = [...shots].sort((a, b) => a.sortOrder - b.sortOrder)
    const idx = ordered.findIndex((s) => s.id === shot.id)
    const target = idx + dir
    if (idx < 0 || target < 0 || target >= ordered.length) return
    const ids = ordered.map((s) => s.id)
    const tmp = ids[idx]
    ids[idx] = ids[target]
    ids[target] = tmp
    reorderMutation.mutate(ids)
  }

  const handleUploadClick = () => fileInputRef.current?.click()

  // 定稿
  const finalizeMutation = useMutation({
    mutationFn: (outputId: number) =>
      api('/api/workshop/outputs/' + outputId + '/finalize', { method: 'PUT' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['shot-outputs', selectedShotId] })
      invalidateEpisodeOutputs()
      queryClient.invalidateQueries({ queryKey: ['episode-shots', eid] })
      queryClient.invalidateQueries({ queryKey: ['project-episodes', projectId] })
      setToast({ msg: '已定稿', type: 'success' })
    },
    onError: () => setToast({ msg: '定稿失败', type: 'error' }),
  })

  // 取消定稿
  const unfinalizeMutation = useMutation({
    mutationFn: (outputId: number) =>
      api('/api/workshop/outputs/' + outputId + '/unfinalize', { method: 'PUT' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['shot-outputs', selectedShotId] })
      invalidateEpisodeOutputs()
      queryClient.invalidateQueries({ queryKey: ['episode-shots', eid] })
      queryClient.invalidateQueries({ queryKey: ['project-episodes', projectId] })
      setToast({ msg: '已取消定稿', type: 'success' })
    },
    onError: () => setToast({ msg: '取消定稿失败', type: 'error' }),
  })

  // 入库
  const saveToLibraryMutation = useMutation({
    mutationFn: (outputId: number) =>
      api('/api/workshop/outputs/' + outputId + '/save-to-library', { method: 'POST' }),
    onSuccess: () => {
      setToast({ msg: '已保存至资产库', type: 'success' })
    },
    onError: () => setToast({ msg: '入库失败', type: 'error' }),
  })

  // 下载成品（带鉴权头，window.open 无法携带 Authorization 会导致 401）
  const downloadOutput = async (outputId: number) => {
    try {
      const token = localStorage.getItem('token')
      const res = await fetch('/api/workshop/outputs/' + outputId + '/download', {
        headers: token ? { Authorization: 'Bearer ' + token } : {},
      })
      if (!res.ok) throw new Error('HTTP ' + res.status)
      const blob = await res.blob()
      const disposition = res.headers.get('Content-Disposition') || ''
      const match = disposition.match(/filename="?([^";]+)"?/)
      const url = window.URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = match ? match[1] : 'output-' + outputId
      document.body.appendChild(a)
      a.click()
      a.remove()
      window.URL.revokeObjectURL(url)
    } catch {
      setToast({ msg: '下载失败', type: 'error' })
    }
  }

  // 查看成品来源（提示词与参数）
  const viewOutputSource = async (outputId: number) => {
    setSourceLoading(true)
    setSourceInfo(null)
    try {
      const data = await api<any>('/api/workshop/outputs/' + outputId + '/source')
      setSourceInfo(data)
      setSourceName(data.name || '')
    } catch {
      setToast({ msg: '获取提示词失败', type: 'error' })
    } finally {
      setSourceLoading(false)
    }
  }

  // 保存成品素材名称
  const saveOutputName = async () => {
    if (!sourceInfo) return
    setSourceNameSaving(true)
    try {
      await api('/api/workshop/outputs/' + sourceInfo.outputId + '/name', {
        method: 'PUT',
        body: JSON.stringify({ name: sourceName.trim() }),
      })
      setSourceInfo((prev: any) => (prev ? { ...prev, name: sourceName.trim() } : prev))
      queryClient.invalidateQueries({ queryKey: ['shot-outputs', selectedShotId] })
      setToast({ msg: '名称已更新', type: 'success' })
    } catch {
      setToast({ msg: '保存失败', type: 'error' })
    } finally {
      setSourceNameSaving(false)
    }
  }

  // 删除成品
  const deleteOutputMutation = useMutation({
    mutationFn: (outputId: number) =>
      api('/api/workshop/outputs/' + outputId, { method: 'DELETE' }).catch((err) => {
        if (isParseJsonError(err)) return
        throw err
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['shot-outputs', selectedShotId] })
      queryClient.invalidateQueries({ queryKey: ['episode-shots', eid] })
      setToast({ msg: '已删除', type: 'success' })
    },
    onError: () => setToast({ msg: '删除失败', type: 'error' }),
  })

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !projectId) return
    setUploading(true)
    try {
      // 如果当前选中了分镜，在 URL 中附带 shotId，后端会同时为分镜创建 Output
      await uploadFile(
        '/api/workshop/projects/' + projectId + '/assets/upload' + (selectedShotId ? `?shotId=${selectedShotId}` : ''),
        file,
        'file',
      )
      if (selectedShotId) {
        queryClient.invalidateQueries({ queryKey: ['shot-outputs', selectedShotId] })
      }
      setToast({ msg: '素材上传成功', type: 'success' })
    } catch (err) {
      const msg = err instanceof Error ? err.message : '上传失败'
      setToast({ msg, type: 'error' })
    } finally {
      setUploading(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  /* 弹窗内本地导入（N53）：上传走画布上传口拿 fileRef，直接加入参考条（不入库、不绑定分镜）；
     局部重绘底图模式 = 上传后作为编辑底图 */
  const handleModalFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || [])
    e.target.value = ''
    await importModalFiles(files)
  }

  /** 本地文件导入（点击选择 / 拖拽共用） */
  const importModalFiles = async (files: File[]) => {
    if (files.length === 0) return
    // 局部重绘底图 / 槽位选择：单文件；普通模式受当前媒体类型上限约束
    const limit = modalEditMode || slotPickerIndex != null ? 1 : currentMaxImages > 0 ? currentMaxImages : files.length
    const picked = files.slice(0, limit)
    if (picked.length < files.length) {
      setToast({ msg: modalEditMode || slotPickerIndex != null ? '一次只能导入 1 张，已选取第一个文件' : `一次最多导入 ${currentMaxImages} 张，已选取前 ${picked.length} 个文件`, type: 'info' })
    }
    setModalUploading(true)
    try {
      if (modalEditMode) {
        const res = await uploadFile('/api/workshop/canvas/upload', picked[0])
        if (!res?.fileRef) throw new Error('上传失败')
        setEditOutputId(null)
        setEditOutputOverride({ fileRef: String(res.fileRef), name: picked[0].name || '本地图片' })
        setEditBox(null)
        setShowAssetModal(false)
      } else if (slotPickerIndex != null) {
        const res = await uploadFile('/api/workshop/canvas/upload', picked[0])
        if (!res?.fileRef) throw new Error('上传失败')
        setCanvasRefSlot(slotPickerIndex, { key: 'local-' + res.fileRef, fileRef: String(res.fileRef), name: picked[0].name })
        setSlotPickerIndex(null)
        setShowAssetModal(false)
        setToast({ msg: '素材已加载', type: 'success' })
      } else {
        for (const f of picked) {
          const res = await uploadFile('/api/workshop/canvas/upload', f)
          if (res?.fileRef) addCanvasRef(String(res.fileRef), f.name, 'local-' + res.fileRef)
        }
        setShowAssetModal(false)
        setToast({ msg: '素材已加载', type: 'success' })
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '导入失败'
      setToast({ msg, type: 'error' })
    } finally {
      setModalUploading(false)
      if (modalFileInputRef.current) modalFileInputRef.current.value = ''
    }
  }

  // 局部重绘：可选的帧图列表 + 框选交互
  const frameOutputs = useMemo(() => outputList.filter((o) => o.type === 'FRAME'), [outputList])
  const editOutput = editOutputOverride
    ? { id: -1, fileRef: editOutputOverride.fileRef, type: 'FRAME' as const }
    : frameOutputs.find((o) => o.id === editOutputId)

  const handleEditMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    setDrawStart({ x: e.clientX - rect.left, y: e.clientY - rect.top })
    setIsDrawingBox(true)
    setEditBox(null)
  }
  const handleEditMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isDrawingBox || !drawStart) return
    const rect = e.currentTarget.getBoundingClientRect()
    const x = e.clientX - rect.left
    const y = e.clientY - rect.top
    setEditBox({
      x: Math.min(drawStart.x, x),
      y: Math.min(drawStart.y, y),
      w: Math.abs(x - drawStart.x),
      h: Math.abs(y - drawStart.y),
    })
  }
  const handleEditMouseUp = () => {
    setIsDrawingBox(false)
  }

  const handleGenerate = async () => {
    /* 种子：用户填写则固定复现；留空则本次随机生成并记录（写入 lastGen / 任务参数） */
    const seedValue = seed.trim() ? Number(seed.trim()) : Math.floor(Math.random() * 2147483646) + 1
    // 3D 模型生成走独立的库接口，不绑定分镜
    if (mediaType === 'threed') {
      setGenerating(true)
      try {
        const body: any = {
          name: `3D模型-${new Date().toLocaleString('zh-CN')}`,
          modelVersion: realModel,
          generateType: threedGenType,
          enablePBR: threedGenType === 'Normal' ? threedEnablePBR : false,
          faceCount: threedFaceCount,
          polygonType: threedGenType === 'LowPoly' ? threedPolygonType : undefined,
          resultFormat: threedResultFormat !== 'glb' ? threedResultFormat : undefined,
        }
        if (threedInputMode === 'image') {
          if (canvasRefAssets.length === 0) {
            setToast({ msg: '请先导入参考图', type: 'error' })
            return
          }
          body.referenceImageRefs = canvasRefAssets.map((a) => a.fileRef)
        } else {
          if (!prompt.trim()) {
            setToast({ msg: '请输入描述提示词', type: 'error' })
            return
          }
          body.prompt = prompt.trim()
        }
        const jobResp = await api<any>('/api/library/3d-models/generate', {
          method: 'POST',
          body: JSON.stringify(body),
        })
        // 复用 genJobId 轮询机制跟踪任务状态
        const jobId = jobResp?.id
        if (jobId) {
          setGenJobId(jobId)
          setThreedModalStep('generating')
          setThreedProgress(0)
        }
        return
      } catch (err) {
        const msg = err instanceof Error ? err.message : '3D模型生成失败'
        setToast({ msg, type: 'error' })
      } finally {
        setGenerating(false)
      }
      return
    }
    // 局部重绘模式
    if (mediaType === 'image' && imageMode === 'inpaint') {
      if (!editOutputId && !editOutputOverride) { setToast({ msg: '请先选择要编辑的帧图', type: 'error' }); return }
      if (!editCoords) { setToast({ msg: '请框选编辑区域', type: 'error' }); return }
      if (!prompt.trim()) { setToast({ msg: '请输入编辑指令', type: 'error' }); return }
      const { x1, y1, x2, y2 } = editCoords
      const fullPrompt = `把图1<bbox>${x1} ${y1} ${x2} ${y2}</bbox>区域${prompt}`
      const targetOutputId = editOutputId
      if (!targetOutputId) { setToast({ msg: '无法确定编辑目标', type: 'error' }); return }
      setGenerating(true)
      try {
        const jobResp = await api<any>(`/api/workshop/outputs/${targetOutputId}/edit-frame`, {
          method: 'POST',
          body: JSON.stringify({
            prompt: fullPrompt,
            model: 'doubao-seedream-5-0-pro-260628',
            resolution,
          }),
        })
        const jobId = jobResp?.id
        if (jobId) {
          setGenJobId(jobId)
          setGenSlotCount(1)
        }
        queryClient.invalidateQueries({ queryKey: ['episode-shots', eid] })
      } catch (err) {
        const msg = err instanceof Error ? err.message : '局部重绘失败'
        setToast({ msg, type: 'error' })
      } finally {
        setGenerating(false)
      }
      return
    }
    /* Phase 4 画布模式：生成走画布节点闭环（N29/N42/N48）
       - 落点 = 当前选中画布节点（图/视频/空占位）；无选中 = 视口中心新建（画布侧 markNodeGenerating 处理）
       - 请求走 /canvas/generate-*（shotId 可选，游离产出 0 占位）
       - 结果由 CanvasWorkspace 轮询 jobs/{id}/outputs 回写节点（不再用 pendingCanvasWriteRef 双写） */
    if (viewMode === 'canvas') {
      if (!prompt.trim()) { setToast({ msg: '请输入提示词', type: 'error' }); return }
      const targetNode = activeCanvasNode && activeCanvasNode.type !== 'group' ? activeCanvasNode : null
      const targetNodeId = targetNode?.id ?? null
      const shotId = targetNodeId != null ? canvasApiRef.current?.getNodeShotId(targetNodeId) : null
      /* 参考来源 = 参考条 + 落点节点上的参考线（refNodeIds）。
         只取参考条会漏掉「拉线关联」的参考图：视频会退化成文生视频，人物场景与参考图对不上 */
      const lineRefs = targetNodeId != null ? canvasApiRef.current?.getNodeRefFileRefs(targetNodeId) ?? [] : []
      const mergedRefs = Array.from(new Set([...canvasExtraRefs.map((e) => e.fileRef), ...lineRefs].filter(Boolean)))
      const refFileRefs = currentMaxImages > 0 ? mergedRefs.slice(0, currentMaxImages) : mergedRefs
      const lastGen = {
        type: mediaType === 'video' ? ('video' as const) : ('image' as const),
        prompt,
        model: realModel,
        aspectRatio,
        resolution,
        duration: mediaType === 'video' ? duration : undefined,
        count,
        mode: mediaType === 'video' ? activeMode : undefined,
        seed: seedValue,
        createdAt: new Date().toISOString(),
      }
      setGenerating(true)
      try {
        const path = mediaType === 'video' ? '/api/workshop/canvas/generate-video' : '/api/workshop/canvas/generate-frame'
        const jobResp = await api<any>(path, {
          method: 'POST',
          body: JSON.stringify({
            prompt,
            model: realModel,
            aspectRatio,
            resolution,
            duration: mediaType === 'video' ? duration : undefined,
            count,
            mode: mediaType === 'video' ? activeMode : undefined,
            seed: seedValue,
            shotId: shotId ?? 0,
            ...(refFileRefs.length ? { referenceFileRefs: refFileRefs } : null),
          }),
        })
        const jobId = jobResp?.id
        if (jobId) {
          /* 画布内落点置生成态（含参考关系回填）；无选中时画布侧新建节点 */
          canvasApiRef.current?.markNodeGenerating(targetNodeId, jobId, lastGen, targetNode?.metadata?.refNodeIds)
          setToast({ msg: '已发起生成，结果将直接落在画布节点上', type: 'success' })
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : '生成失败'
        setToast({ msg, type: 'error' })
        if (targetNodeId != null) canvasApiRef.current?.markNodeFailed(targetNodeId, 'UNKNOWN', msg)
      } finally {
        setGenerating(false)
      }
      return
    }
    // 图片/视频生成需要选中分镜（列表模式沿用）
    if (!selectedShot) {
      setToast({ msg: '本集暂无分镜，请先创建分镜', type: 'error' })
      return
    }
    // 视频生成未选参考图时不阻断：后端自动兜底为文生视频（H3 t2v 工作流）
    if (mediaType === 'video' && canvasExtraRefs.length === 0) {
      setToast({ msg: '未选择参考图，将使用文生视频模式生成', type: 'info' })
    }
    setGenerating(true)
    try {
      if (mediaType === 'image' && imageMode === 'generate') {
        await updateShotMutation.mutateAsync({
          id: selectedShot.id,
          framePrompt: prompt,
        })
      } else {
        await updateShotMutation.mutateAsync({
          id: selectedShot.id,
          description,
          prompt,
        })
      }
      const path =
        mediaType === 'video'
          ? '/api/workshop/shots/' + selectedShot.id + '/generate-video'
          : '/api/workshop/shots/' + selectedShot.id + '/generate-frame'

      const jobResp = await api<any>(path, {
        method: 'POST',
        body: JSON.stringify({
          prompt,
          model: realModel,
          aspectRatio,
          resolution,
          duration: mediaType === 'video' ? duration : undefined,
          count,
          mode: mediaType === 'video' ? activeMode : undefined,
          seed: seedValue,
          referenceFileRefs: canvasExtraRefs.map((e) => e.fileRef).filter(Boolean),
          mediaType: currentMediaTypeKey,
        }),
      })
      // 设置占位卡片 + 轮询 Job
      const jobId = jobResp?.id
      if (jobId) {
        setGenJobId(jobId)
        setGenSlotCount(mediaType === 'image' ? count : 1)
      }
      queryClient.invalidateQueries({ queryKey: ['episode-shots', eid] })
    } catch (err) {
      const msg = err instanceof Error ? err.message : '生成失败'
      setToast({ msg, type: 'error' })
      setFailedGenShots((prev) => ({ ...prev, [selectedShot.id]: mediaType === 'video' ? 'video' : 'image' }))
    } finally {
      setGenerating(false)
    }
  }

  /* ---------- #1 批量生成（串行队列）与失败原位重试 ---------- */

  const waitGenerationJob = async (jobId: number) => {
    const startedAt = Date.now()
    while (Date.now() - startedAt < 10 * 60 * 1000) {
      const job = await api<any>('/api/workshop/jobs/' + jobId)
      if (job && (job.status === 'SUCCEEDED' || job.status === 'FAILED')) return job
      await new Promise((resolve) => setTimeout(resolve, 2500))
    }
    throw new Error('生成超时')
  }

  /** 使用分镜自己的提示词 + 当前生成参数提交一次生成，返回是否成功 */
  const submitShotGeneration = async (shot: Shot, type: 'image' | 'video') => {
    const promptText = (type === 'image' ? (shot.framePrompt || shot.prompt) : (shot.prompt || shot.description)) || ''
    if (!promptText.trim()) throw new Error('该分镜暂无提示词')
    const path =
      type === 'video'
        ? '/api/workshop/shots/' + shot.id + '/generate-video'
        : '/api/workshop/shots/' + shot.id + '/generate-frame'
    const jobResp = await api<any>(path, {
      method: 'POST',
      body: JSON.stringify({
        prompt: promptText,
        model: realModel,
        aspectRatio,
        resolution,
        duration: type === 'video' ? duration : undefined,
        count: 1,
        mode: type === 'video' ? activeMode : undefined,
        seed: Math.floor(Math.random() * 2147483646) + 1,
        referenceFileRefs: canvasExtraRefs.map((e) => e.fileRef).filter(Boolean),
        mediaType: type === 'image' ? 'IMAGE_GENERATE' : getMediaTypeKey('video', imageMode, activeMode),
      }),
    })
    if (!jobResp?.id) throw new Error('生成任务提交失败')
    const job = await waitGenerationJob(jobResp.id)
    return job.status === 'SUCCEEDED'
  }

  const handleBatchGenerate = async (type: 'image' | 'video') => {
    if (batchGenRunning) return
    const targets = shots
      .filter((s) => selectedBatchIds.includes(s.id))
      .sort((a, b) => a.sortOrder - b.sortOrder)
    if (!targets.length) {
      setToast({ msg: '请先勾选要生成的分镜', type: 'info' })
      return
    }
    setBatchGenRunning(true)
    setBatchGenProgress({ done: 0, total: targets.length })
    const failed: Record<number, 'image' | 'video'> = {}
    for (const shot of targets) {
      try {
        const ok = await submitShotGeneration(shot, type)
        if (!ok) failed[shot.id] = type
      } catch {
        failed[shot.id] = type
      }
      setBatchGenProgress((prev) => ({ ...prev, done: prev.done + 1 }))
      queryClient.invalidateQueries({ queryKey: ['episode-shots', eid] })
      queryClient.invalidateQueries({ queryKey: ['shot-outputs', shot.id] })
    }
    setFailedGenShots((prev) => ({ ...prev, ...failed }))
    setBatchGenRunning(false)
    invalidateEpisodeOutputs()
    queryClient.invalidateQueries({ queryKey: ['token-overview'] })
    const failCount = Object.keys(failed).length
    setToast({
      msg: failCount
        ? `批量生成完成：成功 ${targets.length - failCount}，失败 ${failCount}（可在分镜卡片上重试）`
        : `批量生成完成，共 ${targets.length} 个分镜`,
      type: failCount ? 'info' : 'success',
    })
  }

  const handleRetryShot = async (shot: Shot) => {
    const type = failedGenShots[shot.id] || 'image'
    setRetryingShotId(shot.id)
    try {
      const ok = await submitShotGeneration(shot, type)
      if (!ok) throw new Error('生成失败')
      setFailedGenShots((prev) => {
        const next = { ...prev }
        delete next[shot.id]
        return next
      })
      setToast({ msg: type === 'video' ? '视频重新生成成功' : '画面重新生成成功', type: 'success' })
      queryClient.invalidateQueries({ queryKey: ['episode-shots', eid] })
      queryClient.invalidateQueries({ queryKey: ['shot-outputs', shot.id] })
      invalidateEpisodeOutputs()
      queryClient.invalidateQueries({ queryKey: ['token-overview'] })
    } catch (err) {
      setToast({ msg: err instanceof Error ? err.message : '重新生成失败', type: 'error' })
    } finally {
      setRetryingShotId(null)
    }
  }

  const filteredOutputs = useMemo(() => {
    if (activeTab === 'image') return outputList.filter((o) => o.type === 'FRAME')
    if (activeTab === 'video') return outputList.filter((o) => o.type === 'VIDEO')
    return outputList
  }, [outputList, activeTab])

  // 价目表由后端下发，保证「预计消耗」与实际扣费同源
  const { data: rateCard } = useQuery({
    queryKey: ['pricing-video-rates'],
    queryFn: () => api<VideoRateCard>('/api/pricing/video-rates'),
    staleTime: 10 * 60 * 1000,
  })
  // 模型值即真实 model ID（平台目录 / 用户自定义模型同构），无需再换算
  const realModel = model

  // 视频模型按后端 modelValue 分组：std/h3（Seedance 2.0 标准 + MiniMax H3）支持到 1080P，fast/mini 最高 720P
  const isStdVideoModel =
    realModel === 'doubao-seedance-2-0-260128' ||
    realModel === 'minimax-h3' ||
    realModel === 'MiniMax-H3' ||
    realModel === 'minimax-h3-lite' ||
    realModel.startsWith('wan3.0')
  const isProImageModel = realModel === 'doubao-seedream-5-0-pro-260628'
  const isQwenImageModel = realModel === QWEN_IMAGE_MODEL
  const resolutionOptions =
    mediaType === 'video' && isStdVideoModel
      ? VIDEO_RESOLUTION_STD
      : mediaType === 'video'
        ? VIDEO_RESOLUTION_FAST_MIN
        : mediaType === 'image' && isQwenImageModel
          ? QWEN_RESOLUTIONS
          : mediaType === 'image' && isProImageModel
            ? ['720P', '1080P']
            : RESOLUTION_OPTIONS
  useEffect(() => {
    if (mediaType === 'video' && isStdVideoModel && resolution === '4K') {
      setResolution('1080P')
    }
    if (mediaType === 'video' && !isStdVideoModel && (resolution === '1080P' || resolution === '4K')) {
      setResolution('720P')
    }
    if (isProImageModel && resolution === '4K') {
      setResolution('1080P')
    }
    // 切到 Qwen 时把 Seedream 的 720P/1080P/4K 映射成 1K/2K，否则会把非法档位发出去
    if (isQwenImageModel && !QWEN_RESOLUTIONS.includes(resolution)) {
      setResolution(resolution === '4K' ? '2K' : '1K')
    }
  }, [isStdVideoModel, isProImageModel, isQwenImageModel, resolution, mediaType])

  /* ============================ Agent 面板辅助 ============================ */

  // 最近一次生成任务的结果（供 Agent 聊天结果卡片判定成功/失败）
  const [lastGenOutcome, setLastGenOutcome] = useState<'success' | 'fail' | null>(null)
  useEffect(() => {
    if (genJobId != null) setLastGenOutcome(null)
  }, [genJobId])

  /* 局部重绘依赖 Seedream 5.0 Pro 的 <bbox> 语法，换别的模型无法替代。
     该模型被平台停用（欠费/下线，/api/models 不再返回）时隐藏这个入口，
     否则学生点进去必然收到「模型已暂停服务」。 */
  const { data: modelDir } = useQuery({
    queryKey: ['model-directory'],
    queryFn: () => api<{ platform: { id: string; modality: string }[] }>('/api/models'),
  })
  const inpaintAvailable = !modelDir || modelDir.platform.some((p) => p.id === INPAINT_MODEL)

  // 模式 chips：视频=视频模式 / 图片=生成或局部重绘 / 3D=参考图或文字
  const agentModeChips = useMemo(() => {
    if (mediaType === 'video')
      return [
        { value: 'reference', label: '全能参考' },
        { value: 'first-frame', label: '首帧生成' },
        { value: 'first-last-frame', label: '首尾帧生成' },
      ]
    if (mediaType === 'image')
      return inpaintAvailable
        ? [{ value: 'generate', label: '参考生图' }, { value: 'inpaint', label: '局部重绘' }]
        : [{ value: 'generate', label: '参考生图' }]
    return [{ value: 'image', label: '参考图生成' }, { value: 'text', label: '文字生成' }]
  }, [mediaType, inpaintAvailable])
  // 兜底：局部重绘入口已隐藏时，别把上一次留在这个模式的界面卡住
  useEffect(() => {
    if (!inpaintAvailable && imageMode === 'inpaint') setImageMode('generate')
  }, [inpaintAvailable, imageMode])
  const agentActiveChip = mediaType === 'video' ? activeMode : mediaType === 'image' ? imageMode : threedInputMode
  const handleAgentChipChange = (v: string) => {
    if (mediaType === 'video') setActiveMode(v as GenMode)
    else if (mediaType === 'image') {
      setImageMode(v as 'generate' | 'inpaint')
      // 局部重绘仅支持 Seedream 5.0 Pro
      if (v === 'inpaint' && model !== INPAINT_MODEL) setModel(INPAINT_MODEL)
    } else setThreedInputMode(v as 'image' | 'text')
  }

  // 参考卡片区形态
  const agentSlotMode: 'multi' | 'single' | 'dual' | 'none' =
    mediaType === 'image' && imageMode === 'inpaint'
      ? 'none' // 局部重绘走 inpaint 底图卡
      : mediaType === 'threed'
        ? threedInputMode === 'image' ? 'single' : 'none'
        : mediaType === 'video' && activeMode === 'first-frame'
          ? 'single'
          : mediaType === 'video' && activeMode === 'first-last-frame'
            ? 'dual'
            : 'multi'

  /* ---------- 参考条（Phase 4 统一：fileRef 直传，不入库、不绑定分镜） ---------- */

  // 参考列表（fileRef 直传，合成 AgentRefAsset 供 AgentPanel 渲染；列表/画布两视图共用）
  const canvasRefAssets: AgentRefAsset[] = useMemo(
    () => canvasExtraRefs.map((e, i) => ({ id: -1 - i, name: e.name, fileRef: e.fileRef })),
    [canvasExtraRefs],
  )

  const tokenEstimate = estimateToken(
    { resolution, duration, count, mediaType, model: realModel, references: canvasRefAssets.length },
    rateCard,
  )
  // 参考图上限：优云 Qwen-Image 官方最多 10 张，其余模型沿用各模式上限
  const modelRefLimit = realModel === QWEN_IMAGE_MODEL
    ? (rateCard?.imageMaxReferences ?? 10)
    : Number.POSITIVE_INFINITY
  const currentMaxImages = currentMediaTypeKey
    ? Math.min(MODE_MAX_IMAGES[currentMediaTypeKey] || 0, modelRefLimit)
    : 0

  // 添加参考（key 去重）
  const addCanvasRef = (fileRef: string, name: string, key?: string) => {
    const k = key || fileRef
    setCanvasExtraRefs((prev) => (prev.some((e) => e.key === k) ? prev : [...prev, { key: k, fileRef, name }]))
  }

  // 移除参考（按槽位索引；dual 模式删首帧 = 清空整对）
  const removeCanvasRef = (slotIndex: number) => {
    setCanvasExtraRefs((prev) => {
      if (agentSlotMode === 'dual') {
        return slotIndex === 0 ? [] : [prev[0]].filter(Boolean)
      }
      return prev.filter((_, i) => i !== slotIndex)
    })
  }

  // 单/双槽位模式：设置指定槽位的参考（替换语义；slotIndex=0 清空重置，=1 保留首帧）
  const setCanvasRefSlot = (slotIndex: number, item: { key: string; fileRef: string; name: string }) => {
    setCanvasExtraRefs((prev) => {
      const next = slotIndex === 0 ? [] : prev.slice(0, 1)
      next[slotIndex] = item
      return next.filter(Boolean)
    })
  }

  // 打开素材选择弹窗（slotIndex=null 多选；单/双槽位单选）
  const openAssetPicker = (slotIndex: number | null) => {
    setSlotPickerIndex(slotIndex)
    setModalSelectedIds([])
    setShowAssetModal(true)
  }

  // 画布节点「参考」手柄拖入参考条
  const handleDropCanvasRef = (fileRef: string) => {
    if (currentMaxImages && canvasExtraRefs.length >= currentMaxImages) {
      setToast({ msg: `当前模式最多 ${currentMaxImages} 张参考图`, type: 'error' })
      return
    }
    addCanvasRef(fileRef, '画布图片', 'canvas-' + fileRef)
    setToast({ msg: '已添加画布参考图', type: 'success' })
  }

  // 画布模式下拖入帧图产物：直接以 fileRef 加入参考（不入库、不绑定分镜）
  const handleDropCanvasOutput = (outputId: number) => {
    const o = outputList.find((x) => x.id === outputId)
    if (!o?.fileRef) return
    if (currentMaxImages && canvasExtraRefs.length >= currentMaxImages) {
      setToast({ msg: `当前模式最多 ${currentMaxImages} 张参考图`, type: 'error' })
      return
    }
    addCanvasRef(o.fileRef, o.name || `帧图 #${o.id}`, 'output-' + o.id)
  }

  // Phase 4：画布生成结果由 CanvasWorkspace 内部轮询回写节点（双写机制已随范式反转移除）

  // F4 适配层（Phase 4：N25/N30 选中节点只切生成类型、不预填正文；
  //   提示词保持手填或 lastGen 回填，参考条默认空）
  useEffect(() => {
    if (viewMode !== 'canvas' || !activeCanvasNode) return
    const node = activeCanvasNode
    /* N30：选中节点只切类型 */
    if (node.type === 'video') setMediaType('video')
    else if (node.type === 'image') {
      setMediaType('image')
      setImageMode('generate')
    }
    /* N25：节点带 lastGen 时回填该节点上次那套参数 */
    const lg = node.metadata?.lastGen
    if (lg) {
      if (lg.prompt != null && (prompt === '' || prompt === lg.prompt)) setPrompt(lg.prompt)
      if (lg.model) setModel(lg.model)
      if (lg.aspectRatio) setAspectRatio(lg.aspectRatio)
      if (lg.resolution) setResolution(lg.resolution)
      if (lg.duration) setDuration(lg.duration)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCanvasNode?.id])

  // ====== 画布分镜组回调（Phase 4） ======
  // 文本节点右键「AI 拆分镜」：正文直传（N1/N22：>8000 字在弹窗顶部提示）；
  // 已有分镜时弹窗顶部提醒追加语义（N45）
  const handleCanvasSplitFromText = (sourceText: string, _nodeId: string) => {
    if (!sourceText.trim()) return
    const truncated = sourceText.length > 8000
    splitSourceRef.current = { text: truncated ? sourceText.slice(0, 8000) : sourceText, nodeId: _nodeId }
    setSplitPlan([])
    setShowSplitModal(true)
    setSplitPlanLoading(true)
    generatePlanMutation.mutate(splitSourceRef.current.text)
  }

  /**
   * 列表视图入口：从当前集画布取文本正文作为拆分源。
   * 画布即真相——列表与画布用的是同一份内容，不额外维护第二份脚本。
   */
  const handleListSplit = () => {
    const row = canvasLayouts.find((r) => r.canvasKey === `episode-${eid}`)
    let nodes: CanvasNodeData[] = []
    try {
      nodes = row?.layoutJson ? (JSON.parse(row.layoutJson).nodes || []) : []
    } catch {
      nodes = []
    }
    const textNodes = nodes.filter(
      (n) => n.type === 'text' && String(n.metadata?.content || '').trim(),
    )
    if (!textNodes.length) {
      setToast({
        msg: '当前画布还没有正文。请切到画布视图，添加文本节点并写入剧本内容后再拆分',
        type: 'error',
      })
      return
    }
    // 多个文本节点时选正文最长的那个，并明确告知用了哪个，避免静默选错
    const picked = textNodes.reduce((a, b) =>
      String(b.metadata?.content || '').length > String(a.metadata?.content || '').length ? b : a,
    )
    if (textNodes.length > 1) {
      setToast({
        msg: `已选用正文最长的文本节点「${picked.title || '未命名文本'}」作为拆分源`,
        type: 'info',
      })
    }
    handleCanvasSplitFromText(String(picked.metadata?.content || ''), picked.id)
  }

  // 删已登记分镜组 → 解除登记（N55/PB3：内容已在画布侧删除，这里只删 Shot 行）
  const handleCanvasDeleteShotUnregister = (shotId: number) => {
    deleteShotMutation.mutate(shotId)
  }

  // 分镜组改名 → 同步 Shot.title（N56：同一字段双向同步）
  const handleCanvasRenameShotTitle = (shotId: number, title: string) => {
    updateShotMutation.mutate({ id: shotId, title })
  }

  // 左侧画布栏：新建画布（建 Episode 后导航；Phase 4 = 普通画布，纯空白）
  const handleCanvasCreateCanvas = async () => {
    try {
      const ep = await api<{ id: number }>('/api/workshop/projects/' + projectId + '/episodes', {
        method: 'POST',
        body: JSON.stringify({ name: `画布 ${(episodes?.length || 0) + 1}` }),
      })
      queryClient.invalidateQueries({ queryKey: ['project-episodes', projectId] })
      navigate(`/workshop/${projectId}/episodes/${ep.id}?view=canvas`)
    } catch (err) {
      const msg = err instanceof Error ? err.message : '新建画布失败'
      setToast({ msg, type: 'error' })
    }
  }

  // 左侧画布栏：删除画布（PB12：级联解除登记 + 真删布局；主画布后端 403 保护）
  const handleCanvasDeleteCanvas = async (episodeId: number, title: string) => {
    const shotCount = (shots || []).length
    const ok = await feedback.confirm({
      title: '删除画布',
      message: `确定删除画布「${title}」？${shotCount ? `该画布的 ${shotCount} 条分镜登记将一并移除。` : ''}已生成的媒体文件不会删除（仅失去引用）。`,
      danger: true,
      confirmText: '删除',
    })
    if (!ok) return
    try {
      await api('/api/workshop/episodes/' + episodeId, { method: 'DELETE' })
      queryClient.invalidateQueries({ queryKey: ['project-episodes', projectId] })
      // 删的是当前画布 → 回项目 Home 的剧集列表
      if (String(episodeId) === String(eid)) {
        navigate(`/workshop/${projectId}?tab=episode`)
      } else {
        setToast({ msg: '画布已删除', type: 'success' })
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '删除画布失败'
      setToast({ msg, type: 'error' })
    }
  }

  // 画布栏切换画布 → 路由跳转（同页组件按 eid 重建）
  useEffect(() => {
    const handler = (event: Event) => {
      const targetEid = (event as CustomEvent<number>).detail
      if (targetEid && String(targetEid) !== String(eid)) {
        navigate(`/workshop/${projectId}/episodes/${targetEid}${viewMode === 'canvas' ? '?view=canvas' : ''}`)
      }
    }
    window.addEventListener('canvas-switch-episode', handler)
    return () => window.removeEventListener('canvas-switch-episode', handler)
  }, [eid, navigate, projectId, viewMode])

  // 画布多选「一起作为参考源」→ 填入参考条（N43/N64：上限按当前模型能力控制）
  useEffect(() => {
    const handler = (event: Event) => {
      const fileRefs = (event as CustomEvent<string[]>).detail || []
      fileRefs.forEach((fileRef) => handleDropCanvasRef(fileRef))
    }
    window.addEventListener('canvas-refs-to-agent', handler)
    return () => window.removeEventListener('canvas-refs-to-agent', handler)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentMaxImages])

  // 画布参考线（refNodeIds）→ 右栏参考条：按 line: 前缀整组替换。
  // 连线出现即显示、删线即消失、切换节点只保留当前节点；手动导入/拖入的参考项不受影响。
  // 这些项会参与生成合并（mergedRefs 已按 fileRef 去重），与原先取 lineRefs 的结果一致。
  useEffect(() => {
    const handler = (event: Event) => {
      const fileRefs = Array.from(new Set((event as CustomEvent<string[]>).detail || []))
      setCanvasExtraRefs((prev) => {
        const manual = prev.filter((e) => !e.key.startsWith('line:'))
        const hadLines = manual.length !== prev.length
        const existing = new Set(manual.map((e) => e.fileRef))
        const lineItems = fileRefs
          .filter((f) => Boolean(f) && !existing.has(f))
          .map((f) => ({ key: 'line:' + f, fileRef: f, name: '画布连线参考' }))
        if (!hadLines && lineItems.length === 0) return prev
        return [...manual, ...lineItems]
      })
    }
    window.addEventListener('canvas-ref-lines-sync', handler)
    return () => window.removeEventListener('canvas-ref-lines-sync', handler)
  }, [])

  // 组右键「在列表中打开」：切列表视图并选中该分镜
  const handleCanvasOpenShotInList = (shotId: number) => {
    setSelectedShotId(shotId)
    setViewMode('list')
  }

  // 列表三段式数据源（N56/N8/§8：与画布同一份布局）：
  // 列表模式下直接读 canvasStore 中 episode-<eid> 布局的节点，按选中分镜的组 id 取组内成员。
  // 编辑经 updateProject 落回同一画布行 → 切画布/其他端实时同源。
  const canvasStoreProjects = useCanvasStore((s) => s.projects)
  const activeCanvasProject = useMemo(
    () => canvasStoreProjects.find((p) => p.id === `episode-${eid}`) || null,
    [canvasStoreProjects, eid],
  )
  /* 列表视图的产出与画布同源（画布布局节点），但布局只在画布视图 hydrate；
     列表进入时补一次加载，否则 activeCanvasProject 为空、产出区恒为空。 */
  useEffect(() => {
    if (viewMode !== 'list' || !projectId) return
    const pid = Number(projectId)
    if (!Number.isFinite(pid)) return
    const state = useCanvasStore.getState()
    if (state.hydrated && !state.hydrateFailed && state.hydratedProjectId === pid) return
    state.loadContext(pid)
  }, [viewMode, projectId])
  const listGroupNodes = useMemo<CanvasNodeData[]>(() => {
    if (viewMode !== 'list' || !selectedShotId || !activeCanvasProject) return []
    /* 分镜组判定：metadata.shotId（新标记）或 kind=shot-group+entityId（旧标记） */
    const group = activeCanvasProject.nodes.find(
      (n) =>
        n.type === 'group' &&
        (n.metadata?.shotId === selectedShotId ||
          (n.metadata?.kind === 'shot-group' && n.metadata?.entityId === selectedShotId)),
    )
    if (!group) return []
    return activeCanvasProject.nodes.filter((n) => n.metadata?.groupId === group.id)
  }, [viewMode, selectedShotId, activeCanvasProject])

  /** 列表产出卡片：设为/取消定稿（同一份 Output + 画布节点标记，保存后后端派生 Shot.finalOutputId） */
  const toggleMaterialFinal = useCallback(
    async (node: CanvasNodeData) => {
      const outputId = Number(node.metadata?.outputId || 0)
      if (!outputId) {
        setToast({ msg: '该产出没有生成记录，无法定稿', type: 'info' })
        return
      }
      const next = !node.metadata?.isFinal
      try {
        await api('/api/workshop/outputs/' + outputId + (next ? '/finalize' : '/unfinalize'), { method: 'PUT' })
      } catch {
        setToast({ msg: next ? '定稿失败' : '取消定稿失败', type: 'error' })
        return
      }
      const project = useCanvasStore.getState().projects.find((p) => p.id === `episode-${eid}`)
      if (project) {
        const groupId = node.metadata?.groupId
        const nodes = project.nodes.map((n) => {
          if (n.id === node.id) {
            const meta = { ...n.metadata }
            if (next) meta.isFinal = true
            else delete meta.isFinal
            return { ...n, metadata: meta }
          }
          // 同组设新清旧
          if (next && groupId && n.metadata?.isFinal && n.metadata?.groupId === groupId) {
            const meta = { ...n.metadata }
            delete meta.isFinal
            return { ...n, metadata: meta }
          }
          return n
        })
        useCanvasStore.getState().updateProject(project.id, { nodes })
      }
      queryClient.invalidateQueries({ queryKey: ['shot-outputs', selectedShotId] })
      invalidateEpisodeOutputs()
      queryClient.invalidateQueries({ queryKey: ['episode-shots', eid] })
      setToast({ msg: next ? '已设为定稿' : '已取消定稿', type: 'success' })
    },
    [eid, selectedShotId, queryClient, invalidateEpisodeOutputs],
  )

  /** 把一批产出写成分镜组内的媒体节点（素材区 = 画布组媒体节点，须同步落位）。按 outputId/fileRef 去重，已存在的节点不动。 */
  const addOutputsToShotGroup = useCallback(
    async (shotId: number, outs: Output[], shotTitle?: string) => {
      if (!outs.length) return
      try {
        const project = useCanvasStore.getState().projects.find((p) => p.id === `episode-${eid}`)
        if (!project) return
        const group = project.nodes.find(
          (n) =>
            n.type === 'group' &&
            (n.metadata?.shotId === shotId || (n.metadata?.kind === 'shot-group' && n.metadata?.entityId === shotId)),
        )
        if (!group) return
        const members = project.nodes.filter((n) => n.metadata?.groupId === group.id)
        const existingRefs = new Set(members.map((n) => n.metadata?.fileRef).filter(Boolean))
        const existingOutputIds = new Set(members.map((n) => n.metadata?.outputId).filter((v) => v != null))
        const addNodes: CanvasNodeData[] = []
        outs.forEach((out, i) => {
          if (!out.fileRef || existingRefs.has(out.fileRef) || existingOutputIds.has(out.id)) return
          const kind: 'image' | 'video' = out.type === 'VIDEO' ? 'video' : 'image'
          const kindCount =
            members.filter((n) => n.type === kind).length + addNodes.filter((n) => n.type === kind).length
          const width = kind === 'video' ? 320 : 260
          const height = kind === 'video' ? 220 : 200
          const col = (members.length + addNodes.length) % 3
          const row = Math.floor((members.length + addNodes.length) / 3)
          addNodes.push({
            id: `${kind}-out-${Date.now().toString(36)}-${i}`,
            type: kind,
            title: `${kind === 'video' ? '视频' : '图片'}${kindCount + 1}${shotTitle ? `·${shotTitle}` : ''}`,
            position: { x: group.position.x + 24 + col * (width + 20), y: group.position.y + 56 + row * (height + 24) },
            width,
            height,
            metadata: {
              groupId: group.id,
              shotId,
              fileRef: out.fileRef,
              content: `/api/files/${out.fileRef}`,
              outputId: out.id,
              status: 'success',
              mimeType: kind === 'video' ? 'video/mp4' : 'image/png',
            },
          } as CanvasNodeData)
        })
        if (!addNodes.length) return
        /* 组不够大则扩高，保证新节点不被裁剪 */
        let maxBottom = group.position.y + (group.height || 0)
        addNodes.forEach((n) => {
          maxBottom = Math.max(maxBottom, n.position.y + n.height)
        })
        const groupBottom = group.position.y + (group.height || 0)
        const nextNodes =
          maxBottom > groupBottom + 8
            ? [...project.nodes, ...addNodes].map((n) =>
                n.id === group.id ? { ...n, height: maxBottom - group.position.y + 16 } : n,
              )
            : [...project.nodes, ...addNodes]
        useCanvasStore.getState().updateProject(project.id, { nodes: nextNodes })
      } catch {
        /* 落位失败不影响生成结果展示（右侧面板仍可见产出） */
      }
    },
    [eid],
  )

  /** 列表模式生成完成后：把本次产出写成分镜组内媒体节点（素材区 = 画布组媒体节点，须同步落位）。 */
  const ensureShotOutputsInGroup = useCallback(
    async (jobId: number, shotId: number) => {
      try {
        const res = await api<any>(`/api/workshop/jobs/${jobId}/outputs`)
        const outs: Output[] = Array.isArray(res) ? res : (res as any).items || (res as any).data || []
        await addOutputsToShotGroup(shotId, outs, selectedShot?.title)
      } catch {
        /* 落位失败不影响生成结果展示（右侧面板仍可见产出） */
      }
    },
    [addOutputsToShotGroup, selectedShot?.title],
  )

  /* 进入列表视图时：把该集已有产出（含接口/其他入口产生的）同步进分镜组，
     否则「产出」区恒为空，用户会以为生成失败。已存在的节点会被去重跳过。 */
  useEffect(() => {
    if (viewMode !== 'list' || !episodeOutputs.length) return
    const byShot = new Map<number, Output[]>()
    episodeOutputs.forEach((o) => {
      const sid = Number((o as any).shotId || 0)
      if (!sid) return
      const list = byShot.get(sid) || []
      list.push(o)
      byShot.set(sid, list)
    })
    byShot.forEach((list, sid) => {
      const title = shots.find((s) => s.id === sid)?.title
      void addOutputsToShotGroup(sid, list, title)
    })
  }, [episodeOutputs, viewMode, shots, addOutputsToShotGroup])

  // ShotCard「在画布中定位」：切画布视图并轮询居中到对应组（节点就绪前重试）
  const pendingFocusShotRef = useRef<number | null>(null)
  const handleLocateShotOnCanvas = (shotId: number) => {
    setSelectedShotId(shotId)
    setViewMode('canvas')
    pendingFocusShotRef.current = shotId
  }
  useEffect(() => {
    if (viewMode !== 'canvas') return
    const sid = pendingFocusShotRef.current
    if (sid == null) return
    let tries = 0
    const timer = window.setInterval(() => {
      tries += 1
      if (canvasApiRef.current?.focusShotGroup(sid) || tries >= 20) {
        pendingFocusShotRef.current = null
        window.clearInterval(timer)
      }
    }, 300)
    return () => window.clearInterval(timer)
  }, [viewMode])

  // 提示词优化（返回结果，由 AgentPanel 回填输入框并写入聊天）
  const agentChatApi = async (payload: {
    prompt: string
    history: { question: string; answer: string }[]
    feedback?: string
    skills?: { name: string; category: string; promptFragment: string }[]
  }): Promise<AgentChatResult> => {
    const resp = await api<{ type: string; questions?: { question: string; options: string[] }[]; prompt?: string }>(
      '/api/workshop/agent-chat',
      {
        method: 'POST',
        body: JSON.stringify({
          prompt: payload.prompt,
          mediaType,
          mode: agentActiveChip,
          duration,
          aspectRatio,
          resolution,
          history: payload.history,
          feedback: payload.feedback || '',
          skills: payload.skills || [],
        }),
      },
    )
    if (resp?.type === 'questions' && Array.isArray(resp.questions) && resp.questions.length > 0) {
      return {
        type: 'questions',
        questions: resp.questions.map((q) => ({
          question: String(q.question || ''),
          options: Array.isArray(q.options) ? q.options.map((o) => String(o)) : [],
        })),
      }
    }
    return { type: 'optimized', prompt: String(resp?.prompt || '') }
  }

  const epMeta = currentEpisode
    ? EPISODE_STATUS_META[currentEpisode.status] || EPISODE_STATUS_META.PLANNING
    : null

  /* ============================ Render ============================ */

  return (
    <IconContext.Provider value={{ weight: 'bold', mirrored: false }}>
    <MotionConfig reducedMotion="user">
    <div
      style={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
      }}
    >
      {/* ===== Top bar (48px compact) ===== */}
      <motion.div
        initial={{ y: -8, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: durations.normal, ease: easeOut }}
        className="ed-glass ed-glass-topbar"
        style={{
          position: 'relative',
          height: 48,
          minHeight: 48,
          flexShrink: 0,
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: '0 16px',
          borderBottom: '1px solid var(--border-subtle)',
          // 画布切换下拉展开时抬到画布之上（画布选中节点 z=1000），避免被无限画布盖住
          zIndex: episodeDropdownOpen ? 1010 : 30,
        }}
      >
        <button
          className="btn btn-ghost"
          onClick={() => navigate(`/workshop/${projectId}?tab=episode`)}
          style={{ gap: 4, padding: '4px 8px', fontSize: 13, flexShrink: 0 }}
        >
          <ArrowLeft size={15} />
          返回
        </button>
        <span style={{ fontSize: 'var(--text-body)', color: 'var(--text-muted)', flexShrink: 0 }}>{project?.name || '项目'}</span>
        <div style={{ width: 1, height: 16, background: 'var(--border-default)', flexShrink: 0 }} />
        <div
          id="ep-trigger"
          className="ed-ep-trigger"
          style={{ width: 220, minWidth: 220 }}
          onClick={() => setEpisodeDropdownOpen(!episodeDropdownOpen)}
        >
          {epMeta && <span className={`ed-dot ${currentEpisode?.status === 'IN_PROGRESS' ? 'completed' : ''}`} style={{ width: 6, height: 6 }} />}
          <span
            style={{
              fontSize: 'var(--text-body)',
              fontWeight: 600,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              flex: 1,
              minWidth: 0,
            }}
          >
            {currentEpisode?.name || '画布详情'}
          </span>
          {epMeta && <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, flexShrink: 0 }}>{epMeta.label}</span>}
          <ChevronDown
            size={13}
            style={{
              color: 'var(--text-muted)',
              transform: episodeDropdownOpen ? 'rotate(180deg)' : 'rotate(0)',
              transition: 'transform 0.2s',
              flexShrink: 0,
            }}
          />
          {/* Dropdown menu - matches trigger width */}
          {episodeDropdownOpen && (
            <>
              <div
                style={{ position: 'fixed', inset: 0, zIndex: 99 }}
                onClick={() => setEpisodeDropdownOpen(false)}
              />
              <div
                style={{
                  position: 'absolute',
                  top: '100%',
                  left: 0,
                  right: 0,
                  marginTop: 5,
                  background: 'var(--bg-elevated, var(--bg-card))',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 16,
                  boxShadow: 'var(--shadow-modal)',
                  backdropFilter: 'blur(20px)',
                  WebkitBackdropFilter: 'blur(20px)',
                  zIndex: 100,
                  padding: 4,
                  maxHeight: 320,
                  overflowY: 'auto',
                }}
              >
                {(episodes || []).map((ep) => {
                  const m = EPISODE_STATUS_META[ep.status] || EPISODE_STATUS_META.PLANNING
                  const isActive = String(ep.id) === String(eid)
                  return (
                    <div
                      key={ep.id}
                      className="ed-episode-dropdown-item"
                      style={{
                        padding: '8px 12px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        cursor: 'pointer',
                        background: isActive ? 'var(--accent-light)' : 'transparent',
                        borderRadius: 12,
                        fontSize: 13,
                        transition: 'background 120ms ease',
                      }}
                      onClick={() => {
                        setEpisodeDropdownOpen(false)
                        navigate(`/workshop/${projectId}/episodes/${ep.id}${viewMode === 'canvas' ? '?view=canvas' : ''}`)
                      }}
                    >
                      <span style={{ flex: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {ep.name || `第${ep.episodeNo ?? '?'}集`}
                      </span>
                      {isActive && (
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                      )}
                      <span className={m.tagClass} style={{ fontSize: 11, flexShrink: 0 }}>{m.label}</span>
                    </div>
                  )
                })}
              </div>
            </>
          )}
        </div>
        {/* 列表 / 画布 视图切换（分段控件，贴右侧预览按钮左侧） */}
        <div className="ed-tab-seg" style={{ position: 'relative', width: 'auto', flexShrink: 0, marginLeft: 'auto' }}>
          <button
            className={viewMode === 'list' ? 'active' : ''}
            onClick={() => {
              setStoryboardOpen(false)
              setViewMode('list')
            }}
            style={{ padding: '5px 12px', fontSize: 12 }}
          >
            {viewMode === 'list' && (
              <motion.div
                layoutId="topbar-viewmode-highlight"
                style={{ position: 'absolute', inset: 0, borderRadius: 9999, background: 'var(--accent)', boxShadow: '0 2px 8px rgba(139,92,246,0.3)', zIndex: -1 }}
                transition={{ type: 'spring', stiffness: 500, damping: 35 }}
              />
            )}
            <List size={13} />
            列表
          </button>
          <button
            className={viewMode === 'canvas' ? 'active' : ''}
            onClick={() => {
              setStoryboardOpen(false)
              setViewMode('canvas')
            }}
            style={{ padding: '5px 12px', fontSize: 12 }}
          >
            {viewMode === 'canvas' && (
              <motion.div
                layoutId="topbar-viewmode-highlight"
                style={{ position: 'absolute', inset: 0, borderRadius: 9999, background: 'var(--accent)', boxShadow: '0 2px 8px rgba(139,92,246,0.3)', zIndex: -1 }}
                transition={{ type: 'spring', stiffness: 500, damping: 35 }}
              />
            )}
            <LayoutGrid size={13} />
            画布
          </button>
        </div>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexShrink: 0 }}>
          <motion.button
            className="ed-topbar-btn"
            onClick={() => {
              setStoryboardOpen((v) => !v)
              setViewMode('list')
            }}
            whileHover={{ scale: 1.04 }}
            whileTap={{ scale: 0.97 }}
            transition={springSnappy}
            title="分镜详情：左侧剧本正文，右侧镜头列表，便于快速阅览剧情与分镜逻辑"
            style={
              storyboardOpen
                ? { color: 'var(--accent)', background: 'var(--accent-light)' }
                : undefined
            }
          >
            <Table2 size={14} />
            <span>分镜详情</span>
          </motion.button>
          <motion.button
            className="ed-topbar-btn"
            onClick={() =>
              navigate(
                '/workshop/' + projectId + '/episodes/' + eid + '/director' + (selectedShotId ? '?shotId=' + selectedShotId : ''),
              )
            }
            whileHover={{ scale: 1.04 }}
            whileTap={{ scale: 0.97 }}
            transition={springSnappy}
            title="3D导演台：搭建场景精准构图"
          >
            <Box size={14} />
            <span>3D导演台</span>
          </motion.button>
          <motion.button
            className="ed-topbar-btn"
            onClick={() => setEpisodeTimelineOpen(true)}
            whileHover={{ scale: 1.04 }}
            whileTap={{ scale: 0.97 }}
            transition={springSnappy}
            title="剧集剪辑台：预览 + 时间线"
          >
            <Scissors size={14} />
            <span>剪辑台</span>
          </motion.button>
        </div>
      </motion.div>

      {/* AI 拆分镜持久状态条 */}
      {splitStoryboardActive && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '8px 16px',
            background: 'var(--accent-light)',
            borderBottom: '1px solid var(--border-default)',
            fontSize: 13,
            color: 'var(--text-primary)',
          }}
        >
          <Spinner size="sm" />
          <span style={{ flex: 1 }}>AI 拆分镜进行中…分镜将陆续生成，请勿离开</span>
          <button
            className="btn btn-secondary"
            style={{ height: 28, padding: '0 12px', fontSize: 12 }}
            disabled={cancellingSplit}
            onClick={async () => {
              const target = (splitJob || []).find(
                (j: any) => j.type === 'SPLIT_STORYBOARD' && (j.status === 'PENDING' || j.status === 'RUNNING'),
              )
              if (!target) return
              const ok = await feedback.confirm({
                title: '取消拆分',
                message: '确认取消本次 AI 拆分镜？已生成的分镜会保留，未开始的将不再生成。',
              })
              if (!ok) return
              setCancellingSplit(true)
              try {
                await api(`/api/workshop/jobs/${target.id}/cancel`, { method: 'POST' })
                queryClient.invalidateQueries({ queryKey: ['episode-split-job', eid] })
                queryClient.invalidateQueries({ queryKey: ['episode-shots', eid] })
              } catch (err: any) {
                feedback.error(err?.message || '取消失败')
              } finally {
                setCancellingSplit(false)
              }
            }}
          >
            {cancellingSplit ? '取消中…' : '取消拆分'}
          </button>
        </div>
      )}

      {/* ===== 分镜计划弹窗 ===== */}
      <AnimatePresence>
      {showSplitModal && (
        <motion.div
          className="modal-overlay"
          initial={{ opacity: 0, backdropFilter: 'blur(0px)' }}
          animate={{ opacity: 1, backdropFilter: 'blur(8px)' }}
          exit={{ opacity: 0, backdropFilter: 'blur(0px)' }}
          transition={{ duration: 0.3, ease: easeOut }}
          onClick={(e) => {
            if (e.target === e.currentTarget && !splitPlanLoading && !splitPlanConfirming) {
              setShowSplitModal(false)
            }
          }}
        >
          <motion.div
            className="modal"
            initial={{ opacity: 0, scale: 0.92, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={{ type: 'spring', stiffness: 300, damping: 25, mass: 0.8 }}
            style={{ width: 'min(680px, 92vw)', maxHeight: '80vh', display: 'flex', flexDirection: 'column' }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div
              style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                padding: '16px 20px', borderBottom: '1px solid var(--border-default)',
              }}
            >
              <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>
                {splitPlanLoading ? 'AI 正在生成拆分计划…' : splitPlanConfirming ? '正在生成全部分镜…' : '确认分镜计划'}
              </h3>
              <button
                className="btn btn-ghost"
                style={{ padding: 4 }}
                onClick={() => {
                  if (!splitPlanLoading && !splitPlanConfirming) {
                    setShowSplitModal(false)
                    setSplitPlan([])
                  }
                }}
                disabled={splitPlanLoading || splitPlanConfirming}
              >
                <X size={18} />
              </button>
            </div>
            {/* Phase 4 顶部提示：N22 超 8000 字截断 + N45 追加不覆盖 */}
            {splitSourceRef.current.text.length >= 8000 && (
              <div style={{ padding: '10px 20px 0', fontSize: 12, color: 'var(--text-muted)' }}>
                仅基于前 8000 字拆分，长文请先分段
              </div>
            )}
            {!splitPlanLoading && !splitPlanConfirming && shots.length > 0 && (
              <div style={{ padding: '10px 20px 0', fontSize: 12, color: 'var(--text-muted)' }}>
                列表已有 {shots.length} 条，拆完新增 {splitPlan.length} 条，旧分镜与登记关系保持不变
              </div>
            )}

            {/* Body */}
            {splitPlanLoading ? (
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16, padding: 48 }}>
                <Spinner size="lg" />
                <span style={{ fontSize: 14, color: 'var(--text-secondary)' }}>
                  AI 正在分析剧本，生成分镜计划…
                </span>
              </div>
            ) : splitPlanConfirming ? (
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16, padding: 48 }}>
                <Spinner size="lg" />
                <span style={{ fontSize: 14, color: 'var(--text-secondary)' }}>
                  正在为 {splitPlan.length} 个分镜生成完整内容…
                </span>
              </div>
            ) : (
              <>
                <div
                  style={{
                    flex: 1, overflowY: 'auto', padding: 16,
                    display: 'flex', flexDirection: 'column', gap: 8,
                  }}
                >
                  {splitPlan.map((item, idx) => (
                    <div
                      key={idx}
                      style={{
                        display: 'flex', alignItems: 'center', gap: 8,
                        padding: '10px 12px',
                        background: 'var(--bg-secondary)',
                        borderRadius: 6,
                        border: '1px solid var(--border-default)',
                      }}
                    >
                      <span
                        style={{
                          width: 24, height: 24, borderRadius: '50%',
                          background: 'var(--accent)', color: '#fff',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          fontSize: 12, fontWeight: 600, flexShrink: 0,
                        }}
                      >
                        {idx + 1}
                      </span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <input
                          value={item.title}
                          onChange={(e) => {
                            const next = [...splitPlan]
                            next[idx] = { ...next[idx], title: e.target.value }
                            setSplitPlan(next)
                          }}
                          style={{
                            width: '100%', border: 'none', background: 'transparent',
                            fontSize: 14, fontWeight: 600, outline: 'none',
                            color: 'var(--text-primary)',
                          }}
                        />
                        {item.summary && (
                          <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                            {item.summary}
                          </div>
                        )}
                      </div>
                      <button
                        className="btn btn-ghost"
                        style={{ padding: 4, color: 'var(--danger)', flexShrink: 0 }}
                        onClick={() => {
                          setSplitPlan(splitPlan.filter((_, i) => i !== idx))
                        }}
                        title="删除此分镜"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                  {splitPlan.length === 0 && (
                    <div style={{ textAlign: 'center', padding: 32, color: 'var(--text-secondary)', fontSize: 13 }}>
                      没有分镜，请关闭后重新生成计划
                    </div>
                  )}
                </div>

                {/* Footer */}
                <div
                  style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    padding: '12px 20px', borderTop: '1px solid var(--border-default)',
                  }}
                >
                  <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                    共 {splitPlan.length} 个分镜
                  </span>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      className="btn btn-secondary"
                      onClick={() => {
                        setShowSplitModal(false)
                        setSplitPlan([])
                      }}
                    >
                      取消
                    </button>
                    <button
                      className="btn btn-primary"
                      disabled={splitPlan.length === 0 || confirmSplitMutation.isPending}
                      onClick={() => {
                        setSplitPlanConfirming(true)
                        confirmSplitMutation.mutate(splitPlan)
                      }}
                    >
                      {confirmSplitMutation.isPending ? (
                        <><Spinner size="sm" /> 提交中…</>
                      ) : (
                        '确认生成全部'
                      )}
                    </button>
                  </div>
                </div>
              </>
            )}
          </motion.div>
        </motion.div>
      )}
      </AnimatePresence>

      {/* ===== Three columns ===== */}
      <div className="ed-workspace" style={{ flex: 1, display: 'flex', minHeight: 0, overflow: 'hidden', position: 'relative' }}>
        {viewMode === 'canvas' ? (
          /* 画布模式（Phase 4：画布即真相）——生成/定稿/成片全部画布内闭环 */
          <CanvasWorkspace
            ref={canvasApiRef}
            defaultProjectId={`episode-${eid}`}
            defaultProjectTitle={currentEpisode?.name || '画布'}
            projectId={projectId ? Number(projectId) : undefined}
            aspectRatio={project?.aspectRatio === 'RATIO_9_16' ? '9:16' : '16:9'}
            onActiveNodeChange={setActiveCanvasNode}
            onOpenAgentPanel={() => setGenPanelCollapsed(false)}
            shots={shots}
            onSplitStoryboard={handleCanvasSplitFromText}
            onDeleteShotUnregister={handleCanvasDeleteShotUnregister}
            onOpenShotInList={handleCanvasOpenShotInList}
            onRenameShotTitle={handleCanvasRenameShotTitle}
            onUpdateShotDescription={(shotId, description) => {
              /* 画布分镜稿 → Shot.description（画布侧已防抖，这里直接提交并刷新列表） */
              updateShotMutation.mutate({ id: shotId, description })
            }}
            composeResolution={composeResolution}
            onComposeResolutionChange={setComposeResolution}
            onCreateCanvas={() => void handleCanvasCreateCanvas()}
            onDeleteCanvas={(episodeId, title) => void handleCanvasDeleteCanvas(episodeId, title)}
            onToast={(msg, type) => setToast({ msg, type: type || 'info' })}
          />
        ) : (
        <>
        {/* ---------- Left: shot list ---------- */}
        {/* 宽度直接切换，不做逐帧动画：避免与中间画布/内容重排叠加产生抖动 */}
        <motion.aside
          initial={{ x: -20, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          transition={{ duration: durations.normal, ease: easeOut }}
          className="ed-glass ed-glass-panel"
          style={{
            width: shotListCollapsed ? 8 : 272,
            flexShrink: 0,
            borderRight: '1px solid rgba(255,255,255,0.08)',
            display: storyboardOpen ? 'none' : 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            position: 'relative',
          }}
        >
          {shotListCollapsed ? (
            <div style={{ width: 8, height: '100%', flexShrink: 0 }} />
          ) : (
          <>
          <div
            style={{
              padding: '10px 12px',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              borderBottom: '1px solid rgba(255,255,255,0.08)',
              flexShrink: 0,
            }}
          >
            {/* 列表入口：画布右键仍是主路径，这里提供列表侧可达入口 */}
            <button
              className="ed-btn-quiet"
              data-tour="split-shots"
              onClick={handleListSplit}
              disabled={splitStoryboardActive}
              title="从当前集画布的文本正文拆分分镜"
              style={{ flex: 1 }}
            >
              <Sparkles size={14} />
              {splitStoryboardActive ? '拆分中…' : 'AI 拆分镜'}
            </button>
            <button
              className={`ed-btn-quiet${batchMode ? ' danger' : ''}`}
              onClick={() => setBatchMode(!batchMode)}
              style={{ flex: 1 }}
            >
              {batchMode ? <X size={14} /> : <Trash2 size={14} />}
              {batchMode ? '完成' : '批量管理'}
            </button>
          </div>

          <motion.div ref={leftScrollRef} style={{ flex: 1, overflowY: 'auto', padding: 8, maskImage: leftMask, WebkitMaskImage: leftMask }}>
            {/* Top placeholder: 新增分镜 (normal) / 全选 (batch mode) */}
            {batchMode ? (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                  padding: '10px 14px',
                  marginBottom: 6,
                  borderRadius: 'var(--radius-card)',
                  background: 'var(--bg-card)',
                  border: '1px solid var(--accent)',
                  transition: 'var(--transition)',
                  color: 'var(--accent)',
                  fontSize: 13,
                  fontWeight: 600,
                }}
              >
                <div
                  onClick={() => {
                    const allIds = shots.slice().sort((a, b) => a.sortOrder - b.sortOrder).map((s) => s.id)
                    setSelectedBatchIds(
                      selectedBatchIds.length === allIds.length ? [] : allIds
                    )
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 6,
                    cursor: 'pointer',
                  }}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <CheckSquare size={15} />
                    {selectedBatchIds.length === shots.length && shots.length > 0 ? '取消全选' : '全选'}
                  </span>
                  {selectedBatchIds.length > 0 && (
                    <button
                      className="btn btn-danger"
                      style={{ height: 28, fontSize: 12, gap: 4 }}
                      onClick={(e) => {
                        e.stopPropagation()
                        deleteBatchMutation.mutate(selectedBatchIds)
                      }}
                      disabled={deleteBatchMutation.isPending || batchGenRunning}
                    >
                      {deleteBatchMutation.isPending ? (
                        <Spinner size="sm" />
                      ) : (
                        <Trash2 size={12} />
                      )}
                      删除({selectedBatchIds.length})
                    </button>
                  )}
                </div>
                {selectedBatchIds.length > 0 && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      flexWrap: 'wrap',
                      paddingTop: 8,
                      borderTop: '1px dashed var(--border-subtle)',
                    }}
                  >
                    <button
                      className="btn btn-primary"
                      style={{ height: 28, fontSize: 12, gap: 4 }}
                      onClick={(e) => {
                        e.stopPropagation()
                        void handleBatchGenerate('image')
                      }}
                      disabled={batchGenRunning || deleteBatchMutation.isPending}
                    >
                      {batchGenRunning ? <Spinner size="sm" /> : <ImageIcon size={12} />}
                      批量画面({selectedBatchIds.length})
                    </button>
                    <button
                      className="btn btn-ghost"
                      style={{ height: 28, fontSize: 12, gap: 4 }}
                      onClick={(e) => {
                        e.stopPropagation()
                        void handleBatchGenerate('video')
                      }}
                      disabled={batchGenRunning || deleteBatchMutation.isPending}
                    >
                      <Video size={12} />
                      批量视频
                    </button>
                    {batchGenRunning && (
                      <span style={{ fontSize: 12, color: 'var(--text-muted)', marginLeft: 'auto' }}>
                        生成中 {batchGenProgress.done}/{batchGenProgress.total}
                      </span>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div
                onClick={() => createShotMutation.mutate()}
                className="ed-add-tile"
                style={{ opacity: createShotMutation.isPending ? 0.6 : 1 }}
              >
                {createShotMutation.isPending && <Spinner size="sm" />}
                新增分镜
              </div>
            )}

            {shotsLoading ? (
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'center',
                  padding: '40px 0',
                  color: 'var(--text-muted)',
                }}
              >
                <Spinner />
              </div>
            ) : shots.length === 0 && !shotsLoading ? (
              <div
                style={{
                  padding: '32px 12px',
                  textAlign: 'center',
                  color: 'var(--text-muted)',
                  fontSize: 13,
                }}
              >
                暂无分镜，点击上方「AI 拆分镜」或「新增分镜」开始
              </div>
            ) : (
              <LayoutGroup id="shot-list">
              <StaggerContainer style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
              {shots
                .slice()
                .sort((a, b) => a.sortOrder - b.sortOrder)
                .map((shot, idx) => {
                  const selected = shot.id === selectedShotId
                  const meta = SHOT_STATUS_META[shot.status] || SHOT_STATUS_META.DRAFT
                  return (
                    <StaggerItem key={shot.id}>
                    <ShotCard
                      shot={shot}
                      index={idx + 1}
                      selected={selected}
                      meta={meta}
                      menuOpen={menuOpenId === shot.id}
                      onMenuToggle={() =>
                        setMenuOpenId(menuOpenId === shot.id ? null : shot.id)
                      }
                      onSelect={() => {
                        if (batchMode) {
                          setSelectedBatchIds((prev) =>
                            prev.includes(shot.id)
                              ? prev.filter((id) => id !== shot.id)
                              : [...prev, shot.id]
                          )
                        } else {
                          setSelectedShotId(shot.id)
                        }
                      }}
                      onCopy={() => handleCopyShot(shot)}
                      onLocateOnCanvas={() => {
                        setMenuOpenId(null)
                        handleLocateShotOnCanvas(shot.id)
                      }}
                      onDelete={() => deleteShotMutation.mutate(shot.id)}
                      onMoveUp={() => handleMove(shot, -1)}
                      onMoveDown={() => handleMove(shot, 1)}
                      isFirst={idx === 0}
                      isLast={idx === shots.length - 1}
                      deleting={
                        deleteShotMutation.isPending &&
                        deleteShotMutation.variables === shot.id
                      }
                      batchMode={batchMode}
                      selectedBatch={selectedBatchIds.includes(shot.id)}
                      genFailedType={failedGenShots[shot.id]}
                      retrying={retryingShotId === shot.id}
                      onRetryGenerate={() => void handleRetryShot(shot)}
                      onRename={(title) => {
                        updateShotMutation.mutate(
                          { id: shot.id, title },
                          {
                            onSuccess: () => {
                              queryClient.invalidateQueries({ queryKey: ['episode-shots', eid] })
                              setToast({ msg: '分镜已重命名', type: 'success' })
                            },
                            onError: (err: unknown) => {
                              const msg = err instanceof Error ? err.message : '重命名失败'
                              setToast({ msg, type: 'error' })
                            },
                          },
                        )
                      }}
                    />
                    </StaggerItem>
                  )
                })}
              </StaggerContainer>
              </LayoutGroup>
            )}
          </motion.div>
          </>
          )}
        </motion.aside>

        {/* 左侧面板边缘凸起手柄 —— 展开态收起 / 收起态展开 */}
        {!storyboardOpen && (shotListCollapsed ? (
          <div
            style={{ position: 'absolute', left: 0, top: 0, width: 28, height: '100%', zIndex: 45 }}
            onMouseEnter={() => setHoverExpandLeft(true)}
            onMouseLeave={() => setHoverExpandLeft(false)}
          >
            <motion.div
              animate={{ width: hoverExpandLeft ? 40 : 0, height: hoverExpandLeft ? 64 : 0, opacity: hoverExpandLeft ? 1 : 0 }}
              transition={{ duration: durations.normal, ease: easeOut }}
              onClick={() => setShotListCollapsed(false)}
              title="展开分镜列表"
              style={{
                position: 'absolute', left: 8, top: '50%', transform: 'translateY(-50%)',
                background: 'var(--bg-secondary)', cursor: 'pointer', overflow: 'hidden',
                borderTop: '1px solid rgba(255,255,255,0.1)', borderRight: '1px solid rgba(255,255,255,0.1)',
                borderBottom: '1px solid rgba(255,255,255,0.1)', borderRadius: '0 14px 14px 0',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                boxShadow: '4px 0 16px rgba(0,0,0,0.2)',
              }}
            >
              <motion.div animate={{ opacity: hoverExpandLeft ? 1 : 0, x: hoverExpandLeft ? 0 : -12 }} transition={{ duration: durations.normal, delay: 0.06 }}>
                <ChevronRight size={18} style={{ color: 'var(--text-secondary)' }} />
              </motion.div>
            </motion.div>
          </div>
        ) : (
          <div
            style={{ position: 'absolute', left: 258, top: 0, width: 52, height: '100%', zIndex: 45 }}
            onMouseEnter={() => setHoverCollapseLeft(true)}
            onMouseLeave={() => setHoverCollapseLeft(false)}
          >
            <motion.div
              animate={{ width: hoverCollapseLeft ? 40 : 4, height: hoverCollapseLeft ? 64 : 40 }}
              transition={{ duration: durations.normal, ease: easeOut }}
              onClick={() => setShotListCollapsed(true)}
              title="收起分镜列表"
              style={{
                position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)',
                background: 'var(--bg-secondary)', cursor: 'pointer', overflow: 'hidden',
                borderTop: '1px solid', borderRight: '1px solid', borderBottom: '1px solid',
                borderTopColor: hoverCollapseLeft ? 'rgba(255,255,255,0.1)' : 'transparent',
                borderRightColor: hoverCollapseLeft ? 'rgba(255,255,255,0.1)' : 'transparent',
                borderBottomColor: hoverCollapseLeft ? 'rgba(255,255,255,0.1)' : 'transparent',
                borderRadius: '0 14px 14px 0',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                boxShadow: hoverCollapseLeft ? '4px 0 16px rgba(0,0,0,0.2)' : 'none',
                transition: 'border-color 0.25s ease, box-shadow 0.25s ease',
              }}
            >
              <motion.div animate={{ opacity: hoverCollapseLeft ? 1 : 0, x: hoverCollapseLeft ? 0 : -12 }} transition={{ duration: durations.normal, delay: 0.06 }}>
                <ChevronLeft size={18} style={{ color: 'var(--text-secondary)' }} />
              </motion.div>
            </motion.div>
          </div>
        ))}

        {/* ---------- Middle: material canvas ---------- */}
        <motion.main
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: durations.normal, ease: easeOut, delay: 0.1 }}
          style={{
            flex: 1,
            minWidth: 0,
            background: 'var(--bg-primary)',
            borderRight: '1px solid rgba(255,255,255,0.08)',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            position: 'relative',
          }}
        >
          {/* status-reactive ambient glow (behind everything, transitions with shot status) */}
          <AnimatePresence>
            <motion.div
              key={selectedShot ? selectedShot.status : 'empty'}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: durations.normal, ease: easeOut }}
              aria-hidden
              style={{
                position: 'absolute',
                top: '-160px',
                left: '50%',
                translateX: '-50%',
                width: '780px',
                height: '560px',
                pointerEvents: 'none',
                zIndex: 0,
                background: `radial-gradient(circle at 50% 30%, ${selectedShot ? SHOT_STATUS_META[selectedShot.status].glow : 'rgba(139, 92, 246, 0.08)'} 0%, transparent 65%)`,
              }}
            />
          </AnimatePresence>

          {/* scroll progress bar */}
          <motion.div
            style={{
              position: 'absolute', top: 0, left: 0, right: 0, height: 2,
              background: 'var(--accent)', zIndex: 20,
              scaleX: progressWidth, transformOrigin: '0%',
              opacity: storyboardOpen ? 0 : scrollYProgress, // hide when at top / in storyboard mode
            }}
          />

          {storyboardOpen ? (
            <EpisodeStoryboardView
              shots={shots}
              projectId={projectId}
              scriptId={currentEpisode?.scriptId}
              episodeNo={currentEpisode?.episodeNo}
              episodeName={currentEpisode?.name}
            />
          ) : (
          <AnimatePresence mode="wait">
          <motion.div
            key={selectedShot?.id ?? 'empty'}
            ref={centerScrollRef}
            initial={{ opacity: 0, y: 8, scale: 0.985, filter: 'blur(6px)' }}
            animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
            exit={{ opacity: 0, y: -6, scale: 0.985, filter: 'blur(6px)' }}
            transition={{ duration: durations.normal, ease: easeOut }}
            style={{ flex: 1, overflowY: 'auto', padding: 20, position: 'relative', zIndex: 1, maskImage: centerMask, WebkitMaskImage: centerMask }}
          >
            {!selectedShot ? (
              <div className="ed-empty" style={{ height: '100%' }}>
                <div className="ed-empty-mark">◇</div>
                <div className="ed-eyebrow">Shot</div>
                <div style={{ fontSize: 'var(--text-body)', color: 'var(--text-secondary)', maxWidth: 300, lineHeight: 1.6 }}>
                  在左侧选择一个分镜，或回画布把组传入分镜列表
                </div>
              </div>
            ) : (
              <ShotDetailPanel
                shot={selectedShot}
                shotIndex={shots.slice().sort((a, b) => a.sortOrder - b.sortOrder).findIndex((s) => s.id === selectedShotId) + 1}
                groupNodes={listGroupNodes}
                aspectRatio={project?.aspectRatio === 'RATIO_9_16' ? '9:16' : '16:9'}
                shotMaterials={Array.isArray(shotAssetsRaw) ? shotAssetsRaw.filter((asset) => asset.fileRef) : []}
                onBindMaterials={() => setBindPickerOpen(true)}
                onPreviewMaterial={setPreviewMaterial}
                onRenameShotTitle={(title) => updateShotMutation.mutate({ id: selectedShot.id, title })}
                onToggleFinal={toggleMaterialFinal}
                onLocateOnCanvas={() => handleLocateShotOnCanvas(selectedShot.id)}
              />
            )}
          </motion.div>
          </AnimatePresence>
          )}
        </motion.main>
        </>
        )}

        {((viewMode === 'list' && !storyboardOpen) || viewMode === 'canvas') && (
        <>
        {/* ---------- Right: AI generation ---------- */}
        {/* 画布模式：悬浮在画布上的卡片；列表模式：贴边侧栏 */}
        <motion.aside
          initial={{ opacity: 0, x: viewMode === 'canvas' ? 24 : 20 }}
          animate={
            viewMode === 'canvas'
              ? { opacity: genPanelCollapsed ? 0 : 1, x: genPanelCollapsed ? 24 : 0, pointerEvents: genPanelCollapsed ? 'none' : 'auto' }
              : { opacity: 1, x: 0 }
          }
          transition={{ duration: durations.normal, ease: easeOut }}
          className="ed-glass ed-glass-panel"
          style={
            viewMode === 'canvas'
              ? {
                  position: 'absolute',
                  right: 16,
                  top: 16,
                  bottom: 16,
                  width: AGENT_PANEL_W,
                  zIndex: 40,
                  borderRadius: 16,
                  border: '1px solid rgba(255,255,255,0.1)',
                  boxShadow: '0 18px 50px rgba(0,0,0,0.4)',
                  display: 'flex',
                  flexDirection: 'column',
                  overflow: 'hidden',
                }
              : {
                  width: genPanelCollapsed ? 8 : AGENT_PANEL_W,
                  flexShrink: 0,
                  borderLeft: '1px solid rgba(255,255,255,0.08)',
                  display: 'flex',
                  flexDirection: 'column',
                  overflow: 'hidden',
                  position: 'relative',
                }
          }
        >
          {genPanelCollapsed && viewMode !== 'canvas' ? (
            <div style={{ width: 8, height: '100%', flexShrink: 0 }} />
          ) : (
          <>
          {/* 画布卡片模式：悬停卡片时左侧中间浮现收起图标（无边框裸图标） */}
          {viewMode === 'canvas' && (
            <button
              className="ed-agent-icon-btn collapse"
              onClick={() => setGenPanelCollapsed(true)}
              title="收起 Agent 卡片"
            >
              <ChevronRight size={16} />
            </button>
          )}
          <AgentPanel
            shotId={selectedShotId}
            shotTitle={selectedShot?.title}
            projectId={projectId}
            mediaType={mediaType}
            onMediaTypeChange={(t) => {
              setMediaType(t)
              // 切换类型时重置为该类型默认模型（真实 model ID）
              setModel(
                t === 'video'
                  ? DEFAULT_VIDEO_MODEL
                  : t === 'threed'
                    ? DEFAULT_THREED_MODEL
                    : imageMode === 'inpaint'
                      ? INPAINT_MODEL
                      : DEFAULT_IMAGE_MODEL
              )
            }}
            modeChips={agentModeChips}
            activeChip={agentActiveChip}
            onChipChange={handleAgentChipChange}
            refAssets={canvasRefAssets}
            slotMode={agentSlotMode}
            onOpenPicker={openAssetPicker}
            onRemoveRef={removeCanvasRef}
            onDropOutput={handleDropCanvasOutput}
            onDropCanvasRef={handleDropCanvasRef}
            inpaint={
              mediaType === 'image' && imageMode === 'inpaint'
                ? {
                    imageUrl: editOutput ? assetUrl(editOutput.fileRef) : undefined,
                    hasImage: !!editOutput,
                    onSelectImage: () => {
                      setModalEditMode(true)
                      setSlotPickerIndex(null)
                      setModalSelectedIds([])
                      setShowAssetModal(true)
                    },
                    onRemoveImage: () => {
                      setEditOutputId(null)
                      setEditOutputOverride(null)
                      setEditBox(null)
                      setEditCoords(null)
                    },
                    onCrop: () => {
                      setCropBox(null)
                      setShowCropModal(true)
                    },
                    hasCoords: !!editCoords,
                  }
                : undefined
            }
            prompt={prompt}
            onPromptChange={setPrompt}
            promptLabel={mediaType === 'image' && imageMode === 'inpaint' ? '编辑指令' : '提示词'}
            promptPlaceholder={
              mediaType === 'image' && imageMode === 'inpaint'
                ? '输入编辑指令，如：将背景替换为花园、把手中的剑换成法杖…'
                : mediaType === 'threed'
                  ? '请描述要生成的单个主体（如角色、建筑、道具等的外观）'
                  : viewMode === 'canvas'
                    ? '输入提示词；选中画布节点 = 生成到该节点，未选中 = 新建节点'
                    : '自动承接分镜稿文案，可继续补充细节…'
            }
            onExpandPrompt={() => setShowPromptExpand(true)}
            agentChat={agentChatApi}
            model={model}
            onModelChange={setModel}
            lockedModel={mediaType === 'image' && imageMode === 'inpaint' && inpaintAvailable ? INPAINT_MODEL : undefined}
            aspectRatio={aspectRatio}
            onAspectRatioChange={setAspectRatio}
            resolution={resolution}
            onResolutionChange={setResolution}
            resolutionOptions={resolutionOptions}
            refLimit={currentMaxImages > 0 ? currentMaxImages : undefined}
            duration={duration}
            onDurationChange={setDuration}
            count={count}
            onCountChange={setCount}
            seed={seed}
            onSeedChange={setSeed}
            threedParams={
              mediaType === 'threed'
                ? {
                    genType: threedGenType,
                    onGenTypeChange: setThreedGenType,
                    enablePBR: threedEnablePBR,
                    onEnablePBRChange: setThreedEnablePBR,
                    faceCount: threedFaceCount,
                    onFaceCountChange: setThreedFaceCount,
                    polygonType: threedPolygonType,
                    onPolygonTypeChange: setThreedPolygonType,
                    resultFormat: threedResultFormat,
                    onResultFormatChange: setThreedResultFormat,
                  }
                : undefined
            }
            onGenerate={handleGenerate}
            generating={generating}
            genJobId={genJobId}
            lastGenOutcome={lastGenOutcome}
            tokenEstimate={tokenEstimate}
            creditBalance={creditOverview?.balance ?? null}
            outputs={outputList}
            onPreviewOutput={(id) => {
              const o = outputList.find((x) => x.id === id)
              if (o) setPreviewOutput(o)
            }}
            onToast={(msg, type) => setToast({ msg, type })}
          />

          </>
          )}
        </motion.aside>

        {/* 右侧面板边缘凸起手柄 -- 展开态收起 / 收起态展开（画布卡片模式用裸图标样式） */}
        {genPanelCollapsed ? (
          viewMode === 'canvas' ? (
            /* 画布卡片收起态：右缘悬停浮现展开图标 */
            <div className="ed-card-expand-zone" style={{ position: 'absolute', right: 0, top: 0, width: 44, height: '100%', zIndex: 45 }}>
              <button
                className="ed-agent-icon-btn expand"
                style={{ left: 'auto', right: 8 }}
                onClick={() => setGenPanelCollapsed(false)}
                title="展开 Agent 卡片"
              >
                <ChevronLeft size={16} />
              </button>
            </div>
          ) : (
          <div
            style={{ position: 'absolute', right: 0, top: 0, width: 28, height: '100%', zIndex: 45 }}
            onMouseEnter={() => setHoverExpandRight(true)}
            onMouseLeave={() => setHoverExpandRight(false)}
          >
            <motion.div
              animate={{ width: hoverExpandRight ? 40 : 0, height: hoverExpandRight ? 64 : 0, opacity: hoverExpandRight ? 1 : 0 }}
              transition={{ duration: durations.normal, ease: easeOut }}
              onClick={() => setGenPanelCollapsed(false)}
              title="展开 AI 生成区"
              style={{
                position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)',
                background: 'var(--bg-secondary)', cursor: 'pointer', overflow: 'hidden',
                borderTop: '1px solid rgba(255,255,255,0.1)', borderLeft: '1px solid rgba(255,255,255,0.1)',
                borderBottom: '1px solid rgba(255,255,255,0.1)', borderRadius: '14px 0 0 14px',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                boxShadow: '-4px 0 16px rgba(0,0,0,0.2)',
              }}
            >
              <motion.div animate={{ opacity: hoverExpandRight ? 1 : 0, x: hoverExpandRight ? 0 : 12 }} transition={{ duration: durations.normal, delay: 0.06 }}>
                <ChevronLeft size={18} style={{ color: 'var(--text-secondary)' }} />
              </motion.div>
            </motion.div>
          </div>
          )
        ) : viewMode !== 'canvas' ? (
          <div
            style={{ position: 'absolute', right: AGENT_PANEL_W - 16, top: 0, width: 52, height: '100%', zIndex: 45 }}
            onMouseEnter={() => setHoverCollapseRight(true)}
            onMouseLeave={() => setHoverCollapseRight(false)}
          >
            <motion.div
              animate={{ width: hoverCollapseRight ? 40 : 4, height: hoverCollapseRight ? 64 : 40 }}
              transition={{ duration: durations.normal, ease: easeOut }}
              onClick={() => setGenPanelCollapsed(true)}
              title="收起 AI 生成区"
              style={{
                position: 'absolute', right: 14, top: '50%', transform: 'translateY(-50%)',
                background: 'var(--bg-secondary)', cursor: 'pointer', overflow: 'hidden',
                borderTop: '1px solid', borderLeft: '1px solid', borderBottom: '1px solid',
                borderTopColor: hoverCollapseRight ? 'rgba(255,255,255,0.1)' : 'transparent',
                borderLeftColor: hoverCollapseRight ? 'rgba(255,255,255,0.1)' : 'transparent',
                borderBottomColor: hoverCollapseRight ? 'rgba(255,255,255,0.1)' : 'transparent',
                borderRadius: '14px 0 0 14px',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                boxShadow: hoverCollapseRight ? '-4px 0 16px rgba(0,0,0,0.2)' : 'none',
                transition: 'border-color 0.25s ease, box-shadow 0.25s ease',
              }}
            >
              <motion.div animate={{ opacity: hoverCollapseRight ? 1 : 0, x: hoverCollapseRight ? 0 : 12 }} transition={{ duration: durations.normal, delay: 0.06 }}>
                <ChevronRight size={18} style={{ color: 'var(--text-secondary)' }} />
              </motion.div>
            </motion.div>
          </div>
        ) : null}
        </>
        )}
      </div>

      {/* 配音字幕抽屉：分镜配音 / 字幕轨，从剪辑台 A1 / S1 轨打开 */}
      <ProfessionalDrawer
        open={professionalOpen && !!projectId && !!eid}
        onClose={() => {
          setProfessionalOpen(false)
          queryClient.invalidateQueries({ queryKey: ['tl-voice-over', eid] })
          queryClient.invalidateQueries({ queryKey: ['tl-subtitles', eid] })
          queryClient.invalidateQueries({ queryKey: ['tl-srt', eid] })
        }}
        projectId={projectId || ''}
        episodeId={eid || ''}
        episodeName={currentEpisode?.name || '画布详情'}
        onToast={(msg, type) => setToast({ msg, type: type || 'info' })}
      />

      {/* 分镜素材区：从素材库绑定素材到当前分镜 */}
      <CanvasContentPicker
        open={bindPickerOpen}
        accept="any"
        multiple
        assetOnly
        projectId={projectId ? Number(projectId) : undefined}
        shotId={selectedShotId ?? undefined}
        title="绑定素材到本镜"
        onClose={() => setBindPickerOpen(false)}
        onPick={(items) => void bindMaterialsToShot(items)}
      />

      {/* 分镜素材预览：图片大图 / 视频·音频播放，并显示来源信息 */}
      {previewMaterial &&
        createPortal(
          <CanvasLightbox
            target={{
              kind: assetPreviewKind(previewMaterial),
              src: assetUrl(previewMaterial.fileRef) || '',
              title: previewMaterial.name,
              subtitle: [
                assetSourceText(previewMaterial),
                `素材 ID：${previewMaterial.id}`,
                ...(assetTagList(previewMaterial.tags).length ? [`标签：${assetTagList(previewMaterial.tags).join('、')}`] : []),
              ].join(' · '),
            }}
            onClose={() => setPreviewMaterial(null)}
          />,
          document.body,
        )}

      {/* toast */}
      <AnimatePresence>
      {toast && (
        <motion.div
          className="toast"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 20 }}
          transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            borderColor:
              toast.type === 'error' ? 'rgba(239,68,68,0.5)' : 'rgba(34,197,94,0.5)',
          }}
        >
          {toast.type === 'error' ? (
            <AlertCircle size={16} color="var(--error)" />
          ) : (
            <Check size={16} color="var(--success)" />
          )}
          {toast.msg}
        </motion.div>
      )}
      </AnimatePresence>

      {/* 3D 模型生成弹窗 */}
      <AnimatePresence>
      {threedModalStep !== 'closed' && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={() => {
            // 生成中不允许点击外部关闭
            if (threedModalStep === 'generating') return
            setThreedModalStep('closed')
          }}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1000,
            background: 'rgba(0,0,0,0.6)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            backdropFilter: 'blur(4px)',
          }}
        >
          <motion.div
            onClick={(e) => e.stopPropagation()}
            initial={{ scale: 0.92, opacity: 0, y: 20 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.92, opacity: 0, y: 20 }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
            style={{
              width: '440px',
              maxWidth: '90vw',
              background: 'var(--bg-secondary)',
              border: '1px solid rgba(255,255,255,0.1)',
              borderRadius: 16,
              overflow: 'hidden',
              boxShadow: '0 24px 80px rgba(0,0,0,0.4)',
            }}
          >
            {/* 弹窗头部 */}
            <div style={{
              padding: '20px 24px 16px',
              borderBottom: '1px solid rgba(255,255,255,0.06)',
              display: 'flex',
              alignItems: 'center',
              gap: 10,
            }}>
              <Box size={18} color="var(--accent)" />
              <span style={{ fontSize: 16, fontWeight: 600 }}>
                {threedModalStep === 'generating' ? '3D模型生成中' : '3D模型已生成'}
              </span>
              {threedModalStep === 'preview' && (
                <button
                  onClick={() => setThreedModalStep('closed')}
                  style={{ marginLeft: 'auto', background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: 4, display: 'flex' }}
                >
                  <X size={16} />
                </button>
              )}
            </div>

            {/* 弹窗内容 */}
            <div style={{ padding: '24px' }}>
              {threedModalStep === 'generating' && (
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 20, padding: '20px 0' }}>
                  <div style={{
                    width: 64, height: 64, borderRadius: '50%',
                    background: 'rgba(139,92,246,0.12)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                  }}>
                    <Loader2 size={28} className="animate-spin" style={{ animation: 'spin 1.5s linear infinite' }} color="var(--accent)" />
                  </div>
                  <div style={{ textAlign: 'center' }}>
                    <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 6 }}>正在生成3D模型...</div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>混元3D正在建模，预计需要1-5分钟</div>
                  </div>
                  {/* 进度条 */}
                  <div style={{ width: '100%', maxWidth: 320 }}>
                    <div style={{
                      height: 6, borderRadius: 3,
                      background: 'rgba(255,255,255,0.08)',
                      overflow: 'hidden',
                    }}>
                      <div style={{
                        height: '100%',
                        width: `${Math.min(threedProgress, 95)}%`,
                        borderRadius: 3,
                        background: 'linear-gradient(90deg, var(--accent), #a78bfa)',
                        transition: 'width 0.8s ease',
                      }} />
                    </div>
                    <div style={{ textAlign: 'center', fontSize: 11, color: 'var(--text-muted)', marginTop: 6 }}>
                      {Math.min(Math.round(threedProgress), 95)}%
                    </div>
                  </div>
                </div>
              )}

              {threedModalStep === 'preview' && threedResult && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  {/* 预览图 */}
                  <div style={{
                    width: '100%',
                    aspectRatio: '1',
                    borderRadius: 12,
                    overflow: 'hidden',
                    background: 'var(--bg-tertiary)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    border: '1px solid rgba(255,255,255,0.06)',
                  }}>
                    {threedResult.thumbnailRef ? (
                      <img
                        src={`/api/files/${threedResult.thumbnailRef}`}
                        alt={threedResult.name}
                        style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                      />
                    ) : (
                      <div style={{ color: 'var(--text-muted)', fontSize: 13, textAlign: 'center' }}>
                        <Box size={48} style={{ opacity: 0.3, marginBottom: 8 }} />
                        <div>暂无预览图</div>
                      </div>
                    )}
                  </div>
                  {/* 模型名称 */}
                  <div style={{ fontSize: 14, fontWeight: 600, textAlign: 'center' }}>
                    {threedResult.name}
                  </div>
                  {/* 操作按钮（Phase 4：参考条不再绑定分镜素材；模型已入库，直接预览/进导演台） */}
                  <div style={{ display: 'flex', gap: 10 }}>
                    <button
                      onClick={() => {
                        setToast({ msg: '模型已生成并入库', type: 'success' })
                        setThreedModalStep('closed')
                      }}
                      style={{
                        flex: 1, padding: '10px 0', borderRadius: 8,
                        border: '1px solid rgba(255,255,255,0.12)',
                        background: 'var(--bg-tertiary)',
                        color: 'var(--text-primary)',
                        fontSize: 13, fontWeight: 600, cursor: 'pointer',
                        display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                      }}
                    >
                      <Check size={14} /> 完成
                    </button>
                    <button
                      onClick={() => {
                        setThreedModalStep('closed')
                        navigate(`/workshop/${projectId}/episodes/${eid}/director?modelAssetId=${threedResult.assetId}`)
                      }}
                      style={{
                        flex: 1, padding: '10px 0', borderRadius: 8,
                        border: 'none',
                        background: 'linear-gradient(135deg, var(--accent), #7c3aed)',
                        color: '#fff',
                        fontSize: 13, fontWeight: 600, cursor: 'pointer',
                        display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                      }}
                    >
                      <Box size={14} /> 进入导演台
                    </button>
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
      </AnimatePresence>

      {/* 提示词放大编辑弹窗 */}
      <AnimatePresence>
      {showPromptExpand && (
        <motion.div
          onClick={() => setShowPromptExpand(false)}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1000,
            background: 'rgba(0,0,0,0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '70%',
              height: '80%',
              background: 'var(--bg-primary)',
              borderRadius: 'var(--radius-card)',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '12px 16px',
                borderBottom: '1px solid var(--border-default)',
              }}
            >
              <span style={{ fontSize: 14, fontWeight: 600 }}>编辑提示词</span>
              <button
                onClick={() => setShowPromptExpand(false)}
                style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: 4 }}
              >
                <X size={18} />
              </button>
            </div>
            <textarea
              className="textarea"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              autoFocus
              style={{
                flex: 1,
                width: '100%',
                padding: 16,
                fontSize: 14,
                lineHeight: 1.7,
                border: 'none',
                outline: 'none',
                resize: 'none',
              }}
            />
          </div>
        </motion.div>
      )}
      </AnimatePresence>

      {/* 素材选择弹窗：本项目画布内容 / 分镜产物 */}
      <AnimatePresence>
      {showAssetModal && (
        <motion.div
          onClick={() => setShowAssetModal(false)}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 200,
            background: 'rgba(0,0,0,0.6)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: 720,
              maxWidth: '92vw',
              maxHeight: '80vh',
              background: 'var(--bg-elevated, #1e1e24)',
              borderRadius: 'var(--radius-card, 12px)',
              border: '1px solid var(--border-default, #333)',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '0 8px 32px rgba(0,0,0,0.4)',
              overflow: 'hidden',
            }}
          >
            {/* header */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '14px 16px',
                borderBottom: '1px solid var(--border-default)',
                background: 'var(--bg-elevated, #1e1e24)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                <span style={{ fontWeight: 600, fontSize: 14 }}>导入参考素材</span>
                {/* 当前模式的导入上限提示（原 agent 参考区底部文字移入此处） */}
                <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>最多可导入 {currentMaxImages} 张</span>
              </div>
              <button
                onClick={() => setShowAssetModal(false)}
                style={{ background: 'transparent', border: 'none', cursor: 'pointer', padding: 0, color: 'var(--text-muted)' }}
              >
                <X size={16} />
              </button>
            </div>
            {/* 一级来源：主体 / 分集素材 / 本地文件 */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '8px 16px 0', borderBottom: '1px solid var(--border-subtle)', background: 'var(--bg-elevated)' }}>
              {([
                { value: 'subject', label: '主体' },
                { value: 'shot', label: '分集素材' },
                { value: 'local', label: '本地文件' },
              ] as const).map((tab) => {
                const active = modalSource === tab.value
                return (
                  <button
                    key={tab.value}
                    type="button"
                    onClick={() => {
                      setModalSource(tab.value)
                      setModalSelectedIds([])
                    }}
                    style={{
                      position: 'relative',
                      padding: '6px 14px',
                      border: 'none',
                      background: 'transparent',
                      color: active ? 'var(--accent)' : 'var(--text-secondary)',
                      fontSize: 13,
                      fontWeight: active ? 650 : 500,
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {tab.label}
                    {active && <span style={{ position: 'absolute', left: 12, right: 12, bottom: -1, height: 2, borderRadius: 2, background: 'var(--accent)' }} />}
                  </button>
                )
              })}
              <input
                ref={modalFileInputRef}
                type="file"
                multiple={!modalEditMode && slotPickerIndex == null}
                accept="image/*,video/*"
                onChange={handleModalFileChange}
                style={{ display: 'none' }}
              />
            </div>

            {/* 二级筛选 */}
            {modalSource !== 'local' && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '10px 16px', borderBottom: '1px solid var(--border-subtle)', background: 'var(--bg-elevated)', overflowX: 'auto' }}>
                {modalSource === 'subject' ? (
                  <>
                    <RefFilterRow
                      label="来源"
                      value={modalSubjectScope}
                      options={[
                        { value: 'user', label: '用户', title: '用户资产库（跨项目）' },
                        { value: 'project', label: '项目', title: '本项目主体' },
                      ]}
                      onChange={(value) => {
                        setModalSubjectScope(value as 'user' | 'project')
                        setModalSelectedIds([])
                      }}
                    />
                    <RefFilterRow
                      divider
                      label="分类"
                      value={modalSubjectCat}
                      options={SUBJECT_CAT_OPTIONS.map((option) => ({ ...option }))}
                      onChange={(value) => {
                        setModalSubjectCat(value as 'ROLE' | 'SCENE' | 'PROP')
                        setModalSelectedIds([])
                      }}
                    />
                  </>
                ) : (
                  <>
                    <RefFilterRow
                      label="形式"
                      value={modalForm}
                      options={[
                        { value: 'image', label: '图片' },
                        { value: 'video', label: '视频' },
                      ]}
                      onChange={(value) => {
                        setModalForm(value as 'image' | 'video')
                        setModalSelectedIds([])
                      }}
                    />
                    <RefFilterRow
                      divider
                      label="类型"
                      value={modalKind}
                      options={[
                        { value: 'asset', label: '素材' },
                        { value: 'output', label: '产出', title: '生成得到的产出' },
                      ]}
                      onChange={(value) => {
                        setModalKind(value as 'asset' | 'output')
                        setModalSelectedIds([])
                      }}
                    />
                  </>
                )}
              </div>
            )}
            {/* items grid */}
            <div style={{ flex: 1, overflowY: 'auto', padding: 16, background: 'var(--bg-elevated, #1e1e24)' }}>
              {modalSource === 'local' ? (
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => modalFileInputRef.current?.click()}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      modalFileInputRef.current?.click()
                    }
                  }}
                  onDragOver={(event) => {
                    event.preventDefault()
                    setModalDragging(true)
                  }}
                  onDragLeave={() => setModalDragging(false)}
                  onDrop={(event) => {
                    event.preventDefault()
                    setModalDragging(false)
                    void importModalFiles(Array.from(event.dataTransfer.files || []))
                  }}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 10,
                    minHeight: 260,
                    borderRadius: 'var(--radius-card, 12px)',
                    border: `1.5px dashed ${modalDragging ? 'var(--accent)' : 'var(--border-strong)'}`,
                    background: modalDragging ? 'color-mix(in srgb, var(--accent) 10%, transparent)' : 'transparent',
                    color: 'var(--text-muted)',
                    cursor: modalUploading ? 'wait' : 'pointer',
                    transition: 'border-color 0.15s ease, background 0.15s ease',
                  }}
                >
                  {modalUploading ? <Spinner size="sm" /> : <Upload size={26} style={{ color: modalDragging ? 'var(--accent)' : 'var(--text-secondary)' }} />}
                  <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)' }}>
                    {modalUploading ? '正在导入…' : '拖拽文件到这里，或点击选择'}
                  </span>
                  <span style={{ fontSize: 11.5 }}>支持图片 / 视频，选择后立即加入参考素材</span>
                </div>
              ) : modalItems.length === 0 ? (
                    <div
                      style={{
                        padding: '32px 12px',
                        textAlign: 'center',
                        color: 'var(--text-muted)',
                        fontSize: 13,
                      }}
                    >
                      {modalSource === 'subject'
                        ? modalSubjectScope === 'user'
                          ? `用户资产库暂无${SUBJECT_CAT_LABEL[modalSubjectCat]}类主体图片`
                          : `本项目暂无${SUBJECT_CAT_LABEL[modalSubjectCat]}类主体图片（可在项目 Home 的主体管理上传或生成）`
                        : modalKind === 'asset'
                          ? selectedShotId
                            ? `本分镜暂无${modalForm === 'image' ? '图片' : '视频'}素材（可在 3D 导演台保存到分镜，或从素材库绑定）`
                            : `本项目暂无${modalForm === 'image' ? '图片' : '视频'}素材（可在项目 Home 的主体管理上传或生成）`
                          : selectedShotId
                            ? `本分镜暂无${modalForm === 'image' ? '图片' : '视频'}产出（先生成本镜）`
                            : `项目画布暂无${modalForm === 'image' ? '图片' : '视频'}产出（先从分镜列表或画布生成）`}
                    </div>
              ) : (
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(5, 1fr)',
                      gap: 8,
                    }}
                  >
                    {modalItems.map((item) => {
                      const selected = modalSelectedIds.includes(item.key)
                      return (
                        <button
                          key={item.key}
                          onClick={() => {
                            setModalSelectedIds((prev) =>
                              slotPickerIndex != null
                                ? selected ? [] : [item.key]
                                : selected ? prev.filter((id) => id !== item.key)
                                  : (currentMaxImages > 0 && prev.length >= currentMaxImages) ? prev
                                  : [...prev, item.key],
                            )
                          }}
                          title={item.name}
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            borderRadius: 'var(--radius-btn)',
                            overflow: 'hidden',
                            cursor: 'pointer',
                            padding: 0,
                            border: selected
                              ? '2px solid var(--accent)'
                              : '1px solid var(--border-strong)',
                            background: 'var(--bg-card)',
                            transition: 'var(--transition)',
                          }}
                        >
                          <div style={{ aspectRatio: '1 / 1', width: '100%', overflow: 'hidden', position: 'relative' }}>
                            <AssetThumb fileRef={item.fileRef} thumbnailRef={undefined} name={item.name} />
                            <span
                              style={{
                                position: 'absolute',
                                top: 4,
                                right: 4,
                                width: 16,
                                height: 16,
                                borderRadius: '50%',
                                background: selected ? 'var(--accent)' : 'rgba(30,30,36,0.6)',
                                border: selected ? 'none' : '1px solid rgba(255,255,255,0.15)',
                                color: '#fff',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                backdropFilter: 'blur(4px)',
                                transition: 'all 0.15s',
                              }}
                            >
                              {selected && <Check size={10} />}
                            </span>
                          </div>
                          <div
                            style={{
                              padding: '4px 6px',
                              fontSize: 11,
                              color: 'var(--text-secondary)',
                              textAlign: 'center',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              lineHeight: 1.3,
                            }}
                          >
                            {item.name}
                          </div>
                        </button>
                      )
                    })}
                  </div>
              )}
            </div>
            {/* footer with confirm */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '12px 16px',
                borderTop: '1px solid var(--border-default)',
                background: 'var(--bg-elevated, #1e1e24)',
              }}
            >
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                已选 {modalSelectedIds.length} 个{modalEditMode ? '底图' : '参考素材'}
              </span>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  className="btn"
                  onClick={() => setShowAssetModal(false)}
                >
                  取消
                </button>
                <button
                  className="btn btn-primary"
                  disabled={modalSelectedIds.length === 0 || modalUploading}
                  style={{
                    gap: 6,
                    opacity: modalSelectedIds.length === 0 || modalUploading ? 0.6 : 1,
                  }}
                  onClick={() => {
                    /* 统一以 fileRef 直传：用户素材 / 项目素材 / 分镜素材 / 项目产出 / 分镜产出 */
                    const allItems = [
                      ...libraryRefItems.map((it) => ({ ...it, outputId: undefined as number | undefined })),
                      ...projectAssetRefItems.map((it) => ({ ...it, outputId: undefined as number | undefined })),
                      ...projectSubjectRefItems.map((it) => ({ ...it, outputId: undefined as number | undefined })),
                      ...shotAssetRefItems.map((it) => ({ ...it, outputId: undefined as number | undefined })),
                      ...canvasContents
                        .filter((c) => c.fileRef && c.type !== 'text')
                        .map((c) => ({ key: 'cc-' + (c.nodeId || c.fileRef), fileRef: c.fileRef!, name: c.nodeTitle || '未命名', outputId: undefined as number | undefined })),
                      ...outputList
                        .filter((o) => o.type === 'FRAME' && o.fileRef)
                        .map((o) => ({ key: 'o-' + o.id, fileRef: o.fileRef, name: o.name || `帧图 #${o.id}`, outputId: o.id as number | undefined })),
                    ]
                    const picked = allItems.filter((it) => modalSelectedIds.includes(it.key))
                    if (!picked.length) return
                    if (modalEditMode) {
                      // 局部重绘选底图：有对应 Output 用其 id，否则用 fileRef 覆盖
                      const first = picked[0]
                      if (first.outputId != null) {
                        setEditOutputId(first.outputId)
                        setEditOutputOverride(null)
                      } else {
                        setEditOutputId(null)
                        setEditOutputOverride({ fileRef: first.fileRef, name: first.name })
                      }
                      setEditBox(null)
                      setShowAssetModal(false)
                    } else if (slotPickerIndex != null) {
                      // 单/双槽位：替换对应槽位
                      const first = picked[0]
                      setCanvasRefSlot(slotPickerIndex, { key: 'modal-' + first.key, fileRef: first.fileRef, name: first.name })
                      setSlotPickerIndex(null)
                      setShowAssetModal(false)
                      setToast({ msg: '素材已加载', type: 'success' })
                    } else {
                      // 多选：追加进参考条（key 去重，不入库、不绑定分镜）
                      for (const it of picked) addCanvasRef(it.fileRef, it.name, 'modal-' + it.key)
                      setShowAssetModal(false)
                      setToast({ msg: '已添加参考素材', type: 'success' })
                    }
                  }}
                >
                  {modalUploading ? (
                    <Spinner size="sm" />
                  ) : (
                    <Upload size={14} />
                  )}
                  {modalEditMode ? '确认选择' : '添加参考'}
                </button>
              </div>
            </div>
          </div>
        </motion.div>
      )}
      </AnimatePresence>

      {/* 预览灯箱 */}
      {previewOutput && (
        <div
          onClick={() => setPreviewOutput(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 200,
            background: 'rgba(0,0,0,0.85)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <button
            onClick={() => setPreviewOutput(null)}
            style={{
              position: 'absolute',
              top: 16,
              right: 16,
              background: 'transparent',
              border: 'none',
              cursor: 'pointer',
              color: '#fff',
            }}
          >
            <X size={24} />
          </button>
          {previewOutput.type === 'VIDEO' ? (
            <video
              ref={previewVideoRef}
              src={assetUrl(previewOutput.fileRef)}
              controls
              playsInline
              style={{ maxWidth: '90%', maxHeight: '90%' }}
            />
          ) : (
            <img
              src={assetUrl(previewOutput.fileRef)}
              alt=""
              style={{ maxWidth: '90%', maxHeight: '90%', objectFit: 'contain' }}
            />
          )}
        </div>
      )}

      {/* 查看提示词弹窗 */}
      {sourceInfo && (
        <div
          onClick={() => setSourceInfo(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 210,
            background: 'rgba(0,0,0,0.6)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: 560,
              maxWidth: '92vw',
              maxHeight: '82vh',
              overflow: 'auto',
              background: 'var(--bg-card, #1e1e24)',
              border: '1px solid var(--border-strong)',
              borderRadius: 14,
              padding: 20,
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 15, fontWeight: 700, color: 'var(--text-primary)' }}>
                <Info size={16} style={{ color: 'var(--accent)' }} />
                素材信息
              </span>
              <button
                onClick={() => setSourceInfo(null)}
                style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: 4 }}
              >
                <X size={16} />
              </button>
            </div>

            {/* 素材名称编辑 */}
            <div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 600, marginBottom: 6 }}>素材名称</div>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  value={sourceName}
                  onChange={(e) => setSourceName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') saveOutputName()
                  }}
                  placeholder="输入素材名称"
                  style={{
                    flex: 1,
                    background: 'var(--bg-tertiary)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 8,
                    padding: '8px 12px',
                    fontSize: 13,
                    color: 'var(--text-primary)',
                    outline: 'none',
                  }}
                />
                <button
                  onClick={saveOutputName}
                  disabled={sourceNameSaving}
                  style={{
                    padding: '0 16px',
                    borderRadius: 8,
                    border: 'none',
                    background: sourceNameSaving ? 'var(--accent-muted)' : 'var(--accent)',
                    color: '#fff',
                    fontSize: 13,
                    fontWeight: 600,
                    cursor: sourceNameSaving ? 'default' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  {sourceNameSaving ? <Spinner size="sm" /> : <Check size={14} />}
                  {sourceNameSaving ? '保存中' : '保存'}
                </button>
              </div>
            </div>

            {sourceLoading ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--text-muted)', fontSize: 13 }}>
                <Spinner size="sm" /> 加载中…
              </div>
            ) : sourceInfo.source === 'UPLOADED' ? (
              <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                该成品为手动上传素材，无生成提示词。
              </div>
            ) : (
              <>
                {/* 生成参数 */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {sourceInfo.jobType && (
                    <span style={{ fontSize: 11, padding: '3px 8px', borderRadius: 999, background: 'var(--accent-soft)', color: 'var(--accent)', fontWeight: 600 }}>
                      {sourceInfo.jobType}
                    </span>
                  )}
                  {sourceInfo.model && (
                    <span style={{ fontSize: 11, padding: '3px 8px', borderRadius: 999, background: 'var(--bg-tertiary)', color: 'var(--text-secondary)', fontWeight: 600 }}>
                      {sourceInfo.model}
                    </span>
                  )}
                  {sourceInfo.aspectRatio && (
                    <span style={{ fontSize: 11, padding: '3px 8px', borderRadius: 999, background: 'var(--bg-tertiary)', color: 'var(--text-secondary)', fontWeight: 600 }}>
                      {sourceInfo.aspectRatio}
                    </span>
                  )}
                  {sourceInfo.resolution && (
                    <span style={{ fontSize: 11, padding: '3px 8px', borderRadius: 999, background: 'var(--bg-tertiary)', color: 'var(--text-secondary)', fontWeight: 600 }}>
                      {sourceInfo.resolution}
                    </span>
                  )}
                  {sourceInfo.duration != null && (
                    <span style={{ fontSize: 11, padding: '3px 8px', borderRadius: 999, background: 'var(--bg-tertiary)', color: 'var(--text-secondary)', fontWeight: 600 }}>
                      {sourceInfo.duration}s
                    </span>
                  )}
                  {sourceInfo.seed != null && (
                    <span
                      title="采样种子：同提示词 + 同参数 + 同种子可确定性复现"
                      style={{ fontSize: 11, padding: '3px 8px', borderRadius: 999, background: 'var(--bg-tertiary)', color: 'var(--text-secondary)', fontWeight: 600 }}
                    >
                      种子 {sourceInfo.seed}
                    </span>
                  )}
                </div>
                {/* 提示词 */}
                <div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 600, marginBottom: 6 }}>提示词</div>
                  <div
                    style={{
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-word',
                      fontSize: 13,
                      lineHeight: 1.6,
                      color: 'var(--text-primary)',
                      background: 'var(--bg-tertiary)',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: 8,
                      padding: 12,
                      maxHeight: 320,
                      overflowY: 'auto',
                    }}
                  >
                    {sourceInfo.prompt || '(空)'}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* ===== 局部重绘框选弹窗 ===== */}
      {showCropModal && editOutput && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 200,
            background: 'rgba(0,0,0,0.9)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {/* 顶部标题栏 */}
          <div style={{
            position: 'absolute', top: 0, left: 0, right: 0,
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            padding: '12px 20px',
          }}>
            <span style={{ color: '#fff', fontSize: 14, fontWeight: 600 }}>框选编辑区域</span>
            <div style={{ display: 'flex', gap: 8 }}>
              {cropBox && cropBox.w >= 5 && cropBox.h >= 5 && (
                <button
                  className="btn btn-primary"
                  style={{ fontSize: 12, padding: '4px 16px' }}
                  onClick={() => {
                    // 计算归一化坐标 0-999
                    const wrap = cropImgWrapRef.current
                    if (!wrap) return
                    const rect = wrap.getBoundingClientRect()
                    const x1 = Math.round((cropBox.x / rect.width) * 1000)
                    const y1 = Math.round((cropBox.y / rect.height) * 1000)
                    const x2 = Math.round(((cropBox.x + cropBox.w) / rect.width) * 1000)
                    const y2 = Math.round(((cropBox.y + cropBox.h) / rect.height) * 1000)
                    setEditCoords({ x1, y1, x2, y2 })
                    setEditBox(null)
                    setShowCropModal(false)
                  }}
                >
                  确认框选
                </button>
              )}
              <button
                onClick={() => setShowCropModal(false)}
                style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: '#fff' }}
              >
                <X size={22} />
              </button>
            </div>
          </div>
          {/* 图片框选区 */}
          <div
            ref={cropImgWrapRef}
            style={{
              position: 'relative',
              maxWidth: '90%',
              maxHeight: '80%',
              cursor: 'crosshair',
              userSelect: 'none',
            }}
            onMouseDown={(e) => {
              const rect = e.currentTarget.getBoundingClientRect()
              setCropStart({ x: e.clientX - rect.left, y: e.clientY - rect.top })
              setCropDrawing(true)
              setCropBox(null)
            }}
            onMouseMove={(e) => {
              if (!cropDrawing || !cropStart) return
              const rect = e.currentTarget.getBoundingClientRect()
              const x = e.clientX - rect.left
              const y = e.clientY - rect.top
              setCropBox({
                x: Math.min(cropStart.x, x),
                y: Math.min(cropStart.y, y),
                w: Math.abs(x - cropStart.x),
                h: Math.abs(y - cropStart.y),
              })
            }}
            onMouseUp={() => setCropDrawing(false)}
            onMouseLeave={() => setCropDrawing(false)}
          >
            <img
              src={assetUrl(editOutput.fileRef)}
              alt="crop"
              style={{ maxWidth: '90vw', maxHeight: '80vh', display: 'block', objectFit: 'contain' }}
              draggable={false}
            />
            {cropBox && (
              <div style={{
                position: 'absolute',
                left: cropBox.x, top: cropBox.y, width: cropBox.w, height: cropBox.h,
                border: '2px solid var(--accent)',
                background: 'rgba(139,92,246,0.15)',
                borderRadius: 4,
                pointerEvents: 'none',
              }} />
            )}
            {!cropBox && (
              <div style={{
                position: 'absolute', bottom: 10, left: '50%', transform: 'translateX(-50%)',
                padding: '4px 12px', borderRadius: 6,
                background: 'rgba(0,0,0,0.6)', color: 'rgba(255,255,255,0.7)',
                fontSize: 11, pointerEvents: 'none', whiteSpace: 'nowrap',
              }}>
                在图片上拖拽框选要编辑的区域
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===== Episode Timeline（剧集剪辑台） ===== */}
      {episodeTimelineOpen && (
        <EpisodeTimeline
          eid={eid!}
          shots={shots}
          episodeName={currentEpisode?.name || '当前分集'}
          aspectRatio={project?.aspectRatio === 'RATIO_9_16' ? '9:16' : '16:9'}
          onClose={() => setEpisodeTimelineOpen(false)}
          onJumpShot={(shotId) => {
            setEpisodeTimelineOpen(false)
            setSelectedShotId(shotId)
          }}
          onOpenVoicePanel={() => setProfessionalOpen(true)}
        />
      )}

          </div>
    </MotionConfig>
        </IconContext.Provider>
      )
      }

      /* ============================ Sub-components ============================ */

/* ============================ 列表三段式详情（Phase 4 · N10/N56/N62/N67/N47） ============================ */

function ShotDetailPanel({
  shot,
  shotIndex,
  groupNodes,
  aspectRatio,
  shotMaterials,
  onBindMaterials,
  onPreviewMaterial,
  onRenameShotTitle,
  onLocateOnCanvas,
  onToggleFinal,
}: {
  shot: Shot
  shotIndex: number
  groupNodes: CanvasNodeData[]
  /** 项目画幅：16:9 预览与产出上下排列；9:16 左右排列 */
  aspectRatio: '16:9' | '9:16'
  /** 本分镜已绑定的素材（shot_asset_snapshot） */
  shotMaterials: ProjectAssetItem[]
  onBindMaterials: () => void
  /** 素材卡片点击预览 */
  onPreviewMaterial: (asset: ProjectAssetItem) => void
  onRenameShotTitle: (title: string) => void
  onLocateOnCanvas: () => void
  onToggleFinal: (node: CanvasNodeData) => void
}) {
  /* 产出区 = 组内图/视频节点（文本属于分镜稿，不在此展示） */
  const mediaNodes = groupNodes.filter((n) => n.type === 'image' || n.type === 'video')
  const imageNodes = mediaNodes.filter((n) => n.type === 'image')
  const videoNodes = mediaNodes.filter((n) => n.type === 'video')
  const [mediaTab, setMediaTab] = useState<'image' | 'video'>('video')
  /* 一级 tab：产出 / 素材（素材 = 本分镜绑定的素材快照） */
  const [panelTab, setPanelTab] = useState<'output' | 'material'>('output')
  const filteredMediaNodes = mediaTab === 'image' ? imageNodes : videoNodes
  const [editingTitle, setEditingTitle] = useState(false)
  const [titleDraft, setTitleDraft] = useState(shot.title || '')
  /* 定稿视频缩略图（N47：列表行/标题区显示；真值 = 组内 isFinal 节点，后端派生回 Shot.finalOutputId 兜底） */
  const finalNode = mediaNodes.find((n) => n.metadata?.isFinal && n.type === 'video')
  /* 产出卡片点击预览（复用画布灯箱：图片大图 / 视频播放 / 下载） */
  const [previewNode, setPreviewNode] = useState<CanvasNodeData | null>(null)
  /* 生成信息弹层（与画布右键「生成详情」同一组件） */
  const [infoNode, setInfoNode] = useState<CanvasNodeData | null>(null)
  const previewTarget = useMemo<LightboxTarget | null>(() => {
    if (!previewNode) return null
    return {
      kind: previewNode.type === 'video' ? 'video' : 'image',
      src: previewNode.metadata?.content || '',
      title: previewNode.title || (previewNode.type === 'video' ? '视频' : '图片'),
    }
  }, [previewNode])

  useEffect(() => setTitleDraft(shot.title || ''), [shot.title, shot.id])

  const commitTitle = () => {
    setEditingTitle(false)
    const t = titleDraft.trim()
    if (t && t !== shot.title) onRenameShotTitle(t)
  }

  /* 仅图片产出的分镜默认切到图片 tab */
  useEffect(() => {
    if (videoNodes.length === 0 && imageNodes.length > 0) setMediaTab('image')
  }, [shot.id, videoNodes.length, imageNodes.length])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22, paddingBottom: 40 }}>
      {/* ===== 1. 标题行（序号 + 标题就地改名 + 菜单；无状态点 N47） ===== */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, paddingBottom: 16, borderBottom: '1px solid var(--border-subtle)' }}>
        <span className="ed-display ed-num" style={{ fontSize: 40, lineHeight: 0.95 }}>{String(shotIndex).padStart(2, '0')}</span>
        {editingTitle ? (
          <input
            autoFocus
            value={titleDraft}
            maxLength={64}
            onChange={(e) => setTitleDraft(e.target.value)}
            onBlur={commitTitle}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitTitle()
              if (e.key === 'Escape') {
                setTitleDraft(shot.title || '')
                setEditingTitle(false)
              }
            }}
            style={{ flex: 1, minWidth: 0, fontSize: 16, fontWeight: 600, background: 'transparent', border: 'none', borderBottom: '1px dashed var(--accent)', color: 'var(--text-primary)', outline: 'none', padding: '2px 0' }}
          />
        ) : (
          <button
            title="点击改名（= 画布组名）"
            onClick={() => setEditingTitle(true)}
            style={{ flex: 1, minWidth: 0, fontSize: 16, fontWeight: 600, background: 'transparent', border: 'none', color: 'var(--text-primary)', cursor: 'text', textAlign: 'left', padding: '2px 0', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
          >
            {shot.title || '未命名分镜'}
          </button>
        )}
        {/* 定稿视频缩略图（N47：未定稿留空位） */}
        <div
          style={{
            width: 84,
            height: 48,
            borderRadius: 8,
            border: '1px solid var(--border-subtle)',
            background: 'var(--bg-hover)',
            overflow: 'hidden',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
            position: 'relative',
          }}
        >
          {finalNode?.metadata?.content ? (
            <video src={finalNode.metadata.content} preload="metadata" muted style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          ) : (
            <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>未定稿</span>
          )}
          {finalNode && <span style={{ position: 'absolute', right: 4, bottom: 4, fontSize: 9, background: 'rgba(120,53,15,0.85)', color: '#fbbf24', borderRadius: 4, padding: '1px 4px' }}>定稿</span>}
        </div>
        <button className="ed-topbar-btn" onClick={onLocateOnCanvas} title="在画布中定位该分镜组" style={{ width: 'auto', padding: '5px 10px', gap: 5, fontSize: 12, flexShrink: 0 }}>
          <Crosshair size={13} />
          画布定位
        </button>
      </div>

      {/* ===== 2. 定稿预览 + 产出区 =====
          16:9：预览区在上、产出区在下（上下结构）；9:16：预览区在左、产出区在右（左右结构） */}
      <div
        style={{
          display: 'flex',
          flexDirection: aspectRatio === '9:16' ? 'row' : 'column',
          gap: 18,
          alignItems: aspectRatio === '9:16' ? 'flex-start' : 'stretch',
        }}
      >
        <section style={{ flexShrink: 0, width: aspectRatio === '9:16' ? 250 : '100%' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
            <span className="ed-eyebrow">定稿预览</span>
            {finalNode && <span className="tag tag-success" style={{ fontSize: 10 }}>定稿</span>}
            {finalNode && (
              <button
                onClick={() => setPreviewNode(finalNode)}
                title="全屏预览定稿视频"
                style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 4, background: 'transparent', border: 'none', color: 'var(--text-secondary)', fontSize: 11.5, cursor: 'pointer' }}
              >
                <Maximize2 size={12} />
                全屏
              </button>
            )}
          </div>
          <div
            style={{
              width: '100%',
              aspectRatio: aspectRatio === '9:16' ? '9 / 16' : '16 / 9',
              borderRadius: 14,
              border: '1px solid var(--border-subtle)',
              background: '#000',
              overflow: 'hidden',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {finalNode?.metadata?.content ? (
              <video
                key={finalNode.id}
                src={finalNode.metadata.content}
                controls
                playsInline
                preload="metadata"
                style={{ width: '100%', height: '100%', objectFit: 'contain' }}
              />
            ) : (
              <div style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: 12.5, lineHeight: 1.8 }}>
                <Play size={22} style={{ opacity: 0.5 }} />
                <div>暂无定稿视频</div>
                <div style={{ fontSize: 11, opacity: 0.75 }}>在视频产出中设为定稿后在此预览</div>
              </div>
            )}
          </div>
        </section>

        {/* ===== 产出区（组内图/视频节点；图片产出 / 视频产出 tab） ===== */}
        <section style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8, marginBottom: 14, borderBottom: '1px solid var(--border-subtle)' }}>
          {([
            ['output', '产出', mediaNodes.length],
            ['material', '素材', shotMaterials.length],
          ] as const).map(([key, label, count]) => {
            const active = panelTab === key
            return (
              <button
                key={key}
                onClick={() => setPanelTab(key)}
                style={{
                  position: 'relative',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '7px 2px 9px',
                  marginRight: 10,
                  border: 'none',
                  background: 'transparent',
                  color: active ? 'var(--text-primary)' : 'var(--text-muted)',
                  fontSize: 13,
                  fontWeight: active ? 600 : 500,
                  cursor: 'pointer',
                  transition: 'color 0.15s ease',
                }}
              >
                {label}
                <span
                  style={{
                    minWidth: 18,
                    height: 18,
                    padding: '0 5px',
                    borderRadius: 9,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 10.5,
                    background: active ? 'var(--accent-light)' : 'var(--bg-hover)',
                    color: active ? 'var(--accent)' : 'var(--text-muted)',
                    transition: 'background 0.15s ease, color 0.15s ease',
                  }}
                >
                  {count}
                </span>
                <span
                  style={{
                    position: 'absolute',
                    left: 0,
                    right: 0,
                    bottom: -1,
                    height: 2,
                    borderRadius: 2,
                    background: active ? 'var(--accent)' : 'transparent',
                    transition: 'background 0.15s ease',
                  }}
                />
              </button>
            )
          })}
          <div style={{ display: 'flex', gap: 4, marginLeft: 'auto', paddingBottom: 6, alignItems: 'center' }}>
            {panelTab === 'output' ? (
              <div style={{ display: 'flex', gap: 2, padding: 2, borderRadius: 8, background: 'var(--bg-hover)' }}>
                {([
                  ['image', '图片产出', imageNodes.length],
                  ['video', '视频产出', videoNodes.length],
                ] as const).map(([key, label, count]) => {
                  const active = mediaTab === key
                  return (
                    <button
                      key={key}
                      onClick={() => setMediaTab(key)}
                      style={{
                        padding: '3px 10px',
                        borderRadius: 6,
                        border: 'none',
                        background: active ? 'var(--bg-card)' : 'transparent',
                        color: active ? 'var(--accent)' : 'var(--text-secondary)',
                        fontSize: 11,
                        fontWeight: active ? 600 : 500,
                        cursor: 'pointer',
                        transition: 'background 0.15s ease, color 0.15s ease',
                      }}
                    >
                      {label} {count}
                    </button>
                  )
                })}
              </div>
            ) : (
              <button
                onClick={onBindMaterials}
                title="从用户资产库 / 项目素材 / 本镜素材绑定到该分镜"
                style={{
                  padding: '4px 10px',
                  borderRadius: 8,
                  border: '1px dashed var(--border-strong)',
                  background: 'transparent',
                  color: 'var(--text-secondary)',
                  fontSize: 11,
                  cursor: 'pointer',
                }}
              >
                ＋ 绑定素材
              </button>
            )}
          </div>
        </div>
        {panelTab === 'material' ? (
          shotMaterials.length === 0 ? (
            <div style={{ border: '1px dashed var(--border-subtle)', borderRadius: 12, padding: '22px 0', textAlign: 'center', fontSize: 13, color: 'var(--text-muted)' }}>
              暂无素材：点「＋ 绑定素材」从素材库绑定，或在 3D 导演台保存到本镜
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 12 }}>
              {shotMaterials.map((asset) => {
                const kind = assetPreviewKind(asset)
                const tags = assetTagList(asset.tags)
                const detail = [
                  asset.name,
                  `来源：${assetSourceText(asset)}`,
                  `素材 ID：${asset.id}`,
                  tags.length ? `标签：${tags.join('、')}` : '',
                  asset.createdAt ? `入库时间：${asset.createdAt.replace('T', ' ').slice(0, 16)}` : '',
                  '点击预览',
                ].filter(Boolean).join('\n')
                return (
                  <div
                    key={asset.id}
                    onClick={() => onPreviewMaterial(asset)}
                    title={detail}
                    style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: 8, borderRadius: 12, border: '1px solid var(--border-subtle)', background: 'var(--bg-card)', cursor: 'pointer' }}
                  >
                    <div style={{ position: 'relative', width: '100%', aspectRatio: '16/9', borderRadius: 8, overflow: 'hidden', background: '#000', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      {kind === 'video' ? (
                        <video src={assetUrl(asset.fileRef)} preload="metadata" muted style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      ) : kind === 'image' ? (
                        <img src={assetUrl(asset.fileRef)} alt={asset.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      ) : (
                        <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>音频素材</span>
                      )}
                      <span
                        style={{
                          position: 'absolute',
                          right: 6,
                          bottom: 6,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          width: 22,
                          height: 22,
                          borderRadius: '50%',
                          background: 'rgba(0,0,0,0.55)',
                          color: '#fff',
                          backdropFilter: 'blur(4px)',
                        }}
                      >
                        {kind === 'image' ? <Maximize2 size={11} /> : <Play size={11} />}
                      </span>
                    </div>
                    <span style={{ fontSize: 12, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{asset.name}</span>
                    <span style={{ fontSize: 10, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {kind === 'video' ? '视频' : kind === 'image' ? '图片' : '音频'} · {assetSourceText(asset)}
                    </span>
                  </div>
                )
              })}
            </div>
          )
        ) : filteredMediaNodes.length === 0 ? (
          <div style={{ border: '1px dashed var(--border-subtle)', borderRadius: 12, padding: '22px 0', textAlign: 'center', fontSize: 13, color: 'var(--text-muted)' }}>
            {mediaTab === 'image' ? '暂无图片产出' : '暂无视频产出'}，在右侧生成后会出现在这里
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 12 }}>
            {filteredMediaNodes.map((node) => (
                  <div
                    key={node.id}
                    onClick={() => setPreviewNode(node)}
                    title="点击预览"
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                      padding: 8,
                      borderRadius: 12,
                      border: '1px solid ' + (node.metadata?.isFinal ? 'rgba(251,191,36,0.55)' : 'var(--border-subtle)'),
                      background: 'var(--bg-card)',
                      position: 'relative',
                      cursor: 'pointer',
                      transition: 'border-color .15s ease',
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.borderColor = node.metadata?.isFinal ? 'rgba(251,191,36,0.85)' : 'var(--border-strong)')}
                    onMouseLeave={(e) => (e.currentTarget.style.borderColor = node.metadata?.isFinal ? 'rgba(251,191,36,0.55)' : 'var(--border-subtle)')}
                  >
                    {/* 卡片显示节点名称（N67）；视频原生首帧封面（N52） */}
                    <div style={{ width: '100%', aspectRatio: '16/9', borderRadius: 8, overflow: 'hidden', background: '#000', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      {node.metadata?.content ? (
                        node.type === 'video' ? (
                          <video src={node.metadata.content} preload="metadata" muted style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        ) : (
                          <img src={node.metadata.content} alt={node.title} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        )
                      ) : (
                        <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>空占位</span>
                      )}
                    </div>
                    <span style={{ fontSize: 12, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{node.title || (node.type === 'video' ? '视频' : '图片')}</span>
                    <div style={{ display: 'flex', gap: 6 }}>
                      {node.type === 'video' && (
                        <button
                          onClick={(e) => { e.stopPropagation(); onToggleFinal(node) }}
                          title={node.metadata?.isFinal ? '取消定稿' : '设为该分镜的定稿视频'}
                          style={{ flex: 1, padding: '4px 0', fontSize: 11, borderRadius: 6, border: '1px solid ' + (node.metadata?.isFinal ? 'rgba(251,191,36,0.5)' : 'var(--border-subtle)'), background: 'transparent', color: node.metadata?.isFinal ? '#f59e0b' : 'var(--text-secondary)', cursor: 'pointer' }}
                        >
                          {node.metadata?.isFinal ? '取消定稿' : '设为定稿'}
                        </button>
                      )}
                      <button
                        onClick={(e) => { e.stopPropagation(); setInfoNode(node) }}
                        title="查看提示词、模型与生成参数"
                        style={{ flex: 1, padding: '4px 0', fontSize: 11, borderRadius: 6, border: '1px solid var(--border-subtle)', background: 'transparent', color: 'var(--text-secondary)', cursor: 'pointer' }}
                      >
                        生成信息
                      </button>
                    </div>
                    {node.metadata?.isFinal && <span style={{ position: 'absolute', right: 12, top: 12, fontSize: 10, background: 'rgba(120,53,15,0.85)', color: '#fbbf24', borderRadius: 4, padding: '1px 6px' }}>定稿</span>}
                    {node.metadata?.importedFrom && <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>导入 · {node.metadata.importedFrom.source}</span>}
                  </div>
                ))}
              </div>
            )}
        </section>
      </div>
      {/* 产出卡片预览灯箱（图片大图 / 视频播放 / 下载）；portal 到 body 避免被动画容器 mask/filter 裁剪（N60） */}
      {previewTarget &&
        createPortal(
          <CanvasLightbox
            target={previewTarget}
            downloadUrl={previewNode?.metadata?.fileRef ? `/api/files/${previewNode.metadata.fileRef}` : undefined}
            onClose={() => setPreviewNode(null)}
          />,
          document.body,
        )}
      {infoNode &&
        createPortal(
          <GenerationDetailCard
            node={infoNode}
            nodeById={new Map()}
            onJumpTo={() => {}}
            onClose={() => setInfoNode(null)}
          />,
          document.body,
        )}
    </div>
  )
}


function ShotCard({
  shot,
  index,
  selected,
  meta,
  menuOpen,
  onMenuToggle,
  onSelect,
  onCopy,
  onLocateOnCanvas,
  onDelete,
  onMoveUp,
  onMoveDown,
  isFirst,
  isLast,
  deleting,
  batchMode,
  selectedBatch,
  onRename,
  genFailedType,
  retrying,
  onRetryGenerate,
}: {
  shot: Shot
  index: number
  selected: boolean
  meta: { label: string; tagClass: string; pulse: boolean; check: boolean }
  menuOpen: boolean
  onMenuToggle: () => void
  onSelect: () => void
  onCopy: () => void
  onLocateOnCanvas: () => void
  onDelete: () => void
  onMoveUp: () => void
  onMoveDown: () => void
  isFirst: boolean
  isLast: boolean
  deleting: boolean
  batchMode: boolean
  selectedBatch: boolean
  onRename: (title: string) => void
  genFailedType?: 'image' | 'video'
  retrying?: boolean
  onRetryGenerate?: () => void
}) {
  // map status to CSS class for dot
  const dotClass = shot.status === 'GENERATING' ? 'generating' : shot.status === 'COMPLETED' ? 'completed' : shot.status === 'READY' ? 'ready' : 'draft'
  const tagClass = shot.status === 'GENERATING' ? 'generating' : shot.status === 'COMPLETED' ? 'completed' : shot.status === 'READY' ? 'ready' : 'draft'
  const [editingTitle, setEditingTitle] = useState(false)
  const [draftTitle, setDraftTitle] = useState('')
  const titleInputRef = useRef<HTMLInputElement>(null)

  const currentTitle = extractTitle(shot.description, shot.title)

  const startEditTitle = () => {
    setDraftTitle(currentTitle)
    setEditingTitle(true)
    setTimeout(() => titleInputRef.current?.select(), 0)
  }

  const commitTitle = () => {
    setEditingTitle(false)
    const t = draftTitle.trim()
    if (t && t !== currentTitle) {
      onRename(t)
    }
  }

  const cancelEditTitle = () => {
    setEditingTitle(false)
  }

  return (
    <motion.div
      className={`ed-shot-card${selectedBatch ? ' batch-active' : ''}`}
      onClick={onSelect}
      whileHover={{ y: -1 }}
      whileTap={{ scale: 0.98 }}
      transition={springSnappy}
    >
      {/* sliding selection glow (single instance, animates between cards via layoutId) */}
      {selected && !batchMode && (
        <motion.div layoutId="shot-selection-glow" className="ed-shot-glow" transition={springSmooth} />
      )}
      {/* batch checkbox */}
      {batchMode && (
        <div
          style={{
            width: 16,
            height: 16,
            borderRadius: 3,
            border: '2px solid ' + (selectedBatch ? 'var(--accent)' : 'var(--text-muted)'),
            background: selectedBatch ? 'var(--accent)' : 'transparent',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
            transition: 'var(--transition)',
            position: 'relative',
            zIndex: 1,
          }}
        >
          {selectedBatch && <Check size={11} color="#fff" weight="bold" />}
        </div>
      )}

      {/* thumbnail with Fraunces number（Phase 4 N47：无状态点） */}
      <div className="ed-shot-thumb">
        <span className="ed-num">{String(index).padStart(2, '0')}</span>
        {/* 视频定稿标记：绿色亮点 */}
        {shot.finalOutputId != null && (
          <span
            title="视频已定稿"
            style={{
              position: 'absolute',
              top: 4,
              right: 4,
              width: 7,
              height: 7,
              borderRadius: '50%',
              background: '#22c55e',
              boxShadow: '0 0 0 2px var(--bg-card), 0 0 6px rgba(34,197,94,0.7)',
              zIndex: 2,
            }}
          />
        )}
      </div>

      {/* info */}
      <div style={{ minWidth: 0, flex: 1, display: 'flex', flexDirection: 'column', gap: 4, position: 'relative', zIndex: 1 }}>
        {/* 标题行（就地改名 = 画布组名同一字段 N56） */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 5, minWidth: 0 }}>
          {editingTitle ? (
            <input
              ref={titleInputRef}
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              onBlur={commitTitle}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitTitle()
                if (e.key === 'Escape') cancelEditTitle()
              }}
              onClick={(e) => e.stopPropagation()}
              style={{
                flex: 1,
                minWidth: 0,
                height: 22,
                padding: '0 6px',
                fontSize: 'var(--text-body)',
                fontWeight: 700,
                border: '1px solid var(--accent)',
                borderRadius: 6,
                background: 'var(--bg-card)',
                color: 'var(--text-primary)',
                outline: 'none',
              }}
            />
          ) : (
            <>
              <span
                style={{
                  fontWeight: 700,
                  fontSize: 'var(--text-body)',
                  color: 'var(--text-primary)',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  lineHeight: 1.45,
                  flex: 1,
                  minWidth: 0,
                }}
                title={currentTitle}
              >
                {currentTitle}
              </span>
              {!batchMode && (
                <button
                  className="ed-shot-act-btn"
                  onClick={(e) => {
                    e.stopPropagation()
                    startEditTitle()
                  }}
                  title="重命名分镜"
                  style={{ width: 20, height: 20, flexShrink: 0, opacity: 0.7 }}
                >
                  <PencilLine size={12} />
                </button>
              )}
            </>
          )}
        </div>
        {/* 镜头语言摘要：景别 / 运镜 / 时长（未补齐时给轻提示） */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap', minHeight: 16, position: 'relative', zIndex: 1 }}>
          {shot.shotSize && (
            <span style={{ fontSize: 10.5, lineHeight: '16px', padding: '0 6px', borderRadius: 4, color: 'var(--accent)', background: 'var(--accent-light)', whiteSpace: 'nowrap' }}>
              {shot.shotSize}
            </span>
          )}
          {shot.cameraMove && (
            <span style={{ fontSize: 10.5, lineHeight: '16px', padding: '0 6px', borderRadius: 4, color: 'var(--text-secondary)', background: 'var(--bg-hover)', whiteSpace: 'nowrap' }}>
              {shot.cameraMove}
            </span>
          )}
          {shot.durationSec ? (
            <span style={{ fontSize: 10.5, lineHeight: '16px', padding: '0 6px', borderRadius: 4, color: 'var(--text-secondary)', background: 'var(--bg-hover)', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
              {shot.durationSec}s
            </span>
          ) : null}
          {genFailedType && (
            <button
              onClick={(e) => {
                e.stopPropagation()
                onRetryGenerate?.()
              }}
              disabled={retrying}
              title={genFailedType === 'video' ? '视频生成失败，点击重试' : '画面生成失败，点击重试'}
              style={{
                fontSize: 10.5,
                lineHeight: '16px',
                padding: '0 6px',
                borderRadius: 4,
                border: '1px solid #ff3b30',
                background: 'transparent',
                color: '#ff3b30',
                cursor: retrying ? 'default' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 3,
                whiteSpace: 'nowrap',
                fontFamily: 'inherit',
              }}
            >
              {retrying ? <Spinner size="sm" /> : <AlertCircle size={10} />}
              {retrying ? '重试中' : '生成失败 · 重试'}
            </button>
          )}
        </div>
      </div>

      {/* move buttons (hidden in batch mode, shown on hover) */}
      {!batchMode && (
        <div className="ed-shot-actions">
          <button
            className="ed-shot-act-btn"
            onClick={(e) => { e.stopPropagation(); onMoveUp() }}
            disabled={isFirst}
            title="上移"
          >
            <ChevronUp size={11} />
          </button>
          <button
            className="ed-shot-act-btn"
            onClick={(e) => { e.stopPropagation(); onMoveDown() }}
            disabled={isLast}
            title="下移"
          >
            <ChevronDown size={11} />
          </button>
        </div>
      )}

      {/* menu (hidden in batch mode) */}
      {!batchMode && (
        <div style={{ position: 'absolute', right: 6, top: 6 }}>
          <button
            onClick={(e) => {
              e.stopPropagation()
              onMenuToggle()
            }}
            title="更多"
            className="ed-shot-act-btn"
            style={{ width: 20, height: 20, opacity: menuOpen ? 1 : 0 }}
          >
            {deleting ? (
              <Spinner size="sm" />
            ) : (
              <MoreVertical size={14} />
            )}
          </button>
          {menuOpen && (
            <>
              <div
                style={{ position: 'fixed', inset: 0, zIndex: 10 }}
                onClick={(e) => {
                  e.stopPropagation()
                  onMenuToggle()
                }}
              />
              <div
                style={{
                  position: 'absolute',
                  right: 0,
                  top: 22,
                  zIndex: 11,
                  background: 'var(--bg-card)',
                  border: '1px solid var(--border-default)',
                  borderRadius: 'var(--radius-btn)',
                  boxShadow: 'var(--shadow-modal)',
                  padding: 4,
                  minWidth: 96,
                }}
              >
                <MenuItem
                  icon={<Copy size={13} />}
                  label="复制"
                  onClick={(e) => {
                    e.stopPropagation()
                    onCopy()
                  }}
                />
                <MenuItem
                  icon={<LayoutGrid size={13} />}
                  label="在画布中定位"
                  onClick={(e) => {
                    e.stopPropagation()
                    onLocateOnCanvas()
                  }}
                />
                <MenuItem
                  icon={<X size={13} />}
                  label="删除"
                  danger
                  onClick={(e) => {
                    e.stopPropagation()
                    onDelete()
                  }}
                />
              </div>
            </>
          )}
        </div>
      )}
    </motion.div>
  )
}

function MenuItem({
  icon,
  label,
  onClick,
  danger,
}: {
  icon: React.ReactNode
  label: string
  onClick: (e: React.MouseEvent) => void
  danger?: boolean
}) {
  return (
    <button
      onClick={onClick}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        width: '100%',
        padding: '6px 8px',
        borderRadius: 4,
        border: 'none',
        background: 'transparent',
        color: danger ? 'var(--error)' : 'var(--text-secondary)',
        fontSize: 13,
        cursor: 'pointer',
        textAlign: 'left',
        transition: 'var(--transition)',
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.background = 'var(--bg-hover)'
        e.currentTarget.style.color = danger ? 'var(--error)' : 'var(--text-primary)'
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.background = 'transparent'
        e.currentTarget.style.color = danger ? 'var(--error)' : 'var(--text-secondary)'
      }}
    >
      {icon}
      {label}
    </button>
  )
}

function OutputThumb({
        output,
        aspectCss,
        isFinal,
        onPreview,
        onFinalize,
        onUnfinalize,
        onDownload,
        onSaveToLibrary,
        onViewSource,
        onDelete,
      }: {
        output: Output
        aspectCss: string
        isFinal?: boolean
        onPreview?: () => void
        onFinalize?: () => void
        onUnfinalize?: () => void
        onDownload?: () => void
        onSaveToLibrary?: () => void
        onViewSource?: () => void
        onDelete?: () => void
      }) {
  const url = assetUrl(output.fileRef)
  const isVideo = output.type === 'VIDEO'
  const [err, setErr] = useState(false)
  const [hover, setHover] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!menuOpen) return
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [menuOpen])
  return (
    <div
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      className={`ed-output-card ${isFinal ? 'final' : ''}`}
      style={{
        aspectRatio: aspectCss,
      }}
      draggable={output.type === 'FRAME'}
      onDragStart={(e) => {
        e.dataTransfer.setData('application/x-output-id', String(output.id))
        e.dataTransfer.effectAllowed = 'copy'
      }}
    >
      {url && !err ? (
        isVideo ? (
          <video
            src={url}
            muted
            playsInline
            preload="metadata"
            style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block', pointerEvents: 'none' }}
            onError={() => setErr(true)}
          />
        ) : (
          <img
            src={url}
            alt=""
            style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block', cursor: onPreview ? 'pointer' : 'default' }}
            onError={() => setErr(true)}
            onClick={onPreview}
          />
        )
      ) : (
        <div
          style={{
            width: '100%',
            height: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'var(--text-muted)',
            background: 'var(--bg-tertiary, rgba(255,255,255,0.04))',
          }}
        >
          {isVideo ? <Video size={20} /> : <ImageIcon size={20} />}
        </div>
      )}
      <span className={`ed-ov-badge ${isVideo ? 'video' : 'image'}`}>
        {isVideo ? 'VID' : 'IMG'}
      </span>
      {output.name && (
        <span className="ed-ov-badge name-badge" title={output.name}>
          {output.name}
        </span>
      )}
      {isFinal && (
        <span className="ed-ov-badge final-badge">
          <Check size={10} style={{ display: 'inline', verticalAlign: -1 }} /> 定稿
        </span>
      )}
      {/* 居中播放按钮 */}
      {onPreview && (
        <button
          className="ed-ov-play"
          title="预览"
          onClick={(e) => { e.stopPropagation(); onPreview() }}
        >
          <Play size={18} fill="currentColor" />
        </button>
      )}
      {/* 右下角展开菜单 */}
      <div ref={menuRef} style={{ position: 'absolute', inset: 0, zIndex: 5, pointerEvents: 'none' }}>
        <button
          className="ed-ov-btn"
          title="更多操作"
          style={{ position: 'absolute', right: 6, bottom: 6, pointerEvents: 'auto' }}
          onClick={(e) => { e.stopPropagation(); setMenuOpen((v) => !v) }}
        >
          <MoreVertical size={15} />
        </button>
        {menuOpen && (
          <>
            <motion.div
              initial={{ opacity: 0, y: 10, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.97 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              style={{
                position: 'absolute',
                left: 6,
                right: 6,
                bottom: 6,
                zIndex: 61,
                pointerEvents: 'auto',
                display: 'flex',
                justifyContent: 'space-around',
                alignItems: 'center',
                gap: 6,
                padding: '6px 8px',
                background: 'rgba(15,15,22,0.72)',
                backdropFilter: 'blur(16px)',
                WebkitBackdropFilter: 'blur(16px)',
                border: '1px solid rgba(255,255,255,0.12)',
                borderRadius: 12,
                boxShadow: '0 8px 28px rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,255,255,0.06)',
              }}
            >
              {onViewSource && (
                <motion.button
                  className="ed-ov-mini"
                  title="查看信息"
                  initial={{ opacity: 0, y: 8, scale: 0.7 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ delay: 0.03, type: 'spring', stiffness: 500, damping: 22 }}
                  onClick={(e) => { e.stopPropagation(); setMenuOpen(false); onViewSource() }}
                >
                  <Info size={15} strokeWidth={2.4} />
                </motion.button>
              )}
              {!isFinal && onFinalize && (
                <motion.button
                  className="ed-ov-mini"
                  title="定稿"
                  initial={{ opacity: 0, y: 8, scale: 0.7 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ delay: 0.08, type: 'spring', stiffness: 500, damping: 22 }}
                  onClick={(e) => { e.stopPropagation(); setMenuOpen(false); onFinalize() }}
                >
                  <Check size={15} strokeWidth={2.6} />
                </motion.button>
              )}
              {isFinal && onUnfinalize && (
                <motion.button
                  className="ed-ov-mini"
                  title="取消定稿"
                  initial={{ opacity: 0, y: 8, scale: 0.7 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ delay: 0.08, type: 'spring', stiffness: 500, damping: 22 }}
                  onClick={(e) => { e.stopPropagation(); setMenuOpen(false); onUnfinalize() }}
                >
                  <X size={15} strokeWidth={2.6} />
                </motion.button>
              )}
              {onDownload && (
                <motion.button
                  className="ed-ov-mini"
                  title="下载"
                  initial={{ opacity: 0, y: 8, scale: 0.7 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ delay: 0.13, type: 'spring', stiffness: 500, damping: 22 }}
                  onClick={(e) => { e.stopPropagation(); setMenuOpen(false); onDownload() }}
                >
                  <Download size={15} strokeWidth={2.4} />
                </motion.button>
              )}
              {onSaveToLibrary && (
                <motion.button
                  className="ed-ov-mini"
                  title="保存至资产库"
                  initial={{ opacity: 0, y: 8, scale: 0.7 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ delay: 0.18, type: 'spring', stiffness: 500, damping: 22 }}
                  onClick={(e) => { e.stopPropagation(); setMenuOpen(false); onSaveToLibrary() }}
                >
                  <Bookmark size={15} strokeWidth={2.4} />
                </motion.button>
              )}
              {onDelete && (
                <motion.button
                  className="ed-ov-mini"
                  title="删除"
                  initial={{ opacity: 0, y: 8, scale: 0.7 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ delay: 0.23, type: 'spring', stiffness: 500, damping: 22 }}
                  onClick={(e) => { e.stopPropagation(); setMenuOpen(false); onDelete() }}
                >
                  <Trash2 size={15} strokeWidth={2.4} />
                </motion.button>
              )}
            </motion.div>
          </>
        )}
      </div>
    </div>
  )
}

function IconBtn({ title, onClick, children }: { title: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      title={title}
      onClick={(e) => { e.stopPropagation(); onClick() }}
      style={{
        width: 24,
        height: 24,
        borderRadius: 4,
        border: 'none',
        background: 'rgba(255,255,255,0.15)',
        color: '#fff',
        cursor: 'pointer',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        transition: 'var(--transition)',
      }}
      onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(255,255,255,0.3)')}
      onMouseLeave={(e) => (e.currentTarget.style.background = 'rgba(255,255,255,0.15)')}
    >
      {children}
    </button>
  )
}

function AssetThumb({
  fileRef,
  thumbnailRef,
  name,
}: {
  fileRef?: string
  thumbnailRef?: string
  name?: string
}) {
  // 3D模型等有 thumbnailRef 的素材优先用缩略图
  const url = assetUrl(thumbnailRef) || assetUrl(fileRef)
  const [err, setErr] = useState(false)
  if (!url || err) {
    const initial = name ? name.charAt(0).toUpperCase() : '?'
    return (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 4,
          color: 'var(--text-muted)',
          background: 'var(--bg-tertiary)',
        }}
      >
        <span style={{ fontSize: 18, fontWeight: 600, opacity: 0.5 }}>{initial}</span>
      </div>
    )
  }
  return (
    <img
      src={url}
      alt={name || ''}
      style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
      onError={() => setErr(true)}
    />
  )
}
