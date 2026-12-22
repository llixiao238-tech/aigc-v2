import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Download,
  Eye,
  EyeOff,
  Film,
  Loader2,
  Music,
  Pause,
  Play,
  Plus,
  Scissors,
  Subtitles,
  Trash2,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { resolveMediaUrl } from '../../../lib/mediaUrl'
import { useCanvasGraphStore } from '../stores/canvasGraphStore'
import { useCanvasUiStore } from '../stores/canvasUiStore'
import { useCanvasVaultStore } from '../stores/canvasVaultStore'
import type { TimelineClip, TimelineContent, TimelineTrack } from '../types'

function fmtTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  const m = Math.floor(s / 60)
  const r = s % 60
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`
}

function fmtSrt(sec: number): string {
  const ms = Math.max(0, Math.round(sec * 1000))
  const h = Math.floor(ms / 3600000)
  const m = Math.floor((ms % 3600000) / 60000)
  const s = Math.floor((ms % 60000) / 1000)
  const rem = ms % 1000
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(rem).padStart(3, '0')}`
}

const DEFAULT_TRACKS: TimelineTrack[] = [
  { id: 'track-v1', type: 'VIDEO', name: '主视频轨', muted: false, hidden: false, clips: [] },
  { id: 'track-a1', type: 'AUDIO', name: '配音轨', muted: false, hidden: false, clips: [] },
  { id: 'track-a2', type: 'AUDIO', name: '背景音乐', muted: false, hidden: false, clips: [] },
  { id: 'track-s1', type: 'SUBTITLE', name: '字幕轨', muted: false, hidden: false, clips: [] },
]

export default function FlowTimelineDrawer() {
  const { projectId, editNodes, createEditNode, updateVaultNode } = useCanvasVaultStore()
  const { nodes: canvasNodes } = useCanvasGraphStore()
  const {
    timelineOpen,
    timelineHeight,
    activeEditId,
    setTimelineOpen,
    setTimelineHeight,
    setActiveEditId,
    showToast,
  } = useCanvasUiStore()

  const activeEdit = useMemo(
    () => editNodes.find((e) => e.id === activeEditId) ?? editNodes[0] ?? null,
    [editNodes, activeEditId],
  )

  const [pxPerSec, setPxPerSec] = useState(28)
  const [playhead, setPlayhead] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [selectedClip, setSelectedClip] = useState<{ trackId: string; clipId: string } | null>(null)
  const [subDraft, setSubDraft] = useState('')
  const [subEditorOpen, setSubEditorOpen] = useState(false)
  const [exporting, setExporting] = useState<string | null>(null)
  const videoRef = useRef<HTMLVideoElement | null>(null)

  // 若打开时间轴时尚无 EDIT 工程，自动建一条主时间线
  useEffect(() => {
    if (timelineOpen && !activeEdit && projectId) {
      void createEditNode('主时间线工程').then((created) => {
        if (created) setActiveEditId(created.id)
      })
    }
  }, [timelineOpen, activeEdit, projectId, createEditNode, setActiveEditId])

  const timeline: TimelineContent = useMemo(() => {
    const raw = activeEdit?.content
    return {
      aspectRatio: raw?.aspectRatio === '9:16' ? '9:16' : '16:9',
      fps: Number(raw?.fps) || 24,
      tracks: Array.isArray(raw?.tracks) && raw.tracks.length ? (raw.tracks as TimelineTrack[]) : DEFAULT_TRACKS,
    }
  }, [activeEdit])

  const totalDuration = useMemo(() => {
    let max = 12
    for (const t of timeline.tracks) {
      for (const c of t.clips) max = Math.max(max, c.startSec + c.durationSec)
    }
    return max
  }, [timeline])

  const activeVideoClip = useMemo(() => {
    const vt = timeline.tracks.find((t) => t.type === 'VIDEO' && !t.hidden)
    return vt?.clips.find((c) => playhead >= c.startSec && playhead < c.startSec + c.durationSec) ?? null
  }, [timeline, playhead])

  const activeSubClip = useMemo(() => {
    const st = timeline.tracks.find((t) => t.type === 'SUBTITLE' && !t.hidden)
    return st?.clips.find((c) => playhead >= c.startSec && playhead < c.startSec + c.durationSec) ?? null
  }, [timeline, playhead])

  useEffect(() => {
    if (!playing) return
    const timer = window.setInterval(() => {
      setPlayhead((cur) => {
        if (cur + 0.1 >= totalDuration) {
          setPlaying(false)
          return 0
        }
        return Number((cur + 0.1).toFixed(2))
      })
    }, 100)
    return () => window.clearInterval(timer)
  }, [playing, totalDuration])

  useEffect(() => {
    const v = videoRef.current
    if (!v || !activeVideoClip) return
    const localOffset = Math.max(0, playhead - activeVideoClip.startSec + (activeVideoClip.trimIn || 0))
    if (Math.abs(v.currentTime - localOffset) > 0.35) {
      v.currentTime = localOffset
    }
    if (playing && v.paused) void v.play().catch(() => {})
    if (!playing && !v.paused) v.pause()
  }, [activeVideoClip, playhead, playing])

  if (!timelineOpen) return null

  const saveTimeline = (next: TimelineContent) => {
    if (!activeEdit) return
    void updateVaultNode(activeEdit.id, { content: next as unknown as Record<string, unknown> })
  }

  const handleResize = (e: React.MouseEvent) => {
    e.preventDefault()
    const startY = e.clientY
    const startH = timelineHeight
    const onMove = (ev: MouseEvent) => setTimelineHeight(startH + (startY - ev.clientY))
    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  const importCanvasVideos = () => {
    const vids = canvasNodes.filter((n) => n.kind === 'VIDEO' && n.outputUrl && !n.draft)
    if (!vids.length) {
      showToast('当前画布暂无已生成的视频节点')
      return
    }
    const vTrack = timeline.tracks.find((t) => t.type === 'VIDEO')
    if (!vTrack) return
    let cursor = vTrack.clips.reduce((acc, c) => Math.max(acc, c.startSec + c.durationSec), 0)
    const added: TimelineClip[] = vids.map((n, i) => {
      const dur = n.params?.durationSec || 5
      const clip: TimelineClip = {
        id: `clip_${Date.now()}_${i}`,
        title: n.title,
        fileRef: n.outputFileRef,
        url: n.outputUrl,
        kind: 'VIDEO',
        startSec: Number(cursor.toFixed(2)),
        durationSec: dur,
        trimIn: 0,
        trimOut: dur,
      }
      cursor += dur
      return clip
    })
    const nextTracks = timeline.tracks.map((t) =>
      t.id === vTrack.id ? { ...t, clips: [...t.clips, ...added] } : t,
    )
    saveTimeline({ ...timeline, tracks: nextTracks })
    showToast(`已将画布 ${added.length} 段视频推入主视频轨`)
  }

  const handleSplit = () => {
    if (!selectedClip) return
    const nextTracks = timeline.tracks.map((t) => {
      if (t.id !== selectedClip.trackId) return t
      const idx = t.clips.findIndex((c) => c.id === selectedClip.clipId)
      if (idx < 0) return t
      const c = t.clips[idx]
      if (playhead <= c.startSec + 0.2 || playhead >= c.startSec + c.durationSec - 0.2) return t
      const leftDur = Number((playhead - c.startSec).toFixed(2))
      const rightDur = Number((c.durationSec - leftDur).toFixed(2))
      const left: TimelineClip = { ...c, durationSec: leftDur, trimOut: c.trimIn + leftDur }
      const right: TimelineClip = {
        ...c,
        id: `clip_${Date.now()}`,
        startSec: playhead,
        durationSec: rightDur,
        trimIn: c.trimIn + leftDur,
        trimOut: c.trimOut,
      }
      const nextClips = [...t.clips]
      nextClips.splice(idx, 1, left, right)
      return { ...t, clips: nextClips }
    })
    saveTimeline({ ...timeline, tracks: nextTracks })
  }

  const handleDeleteClip = () => {
    if (!selectedClip) return
    const nextTracks = timeline.tracks.map((t) =>
      t.id === selectedClip.trackId
        ? { ...t, clips: t.clips.filter((c) => c.id !== selectedClip.clipId) }
        : t,
    )
    setSelectedClip(null)
    saveTimeline({ ...timeline, tracks: nextTracks })
  }

  const handleAddSubtitle = () => {
    const txt = subDraft.trim()
    setSubEditorOpen(false)
    setSubDraft('')
    if (!txt) return
    const subTrack = timeline.tracks.find((t) => t.type === 'SUBTITLE')
    if (!subTrack) return
    const clip: TimelineClip = {
      id: `sub_${Date.now()}`,
      title: txt.slice(0, 14),
      kind: 'SUBTITLE',
      startSec: Number(playhead.toFixed(2)),
      durationSec: 3,
      trimIn: 0,
      trimOut: 3,
      text: txt,
    }
    const nextTracks = timeline.tracks.map((t) =>
      t.id === subTrack.id ? { ...t, clips: [...t.clips, clip] } : t,
    )
    saveTimeline({ ...timeline, tracks: nextTracks })
  }

  const handleExport = async (kind: 'mp4' | 'jianying' | 'srt') => {
    if (!projectId || !activeEdit) return
    if (kind === 'srt') {
      const subs = timeline.tracks
        .filter((t) => t.type === 'SUBTITLE')
        .flatMap((t) => t.clips)
        .sort((a, b) => a.startSec - b.startSec)
      const srt = subs
        .map(
          (c, i) =>
            `${i + 1}\n${fmtSrt(c.startSec)} --> ${fmtSrt(c.startSec + c.durationSec)}\n${c.text || c.title}\n`,
        )
        .join('\n')
      const blob = new Blob([srt || ''], { type: 'text/plain;charset=utf-8' })
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = `${activeEdit.title}.srt`
      a.click()
      return
    }
    setExporting(kind)
    try {
      const token = localStorage.getItem('token') || ''
      const endpoint =
        kind === 'mp4'
          ? `/api/workshop/projects/${projectId}/workspace/edits/${activeEdit.id}/export-video`
          : `/api/workshop/projects/${projectId}/workspace/edits/${activeEdit.id}/export-jianying`
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      })
      if (!resp.ok) throw new Error(`导出失败 (${resp.status})`)
      const blob = await resp.blob()
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = kind === 'mp4' ? `${activeEdit.title}.mp4` : `${activeEdit.title}_jianying.zip`
      a.click()
      showToast(kind === 'mp4' ? '成片 MP4 导出完成' : '剪映草稿包导出完成')
    } catch (e: any) {
      showToast(e?.message || '导出失败')
    } finally {
      setExporting(null)
    }
  }

  return (
    <section
      className="fc-timeline-drawer"
      style={{ height: timelineHeight }}
      aria-label="暗房多轨时间轴剪辑台"
    >
      <div className="fc-timeline-resize" onMouseDown={handleResize} title="拖动调整剪辑台高度" />

      {/* 顶栏控制条 */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '6px 18px',
          borderBottom: '1px solid var(--fc-bd-hair)',
          gap: 12,
        }}
      >
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <Film size={14} />
          <strong style={{ fontSize: 13 }}>{activeEdit?.title || '多轨时间轴'}</strong>
          <button type="button" className="fc-mini-pill" onClick={importCanvasVideos}>
            <Plus size={11} />
            <span>汇入画布视频</span>
          </button>
          <button
            type="button"
            className="fc-mini-pill"
            onClick={() => setSubEditorOpen((v) => !v)}
          >
            <Subtitles size={11} />
            <span>加字幕</span>
          </button>
          <button
            type="button"
            className="fc-mini-pill"
            disabled={!selectedClip}
            onClick={handleSplit}
            title="在播放头切分选中片段"
          >
            <Scissors size={11} />
            <span>切分</span>
          </button>
          <button
            type="button"
            className="fc-mini-pill"
            disabled={!selectedClip}
            onClick={handleDeleteClip}
          >
            <Trash2 size={11} />
          </button>
        </div>

        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
          <button
            type="button"
            className="fc-mini-pill is-on"
            onClick={() => setPlaying((v) => !v)}
          >
            {playing ? <Pause size={11} /> : <Play size={11} />}
            <span className="tabular" style={{ fontFamily: 'var(--fc-font-mono)' }}>
              {fmtTime(playhead)} / {fmtTime(totalDuration)}
            </span>
          </button>

          <button
            type="button"
            className="fc-mini-pill"
            onClick={() => setPxPerSec((p) => Math.max(14, p - 6))}
            title="缩小时间刻度"
          >
            <ZoomOut size={11} />
          </button>
          <button
            type="button"
            className="fc-mini-pill"
            onClick={() => setPxPerSec((p) => Math.min(72, p + 6))}
            title="放大时间刻度"
          >
            <ZoomIn size={11} />
          </button>

          <button
            type="button"
            className="fc-mini-pill is-on"
            disabled={exporting !== null}
            onClick={() => void handleExport('mp4')}
          >
            {exporting === 'mp4' ? <Loader2 size={11} className="spin" /> : <Download size={11} />}
            <span>导出 MP4</span>
          </button>
          <button
            type="button"
            className="fc-mini-pill"
            disabled={exporting !== null}
            onClick={() => void handleExport('jianying')}
          >
            <span>剪映草稿</span>
          </button>
          <button
            type="button"
            className="fc-mini-pill"
            onClick={() => void handleExport('srt')}
          >
            <span>SRT</span>
          </button>

          <button
            type="button"
            className="fc-back-btn"
            style={{ width: 26, height: 26 }}
            onClick={() => setTimelineOpen(false)}
            aria-label="收起剪辑台"
          >
            <X size={13} />
          </button>
        </div>
      </div>

      {subEditorOpen && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '6px 18px',
            borderBottom: '1px solid var(--fc-bd-hair)',
            background: 'rgba(255,255,255,0.03)',
          }}
        >
          <input
            className="fc-drawer-search"
            placeholder={`在 ${fmtTime(playhead)} 插入字幕文本，回车确认`}
            value={subDraft}
            autoFocus
            onChange={(e) => setSubDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleAddSubtitle()
              if (e.key === 'Escape') setSubEditorOpen(false)
            }}
          />
          <button type="button" className="fc-mini-pill is-on" onClick={handleAddSubtitle}>
            添加
          </button>
        </div>
      )}

      {/* 主体：左监视器 + 右多轨区 */}
      <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
        <div
          style={{
            width: 240,
            borderRight: '1px solid var(--fc-bd-hair)',
            padding: 12,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            gap: 6,
            background: '#08080a',
          }}
        >
          <div
            style={{
              position: 'relative',
              width: '100%',
              aspectRatio: '16 / 9',
              borderRadius: 10,
              overflow: 'hidden',
              background: '#000000',
              border: '1px solid var(--fc-bd-hair)',
              display: 'grid',
              placeItems: 'center',
            }}
          >
            {activeVideoClip?.url ? (
              <video
                ref={videoRef}
                src={resolveMediaUrl(activeVideoClip.url)}
                muted
                playsInline
                style={{ width: '100%', height: '100%', objectFit: 'contain' }}
              />
            ) : (
              <span style={{ fontSize: 11, color: 'var(--fc-ink-3)' }}>空画面</span>
            )}
            {activeSubClip && (
              <div
                style={{
                  position: 'absolute',
                  bottom: 6,
                  left: 8,
                  right: 8,
                  textAlign: 'center',
                  fontSize: 11,
                  padding: '2px 6px',
                  borderRadius: 4,
                  background: 'rgba(0,0,0,0.72)',
                  color: '#ffffff',
                }}
              >
                {activeSubClip.text || activeSubClip.title}
              </div>
            )}
          </div>
        </div>

        {/* 多轨滚动区 */}
        <div style={{ flex: 1, overflow: 'auto', padding: '10px 14px' }}>
          <div style={{ minWidth: Math.max(640, Math.round(totalDuration * pxPerSec) + 140) }}>
            {/* 标尺 */}
            <div
              style={{
                position: 'relative',
                height: 22,
                marginLeft: 106,
                borderBottom: '1px solid var(--fc-bd-hair)',
                cursor: 'pointer',
              }}
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect()
                const sec = Math.max(0, (e.clientX - rect.left) / pxPerSec)
                setPlayhead(Number(sec.toFixed(2)))
              }}
            >
              {Array.from({ length: Math.ceil(totalDuration) + 1 }, (_, sec) => (
                <span
                  key={sec}
                  className="tabular"
                  style={{
                    position: 'absolute',
                    left: sec * pxPerSec,
                    top: 2,
                    fontSize: 10,
                    fontFamily: 'var(--fc-font-mono)',
                    color: 'var(--fc-ink-3)',
                  }}
                >
                  {sec % 2 === 0 ? `${sec}s` : '·'}
                </span>
              ))}
              <div
                style={{
                  position: 'absolute',
                  left: playhead * pxPerSec,
                  top: 0,
                  bottom: -160,
                  width: 1.5,
                  background: '#ffffff',
                  pointerEvents: 'none',
                  zIndex: 10,
                }}
              />
            </div>

            {timeline.tracks.map((tr) => (
              <div
                key={tr.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  height: 36,
                  borderBottom: '1px solid var(--fc-bd-hair)',
                }}
              >
                <div
                  style={{
                    width: 106,
                    flexShrink: 0,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: 12,
                    color: 'var(--fc-ink-2)',
                    paddingRight: 8,
                  }}
                >
                  {tr.type === 'VIDEO' ? (
                    <Film size={12} />
                  ) : tr.type === 'AUDIO' ? (
                    <Music size={12} />
                  ) : (
                    <Subtitles size={12} />
                  )}
                  <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {tr.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const next = timeline.tracks.map((x) =>
                        x.id === tr.id
                          ? tr.type === 'AUDIO'
                            ? { ...x, muted: !x.muted }
                            : { ...x, hidden: !x.hidden }
                          : x,
                      )
                      saveTimeline({ ...timeline, tracks: next })
                    }}
                  >
                    {tr.type === 'AUDIO' ? (
                      tr.muted ? <VolumeX size={11} /> : <Volume2 size={11} />
                    ) : tr.hidden ? (
                      <EyeOff size={11} />
                    ) : (
                      <Eye size={11} />
                    )}
                  </button>
                </div>

                <div style={{ position: 'relative', flex: 1, height: '100%' }}>
                  {tr.clips.map((c) => {
                    const isSel = selectedClip?.trackId === tr.id && selectedClip.clipId === c.id
                    return (
                      <div
                        key={c.id}
                        onClick={() => setSelectedClip({ trackId: tr.id, clipId: c.id })}
                        style={{
                          position: 'absolute',
                          left: c.startSec * pxPerSec,
                          width: Math.max(24, c.durationSec * pxPerSec - 2),
                          top: 4,
                          bottom: 4,
                          borderRadius: 6,
                          padding: '0 8px',
                          display: 'flex',
                          alignItems: 'center',
                          fontSize: 11,
                          fontWeight: 500,
                          overflow: 'hidden',
                          whiteSpace: 'nowrap',
                          textOverflow: 'ellipsis',
                          background: isSel ? '#ffffff' : 'rgba(255,255,255,0.12)',
                          color: isSel ? '#060606' : '#ffffff',
                          border: isSel ? '1px solid #ffffff' : '1px solid rgba(255,255,255,0.2)',
                          cursor: 'pointer',
                        }}
                      >
                        {c.text || c.title}
                      </div>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
