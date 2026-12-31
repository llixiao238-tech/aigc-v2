import type { FlowToolCall } from './flowTypes'

export interface FlowStreamDonePayload {
  reply: string
  ttftMs: number
  firstReasoningMs?: number
  firstActionMs?: number
  firstToolMs: number
  llmTotalMs: number
  serverTotalMs: number
  promptTokens?: number
  cachedTokens?: number
  completionTokens?: number
  reasoningTokens?: number
  providerUsed: string
  modelUsed: string
  resolvedTier?: 'ops' | 'fast' | 'deep'
  toolCount: number
  speculative?: boolean
  escalated?: boolean
  repaired?: boolean
}

export interface FlowToolCallDelta {
  id: string
  index: number
  name: string
  partial: Record<string, any>
}

export interface FlowStreamHandlers {
  onReplyDelta?: (delta: string, replace?: boolean) => void
  onStage?: (stage: { tool: string; label: string }) => void
  onToolCallDelta?: (delta: FlowToolCallDelta) => void
  onToolCall?: (tc: FlowToolCall) => void
  onDone?: (payload: FlowStreamDonePayload) => void
  onError?: (message: string) => void
}

export interface FlowStreamResult {
  hadError: boolean
  errorMessage?: string
  sawDone: boolean
  aborted: boolean
}

let fallbackToolCallSeq = 0

const TRANSIENT_RETRY_DELAY_MS = 350
const NETWORK_ERR_USER_MSG = '连接中断，请重试'

class PrematureEmptyEofError extends Error {
  constructor() {
    super('流式连接提前结束')
    this.name = 'PrematureEmptyEofError'
  }
}

function isTransientNetworkError(err: unknown, signal: AbortSignal): boolean {
  if (signal.aborted) return false
  if ((err as { name?: string } | null)?.name === 'AbortError') return false
  if (err instanceof TypeError) return true
  const msg = String((err as { message?: string } | null)?.message || '')
  return /failed to fetch|network|load failed|err_network|econnreset|incomplete_chunked|connection/i.test(msg)
}

function waitAbortable(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) {
    return Promise.reject(new DOMException('Aborted', 'AbortError'))
  }
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      window.clearTimeout(timer)
      reject(new DOMException('Aborted', 'AbortError'))
    }
    const timer = window.setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

async function consumeFlowSseOnce(
  url: string,
  body: Record<string, any>,
  handlers: {
    onReplyDelta?: (delta: string, replace?: boolean) => void
    onStage?: (stage: { tool: string; label: string }) => void
    onToolCallDelta?: (delta: FlowToolCallDelta) => void
    onToolCall?: (tc: FlowToolCall) => void
    onDone?: (payload: any) => void
    onError?: (message: string) => void
  },
  signal: AbortSignal,
  onReceivedEvent: () => void,
  canRetryEmptyEof: boolean,
): Promise<FlowStreamResult> {
  const token = localStorage.getItem('token')
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'text/event-stream',
  }
  if (token) headers['Authorization'] = `Bearer ${token}`

  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal,
  })

  if (res.status === 401) {
    localStorage.removeItem('token')
    window.location.href = '/login'
    throw new Error('Unauthorized')
  }

  if (!res.ok) {
    const err = await res.json().catch(() => ({ message: res.statusText }))
    throw new Error(err.message || err.error || `HTTP ${res.status}`)
  }

  if (!res.body) {
    throw new Error('浏览器不支持流式响应')
  }

  const reader = res.body.getReader()
  const decoder = new TextDecoder('utf-8')
  let buffer = ''
  let sawDone = false
  let hadError = false
  let receivedAnyEvent = false
  let errorMessage: string | undefined

  const markEvent = () => {
    receivedAnyEvent = true
    onReceivedEvent()
  }

  const recordStreamError = (msg: string) => {
    const clean = msg.trim() || '流式路由失败'
    hadError = true
    errorMessage = clean
    handlers.onError?.(clean)
  }

  const emitFrame = (rawFrame: string) => {
    const lines = rawFrame.split(/\r?\n/)
    let eventName = 'message'
    const dataLines: string[] = []
    for (const line of lines) {
      if (!line || line.startsWith(':')) continue
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim()
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trimStart())
      }
    }
    if (!dataLines.length) return
    const rawData = dataLines.join('\n')
    let parsed: any
    try {
      parsed = JSON.parse(rawData)
    } catch {
      if (eventName === 'error') {
        markEvent()
        recordStreamError(rawData)
      }
      return
    }

    if (eventName === 'reply_delta') {
      markEvent()
      handlers.onReplyDelta?.(String(parsed?.delta || ''), Boolean(parsed?.replace))
    } else if (eventName === 'stage') {
      if (parsed?.label) {
        markEvent()
        handlers.onStage?.({
          tool: String(parsed.tool || ''),
          label: String(parsed.label),
        })
      }
    } else if (eventName === 'tool_call_delta') {
      if (parsed?.name && parsed?.partial && typeof parsed.partial === 'object') {
        markEvent()
        handlers.onToolCallDelta?.({
          id: String(parsed.id || `tc_${typeof parsed.index === 'number' ? parsed.index : 0}`),
          index: typeof parsed.index === 'number' ? parsed.index : 0,
          name: String(parsed.name),
          partial: parsed.partial,
        })
      }
    } else if (eventName === 'tool_call') {
      if (parsed?.name) {
        markEvent()
        handlers.onToolCall?.({
          id: String(parsed.id || `tc_${Date.now()}_${++fallbackToolCallSeq}`),
          name: String(parsed.name),
          arguments: parsed.arguments && typeof parsed.arguments === 'object' ? parsed.arguments : {},
          index: typeof parsed.index === 'number' ? parsed.index : undefined,
        })
      }
    } else if (eventName === 'done') {
      markEvent()
      sawDone = true
      handlers.onDone?.(parsed)
    } else if (eventName === 'error') {
      markEvent()
      recordStreamError(String(parsed?.message || '流式路由失败'))
    }
  }

  try {
    while (true) {
      if (signal.aborted) break
      const { value, done } = await reader.read()
      if (done || signal.aborted) break
      buffer += decoder.decode(value, { stream: true })
      let match: RegExpExecArray | null
      const sep = /\r?\n\r?\n/g
      let lastIdx = 0
      while ((match = sep.exec(buffer)) !== null) {
        if (signal.aborted) break
        const frame = buffer.slice(lastIdx, match.index)
        lastIdx = match.index + match[0].length
        if (frame.trim()) emitFrame(frame)
      }
      if (lastIdx > 0) buffer = buffer.slice(lastIdx)
      if (signal.aborted) break
    }
    if (!signal.aborted) {
      buffer += decoder.decode()
      if (buffer.trim()) emitFrame(buffer)
    }
    if (!sawDone && !hadError && !signal.aborted) {
      if (canRetryEmptyEof && !receivedAnyEvent) {
        throw new PrematureEmptyEofError()
      }
      recordStreamError('流式连接提前结束')
    }
  } finally {
    try {
      reader.releaseLock()
    } catch {
      // ignore
    }
  }

  return {
    hadError,
    errorMessage,
    sawDone,
    aborted: signal.aborted,
  }
}

async function consumeFlowSse(
  url: string,
  body: Record<string, any>,
  handlers: {
    onReplyDelta?: (delta: string, replace?: boolean) => void
    onStage?: (stage: { tool: string; label: string }) => void
    onToolCallDelta?: (delta: FlowToolCallDelta) => void
    onToolCall?: (tc: FlowToolCall) => void
    onDone?: (payload: any) => void
    onError?: (message: string) => void
  },
  signal: AbortSignal,
): Promise<FlowStreamResult> {
  for (let attempt = 0; attempt < 2; attempt++) {
    let receivedAnyEvent = false
    try {
      return await consumeFlowSseOnce(
        url,
        body,
        handlers,
        signal,
        () => {
          receivedAnyEvent = true
        },
        attempt === 0,
      )
    } catch (err) {
      if (signal.aborted || (err as { name?: string } | null)?.name === 'AbortError') {
        throw err
      }
      if (err instanceof PrematureEmptyEofError) {
        // 0 事件提前干净 EOF 等同于瞬时 0 事件断连：350ms 可中止退避后自动重试 1 次
        if (attempt === 0 && !receivedAnyEvent) {
          await waitAbortable(TRANSIENT_RETRY_DELAY_MS, signal)
          continue
        }
        const msg = '流式连接提前结束'
        handlers.onError?.(msg)
        return {
          hadError: true,
          errorMessage: msg,
          sawDone: false,
          aborted: signal.aborted,
        }
      }
      if (isTransientNetworkError(err, signal)) {
        // 仅在 0 事件（0 工具 / 0 文本）且未中断时自动做 1 次 350ms 退避重连，严禁重放已执行工具
        if (attempt === 0 && !receivedAnyEvent) {
          await waitAbortable(TRANSIENT_RETRY_DELAY_MS, signal)
          continue
        }
        throw new Error(NETWORK_ERR_USER_MSG)
      }
      throw err
    }
  }
  throw new Error(NETWORK_ERR_USER_MSG)
}

/**
 * 流式 SSE 客户端：调用 POST /api/flow/projects/{projectId}/route/stream，
 * 增量解码 UTF-8 文本块，按 SSE 帧边界实时分发 reply_delta / tool_call / done / error，
 * 并返回明确的终态标记（hadError / errorMessage / sawDone / aborted），向后兼容忽略返回值的旧调用方。
 */
export async function streamFlowRoute(
  projectId: number,
  body: Record<string, any>,
  handlers: FlowStreamHandlers,
  signal: AbortSignal,
): Promise<FlowStreamResult> {
  return consumeFlowSse(`/api/flow/projects/${projectId}/route/stream`, body, handlers, signal)
}
