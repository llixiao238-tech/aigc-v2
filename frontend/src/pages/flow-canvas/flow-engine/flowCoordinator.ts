import { api } from '../../../api/client'
import {
  streamFlowRoute,
  type FlowStreamDonePayload,
  type FlowStreamResult,
} from '../../workspace/flow/flowSseClient'
import { traceFlow } from '../../workspace/flow/flowTraceClient'
import { isAbortCommand, isFillerOnly } from '../../workspace/flow/flowTurnDetector'
import {
  FLOW_LLM_PRESETS,
  type FlowExecutedToolCallRecord,
  type FlowLatencyMetrics,
  type FlowSessionTurn,
} from '../../workspace/flow/flowTypes'
import { registerClearSessionHook, useCanvasFlowStore } from '../stores/canvasFlowStore'
import { useCanvasGraphStore } from '../stores/canvasGraphStore'
import { useCanvasUiStore } from '../stores/canvasUiStore'
import { getGroupMemberIds } from '../utils/worldGeometry'
import { buildFlowCanvasDigest } from './flowDigest'
import {
  applyFlowToolCallDelta,
  createFlowExecContext,
  executeFlowCanvasToolCall,
  finalizeFlowExec,
  type FlowExecContext,
} from './flowExecutor'
import { isCanvasFlowL0WriteGesture, tryHandleCanvasFlowL0 } from './flowL0'

interface QueuedTurn {
  text: string
  onsetPerfMs: number
  releasePerfMs: number | null
  source: 'voice' | 'text'
  hoveredNodeId: string | null
}

interface ActiveTurn {
  epoch: number
  controller: AbortController
  source: 'voice' | 'text'
}

const MAX_REACT_HOPS = 3
const COMPACT_TRIGGER_TURNS = 14
const COMPACT_TRIGGER_CHARS = 18_000
const COMPACT_MIN_TURNS_FOR_CHARS = 6
const COMPACT_KEEP_RECENT = 8
const RECENT_CONTEXT_MAX_CHARS = 1200
/** Append-Only 归档硬预算：单条工具返回入库当下即定型为 <=360 字结构化摘要，之后永不原地篡改以保 KV Prefix Cache */
const ARCHIVE_RESULT_MAX_CHARS = 360
const ARCHIVE_ARG_STR_MAX_CHARS = 180

/** 浓缩保留的近期对话窗口（<=1200 字）供 /compact-memory 感知最新转向，避免把已被推翻的旧决策冻进 sessionMemory */
function buildRecentContextSummary(keptTurns: FlowSessionTurn[]): string {
  if (!keptTurns.length) return ''
  const lines: string[] = []
  for (const t of keptTurns) {
    const userPart = (t.userText || '').trim().replace(/\s+/g, ' ').slice(0, 100)
    const toolParts: string[] = []
    if (t.executedToolCalls?.length) {
      for (const tc of t.executedToolCalls.slice(0, 4)) {
        const args = tc.arguments || {}
        const meta: string[] = []
        for (const key of ['model', 'modelId', 'title', 'label', 'group_label', 'kind', 'aspectRatio']) {
          const v = args[key]
          if (typeof v === 'string' && v.trim()) {
            meta.push(`${key}=${v.trim().slice(0, 28)}`)
          }
        }
        toolParts.push(meta.length ? `${tc.name}(${meta.slice(0, 3).join(',')})` : tc.name)
      }
    } else if (t.tools?.length) {
      toolParts.push(...t.tools.slice(0, 4))
    }
    const replyPart =
      !toolParts.length && t.reply ? ` => ${t.reply.trim().replace(/\s+/g, ' ').slice(0, 60)}` : ''
    const toolsStr = toolParts.length ? ` [${toolParts.join('; ')}]` : ''
    if (userPart || toolsStr || replyPart) {
      lines.push(`- U:${userPart}${toolsStr}${replyPart}`)
    }
  }
  const kept: string[] = []
  let total = 0
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i]
    const add = kept.length === 0 ? line.length : line.length + 1
    if (total + add > RECENT_CONTEXT_MAX_CHARS) {
      if (kept.length === 0) {
        kept.push(`${line.slice(0, RECENT_CONTEXT_MAX_CHARS - 1)}…`)
      }
      break
    }
    kept.unshift(line)
    total += add
  }
  return kept.join('\n')
}

const AUTO_COLLAPSE_DRAWER_TOOLS = new Set([
  'canvas_create_tool_node',
  'canvas_inspiration_board',
  'canvas_layout_element',
  'canvas_update_node',
])

let globalTurnSeq = 0

/** 为单跳/单轮工具调用赋予全局唯一 tool_call_id，杜绝跨轮重号冲突 */
function assignUniqueToolCallIds(
  records: FlowExecutedToolCallRecord[],
  idPrefix: string,
): FlowExecutedToolCallRecord[] {
  return records.map((rec, idx) => ({
    ...rec,
    id: `${idPrefix}_${idx}`,
  }))
}

const LONG_WRITING_ARG_KEYS = new Set(['content', 'prompt', 'content_append', 'text'])

/**
 * 历史归档参数减熵（零污染）：
 * - 对超长写作字段（content/prompt/text）直接省略该键，保留全部结构化元信息（tool_id/doc_kind/group_label/label/target/params）；
 * - 严禁在 assistant 历史参数中伪造「…[共N字]」截断占位符，彻底杜绝大模型 In-Context 模仿偷懒截断输出。
 */
function compactArgsForArchive(val: unknown, depth = 0): unknown {
  if (typeof val === 'string') {
    if (val.length <= ARCHIVE_ARG_STR_MAX_CHARS) return val
    return val.slice(0, ARCHIVE_ARG_STR_MAX_CHARS)
  }
  if (depth >= 3 || val == null || typeof val !== 'object') return val
  if (Array.isArray(val)) {
    return val.slice(0, 12).map((x) => compactArgsForArchive(x, depth + 1))
  }
  const obj = val as Record<string, unknown>
  const next: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined) continue
    if (LONG_WRITING_ARG_KEYS.has(k) && typeof v === 'string' && v.length > ARCHIVE_ARG_STR_MAX_CHARS) {
      continue
    }
    next[k] = compactArgsForArchive(v, depth + 1)
  }
  return next
}

/**
 * Append-Only 入库定型摘要（<=360 字）：
 * - 一次性剥离 inspect 冗余头并保留各节点核心正文片段；
 * - 显式保留原工具名（区分 canvas_inspect_nodes 与 toolbox_analyze_image_style，杜绝后续追问错路由）；
 * - 定型后永久不可变，确保历史前缀 100% Append-Only 稳定命中百炼 KV Prefix Cache。
 */
function archiveToolResult(toolName: string, rawResult: string): string {
  const clean = (rawResult || '').trim()
  if (!clean) return 'OK'
  if (clean.length <= ARCHIVE_RESULT_MAX_CHARS) return clean

  if (toolName === 'canvas_inspect_nodes') {
    const lines = clean
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
    const condensed: string[] = []
    for (const line of lines) {
      const mSkill = line.match(/^\[专业技法\s+(s[1-4](?:\/[a-z_]+)?)\]/i)
      if (mSkill) {
        condensed.push(`技法 ${mSkill[1]}`)
        if (condensed.join(' | ').length >= ARCHIVE_RESULT_MAX_CHARS - 42) break
        continue
      }
      const mHead = line.match(/^((?:#\d+|m\d+)「[^」]+」)/)
      if (mHead) {
        const contentIdx = line.indexOf('content="""')
        const promptMatch = line.match(/prompt="([^"]{1,90})/)
        if (contentIdx >= 0) {
          condensed.push(`${mHead[1]}(文本卡)`)
        } else if (promptMatch) {
          condensed.push(`${mHead[1]} prompt="${promptMatch[1]}"`)
        } else {
          condensed.push(line.slice(0, 96))
        }
      } else if (line !== '"""' && condensed.length > 0 && condensed[condensed.length - 1].endsWith('(文本卡)')) {
        condensed[condensed.length - 1] = `${condensed[condensed.length - 1]}: ${line.slice(0, 88)}`
      }
      if (condensed.join(' | ').length >= ARCHIVE_RESULT_MAX_CHARS - 42) break
    }
    const body = condensed.length ? condensed.join(' | ') : clean.slice(0, ARCHIVE_RESULT_MAX_CHARS - 42)
    const suffix = ` [canvas_inspect_nodes摘要，原文${clean.length}字，需全文可重读]`
    const maxBody = Math.max(40, ARCHIVE_RESULT_MAX_CHARS - suffix.length - 1)
    return `${body.length > maxBody ? `${body.slice(0, maxBody)}…` : body}${suffix}`
  }

  if (toolName === 'toolbox_analyze_image_style') {
    const suffix = ` [VLM识图观测，原文${clean.length}字]`
    const maxBody = Math.max(60, ARCHIVE_RESULT_MAX_CHARS - suffix.length - 1)
    return `${clean.slice(0, maxBody)}…${suffix}`
  }

  const suffix = ' (已略余文)'
  return `${clean.slice(0, ARCHIVE_RESULT_MAX_CHARS - suffix.length)}${suffix}`
}

function archiveToolCallsForSession(
  records: FlowExecutedToolCallRecord[],
  idPrefix: string,
): FlowExecutedToolCallRecord[] {
  return assignUniqueToolCallIds(records, idPrefix).map((tc) => ({
    id: tc.id,
    name: tc.name,
    arguments: (compactArgsForArchive(tc.arguments || {}) as Record<string, any>) || {},
    result: archiveToolResult(tc.name, tc.result || 'OK'),
  }))
}

/**
 * Flow 新版纯黑白画布双工协调器：
 * - 严格 FIFO 无损队列（连续说话不中断在途执行，捕获入队时刻悬停快照；同指向片段以「，」合并，跨悬停目标顺序分轮）
 * - 实时同步 busy 状态给 FlowAudioEngine
 * - 有界 3 跳严格 Append-Only ReAct + 入库即定型归档（永不原地篡改历史，稳定命中百炼 KV Prefix Cache）
 * - 清空记录联动 abortAll + sessionClearEpoch 强守卫（杜绝在途旧回合复活已清空历史）
 */
export class FlowCanvasCoordinator {
  private getProjectId: () => number | null
  private getHoveredNodeId: () => string | null
  private onBusyChange?: (busy: boolean) => void

  private turnEpoch = 0
  private queue: QueuedTurn[] = []
  private activeTurn: ActiveTurn | null = null
  private idleClearTimer: number | null = null
  private compacting = false
  private compactController: AbortController | null = null
  private compactEpoch = 0
  private unregisterClearHook: (() => void) | null = null

  constructor(
    getProjectId: () => number | null,
    getHoveredNodeId: () => string | null,
    onBusyChange?: (busy: boolean) => void,
  ) {
    this.getProjectId = getProjectId
    this.getHoveredNodeId = getHoveredNodeId
    this.onBusyChange = onBusyChange
    this.bindClearSessionHook()
  }

  /** 注册会话清空钩子（支持 StrictMode 重挂幂等绑定） */
  bindClearSessionHook() {
    if (this.unregisterClearHook) return
    this.unregisterClearHook = registerClearSessionHook(() => {
      this.abortAll({ preserveListening: true })
    })
  }

  dispose() {
    this.unregisterClearHook?.()
    this.unregisterClearHook = null
    this.abortAll()
  }

  /** 当前是否处于文本指令执行回合（供 FlowVoiceStage 隔离后台 ASR 1007 错误） */
  isTextTurnActive(): boolean {
    return this.activeTurn?.source === 'text'
  }

  private setBusy(busy: boolean) {
    this.onBusyChange?.(busy)
  }

  /** 读取当前真实悬停节点：优先读 canvasUiStore 实时悬停态（mouseLeave 即清 null），无轨迹时兼容外部回调 */
  private resolveLiveHoveredNodeId(): string | null {
    const liveUiHover = useCanvasUiStore.getState().hoveredNodeId
    if (liveUiHover) return liveUiHover
    if (useCanvasFlowStore.getState().pointerTrail.length === 0) {
      return this.getHoveredNodeId()
    }
    return null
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
      // 提问态（clarifying）、待确认态（pendingConfirm）、连接态（connecting）与收音态（listening）不自动闪没
      if (
        !this.activeTurn &&
        !f.pendingConfirm &&
        f.status !== 'clarifying' &&
        f.status !== 'listening' &&
        f.status !== 'connecting'
      ) {
        f.setUserLiveText('')
        f.setAgentReply('')
        f.setWorkStage('')
        f.setErrorText(null)
        f.setShowIndexBadges(false)
        if (f.status !== 'idle') f.setStatus('idle')
      }
    }, ms)
  }

  abortAll(opts?: { preserveListening?: boolean }) {
    this.clearIdleTimer()
    this.turnEpoch += 1
    this.queue = []
    this.compactEpoch += 1
    if (this.compactController) {
      const cCtrl = this.compactController
      this.compactController = null
      cCtrl.abort()
    }
    this.compacting = false
    const f = useCanvasFlowStore.getState()
    f.setQueuedCount(0)
    if (this.activeTurn) {
      const cur = this.activeTurn
      this.activeTurn = null
      cur.controller.abort()
    }
    this.setBusy(false)
    f.resetTransientConfirm({ clearClarifying: true })
    f.setWorkStage('')
    f.setAgentReply('')
    if (!opts?.preserveListening || f.status !== 'listening') {
      f.setStatus('idle')
    }
    // 清理中途 Esc 终止后仅含 <=1 项成员的孤儿展板框（保留节点/标注本身，仅解散空壳单卡框）
    const gs = useCanvasGraphStore.getState()
    for (const grp of [...gs.groups]) {
      if (getGroupMemberIds(grp).length <= 1) {
        gs.ungroup(grp.id)
      }
    }
  }

  handleSpeechStart() {
    this.clearIdleTimer()
    const f = useCanvasFlowStore.getState()
    if (!this.activeTurn && !f.pendingConfirm && f.status !== 'clarifying') {
      f.setStatus('listening')
    }
    f.setShowIndexBadges(true)
  }

  handleInterim(fullText: string, _onsetPerfMs: number, stableText?: string, stashText?: string) {
    this.clearIdleTimer()
    const f = useCanvasFlowStore.getState()
    f.setUserSplitText(stableText ?? fullText, stashText ?? '')
    // 严格遵守：interim 阶段只展示实时转写，绝不触发 L0 写盘或画布副作用
  }

  private recordL0Handled(
    text: string,
    l0: { path?: 'L0' | 'L0-cmd' | 'L0-mark'; reply?: string },
    onsetPerfMs: number,
    releasePerfMs: number | null,
  ) {
    const f = useCanvasFlowStore.getState()
    // 只读视口/播控 L0 手势（如放大/缩小/全览/暂停）不抹掉在途 clarifying 提问与状态
    const preserveClarifying = f.status === 'clarifying' && !l0.reply
    f.setUserLiveText(text)
    if (!preserveClarifying) {
      f.setAgentReply('')
    }
    const totalMs = Math.max(1, Math.round(performance.now() - (releasePerfMs ?? onsetPerfMs)))
    const metrics: FlowLatencyMetrics = { path: l0.path || 'L0', totalMs }
    f.setLastMetrics(metrics)
    f.appendHistory({ userText: text, reply: l0.reply || '', tools: [l0.path || 'L0'], metrics })
    if (!this.activeTurn && !f.pendingConfirm && !preserveClarifying) {
      f.setStatus('idle')
    }
    if (preserveClarifying) {
      this.clearIdleTimer()
      this.idleClearTimer = window.setTimeout(() => {
        const cur = useCanvasFlowStore.getState()
        if (cur.userLiveText === text) cur.setUserLiveText('')
      }, 800)
    } else {
      this.scheduleIdleClear(800)
    }
  }

  handleFinal(rawText: string, onsetPerfMs: number, releasePerfMs: number | null, source: 'voice' | 'text' = 'voice') {
    const text = rawText.trim()
    if (!text) return
    this.clearIdleTimer()
    const f = useCanvasFlowStore.getState()
    f.setErrorText(null)

    const hasInterruptibleWork = this.activeTurn !== null || this.queue.length > 0 || Boolean(f.pendingConfirm)
    if (isAbortCommand(text, hasInterruptibleWork)) {
      this.abortAll()
      f.setAgentReply('')
      this.scheduleIdleClear(600)
      return
    }

    if (source === 'voice' && isFillerOnly(text)) {
      if (!this.activeTurn && f.status === 'listening') f.setStatus('idle')
      this.scheduleIdleClear(1200)
      return
    }

    const isBusy = this.activeTurn !== null || this.queue.length > 0
    // L0 <10ms 确定性手势（写操作在忙时自动跳过、转入 FIFO 序列化，避免撕裂在途批次与 Undo 栈）
    const l0 = tryHandleCanvasFlowL0(text, false, { isBusy })
    if (l0.handled) {
      this.recordL0Handled(text, l0, onsetPerfMs, releasePerfMs)
      return
    }

    // 入队当下捕获悬停节点快照，避免排队期间鼠标移动导致目标指代漂移
    const hoveredNodeId = this.resolveLiveHoveredNodeId()
    this.queue.push({ text, onsetPerfMs, releasePerfMs, source, hoveredNodeId })
    f.setQueuedCount(this.queue.length)
    void this.drainQueue()
  }

  private async drainQueue() {
    if (this.activeTurn || this.queue.length === 0) return

    // 队首若是在途期排队的写类 L0 手势（如“撤销/重做/标记”），在空闲后立刻独立直出，不混入 LLM 合并
    const first = this.queue[0]
    const queuedL0 = tryHandleCanvasFlowL0(first.text, false, { isBusy: false })
    if (queuedL0.handled) {
      this.queue.shift()
      useCanvasFlowStore.getState().setQueuedCount(this.queue.length)
      this.recordL0Handled(first.text, queuedL0, first.onsetPerfMs, first.releasePerfMs)
      if (this.queue.length > 0) void this.drainQueue()
      return
    }

    const batch: QueuedTurn[] = [this.queue.shift()!]
    let batchHovered: string | null = batch[0].hoveredNodeId
    while (this.queue.length > 0) {
      const next = this.queue[0]
      if (isCanvasFlowL0WriteGesture(next.text)) {
        break
      }
      // 悬停目标明确切换到另一个不同节点时，切分成独立顺序轮次，杜绝跨节点误操作
      if (batchHovered && next.hoveredNodeId && next.hoveredNodeId !== batchHovered) {
        break
      }
      if (!batchHovered && next.hoveredNodeId) {
        batchHovered = next.hoveredNodeId
      }
      batch.push(this.queue.shift()!)
    }
    useCanvasFlowStore.getState().setQueuedCount(this.queue.length)

    const mergedText = batch.map((b) => b.text).join('，')
    const last = batch[batch.length - 1]
    const batchSource: 'voice' | 'text' = batch.every((b) => b.source === 'text') ? 'text' : 'voice'
    await this.runSingleTurn(mergedText, batch[0].onsetPerfMs, last.releasePerfMs, batchHovered, batchSource)

    if (this.queue.length > 0) {
      void this.drainQueue()
    }
  }

  private async runSingleTurn(
    transcript: string,
    _onsetPerfMs: number,
    releasePerfMs: number | null,
    capturedHoveredNodeId: string | null,
    source: 'voice' | 'text' = 'voice',
  ) {
    const pid = this.getProjectId()
    if (!pid) return

    this.clearIdleTimer()
    const f = useCanvasFlowStore.getState()
    const startClearEpoch = f.sessionClearEpoch
    const preset = FLOW_LLM_PRESETS.find((p) => p.id === f.llmPresetId) || FLOW_LLM_PRESETS[0]
    const epoch = ++this.turnEpoch
    const turnUid = `t${Date.now()}_${++globalTurnSeq}`
    const controller = new AbortController()
    this.activeTurn = { epoch, controller, source }
    this.setBusy(true)

    const isTurnAlive = () =>
      this.turnEpoch === epoch &&
      !controller.signal.aborted &&
      useCanvasFlowStore.getState().sessionClearEpoch === startClearEpoch

    // 开启新一轮正式指令时清除上轮残留待确认闸门、候选徽章与旧修改微亮，避免过期态干扰本轮
    f.resetTransientConfirm({ keepStatus: true })
    f.clearAllRecentEdits()
    f.setUserLiveText(transcript)
    f.setAgentReply('')
    f.setWorkStage('思考中')
    f.setStatus('thinking')
    f.setShowIndexBadges(true)

    const tTurnStart = performance.now()
    let execCtx: FlowExecContext | null = null
    let pendingExec = Promise.resolve()
    const reactSteps: Array<{ tool_calls: FlowExecutedToolCallRecord[] }> = []
    const allToolNames: string[] = []
    const allExecuted: FlowExecutedToolCallRecord[] = []
    let finalReply = ''
    let clarifyReply = ''
    let lastHopToolCalled = false
    let firstToolMs: number | undefined
    let firstHopTtftMs: number | undefined
    let totalLlmMs = 0
    let totalServerMs = 0
    let lastPromptTokens: number | undefined
    let lastCachedTokens: number | undefined
    let anyEscalated = false
    let anyRepaired = false
    let lastModelUsed: string | undefined
    let lockedTurnTier: 'ops' | 'fast' | 'deep' | undefined
    const seenErrSigs = new Set<string>()
    let hitMaxHops = false
    let maxHopsHadError = false
    let hitErrCircuitBreak = false
    let hadInspectInTurn = false
    let streamErrorMsg: string | null = null
    let autoCollapsedDrawer = false

    try {
      // 必须置于 try 块内：任何 buildFlowCanvasDigest / createFlowExecContext 同步异常都能走 catch/finally 释放 activeTurn
      const activeHoveredId = capturedHoveredNodeId ?? this.resolveLiveHoveredNodeId()
      execCtx = createFlowExecContext(pid, activeHoveredId, controller.signal, transcript)
      const initialDigest = buildFlowCanvasDigest(activeHoveredId)

      for (let hop = 0; hop < MAX_REACT_HOPS; hop++) {
        if (!isTurnAlive()) break
        clarifyReply = ''

        const hopDigest = hop === 0 ? initialDigest : buildFlowCanvasDigest(activeHoveredId)
        const rawTurns = useCanvasFlowStore.getState().sessionTurns
        // 严格 Append-Only：sessionTurns 入库时已一次性归档定型（<=360 字），发送前绝不原地改写历史以保 KV Prefix Cache
        const recentTurns = rawTurns.map((t) => ({
          user: t.userText,
          reply: t.reply,
          ...(t.executedToolCalls?.length ? { tool_calls: t.executedToolCalls } : {}),
        }))

        const body = {
          turnId: turnUid,
          transcript,
          ...(preset.provider !== 'auto'
            ? { provider: preset.provider, model: preset.model }
            : { tier: lockedTurnTier || 'auto' }),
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
          recentTurns,
          sessionMemory: useCanvasFlowStore.getState().sessionMemory || undefined,
          hoveredFileRef: execCtx.hoveredNodeId
            ? hopDigest.nodes.find((n) => n.id === execCtx!.hoveredNodeId)?.fileRef
            : undefined,
        }

        const hopRecords: FlowExecutedToolCallRecord[] = []
        let hopHadError = false
        let hopNeedsInspect = false
        let hopReply = ''
        let hopToolCalled = false
        let hopStreamError: string | null = null
        pendingExec = Promise.resolve()

        const streamRes: FlowStreamResult = await streamFlowRoute(
          pid,
          body,
          {
            onStage: ({ label }) => {
              if (!isTurnAlive()) return
              useCanvasFlowStore.getState().setWorkStage(label)
            },
            onReplyDelta: (delta, replace) => {
              if (!isTurnAlive() || hopToolCalled) return
              hopReply = replace ? delta : hopReply + delta
              const stNow = useCanvasFlowStore.getState()
              stNow.setWorkStage('')
              stNow.setAgentReply(hopReply)
            },
            onToolCallDelta: (delta) => {
              if (!isTurnAlive()) return
              if (firstToolMs === undefined) {
                firstToolMs = Math.round(performance.now() - tTurnStart)
                if (source === 'text') {
                  const stNow = useCanvasFlowStore.getState()
                  if (stNow.userLiveText === transcript) stNow.setUserLiveText('')
                }
              }
              if (
                !autoCollapsedDrawer &&
                AUTO_COLLAPSE_DRAWER_TOOLS.has(delta.name) &&
                useCanvasFlowStore.getState().transcriptOpen
              ) {
                autoCollapsedDrawer = true
                const stNow = useCanvasFlowStore.getState()
                stNow.setTranscriptOpen(false)
                if (stNow.userLiveText === transcript) stNow.setUserLiveText('')
              }
              pendingExec = pendingExec.then(() => {
                if (!isTurnAlive() || !execCtx) return
                applyFlowToolCallDelta(delta, execCtx)
              })
            },
            onToolCall: (tc) => {
              if (!isTurnAlive()) return
              // 一旦触发工具调用，立即丢弃快脑误吐的任何前置废话，杜绝闪烁与旧回复倒灌覆盖
              if (!hopToolCalled) {
                hopToolCalled = true
                if (hopReply || finalReply) {
                  hopReply = ''
                  finalReply = ''
                  useCanvasFlowStore.getState().setAgentReply('')
                }
              }
              if (firstToolMs === undefined) {
                firstToolMs = Math.round(performance.now() - tTurnStart)
                // 文本提交首次触发工具执行时立即清空实时输入条（原文保留于 history），避免收起抽屉后长字幕挡画布
                if (source === 'text') {
                  const stNow = useCanvasFlowStore.getState()
                  if (stNow.userLiveText === transcript) stNow.setUserLiveText('')
                }
              }
              // 仅本轮首次落卡/修改时自动收起底部对话抽屉一次，避免连续多卡反复强关抢焦点
              if (
                !autoCollapsedDrawer &&
                AUTO_COLLAPSE_DRAWER_TOOLS.has(tc.name) &&
                useCanvasFlowStore.getState().transcriptOpen
              ) {
                autoCollapsedDrawer = true
                const stNow = useCanvasFlowStore.getState()
                stNow.setTranscriptOpen(false)
                if (stNow.userLiveText === transcript) stNow.setUserLiveText('')
              }
              pendingExec = pendingExec.then(async () => {
                if (!isTurnAlive() || !execCtx) return
                const res = await executeFlowCanvasToolCall(tc, execCtx)
                if (!isTurnAlive()) return
                allToolNames.push(tc.name)
                const rawArgs = tc.arguments || {}
                // 兼容同轮「写/建卡工具 + 末尾并列 flow_clarify(question)」：捕获短问/提醒并统一裁至 <=24 字
                if (tc.name === 'flow_clarify') {
                  const q =
                    (typeof rawArgs.question === 'string' && rawArgs.question.trim()) ||
                    useCanvasFlowStore.getState().agentReply.trim()
                  if (q) clarifyReply = q.length > 24 ? `${q.slice(0, 23)}…` : q
                }
                const rec: FlowExecutedToolCallRecord = {
                  id: tc.id || `${turnUid}_h${hop}_${hopRecords.length}`,
                  name: tc.name,
                  arguments: rawArgs,
                  result: res.toolResultText,
                }
                hopRecords.push(rec)
                allExecuted.push(rec)
                if (!res.ok) {
                  const sig = `${tc.name}:${JSON.stringify(rawArgs)}:${res.toolResultText}`
                  if (!seenErrSigs.has(sig)) {
                    seenErrSigs.add(sig)
                    hopHadError = true
                  } else {
                    hitErrCircuitBreak = true
                  }
                }
                if (res.needsReActInspect) {
                  hopNeedsInspect = true
                  hadInspectInTurn = true
                }
              })
            },
            onDone: (payload: FlowStreamDonePayload) => {
              if (!isTurnAlive()) return
              if (firstHopTtftMs === undefined && typeof payload.ttftMs === 'number') {
                firstHopTtftMs = payload.ttftMs
              }
              totalLlmMs += payload.llmTotalMs || 0
              totalServerMs += payload.serverTotalMs || 0
              if (payload.promptTokens != null) lastPromptTokens = payload.promptTokens
              if (payload.cachedTokens != null) lastCachedTokens = payload.cachedTokens
              if (payload.escalated) anyEscalated = true
              if (payload.repaired) anyRepaired = true
              if (payload.modelUsed) lastModelUsed = payload.modelUsed
              if (
                !lockedTurnTier &&
                (payload.resolvedTier === 'ops' ||
                  payload.resolvedTier === 'fast' ||
                  payload.resolvedTier === 'deep')
              ) {
                lockedTurnTier = payload.resolvedTier
              }
              if (!hopToolCalled && payload.reply && !hopReply) hopReply = payload.reply
            },
            onError: (msg) => {
              if (!isTurnAlive()) return
              hopStreamError = msg || '流式路由失败'
            },
          },
          controller.signal,
        )

        if (!hopStreamError && streamRes.hadError) {
          hopStreamError = streamRes.errorMessage || '流式路由失败'
        } else if (!hopStreamError && !streamRes.sawDone && !streamRes.aborted) {
          hopStreamError = '流式连接提前结束'
        }

        await pendingExec
        if (!isTurnAlive()) break

        if (hopStreamError) {
          streamErrorMsg = hopStreamError
          break
        }

        lastHopToolCalled = hopToolCalled
        if (!hopToolCalled && hopReply) finalReply = hopReply

        const stBeforeNextHop = useCanvasFlowStore.getState()
        const wantsNextHop =
          !hitErrCircuitBreak &&
          !stBeforeNextHop.pendingConfirm &&
          stBeforeNextHop.status !== 'confirming' &&
          hopRecords.length > 0 &&
          (hopHadError || hopNeedsInspect)
        if (wantsNextHop) {
          if (hop + 1 < MAX_REACT_HOPS) {
            // 保留完整本轮观测供续跳阅读，赋予全局唯一 tool_call_id
            const uniqueHopCalls = assignUniqueToolCallIds(hopRecords, `${turnUid}_h${hop}`)
            reactSteps.push({ tool_calls: uniqueHopCalls })
            const stLoop = useCanvasFlowStore.getState()
            if (!stLoop.pendingConfirm && stLoop.status !== 'confirming') {
              stLoop.setStatus('thinking')
              stLoop.setWorkStage('思考中')
            }
            continue
          }
          hitMaxHops = true
          maxHopsHadError = hopHadError
        }
        break
      }

      // 落库与展示终态前强制校验 sessionClearEpoch === startClearEpoch，彻底杜绝清空记录后旧回合复活
      if (isTurnAlive()) {
        if (execCtx) finalizeFlowExec(execCtx)

        // SSE event:error 独立失败分支：不写空回复脏历史、不 800ms 瞬清报错
        if (streamErrorMsg) {
          const stErr = useCanvasFlowStore.getState()
          stErr.setWorkStage('')
          if (this.queue.length === 0 && stErr.userLiveText === transcript) {
            stErr.setUserLiveText('')
          }
          stErr.setErrorText(streamErrorMsg)
          stErr.setStatus('error')
          traceFlow('coord', 'turn_stream_error', {
            textLen: transcript.length,
            error: streamErrorMsg,
            hops: reactSteps.length + 1,
          })
          this.scheduleIdleClear(3600)
          return
        }

        const totalMs = Math.round(performance.now() - (releasePerfMs ?? tTurnStart))
        const metrics: FlowLatencyMetrics = {
          path: 'L1-stream',
          ttftMs: firstHopTtftMs,
          firstToolMs,
          llmTotalMs: totalLlmMs || undefined,
          serverTotalMs: totalServerMs || undefined,
          totalMs,
          escalated: anyEscalated || undefined,
          repaired: anyRepaired || undefined,
          promptTokens: lastPromptTokens,
          cachedTokens: lastCachedTokens,
          reactHops: reactSteps.length + 1,
          modelLabel: lastModelUsed || preset.shortLabel,
        }

        const st = useCanvasFlowStore.getState()
        st.setLastMetrics(metrics)
        st.setWorkStage('')
        const hasTools = allToolNames.length > 0
        const hasPendingConfirm = Boolean(st.pendingConfirm)

        // 先判连续失败熔断：严禁被前跳（Hop-0）残留 st.agentReply 掩盖真实错误
        let spokenReply = ''
        let endedInError = false
        if (hitErrCircuitBreak && !clarifyReply && !hasPendingConfirm) {
          spokenReply = '该操作连续失败，请指定具体目标'
          endedInError = true
        } else {
          // 优先保留并发 flow_clarify 短问/提醒，其次保留末跳无工具纯文本终答，最后回退到工具附带 say
          spokenReply =
            clarifyReply ||
            (!lastHopToolCalled && finalReply
              ? finalReply
              : hasTools
                ? st.agentReply
                : finalReply || st.agentReply)

          // 撞 3 跳上限兜底：报错优先报真实错误（严禁被前跳 hadInspectInTurn 掩盖成“资料已读完”）
          if (!spokenReply && !hasPendingConfirm) {
            if (hitMaxHops && maxHopsHadError) {
              spokenReply = '部分操作未成功，请重试或指定目标'
              endedInError = true
            } else if (hitMaxHops) {
              spokenReply = hadInspectInTurn ? '资料已读完，要继续下一步吗？' : '步骤较多未完成，要继续吗？'
            }
          }
        }

        // 仅真问句（句尾含 ？/?）或存在候选徽章时才进入 clarifying 常驻态；纯告知/边界提醒正常自动淡出不锁态
        const hasCandidateBadges = Object.keys(st.candidateBadges).length > 0
        const isQuestion =
          !endedInError &&
          !hasPendingConfirm &&
          Boolean(spokenReply) &&
          (/[？?](?:[”"’'\s]|（[^）]*）|\([^)]*\))*$/.test(spokenReply) || hasCandidateBadges)

        if (endedInError) {
          st.setErrorText(spokenReply)
          st.setAgentReply('')
        } else {
          st.setAgentReply(spokenReply)
        }

        // 仅当实时气泡仍属于本轮转写时清空，避免抹掉用户排队正在说的新句子
        if (this.queue.length === 0 && st.userLiveText === transcript) {
          st.setUserLiveText('')
        }

        // 过滤仅保留当前仍存活于画布的节点 ID，杜绝流中途被用户删除的脏 ID 污染 sessionTurns 与 刚建:
        const liveNodeIdSet = new Set(useCanvasGraphStore.getState().nodes.map((n) => n.id))
        const liveCreatedIds = Array.from(new Set(execCtx?.createdNodeIds || [])).filter((id) =>
          liveNodeIdSet.has(id),
        )
        const liveAffectedIds = Array.from(new Set(execCtx?.affectedNodeIds || [])).filter((id) =>
          liveNodeIdSet.has(id),
        )

        const archivedExecuted = archiveToolCallsForSession(allExecuted, turnUid)
        const cleanToolNames = archivedExecuted.map((tc) => tc.name)
        st.appendHistory({
          userText: transcript,
          reply: spokenReply,
          tools: cleanToolNames,
          metrics,
        })
        st.pushSessionTurn({
          userText: transcript,
          reply: spokenReply,
          tools: cleanToolNames,
          executedToolCalls: archivedExecuted,
          isDiscussion: !hasTools,
          createdNodeIds: liveCreatedIds,
          affectedNodeIds: liveAffectedIds,
        })

        if (endedInError) {
          st.setStatus('error')
        } else if (hasPendingConfirm) {
          st.setStatus('confirming')
        } else if (isQuestion) {
          st.setStatus('clarifying')
        } else if (st.status === 'thinking' || st.status === 'clarifying') {
          st.setStatus('idle')
        }

        traceFlow('coord', 'turn_done', {
          textLen: transcript.length,
          tools: allToolNames,
          totalMs,
          firstToolMs,
          hops: reactSteps.length + 1,
          hitMaxHops,
          hitErrCircuitBreak,
        })
        void this.maybeCompactMemory(pid)
        if (endedInError) {
          this.scheduleIdleClear(3600)
        } else if (!isQuestion && !hasPendingConfirm) {
          this.scheduleIdleClear(spokenReply ? 4500 : 800)
        }
      }
    } catch (e: any) {
      const wasAlive = isTurnAlive()
      // 先中止 controller 并推进 turnEpoch，杜绝已入队 pendingExec 在 catch/finally 后以僵尸态继续执行
      controller.abort()
      if (this.turnEpoch === epoch) {
        this.turnEpoch += 1
      }
      const catchEpoch = this.turnEpoch
      await pendingExec.catch(() => {})

      if (
        wasAlive &&
        this.turnEpoch === catchEpoch &&
        useCanvasFlowStore.getState().sessionClearEpoch === startClearEpoch
      ) {
        // 断流前若已有工具落卡，务必先收口自动编组/布局/聚焦，避免残留未整理卡片
        if (execCtx && execCtx.createdNodeIds.length > 0) {
          finalizeFlowExec(execCtx)
        }
        const rawMsg = typeof e?.message === 'string' ? e.message.trim() : ''
        const isNetErr =
          e instanceof TypeError ||
          /failed to fetch|network|load failed|err_network|econnreset|incomplete_chunked/i.test(rawMsg)
        const msg = isNetErr ? '连接中断，请重试' : rawMsg || '指令执行异常'
        const stErr = useCanvasFlowStore.getState()
        stErr.setWorkStage('')
        if (this.queue.length === 0 && stErr.userLiveText === transcript) {
          stErr.setUserLiveText('')
        }
        stErr.setErrorText(msg)
        stErr.setStatus('error')
        this.scheduleIdleClear(3600)
      }
    } finally {
      if (this.activeTurn?.epoch === epoch) {
        this.activeTurn = null
        useCanvasFlowStore.getState().setWorkStage('')
      }
      this.setBusy(this.activeTurn !== null || this.queue.length > 0)
      void useCanvasGraphStore.getState().persistGraph()
    }
  }

  /**
   * 后台非阻塞记忆压缩（Compaction）：
   * - 透传精简归档后的 executedToolCalls 摘要与保留窗口 recentContext（防止新旧记忆脑裂）
   * - 严校验 res.ok === true + AbortController 联动 abortAll + sessionClearEpoch/lastCompactedTurn 锚点安全推进水位
   */
  private async maybeCompactMemory(projectId: number) {
    if (this.compacting) return
    const st = useCanvasFlowStore.getState()
    const turns = st.sessionTurns
    if (turns.length < COMPACT_MIN_TURNS_FOR_CHARS) return
    const estChars = turns.reduce(
      (sum, t) =>
        sum +
        t.userText.length +
        t.reply.length +
        (t.executedToolCalls || []).reduce((s2, tc) => {
          const argLen = tc.arguments ? JSON.stringify(tc.arguments).length : 0
          return s2 + argLen + (tc.result?.length || 0)
        }, 0),
      0,
    )
    if (turns.length < COMPACT_TRIGGER_TURNS && estChars < COMPACT_TRIGGER_CHARS) return

    const keepRecent =
      turns.length >= COMPACT_KEEP_RECENT + 2
        ? COMPACT_KEEP_RECENT
        : Math.max(2, Math.floor(turns.length / 2))
    const compactCount = turns.length - keepRecent
    if (compactCount <= 0) return

    const expectedClearEpoch = st.sessionClearEpoch
    const rawSlice = turns.slice(0, compactCount)
    const keptSlice = turns.slice(compactCount)
    const lastCompactedTurn = rawSlice[rawSlice.length - 1]
    const sliceToCompact = rawSlice.map((t) => ({
      user: t.userText,
      reply: t.reply,
      ...(t.executedToolCalls?.length
        ? {
            tool_calls: t.executedToolCalls.map((tc) => ({
              name: tc.name,
              arguments: tc.arguments,
              result: tc.result,
            })),
          }
        : {}),
    }))
    const recentContext = buildRecentContextSummary(keptSlice)

    const myCompactEpoch = ++this.compactEpoch
    const compactCtrl = new AbortController()
    this.compactController = compactCtrl
    this.compacting = true
    let applied = false
    try {
      const res = await api<{ ok?: boolean; summary?: string }>(
        `/api/flow/projects/${projectId}/compact-memory`,
        {
          method: 'POST',
          signal: compactCtrl.signal,
          body: JSON.stringify({
            previousSummary: st.sessionMemory || '',
            turns: sliceToCompact,
            ...(recentContext ? { recentContext } : {}),
          }),
        },
      )
      const cur = useCanvasFlowStore.getState()
      // 严校验 res?.ok === true && 非空 summary：后端压缩失败返回 ok:false 回退流水账时绝不覆写正式备忘录或删除原对话
      if (
        res?.ok === true &&
        Boolean(res?.summary?.trim()) &&
        this.compactEpoch === myCompactEpoch &&
        !compactCtrl.signal.aborted &&
        cur.activeProjectId === projectId &&
        cur.sessionClearEpoch === expectedClearEpoch
      ) {
        const beforeLen = cur.sessionTurns.length
        cur.applyCompactedMemory(res.summary!.trim(), compactCount, {
          expectedClearEpoch,
          lastCompactedTurn,
          minKeepTurns: keepRecent,
        })
        applied = useCanvasFlowStore.getState().sessionTurns.length < beforeLen
      }
    } catch {
      // 压缩失败或被 abortAll 取消静默跳过，绝不影响主流程
    } finally {
      if (this.compactEpoch === myCompactEpoch) {
        this.compacting = false
        if (this.compactController === compactCtrl) {
          this.compactController = null
        }
        if (applied) {
          const after = useCanvasFlowStore.getState()
          if (
            after.activeProjectId === projectId &&
            after.sessionClearEpoch === expectedClearEpoch &&
            after.sessionTurns.length >= COMPACT_TRIGGER_TURNS
          ) {
            window.setTimeout(() => {
              void this.maybeCompactMemory(projectId)
            }, 0)
          }
        }
      }
    }
  }
}
