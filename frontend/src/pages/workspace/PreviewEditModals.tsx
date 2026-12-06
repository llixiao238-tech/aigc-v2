import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { clampFixedMenuPos } from './menuPosition'
import {
  ArrowUp,
  ArrowUpRight,
  BookmarkPlus,
  Check,
  Crop,
  Crosshair,
  Download,
  FilePlus2,
  FlipHorizontal2,
  FlipVertical2,
  Grid2x2,
  Hand,
  Heart,
  MessageSquare,
  Minus,
  MoreHorizontal,
  Orbit,
  Palette,
  Pencil,
  Plus,
  Quote,
  Redo2,
  RotateCcw,
  RotateCw,
  Scissors,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  Undo2,
  X,
} from 'lucide-react'
import type { WorkspaceNode, WorkspaceTake } from './types'

export type EditToolId =
  | 'doodle'
  | 'upscale'
  | 'cutout'
  | 'multi_angle'
  | 'crop'
  | 'rotate_flip'
  | 'color_grade'
  | 'grid_split'

export interface EditToolDef {
  id: EditToolId
  label: string
  shortLabel: string
}

export const EDIT_TOOL_CATALOG: EditToolDef[] = [
  { id: 'doodle', label: '涂鸦编辑', shortLabel: '涂鸦编辑' },
  { id: 'upscale', label: 'HD 超清', shortLabel: 'HD 超清' },
  { id: 'cutout', label: '抠图', shortLabel: '抠图' },
  { id: 'multi_angle', label: '多角度', shortLabel: '多角度' },
  { id: 'crop', label: '裁剪', shortLabel: '裁剪' },
  { id: 'rotate_flip', label: '旋转 / 镜像', shortLabel: '旋转 / 镜像' },
  { id: 'color_grade', label: '调色', shortLabel: '调色' },
  { id: 'grid_split', label: '宫格切分', shortLabel: '宫格切分' },
]

export interface ToolbarConfig {
  pinnedIds: EditToolId[]
  displayMode: 'icon' | 'icon_text'
}

const TOOLBAR_STORAGE_KEY = 'aigc_preview_edit_toolbar_v1'
export const DEFAULT_TOOLBAR_CONFIG: ToolbarConfig = {
  pinnedIds: ['doodle', 'upscale', 'cutout'],
  displayMode: 'icon_text',
}

export function loadToolbarConfig(): ToolbarConfig {
  try {
    const raw = localStorage.getItem(TOOLBAR_STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ToolbarConfig>
      const validIds = (parsed.pinnedIds || []).filter((id): id is EditToolId =>
        EDIT_TOOL_CATALOG.some((t) => t.id === id),
      )
      return {
        pinnedIds: validIds.length > 0 ? validIds : DEFAULT_TOOLBAR_CONFIG.pinnedIds,
        displayMode: parsed.displayMode === 'icon' ? 'icon' : 'icon_text',
      }
    }
  } catch {
    // 忽略本地存储读取异常
  }
  return { ...DEFAULT_TOOLBAR_CONFIG, pinnedIds: [...DEFAULT_TOOLBAR_CONFIG.pinnedIds] }
}

export function saveToolbarConfig(cfg: ToolbarConfig) {
  try {
    localStorage.setItem(TOOLBAR_STORAGE_KEY, JSON.stringify(cfg))
  } catch {
    // 忽略写入异常
  }
}

export function renderEditToolIcon(id: EditToolId, size = 13) {
  switch (id) {
    case 'doodle':
      return <Pencil size={size} />
    case 'upscale':
      return <span className="fws-mono" style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: '-0.03em' }}>HD</span>
    case 'cutout':
      return <Scissors size={size} />
    case 'multi_angle':
      return <Orbit size={size} />
    case 'crop':
      return <Crop size={size} />
    case 'rotate_flip':
      return <FlipHorizontal2 size={size} />
    case 'color_grade':
      return <Palette size={size} />
    case 'grid_split':
      return <Grid2x2 size={size} />
  }
}

/* ==================== 1. 底部居中编辑胶囊（预览图 & 放大灯箱共用） ==================== */
export function PreviewEditCapsule({
  isVideo,
  isFav,
  hasTake,
  config,
  inLightbox = false,
  onQuote,
  onDownload,
  onToggleFav,
  onOpenTool,
  onDeleteTake,
  onCreateAsset,
  onSaveToLibrary,
  onOpenCustomize,
}: {
  isVideo: boolean
  isFav: boolean
  hasTake: boolean
  config: ToolbarConfig
  inLightbox?: boolean
  onQuote: () => void
  onDownload: () => void
  onToggleFav: () => void
  onOpenTool: (tool: EditToolId) => void
  onDeleteTake: () => void
  onCreateAsset: () => void
  onSaveToLibrary: () => void
  onOpenCustomize: () => void
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  const menuBtnRef = useRef<HTMLButtonElement>(null)
  const [menuPos, setMenuPos] = useState<{ left: number; top: number } | null>(null)

  const pinnedTools = config.pinnedIds
    .map((id) => EDIT_TOOL_CATALOG.find((t) => t.id === id))
    .filter((t): t is EditToolDef => Boolean(t))

  const overflowTools = EDIT_TOOL_CATALOG.filter((t) => !config.pinnedIds.includes(t.id))

  const handleToggleMenu = (e: React.MouseEvent) => {
    e.stopPropagation()
    if (menuOpen) {
      setMenuOpen(false)
      return
    }
    const rect = menuBtnRef.current?.getBoundingClientRect()
    if (rect) {
      const pos = clampFixedMenuPos({
        anchorX: rect.right,
        anchorY: rect.bottom + 6,
        anchorTopY: rect.top,
        menuWidth: 172,
        menuHeight: 310,
        alignRight: true,
        openUpIfOverflow: true,
      })
      setMenuPos({ left: pos.left, top: pos.top })
    }
    setMenuOpen(true)
  }

  return (
    <>
      <div
        className={`fws-edit-capsule ${inLightbox ? 'is-lightbox' : isVideo ? 'is-above-video-bar' : ''}`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* 左侧常驻基础图标：引用 / 下载 / 收藏定稿 */}
        <button className="fws-edit-cap-icon" onClick={onQuote} title="引用到对话">
          <Quote size={13} />
        </button>
        {hasTake && (
          <button className="fws-edit-cap-icon" onClick={onDownload} title="下载到本地">
            <Download size={13} />
          </button>
        )}
        {hasTake && (
          <button
            className={`fws-edit-cap-icon ${isFav ? 'is-fav' : ''}`}
            onClick={onToggleFav}
            title={isFav ? '已设为定稿' : '标星定稿'}
          >
            <Heart size={13} fill={isFav ? 'currentColor' : 'none'} />
          </button>
        )}

        <span className="fws-edit-cap-sep" />

        {/* 用户可自定义的核心编辑工具 */}
        {pinnedTools.map((tool) => (
          <button
            key={tool.id}
            className="fws-edit-cap-btn"
            onClick={() => onOpenTool(tool.id)}
            title={tool.label}
          >
            {renderEditToolIcon(tool.id, 13)}
            {config.displayMode === 'icon_text' && (
              <span>{tool.id === 'upscale' ? '超清' : tool.shortLabel}</span>
            )}
          </button>
        ))}

        {/* 溢出菜单按钮 */}
        <button
          ref={menuBtnRef}
          className={`fws-edit-cap-more ${menuOpen ? 'is-active' : ''}`}
          onClick={handleToggleMenu}
          title="更多编辑工具"
        >
          <MoreHorizontal size={14} />
        </button>
      </div>

      {menuOpen &&
        menuPos &&
        createPortal(
          <>
            <div
              style={{ position: 'fixed', inset: 0, zIndex: 10010 }}
              onClick={() => setMenuOpen(false)}
            />
            <div
              className="fws-edit-overflow-menu"
              style={{ left: menuPos.left, top: menuPos.top }}
              onClick={(e) => e.stopPropagation()}
            >
              {overflowTools.map((tool) => (
                <button
                  key={tool.id}
                  className="fws-edit-overflow-item"
                  onClick={() => {
                    setMenuOpen(false)
                    onOpenTool(tool.id)
                  }}
                >
                  {renderEditToolIcon(tool.id, 13.5)}
                  <span>{tool.label}</span>
                </button>
              ))}
              {hasTake && (
                <button
                  className="fws-edit-overflow-item is-danger"
                  onClick={() => {
                    setMenuOpen(false)
                    onDeleteTake()
                  }}
                >
                  <Trash2 size={13.5} />
                  <span>删除</span>
                </button>
              )}
              <button
                className="fws-edit-overflow-item"
                onClick={() => {
                  setMenuOpen(false)
                  onCreateAsset()
                }}
              >
                <FilePlus2 size={13.5} />
                <span>新建资产</span>
              </button>
              <button
                className="fws-edit-overflow-item"
                onClick={() => {
                  setMenuOpen(false)
                  onSaveToLibrary()
                }}
              >
                <BookmarkPlus size={13.5} />
                <span>保存到资产库</span>
              </button>
              <div className="fws-edit-overflow-div" />
              <button
                className="fws-edit-overflow-item"
                onClick={() => {
                  setMenuOpen(false)
                  onOpenCustomize()
                }}
              >
                <SlidersHorizontal size={13.5} />
                <span>自定义工具栏</span>
              </button>
            </div>
          </>,
          document.body,
        )}
    </>
  )
}

/* ==================== 2. 涂鸦编辑弹窗（参考图 2） ==================== */
type DoodleTool = 'note' | 'pin' | 'rect' | 'brush' | 'arrow'
interface DoodleStroke {
  tool: DoodleTool
  color: string
  size: number
  opacity: number
  points: Array<{ x: number; y: number }>
}

const DOODLE_COLORS = ['#eef1f5', '#facc15', '#4ade80', '#f87171']
const DOODLE_SIZES = [4, 10, 20]

export function DoodleEditModal({
  imageUrl,
  title,
  onClose,
  onSubmitPrompt,
}: {
  imageUrl: string
  title: string
  onClose: () => void
  onSubmitPrompt: (prompt: string, annotatedFile?: File) => void
}) {
  const [tool, setTool] = useState<DoodleTool>('brush')
  const [color, setColor] = useState(DOODLE_COLORS[2])
  const [brushSize, setBrushSize] = useState(DOODLE_SIZES[1])
  const [opacity, setOpacity] = useState(60)
  const [zoom, setZoom] = useState(100)
  const [panMode, setPanMode] = useState(false)
  const [strokes, setStrokes] = useState<DoodleStroke[]>([])
  const [redoStrokes, setRedoStrokes] = useState<DoodleStroke[]>([])
  const [prompt, setPrompt] = useState('')
  const [imgSize, setImgSize] = useState<{ w: number; h: number }>({ w: 960, h: 540 })

  const canvasRef = useRef<HTMLCanvasElement>(null)
  const imgRef = useRef<HTMLImageElement>(null)
  const drawingRef = useRef<DoodleStroke | null>(null)

  const redraw = useCallback(
    (list: DoodleStroke[], active?: DoodleStroke | null) => {
      const canvas = canvasRef.current
      if (!canvas) return
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      const all = active ? [...list, active] : list
      for (const s of all) {
        if (s.points.length === 0) continue
        ctx.save()
        ctx.globalAlpha = s.opacity / 100
        ctx.strokeStyle = s.color
        ctx.fillStyle = s.color
        ctx.lineWidth = s.size
        ctx.lineCap = 'round'
        ctx.lineJoin = 'round'
        const p0 = s.points[0]
        const pLast = s.points[s.points.length - 1]
        if (s.tool === 'brush') {
          ctx.beginPath()
          ctx.moveTo(p0.x, p0.y)
          for (let i = 1; i < s.points.length; i++) ctx.lineTo(s.points[i].x, s.points[i].y)
          ctx.stroke()
        } else if (s.tool === 'rect') {
          ctx.strokeRect(p0.x, p0.y, pLast.x - p0.x, pLast.y - p0.y)
        } else if (s.tool === 'arrow') {
          ctx.beginPath()
          ctx.moveTo(p0.x, p0.y)
          ctx.lineTo(pLast.x, pLast.y)
          ctx.stroke()
          const angle = Math.atan2(pLast.y - p0.y, pLast.x - p0.x)
          const head = Math.max(12, s.size * 2.2)
          ctx.beginPath()
          ctx.moveTo(pLast.x, pLast.y)
          ctx.lineTo(pLast.x - head * Math.cos(angle - Math.PI / 6), pLast.y - head * Math.sin(angle - Math.PI / 6))
          ctx.moveTo(pLast.x, pLast.y)
          ctx.lineTo(pLast.x - head * Math.cos(angle + Math.PI / 6), pLast.y - head * Math.sin(angle + Math.PI / 6))
          ctx.stroke()
        } else if (s.tool === 'pin' || s.tool === 'note') {
          ctx.beginPath()
          ctx.arc(pLast.x, pLast.y, Math.max(8, s.size * 1.1), 0, Math.PI * 2)
          ctx.stroke()
          ctx.beginPath()
          ctx.arc(pLast.x, pLast.y, Math.max(3, s.size * 0.35), 0, Math.PI * 2)
          ctx.fill()
        }
        ctx.restore()
      }
    },
    [],
  )

  useEffect(() => {
    redraw(strokes)
  }, [strokes, imgSize, redraw])

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = canvasRef.current!
    const rect = c.getBoundingClientRect()
    return {
      x: ((e.clientX - rect.left) / rect.width) * c.width,
      y: ((e.clientY - rect.top) / rect.height) * c.height,
    }
  }

  const handleSubmit = async () => {
    const text = prompt.trim() || `根据涂鸦标注局部修改「${title}」`
    let annotatedFile: File | undefined
    try {
      const img = imgRef.current
      const overlay = canvasRef.current
      if (img && overlay && strokes.length > 0) {
        const out = document.createElement('canvas')
        out.width = img.naturalWidth || imgSize.w
        out.height = img.naturalHeight || imgSize.h
        const ctx = out.getContext('2d')
        if (ctx) {
          ctx.drawImage(img, 0, 0, out.width, out.height)
          ctx.drawImage(overlay, 0, 0, out.width, out.height)
          const blob = await new Promise<Blob | null>((r) => out.toBlob(r, 'image/png'))
          if (blob) annotatedFile = new File([blob], `doodle_${Date.now()}.png`, { type: 'image/png' })
        }
      }
    } catch {
      // 跨域图像静默跳过合成，直接发修改指令
    }
    onSubmitPrompt(`【涂鸦编辑】${text}`, annotatedFile)
    onClose()
  }

  return createPortal(
    <div className="fws-editor-backdrop" onClick={onClose}>
      <div className="fws-editor-modal is-doodle" onClick={(e) => e.stopPropagation()}>
        <div className="fws-editor-head">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontWeight: 600 }}>
            <Pencil size={14} /> 涂鸦编辑
          </span>
          <button className="fws-editor-close" onClick={onClose} aria-label="关闭">
            <X size={16} />
          </button>
        </div>

        <div className="fws-doodle-stage">
          {/* 左侧悬浮缩放与平移条 */}
          <div className="fws-doodle-left-rail">
            <button
              className={`fws-doodle-rail-btn ${panMode ? 'is-active' : ''}`}
              onClick={() => setPanMode((v) => !v)}
              title="手型查看"
            >
              <Hand size={14} />
            </button>
            <div className="fws-doodle-zoom-pill">
              <button onClick={() => setZoom((z) => Math.min(200, z + 15))} title="放大">
                <Plus size={13} />
              </button>
              <span className="fws-mono">{zoom}%</span>
              <button onClick={() => setZoom((z) => Math.max(30, z - 15))} title="缩小">
                <Minus size={13} />
              </button>
            </div>
          </div>

          <div
            className="fws-doodle-canvas-wrap"
            style={{ transform: `scale(${zoom / 100})` }}
          >
            <img
              ref={imgRef}
              src={imageUrl}
              alt={title}
              crossOrigin="anonymous"
              onLoad={(e) => {
                const im = e.currentTarget
                if (im.naturalWidth > 0) setImgSize({ w: im.naturalWidth, h: im.naturalHeight })
              }}
            />
            <canvas
              ref={canvasRef}
              width={imgSize.w}
              height={imgSize.h}
              className="fws-doodle-overlay"
              style={{ cursor: panMode ? 'grab' : 'crosshair' }}
              onPointerDown={(e) => {
                if (panMode) return
                e.currentTarget.setPointerCapture(e.pointerId)
                const pt = getCanvasPoint(e)
                drawingRef.current = { tool, color, size: brushSize, opacity, points: [pt] }
                redraw(strokes, drawingRef.current)
              }}
              onPointerMove={(e) => {
                if (!drawingRef.current) return
                drawingRef.current.points.push(getCanvasPoint(e))
                redraw(strokes, drawingRef.current)
              }}
              onPointerUp={() => {
                if (!drawingRef.current) return
                const finished = drawingRef.current
                drawingRef.current = null
                setStrokes((prev) => [...prev, finished])
                setRedoStrokes([])
              }}
            />
          </div>
        </div>

        {/* 底部悬浮绘图工具条 */}
        <div className="fws-doodle-bottom">
          <div className="fws-doodle-toolbar">
            {(
              [
                { id: 'note', icon: <MessageSquare size={13.5} />, tip: '文字标注' },
                { id: 'pin', icon: <Crosshair size={13.5} />, tip: '定点选区' },
                { id: 'rect', icon: <Square size={13.5} />, tip: '矩形框选' },
                { id: 'brush', icon: <Pencil size={13.5} />, tip: '自由涂鸦' },
                { id: 'arrow', icon: <ArrowUpRight size={13.5} />, tip: '箭头指向' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                className={`fws-doodle-tool-btn ${!panMode && tool === t.id ? 'is-active' : ''}`}
                onClick={() => {
                  setPanMode(false)
                  setTool(t.id)
                }}
                title={t.tip}
              >
                {t.icon}
              </button>
            ))}

            <span className="fws-edit-cap-sep" />

            {DOODLE_COLORS.map((c) => (
              <button
                key={c}
                className={`fws-doodle-color-dot ${color === c ? 'is-active' : ''}`}
                style={{ background: c }}
                onClick={() => setColor(c)}
                aria-label={`颜色 ${c}`}
              />
            ))}

            <span className="fws-edit-cap-sep" />

            {DOODLE_SIZES.map((sz, i) => (
              <button
                key={sz}
                className={`fws-doodle-size-btn ${brushSize === sz ? 'is-active' : ''}`}
                onClick={() => setBrushSize(sz)}
                title={`笔触 ${i + 1}`}
              >
                <span style={{ width: 5 + i * 3, height: 5 + i * 3 }} />
              </button>
            ))}

            <input
              type="range"
              min={20}
              max={100}
              value={opacity}
              onChange={(e) => setOpacity(Number(e.target.value))}
              className="fws-doodle-slider"
              title="笔触不透明度"
            />
            <span className="fws-mono" style={{ fontSize: 11, color: 'rgba(238,241,245,0.72)', minWidth: 32 }}>
              {opacity}%
            </span>

            <span className="fws-edit-cap-sep" />

            <button
              className="fws-doodle-tool-btn"
              disabled={strokes.length === 0}
              onClick={() => {
                const last = strokes[strokes.length - 1]
                if (!last) return
                setStrokes((p) => p.slice(0, -1))
                setRedoStrokes((p) => [...p, last])
              }}
              title="撤销"
            >
              <Undo2 size={13.5} />
            </button>
            <button
              className="fws-doodle-tool-btn"
              disabled={redoStrokes.length === 0}
              onClick={() => {
                const last = redoStrokes[redoStrokes.length - 1]
                if (!last) return
                setRedoStrokes((p) => p.slice(0, -1))
                setStrokes((p) => [...p, last])
              }}
              title="重做"
            >
              <Redo2 size={13.5} />
            </button>
            <button
              className="fws-doodle-tool-btn"
              disabled={strokes.length === 0}
              onClick={() => {
                setStrokes([])
                setRedoStrokes([])
              }}
              title="清空涂鸦"
            >
              <Trash2 size={13.5} />
            </button>
          </div>

          <div className="fws-doodle-prompt-bar">
            <input
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleSubmit()
              }}
              placeholder="输入修改要求，@可以引用项目内素材。"
            />
            <button className="fws-doodle-send" onClick={() => void handleSubmit()} title="发送修改指令">
              <ArrowUp size={15} />
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}

/* ==================== 3. 多角度编辑弹窗（参考图 3） ==================== */
const ANGLE_PRESETS: Array<{ label: string; az: number; el: number }> = [
  { label: '↖ 左上', az: 315, el: 30 },
  { label: '↓ 上方', az: 0, el: 45 },
  { label: '↗ 右上', az: 45, el: 30 },
  { label: '→ 左侧', az: 270, el: 0 },
  { label: '• 正面', az: 0, el: 0 },
  { label: '← 右侧', az: 90, el: 0 },
  { label: '↙ 左下', az: 315, el: -20 },
  { label: '↑ 下方', az: 0, el: -30 },
  { label: '↘ 右下', az: 45, el: -20 },
]

export function MultiAngleModal({
  imageUrl,
  title,
  onClose,
  onGenerate,
}: {
  imageUrl: string
  title: string
  onClose: () => void
  onGenerate: (prompt: string) => void
}) {
  const [batchMode, setBatchMode] = useState<'single' | 'batch'>('single')
  const [azimuth, setAzimuth] = useState(0)
  const [elevation, setElevation] = useState(0)
  const [shotScale, setShotScale] = useState(50)

  const handleReset = () => {
    setAzimuth(0)
    setElevation(0)
    setShotScale(50)
  }

  const rad = (azimuth * Math.PI) / 180
  const camX = 180 + Math.sin(rad) * 118
  const camY = 188 + Math.cos(rad) * 48
  const elNorm = (elevation + 30) / 90 // 0..1
  const elX = 76 + Math.sin(elNorm * 0.9) * 46
  const elY = 190 - elNorm * 124

  const cubeFace =
    elevation >= 30
      ? '俯'
      : elevation <= -20
        ? '仰'
        : azimuth >= 45 && azimuth < 135
          ? '右'
          : azimuth >= 135 && azimuth < 225
            ? '背'
            : azimuth >= 225 && azimuth < 315
              ? '左'
              : '正'

  const scaleText = shotScale < 33 ? '特写/近景' : shotScale > 67 ? '远景/全景' : '标准中景'

  const handleSubmit = () => {
    const modeLabel = batchMode === 'batch' ? '多角度批量（四向一致性）' : '单张新机位'
    onGenerate(
      `【多角度编辑 · ${modeLabel}】保持「${title}」主体外观与光影完全一致，调整摄影机位至：水平方位 ${azimuth}°，垂直俯仰 ${elevation}°，景别 ${scaleText}（缩放 ${shotScale}）。`,
    )
    onClose()
  }

  return createPortal(
    <div className="fws-editor-backdrop" onClick={onClose}>
      <div className="fws-editor-modal is-angle" onClick={(e) => e.stopPropagation()}>
        <div className="fws-editor-head">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontWeight: 600 }}>
            <Orbit size={15} /> 多角度编辑
          </span>
          <button className="fws-editor-close" onClick={onClose} aria-label="关闭">
            <X size={16} />
          </button>
        </div>

        <div className="fws-angle-body">
          {/* 左侧 3D 交互机位轨道视口 */}
          <div className="fws-angle-left">
            <div className="fws-angle-mode-tabs">
              <button
                className={batchMode === 'single' ? 'is-active' : ''}
                onClick={() => setBatchMode('single')}
              >
                单张生成
              </button>
              <button
                className={batchMode === 'batch' ? 'is-active' : ''}
                onClick={() => setBatchMode('batch')}
              >
                多角度批量
              </button>
            </div>

            <div className="fws-angle-stage">
              <div className="fws-angle-cube" title="当前机位视角">
                <span>{cubeFace}</span>
              </div>

              <svg viewBox="0 0 360 280" className="fws-angle-svg">
                {/* 透视地面网格 */}
                {[0, 1, 2, 3, 4, 5].map((i) => (
                  <line
                    key={`h-${i}`}
                    x1={24 + i * 8}
                    y1={146 + i * 18}
                    x2={336 - i * 8}
                    y2={146 + i * 18}
                    stroke="rgba(255,255,255,0.08)"
                    strokeWidth="1"
                  />
                ))}
                {/* 俯仰垂直弧线 */}
                <path
                  d="M 76 196 Q 68 118 128 62"
                  fill="none"
                  stroke="rgba(200,214,229,0.55)"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
                <circle cx={elX} cy={elY} r="7" fill="#cbd5e1" />
                {/* 水平环绕轨道 */}
                <ellipse
                  cx="180"
                  cy="188"
                  rx="118"
                  ry="48"
                  fill="none"
                  stroke="rgba(255,255,255,0.22)"
                  strokeWidth="2"
                  strokeDasharray="6 6"
                />
                <path
                  d="M 62 188 A 118 48 0 0 0 298 188"
                  fill="none"
                  stroke="#eef1f5"
                  strokeWidth="3"
                />
                <circle cx={camX} cy={camY} r="9" fill="#eef1f5" />
              </svg>

              <div
                className="fws-angle-card-preview"
                style={{
                  transform: `perspective(420px) rotateY(${((azimuth > 180 ? azimuth - 360 : azimuth) * 0.22).toFixed(1)}deg) rotateX(${(-elevation * 0.35).toFixed(1)}deg) scale(${(0.85 + (100 - shotScale) * 0.003).toFixed(2)})`,
                }}
              >
                <img src={imageUrl} alt={title} />
              </div>

              <div className="fws-angle-readout fws-mono">
                水平 {azimuth}° &nbsp;&nbsp; 垂直 {elevation}°
              </div>
            </div>
          </div>

          {/* 右侧摄像机方位矩阵 + 滑杆 */}
          <div className="fws-angle-right">
            <div className="fws-angle-sec-head">
              <span>摄像机方位</span>
              <button className="fws-angle-reset" onClick={handleReset}>
                <RotateCcw size={12} /> 重置参数
              </button>
            </div>

            <div className="fws-angle-grid">
              {ANGLE_PRESETS.map((p) => {
                const active = azimuth === p.az && elevation === p.el
                return (
                  <button
                    key={p.label}
                    className={`fws-angle-preset ${active ? 'is-active' : ''}`}
                    onClick={() => {
                      setAzimuth(p.az)
                      setElevation(p.el)
                    }}
                  >
                    {p.label}
                  </button>
                )
              })}
            </div>

            <div className="fws-angle-slider-block">
              <div className="fws-angle-slider-head">
                <span>水平位置</span>
                <span className="fws-angle-val fws-mono">{azimuth}</span>
              </div>
              <input
                type="range"
                min={0}
                max={360}
                value={azimuth}
                onChange={(e) => setAzimuth(Number(e.target.value))}
              />
              <div className="fws-angle-ticks fws-mono">
                <span>0°</span>
                <span>90°</span>
                <span>180°</span>
                <span>270°</span>
                <span>360°</span>
              </div>
            </div>

            <div className="fws-angle-slider-block">
              <div className="fws-angle-slider-head">
                <span>垂直位置</span>
                <span className="fws-angle-val fws-mono">{elevation}</span>
              </div>
              <input
                type="range"
                min={-30}
                max={60}
                value={elevation}
                onChange={(e) => setElevation(Number(e.target.value))}
              />
              <div className="fws-angle-ticks fws-mono">
                <span>-30°</span>
                <span>0°</span>
                <span>30°</span>
                <span>60°</span>
              </div>
            </div>

            <div className="fws-angle-slider-block">
              <div className="fws-angle-slider-head">
                <span>景别缩放</span>
                <span className="fws-angle-val fws-mono">{shotScale}</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={shotScale}
                onChange={(e) => setShotScale(Number(e.target.value))}
              />
              <div className="fws-angle-ticks">
                <span>近</span>
                <span>标准</span>
                <span>远</span>
              </div>
            </div>
          </div>
        </div>

        <div className="fws-editor-foot">
          <span className="fws-editor-cost fws-mono">预估 {batchMode === 'batch' ? 24 : 7} 积分</span>
          <button className="fws-btn is-sm is-outline" onClick={onClose}>
            取消
          </button>
          <button className="fws-editor-gen-btn" onClick={handleSubmit}>
            <Sparkles size={13.5} /> 生成
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}

/* ==================== 4. 图片超清弹窗（参考图 4） ==================== */
export function UpscaleModal({
  imageUrl,
  title,
  onClose,
  onGenerate,
}: {
  imageUrl: string
  title: string
  onClose: () => void
  onGenerate: (prompt: string) => void
}) {
  const [resolution, setResolution] = useState<'4K' | '8K'>('4K')
  const [detail, setDetail] = useState<'低' | '中' | '高'>('中')

  const handleSubmit = () => {
    onGenerate(
      `【图片超清】对「${title}」进行高清重绘放大：目标分辨率 ${resolution}，细节生成程度 ${detail}，保持原构图与人物面部完全一致。`,
    )
    onClose()
  }

  return createPortal(
    <div className="fws-editor-backdrop" onClick={onClose}>
      <div className="fws-editor-modal is-upscale" onClick={(e) => e.stopPropagation()}>
        <div className="fws-editor-head">
          <span style={{ fontWeight: 600 }}>图片超清</span>
          <button className="fws-editor-close" onClick={onClose} aria-label="关闭">
            <X size={16} />
          </button>
        </div>

        <div className="fws-upscale-body">
          <div className="fws-upscale-preview">
            <img src={imageUrl} alt={title} />
          </div>

          <div className="fws-upscale-controls">
            <div className="fws-upscale-row">
              <span className="fws-upscale-label">分辨率</span>
              <div className="fws-upscale-pills">
                {(['4K', '8K'] as const).map((r) => (
                  <button
                    key={r}
                    className={resolution === r ? 'is-active' : ''}
                    onClick={() => setResolution(r)}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>

            <div className="fws-upscale-row">
              <span className="fws-upscale-label">细节生成程度</span>
              <div className="fws-upscale-pills">
                {(['低', '中', '高'] as const).map((d) => (
                  <button
                    key={d}
                    className={detail === d ? 'is-active' : ''}
                    onClick={() => setDetail(d)}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="fws-editor-foot">
          <span className="fws-editor-cost fws-mono">预估 {resolution === '8K' ? 12 : 8} 积分</span>
          <button className="fws-editor-gen-btn" onClick={handleSubmit}>
            <Sparkles size={13.5} /> 生成
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}

/* ==================== 5. 自定义工具栏弹窗（参考图 5） ==================== */
export function CustomizeToolbarModal({
  config,
  onClose,
  onSave,
}: {
  config: ToolbarConfig
  onClose: () => void
  onSave: (next: ToolbarConfig) => void
}) {
  const [pinnedIds, setPinnedIds] = useState<EditToolId[]>(config.pinnedIds)
  const [displayMode, setDisplayMode] = useState<'icon' | 'icon_text'>(config.displayMode)
  const [dragId, setDragId] = useState<EditToolId | null>(null)

  const toggleTool = (id: EditToolId) => {
    setPinnedIds((prev) => {
      if (prev.includes(id)) {
        return prev.length > 1 ? prev.filter((x) => x !== id) : prev
      }
      return [...prev, id]
    })
  }

  const handleDropOnTarget = (targetId: EditToolId) => {
    if (!dragId || dragId === targetId) return
    setPinnedIds((prev) => {
      const clean = prev.filter((x) => x !== dragId)
      const idx = clean.indexOf(targetId)
      if (idx < 0) return [...clean, dragId]
      clean.splice(idx, 0, dragId)
      return clean
    })
    setDragId(null)
  }

  return createPortal(
    <div className="fws-editor-backdrop" onClick={onClose}>
      <div className="fws-editor-modal is-customize" onClick={(e) => e.stopPropagation()}>
        <div className="fws-editor-head">
          <span style={{ fontSize: 15, fontWeight: 700 }}>自定义工具栏</span>
          <button className="fws-editor-close" onClick={onClose} aria-label="关闭">
            <X size={16} />
          </button>
        </div>

        <div className="fws-customize-body">
          <div style={{ fontSize: 12, color: 'rgba(238,241,245,0.62)', marginBottom: 12 }}>
            将以下工具拖入下方工具栏，也可点击添加；拖动调整顺序，拖回上方或点击 × 移除。
          </div>

          <div className="fws-customize-catalog">
            {EDIT_TOOL_CATALOG.map((t) => {
              const active = pinnedIds.includes(t.id)
              return (
                <button
                  key={t.id}
                  draggable
                  onDragStart={() => setDragId(t.id)}
                  className={`fws-customize-chip ${active ? 'is-selected' : ''}`}
                  onClick={() => toggleTool(t.id)}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    {renderEditToolIcon(t.id, 13)}
                    <span>{t.label}</span>
                  </span>
                  {active && <Check size={12.5} style={{ opacity: 0.7 }} />}
                </button>
              )
            })}
          </div>

          <div className="fws-customize-label">工具栏预览</div>
          <div
            className="fws-customize-preview-tray"
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => {
              if (dragId && !pinnedIds.includes(dragId)) {
                setPinnedIds((p) => [...p, dragId])
              }
              setDragId(null)
            }}
          >
            {pinnedIds.map((id) => {
              const def = EDIT_TOOL_CATALOG.find((t) => t.id === id)
              if (!def) return null
              return (
                <div
                  key={id}
                  draggable
                  onDragStart={() => setDragId(id)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.stopPropagation()
                    handleDropOnTarget(id)
                  }}
                  className="fws-customize-tray-pill"
                >
                  {renderEditToolIcon(id, 13)}
                  {displayMode === 'icon_text' && <span>{def.label}</span>}
                  {pinnedIds.length > 1 && (
                    <button
                      className="fws-customize-remove"
                      onClick={() => setPinnedIds((p) => p.filter((x) => x !== id))}
                      aria-label={`移除 ${def.label}`}
                    >
                      <X size={11} />
                    </button>
                  )}
                </div>
              )
            })}
          </div>

          <div className="fws-customize-label">显示方式</div>
          <div className="fws-customize-mode-switch">
            <button
              className={displayMode === 'icon' ? 'is-active' : ''}
              onClick={() => setDisplayMode('icon')}
            >
              仅图标
            </button>
            <button
              className={displayMode === 'icon_text' ? 'is-active' : ''}
              onClick={() => setDisplayMode('icon_text')}
            >
              图标和文本
            </button>
          </div>
        </div>

        <div className="fws-editor-foot" style={{ justifyContent: 'space-between' }}>
          <button
            className="fws-angle-reset"
            onClick={() => {
              setPinnedIds([...DEFAULT_TOOLBAR_CONFIG.pinnedIds])
              setDisplayMode(DEFAULT_TOOLBAR_CONFIG.displayMode)
            }}
          >
            <RotateCcw size={12.5} /> 恢复默认
          </button>
          <div style={{ display: 'inline-flex', gap: 8 }}>
            <button className="fws-btn is-sm is-outline" onClick={onClose}>
              取消
            </button>
            <button
              className="fws-btn is-sm is-cta"
              onClick={() => {
                onSave({ pinnedIds, displayMode })
                onClose()
              }}
            >
              保存
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}

/* ==================== 6. 本地实时图像轻编辑弹窗（裁剪 / 调色 / 旋转镜像 / 宫格切分） ==================== */
export function QuickCanvasEditModal({
  mode,
  imageUrl,
  node,
  onClose,
  onSaveFiles,
}: {
  mode: 'crop' | 'color_grade' | 'rotate_flip' | 'grid_split'
  imageUrl: string
  node: WorkspaceNode
  take?: WorkspaceTake
  onClose: () => void
  onSaveFiles: (files: File[], asNewNodes?: boolean) => Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  // 裁剪比例
  const [cropRatio, setCropRatio] = useState<'free' | '16:9' | '9:16' | '1:1' | '4:3'>('16:9')
  // 调色参数
  const [brightness, setBrightness] = useState(100)
  const [contrast, setContrast] = useState(100)
  const [saturate, setSaturate] = useState(100)
  // 旋转与镜像
  const [rotateDeg, setRotateDeg] = useState(0)
  const [flipH, setFlipH] = useState(false)
  const [flipV, setFlipV] = useState(false)
  // 宫格切分
  const [gridPreset, setGridPreset] = useState<'2x2' | '3x3' | '2x1' | '1x2'>('2x2')

  const titleMap = {
    crop: '画面裁剪',
    color_grade: '调色',
    rotate_flip: '旋转 / 镜像',
    grid_split: '宫格切分',
  }

  const handleApply = async () => {
    setBusy(true)
    try {
      const img = new window.Image()
      img.crossOrigin = 'anonymous'
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve()
        img.onerror = () => reject(new Error('load failed'))
        img.src = imageUrl
      })

      if (mode === 'grid_split') {
        const [cols, rows] =
          gridPreset === '3x3' ? [3, 3] : gridPreset === '2x1' ? [2, 1] : gridPreset === '1x2' ? [1, 2] : [2, 2]
        const cellW = Math.floor(img.naturalWidth / cols)
        const cellH = Math.floor(img.naturalHeight / rows)
        const files: File[] = []
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const cv = document.createElement('canvas')
            cv.width = cellW
            cv.height = cellH
            const ctx = cv.getContext('2d')!
            ctx.drawImage(img, c * cellW, r * cellH, cellW, cellH, 0, 0, cellW, cellH)
            const blob = await new Promise<Blob | null>((res) => cv.toBlob(res, 'image/png'))
            if (blob) files.push(new File([blob], `${node.title}_grid_${r + 1}_${c + 1}.png`, { type: 'image/png' }))
          }
        }
        if (files.length) await onSaveFiles(files, true)
        onClose()
        return
      }

      const cv = document.createElement('canvas')
      const ctx = cv.getContext('2d')!
      if (mode === 'crop') {
        const targetR =
          cropRatio === '16:9' ? 16 / 9 : cropRatio === '9:16' ? 9 / 16 : cropRatio === '1:1' ? 1 : cropRatio === '4:3' ? 4 / 3 : img.naturalWidth / img.naturalHeight
        let sw = img.naturalWidth
        let sh = img.naturalHeight
        if (sw / sh > targetR) sw = Math.round(sh * targetR)
        else sh = Math.round(sw / targetR)
        const sx = Math.round((img.naturalWidth - sw) / 2)
        const sy = Math.round((img.naturalHeight - sh) / 2)
        cv.width = sw
        cv.height = sh
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh)
      } else if (mode === 'color_grade') {
        cv.width = img.naturalWidth
        cv.height = img.naturalHeight
        ctx.filter = `brightness(${brightness}%) contrast(${contrast}%) saturate(${saturate}%)`
        ctx.drawImage(img, 0, 0)
      } else {
        const swap = Math.abs(rotateDeg) % 180 === 90
        cv.width = swap ? img.naturalHeight : img.naturalWidth
        cv.height = swap ? img.naturalWidth : img.naturalHeight
        ctx.translate(cv.width / 2, cv.height / 2)
        ctx.rotate((rotateDeg * Math.PI) / 180)
        ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1)
        ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2)
      }
      const blob = await new Promise<Blob | null>((res) => cv.toBlob(res, 'image/png'))
      if (blob) {
        const file = new File([blob], `${node.title}_${mode}_${Date.now()}.png`, { type: 'image/png' })
        await onSaveFiles([file], false)
      }
      onClose()
    } finally {
      setBusy(false)
    }
  }

  return createPortal(
    <div className="fws-editor-backdrop" onClick={onClose}>
      <div className="fws-editor-modal is-upscale" onClick={(e) => e.stopPropagation()}>
        <div className="fws-editor-head">
          <span style={{ fontWeight: 600 }}>{titleMap[mode]}</span>
          <button className="fws-editor-close" onClick={onClose} aria-label="关闭">
            <X size={16} />
          </button>
        </div>

        <div className="fws-upscale-body">
          <div className="fws-upscale-preview" style={{ position: 'relative' }}>
            <img
              src={imageUrl}
              alt={node.title}
              style={{
                filter: mode === 'color_grade' ? `brightness(${brightness}%) contrast(${contrast}%) saturate(${saturate}%)` : undefined,
                transform:
                  mode === 'rotate_flip'
                    ? `rotate(${rotateDeg}deg) scaleX(${flipH ? -1 : 1}) scaleY(${flipV ? -1 : 1})`
                    : undefined,
                aspectRatio: mode === 'crop' && cropRatio !== 'free' ? cropRatio.replace(':', ' / ') : undefined,
                objectFit: mode === 'crop' ? 'cover' : 'contain',
              }}
            />
          </div>

          <div className="fws-upscale-controls">
            {mode === 'crop' && (
              <div className="fws-upscale-row">
                <span className="fws-upscale-label">目标比例</span>
                <div className="fws-upscale-pills">
                  {(['16:9', '9:16', '1:1', '4:3'] as const).map((r) => (
                    <button key={r} className={cropRatio === r ? 'is-active' : ''} onClick={() => setCropRatio(r)}>
                      {r}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {mode === 'color_grade' && (
              <>
                <div className="fws-angle-slider-block">
                  <div className="fws-angle-slider-head">
                    <span>亮度</span>
                    <span className="fws-angle-val fws-mono">{brightness}%</span>
                  </div>
                  <input type="range" min={50} max={150} value={brightness} onChange={(e) => setBrightness(Number(e.target.value))} />
                </div>
                <div className="fws-angle-slider-block">
                  <div className="fws-angle-slider-head">
                    <span>对比度</span>
                    <span className="fws-angle-val fws-mono">{contrast}%</span>
                  </div>
                  <input type="range" min={50} max={150} value={contrast} onChange={(e) => setContrast(Number(e.target.value))} />
                </div>
                <div className="fws-angle-slider-block">
                  <div className="fws-angle-slider-head">
                    <span>饱和度</span>
                    <span className="fws-angle-val fws-mono">{saturate}%</span>
                  </div>
                  <input type="range" min={0} max={200} value={saturate} onChange={(e) => setSaturate(Number(e.target.value))} />
                </div>
              </>
            )}

            {mode === 'rotate_flip' && (
              <div className="fws-upscale-pills" style={{ flexWrap: 'wrap' }}>
                <button onClick={() => setRotateDeg((d) => (d + 90) % 360)}>
                  <RotateCw size={13} /> 顺时针 90°
                </button>
                <button className={flipH ? 'is-active' : ''} onClick={() => setFlipH((v) => !v)}>
                  <FlipHorizontal2 size={13} /> 水平镜像
                </button>
                <button className={flipV ? 'is-active' : ''} onClick={() => setFlipV((v) => !v)}>
                  <FlipVertical2 size={13} /> 垂直镜像
                </button>
              </div>
            )}

            {mode === 'grid_split' && (
              <div className="fws-upscale-row">
                <span className="fws-upscale-label">切分规格</span>
                <div className="fws-upscale-pills">
                  {(['2x2', '3x3', '2x1', '1x2'] as const).map((g) => (
                    <button key={g} className={gridPreset === g ? 'is-active' : ''} onClick={() => setGridPreset(g)}>
                      {g}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="fws-editor-foot">
          <button className="fws-btn is-sm is-outline" onClick={onClose}>
            取消
          </button>
          <button className="fws-editor-gen-btn" disabled={busy} onClick={() => void handleApply()}>
            {busy ? '处理中…' : mode === 'grid_split' ? '切分并保存' : '保存为新版本'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
