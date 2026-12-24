import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Eye, EyeOff, Loader2, Volume2, VolumeX } from 'lucide-react'
import { resolveMediaUrl } from '../../../lib/mediaUrl'
import { getNodeModality, getPrimaryTake } from '../../workspace/types'
import { useCanvasGraphStore } from '../stores/canvasGraphStore'
import { useCanvasUiStore } from '../stores/canvasUiStore'
import { useCanvasVaultStore } from '../stores/canvasVaultStore'
import type { TimelineClip, TimelineContent, TimelineTrack } from '../types'
import {
  SculptAudioIcon,
  SculptChevronIcon,
  SculptCloseIcon,
  SculptDownloadIcon,
  SculptPauseIcon,
  SculptPlayIcon,
  SculptPlusIcon,
  SculptSplitIcon,
  SculptSubtitleIcon,
  SculptTimelineIcon,
  SculptTrashIcon,
  SculptVideoIcon,
} from './FlowSculptIcons'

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
  { id: 'track-v1', type: 'VIDEO', name: '视频', muted: false, hidden: false, clips: [] },
  { id: 'track-a1', type: 'AUDIO', name: '配音', muted: false, hidden: false, clips: [] },
  { id: 'track-a2', type: 'AUDIO', name: '配乐', muted: false, hidden: false, clips: [] },
  { id: 'track-s1', type: 'SUBTITLE', name: '字幕', muted: false, hidden: false, clips: [] },
]

/**
 * 暗房雕塑级多轨剪辑台：
 * - 三段式极简顶栏（图标化剪辑工具 | 居中纯白播控台 | 收敛式导出二级下拉菜单）
 * - 支持标尺 60fps 拖拽 Scrubbing、片段横向拖拽重排与吸附、从素材抽屉直接拖入轨道
 */
export default function FlowTimelineDrawer() {
  const { projectId, materials, editNodes, createEditNode, updateVaultNode } = useCanvasVaultStore()
  const { nodes: canvasNodes } = useCanvasGraphStore()
  const {
    timelineOpen,
    timelineHeight,
    activeEditId,
    pendingTimelineNodeIds,
    pendingTimelineSeq,
    setTimelineOpen,
    setTimelineHeight,
    setActiveEditId,
    consumePendingTimelineNodes,
    showToast,
  } = useCanvasUiStore()

  const activeEdit = useMemo(
    () => editNodes.find((e) => e.id === activeEditId) ?? editNodes[0] ?? null,
    [editNodes, activeEditId],
  )

  const [pxPerSec, setPxPerSec] = useState(30)
  const [playhead, setPlayhead] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [selectedClip, setSelectedClip] = useState<{ trackId: string; clipId: string } | null>(null)
  const [subDraft, setSubDraft] = useState('')
  const [subEditorOpen, setSubEditorOpen] = useState(false)
  const [exportMenuOpen, setExportMenuOpen] = useState(false)
  const [exporting, setExporting] = useState<string | null>(null)

  const videoRef = useRef<HTMLVideoElement | null>(null)
  const rulerRef = useRef<HTMLDivElement | null>(null)
  const exportWrapRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!exportMenuOpen) return
    const onDown = (e: MouseEvent) => {
      if (exportWrapRef.current && !exportWrapRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false)
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExportMenuOpen(false)
    }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [exportMenuOpen])

  useEffect(() => {
    if (timelineOpen && !activeEdit && projectId) {
      void createEditNode('时间轴').then((created) => {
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

  // 消费来自画布的「送剪辑台」队列
  useEffect(() => {
    if (!timelineOpen || !activeEdit || !pendingTimelineSeq || !pendingTimelineNodeIds.length) return
    const idSet = new Set(pendingTimelineNodeIds)
    const vids = canvasNodes
      .filter((n) => idSet.has(n.id) && n.kind === 'VIDEO' && n.outputUrl)
      .sort((a, b) => Math.round(a.y / 260) - Math.round(b.y / 260) || a.x - b.x)
    consumePendingTimelineNodes()
    if (!vids.length) return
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
    void updateVaultNode(activeEdit.id, {
      content: { ...timeline, tracks: nextTracks } as unknown as Record<string, unknown>,
    })
    showToast(`已送入 ${added.length} 段视频`)
  }, [pendingTimelineSeq, timelineOpen, activeEdit?.id])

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

  const scrubRuler = (clientX: number) => {
    const el = rulerRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const sec = Math.max(0, (clientX - rect.left) / pxPerSec)
    setPlayhead(Number(sec.toFixed(2)))
  }

  const handleRulerMouseDown = (e: React.MouseEvent) => {
    e.preventDefault()
    scrubRuler(e.clientX)
    const onMove = (ev: MouseEvent) => scrubRuler(ev.clientX)
    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  const handleClipDragStart = (track: TimelineTrack, clip: TimelineClip, e: React.MouseEvent) => {
    e.stopPropagation()
    e.preventDefault()
    setSelectedClip({ trackId: track.id, clipId: clip.id })
    const startX = e.clientX
    const origStart = clip.startSec
    let latestStart = origStart

    const snapTargets = [
      0,
      playhead,
      ...track.clips.filter((x) => x.id !== clip.id).flatMap((x) => [x.startSec, x.startSec + x.durationSec]),
    ]

    const onMove = (ev: MouseEvent) => {
      let nextStart = Math.max(0, origStart + (ev.clientX - startX) / pxPerSec)
      const thresholdSec = 8 / pxPerSec
      for (const s of snapTargets) {
        if (Math.abs(nextStart - s) < thresholdSec) {
          nextStart = s
          break
        }
      }
      latestStart = Number(nextStart.toFixed(2))
      if (latestStart !== clip.startSec) {
        const nextTracks = timeline.tracks.map((t) =>
          t.id === track.id
            ? { ...t, clips: t.clips.map((c) => (c.id === clip.id ? { ...c, startSec: latestStart } : c)) }
            : t,
        )
        saveTimeline({ ...timeline, tracks: nextTracks })
      }
    }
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
      showToast('画布暂无可用视频')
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
    showToast(`已汇入 ${added.length} 段视频`)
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

  const handleTrackDrop = (track: TimelineTrack, e: React.DragEvent<HTMLDivElement>) => {
    const rawId = e.dataTransfer.getData('application/x-flow-material')
    if (!rawId) return
    const mat = materials.find((m) => m.id === Number(rawId))
    if (!mat) return
    const kind = getNodeModality(mat)
    const take = getPrimaryTake(mat)
    if (!take?.url) return
    if (track.type === 'VIDEO' && kind !== 'VIDEO' && kind !== 'IMAGE') return
    if (track.type === 'AUDIO' && kind !== 'AUDIO') return
    if (track.type === 'SUBTITLE') return
    e.preventDefault()
    const rect = e.currentTarget.getBoundingClientRect()
    const startSec = Number(Math.max(0, (e.clientX - rect.left) / pxPerSec).toFixed(2))
    const dur = take.durationSec || 5
    const clip: TimelineClip = {
      id: `clip_${Date.now()}`,
      title: mat.title,
      fileRef: take.fileRef,
      url: take.url,
      kind: track.type,
      startSec,
      durationSec: dur,
      trimIn: 0,
      trimOut: dur,
    }
    const nextTracks = timeline.tracks.map((t) =>
      t.id === track.id ? { ...t, clips: [...t.clips, clip] } : t,
    )
    saveTimeline({ ...timeline, tracks: nextTracks })
  }

  const handleExport = async (kind: 'mp4' | 'jianying' | 'srt') => {
    setExportMenuOpen(false)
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
      showToast(kind === 'mp4' ? 'MP4 导出完成' : '剪映草稿已导出')
    } catch (e: any) {
      showToast(e?.message || '导出失败')
    } finally {
      setExporting(null)
    }
  }

  return (
    <AnimatePresence>
      {timelineOpen && (
        <motion.section
          key="fc-timeline-drawer"
          className="fc-timeline-drawer"
          style={{ height: timelineHeight }}
          aria-label="剪辑台"
          initial={{ y: 42, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 36, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 420, damping: 36, mass: 0.78 }}
        >
          {/* 顶部光学拖高柄 */}
          <div className="fc-timeline-resize" onMouseDown={handleResize} title="拖动调整高度">
            <span className="fc-tl-grip" aria-hidden="true" />
          </div>

          {/* 三段式极简顶栏 */}
          <div className="fc-tl-bar">
            {/* 左：剪辑原子图标工具 */}
            <div className="fc-tl-group">
              <span className="fc-tl-brand">
                <SculptTimelineIcon size={15} active />
                <span>剪辑台</span>
              </span>

              <span className="fc-hdr-sep" aria-hidden="true" />

              <button type="button" className="fc-tl-icon-btn" title="汇入画布视频" onClick={importCanvasVideos}>
                <SculptPlusIcon size={14} />
              </button>
              <button
                type="button"
                className={`fc-tl-icon-btn ${subEditorOpen ? 'is-on' : ''}`}
                title="加字幕"
                onClick={() => setSubEditorOpen((v) => !v)}
              >
                <SculptSubtitleIcon size={14} />
              </button>
              <button type="button" className="fc-tl-icon-btn" title="新增音轨" onClick={handleAddAudioTrack}>
                <SculptAudioIcon size={14} />
              </button>
              <button
                type="button"
                className="fc-tl-icon-btn"
                title="在播放头切分"
                disabled={!selectedClip}
                onClick={handleSplit}
              >
                <SculptSplitIcon size={14} />
              </button>
              <button
                type="button"
                className="fc-tl-icon-btn is-danger"
                title="删除片段"
                disabled={!selectedClip}
                onClick={handleDeleteClip}
              >
                <SculptTrashIcon size={13} />
              </button>
            </div>

            {/* 中：雕塑播控台 */}
            <div className="fc-tl-transport">
              <button
                type="button"
                className="fc-tl-play-btn"
                aria-label={playing ? '暂停' : '播放'}
                onClick={() => setPlaying((v) => !v)}
              >
                {playing ? <SculptPauseIcon size={11} /> : <SculptPlayIcon size={11} />}
              </button>
              <span className="fc-tl-tc tabular">
                {fmtTime(playhead)}
                <small>/ {fmtTime(totalDuration)}</small>
              </span>
              <input
                type="range"
                className="fc-dark-slider fc-tl-zoom-slider"
                min={14}
                max={72}
                step={2}
                value={pxPerSec}
                aria-label="时间刻度缩放"
                onChange={(e) => setPxPerSec(Number(e.target.value))}
              />
            </div>

            {/* 右：收敛式导出二级菜单 + 关闭 */}
            <div className="fc-tl-group">
              <div ref={exportWrapRef} className="fc-tl-export-wrap">
                <button
                  type="button"
                  className="fc-solid-cta is-compact"
                  disabled={exporting !== null}
                  aria-expanded={exportMenuOpen}
                  onClick={() => setExportMenuOpen((v) => !v)}
                >
                  {exporting ? <Loader2 size={12} className="animate-spin" /> : <SculptDownloadIcon size={13} />}
                  <span>{exporting ? '导出中…' : '导出'}</span>
                  <SculptChevronIcon size={11} dir={exportMenuOpen ? 'up' : 'down'} />
                </button>

                <AnimatePresence>
                  {exportMenuOpen && (
                    <motion.div
                      className="fc-tl-export-pop"
                      role="menu"
                      initial={{ opacity: 0, y: 6, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 4, scale: 0.97 }}
                      transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
                    >
                      <button type="button" role="menuitem" className="fc-ctx-item" onClick={() => void handleExport('mp4')}>
                        <span>MP4 成片</span>
                      </button>
                      <button type="button" role="menuitem" className="fc-ctx-item" onClick={() => void handleExport('jianying')}>
                        <span>剪映草稿</span>
                      </button>
                      <button type="button" role="menuitem" className="fc-ctx-item" onClick={() => void handleExport('srt')}>
                        <span>SRT 字幕</span>
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              <button
                type="button"
                className="fc-drawer-icon-btn"
                onClick={() => setTimelineOpen(false)}
                aria-label="收起剪辑台"
              >
                <SculptCloseIcon size={13} />
              </button>
            </div>
          </div>

          {/* 可展开字幕输入条 */}
          <AnimatePresence>
            {subEditorOpen && (
              <motion.div
                className="fc-tl-sub-bar"
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.15 }}
              >
                <input
                  className="fc-drawer-search"
                  placeholder={`${fmtTime(playhead)} 插入字幕，回车确认…`}
                  value={subDraft}
                  autoFocus
                  onChange={(e) => setSubDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleAddSubtitle()
                    if (e.key === 'Escape') setSubEditorOpen(false)
                  }}
                />
                <button type="button" className="fc-solid-cta is-compact" onClick={handleAddSubtitle}>
                  添加
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          {/* 主体：左监视器 + 右多轨区 */}
          <div className="fc-tl-main">
            <div className="fc-tl-monitor-pane">
              <div className="fc-tl-monitor">
                {activeVideoClip?.url ? (
                  <video
                    ref={videoRef}
                    src={resolveMediaUrl(activeVideoClip.url)}
                    muted
                    playsInline
                    className="fc-tl-monitor-vid"
                  />
                ) : (
                  <span className="fc-tl-monitor-idle" aria-hidden="true" />
                )}
                {activeSubClip && (
                  <div className="fc-tl-sub-overlay">{activeSubClip.text || activeSubClip.title}</div>
                )}
              </div>
            </div>

            <div className="fc-tl-tracks-scroll">
              <div
                className="fc-tl-tracks-inner"
                style={{ minWidth: Math.max(640, Math.round(totalDuration * pxPerSec) + 140) }}
              >
                {/* 60fps 可拖拽标尺 */}
                <div ref={rulerRef} className="fc-tl-ruler" onMouseDown={handleRulerMouseDown}>
                  {Array.from({ length: Math.ceil(totalDuration) + 1 }, (_, sec) => (
                    <span
                      key={sec}
                      className="fc-tl-tick tabular"
                      style={{ left: sec * pxPerSec }}
                    >
                      {sec % 2 === 0 ? `${sec}s` : '·'}
                    </span>
                  ))}
                  <div className="fc-tl-playhead" style={{ left: playhead * pxPerSec }}>
                    <span className="fc-tl-playhead-cap" />
                  </div>
                </div>

                {timeline.tracks.map((tr) => (
                  <div key={tr.id} className="fc-tl-track">
                    <div className="fc-tl-track-head">
                      <span className="fc-tl-track-ico">
                        {tr.type === 'VIDEO' ? (
                          <SculptVideoIcon size={12} />
                        ) : tr.type === 'AUDIO' ? (
                          <SculptAudioIcon size={12} />
                        ) : (
                          <SculptSubtitleIcon size={12} />
                        )}
                      </span>
                      <span className="fc-tl-track-name">{tr.name}</span>
                      <button
                        type="button"
                        className={`fc-tl-mute-btn ${tr.muted || tr.hidden ? 'is-off' : ''}`}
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

                    <div
                      className="fc-tl-lane"
                      onDragOver={(e) => {
                        if (e.dataTransfer.types.includes('application/x-flow-material')) e.preventDefault()
                      }}
                      onDrop={(e) => handleTrackDrop(tr, e)}
                    >
                      {tr.clips.map((c) => {
                        const isSel = selectedClip?.trackId === tr.id && selectedClip.clipId === c.id
                        return (
                          <div
                            key={c.id}
                            className={`fc-tl-clip is-${tr.type.toLowerCase()} ${isSel ? 'is-selected' : ''}`}
                            style={{
                              left: c.startSec * pxPerSec,
                              width: Math.max(28, c.durationSec * pxPerSec - 2),
                            }}
                            onMouseDown={(e) => handleClipDragStart(tr, c, e)}
                          >
                            <span>{c.text || c.title}</span>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </motion.section>
      )}
    </AnimatePresence>
  )
}
