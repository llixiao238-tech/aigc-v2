import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  Check,
  FileText,
  Image as ImageIcon,
  Loader2,
  Maximize2,
  RefreshCw,
  Upload,
  X,
} from 'lucide-react'
import type {
  VisualChoiceCardData,
  VisualChoiceSubmitPayload,
  VisualChoiceUsageMode,
} from './agentTypes'

/* ==================== 零积分视觉参考选型卡（3 图选一 + 两档使用模式 + 换一批/上传） ==================== */
export function VisualChoiceCard({
  card,
  submitting,
  refreshing,
  uploading,
  onRefresh,
  onRetryOption,
  onUploadFile,
  onSubmit,
  onOpenNode,
  onRequestComposer,
  composerShown,
}: {
  card: VisualChoiceCardData
  submitting: boolean
  refreshing?: boolean
  uploading?: boolean
  onRefresh: () => void
  onRetryOption?: (optionId: string) => void
  onUploadFile: (file: File) => Promise<{ fileRef: string; url: string } | null>
  onSubmit: (payload: VisualChoiceSubmitPayload) => void
  onOpenNode?: (nodeId: number) => void
  onRequestComposer?: () => void
  composerShown?: boolean
}) {
  const isSuperseded = card.status === 'SUPERSEDED'
  const isAnswered = card.status === 'ANSWERED' || isSuperseded
  const [selectedId, setSelectedId] = useState<string>(() => card.selection?.optionId || '')
  const [uploadedRef, setUploadedRef] = useState<{ fileRef: string; url: string } | null>(null)
  const [usageMode, setUsageMode] = useState<VisualChoiceUsageMode>(
    () => card.selection?.usageMode || card.defaultUsageMode || 'EXTRACT_FEATURES',
  )
  const [customNote, setCustomNote] = useState('')
  const [brokenIds, setBrokenIds] = useState<Record<string, boolean>>({})
  const [retryingIds, setRetryingIds] = useState<Record<string, boolean>>({})
  const [lightbox, setLightbox] = useState<{
    url: string
    fallbackUrl?: string
    title: string
    summary?: string
  } | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // 换一批或单槽推图更新后重置失败/重试态
  useEffect(() => {
    setBrokenIds({})
    setRetryingIds({})
  }, [card.page, card.options])

  const generatingCount = card.options.filter((o) => o.generating || retryingIds[o.id]).length
  const readyCount = card.options.filter((o) => !o.generating && Boolean(o.imageUrl) && !brokenIds[o.id]).length
  const anyGenerating = Boolean(refreshing || generatingCount > 0)

  // 若选中的槽位重新进入生成中或失败态，自动取消选中防止误提交
  useEffect(() => {
    if (!selectedId || selectedId === '__uploaded__') return
    const target = card.options.find((o) => o.id === selectedId)
    if (!target || target.generating || (!target.imageUrl && target.sourceType === 'FAILED')) {
      setSelectedId('')
    }
  }, [card.options, selectedId])

  useEffect(() => {
    if (!lightbox) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightbox(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [lightbox])

  const aspectClass =
    card.aspectHint === 'portrait'
      ? 'is-portrait'
      : card.aspectHint === 'square'
        ? 'is-square'
        : 'is-landscape'

  const selectedOption = card.options.find((o) => o.id === selectedId)
  const selectedReady =
    selectedId === '__uploaded__'
      ? Boolean(uploadedRef)
      : Boolean(
          selectedOption &&
            !selectedOption.generating &&
            selectedOption.sourceType !== 'FAILED' &&
            (selectedOption.imageUrl || selectedOption.sourceType === 'NONE'),
        )
  const hasSelection = Boolean(selectedReady)
  const busy = Boolean(submitting || uploading)

  const handlePickFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const saved = await onUploadFile(file)
    if (saved) {
      setUploadedRef(saved)
      setSelectedId('__uploaded__')
      setUsageMode('DIRECT_REFERENCE')
    }
  }

  const handleConfirm = () => {
    if (busy || !hasSelection) return
    if (selectedId === '__uploaded__' && uploadedRef) {
      onSubmit({
        usageMode,
        customNote: customNote.trim() || undefined,
        uploadedFileRef: uploadedRef.fileRef,
        skipped: false,
      })
      return
    }
    onSubmit({
      optionId: selectedId,
      usageMode,
      customNote: customNote.trim() || undefined,
      skipped: false,
    })
  }

  const handleSkip = () => {
    if (busy) return
    onSubmit({
      usageMode: 'EXTRACT_FEATURES',
      customNote: customNote.trim() || undefined,
      skipped: true,
    })
  }

  const openOptionLightbox = (opt: VisualChoiceCardData['options'][number]) => {
    if (!opt.imageUrl) return
    const highResUrl = opt.proxyId
      ? `${opt.imageUrl}${opt.imageUrl.includes('?') ? '&' : '?'}orig=true`
      : opt.imageUrl
    setLightbox({
      url: highResUrl,
      fallbackUrl: opt.imageUrl,
      title: `${card.dimension} · ${opt.label}`,
      summary: opt.summary,
    })
  }

  return (
    <div className={`fws-agent-card fws-vref ${isAnswered ? 'is-settled' : ''}`}>
      <div className="fws-agent-card-head">
        <span className="fws-agent-card-title fws-vref-title">
          <span>{card.title || `视觉参考确认 · ${card.dimension}`}</span>
          {!isAnswered && card.stepHint && (
            <span className="fws-vref-step-pill">{card.stepHint}</span>
          )}
          {!isAnswered && anyGenerating ? (
            <span className="fws-vref-progress-pill">
              <Loader2 size={10} className="fws-spin" />
              <span>草稿绘制 {readyCount}/{card.options.length}</span>
            </span>
          ) : (
            !isAnswered && <span className="fws-vref-free-pill">0 积分</span>
          )}
        </span>
        {isAnswered ? (
          <span className="fws-badge is-seq">
            {isSuperseded ? '已跳过' : card.selection?.skipped ? '已跳过' : '已定调'}
          </span>
        ) : (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
            {onRequestComposer && (
              <button type="button" className="fws-apv-link" onClick={onRequestComposer}>
                {composerShown ? '收起输入' : '补充说明'}
              </button>
            )}
          </span>
        )}
      </div>

      {isSuperseded ? null : isAnswered ? (
        <div className="fws-vref-settled">
          {card.selection?.imageUrl && !card.selection.skipped && (
            <button
              type="button"
              className="fws-vref-settled-thumb"
              title="点击放大查看已选参考图"
              onClick={() =>
                setLightbox({
                  url: card.selection!.imageUrl!,
                  title: `${card.dimension} · ${card.selection!.label}`,
                  summary: card.selection!.summary,
                })
              }
            >
              <img src={card.selection.imageUrl} alt={card.selection.label} loading="lazy" />
            </button>
          )}
          <div className="fws-vref-settled-info">
            <div className="fws-vref-settled-row">
              <span className="fws-vref-settled-dim">{card.dimension}</span>
              <span className="fws-vref-settled-label">{card.selection?.label || '已确认'}</span>
            </div>
            <div className="fws-vref-settled-badges">
              {!card.selection?.skipped && (
                <span
                  className={`fws-vref-mode-pill ${
                    card.selection?.usageMode === 'DIRECT_REFERENCE' ? 'is-direct' : 'is-extract'
                  }`}
                >
                  {card.selection?.usageMode === 'DIRECT_REFERENCE' ? '直接作为参考' : '只提取特征'}
                </span>
              )}
              {card.selection?.sourceLabel && !card.selection.skipped && (
                <span className="fws-vref-src-pill">{card.selection.sourceLabel}</span>
              )}
              {card.selection?.docNodeId && onOpenNode && (
                <button
                  type="button"
                  className="fws-vref-doc-link"
                  onClick={() => onOpenNode(card.selection!.docNodeId!)}
                  title="打开《视觉参考设定》文档查看"
                >
                  <FileText size={11} />
                  <span>{card.selection.docTitle || '视觉参考设定'}</span>
                </button>
              )}
            </div>
            {card.selection?.customNote && (
              <div className="fws-vref-settled-note">补充：{card.selection.customNote}</div>
            )}
            {card.selection?.warning && (
              <div className="fws-vref-settled-warn">{card.selection.warning}</div>
            )}
          </div>
        </div>
      ) : (
        <>
          <div className={`fws-vref-grid ${card.options.length === 2 ? 'is-two' : ''}`}>
            {card.options.map((opt) => {
              const isSlotLoading = Boolean(refreshing || opt.generating || retryingIds[opt.id])
              const isSlotFailed = !isSlotLoading && (opt.sourceType === 'FAILED' || (!opt.imageUrl && opt.sourceType !== 'GENERATING'))
              const broken = Boolean(brokenIds[opt.id] || !opt.imageUrl)
              const canPick = !isSlotLoading && !isSlotFailed && !broken
              const selected = canPick && selectedId === opt.id
              return (
                <div
                  key={opt.id}
                  role={canPick ? 'button' : undefined}
                  tabIndex={canPick ? 0 : -1}
                  aria-disabled={!canPick}
                  className={`fws-vref-item ${selected ? 'is-selected' : ''} ${isSlotLoading ? 'is-loading' : ''} ${isSlotFailed ? 'is-failed' : ''}`}
                  onClick={() => {
                    if (canPick) setSelectedId(opt.id)
                  }}
                  onKeyDown={(e) => {
                    if (!canPick) return
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      setSelectedId(opt.id)
                    }
                  }}
                >
                  <div className={`fws-vref-media ${aspectClass}`}>
                    {isSlotLoading ? (
                      <div className="fws-vref-skeleton">
                        <Loader2 size={16} className="fws-spin" />
                        <span>{opt.sourceLabel === '重试生成中' ? '重试中…' : '绘制中…'}</span>
                      </div>
                    ) : broken || isSlotFailed ? (
                      <div className="fws-vref-empty">
                        <ImageIcon size={17} />
                        <span className="fws-vref-err-text">{opt.error || '加载失败'}</span>
                        {onRetryOption && (
                          <button
                            type="button"
                            className="fws-vref-retry-btn"
                            onClick={(e) => {
                              e.stopPropagation()
                              setRetryingIds((p) => ({ ...p, [opt.id]: true }))
                              onRetryOption(opt.id)
                            }}
                          >
                            <RefreshCw size={10.5} />
                            <span>重试</span>
                          </button>
                        )}
                      </div>
                    ) : (
                      <img
                        src={opt.imageUrl}
                        alt={opt.label}
                        loading="lazy"
                        className="fws-vref-img-fade"
                        onError={() => setBrokenIds((p) => ({ ...p, [opt.id]: true }))}
                      />
                    )}

                    {opt.sourceLabel && !broken && !isSlotLoading && !isSlotFailed && (
                      <span className="fws-vref-source">{opt.sourceLabel}</span>
                    )}

                    {!broken && !isSlotLoading && !isSlotFailed && opt.imageUrl && (
                      <button
                        type="button"
                        className="fws-vref-zoom"
                        title="查看大图"
                        onClick={(e) => {
                          e.stopPropagation()
                          openOptionLightbox(opt)
                        }}
                      >
                        <Maximize2 size={11} />
                      </button>
                    )}

                    {selected && (
                      <span className="fws-vref-check-badge" aria-hidden="true">
                        <Check size={11} />
                      </span>
                    )}
                  </div>

                  <div className="fws-vref-body">
                    <div className="fws-vref-item-label" title={opt.summary || opt.label}>
                      {opt.label}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>

          {uploadedRef && (
            <div
              role="button"
              tabIndex={0}
              className={`fws-vref-uploaded ${selectedId === '__uploaded__' ? 'is-selected' : ''}`}
              onClick={() => setSelectedId('__uploaded__')}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  setSelectedId('__uploaded__')
                }
              }}
            >
              <img src={uploadedRef.url} alt="我上传的参考图" />
              <div className="fws-vref-uploaded-meta">
                <strong>已上传参考图</strong>
              </div>
              {selectedId === '__uploaded__' && <Check size={13} style={{ color: 'var(--ws-accent)' }} />}
            </div>
          )}

          {/* 两档使用方式切换：只提取特征 / 直接作为生图参考 */}
          <div className="fws-vref-mode-box">
            <div className="fws-vref-mode-seg" role="radiogroup" aria-label="参考图使用方式">
              <button
                type="button"
                role="radio"
                aria-checked={usageMode === 'EXTRACT_FEATURES'}
                className={`fws-vref-mode-btn ${usageMode === 'EXTRACT_FEATURES' ? 'is-active' : ''}`}
                onClick={() => setUsageMode('EXTRACT_FEATURES')}
                title="仅将此方向的画面特征与标签写入设定和提示词，不直接把图片作为垫图"
              >
                <span>只提取特征</span>
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={usageMode === 'DIRECT_REFERENCE'}
                className={`fws-vref-mode-btn ${usageMode === 'DIRECT_REFERENCE' ? 'is-active' : ''}`}
                onClick={() => setUsageMode('DIRECT_REFERENCE')}
                title="写入设定文档，并在后续生图时直接把这张图作为参考图传入"
              >
                <span>直接作为参考</span>
              </button>
            </div>
          </div>

          <input
            className="fws-input"
            style={{ height: 28, fontSize: 11.5 }}
            placeholder="微调意见（可选）…"
            value={customNote}
            onChange={(e) => setCustomNote(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && hasSelection && !busy) {
                e.preventDefault()
                handleConfirm()
              }
            }}
          />

          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            style={{ display: 'none' }}
            onChange={(e) => void handlePickFile(e)}
          />

          <div className="fws-agent-card-foot fws-vref-foot">
            <div className="fws-vref-foot-left">
              <button
                type="button"
                className="fws-btn is-sm is-ghost"
                disabled={busy || anyGenerating}
                onClick={onRefresh}
                title="0 积分重新生成 3 张新的概念草稿"
              >
                <RefreshCw size={11.5} className={anyGenerating ? 'fws-spin' : ''} />
                <span>{anyGenerating ? '绘图中' : '换一批'}</span>
              </button>
              <button
                type="button"
                className="fws-btn is-sm is-ghost"
                disabled={busy}
                onClick={() => fileInputRef.current?.click()}
                title="上传你自己的本地图片作为视觉参考"
              >
                {uploading ? <Loader2 size={11.5} className="fws-spin" /> : <Upload size={11.5} />}
                <span>上传参考</span>
              </button>
              <button
                type="button"
                className="fws-apv-link"
                disabled={busy}
                onClick={handleSkip}
                title="不选参考图，直接由导演按文字继续"
              >
                跳过
              </button>
            </div>

            <button
              type="button"
              className="fws-btn is-sm is-cta"
              disabled={busy || !hasSelection}
              onClick={handleConfirm}
            >
              {submitting ? <Loader2 size={12} className="fws-spin" /> : <Check size={12.5} />}
              <span>
                {!hasSelection
                  ? '选图后继续'
                  : usageMode === 'DIRECT_REFERENCE'
                    ? '确认 · 直接作参考'
                    : '确认 · 提取特征'}
              </span>
            </button>
          </div>
        </>
      )}

      {lightbox &&
        createPortal(
          <div
            className="ws-v4-root fws-vref-lightbox-mask"
            role="dialog"
            aria-label={lightbox.title}
            onClick={() => setLightbox(null)}
          >
            <div className="fws-vref-lightbox" onClick={(e) => e.stopPropagation()}>
              <div className="fws-vref-lightbox-head">
                <div>
                  <div className="fws-vref-lightbox-title">{lightbox.title}</div>
                  {lightbox.summary && <div className="fws-vref-lightbox-sub">{lightbox.summary}</div>}
                </div>
                <button
                  type="button"
                  className="fws-vref-lightbox-close"
                  onClick={() => setLightbox(null)}
                  aria-label="关闭大图"
                >
                  <X size={16} />
                </button>
              </div>
              <div className="fws-vref-lightbox-body">
                <img
                  src={lightbox.url}
                  alt={lightbox.title}
                  onError={(e) => {
                    const img = e.currentTarget
                    if (lightbox.fallbackUrl && img.src !== lightbox.fallbackUrl) {
                      img.src = lightbox.fallbackUrl
                    }
                  }}
                />
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}
