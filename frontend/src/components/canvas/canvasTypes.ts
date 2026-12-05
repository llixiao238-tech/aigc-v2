/* ============================ 无限画布数据模型 ============================ */
/* 移植自开源项目 basketikun/infinite-canvas（MIT License），按本平台技术栈裁剪 */
/* Phase 4 范式反转（画布即真相、节点即内容）：
   - 业务 kind 只剩 `shot-group`（分镜登记标记），其余全部退役为普通节点
   - 节点 metadata 承载内容真相（content / fileRef）与全部来路信息
   - 无版本历史（N31）、无撤销落库（N58，撤销为前端内存栈） */

export type Position = { x: number; y: number }

/** 视口变换：平移 + 缩放（世界坐标 → 屏幕：screen = world * k + offset） */
export type ViewportTransform = { x: number; y: number; k: number }

export type CanvasNodeType = 'image' | 'text' | 'video' | 'audio' | 'group'

/**
 * 业务节点标记（Phase 4 收敛，N35）：
 * - shot-group：该组已登记为分镜（metadata.shotId = Shot.id）—— 全平台唯一业务身份
 * script / synopsis / asset / shot-text / output 全部退役；旧布局残留这些标记的节点
 * 按 type 走普通渲染，不再回写实体（N19）。
 */
export type CanvasNodeKind = 'shot-group'

export type CanvasNodeStatus = 'idle' | 'success' | 'loading' | 'error'

export type CanvasBackgroundMode = 'dots' | 'lines' | 'blank'

/** 节点生成入参记忆（N25：按节点记忆；未选中节点时用画布根 defaultGen） */
export type NodeLastGen = {
  type: 'image' | 'video' | 'text'
  prompt?: string
  model?: string
  aspectRatio?: string
  resolution?: string
  duration?: number
  count?: number
  mode?: string
  /** 采样种子（固定后同参可确定性复现） */
  seed?: number
  createdAt?: string
}

/** 手动导入来源标记（N73：不建 Output 行、不参与"内容已丢失"判定） */
export type NodeImportedFrom = {
  source: '本地上传' | '用户素材' | '项目素材' | '分镜素材' | '项目产出' | '分镜产出'
  fileName?: string
  importedAt?: string
}

/** 生成失败类型（与后端 JobFailureKind 同名；学生只看类型名，原文只给管理端） */
export type GenFailKind =
  | 'TOKEN_INSUFFICIENT'
  | 'BAD_REFERENCE'
  | 'CONTENT_REJECTED'
  | 'INVALID_PARAM'
  | 'MODEL_UNAVAILABLE'
  | 'PLATFORM_UNAVAILABLE'
  | 'UNKNOWN'

export type CanvasNodeMetadata = {
  /** 文本节点正文（唯一真相）；媒体节点运行时 URL（真相在 fileRef） */
  content?: string
  /** IndexedDB 持久化键（遗留兼容，写通道已停用） */
  storageKey?: string
  status?: CanvasNodeStatus
  errorDetails?: string
  fontSize?: number
  naturalWidth?: number
  naturalHeight?: number
  bytes?: number
  mimeType?: string
  durationMs?: number
  /** 所属分组 id（弱引用，group 节点被删除时子节点自动解组） */
  groupId?: string
  /** 媒体文件在平台侧的引用（{scope}/{ownerKey}/{uuid}.{ext}），生成/上传后回填 */
  fileRef?: string

  /* ---- 业务标记（Phase 4 仅剩分镜登记与定稿两处） ---- */
  /** 业务标记：仅 `shot-group`（分镜登记） */
  kind?: CanvasNodeKind
  /** 兼容旧布局：shot-group 组的实体 id（新数据写 shotId） */
  entityId?: number
  /** shot-group：分镜登记标记（Shot.id） */
  shotId?: number
  /** shot-group：分镜序号（sortOrder 排名，组头 #N 徽章） */
  shotIndex?: number
  /** shot-group：景别（组头专业徽章） */
  shotSize?: string
  /** shot-group：运镜方式（组头专业徽章） */
  shotCameraMove?: string
  /** shot-group：设计时长（秒，组头专业徽章） */
  shotDuration?: number
  /** shot-group 内负责承载 Shot.description 的文本节点标记（双向同步锚点） */
  shotDoc?: boolean
  /** 该文本节点最后一次与 Shot.description 达成一致的内容（冲突检测） */
  shotDocSynced?: string
  /** 定稿标记（真相在节点；仅视频产出有效，N44；后端 PUT 布局时派生回写） */
  isFinal?: boolean
  /** 产出实体 id（单值指向，N31；重复生成直接覆盖） */
  outputId?: number
  /** 按节点记忆的生成入参（N25） */
  lastGen?: NodeLastGen
  /** 节点独立 agent 记忆：选中该节点时的提示词草稿（切回节点即恢复） */
  agentPrompt?: string
  /** 节点独立 agent 记忆：选中该节点时的参考条（切回节点即恢复） */
  agentRefs?: { key: string; fileRef: string; name: string }[]
  /** 手动参考关系（N34：从右端口拖出 / 生成时带上；线的真相） */
  refNodeIds?: string[]
  /** 生成任务态（N42/N48；刷新后据此恢复轮询） */
  genJobId?: number
  genStatus?: 'generating' | 'failed'
  genFailKind?: GenFailKind
  /** 后端下发的类型中文名，节点直接展示；缺失时按 genFailKind 查本地表 */
  genFailLabel?: string
  genError?: string
  /** 手动导入来源（N73） */
  importedFrom?: NodeImportedFrom
  /** 成片段：拼接任务 id（N50；不建 Output 行） */
  composeJobId?: number
  composeStatus?: 'generating' | 'failed'
}

export type CanvasNodeData = {
  id: string
  type: CanvasNodeType
  title: string
  position: Position
  width: number
  height: number
  metadata?: CanvasNodeMetadata
  /** 渲染层级（越大越靠上），缺省按数组顺序 */
  zOrder?: number
  /** 图层面板显隐 */
  hidden?: boolean
  /** 锁定后不可拖拽/选择/编辑 */
  locked?: boolean
}

export type CanvasConnection = {
  id: string
  fromNodeId: string
  toNodeId: string
}

export type CanvasProject = {
  id: string
  title: string
  /** 主画布标记（服务端 canvas_layout.is_main） */
  isMain?: boolean
  /** 业务初始化标记（layoutJson.bizInit）：默认注入（素材区+创作区+剧本节点）只做一次 */
  bizInit?: boolean
  createdAt: string
  updatedAt: string
  nodes: CanvasNodeData[]
  connections: CanvasConnection[]
  backgroundMode: CanvasBackgroundMode
  viewport: ViewportTransform
  /** 画布根的"新建节点"默认生成入参（N25/N63；未选中节点时右栏回填这份） */
  defaultGen?: NodeLastGen
  /** 关系线显示档位（N33；默认 innermost，选择记忆存画布根） */
  connectionMode?: ConnectionDisplayMode
}

/** 关系线显示四档（N33；默认第 2 档，记忆存画布根） */
export type ConnectionDisplayMode = 'none' | 'innermost' | 'all-groups' | 'all'

export type ConnectionHandle = {
  nodeId: string
  handleType: 'source' | 'target'
}

export type SelectionBox = {
  startWorldX: number
  startWorldY: number
  currentWorldX: number
  currentWorldY: number
  additive: boolean
  initialSelectedNodeIds: string[]
}

export type ContextMenuState =
  | { type: 'node'; x: number; y: number; nodeId: string }
  | { type: 'connection'; x: number; y: number; fromNodeId: string; toNodeId: string }
  | { type: 'background'; x: number; y: number; worldX: number; worldY: number }

/** 灯箱预览目标（N51：图片原尺寸 / 视频播放 / 文本放大预览并编辑） */
export type LightboxTarget = {
  kind: 'image' | 'video' | 'text'
  /** 展示地址（/api/files/… 或 objectURL）；text 时为空串 */
  src: string
  title?: string
  /** text 放大预览：正文内容 */
  content?: string
  /** text 放大预览：对应画布节点 id，保存时用于回写 */
  nodeId?: string
}

export type CanvasHistoryEntry = {
  nodes: CanvasNodeData[]
  connections: CanvasConnection[]
}
