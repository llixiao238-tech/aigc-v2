import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { X } from 'lucide-react'
import { useAuth } from '../../stores/auth'
import {
  alignMediaParamsForModel,
  findModelCatalogItem,
  type ModelCatalogItem,
} from '../workspace/modelCatalog'
import HomeComposer from './HomeComposer'
import { HomeHeroRow, HomeWaterfallBlock } from './HomeFeedCards'
import type { HomeMediaParams } from './HomeMediaControls'
import {
  AGENT_REF_MAP,
  HOME_FEED_BLOCKS,
  type HomeComposerSeed,
  type HomeUserRef,
} from './homeData'
import './home.css'

interface ToastNotice {
  id: number
  text: string
  actionLabel?: string
  actionPath?: string
}

const DEFAULT_MEDIA_PARAMS: HomeMediaParams = {
  model: 'doubao-seedream-5-5-261028',
  ratio: '16:9',
  resolution: '2K',
  durationSec: 5,
  audioOn: true,
}

export default function HomePage() {
  const navigate = useNavigate()
  const { isAuthed, token, logout } = useAuth()

  const scrollRef = useRef<HTMLDivElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const toastTimerRef = useRef<number | null>(null)
  const pickTimerRef = useRef<number | null>(null)
  const localObjectUrlsRef = useRef<string[]>([])

  // 默认态：单行呼吸长条（提示词输入或点击作品卡片后平滑展开为修长横条工作态）
  const [composerExpanded, setComposerExpanded] = useState(false)
  const [pulseSeq, setPulseSeq] = useState(0)
  const [pickedCardId, setPickedCardId] = useState<string | null>(null)

  const [prompt, setPrompt] = useState('')
  const [mediaParams, setMediaParams] = useState<HomeMediaParams>(DEFAULT_MEDIA_PARAMS)
  const [userRefs, setUserRefs] = useState<HomeUserRef[]>([])
  const [agentRefIds, setAgentRefIds] = useState<string[]>([])
  const [submitting, setSubmitting] = useState(false)
  const [toast, setToast] = useState<ToastNotice | null>(null)

  const showToast = useCallback(
    (text: string, actionLabel?: string, actionPath?: string, durationMs = 3400) => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
      setToast({ id: Date.now(), text, actionLabel, actionPath })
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
      if (pickTimerRef.current) window.clearTimeout(pickTimerRef.current)
      localObjectUrlsRef.current.forEach((u) => URL.revokeObjectURL(u))
    }
  }, [])

  // 上下滑动丝滑强呼吸感入场 / 退场动效（连续 rAF 丝绒阻尼 + 3D 景深仰俯 + 逐列波纹错峰）
  useEffect(() => {
    const scroller = scrollRef.current
    if (!scroller) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    interface BreathState {
      el: HTMLElement
      col: number
      o: number
      y: number
      s: number
      rx: number
      to: number
      ty: number
      ts: number
      trx: number
    }

    const states: BreathState[] = Array.from(
      scroller.querySelectorAll<HTMLElement>('[data-breath-item]'),
    ).map((el) => ({
      el,
      col: Number(el.dataset.breathCol || '0') || 0,
      o: 1,
      y: 0,
      s: 1,
      rx: 0,
      to: 1,
      ty: 0,
      ts: 1,
      trx: 0,
    }))

    let rafId: number | null = null

    const applyVisual = (st: BreathState) => {
      st.el.style.opacity = st.o.toFixed(3)
      st.el.style.transform = `perspective(1200px) translate3d(0, ${st.y.toFixed(1)}px, 0) scale(${st.s.toFixed(4)}) rotateX(${st.rx.toFixed(2)}deg)`
    }

    const computeTargets = (snap: boolean) => {
      const sRect = scroller.getBoundingClientRect()
      const vh = Math.max(1, sRect.height)
      const enterBand = vh * 0.56
      const exitBand = vh * 0.44

      for (const st of states) {
        const r = st.el.getBoundingClientRect()
        const relTop = r.top - sRect.top
        const relBot = r.bottom - sRect.top
        const stagger = st.col * 46

        const enterRaw = Math.max(0, Math.min(1, (vh + 36 - (relTop + stagger)) / enterBand))
        const exitRaw = Math.max(0, Math.min(1, (relBot + 28) / exitBand))
        const raw = Math.min(enterRaw, exitRaw)
        const eased = raw * raw * (3 - 2 * raw)

        st.to = 0.04 + 0.96 * eased
        if (enterRaw < exitRaw) {
          st.ts = 0.885 + 0.115 * eased
          st.ty = (1 - eased) * 58
          st.trx = (1 - eased) * 5.2
        } else if (exitRaw < enterRaw) {
          st.ts = 0.905 + 0.095 * eased
          st.ty = -(1 - eased) * 32
          st.trx = -(1 - eased) * 3.8
        } else {
          st.ts = 1
          st.ty = 0
          st.trx = 0
        }

        if (snap) {
          st.o = st.to
          st.y = st.ty
          st.s = st.ts
          st.rx = st.trx
          applyVisual(st)
        }
      }
    }

    const tick = () => {
      let moving = false
      const damp = 0.125
      for (const st of states) {
        const doVal = st.to - st.o
        const dyVal = st.ty - st.y
        const dsVal = st.ts - st.s
        const drxVal = st.trx - st.rx
        if (
          Math.abs(doVal) > 0.002 ||
          Math.abs(dyVal) > 0.08 ||
          Math.abs(dsVal) > 0.0004 ||
          Math.abs(drxVal) > 0.02
        ) {
          st.o += doVal * damp
          st.y += dyVal * damp
          st.s += dsVal * damp
          st.rx += drxVal * damp
          moving = true
        } else {
          st.o = st.to
          st.y = st.ty
          st.s = st.ts
          st.rx = st.trx
        }
        applyVisual(st)
      }
      if (moving) {
        rafId = window.requestAnimationFrame(tick)
      } else {
        rafId = null
      }
    }

    const schedule = () => {
      computeTargets(false)
      if (rafId === null) {
        rafId = window.requestAnimationFrame(tick)
      }
    }

    computeTargets(true)
    scroller.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    return () => {
      scroller.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      if (rafId !== null) window.cancelAnimationFrame(rafId)
      for (const st of states) {
        st.el.style.opacity = ''
        st.el.style.transform = ''
      }
    }
  }, [])

  // 点击任意 Hero 或瀑布流卡片：直接将提示词、参考图、Agent 参考与模型规格载入底部输入框
  const handlePickCard = useCallback((seed: HomeComposerSeed, cardId: string) => {
    setPrompt(seed.prompt)
    setMediaParams((prev) => {
      const aligned = alignMediaParamsForModel(seed.modelId, {
        ratio: seed.ratio,
        resolution: seed.resolution,
        durationSec: seed.durationSec,
      })
      return {
        ...prev,
        model: seed.modelId,
        ratio: aligned.ratio || seed.ratio,
        resolution: aligned.resolution || seed.resolution,
        durationSec: aligned.durationSec ?? seed.durationSec,
        audioOn: seed.audioOn,
      }
    })
    setUserRefs((prev) => {
      const uploaded = prev.filter((item) => item.isLocalObjectUrl)
      return [...seed.userRefs, ...uploaded].slice(0, 6)
    })
    setAgentRefIds(seed.agentRefIds.slice(0, 5))
    setComposerExpanded(true)
    setPulseSeq((n) => n + 1)
    setPickedCardId(cardId)
    if (pickTimerRef.current) window.clearTimeout(pickTimerRef.current)
    pickTimerRef.current = window.setTimeout(() => {
      setPickedCardId(null)
      pickTimerRef.current = null
    }, 820)
    window.setTimeout(() => textareaRef.current?.focus(), 60)
  }, [])

  const handleSelectModel = useCallback((model: ModelCatalogItem) => {
    setMediaParams((prev) => {
      const aligned = alignMediaParamsForModel(model.id, {
        ratio: prev.ratio,
        resolution: prev.resolution,
        durationSec: prev.durationSec,
      })
      return {
        ...prev,
        model: model.id,
        ratio: aligned.ratio || prev.ratio,
        resolution: aligned.resolution || prev.resolution,
        durationSec: aligned.durationSec ?? prev.durationSec,
      }
    })
  }, [])

  const handleUpdateMediaParams = useCallback((patch: Partial<HomeMediaParams>) => {
    setMediaParams((prev) => ({ ...prev, ...patch }))
  }, [])

  const handleAttachFiles = useCallback(
    (files: FileList | null) => {
      if (!files || files.length === 0) return
      const created: HomeUserRef[] = Array.from(files)
        .slice(0, 6)
        .map((file, idx) => {
          const url = URL.createObjectURL(file)
          localObjectUrlsRef.current.push(url)
          return {
            id: `local-${Date.now()}-${idx}-${file.name}`,
            url,
            kind: file.type.startsWith('video/') ? 'video' : 'image',
            name: file.name,
            isLocalObjectUrl: true,
          }
        })
      setUserRefs((prev) => [...prev, ...created].slice(0, 6))
      setComposerExpanded(true)
      setPulseSeq((n) => n + 1)
    },
    [],
  )

  const handleRemoveUserRef = useCallback((id: string) => {
    setUserRefs((prev) => {
      const target = prev.find((item) => item.id === id)
      if (target?.isLocalObjectUrl) {
        URL.revokeObjectURL(target.url)
        localObjectUrlsRef.current = localObjectUrlsRef.current.filter((u) => u !== target.url)
      }
      return prev.filter((item) => item.id !== id)
    })
  }, [])

  const handleToggleAgentRef = useCallback((id: string) => {
    setAgentRefIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id].slice(0, 6),
    )
  }, [])

  const handleRemoveAgentRef = useCallback((id: string) => {
    setAgentRefIds((prev) => prev.filter((item) => item !== id))
  }, [])

  const handleClearAll = useCallback(() => {
    setPrompt('')
    setUserRefs((prev) => {
      prev.forEach((item) => {
        if (item.isLocalObjectUrl) {
          URL.revokeObjectURL(item.url)
          localObjectUrlsRef.current = localObjectUrlsRef.current.filter((u) => u !== item.url)
        }
      })
      return []
    })
    setAgentRefIds([])
    setComposerExpanded(false)
  }, [])

  const handleGenerate = useCallback(async () => {
    const trimmed = prompt.trim()
    if (!trimmed && userRefs.length === 0 && agentRefIds.length === 0) {
      setComposerExpanded(true)
      textareaRef.current?.focus()
      return
    }

    const activeModel = findModelCatalogItem(mediaParams.model)
    const isVideo = activeModel?.outputKind === 'VIDEO'
    const agentLabels = agentRefIds
      .map((id) => AGENT_REF_MAP.get(id)?.label)
      .filter((v): v is string => Boolean(v))

    const compiledStory = [trimmed, agentLabels.length ? `【参考设定】${agentLabels.join(' · ')}` : '']
      .filter(Boolean)
      .join('\n')

    const specLabel = [
      activeModel?.shortName || activeModel?.name || mediaParams.model,
      mediaParams.ratio,
      isVideo ? `${mediaParams.durationSec}s · ${mediaParams.resolution}` : mediaParams.resolution,
    ].join(' · ')

    const persistSeed = () => {
      try {
        sessionStorage.setItem(
          'aigc_home_seed_prompt',
          JSON.stringify({
            prompt: trimmed,
            agentRefLabels: agentLabels,
            userRefs: userRefs.filter((r) => !r.isLocalObjectUrl),
            modelId: mediaParams.model,
            ratio: mediaParams.ratio,
            resolution: mediaParams.resolution,
            durationSec: mediaParams.durationSec,
            audioEnabled: mediaParams.audioOn,
            createdAt: Date.now(),
          }),
        )
      } catch {
        // ignore storage quota errors
      }
    }

    if (!isAuthed || !token) {
      persistSeed()
      showToast(`创作指令已就绪（${specLabel}）`, '登录进入工作台', '/login', 5200)
      return
    }

    setSubmitting(true)
    try {
      const cleanNameBase = (trimmed || agentLabels[0] || '新创作项目').replace(/[\r\n@]/g, ' ').trim()
      const projectName = cleanNameBase.length > 20 ? `${cleanNameBase.slice(0, 20)}…` : cleanNameBase
      const mappedAspectRatio =
        mediaParams.ratio === '9:16' || mediaParams.ratio === '3:4' ? 'RATIO_9_16' : 'RATIO_16_9'

      const res = await fetch('/api/workshop/projects', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name: projectName,
          aspectRatio: mappedAspectRatio,
          showType: 'LIVE_ACTION',
          styleKey: 'realistic',
          styleSkillId: null,
          lightingSkillId: null,
          textureSkillId: null,
          episodeCount: 1,
          episodeDuration: mediaParams.durationSec,
          story: compiledStory,
        }),
      })

      if (res.status === 401) {
        logout()
        persistSeed()
        showToast(`创作指令已就绪（${specLabel}）`, '登录进入工作台', '/login', 5200)
        return
      }

      if (!res.ok) {
        persistSeed()
        showToast(`创作方案已暂存（${specLabel}）`, undefined, undefined, 4200)
        return
      }

      const created = (await res.json()) as { id: number }
      persistSeed()
      navigate(`/workshop/${created.id}`)
    } catch {
      persistSeed()
      showToast(`创作方案已暂存（${specLabel}）`, undefined, undefined, 4200)
    } finally {
      setSubmitting(false)
    }
  }, [agentRefIds, isAuthed, logout, mediaParams, navigate, prompt, showToast, token, userRefs])

  return (
    <div className="fh-root">
      {/* 顶部非阻塞纯黑白轻反馈胶囊 */}
      {toast && (
        <div className="fh-toast-wrap" role="status" aria-live="polite">
          <div className="fh-toast">
            <span className="fh-toast-dot" aria-hidden="true" />
            <span>{toast.text}</span>
            {toast.actionLabel && toast.actionPath && (
              <button
                type="button"
                className="fh-toast-cta"
                onClick={() => navigate(toast.actionPath!)}
              >
                {toast.actionLabel}
              </button>
            )}
            <button
              type="button"
              className="fh-toast-x"
              aria-label="关闭"
              onClick={() => setToast(null)}
            >
              <X size={12} />
            </button>
          </div>
        </div>
      )}

      {/* 纵向节律作品流（Hero 大画幅 + 右侧等高参考列 ↔ 紧缝双态瀑布流交替呈现） */}
      <div ref={scrollRef} className="fh-scroll">
        <div className="fh-stream">
          <header className="fh-wordmark-row">
            <span className="fh-wordmark">flow</span>
          </header>

          {HOME_FEED_BLOCKS.map((block) =>
            block.type === 'hero' ? (
              <HomeHeroRow
                key={block.item.id}
                item={block.item}
                justPicked={pickedCardId === block.item.id}
                onPick={handlePickCard}
              />
            ) : (
              <HomeWaterfallBlock
                key={block.id}
                items={block.items}
                pickedCardId={pickedCardId}
                onPick={handlePickCard}
              />
            ),
          )}
        </div>
      </div>

      {/* 底部柔和暗场遮罩 + 常驻呼吸感悬浮创作输入条 */}
      <div className="fh-bottom-veil" aria-hidden="true" />

      <HomeComposer
        expanded={composerExpanded}
        onExpandedChange={setComposerExpanded}
        pulseSeq={pulseSeq}
        prompt={prompt}
        onPromptChange={setPrompt}
        onClearAll={handleClearAll}
        mediaParams={mediaParams}
        onSelectModel={handleSelectModel}
        onUpdateMediaParams={handleUpdateMediaParams}
        userRefs={userRefs}
        onAttachFiles={handleAttachFiles}
        onRemoveUserRef={handleRemoveUserRef}
        agentRefIds={agentRefIds}
        onToggleAgentRef={handleToggleAgentRef}
        onRemoveAgentRef={handleRemoveAgentRef}
        fileInputRef={fileInputRef}
        textareaRef={textareaRef}
        submitting={submitting}
        onGenerate={handleGenerate}
        onToast={(msg) => showToast(msg)}
      />
    </div>
  )
}
