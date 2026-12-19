import React, { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, Info } from 'lucide-react'
import { getBodyZoom, getFixedViewport } from './menuPosition'
import { nodePopover } from './nodePopovers'
import { useWorkflowStore } from './workflowStore'
import { MEDIA_RATIOS, mediaSettingsSummary } from './mediaRatios'
import { clampResolutionToSpec, getModelParamSpec } from './modelCatalog'
import type { WorkflowNode } from './types'

type ParamPatch = Partial<NonNullable<WorkflowNode['params']>>

/** 模型目录里没登记参数约束时的兜底档位 */
const FALLBACK_VIDEO_RESOLUTIONS = ['480P', '768P', '1080P']
const FALLBACK_IMAGE_RESOLUTIONS = ['1K', '2K']

/** 比例示意图：按真实比例画一个圆角取景框 */
function RatioGlyph({ w, h }: { w: number; h: number }) {
  const MAX_W = 26
  const MAX_H = 18
  const k = Math.min(MAX_W / w, MAX_H / h)
  return <span className="msp-ratio-glyph" style={{ width: Math.round(w * k), height: Math.round(h * k) }} />
}

/**
 * 图像 / 视频设置二级菜单：一级只显示一个摘要按钮，点开是完整参数浮层。
 * 浮层走 fixed + portal，不占节点高度，方便把节点做得更窄。
 */
export default function MediaSettingsButton({
  kind,
  params,
  onUpdate,
}: {
  kind: 'image' | 'video'
  params: NonNullable<WorkflowNode['params']>
  onUpdate: (patch: ParamPatch) => void
}) {
  const wfScale = useWorkflowStore((s) => s.wfCam.scale)
  const btnRef = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [anchor, setAnchor] = useState<{ left: number; top: number; bottom: number } | null>(null)
  /** 浮层实例 ID：与模型选择等其他二级浮层互斥 */
  const popIdRef = useRef(`msp_${Math.random().toString(36).slice(2)}`)

  useEffect(() => nodePopover.subscribe((cur) => {
    if (cur !== popIdRef.current) setOpen(false)
  }), [])

  useEffect(() => {
    if (open) nodePopover.open(popIdRef.current)
    else nodePopover.close(popIdRef.current)
  }, [open])

  useEffect(() => {
    if (!open) return
    const update = () => {
      const r = btnRef.current?.getBoundingClientRect()
      if (!r) return
      const z = getBodyZoom()
      setAnchor({ left: r.left / z, top: r.top / z, bottom: r.bottom / z })
    }
    update()
    const onDocClick = () => setOpen(false)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('click', onDocClick)
    window.addEventListener('keydown', onKey)
    window.addEventListener('resize', update)
    return () => {
      window.removeEventListener('click', onDocClick)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', update)
    }
  }, [open])

  const scale = Math.max(0.66, Math.min(1.06, Number((0.35 + wfScale * 0.65).toFixed(3))))
  const { width: vw, height: vh } = open ? getFixedViewport() : { width: 0, height: 0 }
  const popW = 296
  const popVisW = Math.round(popW * scale)
  const estH = Math.round((kind === 'video' ? 430 : 300) * scale)
  const left = anchor ? Math.max(10, Math.min(anchor.left, vw - popVisW - 10)) : 20
  const openAbove = Boolean(anchor && anchor.bottom + 8 + estH > vh - 12 && anchor.top > estH + 40)
  const wrapStyle: React.CSSProperties = openAbove && anchor
    ? {
        position: 'fixed',
        left,
        bottom: Math.max(12, vh - anchor.top + 8),
        transform: `scale(${scale})`,
        transformOrigin: 'bottom left',
        pointerEvents: 'auto',
      }
    : {
        position: 'fixed',
        left,
        top: anchor ? Math.max(12, anchor.bottom + 8) : 80,
        transform: `scale(${scale})`,
        transformOrigin: 'top left',
        pointerEvents: 'auto',
      }

  // 参数选项一律取「当前模型」的合法集合：换模型后这里会跟着变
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

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className={`msp-trigger tabular${open ? ' is-open' : ''}`}
        title={kind === 'video' ? '视频设置：比例 · 时长 · 分辨率 · 音频' : '图像设置：比例 · 分辨率'}
        onClick={(e) => {
          e.stopPropagation()
          setOpen((v) => !v)
        }}
      >
        <span>{mediaSettingsSummary(kind, { ...params, resolution })}</span>
        <ChevronDown size={12} className="msp-caret" />
      </button>

      {open &&
        createPortal(
          <div
            className="ws-v4-root"
            style={{ position: 'fixed', inset: 0, zIndex: 318, pointerEvents: 'none' }}
            onClick={(e) => e.stopPropagation()}
            onWheel={(e) => e.stopPropagation()}
          >
            <div style={wrapStyle}>
              {/* 浮层走 portal，但事件仍沿 React 树冒泡到画布：必须拦下 mousedown/mouseup，
                  否则点浮层会被当成画布起拖，松手时清空选中与展开态（浮层被卸载、改动也丢失） */}
              <div
                className="msp-pop"
                onClick={(e) => e.stopPropagation()}
                onMouseDown={(e) => e.stopPropagation()}
                onMouseUp={(e) => e.stopPropagation()}
                onWheel={(e) => e.stopPropagation()}
              >
                <div className="msp-title">{kind === 'video' ? '视频设置' : '图像设置'}</div>

                <div className="msp-sec">
                  <div className="msp-label">
                    <span>宽高比</span>
                    <Info size={11} className="msp-info" />
                  </div>
                  <div className="msp-ratio-grid">
                    {ratios.map((r) => (
                      <button
                        key={r.value}
                        type="button"
                        className={`msp-ratio-card${(params.ratio || '16:9') === r.value ? ' is-on' : ''}`}
                        onClick={() => onUpdate({ ratio: r.value })}
                      >
                        {r.value === 'auto' ? (
                          <span className="msp-ratio-auto">Auto</span>
                        ) : (
                          <>
                            <RatioGlyph w={r.w} h={r.h} />
                            <span className="msp-ratio-text tabular">{r.label}</span>
                          </>
                        )}
                      </button>
                    ))}
                  </div>
                </div>

                {kind === 'video' && (
                  <div className="msp-sec">
                    <div className="msp-label">
                      <span>时长</span>
                      <span className="msp-val tabular">{durationSec}s</span>
                    </div>
                    <input
                      type="range"
                      className="msp-range"
                      min={durationMin}
                      max={durationMax}
                      step={1}
                      value={durationSec}
                      onChange={(e) => onUpdate({ durationSec: Number(e.target.value) })}
                    />
                  </div>
                )}

                {spec.resolutions.length > 0 && (
                  <div className="msp-sec">
                    <div className="msp-label"><span>分辨率</span></div>
                    <div className="msp-pills">
                      {resolutions.map((v) => (
                        <button
                          key={v}
                          type="button"
                          className={`msp-pill${resolution === v ? ' is-on' : ''}`}
                          onClick={() => onUpdate({ resolution: v })}
                        >
                          {v.toLowerCase()}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {kind === 'video' && (
                  <div className="msp-sec is-row">
                    <div className="msp-label"><span>音频</span></div>
                    <button
                      type="button"
                      className={`pika-toggle${params.audioOn ?? true ? ' is-on' : ''}`}
                      title={params.audioOn ?? true ? '生成同步音频（点击关闭）' : '不生成音频（点击开启）'}
                      onClick={() => onUpdate({ audioOn: !(params.audioOn ?? true) })}
                    />
                  </div>
                )}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}
