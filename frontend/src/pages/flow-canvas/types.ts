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

/** 单个工具节点内部的历史生成版本（Take Stack） */
export interface FlowNodeTake {
  id: string
  url: string
  fileRef?: string
  prompt?: string
  model?: string
  cost?: number
  createdAt: string
}

/**
 * Agent 侧轻量自由元数据（仅用于 Flow 路由/执行器做批量清场、配对互换与近因指代；
 * UI 不按业务类型硬编码分支，而是由 draft 与能力推导驱动）。
 */
export interface FlowAgentMeta {
  batchId?: string
  pairGroupId?: string
  pairedNodeIds?: string[]
  swapped?: boolean
  originNodeId?: string
  hint?: string
}

/** 统一画布分组原语（普通工作分组 & 草稿分组） */
export interface FlowCanvasGroup extends WorkflowFreeGroup {
  /** 唯一临时层级：草稿分组支持一键清场（仅删仍为草稿的成员，自动保留已转正节点） */
  draft?: boolean
  /** Agent 侧自由元数据（如对比配对关系 pairedNodeIds / swapped） */
  agentMeta?: FlowAgentMeta
}

/**
 * Flow 画布节点（极简正交模型 + 完整向后兼容旧版 WorkflowNode JSON）：
 * - 画布全为工作态；仅 `draft?: true` 标识草稿级对象（删/清免确认，参与创作操作自动转正）
 * - 入库为 Copy-on-Archive，`vaultNodeId` 仅作弱定位指针（点一下定位素材库，无双向同步耦合）
 * - 工具节点自带 `takes[]` 历史栈与派生型上游过时检测（`outputUpdatedAt` / `lastRunInputSignature`）
 */
export interface FlowCanvasNode extends WorkflowNode {
  /** 唯一临时层级（草稿态）：视觉更轻、删除免确认、连线/编辑/运行/入库后无感自动转正 */
  draft?: boolean
  /** 正式素材库弱定位指针（Copy-on-Archive 后记录，有则可一键定位，不强制双向同步） */
  vaultNodeId?: number | null
  /** Agent 侧自由元数据（批次/配对来源/语义线索，不驱动 UI 硬编码类型） */
  agentMeta?: FlowAgentMeta
  /** 工具节点内部历史生成栈（<=1 条时静默隐形，>=2 条时可原地切换或一键展开为草稿组对比） */
  takes?: FlowNodeTake[]
  /** 当前展示与供下游引用的主 Take ID */
  activeTakeId?: string | null
  /** 本节点产出最近变更时间戳（供纯前端实时推导下游 Stale 过时状态） */
  outputUpdatedAt?: number
  /** 上次提交生成时的上游输入快照签名（供纯前端实时推导 Stale 过时状态） */
  lastRunInputSignature?: string
  /** 视频时间轴语音打点入点（秒） */
  markInSec?: number | null
  /** 视频时间轴语音打点出点（秒） */
  markOutSec?: number | null
  /** 上一次生成消耗算力 */
  lastCost?: number
}

/** 旧版历史存档兼容反序列化结构（载入时自动迁移为统一 draft FlowCanvasGroup） */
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
  /** 仅用于兼容读取旧版已保存图谱，新保存全部统一收敛到 groups */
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

/** 篇章 1：画布视觉澄清选项色卡（如「哪种绿色」→ 4 张方形色卡） */
export interface FlowVisualSwatch {
  index: number
  label: string
  colorHex?: string
  imageUrl?: string
  promptSnippet?: string
}

export interface FlowClarifySwatchState {
  question: string
  anchorNodeId?: string | null
  swatches: FlowVisualSwatch[]
  createdAt: number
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
