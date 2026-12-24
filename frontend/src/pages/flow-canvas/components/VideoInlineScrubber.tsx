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

/** 轻量全局视频句柄表：供语音 L0 <10ms 「标记」实时读取当前播放头秒数与控制播放/暂停 */
const activeVideoEls = new Map<string, HTMLVideoElement>()

export function registerNodeVideoEl(nodeId: string, el: HTMLVideoElement | null) {
  if (el) activeVideoEls.set(nodeId, el)
  else activeVideoEls.delete(nodeId)
}

export function getNodeVideoEl(nodeId: string): HTMLVideoElement | null {
  return activeVideoEls.get(nodeId) || null
}

export function getAnyPlayingVideoNodeId(): string | null {
  for (const [id, el] of activeVideoEls.entries()) {
    if (!el.paused && !el.ended) return id
  }
  return null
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
}: Props) {
  const { setNodeVideoMark } = useCanvasGraphStore()
  const { openWebcamCapture, showToast } = useCanvasUiStore()
  const [curTime, setCurTime] = useState(0)
  const [duration, setDuration] = useState(9)
  const [playing, setPlaying] = useState(false)
  const trackRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const v = videoRef.current
    if (!v) return
    registerNodeVideoEl(nodeId, v)
    const onTime = () => setCurTime(v.currentTime || 0)
    const onMeta = () => {
      if (Number.isFinite(v.duration) && v.duration > 0) setDuration(v.duration)
    }
    const onPlay = () => setPlaying(true)
    const onPause = () => setPlaying(false)
    v.addEventListener('timeupdate', onTime)
    v.addEventListener('loadedmetadata', onMeta)
    v.addEventListener('play', onPlay)
    v.addEventListener('pause', onPause)
    if (Number.isFinite(v.duration) && v.duration > 0) setDuration(v.duration)
    return () => {
      registerNodeVideoEl(nodeId, null)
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
    if (v.paused) void v.play().catch(() => {})
    else v.pause()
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
    seekByClientX(e.clientX)
    const onMove = (ev: MouseEvent) => seekByClientX(ev.clientX)
    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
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
