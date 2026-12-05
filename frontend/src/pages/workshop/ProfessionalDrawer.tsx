import { createPortal } from 'react-dom'
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { motion } from 'motion/react'
import { X, Mic, Subtitles, Loader2, Download } from 'lucide-react'
import { api } from '../../api/client'
import './professional-drawer.css'

/* ------------------------------- Types ------------------------------- */

interface VoiceItem {
  shotId: number
  shotTitle?: string | null
  text?: string | null
  durationSec?: number | null
  assetId?: number
  url?: string | null
}

interface SubtitleTrackItem {
  id: number
  episodeId: number
  format?: string | null
  fileRef?: string | null
  styleJson?: string | null
  version?: number | null
  createdAt?: string | null
}

interface SubtitleCue {
  index: number
  shotId: number
  shotTitle?: string | null
  startMs: number
  endMs: number
  text: string
}

interface SubtitleGenResult {
  trackId: number
  version: number
  fileRef: string
  url: string
  content: string
  totalMs: number
  cues: SubtitleCue[]
}

export interface ProfessionalDrawerProps {
  open: boolean
  onClose: () => void
  projectId: string
  episodeId: string
  episodeName?: string
  onToast?: (msg: string, type?: 'success' | 'error' | 'info') => void
}

/* ------------------------------- Helpers ------------------------------- */

function fileUrl(fileRef?: string | null) {
  return fileRef ? '/api/files/' + fileRef : ''
}

function fmtMs(ms: number) {
  const total = Math.max(0, Math.round(ms / 1000))
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

/* ------------------------------ Component ------------------------------ */

export default function ProfessionalDrawer({
  open,
  onClose,
  episodeId,
  episodeName,
  onToast,
}: ProfessionalDrawerProps) {
  const queryClient = useQueryClient()
  const [subtitleResult, setSubtitleResult] = useState<SubtitleGenResult | null>(null)

  /* ---------- 配音 / 字幕 ---------- */
  const { data: voiceOverItems = [] } = useQuery({
    queryKey: ['pro-vo', episodeId],
    queryFn: () => api<VoiceItem[]>(`/api/workshop/episodes/${episodeId}/voice-over`),
    enabled: open,
  })

  const { data: subtitleTracks = [] } = useQuery({
    queryKey: ['pro-sub', episodeId],
    queryFn: () => api<SubtitleTrackItem[]>(`/api/workshop/episodes/${episodeId}/subtitles`),
    enabled: open,
  })

  const voiceOverMutation = useMutation({
    mutationFn: () => api<any>(`/api/workshop/episodes/${episodeId}/voice-over`, { method: 'POST' }),
    onSuccess: (res: any) => {
      queryClient.invalidateQueries({ queryKey: ['pro-vo', episodeId] })
      onToast?.(`已生成 ${res?.count ?? 0} 条配音音轨`, 'success')
    },
    onError: (err: any) => onToast?.(err?.message || '配音生成失败', 'error'),
  })

  const subtitleMutation = useMutation({
    mutationFn: () =>
      api<SubtitleGenResult>(`/api/workshop/episodes/${episodeId}/subtitles`, {
        method: 'POST',
        body: JSON.stringify({}),
      }),
    onSuccess: (res) => {
      setSubtitleResult(res)
      queryClient.invalidateQueries({ queryKey: ['pro-sub', episodeId] })
      onToast?.(`字幕 v${res.version} 已生成`, 'success')
    },
    onError: (err: any) => onToast?.(err?.message || '字幕生成失败', 'error'),
  })

  if (!open) return null

  const latestTrack = subtitleTracks[0]

  const drawer = (
    <div className="pd-overlay" onMouseDown={onClose}>
      <motion.aside
        className="pd-drawer"
        initial={{ x: 48, opacity: 0 }}
        animate={{ x: 0, opacity: 1 }}
        transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <header className="pd-head">
          <div className="pd-head-text">
            <div className="pd-title">
              <Mic size={16} />
              配音字幕
            </div>
            <div className="pd-sub">{episodeName || '当前分集'} · 分镜配音与字幕轨</div>
          </div>
          <button className="pd-icon-btn" onClick={onClose} title="关闭">
            <X size={16} />
          </button>
        </header>

        <div className="pd-body">
          <div className="pd-block">
            <div className="pd-block-title">
              <Mic size={14} />
              分镜配音
              <span className="pd-count">{voiceOverItems.length}</span>
              <button
                className="pd-primary-btn compact"
                disabled={voiceOverMutation.isPending}
                onClick={() => voiceOverMutation.mutate()}
              >
                {voiceOverMutation.isPending ? <Loader2 size={13} className="pd-spin" /> : <Mic size={13} />}
                {voiceOverItems.length ? '重新生成' : '生成配音'}
              </button>
            </div>
            <div className="pd-note">
              平台暂未接入 TTS，当前按台词生成长度匹配的静音占位音轨，用于验证时间轴与试听链路。
            </div>
            <div className="pd-vo-list">
              {voiceOverItems.map((v) => (
                <div className="pd-vo-row" key={v.shotId}>
                  <div className="pd-vo-head">
                    <span>{v.shotTitle || `分镜 #${v.shotId}`}</span>
                    <span className="pd-vo-dur">{v.durationSec ?? 0}s</span>
                  </div>
                  <div className="pd-vo-text">{v.text || '（无台词）'}</div>
                  {v.url && <audio className="pd-audio" controls preload="none" src={v.url} />}
                </div>
              ))}
              {voiceOverItems.length === 0 && <div className="pd-empty small">还没有配音，点击上方生成。</div>}
            </div>
          </div>

          <div className="pd-block">
            <div className="pd-block-title">
              <Subtitles size={14} />
              字幕轨
              {latestTrack?.version && <span className="pd-count">v{latestTrack.version}</span>}
              <button
                className="pd-primary-btn compact"
                disabled={subtitleMutation.isPending}
                onClick={() => subtitleMutation.mutate()}
              >
                {subtitleMutation.isPending ? <Loader2 size={13} className="pd-spin" /> : <Subtitles size={13} />}
                {latestTrack ? '生成新版本' : '生成字幕'}
              </button>
            </div>

            {latestTrack && (
              <div className="pd-sub-track">
                <span>最新 SRT · v{latestTrack.version}</span>
                {latestTrack.fileRef && (
                  <a
                    className="pd-mini-btn"
                    href={fileUrl(latestTrack.fileRef)}
                    download={`subtitle-v${latestTrack.version}.srt`}
                  >
                    <Download size={13} />
                    下载 SRT
                  </a>
                )}
              </div>
            )}

            {subtitleResult && (
              <>
                <div className="pd-note">
                  共 {subtitleResult.cues.length} 条字幕，总时长 {fmtMs(subtitleResult.totalMs)}
                </div>
                <div className="pd-cue-list">
                  {subtitleResult.cues.map((c) => (
                    <div className="pd-cue-row" key={c.index}>
                      <span className="pd-cue-time">
                        {fmtMs(c.startMs)} → {fmtMs(c.endMs)}
                      </span>
                      <span className="pd-cue-text">{c.text}</span>
                    </div>
                  ))}
                </div>
                <div className="pd-srt-preview">
                  <div className="pd-srt-title">SRT 源文件</div>
                  <pre>{subtitleResult.content}</pre>
                </div>
              </>
            )}

            {!subtitleResult && latestTrack == null && (
              <div className="pd-empty small">还没有字幕轨，点击上方生成。</div>
            )}
          </div>
        </div>
      </motion.aside>
    </div>
  )

  return createPortal(drawer, document.body)
}
