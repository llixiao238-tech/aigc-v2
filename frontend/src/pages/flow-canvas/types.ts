import type { ModalityKind } from '../workspace/atomicTools'
import type {
  SingleNodeRecipeSnapshot,
  TimelineClip,
  TimelineContent,
  TimelineTrack,
  WorkflowCamera,
  WorkflowEdge,
  WorkflowFreeGroup,
  WorkflowNode,
  WorkflowNodeParams,
  WorkflowPromptRef,
  WorkspaceNode,
  WorkspaceNodeDTO,
  WorkspaceTake,
} from '../workspace/types'

export type {
  ModalityKind,
  SingleNodeRecipeSnapshot,
  TimelineClip,
  TimelineContent,
  TimelineTrack,
  WorkflowCamera,
  WorkflowEdge,
  WorkflowFreeGroup,
  WorkflowNodeParams,
  WorkflowPromptRef,
  WorkspaceNode,
  WorkspaceNodeDTO,
  WorkspaceTake,
}

/**
 * Agent 侧轻量自由元数据（仅用于 Flow 路由/执行器批次追踪与来源关联；
 * UI 不按业务类型硬编码分支）。
 */
export interface FlowAgentMeta {
  batchId?: string
  originNodeId?: string
  hint?: string
}

/** 纯粹画布视觉分组原语（仅承载空间归类：命名、拖拽、聚焦、折叠、解散） */
export interface FlowCanvasGroup extends WorkflowFreeGroup {
  agentMeta?: FlowAgentMeta
}

/**
 * Flow 画布节点（v2.0 极简正交模型 · 严格「1 节点 = 1 素材」）：
 * - 已砍掉画布节点内嵌 takes[] 栈（历史版本存档仅存在于正式素材库 Vault）
 * - 支持一等公民 TEXT 可编辑文本节点（content 正文）
 * - 入库为 Copy-on-Archive，`vaultNodeId` 仅作弱定位指针
 * - 隐藏指针 `galleryItemId` 仅在用户主动追问某画廊灵感怎么做出来时按需展开配方
 */
export interface FlowCanvasNode extends WorkflowNode {
  /** 可选草稿标记（主画布草稿删前免确认） */
  draft?: boolean
  /** 一等公民 TEXT 文本节点的完整可编辑正文（剧本 / 大纲 / Brief / 创意卡） */
  content?: string
  /** 正式素材库弱定位指针（Copy-on-Archive 后记录，有则可一键定位，无双向同步耦合） */
  vaultNodeId?: number | null
  /** 画廊作品隐藏指针（默认不展开配方，仅用户主动追问再按需拉取） */
  galleryItemId?: string | null
  /** Agent 侧轻量元数据 */
  agentMeta?: FlowAgentMeta
  /** 本节点产出或正文最近变更时间戳（供纯前端实时推导下游 Stale 过时提醒） */
  outputUpdatedAt?: number
  /** 上次提交生成时的上游输入快照签名（供纯前端实时推导下游 Stale 过时提醒） */
  lastRunInputSignature?: string
  /** 视频时间轴语音打点入点（秒） */
  markInSec?: number | null
  /** 视频时间轴语音打点出点（秒） */
  markOutSec?: number | null
  /** 上一次生成消耗算力 */
  lastCost?: number
}

/** 批量分镜/变体草案项（直接落成单画布草稿分组，零冗余弹窗） */
export interface FocusStageScaffoldItem {
  label: string
  toolId?: string
  prompt?: string
  content?: string
  ratio?: string
  sources?: string[]
}

/** 旧版历史存档兼容反序列化结构（载入时自动平滑迁移为普通分组） */
export interface LegacyCompareBranch {
  id: string
  label: string
  oldNodeIds: string[]
  newNodeIds: string[]
  swapped?: boolean
  createdAt?: string
}

/** 持久化在服务端 workspace_workflow_graph.graph_json 的完整数据结构 */
export interface FlowGraphPayload {
  nodes: FlowCanvasNode[]
  edges: WorkflowEdge[]
  groups: FlowCanvasGroup[]
  branches?: LegacyCompareBranch[]
  cam: WorkflowCamera
  globalSpecInject: boolean
  collapsedGroups?: Record<string, boolean>
}

/** 后端从 generation_job 投影的节点最新运行态（与可变 graph_json 解耦） */
export interface ServerNodeRunState {
  jobId: number
  jobStatus: 'PENDING' | 'RUNNING' | 'SUCCEEDED' | 'FAILED' | 'CANCELLED'
  status: 'idle' | 'running' | 'done' | 'error'
  outputFileRef?: string
  outputUrl?: string
  errorMsg?: string | null
  cost?: number
  updatedAt?: string | null
}

/** 服务端历史版本快照摘要 */
export interface FlowVersionSummary {
  id: number
  projectId: number
  versionNo: number
  label: string
  triggerType: 'AUTO' | 'MANUAL' | 'PRE_RESTORE' | 'BRANCH_SNAPSHOT' | string
  nodeCount: number
  createdAt: string
}

/** 节点右键菜单 / 添加节点菜单定位 */
export interface CanvasPopupPos {
  x: number
  y: number
  canvasX: number
  canvasY: number
  nodeId?: string | null
  edgeId?: string | null
  fromNodeId?: string | null
}

export interface FlowConfirmDialog {
  title: string
  message: string
  confirmLabel?: string
  danger?: boolean
  onConfirm: () => Promise<void> | void
}
