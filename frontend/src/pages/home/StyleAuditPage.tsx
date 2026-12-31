import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Check,
  Copy,
  Download,
  Film,
  Image as ImageIcon,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from 'lucide-react'
import { resolveMediaUrl } from '../../lib/mediaUrl'
import {
  AGENT_REF_PRESETS,
  DIRECTOR_DIMENSION_MAP,
  DIRECTOR_DIMENSIONS,
  MIXED_CATEGORY_MAP,
  type AgentRefPreset,
  type DirectorDimensionKey,
  type StyleTierKey,
} from './agentRefData'
import './style-audit.css'

type AuditStatus = 'unreviewed' | 'ok' | 'replace' | 'supplement'
type MediaFilter = 'all' | 'needsAsset' | 'underSix' | 'video' | 'imageOnly' | 'singleDemo'
type StatusFilter = 'all' | AuditStatus
type AuditTabKey = 'all' | DirectorDimensionKey | 'mixed'

interface AuditRecord {
  status: Exclude<AuditStatus, 'unreviewed'>
  note: string
  updatedAt: number
}

const STORAGE_KEY = 'flow_style_audit_records_v1'

function isVideoUrl(url: string): boolean {
  return /\.(mp4|webm|mov)(\?|$)/i.test(url)
}

function getPoster(url: string): string {
  if (/^\/(eyecandy-assets|vs-assets)\/.+\.mp4(\?|$)/i.test(url)) {
    return url.replace(/\.mp4(\?|$)/i, '.poster.webp$1')
  }
  return url
}

function loadRecords(): Record<string, AuditRecord> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

export default function StyleAuditPage() {
  const [records, setRecords] = useState<Record<string, AuditRecord>>(() => loadRecords())
  const [dimFilter, setDimFilter] = useState<AuditTabKey>('all')
  const [tierFilter, setTierFilter] = useState<'all' | StyleTierKey>('all')
  const [mediaFilter, setMediaFilter] = useState<MediaFilter>('all')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [query, setQuery] = useState('')
  const [activeCardDemoIdx, setActiveCardDemoIdx] = useState<Record<string, number>>({})
  const [lightboxPreset, setLightboxPreset] = useState<AgentRefPreset | null>(null)
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null)

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(records))
    } catch {
      // ignore storage quota errors
    }
  }, [records])

  const getStatus = useCallback(
    (id: string): AuditStatus => records[id]?.status ?? 'unreviewed',
    [records],
  )

  const setStatus = useCallback((id: string, next: Exclude<AuditStatus, 'unreviewed'>) => {
    setRecords((prev) => {
      const cur = prev[id]
      if (cur?.status === next) {
        const clone = { ...prev }
        delete clone[id]
        return clone
      }
      return {
        ...prev,
        [id]: {
          status: next,
          note: cur?.note ?? '',
          updatedAt: Date.now(),
        },
      }
    })
  }, [])

  const setNote = useCallback((id: string, note: string) => {
    setRecords((prev) => {
      const cur = prev[id]
      return {
        ...prev,
        [id]: {
          status: cur?.status ?? 'replace',
          note,
          updatedAt: Date.now(),
        },
      }
    })
  }, [])

  const summary = useMemo(() => {
    let needsAsset = 0
    let withVideo = 0
    let ok = 0
    let replace = 0
    let supplement = 0
    for (const p of AGENT_REF_PRESETS) {
      if (p.needsAsset) needsAsset++
      if (p.demos.some((d) => isVideoUrl(d.url))) withVideo++
      const st = records[p.id]?.status
      if (st === 'ok') ok++
      else if (st === 'replace') replace++
      else if (st === 'supplement') supplement++
    }
    return {
      total: AGENT_REF_PRESETS.length,
      needsAsset,
      withVideo,
      imageOnly: AGENT_REF_PRESETS.length - withVideo,
      ok,
      replace,
      supplement,
      unreviewed: AGENT_REF_PRESETS.length - ok - replace - supplement,
    }
  }, [records])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return AGENT_REF_PRESETS.filter((p) => {
      if (dimFilter === 'mixed') {
        if (p.tier !== 'mixed') return false
      } else if (dimFilter !== 'all') {
        if (p.tier !== 'basic' || p.dimensions[0] !== dimFilter) return false
      }
      if (tierFilter !== 'all' && p.tier !== tierFilter) return false
      if (mediaFilter === 'needsAsset' && !p.needsAsset) return false
      if (mediaFilter === 'underSix' && p.demos.length >= 6) return false
      if (mediaFilter === 'video' && !p.demos.some((d) => isVideoUrl(d.url))) return false
      if (mediaFilter === 'imageOnly' && p.demos.some((d) => isVideoUrl(d.url))) return false
      if (mediaFilter === 'singleDemo' && p.demos.length > 1) return false
      const st = getStatus(p.id)
      if (statusFilter !== 'all' && st !== statusFilter) return false
      if (q) {
        const hay = `${p.id} ${p.label} ${p.vsSubcat ?? ''} ${p.subcatLabel ?? ''} ${p.subGroupLabel ?? ''} ${p.promptText} ${records[p.id]?.note ?? ''}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [dimFilter, tierFilter, mediaFilter, statusFilter, query, getStatus, records])

  const groupedSections = useMemo(() => {
    if (dimFilter === 'all' || query.trim()) return null

    const sections: Array<{ key: string; title: string; items: AgentRefPreset[] }> = []
    const byKey = new Map<string, { key: string; title: string; items: AgentRefPreset[] }>()

    for (const p of filtered) {
      let key: string
      let title: string
      if (dimFilter === 'mixed') {
        key = p.mixedCategory || 'mixed'
        title = (p.mixedCategory && MIXED_CATEGORY_MAP.get(p.mixedCategory)?.label) || '混合风格'
      } else {
        key = p.subGroup || p.vsSubcat || 'basic'
        title = p.subGroupLabel
          ? `${p.subcatLabel ?? ''} · ${p.subGroupLabel}`
          : p.subcatLabel || '基础原子'
      }
      let sec = byKey.get(key)
      if (!sec) {
        sec = { key, title, items: [] }
        byKey.set(key, sec)
        sections.push(sec)
      }
      sec.items.push(p)
    }

    return sections.length > 0 ? sections : null
  }, [dimFilter, query, filtered])

  const buildTodoList = useCallback(() => {
    return AGENT_REF_PRESETS.filter((p) => {
      const st = records[p.id]?.status
      return st === 'replace' || st === 'supplement' || (p.needsAsset && st !== 'ok')
    }).map((p) => {
      const rec = records[p.id]
      const action =
        rec?.status === 'replace'
          ? '需替换'
          : rec?.status === 'supplement'
            ? '需补充'
            : '新增待补素材'
      return {
        id: p.id,
        label: p.label,
        tier: p.tier,
        dimensions: p.dimensions.map((d) => DIRECTOR_DIMENSION_MAP.get(d)?.label ?? d),
        vsSubcat: p.vsSubcat ?? '',
        action,
        currentCover: p.demos[0]?.url ?? '',
        demoCount: p.demos.length,
        note: rec?.note || (p.needsAsset ? '新增词条占位图，待生成专属实拍/动态素材' : ''),
        promptText: p.promptText,
      }
    })
  }, [records])

  const handleCopyMarkdown = useCallback(async () => {
    const items = buildTodoList()
    const lines = [
      `# 影视风格库素材优化与补充清单（共 ${items.length} 项）`,
      '',
      '| 状态 | ID | 词条名称 | 维度 | 当前参考数 | 备注 |',
      '| :--- | :--- | :--- | :--- | :---: | :--- |',
      ...items.map(
        (it) =>
          `| ${it.action} | \`${it.id}\` | ${it.label} | ${it.dimensions.join(' + ')} | ${it.demoCount} | ${it.note.replace(/\|/g, '/')} |`,
      ),
    ]
    try {
      await navigator.clipboard.writeText(lines.join('\n'))
      setCopyFeedback(`已复制 ${items.length} 项 Markdown 清单`)
    } catch {
      setCopyFeedback('复制失败，请使用导出 JSON')
    }
    window.setTimeout(() => setCopyFeedback(null), 2600)
  }, [buildTodoList])

  const handleExportJson = useCallback(() => {
    const items = buildTodoList()
    const blob = new Blob([JSON.stringify(items, null, 2)], { type: 'application/json;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `style-audit-todo-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
  }, [buildTodoList])

  return (
    <div className="sa-root">
      <header className="sa-header">
        <div className="sa-head-top">
          <div className="sa-title-group">
            <h1 className="sa-title">导演空间 v1.4 · 素材预览与质检台</h1>
            <span className="sa-subtitle">
              共 {summary.total} 项（5 原子 151 + 混合 {summary.total - 151}）· 含动图 {summary.withVideo} · 新增待补 {summary.needsAsset}
            </span>
          </div>

          <div className="sa-actions">
            {copyFeedback && <span className="sa-copy-toast">{copyFeedback}</span>}
            <a href="/director-space" className="sa-btn" style={{ textDecoration: 'none' }}>
              <Sparkles size={13} />
              <span>打开导演空间</span>
            </a>
            <button type="button" className="sa-btn" onClick={handleCopyMarkdown}>
              <Copy size={13} />
              <span>复制待办 Markdown（{summary.replace + summary.supplement + summary.needsAsset}）</span>
            </button>
            <button type="button" className="sa-btn is-primary" onClick={handleExportJson}>
              <Download size={13} />
              <span>导出 JSON 清单</span>
            </button>
          </div>
        </div>

        {/* 5+1 导航条 */}
        <div className="sa-dim-row">
          <button
            type="button"
            className={`sa-dim-tab ${dimFilter === 'all' ? 'is-active' : ''}`}
            onClick={() => setDimFilter('all')}
          >
            全部 ({summary.total})
          </button>
          {DIRECTOR_DIMENSIONS.map((d) => {
            const count = AGENT_REF_PRESETS.filter(
              (p) => p.tier === 'basic' && p.dimensions[0] === d.key,
            ).length
            return (
              <button
                key={d.key}
                type="button"
                className={`sa-dim-tab ${dimFilter === d.key ? 'is-active' : ''}`}
                onClick={() => setDimFilter(d.key)}
              >
                {d.code} {d.label} ({count})
              </button>
            )
          })}
          <button
            type="button"
            className={`sa-dim-tab ${dimFilter === 'mixed' ? 'is-active' : ''}`}
            onClick={() => setDimFilter('mixed')}
          >
            混合风格 ({AGENT_REF_PRESETS.filter((p) => p.tier === 'mixed').length})
          </button>
        </div>

        {/* 筛选控制条 */}
        <div className="sa-filter-row">
          <div className="sa-seg-group">
            {(['all', 'basic', 'mixed'] as const).map((t) => (
              <button
                key={t}
                type="button"
                className={`sa-seg ${tierFilter === t ? 'is-active' : ''}`}
                onClick={() => setTierFilter(t)}
              >
                {t === 'all' ? '全部层级' : t === 'basic' ? '5 原子基础' : '混合风格'}
              </button>
            ))}
          </div>

          <div className="sa-seg-group">
            {(
              [
                ['all', '全部素材'],
                ['needsAsset', `新增待补 (${summary.needsAsset})`],
                ['underSix', '不足 6 材'],
                ['video', '含动态视频'],
                ['imageOnly', '仅静图'],
                ['singleDemo', '仅单张参考'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                className={`sa-seg ${mediaFilter === k ? 'is-active' : ''}`}
                onClick={() => setMediaFilter(k)}
              >
                {lbl}
              </button>
            ))}
          </div>

          <div className="sa-seg-group">
            {(
              [
                ['all', '全部状态'],
                ['unreviewed', `未审 (${summary.unreviewed})`],
                ['replace', `需替换 (${summary.replace})`],
                ['supplement', `需补充 (${summary.supplement})`],
                ['ok', `合格 (${summary.ok})`],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                className={`sa-seg ${statusFilter === k ? 'is-active' : ''}`}
                onClick={() => setStatusFilter(k)}
              >
                {lbl}
              </button>
            ))}
          </div>

          <div className="sa-search">
            <Search size={13} />
            <input
              type="text"
              value={query}
              placeholder="搜索 ID / 名称 / 提示词 / 备注…"
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <button type="button" onClick={() => setQuery('')} aria-label="清空搜索">
                <X size={12} />
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="sa-main">
        <div className="sa-result-meta">当前匹配 {filtered.length} 项</div>
        {(() => {
          const renderCard = (preset: AgentRefPreset) => {
            const st = getStatus(preset.id)
            const note = records[preset.id]?.note ?? ''
            const curDemoIdx = Math.min(activeCardDemoIdx[preset.id] ?? 0, preset.demos.length - 1)
            const demo = preset.demos[curDemoIdx] ?? preset.demos[0]
            const isVid = isVideoUrl(demo.url)
            const resolvedUrl = resolveMediaUrl(demo.url)
            const posterUrl = resolveMediaUrl(getPoster(demo.url))

            return (
              <article
                key={preset.id}
                className={`sa-card is-st-${st} ${preset.needsAsset ? 'is-needs-asset' : ''}`}
              >
                <div className="sa-media" onClick={() => setLightboxPreset(preset)}>
                  {isVid ? (
                    <video
                      src={resolvedUrl}
                      poster={posterUrl}
                      muted
                      loop
                      playsInline
                      preload="none"
                      onMouseEnter={(e) => {
                        e.currentTarget.play().catch(() => {})
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.pause()
                        e.currentTarget.currentTime = 0
                      }}
                    />
                  ) : (
                    <img src={resolvedUrl} alt={preset.label} loading="lazy" decoding="async" />
                  )}

                  <div className="sa-media-badges">
                    <span className="sa-badge">
                      {isVid ? <Film size={10} /> : <ImageIcon size={10} />}
                      <span>{preset.demos.length} 材</span>
                    </span>
                    {preset.needsAsset && (
                      <span className="sa-badge is-warn">
                        <Sparkles size={10} />
                        <span>新增待补</span>
                      </span>
                    )}
                    {preset.motionOnly && <span className="sa-badge">动态</span>}
                  </div>

                  {preset.swatch && preset.swatch.length === 5 && (
                    <div className="sa-swatch-bar">
                      {preset.swatch.map((hex, i) => (
                        <i key={i} style={{ backgroundColor: hex }} title={hex} />
                      ))}
                    </div>
                  )}
                </div>

                {preset.demos.length > 1 && (
                  <div className="sa-demo-strip">
                    {preset.demos.slice(0, 6).map((d, idx) => (
                      <button
                        key={`${preset.id}-d-${idx}`}
                        type="button"
                        className={`sa-demo-dot ${idx === curDemoIdx ? 'is-active' : ''}`}
                        onClick={() =>
                          setActiveCardDemoIdx((prev) => ({ ...prev, [preset.id]: idx }))
                        }
                        title={d.caption}
                      >
                        {idx + 1}
                      </button>
                    ))}
                  </div>
                )}

                <div className="sa-card-body">
                  <div className="sa-card-head">
                    <h3 className="sa-card-title">{preset.label}</h3>
                    <span className={`sa-tier-tag ${preset.tier === 'mixed' ? 'is-mixed' : ''}`}>
                      {preset.tier === 'mixed' ? '混合' : '基础'}
                    </span>
                  </div>

                  <div className="sa-card-meta">
                    <code>{preset.id}</code>
                    <span>·</span>
                    <span>
                      {preset.dimensions.map((d) => DIRECTOR_DIMENSION_MAP.get(d)?.label ?? d).join(' / ')}
                    </span>
                    {preset.subcatLabel && (
                      <>
                        <span>·</span>
                        <span>{preset.subcatLabel}</span>
                      </>
                    )}
                  </div>

                  <p className="sa-prompt" title={preset.promptText}>
                    {preset.promptText}
                  </p>

                  <div className="sa-card-controls">
                    <button
                      type="button"
                      className={`sa-mark-btn is-ok ${st === 'ok' ? 'is-active' : ''}`}
                      onClick={() => setStatus(preset.id, 'ok')}
                    >
                      <Check size={11} />
                      <span>合格</span>
                    </button>
                    <button
                      type="button"
                      className={`sa-mark-btn is-replace ${st === 'replace' ? 'is-active' : ''}`}
                      onClick={() => setStatus(preset.id, 'replace')}
                    >
                      <RefreshCw size={11} />
                      <span>需替换</span>
                    </button>
                    <button
                      type="button"
                      className={`sa-mark-btn is-supplement ${st === 'supplement' ? 'is-active' : ''}`}
                      onClick={() => setStatus(preset.id, 'supplement')}
                    >
                      <Plus size={11} />
                      <span>需补充</span>
                    </button>
                  </div>

                  <input
                    type="text"
                    className="sa-note-input"
                    value={note}
                    placeholder="备注（如：换高清实拍、补动态视频、色偏需重做）…"
                    onChange={(e) => setNote(preset.id, e.target.value)}
                  />
                </div>
              </article>
            )
          }

          if (groupedSections) {
            return (
              <div className="sa-sections">
                {groupedSections.map((sec) => (
                  <section key={sec.key} className="sa-section">
                    <div className="sa-section-head">
                      <span>{sec.title}</span>
                      <span className="sa-section-count">{sec.items.length}</span>
                    </div>
                    <div className="sa-grid">{sec.items.map(renderCard)}</div>
                  </section>
                ))}
              </div>
            )
          }

          return <div className="sa-grid">{filtered.map(renderCard)}</div>
        })()}
      </main>

      {/* 灯箱大图审片弹窗 */}
      {lightboxPreset && (
        <div className="sa-lightbox" onClick={() => setLightboxPreset(null)}>
          <div className="sa-lightbox-panel" onClick={(e) => e.stopPropagation()}>
            <div className="sa-lightbox-head">
              <div>
                <strong>{lightboxPreset.label}</strong>
                <code>{lightboxPreset.id}</code>
              </div>
              <button type="button" onClick={() => setLightboxPreset(null)} aria-label="关闭">
                <X size={16} />
              </button>
            </div>
            <p className="sa-lightbox-prompt">{lightboxPreset.promptText}</p>
            <div className="sa-lightbox-grid">
              {lightboxPreset.demos.map((d, i) => {
                const vid = isVideoUrl(d.url)
                return (
                  <div key={`${lightboxPreset.id}-lb-${i}`} className="sa-lb-item">
                    {vid ? (
                      <video
                        src={resolveMediaUrl(d.url)}
                        poster={resolveMediaUrl(getPoster(d.url))}
                        controls
                        muted
                        loop
                        playsInline
                      />
                    ) : (
                      <img src={resolveMediaUrl(d.url)} alt={d.caption} />
                    )}
                    <div className="sa-lb-cap">
                      <span>{d.caption}</span>
                      <code>{d.url}</code>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
