import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  Aperture,
  AtSign,
  AudioLines,
  Check,
  ChevronDown,
  Clock,
  Copy,
  Droplets,
  Film,
  Image as ImageIcon,
  Layers,
  Loader2,
  MapPin,
  Palette,
  Plus,
  Sun,
  Users,
  Video,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react'
import {
  MODEL_CATALOG,
  ModelBrandIcon,
  findModelCatalogItem,
  type ModelCatalogItem,
  type ModelVendor,
} from '../workspace/modelCatalog'
import {
  ASPECT_RATIO_OPTIONS,
  DIRECTOR_SLOTS,
  MENTION_SUGGESTIONS,
  QUALITY_OPTIONS,
  REFERENCE_MODE_OPTIONS,
  VIDEO_TYPE_PRESETS,
  type AspectRatioOption,
  type DirectorSlotKey,
  type QualityOption,
  type ReferenceMode,
  type VideoTypePreset,
} from './homeData'

export interface AttachedReference {
  id: string
  name: string
  url: string
  kind: 'image' | 'video'
  isLocalObjectUrl?: boolean
}

type OpenMenu =
  | null
  | 'type'
  | 'direction'
  | 'model'
  | 'refMode'
  | 'duration'
  | 'quality'
  | 'ratio'
  | 'mention'

interface HomeComposerProps {
  collapsed: boolean
  onExpand: () => void
  prompt: string
  onPromptChange: (value: string) => void
  onCopyCurrentPrompt: () => void
  promptCopied: boolean
  videoTypeId: string
  onSelectVideoType: (preset: VideoTypePreset) => void
  directorTags: Partial<Record<DirectorSlotKey, string>>
  onSetDirectorTag: (key: DirectorSlotKey, value: string | null) => void
  onClearAllTags: () => void
  modelId: string
  onSelectModel: (model: ModelCatalogItem) => void
  referenceMode: ReferenceMode
  onSelectReferenceMode: (mode: ReferenceMode) => void
  durationSec: number
  onDurationChange: (sec: number) => void
  quality: QualityOption
  onQualityChange: (q: QualityOption) => void
  ratio: AspectRatioOption
  onRatioChange: (r: AspectRatioOption) => void
  audioEnabled: boolean
  onAudioToggle: (next?: boolean) => void
  batchCount: number
  onBatchCountChange: (count: number) => void
  attachments: AttachedReference[]
  onAttachFiles: (files: FileList | null) => void
  onRemoveAttachment: (id: string) => void
  fileInputRef: RefObject<HTMLInputElement>
  textareaRef: RefObject<HTMLTextAreaElement>
  submitting: boolean
  onGenerate: () => void
  onFocusChange?: (focused: boolean) => void
  onTypeBeat?: () => void
  onTriggerPulse?: () => void
}

const SLOT_ICONS: Record<DirectorSlotKey, typeof Users> = {
  cast: Users,
  style: Palette,
  camera: Video,
  lens: Aperture,
  color: Droplets,
  light: Sun,
  location: MapPin,
  sound: AudioLines,
}

const VENDOR_SHORT_LABELS: Partial<Record<ModelVendor, string>> = {
  minimax: 'MiniMax',
  bytedance: '火山即梦',
  alibaba: '通义万相',
  kuaishou: '快手可灵',
  vidu: '生数 Vidu',
  tencent: '腾讯混元',
  google: 'Google',
  openai: 'OpenAI',
  nanobanana: 'DeepMind',
  bfl: 'FLUX',
}

export default function HomeComposer({
  collapsed,
  onExpand,
  prompt,
  onPromptChange,
  onCopyCurrentPrompt,
  promptCopied,
  videoTypeId,
  onSelectVideoType,
  directorTags,
  onSetDirectorTag,
  onClearAllTags,
  modelId,
  onSelectModel,
  referenceMode,
  onSelectReferenceMode,
  durationSec,
  onDurationChange,
  quality,
  onQualityChange,
  ratio,
  onRatioChange,
  audioEnabled,
  onAudioToggle,
  batchCount,
  onBatchCountChange,
  attachments,
  onAttachFiles,
  onRemoveAttachment,
  fileInputRef,
  textareaRef,
  submitting,
  onGenerate,
  onFocusChange,
  onTypeBeat,
  onTriggerPulse,
}: HomeComposerProps) {
  const anchorRef = useRef<HTMLDivElement>(null)
  const [focused, setFocused] = useState(false)
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null)
  const [activeSlot, setActiveSlot] = useState<DirectorSlotKey>('camera')
  const [vendorTab, setVendorTab] = useState<string>('all')

  // 收起为紧凑胶囊时，同步关闭所有已打开的抽屉/菜单
  useEffect(() => {
    if (collapsed && openMenu !== null) {
      setOpenMenu(null)
    }
  }, [collapsed, openMenu])

  const activeVideoType = useMemo(
    () => VIDEO_TYPE_PRESETS.find((p) => p.id === videoTypeId) ?? VIDEO_TYPE_PRESETS[0],
    [videoTypeId],
  )

  const activeModel = useMemo(
    () => findModelCatalogItem(modelId) ?? MODEL_CATALOG.find((m) => m.id === 'MiniMax-H3') ?? MODEL_CATALOG[0],
    [modelId],
  )

  const [modelModality, setModelModality] = useState<'VIDEO' | 'IMAGE'>(
    activeModel.outputKind === 'IMAGE' ? 'IMAGE' : 'VIDEO',
  )

  useEffect(() => {
    if (activeModel.outputKind === 'IMAGE' || activeModel.outputKind === 'VIDEO') {
      setModelModality(activeModel.outputKind)
    }
  }, [activeModel.outputKind])

  const modalityModels = useMemo(() => {
    const toolTarget = modelModality === 'IMAGE' ? 'image.generate' : 'video.generate'
    return MODEL_CATALOG.filter((m) => m.toolIds.includes(toolTarget))
  }, [modelModality])

  const vendorOptions = useMemo(() => {
    const seen = new Set<ModelVendor>()
    const list: { id: string; label: string }[] = [{ id: 'all', label: '全部厂商' }]
    for (const m of modalityModels) {
      if (!seen.has(m.vendor)) {
        seen.add(m.vendor)
        list.push({
          id: m.vendor,
          label: VENDOR_SHORT_LABELS[m.vendor] || m.vendorLabel,
        })
      }
    }
    return list
  }, [modalityModels])

  const filteredModels = useMemo(() => {
    if (vendorTab === 'all') return modalityModels
    return modalityModels.filter((m) => m.vendor === vendorTab)
  }, [modalityModels, vendorTab])

  const activeSlotMeta = useMemo(
    () => DIRECTOR_SLOTS.find((s) => s.key === activeSlot) ?? DIRECTOR_SLOTS[0],
    [activeSlot],
  )

  const activeRatioMeta = useMemo(
    () => ASPECT_RATIO_OPTIONS.find((r) => r.id === ratio) ?? ASPECT_RATIO_OPTIONS[1],
    [ratio],
  )

  const activeRefModeMeta = useMemo(
    () => REFERENCE_MODE_OPTIONS.find((r) => r.id === referenceMode) ?? REFERENCE_MODE_OPTIONS[0],
    [referenceMode],
  )

  const filledTagCount = Object.values(directorTags).filter(Boolean).length
  const totalCost = (activeModel?.cost ?? 35) * batchCount
  const isVideoModel = activeModel.outputKind !== 'IMAGE'

  // 自动调整多行输入框高度
  useEffect(() => {
    if (collapsed) return
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    const next = Math.max(52, Math.min(118, el.scrollHeight))
    el.style.height = `${next}px`
  }, [prompt, collapsed, textareaRef])

  // 点击外部或按 Escape 关闭弹层
  useEffect(() => {
    if (!openMenu) return
    const onMouseDown = (e: MouseEvent) => {
      if (!anchorRef.current?.contains(e.target as Node)) {
        setOpenMenu(null)
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenMenu(null)
      }
    }
    window.addEventListener('mousedown', onMouseDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('mousedown', onMouseDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [openMenu])

  const toggleMenu = (target: Exclude<OpenMenu, null>) => {
    setOpenMenu((prev) => (prev === target ? null : target))
  }

  const handleOpenSlot = (key: DirectorSlotKey) => {
    if (openMenu === 'direction' && activeSlot === key) {
      setOpenMenu(null)
      return
    }
    setActiveSlot(key)
    setOpenMenu('direction')
  }

  const handleSelectDirectionOption = (slotKey: DirectorSlotKey, label: string) => {
    const isSame = directorTags[slotKey] === label
    onSetDirectorTag(slotKey, isSame ? null : label)
    if (slotKey === 'sound' && !isSame) {
      onAudioToggle(label !== '静音纯画面')
    }
  }

  const handleInsertMention = (name: string) => {
    const base = prompt.endsWith('@') ? prompt.slice(0, -1) : prompt
    const spacer = base && !base.endsWith(' ') ? ' ' : ''
    onPromptChange(`${base}${spacer}@${name} `)
    setOpenMenu(null)
    textareaRef.current?.focus()
  }

  const handlePromptInput = (nextVal: string) => {
    onPromptChange(nextVal)
    onTypeBeat?.()
    if (nextVal.endsWith('@')) {
      setOpenMenu('mention')
      onTriggerPulse?.()
    } else if (openMenu === 'mention' && !nextVal.includes('@')) {
      setOpenMenu(null)
    }
  }

  return (
    <div
      ref={anchorRef}
      className={`sh-composer-anchor ${collapsed ? 'is-collapsed' : ''}`}
    >
      {/* 隐藏原生文件选择器（由 + 按钮及欢迎卡「导入参考素材」共用） */}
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

      {/* ==================== 探索态：紧凑底部悬浮胶囊（仿 Pika 滚轮浏览态） ==================== */}
      {collapsed ? (
        <motion.div
          key="composer-pill"
          className="sh-composer-pill"
          initial={{ opacity: 0, y: 12, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
        >
          <button
            type="button"
            className="sh-pill-add-btn"
            title="导入参考素材并展开创作台"
            aria-label="导入参考素材"
            onClick={() => {
              onExpand()
              fileInputRef.current?.click()
            }}
          >
            <Plus size={15} strokeWidth={2.2} />
          </button>

          <button
            type="button"
            className="sh-pill-prompt-trigger"
            onClick={() => {
              onExpand()
              window.setTimeout(() => textareaRef.current?.focus(), 60)
            }}
          >
            <span className={prompt.trim() ? 'sh-pill-prompt-val' : 'sh-pill-prompt-ph'}>
              {prompt.trim() || '描述你的镜头画面，输入 @ 引用角色，滚轮滑动探索灵感…'}
            </span>
          </button>

          <button
            type="button"
            className="sh-generate-btn"
            disabled={submitting}
            onClick={() => {
              if (!prompt.trim() && filledTagCount === 0 && attachments.length === 0) {
                onExpand()
                window.setTimeout(() => textareaRef.current?.focus(), 60)
                return
              }
              onGenerate()
            }}
          >
            <span>开始创作</span>
            <span className="sh-credit-chip sh-tabular">
              <Zap size={11} fill="currentColor" strokeWidth={1.6} />
              {totalCost}
            </span>
          </button>
        </motion.div>
      ) : (
        <>
          {/* ==================== 悬浮抽屉：导演 8 维参数面板 ==================== */}
          <AnimatePresence>
            {openMenu === 'direction' && (
              <motion.div
                key="direction-drawer"
                className="sh-direction-drawer"
                initial={{ opacity: 0, y: 10, scale: 0.99 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.99 }}
                transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                role="dialog"
                aria-label="导演参数配置面板"
              >
                <div className="sh-dir-nav">
                  <div className="sh-dir-kicker">导演参数坞</div>
                  {DIRECTOR_SLOTS.map((slot) => {
                    const Icon = SLOT_ICONS[slot.key]
                    const hasVal = Boolean(directorTags[slot.key])
                    return (
                      <button
                        key={slot.key}
                        type="button"
                        className={`sh-dir-nav-btn ${activeSlot === slot.key ? 'is-active' : ''}`}
                        onClick={() => setActiveSlot(slot.key)}
                      >
                        <Icon size={14} strokeWidth={1.9} />
                        <span>{slot.label}</span>
                        {hasVal && (
                          <span
                            className="sh-dir-nav-dot"
                            style={{ backgroundColor: slot.accent }}
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    )
                  })}
                  {filledTagCount > 0 && (
                    <button
                      type="button"
                      className="sh-dir-clear-all"
                      onClick={() => {
                        onClearAllTags()
                      }}
                    >
                      清空全部（{filledTagCount}）
                    </button>
                  )}
                </div>

                <div className="sh-dir-body">
                  <div className="sh-dir-head">
                    <div>
                      <div className="sh-dir-title">{activeSlotMeta.label}预设</div>
                      <div className="sh-dir-sub">{activeSlotMeta.subtitle}</div>
                    </div>
                    <button
                      type="button"
                      className="sh-dir-close"
                      onClick={() => setOpenMenu(null)}
                      aria-label="收起导演参数面板"
                    >
                      <X size={15} />
                    </button>
                  </div>

                  {activeSlotMeta.groups.map((group) => (
                    <div key={group.title}>
                      <div className="sh-dir-group-title">{group.title}</div>
                      <div className="sh-dir-grid">
                        {group.options.map((opt) => {
                          const isSelected = directorTags[activeSlotMeta.key] === opt.label
                          return (
                            <button
                              key={opt.label}
                              type="button"
                              className={`sh-dir-option ${isSelected ? 'is-selected' : ''}`}
                              style={{ ['--opt-accent' as string]: activeSlotMeta.accent }}
                              onClick={() => handleSelectDirectionOption(activeSlotMeta.key, opt.label)}
                            >
                              <div className="sh-dir-opt-top">
                                <span className="sh-dir-opt-label">{opt.label}</span>
                                {opt.swatch ? (
                                  <span
                                    className="sh-color-swatch"
                                    style={{
                                      background: `linear-gradient(90deg, ${opt.swatch[0]} 0%, ${opt.swatch[0]} 50%, ${opt.swatch[1]} 50%, ${opt.swatch[1]} 100%)`,
                                    }}
                                    aria-hidden="true"
                                  />
                                ) : isSelected ? (
                                  <Check size={13} color={activeSlotMeta.accent} />
                                ) : null}
                              </div>
                              {opt.hint && <span className="sh-dir-opt-hint">{opt.hint}</span>}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* ==================== 悬浮弹层：成片类型 ==================== */}
          <AnimatePresence>
            {openMenu === 'type' && (
              <motion.div
                key="type-pop"
                className="sh-popover sh-type-pop"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 6 }}
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                role="listbox"
                aria-label="选择成片类型"
              >
                {VIDEO_TYPE_PRESETS.map((preset) => {
                  const isSelected = preset.id === activeVideoType.id
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      className={`sh-type-opt ${isSelected ? 'is-selected' : ''}`}
                      onClick={() => {
                        onSelectVideoType(preset)
                        setOpenMenu(null)
                      }}
                    >
                      <span
                        className="sh-type-swatch"
                        style={{ backgroundColor: preset.accent }}
                        aria-hidden="true"
                      />
                      <span className="sh-type-text">
                        <span className="sh-type-name">{preset.label}</span>
                        <span className="sh-type-desc">{preset.desc}</span>
                      </span>
                      {isSelected && <Check size={14} color="#4bb8a9" style={{ marginLeft: 'auto' }} />}
                    </button>
                  )
                })}
              </motion.div>
            )}
          </AnimatePresence>

          {/* ==================== 悬浮弹层：@ 引用资产 ==================== */}
          <AnimatePresence>
            {openMenu === 'mention' && (
              <motion.div
                key="mention-pop"
                className="sh-popover sh-mention-pop"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 6 }}
                transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
                role="listbox"
                aria-label="引用资产库角色与场景"
              >
                <div className="sh-mention-head">引用项目资产（角色 · 场景 · 道具）</div>
                {MENTION_SUGGESTIONS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="sh-mention-item"
                    onClick={() => handleInsertMention(item.name)}
                  >
                    <span className="sh-pop-row-left">
                      <span
                        className="sh-deck-dot"
                        style={{ backgroundColor: item.color }}
                        aria-hidden="true"
                      />
                      <span>{item.name}</span>
                    </span>
                    <span className="sh-mention-tag">{item.type}</span>
                  </button>
                ))}
              </motion.div>
            )}
          </AnimatePresence>

          {/* ==================== 主作曲台卡片 ==================== */}
          <motion.div
            key="composer-full"
            className={`sh-composer ${focused ? 'is-focused' : ''}`}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          >
            {/* Row 1: 9 格导演参数坞 */}
            <div className="sh-deck-row" role="toolbar" aria-label="导演镜头参数坞">
              {/* Slot 1: 成片类型 */}
              <button
                type="button"
                className={`sh-deck-tile is-type ${openMenu === 'type' ? 'is-open' : ''}`}
                onClick={() => toggleMenu('type')}
                aria-expanded={openMenu === 'type'}
              >
                <div className="sh-deck-tile-top">
                  {activeVideoType.modality === 'IMAGE' ? (
                    <ImageIcon size={15} color={activeVideoType.accent} strokeWidth={2} />
                  ) : (
                    <Film size={15} color={activeVideoType.accent} strokeWidth={2} />
                  )}
                  <ChevronDown size={13} color="rgba(255,255,255,0.55)" />
                </div>
                <div className="sh-deck-type-row">
                  <span className="sh-deck-tile-label">{activeVideoType.shortLabel}</span>
                </div>
              </button>

              {/* Slots 2-9: 8 维导演要素 */}
              {DIRECTOR_SLOTS.map((slot) => {
                const Icon = SLOT_ICONS[slot.key]
                const val = directorTags[slot.key]
                const isOpen = openMenu === 'direction' && activeSlot === slot.key
                return (
                  <div
                    key={slot.key}
                    role="button"
                    tabIndex={0}
                    className={`sh-deck-tile ${val ? 'is-filled' : ''} ${isOpen ? 'is-open' : ''}`}
                    style={{ ['--tile-accent' as string]: slot.accent }}
                    onClick={() => handleOpenSlot(slot.key)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        handleOpenSlot(slot.key)
                      }
                    }}
                    aria-expanded={isOpen}
                  >
                    <div className="sh-deck-tile-top">
                      <Icon
                        size={14}
                        strokeWidth={1.9}
                        color={val ? slot.accent : 'currentColor'}
                      />
                      {val ? (
                        <button
                          type="button"
                          className="sh-deck-clear"
                          title={`清除${slot.label}`}
                          aria-label={`清除${slot.label}`}
                          onClick={(e) => {
                            e.stopPropagation()
                            onSetDirectorTag(slot.key, null)
                          }}
                        >
                          <X size={10} strokeWidth={2.4} />
                        </button>
                      ) : null}
                    </div>
                    <span className="sh-deck-tile-label" title={val || slot.tileLabel}>
                      {val || slot.tileLabel}
                    </span>
                  </div>
                )
              })}
            </div>

            {/* 附件参考条（导入或套用做同款参考帧后显示） */}
            {attachments.length > 0 && (
              <div className="sh-attach-strip" aria-label="已导入参考素材">
                {attachments.map((att) => (
                  <div key={att.id} className="sh-attach-chip">
                    {att.kind === 'image' ? (
                      <img src={att.url} alt={att.name} className="sh-attach-thumb" />
                    ) : (
                      <span
                        className="sh-attach-thumb"
                        style={{ display: 'grid', placeItems: 'center', color: '#4bb8a9' }}
                      >
                        <Film size={13} />
                      </span>
                    )}
                    <span
                      style={{
                        maxWidth: 118,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {att.name}
                    </span>
                    <button
                      type="button"
                      className="sh-attach-rm"
                      aria-label={`移除 ${att.name}`}
                      onClick={() => onRemoveAttachment(att.id)}
                    >
                      <X size={11} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Row 2: 提示词主输入区 + 一键复制微按钮 */}
            <div className="sh-prompt-wrap">
              <textarea
                ref={textareaRef}
                className="sh-prompt-input"
                value={prompt}
                onChange={(e) => handlePromptInput(e.target.value)}
                onFocus={() => {
                  setFocused(true)
                  onFocusChange?.(true)
                }}
                onBlur={() => {
                  setFocused(false)
                  onFocusChange?.(false)
                }}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                    e.preventDefault()
                    onGenerate()
                  }
                }}
                rows={2}
                placeholder="描述你的镜头画面、动作节奏或剧情，输入 @ 引用角色与素材…"
                aria-label="输入影视镜头提示词"
              />
              {prompt.trim().length > 0 && (
                <button
                  type="button"
                  className={`sh-prompt-copy-btn ${promptCopied ? 'is-copied' : ''}`}
                  title="一键复制当前提示词与导演参数"
                  aria-label="一键复制当前提示词"
                  onClick={onCopyCurrentPrompt}
                >
                  {promptCopied ? <Check size={12} strokeWidth={2.4} /> : <Copy size={12} strokeWidth={2} />}
                  <span>{promptCopied ? '已复制' : '复制提示词'}</span>
                </button>
              )}
            </div>

            {/* Row 3: 底部参数栏 & 主生成按钮（桌面端严格单行齐平） */}
            <div className="sh-toolbar">
              <div className="sh-toolbar-left">
                {/* + 导入参考 / @ 引用资产 */}
                <div className="sh-tool-group">
                  <button
                    type="button"
                    className="sh-icon-btn"
                    title="导入参考图片或视频"
                    aria-label="导入参考图片或视频"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Plus size={14} strokeWidth={2.2} />
                  </button>
                  <span className="sh-tool-divider" aria-hidden="true" />
                  <button
                    type="button"
                    className="sh-icon-btn"
                    title="输入 @ 引用角色、场景或道具资产"
                    aria-label="引用项目资产"
                    onClick={() => {
                      toggleMenu('mention')
                      onTriggerPulse?.()
                    }}
                  >
                    <AtSign size={13} strokeWidth={2} />
                  </button>
                </div>

                {/* 模型选择器（锚定在按钮正上方，不顶出视口） */}
                <div className="sh-pill-anchor">
                  <button
                    type="button"
                    className={`sh-param-pill ${openMenu === 'model' ? 'is-open' : ''}`}
                    onClick={() => toggleMenu('model')}
                    aria-expanded={openMenu === 'model'}
                  >
                    <ModelBrandIcon vendor={activeModel.vendor} size={16} />
                    <span>{activeModel.shortName || activeModel.name}</span>
                    {activeModel.backendReady && <span className="sh-live-dot" title="平台已接通" />}
                    <ChevronDown size={12} color="rgba(255,255,255,0.55)" />
                  </button>

                  <AnimatePresence>
                    {openMenu === 'model' && (
                      <motion.div
                        key="model-pop"
                        className="sh-popover sh-model-pop"
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: 6 }}
                        transition={{ duration: 0.17, ease: [0.22, 1, 0.36, 1] }}
                        role="dialog"
                        aria-label="选择生成模型"
                      >
                        <div className="sh-model-head">
                          <div className="sh-modality-tabs" role="tablist">
                            <button
                              type="button"
                              role="tab"
                              aria-selected={modelModality === 'VIDEO'}
                              className={`sh-modality-tab ${modelModality === 'VIDEO' ? 'is-active' : ''}`}
                              onClick={() => {
                                setModelModality('VIDEO')
                                setVendorTab('all')
                              }}
                            >
                              视频模型
                            </button>
                            <button
                              type="button"
                              role="tab"
                              aria-selected={modelModality === 'IMAGE'}
                              className={`sh-modality-tab ${modelModality === 'IMAGE' ? 'is-active' : ''}`}
                              onClick={() => {
                                setModelModality('IMAGE')
                                setVendorTab('all')
                              }}
                            >
                              图像模型
                            </button>
                          </div>
                          <span className="sh-model-count sh-tabular">{filteredModels.length} 款模型</span>
                        </div>

                        <div className="sh-model-tabs">
                          {vendorOptions.map((v) => (
                            <button
                              key={v.id}
                              type="button"
                              className={`sh-model-tab ${vendorTab === v.id ? 'is-active' : ''}`}
                              onClick={() => setVendorTab(v.id)}
                            >
                              {v.label}
                            </button>
                          ))}
                        </div>

                        <div className="sh-model-list">
                          {filteredModels.map((item) => {
                            const isSelected = item.id === activeModel.id
                            return (
                              <button
                                key={item.id}
                                type="button"
                                className={`sh-model-row ${isSelected ? 'is-selected' : ''}`}
                                onClick={() => {
                                  onSelectModel(item)
                                  setOpenMenu(null)
                                }}
                              >
                                <div className="sh-model-ico-box">
                                  <ModelBrandIcon vendor={item.vendor} size={20} />
                                </div>
                                <div className="sh-model-info">
                                  <div className="sh-model-title-line">
                                    <span className="sh-model-name">{item.name}</span>
                                    <span
                                      className={`sh-model-state ${item.backendReady ? 'is-ready' : 'is-planned'}`}
                                    >
                                      {item.backendReady ? '已接通' : '规划中'}
                                    </span>
                                  </div>
                                  <span className="sh-model-desc">{item.summary}</span>
                                </div>
                                <div className="sh-model-right sh-tabular">
                                  <span>{item.eta}</span>
                                  <span style={{ color: '#f4f4f2', fontWeight: 700 }}>⚡{item.cost}</span>
                                </div>
                              </button>
                            )
                          })}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                {/* 参考模式 */}
                <div className="sh-pill-anchor">
                  <button
                    type="button"
                    className={`sh-param-pill ${openMenu === 'refMode' ? 'is-open' : ''}`}
                    onClick={() => toggleMenu('refMode')}
                    aria-expanded={openMenu === 'refMode'}
                  >
                    <Layers size={12} strokeWidth={2} color="#a5a5af" />
                    <span>{activeRefModeMeta.label}</span>
                  </button>
                  {openMenu === 'refMode' && (
                    <div className="sh-popover sh-simple-pop" role="listbox" aria-label="参考模式">
                      {REFERENCE_MODE_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          className={`sh-pop-row ${referenceMode === opt.id ? 'is-selected' : ''}`}
                          onClick={() => {
                            onSelectReferenceMode(opt.id)
                            setOpenMenu(null)
                          }}
                        >
                          <span style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                            <span>{opt.label}</span>
                            <span className="sh-pop-sub">{opt.desc}</span>
                          </span>
                          {referenceMode === opt.id && <Check size={13} color="#4bb8a9" />}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* 时长（视频模型显示） */}
                {isVideoModel && (
                  <div className="sh-pill-anchor">
                    <button
                      type="button"
                      className={`sh-param-pill sh-tabular ${openMenu === 'duration' ? 'is-open' : ''}`}
                      onClick={() => toggleMenu('duration')}
                      aria-expanded={openMenu === 'duration'}
                    >
                      <Clock size={12} strokeWidth={2} color="#a5a5af" />
                      <span>{durationSec}s</span>
                    </button>
                    {openMenu === 'duration' && (
                      <div className="sh-popover sh-duration-pop" role="dialog" aria-label="调节生成时长">
                        <div className="sh-duration-head">
                          <span>镜头时长</span>
                          <span className="sh-tabular" style={{ color: '#4bb8a9' }}>
                            {durationSec} 秒
                          </span>
                        </div>
                        <input
                          type="range"
                          className="sh-range"
                          min={4}
                          max={15}
                          step={1}
                          value={durationSec}
                          onChange={(e) => onDurationChange(Number(e.target.value))}
                          aria-label="视频时长秒数"
                        />
                        <div className="sh-duration-marks sh-tabular">
                          <span>4s</span>
                          <span>8s</span>
                          <span>10s</span>
                          <span>15s</span>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* 清晰度 */}
                <div className="sh-pill-anchor">
                  <button
                    type="button"
                    className={`sh-param-pill sh-tabular ${openMenu === 'quality' ? 'is-open' : ''}`}
                    onClick={() => toggleMenu('quality')}
                    aria-expanded={openMenu === 'quality'}
                  >
                    <span>{quality}</span>
                  </button>
                  {openMenu === 'quality' && (
                    <div className="sh-popover sh-simple-pop" role="listbox" aria-label="选择清晰度">
                      {QUALITY_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          className={`sh-pop-row ${quality === opt.id ? 'is-selected' : ''}`}
                          onClick={() => {
                            onQualityChange(opt.id)
                            setOpenMenu(null)
                          }}
                        >
                          <span className="sh-pop-row-left">
                            <span className="sh-tabular">{opt.label}</span>
                            <span className="sh-pop-sub">{opt.sub}</span>
                          </span>
                          {quality === opt.id && <Check size={13} color="#4bb8a9" />}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* 画幅比例 */}
                <div className="sh-pill-anchor">
                  <button
                    type="button"
                    className={`sh-param-pill ${openMenu === 'ratio' ? 'is-open' : ''}`}
                    onClick={() => toggleMenu('ratio')}
                    aria-expanded={openMenu === 'ratio'}
                  >
                    <span
                      className="sh-ratio-box"
                      style={{
                        width: Math.round(activeRatioMeta.w * 0.68),
                        height: Math.round(activeRatioMeta.h * 0.68),
                      }}
                      aria-hidden="true"
                    />
                    <span className={ratio === 'AUTO' ? '' : 'sh-tabular'}>
                      {activeRatioMeta.label}
                    </span>
                  </button>
                  {openMenu === 'ratio' && (
                    <div className="sh-popover sh-simple-pop" role="listbox" aria-label="选择画幅比例">
                      {ASPECT_RATIO_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          className={`sh-pop-row ${ratio === opt.id ? 'is-selected' : ''}`}
                          onClick={() => {
                            onRatioChange(opt.id)
                            setOpenMenu(null)
                          }}
                        >
                          <span className="sh-pop-row-left">
                            <span
                              className="sh-ratio-box"
                              style={{
                                width: Math.round(opt.w * 0.78),
                                height: Math.round(opt.h * 0.78),
                              }}
                              aria-hidden="true"
                            />
                            <span className={opt.id === 'AUTO' ? '' : 'sh-tabular'}>{opt.label}</span>
                          </span>
                          {ratio === opt.id && <Check size={13} color="#4bb8a9" />}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* 原生音频开关（视频模型显示） */}
                {isVideoModel && (
                  <button
                    type="button"
                    className={`sh-param-pill ${audioEnabled ? 'is-audio-on' : ''}`}
                    onClick={() => onAudioToggle()}
                    aria-pressed={audioEnabled}
                    title={audioEnabled ? '已开启原生音画同步' : '当前为静音纯画面'}
                  >
                    {audioEnabled ? <Volume2 size={12} strokeWidth={2} /> : <VolumeX size={12} strokeWidth={2} />}
                    <span>{audioEnabled ? '原生音' : '静音'}</span>
                  </button>
                )}
              </div>

              {/* 右侧：生成数量步进器 + 暖纸白主生成按钮 */}
              <div className="sh-toolbar-right">
                <div className="sh-stepper" aria-label="单次生成数量">
                  <button
                    type="button"
                    className="sh-stepper-btn"
                    disabled={batchCount <= 1}
                    onClick={() => onBatchCountChange(Math.max(1, batchCount - 1))}
                    aria-label="减少生成数量"
                  >
                    −
                  </button>
                  <span className="sh-stepper-val sh-tabular">{batchCount}</span>
                  <button
                    type="button"
                    className="sh-stepper-btn"
                    disabled={batchCount >= 4}
                    onClick={() => onBatchCountChange(Math.min(4, batchCount + 1))}
                    aria-label="增加生成数量"
                  >
                    +
                  </button>
                </div>

                <button
                  type="button"
                  className="sh-generate-btn"
                  disabled={submitting}
                  onClick={onGenerate}
                  title="立即创建并进入工作台（Ctrl + Enter）"
                >
                  {submitting ? (
                    <>
                      <Loader2 size={14} style={{ animation: 'spin 0.7s linear infinite' }} />
                      <span>创建中…</span>
                    </>
                  ) : (
                    <>
                      <span>开始创作</span>
                      <span className="sh-credit-chip sh-tabular">
                        <Zap size={11} fill="currentColor" strokeWidth={1.6} />
                        {totalCost}
                      </span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </motion.div>
        </>
      )}
    </div>
  )
}
