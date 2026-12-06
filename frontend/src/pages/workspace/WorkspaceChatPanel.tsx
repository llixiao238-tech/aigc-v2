import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { marked } from 'marked'
import DOMPurify from 'dompurify'
import { CHAT_MIN_WIDTH } from './workspaceStore'
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  AtSign,
  Bot,
  Box,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Columns2,
  FileText,
  Film,
  Folder,
  FolderOpen,
  Hand,
  Heart,
  Image as ImageIcon,
  Info,
  Layers,
  ListOrdered,
  Loader2,
  Lock,
  Maximize2,
  MessageSquare,
  Minimize2,
  Music,
  Plus,
  Search,
  Slash,
  Square,
  Upload,
  Video,
  X,
  Zap,
} from 'lucide-react'
import { api } from '../../api/client'
import { MagneticField, SilkShaderCanvas } from '../../components/craft'
import type { SilkPalette } from '../../components/craft/SilkShaderCanvas'
import { useWorkspaceStore } from './workspaceStore'
import { getPrimaryTake, isContainerType } from './types'
import {
  type AgentMessageDTO,
  type AgentPermissionMode,
  type AgentRunDTO,
  type AgentSessionDTO,
  type AgentUiCard,
  type AvailableModelItem,
  type PlanStep,
  type QuickSkillItem,
} from './agentTypes'
import {
  ApprovalCard,
  AskUserCard,
  JobBatchCard,
  PlanChecklistBar,
  ReviewReadyCard,
  ThinkingAndToolTrace,
} from './AgentCards'
import PreviewCardInChat from './PreviewCardInChat'
import DirectorClapperMascot, { type MascotLifecycle } from './DirectorClapperMascot'

const AGENT_BG_STORAGE_KEY = 'aigc_agent_capsule_bg_v1'
const THINK_DURATION_STORAGE_KEY = 'fws_agent_think_sec_v1'

function loadThinkDurations(): Record<number, number> {
  try {
    const raw = localStorage.getItem(THINK_DURATION_STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as Record<string, unknown>
    const out: Record<number, number> = {}
    for (const [k, v] of Object.entries(parsed || {})) {
      const id = Number(k)
      const sec = Number(v)
      if (Number.isFinite(id) && Number.isFinite(sec) && sec > 0) {
        out[id] = Math.round(sec)
      }
    }
    return out
  } catch {
    return {}
  }
}

function persistThinkDurations(map: Record<number, number>) {
  try {
    const entries = Object.entries(map)
    const trimmed = entries.length > 400 ? Object.fromEntries(entries.slice(-400)) : map
    localStorage.setItem(THINK_DURATION_STORAGE_KEY, JSON.stringify(trimmed))
  } catch {
    // ignore
  }
}

type AgentBgConfig =
  | { type: 'shader'; palette: SilkPalette }
  | { type: 'image'; dataUrl: string }

function loadAgentBgConfig(): AgentBgConfig {
  try {
    const raw = localStorage.getItem(AGENT_BG_STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as AgentBgConfig
      if (parsed?.type === 'image' && typeof parsed.dataUrl === 'string' && parsed.dataUrl.startsWith('data:image/')) {
        return parsed
      }
      if (parsed?.type === 'shader' && (parsed.palette === 'emerald' || parsed.palette === 'obsidian' || parsed.palette === 'ember')) {
        return parsed
      }
    }
  } catch {
    // 忽略本地存储读取异常
  }
  return { type: 'shader', palette: 'emerald' }
}

const PERM_LABELS: Record<AgentPermissionMode, string> = {
  AUTO: '直接执行',
  ASK_HIGH_COST: '必要时询问',
  ASK_BEFORE_GEN: '生成前询问',
  CUSTOM: '自定义权限',
}

function renderMarkdown(text: string): string {
  const html = marked.parse(text || '', { async: false, breaks: true }) as string
  return DOMPurify.sanitize(html)
}

function safeJsonParse<T>(raw?: string | null): T | null {
  if (!raw) return null
  try {
    return JSON.parse(raw) as T
  } catch {
    return null
  }
}

let activeScrollRaf = 0
function fastScrollTo(el: HTMLElement, targetTop: number, durationMs = 150) {
  if (activeScrollRaf) {
    window.cancelAnimationFrame(activeScrollRaf)
    activeScrollRaf = 0
  }
  const maxTop = Math.max(0, el.scrollHeight - el.clientHeight)
  const clamped = Math.min(maxTop, Math.max(0, targetTop))
  const startTop = el.scrollTop
  const delta = clamped - startTop
  if (Math.abs(delta) < 2 || durationMs <= 0) {
    el.scrollTop = clamped
    return
  }
  const startTime = performance.now()
  const step = (now: number) => {
    const t = Math.min(1, (now - startTime) / durationMs)
    const eased = 1 - Math.pow(1 - t, 3)
    el.scrollTop = startTop + delta * eased
    if (t < 1) {
      activeScrollRaf = window.requestAnimationFrame(step)
    } else {
      activeScrollRaf = 0
    }
  }
  activeScrollRaf = window.requestAnimationFrame(step)
}

/**
 * 右侧导演协作 Agent 浮岛
 * - 多会话持久化 + 实时 SSE 流式思考/正文/工具轨迹 + 工作台实时同步刷新
 * - 双轨触发：@ 引用工作台资产 + / 快捷挂载 412 平台创作技能
 * - 6 种结构化交互卡：阶段进度条、思考工具轨迹、选择题、积分审批、任务进度、成果验收
 * - 支持「默认人工把关」与「生完自动续跑」一键切换
 */
export default function WorkspaceChatPanel({ floating = false }: { floating?: boolean }) {
  const {
    projectId,
    nodes,
    chatOpen,
    chatRatio,
    canvasChatRatio,
    chatRefs,
    newChatRequestSeq,
    newChatRequestTitle,
    previewNodeId,
    previewTakeId,
    previewTriggerSeq,
    setChatRatio,
    setCanvasChatRatio,
    toggleChat,
    addChatRef,
    removeChatRef,
    clearChatRefs,
    openPreview,
    loadWorkspace,
  } = useWorkspaceStore()

  const [sessions, setSessions] = useState<AgentSessionDTO[]>([])
  const [activeSessId, setActiveSessId] = useState<number | null>(null)
  const [confirmDeleteSess, setConfirmDeleteSess] = useState<AgentSessionDTO | null>(null)
  const [deletingSessId, setDeletingSessId] = useState<number | null>(null)
  const [creatingSession, setCreatingSession] = useState(false)
  const [messages, setMessages] = useState<AgentMessageDTO[]>([])
  const [activeRun, setActiveRun] = useState<AgentRunDTO | null>(null)
  const [planSteps, setPlanSteps] = useState<PlanStep[]>([])
  const [ephemeralPreview, setEphemeralPreview] = useState<{ nodeId: number; takeId?: string } | null>(null)
  const [compareMode, setCompareMode] = useState(false)
  const [compareSlotB, setCompareSlotB] = useState<{ nodeId: number; takeId?: string } | null>(null)
  const [activeSlotIdx, setActiveSlotIdx] = useState<0 | 1>(0)
  const [previewFolded, setPreviewFolded] = useState(true)
  const [compareSideBySide, setCompareSideBySide] = useState(true)
  const [slotAMetrics, setSlotAMetrics] = useState<{ width?: number; aspectRatio?: string; height?: number } | null>(null)
  const [agentBg] = useState<AgentBgConfig>(() => loadAgentBgConfig())
  const [modelsByModality, setModelsByModality] = useState<{
    text: AvailableModelItem[]
    video: AvailableModelItem[]
    image: AvailableModelItem[]
    threed: AvailableModelItem[]
    audio: AvailableModelItem[]
  }>({
    text: [],
    video: [],
    image: [],
    threed: [],
    audio: [],
  })
  const [modelMenuOpen, setModelMenuOpen] = useState(false)
  const [modelTab, setModelTab] = useState<'text' | 'video' | 'image' | 'threed' | 'audio'>('text')
  const [allowedModels, setAllowedModels] = useState<
    Record<'text' | 'video' | 'image' | 'threed' | 'audio', string[]>
  >({
    text: [],
    video: [],
    image: [],
    threed: [],
    audio: [],
  })
  const [saveModelsAsDefault, setSaveModelsAsDefault] = useState(true)

  // 流式实时缓冲区
  const [streamThinking, setStreamThinking] = useState('')
  const [streamText, setStreamText] = useState('')
  const [streamTools, setStreamTools] = useState<Array<{ id: string; name: string; status: 'running' | 'done' }>>([])
  const [streamThinkSec, setStreamThinkSec] = useState(0)
  const [thinkDurations, setThinkDurations] = useState<Record<number, number>>(() => loadThinkDurations())
  const thinkStartMsRef = useRef<number | null>(null)
  const thinkLockedSecRef = useRef<number>(0)
  const [runError, setRunError] = useState<string | null>(null)

  // 输入区与双弹窗状态
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [cardBusy, setCardBusy] = useState(false)
  const [permMode, setPermMode] = useState<AgentPermissionMode>('ASK_BEFORE_GEN')
  const [autoAdvance, setAutoAdvance] = useState(false)
  const [pinnedSkills, setPinnedSkills] = useState<Array<{ externalId: string; name: string }>>([])

  const [atOpen, setAtOpen] = useState(false)
  const [atQuery, setAtQuery] = useState('')
  const [atFilter, setAtFilter] = useState<'ALL' | 'IMAGE' | 'VIDEO' | 'AUDIO' | 'DOC' | 'SCENE_3D' | 'CONTAINER'>('ALL')
  const [atFavOnly, setAtFavOnly] = useState(false)
  const [skillOpen, setSkillOpen] = useState(false)
  const [skillQuery, setSkillQuery] = useState('')
  const [skillCategory, setSkillCategory] = useState<string>('')
  const [skillCategories, setSkillCategories] = useState<Array<{ id: string; name: string; count: number }>>([])
  const [skillResults, setSkillResults] = useState<QuickSkillItem[]>([])
  const [skillTotal, setSkillTotal] = useState(0)
  const [skillPage, setSkillPage] = useState(0)
  const [skillHasMore, setSkillHasMore] = useState(false)
  const [skillLoading, setSkillLoading] = useState(false)
  const [skillLoadingMore, setSkillLoadingMore] = useState(false)
  const [skillCatMenuOpen, setSkillCatMenuOpen] = useState(false)
  const [skillMoreCatsOpen, setSkillMoreCatsOpen] = useState(false)
  const [skillUploadMenuOpen, setSkillUploadMenuOpen] = useState(false)
  const [customSkillModalOpen, setCustomSkillModalOpen] = useState(false)
  const [customSkillName, setCustomSkillName] = useState('')
  const [customSkillDesc, setCustomSkillDesc] = useState('')
  const [customSkillContent, setCustomSkillContent] = useState('')
  const [customSkillSaving, setCustomSkillSaving] = useState(false)
  const [skillRefreshTick, setSkillRefreshTick] = useState(0)
  const [brokenCovers, setBrokenCovers] = useState<Record<string, boolean>>({})
  const [permMenuOpen, setPermMenuOpen] = useState(false)
  const [atCatsScroll, setAtCatsScroll] = useState<{ left: boolean; right: boolean }>({ left: false, right: false })
  const [showScrollBottom, setShowScrollBottom] = useState(false)
  const [isDraggingSplit, setIsDraggingSplit] = useState(false)
  const [jumpHighlightMsgId, setJumpHighlightMsgId] = useState<number | null>(null)
  const jumpHighlightTimerRef = useRef<number | null>(null)
  const atCatsRef = useRef<HTMLDivElement>(null)
  const skillUploadFileRef = useRef<HTMLInputElement>(null)
  const skillUploadDirRef = useRef<HTMLInputElement>(null)

  // 导演场记小偶交互信号（输入倾听、/ @ 抬板、切换素材打板、发送/确认拍板、完成庆祝）
  const [inputFocused, setInputFocused] = useState(false)
  const [typeBeatSeq, setTypeBeatSeq] = useState(0)
  const [triggerPulseSeq, setTriggerPulseSeq] = useState(0)
  const [inspectPulseSeq, setInspectPulseSeq] = useState(0)
  const [sendPulseSeq, setSendPulseSeq] = useState(0)
  const [confirmPulseSeq, setConfirmPulseSeq] = useState(0)
  const [rejectPulseSeq, setRejectPulseSeq] = useState(0)
  const [doneFlash, setDoneFlash] = useState(false)
  const doneFlashTimerRef = useRef<number | null>(null)
  const lastPreviewSigRef = useRef<string>('')

  const listEndRef = useRef<HTMLDivElement>(null)
  const messagesScrollRef = useRef<HTMLDivElement>(null)
  const capsuleRef = useRef<HTMLDivElement>(null)
  const sessionScrollPosRef = useRef<Record<number, { top: number; atBottom: boolean }>>({})
  const loadedSessIdRef = useRef<number | null>(null)
  const detailReqSeqRef = useRef(0)
  const pendingScrollRestoreSessRef = useRef<number | null>(null)
  const isRestoringScrollRef = useRef(false)
  const compareModeRef = useRef(false)
  const compareSlotBRef = useRef<{ nodeId: number; takeId?: string } | null>(null)
  const activeSlotIdxRef = useRef<0 | 1>(0)
  const mutateTimerRef = useRef<number | null>(null)
  const handledPreviewSeqRef = useRef(0)
  const lastSessIdRef = useRef<number | null>(null)

  const saveCurrentScrollPos = useCallback((sid: number | null) => {
    if (!sid || loadedSessIdRef.current !== sid) return
    const el = messagesScrollRef.current
    if (!el) return
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight <= 24
    sessionScrollPosRef.current[sid] = { top: el.scrollTop, atBottom }
  }, [])

  const switchActiveSession = useCallback(
    (nextId: number) => {
      if (nextId === activeSessId) return
      saveCurrentScrollPos(activeSessId)
      setActiveSessId(nextId)
    },
    [activeSessId, saveCurrentScrollPos],
  )

  useEffect(() => {
    compareModeRef.current = compareMode
    compareSlotBRef.current = compareSlotB
    activeSlotIdxRef.current = activeSlotIdx
  }, [compareMode, compareSlotB, activeSlotIdx])

  // 监测融合顶舱宽度：对比模式下窄屏自动降级为 A/B 手动切换（带 30px 迟滞防闪烁）
  useEffect(() => {
    const el = capsuleRef.current
    if (!el) return
    const check = () => {
      const w = el.clientWidth
      if (w <= 0) return
      setCompareSideBySide((prev) => {
        if (prev && w < 580) return false
        if (!prev && w >= 610) return true
        return prev
      })
    }
    check()
    const ro = new ResizeObserver(check)
    ro.observe(el)
    return () => ro.disconnect()
  }, [chatOpen])

  const scrollToBottom = useCallback((instant = false) => {
    if (instant) {
      const el = messagesScrollRef.current
      if (el) el.scrollTop = el.scrollHeight
      return
    }
    window.setTimeout(() => {
      const el = messagesScrollRef.current
      if (el) {
        el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
      } else {
        listEndRef.current?.scrollIntoView({ behavior: 'smooth' })
      }
    }, 30)
  }, [])

  // 切换会话或重新打开面板时，在浏览器绘制前精确恢复用户上次停留的滚动位置（首次进入停在底部，零翻滚动画）
  useLayoutEffect(() => {
    if (!activeSessId || pendingScrollRestoreSessRef.current !== activeSessId) return
    const el = messagesScrollRef.current
    if (!el) return
    pendingScrollRestoreSessRef.current = null
    isRestoringScrollRef.current = true
    const saved = sessionScrollPosRef.current[activeSessId]
    if (saved) {
      el.scrollTop = saved.atBottom ? el.scrollHeight : saved.top
    } else {
      el.scrollTop = el.scrollHeight
    }
    window.requestAnimationFrame(() => {
      isRestoringScrollRef.current = false
    })
  }, [messages, activeSessId])

  useEffect(() => {
    if (chatOpen && activeSessId && loadedSessIdRef.current === activeSessId) {
      const el = messagesScrollRef.current
      if (!el) return
      isRestoringScrollRef.current = true
      const saved = sessionScrollPosRef.current[activeSessId]
      el.scrollTop = saved ? (saved.atBottom ? el.scrollHeight : saved.top) : el.scrollHeight
      window.requestAnimationFrame(() => {
        isRestoringScrollRef.current = false
      })
    }
  }, [chatOpen, activeSessId])

  // 防抖静默刷新工作台（silent=true：不闪烁骨架屏、不重置当前定位标签）
  const scheduleWorkspaceRefresh = useCallback(() => {
    if (!projectId) return
    if (mutateTimerRef.current) window.clearTimeout(mutateTimerRef.current)
    mutateTimerRef.current = window.setTimeout(() => {
      void loadWorkspace(projectId, true)
    }, 260)
  }, [projectId, loadWorkspace])

  // 加载项目会话列表与可用模型目录
  useEffect(() => {
    if (!projectId) return
    let cancelled = false
    void (async () => {
      try {
        const [sessList, modelsRes] = await Promise.all([
          api<AgentSessionDTO[]>(`/api/workshop/projects/${projectId}/agent/sessions`),
          api<{
            text?: AvailableModelItem[]
            video?: AvailableModelItem[]
            image?: AvailableModelItem[]
            threed?: AvailableModelItem[]
            audio?: AvailableModelItem[]
          }>(`/api/workshop/projects/${projectId}/agent/models`),
        ])
        if (cancelled) return
        setSessions(sessList)
        const nextModels = {
          text: modelsRes?.text ?? [],
          video: modelsRes?.video ?? [],
          image: modelsRes?.image ?? [],
          threed: modelsRes?.threed ?? [],
          audio: modelsRes?.audio ?? [],
        }
        setModelsByModality(nextModels)
        try {
          const savedRaw = localStorage.getItem('fws_agent_allowed_models_default_v1')
          const saved = savedRaw ? (JSON.parse(savedRaw) as Partial<Record<'text' | 'video' | 'image' | 'threed' | 'audio', string[]>>) : null
          setAllowedModels({
            text: saved?.text?.length ? saved.text.filter((id) => nextModels.text.some((m) => m.id === id)) : nextModels.text.map((m) => m.id),
            video: saved?.video?.length ? saved.video.filter((id) => nextModels.video.some((m) => m.id === id)) : nextModels.video.map((m) => m.id),
            image: saved?.image?.length ? saved.image.filter((id) => nextModels.image.some((m) => m.id === id)) : nextModels.image.map((m) => m.id),
            threed: saved?.threed?.length ? saved.threed.filter((id) => nextModels.threed.some((m) => m.id === id)) : nextModels.threed.map((m) => m.id),
            audio: saved?.audio?.length ? saved.audio.filter((id) => nextModels.audio.some((m) => m.id === id)) : nextModels.audio.map((m) => m.id),
          })
        } catch {
          setAllowedModels({
            text: nextModels.text.map((m) => m.id),
            video: nextModels.video.map((m) => m.id),
            image: nextModels.image.map((m) => m.id),
            threed: nextModels.threed.map((m) => m.id),
            audio: nextModels.audio.map((m) => m.id),
          })
        }
        if (sessList.length > 0) {
          setActiveSessId((prev) => (prev && sessList.some((s) => s.id === prev) ? prev : sessList[0].id))
        }
      } catch (e) {
        console.warn('Load agent sessions failed', e)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [projectId])

  // 加载当前会话消息与活跃 Run 状态（带请求序号防串台 + 404 自动清理幽灵会话）
  const loadSessionDetail = useCallback(async (pid: number, sid: number) => {
    const seq = ++detailReqSeqRef.current
    try {
      const detail = await api<{
        session: AgentSessionDTO
        messages: AgentMessageDTO[]
        activeRun: AgentRunDTO | null
      }>(`/api/workshop/projects/${pid}/agent/sessions/${sid}/messages`)
      if (detailReqSeqRef.current !== seq) return
      setMessages(detail.messages || [])
      setActiveRun(detail.activeRun || null)
      setRunError(detail.activeRun?.status === 'FAILED' ? (detail.activeRun.error || '执行异常') : null)
      setPlanSteps(safeJsonParse<PlanStep[]>(detail.activeRun?.planJson) || [])
      setPermMode(detail.session.permissionMode || 'ASK_BEFORE_GEN')
      setAutoAdvance(Boolean(detail.session.autoAdvance))
      setStreamThinking('')
      setStreamText('')
      setStreamTools([])

      // 同步后端真实会话元数据（防止标题/类型漂移）
      setSessions((prev) => prev.map((s) => (s.id === detail.session.id ? detail.session : s)))

      // 还原已挂载技能（向后端解析真实中文名，不显示代号）
      const pinnedIds = safeJsonParse<string[]>(detail.session.pinnedSkillsJson) || []
      if (pinnedIds.length > 0) {
        setPinnedSkills((prev) =>
          pinnedIds.map((id) => prev.find((p) => p.externalId === id) ?? { externalId: id, name: id }),
        )
        void api<Array<{ externalId: string; name: string }>>(
          `/api/workshop/projects/${pid}/agent/skills/resolve?ids=${encodeURIComponent(pinnedIds.join(','))}`,
        )
          .then((resolved) => {
            if (detailReqSeqRef.current !== seq) return
            if (!Array.isArray(resolved) || resolved.length === 0) return
            const nameMap = new Map(resolved.map((r) => [r.externalId, r.name]))
            setPinnedSkills((prev) =>
              prev.map((p) => ({
                externalId: p.externalId,
                name: nameMap.get(p.externalId) || p.name,
              })),
            )
          })
          .catch(() => {})
      } else {
        setPinnedSkills([])
      }
      loadedSessIdRef.current = sid
      pendingScrollRestoreSessRef.current = sid
    } catch (e: any) {
      if (detailReqSeqRef.current !== seq) return
      console.warn('Load session detail failed', e)
      const msg = String(e?.message || '')
      if (msg.includes('不存在') || msg.includes('NOT_FOUND') || msg.includes('404')) {
        // 后端该会话已不存在：清空脏数据并从前端移除幽灵 Tab（保留跨会话独立预览区）
        setMessages([])
        setActiveRun(null)
        setPlanSteps([])
        setSessions((prev) => {
          const next = prev.filter((s) => s.id !== sid)
          setActiveSessId((cur) => (cur === sid ? (next[0]?.id ?? null) : cur))
          return next
        })
      }
    }
  }, [])

  useEffect(() => {
    if (!projectId || !activeSessId) return
    void loadSessionDetail(projectId, activeSessId)
    // 切换会话时静默同步工作台：workspace_mutated 只推给当前会话的 SSE，其他会话/后台任务的改动会漏掉
    if (lastSessIdRef.current !== null && lastSessIdRef.current !== activeSessId) {
      void loadWorkspace(projectId, true)
    }
    lastSessIdRef.current = activeSessId
  }, [projectId, activeSessId, loadSessionDetail, loadWorkspace])

  // 窗口重新获得焦点时静默同步一次，覆盖离开页面期间其他 Agent 产生的改动
  useEffect(() => {
    if (!projectId) return
    const onVisible = () => {
      if (document.visibilityState === 'visible') void loadWorkspace(projectId, true)
    }
    window.addEventListener('focus', onVisible)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.removeEventListener('focus', onVisible)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [projectId, loadWorkspace])

  // 当用户在工作台或对话卡片点击图片/视频触发预览：跨会话直接更新顶舱预览区并展开，不切换当前会话
  useEffect(() => {
    if (!projectId || !previewNodeId || previewTriggerSeq === 0) return
    if (handledPreviewSeqRef.current === previewTriggerSeq) return
    handledPreviewSeqRef.current = previewTriggerSeq

    const nextSlot = { nodeId: previewNodeId, takeId: previewTakeId ?? undefined }
    setPreviewFolded(false)

    // 对比模式下：有空槽先填空槽 B，已满则替换当前选中的激活槽
    if (compareModeRef.current) {
      if (!compareSlotBRef.current) {
        setCompareSlotB(nextSlot)
        setActiveSlotIdx(1)
      } else if (activeSlotIdxRef.current === 1) {
        setCompareSlotB(nextSlot)
      } else {
        setEphemeralPreview(nextSlot)
      }
    } else {
      setEphemeralPreview(nextSlot)
    }
  }, [projectId, previewNodeId, previewTakeId, previewTriggerSeq])

  // 订阅当前会话 SSE 实时事件流
  useEffect(() => {
    if (!projectId || !activeSessId || !chatOpen) return
    const token = localStorage.getItem('token') || ''
    const url = `/api/workshop/projects/${projectId}/agent/sessions/${activeSessId}/stream${token ? `?token=${encodeURIComponent(token)}` : ''}`
    const es = new EventSource(url)

    const upsertMessage = (msg: AgentMessageDTO) => {
      if (!msg || !msg.id) return
      setMessages((prev) => {
        const idx = prev.findIndex((m) => m.id === msg.id)
        if (idx >= 0) {
          const next = [...prev]
          next[idx] = msg
          return next
        }
        return [...prev, msg]
      })
    }

    const patchCardOnMessage = (messageId: number, uiCard: unknown) => {
      const json = JSON.stringify(uiCard)
      setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, uiCardJson: json } : m)))
    }

    es.addEventListener('user_message', (ev) => {
      const d = safeJsonParse<{ message: AgentMessageDTO; runId: number; sessionTitle?: string }>((ev as MessageEvent).data)
      if (!d) return
      upsertMessage(d.message)
      if (d.sessionTitle) {
        setSessions((prev) => prev.map((s) => (s.id === activeSessId ? { ...s, title: d.sessionTitle! } : s)))
      }
      setRunError(null)
      scrollToBottom()
    })

    es.addEventListener('step_start', (ev) => {
      const d = safeJsonParse<{ runId: number; step: number }>((ev as MessageEvent).data)
      if (!d) return
      setActiveRun((prev) => (prev ? { ...prev, id: d.runId, status: 'RUNNING', stepCount: d.step } : { id: d.runId, sessionId: activeSessId, projectId, status: 'RUNNING', stepCount: d.step }))
      setStreamThinking('')
      setStreamText('')
      setStreamTools([])
      thinkStartMsRef.current = null
      thinkLockedSecRef.current = 0
      setStreamThinkSec(0)
    })

    es.addEventListener('thinking_delta', (ev) => {
      const d = safeJsonParse<{ delta: string }>((ev as MessageEvent).data)
      if (d?.delta) {
        if (thinkStartMsRef.current === null) {
          thinkStartMsRef.current = Date.now()
          setStreamThinkSec(1)
        }
        setStreamThinking((prev) => prev + d.delta)
      }
    })

    es.addEventListener('text_delta', (ev) => {
      const d = safeJsonParse<{ delta: string }>((ev as MessageEvent).data)
      if (d?.delta) {
        if (thinkStartMsRef.current !== null && thinkLockedSecRef.current === 0) {
          const sec = Math.max(1, Math.round((Date.now() - thinkStartMsRef.current) / 1000))
          thinkLockedSecRef.current = sec
          setStreamThinkSec(sec)
        }
        setStreamText((prev) => prev + d.delta)
        scrollToBottom()
      }
    })

    es.addEventListener('tool_start', (ev) => {
      const d = safeJsonParse<{ toolCallId: string; name: string }>((ev as MessageEvent).data)
      if (!d) return
      if (thinkStartMsRef.current !== null && thinkLockedSecRef.current === 0) {
        const sec = Math.max(1, Math.round((Date.now() - thinkStartMsRef.current) / 1000))
        thinkLockedSecRef.current = sec
        setStreamThinkSec(sec)
      }
      setStreamTools((prev) =>
        prev.some((t) => t.id === d.toolCallId) ? prev : [...prev, { id: d.toolCallId, name: d.name, status: 'running' }],
      )
      scrollToBottom()
    })

    es.addEventListener('assistant_message', (ev) => {
      const d = safeJsonParse<{ message: AgentMessageDTO }>((ev as MessageEvent).data)
      if (!d?.message) return
      const finalSec =
        thinkLockedSecRef.current > 0
          ? thinkLockedSecRef.current
          : thinkStartMsRef.current !== null
            ? Math.max(1, Math.round((Date.now() - thinkStartMsRef.current) / 1000))
            : 0
      if (finalSec > 0 && d.message.id) {
        setThinkDurations((prev) => {
          const next = { ...prev, [d.message.id]: finalSec }
          persistThinkDurations(next)
          return next
        })
      }
      upsertMessage(d.message)
      setStreamThinking('')
      setStreamText('')
      thinkStartMsRef.current = null
      thinkLockedSecRef.current = 0
      setStreamThinkSec(0)
      scrollToBottom()
    })

    es.addEventListener('tool_result', (ev) => {
      const d = safeJsonParse<{ toolCallId: string; message?: AgentMessageDTO; mutated?: boolean }>((ev as MessageEvent).data)
      if (!d) return
      setStreamTools((prev) => prev.map((t) => (t.id === d.toolCallId ? { ...t, status: 'done' } : t)))
      if (d.message) upsertMessage(d.message)
      if (d.mutated) scheduleWorkspaceRefresh()
    })

    es.addEventListener('plan_updated', (ev) => {
      const d = safeJsonParse<{ steps: PlanStep[] }>((ev as MessageEvent).data)
      if (d?.steps) setPlanSteps(d.steps)
    })

    es.addEventListener('workspace_mutated', () => {
      scheduleWorkspaceRefresh()
    })

    es.addEventListener('ask_user', (ev) => {
      const d = safeJsonParse<{ runId: number; message: AgentMessageDTO }>((ev as MessageEvent).data)
      if (!d) return
      if (d.message) upsertMessage(d.message)
      setActiveRun((prev) => (prev ? { ...prev, id: d.runId, status: 'WAITING_USER_INPUT' } : prev))
      setStreamTools([])
      scrollToBottom()
    })

    es.addEventListener('approval_required', (ev) => {
      const d = safeJsonParse<{ runId: number; message: AgentMessageDTO }>((ev as MessageEvent).data)
      if (!d) return
      if (d.message) upsertMessage(d.message)
      setActiveRun((prev) => (prev ? { ...prev, id: d.runId, status: 'WAITING_APPROVAL' } : prev))
      setStreamTools([])
      scrollToBottom()
    })

    es.addEventListener('jobs_dispatched', (ev) => {
      const d = safeJsonParse<{ runId: number; message?: AgentMessageDTO; messageId?: number; uiCard?: AgentUiCard }>((ev as MessageEvent).data)
      if (!d) return
      if (d.message) {
        upsertMessage(d.message)
      } else if (d.messageId && d.uiCard) {
        upsertMessage({
          id: d.messageId,
          sessionId: activeSessId,
          runId: d.runId,
          role: 'ASSISTANT',
          contentText: '',
          uiCardJson: JSON.stringify(d.uiCard),
        })
      }
      setActiveRun((prev) => (prev ? { ...prev, id: d.runId, status: 'WAITING_JOBS' } : prev))
      setStreamTools([])
      scheduleWorkspaceRefresh()
      scrollToBottom()
    })

    es.addEventListener('job_updated', (ev) => {
      const d = safeJsonParse<{ messageId: number; uiCard: AgentUiCard }>((ev as MessageEvent).data)
      if (d?.messageId && d.uiCard) {
        patchCardOnMessage(d.messageId, d.uiCard)
      }
      scheduleWorkspaceRefresh()
    })

    es.addEventListener('review_ready', (ev) => {
      const d = safeJsonParse<{ runId: number; message: AgentMessageDTO }>((ev as MessageEvent).data)
      if (!d) return
      if (d.message) upsertMessage(d.message)
      setActiveRun((prev) => (prev ? { ...prev, id: d.runId, status: 'AWAITING_REVIEW' } : prev))
      scheduleWorkspaceRefresh()
      scrollToBottom()
    })

    es.addEventListener('card_updated', (ev) => {
      const d = safeJsonParse<{ messageId: number; uiCard: AgentUiCard }>((ev as MessageEvent).data)
      if (d?.messageId && d.uiCard) {
        patchCardOnMessage(d.messageId, d.uiCard)
      }
    })

    es.addEventListener('run_status', (ev) => {
      const d = safeJsonParse<{ runId: number; status: AgentRunDTO['status'] }>((ev as MessageEvent).data)
      if (d) setActiveRun((prev) => (prev ? { ...prev, id: d.runId, status: d.status } : prev))
    })

    es.addEventListener('run_done', (ev) => {
      const d = safeJsonParse<{ runId: number; status: AgentRunDTO['status'] }>((ev as MessageEvent).data)
      const nextStatus = d?.status || 'COMPLETED'
      setActiveRun((prev) => (prev ? { ...prev, status: nextStatus } : prev))
      setStreamThinking('')
      setStreamText('')
      setStreamTools([])
      thinkStartMsRef.current = null
      thinkLockedSecRef.current = 0
      setStreamThinkSec(0)
      if (nextStatus === 'COMPLETED') {
        setDoneFlash(true)
        if (doneFlashTimerRef.current) window.clearTimeout(doneFlashTimerRef.current)
        doneFlashTimerRef.current = window.setTimeout(() => setDoneFlash(false), 2200)
      }
    })

    es.addEventListener('run_error', (ev) => {
      const d = safeJsonParse<{ error: string }>((ev as MessageEvent).data)
      setActiveRun((prev) => (prev ? { ...prev, status: 'FAILED', error: d?.error } : prev))
      setRunError(d?.error || '模型调用异常')
      setStreamThinking('')
      setStreamText('')
      setStreamTools([])
      thinkStartMsRef.current = null
      thinkLockedSecRef.current = 0
      setStreamThinkSec(0)
    })

    return () => {
      es.close()
    }
  }, [projectId, activeSessId, chatOpen, scheduleWorkspaceRefresh, scrollToBottom])

  // 流式思考阶段每秒刷新思考时长
  useEffect(() => {
    const runningNow = activeRun?.status === 'RUNNING'
    if (!runningNow || !streamThinking || streamText || streamTools.length > 0) return
    const timer = window.setInterval(() => {
      if (thinkStartMsRef.current !== null && thinkLockedSecRef.current === 0) {
        setStreamThinkSec(Math.max(1, Math.round((Date.now() - thinkStartMsRef.current) / 1000)))
      }
    }, 500)
    return () => window.clearInterval(timer)
  }, [activeRun?.status, streamThinking, streamText, streamTools.length])

  // 拉取技能分类汇总（用于 / 技能面板的分类筛选条）
  useEffect(() => {
    if (!skillOpen || !projectId || skillCategories.length > 0) return
    let cancelled = false
    api<Array<{ id: string; name: string; count: number }>>(
      `/api/workshop/projects/${projectId}/agent/skills/categories`,
    )
      .then((cats) => {
        if (!cancelled && Array.isArray(cats)) setSkillCategories(cats)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [skillOpen, projectId, skillCategories.length])

  // / 技能全量检索与分类筛选（防抖查询，一次最多 500 条覆盖全部 412+ 技能）
  useEffect(() => {
    if (!skillOpen || !projectId) return
    let cancelled = false
    setSkillLoading(true)
    const catParam = skillCategory === '__MINE__' ? '' : skillCategory
    const timer = window.setTimeout(async () => {
      try {
        const qs = new URLSearchParams({
          q: skillQuery.trim(),
          category: catParam,
          page: '0',
          size: '500',
        })
        const res = await api<
          QuickSkillItem[] | { items: QuickSkillItem[]; total: number; page: number; hasMore: boolean }
        >(`/api/workshop/projects/${projectId}/agent/skills/quick-search?${qs.toString()}`)
        if (cancelled) return
        if (Array.isArray(res)) {
          setSkillResults(res)
          setSkillTotal(res.length)
          setSkillPage(0)
          setSkillHasMore(false)
        } else {
          const items = Array.isArray(res?.items) ? res.items : []
          setSkillResults(items)
          setSkillTotal(typeof res?.total === 'number' ? res.total : items.length)
          setSkillPage(typeof res?.page === 'number' ? res.page : 0)
          setSkillHasMore(Boolean(res?.hasMore))
        }
      } catch {
        if (!cancelled) {
          setSkillResults([])
          setSkillTotal(0)
          setSkillHasMore(false)
        }
      } finally {
        if (!cancelled) setSkillLoading(false)
      }
    }, 150)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [skillOpen, skillQuery, skillCategory, projectId, skillRefreshTick])

  const loadMoreSkills = async () => {
    if (!projectId || skillLoadingMore || !skillHasMore) return
    setSkillLoadingMore(true)
    try {
      const nextPage = skillPage + 1
      const catParam = skillCategory === '__MINE__' ? '' : skillCategory
      const qs = new URLSearchParams({
        q: skillQuery.trim(),
        category: catParam,
        page: String(nextPage),
        size: '500',
      })
      const res = await api<{ items: QuickSkillItem[]; total: number; page: number; hasMore: boolean }>(
        `/api/workshop/projects/${projectId}/agent/skills/quick-search?${qs.toString()}`,
      )
      const more = Array.isArray(res?.items) ? res.items : []
      setSkillResults((prev) => {
        const seen = new Set(prev.map((x) => x.externalId))
        return [...prev, ...more.filter((x) => !seen.has(x.externalId))]
      })
      setSkillPage(nextPage)
      setSkillHasMore(Boolean(res?.hasMore))
    } catch {
      // ignore
    } finally {
      setSkillLoadingMore(false)
    }
  }

  const displayedSkills = useMemo(() => {
    if (skillCategory !== '__MINE__') return skillResults
    const pinnedSet = new Set(pinnedSkills.map((s) => s.externalId))
    return skillResults.filter((s) => s.categoryId === 'cat_custom' || pinnedSet.has(s.externalId))
  }, [skillResults, skillCategory, pinnedSkills])

  const PRIMARY_SKILL_CATS = useMemo(
    () => [
      { id: 'cat_drama', label: '完整工作流' },
      { id: 'cat_product', label: '剧本创作' },
      { id: 'cat_anime', label: '角色/场景' },
      { id: 'cat_short', label: '分镜与提示词' },
    ],
    [],
  )

  const extraSkillCats = useMemo(() => {
    const primaryIds = new Set([...PRIMARY_SKILL_CATS.map((c) => c.id), 'cat_custom'])
    return skillCategories.filter((c) => !primaryIds.has(c.id))
  }, [skillCategories, PRIMARY_SKILL_CATS])

  const activeSkillCategoryLabel = useMemo(() => {
    if (!skillCategory) return '默认调用'
    if (skillCategory === '__MINE__') return '我的技能'
    const p = PRIMARY_SKILL_CATS.find((c) => c.id === skillCategory)
    if (p) return p.label
    const ex = skillCategories.find((c) => c.id === skillCategory)
    return ex?.name || '筛选'
  }, [skillCategory, PRIMARY_SKILL_CATS, skillCategories])

  const parentTitleMap = useMemo(() => {
    const map = new Map<number, string>()
    for (const n of nodes) map.set(n.id, n.title)
    return map
  }, [nodes])

  const atCounts = useMemo(() => {
    const counts = { ALL: 0, IMAGE: 0, VIDEO: 0, AUDIO: 0, DOC: 0, SCENE_3D: 0, CONTAINER: 0 }
    for (const n of nodes) {
      counts.ALL++
      if (isContainerType(n.nodeType)) counts.CONTAINER++
      else if (n.nodeType === 'DOCUMENT') counts.DOC++
      else if (n.nodeType === 'SCENE_3D') counts.SCENE_3D++
      else if (n.nodeType === 'ASSET') {
        if (n.mediaKind === 'VIDEO') counts.VIDEO++
        else if (n.mediaKind === 'AUDIO' || n.mediaKind === 'MUSIC') counts.AUDIO++
        else counts.IMAGE++
      }
    }
    return counts
  }, [nodes])

  const atCandidates = useMemo(() => {
    const q = atQuery.trim().toLowerCase()
    return nodes.filter((n) => {
      if (atFavOnly && !n.favoriteTakeId) return false
      if (atFilter === 'CONTAINER' && !isContainerType(n.nodeType)) return false
      if (atFilter === 'DOC' && n.nodeType !== 'DOCUMENT') return false
      if (atFilter === 'SCENE_3D' && n.nodeType !== 'SCENE_3D') return false
      if (atFilter === 'IMAGE' && !(n.nodeType === 'ASSET' && (n.mediaKind === 'IMAGE' || n.mediaKind === 'MIXED'))) return false
      if (atFilter === 'VIDEO' && !(n.nodeType === 'ASSET' && (n.mediaKind === 'VIDEO' || n.mediaKind === 'MIXED'))) return false
      if (atFilter === 'AUDIO' && !(n.nodeType === 'ASSET' && (n.mediaKind === 'AUDIO' || n.mediaKind === 'MUSIC'))) return false
      if (q) {
        const parentName = n.parentId ? parentTitleMap.get(n.parentId) || '' : ''
        const hay = `${n.title} ${n.description || ''} ${parentName}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [nodes, atQuery, atFilter, atFavOnly, parentTitleMap])

  // 监听预览素材或对比槽位切换，触发小偶咔哒打板看新画面
  useEffect(() => {
    const active = compareMode
      ? activeSlotIdx === 1
        ? (compareSlotB ?? ephemeralPreview)
        : ephemeralPreview
      : ephemeralPreview
    const sig = active ? `${active.nodeId}:${active.takeId ?? ''}:${activeSlotIdx}` : ''
    if (sig && lastPreviewSigRef.current && sig !== lastPreviewSigRef.current) {
      setInspectPulseSeq((n) => n + 1)
    }
    lastPreviewSigRef.current = sig
  }, [activeSlotIdx, compareMode, compareSlotB, ephemeralPreview])

  useEffect(() => {
    return () => {
      if (doneFlashTimerRef.current) window.clearTimeout(doneFlashTimerRef.current)
      if (jumpHighlightTimerRef.current) window.clearTimeout(jumpHighlightTimerRef.current)
    }
  }, [])

  const updateScrollNav = useCallback(() => {
    const el = messagesScrollRef.current
    if (!el) return
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight
    const canScroll = el.scrollHeight - el.clientHeight > 40
    setShowScrollBottom(canScroll && distFromBottom > 48)
  }, [])

  // 将 TOOL 消息按顺序归并展示，仅渲染有用户可读价值的消息（USER / ASSISTANT / UI Card）
  // 批次生成进度卡完成后自动隐藏（只保留成果验收卡）
  const visibleMessages = useMemo(
    () =>
      messages.filter((m) => {
        if (m.role === 'USER') return true
        if (m.role !== 'ASSISTANT') return false
        const card = safeJsonParse<AgentUiCard>(m.uiCardJson)
        const isFinishedJobBatch =
          card?.cardType === 'job_batch' && card.total > 0 && card.completed + card.failed >= card.total
        const hasText = Boolean(m.contentText && m.contentText.trim())
        const hasReasoning = Boolean(m.reasoningContent && m.reasoningContent.trim())
        const rawCalls = safeJsonParse<Array<{ function?: { name: string } }>>(m.toolCallsJson) || []
        const hasTools = rawCalls.some((tc) => tc.function?.name)
        if (isFinishedJobBatch && !hasText && !hasReasoning && !hasTools) {
          return false
        }
        return true
      }),
    [messages],
  )

  useEffect(() => {
    const id = window.requestAnimationFrame(updateScrollNav)
    return () => window.cancelAnimationFrame(id)
  }, [visibleMessages, activeSessId, chatOpen, updateScrollNav])

  const handleJumpToPlanStep = useCallback(
    (step: PlanStep, stepIdx: number) => {
      if (!visibleMessages.length) return
      let targetMsgId: number | null = null

      // 1. 优先通过 update_plan_checklist 工具调用记录，精确定位该步骤首次进入 in_progress / done 的消息
      for (const m of visibleMessages) {
        if (m.role !== 'ASSISTANT' || !m.toolCallsJson) continue
        const calls = safeJsonParse<Array<{ function?: { name?: string; arguments?: string } }>>(m.toolCallsJson) || []
        for (const c of calls) {
          if (c.function?.name !== 'update_plan_checklist' || !c.function.arguments) continue
          const args = safeJsonParse<{ steps?: PlanStep[] }>(c.function.arguments)
          const found = args?.steps?.find((s) => s.id === step.id || s.title === step.title)
          if (found && (found.status === 'in_progress' || found.status === 'done')) {
            targetMsgId = m.id
            break
          }
        }
        if (targetMsgId !== null) break
      }

      // 2. 其次按步骤标题关键词匹配首次提及该步骤的对话消息
      if (targetMsgId === null) {
        const kw = step.title.replace(/^[\d.\s、:：-]+/, '').trim()
        const shortKw = kw.slice(0, Math.min(6, kw.length))
        for (const m of visibleMessages) {
          const hay = `${m.contentText || ''}\n${m.reasoningContent || ''}\n${m.uiCardJson || ''}`
          if ((kw && hay.includes(kw)) || (shortKw.length >= 2 && hay.includes(shortKw))) {
            targetMsgId = m.id
            break
          }
        }
      }

      // 3. 兜底按步骤在计划中的比例位置定位
      if (targetMsgId === null) {
        const ratio = planSteps.length > 1 ? stepIdx / (planSteps.length - 1) : 0
        const approxIdx = Math.min(
          visibleMessages.length - 1,
          Math.max(0, Math.floor(ratio * (visibleMessages.length - 1))),
        )
        targetMsgId = visibleMessages[approxIdx]?.id ?? null
      }

      if (targetMsgId === null) return
      const container = messagesScrollRef.current
      const el = container?.querySelector<HTMLElement>(`[data-msg-id="${targetMsgId}"]`)
      if (container && el) {
        const cRect = container.getBoundingClientRect()
        const eRect = el.getBoundingClientRect()
        const targetTop = container.scrollTop + (eRect.top - cRect.top) - 10
        fastScrollTo(container, targetTop, 150)
        setJumpHighlightMsgId(targetMsgId)
        if (jumpHighlightTimerRef.current) window.clearTimeout(jumpHighlightTimerRef.current)
        jumpHighlightTimerRef.current = window.setTimeout(() => setJumpHighlightMsgId(null), 1300)
      }
    },
    [visibleMessages, planSteps.length],
  )

  const handleNewSession = async (customTitle?: string) => {
    if (!projectId || creatingSession) return
    setCreatingSession(true)
    try {
      const title = customTitle?.trim() ? customTitle.trim().slice(0, 32) : `新对话 ${sessions.length + 1}`
      const created = await api<AgentSessionDTO>(`/api/workshop/projects/${projectId}/agent/sessions`, {
        method: 'POST',
        body: JSON.stringify({ title }),
      })
      setSessions((prev) => [created, ...prev.filter((s) => s.id !== created.id)])
      setActiveSessId(created.id)
    } catch (e) {
      console.warn('Create session failed', e)
    } finally {
      setCreatingSession(false)
    }
  }

  // 响应工作台「由此开启新会话」操作（必须位于条件 return 之前，遵守 React Hooks 规则）
  const lastNewChatSeqRef = useRef(0)
  useEffect(() => {
    if (!newChatRequestSeq || newChatRequestSeq === lastNewChatSeqRef.current) return
    lastNewChatSeqRef.current = newChatRequestSeq
    void handleNewSession(newChatRequestTitle || undefined)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newChatRequestSeq])

  const isRunning = activeRun?.status === 'RUNNING'

  const handleResize = (e: React.MouseEvent) => {
    e.preventDefault()
    setIsDraggingSplit(true)
    const bodyEl = (e.currentTarget as HTMLElement).closest('.fws-body') as HTMLElement | null
    const bodyRect = bodyEl?.getBoundingClientRect()
    const totalW = bodyRect ? bodyRect.width : window.innerWidth
    const rightEdge = bodyRect ? bodyRect.right : window.innerWidth
    const onMove = (ev: MouseEvent) => {
      const nextRatio = (rightEdge - ev.clientX) / Math.max(400, totalW)
      if (floating) {
        setCanvasChatRatio(nextRatio)
      } else {
        setChatRatio(nextRatio)
      }
    }
    const onUp = () => {
      setIsDraggingSplit(false)
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  const handleCloseSession = async (sid: number) => {
    if (!projectId || deletingSessId !== null) return
    setDeletingSessId(sid)
    let removed = false
    try {
      await api(`/api/workshop/projects/${projectId}/agent/sessions/${sid}`, { method: 'DELETE' })
      removed = true
    } catch (e: any) {
      const msg = String(e?.message || '')
      if (msg.includes('不存在') || msg.includes('NOT_FOUND') || msg.includes('404')) {
        // 后端该会话已不存在，直接从前端清理幽灵 Tab
        removed = true
      } else {
        console.warn('Delete session failed', e)
        setRunError(msg || '删除会话失败')
      }
    } finally {
      setDeletingSessId(null)
      setConfirmDeleteSess(null)
    }
    if (removed) {
      delete sessionScrollPosRef.current[sid]
      setSessions((prev) => {
        const next = prev.filter((s) => s.id !== sid)
        setActiveSessId((cur) => (cur === sid ? (next[0]?.id ?? null) : cur))
        return next
      })
    }
  }

  const syncSessionPrefs = async (patch: {
    permissionMode?: AgentPermissionMode
    autoAdvance?: boolean
    pinnedSkills?: string[]
  }) => {
    if (!projectId || !activeSessId) return
    try {
      const updated = await api<AgentSessionDTO>(`/api/workshop/projects/${projectId}/agent/sessions/${activeSessId}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      })
      setSessions((prev) => prev.map((s) => (s.id === updated.id ? updated : s)))
    } catch (e) {
      console.warn('Update session prefs failed', e)
    }
  }

  const handlePickAtNode = (nodeId: number) => {
    const n = nodes.find((x) => x.id === nodeId)
    if (!n) return
    const primary = getPrimaryTake(n)
    const key = `node-${n.id}${primary ? `-${primary.id}` : ''}`
    if (chatRefs.some((r) => r.nodeId === n.id)) {
      const existing = chatRefs.find((r) => r.nodeId === n.id)
      if (existing) removeChatRef(existing.key)
      return
    }
    addChatRef({
      key,
      nodeId: n.id,
      takeId: primary?.id,
      title: n.title,
      kind: primary?.kind ?? n.nodeType,
      fileRef: primary?.fileRef,
      url: primary?.url,
      snippet: n.nodeType === 'DOCUMENT' ? String(n.content?.markdown || '').slice(0, 160) : n.description || undefined,
    })
    if (input.endsWith('@')) setInput((v) => v.slice(0, -1))
  }

  const handlePinSkill = (skill: QuickSkillItem) => {
    if (pinnedSkills.some((s) => s.externalId === skill.externalId)) {
      handleUnpinSkill(skill.externalId)
      return
    }
    const next = [...pinnedSkills, { externalId: skill.externalId, name: skill.name }]
    setPinnedSkills(next)
    if (input.endsWith('/')) setInput((v) => v.slice(0, -1))
    void syncSessionPrefs({ pinnedSkills: next.map((s) => s.externalId) })
  }

  const handleUnpinSkill = (externalId: string) => {
    const next = pinnedSkills.filter((s) => s.externalId !== externalId)
    setPinnedSkills(next)
    void syncSessionPrefs({ pinnedSkills: next.map((s) => s.externalId) })
  }

  const handleUploadSkillFiles = async (files: FileList | null) => {
    if (!files || files.length === 0 || !projectId) return
    setSkillUploadMenuOpen(false)
    const fileArr = Array.from(files)
    const primary =
      fileArr.find((f) => f.name.toLowerCase() === 'skill.md') ||
      fileArr.find((f) => /\.(md|markdown|txt)$/i.test(f.name)) ||
      fileArr[0]
    if (!primary) return
    try {
      const contentMd = await primary.text()
      const relPath = (primary as File & { webkitRelativePath?: string }).webkitRelativePath || ''
      const folderName = relPath.includes('/') ? relPath.split('/')[0] : ''
      const fallbackName = (folderName || primary.name.replace(/\.(md|markdown|txt)$/i, '')).trim() || '自定义技能'
      const h1Match = contentMd.match(/^#\s+(.+)$/m)
      const name = h1Match ? h1Match[1].trim() : fallbackName
      const created = await api<QuickSkillItem>(`/api/workshop/projects/${projectId}/agent/skills/custom`, {
        method: 'POST',
        body: JSON.stringify({ name, contentMd }),
      })
      setSkillRefreshTick((t) => t + 1)
      setSkillCategory('__MINE__')
      handlePinSkill(created)
    } catch (e) {
      console.warn('Upload custom skill failed', e)
    }
  }

  const handleCreateCustomSkill = async () => {
    if (!projectId || !customSkillName.trim() || customSkillSaving) return
    setCustomSkillSaving(true)
    try {
      const created = await api<QuickSkillItem>(`/api/workshop/projects/${projectId}/agent/skills/custom`, {
        method: 'POST',
        body: JSON.stringify({
          name: customSkillName.trim(),
          description: customSkillDesc.trim(),
          contentMd: customSkillContent.trim() || `# ${customSkillName.trim()}\n\n${customSkillDesc.trim()}`,
        }),
      })
      setCustomSkillModalOpen(false)
      setCustomSkillName('')
      setCustomSkillDesc('')
      setCustomSkillContent('')
      setSkillRefreshTick((t) => t + 1)
      setSkillCategory('__MINE__')
      handlePinSkill(created)
    } catch (e) {
      console.warn('Create custom skill failed', e)
    } finally {
      setCustomSkillSaving(false)
    }
  }

  const updateAtCatsScroll = useCallback(() => {
    const el = atCatsRef.current
    if (!el) return
    const left = el.scrollLeft > 2
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 2
    setAtCatsScroll((prev) => (prev.left === left && prev.right === right ? prev : { left, right }))
  }, [])

  useEffect(() => {
    if (!atOpen) return
    const el = atCatsRef.current
    if (!el) return
    updateAtCatsScroll()
    const ro = new ResizeObserver(updateAtCatsScroll)
    ro.observe(el)
    return () => ro.disconnect()
  }, [atOpen, updateAtCatsScroll])

  if (!chatOpen) return null

  const handleToggleAllowedModel = (tab: 'text' | 'video' | 'image' | 'threed' | 'audio', modelId: string) => {
    setAllowedModels((prev) => {
      const curr = prev[tab] || []
      const exists = curr.includes(modelId)
      const nextList = exists ? curr.filter((id) => id !== modelId) : [...curr, modelId]
      const next = { ...prev, [tab]: nextList }
      if (saveModelsAsDefault) {
        try {
          localStorage.setItem('fws_agent_allowed_models_default_v1', JSON.stringify(next))
        } catch {
          // ignore
        }
      }
      return next
    })
  }

  const handleSelectPermissionMode = (mode: AgentPermissionMode) => {
    const nextAuto = mode === 'AUTO'
    setPermMode(mode)
    setAutoAdvance(nextAuto)
    setPermMenuOpen(false)
    void syncSessionPrefs({ permissionMode: mode, autoAdvance: nextAuto })
  }

  const handleSend = async (overrideText?: string, explicitRefNodeId?: number) => {
    const text = (overrideText ?? input).trim()
    if (!text || sending || isRunning || !projectId || !activeSessId) return
    setSendPulseSeq((n) => n + 1)
    setSending(true)
    setRunError(null)
    if (overrideText === undefined) setInput('')
    try {
      const refsPayload = chatRefs.map((r) => ({ nodeId: r.nodeId, title: r.title, kind: r.kind, fileRef: r.fileRef }))
      // 方案 A：普通对话不再隐式附带预览区资源；仅当预览内编辑工具显式派发指令时附带目标节点引用
      if (explicitRefNodeId && !refsPayload.some((r) => r.nodeId === explicitRefNodeId)) {
        const refNode = nodes.find((n) => n.id === explicitRefNodeId)
        if (refNode) {
          const primary = getPrimaryTake(refNode)
          refsPayload.unshift({
            nodeId: refNode.id,
            title: refNode.title,
            kind: primary?.kind ?? refNode.nodeType,
            fileRef: primary?.fileRef,
          })
        }
      }
      const res = await api<{ runId: number; status: AgentRunDTO['status'] }>(
        `/api/workshop/projects/${projectId}/agent/sessions/${activeSessId}/turns`,
        {
          method: 'POST',
          body: JSON.stringify({
            text,
            refs: refsPayload,
            pinnedSkillIds: pinnedSkills.map((s) => s.externalId),
            permissionMode: permMode,
            autoAdvance,
          }),
        },
      )
      setActiveRun({ id: res.runId, sessionId: activeSessId, projectId, status: res.status, stepCount: 0 })
      clearChatRefs()
      scrollToBottom()
    } catch (err: any) {
      setRunError(err?.message || '发送失败，请检查模型配置')
      setInput(text)
    } finally {
      setSending(false)
    }
  }

  const handleCancelRun = async () => {
    if (!projectId || !activeRun) return
    setRejectPulseSeq((n) => n + 1)
    try {
      await api(`/api/workshop/projects/${projectId}/agent/runs/${activeRun.id}/cancel`, { method: 'POST' })
    } catch (e) {
      console.warn('Cancel run failed', e)
    }
  }

  const handleSubmitAnswers = async (runId: number, answers: Record<string, string | string[]>) => {
    if (!projectId || cardBusy) return
    setConfirmPulseSeq((n) => n + 1)
    setCardBusy(true)
    try {
      await api(`/api/workshop/projects/${projectId}/agent/runs/${runId}/answer`, {
        method: 'POST',
        body: JSON.stringify({ answers }),
      })
    } catch (err: any) {
      setRunError(err?.message || '提交回答失败')
    } finally {
      setCardBusy(false)
    }
  }

  const handleSubmitApproval = async (
    runId: number,
    approved: boolean,
    selectedItemIds?: string[],
    modelOverrides?: Record<string, string>,
  ) => {
    if (!projectId || cardBusy) return
    if (approved) {
      setConfirmPulseSeq((n) => n + 1)
    } else {
      setRejectPulseSeq((n) => n + 1)
    }
    setCardBusy(true)
    try {
      await api(`/api/workshop/projects/${projectId}/agent/runs/${runId}/approve`, {
        method: 'POST',
        body: JSON.stringify({ approved, selectedItemIds, modelOverrides }),
      })
    } catch (err: any) {
      setRunError(err?.message || '审批提交失败')
    } finally {
      setCardBusy(false)
    }
  }

  const handleContinueReview = async (runId: number, feedback?: string) => {
    if (!projectId || cardBusy) return
    setConfirmPulseSeq((n) => n + 1)
    setCardBusy(true)
    try {
      await api(`/api/workshop/projects/${projectId}/agent/runs/${runId}/continue`, {
        method: 'POST',
        body: JSON.stringify({ feedback }),
      })
    } catch (err: any) {
      setRunError(err?.message || '继续执行失败')
    } finally {
      setCardBusy(false)
    }
  }

  const renderMessageCard = (m: AgentMessageDTO) => {
    const card = safeJsonParse<AgentUiCard>(m.uiCardJson)
    if (!card) return null
    const targetRunId = m.runId || activeRun?.id || 0

    if (card.cardType === 'ask_user') {
      return (
        <AskUserCard
          card={card}
          submitting={cardBusy}
          onSubmit={(ans) => void handleSubmitAnswers(targetRunId, ans)}
        />
      )
    }
    if (card.cardType === 'approval') {
      const models = card.mediaType === 'VIDEO' ? modelsByModality.video : modelsByModality.image
      return (
        <ApprovalCard
          card={card}
          models={models}
          nodes={nodes}
          submitting={cardBusy}
          onOpenNode={(nid) => openPreview(nid)}
          onApprove={(ids, overrides) => void handleSubmitApproval(targetRunId, true, ids, overrides)}
          onReject={() => void handleSubmitApproval(targetRunId, false)}
        />
      )
    }
    if (card.cardType === 'job_batch') {
      if (card.total > 0 && card.completed + card.failed >= card.total) {
        return null
      }
      return <JobBatchCard card={card} onOpenNode={(nid) => openPreview(nid)} />
    }
    if (card.cardType === 'review_ready') {
      // 从同 run（或最近一条）审批卡匹配成功项的实际消耗积分，未命中则按标准单价估算兜底
      const approvalCards = messages
        .filter((msg) => msg.role === 'ASSISTANT' && (!m.runId || msg.runId === m.runId))
        .map((msg) => safeJsonParse<AgentUiCard>(msg.uiCardJson))
        .filter((c): c is Extract<AgentUiCard, { cardType: 'approval' }> => c?.cardType === 'approval')
      const approvalItems = approvalCards.flatMap((c) => c.items || [])
      const succeededItems = (card.items || []).filter((it) => it.status === 'SUCCEEDED' || it.url)
      let actualCredits = 0
      if (succeededItems.length > 0) {
        for (const it of succeededItems) {
          const matched =
            approvalItems.find((a) => a.targetNodeId === it.workspaceNodeId && a.mediaType === it.mediaType) ||
            approvalItems.find((a) => a.targetNodeTitle === it.nodeTitle && a.mediaType === it.mediaType)
          if (matched && matched.estimatedCredits > 0) {
            const perUnit = matched.count && matched.count > 1 ? Math.round(matched.estimatedCredits / matched.count) : matched.estimatedCredits
            actualCredits += Math.max(1, perUnit)
          } else {
            actualCredits += it.mediaType === 'VIDEO' ? 20 : 5
          }
        }
      } else if (card.succeeded > 0) {
        const lastApproval = approvalCards[approvalCards.length - 1]
        if (lastApproval && lastApproval.totalCredits > 0) {
          actualCredits = lastApproval.totalCredits
        } else {
          actualCredits = card.succeeded * 5
        }
      }

      return (
        <ReviewReadyCard
          card={card}
          actualCredits={actualCredits}
          submitting={cardBusy}
          onOpenNode={(nid) => openPreview(nid)}
          onContinue={(fb) => void handleContinueReview(targetRunId, fb)}
        />
      )
    }
    return null
  }

  const effectiveChatRatio = floating ? canvasChatRatio : chatRatio
  const shellWidthStyle = floating
    ? { width: `calc(${(canvasChatRatio * 100).toFixed(2)}% - 14px)`, minWidth: CHAT_MIN_WIDTH }
    : { width: `calc(${(chatRatio * 100).toFixed(2)}% + 3px)`, minWidth: CHAT_MIN_WIDTH }

  const chatAside = (
    <aside
      className={`fws-island fws-chat ${floating ? 'is-floating' : ''} ${isDraggingSplit ? 'is-dragging-split' : ''}`}
      style={{ width: '100%', height: '100%' }}
    >
        {/* 持久化多会话 Tab 顶栏 */}
        <div className="fws-chat-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 4, overflowX: 'auto', flex: 1 }}>
            {sessions.map((s) => (
              <div
                key={s.id}
                className={`fws-timeline-tab ${s.id === activeSessId ? 'is-active' : ''}`}
                onClick={() => switchActiveSession(s.id)}
              >
                <MessageSquare size={12} style={{ color: s.id === activeSessId ? 'var(--ws-accent)' : 'var(--ws-text-3)', flexShrink: 0 }} />
                <span style={{ maxWidth: 110, overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.title}</span>
                {sessions.length > 1 && (
                  <span
                    onClick={(e) => {
                      e.stopPropagation()
                      setConfirmDeleteSess(s)
                    }}
                    style={{ opacity: 0.6, display: 'inline-flex' }}
                    title="删除该会话"
                  >
                    <X size={11} />
                  </span>
                )}
              </div>
            ))}
            <button className="fws-btn is-sm is-square" onClick={() => void handleNewSession()} title="新建持久化会话">
              <Plus size={13.5} />
            </button>
          </div>
          <button
            className="fws-btn is-sm is-square"
            onClick={() => {
              if (floating) {
                setCanvasChatRatio(canvasChatRatio >= 0.6 ? 0.3 : 0.65)
              } else {
                setChatRatio(chatRatio >= 0.6 ? 0.5 : 0.65)
              }
            }}
            title={effectiveChatRatio >= 0.6 ? (floating ? '恢复紧凑对话宽度 (30%)' : '恢复 1:1 均分比例') : '加宽对话与预览区 (65%)'}
          >
            {effectiveChatRatio >= 0.6 ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
          </button>
          <button className="fws-btn is-sm is-square" onClick={() => toggleChat(false)} title="收起对话">
            <X size={14} />
          </button>
        </div>

        {/* 融合 Agent 顶舱：跨会话独立预览区 + Director Agent + 任务计划 */}
        {(() => {
          const slotANode = ephemeralPreview ? nodes.find((n) => n.id === ephemeralPreview.nodeId) : null
          const isVisualPreviewNode = (n?: typeof slotANode, takeId?: string) => {
            if (!n) return false
            const tk = takeId ? n.takes.find((t) => t.id === takeId) : getPrimaryTake(n)
            if (tk?.kind === 'IMAGE' || tk?.kind === 'VIDEO') return true
            return (
              n.nodeType === 'ASSET' &&
              (n.mediaKind === 'IMAGE' || n.mediaKind === 'VIDEO' || n.mediaKind === 'MIXED')
            )
          }
          const hasPreview = Boolean(ephemeralPreview && isVisualPreviewNode(slotANode, ephemeralPreview?.takeId))
          const slotBNode = compareSlotB ? nodes.find((n) => n.id === compareSlotB.nodeId) : null
          const activeSlot = compareMode
            ? activeSlotIdx === 1
              ? (compareSlotB ?? ephemeralPreview)
              : ephemeralPreview
            : ephemeralPreview
          const activeSlotNode = activeSlot ? nodes.find((n) => n.id === activeSlot.nodeId) : null

          const selectCompareSlot = (idx: 0 | 1) => {
            setActiveSlotIdx(idx)
          }

          const toggleCompareMode = () => {
            setCompareMode((v) => {
              const next = !v
              if (next) {
                setPreviewFolded(false)
                if (!compareSlotB) setActiveSlotIdx(1)
              } else {
                setActiveSlotIdx(0)
              }
              return next
            })
          }

          return (
            <div ref={capsuleRef} className={`fws-agent-capsule ${!previewFolded ? 'is-expanded' : ''}`}>
              {/* 统一全舱背景层：翡翠绿色丝绸纹理或用户自定义背景图片，贯通 Agent 顶条 + 任务计划 + 预览区 */}
              <div className="fws-capsule-bg-layer" aria-hidden="true">
                {agentBg.type === 'image' ? (
                  <>
                    <img src={agentBg.dataUrl} alt="" className="fws-capsule-bg-img" />
                    <div className="fws-capsule-bg-scrim" />
                  </>
                ) : (
                  <SilkShaderCanvas
                    palette={agentBg.palette}
                    speed={isRunning ? 0.85 : 0.4}
                    grain={0.035}
                    style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0.92 }}
                  />
                )}
              </div>

              {/* 顶条：整条点击可展开/收起预览区，未放入资源时显示「在这里预览资源」 */}
              {(() => {
                const mascotLifecycle: MascotLifecycle =
                  runError || activeRun?.status === 'FAILED'
                    ? 'error'
                    : activeRun?.status === 'WAITING_APPROVAL' ||
                        activeRun?.status === 'WAITING_USER_INPUT' ||
                        activeRun?.status === 'AWAITING_REVIEW'
                      ? 'waiting'
                      : activeRun?.status === 'WAITING_JOBS' ||
                          (isRunning &&
                            (streamTools.some((t) => t.status === 'running') ||
                              planSteps.some((s) => s.status === 'in_progress')))
                        ? 'working'
                        : sending || isRunning
                          ? 'thinking'
                          : doneFlash
                            ? 'done'
                            : 'idle'

                const donePlanCount = planSteps.filter((s) => s.status === 'done').length
                const statusCaption =
                  mascotLifecycle === 'working'
                    ? planSteps.length > 0
                      ? `拍摄中 ${donePlanCount}/${planSteps.length}`
                      : '执行中…'
                    : mascotLifecycle === 'thinking'
                      ? '构思中…'
                      : mascotLifecycle === 'waiting'
                        ? '等你确认'
                        : mascotLifecycle === 'done'
                          ? '已完成'
                          : mascotLifecycle === 'error'
                            ? '遇到问题'
                            : null

                return (
                  <div
                    className="fws-capsule-head is-toggleable"
                    onClick={() => setPreviewFolded((v) => !v)}
                    title={previewFolded ? '点击展开预览区' : '点击收起预览区'}
                  >
                    <div className="fws-capsule-head-inner">
                      <div className="fws-chat-aura-content" style={{ minWidth: 0, flex: 1 }}>
                        <div className="fws-capsule-brand-row">
                          <DirectorClapperMascot
                            lifecycle={mascotLifecycle}
                            isTyping={inputFocused || input.trim().length > 0}
                            typeBeatSeq={typeBeatSeq}
                            triggerPulseSeq={triggerPulseSeq}
                            inspectPulseSeq={inspectPulseSeq}
                            sendPulseSeq={sendPulseSeq}
                            confirmPulseSeq={confirmPulseSeq}
                            rejectPulseSeq={rejectPulseSeq}
                            compareMode={compareMode}
                            panelRatio={effectiveChatRatio}
                            hasPreview={hasPreview && !previewFolded}
                            size={36}
                          />
                          {statusCaption && (
                            <span className={`fws-mascot-status is-${mascotLifecycle} fws-mono`}>
                              {statusCaption}
                            </span>
                          )}
                          {hasPreview && activeSlotNode ? (
                            <span
                              className="fws-capsule-focus-label"
                              title={`点击展开/收起 · ${activeSlotNode.title}`}
                            >
                              {statusCaption ? '· ' : ''}
                              {compareMode ? `[${activeSlotIdx === 1 && compareSlotB ? 'B' : 'A'}] ` : ''}
                              {activeSlotNode.title}
                            </span>
                          ) : (
                            !statusCaption && <span className="fws-capsule-idle-hint">在这里预览资源</span>
                          )}
                        </div>
                      </div>

                      {hasPreview && (
                        <div className="fws-capsule-actions" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            className={`fws-capsule-icon-btn ${compareMode ? 'is-active' : ''}`}
                            onClick={toggleCompareMode}
                            title={compareMode ? '退出对比模式' : '开启双资源对比'}
                          >
                            <Columns2 size={13} />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )
              })()}

              {/* 融合弹性预览区（跨会话自由预览，无资源时也支持展开空态引导） */}
              <div className={`fws-capsule-reveal ${!previewFolded ? 'is-open' : ''}`}>
                <div className="fws-capsule-reveal-inner">
                  {hasPreview && ephemeralPreview ? (
                    <div className={`fws-capsule-preview ${!compareMode ? 'is-single-bleed' : ''}`}>
                  {compareMode ? (
                    <>
                      {compareSideBySide ? (
                        <div className="fws-capsule-compare-grid">
                          <PreviewCardInChat
                            card={{ cardType: 'preview_node', nodeId: ephemeralPreview.nodeId, takeId: ephemeralPreview.takeId }}
                            slotLabel="A"
                            isSlotActive={activeSlotIdx === 0}
                            onSelectSlot={() => selectCompareSlot(0)}
                            onSlotMetrics={setSlotAMetrics}
                            onDispatchEditPrompt={(p) => void handleSend(p, ephemeralPreview.nodeId)}
                          />
                          {compareSlotB ? (
                            <PreviewCardInChat
                              card={{ cardType: 'preview_node', nodeId: compareSlotB.nodeId, takeId: compareSlotB.takeId }}
                              slotLabel="B"
                              isSlotActive={activeSlotIdx === 1}
                              onSelectSlot={() => selectCompareSlot(1)}
                              onDispatchEditPrompt={(p) => void handleSend(p, compareSlotB.nodeId)}
                            />
                          ) : (
                            <div className="fws-capsule-compare-empty-host">
                              <div
                                className={`fws-capsule-compare-empty ${activeSlotIdx === 1 ? 'is-slot-active' : ''}`}
                                style={
                                  slotAMetrics?.width && slotAMetrics?.aspectRatio
                                    ? { width: slotAMetrics.width, aspectRatio: slotAMetrics.aspectRatio, minHeight: 0 }
                                    : slotAMetrics?.height
                                      ? { width: '100%', height: slotAMetrics.height, minHeight: 0 }
                                      : undefined
                                }
                                onClick={() => setActiveSlotIdx(1)}
                              >
                                <span className="fws-slot-tag">B</span>
                                <Plus size={16} style={{ color: 'rgba(238, 241, 245, 0.72)' }} />
                                <span>点击左侧资源加入对比</span>
                              </div>
                            </div>
                          )}
                        </div>
                      ) : (
                        /* 窄屏自动降级为 A / B 手动切换，保留双槽内容 */
                        <div className="fws-capsule-compare-stacked">
                          <div className="fws-capsule-compare-tabs">
                            <button
                              className={`fws-capsule-compare-tab ${activeSlotIdx === 0 ? 'is-active' : ''}`}
                              onClick={() => selectCompareSlot(0)}
                            >
                              <span className="fws-slot-tag">A</span>
                              <span>{slotANode?.title || '槽位 A'}</span>
                            </button>
                            <button
                              className={`fws-capsule-compare-tab ${activeSlotIdx === 1 ? 'is-active' : ''}`}
                              onClick={() => selectCompareSlot(1)}
                            >
                              <span className="fws-slot-tag">B</span>
                              <span>{slotBNode?.title || '点击左侧添加对比'}</span>
                            </button>
                          </div>

                          {activeSlotIdx === 1 ? (
                            compareSlotB ? (
                              <PreviewCardInChat
                                card={{ cardType: 'preview_node', nodeId: compareSlotB.nodeId, takeId: compareSlotB.takeId }}
                                slotLabel="B"
                                isSlotActive
                                onDispatchEditPrompt={(p) => void handleSend(p, compareSlotB.nodeId)}
                              />
                            ) : (
                              <div className="fws-capsule-compare-empty-host">
                                <div
                                  className="fws-capsule-compare-empty is-slot-active"
                                  style={
                                    slotAMetrics?.width && slotAMetrics?.aspectRatio
                                      ? { width: slotAMetrics.width, aspectRatio: slotAMetrics.aspectRatio, minHeight: 0 }
                                      : slotAMetrics?.height
                                        ? { width: '100%', height: slotAMetrics.height, minHeight: 0 }
                                        : { width: '100%', minHeight: 160 }
                                  }
                                >
                                  <Plus size={16} style={{ color: 'rgba(238, 241, 245, 0.72)' }} />
                                  <span>点击左侧任意资源填入对比槽 B</span>
                                </div>
                              </div>
                            )
                          ) : (
                            <PreviewCardInChat
                              card={{ cardType: 'preview_node', nodeId: ephemeralPreview.nodeId, takeId: ephemeralPreview.takeId }}
                              slotLabel="A"
                              isSlotActive
                              onSlotMetrics={setSlotAMetrics}
                              onDispatchEditPrompt={(p) => void handleSend(p, ephemeralPreview.nodeId)}
                            />
                          )}
                        </div>
                      )}
                    </>
                  ) : (
                    <PreviewCardInChat
                      card={{ cardType: 'preview_node', nodeId: ephemeralPreview.nodeId, takeId: ephemeralPreview.takeId }}
                      onDispatchEditPrompt={(p) => void handleSend(p, ephemeralPreview.nodeId)}
                    />
                  )}
                    </div>
                  ) : (
                    <div className="fws-capsule-preview-empty">
                      <ImageIcon size={20} style={{ color: 'rgba(238, 241, 245, 0.45)' }} />
                      <span>点击左侧工作台中的图片或视频，即可在此预览与精修</span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )
        })()}

        {/* 对话内容流（展开预览时点击任意位置自动收起，拖选文本不误触发） */}
        <div className="fws-chat-messages-shell">
          <div
            ref={messagesScrollRef}
            className="fws-chat-messages"
            onClick={() => {
              if (!ephemeralPreview || previewFolded) return
              const sel = window.getSelection()?.toString().trim()
              if (sel) return
              setPreviewFolded(true)
            }}
            onScroll={(e) => {
              updateScrollNav()
              if (isRestoringScrollRef.current || !activeSessId || loadedSessIdRef.current !== activeSessId) return
              const el = e.currentTarget
              const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight <= 24
              sessionScrollPosRef.current[activeSessId] = { top: el.scrollTop, atBottom }
            }}
          >
            {visibleMessages.map((m) => {
              const isJumpTarget = jumpHighlightMsgId === m.id
              if (m.role === 'USER') {
                const refs = safeJsonParse<Array<{ title: string }>>(m.refsJson) || []
                return (
                  <div
                    key={m.id}
                    data-msg-id={m.id}
                    className={`fws-chat-msg-user ${isJumpTarget ? 'is-jump-highlight' : ''}`}
                  >
                    {refs.length > 0 && (
                      <div className="fws-mono" style={{ fontSize: 10.5, color: 'var(--ws-accent)', marginBottom: 4 }}>
                        {refs.map((r) => `@${r.title}`).join('  ')}
                      </div>
                    )}
                    <div>{m.contentText}</div>
                  </div>
                )
              }

              const rawCalls = safeJsonParse<Array<{ id?: string; function?: { name: string } }>>(m.toolCallsJson) || []
              const toolItems = rawCalls
                .filter((tc) => tc.function?.name)
                .map((tc) => ({ id: tc.id, name: tc.function!.name, status: 'done' as const }))

              return (
                <div
                  key={m.id}
                  data-msg-id={m.id}
                  className={`fws-chat-msg-assistant ${isJumpTarget ? 'is-jump-highlight' : ''}`}
                >
                  <ThinkingAndToolTrace
                    reasoning={m.reasoningContent}
                    toolCalls={toolItems}
                    durationSec={thinkDurations[m.id]}
                  />
                  {m.contentText && m.contentText.trim() !== '' && (
                    <div
                      className="fws-chat-md"
                      dangerouslySetInnerHTML={{ __html: renderMarkdown(m.contentText) }}
                    />
                  )}
                  {renderMessageCard(m)}
                </div>
              )
            })}

            {/* 实时流式输出气泡 */}
            {isRunning && (
              <div className="fws-chat-msg-assistant">
                <ThinkingAndToolTrace
                  reasoning={streamThinking}
                  toolCalls={streamTools}
                  streaming
                  thinkingActive={Boolean(streamThinking && !streamText && streamTools.length === 0)}
                  durationSec={streamThinkSec}
                />
                {streamText ? (
                  <div
                    className="fws-chat-md"
                    dangerouslySetInnerHTML={{ __html: renderMarkdown(streamText) }}
                  />
                ) : (
                  !streamThinking &&
                  streamTools.length === 0 && (
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--ws-text-3)', fontSize: 12 }}>
                      <Loader2 size={13} className="fws-spin" style={{ color: 'var(--ws-accent)' }} />
                      <span>正在分析工作台上下文与技能库…</span>
                    </div>
                  )
                )}
              </div>
            )}

            {runError && (
              <div className="fws-agent-error-banner">
                <AlertCircle size={13.5} style={{ flexShrink: 0 }} />
                <span>{runError}</span>
              </div>
            )}

            <div ref={listEndRef} />
          </div>

          {/* 对话历史底部快捷回底按钮（居中） */}
          {showScrollBottom && (
            <button
              type="button"
              className="fws-chat-scroll-fab is-bottom"
              onClick={() => {
                const el = messagesScrollRef.current
                if (el) fastScrollTo(el, el.scrollHeight - el.clientHeight, 150)
              }}
              title="回到底部"
              aria-label="回到底部"
            >
              <ArrowDown size={14} />
            </button>
          )}
        </div>

        {/* 底部内嵌式 Composer 卡片 */}
        <div className="fws-chat-composer-wrap">
          {/* @ 项目节点引用浮层（升级版：多维筛选 + 缩略图预览 + 连续多选） */}
          {atOpen && (
            <>
              <div style={{ position: 'fixed', inset: 0, zIndex: 150 }} onClick={() => setAtOpen(false)} />
              <div className="fws-composer-picker">
                <div className="fws-picker-head">
                  <div className="fws-picker-title-row">
                    <span className="fws-picker-title">
                      <AtSign size={13.5} style={{ color: 'var(--ws-accent)' }} />
                      <span>引用项目内容</span>
                      <span className="fws-picker-count">{atCandidates.length}</span>
                    </span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                      {chatRefs.length > 0 && (
                        <button
                          className="fws-pill"
                          style={{ height: 22, fontSize: 10.5 }}
                          onClick={clearChatRefs}
                        >
                          清空已选 ({chatRefs.length})
                        </button>
                      )}
                      <button
                        className="fws-icon-btn is-square"
                        style={{ width: 24, height: 24 }}
                        onClick={() => setAtOpen(false)}
                        title="关闭 (Esc)"
                      >
                        <X size={13} />
                      </button>
                    </div>
                  </div>

                  <div className="fws-picker-search">
                    <Search size={13} style={{ color: 'var(--ws-text-3)', flexShrink: 0 }} />
                    <input
                      placeholder="按名称、描述或所属目录搜索..."
                      value={atQuery}
                      autoFocus
                      onChange={(e) => setAtQuery(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Escape') setAtOpen(false) }}
                    />
                    {atQuery && (
                      <button
                        style={{ border: 'none', background: 'transparent', color: 'var(--ws-text-3)', cursor: 'pointer', padding: 0, display: 'inline-flex' }}
                        onClick={() => setAtQuery('')}
                      >
                        <X size={12} />
                      </button>
                    )}
                  </div>

                  <div className="fws-picker-cats-bar">
                    {atCatsScroll.left && (
                      <button
                        type="button"
                        className="fws-picker-cats-nav"
                        onClick={() => atCatsRef.current?.scrollBy({ left: -140, behavior: 'smooth' })}
                        title="上一页筛选项"
                      >
                        <ChevronLeft size={13} />
                      </button>
                    )}
                    <div
                      ref={atCatsRef}
                      className="fws-picker-cats is-frameless"
                      onScroll={updateAtCatsScroll}
                    >
                      {(
                        [
                          ['ALL', '全部', atCounts.ALL],
                          ['IMAGE', '图片', atCounts.IMAGE],
                          ['VIDEO', '视频', atCounts.VIDEO],
                          ['AUDIO', '音频', atCounts.AUDIO],
                          ['DOC', '文档', atCounts.DOC],
                          ['SCENE_3D', '3D', atCounts.SCENE_3D],
                          ['CONTAINER', '分组/序列', atCounts.CONTAINER],
                        ] as const
                      ).map(([k, lbl, cnt], idx) => (
                        <span key={k} className="fws-picker-cat-seg">
                          {idx > 0 && <span className="fws-picker-cat-sep">|</span>}
                          <button
                            type="button"
                            className={`fws-picker-cat-link ${atFilter === k ? 'is-active' : ''}`}
                            onClick={() => setAtFilter(k)}
                          >
                            <span>{lbl}</span>
                            <span className="fws-picker-cat-num">{cnt}</span>
                          </button>
                        </span>
                      ))}
                      <span className="fws-picker-cat-seg">
                        <span className="fws-picker-cat-sep">|</span>
                        <button
                          type="button"
                          className={`fws-picker-cat-link ${atFavOnly ? 'is-active' : ''}`}
                          onClick={() => setAtFavOnly((v) => !v)}
                        >
                          <Heart size={10.5} fill={atFavOnly ? 'currentColor' : 'none'} />
                          <span>收藏定稿</span>
                        </button>
                      </span>
                    </div>
                    {atCatsScroll.right && (
                      <button
                        type="button"
                        className="fws-picker-cats-nav"
                        onClick={() => atCatsRef.current?.scrollBy({ left: 140, behavior: 'smooth' })}
                        title="下一页筛选项"
                      >
                        <ChevronRight size={13} />
                      </button>
                    )}
                  </div>
                </div>

                <div className="fws-picker-list">
                  {atCandidates.map((n) => {
                    const primary = getPrimaryTake(n)
                    const picked = chatRefs.some((r) => r.nodeId === n.id)
                    const parentName = n.parentId ? parentTitleMap.get(n.parentId) : null
                    return (
                      <button
                        key={n.id}
                        className={`fws-picker-row ${picked ? 'is-picked' : ''}`}
                        onClick={() => handlePickAtNode(n.id)}
                      >
                        <div className="fws-picker-thumb">
                          {primary?.kind === 'IMAGE' && primary.url ? (
                            <img src={primary.url} alt={n.title} loading="lazy" />
                          ) : primary?.kind === 'VIDEO' && primary.url ? (
                            <video src={primary.url} muted preload="metadata" />
                          ) : n.nodeType === 'GROUP' ? (
                            <Folder size={16} style={{ color: 'var(--warning, #f59e0b)' }} />
                          ) : n.nodeType === 'SEQUENCE' ? (
                            <ListOrdered size={16} style={{ color: 'var(--ws-accent)' }} />
                          ) : n.nodeType === 'DOCUMENT' ? (
                            <FileText size={16} />
                          ) : n.nodeType === 'SCENE_3D' ? (
                            <Box size={16} style={{ color: '#a855f7' }} />
                          ) : n.nodeType === 'EDIT' ? (
                            <Film size={16} style={{ color: 'var(--ws-accent)' }} />
                          ) : n.mediaKind === 'AUDIO' || n.mediaKind === 'MUSIC' ? (
                            <Music size={16} style={{ color: 'var(--ws-accent)' }} />
                          ) : n.mediaKind === 'VIDEO' ? (
                            <Video size={16} />
                          ) : (
                            <ImageIcon size={16} />
                          )}
                        </div>

                        <div className="fws-picker-info">
                          <div className="fws-picker-name-row">
                            <span className="fws-picker-name">{n.title}</span>
                            {parentName && <span className="fws-picker-tag">{parentName}</span>}
                            {n.takes.length > 0 && <span className="fws-picker-tag">{n.takes.length} 版</span>}
                          </div>
                          {(n.description || (n.nodeType === 'DOCUMENT' && n.content?.markdown)) && (
                            <div className="fws-picker-desc">
                              {n.nodeType === 'DOCUMENT'
                                ? String(n.content?.markdown || n.description || '').slice(0, 90)
                                : n.description}
                            </div>
                          )}
                        </div>

                        <span className="fws-picker-check">
                          <Check size={11} strokeWidth={3} />
                        </span>
                      </button>
                    )
                  })}
                  {atCandidates.length === 0 && (
                    <div className="fws-picker-empty">当前筛选条件下无匹配项目内容</div>
                  )}
                </div>

                <div className="fws-picker-foot" style={{ justifyContent: 'flex-end' }}>
                  <button
                    className="fws-pill is-active"
                    style={{ height: 22, padding: '0 10px' }}
                    onClick={() => setAtOpen(false)}
                  >
                    完成 ({chatRefs.length})
                  </button>
                </div>
              </div>
            </>
          )}

          {/* / 全量创作技能库面板（封面图 + 精简二级分类菜单 + 本地上传/新建图标） */}
          {skillOpen && (
            <>
              <div
                style={{ position: 'fixed', inset: 0, zIndex: 150 }}
                onClick={() => {
                  setSkillOpen(false)
                  setSkillCatMenuOpen(false)
                  setSkillMoreCatsOpen(false)
                  setSkillUploadMenuOpen(false)
                }}
              />
              <div className="fws-composer-picker">
                <div className="fws-picker-head">
                  <div className="fws-picker-title-row">
                    <span className="fws-picker-title">
                      <Slash size={13.5} style={{ color: 'var(--ws-accent)' }} />
                      <span>创作技能库</span>
                      <span className="fws-picker-count">
                        {skillCategory === '__MINE__' ? displayedSkills.length : skillTotal}
                      </span>
                    </span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                      {pinnedSkills.length > 0 && (
                        <span style={{ fontSize: 11, color: 'var(--ws-accent)', fontWeight: 500 }}>
                          已挂载 {pinnedSkills.length} 个
                        </span>
                      )}
                      <button
                        className="fws-icon-btn is-square"
                        style={{ width: 24, height: 24 }}
                        onClick={() => {
                          setSkillOpen(false)
                          setSkillCatMenuOpen(false)
                          setSkillUploadMenuOpen(false)
                        }}
                        title="关闭 (Esc)"
                      >
                        <X size={13} />
                      </button>
                    </div>
                  </div>

                  {/* 搜索栏 + 图1精简二级分类下拉 */}
                  <div className="fws-picker-search-row">
                    <div className="fws-picker-search" style={{ flex: 1, minWidth: 0 }}>
                      <Search size={13} style={{ color: 'var(--ws-text-3)', flexShrink: 0 }} />
                      <input
                        placeholder="搜索技能（短剧 / 分镜 / 三视图 / 广告 / 拉片）..."
                        value={skillQuery}
                        autoFocus
                        onChange={(e) => setSkillQuery(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') {
                            setSkillOpen(false)
                            setSkillCatMenuOpen(false)
                            setSkillUploadMenuOpen(false)
                          }
                        }}
                      />
                      {skillQuery && (
                        <button
                          style={{ border: 'none', background: 'transparent', color: 'var(--ws-text-3)', cursor: 'pointer', padding: 0, display: 'inline-flex' }}
                          onClick={() => setSkillQuery('')}
                        >
                          <X size={12} />
                        </button>
                      )}
                    </div>

                    <div className="fws-skill-cat-wrap">
                      <button
                        type="button"
                        className={`fws-skill-cat-trigger ${skillCatMenuOpen || skillCategory !== '' ? 'is-active' : ''}`}
                        onClick={() => {
                          setSkillUploadMenuOpen(false)
                          setSkillCatMenuOpen((v) => !v)
                          setSkillMoreCatsOpen(false)
                        }}
                        title="按分类筛选技能"
                      >
                        <span>{activeSkillCategoryLabel}</span>
                        <ChevronDown size={12} className={skillCatMenuOpen ? 'is-open' : ''} />
                      </button>

                      {skillCatMenuOpen && (
                        <div className="fws-skill-cat-menu">
                          <button
                            type="button"
                            className={`fws-skill-cat-item ${skillCategory === '' ? 'is-selected' : ''}`}
                            onClick={() => {
                              setSkillCategory('')
                              setSkillCatMenuOpen(false)
                            }}
                          >
                            <span>默认调用</span>
                            {skillCategory === '' && <Check size={13} />}
                          </button>
                          <button
                            type="button"
                            className={`fws-skill-cat-item ${skillCategory === '__MINE__' ? 'is-selected' : ''}`}
                            onClick={() => {
                              setSkillCategory('__MINE__')
                              setSkillCatMenuOpen(false)
                            }}
                          >
                            <span>我的技能</span>
                            {skillCategory === '__MINE__' && <Check size={13} />}
                          </button>
                          <div className="fws-skill-cat-divider" />
                          {PRIMARY_SKILL_CATS.map((cat) => (
                            <button
                              key={cat.id}
                              type="button"
                              className={`fws-skill-cat-item ${skillCategory === cat.id ? 'is-selected' : ''}`}
                              onClick={() => {
                                setSkillCategory(cat.id)
                                setSkillCatMenuOpen(false)
                              }}
                            >
                              <span>{cat.label}</span>
                              {skillCategory === cat.id && <Check size={13} />}
                            </button>
                          ))}
                          {extraSkillCats.length > 0 && (
                            <>
                              <div className="fws-skill-cat-divider" />
                              <div
                                className="fws-skill-cat-subhost"
                                onMouseEnter={() => setSkillMoreCatsOpen(true)}
                                onMouseLeave={() => setSkillMoreCatsOpen(false)}
                              >
                                <button
                                  type="button"
                                  className={`fws-skill-cat-item ${extraSkillCats.some((c) => c.id === skillCategory) ? 'is-selected' : ''}`}
                                  onClick={() => setSkillMoreCatsOpen((v) => !v)}
                                >
                                  <span>更多分类</span>
                                  <ChevronRight size={13} style={{ opacity: 0.7 }} />
                                </button>
                                {skillMoreCatsOpen && (
                                  <div className="fws-skill-cat-submenu">
                                    {extraSkillCats.map((cat) => (
                                      <button
                                        key={cat.id}
                                        type="button"
                                        className={`fws-skill-cat-item ${skillCategory === cat.id ? 'is-selected' : ''}`}
                                        onClick={() => {
                                          setSkillCategory(cat.id)
                                          setSkillCatMenuOpen(false)
                                          setSkillMoreCatsOpen(false)
                                        }}
                                      >
                                        <span>{cat.name || cat.id}</span>
                                        {skillCategory === cat.id ? (
                                          <Check size={13} />
                                        ) : (
                                          <span className="fws-skill-cat-subcount">{cat.count}</span>
                                        )}
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className="fws-picker-list">
                  {skillLoading ? (
                    <div className="fws-picker-empty" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                      <Loader2 size={14} className="fws-spin" style={{ color: 'var(--ws-accent)' }} />
                      <span>正在加载技能库…</span>
                    </div>
                  ) : (
                    <>
                      {displayedSkills.map((sk) => {
                        const pinned = pinnedSkills.some((p) => p.externalId === sk.externalId)
                        const hasCover = Boolean(sk.coverUrl) && !brokenCovers[sk.externalId]
                        return (
                          <button
                            key={sk.externalId}
                            className={`fws-picker-row ${pinned ? 'is-picked' : ''}`}
                            onClick={() => handlePinSkill(sk)}
                          >
                            <div className={`fws-picker-thumb ${hasCover ? 'is-skill-cover' : ''}`} style={{ color: pinned ? 'var(--ws-accent)' : 'var(--ws-text-2)' }}>
                              {hasCover ? (
                                <img
                                  src={sk.coverUrl}
                                  alt={sk.name}
                                  loading="lazy"
                                  onError={() =>
                                    setBrokenCovers((prev) => ({ ...prev, [sk.externalId]: true }))
                                  }
                                />
                              ) : (
                                <Slash size={15} />
                              )}
                            </div>
                            <div className="fws-picker-info">
                              <div className="fws-picker-name-row">
                                <span className="fws-picker-name">{sk.name}</span>
                                {sk.categoryName && <span className="fws-picker-tag">{sk.categoryName}</span>}
                                {sk.refCount ? <span className="fws-picker-tag">{sk.refCount} 份参考</span> : null}
                              </div>
                              {sk.description && <div className="fws-picker-desc">{sk.description}</div>}
                            </div>
                            <span className="fws-picker-check">
                              <Check size={11} strokeWidth={3} />
                            </span>
                          </button>
                        )
                      })}

                      {skillHasMore && skillCategory !== '__MINE__' && (
                        <button
                          className="fws-picker-row"
                          style={{ justifyContent: 'center', color: 'var(--ws-accent)', fontWeight: 500 }}
                          disabled={skillLoadingMore}
                          onClick={() => void loadMoreSkills()}
                        >
                          {skillLoadingMore ? '加载中...' : `加载更多（当前已显示 ${displayedSkills.length} / 共 ${skillTotal} 个）`}
                        </button>
                      )}

                      {displayedSkills.length === 0 && (
                        <div className="fws-picker-empty">
                          {skillCategory === '__MINE__'
                            ? '暂无已挂载或自定义技能，可点击左下角上传或新建'
                            : '未找到匹配的创作技能，可切换分类或清空搜索词'}
                        </div>
                      )}
                    </>
                  )}
                </div>

                {/* 底部栏：左下角仅保留图2功能的图标（上传本地技能文件 / 新建技能） */}
                <div className="fws-picker-foot">
                  <div className="fws-picker-foot-actions">
                    <div className="fws-skill-upload-wrap">
                      <button
                        type="button"
                        className={`fws-picker-foot-icon ${skillUploadMenuOpen ? 'is-active' : ''}`}
                        onClick={() => {
                          setSkillCatMenuOpen(false)
                          setSkillUploadMenuOpen((v) => !v)
                        }}
                        title="上传本地技能文件"
                      >
                        <Upload size={14} />
                      </button>

                      {skillUploadMenuOpen && (
                        <div className="fws-skill-upload-menu">
                          <button
                            type="button"
                            className="fws-skill-cat-item"
                            onClick={() => skillUploadFileRef.current?.click()}
                          >
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                              <FileText size={13.5} />
                              <span>Markdown 文件</span>
                            </span>
                          </button>
                          <button
                            type="button"
                            className="fws-skill-cat-item"
                            onClick={() => skillUploadDirRef.current?.click()}
                          >
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                              <FolderOpen size={13.5} />
                              <span>文件夹</span>
                            </span>
                          </button>
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      className="fws-picker-foot-icon"
                      onClick={() => {
                        setSkillUploadMenuOpen(false)
                        setSkillCatMenuOpen(false)
                        setCustomSkillModalOpen(true)
                      }}
                      title="新建技能"
                    >
                      <Plus size={14.5} />
                    </button>

                    <input
                      ref={skillUploadFileRef}
                      type="file"
                      accept=".md,.markdown,.txt"
                      style={{ display: 'none' }}
                      onChange={(e) => {
                        void handleUploadSkillFiles(e.target.files)
                        e.currentTarget.value = ''
                      }}
                    />
                    <input
                      ref={skillUploadDirRef}
                      type="file"
                      multiple
                      // @ts-expect-error webkitdirectory is supported in Chromium/WebView
                      webkitdirectory=""
                      style={{ display: 'none' }}
                      onChange={(e) => {
                        void handleUploadSkillFiles(e.target.files)
                        e.currentTarget.value = ''
                      }}
                    />
                  </div>

                  <button
                    className="fws-pill is-active"
                    style={{ height: 22, padding: '0 10px' }}
                    onClick={() => {
                      setSkillOpen(false)
                      setSkillCatMenuOpen(false)
                      setSkillUploadMenuOpen(false)
                    }}
                  >
                    完成 ({pinnedSkills.length})
                  </button>
                </div>
              </div>
            </>
          )}

          {/* 删除对话二次确认弹窗 */}
          {confirmDeleteSess && (
            <div
              className="fws-modal-backdrop"
              style={{ zIndex: 270 }}
              onClick={() => {
                if (deletingSessId === null) setConfirmDeleteSess(null)
              }}
            >
              <div className="fws-modal" style={{ width: 340, maxWidth: '90vw' }} onClick={(e) => e.stopPropagation()}>
                <div className="fws-modal-head">
                  <span>删除对话</span>
                  <button
                    type="button"
                    className="fws-icon-btn is-square"
                    style={{ width: 24, height: 24 }}
                    disabled={deletingSessId !== null}
                    onClick={() => setConfirmDeleteSess(null)}
                  >
                    <X size={13} />
                  </button>
                </div>
                <div className="fws-modal-body" style={{ fontSize: 12.5, lineHeight: 1.6, color: 'var(--ws-text-2)' }}>
                  确定要删除对话 <strong style={{ color: 'var(--ws-text-1)' }}>「{confirmDeleteSess.title}」</strong> 及其全部对话记录吗？删除后无法恢复。
                </div>
                <div className="fws-modal-foot">
                  <button
                    type="button"
                    className="fws-btn"
                    disabled={deletingSessId !== null}
                    onClick={() => setConfirmDeleteSess(null)}
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    className="fws-btn"
                    style={{ background: 'var(--ws-danger)', borderColor: 'var(--ws-danger)', color: '#fff' }}
                    disabled={deletingSessId !== null}
                    onClick={() => void handleCloseSession(confirmDeleteSess.id)}
                  >
                    {deletingSessId === confirmDeleteSess.id ? '删除中…' : '确认删除'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 新建自定义技能轻量弹窗 */}
          {customSkillModalOpen && (
            <div className="fws-modal-backdrop" style={{ zIndex: 260 }} onClick={() => setCustomSkillModalOpen(false)}>
              <div className="fws-modal" style={{ width: 420, maxWidth: '92vw' }} onClick={(e) => e.stopPropagation()}>
                <div className="fws-modal-head">
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                    <Slash size={14} style={{ color: 'var(--ws-accent)' }} />
                    <span>新建创作技能</span>
                  </span>
                  <button className="fws-icon-btn is-square" style={{ width: 24, height: 24 }} onClick={() => setCustomSkillModalOpen(false)}>
                    <X size={13} />
                  </button>
                </div>
                <div className="fws-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <input
                    className="fws-input"
                    placeholder="技能名称（如：赛博霓虹分镜规范）"
                    value={customSkillName}
                    autoFocus
                    onChange={(e) => setCustomSkillName(e.target.value)}
                  />
                  <input
                    className="fws-input"
                    placeholder="一句话简介（可选）"
                    value={customSkillDesc}
                    onChange={(e) => setCustomSkillDesc(e.target.value)}
                  />
                  <textarea
                    className="fws-textarea"
                    rows={6}
                    placeholder="输入技能指令 / SKILL.md 规范正文..."
                    value={customSkillContent}
                    onChange={(e) => setCustomSkillContent(e.target.value)}
                  />
                </div>
                <div className="fws-modal-foot">
                  <button className="fws-btn" onClick={() => setCustomSkillModalOpen(false)}>
                    取消
                  </button>
                  <button
                    className="fws-btn is-primary"
                    disabled={!customSkillName.trim() || customSkillSaving}
                    onClick={() => void handleCreateCustomSkill()}
                  >
                    {customSkillSaving ? '保存中…' : '保存并挂载'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 多选模型配置浮层（自适应对话区宽度，参考图样式） */}
          {modelMenuOpen && (
            <>
              <div
                style={{ position: 'fixed', inset: 0, zIndex: 155 }}
                onClick={() => setModelMenuOpen(false)}
              />
              <div className="fws-model-popover">
                <div className="fws-model-head">
                  <span className="fws-model-head-title">
                    <span>模型配置</span>
                    <span className="fws-model-head-info" tabIndex={0} aria-label="模型选择说明">
                      <Info size={13} />
                      <span className="fws-model-info-tip">
                        勾选允许 Agent 调用的模型（支持多选），执行任务时将从已选模型中按需自动调度；Agent 栏为文本模型。
                      </span>
                    </span>
                  </span>
                  <a
                    href="/settings"
                    target="_blank"
                    rel="noreferrer"
                    className="fws-model-add-btn"
                  >
                    <Plus size={12.5} />
                    <span>添加模型</span>
                  </a>
                </div>

                <div className="fws-model-tabs">
                  {(
                    [
                      ['text', 'Agent', allowedModels.text.length],
                      ['video', '视频', allowedModels.video.length],
                      ['image', '图片', allowedModels.image.length],
                      ...(modelsByModality.audio.length > 0
                        ? ([['audio', '音频', allowedModels.audio.length]] as const)
                        : ([['threed', '3D', allowedModels.threed.length]] as const)),
                    ] as Array<['text' | 'video' | 'image' | 'threed' | 'audio', string, number]>
                  ).map(([tabKey, label, count]) => (
                    <button
                      key={tabKey}
                      type="button"
                      className={`fws-model-tab ${modelTab === tabKey ? 'is-active' : ''}`}
                      onClick={() => setModelTab(tabKey)}
                    >
                      <span>{label}</span>
                      {count > 0 && <span className="fws-model-tab-cnt">{count}</span>}
                    </button>
                  ))}
                </div>

                <div className="fws-model-list">
                  {(modelsByModality[modelTab] || []).map((m) => {
                    const selected = (allowedModels[modelTab] || []).includes(m.id)
                    return (
                      <button
                        key={m.id}
                        type="button"
                        className={`fws-model-row ${selected ? 'is-selected' : ''}`}
                        onClick={() => handleToggleAllowedModel(modelTab, m.id)}
                      >
                        <div className="fws-model-icon">
                          {modelTab === 'text' ? (
                            <Bot size={16} />
                          ) : modelTab === 'video' ? (
                            <Video size={16} />
                          ) : modelTab === 'image' ? (
                            <ImageIcon size={16} />
                          ) : modelTab === 'audio' ? (
                            <Music size={16} />
                          ) : (
                            <Box size={16} />
                          )}
                        </div>
                        <div className="fws-model-info">
                          <div className="fws-model-name-row">
                            <span className="fws-model-name">{m.name}</span>
                            {m.provider && <span className="fws-model-badge">{m.provider}</span>}
                          </div>
                          {m.spec && <div className="fws-model-spec">{m.spec}</div>}
                        </div>
                        <span className={`fws-model-check ${selected ? 'is-checked' : ''}`}>
                          {selected && <Check size={15} strokeWidth={2.2} />}
                        </span>
                      </button>
                    )
                  })}
                  {(modelsByModality[modelTab] || []).length === 0 && (
                    <div className="fws-picker-empty">当前分类暂无可用模型，可点击右上角添加</div>
                  )}
                </div>

                <div className="fws-model-foot">
                  <label className="fws-model-default-toggle">
                    <input
                      type="checkbox"
                      checked={saveModelsAsDefault}
                      onChange={(e) => {
                        const checked = e.target.checked
                        setSaveModelsAsDefault(checked)
                        if (checked) {
                          try {
                            localStorage.setItem('fws_agent_allowed_models_default_v1', JSON.stringify(allowedModels))
                          } catch {
                            // ignore
                          }
                        }
                      }}
                    />
                    <span>同时设为新对话默认</span>
                  </label>
                  <a
                    href="/settings"
                    target="_blank"
                    rel="noreferrer"
                    className="fws-model-billing-link"
                  >
                    <span>模型设置</span>
                    <ArrowUpRight size={12} />
                  </a>
                </div>
              </div>
            </>
          )}

          <div className="fws-chat-composer-card">
            {/* 已挂载技能 & @引用胶囊区 */}
            {(pinnedSkills.length > 0 || chatRefs.length > 0) && (
              <div className="fws-ref-chips">
                {pinnedSkills.map((sk) => (
                  <span key={sk.externalId} className="fws-ref-chip is-skill" title={`已挂载技能：${sk.name}`}>
                    <span className="fws-ref-chip-icon">
                      <Slash size={10} strokeWidth={2.4} />
                    </span>
                    <span className="fws-ref-chip-label">{sk.name}</span>
                    <button
                      type="button"
                      className="fws-ref-chip-close"
                      onClick={() => handleUnpinSkill(sk.externalId)}
                      title="移除挂载技能"
                    >
                      <X size={10.5} />
                    </button>
                  </span>
                ))}
                {chatRefs.map((r) => (
                  <span key={r.key} className="fws-ref-chip" title={r.title}>
                    <span className="fws-ref-chip-icon">
                      <AtSign size={10} />
                    </span>
                    <span className="fws-ref-chip-label">{r.title}</span>
                    <button
                      type="button"
                      className="fws-ref-chip-close"
                      onClick={() => removeChatRef(r.key)}
                      title="移除引用"
                    >
                      <X size={10.5} />
                    </button>
                  </span>
                ))}
              </div>
            )}

            <textarea
              rows={3}
              value={input}
              onFocus={() => setInputFocused(true)}
              onBlur={() => setInputFocused(false)}
              onChange={(e) => {
                const v = e.target.value
                setInput(v)
                if (v.length > 0 && v.length % 3 === 1) {
                  setTypeBeatSeq((n) => n + 1)
                }
                if (v.endsWith('@')) {
                  setSkillOpen(false)
                  setPermMenuOpen(false)
                  setAtOpen(true)
                  setTriggerPulseSeq((n) => n + 1)
                } else if (v === '/' || v.endsWith(' /')) {
                  setAtOpen(false)
                  setPermMenuOpen(false)
                  setSkillOpen(true)
                  setTriggerPulseSeq((n) => n + 1)
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  void handleSend()
                }
                if (e.key === 'Escape') {
                  setAtOpen(false)
                  setSkillOpen(false)
                  setPermMenuOpen(false)
                  setModelMenuOpen(false)
                }
              }}
              placeholder="输入创意或剧本，输入 / 挂载技能，@ 引用项目内容..."
            />

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
                <button
                  className={`fws-pill ${atOpen ? 'is-active' : ''}`}
                  onClick={() => {
                    setSkillOpen(false)
                    setPermMenuOpen(false)
                    setModelMenuOpen(false)
                    setAtOpen((v) => {
                      if (!v) setTriggerPulseSeq((n) => n + 1)
                      return !v
                    })
                  }}
                  title="引用项目资产/文档"
                >
                  <AtSign size={11} /> 引用
                </button>
                <button
                  className={`fws-pill ${skillOpen ? 'is-active' : ''}`}
                  onClick={() => {
                    setAtOpen(false)
                    setPermMenuOpen(false)
                    setModelMenuOpen(false)
                    setSkillOpen((v) => {
                      if (!v) setTriggerPulseSeq((n) => n + 1)
                      return !v
                    })
                  }}
                  title="从 412 创作技能库挂载专属流程"
                >
                  <Slash size={11} /> 技能
                </button>

                {/* 合并后的统一「权限模式」选择 */}
                <div className="fws-perm-wrap">
                  <button
                    type="button"
                    className={`fws-pill fws-perm-trigger ${permMenuOpen ? 'is-active' : ''}`}
                    onClick={() => {
                      setAtOpen(false)
                      setSkillOpen(false)
                      setModelMenuOpen(false)
                      setPermMenuOpen((v) => !v)
                    }}
                    title="设置 Agent 生成与删除的确认权限模式"
                  >
                    {permMode === 'AUTO' ? (
                      <Zap size={11} />
                    ) : permMode === 'ASK_HIGH_COST' ? (
                      <Hand size={11} />
                    ) : (
                      <Lock size={11} />
                    )}
                    <span>{PERM_LABELS[permMode] || '生成前询问'}</span>
                    <ChevronDown size={11} style={{ opacity: 0.72 }} />
                  </button>

                  {permMenuOpen && (
                    <>
                      <div
                        style={{ position: 'fixed', inset: 0, zIndex: 155 }}
                        onClick={() => setPermMenuOpen(false)}
                      />
                      <div className="fws-perm-popover">
                        <div className="fws-perm-popover-head">
                          <span>权限模式</span>
                        </div>

                        <button
                          type="button"
                          className={`fws-perm-option ${permMode === 'AUTO' ? 'is-selected' : ''}`}
                          onClick={() => handleSelectPermissionMode('AUTO')}
                        >
                          <Zap size={15} className="fws-perm-opt-icon" />
                          <div className="fws-perm-opt-body">
                            <div className="fws-perm-opt-title">直接执行</div>
                            <div className="fws-perm-opt-desc">生成和批量删除无需确认</div>
                          </div>
                          {permMode === 'AUTO' && <Check size={14} className="fws-perm-opt-check" />}
                        </button>

                        <button
                          type="button"
                          className={`fws-perm-option ${permMode === 'ASK_HIGH_COST' ? 'is-selected' : ''}`}
                          onClick={() => handleSelectPermissionMode('ASK_HIGH_COST')}
                        >
                          <Hand size={15} className="fws-perm-opt-icon" />
                          <div className="fws-perm-opt-body">
                            <div className="fws-perm-opt-title">必要时询问</div>
                            <div className="fws-perm-opt-desc">高额消耗或批量删除前确认</div>
                          </div>
                          {permMode === 'ASK_HIGH_COST' && <Check size={14} className="fws-perm-opt-check" />}
                        </button>

                        <button
                          type="button"
                          className={`fws-perm-option ${permMode === 'ASK_BEFORE_GEN' ? 'is-selected' : ''}`}
                          onClick={() => handleSelectPermissionMode('ASK_BEFORE_GEN')}
                        >
                          <Lock size={15} className="fws-perm-opt-icon" />
                          <div className="fws-perm-opt-body">
                            <div className="fws-perm-opt-title">生成前询问</div>
                            <div className="fws-perm-opt-desc">每次生成或批量删除前确认</div>
                          </div>
                          {permMode === 'ASK_BEFORE_GEN' && <Check size={14} className="fws-perm-opt-check" />}
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* 右侧操作区：平台形象模型配置键 + 发送/停止键 */}
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                <button
                  type="button"
                  className={`fws-model-mascot-btn ${modelMenuOpen ? 'is-active' : ''}`}
                  onClick={() => {
                    setAtOpen(false)
                    setSkillOpen(false)
                    setPermMenuOpen(false)
                    setModelMenuOpen((v) => !v)
                  }}
                  title="模型配置（多选允许 Agent 调用的模型）"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    {/* 顶部斜纹打板条 */}
                    <g transform="rotate(-10 5 8)">
                      <rect x="3.5" y="4.2" width="17" height="4.2" rx="1.6" fill="currentColor" fillOpacity="0.92" />
                      <path d="M7.2 4.2L5.6 8.4M11.6 4.2L10 8.4M16 4.2L14.4 8.4" stroke="var(--ws-surface-1)" strokeWidth="1.35" strokeLinecap="round" />
                    </g>
                    {/* 圆角场记机身 */}
                    <rect x="3.5" y="9" width="17" height="11.2" rx="3.4" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="1.5" />
                    {/* 灵动胶囊双眸 */}
                    <rect x="8.1" y="12.7" width="2.3" height="3.8" rx="1.15" fill="var(--ws-accent)" />
                    <rect x="13.6" y="12.7" width="2.3" height="3.8" rx="1.15" fill="var(--ws-accent)" />
                  </svg>
                </button>

                {/* 发送 / 停止磁吸圆形键 */}
                <MagneticField strength={0.26} innerStrength={0.14}>
                  {isRunning ? (
                    <button
                      className="fws-circle-send is-stop"
                      style={{ width: 28, height: 28 }}
                      onClick={() => void handleCancelRun()}
                      title="停止当前执行"
                    >
                      <Square size={11} fill="currentColor" />
                    </button>
                  ) : (
                    <button
                      className="fws-circle-send"
                      style={{ width: 28, height: 28 }}
                      disabled={sending || !input.trim() || !activeSessId}
                      onClick={() => void handleSend()}
                      title="发送 (Enter)"
                    >
                      {sending ? <Loader2 size={14} className="fws-spin" /> : <ArrowUp size={15} strokeWidth={2.4} />}
                    </button>
                  )}
                </MagneticField>
              </div>
            </div>
          </div>
        </div>
      </aside>
  )

  // 始终使用统一外层壳渲染 resizer + chatAside，切换 floating（画布浮层 <-> 常规停靠）时绝不销毁重挂内部预览媒体与 WebGL
  return (
    <div
      className={`${floating ? 'fws-canvas-chat-overlay' : 'fws-chat-dock-shell'} ${isDraggingSplit ? 'is-dragging-split' : ''}`}
      style={shellWidthStyle}
    >
      <div
        className={floating ? 'fws-canvas-chat-resizer' : 'fws-resizer-v'}
        onMouseDown={handleResize}
        title={floating ? '拖拽调整对话浮层宽度（支持 3:7 ~ 7:3）' : '拖拽调整左右比例（支持 3:7 ~ 7:3）'}
      />
      {chatAside}
    </div>
  )
}
