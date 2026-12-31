import { useEffect, useRef, useState } from 'react'
import { useCanvasGraphStore } from '../stores/canvasGraphStore'
import { useCanvasUiStore } from '../stores/canvasUiStore'
import {
  SculptCameraIcon,
  SculptCloseIcon,
  SculptMarkIcon,
  SculptPauseIcon,
  SculptPlayIcon,
} from './FlowSculptIcons'

/** 轻量全局音视频句柄栈：支持画布卡与 HeroPreviewStage 同 nodeId 共存，卸载只移除自身元素绝不误删底层卡句柄 */
const activeMediaStacks = new Map<string, HTMLMediaElement[]>()
/** 画布并发播放视频预算（HeroPreviewStage 并排审看独立，不进入此表） */
const MAX_CONCURRENT_CANVAS_VIDEOS = 2
const activeVideoOrder: string[] = []

export function registerNodeMediaEl(
  nodeId: string,
  el: HTMLMediaElement | null,
  prevEl?: HTMLMediaElement | null,
) {
  if (el) {
    const stack = activeMediaStacks.get(nodeId) || []
    const existingIdx = stack.indexOf(el)
    if (existingIdx >= 0) stack.splice(existingIdx, 1)
    stack.push(el)
    activeMediaStacks.set(nodeId, stack)
    return
  }
  const stack = activeMediaStacks.get(nodeId)
  if (!stack || stack.length === 0) return
  if (prevEl) {
    const idx = stack.indexOf(prevEl)
    if (idx >= 0) stack.splice(idx, 1)
  } else {
    stack.length = 0
  }
  if (stack.length === 0) {
    activeMediaStacks.delete(nodeId)
    const idx = activeVideoOrder.indexOf(nodeId)
    if (idx >= 0) activeVideoOrder.splice(idx, 1)
  }
}

export function pauseNodeMedia(nodeId: string) {
  const stack = activeMediaStacks.get(nodeId)
  if (stack) {
    for (const el of stack) {
      if (!el.paused) el.pause()
    }
  }
  const idx = activeVideoOrder.indexOf(nodeId)
  if (idx >= 0) activeVideoOrder.splice(idx, 1)
}

function claimCanvasVideoSlot(nodeId: string) {
  const existing = activeVideoOrder.indexOf(nodeId)
  if (existing >= 0) activeVideoOrder.splice(existing, 1)
  activeVideoOrder.push(nodeId)
  while (activeVideoOrder.length > MAX_CONCURRENT_CANVAS_VIDEOS) {
    const oldestId = activeVideoOrder.shift()
    if (!oldestId || oldestId === nodeId) continue
    const stack = activeMediaStacks.get(oldestId)
    if (!stack) continue
    for (const el of stack) {
      if (el instanceof HTMLVideoElement && !el.paused) {
        el.pause()
      }
    }
  }
}

function releaseCanvasVideoSlot(nodeId: string) {
  const idx = activeVideoOrder.indexOf(nodeId)
  if (idx >= 0) activeVideoOrder.splice(idx, 1)
}

export function getNodeMediaEl(nodeId: string): HTMLMediaElement | null {
  const stack = activeMediaStacks.get(nodeId)
  if (!stack || stack.length === 0) return null
  for (let i = stack.length - 1; i >= 0; i--) {
    const el = stack[i]
    if (!el.paused && !el.ended) return el
  }
  return stack[stack.length - 1]
}

export function getAnyPlayingMediaNodeId(): string | null {
  for (const [id, stack] of activeMediaStacks.entries()) {
    for (let i = stack.length - 1; i >= 0; i--) {
      const el = stack[i]
      if (!el.paused && !el.ended) return id
    }
  }
  return null
}

/** 兼容既有视频句柄 API 别名 */
export function registerNodeVideoEl(
  nodeId: string,
  el: HTMLVideoElement | null,
  prevEl?: HTMLVideoElement | null,
) {
  registerNodeMediaEl(nodeId, el, prevEl)
}

export function getNodeVideoEl(nodeId: string): HTMLVideoElement | null {
  const el = getNodeMediaEl(nodeId)
  return el instanceof HTMLVideoElement ? el : null
}

export function getAnyPlayingVideoNodeId(): string | null {
  return getAnyPlayingMediaNodeId()
}

function fmtSec(sec: number): string {
  const v = Math.max(0, Number.isFinite(sec) ? sec : 0)
  const mins = Math.floor(v / 60)
  const rem = v - mins * 60
  return `${String(mins).padStart(2, '0')}:${rem.toFixed(1).padStart(4, '0')}`
}

interface Props {
  nodeId: string
  videoRef: React.RefObject<HTMLVideoElement | null>
  markInSec?: number | null
  markOutSec?: number | null
  compact?: boolean
  /** 画布卡片内嵌极简底部进度条模式（零时间码/零按钮冗余，悬停微显并支持拖拽定位） */
  minimal?: boolean
}

/**
 * 雕塑感视频内嵌时间轴：支持流畅拖拽 Scrubbing、纯图标入出点打标与动作录制入口
 */
export default function VideoInlineScrubber({
  nodeId,
  videoRef,
  markInSec,
  markOutSec,
  compact = false,
  minimal = false,
}: Props) {
  const setNodeVideoMark = useCanvasGraphStore((s) => s.setNodeVideoMark)
  const openWebcamCapture = useCanvasUiStore((s) => s.openWebcamCapture)
  const showToast = useCanvasUiStore((s) => s.showToast)
  const [curTime, setCurTime] = useState(0)
  const [duration, setDuration] = useState(9)
  const [playing, setPlaying] = useState(false)
  const trackRef = useRef<HTMLDivElement>(null)
  const scrubCleanupRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    return () => {
      scrubCleanupRef.current?.()
      scrubCleanupRef.current = null
    }
  }, [])

  useEffect(() => {
    const v = videoRef.current
    if (!v) return
    registerNodeVideoEl(nodeId, v)
    const onTime = () => setCurTime(v.currentTime || 0)
    const onMeta = () => {
      if (Number.isFinite(v.duration) && v.duration > 0) {
        setDuration(v.duration)
        const curNode = useCanvasGraphStore.getState().nodes.find((n) => n.id === nodeId)
        if (curNode && curNode.mediaDurationSec !== Number(v.duration.toFixed(2))) {
          useCanvasGraphStore.getState().updateNode(
            nodeId,
            { mediaDurationSec: Number(v.duration.toFixed(2)) },
            { skipUndo: true },
          )
        }
      }
    }
    const onPlay = () => {
      claimCanvasVideoSlot(nodeId)
      setPlaying(true)
    }
    const onPause = () => {
      releaseCanvasVideoSlot(nodeId)
      setPlaying(false)
    }
    v.addEventListener('timeupdate', onTime)
    v.addEventListener('loadedmetadata', onMeta)
    v.addEventListener('play', onPlay)
    v.addEventListener('pause', onPause)
    if (Number.isFinite(v.duration) && v.duration > 0) setDuration(v.duration)
    return () => {
      registerNodeVideoEl(nodeId, null, v)
      v.removeEventListener('timeupdate', onTime)
      v.removeEventListener('loadedmetadata', onMeta)
      v.removeEventListener('play', onPlay)
      v.removeEventListener('pause', onPause)
    }
  }, [nodeId, videoRef])

  const togglePlay = (e: React.MouseEvent) => {
    e.stopPropagation()
    const v = videoRef.current
    if (!v) return
    if (v.paused) {
      claimCanvasVideoSlot(nodeId)
      void v.play().catch(() => releaseCanvasVideoSlot(nodeId))
    } else {
      v.pause()
    }
  }

  const seekByClientX = (clientX: number) => {
    const v = videoRef.current
    const tr = trackRef.current
    if (!v || !tr || duration <= 0) return
    const rect = tr.getBoundingClientRect()
    const pct = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)))
    v.currentTime = pct * duration
    setCurTime(v.currentTime)
  }

  const handleTrackMouseDown = (e: React.MouseEvent) => {
    e.stopPropagation()
    e.preventDefault()
    scrubCleanupRef.current?.()
    seekByClientX(e.clientX)
    const onMove = (ev: MouseEvent) => seekByClientX(ev.clientX)
    const cleanup = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', cleanup)
      window.removeEventListener('blur', cleanup)
      if (scrubCleanupRef.current === cleanup) {
        scrubCleanupRef.current = null
      }
    }
    scrubCleanupRef.current = cleanup
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', cleanup)
    window.addEventListener('blur', cleanup)
  }

  const handleMarkClick = (e: React.MouseEvent) => {
    e.stopPropagation()
    const t = videoRef.current?.currentTime ?? curTime
    if (markInSec == null || markOutSec != null) {
      setNodeVideoMark(nodeId, 'in', t)
      showToast(`入点 ${t.toFixed(1)}s`)
    } else {
      setNodeVideoMark(nodeId, 'out', t)
      showToast(`区间 ${Math.min(markInSec, t).toFixed(1)}s – ${Math.max(markInSec, t).toFixed(1)}s`)
    }
  }

  const dur = Math.max(0.1, duration)
  const progPct = Math.min(100, (curTime / dur) * 100)
  const inPct = markInSec != null ? Math.min(100, (markInSec / dur) * 100) : null
  const outPct = markOutSec != null ? Math.min(100, (markOutSec / dur) * 100) : null

  if (minimal) {
    return (
      <div
        className={`fc-video-mini-bar ${playing ? 'is-playing' : ''} ${markInSec != null ? 'is-pinned' : ''}`}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="fc-video-mini-hit"
          ref={trackRef}
          onMouseDown={handleTrackMouseDown}
        >
          <div className="fc-video-mini-track">
            {inPct != null && outPct != null && (
              <div
                className="fc-video-mini-range"
                style={{
                  left: `${Math.min(inPct, outPct)}%`,
                  width: `${Math.max(1, Math.abs(outPct - inPct))}%`,
                }}
              />
            )}
            <div className="fc-video-mini-prog" style={{ width: `${progPct}%` }} />
            <div className="fc-video-mini-head" style={{ left: `${progPct}%` }} />
          </div>
        </div>
      </div>
    )
  }

  return (
    <div
      className={`fc-video-tl ${markInSec != null || playing ? 'is-pinned' : ''}`}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="fc-video-tl-head">
        <div className="fc-video-tl-left">
          <button
            type="button"
            className={`fc-vtl-btn ${playing ? 'is-on' : ''}`}
            onClick={togglePlay}
            title={playing ? '暂停' : '播放'}
            aria-label={playing ? '暂停' : '播放'}
          >
            {playing ? <SculptPauseIcon size={10} /> : <SculptPlayIcon size={10} />}
          </button>
          <span className="fc-video-tc tabular">
            {fmtSec(curTime)}
            <small>/ {fmtSec(dur)}</small>
          </span>
        </div>

        <div className="fc-video-tl-btns">
          <button
            type="button"
            className={`fc-vtl-btn ${markInSec != null ? 'is-on' : ''}`}
            onClick={handleMarkClick}
            title={markInSec == null ? '打入点' : markOutSec == null ? '打出点' : '重新打点'}
            aria-label="打点"
          >
            <SculptMarkIcon size={11} active={markInSec != null} />
          </button>

          {markInSec != null && (
            <button
              type="button"
              className="fc-vtl-btn"
              title="清除区间"
              aria-label="清除区间"
              onClick={() => setNodeVideoMark(nodeId, 'clear')}
            >
              <SculptCloseIcon size={10} />
            </button>
          )}

          {!compact && (
            <button
              type="button"
              className="fc-vtl-btn"
              title="录制动作参考"
              aria-label="录制动作参考"
              onClick={() => openWebcamCapture(nodeId)}
            >
              <SculptCameraIcon size={11} />
            </button>
          )}
        </div>
      </div>

      <div className="fc-video-track" ref={trackRef} onMouseDown={handleTrackMouseDown}>
        <div className="fc-video-prog" style={{ width: `${progPct}%` }} />
        {inPct != null && outPct != null && (
          <div
            className="fc-video-range"
            style={{
              left: `${Math.min(inPct, outPct)}%`,
              width: `${Math.max(1, Math.abs(outPct - inPct))}%`,
            }}
          />
        )}
        {inPct != null && (
          <div
            className="fc-video-marker"
            style={{ left: `${inPct}%` }}
            data-label={`${markInSec!.toFixed(1)}s`}
          />
        )}
        {outPct != null && (
          <div
            className="fc-video-marker"
            style={{ left: `${outPct}%` }}
            data-label={`${markOutSec!.toFixed(1)}s`}
          />
        )}
        <div className="fc-video-playhead" style={{ left: `${progPct}%` }} />
      </div>
    </div>
  )
}
