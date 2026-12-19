import React, { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown } from 'lucide-react'
import {
  ModelBrandIcon,
  findModelCatalogItem,
  type ModelCatalogItem,
} from './modelCatalog'
import ModelSpecCard from './ModelSpecCard'
import { getBodyZoom, getFixedViewport } from './menuPosition'
import { nodePopover } from './nodePopovers'
import { useWorkflowStore } from './workflowStore'

/**
 * 画布工具节点内嵌模型选择器（Krea × Luma 风格）：
 * - 触发条展示当前模型品牌图标 + 名称 + 预计耗时/积分 + 接入状态
 * - 点击弹出固定定位的模型选择清单（Portal 渲染，不被画布 transform 裁切）
 * - 悬停清单项时在侧边平滑浮现 Krea 风格模型简介卡片
 */
export default function ModelPickerPopover({
  value,
  models,
  onSelect,
}: {
  value: string
  models: ModelCatalogItem[]
  onSelect: (model: ModelCatalogItem) => void
}) {
  const wfScale = useWorkflowStore((s) => s.wfCam.scale)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [hoveredId, setHoveredId] = useState<string | null>(null)
  const [anchorRect, setAnchorRect] = useState<{ left: number; top: number; width: number; bottom: number } | null>(null)
  /** 浮层实例 ID：与生成设置等其他二级浮层互斥 */
  const popIdRef = useRef(`mp_${Math.random().toString(36).slice(2)}`)

  useEffect(() => nodePopover.subscribe((cur) => {
    if (cur !== popIdRef.current) setOpen(false)
  }), [])

  useEffect(() => {
    if (open) nodePopover.open(popIdRef.current)
    else nodePopover.close(popIdRef.current)
  }, [open])

  const currentModel = useMemo(
    () => models.find((m) => m.id === value) || findModelCatalogItem(value) || models[0],
    [models, value],
  )

  const hoveredModel = useMemo(
    () => (hoveredId ? models.find((m) => m.id === hoveredId) : null) || currentModel || null,
    [hoveredId, models, currentModel],
  )

  const readyModels = useMemo(() => models.filter((m) => m.backendReady), [models])
  const previewModels = useMemo(() => models.filter((m) => !m.backendReady), [models])

  useEffect(() => {
    if (!open) return
    const updatePos = () => {
      const r = triggerRef.current?.getBoundingClientRect()
      if (!r) return
      // 浮层走 body 内 fixed 定位（body 带 zoom），锚点从视口像素换算到 fixed 坐标系
      const z = getBodyZoom()
      setAnchorRect({ left: r.left / z, top: r.top / z, width: r.width / z, bottom: r.bottom / z })
    }
    updatePos()
    const onDocClick = () => setOpen(false)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('click', onDocClick)
    window.addEventListener('keydown', onKey)
    window.addEventListener('resize', updatePos)
    return () => {
      window.removeEventListener('click', onDocClick)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', updatePos)
    }
  }, [open])

  if (!models.length && !currentModel) return null

  const menuScale = Math.max(0.68, Math.min(1.06, Number((0.35 + wfScale * 0.65).toFixed(3))))
  const { width: vw, height: vh } = open ? getFixedViewport() : { width: 0, height: 0 }
  const listW = 264
  const cardW = 316
  const listVisW = Math.round(listW * menuScale)
  const cardVisW = Math.round(cardW * menuScale)
  const gap = Math.max(5, Math.round(8 * menuScale))
  const estListVisH = Math.round(
    Math.min(410, Math.max(120, 46 + models.length * 44 + (readyModels.length && previewModels.length ? 48 : 22))) *
      menuScale,
  )
  const listLeft = anchorRect
    ? Math.max(10, Math.min(anchorRect.left, vw - listVisW - 10))
    : 20
  const openAbove = Boolean(anchorRect && anchorRect.bottom + 6 + estListVisH > vh - 12 && anchorRect.top > 180)
  const showSpecOnRight = listLeft + listVisW + cardVisW + gap + 10 <= vw
  const specLeft = showSpecOnRight
    ? listLeft + listVisW + gap
    : Math.max(10, listLeft - cardVisW - gap)

  const listWrapStyle: React.CSSProperties = openAbove && anchorRect
    ? {
        position: 'fixed',
        left: listLeft,
        bottom: Math.max(12, vh - anchorRect.top + 6),
        transform: `scale(${menuScale})`,
        transformOrigin: 'bottom left',
        pointerEvents: 'auto',
      }
    : {
        position: 'fixed',
        left: listLeft,
        top: anchorRect ? Math.max(12, anchorRect.bottom + 6) : 80,
        transform: `scale(${menuScale})`,
        transformOrigin: 'top left',
        pointerEvents: 'auto',
      }

  const specFlipUp = openAbove || Boolean(anchorRect && anchorRect.bottom + 6 + Math.round(370 * menuScale) > vh - 12)
  const specWrapStyle: React.CSSProperties = specFlipUp
    ? {
        position: 'fixed',
        left: specLeft,
        bottom: openAbove && anchorRect ? Math.max(12, vh - anchorRect.top + 6) : 12,
        transform: `scale(${menuScale})`,
        transformOrigin: 'bottom left',
        zIndex: 312,
        pointerEvents: 'auto',
      }
    : {
        position: 'fixed',
        left: specLeft,
        top: anchorRect ? Math.max(12, anchorRect.bottom + 6) : 80,
        transform: `scale(${menuScale})`,
        transformOrigin: 'top left',
        zIndex: 312,
        pointerEvents: 'auto',
      }

  const renderModelRow = (m: ModelCatalogItem) => {
    const active = m.id === value
    const isHov = hoveredModel?.id === m.id
    return (
      <button
        type="button"
        key={m.id}
        className={`mp-row ${active ? 'is-selected' : ''} ${isHov ? 'is-hovered' : ''} ${!m.backendReady ? 'is-planned' : ''}`}
        onMouseEnter={() => setHoveredId(m.id)}
        onClick={(e) => {
          e.stopPropagation()
          onSelect(m)
          setOpen(false)
        }}
      >
        <ModelBrandIcon vendor={m.vendor} size={18} />
        <div className="mp-row-main">
          <span className="mp-row-name">{m.name}</span>
          <span className="mp-row-sub">
            {m.eta} · {m.qualitySpec.split('、')[0]}
          </span>
        </div>
        <div className="mp-row-right">
          {m.backendReady ? (
            <span className="mp-cost tabular">⚡{m.cost}</span>
          ) : (
            <span className="mp-plan-pill">待接入</span>
          )}
          {active && <Check size={13} strokeWidth={2.4} style={{ color: 'var(--ink-1)' }} />}
        </div>
      </button>
    )
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={`node-model-trigger ${open ? 'is-open' : ''}`}
        onClick={(e) => {
          e.stopPropagation()
          const r = e.currentTarget.getBoundingClientRect()
          const z = getBodyZoom()
          setAnchorRect({ left: r.left / z, top: r.top / z, width: r.width / z, bottom: r.bottom / z })
          setHoveredId(value)
          setOpen((v) => !v)
        }}
        title="点击切换模型，悬停查看模型规格与示例"
      >
        <div className="nmt-left">
          <ModelBrandIcon vendor={currentModel?.vendor} modelId={value} size={20} />
          <div className="nmt-text">
            <span className="nmt-name">{currentModel?.shortName || currentModel?.name || value}</span>
            {currentModel && (
              <span className="nmt-meta">
                {currentModel.eta} · {currentModel.multimodalSpec}
              </span>
            )}
          </div>
        </div>
        <div className="nmt-right">
          {!currentModel?.backendReady && <span className="mp-plan-pill">待接入</span>}
          <ChevronDown
            size={13}
            style={{
              color: 'var(--ink-3)',
              transform: open ? 'rotate(180deg)' : 'none',
              transition: 'transform 160ms ease',
            }}
          />
        </div>
      </button>

      {open &&
        anchorRect &&
        createPortal(
          <div className="ws-v4-root" style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 310 }}>
            <div style={listWrapStyle}>
              <div
                className="model-picker-pop ws-menu-reveal"
                style={{ position: 'static', width: listW }}
                onClick={(e) => e.stopPropagation()}
                onMouseDown={(e) => e.stopPropagation()}
                onWheel={(e) => e.stopPropagation()}
              >
                <div className="mp-head">
                  <span>选择模型</span>
                  <span className="tabular">{models.length}</span>
                </div>
                <div className="mp-list" style={{ maxHeight: Math.min(360, Math.floor((vh - 48) / menuScale)) }}>
                  {readyModels.length > 0 && (
                    <>
                      <div className="mp-sec-label">平台已接通</div>
                      {readyModels.map(renderModelRow)}
                    </>
                  )}
                  {previewModels.length > 0 && (
                    <div className={readyModels.length > 0 ? 'mp-sec-group' : undefined}>
                      <div className="mp-sec-label">
                        {readyModels.length > 0 ? '主流模型目录（待接入）' : '主流模型目录'}
                      </div>
                      {previewModels.map(renderModelRow)}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {hoveredModel && (
              <div style={specWrapStyle}>
                <ModelSpecCard
                  model={hoveredModel}
                  className="ws-menu-reveal"
                  style={{ width: cardW }}
                />
              </div>
            )}
          </div>,
          document.body,
        )}
    </>
  )
}
