import { useEffect, useState } from 'react'

/**
 * 全局首页媒体并发调度器（下载槽位 + 并发播放上限 + 弹窗挂起背景视频）：
 * 1. 下载并发上限：桌面 3 条 / 移动端 2 条，按优先级（首屏 Hero > 其他 Hero/悬停 > 瀑布流 > 词库）排队；
 * 2. 并发播放上限：严格限制同屏同时解码播放的 <video> 数量（画廊桌面 5 / 移动 2；词库桌面 4 / 移动 2），
 *    高优先级（如用户悬停）可抢占低优先级空闲播放位，离屏立刻释放；
 * 3. 弹窗挂起：打开专业影像词库时自动暂停背景 Hero/瀑布流视频，消除 backdrop-filter 叠加双重 GPU 解码。
 */

export type VideoChannel = 'feed' | 'modal'

interface DownloadEntry {
  id: number
  priority: number
  onGrant: (granted: boolean) => void
}

interface PlayEntry {
  id: number
  channel: VideoChannel
  priority: number
  order: number
  onGrant: (granted: boolean) => void
}

const isMobileViewport = () =>
  typeof window !== 'undefined' && window.innerWidth <= 767

const MAX_ACTIVE_DOWNLOADS = () => (isMobileViewport() ? 2 : 3)

const MAX_ACTIVE_PLAYBACK = (channel: VideoChannel) => {
  if (isMobileViewport()) return 2
  return channel === 'modal' ? 4 : 5
}

/* --------------------- 1. 背景画廊视频全局暂停（词库弹层打开时挂起） --------------------- */

let feedPausedCount = 0
const feedPausedListeners = new Set<(paused: boolean) => void>()

export function setHomeFeedVideosPaused(paused: boolean): void {
  const prev = feedPausedCount > 0
  feedPausedCount = paused ? feedPausedCount + 1 : Math.max(0, feedPausedCount - 1)
  const next = feedPausedCount > 0
  if (prev !== next) {
    feedPausedListeners.forEach((fn) => fn(next))
  }
}

export function useHomeFeedVideosPaused(): boolean {
  const [paused, setPaused] = useState(() => feedPausedCount > 0)

  useEffect(() => {
    setPaused(feedPausedCount > 0)
    feedPausedListeners.add(setPaused)
    return () => {
      feedPausedListeners.delete(setPaused)
    }
  }, [])

  return paused
}

/* --------------------- 2. 强制释放 <video> 解码管线与缓冲内存 --------------------- */

export function evictVideoElement(vid: HTMLVideoElement | null): void {
  if (!vid) return
  try {
    vid.pause()
    if (vid.hasAttribute('src') || vid.currentSrc) {
      vid.removeAttribute('src')
      vid.load()
    }
  } catch {
    // ignore media reset errors
  }
}

/* --------------------- 3. 下载缓冲槽位调度 --------------------- */

let nextId = 1
const activeDownloadIds = new Set<number>()
const waitingDownloads: DownloadEntry[] = []

function pumpDownloads() {
  const cap = MAX_ACTIVE_DOWNLOADS()
  waitingDownloads.sort((a, b) => a.priority - b.priority || a.id - b.id)
  while (activeDownloadIds.size < cap && waitingDownloads.length > 0) {
    const item = waitingDownloads.shift()!
    activeDownloadIds.add(item.id)
    item.onGrant(true)
  }
}

function requestDownloadSlot(id: number, priority: number, onGrant: (granted: boolean) => void) {
  if (activeDownloadIds.has(id)) return
  const existing = waitingDownloads.find((w) => w.id === id)
  if (existing) {
    existing.priority = priority
    existing.onGrant = onGrant
    return
  }
  waitingDownloads.push({ id, priority, onGrant })
  pumpDownloads()
}

function releaseDownloadSlot(id: number) {
  const idx = waitingDownloads.findIndex((w) => w.id === id)
  if (idx >= 0) waitingDownloads.splice(idx, 1)
  if (activeDownloadIds.delete(id)) {
    pumpDownloads()
  }
}

/**
 * 申请视频下载槽位：
 * - want = true 时排队获取下载位；
 * - isReady = true（canplay/已缓冲）时立刻释放下载位给下一个视频；
 * - want = false 或卸载时立刻释放（包含 priority === 0 分支，防止卸载泄漏）。
 */
export function useVideoLoadSlot(want: boolean, isReady: boolean, priority = 2): boolean {
  const [id] = useState(() => nextId++)
  const [granted, setGranted] = useState(() => priority === 0 && want)

  useEffect(() => {
    if (!want) {
      setGranted(false)
      releaseDownloadSlot(id)
      return
    }
    if (priority === 0) {
      setGranted(true)
      if (isReady) {
        releaseDownloadSlot(id)
        return
      }
      requestDownloadSlot(id, 0, setGranted)
      return () => {
        releaseDownloadSlot(id)
      }
    }
    if (isReady) {
      releaseDownloadSlot(id)
      return
    }
    requestDownloadSlot(id, priority, setGranted)
    return () => {
      releaseDownloadSlot(id)
    }
  }, [id, want, isReady, priority])

  return want && granted
}

/* --------------------- 4. 并发解码/播放上限调度 --------------------- */

const playPools: Record<
  VideoChannel,
  { active: Map<number, PlayEntry>; waiting: PlayEntry[] }
> = {
  feed: { active: new Map(), waiting: [] },
  modal: { active: new Map(), waiting: [] },
}

function pumpPlayback(channel: VideoChannel) {
  const pool = playPools[channel]
  const cap = MAX_ACTIVE_PLAYBACK(channel)
  pool.waiting.sort((a, b) => a.priority - b.priority || a.order - b.order || a.id - b.id)

  // 若等待队列存在严格更高优先级项（如悬停 priority=0 抢占空闲 priority=2），安全让位，同优先级不抖动
  while (pool.waiting.length > 0 && pool.active.size >= cap) {
    const candidate = pool.waiting[0]
    let worst: PlayEntry | null = null
    for (const act of pool.active.values()) {
      if (
        !worst ||
        act.priority > worst.priority ||
        (act.priority === worst.priority && act.order > worst.order)
      ) {
        worst = act
      }
    }
    if (!worst || candidate.priority >= worst.priority) break
    pool.active.delete(worst.id)
    pool.waiting.push(worst)
    worst.onGrant(false)

    const idx = pool.waiting.indexOf(candidate)
    if (idx >= 0) pool.waiting.splice(idx, 1)
    pool.active.set(candidate.id, candidate)
    candidate.onGrant(true)
    pool.waiting.sort((a, b) => a.priority - b.priority || a.order - b.order || a.id - b.id)
  }

  while (pool.active.size < cap && pool.waiting.length > 0) {
    const next = pool.waiting.shift()!
    pool.active.set(next.id, next)
    next.onGrant(true)
  }
}

function requestPlaybackSlot(entry: PlayEntry) {
  const pool = playPools[entry.channel]
  const act = pool.active.get(entry.id)
  if (act) {
    act.priority = entry.priority
    act.order = entry.order
    act.onGrant = entry.onGrant
    return
  }
  const existing = pool.waiting.find((w) => w.id === entry.id)
  if (existing) {
    existing.priority = entry.priority
    existing.order = entry.order
    existing.onGrant = entry.onGrant
  } else {
    pool.waiting.push(entry)
  }
  pumpPlayback(entry.channel)
}

function releasePlaybackSlot(channel: VideoChannel, id: number) {
  const pool = playPools[channel]
  const idx = pool.waiting.findIndex((w) => w.id === id)
  if (idx >= 0) pool.waiting.splice(idx, 1)
  if (pool.active.delete(id)) {
    pumpPlayback(channel)
  }
}

/**
 * 申请并发播放槽位：
 * - 桌面端画廊最多 5 路、词库最多 4 路并发播放；移动端最多 2 路；
 * - order 用于稳定优先放行靠上的可见卡片。
 */
export function useVideoPlaybackSlot(
  want: boolean,
  priority = 2,
  channel: VideoChannel = 'feed',
  order = 0,
): boolean {
  const [id] = useState(() => nextId++)
  const [granted, setGranted] = useState(false)

  useEffect(() => {
    if (!want) {
      setGranted(false)
      releasePlaybackSlot(channel, id)
      return
    }
    requestPlaybackSlot({ id, channel, priority, order, onGrant: setGranted })
    return () => {
      releasePlaybackSlot(channel, id)
    }
  }, [channel, id, want, priority, order])

  return want && granted
}
