import { streamFlowRoute, type FlowStreamDonePayload } from '../../workspace/flow/flowSseClient'
import { traceFlow } from '../../workspace/flow/flowTraceClient'
import { isAbortCommand, isFillerOnly } from '../../workspace/flow/flowTurnDetector'
import {
  FLOW_LLM_PRESETS,
  type FlowExecutedToolCallRecord,
  type FlowLatencyMetrics,
} from '../../workspace/flow/flowTypes'
import { useCanvasFlowStore } from '../stores/canvasFlowStore'
import { useCanvasGraphStore } from '../stores/canvasGraphStore'
import { buildFlowCanvasDigest } from './flowDigest'
import {
  createFlowExecContext,
  executeFlowCanvasToolCall,
  finalizeFlowExec,
} from './flowExecutor'
import { tryHandleCanvasFlowL0 } from './flowL0'

interface QueuedTurn {
  text: string
  onsetPerfMs: number
  releasePerfMs: number | null
  source: 'voice' | 'text'
}

interface ActiveTurn {
  epoch: number
  controller: AbortController
}

const MAX_REACT_HOPS = 3

/**
 * Flow 新版纯黑白画布双工协调器：
 * - 严格 FIFO 无损队列（连续说话不中断在途执行，排队语音以「，」合并无缝续接）
 * - 实时同步 busy 状态给 FlowAudioEngine（忙时 320ms / 闲时 380ms 动态收口）
 * - 有界 3 跳 Append-Only ReAct（复用 Hop-0 拓扑前缀命中百炼 KV Prefix Cache）
 * - 语音 + 文字统一入口共用同一队列、同一 ReAct 与同一历史上下文
 */
export class FlowCanvasCoordinator {
  private getProjectId: () => number | null
  private getHoveredNodeId: () => string | null
  private onBusyChange?: (busy: boolean) => void

  private turnEpoch = 0
  private queue: QueuedTurn[] = []
  private activeTurn: ActiveTurn | null = null
  private idleClearTimer: number | null = null

  constructor(
    getProjectId: () => number | null,
    getHoveredNodeId: () => string | null,
    onBusyChange?: (busy: boolean) => void,
  ) {
    this.getProjectId = getProjectId
    this.getHoveredNodeId = getHoveredNodeId
    this.onBusyChange = onBusyChange
  }

  private setBusy(busy: boolean) {
    this.onBusyChange?.(busy)
  }

  private clearIdleTimer() {
    if (this.idleClearTimer != null) {
      window.clearTimeout(this.idleClearTimer)
      this.idleClearTimer = null
    }
  }

  private scheduleIdleClear(ms = 3200) {
    this.clearIdleTimer()
    this.idleClearTimer = window.setTimeout(() => {
      const f = useCanvasFlowStore.getState()
      if (!this.activeTurn && !f.pendingConfirm) {
        f.setUserLiveText('')
        f.setAgentReply('')
        f.clearStreamingSteps()
        f.setErrorText(null)
        f.setShowIndexBadges(false)
        if (f.status !== 'idle') f.setStatus('idle')
      }
    }, ms)
  }

  abortAll() {
    this.turnEpoch += 1
    this.queue = []
    useCanvasFlowStore.getState().setQueuedCount(0)
    if (this.activeTurn) {
      const cur = this.activeTurn
      this.activeTurn = null
      cur.controller.abort()
    }
    this.setBusy(false)
    const f = useCanvasFlowStore.getState()
    f.clearStreamingSteps()
    f.setStatus('idle')
  }

  handleSpeechStart() {
    this.clearIdleTimer()
    const f = useCanvasFlowStore.getState()
    if (!this.activeTurn) f.setStatus('listening')
    f.setShowIndexBadges(true)
  }

  handleInterim(fullText: string, _onsetPerfMs: number, stableText?: string, stashText?: string) {
    this.clearIdleTimer()
    const f = useCanvasFlowStore.getState()
    f.setUserSplitText(stableText ?? fullText, stashText ?? '')
    const l0 = tryHandleCanvasFlowL0(fullText, true)
    if (l0.handled && l0.reply) {
      f.setAgentReply(l0.reply)
    }
  }

  handleFinal(rawText: string, onsetPerfMs: number, releasePerfMs: number | null, source: 'voice' | 'text' = 'voice') {
    const text = rawText.trim()
    if (!text) return
    const f = useCanvasFlowStore.getState()
    f.setErrorText(null)

    if (isAbortCommand(text)) {
      this.abortAll()
      f.setAgentReply('已停止')
      this.scheduleIdleClear(2600)
      return
    }

    if (source === 'voice' && isFillerOnly(text)) {
      if (!this.activeTurn) f.setStatus('idle')
      this.scheduleIdleClear(1200)
      return
    }

    // L0 <10ms 确定性手势（标记 / 确认 / 取消 / 色卡点选 / 撤销重做）
    const l0 = tryHandleCanvasFlowL0(text, false)
    if (l0.handled) {
      f.setUserLiveText(text)
      if (l0.reply) f.setAgentReply(l0.reply)
      const totalMs = Math.max(1, Math.round(performance.now() - (releasePerfMs ?? onsetPerfMs)))
      const metrics: FlowLatencyMetrics = { path: l0.path || 'L0', totalMs }
      f.setLastMetrics(metrics)
      f.appendHistory({ userText: text, reply: l0.reply || '', tools: [l0.path || 'L0'], metrics })
      if (!this.activeTurn) f.setStatus('idle')
      this.scheduleIdleClear()
      return
    }

    this.queue.push({ text, onsetPerfMs, releasePerfMs, source })
    f.setQueuedCount(this.queue.length)
    void this.drainQueue()
  }

  private async drainQueue() {
    if (this.activeTurn || this.queue.length === 0) return

    const batch = this.queue.splice(0, this.queue.length)
    useCanvasFlowStore.getState().setQueuedCount(0)

    const mergedText = batch.map((b) => b.text).join('，')
    const first = batch[0]
    const last = batch[batch.length - 1]
    await this.runSingleTurn(mergedText, first.onsetPerfMs, last.releasePerfMs)

    if (this.queue.length > 0) {
      void this.drainQueue()
    }
  }

  private async runSingleTurn(transcript: string, onsetPerfMs: number, releasePerfMs: number | null) {
    const pid = this.getProjectId()
    if (!pid) return

    const f = useCanvasFlowStore.getState()
    const preset = FLOW_LLM_PRESETS.find((p) => p.id === f.llmPresetId) || FLOW_LLM_PRESETS[0]
    const epoch = ++this.turnEpoch
    const controller = new AbortController()
    this.activeTurn = { epoch, controller }
    this.setBusy(true)

    f.setUserLiveText(transcript)
    f.setAgentReply('')
    f.clearStreamingSteps()
    f.setStatus('thinking')
    f.setShowIndexBadges(true)

    const tTurnStart = performance.now()
    const execCtx = createFlowExecContext(pid, this.getHoveredNodeId())
    const initialDigest = buildFlowCanvasDigest(this.getHoveredNodeId())
    const reactSteps: Array<{ tool_calls: FlowExecutedToolCallRecord[] }> = []
    const allToolNames: string[] = []
    const allExecuted: FlowExecutedToolCallRecord[] = []
    let finalReply = ''
    let firstToolMs: number | undefined
    const doneRef: { current: FlowStreamDonePayload | null } = { current: null }
    const seenErrSigs = new Set<string>()

    try {
      for (let hop = 0; hop < MAX_REACT_HOPS; hop++) {
        if (controller.signal.aborted || this.turnEpoch !== epoch) break

        const hopDigest = hop === 0 ? initialDigest : buildFlowCanvasDigest(this.getHoveredNodeId())
        const idToHandle = new Map<string, string>()
        for (const [h, id] of Object.entries(hopDigest.handle_map || {})) idToHandle.set(id, h)
        const fmt = (id: string) => idToHandle.get(id) || id

        const recentTurns = useCanvasFlowStore.getState().sessionTurns.map((t) => ({
          user: t.userText,
          reply: t.reply,
          tools: t.tools,
          ...(t.executedToolCalls?.length ? { tool_calls: t.executedToolCalls } : {}),
          ...(t.isDiscussion ? { is_discussion: true } : {}),
          created: t.createdNodeIds.map(fmt),
          affected: t.affectedNodeIds.map(fmt),
        }))

        const body = {
          transcript,
          autonomyMode: useCanvasFlowStore.getState().autonomyMode,
          provider: preset.provider,
          model: preset.model,
          topologyText: hopDigest.topology_text,
          ...(hop > 0 ? { initialTopologyText: initialDigest.topology_text, reactSteps } : {}),
          canvasDigest: {
            handle_map: hopDigest.handle_map,
            nodes: hopDigest.nodes.map((n) => ({
              id: n.id,
              index: n.index,
              ...(n.materialNodeId != null ? { materialNodeId: n.materialNodeId } : {}),
              ...(n.fileRef ? { fileRef: n.fileRef } : {}),
            })),
          },
          recentActions: useCanvasFlowStore.getState().recentActions,
          recentTurns,
          hoveredFileRef: execCtx.hoveredNodeId
            ? hopDigest.nodes.find((n) => n.id === execCtx.hoveredNodeId)?.fileRef
            : undefined,
        }

        const hopRecords: FlowExecutedToolCallRecord[] = []
        let hopHadError = false
        let hopNeedsInspect = false
        let hopReply = ''
        let pendingExec = Promise.resolve()

        await streamFlowRoute(
          pid,
          body,
          {
            onReplyDelta: (delta) => {
              if (this.turnEpoch !== epoch) return
              hopReply += delta
              useCanvasFlowStore.getState().setAgentReply(hopReply)
            },
            onToolCall: (tc) => {
              if (this.turnEpoch !== epoch) return
              if (firstToolMs === undefined) {
                firstToolMs = Math.round(performance.now() - tTurnStart)
              }
              pendingExec = pendingExec.then(async () => {
                if (this.turnEpoch !== epoch) return
                const res = await executeFlowCanvasToolCall(tc, execCtx)
                allToolNames.push(tc.name)
                const rec: FlowExecutedToolCallRecord = {
                  id: tc.id || `tc_${hop}_${hopRecords.length}`,
                  name: tc.name,
                  arguments: tc.arguments || {},
                  result: res.toolResultText,
                }
                hopRecords.push(rec)
                allExecuted.push(rec)
                if (res.uiSummary) {
                  useCanvasFlowStore.getState().pushStreamingStep(res.uiSummary)
                }
                if (!res.ok) {
                  const sig = `${tc.name}:${JSON.stringify(tc.arguments || {})}:${res.toolResultText}`
                  if (!seenErrSigs.has(sig)) {
                    seenErrSigs.add(sig)
                    hopHadError = true
                  }
                }
                if (res.needsReActInspect) hopNeedsInspect = true
              })
            },
            onDone: (payload) => {
              doneRef.current = payload
              if (payload.reply && !hopReply) hopReply = payload.reply
            },
            onError: (msg) => {
              useCanvasFlowStore.getState().setErrorText(msg)
            },
          },
          controller.signal,
        )

        await pendingExec
        if (hopReply) finalReply = hopReply

        if (hopRecords.length > 0 && (hopHadError || hopNeedsInspect) && hop + 1 < MAX_REACT_HOPS) {
          reactSteps.push({ tool_calls: hopRecords })
          continue
        }
        break
      }

      if (this.turnEpoch === epoch) {
        finalizeFlowExec(execCtx)
        const totalMs = Math.round(performance.now() - (releasePerfMs ?? tTurnStart))
        const doneSnap = doneRef.current
        const metrics: FlowLatencyMetrics = {
          path: 'L1-stream',
          ttftMs: doneSnap?.ttftMs,
          firstToolMs: firstToolMs ?? doneSnap?.firstToolMs,
          llmTotalMs: doneSnap?.llmTotalMs,
          serverTotalMs: doneSnap?.serverTotalMs,
          totalMs,
          escalated: doneSnap?.escalated,
          repaired: doneSnap?.repaired,
          promptTokens: doneSnap?.promptTokens,
          cachedTokens: doneSnap?.cachedTokens,
          reactHops: reactSteps.length + 1,
          modelLabel: doneSnap?.modelUsed || preset.shortLabel,
        }

        const st = useCanvasFlowStore.getState()
        st.setLastMetrics(metrics)
        if (finalReply) st.setAgentReply(finalReply)
        st.appendHistory({
          userText: transcript,
          reply: finalReply || st.streamingSteps.join(' · ') || '已执行',
          tools: allToolNames,
          metrics,
        })
        st.pushSessionTurn({
          userText: transcript,
          reply: finalReply,
          tools: allToolNames,
          executedToolCalls: allExecuted,
          isDiscussion: allToolNames.length === 0,
          createdNodeIds: execCtx.createdNodeIds,
          affectedNodeIds: execCtx.affectedNodeIds,
        })
        if (st.streamingSteps.length) {
          st.pushAction(st.streamingSteps.join('；'))
        }
        if (st.status === 'thinking') {
          st.setStatus('idle')
        }
        traceFlow('coord', 'turn_done', {
          textLen: transcript.length,
          tools: allToolNames,
          totalMs,
          firstToolMs,
          hops: reactSteps.length + 1,
        })
        this.scheduleIdleClear()
      }
    } catch (e: any) {
      if (!controller.signal.aborted && this.turnEpoch === epoch) {
        const msg = e?.message || '指令执行异常'
        useCanvasFlowStore.getState().setErrorText(msg)
        useCanvasFlowStore.getState().setStatus('error')
        this.scheduleIdleClear(3600)
      }
    } finally {
      if (this.activeTurn?.epoch === epoch) {
        this.activeTurn = null
      }
      this.setBusy(this.activeTurn !== null || this.queue.length > 0)
      void useCanvasGraphStore.getState().persistGraph()
    }
  }
}
