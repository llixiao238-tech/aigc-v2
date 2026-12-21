import { create } from 'zustand'
import type {
  FlowAsrEngine,
  FlowAutonomyMode,
  FlowCaptureMode,
  FlowLatencyMetrics,
  FlowPendingConfirm,
  FlowSessionTurn,
  FlowSoftCommitAlt,
  FlowStatus,
  FlowTranscriptEntry,
} from './flowTypes'

interface FlowVoiceState {
  captureMode: FlowCaptureMode
  autonomyMode: FlowAutonomyMode
  llmPresetId: string
  asrEngine: FlowAsrEngine
  asrConfigured: boolean | null
  dashscopeConfigured: boolean
  tokengineConfigured: boolean

  status: FlowStatus
  userLiveText: string
  userStableText: string
  userStashText: string
  userFinalText: string
  agentReply: string
  voiceLevel: number // 0..1 for subtle live waveform

  // AI-Native visual feedback & multi-turn memory
  softCommitAlt: FlowSoftCommitAlt | null
  focusNodeId: string | null // 持久话题焦点节点
  pointerTrail: Array<{ nodeId: string; ts: number }> // 指针-语音时间轴对齐轨迹（近 12s 最多 4 个）
  lastTurnDiff: string // 上一轮画布结构变更摘要
  sessionTurns: FlowSessionTurn[]
  streamingSteps: string[]
  queuedCount: number

  // Sticky short handles（#1/#2/#3 在同一项目会话内固定不变，绝不随缩放重排！）
  stickyProjectId: number | null
  stickyHandleByNodeId: Record<string, number>
  nextStickyHandle: number

  // Local inspiration moodboard tracking
  activeInspirationNodeIds: string[]
  activeInspirationGroupId: string | null
  inspirationPoolShownIds: string[]

  // Canvas visual overlays
  candidateBadges: Record<string, number>
  dangerPreviewIds: string[]
  readyRunIds: string[]
  showIndexBadges: boolean

  pendingConfirm: FlowPendingConfirm | null
  lastMetrics: FlowLatencyMetrics | null
  history: FlowTranscriptEntry[]
  drawerOpen: boolean
  debugOpen: boolean
  recentActions: string[]
  videoMarkLog: Array<{ id: string; onsetAt: string; detectDeltaMs: number; label: string }>

  // Actions
  setCaptureMode: (m: FlowCaptureMode) => void
  setAutonomyMode: (m: FlowAutonomyMode) => void
  setLlmPresetId: (id: string) => void
  setAsrEngine: (e: FlowAsrEngine) => void
  setServerConfig: (cfg: {
    asrConfigured: boolean
    dashscopeConfigured: boolean
    tokengineConfigured: boolean
    defaultProvider?: string
    defaultModel?: string
  }) => void

  setStatus: (s: FlowStatus) => void
  setUserLiveText: (t: string) => void
  setUserTranscriptParts: (stable: string, stash: string) => void
  setUserFinalText: (t: string) => void
  setAgentReply: (t: string) => void
  setVoiceLevel: (lvl: number) => void

  setSoftCommitAlt: (alt: FlowSoftCommitAlt | null) => void
  clearSoftCommitAlt: () => void
  setFocusNodeId: (id: string | null) => void
  recordPointerHover: (nodeId: string) => void
  setLastTurnDiff: (diff: string) => void
  pushSessionTurn: (turn: FlowSessionTurn) => void
  pushStreamingStep: (step: string) => void
  clearStreamingSteps: () => void
  setQueuedCount: (n: number) => void

  ensureStickyHandles: (projectId: number | null, nodes: Array<{ id: string; type: string; x: number; y: number }>) => Record<string, number>
  resetStickyHandles: (projectId: number | null) => void

  setInspirationState: (nodeIds: string[], groupId: string | null, addPoolIds?: string[]) => void
  clearInspirationState: () => void

  setCandidateBadges: (badges: Record<string, number>) => void
  setDangerPreviewIds: (ids: string[]) => void
  setReadyRunIds: (ids: string[]) => void
  setShowIndexBadges: (show: boolean) => void
  clearHighlights: () => void

  setPendingConfirm: (c: FlowPendingConfirm | null) => void
  setLastMetrics: (m: FlowLatencyMetrics | null) => void
  pushHistory: (entry: Omit<FlowTranscriptEntry, 'id' | 'time'>) => void
  pushRecentAction: (summary: string) => void
  pushVideoMark: (detectDeltaMs: number, label: string) => void
  setDrawerOpen: (open: boolean) => void
  toggleDrawer: () => void
  setDebugOpen: (open: boolean) => void
  toggleDebug: () => void
}

const nowLabel = () => {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

export const FLOW_SESSION_TURNS_MAX = 12
export const FLOW_SESSION_TURNS_COMPACT_KEEP = 6

export const useFlowVoiceStore = create<FlowVoiceState>((set, get) => ({
  captureMode: 'ptt',
  autonomyMode: 'sync',
  llmPresetId: 'dashscope:qwen4-35b-a3b',
  asrEngine: 'qwen-realtime',
  asrConfigured: null,
  dashscopeConfigured: false,
  tokengineConfigured: false,

  status: 'idle',
  userLiveText: '',
  userStableText: '',
  userStashText: '',
  userFinalText: '',
  agentReply: '',
  voiceLevel: 0,

  softCommitAlt: null,
  focusNodeId: null,
  pointerTrail: [],
  lastTurnDiff: '',
  sessionTurns: [],
  streamingSteps: [],
  queuedCount: 0,

  stickyProjectId: null,
  stickyHandleByNodeId: {},
  nextStickyHandle: 1,

  activeInspirationNodeIds: [],
  activeInspirationGroupId: null,
  inspirationPoolShownIds: [],

  candidateBadges: {},
  dangerPreviewIds: [],
  readyRunIds: [],
  showIndexBadges: false,

  pendingConfirm: null,
  lastMetrics: null,
  history: [],
  drawerOpen: false,
  debugOpen: true,
  recentActions: [],
  videoMarkLog: [],

  setCaptureMode: (captureMode) => set({ captureMode }),
  setAutonomyMode: (autonomyMode) => set({ autonomyMode }),
  setLlmPresetId: (llmPresetId) => set({ llmPresetId }),
  setAsrEngine: (asrEngine) => set({ asrEngine }),
  setServerConfig: (cfg) =>
    set((s) => {
      let nextPreset = s.llmPresetId
      if (!cfg.dashscopeConfigured && cfg.tokengineConfigured) {
        nextPreset = 'tokengine:qwen/qwen3.8-flash'
      }
      return {
        asrConfigured: cfg.asrConfigured,
        dashscopeConfigured: cfg.dashscopeConfigured,
        tokengineConfigured: cfg.tokengineConfigured,
        llmPresetId: nextPreset,
        asrEngine: cfg.asrConfigured ? s.asrEngine : 'browser',
      }
    }),

  setStatus: (status) => set({ status }),
  setUserLiveText: (userLiveText) => set({ userLiveText, userStableText: userLiveText, userStashText: '' }),
  setUserTranscriptParts: (stable, stash) =>
    set({
      userStableText: stable,
      userStashText: stash,
      userLiveText: `${stable}${stash}`.trim(),
    }),
  setUserFinalText: (userFinalText) => set({ userFinalText }),
  setAgentReply: (agentReply) => set({ agentReply }),
  setVoiceLevel: (voiceLevel) => set({ voiceLevel }),

  setSoftCommitAlt: (softCommitAlt) => set({ softCommitAlt }),
  clearSoftCommitAlt: () => set({ softCommitAlt: null }),
  setFocusNodeId: (focusNodeId) => set({ focusNodeId }),
  recordPointerHover: (nodeId) =>
    set((s) => {
      if (!nodeId || nodeId === 'n_agents') return s
      const now = Date.now()
      const fresh = s.pointerTrail.filter((p) => now - p.ts < 12_000)
      const last = fresh[fresh.length - 1]
      if (last && last.nodeId === nodeId) {
        return { pointerTrail: [...fresh.slice(0, -1), { nodeId, ts: now }] }
      }
      const dedup = fresh.filter((p) => p.nodeId !== nodeId)
      return { pointerTrail: [...dedup.slice(-3), { nodeId, ts: now }] }
    }),
  setLastTurnDiff: (lastTurnDiff) => set({ lastTurnDiff }),
  pushSessionTurn: (turn) =>
    set((s) => {
      const next = [...s.sessionTurns, turn]
      return {
        sessionTurns:
          next.length > FLOW_SESSION_TURNS_MAX
            ? next.slice(-FLOW_SESSION_TURNS_COMPACT_KEEP)
            : next,
      }
    }),
  pushStreamingStep: (step) =>
    set((s) => ({
      streamingSteps: [...s.streamingSteps.slice(-5), step],
    })),
  clearStreamingSteps: () => set({ streamingSteps: [] }),
  setQueuedCount: (queuedCount) => set({ queuedCount }),

  ensureStickyHandles: (projectId, nodes) => {
    const s = get()
    const validNodes = nodes.filter((n) => n.type !== 'spec' && n.id !== 'n_agents')
    const aliveIds = new Set(validNodes.map((n) => n.id))
    let map: Record<string, number> =
      s.stickyProjectId === projectId ? { ...s.stickyHandleByNodeId } : {}
    let nextNum = s.stickyProjectId === projectId ? s.nextStickyHandle : 1
    let changed = s.stickyProjectId !== projectId

    // 画布已清空时自动归 1，防止序号无限膨胀
    if (validNodes.length === 0) {
      if (Object.keys(map).length > 0 || nextNum !== 1 || changed) {
        set({ stickyProjectId: projectId, stickyHandleByNodeId: {}, nextStickyHandle: 1 })
      }
      return {}
    }

    // 清理已删除的节点键（绝不重排已有存活节点的编号！）
    for (const id of Object.keys(map)) {
      if (!aliveIds.has(id)) {
        delete map[id]
        changed = true
      }
    }

    // 新增节点优先复用已被释放的最小空位编号（既不打乱老节点引用，又避免序号越滚越大）
    const usedNums = new Set(Object.values(map))
    const missing = validNodes
      .filter((n) => map[n.id] == null)
      .sort((a, b) => (Math.abs(a.y - b.y) > 120 ? a.y - b.y : a.x - b.x))

    if (missing.length > 0) {
      let candidate = 1
      for (const n of missing) {
        while (usedNums.has(candidate)) candidate++
        map[n.id] = candidate
        usedNums.add(candidate)
        candidate++
      }
      changed = true
    }

    const computedNext = usedNums.size > 0 ? Math.max(...usedNums) + 1 : 1
    if (computedNext !== nextNum) {
      nextNum = computedNext
      changed = true
    }

    if (changed) {
      set({
        stickyProjectId: projectId,
        stickyHandleByNodeId: map,
        nextStickyHandle: nextNum,
      })
    }
    return map
  },

  resetStickyHandles: (projectId) =>
    set({ stickyProjectId: projectId, stickyHandleByNodeId: {}, nextStickyHandle: 1 }),

  setInspirationState: (nodeIds, groupId, addPoolIds) =>
    set((s) => ({
      activeInspirationNodeIds: nodeIds,
      activeInspirationGroupId: groupId,
      inspirationPoolShownIds: addPoolIds
        ? Array.from(new Set([...s.inspirationPoolShownIds, ...addPoolIds]))
        : s.inspirationPoolShownIds,
    })),

  clearInspirationState: () =>
    set({
      activeInspirationNodeIds: [],
      activeInspirationGroupId: null,
    }),

  setCandidateBadges: (candidateBadges) => set({ candidateBadges }),
  setDangerPreviewIds: (dangerPreviewIds) => set({ dangerPreviewIds }),
  setReadyRunIds: (readyRunIds) => set({ readyRunIds }),
  setShowIndexBadges: (showIndexBadges) => set({ showIndexBadges }),
  clearHighlights: () =>
    set({
      candidateBadges: {},
      dangerPreviewIds: [],
      readyRunIds: [],
      pendingConfirm: null,
    }),

  setPendingConfirm: (pendingConfirm) => set({ pendingConfirm }),
  setLastMetrics: (lastMetrics) => set({ lastMetrics }),
  pushHistory: (entry) =>
    set((s) => ({
      history: [
        {
          ...entry,
          id: `fh_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
          time: nowLabel(),
        },
        ...s.history,
      ].slice(0, 40),
    })),
  pushRecentAction: (summary) =>
    set((s) => ({ recentActions: [...s.recentActions.slice(-4), summary] })),
  pushVideoMark: (detectDeltaMs, label) =>
    set((s) => ({
      videoMarkLog: [
        { id: `mk_${Date.now()}`, onsetAt: nowLabel(), detectDeltaMs, label },
        ...s.videoMarkLog,
      ].slice(0, 10),
    })),
  setDrawerOpen: (drawerOpen) => set({ drawerOpen }),
  toggleDrawer: () => set((s) => ({ drawerOpen: !s.drawerOpen })),
  setDebugOpen: (debugOpen) => set({ debugOpen }),
  toggleDebug: () => set((s) => ({ debugOpen: !s.debugOpen })),
}))
