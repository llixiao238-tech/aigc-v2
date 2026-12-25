import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowUpRight, Eye, EyeOff, Loader2, Undo2, Volume2, VolumeX } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import { resolveMediaUrl } from '../../../lib/mediaUrl'
import { getModelParamSpec } from '../../workspace/modelCatalog'
import { getNodeModality, getPrimaryTake } from '../../workspace/types'
import { useCanvasGraphStore } from '../stores/canvasGraphStore'
import { useCanvasUiStore } from '../stores/canvasUiStore'
import { useCanvasVaultStore } from '../stores/canvasVaultStore'
import type { FlowCanvasNode, TimelineClip, TimelineContent, TimelineTrack } from '../types'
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

type FlowTimelineClip = TimelineClip & { wfNodeId?: string; sourceDurationSec?: number }

function isImageClip(clip: TimelineClip): boolean {
  if (clip.kind === 'IMAGE') return true
  if (clip.url && /\.(png|jpe?g|webp|gif|bmp)(\?|$)/i.test(clip.url)) return true
  return false
}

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

function buildClipFromCanvasNode(
  n: FlowCanvasNode,
  startSec: number,
  idx: number,
): FlowTimelineClip {
  const isImg = n.kind === 'IMAGE'
  const isAudio = n.kind === 'AUDIO'
  const fullDur = isImg
    ? 3
    : n.mediaDurationSec && n.mediaDurationSec > 0
      ? Number(n.mediaDurationSec.toFixed(2))
      : n.params?.durationSec || 5

  // 若用户在画布上打过入出点标记，自动带入 clip trimIn/trimOut/durationSec
  let trimIn = 0
  let dur = fullDur
  if (!isImg && n.markInSec != null && n.markOutSec != null && n.markOutSec > n.markInSec) {
    trimIn = Math.max(0, Math.min(fullDur - 0.5, Number(n.markInSec.toFixed(2))))
    const maxLen = Math.max(0.5, fullDur - trimIn)
    dur = Math.max(0.5, Math.min(maxLen, Number((n.markOutSec - n.markInSec).toFixed(2))))
  } else if (!isImg && n.markInSec != null && n.markInSec < fullDur - 0.5) {
    trimIn = Math.max(0, Number(n.markInSec.toFixed(2)))
    dur = Math.max(0.5, Number((fullDur - trimIn).toFixed(2)))
  }

  return {
    id: `clip_${Date.now()}_${idx}`,
    wfNodeId: n.id,
    title: n.title,
    fileRef: n.outputFileRef,
    url: n.outputUrl,
    kind: isImg ? 'IMAGE' : isAudio ? 'AUDIO' : 'VIDEO',
    startSec: Number(startSec.toFixed(2)),
    durationSec: dur,
    trimIn,
    trimOut: Number((trimIn + dur).toFixed(2)),
    ...(isImg ? {} : { sourceDurationSec: fullDur }),
  }
}

function computeTimelineDuration(tl: TimelineContent): number {
  let max = 12
  for (const t of tl.tracks) {
    for (const c of t.clips) max = Math.max(max, c.startSec + c.durationSec)
  }
  return max
}

const DEFAULT_TRACKS: TimelineTrack[] = [
  { id: 'track-v1', type: 'VIDEO', name: '视频', muted: false, hidden: false, clips: [] },
  { id: 'track-a1', type: 'AUDIO', name: '配音', muted: false, hidden: false, clips: [] },
  { id: 'track-a2', type: 'AUDIO', name: '配乐', muted: false, hidden: false, clips: [] },
  { id: 'track-s1', type: 'SUBTITLE', name: '字幕', muted: false, hidden: false, clips: [] },
]

/**
 * 暗房雕塑级多轨剪辑台（L4 静态预演 + 多轨声画装配 + 真实导出）：
 * - 60fps requestAnimationFrame 精确时钟与 0.15s 漂移校准
 * - 拖拽与双侧裁切（左 trimIn / 右 durationSec）本地预览态 + mouseup 单次落盘
 * - 独立局部撤销栈（Ctrl+Z 仅回退剪辑台操作，不误撤销主画布节点）
 * - 支持图片关键帧 / 视频 / 音频（含 TTS 配音）一键入轨、带入画布 markIn/Out、按模型范围回写时长
 */
export default function FlowTimelineDrawer() {
  const {
    timelineOpen,
    timelineHeight,
    activeEditId,
    pendingTimelineQueue,
    setTimelineOpen,
    setTimelineHeight,
    setActiveEditId,
    consumeTimelineQueue,
    showToast,
  } = useCanvasUiStore(
    useShallow((s) => ({
      timelineOpen: s.timelineOpen,
      timelineHeight: s.timelineHeight,
      activeEditId: s.activeEditId,
      pendingTimelineQueue: s.pendingTimelineQueue,
      setTimelineOpen: s.setTimelineOpen,
      setTimelineHeight: s.setTimelineHeight,
      setActiveEditId: s.setActiveEditId,
      consumeTimelineQueue: s.consumeTimelineQueue,
      showToast: s.showToast,
    })),
  )
  const { projectId, materials, editNodes, createEditNode, updateVaultNode } = useCanvasVaultStore(
    useShallow((s) => ({
      projectId: s.projectId,
      materials: s.materials,
      editNodes: s.editNodes,
      createEditNode: s.createEditNode,
      updateVaultNode: s.updateVaultNode,
    })),
  )
  const updateNodeParams = useCanvasGraphStore((s) => s.updateNodeParams)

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
  const [draftTracks, setDraftTracks] = useState<TimelineTrack[] | null>(null)
  const [tlUndoStack, setTlUndoStack] = useState<TimelineTrack[][]>([])

  const videoRef = useRef<HTMLVideoElement | null>(null)
  const audioRefs = useRef<Map<string, HTMLAudioElement>>(new Map())
  const rulerRef = useRef<HTMLDivElement | null>(null)
  const exportWrapRef = useRef<HTMLDivElement | null>(null)
  const drawerRef = useRef<HTMLElement | null>(null)
  const pendingSaveRef = useRef<Promise<unknown> | null>(null)
  const lastRafRef = useRef<number | null>(null)
  const queueChainRef = useRef<Promise<void>>(Promise.resolve())

  useEffect(() => {
    if (!timelineOpen) {
      setPlaying(false)
      setDraftTracks(null)
    }
  }, [timelineOpen])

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

  const baseTimeline: TimelineContent = useMemo(() => {
    const raw = activeEdit?.content
    return {
      aspectRatio: raw?.aspectRatio === '9:16' ? '9:16' : '16:9',
      fps: Number(raw?.fps) || 24,
      tracks: Array.isArray(raw?.tracks) && raw.tracks.length ? (raw.tracks as TimelineTrack[]) : DEFAULT_TRACKS,
    }
  }, [activeEdit])

  const timeline: TimelineContent = useMemo(
    () => (draftTracks ? { ...baseTimeline, tracks: draftTracks } : baseTimeline),
    [baseTimeline, draftTracks],
  )

  const latestTimelineRef = useRef<{ editId: number | null; content: TimelineContent }>({
    editId: activeEdit?.id ?? null,
    content: baseTimeline,
  })

  useEffect(() => {
    const currentEditId = activeEdit?.id ?? null
    if (!pendingSaveRef.current || latestTimelineRef.current.editId !== currentEditId) {
      latestTimelineRef.current = { editId: currentEditId, content: baseTimeline }
    }
  }, [activeEdit?.id, baseTimeline])

  const saveTimeline = useCallback(
    (next: TimelineContent, opts?: { pushUndo?: boolean; prevTracks?: TimelineTrack[] }) => {
      if (!activeEdit) return null
      if (opts?.pushUndo) {
        const snapshot = structuredClone(opts.prevTracks ?? baseTimeline.tracks)
        setTlUndoStack((st) => [...st.slice(-24), snapshot])
      }
      latestTimelineRef.current = { editId: activeEdit.id, content: next }
      const p = updateVaultNode(activeEdit.id, { content: next as unknown as Record<string, unknown> })
      pendingSaveRef.current = p
      void p.finally(() => {
        if (pendingSaveRef.current === p) pendingSaveRef.current = null
      })
      return p
    },
    [activeEdit, baseTimeline.tracks, updateVaultNode],
  )

  const handleTimelineUndo = useCallback(() => {
    setTlUndoStack((st) => {
      if (!st.length) return st
      const prev = st[st.length - 1]
      setDraftTracks(null)
      saveTimeline({ ...baseTimeline, tracks: prev })
      showToast('已撤销剪辑台操作')
      return st.slice(0, -1)
    })
  }, [baseTimeline, saveTimeline, showToast])

  // 局部 Ctrl+Z 隔离：剪辑台打开且焦在抽屉内时拦截并只撤销剪辑台
  useEffect(() => {
    if (!timelineOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z' || e.shiftKey) return
      const active = document.activeElement
      if (active?.closest('input, textarea, select, [contenteditable]')) return
      if (drawerRef.current?.contains(active) || (selectedClip && tlUndoStack.length > 0)) {
        if (tlUndoStack.length > 0) {
          e.preventDefault()
          e.stopPropagation()
          handleTimelineUndo()
        }
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [timelineOpen, selectedClip, tlUndoStack.length, handleTimelineUndo])

  const totalDuration = useMemo(() => computeTimelineDuration(timeline), [timeline])

  const videoTrack = useMemo(
    () => timeline.tracks.find((t) => t.type === 'VIDEO') ?? null,
    [timeline],
  )

  const activeVideoClip = useMemo(() => {
    const vt = timeline.tracks.find((t) => t.type === 'VIDEO' && !t.hidden)
    return vt?.clips.find((c) => playhead >= c.startSec && playhead < c.startSec + c.durationSec) ?? null
  }, [timeline, playhead])

  const activeSubClip = useMemo(() => {
    const st = timeline.tracks.find((t) => t.type === 'SUBTITLE' && !t.hidden)
    return st?.clips.find((c) => playhead >= c.startSec && playhead < c.startSec + c.durationSec) ?? null
  }, [timeline, playhead])

  const activeAudioByTrack = useMemo(() => {
    return timeline.tracks
      .filter((t) => t.type === 'AUDIO' && !t.muted)
      .map((t) => ({
        trackId: t.id,
        clip: t.clips.find((c) => Boolean(c.url) && playhead >= c.startSec && playhead < c.startSec + c.durationSec) ?? null,
      }))
  }, [timeline, playhead])

  const hasLinkedCanvasClips = useMemo(() => {
    return Boolean(videoTrack?.clips.some((c) => Boolean((c as FlowTimelineClip).wfNodeId)))
  }, [videoTrack])

  // 60fps requestAnimationFrame 精确时钟
  useEffect(() => {
    if (!playing) {
      lastRafRef.current = null
      return
    }
    let rafId = 0
    const tick = (now: number) => {
      if (lastRafRef.current == null) lastRafRef.current = now
      const dt = Math.min(0.1, Math.max(0, (now - lastRafRef.current) / 1000))
      lastRafRef.current = now
      setPlayhead((cur) => {
        const next = cur + dt
        if (next >= totalDuration) {
          setPlaying(false)
          return 0
        }
        return Number(next.toFixed(3))
      })
      rafId = window.requestAnimationFrame(tick)
    }
    rafId = window.requestAnimationFrame(tick)
    return () => {
      window.cancelAnimationFrame(rafId)
      lastRafRef.current = null
    }
  }, [playing, totalDuration])

  // 视频预览器同步（0.15s 高精度阈值 + 真实视频轨静音状态）
  useEffect(() => {
    const v = videoRef.current
    if (!v || !activeVideoClip || isImageClip(activeVideoClip)) return
    const localOffset = Math.max(0, playhead - activeVideoClip.startSec + (activeVideoClip.trimIn || 0))
    if (Math.abs(v.currentTime - localOffset) > 0.15) {
      v.currentTime = localOffset
    }
    v.muted = Boolean(videoTrack?.muted)
    if (playing && v.paused) void v.play().catch(() => {})
    if (!playing && !v.paused) v.pause()
  }, [activeVideoClip, playhead, playing, videoTrack?.muted])

  // 同步多条音轨播放（0.15s 高精度阈值）
  useEffect(() => {
    for (const item of activeAudioByTrack) {
      const el = audioRefs.current.get(item.trackId)
      if (!el) continue
      if (!item.clip) {
        if (!el.paused) el.pause()
        continue
      }
      const localOffset = Math.max(0, playhead - item.clip.startSec + (item.clip.trimIn || 0))
      if (Math.abs(el.currentTime - localOffset) > 0.15) {
        el.currentTime = localOffset
      }
      if (playing && el.paused) void el.play().catch(() => {})
      if (!playing && !el.paused) el.pause()
    }
  }, [activeAudioByTrack, playhead, playing])

  const appendCanvasNodesToTracks = useCallback(
    (selectedList: FlowCanvasNode[], sourceTimeline?: TimelineContent) => {
      const targetTimeline = sourceTimeline ?? baseTimeline
      const vTrack = targetTimeline.tracks.find((t) => t.type === 'VIDEO')
      const audioTracks = targetTimeline.tracks.filter((t) => t.type === 'AUDIO')
      const voiceTrack = audioTracks.find((t) => t.id === 'track-a1') ?? audioTracks[0] ?? null
      const bgmTrack =
        audioTracks.find((t) => t.id === 'track-a2') ??
        audioTracks.find((t) => t.id !== voiceTrack?.id) ??
        voiceTrack

      const visuals = selectedList
        .filter((n) => (n.kind === 'VIDEO' || n.kind === 'IMAGE') && n.outputUrl)
        .sort((a, b) => Math.round(a.y / 260) - Math.round(b.y / 260) || a.x - b.x)
      const audios = selectedList
        .filter((n) => n.kind === 'AUDIO' && n.outputUrl)
        .sort((a, b) => Math.round(a.y / 260) - Math.round(b.y / 260) || a.x - b.x)
      if (!visuals.length && !audios.length) {
        return { vAdded: 0, aAdded: 0, nextTimeline: targetTimeline, savePromise: null as Promise<unknown> | null }
      }

      const voiceNodes = audios.filter((n) => n.toolId === 'audio.tts')
      const bgmNodes = audios.filter((n) => n.toolId !== 'audio.tts')

      let vCursor = vTrack ? vTrack.clips.reduce((acc, c) => Math.max(acc, c.startSec + c.durationSec), 0) : 0
      const addedV: FlowTimelineClip[] = vTrack
        ? visuals.map((n, i) => {
            const clip = buildClipFromCanvasNode(n, vCursor, i)
            vCursor += clip.durationSec
            return clip
          })
        : []

      let voiceCursor = voiceTrack
        ? voiceTrack.clips.reduce((acc, c) => Math.max(acc, c.startSec + c.durationSec), 0)
        : 0
      const addedVoice: FlowTimelineClip[] = voiceTrack
        ? voiceNodes.map((n, i) => {
            const clip = buildClipFromCanvasNode(n, voiceCursor, i + 100)
            voiceCursor += clip.durationSec
            return clip
          })
        : []

      const sameAudioTrack = Boolean(voiceTrack && bgmTrack && voiceTrack.id === bgmTrack.id)
      let bgmCursor = sameAudioTrack
        ? voiceCursor
        : bgmTrack
          ? bgmTrack.clips.reduce((acc, c) => Math.max(acc, c.startSec + c.durationSec), 0)
          : 0
      const addedBgm: FlowTimelineClip[] = bgmTrack
        ? bgmNodes.map((n, i) => {
            const clip = buildClipFromCanvasNode(n, bgmCursor, i + 200)
            bgmCursor += clip.durationSec
            return clip
          })
        : []

      const aAddedCount = addedVoice.length + addedBgm.length
      if (!addedV.length && !aAddedCount) {
        return { vAdded: 0, aAdded: 0, nextTimeline: targetTimeline, savePromise: null as Promise<unknown> | null }
      }

      const nextTracks = targetTimeline.tracks.map((t) => {
        if (vTrack && t.id === vTrack.id && addedV.length) {
          return { ...t, clips: [...t.clips, ...addedV] }
        }
        if (sameAudioTrack && voiceTrack && t.id === voiceTrack.id && aAddedCount) {
          return { ...t, clips: [...t.clips, ...addedVoice, ...addedBgm] }
        }
        if (voiceTrack && t.id === voiceTrack.id && addedVoice.length) {
          return { ...t, clips: [...t.clips, ...addedVoice] }
        }
        if (bgmTrack && t.id === bgmTrack.id && addedBgm.length) {
          return { ...t, clips: [...t.clips, ...addedBgm] }
        }
        return t
      })
      const nextTimeline: TimelineContent = { ...targetTimeline, tracks: nextTracks }
      const savePromise = saveTimeline(nextTimeline, { pushUndo: true, prevTracks: targetTimeline.tracks })
      return { vAdded: addedV.length, aAdded: aAddedCount, nextTimeline, savePromise }
    },
    [baseTimeline, saveTimeline],
  )

  const handleResize = (e: React.MouseEvent) => {
    e.preventDefault()
    const startY = e.clientY
    const startH = timelineHeight
    const onMove = (ev: MouseEvent) => setTimelineHeight(startH + (startY - ev.clientY))
    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      window.removeEventListener('blur', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    window.addEventListener('blur', onUp)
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
      window.removeEventListener('blur', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    window.addEventListener('blur', onUp)
  }

  const handleClipDragStart = (track: TimelineTrack, clip: TimelineClip, e: React.MouseEvent) => {
    e.stopPropagation()
    e.preventDefault()
    setSelectedClip({ trackId: track.id, clipId: clip.id })
    const startX = e.clientX
    const origStart = clip.startSec
    const prevTracks = structuredClone(baseTimeline.tracks)
    let latestTracks: TimelineTrack[] | null = null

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
      const rounded = Number(nextStart.toFixed(2))
      latestTracks = prevTracks.map((t) =>
        t.id === track.id
          ? { ...t, clips: t.clips.map((c) => (c.id === clip.id ? { ...c, startSec: rounded } : c)) }
          : t,
      )
      setDraftTracks(latestTracks)
    }
    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      window.removeEventListener('blur', onUp)
      if (latestTracks) {
        saveTimeline({ ...baseTimeline, tracks: latestTracks }, { pushUndo: true, prevTracks })
        setDraftTracks(null)
      }
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    window.addEventListener('blur', onUp)
  }

  // 右边缘裁切/拉长（音视频受物理总时长约束；图片可自由设 0.5–30s；mouseup 单次落盘）
  const handleClipResizeEnd = (track: TimelineTrack, clip: TimelineClip, e: React.MouseEvent) => {
    e.stopPropagation()
    e.preventDefault()
    setSelectedClip({ trackId: track.id, clipId: clip.id })
    const startX = e.clientX
    const origDur = clip.durationSec
    const fc = clip as FlowTimelineClip
    const maxDur = isImageClip(clip)
      ? 30
      : fc.sourceDurationSec && fc.sourceDurationSec > 0
        ? Math.max(0.5, fc.sourceDurationSec - (clip.trimIn || 0))
        : 30
    const prevTracks = structuredClone(baseTimeline.tracks)
    let latestTracks: TimelineTrack[] | null = null

    const onMove = (ev: MouseEvent) => {
      const nextDur = Math.max(
        0.5,
        Math.min(maxDur, Number((origDur + (ev.clientX - startX) / pxPerSec).toFixed(2))),
      )
      latestTracks = prevTracks.map((t) =>
        t.id === track.id
          ? {
              ...t,
              clips: t.clips.map((c) =>
                c.id === clip.id ? { ...c, durationSec: nextDur, trimOut: Number((c.trimIn + nextDur).toFixed(2)) } : c,
              ),
            }
          : t,
      )
      setDraftTracks(latestTracks)
    }
    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      window.removeEventListener('blur', onUp)
      if (latestTracks) {
        saveTimeline({ ...baseTimeline, tracks: latestTracks }, { pushUndo: true, prevTracks })
        setDraftTracks(null)
      }
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    window.addEventListener('blur', onUp)
  }

  // 左边缘 trimIn 裁切（mouseup 单次落盘）
  const handleClipResizeStart = (track: TimelineTrack, clip: TimelineClip, e: React.MouseEvent) => {
    e.stopPropagation()
    e.preventDefault()
    setSelectedClip({ trackId: track.id, clipId: clip.id })
    const startX = e.clientX
    const origStart = clip.startSec
    const origTrimIn = clip.trimIn || 0
    const origDur = clip.durationSec
    const origEnd = origStart + origDur
    const prevTracks = structuredClone(baseTimeline.tracks)
    let latestTracks: TimelineTrack[] | null = null

    const onMove = (ev: MouseEvent) => {
      let delta = (ev.clientX - startX) / pxPerSec
      if (!isImageClip(clip)) {
        delta = Math.max(-origTrimIn, delta)
      } else {
        delta = Math.max(-origStart, delta)
      }
      delta = Math.min(origDur - 0.5, delta)
      const nextStart = Math.max(0, Number((origStart + delta).toFixed(2)))
      const appliedDelta = nextStart - origStart
      const nextDur = Math.max(0.5, Number((origEnd - nextStart).toFixed(2)))
      const nextTrimIn = isImageClip(clip) ? 0 : Math.max(0, Number((origTrimIn + appliedDelta).toFixed(2)))
      latestTracks = prevTracks.map((t) =>
        t.id === track.id
          ? {
              ...t,
              clips: t.clips.map((c) =>
                c.id === clip.id
                  ? { ...c, startSec: nextStart, durationSec: nextDur, trimIn: nextTrimIn, trimOut: Number((nextTrimIn + nextDur).toFixed(2)) }
                  : c,
              ),
            }
          : t,
      )
      setDraftTracks(latestTracks)
    }
    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      window.removeEventListener('blur', onUp)
      if (latestTracks) {
        saveTimeline({ ...baseTimeline, tracks: latestTracks }, { pushUndo: true, prevTracks })
        setDraftTracks(null)
      }
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    window.addEventListener('blur', onUp)
  }

  /** 汇入画布镜头与音频：优先选中项；否则优先视频 + 音频，无视频时自动汇入全部关键帧图片 */
  const importCanvasVisuals = useCallback(
    (overrideTimeline?: TimelineContent) => {
      const { nodes: latestNodes, selectedIds: latestSelectedIds } = useCanvasGraphStore.getState()
      const selectedMedia = latestNodes.filter(
        (n) =>
          latestSelectedIds.includes(n.id) &&
          (n.kind === 'VIDEO' || n.kind === 'IMAGE' || n.kind === 'AUDIO') &&
          n.outputUrl,
      )
      const allVids = latestNodes.filter((n) => n.kind === 'VIDEO' && n.outputUrl)
      const allImgs = latestNodes.filter((n) => n.kind === 'IMAGE' && n.outputUrl)
      const allAudios = latestNodes.filter((n) => n.kind === 'AUDIO' && n.outputUrl)
      const picked = selectedMedia.length
        ? selectedMedia
        : [...(allVids.length ? allVids : allImgs), ...allAudios]

      if (!picked.length) {
        showToast('画布暂无可用图片、视频或音频')
        return {
          vAdded: 0,
          aAdded: 0,
          nextTimeline: overrideTimeline ?? baseTimeline,
          savePromise: null as Promise<unknown> | null,
        }
      }
      const res = appendCanvasNodesToTracks(picked, overrideTimeline)
      if (res.vAdded + res.aAdded > 0) {
        const parts: string[] = []
        if (res.vAdded > 0) parts.push(`${res.vAdded} 个画面`)
        if (res.aAdded > 0) parts.push(`${res.aAdded} 段音频`)
        showToast(`已汇入 ${parts.join(' + ')}`)
      }
      return res
    },
    [appendCanvasNodesToTracks, baseTimeline, showToast],
  )

  /** 按目标视频模型真实 minSec/maxSec 将时间轴时长回写到关联视频节点 */
  const syncDurationsToCanvas = useCallback(
    (overrideTimeline?: TimelineContent) => {
      const effectiveTimeline = overrideTimeline ?? baseTimeline
      const vTrack = effectiveTimeline.tracks.find((t) => t.type === 'VIDEO')
      if (!vTrack) return
      const { nodes: latestNodes, edges: latestEdges } = useCanvasGraphStore.getState()
      const nodeById = new Map(latestNodes.map((n) => [n.id, n]))
      const clampForModel = (sec: number, modelId?: string) => {
        const spec = getModelParamSpec(modelId, 'VIDEO')
        const minS = spec.minSec ?? 4
        const maxS = spec.maxSec ?? 15
        return Math.max(minS, Math.min(maxS, Math.round(sec)))
      }
      const updated = new Set<string>()
      for (const raw of vTrack.clips) {
        const clip = raw as FlowTimelineClip
        if (!clip.wfNodeId) continue
        const src = nodeById.get(clip.wfNodeId)
        if (!src) continue
        if (src.type === 'tool' && src.kind === 'VIDEO') {
          updateNodeParams(src.id, { durationSec: clampForModel(clip.durationSec, src.params?.model) })
          updated.add(src.id)
        } else {
          const downstreamVids = latestEdges
            .filter((e) => e.from === src.id)
            .map((e) => nodeById.get(e.to))
            .filter((n): n is NonNullable<typeof n> => Boolean(n && n.type === 'tool' && n.kind === 'VIDEO'))
          for (const vid of downstreamVids) {
            updateNodeParams(vid.id, { durationSec: clampForModel(clip.durationSec, vid.params?.model) })
            updated.add(vid.id)
          }
        }
      }
      if (updated.size > 0) {
        showToast(`已回写 ${updated.size} 个视频节点时长`)
      } else {
        showToast('未找到关联的视频节点（先将关键帧连线到生视频节点）')
      }
    },
    [baseTimeline, updateNodeParams, showToast],
  )

  const handleAddAudioTrack = () => {
    const audioCount = baseTimeline.tracks.filter((t) => t.type === 'AUDIO').length
    if (audioCount >= 6) return
    saveTimeline(
      {
        ...baseTimeline,
        tracks: [
          ...baseTimeline.tracks,
          { id: `track-a-${Date.now()}`, type: 'AUDIO', name: `音轨 ${audioCount + 1}`, muted: false, hidden: false, clips: [] },
        ],
      },
      { pushUndo: true },
    )
  }

  const handleSplit = () => {
    if (!selectedClip) return
    const nextTracks = baseTimeline.tracks.map((t) => {
      if (t.id !== selectedClip.trackId) return t
      const idx = t.clips.findIndex((c) => c.id === selectedClip.clipId)
      if (idx < 0) return t
      const c = t.clips[idx]
      if (playhead <= c.startSec + 0.2 || playhead >= c.startSec + c.durationSec - 0.2) return t
      const leftDur = Number((playhead - c.startSec).toFixed(2))
      const rightDur = Number((c.durationSec - leftDur).toFixed(2))
      const left: TimelineClip = { ...c, durationSec: leftDur, trimOut: Number((c.trimIn + leftDur).toFixed(2)) }
      const right: TimelineClip = {
        ...c,
        id: `clip_${Date.now()}`,
        startSec: Number(playhead.toFixed(2)),
        durationSec: rightDur,
        trimIn: Number((c.trimIn + leftDur).toFixed(2)),
        trimOut: c.trimOut,
      }
      const nextClips = [...t.clips]
      nextClips.splice(idx, 1, left, right)
      return { ...t, clips: nextClips }
    })
    saveTimeline({ ...baseTimeline, tracks: nextTracks }, { pushUndo: true })
  }

  const handleDeleteClip = () => {
    if (!selectedClip) return
    const nextTracks = baseTimeline.tracks.map((t) =>
      t.id === selectedClip.trackId
        ? { ...t, clips: t.clips.filter((c) => c.id !== selectedClip.clipId) }
        : t,
    )
    setSelectedClip(null)
    saveTimeline({ ...baseTimeline, tracks: nextTracks }, { pushUndo: true })
  }

  const handleAddSubtitle = () => {
    const txt = subDraft.trim()
    setSubEditorOpen(false)
    setSubDraft('')
    if (!txt) return
    const subTrack = baseTimeline.tracks.find((t) => t.type === 'SUBTITLE')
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
    const nextTracks = baseTimeline.tracks.map((t) =>
      t.id === subTrack.id ? { ...t, clips: [...t.clips, clip] } : t,
    )
    saveTimeline({ ...baseTimeline, tracks: nextTracks }, { pushUndo: true })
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
    const dur = kind === 'IMAGE' ? 3 : take.durationSec || 5
    const clip: FlowTimelineClip = {
      id: `clip_${Date.now()}`,
      title: mat.title,
      fileRef: take.fileRef,
      url: take.url,
      kind: kind === 'IMAGE' ? 'IMAGE' : track.type,
      startSec,
      durationSec: dur,
      trimIn: 0,
      trimOut: dur,
      ...(kind === 'IMAGE' ? {} : { sourceDurationSec: dur }),
    }
    const nextTracks = baseTimeline.tracks.map((t) =>
      t.id === track.id ? { ...t, clips: [...t.clips, clip] } : t,
    )
    saveTimeline({ ...baseTimeline, tracks: nextTracks }, { pushUndo: true })
  }

  const handleExport = useCallback(
    async (kind: 'mp4' | 'jianying' | 'srt', overrideTimeline?: TimelineContent) => {
      setExportMenuOpen(false)
      if (!projectId || !activeEdit) return
      // 导出前等待最新剪辑变更落盘，避免导出旧版本或空工程
      while (pendingSaveRef.current) {
        const pending = pendingSaveRef.current
        await pending.catch(() => {})
        if (pendingSaveRef.current === pending) break
      }
      const effectiveTimeline = overrideTimeline ?? baseTimeline
      if (kind === 'srt') {
        const subs = effectiveTimeline.tracks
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
        const blobUrl = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = blobUrl
        a.download = `${activeEdit.title}.srt`
        a.click()
        window.setTimeout(() => URL.revokeObjectURL(blobUrl), 2000)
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
        if (!resp.ok) {
          let errMsg = `导出失败 (${resp.status})`
          try {
            const ct = resp.headers.get('content-type') || ''
            if (ct.includes('json')) {
              const j = await resp.json()
              errMsg = j?.message || j?.error || errMsg
            } else {
              const txt = (await resp.text()).trim()
              if (txt && txt.length < 180) errMsg = txt
            }
          } catch {
            // keep default errMsg
          }
          throw new Error(errMsg)
        }
        const blob = await resp.blob()
        const blobUrl = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = blobUrl
        a.download = kind === 'mp4' ? `${activeEdit.title}.mp4` : `${activeEdit.title}_jianying.zip`
        a.click()
        window.setTimeout(() => URL.revokeObjectURL(blobUrl), 5000)
        showToast(kind === 'mp4' ? 'MP4 导出完成' : '剪映草稿已导出')
      } catch (e: any) {
        showToast(e?.message || '导出失败')
      } finally {
        setExporting(null)
      }
    },
    [projectId, activeEdit, baseTimeline, showToast],
  )

  // 统一顺序异步消费画布送轨 + 语音 Agent 剪辑台 FIFO 队列（彻底消灭首次打开导入与导出/回写竞态）
  useEffect(() => {
    if (!timelineOpen || !activeEdit || pendingTimelineQueue.length === 0) return
    const ops = consumeTimelineQueue()
    if (!ops.length) return
    const targetEditId = activeEdit.id

    queueChainRef.current = queueChainRef.current
      .catch(() => {})
      .then(async () => {
        while (pendingSaveRef.current) {
          const pending = pendingSaveRef.current
          await pending.catch(() => {})
          if (pendingSaveRef.current === pending) break
        }
        let currentTimeline: TimelineContent =
          latestTimelineRef.current.editId === targetEditId
            ? latestTimelineRef.current.content
            : baseTimeline

        for (const op of ops) {
          if (op.kind === 'import_nodes') {
            const idSet = new Set(op.nodeIds)
            const latestNodes = useCanvasGraphStore.getState().nodes
            const picked = latestNodes.filter(
              (n) =>
                idSet.has(n.id) &&
                (n.kind === 'VIDEO' || n.kind === 'IMAGE' || n.kind === 'AUDIO') &&
                n.outputUrl,
            )
            const res = appendCanvasNodesToTracks(picked, currentTimeline)
            currentTimeline = res.nextTimeline
            if (res.vAdded + res.aAdded > 0) {
              const parts: string[] = []
              if (res.vAdded > 0) parts.push(`${res.vAdded} 个画面`)
              if (res.aAdded > 0) parts.push(`${res.aAdded} 段音频`)
              showToast(`已送入 ${parts.join(' + ')}`)
            }
            if (res.savePromise) {
              await res.savePromise.catch(() => {})
            }
          } else if (op.kind === 'import_all') {
            const res = importCanvasVisuals(currentTimeline)
            currentTimeline = res.nextTimeline
            if (res.savePromise) {
              await res.savePromise.catch(() => {})
            }
          } else if (op.kind === 'sync_durations') {
            syncDurationsToCanvas(currentTimeline)
          } else if (op.kind === 'seek' && op.sec != null) {
            const dur = computeTimelineDuration(currentTimeline)
            setPlayhead(Math.max(0, Math.min(dur, op.sec)))
          } else if (op.kind === 'export_mp4') {
            await handleExport('mp4', currentTimeline)
          } else if (op.kind === 'export_jianying') {
            await handleExport('jianying', currentTimeline)
          } else if (op.kind === 'export_srt') {
            await handleExport('srt', currentTimeline)
          }
        }
      })
  }, [
    pendingTimelineQueue,
    timelineOpen,
    activeEdit,
    baseTimeline,
    consumeTimelineQueue,
    appendCanvasNodesToTracks,
    importCanvasVisuals,
    syncDurationsToCanvas,
    handleExport,
    showToast,
  ])

  return (
    <AnimatePresence>
      {timelineOpen && (
        <motion.section
          ref={drawerRef}
          key="fc-timeline-drawer"
          className="fc-timeline-drawer"
          style={{ height: timelineHeight }}
          aria-label="剪辑台"
          tabIndex={-1}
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
            <div className="fc-tl-group">
              <span className="fc-tl-brand">
                <SculptTimelineIcon size={15} active />
                <span>剪辑台</span>
              </span>

              <span className="fc-hdr-sep" aria-hidden="true" />

              <button
                type="button"
                className="fc-tl-icon-btn"
                title="汇入画布关键帧、视频与音频（支持先选节点）"
                onClick={() => void importCanvasVisuals()}
              >
                <SculptPlusIcon size={14} />
              </button>
              {hasLinkedCanvasClips && (
                <button
                  type="button"
                  className="fc-tl-icon-btn"
                  title="将调整后的时长回写到画布视频节点"
                  onClick={() => syncDurationsToCanvas()}
                >
                  <ArrowUpRight size={14} strokeWidth={2} />
                </button>
              )}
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
                className="fc-tl-icon-btn"
                title="撤销剪辑操作 (Ctrl+Z)"
                disabled={!tlUndoStack.length}
                onClick={handleTimelineUndo}
              >
                <Undo2 size={13} />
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
                  isImageClip(activeVideoClip) ? (
                    <img
                      src={resolveMediaUrl(activeVideoClip.url)}
                      alt={activeVideoClip.title}
                      className="fc-tl-monitor-vid"
                    />
                  ) : (
                    <video
                      ref={videoRef}
                      src={resolveMediaUrl(activeVideoClip.url)}
                      muted={Boolean(videoTrack?.muted)}
                      playsInline
                      preload="metadata"
                      className="fc-tl-monitor-vid"
                    />
                  )
                ) : (
                  <span className="fc-tl-monitor-idle" aria-hidden="true" />
                )}
                {activeSubClip && (
                  <div className="fc-tl-sub-overlay">{activeSubClip.text || activeSubClip.title}</div>
                )}
              </div>
              {activeAudioByTrack.map((item) =>
                item.clip?.url ? (
                  <audio
                    key={item.trackId}
                    ref={(el) => {
                      if (el) audioRefs.current.set(item.trackId, el)
                      else audioRefs.current.delete(item.trackId)
                    }}
                    src={resolveMediaUrl(item.clip.url)}
                    preload="metadata"
                    style={{ display: 'none' }}
                  />
                ) : null,
              )}
            </div>

            <div className="fc-tl-tracks-scroll">
              <div
                className="fc-tl-tracks-inner"
                style={{ minWidth: Math.max(640, Math.round(totalDuration * pxPerSec) + 140) }}
              >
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
                      {tr.type === 'VIDEO' && (
                        <button
                          type="button"
                          className={`fc-tl-mute-btn ${tr.muted ? 'is-off' : ''}`}
                          title={tr.muted ? '开启原声' : '静音原声'}
                          onClick={() => {
                            const next = baseTimeline.tracks.map((x) =>
                              x.id === tr.id ? { ...x, muted: !x.muted } : x,
                            )
                            saveTimeline({ ...baseTimeline, tracks: next })
                          }}
                        >
                          {tr.muted ? <VolumeX size={11} /> : <Volume2 size={11} />}
                        </button>
                      )}
                      <button
                        type="button"
                        className={`fc-tl-mute-btn ${tr.muted || tr.hidden ? 'is-off' : ''}`}
                        onClick={() => {
                          const next = baseTimeline.tracks.map((x) =>
                            x.id === tr.id
                              ? tr.type === 'AUDIO'
                                ? { ...x, muted: !x.muted }
                                : { ...x, hidden: !x.hidden }
                              : x,
                          )
                          saveTimeline({ ...baseTimeline, tracks: next })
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
                            <span
                              className="fc-tl-clip-resize-left"
                              title="拖动裁切入点"
                              onMouseDown={(e) => handleClipResizeStart(tr, c, e)}
                            />
                            <span>
                              {c.text || c.title}
                              {tr.type !== 'SUBTITLE' ? ` · ${c.durationSec}s` : ''}
                            </span>
                            <span
                              className="fc-tl-clip-resize"
                              title="拖动调节时长"
                              onMouseDown={(e) => handleClipResizeEnd(tr, c, e)}
                            />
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
