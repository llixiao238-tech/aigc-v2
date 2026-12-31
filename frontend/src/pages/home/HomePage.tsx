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
  HOME_FEED_BLOCKS,
  type AgentRefPreset,
  type CustomLightingPrompt,
  type HomeComposerSeed,
  type HomeUserRef,
} from './homeData'
import { DIRECTOR_HANDOFF_KEY } from './DirectorSpacePage'
import './home.css'

let cachedAgentRefMap: Map<string, AgentRefPreset> | null = null
let agentRefMapPromise: Promise<Map<string, AgentRefPreset>> | null = null

function loadAgentRefMap(): Promise<Map<string, AgentRefPreset>> {
  if (cachedAgentRefMap) return Promise.resolve(cachedAgentRefMap)
  if (!agentRefMapPromise) {
    agentRefMapPromise = import('./agentRefData').then((mod) => {
      cachedAgentRefMap = mod.AGENT_REF_MAP
      return mod.AGENT_REF_MAP
    })
  }
  return agentRefMapPromise
}

interface ToastNotice {
  id: number
  text: string
  actionLabel?: string
  actionPath?: string
}

const DIM_ORDER: Record<string, number> = {
  composition: 1,
  lighting: 2,
  color: 3,
  movement: 4,
  artStyle: 5,
}

const COMP_SUB_ORDER: Record<string, number> = {
  comp_shot_size: 1,
  comp_angle: 2,
  comp_framing: 3,
  comp_lens: 4,
}

/**
 * 白盒风格融合：按 5 大正交影视分镜语序（构图[景别/机位/框景/焦段] → 光影 → 色彩 → 运镜 → 画风）
 * 将用户画面草稿与已选风格词（含自定义 3D 光影）融合为完整通顺的提示词，供用户在输入框内肉眼审阅与编辑。
 */
function buildWhiteboxFusedPrompt(
  draft: string,
  presets: AgentRefPreset[],
  customLighting?: CustomLightingPrompt | null,
): string {
  const cleanDraft = draft.trim()
  if (presets.length === 0 && !customLighting) return cleanDraft

  const ordered = [...presets].sort((a, b) => {
    const oa = DIM_ORDER[a.dimensions[0]] ?? 99
    const ob = DIM_ORDER[b.dimensions[0]] ?? 99
    if (oa !== ob) return oa - ob
    return (COMP_SUB_ORDER[a.vsSubcat ?? ''] ?? 99) - (COMP_SUB_ORDER[b.vsSubcat ?? ''] ?? 99)
  })

  const directives = ordered
    .map((p) => {
      const text = (p.promptText || p.description || p.label).trim()
      return text.replace(/[。；;]+$/, '')
    })
    .filter(Boolean)

  if (customLighting?.promptZh) {
    directives.push(customLighting.promptZh.trim().replace(/[。；;]+$/, ''))
  }

  if (!cleanDraft) {
    return `${directives.join('；')}。`
  }

  const normalizedDraft = cleanDraft.replace(/[。；;]+$/, '')
  return `${normalizedDraft}。影像执行要求：${directives.join('；')}。`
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
  const wordmarkRef = useRef<HTMLSpanElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const toastTimerRef = useRef<number | null>(null)
  const pickTimerRef = useRef<number | null>(null)
  const localObjectUrlsRef = useRef<string[]>([])
  const pickReqSeqRef = useRef(0)

  // 默认态：单行呼吸长条（提示词输入或点击作品卡片后平滑展开为修长横条工作态）
  const [composerExpanded, setComposerExpanded] = useState(false)
  const [pulseSeq, setPulseSeq] = useState(0)
  const [pickedCardId, setPickedCardId] = useState<string | null>(null)

  const [prompt, setPrompt] = useState('')
  const [preMergePrompt, setPreMergePrompt] = useState<string | null>(null)
  const [fusing, setFusing] = useState(false)
  const [mediaParams, setMediaParams] = useState<HomeMediaParams>(DEFAULT_MEDIA_PARAMS)
  const [userRefs, setUserRefs] = useState<HomeUserRef[]>([])
  const [agentRefIds, setAgentRefIds] = useState<string[]>([])
  const [customLightingPrompt, setCustomLightingPrompt] = useState<CustomLightingPrompt | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [toast, setToast] = useState<ToastNotice | null>(null)

  // 持有最新 agentRefIds 引用，避免动态 import('./agentRefData') 异步回调捕获陈旧闭包
  const agentRefIdsRef = useRef<string[]>(agentRefIds)
  agentRefIdsRef.current = agentRefIds

  // 接收来自独立路由 /director-space 带回的风格组合与 3D 光影配置
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(DIRECTOR_HANDOFF_KEY)
      if (!raw) return
      sessionStorage.removeItem(DIRECTOR_HANDOFF_KEY)
      const parsed = JSON.parse(raw) as {
        agentRefIds?: string[]
        customLightingPrompt?: CustomLightingPrompt | null
      }
      if (Array.isArray(parsed.agentRefIds) && parsed.agentRefIds.length > 0) {
        agentRefIdsRef.current = parsed.agentRefIds
        setAgentRefIds(parsed.agentRefIds)
        setComposerExpanded(true)
      }
      if (parsed.customLightingPrompt) {
        setCustomLightingPrompt(parsed.customLightingPrompt)
        setComposerExpanded(true)
      }
    } catch {
      // ignore invalid handoff payload
    }
  }, [])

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

  // 上下滑动丝滑强呼吸感入场 / 退场动效：
  // - 严格读写分离（所有 getBoundingClientRect 在 rAF 读阶段批处理，不在 scroll 事件里同步触发布局回流）
  // - 仅对 IO 活跃视口窗口（~6–10 项）计算与写样式，静止/离屏项 0 样式写入
  // - 去除 .fh-wordmark 每帧 filter: blur() 光栅化开销，保留纯 GPU opacity + translate3d + scale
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
      lo: number
      ly: number
      ls: number
      lrx: number
    }

    const stateByEl = new Map<HTMLElement, BreathState>()
    const visibleStates = new Set<BreathState>()
    let states: BreathState[] = []
    let rafId: number | null = null
    let needsMeasure = true
    let wm = 0
    let wmTarget = 0
    let lastWm = -1

    const applyWordmark = () => {
      if (Math.abs(wm - lastWm) < 0.0005) return
      lastWm = wm
      const el = wordmarkRef.current
      if (!el) return
      const eased = wm * wm * (3 - 2 * wm)
      el.style.opacity = Math.max(0, 1 - Math.pow(eased, 1.15)).toFixed(3)
      el.style.transform = `translate3d(0, ${(eased * 12).toFixed(1)}px, 0) scale(${(1 - eased * 0.08).toFixed(4)})`
    }

    const applyVisual = (st: BreathState, force = false) => {
      if (
        !force &&
        Math.abs(st.o - st.lo) < 0.0008 &&
        Math.abs(st.y - st.ly) < 0.04 &&
        Math.abs(st.s - st.ls) < 0.0002 &&
        Math.abs(st.rx - st.lrx) < 0.01
      ) {
        return
      }
      st.lo = st.o
      st.ly = st.y
      st.ls = st.s
      st.lrx = st.rx
      st.el.style.opacity = st.o.toFixed(3)
      st.el.style.transform = `perspective(1200px) translate3d(0, ${st.y.toFixed(1)}px, 0) scale(${st.s.toFixed(4)}) rotateX(${st.rx.toFixed(2)}deg)`
    }

    const io = new IntersectionObserver(
      (entries) => {
        let changed = false
        for (const entry of entries) {
          const st = stateByEl.get(entry.target as HTMLElement)
          if (!st) continue
          if (entry.isIntersecting) {
            visibleStates.add(st)
            changed = true
          } else {
            visibleStates.delete(st)
          }
        }
        if (changed) {
          needsMeasure = true
          if (rafId === null) {
            rafId = window.requestAnimationFrame(tick)
          }
        }
      },
      { root: scroller, rootMargin: '240px 0px', threshold: 0 },
    )

    const collectStates = () => {
      io.disconnect()
      stateByEl.clear()
      visibleStates.clear()
      states = Array.from(scroller.querySelectorAll<HTMLElement>('[data-breath-item]')).map((el) => {
        const st: BreathState = {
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
          lo: -1,
          ly: 999,
          ls: -1,
          lrx: 999,
        }
        stateByEl.set(el, st)
        io.observe(el)
        return st
      })
    }

    const syncStates = () => {
      const nodes = scroller.querySelectorAll<HTMLElement>('[data-breath-item]')
      const stale = nodes.length !== states.length || states.some((st) => !st.el.isConnected)
      if (stale) {
        collectStates()
      }
    }

    const measureTargets = (snap: boolean, targets: Iterable<BreathState>) => {
      wmTarget = Math.max(0, Math.min(1, scroller.scrollTop / 135))
      const sRect = scroller.getBoundingClientRect()
      const vh = Math.max(1, sRect.height)
      const enterBand = vh * 0.56
      const exitBand = vh * 0.44

      for (const st of targets) {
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
        }
      }

      if (snap) {
        wm = wmTarget
        applyWordmark()
        for (const st of targets) {
          applyVisual(st, true)
        }
      }
    }

    function tick() {
      // Phase 1: 批量 DOM 读取
      if (needsMeasure) {
        needsMeasure = false
        measureTargets(false, visibleStates)
      }

      // Phase 2: 批量 DOM 写入（仅变更项）
      let moving = false
      const damp = 0.125
      const dwm = wmTarget - wm
      if (Math.abs(dwm) > 0.002) {
        wm += dwm * 0.16
        moving = true
      } else {
        wm = wmTarget
      }
      applyWordmark()

      for (const st of visibleStates) {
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
          applyVisual(st)
        } else if (
          st.o !== st.to ||
          st.y !== st.ty ||
          st.s !== st.ts ||
          st.rx !== st.trx
        ) {
          st.o = st.to
          st.y = st.ty
          st.s = st.ts
          st.rx = st.trx
          applyVisual(st)
        }
      }

      if (moving || needsMeasure) {
        rafId = window.requestAnimationFrame(tick)
      } else {
        rafId = null
      }
    }

    const schedule = () => {
      needsMeasure = true
      if (rafId === null) {
        rafId = window.requestAnimationFrame(tick)
      }
    }

    const handleResize = () => {
      syncStates()
      schedule()
    }

    collectStates()
    measureTargets(true, states)
    scroller.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', handleResize)
    return () => {
      io.disconnect()
      scroller.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', handleResize)
      if (rafId !== null) window.cancelAnimationFrame(rafId)
      for (const st of states) {
        st.el.style.opacity = ''
        st.el.style.transform = ''
      }
      const wmEl = wordmarkRef.current
      if (wmEl) {
        wmEl.style.opacity = ''
        wmEl.style.transform = ''
      }
    }
  }, [])

  // 点击任意 Hero 或瀑布流卡片：直接将提示词（含分行术语描述）、参考图、Agent 参考与模型规格载入底部输入框
  const handlePickCard = useCallback((seed: HomeComposerSeed, cardId: string) => {
    const reqSeq = ++pickReqSeqRef.current
    const basePrompt = seed.prompt.trim()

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
    setComposerExpanded(true)
    setPulseSeq((n) => n + 1)
    setPickedCardId(cardId)
    if (pickTimerRef.current) window.clearTimeout(pickTimerRef.current)
    pickTimerRef.current = window.setTimeout(() => {
      setPickedCardId(null)
      pickTimerRef.current = null
    }, 820)
    window.setTimeout(() => textareaRef.current?.focus(), 60)

    const applyRefMap = (map: Map<string, AgentRefPreset>) => {
      if (pickReqSeqRef.current !== reqSeq) return
      const seenMutex = new Set<string>()
      const dedupedIds: string[] = []
      for (const rawId of seed.agentRefIds) {
        const preset = map.get(rawId)
        if (!preset) continue
        if (preset.mutexGroup) {
          if (seenMutex.has(preset.mutexGroup)) continue
          seenMutex.add(preset.mutexGroup)
        }
        if (!dedupedIds.includes(preset.id)) {
          dedupedIds.push(preset.id)
        }
        if (dedupedIds.length >= 8) break
      }
      agentRefIdsRef.current = dedupedIds
      setAgentRefIds(dedupedIds)
      setPreMergePrompt(null)
      setPrompt(basePrompt)
    }

    if (cachedAgentRefMap) {
      applyRefMap(cachedAgentRefMap)
    } else {
      agentRefIdsRef.current = []
      setAgentRefIds([])
      setPreMergePrompt(null)
      setPrompt(basePrompt)
      if (seed.agentRefIds.length > 0) {
        void loadAgentRefMap().then((map) => applyRefMap(map))
      }
    }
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

  const handleToggleAgentRef = useCallback(
    (id: string) => {
      const applyToggle = (map: Map<string, AgentRefPreset>) => {
        const preset = map.get(id)
        if (!preset) return
        const currentIds = agentRefIdsRef.current
        const exists = currentIds.includes(preset.id)
        if (exists) {
          const nextIds = currentIds.filter((item) => item !== preset.id)
          agentRefIdsRef.current = nextIds
          setAgentRefIds(nextIds)
          return
        }
        // 同槽互斥优雅平替（如景别、机位高度、镜头焦段、高/低调布光）
        let replacedLabel: string | null = null
        let filtered = currentIds
        if (preset.mutexGroup) {
          const old = currentIds
            .map((itemId) => map.get(itemId))
            .find((item) => item && item.mutexGroup === preset.mutexGroup)
          if (old) {
            replacedLabel = old.label
            filtered = currentIds.filter((itemId) => map.get(itemId)?.mutexGroup !== preset.mutexGroup)
          }
        }
        if (filtered.length >= 8) {
          showToast('最多同时选择 8 项风格参考')
          return
        }
        const nextIds = [...filtered, preset.id]
        agentRefIdsRef.current = nextIds
        setAgentRefIds(nextIds)
        setComposerExpanded(true)
        if (replacedLabel) {
          showToast(`已将${preset.groupLabel}切换为「${preset.label}」`, undefined, undefined, 2400)
        }
      }

      if (cachedAgentRefMap) {
        applyToggle(cachedAgentRefMap)
      } else {
        void loadAgentRefMap().then(applyToggle)
      }
    },
    [showToast],
  )

  const handleRemoveAgentRef = useCallback((id: string) => {
    const nextIds = agentRefIdsRef.current.filter((item) => item !== id)
    agentRefIdsRef.current = nextIds
    setAgentRefIds(nextIds)
  }, [])

  const handleFuseAgentRefs = useCallback(async () => {
    const ids = agentRefIdsRef.current
    if (ids.length === 0 && !customLightingPrompt) return
    setFusing(true)
    try {
      const map = ids.length > 0 ? await loadAgentRefMap() : null
      const presets = map
        ? ids.map((id) => map.get(id)).filter((p): p is AgentRefPreset => Boolean(p))
        : []
      if (presets.length === 0 && !customLightingPrompt) return
      setPreMergePrompt((prev) => (prev === null ? prompt : prev))
      const fused = buildWhiteboxFusedPrompt(prompt, presets, customLightingPrompt)
      setPrompt(fused)
      setComposerExpanded(true)
      window.setTimeout(() => textareaRef.current?.focus(), 40)
      const totalCnt = presets.length + (customLightingPrompt ? 1 : 0)
      showToast(`已融合 ${totalCnt} 项导演空间指令，可自由微调`, undefined, undefined, 2600)
    } finally {
      setFusing(false)
    }
  }, [prompt, customLightingPrompt, showToast])

  const handleRevertFusedPrompt = useCallback(() => {
    if (preMergePrompt === null) return
    setPrompt(preMergePrompt)
    setPreMergePrompt(null)
    showToast('已还原融合前的原始提示词', undefined, undefined, 2000)
  }, [preMergePrompt, showToast])

  const handleToggleDemoAsUserRef = useCallback(
    (ref: HomeUserRef) => {
      const exists = userRefs.some((item) => item.url === ref.url)
      if (exists) {
        setUserRefs((prev) => prev.filter((item) => item.url !== ref.url))
        showToast(`已从参考素材移除「${ref.name}」`)
        return
      }
      if (userRefs.length >= 6) {
        showToast('参考素材最多添加 6 项')
        return
      }
      setUserRefs((prev) => [...prev, ref])
      setComposerExpanded(true)
      setPulseSeq((n) => n + 1)
      showToast(`已将「${ref.name}」加入左侧参考素材`)
    },
    [showToast, userRefs],
  )

  const handleClearAll = useCallback(() => {
    pickReqSeqRef.current += 1
    setPrompt('')
    setPreMergePrompt(null)
    setUserRefs((prev) => {
      prev.forEach((item) => {
        if (item.isLocalObjectUrl) {
          URL.revokeObjectURL(item.url)
          localObjectUrlsRef.current = localObjectUrlsRef.current.filter((u) => u !== item.url)
        }
      })
      return []
    })
    agentRefIdsRef.current = []
    setAgentRefIds([])
    setCustomLightingPrompt(null)
    setComposerExpanded(false)
  }, [])

  const handleGenerate = useCallback(async () => {
    const trimmed = prompt.trim()
    const currentAgentRefIds = agentRefIdsRef.current
    if (!trimmed && userRefs.length === 0 && currentAgentRefIds.length === 0) {
      setComposerExpanded(true)
      textareaRef.current?.focus()
      return
    }

    const activeModel = findModelCatalogItem(mediaParams.model)
    const isVideo = activeModel?.outputKind === 'VIDEO'
    const refMap = currentAgentRefIds.length > 0 ? await loadAgentRefMap() : null

    const agentLabels = refMap
      ? currentAgentRefIds
          .map((id) => refMap.get(id)?.label)
          .filter((v): v is string => Boolean(v))
      : []

    const missingLabels = refMap
      ? currentAgentRefIds
          .map((id) => refMap.get(id))
          .filter((preset): preset is NonNullable<typeof preset> =>
            Boolean(preset && !trimmed.includes(preset.promptText)),
          )
          .map((preset) => preset.label)
      : []

    const compiledStory = [trimmed, missingLabels.length ? `【参考设定】${missingLabels.join(' · ')}` : '']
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
  }, [isAuthed, logout, mediaParams, navigate, prompt, showToast, token, userRefs])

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
            <span ref={wordmarkRef} className="fh-wordmark">flow</span>
          </header>

          <div className="fh-feed-curtain">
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
        onClearAgentRefs={() => {
          agentRefIdsRef.current = []
          setAgentRefIds([])
        }}
        customLightingPrompt={customLightingPrompt}
        onApplyCustomLighting={(compiled) => {
          setCustomLightingPrompt(compiled)
          if (compiled) setComposerExpanded(true)
        }}
        onToggleDemoAsUserRef={handleToggleDemoAsUserRef}
        onFuseAgentRefs={handleFuseAgentRefs}
        canRevertFuse={preMergePrompt !== null}
        onRevertFuse={handleRevertFusedPrompt}
        fusing={fusing}
        fileInputRef={fileInputRef}
        textareaRef={textareaRef}
        submitting={submitting}
        onGenerate={handleGenerate}
        onToast={(msg) => showToast(msg)}
      />
    </div>
  )
}
