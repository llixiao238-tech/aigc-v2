/* ============================ 画布灯箱预览（N51/N52） ============================ */
/* 图片原尺寸大图 / 视频播放 / 音频播放 / 文本放大预览并编辑；Esc 关闭（N60）。
   图片与视频为纯展示浮层；文本带草稿态，保存时通过 onSave 回写节点。 */

import { useEffect, useState } from 'react'
import { X } from 'lucide-react'

export type LightboxTarget = {
  kind: 'image' | 'video' | 'audio' | 'text'
  /** 展示地址（/api/files/… 或 objectURL）；text 时为空串 */
  src: string
  title?: string
  /** 附加说明（如素材来源、类别等信息） */
  subtitle?: string
  /** text 放大预览：正文内容 */
  content?: string
  /** text 放大预览：对应画布节点 id，保存时用于回写 */
  nodeId?: string
}

type Props = {
  target: LightboxTarget
  onClose: () => void
  /** 视频下载地址（可选，画布节点带 fileRef 时提供） */
  downloadUrl?: string
  /** 文本放大预览保存回调（kind === 'text' 时提供） */
  onSave?: (content: string) => void
}

export default function CanvasLightbox({ target, onClose, downloadUrl, onSave }: Props) {
  const [draft, setDraft] = useState(target.content ?? '')

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div
      data-canvas-no-zoom
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1200,
        background: 'rgba(0,0,0,0.88)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 12,
      }}
      onClick={onClose}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          maxWidth: '90vw',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
          <div style={{ color: '#f2f2f4', fontSize: 14, opacity: 0.9, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {target.title || (target.kind === 'video' ? '视频预览' : target.kind === 'audio' ? '音频预览' : target.kind === 'text' ? '文本放大预览' : '图片预览')}
          </div>
          {target.subtitle && (
            <div style={{ color: 'rgba(242,242,244,0.6)', fontSize: 11.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {target.subtitle}
            </div>
          )}
        </div>
        {target.kind === 'text' && onSave && (
          <button
            onClick={() => {
              onSave(draft)
              onClose()
            }}
            title="保存并关闭 (Ctrl+Enter)"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              height: 28,
              padding: '0 14px',
              borderRadius: 8,
              border: '1px solid rgba(139,92,246,0.45)',
              background: 'rgba(139,92,246,0.18)',
              color: '#e9d5ff',
              fontSize: 13,
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            保存 (Ctrl+Enter)
          </button>
        )}
        <button
          onClick={onClose}
          title="关闭 (Esc)"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 28,
            height: 28,
            borderRadius: 8,
            border: '1px solid rgba(255,255,255,0.18)',
            background: 'rgba(255,255,255,0.06)',
            color: '#f2f2f4',
            cursor: 'pointer',
            flexShrink: 0,
          }}
        >
          <X size={15} />
        </button>
      </div>
      <div style={{ maxWidth: '92vw', maxHeight: '82vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }} onClick={(e) => e.stopPropagation()}>
        {target.kind === 'image' ? (
          <img src={target.src} alt={target.title || ''} style={{ maxWidth: '92vw', maxHeight: '82vh', objectFit: 'contain', borderRadius: 8 }} />
        ) : target.kind === 'text' ? (
          <textarea
            autoFocus
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
                event.preventDefault()
                onSave?.(draft)
                onClose()
              }
            }}
            placeholder="正文为空，直接输入内容…"
            style={{
              width: '78vw',
              maxWidth: 1080,
              height: '60vh',
              background: 'rgba(255,255,255,0.05)',
              border: '1px solid rgba(255,255,255,0.14)',
              borderRadius: 12,
              color: '#f2f2f4',
              fontSize: 15,
              lineHeight: 1.7,
              padding: 20,
              resize: 'none',
              outline: 'none',
              fontFamily: 'inherit',
              whiteSpace: 'pre-wrap',
            }}
          />
        ) : target.kind === 'audio' ? (
          <audio src={target.src} controls autoPlay style={{ width: '60vw', maxWidth: 520 }} />
        ) : (
          // 浏览器原生播放（N52：不抽帧、无封面生成）
          <video src={target.src} controls autoPlay style={{ maxWidth: '92vw', maxHeight: '82vh', borderRadius: 8, background: '#000' }} />
        )}
      </div>
      {target.kind === 'video' && downloadUrl && (
        <a
          href={downloadUrl}
          download
          onClick={(e) => e.stopPropagation()}
          style={{ color: '#c4b5fd', fontSize: 13, textDecoration: 'none', border: '1px solid rgba(139,92,246,0.4)', padding: '6px 14px', borderRadius: 8 }}
        >
          下载视频
        </a>
      )}
    </div>
  )
}
