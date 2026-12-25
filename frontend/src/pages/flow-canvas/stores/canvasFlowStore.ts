import { create } from 'zustand'
import {
  FLOW_LLM_PRESETS,
  type FlowAsrEngine,
  type FlowLatencyMetrics,
  type FlowPendingConfirm,
  type FlowSessionTurn,
  type FlowStatus,
  type FlowTranscriptEntry,
} from '../../workspace/flow/flowTypes'

const HARD_MAX_SESSION_TURNS = 24
const COMPACT_KEEP_TURNS = 8
const POINTER_TRAIL_TTL_MS = 12_000
const POINTER_TRAIL_MAX = 6

const clearSessionHooks = new Set<() => void>()

/** 注册会话清空钩子（供 flowCoordinator 在 clearHistory() 时立刻 abortAll() 斩断在途旧回合） */
export function registerClearSessionHook(fn: () => void): () => void {
  clearSessionHooks.add(fn)
  return () => {
    clearSessionHooks.delete(fn)
  }
}

function sessionStorageKey(projectId: number): string {
  return `flow_canvas_session_v2_${projectId}`
}

interface PersistedFlowSession {
  sessionMemory: string
  sessionTurns: FlowSessionTurn[]
  history: FlowTranscriptEntry[]
}

function loadPersistedSession(projectId: number): PersistedFlowSession | null {
  try {
    const raw = window.sessionStorage.getItem(sessionStorageKey(projectId))
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<PersistedFlowSession>
    return {
      sessionMemory: typeof parsed.sessionMemory === 'string' ? parsed.sessionMemory : '',
      sessionTurns: Array.isArray(parsed.sessionTurns) ? parsed.sessionTurns.slice(-HARD_MAX_SESSION_TURNS) : [],
      history: Array.isArray(parsed.history) ? parsed.history.slice(-50) : [],
    }
  } catch {
    return null
  }
}

function savePersistedSession(projectId: number | null, data: PersistedFlowSession) {
  if (!projectId) return
  try {
    window.sessionStorage.setItem(
      sessionStorageKey(projectId),
      JSON.stringify({
        sessionMemory: data.sessionMemory,
        sessionTurns: data.sessionTurns.slice(-HARD_MAX_SESSION_TURNS),
        history: data.history.slice(-50),
      }),
    )
  } catch {
    // ignore quota errors
  }
}

function clearPersistedSession(projectId: number | null) {
  if (!projectId) return
  try {
    window.sessionStorage.removeItem(sessionStorageKey(projectId))
  } catch {
    // ignore
  }
}

export interface PointerTrailItem {
  nodeId: string
  at: number
}

export interface CompactMemoryApplyOptions {
  expectedClearEpoch?: number
  lastCompactedTurn?: FlowSessionTurn
}

interface CanvasFlowState {
  /** 引擎配置 */
  llmPresetId: string
  asrEngine: FlowAsrEngine
  wsStatus: 'idle' | 'connecting' | 'ready' | 'closed'

  /** 开发者调试条：生产态默认关闭，仅 Ctrl+Shift+D 开启 */
  debugOpen: boolean
  /** 底部交互记录与统一文字指令抽屉 */
  transcriptOpen: boolean

  /** 实时语音与对话状态 */
  activeProjectId: number | null
  /** 会话清空/切项目单调代数：防止在途异步回包或 /compact-memory 复活已清空的历史记忆 */
  sessionClearEpoch: number
  status: FlowStatus
  micLevel: number
  userLiveText: string
  userStableText: string
  userStashText: string
  agentReply: string
  /** Flow 运行期间的极简工作状态词（思考中 / 读稿中 / 识图中 / 落卡中 / 修改中） */
  workStage: string
  queuedCount: number
  errorText: string | null
  lastMetrics: FlowLatencyMetrics | null
  history: FlowTranscriptEntry[]
  sessionTurns: FlowSessionTurn[]
  /** 早期对话摘要压缩形成的创作决策备忘录（替代硬腰斩） */
  sessionMemory: string

  /** 焦点、悬停轨迹与稳定短句柄 (#1/#2) */
  focusNodeId: string | null
  pointerTrail: PointerTrailItem[]
  stickyHandleByNodeId: Record<string, number>
  nextStickyHandle: number

  /** 画布叠加反馈（编号、高亮候选、高风险删除、待运行、雷达检索命中） */
  showIndexBadges: boolean
  candidateBadges: Record<string, number>
  dangerPreviewIds: string[]
  readyRunIds: string[]
  searchHighlightIds: string[]
  pendingConfirm: FlowPendingConfirm | null

  setConfig: (cfg: {
    engineId?: string
    asrConfigured: boolean
    dashscopeConfigured: boolean
    tokengineConfigured: boolean
    defaultProvider?: string
    defaultModel?: string
  }) => void
  setLlmPresetId: (id: string) => void
  setWsStatus: (s: 'idle' | 'connecting' | 'ready' | 'closed') => void
  toggleDebugOpen: () => void
  setTranscriptOpen: (open: boolean) => void
  toggleTranscriptOpen: () => void

  setStatus: (s: FlowStatus) => void
  setMicLevel: (v: number) => void
  setUserLiveText: (t: string) => void
  setUserSplitText: (stable: string, stash: string) => void
  setAgentReply: (r: string) => void
  setWorkStage: (s: string) => void
  setQueuedCount: (n: number) => void
  setErrorText: (e: string | null) => void
  setLastMetrics: (m: FlowLatencyMetrics | null) => void

  appendHistory: (entry: Omit<FlowTranscriptEntry, 'id' | 'time'>) => void
  pushSessionTurn: (turn: FlowSessionTurn) => void
  applyCompactedMemory: (
    summary: string,
    compactedCount: number,
    opts?: CompactMemoryApplyOptions,
  ) => void
  registerClearSessionHook: (fn: () => void) => () => void
  clearHistory: () => void

  setFocusNodeId: (id: string | null) => void
  recordPointerHover: (nodeId: string) => void
  getRecentPointerTrail: () => string[]
  ensureStickyHandles: (nodeIds: string[]) => void

  setShowIndexBadges: (show: boolean) => void
  setCandidateBadges: (badges: Record<string, number>) => void
  setDangerPreviewIds: (ids: string[]) => void
  setReadyRunIds: (ids: string[]) => void
  setSearchHighlightIds: (ids: string[]) => void
  setPendingConfirm: (c: FlowPendingConfirm | null) => void
  /** 一次性清理待确认闸门、高危红框、待运行高亮与候选徽章，避免跨轮残留幽灵态 */
  resetTransientConfirm: (opts?: { keepStatus?: boolean; clearClarifying?: boolean }) => void
  hydrateForProject: (projectId: number) => void
}

function nowTimeStr(): string {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

export const useCanvasFlowStore = create<CanvasFlowState>((set, get) => ({
  llmPresetId: FLOW_LLM_PRESETS[0].id,
  asrEngine: 'qwen-realtime',
  wsStatus: 'idle',

  debugOpen: false,
  transcriptOpen: false,

  activeProjectId: null,
  sessionClearEpoch: 0,
  status: 'idle',
  micLevel: 0,
  userLiveText: '',
  userStableText: '',
  userStashText: '',
  agentReply: '',
  workStage: '',
  queuedCount: 0,
  errorText: null,
  lastMetrics: null,
  history: [],
  sessionTurns: [],
  sessionMemory: '',

  focusNodeId: null,
  pointerTrail: [],
  stickyHandleByNodeId: {},
  nextStickyHandle: 1,

  showIndexBadges: false,
  candidateBadges: {},
  dangerPreviewIds: [],
  readyRunIds: [],
  searchHighlightIds: [],
  pendingConfirm: null,

  setConfig: (cfg) =>
    set((s) => {
      let nextPresetId = s.llmPresetId
      if (!cfg.dashscopeConfigured && cfg.tokengineConfigured) {
        const matched =
          cfg.defaultModel &&
          FLOW_LLM_PRESETS.find((p) => p.provider === 'tokengine' && p.model === cfg.defaultModel)?.id
        nextPresetId = matched || 'tokengine:qwen/qwen3.8-flash'
      }
      return {
        asrEngine: cfg.asrConfigured ? s.asrEngine : 'browser',
        llmPresetId: nextPresetId,
      }
    }),

  setLlmPresetId: (id) => set({ llmPresetId: id }),
  setWsStatus: (s) => set({ wsStatus: s }),
  toggleDebugOpen: () => set((s) => ({ debugOpen: !s.debugOpen })),
  setTranscriptOpen: (open) => set({ transcriptOpen: open }),
  toggleTranscriptOpen: () => set((s) => ({ transcriptOpen: !s.transcriptOpen })),

  setStatus: (s) => set({ status: s }),
  setMicLevel: (v) => set({ micLevel: Math.max(0, Math.min(1, v)) }),
  setUserLiveText: (t) => set({ userLiveText: t, userStableText: t, userStashText: '' }),
  setUserSplitText: (stable, stash) =>
    set({
      userStableText: stable,
      userStashText: stash,
      userLiveText: `${stable}${stash}`.trim(),
    }),
  setAgentReply: (r) => set({ agentReply: r }),
  setWorkStage: (s) => set({ workStage: s }),
  setQueuedCount: (n) => set({ queuedCount: Math.max(0, n) }),
  setErrorText: (e) => set({ errorText: e }),
  setLastMetrics: (m) => set({ lastMetrics: m }),

  appendHistory: (entry) =>
    set((s) => {
      const nextHistory = [
        ...s.history.slice(-49),
        {
          id: `fl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          time: nowTimeStr(),
          ...entry,
        },
      ]
      savePersistedSession(s.activeProjectId, {
        sessionMemory: s.sessionMemory,
        sessionTurns: s.sessionTurns,
        history: nextHistory,
      })
      return { history: nextHistory }
    }),

  pushSessionTurn: (turn) =>
    set((s) => {
      const next = [...s.sessionTurns, turn]
      const bounded = next.length > HARD_MAX_SESSION_TURNS ? next.slice(-HARD_MAX_SESSION_TURNS) : next
      savePersistedSession(s.activeProjectId, {
        sessionMemory: s.sessionMemory,
        sessionTurns: bounded,
        history: s.history,
      })
      return { sessionTurns: bounded }
    }),

  applyCompactedMemory: (summary, compactedCount, opts) =>
    set((s) => {
      if (opts?.expectedClearEpoch != null && opts.expectedClearEpoch !== s.sessionClearEpoch) {
        return s
      }
      const clean = summary.trim()
      const maxDroppable = Math.max(0, s.sessionTurns.length - COMPACT_KEEP_TURNS)
      let drop = 0
      if (opts?.lastCompactedTurn) {
        const anchorIdx = s.sessionTurns.indexOf(opts.lastCompactedTurn)
        if (anchorIdx >= 0) {
          drop = Math.min(anchorIdx + 1, maxDroppable)
        } else {
          drop = 0
        }
      } else {
        drop = Math.max(0, Math.min(compactedCount, maxDroppable))
      }
      const nextTurns = drop > 0 ? s.sessionTurns.slice(drop) : s.sessionTurns
      const nextMemory = clean || s.sessionMemory
      savePersistedSession(s.activeProjectId, {
        sessionMemory: nextMemory,
        sessionTurns: nextTurns,
        history: s.history,
      })
      return { sessionMemory: nextMemory, sessionTurns: nextTurns }
    }),

  registerClearSessionHook: (fn) => registerClearSessionHook(fn),

  clearHistory: () => {
    set((s) => {
      clearPersistedSession(s.activeProjectId)
      return {
        sessionClearEpoch: s.sessionClearEpoch + 1,
        status: s.status === 'listening' ? 'listening' : 'idle',
        history: [],
        sessionTurns: [],
        sessionMemory: '',
        agentReply: '',
        workStage: '',
        userLiveText: '',
        userStableText: '',
        userStashText: '',
        errorText: null,
        pendingConfirm: null,
        dangerPreviewIds: [],
        readyRunIds: [],
        candidateBadges: {},
      }
    })
    for (const hook of Array.from(clearSessionHooks)) {
      try {
        hook()
      } catch {
        // ignore clear hook failure
      }
    }
  },

  setFocusNodeId: (id) => set({ focusNodeId: id }),

  recordPointerHover: (nodeId) => {
    if (!nodeId) return
    const now = Date.now()
    set((s) => {
      const fresh = s.pointerTrail.filter((p) => now - p.at <= POINTER_TRAIL_TTL_MS)
      if (fresh.length && fresh[fresh.length - 1].nodeId === nodeId) {
        return { pointerTrail: [...fresh.slice(0, -1), { nodeId, at: now }] }
      }
      return {
        pointerTrail: [...fresh.filter((p) => p.nodeId !== nodeId), { nodeId, at: now }].slice(
          -POINTER_TRAIL_MAX,
        ),
      }
    })
  },

  getRecentPointerTrail: () => {
    const now = Date.now()
    return get()
      .pointerTrail.filter((p) => now - p.at <= POINTER_TRAIL_TTL_MS)
      .map((p) => p.nodeId)
  },

  ensureStickyHandles: (nodeIds) => {
    const cur = get()
    const live = new Set(nodeIds)
    let changed = false
    const nextMap: Record<string, number> = {}
    let nextNum = cur.nextStickyHandle

    for (const [id, num] of Object.entries(cur.stickyHandleByNodeId)) {
      if (live.has(id)) {
        nextMap[id] = num
      } else {
        changed = true
      }
    }
    for (const id of nodeIds) {
      if (nextMap[id] == null) {
        nextMap[id] = nextNum++
        changed = true
      }
    }
    if (nodeIds.length === 0 && nextNum !== 1) {
      nextNum = 1
      changed = true
    }
    if (changed) {
      set({ stickyHandleByNodeId: nextMap, nextStickyHandle: nextNum })
    }
  },

  setShowIndexBadges: (show) => set({ showIndexBadges: show }),
  setCandidateBadges: (badges) => set({ candidateBadges: badges }),
  setDangerPreviewIds: (ids) => set({ dangerPreviewIds: ids }),
  setReadyRunIds: (ids) => set({ readyRunIds: ids }),
  setSearchHighlightIds: (ids) => set({ searchHighlightIds: ids }),
  setPendingConfirm: (c) =>
    set(() => {
      if (!c) {
        return { pendingConfirm: null, dangerPreviewIds: [], readyRunIds: [] }
      }
      return {
        pendingConfirm: c,
        ...(c.kind === 'run' ? { dangerPreviewIds: [] } : { readyRunIds: [] }),
      }
    }),

  resetTransientConfirm: (opts) =>
    set((s) => {
      const next: Partial<CanvasFlowState> = {
        pendingConfirm: null,
        dangerPreviewIds: [],
        readyRunIds: [],
        candidateBadges: {},
      }
      if (!opts?.keepStatus) {
        if (s.status === 'confirming' || (opts?.clearClarifying && s.status === 'clarifying')) {
          next.status = 'idle'
        }
      }
      if (opts?.clearClarifying && s.status === 'clarifying') {
        next.agentReply = ''
      }
      return next
    }),

  hydrateForProject: (projectId) => {
    const saved = loadPersistedSession(projectId)
    set((s) => ({
      activeProjectId: projectId,
      sessionClearEpoch: s.sessionClearEpoch + 1,
      status: 'idle',
      userLiveText: '',
      userStableText: '',
      userStashText: '',
      agentReply: '',
      workStage: '',
      queuedCount: 0,
      errorText: null,
      history: saved?.history || [],
      sessionTurns: saved?.sessionTurns || [],
      sessionMemory: saved?.sessionMemory || '',
      focusNodeId: null,
      pointerTrail: [],
      stickyHandleByNodeId: {},
      nextStickyHandle: 1,
      candidateBadges: {},
      dangerPreviewIds: [],
      readyRunIds: [],
      searchHighlightIds: [],
      pendingConfirm: null,
    }))
  },
}))
