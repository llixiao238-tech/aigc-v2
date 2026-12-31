import { resolveProcessSubTool } from '../../workspace/atomicTools'
import type { FlowCanvasDigest } from '../../workspace/flow/flowTypes'
import { annotationTokenOf, parseEditAnnotations } from '../../workspace/ProcessNodeStudio'
import { useCanvasFlowStore } from '../stores/canvasFlowStore'
import { useCanvasGraphStore } from '../stores/canvasGraphStore'
import { useCanvasUiStore } from '../stores/canvasUiStore'
import { useCanvasVaultStore } from '../stores/canvasVaultStore'
import type { FlowCanvasAnnotation, FlowCanvasGroup, FlowCanvasNode, TimelineTrack } from '../types'
import { getVisibleNodeIdsInViewport } from '../utils/cameraFraming'
import { getVaultPointerId, resolveFlowInputBindings } from '../utils/nodeDerivation'
import { computeGroupFrameRect, getGroupMemberIds, measureNodeWorldBox } from '../utils/worldGeometry'

function clip(s: string | undefined | null, max: number): string {
  if (max <= 0) return ''
  const clean = (s || '').replace(/\s+/g, ' ').trim()
  return clean.length > max ? `${clean.slice(0, max)}…` : clean
}

/** 清理 Markdown 表格分隔行（| --- | --- |），避免长表格把预算浪费在纯横线分隔符上 */
function clipDoc(s: string | undefined | null, max: number): string {
  if (max <= 0) return ''
  const stripped = (s || '').replace(/^\s*\|?(?:\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?\s*$/gm, ' ')
  return clip(stripped, max)
}

/** 画布拓扑总字符硬顶（<=3,500 字，防止 60+ 节点击穿延迟、缓存与慢脑 4,500 字截断） */
const TOPOLOGY_CHAR_BUDGET = 3500

/** 连续行锚聚类阅读序（|y - rowAnchorY| <= 100 归同行，再按 x 左到右排），彻底消除固定步长量化翻序 */
function sortNodesByReadingOrder(
  list: FlowCanvasNode[],
  handleById: Record<string, number>,
): FlowCanvasNode[] {
  if (list.length <= 1) return [...list]
  const byY = [...list].sort(
    (a, b) => a.y - b.y || a.x - b.x || (handleById[a.id] ?? 999) - (handleById[b.id] ?? 999),
  )
  const rows: FlowCanvasNode[][] = []
  for (const node of byY) {
    const curRow = rows[rows.length - 1]
    if (!curRow || Math.abs(node.y - curRow[0].y) > 100) {
      rows.push([node])
    } else {
      curRow.push(node)
    }
  }
  const out: FlowCanvasNode[] = []
  for (const row of rows) {
    row.sort((a, b) =>
      Math.abs(a.x - b.x) > 24 ? a.x - b.x : (handleById[a.id] ?? 999) - (handleById[b.id] ?? 999),
    )
    out.push(...row)
  }
  return out
}

interface TierRenderConfig {
  docLimit: number
  promptLimit: number
  showModel: boolean
  showParams: boolean
  showSlots: boolean
  showCaption: boolean
  titleMax: number
}

interface TreeEntry {
  text: string
  kind: 'group_header' | 'loose_header' | 'collapsed_group' | 'node' | 'annotation_section'
  groupKey?: string
  omittedGroupText?: string
  /** 0 = 不可裁（优先节点/组头/折叠摘要），1 = 离屏非优先节点，2 = 屏内非优先节点 */
  evictTier: 0 | 1 | 2
}

interface GroupedTextSection {
  id: string
  role: 'display' | 'title' | 'body'
  heading: string
  bodies: Array<{ id: string; text: string }>
  x: number
  y: number
}

type GroupOrderedMember =
  | { kind: 'node'; node: FlowCanvasNode; x: number; y: number; seq: number }
  | { kind: 'section'; section: GroupedTextSection; x: number; y: number; seq: number }

/**
 * 将展板内的自由文本（display/title/body）与节点按真实空间阅读序折叠为语义块：
 * - 剔除无标签分割线（纯视觉线，零语义，不浪费 Token）
 * - 同列紧随主标题/章节标题后的连续正文段落自动折叠归属到该标题下，避免逐行刷屏
 * - 若独立章节标题与紧随其后的同列文档/表格卡标题完全一致且无正文，自动去重不重复播报
 */
function buildGroupOrderedMembers(
  grp: FlowCanvasGroup,
  nodeById: Map<string, FlowCanvasNode>,
  annById: Map<string, FlowCanvasAnnotation>,
  handleById: Record<string, number>,
): { ordered: GroupOrderedMember[]; sectionTitles: string[] } {
  const memberIds = getGroupMemberIds(grp)
  type RawItem =
    | { kind: 'node'; node: FlowCanvasNode; x: number; y: number; seq: number }
    | { kind: 'ann'; ann: FlowCanvasAnnotation; x: number; y: number; seq: number }

  const rawItems: RawItem[] = []
  memberIds.forEach((id, seq) => {
    const n = nodeById.get(id)
    if (n) {
      rawItems.push({ kind: 'node', node: n, x: n.x, y: n.y, seq })
      return
    }
    const a = annById.get(id)
    if (!a) return
    if (a.kind === 'text' && (a.text || '').trim()) {
      rawItems.push({ kind: 'ann', ann: a, x: a.x, y: a.y, seq })
    } else if (a.kind === 'divider' && (a.label || '').trim()) {
      rawItems.push({ kind: 'ann', ann: a, x: a.x, y: a.y, seq })
    }
  })

  if (rawItems.length === 0) return { ordered: [], sectionTitles: [] }

  // 先按列簇（|x1-x2|<=80 视为同列）+ 列内从上到下排序，再把各列按阅读顺序归并，保证多栏展板标题与正文绝不串列交错
  const colBuckets: { anchorX: number; items: RawItem[] }[] = []
  const byX = [...rawItems].sort((a, b) => a.x - b.x || a.y - b.y || a.seq - b.seq)
  for (const it of byX) {
    const bucket = colBuckets.find((b) => Math.abs(b.anchorX - it.x) <= 80)
    if (bucket) {
      bucket.items.push(it)
    } else {
      colBuckets.push({ anchorX: it.x, items: [it] })
    }
  }

  const collapsedAll: GroupOrderedMember[] = []
  for (const bucket of colBuckets) {
    bucket.items.sort(
      (a, b) =>
        a.y - b.y ||
        a.x - b.x ||
        (a.kind === 'node' ? handleById[a.node.id] ?? 999 : 999) -
          (b.kind === 'node' ? handleById[b.node.id] ?? 999 : 999) ||
        a.seq - b.seq,
    )
    const colOut: GroupOrderedMember[] = []
    for (const it of bucket.items) {
      if (it.kind === 'node') {
        // 若上一项是无正文的纯章节标，且与紧随其后的文档/表格卡标题完全同名，直接去重省 Token
        const prev = colOut[colOut.length - 1]
        if (
          prev &&
          prev.kind === 'section' &&
          prev.section.role === 'title' &&
          prev.section.bodies.length === 0 &&
          prev.section.heading.replace(/\*\*/g, '').trim() === it.node.title.trim()
        ) {
          colOut.pop()
        }
        colOut.push({ kind: 'node', node: it.node, x: it.x, y: it.y, seq: it.seq })
        continue
      }

      const a = it.ann
      const text = (a.kind === 'divider' ? a.label || '' : a.text || '').trim()
      if (!text) continue
      const role: 'display' | 'title' | 'body' =
        a.kind === 'divider'
          ? 'title'
          : a.size === 'display'
            ? 'display'
            : a.size === 'title'
              ? 'title'
              : 'body'

      if (role === 'body') {
        const prev = colOut[colOut.length - 1]
        if (prev && prev.kind === 'section') {
          prev.section.bodies.push({ id: a.id, text })
          continue
        }
        colOut.push({
          kind: 'section',
          section: { id: a.id, role: 'body', heading: '', bodies: [{ id: a.id, text }], x: a.x, y: a.y },
          x: a.x,
          y: a.y,
          seq: it.seq,
        })
      } else {
        colOut.push({
          kind: 'section',
          section: { id: a.id, role, heading: text, bodies: [], x: a.x, y: a.y },
          x: a.x,
          y: a.y,
          seq: it.seq,
        })
      }
    }
    collapsedAll.push(...colOut)
  }

  // 全局阅读序：同行（|y1-y2| <= 40）按从左到右，否则按从上到下
  collapsedAll.sort((a, b) => {
    if (Math.abs(a.y - b.y) <= 40) return a.x - b.x || a.seq - b.seq
    return a.y - b.y || a.x - b.x || a.seq - b.seq
  })

  const sectionTitles: string[] = []
  for (const item of collapsedAll) {
    if (item.kind === 'section' && item.section.heading) {
      const clean = item.section.heading.replace(/\*\*/g, '').trim()
      if (clean && !sectionTitles.includes(clean)) sectionTitles.push(clean)
    } else if (item.kind === 'node' && item.node.kind === 'DOCUMENT' && item.node.title.trim()) {
      const clean = item.node.title.trim()
      if (!sectionTitles.includes(clean)) sectionTitles.push(clean)
    }
  }
  return { ordered: collapsedAll, sectionTitles }
}

/**
 * 薄上下文宪法 v2.2（零标签硬编码、<=3,500 字分层薄索引预算、世界包围盒封闭四邻）：
 * - 画布拓扑按分组缩进树呈现，已折叠分组成员剔除出可见集、预算分母与四邻候选
 * - 先锁 [焦点状态]/[刚建]/[剪辑台]/[灵感草稿]/[平面元素] 辅助段，再两阶段裁剪非优先树节点，永不断头砍焦点
 * - 展板成员按连续行锚阅读序排列，四邻基于世界包围盒投影重叠与方向锥角门限计算并显式封闭输出
 */
export function buildFlowCanvasDigest(hoveredNodeId: string | null): FlowCanvasDigest {
  const g = useCanvasGraphStore.getState()
  const f = useCanvasFlowStore.getState()

  f.ensureStickyHandles(g.nodes.map((n) => n.id))
  const textAnnIds = g.annotations
    .filter((a) => a.kind === 'text' && Boolean(a.text?.trim()))
    .map((a) => a.id)
  f.ensureStickyAnnHandles(textAnnIds)
  const flowStateAfter = useCanvasFlowStore.getState()
  const handleById = flowStateAfter.stickyHandleByNodeId
  const annHandleById = flowStateAfter.stickyAnnHandleById
  const handleMap: Record<string, string> = {}
  const idToHandle = new Map<string, string>()
  const annIdToHandle = new Map<string, string>()
  for (const [aid, num] of Object.entries(annHandleById)) {
    const th = `t${num}`
    handleMap[th] = aid
    annIdToHandle.set(aid, th)
  }

  const sorted = [...g.nodes].sort((a, b) => (handleById[a.id] ?? 999) - (handleById[b.id] ?? 999))
  for (const n of sorted) {
    const num = handleById[n.id] ?? 0
    const h = `#${num}`
    handleMap[h] = n.id
    idToHandle.set(n.id, h)
  }

  const nodeById = new Map(g.nodes.map((n) => [n.id, n]))
  const expandedIdSet = new Set(g.expandedIds)

  // 已折叠分组成员不渲染在画布上，必须统一剔除出可见集、动态预算分母与四邻候选
  const collapsedMemberIds = new Set<string>()
  for (const grp of g.groups) {
    if (g.collapsedGroups[grp.id]) {
      for (const id of getGroupMemberIds(grp)) collapsedMemberIds.add(id)
    }
  }
  const expandedNodes = sorted.filter((n) => !collapsedMemberIds.has(n.id))

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1440
  const vh = typeof window !== 'undefined' ? window.innerHeight : 900
  const visibleSet = getVisibleNodeIdsInViewport(expandedNodes, g.expandedIds, g.cam, vw, vh)

  // 最近一次建卡节点列表（仅回溯最近 <=2 轮；若最近建卡轮节点已全删立即停搜返空，绝不复活陈旧老卡；剔除折叠展板幽灵）
  let recentCreatedIds: string[] = []
  const recentWindowStart = Math.max(0, f.sessionTurns.length - 2)
  for (let i = f.sessionTurns.length - 1; i >= recentWindowStart; i--) {
    const rawCreated = f.sessionTurns[i]?.createdNodeIds || []
    if (rawCreated.length > 0) {
      recentCreatedIds = rawCreated.filter((id) => nodeById.has(id) && !collapsedMemberIds.has(id))
      break
    }
  }

  // 物理注意力锚点：焦点、选中、悬停与刚建节点均剔除折叠展板隐藏成员并纳入最高优先级（永不裁掉）
  const visibleSelectedIds = g.selectedIds.filter(
    (id) => nodeById.has(id) && !collapsedMemberIds.has(id),
  )
  const activeHoveredNodeId =
    hoveredNodeId && nodeById.has(hoveredNodeId) && !collapsedMemberIds.has(hoveredNodeId)
      ? hoveredNodeId
      : null
  const rawFocusId =
    f.focusNodeId && nodeById.has(f.focusNodeId) && !collapsedMemberIds.has(f.focusNodeId)
      ? f.focusNodeId
      : null
  const focusId = rawFocusId || visibleSelectedIds[0] || null
  const focusNode = focusId ? nodeById.get(focusId) || null : null
  const priorityIds = new Set<string>()
  if (focusId) priorityIds.add(focusId)
  // 大画布 Ctrl+A 全选时最多锁定前 8 个选中节点为不可裁，防止全量锁死击穿 3500 字硬截断腰斩树干
  for (const id of visibleSelectedIds.slice(0, 8)) priorityIds.add(id)
  if (activeHoveredNodeId) priorityIds.add(activeHoveredNodeId)
  for (const id of recentCreatedIds.slice(-6)) priorityIds.add(id)

  const expandedCount = expandedNodes.length
  const expandedDocCount = Math.max(1, expandedNodes.filter((n) => n.kind === 'DOCUMENT').length)
  const expandedPromptCount = Math.max(1, expandedNodes.filter((n) => Boolean(n.params?.prompt)).length)

  const incomingByTo = new Map<string, FlowCanvasNode[]>()
  const incomingFromIdsByTo = new Map<string, string[]>()
  for (const e of g.edges) {
    const fromIds = incomingFromIdsByTo.get(e.to)
    if (fromIds) fromIds.push(e.from)
    else incomingFromIdsByTo.set(e.to, [e.from])
    const fromNode = nodeById.get(e.from)
    if (!fromNode) continue
    const list = incomingByTo.get(e.to)
    if (list) list.push(fromNode)
    else incomingByTo.set(e.to, [fromNode])
  }

  // 单次 O(N+E) 预计算过时节点集合，彻底消除 renderTree 重试循环中 O(N*(N+E)) 的 Map 重复构建热点
  const staleNodeIds = new Set<string>()
  for (const n of expandedNodes) {
    if (n.type !== 'tool' || !n.outputUrl || n.status === 'running') continue
    const incomingFromIds = incomingFromIdsByTo.get(n.id)
    if (!incomingFromIds || !incomingFromIds.length) continue
    let stale = false
    if (n.lastRunInputSignature != null) {
      const curSig = [...incomingFromIds]
        .sort()
        .map((id) => {
          const u = nodeById.get(id)
          if (!u) return `${id}:missing`
          return `${id}:${u.outputFileRef || u.outputUrl || ''}:${u.content || ''}:${u.outputUpdatedAt || 0}`
        })
        .join('|')
      if (curSig !== n.lastRunInputSignature) stale = true
    }
    if (!stale && n.outputUpdatedAt != null && n.outputUpdatedAt > 0) {
      for (const fromId of incomingFromIds) {
        const u = nodeById.get(fromId)
        if (u?.outputUpdatedAt && u.outputUpdatedAt > n.outputUpdatedAt) {
          stale = true
          break
        }
      }
    }
    if (stale) staleNodeIds.add(n.id)
  }

  const getTierConfig = (level: number, n: FlowCanvasNode): TierRenderConfig => {
    const tier: 'priority' | 'visible' | 'offscreen' = priorityIds.has(n.id)
      ? 'priority'
      : visibleSet.has(n.id)
        ? 'visible'
        : 'offscreen'

    if (level <= 0) {
      return {
        docLimit: Math.max(140, Math.min(720, Math.floor(2000 / expandedDocCount))),
        promptLimit: Math.max(72, Math.min(180, Math.floor(1400 / expandedPromptCount))),
        showModel: true,
        showParams: true,
        showSlots: true,
        showCaption: true,
        titleMax: 20,
      }
    }
    if (level === 1) {
      return {
        docLimit: tier === 'priority' ? 360 : tier === 'visible' ? 180 : 96,
        promptLimit: tier === 'priority' ? 120 : tier === 'visible' ? 72 : 44,
        showModel: tier !== 'offscreen',
        showParams: true,
        showSlots: true,
        showCaption: true,
        titleMax: 18,
      }
    }
    if (level === 2) {
      return {
        docLimit: tier === 'priority' ? 240 : tier === 'visible' ? 110 : 40,
        promptLimit: tier === 'priority' ? 96 : tier === 'visible' ? 48 : 24,
        showModel: tier === 'priority',
        showParams: true,
        showSlots: true,
        showCaption: tier !== 'offscreen',
        titleMax: 16,
      }
    }
    if (level === 3) {
      return {
        docLimit: tier === 'priority' ? 160 : tier === 'visible' ? 72 : 0,
        promptLimit: tier === 'priority' ? 72 : tier === 'visible' ? 32 : 0,
        showModel: tier === 'priority',
        showParams: true,
        showSlots: true,
        showCaption: tier !== 'offscreen',
        titleMax: 14,
      }
    }
    return {
      docLimit: tier === 'priority' ? 120 : tier === 'visible' ? 48 : 0,
      promptLimit: tier === 'priority' ? 56 : tier === 'visible' ? 20 : 0,
      showModel: false,
      showParams: tier !== 'offscreen',
      showSlots: tier !== 'offscreen',
      showCaption: tier === 'priority',
      titleMax: 12,
    }
  }

  const formatNodeLine = (n: FlowCanvasNode, indent: string, level: number): string => {
    const cfg = getTierConfig(level, n)
    const h = idToHandle.get(n.id) || n.id
    const upstream = incomingByTo.get(n.id) || []
    const slotDesc =
      cfg.showSlots && n.type === 'tool'
        ? resolveFlowInputBindings(n, upstream)
            .filter((b) => b.nodes.length > 0)
            .map((b) => `${b.param.key}=[${b.nodes.map((u) => idToHandle.get(u.id) || u.id).join(',')}]`)
            .join(' ')
        : ''

    const extra = (n.params?.extra || {}) as Record<string, unknown>
    const isProcessNode =
      n.type === 'tool' && (n.toolId === 'image.process' || n.toolId === 'video.process')
    const rawSubTool = typeof extra.subTool === 'string' ? extra.subTool.trim() : ''
    const subId = isProcessNode
      ? rawSubTool || resolveProcessSubTool(n.toolId, extra.subTool)?.id || ''
      : ''

    const flags: string[] = []
    if (visibleSet.has(n.id)) flags.push('可见')
    if (n.type === 'tool') {
      if (n.status === 'running') flags.push('运行中')
      else if (n.status === 'error') {
        const errBrief = clip(n.errorMsg, 22)
        flags.push(errBrief ? `报错:${errBrief}` : '报错')
      } else if (!n.outputUrl) flags.push('未生成')
      else if (n.kind === 'VIDEO') flags.push('已出片')
      else if (n.kind === 'AUDIO') flags.push('已出音')
      else flags.push('已出图')
    } else if (n.kind === 'DOCUMENT') {
      if (n.tableData?.headers?.length) {
        const hdrs = n.tableData.headers
          .map((h) => h.trim())
          .filter(Boolean)
          .slice(0, 8)
          .join('/')
        flags.push(`表${n.tableData.rows.length}行:${hdrs}`)
      } else {
        const len = (n.content ?? n.excerpt ?? '').trim().length
        if (len > 0) flags.push(`${len}字`)
      }
    }
    if ((n.kind === 'AUDIO' || n.kind === 'VIDEO') && n.mediaDurationSec && n.mediaDurationSec > 0) {
      flags.push(`${n.mediaDurationSec.toFixed(1)}s`)
    }
    if (staleNodeIds.has(n.id)) flags.push('上游已更新')
    if (n.markInSec != null || n.markOutSec != null) {
      flags.push(`标记[${n.markInSec?.toFixed(1) ?? '?'}s-${n.markOutSec?.toFixed(1) ?? '?'}s]`)
    }
    if (n.type === 'tool') {
      const editAnnots = parseEditAnnotations(extra.annotations)
      if (editAnnots.length > 0) {
        const shown = editAnnots
          .slice(0, 4)
          .map((a) => annotationTokenOf(a).replace(/^\[|\]$/g, ''))
        const overflow = editAnnots.length > 4 ? `,+${editAnnots.length - 4}` : ''
        flags.push(`标[${shown.join(',')}${overflow}]`)
        if (
          Boolean(extra.editInvertMask) &&
          editAnnots.some((a) => a.kind === 'brush' || a.kind === 'box')
        ) {
          flags.push('反选')
        }
      }
      if (n.toolId === 'video.generate' && n.params?.audioOn === false) {
        flags.push('静音')
      }
    }

    const roleStr =
      isProcessNode && subId
        ? `${n.toolId}:${subId}`
        : n.type === 'tool'
          ? `${n.toolId || 'tool'}`
          : n.kind === 'DOCUMENT'
            ? 'TEXT'
            : `source:${n.kind}`
    const modelStr = cfg.showModel && n.params?.model ? ` model=${n.params.model}` : ''
    const rawOutpaintRatio = typeof extra.outpaintRatio === 'string' ? extra.outpaintRatio.trim() : ''
    const rawCropRatio = typeof extra.cropRatio === 'string' ? extra.cropRatio.trim() : ''
    const effectiveRatio =
      subId === 'outpaint' && rawOutpaintRatio && rawOutpaintRatio !== 'original'
        ? rawOutpaintRatio
        : subId === 'crop' && rawCropRatio && rawCropRatio !== 'free'
          ? rawCropRatio
          : n.params?.ratio || ''
    const rawScale =
      subId === 'upscale'
        ? extra.scaleFactor
        : subId === 'enhance'
          ? extra.vScale
          : undefined
    const scaleStr =
      typeof rawScale === 'string'
        ? rawScale.trim()
        : typeof rawScale === 'number' && Number.isFinite(rawScale)
          ? `${rawScale}x`
          : ''
    const scalePart = scaleStr ? `/${scaleStr}` : ''
    const durPart = n.type === 'tool' && n.kind === 'VIDEO' && n.params?.durationSec ? `/${n.params.durationSec}s` : ''
    const paramStr =
      cfg.showParams && n.params
        ? ` ${effectiveRatio}/${n.params.resolution}${durPart}${scalePart}`
        : ''
    const capStr = cfg.showCaption && n.type !== 'tool' && n.caption?.trim() ? ` cap="${clip(n.caption, 18)}"` : ''
    const promptStr =
      cfg.promptLimit > 0 && n.params?.prompt ? ` prompt="${clip(n.params.prompt, cfg.promptLimit)}"` : ''
    const tableRowsPreview = (() => {
      if (n.kind !== 'DOCUMENT' || !n.tableData?.headers?.length || !n.tableData.rows?.length || cfg.docLimit <= 0) {
        return ''
      }
      const rowSummaries: string[] = []
      let used = 0
      const budget = Math.max(80, cfg.docLimit)
      for (const row of n.tableData.rows) {
        if (!Array.isArray(row) || !row.length) continue
        const cells = row
          .map((c) => String(c ?? '').replace(/\s+/g, ' ').trim())
          .filter(Boolean)
          .slice(0, 4)
        if (!cells.length) continue
        const rowStr = cells.map((c, idx) => clip(c, idx === 0 ? 18 : 28)).join(':')
        if (used + rowStr.length + 3 > budget && rowSummaries.length > 0) {
          rowSummaries.push(`+${n.tableData.rows.length - rowSummaries.length}行`)
          break
        }
        rowSummaries.push(rowStr)
        used += rowStr.length + 3
      }
      return rowSummaries.length ? ` rows="${rowSummaries.join(' | ')}"` : ''
    })()
    const textStr =
      n.kind === 'DOCUMENT' && n.tableData?.headers?.length && cfg.docLimit > 0
        ? tableRowsPreview
        : n.kind === 'DOCUMENT' && !n.tableData?.headers?.length && (n.content || n.excerpt) && cfg.docLimit > 0
          ? ` text="${clipDoc(n.content || n.excerpt, cfg.docLimit)}"`
          : n.galleryItemId && n.excerpt && cfg.promptLimit > 0
            ? ` idea="${clip(n.excerpt, Math.min(64, cfg.promptLimit))}"`
            : ''
    const slotPart = slotDesc ? ` in(${slotDesc})` : ''
    const flagPart = flags.length ? ` [${flags.join('|')}]` : ''

    return `${indent}${h} [${roleStr}] 「${clip(n.title, cfg.titleMax)}」${modelStr}${paramStr}${capStr}${slotPart}${promptStr}${textStr}${flagPart}`
  }

  const groupHandleMap: Record<string, string> = {}
  const groupIdToHandle = new Map<string, string>()
  const groupedNodeIds = new Set<string>()
  const groupedAnnIds = new Set<string>()
  const annById = new Map(g.annotations.map((a) => [a.id, a]))

  const groupMembersList = g.groups.map((grp, idx) => {
    const gh = `g${idx + 1}`
    handleMap[gh] = grp.id
    groupHandleMap[gh] = grp.id
    groupIdToHandle.set(grp.id, gh)
    const allIds = getGroupMemberIds(grp)
    for (const id of allIds) {
      if (annById.has(id)) groupedAnnIds.add(id)
    }
    const rawMembers = allIds
      .map((id) => nodeById.get(id))
      .filter((n): n is FlowCanvasNode => Boolean(n))
    const members = sortNodesByReadingOrder(rawMembers, handleById)
    for (const m of members) groupedNodeIds.add(m.id)
    const { ordered, sectionTitles } = buildGroupOrderedMembers(grp, nodeById, annById, handleById)
    return { grp, gh, members, ordered, sectionTitles }
  })
  const looseNodes = sorted.filter((n) => !groupedNodeIds.has(n.id))
  const expandedTextSectionCount = Math.max(
    1,
    groupMembersList.reduce(
      (sum, item) =>
        g.collapsedGroups[item.grp.id]
          ? sum
          : sum + item.ordered.filter((o) => o.kind === 'section').length,
      0,
    ),
  )

  const digestNodes: FlowCanvasDigest['nodes'] = sorted.map((n) => {
    const num = handleById[n.id] ?? 0
    return {
      id: n.id,
      index: num,
      title: n.title,
      type: n.type,
      kind: n.kind,
      region: visibleSet.has(n.id) ? 'visible' : 'offscreen',
      norm_xy: [Math.round(n.x), Math.round(n.y)],
      prompt_head: n.params?.prompt
        ? clip(n.params.prompt, 48)
        : n.content
          ? clipDoc(n.content, 48)
          : undefined,
      model: n.params?.model,
      ratio: n.params?.ratio,
      materialNodeId: getVaultPointerId(n),
      fileRef: n.outputFileRef || undefined,
    }
  })

  // 世界包围盒投影 + 方向锥角门限的封闭四邻计算（剔除折叠隐藏节点，绝不把上方宽表误判为左邻）
  const rawAnchor = focusNode || (activeHoveredNodeId ? nodeById.get(activeHoveredNodeId) || null : null)
  const spatialAnchor = rawAnchor && !collapsedMemberIds.has(rawAnchor.id) ? rawAnchor : null
  let leftNeighbor = ''
  let rightNeighbor = ''
  let upNeighbor = ''
  let downNeighbor = ''
  if (spatialAnchor) {
    const boxOf = (n: FlowCanvasNode) => {
      const b = measureNodeWorldBox(n, expandedIdSet.has(n.id))
      return {
        ...b,
        w: Math.max(1, b.maxX - b.minX),
        h: Math.max(1, b.maxY - b.minY),
        cx: (b.minX + b.maxX) / 2,
        cy: (b.minY + b.maxY) / 2,
      }
    }
    const anchorBox = boxOf(spatialAnchor)
    const others = expandedNodes
      .filter((n) => n.id !== spatialAnchor.id)
      .map((n) => ({ node: n, box: boxOf(n) }))

    const pickHoriz = (dir: -1 | 1): string => {
      let best: { id: string; sameBand: boolean; score: number } | null = null
      for (const { node, box } of others) {
        const dxCenter = dir < 0 ? anchorBox.cx - box.cx : box.cx - anchorBox.cx
        if (dxCenter <= 32) continue
        const dyCenter = Math.abs(box.cy - anchorBox.cy)
        const gapX = dir < 0 ? anchorBox.minX - box.maxX : box.minX - anchorBox.maxX
        const overlapY = Math.min(anchorBox.maxY, box.maxY) - Math.max(anchorBox.minY, box.minY)
        const overlapX = Math.min(anchorBox.maxX, box.maxX) - Math.max(anchorBox.minX, box.minX)
        const gapY = Math.max(anchorBox.minY - box.maxY, box.minY - anchorBox.maxY)

        // 水平方向合法性：要么存在纵轴投影重叠且非高度叠压，要么处于水平锥角内且严格位于目标左/右侧（拒绝上方跨列宽表）
        const minW = Math.min(anchorBox.w, box.w)
        let sameBand = false
        if (overlapY > 0) {
          if (overlapX > minW * 0.5) continue
          sameBand = true
        } else {
          if (gapX < -20) continue
          if (gapY > Math.max(120, Math.max(0, gapX) * 0.75)) continue
          if (dyCenter > dxCenter * 0.85) continue
        }

        const score = Math.max(0, gapX) + dyCenter * 1.5
        if (
          !best ||
          (sameBand && !best.sameBand) ||
          (sameBand === best.sameBand && score < best.score)
        ) {
          best = { id: node.id, sameBand, score }
        }
      }
      return best ? idToHandle.get(best.id) || '' : ''
    }

    const pickVert = (dir: -1 | 1): string => {
      let best: { id: string; sameBand: boolean; score: number } | null = null
      for (const { node, box } of others) {
        const dyCenter = dir < 0 ? anchorBox.cy - box.cy : box.cy - anchorBox.cy
        if (dyCenter <= 32) continue
        const dxCenter = Math.abs(box.cx - anchorBox.cx)
        const gapY = dir < 0 ? anchorBox.minY - box.maxY : box.minY - anchorBox.maxY
        const overlapX = Math.min(anchorBox.maxX, box.maxX) - Math.max(anchorBox.minX, box.minX)
        const overlapY = Math.min(anchorBox.maxY, box.maxY) - Math.max(anchorBox.minY, box.minY)
        const gapX = Math.max(anchorBox.minX - box.maxX, box.minX - anchorBox.maxX)

        // 垂直方向合法性：横轴区间投影重叠优先（精准命中正上方跨列宽表），否则严格限定垂直方向锥角
        const minH = Math.min(anchorBox.h, box.h)
        const topShift = dir < 0 ? anchorBox.minY - box.minY : box.minY - anchorBox.minY
        let sameBand = false
        if (overlapX > 0) {
          if (overlapY > minH * 0.5 && topShift < 80) continue
          sameBand = true
        } else {
          if (gapY < -20) continue
          if (gapX > Math.max(140, Math.max(0, gapY) * 0.75)) continue
          if (dxCenter > dyCenter * 0.85) continue
        }

        const score = Math.max(0, gapY) + Math.max(0, gapX) * 2 + dxCenter * 0.25
        if (
          !best ||
          (sameBand && !best.sameBand) ||
          (sameBand === best.sameBand && score < best.score)
        ) {
          best = { id: node.id, sameBand, score }
        }
      }
      return best ? idToHandle.get(best.id) || '' : ''
    }

    leftNeighbor = pickHoriz(-1)
    rightNeighbor = pickHoriz(1)
    upNeighbor = pickVert(-1)
    downNeighbor = pickVert(1)
  }

  const trailHandles = f
    .getRecentPointerTrail()
    .filter((id) => !collapsedMemberIds.has(id))
    .map((id) => idToHandle.get(id))
    .filter((h): h is string => Boolean(h))

  const focusParts: string[] = []
  if (focusId && idToHandle.has(focusId)) focusParts.push(`焦点:${idToHandle.get(focusId)}`)
  if (visibleSelectedIds.length) {
    const selHandles = visibleSelectedIds
      .map((id) => idToHandle.get(id))
      .filter((h): h is string => Boolean(h))
    if (selHandles.length > 0) {
      const selStr =
        selHandles.length <= 8
          ? selHandles.join(',')
          : `${selHandles.slice(0, 8).join(',')}…共${selHandles.length}个`
      focusParts.push(`选中:[${selStr}]`)
    }
  }
  if (activeHoveredNodeId && idToHandle.has(activeHoveredNodeId)) {
    focusParts.push(`悬停:${idToHandle.get(activeHoveredNodeId)}`)
  }
  if (recentCreatedIds.length) {
    const recHandles = recentCreatedIds
      .map((id) => idToHandle.get(id))
      .filter((h): h is string => Boolean(h))
    if (recHandles.length > 0) {
      const recStr =
        recHandles.length <= 6
          ? recHandles.join(',')
          : `${recHandles.slice(0, 4).join(',')}…${recHandles[recHandles.length - 1]}(共${recHandles.length})`
      focusParts.push(`刚建:[${recStr}]`)
    }
  }
  if (trailHandles.length) focusParts.push(`近期鼠标指过:${trailHandles.join(' -> ')}`)
  if (spatialAnchor) {
    focusParts.push(
      `左:${leftNeighbor || '无'} 右:${rightNeighbor || '无'} 上:${upNeighbor || '无'} 下:${downNeighbor || '无'}`,
    )
  }

  const auxSections: string[] = []
  if (focusParts.length) auxSections.push(`[焦点状态] ${focusParts.join(' | ')}`)

  // 剪辑台打开时追加 1 行极简轨道事实摘要（关闭时不传，零常驻开销）
  const ui = useCanvasUiStore.getState()
  if (ui.timelineOpen) {
    const edits = useCanvasVaultStore.getState().editNodes
    const activeEdit = edits.find((e) => e.id === ui.activeEditId) ?? edits[0]
    const tracks = (activeEdit?.content?.tracks as TimelineTrack[] | undefined) || []
    const visualClips = tracks.filter((t) => t.type === 'VIDEO').flatMap((t) => t.clips)
    const audioClips = tracks.filter((t) => t.type === 'AUDIO').flatMap((t) => t.clips)
    const maxSec = tracks.reduce(
      (acc, tr) => tr.clips.reduce((m, c) => Math.max(m, c.startSec + c.durationSec), acc),
      0,
    )
    auxSections.push(
      `[剪辑台] ${visualClips.length}镜 共${maxSec.toFixed(1)}s${audioClips.length ? ` | 音轨${audioClips.length}段` : ''}`,
    )
  }

  // 草稿灵感图映射（图1 / 图2 ...，剔除折叠隐藏成员并限前 8 项防 auxBlock 溢出 3500 预算）
  const inspNodes = expandedNodes.filter(
    (n) => n.draft && (n.agentMeta?.hint?.startsWith('inspiration') || n.isInspiration),
  )
  if (inspNodes.length) {
    const shownInsp = inspNodes
      .slice(0, 8)
      .map((n, i) => `图${i + 1}=${idToHandle.get(n.id)}「${clip(n.title, 12)}」`)
      .join(' ')
    const extraInsp = inspNodes.length > 8 ? ` …共${inspNodes.length}项` : ''
    auxSections.push(`[灵感草稿] ${shownInsp}${extraInsp}`)
  }

  // 仅展示未归组的独立自由文本/带标分割线（归属展板的自由文本已平权内联在对应 gN 树中，无标签分割线零语义不占预算）
  const looseAnns = g.annotations.filter(
    (a) =>
      !groupedAnnIds.has(a.id) &&
      ((a.kind === 'text' && Boolean(a.text?.trim())) || (a.kind === 'divider' && Boolean(a.label?.trim()))),
  )
  if (looseAnns.length) {
    const annSummary = looseAnns
      .slice(0, 8)
      .map((a) => {
        const th = annIdToHandle.get(a.id)
        return a.kind === 'text'
          ? `${th ? `${th} ` : ''}自由文本「${clip(a.text, 48)}」`
          : `分割线「${clip(a.label, 16)}」`
      })
      .join(' / ')
    const extraAnn = looseAnns.length > 8 ? ` …(+${looseAnns.length - 8}项)` : ''
    auxSections.push(`[独立平面元素(${looseAnns.length})] ${annSummary}${extraAnn}`)
  }

  const auxBlock = auxSections.join('\n')
  const hasAnyCanvasContent = sorted.length > 0 || g.groups.length > 0 || g.annotations.length > 0
  const treeHeader =
    sorted.length > 0
      ? `[画布拓扑(${sorted.length}节点)]`
      : hasAnyCanvasContent
        ? `[画布拓扑(${g.groups.length}展板/${g.annotations.length}平面元素)]`
        : '[画布拓扑(空画布)]'

  const getAnnBodyLimit = (level: number): number => {
    if (level <= 0) return Math.max(140, Math.min(300, Math.floor(1100 / expandedTextSectionCount)))
    if (level === 1) return 110
    if (level === 2) return 44
    return 0
  }

  const formatGroupedSectionLine = (sec: GroupedTextSection, level: number): string => {
    const bodyLimit = getAnnBodyLimit(level)
    const tag = sec.role === 'display' ? '[主标]' : sec.role === 'title' ? '[节]' : '[文]'
    const headHandle = sec.heading ? annIdToHandle.get(sec.id) || '' : ''
    const headStr = sec.heading ? `${headHandle ? `${headHandle} ` : ''}${clip(sec.heading, 36)}` : ''
    const mergedBody = sec.bodies.length
      ? sec.bodies
          .map((b) => {
            const bh = annIdToHandle.get(b.id)
            return bh ? `${bh} ${b.text}` : b.text
          })
          .join(' / ')
      : ''
    if (!headStr) {
      const cap = bodyLimit > 0 ? bodyLimit : 36
      return `  ${tag} ${clip(mergedBody, cap)}`
    }
    if (!mergedBody || bodyLimit <= 0) {
      return `  ${tag} ${headStr}`
    }
    return `  ${tag} ${headStr}：${clip(mergedBody, bodyLimit)}`
  }

  const renderTree = (level: number): TreeEntry[] => {
    const entries: TreeEntry[] = []
    for (const { grp, gh, members, ordered, sectionTitles } of groupMembersList) {
      const totalMemberCount = getGroupMemberIds(grp).length
      const stylePart =
        grp.surface && grp.surface !== 'elevated' ? `[${grp.surface}]` : ''
      const outlineTail =
        sectionTitles.length > 0
          ? ` | 节:${sectionTitles.slice(0, 6).join('/')}${sectionTitles.length > 6 ? '…' : ''}`
          : ''
      if (g.collapsedGroups[grp.id]) {
        const handles = members.map((m) => idToHandle.get(m.id) || m.id)
        const handleSummary =
          handles.length <= 16
            ? handles.join(',')
            : `${handles.slice(0, 12).join(',')}…${handles[handles.length - 1]}`
        const errorCnt = members.filter((m) => m.type === 'tool' && m.status === 'error').length
        const runCnt = members.filter((m) => m.type === 'tool' && m.status === 'running').length
        const alertParts: string[] = []
        if (errorCnt > 0) alertParts.push(`${errorCnt}报错`)
        if (runCnt > 0) alertParts.push(`${runCnt}运行`)
        const alertTag = alertParts.length ? `·含${alertParts.join('/')}` : ''
        entries.push({
          text: `${gh}「${grp.label}」${stylePart}[折·${totalMemberCount}项${alertTag}${handleSummary ? `: ${handleSummary}` : ''}${outlineTail}]`,
          kind: 'collapsed_group',
          groupKey: grp.id,
          evictTier: 0,
        })
      } else {
        const groupHasVisibleNode = members.some((m) => visibleSet.has(m.id))
        entries.push({
          text: `${gh}「${grp.label}」${stylePart}(${totalMemberCount}项):`,
          kind: 'group_header',
          groupKey: grp.id,
          omittedGroupText: `${gh}「${grp.label}」${stylePart}[${totalMemberCount}项${outlineTail}]`,
          evictTier: 0,
        })
        if (level >= 4) {
          // 极限压薄档：展板内所有自由文本合并为单行章节目录骨架，卡片仍走紧缩单行
          const textHeads = ordered
            .filter((o): o is Extract<GroupOrderedMember, { kind: 'section' }> => o.kind === 'section')
            .map((o) =>
              o.section.heading
                ? clip(o.section.heading, 20)
                : clip(o.section.bodies[0]?.text || '', 20),
            )
            .filter(Boolean)
          if (textHeads.length > 0) {
            entries.push({
              text: `  [章节] ${textHeads.slice(0, 8).join(' / ')}${textHeads.length > 8 ? '…' : ''}`,
              kind: 'annotation_section',
              groupKey: grp.id,
              evictTier: groupHasVisibleNode ? 2 : 1,
            })
          }
          for (const m of members) {
            const evictTier: 0 | 1 | 2 = priorityIds.has(m.id) ? 0 : visibleSet.has(m.id) ? 2 : 1
            entries.push({
              text: formatNodeLine(m, '  ', level),
              kind: 'node',
              groupKey: grp.id,
              evictTier,
            })
          }
        } else {
          for (const item of ordered) {
            if (item.kind === 'node') {
              const m = item.node
              const evictTier: 0 | 1 | 2 = priorityIds.has(m.id) ? 0 : visibleSet.has(m.id) ? 2 : 1
              entries.push({
                text: formatNodeLine(m, '  ', level),
                kind: 'node',
                groupKey: grp.id,
                evictTier,
              })
            } else {
              entries.push({
                text: formatGroupedSectionLine(item.section, level),
                kind: 'annotation_section',
                groupKey: grp.id,
                evictTier: groupHasVisibleNode ? 2 : 1,
              })
            }
          }
        }
      }
    }
    if (looseNodes.length) {
      if (g.groups.length > 0) {
        entries.push({
          text: '[散落节点]:',
          kind: 'loose_header',
          groupKey: '__loose__',
          evictTier: 0,
        })
      }
      for (const n of looseNodes) {
        const evictTier: 0 | 1 | 2 = priorityIds.has(n.id) ? 0 : visibleSet.has(n.id) ? 2 : 1
        entries.push({
          text: formatNodeLine(n, g.groups.length > 0 ? '  ' : '', level),
          kind: 'node',
          groupKey: '__loose__',
          evictTier,
        })
      }
    }
    return entries
  }

  /** 将已裁空成员的展板自动折叠为 [已略·M节点] 消除空壳组头，并组装完整拓扑文本（始终锁定尾部 auxBlock） */
  const materializeText = (list: TreeEntry[], omittedCount: number): string => {
    const aliveGroups = new Set<string>()
    for (const e of list) {
      if ((e.kind === 'node' || e.kind === 'annotation_section') && e.groupKey) aliveGroups.add(e.groupKey)
    }
    const lines: string[] = []
    for (const e of list) {
      if (e.kind === 'group_header' && e.groupKey && !aliveGroups.has(e.groupKey)) {
        if (e.omittedGroupText) lines.push(e.omittedGroupText)
        continue
      }
      if (e.kind === 'loose_header' && e.groupKey && !aliveGroups.has(e.groupKey)) {
        continue
      }
      lines.push(e.text)
    }
    if (omittedCount > 0) {
      lines.push(`…(已略${omittedCount}个非焦点节点，可用 canvas_search_nodes / canvas_inspect_nodes 按需检索)`)
    }
    const treePart = lines.length ? `${treeHeader}\n${lines.join('\n')}` : treeHeader
    return auxBlock ? `${treePart}\n${auxBlock}` : treePart
  }

  // 自适应分层压缩：节点少时保细节，>15 节点平滑压缩，超 3,500 字自动升档压薄
  let level = expandedCount <= 10 ? 0 : expandedCount <= 15 ? 1 : expandedCount <= 30 ? 2 : 3
  let entries = renderTree(level)
  let topologyText = materializeText(entries, 0)
  while (level < 4 && topologyText.length > TOPOLOGY_CHAR_BUDGET) {
    level += 1
    entries = renderTree(level)
    topologyText = materializeText(entries, 0)
  }

  // 超限两阶段裁剪：Phase 1 先裁离屏非优先节点 → Phase 2 再裁屏内非优先节点（彻底根治 fit_all 断头砍 [焦点状态]）
  if (topologyText.length > TOPOLOGY_CHAR_BUDGET && entries.length > 0) {
    const kept = [...entries]
    let omitted = 0
    for (const targetTier of [1, 2] as const) {
      for (let i = kept.length - 1; i >= 0 && materializeText(kept, omitted).length > TOPOLOGY_CHAR_BUDGET; i--) {
        if (kept[i].evictTier === targetTier) {
          kept.splice(i, 1)
          omitted += 1
        }
      }
    }
    topologyText = materializeText(kept, omitted)

    // 极端兜底（例如 100+ 个独立折叠展板本身超预算）：按整行边界裁剪树干（绝不半词/半括号硬切），100% 锁定保护 auxBlock
    if (topologyText.length > TOPOLOGY_CHAR_BUDGET) {
      const reservedAux = auxBlock ? `\n${auxBlock}` : ''
      const rawTreePart = auxBlock
        ? topologyText.slice(0, topologyText.length - reservedAux.length)
        : topologyText
      const treeLines = rawTreePart.split('\n')
      let droppedLines = 0
      const buildTruncated = (keptLines: string[], dropped: number): string => {
        const suffix =
          dropped > 0
            ? `\n…(已略${dropped}行，可用 canvas_search_nodes / canvas_inspect_nodes 按需检索)`
            : ''
        return `${keptLines.join('\n')}${suffix}${reservedAux}`
      }
      while (
        treeLines.length > 1 &&
        buildTruncated(treeLines, droppedLines).length > TOPOLOGY_CHAR_BUDGET
      ) {
        treeLines.pop()
        droppedLines += 1
      }
      topologyText = buildTruncated(treeLines, droppedLines)
      if (topologyText.length > TOPOLOGY_CHAR_BUDGET) {
        const shortSuffix = droppedLines > 0 ? `\n…(+${droppedLines}行已略)` : ''
        topologyText = `${treeLines.join('\n')}${shortSuffix}${reservedAux}`
      }
    }
  }

  return {
    topology_text: topologyText,
    handle_map: handleMap,
    group_handle_map: groupHandleMap,
    selected_ids: visibleSelectedIds,
    hovered_id: activeHoveredNodeId,
    focus_id: focusId,
    recent_created_ids: recentCreatedIds,
    groups: g.groups.map((grp) => ({
      id: grp.id,
      name: grp.label,
      node_ids: grp.nodeIds,
      collapsed: Boolean(g.collapsedGroups[grp.id]),
    })),
    edges: g.edges.map((e) => ({ from: e.from, to: e.to })),
    nodes: digestNodes,
    pending_confirmation: f.pendingConfirm
      ? { kind: f.pendingConfirm.kind, node_ids: f.pendingConfirm.nodeIds, message: f.pendingConfirm.message }
      : null,
    clarify_candidates: Object.keys(f.candidateBadges).length ? f.candidateBadges : null,
  }
}
