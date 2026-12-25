import { useEffect, useRef, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import {
  Check,
  Crop,
  Eraser,
  Paintbrush,
  SlidersHorizontal,
  Square,
  Target,
  Undo2,
  X,
} from 'lucide-react'
import { resolveMediaUrl } from '../../../lib/mediaUrl'
import {
  appendAnnotationToken,
  annotationTokenOf,
  type DrawToolKind,
  type EditAnnotation,
} from '../../workspace/ProcessNodeStudio'
import { useCanvasGraphStore } from '../stores/canvasGraphStore'
import { useCanvasUiStore } from '../stores/canvasUiStore'
import { useCanvasVaultStore } from '../stores/canvasVaultStore'

type SpatialTab = 'annotate' | 'crop' | 'color'

/**
 * 无框沉浸式空间精修画板（浅色纯黑白圆润骨架，零后台弹窗框、零廉价矢量与指标文案）：
 * - 画幅居中无框悬浮，顶底只留圆润纯白浮岛胶囊；
 * - 标注笔触采用柔亮半透明光笔 + 极简圆形数字标钉（导出至后端时自动叠清晰轮廓保证模型识别）。
 */
export default function DarkroomSpatialOverlay() {
  const { spatialEditorNodeId, openSpatialEditor, showToast } = useCanvasUiStore(
    useShallow((s) => ({
      spatialEditorNodeId: s.spatialEditorNodeId,
      openSpatialEditor: s.openSpatialEditor,
      showToast: s.showToast,
    })),
  )
  const { node, sourceImageUrl, updateNode, updateNodeParams, runNode } = useCanvasGraphStore(
    useShallow((s) => {
      if (!spatialEditorNodeId) {
        return {
          node: null,
          sourceImageUrl: '',
          updateNode: s.updateNode,
          updateNodeParams: s.updateNodeParams,
          runNode: s.runNode,
        }
      }
      const found = s.nodes.find((n) => n.id === spatialEditorNodeId) ?? null
      let url = ''
      if (found) {
        if (found.outputUrl && found.kind === 'IMAGE') {
          url = resolveMediaUrl(found.outputUrl)
        } else {
          const up = s.edges
            .filter((e) => e.to === found.id)
            .map((e) => s.nodes.find((n) => n.id === e.from))
            .find((u) => u && u.kind === 'IMAGE' && u.outputUrl)
          if (up?.outputUrl) url = resolveMediaUrl(up.outputUrl)
        }
      }
      return {
        node: found,
        sourceImageUrl: url,
        updateNode: s.updateNode,
        updateNodeParams: s.updateNodeParams,
        runNode: s.runNode,
      }
    }),
  )
  const uploadEphemeralBlob = useCanvasVaultStore((s) => s.uploadEphemeralBlob)

  const [tab, setTab] = useState<SpatialTab>('annotate')
  const [drawTool, setDrawTool] = useState<DrawToolKind>('brush')
  const [brushSize, setBrushSize] = useState(28)
  const [annotations, setAnnotations] = useState<EditAnnotation[]>([])
  const [promptDraft, setPromptDraft] = useState('')
  const [saving, setSaving] = useState(false)

  const [cropPreset, setCropPreset] = useState<'free' | '16:9' | '9:16' | '1:1' | '4:3'>('16:9')
  const [brightness, setBrightness] = useState(100)
  const [contrast, setContrast] = useState(100)
  const [saturate, setSaturate] = useState(100)

  const imgRef = useRef<HTMLImageElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const drawingRef = useRef<{
    active: boolean
    points: Array<{ x: number; y: number }>
    startX: number
    startY: number
  }>({ active: false, points: [], startX: 0, startY: 0 })

  useEffect(() => {
    if (!node) return
    setAnnotations([])
    setPromptDraft(node.params?.prompt || '')
    setBrightness(100)
    setContrast(100)
    setSaturate(100)
    const sub = String(node.params?.extra?.subTool || '')
    if (sub === 'crop') setTab('crop')
    else if (sub === 'color_grade') setTab('color')
    else setTab('annotate')
  }, [node?.id])

  useEffect(() => {
    if (!node) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') openSpatialEditor(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [node, openSpatialEditor])

  const redrawOverlay = (
    list: EditAnnotation[],
    liveDraft?: { x1: number; y1: number; x2: number; y2: number; pts?: Array<{ x: number; y: number }> },
  ) => {
    const cvs = canvasRef.current
    if (!cvs) return
    const ctx = cvs.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, cvs.width, cvs.height)

    const drawPin = (x: number, y: number, num: number) => {
      ctx.save()
      ctx.shadowColor = 'rgba(0,0,0,0.35)'
      ctx.shadowBlur = 10
      ctx.fillStyle = '#ffffff'
      ctx.beginPath()
      ctx.arc(x, y, 12, 0, Math.PI * 2)
      ctx.fill()
      ctx.shadowBlur = 0
      ctx.fillStyle = '#0a0a0a'
      ctx.font = '700 11px "JetBrains Mono", monospace'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(String(num), x, y + 0.5)
      ctx.restore()
    }

    for (const a of list) {
      ctx.save()
      if (a.kind === 'brush' && a.points && a.points.length > 1) {
        ctx.lineCap = 'round'
        ctx.lineJoin = 'round'
        ctx.lineWidth = Math.max(10, ((a.stroke || 4) / 100) * cvs.width)
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.44)'
        ctx.beginPath()
        ctx.moveTo((a.points[0].x / 100) * cvs.width, (a.points[0].y / 100) * cvs.height)
        for (let i = 1; i < a.points.length; i++) {
          ctx.lineTo((a.points[i].x / 100) * cvs.width, (a.points[i].y / 100) * cvs.height)
        }
        ctx.stroke()
        drawPin((a.points[0].x / 100) * cvs.width, (a.points[0].y / 100) * cvs.height, a.n)
      } else if (a.kind === 'box' && a.x != null && a.y != null && a.w != null && a.h != null) {
        const bx = (a.x / 100) * cvs.width
        const by = (a.y / 100) * cvs.height
        const bw = (a.w / 100) * cvs.width
        const bh = (a.h / 100) * cvs.height
        ctx.fillStyle = 'rgba(255, 255, 255, 0.16)'
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)'
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.roundRect(bx, by, bw, bh, 10)
        ctx.fill()
        ctx.stroke()
        drawPin(bx + 14, by + 14, a.n)
      } else if (a.kind === 'point' && a.x != null && a.y != null) {
        const px = (a.x / 100) * cvs.width
        const py = (a.y / 100) * cvs.height
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)'
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.arc(px, py, 19, 0, Math.PI * 2)
        ctx.stroke()
        drawPin(px, py, a.n)
      }
      ctx.restore()
    }

    if (liveDraft) {
      ctx.save()
      if (liveDraft.pts && liveDraft.pts.length > 1) {
        ctx.lineCap = 'round'
        ctx.lineJoin = 'round'
        ctx.lineWidth = brushSize
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.38)'
        ctx.beginPath()
        ctx.moveTo((liveDraft.pts[0].x / 100) * cvs.width, (liveDraft.pts[0].y / 100) * cvs.height)
        for (let i = 1; i < liveDraft.pts.length; i++) {
          ctx.lineTo((liveDraft.pts[i].x / 100) * cvs.width, (liveDraft.pts[i].y / 100) * cvs.height)
        }
        ctx.stroke()
      } else {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)'
        ctx.fillStyle = 'rgba(255, 255, 255, 0.12)'
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.roundRect(
          (Math.min(liveDraft.x1, liveDraft.x2) / 100) * cvs.width,
          (Math.min(liveDraft.y1, liveDraft.y2) / 100) * cvs.height,
          (Math.abs(liveDraft.x2 - liveDraft.x1) / 100) * cvs.width,
          (Math.abs(liveDraft.y2 - liveDraft.y1) / 100) * cvs.height,
          10,
        )
        ctx.fill()
        ctx.stroke()
      }
      ctx.restore()
    }
  }

  useEffect(() => {
    redrawOverlay(annotations)
  }, [annotations, tab])

  if (!node) return null

  const getNormPos = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    return {
      x: Math.max(0, Math.min(100, ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100)),
      y: Math.max(0, Math.min(100, ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100)),
    }
  }

  const handlePointerDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (tab !== 'annotate' || !drawTool) return
    const pt = getNormPos(e)
    if (drawTool === 'point') {
      const item: EditAnnotation = {
        id: `an_${Date.now()}`,
        n: annotations.length + 1,
        kind: 'point',
        color: '#ffffff',
        x: pt.x,
        y: pt.y,
      }
      setAnnotations((cur) => [...cur, item])
      setPromptDraft((p) => appendAnnotationToken(p, annotationTokenOf(item)))
      return
    }
    drawingRef.current = { active: true, points: [pt], startX: pt.x, startY: pt.y }
  }

  const handlePointerMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current.active) return
    const pt = getNormPos(e)
    if (drawTool === 'brush') {
      drawingRef.current.points.push(pt)
      redrawOverlay(annotations, { x1: 0, y1: 0, x2: 0, y2: 0, pts: drawingRef.current.points })
    } else if (drawTool === 'box') {
      redrawOverlay(annotations, {
        x1: drawingRef.current.startX,
        y1: drawingRef.current.startY,
        x2: pt.x,
        y2: pt.y,
      })
    }
  }

  const handlePointerUp = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current.active) return
    drawingRef.current.active = false
    const pt = getNormPos(e)
    const nextN = annotations.length + 1
    let created: EditAnnotation | null = null
    if (drawTool === 'brush' && drawingRef.current.points.length >= 2) {
      created = {
        id: `an_${Date.now()}`,
        n: nextN,
        kind: 'brush',
        color: '#ffffff',
        points: [...drawingRef.current.points],
        stroke: (brushSize / Math.max(200, canvasRef.current?.width || 640)) * 100,
      }
    } else if (drawTool === 'box') {
      const x = Math.min(drawingRef.current.startX, pt.x)
      const y = Math.min(drawingRef.current.startY, pt.y)
      const w = Math.abs(pt.x - drawingRef.current.startX)
      const h = Math.abs(pt.y - drawingRef.current.startY)
      if (w > 2 && h > 2) {
        created = { id: `an_${Date.now()}`, n: nextN, kind: 'box', color: '#ffffff', x, y, w, h }
      }
    }
    if (created) {
      setAnnotations((cur) => [...cur, created!])
      setPromptDraft((p) => appendAnnotationToken(p, annotationTokenOf(created!)))
    } else {
      redrawOverlay(annotations)
    }
  }

  const handleApplySpatialEdit = async (runNow: boolean) => {
    const img = imgRef.current
    const overlay = canvasRef.current
    if (!img || !sourceImageUrl) return
    setSaving(true)
    try {
      const out = document.createElement('canvas')
      out.width = img.naturalWidth || 1024
      out.height = img.naturalHeight || 576
      const ctx = out.getContext('2d')!
      ctx.drawImage(img, 0, 0, out.width, out.height)
      if (overlay && annotations.length > 0) {
        ctx.drawImage(overlay, 0, 0, out.width, out.height)
      }
      const blob = await new Promise<Blob | null>((res) => out.toBlob(res, 'image/png'))
      let annotatedFileRef = ''
      if (blob && annotations.length > 0) {
        const up = await uploadEphemeralBlob(blob, `spatial-${Date.now()}.png`)
        if (up?.fileRef) annotatedFileRef = up.fileRef
      }
      if (node.type === 'tool' && node.params) {
        updateNodeParams(node.id, {
          prompt: promptDraft,
          extra: {
            ...(node.params.extra || {}),
            subTool: 'edit',
            annotatedFileRef: annotatedFileRef || undefined,
          },
        })
      }
      openSpatialEditor(null)
      if (runNow && node.type === 'tool') void runNode(node.id)
    } finally {
      setSaving(false)
    }
  }

  const handleApplyLocalProcess = async () => {
    const img = imgRef.current
    if (!img || !sourceImageUrl) return
    setSaving(true)
    try {
      const nw = img.naturalWidth || 1024
      const nh = img.naturalHeight || 576
      let sx = 0
      let sy = 0
      let sw = nw
      let sh = nh
      if (tab === 'crop' && cropPreset !== 'free') {
        const [rw, rh] = cropPreset.split(':').map(Number)
        const targetAspect = rw / rh
        const curAspect = nw / nh
        if (curAspect > targetAspect) {
          sw = Math.round(nh * targetAspect)
          sx = Math.round((nw - sw) / 2)
        } else {
          sh = Math.round(nw / targetAspect)
          sy = Math.round((nh - sh) / 2)
        }
      }
      const out = document.createElement('canvas')
      out.width = sw
      out.height = sh
      const ctx = out.getContext('2d')!
      if (tab === 'color') {
        ctx.filter = `brightness(${brightness}%) contrast(${contrast}%) saturate(${saturate}%)`
      }
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh)
      const blob = await new Promise<Blob | null>((res) => out.toBlob(res, 'image/png'))
      if (!blob) throw new Error('导出失败')
      const up = await uploadEphemeralBlob(blob, `${tab}-${Date.now()}.png`)
      if (up) {
        updateNode(node.id, { outputFileRef: up.fileRef, outputUrl: up.url, status: 'done' })
        openSpatialEditor(null)
      }
    } catch (e: any) {
      showToast(e?.message || '处理失败')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fc-spatial-veil" onMouseDown={() => openSpatialEditor(null)}>
      {/* 顶部浅色圆润切换岛 */}
      <div className="fc-veil-bar" onMouseDown={(e) => e.stopPropagation()}>
        <div className="fc-light-seg">
          <button
            type="button"
            className={tab === 'annotate' ? 'is-on' : ''}
            onClick={() => setTab('annotate')}
          >
            <Paintbrush size={13} strokeWidth={1.8} />
            <span>标注</span>
          </button>
          <button
            type="button"
            className={tab === 'crop' ? 'is-on' : ''}
            onClick={() => setTab('crop')}
          >
            <Crop size={13} strokeWidth={1.8} />
            <span>裁切</span>
          </button>
          <button
            type="button"
            className={tab === 'color' ? 'is-on' : ''}
            onClick={() => setTab('color')}
          >
            <SlidersHorizontal size={13} strokeWidth={1.8} />
            <span>调色</span>
          </button>
        </div>

        <button
          type="button"
          className="fc-veil-icon"
          aria-label="关闭"
          onClick={() => openSpatialEditor(null)}
        >
          <X size={14} strokeWidth={2} />
        </button>
      </div>

      {/* 居中无框画幅 */}
      <div className="fc-spatial-center" onMouseDown={(e) => e.stopPropagation()}>
        {sourceImageUrl ? (
          <div className="fc-spatial-frame">
            <img
              ref={imgRef}
              src={sourceImageUrl}
              alt={node.title}
              crossOrigin="anonymous"
              style={{
                filter:
                  tab === 'color'
                    ? `brightness(${brightness}%) contrast(${contrast}%) saturate(${saturate}%)`
                    : undefined,
              }}
              onLoad={(e) => {
                const cvs = canvasRef.current
                if (cvs) {
                  cvs.width = e.currentTarget.clientWidth || 720
                  cvs.height = e.currentTarget.clientHeight || 405
                  redrawOverlay(annotations)
                }
              }}
            />
            {tab === 'annotate' && (
              <canvas
                ref={canvasRef}
                className="fc-spatial-overlay-canvas"
                onMouseDown={handlePointerDown}
                onMouseMove={handlePointerMove}
                onMouseUp={handlePointerUp}
              />
            )}
          </div>
        ) : (
          <div className="fc-veil-empty" style={{ width: 520, height: 292 }} />
        )}
      </div>

      {/* 底部极简纯白雕塑操控岛 */}
      <div className="fc-spatial-dock" onMouseDown={(e) => e.stopPropagation()}>
        {tab === 'annotate' ? (
          <>
            <div className="fc-spatial-dock-row">
              <div className="fc-light-seg is-compact">
                <button
                  type="button"
                  className={drawTool === 'brush' ? 'is-on' : ''}
                  title="涂抹"
                  onClick={() => setDrawTool('brush')}
                >
                  <Paintbrush size={13} />
                </button>
                <button
                  type="button"
                  className={drawTool === 'box' ? 'is-on' : ''}
                  title="框选"
                  onClick={() => setDrawTool('box')}
                >
                  <Square size={13} />
                </button>
                <button
                  type="button"
                  className={drawTool === 'point' ? 'is-on' : ''}
                  title="点选"
                  onClick={() => setDrawTool('point')}
                >
                  <Target size={13} />
                </button>
              </div>

              {drawTool === 'brush' && (
                <input
                  type="range"
                  className="fc-light-slider"
                  aria-label="笔刷粗细"
                  min={12}
                  max={64}
                  value={brushSize}
                  onChange={(e) => setBrushSize(Number(e.target.value))}
                />
              )}

              <button
                type="button"
                className="fc-dock-icon"
                title="撤销"
                disabled={!annotations.length}
                onClick={() => setAnnotations((cur) => cur.slice(0, -1))}
              >
                <Undo2 size={13} />
              </button>
              <button
                type="button"
                className="fc-dock-icon"
                title="清空"
                disabled={!annotations.length}
                onClick={() => setAnnotations([])}
              >
                <Eraser size={13} />
              </button>

              <input
                className="fc-dock-input"
                value={promptDraft}
                onChange={(e) => setPromptDraft(e.target.value)}
                placeholder="描述局部修改…"
              />

              <button
                type="button"
                className="fc-dock-cta"
                disabled={saving || !sourceImageUrl}
                onClick={() => void handleApplySpatialEdit(node.type === 'tool')}
              >
                <Check size={14} strokeWidth={2.3} />
              </button>
            </div>
          </>
        ) : tab === 'crop' ? (
          <div className="fc-spatial-dock-row">
            <div className="fc-light-seg is-compact">
              {(['16:9', '9:16', '1:1', '4:3', 'free'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  className={`tabular ${cropPreset === r ? 'is-on' : ''}`}
                  onClick={() => setCropPreset(r)}
                >
                  {r === 'free' ? '原比例' : r}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="fc-dock-cta"
              disabled={saving || !sourceImageUrl}
              onClick={() => void handleApplyLocalProcess()}
            >
              <Check size={14} strokeWidth={2.3} />
            </button>
          </div>
        ) : (
          <div className="fc-spatial-dock-row">
            <label className="fc-dock-metric">
              <span>亮</span>
              <input
                type="range"
                className="fc-light-slider"
                min={40}
                max={160}
                value={brightness}
                onChange={(e) => setBrightness(Number(e.target.value))}
              />
            </label>
            <label className="fc-dock-metric">
              <span>对</span>
              <input
                type="range"
                className="fc-light-slider"
                min={50}
                max={180}
                value={contrast}
                onChange={(e) => setContrast(Number(e.target.value))}
              />
            </label>
            <label className="fc-dock-metric">
              <span>饱</span>
              <input
                type="range"
                className="fc-light-slider"
                min={0}
                max={200}
                value={saturate}
                onChange={(e) => setSaturate(Number(e.target.value))}
              />
            </label>
            <button
              type="button"
              className="fc-dock-cta"
              disabled={saving || !sourceImageUrl}
              onClick={() => void handleApplyLocalProcess()}
            >
              <Check size={14} strokeWidth={2.3} />
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
