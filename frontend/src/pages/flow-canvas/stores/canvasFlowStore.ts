import { create } from 'zustand'
import {
  FLOW_LLM_PRESETS,
  type FlowAsrEngine,
  type FlowAutonomyMode,
  type FlowLatencyMetrics,
  type FlowPendingConfirm,
  type FlowSessionTurn,
  type FlowStatus,
  type FlowTranscriptEntry,
} from '../../workspace/flow/flowTypes'

const AUTONOMY_STORAGE_KEY = 'flow_autonomy_mode_v1'
const AUTONOMY_CYCLE: FlowAutonomyMode[] = ['sync', 'director', 'ok']

function loadPersistedAutonomyMode(): FlowAutonomyMode {
  try {
    const raw = window.localStorage.getItem(AUTONOMY_STORAGE_KEY)
    if (raw === 'ok' || raw === 'sync' || raw === 'director') return raw
  } catch {
    // ignore storage errors
  }
  return 'sync'
}

function savePersistedAutonomyMode(mode: FlowAutonomyMode) {
  try {
    window.localStorage.setItem(AUTONOMY_STORAGE_KEY, mode)
  } catch {
    // ignore storage errors
  }
}

const HARD_MAX_SESSION_TURNS = 24
const COMPACT_KEEP_TURNS = 8
const POINTER_TRAIL_TTL_MS = 12_000
const POINTER_TRAIL_MAX = 6
const SESSION_STORAGE_PREFIX = 'flow_canvas_session_v2_'
const MAX_PERSISTED_PROJECTS = 6
const MAX_PERSISTED_USER_TEXT_CHARS = 2000

const clearSessionHooks = new Set<() => void>()
/** 仅在 hydrateForProject 恢复出非空 stickyHandle 后置 true，防止首次挂载 loadGraph 尚未返回时的空 nodes=[] 误清已持久化编号 */
let awaitingInitialGraphSync = false

/** 注册会话清空钩子（供 flowCoordinator 在 clearHistory() / 切项目时立刻 abortAll() 斩断在途旧回合） */
export function registerClearSessionHook(fn: () => void): () => void {
  clearSessionHooks.add(fn)
  return () => {
    clearSessionHooks.delete(fn)
  }
}

function invokeClearSessionHooks() {
  for (const hook of Array.from(clearSessionHooks)) {
    try {
      hook()
    } catch {
      // ignore clear hook failure
    }
  }
}

function sessionStorageKey(projectId: number): string {
  return `${SESSION_STORAGE_PREFIX}${projectId}`
}

interface PersistedFlowSession {
  sessionMemory: string
  sessionTurns: FlowSessionTurn[]
  history: FlowTranscriptEntry[]
  stickyHandleByNodeId: Record<string, number>
  nextStickyHandle: number
  focusNodeId: string | null
  updatedAt: number
}

function capPersistedUserText(text: string): string {
  if (typeof text !== 'string' || text.length <= MAX_PERSISTED_USER_TEXT_CHARS) return text
  return `${text.slice(0, 1988)}…[已截断]`
}

function sanitizeStickyHandles(raw: unknown): { map: Record<string, number>; maxNum: number } {
  const map: Record<string, number> = {}
  let maxNum = 0
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (k && typeof v === 'number' && Number.isInteger(v) && v >= 1) {
        map[k] = v
        if (v > maxNum) maxNum = v
      }
    }
  }
  return { map, maxNum }
}

function isQuotaExceededError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false
  const e = err as { name?: string; code?: number }
  return (
    e.name === 'QuotaExceededError' ||
    e.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    e.code === 22 ||
    e.code === 1014
  )
}

function listOtherSessionKeysByAge(currentKey: string): string[] {
  const others: Array<{ key: string; updatedAt: number }> = []
  try {
    for (let i = 0; i < window.sessionStorage.length; i++) {
      const k = window.sessionStorage.key(i)
      if (!k || !k.startsWith(SESSION_STORAGE_PREFIX) || k === currentKey) continue
      let updatedAt = 0
      try {
        const parsed = JSON.parse(window.sessionStorage.getItem(k) || '{}') as { updatedAt?: unknown }
        if (typeof parsed.updatedAt === 'number' && Number.isFinite(parsed.updatedAt)) {
          updatedAt = parsed.updatedAt
        }
      } catch {
        updatedAt = 0
      }
      others.push({ key: k, updatedAt })
    }
  } catch {
    return []
  }
  others.sort((a, b) => a.updatedAt - b.updatedAt)
  return others.map((x) => x.key)
}

function loadPersistedSession(projectId: number): PersistedFlowSession | null {
  try {
    const raw = window.sessionStorage.getItem(sessionStorageKey(projectId))
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<PersistedFlowSession>
    const { map: stickyHandleByNodeId, maxNum } = sanitizeStickyHandles(parsed.stickyHandleByNodeId)
    const rawNext =
      typeof parsed.nextStickyHandle === 'number' &&
      Number.isInteger(parsed.nextStickyHandle) &&
      parsed.nextStickyHandle >= 1
        ? parsed.nextStickyHandle
        : 1
    const nextStickyHandle = Math.max(rawNext, maxNum + 1)
    const focusNodeId =
      typeof parsed.focusNodeId === 'string' && parsed.focusNodeId.trim()
        ? parsed.focusNodeId
        : null
    const updatedAt =
      typeof parsed.updatedAt === 'number' && Number.isFinite(parsed.updatedAt)
        ? parsed.updatedAt
        : 0
    return {
      sessionMemory: typeof parsed.sessionMemory === 'string' ? parsed.sessionMemory : '',
      sessionTurns: Array.isArray(parsed.sessionTurns) ? parsed.sessionTurns.slice(-HARD_MAX_SESSION_TURNS) : [],
      history: Array.isArray(parsed.history) ? parsed.history.slice(-50) : [],
      stickyHandleByNodeId,
      nextStickyHandle,
      focusNodeId,
      updatedAt,
    }
  } catch {
    return null
  }
}

function savePersistedSession(
  projectId: number | null,
  data: Omit<PersistedFlowSession, 'updatedAt'>,
) {
  if (!projectId) return
  const key = sessionStorageKey(projectId)
  const payload: PersistedFlowSession = {
    sessionMemory: data.sessionMemory,
    sessionTurns: data.sessionTurns.slice(-HARD_MAX_SESSION_TURNS).map((t) => ({
      ...t,
      userText: capPersistedUserText(t.userText),
    })),
    history: data.history.slice(-50).map((h) => ({
      ...h,
      userText: capPersistedUserText(h.userText),
    })),
    stickyHandleByNodeId: data.stickyHandleByNodeId,
    nextStickyHandle: data.nextStickyHandle,
    focusNodeId: data.focusNodeId,
    updatedAt: Date.now(),
  }
  const serialized = JSON.stringify(payload)

  // 多项目 LRU 限额：保留最近 6 个项目会话键，优先淘汰最久未更新的其他项目
  const otherKeys = listOtherSessionKeysByAge(key)
  while (otherKeys.length + 1 > MAX_PERSISTED_PROJECTS) {
    const oldest = otherKeys.shift()
    if (!oldest) break
    try {
      window.sessionStorage.removeItem(oldest)
    } catch {
      // ignore
    }
  }

  try {
    window.sessionStorage.setItem(key, serialized)
  } catch (err) {
    if (!isQuotaExceededError(err) || otherKeys.length === 0) return
    // QuotaExceededError：按 LRU 淘汰最旧的其他项目会话后重试写入
    for (const oldest of otherKeys) {
      try {
        window.sessionStorage.removeItem(oldest)
      } catch {
        // ignore
      }
    }
    try {
      window.sessionStorage.setItem(key, serialized)
    } catch {
      // ignore unrecoverable quota error
    }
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

export interface RecentNodeEditMark {
  at: number
  /** 表格卡发生变动的全部行索引（0-indexed，用于自动滚动定位首条变动行） */
  changedRows?: number[]
  /** 表格卡整行新增的行索引（0-indexed） */
  addedRows?: number[]
  /** 表格卡原有行中发生变动的具体单元格（"rowIdx:colIdx"） */
  changedCells?: string[]
  /** 文档卡修改前原文（用于阅读态词句级增量微亮） */
  prevText?: string
}

export interface RecentAnnEditMark {
  at: number
  /** 自由文本修改前原文（用于阅读态词句级增量微亮） */
  prevText?: string
}

export interface PointerTrailItem {
  nodeId: string
  at: number
}

export interface CompactMemoryApplyOptions {
  expectedClearEpoch?: number
  lastCompactedTurn?: FlowSessionTurn
  /** 高字数提前压缩（6~10 轮）时允许动态下调保底保留轮数（最低 2 轮） */
  minKeepTurns?: number
}

interface CanvasFlowState {
  /** 引擎配置 */
  llmPresetId: string
  asrEngine: FlowAsrEngine
  wsStatus: 'idle' | 'connecting' | 'ready' | 'closed'
  /** 三种协作模式：sync（默契） / director（导演） / ok（OK） */
  autonomyMode: FlowAutonomyMode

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

  /** 焦点、悬停轨迹与稳定短句柄 (#1/#2 卡片、t1/t2 自由文本) */
  focusNodeId: string | null
  pointerTrail: PointerTrailItem[]
  stickyHandleByNodeId: Record<string, number>
  nextStickyHandle: number
  /** 仅驻留内存的删除墓碑映射：删卡后立即 Ctrl+Z 撤销时复原原短句柄编号，避免 #5 漂移成 #9 */
  tombstoneHandleByNodeId: Record<string, number>
  /** 自由文本原语稳定短句柄映射（t1 / t2 ...，仅 text 类型，分割线不占号） */
  stickyAnnHandleById: Record<string, number>
  nextStickyAnnHandle: number
  /** 最近被 Agent 修改过的卡片/表格单元格/自由文本瞬态高亮（16s 缓退，新发言或点击编辑即清除） */
  recentNodeEdits: Record<string, RecentNodeEditMark>
  recentAnnEdits: Record<string, RecentAnnEditMark>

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
  setAutonomyMode: (mode: FlowAutonomyMode) => void
  cycleAutonomyMode: () => FlowAutonomyMode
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
  ensureStickyAnnHandles: (textAnnIds: string[]) => void
  markNodeEdited: (
    nodeId: string,
    detail?: {
      changedRows?: number[]
      addedRows?: number[]
      changedCells?: string[]
      prevText?: string
    },
  ) => void
  markAnnotationEdited: (annId: string, prevText?: string) => void
  clearNodeEdit: (nodeId: string) => void
  clearAnnotationEdit: (annId: string) => void
  clearAllRecentEdits: () => void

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
  autonomyMode: loadPersistedAutonomyMode(),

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
  tombstoneHandleByNodeId: {},
  stickyAnnHandleById: {},
  nextStickyAnnHandle: 1,
  recentNodeEdits: {},
  recentAnnEdits: {},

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
  setAutonomyMode: (mode) => {
    savePersistedAutonomyMode(mode)
    set({ autonomyMode: mode })
  },
  cycleAutonomyMode: () => {
    const cur = get().autonomyMode
    const idx = AUTONOMY_CYCLE.indexOf(cur)
    const next = AUTONOMY_CYCLE[(idx + 1) % AUTONOMY_CYCLE.length]
    savePersistedAutonomyMode(next)
    set({ autonomyMode: next })
    return next
  },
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
        stickyHandleByNodeId: s.stickyHandleByNodeId,
        nextStickyHandle: s.nextStickyHandle,
        focusNodeId: s.focusNodeId,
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
        stickyHandleByNodeId: s.stickyHandleByNodeId,
        nextStickyHandle: s.nextStickyHandle,
        focusNodeId: s.focusNodeId,
      })
      return { sessionTurns: bounded }
    }),

  applyCompactedMemory: (summary, compactedCount, opts) =>
    set((s) => {
      if (opts?.expectedClearEpoch != null && opts.expectedClearEpoch !== s.sessionClearEpoch) {
        return s
      }
      const clean = summary.trim()
      const keepFloor = Math.max(
        2,
        Math.min(COMPACT_KEEP_TURNS, opts?.minKeepTurns ?? COMPACT_KEEP_TURNS),
      )
      const maxDroppable = Math.max(0, s.sessionTurns.length - keepFloor)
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
        stickyHandleByNodeId: s.stickyHandleByNodeId,
        nextStickyHandle: s.nextStickyHandle,
        focusNodeId: s.focusNodeId,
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
        tombstoneHandleByNodeId: {},
      }
    })
    invokeClearSessionHooks()
  },

  setFocusNodeId: (id) =>
    set((s) => {
      if (s.focusNodeId === id) return s
      savePersistedSession(s.activeProjectId, {
        sessionMemory: s.sessionMemory,
        sessionTurns: s.sessionTurns,
        history: s.history,
        stickyHandleByNodeId: s.stickyHandleByNodeId,
        nextStickyHandle: s.nextStickyHandle,
        focusNodeId: id,
      })
      return { focusNodeId: id }
    }),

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
    // 刚从 sessionStorage 恢复短句柄、loadGraph 尚未返回前的瞬时空列表不抹掉已持久化编号
    if (nodeIds.length === 0 && awaitingInitialGraphSync) {
      return
    }
    if (nodeIds.length > 0) {
      awaitingInitialGraphSync = false
    }

    const cur = get()
    const live = new Set(nodeIds)
    let changed = false
    let tombstoneChanged = false
    const nextMap: Record<string, number> = {}
    const nextTombstone: Record<string, number> = { ...cur.tombstoneHandleByNodeId }
    const usedNums = new Set<number>()
    let nextNum = cur.nextStickyHandle

    for (const [id, num] of Object.entries(cur.stickyHandleByNodeId)) {
      if (live.has(id)) {
        nextMap[id] = num
        usedNums.add(num)
      } else {
        // 暂存至内存墓碑，供紧随其后的 Ctrl+Z 撤销精准复原原短句柄号
        if (nextTombstone[id] !== num) {
          nextTombstone[id] = num
          tombstoneChanged = true
        }
        changed = true
      }
    }
    for (const id of nodeIds) {
      if (nextMap[id] == null) {
        const buried = nextTombstone[id]
        if (buried != null && !usedNums.has(buried)) {
          nextMap[id] = buried
          usedNums.add(buried)
          delete nextTombstone[id]
          tombstoneChanged = true
          if (buried >= nextNum) nextNum = buried + 1
        } else {
          while (usedNums.has(nextNum)) nextNum++
          nextMap[id] = nextNum++
          usedNums.add(nextMap[id])
          if (buried != null) {
            delete nextTombstone[id]
            tombstoneChanged = true
          }
        }
        changed = true
      }
    }
    if (nodeIds.length === 0 && nextNum !== 1) {
      nextNum = 1
      changed = true
    }
    if (changed || tombstoneChanged) {
      set({
        stickyHandleByNodeId: nextMap,
        nextStickyHandle: nextNum,
        tombstoneHandleByNodeId: nextTombstone,
      })
      if (changed) {
        const latest = get()
        savePersistedSession(latest.activeProjectId, {
          sessionMemory: latest.sessionMemory,
          sessionTurns: latest.sessionTurns,
          history: latest.history,
          stickyHandleByNodeId: nextMap,
          nextStickyHandle: nextNum,
          focusNodeId: latest.focusNodeId,
        })
      }
    }
  },

  ensureStickyAnnHandles: (textAnnIds) => {
    const cur = get()
    const live = new Set(textAnnIds)
    let changed = false
    const nextMap: Record<string, number> = {}
    const usedNums = new Set<number>()
    let nextNum = cur.nextStickyAnnHandle

    for (const [id, num] of Object.entries(cur.stickyAnnHandleById)) {
      if (live.has(id)) {
        nextMap[id] = num
        usedNums.add(num)
      } else {
        changed = true
      }
    }
    for (const id of textAnnIds) {
      if (nextMap[id] == null) {
        while (usedNums.has(nextNum)) nextNum++
        nextMap[id] = nextNum++
        usedNums.add(nextMap[id])
        changed = true
      }
    }
    if (textAnnIds.length === 0 && nextNum !== 1) {
      nextNum = 1
      changed = true
    }
    if (changed) {
      set({ stickyAnnHandleById: nextMap, nextStickyAnnHandle: nextNum })
    }
  },

  markNodeEdited: (nodeId, detail) => {
    const at = Date.now()
    set((s) => ({
      recentNodeEdits: {
        ...s.recentNodeEdits,
        [nodeId]: {
          at,
          changedRows: detail?.changedRows?.length ? detail.changedRows : undefined,
          addedRows: detail?.addedRows?.length ? detail.addedRows : undefined,
          changedCells: detail?.changedCells?.length ? detail.changedCells : undefined,
          prevText: detail?.prevText,
        },
      },
    }))
    if (typeof window !== 'undefined') {
      window.setTimeout(() => {
        set((s) => {
          const cur = s.recentNodeEdits[nodeId]
          if (!cur || cur.at !== at) return s
          const next = { ...s.recentNodeEdits }
          delete next[nodeId]
          return { recentNodeEdits: next }
        })
      }, 16000)
    }
  },

  markAnnotationEdited: (annId, prevText) => {
    const at = Date.now()
    set((s) => ({
      recentAnnEdits: { ...s.recentAnnEdits, [annId]: { at, prevText } },
    }))
    if (typeof window !== 'undefined') {
      window.setTimeout(() => {
        set((s) => {
          if (s.recentAnnEdits[annId]?.at !== at) return s
          const next = { ...s.recentAnnEdits }
          delete next[annId]
          return { recentAnnEdits: next }
        })
      }, 16000)
    }
  },

  clearNodeEdit: (nodeId) =>
    set((s) => {
      if (!s.recentNodeEdits[nodeId]) return s
      const next = { ...s.recentNodeEdits }
      delete next[nodeId]
      return { recentNodeEdits: next }
    }),

  clearAnnotationEdit: (annId) =>
    set((s) => {
      if (!s.recentAnnEdits[annId]) return s
      const next = { ...s.recentAnnEdits }
      delete next[annId]
      return { recentAnnEdits: next }
    }),

  clearAllRecentEdits: () =>
    set((s) =>
      Object.keys(s.recentNodeEdits).length || Object.keys(s.recentAnnEdits).length
        ? { recentNodeEdits: {}, recentAnnEdits: {} }
        : s,
    ),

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
    // 切换项目前立即斩断旧项目的在途回合、FIFO 队列与后台记忆压缩
    invokeClearSessionHooks()
    const saved = loadPersistedSession(projectId)
    const restoredHandles = saved?.stickyHandleByNodeId || {}
    awaitingInitialGraphSync = Object.keys(restoredHandles).length > 0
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
      lastMetrics: null,
      showIndexBadges: false,
      transcriptOpen: false,
      history: saved?.history || [],
      sessionTurns: saved?.sessionTurns || [],
      sessionMemory: saved?.sessionMemory || '',
      focusNodeId: saved?.focusNodeId ?? null,
      pointerTrail: [],
      stickyHandleByNodeId: restoredHandles,
      nextStickyHandle: saved?.nextStickyHandle || 1,
      tombstoneHandleByNodeId: {},
      stickyAnnHandleById: {},
      nextStickyAnnHandle: 1,
      recentNodeEdits: {},
      recentAnnEdits: {},
      candidateBadges: {},
      dangerPreviewIds: [],
      readyRunIds: [],
      searchHighlightIds: [],
      pendingConfirm: null,
    }))
  },
}))
