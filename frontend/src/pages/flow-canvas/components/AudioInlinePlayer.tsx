import { useEffect, useRef, useState } from 'react'
import { useCanvasGraphStore } from '../stores/canvasGraphStore'
import { useCanvasUiStore } from '../stores/canvasUiStore'
import {
  SculptAudioIcon,
  SculptCloseIcon,
  SculptMarkIcon,
  SculptPauseIcon,
  SculptPlayIcon,
} from './FlowSculptIcons'
import { registerNodeMediaEl } from './VideoInlineScrubber'

function fmtAudioTime(sec: number): string {
  const v = Math.max(0, Number.isFinite(sec) ? sec : 0)
  const mins = Math.floor(v / 60)
  const rem = v - mins * 60
  return `${String(mins).padStart(2, '0')}:${rem.toFixed(1).padStart(4, '0')}`
}

interface Props {
  nodeId: string
  src: string
  markInSec?: number | null
  markOutSec?: number | null
}

/**
 * 极简纯黑白画布音频内嵌播控条（复用在源音频节点与 audio.tts 工具节点）：
 * - 点击播放/暂停、拖拽进度条寻址、自动记录物理时长到节点元数据（供 Agent 对齐篇幅）
 * - 自动注册到全局媒体句柄表，原生支持语音播控与 <10ms「标记」入出点打标
 */
export default function AudioInlinePlayer({ nodeId, src, markInSec, markOutSec }: Props) {
  const setNodeVideoMark = useCanvasGraphStore((s) => s.setNodeVideoMark)
  const showToast = useCanvasUiStore((s) => s.showToast)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const trackRef = useRef<HTMLDivElement | null>(null)
  const scrubCleanupRef = useRef<(() => void) | null>(null)
  const [playing, setPlaying] = useState(false)
  const [curTime, setCurTime] = useState(0)
  const [duration, setDuration] = useState(0)

  useEffect(() => {
    return () => {
      scrubCleanupRef.current?.()
      scrubCleanupRef.current = null
    }
  }, [])

  useEffect(() => {
    const a = audioRef.current
    if (!a) return
    registerNodeMediaEl(nodeId, a)
    const onTime = () => setCurTime(a.currentTime || 0)
    const onMeta = () => {
      if (Number.isFinite(a.duration) && a.duration > 0) {
        const rounded = Number(a.duration.toFixed(2))
        setDuration(rounded)
        const curNode = useCanvasGraphStore.getState().nodes.find((n) => n.id === nodeId)
        if (curNode && curNode.mediaDurationSec !== rounded) {
          useCanvasGraphStore.getState().updateNode(nodeId, { mediaDurationSec: rounded }, { skipUndo: true })
        }
      }
    }
    const onPlay = () => setPlaying(true)
    const onPause = () => setPlaying(false)
    const onEnded = () => setPlaying(false)
    a.addEventListener('timeupdate', onTime)
    a.addEventListener('loadedmetadata', onMeta)
    a.addEventListener('play', onPlay)
    a.addEventListener('pause', onPause)
    a.addEventListener('ended', onEnded)
    if (Number.isFinite(a.duration) && a.duration > 0) onMeta()
    return () => {
      registerNodeMediaEl(nodeId, null, a)
      a.removeEventListener('timeupdate', onTime)
      a.removeEventListener('loadedmetadata', onMeta)
      a.removeEventListener('play', onPlay)
      a.removeEventListener('pause', onPause)
      a.removeEventListener('ended', onEnded)
    }
  }, [nodeId, src])

  const togglePlay = (e: React.MouseEvent) => {
    e.stopPropagation()
    const a = audioRef.current
    if (!a) return
    if (a.paused) void a.play().catch(() => {})
    else a.pause()
  }

  const seekByClientX = (clientX: number) => {
    const a = audioRef.current
    const tr = trackRef.current
    if (!a || !tr || duration <= 0) return
    const rect = tr.getBoundingClientRect()
    const pct = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)))
    a.currentTime = pct * duration
    setCurTime(a.currentTime)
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
    const t = audioRef.current?.currentTime ?? curTime
    if (markInSec == null || markOutSec != null) {
      setNodeVideoMark(nodeId, 'in', t)
      showToast(`音频入点 ${t.toFixed(1)}s`)
    } else {
      setNodeVideoMark(nodeId, 'out', t)
      showToast(`音频区间 ${Math.min(markInSec, t).toFixed(1)}s – ${Math.max(markInSec, t).toFixed(1)}s`)
    }
  }

  const dur = Math.max(0.1, duration)
  const progPct = duration > 0 ? Math.min(100, (curTime / dur) * 100) : 0
  const inPct = markInSec != null && duration > 0 ? Math.min(100, (markInSec / dur) * 100) : null
  const outPct = markOutSec != null && duration > 0 ? Math.min(100, (markOutSec / dur) * 100) : null

  return (
    <div
      className={`fc-audio-player ${playing ? 'is-playing' : ''}`}
      onMouseDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <audio ref={audioRef} src={src} preload="metadata" />

      <div className="fc-audio-player-top">
        <button
          type="button"
          className={`fc-audio-play-btn ${playing ? 'is-on' : ''}`}
          aria-label={playing ? '暂停音频' : '播放音频'}
          title={playing ? '暂停' : '播放'}
          onClick={togglePlay}
        >
          {playing ? <SculptPauseIcon size={12} /> : <SculptPlayIcon size={12} />}
        </button>

        <div className="fc-audio-meta">
          <span className="fc-audio-tc tabular">
            {fmtAudioTime(curTime)}
            <small> / {duration > 0 ? fmtAudioTime(duration) : '--:--'}</small>
          </span>
          <span className="fc-audio-ico" aria-hidden="true">
            <SculptAudioIcon size={14} />
          </span>
        </div>

        <div className="fc-audio-acts">
          <button
            type="button"
            className={`fc-audio-mini-btn ${markInSec != null ? 'is-on' : ''}`}
            title={markInSec == null ? '打入点' : markOutSec == null ? '打出点' : '重新打点'}
            aria-label="音频打点"
            onClick={handleMarkClick}
          >
            <SculptMarkIcon size={11} active={markInSec != null} />
          </button>
          {markInSec != null && (
            <button
              type="button"
              className="fc-audio-mini-btn"
              title="清除区间"
              aria-label="清除音频区间"
              onClick={(e) => {
                e.stopPropagation()
                setNodeVideoMark(nodeId, 'clear')
              }}
            >
              <SculptCloseIcon size={10} />
            </button>
          )}
        </div>
      </div>

      <div className="fc-audio-track" ref={trackRef} onMouseDown={handleTrackMouseDown}>
        <div className="fc-audio-prog" style={{ width: `${progPct}%` }} />
        {inPct != null && outPct != null && (
          <div
            className="fc-audio-range"
            style={{
              left: `${Math.min(inPct, outPct)}%`,
              width: `${Math.max(1, Math.abs(outPct - inPct))}%`,
            }}
          />
        )}
        {inPct != null && <div className="fc-audio-pin" style={{ left: `${inPct}%` }} />}
        {outPct != null && <div className="fc-audio-pin" style={{ left: `${outPct}%` }} />}
        <div className="fc-audio-head" style={{ left: `${progPct}%` }} />
      </div>
    </div>
  )
}
