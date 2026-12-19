/* ============================ Workspace Agent 前端类型协议 ============================ */

export type AgentPermissionMode = 'AUTO' | 'ASK_HIGH_COST' | 'ASK_BEFORE_GEN' | 'CUSTOM'

export type AgentRunStatus =
  | 'RUNNING'
  | 'WAITING_USER_INPUT'
  | 'WAITING_APPROVAL'
  | 'WAITING_JOBS'
  | 'AWAITING_REVIEW'
  | 'COMPLETED'
  | 'FAILED'
  | 'CANCELLED'

export interface AgentSessionDTO {
  id: number
  projectId: number
  userId: number
  title: string
  sessionKind?: 'GENERAL' | 'PREVIEW' | string
  previewNodeId?: number | null
  permissionMode: AgentPermissionMode
  customPermsJson?: string | null
  autoAdvance: boolean
  pinnedSkillsJson?: string | null
  createdAt?: string
  updatedAt?: string
}

export interface AgentRunDTO {
  id: number
  sessionId: number
  projectId: number
  status: AgentRunStatus
  stepCount: number
  planJson?: string | null
  pendingActionJson?: string | null
  error?: string | null
}

export interface AgentMessageDTO {
  id: number
  sessionId: number
  runId?: number | null
  role: 'USER' | 'ASSISTANT' | 'TOOL' | 'SYSTEM_EVENT'
  contentText?: string | null
  reasoningContent?: string | null
  toolCallsJson?: string | null
  toolCallId?: string | null
  toolName?: string | null
  refsJson?: string | null
  uiCardJson?: string | null
  createdAt?: string
}

export interface QuickSkillItem {
  externalId: string
  name: string
  categoryId?: string
  categoryName?: string
  description?: string
  inputHint?: string
  coverUrl?: string
  refCount?: number
}

export interface AvailableModelItem {
  id: string
  name: string
  spec: string
  modality: string
  provider: string
}

export interface PlanStep {
  id: string
  title: string
  status: 'pending' | 'in_progress' | 'done' | 'skipped'
}

export interface AskUserQuestion {
  id: string
  question: string
  multiSelect?: boolean
  allowCustom?: boolean
  options: string[]
}

export interface AskUserCardData {
  cardType: 'ask_user'
  toolCallId?: string
  title: string
  questions: AskUserQuestion[]
  status: 'PENDING' | 'ANSWERED' | 'SUPERSEDED'
  supersededNote?: string
  answers?: Record<string, string | string[]>
}

export type VisualChoiceUsageMode = 'EXTRACT_FEATURES' | 'DIRECT_REFERENCE'

export interface VisualRefOption {
  id: string
  label: string
  summary: string
  searchQuery?: string
  visualTags?: string[]
  imageUrl?: string
  fileRef?: string
  proxyId?: string
  originalUrl?: string
  thumbUrl?: string
  sourceType?: string
  sourceLabel?: string
  imageTitle?: string
  generating?: boolean
  error?: string
}

export interface VisualChoiceSelection {
  skipped?: boolean
  optionId?: string
  label: string
  summary?: string
  visualTags?: string[]
  usageMode: VisualChoiceUsageMode
  customNote?: string
  fileRef?: string
  imageUrl?: string
  sourceLabel?: string
  warning?: string
  docNodeId?: number
  docTitle?: string
}

export interface VisualChoiceCardData {
  cardType: 'visual_choice'
  toolCallId?: string
  toolName?: string
  dimension: string
  title: string
  stepHint?: string
  question: string
  aspectHint?: 'portrait' | 'landscape' | 'square'
  defaultUsageMode?: VisualChoiceUsageMode
  page?: number
  progressiveDraft?: boolean
  options: VisualRefOption[]
  status: 'PENDING' | 'ANSWERED' | 'SUPERSEDED'
  supersededNote?: string
  selection?: VisualChoiceSelection
}

export interface VisualChoiceSubmitPayload {
  optionId?: string
  usageMode: VisualChoiceUsageMode
  customNote?: string
  uploadedFileRef?: string
  skipped?: boolean
}

export interface ApprovalItem {
  itemId: string
  mediaType: 'IMAGE' | 'VIDEO'
  targetNodeId: number
  targetNodeTitle: string
  prompt: string
  model: string
  aspectRatio: string
  resolution: string
  count?: number
  durationSec?: number
  mode?: string
  referenceTitles?: string[]
  referenceFileRefs?: string[]
  estimatedCredits: number
}

/** 用户在审批卡里对单条任务的参数覆盖；未填字段沿用 Agent 原值 */
export interface ApprovalItemOverride {
  prompt?: string
  model?: string
  aspectRatio?: string
  resolution?: string
  durationSec?: number
  count?: number
}

export interface ApprovalCardData {
  cardType: 'approval'
  toolCallId?: string
  toolName?: string
  mediaType: 'IMAGE' | 'VIDEO'
  totalCredits: number
  items: ApprovalItem[]
  status: 'PENDING' | 'APPROVED' | 'REJECTED'
}

export interface JobBatchItem {
  jobId: number
  workspaceNodeId: number
  nodeTitle: string
  takeId: string
  mediaType: 'IMAGE' | 'VIDEO'
  model: string
  status: 'PENDING' | 'RUNNING' | 'SUCCEEDED' | 'FAILED'
  url?: string
  fileRef?: string
  error?: string
}

export interface JobBatchCardData {
  cardType: 'job_batch'
  jobIds: number[]
  jobs: JobBatchItem[]
  total: number
  completed: number
  failed: number
}

export interface ReviewReadyCardData {
  cardType: 'review_ready'
  runId?: number
  status: 'PENDING' | 'CONFIRMED'
  total: number
  succeeded: number
  failed: number
  items: JobBatchItem[]
}

export interface PreviewNodeCardData {
  cardType: 'preview_node'
  nodeId: number
  takeId?: string
}

export type AgentUiCard =
  | AskUserCardData
  | VisualChoiceCardData
  | ApprovalCardData
  | JobBatchCardData
  | ReviewReadyCardData
  | PreviewNodeCardData

export const TOOL_FRIENDLY_NAMES: Record<string, string> = {
  read_workspace_node: '读取节点',
  search_skills: '检索技能',
  load_skill: '加载技能',
  load_skill_reference: '读取参考',
  create_container: '创建目录',
  write_document: '写入文档',
  upsert_asset_node: '更新节点',
  batch_create_shots: '批量拆镜',
  organize_nodes: '整理结构',
  assemble_timeline: '组装剪辑',
  generate_image: '生成图像',
  generate_video: '生成视频',
  ask_user_choices: '向你提问',
  propose_visual_references: '概念草稿',
  update_plan_checklist: '更新计划',
}
