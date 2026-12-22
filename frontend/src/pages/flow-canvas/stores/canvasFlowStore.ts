import { create } from 'zustand'
import {
  FLOW_LLM_PRESETS,
  type FlowAsrEngine,
  type FlowAutonomyMode,
  type FlowCaptureMode,
  type FlowLatencyMetrics,
  type FlowPendingConfirm,
  type FlowSessionTurn,
  type FlowSoftCommitAlt,
  type FlowStatus,
  type FlowTranscriptEntry,
} from '../../workspace/flow/flowTypes'
import type { FlowClarifySwatchState } from '../types'

const MAX_SESSION_TURNS = 12
const COMPACT_KEEP_TURNS = 6
const POINTER_TRAIL_TTL_MS = 12_000
const POINTER_TRAIL_MAX = 6

export interface PointerTrailItem {
  nodeId: string
  at: number
}

interface CanvasFlowState {
  /** 引擎配置 */
  engineId: string
  captureMode: FlowCaptureMode
  autonomyMode: FlowAutonomyMode
  llmPresetId: string
  asrEngine: FlowAsrEngine
  asrConfigured: boolean
  dashscopeConfigured: boolean
  tokengineConfigured: boolean
  wsStatus: 'idle' | 'connecting' | 'ready' | 'closed'

  /** 开发者调试条：生产态默认关闭，仅 Ctrl+Shift+D 或菜单显式开启 */
  debugOpen: boolean
  /** 底部交互记录与统一文字指令抽屉 */
  transcriptOpen: boolean

  /** 实时语音与对话状态 */
  status: FlowStatus
  micLevel: number
  userLiveText: string
  userStableText: string
  userStashText: string
  agentReply: string
  streamingSteps: string[]
  queuedCount: number
  errorText: string | null
  lastMetrics: FlowLatencyMetrics | null
  history: FlowTranscriptEntry[]
  recentActions: string[]
  sessionTurns: FlowSessionTurn[]

  /** 焦点、悬停轨迹与稳定短句柄 (#1/#2) */
  focusNodeId: string | null
  pointerTrail: PointerTrailItem[]
  stickyHandleByNodeId: Record<string, number>
  nextStickyHandle: number

  /** 灵感墙追踪 */
  activeInspirationNodeIds: string[]
  activeInspirationGroupId: string | null

  /** 画布叠加反馈（编号、高亮候选、高风险删除、待运行、雷达检索命中、视觉澄清色卡） */
  showIndexBadges: boolean
  candidateBadges: Record<string, number>
  dangerPreviewIds: string[]
  readyRunIds: string[]
  searchHighlightIds: string[]
  clarifySwatches: FlowClarifySwatchState | null
  pendingConfirm: FlowPendingConfirm | null
  softCommitAlt: FlowSoftCommitAlt | null

  setConfig: (cfg: {
    engineId?: string
    asrConfigured: boolean
    dashscopeConfigured: boolean
    tokengineConfigured: boolean
  }) => void
  setCaptureMode: (m: FlowCaptureMode) => void
  setAutonomyMode: (m: FlowAutonomyMode) => void
  setLlmPresetId: (id: string) => void
  setAsrEngine: (e: FlowAsrEngine) => void
  setWsStatus: (s: 'idle' | 'connecting' | 'ready' | 'closed') => void
  setDebugOpen: (open: boolean) => void
  toggleDebugOpen: () => void
  setTranscriptOpen: (open: boolean) => void
  toggleTranscriptOpen: () => void

  setStatus: (s: FlowStatus) => void
  setMicLevel: (v: number) => void
  setUserLiveText: (t: string) => void
  setUserSplitText: (stable: string, stash: string) => void
  setAgentReply: (r: string) => void
  pushStreamingStep: (step: string) => void
  clearStreamingSteps: () => void
  setQueuedCount: (n: number) => void
  setErrorText: (e: string | null) => void
  setLastMetrics: (m: FlowLatencyMetrics | null) => void

  appendHistory: (entry: Omit<FlowTranscriptEntry, 'id' | 'time'>) => void
  pushAction: (summary: string) => void
  pushSessionTurn: (turn: FlowSessionTurn) => void
  clearHistory: () => void

  setFocusNodeId: (id: string | null) => void
  recordPointerHover: (nodeId: string) => void
  getRecentPointerTrail: () => string[]
  ensureStickyHandles: (nodeIds: string[]) => void

  setActiveInspiration: (nodeIds: string[], groupId: string | null) => void
  setShowIndexBadges: (show: boolean) => void
  setCandidateBadges: (badges: Record<string, number>) => void
  setDangerPreviewIds: (ids: string[]) => void
  setReadyRunIds: (ids: string[]) => void
  setSearchHighlightIds: (ids: string[]) => void
  setClarifySwatches: (sw: FlowClarifySwatchState | null) => void
  setPendingConfirm: (c: FlowPendingConfirm | null) => void
  setSoftCommitAlt: (a: FlowSoftCommitAlt | null) => void
  clearOverlays: () => void
  resetForProject: () => void
}

function nowTimeStr(): string {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

export const useCanvasFlowStore = create<CanvasFlowState>((set, get) => ({
  engineId: 'cascade-v4.6',
  captureMode: 'handsfree',
  autonomyMode: 'sync',
  llmPresetId: FLOW_LLM_PRESETS[0].id,
  asrEngine: 'qwen-realtime',
  asrConfigured: true,
  dashscopeConfigured: true,
  tokengineConfigured: true,
  wsStatus: 'idle',

  debugOpen: false,
  transcriptOpen: false,

  status: 'idle',
  micLevel: 0,
  userLiveText: '',
  userStableText: '',
  userStashText: '',
  agentReply: '',
  streamingSteps: [],
  queuedCount: 0,
  errorText: null,
  lastMetrics: null,
  history: [],
  recentActions: [],
  sessionTurns: [],

  focusNodeId: null,
  pointerTrail: [],
  stickyHandleByNodeId: {},
  nextStickyHandle: 1,

  activeInspirationNodeIds: [],
  activeInspirationGroupId: null,

  showIndexBadges: false,
  candidateBadges: {},
  dangerPreviewIds: [],
  readyRunIds: [],
  searchHighlightIds: [],
  clarifySwatches: null,
  pendingConfirm: null,
  softCommitAlt: null,

  setConfig: (cfg) =>
    set((s) => ({
      engineId: cfg.engineId || s.engineId,
      asrConfigured: cfg.asrConfigured,
      dashscopeConfigured: cfg.dashscopeConfigured,
      tokengineConfigured: cfg.tokengineConfigured,
      asrEngine: cfg.asrConfigured ? s.asrEngine : 'browser',
      llmPresetId:
        !cfg.dashscopeConfigured && cfg.tokengineConfigured
          ? 'tokengine:qwen/qwen3.8-flash'
          : s.llmPresetId,
    })),

  setCaptureMode: (m) => set({ captureMode: m }),
  setAutonomyMode: (m) => set({ autonomyMode: m }),
  setLlmPresetId: (id) => set({ llmPresetId: id }),
  setAsrEngine: (e) => set({ asrEngine: e }),
  setWsStatus: (s) => set({ wsStatus: s }),
  setDebugOpen: (open) => set({ debugOpen: open }),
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
  pushStreamingStep: (step) =>
    set((s) => ({ streamingSteps: [...s.streamingSteps.slice(-7), step] })),
  clearStreamingSteps: () => set({ streamingSteps: [] }),
  setQueuedCount: (n) => set({ queuedCount: Math.max(0, n) }),
  setErrorText: (e) => set({ errorText: e }),
  setLastMetrics: (m) => set({ lastMetrics: m }),

  appendHistory: (entry) =>
    set((s) => ({
      history: [
        ...s.history.slice(-49),
        {
          id: `fl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          time: nowTimeStr(),
          ...entry,
        },
      ],
    })),

  pushAction: (summary) =>
    set((s) => ({
      recentActions: [...s.recentActions.slice(-11), summary],
    })),

  pushSessionTurn: (turn) =>
    set((s) => {
      const next = [...s.sessionTurns, turn]
      if (next.length > MAX_SESSION_TURNS) {
        return { sessionTurns: next.slice(-COMPACT_KEEP_TURNS) }
      }
      return { sessionTurns: next }
    }),

  clearHistory: () =>
    set({
      history: [],
      recentActions: [],
      sessionTurns: [],
      agentReply: '',
      userLiveText: '',
      userStableText: '',
      userStashText: '',
    }),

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

  setActiveInspiration: (nodeIds, groupId) =>
    set({ activeInspirationNodeIds: nodeIds, activeInspirationGroupId: groupId }),
  setShowIndexBadges: (show) => set({ showIndexBadges: show }),
  setCandidateBadges: (badges) => set({ candidateBadges: badges }),
  setDangerPreviewIds: (ids) => set({ dangerPreviewIds: ids }),
  setReadyRunIds: (ids) => set({ readyRunIds: ids }),
  setSearchHighlightIds: (ids) => set({ searchHighlightIds: ids }),
  setClarifySwatches: (sw) => set({ clarifySwatches: sw }),
  setPendingConfirm: (c) => set({ pendingConfirm: c }),
  setSoftCommitAlt: (a) => set({ softCommitAlt: a }),

  clearOverlays: () =>
    set({
      candidateBadges: {},
      dangerPreviewIds: [],
      readyRunIds: [],
      searchHighlightIds: [],
      clarifySwatches: null,
      pendingConfirm: null,
    }),

  resetForProject: () =>
    set({
      status: 'idle',
      userLiveText: '',
      userStableText: '',
      userStashText: '',
      agentReply: '',
      streamingSteps: [],
      queuedCount: 0,
      errorText: null,
      history: [],
      recentActions: [],
      sessionTurns: [],
      focusNodeId: null,
      pointerTrail: [],
      stickyHandleByNodeId: {},
      nextStickyHandle: 1,
      activeInspirationNodeIds: [],
      activeInspirationGroupId: null,
      candidateBadges: {},
      dangerPreviewIds: [],
      readyRunIds: [],
      searchHighlightIds: [],
      clarifySwatches: null,
      pendingConfirm: null,
      softCommitAlt: null,
    }),
}))
