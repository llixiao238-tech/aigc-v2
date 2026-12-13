import React, { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  Box,
  Brush,
  Check,
  ChevronDown,
  Dices,
  FileText,
  Image as ImageIcon,
  Music,
  Sparkles,
  Video,
} from 'lucide-react'
import { MODALITY_COLOR, findToolById, type AtomicToolDef } from './atomicTools'
import {
  ModelBrandIcon,
  findModelCatalogItem,
  getModelsForTool,
  type ModelCatalogItem,
} from './modelCatalog'
import ModelPickerPopover from './ModelPickerPopover'
import { getBodyZoom, getFixedViewport } from './menuPosition'
import { useWorkflowStore } from './workflowStore'
import ToolNodeComposer from './ToolNodeComposer'
import type { WorkflowNode, WorkspaceNode } from './types'

type ParamPatch = Partial<NonNullable<WorkflowNode['params']>>

interface Props {
  node: WorkflowNode
  isExpanded: boolean
  inSources: WorkflowNode[]
  backendModelIds: string[]
  globalSpecInject: boolean
  hasDownstream: boolean
  onExpand: () => void
  onUpdateParams: (patch: ParamPatch) => void
  onPickRefMaterial: (material: WorkspaceNode) => number | null
  onToggleSettings: () => void
  onOpenSpatialPaint: () => void
  onRun: () => void
  onCancel: () => void
}

/** 渲染单个多模态输入槽位（有上游连线时显示缩略图+名称，未连线时显示清晰虚线引导） */
function InputSlotCard({
  label,
  hint,
  node,
  accent,
  onClick,
  actionBadge,
}: {
  label: string
  hint: string
  node?: WorkflowNode
  accent?: string
  onClick?: () => void
  actionBadge?: string
}) {
  return (
    <div
      className={`slot-well ${node ? 'is-filled' : ''} ${onClick ? 'is-clickable' : ''}`}
      onClick={onClick}
      title={node ? `${label}：${node.title}` : `${label}（${hint}）`}
    >
      <div className="slot-well-thumb" style={!node && accent ? { color: accent } : undefined}>
        {node?.outputUrl && node.kind === 'IMAGE' ? (
          <img src={node.outputUrl} alt="" />
        ) : node?.outputUrl && node.kind === 'VIDEO' ? (
          <video src={node.outputUrl} muted playsInline preload="metadata" />
        ) : node?.kind === 'AUDIO' ? (
          <Music size={14} />
        ) : node?.kind === 'DOCUMENT' ? (
          <FileText size={14} />
        ) : node?.kind === '3D' ? (
          <Box size={14} />
        ) : (
          <span className="slot-plus">+</span>
        )}
      </div>
      <div className="slot-well-body">
        <span className="slot-well-label">{label}</span>
        <span className="slot-well-val">{node ? node.title : hint}</span>
      </div>
      {actionBadge && <span className="slot-action-tag">{actionBadge}</span>}
    </div>
  )
}

/** 粗略估算单行文本宽度（中文按全角，拉丁/数字按 0.56 倍字宽），用于给下拉浮层定宽 */
function estimateTextWidth(text: string, fontSize: number): number {
  let w = 0
  for (const ch of text) {
    w += /[\x00-\xff]/.test(ch) ? fontSize * 0.56 : fontSize
  }
  return Math.ceil(w)
}

/** 画幅比例可视化选择：按真实比例绘制取景框，比下拉文字更直观 */
function RatioPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const options = ['16:9', '9:16', '1:1', '21:9']
  const MAX_W = 30
  const MAX_H = 20
  return (
    <div className="np-field">
      <span className="np-label">画幅比例</span>
      <div className="np-ratio-row" role="radiogroup" aria-label="画幅比例">
        {options.map((opt) => {
          const [rw, rh] = opt.split(':').map(Number)
          const k = Math.min(MAX_W / rw, MAX_H / rh)
          const active = opt === value
          return (
            <button
              key={opt}
              type="button"
              role="radio"
              aria-checked={active}
              title={opt}
              className={`np-ratio-cell${active ? ' is-on' : ''}`}
              onClick={(e) => {
                e.stopPropagation()
                onChange(opt)
              }}
            >
              <span
                className="np-ratio-shape"
                style={{ width: Math.max(8, Math.round(rw * k)), height: Math.max(6, Math.round(rh * k)) }}
              />
              <span className="np-ratio-text">{opt}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** 整齐的属性下拉单元（标签在上、控件在下；下拉列表用自绘浮层，避免原生 select 的割裂样式） */
function PropSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: string
  options: Array<{ value: string; label: string }>
  onChange: (val: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [activeIdx, setActiveIdx] = useState(0)
  const [anchor, setAnchor] = useState<{ left: number; top: number; bottom: number; width: number } | null>(null)
  const btnRef = useRef<HTMLButtonElement>(null)

  const currentIdx = Math.max(0, options.findIndex((o) => o.value === value))
  const currentLabel = options[currentIdx]?.label || value
  const { width: vw, height: vh } = open ? getFixedViewport() : { width: 0, height: 0 }

  const measure = useCallback(() => {
    const r = btnRef.current?.getBoundingClientRect()
    if (!r) return false
    const z = getBodyZoom()
    setAnchor({
      left: r.left / z,
      top: r.top / z,
      bottom: r.bottom / z,
      width: Math.max(140, r.width / z),
    })
    return true
  }, [])

  // 展开时量一次锚点，滚动/缩放时跟随
  useLayoutEffect(() => {
    if (!open) return
    if (!measure()) return
    const onMove = () => measure()
    window.addEventListener('resize', onMove)
    window.addEventListener('scroll', onMove, true)
    return () => {
      window.removeEventListener('resize', onMove)
      window.removeEventListener('scroll', onMove, true)
    }
  }, [open, measure])

  const close = useCallback(() => setOpen(false), [])

  const commitPick = useCallback(
    (val: string) => {
      onChange(val)
      setOpen(false)
    },
    [onChange],
  )

  const openList = useCallback(() => {
    setActiveIdx(currentIdx)
    setOpen(true)
  }, [currentIdx])

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        openList()
      }
      return
    }
    if (e.key === 'Escape') {
      e.preventDefault()
      close()
      return
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActiveIdx((i) => Math.min(options.length - 1, i + 1))
      return
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActiveIdx((i) => Math.max(0, i - 1))
      return
    }
    if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault()
      const opt = options[activeIdx]
      if (opt) commitPick(opt.value)
      else close()
    }
  }

  const wfScale = useWorkflowStore((s) => s.wfCam.scale)
  const menuScale = Math.max(0.68, Math.min(1.06, Number((0.35 + wfScale * 0.65).toFixed(3))))

  const rowH = 30
  const listPadding = 8
  const listH = Math.min(options.length * rowH + listPadding, 244)
  // 宽度按最长选项估算（与触发器宽度取较大值）：三列网格里的触发器很窄，
  // 直接用触发器宽度会裁掉「1080P 全高清」这类长文案，且不同控件宽度不一致显得在跳
  const needW = options.reduce((m, o) => Math.max(m, estimateTextWidth(o.label, 11.5)), 0) + 34
  const visW = anchor ? Math.max(anchor.width, Math.min(240, needW)) : 160
  const boxW = Math.round(visW / menuScale)
  const openAbove = Boolean(anchor && anchor.bottom + 6 + listH * menuScale > vh - 10 && anchor.top > listH + 24)
  const listLeft = anchor ? Math.max(8, Math.min(anchor.left, vw - visW - 8)) : 8
  const listStyle: React.CSSProperties = openAbove
    ? {
        position: 'fixed',
        left: listLeft,
        bottom: Math.max(8, vh - (anchor?.top ?? 0) + 6),
        width: boxW,
        transform: `scale(${menuScale})`,
        transformOrigin: 'bottom left',
      }
    : {
        position: 'fixed',
        left: listLeft,
        top: anchor ? anchor.bottom + 6 : 60,
        width: boxW,
        transform: `scale(${menuScale})`,
        transformOrigin: 'top left',
      }

  return (
    <div className="np-field">
      <span className="np-label">{label}</span>
      <button
        ref={btnRef}
        type="button"
        className={`np-select-wrap np-select-btn${open ? ' is-open' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation()
          if (open) close()
          else openList()
        }}
        onKeyDown={handleKeyDown}
      >
        <span className="np-select-value">{currentLabel}</span>
        <ChevronDown size={12} className="np-select-caret" />
      </button>

      {open &&
        anchor &&
        createPortal(
          <div
            className="ws-v4-root"
            style={{ position: 'fixed', inset: 0, zIndex: 315 }}
            onMouseDown={(e) => {
              e.stopPropagation()
              const target = e.target as HTMLElement
              // 触发器自己负责开合，避免这里先关再被 onClick 重新打开
              if (btnRef.current?.contains(target)) return
              if (!target.closest('.np-dd-pop')) close()
            }}
            onMouseUp={(e) => e.stopPropagation()}
            onWheel={(e) => e.stopPropagation()}
          >
            <div className="np-dd-pop" style={listStyle} role="listbox">
              {options.map((opt, idx) => {
                const selected = opt.value === value
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    className={`np-dd-row${selected ? ' is-selected' : ''}${idx === activeIdx ? ' is-active' : ''}`}
                    onMouseEnter={() => setActiveIdx(idx)}
                    onMouseDown={(e) => {
                      e.preventDefault()
                      e.stopPropagation()
                      commitPick(opt.value)
                    }}
                  >
                    <span className="np-dd-text">{opt.label}</span>
                    {selected && <Check size={12} className="np-dd-check" />}
                  </button>
                )
              })}
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}

/** 整齐的开关单元（与下拉/滑块保持完全一致的顶部小标题 + 32px 控件高度） */
function PropToggle({
  label,
  checked,
  onChange,
  stateLabels,
}: {
  label: string
  checked: boolean
  onChange: (next: boolean) => void
  stateLabels?: [string, string]
}) {
  const [onText, offText] = stateLabels || ['已开启', '已关闭']
  return (
    <div className="np-field">
      <span className="np-label">{label}</span>
      <div className="np-toggle-cell" onClick={() => onChange(!checked)}>
        <span className={`np-toggle-state ${checked ? 'is-on' : ''}`}>
          {checked ? onText : offText}
        </span>
        <button
          type="button"
          className={`pika-toggle is-sm ${checked ? 'is-on' : ''}`}
          onClick={(e) => {
            e.stopPropagation()
            onChange(!checked)
          }}
        />
      </div>
    </div>
  )
}

/** 整齐的滑块单元 */
function PropSlider({
  label,
  value,
  min,
  max,
  step = 1,
  display,
  onChange,
}: {
  label: string
  value: number
  min: number
  max: number
  step?: number
  display: string
  onChange: (val: number) => void
}) {
  return (
    <div className="np-field">
      <div className="np-slider-head">
        <span className="np-label">{label}</span>
        <span className="np-slider-val tabular">{display}</span>
      </div>
      <input
        type="range"
        className="np-range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  )
}

/** 均分分段器（4 项以内严格等分，5 项及以上用柔和折行胶囊，避免网格空洞） */
function SegBar({
  value,
  options,
  onChange,
}: {
  value: string
  options: Array<{ id: string; label: string }>
  onChange: (id: string) => void
}) {
  if (options.length >= 5) {
    return (
      <div className="pika-seg-bar is-wrap">
        {options.map((opt) => (
          <button
            type="button"
            key={opt.id}
            className={`pika-seg-btn ${value === opt.id ? 'is-on' : ''}`}
            onClick={() => onChange(opt.id)}
          >
            {opt.label}
          </button>
        ))}
      </div>
    )
  }
  return (
    <div className="pika-seg-bar" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map((opt) => (
        <button
          type="button"
          key={opt.id}
          className={`pika-seg-btn ${value === opt.id ? 'is-on' : ''}`}
          onClick={() => onChange(opt.id)}
        >
          {opt.label}
        </button>
      ))}
    </div>
  )
}

/** 工具是否属于无提示词的纯参数/处理节点 */
const PROMPTLESS_TOOLS = new Set([
  'image.upscale',
  'image.matting',
  'image.control_map',
  'media.extract_frames',
  'image.crop',
  'video.enhance',
  'video.lipsync',
  'video.character_drive',
  'video.face_swap',
  'video.subtitle',
  'video.crop',
  'audio.process',
  'audio.asr',
])

export default function WorkflowToolNodeBody({
  node,
  isExpanded,
  inSources,
  backendModelIds,
  globalSpecInject,
  hasDownstream,
  onExpand,
  onUpdateParams,
  onPickRefMaterial,
  onToggleSettings,
  onOpenSpatialPaint,
  onRun,
  onCancel,
}: Props) {
  const params = node.params
  if (!params) return null

  const toolDef: AtomicToolDef | undefined = node.toolId ? findToolById(node.toolId) : undefined
  const toolId = toolDef?.id || node.toolId || 'image.generate'
  const models: ModelCatalogItem[] = getModelsForTool(toolId, backendModelIds)
  const currentModel = models.find((m) => m.id === params.model) || findModelCatalogItem(params.model)
  const isLocalUtility = toolDef?.tier === 'L0'
  const canRunBackend = Boolean(
    toolDef?.backendReady && (currentModel ? currentModel.backendReady !== false : true),
  )

  const extra = params.extra || {}
  const setExtra = (key: string, val: string | number | boolean) =>
    onUpdateParams({ extra: { ...extra, [key]: val } })

  const imgSources = inSources.filter((s) => s.kind === 'IMAGE' || s.kind === '3D')
  const vidSources = inSources.filter((s) => s.kind === 'VIDEO' || s.kind === 'EDIT')
  const audSources = inSources.filter((s) => s.kind === 'AUDIO')
  const docSources = inSources.filter((s) => s.kind === 'DOCUMENT')

  /* ---------- 1. 模态化媒体预览视口 ---------- */
  const renderPlaceholder = () => {
    if (node.kind === 'VIDEO') {
      return (
        <div className="krea-placeholder">
          <Video size={22} strokeWidth={1.6} style={{ color: MODALITY_COLOR.VIDEO }} />
          <span>视频结果将呈现在此</span>
          <span className="krea-ph-spec tabular">
            {params.ratio} · {params.resolution} · {params.durationSec || 5}s
          </span>
        </div>
      )
    }
    if (node.kind === '3D') {
      return (
        <div className="krea-placeholder">
          <Box size={22} strokeWidth={1.6} style={{ color: MODALITY_COLOR['3D'] }} />
          <span>3D 网格预览视口</span>
          <span className="krea-ph-spec tabular">
            {String(extra.format || 'GLB')} · {String(extra.polyTier || '标准 100K')}
          </span>
        </div>
      )
    }
    if (node.kind === 'AUDIO') {
      return (
        <div className="krea-placeholder">
          <div className="audio-wave-ph" aria-hidden="true">
            {[14, 24, 34, 20, 38, 28, 16, 30, 22, 12].map((h, i) => (
              <span key={i} style={{ height: h }} />
            ))}
          </div>
          <span>音频波形将呈现在此</span>
        </div>
      )
    }
    if (node.kind === 'DOCUMENT') {
      return (
        <div className="krea-placeholder is-doc">
          <div className="doc-lines-ph" aria-hidden="true">
            <span style={{ width: '68%' }} />
            <span style={{ width: '92%' }} />
            <span style={{ width: '80%' }} />
            <span style={{ width: '54%' }} />
          </div>
          <span>文本 / 结构化结果将呈现在此</span>
        </div>
      )
    }
    return (
      <div className="krea-placeholder">
        <ImageIcon size={22} strokeWidth={1.6} style={{ color: MODALITY_COLOR.IMAGE }} />
        <span>画面结果将呈现在此</span>
        <span className="krea-ph-spec tabular">
          {params.ratio} · {params.resolution}
        </span>
      </div>
    )
  }

  /* ---------- 2. 收起态摘要 ---------- */
  const compactSummary = (() => {
    if (toolId === 'video.generate') return `${params.ratio} · ${params.resolution} · ${params.durationSec || 5}s`
    if (toolId === 'image.generate' || toolId === 'image.edit') return `${params.ratio} · ${params.resolution}`
    if (toolId === 'media.extract_frames') return params.subMode || '首帧'
    if (toolId === 'threed.generate') return `${String(extra.format || 'GLB')} · ${params.subMode || '图生 3D'}`
    if (toolId === 'audio.tts') return `${String(extra.voice || '默认旁白')} · ${Number(extra.speed || 1).toFixed(1)}x`
    if (toolId === 'audio.music' || toolId === 'audio.sfx') return `${params.durationSec || 30}s`
    if (params.subMode) return params.subMode
    return params.resolution || '参数已就绪'
  })()

  /* ---------- 3. 必需输入槽位（参考类输入已收进提示词输入框，用 @图N 标记引用） ---------- */
  const renderMultimodalSlots = () => {
    switch (toolId) {
      case 'video.generate':
      case 'image.generate':
      case 'threed.generate':
      case 'audio.tts':
      case 'audio.music':
      case 'audio.sfx':
      case 'text.llm':
        return null

      case 'image.edit':
        return (
          <div className="np-section">
            <div className="slot-grid-2">
              <InputSlotCard
                label="待编辑底图"
                hint="连入源图像"
                node={imgSources[0]}
                accent={MODALITY_COLOR.IMAGE}
              />
              <InputSlotCard
                label="空间涂抹蒙版"
                hint="点击绘制 Mask"
                accent={MODALITY_COLOR.IMAGE}
                onClick={onOpenSpatialPaint}
                actionBadge="绘制"
              />
            </div>
          </div>
        )

      case 'video.edit':
        return (
          <div className="np-section">
            <div className="slot-grid-2">
              <InputSlotCard
                label="源视频片段"
                hint="连入源视频"
                node={vidSources[0]}
                accent={MODALITY_COLOR.VIDEO}
              />
              <InputSlotCard
                label="区域蒙版 / 选区"
                hint="点击涂抹区域"
                accent={MODALITY_COLOR.VIDEO}
                onClick={onOpenSpatialPaint}
                actionBadge="绘制"
              />
            </div>
          </div>
        )

      case 'video.lipsync':
        return (
          <div className="np-section">
            <div className="slot-grid-2">
              <InputSlotCard
                label="人物视频"
                hint="连入说话镜头"
                node={vidSources[0]}
                accent={MODALITY_COLOR.VIDEO}
              />
              <InputSlotCard
                label="驱动音轨"
                hint="连入配音/对白"
                node={audSources[0]}
                accent={MODALITY_COLOR.AUDIO}
              />
            </div>
          </div>
        )

      case 'video.character_drive':
        return (
          <div className="np-section">
            <InputSlotCard
              label="表演驱动视频"
              hint="连入动作参考"
              node={vidSources[0]}
              accent={MODALITY_COLOR.VIDEO}
            />
          </div>
        )

      case 'video.face_swap':
        return (
          <div className="np-section">
            <div className="slot-grid-2">
              <InputSlotCard
                label="目标视频"
                hint="连入被替换视频"
                node={vidSources[0]}
                accent={MODALITY_COLOR.VIDEO}
              />
              <InputSlotCard
                label="人脸参考图"
                hint="连入清晰正脸"
                node={imgSources[0]}
                accent={MODALITY_COLOR.IMAGE}
              />
            </div>
          </div>
        )

      case 'video.subtitle':
        return (
          <div className="np-section">
            <div className="slot-grid-2">
              <InputSlotCard
                label="源视频"
                hint="连入视频"
                node={vidSources[0]}
                accent={MODALITY_COLOR.VIDEO}
              />
              <InputSlotCard
                label="字幕文档"
                hint="连入 SRT/文本"
                node={docSources[0]}
                accent={MODALITY_COLOR.DOCUMENT}
              />
            </div>
          </div>
        )

      default:
        return (
          <div className="np-section">
            <InputSlotCard
              label="输入源素材"
              hint={`从左侧端口连入${toolDef?.slots[0] || '源素材'}`}
              node={inSources[0]}
              accent={MODALITY_COLOR[node.kind]}
            />
          </div>
        )
    }
  }

  /* ---------- 4. 分品类整齐参数网格（严格 2 列对齐） ---------- */
  const renderToolSpecificParams = () => {
    switch (toolId) {
      case 'image.generate':
        return (
          <div className="np-grid-2">
            <PropSelect
              label="画幅比例"
              value={params.ratio || '16:9'}
              options={[
                { value: 'auto', label: '自动' },
                { value: '16:9', label: '16:9 横屏' },
                { value: '9:16', label: '9:16 竖屏' },
                { value: '1:1', label: '1:1 方形' },
                { value: '4:3', label: '4:3 影视' },
                { value: '3:4', label: '3:4 竖版' },
                { value: '21:9', label: '21:9 电影' },
              ]}
              onChange={(v) => onUpdateParams({ ratio: v })}
            />
            <PropSelect
              label="分辨率"
              value={params.resolution || '2K'}
              options={[
                { value: '1K', label: '1K 标准' },
                { value: '2K', label: '2K 高清' },
                { value: '4K', label: '4K 超清' },
              ]}
              onChange={(v) => onUpdateParams({ resolution: v })}
            />
            <PropSelect
              label="生成张数"
              value={String(extra.count || 1)}
              options={[
                { value: '1', label: '1 张' },
                { value: '2', label: '2 张' },
                { value: '4', label: '4 张' },
              ]}
              onChange={(v) => setExtra('count', Number(v))}
            />
            <PropSlider
              label={imgSources.length > 0 ? '参考图权重' : '提示词引导'}
              value={Number(extra.strength ?? 75)}
              min={10}
              max={100}
              step={5}
              display={`${Number(extra.strength ?? 75)}%`}
              onChange={(v) => setExtra('strength', v)}
            />
          </div>
        )

      case 'image.edit':
        return (
          <div className="np-section">
            <SegBar
              value={params.subMode || '涂抹重绘'}
              options={[
                { id: '涂抹重绘', label: '涂抹重绘' },
                { id: '擦除去物', label: '擦除去物' },
                { id: 'AI 重打光', label: 'AI 重打光' },
                { id: '智能扩图', label: '智能扩图' },
              ]}
              onChange={(v) => onUpdateParams({ subMode: v })}
            />
            <div className="np-grid-2">
              <PropSelect
                label="输出画幅"
                value={params.ratio || '16:9'}
                options={[
                  { value: 'original', label: '跟随底图' },
                  { value: '16:9', label: '16:9' },
                  { value: '9:16', label: '9:16' },
                  { value: '1:1', label: '1:1' },
                ]}
                onChange={(v) => onUpdateParams({ ratio: v })}
              />
              <PropSlider
                label="重绘幅度"
                value={Number(extra.denoise ?? 70)}
                min={20}
                max={100}
                step={5}
                display={`${Number(extra.denoise ?? 70)}%`}
                onChange={(v) => setExtra('denoise', v)}
              />
            </div>
          </div>
        )

      case 'image.upscale':
        return (
          <div className="np-section">
            <SegBar
              value={params.subMode || '2x 超分'}
              options={[
                { id: '2x 超分', label: '2x 超分' },
                { id: '4x 精修', label: '4x 精修' },
                { id: '去噪修复', label: '去噪修复' },
              ]}
              onChange={(v) => onUpdateParams({ subMode: v })}
            />
            <div className="np-grid-2">
              <PropSlider
                label="细节重塑强度"
                value={Number(extra.creativity ?? 35)}
                min={0}
                max={100}
                step={5}
                display={`${Number(extra.creativity ?? 35)}%`}
                onChange={(v) => setExtra('creativity', v)}
              />
              <PropToggle
                label="人像面部精修"
                checked={Boolean(extra.faceEnhance ?? true)}
                onChange={(v) => setExtra('faceEnhance', v)}
              />
            </div>
          </div>
        )

      case 'image.matting':
        return (
          <div className="np-section">
            <SegBar
              value={params.subMode || '主体去背'}
              options={[
                { id: '主体去背', label: '主体去背' },
                { id: '人像发丝', label: '人像发丝' },
                { id: 'Alpha 蒙版', label: 'Alpha 蒙版' },
              ]}
              onChange={(v) => onUpdateParams({ subMode: v })}
            />
            <div className="np-grid-2">
              <PropSelect
                label="输出格式"
                value={String(extra.format || 'PNG 透明')}
                options={[
                  { value: 'PNG 透明', label: 'PNG 透明底' },
                  { value: '黑白 Mask', label: '黑白蒙版' },
                ]}
                onChange={(v) => setExtra('format', v)}
              />
              <PropToggle
                label="边缘柔和羽化"
                checked={Boolean(extra.feather ?? true)}
                onChange={(v) => setExtra('feather', v)}
              />
            </div>
          </div>
        )

      case 'image.control_map':
        return (
          <div className="np-section">
            <SegBar
              value={params.subMode || '深度图'}
              options={[
                { id: '深度图', label: '深度图' },
                { id: '线稿', label: '线稿' },
                { id: '骨骼姿态', label: '骨骼姿态' },
                { id: '法线', label: '法线' },
              ]}
              onChange={(v) => onUpdateParams({ subMode: v })}
            />
            <div className="np-grid-2">
              <PropSelect
                label="提取精度"
                value={params.resolution || '2K'}
                options={[
                  { value: '1K', label: '1024px 极速' },
                  { value: '2K', label: '2048px 高精' },
                ]}
                onChange={(v) => onUpdateParams({ resolution: v })}
              />
              <PropToggle
                label="反相输出"
                checked={Boolean(extra.invert ?? false)}
                onChange={(v) => setExtra('invert', v)}
              />
            </div>
          </div>
        )

      case 'media.extract_frames':
        return (
          <div className="np-section">
            <SegBar
              value={params.subMode || '首帧'}
              options={[
                { id: '首帧', label: '提取首帧' },
                { id: '尾帧', label: '提取尾帧' },
                { id: '等间隔关键帧', label: '关键帧序列' },
              ]}
              onChange={(v) => onUpdateParams({ subMode: v })}
            />
            <div className="np-grid-2">
              <PropSelect
                label="导出格式"
                value={String(extra.format || 'PNG')}
                options={[
                  { value: 'PNG', label: 'PNG 无损' },
                  { value: 'JPG', label: 'JPG 轻量' },
                ]}
                onChange={(v) => setExtra('format', v)}
              />
              {params.subMode === '等间隔关键帧' ? (
                <PropSelect
                  label="抽帧间隔"
                  value={String(extra.intervalSec || '1')}
                  options={[
                    { value: '0.5', label: '每 0.5 秒' },
                    { value: '1', label: '每 1 秒' },
                    { value: '2', label: '每 2 秒' },
                  ]}
                  onChange={(v) => setExtra('intervalSec', v)}
                />
              ) : (
                <div className="np-field">
                  <span className="np-label">处理方式</span>
                  <div className="np-info-cell">
                    <span className="np-static-val">本地零成本直抽</span>
                  </div>
                </div>
              )}
            </div>
          </div>
        )

      case 'image.crop':
        return (
          <div className="np-section">
            <SegBar
              value={params.ratio || '16:9'}
              options={[
                { id: '16:9', label: '16:9' },
                { id: '9:16', label: '9:16' },
                { id: '1:1', label: '1:1' },
                { id: '4:3', label: '4:3' },
              ]}
              onChange={(v) => onUpdateParams({ ratio: v })}
            />
            <div className="np-grid-2">
              <PropSelect
                label="构图裁切策略"
                value={String(extra.strategy || 'center')}
                options={[
                  { value: 'center', label: '画面居中' },
                  { value: 'smart', label: '智能主体居中' },
                ]}
                onChange={(v) => setExtra('strategy', v)}
              />
              <PropSelect
                label="输出格式"
                value={String(extra.format || 'PNG')}
                options={[
                  { value: 'PNG', label: 'PNG' },
                  { value: 'WebP', label: 'WebP' },
                ]}
                onChange={(v) => setExtra('format', v)}
              />
            </div>
          </div>
        )

      case 'video.generate':
        return (
          <div className="np-section">
            <RatioPicker value={params.ratio || '16:9'} onChange={(v) => onUpdateParams({ ratio: v })} />
            <div className="np-grid-3">
              <PropSelect
                label="清晰度"
                value={params.resolution || '768P'}
                options={[
                  { value: '480P', label: '480P 极速' },
                  { value: '768P', label: '768P 高清' },
                  { value: '1080P', label: '1080P 全高清' },
                ]}
                onChange={(v) => onUpdateParams({ resolution: v })}
              />
              <PropSelect
                label="视频时长"
                value={String(params.durationSec || 5)}
                options={[
                  { value: '4', label: '4 秒' },
                  { value: '5', label: '5 秒' },
                  { value: '6', label: '6 秒' },
                  { value: '8', label: '8 秒' },
                  { value: '10', label: '10 秒' },
                ]}
                onChange={(v) => onUpdateParams({ durationSec: Number(v) })}
              />
              <PropToggle
                label="同步音频"
                checked={Boolean(params.audioOn ?? true)}
                onChange={(v) => onUpdateParams({ audioOn: v })}
                stateLabels={['有声', '无声']}
              />
            </div>
          </div>
        )

      case 'video.edit':
        return (
          <div className="np-section">
            <SegBar
              value={params.subMode || '局部增删改'}
              options={[
                { id: '局部增删改', label: '局部增删改' },
                { id: '全片风格重绘', label: '风格重绘' },
                { id: '运镜重定向', label: '运镜重定向' },
              ]}
              onChange={(v) => onUpdateParams({ subMode: v })}
            />
            <div className="np-grid-2">
              <PropSlider
                label="重绘幅度"
                value={Number(extra.strength ?? 65)}
                min={20}
                max={100}
                step={5}
                display={`${Number(extra.strength ?? 65)}%`}
                onChange={(v) => setExtra('strength', v)}
              />
              <PropToggle
                label="保留原始音轨"
                checked={Boolean(extra.keepAudio ?? true)}
                onChange={(v) => setExtra('keepAudio', v)}
              />
            </div>
          </div>
        )

      case 'video.enhance':
        return (
          <div className="np-section">
            <SegBar
              value={params.subMode || '2x 超分'}
              options={[
                { id: '2x 超分', label: '2x 超分' },
                { id: '4x 超分', label: '4x 超分' },
                { id: '补帧 60fps', label: '补帧 60fps' },
                { id: '超分 + 补帧', label: '超分+补帧' },
              ]}
              onChange={(v) => onUpdateParams({ subMode: v })}
            />
            <div className="np-grid-2">
              <PropSelect
                label="目标帧率"
                value={String(extra.fps || '60')}
                options={[
                  { value: '30', label: '30 fps' },
                  { value: '60', label: '60 fps 丝滑' },
                ]}
                onChange={(v) => setExtra('fps', v)}
              />
              <PropToggle
                label="去闪烁防抖"
                checked={Boolean(extra.deflicker ?? true)}
                onChange={(v) => setExtra('deflicker', v)}
              />
            </div>
          </div>
        )

      case 'video.lipsync':
        return (
          <div className="np-section">
            <SegBar
              value={params.subMode || '对白口型'}
              options={[
                { id: '对白口型', label: '对白口型' },
                { id: '旁白配音', label: '旁白配音' },
              ]}
              onChange={(v) => onUpdateParams({ subMode: v })}
            />
            <div className="np-grid-2">
              <PropSlider
                label="表情同步强度"
                value={Number(extra.syncStrength ?? 80)}
                min={30}
                max={100}
                step={5}
                display={`${Number(extra.syncStrength ?? 80)}%`}
                onChange={(v) => setExtra('syncStrength', v)}
              />
              <PropToggle
                label="唇齿高清增强"
                checked={Boolean(extra.mouthHd ?? true)}
                onChange={(v) => setExtra('mouthHd', v)}
              />
            </div>
          </div>
        )

      case 'video.character_drive':
        return (
          <div className="np-section">
            <SegBar
              value={params.subMode || '动作迁移'}
              options={[
                { id: '动作迁移', label: '动作迁移' },
                { id: '场景内角色替换', label: '场景内角色替换' },
              ]}
              onChange={(v) => onUpdateParams({ subMode: v })}
            />
            <div className="np-grid-2">
              <PropSlider
                label="姿态跟随度"
                value={Number(extra.poseWeight ?? 85)}
                min={30}
                max={100}
                step={5}
                display={`${Number(extra.poseWeight ?? 85)}%`}
                onChange={(v) => setExtra('poseWeight', v)}
              />
              <PropToggle
                label="继承原片光影"
                checked={Boolean(extra.relight ?? true)}
                onChange={(v) => setExtra('relight', v)}
              />
            </div>
          </div>
        )

      case 'video.face_swap':
        return (
          <div className="np-section">
            <SegBar
              value={params.subMode || '单人换脸'}
              options={[
                { id: '单人换脸', label: '单人换脸' },
                { id: '保留光影增强', label: '光影增强融合' },
              ]}
              onChange={(v) => onUpdateParams({ subMode: v })}
            />
            <div className="np-grid-2">
              <PropSlider
                label="身份相似度"
                value={Number(extra.faceWeight ?? 90)}
                min={40}
                max={100}
                step={5}
                display={`${Number(extra.faceWeight ?? 90)}%`}
                onChange={(v) => setExtra('faceWeight', v)}
              />
              <PropToggle
                label="保留微表情"
                checked={Boolean(extra.keepExpr ?? true)}
                onChange={(v) => setExtra('keepExpr', v)}
              />
            </div>
          </div>
        )

      case 'video.subtitle':
        return (
          <div className="np-section">
            <SegBar
              value={params.subMode || '中文字幕'}
              options={[
                { id: '中文字幕', label: '中文字幕' },
                { id: '双语字幕', label: '中英双语' },
              ]}
              onChange={(v) => onUpdateParams({ subMode: v })}
            />
            <div className="np-grid-2">
              <PropSelect
                label="字幕样式"
                value={String(extra.style || 'cinema')}
                options={[
                  { value: 'cinema', label: '电影白字细影' },
                  { value: 'bar', label: '半透黑底条' },
                  { value: 'bold', label: '短剧粗描边' },
                ]}
                onChange={(v) => setExtra('style', v)}
              />
              <PropSelect
                label="排版位置"
                value={String(extra.pos || 'bottom')}
                options={[
                  { value: 'bottom', label: '底部安全区' },
                  { value: 'lower3', label: '画面下三分线' },
                ]}
                onChange={(v) => setExtra('pos', v)}
              />
            </div>
          </div>
        )

      case 'video.crop':
        return (
          <div className="np-section">
            <SegBar
              value={params.ratio || '9:16'}
              options={[
                { id: '9:16', label: '9:16 竖屏' },
                { id: '16:9', label: '16:9 横屏' },
                { id: '1:1', label: '1:1 方形' },
              ]}
              onChange={(v) => onUpdateParams({ ratio: v })}
            />
            <div className="np-grid-2">
              <PropSelect
                label="重构策略"
                value={String(extra.track || 'subject')}
                options={[
                  { value: 'subject', label: 'AI 主体追踪' },
                  { value: 'center', label: '固定居中裁切' },
                ]}
                onChange={(v) => setExtra('track', v)}
              />
              <PropSelect
                label="边缘补齐"
                value={String(extra.pad || 'none')}
                options={[
                  { value: 'none', label: '直接裁切' },
                  { value: 'blur', label: '高斯模糊背景' },
                ]}
                onChange={(v) => setExtra('pad', v)}
              />
            </div>
          </div>
        )

      case 'threed.generate':
        return (
          <div className="np-section">
            <SegBar
              value={params.subMode || '图生 3D'}
              options={[
                { id: '图生 3D', label: '图生 3D' },
                { id: '文生 3D', label: '文生 3D' },
                { id: '高精度网格', label: '高精度网格' },
              ]}
              onChange={(v) => onUpdateParams({ subMode: v })}
            />
            <div className="np-grid-2">
              <PropSelect
                label="导出格式"
                value={String(extra.format || 'GLB')}
                options={[
                  { value: 'GLB', label: 'GLB（通用）' },
                  { value: 'OBJ', label: 'OBJ' },
                  { value: 'FBX', label: 'FBX（骨骼）' },
                ]}
                onChange={(v) => setExtra('format', v)}
              />
              <PropSelect
                label="网格面数"
                value={String(extra.polyTier || '标准 100K')}
                options={[
                  { value: '低模 30K', label: '低模 30K' },
                  { value: '标准 100K', label: '标准 100K' },
                  { value: '影视 300K', label: '影视 300K' },
                ]}
                onChange={(v) => setExtra('polyTier', v)}
              />
            </div>
            <PropToggle
              label="生成 4K PBR 材质贴图"
              checked={Boolean(extra.pbr ?? true)}
              onChange={(v) => setExtra('pbr', v)}
            />
          </div>
        )

      case 'audio.tts':
        return (
          <div className="np-grid-2">
            <PropSelect
              label="角色音色"
              value={String(extra.voice || '默认旁白')}
              options={[
                { value: '默认旁白', label: '沉稳旁白' },
                { value: '青年男声', label: '青年男声' },
                { value: '温柔女声', label: '温柔女声' },
                { value: '磁性大叔', label: '磁性大叔' },
                { value: '参考克隆', label: '使用克隆样本' },
              ]}
              onChange={(v) => setExtra('voice', v)}
            />
            <PropSelect
              label="情绪基调"
              value={String(extra.emotion || '自然')}
              options={[
                { value: '自然', label: '自然平实' },
                { value: '悬疑', label: '低沉悬疑' },
                { value: '激昂', label: '高燃激昂' },
                { value: '温情', label: '轻柔温情' },
              ]}
              onChange={(v) => setExtra('emotion', v)}
            />
            <PropSlider
              label="语速倍率"
              value={Number(extra.speed ?? 1.0)}
              min={0.7}
              max={1.5}
              step={0.1}
              display={`${Number(extra.speed ?? 1.0).toFixed(1)}x`}
              onChange={(v) => setExtra('speed', v)}
            />
            <PropSelect
              label="采样率"
              value={String(extra.sampleRate || '48kHz')}
              options={[
                { value: '24kHz', label: '24 kHz' },
                { value: '48kHz', label: '48 kHz 影视' },
              ]}
              onChange={(v) => setExtra('sampleRate', v)}
            />
          </div>
        )

      case 'audio.music':
        return (
          <div className="np-grid-2">
            <PropSelect
              label="曲目时长"
              value={String(params.durationSec || 30)}
              options={[
                { value: '15', label: '15 秒片段' },
                { value: '30', label: '30 秒配乐' },
                { value: '60', label: '60 秒主题' },
                { value: '120', label: '120 秒完整' },
              ]}
              onChange={(v) => onUpdateParams({ durationSec: Number(v) })}
            />
            <PropSelect
              label="节奏 BPM"
              value={String(extra.bpm || 'auto')}
              options={[
                { value: 'auto', label: '自动匹配' },
                { value: '75', label: '舒缓 75 BPM' },
                { value: '110', label: '中速 110 BPM' },
                { value: '140', label: '紧迫 140 BPM' },
              ]}
              onChange={(v) => setExtra('bpm', v)}
            />
            <PropToggle
              label="音频模式"
              stateLabels={['纯器乐', '含人声']}
              checked={Boolean(extra.instrumental ?? true)}
              onChange={(v) => setExtra('instrumental', v)}
            />
            <PropSelect
              label="导出格式"
              value={String(extra.format || 'WAV')}
              options={[
                { value: 'WAV', label: 'WAV 母带' },
                { value: 'MP3', label: 'MP3 320k' },
              ]}
              onChange={(v) => setExtra('format', v)}
            />
          </div>
        )

      case 'audio.sfx':
        return (
          <div className="np-grid-2">
            <PropSelect
              label="音效时长"
              value={String(params.durationSec || 5)}
              options={[
                { value: '3', label: '3 秒' },
                { value: '5', label: '5 秒' },
                { value: '10', label: '10 秒' },
                { value: '0', label: '自动对齐视频' },
              ]}
              onChange={(v) => onUpdateParams({ durationSec: Number(v) })}
            />
            <PropSelect
              label="候选变体"
              value={String(extra.count || 2)}
              options={[
                { value: '1', label: '1 条' },
                { value: '2', label: '2 条' },
                { value: '4', label: '4 条' },
              ]}
              onChange={(v) => setExtra('count', Number(v))}
            />
          </div>
        )

      case 'audio.process':
        return (
          <div className="np-section">
            <SegBar
              value={params.subMode || '智能降噪'}
              options={[
                { id: '智能降噪', label: '智能降噪' },
                { id: '人声伴奏分离', label: '人声分离' },
                { id: '响度标准化', label: '响度标准' },
                { id: '时长对齐', label: '时长对齐' },
              ]}
              onChange={(v) => onUpdateParams({ subMode: v })}
            />
            <div className="np-grid-2">
              <PropSelect
                label="目标响度"
                value={String(extra.lufs || '-14 LUFS')}
                options={[
                  { value: '-14 LUFS', label: '-14 LUFS（流媒体）' },
                  { value: '-16 LUFS', label: '-16 LUFS（播客）' },
                  { value: '-23 LUFS', label: '-23 LUFS（广电）' },
                ]}
                onChange={(v) => setExtra('lufs', v)}
              />
              <PropSelect
                label="输出格式"
                value={String(extra.format || 'WAV')}
                options={[
                  { value: 'WAV', label: 'WAV 无损' },
                  { value: 'MP3', label: 'MP3 320k' },
                ]}
                onChange={(v) => setExtra('format', v)}
              />
            </div>
          </div>
        )

      case 'text.llm':
        return (
          <div className="np-section">
            <SegBar
              value={params.subMode || '自由指令'}
              options={[
                { id: '自由指令', label: '自由指令' },
                { id: '反推提示词', label: '反推提示词' },
                { id: '拆解分镜', label: '拆解分镜' },
                { id: '翻译润色', label: '翻译润色' },
                { id: '一致性核查', label: '一致性核查' },
              ]}
              onChange={(v) => onUpdateParams({ subMode: v })}
            />
            <div className="np-grid-2">
              <PropSelect
                label="输出格式"
                value={String(extra.outFmt || 'markdown')}
                options={[
                  { value: 'markdown', label: 'Markdown 文档' },
                  { value: 'prompt', label: '纯提示词文本' },
                  { value: 'json', label: '结构化 JSON' },
                ]}
                onChange={(v) => setExtra('outFmt', v)}
              />
              <PropSelect
                label="推理深度"
                value={String(extra.depth || 'standard')}
                options={[
                  { value: 'fast', label: '极速直出' },
                  { value: 'standard', label: '标准创作' },
                  { value: 'deep', label: '深度推理' },
                ]}
                onChange={(v) => setExtra('depth', v)}
              />
            </div>
          </div>
        )

      case 'audio.asr':
        return (
          <div className="np-section">
            <SegBar
              value={params.subMode || '带时间码字幕'}
              options={[
                { id: '带时间码字幕', label: '时间码字幕' },
                { id: '纯文本逐字稿', label: '纯逐字稿' },
                { id: '双语转录', label: '双语转录' },
              ]}
              onChange={(v) => onUpdateParams({ subMode: v })}
            />
            <div className="np-grid-2">
              <PropSelect
                label="源语种"
                value={String(extra.lang || 'auto')}
                options={[
                  { value: 'auto', label: '自动检测' },
                  { value: 'zh', label: '中文' },
                  { value: 'en', label: '英文' },
                  { value: 'ja', label: '日文' },
                ]}
                onChange={(v) => setExtra('lang', v)}
              />
              <PropToggle
                label="区分说话人"
                checked={Boolean(extra.diarize ?? true)}
                onChange={(v) => setExtra('diarize', v)}
              />
            </div>
          </div>
        )

      default:
        return null
    }
  }

  const showPromptBox = !PROMPTLESS_TOOLS.has(toolId)

  return (
    <>
      {/* 顶部结果预览视口 */}
      <div className="krea-viewport">
        {node.status === 'running' ? (
          <div className="krea-running">
            <div className="krea-running-head">
              <ModelBrandIcon vendor={currentModel?.vendor} modelId={params.model} size={16} />
              <span>生成中 · {currentModel?.shortName || params.model}</span>
              <span className="krea-running-pct tabular">{Math.round(node.progress || 30)}%</span>
            </div>
            <div className="krea-prog-bar">
              <div className="krea-prog-fill" style={{ width: `${Math.max(8, Math.min(100, node.progress || 30))}%` }} />
            </div>
            <button
              type="button"
              className="pill-btn"
              style={{ height: 26, fontSize: 11 }}
              onClick={(e) => {
                e.stopPropagation()
                onCancel()
              }}
            >
              取消
            </button>
          </div>
        ) : node.status === 'error' ? (
          <div className="krea-error-box">
            <strong style={{ fontSize: 12 }}>生成失败</strong>
            <span style={{ fontSize: 11, opacity: 0.88, maxWidth: 230, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {node.errorMsg || '请检查配置或切换模型重试'}
            </span>
            <button
              type="button"
              className="dark-cta"
              style={{ height: 27, fontSize: 11 }}
              onClick={(e) => {
                e.stopPropagation()
                onRun()
              }}
            >
              重试运行
            </button>
          </div>
        ) : node.status === 'done' && node.outputUrl ? (
          <>
            {node.kind === 'VIDEO' ? (
              <video src={node.outputUrl} controls playsInline onClick={(e) => e.stopPropagation()} />
            ) : (
              <img src={node.outputUrl} alt={node.title} />
            )}
            {node.savedInLib && <span className="vp-bottom-tag">已存素材</span>}
          </>
        ) : (
          renderPlaceholder()
        )}
      </div>

      {/* 收起态：带模型品牌图标的精致单行摘要条 */}
      {!isExpanded ? (
        <div
          className="krea-compact-bar"
          onClick={(e) => {
            e.stopPropagation()
            onExpand()
          }}
        >
          <span className="kcb-left">
            <ModelBrandIcon vendor={currentModel?.vendor} modelId={params.model} size={16} />
            <span className="kcb-model">{currentModel?.shortName || params.model}</span>
            <span className="kcb-dot">·</span>
            <span className="kcb-spec tabular">{compactSummary}</span>
          </span>
          <span className="kcb-action">调参 <ChevronDown size={11} /></span>
        </div>
      ) : (
        /* 展开态：Krea × Luma 分区结构化参数卡 */
        <div className="krea-params" onClick={(e) => e.stopPropagation()}>
          {/* Zone A: 模型选择器（内置品牌图标 + 悬停 Krea 模型简介卡） */}
          {!isLocalUtility && models.length > 0 && (
            <ModelPickerPopover
              value={params.model}
              models={models}
              onSelect={(m) =>
                onUpdateParams({
                  model: m.id,
                  cost: m.cost,
                })
              }
            />
          )}

          {/* Zone B: 多模态输入槽位（自动回显上游连线缩略图） */}
          {renderMultimodalSlots()}

          {/* Zone C: 提示词 / 台本 / 指令输入（仅适用工具展示） */}
          {showPromptBox && (
            <div className="krea-prompt-box">
              {node.spatial && (
                <div className="krea-prompt-head">
                  <button
                    type="button"
                    className="krea-inline-btn"
                    onClick={onOpenSpatialPaint}
                  >
                    <Brush size={11} />
                    <span>空间涂抹</span>
                  </button>
                </div>
              )}
              <ToolNodeComposer
                value={params.prompt || ''}
                placeholder="输入你的提示词"
                refs={params.refs || []}
                skills={params.skills || []}
                upstreams={inSources}
                onChange={(next) => onUpdateParams({ prompt: next })}
                onSkillsChange={(next) => onUpdateParams({ skills: next })}
                onPickMaterial={onPickRefMaterial}
              />
            </div>
          )}

          {/* Zone D: 工具专属整齐参数网格 */}
          {renderToolSpecificParams()}

          {/* Zone E: 高级参数折叠抽屉（Seed 随机种子 + 全局规范继承） */}
          {!isLocalUtility && (
            <div className="krea-settings-acc">
              <button type="button" className="krea-settings-head" onClick={onToggleSettings}>
                <span>
                  <strong>高级设置</strong>
                  <span>Seed · 全局规范</span>
                </span>
                <ChevronDown
                  size={13}
                  style={{
                    transform: node.settingsOpen ? 'rotate(180deg)' : 'none',
                    transition: 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)',
                  }}
                />
              </button>
              {node.settingsOpen && (
                <div className="krea-settings-body">
                  <div className="np-adv-row">
                    <span className="np-label">随机种子 Seed</span>
                    <div className="np-seed-wrap">
                      <input
                        type="text"
                        value={params.seed || 'Auto'}
                        onChange={(e) => onUpdateParams({ seed: e.target.value })}
                      />
                      <button
                        type="button"
                        className="np-seed-dice"
                        title="随机生成 Seed"
                        onClick={() =>
                          onUpdateParams({
                            seed: String(Math.floor(100000 + Math.random() * 899999)),
                          })
                        }
                      >
                        <Dices size={12} />
                      </button>
                    </div>
                  </div>
                  <div className="np-adv-row">
                    <span className="np-label">AGENTS.md 全局规范</span>
                    <span className={`np-spec-pill ${globalSpecInject ? 'is-on' : ''}`}>
                      <Sparkles size={10.5} />
                      <span>{globalSpecInject ? '已自动注入' : '已暂停'}</span>
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 底部执行栏 */}
          <div className="krea-foot">
            <span className="krea-foot-hint">
              {!canRunBackend
                ? '待接入后端执行（可先编排参数）'
                : node.status === 'done'
                  ? node.savedInLib || hasDownstream
                    ? '重做将建议新建分支'
                    : '原位覆盖当前结果'
                  : '参数就绪，可运行'}
            </span>
            <button
              type="button"
              className={canRunBackend ? 'dark-cta' : 'pill-btn is-soft'}
              style={{ height: 31, padding: '0 14px', fontSize: 12 }}
              disabled={node.status === 'running'}
              onClick={onRun}
            >
              {!canRunBackend ? (
                '待接入'
              ) : (
                <>
                  {node.status === 'done' ? '重新运行' : '运行节点'} · ⚡{params.cost}
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </>
  )
}
