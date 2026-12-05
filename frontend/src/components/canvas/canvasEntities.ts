/* ============================ 节点构造与布局工具（Phase 4） ============================ */
/* 画布即真相：节点构造不再绑定 Script/Setting/Output 实体（N19/N31/N35），
   只有分镜组（shot-group）携带登记标记。所有内容/来路信息都在节点 metadata。 */

import type { CanvasNodeData, NodeImportedFrom, Position } from './canvasTypes'

/** 分镜（Shot）轻量形状（GET /episodes/{eid}/shots 返回项） */
export type ShotLite = {
  id: number
  episodeId: number
  sortOrder: number
  title?: string | null
  description?: string | null
  status?: string
  finalOutputId?: number | null
}

/* ---------------------------- 尺寸常量（N69 等面积自适应） ---------------------------- */

/** 文本节点：定宽、高度随正文 */
export const TEXT_NODE_W = 380
export const TEXT_NODE_H = 360

/** 媒体节点基准面积（等面积自适应：横图宽矮、竖图窄高，面积观感一致） */
export const MEDIA_NODE_AREA = 300 * 300

/** 宽高比上下限（防止极长图撑爆画布，§12-4） */
export const MEDIA_RATIO_MIN = 0.45
export const MEDIA_RATIO_MAX = 2.4

export const GROUP_PAD = 48

/** 分镜组默认尺寸 */
export const SHOT_GROUP_W = 760
export const SHOT_GROUP_H = 560

/** 组间距与落位基准（新分镜组放"创作区右缘→已登记组最右缘→全节点最右缘 +120px"） */
export const SHOT_GROUP_GAP = 120

let seq = 0
function bid(prefix: string): string {
  seq += 1
  return `${prefix}-n-${Date.now().toString(36)}-${seq}`
}

/* ---------------------------- 节点默认命名（N67） ---------------------------- */

const TYPE_NAME: Record<string, string> = {
  image: '图片',
  video: '视频',
  text: '文本',
  audio: '音频',
  group: '组',
}

/** 按类型顺序取下一个默认名：图片1、图片2…（取现有最大序号 +1） */
export function nextNodeTitle(nodes: CanvasNodeData[], type: string): string {
  const base = TYPE_NAME[type] || '节点'
  let max = 0
  for (const n of nodes) {
    if (n.type !== type) continue
    const m = /^(.+?)(\d+)$/.exec(n.title || '')
    if (m && m[1] === base) {
      const num = parseInt(m[2], 10)
      if (Number.isFinite(num) && num > max) max = num
    }
  }
  return `${base}${max + 1}`
}

/* ---------------------------- 等面积尺寸（N69） ---------------------------- */

/** 按真实宽高比在基准面积内取节点尺寸（完整显示不裁切，比例被钳制在上下限内） */
export function equalAreaSize(naturalWidth: number, naturalHeight: number): { width: number; height: number } {
  const w = Math.max(1, naturalWidth)
  const h = Math.max(1, naturalHeight)
  let ratio = w / h
  if (!Number.isFinite(ratio) || ratio <= 0) ratio = 1
  ratio = Math.min(MEDIA_RATIO_MAX, Math.max(MEDIA_RATIO_MIN, ratio))
  const height = Math.round(Math.sqrt(MEDIA_NODE_AREA / ratio))
  const width = Math.round(height * ratio)
  return { width, height }
}

/* ---------------------------- 基础节点构造 ---------------------------- */

export function makeTextNode(position: Position, opts?: { title?: string; content?: string; groupId?: string; width?: number; height?: number }): CanvasNodeData {
  return {
    id: bid('text'),
    type: 'text',
    title: opts?.title || '文本',
    position,
    width: opts?.width ?? TEXT_NODE_W,
    height: opts?.height ?? TEXT_NODE_H,
    metadata: {
      groupId: opts?.groupId,
      content: opts?.content ?? '',
      status: 'idle',
      fontSize: 14,
    },
  }
}

export function makeMediaNode(
  type: 'image' | 'video' | 'audio',
  position: Position,
  opts?: {
    title?: string
    groupId?: string
    fileRef?: string
    outputId?: number
    importedFrom?: NodeImportedFrom
    isFinal?: boolean
    refNodeIds?: string[]
    width?: number
    height?: number
  },
): CanvasNodeData {
  return {
    id: bid(type),
    type,
    title: opts?.title || '媒体',
    position,
    width: opts?.width ?? (type === 'audio' ? 340 : 300),
    height: opts?.height ?? (type === 'audio' ? 120 : 220),
    metadata: {
      groupId: opts?.groupId,
      fileRef: opts?.fileRef,
      content: opts?.fileRef ? `/api/files/${opts.fileRef}` : '',
      outputId: opts?.outputId,
      importedFrom: opts?.importedFrom,
      isFinal: opts?.isFinal,
      refNodeIds: opts?.refNodeIds,
      status: 'idle',
    },
  }
}

export function makeGroupNode(title: string, position: Position, width: number, height: number, groupId?: string): CanvasNodeData {
  return {
    id: bid('group'),
    type: 'group',
    title,
    position,
    width,
    height,
    metadata: groupId ? { groupId } : undefined,
  }
}

/* ---------------------------- 分镜组（登记标记） ---------------------------- */

/** 分镜组节点（type=group；metadata.shotId = Shot.id = 登记标记；组名=分镜标题同一字段 N56） */
export function makeShotGroupNode(shot: ShotLite, index: number, position: Position, groupId?: string): CanvasNodeData {
  return {
    id: bid('shot-group'),
    type: 'group',
    title: shot.title || `未命名分镜`,
    position,
    width: SHOT_GROUP_W,
    height: SHOT_GROUP_H,
    metadata: {
      groupId,
      kind: 'shot-group',
      shotId: shot.id,
      shotIndex: index,
    },
  }
}

/** 组内网格落位（新节点放进分镜组/素材区时的排布） */
export function groupGridPosition(index: number, group: { position: Position; width?: number }, opts?: { cols?: number; cellW?: number; cellH?: number; gap?: number; padTop?: number }): Position {
  const cols = opts?.cols ?? 3
  const cellW = opts?.cellW ?? 240
  const cellH = opts?.cellH ?? 200
  const gap = opts?.gap ?? 24
  const padTop = opts?.padTop ?? 56
  const col = index % cols
  const row = Math.floor(index / cols)
  return {
    x: group.position.x + 24 + col * (cellW + gap),
    y: group.position.y + padTop + row * (cellH + gap),
  }
}

/** 新分镜组落位基准：创作区内部右缘 → 已登记组最右缘 → 全节点最右缘 + 间距（§12-1） */
export function nextShotGroupPosition(nodes: CanvasNodeData[]): Position {
  const groups = nodes.filter((n) => n.type === 'group')
  const creationZone = groups.find((g) => g.title === '创作区')
  if (creationZone) {
    // 创作区内部右缘：区内最右成员的右缘 + 间距（无成员时贴区内左缘）
    const members = nodes.filter((n) => n.id !== creationZone.id && n.metadata?.groupId === creationZone.id)
    const innerRight = members.length ? Math.max(...members.map((m) => m.position.x + m.width)) : creationZone.position.x + 40
    return { x: innerRight + SHOT_GROUP_GAP, y: creationZone.position.y + 40 }
  }
  const shotGroups = groups.filter((g) => g.metadata?.shotId || (g.metadata?.kind === 'shot-group' && g.metadata?.entityId))
  if (shotGroups.length) {
    const right = Math.max(...shotGroups.map((g) => g.position.x + g.width))
    const y = Math.min(...shotGroups.map((g) => g.position.y))
    return { x: right + SHOT_GROUP_GAP, y }
  }
  if (nodes.length) {
    const right = Math.max(...nodes.map((n) => n.position.x + n.width))
    const y = Math.min(...nodes.map((n) => n.position.y))
    return { x: right + SHOT_GROUP_GAP, y }
  }
  return { x: 0, y: 0 }
}

/* ---------------------------- 内容工具 ---------------------------- */

/** 文本摘要（列表卡片 / 导入选择器首行） */
export function textExcerpt(content: string | undefined | null, max = 60): string {
  const flat = (content || '').replace(/\s+/g, ' ').trim()
  return flat.length > max ? flat.slice(0, max) + '…' : flat
}

/** 分镜组判定（新标记 shotId 或旧标记 kind=shot-group+entityId） */
export function isShotGroup(node: CanvasNodeData): boolean {
  const meta = node.metadata
  if (!meta || node.type !== 'group') return false
  return Boolean(meta.shotId) || (meta.kind === 'shot-group' && Boolean(meta.entityId))
}

/** 取分镜组的登记 Shot.id */
export function shotIdOfGroup(node: CanvasNodeData): number | null {
  if (!isShotGroup(node)) return null
  const meta = node.metadata!
  return meta.shotId ?? meta.entityId ?? null
}
