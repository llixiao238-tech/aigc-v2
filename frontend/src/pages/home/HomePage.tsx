import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import {
  ArrowLeft,
  LayoutGrid,
  Mouse,
  Plus,
  Sparkles,
  X,
} from 'lucide-react'
import { useAuth } from '../../stores/auth'
import DirectorClapperMascot, { type MascotLifecycle } from '../workspace/DirectorClapperMascot'
import { findModelCatalogItem, type ModelCatalogItem } from '../workspace/modelCatalog'
import HomeCarouselBackground from './HomeCarouselBackground'
import HomeComposer, { type AttachedReference } from './HomeComposer'
import {
  SHOWCASE_REELS,
  TEMPLATE_CATEGORIES,
  VIDEO_TYPE_PRESETS,
  type AspectRatioOption,
  type DirectorSlotKey,
  type QualityOption,
  type ReferenceMode,
  type ShowcaseReelItem,
  type TemplateCategory,
  type VideoTypePreset,
} from './homeData'
import './home.css'

interface ToastNotice {
  id: number
  text: string
  actionLabel?: string
  actionPath?: string
  onAction?: () => void
}

const DEFAULT_VIDEO_MODEL = 'MiniMax-H3'
const DEFAULT_IMAGE_MODEL = 'doubao-seedream-5-0-pro-260628'

/** 跨环境可靠复制到剪贴板（兼容 Clipboard API 与 HTTP/内嵌 WebView 降级） */
async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // 降级到 execCommand
  }
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    ta.style.pointerEvents = 'none'
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(ta)
    return ok
  } catch {
    return false
  }
}

function formatReelPromptForCopy(reel: ShowcaseReelItem): string {
  const tags = Object.values(reel.directorTags).filter(Boolean)
  if (tags.length === 0) return reel.prompt
  return `${reel.prompt}\n【导演参数】${tags.join(' · ')}`
}

export default function HomePage() {
  const navigate = useNavigate()
  const { isAuthed, token, logout } = useAuth()

  const fileInputRef = useRef<HTMLInputElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const sampleIdxRef = useRef(0)
  const toastTimerRef = useRef<number | null>(null)
  const copyResetTimerRef = useRef<number | null>(null)
  const promptCopyTimerRef = useRef<number | null>(null)
  const attachmentUrlsRef = useRef<string[]>([])

  // 舞台模式：focus（欢迎卡 + 展开创作台）| browse（滚轮/拖拽全幅视频探索 + 紧凑/展开双态输入框）
  const [stageMode, setStageMode] = useState<'focus' | 'browse'>('focus')
  const [composerExpanded, setComposerExpanded] = useState<boolean>(true)
  const [category, setCategory] = useState<TemplateCategory>('all')

  // 一键复制即时反馈态
  const [copiedReelId, setCopiedReelId] = useState<string | null>(null)
  const [promptCopied, setPromptCopied] = useState(false)

  // 导演创作器状态
  const [prompt, setPrompt] = useState('')
  const [videoTypeId, setVideoTypeId] = useState<string>('cinema-film')
  const [directorTags, setDirectorTags] = useState<Partial<Record<DirectorSlotKey, string>>>({})
  const [modelId, setModelId] = useState<string>(DEFAULT_VIDEO_MODEL)
  const [referenceMode, setReferenceMode] = useState<ReferenceMode>('references')
  const [durationSec, setDurationSec] = useState<number>(10)
  const [quality, setQuality] = useState<QualityOption>('1080p')
  const [ratio, setRatio] = useState<AspectRatioOption>('16:9')
  const [audioEnabled, setAudioEnabled] = useState<boolean>(true)
  const [batchCount, setBatchCount] = useState<number>(1)
  const [attachments, setAttachments] = useState<AttachedReference[]>([])
  const [submitting, setSubmitting] = useState(false)

  // 导演小偶微反射状态
  const [mascotLifecycle, setMascotLifecycle] = useState<MascotLifecycle>('idle')
  const [isTyping, setIsTyping] = useState(false)
  const [typeBeatSeq, setTypeBeatSeq] = useState(0)
  const [triggerPulseSeq, setTriggerPulseSeq] = useState(0)
  const [inspectPulseSeq, setInspectPulseSeq] = useState(0)
  const [sendPulseSeq, setSendPulseSeq] = useState(0)
  const [confirmPulseSeq, setConfirmPulseSeq] = useState(0)

  // 顶部非阻塞反馈胶囊
  const [toast, setToast] = useState<ToastNotice | null>(null)

  const showToast = useCallback(
    (
      text: string,
      actionLabel?: string,
      actionPath?: string,
      durationMs = 4200,
      onAction?: () => void,
    ) => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current)
      }
      setToast({ id: Date.now(), text, actionLabel, actionPath, onAction })
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null)
        toastTimerRef.current = null
      }, durationMs)
    },
    [],
  )

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
      if (copyResetTimerRef.current) window.clearTimeout(copyResetTimerRef.current)
      if (promptCopyTimerRef.current) window.clearTimeout(promptCopyTimerRef.current)
      attachmentUrlsRef.current.forEach((u) => URL.revokeObjectURL(u))
    }
  }, [])

  // 核心滚轮切入交互：一滚滚轮即退去欢迎卡、将底部输入框收为紧凑胶囊，释放全屏探索背景视频墙
  const handleWheelEngage = useCallback(() => {
    setStageMode('browse')
    setComposerExpanded(false)
  }, [])

  const handleEnterBrowse = useCallback(() => {
    setStageMode('browse')
    setComposerExpanded(false)
  }, [])

  const handleReturnFocus = useCallback(() => {
    setStageMode('focus')
    setComposerExpanded(true)
  }, [])

  const handleSelectVideoType = useCallback((preset: VideoTypePreset) => {
    setVideoTypeId(preset.id)
    setRatio(preset.ratio)
    setDurationSec(preset.duration)
    setModelId((prev) => {
      const current = findModelCatalogItem(prev)
      if (preset.modality === 'IMAGE' && current?.outputKind !== 'IMAGE') {
        return DEFAULT_IMAGE_MODEL
      }
      if (preset.modality === 'VIDEO' && current?.outputKind === 'IMAGE') {
        return DEFAULT_VIDEO_MODEL
      }
      return prev
    })
    setInspectPulseSeq((n) => n + 1)
  }, [])

  const handleSetDirectorTag = useCallback((key: DirectorSlotKey, value: string | null) => {
    setDirectorTags((prev) => {
      const next = { ...prev }
      if (!value) {
        delete next[key]
      } else {
        next[key] = value
      }
      return next
    })
  }, [])

  const handleClearAllTags = useCallback(() => {
    setDirectorTags({})
  }, [])

  const handleSelectModel = useCallback((model: ModelCatalogItem) => {
    setModelId(model.id)
    setInspectPulseSeq((n) => n + 1)
  }, [])

  const handleAttachFiles = useCallback(
    (files: FileList | null) => {
      if (!files || files.length === 0) return
      const created: AttachedReference[] = []
      Array.from(files)
        .slice(0, 6)
        .forEach((file, idx) => {
          const url = URL.createObjectURL(file)
          attachmentUrlsRef.current.push(url)
          created.push({
            id: `${Date.now()}-${idx}-${file.name}`,
            name: file.name,
            url,
            kind: file.type.startsWith('video/') ? 'video' : 'image',
            isLocalObjectUrl: true,
          })
        })
      setAttachments((prev) => [...prev, ...created].slice(0, 6))
      setComposerExpanded(true)
      setInspectPulseSeq((n) => n + 1)
      showToast(`已导入 ${created.length} 份参考素材，生成时将自动锁定视觉一致性`)
      textareaRef.current?.focus()
    },
    [showToast],
  )

  const handleRemoveAttachment = useCallback((id: string) => {
    setAttachments((prev) => {
      const target = prev.find((item) => item.id === id)
      if (target && target.isLocalObjectUrl) {
        URL.revokeObjectURL(target.url)
        attachmentUrlsRef.current = attachmentUrlsRef.current.filter((u) => u !== target.url)
      }
      return prev.filter((item) => item.id !== id)
    })
  }, [])

  // 「做同款」：展开完整创作台，回填提示词、导演参数、模型规格与镜头参考帧
  const applyReelToComposer = useCallback(
    (reel: ShowcaseReelItem, toastPrefix: string) => {
      setPrompt(reel.prompt)
      setModelId(reel.modelId)
      setVideoTypeId(reel.videoTypeId)
      setRatio(reel.ratio)
      setDurationSec(reel.durationSec)
      setAudioEnabled(reel.hasAudio)
      setDirectorTags({ ...reel.directorTags })
      setComposerExpanded(true)
      setAttachments((prev) => {
        const userUploads = prev.filter((item) => item.isLocalObjectUrl)
        const refChip: AttachedReference = {
          id: `reel-ref-${reel.id}`,
          name: `参考帧 · ${reel.title}`,
          url: reel.image,
          kind: 'image',
          isLocalObjectUrl: false,
        }
        return [refChip, ...userUploads].slice(0, 6)
      })
      setInspectPulseSeq((n) => n + 1)
      showToast(`${toastPrefix}「${reel.title}」，可直接调整镜头参数或一键复制`)
      window.setTimeout(() => {
        textareaRef.current?.focus()
      }, 80)
    },
    [showToast],
  )

  // 一键复制单张视频卡片的完整提示词
  const handleCopyReelPrompt = useCallback(
    async (reel: ShowcaseReelItem) => {
      const text = formatReelPromptForCopy(reel)
      await copyTextToClipboard(text)
      setCopiedReelId(reel.id)
      setInspectPulseSeq((n) => n + 1)
      if (copyResetTimerRef.current) window.clearTimeout(copyResetTimerRef.current)
      copyResetTimerRef.current = window.setTimeout(() => {
        setCopiedReelId(null)
        copyResetTimerRef.current = null
      }, 2200)
      showToast(
        `已一键复制「${reel.title}」完整提示词`,
        '套用做同款',
        undefined,
        3600,
        () => applyReelToComposer(reel, '已套用模板'),
      )
    },
    [applyReelToComposer, showToast],
  )

  // 一键复制当前输入框内的提示词与导演参数
  const handleCopyCurrentPrompt = useCallback(async () => {
    const trimmed = prompt.trim()
    const tagValues = Object.values(directorTags).filter(Boolean)
    const fullText = [trimmed, tagValues.length > 0 ? `【导演参数】${tagValues.join(' · ')}` : '']
      .filter(Boolean)
      .join('\n')
    if (!fullText) return
    await copyTextToClipboard(fullText)
    setPromptCopied(true)
    if (promptCopyTimerRef.current) window.clearTimeout(promptCopyTimerRef.current)
    promptCopyTimerRef.current = window.setTimeout(() => {
      setPromptCopied(false)
      promptCopyTimerRef.current = null
    }, 2000)
    showToast('已复制当前提示词与导演参数到剪贴板', undefined, undefined, 2800)
  }, [directorTags, prompt, showToast])

  const handleRemix = useCallback(
    (reel: ShowcaseReelItem) => {
      applyReelToComposer(reel, '已套用模板')
    },
    [applyReelToComposer],
  )

  const handleTrySample = useCallback(() => {
    const featured = SHOWCASE_REELS.filter((r) => r.featured)
    const pool = featured.length > 0 ? featured : SHOWCASE_REELS
    const pick = pool[sampleIdxRef.current % pool.length]
    sampleIdxRef.current += 1
    applyReelToComposer(pick, '已载入演示片段')
  }, [applyReelToComposer])

  const handleGenerate = useCallback(async () => {
    const trimmed = prompt.trim()
    const tagPairs = Object.entries(directorTags).filter(([, val]) => Boolean(val))

    if (!trimmed && tagPairs.length === 0 && attachments.length === 0) {
      setMascotLifecycle('error')
      window.setTimeout(() => setMascotLifecycle('idle'), 800)
      showToast('先输入一句画面灵感，或滑动鼠标滚轮挑选灵感模板')
      setComposerExpanded(true)
      textareaRef.current?.focus()
      return
    }

    const activeModel = findModelCatalogItem(modelId)
    const activeType =
      VIDEO_TYPE_PRESETS.find((p) => p.id === videoTypeId) ?? VIDEO_TYPE_PRESETS[0]
    const tagSummary = tagPairs.map(([, val]) => val).join(' · ')
    const compiledStory = [trimmed, tagSummary ? `【导演参数】${tagSummary}` : '']
      .filter(Boolean)
      .join('\n')

    const specParts = [
      activeModel?.shortName || activeModel?.name || modelId,
      ratio === 'AUTO' ? '自动画幅' : ratio,
      activeModel?.outputKind === 'IMAGE' ? quality : `${durationSec}s · ${quality}`,
    ]

    setSendPulseSeq((n) => n + 1)

    const persistSeed = () => {
      try {
        sessionStorage.setItem(
          'aigc_home_seed_prompt',
          JSON.stringify({
            prompt: trimmed,
            directorTags,
            modelId,
            videoTypeId,
            ratio,
            durationSec,
            quality,
            referenceMode,
            audioEnabled,
            batchCount,
            createdAt: Date.now(),
          }),
        )
      } catch {
        // 忽略隐私模式限制
      }
    }

    // 访客态：直接组装方案并提示登录入口，零 401 强制跳出
    if (!isAuthed || !token) {
      persistSeed()
      setConfirmPulseSeq((n) => n + 1)
      showToast(
        `分镜创作指令已就绪（${specParts.join(' · ')}）`,
        '登录进入工作台',
        '/login',
        6200,
      )
      return
    }

    // 已登录态：直连建项 API；若本地登录态已过期（401）或后端暂未启动，优雅降级不强制跳走
    setSubmitting(true)
    setMascotLifecycle('working')
    try {
      const cleanNameBase = (trimmed || activeType.label).replace(/[\r\n@]/g, ' ').trim()
      const projectName =
        cleanNameBase.length > 20 ? `${cleanNameBase.slice(0, 20)}…` : cleanNameBase
      const mappedAspectRatio =
        ratio === '9:16' || ratio === '3:4' ? 'RATIO_9_16' : 'RATIO_16_9'
      const mappedShowType =
        activeType.id === 'guofeng-anime' ? 'ANIMATION' : 'LIVE_ACTION'

      const res = await fetch('/api/workshop/projects', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name: projectName,
          aspectRatio: mappedAspectRatio,
          showType: mappedShowType,
          styleKey: activeType.styleKey,
          styleSkillId: null,
          lightingSkillId: null,
          textureSkillId: null,
          episodeCount: 1,
          episodeDuration: durationSec,
          story: compiledStory,
        }),
      })

      if (res.status === 401) {
        logout()
        persistSeed()
        setMascotLifecycle('idle')
        setConfirmPulseSeq((n) => n + 1)
        showToast(
          `分镜创作指令已就绪（${specParts.join(' · ')}）`,
          '登录进入工作台',
          '/login',
          6200,
        )
        return
      }

      if (!res.ok) {
        persistSeed()
        setMascotLifecycle('idle')
        showToast(
          `分镜方案已暂存（${specParts.join(' · ')}），后端服务就绪后可直接创建`,
          undefined,
          undefined,
          5200,
        )
        return
      }

      const created = (await res.json()) as { id: number; name: string }
      persistSeed()
      setMascotLifecycle('done')
      navigate(`/workshop/${created.id}/workspace`)
    } catch {
      persistSeed()
      setMascotLifecycle('idle')
      showToast(
        `分镜方案已暂存（${specParts.join(' · ')}），等待连接创作服务`,
        undefined,
        undefined,
        5200,
      )
    } finally {
      setSubmitting(false)
    }
  }, [
    attachments.length,
    audioEnabled,
    batchCount,
    directorTags,
    durationSec,
    isAuthed,
    logout,
    modelId,
    navigate,
    prompt,
    quality,
    ratio,
    referenceMode,
    showToast,
    token,
    videoTypeId,
  ])

  const isCompactComposer = stageMode === 'browse' && !composerExpanded

  return (
    <div className="sh-root">
      {/* 1. 2D 鼠标滚轮 & 拖拽驱动的无限径向透视视频画布 */}
      <HomeCarouselBackground
        mode={stageMode}
        category={category}
        composerExpanded={composerExpanded}
        copiedReelId={copiedReelId}
        onWheelEngage={handleWheelEngage}
        onRemix={handleRemix}
        onCopyPrompt={handleCopyReelPrompt}
      />

      {/* 2. Browse 模式顶部居中悬浮分类筛选栏（全宽 Flex 居中，避免 transform 偏移） */}
      <AnimatePresence>
        {stageMode === 'browse' && (
          <div className="sh-browse-bar-wrap">
            <motion.div
              key="browse-bar"
              className="sh-browse-bar"
              initial={{ opacity: 0, y: -12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            >
              <div className="sh-browse-top-pill">
                <span className="sh-browse-brand">
                  <span className="sh-live-dot" aria-hidden="true" />
                  <span>AIGC STUDIO PRO</span>
                </span>
                <span className="sh-browse-hint">
                  <Mouse size={11} />
                  <span>滚轮或拖拽探索 · 点卡片居中 / 复制</span>
                </span>
                <button
                  type="button"
                  className="sh-browse-action"
                  onClick={handleReturnFocus}
                >
                  <ArrowLeft size={12} />
                  <span>返回创作台</span>
                </button>
              </div>

              <div className="sh-cat-rail" role="tablist" aria-label="影视模板分类">
                {TEMPLATE_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    role="tab"
                    aria-selected={category === cat.id}
                    className={`sh-cat-pill ${category === cat.id ? 'is-active' : ''}`}
                    onClick={() => setCategory(cat.id)}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* 3. 顶部居中非阻塞反馈胶囊（Toast，同样采用全宽 Flex 居中） */}
      <AnimatePresence>
        {toast && (
          <div className={`sh-toast-wrap ${stageMode === 'browse' ? 'is-browse' : ''}`}>
            <motion.div
              key={toast.id}
              className="sh-toast"
              role="status"
              aria-live="polite"
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            >
              <span className="sh-live-dot" aria-hidden="true" />
              <span>{toast.text}</span>
              {toast.actionLabel && (toast.actionPath || toast.onAction) && (
                <button
                  type="button"
                  className="sh-toast-cta"
                  onClick={() => {
                    if (toast.onAction) {
                      toast.onAction()
                    } else if (toast.actionPath) {
                      navigate(toast.actionPath)
                    }
                  }}
                >
                  {toast.actionLabel}
                </button>
              )}
              <button
                type="button"
                className="sh-attach-rm"
                aria-label="关闭提示"
                onClick={() => setToast(null)}
              >
                <X size={12} />
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* 4. 前景主舞台：居中欢迎卡（Focus 模式）+ 底部双态导演创作输入框 */}
      <div className="sh-foreground">
        <div className="sh-hero-slot">
          <AnimatePresence>
            {stageMode === 'focus' && (
              <motion.section
                key="welcome-card"
                className="sh-welcome-card"
                aria-label="AIGC Studio Pro 创作欢迎卡"
                initial={{ opacity: 0, y: 14, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -12, scale: 0.96 }}
                transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
              >
                <div className="sh-emblem-frame">
                  <DirectorClapperMascot
                    lifecycle={mascotLifecycle}
                    isTyping={isTyping}
                    typeBeatSeq={typeBeatSeq}
                    triggerPulseSeq={triggerPulseSeq}
                    inspectPulseSeq={inspectPulseSeq}
                    sendPulseSeq={sendPulseSeq}
                    confirmPulseSeq={confirmPulseSeq}
                    size={38}
                  />
                </div>

                <h1 className="sh-welcome-title">AIGC STUDIO PRO</h1>
                <p className="sh-welcome-sub">
                  多模态 AI 影视创作台，滚动滚轮即可畅游灵感片库
                </p>

                <button
                  type="button"
                  className="sh-sample-link"
                  onClick={handleTrySample}
                >
                  <Sparkles size={13} strokeWidth={2} />
                  <span>试看演示片段</span>
                </button>

                <div className="sh-welcome-actions">
                  <button
                    type="button"
                    className="sh-btn-paper"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Plus size={15} strokeWidth={2.4} />
                    <span>导入参考素材</span>
                  </button>
                  <button
                    type="button"
                    className="sh-btn-obsidian"
                    onClick={handleEnterBrowse}
                  >
                    <LayoutGrid size={15} strokeWidth={2} />
                    <span>浏览灵感模板</span>
                  </button>
                </div>
              </motion.section>
            )}
          </AnimatePresence>
        </div>

        {/* 底部双态导演创作输入框（滚轮探索态自动收为紧凑胶囊，点击或做同款立即展开） */}
        <HomeComposer
          collapsed={isCompactComposer}
          onExpand={() => setComposerExpanded(true)}
          prompt={prompt}
          onPromptChange={setPrompt}
          onCopyCurrentPrompt={handleCopyCurrentPrompt}
          promptCopied={promptCopied}
          videoTypeId={videoTypeId}
          onSelectVideoType={handleSelectVideoType}
          directorTags={directorTags}
          onSetDirectorTag={handleSetDirectorTag}
          onClearAllTags={handleClearAllTags}
          modelId={modelId}
          onSelectModel={handleSelectModel}
          referenceMode={referenceMode}
          onSelectReferenceMode={setReferenceMode}
          durationSec={durationSec}
          onDurationChange={setDurationSec}
          quality={quality}
          onQualityChange={setQuality}
          ratio={ratio}
          onRatioChange={setRatio}
          audioEnabled={audioEnabled}
          onAudioToggle={(next) => setAudioEnabled((prev) => (next === undefined ? !prev : next))}
          batchCount={batchCount}
          onBatchCountChange={setBatchCount}
          attachments={attachments}
          onAttachFiles={handleAttachFiles}
          onRemoveAttachment={handleRemoveAttachment}
          fileInputRef={fileInputRef}
          textareaRef={textareaRef}
          submitting={submitting}
          onGenerate={handleGenerate}
          onFocusChange={setIsTyping}
          onTypeBeat={() => setTypeBeatSeq((n) => n + 1)}
          onTriggerPulse={() => setTriggerPulseSeq((n) => n + 1)}
        />
      </div>
    </div>
  )
}
