const LAST_SENT: { key: string; ts: number } = { key: '', ts: 0 }

function randId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-5)}`
}

function getOrCreateId(storage: Storage, key: string, prefix: string): string {
  try {
    let val = storage.getItem(key)
    if (!val) {
      val = randId(prefix)
      storage.setItem(key, val)
    }
    return val
  } catch {
    return randId(prefix)
  }
}

/**
 * 上报单次页面访问至 POST /api/visit（与落地页共享 flow_vid / flow_sid，打通全站 UV 追踪）
 */
export function trackPageVisit(pathname: string): void {
  if (typeof window === 'undefined') return
  const page = pathname || '/'
  const now = Date.now()
  // 防止 React 18 StrictMode 重复挂载导致的同路径瞬间双报
  if (LAST_SENT.key === page && now - LAST_SENT.ts < 1500) return
  LAST_SENT.key = page
  LAST_SENT.ts = now

  const payload = JSON.stringify({
    visitorId: getOrCreateId(window.localStorage, 'flow_vid', 'v'),
    sessionId: getOrCreateId(window.sessionStorage, 'flow_sid', 's'),
    page,
    title: (document.title || 'flow').slice(0, 120),
    referrer: (document.referrer || '').slice(0, 500),
    screen: window.screen ? `${window.screen.width}x${window.screen.height}` : '',
  })

  const token = (() => {
    try {
      return window.localStorage.getItem('token')
    } catch {
      return null
    }
  })()

  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (token) headers.Authorization = `Bearer ${token}`

  fetch('/api/visit', {
    method: 'POST',
    headers,
    body: payload,
    keepalive: true,
    credentials: 'same-origin',
  }).catch(() => {})
}
