import type { ModalityKind } from './atomicTools'

/* ============================ 统一项目工作台类型定义 ============================ */

export type NodeType = 'GROUP' | 'SEQUENCE' | 'ASSET' | 'DOCUMENT' | 'SCENE_3D' | 'EDIT'

export type ScopeCategory = 'DOC' | 'SUBJECT' | 'STORYBOARD' | 'MEDIA' | 'EDIT' | 'OTHER'

export type MediaKind = 'NONE' | 'IMAGE' | 'VIDEO' | 'AUDIO' | 'MUSIC' | 'MIXED'

export type ViewMode = 'list' | 'grid' | 'canvas'

/** 新版顶层双态：对话（左侧素材 + 右侧创作助手） | 画布（全项目单画布工作流） */
export type WorkspaceTopMode = 'dialogue' | 'canvas'

/** 单个生成节点的不可变创建快照（只记录生成该素材的工具节点信息与参考素材，不含冗长全链路） */
export interface SingleNodeRecipeSnapshot {
  toolId: string
  toolLabel: string
  kind: ModalityKind
  color: string
  inColor: string
  spatial?: boolean
  model: string
  ratio: string
  resolution: string
  durationSec?: number
  seed?: string
  cost?: number
  prompt: string
  /** 所引用的上游参考素材 ID 列表（WorkspaceNode.id） */
  inputNodeIds: number[]
  /** 兜底参考文件引用（防上游被删除后丢失文件线索） */
  inputFileRefs?: string[]
  createdAt?: string
}

/** 画布工作流节点（与正式素材库解耦，保存在服务端 workspace_workflow_graph） */
export interface WorkflowNode {
  id: string
  type: 'spec' | 'source' | 'tool' | 'scene3d'
  /** 关联的正式素材 ID（null = 仅留画布的未保存草稿） */
  materialNodeId: number | null
  title: string
  toolId?: string
  kind: ModalityKind
  color: string
  badgeColor?: string
  inColor: string
  spatial?: boolean
  x: number
  y: number
  /** 用户拖拽缩放后的自定义尺寸（缺省 = 按内容自适应） */
  w?: number
  h?: number
  status?: 'idle' | 'running' | 'done' | 'error'
  progress?: number
  jobId?: number | null
  errorMsg?: string | null
  outputUrl?: string
  outputFileRef?: string
  excerpt?: string
  savedInLib?: boolean
  /** 3D 导演分镜跳转参数 */
  directorEpisodeId?: number | null
  /** 该节点由哪个工具节点通过 @素材名 引用自动创建；手动连线/拖拽创建的节点没有此字段 */
  autoRefOf?: string
  /** Flow 本地零积分灵感参考图标记 */
  isInspiration?: boolean
  inspirationBatchId?: string
  inspirationStyleTag?: string
  /** 批量对比替换生成的左侧旧版对照节点标记 */
  isCompareOld?: boolean
  params?: WorkflowNodeParams
}

export interface WorkflowPromptRef {
  n: number
  wfNodeId: string
  /** 提示词中展示与序列化的素材名称（缺省时兼容旧数据回退至上游节点 title） */
  title?: string
}

export type VideoGenMode = 'reference' | 'first-frame' | 'first-last-frame'

export interface WorkflowNodeParams {
  subMode?: string
  /** 视频生成模式：全能参考 / 首帧 / 首尾帧（按模型能力自动收敛） */
  mode?: VideoGenMode
  model: string
  ratio: string
  resolution: string
  /** 视频时长（秒）；-1 表示自动时长（仅 Seedance 支持） */
  durationSec?: number
  audioOn?: boolean
  seed?: string
  prompt: string
  cost: number
  /** 提示词 @素材名 引用 → 上游节点映射 */
  refs?: WorkflowPromptRef[]
  /** 接入参数显式绑定：接入参数 key → 上游节点 ID 列表（参考图 / 视频 / 音频可接多个；未绑定的按模态顺序自动落位） */
  inputs?: Record<string, string[]>
  /** 通过 / 挂载的技能；运行节点时把 externalId 交给后端预载技能正文 */
  skills?: Array<{ id: string; name: string }>
  /** 各工具专属扩展参数（生成张数、运镜、超分倍率、二级处理工具、灯光坐标等） */
  extra?: Record<string, unknown>
}

export interface WorkflowEdge {
  id: string
  from: string
  to: string
  status: 'active' | 'pending'
}

export interface WorkflowFreeGroup {
  id: string
  label: string
  nodeIds: string[]
}

export interface WorkflowCamera {
  x: number
  y: number
  scale: number
}

export interface WorkflowGraphData {
  nodes: WorkflowNode[]
  edges: WorkflowEdge[]
  groups: WorkflowFreeGroup[]
  cam: WorkflowCamera
  globalSpecInject: boolean
  collapsedGroups?: Record<string, boolean>
}

export type ScopeTabKey = string

export interface PinnedTab {
  id: string
  label: string
  iconKey: 'folder' | 'sequence' | 'doc' | 'users' | 'image' | 'film' | 'star'
  targetType: 'NODE' | 'SCOPE'
  nodeId?: number
  scopeCategory?: ScopeCategory
}

export type TakeKind = 'IMAGE' | 'VIDEO' | 'AUDIO' | 'MUSIC'

export interface WorkspaceTake {
  id: string
  kind: TakeKind
  fileRef: string
  url: string
  name: string
  status: 'READY' | 'GENERATING' | 'FAILED' | 'DRAFT'
  jobId?: number
  recipeVersion?: number
  prompt?: string
  model?: string
  aspectRatio?: string
  resolution?: string
  durationSec?: number
  seed?: number
  refFileRefs?: string[]
  creditsCost?: number
  createdAt?: string
}

export interface WorkspaceRecipe {
  version: number
  label: string
  prompt: string
  model: string
  aspectRatio: string
  resolution: string
  durationSec?: number
  seed?: number
  mode: 'image' | 'video' | 'audio'
  refFileRefs: string[]
  createdAt: string
}

export interface DocContent {
  docKind?: 'SCRIPT' | 'OUTLINE' | 'AGENTS_MD' | 'SKILL' | 'NOTE'
  markdown?: string
  readOnly?: boolean
}

export interface Scene3DContent {
  directorEpisodeId?: number
  hint?: string
  previewFileRef?: string
}

export interface TimelineClip {
  id: string
  nodeId?: number
  takeId?: string
  title: string
  fileRef?: string
  url?: string
  kind: 'VIDEO' | 'IMAGE' | 'AUDIO' | 'SUBTITLE'
  startSec: number
  durationSec: number
  trimIn: number
  trimOut: number
  volume?: number
  text?: string
}

export interface TimelineTrack {
  id: string
  type: 'VIDEO' | 'AUDIO' | 'SUBTITLE'
  name: string
  muted?: boolean
  hidden?: boolean
  /** 轨道主音量（0–1，默认 1） */
  volume?: number
  clips: TimelineClip[]
}

export interface TimelineContent {
  aspectRatio: string
  fps: number
  /** 是否开启波纹贴合（删除/移动/调长自动紧贴前补，不留黑场空隙） */
  rippleMode?: boolean
  tracks: TimelineTrack[]
}

export interface WorkspaceNodeDTO {
  id: number
  projectId: number
  parentId: number | null
  nodeType: NodeType
  scopeCategory: ScopeCategory
  mediaKind: MediaKind
  title: string
  description?: string | null
  sortOrder: number
  canvasX?: number | null
  canvasY?: number | null
  canvasW?: number | null
  canvasH?: number | null
  favoriteTakeId?: string | null
  takesJson?: string | null
  recipesJson?: string | null
  contentJson?: string | null
  legacyEntityType?: string | null
  legacyEntityId?: number | null
  createdAt?: string
  updatedAt?: string | null
}

/** 前端解析后的统一工作台节点（所有视图共享同一数据源） */
export interface WorkspaceNode extends WorkspaceNodeDTO {
  takes: WorkspaceTake[]
  recipes: WorkspaceRecipe[]
  content: Record<string, any>
}

export interface ProjectSummary {
  id: number
  name: string
  aspectRatio?: string
  showType?: string
  styleKey?: string | null
  synopsis?: string | null
}

export interface ChatRefItem {
  key: string
  nodeId: number
  takeId?: string
  title: string
  kind: NodeType | TakeKind
  fileRef?: string
  url?: string
  snippet?: string
}

export function parseNodeDTO(dto: WorkspaceNodeDTO): WorkspaceNode {
  let takes: WorkspaceTake[] = []
  let recipes: WorkspaceRecipe[] = []
  let content: Record<string, any> = {}
  try {
    if (dto.takesJson) takes = JSON.parse(dto.takesJson)
  } catch {
    takes = []
  }
  try {
    if (dto.recipesJson) recipes = JSON.parse(dto.recipesJson)
  } catch {
    recipes = []
  }
  try {
    if (dto.contentJson) content = JSON.parse(dto.contentJson)
  } catch {
    content = {}
  }
  return {
    ...dto,
    takes: Array.isArray(takes) ? takes : [],
    recipes: Array.isArray(recipes) ? recipes : [],
    content: content && typeof content === 'object' ? content : {},
  }
}

export function getPrimaryTake(node: WorkspaceNode): WorkspaceTake | undefined {
  if (!node.takes.length) return undefined
  if (node.favoriteTakeId) {
    const fav = node.takes.find((t) => t.id === node.favoriteTakeId)
    if (fav) return fav
  }
  return node.takes[0]
}

export function isContainerType(t: NodeType): boolean {
  return t === 'GROUP' || t === 'SEQUENCE'
}

export function isAgentsSpecNode(node: WorkspaceNode): boolean {
  if (node.nodeType !== 'DOCUMENT') return false
  if (node.title.trim().toLowerCase() === 'agents.md') return true
  return node.content?.docKind === 'AGENTS_MD'
}

export function getNodeModality(node: WorkspaceNode): ModalityKind {
  if (node.nodeType === 'DOCUMENT') return 'DOCUMENT'
  if (node.nodeType === 'EDIT') return 'EDIT'
  if (node.nodeType === 'SCENE_3D') return '3D'
  const take = getPrimaryTake(node)
  const k = (take?.kind || node.mediaKind || 'IMAGE').toUpperCase()
  if (k === 'VIDEO') return 'VIDEO'
  if (k === 'AUDIO' || k === 'MUSIC') return 'AUDIO'
  return 'IMAGE'
}

export function getSingleRecipeSnapshot(node: WorkspaceNode): SingleNodeRecipeSnapshot | null {
  const snap = node.content?.recipeSnapshot
  if (snap && typeof snap === 'object' && typeof snap.toolId === 'string') {
    return snap as SingleNodeRecipeSnapshot
  }
  const latest = node.recipes?.[node.recipes.length - 1]
  if (latest) {
    const kind = latest.mode === 'video' ? 'VIDEO' : latest.mode === 'audio' ? 'AUDIO' : 'IMAGE'
    return {
      toolId: kind === 'VIDEO' ? 'video.i2v' : kind === 'AUDIO' ? 'audio.tts' : 'image.generate',
      toolLabel: latest.label || (kind === 'VIDEO' ? '图生视频' : '参考生图'),
      kind,
      color: kind === 'VIDEO' ? '#4bb8a9' : kind === 'AUDIO' ? '#4bc068' : '#3a82f6',
      inColor: '#3a82f6',
      model: latest.model || 'Qwen-Image',
      ratio: latest.aspectRatio || '16:9',
      resolution: latest.resolution || '2K',
      durationSec: latest.durationSec,
      seed: latest.seed != null ? String(latest.seed) : 'Auto',
      prompt: latest.prompt || '',
      inputNodeIds: [],
      inputFileRefs: latest.refFileRefs || [],
      createdAt: latest.createdAt,
    }
  }
  return null
}
