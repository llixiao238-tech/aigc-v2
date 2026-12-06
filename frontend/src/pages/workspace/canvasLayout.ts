import { isContainerType, type ScopeCategory, type WorkspaceNode } from './types'

/**
 * 画布空间布局引擎（Single Geometry Source of Truth）
 * - 支持任意层数嵌套容器的自底向上（Bottom-Up）自动包络计算
 * - 默认按纵向分区泳道排布（DOC -> SUBJECT -> STORYBOARD -> MEDIA -> EDIT -> OTHER）
 * - 支持自由拖动后祖先容器自动扩张包络、最深层容器拖放命中判定
 */

export const CANVAS_GEOM = {
  LEAF_W: 256,
  LEAF_H: 184,
  GAP_X: 20,
  GAP_Y: 20,
  PAD_X: 18,
  PAD_TOP: 14,
  PAD_BOTTOM: 18,
  HEADER_H: 38,
  MIN_CONTAINER_W: 292,
  MIN_EMPTY_CONTAINER_H: 128,
  MAX_ROW_W_ROOT: 1360,
  MAX_ROW_W_NESTED: 1080,
  MAX_ROW_W_DEEP: 860,
  SECTION_GAP_Y: 48,
  SECTION_GAP_X: 48,
  ORIGIN_X: 60,
  ORIGIN_Y: 60,
  MAX_CONTAINER_DEPTH: 5,
} as const

export const SCOPE_ORDER: ScopeCategory[] = ['DOC', 'SUBJECT', 'STORYBOARD', 'MEDIA', 'EDIT', 'OTHER']

export interface LayoutRect {
  x: number
  y: number
  w: number
  h: number
}

export interface LayoutPatchItem {
  id: number
  canvasX: number
  canvasY: number
  canvasW: number
  canvasH: number
  parentId?: number | null
  clearParent?: boolean
  sortOrder?: number
}

/**
 * 估算容器头部下方内联描述区占用的高度（与 CSS .fws-cnode-container-desc 保持一致）
 */
export function estimateContainerDescHeight(description: string | null | undefined, containerWidth: number): number {
  const text = (description || '').trim()
  if (!text) return 0
  const innerW = Math.max(160, containerWidth - CANVAS_GEOM.PAD_X * 2)
  // 中文字符约 12px，英文约 7px；用保守字符宽 11.5px 估算折行数，最多渲染 4 行
  const charsPerLine = Math.max(12, Math.floor(innerW / 11.5))
  const paragraphs = text.split(/\r?\n/)
  let lines = 0
  for (const p of paragraphs) {
    lines += Math.max(1, Math.ceil(p.length / charsPerLine))
  }
  const clampedLines = Math.min(4, Math.max(1, lines))
  // line-height: 18px + padding top/bottom 10px + border/margin 8px
  return clampedLines * 18 + 18
}

/**
 * 计算节点的嵌套深度（顶层节点为 0）
 */
export function computeNodeDepthMap(nodes: WorkspaceNode[]): Map<number, number> {
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const cache = new Map<number, number>()
  const getDepth = (id: number, visited = new Set<number>()): number => {
    if (cache.has(id)) return cache.get(id)!
    const n = byId.get(id)
    if (!n || n.parentId == null || !byId.has(n.parentId) || visited.has(id)) {
      cache.set(id, 0)
      return 0
    }
    visited.add(id)
    const d = 1 + getDepth(n.parentId, visited)
    cache.set(id, d)
    return d
  }
  for (const n of nodes) getDepth(n.id)
  return cache
}

/**
 * 计算容器子树中最大的容器嵌套高度（容器自身计 1，无子容器则 1）
 */
export function computeContainerSubtreeHeight(nodes: WorkspaceNode[], rootId: number): number {
  const children = nodes.filter((n) => n.parentId === rootId && isContainerType(n.nodeType))
  if (!children.length) return 1
  return 1 + Math.max(...children.map((c) => computeContainerSubtreeHeight(nodes, c.id)))
}

/**
 * 收集某节点的所有后代 ID（包含自身）
 */
export function collectSubtreeIds(nodes: WorkspaceNode[], rootId: number): Set<number> {
  const result = new Set<number>()
  const walk = (id: number) => {
    if (result.has(id)) return
    result.add(id)
    for (const n of nodes) {
      if (n.parentId === id) walk(n.id)
    }
  }
  walk(rootId)
  return result
}

interface MeasuredBox {
  node: WorkspaceNode
  w: number
  h: number
  descH: number
  children: Array<{
    box: MeasuredBox
    relX: number
    relY: number
  }>
}

function getMaxRowWidth(depth: number, isSequence: boolean, mode: 'category' | 'grid' | 'horizontal' | 'vertical'): number {
  if (mode === 'vertical') return CANVAS_GEOM.MIN_CONTAINER_W + 40
  if (mode === 'horizontal') return isSequence ? 2400 : 1800
  if (isSequence) return 1560
  if (depth <= 0) return CANVAS_GEOM.MAX_ROW_W_ROOT
  if (depth === 1) return CANVAS_GEOM.MAX_ROW_W_NESTED
  return CANVAS_GEOM.MAX_ROW_W_DEEP
}

/**
 * 递归自底向上测量单个节点及其子树尺寸与内部相对坐标
 */
function measureSubtree(
  node: WorkspaceNode,
  childrenMap: Map<number, WorkspaceNode[]>,
  depth: number,
  mode: 'category' | 'grid' | 'horizontal' | 'vertical',
): MeasuredBox {
  if (!isContainerType(node.nodeType)) {
    return {
      node,
      w: CANVAS_GEOM.LEAF_W,
      h: CANVAS_GEOM.LEAF_H,
      descH: 0,
      children: [],
    }
  }

  const rawChildren = (childrenMap.get(node.id) || []).slice().sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id)
  const isSeq = node.nodeType === 'SEQUENCE'

  // 分离叶节点与子容器：普通 GROUP 中叶节点集中放前面、子容器放后面，避免高矮参差混排；
  // SEQUENCE 严格保持 sortOrder 顺序
  const orderedChildren = isSeq
    ? rawChildren
    : [
        ...rawChildren.filter((c) => !isContainerType(c.nodeType)),
        ...rawChildren.filter((c) => isContainerType(c.nodeType)),
      ]

  const measuredKids = orderedChildren.map((child) => measureSubtree(child, childrenMap, depth + 1, mode))

  if (!measuredKids.length) {
    const w = CANVAS_GEOM.MIN_CONTAINER_W
    const descH = estimateContainerDescHeight(node.description, w)
    const h = descH > 0
      ? CANVAS_GEOM.HEADER_H + descH + 34
      : CANVAS_GEOM.MIN_EMPTY_CONTAINER_H
    return { node, w, h, descH, children: [] }
  }

  const maxRowW = getMaxRowWidth(depth, isSeq, mode)
  const placed: Array<{ box: MeasuredBox; relX: number; relY: number }> = []

  let curX = 0
  let curY = 0
  let rowH = 0
  let maxContentW = 0
  let prevWasContainer: boolean | null = null

  for (const kid of measuredKids) {
    const kidIsContainer = isContainerType(kid.node.nodeType)
    // 普通 GROUP 从叶节点区切换到子容器区时强制另起一行，保证整齐分块
    const forceNewRow = !isSeq && prevWasContainer === false && kidIsContainer
    const overflowsRow = curX > 0 && curX + kid.w > maxRowW

    if (forceNewRow || overflowsRow) {
      curX = 0
      curY += rowH + CANVAS_GEOM.GAP_Y
      rowH = 0
    }

    placed.push({ box: kid, relX: curX, relY: curY })
    curX += kid.w + CANVAS_GEOM.GAP_X
    maxContentW = Math.max(maxContentW, curX - CANVAS_GEOM.GAP_X)
    rowH = Math.max(rowH, kid.h)
    prevWasContainer = kidIsContainer
  }

  const totalContentH = curY + rowH
  const containerW = Math.max(CANVAS_GEOM.MIN_CONTAINER_W, maxContentW + CANVAS_GEOM.PAD_X * 2)
  const descH = estimateContainerDescHeight(node.description, containerW)
  const containerH = CANVAS_GEOM.HEADER_H + descH + CANVAS_GEOM.PAD_TOP + totalContentH + CANVAS_GEOM.PAD_BOTTOM

  return {
    node,
    w: containerW,
    h: containerH,
    descH,
    children: placed,
  }
}

function emitSubtreeLayout(box: MeasuredBox, worldX: number, worldY: number, out: LayoutPatchItem[]) {
  const rx = Math.round(worldX)
  const ry = Math.round(worldY)
  const rw = Math.round(box.w)
  const rh = Math.round(box.h)
  out.push({
    id: box.node.id,
    canvasX: rx,
    canvasY: ry,
    canvasW: rw,
    canvasH: rh,
  })
  if (!box.children.length) return
  const contentOriginX = rx + CANVAS_GEOM.PAD_X
  const contentOriginY = ry + CANVAS_GEOM.HEADER_H + box.descH + CANVAS_GEOM.PAD_TOP
  for (const child of box.children) {
    emitSubtreeLayout(child.box, contentOriginX + child.relX, contentOriginY + child.relY, out)
  }
}

/**
 * 构建整棵画布树的整齐排版方案
 * - category（默认推荐）：纵向分区泳道（DOC -> SUBJECT -> STORYBOARD -> MEDIA -> EDIT -> OTHER）
 * - grid：顶层区块按最大宽度流式紧凑网格排布，完整保留容器嵌套
 * - horizontal：顶层区块水平一字排开
 * - vertical：顶层区块与内部全部单列垂直排布
 */
export function computeFullCanvasAutoLayout(
  nodes: WorkspaceNode[],
  mode: 'category' | 'grid' | 'horizontal' | 'vertical' = 'category',
): LayoutPatchItem[] {
  if (!nodes.length) return []
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const childrenMap = new Map<number, WorkspaceNode[]>()
  const roots: WorkspaceNode[] = []

  for (const n of nodes) {
    if (n.parentId != null && byId.has(n.parentId)) {
      const list = childrenMap.get(n.parentId) || []
      list.push(n)
      childrenMap.set(n.parentId, list)
    } else {
      roots.push(n)
    }
  }

  const out: LayoutPatchItem[] = []

  if (mode === 'category') {
    let curY = CANVAS_GEOM.ORIGIN_Y

    for (const sc of SCOPE_ORDER) {
      const scopeRoots = roots
        .filter((n) => n.scopeCategory === sc)
        .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id)
      if (!scopeRoots.length) continue

      const rootContainers = scopeRoots.filter((n) => isContainerType(n.nodeType))
      const rootLeaves = scopeRoots.filter((n) => !isContainerType(n.nodeType))

      // 1. 顶层容器每个独占一条清晰的纵向泳道，左对齐 x = ORIGIN_X
      for (const container of rootContainers) {
        const box = measureSubtree(container, childrenMap, 0, 'category')
        emitSubtreeLayout(box, CANVAS_GEOM.ORIGIN_X, curY, out)
        curY += box.h + CANVAS_GEOM.SECTION_GAP_Y
      }

      // 2. 同分类下散落在顶层的独立叶节点（如剪辑工程、游离文档/素材）整齐横排成一行
      if (rootLeaves.length) {
        let leafX = CANVAS_GEOM.ORIGIN_X
        let rowMaxH = 0
        for (const leaf of rootLeaves) {
          const box = measureSubtree(leaf, childrenMap, 0, 'category')
          if (leafX > CANVAS_GEOM.ORIGIN_X && leafX + box.w > CANVAS_GEOM.ORIGIN_X + CANVAS_GEOM.MAX_ROW_W_ROOT) {
            leafX = CANVAS_GEOM.ORIGIN_X
            curY += rowMaxH + CANVAS_GEOM.GAP_Y
            rowMaxH = 0
          }
          emitSubtreeLayout(box, leafX, curY, out)
          leafX += box.w + CANVAS_GEOM.GAP_X
          rowMaxH = Math.max(rowMaxH, box.h)
        }
        curY += rowMaxH + CANVAS_GEOM.SECTION_GAP_Y
      }
    }
    return out
  }

  // grid / horizontal / vertical：按分类顺序排序所有顶层节点，完整保留子树嵌套
  const scopeRank = (sc: ScopeCategory) => {
    const idx = SCOPE_ORDER.indexOf(sc)
    return idx === -1 ? 99 : idx
  }
  const sortedRoots = roots.slice().sort((a, b) => {
    const sr = scopeRank(a.scopeCategory) - scopeRank(b.scopeCategory)
    if (sr !== 0) return sr
    return a.sortOrder - b.sortOrder || a.id - b.id
  })

  if (mode === 'horizontal') {
    let curX = CANVAS_GEOM.ORIGIN_X
    for (const root of sortedRoots) {
      const box = measureSubtree(root, childrenMap, 0, 'horizontal')
      emitSubtreeLayout(box, curX, CANVAS_GEOM.ORIGIN_Y, out)
      curX += box.w + CANVAS_GEOM.SECTION_GAP_X
    }
    return out
  }

  if (mode === 'vertical') {
    let curY = CANVAS_GEOM.ORIGIN_Y
    for (const root of sortedRoots) {
      const box = measureSubtree(root, childrenMap, 0, 'vertical')
      emitSubtreeLayout(box, CANVAS_GEOM.ORIGIN_X, curY, out)
      curY += box.h + CANVAS_GEOM.SECTION_GAP_Y
    }
    return out
  }

  // mode === 'grid'：紧凑多列看板流式排布
  const maxBoardW = 2400
  let curX = CANVAS_GEOM.ORIGIN_X
  let curY = CANVAS_GEOM.ORIGIN_Y
  let rowH = 0
  for (const root of sortedRoots) {
    const box = measureSubtree(root, childrenMap, 0, 'grid')
    if (curX > CANVAS_GEOM.ORIGIN_X && curX + box.w > CANVAS_GEOM.ORIGIN_X + maxBoardW) {
      curX = CANVAS_GEOM.ORIGIN_X
      curY += rowH + CANVAS_GEOM.SECTION_GAP_Y
      rowH = 0
    }
    emitSubtreeLayout(box, curX, curY, out)
    curX += box.w + CANVAS_GEOM.SECTION_GAP_X
    rowH = Math.max(rowH, box.h)
  }
  return out
}

/**
 * 仅整理某单个容器内部的子树（保持该容器左上角位置不变，并按需扩张/收缩自身及祖先容器）
 */
export function computeSingleContainerAutoLayout(
  nodes: WorkspaceNode[],
  containerId: number,
): LayoutPatchItem[] {
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const target = byId.get(containerId)
  if (!target || !isContainerType(target.nodeType)) return []

  const childrenMap = new Map<number, WorkspaceNode[]>()
  for (const n of nodes) {
    if (n.parentId != null && byId.has(n.parentId)) {
      const list = childrenMap.get(n.parentId) || []
      list.push(n)
      childrenMap.set(n.parentId, list)
    }
  }
  const depthMap = computeNodeDepthMap(nodes)
  const depth = depthMap.get(containerId) ?? 0
  const box = measureSubtree(target, childrenMap, depth, 'category')

  const out: LayoutPatchItem[] = []
  const originX = target.canvasX ?? CANVAS_GEOM.ORIGIN_X
  const originY = target.canvasY ?? CANVAS_GEOM.ORIGIN_Y
  emitSubtreeLayout(box, originX, originY, out)

  // 将本次更新先应用到虚拟快照，再沿祖先链自动扩张包络
  const virtualNodes = applyPatchesToVirtualNodes(nodes, out)
  const ancestorPatches = computeAncestorEnvelopePatches(virtualNodes, [containerId])
  return mergeLayoutPatches(out, ancestorPatches)
}

/**
 * 将布局变更应用到内存节点副本，便于继续做祖先包络计算
 */
export function applyPatchesToVirtualNodes(
  nodes: WorkspaceNode[],
  patches: Array<{
    id: number
    canvasX?: number
    canvasY?: number
    canvasW?: number
    canvasH?: number
    parentId?: number | null
    clearParent?: boolean
  }>,
): WorkspaceNode[] {
  const patchMap = new Map(patches.map((p) => [p.id, p]))
  return nodes.map((n) => {
    const p = patchMap.get(n.id)
    if (!p) return n
    return {
      ...n,
      canvasX: p.canvasX ?? n.canvasX,
      canvasY: p.canvasY ?? n.canvasY,
      canvasW: p.canvasW ?? n.canvasW,
      canvasH: p.canvasH ?? n.canvasH,
      parentId: p.clearParent ? null : p.parentId !== undefined ? p.parentId : n.parentId,
    }
  })
}

export function mergeLayoutPatches(base: LayoutPatchItem[], extra: LayoutPatchItem[]): LayoutPatchItem[] {
  const map = new Map<number, LayoutPatchItem>()
  for (const item of base) map.set(item.id, { ...item })
  for (const item of extra) {
    const prev = map.get(item.id)
    map.set(item.id, prev ? { ...prev, ...item } : { ...item })
  }
  return Array.from(map.values())
}

/**
 * 自由摆放后，沿父链自底向上扩张祖先容器尺寸（只扩不缩，绝不打乱容器内其他自由摆放的兄弟节点）
 */
export function computeAncestorEnvelopePatches(
  virtualNodes: WorkspaceNode[],
  changedNodeIds: number[],
): LayoutPatchItem[] {
  const mutable = new Map<number, WorkspaceNode>(virtualNodes.map((n) => [n.id, { ...n }]))
  const depthMap = computeNodeDepthMap(virtualNodes)

  // 收集所有受影响的祖先容器 ID，并按深度从深到浅处理（确保内层先扩完，外层再包住内层）
  const ancestorIds = new Set<number>()
  for (const id of changedNodeIds) {
    let cur = mutable.get(id)
    const guard = new Set<number>()
    while (cur && cur.parentId != null && !guard.has(cur.parentId)) {
      guard.add(cur.parentId)
      const parent = mutable.get(cur.parentId)
      if (!parent || !isContainerType(parent.nodeType)) break
      ancestorIds.add(parent.id)
      cur = parent
    }
  }

  const orderedAncestors = Array.from(ancestorIds).sort((a, b) => (depthMap.get(b) ?? 0) - (depthMap.get(a) ?? 0))
  const patches: LayoutPatchItem[] = []

  for (const cid of orderedAncestors) {
    const container = mutable.get(cid)
    if (!container) continue
    const kids = Array.from(mutable.values()).filter((n) => n.parentId === cid)
    if (!kids.length) continue

    const curX = container.canvasX ?? CANVAS_GEOM.ORIGIN_X
    const curY = container.canvasY ?? CANVAS_GEOM.ORIGIN_Y
    const curW = container.canvasW ?? CANVAS_GEOM.MIN_CONTAINER_W
    const curH = container.canvasH ?? CANVAS_GEOM.MIN_EMPTY_CONTAINER_H
    const curRight = curX + curW
    const curBottom = curY + curH

    let minChildX = Infinity
    let minChildY = Infinity
    let maxChildRight = -Infinity
    let maxChildBottom = -Infinity

    for (const k of kids) {
      const kx = k.canvasX ?? CANVAS_GEOM.ORIGIN_X
      const ky = k.canvasY ?? CANVAS_GEOM.ORIGIN_Y
      const kw = k.canvasW ?? (isContainerType(k.nodeType) ? CANVAS_GEOM.MIN_CONTAINER_W : CANVAS_GEOM.LEAF_W)
      const kh = k.canvasH ?? (isContainerType(k.nodeType) ? CANVAS_GEOM.MIN_EMPTY_CONTAINER_H : CANVAS_GEOM.LEAF_H)
      minChildX = Math.min(minChildX, kx)
      minChildY = Math.min(minChildY, ky)
      maxChildRight = Math.max(maxChildRight, kx + kw)
      maxChildBottom = Math.max(maxChildBottom, ky + kh)
    }

    const reqLeft = Math.min(curX, minChildX - CANVAS_GEOM.PAD_X)
    const reqRight = Math.max(curRight, maxChildRight + CANVAS_GEOM.PAD_X)
    const nextW = Math.max(CANVAS_GEOM.MIN_CONTAINER_W, reqRight - reqLeft)
    const descH = estimateContainerDescHeight(container.description, nextW)
    const topAllowance = CANVAS_GEOM.HEADER_H + descH + CANVAS_GEOM.PAD_TOP

    const reqTop = Math.min(curY, minChildY - topAllowance)
    const reqBottom = Math.max(curBottom, maxChildBottom + CANVAS_GEOM.PAD_BOTTOM)
    const nextH = Math.max(CANVAS_GEOM.MIN_EMPTY_CONTAINER_H, reqBottom - reqTop)

    const rx = Math.round(reqLeft)
    const ry = Math.round(reqTop)
    const rw = Math.round(nextW)
    const rh = Math.round(nextH)

    if (
      Math.abs(rx - curX) >= 1 ||
      Math.abs(ry - curY) >= 1 ||
      Math.abs(rw - curW) >= 1 ||
      Math.abs(rh - curH) >= 1
    ) {
      container.canvasX = rx
      container.canvasY = ry
      container.canvasW = rw
      container.canvasH = rh
      patches.push({ id: cid, canvasX: rx, canvasY: ry, canvasW: rw, canvasH: rh })
    }
  }

  return patches
}

/**
 * 计算容器内新增子节点的整齐落点（避免与现有兄弟节点重叠）
 */
export function computeNewChildPosition(
  nodes: WorkspaceNode[],
  parentId: number,
  childWidth: number,
  childHeight: number,
): { x: number; y: number } {
  const parent = nodes.find((n) => n.id === parentId)
  if (!parent) return { x: CANVAS_GEOM.ORIGIN_X, y: CANVAS_GEOM.ORIGIN_Y }

  const px = parent.canvasX ?? CANVAS_GEOM.ORIGIN_X
  const py = parent.canvasY ?? CANVAS_GEOM.ORIGIN_Y
  const pw = parent.canvasW ?? CANVAS_GEOM.MIN_CONTAINER_W
  const descH = estimateContainerDescHeight(parent.description, pw)
  const contentTop = py + CANVAS_GEOM.HEADER_H + descH + CANVAS_GEOM.PAD_TOP
  const contentLeft = px + CANVAS_GEOM.PAD_X

  const siblings = nodes
    .filter((n) => n.parentId === parentId)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id)

  if (!siblings.length) {
    return { x: Math.round(contentLeft), y: Math.round(contentTop) }
  }

  // 紧跟最后一个兄弟节点右侧，如果超过行宽上限则换到下一行起始位置
  const last = siblings[siblings.length - 1]
  const lx = last.canvasX ?? contentLeft
  const ly = last.canvasY ?? contentTop
  const lw = last.canvasW ?? (isContainerType(last.nodeType) ? CANVAS_GEOM.MIN_CONTAINER_W : CANVAS_GEOM.LEAF_W)
  const depthMap = computeNodeDepthMap(nodes)
  const maxRowW = getMaxRowWidth(depthMap.get(parentId) ?? 0, parent.nodeType === 'SEQUENCE', 'category')

  const tryX = lx + lw + CANVAS_GEOM.GAP_X
  if (tryX + childWidth <= contentLeft + maxRowW) {
    return { x: Math.round(tryX), y: Math.round(ly) }
  }

  // 换行到所有兄弟底部之下
  let maxBottom = contentTop
  for (const s of siblings) {
    const sy = s.canvasY ?? contentTop
    const sh = s.canvasH ?? (isContainerType(s.nodeType) ? CANVAS_GEOM.MIN_EMPTY_CONTAINER_H : CANVAS_GEOM.LEAF_H)
    maxBottom = Math.max(maxBottom, sy + sh)
  }
  return { x: Math.round(contentLeft), y: Math.round(maxBottom + CANVAS_GEOM.GAP_Y) }
}

/**
 * 计算矩形相交面积占比（相对于 draggedRect）
 */
export function computeOverlapRatio(dragged: LayoutRect, target: LayoutRect): number {
  const ix1 = Math.max(dragged.x, target.x)
  const iy1 = Math.max(dragged.y, target.y)
  const ix2 = Math.min(dragged.x + dragged.w, target.x + target.w)
  const iy2 = Math.min(dragged.y + dragged.h, target.y + target.h)
  if (ix2 <= ix1 || iy2 <= iy1) return 0
  const interArea = (ix2 - ix1) * (iy2 - iy1)
  const dragArea = Math.max(1, dragged.w * dragged.h)
  return interArea / dragArea
}

/**
 * 判断拖拽落点应当归属哪个容器：
 * - 优先命中深度最深（同深度面积最小）的合法容器
 * - 若未命中任何容器但与原父容器仍有 >= 22% 重叠（表示用户在原容器内边缘自由微调），保持原父容器并后续自动扩张包络
 * - 若彻底移出原父容器且未落入其他容器，则返回 null（脱离到顶层）
 */
export function resolveDropTargetContainer(params: {
  draggedNode: WorkspaceNode
  draggedRect: LayoutRect
  pointerWorld: { x: number; y: number }
  allNodes: WorkspaceNode[]
  containers: WorkspaceNode[]
  getRect: (n: WorkspaceNode) => LayoutRect
}): { targetParentId: number | null; action: 'stay' | 'move_in' | 'move_out' } {
  const { draggedNode, draggedRect, pointerWorld, allNodes, containers, getRect } = params
  const excludedIds = collectSubtreeIds(allNodes, draggedNode.id)
  const depthMap = computeNodeDepthMap(allNodes)
  const draggedIsContainer = isContainerType(draggedNode.nodeType)
  const draggedSubtreeH = draggedIsContainer ? computeContainerSubtreeHeight(allNodes, draggedNode.id) : 0

  // 卡片用中心点判定最直观；拖动大型容器时用鼠标指针所在世界坐标更精准
  const probeX = draggedIsContainer ? pointerWorld.x : draggedRect.x + draggedRect.w / 2
  const probeY = draggedIsContainer ? pointerWorld.y : draggedRect.y + draggedRect.h / 2

  const hits = containers
    .filter((c) => {
      if (excludedIds.has(c.id)) return false
      if (draggedIsContainer) {
        const targetDepth = depthMap.get(c.id) ?? 0
        if (targetDepth + 1 + draggedSubtreeH > CANVAS_GEOM.MAX_CONTAINER_DEPTH) return false
      }
      const r = getRect(c)
      return probeX >= r.x && probeX <= r.x + r.w && probeY >= r.y && probeY <= r.y + r.h
    })
    .sort((a, b) => {
      const depthDiff = (depthMap.get(b.id) ?? 0) - (depthMap.get(a.id) ?? 0)
      if (depthDiff !== 0) return depthDiff
      const ra = getRect(a)
      const rb = getRect(b)
      return ra.w * ra.h - rb.w * rb.h
    })

  const bestHit = hits[0] ?? null
  const origParentId = draggedNode.parentId

  if (bestHit) {
    if (bestHit.id === origParentId) {
      return { targetParentId: origParentId, action: 'stay' }
    }
    return { targetParentId: bestHit.id, action: 'move_in' }
  }

  // 未命中任何容器：如果原来在某容器内，检查是否只是贴边微调（保留 22% 以上重叠视为仍在容器内扩张）
  if (origParentId != null) {
    const origParent = allNodes.find((n) => n.id === origParentId)
    if (origParent) {
      const origRect = getRect(origParent)
      if (computeOverlapRatio(draggedRect, origRect) >= 0.22) {
        return { targetParentId: origParentId, action: 'stay' }
      }
    }
    return { targetParentId: null, action: 'move_out' }
  }

  return { targetParentId: null, action: 'stay' }
}
