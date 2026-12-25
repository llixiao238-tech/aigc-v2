import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { AnimatePresence, animate, motion, useMotionValue } from 'motion/react'
import { api } from '../../../api/client'
import { deleteMemoryItem } from '../../../api/personalization'
import { usePersonalizationStore } from '../../../stores/personalizationStore'
import { attachFlowAudioConsumer, type FlowAudioEngine } from '../../workspace/flow/flowAudioEngine'
import { buildAsrHotwordCorpus } from '../../workspace/flow/flowTurnDetector'
import { FLOW_LLM_PRESETS } from '../../workspace/flow/flowTypes'
import { findToolById } from '../../workspace/atomicTools'
import { useCanvasFlowStore } from '../stores/canvasFlowStore'
import { useCanvasGraphStore } from '../stores/canvasGraphStore'
import { useCanvasUiStore } from '../stores/canvasUiStore'
import { useCanvasVaultStore } from '../stores/canvasVaultStore'
import { FlowCanvasCoordinator } from '../flow-engine/flowCoordinator'
import {
  FlowOrbMark,
  type FlowOrbMood,
  SculptCheckIcon,
  SculptCloseIcon,
  SculptMicIcon,
  SculptSendIcon,
  SculptSparkIcon,
  SculptStopIcon,
  SculptTrashIcon,
} from './FlowSculptIcons'

const AUTO_COLLAPSE_MS = 3200
const DROWSY_AFTER_MS = 16000
const SLEEP_AFTER_MS = 24000
const DRAG_THRESHOLD_PX = 6
const CENTER_MAGNET_PX = 14
const EXPANDED_SHEET_W = 560
const MORPH_SPRING = { type: 'spring' as const, stiffness: 350, damping: 32, mass: 0.8 }

/** 苹果级双曲阻尼橡皮筋映射：向上拉拽越远阻力越大，松手弹性回弹 */
function rubberBandOffset(raw: number, maxStretch: number, resistance: number): number {
  const abs = Math.abs(raw)
  if (abs === 0) return 0
  const damped = (maxStretch * abs) / (abs + resistance)
  return raw < 0 ? -damped : damped
}

function PersonalizationGlyph({ active = true, size = 14 }: { active?: boolean; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M5.4 14.6 A7.2 7.2 0 0 1 14.8 5.4"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeOpacity={active ? 0.92 : 0.52}
      />
      <path
        d="M18.6 9.4 A7.2 7.2 0 0 1 9.2 18.6"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeOpacity={active ? 0.5 : 0.34}
      />
      <circle cx="18.1" cy="6.1" r="1.65" fill="currentColor" />
      <circle
        cx="12"
        cy="12"
        r={active ? 3.2 : 2.7}
        fill={active ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth={active ? 0 : 1.8}
      />
    </svg>
  )
}

interface Props {
  projectId: number | null
}

/** 独立订阅 20Hz 声压的叶子组件，彻底隔离高频重渲染 */
function MicLevelHalo() {
  const micLevel = useCanvasFlowStore((s) => s.micLevel)
  const scale = 1 + Math.min(0.45, micLevel * 0.9)
  return (
    <span
      className="fc-mic-halo"
      aria-hidden="true"
      style={{ transform: `scale(${scale.toFixed(2)})` }}
    />
  )
}

/**
 * 底部阴阳高对比语音与 Agent 雕塑舞台（100% 呼应 Flow 落地页视觉 DNA）：
 * - 右侧暗透磨砂实时用户语音气泡
 * - 中央雕塑级纯白 Flow Agent 声学圆球胶囊（点击弹簧展开极简 Agent 菜单与纯黑无框指令条）
 * - 紧凑雕塑麦控簇（自由麦实时声压呼吸环 / 按住说 PTT / 在途一键停止）
 */
export default function FlowVoiceStage({ projectId }: Props) {
  const llmPresetId = useCanvasFlowStore((s) => s.llmPresetId)
  const asrEngine = useCanvasFlowStore((s) => s.asrEngine)
  const wsStatus = useCanvasFlowStore((s) => s.wsStatus)
  const debugOpen = useCanvasFlowStore((s) => s.debugOpen)
  const transcriptOpen = useCanvasFlowStore((s) => s.transcriptOpen)
  const status = useCanvasFlowStore((s) => s.status)
  const userLiveText = useCanvasFlowStore((s) => s.userLiveText)
  const userStableText = useCanvasFlowStore((s) => s.userStableText)
  const userStashText = useCanvasFlowStore((s) => s.userStashText)
  const agentReply = useCanvasFlowStore((s) => s.agentReply)
  const workStage = useCanvasFlowStore((s) => s.workStage)
  const queuedCount = useCanvasFlowStore((s) => s.queuedCount)
  const errorText = useCanvasFlowStore((s) => s.errorText)
  const lastMetrics = useCanvasFlowStore((s) => s.lastMetrics)
  const history = useCanvasFlowStore((s) => s.history)
  const pendingConfirm = useCanvasFlowStore((s) => s.pendingConfirm)

  const setConfig = useCanvasFlowStore((s) => s.setConfig)
  const setLlmPresetId = useCanvasFlowStore((s) => s.setLlmPresetId)
  const setWsStatus = useCanvasFlowStore((s) => s.setWsStatus)
  const setStatus = useCanvasFlowStore((s) => s.setStatus)
  const setMicLevel = useCanvasFlowStore((s) => s.setMicLevel)
  const setUserLiveText = useCanvasFlowStore((s) => s.setUserLiveText)
  const setAgentReply = useCanvasFlowStore((s) => s.setAgentReply)
  const setErrorText = useCanvasFlowStore((s) => s.setErrorText)
  const setShowIndexBadges = useCanvasFlowStore((s) => s.setShowIndexBadges)
  const toggleTranscriptOpen = useCanvasFlowStore((s) => s.toggleTranscriptOpen)
  const setTranscriptOpen = useCanvasFlowStore((s) => s.setTranscriptOpen)
  const clearHistory = useCanvasFlowStore((s) => s.clearHistory)

  const brightVideoUnderDock = useCanvasUiStore((s) => s.brightVideoUnderDock)
  const showToast = useCanvasUiStore((s) => s.showToast)
  const mutedByProject = usePersonalizationStore((s) => s.mutedByProject)
  const setProjectMuted = usePersonalizationStore((s) => s.setProjectMuted)
  const quickCaptureMemory = usePersonalizationStore((s) => s.quickCaptureMemory)
  const refreshPersonalAll = usePersonalizationStore((s) => s.refreshAll)

  const [tastePopOpen, setTastePopOpen] = useState(false)
  const [captureRowId, setCaptureRowId] = useState<string | null>(null)
  const [captureDraft, setCaptureDraft] = useState('')
  const [captureSaving, setCaptureSaving] = useState(false)
  const [savedMemByRow, setSavedMemByRow] = useState<Record<string, { memoryId: number }>>({})
  const tastePopWrapRef = useRef<HTMLDivElement>(null)
  const tastePopOpenRef = useRef(false)
  tastePopOpenRef.current = tastePopOpen
  const captureRowIdRef = useRef<string | null>(null)
  captureRowIdRef.current = captureRowId
  const savedMemTimersRef = useRef<Record<string, number>>({})
  const tasteEnabled = projectId != null ? !Boolean(mutedByProject[projectId]) : true

  const [micActive, setMicActive] = useState(false)
  const [textInput, setTextInput] = useState('')
  const [pttDown, setPttDown] = useState(false)
  const [confirmBusy, setConfirmBusy] = useState(false)
  const [sleepPhase, setSleepPhase] = useState<'awake' | 'drowsy' | 'sleeping' | 'waking'>('awake')
  const [isDraggingDock, setIsDraggingDock] = useState(false)
  const [dragLook, setDragLook] = useState<{ x: number; y: number }>({ x: 0, y: 0 })
  const [lockShellW, setLockShellW] = useState(false)
  const [viewportSize, setViewportSize] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1440,
    h: typeof window !== 'undefined' ? window.innerHeight : 900,
  }))

  const projectIdRef = useRef<number | null>(projectId)
  projectIdRef.current = projectId
  const micActiveRef = useRef(micActive)
  micActiveRef.current = micActive
  const hoveredNodeIdRef = useRef<string | null>(useCanvasUiStore.getState().hoveredNodeId)
  const confirmBusyRef = useRef(false)
  const pttHeldRef = useRef(false)
  const listEndRef = useRef<HTMLDivElement>(null)
  const composerInputRef = useRef<HTMLInputElement>(null)
  const audioRef = useRef<FlowAudioEngine | null>(null)
  const agentBarRef = useRef<HTMLDivElement>(null)
  const shellRef = useRef<HTMLDivElement>(null)
  const barInnerRef = useRef<HTMLDivElement>(null)
  const collapsedWRef = useRef<number>(198)
  const prevOpenRef = useRef(transcriptOpen)
  const shellAnimRef = useRef<ReturnType<typeof animate> | null>(null)
  const lockSafetyTimerRef = useRef<number | null>(null)
  const pttSafetyTimerRef = useRef<number | null>(null)
  const wakeTimerRef = useRef<number | null>(null)
  const didDragRef = useRef(false)
  const savedDockXRef = useRef(0)
  const sleepPhaseRef = useRef(sleepPhase)
  sleepPhaseRef.current = sleepPhase
  const dockX = useMotionValue(0)
  const dockY = useMotionValue(0)
  const shellW = useMotionValue(198)

  const wakeFlow = useCallback((withBounce = true) => {
    const cur = sleepPhaseRef.current
    if (wakeTimerRef.current != null) {
      window.clearTimeout(wakeTimerRef.current)
      wakeTimerRef.current = null
    }
    if (withBounce && (cur === 'sleeping' || cur === 'drowsy')) {
      setSleepPhase('waking')
      wakeTimerRef.current = window.setTimeout(() => {
        setSleepPhase('awake')
        wakeTimerRef.current = null
      }, 520)
    } else if (cur !== 'awake') {
      setSleepPhase('awake')
    }
  }, [])

  useEffect(() => {
    hoveredNodeIdRef.current = useCanvasUiStore.getState().hoveredNodeId
    return useCanvasUiStore.subscribe((s) => {
      hoveredNodeIdRef.current = s.hoveredNodeId
    })
  }, [])

  const coordRef = useRef<FlowCanvasCoordinator | null>(null)
  if (!coordRef.current) {
    coordRef.current = new FlowCanvasCoordinator(
      () => projectIdRef.current,
      () => hoveredNodeIdRef.current,
      (busy) => audioRef.current?.setRouterBusy(busy),
    )
  }

  useEffect(() => {
    if (!projectId) return
    let cancelled = false
    void api<any>('/api/flow/config')
      .then((cfg) => {
        if (cancelled || !cfg) return
        setConfig({
          engineId: cfg.engineId,
          asrConfigured: Boolean(cfg.asrConfigured),
          dashscopeConfigured: Boolean(cfg.dashscopeConfigured),
          tokengineConfigured: Boolean(cfg.tokengineConfigured),
        })
        if (cfg.dashscopeConfigured) {
          void api('/api/flow/warmup', { method: 'POST' }).catch(() => {})
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [projectId, setConfig])

  useEffect(() => {
    const coord = coordRef.current!
    coord.bindClearSessionHook()
    const { engine, detach } = attachFlowAudioConsumer({
      onSpeechStart: () => coord.handleSpeechStart(),
      onInterim: (full, onset, stable, stash) => coord.handleInterim(full, onset, stable, stash),
      onFinal: (text, onset, release) => coord.handleFinal(text, onset, release, 'voice'),
      onLevel: (lvl) => setMicLevel(lvl),
      getCorpusText: () => {
        const nodeTitles = useCanvasGraphStore.getState().nodes.map((n) => n.title)
        const materialTitles = useCanvasVaultStore.getState().materials.map((m) => m.title)
        return buildAsrHotwordCorpus(nodeTitles, materialTitles)
      },
      onError: (msg) => {
        const wasUsingMic = micActiveRef.current || pttHeldRef.current
        if (micActiveRef.current) setMicActive(false)
        // 仅在用户主动开麦/按住说且非文本指令执行期展示语音错误，杜绝后台预热 ASR 1007 断连误劫持 Flow 字幕
        if (!wasUsingMic || coord.isTextTurnActive()) return
        setErrorText(msg)
      },
      onStatus: (s) => setWsStatus(s),
    })
    audioRef.current = engine

    return () => {
      coord.dispose()
      detach()
      audioRef.current = null
    }
  }, [setErrorText, setMicLevel, setWsStatus])

  useEffect(() => {
    if (transcriptOpen) {
      listEndRef.current?.scrollIntoView({ behavior: 'smooth' })
    }
  }, [history.length, transcriptOpen])

  const toggleHandsFree = useCallback(async () => {
    const engine = audioRef.current
    if (!engine) return
    wakeFlow(true)
    setErrorText(null)
    if (micActive) {
      engine.stopHandsFree()
      engine.setSoftMuted(true)
      setMicActive(false)
      setStatus('idle')
      return
    }
    try {
      engine.setSoftMuted(false)
      await engine.startHandsFree()
      setMicActive(true)
      setStatus('listening')
    } catch (e: any) {
      setErrorText(e?.message || '无法启动麦克风')
      setMicActive(false)
    }
  }, [micActive, setErrorText, setStatus, wakeFlow])

  const handlePttDown = useCallback(async () => {
    const engine = audioRef.current
    if (!engine) return
    if (pttSafetyTimerRef.current != null) {
      window.clearTimeout(pttSafetyTimerRef.current)
      pttSafetyTimerRef.current = null
    }
    wakeFlow(true)
    setErrorText(null)
    pttHeldRef.current = true
    setPttDown(true)
    try {
      engine.setSoftMuted(false)
      await engine.startPtt()
      if (pttHeldRef.current) {
        setStatus('listening')
      }
    } catch (e: any) {
      setErrorText(e?.message || '无法启动语音')
      pttHeldRef.current = false
      setPttDown(false)
    }
  }, [setErrorText, setStatus, wakeFlow])

  const handlePttUp = useCallback(() => {
    if (!pttHeldRef.current && !pttDown) return
    pttHeldRef.current = false
    setPttDown(false)
    audioRef.current?.commitPtt()
    // 若松手后未收到有效语音转写，1.4s 兜底回归 idle，防止长期滞留 listening 态
    if (pttSafetyTimerRef.current != null) window.clearTimeout(pttSafetyTimerRef.current)
    pttSafetyTimerRef.current = window.setTimeout(() => {
      const f = useCanvasFlowStore.getState()
      if (f.status === 'listening' && !micActiveRef.current) {
        f.setStatus('idle')
      }
      pttSafetyTimerRef.current = null
    }, 1400)
  }, [pttDown])

  // T 键按住说话快捷键（自动避开文本输入与自由麦态）
  const pttKeyHeldRef = useRef(false)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'KeyT' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
      if (micActive) return
      const target = e.target as HTMLElement | null
      if (target?.closest('input, textarea, select, [contenteditable]')) return
      e.preventDefault()
      if (!pttKeyHeldRef.current) {
        pttKeyHeldRef.current = true
        void handlePttDown()
      }
    }
    const releaseKey = () => {
      if (!pttKeyHeldRef.current) return
      pttKeyHeldRef.current = false
      handlePttUp()
    }
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'KeyT') releaseKey()
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', releaseKey)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', releaseKey)
    }
  }, [micActive, handlePttDown, handlePttUp])

  const sendCommand = (text: string) => {
    const clean = text.trim()
    if (!clean) return
    wakeFlow(true)
    coordRef.current?.handleFinal(clean, performance.now(), performance.now(), 'text')
  }

  const submitText = () => {
    const clean = textInput.trim()
    if (!clean) return
    setTextInput('')
    sendCommand(clean)
  }

  const cancelActiveConfirm = useCallback(() => {
    if (confirmBusyRef.current) return false
    const f = useCanvasFlowStore.getState()
    const pc = f.pendingConfirm
    if (!pc) return false
    f.setPendingConfirm(null)
    f.setDangerPreviewIds([])
    f.setReadyRunIds([])
    f.setStatus(micActiveRef.current ? 'listening' : 'idle')
    pc.onCancel?.()
    return true
  }, [])

  const submitActiveConfirm = useCallback((expectedPc: NonNullable<typeof pendingConfirm>) => {
    if (confirmBusyRef.current) return
    const f = useCanvasFlowStore.getState()
    // 严格引用校验 + 同步锁，彻底封死 AnimatePresence 退场动画期间双击导致双扣费
    if (!f.pendingConfirm || f.pendingConfirm !== expectedPc) return
    confirmBusyRef.current = true
    setConfirmBusy(true)
    f.setPendingConfirm(null)
    f.setDangerPreviewIds([])
    f.setReadyRunIds([])
    f.setStatus(micActiveRef.current ? 'listening' : 'idle')
    try {
      const result = expectedPc.onConfirm() as unknown
      if (result && typeof (result as Promise<unknown>).finally === 'function') {
        void (result as Promise<unknown>).finally(() => {
          confirmBusyRef.current = false
          setConfirmBusy(false)
        })
        return
      }
    } catch {
      // ignore sync error after clearing confirmation state
    }
    confirmBusyRef.current = false
    setConfirmBusy(false)
  }, [])

  // 字幕极简职责：仅展示「工作状态（2~3字）」、「简单提问（<=20字）」与「报错」；画布任务结果直接看画布
  const displayAgentText =
    errorText || agentReply || (status === 'thinking' ? workStage || '思考中' : '')

  // 统一全局 Esc 优先级仲裁（尊重上层弹窗 defaultPrevented）：
  // 1. pendingConfirm 激活 → 优先取消确认并清红框/待运行高亮
  // 2. transcriptOpen 展开 → 逐层收起（偏好气泡 → 行内输入 → 抽屉）
  // 3. 非输入焦点下 thinking/queued → 刹停流式落卡；clarifying → 收起短问
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      const f = useCanvasFlowStore.getState()
      if (f.pendingConfirm) {
        e.preventDefault()
        cancelActiveConfirm()
        return
      }
      if (f.transcriptOpen) {
        e.preventDefault()
        if (tastePopOpenRef.current) {
          setTastePopOpen(false)
          return
        }
        if (captureRowIdRef.current) {
          setCaptureRowId(null)
          return
        }
        f.setTranscriptOpen(false)
        return
      }
      const target = e.target as HTMLElement | null
      if (target?.closest('input, textarea, select, [contenteditable]')) return
      if (f.status === 'thinking' || f.queuedCount > 0) {
        e.preventDefault()
        coordRef.current?.abortAll()
      } else if (f.status === 'clarifying' && f.agentReply) {
        e.preventDefault()
        f.setAgentReply('')
        f.setCandidateBadges({})
        f.setStatus(micActiveRef.current ? 'listening' : 'idle')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [cancelActiveConfirm])

  const hasUserText = Boolean(userLiveText)
  const showFloatingUserRibbon = !transcriptOpen && (status === 'listening' || pttDown) && hasUserText
  const isConversing = showFloatingUserRibbon || Boolean(displayAgentText)

  // 展开/收起同步首帧驱动 shellW（useLayoutEffect 仅监听 transcriptOpen，彻底根除中途切麦/缩放卡死 lockShellW）
  const openSheetW = Math.min(EXPANDED_SHEET_W, viewportSize.w - 116)
  const openSheetWRef = useRef(openSheetW)
  openSheetWRef.current = openSheetW

  useLayoutEffect(() => {
    const wasOpen = prevOpenRef.current
    prevOpenRef.current = transcriptOpen
    if (transcriptOpen === wasOpen) {
      if (!transcriptOpen && !shellAnimRef.current) {
        setLockShellW(false)
      }
      return
    }

    if (lockSafetyTimerRef.current != null) {
      window.clearTimeout(lockSafetyTimerRef.current)
      lockSafetyTimerRef.current = null
    }
    if (shellAnimRef.current) {
      shellAnimRef.current.stop()
      shellAnimRef.current = null
    }

    if (transcriptOpen) {
      const startW = barInnerRef.current?.offsetWidth || collapsedWRef.current || 198
      if (startW >= 100 && startW <= 360) collapsedWRef.current = startW
      shellW.set(startW)
      setLockShellW(true)
      const ctrl = animate(shellW, openSheetWRef.current, MORPH_SPRING)
      shellAnimRef.current = ctrl
      void ctrl.then(() => {
        if (shellAnimRef.current === ctrl) shellAnimRef.current = null
      })
      return () => {
        if (shellAnimRef.current === ctrl) shellAnimRef.current = null
        ctrl.stop()
      }
    } else {
      const curOpenW = openSheetWRef.current
      const startW = shellRef.current?.offsetWidth || curOpenW
      const baseCollapsedW = micActiveRef.current
        ? Math.max(114, collapsedWRef.current)
        : Math.max(204, collapsedWRef.current)
      const fs = useCanvasFlowStore.getState()
      const activeText =
        fs.errorText || fs.agentReply || (fs.status === 'thinking' ? fs.workStage || '思考中' : '')
      const textExtraW = activeText ? Math.min(264, Math.max(76, activeText.length * 14 + 34)) : 0
      const safeCollapsedW = Math.min(curOpenW, baseCollapsedW + textExtraW)
      shellW.set(startW)
      setLockShellW(true)
      let finished = false
      const unlockIfClosed = () => {
        if (finished) return
        finished = true
        if (lockSafetyTimerRef.current != null) {
          window.clearTimeout(lockSafetyTimerRef.current)
          lockSafetyTimerRef.current = null
        }
        if (!useCanvasFlowStore.getState().transcriptOpen) {
          setLockShellW(false)
        }
      }
      const ctrl = animate(shellW, safeCollapsedW, MORPH_SPRING)
      shellAnimRef.current = ctrl
      // 安全解锁兜底：即使动画因标签页挂起或中断未 resolve，650ms 内强制释放 lockShellW 绝不吞字幕
      lockSafetyTimerRef.current = window.setTimeout(() => {
        if (shellAnimRef.current === ctrl) shellAnimRef.current = null
        unlockIfClosed()
      }, 650)
      void ctrl.then(() => {
        if (shellAnimRef.current === ctrl) shellAnimRef.current = null
        unlockIfClosed()
      })
      return () => {
        if (shellAnimRef.current === ctrl) shellAnimRef.current = null
        ctrl.stop()
        unlockIfClosed()
      }
    }
  }, [transcriptOpen, shellW])

  // 展开态下若窗口缩放，平滑跟进宽度而不干扰收起状态机
  useEffect(() => {
    if (transcriptOpen) {
      shellW.set(openSheetW)
    }
  }, [transcriptOpen, openSheetW, shellW])

  useEffect(() => {
    if (transcriptOpen || lockShellW || displayAgentText) return
    const w = barInnerRef.current?.offsetWidth
    if (w && w >= 100 && w <= 340) {
      collapsedWRef.current = w
    }
  }, [transcriptOpen, lockShellW, micActive, status, queuedCount, displayAgentText])

  // 计算当前视口允许的水平拖拽安全边界（收起态左右直抵 20px 屏幕边距，展开态避开左工具轨）
  const getDockBoundsX = useCallback(
    (forExpanded = transcriptOpen) => {
      const vw = typeof window !== 'undefined' ? window.innerWidth : 1440
      const barW = forExpanded
        ? Math.min(EXPANDED_SHEET_W, vw - 116)
        : collapsedWRef.current || 198
      const leftPad = forExpanded ? 84 : 20
      const rightPad = 20
      const minX = Math.min(0, -(vw / 2 - leftPad - barW / 2))
      const maxX = Math.max(0, vw / 2 - rightPad - barW / 2)
      return { minX, maxX }
    },
    [transcriptOpen],
  )

  // 对话态时自动归位标准阴阳排布；展开浮层时优雅内收不越界；收起后丝滑回到用户停靠位
  useEffect(() => {
    if (isDraggingDock) return
    let targetX = savedDockXRef.current
    if (isConversing && !transcriptOpen) {
      targetX = 0
    } else if (transcriptOpen) {
      const { minX, maxX } = getDockBoundsX(true)
      targetX = Math.max(minX, Math.min(maxX, savedDockXRef.current))
    }
    const ctrl = animate(dockX, targetX, MORPH_SPRING)
    return () => ctrl.stop()
  }, [isConversing, transcriptOpen, isDraggingDock, dockX, getDockBoundsX])

  // 展开时自动聚焦输入框；收起时重置子浮层态
  useEffect(() => {
    if (!transcriptOpen) {
      setTastePopOpen(false)
      setCaptureRowId(null)
      return
    }
    const t = window.setTimeout(() => composerInputRef.current?.focus(), 140)
    return () => {
      window.clearTimeout(t)
    }
  }, [transcriptOpen])

  useEffect(() => {
    if (!tastePopOpen) return
    const onDown = (e: MouseEvent) => {
      if (tastePopWrapRef.current && !tastePopWrapRef.current.contains(e.target as Node)) {
        setTastePopOpen(false)
      }
    }
    window.addEventListener('mousedown', onDown)
    return () => window.removeEventListener('mousedown', onDown)
  }, [tastePopOpen])

  useEffect(() => {
    return () => {
      Object.values(savedMemTimersRef.current).forEach((tid) => window.clearTimeout(tid))
    }
  }, [])

  const commitInlineMemory = async (rowId: string) => {
    const clean = captureDraft.trim().slice(0, 120)
    if (!clean || captureSaving) return
    setCaptureSaving(true)
    try {
      const saved = await quickCaptureMemory(clean, projectId ?? undefined)
      if (!saved?.id) {
        showToast('记录偏好失败')
        return
      }
      setCaptureRowId(null)
      setCaptureDraft('')
      setSavedMemByRow((prev) => ({ ...prev, [rowId]: { memoryId: saved.id } }))
      if (savedMemTimersRef.current[rowId]) window.clearTimeout(savedMemTimersRef.current[rowId])
      savedMemTimersRef.current[rowId] = window.setTimeout(() => {
        setSavedMemByRow((prev) => {
          if (!prev[rowId]) return prev
          const next = { ...prev }
          delete next[rowId]
          return next
        })
        delete savedMemTimersRef.current[rowId]
      }, 4000)
    } catch (e: any) {
      showToast(e?.message || '记录偏好失败')
    } finally {
      setCaptureSaving(false)
    }
  }

  const undoInlineMemory = async (rowId: string, memoryId: number) => {
    if (savedMemTimersRef.current[rowId]) {
      window.clearTimeout(savedMemTimersRef.current[rowId])
      delete savedMemTimersRef.current[rowId]
    }
    setSavedMemByRow((prev) => {
      const next = { ...prev }
      delete next[rowId]
      return next
    })
    try {
      await deleteMemoryItem(memoryId)
      void refreshPersonalAll()
    } catch {
      // ignore undo error
    }
  }

  // 窗口缩放时自动约束停靠位置与展开尺寸
  useEffect(() => {
    const onResize = () => {
      const nextW = window.innerWidth
      setViewportSize({ w: nextW, h: window.innerHeight })
      if (transcriptOpen) {
        shellW.set(Math.min(EXPANDED_SHEET_W, nextW - 116))
      }
      const { minX, maxX } = getDockBoundsX(transcriptOpen)
      const clamped = Math.max(minX, Math.min(maxX, savedDockXRef.current))
      if (clamped !== savedDockXRef.current) {
        savedDockXRef.current = clamped
        if (!isConversing || transcriptOpen) dockX.set(clamped)
      }
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [getDockBoundsX, isConversing, transcriptOpen, dockX, shellW])

  // 无输入自动收起对话态回正（提问态常驻等待用户回应，不闪没；收音态不误清；短聊天 4.2s，纯操控 0.9s 淡出用户转写）
  useEffect(() => {
    if (!isConversing) return
    if (
      status === 'thinking' ||
      status === 'clarifying' ||
      status === 'listening' ||
      pttDown ||
      Boolean(pendingConfirm)
    ) {
      return
    }
    const collapseMs = displayAgentText ? Math.max(AUTO_COLLAPSE_MS, 4200) : 900
    const timer = window.setTimeout(() => {
      setUserLiveText('')
      setAgentReply('')
      setErrorText(null)
      setShowIndexBadges(false)
      if (!micActive) setStatus('idle')
    }, collapseMs)
    return () => window.clearTimeout(timer)
  }, [
    isConversing,
    displayAgentText,
    status,
    pttDown,
    micActive,
    pendingConfirm,
    userLiveText,
    userStableText,
    userStashText,
    agentReply,
    errorText,
    setUserLiveText,
    setAgentReply,
    setErrorText,
    setShowIndexBadges,
    setStatus,
  ])

  // 活体休眠状态机：静默 16s 进入犯困半阖眼，24s 歪头呼吸深度休眠；任意互动瞬间苏醒弹跳
  const isFlowBusy =
    isConversing ||
    transcriptOpen ||
    micActive ||
    pttDown ||
    isDraggingDock ||
    Boolean(pendingConfirm) ||
    status === 'thinking' ||
    status === 'listening'

  useEffect(() => {
    if (isFlowBusy) {
      wakeFlow(true)
      return
    }
    if (sleepPhase === 'waking') return
    if (sleepPhase === 'awake') {
      const t = window.setTimeout(() => setSleepPhase('drowsy'), DROWSY_AFTER_MS)
      return () => window.clearTimeout(t)
    }
    if (sleepPhase === 'drowsy') {
      const t = window.setTimeout(
        () => setSleepPhase('sleeping'),
        Math.max(2000, SLEEP_AFTER_MS - DROWSY_AFTER_MS),
      )
      return () => window.clearTimeout(t)
    }
  }, [isFlowBusy, sleepPhase, wakeFlow])

  useEffect(() => {
    return () => {
      if (lockSafetyTimerRef.current != null) window.clearTimeout(lockSafetyTimerRef.current)
      if (shellAnimRef.current) {
        shellAnimRef.current.stop()
        shellAnimRef.current = null
      }
      if (pttSafetyTimerRef.current != null) window.clearTimeout(pttSafetyTimerRef.current)
      if (wakeTimerRef.current != null) window.clearTimeout(wakeTimerRef.current)
    }
  }, [])

  // 拖拽调整 Flow 水平位置 + 垂直双曲阻尼橡皮筋弹性回弹
  const handleDockMouseDown = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (e.button !== 0) return
      const target = e.target as HTMLElement | null
      // 保留输入框、对话列表、切换钮与麦控功能钮的原生交互；抓起 Flow 白球、顶栏或底栏留白即可顺滑拖拽
      if (
        target?.closest(
          'input, textarea, a, .fc-switch, .fc-taste-pop-wrap, .fc-taste-pop, .fc-ptt-pill, .fc-mic-orb, .fc-stop-orb, .fc-text-send, .fc-transcript-list, .fc-drawer-icon-btn',
        )
      ) {
        return
      }

      const startClientX = e.clientX
      const startClientY = e.clientY
      const baseX = dockX.get()
      // 以按下瞬间的真实屏幕包围盒精确计算左右可达极值，彻底消除宽度估算偏差
      const measureEl = transcriptOpen ? shellRef.current : barInnerRef.current
      const startRect = measureEl?.getBoundingClientRect()
      const vwNow = window.innerWidth
      const leftPad = transcriptOpen ? 84 : 20
      const rightPad = 20
      const bounds = startRect
        ? {
            minX: baseX + (leftPad - startRect.left),
            maxX: baseX + (vwNow - rightPad - startRect.right),
          }
        : getDockBoundsX(transcriptOpen)
      let lastClientX = startClientX
      let started = false
      didDragRef.current = false

      const onMove = (ev: MouseEvent) => {
        const dx = ev.clientX - startClientX
        const dy = ev.clientY - startClientY
        if (!started) {
          if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return
          started = true
          didDragRef.current = true
          setIsDraggingDock(true)
          wakeFlow(true)
        }
        const { minX, maxX } = bounds
        const rawX = baseX + dx
        let nextX = rawX
        if (rawX < minX) nextX = minX + rubberBandOffset(rawX - minX, 34, 90)
        else if (rawX > maxX) nextX = maxX + rubberBandOffset(rawX - maxX, 34, 90)

        const nextY =
          dy < 0
            ? rubberBandOffset(dy, 96, 130)
            : rubberBandOffset(dy, 14, 56)

        dockX.set(nextX)
        dockY.set(nextY)

        const vx = ev.clientX - lastClientX
        lastClientX = ev.clientX
        setDragLook({
          x: Math.max(-4.5, Math.min(4.5, vx * 0.45)),
          y: Math.max(-3.8, Math.min(2.2, nextY * 0.055)),
        })
      }

      const onUp = () => {
        window.removeEventListener('mousemove', onMove)
        window.removeEventListener('mouseup', onUp)
        window.removeEventListener('blur', onUp)
        if (!started) return

        setIsDraggingDock(false)
        setDragLook({ x: 0, y: 0 })

        const { minX, maxX } = bounds
        let finalX = Math.max(minX, Math.min(maxX, dockX.get()))
        // 接近画面中心 ±14px 时轻度磁吸归中
        if (Math.abs(finalX) <= CENTER_MAGNET_PX) finalX = 0

        savedDockXRef.current = finalX

        animate(dockX, isConversing && !transcriptOpen ? 0 : finalX, {
          type: 'spring',
          stiffness: 420,
          damping: 30,
          mass: 0.78,
        })
        // 垂直阻尼弹性回弹至底部（带一缕细腻的物理过冲余韵）
        animate(dockY, 0, {
          type: 'spring',
          stiffness: 430,
          damping: 21,
          mass: 0.86,
        })

        // 防止松手触发白球 onClick 误展开/收起浮层
        window.setTimeout(() => {
          didDragRef.current = false
        }, 40)
      }

      window.addEventListener('mousemove', onMove)
      window.addEventListener('mouseup', onUp)
      window.addEventListener('blur', onUp)
    },
    [dockX, dockY, getDockBoundsX, isConversing, transcriptOpen, wakeFlow],
  )

  // 计算当前 Flow 活体雕塑情绪态
  const orbMood: FlowOrbMood = isDraggingDock
    ? 'dragging'
    : status === 'thinking'
      ? 'thinking'
      : status === 'listening' || pttDown || micActive
        ? 'listening'
        : sleepPhase

  // 展开态上部对话腔体尺寸与同态可逆变形状态
  const expandedUpperH = Math.max(420, Math.min(540, Math.round(viewportSize.h * 0.62)))
  const isClosingMorph = !transcriptOpen && lockShellW
  const isMorphActive = transcriptOpen || lockShellW
  const showFloatingTalk = !transcriptOpen && !lockShellW && isConversing
  const showOrbText = !transcriptOpen && !lockShellW && Boolean(displayAgentText)

  return (
    <div className={`fc-voice-stage ${brightVideoUnderDock ? 'is-bright-bg' : ''}`}>
      {/* 1. 安全确认闸门浮动条 */}
      <AnimatePresence>
        {pendingConfirm && (
          <motion.div
            key="fc-confirm"
            className={`fc-confirm-banner ${pendingConfirm.kind === 'delete' ? 'is-danger' : ''}`}
            initial={{ opacity: 0, y: 10, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 440, damping: 32 }}
          >
            <span>{pendingConfirm.message}</span>
            <button
              type="button"
              className="fc-confirm-cta"
              disabled={confirmBusy}
              onClick={() => submitActiveConfirm(pendingConfirm)}
            >
              <SculptCheckIcon size={12} />
              <span>{pendingConfirm.confirmLabel}</span>
            </button>
            <button
              type="button"
              className="fc-confirm-cancel"
              aria-label="取消"
              disabled={confirmBusy}
              onClick={() => cancelActiveConfirm()}
            >
              <SculptCloseIcon size={12} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 2. 隐藏式开发者调试条（仅 Ctrl+Shift+D 开启，圆润暗房胶囊） */}
      {debugOpen && (
        <div className="fc-debug-bar">
          <span>DEV</span>
          <div className="fc-debug-pills">
            {FLOW_LLM_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`fc-debug-pill ${llmPresetId === p.id ? 'is-on' : ''}`}
                onClick={() => setLlmPresetId(p.id)}
              >
                {p.shortLabel}
              </button>
            ))}
          </div>
          <span>{asrEngine}</span>
          <span>{wsStatus}</span>
          {lastMetrics && (
            <span className="tabular">
              {lastMetrics.path} · {lastMetrics.totalMs}ms
              {lastMetrics.firstToolMs != null ? ` / t1:${lastMetrics.firstToolMs}ms` : ''}
            </span>
          )}
        </div>
      )}

      {/* 3. 一体化液态变形 Flow 底栏与展开浮层（从 Flow 自身向上拓展，底栏无缝拉长成输入槽） */}
      <div className={`fc-voice-stack ${showFloatingTalk ? 'is-conversing' : ''}`}>
        <AnimatePresence>
          {!transcriptOpen && (status === 'listening' || pttDown) && hasUserText && (
            <motion.div
              key="fc-user-live"
              className="fc-voice-row is-user"
              initial={{ opacity: 0, y: 8, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.97 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            >
              <div className="fc-user-ribbon">
                <span className={`fc-wave ${status !== 'listening' ? 'is-settled' : ''}`} aria-hidden="true">
                  <span />
                  <span />
                  <span />
                  <span />
                </span>
                <span>
                  <span className="fc-speech-stable">{userStableText}</span>
                  {userStashText && <span className="fc-speech-stash">{userStashText}</span>}
                </span>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <div className="fc-voice-row is-agent">
          <motion.div
            layout
            transition={MORPH_SPRING}
            className="fc-agent-bar-slot"
          >
            <motion.div
              ref={agentBarRef}
              className={`fc-dock-anchor ${isDraggingDock ? 'is-dragging' : ''} is-mood-${orbMood}`}
              style={{ x: dockX, y: dockY }}
              onMouseDown={handleDockMouseDown}
              onMouseEnter={() => wakeFlow(true)}
            >
              <motion.div
                ref={shellRef}
                className={`fc-dock-shell ${transcriptOpen ? 'is-open' : ''} ${isClosingMorph ? 'is-closing' : ''}`}
                role={transcriptOpen ? 'region' : undefined}
                aria-label={transcriptOpen ? 'Flow 助手' : undefined}
                style={lockShellW || transcriptOpen ? { width: shellW } : undefined}
                initial={false}
                animate={{ borderRadius: transcriptOpen ? 26 : 24 }}
                transition={MORPH_SPRING}
              >
                {/* 上部对话腔体：从 Flow 底栏向上丝滑生长展开，收起时沿同一轴线同态反向回收 */}
                <AnimatePresence initial={false}>
                  {transcriptOpen && (
                    <motion.div
                      key="fc-sheet-upper"
                      className="fc-sheet-upper"
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: expandedUpperH, opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ type: 'spring', stiffness: 360, damping: 34, mass: 0.78 }}
                    >
                      <div
                        className="fc-sheet-upper-inner"
                        style={{ height: expandedUpperH, width: openSheetW }}
                      >
                        <div className="fc-transcript-head">
                          <div className="fc-agent-sheet-left">
                            <span className="fc-agent-wordmark">flow</span>
                          </div>

                          <div className="fc-agent-sheet-right">
                            <div ref={tastePopWrapRef} className="fc-taste-pop-wrap">
                              <button
                                type="button"
                                className={`fc-drawer-icon-btn ${!tasteEnabled ? 'is-taste-muted' : ''} ${tastePopOpen ? 'is-taste-open' : ''}`}
                                title={tasteEnabled ? '本画布已启用品味' : '本画布已暂停品味'}
                                aria-label="画布品味设置"
                                aria-expanded={tastePopOpen}
                                onClick={() => setTastePopOpen((v) => !v)}
                              >
                                <PersonalizationGlyph active={tasteEnabled} size={14} />
                              </button>

                              <AnimatePresence>
                                {tastePopOpen && (
                                  <motion.div
                                    className="fc-taste-pop"
                                    initial={{ opacity: 0, y: -6, scale: 0.96 }}
                                    animate={{ opacity: 1, y: 0, scale: 1 }}
                                    exit={{ opacity: 0, y: -4, scale: 0.96 }}
                                    transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
                                  >
                                    <div className="fc-taste-row">
                                      <span>本画布启用品味</span>
                                      <button
                                        type="button"
                                        role="switch"
                                        aria-checked={tasteEnabled}
                                        className={`fc-switch ${tasteEnabled ? 'is-on' : ''}`}
                                        onClick={() => {
                                          if (projectId == null) return
                                          const nextEnabled = !tasteEnabled
                                          setProjectMuted(projectId, !nextEnabled)
                                        }}
                                      />
                                    </div>
                                    <div className="fc-taste-sep" />
                                    <Link
                                      to="/library"
                                      className="fc-taste-link"
                                      onClick={() => setTastePopOpen(false)}
                                    >
                                      <span>管理个性化</span>
                                      <span aria-hidden="true">↗</span>
                                    </Link>
                                  </motion.div>
                                )}
                              </AnimatePresence>
                            </div>

                            {history.length > 0 && (
                              <button
                                type="button"
                                className="fc-drawer-icon-btn"
                                onClick={clearHistory}
                                title="清空记录"
                                aria-label="清空记录"
                              >
                                <SculptTrashIcon size={13} />
                              </button>
                            )}
                            <button
                              type="button"
                              className="fc-drawer-icon-btn"
                              aria-label="收起"
                              onClick={() => setTranscriptOpen(false)}
                            >
                              <SculptCloseIcon size={13} />
                            </button>
                          </div>
                        </div>

                        <div className="fc-transcript-list">
                          {history.length === 0 && !hasUserText && !displayAgentText ? (
                            <div className="fc-agent-starters">
                              <button
                                type="button"
                                className="fc-starter-chip"
                                onClick={() => sendCommand('给我点灵感')}
                              >
                                <SculptSparkIcon size={12} />
                                <span>灵感</span>
                              </button>
                              <button
                                type="button"
                                className="fc-starter-chip"
                                onClick={() => {
                                  const t = findToolById('image.generate')
                                  if (t) useCanvasGraphStore.getState().addToolNode(t, { openPanel: true })
                                }}
                              >
                                <span>新建生图</span>
                              </button>
                              <button
                                type="button"
                                className="fc-starter-chip"
                                onClick={() => {
                                  const t = findToolById('video.generate')
                                  if (t) useCanvasGraphStore.getState().addToolNode(t, { openPanel: true })
                                }}
                              >
                                <span>新建生视频</span>
                              </button>
                            </div>
                          ) : (
                            <>
                              {history.map((item) => {
                                const isCapturing = captureRowId === item.id
                                const savedEntry = savedMemByRow[item.id]
                                return (
                                  <div key={item.id} className="fc-transcript-item">
                                    <div className="fc-transcript-u-row">
                                      {!isCapturing && !savedEntry && (
                                        <button
                                          type="button"
                                          className="fc-mem-capture-btn"
                                          onClick={() => {
                                            setCaptureRowId(item.id)
                                            setCaptureDraft(item.userText.trim().slice(0, 120))
                                          }}
                                        >
                                          记为偏好
                                        </button>
                                      )}
                                      <div className="fc-transcript-u">{item.userText}</div>
                                    </div>

                                    {isCapturing && (
                                      <form
                                        className="fc-mem-inline-edit"
                                        onSubmit={(e) => {
                                          e.preventDefault()
                                          void commitInlineMemory(item.id)
                                        }}
                                      >
                                        <input
                                          className="fc-mem-inline-input"
                                          autoFocus
                                          maxLength={120}
                                          placeholder="精简为一条偏好，回车记住…"
                                          value={captureDraft}
                                          onChange={(e) => setCaptureDraft(e.target.value)}
                                          onKeyDown={(e) => {
                                            if (e.key === 'Escape') {
                                              e.stopPropagation()
                                              setCaptureRowId(null)
                                            }
                                          }}
                                        />
                                        <button
                                          type="submit"
                                          className="fc-mem-inline-ok"
                                          disabled={captureSaving || !captureDraft.trim()}
                                        >
                                          记住
                                        </button>
                                        <button
                                          type="button"
                                          className="fc-mem-inline-cancel"
                                          aria-label="取消"
                                          onClick={() => setCaptureRowId(null)}
                                        >
                                          <SculptCloseIcon size={11} />
                                        </button>
                                      </form>
                                    )}

                                    {savedEntry && (
                                      <div className="fc-mem-saved-pill">
                                        <span>已记住</span>
                                        <span aria-hidden="true">·</span>
                                        <button
                                          type="button"
                                          className="fc-mem-undo-btn"
                                          onClick={() => void undoInlineMemory(item.id, savedEntry.memoryId)}
                                        >
                                          撤销
                                        </button>
                                      </div>
                                    )}

                                    {item.reply && <div className="fc-transcript-a">{item.reply}</div>}
                                    <div className="fc-transcript-meta tabular">{item.time}</div>
                                  </div>
                                )
                              })}
                              {(status === 'listening' || status === 'thinking' || status === 'error') &&
                                (hasUserText || displayAgentText) && (
                                <div className="fc-transcript-item is-live">
                                  {hasUserText && (
                                    <div className="fc-transcript-u">
                                      <span className="fc-speech-stable">{userStableText}</span>
                                      {userStashText && <span className="fc-speech-stash">{userStashText}</span>}
                                    </div>
                                  )}
                                  {displayAgentText && (
                                    <div className="fc-transcript-a">{displayAgentText}</div>
                                  )}
                                </div>
                              )}
                            </>
                          )}
                          <div ref={listEndRef} />
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* 连续底部轨道：展开与收起全程同步伸缩，杜绝收起跳变 */}
                <motion.div
                  ref={barInnerRef}
                  className={`fc-agent-bar ${transcriptOpen ? 'is-expanded' : ''} ${isMorphActive ? 'is-morphing' : ''} ${isDraggingDock ? 'is-dragging' : ''} is-mood-${orbMood}`}
                  animate={{
                    paddingTop: transcriptOpen ? 10 : 0,
                    paddingRight: transcriptOpen ? 12 : 0,
                    paddingBottom: transcriptOpen ? 12 : 0,
                    paddingLeft: transcriptOpen ? 12 : 0,
                  }}
                  transition={{ type: 'spring', stiffness: 360, damping: 34, mass: 0.78 }}
                >
                  {/* 左下角：纯白雕塑 Flow 活体球（常态黑球更大更饱满，字幕输出时自动微缩让纯白字幕框更醒目） */}
                  <button
                    type="button"
                    className={`fc-agent-capsule ${showOrbText ? 'has-text' : ''} ${transcriptOpen ? 'is-open' : ''} is-mood-${orbMood}`}
                    data-state={status}
                    data-mood={orbMood}
                    aria-expanded={transcriptOpen}
                    aria-label={transcriptOpen ? '收起 Flow 助手' : '展开 Flow 助手'}
                    onClick={() => {
                      if (didDragRef.current) {
                        didDragRef.current = false
                        return
                      }
                      wakeFlow(true)
                      toggleTranscriptOpen()
                    }}
                  >
                    <span className="fc-mascot-ring">
                      <FlowOrbMark
                        size={44}
                        variant="dark"
                        mood={orbMood}
                        lookOffset={isDraggingDock ? dragLook : undefined}
                      />
                      {orbMood === 'sleeping' && (
                        <span className="fc-sleep-zzz" aria-hidden="true">
                          <span className="fc-z-1">z</span>
                          <span className="fc-z-2">Z</span>
                        </span>
                      )}
                    </span>
                    {showOrbText && <span className="fc-agent-text">{displayAgentText}</span>}
                  </button>

                  {/* 右侧：同一枚麦控浮岛顺势拉长成纯黑输入框，自由麦 & 按住说顺滑右移至发送钮左侧 */}
                  <form
                    className={`fc-voice-ctrl-island ${transcriptOpen ? 'is-expanded' : ''} ${isMorphActive ? 'is-morphing' : ''}`}
                    onSubmit={(e) => {
                      e.preventDefault()
                      submitText()
                    }}
                  >
                    <AnimatePresence initial={false}>
                      {transcriptOpen && (
                        <motion.div
                          key="fc-morph-input-wrap"
                          className="fc-morph-input-wrap"
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0 }}
                          transition={{ duration: 0.14 }}
                        >
                          <input
                            ref={composerInputRef}
                            className="fc-morph-input"
                            placeholder="说或写下你的想法…"
                            value={textInput}
                            onChange={(e) => setTextInput(e.target.value)}
                          />
                        </motion.div>
                      )}
                    </AnimatePresence>

                    <div className="fc-voice-ctrl-cluster">
                      <button
                        type="button"
                        className={`fc-mic-orb ${micActive ? 'is-live' : ''}`}
                        onClick={() => void toggleHandsFree()}
                        title={micActive ? '关闭自由麦' : '开启自由麦'}
                        aria-label={micActive ? '关闭自由麦' : '开启自由麦'}
                        aria-pressed={micActive}
                      >
                        {micActive && <MicLevelHalo />}
                        {micActive ? (
                          <span className="fc-wave is-compact" aria-hidden="true">
                            <span />
                            <span />
                            <span />
                          </span>
                        ) : (
                          <SculptMicIcon size={16} muted={false} />
                        )}
                      </button>

                      {!micActive && (
                        <button
                          type="button"
                          className={`fc-ptt-pill ${pttDown ? 'is-live' : ''} ${transcriptOpen ? 'is-key-only' : ''}`}
                          title="按住说 (长按 T)"
                          aria-label={pttDown ? '松开发送' : '按住说 (长按 T)'}
                          onMouseDown={() => void handlePttDown()}
                          onMouseUp={handlePttUp}
                          onMouseLeave={handlePttUp}
                        >
                          {transcriptOpen ? (
                            <kbd className="fc-ptt-key is-solo" aria-hidden="true">T</kbd>
                          ) : (
                            <>
                              <span>{pttDown ? '松开发送' : '按住说'}</span>
                              <kbd className="fc-ptt-key" aria-hidden="true">T</kbd>
                            </>
                          )}
                        </button>
                      )}

                      {(status === 'thinking' || queuedCount > 0) && (
                        <button
                          type="button"
                          className="fc-stop-orb"
                          onClick={() => coordRef.current?.abortAll()}
                          title="停止 (Esc)"
                          aria-label="停止"
                        >
                          <SculptStopIcon size={11} />
                          {queuedCount > 0 && <span className="fc-stop-cnt tabular">{queuedCount}</span>}
                        </button>
                      )}
                    </div>

                    <AnimatePresence initial={false}>
                      {transcriptOpen && (
                        <motion.button
                          key="fc-morph-send"
                          type="submit"
                          className={`fc-text-send ${textInput.trim() ? 'is-ready' : ''}`}
                          disabled={!textInput.trim()}
                          aria-label="发送"
                          initial={{ opacity: 0, scale: 0.55, width: 0 }}
                          animate={{ opacity: 1, scale: 1, width: 36 }}
                          exit={{ opacity: 0, scale: 0.4, width: 0, transition: { duration: 0.08 } }}
                          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                        >
                          <SculptSendIcon size={14} />
                        </motion.button>
                      )}
                    </AnimatePresence>
                  </form>
                </motion.div>
              </motion.div>
            </motion.div>
          </motion.div>
        </div>
      </div>
    </div>
  )
}
