/**
 * Flow 端到端测试日志上报客户端（fire-and-forget 批量异步上报至 /api/flow/trace）。
 * - 零阻塞、静默容错，绝不影响语音主链路。
 * - 兼容 Node 单元测试环境（无 window/fetch 时自动 no-op）。
 */

export interface FlowTraceItem {
  cat: string
  ev: string
  clientTs: string
  monoMs: number
  data?: Record<string, any>
}

export const FLOW_TRACE_SESSION_ID = `fe_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`

const MAX_BUFFER_LEN = 60
const FLUSH_INTERVAL_MS = 800

let buffer: FlowTraceItem[] = []
let flushTimer: ReturnType<typeof setTimeout> | null = null
let lifecycleBound = false

function canSend(): boolean {
  return typeof window !== 'undefined' && typeof fetch === 'function'
}

function nowIso(): string {
  try {
    return new Date().toISOString()
  } catch {
    return ''
  }
}

function bindLifecycleOnce() {
  if (lifecycleBound || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return
  lifecycleBound = true
  window.addEventListener('pagehide', () => {
    flushFlowTraces(true)
  })
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        flushFlowTraces(true)
      }
    })
  }
}

function scheduleFlush() {
  if (flushTimer != null) return
  flushTimer = globalThis.setTimeout(() => {
    flushTimer = null
    flushFlowTraces(false)
  }, FLUSH_INTERVAL_MS)
}

export function flushFlowTraces(keepalive = false): void {
  if (flushTimer != null) {
    globalThis.clearTimeout(flushTimer)
    flushTimer = null
  }
  if (!canSend() || buffer.length === 0) return

  const batch = buffer
  buffer = []

  const token = typeof localStorage !== 'undefined' ? localStorage.getItem('token') || '' : ''
  if (!token) return

  try {
    const body = JSON.stringify({
      sessionId: FLOW_TRACE_SESSION_ID,
      events: batch,
    })
    void fetch('/api/flow/trace', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body,
      keepalive,
    }).catch(() => {
      // swallow silently
    })
  } catch {
    // swallow silently
  }
}

export function traceFlow(
  cat: string,
  ev: string,
  data?: Record<string, any>,
  flushSoon = false,
): void {
  if (!canSend()) return
  bindLifecycleOnce()
  const monoMs = typeof performance !== 'undefined' ? Math.round(performance.now()) : 0
  buffer.push({
    cat,
    ev,
    clientTs: nowIso(),
    monoMs,
    ...(data ? { data } : {}),
  })
  if (buffer.length > MAX_BUFFER_LEN) {
    buffer = buffer.slice(buffer.length - MAX_BUFFER_LEN)
  }
  if (flushSoon || buffer.length >= 25) {
    flushFlowTraces(false)
  } else {
    scheduleFlush()
  }
}
