/**
 * 画布视频首帧海报缓存器 + 解码器限流池：
 * - 画布上挂载 10~30+ 视频卡时，避免同时常驻几十个 `<video>` 撑爆 Chromium 硬件解码器池（通常上限 6~8 个）
 * - 并发上限 = 2：用离屏 `<video>` 提取首帧缩放为轻量 JPEG Blob URL（<=720px），提取完毕立刻释放解码器
 * - 用户点击卡片播放时再按需挂载真 `<video>`；暂停后自动退回静态封面释放硬件解码器
 * - 跨域且无 CORS 授权的外部视频优雅回退原生 `<video preload="metadata">`，零白屏
 */

export interface VideoPosterEntry {
  posterUrl: string | null
  width: number
  height: number
  aspect: number
  duration: number
  failed?: boolean
}

const MAX_CACHE_ENTRIES = 120
const MAX_CONCURRENT_EXTRACT = 2
const MAX_POSTER_W = 720
const EXTRACT_TIMEOUT_MS = 8000

const cache = new Map<string, VideoPosterEntry>()
const inFlight = new Map<string, Promise<VideoPosterEntry>>()
const queue: Array<() => void> = []
let activeCount = 0

function touchCache(url: string, entry: VideoPosterEntry) {
  if (cache.has(url)) cache.delete(url)
  cache.set(url, entry)
  while (cache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value
    if (!oldestKey) break
    const oldest = cache.get(oldestKey)
    cache.delete(oldestKey)
    if (oldest?.posterUrl && oldest.posterUrl.startsWith('blob:')) {
      try {
        URL.revokeObjectURL(oldest.posterUrl)
      } catch {
        // ignore
      }
    }
  }
}

export function getCachedVideoPoster(url: string): VideoPosterEntry | null {
  const hit = cache.get(url)
  if (!hit) return null
  cache.delete(url)
  cache.set(url, hit)
  return hit
}

function isSameOriginUrl(url: string): boolean {
  if (!url) return true
  if (url.startsWith('/') || url.startsWith('blob:') || url.startsWith('data:')) return true
  if (typeof window === 'undefined') return true
  try {
    return new URL(url, window.location.href).origin === window.location.origin
  } catch {
    return false
  }
}

function drainQueue() {
  while (activeCount < MAX_CONCURRENT_EXTRACT && queue.length > 0) {
    const run = queue.shift()
    if (run) run()
  }
}

function runExtract(url: string): Promise<VideoPosterEntry> {
  return new Promise((resolve) => {
    const start = () => {
      activeCount += 1
      let settled = false
      const video = document.createElement('video')
      video.muted = true
      video.playsInline = true
      video.preload = 'auto'
      if (!isSameOriginUrl(url)) {
        video.crossOrigin = 'anonymous'
      }

      let timeoutId = 0
      let seekFallbackId = 0

      const cleanupAndResolve = (entry: VideoPosterEntry) => {
        if (settled) return
        settled = true
        if (timeoutId) window.clearTimeout(timeoutId)
        if (seekFallbackId) window.clearTimeout(seekFallbackId)
        video.onloadeddata = null
        video.onseeked = null
        video.onerror = null
        try {
          video.pause()
          video.removeAttribute('src')
          video.load()
        } catch {
          // ignore
        }
        touchCache(url, entry)
        activeCount = Math.max(0, activeCount - 1)
        drainQueue()
        resolve(entry)
      }

      const captureFrame = () => {
        if (settled) return
        const vw = video.videoWidth || 0
        const vh = video.videoHeight || 0
        const dur = Number.isFinite(video.duration) && video.duration > 0 ? Number(video.duration.toFixed(2)) : 0
        const aspect = vw > 0 && vh > 0 ? Number((vw / vh).toFixed(4)) : 16 / 9
        if (vw <= 0 || vh <= 0) {
          cleanupAndResolve({ posterUrl: null, width: 0, height: 0, aspect, duration: dur, failed: true })
          return
        }
        const scale = vw > MAX_POSTER_W ? MAX_POSTER_W / vw : 1
        const cw = Math.max(1, Math.round(vw * scale))
        const ch = Math.max(1, Math.round(vh * scale))
        try {
          const canvas = document.createElement('canvas')
          canvas.width = cw
          canvas.height = ch
          const ctx = canvas.getContext('2d')
          if (!ctx) {
            cleanupAndResolve({ posterUrl: null, width: vw, height: vh, aspect, duration: dur, failed: true })
            return
          }
          ctx.drawImage(video, 0, 0, cw, ch)
          canvas.toBlob(
            (blob) => {
              if (!blob) {
                cleanupAndResolve({ posterUrl: null, width: vw, height: vh, aspect, duration: dur, failed: true })
                return
              }
              const posterUrl = URL.createObjectURL(blob)
              cleanupAndResolve({ posterUrl, width: vw, height: vh, aspect, duration: dur })
            },
            'image/jpeg',
            0.84,
          )
        } catch {
          // 跨域无 CORS 授权导致 canvas tainted 时优雅回退原生 <video>
          cleanupAndResolve({ posterUrl: null, width: vw, height: vh, aspect, duration: dur, failed: true })
        }
      }

      video.onloadeddata = () => {
        if (settled) return
        // 尽量跳到 0.05s 避开首帧全黑，若 160ms 内未完成 seek 则直接截取当前已解码帧
        if (Number.isFinite(video.duration) && video.duration > 0.25 && video.currentTime < 0.04) {
          try {
            video.currentTime = Math.min(0.08, video.duration * 0.05)
            seekFallbackId = window.setTimeout(captureFrame, 180)
            return
          } catch {
            // fallback directly
          }
        }
        captureFrame()
      }

      video.onseeked = () => {
        captureFrame()
      }

      video.onerror = () => {
        cleanupAndResolve({ posterUrl: null, width: 0, height: 0, aspect: 16 / 9, duration: 0, failed: true })
      }

      timeoutId = window.setTimeout(() => {
        if (video.readyState >= 2) captureFrame()
        else cleanupAndResolve({ posterUrl: null, width: 0, height: 0, aspect: 16 / 9, duration: 0, failed: true })
      }, EXTRACT_TIMEOUT_MS)

      video.src = url
      try {
        video.load()
      } catch {
        // ignore
      }
    }

    if (activeCount < MAX_CONCURRENT_EXTRACT) start()
    else queue.push(start)
  })
}

export function requestVideoPoster(url: string): Promise<VideoPosterEntry> {
  if (!url || typeof document === 'undefined') {
    return Promise.resolve({ posterUrl: null, width: 0, height: 0, aspect: 16 / 9, duration: 0, failed: true })
  }
  const cached = getCachedVideoPoster(url)
  if (cached) return Promise.resolve(cached)
  const existing = inFlight.get(url)
  if (existing) return existing
  const promise = runExtract(url).finally(() => {
    inFlight.delete(url)
  })
  inFlight.set(url, promise)
  return promise
}
