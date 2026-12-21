import { useWorkflowStore } from '../workflowStore'
import type { FlowCanvasCallbacks, FlowExecutedToolCallRecord, FlowLatencyMetrics } from './flowTypes'
import { useFlowVoiceStore } from './flowVoiceStore'

export interface L0MatchResult {
  handled: boolean
  reply: string
  actionSummary: string
  metrics: FlowLatencyMetrics
  selectOnly?: boolean
  focusNodeId?: string
  executedToolCall?: FlowExecutedToolCallRecord
}

const stripPunct = (s: string) =>
  s
    .trim()
    .replace(/[，。！？、,.!?\s~～…]+/g, '')
    .toLowerCase()

const CN_NUM: Record<string, number> = {
  '1': 1, 一: 1, 第一: 1, 第一个: 1, '1号': 1, 一号: 1, 选1: 1, 选一: 1,
  '2': 2, 二: 2, 第二: 2, 第二个: 2, '2号': 2, 二号: 2, 选2: 2, 选二: 2,
  '3': 3, 三: 3, 第三: 3, 第三个: 3, '3号': 3, 三号: 3, 选3: 3, 选三: 3,
  '4': 4, 四: 4, 第四: 4, 第四个: 4, '4号': 4, 四号: 4, 选4: 4, 选四: 4,
  '5': 5, 五: 5, 第五: 5, 第五个: 5, '5号': 5, 五号: 5, 选5: 5, 选五: 5,
}

let lastMarkFiredAt = 0

/**
 * 纯 OS 级零延迟手势拦截轨（< 10ms，零 LLM 开销）：
 * 全部画布业务语义（创建/更新/连线/模型切换/清空/编组/视口等）均交由模型理解与工具调用，
 * 此处仅保留必须瞬时响应的 5 类确定性系统手势：
 * 1. 视频/播放态“标记”起音回溯（interim 抢跑）
 * 2. Soft-Commit 备选秒切（仅当 flow.softCommitAlt 活跃时）
 * 3. 待确认安全闸门（运行 / 删除）的“确认 / 取消”
 * 4. 歧义候选 #1-#5 快选（仅当 flow.candidateBadges 活跃时）
 * 5. 全局撤销 / 重做
 */
export function tryHandleFlowL0(
  rawText: string,
  isInterim: boolean,
  onsetPerfMs: number,
  callbacks: FlowCanvasCallbacks,
): L0MatchResult | null {
  const t0 = performance.now()
  const clean = stripPunct(rawText)
  if (!clean) return null

  const flow = useFlowVoiceStore.getState()
  const wf = useWorkflowStore.getState()

  // 1) 视频/时间轴起音回溯打点
  if (clean === '标记' || clean === '打点' || clean.endsWith('标记') || clean === '入点' || clean === '出点') {
    const now = performance.now()
    if (now - lastMarkFiredAt < 900) return null
    lastMarkFiredAt = now
    const deltaMs = Math.max(0, Math.round(now - onsetPerfMs))
    flow.pushVideoMark(deltaMs, isInterim ? 'interim 起音回溯' : 'final 回溯')
    return {
      handled: true,
      reply: `已按开口时刻打点（回溯 ${deltaMs}ms）`,
      actionSummary: 'L0 打点标记',
      metrics: {
        path: 'L0-mark',
        canvasExecMs: Math.round(performance.now() - t0),
        totalMs: deltaMs,
        note: isInterim ? 'interim起音回溯' : 'final起音回溯',
      },
    }
  }

  if (isInterim) return null

  // 2) Soft-Commit 乐观软执行秒切（仅当备选活跃时）
  if (
    flow.softCommitAlt &&
    flow.softCommitAlt.expiresAt > Date.now() &&
    ['换另一个', '换另一条', '不是这个换另一个', '不是这条换另一条', '换那个', '换成另一个', '换另一根'].includes(clean)
  ) {
    const alt = flow.softCommitAlt
    flow.clearSoftCommitAlt()
    if (wf.wfUndoStack.length === alt.undoStackLenAfter) {
      const reply = alt.applyAlternative()
      const execMs = Math.round(performance.now() - t0)
      return {
        handled: true,
        reply,
        actionSummary: `Soft-Commit 切换 ${alt.altLabel}`,
        metrics: { path: 'L0-cmd', canvasExecMs: execMs, totalMs: execMs, note: '软执行切换' },
      }
    }
  }

  // 3) 待确认安全闸门（运行 / 删除）
  if (flow.pendingConfirm) {
    if (['确认', '确定', '执行', '好', '好的', '可以', '删', '删吧', '删除吧', '运行吧', 'ok', 'yes'].includes(clean)) {
      const pc = flow.pendingConfirm
      flow.clearHighlights()
      pc.onConfirm()
      const execMs = Math.round(performance.now() - t0)
      return {
        handled: true,
        reply: pc.kind === 'delete' ? `已删除 ${pc.nodeIds.length} 个节点` : `已提交运行 ${pc.nodeIds.length} 个节点`,
        actionSummary: `确认${pc.kind === 'delete' ? '删除' : '运行'} ${pc.nodeIds.length} 节点`,
        metrics: { path: 'L0', canvasExecMs: execMs, totalMs: execMs, note: '确认执行' },
      }
    }
    if (['取消', '算了', '不要', '别', '先不', '停', 'no', 'cancel'].includes(clean)) {
      const pc = flow.pendingConfirm
      flow.clearHighlights()
      pc.onCancel?.()
      const execMs = Math.round(performance.now() - t0)
      return {
        handled: true,
        reply: '已取消',
        actionSummary: '取消待确认操作',
        metrics: { path: 'L0', canvasExecMs: execMs, totalMs: execMs, note: '已取消' },
      }
    }
  }

  // 4) 歧义反问候选编号快选
  const badges = flow.candidateBadges
  const badgeEntries = Object.entries(badges)
  if (badgeEntries.length > 0) {
    const num = CN_NUM[clean]
    if (num) {
      const hit = badgeEntries.find(([, idx]) => idx === num)
      if (hit) {
        const nodeId = hit[0]
        const node = wf.wfNodes.find((n) => n.id === nodeId)
        wf.setSelectedWfNodeIds([nodeId])
        callbacks.fitTargetNodes([nodeId], 0.22)
        flow.setCandidateBadges({})
        const execMs = Math.round(performance.now() - t0)
        return {
          handled: true,
          reply: `已定位 #${num} · ${node?.title || nodeId}`,
          actionSummary: `选中候选 #${num}`,
          selectOnly: true,
          focusNodeId: nodeId,
          metrics: { path: 'L0', canvasExecMs: execMs, totalMs: execMs, note: '候选消歧' },
        }
      }
    }
  }

  // 5) 全局撤销 / 重做
  if (['撤销', '撤回', '上一步', '退回', 'undo'].includes(clean)) {
    wf.undoWorkflow()
    flow.clearSoftCommitAlt()
    const execMs = Math.round(performance.now() - t0)
    return {
      handled: true,
      reply: '已撤销',
      actionSummary: '撤销',
      metrics: { path: 'L0', canvasExecMs: execMs, totalMs: execMs, note: '本地直达' },
    }
  }
  if (['重做', '恢复', '下一步', 'redo'].includes(clean)) {
    wf.redoWorkflow()
    const execMs = Math.round(performance.now() - t0)
    return {
      handled: true,
      reply: '已重做',
      actionSummary: '重做',
      metrics: { path: 'L0', canvasExecMs: execMs, totalMs: execMs, note: '本地直达' },
    }
  }

  return null
}
