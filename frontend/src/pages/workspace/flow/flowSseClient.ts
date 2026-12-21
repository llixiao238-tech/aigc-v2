import type { FlowToolCall } from './flowTypes'

export interface FlowStreamDonePayload {
  reply: string
  ttftMs: number
  firstToolMs: number
  llmTotalMs: number
  serverTotalMs: number
  promptTokens?: number
  cachedTokens?: number
  completionTokens?: number
  providerUsed: string
  modelUsed: string
  toolCount: number
  speculative?: boolean
  escalated?: boolean
  repaired?: boolean
}

export interface FlowStreamHandlers {
  onReplyDelta?: (delta: string, replace?: boolean) => void
  onToolCall?: (tc: FlowToolCall) => void
  onDone?: (payload: FlowStreamDonePayload) => void
  onError?: (message: string) => void
}

/**
 * 流式 SSE 客户端：调用 POST /api/flow/projects/{projectId}/route/stream，
 * 增量解码 UTF-8 文本块，按 SSE 帧边界实时分发 reply_delta / tool_call / done / error。
 */
export async function streamFlowRoute(
  projectId: number,
  body: Record<string, any>,
  handlers: FlowStreamHandlers,
  signal: AbortSignal,
): Promise<void> {
  const token = localStorage.getItem('token')
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'text/event-stream',
  }
  if (token) headers['Authorization'] = `Bearer ${token}`

  const res = await fetch(`/api/flow/projects/${projectId}/route/stream`, {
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
      return
    }

    if (eventName === 'reply_delta') {
      handlers.onReplyDelta?.(String(parsed?.delta || ''), Boolean(parsed?.replace))
    } else if (eventName === 'tool_call') {
      if (parsed?.name) {
        handlers.onToolCall?.({
          id: String(parsed.id || `tc_${Date.now()}`),
          name: String(parsed.name),
          arguments: parsed.arguments && typeof parsed.arguments === 'object' ? parsed.arguments : {},
          index: typeof parsed.index === 'number' ? parsed.index : undefined,
        })
      }
    } else if (eventName === 'done') {
      sawDone = true
      handlers.onDone?.(parsed as FlowStreamDonePayload)
    } else if (eventName === 'error') {
      sawDone = true
      handlers.onError?.(String(parsed?.message || '流式路由失败'))
    }
  }

  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      let match: RegExpExecArray | null
      const sep = /\r?\n\r?\n/g
      let lastIdx = 0
      while ((match = sep.exec(buffer)) !== null) {
        const frame = buffer.slice(lastIdx, match.index)
        lastIdx = match.index + match[0].length
        if (frame.trim()) emitFrame(frame)
      }
      if (lastIdx > 0) buffer = buffer.slice(lastIdx)
    }
    // Flush trailing bytes / partial frame
    buffer += decoder.decode()
    if (buffer.trim()) emitFrame(buffer)
    if (!sawDone && !signal.aborted) {
      handlers.onError?.('流式连接提前结束')
    }
  } finally {
    try {
      reader.releaseLock()
    } catch {
      // ignore
    }
  }
}
