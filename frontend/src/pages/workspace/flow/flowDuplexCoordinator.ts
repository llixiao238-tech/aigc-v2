import { useWorkflowStore } from '../workflowStore'
import { tryHandleFlowL0 } from './flowL0Rules'
import { streamFlowRoute, type FlowStreamDonePayload } from './flowSseClient'
import { createStreamExecContext, executeSingleFlowToolCall, finalizeStreamExec } from './flowToolExecutor'
import { traceFlow } from './flowTraceClient'
import { isAbortCommand, isFillerOnly } from './flowTurnDetector'
import {
  FLOW_LLM_PRESETS,
  type FlowCanvasCallbacks,
  type FlowExecutedToolCallRecord,
  type FlowLatencyMetrics,
} from './flowTypes'
import { useFlowVoiceStore } from './flowVoiceStore'

interface QueuedUtterance {
  text: string
  onsetPerfMs: number
  releasePerfMs: number | null
  source: 'voice' | 'text'
  enqueuedAt: number
}

interface ActiveTurn {
  epoch: number
  controller: AbortController
  text: string
}

const MAX_REACT_HOPS = 3

/**
 * Flow AI-Native 无损协调器：
 * - 严格 FIFO 串行无损队列：用户连续说话绝不中断/丢弃上一句在途执行，排队语音自动合并一次提交
 * - 仅显式停止词（“停/停止/别动”）或 Esc 才中断当前执行并清空队列
 * - 有界 ReAct 自愈与观察循环（最多 3 跳）：canvas_inspect_nodes 只读查询或 ERROR: 报错自动携最新拓扑回炉
 * - 共享单次 undoPushed，保证多跳操作可一键原子撤销
 */
export class FlowDuplexCoordinator {
  private getProjectId: () => number | null
  private getCallbacks: () => FlowCanvasCallbacks

  private turnEpoch = 0
  private turnQueue: QueuedUtterance[] = []
  private activeTurn: ActiveTurn | null = null
  private idleClearTimer: number | null = null

  constructor(getProjectId: () => number | null, getCallbacks: () => FlowCanvasCallbacks) {
    this.getProjectId = getProjectId
    this.getCallbacks = getCallbacks
  }

  private clearIdleTimer() {
    if (this.idleClearTimer != null) {
      window.clearTimeout(this.idleClearTimer)
      this.idleClearTimer = null
    }
  }

  private scheduleIdleClear(ms = 6000) {
    this.clearIdleTimer()
    this.idleClearTimer = window.setTimeout(() => {
      const st = useFlowVoiceStore.getState()
      if (st.status === 'idle' && !st.pendingConfirm && !Object.keys(st.candidateBadges).length) {
        st.setUserLiveText('')
        st.clearStreamingSteps()
      }
    }, ms)
  }

  private syncQueuedCount() {
    useFlowVoiceStore.getState().setQueuedCount(this.turnQueue.length)
  }

  /** 显式硬打断（仅 Esc / 卸载 / 显式停止命令调用） */
  abortAll() {
    this.turnEpoch += 1
    this.turnQueue = []
    this.syncQueuedCount()
    if (this.activeTurn) {
      const cur = this.activeTurn
      this.activeTurn = null
      cur.controller.abort()
    }
    const st = useFlowVoiceStore.getState()
    st.clearStreamingSteps()
  }

  private buildRouteBody(
    transcript: string,
    opts?: {
      initialTopologyText?: string
      reactSteps?: Array<{ tool_calls: FlowExecutedToolCallRecord[] }>
    },
  ) {
    const st = useFlowVoiceStore.getState()
    const preset = FLOW_LLM_PRESETS.find((p) => p.id === st.llmPresetId) || FLOW_LLM_PRESETS[0]
    const digest = this.getCallbacks().getViewportDigest()
    const idToHandle = new Map<string, string>()
    for (const [h, id] of Object.entries(digest.handle_map || {})) idToHandle.set(id, h)
    const fmtId = (id: string) => idToHandle.get(id) || id

    const recentTurns = st.sessionTurns.map((t) => ({
      user: t.userText,
      reply: t.reply,
      tools: t.tools,
      ...(t.executedToolCalls && t.executedToolCalls.length
        ? { tool_calls: t.executedToolCalls }
        : {}),
      ...(t.isDiscussion ? { is_discussion: true } : {}),
      created: t.createdNodeIds.map(fmtId),
      affected: t.affectedNodeIds.map(fmtId),
      ...(t.clarifyCandidates && Object.keys(t.clarifyCandidates).length
        ? { clarify_candidates: t.clarifyCandidates }
        : {}),
    }))

    const lightDigest = {
      handle_map: digest.handle_map,
      nodes: digest.nodes.map((n) => ({
        id: n.id,
        index: n.index,
        ...(n.materialNodeId != null ? { materialNodeId: n.materialNodeId } : {}),
        ...(n.fileRef ? { fileRef: n.fileRef } : {}),
      })),
    }

    const hoveredWfId = this.getCallbacks().getHoveredNodeId()
    return {
      preset,
      digest,
      body: {
        transcript,
        autonomyMode: st.autonomyMode,
        provider: preset.provider,
        model: preset.model,
        topologyText: digest.topology_text,
        ...(opts?.initialTopologyText ? { initialTopologyText: opts.initialTopologyText } : {}),
        ...(opts?.reactSteps && opts.reactSteps.length ? { reactSteps: opts.reactSteps } : {}),
        canvasDigest: lightDigest,
        recentActions: st.recentActions,
        recentTurns,
        hoveredFileRef: hoveredWfId ? digest.nodes.find((n) => n.id === hoveredWfId)?.fileRef || undefined : undefined,
      },
    }
  }

  /** 用户开始说话：绝不打断/丢弃在途任务或排队队列！ */
  handleSpeechStart() {
    this.clearIdleTimer()
    const st = useFlowVoiceStore.getState()
    if (!this.activeTurn) {
      st.setStatus('listening')
    }
    st.setShowIndexBadges(true)
    traceFlow('coord', 'speech_start', { epoch: this.turnEpoch, busy: Boolean(this.activeTurn), queued: this.turnQueue.length })
  }

  /** 实时字幕更新（分离 stable / stash + 仅拦截 L0 “标记”起音回溯） */
  handleInterim(fullText: string, onsetPerfMs: number, stableText?: string, stashText?: string) {
    const st = useFlowVoiceStore.getState()
    st.setUserTranscriptParts(stableText ?? fullText, stashText ?? '')

    const mark = tryHandleFlowL0(fullText, true, onsetPerfMs, this.getCallbacks())
    if (mark) {
      st.setAgentReply(mark.reply)
      st.setLastMetrics(mark.metrics)
      st.pushHistory({ userText: fullText, reply: mark.reply, tools: ['L0-mark'], metrics: mark.metrics })
    }
  }

  /** 定稿 / 文字直输统一无损入口 */
  handleFinal(rawText: string, onsetPerfMs: number, releasePerfMs: number | null, source: 'voice' | 'text') {
    const text = (rawText || '').trim()
    if (!text) return
    if (isFillerOnly(text)) {
      const st = useFlowVoiceStore.getState()
      st.setUserTranscriptParts('', '')
      if (!this.activeTurn && st.status === 'listening') {
        st.setStatus('idle')
      }
      return
    }

    const st = useFlowVoiceStore.getState()
    const asrTailMs = releasePerfMs != null ? Math.max(0, Math.round(performance.now() - releasePerfMs)) : undefined

    // 显式停止命令：中断在途并清空排队队列
    if (isAbortCommand(text) && (this.activeTurn || this.turnQueue.length > 0)) {
      this.abortAll()
      st.setUserTranscriptParts('', '')
      st.setAgentReply('已停止当前操作')
      st.setStatus('idle')
      traceFlow('coord', 'explicit_abort', { text, source }, true)
      this.scheduleIdleClear()
      return
    }

    // 1. 纯 OS 级零延迟手势直达（< 10ms）
    const l0 = tryHandleFlowL0(text, false, onsetPerfMs, this.getCallbacks())
    if (l0) {
      // 安全闸门确认/取消或撤销重做直接执行，不阻塞在排队队列里
      st.setUserTranscriptParts('', '')
      st.setUserFinalText(text)
      st.setShowIndexBadges(false)
      const metrics: FlowLatencyMetrics = {
        ...l0.metrics,
        asrTailMs,
        totalMs: (asrTailMs ?? 0) + (l0.metrics.canvasExecMs ?? 0),
      }
      traceFlow('coord', 'l0_hit', {
        text: text.slice(0, 100),
        path: l0.metrics.path,
        reply: l0.reply,
        canvasExecMs: l0.metrics.canvasExecMs,
        asrTailMs,
        source,
      }, true)
      st.setAgentReply(l0.reply)
      st.setLastMetrics(metrics)
      if (!this.activeTurn) st.setStatus('idle')
      if (l0.focusNodeId) st.setFocusNodeId(l0.focusNodeId)
      if (l0.executedToolCall) st.setLastTurnDiff(l0.actionSummary)
      st.pushRecentAction(l0.actionSummary)
      st.pushHistory({ userText: text, reply: l0.reply, tools: [l0.metrics.path], metrics })
      this.scheduleIdleClear()
      return
    }

    // 2. 放入严格无损 FIFO 队列
    this.turnQueue.push({
      text,
      onsetPerfMs,
      releasePerfMs,
      source,
      enqueuedAt: performance.now(),
    })
    this.syncQueuedCount()
    traceFlow('coord', 'queue_push', {
      text: text.slice(0, 120),
      source,
      queued: this.turnQueue.length,
      busy: Boolean(this.activeTurn),
    })

    if (!this.activeTurn) {
      this.drainQueue()
    } else {
      st.setUserTranscriptParts('', '')
      st.setUserFinalText(text)
    }
  }

  private drainQueue() {
    if (this.activeTurn || this.turnQueue.length === 0) {
      this.syncQueuedCount()
      return
    }

    const first = this.turnQueue.shift()!
    let combinedText = first.text
    let effectiveRelease = first.releasePerfMs
    const effectiveSource = first.source

    // 若队列里还有连续等待的语音句，按 FIFO 顺序合并为单轮一次执行，零丢话且省 RTT
    if (first.source === 'voice') {
      while (this.turnQueue.length > 0 && this.turnQueue[0].source === 'voice') {
        const next = this.turnQueue.shift()!
        combinedText = `${combinedText}，${next.text}`
        effectiveRelease = next.releasePerfMs ?? effectiveRelease
      }
    }
    this.syncQueuedCount()

    const pid = this.getProjectId()
    const st = useFlowVoiceStore.getState()
    if (!pid) {
      st.setAgentReply('未加载项目')
      st.setStatus('error')
      return
    }

    void this.runAgentTurn(pid, combinedText, effectiveRelease, effectiveSource)
  }

  private async runAgentTurn(
    pid: number,
    text: string,
    releasePerfMs: number | null,
    source: 'voice' | 'text',
  ) {
    const st = useFlowVoiceStore.getState()
    const myEpoch = ++this.turnEpoch
    const ac = new AbortController()
    const turn: ActiveTurn = { epoch: myEpoch, controller: ac, text }
    this.activeTurn = turn

    st.setUserTranscriptParts('', '')
    st.setUserFinalText(text)
    st.setShowIndexBadges(false)
    st.clearStreamingSteps()
    st.setStatus('thinking')
    st.setAgentReply('思考中…')

    const tTurnStart = performance.now()
    const asrTailMs = releasePerfMs != null ? Math.max(0, Math.round(tTurnStart - releasePerfMs)) : undefined

    const initialDigest = this.getCallbacks().getViewportDigest()
    const initialTopologyText = initialDigest.topology_text

    const reactSteps: Array<{ tool_calls: FlowExecutedToolCallRecord[] }> = []
    const allAppliedTools: string[] = []
    const allExecutedToolCalls: FlowExecutedToolCallRecord[] = []
    const allCreatedNodeIds = new Set<string>()
    const allAffectedNodeIds = new Set<string>()
    let sharedUndoPushed = false
    let totalTtftMs = -1
    let totalFirstToolMs = -1
    let totalLlmMs = 0
    let totalServerMs = 0
    let totalPromptTokens = 0
    let totalCachedTokens = 0
    let totalCanvasExecMs = 0
    let lastDone: FlowStreamDonePayload | null = null
    let lastReply = ''
    let lastErrSig = ''
    let lastClarifying = false
    let lastConfirming = false
    let lastFocusNodeId: string | null = null
    let lastClarifyCandidates: Record<string, number> | undefined
    let hopCount = 0

    try {
      for (let hop = 0; hop < MAX_REACT_HOPS; hop++) {
        if (myEpoch !== this.turnEpoch || ac.signal.aborted) break
        hopCount = hop + 1

        if (hop > 0) {
          st.setAgentReply('继续处理中…')
        }

        const { body, digest: hopDigest } = this.buildRouteBody(text, {
          initialTopologyText: hop > 0 ? initialTopologyText : undefined,
          reactSteps: hop > 0 ? reactSteps : undefined,
        })
        const ctx = createStreamExecContext({
          undoPushed: sharedUndoPushed,
          handleMap: hopDigest.handle_map,
          groupHandleMap: hopDigest.group_handle_map,
        })

        traceFlow('coord', 'l1_start', {
          text: text.slice(0, 120),
          source,
          hop,
          model: body.model,
          autonomyMode: body.autonomyMode,
        }, true)

        let streamReply = ''
        let hopDone: FlowStreamDonePayload | null = null
        let hopErr: string | null = null

        await streamFlowRoute(
          pid,
          body,
          {
            onReplyDelta: (delta, replace) => {
              if (myEpoch !== this.turnEpoch) return
              streamReply = replace ? delta : streamReply + delta
              const trimmed = streamReply.trim()
              if (trimmed && !ctx.hasMutatedCanvas) {
                useFlowVoiceStore.getState().setAgentReply(trimmed)
              }
            },
            onToolCall: (tc) => {
              if (myEpoch !== this.turnEpoch) return
              const { stepLabel, mutated } = executeSingleFlowToolCall(tc, ctx, this.getCallbacks())
              const lastRec = ctx.executedToolCalls[ctx.executedToolCalls.length - 1]
              const resultStr = lastRec?.result || ''
              traceFlow('coord', 'l1_tool_exec', {
                hop,
                name: tc.name,
                args: tc.arguments,
                result: resultStr,
                mutated,
                failed: resultStr.startsWith('ERROR:'),
              })
              if (stepLabel) useFlowVoiceStore.getState().pushStreamingStep(stepLabel)
            },
            onDone: (payload) => {
              hopDone = payload
            },
            onError: (msg) => {
              hopErr = msg
            },
          },
          ac.signal,
        )

        if (myEpoch !== this.turnEpoch || ac.signal.aborted) break

        if (hopErr || !hopDone) {
          const msg = hopErr || '流式响应中断'
          traceFlow('coord', 'l1_error', { text: text.slice(0, 100), hop, message: msg }, true)
          const cur = useFlowVoiceStore.getState()
          cur.setAgentReply(msg)
          cur.setStatus('error')
          return
        }

        const donePayload: FlowStreamDonePayload = hopDone
        lastDone = donePayload
        if (ctx.undoPushed) sharedUndoPushed = true

        const exec = finalizeStreamExec(ctx, donePayload.reply || streamReply || '', this.getCallbacks())
        if (totalTtftMs < 0 && donePayload.ttftMs >= 0) totalTtftMs = donePayload.ttftMs
        if (totalFirstToolMs < 0 && donePayload.firstToolMs >= 0) {
          totalFirstToolMs = totalLlmMs + donePayload.firstToolMs
        }
        totalLlmMs += donePayload.llmTotalMs || 0
        totalServerMs += donePayload.serverTotalMs || 0
        totalPromptTokens += donePayload.promptTokens || 0
        totalCachedTokens += donePayload.cachedTokens || 0
        totalCanvasExecMs += exec.canvasExecMs || 0

        allAppliedTools.push(...exec.appliedTools)
        allExecutedToolCalls.push(...exec.executedToolCalls)
        exec.createdNodeIds.forEach((id) => allCreatedNodeIds.add(id))
        exec.affectedNodeIds.forEach((id) => allAffectedNodeIds.add(id))
        if (exec.focusNodeId) lastFocusNodeId = exec.focusNodeId
        lastReply = exec.reply
        lastClarifying = Boolean(exec.clarifying)
        lastConfirming = Boolean(exec.confirming)
        if (exec.clarifying) {
          lastClarifyCandidates = { ...useFlowVoiceStore.getState().candidateBadges }
        }

        if (exec.executedToolCalls.length > 0) {
          reactSteps.push({ tool_calls: exec.executedToolCalls })
        }

        const errSig = exec.failedSteps.map((s) => `${s.tool}:${s.reason}`).sort().join('|')
        const shouldContinueForError =
          exec.failedSteps.length > 0 &&
          errSig !== lastErrSig
        const shouldContinueForInspect =
          Boolean(exec.inspectedNodes) &&
          !exec.hasMutatedCanvas &&
          exec.failedSteps.length === 0

        lastErrSig = errSig

        if (
          hop + 1 < MAX_REACT_HOPS &&
          !lastConfirming &&
          !lastClarifying &&
          (shouldContinueForError || shouldContinueForInspect)
        ) {
          traceFlow('coord', 'react_continue', {
            hop: hop + 1,
            reason: shouldContinueForError ? 'error_recovery' : 'inspect_then_act',
            errSig: errSig.slice(0, 120),
          }, true)
          continue
        }
        break
      }

      if (myEpoch !== this.turnEpoch || ac.signal.aborted || !lastDone) return

      const cur = useFlowVoiceStore.getState()
      const preset = FLOW_LLM_PRESETS.find((p) => p.id === cur.llmPresetId) || FLOW_LLM_PRESETS[0]
      const clientWaitMs = Math.max(0, Math.round(performance.now() - tTurnStart))
      const metrics: FlowLatencyMetrics = {
        path: 'L1-stream',
        asrTailMs,
        ttftMs: totalTtftMs >= 0 ? totalTtftMs : undefined,
        firstToolMs: totalFirstToolMs >= 0 ? totalFirstToolMs : undefined,
        llmTotalMs: totalLlmMs,
        serverTotalMs: totalServerMs,
        canvasExecMs: totalCanvasExecMs,
        totalMs: (asrTailMs ?? 0) + clientWaitMs,
        escalated: Boolean(lastDone.escalated),
        repaired: Boolean(lastDone.repaired),
        promptTokens: totalPromptTokens || undefined,
        cachedTokens: totalCachedTokens || undefined,
        reactHops: hopCount > 1 ? hopCount : undefined,
        modelLabel: lastDone.modelUsed || preset.shortLabel,
        note: source === 'text' ? '文字直测' : undefined,
      }

      if (lastFocusNodeId) {
        cur.setFocusNodeId(lastFocusNodeId)
      }
      cur.setAgentReply(lastReply)
      cur.setLastMetrics(metrics)
      cur.setStatus(lastConfirming ? 'confirming' : lastClarifying ? 'clarifying' : 'idle')

      traceFlow('coord', 'l1_done', {
        text: text.slice(0, 120),
        reply: lastReply,
        tools: allAppliedTools,
        reactHops: hopCount,
        escalated: metrics.escalated,
        repaired: metrics.repaired,
        asrTailMs: metrics.asrTailMs,
        ttftMs: metrics.ttftMs,
        firstToolMs: metrics.firstToolMs,
        llmTotalMs: metrics.llmTotalMs,
        promptTokens: totalPromptTokens,
        cachedTokens: totalCachedTokens,
        totalMs: metrics.totalMs,
      }, true)

      const isValidTurn = allAppliedTools.length > 0 || (lastReply && lastReply !== '已完成')
      if (isValidTurn) {
        cur.pushSessionTurn({
          userText: text,
          reply: lastReply,
          tools: allAppliedTools,
          executedToolCalls: allExecutedToolCalls,
          isDiscussion: allAppliedTools.length === 0,
          createdNodeIds: Array.from(allCreatedNodeIds),
          affectedNodeIds: Array.from(allAffectedNodeIds),
          clarifyCandidates: lastClarifyCandidates,
        })
      }
      cur.pushHistory({
        userText: text,
        reply: lastReply,
        tools: allAppliedTools,
        metrics,
      })

      // 保持 undoStack 引用同步（防止 TS 未使用警告）
      void useWorkflowStore
      if (!lastConfirming && !lastClarifying) this.scheduleIdleClear()
    } catch (err: any) {
      if (err?.name === 'AbortError' || myEpoch !== this.turnEpoch) return
      traceFlow('coord', 'l1_error', { text: text.slice(0, 100), message: err?.message || '请求失败' }, true)
      const cur = useFlowVoiceStore.getState()
      cur.setAgentReply(err?.message || '请求失败')
      cur.setStatus('error')
    } finally {
      if (this.activeTurn === turn) {
        this.activeTurn = null
        this.drainQueue()
      }
    }
  }

  dispose() {
    this.clearIdleTimer()
    this.abortAll()
  }
}
