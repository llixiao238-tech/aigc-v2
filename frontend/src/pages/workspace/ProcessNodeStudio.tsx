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
import {
  getProcessSubTools,
  resolveProcessSubTool,
  type ModalityKind,
  type ProcessSubToolDef,
} from './atomicTools'
import { getModelsForTool, type ModelCatalogItem } from './modelCatalog'
import ModelPickerPopover from './ModelPickerPopover'
import { getBodyZoom, getFixedViewport } from './menuPosition'
import { nodePopover } from './nodePopovers'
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
} from './outpaintMath'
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
} from './cropMath'
import { RelightInspectorControls } from './RelightStudio'
import type { RelightLight } from './relightMath'
import ToolNodeComposer from './ToolNodeComposer'
import { getAllowedRefModalities, materialMatchesModalities, resolveInputBindings } from './toolInputs'
import {
  getPrimaryTake,
  type WorkflowNode,
  type WorkflowNodeParams,
  type WorkflowPromptRef,
  type WorkspaceNode,
} from './types'
import { useWorkflowStore } from './workflowStore'
import { useWorkspaceStore } from './workspaceStore'

/* ==================== 图标与常量预设 ==================== */

function SubToolIcon({ icon, size = 16 }: { icon: ProcessSubToolDef['icon']; size?: number }) {
  switch (icon) {
    case 'edit':
      return <Paintbrush size={size} strokeWidth={1.8} />
    case 'outpaint':
      return <Expand size={size} strokeWidth={1.8} />
    case 'upscale':
      return <Maximize2 size={size} strokeWidth={1.8} />
    case 'crop':
      return <Crop size={size} strokeWidth={1.8} />
    case 'color_grade':
      return <Contrast size={size} strokeWidth={1.8} />
    case 'relight':
      return <Sun size={size} strokeWidth={1.8} />
    case 'enhance':
      return <Sparkles size={size} strokeWidth={1.8} />
    case 'lipsync':
      return <AudioLines size={size} strokeWidth={1.8} />
    case 'character_drive':
      return <UserCheck size={size} strokeWidth={1.8} />
    default:
      return <Wand2 size={size} strokeWidth={1.8} />
  }
}

export type DrawToolKind = 'brush' | 'box' | 'point' | null

export interface EditAnnotation {
  id: string
  n: number
  kind: 'brush' | 'box' | 'point'
  color: string
  /** 涂抹路径点（归一化 0~100%）与线宽（相对 100 基准） */
  points?: Array<{ x: number; y: number }>
  stroke?: number
  /** 框选/标点归一化坐标（0~100%） */
  x?: number
  y?: number
  w?: number
  h?: number
}

export const ANNOTATION_COLORS = ['#3b82f6', '#10b981', '#f97316', '#8b5cf6', '#ec4899', '#06b6d4']

export function annotationTokenOf(a: Pick<EditAnnotation, 'kind' | 'n'>): string {
  const prefix = a.kind === 'brush' ? '区域' : a.kind === 'box' ? '框' : '点'
  return `[${prefix}${a.n}]`
}

export function parseEditAnnotations(raw: unknown): EditAnnotation[] {
  if (!Array.isArray(raw)) return []
  return raw
    .filter((item): item is EditAnnotation => Boolean(item && typeof item === 'object' && typeof (item as EditAnnotation).n === 'number'))
    .map((item) => ({
      ...item,
      color: item.color || ANNOTATION_COLORS[(item.n - 1) % ANNOTATION_COLORS.length],
    }))
}

export function extractAnnotationNumbers(prompt: string): Set<number> {
  const set = new Set<number>()
  const re = /\[(区域|框|点)(\d+)\]/g
  let m: RegExpExecArray | null
  while ((m = re.exec(prompt))) {
    set.add(Number(m[2]))
  }
  return set
}

export function appendAnnotationToken(prompt: string, token: string): string {
  const trimmed = prompt.trimEnd()
  if (!trimmed) return `${token} `
  return `${trimmed} ${token} `
}

export function removeAnnotationToken(prompt: string, n: number): string {
  const re = new RegExp(`\\s*\\[(?:区域|框|点)${n}\\]\\s*`, 'g')
  return prompt.replace(re, ' ').replace(/\s{2,}/g, ' ').trimStart()
}

export function stripAllAnnotationTokens(prompt: string): string {
  return prompt.replace(/\s*\[(?:区域|框|点)\d+\]\s*/g, ' ').replace(/\s{2,}/g, ' ').trim()
}

/** 根据调色滑块计算实时 CSS filter（用于在主视口即时预览） */
export function buildProcessPreviewStyle(
  node: WorkflowNode,
  isExpanded: boolean,
): React.CSSProperties | undefined {
  if (!isExpanded) return undefined
  const sub = resolveProcessSubTool(node.toolId, node.params?.extra?.subTool)
  if (!sub) return undefined
  const extra = (node.params?.extra || {}) as Record<string, unknown>

  if (sub.id === 'color_grade') {
    const bri = Number(extra.cgBrightness ?? extra.cgExposure ?? 0)
    const con = Number(extra.cgContrast ?? 0)
    const sat = Number(extra.cgSaturation ?? 0)
    const warm = Number(extra.cgWarmth ?? 0)
    const hi = Number(extra.cgHighlights ?? 0)
    const sh = Number(extra.cgShadows ?? 0)
    const effBri = 1 + (bri + hi * 0.25 + sh * 0.25) / 140
    const effCon = 1 + (con + hi * 0.15 - sh * 0.18) / 140
    const parts: string[] = []
    if (Math.abs(effBri - 1) > 0.005) parts.push(`brightness(${Math.max(0.2, effBri).toFixed(2)})`)
    if (Math.abs(effCon - 1) > 0.005) parts.push(`contrast(${Math.max(0.2, effCon).toFixed(2)})`)
    if (sat !== 0) parts.push(`saturate(${Math.max(0, 1 + sat / 100).toFixed(2)})`)
    if (warm > 0) parts.push(`sepia(${(warm / 180).toFixed(2)})`)
    if (warm < 0) parts.push(`hue-rotate(${Math.round(warm * 0.35)}deg)`)
    if (parts.length) return { filter: parts.join(' ') }
  }

  return undefined
}

/* ==================== 1. 主视口实时交互叠加层 ==================== */

export function ProcessViewportOverlay({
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
  onUpdateExtra,
}: {
  node: WorkflowNode
  isExpanded: boolean
  drawTool: DrawToolKind
  brushSize: number
  hoveredAnnotN: number | null
  invertMask: boolean
  onAddAnnotation: (draft: Omit<EditAnnotation, 'id' | 'n' | 'color'>) => void
  onDeleteAnnotation: (id: string) => void
  onHoverAnnotation: (n: number | null) => void
  onToggleInvertMask: () => void
  onUpdateExtra: (patch: Record<string, unknown>) => void
}) {
  void onUpdateExtra
  const overlayRef = useRef<HTMLDivElement>(null)
  const [draftBrush, setDraftBrush] = useState<Array<{ x: number; y: number }> | null>(null)
  const [draftBox, setDraftBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null)
  const sub = resolveProcessSubTool(node.toolId, node.params?.extra?.subTool)
  if (!isExpanded || !sub) return null

  const extra = (node.params?.extra || {}) as Record<string, unknown>

  // 0) 图像局部编辑 & 视频编辑：原位涂抹 / 框选 / 标点矢量层 + 反选蒙版 + 悬浮左上角删除
  if (sub.id === 'edit') {
    const annotations = parseEditAnnotations(extra.annotations)
    const areaAnnotations = annotations.filter((a) => a.kind === 'brush' || a.kind === 'box')
    const effectiveInvert = Boolean(invertMask && areaAnnotations.length > 0)
    const isDrawingMode = drawTool !== null
    const isDrafting = draftBrush !== null || draftBox !== null
    const nextColor = ANNOTATION_COLORS[annotations.length % ANNOTATION_COLORS.length]
    const safeNodeId = node.id.replace(/[^a-zA-Z0-9_-]/g, '_')
    const invertMaskId = `proc_inv_mask_${safeNodeId}`
    const invertHatchId = `proc_inv_hatch_${safeNodeId}`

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
      if (target.closest('.krea-draw-bar, .krea-annot-del, .krea-invert-pill')) return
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
      return {
        x,
        y,
        w: Math.max(6, x2 - x),
        h: Math.max(6, y2 - y),
      }
    }

    if (!isDrawingMode && annotations.length === 0) return null

    return (
      <div
        ref={overlayRef}
        className={`krea-proc-overlay is-annot ${isDrawingMode ? 'is-drawing' : ''} ${isDrafting ? 'is-drafting' : ''}`}
        onMouseDown={handleCanvasMouseDown}
        onClick={(e) => {
          if (isDrawingMode) e.stopPropagation()
        }}
        onDoubleClick={(e) => {
          if (isDrawingMode) e.stopPropagation()
        }}
      >
        <svg className="krea-annot-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {effectiveInvert && (
            <defs>
              <pattern
                id={invertHatchId}
                width="3.6"
                height="3.6"
                patternUnits="userSpaceOnUse"
                patternTransform="rotate(45)"
              >
                <line x1="0" y1="0" x2="0" y2="3.6" stroke="#3a82f6" strokeWidth="0.55" strokeOpacity="0.32" />
              </pattern>
              <mask id={invertMaskId}>
                <rect x="0" y="0" width="100" height="100" fill="white" />
                {areaAnnotations.map((a) => {
                  if (a.kind === 'brush') {
                    return (
                      <path
                        key={`mask_${a.id}`}
                        d={pathOf(a.points)}
                        fill="none"
                        stroke="black"
                        strokeWidth={a.stroke || 5.5}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    )
                  }
                  return (
                    <rect
                      key={`mask_${a.id}`}
                      x={a.x || 0}
                      y={a.y || 0}
                      width={a.w || 0}
                      height={a.h || 0}
                      rx={1}
                      fill="black"
                    />
                  )
                })}
              </mask>
            </defs>
          )}

          {/* 反选遮罩层：高亮涂抹与框选以外的所有区域 */}
          {effectiveInvert && (
            <>
              <rect
                x="0"
                y="0"
                width="100"
                height="100"
                fill="rgba(58, 130, 246, 0.22)"
                mask={`url(#${invertMaskId})`}
              />
              <rect
                x="0"
                y="0"
                width="100"
                height="100"
                fill={`url(#${invertHatchId})`}
                mask={`url(#${invertMaskId})`}
              />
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
                    strokeOpacity={hl ? 0.92 : 0.65}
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
                  strokeOpacity={hl ? 0.66 : 0.44}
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
              strokeOpacity={0.52}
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

        {/* 反选状态提示胶囊：退出绘制后也清晰可见，点击 × 可直接取消反选 */}
        {effectiveInvert && (
          <div
            className="krea-invert-pill"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
          >
            <span>已反选 · 编辑外部区域</span>
            <button
              type="button"
              className="krea-invert-pill-x"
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

        {/* 标注交互热区（悬停高亮 + 左上角删除按钮）与编号徽标（非拉伸 HTML 层，锐利不形变） */}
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
                className={`krea-annot-item is-point ${hl ? 'is-highlighted' : ''}`}
                style={{ left: `${a.x ?? 50}%`, top: `${a.y ?? 50}%` }}
                onMouseEnter={() => onHoverAnnotation(a.n)}
                onMouseLeave={() => onHoverAnnotation(null)}
              >
                <span className="krea-annot-pin" style={{ background: a.color }}>
                  {a.n}
                </span>
                <button
                  type="button"
                  className="krea-annot-del"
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
                className={`krea-annot-item is-box ${hl ? 'is-highlighted' : ''}`}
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
                  className="krea-annot-del"
                  title={`删除框选 ${a.n}`}
                  aria-label={`删除框选 ${a.n}`}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={handleDelete}
                >
                  <X size={10} strokeWidth={2.6} />
                </button>
                <span className="krea-annot-badge is-box-corner" style={{ background: a.color }}>
                  {a.n}
                </span>
              </div>
            )
          }

          // brush
          const bounds = boundsOfBrush(a.points, a.stroke)
          const mid = centerOfBrush(a.points)
          const relMidX = bounds.w > 0 ? ((mid.x - bounds.x) / bounds.w) * 100 : 50
          const relMidY = bounds.h > 0 ? ((mid.y - bounds.y) / bounds.h) * 100 : 50
          return (
            <div
              key={a.id}
              className={`krea-annot-item is-brush ${hl ? 'is-highlighted' : ''}`}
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
                className="krea-annot-del"
                title={`删除涂抹区域 ${a.n}`}
                aria-label={`删除涂抹区域 ${a.n}`}
                onMouseDown={(e) => e.stopPropagation()}
                onClick={handleDelete}
              >
                <X size={10} strokeWidth={2.6} />
              </button>
              <span
                className="krea-annot-badge"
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

  return null
}

/* ==================== 1.5 智能扩图：视口内独立微缩舞台（方案 1A + 2A + 3B） ==================== */

const OUTPAINT_HANDLES: OutpaintHandle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']

/** 比例可视化示意框：严格按目标宽高比绘制圆角矩形 */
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
  return <span className="outpaint-ratio-glyph" style={{ width: rw, height: rh }} aria-hidden="true" />
}

export function OutpaintViewportStage({
  node,
  imageUrl,
  imageTitle,
  srcNaturalSize,
  onSrcNaturalSize,
  onUpdateExtra,
}: {
  node: WorkflowNode
  imageUrl: string | null
  imageTitle?: string
  srcNaturalSize: OutpaintSize | null
  onSrcNaturalSize: (sz: OutpaintSize) => void
  onUpdateExtra: (patch: Record<string, unknown>) => void
}) {
  const stageRef = useRef<HTMLDivElement>(null)
  const [stageSize, setStageSize] = useState<{ w: number; h: number }>({ w: 630, h: 315 })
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
  const resolved = useMemo(
    () => resolveOutpaintState(extra, srcNaturalSize),
    [extra, srcNaturalSize],
  )

  const idleMetrics = useMemo(
    () => computeOutpaintStageMetrics(resolved.frame, resolved.srcAspect, stageSize.w, stageSize.h),
    [resolved.frame, resolved.srcAspect, stageSize.w, stageSize.h],
  )

  const activeFrame = dragState ? dragState.frame : resolved.frame
  const activeAnalysis = useMemo(() => analyzeOutpaintFrame(activeFrame), [activeFrame])

  // 拖拽进行中锁住原图舞台坐标系，防止鼠标移动时坐标反馈抖动；松手后平滑重算居中适配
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
        setDragState({
          frame: res.frame,
          metrics: lockedMetrics,
          mode,
          snapX: res.snapX,
          snapY: res.snapY,
        })
      } else {
        const nextFrame = resizeOutpaintFrame(startFrame, mode, dxSrc, dySrc, srcAspect, targetAspect)
        latestFrame = nextFrame
        setDragState({
          frame: nextFrame,
          metrics: lockedMetrics,
          mode,
          snapX: null,
          snapY: null,
        })
      }
    }

    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      setDragState(null)
      const info = analyzeOutpaintFrame(latestFrame)
      // 3B：拖拽框体只更新取景与扩展几何，不改动用户设定的目标 W / H 像素值
      onUpdateExtra({
        outpaintFrame: latestFrame,
        outpaintExpand: info.expand,
      })
    }

    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  const safeNodeId = node.id.replace(/[^a-zA-Z0-9_-]/g, '_')
  const cropMaskId = `outpaint_crop_mask_${safeNodeId}`
  const isDragging = dragState !== null

  return (
    <div
      ref={stageRef}
      className={`krea-outpaint-stage ${isDragging ? 'is-dragging' : ''}`}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      {/* Layer 2: 透明棋盘格扩展底（位于源图下方，仅在扩图框超出原图的区域显露） */}
      <div
        className="krea-outpaint-checker"
        style={{
          left: frameRect.x,
          top: frameRect.y,
          width: frameRect.w,
          height: frameRect.h,
        }}
        aria-hidden="true"
      />

      {/* Layer 3: 完整无裁切的原图主体 */}
      <div
        className={`krea-outpaint-src ${imageUrl ? '' : 'is-placeholder'}`}
        style={{
          left: imgRect.x,
          top: imgRect.y,
          width: imgRect.w,
          height: imgRect.h,
        }}
      >
        {imageUrl ? (
          <img
            src={imageUrl}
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
          <div className="krea-outpaint-src-ph">
            <ImageIcon size={20} strokeWidth={1.6} />
            <span>接入底图预览扩图</span>
          </div>
        )}
      </div>

      {/* Layer 4: 裁切柔化遮罩（仅柔化原图落在取景框以外的部分，贴近图 2 视觉层次） */}
      <svg
        className="krea-outpaint-dim-svg"
        width={stageSize.w}
        height={stageSize.h}
        viewBox={`0 0 ${stageSize.w} ${stageSize.h}`}
        aria-hidden="true"
      >
        <defs>
          <mask id={cropMaskId}>
            <rect
              x={imgRect.x}
              y={imgRect.y}
              width={imgRect.w}
              height={imgRect.h}
              fill="white"
            />
            <rect
              x={frameRect.x}
              y={frameRect.y}
              width={frameRect.w}
              height={frameRect.h}
              fill="black"
            />
          </mask>
        </defs>
        <rect
          x={imgRect.x}
          y={imgRect.y}
          width={imgRect.w}
          height={imgRect.h}
          fill="rgba(242, 241, 237, 0.56)"
          mask={`url(#${cropMaskId})`}
        />
      </svg>

      {/* Layer 5: 平移磁吸对齐参考线 */}
      {dragState?.snapX !== null && dragState?.snapX !== undefined && (
        <span
          className="krea-outpaint-guide is-v"
          style={{ left: imgRect.x + dragState.snapX * imgRect.w }}
          aria-hidden="true"
        />
      )}
      {dragState?.snapY !== null && dragState?.snapY !== undefined && (
        <span
          className="krea-outpaint-guide is-h"
          style={{ top: imgRect.y + dragState.snapY * imgRect.h }}
          aria-hidden="true"
        />
      )}

      {/* Layer 6: 可平移 + 固定比例 8 向手柄取景框 */}
      <div
        className={`krea-outpaint-frame ${!activeAnalysis.hasExpansion ? 'is-no-expand' : ''}`}
        style={{
          left: frameRect.x,
          top: frameRect.y,
          width: frameRect.w,
          height: frameRect.h,
        }}
        onMouseDown={(e) => startDrag(e, 'pan')}
        title="拖动可平移取景位置，拖拽边缘或角点可固定比例缩放"
      >
        <span className="outpaint-grid-v l1" aria-hidden="true" />
        <span className="outpaint-grid-v l2" aria-hidden="true" />
        <span className="outpaint-grid-h l1" aria-hidden="true" />
        <span className="outpaint-grid-h l2" aria-hidden="true" />

        {OUTPAINT_HANDLES.map((h) => (
          <span
            key={h}
            className={`krea-outpaint-handle is-${h} ${h.length === 2 ? 'is-corner' : 'is-edge'}`}
            onMouseDown={(e) => startDrag(e, h)}
          />
        ))}
      </div>

      {/* Layer 7: 状态轻提示（无扩展区警告 / 拖拽时瞬态读数） */}
      {!activeAnalysis.hasExpansion ? (
        <span className="krea-outpaint-warn-pill">当前无扩展区域 · 请拉大或平移取景框</span>
      ) : isDragging ? (
        <span className="krea-outpaint-live-pill tabular">
          扩展 {activeAnalysis.expandAreaPct}% · {activeAnalysis.scaleFactor}×
        </span>
      ) : null}
    </div>
  )
}

/* ==================== 1.55 画面裁切 / 视频画幅重构：视口内可拖拽裁切舞台（支持旋转/翻转实时预览） ==================== */

export function CropViewportStage({
  node,
  imageUrl,
  imageTitle,
  srcNaturalSize,
  smartTrack = false,
  onSrcNaturalSize,
  onUpdateExtra,
}: {
  node: WorkflowNode
  imageUrl: string | null
  imageTitle?: string
  srcNaturalSize: OutpaintSize | null
  smartTrack?: boolean
  onSrcNaturalSize: (sz: OutpaintSize) => void
  onUpdateExtra: (patch: Record<string, unknown>) => void
}) {
  const stageRef = useRef<HTMLDivElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const [stageSize, setStageSize] = useState<{ w: number; h: number }>({ w: 630, h: 315 })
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
  const cropMaskId = `crop_stage_mask_${safeNodeId}`
  const isDragging = dragRect !== null

  return (
    <div
      ref={stageRef}
      className={`krea-crop-stage ${isDragging ? 'is-dragging' : ''}`}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      {/* 旋转/翻转后的完整无裁切原图 / 源视频 */}
      <div
        className={`krea-crop-src ${imageUrl ? '' : 'is-placeholder'}`}
        style={{
          left: imgRect.x,
          top: imgRect.y,
          width: imgRect.w,
          height: imgRect.h,
        }}
      >
        {imageUrl ? (
          isVideo ? (
            <video
              ref={videoRef}
              src={imageUrl}
              playsInline
              loop
              muted
              style={{
                width: innerW,
                height: innerH,
                transform: imgTransform,
              }}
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
              src={imageUrl}
              alt={imageTitle || node.title}
              draggable={false}
              style={{
                width: innerW,
                height: innerH,
                transform: imgTransform,
              }}
              onLoad={(e) => {
                const im = e.currentTarget
                if (im.naturalWidth > 0 && im.naturalHeight > 0) {
                  onSrcNaturalSize({ w: im.naturalWidth, h: im.naturalHeight })
                }
              }}
            />
          )
        ) : (
          <div className="krea-outpaint-src-ph" style={{ transform: `scale(${resolved.flipH ? -1 : 1}, ${resolved.flipV ? -1 : 1}) rotate(${resolved.rotate}deg)` }}>
            {isVideo ? <Video size={20} strokeWidth={1.6} /> : <ImageIcon size={20} strokeWidth={1.6} />}
            <span>{isVideo ? '接入源视频预览裁切' : '接入底图预览裁切'}</span>
          </div>
        )}
      </div>

      {/* 裁切框外暗角遮罩 */}
      <svg
        className="krea-crop-dim-svg"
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
          fill="rgba(16, 16, 18, 0.48)"
          mask={`url(#${cropMaskId})`}
        />
      </svg>

      {/* 可拖拽平移 + 8 向手柄裁切框 */}
      <div
        className="krea-crop-frame"
        style={{
          left: cropPx.x,
          top: cropPx.y,
          width: cropPx.w,
          height: cropPx.h,
        }}
        onMouseDown={(e) => startDrag(e, 'pan')}
        title="拖动框内可平移裁切区域，拖拽角点或边缘可调整裁切范围"
      >
        <span className="outpaint-grid-v l1" aria-hidden="true" />
        <span className="outpaint-grid-v l2" aria-hidden="true" />
        <span className="outpaint-grid-h l1" aria-hidden="true" />
        <span className="outpaint-grid-h l2" aria-hidden="true" />

        {smartTrack && (
          <span className="krea-crop-track-badge" aria-hidden="true">
            <Crosshair size={10} strokeWidth={2.2} />
            <span>智能追踪</span>
          </span>
        )}

        {OUTPAINT_HANDLES.map((h) => (
          <span
            key={h}
            className={`krea-outpaint-handle is-${h} ${h.length === 2 ? 'is-corner' : 'is-edge'}`}
            onMouseDown={(e) => startDrag(e, h)}
          />
        ))}
      </div>

      {isVideo && imageUrl && (
        <button
          type="button"
          className="krea-crop-play-btn"
          title={playing ? '暂停预览' : '播放预览'}
          aria-label={playing ? '暂停预览' : '播放预览'}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={toggleVideoPlay}
        >
          {playing ? <Pause size={11} strokeWidth={2.3} /> : <Play size={11} strokeWidth={2.3} />}
        </button>
      )}

      {isDragging && (
        <span className="krea-outpaint-live-pill tabular">
          {liveOutW} × {liveOutH}
        </span>
      )}
    </div>
  )
}

/* ==================== 1.6 智能扩图右侧顶栏（比例可视化按钮 + W ⇄ H 自定义胶囊） ==================== */

function OutpaintTopBar({
  extra,
  srcNaturalSize,
  onUpdateExtra,
}: {
  extra: Record<string, unknown>
  srcNaturalSize?: OutpaintSize | null
  onUpdateExtra: (patch: Record<string, unknown>) => void
}) {
  const wfScale = useWorkflowStore((s) => s.wfCam.scale)
  const resolved = useMemo(() => resolveOutpaintState(extra, srcNaturalSize), [extra, srcNaturalSize])
  const [ratioOpen, setRatioOpen] = useState(false)
  const [anchor, setAnchor] = useState<{ left: number; top: number; bottom: number } | null>(null)
  const [draftW, setDraftW] = useState<string>(String(resolved.width))
  const [draftH, setDraftH] = useState<string>(String(resolved.height))
  const btnRef = useRef<HTMLButtonElement>(null)
  const popIdRef = useRef(`op_ratio_${Math.random().toString(36).slice(2)}`)

  useEffect(() => {
    setDraftW(String(resolved.width))
  }, [resolved.width])

  useEffect(() => {
    setDraftH(String(resolved.height))
  }, [resolved.height])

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
      const z = getBodyZoom()
      setAnchor({ left: r.left / z, top: r.top / z, bottom: r.bottom / z })
    }
    update()
    const onDocClick = () => setRatioOpen(false)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setRatioOpen(false)
    }
    window.addEventListener('click', onDocClick)
    window.addEventListener('keydown', onKey)
    window.addEventListener('resize', update)
    return () => {
      window.removeEventListener('click', onDocClick)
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

  const handleSwap = () => {
    applyDimensions(resolved.height, resolved.width, undefined, true)
  }

  const currentPresetLabel =
    resolved.ratioId === 'custom'
      ? `自定义 (${resolved.width}×${resolved.height})`
      : OUTPAINT_RATIOS.find((r) => r.id === resolved.ratioId)?.label || resolved.ratioId

  // 弹出浮层视口边界自适应定位（与 MediaSettingsPopover 保持同源逻辑）
  const scale = Math.max(0.72, Math.min(1.06, Number((0.38 + wfScale * 0.62).toFixed(3))))
  const { width: vw, height: vh } = ratioOpen ? getFixedViewport() : { width: 0, height: 0 }
  const popW = 228
  const popVisW = Math.round(popW * scale)
  const estH = Math.round(234 * scale)
  const left = anchor ? Math.max(10, Math.min(anchor.left, vw - popVisW - 10)) : 20
  const openAbove = Boolean(anchor && anchor.bottom + 8 + estH > vh - 12 && anchor.top > estH + 30)
  const wrapStyle: React.CSSProperties =
    openAbove && anchor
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

  return (
    <div className="proc-outpaint-head">
      {/* 左侧比例选择按钮：按钮上只放当前选择比例的实时可视化示意 */}
      <button
        ref={btnRef}
        type="button"
        className={`proc-ratio-btn ${ratioOpen ? 'is-open' : ''}`}
        title={`目标比例：${currentPresetLabel}（点击选择）`}
        aria-label={`选择扩图比例，当前 ${currentPresetLabel}`}
        onClick={(e) => {
          e.stopPropagation()
          const r = e.currentTarget.getBoundingClientRect()
          const z = getBodyZoom()
          setAnchor({ left: r.left / z, top: r.top / z, bottom: r.bottom / z })
          setRatioOpen((v) => !v)
        }}
      >
        <OutpaintRatioGlyph w={resolved.width} h={resolved.height} maxW={16} maxH={14} />
      </button>

      {/* 右侧自定义宽高输入（参考图 1：W 胶囊 ⇄ H 胶囊） */}
      <div className="proc-dim-group">
        <label className="proc-dim-pill" title={`目标输出宽度（${OUTPAINT_MIN_PX}–${OUTPAINT_MAX_PX}px）`}>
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
          className="proc-dim-swap"
          title="互换宽高"
          aria-label="互换宽高"
          onClick={handleSwap}
        >
          <ArrowLeftRight size={12} strokeWidth={2} />
        </button>

        <label className="proc-dim-pill" title={`目标输出高度（${OUTPAINT_MIN_PX}–${OUTPAINT_MAX_PX}px）`}>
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

      {/* 比例选择二级弹出菜单 */}
      {ratioOpen &&
        createPortal(
          <div
            className="ws-v4-root"
            style={{ position: 'fixed', inset: 0, zIndex: 322, pointerEvents: 'none' }}
            onClick={(e) => e.stopPropagation()}
            onWheel={(e) => e.stopPropagation()}
          >
            <div style={wrapStyle}>
              <div
                className="proc-ratio-pop"
                onClick={(e) => e.stopPropagation()}
                onMouseDown={(e) => e.stopPropagation()}
                onMouseUp={(e) => e.stopPropagation()}
                onWheel={(e) => e.stopPropagation()}
              >
                <div className="proc-ratio-pop-head">
                  <span>扩图比例</span>
                  <span className="proc-ratio-pop-cur tabular">
                    {resolved.ratioId === 'custom' ? '自定义' : currentPresetLabel}
                  </span>
                </div>
                <div className="proc-ratio-grid">
                  {OUTPAINT_RATIOS.map((r) => {
                    const gw = r.id === 'original' ? resolved.src.w : r.w
                    const gh = r.id === 'original' ? resolved.src.h : r.h
                    const active = resolved.ratioId === r.id
                    return (
                      <button
                        key={r.id}
                        type="button"
                        className={`proc-ratio-card ${active ? 'is-on' : ''}`}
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

/* ==================== 2. 双向同步的辅助素材槽（右栏 ↔ 接入参数栏） ==================== */

/** 紧凑平铺式填充条滑块（参考截图设计：浅灰底槽 + 柔和填充条 + 右端白色竖条 + 左标签右数值） */
function ProcFillSlider({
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
    const next = Math.round(min + ratio * (max - min))
    onChange(next)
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
      className={`proc-fill-slider ${dragging ? 'is-dragging' : ''}`}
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
      <div
        className={`proc-fill-slider-bar ${pct < 6 ? 'is-tiny' : ''}`}
        style={{ width: `${pct}%` }}
        aria-hidden="true"
      >
        <span className="proc-fill-slider-knob" />
      </div>
      <span className="proc-fill-slider-label">{label}</span>
      <span className="proc-fill-slider-val tabular">{displayVal}</span>
    </div>
  )
}

/** 轻量自绘下拉（替代原生 <select>，杜绝系统原生箭头与灰底弹框，风格与模型选择器完全一致） */
function ProcInlineSelect({
  value,
  options,
  onChange,
}: {
  value: string
  options: Array<{ value: string; label: string }>
  onChange: (next: string) => void
}) {
  const wfScale = useWorkflowStore((s) => s.wfCam.scale)
  const btnRef = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [anchor, setAnchor] = useState<{ left: number; top: number; bottom: number; width: number } | null>(null)
  const popIdRef = useRef(`psel_${Math.random().toString(36).slice(2)}`)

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
      const z = getBodyZoom()
      setAnchor({ left: r.left / z, top: r.top / z, bottom: r.bottom / z, width: r.width / z })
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

  const current = options.find((o) => o.value === value) || options[0]
  const scale = Math.max(0.72, Math.min(1.06, Number((0.38 + wfScale * 0.62).toFixed(3))))
  const { width: vw, height: vh } = open ? getFixedViewport() : { width: 0, height: 0 }
  const popW = Math.max(96, Math.round(anchor?.width || 96))
  const popVisW = Math.round(popW * scale)
  const estH = Math.round((options.length * 30 + 12) * scale)
  const left = anchor ? Math.max(8, Math.min(anchor.left, vw - popVisW - 8)) : 20
  const openAbove = Boolean(anchor && anchor.bottom + 6 + estH > vh - 10 && anchor.top > estH + 20)
  const wrapStyle: React.CSSProperties =
    openAbove && anchor
      ? {
          position: 'fixed',
          left,
          bottom: Math.max(10, vh - anchor.top + 6),
          width: popW,
          transform: `scale(${scale})`,
          transformOrigin: 'bottom left',
          pointerEvents: 'auto',
        }
      : {
          position: 'fixed',
          left,
          top: anchor ? Math.max(10, anchor.bottom + 6) : 80,
          width: popW,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
          pointerEvents: 'auto',
        }

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className={`proc-upscale-select-btn ${open ? 'is-open' : ''}`}
        onClick={(e) => {
          e.stopPropagation()
          const r = e.currentTarget.getBoundingClientRect()
          const z = getBodyZoom()
          setAnchor({ left: r.left / z, top: r.top / z, bottom: r.bottom / z, width: r.width / z })
          setOpen((v) => !v)
        }}
      >
        <span>{current?.label || value}</span>
        <ChevronDown size={12} className="proc-upscale-select-caret" aria-hidden="true" />
      </button>

      {open &&
        createPortal(
          <div
            className="ws-v4-root"
            style={{ position: 'fixed', inset: 0, zIndex: 322, pointerEvents: 'none' }}
            onClick={(e) => e.stopPropagation()}
            onWheel={(e) => e.stopPropagation()}
          >
            <div style={wrapStyle}>
              <div
                className="np-dd-pop"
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
                      className={`np-dd-row ${selected ? 'is-selected' : ''}`}
                      onClick={() => {
                        onChange(opt.value)
                        setOpen(false)
                      }}
                    >
                      <span className="np-dd-text">{opt.label}</span>
                      {selected && <Check size={12} className="np-dd-check" />}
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

/** 极简圆角药丸开关行（与 ProcFillSlider 同源暖纸材质，替代系统原生 checkbox） */
function ProcToggleRow({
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
      className={`proc-toggle-row ${checked ? 'is-on' : ''}`}
      onClick={() => onChange(!checked)}
    >
      <span className="proc-toggle-copy">
        <strong>{label}</strong>
        {hint && <span>{hint}</span>}
      </span>
      <span className="proc-toggle-track" aria-hidden="true">
        <span className="proc-toggle-knob" />
      </span>
    </button>
  )
}

function SyncedInputSlot({
  paramKey,
  label,
  modality,
  boundNodes,
  onBind,
  onUnbind,
}: {
  paramKey: string
  label: string
  modality: ModalityKind
  boundNodes: WorkflowNode[]
  onBind: (key: string, material: WorkspaceNode) => void
  onUnbind: (key: string, srcNodeId: string) => void
}) {
  const [picking, setPicking] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const projectNodes = useWorkspaceStore((s) => s.nodes)

  const candidates = useMemo(() => {
    return projectNodes.filter((n) => materialMatchesModalities(n, [modality]))
  }, [projectNodes, modality])

  const bound = boundNodes[0]
  const accept = modality === 'AUDIO' ? 'audio/*' : modality === 'VIDEO' ? 'video/*' : 'image/*'
  const EmptyIcon = modality === 'AUDIO' ? AudioLines : modality === 'VIDEO' ? Video : ImagePlus

  const handleUpload = async (file: File) => {
    const created = await useWorkspaceStore.getState().uploadMediaFiles([file])
    if (created?.[0]) onBind(paramKey, created[0])
  }

  return (
    <div className="proc-ref-slot">
      <div className="proc-ref-head">
        <span>{label}</span>
        {bound && (
          <button
            type="button"
            className="proc-ref-clear"
            onClick={() => onUnbind(paramKey, bound.id)}
          >
            移除
          </button>
        )}
      </div>

      {bound ? (
        <div className="proc-ref-bound">
          {bound.outputUrl && modality === 'IMAGE' ? (
            <img src={bound.outputUrl} alt={bound.title} className="proc-ref-thumb" />
          ) : (
            <span className="proc-ref-ico">
              <EmptyIcon size={14} strokeWidth={1.9} />
            </span>
          )}
          <div className="proc-ref-meta">
            <strong>{bound.title}</strong>
            <span>已接入 · 同步连线</span>
          </div>
        </div>
      ) : (
        <div className="proc-ref-empty-box">
          <EmptyIcon size={17} strokeWidth={1.65} />
          <strong>接入{label}</strong>
          <span>支持画布连线、项目素材或本地上传</span>
          <div className="proc-ref-actions">
            <button
              type="button"
              className="proc-mini-btn"
              onClick={() => setPicking((v) => !v)}
            >
              选项目素材
            </button>
            <button
              type="button"
              className="proc-mini-btn"
              onClick={() => fileRef.current?.click()}
            >
              <Upload size={11} />
              上传
            </button>
          </div>
        </div>
      )}

      {picking && (
        <div className="proc-ref-picker">
          {candidates.length === 0 ? (
            <div className="proc-ref-picker-empty">项目暂无可用{label}，可直接点击上传</div>
          ) : (
            candidates.slice(0, 8).map((mat) => {
              const thumbUrl = getPrimaryTake(mat)?.url
              return (
                <button
                  key={mat.id}
                  type="button"
                  className="proc-ref-pick-item"
                  onClick={() => {
                    onBind(paramKey, mat)
                    setPicking(false)
                  }}
                >
                  {modality === 'IMAGE' && thumbUrl ? (
                    <img src={thumbUrl} alt={mat.title} />
                  ) : (
                    <span className="proc-ref-pick-ph">
                      <EmptyIcon size={11} strokeWidth={1.9} />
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

/* ==================== 3. 左侧竖向工具选择细栏（参考视频左栏） ==================== */

export function ProcessToolRail({
  toolId,
  activeSubId,
  onSelectSubTool,
}: {
  toolId: string
  activeSubId: string
  onSelectSubTool: (sub: ProcessSubToolDef) => void
}) {
  const asideOpen = useWorkflowStore((s) => s.asideOpen)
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
    const z = getBodyZoom()
    const { width: vw, height: vh } = getFixedViewport()
    const btnLeft = r.left / z
    const btnRight = r.right / z
    const btnMidY = (r.top + r.bottom) / (2 * z)
    // 估算悬浮简介卡片宽度（含中文标题与副文案），左侧被边缘或导航抽屉遮挡时自动向右展开
    const estW = Math.min(260, Math.max(150, Math.max(sub.label.length * 13, sub.hint.length * 10.8) + 28))
    const gap = 10
    const leftBound = asideOpen ? 304 : 12
    const leftSpace = btnLeft - leftBound
    const rightSpace = vw - btnRight - 12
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
      className="krea-proc-rail"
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
            className={`krea-proc-rail-btn ${active ? 'is-active' : ''}`}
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
          <div className="ws-v4-root" style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 340 }}>
            <div
              className={`krea-proc-rail-tip is-portal is-${hoveredTip.side}`}
              style={{
                position: 'fixed',
                top: hoveredTip.top,
                ...(hoveredTip.side === 'left'
                  ? { right: hoveredTip.right }
                  : { left: hoveredTip.left }),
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

/* ==================== 3.5 主卡片底部外侧居中浮栏（绘制选项条 / 运行按钮互斥呈现） ==================== */

export function ProcessBottomDock({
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
  node: WorkflowNode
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
      className="krea-proc-bottom-dock"
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      {drawTool ? (
        <div className="krea-draw-bar is-external">
          <span className="krea-draw-mode-tag">{modeLabel}</span>
          {drawTool === 'brush' && (
            <>
              <span className="krea-draw-sep" />
              <div className="krea-draw-sizes" title="笔刷粗细">
                {[
                  { sz: 3, dot: 6, label: '细笔刷' },
                  { sz: 5.5, dot: 9, label: '中笔刷' },
                  { sz: 9, dot: 12, label: '粗笔刷' },
                ].map((opt) => (
                  <button
                    key={opt.sz}
                    type="button"
                    title={opt.label}
                    className={`krea-draw-sz-btn ${Math.abs(brushSize - opt.sz) < 0.6 ? 'is-active' : ''}`}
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
              <span className="krea-draw-sep" />
              <button
                type="button"
                className={`krea-draw-act ${invertActive ? 'is-active' : ''}`}
                disabled={areaAnnotationCount === 0}
                onClick={onToggleInvertMask}
                title={
                  areaAnnotationCount === 0
                    ? '先涂抹或框选区域后即可反选外部区域'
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
          <span className="krea-draw-sep" />
          <button
            type="button"
            className="krea-draw-act"
            disabled={annotationCount === 0}
            onClick={onUndoAnnotation}
            title="撤销上一条标注"
          >
            <Undo2 size={12} />
            <span>撤销</span>
          </button>
          <button
            type="button"
            className="krea-draw-act"
            disabled={annotationCount === 0}
            onClick={onClearAnnotations}
            title="清空全部标注"
          >
            <Trash2 size={12} />
            <span>清空</span>
          </button>
          <span className="krea-draw-sep" />
          <button
            type="button"
            className="krea-draw-done"
            onClick={() => onSetDrawTool(null)}
          >
            <Check size={12} />
            <span>完成</span>
          </button>
        </div>
      ) : (
        <div className="krea-proc-dock-row">
          <button
            type="button"
            className="krea-proc-ext-run"
            title={subTool.actionLabel}
            disabled={node.status === 'running'}
            onClick={onRun}
          >
            <span className="krea-proc-run-tri" aria-hidden="true" />
            <span>{node.status === 'running' ? '处理中…' : subTool.actionLabel}</span>
            <span className="krea-proc-run-cost tabular">
              {subTool.isLocal ? '本地' : `⚡${node.params?.cost ?? subTool.cost}`}
            </span>
          </button>

          {outpaintInfo && onResetOutpaint && (
            <div className="krea-proc-outpaint-bar">
              <span
                className={`krea-proc-outpaint-stat tabular ${outpaintInfo.hasExpansion ? '' : 'is-warn'}`}
                title={outpaintInfo.hasExpansion ? `取景框相对原图倍率 ${outpaintInfo.scaleFactor}×` : '取景框当前未超出原图边缘'}
              >
                {outpaintInfo.hasExpansion ? `扩展 ${outpaintInfo.expandAreaPct}%` : '无扩展'}
              </span>
              <span className="krea-draw-sep" />
              <button
                type="button"
                className="krea-proc-outpaint-reset"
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
            <div className="krea-proc-outpaint-bar">
              <span className="krea-proc-outpaint-stat tabular" title="裁切后输出像素尺寸">
                {cropInfo.outPx.w}×{cropInfo.outPx.h}
              </span>
              <span className="krea-draw-sep" />
              <button
                type="button"
                className="krea-proc-outpaint-reset"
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

/* ==================== 4. 右侧动态属性编辑栏（参考视频右栏） ==================== */

export function ProcessInspectorPanel({
  node,
  upstream,
  subTool,
  backendModelIds,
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
  onPickRefMaterial,
  onBindInput,
  onUnbindInput,
  onOpenSpatialPaint,
  onClose,
}: {
  node: WorkflowNode
  upstream: WorkflowNode[]
  subTool: ProcessSubToolDef
  backendModelIds?: string[]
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
  onPickRefMaterial: (material: WorkspaceNode) => WorkflowPromptRef | null
  onBindInput: (key: string, material: WorkspaceNode) => void
  onUnbindInput: (key: string, srcNodeId: string) => void
  onOpenSpatialPaint: () => void
  onClose: () => void
}) {
  const params: WorkflowNodeParams = node.params || {
    model: subTool.defaultModel,
    ratio: '16:9',
    resolution: node.kind === 'VIDEO' ? '768P' : '2K',
    prompt: '',
    cost: subTool.cost,
  }
  const extra = (params.extra || {}) as Record<string, unknown>

  const bindings = useMemo(() => resolveInputBindings(node, upstream), [node, upstream])
  const boundFor = (key: string) => bindings.find((b) => b.param.key === key)?.nodes || []

  const models: ModelCatalogItem[] = useMemo(() => {
    if (subTool.isLocal) return []
    const merged: ModelCatalogItem[] = []
    const seen = new Set<string>()
    for (const lookupId of subTool.modelToolIds) {
      for (const m of getModelsForTool(lookupId, backendModelIds)) {
        if (!seen.has(m.id)) {
          seen.add(m.id)
          merged.push(m)
        }
      }
    }
    return merged
  }, [subTool, backendModelIds])

  void onOpenSpatialPaint
  void onClose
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
    /* ---------- 图像：6 个二级工具 ---------- */
    if (!isVideo) {
      switch (subTool.id) {
        case 'edit':
          return (
            <div className="krea-prompt-box proc-edit-composer">
              <ToolNodeComposer
                key="edit"
                value={params.prompt || ''}
                placeholder="输入修改指令，可用上方工具在画面涂抹/框选/标点，或输入 @ 引用参考图…"
                refs={params.refs || []}
                skills={params.skills || []}
                upstreams={upstream}
                allowedModalities={getAllowedRefModalities(node)}
                annotationColors={annotationColors}
                onHoverAnnotation={onHoverAnnotation}
                onChange={onPromptChange}
                onSkillsChange={(next) => onUpdateParams({ skills: next })}
                onPickMaterial={onPickRefMaterial}
              />
              {models.length > 0 && (
                <div className="krea-prompt-foot proc-edit-foot">
                  <ModelPickerPopover
                    value={params.model || subTool.defaultModel}
                    models={models}
                    onSelect={(m) => onUpdateParams({ model: m.id, cost: m.cost })}
                  />
                </div>
              )}
            </div>
          )

        case 'outpaint':
          return (
            <div className="krea-prompt-box proc-edit-composer">
              <ToolNodeComposer
                key="outpaint"
                value={params.prompt || ''}
                placeholder="可选：描述扩展区域希望延续的环境细节，留空则自动延展，也可输入 @ 引用参考图…"
                refs={params.refs || []}
                skills={params.skills || []}
                upstreams={upstream}
                allowedModalities={getAllowedRefModalities(node)}
                onChange={(next) => onUpdateParams({ prompt: next })}
                onSkillsChange={(next) => onUpdateParams({ skills: next })}
                onPickMaterial={onPickRefMaterial}
              />
              {models.length > 0 && (
                <div className="krea-prompt-foot proc-edit-foot">
                  <ModelPickerPopover
                    value={params.model || subTool.defaultModel}
                    models={models}
                    onSelect={(m) => onUpdateParams({ model: m.id, cost: m.cost })}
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
            <div className="proc-upscale-stack">
              <div className="proc-row-between">
                <div className="proc-kv">
                  <strong>放大倍率</strong>
                  <span className="tabular">输出约 {basePx}</span>
                </div>
                <div className="proc-seg is-compact">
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

              <div className="proc-upscale-row">
                <div className="proc-upscale-field">
                  <span className="proc-upscale-field-lbl">模型选择</span>
                  <div className="proc-upscale-model">
                    <ModelPickerPopover
                      value={params.model || subTool.defaultModel}
                      models={models}
                      onSelect={(m) => onUpdateParams({ model: m.id, cost: m.cost })}
                    />
                  </div>
                </div>
                <div className="proc-upscale-field">
                  <span className="proc-upscale-field-lbl">输出格式</span>
                  <ProcInlineSelect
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

              <div className="proc-fill-slider-group">
                <ProcFillSlider
                  label="锐化"
                  value={sharpenVal}
                  onChange={(v) => onUpdateExtra({ upscaleSharpen: v, sharpness: v })}
                />
                <ProcFillSlider
                  label="平滑"
                  value={smoothVal}
                  onChange={(v) => onUpdateExtra({ upscaleSmooth: v })}
                />
                <ProcFillSlider
                  label="压缩修复"
                  value={fixCompVal}
                  onChange={(v) => onUpdateExtra({ upscaleFixCompression: v })}
                />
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
            onUpdateExtra({
              cropRotate: nextRot,
              cropRect: nextRect,
            })
          }
          return (
            <div className="proc-upscale-stack">
              <div className="proc-crop-section">
                <div className="proc-crop-sec-head">
                  <span>裁切比例</span>
                  <span className="proc-crop-sec-val tabular">
                    {cropState.outPx.w}×{cropState.outPx.h}
                  </span>
                </div>
                <div className="proc-crop-ratio-grid">
                  {CROP_RATIOS.map((r) => {
                    const active = cropState.ratioId === r.id
                    return (
                      <button
                        key={r.id}
                        type="button"
                        className={`proc-ratio-card proc-crop-ratio-card ${active ? 'is-on' : ''}`}
                        onClick={() => {
                          const nextRect = computeDefaultCropRect(cropState.effAspect, r.id)
                          onUpdateExtra({ cropRatio: r.id, cropRect: nextRect })
                        }}
                      >
                        {r.id === 'free' ? (
                          <span className="crop-free-glyph" aria-hidden="true" />
                        ) : (
                          <OutpaintRatioGlyph w={r.w} h={r.h} maxW={22} maxH={16} />
                        )}
                        <span className="tabular">{r.label}</span>
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="proc-crop-section">
                <div className="proc-crop-sec-head">
                  <span>旋转与翻转</span>
                  {cropState.rotate !== 0 && (
                    <span className="proc-crop-sec-val tabular">{cropState.rotate}°</span>
                  )}
                </div>
                <div className="proc-crop-actions-grid">
                  <button
                    type="button"
                    className="proc-crop-act-btn"
                    title="逆时针旋转 90°"
                    onClick={() => applyRotate(-90)}
                  >
                    <RotateCcw size={13} strokeWidth={2} />
                    <span>左旋 90°</span>
                  </button>
                  <button
                    type="button"
                    className="proc-crop-act-btn"
                    title="顺时针旋转 90°"
                    onClick={() => applyRotate(90)}
                  >
                    <RotateCw size={13} strokeWidth={2} />
                    <span>右旋 90°</span>
                  </button>
                  <button
                    type="button"
                    className={`proc-crop-act-btn ${cropState.flipH ? 'is-active' : ''}`}
                    title="水平翻转"
                    onClick={() => onUpdateExtra({ cropFlipH: !cropState.flipH })}
                  >
                    <FlipHorizontal2 size={13} strokeWidth={2} />
                    <span>水平翻转</span>
                  </button>
                  <button
                    type="button"
                    className={`proc-crop-act-btn ${cropState.flipV ? 'is-active' : ''}`}
                    title="垂直翻转"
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
            <div className="proc-upscale-stack">
              {tab === 'reference' ? (
                <>
                  <SyncedInputSlot
                    paramKey="refStyle"
                    label="调色参考图"
                    modality="IMAGE"
                    boundNodes={boundFor('refStyle')}
                    onBind={onBindInput}
                    onUnbind={onUnbindInput}
                  />
                  <ProcFillSlider
                    label="色彩迁移强度"
                    min={10}
                    max={100}
                    value={Number(extra.cgRefStrength ?? 75)}
                    onChange={(v) => onUpdateExtra({ cgRefStrength: v })}
                  />
                  {models.length > 0 && (
                    <div className="krea-prompt-foot proc-edit-foot">
                      <ModelPickerPopover
                        value={params.model || subTool.defaultModel}
                        models={models}
                        onSelect={(m) => onUpdateParams({ model: m.id, cost: m.cost })}
                      />
                    </div>
                  )}
                </>
              ) : (
                <div className="proc-fill-slider-group">
                  {manualSliders.map((sl) => (
                    <ProcFillSlider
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
            <RelightInspectorControls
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

    /* ---------- 视频：5 个二级工具（统一 260px 无顶栏规范） ---------- */
    switch (subTool.id) {
      case 'edit':
        return (
          <div className="krea-prompt-box proc-edit-composer">
            <ToolNodeComposer
              key="video-edit"
              value={params.prompt || ''}
              placeholder="输入视频编辑指令，可用上方工具在画面涂抹/框选/标点，或输入 @ 引用参考图…"
              refs={params.refs || []}
              skills={params.skills || []}
              upstreams={upstream}
              allowedModalities={getAllowedRefModalities(node)}
              annotationColors={annotationColors}
              onHoverAnnotation={onHoverAnnotation}
              onChange={onPromptChange}
              onSkillsChange={(next) => onUpdateParams({ skills: next })}
              onPickMaterial={onPickRefMaterial}
            />
            {models.length > 0 && (
              <div className="krea-prompt-foot proc-edit-foot">
                <ModelPickerPopover
                  value={params.model || subTool.defaultModel}
                  models={models}
                  onSelect={(m) => onUpdateParams({ model: m.id, cost: m.cost })}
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
          <div className="proc-upscale-stack">
            <div className="proc-row-between">
              <div className="proc-kv">
                <strong>超分倍率</strong>
                <span className="tabular">输出约 {basePx}</span>
              </div>
              <div className="proc-seg is-compact">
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

            <div className="proc-upscale-row">
              <div className="proc-upscale-field">
                <span className="proc-upscale-field-lbl">模型选择</span>
                <div className="proc-upscale-model">
                  <ModelPickerPopover
                    value={params.model || subTool.defaultModel}
                    models={models}
                    onSelect={(m) => onUpdateParams({ model: m.id, cost: m.cost })}
                  />
                </div>
              </div>
              <div className="proc-upscale-field">
                <span className="proc-upscale-field-lbl">目标帧率</span>
                <ProcInlineSelect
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

            <div className="proc-fill-slider-group">
              <ProcFillSlider
                label="锐化"
                value={sharpenVal}
                onChange={(v) => onUpdateExtra({ vSharpen: v })}
              />
              <ProcFillSlider
                label="降噪修复"
                value={denoiseVal}
                onChange={(v) => onUpdateExtra({ vDenoise: v })}
              />
            </div>

            <ProcToggleRow
              label="去闪烁防抖"
              checked={Boolean(extra.deflicker ?? true)}
              onChange={(v) => onUpdateExtra({ deflicker: v })}
            />
          </div>
        )
      }

      case 'lipsync':
        return (
          <div className="proc-upscale-stack">
            <SyncedInputSlot
              paramKey="driveAudio"
              label="驱动音轨"
              modality="AUDIO"
              boundNodes={boundFor('driveAudio')}
              onBind={onBindInput}
              onUnbind={onUnbindInput}
            />
            <div className="proc-fill-slider-group">
              <ProcFillSlider
                label="口型自然度"
                min={0}
                max={100}
                value={Number(extra.lipNatural ?? 80)}
                onChange={(v) => onUpdateExtra({ lipNatural: v })}
              />
              <ProcFillSlider
                label="表情联动"
                min={0}
                max={100}
                value={Number(extra.lipExpr ?? 60)}
                onChange={(v) => onUpdateExtra({ lipExpr: v })}
              />
            </div>
            {models.length > 0 && (
              <div className="krea-prompt-foot proc-edit-foot">
                <ModelPickerPopover
                  value={params.model || subTool.defaultModel}
                  models={models}
                  onSelect={(m) => onUpdateParams({ model: m.id, cost: m.cost })}
                />
              </div>
            )}
          </div>
        )

      case 'character_drive':
        return (
          <div className="proc-upscale-stack">
            <SyncedInputSlot
              paramKey="refChar"
              label={activeCharMode === '视频换脸' ? '人脸参考图' : '角色参考图'}
              modality="IMAGE"
              boundNodes={boundFor('refChar')}
              onBind={onBindInput}
              onUnbind={onUnbindInput}
            />
            {activeCharMode === '视频换脸' ? (
              <>
                <ProcFillSlider
                  label="身份相似度"
                  min={0}
                  max={100}
                  value={Number(extra.faceWeight ?? 90)}
                  onChange={(v) => onUpdateExtra({ faceWeight: v })}
                />
                <ProcToggleRow
                  label="保留原微表情"
                  checked={Boolean(extra.keepExpr ?? true)}
                  onChange={(v) => onUpdateExtra({ keepExpr: v })}
                />
              </>
            ) : activeCharMode === '动作迁移' ? (
              <div className="proc-fill-slider-group">
                <ProcFillSlider
                  label="动作跟随度"
                  min={0}
                  max={100}
                  value={Number(extra.poseWeight ?? 85)}
                  onChange={(v) => onUpdateExtra({ poseWeight: v })}
                />
                <ProcFillSlider
                  label="表情同步"
                  min={0}
                  max={100}
                  value={Number(extra.exprWeight ?? 75)}
                  onChange={(v) => onUpdateExtra({ exprWeight: v })}
                />
              </div>
            ) : (
              <>
                <ProcFillSlider
                  label="动作跟随度"
                  min={0}
                  max={100}
                  value={Number(extra.poseWeight ?? 85)}
                  onChange={(v) => onUpdateExtra({ poseWeight: v })}
                />
                <ProcToggleRow
                  label="保留原画面光影"
                  checked={Boolean(extra.preserveLight ?? true)}
                  onChange={(v) => onUpdateExtra({ preserveLight: v })}
                />
              </>
            )}
            {models.length > 0 && (
              <div className="krea-prompt-foot proc-edit-foot">
                <ModelPickerPopover
                  value={params.model || subTool.defaultModel}
                  models={models}
                  onSelect={(m) => onUpdateParams({ model: m.id, cost: m.cost })}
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
          onUpdateExtra({
            cropRotate: nextRot,
            cropRect: nextRect,
          })
        }
        return (
          <div className="proc-upscale-stack">
            <div className="proc-crop-section">
              <div className="proc-crop-sec-head">
                <span>目标画幅</span>
                <span className="proc-crop-sec-val tabular">
                  {cropState.outPx.w}×{cropState.outPx.h}
                </span>
              </div>
              <div className="proc-crop-ratio-grid">
                {CROP_RATIOS.map((r) => {
                  const active = cropState.ratioId === r.id
                  return (
                    <button
                      key={r.id}
                      type="button"
                      className={`proc-ratio-card proc-crop-ratio-card ${active ? 'is-on' : ''}`}
                      onClick={() => {
                        const nextRect = computeDefaultCropRect(cropState.effAspect, r.id)
                        onUpdateExtra({ cropRatio: r.id, cropRect: nextRect })
                      }}
                    >
                      {r.id === 'free' ? (
                        <span className="crop-free-glyph" aria-hidden="true" />
                      ) : (
                        <OutpaintRatioGlyph w={r.w} h={r.h} maxW={22} maxH={16} />
                      )}
                      <span className="tabular">{r.label}</span>
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="proc-crop-section">
              <div className="proc-crop-sec-head">
                <span>旋转与翻转</span>
                {cropState.rotate !== 0 && (
                  <span className="proc-crop-sec-val tabular">{cropState.rotate}°</span>
                )}
              </div>
              <div className="proc-crop-actions-grid">
                <button
                  type="button"
                  className="proc-crop-act-btn"
                  title="逆时针旋转 90°"
                  onClick={() => applyRotate(-90)}
                >
                  <RotateCcw size={13} strokeWidth={2} />
                  <span>左旋 90°</span>
                </button>
                <button
                  type="button"
                  className="proc-crop-act-btn"
                  title="顺时针旋转 90°"
                  onClick={() => applyRotate(90)}
                >
                  <RotateCw size={13} strokeWidth={2} />
                  <span>右旋 90°</span>
                </button>
                <button
                  type="button"
                  className={`proc-crop-act-btn ${cropState.flipH ? 'is-active' : ''}`}
                  title="水平翻转"
                  onClick={() => onUpdateExtra({ cropFlipH: !cropState.flipH })}
                >
                  <FlipHorizontal2 size={13} strokeWidth={2} />
                  <span>水平翻转</span>
                </button>
                <button
                  type="button"
                  className={`proc-crop-act-btn ${cropState.flipV ? 'is-active' : ''}`}
                  title="垂直翻转"
                  onClick={() => onUpdateExtra({ cropFlipV: !cropState.flipV })}
                >
                  <FlipVertical2 size={13} strokeWidth={2} />
                  <span>垂直翻转</span>
                </button>
              </div>
            </div>

            <ProcToggleRow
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
      className="krea-proc-panel is-prompt-only"
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      {isEditWithDrawBar ? (
        <div className="proc-draw-switcher-head">
          <div
            className={`proc-draw-switcher ${drawTool ? 'has-active' : ''}`}
            data-active={drawTool || ''}
            role="tablist"
            aria-label="画面标注工具"
          >
            <div
              className="proc-draw-thumb"
              style={drawTabIdx >= 0 ? { transform: `translateX(${drawTabIdx * 100}%)` } : undefined}
            />
            <button
              type="button"
              role="tab"
              aria-selected={drawTool === 'brush'}
              className={`proc-draw-tab ${drawTool === 'brush' ? 'is-active' : ''}`}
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
              className={`proc-draw-tab ${drawTool === 'box' ? 'is-active' : ''}`}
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
              className={`proc-draw-tab ${drawTool === 'point' ? 'is-active' : ''}`}
              title="标点定位目标（再点退出绘制）"
              onClick={() => onToggleDrawTool('point')}
            >
              <Crosshair size={13} strokeWidth={2} />
              <span>标点</span>
            </button>
          </div>
        </div>
      ) : isImageOutpaint ? (
        <OutpaintTopBar
          extra={extra}
          srcNaturalSize={srcNaturalSize}
          onUpdateExtra={onUpdateExtra}
        />
      ) : isImageColor ? (
        <div className="proc-draw-switcher-head">
          <div className="proc-draw-switcher is-2col has-active" role="tablist" aria-label="调色模式">
            <div
              className="proc-draw-thumb"
              style={{
                transform: `translateX(${String(extra.cgTab || 'reference') === 'custom' ? '100%' : '0%'})`,
              }}
            />
            <button
              type="button"
              role="tab"
              aria-selected={String(extra.cgTab || 'reference') === 'reference'}
              className={`proc-draw-tab ${String(extra.cgTab || 'reference') === 'reference' ? 'is-active' : ''}`}
              onClick={() => onUpdateExtra({ cgTab: 'reference' })}
            >
              参考调色
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={String(extra.cgTab || 'reference') === 'custom'}
              className={`proc-draw-tab ${String(extra.cgTab || 'reference') === 'custom' ? 'is-active' : ''}`}
              onClick={() => onUpdateExtra({ cgTab: 'custom' })}
            >
              手动精调
            </button>
          </div>
        </div>
      ) : isVideoCharDrive ? (
        <div className="proc-draw-switcher-head">
          <div className="proc-draw-switcher has-active" role="tablist" aria-label="角色驱动模式">
            <div
              className="proc-draw-thumb"
              style={{ transform: `translateX(${charModeIdx * 100}%)` }}
            />
            {CHAR_DRIVE_MODES.map((m) => (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={activeCharMode === m}
                className={`proc-draw-tab ${activeCharMode === m ? 'is-active' : ''}`}
                onClick={() => selectCharMode(m)}
              >
                {m}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <div className="krea-proc-panel-body">{renderControls()}</div>
    </div>
  )
}
