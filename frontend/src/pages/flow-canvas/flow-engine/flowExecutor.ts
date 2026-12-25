import { api } from '../../../api/client'
import { findToolById, isProcessTool, resolveProcessSubTool } from '../../workspace/atomicTools'
import {
  buildModelParamPatch,
  listActiveModelsSummary,
  resolveFlowModel,
} from '../../workspace/flow/flowModelResolver'
import { normalizeSlotKey, syncPromptRefOnRewire } from '../../workspace/flow/flowSlotUtils'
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
  FlowCanvasNode,
  GroupHeaderStyle,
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
import {
  computeGroupFrameRect,
  measureGroupWorldBox,
  measureNodeWorldBox,
  type WorldBox,
} from '../utils/worldGeometry'
import {
  SHELF_COL_GAP,
  SHELF_ROW_GAP,
  allocateParallelBatchPosition,
  collectCanvasObstacleBoxes,
  computeEditorialBoardLayout,
  estimatePendingCreateBox,
  nudgeAnnotationClearOfObstacles,
  recordParallelBatchNode,
  relayoutEditorialBoardBatch,
  type EditorialBoardLayoutResult,
  type EditorialPlacedNode,
  type ParallelGroupBatchState,
} from './editorialLayout'

export {
  computeEditorialBoardLayout,
  relayoutEditorialBoardBatch,
  type EditorialBoardLayoutResult,
  type EditorialPlacedNode,
  type ParallelGroupBatchState,
}

function normalizeGroupSurface(raw: unknown): GroupSurfaceTone | undefined {
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : ''
  if (s === 'elevated' || s === 'warm' || s === 'cool' || s === 'done' || s === 'outline') return s
  return undefined
}

function normalizeGroupHeaderStyle(raw: unknown): GroupHeaderStyle | undefined {
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : ''
  if (s === 'inline_divider' || s === 'bold_rule' || s === 'minimal') return s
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
  return 'display'
}

function clampVideoDurationSec(raw: unknown): number {
  const n = Number(raw)
  if (!Number.isFinite(n)) return 5
  return Math.max(4, Math.min(10, Math.round(n)))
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
  /** 同轮存在 parallelGroupBatches 时延迟至 finalizeFlowExec 建组重排后落位的 canvas_layout_element(add) 调用 */
  deferredLayoutCalls: FlowToolCall[]
  inspectPayload: string | null
  cameraFocusIds: string[]
  requestFitAll: boolean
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
    deferredLayoutCalls: [],
    inspectPayload: null,
    cameraFocusIds: [],
    requestFitAll: false,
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

function getSortedInspirationDrafts(): FlowCanvasNode[] {
  const g = useCanvasGraphStore.getState()
  const f = useCanvasFlowStore.getState()
  return g.nodes
    .filter((n) => Boolean(n.draft && (n.agentMeta?.hint?.startsWith('inspiration') || n.isInspiration)))
    .sort((a, b) => (f.stickyHandleByNodeId[a.id] ?? 999) - (f.stickyHandleByNodeId[b.id] ?? 999))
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
    const inspList = getSortedInspirationDrafts()
    if (inspList[idx]) return inspList[idx]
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
  const inspList = getSortedInspirationDrafts()
  const out: FlowCanvasNode[] = []
  const seen = new Set<string>()
  for (const item of rawRefs) {
    const s = String(item ?? '').trim()
    if (!s) continue
    const bareOrFig = s.match(/^(?:图|第)?(\d+)(?:张|个|号)?$/)
    if (bareOrFig) {
      const idx = Number(bareOrFig[1]) - 1
      const hitInsp = inspList[idx]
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

function formatNodeDetailsForReAct(nodes: FlowCanvasNode[], extraVaultRefs?: string[]): string {
  const g = useCanvasGraphStore.getState()
  const v = useCanvasVaultStore.getState()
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
  return lines.join('\n')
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
  const tone = normalizeAnnTone(args.tone)
  const anchorRaw = String(args.anchor || 'canvas_top').trim()
  const st = useCanvasGraphStore.getState()
  const size = normalizeAnnTextSize(args.size)
  const textStr = String(args.text || args.label || '章节标题').trim()
  const dividerLabel = typeof args.label === 'string' && args.label.trim() ? args.label.trim() : undefined

  const rawOrient = String(args.orientation || '').trim().toLowerCase()
  const explicitOrient: 'horizontal' | 'vertical' | null =
    rawOrient === 'vertical' ? 'vertical' : rawOrient === 'horizontal' ? 'horizontal' : null

  // 全部通过唯一几何真源 worldGeometry（已透传 annotations 且单次计入 caption，杜绝二次叠加）
  const resolveAnchorBox = (refStr: string): WorldBox | null => {
    const clean = refStr.trim()
    if (!clean) return null
    const grp = resolveGroupRef(clean)
    if (grp) {
      if (st.collapsedGroups[grp.id]) {
        const rect = computeGroupFrameRect(grp.nodeIds, st.nodes, st.expandedIds, st.annotations, grp.id, {
          headerStyle: grp.headerStyle,
          subtitle: grp.subtitle,
        })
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
        h = kind === 'text' ? estTextH : dividerLabel ? 32 : 24
        x = Math.round(box.minX)
        y = Math.round(box.minY - h - 28)
        escapeDir = 'up'
      } else if (dir === 'below') {
        w = kind === 'text' ? Math.min(spanW, Math.max(estTextW, Math.min(spanW, 560))) : spanW
        h = kind === 'text' ? estTextH : dividerLabel ? 32 : 24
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
    return {
      ok: true,
      toolResultText: `OK: added text annotation ${annId} (${textStr})`,
      uiSummary: `添加标题「${textStr.slice(0, 14)}」`,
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
    /* 1. 新建工具/文本/正式素材节点（16 正交核心：并行单卡自动归组 + 同名展板收敛 + 空壳守卫） */
    case 'canvas_create_tool_node': {
      const toolId = String(args.tool_id || (args.material_id ? 'source.material' : 'image.generate')).trim()
      if (toolId === 'edit.timeline') {
        ui.setTimelineOpen(true)
        applyOptionalSay(args.say)
        return { ok: true, toolResultText: 'OK: opened timeline drawer', uiSummary: '打开时间轴剪辑台' }
      }

      const rawGroupLabel =
        typeof args.group_label === 'string' && args.group_label.trim() ? args.group_label.trim() : undefined
      const groupSubtitle =
        typeof args.group_subtitle === 'string' && args.group_subtitle.trim()
          ? args.group_subtitle.trim()
          : typeof args.subtitle === 'string' && args.subtitle.trim()
            ? args.subtitle.trim()
            : undefined
      const groupSurface = normalizeGroupSurface(args.group_surface)
      const groupHeaderStyle = normalizeGroupHeaderStyle(args.group_header_style)
      const inFlightLiveGroupIds = new Set(
        Object.values(ctx.parallelGroupBatches)
          .map((b) => b.liveGroupId)
          .filter((id): id is string => Boolean(id)),
      )
      const resolvedTargetGrp = args.target_group ? resolveGroupRef(args.target_group) : null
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
              subtitle: groupSubtitle,
              surface: groupSurface,
              headerStyle: groupHeaderStyle,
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
          recordParallelBatchNode(batchSlot.batch, nodeId, ctx.initialPlacedCoords)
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

      // 1b. 一等公民 TEXT 可编辑文本节点（含空壳 text.note+say 3 行运行时守卫；bold_rule 首卡按 920~1080px 预期宽直落）
      if (toolId === 'text.note') {
        const textBody = String(args.content ?? args.prompt ?? '').trim()
        if (!textBody && typeof args.say === 'string' && args.say.trim()) {
          applyOptionalSay(args.say)
          return { ok: true, toolResultText: 'OK: spoken without empty text card', uiSummary: '' }
        }
        ensureUndoOnce(ctx)
        const isBoldFirstDoc = Boolean(
          groupLabel &&
            !targetGrp &&
            groupHeaderStyle === 'bold_rule' &&
            !ctx.parallelGroupBatches[`gl:${groupLabel}`],
        )
        const initialBoldDocW = isBoldFirstDoc
          ? textBody.includes('|') || textBody.length >= 200
            ? 1080
            : 920
          : undefined
        const batchSlot = allocateParallelBatchPosition(
          ctx.parallelGroupBatches,
          {
            groupLabel,
            subtitle: groupSubtitle,
            surface: groupSurface,
            headerStyle: groupHeaderStyle,
            targetGroupId: targetGrp?.id || null,
            cardKind: 'text',
          },
          estimatePendingCreateBox({ kind: 'text', content: textBody, preferredW: initialBoldDocW }),
        )
        let id = ''
        g.runTransaction(
          () => {
            id = useCanvasGraphStore.getState().addTextNode({
              title: typeof args.label === 'string' && args.label.trim() ? args.label.trim() : undefined,
              content: textBody,
              pos: batchSlot?.pos,
              draft: true,
            })
            if (id && initialBoldDocW) {
              useCanvasGraphStore.getState().updateNode(id, { w: initialBoldDocW }, { skipUndo: true })
            }
          },
          { skipUndo: true },
        )
        ctx.createdNodeIds.push(id)
        ctx.affectedNodeIds.push(id)
        useCanvasFlowStore.getState().ensureStickyHandles(useCanvasGraphStore.getState().nodes.map((n) => n.id))
        if (batchSlot) {
          recordParallelBatchNode(batchSlot.batch, id, ctx.initialPlacedCoords)
        } else {
          f.setFocusNodeId(id)
          ctx.cameraFocusIds.push(id)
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

      const count = Math.max(1, Math.min(12, Number(args.count) || 1))
      const singleLabel = typeof args.label === 'string' && args.label.trim() ? args.label.trim() : undefined
      const ratioStr = typeof args.ratio === 'string' && args.ratio.trim() ? args.ratio.trim() : undefined
      // 落卡克制原则：工具节点顶部已有原厂 Logo+标题+模型简称，绝不往底部落冗长 caption（caption 仅留给纯源素材 material_id）
      const explicitSub = typeof args.sub_tool === 'string' && args.sub_tool.trim() ? args.sub_tool.trim() : undefined
      const wantMask = args.open_spatial_mask === true
      const effectiveSub = explicitSub || (wantMask && isProcessTool(toolDef.id) ? 'edit' : undefined)

      const sources: FlowCanvasNode[] = []
      if (args.source) {
        const sNode = resolveNodeRef(args.source, ctx, { allowCreateFromMaterial: true })
        if (sNode) sources.push(sNode)
      }
      if (Array.isArray(args.sources)) {
        for (const sr of args.sources) {
          const sNode = resolveNodeRef(sr, ctx, { allowCreateFromMaterial: true })
          if (sNode && !sources.some((x) => x.id === sNode.id)) sources.push(sNode)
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
              subtitle: groupSubtitle,
              surface: groupSurface,
              headerStyle: groupHeaderStyle,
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
              resolution: typeof args.resolution === 'string' ? args.resolution : undefined,
              durationSec: args.duration_sec != null ? clampVideoDurationSec(args.duration_sec) : undefined,
              subTool: effectiveSub,
              openPanel: openPanelDefault,
            })
            createdIds.push(id)
            ctx.createdNodeIds.push(id)
            ctx.affectedNodeIds.push(id)

            const curToolNode = useCanvasGraphStore.getState().nodes.find((n) => n.id === id)
            const explicitSlot = hasExplicitSlot ? normalizeSlotKey(String(args.slot), curToolNode) : undefined
            if (sources.length > 0 && hasExplicitSlot && explicitSlot) {
              useCanvasGraphStore.getState().connectEdge(sources[0].id, id, explicitSlot)
            }
            for (let si = 1; si < sources.length; si++) {
              if (!hasExplicitSlot || explicitSlot) {
                useCanvasGraphStore.getState().connectEdge(sources[si].id, id, explicitSlot)
              }
            }

            if (Array.isArray(args.inputs)) {
              for (const b of args.inputs) {
                const src = resolveNodeRef(b?.source, ctx, { allowCreateFromMaterial: true })
                if (!src) continue
                const rawBSlot = typeof b?.slot === 'string' && b.slot.trim() ? b.slot.trim() : undefined
                const sk = rawBSlot ? normalizeSlotKey(rawBSlot, curToolNode) : undefined
                if (rawBSlot && !sk) continue
                useCanvasGraphStore.getState().connectEdge(src.id, id, sk)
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
          if (bSlot) recordParallelBatchNode(bSlot.batch, cid, ctx.initialPlacedCoords)
        })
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
      if (Array.isArray(args.targets) && args.targets.length) {
        targets = resolveNodeList(args.targets, ctx)
      } else {
        const rawTgt = args.target || '$FOCUS'
        const grp = resolveGroupRef(rawTgt)
        if (grp) {
          targets = grp.nodeIds
            .map((id) => g.nodes.find((n) => n.id === id))
            .filter((n): n is FlowCanvasNode => Boolean(n))
        } else {
          const t = resolveNodeRef(rawTgt, ctx)
          if (t) targets = [t]
        }
      }

      if (!targets.length) {
        return {
          ok: false,
          toolResultText: `ERROR: 未找到目标节点(${String(args.target || args.targets || '$FOCUS')})，请先确认短号`,
          uiSummary: '未找到目标节点',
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
      let anyDocTextChanged = false
      const requestedDocEdit =
        Array.isArray(args.content_edits) ||
        (typeof args.content_replace_from === 'string' && args.content_replace_from.length > 0)

      g.runTransaction(
        () => {
          if (keepOldCompare) {
            for (const t of targets) {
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

          for (const t of targets) {
            if (args.swap_material_id && t.type === 'source') {
              const mNum = Number(String(args.swap_material_id).replace(/^m/i, ''))
              const mat = v.materials.find((m) => m.id === mNum)
              if (mat) useCanvasGraphStore.getState().swapSourceMaterial(t.id, mat)
            }
            const metaPatch: Partial<FlowCanvasNode> = {}
            if (typeof args.label === 'string' && args.label.trim()) {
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
              const docRes = applyDocumentTextEdit(t, {
                content: args.content,
                content_append: args.content_append,
                content_replace_from: args.content_replace_from,
                content_replace_to: args.content_replace_to,
                content_edits: args.content_edits,
              })
              if (docRes.changed) anyDocTextChanged = true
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
              }
              if (rawModel) {
                const rm = resolveFlowModel(rawModel, t.toolId, t.kind)
                if (rm) {
                  Object.assign(patch, buildModelParamPatch(rm, { ...t.params, ...patch }))
                }
              }
              if (typeof args.ratio === 'string' && args.ratio.trim()) patch.ratio = args.ratio.trim()
              if (typeof args.resolution === 'string' && args.resolution.trim()) patch.resolution = args.resolution.trim()
              if (args.duration_sec != null) patch.durationSec = clampVideoDurationSec(args.duration_sec)
              if (Object.keys(patch).length) {
                useCanvasGraphStore.getState().updateNodeParams(t.id, patch, { skipUndo: true })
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

    /* 5. 分组管理（create / update / ungroup，透传可选展板简介 subtitle） */
    case 'canvas_group_manage': {
      const action = String(args.action || 'create')
      const surface = normalizeGroupSurface(args.surface)
      const headerStyle = normalizeGroupHeaderStyle(args.header_style)
      const hasSubtitleArg = typeof args.subtitle === 'string' || typeof args.group_subtitle === 'string'
      const rawSubtitle =
        typeof args.subtitle === 'string'
          ? args.subtitle
          : typeof args.group_subtitle === 'string'
            ? args.group_subtitle
            : undefined
      const trimmedSubtitle = rawSubtitle !== undefined ? rawSubtitle.trim() || undefined : undefined
      ensureUndoOnce(ctx)
      if (action === 'create') {
        const members = resolveNodeList(args.node_ids, ctx)
        if (!members.length) return { ok: false, toolResultText: 'ERROR: 未找到要编组的节点', uiSummary: '未找到节点' }
        const labelStr =
          typeof args.label === 'string' && args.label.trim()
            ? args.label.trim()
            : typeof args.group === 'string' && args.group.trim() && !/^g\d+$/i.test(args.group.trim())
              ? args.group.trim()
              : undefined
        const gid = g.createGroup(
          members.map((n) => n.id),
          labelStr,
          { skipUndo: true, surface, headerStyle, subtitle: trimmedSubtitle },
        )
        if (args.auto_fit !== false) ctx.cameraFocusIds.push(...members.map((n) => n.id))
        return { ok: true, toolResultText: `OK: created group ${gid || ''} (${members.length} nodes)`, uiSummary: `编组 ${members.length} 个节点` }
      }
      const grp = resolveGroupRef(args.group)
      if (!grp) return { ok: false, toolResultText: `ERROR: 未找到分组 ${String(args.group || '')}`, uiSummary: '未找到分组' }
      if (action === 'ungroup') {
        g.runTransaction(() => useCanvasGraphStore.getState().ungroup(grp.id), { skipUndo: true })
        return { ok: true, toolResultText: `OK: ungrouped ${grp.label}`, uiSummary: `解散分组「${grp.label}」` }
      }
      g.runTransaction(
        () => {
          const st = useCanvasGraphStore.getState()
          if (typeof args.label === 'string' && args.label.trim()) st.renameGroup(grp.id, args.label.trim())
          if (surface || headerStyle || hasSubtitleArg) {
            const stylePatch: { surface?: GroupSurfaceTone; headerStyle?: GroupHeaderStyle; subtitle?: string } = {}
            if (surface) stylePatch.surface = surface
            if (headerStyle) stylePatch.headerStyle = headerStyle
            if (hasSubtitleArg) stylePatch.subtitle = rawSubtitle!.trim()
            st.updateGroupStyle(grp.id, stylePatch, { skipUndo: true })
          }
          if (Array.isArray(args.add_ids) && args.add_ids.length) {
            const toAdd = resolveNodeList(args.add_ids, ctx)
            for (const n of toAdd) useCanvasGraphStore.getState().moveNodeToGroup(n.id, grp.id, { skipUndo: true })
          }
          if (Array.isArray(args.remove_ids) && args.remove_ids.length) {
            const toRem = resolveNodeList(args.remove_ids, ctx)
            for (const n of toRem) useCanvasGraphStore.getState().moveNodeToGroup(n.id, null, { skipUndo: true })
          }
          if (typeof args.collapsed === 'boolean') {
            const curCol = Boolean(useCanvasGraphStore.getState().collapsedGroups[grp.id])
            if (curCol !== args.collapsed) useCanvasGraphStore.getState().toggleGroupCollapse(grp.id)
          }
        },
        { skipUndo: true },
      )
      return { ok: true, toolResultText: `OK: updated group ${grp.label}`, uiSummary: `更新分组「${grp.label}」` }
    }

    /* 6. 平台画廊零成本灵感检索（已清理僵尸 setActiveInspiration） */
    case 'canvas_inspiration_board': {
      const action = String(args.action || 'show')
      const keepNodes = resolveInspirationKeepNodes(args.keep_refs, ctx)
      const keepIds = keepNodes.map((n) => n.id)
      ensureUndoOnce(ctx)

      if (action === 'clear') {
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

      const baseCount = Math.max(2, Math.min(8, Number(args.count) || 4))
      const addCount = Math.max(0, Math.min(4, Number(args.add_count) || 0))
      const theme = typeof args.theme === 'string' ? args.theme : ''

      await ensureFullGalleryCatalog()
      const shouldRefreshKeep = action === 'refresh' || (action === 'show' && keepIds.length > 0)

      let createdIds: string[] = []
      g.runTransaction(
        () => {
          if (shouldRefreshKeep) {
            if (keepIds.length) useCanvasGraphStore.getState().promoteNodes(keepIds, { skipUndo: true })
            useCanvasGraphStore.getState().clearInspirationNodes(keepIds)
          }
          const excludeUrls = new Set<string>(
            useCanvasGraphStore.getState().nodes.map((n) => n.outputUrl || ''),
          )
          const needCount =
            action === 'add_more'
              ? Math.max(1, addCount || Number(args.count) || 2)
              : shouldRefreshKeep
                ? Math.max(1, baseCount - keepIds.length + addCount)
                : baseCount

          const hits = searchPlatformGallery({ query: theme, count: needCount, excludeUrls })
          const draftItems = hits.map((h, i) => galleryHitToDraftNode(h, i))
          const { nodeIds } = useCanvasGraphStore.getState().createDraftBoardOnCanvas({
            groupLabel: theme ? `灵感 · ${theme}` : '画廊灵感',
            hint: 'inspiration',
            draftItems,
            skipUndo: true,
          })
          createdIds = nodeIds
        },
        { skipUndo: true },
      )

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

    /* 8. 只读节点详情观察 */
    case 'canvas_inspect_nodes': {
      const rawIds = Array.isArray(args.node_ids) ? args.node_ids.map(String) : []
      const vaultOnlyRefs = rawIds.filter((s) => /^m\d+$/i.test(s.trim()))
      const canvasRefs = rawIds.filter((s) => !/^m\d+$/i.test(s.trim()))
      let targets: FlowCanvasNode[] = []
      if (canvasRefs.length > 0) {
        targets = resolveNodeList(canvasRefs, ctx)
      } else if (vaultOnlyRefs.length === 0) {
        const priorityIds = Array.from(
          new Set([f.focusNodeId, ...g.selectedIds].filter((x): x is string => Boolean(x))),
        )
        const priorityNodes = priorityIds
          .map((id) => g.nodes.find((n) => n.id === id))
          .filter((n): n is FlowCanvasNode => Boolean(n))
        const rest = g.nodes.filter((n) => !priorityIds.includes(n.id))
        targets = [...priorityNodes, ...rest].slice(0, 16)
      }
      const detail = formatNodeDetailsForReAct(targets, vaultOnlyRefs)
      ctx.inspectPayload = detail
      const totalRead = targets.length + vaultOnlyRefs.length
      return {
        ok: true,
        needsReActInspect: true,
        toolResultText: detail || '画布为空',
        uiSummary: `查看 ${totalRead} 项详情`,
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
      const targets = resolveNodeList(rawIds, ctx)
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

      if (!targets.length) {
        return { ok: false, toolResultText: 'ERROR: 未找到要删除的节点', uiSummary: '未找到节点' }
      }
      if (!hasAnyConnectedEdges(ids, g.edges)) {
        ensureUndoOnce(ctx)
        g.runTransaction(() => useCanvasGraphStore.getState().deleteNodes(ids), { skipUndo: true })
        return {
          ok: true,
          toolResultText: `OK: deleted ${ids.length} unconnected node(s)`,
          uiSummary: `已删除 ${ids.length} 个节点`,
        }
      }
      f.setDangerPreviewIds(ids)
      f.setStatus('confirming')
      f.setPendingConfirm({
        kind: 'delete',
        nodeIds: ids,
        message: `待删节点存在上下游连线，确认从画布删除 ${ids.length} 个节点（${ids.map(handleOf).join('、')}）？`,
        confirmLabel: `确认删除 (${ids.length})`,
        onConfirm: () => {
          useCanvasGraphStore.getState().deleteNodes(ids)
        },
      })
      ctx.cameraFocusIds.push(...ids)
      return {
        ok: true,
        toolResultText: `OK: waiting user confirmation to delete ${ids.length} node(s)`,
        uiSummary: `待确认删除 ${ids.length} 个节点`,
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
            if (dataUrl) {
              try {
                const resp = await fetch(dataUrl)
                const blob = await resp.blob()
                const up = await v.uploadEphemeralBlob(blob, `swatch-${i + 1}-${Date.now()}.png`)
                if (up) {
                  uploadedUrl = up.url
                  uploadedRef = up.fileRef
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

    /* 14. 全局语义检索定位 */
    case 'canvas_search_nodes': {
      const query = String(args.query || '').trim().toLowerCase()
      const mod = String(args.modality || 'ALL').toUpperCase()
      const firstOnly = Boolean(args.first_only)
      const pullFromVault = args.pull_from_vault !== false

      const matchNode = (n: FlowCanvasNode) => {
        if (n.draft && n.agentMeta?.hint === 'compare') return false
        if (mod !== 'ALL' && n.kind !== mod && !(mod === 'DOC' && n.kind === 'DOCUMENT')) return false
        if (!query) return true
        return (
          n.title.toLowerCase().includes(query) ||
          (n.params?.prompt || '').toLowerCase().includes(query) ||
          (n.content || '').toLowerCase().includes(query) ||
          (n.excerpt || '').toLowerCase().includes(query) ||
          (n.caption || '').toLowerCase().includes(query) ||
          (n.inspirationStyleTag || '').toLowerCase().includes(query)
        )
      }

      let hits = g.nodes.filter(matchNode)
      let pulledFromVault = false
      if (!hits.length && pullFromVault && query) {
        const vaultHits = v.materials.filter((m) => {
          if (mod !== 'ALL') {
            const mKind = m.nodeType === 'DOCUMENT' ? 'DOC' : m.mediaKind || ''
            if (mKind !== mod && !(mod === 'DOCUMENT' && mKind === 'DOC')) return false
          }
          const md = typeof m.content?.markdown === 'string' ? m.content.markdown.toLowerCase() : ''
          return m.title.toLowerCase().includes(query) || md.includes(query)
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
      g.setSelectedIds(ids)
      f.setFocusNodeId(ids[0])
      f.setSearchHighlightIds(ids)
      window.setTimeout(() => useCanvasFlowStore.getState().setSearchHighlightIds([]), 4500)
      ctx.cameraFocusIds.push(...ids)
      const detailSnap = formatNodeDetailsForReAct(chosen.slice(0, 6))
      return {
        ok: true,
        needsReActInspect: true,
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
            const sendIds = mediaNodes.map((n) => n.id)
            ui.sendNodesToTimeline(sendIds)
            ctx.affectedNodeIds.push(...sendIds)
            return {
              ok: true,
              toolResultText: `OK: sent ${sendIds.map(handleOf).join(',')} to timeline`,
              uiSummary: `已送入剪辑台 ${sendIds.length} 项`,
            }
          }
          if (mediaNodes.length) {
            ui.sendNodesToTimeline(mediaNodes.map((n) => n.id))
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

    /* 16. 独立平面排版原语（同轮存在 parallelGroupBatches 时延迟至 finalizeFlowExec 建组重排后落位） */
    case 'canvas_layout_element': {
      const action = String(args.action || 'add')
      if (action !== 'clear' && Object.keys(ctx.parallelGroupBatches).length > 0) {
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

  // 1. 同轮并行单卡自动归组与语义分区重排（涵盖新建展板与向既有展板二次追加）
  const parallelBatches = Object.values(ctx.parallelGroupBatches)
  if (parallelBatches.length > 0) {
    for (const batch of parallelBatches) {
      const st = useCanvasGraphStore.getState()
      const liveIds = batch.createdIds.filter((id) => st.nodes.some((n) => n.id === id))
      if (!liveIds.length) continue
      const lostCardsToUndo = userUndidMidTurn && liveIds.length < batch.createdIds.length

      if (batch.targetGroupId) {
        const targetGrp = st.groups.find((gr) => gr.id === batch.targetGroupId)
        if (!targetGrp) {
          ctx.cameraFocusIds.push(...liveIds)
          continue
        }
        st.runTransaction(
          () => {
            for (const cid of liveIds) {
              useCanvasGraphStore.getState().moveNodeToGroup(cid, batch.targetGroupId!, { skipUndo: true })
            }
            if (batch.subtitle) {
              useCanvasGraphStore.getState().updateGroupStyle(
                batch.targetGroupId!,
                { subtitle: batch.subtitle },
                { skipUndo: true },
              )
            }
          },
          { skipUndo: true },
        )
        const updatedGrp = useCanvasGraphStore.getState().groups.find((gr) => gr.id === batch.targetGroupId)
        if (updatedGrp && updatedGrp.nodeIds.length >= 2 && !lostCardsToUndo) {
          const allMembers = updatedGrp.nodeIds
            .map((id) => useCanvasGraphStore.getState().nodes.find((n) => n.id === id))
            .filter((n): n is FlowCanvasNode => Boolean(n))
          const existingOrigin = {
            x: Math.round(Math.min(...allMembers.map((m) => m.x))),
            y: Math.round(Math.min(...allMembers.map((m) => m.y))),
          }
          relayoutEditorialBoardBatch({
            nodeIds: updatedGrp.nodeIds,
            groupId: updatedGrp.id,
            origin: existingOrigin,
            headerStyle: updatedGrp.headerStyle || 'inline_divider',
            subtitle: updatedGrp.subtitle,
            skipUndo: true,
            initialPlacedCoords: ctx.initialPlacedCoords,
          })
        }
        useCanvasGraphStore.getState().requestCamera({ kind: 'focus_group', groupId: batch.targetGroupId, gentle: true })
        cameraHandledByBatch = true
      } else if (batch.liveGroupId) {
        const liveGrp = st.groups.find((gr) => gr.id === batch.liveGroupId)
        if (!liveGrp) {
          // 活体展板在流中途已被用户 Ctrl+Z 撤销：严禁复活已删卡片或强建新展板
          ctx.cameraFocusIds.push(...liveIds)
          continue
        }
        const missingFromLive = liveIds.filter((id) => !liveGrp.nodeIds.includes(id))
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
            headerStyle: finalLiveGrp.headerStyle || batch.headerStyle || 'inline_divider',
            subtitle: finalLiveGrp.subtitle ?? batch.subtitle,
            skipUndo: true,
            initialPlacedCoords: ctx.initialPlacedCoords,
          })
        }
        useCanvasGraphStore.getState().requestCamera({ kind: 'focus_group', groupId: batch.liveGroupId, gentle: true })
        cameraHandledByBatch = true
      } else if (liveIds.length >= 2 && batch.groupLabel) {
        const finalHeaderStyle = batch.headerStyle || 'inline_divider'
        const grpId = st.createGroup(liveIds, batch.groupLabel, {
          skipUndo: true,
          surface: batch.surface || 'elevated',
          headerStyle: finalHeaderStyle,
          subtitle: batch.subtitle,
        })
        if (grpId) {
          if (!lostCardsToUndo) {
            relayoutEditorialBoardBatch({
              nodeIds: liveIds,
              groupId: grpId,
              origin: batch.origin,
              headerStyle: finalHeaderStyle,
              subtitle: batch.subtitle,
              skipUndo: true,
              initialPlacedCoords: ctx.initialPlacedCoords,
            })
          }
          useCanvasGraphStore.getState().requestCamera({ kind: 'focus_group', groupId: grpId, gentle: true })
          cameraHandledByBatch = true
        }
      } else if (liveIds.length >= 2) {
        st.requestCamera({ kind: 'focus', nodeIds: liveIds, gentle: true })
        cameraHandledByBatch = true
      } else {
        ctx.cameraFocusIds.push(...liveIds)
      }
    }
    ctx.parallelGroupBatches = {}
  }

  // 2. 执行同轮延迟的 canvas_layout_element(add)：此时新建展板已建组重排，gN 与展板名 100% 可精确命中
  if (ctx.deferredLayoutCalls.length > 0) {
    const queued = ctx.deferredLayoutCalls.splice(0, ctx.deferredLayoutCalls.length)
    for (const layoutCall of queued) {
      executeLayoutElementImmediate(layoutCall, ctx)
    }
  }

  if (ctx.requestFitAll) {
    g.requestCamera({ kind: 'fit_all' })
  } else if (!cameraHandledByBatch && ctx.cameraFocusIds.length > 0) {
    g.requestCamera({
      kind: 'focus',
      nodeIds: Array.from(new Set(ctx.cameraFocusIds)),
      restrained: !ctx.forceCameraMove,
    })
  }
}
