/* ============================ 画布工具函数 ============================ */

import type { CanvasConnection, CanvasNodeData, ConnectionHandle, Position } from './canvasTypes'

/** 生成节点/连线唯一 id */
export function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

/** 按上限等比缩放节点尺寸 */
export function fitNodeSize(width: number, height: number, maxWidth = 640, maxHeight = 640) {
  const w = Math.max(1, width)
  const h = Math.max(1, height)
  const scale = Math.min(1, maxWidth / w, maxHeight / h)
  return { width: w * scale, height: h * scale }
}

/** 各类型节点默认尺寸/标题 */
export const NODE_SPECS: Record<string, { width: number; height: number; title: string }> = {
  image: { width: 340, height: 240, title: '图片' },
  text: { width: 340, height: 240, title: '文本' },
  video: { width: 420, height: 236, title: '视频' },
  audio: { width: 340, height: 120, title: '音频' },
  group: { width: 760, height: 480, title: '分组' },
}

/* ============================ 分组几何（移植自 infinite-canvas canvas-node-geometry.ts） ============================ */

/** 判断移动中的非分组节点中心是否落入某个分组矩形，返回可作为放置目标的分组（取最上层） */
export function findGroupDropTarget(movedIds: Set<string>, nodes: CanvasNodeData[]): CanvasNodeData | null {
  const movingNodes = nodes.filter((node) => movedIds.has(node.id) && node.type !== 'group')
  if (!movingNodes.length) return null
  return (
    [...nodes].reverse().find((group) => {
      if (group.type !== 'group' || movedIds.has(group.id)) return false
      return movingNodes.some((node) => {
        const centerX = node.position.x + node.width / 2
        const centerY = node.position.y + node.height / 2
        return (
          centerX >= group.position.x &&
          centerX <= group.position.x + group.width &&
          centerY >= group.position.y &&
          centerY <= group.position.y + group.height
        )
      })
    }) || null
  )
}

/** 将移动节点吸附进分组边界内并打上 groupId 标记 */
export function snapNodesIntoGroup(
  movedIds: Set<string>,
  nodes: CanvasNodeData[],
  group: CanvasNodeData,
): CanvasNodeData[] {
  const movingNodes = nodes.filter((node) => movedIds.has(node.id) && node.type !== 'group')
  if (!movingNodes.length) return nodes
  const pad = 24
  const bounds = nodesBounds(movingNodes)
  if (!bounds) return nodes
  const left = group.position.x + pad
  const top = group.position.y + pad
  const right = group.position.x + group.width - pad
  const bottom = group.position.y + group.height - pad
  const dx =
    bounds.maxX - bounds.minX > right - left
      ? left - bounds.minX
      : bounds.minX < left
        ? left - bounds.minX
        : bounds.maxX > right
          ? right - bounds.maxX
          : 0
  const dy =
    bounds.maxY - bounds.minY > bottom - top
      ? top - bounds.minY
      : bounds.minY < top
        ? top - bounds.minY
        : bounds.maxY > bottom
          ? bottom - bounds.maxY
          : 0
  return nodes.map((node) => {
    if (!movedIds.has(node.id) || node.type === 'group') return node
    return {
      ...node,
      position: { x: node.position.x + dx, y: node.position.y + dy },
      metadata: { ...node.metadata, groupId: group.id },
    }
  })
}

/** 根据几何包含关系计算节点实际所属分组（拖出分组边界后自动解组用） */
export function findContainingGroupId(node: CanvasNodeData, nodes: CanvasNodeData[]): string | undefined {
  const centerX = node.position.x + node.width / 2
  const centerY = node.position.y + node.height / 2
  return (
    [...nodes]
      .reverse()
      .find(
        (group) =>
          group.type === 'group' &&
          group.id !== node.id &&
          centerX >= group.position.x &&
          centerX <= group.position.x + group.width &&
          centerY >= group.position.y &&
          centerY <= group.position.y + group.height,
      )?.id || undefined
  )
}

/** 按子节点包围盒 + padding 计算分组自适应矩形（边距留白稍大，避免子节点贴边） */
export function computeGroupFit(nodes: CanvasNodeData[], groupId: string, pad = 56): { position: Position; width: number; height: number } | null {
  const children = nodes.filter((node) => node.metadata?.groupId === groupId)
  const bounds = nodesBounds(children)
  if (!bounds) return null
  return {
    position: { x: bounds.minX - pad, y: bounds.minY - pad },
    width: bounds.maxX - bounds.minX + pad * 2,
    height: bounds.maxY - bounds.minY + pad * 2,
  }
}

/** 取分组直接子节点 */
export function groupChildren(nodes: CanvasNodeData[], groupId: string): CanvasNodeData[] {
  return nodes.filter((node) => node.metadata?.groupId === groupId)
}

/* ============================ 层级排序 ============================ */

/** 渲染顺序：group 最底，其余按 zOrder（缺省 0）稳定排序 */
export function sortNodesForRender(nodes: CanvasNodeData[]): CanvasNodeData[] {
  return [...nodes]
    .map((node, index) => ({ node, index }))
    .sort((a, b) => {
      if (a.node.type === 'group' && b.node.type !== 'group') return -1
      if (a.node.type !== 'group' && b.node.type === 'group') return 1
      const za = a.node.zOrder ?? 0
      const zb = b.node.zOrder ?? 0
      if (za !== zb) return za - zb
      return a.index - b.index
    })
    .map((entry) => entry.node)
}

/** 置顶/置底：返回需要更新的节点 zOrder 映射 */
export function reorderZ(
  nodes: CanvasNodeData[],
  targetIds: string[],
  direction: 'front' | 'back',
): Record<string, number> {
  const others = nodes.filter((node) => !targetIds.includes(node.id))
  const maxZ = others.reduce((acc, node) => Math.max(acc, node.zOrder ?? 0), 0)
  const minZ = others.reduce((acc, node) => Math.min(acc, node.zOrder ?? 0), 0)
  const updates: Record<string, number> = {}
  if (direction === 'front') {
    targetIds.forEach((id, i) => {
      updates[id] = maxZ + 1 + i
    })
  } else {
    targetIds.forEach((id, i) => {
      updates[id] = minZ - targetIds.length + i
    })
  }
  return updates
}

/* ============================ 画布整理：对齐 / 分布 / 网格化 ============================ */

export type AlignDirection = 'left' | 'right' | 'centerX' | 'top' | 'bottom' | 'centerY'

/** 布局矩形：对齐/分布/网格算法作用的最小接口（画布节点与布局单元通用） */
export type LayoutRect = { id: string; position: Position; width: number; height: number }

/** 布局单元：分组框（携带全部成员 id）或散节点 */
export type LayoutUnit = LayoutRect & { memberIds: string[] }

/**
 * 把节点集合打包为布局单元：分组框整体作为一个单元（尺寸=框自身），
 * 其子节点作为成员随单元移动；无分组归属的节点各自成单元。
 * 保证整理操作不会把子节点甩出分组框。
 */
export function buildLayoutUnits(nodes: CanvasNodeData[]): LayoutUnit[] {
  const units: LayoutUnit[] = []
  const consumed = new Set<string>()
  for (const group of nodes) {
    if (group.type !== 'group') continue
    const children = nodes.filter((node) => node.metadata?.groupId === group.id)
    const memberIds = [group.id, ...children.map((child) => child.id)]
    memberIds.forEach((id) => consumed.add(id))
    units.push({ id: group.id, position: group.position, width: group.width, height: group.height, memberIds })
  }
  for (const node of nodes) {
    if (consumed.has(node.id)) continue
    units.push({ id: node.id, position: node.position, width: node.width, height: node.height, memberIds: [node.id] })
  }
  return units
}

/** 把单元位移应用到节点集合（分组成员同步移动） */
export function applyUnitUpdates(nodes: CanvasNodeData[], units: LayoutUnit[], updates: Record<string, Position>): CanvasNodeData[] {
  if (!Object.keys(updates).length) return nodes
  const deltaById = new Map<string, Position>()
  units.forEach((unit) => {
    const delta = updates[unit.id]
    if (!delta) return
    unit.memberIds.forEach((id) => deltaById.set(id, delta))
  })
  return nodes.map((node) => {
    const delta = deltaById.get(node.id)
    if (!delta) return node
    return { ...node, position: { x: node.position.x + delta.x, y: node.position.y + delta.y } }
  })
}

/** 对齐（以选中矩形共同包围盒为基准），返回位移 */
export function alignNodes(nodes: LayoutRect[], direction: AlignDirection): Record<string, Position> {
  const bounds = nodesBounds(nodes)
  const updates: Record<string, Position> = {}
  if (!bounds) return updates
  for (const node of nodes) {
    switch (direction) {
      case 'left':
        updates[node.id] = { x: bounds.minX - node.position.x, y: 0 }
        break
      case 'right':
        updates[node.id] = { x: bounds.maxX - (node.position.x + node.width), y: 0 }
        break
      case 'centerX':
        updates[node.id] = { x: (bounds.minX + bounds.maxX) / 2 - (node.position.x + node.width / 2), y: 0 }
        break
      case 'top':
        updates[node.id] = { x: 0, y: bounds.minY - node.position.y }
        break
      case 'bottom':
        updates[node.id] = { x: 0, y: bounds.maxY - (node.position.y + node.height) }
        break
      case 'centerY':
        updates[node.id] = { x: 0, y: (bounds.minY + bounds.maxY) / 2 - (node.position.y + node.height / 2) }
        break
    }
  }
  return updates
}

/** 沿轴等距分布（至少 3 个矩形才有意义），返回位移 */
export function distributeNodes(nodes: LayoutRect[], axis: 'x' | 'y'): Record<string, Position> {
  const updates: Record<string, Position> = {}
  if (nodes.length < 3) return updates
  const sorted = [...nodes].sort((a, b) =>
    axis === 'x' ? a.position.x - b.position.x : a.position.y - b.position.y,
  )
  const first = sorted[0]
  const last = sorted[sorted.length - 1]
  if (axis === 'x') {
    const total = last.position.x + last.width - first.position.x
    const sumSizes = sorted.reduce((acc, node) => acc + node.width, 0)
    const gap = (total - sumSizes) / (sorted.length - 1)
    let cursor = first.position.x
    for (const node of sorted) {
      updates[node.id] = { x: cursor - node.position.x, y: 0 }
      cursor += node.width + gap
    }
  } else {
    const total = last.position.y + last.height - first.position.y
    const sumSizes = sorted.reduce((acc, node) => acc + node.height, 0)
    const gap = (total - sumSizes) / (sorted.length - 1)
    let cursor = first.position.y
    for (const node of sorted) {
      updates[node.id] = { x: 0, y: cursor - node.position.y }
      cursor += node.height + gap
    }
  }
  return updates
}

/** 网格化布局（列数/间距可调，起点取原包围盒左上角），返回位移 */
export function gridLayoutNodes(nodes: LayoutRect[], options?: { cols?: number; gap?: number }): Record<string, Position> {
  if (nodes.length === 0) return {}
  const cols = options?.cols ?? 4
  const gap = options?.gap ?? 60
  const bounds = nodesBounds(nodes)
  if (!bounds) return {}
  const updates: Record<string, Position> = {}
  // 列宽/行高取该列/行内节点最大值，保证不重叠
  const colWidths = new Array(cols).fill(0)
  const rows = Math.ceil(nodes.length / cols)
  const rowHeights = new Array(rows).fill(0)
  nodes.forEach((node, i) => {
    const col = i % cols
    const row = Math.floor(i / cols)
    colWidths[col] = Math.max(colWidths[col], node.width)
    rowHeights[row] = Math.max(rowHeights[row], node.height)
  })
  const colX = new Array(cols).fill(0)
  let accX = 0
  for (let c = 0; c < cols; c++) {
    colX[c] = accX
    accX += colWidths[c] + gap
  }
  const rowY = new Array(rows).fill(0)
  let accY = 0
  for (let r = 0; r < rows; r++) {
    rowY[r] = accY
    accY += rowHeights[r] + gap
  }
  nodes.forEach((node, i) => {
    const col = i % cols
    const row = Math.floor(i / cols)
    updates[node.id] = {
      x: bounds.minX + colX[col] - node.position.x,
      y: bounds.minY + rowY[row] - node.position.y,
    }
  })
  return updates
}

/** 字节数格式化（图片信息条用） */
export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

/**
 * 连线落点锚点：从 source 拖出时落在目标节点左缘中点；从 target 拖出时落在其右缘中点
 */
export function getConnectionTargetAnchor(node: CanvasNodeData, handle: ConnectionHandle): Position {
  return handle.handleType === 'source'
    ? { x: node.position.x, y: node.position.y + node.height / 2 }
    : { x: node.position.x + node.width, y: node.position.y + node.height / 2 }
}

/** 规范化连线方向（from 在左 / to 在右），自连线返回 null */
export function normalizeConnection(
  nodeId: string,
  targetNodeId: string,
  handleType: 'source' | 'target',
): { fromNodeId: string; toNodeId: string } | null {
  if (nodeId === targetNodeId) return null
  return handleType === 'source'
    ? { fromNodeId: nodeId, toNodeId: targetNodeId }
    : { fromNodeId: targetNodeId, toNodeId: nodeId }
}

export function isConnectionExist(connections: CanvasConnection[], fromNodeId: string, toNodeId: string): boolean {
  return connections.some((conn) => conn.fromNodeId === fromNodeId && conn.toNodeId === toNodeId)
}

/** 计算一组节点的包围盒（世界坐标） */
export function nodesBounds(nodes: LayoutRect[]): { minX: number; minY: number; maxX: number; maxY: number } | null {
  if (nodes.length === 0) return null
  return nodes.reduce(
    (acc, node) => ({
      minX: Math.min(acc.minX, node.position.x),
      minY: Math.min(acc.minY, node.position.y),
      maxX: Math.max(acc.maxX, node.position.x + node.width),
      maxY: Math.max(acc.maxY, node.position.y + node.height),
    }),
    { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity },
  )
}

/** 从文件推断媒体类别 */
export function mediaKindFromFile(file: File): 'image' | 'video' | 'audio' | null {
  if (file.type.startsWith('image/')) return 'image'
  if (file.type.startsWith('video/')) return 'video'
  if (file.type.startsWith('audio/')) return 'audio'
  return null
}

/** 触发浏览器下载 */
export function downloadUrl(url: string, filename: string) {
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
}
