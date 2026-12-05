import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useQueries, useQuery } from '@tanstack/react-query'
import {
  AlertCircle,
  Clapperboard,
  Download,
  Film,
  Loader2,
  Magnet,
  Mic,
  Music,
  Pause,
  Play,
  Scissors,
  SkipBack,
  Subtitles,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { api } from '../../api/client'
import './episode-timeline.css'

/* ============================ Types ============================ */

export interface TimelineShot {
  id: number
  sortOrder: number
  title?: string | null
  description?: string | null
  status: string
  finalOutputId?: number | null
  durationSec?: number | null
  dialogue?: string | null
  narration?: string | null
  bgm?: string | null
  soundEffect?: string | null
}

interface ShotOutput {
  id: number
  shotId: number
  type: string
  fileRef: string
  status?: string
}

interface VoiceItem {
  shotId: number
  shotTitle?: string | null
  text?: string | null
  durationSec?: number | null
  url?: string | null
}

interface SubtitleTrack {
  id: number
  fileRef?: string | null
  version?: number | null
  createdAt?: string | null
}

interface Cue {
  startMs: number
  endMs: number
  text: string
}

interface Clip {
  shot: TimelineShot
  video?: ShotOutput
  src: number
  inPoint: number
  outPoint: number
  duration: number
  start: number
  placeholder: boolean
}

export interface EpisodeTimelineProps {
  eid: string
  shots: TimelineShot[]
  episodeName: string
  aspectRatio?: '16:9' | '9:16'
  onClose: () => void
  onJumpShot?: (shotId: number) => void
  onOpenVoicePanel?: () => void
}

/* ============================ Constants ============================ */

const PAD = 14
const RULER_H = 26
const DEFAULT_CLIP_SEC = 4
const MIN_CLIP_SEC = 0.3
const FRAME_SEC = 1 / 25

/* ============================ Helpers ============================ */

function assetUrl(fileRef?: string | null): string | undefined {
  if (!fileRef) return undefined
  if (/^https?:\/\//.test(fileRef)) return fileRef
  if (/^mock:\/\//.test(fileRef)) return fileRef
  return '/api/files/' + fileRef
}

function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v))
}

function pad2(n: number) {
  return String(n).padStart(2, '0')
}

function fmtClock(sec: number) {
  const s = Math.max(0, Math.round(sec))
  return `${pad2(Math.floor(s / 60))}:${pad2(s % 60)}`
}

function fmtPrecise(sec: number) {
  const v = Math.max(0, sec)
  const m = Math.floor(v / 60)
  const s = Math.floor(v % 60)
  const d = Math.floor((v - Math.floor(v)) * 10)
  return `${pad2(m)}:${pad2(s)}.${d}`
}

function parseSrt(raw: string): Cue[] {
  const cues: Cue[] = []
  const blocks = raw.replace(/\r/g, '').split(/\n{2,}/)
  const timeRe =
    /(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})\s*-->\s*(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})/
  for (const block of blocks) {
    const lines = block.split('\n').filter((l) => l.trim())
    if (!lines.length) continue
    const timeLine = lines.find((l) => l.includes('-->'))
    if (!timeLine) continue
    const m = timeLine.match(timeRe)
    if (!m) continue
    const start =
      Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4].padEnd(3, '0')) / 1000
    const end =
      Number(m[5]) * 3600 + Number(m[6]) * 60 + Number(m[7]) + Number(m[8].padEnd(3, '0')) / 1000
    const text = lines
      .slice(lines.indexOf(timeLine) + 1)
      .join(' ')
      .trim()
    if (!text) continue
    cues.push({ startMs: Math.round(start * 1000), endMs: Math.round(end * 1000), text })
  }
  return cues
}

/** 逐个探测成片视频的真实时长（loadedmetadata），拿不到时回退分镜时长 */
function useMediaDurations(items: { id: number; url?: string }[]) {
  const [durations, setDurations] = useState<Record<number, number>>({})
  const key = items.map((i) => `${i.id}:${i.url || ''}`).join('|')

  useEffect(() => {
    const videos: HTMLVideoElement[] = []
    for (const item of items) {
      if (!item.url) continue
      const v = document.createElement('video')
      v.preload = 'metadata'
      v.muted = true
      v.src = item.url
      v.onloadedmetadata = () => {
        const d = Number.isFinite(v.duration) ? v.duration : 0
        if (d > 0.1) {
          setDurations((prev) => (prev[item.id] ? prev : { ...prev, [item.id]: d }))
        }
      }
      videos.push(v)
    }
    return () => {
      videos.forEach((v) => {
        v.onloadedmetadata = null
        v.removeAttribute('src')
        v.load()
      })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  return durations
}

/* ============================ Component ============================ */

export default function EpisodeTimeline({
  eid,
  shots,
  episodeName,
  aspectRatio = '16:9',
  onClose,
  onJumpShot,
  onOpenVoicePanel,
}: EpisodeTimelineProps) {
  /* ---------- 分镜与产出 ---------- */
  const sortedShots = useMemo(
    () => [...shots].sort((a, b) => a.sortOrder - b.sortOrder),
    [shots],
  )

  const { data: outputs } = useQueries({
    queries: sortedShots.map((s) => ({
      queryKey: ['tl-shot-outputs', s.id],
      queryFn: () =>
        api<ShotOutput[] | { items?: ShotOutput[]; data?: ShotOutput[] }>(
          '/api/workshop/shots/' + s.id + '/outputs',
        ),
      enabled: !!s.id,
      staleTime: 10_000,
    })),
    combine: (results) => {
      const map: Record<number, ShotOutput[]> = {}
      results.forEach((r, i) => {
        const data = r.data
        if (!data) return
        const list = Array.isArray(data) ? data : data.items || data.data || []
        map[sortedShots[i].id] = list
      })
      return { data: map }
    },
  }) as { data?: Record<number, ShotOutput[]> }

  const videoById = useMemo(() => {
    const map: Record<number, ShotOutput | undefined> = {}
    const outputMap = outputs || {}
    for (const s of sortedShots) {
      const outs = outputMap[s.id] || []
      let video = s.finalOutputId
        ? outs.find((o) => o.id === s.finalOutputId && o.type === 'VIDEO')
        : undefined
      if (!video) video = outs.find((o) => o.type === 'VIDEO' && o.status === 'FINAL')
      if (!video) video = outs.find((o) => o.type === 'VIDEO')
      map[s.id] = video?.fileRef ? video : undefined
    }
    return map
  }, [sortedShots, outputs])

  const durations = useMediaDurations(
    sortedShots.map((s) => ({ id: s.id, url: assetUrl(videoById[s.id]?.fileRef) })),
  )

  /* ---------- 配音与字幕 ---------- */
  const { data: voiceItems = [] } = useQuery({
    queryKey: ['tl-voice-over', eid],
    queryFn: () => api<VoiceItem[]>('/api/workshop/episodes/' + eid + '/voice-over'),
    staleTime: 30_000,
  })

  const { data: subtitleTracks = [] } = useQuery({
    queryKey: ['tl-subtitles', eid],
    queryFn: () => api<SubtitleTrack[]>('/api/workshop/episodes/' + eid + '/subtitles'),
    staleTime: 30_000,
  })

  const latestTrack = useMemo(() => {
    const list = [...(subtitleTracks || [])]
    list.sort((a, b) => (b.version ?? 0) - (a.version ?? 0))
    return list[0]
  }, [subtitleTracks])

  const { data: srtCues } = useQuery({
    queryKey: ['tl-srt', eid, latestTrack?.id],
    enabled: !!latestTrack?.fileRef,
    staleTime: 60_000,
    queryFn: async () => {
      const token = localStorage.getItem('token')
      const res = await fetch('/api/files/' + latestTrack!.fileRef, {
        headers: token ? { Authorization: 'Bearer ' + token } : {},
      })
      if (!res.ok) throw new Error('字幕读取失败')
      return parseSrt(await res.text())
    },
  })

  const voiceByShot = useMemo(() => {
    const map: Record<number, VoiceItem> = {}
    for (const v of voiceItems || []) map[v.shotId] = v
    return map
  }, [voiceItems])

  /* ---------- 时间线状态 ---------- */
  const [order, setOrder] = useState<number[]>([])
  const [trims, setTrims] = useState<Record<number, { in: number; out: number }>>({})
  const [pps, setPps] = useState(46)
  const [time, setTime] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [snapOn, setSnapOn] = useState(true)
  const [voiceMuted, setVoiceMuted] = useState(false)
  const [dragId, setDragId] = useState<number | null>(null)
  const [dropAt, setDropAt] = useState<number | null>(null)
  const [stageBox, setStageBox] = useState({ w: 0, h: 0 })
  const [seekNonce, setSeekNonce] = useState(0)

  const timeRef = useRef(0)
  const totalRef = useRef(0)
  const clipRef = useRef<Clip | null>(null)
  const clipsRef = useRef<Clip[]>([])
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const voiceAudioRef = useRef<HTMLAudioElement | null>(null)
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLDivElement | null>(null)
  const stageWrapRef = useRef<HTMLDivElement | null>(null)
  const fittedRef = useRef(false)

  /* ---------- 顺序同步（保留用户拖拽结果） ---------- */
  const orderKey = sortedShots.map((s) => s.id).join(',')
  useEffect(() => {
    setOrder((prev) => {
      const ids = sortedShots.map((s) => s.id)
      if (!prev.length) return ids
      const kept = prev.filter((id) => ids.includes(id))
      const added = ids.filter((id) => !kept.includes(id))
      if (!added.length && kept.length === prev.length) return prev
      return [...kept, ...added]
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderKey])

  /* ---------- 片段推导 ---------- */
  const clips = useMemo(() => {
    const byId = new Map(sortedShots.map((s) => [s.id, s]))
    let cursor = 0
    const list: Clip[] = []
    for (const id of order) {
      const shot = byId.get(id)
      if (!shot) continue
      const video = videoById[id]
      const src = durations[id] ?? shot.durationSec ?? DEFAULT_CLIP_SEC
      const trim = trims[id]
      const inPoint = clamp(trim?.in ?? 0, 0, Math.max(0, src - MIN_CLIP_SEC))
      const outPoint = clamp(trim?.out ?? src, inPoint + MIN_CLIP_SEC, src)
      const duration = Math.max(MIN_CLIP_SEC, outPoint - inPoint)
      list.push({
        shot,
        video,
        src,
        inPoint,
        outPoint,
        duration,
        start: cursor,
        placeholder: !video || shot.status !== 'COMPLETED',
      })
      cursor += duration
    }
    return list
  }, [order, sortedShots, videoById, durations, trims])

  clipsRef.current = clips
  const total = clips.reduce((acc, c) => acc + c.duration, 0)
  totalRef.current = total

  const activeIndex = useMemo(() => {
    if (!clips.length) return -1
    for (let i = 0; i < clips.length; i++) {
      if (time < clips[i].start + clips[i].duration - 1e-4) return i
    }
    return clips.length - 1
  }, [clips, time])

  const activeClip = activeIndex >= 0 ? clips[activeIndex] : null
  clipRef.current = activeClip

  const selectedClip = selectedId != null ? clips.find((c) => c.shot.id === selectedId) : undefined

  /* ---------- 字幕块 ---------- */
  const cues = useMemo<Cue[]>(() => {
    if (srtCues && srtCues.length) return srtCues
    const fallback: Cue[] = []
    for (const c of clips) {
      const v = voiceByShot[c.shot.id]
      const text = (v?.text || c.shot.dialogue || '').trim()
      if (!text) continue
      const dur = Math.max(1, Math.min(v?.durationSec || c.duration, c.duration))
      fallback.push({
        startMs: Math.round(c.start * 1000),
        endMs: Math.round((c.start + dur) * 1000),
        text,
      })
    }
    return fallback
  }, [srtCues, clips, voiceByShot])

  const activeCue = useMemo(() => {
    const ms = time * 1000
    return cues.find((c) => ms >= c.startMs && ms < c.endMs)
  }, [cues, time])

  const activeVoice = useMemo(() => {
    for (const c of clips) {
      const v = voiceByShot[c.shot.id]
      if (!v?.url) continue
      const dur = Math.max(0.4, v.durationSec || 0)
      if (time >= c.start && time < c.start + dur) {
        return { shotId: c.shot.id, start: c.start, url: assetUrl(v.url) || '', text: v.text || '' }
      }
    }
    return null
  }, [clips, voiceByShot, time])

  /* ---------- 导出 ---------- */
  const [composeJobId, setComposeJobId] = useState<number | null>(null)
  const [composeStatus, setComposeStatus] = useState('NONE')
  const [composeError, setComposeError] = useState('')
  const [composing, setComposing] = useState(false)

  const handleCompose = useCallback(async () => {
    setComposing(true)
    try {
      const resp = await api<any>('/api/workshop/episodes/' + eid + '/compose', { method: 'POST' })
      if (resp.jobId) {
        setComposeJobId(resp.jobId)
        setComposeStatus(resp.status || 'PENDING')
        setComposeError('')
      } else if (resp.error) {
        setComposeError(resp.error)
        setComposeStatus('FAILED')
      }
    } catch (err) {
      setComposeError(err instanceof Error ? err.message : '触发导出失败')
      setComposeStatus('FAILED')
    } finally {
      setComposing(false)
    }
  }, [eid])

  useEffect(() => {
    if (!composeJobId || composeStatus === 'SUCCEEDED' || composeStatus === 'FAILED') return
    const timer = setInterval(async () => {
      try {
        const resp = await api<any>('/api/workshop/episodes/' + eid + '/compose-status')
        const st = resp.status || 'NONE'
        setComposeStatus(st)
        if (st === 'SUCCEEDED') setComposeError('')
        if (st === 'FAILED') setComposeError(resp.error || '导出失败')
      } catch {
        /* 忽略单次轮询失败 */
      }
    }, 2000)
    return () => clearInterval(timer)
  }, [composeJobId, composeStatus, eid])

  const handleDownload = useCallback(async () => {
    try {
      const token = localStorage.getItem('token')
      const res = await fetch('/api/workshop/episodes/' + eid + '/download-composed', {
        headers: token ? { Authorization: 'Bearer ' + token } : {},
      })
      if (!res.ok) throw new Error('下载失败')
      // 环境不支持 ffmpeg 拼接时后端返回片段清单（JSON），逐个下载已定稿片段
      if ((res.headers.get('content-type') || '').includes('application/json')) {
        const data = await res.json()
        const raw = data?.videos
        const list: string[] = Array.isArray(raw) ? raw : typeof raw === 'string' ? JSON.parse(raw) : []
        if (!list.length) throw new Error('暂无可下载的成片')
        for (let i = 0; i < list.length; i++) {
          const a = document.createElement('a')
          a.href = /^(https?:)?\//.test(list[i]) ? list[i] : '/api/files/' + list[i]
          a.download = 'episode-' + eid + '-' + String(i + 1).padStart(2, '0') + '.mp4'
          document.body.appendChild(a)
          a.click()
          a.remove()
          await new Promise((r) => setTimeout(r, 400))
        }
        return
      }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = 'episode-' + eid + '.mp4'
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
    } catch (err) {
      setComposeError(err instanceof Error ? err.message : '下载失败')
      setComposeStatus('FAILED')
    }
  }, [eid])

  /* ---------- 播放控制 ---------- */
  const seek = useCallback((t: number) => {
    const next = clamp(t, 0, totalRef.current)
    timeRef.current = next
    setTime(next)
    setSeekNonce((n) => n + 1)
  }, [])

  const togglePlay = useCallback(() => {
    if (!clipsRef.current.length) return
    setPlaying((p) => {
      if (!p) {
        if (timeRef.current >= totalRef.current - 0.02) {
          timeRef.current = 0
          setTime(0)
          setSeekNonce((n) => n + 1)
        }
        return true
      }
      return false
    })
  }, [])

  // rAF 驱动统一播放头
  useEffect(() => {
    if (!playing) return
    let raf = 0
    let last = performance.now()
    const tick = (ts: number) => {
      const dt = Math.min(0.12, (ts - last) / 1000)
      last = ts
      let next = timeRef.current + dt
      if (next >= totalRef.current) {
        next = totalRef.current
        setPlaying(false)
      }
      timeRef.current = next
      setTime(next)

      const v = videoRef.current
      const c = clipRef.current
      if (v && c && !c.placeholder && v.readyState >= 2) {
        const desired = c.inPoint + (next - c.start)
        if (Math.abs(v.currentTime - desired) > 0.35) {
          v.currentTime = clamp(desired, c.inPoint, Math.max(c.inPoint, c.outPoint - 0.02))
        }
      }
      if (next < totalRef.current) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [playing])

  // 播放头与源视频对齐（含跨片段切换、暂停态跳转）
  const syncVideo = useCallback(() => {
    const v = videoRef.current
    const c = clipRef.current
    if (!v || !c || !c.video || c.placeholder) return
    const desired = c.inPoint + (timeRef.current - c.start)
    try {
      v.currentTime = clamp(desired, c.inPoint, Math.max(c.inPoint, c.outPoint - 0.02))
    } catch {
      /* 元数据未就绪时忽略 */
    }
    if (playing) v.play().catch(() => {})
  }, [playing])

  useEffect(() => {
    syncVideo()
  }, [activeClip?.shot.id, seekNonce, syncVideo])

  useEffect(() => {
    if (!playing) videoRef.current?.pause()
  }, [playing])

  // 配音轨跟随播放头
  useEffect(() => {
    const a = voiceAudioRef.current
    if (!a) return
    if (!activeVoice || voiceMuted || !playing || !activeVoice.url) {
      a.pause()
      return
    }
    if (a.getAttribute('data-shot') !== String(activeVoice.shotId)) {
      a.setAttribute('data-shot', String(activeVoice.shotId))
      a.src = activeVoice.url
    }
    try {
      a.currentTime = Math.max(0, timeRef.current - activeVoice.start)
    } catch {
      /* 忽略 */
    }
    a.play().catch(() => {})
  }, [activeVoice?.shotId, activeVoice?.start, voiceMuted, playing, seekNonce])

  useEffect(() => {
    if (!playing && voiceAudioRef.current) voiceAudioRef.current.pause()
  }, [playing])

  // 总时长变化时收敛播放头
  useEffect(() => {
    if (timeRef.current > total) {
      timeRef.current = total
      setTime(total)
    }
  }, [total])

  // 键盘快捷键
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA') return
      if (e.code === 'Space') {
        e.preventDefault()
        togglePlay()
      } else if (e.code === 'Escape') {
        e.preventDefault()
        onClose()
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault()
        seek(timeRef.current - FRAME_SEC)
      } else if (e.code === 'ArrowRight') {
        e.preventDefault()
        seek(timeRef.current + FRAME_SEC)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [togglePlay, seek, onClose])

  // 舞台尺寸按项目比例自适应
  useEffect(() => {
    const el = stageWrapRef.current
    if (!el) return
    const ratio = aspectRatio === '9:16' ? 9 / 16 : 16 / 9
    const ro = new ResizeObserver((entries) => {
      const box = entries[0]?.contentRect
      if (!box) return
      let w = box.width
      let h = w / ratio
      if (h > box.height) {
        h = box.height
        w = h * ratio
      }
      setStageBox({ w: Math.max(0, Math.floor(w)), h: Math.max(0, Math.floor(h)) })
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [aspectRatio])

  // 首次进入时把整条时间线适配进视口
  useEffect(() => {
    if (fittedRef.current || total <= 0) return
    fittedRef.current = true
    const el = scrollRef.current
    if (!el) return
    setPps(clamp((el.clientWidth - PAD * 2 - 40) / total, 16, 92))
  }, [total])

  // 播放时播放头自动跟随
  useEffect(() => {
    if (!playing) return
    const el = scrollRef.current
    if (!el) return
    const x = PAD + time * pps
    const left = el.scrollLeft
    const right = left + el.clientWidth
    if (x > right - 90) el.scrollLeft = x - el.clientWidth * 0.35
    else if (x < left + 10) el.scrollLeft = Math.max(0, x - 90)
  }, [time, playing, pps])

  /* ---------- 时间线交互 ---------- */
  const seekFromClientX = useCallback((clientX: number) => {
    const el = canvasRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const t = (clientX - rect.left - PAD) / pps
    seek(t)
  }, [pps, seek])

  const startScrub = useCallback(
    (e: React.PointerEvent) => {
      e.preventDefault()
      seekFromClientX(e.clientX)
      const move = (ev: PointerEvent) => seekFromClientX(ev.clientX)
      const up = () => {
        window.removeEventListener('pointermove', move)
        window.removeEventListener('pointerup', up)
      }
      window.addEventListener('pointermove', move)
      window.addEventListener('pointerup', up)
    },
    [seekFromClientX],
  )

  const onTrackPointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('[data-tl-block]')) return
    startScrub(e)
  }

  const snapValue = useCallback(
    (value: number, candidates: number[]) => {
      if (!snapOn) return value
      let best = value
      let bestDist = 0.13
      for (const cand of candidates) {
        const dist = Math.abs(cand - value)
        if (dist < bestDist) {
          best = cand
          bestDist = dist
        }
      }
      return best
    },
    [snapOn],
  )

  const beginTrim = (e: React.PointerEvent, clip: Clip, side: 'in' | 'out') => {
    e.preventDefault()
    e.stopPropagation()
    const startX = e.clientX
    const base = { in: clip.inPoint, out: clip.outPoint }
    const src = clip.src
    const clipStart = clip.start
    const shotId = clip.shot.id

    const move = (ev: PointerEvent) => {
      const delta = (ev.clientX - startX) / pps
      if (side === 'in') {
        let inPoint = clamp(base.in + delta, 0, base.out - MIN_CLIP_SEC)
        inPoint = snapValue(inPoint, [0, timeRef.current - clipStart])
        setTrims((prev) => ({ ...prev, [shotId]: { in: inPoint, out: base.out } }))
      } else {
        let outPoint = clamp(base.out + delta, base.in + MIN_CLIP_SEC, src)
        outPoint = snapValue(outPoint, [src, timeRef.current - clipStart])
        setTrims((prev) => ({ ...prev, [shotId]: { in: base.in, out: outPoint } }))
      }
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  const handleDrop = (e: React.DragEvent, index: number) => {
    e.preventDefault()
    e.stopPropagation()
    const id = dragId ?? Number(e.dataTransfer.getData('text/plain'))
    const from = order.indexOf(id)
    if (id && from >= 0) {
      let insert = dropAt ?? index
      if (insert > from) insert -= 1
      const next = order.filter((x) => x !== id)
      next.splice(clamp(insert, 0, next.length), 0, id)
      setOrder(next)
    }
    setDragId(null)
    setDropAt(null)
  }

  const onClipDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault()
    e.stopPropagation()
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
    setDropAt(index + (e.clientX > rect.left + rect.width / 2 ? 1 : 0))
  }

  const fitToWidth = () => {
    const el = scrollRef.current
    if (!el || total <= 0) return
    setPps(clamp((el.clientWidth - PAD * 2 - 40) / total, 16, 140))
  }

  /* ---------- 刻度 ---------- */
  const tickStep = pps >= 90 ? 1 : pps >= 45 ? 2 : 5
  const ticks = useMemo(() => {
    const list: number[] = []
    const end = Math.max(total, 1)
    for (let s = 0; s <= end + tickStep; s += tickStep) list.push(s)
    return list
  }, [total, tickStep])

  const canvasWidth = PAD * 2 + Math.max(total, 8) * pps
  const timelineEmpty = clips.length === 0

  /* ---------- 渲染 ---------- */
  const view = (
    <div className="tl-overlay">
      <header className="tl-head">
        <div className="tl-head-left">
          <span className="tl-head-mark">
            <Scissors size={15} />
          </span>
          <span className="tl-head-title">剪辑台</span>
          <span className="tl-head-divider" />
          <span className="tl-head-ep" title={episodeName}>
            {episodeName}
          </span>
          <span className="tl-head-meta">
            {clips.length} 个镜头，总时长 {fmtClock(total)}
          </span>
        </div>

        <div className="tl-head-right">
          {composeStatus === 'SUCCEEDED' ? (
            <button className="tl-export-btn" onClick={handleDownload}>
              <Download size={14} />
              下载成片
            </button>
          ) : composeStatus === 'FAILED' ? (
            <span className="tl-export-error" title={composeError}>
              <AlertCircle size={14} />
              导出失败
              <button className="tl-export-retry" onClick={handleCompose} disabled={composing}>
                重试
              </button>
            </span>
          ) : composeStatus === 'PENDING' || composeStatus === 'RUNNING' ? (
            <span className="tl-export-pending">
              <Loader2 size={14} className="tl-spin" />
              {composeStatus === 'RUNNING' ? '合并视频中' : '排队中'}
            </span>
          ) : (
            <button
              className="tl-export-btn ghost"
              onClick={handleCompose}
              disabled={composing || !clips.length}
              title="沿用平台的分集合成，当前顺序与裁剪仅在本页预览"
            >
              <Download size={14} />
              导出完整视频
            </button>
          )}
          <button className="tl-icon-btn" onClick={onClose} title="关闭剪辑台">
            <X size={18} />
          </button>
        </div>
      </header>

      <div className="tl-main">
        <div className="tl-stage-wrap" ref={stageWrapRef}>
          <div
            className={'tl-stage' + (stageBox.w > 0 && stageBox.w < 320 ? ' compact' : '')}
            style={{
              width: stageBox.w || undefined,
              height: stageBox.h || undefined,
            }}
          >
            {activeClip && !activeClip.placeholder && activeClip.video ? (
              <video
                key={activeClip.shot.id + ':' + activeClip.video.fileRef}
                ref={videoRef}
                src={assetUrl(activeClip.video.fileRef)}
                playsInline
                preload="auto"
                onLoadedMetadata={syncVideo}
                onCanPlay={syncVideo}
              />
            ) : (
              <div className="tl-stage-empty">
                <span className="tl-stage-empty-icon">
                  <Clapperboard size={26} />
                </span>
                <span>
                  {activeClip
                    ? `分镜 ${activeIndex + 1} 尚未生成定稿视频`
                    : '当前分集还没有分镜'}
                </span>
                {activeClip && (
                  <button
                    className="tl-stage-empty-btn"
                    onClick={() => onJumpShot?.(activeClip.shot.id)}
                  >
                    前往编辑此分镜
                  </button>
                )}
              </div>
            )}

            {activeCue && <div className="tl-subtitle">{activeCue.text}</div>}

            {!playing && activeClip && !activeClip.placeholder && stageBox.w >= 260 && (
              <button className="tl-bigplay" onClick={togglePlay} title="播放（空格）">
                <Play size={24} fill="currentColor" />
              </button>
            )}

            {activeClip && (
              <div className="tl-stage-chip">
                分镜 {activeIndex + 1} / {clips.length}
                {activeClip.placeholder && <em>占位</em>}
              </div>
            )}

            <div className="tl-stage-time">{fmtPrecise(time)}</div>
          </div>
        </div>

        <section className="tl-timeline">
          <div className="tl-tools">
            <div className="tl-transport">
              <button className="tl-icon-btn" onClick={() => seek(0)} title="回到开头">
                <SkipBack size={15} />
              </button>
              <button className="tl-play-btn" onClick={togglePlay} title="播放 / 暂停（空格）">
                {playing ? <Pause size={15} /> : <Play size={15} fill="currentColor" />}
              </button>
              <span className="tl-timecode">
                {fmtPrecise(time)}
                <i>/</i>
                {fmtPrecise(total)}
              </span>
            </div>

            <div className="tl-tools-right">
              <button
                className={'tl-chip-btn' + (snapOn ? ' active' : '')}
                onClick={() => setSnapOn((v) => !v)}
                title="拖动裁剪时吸附到播放头与片段边缘"
              >
                <Magnet size={13} />
                吸附
              </button>
              <div className="tl-zoom">
                <ZoomOut size={14} />
                <input
                  type="range"
                  min={16}
                  max={140}
                  value={pps}
                  onChange={(e) => setPps(Number(e.target.value))}
                  aria-label="时间线缩放"
                />
                <ZoomIn size={14} />
                <button className="tl-chip-btn" onClick={fitToWidth}>
                  适配
                </button>
              </div>
            </div>
          </div>

          <div className="tl-body">
            <div className="tl-labels">
              <div className="tl-label-ruler" style={{ height: RULER_H }} />
              <div className="tl-label tl-row-video">
                <span className="tl-label-line">
                  <Film size={12} />
                  <span>V1</span>
                </span>
                <em>分镜</em>
              </div>
              <div
                className={'tl-label tl-row-voice' + (onOpenVoicePanel ? ' clickable' : '')}
                onClick={onOpenVoicePanel}
                title={onOpenVoicePanel ? '打开配音与字幕管理' : undefined}
              >
                <span className="tl-label-line">
                  <Mic size={12} />
                  <span>A1</span>
                </span>
                <em>配音</em>
                <button
                  className="tl-label-btn"
                  onClick={(e) => {
                    e.stopPropagation()
                    setVoiceMuted((v) => !v)
                  }}
                  title={voiceMuted ? '取消静音' : '静音配音'}
                >
                  {voiceMuted ? <VolumeX size={12} /> : <Volume2 size={12} />}
                </button>
              </div>
              <div className="tl-label tl-row-sfx">
                <span className="tl-label-line">
                  <Music size={12} />
                  <span>A2</span>
                </span>
                <em>音效</em>
              </div>
              <div
                className={'tl-label tl-row-subtitle' + (onOpenVoicePanel ? ' clickable' : '')}
                onClick={onOpenVoicePanel}
                title={onOpenVoicePanel ? '打开配音与字幕管理' : undefined}
              >
                <span className="tl-label-line">
                  <Subtitles size={12} />
                  <span>S1</span>
                </span>
                <em>字幕</em>
              </div>
            </div>

            <div className="tl-scroll" ref={scrollRef}>
              <div className="tl-canvas" ref={canvasRef} style={{ width: canvasWidth }}>
                <div className="tl-ruler" onPointerDown={startScrub}>
                  {ticks.map((s) => (
                    <div className="tl-tick" key={s} style={{ left: PAD + s * pps }}>
                      <span>{fmtClock(s)}</span>
                    </div>
                  ))}
                </div>

                {/* V1 分镜主轨 */}
                <div
                  className="tl-track tl-track-video tl-row-video"
                  onPointerDown={onTrackPointerDown}
                  onDragOver={(e) => {
                    e.preventDefault()
                    if (dragId != null) setDropAt(clips.length)
                  }}
                  onDrop={(e) => handleDrop(e, clips.length)}
                >
                  {clips.map((clip, index) => (
                    <div
                      key={clip.shot.id}
                      className={
                        'tl-clip' +
                        (selectedId === clip.shot.id ? ' selected' : '') +
                        (clip.placeholder ? ' placeholder' : '') +
                        (dragId === clip.shot.id ? ' dragging' : '')
                      }
                      style={{
                        left: PAD + clip.start * pps,
                        width: Math.max(20, clip.duration * pps - 2),
                      }}
                    >
                      <div
                        className="tl-clip-body"
                        data-tl-block
                        draggable
                        title={`${clip.shot.title || `分镜 ${index + 1}`}（${clip.duration.toFixed(1)}s）`}
                        onDragStart={(e) => {
                          setDragId(clip.shot.id)
                          e.dataTransfer.effectAllowed = 'move'
                          e.dataTransfer.setData('text/plain', String(clip.shot.id))
                        }}
                        onDragEnd={() => {
                          setDragId(null)
                          setDropAt(null)
                        }}
                        onDragOver={(e) => onClipDragOver(e, index)}
                        onDrop={(e) => handleDrop(e, index)}
                        onClick={() => setSelectedId(clip.shot.id)}
                        onDoubleClick={() => {
                          seek(clip.start)
                          setPlaying(true)
                        }}
                      >
                        {!clip.placeholder && clip.video && (
                          <video
                            className="tl-clip-thumb"
                            src={assetUrl(clip.video.fileRef) + '#t=0.1'}
                            preload="metadata"
                            muted
                            playsInline
                          />
                        )}
                        <div className="tl-clip-shade" />
                        <div className="tl-clip-label">
                          <span className="tl-clip-no">{index + 1}</span>
                          <span className="tl-clip-name">
                            {clip.shot.title || `分镜 ${index + 1}`}
                          </span>
                          <span className="tl-clip-dur">{clip.duration.toFixed(1)}s</span>
                        </div>
                      </div>
                      <div
                        className="tl-handle left"
                        onPointerDown={(e) => beginTrim(e, clip, 'in')}
                        title="拖动裁剪入点"
                      >
                        <span />
                      </div>
                      <div
                        className="tl-handle right"
                        onPointerDown={(e) => beginTrim(e, clip, 'out')}
                        title="拖动裁剪出点"
                      >
                        <span />
                      </div>
                    </div>
                  ))}

                  {dropAt != null && dragId != null && (
                    <div
                      className="tl-drop-line"
                      style={{
                        left:
                          PAD +
                          (dropAt < clips.length ? clips[dropAt].start : total) * pps,
                      }}
                    />
                  )}

                  {timelineEmpty && <div className="tl-track-empty">还没有分镜</div>}
                </div>

                {/* A1 配音轨 */}
                <div
                  className="tl-track tl-track-voice tl-row-voice"
                  onPointerDown={onTrackPointerDown}
                >
                  {clips.map((clip) => {
                    const voice = voiceByShot[clip.shot.id]
                    if (!voice) return null
                    const dur = Math.max(0.4, voice.durationSec || 0)
                    return (
                      <div
                        key={clip.shot.id}
                        data-tl-block
                        className={'tl-audio' + (voiceMuted ? ' muted' : '')}
                        style={{
                          left: PAD + clip.start * pps,
                          width: Math.max(26, dur * pps - 2),
                        }}
                        title={voice.text || voice.shotTitle || ''}
                        onClick={() => {
                          setSelectedId(clip.shot.id)
                          seek(clip.start)
                        }}
                      >
                        <span className="tl-audio-text">{voice.text || voice.shotTitle || '配音'}</span>
                      </div>
                    )
                  })}
                </div>

                {/* A2 音效 / BGM 轨 */}
                <div
                  className="tl-track tl-track-sfx tl-row-sfx"
                  onPointerDown={onTrackPointerDown}
                >
                  {clips.map((clip) => {
                    const label = [clip.shot.bgm, clip.shot.soundEffect]
                      .filter((x) => !!x)
                      .join(' / ')
                    if (!label) return null
                    return (
                      <div
                        key={clip.shot.id}
                        data-tl-block
                        className="tl-sfx"
                        style={{
                          left: PAD + clip.start * pps,
                          width: Math.max(26, clip.duration * pps - 2),
                        }}
                        title={label}
                        onClick={() => setSelectedId(clip.shot.id)}
                      >
                        <span>{label}</span>
                      </div>
                    )
                  })}
                  {clips.length > 0 &&
                    !clips.some((c) => c.shot.bgm || c.shot.soundEffect) && (
                      <div className="tl-track-empty">暂无音效或 BGM 标注</div>
                    )}
                </div>

                {/* S1 字幕轨 */}
                <div
                  className="tl-track tl-track-subtitle tl-row-subtitle"
                  onPointerDown={onTrackPointerDown}
                >
                  {cues.map((cue, i) => (
                    <div
                      key={i}
                      data-tl-block
                      className="tl-cue"
                      style={{
                        left: PAD + (cue.startMs / 1000) * pps,
                        width: Math.max(20, ((cue.endMs - cue.startMs) / 1000) * pps - 2),
                      }}
                      title={cue.text}
                      onClick={() => seek(cue.startMs / 1000)}
                    >
                      <span>{cue.text}</span>
                    </div>
                  ))}
                  {cues.length === 0 && clips.length > 0 && (
                    <div className="tl-track-empty">暂无字幕，可在「配音字幕」中生成</div>
                  )}
                </div>

                <div className="tl-playhead" style={{ left: PAD + time * pps }}>
                  <div className="tl-playhead-head" />
                </div>
              </div>
            </div>

            <aside className="tl-inspector">
              <div className="tl-inspector-title">属性</div>
              {selectedClip ? (
                <>
                  <div className="tl-inspector-name">
                    {selectedClip.shot.title ||
                      `分镜 ${clips.findIndex((c) => c.shot.id === selectedClip.shot.id) + 1}`}
                  </div>
                  <span
                    className={
                      'tl-inspector-tag' + (selectedClip.placeholder ? ' placeholder' : '')
                    }
                  >
                    {selectedClip.placeholder ? '占位片段' : '定稿视频'}
                  </span>

                  <dl className="tl-inspector-grid">
                    <dt>时长</dt>
                    <dd>{selectedClip.duration.toFixed(2)}s</dd>
                    <dt>源时长</dt>
                    <dd>{selectedClip.src.toFixed(2)}s</dd>
                    <dt>入点</dt>
                    <dd>{selectedClip.inPoint.toFixed(2)}s</dd>
                    <dt>出点</dt>
                    <dd>{selectedClip.outPoint.toFixed(2)}s</dd>
                  </dl>

                  {voiceByShot[selectedClip.shot.id]?.text && (
                    <div className="tl-inspector-voice">
                      台词：{voiceByShot[selectedClip.shot.id]?.text}
                    </div>
                  )}

                  <button
                    className="tl-inspector-btn primary"
                    onClick={() => {
                      seek(selectedClip.start)
                      setPlaying(true)
                    }}
                  >
                    <Play size={12} fill="currentColor" />
                    从此处播放
                  </button>
                  <button
                    className="tl-inspector-btn"
                    onClick={() => onJumpShot?.(selectedClip.shot.id)}
                  >
                    打开分镜
                  </button>
                  <button
                    className="tl-inspector-btn ghost"
                    onClick={() =>
                      setTrims((prev) => {
                        const next = { ...prev }
                        delete next[selectedClip.shot.id]
                        return next
                      })
                    }
                  >
                    恢复原始时长
                  </button>
                </>
              ) : (
                <div className="tl-inspector-empty">
                  点击时间线上的片段查看属性。拖动片段调整顺序，拖动片段两端裁剪首尾。
                </div>
              )}

              <div className="tl-inspector-hint">
                空格播放 / 暂停，← → 逐帧移动，Esc 退出。当前为剪辑初稿，顺序与裁剪仅保存在本页，未写入后端。
              </div>
            </aside>
          </div>
        </section>
      </div>

      <audio ref={voiceAudioRef} preload="none" />
    </div>
  )

  return createPortal(view, document.body)
}
