import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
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
import { useWorkspaceStore } from './workspaceStore'
import { useWorkflowStore } from './workflowStore'
import type { TimelineClip, TimelineContent, TimelineTrack } from './types'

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

/**
 * 底部多轨剪辑台浮岛 + 整合导出弹窗 (NLE 暗黑演播台质感)
 */
export default function TimelineDrawer() {
  const {
    projectId,
    nodes,
    timelineOpen,
    timelineHeight,
    activeEditId,
    toggleTimeline,
    setTimelineHeight,
    setActiveEditId,
    createNode,
    updateNode,
    addNodesToTimeline,
    openConfirm,
  } = useWorkspaceStore()

  const editNodes = useMemo(() => nodes.filter((n) => n.nodeType === 'EDIT'), [nodes])
  const activeEdit = useMemo(
    () => editNodes.find((e) => e.id === activeEditId) ?? editNodes[0] ?? null,
    [editNodes, activeEditId],
  )

  const [pxPerSec, setPxPerSec] = useState(28)
  const [playhead, setPlayhead] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [mutedAll, setMutedAll] = useState(false)
  const [selectedClipRef, setSelectedClipRef] = useState<{ trackId: string; clipId: string } | null>(null)
  const [exportOpen, setExportOpen] = useState(false)
  const [exporting, setExporting] = useState<string | null>(null)
  const [exportErr, setExportErr] = useState<string | null>(null)
  const videoRef = useRef<HTMLVideoElement>(null)

  const timeline: TimelineContent = useMemo(() => {
    const raw = activeEdit?.content
    return {
      aspectRatio: raw?.aspectRatio === '9:16' ? '9:16' : '16:9',
      fps: Number(raw?.fps) || 24,
      tracks: Array.isArray(raw?.tracks) && raw.tracks.length
        ? (raw.tracks as TimelineTrack[])
        : [
            { id: 'track-v1', type: 'VIDEO', name: '主视频轨', muted: false, hidden: false, clips: [] },
            { id: 'track-a1', type: 'AUDIO', name: '配音轨', muted: false, hidden: false, clips: [] },
            { id: 'track-a2', type: 'AUDIO', name: '背景音乐', muted: false, hidden: false, clips: [] },
            { id: 'track-s1', type: 'SUBTITLE', name: '字幕轨', muted: false, hidden: false, clips: [] },
          ],
    }
  }, [activeEdit])

  const totalDuration = useMemo(() => {
    let max = 10
    for (const t of timeline.tracks) {
      for (const c of t.clips) max = Math.max(max, c.startSec + c.durationSec)
    }
    return max
  }, [timeline])

  const activeVideoClip = useMemo(() => {
    const vt = timeline.tracks.find((t) => t.type === 'VIDEO' && !t.hidden)
    return vt?.clips.find((c) => playhead >= c.startSec && playhead < c.startSec + c.durationSec) ?? null
  }, [timeline, playhead])

  const activeSubtitle = useMemo(() => {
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

  if (!timelineOpen) return null

  const saveTimeline = (next: TimelineContent) => {
    if (!activeEdit) return
    void updateNode(activeEdit.id, { content: next })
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

  const handleSplitAtPlayhead = () => {
    if (!selectedClipRef) return
    const nextTracks = timeline.tracks.map((t) => {
      if (t.id !== selectedClipRef.trackId) return t
      const idx = t.clips.findIndex((c) => c.id === selectedClipRef.clipId)
      if (idx < 0) return t
      const c = t.clips[idx]
      if (playhead <= c.startSec + 0.2 || playhead >= c.startSec + c.durationSec - 0.2) return t
      const leftDur = Number((playhead - c.startSec).toFixed(2))
      const rightDur = Number((c.durationSec - leftDur).toFixed(2))
      const leftClip: TimelineClip = { ...c, durationSec: leftDur, trimOut: c.trimIn + leftDur }
      const rightClip: TimelineClip = {
        ...c,
        id: `clip-${Date.now()}`,
        startSec: playhead,
        durationSec: rightDur,
        trimIn: c.trimIn + leftDur,
        trimOut: c.trimOut,
      }
      const nextClips = [...t.clips]
      nextClips.splice(idx, 1, leftClip, rightClip)
      return { ...t, clips: nextClips }
    })
    saveTimeline({ ...timeline, tracks: nextTracks })
  }

  const handleDeleteSelectedClip = () => {
    if (!selectedClipRef) return
    const targetRef = selectedClipRef
    openConfirm({
      title: '确认删除片段',
      message: '确定要从当前时间轴中删除选中的片段吗？',
      confirmLabel: '确认删除',
      danger: true,
      onConfirm: () => {
        const nextTracks = timeline.tracks.map((t) =>
          t.id === targetRef.trackId
            ? { ...t, clips: t.clips.filter((c) => c.id !== targetRef.clipId) }
            : t,
        )
        setSelectedClipRef(null)
        saveTimeline({ ...timeline, tracks: nextTracks })
      },
    })
  }

  const handleAddSubtitleAtPlayhead = () => {
    const text = window.prompt('输入字幕文案：', '这里是台词或旁白字幕')
    if (!text?.trim()) return
    const subTrack = timeline.tracks.find((t) => t.type === 'SUBTITLE')
    const newClip: TimelineClip = {
      id: `sub-${Date.now()}`,
      title: text.trim().slice(0, 16),
      text: text.trim(),
      kind: 'SUBTITLE',
      startSec: playhead,
      durationSec: 3,
      trimIn: 0,
      trimOut: 3,
    }
    const nextTracks = subTrack
      ? timeline.tracks.map((t) => (t.id === subTrack.id ? { ...t, clips: [...t.clips, newClip] } : t))
      : [...timeline.tracks, { id: `track-s-${Date.now()}`, type: 'SUBTITLE' as const, name: '字幕轨', clips: [newClip] }]
    saveTimeline({ ...timeline, tracks: nextTracks })
  }

  const handleAddAudioTrack = () => {
    const audioCount = timeline.tracks.filter((t) => t.type === 'AUDIO').length
    if (audioCount >= 6) return
    saveTimeline({
      ...timeline,
      tracks: [
        ...timeline.tracks,
        { id: `track-a-${Date.now()}`, type: 'AUDIO', name: `音轨 ${audioCount + 1}`, muted: false, hidden: false, clips: [] },
      ],
    })
  }

  const handleDownloadEndpoint = async (kind: 'mp4' | 'jianying') => {
    if (!projectId || !activeEdit) return
    setExporting(kind)
    setExportErr(null)
    try {
      const token = localStorage.getItem('token')
      const endpoint =
        kind === 'mp4'
          ? `/api/workshop/projects/${projectId}/workspace/edits/${activeEdit.id}/export-video`
          : `/api/workshop/projects/${projectId}/workspace/edits/${activeEdit.id}/export-jianying`
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({ message: '导出失败' }))
        throw new Error(err.message || '导出失败')
      }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = kind === 'mp4' ? `${activeEdit.title}.mp4` : `Jianying_${activeEdit.title}.zip`
      a.click()
      URL.revokeObjectURL(url)
    } catch (e: any) {
      setExportErr(e?.message || '导出失败')
    } finally {
      setExporting(null)
    }
  }

  const handleDownloadSrt = () => {
    const subClips = timeline.tracks
      .filter((t) => t.type === 'SUBTITLE')
      .flatMap((t) => t.clips)
      .sort((a, b) => a.startSec - b.startSec)
    const srt = subClips
      .map((c, idx) => `${idx + 1}\n${fmtSrt(c.startSec)} --> ${fmtSrt(c.startSec + c.durationSec)}\n${c.text || c.title}\n`)
      .join('\n')
    const blob = new Blob([srt || '1\n00:00:00,000 --> 00:00:03,000\n暂无字幕\n'], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${activeEdit?.title || 'subtitles'}.srt`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <>
      <div className="fws-resizer-h" onMouseDown={handleResize} title="拖拽调整剪辑台高度" />
      <section
        className="fws-island fws-timeline fws-timeline-drawer"
        style={{ height: timelineHeight }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          const rawId = e.dataTransfer.getData('application/x-ws-node-id')
          if (rawId) {
            e.preventDefault()
            void addNodesToTimeline([Number(rawId)], activeEdit?.id)
          }
        }}
      >
        {/* 顶栏：多剪辑 Tab + 工具 + 整合导出 CTA */}
        <div className="fws-timeline-bar">
          <div className="fws-timeline-tabs">
            {editNodes.map((ed) => (
              <button
                key={ed.id}
                className={`fws-timeline-tab ${ed.id === activeEdit?.id ? 'is-active' : ''}`}
                onClick={() => setActiveEditId(ed.id)}
              >
                <Film size={12} style={{ color: ed.id === activeEdit?.id ? 'var(--ws-accent)' : 'var(--ws-text-3)' }} />
                {ed.title}
              </button>
            ))}
            <button
              className="fws-btn is-sm is-square"
              title="新建空白剪辑工程"
              onClick={() => void createNode({ nodeType: 'EDIT', scopeCategory: 'EDIT', title: `剪辑 ${editNodes.length + 1}` })}
            >
              <Plus size={13.5} />
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <button className="fws-btn is-sm" disabled={!selectedClipRef} onClick={handleSplitAtPlayhead} title="在播放头位置分割选中片段">
              <Scissors size={13} /> 分割
            </button>
            <button className="fws-btn is-sm" onClick={handleAddSubtitleAtPlayhead} title="在当前播放头插入字幕">
              <Subtitles size={13} /> 字幕
            </button>
            <button className="fws-btn is-sm" onClick={handleAddAudioTrack} title="新增独立音轨（最多 6 轨）">
              <Music size={13} /> + 音轨
            </button>
            {selectedClipRef && (
              <button className="fws-btn is-sm is-square is-danger" onClick={handleDeleteSelectedClip} title="删除选中片段">
                <Trash2 size={13} />
              </button>
            )}
            <span style={{ width: 1, height: 15, background: 'var(--ws-border-subtle)', margin: '0 4px' }} />
            <button className="fws-btn is-sm is-square" onClick={() => setPxPerSec((v) => Math.max(12, v - 6))} title="缩小时间轴">
              <ZoomOut size={13} />
            </button>
            <button className="fws-btn is-sm is-square" onClick={() => setPxPerSec((v) => Math.min(80, v + 6))} title="放大时间轴">
              <ZoomIn size={13} />
            </button>
            <span style={{ width: 1, height: 15, background: 'var(--ws-border-subtle)', margin: '0 4px' }} />

            <button
              className="fws-btn is-sm"
              disabled={!activeEdit}
              onClick={() => {
                if (!activeEdit) return
                toggleTimeline(false)
                useWorkflowStore.getState().openMaterialOnCanvas(activeEdit)
              }}
              title="将剪辑工程作为视频流源头送入画布串联全片后期工具"
            >
              送入画布做后期 ↗
            </button>

            <button
              className="fws-btn is-sm is-cta"
              disabled={!activeEdit}
              onClick={() => {
                setExportErr(null)
                setExportOpen(true)
              }}
            >
              <Download size={13} strokeWidth={2.1} /> 导出
            </button>

            <button className="fws-btn is-sm is-square" onClick={() => toggleTimeline(false)} title="收起剪辑台">
              <X size={14} />
            </button>
          </div>
        </div>

        {/* 监看播放器 + 多轨区域 */}
        <div className="fws-timeline-content">
          <div className="fws-timeline-player">
            <div className="fws-timeline-screen">
              {activeVideoClip?.url ? (
                activeVideoClip.kind === 'VIDEO' ? (
                  <video ref={videoRef} key={activeVideoClip.url} src={activeVideoClip.url} muted={mutedAll} />
                ) : (
                  <img src={activeVideoClip.url} alt={activeVideoClip.title} />
                )
              ) : (
                <span style={{ color: 'var(--ws-text-3)', fontSize: 11.5, textAlign: 'center', padding: 12 }}>
                  拖入分镜或素材到此开始剪辑
                </span>
              )}
              <span className="fws-tc-badge">{fmtTime(playhead)}</span>
              {activeSubtitle && (
                <div
                  style={{
                    position: 'absolute',
                    bottom: 8,
                    left: 8,
                    right: 8,
                    textAlign: 'center',
                    padding: '2px 7px',
                    borderRadius: 5,
                    background: 'rgba(10,11,13,0.75)',
                    color: '#eef1f5',
                    fontSize: 11.5,
                  }}
                >
                  {activeSubtitle.text || activeSubtitle.title}
                </div>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
              <button className="fws-btn is-sm is-square is-outline" onClick={() => setPlaying((p) => !p)}>
                {playing ? <Pause size={13} /> : <Play size={13} />}
              </button>
              <span className="fws-mono" style={{ fontSize: 11, color: 'var(--ws-text-2)' }}>
                {fmtTime(playhead)} / {fmtTime(totalDuration)}
              </span>
              <button
                className="fws-pill fws-mono"
                onClick={() => saveTimeline({ ...timeline, aspectRatio: timeline.aspectRatio === '16:9' ? '9:16' : '16:9' })}
              >
                {timeline.aspectRatio}
              </button>
              <button className="fws-btn is-sm is-square" onClick={() => setMutedAll((m) => !m)}>
                {mutedAll ? <VolumeX size={13} /> : <Volume2 size={13} />}
              </button>
            </div>
          </div>

          <div className="fws-timeline-lanes">
            <div style={{ height: 24, display: 'flex', borderBottom: '1px solid var(--ws-border-subtle)', background: 'var(--ws-surface-1)', position: 'sticky', top: 0, zIndex: 6 }}>
              <div className="fws-mono" style={{ width: 124, minWidth: 124, borderRight: '1px solid var(--ws-border-subtle)', padding: '4px 9px', fontSize: 10.5, color: 'var(--ws-text-3)' }}>
                TRACKS · {timeline.tracks.length}
              </div>
              <div
                style={{ flex: 1, minWidth: Math.max(600, totalDuration * pxPerSec + 120), position: 'relative', cursor: 'pointer' }}
                onClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect()
                  setPlayhead(Number(Math.max(0, (e.clientX - rect.left) / pxPerSec).toFixed(2)))
                }}
              >
                {Array.from({ length: Math.ceil(totalDuration) + 3 }).map((_, sec) =>
                  sec % 2 === 0 ? (
                    <span key={sec} className="fws-mono" style={{ position: 'absolute', left: sec * pxPerSec + 4, top: 4, fontSize: 10, color: 'var(--ws-text-3)' }}>
                      {fmtTime(sec)}
                    </span>
                  ) : null,
                )}
                <div style={{ position: 'absolute', left: playhead * pxPerSec, top: 2, bottom: -400, width: 1.5, background: 'var(--ws-danger)', pointerEvents: 'none', zIndex: 10 }}>
                  <span style={{ position: 'absolute', left: -3.5, top: 0, width: 8, height: 8, borderRadius: 2, transform: 'rotate(45deg)', background: 'var(--ws-danger)' }} />
                </div>
              </div>
            </div>

            {timeline.tracks.map((track) => (
              <div key={track.id} className="fws-track-row">
                <div className="fws-track-label">
                  <span style={{ fontSize: 11.5, fontWeight: 500, color: 'var(--ws-text-2)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {track.name}
                  </span>
                  <div style={{ display: 'flex', gap: 1 }}>
                    <button
                      className="fws-btn is-sm is-square"
                      style={{ width: 22, height: 22 }}
                      onClick={() => saveTimeline({ ...timeline, tracks: timeline.tracks.map((t) => (t.id === track.id ? { ...t, hidden: !t.hidden } : t)) })}
                    >
                      {track.hidden ? <EyeOff size={11.5} /> : <Eye size={11.5} />}
                    </button>
                    <button
                      className="fws-btn is-sm is-square"
                      style={{ width: 22, height: 22 }}
                      onClick={() => saveTimeline({ ...timeline, tracks: timeline.tracks.map((t) => (t.id === track.id ? { ...t, muted: !t.muted } : t)) })}
                    >
                      {track.muted ? <VolumeX size={11.5} /> : <Volume2 size={11.5} />}
                    </button>
                  </div>
                </div>

                <div className="fws-track-lane" style={{ minWidth: Math.max(600, totalDuration * pxPerSec + 120), opacity: track.hidden ? 0.32 : 1 }}>
                  {track.clips.map((clip) => {
                    const isSel = selectedClipRef?.trackId === track.id && selectedClipRef?.clipId === clip.id
                    const cls = track.type === 'AUDIO' ? 'is-audio' : track.type === 'SUBTITLE' ? 'is-subtitle' : 'is-video'
                    return (
                      <div
                        key={clip.id}
                        className={`fws-clip ${cls} ${isSel ? 'is-selected' : ''}`}
                        style={{ left: clip.startSec * pxPerSec, width: Math.max(30, clip.durationSec * pxPerSec - 2) }}
                        onClick={() => {
                          setSelectedClipRef({ trackId: track.id, clipId: clip.id })
                          setPlayhead(clip.startSec)
                        }}
                        onDoubleClick={() => {
                          if (track.type === 'SUBTITLE') {
                            const nextText = window.prompt('编辑字幕文案：', clip.text || clip.title)
                            if (nextText != null) {
                              saveTimeline({
                                ...timeline,
                                tracks: timeline.tracks.map((t) =>
                                  t.id === track.id
                                    ? { ...t, clips: t.clips.map((c) => (c.id === clip.id ? { ...c, text: nextText, title: nextText.slice(0, 16) } : c)) }
                                    : t,
                                ),
                              })
                            }
                          }
                        }}
                        title={`${clip.title} (${clip.durationSec}s)`}
                      >
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{clip.text || clip.title}</span>
                        <span className="fws-mono" style={{ fontSize: 10, opacity: 0.72 }}>{clip.durationSec}s</span>
                      </div>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <AnimatePresence>
        {exportOpen && activeEdit && (
          <motion.div
            className="fws-modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            onClick={() => setExportOpen(false)}
          >
            <motion.div
              className="fws-modal"
              initial={{ opacity: 0, scale: 0.96, y: 6 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 4 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ fontWeight: 600, fontSize: 15 }}>导出剪辑 · {activeEdit.title}</div>
                <button className="fws-btn is-sm is-square" onClick={() => setExportOpen(false)}>
                  <X size={15} />
                </button>
              </div>

              <div className="fws-mono" style={{ fontSize: 12, color: 'var(--ws-text-2)' }}>
                画幅 {timeline.aspectRatio} · 时长 {fmtTime(totalDuration)} · {timeline.tracks.reduce((sum, t) => sum + t.clips.length, 0)} 个片段
              </div>

              {exportErr && (
                <div style={{ padding: '8px 10px', borderRadius: 8, background: 'var(--ws-danger-soft)', color: 'var(--ws-danger)', fontSize: 12 }}>
                  {exportErr}
                </div>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <button
                  className="fws-btn is-cta"
                  style={{ height: 38, justifyContent: 'space-between', padding: '0 14px' }}
                  disabled={Boolean(exporting)}
                  onClick={() => void handleDownloadEndpoint('mp4')}
                >
                  <span>导出成片视频 (.mp4 · FFmpeg 拼接与音轨混音)</span>
                  {exporting === 'mp4' ? <Loader2 size={15} /> : <Download size={15} />}
                </button>

                <button
                  className="fws-btn is-outline"
                  style={{ height: 38, justifyContent: 'space-between', padding: '0 14px' }}
                  disabled={Boolean(exporting)}
                  onClick={() => void handleDownloadEndpoint('jianying')}
                >
                  <span>导出剪映专业版草稿包 (.zip · draft_info.json + 媒体 + SRT)</span>
                  {exporting === 'jianying' ? <Loader2 size={15} /> : <Download size={15} />}
                </button>

                <button
                  className="fws-btn is-outline"
                  style={{ height: 36, justifyContent: 'space-between', padding: '0 14px' }}
                  onClick={handleDownloadSrt}
                >
                  <span>仅导出字幕文件 (.srt)</span>
                  <Download size={15} />
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
