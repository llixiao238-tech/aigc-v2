import { findFreeFlowBatchPositions, useCanvasGraphStore } from '../stores/canvasGraphStore'
import { useCanvasFlowStore } from '../stores/canvasFlowStore'
import type {
  FlowCanvasAnnotation,
  FlowCanvasGroup,
  FlowCanvasNode,
  GroupSurfaceTone,
} from '../types'
import {
  GROUP_PAD_BOT,
  GROUP_PAD_TOP,
  GROUP_PAD_X,
  computeGroupFrameRect,
  estimateNodeBox,
  estimateTextCardSize,
  getGroupMemberIds,
  measureAnnotationWorldBox,
  measureGroupWorldBox,
  measureNodeWorldBox,
  type WorldBox,
} from '../utils/worldGeometry'

/** 板内语义栏目：full通栏(默认) | left左栏 | right右栏 */
export type BoardColumn = 'full' | 'left' | 'right'

/** 同轮流式展板顺序项（自由文本 / 粗白分割线 / 表格与文档卡 / 视觉卡平权混排，支持多栏语义） */
export interface StreamingBoardItem {
  kind: 'node' | 'annotation'
  id: string
  role: 'display' | 'title' | 'body' | 'divider' | 'doc' | 'table' | 'visual'
  column?: BoardColumn
}

/** 同轮并行多单卡原生 tool_call 自动纯托盘分组态（支持 Luma 纵深杂志流式生长） */
export interface ParallelGroupBatchState {
  createdIds: string[]
  createdAnnIds: string[]
  streamOrder: StreamingBoardItem[]
  /** 模型是否显式通过 canvas_layout_element 往本板落入了自由文本/分割线（为 true 时按纵深顺序无损流式重排，不强覆盖） */
  hasExplicitLayoutElements: boolean
  /** 标准海报内容宽（默认 1160px，表格与自由文本均享宽裕横宽） */
  boardW: number
  /** 当前纵深流式排版的底部游标 Y */
  streamFlowY: number
  groupLabel: string
  /** 仅用于 finalize 时落成独立可编辑自由文本原语（不写入 Group 字段） */
  boardDesc?: string
  surface?: GroupSurfaceTone
  targetGroupId?: string | null
  /** 首项落位瞬间即刻创建的活体纯托盘分组 ID */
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
  /** 长展板向右拓展视觉区状态（自动配竖线分割，按左侧高度自然列满再开新列） */
  rightExpandZone?: {
    topY: number
    maxH: number
    colX: number
    curY: number
    colMaxW: number
    dividerId?: string
  }
  /** 既有展板向右拓宽文本/表格区时关联的独立竖分割线 ID（随流式内容长高同步拉伸） */
  rightWingDividerId?: string
  rightWingTopY?: number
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

export type EditorialLayoutOverride = 'auto' | 'horizontal' | 'vertical' | 'grid'

export interface EditorialBoardLayoutResult {
  placedNodes: EditorialPlacedNode[]
  /** 自适应横屏版式：split_lr(左文右图/左文右表宽横板) | strip_visual(纯视觉横向陈列) | stacked(上宽表下宽网格/纵排) */
  layoutMode: 'split_lr' | 'strip_visual' | 'stacked'
  /** 两带共存时预留真实独立分割线原语（左右版式为竖线，上下版式为横线） */
  hasSectionDividerBand: boolean
  /** 独立分割线方向 */
  dividerOrientation?: 'horizontal' | 'vertical'
  /** 独立分割线原语的建议世界坐标（若 hasSectionDividerBand=true） */
  dividerRect?: { x: number; y: number; w: number; h: number }
  /** 独立标题与描述自由文本原语的建议世界坐标（若 reserveHeaderBand=true） */
  titlePos?: { x: number; y: number; w: number }
  descPos?: { x: number; y: number; w: number }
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

/** Luma 纵深杂志流标准展板内容宽（px）：全宽自由文本、3.5px 粗白横线与大字号分镜表统一对齐此宽 */
export const EDITORIAL_BOARD_W = 1160
export const EDITORIAL_COL_GAP = 40
export const EDITORIAL_ROW_GAP = 44
/** 左右宽横板（split_lr，显式 horizontal 时使用）之间的竖向分割走廊宽度 */
export const EDITORIAL_SPLIT_GAP = 72
/** Band 1（文本/表格带）底边到 Band 2（视觉网格带）节点顶边 y 的呼吸间距 */
export const EDITORIAL_BAND_GAP = 104
const EDITORIAL_NODE_HEAD_H = 44
const EDITORIAL_DIVIDER_CORRIDOR_H = EDITORIAL_BAND_GAP - EDITORIAL_NODE_HEAD_H
const EDITORIAL_SINGLE_TEXT_MAX_W = 1240
const EDITORIAL_HEADER_TITLE_H = 58
const EDITORIAL_HEADER_DESC_H = 34
const EDITORIAL_HEADER_GAP = 24

/** 统计文档/表格卡的 Markdown 表格列数（非表格返 0），供横屏自适应引擎区分紧凑表(<=4列走左右)与宽表(>=5列走上下) */
export function countDocumentTableColumns(node: FlowCanvasNode): number {
  if (node.tableData?.headers?.length) return node.tableData.headers.length
  const text = (node.content ?? node.excerpt ?? '').trim()
  if (!text.includes('|')) return 0
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  for (let i = 1; i < lines.length; i++) {
    if (/^\|?(?:\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?$/.test(lines[i])) {
      const headerCells = lines[i - 1]
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((c) => c.trim())
        .filter((c) => c.length > 0)
      if (headerCells.length >= 2) return headerCells.length
    }
  }
  return 0
}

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
 * - 分组退回纯空间托盘单层容器（memberIds 平权纳入节点与自由文本/分割线）
 * - 自动过滤折叠分组内隐藏的成员（节点与标注），避免折叠组形成隐形墙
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
      for (const mid of getGroupMemberIds(grp)) collapsedMemberIds.add(mid)
    }
  }

  for (const n of nodes) {
    if (collapsedMemberIds.has(n.id)) continue
    boxes.push(measureNodeWorldBox(n, expandedIds.includes(n.id)))
  }

  for (const grp of groups) {
    const memberIds = getGroupMemberIds(grp)
    if (collapsedGroups[grp.id]) {
      const rect = computeGroupFrameRect(memberIds, nodes, expandedIds, annotations)
      if (rect) {
        boxes.push({ minX: rect.x, minY: rect.y, maxX: rect.x + 220, maxY: rect.y + 46 })
      }
    } else {
      const gb = measureGroupWorldBox(grp, nodes, expandedIds, annotations)
      if (gb) boxes.push(gb)
    }
  }

  for (const ann of annotations) {
    if (collapsedMemberIds.has(ann.id)) continue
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
    boardDesc?: string
    surface?: GroupSurfaceTone
    targetGroupId?: string | null
    cardKind?: 'text' | 'visual'
    priorCreatedIds?: string[]
    initialPlacedCoords?: Record<string, { x: number; y: number }>
  },
  curBox: { w: number; h: number },
): { batch: ParallelGroupBatchState; pos: { x: number; y: number } } | null {
  const cleanLabel = (opts.groupLabel || '').trim()
  const cleanDesc = (opts.boardDesc || '').trim() || undefined
  const targetGroupId = opts.targetGroupId || null
  const cardKind = opts.cardKind || 'visual'
  if (!cleanLabel && !targetGroupId) return null

  const batchKey = targetGroupId ? `tg:${targetGroupId}` : `gl:${cleanLabel}`
  const g = useCanvasGraphStore.getState()
  let batch = batches[batchKey]

  if (!batch) {
    const ungroupedTurnDocs =
      !targetGroupId && cardKind === 'visual' && Object.keys(batches).length === 0 && opts.priorCreatedIds?.length
        ? opts.priorCreatedIds
            .map((id) => g.nodes.find((n) => n.id === id))
            .filter(
              (n): n is FlowCanvasNode =>
                n != null &&
                n.kind === 'DOCUMENT' &&
                !g.groups.some((gr) => getGroupMemberIds(gr).includes(n.id)),
            )
        : []
    const absorbDoc = ungroupedTurnDocs.length === 1 ? ungroupedTurnDocs[0] : null

    if (absorbDoc) {
      if ((absorbDoc.w || 0) < 920) {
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
        surface: opts.surface || 'elevated',
      })
      if (opts.initialPlacedCoords) {
        opts.initialPlacedCoords[freshDoc.id] = { x: freshDoc.x, y: freshDoc.y }
      }
      batch = {
        createdIds: [freshDoc.id],
        createdAnnIds: [],
        streamOrder: [
          {
            kind: 'node',
            id: freshDoc.id,
            role: freshDoc.docKind === 'table' || Boolean(freshDoc.tableData) ? 'table' : 'doc',
          },
        ],
        hasExplicitLayoutElements: false,
        boardW: EDITORIAL_BOARD_W,
        streamFlowY: docBottomY + 28,
        groupLabel: cleanLabel,
        boardDesc: cleanDesc,
        surface: opts.surface,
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
        ? getGroupMemberIds(targetGrp)
            .map((id) => g.nodes.find((n) => n.id === id))
            .filter((n): n is FlowCanvasNode => Boolean(n))
        : []
      const vw = typeof window !== 'undefined' ? window.innerWidth : 1440
      const vh = typeof window !== 'undefined' ? window.innerHeight : 900
      let safeOrigin: { x: number; y: number }

      let resolvedBoardW = EDITORIAL_BOARD_W
      let rightExpandZone: ParallelGroupBatchState['rightExpandZone']
      let rightWingDividerId: string | undefined
      let rightWingTopY: number | undefined
      if (targetGrp) {
        const grpBox = measureGroupWorldBox(targetGrp, g.nodes, g.expandedIds, g.annotations)
        if (grpBox) {
          const contentW = Math.max(EDITORIAL_BOARD_W, Math.round(grpBox.maxX - grpBox.minX - GROUP_PAD_X * 2))
          const contentH = Math.max(0, Math.round(grpBox.maxY - grpBox.minY - GROUP_PAD_TOP - GROUP_PAD_BOT))
          resolvedBoardW = cardKind === 'text' ? EDITORIAL_BOARD_W : Math.min(contentW, 1480)

          // 统一纵横比几何决策：原展板已较长（contentH >= max(680, contentW*0.62)），且右侧避障净空足够时，
          // 无论追加视觉卡还是表格/展板，均向右顶对齐拓宽并用独立竖分割线分区；已够宽或右侧受阻则回归下方顺排。
          const groupMemberSet = new Set(getGroupMemberIds(targetGrp))
          const existingVertDivs = g.annotations.filter(
            (a) => groupMemberSet.has(a.id) && a.kind === 'divider' && a.orientation === 'vertical',
          )
          const latestVertDiv = existingVertDivs.length
            ? existingVertDivs.reduce((best, cur) => (cur.x > best.x ? cur : best))
            : undefined
          const isBoardTall = contentH >= Math.max(680, Math.round(contentW * 0.62))
          const canContinueVisualWing = cardKind === 'visual' && Boolean(latestVertDiv)
          const shouldExpandRight = isBoardTall || canContinueVisualWing

          if (shouldExpandRight) {
            const topY = Math.round(grpBox.minY + GROUP_PAD_TOP)
            const neededW = cardKind === 'text' ? EDITORIAL_BOARD_W : curBox.w
            const targetZoneH = Math.max(contentH, curBox.h + EDITORIAL_NODE_HEAD_H + 40)
            const divW = 24
            const divGap = 36
            const reuseExistingWing = canContinueVisualWing && Boolean(latestVertDiv)
            const divX = reuseExistingWing
              ? Math.round(latestVertDiv!.x)
              : Math.round(grpBox.maxX - GROUP_PAD_X + divGap)
            const rightOriginX = reuseExistingWing
              ? Math.round(latestVertDiv!.x + (latestVertDiv!.w || divW) + divGap)
              : Math.round(divX + divW + divGap)

            // 避障校验：确认右侧拟拓展区按真实目标宽度不会撞上其他已有展板
            const rightCheckBox: WorldBox = {
              minX: divX,
              minY: topY,
              maxX: rightOriginX + neededW + GROUP_PAD_X,
              maxY: topY + Math.min(targetZoneH, Math.max(curBox.h * 2 + 120, 640)),
            }
            const otherGroupBoxes = g.groups
              .filter((gr) => gr.id !== targetGrp.id && !g.collapsedGroups[gr.id])
              .map((gr) => measureGroupWorldBox(gr, g.nodes, g.expandedIds, g.annotations))
              .filter((b): b is WorldBox => Boolean(b))
            const rightBlocked = !reuseExistingWing && otherGroupBoxes.some((b) => worldBoxesOverlap(rightCheckBox, b, 28))

            if (!rightBlocked) {
              let dividerId = reuseExistingWing ? latestVertDiv?.id : undefined
              if (!dividerId) {
                dividerId = g.addAnnotation(
                  {
                    kind: 'divider',
                    x: divX,
                    y: topY,
                    w: divW,
                    h: Math.max(240, targetZoneH),
                    orientation: 'vertical',
                    weight: 3,
                    tone: 'primary',
                  },
                  { skipUndo: true },
                )
                g.moveNodeToGroup(dividerId, targetGrp.id, { skipUndo: true })
              }

              if (cardKind === 'visual') {
                let startCurY = topY + EDITORIAL_NODE_HEAD_H
                let startColX = rightOriginX
                if (reuseExistingWing) {
                  // 已有右侧视觉扩展带：接在右侧现有视觉卡下方继续排布，避免重叠
                  const rightNodes = grpMembers.filter((m) => m.x >= rightOriginX - 24 && m.kind !== 'DOCUMENT')
                  if (rightNodes.length > 0) {
                    const maxRightX = Math.max(...rightNodes.map((m) => m.x))
                    const lastColNodes = rightNodes.filter((m) => Math.abs(m.x - maxRightX) <= 80)
                    const lastColMaxY = Math.max(
                      ...lastColNodes.map((m) => measureNodeWorldBox(m, g.expandedIds.includes(m.id)).maxY),
                    )
                    startColX = Math.round(maxRightX)
                    startCurY = Math.round(lastColMaxY + EDITORIAL_NODE_HEAD_H + EDITORIAL_ROW_GAP)
                  }
                }
                rightExpandZone = {
                  topY,
                  maxH: Math.max(contentH, 880),
                  colX: startColX,
                  curY: startCurY,
                  colMaxW: curBox.w,
                  dividerId,
                }
                safeOrigin = { x: startColX, y: startCurY }
              } else {
                // 右侧拓宽表格/展板：严格顶对齐 + 全宽 EDITORIAL_BOARD_W (1160px)，绝不压窄
                resolvedBoardW = EDITORIAL_BOARD_W
                rightWingDividerId = dividerId
                rightWingTopY = topY
                safeOrigin = { x: rightOriginX, y: topY }
              }
            } else {
              const topPad = cardKind === 'visual' ? EDITORIAL_NODE_HEAD_H + 32 : 36
              safeOrigin = {
                x: Math.round(grpBox.minX + GROUP_PAD_X),
                y: Math.round(grpBox.maxY - GROUP_PAD_BOT + topPad),
              }
            }
          } else {
            // 较短或已横向拓宽的展板：严格左对齐原展板左缘，紧接底边自然续排（表格保持标准全宽）
            const topPad = cardKind === 'visual' ? EDITORIAL_NODE_HEAD_H + 32 : 36
            safeOrigin = {
              x: Math.round(grpBox.minX + GROUP_PAD_X),
              y: Math.round(grpBox.maxY - GROUP_PAD_BOT + topPad),
            }
          }
        } else if (grpMembers.length) {
          const bottomMember = Math.max(
            ...grpMembers.map((m) => measureNodeWorldBox(m, g.expandedIds.includes(m.id)).maxY),
          )
          const leftMember = Math.min(...grpMembers.map((m) => m.x))
          safeOrigin = {
            x: Math.round(leftMember),
            y: Math.round(bottomMember + (cardKind === 'visual' ? EDITORIAL_NODE_HEAD_H + EDITORIAL_ROW_GAP : 36)),
          }
        } else {
          safeOrigin = {
            x: Math.round((-g.cam.x + vw * 0.14) / Math.max(0.25, g.cam.scale)),
            y: Math.round((-g.cam.y + vh * 0.14) / Math.max(0.25, g.cam.scale)),
          }
        }
      } else {
        // 若画布已有展板，新展板不再随当前相机视口乱飘，而是与最右侧展板严格顶对齐、横向等距（120px 画廊间距）并排成行
        const existingGroupFrames = g.groups
          .filter((gr) => !g.collapsedGroups[gr.id])
          .map((gr) => computeGroupFrameRect(getGroupMemberIds(gr), g.nodes, g.expandedIds, g.annotations))
          .filter((r): r is NonNullable<typeof r> => Boolean(r))

        const prefer =
          existingGroupFrames.length > 0
            ? (() => {
                const rightmost = existingGroupFrames.reduce((best, cur) =>
                  cur.x + cur.w > best.x + best.w ? cur : best,
                )
                return {
                  x: Math.round(rightmost.x + rightmost.w + 120 + GROUP_PAD_X),
                  y: Math.round(rightmost.y + GROUP_PAD_TOP),
                }
              })()
            : {
                x: Math.round((-g.cam.x + vw * 0.14) / Math.max(0.25, g.cam.scale)),
                y: Math.round((-g.cam.y + vh * 0.14) / Math.max(0.25, g.cam.scale)),
              }
        if (g.nodes.length > 0 || g.groups.length > 0 || g.annotations.length > 0) {
          const obstacles = collectCanvasObstacleBoxes(
            g.nodes,
            g.groups,
            g.annotations,
            g.expandedIds,
            g.collapsedGroups,
          )
          const env: WorldBox = {
            minX: -GROUP_PAD_X,
            minY: -(cardKind === 'text' ? 0 : EDITORIAL_NODE_HEAD_H) - GROUP_PAD_TOP,
            maxX: Math.max(curBox.w, EDITORIAL_BOARD_W) + GROUP_PAD_X,
            maxY: Math.max(curBox.h, 640) + GROUP_PAD_BOT,
          }
          safeOrigin = findClearBoardOrigin(prefer, obstacles, env, 56)
        } else {
          safeOrigin = prefer
        }
      }

      batch = {
        createdIds: [],
        createdAnnIds: [],
        streamOrder: [],
        hasExplicitLayoutElements: false,
        boardW: resolvedBoardW,
        streamFlowY: Math.round(safeOrigin.y),
        groupLabel: cleanLabel,
        boardDesc: cleanDesc,
        surface: opts.surface,
        targetGroupId,
        liveGroupId: null,
        band1BottomY: undefined,
        visualGridIndex: 0,
        visualOriginY: undefined,
        visualRowY: undefined,
        visualRowMaxH: 0,
        visualColX: Math.round(safeOrigin.x),
        rightExpandZone,
        rightWingDividerId,
        rightWingTopY,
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
    if (cleanDesc && !batch.boardDesc) batch.boardDesc = cleanDesc
    if (opts.surface && !batch.surface) {
      batch.surface = opts.surface
      if (batch.liveGroupId && g.groups.some((gr) => gr.id === batch.liveGroupId)) {
        g.updateGroupStyle(batch.liveGroupId, { surface: opts.surface }, { skipUndo: true })
      }
    }
  }

  // 分支 A：视觉卡自适应落位（长展板右拓竖线分区按列填满高度；常规展板按 boardW 实际宽度自适应换行，绝不硬编码 3 列撑爆展板）
  if (cardKind === 'visual') {
    if (batch.rightExpandZone) {
      const rz = batch.rightExpandZone
      // 当前列若超过左侧展板高度（且本列已有卡片），自动向右开启下一列顶对齐续排
      if (rz.curY > rz.topY + EDITORIAL_NODE_HEAD_H + 10 && rz.curY + curBox.h > rz.topY + rz.maxH + 60) {
        rz.colX = Math.round(rz.colX + Math.max(rz.colMaxW, curBox.w) + EDITORIAL_COL_GAP)
        rz.curY = Math.round(rz.topY + EDITORIAL_NODE_HEAD_H)
        rz.colMaxW = curBox.w
      }
      const x = rz.colX
      const y = rz.curY
      rz.colMaxW = Math.max(rz.colMaxW, curBox.w)
      rz.curY = Math.round(y + curBox.h + EDITORIAL_NODE_HEAD_H + EDITORIAL_ROW_GAP)
      // 若右侧实际内容略高过初始竖线，顺滑拉齐竖线高度
      if (rz.dividerId) {
        const neededH = Math.round(y + curBox.h - rz.topY + 12)
        const curDiv = useCanvasGraphStore.getState().annotations.find((a) => a.id === rz.dividerId)
        if (curDiv && neededH > (curDiv.h || 0)) {
          useCanvasGraphStore.getState().updateAnnotation(rz.dividerId, { h: neededH }, { skipUndo: true })
        }
      }
      batch.visualGridIndex += 1
      return { batch, pos: { x: Math.round(x), y: Math.round(y) } }
    }

    const curRowX = batch.visualColX ?? batch.origin.x
    const fitsCurrentRow =
      batch.visualGridIndex > 0 && curRowX - batch.origin.x + curBox.w <= batch.boardW + 12
    let x: number
    let y: number
    if (!fitsCurrentRow) {
      x = batch.origin.x
      if (batch.visualGridIndex === 0) {
        y =
          batch.visualOriginY ??
          (batch.streamOrder.length > 0
            ? Math.round(batch.streamFlowY + EDITORIAL_NODE_HEAD_H + 12)
            : batch.band1BottomY != null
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
      x = curRowX
      y = batch.visualRowY ?? batch.visualOriginY ?? batch.origin.y
      batch.visualRowMaxH = Math.max(batch.visualRowMaxH ?? 0, curBox.h)
      batch.visualColX = x + curBox.w + EDITORIAL_COL_GAP
    }
    batch.visualGridIndex += 1
    return { batch, pos: { x: Math.round(x), y: Math.round(y) } }
  }

  // 分支 B：活体展板与既有展板追加的纵深杂志流文档/表格卡直落（沿 streamFlowY 从上往下独占全宽）
  if (cardKind === 'text') {
    const placedPos = {
      x: Math.round(batch.origin.x),
      y: Math.round(batch.streamOrder.length > 0 ? batch.streamFlowY + EDITORIAL_NODE_HEAD_H : batch.streamFlowY),
    }
    batch.streamFlowY = placedPos.y + curBox.h + 28
    batch.cursorX = placedPos.x
    batch.cursorY = batch.streamFlowY
    batch.rowMaxH = curBox.h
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
 * 登记单卡归入并行纯托盘分组：
 * - Card 0 到达瞬间即刻创建活体纯托盘分组并主动聚焦首卡（restrained: false，去掉巨型预留包围盒！）
 * - 后续卡实时编入同一分组，finalize 阶段再落地真实独立自由文本标题/描述/分割线并对齐
 */
export function recordParallelBatchNode(
  batch: ParallelGroupBatchState,
  nodeId: string,
  initialPlacedCoords: Record<string, { x: number; y: number }>,
  column: BoardColumn = 'full',
) {
  if (!batch.createdIds.includes(nodeId)) {
    batch.createdIds.push(nodeId)
  }
  const st0 = useCanvasGraphStore.getState()
  const landed = st0.nodes.find((n) => n.id === nodeId)
  if (landed) {
    initialPlacedCoords[nodeId] = { x: landed.x, y: landed.y }
    const role: StreamingBoardItem['role'] =
      landed.kind === 'DOCUMENT'
        ? landed.docKind === 'table' || Boolean(landed.tableData)
          ? 'table'
          : 'doc'
        : 'visual'
    if (column === 'left' || column === 'right') {
      batch.hasExplicitLayoutElements = true
    }
    const existingItem = batch.streamOrder.find((it) => it.kind === 'node' && it.id === nodeId)
    if (existingItem) {
      existingItem.role = role
      if (column !== 'full') existingItem.column = column
    } else {
      batch.streamOrder.push({ kind: 'node', id: nodeId, role, column })
    }
    const wb = measureNodeWorldBox(landed, false)
    if (landed.kind === 'DOCUMENT') {
      batch.band1BottomY = Math.max(batch.band1BottomY ?? -Infinity, Math.round(wb.maxY))
      batch.streamFlowY = Math.max(batch.streamFlowY, Math.round(wb.maxY) + 28)
      batch.visualOriginY = Math.round(batch.streamFlowY + EDITORIAL_NODE_HEAD_H)
      if (batch.visualGridIndex === 0) {
        batch.visualRowY = batch.visualOriginY
        batch.visualRowMaxH = 0
        batch.visualColX = batch.origin.x
      }
    } else {
      batch.streamFlowY = Math.max(batch.streamFlowY, Math.round(wb.maxY) + 32)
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
      const gid = st0.createGroup([nodeId], batch.groupLabel, {
        skipUndo: true,
        surface: batch.surface || 'elevated',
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
    const targetGid = batch.targetGroupId || batch.liveGroupId
    if (targetGid) {
      useCanvasGraphStore.getState().requestCamera({
        kind: 'focus_group',
        groupId: targetGid,
        fitMode: 'top',
        gentle: false,
        restrained: false,
      })
    } else {
      useCanvasGraphStore.getState().requestCamera({
        kind: 'focus',
        nodeIds: [nodeId],
        gentle: true,
        restrained: false,
      })
    }
  }
}

/**
 * 为自由文本 / 粗白分割线（canvas_layout_element 携带 group_label）分配活体展板内的纵深流式坐标，
 * 实现“先立大标题 → 画粗白线 → 逐段写概念 → 落全宽分镜表”的零跳变流式生长。
 */
export function allocateStreamingBoardAnnotation(
  batches: Record<string, ParallelGroupBatchState>,
  opts: {
    groupLabel: string
    role: 'display' | 'title' | 'body' | 'divider'
    estH: number
  },
): { batch: ParallelGroupBatchState; pos: { x: number; y: number }; w: number } {
  const cleanLabel = opts.groupLabel.trim()
  const batchKey = `gl:${cleanLabel}`
  let batch = batches[batchKey]
  if (!batch) {
    const slot = allocateParallelBatchPosition(
      batches,
      { groupLabel: cleanLabel, cardKind: 'text' },
      { w: EDITORIAL_BOARD_W, h: Math.max(48, opts.estH) },
    )
    batch = slot!.batch
    // allocateParallelBatchPosition(text) 预推进了 streamFlowY；首项标注归回 origin.y 顶部起笔
    batch.streamFlowY = batch.origin.y
    batch.rowCount = 0
  }
  const topGap =
    batch.streamOrder.length === 0
      ? 0
      : opts.role === 'divider'
        ? 18
        : opts.role === 'title'
          ? 20
          : opts.role === 'body'
            ? 8
            : 14
  const y = Math.round(batch.streamFlowY + topGap)
  const bottomGap = opts.role === 'divider' ? 20 : opts.role === 'display' ? 12 : opts.role === 'title' ? 10 : 18
  batch.streamFlowY = y + opts.estH + bottomGap
  return {
    batch,
    pos: { x: batch.origin.x, y },
    w: batch.boardW || EDITORIAL_BOARD_W,
  }
}

/** 登记自由文本/分割线进入活体展板（首项即建纯托盘外框并锁顶聚焦大标题！） */
export function recordStreamingBoardAnnotation(
  batch: ParallelGroupBatchState,
  annId: string,
  role: 'display' | 'title' | 'body' | 'divider',
  column: BoardColumn = 'full',
) {
  batch.hasExplicitLayoutElements = true
  if (!batch.createdAnnIds.includes(annId)) {
    batch.createdAnnIds.push(annId)
  }
  const existingOrd = batch.streamOrder.find((it) => it.kind === 'annotation' && it.id === annId)
  if (existingOrd) {
    existingOrd.role = role
    if (column !== 'full') existingOrd.column = column
  } else {
    batch.streamOrder.push({ kind: 'annotation', id: annId, role, column })
  }
  const st0 = useCanvasGraphStore.getState()
  if (batch.targetGroupId) {
    st0.moveNodeToGroup(annId, batch.targetGroupId, { skipUndo: true })
  } else if (batch.groupLabel) {
    if (!batch.liveGroupId) {
      batch.liveGroupId = st0.createGroup([annId], batch.groupLabel, {
        skipUndo: true,
        surface: batch.surface || 'elevated',
      })
    } else if (st0.groups.some((gr) => gr.id === batch.liveGroupId)) {
      st0.moveNodeToGroup(annId, batch.liveGroupId, { skipUndo: true })
    }
  }

  const frameTargetGid = batch.targetGroupId || batch.liveGroupId
  if (!batch.hasFramedFirst && frameTargetGid) {
    batch.hasFramedFirst = true
    useCanvasGraphStore.getState().requestCamera({
      kind: 'focus_group',
      groupId: frameTargetGid,
      fitMode: 'top',
      gentle: false,
      restrained: false,
    })
  }
}

/**
 * 纵深杂志流式无损对齐（支持单栏通宽 `full` + 自由双栏 `left` / `right` + 右侧拓宽拓展栏）：
 * - 全为 `full` 时保持 1160px 单栏纵深；
 * - 出现 `left` / `right` 时按内容自动计算双栏宽（若左栏含宽表则横向拓宽托盘至 ~1624px，否则保持 1160px 精致双栏）；
 * - 若已有 `full` 故事板后半段追加纯 `right` 拓展栏（无显式 `left`），自动保留顶部主标题/导语/首分割线为通栏，
 *   将右侧拓展栏对齐主内容区顶边并排展开，实现“先竖向写完故事板+表、再向右拓宽托盘放灵感探索”的自然版式！
 */
export function reconcileStreamingBoardVertical(
  batch: ParallelGroupBatchState,
  initialPlacedCoords?: Record<string, { x: number; y: number }>,
): void {
  const st = useCanvasGraphStore.getState()
  if (!batch.streamOrder.length) return
  const ox = batch.origin.x
  const baseBoardW = Math.max(EDITORIAL_BOARD_W, batch.boardW || EDITORIAL_BOARD_W)

  // 追加到既有展板的批次已由 allocateParallelBatchPosition 统一完成右侧拓宽或底部续排定位，
  // 严禁在追加批次内再套嵌二次 left/right 窄栏切分（杜绝空左栏偏移 + 552px 压窄表格）
  const allowTwoCols = !batch.targetGroupId
  const hasExplicitLeft = allowTwoCols && batch.streamOrder.some((it) => it.column === 'left')
  const hasExplicitRight = allowTwoCols && batch.streamOrder.some((it) => it.column === 'right')

  // 若仅有 full + right（无显式 left）：自动将顶部主标题/导语/首分割线保留为 full 通栏，其余 full 主体归入左栏，与右栏并排！
  const rawEffectiveItems: Array<StreamingBoardItem & { effCol: BoardColumn }> = (() => {
    if (!allowTwoCols) {
      return batch.streamOrder.map((it) => ({ ...it, effCol: 'full' as BoardColumn }))
    }
    if (!hasExplicitLeft && hasExplicitRight) {
      let headerEnded = false
      return batch.streamOrder.map((it, idx) => {
        if (it.column === 'right') return { ...it, effCol: 'right' as BoardColumn }
        if (!headerEnded) {
          if (idx === 0 && (it.role === 'display' || it.role === 'title')) {
            return { ...it, effCol: 'full' as BoardColumn }
          }
          if (idx <= 2 && (it.role === 'body' || it.role === 'divider')) {
            if (it.role === 'divider') headerEnded = true
            return { ...it, effCol: 'full' as BoardColumn }
          }
          headerEnded = true
        }
        return { ...it, effCol: 'left' as BoardColumn }
      })
    }
    return batch.streamOrder.map((it) => ({ ...it, effCol: it.column || 'full' }))
  })()

  // 仅当左右两栏均非空时才激活双栏；单侧有内容时一律归回全宽 full，绝不凭空留白压窄
  const hasBothSides =
    allowTwoCols &&
    rawEffectiveItems.some((it) => it.effCol === 'left') &&
    rawEffectiveItems.some((it) => it.effCol === 'right')
  const effectiveItems: Array<StreamingBoardItem & { effCol: BoardColumn }> = hasBothSides
    ? rawEffectiveItems
    : rawEffectiveItems.map((it) => ({ ...it, effCol: 'full' as BoardColumn }))

  const leftHasWideTable = hasBothSides && effectiveItems.some((it) => it.effCol === 'left' && it.role === 'table')
  const rightHasWideTable = hasBothSides && effectiveItems.some((it) => it.effCol === 'right' && it.role === 'table')
  const colGap = leftHasWideTable || rightHasWideTable ? 64 : 56
  const leftColW = hasBothSides ? (leftHasWideTable ? EDITORIAL_BOARD_W : rightHasWideTable ? 520 : 552) : baseBoardW
  const rightColW = hasBothSides ? (rightHasWideTable ? EDITORIAL_BOARD_W : leftHasWideTable ? 520 : 552) : 0
  const boardW = hasBothSides ? Math.max(baseBoardW, leftColW + colGap + rightColW) : baseBoardW
  batch.boardW = boardW

  const layoutColumnItems = (
    items: Array<StreamingBoardItem & { effCol: BoardColumn }>,
    colX: number,
    colW: number,
    startY: number,
  ): number => {
    let curY = startY
    let prevRole: StreamingBoardItem['role'] | null = null
    let visualBuf: Array<{ id: string; node: FlowCanvasNode }> = []

    const flushVisualBuf = () => {
      if (!visualBuf.length) return
      const colVisualGap = 28
      const rowVisualGap = 36
      if (prevRole !== null) curY += EDITORIAL_NODE_HEAD_H + 26

      // 宽栏混排竖图(9:16/3:4)与横/方图(16:9/4:3/1:1)时，自动左竖右横分群对齐
      const measuredBuf = visualBuf.map((item) => {
        const curNode = useCanvasGraphStore.getState().nodes.find((n) => n.id === item.id) || item.node
        const wb = measureNodeWorldBox(curNode, false, { preferDom: true, includeExternalHeader: false })
        const w = Math.max(160, Math.round(wb.maxX - wb.minX))
        const h = Math.max(120, Math.round(wb.maxY - wb.minY))
        return { ...item, curNode, w, h, isPortrait: w / Math.max(1, h) < 0.92 }
      })
      const portraits = measuredBuf.filter((x) => x.isPortrait)
      const landscapes = measuredBuf.filter((x) => !x.isPortrait)

      if (colW >= 720 && portraits.length > 0 && landscapes.length > 0) {
        const placeSubCluster = (
          list: typeof measuredBuf,
          startX: number,
          availW: number,
          maxCols: number,
        ): { maxX: number; endY: number } => {
          const cols = Math.min(maxCols, list.length)
          const capW = Math.floor((availW - colVisualGap * (cols - 1)) / cols)
          let y = curY
          let furthestX = startX
          for (let i = 0; i < list.length; i += cols) {
            const slice = list.slice(i, i + cols)
            let x = startX
            let rowH = 0
            for (const item of slice) {
              const init = initialPlacedCoords?.[item.id]
              const dragged = init && Math.hypot(item.curNode.x - init.x, item.curNode.y - init.y) > 24
              const targetW = Math.min(capW, item.w)
              if (!dragged) {
                const nx = Math.round(x)
                const ny = Math.round(y)
                const patch: Partial<FlowCanvasNode> = {}
                if (item.curNode.x !== nx) patch.x = nx
                if (item.curNode.y !== ny) patch.y = ny
                if (item.curNode.w && item.curNode.w > capW) patch.w = targetW
                if (Object.keys(patch).length) {
                  useCanvasGraphStore.getState().updateNode(item.id, patch, { skipUndo: true })
                }
                if (initialPlacedCoords) initialPlacedCoords[item.id] = { x: nx, y: ny }
              }
              const upd = useCanvasGraphStore.getState().nodes.find((n) => n.id === item.id) || item.curNode
              const wb = measureNodeWorldBox(upd, false, { preferDom: true, includeExternalHeader: false })
              rowH = Math.max(rowH, Math.round(wb.maxY - wb.minY))
              x += Math.round(wb.maxX - wb.minX) + colVisualGap
              furthestX = Math.max(furthestX, x - colVisualGap)
            }
            y += rowH + (i + cols < list.length ? EDITORIAL_NODE_HEAD_H + rowVisualGap : 24)
          }
          return { maxX: furthestX, endY: y }
        }
        const pCols = portraits.length <= 2 ? portraits.length : 2
        const pAvail = Math.min(Math.round(colW * 0.44), pCols * 260 + (pCols - 1) * colVisualGap)
        const pRes = placeSubCluster(portraits, colX, pAvail, pCols)
        const lStartX = pRes.maxX + 40
        const lAvail = Math.max(320, colX + colW - lStartX)
        const lCols = landscapes.length <= 2 ? landscapes.length : 2
        const lRes = placeSubCluster(landscapes, lStartX, lAvail, lCols)
        curY = Math.max(pRes.endY, lRes.endY)
        prevRole = 'visual'
        visualBuf = []
        return
      }

      const cols = colW < 640 ? Math.min(2, visualBuf.length) : visualBuf.length <= 2 ? visualBuf.length : 3
      const maxCardW = Math.floor((colW - colVisualGap * (cols - 1)) / cols)
      for (let i = 0; i < visualBuf.length; i += cols) {
        const slice = visualBuf.slice(i, i + cols)
        let rowMaxH = 0
        let cellX = colX
        slice.forEach((item) => {
          const curNode = useCanvasGraphStore.getState().nodes.find((n) => n.id === item.id) || item.node
          const init = initialPlacedCoords?.[item.id]
          const dragged = init && Math.hypot(curNode.x - init.x, curNode.y - init.y) > 24
          const fitW = Math.min(maxCardW, curNode.w || maxCardW)
          if (!dragged) {
            const nx = Math.round(cellX)
            const ny = Math.round(curY)
            const patch: Partial<FlowCanvasNode> = {}
            if (curNode.x !== nx) patch.x = nx
            if (curNode.y !== ny) patch.y = ny
            if (curNode.w && curNode.w > maxCardW) patch.w = fitW
            if (Object.keys(patch).length) {
              useCanvasGraphStore.getState().updateNode(item.id, patch, { skipUndo: true })
            }
            if (initialPlacedCoords) {
              initialPlacedCoords[item.id] = { x: nx, y: ny }
            }
          }
          const updatedNode = useCanvasGraphStore.getState().nodes.find((n) => n.id === item.id) || curNode
          const wb = measureNodeWorldBox(updatedNode, false, { preferDom: true, includeExternalHeader: false })
          rowMaxH = Math.max(rowMaxH, Math.round(wb.maxY - wb.minY))
          cellX += Math.round(wb.maxX - wb.minX) + colVisualGap
        })
        curY += rowMaxH + (i + cols < visualBuf.length ? EDITORIAL_NODE_HEAD_H + rowVisualGap : 24)
      }
      prevRole = 'visual'
      visualBuf = []
    }

    for (const item of items) {
      const cur = useCanvasGraphStore.getState()
      if (item.kind === 'node') {
        const node = cur.nodes.find((n) => n.id === item.id)
        if (!node) continue
        if (item.role === 'visual') {
          visualBuf.push({ id: item.id, node })
          continue
        }
        flushVisualBuf()
        const init = initialPlacedCoords?.[item.id]
        const dragged = init && Math.hypot(node.x - init.x, node.y - init.y) > 24
        const topGap = prevRole === null ? 0 : prevRole === 'display' ? 28 : prevRole === 'title' ? 22 : prevRole === 'divider' ? 24 : 26
        const targetY = Math.round(curY + topGap + EDITORIAL_NODE_HEAD_H)
        const targetW = colW
        if (!dragged) {
          const patch: Partial<FlowCanvasNode> = {}
          if (node.x !== colX) patch.x = colX
          if (node.y !== targetY) patch.y = targetY
          if (node.w !== targetW) patch.w = targetW
          if (Object.keys(patch).length) {
            cur.updateNode(item.id, patch, { skipUndo: true })
          }
          if (initialPlacedCoords) {
            initialPlacedCoords[item.id] = { x: colX, y: targetY }
          }
        }
        const updated = useCanvasGraphStore.getState().nodes.find((n) => n.id === item.id) || node
        const wb = measureNodeWorldBox(updated, false, { preferDom: true, includeExternalHeader: false })
        curY = Math.round(targetY + Math.max(140, wb.maxY - wb.minY))
        prevRole = item.role
      } else {
        flushVisualBuf()
        const ann = cur.annotations.find((a) => a.id === item.id)
        if (!ann) continue
        const topGap =
          prevRole === null
            ? 0
            : item.role === 'divider'
              ? 22
              : prevRole === 'display' && item.role === 'body'
                ? 12
                : prevRole === 'title' && item.role === 'body'
                  ? 10
                  : prevRole === 'divider'
                    ? 22
                    : item.role === 'title'
                      ? 24
                      : 14
        const targetY = Math.round(curY + topGap)
        const patch: Partial<FlowCanvasAnnotation> = {}
        if (ann.x !== colX) patch.x = colX
        if (ann.y !== targetY) patch.y = targetY
        if ((ann.kind === 'divider' && ann.orientation !== 'vertical') || ann.kind === 'text') {
          if (ann.w !== colW) patch.w = colW
        }
        if (Object.keys(patch).length) {
          cur.updateAnnotation(item.id, patch, { skipUndo: true, skipPersist: true })
        }
        const updatedAnn = useCanvasGraphStore.getState().annotations.find((a) => a.id === item.id) || ann
        const ab = measureAnnotationWorldBox(updatedAnn, true)
        curY = Math.round(targetY + Math.max(24, ab.maxY - ab.minY))
        prevRole = item.role
      }
    }
    flushVisualBuf()
    return curY
  }

  // 按连续 full / 双栏 band 分段排布
  let curY = batch.origin.y
  st.runTransaction(
    () => {
      let i = 0
      while (i < effectiveItems.length) {
        if (effectiveItems[i].effCol === 'full') {
          const fullBand: Array<StreamingBoardItem & { effCol: BoardColumn }> = []
          while (i < effectiveItems.length && effectiveItems[i].effCol === 'full') {
            fullBand.push(effectiveItems[i++])
          }
          if (curY > batch.origin.y) curY += 20
          curY = layoutColumnItems(fullBand, ox, boardW, curY)
        } else {
          const leftBand: Array<StreamingBoardItem & { effCol: BoardColumn }> = []
          const rightBand: Array<StreamingBoardItem & { effCol: BoardColumn }> = []
          while (i < effectiveItems.length && effectiveItems[i].effCol !== 'full') {
            if (effectiveItems[i].effCol === 'right') rightBand.push(effectiveItems[i++])
            else leftBand.push(effectiveItems[i++])
          }
          if (curY > batch.origin.y) curY += 22
          const leftEndY = leftBand.length ? layoutColumnItems(leftBand, ox, leftColW, curY) : curY
          const rightEndY = rightBand.length
            ? layoutColumnItems(rightBand, ox + leftColW + colGap, rightColW, curY)
            : curY
          curY = Math.max(leftEndY, rightEndY)
        }
      }
    },
    { skipUndo: true },
  )
  batch.streamFlowY = curY + 20
  if (batch.rightWingDividerId && batch.rightWingTopY != null) {
    const curDiv = useCanvasGraphStore.getState().annotations.find((a) => a.id === batch.rightWingDividerId)
    const neededH = Math.round(curY - batch.rightWingTopY + 12)
    if (curDiv && neededH > (curDiv.h || 0)) {
      useCanvasGraphStore.getState().updateAnnotation(batch.rightWingDividerId, { h: neededH }, { skipUndo: true })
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
 * 纯托盘分组横屏自适应几何排版引擎（面向 16:9 宽屏主体视口，Agent 与人工 100% 同构）：
 * - 版式 A（split_lr · 主力左右宽横板）：文档卡 / <=4 列紧凑表格 + 1~6 张视觉卡 → 左栏文/表 + 独立竖向分割线 + 右栏 1~3 列网格
 * - 版式 B（strip_visual · 纯视觉横向陈列）：无文/表 → 2~4 张单行横铺 / 5~6 张 3×2 / 7+ 张 4 列宽网格
 * - 版式 C（stacked · 上宽表下宽网格兜底）：>=5 列超宽分镜表 或 >=7 张大图量 → 上方宽表 + 独立水平分割线 + 下方 3~4 列宽网格
 * - 面板展开零碰撞面积，绝不撑大托盘框
 */
export function computeEditorialBoardLayout(
  members: FlowCanvasNode[],
  origin: { x: number; y: number },
  obstacles: WorldBox[],
  opts?: {
    expandedIds?: string[]
    reserveHeaderTitle?: boolean
    hasHeaderDesc?: boolean
    layoutOverride?: EditorialLayoutOverride
  },
): EditorialBoardLayoutResult {
  const expandedSet = new Set(opts?.expandedIds || [])
  const textNodes = members.filter((n) => n.kind === 'DOCUMENT')
  const visualNodes = members.filter((n) => n.kind !== 'DOCUMENT')
  const layoutOverride: EditorialLayoutOverride = opts?.layoutOverride || 'auto'

  const colGap = EDITORIAL_COL_GAP
  const rowGap = EDITORIAL_ROW_GAP
  const vCount = visualNodes.length
  const naturalTextWidths = textNodes.map((tn) =>
    estimateTextCardSize(tn.content ?? tn.excerpt ?? '').w,
  )
  const maxNaturalTextW = naturalTextWidths.length ? Math.max(...naturalTextWidths) : 0

  // Luma 纵深杂志流默认排版（auto）：宽幅全宽文档/分镜表纵向顺排 + 粗白横线 + 下方视觉网格；
  // 仅在显式指定 layoutOverride === 'horizontal' 时切到左右分栏（split_lr + 竖向分割线）
  const useTwoDocSplitLR =
    vCount === 0 &&
    textNodes.length === 2 &&
    layoutOverride === 'horizontal'

  const useSplitLR =
    useTwoDocSplitLR ||
    (textNodes.length > 0 &&
      vCount > 0 &&
      layoutOverride === 'horizontal')
  const layoutMode: 'split_lr' | 'strip_visual' | 'stacked' = useSplitLR
    ? 'split_lr'
    : textNodes.length === 0 && vCount > 0
      ? 'strip_visual'
      : 'stacked'

  // 1. 按版式预计算视觉网格列数、列宽与总宽
  const visualCols =
    vCount <= 1
      ? Math.max(1, vCount)
      : layoutOverride === 'vertical'
        ? 1
        : layoutOverride === 'horizontal' && textNodes.length === 0
          ? vCount
          : layoutMode === 'split_lr'
            ? maxNaturalTextW > 760 && layoutOverride === 'auto'
              ? 1
              : vCount <= 4
                ? 2
                : 3
            : layoutMode === 'strip_visual'
              ? vCount <= 4
                ? vCount
                : vCount <= 6
                  ? 3
                  : 4
              : vCount <= 4
                ? vCount
                : vCount <= 6
                  ? 3
                  : 4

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

  const localPlacements: EditorialPlacedNode[] = []
  let textBandW = 0
  let textBandBottom = 0

  const measureTextH = (tn: FlowCanvasNode, width: number): number => {
    const bodyText = tn.content ?? tn.excerpt ?? ''
    const sized = estimateTextCardSize(bodyText, width)
    // 必须传 preferDom=false 按目标新宽度 width 算高，严禁误读缩窄前旧宽度已挂载 DOM 的矮 offsetHeight
    const probe: FlowCanvasNode = { ...tn, x: 0, y: 0, w: width, h: undefined }
    const wb = measureNodeWorldBox(probe, false, { preferDom: false })
    const captionH = tn.caption?.trim() ? 26 : 0
    const estimatedH = Math.max(sized.h + captionH, Math.round(wb.maxY - wb.minY))
    const explicitH =
      typeof tn.h === 'number' && Number.isFinite(tn.h) && tn.h > 0
        ? Math.round(tn.h) + captionH
        : 0
    return Math.max(estimatedH, explicitH)
  }

  const localHeaderH = opts?.reserveHeaderTitle
    ? EDITORIAL_HEADER_TITLE_H + (opts.hasHeaderDesc ? 6 + EDITORIAL_HEADER_DESC_H : 0) + EDITORIAL_HEADER_GAP
    : 0
  const band1StartY = localHeaderH

  const hasSectionDividerBand =
    (textNodes.length > 0 && visualNodes.length > 0) ||
    useTwoDocSplitLR ||
    (vCount === 0 && textNodes.length === 2 && layoutOverride !== 'grid')
  let dividerOrientation: 'horizontal' | 'vertical' | undefined
  let visualBandBottom = band1StartY
  let contentMaxX = 0
  let splitLeftW = 0

  if (useTwoDocSplitLR) {
    // 黄金双文档宽横板：左栏（立意/设定文档）+ 竖向分割线 + 右栏（结构化分镜表），顶对齐宽横一屏看清
    dividerOrientation = 'vertical'
    const sortedDocs = [...textNodes].sort((a, b) => {
      const aTbl = a.docKind === 'table' || Boolean(a.tableData) ? 1 : 0
      const bTbl = b.docKind === 'table' || Boolean(b.tableData) ? 1 : 0
      return aTbl - bTbl
    })
    const leftDoc = sortedDocs[0]
    const rightDoc = sortedDocs[1]
    const leftNat = estimateTextCardSize(leftDoc.content ?? leftDoc.excerpt ?? '')
    const rightNat = estimateTextCardSize(rightDoc.content ?? rightDoc.excerpt ?? '')
    const leftW =
      leftDoc.docKind === 'table' || Boolean(leftDoc.tableData)
        ? Math.max(520, Math.min(820, leftNat.w))
        : Math.max(420, Math.min(540, leftNat.w))
    const rightW =
      rightDoc.docKind === 'table' || Boolean(rightDoc.tableData)
        ? Math.max(660, Math.min(1080, rightNat.w))
        : Math.max(460, Math.min(680, rightNat.w))
    const leftH = measureTextH(leftDoc, leftW)
    const rightH = measureTextH(rightDoc, rightW)
    const rightStartX = leftW + EDITORIAL_SPLIT_GAP

    localPlacements.push({
      id: leftDoc.id,
      x: 0,
      y: band1StartY,
      w: leftW,
      h: leftH,
      band: 'text',
      row: 0,
      col: 0,
    })
    localPlacements.push({
      id: rightDoc.id,
      x: rightStartX,
      y: band1StartY,
      w: rightW,
      h: rightH,
      band: 'text',
      row: 0,
      col: 1,
    })
    splitLeftW = leftW
    textBandW = rightStartX + rightW
    textBandBottom = band1StartY + Math.max(leftH, rightH)
    visualBandBottom = textBandBottom
    contentMaxX = Math.max(textBandW, opts?.reserveHeaderTitle ? 640 : 0)
  } else if (layoutMode === 'split_lr') {
    // 版式 A：左右宽横板（左栏保证不窄于 EDITORIAL_BOARD_W=1160px，兼容分镜表与设定文字板 + 独立竖向分割线 + 右栏视觉网格）
    dividerOrientation = 'vertical'
    const leftColW = Math.max(EDITORIAL_BOARD_W, Math.min(1240, maxNaturalTextW))
    splitLeftW = leftColW
    textBandW = leftColW

    let leftY = band1StartY
    textNodes.forEach((tn, idx) => {
      const estH = measureTextH(tn, leftColW)
      localPlacements.push({
        id: tn.id,
        x: 0,
        y: leftY,
        w: leftColW,
        h: estH,
        band: 'text',
        row: idx,
        col: 0,
      })
      leftY += estH + rowGap
      textBandBottom = Math.max(textBandBottom, leftY - rowGap)
    })

    const rightStartX = leftColW + EDITORIAL_SPLIT_GAP
    const row0TopHead = Math.max(
      EDITORIAL_NODE_HEAD_H,
      ...visualSlots.slice(0, visualCols).map((s) => s.topHead),
    )
    let curY = band1StartY + row0TopHead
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
          x: rightStartX + vColX[c] + slot.extraLeft,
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
              ...visualSlots
                .slice(nextRowStart, Math.min(visualNodes.length, nextRowStart + visualCols))
                .map((s) => s.topHead),
            )
          : EDITORIAL_NODE_HEAD_H
      curY += rowMaxH + nextRowTopHead + rowGap
    }
    contentMaxX = Math.max(rightStartX + visualGridW, opts?.reserveHeaderTitle ? 640 : 0)
  } else {
    // 版式 B（纯视觉横向陈列）与版式 C（上宽表/多文档 + 水平分割线 + 下宽网格）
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
        y: band1StartY,
        w: targetW,
        h: estH,
        band: 'text',
        row: 0,
        col: 0,
      })
      textBandW = targetW
      textBandBottom = band1StartY + estH
    } else if (textNodes.length >= 2) {
      const useVerticalStack = layoutOverride !== 'grid'
      const textCols = useVerticalStack ? 1 : Math.min(2, textNodes.length)
      let curY = band1StartY
      let firstDocBottom = band1StartY
      for (let rStart = 0, r = 0; rStart < textNodes.length; rStart += textCols, r++) {
        const rowSlice = textNodes.slice(rStart, rStart + textCols)
        const measured = rowSlice.map((tn) => {
          const bodyText = tn.content ?? tn.excerpt ?? ''
          const nat = estimateTextCardSize(bodyText)
          const targetW = useVerticalStack ? Math.max(EDITORIAL_BOARD_W, nat.w) : nat.w
          const h = measureTextH(tn, targetW)
          return { tn, w: targetW, h }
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
        if (r === 0) firstDocBottom = curY + rowMaxH
        const stepGap =
          useVerticalStack && vCount === 0 && textNodes.length === 2 && r === 0
            ? EDITORIAL_DIVIDER_CORRIDOR_H + 16
            : rowGap
        curY += rowMaxH + stepGap
        textBandBottom = Math.max(textBandBottom, curY - stepGap)
      }
      if (useVerticalStack && vCount === 0 && textNodes.length === 2) {
        dividerOrientation = 'horizontal'
        visualBandBottom = textBandBottom
        textBandBottom = firstDocBottom
      }
    }

    let visualStartY = band1StartY
    if (hasSectionDividerBand && visualNodes.length > 0) {
      dividerOrientation = 'horizontal'
      const row0TopHead = Math.max(
        EDITORIAL_NODE_HEAD_H,
        ...visualSlots.slice(0, visualCols).map((s) => s.topHead),
      )
      visualStartY = Math.round(textBandBottom + EDITORIAL_DIVIDER_CORRIDOR_H + row0TopHead)
    }

    if (visualNodes.length > 0) {
      visualBandBottom = visualStartY
    }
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
                ...visualSlots
                  .slice(nextRowStart, Math.min(visualNodes.length, nextRowStart + visualCols))
                  .map((s) => s.topHead),
              )
            : EDITORIAL_NODE_HEAD_H
        curY += rowMaxH + nextRowTopHead + rowGap
      }
    }
    contentMaxX = Math.max(textBandW, visualGridW, opts?.reserveHeaderTitle ? 640 : 0)
  }

  // 5. 计算整块纯托盘外包盒（与 worldGeometry.computeGroupFrameRect 完全一致）
  const contentMaxY = Math.max(textBandBottom, visualBandBottom)
  const firstVisualTopHead =
    visualSlots.length > 0
      ? Math.max(EDITORIAL_NODE_HEAD_H, ...visualSlots.slice(0, visualCols).map((s) => s.topHead))
      : EDITORIAL_NODE_HEAD_H
  const minLocalNodeTop = opts?.reserveHeaderTitle || textNodes.length > 0 ? 0 : -firstVisualTopHead
  const localEnv: WorldBox = {
    minX: -GROUP_PAD_X,
    minY: minLocalNodeTop - GROUP_PAD_TOP,
    maxX: contentMaxX + GROUP_PAD_X,
    maxY: contentMaxY + GROUP_PAD_BOT,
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
  const titlePos = opts?.reserveHeaderTitle
    ? { x: ox, y: oy, w: Math.max(360, Math.round(contentMaxX)) }
    : undefined
  const descPos =
    opts?.reserveHeaderTitle && opts?.hasHeaderDesc
      ? { x: ox, y: oy + EDITORIAL_HEADER_TITLE_H + 6, w: Math.max(360, Math.round(contentMaxX)) }
      : undefined
  const dividerRect = !hasSectionDividerBand
    ? undefined
    : dividerOrientation === 'vertical'
      ? {
          x: Math.round(ox + splitLeftW + (EDITORIAL_SPLIT_GAP - 24) / 2),
          y: Math.round(oy + band1StartY),
          w: 24,
          h: Math.max(180, Math.round(contentMaxY - band1StartY)),
        }
      : {
          x: ox,
          y: Math.round(oy + textBandBottom + Math.max(18, (EDITORIAL_DIVIDER_CORRIDOR_H - 32) / 2)),
          w: Math.max(420, Math.round(contentMaxX)),
          h: 32,
        }

  return {
    placedNodes,
    layoutMode,
    hasSectionDividerBand,
    dividerOrientation,
    dividerRect,
    titlePos,
    descPos,
    boardBounds,
    origin: { x: ox, y: oy },
    visualCols: visualNodes.length > 0 ? visualCols : 0,
    textCount: textNodes.length,
    visualCount: visualNodes.length,
  }
}

/**
 * 纯托盘分组语义分区重排（Agent 与人工 100% 同构）：
 * - ensureBoardPrimitives=true 时，在纯托盘分组 memberIds 内真实落下可点击/编辑/拖拽/删除的独立原语：
 *   自由文本标题 + 可选描述自由文本 + 独立水平分割线（两带共存时）
 * - 跳过流中途已被用户手动拖拽移走（位移 >24px）的卡片
 */
export function relayoutEditorialBoardBatch(opts: {
  nodeIds: string[]
  groupId: string | null
  origin: { x: number; y: number }
  boardTitle?: string
  explicitRename?: boolean
  boardDesc?: string
  ensureBoardPrimitives?: boolean
  layoutOverride?: EditorialLayoutOverride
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

  const userDraggedIds = new Set<string>()
  if (opts.initialPlacedCoords) {
    for (const m of members) {
      const init = opts.initialPlacedCoords[m.id]
      if (init && Math.hypot(m.x - init.x, m.y - init.y) > 24) {
        userDraggedIds.add(m.id)
      }
    }
  }

  const grp = opts.groupId ? st.groups.find((gr) => gr.id === opts.groupId) : null
  const existingGroupMemberIds = grp ? new Set(getGroupMemberIds(grp)) : new Set<string>()
  const isGroupOwnedAnn = (a: FlowCanvasAnnotation): boolean =>
    existingGroupMemberIds.has(a.id) ||
    (opts.groupId != null && (a as FlowCanvasAnnotation & { groupId?: string }).groupId === opts.groupId)
  const existingGroupAnns = st.annotations
    .filter(isGroupOwnedAnn)
    .sort((a, b) => (a.y !== b.y ? a.y - b.y : a.x - b.x))
  const existingGroupAnnIdSet = new Set(existingGroupAnns.map((a) => a.id))

  const textMemberNodes = members.filter((n) => n.kind === 'DOCUMENT')
  const minTextMemberY = textMemberNodes.length
    ? Math.min(...textMemberNodes.map((n) => n.y))
    : Infinity

  // 仅识别最顶部主标与紧随其下的首段导语；绝不把展板内部二次追加的章节标题/小节标题/横分割线当作“重复”删掉
  const existingTitleAnn = existingGroupAnns.find(
    (a) =>
      a.kind === 'text' &&
      (a.size === 'display' || a.size === 'title') &&
      (minTextMemberY === Infinity || a.y <= minTextMemberY + 24),
  )
  const existingDescAnn = existingGroupAnns.find(
    (a) =>
      a.kind === 'text' &&
      a.size === 'body' &&
      a.id !== existingTitleAnn?.id &&
      (minTextMemberY === Infinity
        ? Boolean(existingTitleAnn && a.y >= existingTitleAnn.y && a.y - existingTitleAnn.y <= 140)
        : a.y < minTextMemberY),
  )
  const existingVertDividerAnn = existingGroupAnns.find(
    (a) => a.kind === 'divider' && a.orientation === 'vertical',
  )
  const existingHorizDividerAnns = existingGroupAnns.filter(
    (a) => a.kind === 'divider' && a.orientation !== 'vertical',
  )

  const cleanTitle = (opts.boardTitle || grp?.label || '').trim()
  const cleanDesc = (opts.boardDesc || '').trim()
  const reserveHeaderTitle = Boolean(
    opts.ensureBoardPrimitives && grp && (cleanTitle || existingTitleAnn),
  )
  const hasHeaderDesc = Boolean(reserveHeaderTitle && (cleanDesc || existingDescAnn))

  const externalNodes = st.nodes.filter((n) => !memberSet.has(n.id))
  const externalGroups = st.groups.filter((gr) => gr.id !== opts.groupId)
  const externalAnns = st.annotations.filter(
    (ann) => !existingGroupMemberIds.has(ann.id) && !existingGroupAnnIdSet.has(ann.id),
  )
  const obstacles = collectCanvasObstacleBoxes(
    externalNodes,
    externalGroups,
    externalAnns,
    st.expandedIds,
    st.collapsedGroups,
  )

  const layout = computeEditorialBoardLayout(members, opts.origin, obstacles, {
    expandedIds: st.expandedIds,
    reserveHeaderTitle,
    hasHeaderDesc,
    layoutOverride: opts.layoutOverride,
  })

  const divOrientation = layout.dividerOrientation || 'horizontal'
  // 匹配与本次版式方向一致的主分区分割线；展板左侧内部小节横线保持原样归入正文流
  const existingSectionDividerAnn =
    divOrientation === 'vertical'
      ? existingVertDividerAnn
      : existingHorizDividerAnns.find((a) => a.y >= (existingTitleAnn?.y ?? -Infinity) && a.y > (minTextMemberY === Infinity ? -Infinity : minTextMemberY)) ||
        (existingHorizDividerAnns.length === 1 ? existingHorizDividerAnns[0] : undefined)

  // 提取展板左侧正文/小节标题/内部横分割线标注（如追加在分镜表下方的视觉设定板全部段落与小标题）
  const reservedHeaderOrSplitIds = new Set<string>(
    [existingTitleAnn?.id, existingDescAnn?.id, existingSectionDividerAnn?.id].filter((x): x is string => Boolean(x)),
  )
  const leftFlowAnns = existingGroupAnns.filter(
    (a) => !reservedHeaderOrSplitIds.has(a.id) && !(a.kind === 'divider' && a.orientation === 'vertical'),
  )

  const shiftDx = Math.round(layout.origin.x - Math.round(opts.origin.x))
  const shiftDy = Math.round(layout.origin.y - Math.round(opts.origin.y))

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

      const repositionedAnnIds = new Set<string>()
      let createdOrUpdatedDividerId: string | undefined = existingSectionDividerAnn?.id
      if (opts.ensureBoardPrimitives && opts.groupId && curStore.groups.some((gr) => gr.id === opts.groupId)) {
        // 1. 独立自由文本大标题（绝不误删下方小节标题，仅在明确改名或原标题为空时覆写文本）
        if (layout.titlePos && (cleanTitle || existingTitleAnn)) {
          if (existingTitleAnn) {
            const shouldRewriteText = Boolean(cleanTitle && (opts.explicitRename || !existingTitleAnn.text?.trim()))
            curStore.updateAnnotation(
              existingTitleAnn.id,
              {
                x: layout.titlePos.x,
                y: layout.titlePos.y,
                w: layout.titlePos.w,
                size: 'display',
                bold: true,
                ...(shouldRewriteText ? { text: cleanTitle } : {}),
              },
              { skipUndo: true },
            )
            repositionedAnnIds.add(existingTitleAnn.id)
          } else if (cleanTitle) {
            const titleId = curStore.addAnnotation(
              {
                kind: 'text',
                x: layout.titlePos.x,
                y: layout.titlePos.y,
                w: layout.titlePos.w,
                text: cleanTitle,
                size: 'display',
                bold: true,
                tone: 'primary',
              },
              { skipUndo: true },
            )
            curStore.moveNodeToGroup(titleId, opts.groupId, { skipUndo: true })
          }
        }

        // 2. 可选独立自由文本描述
        if (layout.descPos && (cleanDesc || existingDescAnn)) {
          if (existingDescAnn) {
            curStore.updateAnnotation(
              existingDescAnn.id,
              { x: layout.descPos.x, y: layout.descPos.y, w: layout.descPos.w },
              { skipUndo: true },
            )
            repositionedAnnIds.add(existingDescAnn.id)
          } else if (cleanDesc) {
            const descId = curStore.addAnnotation(
              {
                kind: 'text',
                x: layout.descPos.x,
                y: layout.descPos.y,
                w: layout.descPos.w,
                text: cleanDesc,
                size: 'body',
                bold: false,
                tone: 'subtle',
              },
              { skipUndo: true },
            )
            curStore.moveNodeToGroup(descId, opts.groupId, { skipUndo: true })
          }
        }

        // 3. 两带共存时的真实独立分割线原语（左右版式为竖线，上下版式为横线；绝不误删内部小节横线）
        if (layout.dividerRect) {
          if (existingSectionDividerAnn) {
            curStore.updateAnnotation(
              existingSectionDividerAnn.id,
              {
                x: layout.dividerRect.x,
                y: layout.dividerRect.y,
                w: layout.dividerRect.w,
                h: layout.dividerRect.h,
                orientation: divOrientation,
              },
              { skipUndo: true },
            )
            repositionedAnnIds.add(existingSectionDividerAnn.id)
            createdOrUpdatedDividerId = existingSectionDividerAnn.id
          } else {
            const divId = curStore.addAnnotation(
              {
                kind: 'divider',
                x: layout.dividerRect.x,
                y: layout.dividerRect.y,
                w: layout.dividerRect.w,
                h: layout.dividerRect.h,
                orientation: divOrientation,
                weight: 3,
                tone: 'primary',
              },
              { skipUndo: true },
            )
            curStore.moveNodeToGroup(divId, opts.groupId, { skipUndo: true })
            createdOrUpdatedDividerId = divId
          }
        }
      }

      // 4. 完整重排展板文本栏内的所有小节标题、正文段落与内部横线（严禁越过竖分割线或与下方视觉网格重叠）
      if (leftFlowAnns.length > 0) {
        const textPlaced = layout.placedNodes.filter((p) => p.band === 'text')
        const textColX = layout.origin.x
        const textColW =
          textPlaced.length > 0 && textPlaced[0].w
            ? Math.round(textPlaced[0].w)
            : EDITORIAL_BOARD_W
        const baseTextBottom = textPlaced.length
          ? Math.max(
              ...textPlaced.map((p) => {
                const live = useCanvasGraphStore.getState().nodes.find((n) => n.id === p.id)
                if (live) {
                  const wb = measureNodeWorldBox(live, false, { preferDom: true, includeExternalHeader: false })
                  return Math.round(wb.maxY)
                }
                return Math.round(p.y + p.h)
              }),
            )
          : layout.descPos
            ? layout.descPos.y + EDITORIAL_HEADER_DESC_H
            : layout.titlePos
              ? layout.titlePos.y + EDITORIAL_HEADER_TITLE_H
              : layout.origin.y

        let curY = baseTextBottom + 28
        let prevKind: string | null = 'table'
        for (const ann of leftFlowAnns) {
          const topGap =
            prevKind === 'table'
              ? 0
              : ann.kind === 'divider'
                ? 20
                : ann.size === 'display'
                  ? 28
                  : ann.size === 'title'
                    ? 22
                    : prevKind === 'display' || prevKind === 'title'
                      ? 10
                      : 14
          const targetY = Math.round(curY + topGap)
          curStore.updateAnnotation(
            ann.id,
            { x: textColX, y: targetY, w: textColW },
            { skipUndo: true },
          )
          repositionedAnnIds.add(ann.id)
          const updatedAnn = useCanvasGraphStore.getState().annotations.find((a) => a.id === ann.id) || {
            ...ann,
            x: textColX,
            y: targetY,
            w: textColW,
          }
          const ab = measureAnnotationWorldBox(updatedAnn, true)
          curY = Math.round(targetY + Math.max(24, ab.maxY - ab.minY))
          prevKind = ann.kind === 'divider' ? 'divider' : ann.size || 'body'
        }

        const leftColumnBottomY = curY
        if (layout.layoutMode === 'split_lr' && createdOrUpdatedDividerId && layout.dividerRect) {
          const neededDivH = Math.max(layout.dividerRect.h, Math.round(leftColumnBottomY - layout.dividerRect.y + 16))
          curStore.updateAnnotation(
            createdOrUpdatedDividerId,
            { h: neededDivH },
            { skipUndo: true },
          )
        } else if (layout.layoutMode === 'stacked' && leftColumnBottomY > baseTextBottom) {
          const extraShiftY = Math.round(leftColumnBottomY - baseTextBottom)
          if (createdOrUpdatedDividerId && layout.dividerRect) {
            curStore.updateAnnotation(
              createdOrUpdatedDividerId,
              { y: Math.round(layout.dividerRect.y + extraShiftY) },
              { skipUndo: true },
            )
          }
          for (const item of layout.placedNodes) {
            if (item.band !== 'visual' || userDraggedIds.has(item.id)) continue
            curStore.updateNode(item.id, { y: Math.round(item.y + extraShiftY) }, { skipUndo: true })
          }
        }
      }

      // 展板因避障整体平移 (shiftDx, shiftDy) 时，其余归属本组的标注同步平移，杜绝遗留孤儿标注拉爆外框
      if ((shiftDx !== 0 || shiftDy !== 0) && existingGroupAnns.length > 0) {
        for (const ann of existingGroupAnns) {
          if (repositionedAnnIds.has(ann.id)) continue
          curStore.updateAnnotation(
            ann.id,
            { x: Math.round(ann.x + shiftDx), y: Math.round(ann.y + shiftDy) },
            { skipUndo: true },
          )
        }
      }
    },
    { skipUndo: opts.skipUndo !== false },
  )

  return {
    placedNodes: layout.placedNodes,
    boardBounds: layout.boardBounds,
  }
}

/**
 * 节点删除后自动紧缩所属托盘分组（消除“删旧建新”或批量删卡造成的中间大面积留白与空洞）：
 * - 含竖分割线的左文右图/右视频宽板：按原有列序将剩余右侧列向左紧贴竖线收拢（同步避让组外节点），若右侧已空则清理孤立竖线；
 * - 无竖分割线的单栏/多列托盘：按列向左紧缩并清理过宽空白列距。
 */
export function compactGroupAfterNodeDeletion(groupId: string): void {
  const st = useCanvasGraphStore.getState()
  const grp = st.groups.find((gr) => gr.id === groupId)
  if (!grp || st.collapsedGroups[grp.id]) return

  const memberIdSet = new Set(getGroupMemberIds(grp))
  const grpNodes = grp.nodeIds
    .map((id) => st.nodes.find((n) => n.id === id))
    .filter((n): n is FlowCanvasNode => Boolean(n))
  const grpAnns = st.annotations.filter((a) => memberIdSet.has(a.id))

  const vertDivs = grpAnns
    .filter((a) => a.kind === 'divider' && a.orientation === 'vertical')
    .sort((a, b) => a.x - b.x)
  const mainVertDiv = vertDivs[0]

  // 收集组外障碍物，避免左移紧缩时撞上用户放在托盘旁边的独立节点（如散落锚点卡）
  const externalBoxes: WorldBox[] = st.nodes
    .filter((n) => !memberIdSet.has(n.id))
    .map((n) => measureNodeWorldBox(n, st.expandedIds.includes(n.id)))

  const shiftColumnsLeftCleanly = (
    targetNodes: FlowCanvasNode[],
    startX: number,
  ): { maxY: number; movedCount: number } => {
    if (!targetNodes.length) return { maxY: 0, movedCount: 0 }

    // 按 x 近似聚类为列（容差 80px），保持用户/模型既有列内顺序
    const cols: { anchorX: number; nodes: FlowCanvasNode[] }[] = []
    for (const n of [...targetNodes].sort((a, b) => a.x - b.x || a.y - b.y)) {
      const hit = cols.find((c) => Math.abs(c.anchorX - n.x) <= 80)
      if (hit) hit.nodes.push(n)
      else cols.push({ anchorX: n.x, nodes: [n] })
    }

    let curX = Math.round(startX)
    let maxY = 0
    const updates: Array<{ id: string; x: number; y: number }> = []

    for (let ci = 0; ci < cols.length; ci++) {
      const col = cols[ci]
      col.nodes.sort((a, b) => a.y - b.y)
      const colBoxes = col.nodes.map((n) => ({
        node: n,
        box: measureNodeWorldBox(n, st.expandedIds.includes(n.id)),
      }))
      const colMinX = Math.min(...colBoxes.map((b) => b.box.minX))
      const colMaxW = Math.max(...colBoxes.map((b) => Math.round(b.box.maxX - b.box.minX)))
      const colMinY = Math.min(...colBoxes.map((b) => b.box.minY))
      const colMaxY = Math.max(...colBoxes.map((b) => b.box.maxY))

      // 首列若本身已经贴近 startX（偏差 <= 40px），保留其原始 x 以免微抖
      let targetX = ci === 0 && Math.abs(colMinX - curX) <= 40 ? Math.round(colMinX) : curX

      // 避障：若拟左移落位与组外节点重叠，向右让过障碍物
      for (let guard = 0; guard < 10; guard++) {
        const probe: WorldBox = {
          minX: targetX,
          minY: colMinY,
          maxX: targetX + colMaxW,
          maxY: colMaxY,
        }
        const hitObs = externalBoxes.find((obs) => worldBoxesOverlap(probe, obs, 16))
        if (!hitObs) break
        // 若本身就在该障碍物同列下方（未重叠），不会命中；命中则避让到障碍物右侧
        targetX = Math.round(hitObs.maxX + EDITORIAL_COL_GAP)
      }

      const dx = Math.round(targetX - colMinX)
      for (const { node, box } of colBoxes) {
        const nx = Math.round(node.x + dx)
        const ny = Math.round(node.y)
        if (nx !== node.x || ny !== node.y) {
          updates.push({ id: node.id, x: nx, y: ny })
        }
        maxY = Math.max(maxY, Math.round(box.maxY))
      }

      curX = Math.round(targetX + colMaxW + EDITORIAL_COL_GAP)
    }

    if (updates.length) {
      const curStore = useCanvasGraphStore.getState()
      for (const u of updates) {
        curStore.updateNode(u.id, { x: u.x, y: u.y }, { skipUndo: true })
      }
    }
    return { maxY, movedCount: updates.length }
  }

  st.runTransaction(
    () => {
      const curStore = useCanvasGraphStore.getState()
      if (mainVertDiv) {
        const divX = Math.round(mainVertDiv.x)
        const divW = mainVertDiv.w || 24
        const rightOriginX = divX + divW + 36
        const rightNodes = grpNodes.filter((n) => n.x >= divX)

        if (rightNodes.length === 0) {
          // 右侧卡片已全部删空：移除孤立竖分割线，让托盘紧缩回左侧展板宽度
          for (const vd of vertDivs) {
            curStore.deleteAnnotation(vd.id, { skipUndo: true })
          }
          return
        }

        const { maxY: rightMaxY } = shiftColumnsLeftCleanly(rightNodes, rightOriginX)
        const leftNodes = grpNodes.filter((n) => n.x < divX)
        const leftAnns = grpAnns.filter((a) => a.id !== mainVertDiv.id && a.x < divX)
        const leftMaxY = Math.max(
          0,
          ...leftNodes.map((n) => measureNodeWorldBox(n, st.expandedIds.includes(n.id)).maxY),
          ...leftAnns.map((a) => measureAnnotationWorldBox(a, false).maxY),
        )
        const targetDivH = Math.max(
          240,
          Math.round(Math.max(leftMaxY, rightMaxY) - mainVertDiv.y + 12),
        )
        if (Math.abs((mainVertDiv.h || 0) - targetDivH) > 24) {
          curStore.updateAnnotation(mainVertDiv.id, { h: targetDivH }, { skipUndo: true })
        }
      } else if (grpNodes.length >= 2) {
        // 无竖分割线的多列视觉托盘：从左侧起点向右紧缩剩余列
        const visualOnly = grpNodes.every((n) => n.kind !== 'DOCUMENT')
        if (visualOnly) {
          const minX = Math.min(...grpNodes.map((n) => n.x))
          shiftColumnsLeftCleanly(grpNodes, minX)
        }
      }
    },
    { skipUndo: true },
  )
}
