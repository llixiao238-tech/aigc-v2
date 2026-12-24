import React, { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowLeftRight,
  AudioLines,
  BoxSelect,
  Check,
  ChevronDown,
  Contrast,
  Crop,
  Crosshair,
  Expand,
  FlipHorizontal2,
  FlipVertical2,
  Image as ImageIcon,
  ImagePlus,
  Maximize2,
  Paintbrush,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Sparkles,
  Sun,
  Trash2,
  Undo2,
  Upload,
  UserCheck,
  Video,
  Wand2,
  X,
} from 'lucide-react'
import { resolveMediaUrl } from '../../../lib/mediaUrl'
import {
  getProcessSubTools,
  resolveProcessSubTool,
  type ModalityKind,
  type ProcessSubToolDef,
} from '../../workspace/atomicTools'
import {
  CROP_RATIOS,
  computeCropStageImageRect,
  computeDefaultCropRect,
  getCropRatioAspect,
  normalizeCropRotate,
  panCropRect,
  resizeCropRect,
  resolveCropState,
  resolveEffectiveCropSize,
  type CropRect,
} from '../../workspace/cropMath'
import { getModelsForTool, type ModelCatalogItem } from '../../workspace/modelCatalog'
import { nodePopover } from '../../workspace/nodePopovers'
import {
  OUTPAINT_MAX_PX,
  OUTPAINT_MIN_PX,
  OUTPAINT_RATIOS,
  analyzeOutpaintFrame,
  clampOutpaintPx,
  computeDefaultOutpaintFrame,
  computeOutpaintStageMetrics,
  getPresetOutputSize,
  matchOutpaintRatioPreset,
  panOutpaintFrame,
  resizeOutpaintFrame,
  resolveOutpaintState,
  retargetOutpaintFrame,
  type OutpaintFrame,
  type OutpaintHandle,
  type OutpaintSize,
  type OutpaintStageMetrics,
} from '../../workspace/outpaintMath'
import {
  ANNOTATION_COLORS,
  annotationTokenOf,
  appendAnnotationToken,
  buildProcessPreviewStyle,
  extractAnnotationNumbers,
  parseEditAnnotations,
  removeAnnotationToken,
  stripAllAnnotationTokens,
  type DrawToolKind,
  type EditAnnotation,
} from '../../workspace/ProcessNodeStudio'
import type { RelightLight } from '../../workspace/relightMath'
import { getAllowedRefModalities, materialMatchesModalities } from '../../workspace/toolInputs'
import { getPrimaryTake, type WorkflowNodeParams, type WorkflowPromptRef, type WorkspaceNode } from '../../workspace/types'
import { useCanvasGraphStore } from '../stores/canvasGraphStore'
import { useCanvasVaultStore } from '../stores/canvasVaultStore'
import type { FlowCanvasNode } from '../types'
import { resolveFlowInputBindings } from '../utils/nodeDerivation'
import { FlowModelPicker } from './FlowNodePopovers'
import { FlowRelightInspectorControls } from './FlowRelightStudio'
import FlowToolComposer, { type FlowRefPickItem } from './FlowToolComposer'

export {
  ANNOTATION_COLORS,
  annotationTokenOf,
  appendAnnotationToken,
  buildProcessPreviewStyle,
  extractAnnotationNumbers,
  parseEditAnnotations,
  removeAnnotationToken,
  stripAllAnnotationTokens,
  type DrawToolKind,
  type EditAnnotation,
}

function SubToolIcon({ icon, size = 16 }: { icon: ProcessSubToolDef['icon']; size?: number }) {
  switch (icon) {
    case 'edit':
      return <Paintbrush size={size} strokeWidth={1.75} />
    case 'outpaint':
      return <Expand size={size} strokeWidth={1.75} />
    case 'upscale':
      return <Maximize2 size={size} strokeWidth={1.75} />
    case 'crop':
      return <Crop size={size} strokeWidth={1.75} />
    case 'color_grade':
      return <Contrast size={size} strokeWidth={1.75} />
    case 'relight':
      return <Sun size={size} strokeWidth={1.75} />
    case 'enhance':
      return <Sparkles size={size} strokeWidth={1.75} />
    case 'lipsync':
      return <AudioLines size={size} strokeWidth={1.75} />
    case 'character_drive':
      return <UserCheck size={size} strokeWidth={1.75} />
    default:
      return <Wand2 size={size} strokeWidth={1.75} />
  }
}

/* ==================== 1. 主视口原位空间标注叠加层（涂抹 / 框选 / 标点 + 反选） ==================== */

export function FlowProcessViewportOverlay({
  node,
  isExpanded,
  drawTool,
  brushSize,
  hoveredAnnotN,
  invertMask,
  onAddAnnotation,
  onDeleteAnnotation,
  onHoverAnnotation,
  onToggleInvertMask,
}: {
  node: FlowCanvasNode
  isExpanded: boolean
  drawTool: DrawToolKind
  brushSize: number
  hoveredAnnotN: number | null
  invertMask: boolean
  onAddAnnotation: (draft: Omit<EditAnnotation, 'id' | 'n' | 'color'>) => void
  onDeleteAnnotation: (id: string) => void
  onHoverAnnotation: (n: number | null) => void
  onToggleInvertMask: () => void
}) {
  const overlayRef = useRef<HTMLDivElement>(null)
  const [draftBrush, setDraftBrush] = useState<Array<{ x: number; y: number }> | null>(null)
  const [draftBox, setDraftBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null)
  const sub = resolveProcessSubTool(node.toolId, node.params?.extra?.subTool)
  if (!isExpanded || !sub || sub.id !== 'edit') return null

  const extra = (node.params?.extra || {}) as Record<string, unknown>
  const annotations = parseEditAnnotations(extra.annotations)
  const areaAnnotations = annotations.filter((a) => a.kind === 'brush' || a.kind === 'box')
  const effectiveInvert = Boolean(invertMask && areaAnnotations.length > 0)
  const isDrawingMode = drawTool !== null
  const isDrafting = draftBrush !== null || draftBox !== null
  const nextColor = ANNOTATION_COLORS[annotations.length % ANNOTATION_COLORS.length]
  const safeNodeId = node.id.replace(/[^a-zA-Z0-9_-]/g, '_')
  const invertMaskId = `fc_proc_inv_mask_${safeNodeId}`
  const invertHatchId = `fc_proc_inv_hatch_${safeNodeId}`

  const toPct = (clientX: number, clientY: number) => {
    const box = overlayRef.current?.getBoundingClientRect()
    if (!box || !box.width || !box.height) return { x: 50, y: 50 }
    return {
      x: Number(Math.max(1, Math.min(99, ((clientX - box.left) / box.width) * 100)).toFixed(2)),
      y: Number(Math.max(1, Math.min(99, ((clientY - box.top) / box.height) * 100)).toFixed(2)),
    }
  }

  const handleCanvasMouseDown = (e: React.MouseEvent) => {
    if (!isDrawingMode || e.button !== 0) return
    const target = e.target as HTMLElement
    if (target.closest('.fc-draw-bar, .fc-annot-del, .fc-invert-pill')) return
    e.stopPropagation()
    e.preventDefault()

    const start = toPct(e.clientX, e.clientY)
    if (drawTool === 'point') {
      onAddAnnotation({ kind: 'point', x: start.x, y: start.y })
      return
    }

    if (drawTool === 'brush') {
      const pts = [start]
      setDraftBrush(pts)
      const onMove = (ev: MouseEvent) => {
        const pt = toPct(ev.clientX, ev.clientY)
        const last = pts[pts.length - 1]
        if (Math.hypot(pt.x - last.x, pt.y - last.y) >= 0.7) {
          pts.push(pt)
          setDraftBrush([...pts])
        }
      }
      const onUp = () => {
        window.removeEventListener('mousemove', onMove)
        window.removeEventListener('mouseup', onUp)
        setDraftBrush(null)
        const finalPts = pts.length === 1 ? [start, { x: start.x + 0.4, y: start.y + 0.4 }] : pts
        onAddAnnotation({ kind: 'brush', points: finalPts, stroke: brushSize })
      }
      window.addEventListener('mousemove', onMove)
      window.addEventListener('mouseup', onUp)
      return
    }

    if (drawTool === 'box') {
      let curRect = { x: start.x, y: start.y, w: 0, h: 0 }
      setDraftBox(curRect)
      const onMove = (ev: MouseEvent) => {
        const pt = toPct(ev.clientX, ev.clientY)
        curRect = {
          x: Math.min(start.x, pt.x),
          y: Math.min(start.y, pt.y),
          w: Math.abs(pt.x - start.x),
          h: Math.abs(pt.y - start.y),
        }
        setDraftBox(curRect)
      }
      const onUp = () => {
        window.removeEventListener('mousemove', onMove)
        window.removeEventListener('mouseup', onUp)
        setDraftBox(null)
        if (curRect.w >= 1.8 && curRect.h >= 1.8) {
          onAddAnnotation({ kind: 'box', ...curRect })
        }
      }
      window.addEventListener('mousemove', onMove)
      window.addEventListener('mouseup', onUp)
    }
  }

  const pathOf = (pts?: Array<{ x: number; y: number }>) => {
    if (!pts?.length) return ''
    return pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ')
  }

  const centerOfBrush = (pts?: Array<{ x: number; y: number }>) => {
    if (!pts?.length) return { x: 50, y: 50 }
    const mid = pts[Math.floor(pts.length / 2)]
    return { x: mid.x, y: mid.y }
  }

  const boundsOfBrush = (pts?: Array<{ x: number; y: number }>, stroke = 5.5) => {
    if (!pts?.length) return { x: 46, y: 46, w: 8, h: 8 }
    let minX = 100
    let minY = 100
    let maxX = 0
    let maxY = 0
    for (const p of pts) {
      if (p.x < minX) minX = p.x
      if (p.y < minY) minY = p.y
      if (p.x > maxX) maxX = p.x
      if (p.y > maxY) maxY = p.y
    }
    const pad = Math.max(2, stroke * 0.45)
    const x = Math.max(1, minX - pad)
    const y = Math.max(1, minY - pad)
    const x2 = Math.min(99, maxX + pad)
    const y2 = Math.min(99, maxY + pad)
    return { x, y, w: Math.max(6, x2 - x), h: Math.max(6, y2 - y) }
  }

  if (!isDrawingMode && annotations.length === 0) return null

  return (
    <div
      ref={overlayRef}
      className={`fc-proc-overlay is-annot ${isDrawingMode ? 'is-drawing' : ''} ${isDrafting ? 'is-drafting' : ''}`}
      onMouseDown={handleCanvasMouseDown}
      onClick={(e) => {
        if (isDrawingMode) e.stopPropagation()
      }}
      onDoubleClick={(e) => {
        if (isDrawingMode) e.stopPropagation()
      }}
    >
      <svg className="fc-annot-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {effectiveInvert && (
          <defs>
            <pattern
              id={invertHatchId}
              width="3.6"
              height="3.6"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(45)"
            >
              <line x1="0" y1="0" x2="0" y2="3.6" stroke="#ffffff" strokeWidth="0.45" strokeOpacity="0.28" />
            </pattern>
            <mask id={invertMaskId}>
              <rect x="0" y="0" width="100" height="100" fill="white" />
              {areaAnnotations.map((a) =>
                a.kind === 'brush' ? (
                  <path
                    key={`mask_${a.id}`}
                    d={pathOf(a.points)}
                    fill="none"
                    stroke="black"
                    strokeWidth={a.stroke || 5.5}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                ) : (
                  <rect
                    key={`mask_${a.id}`}
                    x={a.x || 0}
                    y={a.y || 0}
                    width={a.w || 0}
                    height={a.h || 0}
                    rx={1}
                    fill="black"
                  />
                ),
              )}
            </mask>
          </defs>
        )}

        {effectiveInvert && (
          <>
            <rect x="0" y="0" width="100" height="100" fill="rgba(255, 255, 255, 0.16)" mask={`url(#${invertMaskId})`} />
            <rect x="0" y="0" width="100" height="100" fill={`url(#${invertHatchId})`} mask={`url(#${invertMaskId})`} />
          </>
        )}

        {annotations.map((a) => {
          const hl = hoveredAnnotN === a.n
          if (a.kind === 'brush') {
            if (effectiveInvert) {
              return (
                <path
                  key={a.id}
                  d={pathOf(a.points)}
                  fill="none"
                  stroke={a.color}
                  strokeWidth={hl ? 1.15 : 0.7}
                  strokeOpacity={hl ? 0.94 : 0.7}
                  strokeDasharray={hl ? undefined : '2.1 1.4'}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )
            }
            return (
              <path
                key={a.id}
                d={pathOf(a.points)}
                fill="none"
                stroke={a.color}
                strokeWidth={(a.stroke || 5.5) * (hl ? 1.16 : 1)}
                strokeOpacity={hl ? 0.68 : 0.46}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )
          }
          if (a.kind === 'box') {
            return (
              <rect
                key={a.id}
                x={a.x || 0}
                y={a.y || 0}
                width={a.w || 0}
                height={a.h || 0}
                rx={1}
                fill={effectiveInvert ? 'none' : a.color}
                fillOpacity={effectiveInvert ? 0 : hl ? 0.28 : 0.14}
                stroke={a.color}
                strokeWidth={hl ? 0.95 : 0.65}
                strokeDasharray={hl ? undefined : '2.2 1.4'}
              />
            )
          }
          return null
        })}

        {draftBrush && (
          <path
            d={pathOf(draftBrush)}
            fill="none"
            stroke={nextColor}
            strokeWidth={brushSize}
            strokeOpacity={0.56}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
        {draftBox && (
          <rect
            x={draftBox.x}
            y={draftBox.y}
            width={draftBox.w}
            height={draftBox.h}
            rx={1}
            fill={nextColor}
            fillOpacity={0.16}
            stroke={nextColor}
            strokeWidth={0.7}
            strokeDasharray="2 1.4"
          />
        )}
      </svg>

      {effectiveInvert && (
        <div
          className="fc-invert-pill"
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          <span>已反选 · 外部区域</span>
          <button
            type="button"
            className="fc-invert-pill-x"
            title="取消反选"
            aria-label="取消反选"
            onClick={(e) => {
              e.stopPropagation()
              onToggleInvertMask()
            }}
          >
            <X size={10} strokeWidth={2.5} />
          </button>
        </div>
      )}

      {annotations.map((a) => {
        const hl = hoveredAnnotN === a.n
        const handleDelete = (e: React.MouseEvent) => {
          e.preventDefault()
          e.stopPropagation()
          onDeleteAnnotation(a.id)
        }

        if (a.kind === 'point') {
          return (
            <div
              key={a.id}
              className={`fc-annot-item is-point ${hl ? 'is-highlighted' : ''}`}
              style={{ left: `${a.x ?? 50}%`, top: `${a.y ?? 50}%` }}
              onMouseEnter={() => onHoverAnnotation(a.n)}
              onMouseLeave={() => onHoverAnnotation(null)}
            >
              <span className="fc-annot-pin" style={{ background: a.color }}>
                {a.n}
              </span>
              <button
                type="button"
                className="fc-annot-del"
                title={`删除标点 ${a.n}`}
                aria-label={`删除标点 ${a.n}`}
                onMouseDown={(e) => e.stopPropagation()}
                onClick={handleDelete}
              >
                <X size={10} strokeWidth={2.6} />
              </button>
            </div>
          )
        }

        if (a.kind === 'box') {
          return (
            <div
              key={a.id}
              className={`fc-annot-item is-box ${hl ? 'is-highlighted' : ''}`}
              style={{
                left: `${a.x ?? 0}%`,
                top: `${a.y ?? 0}%`,
                width: `${a.w ?? 0}%`,
                height: `${a.h ?? 0}%`,
              }}
              onMouseEnter={() => onHoverAnnotation(a.n)}
              onMouseLeave={() => onHoverAnnotation(null)}
            >
              <button
                type="button"
                className="fc-annot-del"
                title={`删除框选 ${a.n}`}
                aria-label={`删除框选 ${a.n}`}
                onMouseDown={(e) => e.stopPropagation()}
                onClick={handleDelete}
              >
                <X size={10} strokeWidth={2.6} />
              </button>
              <span className="fc-annot-badge is-box-corner" style={{ background: a.color }}>
                {a.n}
              </span>
            </div>
          )
        }

        const bounds = boundsOfBrush(a.points, a.stroke)
        const mid = centerOfBrush(a.points)
        const relMidX = bounds.w > 0 ? ((mid.x - bounds.x) / bounds.w) * 100 : 50
        const relMidY = bounds.h > 0 ? ((mid.y - bounds.y) / bounds.h) * 100 : 50
        return (
          <div
            key={a.id}
            className={`fc-annot-item is-brush ${hl ? 'is-highlighted' : ''}`}
            style={{
              left: `${bounds.x}%`,
              top: `${bounds.y}%`,
              width: `${bounds.w}%`,
              height: `${bounds.h}%`,
              ['--annot-color' as string]: a.color,
            }}
            onMouseEnter={() => onHoverAnnotation(a.n)}
            onMouseLeave={() => onHoverAnnotation(null)}
          >
            <button
              type="button"
              className="fc-annot-del"
              title={`删除涂抹区域 ${a.n}`}
              aria-label={`删除涂抹区域 ${a.n}`}
              onMouseDown={(e) => e.stopPropagation()}
              onClick={handleDelete}
            >
              <X size={10} strokeWidth={2.6} />
            </button>
            <span
              className="fc-annot-badge"
              style={{ left: `${relMidX}%`, top: `${relMidY}%`, background: a.color }}
            >
              {a.n}
            </span>
          </div>
        )
      })}
    </div>
  )
}

/* ==================== 2. 智能扩图暗房微缩舞台 ==================== */

const OUTPAINT_HANDLES: OutpaintHandle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']

function OutpaintRatioGlyph({
  w,
  h,
  maxW = 16,
  maxH = 14,
}: {
  w: number
  h: number
  maxW?: number
  maxH?: number
}) {
  const safeW = Math.max(1, w)
  const safeH = Math.max(1, h)
  const k = Math.min(maxW / safeW, maxH / safeH)
  const rw = Math.max(6, Math.round(safeW * k))
  const rh = Math.max(6, Math.round(safeH * k))
  return <span className="fc-outpaint-ratio-glyph" style={{ width: rw, height: rh }} aria-hidden="true" />
}

export function FlowOutpaintViewportStage({
  node,
  imageUrl,
  imageTitle,
  srcNaturalSize,
  onSrcNaturalSize,
  onUpdateExtra,
}: {
  node: FlowCanvasNode
  imageUrl: string | null
  imageTitle?: string
  srcNaturalSize: OutpaintSize | null
  onSrcNaturalSize: (sz: OutpaintSize) => void
  onUpdateExtra: (patch: Record<string, unknown>) => void
}) {
  const stageRef = useRef<HTMLDivElement>(null)
  const [stageSize, setStageSize] = useState<{ w: number; h: number }>({ w: 540, h: 304 })
  const [dragState, setDragState] = useState<{
    frame: OutpaintFrame
    metrics: OutpaintStageMetrics
    mode: 'pan' | OutpaintHandle
    snapX: number | null
    snapY: number | null
  } | null>(null)

  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const sync = () => {
      if (el.clientWidth > 0 && el.clientHeight > 0) {
        setStageSize({ w: el.clientWidth, h: el.clientHeight })
      }
    }
    sync()
    const ro = new ResizeObserver(sync)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const extra = (node.params?.extra || {}) as Record<string, unknown>
  const resolved = useMemo(() => resolveOutpaintState(extra, srcNaturalSize), [extra, srcNaturalSize])
  const idleMetrics = useMemo(
    () => computeOutpaintStageMetrics(resolved.frame, resolved.srcAspect, stageSize.w, stageSize.h),
    [resolved.frame, resolved.srcAspect, stageSize.w, stageSize.h],
  )

  const activeFrame = dragState ? dragState.frame : resolved.frame
  const activeAnalysis = useMemo(() => analyzeOutpaintFrame(activeFrame), [activeFrame])

  const imgRect = dragState ? dragState.metrics.imgRect : idleMetrics.imgRect
  const frameRect = dragState
    ? {
        x: imgRect.x + activeFrame.x * dragState.metrics.srcPxW,
        y: imgRect.y + activeFrame.y * dragState.metrics.srcPxH,
        w: activeFrame.w * dragState.metrics.srcPxW,
        h: activeFrame.h * dragState.metrics.srcPxH,
      }
    : idleMetrics.frameRect

  const startDrag = (e: React.MouseEvent, mode: 'pan' | OutpaintHandle) => {
    if (e.button !== 0) return
    e.stopPropagation()
    e.preventDefault()
    const stageEl = stageRef.current
    if (!stageEl) return
    const rect = stageEl.getBoundingClientRect()
    if (!rect.width || !rect.height) return

    const scaleX = stageEl.clientWidth / rect.width
    const scaleY = stageEl.clientHeight / rect.height
    const startClientX = e.clientX
    const startClientY = e.clientY
    const startFrame = resolved.frame
    const lockedMetrics = idleMetrics
    const srcAspect = resolved.srcAspect
    const targetAspect = resolved.targetAspect

    let latestFrame = startFrame
    setDragState({ frame: startFrame, metrics: lockedMetrics, mode, snapX: null, snapY: null })

    const onMove = (ev: MouseEvent) => {
      const dxLocal = (ev.clientX - startClientX) * scaleX
      const dyLocal = (ev.clientY - startClientY) * scaleY
      const dxSrc = dxLocal / Math.max(1, lockedMetrics.srcPxW)
      const dySrc = dyLocal / Math.max(1, lockedMetrics.srcPxH)

      if (mode === 'pan') {
        const res = panOutpaintFrame(startFrame, dxSrc, dySrc)
        latestFrame = res.frame
        setDragState({ frame: res.frame, metrics: lockedMetrics, mode, snapX: res.snapX, snapY: res.snapY })
      } else {
        const nextFrame = resizeOutpaintFrame(startFrame, mode, dxSrc, dySrc, srcAspect, targetAspect)
        latestFrame = nextFrame
        setDragState({ frame: nextFrame, metrics: lockedMetrics, mode, snapX: null, snapY: null })
      }
    }

    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      setDragState(null)
      const info = analyzeOutpaintFrame(latestFrame)
      onUpdateExtra({ outpaintFrame: latestFrame, outpaintExpand: info.expand })
    }

    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  const safeNodeId = node.id.replace(/[^a-zA-Z0-9_-]/g, '_')
  const cropMaskId = `fc_outpaint_mask_${safeNodeId}`
  const isDragging = dragState !== null
  const resolvedUrl = imageUrl ? resolveMediaUrl(imageUrl) : ''

  return (
    <div
      ref={stageRef}
      className={`fc-outpaint-stage ${isDragging ? 'is-dragging' : ''}`}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <div
        className="fc-outpaint-checker"
        style={{ left: frameRect.x, top: frameRect.y, width: frameRect.w, height: frameRect.h }}
        aria-hidden="true"
      />

      <div
        className={`fc-outpaint-src ${resolvedUrl ? '' : 'is-placeholder'}`}
        style={{ left: imgRect.x, top: imgRect.y, width: imgRect.w, height: imgRect.h }}
      >
        {resolvedUrl ? (
          <img
            src={resolvedUrl}
            alt={imageTitle || node.title}
            draggable={false}
            onLoad={(e) => {
              const im = e.currentTarget
              if (im.naturalWidth > 0 && im.naturalHeight > 0) {
                onSrcNaturalSize({ w: im.naturalWidth, h: im.naturalHeight })
              }
            }}
          />
        ) : (
          <div className="fc-outpaint-src-ph">
            <ImageIcon size={20} strokeWidth={1.6} />
            <span>接入底图预览扩图</span>
          </div>
        )}
      </div>

      <svg
        className="fc-outpaint-dim-svg"
        width={stageSize.w}
        height={stageSize.h}
        viewBox={`0 0 ${stageSize.w} ${stageSize.h}`}
        aria-hidden="true"
      >
        <defs>
          <mask id={cropMaskId}>
            <rect x={imgRect.x} y={imgRect.y} width={imgRect.w} height={imgRect.h} fill="white" />
            <rect x={frameRect.x} y={frameRect.y} width={frameRect.w} height={frameRect.h} fill="black" />
          </mask>
        </defs>
        <rect
          x={imgRect.x}
          y={imgRect.y}
          width={imgRect.w}
          height={imgRect.h}
          fill="rgba(6, 6, 8, 0.62)"
          mask={`url(#${cropMaskId})`}
        />
      </svg>

      {dragState?.snapX !== null && dragState?.snapX !== undefined && (
        <span className="fc-outpaint-guide is-v" style={{ left: imgRect.x + dragState.snapX * imgRect.w }} aria-hidden="true" />
      )}
      {dragState?.snapY !== null && dragState?.snapY !== undefined && (
        <span className="fc-outpaint-guide is-h" style={{ top: imgRect.y + dragState.snapY * imgRect.h }} aria-hidden="true" />
      )}

      <div
        className={`fc-outpaint-frame ${!activeAnalysis.hasExpansion ? 'is-no-expand' : ''}`}
        style={{ left: frameRect.x, top: frameRect.y, width: frameRect.w, height: frameRect.h }}
        onMouseDown={(e) => startDrag(e, 'pan')}
        title="拖动平移取景位置，拖拽边缘或角点固定比例缩放"
      >
        <span className="fc-op-grid-v l1" aria-hidden="true" />
        <span className="fc-op-grid-v l2" aria-hidden="true" />
        <span className="fc-op-grid-h l1" aria-hidden="true" />
        <span className="fc-op-grid-h l2" aria-hidden="true" />

        {OUTPAINT_HANDLES.map((h) => (
          <span
            key={h}
            className={`fc-outpaint-handle is-${h} ${h.length === 2 ? 'is-corner' : 'is-edge'}`}
            onMouseDown={(e) => startDrag(e, h)}
          />
        ))}
      </div>

      {!activeAnalysis.hasExpansion ? (
        <span className="fc-outpaint-warn-pill">当前无扩展区域 · 请拉大或平移取景框</span>
      ) : isDragging ? (
        <span className="fc-outpaint-live-pill tabular">
          扩展 {activeAnalysis.expandAreaPct}% · {activeAnalysis.scaleFactor}×
        </span>
      ) : null}
    </div>
  )
}

/* ==================== 3. 画面裁切 / 视频画幅重构暗房舞台 ==================== */

export function FlowCropViewportStage({
  node,
  imageUrl,
  imageTitle,
  srcNaturalSize,
  smartTrack = false,
  onSrcNaturalSize,
  onUpdateExtra,
}: {
  node: FlowCanvasNode
  imageUrl: string | null
  imageTitle?: string
  srcNaturalSize: OutpaintSize | null
  smartTrack?: boolean
  onSrcNaturalSize: (sz: OutpaintSize) => void
  onUpdateExtra: (patch: Record<string, unknown>) => void
}) {
  const stageRef = useRef<HTMLDivElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const [stageSize, setStageSize] = useState<{ w: number; h: number }>({ w: 540, h: 304 })
  const [dragRect, setDragRect] = useState<CropRect | null>(null)
  const [playing, setPlaying] = useState(false)
  const isVideo = node.kind === 'VIDEO'

  useEffect(() => {
    setPlaying(false)
  }, [imageUrl])

  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const sync = () => {
      if (el.clientWidth > 0 && el.clientHeight > 0) {
        setStageSize({ w: el.clientWidth, h: el.clientHeight })
      }
    }
    sync()
    const ro = new ResizeObserver(sync)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const toggleVideoPlay = (e: React.MouseEvent) => {
    e.stopPropagation()
    const v = videoRef.current
    if (!v) return
    if (v.paused) {
      void v.play().then(() => setPlaying(true)).catch(() => setPlaying(false))
    } else {
      v.pause()
      setPlaying(false)
    }
  }

  const extra = (node.params?.extra || {}) as Record<string, unknown>
  const resolved = useMemo(() => resolveCropState(extra, srcNaturalSize), [extra, srcNaturalSize])
  const imgRect = useMemo(
    () => computeCropStageImageRect(resolved.effAspect, stageSize.w, stageSize.h),
    [resolved.effAspect, stageSize.w, stageSize.h],
  )

  const activeRect = dragRect ?? resolved.rect
  const cropPx = {
    x: imgRect.x + activeRect.x * imgRect.w,
    y: imgRect.y + activeRect.y * imgRect.h,
    w: activeRect.w * imgRect.w,
    h: activeRect.h * imgRect.h,
  }
  const liveOutW = Math.max(1, Math.round(activeRect.w * resolved.effSize.w))
  const liveOutH = Math.max(1, Math.round(activeRect.h * resolved.effSize.h))

  const startDrag = (e: React.MouseEvent, mode: 'pan' | OutpaintHandle) => {
    if (e.button !== 0) return
    e.stopPropagation()
    e.preventDefault()
    const stageEl = stageRef.current
    if (!stageEl) return
    const rect = stageEl.getBoundingClientRect()
    if (!rect.width || !rect.height) return

    const scaleX = stageEl.clientWidth / rect.width
    const scaleY = stageEl.clientHeight / rect.height
    const startClientX = e.clientX
    const startClientY = e.clientY
    const startRect = resolved.rect
    const targetAspect = getCropRatioAspect(resolved.ratioId)
    const effAspect = resolved.effAspect
    const imgW = Math.max(1, imgRect.w)
    const imgH = Math.max(1, imgRect.h)

    let latest = startRect
    setDragRect(startRect)

    const onMove = (ev: MouseEvent) => {
      const dxLocal = (ev.clientX - startClientX) * scaleX
      const dyLocal = (ev.clientY - startClientY) * scaleY
      const dxNorm = dxLocal / imgW
      const dyNorm = dyLocal / imgH
      const next =
        mode === 'pan'
          ? panCropRect(startRect, dxNorm, dyNorm)
          : resizeCropRect(startRect, mode, dxNorm, dyNorm, effAspect, targetAspect)
      latest = next
      setDragRect(next)
    }

    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      setDragRect(null)
      onUpdateExtra({ cropRect: latest })
    }

    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  const isQuarter = resolved.rotate === 90 || resolved.rotate === 270
  const innerW = isQuarter ? imgRect.h : imgRect.w
  const innerH = isQuarter ? imgRect.w : imgRect.h
  const imgTransform = `translate(-50%, -50%) scale(${resolved.flipH ? -1 : 1}, ${resolved.flipV ? -1 : 1}) rotate(${resolved.rotate}deg)`
  const safeNodeId = node.id.replace(/[^a-zA-Z0-9_-]/g, '_')
  const cropMaskId = `fc_crop_mask_${safeNodeId}`
  const isDragging = dragRect !== null
  const resolvedUrl = imageUrl ? resolveMediaUrl(imageUrl) : ''

  return (
    <div
      ref={stageRef}
      className={`fc-crop-stage ${isDragging ? 'is-dragging' : ''}`}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <div
        className={`fc-crop-src ${resolvedUrl ? '' : 'is-placeholder'}`}
        style={{ left: imgRect.x, top: imgRect.y, width: imgRect.w, height: imgRect.h }}
      >
        {resolvedUrl ? (
          isVideo ? (
            <video
              ref={videoRef}
              src={resolvedUrl}
              playsInline
              loop
              muted
              style={{ width: innerW, height: innerH, transform: imgTransform }}
              onLoadedMetadata={(e) => {
                const v = e.currentTarget
                if (v.videoWidth > 0 && v.videoHeight > 0) {
                  onSrcNaturalSize({ w: v.videoWidth, h: v.videoHeight })
                }
              }}
              onEnded={() => setPlaying(false)}
            />
          ) : (
            <img
              src={resolvedUrl}
              alt={imageTitle || node.title}
              draggable={false}
              style={{ width: innerW, height: innerH, transform: imgTransform }}
              onLoad={(e) => {
                const im = e.currentTarget
                if (im.naturalWidth > 0 && im.naturalHeight > 0) {
                  onSrcNaturalSize({ w: im.naturalWidth, h: im.naturalHeight })
                }
              }}
            />
          )
        ) : (
          <div
            className="fc-outpaint-src-ph"
            style={{ transform: `scale(${resolved.flipH ? -1 : 1}, ${resolved.flipV ? -1 : 1}) rotate(${resolved.rotate}deg)` }}
          >
            {isVideo ? <Video size={20} strokeWidth={1.6} /> : <ImageIcon size={20} strokeWidth={1.6} />}
            <span>{isVideo ? '接入源视频预览裁切' : '接入底图预览裁切'}</span>
          </div>
        )}
      </div>

      <svg
        className="fc-crop-dim-svg"
        width={stageSize.w}
        height={stageSize.h}
        viewBox={`0 0 ${stageSize.w} ${stageSize.h}`}
        aria-hidden="true"
      >
        <defs>
          <mask id={cropMaskId}>
            <rect x={imgRect.x} y={imgRect.y} width={imgRect.w} height={imgRect.h} fill="white" />
            <rect x={cropPx.x} y={cropPx.y} width={cropPx.w} height={cropPx.h} fill="black" />
          </mask>
        </defs>
        <rect
          x={imgRect.x}
          y={imgRect.y}
          width={imgRect.w}
          height={imgRect.h}
          fill="rgba(6, 6, 8, 0.58)"
          mask={`url(#${cropMaskId})`}
        />
      </svg>

      <div
        className="fc-crop-frame"
        style={{ left: cropPx.x, top: cropPx.y, width: cropPx.w, height: cropPx.h }}
        onMouseDown={(e) => startDrag(e, 'pan')}
        title="拖动框内平移裁切区域，拖拽角点或边缘调整裁切范围"
      >
        <span className="fc-op-grid-v l1" aria-hidden="true" />
        <span className="fc-op-grid-v l2" aria-hidden="true" />
        <span className="fc-op-grid-h l1" aria-hidden="true" />
        <span className="fc-op-grid-h l2" aria-hidden="true" />

        {smartTrack && (
          <span className="fc-crop-track-badge" aria-hidden="true">
            <Crosshair size={10} strokeWidth={2.2} />
            <span>智能追踪</span>
          </span>
        )}

        {OUTPAINT_HANDLES.map((h) => (
          <span
            key={h}
            className={`fc-outpaint-handle is-${h} ${h.length === 2 ? 'is-corner' : 'is-edge'}`}
            onMouseDown={(e) => startDrag(e, h)}
          />
        ))}
      </div>

      {isVideo && resolvedUrl && (
        <button
          type="button"
          className="fc-crop-play-btn"
          title={playing ? '暂停预览' : '播放预览'}
          aria-label={playing ? '暂停预览' : '播放预览'}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={toggleVideoPlay}
        >
          {playing ? <Pause size={11} strokeWidth={2.3} /> : <Play size={11} strokeWidth={2.3} />}
        </button>
      )}

      {isDragging && (
        <span className="fc-outpaint-live-pill tabular">
          {liveOutW} × {liveOutH}
        </span>
      )}
    </div>
  )
}

/* ==================== 4. 暗房基础控件（扩图顶栏 / 填充滑块 / 自绘下拉 / 药丸开关 / 同步参考槽） ==================== */

function FlowOutpaintTopBar({
  extra,
  srcNaturalSize,
  onUpdateExtra,
}: {
  extra: Record<string, unknown>
  srcNaturalSize?: OutpaintSize | null
  onUpdateExtra: (patch: Record<string, unknown>) => void
}) {
  const resolved = useMemo(() => resolveOutpaintState(extra, srcNaturalSize), [extra, srcNaturalSize])
  const [ratioOpen, setRatioOpen] = useState(false)
  const [anchor, setAnchor] = useState<{ left: number; top: number; bottom: number } | null>(null)
  const [draftW, setDraftW] = useState<string>(String(resolved.width))
  const [draftH, setDraftH] = useState<string>(String(resolved.height))
  const btnRef = useRef<HTMLButtonElement>(null)
  const popIdRef = useRef(`fc_op_ratio_${Math.random().toString(36).slice(2)}`)

  useEffect(() => setDraftW(String(resolved.width)), [resolved.width])
  useEffect(() => setDraftH(String(resolved.height)), [resolved.height])

  useEffect(
    () =>
      nodePopover.subscribe((cur) => {
        if (cur !== popIdRef.current) setRatioOpen(false)
      }),
    [],
  )
  useEffect(() => {
    if (ratioOpen) nodePopover.open(popIdRef.current)
    else nodePopover.close(popIdRef.current)
  }, [ratioOpen])

  useEffect(() => {
    if (!ratioOpen) return
    const update = () => {
      const r = btnRef.current?.getBoundingClientRect()
      if (!r) return
      setAnchor({ left: r.left, top: r.top, bottom: r.bottom })
    }
    update()
    const onDocDown = (e: MouseEvent) => {
      const t = e.target as HTMLElement | null
      if (btnRef.current?.contains(t) || t?.closest('.fc-proc-ratio-pop')) return
      setRatioOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setRatioOpen(false)
    }
    window.addEventListener('mousedown', onDocDown)
    window.addEventListener('keydown', onKey)
    window.addEventListener('resize', update)
    return () => {
      window.removeEventListener('mousedown', onDocDown)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', update)
    }
  }, [ratioOpen])

  const applyDimensions = (nextW: number, nextH: number, forcedRatioId?: string, resetDefaultFrame = false) => {
    const w = clampOutpaintPx(nextW)
    const h = clampOutpaintPx(nextH)
    const ratioId = forcedRatioId ?? matchOutpaintRatioPreset(w, h, srcNaturalSize)
    const targetAspect = w / h
    const nextFrame = resetDefaultFrame
      ? computeDefaultOutpaintFrame(resolved.srcAspect, targetAspect)
      : retargetOutpaintFrame(resolved.frame, resolved.srcAspect, targetAspect)
    const info = analyzeOutpaintFrame(nextFrame)
    onUpdateExtra({
      outpaintRatio: ratioId,
      outpaintWidth: w,
      outpaintHeight: h,
      outpaintFrame: nextFrame,
      outpaintExpand: info.expand,
    })
  }

  const handleSelectPreset = (ratioId: string) => {
    const presetSz = getPresetOutputSize(ratioId, srcNaturalSize)
    applyDimensions(presetSz.w, presetSz.h, ratioId, true)
    setRatioOpen(false)
  }

  const commitDraft = (axis: 'w' | 'h', rawStr: string) => {
    const parsed = parseInt(rawStr.replace(/[^\d]/g, ''), 10)
    if (!Number.isFinite(parsed) || parsed <= 0) {
      if (axis === 'w') setDraftW(String(resolved.width))
      else setDraftH(String(resolved.height))
      return
    }
    const clamped = clampOutpaintPx(parsed)
    if (axis === 'w') {
      setDraftW(String(clamped))
      if (clamped !== resolved.width) applyDimensions(clamped, resolved.height)
    } else {
      setDraftH(String(clamped))
      if (clamped !== resolved.height) applyDimensions(resolved.width, clamped)
    }
  }

  const stepDraft = (axis: 'w' | 'h', delta: number) => {
    if (axis === 'w') {
      const next = clampOutpaintPx(resolved.width + delta)
      setDraftW(String(next))
      applyDimensions(next, resolved.height)
    } else {
      const next = clampOutpaintPx(resolved.height + delta)
      setDraftH(String(next))
      applyDimensions(resolved.width, next)
    }
  }

  const currentPresetLabel =
    resolved.ratioId === 'custom'
      ? `自定义 (${resolved.width}×${resolved.height})`
      : OUTPAINT_RATIOS.find((r) => r.id === resolved.ratioId)?.label || resolved.ratioId

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800
  const popW = 232
  const estH = 234
  const left = anchor ? Math.max(10, Math.min(anchor.left, vw - popW - 10)) : 20
  const openAbove = Boolean(anchor && anchor.bottom + 8 + estH > vh - 12 && anchor.top > estH + 30)
  const wrapStyle: React.CSSProperties =
    openAbove && anchor
      ? { position: 'fixed', left, bottom: Math.max(12, vh - anchor.top + 8), pointerEvents: 'auto' }
      : { position: 'fixed', left, top: anchor ? Math.max(12, anchor.bottom + 8) : 80, pointerEvents: 'auto' }

  return (
    <div className="fc-proc-outpaint-head">
      <button
        ref={btnRef}
        type="button"
        className={`fc-proc-ratio-btn ${ratioOpen ? 'is-open' : ''}`}
        title={`目标比例：${currentPresetLabel}`}
        aria-label={`选择扩图比例，当前 ${currentPresetLabel}`}
        onClick={(e) => {
          e.stopPropagation()
          const r = e.currentTarget.getBoundingClientRect()
          setAnchor({ left: r.left, top: r.top, bottom: r.bottom })
          setRatioOpen((v) => !v)
        }}
      >
        <OutpaintRatioGlyph w={resolved.width} h={resolved.height} maxW={16} maxH={14} />
      </button>

      <div className="fc-proc-dim-group">
        <label className="fc-proc-dim-pill" title={`目标输出宽度（${OUTPAINT_MIN_PX}–${OUTPAINT_MAX_PX}px）`}>
          <span>W</span>
          <input
            type="text"
            inputMode="numeric"
            className="tabular"
            value={draftW}
            onChange={(e) => setDraftW(e.target.value.replace(/[^\d]/g, '').slice(0, 4))}
            onBlur={() => commitDraft('w', draftW)}
            onKeyDown={(e) => {
              e.stopPropagation()
              if (e.key === 'Enter') {
                commitDraft('w', draftW)
                e.currentTarget.blur()
              } else if (e.key === 'ArrowUp') {
                e.preventDefault()
                stepDraft('w', e.shiftKey ? 64 : 16)
              } else if (e.key === 'ArrowDown') {
                e.preventDefault()
                stepDraft('w', e.shiftKey ? -64 : -16)
              }
            }}
          />
        </label>

        <button
          type="button"
          className="fc-proc-dim-swap"
          title="互换宽高"
          aria-label="互换宽高"
          onClick={() => applyDimensions(resolved.height, resolved.width, undefined, true)}
        >
          <ArrowLeftRight size={12} strokeWidth={2} />
        </button>

        <label className="fc-proc-dim-pill" title={`目标输出高度（${OUTPAINT_MIN_PX}–${OUTPAINT_MAX_PX}px）`}>
          <span>H</span>
          <input
            type="text"
            inputMode="numeric"
            className="tabular"
            value={draftH}
            onChange={(e) => setDraftH(e.target.value.replace(/[^\d]/g, '').slice(0, 4))}
            onBlur={() => commitDraft('h', draftH)}
            onKeyDown={(e) => {
              e.stopPropagation()
              if (e.key === 'Enter') {
                commitDraft('h', draftH)
                e.currentTarget.blur()
              } else if (e.key === 'ArrowUp') {
                e.preventDefault()
                stepDraft('h', e.shiftKey ? 64 : 16)
              } else if (e.key === 'ArrowDown') {
                e.preventDefault()
                stepDraft('h', e.shiftKey ? -64 : -16)
              }
            }}
          />
        </label>
      </div>

      {ratioOpen &&
        createPortal(
          <div
            className="fc-portal-root"
            style={{ position: 'fixed', inset: 0, zIndex: 324, pointerEvents: 'none' }}
            onClick={(e) => e.stopPropagation()}
            onWheel={(e) => e.stopPropagation()}
          >
            <div style={wrapStyle}>
              <div
                className="fc-proc-ratio-pop"
                onClick={(e) => e.stopPropagation()}
                onMouseDown={(e) => e.stopPropagation()}
                onMouseUp={(e) => e.stopPropagation()}
                onWheel={(e) => e.stopPropagation()}
              >
                <div className="fc-proc-ratio-pop-head">
                  <span>扩图比例</span>
                  <span className="fc-proc-ratio-pop-cur tabular">
                    {resolved.ratioId === 'custom' ? '自定义' : currentPresetLabel}
                  </span>
                </div>
                <div className="fc-proc-ratio-grid">
                  {OUTPAINT_RATIOS.map((r) => {
                    const gw = r.id === 'original' ? resolved.src.w : r.w
                    const gh = r.id === 'original' ? resolved.src.h : r.h
                    const active = resolved.ratioId === r.id
                    return (
                      <button
                        key={r.id}
                        type="button"
                        className={`fc-proc-ratio-card ${active ? 'is-on' : ''}`}
                        onClick={() => handleSelectPreset(r.id)}
                      >
                        <OutpaintRatioGlyph w={gw} h={gh} maxW={22} maxH={16} />
                        <span className="tabular">{r.label}</span>
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}

function FlowFillSlider({
  label,
  value,
  min = 0,
  max = 100,
  unit = '%',
  resetValue,
  onChange,
}: {
  label: string
  value: number
  min?: number
  max?: number
  unit?: string
  resetValue?: number
  onChange: (next: number) => void
}) {
  const trackRef = useRef<HTMLDivElement>(null)
  const [dragging, setDragging] = useState(false)
  const clamped = Math.max(min, Math.min(max, Math.round(value)))
  const pct = max > min ? ((clamped - min) / (max - min)) * 100 : 0
  const displayVal = unit ? `${clamped}${unit}` : clamped > 0 ? `+${clamped}` : String(clamped)

  const updateFromClientX = (clientX: number) => {
    const el = trackRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    if (!rect.width) return
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width))
    onChange(Math.round(min + ratio * (max - min)))
  }

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    e.stopPropagation()
    e.preventDefault()
    setDragging(true)
    updateFromClientX(e.clientX)

    const onMove = (ev: MouseEvent) => updateFromClientX(ev.clientX)
    const onUp = () => {
      setDragging(false)
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  return (
    <div
      ref={trackRef}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={clamped}
      title={resetValue !== undefined ? '拖动调节，双击归零' : '拖动调节'}
      className={`fc-proc-slider ${dragging ? 'is-dragging' : ''}`}
      onMouseDown={handleMouseDown}
      onDoubleClick={(e) => {
        e.stopPropagation()
        if (resetValue !== undefined) onChange(resetValue)
      }}
      onKeyDown={(e) => {
        e.stopPropagation()
        const step = e.shiftKey ? 10 : 1
        if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
          e.preventDefault()
          onChange(Math.min(max, clamped + step))
        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
          e.preventDefault()
          onChange(Math.max(min, clamped - step))
        }
      }}
    >
      <div className={`fc-proc-slider-bar ${pct < 6 ? 'is-tiny' : ''}`} style={{ width: `${pct}%` }} aria-hidden="true">
        <span className="fc-proc-slider-knob" />
      </div>
      <span className="fc-proc-slider-label">{label}</span>
      <span className="fc-proc-slider-val tabular">{displayVal}</span>
    </div>
  )
}

function FlowInlineSelect({
  value,
  options,
  onChange,
}: {
  value: string
  options: Array<{ value: string; label: string }>
  onChange: (next: string) => void
}) {
  const btnRef = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [anchor, setAnchor] = useState<{ left: number; top: number; bottom: number; width: number } | null>(null)
  const popIdRef = useRef(`fc_psel_${Math.random().toString(36).slice(2)}`)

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
      setAnchor({ left: r.left, top: r.top, bottom: r.bottom, width: r.width })
    }
    update()
    const onDocDown = (e: MouseEvent) => {
      const t = e.target as HTMLElement | null
      if (btnRef.current?.contains(t) || t?.closest('.fc-np-dd-pop')) return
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

  const current = options.find((o) => o.value === value) || options[0]
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800
  const popW = Math.max(108, Math.round(anchor?.width || 108))
  const estH = options.length * 32 + 12
  const left = anchor ? Math.max(8, Math.min(anchor.left, vw - popW - 8)) : 20
  const openAbove = Boolean(anchor && anchor.bottom + 6 + estH > vh - 10 && anchor.top > estH + 20)
  const wrapStyle: React.CSSProperties =
    openAbove && anchor
      ? { position: 'fixed', left, bottom: Math.max(10, vh - anchor.top + 6), width: popW, pointerEvents: 'auto' }
      : { position: 'fixed', left, top: anchor ? Math.max(10, anchor.bottom + 6) : 80, width: popW, pointerEvents: 'auto' }

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className={`fc-proc-select-btn ${open ? 'is-open' : ''}`}
        onClick={(e) => {
          e.stopPropagation()
          const r = e.currentTarget.getBoundingClientRect()
          setAnchor({ left: r.left, top: r.top, bottom: r.bottom, width: r.width })
          setOpen((v) => !v)
        }}
      >
        <span>{current?.label || value}</span>
        <ChevronDown size={12} className="fc-proc-select-caret" aria-hidden="true" />
      </button>

      {open &&
        createPortal(
          <div
            className="fc-portal-root"
            style={{ position: 'fixed', inset: 0, zIndex: 324, pointerEvents: 'none' }}
            onClick={(e) => e.stopPropagation()}
            onWheel={(e) => e.stopPropagation()}
          >
            <div style={wrapStyle}>
              <div
                className="fc-np-dd-pop"
                onClick={(e) => e.stopPropagation()}
                onMouseDown={(e) => e.stopPropagation()}
                onMouseUp={(e) => e.stopPropagation()}
                onWheel={(e) => e.stopPropagation()}
              >
                {options.map((opt) => {
                  const selected = opt.value === value
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      className={`fc-np-dd-row ${selected ? 'is-selected' : ''}`}
                      onClick={() => {
                        onChange(opt.value)
                        setOpen(false)
                      }}
                    >
                      <span className="fc-np-dd-text">{opt.label}</span>
                      {selected && <Check size={12} className="fc-np-dd-check" />}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}

function FlowToggleRow({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string
  hint?: string
  checked: boolean
  onChange: (next: boolean) => void
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      className={`fc-proc-toggle-row ${checked ? 'is-on' : ''}`}
      onClick={() => onChange(!checked)}
    >
      <span className="fc-proc-toggle-copy">
        <strong>{label}</strong>
        {hint && <span>{hint}</span>}
      </span>
      <span className="fc-proc-toggle-track" aria-hidden="true">
        <span className="fc-proc-toggle-knob" />
      </span>
    </button>
  )
}

function FlowSyncedInputSlot({
  node,
  paramKey,
  label,
  modality,
  boundNodes,
  onBindMaterial,
  onBindCanvasNode,
  onUnbind,
}: {
  node: FlowCanvasNode
  paramKey: string
  label: string
  modality: ModalityKind
  boundNodes: FlowCanvasNode[]
  onBindMaterial: (key: string, material: WorkspaceNode) => void
  onBindCanvasNode: (key: string, srcNodeId: string) => void
  onUnbind: (key: string, srcNodeId: string) => void
}) {
  const [picking, setPicking] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const materials = useCanvasVaultStore((s) => s.materials)
  const uploadEphemeralBlob = useCanvasVaultStore((s) => s.uploadEphemeralBlob)
  const addEphemeralSourceNode = useCanvasGraphStore((s) => s.addEphemeralSourceNode)

  const candidates = useMemo(
    () => materials.filter((n) => materialMatchesModalities(n, [modality])),
    [materials, modality],
  )

  const bound = boundNodes[0]
  const accept = modality === 'AUDIO' ? 'audio/*' : modality === 'VIDEO' ? 'video/*' : 'image/*'
  const EmptyIcon = modality === 'AUDIO' ? AudioLines : modality === 'VIDEO' ? Video : ImagePlus

  const handleUpload = async (file: File) => {
    const up = await uploadEphemeralBlob(file, file.name)
    if (!up) return
    const srcId = addEphemeralSourceNode({
      title: file.name.replace(/\.[^.]+$/, '') || label,
      kind: modality,
      fileRef: up.fileRef,
      url: up.url,
      pos: { x: Math.round(node.x - 420), y: Math.round(node.y) },
    })
    onBindCanvasNode(paramKey, srcId)
  }

  return (
    <div className="fc-proc-ref-slot">
      <div className="fc-proc-ref-head">
        <span>{label}</span>
        {bound && (
          <button type="button" className="fc-proc-ref-clear" onClick={() => onUnbind(paramKey, bound.id)}>
            移除
          </button>
        )}
      </div>

      {bound ? (
        <div className="fc-proc-ref-bound">
          {bound.outputUrl && modality === 'IMAGE' ? (
            <img src={resolveMediaUrl(bound.outputUrl)} alt={bound.title} className="fc-proc-ref-thumb" />
          ) : (
            <span className="fc-proc-ref-ico">
              <EmptyIcon size={14} strokeWidth={1.85} />
            </span>
          )}
          <div className="fc-proc-ref-meta">
            <strong>{bound.title}</strong>
            <span>已接入 · 同步连线</span>
          </div>
        </div>
      ) : (
        <div className="fc-proc-ref-empty">
          <EmptyIcon size={17} strokeWidth={1.65} />
          <strong>接入{label}</strong>
          <div className="fc-proc-ref-actions">
            <button type="button" className="fc-proc-mini-btn" onClick={() => setPicking((v) => !v)}>
              素材库
            </button>
            <button type="button" className="fc-proc-mini-btn" onClick={() => fileRef.current?.click()}>
              <Upload size={11} />
              上传
            </button>
          </div>
        </div>
      )}

      {picking && (
        <div className="fc-proc-ref-picker">
          {candidates.length === 0 ? (
            <div className="fc-proc-ref-picker-empty">暂无可用{label}，可直接上传</div>
          ) : (
            candidates.slice(0, 8).map((mat) => {
              const thumbUrl = getPrimaryTake(mat)?.url
              return (
                <button
                  key={mat.id}
                  type="button"
                  className="fc-proc-ref-pick-item"
                  onClick={() => {
                    onBindMaterial(paramKey, mat)
                    setPicking(false)
                  }}
                >
                  {modality === 'IMAGE' && thumbUrl ? (
                    <img src={resolveMediaUrl(thumbUrl)} alt={mat.title} />
                  ) : (
                    <span className="fc-proc-ref-pick-ph">
                      <EmptyIcon size={11} strokeWidth={1.85} />
                    </span>
                  )}
                  <span>{mat.title}</span>
                </button>
              )
            })
          )}
        </div>
      )}

      <input
        ref={fileRef}
        type="file"
        accept={accept}
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) void handleUpload(f)
        }}
      />
    </div>
  )
}

/* ==================== 5. 左侧竖向工具选择细栏 ==================== */

export function FlowProcessToolRail({
  toolId,
  activeSubId,
  onSelectSubTool,
}: {
  toolId: string
  activeSubId: string
  onSelectSubTool: (sub: ProcessSubToolDef) => void
}) {
  const [hoveredTip, setHoveredTip] = useState<{
    sub: ProcessSubToolDef
    side: 'left' | 'right'
    left?: number
    right?: number
    top: number
  } | null>(null)
  const subTools = getProcessSubTools(toolId)
  if (!subTools.length) return null

  const showTipFor = (e: React.MouseEvent<HTMLButtonElement>, sub: ProcessSubToolDef) => {
    const r = e.currentTarget.getBoundingClientRect()
    const vw = window.innerWidth
    const vh = window.innerHeight
    const btnLeft = r.left
    const btnRight = r.right
    const btnMidY = (r.top + r.bottom) / 2
    const estW = Math.min(256, Math.max(146, Math.max(sub.label.length * 13, sub.hint.length * 10.6) + 28))
    const gap = 10
    const leftSpace = btnLeft - 76
    const rightSpace = vw - btnRight - 14
    const openLeft = leftSpace >= estW + gap || (leftSpace > rightSpace && leftSpace >= 120)
    const clampedTop = Math.max(28, Math.min(vh - 28, btnMidY))
    setHoveredTip(
      openLeft
        ? { sub, side: 'left', right: Math.max(10, vw - btnLeft + gap), top: clampedTop }
        : { sub, side: 'right', left: Math.min(vw - estW - 10, btnRight + gap), top: clampedTop },
    )
  }

  return (
    <div
      className="fc-proc-rail"
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onMouseLeave={() => setHoveredTip(null)}
    >
      {subTools.map((sub) => {
        const active = sub.id === activeSubId
        return (
          <button
            key={sub.id}
            type="button"
            className={`fc-proc-rail-btn ${active ? 'is-active' : ''}`}
            onClick={() => {
              setHoveredTip(null)
              onSelectSubTool(sub)
            }}
            onMouseEnter={(e) => showTipFor(e, sub)}
            onMouseLeave={() => setHoveredTip((cur) => (cur?.sub.id === sub.id ? null : cur))}
            aria-label={sub.label}
          >
            <SubToolIcon icon={sub.icon} size={16} />
          </button>
        )
      })}

      {hoveredTip &&
        createPortal(
          <div className="fc-portal-root" style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 340 }}>
            <div
              className={`fc-proc-rail-tip is-${hoveredTip.side}`}
              style={{
                position: 'fixed',
                top: hoveredTip.top,
                ...(hoveredTip.side === 'left' ? { right: hoveredTip.right } : { left: hoveredTip.left }),
              }}
            >
              <strong>{hoveredTip.sub.label}</strong>
              <span>{hoveredTip.sub.hint}</span>
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}

/* ==================== 6. 主卡片底部外侧居中浮栏（绘制选项条 / 执行按钮互斥） ==================== */

export function FlowProcessBottomDock({
  node,
  subTool,
  drawTool,
  brushSize,
  annotationCount,
  areaAnnotationCount,
  invertMask,
  outpaintInfo,
  cropInfo,
  onSetDrawTool,
  onSetBrushSize,
  onToggleInvertMask,
  onUndoAnnotation,
  onClearAnnotations,
  onResetOutpaint,
  onResetCrop,
  onRun,
}: {
  node: FlowCanvasNode
  subTool: ProcessSubToolDef
  drawTool: DrawToolKind
  brushSize: number
  annotationCount: number
  areaAnnotationCount: number
  invertMask: boolean
  outpaintInfo?: {
    isDefault: boolean
    hasExpansion: boolean
    expandAreaPct: number
    scaleFactor: number
  } | null
  cropInfo?: {
    isDefault: boolean
    outPx: OutpaintSize
  } | null
  onSetDrawTool: (t: DrawToolKind) => void
  onSetBrushSize: (sz: number) => void
  onToggleInvertMask: () => void
  onUndoAnnotation: () => void
  onClearAnnotations: () => void
  onResetOutpaint?: () => void
  onResetCrop?: () => void
  onRun: () => void
}) {
  const modeLabel =
    drawTool === 'brush' ? '涂抹' : drawTool === 'box' ? '框选' : drawTool === 'point' ? '标点' : ''
  const supportsInvert = drawTool === 'brush' || drawTool === 'box'
  const invertActive = Boolean(invertMask && areaAnnotationCount > 0)

  return (
    <div
      className="fc-proc-bottom-dock"
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      {drawTool ? (
        <div className="fc-draw-bar">
          <span className="fc-draw-mode-tag">{modeLabel}</span>
          {drawTool === 'brush' && (
            <>
              <span className="fc-draw-sep" />
              <div className="fc-draw-sizes" title="笔刷粗细">
                {[
                  { sz: 3, dot: 6, label: '细笔刷' },
                  { sz: 5.5, dot: 9, label: '中笔刷' },
                  { sz: 9, dot: 12, label: '粗笔刷' },
                ].map((opt) => (
                  <button
                    key={opt.sz}
                    type="button"
                    title={opt.label}
                    className={`fc-draw-sz-btn ${Math.abs(brushSize - opt.sz) < 0.6 ? 'is-active' : ''}`}
                    onClick={() => onSetBrushSize(opt.sz)}
                  >
                    <span style={{ width: opt.dot, height: opt.dot }} />
                  </button>
                ))}
              </div>
            </>
          )}
          {supportsInvert && (
            <>
              <span className="fc-draw-sep" />
              <button
                type="button"
                className={`fc-draw-act ${invertActive ? 'is-active' : ''}`}
                disabled={areaAnnotationCount === 0}
                onClick={onToggleInvertMask}
                title={
                  areaAnnotationCount === 0
                    ? '先涂抹或框选区域后即可反选'
                    : invertActive
                      ? '已反选：点击恢复选中涂鸦区域'
                      : '反选：选中涂鸦以外的所有区域'
                }
              >
                <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path
                    fillRule="evenodd"
                    clipRule="evenodd"
                    d="M3 2h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1Zm2.2 3.2v5.6h5.6V5.2H5.2Z"
                    fill="currentColor"
                  />
                </svg>
                <span>反选</span>
              </button>
            </>
          )}
          <span className="fc-draw-sep" />
          <button
            type="button"
            className="fc-draw-act"
            disabled={annotationCount === 0}
            onClick={onUndoAnnotation}
            title="撤销上一条标注"
          >
            <Undo2 size={12} />
            <span>撤销</span>
          </button>
          <button
            type="button"
            className="fc-draw-act"
            disabled={annotationCount === 0}
            onClick={onClearAnnotations}
            title="清空全部标注"
          >
            <Trash2 size={12} />
            <span>清空</span>
          </button>
          <span className="fc-draw-sep" />
          <button type="button" className="fc-draw-done" onClick={() => onSetDrawTool(null)}>
            <Check size={12} />
            <span>完成</span>
          </button>
        </div>
      ) : (
        <div className="fc-proc-dock-row">
          <button
            type="button"
            className="fc-proc-ext-run"
            title={subTool.actionLabel}
            disabled={node.status === 'running'}
            onClick={onRun}
          >
            <span className="fc-proc-run-tri" aria-hidden="true" />
            <span>{node.status === 'running' ? '处理中…' : subTool.actionLabel}</span>
          </button>

          {outpaintInfo && onResetOutpaint && (
            <div className="fc-proc-stat-bar">
              <span className={`fc-proc-stat-val tabular ${outpaintInfo.hasExpansion ? '' : 'is-warn'}`}>
                {outpaintInfo.hasExpansion ? `扩展 ${outpaintInfo.expandAreaPct}%` : '无扩展'}
              </span>
              <span className="fc-draw-sep" />
              <button
                type="button"
                className="fc-proc-reset-btn"
                disabled={outpaintInfo.isDefault}
                onClick={onResetOutpaint}
                title="重置取景框为原图居中"
              >
                <RotateCcw size={11} strokeWidth={2.1} />
                <span>重置</span>
              </button>
            </div>
          )}

          {cropInfo && onResetCrop && (
            <div className="fc-proc-stat-bar">
              <span className="fc-proc-stat-val tabular">
                {cropInfo.outPx.w}×{cropInfo.outPx.h}
              </span>
              <span className="fc-draw-sep" />
              <button
                type="button"
                className="fc-proc-reset-btn"
                disabled={cropInfo.isDefault}
                onClick={onResetCrop}
                title="重置裁切、旋转与翻转"
              >
                <RotateCcw size={11} strokeWidth={2.1} />
                <span>重置</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/* ==================== 7. 右侧动态属性编辑栏（264px 暗房浮卡） ==================== */

export function FlowProcessInspectorPanel({
  node,
  upstream,
  subTool,
  srcNaturalSize,
  relightLights,
  activeRelightId,
  onSelectRelight,
  onReplaceRelightLights,
  onLiveUpdateRelight,
  onCommitRelight,
  onAnimateRelightTo,
  drawTool,
  onToggleDrawTool,
  onHoverAnnotation,
  onPromptChange,
  onUpdateParams,
  onUpdateExtra,
  onPickRefItem,
  onBindMaterial,
  onBindCanvasNode,
  onUnbindInput,
  onSubmitRun,
}: {
  node: FlowCanvasNode
  upstream: FlowCanvasNode[]
  subTool: ProcessSubToolDef
  srcNaturalSize?: OutpaintSize | null
  relightLights?: RelightLight[]
  activeRelightId?: string
  onSelectRelight?: (id: string) => void
  onReplaceRelightLights?: (nextLights: RelightLight[], nextActiveId?: string) => void
  onLiveUpdateRelight?: (id: string, patch: Partial<RelightLight>) => void
  onCommitRelight?: (id: string, patch: Partial<RelightLight>) => void
  onAnimateRelightTo?: (id: string, targetAzimuth: number, targetElevation: number) => void
  drawTool: DrawToolKind
  onToggleDrawTool: (t: Exclude<DrawToolKind, null>) => void
  onHoverAnnotation: (n: number | null) => void
  onPromptChange: (nextPrompt: string) => void
  onUpdateParams: (patch: Partial<WorkflowNodeParams>) => void
  onUpdateExtra: (patch: Record<string, unknown>) => void
  onPickRefItem: (item: FlowRefPickItem) => WorkflowPromptRef | null
  onBindMaterial: (key: string, material: WorkspaceNode) => void
  onBindCanvasNode: (key: string, srcNodeId: string) => void
  onUnbindInput: (key: string, srcNodeId: string) => void
  onSubmitRun: () => void
}) {
  const params: WorkflowNodeParams = node.params || {
    model: subTool.defaultModel,
    ratio: '16:9',
    resolution: node.kind === 'VIDEO' ? '768P' : '2K',
    prompt: '',
    cost: subTool.cost,
  }
  const extra = (params.extra || {}) as Record<string, unknown>

  const bindings = useMemo(() => resolveFlowInputBindings(node, upstream), [node, upstream])
  const boundFor = (key: string) => bindings.find((b) => b.param.key === key)?.nodes || []

  const models: ModelCatalogItem[] = useMemo(() => {
    if (subTool.isLocal) return []
    const merged: ModelCatalogItem[] = []
    const seen = new Set<string>()
    for (const lookupId of subTool.modelToolIds) {
      for (const m of getModelsForTool(lookupId)) {
        if (!seen.has(m.id)) {
          seen.add(m.id)
          merged.push(m)
        }
      }
    }
    return merged
  }, [subTool])

  const isVideo = node.kind === 'VIDEO'
  const isEditWithDrawBar = subTool.id === 'edit'
  const isImageOutpaint = !isVideo && subTool.id === 'outpaint'
  const isImageColor = !isVideo && subTool.id === 'color_grade'
  const isVideoCharDrive = isVideo && subTool.id === 'character_drive'
  const CHAR_DRIVE_MODES = ['角色替换', '动作迁移', '视频换脸'] as const
  const activeCharMode = CHAR_DRIVE_MODES.includes(params.subMode as (typeof CHAR_DRIVE_MODES)[number])
    ? (params.subMode as (typeof CHAR_DRIVE_MODES)[number])
    : '角色替换'
  const charModeIdx = CHAR_DRIVE_MODES.indexOf(activeCharMode)
  const selectCharMode = (mode: (typeof CHAR_DRIVE_MODES)[number]) => {
    if (mode === '视频换脸') {
      const faceModel = models.find((m) => m.id === 'facefusion-3')
      onUpdateParams(
        faceModel && params.model !== faceModel.id
          ? { subMode: mode, model: faceModel.id, cost: faceModel.cost }
          : { subMode: mode },
      )
      return
    }
    const driveModel = models.find((m) => m.id === 'wan-animate-2.2') || models[0]
    onUpdateParams(
      driveModel && params.model === 'facefusion-3'
        ? { subMode: mode, model: driveModel.id, cost: driveModel.cost }
        : { subMode: mode },
    )
  }

  const annotations = useMemo(() => parseEditAnnotations(extra.annotations), [extra.annotations])
  const annotationColors = useMemo(() => {
    const map: Record<number, string> = {}
    for (const a of annotations) map[a.n] = a.color
    return map
  }, [annotations])

  const renderControls = () => {
    if (!isVideo) {
      switch (subTool.id) {
        case 'edit':
          return (
            <div className="fc-prompt-box fc-proc-edit-composer">
              <FlowToolComposer
                key="edit"
                nodeId={node.id}
                value={params.prompt || ''}
                placeholder="描述修改指令，可用上方工具涂抹/框选/标点，或 @ 引用素材…"
                refs={params.refs || []}
                skills={params.skills || []}
                upstreams={upstream}
                allowedModalities={getAllowedRefModalities(node)}
                annotationColors={annotationColors}
                onHoverAnnotation={onHoverAnnotation}
                onChange={onPromptChange}
                onSkillsChange={(next) => onUpdateParams({ skills: next })}
                onPickRefItem={onPickRefItem}
                onSubmitRun={onSubmitRun}
              />
              {models.length > 0 && (
                <div className="fc-prompt-foot fc-proc-edit-foot">
                  <FlowModelPicker
                    value={params.model || subTool.defaultModel}
                    models={models}
                    currentParams={params}
                    onSelect={(patch) => onUpdateParams(patch)}
                  />
                </div>
              )}
            </div>
          )

        case 'outpaint':
          return (
            <div className="fc-prompt-box fc-proc-edit-composer">
              <FlowToolComposer
                key="outpaint"
                nodeId={node.id}
                value={params.prompt || ''}
                placeholder="可选：描述延展区域的环境细节，留空则自动延续，或 @ 引用参考图…"
                refs={params.refs || []}
                skills={params.skills || []}
                upstreams={upstream}
                allowedModalities={getAllowedRefModalities(node)}
                onChange={(next) => onUpdateParams({ prompt: next })}
                onSkillsChange={(next) => onUpdateParams({ skills: next })}
                onPickRefItem={onPickRefItem}
                onSubmitRun={onSubmitRun}
              />
              {models.length > 0 && (
                <div className="fc-prompt-foot fc-proc-edit-foot">
                  <FlowModelPicker
                    value={params.model || subTool.defaultModel}
                    models={models}
                    currentParams={params}
                    onSelect={(patch) => onUpdateParams(patch)}
                  />
                </div>
              )}
            </div>
          )

        case 'upscale': {
          const factor = String(extra.scaleFactor || '2x')
          const mult = factor === '4x' ? 4 : factor === '3x' ? 3 : 2
          const baseW = srcNaturalSize?.w || 1024
          const baseH = srcNaturalSize?.h || 576
          const basePx = `${baseW * mult}×${baseH * mult}`
          const sharpenVal = Number(extra.upscaleSharpen ?? extra.sharpness ?? 40)
          const smoothVal = Number(extra.upscaleSmooth ?? 30)
          const fixCompVal = Number(extra.upscaleFixCompression ?? 35)
          return (
            <div className="fc-proc-stack">
              <div className="fc-proc-row-between">
                <div className="fc-proc-kv">
                  <strong>放大倍率</strong>
                  <span className="tabular">{basePx}</span>
                </div>
                <div className="fc-proc-seg">
                  {['2x', '3x', '4x'].map((f) => (
                    <button
                      key={f}
                      type="button"
                      className={factor === f ? 'is-active' : ''}
                      onClick={() => onUpdateExtra({ scaleFactor: f })}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>

              <div className="fc-proc-two-col">
                <div className="fc-proc-field">
                  <span className="fc-proc-field-lbl">模型</span>
                  <div className="fc-proc-model-fit">
                    <FlowModelPicker
                      value={params.model || subTool.defaultModel}
                      models={models}
                      currentParams={params}
                      onSelect={(patch) => onUpdateParams(patch)}
                    />
                  </div>
                </div>
                <div className="fc-proc-field">
                  <span className="fc-proc-field-lbl">格式</span>
                  <FlowInlineSelect
                    value={String(extra.outputFormat || 'PNG')}
                    options={[
                      { value: 'PNG', label: 'PNG' },
                      { value: 'JPEG', label: 'JPEG' },
                      { value: 'WEBP', label: 'WEBP' },
                    ]}
                    onChange={(v) => onUpdateExtra({ outputFormat: v })}
                  />
                </div>
              </div>

              <div className="fc-proc-slider-group">
                <FlowFillSlider label="锐化" value={sharpenVal} onChange={(v) => onUpdateExtra({ upscaleSharpen: v, sharpness: v })} />
                <FlowFillSlider label="平滑" value={smoothVal} onChange={(v) => onUpdateExtra({ upscaleSmooth: v })} />
                <FlowFillSlider label="压缩修复" value={fixCompVal} onChange={(v) => onUpdateExtra({ upscaleFixCompression: v })} />
              </div>
            </div>
          )
        }

        case 'crop': {
          const cropState = resolveCropState(extra, srcNaturalSize)
          const applyRotate = (deltaDeg: number) => {
            const nextRot = normalizeCropRotate(cropState.rotate + deltaDeg)
            const nextEff = resolveEffectiveCropSize(srcNaturalSize, nextRot)
            const nextRect = computeDefaultCropRect(nextEff.w / nextEff.h, cropState.ratioId)
            onUpdateExtra({ cropRotate: nextRot, cropRect: nextRect })
          }
          return (
            <div className="fc-proc-stack">
              <div className="fc-proc-crop-sec">
                <div className="fc-proc-crop-head">
                  <span>裁切比例</span>
                  <span className="fc-proc-crop-val tabular">
                    {cropState.outPx.w}×{cropState.outPx.h}
                  </span>
                </div>
                <div className="fc-proc-ratio-grid">
                  {CROP_RATIOS.map((r) => {
                    const active = cropState.ratioId === r.id
                    return (
                      <button
                        key={r.id}
                        type="button"
                        className={`fc-proc-ratio-card ${active ? 'is-on' : ''}`}
                        onClick={() => {
                          const nextRect = computeDefaultCropRect(cropState.effAspect, r.id)
                          onUpdateExtra({ cropRatio: r.id, cropRect: nextRect })
                        }}
                      >
                        {r.id === 'free' ? (
                          <span className="fc-crop-free-glyph" aria-hidden="true" />
                        ) : (
                          <OutpaintRatioGlyph w={r.w} h={r.h} maxW={22} maxH={16} />
                        )}
                        <span className="tabular">{r.label}</span>
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="fc-proc-crop-sec">
                <div className="fc-proc-crop-head">
                  <span>旋转与翻转</span>
                  {cropState.rotate !== 0 && <span className="fc-proc-crop-val tabular">{cropState.rotate}°</span>}
                </div>
                <div className="fc-proc-crop-actions">
                  <button type="button" className="fc-proc-crop-act" onClick={() => applyRotate(-90)}>
                    <RotateCcw size={13} strokeWidth={2} />
                    <span>左旋 90°</span>
                  </button>
                  <button type="button" className="fc-proc-crop-act" onClick={() => applyRotate(90)}>
                    <RotateCw size={13} strokeWidth={2} />
                    <span>右旋 90°</span>
                  </button>
                  <button
                    type="button"
                    className={`fc-proc-crop-act ${cropState.flipH ? 'is-active' : ''}`}
                    onClick={() => onUpdateExtra({ cropFlipH: !cropState.flipH })}
                  >
                    <FlipHorizontal2 size={13} strokeWidth={2} />
                    <span>水平翻转</span>
                  </button>
                  <button
                    type="button"
                    className={`fc-proc-crop-act ${cropState.flipV ? 'is-active' : ''}`}
                    onClick={() => onUpdateExtra({ cropFlipV: !cropState.flipV })}
                  >
                    <FlipVertical2 size={13} strokeWidth={2} />
                    <span>垂直翻转</span>
                  </button>
                </div>
              </div>
            </div>
          )
        }

        case 'color_grade': {
          const tab = String(extra.cgTab || 'reference')
          const manualSliders: Array<{ key: string; label: string; value: number }> = [
            { key: 'cgBrightness', label: '亮度', value: Number(extra.cgBrightness ?? extra.cgExposure ?? 0) },
            { key: 'cgContrast', label: '对比度', value: Number(extra.cgContrast ?? 0) },
            { key: 'cgWarmth', label: '色温', value: Number(extra.cgWarmth ?? 0) },
            { key: 'cgSaturation', label: '饱和度', value: Number(extra.cgSaturation ?? 0) },
            { key: 'cgHighlights', label: '高光', value: Number(extra.cgHighlights ?? 0) },
            { key: 'cgShadows', label: '阴影', value: Number(extra.cgShadows ?? 0) },
          ]
          return (
            <div className="fc-proc-stack">
              {tab === 'reference' ? (
                <>
                  <FlowSyncedInputSlot
                    node={node}
                    paramKey="refStyle"
                    label="调色参考图"
                    modality="IMAGE"
                    boundNodes={boundFor('refStyle')}
                    onBindMaterial={onBindMaterial}
                    onBindCanvasNode={onBindCanvasNode}
                    onUnbind={onUnbindInput}
                  />
                  <FlowFillSlider
                    label="色彩迁移强度"
                    min={10}
                    max={100}
                    value={Number(extra.cgRefStrength ?? 75)}
                    onChange={(v) => onUpdateExtra({ cgRefStrength: v })}
                  />
                  {models.length > 0 && (
                    <div className="fc-prompt-foot fc-proc-edit-foot">
                      <FlowModelPicker
                        value={params.model || subTool.defaultModel}
                        models={models}
                        currentParams={params}
                        onSelect={(patch) => onUpdateParams(patch)}
                      />
                    </div>
                  )}
                </>
              ) : (
                <div className="fc-proc-slider-group">
                  {manualSliders.map((sl) => (
                    <FlowFillSlider
                      key={sl.key}
                      label={sl.label}
                      min={-100}
                      max={100}
                      unit=""
                      resetValue={0}
                      value={sl.value}
                      onChange={(v) => onUpdateExtra({ [sl.key]: v })}
                    />
                  ))}
                </div>
              )}
            </div>
          )
        }

        case 'relight': {
          if (
            !relightLights ||
            !activeRelightId ||
            !onSelectRelight ||
            !onReplaceRelightLights ||
            !onLiveUpdateRelight ||
            !onCommitRelight ||
            !onAnimateRelightTo
          ) {
            return null
          }
          return (
            <FlowRelightInspectorControls
              lights={relightLights}
              activeLightId={activeRelightId}
              onSelectLight={onSelectRelight}
              onReplaceLights={onReplaceRelightLights}
              onLiveUpdateLight={onLiveUpdateRelight}
              onCommitLight={onCommitRelight}
              onAnimateLightTo={onAnimateRelightTo}
            />
          )
        }
      }
    }

    /* ---------- 视频：5 个二级工具 ---------- */
    switch (subTool.id) {
      case 'edit':
        return (
          <div className="fc-prompt-box fc-proc-edit-composer">
            <FlowToolComposer
              key="video-edit"
              nodeId={node.id}
              value={params.prompt || ''}
              placeholder="输入视频编辑指令，可用上方工具涂抹/框选/标点，或 @ 引用素材…"
              refs={params.refs || []}
              skills={params.skills || []}
              upstreams={upstream}
              allowedModalities={getAllowedRefModalities(node)}
              annotationColors={annotationColors}
              onHoverAnnotation={onHoverAnnotation}
              onChange={onPromptChange}
              onSkillsChange={(next) => onUpdateParams({ skills: next })}
              onPickRefItem={onPickRefItem}
              onSubmitRun={onSubmitRun}
            />
            {models.length > 0 && (
              <div className="fc-prompt-foot fc-proc-edit-foot">
                <FlowModelPicker
                  value={params.model || subTool.defaultModel}
                  models={models}
                  currentParams={params}
                  onSelect={(patch) => onUpdateParams(patch)}
                />
              </div>
            )}
          </div>
        )

      case 'enhance': {
        const factor = String(extra.vScale || '2x')
        const mult = factor === '4x' ? 4 : factor === '1x' ? 1 : 2
        const baseW = srcNaturalSize?.w || 1280
        const baseH = srcNaturalSize?.h || 720
        const basePx = `${baseW * mult}×${baseH * mult}`
        const sharpenVal = Number(extra.vSharpen ?? 35)
        const denoiseVal = Number(extra.vDenoise ?? 40)
        return (
          <div className="fc-proc-stack">
            <div className="fc-proc-row-between">
              <div className="fc-proc-kv">
                <strong>超分倍率</strong>
                <span className="tabular">{basePx}</span>
              </div>
              <div className="fc-proc-seg">
                {['1x', '2x', '4x'].map((f) => (
                  <button
                    key={f}
                    type="button"
                    className={factor === f ? 'is-active' : ''}
                    onClick={() => onUpdateExtra({ vScale: f })}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>

            <div className="fc-proc-two-col">
              <div className="fc-proc-field">
                <span className="fc-proc-field-lbl">模型</span>
                <div className="fc-proc-model-fit">
                  <FlowModelPicker
                    value={params.model || subTool.defaultModel}
                    models={models}
                    currentParams={params}
                    onSelect={(patch) => onUpdateParams(patch)}
                  />
                </div>
              </div>
              <div className="fc-proc-field">
                <span className="fc-proc-field-lbl">帧率</span>
                <FlowInlineSelect
                  value={String(extra.targetFps || '60fps')}
                  options={[
                    { value: '原帧率', label: '原帧率' },
                    { value: '30fps', label: '30 fps' },
                    { value: '60fps', label: '60 fps' },
                  ]}
                  onChange={(v) => onUpdateExtra({ targetFps: v })}
                />
              </div>
            </div>

            <div className="fc-proc-slider-group">
              <FlowFillSlider label="锐化" value={sharpenVal} onChange={(v) => onUpdateExtra({ vSharpen: v })} />
              <FlowFillSlider label="降噪修复" value={denoiseVal} onChange={(v) => onUpdateExtra({ vDenoise: v })} />
            </div>

            <FlowToggleRow
              label="去闪烁防抖"
              checked={Boolean(extra.deflicker ?? true)}
              onChange={(v) => onUpdateExtra({ deflicker: v })}
            />
          </div>
        )
      }

      case 'lipsync':
        return (
          <div className="fc-proc-stack">
            <FlowSyncedInputSlot
              node={node}
              paramKey="driveAudio"
              label="驱动音轨"
              modality="AUDIO"
              boundNodes={boundFor('driveAudio')}
              onBindMaterial={onBindMaterial}
              onBindCanvasNode={onBindCanvasNode}
              onUnbind={onUnbindInput}
            />
            <div className="fc-proc-slider-group">
              <FlowFillSlider
                label="口型自然度"
                value={Number(extra.lipNatural ?? 80)}
                onChange={(v) => onUpdateExtra({ lipNatural: v })}
              />
              <FlowFillSlider
                label="表情联动"
                value={Number(extra.lipExpr ?? 60)}
                onChange={(v) => onUpdateExtra({ lipExpr: v })}
              />
            </div>
            {models.length > 0 && (
              <div className="fc-prompt-foot fc-proc-edit-foot">
                <FlowModelPicker
                  value={params.model || subTool.defaultModel}
                  models={models}
                  currentParams={params}
                  onSelect={(patch) => onUpdateParams(patch)}
                />
              </div>
            )}
          </div>
        )

      case 'character_drive':
        return (
          <div className="fc-proc-stack">
            <FlowSyncedInputSlot
              node={node}
              paramKey="refChar"
              label={activeCharMode === '视频换脸' ? '人脸参考图' : '角色参考图'}
              modality="IMAGE"
              boundNodes={boundFor('refChar')}
              onBindMaterial={onBindMaterial}
              onBindCanvasNode={onBindCanvasNode}
              onUnbind={onUnbindInput}
            />
            {activeCharMode === '视频换脸' ? (
              <>
                <FlowFillSlider
                  label="身份相似度"
                  value={Number(extra.faceWeight ?? 90)}
                  onChange={(v) => onUpdateExtra({ faceWeight: v })}
                />
                <FlowToggleRow
                  label="保留原微表情"
                  checked={Boolean(extra.keepExpr ?? true)}
                  onChange={(v) => onUpdateExtra({ keepExpr: v })}
                />
              </>
            ) : activeCharMode === '动作迁移' ? (
              <div className="fc-proc-slider-group">
                <FlowFillSlider
                  label="动作跟随度"
                  value={Number(extra.poseWeight ?? 85)}
                  onChange={(v) => onUpdateExtra({ poseWeight: v })}
                />
                <FlowFillSlider
                  label="表情同步"
                  value={Number(extra.exprWeight ?? 75)}
                  onChange={(v) => onUpdateExtra({ exprWeight: v })}
                />
              </div>
            ) : (
              <>
                <FlowFillSlider
                  label="动作跟随度"
                  value={Number(extra.poseWeight ?? 85)}
                  onChange={(v) => onUpdateExtra({ poseWeight: v })}
                />
                <FlowToggleRow
                  label="保留原画面光影"
                  checked={Boolean(extra.preserveLight ?? true)}
                  onChange={(v) => onUpdateExtra({ preserveLight: v })}
                />
              </>
            )}
            {models.length > 0 && (
              <div className="fc-prompt-foot fc-proc-edit-foot">
                <FlowModelPicker
                  value={params.model || subTool.defaultModel}
                  models={models}
                  currentParams={params}
                  onSelect={(patch) => onUpdateParams(patch)}
                />
              </div>
            )}
          </div>
        )

      case 'crop': {
        const cropState = resolveCropState(extra, srcNaturalSize)
        const applyRotate = (deltaDeg: number) => {
          const nextRot = normalizeCropRotate(cropState.rotate + deltaDeg)
          const nextEff = resolveEffectiveCropSize(srcNaturalSize, nextRot)
          const nextRect = computeDefaultCropRect(nextEff.w / nextEff.h, cropState.ratioId)
          onUpdateExtra({ cropRotate: nextRot, cropRect: nextRect })
        }
        return (
          <div className="fc-proc-stack">
            <div className="fc-proc-crop-sec">
              <div className="fc-proc-crop-head">
                <span>目标画幅</span>
                <span className="fc-proc-crop-val tabular">
                  {cropState.outPx.w}×{cropState.outPx.h}
                </span>
              </div>
              <div className="fc-proc-ratio-grid">
                {CROP_RATIOS.map((r) => {
                  const active = cropState.ratioId === r.id
                  return (
                    <button
                      key={r.id}
                      type="button"
                      className={`fc-proc-ratio-card ${active ? 'is-on' : ''}`}
                      onClick={() => {
                        const nextRect = computeDefaultCropRect(cropState.effAspect, r.id)
                        onUpdateExtra({ cropRatio: r.id, cropRect: nextRect })
                      }}
                    >
                      {r.id === 'free' ? (
                        <span className="fc-crop-free-glyph" aria-hidden="true" />
                      ) : (
                        <OutpaintRatioGlyph w={r.w} h={r.h} maxW={22} maxH={16} />
                      )}
                      <span className="tabular">{r.label}</span>
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="fc-proc-crop-sec">
              <div className="fc-proc-crop-head">
                <span>旋转与翻转</span>
                {cropState.rotate !== 0 && <span className="fc-proc-crop-val tabular">{cropState.rotate}°</span>}
              </div>
              <div className="fc-proc-crop-actions">
                <button type="button" className="fc-proc-crop-act" onClick={() => applyRotate(-90)}>
                  <RotateCcw size={13} strokeWidth={2} />
                  <span>左旋 90°</span>
                </button>
                <button type="button" className="fc-proc-crop-act" onClick={() => applyRotate(90)}>
                  <RotateCw size={13} strokeWidth={2} />
                  <span>右旋 90°</span>
                </button>
                <button
                  type="button"
                  className={`fc-proc-crop-act ${cropState.flipH ? 'is-active' : ''}`}
                  onClick={() => onUpdateExtra({ cropFlipH: !cropState.flipH })}
                >
                  <FlipHorizontal2 size={13} strokeWidth={2} />
                  <span>水平翻转</span>
                </button>
                <button
                  type="button"
                  className={`fc-proc-crop-act ${cropState.flipV ? 'is-active' : ''}`}
                  onClick={() => onUpdateExtra({ cropFlipV: !cropState.flipV })}
                >
                  <FlipVertical2 size={13} strokeWidth={2} />
                  <span>垂直翻转</span>
                </button>
              </div>
            </div>

            <FlowToggleRow
              label="主体智能居中追踪"
              checked={Boolean(extra.smartTrack ?? true)}
              onChange={(v) => onUpdateExtra({ smartTrack: v })}
            />
          </div>
        )
      }

      default:
        return null
    }
  }

  const drawTabIdx = drawTool === 'brush' ? 0 : drawTool === 'box' ? 1 : drawTool === 'point' ? 2 : -1

  return (
    <div
      className="fc-proc-panel"
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      {isEditWithDrawBar ? (
        <div className="fc-proc-sw-head">
          <div className={`fc-proc-switcher ${drawTool ? 'has-active' : ''}`} role="tablist" aria-label="画面标注工具">
            <div
              className="fc-proc-sw-thumb"
              style={drawTabIdx >= 0 ? { transform: `translateX(${drawTabIdx * 100}%)` } : undefined}
            />
            <button
              type="button"
              role="tab"
              aria-selected={drawTool === 'brush'}
              className={`fc-proc-sw-tab ${drawTool === 'brush' ? 'is-active' : ''}`}
              title="涂抹标注区域（再点退出绘制）"
              onClick={() => onToggleDrawTool('brush')}
            >
              <Paintbrush size={13} strokeWidth={2} />
              <span>涂抹</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={drawTool === 'box'}
              className={`fc-proc-sw-tab ${drawTool === 'box' ? 'is-active' : ''}`}
              title="框选目标范围（再点退出绘制）"
              onClick={() => onToggleDrawTool('box')}
            >
              <BoxSelect size={13} strokeWidth={2} />
              <span>框选</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={drawTool === 'point'}
              className={`fc-proc-sw-tab ${drawTool === 'point' ? 'is-active' : ''}`}
              title="标点定位目标（再点退出绘制）"
              onClick={() => onToggleDrawTool('point')}
            >
              <Crosshair size={13} strokeWidth={2} />
              <span>标点</span>
            </button>
          </div>
        </div>
      ) : isImageOutpaint ? (
        <FlowOutpaintTopBar extra={extra} srcNaturalSize={srcNaturalSize} onUpdateExtra={onUpdateExtra} />
      ) : isImageColor ? (
        <div className="fc-proc-sw-head">
          <div className="fc-proc-switcher is-2col has-active" role="tablist" aria-label="调色模式">
            <div
              className="fc-proc-sw-thumb"
              style={{ transform: `translateX(${String(extra.cgTab || 'reference') === 'custom' ? '100%' : '0%'})` }}
            />
            <button
              type="button"
              role="tab"
              aria-selected={String(extra.cgTab || 'reference') === 'reference'}
              className={`fc-proc-sw-tab ${String(extra.cgTab || 'reference') === 'reference' ? 'is-active' : ''}`}
              onClick={() => onUpdateExtra({ cgTab: 'reference' })}
            >
              参考调色
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={String(extra.cgTab || 'reference') === 'custom'}
              className={`fc-proc-sw-tab ${String(extra.cgTab || 'reference') === 'custom' ? 'is-active' : ''}`}
              onClick={() => onUpdateExtra({ cgTab: 'custom' })}
            >
              手动精调
            </button>
          </div>
        </div>
      ) : isVideoCharDrive ? (
        <div className="fc-proc-sw-head">
          <div className="fc-proc-switcher has-active" role="tablist" aria-label="角色驱动模式">
            <div className="fc-proc-sw-thumb" style={{ transform: `translateX(${charModeIdx * 100}%)` }} />
            {CHAR_DRIVE_MODES.map((m) => (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={activeCharMode === m}
                className={`fc-proc-sw-tab ${activeCharMode === m ? 'is-active' : ''}`}
                onClick={() => selectCharMode(m)}
              >
                {m}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <div className="fc-proc-panel-body">{renderControls()}</div>
    </div>
  )
}
