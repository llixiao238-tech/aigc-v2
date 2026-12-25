import { findFreeFlowBatchPositions, useCanvasGraphStore } from '../stores/canvasGraphStore'
import { useCanvasFlowStore } from '../stores/canvasFlowStore'
import type {
  FlowCanvasAnnotation,
  FlowCanvasGroup,
  FlowCanvasNode,
  GroupHeaderStyle,
  GroupSurfaceTone,
} from '../types'
import {
  computeGroupFrameRect,
  estimateNodeBox,
  estimateTextCardSize,
  measureAnnotationWorldBox,
  measureGroupWorldBox,
  measureNodeWorldBox,
  type WorldBox,
} from '../utils/worldGeometry'

/** 同轮并行多单卡原生 tool_call 自动展板归组态（Batch 2.5 活体展板先行 + 流式直落网格核心） */
export interface ParallelGroupBatchState {
  createdIds: string[]
  groupLabel: string
  subtitle?: string
  surface?: GroupSurfaceTone
  headerStyle?: GroupHeaderStyle
  targetGroupId?: string | null
  /** Card 0 落位瞬间即刻创建的活体暗房展板 ID（后续流式卡实时 moveNodeToGroup 编入） */
  liveGroupId?: string | null
  /** Band 1 文本/表格带底边世界坐标 Y（存在时后续视觉卡直接落入下方 3 列网格） */
  band1BottomY?: number
  /** Band 2 视觉网格已流式落位的卡数索引（0, 1, 2... 按 3 列直落对齐网格） */
  visualGridIndex: number
  /** Band 2 视觉网格第 0 行的基准 Y（band1BottomY + EDITORIAL_BAND_GAP），或纯视觉展板的 origin.y */
  visualOriginY?: number
  /** 流式视觉网格当前行 Y / 行最大高 / 列游标 X */
  visualRowY?: number
  visualRowMaxH?: number
  visualColX?: number
  origin: { x: number; y: number }
  cursorX: number
  cursorY: number
  rowMaxH: number
  rowCount: number
  hasFramedFirst: boolean
}

export interface EditorialPlacedNode {
  id: string
  x: number
  y: number
  w?: number
  h: number
  band: 'text' | 'visual'
  row: number
  col: number
}

export interface EditorialBoardLayoutResult {
  placedNodes: EditorialPlacedNode[]
  /** 仅标记两带共存时的纯衍生分割线槽位（不落静态持久化 Annotation，由 GroupFrameLayer.computeBoardAutoDivider 衍生渲染） */
  hasSectionDividerBand: boolean
  boardBounds: WorldBox
  origin: { x: number; y: number }
  visualCols: number
  textCount: number
  visualCount: number
}

export const SHELF_MAX_COLS = 3
export const SHELF_MAX_ROW_W = 1560
export const SHELF_COL_GAP = 48
export const SHELF_ROW_GAP = 88

export const EDITORIAL_COL_GAP = 36
export const EDITORIAL_ROW_GAP = 44
/** Band 1（文本/表格带）底边到 Band 2（视觉网格带）节点顶边 y 的 Luma 大气呼吸间距（120px 净走廊承接 2px 纯白线 + 26px 粗白分区大标题 + 28px 节点顶栏） */
export const EDITORIAL_BAND_GAP = 148
const EDITORIAL_NODE_HEAD_H = 28
const EDITORIAL_DIVIDER_CORRIDOR_H = EDITORIAL_BAND_GAP - EDITORIAL_NODE_HEAD_H
const EDITORIAL_SINGLE_TEXT_MAX_W = 1320
const EDITORIAL_BOARD_PAD_X = 28
const EDITORIAL_BOARD_PAD_TOP_EXTRA = 20
const EDITORIAL_BOARD_PAD_BOT = 28
const EDITORIAL_BOLD_RULE_PAD_X = 48
const EDITORIAL_BOLD_RULE_PAD_BOT = 48
const EDITORIAL_BOLD_RULE_PAD_TOP_BASE = 132
const EDITORIAL_BOLD_RULE_PAD_TOP_SUBTITLE = 176

export function worldBoxesOverlap(a: WorldBox, b: WorldBox, margin = 12): boolean {
  return !(
    a.maxX + margin <= b.minX ||
    b.maxX + margin <= a.minX ||
    a.maxY + margin <= b.minY ||
    b.maxY + margin <= a.minY
  )
}

/**
 * 收集全画布障碍物世界包围盒（唯一几何真源 worldGeometry）：
 * - 节点直接使用 measureNodeWorldBox（已单次含 caption，绝不二次叠加）；
 * - 展板统一透传 annotations + grp.id；
 * - 自动过滤折叠展板内隐藏的 ann.groupId 标注，彻底消灭折叠板隐形墙！
 */
export function collectCanvasObstacleBoxes(
  nodes: FlowCanvasNode[],
  groups: FlowCanvasGroup[],
  annotations: FlowCanvasAnnotation[],
  expandedIds: string[],
  collapsedGroups: Record<string, boolean>,
): WorldBox[] {
  const boxes: WorldBox[] = []
  const collapsedMemberIds = new Set<string>()
  for (const grp of groups) {
    if (collapsedGroups[grp.id]) {
      for (const nid of grp.nodeIds) collapsedMemberIds.add(nid)
    }
  }

  for (const n of nodes) {
    if (collapsedMemberIds.has(n.id)) continue
    boxes.push(measureNodeWorldBox(n, expandedIds.includes(n.id)))
  }

  for (const grp of groups) {
    if (collapsedGroups[grp.id]) {
      const rect = computeGroupFrameRect(grp.nodeIds, nodes, expandedIds, annotations, grp.id, {
        headerStyle: grp.headerStyle,
        subtitle: grp.subtitle,
      })
      if (rect) {
        boxes.push({ minX: rect.x, minY: rect.y, maxX: rect.x + 220, maxY: rect.y + 46 })
      }
    } else {
      const gb = measureGroupWorldBox(grp, nodes, expandedIds, annotations)
      if (gb) boxes.push(gb)
    }
  }

  for (const ann of annotations) {
    if (ann.groupId && collapsedGroups[ann.groupId]) continue
    boxes.push(measureAnnotationWorldBox(ann))
  }
  return boxes
}

export function nudgeAnnotationClearOfObstacles(
  rect: { x: number; y: number; w: number; h: number },
  obstacles: WorldBox[],
  escapeDir: 'up' | 'down' | 'left' | 'right',
  margin = 14,
): { x: number; y: number } {
  let curX = Math.round(rect.x)
  let curY = Math.round(rect.y)
  for (let step = 0; step < 18; step++) {
    const box: WorldBox = {
      minX: curX,
      minY: curY,
      maxX: curX + rect.w,
      maxY: curY + rect.h,
    }
    const hit = obstacles.find((obs) => worldBoxesOverlap(box, obs, margin))
    if (!hit) break
    if (escapeDir === 'up') {
      curY = Math.round(hit.minY - rect.h - margin - 4)
    } else if (escapeDir === 'down') {
      curY = Math.round(hit.maxY + margin + 4)
    } else if (escapeDir === 'left') {
      curX = Math.round(hit.minX - rect.w - margin - 4)
    } else {
      curX = Math.round(hit.maxX + margin + 4)
    }
  }
  return { x: curX, y: curY }
}

/** 构造创建期预估盒（全部复用唯一几何真源 worldGeometry，杜绝重复估算实现） */
export function estimatePendingCreateBox(opts: {
  kind: 'text' | 'tool' | 'material'
  content?: string
  preferredW?: number
  toolId?: string
  mediaKind?: 'IMAGE' | 'VIDEO' | 'AUDIO' | 'DOCUMENT'
  ratio?: string
  caption?: string
  openPanel?: boolean
}): { w: number; h: number } {
  if (opts.kind === 'text') {
    const sz = estimateTextCardSize(opts.content || '', opts.preferredW)
    return { w: sz.w, h: sz.h }
  }
  if (opts.kind === 'material') {
    const mockSource = {
      id: '__pending_src__',
      type: 'source' as const,
      title: '',
      kind: opts.mediaKind || ('IMAGE' as const),
      color: '#ffffff',
      inColor: '#ffffff',
      x: 0,
      y: 0,
      w: 380,
      status: 'done' as const,
      caption: opts.caption,
      savedInLib: true,
    }
    const est = estimateNodeBox(mockSource, false)
    return { w: est.w + est.extraLeft + est.extraRight, h: est.h + est.extraTop + est.extraBottom }
  }
  const mockTool = {
    id: '__pending_tool__',
    type: 'tool' as const,
    toolId: opts.toolId || 'image.generate',
    title: '',
    kind: opts.mediaKind || ('IMAGE' as const),
    color: '#ffffff',
    inColor: '#ffffff',
    x: 0,
    y: 0,
    w: 412,
    status: 'idle' as const,
    savedInLib: false,
    params: {
      prompt: '',
      ratio: opts.ratio || '16:9',
      resolution: '2K',
    },
  }
  const est = estimateNodeBox(mockTool, Boolean(opts.openPanel))
  return { w: est.w + est.extraLeft + est.extraRight, h: est.h + est.extraTop + est.extraBottom }
}

function findClearBoardOrigin(
  prefer: { x: number; y: number },
  obstacles: WorldBox[],
  env: WorldBox,
  margin = 44,
): { x: number; y: number } {
  let ox = Math.round(prefer.x)
  let oy = Math.round(prefer.y)
  const overlapsAny = (tx: number, ty: number): WorldBox | undefined => {
    const candidate: WorldBox = {
      minX: tx + env.minX,
      minY: ty + env.minY,
      maxX: tx + env.maxX,
      maxY: ty + env.maxY,
    }
    return obstacles.find((obs) => worldBoxesOverlap(candidate, obs, margin))
  }
  if (!obstacles.length || !overlapsAny(ox, oy)) return { x: ox, y: oy }

  const tryRight = (): { x: number; y: number } | null => {
    let cx = ox
    for (let step = 0; step < 16; step++) {
      const hit = overlapsAny(cx, oy)
      if (!hit) return { x: cx, y: oy }
      cx = Math.round(hit.maxX + margin + 8 - env.minX)
    }
    return null
  }
  const tryDown = (): { x: number; y: number } | null => {
    let cy = oy
    for (let step = 0; step < 16; step++) {
      const hit = overlapsAny(ox, cy)
      if (!hit) return { x: ox, y: cy }
      cy = Math.round(hit.maxY + margin + 8 - env.minY)
    }
    return null
  }
  const rPos = tryRight()
  const dPos = tryDown()
  if (rPos && dPos) {
    const dr = Math.hypot(rPos.x - ox, rPos.y - oy)
    const dd = Math.hypot(dPos.x - ox, dPos.y - oy)
    return dr <= dd * 1.15 ? rPos : dPos
  }
  return rPos || dPos || { x: ox, y: oy }
}

/**
 * 为同轮并行单卡原生 tool_call 分配无碰撞展板游标坐标（Batch 2.5 流式直落网格版）：
 * - 新建展板首卡即按整板预期外包避障锚定 origin，杜绝建板落位后大跳；
 * - 若首卡已建 Band 1 DOCUMENT，后续视觉卡直接按 148px 呼吸带 + 36px 列距 + 44px 行距直落下方 3 列网格（零右侧乱排）；
 * - 既有展板追加走下方视觉带货架探位，随后 finalizeFlowExec 规整对齐。
 */
export function allocateParallelBatchPosition(
  batches: Record<string, ParallelGroupBatchState>,
  opts: {
    groupLabel?: string
    subtitle?: string
    surface?: GroupSurfaceTone
    headerStyle?: GroupHeaderStyle
    targetGroupId?: string | null
    cardKind?: 'text' | 'visual'
    priorCreatedIds?: string[]
    initialPlacedCoords?: Record<string, { x: number; y: number }>
  },
  curBox: { w: number; h: number },
): { batch: ParallelGroupBatchState; pos: { x: number; y: number } } | null {
  const cleanLabel = (opts.groupLabel || '').trim()
  const cleanSubtitle = (opts.subtitle || '').trim() || undefined
  const targetGroupId = opts.targetGroupId || null
  const cardKind = opts.cardKind || 'visual'
  if (!cleanLabel && !targetGroupId) return null

  const batchKey = targetGroupId ? `tg:${targetGroupId}` : `gl:${cleanLabel}`
  const g = useCanvasGraphStore.getState()
  let batch = batches[batchKey]

  if (!batch) {
    // 双向对称兜底（#238）：首卡 DOCUMENT 漏写 group_label、卡 1 图卡才填 group_label 建新展板时，
    // 若本轮此前恰好刚创建 1 张未归组 DOCUMENT 且尚无其他并行展板，立刻反向吸纳进活体展板（绝不误吸既有旧卡或双板卡）
    const ungroupedTurnDocs =
      !targetGroupId && cardKind === 'visual' && Object.keys(batches).length === 0 && opts.priorCreatedIds?.length
        ? opts.priorCreatedIds
            .map((id) => g.nodes.find((n) => n.id === id))
            .filter(
              (n): n is FlowCanvasNode =>
                n != null &&
                n.kind === 'DOCUMENT' &&
                !g.groups.some((gr) => gr.nodeIds.includes(n.id)),
            )
        : []
    const absorbDoc = ungroupedTurnDocs.length === 1 ? ungroupedTurnDocs[0] : null

    if (absorbDoc) {
      if (opts.headerStyle === 'bold_rule' && (absorbDoc.w || 0) < 1080) {
        const body = absorbDoc.content ?? absorbDoc.excerpt ?? ''
        const targetW = body.includes('|') || body.length >= 200 ? 1080 : 920
        g.updateNode(absorbDoc.id, { w: targetW }, { skipUndo: true })
      }
      const freshState = useCanvasGraphStore.getState()
      const freshDoc = freshState.nodes.find((n) => n.id === absorbDoc.id) || absorbDoc
      const docWb = measureNodeWorldBox(freshDoc, false)
      const docBottomY = Math.round(docWb.maxY)
      const visualStartY = Math.round(docBottomY + EDITORIAL_BAND_GAP)
      const liveGid = freshState.createGroup([freshDoc.id], cleanLabel, {
        skipUndo: true,
        subtitle: cleanSubtitle,
        surface: opts.surface || 'elevated',
        headerStyle: opts.headerStyle || 'inline_divider',
      })
      if (opts.initialPlacedCoords) {
        opts.initialPlacedCoords[freshDoc.id] = { x: freshDoc.x, y: freshDoc.y }
      }
      batch = {
        createdIds: [freshDoc.id],
        groupLabel: cleanLabel,
        subtitle: cleanSubtitle,
        surface: opts.surface,
        headerStyle: opts.headerStyle,
        targetGroupId: null,
        liveGroupId: liveGid,
        band1BottomY: docBottomY,
        visualGridIndex: 0,
        visualOriginY: visualStartY,
        visualRowY: visualStartY,
        visualRowMaxH: 0,
        visualColX: Math.round(freshDoc.x),
        origin: { x: Math.round(freshDoc.x), y: Math.round(freshDoc.y) },
        cursorX: Math.round(freshDoc.x),
        cursorY: Math.round(freshDoc.y),
        rowMaxH: Math.round(docWb.maxY - docWb.minY),
        rowCount: 1,
        hasFramedFirst: false,
      }
      batches[batchKey] = batch
    } else {
    const targetGrp = targetGroupId ? g.groups.find((gr) => gr.id === targetGroupId) : null
    const grpMembers = targetGrp
      ? targetGrp.nodeIds
          .map((id) => g.nodes.find((n) => n.id === id))
          .filter((n): n is FlowCanvasNode => Boolean(n))
      : []
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1440
    const vh = typeof window !== 'undefined' ? window.innerHeight : 900
    let safeOrigin: { x: number; y: number }

    if (grpMembers.length) {
      // 追加进既有展板时优先探测下方视觉带位置（随后 finalizeFlowExec 再执行整板规整）
      const visualMembers = grpMembers.filter((m) => m.kind !== 'DOCUMENT')
      let prefer: { x: number; y: number }
      if (visualMembers.length) {
        const bottomVisual = Math.max(
          ...visualMembers.map((m) => measureNodeWorldBox(m, g.expandedIds.includes(m.id)).maxY),
        )
        const leftVisual = Math.min(...visualMembers.map((m) => m.x))
        prefer = { x: Math.round(leftVisual), y: Math.round(bottomVisual + EDITORIAL_NODE_HEAD_H + EDITORIAL_ROW_GAP) }
      } else {
        const rightEdge = Math.max(
          ...grpMembers.map((m) => measureNodeWorldBox(m, g.expandedIds.includes(m.id)).maxX),
        )
        prefer = { x: Math.round(rightEdge + 52), y: Math.round(Math.min(...grpMembers.map((m) => m.y))) }
      }
      const [origin] = findFreeFlowBatchPositions(g.nodes, 1, curBox, { cols: 1, prefer })
      safeOrigin = origin || prefer
    } else {
      const prefer = {
        x: Math.round((-g.cam.x + vw * 0.45) / Math.max(0.25, g.cam.scale)),
        y: Math.round((-g.cam.y + vh * 0.2) / Math.max(0.25, g.cam.scale)),
      }
      if (g.nodes.length > 0 || g.groups.length > 0 || g.annotations.length > 0) {
        const obstacles = collectCanvasObstacleBoxes(
          g.nodes,
          g.groups,
          g.annotations,
          g.expandedIds,
          g.collapsedGroups,
        )
        const isBold = opts.headerStyle === 'bold_rule'
        const padX = isBold ? EDITORIAL_BOLD_RULE_PAD_X : EDITORIAL_BOARD_PAD_X
        const padBot = isBold ? EDITORIAL_BOLD_RULE_PAD_BOT : EDITORIAL_BOARD_PAD_BOT
        const padTop = isBold
          ? cleanSubtitle
            ? EDITORIAL_BOLD_RULE_PAD_TOP_SUBTITLE
            : EDITORIAL_BOLD_RULE_PAD_TOP_BASE
          : EDITORIAL_BOARD_PAD_TOP_EXTRA + (opts.headerStyle === 'inline_divider' ? 38 : 20)
        const env: WorldBox = {
          minX: -padX,
          minY: -(cardKind === 'text' ? 0 : EDITORIAL_NODE_HEAD_H) - padTop,
          maxX: Math.max(curBox.w, isBold ? 1308 : 860) + padX,
          maxY: Math.max(curBox.h, 520) + padBot,
        }
        safeOrigin = findClearBoardOrigin(prefer, obstacles, env, 44)
      } else {
        safeOrigin = prefer
      }
    }

    batch = {
      createdIds: [],
      groupLabel: cleanLabel,
      subtitle: cleanSubtitle,
      surface: opts.surface,
      headerStyle: opts.headerStyle,
      targetGroupId,
      liveGroupId: null,
      band1BottomY: undefined,
      visualGridIndex: 0,
      visualOriginY: undefined,
      visualRowY: undefined,
      visualRowMaxH: 0,
      visualColX: Math.round(safeOrigin.x),
      origin: { x: Math.round(safeOrigin.x), y: Math.round(safeOrigin.y) },
      cursorX: Math.round(safeOrigin.x),
      cursorY: Math.round(safeOrigin.y),
      rowMaxH: 0,
      rowCount: 0,
      hasFramedFirst: false,
    }
    batches[batchKey] = batch
    }
  } else {
    const liveStylePatch: { surface?: GroupSurfaceTone; headerStyle?: GroupHeaderStyle; subtitle?: string } = {}
    if (cleanSubtitle && !batch.subtitle) {
      batch.subtitle = cleanSubtitle
      liveStylePatch.subtitle = cleanSubtitle
    }
    if (opts.surface && !batch.surface) {
      batch.surface = opts.surface
      liveStylePatch.surface = opts.surface
    }
    if (opts.headerStyle && !batch.headerStyle) {
      batch.headerStyle = opts.headerStyle
      liveStylePatch.headerStyle = opts.headerStyle
    }
    if (
      batch.liveGroupId &&
      Object.keys(liveStylePatch).length > 0 &&
      g.groups.some((gr) => gr.id === batch.liveGroupId)
    ) {
      g.updateGroupStyle(batch.liveGroupId, liveStylePatch, { skipUndo: true })
    }
  }

  // 分支 A：新建活体展板的流式视觉网格直落（按 3 列 + 36px 列距 + 44px 行距 + 148px Band 间距精准直落，零右偏重跳）
  if (!targetGroupId && cardKind === 'visual') {
    const col = batch.visualGridIndex % 3
    let x: number
    let y: number
    if (col === 0) {
      x = batch.origin.x
      if (batch.visualGridIndex === 0) {
        y =
          batch.visualOriginY ??
          (batch.band1BottomY != null
            ? Math.round(batch.band1BottomY + EDITORIAL_BAND_GAP)
            : batch.origin.y)
      } else {
        y = Math.round(
          (batch.visualRowY ?? batch.origin.y) +
            Math.max(batch.visualRowMaxH ?? 234, 180) +
            EDITORIAL_NODE_HEAD_H +
            EDITORIAL_ROW_GAP,
        )
      }
      batch.visualRowY = y
      batch.visualRowMaxH = curBox.h
      batch.visualColX = x + curBox.w + EDITORIAL_COL_GAP
    } else {
      x = batch.visualColX ?? batch.origin.x + col * (412 + EDITORIAL_COL_GAP)
      y = batch.visualRowY ?? batch.visualOriginY ?? batch.origin.y
      batch.visualRowMaxH = Math.max(batch.visualRowMaxH ?? 0, curBox.h)
      batch.visualColX = x + curBox.w + EDITORIAL_COL_GAP
    }
    batch.visualGridIndex += 1
    return { batch, pos: { x: Math.round(x), y: Math.round(y) } }
  }

  // 分支 B：新建活体展板的 Band 1 文本/表格带直落（首卡落在 origin，多张文档卡向右横向排列）
  if (!targetGroupId && cardKind === 'text') {
    if (batch.rowCount >= SHELF_MAX_COLS) {
      batch.cursorX = batch.origin.x
      batch.cursorY = Math.round(batch.cursorY + Math.max(batch.rowMaxH, 240) + EDITORIAL_ROW_GAP)
      batch.rowMaxH = 0
      batch.rowCount = 0
    }
    const placedPos = { x: Math.round(batch.cursorX), y: Math.round(batch.cursorY) }
    batch.cursorX = placedPos.x + curBox.w + EDITORIAL_COL_GAP
    batch.rowMaxH = Math.max(batch.rowMaxH, curBox.h)
    batch.rowCount += 1
    return { batch, pos: placedPos }
  }

  // 分支 C：向既有展板二次追加（targetGroupId）走货架避障探位
  if (
    batch.rowCount >= SHELF_MAX_COLS ||
    (batch.rowCount > 0 && batch.cursorX - batch.origin.x + curBox.w > SHELF_MAX_ROW_W)
  ) {
    batch.cursorX = batch.origin.x
    batch.cursorY = Math.round(batch.cursorY + Math.max(batch.rowMaxH, 284) + SHELF_ROW_GAP)
    batch.rowMaxH = 0
    batch.rowCount = 0
  }

  const idealPos = { x: Math.round(batch.cursorX), y: Math.round(batch.cursorY) }
  const [foundPos] = findFreeFlowBatchPositions(useCanvasGraphStore.getState().nodes, 1, curBox, {
    cols: 1,
    prefer: idealPos,
  })
  const placedPos = {
    x: Math.round((foundPos || idealPos).x),
    y: Math.round((foundPos || idealPos).y),
  }

  if (batch.rowCount === 0) {
    batch.cursorY = placedPos.y
    batch.rowMaxH = curBox.h
    batch.cursorX = placedPos.x + curBox.w + SHELF_COL_GAP
    batch.rowCount = 1
  } else if (placedPos.y > batch.cursorY + Math.max(batch.rowMaxH, curBox.h) * 0.65) {
    batch.cursorY = placedPos.y
    batch.rowMaxH = curBox.h
    batch.cursorX = placedPos.x + curBox.w + SHELF_COL_GAP
    batch.rowCount = 1
  } else {
    const deltaY = Math.max(0, placedPos.y - batch.cursorY)
    batch.cursorX = placedPos.x + curBox.w + SHELF_COL_GAP
    batch.rowMaxH = Math.max(batch.rowMaxH, curBox.h + deltaY)
    batch.rowCount += 1
  }

  return { batch, pos: placedPos }
}

/**
 * 登记单卡归入并行展板（Batch 2.5 活体展板先行 + 一次性全局舞台运镜）：
 * - Card 0 到达瞬间即刻创建活体暗房展板（liveGroupId）并一次性平滑退镜框住整块即将生长的全局舞台（focus_world_box）；
 * - 后续卡到达瞬间实时 moveNodeToGroup 编入活体展板，首张视觉卡落地即由 GroupFrameLayer 纯衍生渲染 2px 白线 + 26px 🎬 分镜画面；
 * - 流式生长期间零多余镜头抖动，同时精确记录初始坐标供流中途人工拖移与 Ctrl+Z 保护。
 */
export function recordParallelBatchNode(
  batch: ParallelGroupBatchState,
  nodeId: string,
  initialPlacedCoords: Record<string, { x: number; y: number }>,
) {
  batch.createdIds.push(nodeId)
  const st0 = useCanvasGraphStore.getState()
  const landed = st0.nodes.find((n) => n.id === nodeId)
  if (landed) {
    initialPlacedCoords[nodeId] = { x: landed.x, y: landed.y }
    if (landed.kind === 'DOCUMENT') {
      const wb = measureNodeWorldBox(landed, false)
      batch.band1BottomY = Math.max(batch.band1BottomY ?? -Infinity, Math.round(wb.maxY))
      batch.visualOriginY = Math.round(batch.band1BottomY + EDITORIAL_BAND_GAP)
      if (batch.visualGridIndex === 0) {
        batch.visualRowY = batch.visualOriginY
        batch.visualRowMaxH = 0
        batch.visualColX = batch.origin.x
      }
    }
  }

  if (batch.targetGroupId) {
    st0.runTransaction(
      () => {
        useCanvasGraphStore.getState().moveNodeToGroup(nodeId, batch.targetGroupId!, { skipUndo: true })
      },
      { skipUndo: true },
    )
  } else if (batch.groupLabel) {
    if (batch.liveGroupId === null || batch.liveGroupId === undefined) {
      // Card 0 落位即刻亮出活体展板（skipUndo:true 严守 1 步 Ctrl+Z 原子撤销整块展板+全卡）
      const gid = st0.createGroup([nodeId], batch.groupLabel, {
        skipUndo: true,
        subtitle: batch.subtitle,
        surface: batch.surface || 'elevated',
        headerStyle: batch.headerStyle || 'inline_divider',
      })
      batch.liveGroupId = gid
    } else if (st0.groups.some((gr) => gr.id === batch.liveGroupId)) {
      st0.runTransaction(
        () => {
          useCanvasGraphStore.getState().moveNodeToGroup(nodeId, batch.liveGroupId!, { skipUndo: true })
        },
        { skipUndo: true },
      )
    }
  }

  if (!batch.hasFramedFirst) {
    batch.hasFramedFirst = true
    useCanvasFlowStore.getState().setFocusNodeId(nodeId)
    if (batch.targetGroupId) {
      useCanvasGraphStore.getState().requestCamera({
        kind: 'focus_group',
        groupId: batch.targetGroupId,
        gentle: true,
      })
    } else {
      const isBold = batch.headerStyle === 'bold_rule'
      const padX = isBold ? EDITORIAL_BOLD_RULE_PAD_X : EDITORIAL_BOARD_PAD_X
      const padBot = isBold ? EDITORIAL_BOLD_RULE_PAD_BOT : EDITORIAL_BOARD_PAD_BOT
      const topPad = isBold
        ? batch.subtitle?.trim()
          ? EDITORIAL_BOLD_RULE_PAD_TOP_SUBTITLE
          : EDITORIAL_BOLD_RULE_PAD_TOP_BASE
        : EDITORIAL_BOARD_PAD_TOP_EXTRA + (batch.headerStyle === 'inline_divider' ? 38 : 20)
      const landedWb = landed ? measureNodeWorldBox(landed, false) : null
      const landedW = landedWb ? Math.round(landedWb.maxX - landedWb.minX) : 412
      const hasDocBand = landed?.kind === 'DOCUMENT' || batch.band1BottomY != null
      const stageContentW = Math.max(1308, landedW)
      const docH =
        hasDocBand
          ? Math.max(
              220,
              Math.round(
                (batch.band1BottomY ?? (landedWb ? landedWb.maxY : batch.origin.y + 260)) - batch.origin.y,
              ),
            )
          : 0
      // 预留整块即将生长的故事板全局舞台（含 Masthead + Band 1 + 148px 分区带 + 2 行视觉网格，约 1404 × 1120px）
      const stageContentH = hasDocBand
        ? Math.min(1260, Math.max(880, docH + EDITORIAL_BAND_GAP + 2 * (234 + EDITORIAL_NODE_HEAD_H) + EDITORIAL_ROW_GAP))
        : 2 * (260 + EDITORIAL_NODE_HEAD_H) + EDITORIAL_ROW_GAP + 40
      const stageBox: WorldBox = {
        minX: Math.round(batch.origin.x - padX),
        minY: Math.round(batch.origin.y - (hasDocBand ? 0 : EDITORIAL_NODE_HEAD_H) - topPad),
        maxX: Math.round(batch.origin.x + stageContentW + padX),
        maxY: Math.round(batch.origin.y + stageContentH + padBot),
      }
      useCanvasGraphStore.getState().requestCamera({
        kind: 'focus_world_box',
        box: stageBox,
        gentle: true,
      })
    }
  }
}

interface MeasuredVisualSlot {
  /** 总视觉宽度（含展开左侧处理轨 extraLeft 与右侧抽屉 extraRight） */
  totalW: number
  /** 节点原点左外探宽度（如 image.process 展开时的 66px 左工具轨），排位时 x = colX + extraLeft 防止倒插左卡 */
  extraLeft: number
  /** 节点原点上方外探高度（外部顶栏 28px 或 21:9 居中侧栏上溢） */
  topHead: number
  /** 节点原点下方高度（主体 + caption + 下溢，单次由 worldGeometry 计算，绝不双加） */
  bodyH: number
}

function measureEditorialVisualSlot(node: FlowCanvasNode, expanded: boolean): MeasuredVisualSlot {
  const wb = measureNodeWorldBox(node, expanded)
  const extraLeft = Math.max(0, Math.round(node.x - wb.minX))
  const totalW = Math.max(160, Math.round(wb.maxX - wb.minX))
  const topHead = Math.max(EDITORIAL_NODE_HEAD_H, Math.round(node.y - wb.minY))
  const bodyH = Math.max(120, Math.round(wb.maxY - node.y))
  return { totalW, extraLeft, topHead, bodyH }
}

/**
 * Luma 风格暗房展板语义分区纯几何排版引擎（单一几何真源版）：
 * - 文本/表格带（DOCUMENT）排在上方：统一调用 worldGeometry.estimateTextCardSize(text, targetW)（与 MAX_AUTO_TEXT_CARD_H=680 及 CSS 滚动边界 100% 同源，消灭巨表压穿分割线！）；
 * - 视觉/媒体网格带（IMAGE/VIDEO/AUDIO/source）严格按列左齐、按行顶齐（2→2列 / 3→3列 / 4→2×2 / 5+→3列）；
 * - 显式计入 image.process 展开时的 extraLeft=66px（x = colX + extraLeft，彻底消灭左工具轨倒插左卡重叠！）；
 * - 两带共存时预留纯净 76px 水平分割线槽位，由 GroupFrameLayer.computeBoardAutoDivider 纯衍生渲染，绝不写静态持久化 Annotation！
 */
export function computeEditorialBoardLayout(
  members: FlowCanvasNode[],
  origin: { x: number; y: number },
  obstacles: WorldBox[],
  opts?: {
    expandedIds?: string[]
    headerStyle?: GroupHeaderStyle
    subtitle?: string
  },
): EditorialBoardLayoutResult {
  const expandedSet = new Set(opts?.expandedIds || [])
  const textNodes = members.filter((n) => n.kind === 'DOCUMENT')
  const visualNodes = members.filter((n) => n.kind !== 'DOCUMENT')

  const colGap = EDITORIAL_COL_GAP
  const rowGap = EDITORIAL_ROW_GAP

  // 1. 预计算视觉网格带列数、列宽（含 extraLeft + extraRight）与总宽
  const vCount = visualNodes.length
  const visualCols = vCount <= 1 ? Math.max(1, vCount) : vCount === 2 ? 2 : vCount === 4 ? 2 : 3
  const visualSlots = visualNodes.map((n) => measureEditorialVisualSlot(n, expandedSet.has(n.id)))
  const vColWidths: number[] = Array.from({ length: visualCols }, () => 0)
  visualSlots.forEach((slot, idx) => {
    const c = idx % visualCols
    vColWidths[c] = Math.max(vColWidths[c], slot.totalW)
  })
  const vColX: number[] = []
  let accX = 0
  for (let c = 0; c < visualCols; c++) {
    vColX.push(accX)
    accX += vColWidths[c] + colGap
  }
  const visualGridW = vCount > 0 ? Math.max(0, accX - colGap) : 0

  // 2. 排布上方文本/表格带（局部坐标 y 从 0 起算，直接消费唯一真源 estimateTextCardSize）
  const localPlacements: EditorialPlacedNode[] = []
  let textBandW = 0
  let textBandBottom = 0

  const measureTextH = (tn: FlowCanvasNode, width: number): number => {
    const bodyText = tn.content ?? tn.excerpt ?? ''
    const sized = estimateTextCardSize(bodyText, width)
    // 与 worldGeometry.measureNodeWorldBox 同源校验：若含 caption 仅加单次 26px
    const probe: FlowCanvasNode = { ...tn, x: 0, y: 0, w: width, h: undefined }
    const wb = measureNodeWorldBox(probe, false)
    return Math.max(sized.h + (tn.caption?.trim() ? 26 : 0), Math.round(wb.maxY - wb.minY))
  }

  if (textNodes.length === 1) {
    const tn = textNodes[0]
    const bodyText = tn.content ?? tn.excerpt ?? ''
    const nat = estimateTextCardSize(bodyText)
    const targetW =
      visualNodes.length >= 2
        ? Math.max(nat.w, Math.min(EDITORIAL_SINGLE_TEXT_MAX_W, visualGridW))
        : nat.w
    const estH = measureTextH(tn, targetW)
    localPlacements.push({
      id: tn.id,
      x: 0,
      y: 0,
      w: targetW,
      h: estH,
      band: 'text',
      row: 0,
      col: 0,
    })
    textBandW = targetW
    textBandBottom = estH
  } else if (textNodes.length >= 2) {
    const textCols = Math.min(3, textNodes.length)
    let curY = 0
    for (let rStart = 0, r = 0; rStart < textNodes.length; rStart += textCols, r++) {
      const rowSlice = textNodes.slice(rStart, rStart + textCols)
      const measured = rowSlice.map((tn) => {
        const bodyText = tn.content ?? tn.excerpt ?? ''
        const nat = estimateTextCardSize(bodyText)
        const h = measureTextH(tn, nat.w)
        return { tn, w: nat.w, h }
      })
      const rowMaxH = Math.max(...measured.map((m) => m.h))
      let curX = 0
      measured.forEach((m, c) => {
        localPlacements.push({
          id: m.tn.id,
          x: curX,
          y: curY,
          w: m.w,
          h: rowMaxH,
          band: 'text',
          row: r,
          col: c,
        })
        curX += m.w + colGap
      })
      textBandW = Math.max(textBandW, Math.max(0, curX - colGap))
      curY += rowMaxH + rowGap
      textBandBottom = Math.max(textBandBottom, curY - rowGap)
    }
  }

  // 3. 若文本带与视觉带并存，预留标准 112px 呼吸间距（84px 纯白细横线+17px 分区小标题走廊 + 28px 节点顶栏），由 GroupFrameLayer 纯衍生渲染
  const hasSectionDividerBand = textNodes.length > 0 && visualNodes.length > 0
  let visualStartY = 0
  if (hasSectionDividerBand) {
    const row0TopHead = Math.max(
      EDITORIAL_NODE_HEAD_H,
      ...visualSlots.slice(0, visualCols).map((s) => s.topHead),
    )
    visualStartY = Math.round(textBandBottom + EDITORIAL_DIVIDER_CORRIDOR_H + row0TopHead)
  }

  // 4. 排布下方视觉网格带（每列按 x = vColX[c] + slot.extraLeft 防止左工具轨倒插左邻）
  let visualBandBottom = visualStartY
  if (visualNodes.length > 0) {
    let curY = visualStartY
    const totalRows = Math.ceil(visualNodes.length / visualCols)
    for (let r = 0; r < totalRows; r++) {
      const startIdx = r * visualCols
      const endIdx = Math.min(visualNodes.length, startIdx + visualCols)
      let rowMaxH = 0
      for (let i = startIdx; i < endIdx; i++) {
        rowMaxH = Math.max(rowMaxH, visualSlots[i].bodyH)
      }
      for (let i = startIdx; i < endIdx; i++) {
        const c = i - startIdx
        const vn = visualNodes[i]
        const slot = visualSlots[i]
        localPlacements.push({
          id: vn.id,
          x: vColX[c] + slot.extraLeft,
          y: curY,
          h: slot.bodyH,
          band: 'visual',
          row: r,
          col: c,
        })
      }
      visualBandBottom = curY + rowMaxH
      const nextRowStart = (r + 1) * visualCols
      const nextRowTopHead =
        nextRowStart < visualNodes.length
          ? Math.max(
              EDITORIAL_NODE_HEAD_H,
              ...visualSlots.slice(nextRowStart, Math.min(visualNodes.length, nextRowStart + visualCols)).map((s) => s.topHead),
            )
          : EDITORIAL_NODE_HEAD_H
      curY += rowMaxH + nextRowTopHead + rowGap
    }
  }

  // 5. 计算整块展板局部外包盒（与 worldGeometry.computeGroupFrameRect 的 bold_rule 大气 Masthead 132/176px 精确对齐）
  const contentMaxX = Math.max(textBandW, visualGridW)
  const contentMaxY = Math.max(textBandBottom, visualBandBottom)
  const isBoldRule = opts?.headerStyle === 'bold_rule'
  const hasSubtitle = Boolean(opts?.subtitle && opts.subtitle.trim())
  const boardPadX = isBoldRule ? EDITORIAL_BOLD_RULE_PAD_X : EDITORIAL_BOARD_PAD_X
  const boardPadBot = isBoldRule ? EDITORIAL_BOLD_RULE_PAD_BOT : EDITORIAL_BOARD_PAD_BOT
  const boardTopMargin = isBoldRule
    ? hasSubtitle
      ? EDITORIAL_BOLD_RULE_PAD_TOP_SUBTITLE
      : EDITORIAL_BOLD_RULE_PAD_TOP_BASE
    : EDITORIAL_BOARD_PAD_TOP_EXTRA + (opts?.headerStyle === 'inline_divider' ? 38 : 20)
  const firstVisualTopHead =
    visualSlots.length > 0
      ? Math.max(EDITORIAL_NODE_HEAD_H, ...visualSlots.slice(0, visualCols).map((s) => s.topHead))
      : EDITORIAL_NODE_HEAD_H
  const minLocalNodeTop = textNodes.length > 0 ? 0 : -firstVisualTopHead
  const localEnv: WorldBox = {
    minX: -boardPadX,
    minY: minLocalNodeTop - boardTopMargin,
    maxX: contentMaxX + boardPadX,
    maxY: contentMaxY + boardPadBot,
  }

  let ox = Math.round(origin.x)
  let oy = Math.round(origin.y)
  const margin = 36

  const overlapsAny = (tx: number, ty: number): WorldBox | undefined => {
    const candidate: WorldBox = {
      minX: tx + localEnv.minX,
      minY: ty + localEnv.minY,
      maxX: tx + localEnv.maxX,
      maxY: ty + localEnv.maxY,
    }
    return obstacles.find((obs) => worldBoxesOverlap(candidate, obs, margin))
  }

  if (obstacles.length > 0 && overlapsAny(ox, oy)) {
    const tryRight = (): { x: number; y: number } | null => {
      let cx = ox
      for (let step = 0; step < 16; step++) {
        const hit = overlapsAny(cx, oy)
        if (!hit) return { x: cx, y: oy }
        cx = Math.round(hit.maxX + margin + 8 - localEnv.minX)
      }
      return null
    }
    const tryDown = (): { x: number; y: number } | null => {
      let cy = oy
      for (let step = 0; step < 16; step++) {
        const hit = overlapsAny(ox, cy)
        if (!hit) return { x: ox, y: cy }
        cy = Math.round(hit.maxY + margin + 8 - localEnv.minY)
      }
      return null
    }
    const rPos = tryRight()
    const dPos = tryDown()
    if (rPos && dPos) {
      const dr = Math.hypot(rPos.x - ox, rPos.y - oy)
      const dd = Math.hypot(dPos.x - ox, dPos.y - oy)
      const chosen = dr <= dd * 1.15 ? rPos : dPos
      ox = chosen.x
      oy = chosen.y
    } else if (rPos) {
      ox = rPos.x
      oy = rPos.y
    } else if (dPos) {
      ox = dPos.x
      oy = dPos.y
    }
  }

  const placedNodes: EditorialPlacedNode[] = localPlacements.map((p) => ({
    ...p,
    x: ox + p.x,
    y: oy + p.y,
  }))
  const boardBounds: WorldBox = {
    minX: ox + localEnv.minX,
    minY: oy + localEnv.minY,
    maxX: ox + localEnv.maxX,
    maxY: oy + localEnv.maxY,
  }

  return {
    placedNodes,
    hasSectionDividerBand,
    boardBounds,
    origin: { x: ox, y: oy },
    visualCols: visualNodes.length > 0 ? visualCols : 0,
    textCount: textNodes.length,
    visualCount: visualNodes.length,
  }
}

/**
 * 展板后置语义分区规整排版（同时支撑新建展板与向既有展板二次追加）：
 * - 不再创建任何静态持久化 FlowCanvasAnnotation 分割线（由 GroupFrameLayer.computeBoardAutoDivider 纯衍生渲染）；
 * - 跳过流中途已被用户手动拖拽移走（位移 >24px）的卡片，绝不强行抢回覆盖人工排布。
 */
export function relayoutEditorialBoardBatch(opts: {
  nodeIds: string[]
  groupId: string | null
  origin: { x: number; y: number }
  headerStyle?: GroupHeaderStyle
  subtitle?: string
  skipUndo?: boolean
  initialPlacedCoords?: Record<string, { x: number; y: number }>
}): {
  placedNodes: EditorialPlacedNode[]
  boardBounds: WorldBox | null
} {
  const st = useCanvasGraphStore.getState()
  const memberSet = new Set(opts.nodeIds)
  const members = opts.nodeIds
    .map((id) => st.nodes.find((n) => n.id === id))
    .filter((n): n is FlowCanvasNode => Boolean(n))
  if (members.length < 2) {
    return { placedNodes: [], boardBounds: null }
  }

  // 检测流中途已被用户手动拖走的卡片（位移 >24px），重排时跳过绝不覆写其坐标
  const userDraggedIds = new Set<string>()
  if (opts.initialPlacedCoords) {
    for (const m of members) {
      const init = opts.initialPlacedCoords[m.id]
      if (init && Math.hypot(m.x - init.x, m.y - init.y) > 24) {
        userDraggedIds.add(m.id)
      }
    }
  }

  const externalNodes = st.nodes.filter((n) => !memberSet.has(n.id))
  const externalGroups = st.groups.filter((gr) => gr.id !== opts.groupId)
  const externalAnns = st.annotations.filter((ann) => !opts.groupId || ann.groupId !== opts.groupId)
  const obstacles = collectCanvasObstacleBoxes(
    externalNodes,
    externalGroups,
    externalAnns,
    st.expandedIds,
    st.collapsedGroups,
  )

  const layout = computeEditorialBoardLayout(members, opts.origin, obstacles, {
    expandedIds: st.expandedIds,
    headerStyle: opts.headerStyle,
    subtitle: opts.subtitle,
  })

  st.runTransaction(
    () => {
      const curStore = useCanvasGraphStore.getState()
      for (const item of layout.placedNodes) {
        if (userDraggedIds.has(item.id)) continue
        const patch: Partial<FlowCanvasNode> = {
          x: Math.round(item.x),
          y: Math.round(item.y),
        }
        if (item.w != null) patch.w = Math.round(item.w)
        curStore.updateNode(item.id, patch, { skipUndo: true })
      }
    },
    { skipUndo: opts.skipUndo !== false },
  )

  return {
    placedNodes: layout.placedNodes,
    boardBounds: layout.boardBounds,
  }
}
