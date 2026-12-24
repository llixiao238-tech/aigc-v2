import { useEffect, useState } from 'react'

/**
 * 全局画廊视频并发调度器：
 * - HTTP/1.1 同源最多 6 条 TCP 连接，若 15+ 离屏视频同时 preload="auto"，
 *   新滑进视口的视频会永久卡在队列后方（加载极久甚至看似完全不加载）。
 * - 严格限制同时「正在缓冲下载」的视频数量（桌面 3 条 / 移动端 2 条），
 *   按优先级（首屏 Hero > 其他 Hero > 瀑布流卡）放行；
 * - 卡片离屏立刻退回槽位并断开未完成的下载；已缓冲就绪的卡片自动让出下载槽位给下一张。
 */

interface SlotEntry {
  id: number
  priority: number
  onGrant: (granted: boolean) => void
}

const MAX_ACTIVE_DOWNLOADS = () =>
  typeof window !== 'undefined' && window.innerWidth <= 767 ? 2 : 3

let nextId = 1
const activeIds = new Set<number>()
const waiting: SlotEntry[] = []

function pump() {
  const cap = MAX_ACTIVE_DOWNLOADS()
  waiting.sort((a, b) => a.priority - b.priority || a.id - b.id)
  while (activeIds.size < cap && waiting.length > 0) {
    const item = waiting.shift()!
    activeIds.add(item.id)
    item.onGrant(true)
  }
}

function requestSlot(id: number, priority: number, onGrant: (granted: boolean) => void) {
  if (activeIds.has(id)) return
  if (waiting.some((w) => w.id === id)) return
  waiting.push({ id, priority, onGrant })
  pump()
}

function releaseSlot(id: number) {
  const idx = waiting.findIndex((w) => w.id === id)
  if (idx >= 0) waiting.splice(idx, 1)
  if (activeIds.delete(id)) {
    pump()
  }
}

/**
 * 申请视频下载槽位：
 * - want = true（当前在视口内）时排队获取槽位；
 * - isReady = true（canplay/已缓冲）时立刻释放下载槽位让给下一个视口卡片，但保持已挂载可播放；
 * - want = false（离屏）时立刻释放槽位。
 */
export function useVideoLoadSlot(want: boolean, isReady: boolean, priority = 2): boolean {
  const [id] = useState(() => nextId++)
  const [granted, setGranted] = useState(() => priority === 0 && want)

  useEffect(() => {
    if (!want) {
      setGranted(false)
      releaseSlot(id)
      return
    }
    if (priority === 0) {
      setGranted(true)
      if (isReady) releaseSlot(id)
      else requestSlot(id, 0, setGranted)
      return
    }
    if (isReady) {
      releaseSlot(id)
      return
    }
    requestSlot(id, priority, setGranted)
    return () => {
      releaseSlot(id)
    }
  }, [id, want, isReady, priority])

  return want && granted
}
