import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'

const WAVE_BARS = 36

interface SubjectAudioCardProps {
  name: string
  url: string
  onRemove?: () => void
}

/** 主体音色素材：文件名 + 音频波形，点击波形播放 / 暂停，右上角可移除 */
export default function SubjectAudioCard({ name, url, onRemove }: SubjectAudioCardProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const [peaks, setPeaks] = useState<number[]>([])
  const [progress, setProgress] = useState(0)

  // 解析音频振幅生成固定数量的波形柱
  useEffect(() => {
    let cancelled = false
    const fallback = Array.from({ length: WAVE_BARS }, (_, i) => 0.24 + ((i * 7) % 5) * 0.09)
    ;(async () => {
      try {
        const res = await fetch(url)
        const buf = await res.arrayBuffer()
        const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
        const ctx = new Ctx()
        const audio = await ctx.decodeAudioData(buf)
        const data = audio.getChannelData(0)
        const block = Math.max(1, Math.floor(data.length / WAVE_BARS))
        const next: number[] = []
        for (let i = 0; i < WAVE_BARS; i++) {
          let sum = 0
          for (let j = 0; j < block; j++) {
            const v = data[i * block + j] || 0
            sum += v * v
          }
          next.push(Math.sqrt(sum / block))
        }
        const max = Math.max(...next, 0.0001)
        if (!cancelled) setPeaks(next.map((v) => Math.max(0.14, v / max)))
        void ctx.close()
      } catch {
        if (!cancelled) setPeaks(fallback)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [url])

  const toggle = () => {
    const audio = audioRef.current
    if (!audio) return
    if (audio.paused) void audio.play()
    else audio.pause()
  }

  const playedBars = Math.round(progress * WAVE_BARS)

  return (
    <div className="ssa-card">
      <div className="ssa-name" title={name}>
        {name}
      </div>
      <div className="ssa-wave" onClick={toggle} title="点击播放 / 暂停">
        {(peaks.length ? peaks : Array.from({ length: WAVE_BARS }, () => 0.3)).map((h, i) => (
          <i key={i} className={i < playedBars ? 'is-played' : ''} style={{ height: `${Math.round(h * 100)}%` }} />
        ))}
      </div>

      {onRemove && (
        <button type="button" className="ssa-x" onClick={onRemove} title="移除音频" aria-label={`移除音频 ${name}`}>
          <X size={11} />
        </button>
      )}

      <audio
        ref={audioRef}
        src={url}
        preload="metadata"
        onEnded={() => setProgress(0)}
        onTimeUpdate={(e) => {
          const a = e.currentTarget
          setProgress(a.duration ? a.currentTime / a.duration : 0)
        }}
      />
    </div>
  )
}
