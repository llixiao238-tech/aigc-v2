import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowUp,
  Check,
  ChevronDown,
  Film,
  Loader2,
  Mic,
  Plus,
  X,
} from 'lucide-react'
import {
  MODEL_CATALOG,
  findModelCatalogItem,
  type ModelCatalogItem,
} from '../workspace/modelCatalog'
import { mediaSettingsSummary } from '../workspace/mediaRatios'
import { getBodyZoom, getFixedViewport } from '../workspace/menuPosition'
import {
  AGENT_REF_GROUPS,
  AGENT_REF_MAP,
  AGENT_REF_PRESETS,
  type AgentRefGroupKey,
  type HomeUserRef,
} from './homeData'
import {
  HomeMediaSettingsButton,
  HomeModelPicker,
  type HomeMediaParams,
} from './HomeMediaControls'

type OpenPopover = null | 'model' | 'settings' | 'agentRef'

interface HomeComposerProps {
  expanded: boolean
  onExpandedChange: (next: boolean) => void
  pulseSeq: number
  prompt: string
  onPromptChange: (value: string) => void
  onClearAll: () => void
  mediaParams: HomeMediaParams
  onSelectModel: (model: ModelCatalogItem) => void
  onUpdateMediaParams: (patch: Partial<HomeMediaParams>) => void
  userRefs: HomeUserRef[]
  onAttachFiles: (files: FileList | null) => void
  onRemoveUserRef: (id: string) => void
  agentRefIds: string[]
  onToggleAgentRef: (id: string) => void
  onRemoveAgentRef: (id: string) => void
  fileInputRef: RefObject<HTMLInputElement>
  textareaRef: RefObject<HTMLTextAreaElement>
  submitting: boolean
  onGenerate: () => void
  onToast: (text: string) => void
}

interface BrowserSpeechRecognition {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((ev: { results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }> }) => void) | null
  onerror: (() => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
}

export default function HomeComposer({
  expanded,
  onExpandedChange,
  pulseSeq,
  prompt,
  onPromptChange,
  onClearAll,
  mediaParams,
  onSelectModel,
  onUpdateMediaParams,
  userRefs,
  onAttachFiles,
  onRemoveUserRef,
  agentRefIds,
  onToggleAgentRef,
  onRemoveAgentRef,
  fileInputRef,
  textareaRef,
  submitting,
  onGenerate,
  onToast,
}: HomeComposerProps) {
  const dockRef = useRef<HTMLDivElement>(null)
  const agentRightRef = useRef<HTMLDivElement>(null)
  const speechRef = useRef<BrowserSpeechRecognition | null>(null)
  const [focused, setFocused] = useState(false)
  const [openPop, setOpenPop] = useState<OpenPopover>(null)
  const [agentGroup, setAgentGroup] = useState<AgentRefGroupKey>('style')
  const [agentAnchor, setAgentAnchor] = useState<{ right: number; top: number } | null>(null)
  const [listening, setListening] = useState(false)
  const [pulsing, setPulsing] = useState(false)

  const currentModel = useMemo(
    () => findModelCatalogItem(mediaParams.model) ?? MODEL_CATALOG[0],
    [mediaParams.model],
  )
  const mediaKind: 'image' | 'video' = currentModel.outputKind === 'VIDEO' ? 'video' : 'image'

  const selectedAgentRefs = useMemo(
    () => agentRefIds.map((id) => AGENT_REF_MAP.get(id)).filter((v): v is NonNullable<typeof v> => Boolean(v)),
    [agentRefIds],
  )

  const hasAnyContent = prompt.trim().length > 0 || userRefs.length > 0 || agentRefIds.length > 0

  // 卡片点击载入时触发一次极克制的纯白光学脉冲反馈
  useEffect(() => {
    if (pulseSeq <= 0) return
    setPulsing(true)
    const t = window.setTimeout(() => setPulsing(false), 620)
    return () => window.clearTimeout(t)
  }, [pulseSeq])

  // 自动适配水平输入框高度（保持修长横条比例，不撑成笨重方块）
  useEffect(() => {
    if (!expanded) return
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    const next = Math.max(34, Math.min(92, el.scrollHeight))
    el.style.height = `${next}px`
  }, [prompt, expanded, textareaRef])

  // 点击外部：若当前无任何已载入内容且无打开弹层，自动柔和收拢回单行呼吸长条
  useEffect(() => {
    if (!expanded) return
    const onDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null
      if (!target) return
      if (dockRef.current?.contains(target)) return
      if (target.closest('.fh-portal-pop')) return
      if (target.closest('.fh-hero-row, .fh-wf-card')) return
      setOpenPop(null)
      if (!hasAnyContent && !listening) {
        onExpandedChange(false)
      }
    }
    window.addEventListener('mousedown', onDown)
    return () => window.removeEventListener('mousedown', onDown)
  }, [expanded, hasAnyContent, listening, onExpandedChange])

  // Agent 参考选择浮层定位与关闭（按 body zoom 换算为精确 fixed 坐标）
  useEffect(() => {
    if (openPop !== 'agentRef') return
    const update = () => {
      const r = agentRightRef.current?.getBoundingClientRect()
      if (!r) return
      const z = getBodyZoom()
      setAgentAnchor({ right: (window.innerWidth - r.right) / z, top: r.top / z })
    }
    update()
    const onDocDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null
      if (agentRightRef.current?.contains(target)) return
      if (target?.closest('.fh-portal-pop')) return
      setOpenPop(null)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenPop(null)
    }
    window.addEventListener('mousedown', onDocDown)
    window.addEventListener('keydown', onKey)
    window.addEventListener('resize', update)
    return () => {
      window.removeEventListener('mousedown', onDocDown)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', update)
    }
  }, [openPop])

  // 卸载时清理语音识别实例
  useEffect(() => {
    return () => {
      try {
        speechRef.current?.stop()
      } catch {
        // ignore
      }
    }
  }, [])

  // 轻量语音输入（对接浏览原生 SpeechRecognition，呼应 flow 落地页）
  const toggleVoice = useCallback(() => {
    if (listening) {
      try {
        speechRef.current?.stop()
      } catch {
        // ignore
      }
      speechRef.current = null
      setListening(false)
      return
    }

    const w = window as unknown as {
      SpeechRecognition?: new () => BrowserSpeechRecognition
      webkitSpeechRecognition?: new () => BrowserSpeechRecognition
    }
    const SR = w.SpeechRecognition || w.webkitSpeechRecognition
    if (!SR) {
      onExpandedChange(true)
      onToast('当前浏览器未开放语音识别，已为你展开文字输入')
      window.setTimeout(() => textareaRef.current?.focus(), 60)
      return
    }

    const rec = new SR()
    rec.lang = 'zh-CN'
    rec.continuous = false
    rec.interimResults = true
    const baseText = prompt.trim()
    rec.onresult = (ev) => {
      let spoken = ''
      for (let i = 0; i < ev.results.length; i++) {
        spoken += ev.results[i][0].transcript
      }
      const merged = baseText ? `${baseText} ${spoken.trim()}` : spoken.trim()
      onPromptChange(merged)
      if (!expanded && merged) onExpandedChange(true)
    }
    rec.onerror = () => {
      setListening(false)
      speechRef.current = null
    }
    rec.onend = () => {
      setListening(false)
      speechRef.current = null
    }
    speechRef.current = rec
    setListening(true)
    try {
      rec.start()
    } catch {
      setListening(false)
    }
  }, [expanded, listening, onExpandedChange, onPromptChange, onToast, prompt, textareaRef])

  const openExpandedAndFocus = () => {
    onExpandedChange(true)
    window.setTimeout(() => textareaRef.current?.focus(), 40)
  }

  const groupPresets = useMemo(
    () => AGENT_REF_PRESETS.filter((p) => p.group === agentGroup),
    [agentGroup],
  )

  const compactSpec = mediaSettingsSummary(mediaKind, {
    ratio: mediaParams.ratio,
    resolution: mediaParams.resolution,
    durationSec: mediaParams.durationSec,
  })

  const { height: vh } = openPop === 'agentRef' ? getFixedViewport() : { height: 800 }
  const agentBottom = agentAnchor ? Math.max(12, vh - agentAnchor.top + 8) : 112
  const agentRight = agentAnchor ? Math.max(12, agentAnchor.right) : 20

  return (
    <div className="fh-dock-shell" aria-label="创作输入框">
      {/* 隐藏原生文件上传器 */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,video/*"
        multiple
        style={{ display: 'none' }}
        onChange={(e) => {
          onAttachFiles(e.target.files)
          e.target.value = ''
        }}
      />

      <div
        ref={dockRef}
        className={`fh-dock ${expanded ? 'is-expanded' : 'is-bar'} ${focused ? 'is-focused' : ''} ${listening ? 'is-listening' : ''} ${pulsing ? 'is-pulsing' : ''}`}
      >
        {/* ================= 默态单行呼吸长条（匹配落地页光学呼吸感） ================= */}
        {!expanded ? (
          <div className="fh-bar-row" onClick={openExpandedAndFocus}>
            <button
              type="button"
              className="fh-icon-circle"
              title="添加参考素材"
              aria-label="添加参考素材"
              onClick={(e) => {
                e.stopPropagation()
                onExpandedChange(true)
                fileInputRef.current?.click()
              }}
            >
              <Plus size={15} strokeWidth={2} />
            </button>

            {/* 已收拢但带有参考素材时展示极简叠片缩略预览 */}
            {userRefs.length > 0 && (
              <div className="fh-bar-thumbs" aria-hidden="true">
                {userRefs.slice(0, 3).map((ref) => (
                  <span key={ref.id} className="fh-bar-thumb">
                    <img src={ref.url} alt="" />
                  </span>
                ))}
              </div>
            )}

            <div className="fh-bar-input-slot">
              {!prompt.trim() && <span className="fh-breath-dot" aria-hidden="true" />}
              <span className={prompt.trim() ? 'fh-bar-val' : 'fh-bar-placeholder'}>
                {prompt.trim() || '描述你的画面，或点击任意作品直接载入…'}
              </span>
            </div>

            <div className="fh-bar-right" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                className="fh-bar-spec-chip fh-tabular"
                title="展开参数设置"
                onClick={() => {
                  onExpandedChange(true)
                  setOpenPop('model')
                }}
              >
                <span>{currentModel.shortName || currentModel.name}</span>
                <span className="fh-bar-spec-sep">·</span>
                <span>{compactSpec}</span>
              </button>

              <button
                type="button"
                className={`fh-voice-btn ${listening ? 'is-live' : ''}`}
                title={listening ? '点击停止语音输入' : '语音输入'}
                aria-label="语音输入"
                onClick={toggleVoice}
              >
                {listening ? (
                  <span className="fh-voice-wave" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                ) : (
                  <Mic size={14} strokeWidth={1.9} />
                )}
              </button>

              <button
                type="button"
                className="fh-send-btn"
                disabled={submitting}
                title="开始创作"
                aria-label="开始创作"
                onClick={() => {
                  if (!hasAnyContent) {
                    openExpandedAndFocus()
                    return
                  }
                  onGenerate()
                }}
              >
                {submitting ? (
                  <Loader2 size={14} className="fh-spin" />
                ) : (
                  <ArrowUp size={15} strokeWidth={2.4} />
                )}
              </button>
            </div>
          </div>
        ) : (
          /* ================= 展开修长横条态：双向参考轨 + 提示词 + 画布式极简底栏 ================= */
          <div className="fh-expanded-inner">
            {/* Row 1：左右双向纯圆角方格参考轨（左：用户素材 →  ← Agent 标准参考：右） */}
            <div className="fh-ref-rail">
              {/* 左侧起排：用户自己提供的参考素材（纯圆角方格） */}
              <div className="fh-ref-side is-left" aria-label="用户参考素材">
                <button
                  type="button"
                  className="fh-ref-add-tile"
                  title="上传本地参考图或视频"
                  aria-label="添加用户参考素材"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Plus size={14} strokeWidth={2} />
                </button>

                {userRefs.length > 0 && (
                  <div className="fh-ref-list is-left">
                    {userRefs.map((ref) => (
                      <div key={ref.id} className="fh-user-ref-chip" title={ref.name}>
                        {ref.kind === 'video' ? (
                          <span className="fh-user-ref-vid">
                            <Film size={13} />
                          </span>
                        ) : (
                          <img src={ref.url} alt="" draggable={false} />
                        )}
                        <button
                          type="button"
                          className="fh-user-ref-rm"
                          aria-label={`移除 ${ref.name}`}
                          onClick={(e) => {
                            e.stopPropagation()
                            onRemoveUserRef(ref.id)
                          }}
                        >
                          <X size={9} strokeWidth={2.6} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* 右侧起排：Agent 标准参考（与左侧完全一致的 32×32 纯圆角方格占位符，无文字胶囊与按钮） */}
              <div ref={agentRightRef} className="fh-ref-side is-right" aria-label="Agent 标准参考">
                <div className="fh-ref-list is-right">
                  {selectedAgentRefs.length > 0 ? (
                    selectedAgentRefs.map((preset) => (
                      <div
                        key={preset.id}
                        role="button"
                        tabIndex={0}
                        className="fh-agent-sq-tile"
                        title={`${preset.groupLabel} · ${preset.label}`}
                        aria-label={`${preset.groupLabel} · ${preset.label}`}
                        onClick={() => setOpenPop((p) => (p === 'agentRef' ? null : 'agentRef'))}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            setOpenPop((p) => (p === 'agentRef' ? null : 'agentRef'))
                          }
                        }}
                      >
                        <span
                          className="fh-agent-sq-placeholder"
                          style={
                            preset.swatch
                              ? {
                                  background: `linear-gradient(135deg, ${preset.swatch[0]} 0%, ${preset.swatch[1]} 100%)`,
                                }
                              : undefined
                          }
                          aria-hidden="true"
                        />
                        <button
                          type="button"
                          className="fh-user-ref-rm"
                          aria-label={`移除 ${preset.label}`}
                          onClick={(e) => {
                            e.stopPropagation()
                            onRemoveAgentRef(preset.id)
                          }}
                        >
                          <X size={9} strokeWidth={2.6} />
                        </button>
                      </div>
                    ))
                  ) : (
                    <button
                      type="button"
                      className="fh-agent-sq-empty"
                      title="选择 Agent 参考"
                      aria-label="选择 Agent 参考"
                      onClick={() => setOpenPop((p) => (p === 'agentRef' ? null : 'agentRef'))}
                    >
                      <span className="fh-agent-sq-dot" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Row 2：修长单~三行提示词输入 */}
            <div className="fh-prompt-row">
              <textarea
                ref={textareaRef}
                className="fh-textarea"
                rows={1}
                value={prompt}
                placeholder="描述你的镜头画面、动作或修改指令…"
                aria-label="提示词输入"
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
                onChange={(e) => onPromptChange(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                    e.preventDefault()
                    onGenerate()
                  }
                }}
              />

              <div className="fh-prompt-aux">
                {hasAnyContent && (
                  <button
                    type="button"
                    className="fh-aux-btn"
                    title="清空当前提示词与参考"
                    aria-label="清空"
                    onClick={onClearAll}
                  >
                    <X size={13} strokeWidth={2} />
                  </button>
                )}
                <button
                  type="button"
                  className="fh-aux-btn"
                  title="收起为呼吸长条"
                  aria-label="收起为长条"
                  onClick={() => {
                    setOpenPop(null)
                    onExpandedChange(false)
                  }}
                >
                  <ChevronDown size={14} strokeWidth={2} />
                </button>
              </div>
            </div>

            {/* Row 3：极简底部参数区（仅保留画布卡片同源的「模型选择 + 规格设置」，其余全部去除） */}
            <div className="fh-foot-row">
              <div className="fh-foot-left">
                <HomeModelPicker
                  value={mediaParams.model}
                  open={openPop === 'model'}
                  onToggle={() => setOpenPop((p) => (p === 'model' ? null : 'model'))}
                  onClose={() => setOpenPop((p) => (p === 'model' ? null : p))}
                  onSelect={onSelectModel}
                />

                <HomeMediaSettingsButton
                  kind={mediaKind}
                  params={mediaParams}
                  open={openPop === 'settings'}
                  onToggle={() => setOpenPop((p) => (p === 'settings' ? null : 'settings'))}
                  onClose={() => setOpenPop((p) => (p === 'settings' ? null : p))}
                  onUpdate={onUpdateMediaParams}
                />
              </div>

              <div className="fh-foot-right">
                <button
                  type="button"
                  className={`fh-voice-btn ${listening ? 'is-live' : ''}`}
                  title={listening ? '点击停止语音输入' : '语音输入'}
                  aria-label="语音输入"
                  onClick={toggleVoice}
                >
                  {listening ? (
                    <span className="fh-voice-wave" aria-hidden="true">
                      <i />
                      <i />
                      <i />
                    </span>
                  ) : (
                    <Mic size={14} strokeWidth={1.9} />
                  )}
                </button>

                <button
                  type="button"
                  className="fh-send-btn"
                  disabled={submitting}
                  title="开始创作（Ctrl + Enter）"
                  aria-label="开始创作"
                  onClick={onGenerate}
                >
                  {submitting ? (
                    <Loader2 size={14} className="fh-spin" />
                  ) : (
                    <ArrowUp size={15} strokeWidth={2.4} />
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Agent 标准参考选择弹层（右对齐锚定在按钮上方） */}
      {openPop === 'agentRef' &&
        agentAnchor &&
        createPortal(
          <div className="fh-portal-root" style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 320 }}>
            <div
              className="fh-portal-pop fh-agent-pop"
              style={{ position: 'fixed', right: agentRight, bottom: agentBottom, pointerEvents: 'auto' }}
              onClick={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
            >
              <div className="fh-agent-pop-tabs" role="tablist">
                {AGENT_REF_GROUPS.map((g) => (
                  <button
                    key={g.key}
                    type="button"
                    role="tab"
                    aria-selected={agentGroup === g.key}
                    className={`fh-agent-pop-tab ${agentGroup === g.key ? 'is-active' : ''}`}
                    onClick={() => setAgentGroup(g.key)}
                  >
                    {g.label}
                  </button>
                ))}
              </div>

              <div className="fh-agent-pop-grid">
                {groupPresets.map((preset) => {
                  const selected = agentRefIds.includes(preset.id)
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      className={`fh-agent-opt ${selected ? 'is-selected' : ''}`}
                      onClick={() => onToggleAgentRef(preset.id)}
                    >
                      {preset.swatch && (
                        <span
                          className="fh-swatch-dot"
                          style={{
                            background: `linear-gradient(135deg, ${preset.swatch[0]} 50%, ${preset.swatch[1]} 50%)`,
                          }}
                          aria-hidden="true"
                        />
                      )}
                      <span>{preset.label}</span>
                      {selected && <Check size={12} strokeWidth={2.5} className="fh-agent-opt-chk" />}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}
