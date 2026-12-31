import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  AlignHorizontalJustifyStart,
  ArrowUpRight,
  Copy,
  Eye,
  EyeOff,
  Loader2,
  Magnet,
  Pencil,
  Trash2,
  Undo2,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import { api } from '../../../api/client'
import { resolveMediaUrl } from '../../../lib/mediaUrl'
import { MEDIA_RATIOS, mediaAspect } from '../../workspace/mediaRatios'
import { getModelParamSpec } from '../../workspace/modelCatalog'
import { getNodeModality, getPrimaryTake } from '../../workspace/types'
import { useCanvasGraphStore } from '../stores/canvasGraphStore'
import { useCanvasUiStore } from '../stores/canvasUiStore'
import { useCanvasVaultStore } from '../stores/canvasVaultStore'
import type { FlowCanvasNode, TimelineClip, TimelineContent, TimelineTrack } from '../types'
import { getCachedVideoPoster, requestVideoPoster } from '../utils/videoPosterCache'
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
  } else if (!isImg && n.markInSec == null && n.markOutSec != null && n.markOutSec > 0) {
    trimIn = 0
    dur = Math.max(0.5, Math.min(fullDur, Number(n.markOutSec.toFixed(2))))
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

const TIMELINE_RATIOS = MEDIA_RATIOS.filter((r) =>
  ['16:9', '9:16', '1:1', '4:3', '3:4', '4:5', '21:9'].includes(r.value),
)

function normalizeAspectRatio(raw?: unknown): string {
  if (typeof raw !== 'string') return '16:9'
  const s = raw.trim()
  if (!s || s === 'auto') return '16:9'
  if (/^\d+(\.\d+)?:\d+(\.\d+)?$/.test(s)) return s
  return '16:9'
}

/** 从画布节点推断最匹配的画幅比例（优先节点参数比例，否则按 DOM 实测比例吸附至最接近预设） */
function inferNodeAspectRatio(node: FlowCanvasNode): string | null {
  const paramRatio = node.params?.ratio
  if (paramRatio && paramRatio !== 'auto' && /^\d+(\.\d+)?:\d+(\.\d+)?$/.test(paramRatio)) {
    return paramRatio
  }
  if (typeof document !== 'undefined') {
    const el = document.getElementById(`fcnode_${node.id}`)
    const vp = el?.querySelector<HTMLElement>('.fc-viewport')
    if (vp && vp.offsetWidth > 0 && vp.offsetHeight > 0) {
      const actual = vp.offsetWidth / vp.offsetHeight
      let best = TIMELINE_RATIOS[0].value
      let bestDiff = Infinity
      for (const preset of TIMELINE_RATIOS) {
        const diff = Math.abs(preset.w / preset.h - actual)
        if (diff < bestDiff) {
          bestDiff = diff
          best = preset.value
        }
      }
      return best
    }
  }
  return null
}

/** 将视频轨片段按时间顺序紧贴排列（消除重叠与黑场空隙） */
function packClipsSequentially(clips: TimelineClip[]): TimelineClip[] {
  const sorted = [...clips].sort((a, b) => a.startSec - b.startSec)
  let cursor = 0
  return sorted.map((c) => {
    const nextStart = Number(cursor.toFixed(2))
    cursor = nextStart + c.durationSec
    return nextStart === c.startSec ? c : { ...c, startSec: nextStart }
  })
}

/** 非波纹模式下的轻度防重叠解析：寻找距离 desiredStart 最近且不覆盖相邻片段的位置 */
function resolveNonOverlappingStart(
  clips: TimelineClip[],
  movedId: string,
  dur: number,
  desiredStart: number,
): number {
  const others = clips
    .filter((c) => c.id !== movedId)
    .sort((a, b) => a.startSec - b.startSec)
  const overlaps = (start: number) =>
    others.some((o) => start < o.startSec + o.durationSec - 0.01 && start + dur > o.startSec + 0.01)
  const clamped = Math.max(0, Number(desiredStart.toFixed(2)))
  if (!overlaps(clamped)) return clamped

  const candidates: number[] = [0]
  for (const o of others) {
    candidates.push(Number((o.startSec + o.durationSec).toFixed(2)))
    if (o.startSec - dur >= 0) {
      candidates.push(Number((o.startSec - dur).toFixed(2)))
    }
  }
  let best = clamped
  let bestDist = Infinity
  for (const cand of candidates) {
    if (cand < 0 || overlaps(cand)) continue
    const d = Math.abs(cand - clamped)
    if (d < bestDist) {
      bestDist = d
      best = cand
    }
  }
  if (bestDist < Infinity) return best
  const lastEnd = others.reduce((mx, o) => Math.max(mx, o.startSec + o.durationSec), 0)
  return Number(lastEnd.toFixed(2))
}

/** 轨道片段左侧首帧缩略图（复用全局限流 videoPosterCache，零额外视频解码器） */
const TimelineClipThumb = memo(function TimelineClipThumb({ clip }: { clip: TimelineClip }) {
  const url = clip.url || ''
  const isImg = isImageClip(clip)
  const resolved = useMemo(
    () => (url ? resolveMediaUrl(url, isImg ? { w: 160, kind: 'image' } : undefined) : ''),
    [url, isImg],
  )
  const [poster, setPoster] = useState<string | null>(() =>
    !isImg && resolved ? getCachedVideoPoster(resolved)?.posterUrl || null : null,
  )

  useEffect(() => {
    if (isImg || !resolved) return
    const cached = getCachedVideoPoster(resolved)
    if (cached?.posterUrl) {
      setPoster(cached.posterUrl)
      return
    }
    let cancelled = false
    void requestVideoPoster(resolved).then((entry) => {
      if (!cancelled && entry.posterUrl) setPoster(entry.posterUrl)
    })
    return () => {
      cancelled = true
    }
  }, [isImg, resolved])

  const src = isImg ? resolved : poster
  if (!src) return null
  return <img src={src} alt="" className="fc-tl-clip-thumb" loading="lazy" decoding="async" draggable={false} />
})

const DEFAULT_TRACKS: TimelineTrack[] = [
  { id: 'track-v1', type: 'VIDEO', name: '视频', muted: false, hidden: false, volume: 1, clips: [] },
  { id: 'track-a1', type: 'AUDIO', name: '配音', muted: false, hidden: false, volume: 1, clips: [] },
  { id: 'track-a2', type: 'AUDIO', name: '配乐', muted: false, hidden: false, volume: 0.65, clips: [] },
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
  const { projectId, materials, editNodes, createEditNode, updateVaultNode, deleteVaultNode } = useCanvasVaultStore(
    useShallow((s) => ({
      projectId: s.projectId,
      materials: s.materials,
      editNodes: s.editNodes,
      createEditNode: s.createEditNode,
      updateVaultNode: s.updateVaultNode,
      deleteVaultNode: s.deleteVaultNode,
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
  const [editingSubClip, setEditingSubClip] = useState<{ trackId: string; clipId: string } | null>(null)
  const [editingSubText, setEditingSubText] = useState('')
  const [subDraft, setSubDraft] = useState('')
  const [subEditorOpen, setSubEditorOpen] = useState(false)
  const [seqMenuOpen, setSeqMenuOpen] = useState(false)
  const [renamingEditId, setRenamingEditId] = useState<number | null>(null)
  const [renameDraft, setRenameDraft] = useState('')
  const [ratioMenuOpen, setRatioMenuOpen] = useState(false)
  const [exportMenuOpen, setExportMenuOpen] = useState(false)
  const [exporting, setExporting] = useState<string | null>(null)
  const [draftTracks, setDraftTracks] = useState<TimelineTrack[] | null>(null)
  const [tlUndoStack, setTlUndoStack] = useState<TimelineTrack[][]>([])
  const [monitorPaneSize, setMonitorPaneSize] = useState<{ w: number; h: number }>({ w: 280, h: 170 })

  const videoRef = useRef<HTMLVideoElement | null>(null)
  const audioRefs = useRef<Map<string, HTMLAudioElement>>(new Map())
  const rulerRef = useRef<HTMLDivElement | null>(null)
  const monitorPaneRef = useRef<HTMLDivElement | null>(null)
  const seqWrapRef = useRef<HTMLDivElement | null>(null)
  const ratioWrapRef = useRef<HTMLDivElement | null>(null)
  const exportWrapRef = useRef<HTMLDivElement | null>(null)
  const drawerRef = useRef<HTMLElement | null>(null)
  const pendingSaveRef = useRef<Promise<unknown> | null>(null)
  const lastRafRef = useRef<number | null>(null)
  const playheadRef = useRef(playhead)
  playheadRef.current = playhead
  const queueChainRef = useRef<Promise<void>>(Promise.resolve())
  const tlUndoStackRef = useRef<TimelineTrack[][]>([])
  const timelineActiveFocusRef = useRef(false)
  const creatingEditRef = useRef<number | null>(null)
  const activeDragCleanupRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    return () => {
      activeDragCleanupRef.current?.()
    }
  }, [])

  useEffect(() => {
    if (!timelineOpen) {
      activeDragCleanupRef.current?.()
      timelineActiveFocusRef.current = false
      setPlaying(false)
      setDraftTracks(null)
    }
  }, [timelineOpen])

  // 项目或时间轴工程切换时清空局部撤销栈，防止跨项目撤销覆写
  useEffect(() => {
    tlUndoStackRef.current = []
    setTlUndoStack([])
    setSelectedClip(null)
    setDraftTracks(null)
  }, [projectId, activeEdit?.id])

  // 跟踪剪辑台抽屉焦点归属（点在抽屉内置 true，点在抽屉外清除；点击删除按钮失焦到 body 仍保持隔离）
  useEffect(() => {
    if (!timelineOpen) return
    const onPointerDown = (e: PointerEvent) => {
      timelineActiveFocusRef.current = Boolean(
        drawerRef.current && e.target instanceof Node && drawerRef.current.contains(e.target),
      )
    }
    const onFocusIn = (e: FocusEvent) => {
      if (drawerRef.current && e.target instanceof Node && drawerRef.current.contains(e.target)) {
        timelineActiveFocusRef.current = true
      }
    }
    window.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('focusin', onFocusIn, true)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('focusin', onFocusIn, true)
    }
  }, [timelineOpen])

  useEffect(() => {
    if (!exportMenuOpen && !seqMenuOpen && !ratioMenuOpen) return
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node
      if (exportMenuOpen && exportWrapRef.current && !exportWrapRef.current.contains(target)) {
        setExportMenuOpen(false)
      }
      if (seqMenuOpen && seqWrapRef.current && !seqWrapRef.current.contains(target)) {
        setSeqMenuOpen(false)
        setRenamingEditId(null)
      }
      if (ratioMenuOpen && ratioWrapRef.current && !ratioWrapRef.current.contains(target)) {
        setRatioMenuOpen(false)
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setExportMenuOpen(false)
        setSeqMenuOpen(false)
        setRenamingEditId(null)
        setRatioMenuOpen(false)
      }
    }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [exportMenuOpen, seqMenuOpen, ratioMenuOpen])

  // 监视器外容器尺寸观测：确保任意画幅（16:9 / 9:16 / 1:1 / 4:5 / 21:9）最大化自适应呈现
  useEffect(() => {
    if (!timelineOpen) return
    const el = monitorPaneRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect
      if (r && r.width > 0 && r.height > 0) {
        setMonitorPaneSize({ w: Math.round(r.width), h: Math.round(r.height) })
      }
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [timelineOpen])

  useEffect(() => {
    if (!timelineOpen || activeEdit || !projectId) return
    if (creatingEditRef.current === projectId) return
    creatingEditRef.current = projectId
    const targetProjectId = projectId
    void createEditNode('序列 1')
      .then((created) => {
        if (created && useCanvasVaultStore.getState().projectId === targetProjectId) {
          setActiveEditId(created.id)
        }
      })
      .finally(() => {
        if (creatingEditRef.current === targetProjectId) {
          creatingEditRef.current = null
        }
      })
  }, [timelineOpen, activeEdit, projectId, createEditNode, setActiveEditId])

  const baseTimeline: TimelineContent = useMemo(() => {
    const raw = activeEdit?.content
    return {
      aspectRatio: normalizeAspectRatio(raw?.aspectRatio),
      fps: Number(raw?.fps) || 24,
      rippleMode: typeof raw?.rippleMode === 'boolean' ? raw.rippleMode : true,
      tracks: Array.isArray(raw?.tracks) && raw.tracks.length ? (raw.tracks as TimelineTrack[]) : DEFAULT_TRACKS,
    }
  }, [activeEdit])

  const rippleMode = baseTimeline.rippleMode !== false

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
        const nextStack = [...tlUndoStackRef.current.slice(-24), snapshot]
        tlUndoStackRef.current = nextStack
        setTlUndoStack(nextStack)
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
    const cur = tlUndoStackRef.current
    if (!cur.length) return
    const prev = cur[cur.length - 1]
    const nextStack = cur.slice(0, -1)
    tlUndoStackRef.current = nextStack
    setTlUndoStack(nextStack)
    setDraftTracks(null)
    saveTimeline({ ...baseTimeline, tracks: prev })
    showToast('已撤销剪辑台操作')
  }, [baseTimeline, saveTimeline, showToast])

  const handleDeleteClip = useCallback(() => {
    if (!selectedClip) return
    const nextTracks = baseTimeline.tracks.map((t) => {
      if (t.id !== selectedClip.trackId) return t
      const target = t.clips.find((c) => c.id === selectedClip.clipId)
      const remaining = t.clips.filter((c) => c.id !== selectedClip.clipId)
      if (!target || !rippleMode || t.type !== 'VIDEO') {
        return { ...t, clips: remaining }
      }
      // 波纹模式：删除镜头后将后续镜头平滑前移消除黑场空隙
      const shift = target.durationSec
      const shifted = remaining.map((c) =>
        c.startSec >= target.startSec + target.durationSec - 0.02
          ? { ...c, startSec: Number(Math.max(0, c.startSec - shift).toFixed(2)) }
          : c,
      )
      return { ...t, clips: shifted }
    })
    setSelectedClip(null)
    setEditingSubClip(null)
    saveTimeline({ ...baseTimeline, tracks: nextTracks }, { pushUndo: true })
  }, [selectedClip, baseTimeline, rippleMode, saveTimeline])

  const handleCloseVideoGaps = useCallback(() => {
    const nextTracks = baseTimeline.tracks.map((t) =>
      t.type === 'VIDEO' ? { ...t, clips: packClipsSequentially(t.clips) } : t,
    )
    saveTimeline({ ...baseTimeline, tracks: nextTracks }, { pushUndo: true })
    showToast('已紧贴消除镜头空隙')
  }, [baseTimeline, saveTimeline, showToast])

  const commitInlineSubtitle = useCallback(() => {
    if (!editingSubClip) return
    const clean = editingSubText.trim()
    const target = editingSubClip
    setEditingSubClip(null)
    if (!clean) return
    const nextTracks = baseTimeline.tracks.map((t) =>
      t.id === target.trackId
        ? {
            ...t,
            clips: t.clips.map((c) =>
              c.id === target.clipId ? { ...c, text: clean, title: clean.slice(0, 14) } : c,
            ),
          }
        : t,
    )
    saveTimeline({ ...baseTimeline, tracks: nextTracks }, { pushUndo: true })
  }, [editingSubClip, editingSubText, baseTimeline, saveTimeline])

  const handleCreateSequence = useCallback(async () => {
    const nextIdx = editNodes.length + 1
    const created = await createEditNode(`序列 ${nextIdx}`, {
      aspectRatio: baseTimeline.aspectRatio,
      fps: 24,
      rippleMode: true,
      tracks: structuredClone(DEFAULT_TRACKS),
    })
    if (created) {
      setActiveEditId(created.id)
      setPlayhead(0)
      setPlaying(false)
      setSeqMenuOpen(false)
      showToast(`已新建「${created.title}」`)
    }
  }, [editNodes.length, baseTimeline.aspectRatio, createEditNode, setActiveEditId, showToast])

  const handleDuplicateSequence = useCallback(
    async (src: (typeof editNodes)[number]) => {
      const contentCopy = structuredClone(
        (src.content as unknown as Record<string, unknown>) || {
          aspectRatio: '16:9',
          fps: 24,
          rippleMode: true,
          tracks: DEFAULT_TRACKS,
        },
      )
      const created = await createEditNode(`${src.title} 副本`, contentCopy)
      if (created) {
        setActiveEditId(created.id)
        setPlayhead(0)
        setPlaying(false)
        setSeqMenuOpen(false)
        showToast(`已复制「${created.title}」`)
      }
    },
    [createEditNode, setActiveEditId, showToast],
  )

  const handleDeleteSequence = useCallback(
    async (target: (typeof editNodes)[number]) => {
      if (editNodes.length <= 1) return
      const fallback = editNodes.find((e) => e.id !== target.id) ?? null
      const ok = await deleteVaultNode(target.id)
      if (ok) {
        if (activeEdit?.id === target.id && fallback) {
          setActiveEditId(fallback.id)
          setPlayhead(0)
          setPlaying(false)
        }
        showToast(`已删除「${target.title}」`)
      }
    },
    [editNodes, activeEdit?.id, deleteVaultNode, setActiveEditId, showToast],
  )

  const commitSequenceRename = useCallback(async () => {
    if (renamingEditId == null) return
    const id = renamingEditId
    const clean = renameDraft.trim()
    setRenamingEditId(null)
    if (!clean) return
    await updateVaultNode(id, { title: clean })
  }, [renamingEditId, renameDraft, updateVaultNode])

  // 局部快捷键隔离：剪辑台打开且焦在抽屉内 / 有选中片段 / 最近交互在抽屉内时拦截 Ctrl+Z/Ctrl+Shift+Z/Ctrl+Y/Delete/Backspace
  useEffect(() => {
    if (!timelineOpen) return
    const onKey = (e: KeyboardEvent) => {
      const active = document.activeElement
      const target = e.target as HTMLElement | null
      if (
        active?.closest('input, textarea, select, [contenteditable]') ||
        target?.closest('input, textarea, select, [contenteditable]')
      ) {
        return
      }
      const inDrawer = Boolean(
        (drawerRef.current && active && drawerRef.current.contains(active)) ||
        (drawerRef.current && target && drawerRef.current.contains(target)) ||
        selectedClip ||
        timelineActiveFocusRef.current,
      )
      if (!inDrawer) return

      const key = e.key.toLowerCase()
      if ((e.ctrlKey || e.metaKey) && (key === 'z' || key === 'y')) {
        e.preventDefault()
        e.stopPropagation()
        if (key === 'z' && !e.shiftKey) {
          handleTimelineUndo()
        }
        return
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault()
        e.stopPropagation()
        if (selectedClip) {
          handleDeleteClip()
        }
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [timelineOpen, selectedClip, handleTimelineUndo, handleDeleteClip])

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
        volume: typeof t.volume === 'number' ? Math.max(0, Math.min(1, t.volume)) : 1,
        clip: t.clips.find((c) => Boolean(c.url) && playhead >= c.startSec && playhead < c.startSec + c.durationSec) ?? null,
      }))
  }, [timeline, playhead])

  const hasVideoGaps = useMemo(() => {
    if (!videoTrack || videoTrack.clips.length === 0) return false
    const sorted = [...videoTrack.clips].sort((a, b) => a.startSec - b.startSec)
    let cursor = 0
    for (const c of sorted) {
      if (c.startSec - cursor > 0.08) return true
      cursor = c.startSec + c.durationSec
    }
    return false
  }, [videoTrack])

  // 按序列真实画幅比例自适应监视器像素尺寸（竖屏 9:16 撑满高度，横屏 16:9 / 21:9 撑满宽度）
  const monitorBoxStyle = useMemo(() => {
    const aspect = Math.max(0.4, Math.min(2.6, mediaAspect(timeline.aspectRatio)))
    const maxW = Math.max(120, monitorPaneSize.w - 24)
    const maxH = Math.max(96, monitorPaneSize.h - 20)
    let w = maxW
    let h = w / aspect
    if (h > maxH) {
      h = maxH
      w = h * aspect
    }
    return { width: Math.round(w), height: Math.round(h) }
  }, [timeline.aspectRatio, monitorPaneSize])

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
      const next = playheadRef.current + dt
      if (next >= totalDuration) {
        playheadRef.current = 0
        setPlayhead(0)
        setPlaying(false)
        return
      }
      const rounded = Number(next.toFixed(3))
      playheadRef.current = rounded
      setPlayhead(rounded)
      rafId = window.requestAnimationFrame(tick)
    }
    rafId = window.requestAnimationFrame(tick)
    return () => {
      window.cancelAnimationFrame(rafId)
      lastRafRef.current = null
    }
  }, [playing, totalDuration])

  // 视频预览器同步（0.15s 高精度阈值 + 真实视频轨静音与音量状态）
  useEffect(() => {
    const v = videoRef.current
    if (!v || !activeVideoClip || isImageClip(activeVideoClip)) return
    const localOffset = Math.max(0, playhead - activeVideoClip.startSec + (activeVideoClip.trimIn || 0))
    if (Math.abs(v.currentTime - localOffset) > 0.15) {
      v.currentTime = localOffset
    }
    const vVol = typeof videoTrack?.volume === 'number' ? Math.max(0, Math.min(1, videoTrack.volume)) : 1
    v.muted = Boolean(videoTrack?.muted) || vVol <= 0.001
    v.volume = vVol
    if (playing && v.paused) void v.play().catch(() => {})
    if (!playing && !v.paused) v.pause()
  }, [activeVideoClip, playhead, playing, videoTrack?.muted, videoTrack?.volume])

  // 同步多条音轨播放（0.15s 高精度阈值 + 实时轨道音量）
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
      el.volume = item.volume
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

      // 空视频轨首次送入素材时，自动继承首个视觉素材的真实画幅比例（告别强制 16:9）
      const wasEmptyVisualTrack = Boolean(vTrack && vTrack.clips.length === 0)
      const inferredAspect =
        wasEmptyVisualTrack && visuals.length > 0 ? inferNodeAspectRatio(visuals[0]) : null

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
      const nextTimeline: TimelineContent = {
        ...targetTimeline,
        ...(inferredAspect ? { aspectRatio: inferredAspect } : {}),
        tracks: nextTracks,
      }
      const savePromise = saveTimeline(nextTimeline, { pushUndo: true, prevTracks: targetTimeline.tracks })
      return { vAdded: addedV.length, aAdded: aAddedCount, nextTimeline, savePromise }
    },
    [baseTimeline, saveTimeline],
  )

  const handleResize = (e: React.MouseEvent) => {
    e.preventDefault()
    activeDragCleanupRef.current?.()
    const startY = e.clientY
    const startH = timelineHeight
    const onMove = (ev: MouseEvent) => setTimelineHeight(startH + (startY - ev.clientY))
    const cleanup = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      window.removeEventListener('blur', onUp)
      if (activeDragCleanupRef.current === cleanup) activeDragCleanupRef.current = null
    }
    const onUp = () => {
      cleanup()
    }
    activeDragCleanupRef.current = cleanup
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    window.addEventListener('blur', onUp)
  }

  const scrubRuler = (clientX: number) => {
    const el = rulerRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const sec = Number(Math.max(0, (clientX - rect.left) / pxPerSec).toFixed(2))
    playheadRef.current = sec
    setPlayhead(sec)
  }

  const handleRulerMouseDown = (e: React.MouseEvent) => {
    e.preventDefault()
    activeDragCleanupRef.current?.()
    scrubRuler(e.clientX)
    const onMove = (ev: MouseEvent) => scrubRuler(ev.clientX)
    const cleanup = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      window.removeEventListener('blur', onUp)
      if (activeDragCleanupRef.current === cleanup) activeDragCleanupRef.current = null
    }
    const onUp = () => {
      cleanup()
    }
    activeDragCleanupRef.current = cleanup
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    window.addEventListener('blur', onUp)
  }

  const handleClipDragStart = (track: TimelineTrack, clip: TimelineClip, e: React.MouseEvent) => {
    e.stopPropagation()
    e.preventDefault()
    activeDragCleanupRef.current?.()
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
      latestTracks = prevTracks.map((t) => {
        if (t.id !== track.id) return t
        if (track.type === 'VIDEO' && rippleMode) {
          // 波纹模式：按拖拽中点智能排序并紧贴重排，零重叠零黑场
          const draggedCenter = rounded + clip.durationSec / 2
          const reordered = [...t.clips].sort((a, b) => {
            const ca = a.id === clip.id ? draggedCenter : a.startSec + a.durationSec / 2
            const cb = b.id === clip.id ? draggedCenter : b.startSec + b.durationSec / 2
            return ca - cb
          })
          return { ...t, clips: packClipsSequentially(reordered) }
        }
        if (track.type === 'VIDEO') {
          const safeStart = resolveNonOverlappingStart(t.clips, clip.id, clip.durationSec, rounded)
          return { ...t, clips: t.clips.map((c) => (c.id === clip.id ? { ...c, startSec: safeStart } : c)) }
        }
        return { ...t, clips: t.clips.map((c) => (c.id === clip.id ? { ...c, startSec: rounded } : c)) }
      })
      setDraftTracks(latestTracks)
    }
    const cleanup = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      window.removeEventListener('blur', onUp)
      if (activeDragCleanupRef.current === cleanup) activeDragCleanupRef.current = null
    }
    const onUp = () => {
      cleanup()
      if (latestTracks) {
        saveTimeline({ ...baseTimeline, tracks: latestTracks }, { pushUndo: true, prevTracks })
        setDraftTracks(null)
      }
    }
    activeDragCleanupRef.current = cleanup
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    window.addEventListener('blur', onUp)
  }

  // 右边缘裁切/拉长（音视频受物理总时长约束；图片可自由设 0.5–30s；mouseup 单次落盘）
  const handleClipResizeEnd = (track: TimelineTrack, clip: TimelineClip, e: React.MouseEvent) => {
    e.stopPropagation()
    e.preventDefault()
    activeDragCleanupRef.current?.()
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
      let nextDur = Math.max(
        0.5,
        Math.min(maxDur, Number((origDur + (ev.clientX - startX) / pxPerSec).toFixed(2))),
      )
      if (track.type === 'VIDEO' && !rippleMode) {
        const nextNeighbor = track.clips
          .filter((c) => c.id !== clip.id && c.startSec >= clip.startSec + origDur - 0.02)
          .sort((a, b) => a.startSec - b.startSec)[0]
        if (nextNeighbor) {
          nextDur = Math.min(nextDur, Math.max(0.5, Number((nextNeighbor.startSec - clip.startSec).toFixed(2))))
        }
      }
      const deltaDur = Number((nextDur - origDur).toFixed(2))
      latestTracks = prevTracks.map((t) => {
        if (t.id !== track.id) return t
        return {
          ...t,
          clips: t.clips.map((c) => {
            if (c.id === clip.id) {
              return { ...c, durationSec: nextDur, trimOut: Number((c.trimIn + nextDur).toFixed(2)) }
            }
            if (track.type === 'VIDEO' && rippleMode && c.startSec >= clip.startSec + origDur - 0.02) {
              return { ...c, startSec: Number(Math.max(0, c.startSec + deltaDur).toFixed(2)) }
            }
            return c
          }),
        }
      })
      setDraftTracks(latestTracks)
    }
    const cleanup = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      window.removeEventListener('blur', onUp)
      if (activeDragCleanupRef.current === cleanup) activeDragCleanupRef.current = null
    }
    const onUp = () => {
      cleanup()
      if (latestTracks) {
        saveTimeline({ ...baseTimeline, tracks: latestTracks }, { pushUndo: true, prevTracks })
        setDraftTracks(null)
      }
    }
    activeDragCleanupRef.current = cleanup
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    window.addEventListener('blur', onUp)
  }

  // 左边缘 trimIn 裁切（mouseup 单次落盘）
  const handleClipResizeStart = (track: TimelineTrack, clip: TimelineClip, e: React.MouseEvent) => {
    e.stopPropagation()
    e.preventDefault()
    activeDragCleanupRef.current?.()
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
      latestTracks = prevTracks.map((t) => {
        if (t.id !== track.id) return t
        const updated = t.clips.map((c) =>
          c.id === clip.id
            ? { ...c, startSec: nextStart, durationSec: nextDur, trimIn: nextTrimIn, trimOut: Number((nextTrimIn + nextDur).toFixed(2)) }
            : c,
        )
        return {
          ...t,
          clips: track.type === 'VIDEO' && rippleMode ? packClipsSequentially(updated) : updated,
        }
      })
      setDraftTracks(latestTracks)
    }
    const cleanup = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      window.removeEventListener('blur', onUp)
      if (activeDragCleanupRef.current === cleanup) activeDragCleanupRef.current = null
    }
    const onUp = () => {
      cleanup()
      if (latestTracks) {
        saveTimeline({ ...baseTimeline, tracks: latestTracks }, { pushUndo: true, prevTracks })
        setDraftTracks(null)
      }
    }
    activeDragCleanupRef.current = cleanup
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
        const seqLabel = editNodes.length > 1 && activeEdit?.title ? `「${activeEdit.title}」` : ''
        showToast(`已汇入${seqLabel} ${parts.join(' + ')}`)
      }
      return res
    },
    [appendCanvasNodesToTracks, baseTimeline, editNodes.length, activeEdit?.title, showToast],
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
          { id: `track-a-${Date.now()}`, type: 'AUDIO', name: `音轨 ${audioCount + 1}`, muted: false, hidden: false, volume: 0.85, clips: [] },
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
    async (kind: 'canvas' | 'mp4' | 'jianying' | 'srt', overrideTimeline?: TimelineContent) => {
      setExportMenuOpen(false)
      if (!projectId || !activeEdit) return
      // 导出前等待最新剪辑变更落盘，避免导出旧版本或空工程
      while (pendingSaveRef.current) {
        const pending = pendingSaveRef.current
        await pending.catch(() => {})
        if (pendingSaveRef.current === pending) break
      }
      const effectiveTimeline = overrideTimeline ?? baseTimeline
      if (kind === 'canvas') {
        setExporting('canvas')
        try {
          const data = await api<{
            fileRef: string
            url: string
            title: string
            aspectRatio?: string
            durationSec?: number
          }>(`/api/workshop/projects/${projectId}/workspace/edits/${activeEdit.id}/render-to-canvas`, {
            method: 'POST',
          })
          if (!data?.url || !data?.fileRef) {
            throw new Error('成片落盘结果为空')
          }
          const g = useCanvasGraphStore.getState()
          const newId = g.addEphemeralSourceNode({
            title: data.title || `${activeEdit.title} · 成片`,
            kind: 'VIDEO',
            fileRef: data.fileRef,
            url: data.url,
          })
          g.updateNode(
            newId,
            {
              mediaDurationSec: data.durationSec || undefined,
              params: {
                model: '',
                resolution: '',
                prompt: '',
                cost: 0,
                ratio: data.aspectRatio || effectiveTimeline.aspectRatio,
              },
            },
            { skipUndo: true },
          )
          g.setSelectedIds([newId])
          g.requestCamera({ kind: 'focus', nodeIds: [newId] })
          showToast('成片已落回画布')
        } catch (e: any) {
          showToast(e?.message || '成片落回画布失败')
        } finally {
          setExporting(null)
        }
        return
      }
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
              const seqLabel = editNodes.length > 1 && activeEdit?.title ? `「${activeEdit.title}」` : ''
              showToast(`已送入${seqLabel} ${parts.join(' + ')}`)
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
            const nextPos = Math.max(0, Math.min(dur, op.sec))
            playheadRef.current = nextPos
            setPlayhead(nextPos)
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
          data-timeline-drawer="1"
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
              {/* 多序列切换器：同一画布可并行剪辑多条不同画幅/版本的视频 */}
              <div ref={seqWrapRef} className="fc-tl-pop-wrap">
                <button
                  type="button"
                  className={`fc-tl-seq-btn ${seqMenuOpen ? 'is-open' : ''}`}
                  aria-expanded={seqMenuOpen}
                  title="切换或新建剪辑序列"
                  onClick={() => {
                    setRatioMenuOpen(false)
                    setExportMenuOpen(false)
                    setSeqMenuOpen((v) => !v)
                  }}
                >
                  <SculptTimelineIcon size={14} active />
                  <span className="fc-tl-seq-title">{activeEdit?.title || '序列 1'}</span>
                  {editNodes.length > 1 && (
                    <span className="fc-tl-seq-cnt tabular">{editNodes.length}</span>
                  )}
                  <SculptChevronIcon size={10} dir={seqMenuOpen ? 'up' : 'down'} />
                </button>

                <AnimatePresence>
                  {seqMenuOpen && (
                    <motion.div
                      className="fc-tl-pop is-left is-seq"
                      initial={{ opacity: 0, y: 6, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 4, scale: 0.97 }}
                      transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
                    >
                      <div className="fc-tl-seq-list">
                        {editNodes.map((ed) => {
                          const isCur = ed.id === activeEdit?.id
                          const isRenaming = renamingEditId === ed.id
                          const edRatio = normalizeAspectRatio((ed.content as Record<string, unknown> | undefined)?.aspectRatio)
                          return (
                            <div
                              key={ed.id}
                              className={`fc-tl-seq-row ${isCur ? 'is-active' : ''}`}
                              onClick={() => {
                                if (isRenaming) return
                                setActiveEditId(ed.id)
                                setPlayhead(0)
                                setPlaying(false)
                                setSeqMenuOpen(false)
                              }}
                            >
                              {isRenaming ? (
                                <input
                                  className="fc-tl-seq-input"
                                  autoFocus
                                  value={renameDraft}
                                  onClick={(e) => e.stopPropagation()}
                                  onChange={(e) => setRenameDraft(e.target.value)}
                                  onBlur={() => void commitSequenceRename()}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') void commitSequenceRename()
                                    if (e.key === 'Escape') {
                                      e.stopPropagation()
                                      setRenamingEditId(null)
                                    }
                                  }}
                                />
                              ) : (
                                <>
                                  <span className="fc-tl-seq-row-name">{ed.title}</span>
                                  <span className="fc-tl-seq-ratio tabular">{edRatio}</span>
                                  <span className="fc-tl-seq-acts" onClick={(e) => e.stopPropagation()}>
                                    <button
                                      type="button"
                                      className="fc-tl-seq-act"
                                      title="重命名"
                                      onClick={() => {
                                        setRenamingEditId(ed.id)
                                        setRenameDraft(ed.title)
                                      }}
                                    >
                                      <Pencil size={11} />
                                    </button>
                                    <button
                                      type="button"
                                      className="fc-tl-seq-act"
                                      title="复制副本（做 A/B 剪辑版）"
                                      onClick={() => void handleDuplicateSequence(ed)}
                                    >
                                      <Copy size={11} />
                                    </button>
                                    {editNodes.length > 1 && (
                                      <button
                                        type="button"
                                        className="fc-tl-seq-act is-danger"
                                        title="删除序列"
                                        onClick={() => void handleDeleteSequence(ed)}
                                      >
                                        <Trash2 size={11} />
                                      </button>
                                    )}
                                  </span>
                                </>
                              )}
                            </div>
                          )
                        })}
                      </div>
                      <div className="fc-ctx-sep" />
                      <button
                        type="button"
                        className="fc-ctx-item"
                        onClick={() => void handleCreateSequence()}
                      >
                        <span className="fc-ctx-left">
                          <SculptPlusIcon size={13} />
                          <span>新建序列</span>
                        </span>
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* 序列画幅比例切换器（同步监视器与导出尺寸） */}
              <div ref={ratioWrapRef} className="fc-tl-pop-wrap">
                <button
                  type="button"
                  className={`fc-tl-ratio-btn tabular ${ratioMenuOpen ? 'is-open' : ''}`}
                  aria-expanded={ratioMenuOpen}
                  title="切换序列画幅比例"
                  onClick={() => {
                    setSeqMenuOpen(false)
                    setExportMenuOpen(false)
                    setRatioMenuOpen((v) => !v)
                  }}
                >
                  <span>{timeline.aspectRatio}</span>
                </button>

                <AnimatePresence>
                  {ratioMenuOpen && (
                    <motion.div
                      className="fc-tl-pop is-left is-ratio"
                      initial={{ opacity: 0, y: 6, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 4, scale: 0.97 }}
                      transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
                    >
                      <div className="fc-tl-ratio-grid">
                        {TIMELINE_RATIOS.map((r) => {
                          const on = timeline.aspectRatio === r.value
                          const k = Math.min(20 / r.w, 14 / r.h)
                          return (
                            <button
                              key={r.value}
                              type="button"
                              className={`fc-msp-ratio-card ${on ? 'is-on' : ''}`}
                              onClick={() => {
                                saveTimeline({ ...baseTimeline, aspectRatio: r.value })
                                setRatioMenuOpen(false)
                              }}
                            >
                              <span
                                className="fc-ratio-glyph"
                                style={{ width: Math.round(r.w * k), height: Math.round(r.h * k) }}
                              />
                              <span className="fc-msp-ratio-text tabular">{r.label}</span>
                            </button>
                          )
                        })}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              <span className="fc-hdr-sep" aria-hidden="true" />

              <button
                type="button"
                className="fc-tl-icon-btn"
                title="汇入画布关键帧、视频与音频（支持先选节点）"
                onClick={() => void importCanvasVisuals()}
              >
                <SculptPlusIcon size={14} />
              </button>
              <button
                type="button"
                className={`fc-tl-icon-btn ${rippleMode ? 'is-on' : ''}`}
                title={rippleMode ? '波纹贴合：已开启（删除/拖拽自动紧贴无黑场）' : '波纹贴合：已关闭（自由定位，保留空隙）'}
                aria-pressed={rippleMode}
                onClick={() => {
                  const next = !rippleMode
                  saveTimeline({ ...baseTimeline, rippleMode: next })
                  showToast(next ? '已开启波纹贴合' : '已切换为自由定位（保留空隙）')
                }}
              >
                <Magnet size={13} strokeWidth={2} />
              </button>
              {!rippleMode && hasVideoGaps && (
                <button
                  type="button"
                  className="fc-tl-icon-btn"
                  title="紧贴消除视频轨空隙"
                  onClick={handleCloseVideoGaps}
                >
                  <AlignHorizontalJustifyStart size={13} strokeWidth={2} />
                </button>
              )}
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
                title="加字幕（双击已有字幕条可直接改字）"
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
                title={rippleMode ? '波纹删除片段 (Delete)' : '删除片段并保留空隙 (Delete)'}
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
                      <button type="button" role="menuitem" className="fc-ctx-item" onClick={() => void handleExport('canvas')}>
                        <span>生成画布视频卡</span>
                      </button>
                      <div className="fc-ctx-sep" />
                      <button type="button" role="menuitem" className="fc-ctx-item" onClick={() => void handleExport('mp4')}>
                        <span>下载 MP4 成片</span>
                      </button>
                      <button type="button" role="menuitem" className="fc-ctx-item" onClick={() => void handleExport('jianying')}>
                        <span>导出剪映草稿</span>
                      </button>
                      <button type="button" role="menuitem" className="fc-ctx-item" onClick={() => void handleExport('srt')}>
                        <span>导出 SRT 字幕</span>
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

          {/* 主体：左自适应比例监视器 + 右多轨区 */}
          <div className="fc-tl-main">
            <div ref={monitorPaneRef} className="fc-tl-monitor-pane">
              <div className="fc-tl-monitor" style={monitorBoxStyle}>
                {activeVideoClip?.url ? (
                  isImageClip(activeVideoClip) ? (
                    <img
                      src={resolveMediaUrl(activeVideoClip.url)}
                      alt={activeVideoClip.title}
                      className="fc-tl-monitor-vid"
                    />
                  ) : (
                    <video
                      key={activeVideoClip.id}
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
                    key={item.clip.id}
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

                {timeline.tracks.map((tr) => {
                  const trackVol = typeof tr.volume === 'number' ? Math.max(0, Math.min(1, tr.volume)) : 1
                  return (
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

                        {(tr.type === 'VIDEO' || tr.type === 'AUDIO') && (
                          <input
                            type="range"
                            className={`fc-dark-slider fc-tl-vol-slider ${tr.muted ? 'is-muted' : ''}`}
                            min={0}
                            max={1}
                            step={0.05}
                            value={tr.muted ? 0 : trackVol}
                            title={`音量 ${Math.round((tr.muted ? 0 : trackVol) * 100)}%`}
                            aria-label={`${tr.name} 音量`}
                            onChange={(e) => {
                              const vol = Number(e.target.value)
                              const next = baseTimeline.tracks.map((x) =>
                                x.id === tr.id ? { ...x, volume: vol, muted: vol <= 0.001 } : x,
                              )
                              setDraftTracks(next)
                            }}
                            onMouseUp={(e) => {
                              const vol = Number((e.currentTarget as HTMLInputElement).value)
                              const next = baseTimeline.tracks.map((x) =>
                                x.id === tr.id ? { ...x, volume: vol, muted: vol <= 0.001 } : x,
                              )
                              setDraftTracks(null)
                              saveTimeline({ ...baseTimeline, tracks: next })
                            }}
                          />
                        )}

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
                          const isEditingSub =
                            tr.type === 'SUBTITLE' &&
                            editingSubClip?.trackId === tr.id &&
                            editingSubClip.clipId === c.id
                          const clipPxW = Math.max(28, c.durationSec * pxPerSec - 2)
                          return (
                            <div
                              key={c.id}
                              className={`fc-tl-clip is-${tr.type.toLowerCase()} ${isSel ? 'is-selected' : ''}`}
                              style={{
                                left: c.startSec * pxPerSec,
                                width: clipPxW,
                              }}
                              onMouseDown={(e) => {
                                if (isEditingSub) return
                                handleClipDragStart(tr, c, e)
                              }}
                              onDoubleClick={(e) => {
                                if (tr.type !== 'SUBTITLE') return
                                e.stopPropagation()
                                setSelectedClip({ trackId: tr.id, clipId: c.id })
                                setEditingSubClip({ trackId: tr.id, clipId: c.id })
                                setEditingSubText(c.text || c.title || '')
                              }}
                            >
                              <span
                                className="fc-tl-clip-resize-left"
                                title="拖动裁切入点"
                                onMouseDown={(e) => handleClipResizeStart(tr, c, e)}
                              />
                              {tr.type === 'VIDEO' && clipPxW >= 54 && <TimelineClipThumb clip={c} />}
                              {isEditingSub ? (
                                <input
                                  className="fc-tl-sub-inline-input"
                                  autoFocus
                                  value={editingSubText}
                                  onMouseDown={(e) => e.stopPropagation()}
                                  onClick={(e) => e.stopPropagation()}
                                  onChange={(e) => setEditingSubText(e.target.value)}
                                  onBlur={commitInlineSubtitle}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault()
                                      commitInlineSubtitle()
                                    } else if (e.key === 'Escape') {
                                      e.stopPropagation()
                                      setEditingSubClip(null)
                                    }
                                  }}
                                />
                              ) : (
                                <span className="fc-tl-clip-label">
                                  {c.text || c.title}
                                  {tr.type !== 'SUBTITLE' ? ` · ${c.durationSec}s` : ''}
                                </span>
                              )}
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
                  )
                })}
              </div>
            </div>
          </div>
        </motion.section>
      )}
    </AnimatePresence>
  )
}
