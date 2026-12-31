import { isProcessTool } from '../../workspace/atomicTools'
import { isMediaGenTool, mediaAspect } from '../../workspace/mediaRatios'
import type {
  FlowCanvasAnnotation,
  FlowCanvasGroup,
  FlowCanvasNode,
} from '../types'
import { computeTableColumnMetrics, tryParseMarkdownTableData } from './tableDataUtils'

/**
 * 画布世界坐标系单一几何真源（零循环依赖 · 展开栏零碰撞面积版）：
 * - 严格禁止 import canvasGraphStore、Zustand 或任何 React 组件
 * - 展开栏/参数栏/左工具轨已彻底脱离世界空间挂载到屏幕空间 Portal 浮层，
 *   因此 estimateNodeBox / measureNodeWorldBox 永久返回 extraLeft/Right/Top/Bottom = 0
 * - 分组退回纯空间托盘单层扁平容器（memberIds 平权纳入节点 + 自由文本 + 分割线），零寄生副标题/bold_rule/假分割线
 */

export interface WorldBox {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

export interface GroupFrameRect {
  x: number
  y: number
  w: number
  h: number
  count: number
}

export interface NodeBoxEstimate {
  w: number
  h: number
  extraLeft: number
  extraRight: number
  extraTop: number
  extraBottom: number
}

export type NodeBoxInput = Pick<FlowCanvasNode, 'type' | 'kind'> &
  Partial<
    Pick<
      FlowCanvasNode,
      | 'id'
      | 'toolId'
      | 'content'
      | 'excerpt'
      | 'docKind'
      | 'tableData'
      | 'w'
      | 'h'
      | 'isInspiration'
      | 'caption'
      | 'outputUrl'
      | 'draft'
    >
  > & {
    params?: { ratio?: string } | null
  }

export interface MeasureNodeWorldBoxOptions {
  includeExternalHeader?: boolean
  preferDom?: boolean
}

/** 自动高度文档/表格卡上限（px），与 CSS `.fc-text-card:not(.is-sized)` 严格锁齐 */
export const MAX_AUTO_TEXT_CARD_H = 720

export const NODE_EXTERNAL_HEAD_H = 28
export const NODE_CAPTION_H = 26
export const VIDEO_SCRUBBER_H = 0

/** 恒定面积定律：各比例媒体节点默认/最小/最大面积保持视觉协调（消除 16:9 偏小、9:16 过高失衡） */
export const MEDIA_DEFAULT_AREA = 160_000 // ≈ 400×400 (1:1) / 533×300 (16:9) / 300×533 (9:16)
export const MEDIA_MIN_AREA = 62_500      // ≈ 250×250 (1:1) / 333×188 (16:9) / 188×333 (9:16)
export const MEDIA_MAX_AREA = 960_000     // ≈ 980×980 (1:1) / 1306×735 (16:9) / 735×1306 (9:16)

export function computeAspectBalancedBounds(aspect: number): {
  defaultW: number
  minW: number
  maxW: number
} {
  const safeR = Math.max(0.32, Math.min(3.2, Number.isFinite(aspect) && aspect > 0 ? aspect : 16 / 9))
  return {
    defaultW: Math.round(Math.sqrt(MEDIA_DEFAULT_AREA * safeR)),
    minW: Math.round(Math.sqrt(MEDIA_MIN_AREA * safeR)),
    maxW: Math.round(Math.sqrt(MEDIA_MAX_AREA * safeR)),
  }
}
export const HEADER_BAR_H = 68

/** 纯空间托盘统一留白（Luma 海报级宽裕四边留白） */
export const GROUP_PAD_X = 44
export const GROUP_PAD_TOP = 44
export const GROUP_PAD_BOT = 44
export const GROUP_BAR_OVERHANG_H = 20

export function getMaxAutoTextCardHeight(): number {
  const vh = typeof window !== 'undefined' && window.innerHeight > 0 ? window.innerHeight : 900
  return Math.min(MAX_AUTO_TEXT_CARD_H, Math.max(360, Math.round(vh * 0.8)))
}

/** 获取单层分组的统一平权成员 ID 列表（优先 memberIds，兼容旧快照 nodeIds） */
export function getGroupMemberIds(group: Pick<FlowCanvasGroup, 'nodeIds' | 'memberIds'>): string[] {
  if (Array.isArray(group.memberIds) && group.memberIds.length > 0) {
    return group.memberIds
  }
  return Array.isArray(group.nodeIds) ? group.nodeIds : []
}

function visualTextWidthPx(line: string, cjkPx = 14, asciiPx = 8.2): number {
  let px = 0
  for (let i = 0; i < line.length; i++) {
    const code = line.charCodeAt(i)
    px += code > 0x2e7f ? cjkPx : asciiPx
  }
  return px
}

function splitMarkdownTableCells(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '')
  const cells: string[] = []
  let cur = ''
  let inCode = false
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i]
    if (ch === '\\' && i + 1 < trimmed.length) {
      cur += trimmed[i + 1]
      i++
      continue
    }
    if (ch === '`') {
      inCode = !inCode
      cur += ch
      continue
    }
    if (ch === '|' && !inCode) {
      cells.push(cur.trim())
      cur = ''
      continue
    }
    cur += ch
  }
  cells.push(cur.trim())
  return cells
}

const MD_TABLE_SEP_RE = /^\s*\|?\s*:?-{1,}:?\s*(?:\|\s*:?-{1,}:?\s*)+\|?\s*$/

/**
 * 按正文与表格结构估算文档/表格卡初始宽高（单一真源）：
 */
export function estimateTextCardSize(content: string, preferredW?: number): { w: number; h: number } {
  const text = (content || '').trim()
  const maxAutoH = getMaxAutoTextCardHeight()
  const forcedW =
    typeof preferredW === 'number' && Number.isFinite(preferredW) && preferredW > 0
      ? Math.max(240, Math.round(preferredW))
      : 0
  if (!text) return { w: forcedW || 360, h: 200 }

  const rawLines = text.split(/\r?\n/)
  const tableRowIndices = new Set<number>()
  const tableSepIndices = new Set<number>()
  let maxTableCols = 0

  for (let i = 0; i < rawLines.length - 1; i++) {
    const header = rawLines[i]
    const sep = rawLines[i + 1]
    if (header.includes('|') && MD_TABLE_SEP_RE.test(sep)) {
      const colCount = Math.max(2, splitMarkdownTableCells(header).length)
      maxTableCols = Math.max(maxTableCols, colCount)
      tableRowIndices.add(i)
      tableSepIndices.add(i + 1)
      let j = i + 2
      while (j < rawLines.length && rawLines[j].trim().length > 0 && rawLines[j].includes('|')) {
        maxTableCols = Math.max(maxTableCols, splitMarkdownTableCells(rawLines[j]).length)
        tableRowIndices.add(j)
        j++
      }
      i = j - 1
    }
  }

  const parsedTable = tryParseMarkdownTableData(text)
  if (parsedTable) {
    const metrics = computeTableColumnMetrics(parsedTable)
    const w = forcedW || metrics.naturalCardW
    const maxTableH = Math.min(maxAutoH, 720)
    return { w, h: Math.min(maxTableH, Math.max(200, metrics.estimatedContentH)) }
  }

  const hasTable = maxTableCols >= 2
  const len = text.length
  const w =
    forcedW ||
    (hasTable
      ? Math.min(1160, Math.max(720, maxTableCols * 200))
      : len > 600
        ? 620
        : len > 150
          ? 520
          : 420)

  const innerW = Math.max(200, w - 60)
  let bodyH = 0
  for (let i = 0; i < rawLines.length; i++) {
    if (tableSepIndices.has(i)) continue
    const line = rawLines[i]
    if (tableRowIndices.has(i)) {
      const cells = splitMarkdownTableCells(line)
      const cols = Math.max(2, cells.length)
      const colInnerW = Math.max(64, (innerW - cols * 2) / cols - 28)
      let maxCellLines = 1
      for (const cell of cells) {
        const cleanCell = cell.replace(/\*\*|__|`/g, '')
        const cw = visualTextWidthPx(cleanCell, 15.5, 8.6)
        maxCellLines = Math.max(maxCellLines, Math.ceil(cw / colInnerW))
      }
      bodyH += maxCellLines * 24 + 24
      continue
    }
    const trimmed = line.trim()
    if (!trimmed) {
      bodyH += 13
      continue
    }
    if (/^#{1,4}\s+/.test(trimmed)) {
      const level = trimmed.match(/^(#{1,4})/)?.[1].length || 2
      const headingText = trimmed.replace(/^#{1,4}\s+/, '')
      const hCjk = level === 1 ? 26 : level === 2 ? 20 : 17
      const hLine = level === 1 ? 34 : level === 2 ? 28 : 25
      const hLines = Math.max(1, Math.ceil(visualTextWidthPx(headingText, hCjk, hCjk * 0.58) / innerW))
      bodyH += hLines * hLine + 14
      continue
    }
    const cleanLine = trimmed.replace(/\*\*|__|`/g, '')
    const lineCount = Math.max(1, Math.ceil(visualTextWidthPx(cleanLine, 16.5, 9.2) / innerW))
    bodyH += lineCount * 27.5 + 5
  }

  const estH = Math.round(56 + bodyH)
  return { w, h: Math.min(maxAutoH, Math.max(200, estH)) }
}

function hasExternalSourceCaption(node: NodeBoxInput): boolean {
  return (
    node.type !== 'tool' &&
    node.kind !== 'DOCUMENT' &&
    node.kind !== 'AUDIO' &&
    Boolean(node.caption?.trim())
  )
}

/**
 * 纯函数估算节点本体尺寸（零 DOM 依赖、展开栏永久零碰撞面积：extra* 全为 0）
 */
export function estimateNodeBox(node: NodeBoxInput, _expanded = false): NodeBoxEstimate {
  const captionH = hasExternalSourceCaption(node) ? NODE_CAPTION_H : 0
  const isProc = isProcessTool(node.toolId)
  const scrubberH = node.kind === 'VIDEO' && Boolean(node.outputUrl) && !isProc ? VIDEO_SCRUBBER_H : 0

  if (node.kind === 'DOCUMENT') {
    if (node.docKind === 'table' && node.tableData) {
      const metrics = computeTableColumnMetrics(node.tableData)
      const w = node.w && node.w > 0 ? node.w : metrics.naturalCardW
      const maxTableH = Math.min(getMaxAutoTextCardHeight(), 720)
      const estH = Math.min(maxTableH, Math.max(200, metrics.estimatedContentH))
      const baseH = node.h && node.h > 0 ? node.h : estH
      return { w, h: baseH + captionH, extraLeft: 0, extraRight: 0, extraTop: 0, extraBottom: 0 }
    }
    const smart = estimateTextCardSize(node.content ?? node.excerpt ?? '', node.w)
    const w = node.w && node.w > 0 ? node.w : smart.w
    const baseH = node.h && node.h > 0 ? node.h : smart.h
    return { w, h: baseH + captionH, extraLeft: 0, extraRight: 0, extraTop: 0, extraBottom: 0 }
  }

  if (node.type === 'tool') {
    if (isProc) {
      const aspect = node.params?.ratio ? Math.max(0.2, mediaAspect(node.params.ratio)) : 16 / 9
      const w = node.w || computeAspectBalancedBounds(aspect).defaultW
      const baseH = node.h && node.h > 0 ? node.h : Math.round(w / aspect) + 2
      return { w, h: baseH + captionH + scrubberH, extraLeft: 0, extraRight: 0, extraTop: 0, extraBottom: 0 }
    }
    if (node.kind === 'AUDIO') {
      const w = node.w || 412
      const baseH = node.h && node.h > 0 ? node.h : 200
      return { w, h: baseH + captionH, extraLeft: 0, extraRight: 0, extraTop: 0, extraBottom: 0 }
    }
    const aspect = isMediaGenTool(node.toolId) ? Math.max(0.2, mediaAspect(node.params?.ratio)) : 16 / 9
    const w = node.w || computeAspectBalancedBounds(aspect).defaultW
    const baseH = node.h && node.h > 0 ? node.h : Math.round(w / aspect) + 2
    return { w, h: baseH + scrubberH + captionH, extraLeft: 0, extraRight: 0, extraTop: 0, extraBottom: 0 }
  }

  if (node.kind === 'AUDIO') {
    const w = node.w || (node.isInspiration || node.draft ? 340 : 380)
    const baseH = node.h && node.h > 0 ? node.h : node.outputUrl ? 148 : Math.round((w * 9) / 16) + 2
    return { w, h: baseH + captionH, extraLeft: 0, extraRight: 0, extraTop: 0, extraBottom: 0 }
  }
  const aspect = node.params?.ratio ? Math.max(0.2, mediaAspect(node.params.ratio)) : 16 / 9
  const w = node.w || computeAspectBalancedBounds(aspect).defaultW
  const baseH = node.h && node.h > 0 ? node.h : Math.round(w / aspect) + 2
  return { w, h: baseH + scrubberH + captionH, extraLeft: 0, extraRight: 0, extraTop: 0, extraBottom: 0 }
}

/**
 * 测量单个节点本体在世界坐标系中的精确包围盒（展开面板为屏幕空间 Portal 浮层，永久零外扩！）
 */
export function measureNodeWorldBox(
  node: FlowCanvasNode,
  _expanded = false,
  preferDomOrOpts: boolean | MeasureNodeWorldBoxOptions = true,
  includeExternalHeaderArg = true,
): WorldBox {
  const preferDom =
    typeof preferDomOrOpts === 'object' && preferDomOrOpts !== null
      ? (preferDomOrOpts.preferDom ?? true)
      : preferDomOrOpts
  const includeExternalHeader =
    typeof preferDomOrOpts === 'object' && preferDomOrOpts !== null
      ? (preferDomOrOpts.includeExternalHeader ?? true)
      : includeExternalHeaderArg

  const est = estimateNodeBox(node, false)
  let w = est.w
  let h = est.h

  if (preferDom && typeof document !== 'undefined') {
    const domEl = document.getElementById(`fcnode_${node.id}`)
    if (domEl && domEl.offsetWidth > 0 && domEl.offsetHeight > 0) {
      w = domEl.offsetWidth
      h = domEl.offsetHeight
      if (node.type !== 'tool') {
        const captionEl = domEl.querySelector<HTMLElement>('.fc-node-caption')
        if (captionEl && captionEl.offsetHeight > 0) {
          h = Math.max(h, captionEl.offsetTop + captionEl.offsetHeight)
        }
      }
    }
  }

  const headH = includeExternalHeader && !hasExternalSourceCaption(node) ? NODE_EXTERNAL_HEAD_H : 0
  return {
    minX: node.x,
    minY: node.y - headH,
    maxX: node.x + w,
    maxY: node.y + h,
  }
}

/** 测量单个独立平面标注（自由文本 / 水平或垂直分割线）在世界坐标系中的精确包围盒 */
export function measureAnnotationWorldBox(ann: FlowCanvasAnnotation, preferDom = true): WorldBox {
  if (preferDom && typeof document !== 'undefined') {
    const el = document.getElementById(`fcann_${ann.id}`)
    if (el && el.offsetWidth > 0 && el.offsetHeight > 0) {
      let minX = ann.x
      let maxX = ann.x + el.offsetWidth
      if (ann.kind === 'divider' && ann.orientation === 'vertical') {
        const lbl = el.querySelector<HTMLElement>('.fc-ann-label.is-vertical, .fc-ann-label-input.is-vertical')
        if (lbl && lbl.offsetWidth > el.offsetWidth) {
          const extraHalf = Math.ceil((lbl.offsetWidth - el.offsetWidth) / 2)
          minX -= extraHalf
          maxX += extraHalf
        }
      }
      return {
        minX,
        minY: ann.y,
        maxX,
        maxY: ann.y + el.offsetHeight,
      }
    }
  }

  if (ann.kind === 'divider') {
    const isVert = ann.orientation === 'vertical'
    if (isVert) {
      const h = Math.max(60, ann.h || 260)
      const labelW = ann.label ? Math.max(24, ann.label.length * 13 + 22) : 24
      const halfExtra = Math.max(0, Math.ceil((labelW - 24) / 2))
      return {
        minX: ann.x - halfExtra,
        minY: ann.y,
        maxX: ann.x + 24 + halfExtra,
        maxY: ann.y + h,
      }
    }
    const w = Math.max(80, ann.w || 480)
    return {
      minX: ann.x,
      minY: ann.y,
      maxX: ann.x + w,
      maxY: ann.y + 24,
    }
  }

  const w = Math.max(120, ann.w || 360)
  const size = ann.size || 'title'
  const fontSize = size === 'display' ? 44 : size === 'title' ? 28 : size === 'body' ? 18 : 14
  const lineH = size === 'display' ? 52 : size === 'title' ? 36 : size === 'body' ? 30 : 21
  const usableW = Math.max(80, w - 16)
  const textLines = (ann.text || '标题')
    .split(/\r?\n/)
    .reduce((sum, ln) => {
      const clean = ln.replace(/\*\*/g, '')
      const px = visualTextWidthPx(clean, fontSize * 1.02, fontSize * 0.58)
      return sum + Math.max(1, Math.ceil(Math.max(fontSize, px) / usableW))
    }, 0)
  const h = Math.max(lineH + 12, textLines * lineH + 12)
  return {
    minX: ann.x,
    minY: ann.y,
    maxX: ann.x + w,
    maxY: ann.y + h,
  }
}

export interface GeometryLookupCache {
  nodeById: Map<string, FlowCanvasNode>
  annById: Map<string, FlowCanvasAnnotation>
  expandedSet: Set<string>
}

function buildGeometryLookupCache(
  nodes: FlowCanvasNode[],
  expandedIds: string[],
  annotations?: FlowCanvasAnnotation[],
): GeometryLookupCache {
  const nodeById = new Map<string, FlowCanvasNode>()
  for (const n of nodes) nodeById.set(n.id, n)
  const annById = new Map<string, FlowCanvasAnnotation>()
  if (annotations?.length) {
    for (const a of annotations) annById.set(a.id, a)
  }
  return {
    nodeById,
    annById,
    expandedSet: new Set(expandedIds),
  }
}

/**
 * 计算纯空间托盘单层分组在世界坐标系中的精确外框（严格 O(N) 预构建索引）：
 * 平权纳入 memberIds 中所有节点与自由文本/分割线标注（只要有任意 1 名成员即成框）。
 */
export function computeGroupFrameRect(
  memberIds: string[],
  nodes: FlowCanvasNode[],
  expandedIds: string[],
  annotations?: FlowCanvasAnnotation[],
  lookup?: GeometryLookupCache,
): GroupFrameRect | null {
  if (!memberIds.length) return null
  const memberIdSet = new Set(memberIds)
  const expandedSet = lookup ? lookup.expandedSet : expandedIds.length ? new Set(expandedIds) : null
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  let count = 0

  if (lookup) {
    for (const id of memberIdSet) {
      const m = lookup.nodeById.get(id)
      if (m) {
        const box = measureNodeWorldBox(m, Boolean(expandedSet?.has(m.id)), {
          preferDom: true,
          includeExternalHeader: false,
        })
        minX = Math.min(minX, box.minX)
        minY = Math.min(minY, box.minY)
        maxX = Math.max(maxX, box.maxX)
        maxY = Math.max(maxY, box.maxY)
        count++
        continue
      }
      const ann = lookup.annById.get(id)
      if (ann) {
        const aBox = measureAnnotationWorldBox(ann)
        minX = Math.min(minX, aBox.minX)
        minY = Math.min(minY, aBox.minY)
        maxX = Math.max(maxX, aBox.maxX)
        maxY = Math.max(maxY, aBox.maxY)
        count++
      }
    }
  } else {
    const nodeById = new Map<string, FlowCanvasNode>()
    for (const m of nodes) nodeById.set(m.id, m)
    const annById = annotations?.length ? new Map<string, FlowCanvasAnnotation>() : null
    if (annById && annotations) {
      for (const ann of annotations) annById.set(ann.id, ann)
    }

    for (const id of memberIdSet) {
      const m = nodeById.get(id)
      if (m) {
        const box = measureNodeWorldBox(m, Boolean(expandedSet?.has(m.id)), {
          preferDom: true,
          includeExternalHeader: false,
        })
        minX = Math.min(minX, box.minX)
        minY = Math.min(minY, box.minY)
        maxX = Math.max(maxX, box.maxX)
        maxY = Math.max(maxY, box.maxY)
        count++
        continue
      }
      const ann = annById?.get(id)
      if (ann) {
        const aBox = measureAnnotationWorldBox(ann)
        minX = Math.min(minX, aBox.minX)
        minY = Math.min(minY, aBox.minY)
        maxX = Math.max(maxX, aBox.maxX)
        maxY = Math.max(maxY, aBox.maxY)
        count++
      }
    }
  }

  if (count === 0 || !Number.isFinite(minX)) return null

  return {
    x: minX - GROUP_PAD_X,
    y: minY - GROUP_PAD_TOP,
    w: maxX - minX + GROUP_PAD_X * 2,
    h: maxY - minY + GROUP_PAD_TOP + GROUP_PAD_BOT,
    count,
  }
}

/** 计算纯托盘分组聚焦包围盒（包含左上角极简外探框名条 20px） */
export function measureGroupWorldBox(
  group: FlowCanvasGroup,
  nodes: FlowCanvasNode[],
  expandedIds: string[],
  annotations?: FlowCanvasAnnotation[],
  lookup?: GeometryLookupCache,
): WorldBox | null {
  const rect = computeGroupFrameRect(getGroupMemberIds(group), nodes, expandedIds, annotations, lookup)
  if (!rect) return null
  return {
    minX: rect.x,
    minY: rect.y - GROUP_BAR_OVERHANG_H,
    maxX: rect.x + rect.w,
    maxY: rect.y + rect.h,
  }
}

function mergeBox(acc: WorldBox, next: WorldBox): void {
  acc.minX = Math.min(acc.minX, next.minX)
  acc.minY = Math.min(acc.minY, next.minY)
  acc.maxX = Math.max(acc.maxX, next.maxX)
  acc.maxY = Math.max(acc.maxY, next.maxY)
}

export function measureCollapsedGroupPillBox(
  group: FlowCanvasGroup,
  allNodes: FlowCanvasNode[],
  expandedIds: string[],
  annotations?: FlowCanvasAnnotation[],
  lookup?: GeometryLookupCache,
): WorldBox | null {
  const rect = computeGroupFrameRect(getGroupMemberIds(group), allNodes, expandedIds, annotations, lookup)
  if (!rect) return null
  let pillW = Math.max(220, (group.label || '').length * 14 + 68)
  let pillH = 46
  if (typeof document !== 'undefined') {
    const pillEl = document.getElementById(`fcgrp_col_${group.id}`)
    if (pillEl && pillEl.offsetWidth > 0 && pillEl.offsetHeight > 0) {
      pillW = pillEl.offsetWidth
      pillH = pillEl.offsetHeight
    }
  }
  return {
    minX: rect.x,
    minY: rect.y,
    maxX: rect.x + pillW,
    maxY: rect.y + pillH,
  }
}

/** 全画布场景世界包围盒单一真源（严格 O(N) 索引扫掠，兼容折叠分组胶囊与平权标注） */
export function measureSceneWorldBox(
  nodes: FlowCanvasNode[],
  groups: FlowCanvasGroup[],
  annotations: FlowCanvasAnnotation[],
  expandedIds: string[],
  collapsedGroups?: Record<string, boolean>,
): WorldBox | null {
  const acc: WorldBox = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }
  const lookup = buildGeometryLookupCache(nodes, expandedIds, annotations)

  const hiddenByCollapse = new Set<string>()
  for (const g of groups) {
    if (collapsedGroups?.[g.id]) {
      for (const id of getGroupMemberIds(g)) hiddenByCollapse.add(id)
    }
  }

  for (const n of nodes) {
    if (hiddenByCollapse.has(n.id)) continue
    mergeBox(acc, measureNodeWorldBox(n, lookup.expandedSet.has(n.id), true))
  }

  for (const g of groups) {
    if (collapsedGroups?.[g.id]) {
      const pillBox = measureCollapsedGroupPillBox(g, nodes, expandedIds, annotations, lookup)
      if (pillBox) mergeBox(acc, pillBox)
    } else {
      const gBox = measureGroupWorldBox(g, nodes, expandedIds, annotations, lookup)
      if (gBox) mergeBox(acc, gBox)
    }
  }

  for (const ann of annotations) {
    if (hiddenByCollapse.has(ann.id)) continue
    mergeBox(acc, measureAnnotationWorldBox(ann))
  }

  if (!Number.isFinite(acc.minX)) return null
  return acc
}

/** 合并一组目标节点（及可选已折叠分组胶囊）的世界包围盒 */
export function measureNodesWorldBox(
  targets: FlowCanvasNode[],
  expandedIds: string[],
  collapsedGroups?: Array<{ group: FlowCanvasGroup; allNodes: FlowCanvasNode[] }>,
  annotations?: FlowCanvasAnnotation[],
): WorldBox | null {
  const acc: WorldBox = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }
  const expandedSet = expandedIds.length ? new Set(expandedIds) : null

  for (const n of targets) {
    mergeBox(acc, measureNodeWorldBox(n, Boolean(expandedSet?.has(n.id)), true))
  }

  if (collapsedGroups?.length) {
    const lookupByNodesRef = new Map<FlowCanvasNode[], GeometryLookupCache>()
    for (const item of collapsedGroups) {
      let lookup = lookupByNodesRef.get(item.allNodes)
      if (!lookup) {
        lookup = buildGeometryLookupCache(item.allNodes, expandedIds, annotations)
        lookupByNodesRef.set(item.allNodes, lookup)
      }
      const pillBox = measureCollapsedGroupPillBox(
        item.group,
        item.allNodes,
        expandedIds,
        annotations,
        lookup,
      )
      if (pillBox) mergeBox(acc, pillBox)
    }
  }

  if (!Number.isFinite(acc.minX)) return null
  return acc
}
