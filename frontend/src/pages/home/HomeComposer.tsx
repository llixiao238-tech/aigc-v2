import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import {
  Aperture,
  ArrowUp,
  Film,
  Loader2,
  Mic,
  Plus,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react'
import {
  MODEL_CATALOG,
  findModelCatalogItem,
  type ModelCatalogItem,
} from '../workspace/modelCatalog'
import { resolveMediaUrl } from '../../lib/mediaUrl'
import {
  type AgentRefGroupKey,
  type AgentRefPreset,
  type CustomLightingPrompt,
  type HomeUserRef,
} from './homeData'
import {
  HomeMediaSettingsButton,
  HomeModelPicker,
  type HomeMediaParams,
} from './HomeMediaControls'

const HomeAgentRefMenu = lazy(() => import('./HomeAgentRefMenu'))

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
  onClearAgentRefs?: () => void
  customLightingPrompt?: CustomLightingPrompt | null
  onApplyCustomLighting?: (compiled: CustomLightingPrompt | null) => void
  onToggleDemoAsUserRef: (ref: HomeUserRef) => void
  onFuseAgentRefs?: () => void
  canRevertFuse?: boolean
  onRevertFuse?: () => void
  fusing?: boolean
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
  onerror: ((ev: { error?: string }) => void) | null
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
  onClearAgentRefs,
  customLightingPrompt = null,
  onApplyCustomLighting,
  onToggleDemoAsUserRef,
  onFuseAgentRefs,
  canRevertFuse = false,
  onRevertFuse,
  fusing = false,
  fileInputRef,
  textareaRef,
  submitting,
  onGenerate,
  onToast,
}: HomeComposerProps) {
  const dockRef = useRef<HTMLDivElement>(null)
  const innerRef = useRef<HTMLDivElement>(null)
  const speechRef = useRef<BrowserSpeechRecognition | null>(null)
  const [dockHeight, setDockHeight] = useState<number | null>(null)
  const [animateReady, setAnimateReady] = useState(false)
  const [focused, setFocused] = useState(false)
  const [openPop, setOpenPop] = useState<OpenPopover>(null)
  const [agentGroup, setAgentGroup] = useState<AgentRefGroupKey>('lens')
  const [agentDetailPresetId, setAgentDetailPresetId] = useState<string | null>(null)
  const [agentRefMap, setAgentRefMap] = useState<Map<string, AgentRefPreset> | null>(null)

  useEffect(() => {
    if (agentRefIds.length === 0 || agentRefMap) return
    let alive = true
    void import('./agentRefData').then((mod) => {
      if (alive) setAgentRefMap(mod.AGENT_REF_MAP)
    })
    return () => {
      alive = false
    }
  }, [agentRefIds.length, agentRefMap])

  const selectedPresets = useMemo(() => {
    if (!agentRefMap || agentRefIds.length === 0) return []
    return agentRefIds
      .map((id) => agentRefMap.get(id))
      .filter((p): p is AgentRefPreset => Boolean(p))
  }, [agentRefIds, agentRefMap])
  const [listening, setListening] = useState(false)
  const [pulsing, setPulsing] = useState(false)

  const currentModel = useMemo(
    () => findModelCatalogItem(mediaParams.model) ?? MODEL_CATALOG[0],
    [mediaParams.model],
  )
  const mediaKind: 'image' | 'video' = currentModel.outputKind === 'VIDEO' ? 'video' : 'image'

  const userRefUrls = useMemo(() => new Set(userRefs.map((r) => r.url)), [userRefs])

  const hasAnyContent =
    prompt.trim().length > 0 ||
    userRefs.length > 0 ||
    agentRefIds.length > 0 ||
    Boolean(customLightingPrompt)

  // 卡片点击载入时触发一次极克制的纯白光学脉冲反馈
  useEffect(() => {
    if (pulseSeq <= 0) return
    setPulsing(true)
    const t = window.setTimeout(() => setPulsing(false), 620)
    return () => window.clearTimeout(t)
  }, [pulseSeq])

  // 自动适配水平输入框高度 + 同步测量内部高度（避免 body { zoom: 1.2 } 或展开瞬间高度卡在 64px 裁切顶部参考轨）
  useLayoutEffect(() => {
    const el = textareaRef.current
    if (expanded && el) {
      el.style.height = 'auto'
      const next = Math.max(44, Math.min(168, el.scrollHeight))
      el.style.height = `${next}px`
    }

    const inner = innerRef.current
    if (!inner) return
    const measure = () => {
      const nextH = Math.ceil(inner.scrollHeight)
      if (nextH > 0) {
        setDockHeight((prev) => (prev === nextH ? prev : nextH))
      }
    }
    measure()
    const rafId = window.requestAnimationFrame(measure)
    const ro = new ResizeObserver(measure)
    ro.observe(inner)
    if (expanded && el) ro.observe(el)
    window.addEventListener('resize', measure)
    return () => {
      window.cancelAnimationFrame(rafId)
      ro.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [expanded, prompt, userRefs.length, agentRefIds.length, textareaRef])

  // 首帧后再开启形变过渡，防止页面刚加载时出现多余弹性跳动
  useEffect(() => {
    const id = window.requestAnimationFrame(() => setAnimateReady(true))
    return () => window.cancelAnimationFrame(id)
  }, [])

  // 点击外部区域直接收起为单行呼吸长条（保留打开的弹层与卡片点选交互）
  useEffect(() => {
    if (!expanded) return
    const onDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null
      if (!target) return
      if (dockRef.current?.contains(target)) return
      if (target.closest('.fh-portal-pop')) return
      if (target.closest('.fh-hero-row, .fh-wf-card')) return
      setOpenPop(null)
      if (!listening) {
        onExpandedChange(false)
      }
    }
    window.addEventListener('mousedown', onDown)
    return () => window.removeEventListener('mousedown', onDown)
  }, [expanded, listening, onExpandedChange])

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

    if (!window.isSecureContext) {
      onExpandedChange(true)
      onToast('当前为 HTTP 连接，浏览器限制麦克风语音识别，已切换为文字输入')
      window.setTimeout(() => textareaRef.current?.focus(), 60)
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
    rec.onerror = (ev) => {
      setListening(false)
      speechRef.current = null
      onExpandedChange(true)
      const errCode = ev?.error || ''
      if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
        onToast('未获得麦克风权限，已为你展开文字输入')
      } else if (errCode === 'network') {
        onToast('当前网络暂不支持浏览器语音服务，请直接输入文字')
      } else if (errCode === 'no-speech') {
        onToast('未检测到语音输入，请重试')
      } else {
        onToast('语音输入暂不可用，已为你展开文字输入')
      }
      window.setTimeout(() => textareaRef.current?.focus(), 60)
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

  return (
    <div className="fh-dock-shell" aria-label="创作输入框">
      {/* 隐藏原生文件上传器 */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,video/*"
        multiple
        className="fh-sr-only"
        onChange={(e) => {
          onAttachFiles(e.target.files)
          e.target.value = ''
        }}
      />

      <div
        ref={dockRef}
        className={`fh-dock ${expanded ? 'is-expanded' : 'is-bar'} ${animateReady ? 'is-anim-ready' : ''} ${focused ? 'is-focused' : ''} ${listening ? 'is-listening' : ''} ${pulsing ? 'is-pulsing' : ''}`}
        style={dockHeight !== null ? { height: `${dockHeight}px` } : undefined}
      >
        <div ref={innerRef} className="fh-dock-inner">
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
              <Plus size={16} strokeWidth={2} />
            </button>

            {/* 已收拢但带有参考素材时展示极简叠片缩略预览 */}
            {userRefs.length > 0 && (
              <div className="fh-bar-thumbs" aria-hidden="true">
                {userRefs.slice(0, 3).map((ref) => (
                  <span key={ref.id} className="fh-bar-thumb">
                    <img
                      src={ref.isLocalObjectUrl ? ref.url : resolveMediaUrl(ref.url)}
                      alt=""
                      loading="lazy"
                      decoding="async"
                    />
                  </span>
                ))}
              </div>
            )}

            <div className="fh-bar-input-slot">
              {!prompt.trim() && <span className="fh-breath-dot" aria-hidden="true" />}
              <span className={prompt.trim() ? 'fh-bar-val' : 'fh-bar-placeholder'}>
                {prompt.trim() || '写下/说出灵感，点击画廊的作品了解其他创作者的创作方式'}
              </span>
            </div>

            <div className="fh-bar-right" onClick={(e) => e.stopPropagation()}>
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
                  <Mic size={15} strokeWidth={1.9} />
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
                  <Loader2 size={15} className="fh-spin" />
                ) : (
                  <ArrowUp size={16} strokeWidth={2.4} />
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
                          <img
                            src={ref.isLocalObjectUrl ? ref.url : resolveMediaUrl(ref.url)}
                            alt=""
                            loading="lazy"
                            decoding="async"
                            draggable={false}
                          />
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

              {/* 右侧起排：已选风格缩略图芯片 + 专业影像词库入口 */}
              <div className="fh-ref-side is-right" aria-label="风格与影像词库">
                <div className="fh-ref-list is-right">
                  {selectedPresets.map((preset) => {
                    const rawUrl = preset.demos[0]?.url || ''
                    const thumbUrl = /\.(mp4|webm|mov)(\?|$)/i.test(rawUrl)
                      ? rawUrl.replace(/\.mp4(\?|$)/i, '.poster.webp$1')
                      : rawUrl
                    return (
                      <div
                        key={preset.id}
                        className="fh-agent-sq-tile"
                        title={`${preset.groupLabel} · ${preset.label}（点击查看详情）`}
                        onClick={() => {
                          setAgentDetailPresetId(preset.id)
                          setOpenPop('agentRef')
                        }}
                      >
                        <img
                          src={resolveMediaUrl(thumbUrl)}
                          alt={preset.label}
                          loading="lazy"
                          decoding="async"
                          draggable={false}
                        />
                        <button
                          type="button"
                          className="fh-agent-sq-rm"
                          aria-label={`移除 ${preset.label}`}
                          onClick={(e) => {
                            e.stopPropagation()
                            onRemoveAgentRef(preset.id)
                          }}
                        >
                          <X size={9} strokeWidth={2.6} />
                        </button>
                      </div>
                    )
                  })}
                  {customLightingPrompt && (
                    <div
                      className="fh-agent-sq-tile"
                      title={`自定义 3D 光影（方位 ${customLightingPrompt.params.azimuth}° · 俯仰 ${customLightingPrompt.params.elevation}°）`}
                      onClick={() => {
                        setAgentGroup('light')
                        setAgentDetailPresetId(null)
                        setOpenPop('agentRef')
                      }}
                    >
                      <img
                        src="/relight-stage/portrait/albedo.webp"
                        alt="自定义 3D 光影"
                        loading="lazy"
                        decoding="async"
                        draggable={false}
                      />
                      {onApplyCustomLighting && (
                        <button
                          type="button"
                          className="fh-agent-sq-rm"
                          aria-label="移除自定义 3D 光影"
                          onClick={(e) => {
                            e.stopPropagation()
                            onApplyCustomLighting(null)
                          }}
                        >
                          <X size={9} strokeWidth={2.6} />
                        </button>
                      )}
                    </div>
                  )}
                  <button
                    type="button"
                    className={`fh-agent-menu-btn ${openPop === 'agentRef' ? 'is-open' : ''}`}
                    title="打开导演空间（5+1 影视原子词库与 3D 实景打光台）"
                    aria-label="打开导演空间"
                    aria-expanded={openPop === 'agentRef'}
                    aria-haspopup="dialog"
                    onMouseEnter={() => {
                      void import('./HomeAgentRefMenu')
                    }}
                    onClick={() => {
                      setAgentDetailPresetId(null)
                      setOpenPop((p) => (p === 'agentRef' ? null : 'agentRef'))
                    }}
                  >
                    <Aperture size={15} strokeWidth={1.9} />
                  </button>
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
                {canRevertFuse && onRevertFuse && (
                  <button
                    type="button"
                    className="fh-fuse-revert-btn"
                    title="还原融合前的原始草稿"
                    onClick={onRevertFuse}
                  >
                    <RotateCcw size={11} strokeWidth={2.1} />
                    <span>还原原句</span>
                  </button>
                )}
                {(agentRefIds.length > 0 || Boolean(customLightingPrompt)) && onFuseAgentRefs && (
                  <button
                    type="button"
                    className="fh-fuse-btn"
                    disabled={fusing}
                    title="将已选风格指令白盒融合进当前提示词"
                    onClick={onFuseAgentRefs}
                  >
                    {fusing ? (
                      <Loader2 size={11.5} className="fh-spin" />
                    ) : (
                      <Sparkles size={11.5} strokeWidth={2.1} />
                    )}
                    <span>融合风格</span>
                  </button>
                )}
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
                    <Mic size={15} strokeWidth={1.9} />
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
                    <Loader2 size={15} className="fh-spin" />
                  ) : (
                    <ArrowUp size={16} strokeWidth={2.4} />
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
        </div>
      </div>

      {/* 全屏「导演空间」入口（按需懒加载，首页/画布共用统一 5+1 体系与 3D 实景打光台） */}
      {openPop === 'agentRef' && (
        <Suspense fallback={null}>
          <HomeAgentRefMenu
            open
            activeGroup={agentGroup}
            onGroupChange={setAgentGroup}
            initialDetailPresetId={agentDetailPresetId}
            selectedIds={agentRefIds}
            onTogglePreset={onToggleAgentRef}
            onClearSelected={onClearAgentRefs}
            userRefUrls={userRefUrls}
            onToggleDemoAsUserRef={onToggleDemoAsUserRef}
            currentModality={mediaKind}
            customLightingPrompt={customLightingPrompt}
            onApplyCustomLighting={onApplyCustomLighting}
            onToast={onToast}
            onClose={() => {
              setOpenPop(null)
              setAgentDetailPresetId(null)
            }}
          />
        </Suspense>
      )}
    </div>
  )
}
