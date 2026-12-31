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
 * Agent 侧轻量自由元数据（仅用于 Flow 路由/执行器批次追踪、外部蓝图幂等键与来源关联；
 * UI 不按业务类型硬编码分支）。
 */
export interface FlowAgentMeta {
  batchId?: string
  originNodeId?: string
  hint?: string
  /** 外部 CLI / Blueprint 幂等定位键（全链路原样透传；手动复制/粘贴节点时剥离防冲突） */
  externalKey?: string
}

/** 托盘分组受控暗房微色阶（仅作空间托盘底色，零寄生标头皮肤） */
export type GroupSurfaceTone =
  | 'elevated'
  | 'slate'
  | 'cool'
  | 'indigo'
  | 'violet'
  | 'rose'
  | 'crimson'
  | 'warm'
  | 'amber'
  | 'teal'
  | 'done'
  | 'outline'

/** 独立平面标注原语的受控暗房色彩与字号档位 */
export type AnnotationTone = 'primary' | 'subtle' | 'warm' | 'cool' | 'done'
export type AnnotationTextSize = 'display' | 'title' | 'body' | 'caption'

/** 结构化表格卡数据（与 Markdown GFM 表格双向同步，支持增删行列与单元格直编） */
export interface FlowTableData {
  headers: string[]
  rows: string[][]
}

/** 画布独立平面元素（无框自由文本 / 独立分割线，与卡片平权归入单层分组 memberIds） */
export interface FlowCanvasAnnotation {
  id: string
  kind: 'text' | 'divider'
  x: number
  y: number
  w: number
  h?: number
  text?: string
  size?: AnnotationTextSize
  bold?: boolean
  orientation?: 'horizontal' | 'vertical'
  weight?: 1 | 2 | 3
  tone?: AnnotationTone
  /** divider 可选居中短标题 */
  label?: string
}

/** 纯空间托盘单层扁平分组（严禁嵌套分组、严禁寄生副标题或 bold_rule 顶栏皮肤） */
export interface FlowCanvasGroup extends WorkflowFreeGroup {
  /** 平权成员 ID 列表（同时容纳普通卡片节点 ID 与自由文本/分割线 annotation ID，严格单层扁平） */
  memberIds: string[]
  surface?: GroupSurfaceTone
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
  /** 一等公民 DOCUMENT 文本/表格节点的完整正文（文档正文或同步的 Markdown 表格） */
  content?: string
  /** 文档原语细分：纯文档（doc）或结构化可编辑表格卡（table） */
  docKind?: 'doc' | 'table'
  /** 结构化表格卡数据（与 content GFM 表格双向同步） */
  tableData?: FlowTableData
  /** 可选节点底边外置极简无框注脚（如 Style reference / Base image / Output image） */
  caption?: string
  /** 正式素材库弱定位指针（Copy-on-Archive 后记录，有则可一键定位，无双向同步耦合） */
  vaultNodeId?: number | null
  /** 跨项目常驻资产弱定位指针（纯 fileRef 复用，不复制到项目 Vault） */
  libraryAssetId?: number | null
  /** 画廊作品隐藏指针（默认不展开配方，仅用户主动追问再按需拉取） */
  galleryItemId?: string | null
  /** Agent 侧轻量元数据 */
  agentMeta?: FlowAgentMeta
  /** 本节点产出或正文最近变更时间戳（供纯前端实时推导下游 Stale 过时提醒） */
  outputUpdatedAt?: number
  /** 上次提交生成时的上游输入快照签名（供纯前端实时推导下游 Stale 过时提醒） */
  lastRunInputSignature?: string
  /** 视频/音频时间轴语音打点入点（秒） */
  markInSec?: number | null
  /** 视频/音频时间轴语音打点出点（秒） */
  markOutSec?: number | null
  /** 真实媒体物理时长（秒，音视频载入元数据后自动写入，供 Agent 对齐篇幅） */
  mediaDurationSec?: number | null
  /** 上一次生成消耗算力 */
  lastCost?: number
}

/** 批量分镜/变体草案项（直接落成单画布节点，零冗余弹窗） */
export interface FocusStageScaffoldItem {
  label: string
  toolId?: string
  subTool?: string
  model?: string
  prompt?: string
  content?: string
  caption?: string
  ratio?: string
  durationSec?: number
  sources?: string[]
  inputs?: Array<{ source: string; slot?: string }>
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
  annotations?: FlowCanvasAnnotation[]
  branches?: LegacyCompareBranch[]
  cam: WorkflowCamera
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
  groupId?: string | null
  edgeId?: string | null
  fromNodeId?: string | null
}

export interface CameraRequestCommon {
  instant?: boolean
  /** 若当前已在目标视野内，是否二次双击智能回退到上一视野或 100% */
  toggleReturn?: boolean
  /** 二次双击锚点（屏幕坐标） */
  anchorClient?: { x: number; y: number }
  /** 若当前已聚焦在目标视野内，优先执行深化回调（例如升级进入全屏 Hero 预览） */
  onAlreadyFocused?: () => void
  /** 克制跟焦：若目标包围盒已在当前安全视口内，则不动镜头仅闪光学脉冲 */
  restrained?: boolean
  /** 大跨度跳转启用舒缓呼吸航拍弧 */
  gentle?: boolean
}

/** 镜头运镜请求联合类型（支持节点聚焦、分组聚焦、流式底边跟焦、全局展板舞台包围盒 focus_world_box、缩放与全览） */
export type CameraRequest =
  | ({
      kind: 'fit_all' | 'focus' | 'focus_group' | 'follow_group_bottom' | 'zoom_in' | 'zoom_out' | 'reset_zoom' | 'set'
      nodeIds?: string[]
      groupId?: string
      /** focus_group 聚焦策略：smart 智能阅读(默认) | top 锁宽顶对齐大标题 | full 完整收纳整板全览 */
      fitMode?: 'smart' | 'top' | 'full'
      cam?: WorkflowCamera
    } & CameraRequestCommon)
  | ({
      kind: 'focus_world_box'
      box: { minX: number; minY: number; maxX: number; maxY: number }
    } & CameraRequestCommon)

export interface FlowConfirmDialog {
  title: string
  message: string
  confirmLabel?: string
  danger?: boolean
  onConfirm: () => Promise<void> | void
}
