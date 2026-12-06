/* ============================ 统一项目工作台类型定义 (Flova 1.5 风格) ============================ */

export type NodeType = 'GROUP' | 'SEQUENCE' | 'ASSET' | 'DOCUMENT' | 'SCENE_3D' | 'EDIT'

export type ScopeCategory = 'DOC' | 'SUBJECT' | 'STORYBOARD' | 'MEDIA' | 'EDIT' | 'OTHER'

export type MediaKind = 'NONE' | 'IMAGE' | 'VIDEO' | 'AUDIO' | 'MUSIC' | 'MIXED'

export type ViewMode = 'list' | 'grid' | 'canvas'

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
  clips: TimelineClip[]
}

export interface TimelineContent {
  aspectRatio: '16:9' | '9:16'
  fps: number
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
