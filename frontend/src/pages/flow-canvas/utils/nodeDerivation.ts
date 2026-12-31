import {
  getToolInputParams,
  inputBindingIds,
  nodeMatchesModality,
  type ToolInputBinding,
  type ToolInputParam,
} from '../../workspace/toolInputs'
import type { FlowCanvasNode, WorkflowEdge } from '../types'

/**
 * Flow 画布输入槽位清单（文本节点仅用于画布阅读，不参与工具连线接入）。
 */
export function getFlowToolInputParams(node: FlowCanvasNode): ToolInputParam[] {
  return getToolInputParams(node)
}

/** Flow 画布输入槽位绑定解析（显式绑定优先，其余按模态落位，支持 TEXT 上游） */
export function resolveFlowInputBindings(
  node: FlowCanvasNode,
  upstream: FlowCanvasNode[],
): ToolInputBinding[] {
  const inputs = node.params?.inputs || {}
  const taken = new Set<string>()
  const bindings: ToolInputBinding[] = getFlowToolInputParams(node).map((param) => {
    const hits = inputBindingIds(inputs[param.key])
      .map((id) => upstream.find((u) => u.id === id))
      .filter((u): u is FlowCanvasNode => Boolean(u))
    hits.forEach((u) => taken.add(u.id))
    return { param, nodes: hits }
  })
  const rest = upstream.filter((u) => !taken.has(u.id))
  for (const b of bindings) {
    if (b.param.action) continue
    if (!b.param.multiple && b.nodes.length) continue
    for (;;) {
      const i = rest.findIndex((u) => nodeMatchesModality(u, b.param.modality))
      if (i < 0) break
      b.nodes.push(rest[i])
      rest.splice(i, 1)
      if (!b.param.multiple) break
    }
  }
  return bindings
}

/** 判断两个节点间是否允许连线（供拖线高亮与磁吸提示复用，与 connectEdge 规则完全一致） */
export function canConnectFlowNodes(
  from: FlowCanvasNode,
  to: FlowCanvasNode,
  edges: WorkflowEdge[],
  slotKey?: string,
): boolean {
  if (!from || !to || from.id === to.id || to.type !== 'tool') return false
  // 环检测
  const adj = new Map<string, string[]>()
  for (const e of edges) {
    const list = adj.get(e.from) || []
    list.push(e.to)
    adj.set(e.from, list)
  }
  const visited = new Set<string>()
  const stack = [to.id]
  while (stack.length) {
    const cur = stack.pop()!
    if (cur === from.id) return false
    if (visited.has(cur)) continue
    visited.add(cur)
    for (const nxt of adj.get(cur) || []) stack.push(nxt)
  }
  const params = getFlowToolInputParams(to)
  if (slotKey) {
    const pDef = params.find((p) => p.key === slotKey)
    return Boolean(pDef && nodeMatchesModality(from, pDef.modality))
  }
  return params.some((p) => !p.action && nodeMatchesModality(from, p.modality))
}

/** 判断一批节点中是否存在任何上下游连线（无上下游连线的孤立节点删除免确认，可 Ctrl+Z 撤销） */
export function hasAnyConnectedEdges(nodeIds: string[], edges: WorkflowEdge[]): boolean {
  if (!nodeIds.length || !edges.length) return false
  const idSet = new Set(nodeIds)
  return edges.some((e) => idSet.has(e.from) || idSet.has(e.to))
}

/** 获取节点对素材库的弱定位 ID（兼容旧字段 materialNodeId） */
export function getVaultPointerId(node: Pick<FlowCanvasNode, 'vaultNodeId' | 'materialNodeId'>): number | null {
  if (node.vaultNodeId != null) return node.vaultNodeId
  if (node.materialNodeId != null) return node.materialNodeId
  return null
}

/** 计算指定工具节点当前所有连线上游的输入签名（纯前端实时计算，零库字段耦合） */
export function computeUpstreamSignature(
  nodeId: string,
  nodes: FlowCanvasNode[],
  edges: WorkflowEdge[],
): string {
  const upstreamIds = edges
    .filter((e) => e.to === nodeId)
    .map((e) => e.from)
    .sort()
  if (!upstreamIds.length) return ''
  const byId = new Map(nodes.map((n) => [n.id, n]))
  return upstreamIds
    .map((id) => {
      const u = byId.get(id)
      if (!u) return `${id}:missing`
      return `${id}:${u.outputFileRef || u.outputUrl || ''}:${u.content || ''}:${u.outputUpdatedAt || 0}`
    })
    .join('|')
}

/**
 * 纯前端派生判断：工具节点是否「上游已更新（Stale）」
 * - 仅对已有成片且当前不在运行中的工具节点生效
 * - 若上游任一连线节点（图像/视频/TEXT 剧本）的产物、正文或时间戳晚于本节点上次运行，则返回 true
 */
export function isNodeStale(
  node: FlowCanvasNode,
  nodes: FlowCanvasNode[],
  edges: WorkflowEdge[],
): boolean {
  if (node.type !== 'tool' || !node.outputUrl || node.status === 'running') return false
  const incoming = edges.filter((e) => e.to === node.id)
  if (!incoming.length) return false

  if (node.lastRunInputSignature != null) {
    const curSig = computeUpstreamSignature(node.id, nodes, edges)
    if (curSig !== node.lastRunInputSignature) return true
  }

  if (node.outputUpdatedAt != null && node.outputUpdatedAt > 0) {
    const byId = new Map(nodes.map((n) => [n.id, n]))
    for (const e of incoming) {
      const u = byId.get(e.from)
      if (u?.outputUpdatedAt && u.outputUpdatedAt > node.outputUpdatedAt) {
        return true
      }
    }
  }
  return false
}

/** 计算节点出度表（用于视图层对出度 >= 3 的高复用母版连线自动淡隐收束，消灭蜘蛛网） */
export function computeNodeOutDegree(edges: WorkflowEdge[]): Map<string, number> {
  const map = new Map<string, number>()
  for (const e of edges) {
    map.set(e.from, (map.get(e.from) || 0) + 1)
  }
  return map
}

/** 保留既有提示词中的 @引用 与 [区域N]/[框N]/[点N] 锚点，防止整体覆写误丢绑定 */
export function preservePromptAnchors(prevPrompt: string, nextPrompt: string): string {
  // 中文场景下序列化 @标题 可能不加空格（如 "@女主站在雨巷，"），按长度上限与常见动词边界收紧，防止误吞整句粘回旧文
  const spaceAnchors = prevPrompt.match(/\[(?:区域|框|点)\d+\]/g) || []
  const rawMentions = prevPrompt.match(/@[^\s，。！？,.;；：:、()（）]{1,12}/g) || []
  const mentions = rawMentions.filter((m) => {
    const name = m.slice(1)
    // 含明显长句子特征（超过8字且无分隔）不强行作为短引用死保
    return name.length <= 8
  })
  const anchors = [...spaceAnchors, ...mentions]
  if (!anchors.length) return nextPrompt
  const missing = Array.from(new Set(anchors)).filter((a) => !nextPrompt.includes(a))
  if (!missing.length) return nextPrompt
  return `${missing.join(' ')} ${nextPrompt}`.trim()
}
