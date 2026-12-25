import { isProcessTool } from '../../workspace/atomicTools'
import {
  PROC_PANEL_GAP,
  PROC_PANEL_WIDTH,
  PROC_RAIL_GAP,
  PROC_RAIL_WIDTH,
  SIDE_PARAMS_GAP,
  SIDE_PARAMS_WIDTH,
  isMediaGenTool,
  mediaAspect,
} from '../../workspace/mediaRatios'
import type {
  FlowCanvasAnnotation,
  FlowCanvasGroup,
  FlowCanvasNode,
  GroupHeaderStyle,
} from '../types'

/**
 * 画布世界坐标系单一几何真源（零循环依赖）：
 * - 严格禁止 import canvasGraphStore、Zustand 或任何 React 组件
 * - 统一供 cameraFraming / canvasGraphStore / editorialLayout / flowExecutor / flowDigest / GroupFrameLayer / CanvasStage / CanvasAnnotationLayer 共用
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

export interface GroupFrameMeta {
  headerStyle?: GroupHeaderStyle
  subtitle?: string
}

export interface BoardAutoDivider {
  /** 1.5px 纯白细横线中心 Y（世界坐标） */
  ruleY: number
  /** 紧贴细横线下方左对齐分区小标题顶边 Y（世界坐标） */
  headingY: number
  /** 兼容旧调用方的垂直参考中心 Y（等同 ruleY） */
  y: number
  left: number
  width: number
  label: string
  emoji: string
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

/** 自动高度文档/表格卡上限（px），与 CSS `.fc-text-card:not(.is-sized)` / `.fc-note-body` 严格锁齐，消除长表初帧穿线 */
export const MAX_AUTO_TEXT_CARD_H = 680

export const NODE_EXTERNAL_HEAD_H = 28
export const NODE_CAPTION_H = 26
export const VIDEO_SCRUBBER_H = 54
export const HEADER_BAR_H = 68
export const GROUP_PAD_X = 28
export const GROUP_PAD_TOP = 48
export const GROUP_PAD_BOT = 28
export const GROUP_BOLD_PAD_X = 48
export const GROUP_BOLD_PAD_BOT = 48
export const GROUP_BOLD_PAD_TOP_BASE = 132
export const GROUP_BOLD_PAD_TOP_SUBTITLE = 176
export const BOARD_BAND_GAP = 148
export const GROUP_BAR_OVERHANG_H = 20
export const GROUP_BOLD_RULE_OVERHANG_H = 0
export const GROUP_INLINE_DIVIDER_OVERHANG_H = 38

const EST_SIDE_PARAMS_DRAWER_H = 360

export function getMaxAutoTextCardHeight(): number {
  const vh = typeof window !== 'undefined' && window.innerHeight > 0 ? window.innerHeight : 900
  return Math.min(MAX_AUTO_TEXT_CARD_H, Math.max(360, Math.round(vh * 0.8)))
}

export function getGroupHeaderOverhang(headerStyle?: GroupHeaderStyle): number {
  if (headerStyle === 'bold_rule') return GROUP_BOLD_RULE_OVERHANG_H
  if (headerStyle === 'inline_divider') return GROUP_INLINE_DIVIDER_OVERHANG_H
  return GROUP_BAR_OVERHANG_H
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
 * 按正文与表格结构估算文本卡初始宽高（单一真源）：
 * - 识别带/不带外侧竖线的 GFM 表格（含单横线 `|-|`），按列数自适应宽度并在 5+ 列放宽至 680~720px
 * - 支持传入 `preferredW` 按指定目标宽度精确折行测高（供展板拉通宽表使用）
 * - 统一封顶在 `getMaxAutoTextCardHeight()`（<= `MAX_AUTO_TEXT_CARD_H = 680`）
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

  const hasTable = maxTableCols >= 2
  const len = text.length
  const w =
    forcedW ||
    (hasTable
      ? maxTableCols >= 5
        ? Math.min(720, 560 + (maxTableCols - 4) * 56)
        : 580
      : len > 600
        ? 540
        : len > 150
          ? 460
          : 360)

  const innerW = Math.max(180, w - 40)
  let bodyH = 0
  for (let i = 0; i < rawLines.length; i++) {
    if (tableSepIndices.has(i)) continue
    const line = rawLines[i]
    if (tableRowIndices.has(i)) {
      const cells = splitMarkdownTableCells(line)
      const cols = Math.max(2, cells.length)
      const colInnerW = Math.max(58, (innerW - cols * 2) / cols - 22)
      let maxCellLines = 1
      for (const cell of cells) {
        const cleanCell = cell.replace(/\*\*|__|`/g, '')
        const cw = visualTextWidthPx(cleanCell, 13.5, 7.8)
        maxCellLines = Math.max(maxCellLines, Math.ceil(cw / colInnerW))
      }
      // CSS 单元格：12px * 1.5 = 18px 行高 + 16px 上下内边距 + 1px 边线 ≈ 35px/单行
      bodyH += maxCellLines * 20 + 15
      continue
    }
    const trimmed = line.trim()
    if (!trimmed) {
      bodyH += 10
      continue
    }
    if (/^#{1,4}\s+/.test(trimmed)) {
      const headingText = trimmed.replace(/^#{1,4}\s+/, '')
      const hLines = Math.max(1, Math.ceil(visualTextWidthPx(headingText, 16, 9.5) / innerW))
      bodyH += hLines * 26 + 10
      continue
    }
    const cleanLine = trimmed.replace(/\*\*|__|`/g, '')
    const lineCount = Math.max(1, Math.ceil(visualTextWidthPx(cleanLine, 14, 8.2) / innerW))
    bodyH += lineCount * 22.5 + 3
  }

  const estH = Math.round(58 + 30 + bodyH)
  return { w, h: Math.min(maxAutoH, Math.max(200, estH)) }
}

/**
 * 纯函数估算节点本体尺寸与展开外挂翼展（零 DOM 依赖、单次计入 caption）：
 * - 完整覆盖 DOCUMENT / AUDIO / 9:16 等全部画幅比例 / 外置 caption(+26px) / 视频 scrubber(+54px)
 * - 同步返回展开态外挂翼展（如 image.process/video.process 的 extraLeft=66, extraRight=276, extraBottom=16）
 */
function hasExternalSourceCaption(node: NodeBoxInput): boolean {
  return (
    node.type !== 'tool' &&
    node.kind !== 'DOCUMENT' &&
    node.kind !== 'AUDIO' &&
    Boolean(node.caption?.trim())
  )
}

export function estimateNodeBox(node: NodeBoxInput, expanded = false): NodeBoxEstimate {
  // 仅无顶栏的纯视觉参考/底图/成图源卡渲染底部外挂 .fc-node-caption；工具节点/文档/音频均不占底部注脚高
  const captionH = hasExternalSourceCaption(node) ? NODE_CAPTION_H : 0
  const isProc = isProcessTool(node.toolId)
  const scrubberH =
    node.kind === 'VIDEO' && Boolean(node.outputUrl) && !(expanded && isProc) ? VIDEO_SCRUBBER_H : 0

  if (node.kind === 'DOCUMENT') {
    const smart = estimateTextCardSize(node.content ?? node.excerpt ?? '', node.w)
    const w = node.w && node.w > 0 ? node.w : smart.w
    const baseH = node.h && node.h > 0 ? node.h : smart.h
    return {
      w,
      h: baseH + captionH,
      extraLeft: 0,
      extraRight: 0,
      extraTop: 0,
      extraBottom: 0,
    }
  }

  if (node.type === 'tool') {
    if (isProc) {
      const w = expanded ? Math.max(node.w || 412, 480) : node.w || 412
      const baseH = node.h && node.h > 0 ? node.h : expanded ? 348 : 284
      return {
        w,
        h: baseH + captionH + (expanded ? 0 : scrubberH),
        extraLeft: expanded ? PROC_RAIL_WIDTH + PROC_RAIL_GAP : 0,
        extraRight: expanded ? PROC_PANEL_WIDTH + PROC_PANEL_GAP + 4 : 0,
        extraTop: 0,
        extraBottom: expanded ? 16 : 0,
      }
    }

    if (node.kind === 'AUDIO') {
      const w = node.w || 412
      const baseH = node.h && node.h > 0 ? node.h : expanded ? 360 : 200
      const h = baseH + captionH
      const extraRight = expanded ? SIDE_PARAMS_WIDTH + SIDE_PARAMS_GAP : 0
      const overhangY = expanded && EST_SIDE_PARAMS_DRAWER_H > h ? Math.ceil((EST_SIDE_PARAMS_DRAWER_H - h) / 2) : 0
      return {
        w,
        h,
        extraLeft: 0,
        extraRight,
        extraTop: overhangY,
        extraBottom: overhangY,
      }
    }

    const w = node.w || 412
    const aspect = isMediaGenTool(node.toolId)
      ? Math.max(0.2, mediaAspect(node.params?.ratio))
      : 16 / 9
    const baseH = node.h && node.h > 0 ? node.h : Math.round(w / aspect) + 2
    const h = baseH + scrubberH + captionH
    const extraRight = expanded ? SIDE_PARAMS_WIDTH + SIDE_PARAMS_GAP : 0
    const overhangY =
      expanded && EST_SIDE_PARAMS_DRAWER_H > h ? Math.ceil((EST_SIDE_PARAMS_DRAWER_H - h) / 2) : 0
    return {
      w,
      h,
      extraLeft: 0,
      extraRight,
      extraTop: overhangY,
      extraBottom: overhangY,
    }
  }

  // 非工具媒体 / 灵感草稿源节点
  const w = node.w || (node.isInspiration || node.draft ? 340 : 380)
  if (node.kind === 'AUDIO') {
    const baseH = node.h && node.h > 0 ? node.h : node.outputUrl ? 148 : Math.round((w * 9) / 16) + 2
    return {
      w,
      h: baseH + captionH,
      extraLeft: 0,
      extraRight: 0,
      extraTop: 0,
      extraBottom: 0,
    }
  }
  const aspect = node.params?.ratio ? Math.max(0.2, mediaAspect(node.params.ratio)) : 16 / 9
  const baseH = node.h && node.h > 0 ? node.h : Math.round(w / aspect) + 2
  return {
    w,
    h: baseH + scrubberH + captionH,
    extraLeft: 0,
    extraRight: 0,
    extraTop: 0,
    extraBottom: 0,
  }
}

/**
 * 测量单个节点在世界坐标系中的真实包围盒（单一真源，caption 严格仅计入一次）：
 * - 默认优先读取真实挂载 DOM（`preferDom=true`），未挂载或传入 `preferDom=false` 时走 `estimateNodeBox`
 * - 第三参数支持布尔值 `preferDom`（默认 `true`）或配置对象 `{ preferDom?, includeExternalHeader? }`
 */
export function measureNodeWorldBox(
  node: FlowCanvasNode,
  expanded = false,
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

  const est = estimateNodeBox(node, expanded)
  let w = est.w
  let h = est.h
  let extraLeft = est.extraLeft
  let extraRight = est.extraRight
  let extraTop = est.extraTop
  let extraBottom = est.extraBottom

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

      if (expanded && node.type === 'tool') {
        if (isProcessTool(node.toolId)) {
          extraLeft = PROC_RAIL_WIDTH + PROC_RAIL_GAP
          const procFlippedLeft = Boolean(domEl.querySelector('.fc-proc-panel.is-side-left'))
          if (procFlippedLeft) {
            extraLeft = Math.max(extraLeft, PROC_PANEL_WIDTH + PROC_PANEL_GAP + 4)
            extraRight = 0
          } else {
            extraRight = PROC_PANEL_WIDTH + PROC_PANEL_GAP + 4
          }
          extraTop = 0
          extraBottom = 16
        } else {
          const drawerEl = domEl.querySelector<HTMLElement>('.fc-params-drawer')
          const sideW =
            drawerEl && drawerEl.offsetWidth > 0
              ? drawerEl.offsetWidth + 12
              : SIDE_PARAMS_WIDTH + SIDE_PARAMS_GAP
          const flippedLeft = domEl.classList.contains('is-side-left')
          if (flippedLeft) {
            extraLeft = sideW
            extraRight = 0
          } else {
            extraLeft = 0
            extraRight = sideW
          }
          const drawerH = drawerEl && drawerEl.offsetHeight > 0 ? drawerEl.offsetHeight : 0
          if (drawerH > h) {
            const overhangY = Math.ceil((drawerH - h) / 2)
            extraTop = overhangY
            extraBottom = overhangY
          } else {
            extraTop = 0
            extraBottom = 0
          }
        }
      } else {
        extraLeft = 0
        extraRight = 0
        extraTop = 0
        extraBottom = 0
      }
    }
  }

  const headH =
    includeExternalHeader && node.kind !== 'DOCUMENT' && !hasExternalSourceCaption(node)
      ? NODE_EXTERNAL_HEAD_H
      : 0
  return {
    minX: node.x - extraLeft,
    minY: node.y - Math.max(headH, extraTop),
    maxX: node.x + w + extraRight,
    maxY: node.y + h + extraBottom,
  }
}

/** 测量单个独立平面标注（无框标题 / 水平或垂直分割线）在世界坐标系中的真实包围盒 */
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
  const fontSize = size === 'display' ? 28 : size === 'title' ? 18 : size === 'body' ? 14 : 12
  const lineH = size === 'display' ? 34 : size === 'title' ? 25 : size === 'body' ? 23 : 18
  const charsPerLine = Math.max(6, Math.floor((w - 12) / fontSize))
  const textLines = (ann.text || '标题')
    .split(/\r?\n/)
    .reduce((sum, ln) => sum + Math.max(1, Math.ceil(Math.max(1, ln.length) / charsPerLine)), 0)
  const h = Math.max(lineH + 10, textLines * lineH + 10)
  return {
    minX: ann.x,
    minY: ann.y,
    maxX: ann.x + w,
    maxY: ann.y + h,
  }
}

/** 计算自由分组或展板框在世界坐标系中的精确外框（单一真源；bold_rule 将 Masthead 收纳进展板内部顶部） */
export function computeGroupFrameRect(
  nodeIds: string[],
  nodes: FlowCanvasNode[],
  expandedIds: string[],
  annotations?: FlowCanvasAnnotation[],
  groupId?: string,
  groupMeta?: GroupFrameMeta,
): GroupFrameRect | null {
  const members = nodes.filter((n) => nodeIds.includes(n.id))
  if (!members.length) return null
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const m of members) {
    const box = measureNodeWorldBox(m, expandedIds.includes(m.id), true)
    minX = Math.min(minX, box.minX)
    minY = Math.min(minY, box.minY)
    maxX = Math.max(maxX, box.maxX)
    maxY = Math.max(maxY, box.maxY)
  }
  if (groupId && annotations?.length) {
    for (const ann of annotations) {
      if (ann.groupId !== groupId) continue
      const aBox = measureAnnotationWorldBox(ann)
      minX = Math.min(minX, aBox.minX)
      minY = Math.min(minY, aBox.minY)
      maxX = Math.max(maxX, aBox.maxX)
      maxY = Math.max(maxY, aBox.maxY)
    }
  }
  const isBoldMasthead = groupMeta?.headerStyle === 'bold_rule'
  const padX = isBoldMasthead ? GROUP_BOLD_PAD_X : GROUP_PAD_X
  const padBot = isBoldMasthead ? GROUP_BOLD_PAD_BOT : GROUP_PAD_BOT
  const padTop = isBoldMasthead
    ? groupMeta?.subtitle?.trim()
      ? GROUP_BOLD_PAD_TOP_SUBTITLE
      : GROUP_BOLD_PAD_TOP_BASE
    : GROUP_PAD_TOP - NODE_EXTERNAL_HEAD_H

  return {
    x: minX - padX,
    y: minY - padTop,
    w: maxX - minX + padX * 2,
    h: maxY - minY + padTop + padBot,
    count: members.length,
  }
}

/** 计算分组聚焦包围盒（包含顶部外探标头及归属展板标注；bold_rule 标头已内置故 topOverhang=0） */
export function measureGroupWorldBox(
  group: FlowCanvasGroup,
  nodes: FlowCanvasNode[],
  expandedIds: string[],
  annotations?: FlowCanvasAnnotation[],
): WorldBox | null {
  const groupSubtitle = (group as FlowCanvasGroup & { subtitle?: string }).subtitle
  const rect = computeGroupFrameRect(group.nodeIds, nodes, expandedIds, annotations, group.id, {
    headerStyle: group.headerStyle,
    subtitle: groupSubtitle,
  })
  if (!rect) return null
  const headerOverhang = getGroupHeaderOverhang(group.headerStyle)
  return {
    minX: rect.x,
    minY: rect.y - headerOverhang,
    maxX: rect.x + rect.w,
    maxY: rect.y + rect.h,
  }
}

/**
 * 纯衍生展板内部分区细分割线与海报级大标题（零持久化坐标、零幽灵撑框）：
 * - 适配 148px 分区带（扣除 28px 下行节点顶栏后净走廊 120px）：
 *   仅当上方 DOCUMENT 带与下方视觉/媒体带纵向净空 >= 72px 时，输出 2px 纯白实线（Band 1 底 + 26px）
 *   与紧贴其下的左对齐 26px 粗体分区标题（ruleY + 24px），单带/重叠即刻返 `null`
 */
export function computeBoardAutoDivider(
  nodeIds: string[],
  nodes: FlowCanvasNode[],
  expandedIds: string[],
): BoardAutoDivider | null {
  const members = nodes.filter((n) => nodeIds.includes(n.id))
  if (members.length < 2) return null

  const docMembers = members.filter((n) => n.kind === 'DOCUMENT')
  const visualMembers = members.filter((n) => n.kind !== 'DOCUMENT')
  if (docMembers.length === 0 || visualMembers.length === 0) return null

  let docMaxY = -Infinity
  let visualMinY = Infinity
  let allMinX = Infinity
  let allMaxX = -Infinity

  for (const d of docMembers) {
    const b = measureNodeWorldBox(d, expandedIds.includes(d.id), true)
    docMaxY = Math.max(docMaxY, b.maxY)
    allMinX = Math.min(allMinX, b.minX)
    allMaxX = Math.max(allMaxX, b.maxX)
  }

  for (const v of visualMembers) {
    const b = measureNodeWorldBox(v, expandedIds.includes(v.id), true)
    visualMinY = Math.min(visualMinY, b.minY)
    allMinX = Math.min(allMinX, b.minX)
    allMaxX = Math.max(allMaxX, b.maxX)
  }

  if (!Number.isFinite(docMaxY) || !Number.isFinite(visualMinY)) return null
  const netGap = visualMinY - docMaxY
  // 2px 实线 + 24px 间距 + 32px 大号标题 = 56px，至少需 72px 净空以保证上下呼吸留白且绝不压顶栏
  if (netGap < 72) return null

  const left = Math.round(allMinX)
  const width = Math.max(200, Math.round(allMaxX - allMinX))
  const blockH = 56
  const topOffset = Math.min(26, Math.max(8, Math.round((netGap - blockH) * 0.45)))
  const ruleY = Math.round(docMaxY + topOffset)
  const headingY = ruleY + 24

  const hasAudio = visualMembers.some((n) => n.kind === 'AUDIO')
  const hasToolShot = visualMembers.some((n) => n.type === 'tool')
  const emoji = hasAudio ? '🎧' : hasToolShot ? '🎬' : '🎞️'
  const label = hasAudio ? '视听镜头' : hasToolShot ? '分镜画面' : '视觉参考'

  return {
    ruleY,
    headingY,
    y: ruleY,
    left,
    width,
    label,
    emoji,
  }
}

function mergeBox(acc: WorldBox, next: WorldBox): void {
  acc.minX = Math.min(acc.minX, next.minX)
  acc.minY = Math.min(acc.minY, next.minY)
  acc.maxX = Math.max(acc.maxX, next.maxX)
  acc.maxY = Math.max(acc.maxY, next.maxY)
}

function measureCollapsedGroupPillBox(
  group: FlowCanvasGroup,
  allNodes: FlowCanvasNode[],
  expandedIds: string[],
  annotations?: FlowCanvasAnnotation[],
): WorldBox | null {
  const groupSubtitle = (group as FlowCanvasGroup & { subtitle?: string }).subtitle
  const rect = computeGroupFrameRect(group.nodeIds, allNodes, expandedIds, annotations, group.id, {
    headerStyle: group.headerStyle,
    subtitle: groupSubtitle,
  })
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

/**
 * 全画布场景世界包围盒单一真源（用于 fit_all 全览与顶栏语义锚点）：
 * 完整纳入全部可见节点、已折叠分组胶囊、展开态展板外框及 bold_rule/inline_divider 标头、以及独立平面 annotations。
 */
export function measureSceneWorldBox(
  nodes: FlowCanvasNode[],
  groups: FlowCanvasGroup[],
  annotations: FlowCanvasAnnotation[],
  expandedIds: string[],
  collapsedGroups?: Record<string, boolean>,
): WorldBox | null {
  const acc: WorldBox = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }

  const hiddenByCollapse = new Set<string>()
  for (const g of groups) {
    if (collapsedGroups?.[g.id]) {
      for (const id of g.nodeIds) hiddenByCollapse.add(id)
    }
  }

  for (const n of nodes) {
    if (hiddenByCollapse.has(n.id)) continue
    mergeBox(acc, measureNodeWorldBox(n, expandedIds.includes(n.id), true))
  }

  for (const g of groups) {
    if (collapsedGroups?.[g.id]) {
      const pillBox = measureCollapsedGroupPillBox(g, nodes, expandedIds, annotations)
      if (pillBox) mergeBox(acc, pillBox)
    } else {
      const gBox = measureGroupWorldBox(g, nodes, expandedIds, annotations)
      if (gBox) mergeBox(acc, gBox)
    }
  }

  for (const ann of annotations) {
    if (ann.groupId && collapsedGroups?.[ann.groupId]) continue
    mergeBox(acc, measureAnnotationWorldBox(ann))
  }

  if (!Number.isFinite(acc.minX)) return null
  return acc
}

/**
 * 合并一组目标节点（及可选已折叠分组胶囊）的世界包围盒（纯函数，零 store 依赖，透传 annotations 避免折叠胶囊偏移）。
 */
export function measureNodesWorldBox(
  targets: FlowCanvasNode[],
  expandedIds: string[],
  collapsedGroups?: Array<{ group: FlowCanvasGroup; allNodes: FlowCanvasNode[] }>,
  annotations?: FlowCanvasAnnotation[],
): WorldBox | null {
  const acc: WorldBox = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }

  for (const n of targets) {
    mergeBox(acc, measureNodeWorldBox(n, expandedIds.includes(n.id), true))
  }

  if (collapsedGroups?.length) {
    for (const item of collapsedGroups) {
      const pillBox = measureCollapsedGroupPillBox(
        item.group,
        item.allNodes,
        expandedIds,
        annotations,
      )
      if (pillBox) mergeBox(acc, pillBox)
    }
  }

  if (!Number.isFinite(acc.minX)) return null
  return acc
}
