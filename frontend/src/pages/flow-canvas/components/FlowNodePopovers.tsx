import React, { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'
import { resolveMediaUrl } from '../../../lib/mediaUrl'
import { MEDIA_RATIOS, mediaSettingsSummary } from '../../workspace/mediaRatios'
import {
  ModelBrandIcon,
  alignMediaParamsForModel,
  clampResolutionToSpec,
  findModelCatalogItem,
  getModelParamSpec,
  type ModelCatalogItem,
} from '../../workspace/modelCatalog'
import { nodePopover } from '../../workspace/nodePopovers'
import { getNodeModality, getPrimaryTake, isContainerType, type WorkspaceNode } from '../../workspace/types'
import type { ModalityKind } from '../../workspace/atomicTools'
import type { FlowCanvasNode, WorkflowNodeParams } from '../types'
import {
  SculptAudioIcon,
  SculptCheckIcon,
  SculptChevronIcon,
  SculptImageIcon,
  SculptPlusIcon,
  SculptTextIcon,
  SculptVideoIcon,
} from './FlowSculptIcons'

const FALLBACK_VIDEO_RESOLUTIONS = ['720P', '768P', '1080P']
const FALLBACK_IMAGE_RESOLUTIONS = ['1K', '2K']

/** 按真实宽高比渲染圆角取景框图腾（纯视觉表达，零多余解释文字） */
function RatioGlyph({ w, h }: { w: number; h: number }) {
  const MAX_W = 24
  const MAX_H = 16
  const k = Math.min(MAX_W / w, MAX_H / h)
  return (
    <span
      className="fc-ratio-glyph"
      style={{ width: Math.round(w * k), height: Math.round(h * k) }}
    />
  )
}

/** 暗房模型规格侧卡（纯黑白暗房 × 真实原厂品牌 Logo × 零噪音完整规格） */
export function FlowModelSpecCard({ model }: { model: ModelCatalogItem }) {
  const spec = getModelParamSpec(model.id, model.outputKind)
  const outLabel = model.outputKind === 'VIDEO' ? '视频' : '图像'
  const refItems = model.multimodalSpec
    .split(/\s*\+\s*/)
    .map((s) => s.trim())
    .filter(Boolean)

  return (
    <motion.div
      className="fc-mspec"
      initial={{ opacity: 0, x: -6, scale: 0.97 }}
      animate={{ opacity: 1, x: 0, scale: 1 }}
      exit={{ opacity: 0, x: -4, scale: 0.98 }}
      transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onMouseUp={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      <div className="fc-mspec-head">
        <div className="fc-mspec-brand">
          <ModelBrandIcon vendor={model.vendor} modelId={model.id} size={22} />
          <span className="fc-mspec-name">{model.name}</span>
        </div>
        <span className="fc-mspec-mod">{outLabel}</span>
      </div>

      <div className="fc-mspec-rows">
        {spec.aspects.length > 0 && (
          <div className="fc-mspec-row">
            <span className="fc-mspec-k">比例</span>
            <div className="fc-mspec-chips">
              {spec.aspects.map((r) => (
                <span key={r} className="fc-mspec-chip tabular">
                  {r}
                </span>
              ))}
            </div>
          </div>
        )}

        {spec.resolutions.length > 0 && (
          <div className="fc-mspec-row">
            <span className="fc-mspec-k">清晰度</span>
            <div className="fc-mspec-chips">
              {spec.resolutions.map((res) => (
                <span key={res} className="fc-mspec-chip tabular">
                  {res}
                </span>
              ))}
            </div>
          </div>
        )}

        {refItems.length > 0 && (
          <div className="fc-mspec-row">
            <span className="fc-mspec-k">参考</span>
            <div className="fc-mspec-chips">
              {refItems.map((item) => (
                <span key={item} className="fc-mspec-chip is-ref">
                  {item}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="fc-mspec-samples">
        {model.samples.map((src, i) => (
          <div key={i} className="fc-mspec-sample">
            <img src={resolveMediaUrl(src, { w: 320 })} alt="" loading="lazy" decoding="async" draggable={false} />
          </div>
        ))}
      </div>
    </motion.div>
  )
}

/* ============================================================================
   1. 节点模型选择器（原厂品牌 Logo + 已接通清单 + 侧浮暗房规格卡）
   ============================================================================ */
export function FlowModelPicker({
  value,
  models,
  currentParams,
  onSelect,
}: {
  value: string
  models: ModelCatalogItem[]
  currentParams: WorkflowNodeParams
  onSelect: (patch: Partial<WorkflowNodeParams>) => void
}) {
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [hoveredId, setHoveredId] = useState<string | null>(null)
  const [anchor, setAnchor] = useState<{ left: number; top: number; bottom: number } | null>(null)
  const popIdRef = useRef(`fc_mp_${Math.random().toString(36).slice(2)}`)

  useEffect(
    () =>
      nodePopover.subscribe((cur) => {
        if (cur !== popIdRef.current) setOpen(false)
      }),
    [],
  )

  useEffect(() => {
    if (open) nodePopover.open(popIdRef.current)
    else nodePopover.close(popIdRef.current)
  }, [open])

  const connectedModels = useMemo(() => {
    const ready = models.filter((m) => m.backendReady)
    return ready.length ? ready : models
  }, [models])

  const currentModel = useMemo(
    () =>
      connectedModels.find((m) => m.id === value) ||
      findModelCatalogItem(value) ||
      connectedModels[0],
    [connectedModels, value],
  )

  const hoveredModel = useMemo(
    () =>
      (hoveredId ? connectedModels.find((m) => m.id === hoveredId) : null) ||
      currentModel ||
      null,
    [hoveredId, connectedModels, currentModel],
  )

  useEffect(() => {
    if (!open) return
    const update = () => {
      const r = triggerRef.current?.getBoundingClientRect()
      if (!r) return
      setAnchor({ left: r.left, top: r.top, bottom: r.bottom })
    }
    update()
    const onDocDown = (e: MouseEvent) => {
      const t = e.target as HTMLElement | null
      if (triggerRef.current?.contains(t)) return
      if (t?.closest('.fc-portal-pop')) return
      setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('mousedown', onDocDown)
    window.addEventListener('keydown', onKey)
    window.addEventListener('resize', update)
    return () => {
      window.removeEventListener('mousedown', onDocDown)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', update)
    }
  }, [open])

  if (!currentModel && !connectedModels.length) return null

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800
  const listW = Math.min(256, vw - 24)
  const cardW = Math.min(340, vw - 24)
  const gap = 10
  const canFitSpec = vw >= 720
  const estListH = Math.min(350, connectedModels.length * 40 + 18)
  const estSpecH = 312
  const listLeft = anchor
    ? Math.max(12, Math.min(anchor.left, vw - listW - 12))
    : 20
  const openAbove = Boolean(
    anchor && anchor.bottom + 8 + Math.max(estListH, canFitSpec ? estSpecH : 0) > vh - 16 && anchor.top > 240,
  )
  const specOnRight = listLeft + listW + gap + cardW <= vw - 12
  const specLeft = specOnRight
    ? listLeft + listW + gap
    : Math.max(12, listLeft - cardW - gap)

  const listStyle: React.CSSProperties =
    openAbove && anchor
      ? { position: 'fixed', left: listLeft, bottom: Math.max(14, Math.min(vh - anchor.top + 8, vh - estListH - 14)), width: listW }
      : { position: 'fixed', left: listLeft, top: anchor ? Math.max(14, Math.min(anchor.bottom + 8, vh - estListH - 14)) : 80, width: listW }

  const specStyle: React.CSSProperties =
    openAbove && anchor
      ? { position: 'fixed', left: specLeft, bottom: Math.max(14, Math.min(vh - anchor.top + 8, vh - estSpecH - 14)), width: cardW }
      : { position: 'fixed', left: specLeft, top: anchor ? Math.max(14, Math.min(anchor.bottom + 8, vh - estSpecH - 14)) : 80, width: cardW }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={`fc-ctrl-pill is-model ${open ? 'is-open' : ''}`}
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={(e) => {
          e.stopPropagation()
          const r = e.currentTarget.getBoundingClientRect()
          setAnchor({ left: r.left, top: r.top, bottom: r.bottom })
          setHoveredId(value)
          setOpen((v) => !v)
        }}
      >
        <ModelBrandIcon vendor={currentModel?.vendor} modelId={value} size={16} />
        <span className="fc-ctrl-label">{currentModel?.shortName || currentModel?.name || value}</span>
        <SculptChevronIcon size={11} dir={open ? 'up' : 'down'} className="fc-ctrl-caret" />
      </button>

      {createPortal(
        <AnimatePresence>
          {open && anchor && (
            <div className="fc-portal-root" style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 320 }}>
              <motion.div
                className="fc-portal-pop fc-mp-pop"
                style={{ ...listStyle, pointerEvents: 'auto' }}
                role="listbox"
                initial={{ opacity: 0, y: openAbove ? 6 : -6, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: openAbove ? 4 : -4, scale: 0.97 }}
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                onClick={(e) => e.stopPropagation()}
                onMouseDown={(e) => e.stopPropagation()}
                onMouseUp={(e) => e.stopPropagation()}
                onWheel={(e) => e.stopPropagation()}
              >
                <div className="fc-mp-list">
                  {connectedModels.map((m) => {
                    const active = m.id === value
                    const hovered = hoveredModel?.id === m.id
                    return (
                      <button
                        key={m.id}
                        type="button"
                        role="option"
                        aria-selected={active}
                        className={`fc-mp-row ${active ? 'is-selected' : ''} ${hovered ? 'is-hovered' : ''}`}
                        onMouseEnter={() => setHoveredId(m.id)}
                        onClick={(e) => {
                          e.stopPropagation()
                          const aligned = alignMediaParamsForModel(m.id, {
                            ratio: currentParams.ratio,
                            resolution: currentParams.resolution,
                            durationSec: currentParams.durationSec,
                          })
                          onSelect({
                            model: m.id,
                            cost: m.cost,
                            ...(aligned.ratio ? { ratio: aligned.ratio } : {}),
                            ...(aligned.resolution ? { resolution: aligned.resolution } : {}),
                            ...(aligned.durationSec != null ? { durationSec: aligned.durationSec } : {}),
                          })
                          setOpen(false)
                        }}
                      >
                        <ModelBrandIcon vendor={m.vendor} modelId={m.id} size={20} />
                        <span className="fc-mp-name">{m.name}</span>
                        {active && <SculptCheckIcon size={13} className="fc-mp-check" />}
                      </button>
                    )
                  })}
                </div>
              </motion.div>

              {canFitSpec && hoveredModel && (
                <div className="fc-portal-pop" style={{ ...specStyle, pointerEvents: 'auto' }}>
                  <FlowModelSpecCard model={hoveredModel} />
                </div>
              )}
            </div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </>
  )
}

/* ============================================================================
   2. 图像 / 视频规格设置二级浮层（比例图腾网格 · 清晰度 · 时长滑杆 · 音频开关）
   ============================================================================ */
export function FlowMediaSettingsPopover({
  kind,
  params,
  onUpdate,
}: {
  kind: 'image' | 'video'
  params: WorkflowNodeParams
  onUpdate: (patch: Partial<WorkflowNodeParams>) => void
}) {
  const btnRef = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [anchor, setAnchor] = useState<{ left: number; top: number; bottom: number } | null>(null)
  const popIdRef = useRef(`fc_msp_${Math.random().toString(36).slice(2)}`)

  useEffect(
    () =>
      nodePopover.subscribe((cur) => {
        if (cur !== popIdRef.current) setOpen(false)
      }),
    [],
  )

  useEffect(() => {
    if (open) nodePopover.open(popIdRef.current)
    else nodePopover.close(popIdRef.current)
  }, [open])

  useEffect(() => {
    if (!open) return
    const update = () => {
      const r = btnRef.current?.getBoundingClientRect()
      if (!r) return
      setAnchor({ left: r.left, top: r.top, bottom: r.bottom })
    }
    update()
    const onDocDown = (e: MouseEvent) => {
      const t = e.target as HTMLElement | null
      if (btnRef.current?.contains(t)) return
      if (t?.closest('.fc-portal-pop')) return
      setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('mousedown', onDocDown)
    window.addEventListener('keydown', onKey)
    window.addEventListener('resize', update)
    return () => {
      window.removeEventListener('mousedown', onDocDown)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', update)
    }
  }, [open])

  const spec = getModelParamSpec(params.model ?? null, kind === 'video' ? 'VIDEO' : 'IMAGE')
  const fallbackResolutions = kind === 'video' ? FALLBACK_VIDEO_RESOLUTIONS : FALLBACK_IMAGE_RESOLUTIONS
  const resolutions = spec.resolutions.length > 0 ? spec.resolutions : fallbackResolutions
  const resolution = clampResolutionToSpec(params.resolution || resolutions[0], spec) || resolutions[0]
  const ratios = MEDIA_RATIOS.filter(
    (r) => r.value === 'auto' || spec.aspects.length === 0 || spec.aspects.includes(r.value),
  )
  const durationMin = spec.minSec ?? 4
  const durationMax = kind === 'video' ? (spec.maxSec ?? 12) : 0
  const durationSec = kind === 'video' ? Math.min(durationMax, Math.max(durationMin, params.durationSec || 5)) : 0
  const audioOn = params.audioOn ?? true

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800
  const popW = Math.min(288, vw - 24)
  const estH = kind === 'video' ? 350 : 240
  const left = anchor ? Math.max(12, Math.min(anchor.left, vw - popW - 12)) : 20
  const openAbove = Boolean(
    anchor && anchor.bottom + 8 + estH > vh - 16 && anchor.top > estH + 24,
  )
  const popStyle: React.CSSProperties =
    openAbove && anchor
      ? { position: 'fixed', left, bottom: Math.max(14, Math.min(vh - anchor.top + 8, vh - estH - 14)), width: popW }
      : { position: 'fixed', left, top: anchor ? Math.max(14, Math.min(anchor.bottom + 8, vh - estH - 14)) : 80, width: popW }

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className={`fc-ctrl-pill tabular ${open ? 'is-open' : ''}`}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={(e) => {
          e.stopPropagation()
          const r = e.currentTarget.getBoundingClientRect()
          setAnchor({ left: r.left, top: r.top, bottom: r.bottom })
          setOpen((v) => !v)
        }}
      >
        <span className="fc-ctrl-label">
          {mediaSettingsSummary(kind, { ratio: params.ratio, resolution, durationSec })}
        </span>
        {kind === 'video' && (
          <span
            className={`fc-audio-dot ${audioOn ? 'is-on' : ''}`}
            aria-hidden="true"
            title={audioOn ? '含音频' : '静音'}
          />
        )}
        <SculptChevronIcon size={11} dir={open ? 'up' : 'down'} className="fc-ctrl-caret" />
      </button>

      {createPortal(
        <AnimatePresence>
          {open && anchor && (
            <div className="fc-portal-root" style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 320 }}>
              <motion.div
                className="fc-portal-pop fc-msp-pop"
                style={{ ...popStyle, pointerEvents: 'auto' }}
                initial={{ opacity: 0, y: openAbove ? 6 : -6, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: openAbove ? 4 : -4, scale: 0.97 }}
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                onClick={(e) => e.stopPropagation()}
                onMouseDown={(e) => e.stopPropagation()}
                onMouseUp={(e) => e.stopPropagation()}
                onWheel={(e) => e.stopPropagation()}
              >
                <div className="fc-msp-sec">
                  <div className="fc-msp-label">比例</div>
                  <div className="fc-msp-ratio-grid">
                    {ratios.map((r) => (
                      <button
                        key={r.value}
                        type="button"
                        className={`fc-msp-ratio-card ${(params.ratio || '16:9') === r.value ? 'is-on' : ''}`}
                        onClick={() => onUpdate({ ratio: r.value })}
                      >
                        {r.value === 'auto' ? (
                          <span className="fc-msp-ratio-auto">Auto</span>
                        ) : (
                          <>
                            <RatioGlyph w={r.w} h={r.h} />
                            <span className="fc-msp-ratio-text tabular">{r.label}</span>
                          </>
                        )}
                      </button>
                    ))}
                  </div>
                </div>

                {resolutions.length > 0 && (
                  <div className="fc-msp-sec">
                    <div className="fc-msp-label">清晰度</div>
                    <div className="fc-msp-pills">
                      {resolutions.map((v) => (
                        <button
                          key={v}
                          type="button"
                          className={`fc-msp-pill tabular ${resolution === v ? 'is-on' : ''}`}
                          onClick={() => onUpdate({ resolution: v })}
                        >
                          {v}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {kind === 'video' && (
                  <div className="fc-msp-sec">
                    <div className="fc-msp-label is-split">
                      <span>时长</span>
                      <span className="fc-msp-val tabular">{durationSec}s</span>
                    </div>
                    <input
                      type="range"
                      className="fc-dark-slider"
                      min={durationMin}
                      max={durationMax}
                      step={1}
                      value={durationSec}
                      onChange={(e) => onUpdate({ durationSec: Number(e.target.value) })}
                    />
                  </div>
                )}

                {kind === 'video' && (
                  <div className="fc-msp-sec is-row">
                    <span className="fc-msp-label">同步音频</span>
                    <button
                      type="button"
                      className={`fc-switch ${audioOn ? 'is-on' : ''}`}
                      aria-pressed={audioOn}
                      aria-label="切换同步音频"
                      onClick={() => onUpdate({ audioOn: !audioOn })}
                    />
                  </div>
                )}
              </motion.div>
            </div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </>
  )
}

/* ============================================================================
   3. 输入槽位直选浮层（对齐旧版画布：直接从素材库或画布现有节点接入槽位）
   ============================================================================ */
export function FlowSlotVaultPicker({
  accepts,
  vaultMaterials,
  canvasNodes,
  excludeNodeIds,
  onPickMaterial,
  onPickCanvasNode,
}: {
  accepts: ModalityKind[]
  vaultMaterials: WorkspaceNode[]
  canvasNodes: FlowCanvasNode[]
  excludeNodeIds: Set<string>
  onPickMaterial: (mat: WorkspaceNode) => void
  onPickCanvasNode: (node: FlowCanvasNode) => void
}) {
  const btnRef = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [anchor, setAnchor] = useState<{ left: number; top: number; bottom: number } | null>(null)
  const popIdRef = useRef(`fc_sp_${Math.random().toString(36).slice(2)}`)

  useEffect(
    () =>
      nodePopover.subscribe((cur) => {
        if (cur !== popIdRef.current) setOpen(false)
      }),
    [],
  )

  useEffect(() => {
    if (open) nodePopover.open(popIdRef.current)
    else nodePopover.close(popIdRef.current)
  }, [open])

  useEffect(() => {
    if (!open) return
    const onDocDown = (e: MouseEvent) => {
      const t = e.target as HTMLElement | null
      if (btnRef.current?.contains(t)) return
      if (t?.closest('.fc-portal-pop')) return
      setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('mousedown', onDocDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onDocDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  const compatNodes = useMemo(
    () =>
      canvasNodes.filter(
        (n) =>
          !excludeNodeIds.has(n.id) &&
          accepts.includes(n.kind) &&
          (Boolean(n.outputUrl) || n.kind === 'DOCUMENT'),
      ),
    [canvasNodes, excludeNodeIds, accepts],
  )

  const compatVault = useMemo(
    () =>
      vaultMaterials.filter((m) => {
        if (isContainerType(m.nodeType)) return false
        const kind = getNodeModality(m)
        if (!accepts.includes(kind)) return false
        return kind === 'DOCUMENT' || Boolean(getPrimaryTake(m)?.url)
      }),
    [vaultMaterials, accepts],
  )

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800
  const popW = 248
  const left = anchor ? Math.max(12, Math.min(anchor.left, vw - popW - 12)) : 20
  const openAbove = Boolean(anchor && anchor.bottom + 260 > vh - 12 && anchor.top > 260)
  const popStyle: React.CSSProperties =
    openAbove && anchor
      ? { position: 'fixed', left, bottom: Math.max(12, vh - anchor.top + 6), width: popW }
      : { position: 'fixed', left, top: anchor ? Math.max(12, anchor.bottom + 6) : 80, width: popW }

  const renderThumb = (kind: ModalityKind, url?: string) => {
    if (url && kind === 'VIDEO') {
      return <video src={resolveMediaUrl(url)} muted playsInline preload="metadata" />
    }
    if (url && kind === 'IMAGE') {
      return <img src={resolveMediaUrl(url, { w: 256 })} alt="" loading="lazy" decoding="async" />
    }
    if (kind === 'AUDIO') return <SculptAudioIcon size={13} />
    if (kind === 'DOCUMENT') return <SculptTextIcon size={13} />
    if (kind === 'VIDEO') return <SculptVideoIcon size={13} />
    return <SculptImageIcon size={13} />
  }

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className={`fc-slot-add-btn ${open ? 'is-open' : ''}`}
        title="接入素材"
        aria-label="接入素材"
        onClick={(e) => {
          e.stopPropagation()
          const r = e.currentTarget.getBoundingClientRect()
          setAnchor({ left: r.left, top: r.top, bottom: r.bottom })
          setOpen((v) => !v)
        }}
      >
        <SculptPlusIcon size={11} />
      </button>

      {createPortal(
        <AnimatePresence>
          {open && anchor && (
            <div className="fc-portal-root" style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 325 }}>
              <motion.div
                className="fc-portal-pop fc-slot-pop"
                style={{ ...popStyle, pointerEvents: 'auto' }}
                initial={{ opacity: 0, y: openAbove ? 6 : -6, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: openAbove ? 4 : -4, scale: 0.97 }}
                transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
                onClick={(e) => e.stopPropagation()}
                onMouseDown={(e) => e.stopPropagation()}
                onMouseUp={(e) => e.stopPropagation()}
                onWheel={(e) => e.stopPropagation()}
              >
                {compatNodes.length === 0 && compatVault.length === 0 ? (
                  <div className="fc-slot-pop-empty">暂无可接入素材</div>
                ) : (
                  <div className="fc-slot-pop-list">
                    {compatNodes.length > 0 && (
                      <>
                        <div className="fc-slot-pop-sec">画布</div>
                        {compatNodes.map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            className="fc-slot-pop-item"
                            onClick={() => {
                              onPickCanvasNode(n)
                              setOpen(false)
                            }}
                          >
                            <span className="fc-slot-pop-thumb">{renderThumb(n.kind, n.outputUrl)}</span>
                            <span className="fc-slot-pop-title">{n.title}</span>
                          </button>
                        ))}
                      </>
                    )}
                    {compatVault.length > 0 && (
                      <>
                        <div className="fc-slot-pop-sec">素材库</div>
                        {compatVault.map((m) => {
                          const k = getNodeModality(m)
                          const take = getPrimaryTake(m)
                          return (
                            <button
                              key={m.id}
                              type="button"
                              className="fc-slot-pop-item"
                              onClick={() => {
                                onPickMaterial(m)
                                setOpen(false)
                              }}
                            >
                              <span className="fc-slot-pop-thumb">{renderThumb(k, take?.url)}</span>
                              <span className="fc-slot-pop-title">{m.title}</span>
                            </button>
                          )
                        })}
                      </>
                    )}
                  </div>
                )}
              </motion.div>
            </div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </>
  )
}

/* ============================================================================
   4. 提示词 @ 内联引用浮层（参考旧版 ToolNodeComposer：打 @ 检索素材并自动连线）
   ============================================================================ */
export interface PromptRefCandidate {
  id: string
  title: string
  kind: ModalityKind
  thumbUrl?: string
  source: 'upstream' | 'canvas' | 'vault'
  canvasNode?: FlowCanvasNode
  vaultMat?: WorkspaceNode
}

export function FlowPromptRefPopover({
  open,
  anchorRect,
  items,
  activeIndex,
  onHoverIndex,
  onSelect,
}: {
  open: boolean
  anchorRect: { left: number; top: number; bottom: number } | null
  items: PromptRefCandidate[]
  activeIndex: number
  onHoverIndex: (idx: number) => void
  onSelect: (item: PromptRefCandidate) => void
}) {
  if (!open || !anchorRect) return null

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800
  const popW = 246
  const left = Math.max(12, Math.min(anchorRect.left, vw - popW - 12))
  const openAbove = anchorRect.bottom + 240 > vh - 12 && anchorRect.top > 240
  const style: React.CSSProperties = openAbove
    ? { position: 'fixed', left, bottom: Math.max(12, vh - anchorRect.top + 6), width: popW }
    : { position: 'fixed', left, top: Math.max(12, anchorRect.bottom + 6), width: popW }

  return createPortal(
    <div className="fc-portal-root" style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 330 }}>
      <motion.div
        className="fc-portal-pop fc-slot-pop"
        style={{ ...style, pointerEvents: 'auto' }}
        initial={{ opacity: 0, y: openAbove ? 6 : -6, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, scale: 0.97 }}
        transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
        onMouseDown={(e) => e.preventDefault()}
        onClick={(e) => e.stopPropagation()}
        onWheel={(e) => e.stopPropagation()}
      >
        {items.length === 0 ? (
          <div className="fc-slot-pop-empty">无匹配素材</div>
        ) : (
          <div className="fc-slot-pop-list">
            {items.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                className={`fc-slot-pop-item ${idx === activeIndex ? 'is-focused' : ''}`}
                onMouseEnter={() => onHoverIndex(idx)}
                onClick={() => onSelect(item)}
              >
                <span className="fc-slot-pop-thumb">
                  {item.thumbUrl && item.kind === 'VIDEO' ? (
                    <video src={resolveMediaUrl(item.thumbUrl)} muted playsInline preload="metadata" />
                  ) : item.thumbUrl && item.kind === 'IMAGE' ? (
                    <img src={resolveMediaUrl(item.thumbUrl, { w: 256 })} alt="" loading="lazy" decoding="async" />
                  ) : item.kind === 'AUDIO' ? (
                    <SculptAudioIcon size={13} />
                  ) : item.kind === 'DOCUMENT' ? (
                    <SculptTextIcon size={13} />
                  ) : (
                    <SculptImageIcon size={13} />
                  )}
                </span>
                <span className="fc-slot-pop-title">@{item.title}</span>
              </button>
            ))}
          </div>
        )}
      </motion.div>
    </div>,
    document.body,
  )
}
