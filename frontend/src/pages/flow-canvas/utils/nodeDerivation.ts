import type { FlowCanvasGroup, FlowCanvasNode, WorkflowEdge } from '../types'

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
      return `${id}:${u.outputFileRef || u.outputUrl || ''}:${u.activeTakeId || ''}:${u.outputUpdatedAt || 0}`
    })
    .join('|')
}

/**
 * 纯前端派生判断：工具节点是否「上游已更新（Stale）」
 * - 仅对已有成片且当前不在运行中的工具节点生效
 * - 若上游任一连线节点的产物或时间戳晚于本节点上次运行，则返回 true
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

/** 能力推导（Duck-Typing）：计算一个分组（含配对侧）中可播放的视频节点 ID 集合 */
export function getGroupPlayableVideoIds(
  group: FlowCanvasGroup,
  nodes: FlowCanvasNode[],
): string[] {
  const scopeIds = new Set<string>(group.nodeIds)
  if (group.agentMeta?.pairedNodeIds?.length) {
    for (const id of group.agentMeta.pairedNodeIds) scopeIds.add(id)
  }
  return nodes
    .filter((n) => scopeIds.has(n.id) && n.kind === 'VIDEO' && Boolean(n.outputUrl))
    .map((n) => n.id)
}

/** 能力推导（Duck-Typing）：判断分组是否携带可互换的配对关系 */
export function hasGroupPairRelation(group: FlowCanvasGroup): boolean {
  return Boolean(group.agentMeta?.pairedNodeIds && group.agentMeta.pairedNodeIds.length > 0)
}
