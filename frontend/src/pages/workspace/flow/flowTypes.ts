export type FlowCaptureMode = 'ptt' | 'handsfree'

export type FlowAutonomyMode = 'ok' | 'sync' | 'director'

export type FlowAsrEngine = 'qwen-realtime' | 'browser'

export type FlowStatus =
  | 'idle'
  | 'connecting'
  | 'listening'
  | 'thinking'
  | 'clarifying'
  | 'confirming'
  | 'error'

/** 智能视口运镜意图：避免微调参数时视野乱跳，只在该框的时候平滑调度 */
export type FlowCameraIntent =
  | 'none'
  | 'param_patch'
  | 'wire'
  | 'create'
  | 'group'
  | 'inspiration'
  | 'compare'
  | 'preview_focus'
  | 'fit_all'

export interface FlowLlmPreset {
  id: string
  provider: 'auto' | 'dashscope' | 'tokengine'
  model: string
  label: string
  shortLabel: string
}

export const FLOW_LLM_PRESETS: FlowLlmPreset[] = [
  {
    id: 'auto',
    provider: 'auto',
    model: '',
    label: '自动两档（a3b 语义路由 · 默认推荐）',
    shortLabel: '自动两档',
  },
  {
    id: 'dashscope:qwen4-35b-a3b',
    provider: 'dashscope',
    model: 'qwen4-35b-a3b',
    label: '百炼直连 · qwen4-35b-a3b（锁定快档）',
    shortLabel: 'qwen4-35B',
  },
  {
    id: 'dashscope:qwen-flash',
    provider: 'dashscope',
    model: 'qwen-flash',
    label: '百炼直连 · qwen-flash（极速对比）',
    shortLabel: 'qwen-flash',
  },
  {
    id: 'dashscope:qwen3.8-27b',
    provider: 'dashscope',
    model: 'qwen3.8-27b',
    label: '百炼直连 · qwen3.8-27b（强理解对比）',
    shortLabel: 'qwen3.8-27B',
  },
  {
    id: 'dashscope:qwen3.8-flash',
    provider: 'dashscope',
    model: 'qwen3.8-flash',
    label: '百炼直连 · qwen3.8-flash（修复/升级轨）',
    shortLabel: 'qwen3.8-flash',
  },
  {
    id: 'dashscope:qwen3.6-plus',
    provider: 'dashscope',
    model: 'qwen3.6-plus',
    label: '百炼直连 · qwen3.6-plus（高智商兜底）',
    shortLabel: 'qwen3.6-plus',
  },
  {
    id: 'dashscope:qwen3.6-35b-a3b',
    provider: 'dashscope',
    model: 'qwen3.6-35b-a3b',
    label: '百炼直连 · qwen3.6-35b-a3b（旧版对比）',
    shortLabel: 'qwen3.6-35B',
  },
  {
    id: 'tokengine:qwen/qwen3.8-flash',
    provider: 'tokengine',
    model: 'qwen/qwen3.8-flash',
    label: 'Tokengine · qwen3.8-flash（中转对比）',
    shortLabel: 'TK qwen3.8',
  },
]

export interface FlowLatencyMetrics {
  path: 'L0' | 'L0-cmd' | 'L0-mark' | 'L1' | 'L1-stream'
  asrTailMs?: number
  ttftMs?: number
  firstToolMs?: number
  llmTotalMs?: number
  serverTotalMs?: number
  canvasExecMs?: number
  totalMs: number
  escalated?: boolean
  repaired?: boolean
  promptTokens?: number
  cachedTokens?: number
  reactHops?: number
  modelLabel?: string
  note?: string
}

export interface FlowToolCall {
  id: string
  name: string
  arguments: Record<string, any>
  index?: number
}

/** 真实多轮 tool_calls 历史记录（发回后端重建标准 OpenAI role=assistant/tool 消息） */
export interface FlowExecutedToolCallRecord {
  id: string
  name: string
  arguments: Record<string, any>
  result: string
}

export interface FlowPendingConfirm {
  kind: 'run' | 'delete'
  nodeIds: string[]
  message: string
  confirmLabel: string
  onConfirm: () => void
  onCancel?: () => void
}

/** 乐观软执行（Soft-Commit）备选方案 */
export interface FlowSoftCommitAlt {
  summary: string
  altLabel: string
  expiresAt: number
  undoStackLenAfter: number
  applyAlternative: () => string
}

export interface FlowTranscriptEntry {
  id: string
  time: string
  userText: string
  reply: string
  tools: string[]
  metrics?: FlowLatencyMetrics
}

export interface FlowActiveDraft {
  nodeId: string
  toolId?: string
  title: string
  createdAt: number
  expiresAt: number
  undoStackLenAfterCreate: number
  clauses: string[]
}

export interface FlowSessionTurn {
  userText: string
  reply: string
  tools: string[]
  executedToolCalls?: FlowExecutedToolCallRecord[]
  isDiscussion?: boolean
  createdNodeIds: string[]
  affectedNodeIds: string[]
  clarifyCandidates?: Record<string, number>
}

export interface FlowLocalPauseEvent {
  fullText: string
  stableText: string
  stashText: string
  silenceMs: number
  onsetPerfMs: number
}

export interface FlowNodeDigestItem {
  id: string
  index: number
  title: string
  type: string
  kind: string
  region: string
  norm_xy: [number, number]
  group_id?: string | null
  prompt_head?: string
  model?: string
  ratio?: string
  materialNodeId?: number | null
  fileRef?: string
  isInspiration?: boolean
  inspirationStyleTag?: string
  isCompareOld?: boolean
}

export interface FlowCanvasDigest {
  topology_text: string
  handle_map: Record<string, string>
  group_handle_map: Record<string, string>
  selected_ids: string[]
  hovered_id: string | null
  focus_id?: string | null
  recent_created_ids: string[]
  groups: Array<{ id: string; name: string; node_ids: string[]; collapsed?: boolean }>
  edges: Array<{ from: string; to: string }>
  nodes: FlowNodeDigestItem[]
  pending_confirmation?: { kind: string; node_ids: string[]; message: string } | null
  clarify_candidates?: Record<string, number> | null
  active_draft?: {
    node_id: string
    tool_id?: string
    title: string
    current_prompt?: string
    age_ms: number
    clauses: string[]
  } | null
}

export interface FlowCanvasCallbacks {
  fitView: () => void
  fitTargetNodes: (targetIds: string[], padding?: number) => void
  applyCameraIntent: (intent: FlowCameraIntent, targetIds: string[]) => void
  openToolPanel: (nodeId: string, opts?: { openSpatialPaint?: boolean; openTimeline?: boolean }) => void
  zoomAt: (nextScale: number, clientX?: number, clientY?: number, smooth?: boolean) => void
  getHoveredNodeId: () => string | null
  getViewportDigest: () => FlowCanvasDigest
  getAsrHotwords?: () => string
}
