import React, { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown, Info } from 'lucide-react'
import {
  MODEL_CATALOG,
  ModelBrandIcon,
  clampResolutionToSpec,
  findModelCatalogItem,
  getModelParamSpec,
  type ModelCatalogItem,
} from '../workspace/modelCatalog'
import { MEDIA_RATIOS, mediaSettingsSummary } from '../workspace/mediaRatios'
import { getBodyZoom, getFixedViewport } from '../workspace/menuPosition'
import { resolveMediaUrl } from '../../lib/mediaUrl'

/* ============================================================================
   首页底部参数控件（严格复用画布卡片的前端逻辑与数据结构）
   - 仅保留 2 个触发器：
     1) `[品牌图标] 模型名 ∨`（支持在浮层内切 图像 / 视频 + 悬停侧显 ModelSpecCard）
     2) `16:9 · 2k ∨` / `16:9 · 5s · 1080p ∨`（比例图示网格 · 时长滑杆 · 分辨率 · 音频）
   ============================================================================ */

const FALLBACK_VIDEO_RESOLUTIONS = ['480P', '768P', '1080P']
const FALLBACK_IMAGE_RESOLUTIONS = ['1K', '2K']

function RatioGlyph({ w, h }: { w: number; h: number }) {
  const MAX_W = 24
  const MAX_H = 16
  const k = Math.min(MAX_W / w, MAX_H / h)
  return (
    <span
      className="fh-ratio-glyph"
      style={{ width: Math.round(w * k), height: Math.round(h * k) }}
    />
  )
}

export interface HomeMediaParams {
  model: string
  ratio: string
  resolution: string
  durationSec: number
  audioOn: boolean
}

/* --------------------- 1. 模型选择器（仅已接通模型 · 真实品牌 Logo · 暗房规格卡） --------------------- */

function HomeModelSpecCard({ model }: { model: ModelCatalogItem }) {
  const spec = getModelParamSpec(model.id, model.outputKind)
  const outLabel = model.outputKind === 'VIDEO' ? '视频' : '图像'
  const refItems = model.multimodalSpec
    .split(/\s*\+\s*/)
    .map((s) => s.trim())
    .filter(Boolean)

  return (
    <div
      className="fh-hspec"
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="fh-hspec-head">
        <div className="fh-hspec-brand">
          <ModelBrandIcon vendor={model.vendor} modelId={model.id} size={24} />
          <span className="fh-hspec-name">{model.name}</span>
        </div>
        <span className="fh-hspec-modality">{outLabel}</span>
      </div>

      <div className="fh-hspec-specs">
        {spec.aspects.length > 0 && (
          <div className="fh-hspec-row">
            <span className="fh-hspec-label">比例</span>
            <div className="fh-hspec-chips">
              {spec.aspects.map((ratio) => (
                <span key={ratio} className="fh-hspec-chip fh-tabular">
                  {ratio}
                </span>
              ))}
            </div>
          </div>
        )}

        {spec.resolutions.length > 0 && (
          <div className="fh-hspec-row">
            <span className="fh-hspec-label">清晰度</span>
            <div className="fh-hspec-chips">
              {spec.resolutions.map((res) => (
                <span key={res} className="fh-hspec-chip fh-tabular">
                  {res}
                </span>
              ))}
            </div>
          </div>
        )}

        {refItems.length > 0 && (
          <div className="fh-hspec-row">
            <span className="fh-hspec-label">参考</span>
            <div className="fh-hspec-chips">
              {refItems.map((item) => (
                <span key={item} className="fh-hspec-chip is-ref">
                  {item}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="fh-hspec-samples">
        {model.samples.map((src, idx) => (
          <div key={idx} className="fh-hspec-sample">
            <img src={resolveMediaUrl(src)} alt="" loading="lazy" decoding="async" draggable={false} />
          </div>
        ))}
      </div>
    </div>
  )
}

export function HomeModelPicker({
  value,
  open,
  onToggle,
  onClose,
  onSelect,
}: {
  value: string
  open: boolean
  onToggle: () => void
  onClose: () => void
  onSelect: (model: ModelCatalogItem) => void
}) {
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [hoveredId, setHoveredId] = useState<string | null>(null)
  const [anchor, setAnchor] = useState<{ left: number; top: number; bottom: number } | null>(null)

  const currentModel = useMemo(
    () => findModelCatalogItem(value) ?? MODEL_CATALOG[0],
    [value],
  )

  const [modality, setModality] = useState<'IMAGE' | 'VIDEO'>(
    currentModel.outputKind === 'VIDEO' ? 'VIDEO' : 'IMAGE',
  )

  useEffect(() => {
    if (currentModel.outputKind === 'IMAGE' || currentModel.outputKind === 'VIDEO') {
      setModality(currentModel.outputKind)
    }
  }, [currentModel.outputKind])

  // 仅展示平台已真实接通的模型
  const models = useMemo(() => {
    const toolTarget = modality === 'VIDEO' ? 'video.generate' : 'image.generate'
    return MODEL_CATALOG.filter((m) => m.backendReady && m.toolIds.includes(toolTarget))
  }, [modality])

  const hoveredModel = useMemo(
    () =>
      (hoveredId ? models.find((m) => m.id === hoveredId) : null) ||
      models.find((m) => m.id === value) ||
      models[0] ||
      null,
    [hoveredId, models, value],
  )

  useEffect(() => {
    if (!open) return
    const update = () => {
      const r = triggerRef.current?.getBoundingClientRect()
      if (!r) return
      const z = getBodyZoom()
      setAnchor({ left: r.left / z, top: r.top / z, bottom: r.bottom / z })
    }
    update()
    setHoveredId(value)
    const onDocDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null
      if (triggerRef.current?.contains(target)) return
      if (target?.closest('.fh-portal-pop')) return
      onClose()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('mousedown', onDocDown)
    window.addEventListener('keydown', onKey)
    window.addEventListener('resize', update)
    return () => {
      window.removeEventListener('mousedown', onDocDown)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', update)
    }
  }, [open, value, onClose])

  const { width: vw, height: vh } = open ? getFixedViewport() : { width: 1280, height: 800 }
  const listW = Math.min(296, vw - 24)
  const cardW = 412
  const gap = 10
  const canFitSpec = vw >= 740
  const totalW = canFitSpec ? listW + gap + cardW : listW
  const listLeft = anchor ? Math.max(12, Math.min(anchor.left, vw - totalW - 12)) : 20
  const specLeft = listLeft + listW + gap
  const bottomOffset = anchor ? Math.max(10, vh - anchor.top + 10) : 72
  const listMaxH = Math.max(220, Math.min(396, vh - bottomOffset - 68))

  const renderRow = (m: ModelCatalogItem) => {
    const active = m.id === value
    const isHov = hoveredModel?.id === m.id
    return (
      <button
        key={m.id}
        type="button"
        className={`fh-mp-row ${active ? 'is-selected' : ''} ${isHov ? 'is-hovered' : ''}`}
        onMouseEnter={() => setHoveredId(m.id)}
        onClick={(e) => {
          e.stopPropagation()
          onSelect(m)
          onClose()
        }}
      >
        <ModelBrandIcon vendor={m.vendor} modelId={m.id} size={20} />
        <span className="fh-mp-row-name">{m.name}</span>
        {active && <Check size={14} strokeWidth={2.4} className="fh-mp-check" />}
      </button>
    )
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={`fh-param-trigger ${open ? 'is-open' : ''}`}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={(e) => {
          e.stopPropagation()
          onToggle()
        }}
      >
        <ModelBrandIcon vendor={currentModel.vendor} modelId={currentModel.id} size={16} />
        <span className="fh-param-label">{currentModel.shortName || currentModel.name}</span>
        <ChevronDown size={12} className="fh-param-caret" />
      </button>

      {open &&
        anchor &&
        createPortal(
          <div className="fh-portal-root" style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 320 }}>
            <div
              className="fh-portal-pop fh-mp-pop"
              style={{ position: 'fixed', left: listLeft, bottom: bottomOffset, width: listW, pointerEvents: 'auto' }}
              onClick={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
            >
              <div className="fh-mp-head">
                <div className="fh-mp-tabs" role="tablist">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={modality === 'IMAGE'}
                    className={`fh-mp-tab ${modality === 'IMAGE' ? 'is-active' : ''}`}
                    onClick={() => setModality('IMAGE')}
                  >
                    图像
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={modality === 'VIDEO'}
                    className={`fh-mp-tab ${modality === 'VIDEO' ? 'is-active' : ''}`}
                    onClick={() => setModality('VIDEO')}
                  >
                    视频
                  </button>
                </div>
              </div>

              <div className="fh-mp-list" style={{ maxHeight: listMaxH }}>
                {models.map(renderRow)}
              </div>
            </div>

            {canFitSpec && hoveredModel && (
              <div
                className="fh-portal-pop fh-spec-wrap"
                style={{ position: 'fixed', left: specLeft, bottom: bottomOffset, width: cardW, pointerEvents: 'auto' }}
              >
                <HomeModelSpecCard model={hoveredModel} />
              </div>
            )}
          </div>,
          document.body,
        )}
    </>
  )
}

/* --------------------- 2. 图像 / 视频规格设置浮层（复用 MediaSettingsPopover 逻辑） --------------------- */

export function HomeMediaSettingsButton({
  kind,
  params,
  open,
  onToggle,
  onClose,
  onUpdate,
}: {
  kind: 'image' | 'video'
  params: HomeMediaParams
  open: boolean
  onToggle: () => void
  onClose: () => void
  onUpdate: (patch: Partial<HomeMediaParams>) => void
}) {
  const btnRef = useRef<HTMLButtonElement>(null)
  const [anchor, setAnchor] = useState<{ left: number; top: number; bottom: number } | null>(null)

  useEffect(() => {
    if (!open) return
    const update = () => {
      const r = btnRef.current?.getBoundingClientRect()
      if (!r) return
      const z = getBodyZoom()
      setAnchor({ left: r.left / z, top: r.top / z, bottom: r.bottom / z })
    }
    update()
    const onDocDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null
      if (btnRef.current?.contains(target)) return
      if (target?.closest('.fh-portal-pop')) return
      onClose()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('mousedown', onDocDown)
    window.addEventListener('keydown', onKey)
    window.addEventListener('resize', update)
    return () => {
      window.removeEventListener('mousedown', onDocDown)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', update)
    }
  }, [open, onClose])

  const spec = getModelParamSpec(params.model ?? null, kind === 'video' ? 'VIDEO' : 'IMAGE')
  const fallbackResolutions = kind === 'video' ? FALLBACK_VIDEO_RESOLUTIONS : FALLBACK_IMAGE_RESOLUTIONS
  const resolutions = spec.resolutions.length > 0 ? spec.resolutions : fallbackResolutions
  const resolution = clampResolutionToSpec(params.resolution || resolutions[0], spec) || resolutions[0]
  const ratios = MEDIA_RATIOS.filter(
    (r) => r.value === 'auto' || spec.aspects.length === 0 || spec.aspects.includes(r.value),
  )
  const durationMin = spec.minSec ?? 4
  const durationMax = kind === 'video' ? (spec.maxSec ?? 12) : 0
  const durationSec = Math.min(durationMax, Math.max(durationMin, params.durationSec || 5))

  const { width: vw, height: vh } = open ? getFixedViewport() : { width: 1280, height: 800 }
  const popW = Math.min(292, vw - 24)
  const left = anchor ? Math.max(12, Math.min(anchor.left, vw - popW - 12)) : 20
  const bottomOffset = anchor ? Math.max(10, vh - anchor.top + 8) : 72

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className={`fh-param-trigger fh-tabular ${open ? 'is-open' : ''}`}
        aria-expanded={open}
        aria-haspopup="dialog"
        title={kind === 'video' ? '视频设置：比例 · 时长 · 分辨率 · 音频' : '图像设置：比例 · 分辨率'}
        onClick={(e) => {
          e.stopPropagation()
          onToggle()
        }}
      >
        <span className="fh-param-label">
          {mediaSettingsSummary(kind, { ratio: params.ratio, resolution, durationSec })}
        </span>
        <ChevronDown size={12} className="fh-param-caret" />
      </button>

      {open &&
        anchor &&
        createPortal(
          <div className="fh-portal-root" style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 320 }}>
            <div
              className="fh-portal-pop fh-msp-pop"
              style={{ position: 'fixed', left, bottom: bottomOffset, width: popW, pointerEvents: 'auto' }}
              onClick={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
            >
              <div className="fh-msp-title">{kind === 'video' ? '视频设置' : '图像设置'}</div>

              <div className="fh-msp-sec">
                <div className="fh-msp-label">
                  <span>宽高比</span>
                  <Info size={11} className="fh-msp-info" />
                </div>
                <div className="fh-msp-ratio-grid">
                  {ratios.map((r) => (
                    <button
                      key={r.value}
                      type="button"
                      className={`fh-msp-ratio-card ${(params.ratio || '16:9') === r.value ? 'is-on' : ''}`}
                      onClick={() => onUpdate({ ratio: r.value })}
                    >
                      {r.value === 'auto' ? (
                        <span className="fh-msp-ratio-auto">Auto</span>
                      ) : (
                        <>
                          <RatioGlyph w={r.w} h={r.h} />
                          <span className="fh-msp-ratio-text fh-tabular">{r.label}</span>
                        </>
                      )}
                    </button>
                  ))}
                </div>
              </div>

              {kind === 'video' && (
                <div className="fh-msp-sec">
                  <div className="fh-msp-label">
                    <span>时长</span>
                    <span className="fh-msp-val fh-tabular">{durationSec}s</span>
                  </div>
                  <input
                    type="range"
                    className="fh-msp-range"
                    min={durationMin}
                    max={durationMax}
                    step={1}
                    value={durationSec}
                    onChange={(e) => onUpdate({ durationSec: Number(e.target.value) })}
                  />
                </div>
              )}

              {resolutions.length > 0 && (
                <div className="fh-msp-sec">
                  <div className="fh-msp-label">
                    <span>分辨率</span>
                  </div>
                  <div className="fh-msp-pills">
                    {resolutions.map((v) => (
                      <button
                        key={v}
                        type="button"
                        className={`fh-msp-pill ${resolution === v ? 'is-on' : ''}`}
                        onClick={() => onUpdate({ resolution: v })}
                      >
                        {v.toLowerCase()}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {kind === 'video' && (
                <div className="fh-msp-sec is-row">
                  <div className="fh-msp-label">
                    <span>音频</span>
                  </div>
                  <button
                    type="button"
                    className={`fh-toggle ${params.audioOn ? 'is-on' : ''}`}
                    aria-pressed={params.audioOn}
                    onClick={() => onUpdate({ audioOn: !params.audioOn })}
                  />
                </div>
              )}
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}
