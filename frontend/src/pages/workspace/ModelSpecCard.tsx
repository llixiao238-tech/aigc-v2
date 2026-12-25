import React from 'react'
import { Clock, Coins, Gem, Images, LayoutPanelLeft } from 'lucide-react'
import { resolveMediaUrl } from '../../lib/mediaUrl'
import { MODALITY_COLOR, MODALITY_LABEL } from './atomicTools'
import { ModelBrandIcon, type ModelCatalogItem } from './modelCatalog'

/**
 * Krea 风格模型简介预览卡（适配暖纸白 Studio 视觉体系）
 * 展示：品牌图标 + 名称 + 输出模态胶囊 + 简介 + 2列规格网格 + 3张示例成片
 */
export default function ModelSpecCard({
  model,
  className,
  style,
}: {
  model: ModelCatalogItem
  className?: string
  style?: React.CSSProperties
}) {
  const outColor = MODALITY_COLOR[model.outputKind] || MODALITY_COLOR.IMAGE
  const outLabel = model.outputKind === 'DOCUMENT' ? '文本' : MODALITY_LABEL[model.outputKind]

  return (
    <div
      className={`model-spec-card ${className || ''}`.trim()}
      style={style}
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
    >
      {/* 顶行：品牌图标 + 名称 | 输出模态胶囊 */}
      <div className="msc-head">
        <div className="msc-brand">
          <ModelBrandIcon vendor={model.vendor} size={22} />
          <div className="msc-title-col">
            <span className="msc-name">{model.name}</span>
            <span className="msc-vendor">{model.vendorLabel}</span>
          </div>
        </div>
        <div className="msc-output-wrap">
          <span className="msc-output-label">输出</span>
          <span className="msc-output-pill">
            <span className="msc-output-dot" style={{ background: outColor }} />
            <span>{outLabel}</span>
          </span>
        </div>
      </div>

      {/* 一句话能力描述 */}
      <p className="msc-summary">{model.summary}</p>

      {/* 2 列规格指标网格（耗时 / 积分 / 画幅与时长 / 清晰度 / 多模态能力） */}
      <div className="msc-metrics">
        <div className="msc-metric">
          <span className="msc-ico"><Clock size={13} strokeWidth={1.9} /></span>
          <span className="msc-val">{model.eta}</span>
        </div>
        <div className="msc-metric">
          <span className="msc-ico"><Coins size={13} strokeWidth={1.9} /></span>
          <span className="msc-val tabular">~{model.cost} 积分</span>
        </div>
        <div className="msc-metric">
          <span className="msc-ico"><LayoutPanelLeft size={13} strokeWidth={1.9} /></span>
          <span className="msc-val" title={model.formatSpec}>{model.formatSpec}</span>
        </div>
        <div className="msc-metric">
          <span className="msc-ico"><Gem size={13} strokeWidth={1.9} /></span>
          <span className="msc-val" title={model.qualitySpec}>{model.qualitySpec}</span>
        </div>
        <div className="msc-metric is-wide">
          <span className="msc-ico"><Images size={13} strokeWidth={1.9} /></span>
          <span className="msc-val">{model.multimodalSpec}</span>
          <span className={`msc-status-tag ${model.backendReady ? 'is-ready' : ''}`}>
            {model.backendReady ? '已接通' : '待接入'}
          </span>
        </div>
      </div>

      {/* 底部 3 张示例视觉卡 */}
      <div className="msc-samples">
        {model.samples.map((src, idx) => (
          <div key={idx} className="msc-sample-thumb">
            <img src={resolveMediaUrl(src, { w: 320 })} alt="" loading="lazy" decoding="async" />
          </div>
        ))}
      </div>
    </div>
  )
}
