import { api } from '../../../api/client'
import { SKILL_BLUEPRINTS } from '../flowDebugSkillContent'
import { findToolById, isProcessTool, resolveProcessSubTool } from '../../workspace/atomicTools'
import {
  buildModelParamPatch,
  listActiveModelsSummary,
  resolveFlowModel,
} from '../../workspace/flow/flowModelResolver'
import { normalizeSlotKey, syncPromptRefOnRewire } from '../../workspace/flow/flowSlotUtils'
import type { FlowToolCallDelta } from '../../workspace/flow/flowSseClient'
import type { FlowToolCall } from '../../workspace/flow/flowTypes'
import { nodeMatchesModality } from '../../workspace/toolInputs'
import { getNodeMediaEl } from '../components/VideoInlineScrubber'
import { useCanvasFlowStore } from '../stores/canvasFlowStore'
import { findFreeFlowBatchPositions, useCanvasGraphStore } from '../stores/canvasGraphStore'
import { useCanvasUiStore } from '../stores/canvasUiStore'
import { useCanvasVaultStore } from '../stores/canvasVaultStore'
import type {
  AnnotationTextSize,
  AnnotationTone,
  FlowCanvasAnnotation,
  FlowCanvasGroup,
  FlowCanvasNode,
  GroupSurfaceTone,
} from '../types'
import {
  ensureFullGalleryCatalog,
  findGalleryItemRecipe,
  galleryHitToDraftNode,
  searchPlatformGallery,
} from '../utils/gallerySearch'
import {
  getFlowToolInputParams,
  hasAnyConnectedEdges,
  preservePromptAnchors,
  resolveFlowInputBindings,
} from '../utils/nodeDerivation'
import { getLastUserCameraInteractionAt } from '../utils/cameraFraming'
import {
  computeGroupFrameRect,
  estimateTextCardSize,
  getGroupMemberIds,
  measureAnnotationWorldBox,
  measureCollapsedGroupPillBox,
  measureGroupWorldBox,
  measureNodeWorldBox,
  type WorldBox,
} from '../utils/worldGeometry'
import {
  EDITORIAL_BOARD_W,
  SHELF_COL_GAP,
  SHELF_ROW_GAP,
  allocateParallelBatchPosition,
  allocateStreamingBoardAnnotation,
  collectCanvasObstacleBoxes,
  compactGroupAfterNodeDeletion,
  computeEditorialBoardLayout,
  estimatePendingCreateBox,
  nudgeAnnotationClearOfObstacles,
  reconcileStreamingBoardVertical,
  recordParallelBatchNode,
  recordStreamingBoardAnnotation,
  relayoutEditorialBoardBatch,
  type BoardColumn,
  type EditorialBoardLayoutResult,
  type EditorialPlacedNode,
  type ParallelGroupBatchState,
  type StreamingBoardItem,
} from './editorialLayout'
import { computeTableColumnMetrics, extractMarkdownTableData, tryParseMarkdownTableData } from '../utils/tableDataUtils'
import { parseMarkdownBoardBlocks, type ParsedMarkdownBoardBlock } from './markdownBoardParser'

export {
  computeEditorialBoardLayout,
  relayoutEditorialBoardBatch,
  type BoardColumn,
  type EditorialBoardLayoutResult,
  type EditorialPlacedNode,
  type ParallelGroupBatchState,
}

function normalizeGroupSurface(raw: unknown): GroupSurfaceTone | undefined {
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : ''
  if (s === 'elevated' || s === 'warm' || s === 'cool' || s === 'done' || s === 'outline') return s
  return undefined
}

function normalizeAnnTone(raw: unknown): AnnotationTone {
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : ''
  if (s === 'primary' || s === 'subtle' || s === 'warm' || s === 'cool' || s === 'done') return s
  return 'primary'
}

function normalizeAnnTextSize(raw: unknown): AnnotationTextSize {
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : ''
  if (s === 'display' || s === 'title' || s === 'body' || s === 'caption') return s
  return 'body'
}

function normalizeBoardColumn(raw: unknown): BoardColumn {
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : ''
  if (s === 'left' || s === 'right') return s
  return 'full'
}

function clampVideoDurationSec(raw: unknown): number {
  const n = Number(raw)
  if (!Number.isFinite(n)) return 5
  return Math.max(2, Math.min(45, Math.round(n)))
}

export interface FlowExecContext {
  projectId: number
  hoveredNodeId: string | null
  signal?: AbortSignal
  userTranscript?: string
  createdNodeIds: string[]
  affectedNodeIds: string[]
  undoPushed: boolean
  /** 首次 pushUndo 时的 canvasGraphStore.undoEpoch，用于感知流中途用户按 Ctrl+Z / 手动编辑 */
  undoEpochAtPush: number | null
  /** 流中途检测到用户撤销/手工变动，保护已撤回批次不被覆盖复活 */
  abortedByUserUndo: boolean
  /** 各新建卡初落坐标快照，供 relayoutEditorialBoardBatch 跳过流中途被用户手动拖走 (>24px) 的卡片 */
  initialPlacedCoords: Record<string, { x: number; y: number }>
  /** 同轮并行多单卡自动成展板（按 group_label 或 target_group 归组） */
  parallelGroupBatches: Record<string, ParallelGroupBatchState>
  /** 同轮未带 group_label 顺序落位的自由文本/分割线/文本卡（>=2 项且含自由文本/分割线时自动升格为统一活体展板） */
  looseTurnItems: StreamingBoardItem[]
  /** 流式 tool_call_delta 已提前挂上画布的占位实体（终态 tool_call 到达时原地核销，零重复落卡） */
  streamingEntries: Record<
    string,
    { kind: 'node' | 'annotation'; id: string; batchKey?: string; role: StreamingBoardItem['role'] }
  >
  /** doc_kind="board" 单调用流式 Markdown 展板状态（按块原地递增更新为真实 5 类独立原语，永不中途截断） */
  markdownBoardStates: Record<
    string,
    {
      batchKey: string
      groupLabel: string
      column: BoardColumn
      entries: Array<{
        blockKind: ParsedMarkdownBoardBlock['kind']
        entityKind: 'annotation' | 'node'
        id: string
      }>
    }
  >
  /** 同轮存在 parallelGroupBatches 时延迟至 finalizeFlowExec 建组重排后落位的 canvas_layout_element(add) 调用 */
  deferredLayoutCalls: FlowToolCall[]
  /** 轮次起始灵感草稿顺序快照（即使同轮先前工具已将 图1 promote 为 draft=false，仍保 图1/图2 稳定不漂移） */
  inspirationOrderIds: string[]
  /** 本轮已见/已清灵感图 URL 集合，确保换一批 100% 排重不零换图 */
  seenInspirationUrls: Set<string>
  inspectPayload: string | null
  cameraFocusIds: string[]
  /** 本轮发生实际内容修改（正文/表格/提示词）的节点 ID 列表，供收尾温和推近聚焦 */
  contentEditedNodeIds: string[]
  /** 本轮被修改的自由文本标注 ID 列表（tN），供收尾跟镜聚焦 */
  editedAnnIds: string[]
  requestFitAll: boolean
  /** 本轮开始时间戳（performance.now），用于识别流式途中用户是否手动拖/缩放画布以立即礼让镜头 */
  turnStartPerfMs: number
  /** 流式底边顺滑跟焦节流时间戳（>=240ms） */
  lastFollowPanMs: number
  /** 显式镜头移动请求时关闭克制跟焦 */
  forceCameraMove?: boolean
}

/** 将色卡选项渲染为可接入任意工作流的纯色 PNG 数据 URL（作为普通图像素材节点上画布） */
function renderSwatchImageDataUrl(label: string, colorHex: string): string {
  if (typeof document === 'undefined') return ''
  const cvs = document.createElement('canvas')
  cvs.width = 640
  cvs.height = 360
  const ctx = cvs.getContext('2d')
  if (!ctx) return ''
  const hex = /^#[0-9a-f]{3,8}$/i.test(colorHex) ? colorHex : '#27272a'
  ctx.fillStyle = hex
  ctx.fillRect(0, 0, cvs.width, cvs.height)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)'
  ctx.fillRect(0, cvs.height - 64, cvs.width, 64)
  ctx.fillStyle = '#0b0b0d'
  ctx.font = '700 22px "Noto Sans SC", "PingFang SC", sans-serif'
  ctx.textBaseline = 'middle'
  ctx.fillText(label, 28, cvs.height - 32)
  ctx.fillStyle = 'rgba(11, 11, 13, 0.55)'
  ctx.font = '600 16px "JetBrains Mono", monospace'
  ctx.textAlign = 'right'
  ctx.fillText(hex.toUpperCase(), cvs.width - 28, cvs.height - 32)
  return cvs.toDataURL('image/png')
}

export interface FlowSingleExecResult {
  ok: boolean
  toolResultText: string
  uiSummary: string
  needsReActInspect?: boolean
}

/**
 * 统一短字幕通道（硬限 <=24 字）：
 * - 绝不覆写已激活的 pendingConfirm 高危确认态；
 * - 仅真问句（句尾含 ？/?）才进入 clarifying 态常驻，纯告知/提醒句正常自动淡出不锁态。
 */
function applyOptionalSay(rawSay: unknown) {
  if (typeof rawSay !== 'string') return
  const clean = rawSay.replace(/\s+/g, ' ').trim()
  if (!clean) return
  const f = useCanvasFlowStore.getState()
  if (f.pendingConfirm) return
  const clipped = clean.length > 24 ? `${clean.slice(0, 23)}…` : clean
  f.setWorkStage('')
  f.setAgentReply(clipped)
  if (/[？?]\s*$/.test(clipped)) {
    f.setStatus('clarifying')
  }
}

export function createFlowExecContext(
  projectId: number,
  hoveredNodeId: string | null,
  signal?: AbortSignal,
  userTranscript?: string,
): FlowExecContext {
  return {
    projectId,
    hoveredNodeId,
    signal,
    userTranscript,
    createdNodeIds: [],
    affectedNodeIds: [],
    undoPushed: false,
    undoEpochAtPush: null,
    abortedByUserUndo: false,
    initialPlacedCoords: {},
    parallelGroupBatches: {},
    looseTurnItems: [],
    streamingEntries: {},
    markdownBoardStates: {},
    deferredLayoutCalls: [],
    inspirationOrderIds: getSortedInspirationDrafts().map((n) => n.id),
    seenInspirationUrls: new Set<string>(),
    inspectPayload: null,
    cameraFocusIds: [],
    contentEditedNodeIds: [],
    editedAnnIds: [],
    requestFitAll: false,
    turnStartPerfMs: typeof performance !== 'undefined' ? performance.now() : Date.now(),
    lastFollowPanMs: 0,
  }
}

function readUndoEpoch(): number {
  const st = useCanvasGraphStore.getState() as { undoEpoch?: number }
  return typeof st.undoEpoch === 'number' ? st.undoEpoch : 0
}

function ensureUndoOnce(ctx: FlowExecContext) {
  const curEpoch = readUndoEpoch()
  if (!ctx.undoPushed) {
    useCanvasGraphStore.getState().pushUndo()
    ctx.undoPushed = true
    ctx.undoEpochAtPush = readUndoEpoch()
    return
  }
  // 流中途用户按 Ctrl+Z / Redo / 手动操作导致 undoEpoch 变化：立即补压新 Undo 帧防止打穿 Undo 栈
  if (ctx.undoEpochAtPush != null && curEpoch !== ctx.undoEpochAtPush) {
    ctx.abortedByUserUndo = true
    useCanvasGraphStore.getState().pushUndo()
    ctx.undoEpochAtPush = readUndoEpoch()
  }
}

function handleOf(nodeId: string): string {
  const map = useCanvasFlowStore.getState().stickyHandleByNodeId
  const n = map[nodeId]
  return n != null ? `#${n}` : nodeId
}

function annHandleOf(annId: string): string {
  const map = useCanvasFlowStore.getState().stickyAnnHandleById
  const n = map[annId]
  return n != null ? `t${n}` : annId
}

/** 将自由文本短句柄 (t1 / T1 / 原始 annId) 解析为画布自由文本原语 */
function resolveAnnotationRef(raw: unknown): FlowCanvasAnnotation | null {
  const s = String(raw || '').trim()
  if (!s) return null
  const g = useCanvasGraphStore.getState()
  const f = useCanvasFlowStore.getState()
  const textAnnIds = g.annotations
    .filter((a) => a.kind === 'text' && Boolean(a.text?.trim()))
    .map((a) => a.id)
  f.ensureStickyAnnHandles(textAnnIds)
  const annMap = useCanvasFlowStore.getState().stickyAnnHandleById
  const m = s.match(/^t(\d+)$/i)
  if (m) {
    const num = Number(m[1])
    const foundId = Object.keys(annMap).find((id) => annMap[id] === num)
    if (foundId) return g.annotations.find((a) => a.id === foundId) || null
    return null
  }
  if (s.startsWith('ann_')) {
    return g.annotations.find((a) => a.id === s) || null
  }
  return null
}

/** 清洗自由文本误带的 Markdown 标题井号（如 "# 20s 战斗分镜" → "20s 战斗分镜"） */
function sanitizeAnnotationText(raw: string): string {
  return String(raw ?? '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.replace(/^\s*#{1,6}\s+/, ''))
    .join('\n')
    .trim()
}

/** 对比新旧表格，精确返回整行新增行索引、原有行变动单元格("ri:ci")及所有变动行索引 */
function diffTableChanges(
  prev: { headers: string[]; rows: string[][] } | undefined,
  next: { headers: string[]; rows: string[][] } | undefined,
): { changedRows: number[]; addedRows: number[]; changedCells: string[] } {
  if (!next || !next.rows.length) return { changedRows: [], addedRows: [], changedCells: [] }
  if (!prev || !prev.rows.length) {
    const all = next.rows.map((_, i) => i)
    return { changedRows: all, addedRows: all, changedCells: [] }
  }
  const changedRows: number[] = []
  const addedRows: number[] = []
  const changedCells: string[] = []
  for (let i = 0; i < next.rows.length; i++) {
    const a = prev.rows[i]
    const b = next.rows[i]
    if (!a) {
      addedRows.push(i)
      changedRows.push(i)
      continue
    }
    let rowModified = false
    const maxCols = Math.max(a.length, b.length)
    for (let ci = 0; ci < maxCols; ci++) {
      if ((a[ci] || '').trim() !== (b[ci] || '').trim()) {
        changedCells.push(`${i}:${ci}`)
        rowModified = true
      }
    }
    if (rowModified) changedRows.push(i)
  }
  return { changedRows, addedRows, changedCells }
}

/** 修改或删除展板内自由文本（tN）后，按原纵深阅读序无损收紧同列垂直间距，避免留出空白洞 */
function reconcileGroupVerticalAfterEdit(groupId: string): void {
  const st = useCanvasGraphStore.getState()
  const grp = st.groups.find((gr) => gr.id === groupId)
  if (!grp || st.collapsedGroups[grp.id]) return
  const memberIds = getGroupMemberIds(grp)
  if (memberIds.length < 2) return

  type ColItem = { kind: 'node' | 'annotation'; id: string; x: number; y: number; h: number; gapAfter: number }
  const items: ColItem[] = []
  for (const mid of memberIds) {
    const nd = st.nodes.find((n) => n.id === mid)
    if (nd) {
      const box = measureNodeWorldBox(nd, st.expandedIds.includes(nd.id))
      items.push({ kind: 'node', id: nd.id, x: nd.x, y: nd.y, h: Math.max(40, box.maxY - box.minY), gapAfter: 24 })
      continue
    }
    const ann = st.annotations.find((a) => a.id === mid)
    if (ann) {
      const box = measureAnnotationWorldBox(ann, false)
      const gapAfter = ann.kind === 'divider' ? 22 : ann.size === 'display' ? 14 : ann.size === 'title' ? 12 : 16
      items.push({ kind: 'annotation', id: ann.id, x: ann.x, y: ann.y, h: Math.max(20, box.maxY - box.minY), gapAfter })
    }
  }
  if (items.length < 2) return

  // 按列簇（|x1-x2| <= 80）分别自顶向下收紧，保留多栏展板的左右栏结构
  const cols: { anchorX: number; list: ColItem[] }[] = []
  for (const it of [...items].sort((a, b) => a.x - b.x || a.y - b.y)) {
    const c = cols.find((b) => Math.abs(b.anchorX - it.x) <= 80)
    if (c) c.list.push(it)
    else cols.push({ anchorX: it.x, list: [it] })
  }

  st.runTransaction(
    () => {
      const gTx = useCanvasGraphStore.getState()
      for (const col of cols) {
        if (col.list.length < 2) continue
        col.list.sort((a, b) => a.y - b.y)
        let cursorY = col.list[0].y
        for (let idx = 0; idx < col.list.length; idx++) {
          const it = col.list[idx]
          const extraCardHead = idx > 0 && it.kind === 'node' ? 44 : 0
          const targetY = Math.round(cursorY + extraCardHead)
          if (Math.abs(targetY - it.y) > 2) {
            if (it.kind === 'node') {
              gTx.updateNode(it.id, { y: targetY }, { skipUndo: true })
            } else {
              gTx.updateAnnotation(it.id, { y: targetY }, { skipUndo: true, skipPersist: true })
            }
          }
          cursorY = targetY + it.h + it.gapAfter
        }
      }
    },
    { skipUndo: true },
  )
  void useCanvasGraphStore.getState().persistGraph()
}

function getSortedInspirationDrafts(): FlowCanvasNode[] {
  const g = useCanvasGraphStore.getState()
  const f = useCanvasFlowStore.getState()
  return g.nodes
    .filter((n) => Boolean(n.draft && (n.agentMeta?.hint?.startsWith('inspiration') || n.isInspiration)))
    .sort((a, b) => (f.stickyHandleByNodeId[a.id] ?? 999) - (f.stickyHandleByNodeId[b.id] ?? 999))
}

/** 按轮次稳定的灵感序号解析 图1/图2...（兼容同轮已 promote 为 draft=false 的保留节点，绝不漂移到旧 图2） */
function resolveInspirationNodeAt(idx: number, ctx: FlowExecContext): FlowCanvasNode | null {
  if (idx < 0) return null
  const g = useCanvasGraphStore.getState()
  if (ctx.inspirationOrderIds.length > idx) {
    const pinnedId = ctx.inspirationOrderIds[idx]
    const pinnedNode = g.nodes.find((n) => n.id === pinnedId)
    if (pinnedNode) return pinnedNode
  }
  const liveDrafts = getSortedInspirationDrafts()
  return liveDrafts[idx] || null
}

/** 判断用户话术是否为纯检索/定位/聚焦意图（无需额外触发 ReAct 二次思考跳数） */
function isPureLocateIntent(transcript?: string): boolean {
  const t = (transcript || '').trim()
  if (!t) return false
  const actionOrQuestionRe =
    /(?:改|修改|换成|替换|重写|编辑|删|移除|清空|连|接|生图|生成|生视频|出图|出片|运行|跑|复制|克隆|放大|扩图|修图|去背景|抠图|对比|剪辑|导入|导出|合并|分组|排版|重排|总结|分析|提取|翻译|扩写|润色|续写|配音|配乐|做成|改成|转成|变成|加个|建个|做个|生个|写|什么|怎么|为什么|多少|哪些|几个|有啥|讲了|内容是|\bedit\b|\bupdate\b|\bchange\b|\breplace\b|\bdelete\b|\bremove\b|\bcreate\b|\bgenerate\b|\brun\b|\bconnect\b|\bwire\b|\banalyze\b|\bsummarize\b|\bexplain\b|\bwhat\b|\bhow\b|\bwhy\b)/i
  if (actionOrQuestionRe.test(t)) return false
  const locateRe =
    /(?:找|搜|检索|定位|在哪|去哪|跳到|切到|聚焦|选中|高亮|拉近|拉到|带我去看|给我看|看下|看一下|看看|find|locate|search|jump|focus|select|show me|where)/i
  return locateRe.test(t)
}

/** 将短句柄 (#1 / $FOCUS / $HOVERED / $CREATED_1 / $LAST_CREATED / 图1 / m12 / 名称) 解析为画布节点 */
function resolveNodeRef(
  raw: unknown,
  ctx: FlowExecContext,
  opts?: { allowCreateFromMaterial?: boolean },
): FlowCanvasNode | null {
  if (raw == null) return null
  const s = String(raw).trim()
  if (!s) return null

  const g = useCanvasGraphStore.getState()
  const f = useCanvasFlowStore.getState()
  const v = useCanvasVaultStore.getState()

  if (s === '$LAST_CREATED') {
    const lastId = ctx.createdNodeIds[ctx.createdNodeIds.length - 1]
    return lastId ? g.nodes.find((n) => n.id === lastId) || null : null
  }
  const createdMatch = s.match(/^\$CREATED_(\d+)$/i)
  if (createdMatch) {
    const idx = Number(createdMatch[1]) - 1
    const id = ctx.createdNodeIds[idx]
    return id ? g.nodes.find((n) => n.id === id) || null : null
  }
  if (s === '$HOVERED') {
    return ctx.hoveredNodeId ? g.nodes.find((n) => n.id === ctx.hoveredNodeId) || null : null
  }
  if (s === '$FOCUS') {
    const fid = f.focusNodeId || g.selectedIds[0] || ctx.createdNodeIds[ctx.createdNodeIds.length - 1]
    return fid ? g.nodes.find((n) => n.id === fid) || null : null
  }

  const direct = g.nodes.find((n) => n.id === s)
  if (direct) return direct

  const hashMatch = s.match(/^#?(\d+)$/)
  if (hashMatch) {
    const num = Number(hashMatch[1])
    const foundEntry = Object.entries(f.stickyHandleByNodeId).find(([, vNum]) => vNum === num)
    if (foundEntry) {
      return g.nodes.find((n) => n.id === foundEntry[0]) || null
    }
  }

  const inspMatch = s.match(/^图(\d+)$/)
  if (inspMatch) {
    const idx = Number(inspMatch[1]) - 1
    const hitInsp = resolveInspirationNodeAt(idx, ctx)
    if (hitInsp) return hitInsp
  }

  const matMatch = s.match(/^m(\d+)$/i)
  if (matMatch) {
    const matId = Number(matMatch[1])
    const existing = g.nodes.find((n) => n.materialNodeId === matId || n.vaultNodeId === matId)
    if (existing) return existing
    if (opts?.allowCreateFromMaterial) {
      const mat = v.materials.find((m) => m.id === matId)
      if (mat) {
        ensureUndoOnce(ctx)
        let newId = ''
        g.runTransaction(
          () => {
            newId = useCanvasGraphStore.getState().addSourceFromMaterial(mat)
          },
          { skipUndo: true },
        )
        if (newId) {
          ctx.createdNodeIds.push(newId)
          useCanvasFlowStore.getState().ensureStickyHandles(useCanvasGraphStore.getState().nodes.map((n) => n.id))
          return useCanvasGraphStore.getState().nodes.find((n) => n.id === newId) || null
        }
      }
    }
  }

  const low = s.toLowerCase()
  return (
    g.nodes.find((n) => n.title.toLowerCase() === low) ||
    g.nodes.find((n) => n.title.toLowerCase().includes(low)) ||
    null
  )
}

/**
 * 灵感草稿专用 keep_refs 解析器：
 * 遇裸数字 "1"/"2" 或 "图1"/"第1张" 时优先映射当前灵感草稿第 N 张，
 * 杜绝与普通画布节点 #1 碰撞导致误删保留图；显式 #N 或非数字引用才走全局解析。
 */
function resolveInspirationKeepNodes(rawRefs: unknown, ctx: FlowExecContext): FlowCanvasNode[] {
  if (!Array.isArray(rawRefs) || !rawRefs.length) return []
  const out: FlowCanvasNode[] = []
  const seen = new Set<string>()
  for (const item of rawRefs) {
    const s = String(item ?? '').trim()
    if (!s) continue
    const bareOrFig = s.match(/^(?:图|第)?(\d+)(?:张|个|号)?$/)
    if (bareOrFig) {
      const idx = Number(bareOrFig[1]) - 1
      const hitInsp = resolveInspirationNodeAt(idx, ctx)
      if (hitInsp) {
        if (!seen.has(hitInsp.id)) {
          seen.add(hitInsp.id)
          out.push(hitInsp)
        }
        continue
      }
    }
    const resolved = resolveNodeRef(s, ctx)
    if (resolved && !seen.has(resolved.id)) {
      seen.add(resolved.id)
      out.push(resolved)
    }
  }
  return out
}

function resolveGroupRef(raw: unknown) {
  const s = String(raw || '').trim()
  if (!s) return null
  const g = useCanvasGraphStore.getState()
  const idxMatch = s.match(/^g(\d+)$/i)
  if (idxMatch) return g.groups[Number(idxMatch[1]) - 1] || null
  return g.groups.find((x) => x.id === s || x.label === s) || null
}

const CLEAR_ALL_ALIAS_RE = /^(ALL|\*|全部|所有|清空|全部节点|所有节点|清空画布)$/i

function resolveNodeList(
  rawList: unknown,
  ctx: FlowExecContext,
  allFilter?: (n: FlowCanvasNode) => boolean,
): FlowCanvasNode[] {
  const g = useCanvasGraphStore.getState()
  if (!Array.isArray(rawList)) return []
  if (rawList.some((x) => CLEAR_ALL_ALIAS_RE.test(String(x || '').trim()))) {
    return allFilter ? g.nodes.filter(allFilter) : [...g.nodes]
  }
  const out: FlowCanvasNode[] = []
  const seen = new Set<string>()
  for (const item of rawList) {
    const grp = resolveGroupRef(item)
    if (grp) {
      for (const nid of grp.nodeIds) {
        const mn = g.nodes.find((x) => x.id === nid)
        if (mn && !seen.has(mn.id) && (!allFilter || allFilter(mn))) {
          seen.add(mn.id)
          out.push(mn)
        }
      }
      continue
    }
    const hit = resolveNodeRef(item, ctx, { allowCreateFromMaterial: true })
    if (hit && !seen.has(hit.id) && (!allFilter || allFilter(hit))) {
      seen.add(hit.id)
      out.push(hit)
    }
  }
  return out
}

function formatGroupAnnotationsForReAct(grp: FlowCanvasGroup, groupHandle: string): string {
  const g = useCanvasGraphStore.getState()
  const f = useCanvasFlowStore.getState()
  const allTextAnnIds = g.annotations
    .filter((a) => a.kind === 'text' && Boolean(a.text?.trim()))
    .map((a) => a.id)
  f.ensureStickyAnnHandles(allTextAnnIds)
  const memberSet = new Set(getGroupMemberIds(grp))
  const textAnns = g.annotations
    .filter((a) => memberSet.has(a.id) && a.kind === 'text' && Boolean(a.text?.trim()))
    .sort((a, b) => (Math.abs(a.y - b.y) <= 40 ? a.x - b.x : a.y - b.y))
  if (!textAnns.length) return ''
  const bodyLines = textAnns.map((a) => {
    const t = (a.text || '').trim()
    const th = annHandleOf(a.id)
    if (a.size === 'display') return `[${th}] # ${t}`
    if (a.size === 'title') return `[${th}] ## ${t}`
    return `[${th}] ${t}`
  })
  const full = bodyLines.join('\n')
  return `${groupHandle}「${grp.label}」[展板自由文本 len=${full.length}字，可用 canvas_update_node/canvas_delete_nodes 传 tN 直接改删] content="""\n${full}\n"""`
}

function formatNodeDetailsForReAct(
  nodes: FlowCanvasNode[],
  extraVaultRefs?: string[],
  extraGroups?: Array<{ grp: FlowCanvasGroup; handle: string }>,
): string {
  const g = useCanvasGraphStore.getState()
  const v = useCanvasVaultStore.getState()
  const groupLines: string[] = []
  if (extraGroups?.length) {
    const seenGrp = new Set<string>()
    for (const item of extraGroups) {
      if (seenGrp.has(item.grp.id)) continue
      seenGrp.add(item.grp.id)
      const block = formatGroupAnnotationsForReAct(item.grp, item.handle)
      if (block) groupLines.push(block)
    }
  }
  const lines = nodes.map((n) => {
    const incoming = g.edges.filter((e) => e.to === n.id)
    const up = incoming
      .map((e) => g.nodes.find((u) => u.id === e.from))
      .filter((u): u is FlowCanvasNode => Boolean(u))
    const slotInfo =
      n.type === 'tool'
        ? getFlowToolInputParams(n)
            .map((p) => {
              const bound = resolveFlowInputBindings(n, up).find((b) => b.param.key === p.key)
              const vals = bound?.nodes.map((u) => handleOf(u.id)).join(',') || '空'
              return `${p.key}(${p.modality}${p.multiple ? '*' : ''})=${vals}`
            })
            .join('; ')
        : n.kind === 'DOCUMENT'
          ? 'TEXT文档卡'
          : '源节点'
    const marks =
      n.markInSec != null || n.markOutSec != null
        ? ` marks=[${n.markInSec ?? '?'}s-${n.markOutSec ?? '?'}s]`
        : ''
    const parts: string[] = [
      `${handleOf(n.id)}「${n.title}」type=${n.type} kind=${n.kind} tool=${n.toolId || '-'} model=${n.params?.model || '-'} ratio=${n.params?.ratio || '-'} res=${n.params?.resolution || '-'}${marks} slots=[${slotInfo}]`,
    ]
    if (n.type === 'tool') {
      parts.push(`prompt="${n.params?.prompt || ''}"`)
    } else if (n.kind === 'DOCUMENT') {
      const fullText = (n.content ?? n.excerpt ?? '').trim()
      parts.push(`len=${fullText.length}字 content="""\n${fullText}\n"""`)
    } else if (n.galleryItemId) {
      const hit = findGalleryItemRecipe(n.galleryItemId)
      if (hit) {
        parts.push(`coreIdea="${hit.coreIdea}"`)
        if (hit.hiddenRecipe?.prompt) {
          parts.push(
            `hiddenRecipe={prompt:"${hit.hiddenRecipe.prompt}", model:"${hit.hiddenRecipe.modelId || ''}", ratio:"${hit.hiddenRecipe.ratio || ''}"}`,
          )
        }
      } else if (n.excerpt) {
        parts.push(`idea="${n.excerpt}"`)
      }
    }
    return parts.join(' ')
  })

  if (extraVaultRefs?.length) {
    const seenMat = new Set<number>()
    for (const raw of extraVaultRefs) {
      const mMatch = String(raw).trim().match(/^m(\d+)$/i)
      if (!mMatch) continue
      const mid = Number(mMatch[1])
      if (seenMat.has(mid)) continue
      seenMat.add(mid)
      const mat = v.materials.find((x) => x.id === mid)
      if (!mat) continue
      if (mat.nodeType === 'DOCUMENT') {
        const md = typeof mat.content?.markdown === 'string' ? mat.content.markdown : mat.description || ''
        lines.push(`m${mat.id}「${mat.title}」[素材库文档 len=${md.length}字] content="""\n${md}\n"""`)
      } else {
        lines.push(`m${mat.id}「${mat.title}」[素材库 ${mat.mediaKind || mat.nodeType}]`)
      }
    }
  }
  return [...groupLines, ...lines].join('\n')
}

function applyDocumentTextEdit(
  node: FlowCanvasNode,
  opts: {
    title?: unknown
    content?: unknown
    content_append?: unknown
    content_replace_from?: unknown
    content_replace_to?: unknown
    content_edits?: unknown
  },
): { changed: boolean; missedEdits: string[] } {
  const patch: Partial<FlowCanvasNode> = {}
  if (typeof opts.title === 'string' && opts.title.trim()) {
    patch.title = opts.title.trim()
  }
  const curContent = node.content ?? node.excerpt ?? ''
  let nextContent: string | null = null
  const missedEdits: string[] = []

  if (typeof opts.content === 'string') {
    nextContent = opts.content
  } else if (Array.isArray(opts.content_edits) && opts.content_edits.length > 0) {
    let working = curContent
    let applied = 0
    for (const item of opts.content_edits) {
      const fromStr = typeof (item as any)?.from === 'string' ? String((item as any).from) : ''
      if (!fromStr) continue
      if (!working.includes(fromStr)) {
        missedEdits.push(fromStr)
        continue
      }
      working = working.split(fromStr).join(String((item as any)?.to ?? ''))
      applied += 1
    }
    if (applied > 0) nextContent = working
  } else if (typeof opts.content_replace_from === 'string' && opts.content_replace_from) {
    if (!curContent.includes(opts.content_replace_from)) {
      missedEdits.push(opts.content_replace_from)
    } else {
      nextContent = curContent.split(opts.content_replace_from).join(String(opts.content_replace_to ?? ''))
    }
  } else if (typeof opts.content_append === 'string' && opts.content_append.trim()) {
    nextContent = curContent ? `${curContent}\n\n${opts.content_append.trim()}` : opts.content_append.trim()
  }

  if (nextContent !== null) {
    patch.content = nextContent
    patch.excerpt = nextContent.slice(0, 220)
  }
  if (!Object.keys(patch).length) return { changed: false, missedEdits }
  useCanvasGraphStore.getState().updateNode(node.id, patch, { skipUndo: true })
  return { changed: true, missedEdits }
}

/**
 * 流式输出底边顺滑跟焦：新内容长出当前视口底边时，锁定当前缩放与水平位置，节流平滑向下滚屏；
 * 若用户中途手动拖/缩放过画布，立即礼让不抢镜头。
 */
function maybeFollowStreamingBoardBottom(
  ctx: FlowExecContext,
  batch: ParallelGroupBatchState | undefined,
): void {
  const targetGid = batch?.targetGroupId || batch?.liveGroupId
  if (!targetGid || !batch?.hasFramedFirst) return
  if (getLastUserCameraInteractionAt() > ctx.turnStartPerfMs) return
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now()
  if (now - ctx.lastFollowPanMs < 180) return
  ctx.lastFollowPanMs = now
  useCanvasGraphStore.getState().requestCamera({
    kind: 'follow_group_bottom',
    groupId: targetGid,
  })
}

/**
 * 调度展板完成后的智能收镜（260ms 阅读停顿后柔和收镜）：
 * - 中短板（全览倍率 >= 0.72）平滑拉远一屏看全；
 * - 超长纵深海报（全览会压成 <0.72 小竖条）严禁压成蚂蚁字，改回顶部 90% 宽幅直读视角供用户顺手下翻；
 * - 若用户中途手动接管过镜头或按过撤销，则礼让不动镜头。
 */
function scheduleBoardCompletePullback(
  groupId: string,
  savedTurnStartMs: number,
  savedUndoEpoch: number,
  delayMs = 260,
): void {
  const fire = () => {
    const curSt = useCanvasGraphStore.getState()
    if (readUndoEpoch() !== savedUndoEpoch) return
    if (getLastUserCameraInteractionAt() > savedTurnStartMs) return
    if (!curSt.groups.some((gr) => gr.id === groupId)) return
    curSt.requestCamera({
      kind: 'focus_group',
      groupId,
      fitMode: 'smart',
      gentle: true,
      restrained: false,
    })
  }
  if (typeof window !== 'undefined' && typeof window.setTimeout === 'function') {
    window.setTimeout(fire, delayMs)
  } else {
    fire()
  }
}

function streamKeyOf(item: { id?: string; index?: number }): string {
  if (typeof item.id === 'string' && item.id.trim()) return item.id.trim()
  return `idx_${typeof item.index === 'number' ? item.index : 0}`
}

function resolveImplicitLiveBoardLabel(
  ctx: FlowExecContext,
  explicitGroupLabel?: unknown,
  explicitAnchor?: unknown,
  explicitGroup?: unknown,
): string | undefined {
  if (typeof explicitGroupLabel === 'string' && explicitGroupLabel.trim()) {
    return explicitGroupLabel.trim()
  }
  const hasAnchor = typeof explicitAnchor === 'string' && explicitAnchor.trim().length > 0
  const hasGroup = typeof explicitGroup === 'string' && explicitGroup.trim().length > 0
  if (!hasAnchor && !hasGroup) {
    const activeNew = Object.values(ctx.parallelGroupBatches).filter((b) => b.groupLabel && !b.targetGroupId)
    if (activeNew.length === 1) return activeNew[0].groupLabel
  }
  return undefined
}

function measureTurnItemBox(item: StreamingBoardItem): WorldBox | null {
  const st = useCanvasGraphStore.getState()
  if (item.kind === 'node') {
    const n = st.nodes.find((x) => x.id === item.id)
    return n ? measureNodeWorldBox(n, false, { preferDom: true, includeExternalHeader: false }) : null
  }
  const a = st.annotations.find((x) => x.id === item.id)
  return a ? measureAnnotationWorldBox(a, true) : null
}

function computeNextLooseVerticalPos(
  ctx: FlowExecContext,
  estW: number,
  estH: number,
): { x: number; y: number } {
  for (let i = ctx.looseTurnItems.length - 1; i >= 0; i--) {
    const prevBox = measureTurnItemBox(ctx.looseTurnItems[i])
    if (prevBox) {
      return { x: Math.round(prevBox.minX), y: Math.round(prevBox.maxY + 22) }
    }
  }
  const st = useCanvasGraphStore.getState()
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1440
  const vh = typeof window !== 'undefined' ? window.innerHeight : 900
  const prefer = {
    x: Math.round((-st.cam.x + vw * 0.14) / Math.max(0.25, st.cam.scale)),
    y: Math.round((-st.cam.y + vh * 0.14) / Math.max(0.25, st.cam.scale)),
  }
  const obstacles = collectCanvasObstacleBoxes(
    st.nodes,
    st.groups,
    st.annotations,
    st.expandedIds,
    st.collapsedGroups,
  )
  return nudgeAnnotationClearOfObstacles({ x: prefer.x, y: prefer.y, w: estW, h: estH }, obstacles, 'right', 36)
}

function deriveAutoBoardLabel(items: StreamingBoardItem[]): string {
  const st = useCanvasGraphStore.getState()
  for (const item of items) {
    if (item.kind === 'annotation') {
      const a = st.annotations.find((x) => x.id === item.id)
      if (a?.kind === 'text' && a.text?.trim()) {
        const clean = a.text
          .split(/\r?\n/)[0]
          .replace(/\*\*/g, '')
          .replace(/[：:].*$/, '')
          .trim()
        if (clean) return clean.slice(0, 18)
      }
    } else {
      const n = st.nodes.find((x) => x.id === item.id)
      if (n) {
        const content = (n.content || '').trim()
        if (content && !content.includes('\n') && content.length <= 22 && !content.startsWith('|')) {
          return content.replace(/\*\*/g, '').slice(0, 18)
        }
        if (n.title?.trim() && !/^(?:板面主标题|主标题|标题|新建文档)$/.test(n.title.trim())) {
          return n.title.trim().slice(0, 18)
        }
      }
    }
  }
  return '创作方案板'
}

/**
 * 将已创建的松散实体（因流式 JSON 键顺序晚到 group_label 或未传 group_label）无缝收编入统一纵深展板并立刻垂直重排。
 */
function adoptEntityIntoBoardBatch(
  ctx: FlowExecContext,
  item: StreamingBoardItem,
  boardLabel: string,
): ParallelGroupBatchState {
  const cleanLabel = boardLabel.trim()
  const batchKey = `gl:${cleanLabel}`
  let batch = ctx.parallelGroupBatches[batchKey]
  const st = useCanvasGraphStore.getState()
  const box = measureTurnItemBox(item)

  if (!batch) {
    const ox = box ? Math.round(box.minX) : 120
    const oy = box ? Math.round(box.minY) : 80
    const gid = st.createGroup([item.id], cleanLabel, { skipUndo: true, surface: 'elevated' })
    batch = {
      createdIds: item.kind === 'node' ? [item.id] : [],
      createdAnnIds: item.kind === 'annotation' ? [item.id] : [],
      streamOrder: [item],
      hasExplicitLayoutElements: item.kind === 'annotation',
      boardW: EDITORIAL_BOARD_W,
      streamFlowY: box ? Math.round(box.maxY + 20) : oy + 60,
      groupLabel: cleanLabel,
      targetGroupId: null,
      liveGroupId: gid,
      visualGridIndex: 0,
      origin: { x: ox, y: oy },
      cursorX: ox,
      cursorY: oy,
      rowMaxH: 0,
      rowCount: 0,
      hasFramedFirst: false,
    }
    ctx.parallelGroupBatches[batchKey] = batch
  } else {
    if (item.kind === 'annotation') {
      batch.hasExplicitLayoutElements = true
      if (!batch.createdAnnIds.includes(item.id)) batch.createdAnnIds.push(item.id)
    } else {
      if (!batch.createdIds.includes(item.id)) batch.createdIds.push(item.id)
    }
    const existingOrd = batch.streamOrder.find((x) => x.kind === item.kind && x.id === item.id)
    if (existingOrd) {
      existingOrd.role = item.role
    } else {
      batch.streamOrder.push(item)
    }
    if (!batch.liveGroupId) {
      batch.liveGroupId = st.createGroup([item.id], cleanLabel, { skipUndo: true, surface: 'elevated' })
    } else if (st.groups.some((gr) => gr.id === batch.liveGroupId)) {
      st.moveNodeToGroup(item.id, batch.liveGroupId, { skipUndo: true })
    }
  }

  ctx.looseTurnItems = ctx.looseTurnItems.filter((x) => !(x.kind === item.kind && x.id === item.id))
  for (const entry of Object.values(ctx.streamingEntries)) {
    if (entry.kind === item.kind && entry.id === item.id) {
      entry.batchKey = batchKey
      entry.role = item.role
    }
  }

  reconcileStreamingBoardVertical(batch, ctx.initialPlacedCoords)
  if (!batch.hasFramedFirst && batch.liveGroupId) {
    batch.hasFramedFirst = true
    useCanvasGraphStore.getState().requestCamera({
      kind: 'focus_group',
      groupId: batch.liveGroupId,
      fitMode: 'top',
      gentle: true,
      restrained: false,
    })
  } else {
    maybeFollowStreamingBoardBottom(ctx, batch)
  }
  return batch
}

/**
 * 记录同轮无 group_label 顺序项；一旦同轮无显式跨组 anchor 且出现 >=2 项（其中含至少 1 个自由文本或分割线），
 * 自动将其升格为单一纵深 Luma 展板，彻底杜绝多块无组排版互相重叠或分割线飞向负坐标。
 */
function recordLooseTurnItemAndMaybePromote(
  ctx: FlowExecContext,
  item: StreamingBoardItem,
): ParallelGroupBatchState | null {
  if (!ctx.looseTurnItems.some((x) => x.kind === item.kind && x.id === item.id)) {
    ctx.looseTurnItems.push(item)
  }
  const hasActiveBoard = Object.keys(ctx.parallelGroupBatches).length > 0
  if (
    !hasActiveBoard &&
    ctx.looseTurnItems.length >= 2 &&
    ctx.looseTurnItems.some((x) => x.kind === 'annotation')
  ) {
    const itemsToPromote = [...ctx.looseTurnItems]
    const autoLabel = deriveAutoBoardLabel(itemsToPromote)
    let batch: ParallelGroupBatchState | null = null
    for (const it of itemsToPromote) {
      batch = adoptEntityIntoBoardBatch(ctx, it, autoLabel)
    }
    if (batch) {
      batch.hasExplicitLayoutElements = true
      reconcileStreamingBoardVertical(batch, ctx.initialPlacedCoords)
    }
    return batch
  }
  return null
}

/**
 * 清理因流式 JSON 字段乱序（content 先于 doc_kind:"board" 到达）临时建出的孤儿文档卡，
 * 杜绝前端先挂一张空白/重复「文档」卡、随后又铺出一块完整展板的一式两份缺陷。
 */
function cleanupProvisionalStreamingNode(callKey: string, ctx: FlowExecContext): void {
  const prev = ctx.streamingEntries[callKey]
  if (!prev || prev.kind !== 'node') return
  delete ctx.streamingEntries[callKey]
  const orphanId = prev.id
  const st = useCanvasGraphStore.getState()
  if (st.nodes.some((n) => n.id === orphanId)) {
    st.deleteNodes([orphanId], { skipUndo: true })
  }
  ctx.createdNodeIds = ctx.createdNodeIds.filter((id) => id !== orphanId)
  ctx.affectedNodeIds = ctx.affectedNodeIds.filter((id) => id !== orphanId)
  ctx.looseTurnItems = ctx.looseTurnItems.filter((it) => !(it.kind === 'node' && it.id === orphanId))
  if (prev.batchKey && ctx.parallelGroupBatches[prev.batchKey]) {
    const b = ctx.parallelGroupBatches[prev.batchKey]
    b.createdIds = b.createdIds.filter((id) => id !== orphanId)
    b.streamOrder = b.streamOrder.filter((it) => !(it.kind === 'node' && it.id === orphanId))
    if (b.liveGroupId && b.createdIds.length === 0 && b.createdAnnIds.length === 0) {
      const cur = useCanvasGraphStore.getState()
      if (cur.groups.some((gr) => gr.id === b.liveGroupId)) {
        cur.ungroup(b.liveGroupId, { skipUndo: true })
      }
      delete ctx.parallelGroupBatches[prev.batchKey]
    }
  }
}

/**
 * 确定性展板版式骨架保证（仅作用于新建展板）：
 * 1. 确保顶部必有 1 个 display 主标题（若首块为 ## 二级标题则原地升格，避免双标题；若无则以展板名补全）；
 * 2. 若头部（主标/导语）后紧跟表格或首个二级章节且尚无分割线，自动插入 1 条标准横分割线。
 */
function ensureNewBoardScaffold(
  rawBlocks: ParsedMarkdownBoardBlock[],
  boardTitle: string,
): ParsedMarkdownBoardBlock[] {
  if (!rawBlocks.length) return rawBlocks
  const out: ParsedMarkdownBoardBlock[] = rawBlocks.map((b) => ({ ...b }))
  if (out[0].kind === 'title') {
    out[0] = { kind: 'display', text: out[0].text }
  } else if (out[0].kind !== 'display') {
    const cleanTitle = boardTitle.trim()
    if (cleanTitle) {
      out.unshift({ kind: 'display', text: cleanTitle })
    }
  }
  const hasDivider = out.some((b) => b.kind === 'divider')
  if (!hasDivider) {
    const firstBodyTargetIdx = out.findIndex((b, idx) => idx > 0 && (b.kind === 'table' || b.kind === 'title'))
    if (firstBodyTargetIdx > 0) {
      out.splice(firstBodyTargetIdx, 0, { kind: 'divider' })
    }
  }
  return out
}

/**
 * 单工具流式 Markdown 展板实时物化引擎（doc_kind="board"）：
 * 无论模型处于 tool_call_delta 流式吐字期还是 tool_call 终态，
 * 均按块原地递增/更新为真实可点击、可编辑、可拖拽、可删除的独立自由文本、3.5px 粗白分割线与全宽可编辑表格卡，
 * 全部平权归属同一个纯托盘分组并驱动三段式流式运镜（锁顶 → 底边平滑跟滚 → 收尾全览）。
 */
function syncMarkdownBoardToCanvas(
  callKey: string,
  rawMarkdown: string,
  opts: {
    groupLabel?: string
    label?: string
    column: BoardColumn
    isStreaming: boolean
  },
  ctx: FlowExecContext,
): { ok: boolean; count: number; groupLabel: string; outline: string[] } {
  cleanupProvisionalStreamingNode(callKey, ctx)
  const rawBlocks = parseMarkdownBoardBlocks(rawMarkdown, opts.isStreaming)
  if (!rawBlocks.length) {
    return { ok: false, count: 0, groupLabel: opts.groupLabel || opts.label || '', outline: [] }
  }

  ensureUndoOnce(ctx)
  let state = ctx.markdownBoardStates[callKey]
  if (!state) {
    const firstHeading = rawBlocks.find((b) => b.kind === 'display' || b.kind === 'title')
    const derivedLabel =
      (opts.groupLabel || '').trim() ||
      (opts.label || '').trim() ||
      (firstHeading && 'text' in firstHeading ? firstHeading.text.replace(/\*\*/g, '').slice(0, 18) : '') ||
      '方案展板'
    const stInit = useCanvasGraphStore.getState()
    const inFlightLiveIds = new Set(
      Object.values(ctx.parallelGroupBatches)
        .map((b) => b.liveGroupId)
        .filter((id): id is string => Boolean(id)),
    )
    const existingSameNameGrp =
      (() => {
        const byRef = resolveGroupRef(derivedLabel)
        if (byRef && !stInit.collapsedGroups[byRef.id] && !inFlightLiveIds.has(byRef.id)) return byRef
        return (
          stInit.groups.find(
            (gr) =>
              !stInit.collapsedGroups[gr.id] &&
              gr.label.trim() === derivedLabel &&
              !inFlightLiveIds.has(gr.id),
          ) || null
        )
      })()
    state = {
      batchKey: existingSameNameGrp ? `tg:${existingSameNameGrp.id}` : `gl:${derivedLabel}`,
      groupLabel: existingSameNameGrp ? existingSameNameGrp.label : derivedLabel,
      column: opts.column,
      entries: [],
    }
    ctx.markdownBoardStates[callKey] = state
  } else if (opts.groupLabel?.trim() && opts.groupLabel.trim() !== state.groupLabel) {
    // 若外显 group_label 晚到且不同：优先检查是否命中 gN 短号或既有非本轮同名分组，若命中则并入原组（严禁产生重复同名组）
    const nextLabel = opts.groupLabel.trim()
    const stNow = useCanvasGraphStore.getState()
    const inFlightLiveIds = new Set(
      Object.values(ctx.parallelGroupBatches)
        .map((b) => b.liveGroupId)
        .filter((id): id is string => Boolean(id)),
    )
    const curBatch = ctx.parallelGroupBatches[state.batchKey]
    const byRefLate = resolveGroupRef(nextLabel)
    const existingSameNameGrp =
      (byRefLate &&
      !stNow.collapsedGroups[byRefLate.id] &&
      !inFlightLiveIds.has(byRefLate.id) &&
      byRefLate.id !== curBatch?.liveGroupId
        ? byRefLate
        : null) ||
      stNow.groups.find(
        (gr) =>
          !stNow.collapsedGroups[gr.id] &&
          gr.label.trim() === nextLabel &&
          !inFlightLiveIds.has(gr.id) &&
          gr.id !== curBatch?.liveGroupId,
      ) ||
      null
    if (existingSameNameGrp && curBatch && curBatch.liveGroupId && !curBatch.targetGroupId) {
      const oldLiveId = curBatch.liveGroupId
      const targetBox = measureGroupWorldBox(existingSameNameGrp, stNow.nodes, stNow.expandedIds, stNow.annotations)
      const memberIdsToMove = [...curBatch.createdIds, ...curBatch.createdAnnIds]
      stNow.runTransaction(
        () => {
          const gTx = useCanvasGraphStore.getState()
          if (gTx.groups.some((gr) => gr.id === oldLiveId)) {
            gTx.ungroup(oldLiveId, { skipUndo: true })
          }
          for (const mid of memberIdsToMove) {
            useCanvasGraphStore.getState().moveNodeToGroup(mid, existingSameNameGrp.id, { skipUndo: true })
          }
        },
        { skipUndo: true },
      )
      curBatch.liveGroupId = null
      curBatch.targetGroupId = existingSameNameGrp.id
      curBatch.groupLabel = nextLabel
      if (targetBox) {
        curBatch.origin = {
          x: Math.round(targetBox.minX + 44),
          y: Math.round(targetBox.maxY - 44 + 28),
        }
        curBatch.streamFlowY = curBatch.origin.y
      }
      state.groupLabel = nextLabel
    } else if (curBatch?.liveGroupId) {
      stNow.renameGroup(curBatch.liveGroupId, nextLabel, { skipUndo: true })
      state.groupLabel = nextLabel
    }
  }

  const blocks = state.batchKey.startsWith('tg:')
    ? rawBlocks
    : ensureNewBoardScaffold(rawBlocks, (opts.label || '').trim() || state.groupLabel)

  let batch = ctx.parallelGroupBatches[state.batchKey]
  if (!batch) {
    const targetGroupId = state.batchKey.startsWith('tg:') ? state.batchKey.slice(3) : null
    const slot = allocateParallelBatchPosition(
      ctx.parallelGroupBatches,
      { groupLabel: targetGroupId ? undefined : state.groupLabel, targetGroupId, cardKind: 'text' },
      { w: EDITORIAL_BOARD_W, h: 240 },
    )
    batch = slot!.batch
    batch.streamFlowY = batch.origin.y
    batch.rowCount = 0
    batch.hasExplicitLayoutElements = true
  }

  const removeBoardEntry = (entry: { entityKind: 'annotation' | 'node'; id: string }) => {
    const stNow = useCanvasGraphStore.getState()
    if (entry.entityKind === 'annotation') {
      stNow.deleteAnnotation(entry.id, { skipUndo: true })
      batch.createdAnnIds = batch.createdAnnIds.filter((x) => x !== entry.id)
    } else {
      stNow.deleteNodes([entry.id], { skipUndo: true })
      batch.createdIds = batch.createdIds.filter((x) => x !== entry.id)
    }
    batch.streamOrder = batch.streamOrder.filter(
      (it) => !(it.kind === entry.entityKind && it.id === entry.id),
    )
  }

  const createBlockEntity = (
    blk: ParsedMarkdownBoardBlock,
  ): { blockKind: ParsedMarkdownBoardBlock['kind']; entityKind: 'annotation' | 'node'; id: string } => {
    const stNow = useCanvasGraphStore.getState()
    if (blk.kind === 'table') {
      const targetW = batch.boardW || EDITORIAL_BOARD_W
      let nid = ''
      stNow.runTransaction(
        () => {
          nid = useCanvasGraphStore.getState().addTextNode({
            title: blk.title || opts.label || '分镜表',
            content: blk.markdown,
            docKind: 'table',
            tableData: blk.tableData,
            pos: { x: batch.origin.x, y: batch.streamFlowY },
            exactPos: true,
            draft: true,
            skipUndo: true,
          })
          if (nid) {
            useCanvasGraphStore.getState().updateNode(
              nid,
              { w: targetW, docKind: 'table', tableData: blk.tableData },
              { skipUndo: true },
            )
          }
        },
        { skipUndo: true },
      )
      ctx.createdNodeIds.push(nid)
      ctx.affectedNodeIds.push(nid)
      useCanvasFlowStore.getState().ensureStickyHandles(useCanvasGraphStore.getState().nodes.map((n) => n.id))
      recordParallelBatchNode(batch, nid, ctx.initialPlacedCoords, state.column)
      return { blockKind: 'table', entityKind: 'node', id: nid }
    }

    if (blk.kind === 'divider') {
      const annId = stNow.addAnnotation(
        {
          kind: 'divider',
          x: batch.origin.x,
          y: batch.streamFlowY,
          w: batch.boardW || EDITORIAL_BOARD_W,
          h: 24,
          orientation: 'horizontal',
          weight: 3,
          tone: 'primary',
        },
        { skipUndo: true },
      )
      recordStreamingBoardAnnotation(batch, annId, 'divider', state.column)
      return { blockKind: 'divider', entityKind: 'annotation', id: annId }
    }

    const size: AnnotationTextSize = blk.kind === 'display' ? 'display' : blk.kind === 'title' ? 'title' : 'body'
    const annId = stNow.addAnnotation(
      {
        kind: 'text',
        x: batch.origin.x,
        y: batch.streamFlowY,
        w: batch.boardW || EDITORIAL_BOARD_W,
        text: blk.text,
        size,
        bold: blk.kind === 'display' || blk.kind === 'title',
        tone: blk.kind === 'body' ? 'subtle' : 'primary',
      },
      { skipUndo: true },
    )
    recordStreamingBoardAnnotation(batch, annId, blk.kind, state.column)
    return { blockKind: blk.kind, entityKind: 'annotation', id: annId }
  }

  for (let idx = 0; idx < blocks.length; idx++) {
    const blk = blocks[idx]
    const prev = state.entries[idx]
    if (prev && prev.blockKind === blk.kind) {
      const stNow = useCanvasGraphStore.getState()
      if (blk.kind === 'table' && prev.entityKind === 'node') {
        const live = stNow.nodes.find((n) => n.id === prev.id)
        if (live && live.content !== blk.markdown) {
          stNow.updateNode(
            prev.id,
            {
              content: blk.markdown,
              excerpt: blk.markdown.slice(0, 220),
              docKind: 'table',
              tableData: blk.tableData,
              ...(blk.title ? { title: blk.title } : {}),
            },
            { skipUndo: true },
          )
        }
      } else if (blk.kind !== 'divider' && blk.kind !== 'table' && prev.entityKind === 'annotation') {
        const liveAnn = stNow.annotations.find((a) => a.id === prev.id)
        if (liveAnn && liveAnn.text !== blk.text) {
          stNow.updateAnnotation(
            prev.id,
            { text: blk.text },
            { skipUndo: true, skipPersist: opts.isStreaming },
          )
        }
      }
      continue
    }

    if (prev) {
      removeBoardEntry(prev)
    }
    state.entries[idx] = createBlockEntity(blk)
  }

  if (!opts.isStreaming && state.entries.length > blocks.length) {
    for (let idx = blocks.length; idx < state.entries.length; idx++) {
      removeBoardEntry(state.entries[idx])
    }
    state.entries.length = blocks.length
  }

  reconcileStreamingBoardVertical(batch, ctx.initialPlacedCoords)
  maybeFollowStreamingBoardBottom(ctx, batch)

  const outline: string[] = []
  if (!opts.isStreaming) {
    let sawFirstTitle = false
    for (let idx = 0; idx < blocks.length; idx++) {
      const blk = blocks[idx]
      const entry = state.entries[idx]
      if (blk.kind === 'display') continue
      if (blk.kind === 'body') {
        if (!sawFirstTitle && !outline.includes('导语')) {
          outline.push('导语')
        }
        continue
      }
      if (blk.kind === 'title') {
        sawFirstTitle = true
        const titleText = blk.text.replace(/\*\*/g, '').trim().slice(0, 20)
        const nextBlk = blocks[idx + 1]
        const nextEntry = state.entries[idx + 1]
        if (nextBlk?.kind === 'table' && nextEntry?.entityKind === 'node') {
          outline.push(`${titleText}[表${handleOf(nextEntry.id)}]`)
          idx++
        } else if (titleText) {
          outline.push(titleText)
        }
        continue
      }
      if (blk.kind === 'table' && entry?.entityKind === 'node') {
        const tLabel = (blk.title || '表格').replace(/\*\*/g, '').trim().slice(0, 18)
        outline.push(`${tLabel}[表${handleOf(entry.id)}]`)
      }
    }
  }
  return { ok: true, count: blocks.length, groupLabel: state.groupLabel, outline }
}

/**
 * 实时消费后端 SSE `tool_call_delta`：在模型仍在吐 JSON 参数时，
 * 立刻在展板内按阅读顺序逐句渲染自由文本、逐行长出结构化分镜表，彻底消除“闷头等完一次性砸卡”。
 */
export function applyFlowToolCallDelta(delta: FlowToolCallDelta, ctx: FlowExecContext): boolean {
  const partial = delta.partial || {}
  const key = streamKeyOf(delta)
  const g = useCanvasGraphStore.getState()

  if (delta.name === 'canvas_layout_element') {
    const textStr = typeof partial.text === 'string' ? partial.text : ''
    if (!textStr.trim()) return false
    const size = normalizeAnnTextSize(partial.size)
    const column = normalizeBoardColumn(partial.column)
    const role: 'display' | 'title' | 'body' =
      size === 'display' ? 'display' : size === 'body' || size === 'caption' ? 'body' : 'title'
    const isBold = size === 'display' || size === 'title'
    const tone: AnnotationTone = size === 'body' ? 'subtle' : 'primary'
    const boardLabel = resolveImplicitLiveBoardLabel(ctx, partial.group_label, partial.anchor, partial.group)

    const existing = ctx.streamingEntries[key]
    if (existing && existing.kind === 'annotation') {
      if (g.annotations.some((a) => a.id === existing.id)) {
        g.updateAnnotation(
          existing.id,
          { text: textStr, size, bold: isBold, tone },
          { skipUndo: true, skipPersist: true },
        )
        existing.role = role
        if (!existing.batchKey && boardLabel) {
          adoptEntityIntoBoardBatch(ctx, { kind: 'annotation', id: existing.id, role, column }, boardLabel)
        } else if (existing.batchKey && ctx.parallelGroupBatches[existing.batchKey]) {
          const b = ctx.parallelGroupBatches[existing.batchKey]
          const ord = b.streamOrder.find((x) => x.kind === 'annotation' && x.id === existing.id)
          if (ord) {
            ord.role = role
            if (column !== 'full') ord.column = column
          }
          reconcileStreamingBoardVertical(b, ctx.initialPlacedCoords)
          maybeFollowStreamingBoardBottom(ctx, b)
        }
        return true
      }
    }

    ensureUndoOnce(ctx)
    if (boardLabel) {
      const estH = size === 'display' ? 60 : size === 'title' ? 42 : 38
      const slot = allocateStreamingBoardAnnotation(ctx.parallelGroupBatches, {
        groupLabel: boardLabel,
        role,
        estH,
      })
      const annId = g.addAnnotation(
        {
          kind: 'text',
          x: slot.pos.x,
          y: slot.pos.y,
          w: slot.w,
          text: textStr,
          size,
          bold: isBold,
          tone,
        },
        { skipUndo: true },
      )
      recordStreamingBoardAnnotation(slot.batch, annId, role, column)
      reconcileStreamingBoardVertical(slot.batch, ctx.initialPlacedCoords)
      maybeFollowStreamingBoardBottom(ctx, slot.batch)
      ctx.streamingEntries[key] = {
        kind: 'annotation',
        id: annId,
        batchKey: `gl:${boardLabel}`,
        role,
      }
      return true
    }

    const pos = computeNextLooseVerticalPos(ctx, EDITORIAL_BOARD_W, size === 'display' ? 60 : 42)
    const annId = g.addAnnotation(
      {
        kind: 'text',
        x: pos.x,
        y: pos.y,
        w: EDITORIAL_BOARD_W,
        text: textStr,
        size,
        bold: isBold,
        tone,
      },
      { skipUndo: true },
    )
    ctx.streamingEntries[key] = { kind: 'annotation', id: annId, role }
    const hasExplicitAnchor =
      (typeof partial.anchor === 'string' && partial.anchor.trim().length > 0) ||
      (typeof partial.group === 'string' && partial.group.trim().length > 0)
    if (!hasExplicitAnchor) {
      recordLooseTurnItemAndMaybePromote(ctx, { kind: 'annotation', id: annId, role })
    }
    return true
  }

  if (delta.name === 'canvas_create_tool_node') {
    const rawContent = typeof partial.content === 'string' ? partial.content : ''
    const trimmedContent = rawContent.trimStart()
    if (!trimmedContent) return false

    // 关键兼容（DeepSeek 等模型按字母序输出 JSON：content 先于 doc_kind / group_label 到达）：
    // 1) 首包刚吐出 "#" / "##" / "-" / "--" 等未成型前导符且 doc_kind 尚未到达时，暂缓 1 帧绝不误建默认 (180,180) 散卡；
    // 2) 一旦 content 显露 Markdown 展板语法（# 主标题 / ## 章节 / ---），即使 doc_kind 尚未到达，直接走真流式展板物化引擎，
    //    保证首行即在右侧顶对齐位置原地生长、大标题置顶锁定、随内容长出实时向下跟滚！
    const explicitNonBoardDoc = partial.doc_kind === 'doc' || partial.doc_kind === 'table'
    const isPendingPrefixOnly =
      !partial.doc_kind &&
      !ctx.streamingEntries[key] &&
      !ctx.markdownBoardStates[key] &&
      /^(?:#{1,6}|-{1,3}|\*{1,3})$/.test(trimmedContent)
    if (isPendingPrefixOnly) {
      return false
    }

    const looksLikeStreamingBoard =
      !explicitNonBoardDoc &&
      (partial.doc_kind === 'board' ||
        partial.tool_id === 'board' ||
        Boolean(ctx.markdownBoardStates[key]) ||
        /^(?:#{1,2}\s+\S|---\s*$)/m.test(trimmedContent))

    if (looksLikeStreamingBoard) {
      const res = syncMarkdownBoardToCanvas(
        key,
        rawContent,
        {
          groupLabel: typeof partial.group_label === 'string' ? partial.group_label : undefined,
          label: typeof partial.label === 'string' ? partial.label : undefined,
          column: normalizeBoardColumn(partial.column),
          isStreaming: true,
        },
        ctx,
      )
      return res.ok
    }
    const isTableIntent = partial.doc_kind === 'table' || rawContent.trimStart().startsWith('|')
    let displayContent = rawContent
    let parsedTable = null as ReturnType<typeof tryParseMarkdownTableData>
    if (isTableIntent) {
      // 仅喂给已完成换行的表格行，避免半截竖线导致表头/列数闪烁
      const lastNl = rawContent.lastIndexOf('\n')
      if (lastNl <= 0) return false
      const completedLines = rawContent.slice(0, lastNl).trim()
      parsedTable = tryParseMarkdownTableData(completedLines)
      if (!parsedTable) return false
      displayContent = completedLines
    }

    const labelStr = typeof partial.label === 'string' && partial.label.trim() ? partial.label.trim() : undefined
    const boardLabel = resolveImplicitLiveBoardLabel(ctx, partial.group_label)
    const column = normalizeBoardColumn(partial.column)
    const nodeRole: 'table' | 'doc' = parsedTable || isTableIntent ? 'table' : 'doc'
    const existing = ctx.streamingEntries[key]
    if (existing && existing.kind === 'node') {
      const liveNode = g.nodes.find((n) => n.id === existing.id)
      if (liveNode) {
        const patch: Partial<FlowCanvasNode> = {
          content: displayContent,
          excerpt: displayContent.slice(0, 220),
          ...(labelStr ? { title: labelStr } : {}),
        }
        if (parsedTable) {
          patch.docKind = 'table'
          patch.tableData = parsedTable
          if (!existing.batchKey) {
            patch.w = computeTableColumnMetrics(parsedTable).naturalCardW
          }
        }
        g.updateNode(existing.id, patch, { skipUndo: true })
        if (!existing.batchKey && boardLabel) {
          adoptEntityIntoBoardBatch(ctx, { kind: 'node', id: existing.id, role: nodeRole, column }, boardLabel)
        } else if (existing.batchKey && ctx.parallelGroupBatches[existing.batchKey]) {
          const b = ctx.parallelGroupBatches[existing.batchKey]
          const ord = b.streamOrder.find((x) => x.kind === 'node' && x.id === existing.id)
          if (ord && column !== 'full') ord.column = column
          reconcileStreamingBoardVertical(b, ctx.initialPlacedCoords)
          maybeFollowStreamingBoardBottom(ctx, b)
        }
        return true
      }
    }

    ensureUndoOnce(ctx)
    const targetW = boardLabel
      ? EDITORIAL_BOARD_W
      : parsedTable
        ? computeTableColumnMetrics(parsedTable).naturalCardW
        : estimateTextCardSize(displayContent).w
    const batchSlot = boardLabel
      ? allocateParallelBatchPosition(
          ctx.parallelGroupBatches,
          { groupLabel: boardLabel, cardKind: 'text' },
          estimatePendingCreateBox({ kind: 'text', content: displayContent, preferredW: targetW }),
        )
      : null
    const loosePos = !batchSlot && ctx.looseTurnItems.length > 0
      ? computeNextLooseVerticalPos(ctx, targetW, 240)
      : undefined

    let id = ''
    g.runTransaction(
      () => {
        id = useCanvasGraphStore.getState().addTextNode({
          title: labelStr,
          content: displayContent,
          docKind: parsedTable ? 'table' : partial.doc_kind === 'table' ? 'table' : 'doc',
          pos: batchSlot?.pos || loosePos,
          exactPos: Boolean(batchSlot),
          draft: true,
        })
        if (id) {
          useCanvasGraphStore.getState().updateNode(
            id,
            {
              w: targetW,
              ...(parsedTable ? { docKind: 'table', tableData: parsedTable } : {}),
            },
            { skipUndo: true },
          )
        }
      },
      { skipUndo: true },
    )
    if (!id) return false
    ctx.createdNodeIds.push(id)
    ctx.affectedNodeIds.push(id)
    useCanvasFlowStore.getState().ensureStickyHandles(useCanvasGraphStore.getState().nodes.map((n) => n.id))
    ctx.streamingEntries[key] = {
      kind: 'node',
      id,
      batchKey: boardLabel ? `gl:${boardLabel}` : undefined,
      role: nodeRole,
    }
    if (batchSlot) {
      recordParallelBatchNode(batchSlot.batch, id, ctx.initialPlacedCoords, column)
      reconcileStreamingBoardVertical(batchSlot.batch, ctx.initialPlacedCoords)
      maybeFollowStreamingBoardBottom(ctx, batchSlot.batch)
    } else {
      const promoted = recordLooseTurnItemAndMaybePromote(ctx, { kind: 'node', id, role: nodeRole, column })
      if (!promoted) {
        useCanvasFlowStore.getState().setFocusNodeId(id)
        useCanvasGraphStore.getState().requestCamera({
          kind: 'focus',
          nodeIds: [id],
          gentle: true,
          restrained: false,
        })
      }
    }
    return true
  }

  return false
}

/** 立即执行独立平面排版元素落位（同步供直接调用与 finalizeFlowExec 延迟队列调用） */
function executeLayoutElementImmediate(call: FlowToolCall, ctx: FlowExecContext): FlowSingleExecResult {
  const g = useCanvasGraphStore.getState()
  const args = call.arguments || {}
  const action = String(args.action || 'add')
  ensureUndoOnce(ctx)
  if (action === 'clear') {
    g.clearAnnotations({ skipUndo: true })
    return { ok: true, toolResultText: 'OK: cleared layout annotations', uiSummary: '已清理平面排版元素' }
  }

  const kind = String(args.kind || 'divider') === 'text' ? 'text' : 'divider'
  const textStr = sanitizeAnnotationText(String(args.text || args.label || '章节标题'))
  const rawSize = normalizeAnnTextSize(args.size)
  // 超长段落（>36字）若未显式要求 display，自动落为正文 body，防止长文误呈 28px 巨字标题
  const size: AnnotationTextSize =
    kind === 'text' && textStr.length > 36 && rawSize === 'title' ? 'body' : rawSize
  const tone: AnnotationTone =
    typeof args.tone === 'string' && args.tone.trim()
      ? normalizeAnnTone(args.tone)
      : kind === 'text' && size === 'body'
        ? 'subtle'
        : 'primary'
  const anchorRaw = String(args.anchor || '').trim()
  const st = useCanvasGraphStore.getState()
  const dividerLabel = typeof args.label === 'string' && args.label.trim() ? args.label.trim() : undefined

  const rawOrient = String(args.orientation || '').trim().toLowerCase()
  const explicitOrient: 'horizontal' | 'vertical' | null =
    rawOrient === 'vertical' ? 'vertical' : rawOrient === 'horizontal' ? 'horizontal' : null

  const liveBoardLabel = resolveImplicitLiveBoardLabel(ctx, args.group_label, anchorRaw, args.group)
  const column = normalizeBoardColumn(args.column)
  const textRole: 'display' | 'title' | 'body' =
    size === 'display' ? 'display' : size === 'body' || size === 'caption' ? 'body' : 'title'

  // 0. 若流式 tool_call_delta 已提前挂出该自由文本，原地核销终态并补齐可能晚到的 group_label/column 归组，零重复创建
  const callKey = streamKeyOf(call)
  const streamed = ctx.streamingEntries[callKey]
  if (streamed && streamed.kind === 'annotation' && kind === 'text') {
    delete ctx.streamingEntries[callKey]
    if (st.annotations.some((a) => a.id === streamed.id)) {
      g.updateAnnotation(
        streamed.id,
        {
          text: textStr,
          size,
          bold: typeof args.bold === 'boolean' ? args.bold : size === 'display' || size === 'title',
          tone,
        },
        { skipUndo: true },
      )
      if (!streamed.batchKey && liveBoardLabel) {
        adoptEntityIntoBoardBatch(ctx, { kind: 'annotation', id: streamed.id, role: textRole, column }, liveBoardLabel)
      } else if (streamed.batchKey && ctx.parallelGroupBatches[streamed.batchKey]) {
        const b = ctx.parallelGroupBatches[streamed.batchKey]
        const ord = b.streamOrder.find((x) => x.kind === 'annotation' && x.id === streamed.id)
        if (ord) {
          ord.role = textRole
          if (column !== 'full') ord.column = column
        }
        reconcileStreamingBoardVertical(b, ctx.initialPlacedCoords)
      } else if (!anchorRaw && !args.group) {
        recordLooseTurnItemAndMaybePromote(ctx, { kind: 'annotation', id: streamed.id, role: textRole, column })
      }
      return {
        ok: true,
        toolResultText: `OK: finalized streamed text annotation ${streamed.id} (${textStr.slice(0, 32)})`,
        uiSummary: `写入自由文本「${textStr.slice(0, 14)}」`,
      }
    }
  }

  // 1. 展板内流式纵深直落通道：传 group_label 或无显式 anchor/group 且同轮存在唯一活体新展板时，直接顺序落入展板！
  if (liveBoardLabel) {
    const role: 'display' | 'title' | 'body' | 'divider' = kind === 'divider' ? 'divider' : textRole
    const estH =
      kind === 'divider'
        ? 24
        : size === 'display'
          ? 60
          : size === 'title'
            ? 42
            : Math.max(36, Math.ceil(textStr.length / 44) * 30 + 12)
    const slot = allocateStreamingBoardAnnotation(ctx.parallelGroupBatches, {
      groupLabel: liveBoardLabel,
      role,
      estH,
    })
    if (kind === 'text') {
      const annId = g.addAnnotation(
        {
          kind: 'text',
          x: slot.pos.x,
          y: slot.pos.y,
          w: slot.w,
          text: textStr,
          size,
          bold: typeof args.bold === 'boolean' ? args.bold : size === 'display' || size === 'title',
          tone,
        },
        { skipUndo: true },
      )
      recordStreamingBoardAnnotation(slot.batch, annId, role, column)
      reconcileStreamingBoardVertical(slot.batch, ctx.initialPlacedCoords)
      maybeFollowStreamingBoardBottom(ctx, slot.batch)
      return {
        ok: true,
        toolResultText: `OK: added board text ${annId} (${textStr.slice(0, 32)})`,
        uiSummary: `添加自由文本「${textStr.slice(0, 14)}」`,
      }
    }
    const rawW = Number(args.weight)
    const weight: 1 | 2 | 3 = rawW >= 1 && rawW <= 3 ? (rawW as 1 | 2 | 3) : 3
    const annId = g.addAnnotation(
      {
        kind: 'divider',
        x: slot.pos.x,
        y: slot.pos.y,
        w: slot.w,
        h: 24,
        orientation: explicitOrient || 'horizontal',
        weight,
        tone: 'primary',
      },
      { skipUndo: true },
    )
    recordStreamingBoardAnnotation(slot.batch, annId, 'divider', column)
    reconcileStreamingBoardVertical(slot.batch, ctx.initialPlacedCoords)
    maybeFollowStreamingBoardBottom(ctx, slot.batch)
    return {
      ok: true,
      toolResultText: `OK: added board divider ${annId}`,
      uiSummary: '添加粗白分割线',
    }
  }

  // 1b. 同轮无显式 anchor/group 但前序已有松散元素：顺着纵深续接并自动升格成统一 Luma 展板（严禁分割线飞去负 Y 顶边）
  if (!anchorRaw && !args.group && ctx.looseTurnItems.length > 0) {
    const role: 'display' | 'title' | 'body' | 'divider' = kind === 'divider' ? 'divider' : textRole
    const pos = computeNextLooseVerticalPos(ctx, EDITORIAL_BOARD_W, kind === 'divider' ? 24 : 42)
    const annId =
      kind === 'text'
        ? g.addAnnotation(
            {
              kind: 'text',
              x: pos.x,
              y: pos.y,
              w: EDITORIAL_BOARD_W,
              text: textStr,
              size,
              bold: typeof args.bold === 'boolean' ? args.bold : size === 'display' || size === 'title',
              tone,
            },
            { skipUndo: true },
          )
        : g.addAnnotation(
            {
              kind: 'divider',
              x: pos.x,
              y: pos.y,
              w: EDITORIAL_BOARD_W,
              h: 24,
              orientation: explicitOrient || 'horizontal',
              weight: 3,
              tone: 'primary',
            },
            { skipUndo: true },
          )
    recordLooseTurnItemAndMaybePromote(ctx, { kind: 'annotation', id: annId, role })
    return {
      ok: true,
      toolResultText: `OK: added ${kind} ${annId} into vertical board`,
      uiSummary: kind === 'text' ? `添加自由文本「${textStr.slice(0, 14)}」` : '添加粗白分割线',
    }
  }

  // 全部通过唯一几何真源 worldGeometry（纯托盘单层分组 memberIds 平权）
  const resolveAnchorBox = (refStr: string): WorldBox | null => {
    const clean = refStr.trim()
    if (!clean) return null
    const grp = resolveGroupRef(clean)
    if (grp) {
      if (st.collapsedGroups[grp.id]) {
        const pillBox = measureCollapsedGroupPillBox(grp, st.nodes, st.expandedIds, st.annotations)
        if (pillBox) return pillBox
        const rect = computeGroupFrameRect(getGroupMemberIds(grp), st.nodes, st.expandedIds, st.annotations)
        if (rect) return { minX: rect.x, minY: rect.y, maxX: rect.x + 220, maxY: rect.y + 46 }
      }
      return measureGroupWorldBox(grp, st.nodes, st.expandedIds, st.annotations)
    }
    const nd = resolveNodeRef(clean, ctx)
    if (nd) {
      return measureNodeWorldBox(nd, st.expandedIds.includes(nd.id))
    }
    return null
  }

  const obstacles = collectCanvasObstacleBoxes(
    st.nodes,
    st.groups,
    st.annotations,
    st.expandedIds,
    st.collapsedGroups,
  )

  const fontPx = size === 'display' ? 32 : size === 'title' ? 22 : size === 'caption' ? 13 : 15
  const estTextW = Math.max(140, Math.min(640, Math.round(textStr.length * fontPx * 0.92 + 28)))
  const estTextH = Math.max(40, Math.round(fontPx * 1.65 + 14))

  let x = Math.round((-st.cam.x + 260) / Math.max(0.25, st.cam.scale))
  let y = Math.round((-st.cam.y + 120) / Math.max(0.25, st.cam.scale))
  let w = kind === 'text' ? estTextW : 480
  let h = kind === 'text' ? estTextH : dividerLabel ? 32 : 24
  let orientation: 'horizontal' | 'vertical' = explicitOrient || 'horizontal'
  let escapeDir: 'up' | 'down' | 'left' | 'right' = 'up'

  const mBetween = anchorRaw.match(/^between:([^,]+),(.+)$/i)
  const mRel = anchorRaw.match(/^(above|below|left|right):(.+)$/i)

  if (mBetween) {
    const b1 = resolveAnchorBox(mBetween[1])
    const b2 = resolveAnchorBox(mBetween[2])
    if (b1 && b2) {
      const horizGap = Math.max(b2.minX - b1.maxX, b1.minX - b2.maxX)
      const vertGap = Math.max(b2.minY - b1.maxY, b1.minY - b2.maxY)
      if (horizGap >= vertGap) {
        const leftMax = Math.min(b1.maxX, b2.maxX)
        const rightMin = Math.max(b1.minX, b2.minX)
        const availGap = rightMin - leftMax
        if (kind === 'divider') {
          orientation = explicitOrient || 'vertical'
          if (orientation === 'vertical') {
            w = dividerLabel ? 96 : 24
            h = Math.max(180, Math.round(Math.max(b1.maxY, b2.maxY) - Math.min(b1.minY, b2.minY)))
            x = Math.round((leftMax + rightMin) / 2 - w / 2)
            y = Math.round(Math.min(b1.minY, b2.minY))
            if (availGap < w + 12) {
              orientation = 'horizontal'
              w = Math.max(280, Math.round(Math.max(b1.maxX, b2.maxX) - Math.min(b1.minX, b2.minX)))
              h = dividerLabel ? 32 : 24
              x = Math.round(Math.min(b1.minX, b2.minX))
              y = Math.round(Math.min(b1.minY, b2.minY) - h - 28)
            }
            escapeDir = 'up'
          } else {
            w = Math.max(280, Math.round(Math.max(b1.maxX, b2.maxX) - Math.min(b1.minX, b2.minX)))
            h = dividerLabel ? 32 : 24
            x = Math.round(Math.min(b1.minX, b2.minX))
            y = Math.round(Math.min(b1.minY, b2.minY) - h - 28)
            escapeDir = 'up'
          }
        } else {
          if (availGap >= 160) {
            w = Math.min(estTextW, Math.max(120, Math.round(availGap - 28)))
            const lines = Math.max(1, Math.ceil(textStr.length / Math.max(5, Math.floor((w - 16) / (fontPx * 0.92)))))
            h = Math.max(40, Math.round(lines * fontPx * 1.45 + 16))
            x = Math.round((leftMax + rightMin) / 2 - w / 2)
            y = Math.round(Math.min(b1.minY, b2.minY))
            escapeDir = 'up'
          } else {
            w = Math.min(estTextW, Math.max(240, Math.round(Math.max(b1.maxX, b2.maxX) - Math.min(b1.minX, b2.minX))))
            h = estTextH
            x = Math.round((Math.min(b1.minX, b2.minX) + Math.max(b1.maxX, b2.maxX)) / 2 - w / 2)
            y = Math.round(Math.min(b1.minY, b2.minY) - h - 28)
            escapeDir = 'up'
          }
        }
      } else {
        const topMax = Math.min(b1.maxY, b2.maxY)
        const botMin = Math.max(b1.minY, b2.minY)
        const availVert = botMin - topMax
        orientation = explicitOrient || 'horizontal'
        const spanMinX = Math.min(b1.minX, b2.minX)
        const spanMaxX = Math.max(b1.maxX, b2.maxX)
        w =
          kind === 'text'
            ? Math.min(estTextW, Math.max(240, Math.round(spanMaxX - spanMinX)))
            : Math.max(280, Math.round(spanMaxX - spanMinX))
        h = kind === 'text' ? estTextH : dividerLabel ? 32 : 24
        x = Math.round(spanMinX)
        if (availVert >= h + 16) {
          y = Math.round((topMax + botMin) / 2 - h / 2)
          escapeDir = 'down'
        } else {
          y = Math.round(Math.min(b1.minY, b2.minY) - h - 28)
          escapeDir = 'up'
        }
      }
    }
  } else if (mRel) {
    const dir = mRel[1].toLowerCase()
    const box = resolveAnchorBox(mRel[2])
    if (box) {
      const spanW = Math.max(280, Math.round(box.maxX - box.minX))
      const spanH = Math.max(180, Math.round(box.maxY - box.minY))
      if (dir === 'above') {
        w = kind === 'text' ? Math.min(spanW, Math.max(estTextW, Math.min(spanW, 560))) : spanW
        if (kind === 'text') {
          const lines = Math.max(1, Math.ceil(textStr.length / Math.max(5, Math.floor((w - 16) / (fontPx * 0.92)))))
          h = Math.max(40, Math.round(lines * fontPx * 1.45 + 16))
        } else {
          h = dividerLabel ? 32 : 24
        }
        x = Math.round(box.minX)
        y = Math.round(box.minY - h - 28)
        escapeDir = 'up'
      } else if (dir === 'below') {
        w = kind === 'text' ? Math.min(spanW, Math.max(estTextW, Math.min(spanW, 560))) : spanW
        if (kind === 'text') {
          const lines = Math.max(1, Math.ceil(textStr.length / Math.max(5, Math.floor((w - 16) / (fontPx * 0.92)))))
          h = Math.max(40, Math.round(lines * fontPx * 1.45 + 16))
        } else {
          h = dividerLabel ? 32 : 24
        }
        x = Math.round(box.minX)
        y = Math.round(box.maxY + 32)
        escapeDir = 'down'
      } else if (dir === 'left') {
        if (kind === 'divider') {
          orientation = explicitOrient || 'vertical'
          w = orientation === 'vertical' ? (dividerLabel ? 96 : 24) : 280
          h = orientation === 'vertical' ? spanH : dividerLabel ? 32 : 24
        } else {
          w = Math.min(320, estTextW)
          const lines = Math.max(1, Math.ceil(textStr.length / Math.max(5, Math.floor((w - 16) / (fontPx * 0.92)))))
          h = Math.max(40, Math.round(lines * fontPx * 1.45 + 16))
        }
        x = Math.round(box.minX - w - 36)
        y = Math.round(box.minY)
        escapeDir = 'left'
      } else {
        if (kind === 'divider') {
          orientation = explicitOrient || 'vertical'
          w = orientation === 'vertical' ? (dividerLabel ? 96 : 24) : 280
          h = orientation === 'vertical' ? spanH : dividerLabel ? 32 : 24
        } else {
          w = Math.min(320, estTextW)
          const lines = Math.max(1, Math.ceil(textStr.length / Math.max(5, Math.floor((w - 16) / (fontPx * 0.92)))))
          h = Math.max(40, Math.round(lines * fontPx * 1.45 + 16))
        }
        x = Math.round(box.maxX + 36)
        y = Math.round(box.minY)
        escapeDir = 'right'
      }
    }
  } else if (obstacles.length > 0) {
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    for (const obs of obstacles) {
      minX = Math.min(minX, obs.minX)
      minY = Math.min(minY, obs.minY)
      maxX = Math.max(maxX, obs.maxX)
    }
    if (Number.isFinite(minX)) {
      const sceneSpan = Math.max(360, Math.round(maxX - minX))
      w = kind === 'text' ? Math.min(sceneSpan, Math.max(estTextW, 420)) : sceneSpan
      h = kind === 'text' ? estTextH : dividerLabel ? 32 : 24
      x = Math.round(minX)
      y = Math.round(minY - h - 32)
      escapeDir = 'up'
    }
  }

  const clearPos = nudgeAnnotationClearOfObstacles({ x, y, w, h }, obstacles, escapeDir, 16)
  x = clearPos.x
  y = clearPos.y

  const attachGroup = typeof args.group === 'string' && args.group.trim() ? resolveGroupRef(args.group) : null

  if (kind === 'text') {
    const annId = g.addAnnotation(
      {
        kind: 'text',
        x,
        y,
        w,
        text: textStr,
        size,
        bold: typeof args.bold === 'boolean' ? args.bold : size === 'display' || size === 'title',
        tone,
      },
      { skipUndo: true },
    )
    if (attachGroup) {
      g.moveNodeToGroup(annId, attachGroup.id, { skipUndo: true })
    }
    return {
      ok: true,
      toolResultText: `OK: added text annotation ${annId} (${textStr})`,
      uiSummary: `添加自由文本「${textStr.slice(0, 14)}」`,
    }
  }

  const rawW = Number(args.weight)
  const weight: 1 | 2 | 3 = rawW >= 3 ? 3 : rawW === 2 ? 2 : 1
  const annId = g.addAnnotation(
    {
      kind: 'divider',
      x,
      y,
      w: orientation === 'vertical' ? (dividerLabel ? 96 : 24) : w,
      h: orientation === 'vertical' ? h : dividerLabel ? 32 : 24,
      orientation,
      weight,
      tone,
      label: dividerLabel,
    },
    { skipUndo: true },
  )
  if (attachGroup) {
    g.moveNodeToGroup(annId, attachGroup.id, { skipUndo: true })
  }
  return {
    ok: true,
    toolResultText: `OK: added divider ${annId} (${orientation})`,
    uiSummary: dividerLabel ? `添加分割线「${dividerLabel}」` : '添加分割线',
  }
}

export async function executeFlowCanvasToolCall(
  call: FlowToolCall,
  ctx: FlowExecContext,
): Promise<FlowSingleExecResult> {
  const g = useCanvasGraphStore.getState()
  const f = useCanvasFlowStore.getState()
  const ui = useCanvasUiStore.getState()
  const v = useCanvasVaultStore.getState()
  const args = call.arguments || {}

  switch (call.name) {
    /* 1. 新建工具/文本/正式素材节点（16 正交核心：并行单卡自动归组 + 高成本视频门控 + 必填校验） */
    case 'canvas_create_tool_node': {
      const hasMaterialId = typeof args.material_id === 'string' && args.material_id.trim().length > 0
      const rawToolIdInput = typeof args.tool_id === 'string' ? args.tool_id.trim() : ''
      const hasTextContentHint =
        (typeof args.content === 'string' && args.content.trim().length > 0) ||
        args.doc_kind === 'board' ||
        args.doc_kind === 'table' ||
        args.doc_kind === 'doc'
      const normalizedAlias = /^(?:board|table|doc|document|markdown|note|text)$/i.test(rawToolIdInput)
        ? 'text.note'
        : rawToolIdInput
      const rawToolId = normalizedAlias || (!hasMaterialId && hasTextContentHint ? 'text.note' : '')
      if (!hasMaterialId && !rawToolId) {
        return {
          ok: false,
          toolResultText:
            'ERROR: 缺少必填参数 tool_id（可选 text.note | image.generate | image.process | video.generate | video.process | audio.tts；拉取正式素材请传 material_id）',
          uiSummary: '缺少工具类型 tool_id',
        }
      }
      const toolId = rawToolId || 'source.material'
      if (toolId === 'edit.timeline') {
        ui.setTimelineOpen(true)
        applyOptionalSay(args.say)
        return { ok: true, toolResultText: 'OK: opened timeline drawer', uiSummary: '打开时间轴剪辑台' }
      }

      const nodeColumn = normalizeBoardColumn(args.column)
      const rawGroupLabel =
        typeof args.group_label === 'string' && args.group_label.trim() ? args.group_label.trim() : undefined
      const boardDesc =
        typeof args.board_desc === 'string' && args.board_desc.trim() ? args.board_desc.trim() : undefined
      const groupSurface = normalizeGroupSurface(args.group_surface)
      const inFlightLiveGroupIds = new Set(
        Object.values(ctx.parallelGroupBatches)
          .map((b) => b.liveGroupId)
          .filter((id): id is string => Boolean(id)),
      )
      const resolvedTargetGrp = args.target_group
        ? resolveGroupRef(args.target_group)
        : rawGroupLabel && /^g\d+$/i.test(rawGroupLabel)
          ? resolveGroupRef(rawGroupLabel)
          : null
      const matchedLiveByTarget =
        resolvedTargetGrp && inFlightLiveGroupIds.has(resolvedTargetGrp.id)
          ? Object.values(ctx.parallelGroupBatches).find((b) => b.liveGroupId === resolvedTargetGrp.id) || null
          : null
      const existingTargetGrp = matchedLiveByTarget ? null : resolvedTargetGrp
      const rawTargetGroup = typeof args.target_group === 'string' ? args.target_group.trim() : ''
      const candidateLabel =
        matchedLiveByTarget?.groupLabel ||
        rawGroupLabel ||
        (!existingTargetGrp && rawTargetGroup && !/^g\d+$/i.test(rawTargetGroup) ? rawTargetGroup : undefined)
      const inFlightLiveBatch =
        !existingTargetGrp && candidateLabel
          ? Object.values(ctx.parallelGroupBatches).find(
              (b) => !b.targetGroupId && b.groupLabel === candidateLabel,
            ) || null
          : null
      // 同名 group_label 收敛：仅收敛至跨轮既有展板（排除本轮刚创建的活体展板，确保流式直落同一批次）
      const existingSameNameGrp =
        !existingTargetGrp && !inFlightLiveBatch && candidateLabel
          ? g.groups.find((gr) => gr.label.trim() === candidateLabel && !inFlightLiveGroupIds.has(gr.id)) || null
          : null
      const targetGrp = existingTargetGrp || existingSameNameGrp
      let groupLabel = targetGrp ? undefined : candidateLabel
      // 同轮单展板隐式继承：首卡带 group_label 建板、后续镜卡省略 group_label 时自动归入该唯一新建展板（双展板 >=2 与独立素材/连线绝不误并）
      if (!targetGrp && !groupLabel && !args.material_id && !args.connect_to) {
        const activeNew = Object.values(ctx.parallelGroupBatches).filter((b) => b.groupLabel && !b.targetGroupId)
        if (activeNew.length === 1) groupLabel = activeNew[0].groupLabel
      }

      // 1a. 正式素材直拉（material_id 如 "m3"）+ 可选直连 connect_to/slot
      if (typeof args.material_id === 'string' && args.material_id.trim()) {
        const rawMat = args.material_id.trim()
        const matId = Number(rawMat.replace(/^m/i, ''))
        const mat = Number.isFinite(matId) ? v.materials.find((m) => m.id === matId) : undefined
        if (!mat) {
          return {
            ok: false,
            toolResultText: `ERROR: 正式素材 ${rawMat} 不存在，请先核对 [正式素材] 目录`,
            uiSummary: '未找到正式素材',
          }
        }
        const captionStr = typeof args.caption === 'string' && args.caption.trim() ? args.caption.trim() : undefined
        const existingOnCanvas =
          !groupLabel && !targetGrp
            ? g.nodes.find((n) => n.materialNodeId === matId || n.vaultNodeId === matId)
            : undefined

        let nodeId = existingOnCanvas?.id || ''
        let batchSlot: { batch: ParallelGroupBatchState; pos: { x: number; y: number } } | null = null

        ensureUndoOnce(ctx)
        if (!nodeId) {
          const matBox = estimatePendingCreateBox({
            kind: 'material',
            mediaKind: mat.nodeType === 'DOCUMENT' ? 'DOCUMENT' : ((mat.mediaKind as any) || 'IMAGE'),
            caption: captionStr,
          })
          batchSlot = allocateParallelBatchPosition(
            ctx.parallelGroupBatches,
            {
              groupLabel,
              boardDesc,
              surface: groupSurface,
              targetGroupId: targetGrp?.id || null,
              cardKind: mat.nodeType === 'DOCUMENT' ? 'text' : 'visual',
              priorCreatedIds: ctx.createdNodeIds,
              initialPlacedCoords: ctx.initialPlacedCoords,
            },
            matBox,
          )
          g.runTransaction(
            () => {
              nodeId = useCanvasGraphStore.getState().addSourceFromMaterial(mat, batchSlot?.pos)
              if (nodeId) {
                const patch: Partial<FlowCanvasNode> = {}
                if (typeof args.label === 'string' && args.label.trim()) patch.title = args.label.trim()
                if (captionStr) patch.caption = captionStr
                if (Object.keys(patch).length) {
                  useCanvasGraphStore.getState().updateNode(nodeId, patch, { skipUndo: true })
                }
              }
            },
            { skipUndo: true },
          )
          if (nodeId) ctx.createdNodeIds.push(nodeId)
        }

        if (!nodeId) {
          return { ok: false, toolResultText: `ERROR: 拉取正式素材 ${rawMat} 失败`, uiSummary: '拉取素材失败' }
        }

        useCanvasFlowStore.getState().ensureStickyHandles(useCanvasGraphStore.getState().nodes.map((n) => n.id))
        ctx.affectedNodeIds.push(nodeId)
        if (batchSlot) {
          recordParallelBatchNode(batchSlot.batch, nodeId, ctx.initialPlacedCoords, nodeColumn)
          if (batchSlot.batch.hasExplicitLayoutElements) {
            reconcileStreamingBoardVertical(batchSlot.batch, ctx.initialPlacedCoords)
          }
        }

        const connectTargetRaw = args.connect_to ?? args.target
        if (connectTargetRaw) {
          const dst = resolveNodeRef(connectTargetRaw, ctx)
          if (!dst || dst.type !== 'tool') {
            return {
              ok: false,
              toolResultText: `ERROR: connect_to 目标(${String(connectTargetRaw)})必须是已存在的工具节点`,
              uiSummary: '连线目标无效',
            }
          }
          const sk = args.slot ? normalizeSlotKey(String(args.slot), dst) : undefined
          if (args.slot && !sk) {
            const validSlots = getFlowToolInputParams(dst).map((p) => `${p.key}(${p.modality})`).join(',')
            return {
              ok: false,
              toolResultText: `ERROR: 槽位 "${String(args.slot)}" 无效；${handleOf(dst.id)} 可用槽位=[${validSlots}]`,
              uiSummary: '槽位无效',
            }
          }
          let connected = false
          g.runTransaction(
            () => {
              connected = useCanvasGraphStore.getState().connectEdge(nodeId, dst.id, sk)
            },
            { skipUndo: true },
          )
          if (!connected) {
            const validSlots = getFlowToolInputParams(dst).map((p) => `${p.key}(${p.modality})`).join(',')
            return {
              ok: false,
              toolResultText: `ERROR: 无法将 ${handleOf(nodeId)} 接入 ${handleOf(dst.id)}${sk ? `.${sk}` : ''}（模态不兼容或存在环）；可用槽位=[${validSlots}]`,
              uiSummary: '连线模态不兼容',
            }
          }
          ctx.affectedNodeIds.push(dst.id)
          if (!batchSlot) ctx.cameraFocusIds.push(nodeId, dst.id)
          f.setFocusNodeId(dst.id)
          applyOptionalSay(args.say)
          return {
            ok: true,
            toolResultText: `OK: ${existingOnCanvas ? 'reused' : 'added'} material ${handleOf(nodeId)}「${mat.title}」and wired to ${handleOf(dst.id)}${sk ? `.${sk}` : ''}`,
            uiSummary: `拉入「${mat.title}」并接入 ${handleOf(dst.id)}`,
          }
        }

        f.setFocusNodeId(nodeId)
        if (!batchSlot) ctx.cameraFocusIds.push(nodeId)
        applyOptionalSay(args.say)
        const srcNode = useCanvasGraphStore.getState().nodes.find((n) => n.id === nodeId)
        const docHint = srcNode?.kind === 'DOCUMENT' ? ` (${(srcNode.content || '').length}字)` : ''
        return {
          ok: true,
          needsReActInspect: true,
          toolResultText: `OK: ${existingOnCanvas ? 'located' : 'added'} material ${handleOf(nodeId)}「${mat.title}」${docHint}`,
          uiSummary: `拉入素材「${mat.title}」`,
        }
      }

      // 1b. 一等公民 TEXT/TABLE/BOARD（doc_kind="board" 单调用流式拆解为独立自由文本+粗白分割线+全宽表格卡；doc/table 落独立卡）
      if (toolId === 'text.note') {
        const textBody = String(args.content ?? args.prompt ?? '').trim()
        if (!textBody) {
          if (typeof args.say === 'string' && args.say.trim()) {
            applyOptionalSay(args.say)
            return { ok: true, toolResultText: 'OK: spoken without empty text card', uiSummary: '' }
          }
          // 防空壳：正文为空且无显式标题时拒建白板卡，交由 ReAct 纠偏
          if (!(typeof args.label === 'string' && args.label.trim())) {
            return { ok: false, toolResultText: 'ERROR: text.note 缺少 content 正文', uiSummary: '' }
          }
        }
        const isMarkdownBoard =
          args.doc_kind === 'board' ||
          /^board$/i.test(rawToolIdInput) ||
          Boolean(ctx.markdownBoardStates[streamKeyOf(call)])
        if (isMarkdownBoard) {
          const callKey = streamKeyOf(call)
          const boardRes = syncMarkdownBoardToCanvas(
            callKey,
            textBody,
            {
              groupLabel: rawGroupLabel || groupLabel,
              label: typeof args.label === 'string' ? args.label : undefined,
              column: nodeColumn,
              isStreaming: false,
            },
            ctx,
          )
          delete ctx.markdownBoardStates[callKey]
          applyOptionalSay(args.say)
          const outlineBrief =
            boardRes.outline.length > 0
              ? boardRes.outline.length <= 10
                ? boardRes.outline.join(' / ')
                : `${boardRes.outline.slice(0, 10).join(' / ')} …共${boardRes.outline.length}节`
              : ''
          return {
            ok: boardRes.ok,
            toolResultText: boardRes.ok
              ? outlineBrief
                ? `OK: built board「${boardRes.groupLabel}」(含: ${outlineBrief})`
                : `OK: built board「${boardRes.groupLabel}」(${boardRes.count} primitives)`
              : 'ERROR: 展板正文为空',
            uiSummary: `已铺开「${boardRes.groupLabel}」展板`,
          }
        }
        const docKind = args.doc_kind === 'table' ? 'table' : args.doc_kind === 'doc' ? 'doc' : undefined
        const parsedTable = tryParseMarkdownTableData(textBody)
        const finalDocKind = parsedTable ? 'table' : docKind
        const finalTitle = typeof args.label === 'string' && args.label.trim() ? args.label.trim() : undefined

        // 核销同 call 的流式占位节点（补齐可能晚到的 group_label 归组，零重复落卡）
        const callKey = streamKeyOf(call)
        const streamed = ctx.streamingEntries[callKey]
        if (streamed && streamed.kind === 'node') {
          delete ctx.streamingEntries[callKey]
          const liveNode = useCanvasGraphStore.getState().nodes.find((n) => n.id === streamed.id)
          if (liveNode) {
            const finalRole: 'table' | 'doc' = parsedTable || finalDocKind === 'table' ? 'table' : 'doc'
            let batchForStream = streamed.batchKey ? ctx.parallelGroupBatches[streamed.batchKey] : undefined
            if (!batchForStream && groupLabel) {
              batchForStream = adoptEntityIntoBoardBatch(
                ctx,
                { kind: 'node', id: streamed.id, role: finalRole },
                groupLabel,
              )
            }
            const targetW = batchForStream
              ? EDITORIAL_BOARD_W
              : parsedTable
                ? computeTableColumnMetrics(parsedTable).naturalCardW
                : estimateTextCardSize(textBody).w
            useCanvasGraphStore.getState().updateNode(
              streamed.id,
              {
                ...(finalTitle ? { title: finalTitle } : {}),
                content: textBody,
                excerpt: textBody.slice(0, 220),
                w: targetW,
                ...(parsedTable ? { docKind: 'table', tableData: parsedTable } : finalDocKind ? { docKind: finalDocKind } : {}),
              },
              { skipUndo: true },
            )
            if (batchForStream) {
              reconcileStreamingBoardVertical(batchForStream, ctx.initialPlacedCoords)
            } else {
              recordLooseTurnItemAndMaybePromote(ctx, { kind: 'node', id: streamed.id, role: finalRole })
            }
            applyOptionalSay(args.say)
            return {
              ok: true,
              toolResultText: `OK: finalized streamed TEXT node ${handleOf(streamed.id)}`,
              uiSummary: `写入文本节点 ${handleOf(streamed.id)}`,
            }
          }
        }

        ensureUndoOnce(ctx)
        const inNewBoard = Boolean(groupLabel && !targetGrp)
        const initialBoardDocW = inNewBoard
          ? EDITORIAL_BOARD_W
          : parsedTable
            ? computeTableColumnMetrics(parsedTable).naturalCardW
            : estimateTextCardSize(textBody).w
        const batchSlot = allocateParallelBatchPosition(
          ctx.parallelGroupBatches,
          {
            groupLabel,
            boardDesc,
            surface: groupSurface,
            targetGroupId: targetGrp?.id || null,
            cardKind: 'text',
          },
          estimatePendingCreateBox({ kind: 'text', content: textBody, preferredW: initialBoardDocW }),
        )
        const loosePos = !batchSlot && ctx.looseTurnItems.length > 0
          ? computeNextLooseVerticalPos(ctx, initialBoardDocW, 220)
          : undefined
        let id = ''
        g.runTransaction(
          () => {
            id = useCanvasGraphStore.getState().addTextNode({
              title: finalTitle,
              content: textBody,
              docKind: finalDocKind,
              pos: batchSlot?.pos || loosePos,
              draft: true,
            })
            if (id && initialBoardDocW) {
              useCanvasGraphStore.getState().updateNode(id, { w: initialBoardDocW }, { skipUndo: true })
            }
          },
          { skipUndo: true },
        )
        ctx.createdNodeIds.push(id)
        ctx.affectedNodeIds.push(id)
        useCanvasFlowStore.getState().ensureStickyHandles(useCanvasGraphStore.getState().nodes.map((n) => n.id))
        if (batchSlot) {
          recordParallelBatchNode(batchSlot.batch, id, ctx.initialPlacedCoords, nodeColumn)
          if (batchSlot.batch.hasExplicitLayoutElements) {
            reconcileStreamingBoardVertical(batchSlot.batch, ctx.initialPlacedCoords)
          }
          maybeFollowStreamingBoardBottom(ctx, batchSlot.batch)
        } else {
          const promoted = recordLooseTurnItemAndMaybePromote(ctx, {
            kind: 'node',
            id,
            role: parsedTable || finalDocKind === 'table' ? 'table' : 'doc',
            column: nodeColumn,
          })
          if (!promoted) {
            f.setFocusNodeId(id)
            ctx.cameraFocusIds.push(id)
          }
        }
        applyOptionalSay(args.say)
        return {
          ok: true,
          toolResultText: `OK: created TEXT node ${handleOf(id)}`,
          uiSummary: `新建文本节点 ${handleOf(id)}`,
        }
      }

      // 1c. 标准工具节点（支持并行单卡自动成展板 + 严格模型校验 + 保护用户 sub_tool）
      const toolDef = findToolById(toolId)
      if (!toolDef) {
        return { ok: false, toolResultText: `ERROR: 未知工具 ${toolId}`, uiSummary: `未知工具 ${toolId}` }
      }

      let resolvedModel: string | undefined
      if (typeof args.model === 'string' && args.model.trim()) {
        const rm = resolveFlowModel(args.model.trim(), toolDef.id, toolDef.kind)
        if (!rm) {
          return {
            ok: false,
            toolResultText: `ERROR: 未知或不兼容模型 "${args.model.trim()}"；${toolDef.id} 当前可用模型=[${listActiveModelsSummary(toolDef.id, toolDef.kind)}]`,
            uiSummary: `未知模型 ${args.model.trim()}`,
          }
        }
        resolvedModel = rm.id
      }

      const count = Math.max(1, Math.min(16, Number(args.count) || 1))
      const singleLabel = typeof args.label === 'string' && args.label.trim() ? args.label.trim() : undefined
      const ratioStr = typeof args.ratio === 'string' && args.ratio.trim() ? args.ratio.trim() : undefined
      // 落卡克制原则：工具节点顶部已有原厂 Logo+标题+模型简称，绝不往底部落冗长 caption（caption 仅留给纯源素材 material_id）
      const explicitSub = typeof args.sub_tool === 'string' && args.sub_tool.trim() ? args.sub_tool.trim() : undefined
      const wantMask = args.open_spatial_mask === true
      const effectiveSub = explicitSub || (wantMask && isProcessTool(toolDef.id) ? 'edit' : undefined)

      const sources: FlowCanvasNode[] = []
      const missingSourceRefs: string[] = []
      if (args.source) {
        const sNode = resolveNodeRef(args.source, ctx, { allowCreateFromMaterial: true })
        if (sNode) sources.push(sNode)
        else missingSourceRefs.push(String(args.source))
      }
      if (Array.isArray(args.sources)) {
        for (const sr of args.sources) {
          const sNode = resolveNodeRef(sr, ctx, { allowCreateFromMaterial: true })
          if (sNode && !sources.some((x) => x.id === sNode.id)) sources.push(sNode)
          else if (!sNode && String(sr ?? '').trim()) missingSourceRefs.push(String(sr))
        }
      }
      if (missingSourceRefs.length > 0 && sources.length === 0) {
        return {
          ok: false,
          toolResultText: `ERROR: 未找到引用的上游节点 [${missingSourceRefs.slice(0, 4).join(',')}]，请先核对画布短号 #N 或先创建锚点节点`,
          uiSummary: '未找到上游参考节点',
        }
      }
      if (count > 1 && sources.length > 1) {
        return {
          ok: false,
          toolResultText:
            'ERROR: count > 1 时禁止同时传入多个 sources（会把所有图都连进每张卡）。请改用多条单卡调用，每张卡用 inputs:[{source:"#N",slot:"..."}] 分别绑定。',
          uiSummary: '禁止批量广播多图连线',
        }
      }
      // 单轮防爆兜底上限（默认<=6、用户明确指定数量可突破至 16 张，防止极端失控倾倒；高成本运行扣费仍由 canvas_prepare_run 闸门把关）
      if (ctx.createdNodeIds.length + count > 16) {
        return {
          ok: false,
          toolResultText: `ERROR: 单轮防爆保护：单次最多新建 16 张卡片（本轮已建 ${ctx.createdNodeIds.length} 张，本次请求 ${count} 张）。如需更多请分批落地并顺手与用户确认。`,
          uiSummary: '已触发单轮建卡防爆上限',
        }
      }

      const hasBatchGroup = Boolean(groupLabel || targetGrp)
      const openPanelDefault =
        args.open_panel === true || wantMask
          ? true
          : args.open_panel === false
            ? false
            : !(hasBatchGroup || count > 1)

      ensureUndoOnce(ctx)
      const createdIds: string[] = []
      const wireErrors: string[] = []
      const cardBox = estimatePendingCreateBox({
        kind: 'tool',
        toolId: toolDef.id,
        mediaKind: toolDef.kind as any,
        ratio: ratioStr,
        openPanel: openPanelDefault,
      })
      const batchSlots: Array<{ batch: ParallelGroupBatchState; pos: { x: number; y: number } }> = []
      let standalonePositions: Array<{ x: number; y: number }> = []

      if (hasBatchGroup) {
        for (let i = 0; i < count; i++) {
          const slot = allocateParallelBatchPosition(
            ctx.parallelGroupBatches,
            {
              groupLabel,
              boardDesc,
              surface: groupSurface,
              targetGroupId: targetGrp?.id || null,
              cardKind: 'visual',
              priorCreatedIds: ctx.createdNodeIds,
              initialPlacedCoords: ctx.initialPlacedCoords,
            },
            cardBox,
          )
          if (slot) batchSlots.push(slot)
        }
      } else if (count > 1) {
        standalonePositions = findFreeFlowBatchPositions(useCanvasGraphStore.getState().nodes, count, cardBox, {
          cols: Math.min(3, count),
          gapX: SHELF_COL_GAP,
          gapY: SHELF_ROW_GAP,
        })
      }

      g.runTransaction(
        () => {
          for (let i = 0; i < count; i++) {
            const nodePos = hasBatchGroup ? batchSlots[i]?.pos : standalonePositions[i]
            const nodeLabel = count === 1 ? singleLabel : singleLabel ? `${singleLabel} ${i + 1}` : undefined
            const hasExplicitSlot = typeof args.slot === 'string' && args.slot.trim().length > 0
            const id = useCanvasGraphStore.getState().addToolNode(toolDef, {
              sourceNodeId: hasExplicitSlot ? null : sources[0]?.id || null,
              pos: nodePos,
              label: nodeLabel,
              model: resolvedModel,
              prompt: typeof args.prompt === 'string' ? args.prompt : undefined,
              ratio: ratioStr,
              resolution:
                typeof args.resolution === 'string'
                  ? toolDef.kind === 'VIDEO' && /^4k$/i.test(args.resolution.trim())
                    ? '1080P'
                    : args.resolution
                  : undefined,
              durationSec: args.duration_sec != null ? clampVideoDurationSec(args.duration_sec) : undefined,
              subTool: effectiveSub,
              openPanel: openPanelDefault,
            })
            createdIds.push(id)
            ctx.createdNodeIds.push(id)
            ctx.affectedNodeIds.push(id)

            const curToolNode = useCanvasGraphStore.getState().nodes.find((n) => n.id === id)
            const explicitSlot = hasExplicitSlot ? normalizeSlotKey(String(args.slot), curToolNode) : undefined
            if (sources.length > 0 && hasExplicitSlot && !explicitSlot) {
              wireErrors.push(`无效槽位 "${String(args.slot)}"`)
            } else if (sources.length > 0 && hasExplicitSlot && explicitSlot) {
              const ok0 = useCanvasGraphStore.getState().connectEdge(sources[0].id, id, explicitSlot)
              if (!ok0) wireErrors.push(`无法将 ${handleOf(sources[0].id)} 接入槽位 ${explicitSlot}`)
            }
            for (let si = 1; si < sources.length; si++) {
              if (!hasExplicitSlot || explicitSlot) {
                const okN = useCanvasGraphStore.getState().connectEdge(sources[si].id, id, explicitSlot)
                if (!okN) wireErrors.push(`无法将 ${handleOf(sources[si].id)} 接入 ${handleOf(id)}`)
              }
            }

            if (Array.isArray(args.inputs)) {
              for (const b of args.inputs) {
                const src = resolveNodeRef(b?.source, ctx, { allowCreateFromMaterial: true })
                if (!src) {
                  wireErrors.push(`未找到上游节点 "${String(b?.source || '')}"`)
                  continue
                }
                const rawBSlot = typeof b?.slot === 'string' && b.slot.trim() ? b.slot.trim() : undefined
                const sk = rawBSlot ? normalizeSlotKey(rawBSlot, curToolNode) : undefined
                if (rawBSlot && !sk) {
                  wireErrors.push(`无效槽位 "${rawBSlot}"`)
                  continue
                }
                const okIn = useCanvasGraphStore.getState().connectEdge(src.id, id, sk)
                if (!okIn) wireErrors.push(`无法将 ${handleOf(src.id)} 接入槽位 ${sk || '默认'}`)
              }
            }
          }
        },
        { skipUndo: true },
      )

      useCanvasFlowStore.getState().ensureStickyHandles(useCanvasGraphStore.getState().nodes.map((n) => n.id))

      if (hasBatchGroup) {
        createdIds.forEach((cid, idx) => {
          const bSlot = batchSlots[idx] || batchSlots[0]
          if (bSlot) {
            recordParallelBatchNode(bSlot.batch, cid, ctx.initialPlacedCoords, nodeColumn)
            if (bSlot.batch.hasExplicitLayoutElements) {
              reconcileStreamingBoardVertical(bSlot.batch, ctx.initialPlacedCoords)
            }
          }
        })
      }

      if (wireErrors.length > 0) {
        return {
          ok: false,
          toolResultText: `ERROR: 节点已创建 [${createdIds.map(handleOf).join(',')}]，但连线失败：${wireErrors.slice(0, 3).join('；')}`,
          uiSummary: `部分连线未生效`,
        }
      }
      const lastId = createdIds[createdIds.length - 1]
      if (lastId) {
        if (!hasBatchGroup) {
          f.setFocusNodeId(lastId)
          ctx.cameraFocusIds.push(...createdIds)
        }
        if (wantMask && isProcessTool(toolDef.id)) {
          const procNode = useCanvasGraphStore.getState().nodes.find((n) => n.id === lastId)
          if (!explicitSub && procNode) {
            const curSub = String(procNode.params?.extra?.subTool || '')
            if (!curSub) {
              const editSub = resolveProcessSubTool(procNode.toolId, 'edit')
              if (editSub) g.selectProcessSubTool(lastId, editSub)
            }
          }
          g.setExpandedIds(Array.from(new Set([...useCanvasGraphStore.getState().expandedIds, lastId])))
          ui.requestSpatialMask(lastId)
        }
      }

      const handles = createdIds.map(handleOf).join(',')
      applyOptionalSay(args.say)
      return {
        ok: true,
        toolResultText: `OK: created ${createdIds.length} ${toolDef.id} node(s) [${handles}]`,
        uiSummary: `新建 ${count > 1 ? `${count} 个` : ''}${toolDef.label} ${handles}`,
      }
    }

    /* 2. 更新单个或多个节点（支持 content_edits 多处原子替换、keep_old_compare、DOCUMENT/分组/caption） */
    case 'canvas_update_node': {
      let targets: FlowCanvasNode[] = []
      let annTargets: FlowCanvasAnnotation[] = []
      let expandedGroup: FlowCanvasGroup | null = null
      const hasNodeLevelUpdate =
        args.prompt !== undefined ||
        args.prompt_append !== undefined ||
        args.prompt_replace_from !== undefined ||
        args.content !== undefined ||
        args.content_append !== undefined ||
        args.content_replace_from !== undefined ||
        Array.isArray(args.content_edits) ||
        args.model !== undefined ||
        args.ratio !== undefined ||
        args.resolution !== undefined ||
        args.duration_sec !== undefined ||
        args.sub_tool !== undefined ||
        args.open_panel !== undefined ||
        args.open_spatial_mask !== undefined ||
        args.swap_material_id !== undefined ||
        args.caption !== undefined

      if (Array.isArray(args.targets) && args.targets.length) {
        if (args.targets.length === 1) {
          const singleGrp = resolveGroupRef(args.targets[0])
          if (singleGrp) expandedGroup = singleGrp
        }
        if (expandedGroup && !hasNodeLevelUpdate && typeof args.label === 'string' && args.label.trim()) {
          ensureUndoOnce(ctx)
          g.runTransaction(() => useCanvasGraphStore.getState().renameGroup(expandedGroup!.id, args.label.trim()), {
            skipUndo: true,
          })
          return {
            ok: true,
            toolResultText: `OK: renamed group ${String(args.targets[0])} to "${args.label.trim()}" (note: to update member shots inside a group, call canvas_update_node per node #N)`,
            uiSummary: `重命名分组为「${args.label.trim()}」`,
          }
        }
        const remainingRaw: unknown[] = []
        for (const item of args.targets) {
          const hitAnn = resolveAnnotationRef(item)
          if (hitAnn) annTargets.push(hitAnn)
          else remainingRaw.push(item)
        }
        if (remainingRaw.length) targets = resolveNodeList(remainingRaw, ctx)
      } else {
        const rawTgt = args.target || '$FOCUS'
        if (/^(ALL|\*|全部|所有)$/i.test(String(rawTgt).trim())) {
          targets = resolveNodeList(['ALL'], ctx)
        } else {
          const hitAnn = resolveAnnotationRef(rawTgt)
          if (hitAnn) {
            annTargets = [hitAnn]
          } else {
            const grp = resolveGroupRef(rawTgt)
            if (grp) {
              expandedGroup = grp
              const isGroupRenameOnly =
                typeof args.label === 'string' && args.label.trim().length > 0 && !hasNodeLevelUpdate
              if (isGroupRenameOnly) {
                ensureUndoOnce(ctx)
                g.runTransaction(() => useCanvasGraphStore.getState().renameGroup(grp.id, args.label.trim()), {
                  skipUndo: true,
                })
                return {
                  ok: true,
                  toolResultText: `OK: renamed group ${String(rawTgt)} to "${args.label.trim()}" (note: to update member shots inside a group, call canvas_update_node per node #N)`,
                  uiSummary: `重命名分组为「${args.label.trim()}」`,
                }
              }
              targets = grp.nodeIds
                .map((id) => g.nodes.find((n) => n.id === id))
                .filter((n): n is FlowCanvasNode => Boolean(n))
            } else {
              const t = resolveNodeRef(rawTgt, ctx)
              if (t) targets = [t]
            }
          }
        }
      }

      if (!targets.length && !annTargets.length) {
        return {
          ok: false,
          toolResultText: `ERROR: 未找到目标节点或自由文本(${String(args.target || args.targets || '$FOCUS')})，请先确认短号(#N 或 tN)`,
          uiSummary: '未找到目标',
        }
      }

      // 自由文本原语（tN）原地改写通道（与人类双击编辑 100% 同构，支持改写/追加/局部替换 + 纵深自动收紧）
      if (annTargets.length > 0) {
        ensureUndoOnce(ctx)
        const touchedGroupIds = new Set<string>()
        const updatedAnnHandles: string[] = []
        g.runTransaction(
          () => {
            const gTx = useCanvasGraphStore.getState()
            for (const ann of annTargets) {
              const prevText = ann.text || ''
              let nextText = prevText
              if (typeof args.content === 'string') {
                nextText = sanitizeAnnotationText(args.content)
              } else if (typeof args.prompt === 'string') {
                nextText = sanitizeAnnotationText(args.prompt)
              } else if (typeof args.content_append === 'string' && args.content_append.trim()) {
                const app = sanitizeAnnotationText(args.content_append)
                nextText = nextText ? `${nextText}\n${app}` : app
              } else if (Array.isArray(args.content_edits) && args.content_edits.length) {
                for (const ed of args.content_edits as Array<{ from?: string; to?: string }>) {
                  if (typeof ed?.from === 'string' && ed.from && nextText.includes(ed.from)) {
                    nextText = nextText.split(ed.from).join(String(ed.to ?? ''))
                  }
                }
                nextText = sanitizeAnnotationText(nextText)
              } else if (typeof args.content_replace_from === 'string' && args.content_replace_from) {
                nextText = sanitizeAnnotationText(
                  nextText
                    .split(args.content_replace_from)
                    .join(String(args.content_replace_to ?? '')),
                )
              }
              if (nextText !== prevText) {
                const annPatch: Partial<FlowCanvasAnnotation> = { text: nextText }
                // 若原本是短章节标题(title)却被改写成了 >36 字长段落，自动切回正文体态，杜绝巨字标题
                if ((ann.size || 'title') === 'title' && nextText.length > 36) {
                  annPatch.size = 'body'
                  annPatch.bold = false
                }
                gTx.updateAnnotation(ann.id, annPatch, { skipUndo: true })
                f.markAnnotationEdited(ann.id, prevText)
                ctx.editedAnnIds.push(ann.id)
                updatedAnnHandles.push(annHandleOf(ann.id))
                const owner = gTx.groups.find((gr) => getGroupMemberIds(gr).includes(ann.id))
                if (owner) touchedGroupIds.add(owner.id)
              }
            }
          },
          { skipUndo: true },
        )
        for (const gid of touchedGroupIds) {
          reconcileGroupVerticalAfterEdit(gid)
        }
        if (!targets.length) {
          return {
            ok: true,
            toolResultText: `OK: updated free-text ${updatedAnnHandles.join(',') || annTargets.map((a) => annHandleOf(a.id)).join(',')}`,
            uiSummary: `更新文本 ${annTargets.map((a) => annHandleOf(a.id)).join('、')}`,
          }
        }
      }

      // 防批量洗白硬防线（Batch 3 P0-1）：禁止用 targets 传同一段整句 prompt 覆写多个原本场景不同的镜头
      if (targets.length > 1 && typeof args.prompt === 'string' && args.prompt.trim().length > 0) {
        const distinctExistingPrompts = new Set(
          targets.map((t) => (t.params?.prompt || '').trim()).filter((p) => p.length > 0),
        )
        if (distinctExistingPrompts.size >= 2) {
          return {
            ok: false,
            toolResultText: `ERROR: 禁止用 targets 批量传同一段 prompt 覆写 ${targets.length} 个不同场景的镜头（会洗白各自剧情），请对每个镜头分别调用 canvas_update_node(target="#N", prompt=...)`,
            uiSummary: '已拦截跨镜批量覆写',
          }
        }
      }

      const wantMask = args.open_spatial_mask === true
      if (wantMask && targets.every((t) => t.type !== 'tool' || !isProcessTool(t.toolId))) {
        const first = targets[0]
        const suggestTool = first.kind === 'VIDEO' ? 'video.process' : 'image.process'
        return {
          ok: false,
          toolResultText: `ERROR: ${handleOf(first.id)}(${first.type === 'source' ? '源节点' : first.toolId || first.kind}) 无法直接打开涂抹蒙版，请改调 canvas_create_tool_node(tool_id="${suggestTool}", source="${handleOf(first.id)}", open_spatial_mask=true)`,
          uiSummary: '需先创建处理节点再开蒙版',
        }
      }

      const rawModel = typeof args.model === 'string' && args.model.trim() ? args.model.trim() : ''
      if (rawModel) {
        const toolTargets = targets.filter((t) => t.type === 'tool')
        if (!toolTargets.length) {
          return {
            ok: false,
            toolResultText: `ERROR: 目标节点 [${targets.map((x) => handleOf(x.id)).join(',')}] 中没有可切换模型的工具节点`,
            uiSummary: '无工具节点可切模型',
          }
        }
        const anyMatched = toolTargets.some((t) => Boolean(resolveFlowModel(rawModel, t.toolId, t.kind)))
        if (!anyMatched) {
          const sample = toolTargets[0]
          return {
            ok: false,
            toolResultText: `ERROR: 未知或不兼容模型 "${rawModel}"；${sample.toolId} 可用模型=[${listActiveModelsSummary(sample.toolId, sample.kind)}]`,
            uiSummary: `未知模型 ${rawModel}`,
          }
        }
      }

      const explicitSub = typeof args.sub_tool === 'string' && args.sub_tool.trim() ? args.sub_tool.trim() : ''
      const keepOldCompare = args.keep_old_compare === true

      ensureUndoOnce(ctx)
      const oldDupIds: string[] = []
      const missedTextEdits: string[] = []
      const tableParseErrors: string[] = []
      let anyDocTextChanged = false
      const requestedDocEdit =
        Array.isArray(args.content_edits) ||
        (typeof args.content_replace_from === 'string' && args.content_replace_from.length > 0)

      g.runTransaction(
        () => {
          if (expandedGroup && typeof args.label === 'string' && args.label.trim()) {
            useCanvasGraphStore.getState().renameGroup(expandedGroup.id, args.label.trim())
          }
          if (keepOldCompare) {
            for (const t of targets) {
              if (t.status === 'error') continue
              const dupId = useCanvasGraphStore.getState().duplicateNode(t.id, false)
              if (dupId) {
                useCanvasGraphStore.getState().updateNode(dupId, { title: `${t.title} · 旧版`, draft: true }, { skipUndo: true })
                oldDupIds.push(dupId)
              }
            }
            if (oldDupIds.length >= 2) {
              useCanvasGraphStore.getState().createGroup(oldDupIds, '旧版对照', { skipUndo: true })
            }
          }

          // 防批量覆盖各镜独立标题（如 镜01..镜04）：仅单节点非分组展开时允许写 metaPatch.title
          const allowNodeTitlePatch = !expandedGroup && targets.length === 1

          for (const t of targets) {
            if (args.swap_material_id && t.type === 'source') {
              const mNum = Number(String(args.swap_material_id).replace(/^m/i, ''))
              const mat = v.materials.find((m) => m.id === mNum)
              if (mat) useCanvasGraphStore.getState().swapSourceMaterial(t.id, mat)
            }
            const metaPatch: Partial<FlowCanvasNode> = {}
            if (allowNodeTitlePatch && typeof args.label === 'string' && args.label.trim()) {
              metaPatch.title = args.label.trim()
            }
            if (typeof args.caption === 'string') {
              const trimmedCap = args.caption.trim()
              if (!trimmedCap) {
                metaPatch.caption = undefined
              } else if (t.type === 'source' && t.kind !== 'DOCUMENT') {
                metaPatch.caption = trimmedCap
              }
            }
            if (Object.keys(metaPatch).length) {
              useCanvasGraphStore.getState().updateNode(t.id, metaPatch, { skipUndo: true })
            }

            if (t.kind === 'DOCUMENT') {
              const prevTableData = t.tableData
              const prevDocText = t.content ?? t.excerpt ?? ''
              const wasTable = t.docKind === 'table' || Boolean(prevTableData)
              const docRes = applyDocumentTextEdit(t, {
                content: args.content,
                content_append: args.content_append,
                content_replace_from: args.content_replace_from,
                content_replace_to: args.content_replace_to,
                content_edits: args.content_edits,
              })
              if (docRes.changed) {
                const latestNode = useCanvasGraphStore.getState().nodes.find((n) => n.id === t.id)
                const nextRaw = latestNode?.content ?? ''
                if (wasTable && !extractMarkdownTableData(nextRaw)) {
                  // 表格卡写入非合法表格文本时严禁静默保留旧 tableData 假装成功，立即回滚并报错
                  useCanvasGraphStore.getState().updateNode(
                    t.id,
                    { content: prevDocText, excerpt: prevDocText.slice(0, 220), tableData: prevTableData },
                    { skipUndo: true },
                  )
                  tableParseErrors.push(`${handleOf(t.id)} 表格 Markdown 缺少标准表头与 | --- | 分隔行`)
                } else {
                  anyDocTextChanged = true
                  if (latestNode?.tableData) {
                    const diff = diffTableChanges(prevTableData, latestNode.tableData)
                    f.markNodeEdited(t.id, diff)
                  } else {
                    f.markNodeEdited(t.id, { prevText: prevDocText })
                  }
                  ctx.contentEditedNodeIds.push(t.id)
                }
              }
              if (docRes.missedEdits.length) missedTextEdits.push(...docRes.missedEdits)
            }

            if (t.type === 'tool' && t.params) {
              if (explicitSub && isProcessTool(t.toolId)) {
                const sub = resolveProcessSubTool(t.toolId, explicitSub)
                if (sub) useCanvasGraphStore.getState().selectProcessSubTool(t.id, sub)
              }
              const patch: Record<string, any> = {}
              const curPrompt = t.params.prompt || ''
              if (typeof args.prompt === 'string') {
                patch.prompt = preservePromptAnchors(curPrompt, args.prompt)
              } else if (typeof args.prompt_append === 'string' && args.prompt_append.trim()) {
                patch.prompt = curPrompt ? `${curPrompt}，${args.prompt_append.trim()}` : args.prompt_append.trim()
              } else if (typeof args.prompt_replace_from === 'string' && args.prompt_replace_from) {
                const replaced = curPrompt.split(args.prompt_replace_from).join(String(args.prompt_replace_to || ''))
                patch.prompt = preservePromptAnchors(curPrompt, replaced)
              } else if (Array.isArray(args.content_edits) && args.content_edits.length > 0) {
                let working = curPrompt
                let applied = 0
                for (const item of args.content_edits as Array<{ from?: string; to?: string }>) {
                  const fromStr = typeof item?.from === 'string' ? item.from : ''
                  if (!fromStr || !working.includes(fromStr)) continue
                  working = working.split(fromStr).join(String(item?.to ?? ''))
                  applied += 1
                }
                if (applied > 0) {
                  patch.prompt = preservePromptAnchors(curPrompt, working)
                }
              }
              // 先应用显式 ratio/resolution/duration_sec，再通过 buildModelParamPatch 按目标模型能力上限统一收敛校验
              if (typeof args.ratio === 'string' && args.ratio.trim()) patch.ratio = args.ratio.trim()
              if (typeof args.resolution === 'string' && args.resolution.trim()) {
                patch.resolution =
                  t.kind === 'VIDEO' && /^4k$/i.test(args.resolution.trim())
                    ? '1080P'
                    : args.resolution.trim()
              }
              if (args.duration_sec != null) patch.durationSec = clampVideoDurationSec(args.duration_sec)
              if (rawModel) {
                const rm = resolveFlowModel(rawModel, t.toolId, t.kind)
                if (rm) {
                  Object.assign(patch, buildModelParamPatch(rm, { ...t.params, ...patch }))
                }
              }
              if (Object.keys(patch).length) {
                useCanvasGraphStore.getState().updateNodeParams(t.id, patch, { skipUndo: true })
                if (typeof patch.prompt === 'string' && patch.prompt !== curPrompt) {
                  f.markNodeEdited(t.id, { prevText: curPrompt })
                  ctx.contentEditedNodeIds.push(t.id)
                }
              }
              if (args.open_panel === true || wantMask) {
                const curExp = useCanvasGraphStore.getState().expandedIds
                useCanvasGraphStore.getState().setExpandedIds(Array.from(new Set([...curExp, t.id])))
              } else if (args.open_panel === false) {
                useCanvasGraphStore
                  .getState()
                  .setExpandedIds(useCanvasGraphStore.getState().expandedIds.filter((x) => x !== t.id))
              }
              if (wantMask && isProcessTool(t.toolId)) {
                const curSub = String(useCanvasGraphStore.getState().nodes.find((x) => x.id === t.id)?.params?.extra?.subTool || '')
                if (!explicitSub && !curSub) {
                  const editSub = resolveProcessSubTool(t.toolId, 'edit')
                  if (editSub) useCanvasGraphStore.getState().selectProcessSubTool(t.id, editSub)
                }
                ui.requestSpatialMask(t.id)
              }
            }
            ctx.affectedNodeIds.push(t.id)
          }
        },
        { skipUndo: true },
      )

      if (oldDupIds.length) {
        useCanvasFlowStore.getState().ensureStickyHandles(useCanvasGraphStore.getState().nodes.map((n) => n.id))
      }

      if (tableParseErrors.length > 0 && !anyDocTextChanged) {
        return {
          ok: false,
          toolResultText: `ERROR: 表格更新未生效（${tableParseErrors.join('；')}），请传入标准 GFM Markdown 表格（含表头、| --- | 分隔行与数据行）`,
          uiSummary: '表格格式解析失败',
        }
      }

      if (requestedDocEdit && !anyDocTextChanged && missedTextEdits.length > 0 && targets.every((t) => t.kind === 'DOCUMENT')) {
        return {
          ok: false,
          toolResultText: `ERROR: 未在文本卡中找到待替换片段 [${missedTextEdits.slice(0, 3).join(' | ')}]，请先 canvas_inspect_nodes 核对原文`,
          uiSummary: '未命中待替换片段',
        }
      }

      const last = targets[targets.length - 1]
      f.setFocusNodeId(last.id)
      ctx.cameraFocusIds.push(...targets.map((x) => x.id))
      const missedNote = missedTextEdits.length ? ` (missed: ${missedTextEdits.join(', ')})` : ''
      return {
        ok: true,
        toolResultText: `OK: updated ${targets.map((x) => handleOf(x.id)).join(',')}${oldDupIds.length ? ` (kept ${oldDupIds.length} old compare copy)` : ''}${missedNote}`,
        uiSummary: `更新 ${targets.map((x) => handleOf(x.id)).join('、')}${oldDupIds.length ? '（保留旧版对照）' : ''}`,
      }
    }

    /* 3. 声明式连线与槽位重组 */
    case 'canvas_rewire_input': {
      const target = resolveNodeRef(args.target || '$FOCUS', ctx)
      if (!target || target.type !== 'tool') {
        return { ok: false, toolResultText: 'ERROR: target 必须是已存在的工具节点', uiSummary: '目标非工具节点' }
      }
      const action = String(args.action || 'add')
      ensureUndoOnce(ctx)
      const syncRef = args.sync_prompt_ref !== false

      if (action === 'clear_all') {
        const prevUpIds = useCanvasGraphStore.getState().edges.filter((e) => e.to === target.id).map((e) => e.from)
        const prevUps = prevUpIds
          .map((id) => useCanvasGraphStore.getState().nodes.find((n) => n.id === id))
          .filter((n): n is FlowCanvasNode => Boolean(n))
        g.runTransaction(
          () => {
            useCanvasGraphStore.getState().clearIncomingEdges(target.id)
            if (syncRef && target.params) {
              let p = target.params.prompt || ''
              let refs = target.params.refs || []
              for (const u of prevUps) {
                const synced = syncPromptRefOnRewire(p, refs, u, null)
                p = synced.prompt
                refs = synced.refs
              }
              useCanvasGraphStore.getState().updateNodeParams(target.id, { prompt: p, refs }, { skipUndo: true })
            }
          },
          { skipUndo: true },
        )
        ctx.affectedNodeIds.push(target.id)
        return { ok: true, toolResultText: `OK: cleared all inputs of ${handleOf(target.id)}`, uiSummary: `清空 ${handleOf(target.id)} 连线` }
      }

      if (action === 'remove') {
        const oldNode = resolveNodeRef(args.from_old, ctx)
        if (!oldNode) return { ok: false, toolResultText: 'ERROR: 未找到要断开的 from_old 节点', uiSummary: '未找到原上游' }
        const explicitSlot = args.slot ? normalizeSlotKey(String(args.slot), target) : undefined
        g.runTransaction(
          () => {
            if (explicitSlot) {
              useCanvasGraphStore.getState().unbindSlotSource(target.id, explicitSlot, oldNode.id)
            } else {
              const edge = useCanvasGraphStore.getState().edges.find((e) => e.from === oldNode.id && e.to === target.id)
              if (edge) useCanvasGraphStore.getState().deleteEdge(edge.id)
            }
            const stillConnected = useCanvasGraphStore.getState().edges.some((e) => e.from === oldNode.id && e.to === target.id)
            if (syncRef && !stillConnected && target.params) {
              const synced = syncPromptRefOnRewire(target.params.prompt || '', target.params.refs, oldNode, null)
              useCanvasGraphStore.getState().updateNodeParams(target.id, { prompt: synced.prompt, refs: synced.refs }, { skipUndo: true })
            }
          },
          { skipUndo: true },
        )
        ctx.affectedNodeIds.push(target.id)
        return { ok: true, toolResultText: `OK: disconnected ${handleOf(oldNode.id)} -> ${handleOf(target.id)}`, uiSummary: `断开 ${handleOf(oldNode.id)}` }
      }

      const bindingsToApply: Array<{ source: FlowCanvasNode; slot?: string; rawSlot?: string }> = []
      if (Array.isArray(args.bindings)) {
        for (const b of args.bindings) {
          const s = resolveNodeRef(b?.source, ctx, { allowCreateFromMaterial: true })
          const rawSlot = typeof b?.slot === 'string' && b.slot.trim() ? b.slot.trim() : undefined
          if (s) bindingsToApply.push({ source: s, slot: rawSlot ? normalizeSlotKey(rawSlot, target) : undefined, rawSlot })
        }
      } else if (Array.isArray(args.from_news)) {
        const rawSlot = typeof args.slot === 'string' && args.slot.trim() ? args.slot.trim() : undefined
        const sk = rawSlot ? normalizeSlotKey(rawSlot, target) : undefined
        for (const fn of args.from_news) {
          const s = resolveNodeRef(fn, ctx, { allowCreateFromMaterial: true })
          if (s) bindingsToApply.push({ source: s, slot: sk, rawSlot })
        }
      } else if (args.from_new || (action === 'add' && args.from_old)) {
        const rawSlot = typeof args.slot === 'string' && args.slot.trim() ? args.slot.trim() : undefined
        const s = resolveNodeRef(args.from_new || args.from_old, ctx, { allowCreateFromMaterial: true })
        const sk = rawSlot ? normalizeSlotKey(rawSlot, target) : undefined
        if (s) bindingsToApply.push({ source: s, slot: sk, rawSlot })
      }

      if (!bindingsToApply.length) {
        const validSlots = getFlowToolInputParams(target).map((p) => `${p.key}(${p.modality})`).join(',')
        return {
          ok: false,
          toolResultText: `ERROR: 缺少有效上游节点；${handleOf(target.id)} 可用槽位=[${validSlots}]`,
          uiSummary: '缺少有效上游',
        }
      }

      const validParams = getFlowToolInputParams(target)
      const failedMsgs: string[] = []
      for (const item of bindingsToApply) {
        if (item.rawSlot && !item.slot) {
          failedMsgs.push(
            `槽位 "${item.rawSlot}" 不适用于 ${handleOf(target.id)}；可用槽位=[${validParams.map((x) => `${x.key}:${x.modality}`).join(',')}]`,
          )
          continue
        }
        if (item.slot) {
          const p = validParams.find((x) => x.key === item.slot)
          if (!p || !nodeMatchesModality(item.source, p.modality)) {
            failedMsgs.push(
              `${handleOf(item.source.id)}(${item.source.kind}) 不兼容槽位 ${item.slot}；可用槽位=[${validParams.map((x) => `${x.key}:${x.modality}`).join(',')}]`,
            )
          }
        }
      }
      if (failedMsgs.length) {
        return { ok: false, toolResultText: `ERROR: ${failedMsgs.join('; ')}`, uiSummary: '槽位不兼容' }
      }

      const replacedOldNodes: FlowCanvasNode[] = []
      g.runTransaction(
        () => {
          if (action === 'replace') {
            const oldNode = args.from_old ? resolveNodeRef(args.from_old, ctx) : null
            const explicitSlotsToClear = Array.from(
              new Set(
                [
                  args.slot ? normalizeSlotKey(String(args.slot), target) : undefined,
                  ...bindingsToApply.map((b) => b.slot),
                ].filter((x): x is string => Boolean(x)),
              ),
            )
            if (oldNode) {
              replacedOldNodes.push(oldNode)
              const oldEdge = useCanvasGraphStore.getState().edges.find((e) => e.from === oldNode.id && e.to === target.id)
              if (oldEdge) useCanvasGraphStore.getState().deleteEdge(oldEdge.id)
            } else if (explicitSlotsToClear.length > 0) {
              for (const sk of explicitSlotsToClear) {
                const curState = useCanvasGraphStore.getState()
                const curUp = curState.edges
                  .filter((e) => e.to === target.id)
                  .map((e) => curState.nodes.find((n) => n.id === e.from))
                  .filter((n): n is FlowCanvasNode => Boolean(n))
                const curBinding = resolveFlowInputBindings(target, curUp).find((b) => b.param.key === sk)
                for (const prevN of curBinding?.nodes || []) {
                  replacedOldNodes.push(prevN)
                  useCanvasGraphStore.getState().unbindSlotSource(target.id, sk, prevN.id)
                }
              }
            } else {
              const curState = useCanvasGraphStore.getState()
              for (const e of curState.edges.filter((x) => x.to === target.id)) {
                const pn = curState.nodes.find((n) => n.id === e.from)
                if (pn) replacedOldNodes.push(pn)
              }
              useCanvasGraphStore.getState().clearIncomingEdges(target.id)
            }
          }

          for (const item of bindingsToApply) {
            useCanvasGraphStore.getState().connectEdge(item.source.id, target.id, item.slot)
          }

          if (syncRef && replacedOldNodes.length > 0) {
            const freshTarget = useCanvasGraphStore.getState().nodes.find((n) => n.id === target.id)
            if (freshTarget?.params) {
              let p = freshTarget.params.prompt || ''
              let refs = freshTarget.params.refs || []
              const primaryNew = bindingsToApply[0]?.source || null
              for (let i = 0; i < replacedOldNodes.length; i++) {
                const synced = syncPromptRefOnRewire(p, refs, replacedOldNodes[i], i === 0 ? primaryNew : null)
                p = synced.prompt
                refs = synced.refs
              }
              useCanvasGraphStore.getState().updateNodeParams(target.id, { prompt: p, refs }, { skipUndo: true })
            }
          }
        },
        { skipUndo: true },
      )

      g.setInputPanelOpen(target.id, true)
      f.setFocusNodeId(target.id)
      ctx.affectedNodeIds.push(target.id)
      ctx.cameraFocusIds.push(target.id, ...bindingsToApply.map((x) => x.source.id))
      return {
        ok: true,
        toolResultText: `OK: wired ${bindingsToApply.map((x) => `${handleOf(x.source.id)}${x.slot ? `->${x.slot}` : ''}`).join(',')} into ${handleOf(target.id)}`,
        uiSummary: `已接入 ${handleOf(target.id)}`,
      }
    }

    /* 4. 复制分支节点 */
    case 'canvas_duplicate_node': {
      const target = resolveNodeRef(args.target || '$FOCUS', ctx)
      if (!target) return { ok: false, toolResultText: 'ERROR: 未找到复制源节点', uiSummary: '未找到源节点' }
      if (typeof args.model === 'string' && args.model.trim() && target.type === 'tool') {
        const rm = resolveFlowModel(args.model.trim(), target.toolId, target.kind)
        if (!rm) {
          return {
            ok: false,
            toolResultText: `ERROR: 未知或不兼容模型 "${args.model.trim()}"；${target.toolId} 可用模型=[${listActiveModelsSummary(target.toolId, target.kind)}]`,
            uiSummary: '未知模型',
          }
        }
      }
      ensureUndoOnce(ctx)
      let newId: string | null = null
      g.runTransaction(
        () => {
          newId = useCanvasGraphStore.getState().duplicateNode(target.id, args.with_incoming_edges !== false)
          if (!newId) return
          if (typeof args.label === 'string' && args.label.trim()) {
            useCanvasGraphStore.getState().updateNode(newId, { title: args.label.trim() }, { skipUndo: true })
          }
          const patch: Record<string, any> = {}
          if (typeof args.prompt === 'string') {
            patch.prompt = preservePromptAnchors(target.params?.prompt || '', args.prompt)
          }
          if (typeof args.model === 'string' && args.model.trim()) {
            const rm = resolveFlowModel(args.model, target.toolId, target.kind)
            if (rm) Object.assign(patch, buildModelParamPatch(rm, { ...(target.params || {}), ...patch }))
          }
          if (typeof args.ratio === 'string') patch.ratio = args.ratio
          if (typeof args.resolution === 'string') patch.resolution = args.resolution
          if (args.duration_sec != null) patch.durationSec = clampVideoDurationSec(args.duration_sec)
          if (Object.keys(patch).length) {
            useCanvasGraphStore.getState().updateNodeParams(newId, patch, { skipUndo: true })
          }
        },
        { skipUndo: true },
      )
      if (!newId) return { ok: false, toolResultText: 'ERROR: 复制失败', uiSummary: '复制失败' }
      useCanvasFlowStore.getState().ensureStickyHandles(useCanvasGraphStore.getState().nodes.map((n) => n.id))
      ctx.createdNodeIds.push(newId)
      ctx.affectedNodeIds.push(newId)
      f.setFocusNodeId(newId)
      ctx.cameraFocusIds.push(newId)
      return { ok: true, toolResultText: `OK: duplicated ${handleOf(target.id)} -> ${handleOf(newId)}`, uiSummary: `创建副本 ${handleOf(newId)}` }
    }

    /* 5. 纯托盘单层分组管理（create / update / ungroup，平权支持节点与自由文本/分割线） */
    case 'canvas_group_manage': {
      const action = String(args.action || 'create')
      const surface = normalizeGroupSurface(args.surface)
      const rawLayout = typeof args.layout === 'string' ? args.layout.trim().toLowerCase() : ''
      const layoutOverride =
        rawLayout === 'horizontal' || rawLayout === 'vertical' || rawLayout === 'grid' || rawLayout === 'auto'
          ? (rawLayout as 'auto' | 'horizontal' | 'vertical' | 'grid')
          : undefined
      ensureUndoOnce(ctx)
      const resolveMemberIds = (rawList: unknown): string[] => {
        if (!Array.isArray(rawList)) return []
        const nodeIds = resolveNodeList(rawList, ctx).map((n) => n.id)
        const annIdSet = new Set(useCanvasGraphStore.getState().annotations.map((a) => a.id))
        const annIds = rawList
          .map((x) => String(x || '').trim())
          .filter((id) => annIdSet.has(id))
        return Array.from(new Set([...nodeIds, ...annIds]))
      }
      const autoRelayoutGroup = (targetGid: string, boardTitle?: string, explicitRename = false) => {
        const curSt = useCanvasGraphStore.getState()
        const curGrp = curSt.groups.find((gr) => gr.id === targetGid)
        if (!curGrp || curSt.collapsedGroups[targetGid]) return
        const nodeMembers = curGrp.nodeIds
          .map((id) => curSt.nodes.find((n) => n.id === id))
          .filter((n): n is FlowCanvasNode => Boolean(n))
        if (nodeMembers.length < 2) return
        const memberIdSet = new Set(getGroupMemberIds(curGrp))
        const grpAnns = curSt.annotations.filter((a) => memberIdSet.has(a.id))
        const allXs = [...nodeMembers.map((m) => m.x), ...grpAnns.map((a) => a.x)]
        const allYs = [...nodeMembers.map((m) => m.y), ...grpAnns.map((a) => a.y)]
        const existingOrigin = {
          x: Math.round(Math.min(...allXs)),
          y: Math.round(Math.min(...allYs)),
        }
        // 若原展板已采用左右竖分割线宽板结构且未显式切换排布，自动沿用 horizontal 保住左文右图布局
        const hasVertSplit = grpAnns.some((a) => a.kind === 'divider' && a.orientation === 'vertical')
        const effectiveLayout = layoutOverride || (hasVertSplit ? 'horizontal' : undefined)
        relayoutEditorialBoardBatch({
          nodeIds: curGrp.nodeIds,
          groupId: targetGid,
          origin: existingOrigin,
          boardTitle: boardTitle || curGrp.label,
          explicitRename,
          ensureBoardPrimitives: true,
          layoutOverride: effectiveLayout,
          skipUndo: true,
        })
      }

      if (action === 'create') {
        const memberIds = resolveMemberIds(args.node_ids)
        if (!memberIds.length) return { ok: false, toolResultText: 'ERROR: 未找到要编组的成员', uiSummary: '未找到成员' }
        const labelStr =
          typeof args.label === 'string' && args.label.trim()
            ? args.label.trim()
            : typeof args.group === 'string' && args.group.trim() && !/^g\d+$/i.test(args.group.trim())
              ? args.group.trim()
              : undefined
        const gid = g.createGroup(memberIds, labelStr, { skipUndo: true, surface })
        if (gid) {
          autoRelayoutGroup(gid, labelStr)
          if (args.auto_fit !== false) {
            useCanvasGraphStore.getState().requestCamera({
              kind: 'focus_group',
              groupId: gid,
              gentle: true,
              restrained: false,
            })
          }
        } else if (args.auto_fit !== false) {
          ctx.cameraFocusIds.push(...memberIds.filter((id) => g.nodes.some((n) => n.id === id)))
        }
        return { ok: true, toolResultText: `OK: created group ${gid || ''} (${memberIds.length} members, auto-laid out)`, uiSummary: `编组并排版 ${memberIds.length} 项` }
      }
      const grp = resolveGroupRef(args.group)
      if (!grp) return { ok: false, toolResultText: `ERROR: 未找到分组 ${String(args.group || '')}`, uiSummary: '未找到分组' }
      if (action === 'ungroup') {
        g.runTransaction(() => useCanvasGraphStore.getState().ungroup(grp.id), { skipUndo: true })
        return { ok: true, toolResultText: `OK: ungrouped ${grp.label}`, uiSummary: `解散分组「${grp.label}」` }
      }
      const hadMembershipOrLayoutChange =
        (Array.isArray(args.add_ids) && args.add_ids.length > 0) ||
        (Array.isArray(args.remove_ids) && args.remove_ids.length > 0) ||
        Boolean(layoutOverride) ||
        (typeof args.label === 'string' && args.label.trim().length > 0)
      g.runTransaction(
        () => {
          const st = useCanvasGraphStore.getState()
          if (typeof args.label === 'string' && args.label.trim()) st.renameGroup(grp.id, args.label.trim())
          if (surface) {
            st.updateGroupStyle(grp.id, { surface }, { skipUndo: true })
          }
          if (Array.isArray(args.add_ids) && args.add_ids.length) {
            for (const mid of resolveMemberIds(args.add_ids)) {
              useCanvasGraphStore.getState().moveNodeToGroup(mid, grp.id, { skipUndo: true })
            }
          }
          if (Array.isArray(args.remove_ids) && args.remove_ids.length) {
            for (const mid of resolveMemberIds(args.remove_ids)) {
              useCanvasGraphStore.getState().moveNodeToGroup(mid, null, { skipUndo: true })
            }
          }
          if (typeof args.collapsed === 'boolean') {
            const curCol = Boolean(useCanvasGraphStore.getState().collapsedGroups[grp.id])
            if (curCol !== args.collapsed) useCanvasGraphStore.getState().toggleGroupCollapse(grp.id)
          }
        },
        { skipUndo: true },
      )
      if (hadMembershipOrLayoutChange) {
        const freshGrp = useCanvasGraphStore.getState().groups.find((gr) => gr.id === grp.id)
        const didRename = typeof args.label === 'string' && args.label.trim().length > 0
        autoRelayoutGroup(grp.id, freshGrp?.label, didRename)
        if (args.auto_fit !== false) {
          useCanvasGraphStore.getState().requestCamera({
            kind: 'focus_group',
            groupId: grp.id,
            gentle: true,
            restrained: false,
          })
        }
      }
      return { ok: true, toolResultText: `OK: updated group ${grp.label}${hadMembershipOrLayoutChange ? ' (re-laid out)' : ''}`, uiSummary: `更新并排版分组「${grp.label}」` }
    }

    /* 6. 平台画廊零成本灵感检索（已清理僵尸 setActiveInspiration） */
    case 'canvas_inspiration_board': {
      const action = String(args.action || 'show')
      const keepNodes = resolveInspirationKeepNodes(args.keep_refs, ctx)
      const keepIds = keepNodes.map((n) => n.id)

      if (action === 'clear') {
        ensureUndoOnce(ctx)
        g.runTransaction(
          () => {
            if (keepIds.length) useCanvasGraphStore.getState().promoteNodes(keepIds, { skipUndo: true })
            useCanvasGraphStore.getState().clearInspirationNodes(keepIds)
          },
          { skipUndo: true },
        )
        applyOptionalSay(args.say)
        return {
          ok: true,
          toolResultText: `OK: cleared inspiration drafts (kept=${keepIds.length})`,
          uiSummary: keepIds.length ? `保留 ${keepIds.length} 项并清理其余灵感` : '已清理灵感参考',
        }
      }

      const rawCount = Number(args.count)
      const hasExplicitCount = args.count != null && Number.isFinite(rawCount) && rawCount > 0
      const baseCount = Math.max(2, Math.min(8, hasExplicitCount ? Math.round(rawCount) : 4))
      const rawAddCount = Number(args.add_count)
      const hasExplicitAddCount = args.add_count != null && Number.isFinite(rawAddCount) && rawAddCount > 0
      const cappedAddCount = hasExplicitAddCount ? Math.max(1, Math.min(8, Math.round(rawAddCount))) : 0
      const theme = typeof args.theme === 'string' ? args.theme : ''

      await ensureFullGalleryCatalog()
      if (ctx.signal?.aborted) {
        return { ok: false, toolResultText: 'ABORTED', uiSummary: '已取消' }
      }

      const shouldRefreshKeep = action === 'refresh' || (action === 'show' && keepIds.length > 0)
      ensureUndoOnce(ctx)

      let createdIds: string[] = []
      g.runTransaction(
        () => {
          // 必须在 clearInspirationNodes 之前快照现存灵感草稿与全画布已展示 URL，确保换一批绝不零换图！
          const preClearNodes = useCanvasGraphStore.getState().nodes
          const preClearDraftIds = getSortedInspirationDrafts().map((n) => n.id)
          if (ctx.inspirationOrderIds.length === 0 && preClearDraftIds.length > 0) {
            ctx.inspirationOrderIds = [...preClearDraftIds]
          }
          const excludeUrls = new Set<string>(ctx.seenInspirationUrls)
          for (const n of preClearNodes) {
            if (n.outputUrl) {
              excludeUrls.add(n.outputUrl)
              ctx.seenInspirationUrls.add(n.outputUrl)
            }
          }

          if (shouldRefreshKeep) {
            if (keepIds.length) useCanvasGraphStore.getState().promoteNodes(keepIds, { skipUndo: true })
            useCanvasGraphStore.getState().clearInspirationNodes(keepIds)
          }

          const needCount =
            action === 'add_more'
              ? hasExplicitAddCount
                ? cappedAddCount
                : hasExplicitCount
                  ? Math.max(1, Math.min(8, Math.round(rawCount)))
                  : 2
              : shouldRefreshKeep
                ? hasExplicitAddCount
                  ? cappedAddCount
                  : Math.max(1, baseCount - keepIds.length)
                : baseCount

          const hits = searchPlatformGallery({ query: theme, count: needCount, excludeUrls })
          const draftItems = hits.map((h, i) => galleryHitToDraftNode(h, i))
          const inspGroupLabel = resolveImplicitLiveBoardLabel(ctx, args.group_label)
          const inspColumn = normalizeBoardColumn(args.column)
          const { nodeIds } = useCanvasGraphStore.getState().createDraftBoardOnCanvas({
            groupLabel: inspGroupLabel || (theme ? `灵感 · ${theme}` : '画廊灵感'),
            hint: 'inspiration',
            draftItems,
            suppressCamera: Boolean(inspGroupLabel),
            skipUndo: true,
          })
          createdIds = nodeIds
          if (inspGroupLabel && nodeIds.length > 0) {
            for (const nid of nodeIds) {
              adoptEntityIntoBoardBatch(ctx, { kind: 'node', id: nid, role: 'visual', column: inspColumn }, inspGroupLabel)
            }
          }
        },
        { skipUndo: true },
      )

      if (createdIds.length > 0) {
        if (ctx.inspirationOrderIds.length === 0) {
          ctx.inspirationOrderIds = [...createdIds]
        } else if (action === 'add_more') {
          ctx.inspirationOrderIds.push(...createdIds)
        }
      }

      useCanvasFlowStore.getState().ensureStickyHandles(useCanvasGraphStore.getState().nodes.map((n) => n.id))
      ctx.createdNodeIds.push(...createdIds)
      applyOptionalSay(args.say)

      return {
        ok: true,
        toolResultText: `OK: gallery search ${shouldRefreshKeep ? 'refresh' : action} placed ${createdIds.length} draft(s) on canvas (keep=${keepIds.length})`,
        uiSummary: shouldRefreshKeep
          ? `保留 ${keepIds.length} 项并换新 ${createdIds.length} 项灵感`
          : `已铺开 ${createdIds.length} 项灵感草稿`,
      }
    }

    /* 7. 视口镜头、自动排版、并排审看与选中（修复 autoLayout nodeIds 死参） */
    case 'canvas_fit_viewport': {
      const mode = String(args.mode || 'fit_all')

      if (mode === 'select_clear') {
        g.setSelectedIds([])
        return { ok: true, toolResultText: 'OK: cleared selection', uiSummary: '取消选中' }
      }
      if (mode === 'select' || mode === 'select_add') {
        const rawIds = Array.isArray(args.target_ids)
          ? args.target_ids
          : Array.isArray(args.node_ids)
            ? args.node_ids
            : args.group
              ? [args.group]
              : []
        const list = resolveNodeList(rawIds, ctx)
        if (!list.length) {
          return { ok: false, toolResultText: 'ERROR: 未找到要选中的节点', uiSummary: '未找到节点' }
        }
        const ids = list.map((n) => n.id)
        const next = mode === 'select_add' ? Array.from(new Set([...g.selectedIds, ...ids])) : ids
        g.setSelectedIds(next)
        f.setFocusNodeId(ids[0])
        ctx.cameraFocusIds.push(...ids)
        return {
          ok: true,
          toolResultText: `OK: selected ${ids.map(handleOf).join(',')}`,
          uiSummary: `选中 ${ids.map(handleOf).join('、')}`,
        }
      }

      if (mode === 'auto_layout') {
        ensureUndoOnce(ctx)
        const subTargets = Array.isArray(args.target_ids) && args.target_ids.length
          ? resolveNodeList(args.target_ids, ctx).map((n) => n.id)
          : args.group
            ? resolveGroupRef(args.group)?.nodeIds
            : undefined
        const cnt = g.autoLayout({
          skipUndo: true,
          ...(subTargets && subTargets.length ? { nodeIds: subTargets } : {}),
        })
        return { ok: true, toolResultText: `OK: auto-layout ${cnt} nodes`, uiSummary: `整理 ${cnt} 个节点排版` }
      }

      if (mode === 'compare') {
        const rawCompare = Array.isArray(args.target_ids) && args.target_ids.length
          ? args.target_ids
          : args.group
            ? [args.group]
            : []
        const list = rawCompare.length ? resolveNodeList(rawCompare, ctx) : []
        const targets = list.length ? list : g.nodes.filter((n) => g.selectedIds.includes(n.id))
        const visual = targets.filter((n) => Boolean(n.outputUrl) && (n.kind === 'IMAGE' || n.kind === 'VIDEO'))
        if (visual.length < 2) {
          return { ok: false, toolResultText: 'ERROR: 并排对比需要至少 2 个已有画面的图片或视频节点', uiSummary: '需选至少2个画面' }
        }
        ui.openHeroCompare(visual.slice(0, 4).map((n) => n.id))
        return { ok: true, toolResultText: `OK: opened cinema compare (${visual.length})`, uiSummary: `并排审看 ${visual.length} 个画面` }
      }

      if (mode === 'fit_all') {
        ctx.requestFitAll = true
        return { ok: true, toolResultText: 'OK: fit all', uiSummary: '适配全览视图' }
      }
      if (mode === 'zoom_in' || mode === 'zoom_out' || mode === 'reset_zoom') {
        g.requestCamera({ kind: mode })
        return { ok: true, toolResultText: `OK: ${mode}`, uiSummary: mode === 'zoom_in' ? '放大画布' : mode === 'zoom_out' ? '缩小画布' : '重置缩放' }
      }
      if (args.group) {
        const grp = resolveGroupRef(args.group)
        if (grp) {
          g.requestCamera({ kind: 'focus_group', groupId: grp.id })
          if (grp.nodeIds[0]) f.setFocusNodeId(grp.nodeIds[0])
          return { ok: true, toolResultText: `OK: focused group ${grp.label}`, uiSummary: `聚焦分组「${grp.label}」` }
        }
      }
      const list = resolveNodeList(args.target_ids, ctx)
      if (list.length) {
        ctx.cameraFocusIds.push(...list.map((n) => n.id))
        ctx.forceCameraMove = true
        f.setFocusNodeId(list[0].id)
      } else {
        ctx.requestFitAll = true
      }
      return { ok: true, toolResultText: 'OK: focused viewport', uiSummary: '聚焦目标节点' }
    }

    /* 8. 只读节点、展板、素材与专业技法观察（支持 #N / gN / mN / s1~s4 及子章如 s3/acting） */
    case 'canvas_inspect_nodes': {
      const rawIds = Array.isArray(args.node_ids) ? args.node_ids.map(String) : []
      const skillRefRe = /^s[1-4](?:[/_][a-z_]+)?$/i
      const skillRefs = Array.from(
        new Set(
          rawIds
            .map((s) => s.trim())
            .filter((s) => skillRefRe.test(s))
            .map((s) => s.toLowerCase().replace('_', '/')),
        ),
      )
      const vaultOnlyRefs = rawIds.filter((s) => /^m\d+$/i.test(s.trim()))
      const canvasRefs = rawIds.filter((s) => !/^m\d+$/i.test(s.trim()) && !skillRefRe.test(s.trim()))
      const inspectGroups: Array<{ grp: FlowCanvasGroup; handle: string }> = []
      const seenGrpIds = new Set<string>()
      const addInspectGroup = (grp: FlowCanvasGroup) => {
        if (seenGrpIds.has(grp.id)) return
        seenGrpIds.add(grp.id)
        const idx = g.groups.findIndex((x) => x.id === grp.id)
        inspectGroups.push({ grp, handle: idx >= 0 ? `g${idx + 1}` : grp.id })
      }
      const isAllRequest =
        (canvasRefs.length === 0 && vaultOnlyRefs.length === 0 && skillRefs.length === 0) ||
        canvasRefs.some((s) => CLEAR_ALL_ALIAS_RE.test(s.trim()))

      let targets: FlowCanvasNode[] = []
      if (canvasRefs.length > 0) {
        targets = resolveNodeList(canvasRefs, ctx)
        if (isAllRequest) {
          for (const grp of g.groups.slice(0, 6)) addInspectGroup(grp)
        } else {
          for (const ref of canvasRefs) {
            const grp = resolveGroupRef(ref)
            if (grp) addInspectGroup(grp)
          }
        }
      } else if (vaultOnlyRefs.length === 0 && skillRefs.length === 0) {
        const priorityIds = Array.from(
          new Set([f.focusNodeId, ...g.selectedIds].filter((x): x is string => Boolean(x))),
        )
        const priorityNodes = priorityIds
          .map((id) => g.nodes.find((n) => n.id === id))
          .filter((n): n is FlowCanvasNode => Boolean(n))
        const rest = g.nodes.filter((n) => !priorityIds.includes(n.id))
        targets = [...priorityNodes, ...rest].slice(0, 16)
        for (const grp of g.groups.slice(0, 4)) addInspectGroup(grp)
      }

      const skillSections: string[] = []
      if (skillRefs.length > 0) {
        const loadedMap = new Map<string, string>()
        try {
          const resp = await api<{ skills?: Array<{ id: string; content: string }> }>(
            `/api/flow/skills/read?ids=${encodeURIComponent(skillRefs.join(','))}`,
          )
          for (const item of resp?.skills || []) {
            if (item?.id && item?.content) loadedMap.set(item.id.toLowerCase(), item.content)
          }
        } catch {
          // Fallback to bundled Skill defaults if local Java process hasn't restarted yet
        }
        for (const sid of skillRefs) {
          let body = loadedMap.get(sid) || ''
          if (!body) {
            const baseKey = sid.split('/')[0] as 's1' | 's2' | 's3' | 's4'
            const doc = SKILL_BLUEPRINTS[baseKey]
            if (doc) {
              body = sid.includes('/')
                ? doc.refs.find((r) => r.id.toLowerCase() === sid)?.content || ''
                : doc.fullContent
            }
          }
          if (body) {
            skillSections.push(`[专业技法 ${sid}]\n${body.trim()}`)
          }
        }
      }

      const canvasDetail =
        targets.length > 0 || vaultOnlyRefs.length > 0 || inspectGroups.length > 0
          ? formatNodeDetailsForReAct(targets, vaultOnlyRefs, inspectGroups)
          : ''
      const combinedDetail = [...skillSections, canvasDetail].filter(Boolean).join('\n\n')
      ctx.inspectPayload = combinedDetail
      const totalRead = targets.length + vaultOnlyRefs.length + inspectGroups.length + skillSections.length
      return {
        ok: true,
        needsReActInspect: true,
        toolResultText: combinedDetail || '未找到目标详情',
        uiSummary:
          skillSections.length > 0 && targets.length === 0 && vaultOnlyRefs.length === 0
            ? `翻阅技法 ${skillRefs.join('、')}`
            : `查看 ${totalRead} 项详情`,
      }
    }

    /* 9. 撤销 / 重做 */
    case 'canvas_undo_redo': {
      const action = String(args.action || 'undo')
      const steps = Math.max(1, Math.min(5, Number(args.steps) || 1))
      for (let i = 0; i < steps; i++) {
        if (action === 'redo') g.redo()
        else g.undo()
      }
      return { ok: true, toolResultText: `OK: ${action} x${steps}`, uiSummary: action === 'redo' ? `重做 ${steps} 步` : `撤销 ${steps} 步` }
    }

    /* 10. 预备运行（代码级安全闸门） */
    case 'canvas_prepare_run': {
      const targets = resolveNodeList(args.node_ids, ctx, (n) => n.type === 'tool')
      const runnable = targets.filter((n) => n.type === 'tool')
      if (!runnable.length) {
        return { ok: false, toolResultText: 'ERROR: 未找到可运行的工具节点', uiSummary: '无可运行节点' }
      }
      const ids = runnable.map((n) => n.id)
      f.setReadyRunIds(ids)
      f.setStatus('confirming')
      f.setPendingConfirm({
        kind: 'run',
        nodeIds: ids,
        message: `准备并行运行 ${ids.length} 个生成节点（${ids.map(handleOf).join('、')}）`,
        confirmLabel: `确认运行 (${ids.length})`,
        onConfirm: () => {
          void useCanvasGraphStore.getState().runNodesBatch(ids)
        },
      })
      ctx.cameraFocusIds.push(...ids)
      return {
        ok: true,
        toolResultText: `OK: waiting user confirmation to run ${ids.map(handleOf).join(',')}`,
        uiSummary: `待确认运行 ${ids.length} 个节点`,
      }
    }

    // 11. 删除节点（全清画布无论有无连线均走安全确认闸门）
    case 'canvas_delete_nodes': {
      const rawIds = Array.isArray(args.node_ids) ? args.node_ids : []
      const isClearAll = rawIds.some((x: unknown) => CLEAR_ALL_ALIAS_RE.test(String(x || '').trim()))
      const annTargets: FlowCanvasAnnotation[] = []
      const remainingNodeRaw: unknown[] = []
      if (!isClearAll) {
        for (const item of rawIds) {
          const hitAnn = resolveAnnotationRef(item)
          if (hitAnn) annTargets.push(hitAnn)
          else remainingNodeRaw.push(item)
        }
      }
      const targets = resolveNodeList(isClearAll ? rawIds : remainingNodeRaw, ctx)
      const ids = targets.map((n) => n.id)

      if (isClearAll) {
        if (!ids.length && g.annotations.length === 0) {
          return { ok: true, toolResultText: 'OK: canvas is already empty', uiSummary: '画布已为空' }
        }
        f.setDangerPreviewIds(ids)
        f.setStatus('confirming')
        const annSuffix = g.annotations.length > 0 ? `及 ${g.annotations.length} 处排版标注` : ''
        f.setPendingConfirm({
          kind: 'delete',
          nodeIds: ids,
          message: `确认清空整个画布（共 ${ids.length} 个节点${annSuffix}）？`,
          confirmLabel: '确认清空画布',
          onConfirm: () => {
            const st = useCanvasGraphStore.getState()
            st.runTransaction(() => {
              if (ids.length) st.deleteNodes(ids)
              if (st.annotations.length > 0) st.clearAnnotations({ skipUndo: true })
            })
          },
        })
        if (ids.length) ctx.cameraFocusIds.push(...ids)
        return {
          ok: true,
          toolResultText: `OK: waiting user confirmation to clear canvas (${ids.length} node(s), ${g.annotations.length} annotation(s))`,
          uiSummary: '待确认清空画布',
        }
      }

      if (!targets.length && !annTargets.length) {
        return { ok: false, toolResultText: 'ERROR: 未找到要删除的节点或自由文本', uiSummary: '未找到目标' }
      }

      // 自由文本（tN）无连线风险，可撤销直删并自动收紧所属展板纵深
      const deletedAnnCount = annTargets.length
      if (deletedAnnCount > 0) {
        ensureUndoOnce(ctx)
        const touchedGroupIds = new Set<string>()
        g.runTransaction(
          () => {
            const gTx = useCanvasGraphStore.getState()
            for (const ann of annTargets) {
              const owner = gTx.groups.find((gr) => getGroupMemberIds(gr).includes(ann.id))
              if (owner) touchedGroupIds.add(owner.id)
              gTx.deleteAnnotation(ann.id, { skipUndo: true })
            }
          },
          { skipUndo: true },
        )
        for (const gid of touchedGroupIds) {
          reconcileGroupVerticalAfterEdit(gid)
        }
        if (!targets.length) {
          return {
            ok: true,
            toolResultText: `OK: deleted ${deletedAnnCount} free-text annotation(s)`,
            uiSummary: `已删除 ${deletedAnnCount} 处自由文本`,
          }
        }
      }

      const deleteReason = typeof args.reason === 'string' ? args.reason.trim().slice(0, 48) : ''
      const findOwnerGroupIds = (nodeIdList: string[]): string[] => {
        const idSet = new Set(nodeIdList)
        const stNow = useCanvasGraphStore.getState()
        return stNow.groups
          .filter((gr) => getGroupMemberIds(gr).some((mid) => idSet.has(mid)))
          .map((gr) => gr.id)
      }

      if (!hasAnyConnectedEdges(ids, g.edges)) {
        ensureUndoOnce(ctx)
        const touchedGroupIds = findOwnerGroupIds(ids)
        g.runTransaction(
          () => {
            useCanvasGraphStore.getState().deleteNodes(ids, { skipUndo: true })
            for (const gid of touchedGroupIds) {
              compactGroupAfterNodeDeletion(gid)
            }
          },
          { skipUndo: true },
        )
        const summaryReason = deleteReason ? `（${deleteReason}）` : ''
        return {
          ok: true,
          toolResultText: `OK: deleted ${ids.length} unconnected node(s)${deletedAnnCount ? ` and ${deletedAnnCount} free-text annotation(s)` : ''}${touchedGroupIds.length ? ' (compacted group)' : ''}`,
          uiSummary: `已删除 ${ids.length + deletedAnnCount} 项${summaryReason}`,
        }
      }
      const handlesText = ids.map(handleOf).join('、')
      const reasonPrefix = deleteReason
        ? `「${deleteReason}」——`
        : ctx.createdNodeIds.length > 0
          ? '将用同轮新节点替代旧节点——'
          : '待删节点存在上下游连线，'
      f.setDangerPreviewIds(ids)
      f.setStatus('confirming')
      f.setPendingConfirm({
        kind: 'delete',
        nodeIds: ids,
        message: `${reasonPrefix}确认从画布删除 ${ids.length} 个节点（${handlesText}）？`,
        confirmLabel: `确认删除 (${ids.length})`,
        onConfirm: () => {
          const stNow = useCanvasGraphStore.getState()
          const touchedGroupIds = findOwnerGroupIds(ids)
          stNow.runTransaction(() => {
            useCanvasGraphStore.getState().deleteNodes(ids, { skipUndo: true })
            for (const gid of touchedGroupIds) {
              compactGroupAfterNodeDeletion(gid)
            }
          })
          if (touchedGroupIds.length === 1) {
            useCanvasGraphStore.getState().requestCamera({
              kind: 'focus_group',
              groupId: touchedGroupIds[0],
              gentle: true,
              restrained: false,
            })
          }
        },
      })
      ctx.cameraFocusIds.push(...ids)
      return {
        ok: true,
        toolResultText: `OK: waiting user confirmation to delete ${ids.length} node(s)`,
        uiSummary: deleteReason ? `待确认删除：${deleteReason}` : `待确认删除 ${ids.length} 个节点`,
      }
    }

    /* 12. 轻量口语出口（支持同轮并列写/建卡 + 末尾短问/提醒；仅句尾问号锁 clarifying） */
    case 'flow_clarify': {
      const question = String(args.question || '请补充说明你想调整的目标').trim()
      const clippedQ = question.length > 24 ? `${question.slice(0, 23)}…` : question
      const cands = resolveNodeList(args.candidate_node_ids, ctx)
      const badges: Record<string, number> = {}
      cands.slice(0, 5).forEach((n, idx) => {
        badges[n.id] = idx + 1
      })
      f.setCandidateBadges(badges)
      if (!f.pendingConfirm) {
        f.setWorkStage('')
        f.setAgentReply(clippedQ)
        if (/[？?]\s*$/.test(clippedQ)) {
          f.setStatus('clarifying')
        }
      }

      if (Array.isArray(args.visual_swatches) && args.visual_swatches.length > 0) {
        const swatchInput = args.visual_swatches.slice(0, 4)
        const swatchNodes: FlowCanvasNode[] = await Promise.all(
          swatchInput.map(async (sw: any, i: number) => {
            const label = String(sw?.label || `色卡 ${i + 1}`)
            const colorHex = typeof sw?.color_hex === 'string' ? sw.color_hex : '#27272a'
            const dataUrl = renderSwatchImageDataUrl(label, colorHex)
            let uploadedUrl = dataUrl
            let uploadedRef = ''
            if (dataUrl && !ctx.signal?.aborted) {
              try {
                const resp = await fetch(dataUrl, { signal: ctx.signal })
                const blob = await resp.blob()
                if (!ctx.signal?.aborted) {
                  const up = await v.uploadEphemeralBlob(blob, `swatch-${i + 1}-${Date.now()}.png`)
                  if (up) {
                    uploadedUrl = up.url
                    uploadedRef = up.fileRef
                  }
                }
              } catch {
                // 降级保留本地 dataUrl 供直观预览
              }
            }
            return {
              id: `swatch_${Date.now()}_${i}`,
              type: 'source' as const,
              materialNodeId: null,
              vaultNodeId: null,
              title: label,
              kind: 'IMAGE' as const,
              color: '#ffffff',
              inColor: '#ffffff',
              x: 0,
              y: 0,
              w: 280,
              status: 'done' as const,
              outputUrl: uploadedUrl,
              outputFileRef: uploadedRef,
              excerpt: `${label} (${colorHex})`,
              savedInLib: false,
              draft: true,
            }
          }),
        )
        if (ctx.signal?.aborted) {
          return { ok: false, toolResultText: 'ABORTED', uiSummary: '已取消' }
        }
        if (swatchNodes.length > 0) {
          ensureUndoOnce(ctx)
          const { nodeIds } = g.createDraftBoardOnCanvas({
            groupLabel: '色卡参考',
            hint: 'swatch',
            draftItems: swatchNodes,
            skipUndo: true,
          })
          useCanvasFlowStore.getState().ensureStickyHandles(useCanvasGraphStore.getState().nodes.map((n) => n.id))
          ctx.createdNodeIds.push(...nodeIds)
          const swatchBadges: Record<string, number> = { ...badges }
          nodeIds.forEach((id, i) => {
            swatchBadges[id] = i + 1
          })
          f.setCandidateBadges(swatchBadges)
        }
      }
      return { ok: true, toolResultText: `OK: clarifying "${clippedQ}"`, uiSummary: clippedQ }
    }

    /* 13. 工具箱按需 VLM 识图（严格校验后端 ok/error 状态，绝不包装假 OK 致幻觉） */
    case 'toolbox_analyze_image_style': {
      const target = resolveNodeRef(args.target || '$FOCUS', ctx, { allowCreateFromMaterial: false })
      if (!target) return { ok: false, toolResultText: 'ERROR: 未找到图片节点', uiSummary: '未找到图片' }
      let fileRef = target.outputFileRef || ''
      if (!fileRef && target.outputUrl && target.outputUrl.startsWith('/')) {
        const mat = await v.materializeLocalAssetUrl(target.outputUrl)
        if (ctx.signal?.aborted) {
          return { ok: false, toolResultText: 'ABORTED', uiSummary: '已取消' }
        }
        if (mat) {
          fileRef = mat.fileRef
          g.updateNode(target.id, { outputFileRef: mat.fileRef }, { skipUndo: true })
        }
      }
      if (!fileRef) return { ok: false, toolResultText: 'ERROR: 该节点尚无可供分析的图片文件', uiSummary: '无图片文件' }
      try {
        const res = await api<{ ok?: boolean; answer?: string; error?: string; message?: string }>(
          `/api/flow/projects/${ctx.projectId}/analyze-image`,
          {
            method: 'POST',
            signal: ctx.signal,
            body: JSON.stringify({ fileRef, question: String(args.question || '分析画面构图、色调与风格') }),
          },
        )
        if (ctx.signal?.aborted) {
          return { ok: false, toolResultText: 'ABORTED', uiSummary: '已取消' }
        }
        const ans = String(res?.answer || '').trim()
        const errDetail = String(res?.error || res?.message || '').trim()
        if (
          res?.ok === false ||
          !ans ||
          /^(?:未找到该图片文件|图片分析失败|无权访问|读取图片失败|暂未识别出)/.test(ans)
        ) {
          const reason = errDetail || ans || '图片文件缺失或识图服务异常'
          return {
            ok: false,
            toolResultText: `ERROR: 识图失败(${reason})。无法读取该图光影与画面特征，严禁脑补风格或擅自新建生图卡，请立即调用 flow_clarify 告知用户该参考图无法读取。`,
            uiSummary: '识图失败',
          }
        }
        return {
          ok: true,
          needsReActInspect: true,
          toolResultText: `OK [${handleOf(target.id)} 画面观测]: ${ans}`,
          uiSummary: `识图 ${handleOf(target.id)}`,
        }
      } catch (e: any) {
        if (ctx.signal?.aborted || e?.name === 'AbortError') {
          return { ok: false, toolResultText: 'ABORTED', uiSummary: '已取消' }
        }
        return {
          ok: false,
          toolResultText: `ERROR: 识图失败(${e?.message || '请求异常'})。无法读取该图光影与画面特征，严禁脑补风格或擅自新建生图卡，请立即调用 flow_clarify 告知用户该参考图无法读取。`,
          uiSummary: '识图失败',
        }
      }
    }

    /* 14. 全局语义检索定位（多词分词 + 过滤素材库容器 + 自动展开折叠展板 + 纯定位免二跳） */
    case 'canvas_search_nodes': {
      const query = String(args.query || '').trim().toLowerCase()
      const tokens = query.split(/\s+/).filter(Boolean)
      const mod = String(args.modality || 'ALL').toUpperCase()
      const firstOnly = Boolean(args.first_only)
      const pullFromVault = args.pull_from_vault !== false

      const matchNode = (n: FlowCanvasNode) => {
        if (n.draft && n.agentMeta?.hint === 'compare') return false
        if (mod !== 'ALL' && n.kind !== mod && !(mod === 'DOC' && n.kind === 'DOCUMENT')) return false
        if (!tokens.length) return true
        const haystack = [
          n.title,
          n.params?.prompt || '',
          n.content || '',
          n.excerpt || '',
          n.caption || '',
          n.inspirationStyleTag || '',
        ]
          .join(' ')
          .toLowerCase()
        return tokens.every((t) => haystack.includes(t))
      }

      let hits = g.nodes.filter(matchNode)
      let pulledFromVault = false
      if (!hits.length && pullFromVault && tokens.length > 0) {
        const vaultHits = v.materials.filter((m) => {
          const nt = String(m.nodeType || '').toUpperCase()
          if (nt === 'GROUP' || nt === 'FOLDER' || nt === 'SEQUENCE') return false
          if (mod !== 'ALL') {
            const mKind = m.nodeType === 'DOCUMENT' ? 'DOC' : m.mediaKind || ''
            if (mKind !== mod && !(mod === 'DOCUMENT' && mKind === 'DOC')) return false
          }
          const md = typeof m.content?.markdown === 'string' ? m.content.markdown : ''
          const desc = typeof m.description === 'string' ? m.description : ''
          const haystack = `${m.title || ''} ${md} ${desc}`.toLowerCase()
          return tokens.every((t) => haystack.includes(t))
        })
        if (vaultHits.length) {
          ensureUndoOnce(ctx)
          const toPull = firstOnly ? [vaultHits[0]] : vaultHits.slice(0, 4)
          const pulledIds: string[] = []
          g.runTransaction(
            () => {
              for (const m of toPull) {
                pulledIds.push(useCanvasGraphStore.getState().addSourceFromMaterial(m))
              }
            },
            { skipUndo: true },
          )
          useCanvasFlowStore.getState().ensureStickyHandles(useCanvasGraphStore.getState().nodes.map((n) => n.id))
          ctx.createdNodeIds.push(...pulledIds)
          hits = useCanvasGraphStore.getState().nodes.filter((n) => pulledIds.includes(n.id))
          pulledFromVault = hits.length > 0
        }
      }

      if (!hits.length) {
        return { ok: false, toolResultText: `ERROR: 未在画布或正式素材库找到匹配「${query}」的内容`, uiSummary: `未找到「${query}」` }
      }
      const chosen = firstOnly ? [hits[0]] : hits
      const ids = chosen.map((n) => n.id)

      // 命中节点位于已折叠展板内时自动展开，防止镜头缩放至折叠前幽灵坐标
      const latestG = useCanvasGraphStore.getState()
      const hitIdSet = new Set(ids)
      for (const grp of latestG.groups) {
        if (latestG.collapsedGroups[grp.id] && getGroupMemberIds(grp).some((mid) => hitIdSet.has(mid))) {
          useCanvasGraphStore.getState().toggleGroupCollapse(grp.id)
        }
      }

      g.setSelectedIds(ids)
      f.setFocusNodeId(ids[0])
      f.setSearchHighlightIds(ids)
      window.setTimeout(() => useCanvasFlowStore.getState().setSearchHighlightIds([]), 4500)
      ctx.cameraFocusIds.push(...ids)
      ctx.forceCameraMove = true
      const detailSnap = formatNodeDetailsForReAct(chosen.slice(0, 6))
      const pureLocate = isPureLocateIntent(ctx.userTranscript)
      return {
        ok: true,
        ...(pureLocate ? {} : { needsReActInspect: true }),
        toolResultText: `OK: ${pulledFromVault ? 'pulled from vault and located' : 'located'} ${ids.map(handleOf).join(',')}\n${detailSnap}`,
        uiSummary: `已定位 ${chosen[0].title}${chosen.length > 1 ? ` 等 ${chosen.length} 项` : ''}`,
      }
    }

    /* 15. 视频播控、时间轴语音打点、摄像头录制与剪辑台 */
    case 'canvas_media_control': {
      const action = String(args.action || 'play')
      if (action === 'exit_hero_preview') {
        ui.openHeroPreview(null)
        return { ok: true, toolResultText: 'OK: exited hero preview', uiSummary: '返回画布工作流' }
      }
      if (action === 'timeline_open') {
        ui.setTimelineOpen(true)
        return { ok: true, toolResultText: 'OK: opened timeline drawer', uiSummary: '展开暗房剪辑台' }
      }

      if (
        action === 'timeline_import' ||
        action === 'timeline_sync_durations' ||
        action === 'timeline_seek' ||
        action === 'timeline_export_mp4' ||
        action === 'timeline_export_jianying' ||
        action === 'timeline_export_srt'
      ) {
        const rawTimelineTargets: unknown[] =
          Array.isArray(args.targets) && args.targets.length
            ? args.targets
            : typeof args.target === 'string' && args.target.trim()
              ? [args.target.trim()]
              : []

        const isReadyTimelineMedia = (n: FlowCanvasNode) =>
          (n.kind === 'VIDEO' || n.kind === 'IMAGE' || n.kind === 'AUDIO') &&
          (Boolean(n.outputUrl?.trim()) ||
            Boolean(n.outputFileRef?.trim()) ||
            (n.type === 'source' && n.status === 'done'))

        if (rawTimelineTargets.length > 0) {
          const resolvedNodes = resolveNodeList(rawTimelineTargets, ctx)
          const mediaNodes = resolvedNodes.filter(
            (n) => n.kind === 'VIDEO' || n.kind === 'IMAGE' || n.kind === 'AUDIO',
          )
          if (action === 'timeline_import') {
            if (!mediaNodes.length) {
              return {
                ok: false,
                toolResultText: `ERROR: 未在 ${JSON.stringify(rawTimelineTargets)} 中找到可导入剪辑台的音视频或图片节点`,
                uiSummary: '无可导入媒体节点',
              }
            }
            const readyNodes = mediaNodes.filter(isReadyTimelineMedia)
            const skippedIdle = mediaNodes.filter((n) => !isReadyTimelineMedia(n))
            if (!readyNodes.length) {
              return {
                ok: false,
                toolResultText: 'ERROR: 所选节点尚未生成成品媒体，无法导入剪辑台',
                uiSummary: '所选节点尚未生成成品',
              }
            }
            const sendIds = readyNodes.map((n) => n.id)
            ui.sendNodesToTimeline(sendIds)
            ctx.affectedNodeIds.push(...sendIds)
            const skippedHandles = skippedIdle.map((n) => handleOf(n.id)).join(',')
            return {
              ok: true,
              toolResultText: skippedIdle.length
                ? `OK: sent ${sendIds.map(handleOf).join(',')} to timeline (skipped ${skippedIdle.length} ungenerated node(s): ${skippedHandles})`
                : `OK: sent ${sendIds.map(handleOf).join(',')} to timeline`,
              uiSummary: skippedIdle.length
                ? `已送入剪辑台 ${sendIds.length} 项（跳过 ${skippedIdle.length} 个未生成）`
                : `已送入剪辑台 ${sendIds.length} 项`,
            }
          }
          const readyMedia = mediaNodes.filter(isReadyTimelineMedia)
          if (readyMedia.length) {
            ui.sendNodesToTimeline(readyMedia.map((n) => n.id))
          }
        } else if (action === 'timeline_import') {
          const allMediaNodes = g.nodes.filter(
            (n) => n.kind === 'VIDEO' || n.kind === 'IMAGE' || n.kind === 'AUDIO',
          )
          const readyAll = allMediaNodes.filter(isReadyTimelineMedia)
          const skippedAll = allMediaNodes.filter((n) => !isReadyTimelineMedia(n))
          if (!readyAll.length) {
            return {
              ok: false,
              toolResultText: 'ERROR: 所选节点尚未生成成品媒体，无法导入剪辑台',
              uiSummary: '画布暂无成品媒体',
            }
          }
          ui.triggerTimelineAction('import_all', args.time_sec != null ? Number(args.time_sec) : undefined)
          const skippedHandles = skippedAll.map((n) => handleOf(n.id)).join(',')
          return {
            ok: true,
            toolResultText: skippedAll.length
              ? `OK: timeline_import ready=${readyAll.map((n) => handleOf(n.id)).join(',')} (skipped ${skippedAll.length} ungenerated node(s): ${skippedHandles})`
              : `OK: timeline_import`,
            uiSummary: skippedAll.length
              ? `汇入 ${readyAll.length} 项到剪辑台（跳过 ${skippedAll.length} 个未生成）`
              : '汇入画布镜头与音频到剪辑台',
          }
        }

        const map = {
          timeline_import: 'import_all',
          timeline_sync_durations: 'sync_durations',
          timeline_seek: 'seek',
          timeline_export_mp4: 'export_mp4',
          timeline_export_jianying: 'export_jianying',
          timeline_export_srt: 'export_srt',
        } as const
        const labelMap = {
          timeline_import: '汇入画布镜头与音频到剪辑台',
          timeline_sync_durations: '回写剪辑台时长到画布',
          timeline_seek: `跳转剪辑台播放头到 ${Number(args.time_sec ?? 0).toFixed(1)}s`,
          timeline_export_mp4: '导出剪辑台 MP4 成片',
          timeline_export_jianying: '导出剪映草稿包',
          timeline_export_srt: '导出 SRT 字幕',
        } as const
        ui.triggerTimelineAction(map[action], args.time_sec != null ? Number(args.time_sec) : undefined)
        return { ok: true, toolResultText: `OK: ${action}`, uiSummary: labelMap[action] }
      }

      const target = resolveNodeRef(args.target || '$FOCUS', ctx)
      if (action === 'open_webcam') {
        ui.openWebcamCapture(target?.id || null)
        return { ok: true, toolResultText: 'OK: opened webcam performance capture', uiSummary: '打开摄像头动作录制' }
      }
      if (!target) {
        return { ok: false, toolResultText: 'ERROR: 请先指定或选中一个媒体节点', uiSummary: '未找到媒体节点' }
      }
      if (action === 'hero_preview') {
        ui.openHeroPreview(target.id)
        return { ok: true, toolResultText: `OK: opened hero preview for ${handleOf(target.id)}`, uiSummary: `全屏预览 ${target.title}` }
      }
      const mEl = getNodeMediaEl(target.id)
      if (action === 'play') {
        if (mEl) void mEl.play().catch(() => {})
        return { ok: true, toolResultText: `OK: playing ${handleOf(target.id)}`, uiSummary: `播放 ${target.title}` }
      }
      if (action === 'pause') {
        if (mEl) mEl.pause()
        return { ok: true, toolResultText: `OK: paused ${handleOf(target.id)}`, uiSummary: `暂停 ${target.title}` }
      }
      if (action === 'clear_marks') {
        g.setNodeVideoMark(target.id, 'clear')
        return { ok: true, toolResultText: `OK: cleared marks on ${handleOf(target.id)}`, uiSummary: '清除时间轴标记' }
      }
      const sec = args.time_sec != null ? Number(args.time_sec) : Number((mEl?.currentTime ?? 0).toFixed(2))
      g.setNodeVideoMark(target.id, action === 'mark_out' ? 'out' : 'in', sec)
      return {
        ok: true,
        toolResultText: `OK: ${action} at ${sec.toFixed(1)}s on ${handleOf(target.id)}`,
        uiSummary: `${action === 'mark_out' ? '标记出点' : '标记入点'} ${sec.toFixed(1)}s`,
      }
    }

    /* 16. 独立平面排版原语（带 group_label 或归属唯一活体新展板时立即纵深流式落位；带跨组 anchor 时延迟至 finalize 后精确锚定） */
    case 'canvas_layout_element': {
      const action = String(args.action || 'add')
      const hasExplicitBoard = Boolean(
        resolveImplicitLiveBoardLabel(ctx, args.group_label, args.anchor, args.group),
      )
      if (action !== 'clear' && !hasExplicitBoard && Object.keys(ctx.parallelGroupBatches).length > 0) {
        ctx.deferredLayoutCalls.push(call)
        return {
          ok: true,
          toolResultText: 'OK: queued layout element after parallel board finalize',
          uiSummary: '等待展板落位后排版',
        }
      }
      return executeLayoutElementImmediate(call, ctx)
    }

    default:
      return { ok: false, toolResultText: `ERROR: 未支持的工具 ${call.name}`, uiSummary: `未知工具 ${call.name}` }
  }
}

export function finalizeFlowExec(ctx: FlowExecContext) {
  const g = useCanvasGraphStore.getState()
  let cameraHandledByBatch = false

  // 检测流中途是否发生用户 Undo/Redo（绝不覆写已撤销的批次或复活已删卡片）
  const userUndidMidTurn =
    ctx.abortedByUserUndo || (ctx.undoEpochAtPush != null && readUndoEpoch() !== ctx.undoEpochAtPush)

  // 1. 同轮并行单卡/自由文本/Markdown展板归组与纵深重排
  ctx.streamingEntries = {}
  ctx.markdownBoardStates = {}
  const parallelBatches = Object.values(ctx.parallelGroupBatches)
  if (parallelBatches.length > 0) {
    for (const batch of parallelBatches) {
      const st = useCanvasGraphStore.getState()
      const liveIds = batch.createdIds.filter((id) => st.nodes.some((n) => n.id === id))
      const liveAnnIds = batch.createdAnnIds.filter((id) => st.annotations.some((a) => a.id === id))
      if (!liveIds.length && !liveAnnIds.length) continue
      const lostCardsToUndo =
        userUndidMidTurn && (liveIds.length < batch.createdIds.length || liveAnnIds.length < batch.createdAnnIds.length)

      // 分支 0：模型已显式按 Luma 杂志流顺序落入了自由文本/粗白分割线/卡片 → 无损纵深贴合对齐，DOM 复核后平滑拉远收镜全览
      const explicitGid = batch.targetGroupId || batch.liveGroupId
      if (batch.hasExplicitLayoutElements && explicitGid) {
        const liveGrp = st.groups.find((gr) => gr.id === explicitGid)
        if (liveGrp) {
          const savedGid = explicitGid
          const savedUndoEpoch = readUndoEpoch()
          const savedTurnStartMs = ctx.turnStartPerfMs
          if (!lostCardsToUndo) {
            reconcileStreamingBoardVertical(batch, ctx.initialPlacedCoords)
            void useCanvasGraphStore.getState().persistGraph()
            if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
              const batchSnapshot: ParallelGroupBatchState = {
                ...batch,
                streamOrder: [...batch.streamOrder],
              }
              const coordsSnapshot = { ...ctx.initialPlacedCoords }
              window.requestAnimationFrame(() => {
                window.requestAnimationFrame(() => {
                  const curSt = useCanvasGraphStore.getState()
                  if (readUndoEpoch() !== savedUndoEpoch) return
                  if (!curSt.groups.some((gr) => gr.id === savedGid)) return
                  reconcileStreamingBoardVertical(batchSnapshot, coordsSnapshot)
                  void curSt.persistGraph()
                  scheduleBoardCompletePullback(savedGid, savedTurnStartMs, savedUndoEpoch, 260)
                })
              })
            } else {
              scheduleBoardCompletePullback(savedGid, savedTurnStartMs, savedUndoEpoch, 0)
            }
          }
          cameraHandledByBatch = true
          continue
        }
      }

      const wasManuallyDetached = (cid: string, expectedGroupId: string): boolean => {
        const node = st.nodes.find((n) => n.id === cid)
        const init = ctx.initialPlacedCoords[cid]
        if (node && init && Math.hypot(node.x - init.x, node.y - init.y) > 24) return true
        if (st.groups.some((gr) => gr.id !== expectedGroupId && getGroupMemberIds(gr).includes(cid))) {
          return true
        }
        return false
      }

      if (batch.targetGroupId) {
        const targetGrp = st.groups.find((gr) => gr.id === batch.targetGroupId)
        if (!targetGrp) {
          ctx.cameraFocusIds.push(...liveIds)
          continue
        }
        const missingFromTarget = liveIds.filter(
          (cid) => !targetGrp.nodeIds.includes(cid) && !wasManuallyDetached(cid, batch.targetGroupId!),
        )
        if (missingFromTarget.length > 0) {
          st.runTransaction(
            () => {
              for (const cid of missingFromTarget) {
                useCanvasGraphStore.getState().moveNodeToGroup(cid, batch.targetGroupId!, { skipUndo: true })
              }
            },
            { skipUndo: true },
          )
        }
        // 向既有展板追加节点时，保留原展板所有自由文本、分割线与已有卡片的既有版式（新卡已按 3 列网格紧接底边规整落位），绝不暴力重排打乱原版式
        if (getLastUserCameraInteractionAt() <= ctx.turnStartPerfMs) {
          if (liveIds.length > 0) {
            useCanvasGraphStore.getState().requestCamera({
              kind: 'focus',
              nodeIds: liveIds,
              gentle: true,
              restrained: false,
            })
          } else {
            useCanvasGraphStore.getState().requestCamera({
              kind: 'focus_group',
              groupId: batch.targetGroupId,
              fitMode: 'smart',
              gentle: true,
              restrained: false,
            })
          }
        }
        cameraHandledByBatch = true
      } else if (batch.liveGroupId) {
        const liveGrp = st.groups.find((gr) => gr.id === batch.liveGroupId)
        if (!liveGrp) {
          ctx.cameraFocusIds.push(...liveIds)
          continue
        }
        const missingFromLive = liveIds.filter(
          (id) => !liveGrp.nodeIds.includes(id) && !wasManuallyDetached(id, batch.liveGroupId!),
        )
        if (missingFromLive.length > 0) {
          st.runTransaction(
            () => {
              for (const cid of missingFromLive) {
                useCanvasGraphStore.getState().moveNodeToGroup(cid, batch.liveGroupId!, { skipUndo: true })
              }
            },
            { skipUndo: true },
          )
        }
        const finalLiveGrp = useCanvasGraphStore.getState().groups.find((gr) => gr.id === batch.liveGroupId)
        if (finalLiveGrp && finalLiveGrp.nodeIds.length >= 2 && !lostCardsToUndo) {
          relayoutEditorialBoardBatch({
            nodeIds: finalLiveGrp.nodeIds,
            groupId: finalLiveGrp.id,
            origin: batch.origin,
            boardTitle: finalLiveGrp.label || batch.groupLabel,
            boardDesc: batch.boardDesc,
            ensureBoardPrimitives: true,
            skipUndo: true,
            initialPlacedCoords: ctx.initialPlacedCoords,
          })
        }
        scheduleBoardCompletePullback(batch.liveGroupId, ctx.turnStartPerfMs, readUndoEpoch(), 220)
        cameraHandledByBatch = true
      } else if (liveIds.length >= 2 && batch.groupLabel) {
        const grpId = st.createGroup(liveIds, batch.groupLabel, {
          skipUndo: true,
          surface: batch.surface || 'elevated',
        })
        if (grpId) {
          if (!lostCardsToUndo) {
            relayoutEditorialBoardBatch({
              nodeIds: liveIds,
              groupId: grpId,
              origin: batch.origin,
              boardTitle: batch.groupLabel,
              boardDesc: batch.boardDesc,
              ensureBoardPrimitives: true,
              skipUndo: true,
              initialPlacedCoords: ctx.initialPlacedCoords,
            })
          }
          scheduleBoardCompletePullback(grpId, ctx.turnStartPerfMs, readUndoEpoch(), 220)
          cameraHandledByBatch = true
        }
      } else if (liveIds.length >= 2) {
        st.requestCamera({ kind: 'focus', nodeIds: liveIds, gentle: true, restrained: false })
        cameraHandledByBatch = true
      } else {
        ctx.cameraFocusIds.push(...liveIds)
      }
    }
    ctx.parallelGroupBatches = {}
  }

  // 2. 执行同轮延迟的 canvas_layout_element(add)：此时新建分组已落位重排，gN 与分组名 100% 可精确命中；若流中途用户已撤销则直接丢弃
  if (ctx.deferredLayoutCalls.length > 0) {
    const queued = ctx.deferredLayoutCalls.splice(0, ctx.deferredLayoutCalls.length)
    if (!userUndidMidTurn) {
      for (const layoutCall of queued) {
        executeLayoutElementImmediate(layoutCall, ctx)
      }
    }
  }

  if (ctx.requestFitAll) {
    g.requestCamera({ kind: 'fit_all' })
  } else if (!cameraHandledByBatch && ctx.contentEditedNodeIds.length > 0 && ctx.createdNodeIds.length === 0) {
    // 局部内容修改（改表格/改文档/改提示词）：主动把主改动单卡居中作为画面主体（restrained: false），
    // 配合卡片柔和暖光边、表格变动行高亮与自动下滑，让用户一眼看清改了哪
    const stNow = useCanvasGraphStore.getState()
    const liveEdited = Array.from(new Set(ctx.contentEditedNodeIds)).filter((id) =>
      stNow.nodes.some((n) => n.id === id),
    )
    if (liveEdited.length > 0) {
      const primaryId = liveEdited[0]
      g.requestCamera({
        kind: 'focus',
        nodeIds: [primaryId],
        gentle: true,
        restrained: false,
      })
    }
  } else if (!cameraHandledByBatch && ctx.editedAnnIds.length > 0 && ctx.createdNodeIds.length === 0 && ctx.cameraFocusIds.length === 0) {
    // 仅修改自由文本（tN）时，主动平滑跟镜把被改文字居中作为画面主体（restrained: false）
    const stNow = useCanvasGraphStore.getState()
    const ann = stNow.annotations.find((a) => a.id === ctx.editedAnnIds[0])
    if (ann) {
      const box = measureAnnotationWorldBox(ann, false)
      g.requestCamera({
        kind: 'focus_world_box',
        box: {
          minX: box.minX - 60,
          minY: box.minY - 80,
          maxX: box.maxX + 60,
          maxY: box.maxY + 120,
        },
        gentle: true,
        restrained: false,
      })
    }
  } else if (!cameraHandledByBatch && ctx.cameraFocusIds.length > 0) {
    // Req 4：新建节点或展板首次落地一律主动聚焦 (restrained: false)；屏内不动镜头仅保留给原位改词/连线等微调
    const shouldRestrain = ctx.createdNodeIds.length === 0 && !ctx.forceCameraMove
    g.requestCamera({
      kind: 'focus',
      nodeIds: Array.from(new Set(ctx.cameraFocusIds)),
      restrained: shouldRestrain,
    })
  }
}
