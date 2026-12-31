import { create } from 'zustand'
import { api } from '../../../api/client'
import {
  isAudioAsset,
  isVideoAsset,
  resolvePersonalFileUrl,
  type LibraryAssetDto,
} from '../../../api/personalization'
import { resolveMediaUrl } from '../../../lib/mediaUrl'
import {
  flushCanvasCoverCapture,
  markCanvasCoverSignatureSeeded,
  scheduleCanvasCoverCapture,
} from '../utils/canvasCoverRenderer'
import { usePersonalizationStore } from '../../../stores/personalizationStore'
import { resolveCropState } from '../../workspace/cropMath'
import { resolveOutpaintState } from '../../workspace/outpaintMath'
import { parseRelightLights } from '../../workspace/relightMath'
import { annotationTokenOf, parseEditAnnotations, type EditAnnotation } from '../../workspace/ProcessNodeStudio'
import { SLOT_ZH_LABEL, syncPromptRefOnRewire } from '../../workspace/flow/flowSlotUtils'
import {
  MODALITY_COLOR,
  findToolById,
  isDefaultProcessTitle,
  isProcessTool,
  resolveProcessSubTool,
  type AtomicToolDef,
  type ModalityKind,
  type ProcessSubToolDef,
} from '../../workspace/atomicTools'
import {
  clampResolutionToSpec,
  findModelCatalogItem,
  getModelParamSpec,
  resolveVideoModeForSpec,
} from '../../workspace/modelCatalog'
import { MEDIA_RATIOS } from '../../workspace/mediaRatios'
import {
  inputBindingIds,
  nodeMatchesModality,
} from '../../workspace/toolInputs'
import {
  getNodeModality,
  getPrimaryTake,
  getSingleRecipeSnapshot,
} from '../../workspace/types'
import type {
  CameraRequest,
  FlowAgentMeta,
  FlowCanvasAnnotation,
  FlowCanvasGroup,
  FlowCanvasNode,
  FlowGraphPayload,
  FlowTableData,
  FlowVersionSummary,
  FocusStageScaffoldItem,
  GroupSurfaceTone,
  ServerNodeRunState,
  SingleNodeRecipeSnapshot,
  WorkflowCamera,
  WorkflowEdge,
  WorkflowNodeParams,
  WorkspaceNode,
} from '../types'
import {
  computeUpstreamSignature,
  getFlowToolInputParams,
  getVaultPointerId,
  resolveFlowInputBindings,
} from '../utils/nodeDerivation'
import {
  GROUP_BAR_OVERHANG_H,
  GROUP_PAD_BOT,
  GROUP_PAD_TOP,
  GROUP_PAD_X,
  MAX_AUTO_TEXT_CARD_H,
  computeGroupFrameRect,
  estimateNodeBox,
  estimateTextCardSize,
  getGroupMemberIds,
  measureAnnotationWorldBox,
  measureNodeWorldBox,
} from '../utils/worldGeometry'
import {
  createDefaultTableData,
  extractMarkdownTableData,
  tableDataToMarkdown,
  tryParseMarkdownTableData,
} from '../utils/tableDataUtils'
import { getLastUserCameraInteractionAt } from '../utils/cameraFraming'
import { useCanvasUiStore } from './canvasUiStore'
import { useCanvasVaultStore } from './canvasVaultStore'

interface GraphUndoSnapshot {
  nodes: FlowCanvasNode[]
  edges: WorkflowEdge[]
  groups: FlowCanvasGroup[]
  annotations: FlowCanvasAnnotation[]
}

interface GraphLoadResp {
  projectId: number
  graphJson: string | null
  version?: number
  updatedAt?: string | null
  nodeRuns?: Record<string, ServerNodeRunState>
}

export interface RemoteGraphSyncMeta {
  version?: number
  summary?: string
  focus?: boolean
  focusGroupId?: string | null
  focusNodeIds?: string[]
  focusOnly?: boolean
  forceFetch?: boolean
  silent?: boolean
  source?: string
}

const MAX_UNDO = 40
const SAVE_DEBOUNCE_MS = 420
const USER_CAMERA_YIELD_MS = 6000
const REMOTE_SYNC_TOAST_MS = 2200
const SINGLE_FIRST_FRAME_VIDEO_MODELS = new Set([
  'wan3.0-video',
  'wan3.0-video-prime',
  'alibaba/happywan',
  'alibaba/happywan-prime',
  'minimax/minimax-h3-highspeed',
])

let saveTimer: number | null = null
let activeSavePromise: Promise<void> | null = null
let saveQueued = false
let queuedForce = false
let activeSaveProjectId: number | null = null
let loadEpoch = 0
let sseSource: EventSource | null = null
let sseReconnectTimer: number | null = null
let sseReconnectAttempt = 0
const SSE_RECONNECT_DELAYS_MS = [3000, 6000, 12000, 30000] as const
const SSE_MAX_RECONNECT_ATTEMPTS = 10
let inTxDepth = 0
let txDirty = false
const progressTimers = new Map<string, number>()

let pendingRemoteSync: RemoteGraphSyncMeta | null = null
let remoteSyncInFlight: Promise<void> | null = null
let remoteSyncDrainTimer: number | null = null
let activeMouseDown = false
let remoteSyncListenersAttached = false
let remoteSyncUiUnsub: (() => void) | null = null

function clearPendingRemoteSync() {
  pendingRemoteSync = null
  if (remoteSyncDrainTimer != null) {
    window.clearTimeout(remoteSyncDrainTimer)
    remoteSyncDrainTimer = null
  }
}

function coalesceRemoteSyncMeta(
  prev: RemoteGraphSyncMeta | null,
  next: RemoteGraphSyncMeta,
): RemoteGraphSyncMeta {
  if (!prev) return { ...next }
  const maxVer =
    prev.version != null && next.version != null
      ? Math.max(prev.version, next.version)
      : next.version ?? prev.version
  const hasNewFocusTarget = Boolean(
    next.focusGroupId || (Array.isArray(next.focusNodeIds) && next.focusNodeIds.length > 0),
  )
  return {
    version: maxVer,
    summary: next.summary?.trim() ? next.summary : prev.summary,
    focus: Boolean(prev.focus || next.focus),
    focusGroupId: hasNewFocusTarget ? (next.focusGroupId ?? null) : (prev.focusGroupId ?? null),
    focusNodeIds: hasNewFocusTarget ? (next.focusNodeIds || []) : (prev.focusNodeIds || []),
    focusOnly: Boolean(prev.focusOnly && next.focusOnly),
    forceFetch: Boolean(prev.forceFetch || next.forceFetch),
    silent: Boolean(prev.silent && next.silent),
    source: next.source || prev.source,
  }
}

function isEditingDomElement(): boolean {
  if (typeof document === 'undefined') return false
  const el = document.activeElement as HTMLElement | null
  if (!el) return false
  if (el.isContentEditable) return true
  const tag = el.tagName
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true
  if (tag === 'INPUT') {
    const inputType = ((el as HTMLInputElement).type || 'text').toLowerCase()
    return !['button', 'submit', 'reset', 'checkbox', 'radio', 'file'].includes(inputType)
  }
  return false
}

function isLocalInteractionBusy(): boolean {
  if (saveTimer != null || saveQueued || activeSavePromise != null || inTxDepth > 0) return true
  if (activeMouseDown) return true
  if (isEditingDomElement()) return true
  if (useCanvasUiStore.getState().spatialEditorNodeId != null) return true
  return false
}

function shouldYieldRemoteCamera(): boolean {
  if (isLocalInteractionBusy()) return true
  const lastCamAt = getLastUserCameraInteractionAt()
  if (lastCamAt > 0) {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now()
    if (now - lastCamAt < USER_CAMERA_YIELD_MS) return true
  }
  const ui = useCanvasUiStore.getState()
  if (
    ui.heroPreviewNodeId != null ||
    ui.heroCompareNodeIds.length > 0 ||
    ui.spatialEditorNodeId != null ||
    ui.webcamModalOpen
  ) {
    return true
  }
  if (useCanvasGraphStore.getState().expandedIds.length > 0) return true
  return false
}

function formatRemoteSyncToast(summary?: string, isFocusOnly = false): string | null {
  const clean = (summary || '').replace(/\s+/g, ' ').trim()
  if (isFocusOnly) {
    return clean ? clean.slice(0, 32) : null
  }
  if (!clean) return '画布已同步'
  if (clean.startsWith('画布') || clean.startsWith('已')) {
    return clean.slice(0, 32)
  }
  return `画布已同步：${clean.slice(0, 26)}`
}

function applyRemoteFocusAndToast(
  meta: RemoteGraphSyncMeta | undefined,
  opts?: { fallbackNodeIds?: string[]; isFocusOnly?: boolean },
) {
  const st = useCanvasGraphStore.getState()
  const isFocusOnly = Boolean(opts?.isFocusOnly)
  const wantFocus = isFocusOnly || Boolean(meta?.focus)

  if (wantFocus) {
    const liveNodeIds = new Set(st.nodes.map((n) => n.id))
    let targetGroupId: string | null =
      meta?.focusGroupId && st.groups.some((g) => g.id === meta.focusGroupId)
        ? meta.focusGroupId
        : null
    let targetNodeIds = (meta?.focusNodeIds || []).filter((id) => liveNodeIds.has(id))

    if (!targetGroupId && targetNodeIds.length === 0 && opts?.fallbackNodeIds?.length) {
      const liveFallback = opts.fallbackNodeIds.filter((id) => liveNodeIds.has(id))
      if (liveFallback.length > 0) {
        const matchingGroups = st.groups.filter((g) => {
          const members = getGroupMemberIds(g)
          return liveFallback.every((id) => members.includes(id))
        })
        if (matchingGroups.length === 1) {
          targetGroupId = matchingGroups[0].id
        } else {
          targetNodeIds = liveFallback
        }
      }
    }

    if (targetGroupId || targetNodeIds.length > 0) {
      const expectedPid = st.projectId
      if (shouldYieldRemoteCamera()) {
        if (targetGroupId) st.triggerFramedPulse('group', [targetGroupId])
        else if (targetNodeIds.length > 0) st.triggerFramedPulse('node', targetNodeIds)
      } else {
        const runFollow = () => {
          const cur = useCanvasGraphStore.getState()
          if (cur.projectId !== expectedPid) return
          if (shouldYieldRemoteCamera()) {
            if (targetGroupId) cur.triggerFramedPulse('group', [targetGroupId])
            else if (targetNodeIds.length > 0) cur.triggerFramedPulse('node', targetNodeIds)
            return
          }
          if (targetGroupId && cur.groups.some((g) => g.id === targetGroupId)) {
            cur.requestCamera({
              kind: 'focus_group',
              groupId: targetGroupId,
              gentle: true,
              restrained: true,
            })
          } else if (targetNodeIds.length > 0) {
            const stillLive = targetNodeIds.filter((id) => cur.nodes.some((n) => n.id === id))
            if (stillLive.length > 0) {
              cur.requestCamera({
                kind: 'focus',
                nodeIds: stillLive,
                gentle: true,
                restrained: true,
              })
            }
          }
        }
        if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
          window.requestAnimationFrame(() => window.requestAnimationFrame(runFollow))
        } else {
          runFollow()
        }
      }
    }
  }

  if (!meta?.silent) {
    const toast = formatRemoteSyncToast(meta?.summary, isFocusOnly)
    if (toast) useCanvasUiStore.getState().showToast(toast, REMOTE_SYNC_TOAST_MS)
  }
}

function schedulePendingRemoteSyncDrain(delayMs = 120) {
  if (!pendingRemoteSync) return
  if (remoteSyncDrainTimer != null) {
    window.clearTimeout(remoteSyncDrainTimer)
  }
  remoteSyncDrainTimer = window.setTimeout(() => {
    remoteSyncDrainTimer = null
    flushPendingRemoteSync()
  }, delayMs)
}

function flushPendingRemoteSync() {
  if (!pendingRemoteSync) return
  if (isLocalInteractionBusy() || remoteSyncInFlight) return
  const meta = pendingRemoteSync
  pendingRemoteSync = null
  const st = useCanvasGraphStore.getState()
  if (!st.projectId) return
  if (meta.focusOnly) {
    applyRemoteFocusAndToast(meta, { isFocusOnly: true })
    return
  }
  if (!meta.forceFetch && typeof meta.version === 'number' && meta.version <= st.version) {
    return
  }
  void st.syncRemoteGraph(meta)
}

function scheduleOrRunRemoteSync(meta: RemoteGraphSyncMeta) {
  if (isLocalInteractionBusy() || remoteSyncInFlight) {
    pendingRemoteSync = coalesceRemoteSyncMeta(pendingRemoteSync, meta)
    return
  }
  void useCanvasGraphStore.getState().syncRemoteGraph(meta)
}

function onWindowMouseDown() {
  activeMouseDown = true
}

function onWindowPointerEnd() {
  activeMouseDown = false
  if (pendingRemoteSync) schedulePendingRemoteSyncDrain(120)
}

function onDocumentFocusOut() {
  if (pendingRemoteSync) schedulePendingRemoteSyncDrain(160)
}

function attachRemoteSyncListeners() {
  if (remoteSyncListenersAttached || typeof window === 'undefined') return
  remoteSyncListenersAttached = true
  window.addEventListener('mousedown', onWindowMouseDown, true)
  window.addEventListener('mouseup', onWindowPointerEnd, true)
  window.addEventListener('blur', onWindowPointerEnd)
  document.addEventListener('focusout', onDocumentFocusOut, true)
  remoteSyncUiUnsub = useCanvasUiStore.subscribe((state, prev) => {
    if (prev.spatialEditorNodeId != null && state.spatialEditorNodeId == null && pendingRemoteSync) {
      schedulePendingRemoteSyncDrain(120)
    }
  })
}

function detachRemoteSyncListeners() {
  activeMouseDown = false
  clearPendingRemoteSync()
  if (!remoteSyncListenersAttached || typeof window === 'undefined') return
  remoteSyncListenersAttached = false
  window.removeEventListener('mousedown', onWindowMouseDown, true)
  window.removeEventListener('mouseup', onWindowPointerEnd, true)
  window.removeEventListener('blur', onWindowPointerEnd)
  document.removeEventListener('focusout', onDocumentFocusOut, true)
  remoteSyncUiUnsub?.()
  remoteSyncUiUnsub = null
}

function sanitizeAgentMeta(raw: unknown): FlowAgentMeta | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const src = raw as Record<string, unknown>
  const out: FlowAgentMeta = {}
  if (typeof src.batchId === 'string' && src.batchId.trim()) out.batchId = src.batchId
  if (typeof src.originNodeId === 'string' && src.originNodeId.trim()) out.originNodeId = src.originNodeId
  if (typeof src.hint === 'string' && src.hint.trim()) out.hint = src.hint
  if (typeof src.externalKey === 'string' && src.externalKey.trim()) {
    out.externalKey = src.externalKey.trim()
  }
  return Object.keys(out).length > 0 ? out : undefined
}

function stripExternalKey(meta?: FlowAgentMeta): FlowAgentMeta | undefined {
  if (!meta) return undefined
  const { externalKey: _drop, ...rest } = meta
  return Object.keys(rest).length > 0 ? rest : undefined
}

interface HydratedServerGraph {
  nodes: FlowCanvasNode[]
  edges: WorkflowEdge[]
  groups: FlowCanvasGroup[]
  annotations: FlowCanvasAnnotation[]
  cam: WorkflowCamera
  collapsedGroups: Record<string, boolean>
  version: number
  lastSavedAt: string | null
  hasUnknownVaultPointer: boolean
}

function hydrateServerGraphPayload(
  resp: GraphLoadResp | null | undefined,
  materials: WorkspaceNode[],
  opts?: { preserveUnknownVaultPointer?: boolean },
): HydratedServerGraph {
  const parsed = parseGraphPayload(resp?.graphJson || null)
  const matById = new Map(materials.map((m) => [m.id, m]))
  const nodeRuns = resp?.nodeRuns || {}
  let hasUnknownVaultPointer = false

  // 彻底剔除旧版 AGENTS.md / spec 节点，规范化旧标记到统一 draft + vaultNodeId + agentMeta 模型
  const rawNodes = Array.isArray(parsed?.nodes) ? parsed!.nodes : []
  const nodes: FlowCanvasNode[] = rawNodes
    .filter((n) => n && n.type !== 'spec')
    .map((n: any) => {
      const copy: FlowCanvasNode = { ...n }
      const vaultId = getVaultPointerId(copy)
      if (vaultId != null && matById.has(vaultId)) {
        copy.vaultNodeId = vaultId
        copy.materialNodeId = vaultId
        copy.savedInLib = true
        // Copy-on-Archive：仅在画布节点缺图或文档缺正文时补齐，不强行覆盖用户在画布侧的编辑
        const vaultMat = matById.get(vaultId)!
        if (copy.kind === 'DOCUMENT' && !copy.content && vaultMat.content?.markdown) {
          const md = String(vaultMat.content.markdown)
          copy.content = md
          copy.excerpt = md.slice(0, 220)
        }
        if (!copy.outputUrl) {
          const take = getPrimaryTake(vaultMat)
          if (take?.url) copy.outputUrl = take.url
          if (take?.fileRef) copy.outputFileRef = take.fileRef
        }
      } else if (vaultId != null && opts?.preserveUnknownVaultPointer) {
        copy.vaultNodeId = vaultId
        copy.materialNodeId = vaultId
        copy.savedInLib = copy.savedInLib ?? true
        hasUnknownVaultPointer = true
      } else {
        copy.vaultNodeId = null
        copy.savedInLib = false
      }

      // 向后兼容旧字段迁移到统一 draft + agentMeta（并全链路透传 externalKey）
      if (copy.draft == null) {
        if (n.isInspiration || n.isCompareOld || n.isWebcamCapture) {
          copy.draft = true
        }
      }
      const cleanMeta = sanitizeAgentMeta(copy.agentMeta)
      if (cleanMeta) {
        copy.agentMeta = cleanMeta
      } else if (
        n.isInspiration ||
        n.isCompareOld ||
        n.isWebcamCapture ||
        n.compareOriginNodeId ||
        n.inspirationBatchId
      ) {
        copy.agentMeta = {
          batchId: n.inspirationBatchId || undefined,
          originNodeId: n.compareOriginNodeId || undefined,
          hint: n.isCompareOld
            ? 'compare'
            : n.isInspiration
              ? n.inspirationStyleTag || 'inspiration'
              : n.isWebcamCapture
                ? 'webcam'
                : undefined,
        }
      }

      const run = nodeRuns[copy.id]
      if (run) {
        copy.status = run.status
        copy.jobId = run.status === 'running' ? run.jobId : null
        if (run.status === 'done' && run.outputFileRef) {
          copy.outputFileRef = run.outputFileRef
          copy.outputUrl = run.outputUrl || `/api/files/${run.outputFileRef}`
          copy.outputUpdatedAt = Date.now()
          copy.errorMsg = null
          copy.progress = 100
          if (typeof run.cost === 'number' && run.cost > 0) copy.lastCost = run.cost
        } else if (run.status === 'error') {
          copy.errorMsg = run.errorMsg || '生成失败'
          copy.progress = 0
        } else if (run.status === 'running') {
          copy.progress = Math.max(12, copy.progress || 18)
        }
      }
      return copy
    })

  const liveIds = new Set(nodes.map((n) => n.id))
  const edges: WorkflowEdge[] = (Array.isArray(parsed?.edges) ? parsed!.edges : []).filter(
    (e) => e && liveIds.has(e.from) && liveIds.has(e.to),
  )
  const rawAnnotationsWithLegacy = Array.isArray(parsed?.annotations)
    ? parsed!.annotations.filter((a: any): a is FlowCanvasAnnotation & { groupId?: string } =>
        Boolean(a && a.id && (a.kind === 'text' || a.kind === 'divider')),
      )
    : []
  const liveAnnIds = new Set(rawAnnotationsWithLegacy.map((a) => a.id))

  // 平滑迁移旧快照：把旧 ann.groupId 迁入对应分组的平权 memberIds，同时剥离寄生 subtitle / headerStyle
  const legacyAnnsByGroup = new Map<string, string[]>()
  const annotations: FlowCanvasAnnotation[] = rawAnnotationsWithLegacy.map((a) => {
    if (a.groupId) {
      const list = legacyAnnsByGroup.get(a.groupId) || []
      list.push(a.id)
      legacyAnnsByGroup.set(a.groupId, list)
    }
    const { groupId: _rm, ...cleanAnn } = a as FlowCanvasAnnotation & { groupId?: string }
    return cleanAnn
  })

  const groups: FlowCanvasGroup[] = (Array.isArray(parsed?.groups) ? parsed!.groups : [])
    .map((rawG: any) => {
      const merged = [
        ...(Array.isArray(rawG.memberIds) ? rawG.memberIds : []),
        ...(Array.isArray(rawG.nodeIds) ? rawG.nodeIds : []),
        ...(legacyAnnsByGroup.get(rawG.id) || []),
      ]
      const { memberIds, nodeIds } = normalizeGroupMembers(merged, liveIds, liveAnnIds)
      const cleanMeta = sanitizeAgentMeta(rawG.agentMeta)
      const cleanGrp: FlowCanvasGroup = {
        id: rawG.id,
        label: rawG.label || '分组',
        nodeIds,
        memberIds,
        ...(rawG.surface ? { surface: rawG.surface } : {}),
        ...(cleanMeta ? { agentMeta: cleanMeta } : {}),
      }
      return cleanGrp
    })
    .filter((g) => g.memberIds.length > 0)

  // 兼容迁移旧版 branches[] 为普通纯托盘分组
  const legacyBranches = Array.isArray(parsed?.branches) ? parsed!.branches : []
  for (const b of legacyBranches) {
    const oldIds = (b.oldNodeIds || []).filter((id) => liveIds.has(id))
    if (!oldIds.length || groups.some((g) => g.id === b.id)) continue
    groups.push({
      id: b.id,
      label: b.label || '旧版',
      nodeIds: oldIds,
      memberIds: oldIds,
      agentMeta: { hint: 'compare' },
    })
  }

  return {
    nodes,
    edges,
    groups,
    annotations,
    cam: parsed?.cam && Number.isFinite(parsed.cam.scale) ? parsed.cam : { x: 80, y: 80, scale: 1 },
    collapsedGroups: pruneCollapsedGroups(parsed?.collapsedGroups || {}, groups),
    version: typeof resp?.version === 'number' ? resp.version : 0,
    lastSavedAt: resp?.updatedAt || null,
    hasUnknownVaultPointer,
  }
}

function closeSseConnection() {
  if (sseReconnectTimer != null) {
    window.clearTimeout(sseReconnectTimer)
    sseReconnectTimer = null
  }
  if (sseSource) {
    sseSource.close()
    sseSource = null
  }
}

function cancelPendingSave() {
  if (saveTimer != null) {
    window.clearTimeout(saveTimer)
    saveTimer = null
  }
  saveQueued = false
  queuedForce = false
}

/** 将任意成员 ID 列表规整为单层扁平分组：同时维持 memberIds（平权含节点+标注）与 nodeIds（仅节点）严格一致 */
function normalizeGroupMembers(
  rawMemberIds: string[],
  liveNodeIds: Set<string>,
  liveAnnIds: Set<string>,
): { memberIds: string[]; nodeIds: string[] } {
  const seen = new Set<string>()
  const memberIds: string[] = []
  const nodeIds: string[] = []
  for (const id of rawMemberIds) {
    if (seen.has(id)) continue
    if (liveNodeIds.has(id)) {
      seen.add(id)
      memberIds.push(id)
      nodeIds.push(id)
    } else if (liveAnnIds.has(id)) {
      seen.add(id)
      memberIds.push(id)
    }
  }
  return { memberIds, nodeIds }
}

function pruneCollapsedGroups(
  collapsedGroups: Record<string, boolean>,
  liveGroups: FlowCanvasGroup[],
): Record<string, boolean> {
  const keys = Object.keys(collapsedGroups)
  if (!keys.length) return collapsedGroups
  const liveGroupIds = new Set(liveGroups.map((g) => g.id))
  let changed = false
  const next: Record<string, boolean> = {}
  for (const k of keys) {
    if (liveGroupIds.has(k) && collapsedGroups[k]) {
      next[k] = true
    } else if (collapsedGroups[k] !== undefined) {
      changed = true
    }
  }
  return changed ? next : collapsedGroups
}

/** 清理已删成员并保留仍有 >=1 任意成员（含自由文本/分割线）的单层分组 */
function pruneGroupsToLiveMembers(
  groups: FlowCanvasGroup[],
  nodes: FlowCanvasNode[],
  annotations: FlowCanvasAnnotation[],
): FlowCanvasGroup[] {
  const liveNodeIds = new Set(nodes.map((n) => n.id))
  const liveAnnIds = new Set(annotations.map((a) => a.id))
  return groups
    .map((g) => {
      const { memberIds, nodeIds } = normalizeGroupMembers(getGroupMemberIds(g), liveNodeIds, liveAnnIds)
      return { ...g, memberIds, nodeIds }
    })
    .filter((g) => g.memberIds.length > 0)
}

/** 统一从单一几何真源 worldGeometry.ts 转发，消除多源分裂并兼容旧调用方 */
export function getMaxAutoTextCardHeight(): number {
  return MAX_AUTO_TEXT_CARD_H
}
export const computeSmartTextCardSize = estimateTextCardSize
export const estimateFlowNodeBox = estimateNodeBox

function boxesOverlap(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number },
  gap = 36,
): boolean {
  return !(
    a.x + a.w + gap <= b.x ||
    b.x + b.w + gap <= a.x ||
    a.y + a.h + gap <= b.y ||
    b.y + b.h + gap <= a.y
  )
}

const NODE_HEAD_CLEARANCE = 34
const NODE_FOOT_CLEARANCE = 14

export function findFreeFlowPosition(
  existing: FlowCanvasNode[],
  prefer: { x: number; y: number },
  box: { w: number; h: number },
  gap = 42,
  expandedIds?: string[],
  extraObstacles?: Array<{ x: number; y: number; w: number; h: number }>,
): { x: number; y: number } {
  const safeGap = Math.max(32, gap)
  const expandedSet = expandedIds?.length ? new Set(expandedIds) : null
  const rects = existing.map((n) => {
    const isExp = Boolean(expandedSet?.has(n.id))
    const wb = measureNodeWorldBox(n, isExp)
    const minY = Math.min(wb.minY, n.y - (n.kind !== 'DOCUMENT' ? 28 : 0))
    return {
      x: wb.minX,
      y: minY,
      w: Math.max(120, wb.maxX - wb.minX),
      h: Math.max(80, wb.maxY - minY) + NODE_FOOT_CLEARANCE,
    }
  })
  if (extraObstacles?.length) {
    for (const ob of extraObstacles) rects.push(ob)
  }

  const candRect = (x: number, y: number) => ({
    x,
    y: y - NODE_HEAD_CLEARANCE,
    w: box.w,
    h: box.h + NODE_HEAD_CLEARANCE + NODE_FOOT_CLEARANCE,
  })
  const fits = (x: number, y: number) => {
    const cr = candRect(x, y)
    return !rects.some((r) => boxesOverlap(cr, r, safeGap))
  }

  const sx = Math.round(prefer.x)
  const sy = Math.round(prefer.y)
  if (fits(sx, sy)) return { x: sx, y: sy }

  // 1. 贴近碰撞障碍物（含 2 跳连锁避让）的四周精确候选点，优先选距期望落点最近且零重叠的空位
  const edgeCandidates: Array<{ x: number; y: number }> = []
  const pushEdgeCandidatesAround = (r: { x: number; y: number; w: number; h: number }, refX: number, refY: number) => {
    edgeCandidates.push(
      { x: Math.round(r.x + r.w + safeGap), y: refY },
      { x: Math.round(r.x + r.w + safeGap), y: Math.round(r.y + NODE_HEAD_CLEARANCE) },
      { x: refX, y: Math.round(r.y + r.h + safeGap + NODE_HEAD_CLEARANCE) },
      { x: Math.round(r.x), y: Math.round(r.y + r.h + safeGap + NODE_HEAD_CLEARANCE) },
      { x: Math.round(r.x - box.w - safeGap), y: refY },
      { x: refX, y: Math.round(r.y - box.h - NODE_FOOT_CLEARANCE - safeGap) },
    )
  }

  const initBox = candRect(sx, sy)
  for (const r of rects) {
    if (boxesOverlap(initBox, r, safeGap)) {
      pushEdgeCandidatesAround(r, sx, sy)
    }
  }
  edgeCandidates.sort((a, b) => Math.hypot(a.x - sx, a.y - sy) - Math.hypot(b.x - sx, b.y - sy))
  for (const cand of edgeCandidates) {
    if (fits(cand.x, cand.y)) return cand
  }

  // 2 跳避让：围绕第一轮最接近候选点的碰撞障碍再探测一圈
  const secondWave: Array<{ x: number; y: number }> = []
  const seenKey = new Set(edgeCandidates.map((c) => `${c.x},${c.y}`))
  for (const cand of edgeCandidates.slice(0, 6)) {
    const cr = candRect(cand.x, cand.y)
    for (const r of rects) {
      if (!boxesOverlap(cr, r, safeGap)) continue
      const extras = [
        { x: Math.round(r.x + r.w + safeGap), y: cand.y },
        { x: cand.x, y: Math.round(r.y + r.h + safeGap + NODE_HEAD_CLEARANCE) },
        { x: Math.round(r.x), y: Math.round(r.y + r.h + safeGap + NODE_HEAD_CLEARANCE) },
      ]
      for (const ex of extras) {
        const key = `${ex.x},${ex.y}`
        if (!seenKey.has(key)) {
          seenKey.add(key)
          secondWave.push(ex)
        }
      }
    }
  }
  secondWave.sort((a, b) => Math.hypot(a.x - sx, a.y - sy) - Math.hypot(b.x - sx, b.y - sy))
  for (const cand of secondWave) {
    if (fits(cand.x, cand.y)) return cand
  }

  // 2. 改进步长与搜索半径的螺旋网格回退（更细步长 + 18 圈，兼顾小空隙与大展板）
  const stepX = Math.max(120, Math.min(260, Math.round(box.w * 0.45 + safeGap)))
  const stepY = Math.max(110, Math.min(240, Math.round(box.h * 0.45 + safeGap)))
  for (let ring = 1; ring <= 18; ring++) {
    const ringPts: Array<{ x: number; y: number; dist: number }> = []
    for (let dy = -ring; dy <= ring; dy++) {
      for (let dx = -ring; dx <= ring; dx++) {
        if (Math.abs(dx) !== ring && Math.abs(dy) !== ring) continue
        const cx = sx + dx * stepX
        const cy = sy + dy * stepY
        ringPts.push({ x: cx, y: cy, dist: Math.hypot(cx - sx, cy - sy) })
      }
    }
    ringPts.sort((a, b) => a.dist - b.dist)
    for (const pt of ringPts) {
      if (fits(pt.x, pt.y)) return { x: pt.x, y: pt.y }
    }
  }

  // 3. 绝对零重叠外包络兜底：放置在当前所有障碍右外包络之外，彻底杜绝高密画布回退叠压
  const maxRight = rects.reduce((m, r) => Math.max(m, r.x + r.w), sx)
  return { x: Math.round(maxRight + safeGap + 16), y: sy }
}

function collectStoreExtraObstacles(
  s: Pick<CanvasGraphState, 'nodes' | 'groups' | 'annotations' | 'expandedIds' | 'collapsedGroups'>,
): Array<{ x: number; y: number; w: number; h: number }> {
  const out: Array<{ x: number; y: number; w: number; h: number }> = []
  const groupedAnnIds = new Set<string>()
  for (const grp of s.groups) {
    const mIds = getGroupMemberIds(grp)
    for (const mid of mIds) groupedAnnIds.add(mid)
    if (s.collapsedGroups[grp.id]) continue
    const gr = computeGroupFrameRect(mIds, s.nodes, s.expandedIds, s.annotations)
    if (gr) out.push({ x: gr.x, y: gr.y, w: gr.w, h: gr.h })
  }
  for (const ann of s.annotations) {
    if (groupedAnnIds.has(ann.id)) continue
    const ab = measureAnnotationWorldBox(ann, true)
    out.push({
      x: ab.minX,
      y: ab.minY,
      w: Math.max(40, ab.maxX - ab.minX),
      h: Math.max(24, ab.maxY - ab.minY),
    })
  }
  return out
}

export function findFreeFlowBatchPositions(
  existing: FlowCanvasNode[],
  count: number,
  box: { w: number; h: number },
  opts?: {
    cols?: number
    gapX?: number
    gapY?: number
    prefer?: { x: number; y: number }
    expandedIds?: string[]
    extraObstacles?: Array<{ x: number; y: number; w: number; h: number }>
  },
): Array<{ x: number; y: number }> {
  if (count <= 0) return []
  const cols = Math.max(1, opts?.cols || Math.min(3, count))
  const gapX = Math.max(40, opts?.gapX ?? 48)
  // 行间距须大于等于 NODE_HEAD_CLEARANCE + NODE_FOOT_CLEARANCE + 视觉留白，彻底消除换行撞标头/角注
  const gapY = Math.max(NODE_HEAD_CLEARANCE + NODE_FOOT_CLEARANCE + 36, opts?.gapY ?? 84)
  const rows = Math.ceil(count / cols)
  const totalW = cols * box.w + (cols - 1) * gapX
  const totalH = rows * box.h + (rows - 1) * gapY
  const prefer = opts?.prefer || { x: 180, y: 160 }
  // 多卡批次预留展板框左右内边距与顶部粗标头安全留白，防止相邻双展板框重叠
  const groupPadX = count >= 2 ? 56 : 0
  const groupPadY = count >= 2 ? 96 : 0
  const anchor = findFreeFlowPosition(
    existing,
    prefer,
    { w: totalW + groupPadX, h: totalH + groupPadY },
    44,
    opts?.expandedIds,
    opts?.extraObstacles,
  )
  const out: Array<{ x: number; y: number }> = []
  for (let i = 0; i < count; i++) {
    const r = Math.floor(i / cols)
    const c = i % cols
    out.push({
      x: Math.round(anchor.x + c * (box.w + gapX)),
      y: Math.round(anchor.y + r * (box.h + gapY)),
    })
  }
  return out
}

function wouldCreateCycle(edges: WorkflowEdge[], from: string, to: string): boolean {
  if (from === to) return true
  const adj = new Map<string, string[]>()
  for (const e of edges) {
    const list = adj.get(e.from) || []
    list.push(e.to)
    adj.set(e.from, list)
  }
  const visited = new Set<string>()
  const stack = [to]
  while (stack.length) {
    const cur = stack.pop()!
    if (cur === from) return true
    if (visited.has(cur)) continue
    visited.add(cur)
    const nexts = adj.get(cur) || []
    for (const n of nexts) stack.push(n)
  }
  return false
}

function parseGraphPayload(raw: string | null): Partial<FlowGraphPayload> | null {
  if (!raw || !raw.trim()) return null
  try {
    return JSON.parse(raw) as Partial<FlowGraphPayload>
  } catch {
    return null
  }
}

function loadImageElement(srcUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const im = new Image()
    im.crossOrigin = 'anonymous'
    im.onload = () => resolve(im)
    im.onerror = () => reject(new Error('底图加载失败'))
    im.src = resolveMediaUrl(srcUrl)
  })
}

/** 编译重打光 3D 球面光源参数为精确中文布光指令（彻底消灭假交互） */
function compileRelightPromptHint(extraObj: Record<string, unknown>): string {
  const lights = parseRelightLights(extraObj.relightSpots)
  const preset = typeof extraObj.relightPreset === 'string' && extraObj.relightPreset !== 'custom'
    ? extraObj.relightPreset
    : ''
  if (!lights.length && !preset) return ''
  const parts = lights.map((l, idx) => {
    const horiz =
      Math.abs(l.azimuth) <= 22
        ? '正面'
        : Math.abs(l.azimuth) >= 155
          ? '背逆光'
          : l.azimuth < 0
            ? l.azimuth < -110
              ? '左后侧'
              : l.azimuth > -55
                ? '左前侧'
                : '左侧'
            : l.azimuth > 110
              ? '右后侧'
              : l.azimuth < 55
                ? '右前侧'
                : '右侧'
    const vert = l.elevation >= 40 ? '高顶' : l.elevation >= 12 ? '斜上' : l.elevation <= -25 ? '低底' : '平视'
    const quality = l.diffusion >= 60 ? '柔和漫反射光' : l.diffusion <= 30 ? '高反差硬光' : '中性光'
    return `光源${idx + 1}：${horiz}${vert}方向（方位${l.azimuth}°/仰角${l.elevation}°），色光${l.color}，亮度${l.brightness}%，${quality}`
  })
  const prefix = preset ? `布光预设「${preset}」，` : ''
  return `${prefix}按以下物理光位重塑整幅光影：${parts.join('；')}`
}

const EDIT_ANNOTATION_COLOR_ZH: Record<string, string> = {
  '#3b82f6': '蓝色',
  '#10b981': '绿色',
  '#f97316': '橙色',
  '#8b5cf6': '紫色',
  '#ec4899': '粉色',
  '#06b6d4': '青色',
}

function describeNormalizedPosition(cx: number, cy: number): string {
  const horiz = cx < 33 ? '左侧' : cx > 67 ? '右侧' : '水平居中'
  const vert = cy < 33 ? '上方' : cy > 67 ? '下方' : '垂直居中'
  if (horiz === '水平居中' && vert === '垂直居中') return '画面正中央'
  if (horiz === '水平居中') return `画面中${vert}`
  if (vert === '垂直居中') return `画面${horiz}中部`
  return `画面${horiz}${vert}`
}

/** 将局部标注的归一化几何坐标编译为精确中文方位描述（视觉标注 + 语义方位双保险） */
function compileEditAnnotationsSpatialHint(annotations: EditAnnotation[]): string {
  if (!annotations.length) return ''
  return annotations
    .map((a) => {
      const tag = annotationTokenOf(a)
      const colorZh = EDIT_ANNOTATION_COLOR_ZH[(a.color || '').toLowerCase()] || '高亮'
      if (a.kind === 'brush' && a.points && a.points.length > 0) {
        let minX = 100
        let maxX = 0
        let minY = 100
        let maxY = 0
        for (const pt of a.points) {
          if (pt.x < minX) minX = pt.x
          if (pt.x > maxX) maxX = pt.x
          if (pt.y < minY) minY = pt.y
          if (pt.y > maxY) maxY = pt.y
        }
        const strokePad = (a.stroke || 5.5) * 0.5
        const x1 = Math.max(0, minX - strokePad)
        const x2 = Math.min(100, maxX + strokePad)
        const y1 = Math.max(0, minY - strokePad)
        const y2 = Math.min(100, maxY + strokePad)
        const cx = (x1 + x2) / 2
        const cy = (y1 + y2) / 2
        const wPct = Math.max(3, Math.round(x2 - x1))
        const hPct = Math.max(3, Math.round(y2 - y1))
        return `${tag}（${colorZh}涂抹，位于${describeNormalizedPosition(cx, cy)}，约占画幅 ${wPct}%×${hPct}%）`
      }
      if (a.kind === 'box' && a.x != null && a.y != null && a.w != null && a.h != null) {
        const cx = a.x + a.w / 2
        const cy = a.y + a.h / 2
        const wPct = Math.max(2, Math.round(a.w))
        const hPct = Math.max(2, Math.round(a.h))
        return `${tag}（${colorZh}方框，位于${describeNormalizedPosition(cx, cy)}，约占画幅 ${wPct}%×${hPct}%）`
      }
      if (a.kind === 'point' && a.x != null && a.y != null) {
        return `${tag}（${colorZh}圆点，位于${describeNormalizedPosition(a.x, a.y)}）`
      }
      return tag
    })
    .join('；')
}

/** 离屏合成局部涂抹/框选/打点标定参考图（1:1 匹配 SVG viewBox 百分比坐标系，完整支持反选遮罩） */
async function renderEditAnnotationsBlob(
  srcUrl: string,
  annotations: EditAnnotation[],
  invertMask = false,
): Promise<Blob | null> {
  if (!annotations.length) return null
  const img = await loadImageElement(srcUrl)
  const nw = img.naturalWidth || 1024
  const nh = img.naturalHeight || 576
  const scale = Math.min(1, 1600 / Math.max(nw, nh))
  const w = Math.max(1, Math.round(nw * scale))
  const h = Math.max(1, Math.round(nh * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.drawImage(img, 0, 0, w, h)

  const areaAnnots = annotations.filter((a) => a.kind === 'brush' || a.kind === 'box')
  const effectiveInvert = Boolean(invertMask && areaAnnots.length > 0)

  // 反选模式：离屏生成「外部半透明高亮编辑区 + 挖空保护原主体」合成层
  if (effectiveInvert) {
    const maskCanvas = document.createElement('canvas')
    maskCanvas.width = w
    maskCanvas.height = h
    const mctx = maskCanvas.getContext('2d')
    if (mctx) {
      mctx.fillStyle = 'rgba(239, 68, 68, 0.42)'
      mctx.fillRect(0, 0, w, h)
      mctx.globalCompositeOperation = 'destination-out'
      mctx.fillStyle = '#000000'
      mctx.strokeStyle = '#000000'
      for (const a of areaAnnots) {
        if (a.kind === 'brush' && a.points && a.points.length > 0) {
          mctx.save()
          mctx.lineCap = 'round'
          mctx.lineJoin = 'round'
          mctx.lineWidth = Math.max(4, ((a.stroke || 5.5) / 100) * Math.min(w, h) * 1.15)
          mctx.beginPath()
          const pts = a.points.map((pt) => ({ x: (pt.x / 100) * w, y: (pt.y / 100) * h }))
          mctx.moveTo(pts[0].x, pts[0].y)
          if (pts.length === 1) {
            mctx.lineTo(pts[0].x + 0.5, pts[0].y + 0.5)
          } else if (pts.length === 2) {
            mctx.lineTo(pts[1].x, pts[1].y)
          } else {
            for (let i = 1; i < pts.length - 1; i++) {
              mctx.quadraticCurveTo(pts[i].x, pts[i].y, (pts[i].x + pts[i + 1].x) / 2, (pts[i].y + pts[i + 1].y) / 2)
            }
            mctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y)
          }
          mctx.stroke()
          mctx.restore()
        } else if (a.kind === 'box' && a.x != null && a.y != null && a.w != null && a.h != null) {
          mctx.fillRect((a.x / 100) * w, (a.y / 100) * h, (a.w / 100) * w, (a.h / 100) * h)
        }
      }
      ctx.drawImage(maskCanvas, 0, 0)
    }
  }

  const badgeFont = Math.max(13, Math.round(Math.min(w, h) * 0.026))
  for (const a of annotations) {
    const color = a.color || '#F2B86B'
    const tag = annotationTokenOf(a)
    let labelX = w * 0.5
    let labelY = h * 0.5
    ctx.save()
    if (a.kind === 'brush' && a.points && a.points.length > 0) {
      // 与 FlowProcessViewportOverlay 真实等比像素笔宽 + 平滑贝塞尔路径严格 1:1 对齐
      ctx.save()
      ctx.strokeStyle = color
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      if (effectiveInvert) {
        ctx.globalAlpha = 0.92
        ctx.lineWidth = Math.max(2, Math.round(Math.min(w, h) * 0.004))
        ctx.setLineDash([8, 5])
      } else {
        ctx.globalAlpha = 0.52
        ctx.lineWidth = Math.max(4, ((a.stroke || 5.5) / 100) * Math.min(w, h) * 1.15)
      }
      ctx.beginPath()
      const pts = a.points.map((pt) => ({ x: (pt.x / 100) * w, y: (pt.y / 100) * h }))
      ctx.moveTo(pts[0].x, pts[0].y)
      if (pts.length === 1) {
        ctx.lineTo(pts[0].x + 0.5, pts[0].y + 0.5)
      } else if (pts.length === 2) {
        ctx.lineTo(pts[1].x, pts[1].y)
      } else {
        for (let i = 1; i < pts.length - 1; i++) {
          ctx.quadraticCurveTo(pts[i].x, pts[i].y, (pts[i].x + pts[i + 1].x) / 2, (pts[i].y + pts[i + 1].y) / 2)
        }
        ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y)
      }
      ctx.stroke()
      ctx.restore()
      labelX = (a.points[0].x / 100) * w
      labelY = (a.points[0].y / 100) * h
    } else if (a.kind === 'box' && a.x != null && a.y != null && a.w != null && a.h != null) {
      const bx = (a.x / 100) * w
      const by = (a.y / 100) * h
      const bw = (a.w / 100) * w
      const bh = (a.h / 100) * h
      if (!effectiveInvert) {
        ctx.fillStyle = color
        ctx.globalAlpha = 0.16
        ctx.fillRect(bx, by, bw, bh)
      }
      ctx.globalAlpha = 0.95
      ctx.strokeStyle = color
      ctx.lineWidth = Math.max(3, Math.round(Math.min(w, h) * 0.0045))
      ctx.strokeRect(bx, by, bw, bh)
      labelX = bx + 6
      labelY = Math.max(badgeFont + 6, by + badgeFont + 2)
    } else if (a.kind === 'point' && a.x != null && a.y != null) {
      const px = (a.x / 100) * w
      const py = (a.y / 100) * h
      const r = Math.max(8, Math.round(Math.min(w, h) * 0.015))
      ctx.globalAlpha = 0.95
      ctx.fillStyle = color
      ctx.beginPath()
      ctx.arc(px, py, r, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = '#ffffff'
      ctx.lineWidth = 2.5
      ctx.stroke()
      labelX = px + r + 4
      labelY = py + 4
    }
    ctx.globalAlpha = 0.96
    ctx.font = `700 ${badgeFont}px sans-serif`
    const tw = ctx.measureText(tag).width
    const padX = 6
    const bx = Math.max(4, Math.min(w - tw - padX * 2 - 4, labelX))
    const by = Math.max(badgeFont + 6, Math.min(h - 6, labelY))
    ctx.fillStyle = color
    ctx.fillRect(bx, by - badgeFont - 2, tw + padX * 2, badgeFont + 8)
    ctx.fillStyle = '#ffffff'
    ctx.fillText(tag, bx + padX, by)
    ctx.restore()
  }
  return new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'))
}

/** 离屏合成智能扩图外框参考图，并提取精确扩图方向与目标画幅 */
async function renderOutpaintCanvasBlob(
  srcUrl: string,
  extraObj: Record<string, unknown>,
): Promise<{ blob: Blob; ratioId: string; dirHint: string } | null> {
  const img = await loadImageElement(srcUrl)
  const nw = img.naturalWidth || 1024
  const nh = img.naturalHeight || 576
  const state = resolveOutpaintState(extraObj, { w: nw, h: nh })
  const { frame, analysis, ratioId } = state
  if (!analysis.hasExpansion && !analysis.hasCrop) return null

  const outScale = Math.min(1, 1600 / Math.max(state.width, state.height))
  const outW = Math.max(64, Math.round(state.width * outScale))
  const outH = Math.max(64, Math.round(state.height * outScale))
  const canvas = document.createElement('canvas')
  canvas.width = outW
  canvas.height = outH
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, outW, outH)

  // 将原图按 frame 坐标系精准摆放到目标外扩画布中
  const drawX = (-frame.x / frame.w) * outW
  const drawY = (-frame.y / frame.h) * outH
  const drawW = (1 / frame.w) * outW
  const drawH = (1 / frame.h) * outH
  ctx.drawImage(img, drawX, drawY, drawW, drawH)

  const dirs: string[] = []
  if (analysis.expand.left > 0.02) dirs.push(`向左延展约${Math.round(analysis.expand.left * 100)}%`)
  if (analysis.expand.right > 0.02) dirs.push(`向右延展约${Math.round(analysis.expand.right * 100)}%`)
  if (analysis.expand.top > 0.02) dirs.push(`向上延展约${Math.round(analysis.expand.top * 100)}%`)
  if (analysis.expand.bottom > 0.02) dirs.push(`向下延展约${Math.round(analysis.expand.bottom * 100)}%`)
  const dirHint = dirs.length
    ? `严格保持原图已有画面位置与内容不变，仅自然补全周围空白延展区域（${dirs.join('、')}），光影透视完全无缝衔接`
    : '按目标画幅重构构图并自然补全边缘'

  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'))
  if (!blob) return null
  return { blob, ratioId, dirHint }
}

/** 上游节点改名或一键换料后，自动同步所有下游连线工具节点里的 @旧名称 引用 */
function syncDownstreamPromptRefs(
  nodes: FlowCanvasNode[],
  edges: WorkflowEdge[],
  oldNode: FlowCanvasNode,
  nextNode: FlowCanvasNode,
): FlowCanvasNode[] {
  if ((oldNode.title || '').trim() === (nextNode.title || '').trim()) return nodes
  const downstreamIds = new Set(edges.filter((e) => e.from === oldNode.id).map((e) => e.to))
  if (!downstreamIds.size) return nodes
  return nodes.map((n) => {
    if (!downstreamIds.has(n.id) || n.type !== 'tool' || !n.params) return n
    const synced = syncPromptRefOnRewire(n.params.prompt || '', n.params.refs, oldNode, nextNode)
    if (synced.prompt === (n.params.prompt || '') && synced.refs === n.params.refs) return n
    return {
      ...n,
      params: { ...n.params, prompt: synced.prompt, refs: synced.refs },
    }
  })
}

function defaultNodeParams(tool: AtomicToolDef, override?: { model?: string; cost?: number }): WorkflowNodeParams {
  const model = override?.model || tool.defaultModel
  const sub = isProcessTool(tool.id) ? resolveProcessSubTool(tool.id, undefined) : null
  const isVideo = tool.kind === 'VIDEO'
  return {
    model,
    ratio: '16:9',
    resolution: isVideo ? '768P' : '2K',
    durationSec: isVideo ? 5 : undefined,
    audioOn: isVideo ? true : undefined,
    prompt: '',
    cost: override?.cost ?? sub?.cost ?? tool.cost,
    refs: [],
    inputs: {},
    skills: [],
    extra: sub ? { subTool: sub.id } : {},
  }
}

interface CanvasGraphState {
  projectId: number | null
  /** 已完成首屏/切换加载并水合的项目 ID：供 CanvasStage 守卫 F5 挂载竞态（防 nodes=[] 误清空粘性句柄） */
  graphLoadedForProjectId: number | null
  version: number
  saving: boolean
  lastSavedAt: string | null
  sseConnected: boolean
  versions: FlowVersionSummary[]

  nodes: FlowCanvasNode[]
  edges: WorkflowEdge[]
  groups: FlowCanvasGroup[]
  annotations: FlowCanvasAnnotation[]
  cam: WorkflowCamera
  collapsedGroups: Record<string, boolean>

  selectedIds: string[]
  selectedAnnotationId: string | null
  expandedIds: string[]
  inputPanelOpen: Record<string, boolean>
  clipboard: FlowCanvasNode[]
  undoStack: GraphUndoSnapshot[]
  redoStack: GraphUndoSnapshot[]
  /** 单调递增撤销/人工改图代数：供流式建板并发护栏感知中途 Undo/Redo/手动拖拽删除 */
  undoEpoch: number

  /** 镜头动效事件流：供 CanvasStage 执行光学直线平滑运镜 */
  cameraRequestSeq: number
  cameraRequest: CameraRequest | null

  /** 镜头锁定后的瞬时光学微脉冲反馈（极简黑白呼吸环） */
  framedPulse: { kind: 'group' | 'node'; ids: string[]; seq: number } | null
  triggerFramedPulse: (kind: 'group' | 'node', ids: string[]) => void

  // 服务端加载、持久化、SSE 与版本历史
  loadGraph: (projectId: number, materials: WorkspaceNode[]) => Promise<void>
  syncRemoteGraph: (meta?: RemoteGraphSyncMeta) => Promise<void>
  persistGraph: (opts?: { immediate?: boolean; force?: boolean }) => Promise<void>
  connectSse: (projectId: number) => void
  disconnectSse: () => void
  loadVersions: () => Promise<FlowVersionSummary[]>
  createSnapshot: (label?: string, triggerType?: string) => Promise<FlowVersionSummary | null>
  restoreVersion: (versionId: number) => Promise<boolean>

  // 相机与视图
  setCam: (cam: WorkflowCamera, persist?: boolean) => void
  requestCamera: (req: NonNullable<CanvasGraphState['cameraRequest']>) => void
  setSelectedIds: (ids: string[]) => void
  toggleSelectId: (id: string) => void
  setExpandedIds: (ids: string[]) => void
  toggleExpandedId: (id: string) => void
  setInputPanelOpen: (nodeId: string, open: boolean) => void

  // 撤销/重做与原子事务
  pushUndo: () => void
  undo: () => void
  redo: () => void
  runTransaction: (fn: () => void, opts?: { skipUndo?: boolean; toast?: string }) => void

  // 节点 CRUD
  addSourceFromMaterial: (mat: WorkspaceNode, pos?: { x: number; y: number }, opts?: { skipUndo?: boolean }) => string
  addSourceFromLibraryAsset: (asset: LibraryAssetDto, pos?: { x: number; y: number }, opts?: { skipUndo?: boolean }) => string
  addEphemeralSourceNode: (opts: {
    title: string
    kind: ModalityKind
    fileRef: string
    url: string
    pos?: { x: number; y: number }
    skipUndo?: boolean
  }) => string
  addTextNode: (opts: {
    title?: string
    content: string
    caption?: string
    docKind?: 'doc' | 'table'
    tableData?: FlowTableData
    pos?: { x: number; y: number }
    /** 展板引擎已精确算好无碰撞世界坐标时置 true，跳过二次避障防止被自身所属分组框踢飞 */
    exactPos?: boolean
    draft?: boolean
    skipUndo?: boolean
  }) => string
  addTableNode: (opts?: {
    title?: string
    tableData?: FlowTableData
    pos?: { x: number; y: number }
    /** 展板引擎已精确算好无碰撞世界坐标时置 true，跳过二次避障防止被自身所属分组框踢飞 */
    exactPos?: boolean
    draft?: boolean
    skipUndo?: boolean
  }) => string
  updateTableData: (nodeId: string, tableData: FlowTableData, opts?: { skipUndo?: boolean }) => void
  createDraftBoardOnCanvas: (opts: {
    groupLabel: string
    targetGroupId?: string | null
    hint?: string
    draftItems?: FlowCanvasNode[]
    scaffoldItems?: FocusStageScaffoldItem[]
    resolveSourceId?: (rawRef: string) => string | null
    preferPos?: { x: number; y: number }
    suppressCamera?: boolean
    skipUndo?: boolean
  }) => { nodeIds: string[]; groupId: string | null }
  addInspirationNode: (
    card: { title: string; url: string; styleTag?: string; promptHint?: string; batchId?: string },
    pos?: { x: number; y: number },
  ) => string
  clearInspirationNodes: (keepIds?: string[], opts?: { skipUndo?: boolean }) => string[]
  addWebcamVideoNode: (
    opts: { title: string; fileRef: string; url: string },
    targetShotNodeId?: string | null,
  ) => string
  addToolNode: (
    tool: AtomicToolDef,
    opts?: {
      sourceNodeId?: string | null
      pos?: { x: number; y: number }
      label?: string
      caption?: string
      model?: string
      prompt?: string
      ratio?: string
      resolution?: string
      durationSec?: number
      audioOn?: boolean
      scale?: string
      subTool?: string
      openPanel?: boolean
      skipUndo?: boolean
    },
  ) => string
  rebuildRecipeOnCanvas: (mat: WorkspaceNode) => string | null
  swapSourceMaterial: (nodeId: string, mat: WorkspaceNode, opts?: { skipUndo?: boolean }) => boolean
  updateNode: (nodeId: string, patch: Partial<FlowCanvasNode>, opts?: { skipUndo?: boolean }) => void
  updateNodeParams: (nodeId: string, patch: Partial<WorkflowNodeParams>, opts?: { skipUndo?: boolean }) => void
  selectProcessSubTool: (nodeId: string, sub: ProcessSubToolDef, opts?: { skipUndo?: boolean }) => void
  setNodeVideoMark: (nodeId: string, kind: 'in' | 'out' | 'clear', timeSec?: number) => void
  moveNodes: (updates: Array<{ id: string; x: number; y: number }>, pushUndo?: boolean, skipPersist?: boolean) => void
  resizeNode: (
    nodeId: string,
    patch: { x?: number; y?: number; w?: number; h?: number },
    opts?: { skipPersist?: boolean },
  ) => void
  duplicateNode: (nodeId: string, withIncomingEdges?: boolean, opts?: { skipUndo?: boolean }) => string | null
  deleteNodes: (nodeIds: string[], opts?: { skipUndo?: boolean }) => void
  copySelected: () => void
  pasteClipboard: (at?: { x: number; y: number }) => void

  // 连线与槽位绑定
  connectEdge: (
    fromId: string,
    toId: string,
    slotKey?: string,
    moveEdgeId?: string,
    opts?: { skipUndo?: boolean },
  ) => boolean
  deleteEdge: (edgeId: string, opts?: { skipUndo?: boolean }) => void
  bindSlotSource: (toolNodeId: string, slotKey: string, srcNodeId: string, opts?: { skipUndo?: boolean }) => boolean
  unbindSlotSource: (toolNodeId: string, slotKey: string, srcNodeId: string, opts?: { skipUndo?: boolean }) => void
  clearIncomingEdges: (toolNodeId: string, opts?: { skipUndo?: boolean }) => void

  // 分组（纯空间托盘单层扁平）、独立平面标注与排版
  promoteNodes: (nodeIds: string[], opts?: { skipUndo?: boolean }) => void
  createGroup: (
    memberIds: string[],
    label?: string,
    opts?: {
      skipUndo?: boolean
      agentMeta?: FlowAgentMeta
      surface?: GroupSurfaceTone
    },
  ) => string | null
  renameGroup: (groupId: string, label: string, opts?: { skipUndo?: boolean }) => void
  updateGroupStyle: (
    groupId: string,
    patch: { surface?: GroupSurfaceTone },
    opts?: { skipUndo?: boolean },
  ) => void
  convertNodeType: (
    nodeId: string,
    target: 'source' | string,
    opts?: { subTool?: string },
  ) => boolean
  toggleGroupCollapse: (groupId: string) => void
  ungroup: (groupId: string, opts?: { skipUndo?: boolean }) => void
  removeNodeFromGroup: (memberId: string, groupId?: string, opts?: { skipUndo?: boolean }) => void
  moveNodeToGroup: (memberId: string, groupId: string | null, opts?: { skipUndo?: boolean }) => void
  setSelectedAnnotationId: (id: string | null) => void
  addAnnotation: (
    ann: Omit<FlowCanvasAnnotation, 'id'>,
    opts?: { skipUndo?: boolean; select?: boolean },
  ) => string
  updateAnnotation: (
    id: string,
    patch: Partial<FlowCanvasAnnotation>,
    opts?: { skipUndo?: boolean; skipPersist?: boolean },
  ) => void
  moveAnnotations: (
    updates: Array<{ id: string; x: number; y: number }>,
    persist?: boolean,
    skipUndo?: boolean,
  ) => void
  deleteAnnotation: (id: string, opts?: { skipUndo?: boolean }) => void
  clearAnnotations: (opts?: { skipUndo?: boolean }) => void
  autoLayout: (opts?: { nodeIds?: string[]; targetIds?: string[]; skipUndo?: boolean }) => number

  // 运行与入库
  runNode: (nodeId: string, opts?: { skipPrePersist?: boolean }) => Promise<boolean>
  runNodesBatch: (nodeIds: string[]) => Promise<{ submitted: number; failed: number }>
  cancelNodeRun: (nodeId: string) => Promise<void>
  archiveNodeToVault: (
    nodeId: string,
    mode: 'new' | 'overwrite',
    parentId?: number | null,
  ) => Promise<WorkspaceNode | null>
  applyServerRunEvent: (
    ev: 'job_submitted' | 'job_succeeded' | 'job_failed' | 'job_cancelled',
    payload: Record<string, any>,
  ) => void
}

function startSyntheticProgress(nodeId: string) {
  stopSyntheticProgress(nodeId)
  const id = window.setInterval(() => {
    const st = useCanvasGraphStore.getState()
    const node = st.nodes.find((n) => n.id === nodeId)
    if (!node || node.status !== 'running') {
      stopSyntheticProgress(nodeId)
      return
    }
    const cur = node.progress ?? 8
    const step = cur < 50 ? 6 : cur < 80 ? 3 : 1
    const next = Math.min(93, cur + step)
    useCanvasGraphStore.setState((s) => ({
      nodes: s.nodes.map((n) => (n.id === nodeId ? { ...n, progress: next } : n)),
    }))
  }, 1600)
  progressTimers.set(nodeId, id)
}

function stopSyntheticProgress(nodeId: string) {
  const t = progressTimers.get(nodeId)
  if (t != null) {
    window.clearInterval(t)
    progressTimers.delete(nodeId)
  }
}

function stopAllProgressTimers() {
  for (const t of progressTimers.values()) window.clearInterval(t)
  progressTimers.clear()
}

let lastConsumedCameraSeq = 0

/** 由 CanvasStage 在消费 cameraRequest 时调用，用于防止同帧低优先级跟滚覆盖尚未消费的主运镜 */
export function markCameraRequestConsumed(seq: number): void {
  if (seq > lastConsumedCameraSeq) {
    lastConsumedCameraSeq = seq
  }
}

/**
 * 撤销 / 重做时保护已生成的媒体产物与进行中任务：
 * 画布撤销仅回退排版、连线、分组、文本与参数编辑，严禁把节点已经花算力产出的图/视频/音频或运行中任务冲回空白态。
 */
function mergePreservingNodeArtifacts(
  targetNodes: FlowCanvasNode[],
  currentNodes: FlowCanvasNode[],
): FlowCanvasNode[] {
  const liveById = new Map(currentNodes.map((n) => [n.id, n]))
  const hasLiveArtifact = (n: FlowCanvasNode): boolean =>
    n.type === 'tool' &&
    n.kind !== 'DOCUMENT' &&
    Boolean(n.outputUrl || n.outputFileRef || n.status === 'running')

  const restoredIds = new Set<string>()
  const merged = targetNodes.map((rn) => {
    restoredIds.add(rn.id)
    const live = liveById.get(rn.id)
    if (!live || !hasLiveArtifact(live)) return rn
    return {
      ...rn,
      status: live.status,
      progress: live.progress,
      jobId: live.jobId,
      errorMsg: live.errorMsg,
      outputUrl: live.outputUrl,
      outputFileRef: live.outputFileRef,
      outputUpdatedAt: live.outputUpdatedAt,
      mediaDurationSec: live.mediaDurationSec,
      lastCost: live.lastCost,
      savedInLib: live.savedInLib,
      vaultNodeId: live.vaultNodeId,
      materialNodeId: live.materialNodeId ?? rn.materialNodeId,
      lastRunInputSignature: live.lastRunInputSignature,
    }
  })

  // 若某个新建工具节点在撤销点之后已经产出真实媒体或正在生成，则撤销不删除该产物节点（需显式 Delete 删除）
  for (const live of currentNodes) {
    if (!restoredIds.has(live.id) && hasLiveArtifact(live)) {
      merged.push(live)
    }
  }
  return merged
}

export const useCanvasGraphStore = create<CanvasGraphState>((set, get) => ({
  projectId: null,
  graphLoadedForProjectId: null,
  version: 0,
  saving: false,
  lastSavedAt: null,
  sseConnected: false,
  versions: [],

  nodes: [],
  edges: [],
  groups: [],
  annotations: [],
  cam: { x: 80, y: 80, scale: 1 },
  collapsedGroups: {},

  selectedIds: [],
  selectedAnnotationId: null,
  expandedIds: [],
  inputPanelOpen: {},
  clipboard: [],
  undoStack: [],
  redoStack: [],
  undoEpoch: 0,

  cameraRequestSeq: 0,
  cameraRequest: null,
  framedPulse: null,

  loadGraph: async (projectId, materials) => {
    const prevProjectId = get().projectId
    const isSwitchingProject = prevProjectId !== null && prevProjectId !== projectId
    clearPendingRemoteSync()
    if (isSwitchingProject) {
      get().disconnectSse()
    } else {
      cancelPendingSave()
      stopAllProgressTimers()
    }
    const myLoadEpoch = ++loadEpoch
    set((cur) => ({
      projectId,
      graphLoadedForProjectId: null,
      saving: false,
      selectedIds: [],
      selectedAnnotationId: null,
      expandedIds: [],
      undoStack: [],
      redoStack: [],
      undoEpoch: cur.undoEpoch + 1,
      ...(isSwitchingProject
        ? {
            version: 0,
            lastSavedAt: null,
            versions: [],
            nodes: [],
            edges: [],
            groups: [],
            annotations: [],
            collapsedGroups: {},
            inputPanelOpen: {},
            clipboard: [],
            framedPulse: null,
            cameraRequest: null,
          }
        : {}),
    }))
    try {
      const resp = await api<GraphLoadResp>(
        `/api/workshop/projects/${projectId}/workspace/workflow`,
      )
      if (myLoadEpoch !== loadEpoch || get().projectId !== projectId) return
      const hydrated = hydrateServerGraphPayload(resp, materials, {
        preserveUnknownVaultPointer: false,
      })

      if (myLoadEpoch !== loadEpoch || get().projectId !== projectId) return

      set({
        projectId,
        graphLoadedForProjectId: projectId,
        version: hydrated.version,
        lastSavedAt: hydrated.lastSavedAt,
        nodes: hydrated.nodes,
        edges: hydrated.edges,
        groups: hydrated.groups,
        annotations: hydrated.annotations,
        selectedAnnotationId: null,
        cam: hydrated.cam,
        collapsedGroups: hydrated.collapsedGroups,
      })

      if (myLoadEpoch !== loadEpoch || get().projectId !== projectId) return

      for (const n of hydrated.nodes) {
        if (n.status === 'running') startSyntheticProgress(n.id)
      }

      if (hydrated.nodes.length > 0 || hydrated.annotations.length > 0) {
        get().requestCamera({ kind: 'fit_all', instant: true })
        const curCover = useCanvasVaultStore.getState().projectMeta?.coverImage || ''
        if (!curCover || !curCover.includes('/covers/')) {
          // 首次打开未生成过纯净截图封面的旧画布，自动在后台补拍一张 16:9 适配封面
          scheduleCanvasCoverCapture(
            projectId,
            hydrated.nodes,
            hydrated.edges,
            hydrated.groups,
            hydrated.annotations,
            1400,
          )
        } else {
          markCanvasCoverSignatureSeeded(
            projectId,
            hydrated.nodes,
            hydrated.edges,
            hydrated.groups,
            hydrated.annotations,
          )
        }
      } else {
        markCanvasCoverSignatureSeeded(
          projectId,
          hydrated.nodes,
          hydrated.edges,
          hydrated.groups,
          hydrated.annotations,
        )
      }
      get().connectSse(projectId)
      void get().loadVersions()
      void usePersonalizationStore.getState().ensureLoaded()
    } catch (e: any) {
      if (myLoadEpoch !== loadEpoch || get().projectId !== projectId) return
      useCanvasUiStore.getState().showToast(e?.message || '加载画布工作流失败')
    }
  },

  syncRemoteGraph: async (meta) => {
    const expectedPid = get().projectId
    if (!expectedPid) return

    let effectiveMeta: RemoteGraphSyncMeta = meta ? { ...meta } : {}
    if (effectiveMeta.forceFetch && pendingRemoteSync) {
      effectiveMeta = coalesceRemoteSyncMeta(pendingRemoteSync, effectiveMeta)
      pendingRemoteSync = null
    }

    if (remoteSyncInFlight) {
      pendingRemoteSync = coalesceRemoteSyncMeta(pendingRemoteSync, effectiveMeta)
      return
    }
    if (
      !effectiveMeta.forceFetch &&
      typeof effectiveMeta.version === 'number' &&
      effectiveMeta.version <= get().version
    ) {
      return
    }

    const syncEpoch = loadEpoch
    const runSync = async () => {
      try {
        const resp = await api<GraphLoadResp>(
          `/api/workshop/projects/${expectedPid}/workspace/workflow`,
        )
        if (syncEpoch !== loadEpoch || get().projectId !== expectedPid) return

        const respVersion = typeof resp?.version === 'number' ? resp.version : 0
        if (!effectiveMeta.forceFetch && respVersion <= get().version) {
          return
        }

        // 若 GET 在途期间用户开始了输入/拖拽/本地保存，放弃本次覆盖并暂挂待交互结束后排空
        if (isLocalInteractionBusy() && !effectiveMeta.forceFetch) {
          pendingRemoteSync = coalesceRemoteSyncMeta(pendingRemoteSync, {
            ...effectiveMeta,
            version: respVersion,
          })
          return
        }

        const mats = useCanvasVaultStore.getState().materials
        const hydrated = hydrateServerGraphPayload(resp, mats, {
          preserveUnknownVaultPointer: true,
        })
        if (syncEpoch !== loadEpoch || get().projectId !== expectedPid) return

        const prev = get()
        const prevNodeById = new Map(prev.nodes.map((n) => [n.id, n]))
        const changedOrAddedNodeIds: string[] = []
        for (const n of hydrated.nodes) {
          const old = prevNodeById.get(n.id)
          if (
            !old ||
            old.title !== n.title ||
            old.content !== n.content ||
            old.outputFileRef !== n.outputFileRef ||
            old.params?.prompt !== n.params?.prompt
          ) {
            changedOrAddedNodeIds.push(n.id)
          }
        }

        const liveNodeIds = new Set(hydrated.nodes.map((n) => n.id))
        const liveAnnIds = new Set(hydrated.annotations.map((a) => a.id))

        // 同步运行态进度条定时器（仅停止不再运行或已删除节点，启动新进入运行态的节点）
        const nextRunningIds = new Set(
          hydrated.nodes.filter((n) => n.status === 'running').map((n) => n.id),
        )
        for (const activeId of Array.from(progressTimers.keys())) {
          if (!nextRunningIds.has(activeId)) stopSyntheticProgress(activeId)
        }
        for (const rid of nextRunningIds) {
          if (!progressTimers.has(rid)) startSyntheticProgress(rid)
        }

        const nextInputPanel: Record<string, boolean> = {}
        for (const [nid, open] of Object.entries(prev.inputPanelOpen)) {
          if (open && liveNodeIds.has(nid)) nextInputPanel[nid] = true
        }

        const uiState = useCanvasUiStore.getState()
        if (
          uiState.spatialMaskRequest &&
          !liveNodeIds.has(uiState.spatialMaskRequest.nodeId)
        ) {
          uiState.clearSpatialMaskRequest()
        }

        // 平滑合入远端状态：严禁覆盖 cam、undoStack、redoStack、clipboard，绝不反调 persistGraph
        set({
          version: hydrated.version,
          lastSavedAt: hydrated.lastSavedAt,
          nodes: hydrated.nodes,
          edges: hydrated.edges,
          groups: hydrated.groups,
          annotations: hydrated.annotations,
          collapsedGroups: hydrated.collapsedGroups,
          selectedIds: prev.selectedIds.filter((id) => liveNodeIds.has(id) || liveAnnIds.has(id)),
          selectedAnnotationId:
            prev.selectedAnnotationId && liveAnnIds.has(prev.selectedAnnotationId)
              ? prev.selectedAnnotationId
              : null,
          expandedIds: prev.expandedIds.filter((id) => liveNodeIds.has(id)),
          inputPanelOpen: nextInputPanel,
        })

        if (hydrated.hasUnknownVaultPointer) {
          void useCanvasVaultStore.getState().refreshVaultMaterialsSilent()
        }

        applyRemoteFocusAndToast(effectiveMeta, {
          fallbackNodeIds: changedOrAddedNodeIds,
          isFocusOnly: false,
        })
      } catch (e: any) {
        if (syncEpoch !== loadEpoch || get().projectId !== expectedPid) return
        console.warn('[flow-canvas] syncRemoteGraph failed:', e?.message || e)
      }
    }

    remoteSyncInFlight = runSync().finally(() => {
      remoteSyncInFlight = null
      if (pendingRemoteSync) schedulePendingRemoteSyncDrain(60)
    })
    await remoteSyncInFlight
  },

  persistGraph: async (opts) => {
    const targetProjectId = get().projectId
    if (!targetProjectId) return
    if (inTxDepth > 0 && !opts?.immediate) {
      txDirty = true
      return
    }

    const doSave = async (expectedPid: number, initialForce: boolean) => {
      if (get().projectId !== expectedPid) return
      if (activeSavePromise) {
        if (activeSaveProjectId === expectedPid) {
          saveQueued = true
          if (initialForce) queuedForce = true
          await activeSavePromise
          return
        }
        // 等待旧项目在途请求收尾（旧请求回调已受 projectId 守卫不会污染当前项目），再保存当前项目
        await activeSavePromise
        if (get().projectId !== expectedPid) return
      }

      const runOnce = async (useForce: boolean) => {
        const s = get()
        if (!s.projectId || s.projectId !== expectedPid) return
        const sentVersion = s.version
        const payload: FlowGraphPayload = {
          nodes: s.nodes,
          edges: s.edges,
          groups: s.groups,
          annotations: s.annotations,
          cam: s.cam,
          collapsedGroups: s.collapsedGroups,
        }
        set({ saving: true })
        try {
          const res = await api<{ version?: number; updatedAt?: string }>(
            `/api/workshop/projects/${expectedPid}/workspace/workflow`,
            {
              method: 'PUT',
              body: JSON.stringify({
                graphJson: JSON.stringify(payload),
                expectedVersion: useForce ? undefined : sentVersion,
                force: Boolean(useForce),
              }),
            },
          )
          // 严格跨项目校验：在途 PUT 返回时若已切换项目，直接丢弃旧响应
          if (get().projectId !== expectedPid) return
          set({
            saving: false,
            version: typeof res?.version === 'number' ? res.version : sentVersion + 1,
            lastSavedAt: res?.updatedAt || new Date().toISOString(),
          })
          scheduleCanvasCoverCapture(
            expectedPid,
            payload.nodes,
            payload.edges,
            payload.groups,
            payload.annotations || [],
            1800,
          )
        } catch (err: any) {
          if (get().projectId !== expectedPid) return
          set({ saving: false })
          const msg = String(err?.message || '')
          if (msg.includes('版本') || msg.includes('CONFLICT') || err?.status === 409) {
            // CAS 冲突保护：清空挂起队列防止重载后乒乓覆写，平滑拉取最新版本且保住视口与 SSE
            saveQueued = false
            queuedForce = false
            await get().syncRemoteGraph({
              forceFetch: true,
              summary: '已同步外部最新版本',
              focus: false,
            })
          } else {
            useCanvasUiStore
              .getState()
              .showToast(msg ? `画布保存失败：${msg}` : '画布自动保存失败，请检查网络连接')
          }
        }
      }

      activeSaveProjectId = expectedPid
      activeSavePromise = (async () => {
        try {
          await runOnce(initialForce)
          while (saveQueued && get().projectId === expectedPid) {
            const nextForce = queuedForce
            saveQueued = false
            queuedForce = false
            await runOnce(nextForce)
          }
        } finally {
          if (activeSaveProjectId === expectedPid) {
            activeSaveProjectId = null
          }
          activeSavePromise = null
          if (pendingRemoteSync && saveTimer == null && !saveQueued) {
            schedulePendingRemoteSyncDrain(60)
          }
        }
      })()
      await activeSavePromise
    }

    if (saveTimer != null) {
      window.clearTimeout(saveTimer)
      saveTimer = null
    }
    const wantForce = Boolean(opts?.force)
    if (opts?.immediate) {
      await doSave(targetProjectId, wantForce)
    } else {
      if (wantForce) queuedForce = true
      saveTimer = window.setTimeout(() => {
        saveTimer = null
        if (get().projectId !== targetProjectId) return
        const nextForce = wantForce || queuedForce
        queuedForce = false
        void doSave(targetProjectId, nextForce)
      }, SAVE_DEBOUNCE_MS)
    }
  },

  connectSse: (projectId) => {
    sseReconnectAttempt = 0
    let hadSseDisconnect = false
    attachRemoteSyncListeners()
    const openSse = (targetProjectId: number) => {
      closeSseConnection()
      const connectEpoch = loadEpoch
      const token = localStorage.getItem('token') || ''
      const url = `/api/workshop/projects/${targetProjectId}/workspace/workflow/events${
        token ? `?token=${encodeURIComponent(token)}` : ''
      }`
      const es = new EventSource(url)
      sseSource = es

      const handleConnected = () => {
        if (sseSource !== es || loadEpoch !== connectEpoch || get().projectId !== targetProjectId) return
        sseReconnectAttempt = 0
        set({ sseConnected: true })
        if (hadSseDisconnect) {
          hadSseDisconnect = false
          scheduleOrRunRemoteSync({ focus: false, silent: true, source: 'reconnect' })
        }
      }

      es.onopen = handleConnected

      es.addEventListener('connected', handleConnected)

      const bindJobEvent = (evName: 'job_submitted' | 'job_succeeded' | 'job_failed' | 'job_cancelled') => {
        es.addEventListener(evName, (ev: MessageEvent) => {
          if (sseSource !== es || get().projectId !== targetProjectId) return
          try {
            const data = JSON.parse(ev.data || '{}')
            get().applyServerRunEvent(evName, data)
          } catch {
            // ignore malformed SSE frame
          }
        })
      }
      bindJobEvent('job_submitted')
      bindJobEvent('job_succeeded')
      bindJobEvent('job_failed')
      bindJobEvent('job_cancelled')

      es.addEventListener('graph_updated', (ev: MessageEvent) => {
        if (sseSource !== es || get().projectId !== targetProjectId) return
        try {
          const data = JSON.parse(ev.data || '{}') as Record<string, unknown>
          const focusGroupId =
            typeof data.focusGroupId === 'string' && data.focusGroupId.trim()
              ? data.focusGroupId.trim()
              : null
          const focusNodeIds = Array.isArray(data.focusNodeIds)
            ? data.focusNodeIds.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
            : []
          const summary = typeof data.summary === 'string' ? data.summary : undefined
          const source = typeof data.source === 'string' ? data.source : undefined

          // 兼容防御：若 graphChanged === false 或 focusOnly === true，跳过版本号比对与 GET 拉取，走纯聚焦路径
          if (data.graphChanged === false || data.focusOnly === true) {
            const focusMeta: RemoteGraphSyncMeta = {
              summary,
              focus: true,
              focusGroupId,
              focusNodeIds,
              focusOnly: true,
              source,
            }
            if (!isLocalInteractionBusy()) {
              applyRemoteFocusAndToast(focusMeta, { isFocusOnly: true })
            }
            return
          }

          const remoteVersion = typeof data.version === 'number' ? data.version : undefined
          // 本窗口保存回声 / 重复帧抑制
          if (remoteVersion != null && remoteVersion <= get().version) return

          scheduleOrRunRemoteSync({
            version: remoteVersion,
            summary,
            focus: Boolean(data.focus),
            focusGroupId,
            focusNodeIds,
            source,
          })
        } catch {
          // ignore malformed SSE frame
        }
      })

      es.addEventListener('focus_hint', (ev: MessageEvent) => {
        if (sseSource !== es || get().projectId !== targetProjectId) return
        try {
          const data = JSON.parse(ev.data || '{}') as Record<string, unknown>
          const focusGroupId =
            typeof data.focusGroupId === 'string' && data.focusGroupId.trim()
              ? data.focusGroupId.trim()
              : null
          const focusNodeIds = Array.isArray(data.focusNodeIds)
            ? data.focusNodeIds.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
            : []
          const summary = typeof data.summary === 'string' ? data.summary : undefined
          const source = typeof data.source === 'string' ? data.source : undefined
          if (!isLocalInteractionBusy()) {
            applyRemoteFocusAndToast(
              { summary, focus: true, focusGroupId, focusNodeIds, focusOnly: true, source },
              { isFocusOnly: true },
            )
          }
        } catch {
          // ignore malformed SSE frame
        }
      })

      es.addEventListener('graph_restored', (ev: MessageEvent) => {
        if (sseSource !== es || get().projectId !== targetProjectId) return
        try {
          const data = JSON.parse(ev.data || '{}') as Record<string, unknown>
          const remoteVersion = typeof data.version === 'number' ? data.version : undefined
          if (remoteVersion != null && remoteVersion <= get().version) return
          scheduleOrRunRemoteSync({
            version: remoteVersion,
            summary: '已恢复历史快照',
            focus: false,
            forceFetch: true,
            source: 'restore',
          })
        } catch {
          scheduleOrRunRemoteSync({
            summary: '已恢复历史快照',
            focus: false,
            forceFetch: true,
            source: 'restore',
          })
        }
      })

      es.onerror = () => {
        if (sseSource !== es) return
        hadSseDisconnect = true
        set({ sseConnected: false })
        es.close()
        sseSource = null
        if (sseReconnectTimer != null) {
          window.clearTimeout(sseReconnectTimer)
          sseReconnectTimer = null
        }
        if (sseReconnectAttempt >= SSE_MAX_RECONNECT_ATTEMPTS) return
        const delayMs =
          SSE_RECONNECT_DELAYS_MS[Math.min(sseReconnectAttempt, SSE_RECONNECT_DELAYS_MS.length - 1)]
        sseReconnectAttempt += 1
        sseReconnectTimer = window.setTimeout(() => {
          sseReconnectTimer = null
          if (loadEpoch !== connectEpoch) return
          const curPid = get().projectId
          if (curPid === targetProjectId) openSse(targetProjectId)
        }, delayMs)
      }
    }

    openSse(projectId)
  },

  disconnectSse: () => {
    // 卸载/切项目前先同步触发一次未落盘的 420ms 防抖快照 flush，防止最后一次编辑静默丢失
    const pid = get().projectId
    const hasPendingSave = saveTimer != null || saveQueued
    if (pid != null && hasPendingSave) {
      void get().persistGraph({ immediate: true })
    } else {
      cancelPendingSave()
    }
    flushCanvasCoverCapture(pid)
    // 递增 loadEpoch 令在途 GET /workflow 返回后自动丢弃，彻底杜绝卸载后幽灵 EventSource 与进度定时器泄漏
    loadEpoch += 1
    detachRemoteSyncListeners()
    stopAllProgressTimers()
    closeSseConnection()
    sseReconnectAttempt = 0
    set({ sseConnected: false, graphLoadedForProjectId: null })
  },

  loadVersions: async () => {
    const pid = get().projectId
    if (!pid) return []
    try {
      const list = await api<FlowVersionSummary[]>(
        `/api/workshop/projects/${pid}/workspace/workflow/versions`,
      )
      const arr = Array.isArray(list) ? list : []
      set({ versions: arr })
      return arr
    } catch {
      return []
    }
  },

  createSnapshot: async (label, triggerType = 'MANUAL') => {
    const pid = get().projectId
    if (!pid) return null
    await get().persistGraph({ immediate: true })
    try {
      const created = await api<FlowVersionSummary>(
        `/api/workshop/projects/${pid}/workspace/workflow/versions`,
        {
          method: 'POST',
          body: JSON.stringify({ label: label || '手动快照', triggerType }),
        },
      )
      await get().loadVersions()
      useCanvasUiStore.getState().showToast(`已创建版本快照：${created.label}`)
      return created
    } catch (e: any) {
      useCanvasUiStore.getState().showToast(e?.message || '创建快照失败')
      return null
    }
  },

  restoreVersion: async (versionId) => {
    const pid = get().projectId
    if (!pid) return false
    try {
      await api(`/api/workshop/projects/${pid}/workspace/workflow/versions/${versionId}/restore`, {
        method: 'POST',
      })
      await get().loadGraph(pid, useCanvasVaultStore.getState().materials)
      useCanvasUiStore.getState().showToast('已恢复历史快照（原画布已自动备份）')
      return true
    } catch (e: any) {
      useCanvasUiStore.getState().showToast(e?.message || '恢复快照失败')
      return false
    }
  },

  setCam: (cam, persist = false) => {
    set({ cam })
    if (persist) void get().persistGraph()
  },

  requestCamera: (req) =>
    set((s) => {
      if (
        req.kind === 'follow_group_bottom' &&
        s.cameraRequestSeq > lastConsumedCameraSeq &&
        s.cameraRequest &&
        s.cameraRequest.kind !== 'follow_group_bottom'
      ) {
        return s
      }
      return { cameraRequestSeq: s.cameraRequestSeq + 1, cameraRequest: req }
    }),

  triggerFramedPulse: (kind, ids) => {
    const seq = Date.now()
    set({ framedPulse: { kind, ids, seq } })
    window.setTimeout(() => {
      if (get().framedPulse?.seq === seq) set({ framedPulse: null })
    }, 580)
  },

  setSelectedIds: (ids) => {
    const uniq = Array.from(new Set(ids))
    set((s) => ({
      selectedIds: uniq,
      selectedAnnotationId: uniq.length > 0 ? null : s.selectedAnnotationId,
    }))
  },

  toggleSelectId: (id) =>
    set((s) => ({
      selectedIds: s.selectedIds.includes(id)
        ? s.selectedIds.filter((x) => x !== id)
        : [...s.selectedIds, id],
    })),

  setExpandedIds: (ids) => set({ expandedIds: Array.from(new Set(ids)) }),

  toggleExpandedId: (id) =>
    set((s) => ({
      expandedIds: s.expandedIds.includes(id)
        ? s.expandedIds.filter((x) => x !== id)
        : [...s.expandedIds, id],
    })),

  setInputPanelOpen: (nodeId, open) =>
    set((s) => ({ inputPanelOpen: { ...s.inputPanelOpen, [nodeId]: open } })),

  pushUndo: () => {
    if (inTxDepth > 0) return
    const s = get()
    const snap: GraphUndoSnapshot = {
      nodes: structuredClone(s.nodes),
      edges: structuredClone(s.edges),
      groups: structuredClone(s.groups),
      annotations: structuredClone(s.annotations),
    }
    set({
      undoStack: [...s.undoStack.slice(-(MAX_UNDO - 1)), snap],
      redoStack: [],
      undoEpoch: s.undoEpoch + 1,
    })
  },

  undo: () => {
    const s = get()
    if (!s.undoStack.length) {
      useCanvasUiStore.getState().showToast('没有可撤销的操作')
      return
    }
    const prev = s.undoStack[s.undoStack.length - 1]
    const curSnap: GraphUndoSnapshot = {
      nodes: structuredClone(s.nodes),
      edges: structuredClone(s.edges),
      groups: structuredClone(s.groups),
      annotations: structuredClone(s.annotations),
    }
    const nextNodes = mergePreservingNodeArtifacts(prev.nodes, s.nodes)
    const liveNodeIds = new Set(nextNodes.map((n) => n.id))
    const liveGroupIds = new Set(prev.groups.map((g) => g.id))
    const nextCollapsed: Record<string, boolean> = {}
    for (const [gid, v] of Object.entries(s.collapsedGroups)) {
      if (v && liveGroupIds.has(gid)) nextCollapsed[gid] = true
    }
    const nextInputPanel: Record<string, boolean> = {}
    for (const [nid, v] of Object.entries(s.inputPanelOpen)) {
      if (v && liveNodeIds.has(nid)) nextInputPanel[nid] = true
    }
    set({
      nodes: nextNodes,
      edges: prev.edges,
      groups: prev.groups,
      annotations: prev.annotations || [],
      selectedIds: s.selectedIds.filter((id) => liveNodeIds.has(id)),
      expandedIds: s.expandedIds.filter((id) => liveNodeIds.has(id)),
      collapsedGroups: nextCollapsed,
      inputPanelOpen: nextInputPanel,
      selectedAnnotationId: null,
      undoStack: s.undoStack.slice(0, -1),
      redoStack: [...s.redoStack.slice(-(MAX_UNDO - 1)), curSnap],
      undoEpoch: s.undoEpoch + 1,
    })
    void get().persistGraph()
  },

  redo: () => {
    const s = get()
    if (!s.redoStack.length) {
      useCanvasUiStore.getState().showToast('没有可重做的操作')
      return
    }
    const next = s.redoStack[s.redoStack.length - 1]
    const curSnap: GraphUndoSnapshot = {
      nodes: structuredClone(s.nodes),
      edges: structuredClone(s.edges),
      groups: structuredClone(s.groups),
      annotations: structuredClone(s.annotations),
    }
    const nextNodes = mergePreservingNodeArtifacts(next.nodes, s.nodes)
    const liveNodeIds = new Set(nextNodes.map((n) => n.id))
    const liveGroupIds = new Set(next.groups.map((g) => g.id))
    const nextCollapsed: Record<string, boolean> = {}
    for (const [gid, v] of Object.entries(s.collapsedGroups)) {
      if (v && liveGroupIds.has(gid)) nextCollapsed[gid] = true
    }
    const nextInputPanel: Record<string, boolean> = {}
    for (const [nid, v] of Object.entries(s.inputPanelOpen)) {
      if (v && liveNodeIds.has(nid)) nextInputPanel[nid] = true
    }
    set({
      nodes: nextNodes,
      edges: next.edges,
      groups: next.groups,
      annotations: next.annotations || [],
      selectedIds: s.selectedIds.filter((id) => liveNodeIds.has(id)),
      expandedIds: s.expandedIds.filter((id) => liveNodeIds.has(id)),
      collapsedGroups: nextCollapsed,
      inputPanelOpen: nextInputPanel,
      selectedAnnotationId: null,
      redoStack: s.redoStack.slice(0, -1),
      undoStack: [...s.undoStack.slice(-(MAX_UNDO - 1)), curSnap],
      undoEpoch: s.undoEpoch + 1,
    })
    void get().persistGraph()
  },

  runTransaction: (fn, opts) => {
    const outer = inTxDepth === 0
    if (outer && !opts?.skipUndo) get().pushUndo()
    inTxDepth += 1
    try {
      fn()
    } finally {
      inTxDepth = Math.max(0, inTxDepth - 1)
      if (inTxDepth === 0) {
        if (txDirty) {
          txDirty = false
          void get().persistGraph()
        }
        if (opts?.toast) useCanvasUiStore.getState().showToast(opts.toast)
      }
    }
  },

  addSourceFromMaterial: (mat, pos, opts) => {
    if (!opts?.skipUndo) get().pushUndo()
    const s = get()
    const kind = getNodeModality(mat)
    const take = getPrimaryTake(mat)
    const id = `${kind === 'DOCUMENT' ? 'txt' : 'src'}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
    const fullMarkdown =
      kind === 'DOCUMENT'
        ? String(typeof mat.content?.markdown === 'string' ? mat.content.markdown : mat.description || '')
        : undefined
    const box = kind === 'DOCUMENT' ? computeSmartTextCardSize(fullMarkdown || '') : { w: 380, h: 214 }
    const placed = findFreeFlowPosition(s.nodes, pos || { x: 180, y: 180 }, box, 42, s.expandedIds, collectStoreExtraObstacles(s))
    const node: FlowCanvasNode = {
      id,
      type: 'source',
      materialNodeId: mat.id,
      vaultNodeId: mat.id,
      title: mat.title,
      kind,
      color: MODALITY_COLOR[kind] || '#ffffff',
      inColor: MODALITY_COLOR[kind] || '#ffffff',
      x: Math.round(placed.x),
      y: Math.round(placed.y),
      w: box.w,
      status: 'done',
      outputUrl: take?.url || '',
      outputFileRef: take?.fileRef || '',
      outputUpdatedAt: Date.now(),
      content: fullMarkdown,
      excerpt: fullMarkdown != null ? fullMarkdown.slice(0, 220) : undefined,
      savedInLib: true,
    }
    set((cur) => ({ nodes: [...cur.nodes, node], selectedIds: [id] }))
    void get().persistGraph()
    return id
  },

  addSourceFromLibraryAsset: (asset, pos, opts) => {
    if (!opts?.skipUndo) get().pushUndo()
    const s = get()
    const fileRef = (asset.fileRef || '').trim()
    const kind: ModalityKind = isAudioAsset(asset) ? 'AUDIO' : isVideoAsset(asset) ? 'VIDEO' : 'IMAGE'
    const url = resolvePersonalFileUrl(fileRef)
    const id = `src_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
    const box = { w: 380, h: 214 }
    const defaultPrefer = {
      x: Math.round((-s.cam.x + 260) / Math.max(0.25, s.cam.scale)),
      y: Math.round((-s.cam.y + 180) / Math.max(0.25, s.cam.scale)),
    }
    const placed = findFreeFlowPosition(s.nodes, pos || defaultPrefer, box, 42, s.expandedIds, collectStoreExtraObstacles(s))
    const node: FlowCanvasNode = {
      id,
      type: 'source',
      materialNodeId: null,
      vaultNodeId: null,
      libraryAssetId: asset.id,
      title: (asset.name || '').trim() || '常驻资产',
      kind,
      color: MODALITY_COLOR[kind] || '#ffffff',
      inColor: MODALITY_COLOR[kind] || '#ffffff',
      x: Math.round(placed.x),
      y: Math.round(placed.y),
      w: box.w,
      status: 'done',
      outputUrl: url,
      outputFileRef: fileRef,
      outputUpdatedAt: Date.now(),
      savedInLib: false,
    }
    set((cur) => ({ nodes: [...cur.nodes, node], selectedIds: [id] }))
    void get().persistGraph()
    return id
  },

  addEphemeralSourceNode: ({ title, kind, fileRef, url, pos, skipUndo }) => {
    if (!skipUndo) get().pushUndo()
    const s = get()
    const id = `src_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
    const box = { w: 380, h: 214 }
    const placed = findFreeFlowPosition(s.nodes, pos || { x: 180, y: 180 }, box, 42, s.expandedIds, collectStoreExtraObstacles(s))
    const node: FlowCanvasNode = {
      id,
      type: 'source',
      materialNodeId: null,
      vaultNodeId: null,
      title: title || '本地素材',
      kind,
      color: MODALITY_COLOR[kind] || '#ffffff',
      inColor: MODALITY_COLOR[kind] || '#ffffff',
      x: Math.round(placed.x),
      y: Math.round(placed.y),
      w: box.w,
      status: 'done',
      outputUrl: url,
      outputFileRef: fileRef,
      outputUpdatedAt: Date.now(),
      savedInLib: false,
    }
    set((cur) => ({ nodes: [...cur.nodes, node], selectedIds: [id] }))
    void get().persistGraph()
    return id
  },

  addTextNode: ({ title, content, caption, docKind, tableData, pos, exactPos, draft, skipUndo }) => {
    if (!skipUndo) get().pushUndo()
    const s = get()
    const clean = (content || '').trim()
    const parsedTable = docKind === 'doc' ? null : tableData || tryParseMarkdownTableData(clean)
    const effectiveKind: 'doc' | 'table' = docKind || (parsedTable ? 'table' : 'doc')
    const effectiveTable = effectiveKind === 'table' ? (parsedTable || createDefaultTableData()) : undefined
    const effectiveContent = effectiveKind === 'table' && effectiveTable ? tableDataToMarkdown(effectiveTable) : clean
    const firstLine =
      effectiveContent.split(/\r?\n/).find((l) => l.trim().length > 0)?.replace(/^#+\s*/, '').trim() ||
      (effectiveKind === 'table' ? '表格' : '文档')
    const autoTitle =
      (title || '').trim() ||
      (effectiveKind === 'table' ? '表格' : firstLine.length > 18 ? `${firstLine.slice(0, 18)}…` : firstLine)
    const id = `${effectiveKind === 'table' ? 'tbl' : 'txt'}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
    const smart =
      effectiveKind === 'table' && effectiveTable
        ? { w: effectiveTable.headers.length >= 5 ? 720 : 620, h: Math.min(getMaxAutoTextCardHeight(), Math.max(200, 96 + (effectiveTable.rows.length + 1) * 40)) }
        : estimateTextCardSize(effectiveContent)
    const box = { w: smart.w, h: smart.h + (caption?.trim() ? 26 : 0) }
    const placed =
      exactPos && pos
        ? { x: Math.round(pos.x), y: Math.round(pos.y) }
        : findFreeFlowPosition(s.nodes, pos || { x: 180, y: 180 }, box, 42, s.expandedIds, collectStoreExtraObstacles(s))
    const node: FlowCanvasNode = {
      id,
      type: 'source',
      materialNodeId: null,
      vaultNodeId: null,
      title: autoTitle,
      kind: 'DOCUMENT',
      docKind: effectiveKind,
      ...(effectiveTable ? { tableData: effectiveTable } : {}),
      color: '#ffffff',
      inColor: '#ffffff',
      x: Math.round(placed.x),
      y: Math.round(placed.y),
      w: smart.w,
      status: 'done',
      content: effectiveContent,
      caption: caption?.trim() || undefined,
      excerpt: effectiveContent.slice(0, 220),
      outputUpdatedAt: Date.now(),
      savedInLib: false,
      draft: Boolean(draft),
    }
    set((cur) => ({ nodes: [...cur.nodes, node], selectedIds: [id], selectedAnnotationId: null }))
    void get().persistGraph()
    return id
  },

  addTableNode: (opts) => {
    const data = opts?.tableData || createDefaultTableData()
    return get().addTextNode({
      title: opts?.title || '表格',
      content: tableDataToMarkdown(data),
      docKind: 'table',
      tableData: data,
      pos: opts?.pos,
      draft: opts?.draft,
      skipUndo: opts?.skipUndo,
    })
  },

  updateTableData: (nodeId, tableData, opts) => {
    if (!opts?.skipUndo) get().pushUndo()
    const md = tableDataToMarkdown(tableData)
    set((cur) => ({
      nodes: cur.nodes.map((n) =>
        n.id === nodeId
          ? {
              ...n,
              docKind: 'table',
              tableData,
              content: md,
              excerpt: md.slice(0, 220),
              outputUpdatedAt: Date.now(),
            }
          : n,
      ),
    }))
    void get().persistGraph()
  },

  createDraftBoardOnCanvas: ({
    groupLabel,
    targetGroupId = null,
    hint = 'draft',
    draftItems = [],
    scaffoldItems = [],
    resolveSourceId,
    preferPos,
    suppressCamera = false,
    skipUndo = false,
  }) => {
    const s = get()
    const cappedScaffold = scaffoldItems.slice(0, 20)
    const totalCount = draftItems.length + cappedScaffold.length
    if (totalCount === 0) return { nodeIds: [], groupId: null }

    const vw = typeof window !== 'undefined' ? window.innerWidth : 1440
    const vh = typeof window !== 'undefined' ? window.innerHeight : 900
    // 若并入已有分组，优先落在该组右侧就近空位；若指定 preferPos（如后台幽灵占位坐标），原地落位；否则落在当前视野右侧就近空地
    const targetGrp = targetGroupId ? s.groups.find((g) => g.id === targetGroupId) : null
    const grpMembers = targetGrp
      ? targetGrp.nodeIds.map((id) => s.nodes.find((n) => n.id === id)).filter((n): n is FlowCanvasNode => Boolean(n))
      : []
    const prefer = preferPos
      ? preferPos
      : grpMembers.length
        ? {
            x: Math.round(Math.max(...grpMembers.map((m) => m.x + estimateFlowNodeBox(m).w)) + 48),
            y: Math.round(Math.min(...grpMembers.map((m) => m.y))),
          }
        : {
            x: Math.round((-s.cam.x + vw * 0.55) / Math.max(0.25, s.cam.scale)),
            y: Math.round((-s.cam.y + vh * 0.22) / Math.max(0.25, s.cam.scale)),
          }

    // 灵感草稿画幅自适应分群排版（左竖图 9:16/3:4、右横图 16:9/4:3/1:1，按每张真实等视觉面积宽高防重叠）
    const isPureInspiration = draftItems.length > 0 && cappedScaffold.length === 0 && hint === 'inspiration'
    let positions: Array<{ x: number; y: number }>
    if (isPureInspiration) {
      const itemBoxes = draftItems.map((raw) => {
        const est = estimateFlowNodeBox(raw)
        const w = raw.w || est.w
        const h = est.h
        return { w, h, isPortrait: w / Math.max(1, h) < 0.92 }
      })
      const portraitIdxs: number[] = []
      const landscapeIdxs: number[] = []
      itemBoxes.forEach((b, idx) => {
        if (b.isPortrait) portraitIdxs.push(idx)
        else landscapeIdxs.push(idx)
      })
      const gapX = 32
      const gapY = 52
      const localCoords: Array<{ x: number; y: number }> = new Array(draftItems.length)
      let totalW = 0
      let totalH = 0

      const placeCluster = (idxs: number[], startX: number, maxCols: number): { w: number; h: number } => {
        if (!idxs.length) return { w: 0, h: 0 }
        const cols = Math.min(maxCols, idxs.length)
        let curY = 0
        let maxW = 0
        for (let i = 0; i < idxs.length; i += cols) {
          const row = idxs.slice(i, i + cols)
          let curX = startX
          let rowH = 0
          for (const idx of row) {
            localCoords[idx] = { x: Math.round(curX), y: Math.round(curY) }
            curX += itemBoxes[idx].w + gapX
            rowH = Math.max(rowH, itemBoxes[idx].h)
          }
          maxW = Math.max(maxW, Math.max(0, curX - startX - gapX))
          curY += rowH + gapY
        }
        return { w: maxW, h: Math.max(0, curY - gapY) }
      }

      if (portraitIdxs.length > 0 && landscapeIdxs.length > 0) {
        const pCols = portraitIdxs.length <= 2 ? portraitIdxs.length : 2
        const lCols = landscapeIdxs.length <= 2 ? landscapeIdxs.length : 2
        const pSize = placeCluster(portraitIdxs, 0, pCols)
        const lStartX = pSize.w + 56
        const lSize = placeCluster(landscapeIdxs, lStartX, lCols)
        totalW = lStartX + lSize.w
        totalH = Math.max(pSize.h, lSize.h)
      } else {
        const allIdxs = draftItems.map((_, idx) => idx)
        const maxCols = draftItems.length <= 3 ? draftItems.length : 3
        const sz = placeCluster(allIdxs, 0, maxCols)
        totalW = sz.w
        totalH = sz.h
      }

      // 避开现有节点、完整分组托盘框与独立标注，杜绝独立灵感区砸在已有故事板头顶或边线上
      const virtualObstacles: FlowCanvasNode[] = [...s.nodes]
      for (const grp of s.groups) {
        if (s.collapsedGroups[grp.id]) continue
        const gr = computeGroupFrameRect(getGroupMemberIds(grp), s.nodes, s.expandedIds, s.annotations)
        if (gr) {
          virtualObstacles.push({
            id: `__obs_${grp.id}`,
            type: 'source',
            materialNodeId: null,
            vaultNodeId: null,
            title: '',
            kind: 'IMAGE',
            color: '#fff',
            inColor: '#fff',
            x: gr.x,
            y: gr.y,
            w: gr.w,
            h: gr.h,
            status: 'done',
            savedInLib: false,
          })
        }
      }
      const [anchor] = findFreeFlowBatchPositions(
        virtualObstacles,
        1,
        { w: Math.max(320, totalW), h: Math.max(240, totalH) },
        { cols: 1, gapX: 56, gapY: 64, prefer, expandedIds: s.expandedIds },
      )
      const ox = Math.round((anchor || prefer).x)
      const oy = Math.round((anchor || prefer).y)
      positions = localCoords.map((pt) => ({ x: ox + pt.x, y: oy + pt.y }))
    } else {
      // 分镜骨架优先按清晰横向行流排列（最多 4 列），确保视觉左→右、上→下与镜号完全一致
      const cols =
        cappedScaffold.length > 0
          ? Math.min(4, totalCount)
          : totalCount <= 2
            ? totalCount
            : totalCount <= 4
              ? 2
              : 3
      const boxSize = cappedScaffold.length > 0 ? { w: 412, h: 300 } : { w: 360, h: 240 }
      positions = findFreeFlowBatchPositions(s.nodes, totalCount, boxSize, {
        cols,
        gapX: 48,
        gapY: 88,
        prefer,
        expandedIds: s.expandedIds,
        extraObstacles: collectStoreExtraObstacles(s),
      })
    }

    const batchId = `draft_${Date.now()}`
    const createdIds: string[] = []
    let grpId: string | null = targetGrp ? targetGrp.id : null

    const resolveBatchSrc = (rawRef: string): string | null => {
      const mNew = rawRef.trim().match(/^\$NEW_(\d+)$/i)
      if (mNew) {
        const idx = Number(mNew[1]) - 1
        return createdIds[idx] || null
      }
      return resolveSourceId ? resolveSourceId(rawRef) : null
    }

    get().runTransaction(() => {
      let posIdx = 0
      for (const raw of draftItems) {
        const pos = positions[posIdx++] || prefer
        const isDoc = raw.kind === 'DOCUMENT'
        const nid = `${isDoc ? 'txt' : 'insp'}_${Date.now()}_${posIdx}_${Math.random().toString(36).slice(2, 5)}`
        const node: FlowCanvasNode = {
          ...structuredClone(raw),
          id: nid,
          x: Math.round(pos.x),
          y: Math.round(pos.y),
          w: isDoc ? 356 : raw.w || 356,
          draft: true,
          savedInLib: false,
          outputUpdatedAt: Date.now(),
          agentMeta: { ...(raw.agentMeta || {}), batchId, hint },
        }
        set((cur) => ({ nodes: [...cur.nodes, node] }))
        createdIds.push(nid)
      }

      for (const item of cappedScaffold) {
        const pos = positions[posIdx++] || prefer
        const tid = item.toolId || 'image.generate'
        if (tid === 'text.note') {
          const id = get().addTextNode({
            title: item.label,
            content: item.content || item.prompt || '',
            pos,
            draft: true,
          })
          createdIds.push(id)
        } else {
          const toolDef = findToolById(tid) || findToolById('image.generate')
          if (!toolDef) continue
          const id = get().addToolNode(toolDef, {
            pos,
            label: item.label,
            model: item.model,
            subTool: item.subTool,
            prompt: item.prompt,
            ratio: item.ratio,
            durationSec: item.durationSec,
            openPanel: false,
          })
          set((cur) => ({
            nodes: cur.nodes.map((n) =>
              n.id === id ? { ...n, draft: true, agentMeta: { batchId, hint } } : n,
            ),
          }))
          createdIds.push(id)
          if (Array.isArray(item.inputs) && item.inputs.length) {
            for (const inp of item.inputs) {
              const srcId = resolveBatchSrc(inp.source)
              if (srcId) get().connectEdge(srcId, id, inp.slot)
            }
          } else if (Array.isArray(item.sources)) {
            for (const rawSrc of item.sources) {
              const srcId = resolveBatchSrc(rawSrc)
              if (srcId) get().connectEdge(srcId, id)
            }
          }
        }
      }

      if (targetGrp && createdIds.length > 0) {
        for (const cid of createdIds) {
          get().moveNodeToGroup(cid, targetGrp.id)
        }
      } else if (createdIds.length >= 2 && hint !== 'inspiration' && hint !== 'swatch') {
        grpId = get().createGroup(createdIds, groupLabel, {
          skipUndo: true,
          agentMeta: { batchId, hint },
        })
      }
    }, { skipUndo })

    if (!suppressCamera) {
      set({ selectedIds: createdIds })

      window.requestAnimationFrame(() =>
        window.requestAnimationFrame(() => {
          if (grpId) get().requestCamera({ kind: 'focus_group', groupId: grpId, gentle: true })
          else if (createdIds.length) get().requestCamera({ kind: 'focus', nodeIds: createdIds, gentle: true })
        }),
      )
    }
    return { nodeIds: createdIds, groupId: grpId }
  },

  addInspirationNode: (card, pos) => {
    const s = get()
    const id = `insp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
    const box = { w: 340, h: 192 }
    const placed = findFreeFlowPosition(s.nodes, pos || { x: 180, y: 160 }, box, 36, s.expandedIds, collectStoreExtraObstacles(s))
    const node: FlowCanvasNode = {
      id,
      type: 'source',
      materialNodeId: null,
      vaultNodeId: null,
      title: card.title,
      kind: 'IMAGE',
      color: '#ffffff',
      inColor: '#ffffff',
      x: Math.round(placed.x),
      y: Math.round(placed.y),
      w: box.w,
      status: 'done',
      outputUrl: card.url,
      outputFileRef: '',
      outputUpdatedAt: Date.now(),
      excerpt: card.promptHint,
      savedInLib: false,
      draft: true,
      agentMeta: {
        batchId: card.batchId,
        hint: card.styleTag ? `inspiration:${card.styleTag}` : 'inspiration',
      },
      inspirationStyleTag: card.styleTag,
    }
    set((cur) => ({ nodes: [...cur.nodes, node] }))
    void get().persistGraph()
    return id
  },

  clearInspirationNodes: (keepIds = [], opts) => {
    const s = get()
    const keepSet = new Set(keepIds)
    const wired = new Set<string>()
    for (const e of s.edges) {
      wired.add(e.from)
      wired.add(e.to)
    }
    const removed = s.nodes
      .filter(
        (n) =>
          n.draft &&
          (n.agentMeta?.hint?.startsWith('inspiration') || n.isInspiration) &&
          !keepSet.has(n.id) &&
          !wired.has(n.id),
      )
      .map((n) => n.id)
    if (!removed.length) return []
    const rmSet = new Set(removed)
    if (!opts?.skipUndo) get().pushUndo()
    set((cur) => {
      const nextNodes = cur.nodes.filter((n) => !rmSet.has(n.id))
      const nextGroups = pruneGroupsToLiveMembers(cur.groups, nextNodes, cur.annotations)
      return {
        nodes: nextNodes,
        groups: nextGroups,
        collapsedGroups: pruneCollapsedGroups(cur.collapsedGroups, nextGroups),
        selectedIds: cur.selectedIds.filter((id) => !rmSet.has(id)),
      }
    })
    void get().persistGraph()
    return removed
  },

  addWebcamVideoNode: ({ title, fileRef, url }, targetShotNodeId) => {
    get().pushUndo()
    const s = get()
    const target = targetShotNodeId ? s.nodes.find((n) => n.id === targetShotNodeId) : null
    const id = `cam_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
    const box = { w: 348, h: 196 }
    const prefer = target
      ? { x: Math.max(40, target.x - box.w - 96), y: target.y + 40 }
      : { x: 180, y: 200 }
    const placed = findFreeFlowPosition(s.nodes, prefer, box, 36, s.expandedIds, collectStoreExtraObstacles(s))
    const node: FlowCanvasNode = {
      id,
      type: 'source',
      materialNodeId: null,
      vaultNodeId: null,
      title: title || '录制动作视频',
      kind: 'VIDEO',
      color: '#ffffff',
      inColor: '#ffffff',
      x: Math.round(placed.x),
      y: Math.round(placed.y),
      w: box.w,
      status: 'done',
      outputFileRef: fileRef,
      outputUrl: url,
      outputUpdatedAt: Date.now(),
      savedInLib: false,
      draft: !target,
      agentMeta: { hint: 'webcam' },
    }
    set((cur) => ({ nodes: [...cur.nodes, node], selectedIds: [id] }))

    // 若指定了原分镜目标：自动用纯白光学连线接入 refVideo，并把标记时间区间注入提示词
    if (target) {
      let dstId = target.id
      if (target.type !== 'tool') {
        const vidTool = findToolById('video.generate')
        if (vidTool) {
          const markPrefix =
            target.markInSec != null && target.markOutSec != null
              ? `锁定原分镜视频 0–${target.markInSec.toFixed(1)}s 画面不变，仅重绘 [${target.markInSec.toFixed(1)}s–${target.markOutSec.toFixed(1)}s] 区间内动作，直接复刻 @${node.title} 的肢体与节奏。`
              : `基于 @${target.title} 与 @${node.title} 的动作参考进行视频编辑重绘。`
          dstId = get().addToolNode(vidTool, {
            sourceNodeId: target.id,
            pos: { x: target.x + 480, y: target.y },
            label: `${target.title}（动作重绘）`,
            model: 'doubao-seedance-2-5-260628',
            prompt: markPrefix,
            openPanel: true,
          })
          get().bindSlotSource(dstId, 'refVideo', target.id)
        }
      } else {
        const markHint =
          target.markInSec != null && target.markOutSec != null
            ? `仅重绘 [${target.markInSec.toFixed(1)}s–${target.markOutSec.toFixed(1)}s] 区间动作，复刻 @${node.title} 动作节奏。`
            : `复刻 @${node.title} 动作节奏。`
        const curPrompt = target.params?.prompt || ''
        if (!curPrompt.includes(node.title)) {
          get().updateNodeParams(
            dstId,
            { prompt: curPrompt ? `${curPrompt} ${markHint}` : markHint },
            { skipUndo: true },
          )
        }
      }
      get().bindSlotSource(dstId, 'refVideo', id)
      set((cur) => ({
        inputPanelOpen: { ...cur.inputPanelOpen, [dstId]: true },
        expandedIds: Array.from(new Set([...cur.expandedIds, dstId])),
      }))
      get().requestCamera({ kind: 'focus', nodeIds: [id, dstId] })
    } else {
      get().requestCamera({ kind: 'focus', nodeIds: [id] })
    }
    void get().persistGraph()
    return id
  },

  addToolNode: (tool, opts) => {
    if (!opts?.skipUndo) get().pushUndo()
    const s = get()
    const src = opts?.sourceNodeId ? s.nodes.find((n) => n.id === opts.sourceNodeId) : null
    const id = `tool_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
    const pStore = usePersonalizationStore.getState()
    const profile = pStore.profile
    const useProfileDefaults = Boolean(profile?.enabled) && !pStore.isProjectMuted(s.projectId)
    let seedModel = opts?.model
    let seedCost: number | undefined
    if (!seedModel && useProfileDefaults && !isProcessTool(tool.id)) {
      const prefModel =
        tool.id === 'image.generate'
          ? profile?.preferredImageModel
          : tool.id === 'video.generate'
            ? profile?.preferredVideoModel
            : null
      if (prefModel) {
        const catItem = findModelCatalogItem(prefModel)
        if (catItem && catItem.toolIds.includes(tool.id)) {
          seedModel = catItem.id
          seedCost = catItem.cost
        }
      }
    }
    const params = defaultNodeParams(tool, { model: seedModel, cost: seedCost })
    if (opts?.prompt) params.prompt = opts.prompt
    const cleanRatio = typeof opts?.ratio === 'string' ? opts.ratio.trim() : ''
    const cleanScale = typeof opts?.scale === 'string' ? opts.scale.trim() : ''
    const inheritedSourceRatio = (() => {
      if (!src || (src.kind !== 'IMAGE' && src.kind !== 'VIDEO')) return ''
      const paramRatio = typeof src.params?.ratio === 'string' ? src.params.ratio.trim() : ''
      if (paramRatio && paramRatio.toLowerCase() !== 'auto') return paramRatio
      if (typeof document === 'undefined') return ''
      const nodeEl = document.getElementById(`fcnode_${src.id}`)
      const imgEl = nodeEl?.querySelector<HTMLImageElement>('img')
      const vidEl = nodeEl?.querySelector<HTMLVideoElement>('video')
      const vpEl = nodeEl?.querySelector<HTMLElement>('.fc-viewport')
      let natRatio = 0
      if (imgEl && imgEl.naturalWidth > 0 && imgEl.naturalHeight > 0) {
        natRatio = imgEl.naturalWidth / imgEl.naturalHeight
      } else if (vidEl && vidEl.videoWidth > 0 && vidEl.videoHeight > 0) {
        natRatio = vidEl.videoWidth / vidEl.videoHeight
      } else if (vpEl && vpEl.offsetWidth > 0 && vpEl.offsetHeight > 0) {
        natRatio = vpEl.offsetWidth / vpEl.offsetHeight
      }
      if (!(natRatio > 0.1 && Number.isFinite(natRatio))) return ''
      const candidates = MEDIA_RATIOS.filter((r) => r.value !== 'auto')
      let best = candidates[0]
      let bestDiff = Infinity
      for (const c of candidates) {
        const diff = Math.abs(Math.log(natRatio / (c.w / c.h)))
        if (diff < bestDiff) {
          bestDiff = diff
          best = c
        }
      }
      return best ? best.value : ''
    })()
    if (cleanRatio) {
      params.ratio = cleanRatio
    } else if (inheritedSourceRatio && (tool.kind === 'IMAGE' || tool.kind === 'VIDEO')) {
      params.ratio = inheritedSourceRatio
    } else if (
      useProfileDefaults &&
      profile?.preferredAspectRatio &&
      (tool.kind === 'IMAGE' || tool.kind === 'VIDEO')
    ) {
      params.ratio = profile.preferredAspectRatio
    }
    if (opts?.resolution) params.resolution = opts.resolution
    if (opts?.durationSec != null) {
      params.durationSec = opts.durationSec
    } else if (
      useProfileDefaults &&
      tool.id === 'video.generate' &&
      profile?.preferredDurationSec != null &&
      profile.preferredDurationSec >= 4 &&
      profile.preferredDurationSec <= 10
    ) {
      params.durationSec = profile.preferredDurationSec
    }
    if (typeof opts?.audioOn === 'boolean') {
      params.audioOn = opts.audioOn
    }
    if (opts?.subTool && isProcessTool(tool.id)) {
      const sub = resolveProcessSubTool(tool.id, opts.subTool)
      if (sub) {
        params.extra = { ...(params.extra || {}), subTool: sub.id }
        params.model = opts?.model || sub.defaultModel
        params.cost = sub.cost
      }
    }
    const subDef = isProcessTool(tool.id)
      ? resolveProcessSubTool(tool.id, params.extra?.subTool)
      : null
    if (isProcessTool(tool.id) && subDef) {
      if (subDef.id === 'outpaint' && cleanRatio) {
        params.extra = { ...(params.extra || {}), outpaintRatio: cleanRatio }
      } else if (subDef.id === 'crop' && cleanRatio) {
        params.extra = { ...(params.extra || {}), cropRatio: cleanRatio }
      } else if (subDef.id === 'upscale' && cleanScale) {
        params.extra = { ...(params.extra || {}), scaleFactor: cleanScale }
      } else if (subDef.id === 'enhance' && cleanScale) {
        params.extra = { ...(params.extra || {}), vScale: cleanScale }
      }
    }
    const title = opts?.label?.trim() || subDef?.label || tool.label

    const draftBox = estimateNodeBox(
      {
        id: '',
        type: 'tool',
        toolId: tool.id,
        kind: tool.kind,
        title,
        color: MODALITY_COLOR[tool.kind] || '#ffffff',
        inColor: MODALITY_COLOR[tool.kind] || '#ffffff',
        x: 0,
        y: 0,
        caption: opts?.caption?.trim() || undefined,
        params,
      } as FlowCanvasNode,
      Boolean(opts?.openPanel),
    )
    const box = { w: draftBox.w, h: draftBox.h }
    const extraLeft = opts?.openPanel ? Math.max(0, draftBox.extraLeft) : 0
    const extraRight = opts?.openPanel ? Math.max(0, draftBox.extraRight) : 0
    const extraTop = opts?.openPanel ? Math.max(0, draftBox.extraTop) : 0
    const extraBottom = opts?.openPanel ? Math.max(0, draftBox.extraBottom) : 0
    const collisionBox = {
      w: box.w + extraLeft + extraRight,
      h: box.h + extraTop + extraBottom,
    }
    const prefer =
      opts?.pos ||
      (src
        ? { x: src.x + (src.w || 380) + 110, y: src.y }
        : { x: Math.round((-s.cam.x + 320) / Math.max(0.25, s.cam.scale)), y: Math.round((-s.cam.y + 180) / Math.max(0.25, s.cam.scale)) })
    const placed = findFreeFlowPosition(
      s.nodes,
      { x: prefer.x - extraLeft, y: prefer.y - extraTop },
      collisionBox,
      42,
      s.expandedIds,
    )

    const node: FlowCanvasNode = {
      id,
      type: 'tool',
      materialNodeId: null,
      title,
      caption: opts?.caption?.trim() || undefined,
      toolId: tool.id,
      kind: tool.kind,
      color: MODALITY_COLOR[tool.kind] || '#ffffff',
      inColor: src ? src.color : MODALITY_COLOR[tool.accepts[0] || tool.kind] || '#ffffff',
      spatial: Boolean(subDef?.spatial || tool.spatial),
      x: Math.round(placed.x + extraLeft),
      y: Math.round(placed.y + extraTop),
      w: box.w,
      status: 'idle',
      progress: 0,
      savedInLib: false,
      params,
    }

    set((cur) => ({
      nodes: [...cur.nodes, node],
      selectedIds: [id],
      expandedIds: opts?.openPanel ? Array.from(new Set([...cur.expandedIds, id])) : cur.expandedIds,
    }))
    let wired = false
    if (src) {
      wired = get().connectEdge(src.id, id, undefined, undefined, { skipUndo: true })
    }
    if (!wired) {
      void get().persistGraph()
    }
    return id
  },

  rebuildRecipeOnCanvas: (mat) => {
    const snap = getSingleRecipeSnapshot(mat)
    if (!snap) return null
    const tool = findToolById(snap.toolId)
    if (!tool) return null
    let createdToolId: string | null = null
    get().runTransaction(() => {
      const mats = useCanvasVaultStore.getState().materials
      const srcIds: string[] = []
      for (const inputMatId of snap.inputNodeIds || []) {
        const inputMat = mats.find((m) => m.id === inputMatId)
        if (!inputMat) continue
        const existing = get().nodes.find((n) => n.type === 'source' && n.materialNodeId === inputMatId)
        srcIds.push(existing ? existing.id : get().addSourceFromMaterial(inputMat))
      }
      createdToolId = get().addToolNode(tool, {
        sourceNodeId: srcIds[0] || null,
        label: `${mat.title}（配方重建）`,
        model: snap.model,
        prompt: snap.prompt,
        ratio: snap.ratio,
        resolution: snap.resolution,
        durationSec: snap.durationSec,
        openPanel: true,
      })
      for (let i = 1; i < srcIds.length; i++) {
        get().connectEdge(srcIds[i], createdToolId)
      }
    }, { toast: `已在画布重建配方：${mat.title}` })
    if (createdToolId) get().requestCamera({ kind: 'focus', nodeIds: [createdToolId] })
    return createdToolId
  },

  swapSourceMaterial: (nodeId, mat, opts) => {
    const s = get()
    const target = s.nodes.find((n) => n.id === nodeId)
    if (!target || target.type !== 'source') return false
    const matKind = getNodeModality(mat)
    if (target.kind !== matKind && !(target.kind === 'VIDEO' && matKind === 'EDIT')) {
      useCanvasUiStore.getState().showToast('跨模态素材不可直接替换该源节点')
      return false
    }
    const take = getPrimaryTake(mat)
    if (!opts?.skipUndo) get().pushUndo()
    set((cur) => {
      const updatedNode: FlowCanvasNode = {
        ...target,
        materialNodeId: mat.id,
        vaultNodeId: mat.id,
        title: mat.title,
        outputUrl: take?.url || '',
        outputFileRef: take?.fileRef || '',
        outputUpdatedAt: Date.now(),
        savedInLib: true,
        draft: false,
      }
      const replaced = cur.nodes.map((n) => (n.id === nodeId ? updatedNode : n))
      return { nodes: syncDownstreamPromptRefs(replaced, cur.edges, target, updatedNode) }
    })
    void get().persistGraph()
    useCanvasUiStore.getState().showToast(`已一键换料：${mat.title}`)
    return true
  },

  updateNode: (nodeId, patch, opts) => {
    if (!opts?.skipUndo) get().pushUndo()
    const bumpOutput =
      patch.content !== undefined || patch.outputUrl !== undefined || patch.outputFileRef !== undefined
    set((s) => {
      const oldNode = s.nodes.find((n) => n.id === nodeId)
      if (!oldNode) return s
      const syncedTableData =
        patch.content !== undefined &&
        patch.tableData === undefined &&
        (oldNode.docKind === 'table' || Boolean(oldNode.tableData))
          ? extractMarkdownTableData(patch.content)
          : null
      const nextNode: FlowCanvasNode = {
        ...oldNode,
        ...patch,
        ...(syncedTableData ? { tableData: syncedTableData, docKind: 'table' as const } : {}),
        ...(patch.content !== undefined ? { excerpt: patch.content.slice(0, 220), draft: false } : {}),
        ...(bumpOutput ? { outputUpdatedAt: Date.now() } : {}),
      }
      const mapped = s.nodes.map((n) => (n.id === nodeId ? nextNode : n))
      const synced =
        patch.title !== undefined
          ? syncDownstreamPromptRefs(mapped, s.edges, oldNode, nextNode)
          : mapped
      return { nodes: synced }
    })
    void get().persistGraph()
  },

  updateNodeParams: (nodeId, patch, opts) => {
    if (!opts?.skipUndo) get().pushUndo()
    set((s) => ({
      nodes: s.nodes.map((n) => {
        if (n.id !== nodeId || !n.params) return n
        let nextExtra = patch.extra !== undefined ? { ...patch.extra } : n.params.extra
        const cleanRatio = typeof patch.ratio === 'string' ? patch.ratio.trim() : ''
        if (cleanRatio && n.toolId === 'image.process') {
          const extraCopy: Record<string, unknown> = { ...(nextExtra || {}) }
          const subId =
            resolveProcessSubTool(n.toolId, extraCopy.subTool)?.id ||
            String(extraCopy.subTool || 'edit')
          if (subId === 'outpaint') {
            extraCopy.outpaintRatio = cleanRatio
            delete extraCopy.outpaintFrame
            if (patch.extra?.outpaintWidth === undefined) delete extraCopy.outpaintWidth
            if (patch.extra?.outpaintHeight === undefined) delete extraCopy.outpaintHeight
            nextExtra = extraCopy
          } else if (subId === 'crop') {
            extraCopy.cropRatio = cleanRatio
            delete extraCopy.cropRect
            nextExtra = extraCopy
          }
        }
        return {
          ...n,
          draft: false,
          params: {
            ...n.params,
            ...patch,
            ...(nextExtra !== undefined ? { extra: nextExtra } : {}),
          },
        }
      }),
    }))
    void get().persistGraph()
  },

  selectProcessSubTool: (nodeId, sub, opts) => {
    const target = get().nodes.find((n) => n.id === nodeId)
    if (!target || !target.params) return
    if (!opts?.skipUndo) get().pushUndo()
    set((s) => {
      const curNode = s.nodes.find((n) => n.id === nodeId)
      if (!curNode || !curNode.params) return s
      const keepCustomTitle = !isDefaultProcessTitle(curNode.title)
      const prevExtra = (curNode.params.extra || {}) as Record<string, unknown>
      const nextExtra: Record<string, unknown> = { ...prevExtra, subTool: sub.id }
      if (sub.id !== 'edit') {
        delete nextExtra.annotatedFileRef
      }
      const cleanRatio = typeof curNode.params.ratio === 'string' ? curNode.params.ratio.trim() : ''
      if (cleanRatio) {
        if (sub.id === 'outpaint' && !nextExtra.outpaintRatio) {
          nextExtra.outpaintRatio = cleanRatio
        } else if (sub.id === 'crop' && !nextExtra.cropRatio) {
          nextExtra.cropRatio = cleanRatio
        }
      }

      const probeNode: FlowCanvasNode = {
        ...curNode,
        title: keepCustomTitle ? curNode.title : sub.label,
        spatial: Boolean(sub.spatial),
        params: {
          ...curNode.params,
          model: sub.defaultModel,
          cost: sub.cost,
          extra: nextExtra,
        },
      }
      const validSlotKeys = new Set(
        getFlowToolInputParams(probeNode)
          .filter((p) => !p.action)
          .map((p) => p.key),
      )

      const oldInputs = curNode.params.inputs || {}
      const nextInputs: Record<string, string[]> = {}
      const keptBoundSrcIds = new Set<string>()
      const droppedBoundSrcIds = new Set<string>()
      for (const [k, vals] of Object.entries(oldInputs)) {
        const ids = inputBindingIds(vals)
        if (validSlotKeys.has(k)) {
          if (ids.length) {
            nextInputs[k] = ids
            ids.forEach((id) => keptBoundSrcIds.add(id))
          }
        } else {
          ids.forEach((id) => droppedBoundSrcIds.add(id))
        }
      }

      const updatedNode: FlowCanvasNode = {
        ...probeNode,
        params: {
          ...probeNode.params!,
          inputs: nextInputs,
        },
      }

      const incomingEdges = s.edges.filter((e) => e.to === nodeId)
      const candidateUpstream = incomingEdges
        .filter((e) => !(droppedBoundSrcIds.has(e.from) && !keptBoundSrcIds.has(e.from)))
        .map((e) => s.nodes.find((u) => u.id === e.from))
        .filter((u): u is FlowCanvasNode => Boolean(u))
      const resolvedBindings = resolveFlowInputBindings(updatedNode, candidateUpstream)
      const usedSrcIds = new Set<string>(keptBoundSrcIds)
      for (const b of resolvedBindings) {
        if (b.param.action) continue
        for (const u of b.nodes) usedSrcIds.add(u.id)
      }
      const nextEdges = s.edges.filter((e) => e.to !== nodeId || usedSrcIds.has(e.from))

      return {
        nodes: s.nodes.map((n) => (n.id === nodeId ? updatedNode : n)),
        edges: nextEdges,
      }
    })
    void get().persistGraph()
  },

  setNodeVideoMark: (nodeId, kind, timeSec) => {
    const s = get()
    const node = s.nodes.find((n) => n.id === nodeId)
    if (!node) return
    if (kind === 'clear') {
      set((cur) => ({
        nodes: cur.nodes.map((n) =>
          n.id === nodeId ? { ...n, markInSec: null, markOutSec: null } : n,
        ),
      }))
      void get().persistGraph()
      return
    }
    const sec = Number((Math.max(0, timeSec ?? 0)).toFixed(2))
    set((cur) => ({
      nodes: cur.nodes.map((n) => {
        if (n.id !== nodeId) return n
        if (kind === 'in') {
          const out = n.markOutSec != null && n.markOutSec > sec ? n.markOutSec : null
          return { ...n, markInSec: sec, markOutSec: out }
        }
        const markIn = n.markInSec ?? 0
        if (sec < markIn) return { ...n, markInSec: sec, markOutSec: markIn }
        return { ...n, markOutSec: sec }
      }),
    }))
    void get().persistGraph()
  },

  moveNodes: (updates, pushUndo = false, skipPersist = false) => {
    if (!updates.length) return
    if (pushUndo) get().pushUndo()
    const map = new Map(updates.map((u) => [u.id, u]))
    set((s) => ({
      nodes: s.nodes.map((n) => {
        const u = map.get(n.id)
        return u ? { ...n, x: Math.round(u.x), y: Math.round(u.y) } : n
      }),
    }))
    if (!skipPersist) void get().persistGraph()
  },

  resizeNode: (nodeId, patch, opts) => {
    set((s) => ({
      nodes: s.nodes.map((n) => (n.id === nodeId ? { ...n, ...patch } : n)),
    }))
    if (!opts?.skipPersist) void get().persistGraph()
  },

  duplicateNode: (nodeId, withIncomingEdges = false, opts) => {
    const s = get()
    const orig = s.nodes.find((n) => n.id === nodeId)
    if (!orig) return null
    if (!opts?.skipUndo) get().pushUndo()
    const newId = `${orig.type === 'tool' ? 'tool' : 'src'}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
    const box = estimateFlowNodeBox(orig, s.expandedIds.includes(orig.id))
    const placed = findFreeFlowPosition(s.nodes, { x: orig.x + 48, y: orig.y + box.h + 84 }, box, 42, s.expandedIds)
    const cloned = structuredClone(orig)
    if (!withIncomingEdges && cloned.params) {
      cloned.params = { ...cloned.params, inputs: {}, refs: [] }
    }
    const copy: FlowCanvasNode = {
      ...cloned,
      id: newId,
      title: orig.title.includes('副本') ? orig.title : `${orig.title} · 分支`,
      x: Math.round(placed.x),
      y: Math.round(placed.y),
      status: orig.type === 'tool' ? 'idle' : orig.status,
      jobId: null,
      errorMsg: null,
      savedInLib: false,
      agentMeta: stripExternalKey(cloned.agentMeta),
    }
    const extraEdges: WorkflowEdge[] = withIncomingEdges
      ? s.edges
          .filter((e) => e.to === nodeId)
          .map((e) => ({
            id: `edge_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            from: e.from,
            to: newId,
            status: 'pending',
          }))
      : []
    const origGroup = s.groups.find((g) => getGroupMemberIds(g).includes(nodeId))
    set((cur) => ({
      nodes: [...cur.nodes, copy],
      edges: [...cur.edges, ...extraEdges],
      groups: origGroup
        ? cur.groups.map((g) =>
            g.id === origGroup.id
              ? {
                  ...g,
                  nodeIds: [...g.nodeIds, newId],
                  memberIds: [...getGroupMemberIds(g), newId],
                }
              : g,
          )
        : cur.groups,
      selectedIds: [newId],
    }))
    void get().persistGraph()
    return newId
  },

  deleteNodes: (nodeIds, opts) => {
    const del = new Set(nodeIds)
    if (!del.size) return
    if (!opts?.skipUndo) get().pushUndo()
    for (const id of del) stopSyntheticProgress(id)
    const uiState = useCanvasUiStore.getState()
    if (uiState.spatialMaskRequest && del.has(uiState.spatialMaskRequest.nodeId)) {
      uiState.clearSpatialMaskRequest()
    }
    set((s) => {
      const deletedNodes = s.nodes.filter((n) => del.has(n.id))
      const nextNodes = s.nodes
        .filter((n) => !del.has(n.id))
        .map((n) => {
          if (!n.params) return n
          let nextInputs = n.params.inputs
          if (nextInputs) {
            const cleaned: Record<string, string[]> = {}
            for (const [k, vals] of Object.entries(nextInputs)) {
              const kept = inputBindingIds(vals).filter((id) => !del.has(id))
              if (kept.length) cleaned[k] = kept
            }
            nextInputs = cleaned
          }
          let nextPrompt = n.params.prompt || ''
          let nextRefs = n.params.refs || []
          for (const dn of deletedNodes) {
            const hadEdge = s.edges.some((e) => e.from === dn.id && e.to === n.id)
            const hadRef = nextRefs.some((r) => r.wfNodeId === dn.id)
            if (hadEdge || hadRef) {
              const synced = syncPromptRefOnRewire(nextPrompt, nextRefs, dn, null)
              nextPrompt = synced.prompt
              nextRefs = synced.refs
            }
          }
          return { ...n, params: { ...n.params, inputs: nextInputs, prompt: nextPrompt, refs: nextRefs } }
        })
      const nextGroups = pruneGroupsToLiveMembers(
        s.groups.map((g) => ({
          ...g,
          memberIds: getGroupMemberIds(g).filter((id) => !del.has(id)),
          nodeIds: g.nodeIds.filter((id) => !del.has(id)),
        })),
        nextNodes,
        s.annotations.filter((a) => !del.has(a.id)),
      )
      const nextAnnotations = s.annotations.filter((a) => !del.has(a.id))
      const nextExpanded = s.expandedIds.filter((id) => !del.has(id))
      return {
        nodes: nextNodes,
        edges: s.edges.filter((e) => !del.has(e.from) && !del.has(e.to)),
        groups: nextGroups,
        annotations: nextAnnotations,
        collapsedGroups: pruneCollapsedGroups(s.collapsedGroups, nextGroups),
        selectedIds: s.selectedIds.filter((id) => !del.has(id)),
        selectedAnnotationId: s.selectedAnnotationId && del.has(s.selectedAnnotationId) ? null : s.selectedAnnotationId,
        expandedIds: nextExpanded,
      }
    })
    void get().persistGraph()
  },

  copySelected: () => {
    const s = get()
    const picked = s.nodes.filter((n) => s.selectedIds.includes(n.id))
    if (!picked.length) return
    set({ clipboard: structuredClone(picked) })
    useCanvasUiStore.getState().showToast(`已复制 ${picked.length} 个节点`)
  },

  pasteClipboard: (at) => {
    const s = get()
    if (!s.clipboard.length) return
    get().pushUndo()
    const minX = Math.min(...s.clipboard.map((n) => n.x))
    const minY = Math.min(...s.clipboard.map((n) => n.y))
    const maxX = Math.max(...s.clipboard.map((n) => n.x + estimateFlowNodeBox(n).w))
    const maxY = Math.max(...s.clipboard.map((n) => n.y + estimateFlowNodeBox(n).h))
    const prefer = at || { x: minX + 64, y: minY + 64 }
    const placed = findFreeFlowPosition(
      s.nodes,
      prefer,
      { w: Math.max(200, maxX - minX), h: Math.max(160, maxY - minY) },
      36,
      s.expandedIds,
    )
    const dx = placed.x - minX
    const dy = placed.y - minY
    const idMap = new Map<string, string>()
    for (const n of s.clipboard) {
      idMap.set(n.id, `${n.type === 'tool' ? 'tool' : 'src'}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`)
    }
    const copiedOldIds = new Set(s.clipboard.map((n) => n.id))
    const internalEdges: WorkflowEdge[] = s.edges
      .filter((e) => copiedOldIds.has(e.from) && copiedOldIds.has(e.to))
      .map((e) => ({
        id: `edge_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        from: idMap.get(e.from)!,
        to: idMap.get(e.to)!,
        status: 'pending',
      }))

    const newNodes: FlowCanvasNode[] = s.clipboard.map((n) => {
      const cloned = structuredClone(n)
      const mappedId = idMap.get(n.id)!
      if (cloned.params) {
        const nextInputs: Record<string, string[]> = {}
        for (const [k, vals] of Object.entries(cloned.params.inputs || {})) {
          const remapped = inputBindingIds(vals)
            .map((oldId) => idMap.get(oldId))
            .filter((x): x is string => Boolean(x))
          if (remapped.length) nextInputs[k] = remapped
        }
        const nextRefs = (cloned.params.refs || [])
          .filter((r) => idMap.has(r.wfNodeId))
          .map((r) => ({ ...r, wfNodeId: idMap.get(r.wfNodeId)! }))
        cloned.params = { ...cloned.params, inputs: nextInputs, refs: nextRefs }
      }
      return {
        ...cloned,
        id: mappedId,
        x: Math.round(n.x + dx),
        y: Math.round(n.y + dy),
        status: n.type === 'tool' ? 'idle' : n.status,
        jobId: null,
        savedInLib: false,
        agentMeta: stripExternalKey(cloned.agentMeta),
      }
    })
    set((cur) => ({
      nodes: [...cur.nodes, ...newNodes],
      edges: [...cur.edges, ...internalEdges],
      selectedIds: newNodes.map((n) => n.id),
    }))
    void get().persistGraph()
  },

  connectEdge: (fromId, toId, slotKey, moveEdgeId, opts) => {
    const s = get()
    const from = s.nodes.find((n) => n.id === fromId)
    const to = s.nodes.find((n) => n.id === toId)
    if (!from || !to || to.type !== 'tool') return false
    const filteredEdges = moveEdgeId ? s.edges.filter((e) => e.id !== moveEdgeId) : s.edges
    if (wouldCreateCycle(filteredEdges, fromId, toId)) {
      useCanvasUiStore.getState().showToast('禁止循环连线')
      return false
    }
    const params = getFlowToolInputParams(to)
    if (slotKey) {
      const pDef = params.find((p) => p.key === slotKey)
      if (!pDef || !nodeMatchesModality(from, pDef.modality)) {
        useCanvasUiStore.getState().showToast(`模态不匹配：该槽位仅支持 ${pDef?.modality || '指定'} 输入`)
        return false
      }
    } else if (!params.some((p) => !p.action && nodeMatchesModality(from, p.modality))) {
      useCanvasUiStore.getState().showToast(`${to.title} 不接受 ${from.kind} 类型输入`)
      return false
    }

    if (!opts?.skipUndo) get().pushUndo()
    const exists = filteredEdges.some((e) => e.from === fromId && e.to === toId)
    const nextEdges = exists
      ? filteredEdges
      : [
          ...filteredEdges,
          {
            id: `edge_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            from: fromId,
            to: toId,
            status: 'pending' as const,
          },
        ]

    let nextNodes = s.nodes
    if (slotKey && to.params) {
      const pDef = params.find((p) => p.key === slotKey)
      const curInputs = { ...(to.params.inputs || {}) }
      // 从其他槽位移除该上游，防止重复占用
      for (const [k, vals] of Object.entries(curInputs)) {
        curInputs[k] = inputBindingIds(vals).filter((id) => id !== fromId)
      }
      const prev = inputBindingIds(curInputs[slotKey])
      if (pDef?.multiple) {
        curInputs[slotKey] = Array.from(new Set([...prev, fromId]))
      } else {
        // 单槽位替换时，若原上游不再被任何其他槽位占用，顺带清理旧边
        const replaced = prev.filter((id) => id !== fromId)
        curInputs[slotKey] = [fromId]
        for (const oldSrc of replaced) {
          const stillUsed = Object.values(curInputs).some((arr) => arr.includes(oldSrc))
          if (!stillUsed) {
            const idx = nextEdges.findIndex((e) => e.from === oldSrc && e.to === toId)
            if (idx >= 0) nextEdges.splice(idx, 1)
          }
        }
      }
      nextNodes = s.nodes.map((n) =>
        n.id === toId && n.params ? { ...n, draft: false, params: { ...n.params, inputs: curInputs } } : n,
      )
    }

    // 自动登记上游节点进目标 params.refs（去重不改提示词），确保后续改名/换料/删除时 @引用 100% 同步
    nextNodes = nextNodes.map((n) => {
      if (n.id !== toId || !n.params) return n
      const curRefs = Array.isArray(n.params.refs) ? n.params.refs : []
      if (curRefs.some((r) => r.wfNodeId === fromId)) return n
      const nextN = curRefs.reduce((m, r) => Math.max(m, r.n), 0) + 1
      return {
        ...n,
        params: {
          ...n.params,
          refs: [...curRefs, { n: nextN, wfNodeId: fromId, title: from.title || '未命名素材' }],
        },
      }
    })

    // 隐式升档：视频生成节点当前处于「首帧」且模型支持「首尾帧」时，连入第 2 张图片自动切到「首尾帧」
    if (to.toolId === 'video.generate' && to.params && from.kind === 'IMAGE') {
      const spec = getModelParamSpec(to.params.model, 'VIDEO')
      const curMode = resolveVideoModeForSpec(to.params.mode, spec)
      if (curMode === 'first-frame' && spec.modes?.includes('first-last-frame')) {
        const nodeById = new Map(nextNodes.map((n) => [n.id, n]))
        const imgCount = nextEdges.filter(
          (e) => e.to === toId && nodeById.get(e.from)?.kind === 'IMAGE',
        ).length
        if (imgCount >= 2) {
          nextNodes = nextNodes.map((n) =>
            n.id === toId && n.params
              ? { ...n, params: { ...n.params, mode: 'first-last-frame' } }
              : n,
          )
        }
      }
    }

    // 隐式自动转正：草稿节点一旦接入工作流连线，立即褪去草稿态成为普通工作节点
    nextNodes = nextNodes.map((n) =>
      (n.id === fromId || n.id === toId) && n.draft ? { ...n, draft: false } : n,
    )

    set({ nodes: nextNodes, edges: nextEdges })
    void get().persistGraph()
    return true
  },

  deleteEdge: (edgeId, opts) => {
    const s = get()
    const target = s.edges.find((e) => e.id === edgeId)
    if (!target) return
    if (!opts?.skipUndo) get().pushUndo()
    set((cur) => ({
      edges: cur.edges.filter((e) => e.id !== edgeId),
      nodes: cur.nodes.map((n) => {
        if (n.id !== target.to || !n.params?.inputs) return n
        const nextInputs: Record<string, string[]> = {}
        for (const [k, vals] of Object.entries(n.params.inputs)) {
          const kept = inputBindingIds(vals).filter((id) => id !== target.from)
          if (kept.length) nextInputs[k] = kept
        }
        return { ...n, params: { ...n.params, inputs: nextInputs } }
      }),
    }))
    void get().persistGraph()
  },

  bindSlotSource: (toolNodeId, slotKey, srcNodeId, opts) =>
    get().connectEdge(srcNodeId, toolNodeId, slotKey, undefined, opts),

  unbindSlotSource: (toolNodeId, slotKey, srcNodeId, opts) => {
    const s = get()
    const tool = s.nodes.find((n) => n.id === toolNodeId)
    if (!tool?.params) return
    if (!opts?.skipUndo) get().pushUndo()
    const nextInputs: Record<string, string[]> = { ...(tool.params.inputs || {}) }
    nextInputs[slotKey] = inputBindingIds(nextInputs[slotKey]).filter((id) => id !== srcNodeId)
    if (!nextInputs[slotKey].length) delete nextInputs[slotKey]
    const stillBound = Object.values(nextInputs).some((arr) => arr.includes(srcNodeId))
    set((cur) => ({
      nodes: cur.nodes.map((n) =>
        n.id === toolNodeId && n.params ? { ...n, params: { ...n.params, inputs: nextInputs } } : n,
      ),
      edges: stillBound
        ? cur.edges
        : cur.edges.filter((e) => !(e.from === srcNodeId && e.to === toolNodeId)),
    }))
    void get().persistGraph()
  },

  clearIncomingEdges: (toolNodeId, opts) => {
    if (!opts?.skipUndo) get().pushUndo()
    set((cur) => ({
      edges: cur.edges.filter((e) => e.to !== toolNodeId),
      nodes: cur.nodes.map((n) =>
        n.id === toolNodeId && n.params ? { ...n, params: { ...n.params, inputs: {} } } : n,
      ),
    }))
    void get().persistGraph()
  },

  promoteNodes: (nodeIds, opts) => {
    const idSet = new Set(nodeIds)
    const s = get()
    const hasDraft = s.nodes.some((n) => idSet.has(n.id) && n.draft)
    if (!hasDraft) return
    if (!opts?.skipUndo) get().pushUndo()
    set({ nodes: s.nodes.map((n) => (idSet.has(n.id) ? { ...n, draft: false } : n)) })
    void get().persistGraph()
  },

  createGroup: (rawIds, label, opts) => {
    const s = get()
    const liveNodeIds = new Set(s.nodes.map((n) => n.id))
    const liveAnnIds = new Set(s.annotations.map((a) => a.id))
    const { memberIds: valid } = normalizeGroupMembers(rawIds, liveNodeIds, liveAnnIds)
    if (valid.length < 1) return null
    if (!opts?.skipUndo) get().pushUndo()
    const validSet = new Set(valid)

    // 规则 A：选中「某个已有完整分组 + 外部卡片/文本/分割线」→ 并入原组（保留原框名、底色、标题与分割线）
    const fullyContainedGroups = s.groups.filter((g) => {
      const m = getGroupMemberIds(g)
      return m.length > 0 && m.every((id) => validSet.has(id))
    })
    if (fullyContainedGroups.length === 1) {
      const host = fullyContainedGroups[0]
      const hostMembers = getGroupMemberIds(host)
      const hasOutside = valid.some((id) => !hostMembers.includes(id))
      if (hasOutside || !label) {
        const mergedRaw = [...hostMembers, ...valid]
        const nextGroups = pruneGroupsToLiveMembers(
          s.groups.map((g) => {
            if (g.id === host.id) {
              return {
                ...g,
                memberIds: mergedRaw,
                nodeIds: mergedRaw.filter((id) => liveNodeIds.has(id)),
                ...(opts?.surface ? { surface: opts.surface } : {}),
                ...(label?.trim() ? { label: label.trim() } : {}),
              }
            }
            const rest = getGroupMemberIds(g).filter((id) => !validSet.has(id))
            return { ...g, memberIds: rest, nodeIds: rest.filter((id) => liveNodeIds.has(id)) }
          }),
          s.nodes,
          s.annotations,
        )
        set({
          groups: nextGroups,
          collapsedGroups: pruneCollapsedGroups(s.collapsedGroups, nextGroups),
        })
        void get().persistGraph()
        return host.id
      }
    }

    // 规则 B：选中「组内子集（如单张表格）+ 外部卡片」→ 从原组抽离新建平级单层组；原组只要还剩任意成员（含自由文本/分割线）就保留原框！
    const id = `grp_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`
    const cleaned = pruneGroupsToLiveMembers(
      s.groups.map((g) => {
        const rest = getGroupMemberIds(g).filter((mid) => !validSet.has(mid))
        return { ...g, memberIds: rest, nodeIds: rest.filter((mid) => liveNodeIds.has(mid)) }
      }),
      s.nodes,
      s.annotations,
    )
    const { memberIds, nodeIds } = normalizeGroupMembers(valid, liveNodeIds, liveAnnIds)
    const nextGroup: FlowCanvasGroup = {
      id,
      label: label?.trim() || `分组 ${cleaned.length + 1}`,
      nodeIds,
      memberIds,
      surface: opts?.surface || 'elevated',
      agentMeta: opts?.agentMeta,
    }
    const nextGroups = [...cleaned, nextGroup]
    set({
      groups: nextGroups,
      collapsedGroups: pruneCollapsedGroups(s.collapsedGroups, nextGroups),
    })
    void get().persistGraph()
    return id
  },

  renameGroup: (groupId, label, opts) => {
    const clean = label.trim()
    if (!clean) return
    if (!opts?.skipUndo) get().pushUndo()
    set((s) => ({
      groups: s.groups.map((g) => (g.id === groupId ? { ...g, label: clean } : g)),
    }))
    void get().persistGraph()
  },

  updateGroupStyle: (groupId, patch, opts) => {
    if (!opts?.skipUndo) get().pushUndo()
    set((s) => ({
      groups: s.groups.map((g) =>
        g.id === groupId
          ? { ...g, ...(patch.surface !== undefined ? { surface: patch.surface } : {}) }
          : g,
      ),
    }))
    void get().persistGraph()
  },

  convertNodeType: (nodeId, target, opts) => {
    const s = get()
    const orig = s.nodes.find((n) => n.id === nodeId)
    if (!orig) return false

    if (target === 'source') {
      if (orig.type !== 'tool') return false
      get().pushUndo()
      set((cur) => ({
        nodes: cur.nodes.map((n) =>
          n.id === nodeId
            ? {
                ...n,
                type: 'source' as const,
                toolId: undefined,
                status: undefined,
                progress: undefined,
                params: n.params?.ratio ? { ...n.params, prompt: n.params.prompt || '' } : undefined,
              }
            : n,
        ),
        expandedIds: cur.expandedIds.filter((id) => id !== nodeId),
      }))
      void get().persistGraph()
      return true
    }

    const tool = findToolById(target)
    if (!tool) return false
    const sameModality = orig.kind === tool.kind
    const nextParams = defaultNodeParams(tool)
    if (orig.params?.prompt) nextParams.prompt = orig.params.prompt
    if (orig.params?.ratio) nextParams.ratio = orig.params.ratio
    if (orig.params?.refs?.length && sameModality) nextParams.refs = orig.params.refs
    if (orig.params?.skills?.length) nextParams.skills = orig.params.skills

    let subLabel: string | undefined
    if (isProcessTool(tool.id)) {
      const sub = resolveProcessSubTool(tool.id, opts?.subTool)
      if (sub) {
        nextParams.extra = { ...(nextParams.extra || {}), subTool: sub.id }
        nextParams.model = sub.defaultModel
        nextParams.cost = sub.cost
        subLabel = sub.label
      }
    }

    get().pushUndo()
    set((cur) => ({
      nodes: cur.nodes.map((n) => {
        if (n.id !== nodeId) return n
        const keepDefaultTitle =
          !n.title || isDefaultProcessTitle(n.title) || Boolean(findToolById(n.toolId || '')?.label === n.title)
        return {
          ...n,
          type: 'tool',
          toolId: tool.id,
          kind: tool.kind,
          color: MODALITY_COLOR[tool.kind] || '#ffffff',
          inColor: MODALITY_COLOR[tool.kind] || '#ffffff',
          title: keepDefaultTitle ? subLabel || tool.label : n.title,
          params: nextParams,
          // 同模态保留成品，跨模态（如 图→视频）安全清空旧媒体避免 <video> 加载图片报错
          outputUrl: sameModality ? n.outputUrl : undefined,
          outputFileRef: sameModality ? n.outputFileRef : undefined,
          mediaDurationSec: sameModality ? n.mediaDurationSec : undefined,
          status: sameModality && n.outputUrl ? 'done' : 'idle',
          progress: undefined,
        }
      }),
      expandedIds: Array.from(new Set([...cur.expandedIds, nodeId])),
    }))
    void get().persistGraph()
    return true
  },

  setSelectedAnnotationId: (id) =>
    set((s) => ({
      selectedAnnotationId: id,
      ...(id ? { selectedIds: [] } : { selectedIds: s.selectedIds }),
    })),

  addAnnotation: (ann, opts) => {
    if (!opts?.skipUndo) get().pushUndo()
    const id = `ann_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
    const next: FlowCanvasAnnotation = { id, ...ann }
    set((s) => ({
      annotations: [...s.annotations, next],
      ...(opts?.select ? { selectedAnnotationId: id, selectedIds: [] } : {}),
    }))
    void get().persistGraph()
    return id
  },

  updateAnnotation: (id, patch, opts) => {
    if (!opts?.skipUndo) get().pushUndo()
    set((s) => ({
      annotations: s.annotations.map((a) => (a.id === id ? { ...a, ...patch } : a)),
    }))
    if (!opts?.skipPersist) void get().persistGraph()
  },

  moveAnnotations: (updates, persist = true, skipUndo = false) => {
    if (!updates.length) return
    if (!skipUndo) get().pushUndo()
    const map = new Map(updates.map((u) => [u.id, u]))
    set((s) => ({
      annotations: s.annotations.map((a) => {
        const u = map.get(a.id)
        return u ? { ...a, x: Math.round(u.x), y: Math.round(u.y) } : a
      }),
    }))
    if (persist) void get().persistGraph()
  },

  deleteAnnotation: (id, opts) => {
    if (!opts?.skipUndo) get().pushUndo()
    set((s) => {
      const nextAnns = s.annotations.filter((a) => a.id !== id)
      const nextGroups = pruneGroupsToLiveMembers(
        s.groups.map((g) => ({
          ...g,
          memberIds: getGroupMemberIds(g).filter((mid) => mid !== id),
          nodeIds: g.nodeIds.filter((mid) => mid !== id),
        })),
        s.nodes,
        nextAnns,
      )
      return {
        annotations: nextAnns,
        groups: nextGroups,
        collapsedGroups: pruneCollapsedGroups(s.collapsedGroups, nextGroups),
        selectedAnnotationId: s.selectedAnnotationId === id ? null : s.selectedAnnotationId,
        selectedIds: s.selectedIds.filter((sid) => sid !== id),
      }
    })
    void get().persistGraph()
  },

  clearAnnotations: (opts) => {
    if (!opts?.skipUndo) get().pushUndo()
    set((s) => {
      const nextGroups = pruneGroupsToLiveMembers(s.groups, s.nodes, [])
      return {
        annotations: [],
        groups: nextGroups,
        collapsedGroups: pruneCollapsedGroups(s.collapsedGroups, nextGroups),
        selectedAnnotationId: null,
      }
    })
    void get().persistGraph()
  },

  toggleGroupCollapse: (groupId) => {
    if (!get().groups.some((g) => g.id === groupId)) return
    set((s) => {
      const grp = s.groups.find((g) => g.id === groupId)
      if (!grp) return s
      const nextCollapsed = { ...s.collapsedGroups }
      if (nextCollapsed[groupId]) {
        delete nextCollapsed[groupId]
        return { collapsedGroups: nextCollapsed }
      }
      nextCollapsed[groupId] = true
      const memberSet = new Set(getGroupMemberIds(grp))
      return {
        collapsedGroups: nextCollapsed,
        selectedIds: s.selectedIds.filter((id) => !memberSet.has(id)),
        selectedAnnotationId:
          s.selectedAnnotationId && memberSet.has(s.selectedAnnotationId)
            ? null
            : s.selectedAnnotationId,
      }
    })
    void get().persistGraph()
  },

  /** 主动解散分组：仅移除托盘框，严禁连带删除组内卡片、自由文本或分割线！ */
  ungroup: (groupId, opts) => {
    if (!opts?.skipUndo) get().pushUndo()
    set((s) => {
      const nextGroups = s.groups.filter((g) => g.id !== groupId)
      const nextCol = { ...s.collapsedGroups }
      delete nextCol[groupId]
      return {
        groups: nextGroups,
        collapsedGroups: nextCol,
      }
    })
    void get().persistGraph()
  },

  removeNodeFromGroup: (memberId, groupId, opts) => {
    const curGroups = get().groups
    const matches = groupId
      ? curGroups.some((g) => g.id === groupId && getGroupMemberIds(g).includes(memberId))
      : curGroups.some((g) => getGroupMemberIds(g).includes(memberId))
    if (!matches) return
    if (!opts?.skipUndo) get().pushUndo()
    set((s) => {
      const nextGroups = pruneGroupsToLiveMembers(
        s.groups.map((g) => {
          if (groupId && g.id !== groupId) return g
          const m = getGroupMemberIds(g)
          if (!m.includes(memberId)) return g
          const rest = m.filter((id) => id !== memberId)
          return { ...g, memberIds: rest, nodeIds: g.nodeIds.filter((id) => id !== memberId) }
        }),
        s.nodes,
        s.annotations,
      )
      return {
        groups: nextGroups,
        collapsedGroups: pruneCollapsedGroups(s.collapsedGroups, nextGroups),
      }
    })
    void get().persistGraph()
  },

  moveNodeToGroup: (memberId, groupId, opts) => {
    if (!groupId) {
      get().removeNodeFromGroup(memberId, undefined, opts)
      return
    }
    const curState = get()
    const isLiveMember =
      curState.nodes.some((n) => n.id === memberId) ||
      curState.annotations.some((a) => a.id === memberId)
    if (!isLiveMember) return
    const curGroups = curState.groups
    const targetExists = curGroups.some((g) => g.id === groupId)
    if (!targetExists) return
    const alreadyExclusivelyInTarget =
      curGroups.some((g) => g.id === groupId && getGroupMemberIds(g).includes(memberId)) &&
      !curGroups.some((g) => g.id !== groupId && getGroupMemberIds(g).includes(memberId))
    if (alreadyExclusivelyInTarget) return
    if (!opts?.skipUndo) get().pushUndo()
    set((s) => {
      const liveNodeIds = new Set(s.nodes.map((n) => n.id))
      const isNode = liveNodeIds.has(memberId)
      const nextGroups = pruneGroupsToLiveMembers(
        s.groups.map((g) => {
          const m = getGroupMemberIds(g)
          if (g.id === groupId) {
            const nextM = m.includes(memberId) ? m : [...m, memberId]
            return {
              ...g,
              memberIds: nextM,
              nodeIds: isNode && !g.nodeIds.includes(memberId) ? [...g.nodeIds, memberId] : g.nodeIds,
            }
          }
          if (!m.includes(memberId)) return g
          const rest = m.filter((id) => id !== memberId)
          return { ...g, memberIds: rest, nodeIds: g.nodeIds.filter((id) => id !== memberId) }
        }),
        s.nodes,
        s.annotations,
      )
      return {
        groups: nextGroups,
        collapsedGroups: pruneCollapsedGroups(s.collapsedGroups, nextGroups),
      }
    })
    void get().persistGraph()
  },

  autoLayout: (opts) => {
    const s = get()
    const requestedIds = opts?.nodeIds?.length
      ? opts.nodeIds
      : opts?.targetIds?.length
        ? opts.targetIds
        : undefined
    const scope = requestedIds?.length
      ? s.nodes.filter((n) => requestedIds.includes(n.id))
      : s.nodes
    if (scope.length === 0) return 0
    if (!opts?.skipUndo) get().pushUndo()

    const scopeSet = new Set(scope.map((n) => n.id))
    const nodePatches = new Map<string, { x: number; y: number; w?: number }>()
    const annPatches = new Map<string, { x: number; y: number; w?: number }>()

    const expandedSet = new Set(s.expandedIds)
    const getVisualSpan = (n: FlowCanvasNode) => {
      const isExp = expandedSet.has(n.id)
      const wb = measureNodeWorldBox(n, isExp)
      const est = estimateNodeBox(n, isExp)
      const extraLeft = Math.max(0, Math.round(n.x - wb.minX), Math.round(est.extraLeft))
      const extraTop = Math.max(0, Math.round(est.extraTop))
      return {
        w: Math.max(160, Math.round(wb.maxX - wb.minX)),
        h: Math.max(120, Math.round(wb.maxY - n.y) + extraTop),
        extraLeft,
        extraTop,
      }
    }

    const sortReadingOrder = (list: FlowCanvasNode[]): FlowCanvasNode[] => {
      const byY = [...list].sort((a, b) => a.y - b.y || a.x - b.x)
      const rowsClustered: FlowCanvasNode[][] = []
      for (const n of byY) {
        const lastRow = rowsClustered[rowsClustered.length - 1]
        if (lastRow && Math.abs(n.y - lastRow[0].y) <= 96) lastRow.push(n)
        else rowsClustered.push([n])
      }
      return rowsClustered.flatMap((row) => row.sort((a, b) => a.x - b.x))
    }

    const layoutGrid = (
      gridNodes: FlowCanvasNode[],
      startX: number,
      startY: number,
      maxCols: number,
      colGap: number,
      rowGap: number,
    ): { minX: number; minY: number; maxX: number; maxY: number } => {
      if (!gridNodes.length) return { minX: startX, minY: startY, maxX: startX, maxY: startY }
      const sorted = sortReadingOrder(gridNodes)
      const cols = Math.max(1, Math.min(maxCols, sorted.length))
      const sizes = sorted.map((n) => getVisualSpan(n))
      const colWidths = Array.from({ length: cols }, () => 0)
      sizes.forEach((sz, idx) => {
        const c = idx % cols
        colWidths[c] = Math.max(colWidths[c], sz.w)
      })
      const colX: number[] = []
      let accX = startX
      for (let c = 0; c < cols; c++) {
        colX.push(accX)
        accX += colWidths[c] + colGap
      }
      const maxX = Math.max(startX, accX - colGap)
      let curY = startY
      let maxY = startY
      for (let r = 0; r < Math.ceil(sorted.length / cols); r++) {
        let rowH = 0
        for (let c = 0; c < cols; c++) {
          const idx = r * cols + c
          const n = sorted[idx]
          if (!n) continue
          nodePatches.set(n.id, {
            x: Math.round(colX[c] + sizes[idx].extraLeft),
            y: Math.round(curY + sizes[idx].extraTop),
          })
          rowH = Math.max(rowH, sizes[idx].h)
        }
        maxY = curY + rowH
        curY += rowH + rowGap
      }
      return { minX: startX, minY: startY, maxX, maxY }
    }

    // Batch 2.5 Luma 大气暗房排版常数（与 worldGeometry / editorialLayout 严格对齐）
    const AUTO_BAND_GAP = 148
    const AUTO_COL_GAP = 36
    const AUTO_ROW_GAP = 44
    const AUTO_SINGLE_TEXT_MAX_W = 1320

    const layoutBlock = (
      blockNodes: FlowCanvasNode[],
      startX: number,
      startY: number,
      isGroupBoard: boolean,
    ): { minX: number; minY: number; maxX: number; maxY: number; dividerY?: number } => {
      if (!blockNodes.length) return { minX: startX, minY: startY, maxX: startX, maxY: startY }

      // 展板容器优先保留「上方文本/表格带 + 下方严对齐视觉网格带」2-Band 暗房分区结构
      const textNodes = blockNodes.filter((n) => n.kind === 'DOCUMENT')
      const visualNodes = blockNodes.filter((n) => n.kind !== 'DOCUMENT')
      if (isGroupBoard && textNodes.length > 0 && visualNodes.length > 0) {
        const colGap = AUTO_COL_GAP
        const orderedVisualNodes = sortReadingOrder(visualNodes)
        const vCount = orderedVisualNodes.length
        const vCols = vCount <= 1 ? 1 : vCount === 2 ? 2 : vCount === 4 ? 2 : 3
        const vSizes = orderedVisualNodes.map((n) => getVisualSpan(n))
        const vColWidths = Array.from({ length: vCols }, () => 0)
        vSizes.forEach((sz, idx) => {
          const c = idx % vCols
          vColWidths[c] = Math.max(vColWidths[c], sz.w)
        })
        const visualGridW =
          vColWidths.reduce((sum, w) => sum + w, 0) + Math.max(0, vCols - 1) * colGap

        let textBottomY = startY
        let textMaxX = startX
        if (textNodes.length === 1) {
          const tn = textNodes[0]
          const body = tn.content ?? tn.excerpt ?? ''
          const nat = estimateTextCardSize(body)
          const targetW =
            vCount >= 2 ? Math.max(nat.w, Math.min(AUTO_SINGLE_TEXT_MAX_W, visualGridW)) : nat.w
          const sized = estimateTextCardSize(body, targetW)
          const bodyH = tn.h && tn.h > 0 ? tn.h : sized.h
          const textH = bodyH + (tn.caption?.trim() ? 26 : 0)
          nodePatches.set(tn.id, { x: Math.round(startX), y: Math.round(startY), w: Math.round(targetW) })
          textMaxX = startX + targetW
          textBottomY = startY + textH
        } else {
          const tRes = layoutGrid(textNodes, startX, startY, Math.min(3, textNodes.length), AUTO_COL_GAP, AUTO_ROW_GAP)
          textMaxX = tRes.maxX
          textBottomY = tRes.maxY
        }

        const dividerY = Math.round(textBottomY + 28)
        // 对齐 worldGeometry / editorialLayout 148px 2-Band 呼吸净空（2px 纯白实线 + 26px 粗体分区小标题 + 视觉卡 28px 外置顶栏）
        const visualStartY = Math.round(textBottomY + AUTO_BAND_GAP)
        const vRes = layoutGrid(orderedVisualNodes, startX, visualStartY, vCols, AUTO_COL_GAP, AUTO_ROW_GAP + 28)
        return {
          minX: startX,
          minY: startY,
          maxX: Math.max(textMaxX, vRes.maxX),
          maxY: vRes.maxY,
          dividerY,
        }
      }

      const bSet = new Set(blockNodes.map((n) => n.id))
      const inDeg = new Map<string, number>()
      const outMap = new Map<string, string[]>()
      for (const n of blockNodes) {
        inDeg.set(n.id, 0)
        outMap.set(n.id, [])
      }
      for (const e of s.edges) {
        if (!bSet.has(e.from) || !bSet.has(e.to)) continue
        outMap.get(e.from)!.push(e.to)
        inDeg.set(e.to, (inDeg.get(e.to) || 0) + 1)
      }
      const depth = new Map<string, number>()
      const queue = blockNodes.filter((n) => (inDeg.get(n.id) || 0) === 0).map((n) => n.id)
      queue.forEach((id) => depth.set(id, 0))
      const visited = new Set<string>()
      while (queue.length) {
        const u = queue.shift()!
        if (visited.has(u)) continue
        visited.add(u)
        const du = depth.get(u) || 0
        for (const v of outMap.get(u) || []) {
          depth.set(v, Math.max(depth.get(v) || 0, du + 1))
          inDeg.set(v, (inDeg.get(v) || 1) - 1)
          if ((inDeg.get(v) || 0) <= 0) queue.push(v)
        }
      }
      for (const n of blockNodes) {
        if (!depth.has(n.id)) depth.set(n.id, 0)
      }
      const maxDepth = Math.max(...Array.from(depth.values()), 0)

      if (maxDepth === 0 && blockNodes.length > 1) {
        const gridCols = isGroupBoard
          ? blockNodes.length === 2 || blockNodes.length === 4
            ? 2
            : 3
          : Math.min(4, blockNodes.length)
        const groupRowGap = blockNodes.every((n) => n.kind === 'DOCUMENT') ? AUTO_ROW_GAP : AUTO_ROW_GAP + 28
        return layoutGrid(blockNodes, startX, startY, gridCols, isGroupBoard ? AUTO_COL_GAP : 48, isGroupBoard ? groupRowGap : 84)
      }

      const cols = new Map<number, FlowCanvasNode[]>()
      for (const n of blockNodes) {
        const d = depth.get(n.id) || 0
        const list = cols.get(d) || []
        list.push(n)
        cols.set(d, list)
      }
      const colKeys = Array.from(cols.keys()).sort((a, b) => a - b)
      let curX = startX
      let maxY = startY
      for (const colIdx of colKeys) {
        const list = cols.get(colIdx)!.sort((a, b) => a.y - b.y || a.x - b.x)
        let curY = startY
        let maxW = 360
        for (const n of list) {
          const sp = getVisualSpan(n)
          nodePatches.set(n.id, {
            x: Math.round(curX + sp.extraLeft),
            y: Math.round(curY + sp.extraTop),
          })
          curY += sp.h + 84
          maxW = Math.max(maxW, sp.w)
        }
        maxY = Math.max(maxY, curY - 84)
        curX += maxW + 140
      }
      return { minX: startX, minY: startY, maxX: Math.max(startX, curX - 140), maxY }
    }

    const groupTopClearanceOf = (_grp: FlowCanvasGroup) => GROUP_PAD_TOP + GROUP_BAR_OVERHANG_H + 16
    const groupPadXOf = (_grp: FlowCanvasGroup) => GROUP_PAD_X
    const groupPadBotOf = (_grp: FlowCanvasGroup) => GROUP_PAD_BOT

    const groupedIds = new Set<string>()
    const activeGroups = s.groups
      .map((grp) => ({
        grp,
        members: grp.nodeIds
          .filter((id) => scopeSet.has(id))
          .map((id) => s.nodes.find((n) => n.id === id))
          .filter((n): n is FlowCanvasNode => Boolean(n)),
      }))
      .filter((x) => x.members.length > 0)
    for (const ag of activeGroups) {
      for (const m of ag.members) groupedIds.add(m.id)
    }

    const looseNodes = scope.filter((n) => !groupedIds.has(n.id))
    const isPartialScope = Boolean(requestedIds?.length && scope.length < s.nodes.length)
    const originX = isPartialScope ? Math.round(Math.min(...scope.map((n) => n.x))) : 140
    let cursorY = isPartialScope ? Math.round(Math.min(...scope.map((n) => n.y))) : 140
    let overallMinX = originX
    let overallMinY = cursorY
    let overallMaxX = originX
    let overallMaxY = cursorY

    if (looseNodes.length > 0) {
      const res = layoutBlock(looseNodes, originX, cursorY, false)
      overallMinX = Math.min(overallMinX, res.minX)
      overallMinY = Math.min(overallMinY, res.minY - 34)
      overallMaxX = Math.max(overallMaxX, res.maxX)
      overallMaxY = Math.max(overallMaxY, res.maxY)
      cursorY = res.maxY + 140
    }

    for (const ag of activeGroups) {
      const oldMinX = Math.min(...ag.members.map((m) => m.x))
      const oldMinY = Math.min(...ag.members.map((m) => m.y))

      const topPad = groupTopClearanceOf(ag.grp)
      const padX = groupPadXOf(ag.grp)
      const padBot = groupPadBotOf(ag.grp)
      if (cursorY === overallMinY || (looseNodes.length === 0 && ag === activeGroups[0])) {
        // 首个块保留起点坐标
      } else {
        cursorY += topPad
      }

      const res = layoutBlock(ag.members, originX, cursorY, true)
      overallMinX = Math.min(overallMinX, res.minX - padX)
      overallMinY = Math.min(overallMinY, res.minY - topPad)
      overallMaxX = Math.max(overallMaxX, res.maxX + padX)
      overallMaxY = Math.max(overallMaxY, res.maxY + padBot)

      // 同步按组位移/新宽度对齐属于该分组 memberIds 的自由文本与分割线标注，并防止分割线/标注越界撑大展板框
      const dx = Math.round(res.minX - oldMinX)
      const dy = Math.round(res.minY - oldMinY)
      const grpMemberSet = new Set(getGroupMemberIds(ag.grp))
      const groupAnns = s.annotations.filter((a) => grpMemberSet.has(a.id))
      const DIVIDER_H = 24
      const maxHorizDividerY = Math.max(res.minY, res.maxY - DIVIDER_H)
      for (const ann of groupAnns) {
        if (ann.kind === 'divider' && ann.orientation !== 'vertical') {
          const nextY =
            res.dividerY != null
              ? Math.round(Math.max(res.minY, Math.min(maxHorizDividerY, res.dividerY)))
              : Math.round(Math.max(res.minY, Math.min(maxHorizDividerY, ann.y + dy)))
          annPatches.set(ann.id, {
            x: Math.round(res.minX),
            y: nextY,
            w: Math.max(160, Math.round(res.maxX - res.minX)),
          })
        } else if (ann.kind === 'divider' && ann.orientation === 'vertical') {
          const maxVertX = Math.max(res.minX, res.maxX - 24)
          const vertH = Math.max(60, ann.h || 260)
          const maxVertY = Math.max(res.minY, res.maxY - vertH)
          annPatches.set(ann.id, {
            x: Math.round(Math.max(res.minX, Math.min(maxVertX, ann.x + dx))),
            y: Math.round(Math.max(res.minY, Math.min(maxVertY, ann.y + dy))),
          })
        } else {
          const annW = Math.max(120, ann.w || 360)
          const maxTextX = Math.max(res.minX, res.maxX - Math.min(annW, Math.max(0, res.maxX - res.minX)))
          const nextX = Math.round(Math.max(res.minX, Math.min(maxTextX, ann.x + dx)))
          const nextY = Math.round(Math.min(Math.max(res.minY, res.maxY - 40), ann.y + dy))
          annPatches.set(ann.id, { x: nextX, y: nextY })
        }
      }

      cursorY = res.maxY + 88
    }

    // 局部整理排版防跨板吞噬：若仅重排部分节点且新包络撞到画布其他未选节点/展板外框，整块平移至外部无碰撞空位
    let shiftX = 0
    let shiftY = 0
    if (isPartialScope) {
      const externalNodes = s.nodes.filter((n) => !scopeSet.has(n.id))
      if (externalNodes.length > 0) {
        const extraGroupObstacles: Array<{ x: number; y: number; w: number; h: number }> = []
        for (const g of s.groups) {
          const extMemberIds = getGroupMemberIds(g).filter((id) => !scopeSet.has(id))
          if (!extMemberIds.length) continue
          const rect = computeGroupFrameRect(extMemberIds, s.nodes, s.expandedIds, s.annotations)
          if (!rect) continue
          const oh = GROUP_BAR_OVERHANG_H
          extraGroupObstacles.push({
            x: rect.x,
            y: rect.y - oh,
            w: rect.w,
            h: rect.h + oh,
          })
        }
        const blockW = Math.max(180, Math.round(overallMaxX - overallMinX))
        const blockH = Math.max(140, Math.round(overallMaxY - overallMinY))
        const safePos = findFreeFlowPosition(
          externalNodes,
          { x: Math.round(overallMinX), y: Math.round(overallMinY) },
          { w: blockW, h: blockH },
          56,
          s.expandedIds,
          extraGroupObstacles,
        )
        shiftX = Math.round(safePos.x - overallMinX)
        shiftY = Math.round(safePos.y - overallMinY)
      }
    }

    set((cur) => ({
      nodes: cur.nodes.map((n) => {
        const u = nodePatches.get(n.id)
        if (!u) return n
        return {
          ...n,
          x: u.x + shiftX,
          y: u.y + shiftY,
          ...(u.w != null ? { w: u.w } : {}),
        }
      }),
      annotations:
        annPatches.size > 0
          ? cur.annotations.map((a) => {
              const p = annPatches.get(a.id)
              if (!p) return a
              return {
                ...a,
                x: p.x + shiftX,
                y: p.y + shiftY,
                ...(p.w != null ? { w: p.w } : {}),
              }
            })
          : cur.annotations,
    }))
    void get().persistGraph()
    get().requestCamera({ kind: 'fit_all' })
    return scope.length
  },

  runNode: async (nodeId, opts) => {
    const s = get()
    const pid = s.projectId
    const node = s.nodes.find((n) => n.id === nodeId)
    if (!pid || !node || node.type !== 'tool' || !node.params) return false

    const isProcess = node.toolId === 'image.process' || node.toolId === 'video.process'
    const subTool = isProcess ? String(node.params.extra?.subTool || 'edit') : ''
    const extraObj = (node.params.extra || {}) as Record<string, unknown>

    const upstreamIds = s.edges.filter((e) => e.to === nodeId).map((e) => e.from)
    const upstreamNodes = upstreamIds
      .map((id) => s.nodes.find((n) => n.id === id))
      .filter((n): n is FlowCanvasNode => Boolean(n))

    // 图像处理节点本地 0 算力直出通道：画面裁切（crop）与手动调色（color_grade / custom）
    // 非破坏性原则：优先始终基于显式 baseImage 上游原图计算，避免重复裁切/叠强调色毁损原图
    if (
      node.toolId === 'image.process' &&
      (subTool === 'crop' || (subTool === 'color_grade' && String(extraObj.cgTab || 'reference') === 'custom'))
    ) {
      const bindingsLocal = resolveFlowInputBindings(node, upstreamNodes)
      const baseBinding = bindingsLocal.find((b) => b.param.key === 'baseImage')
      const srcNode = baseBinding?.nodes?.[0] || upstreamNodes.find((u) => u.kind === 'IMAGE' && u.outputUrl)
      const srcUrl = srcNode?.outputUrl || (node.status === 'done' && node.outputUrl) || ''
      if (!srcUrl) {
        useCanvasUiStore.getState().showToast('请先接入底图再执行处理')
        return false
      }
      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const im = new Image()
          im.crossOrigin = 'anonymous'
          im.onload = () => resolve(im)
          im.onerror = () => reject(new Error('底图加载失败'))
          im.src = resolveMediaUrl(srcUrl)
        })
        const nw = img.naturalWidth || 1024
        const nh = img.naturalHeight || 576
        const outCanvas = document.createElement('canvas')
        if (subTool === 'crop') {
          const cropState = resolveCropState(extraObj, { w: nw, h: nh })
          const rotCanvas = document.createElement('canvas')
          const quarter = cropState.rotate === 90 || cropState.rotate === 270
          rotCanvas.width = quarter ? nh : nw
          rotCanvas.height = quarter ? nw : nh
          const rctx = rotCanvas.getContext('2d')!
          rctx.translate(rotCanvas.width / 2, rotCanvas.height / 2)
          rctx.scale(cropState.flipH ? -1 : 1, cropState.flipV ? -1 : 1)
          rctx.rotate((cropState.rotate * Math.PI) / 180)
          rctx.drawImage(img, -nw / 2, -nh / 2, nw, nh)

          const sx = Math.round(cropState.rect.x * rotCanvas.width)
          const sy = Math.round(cropState.rect.y * rotCanvas.height)
          const sw = Math.max(1, Math.round(cropState.rect.w * rotCanvas.width))
          const sh = Math.max(1, Math.round(cropState.rect.h * rotCanvas.height))
          outCanvas.width = sw
          outCanvas.height = sh
          outCanvas.getContext('2d')!.drawImage(rotCanvas, sx, sy, sw, sh, 0, 0, sw, sh)
        } else {
          outCanvas.width = nw
          outCanvas.height = nh
          const ctx = outCanvas.getContext('2d')!
          const bri = Number(extraObj.cgBrightness ?? extraObj.cgExposure ?? 0)
          const con = Number(extraObj.cgContrast ?? 0)
          const sat = Number(extraObj.cgSaturation ?? 0)
          const warm = Number(extraObj.cgWarmth ?? 0)
          const hi = Number(extraObj.cgHighlights ?? 0)
          const sh = Number(extraObj.cgShadows ?? 0)
          const effBri = Math.max(0.2, 1 + (bri + hi * 0.25 + sh * 0.25) / 140)
          const effCon = Math.max(0.2, 1 + (con + hi * 0.15 - sh * 0.18) / 140)
          const parts = [`brightness(${effBri.toFixed(2)})`, `contrast(${effCon.toFixed(2)})`]
          if (sat !== 0) parts.push(`saturate(${Math.max(0, 1 + sat / 100).toFixed(2)})`)
          if (warm > 0) parts.push(`sepia(${(warm / 180).toFixed(2)})`)
          if (warm < 0) parts.push(`hue-rotate(${Math.round(warm * 0.35)}deg)`)
          ctx.filter = parts.join(' ')
          ctx.drawImage(img, 0, 0, nw, nh)
        }
        const blob = await new Promise<Blob | null>((res) => outCanvas.toBlob(res, 'image/png'))
        if (!blob) throw new Error('图像导出失败')
        const up = await useCanvasVaultStore.getState().uploadEphemeralBlob(blob, `${subTool}-${Date.now()}.png`)
        if (!up) throw new Error('上传处理结果失败')
        get().updateNode(nodeId, {
          outputFileRef: up.fileRef,
          outputUrl: up.url,
          status: 'done',
          progress: 100,
          errorMsg: null,
        })
        useCanvasUiStore.getState().showToast(subTool === 'crop' ? '已完成本地裁切' : '已完成本地调色')
        return true
      } catch (e: any) {
        useCanvasUiStore.getState().showToast(e?.message || '本地处理失败')
        return false
      }
    }

    const isRunnableTool =
      node.toolId === 'image.generate' ||
      node.toolId === 'video.generate' ||
      node.toolId === 'audio.tts' ||
      (node.toolId === 'image.process' && ['edit', 'outpaint', 'relight', 'upscale', 'color_grade'].includes(subTool)) ||
      (node.toolId === 'video.process' && ['edit', 'enhance'].includes(subTool))

    const modelMeta = findModelCatalogItem(node.params.model)
    const modelReady = !modelMeta || modelMeta.backendReady === true || isProcess || node.toolId === 'audio.tts'
    if (!isRunnableTool || !modelReady) {
      const hint =
        node.toolId === 'video.process' && (subTool === 'lipsync' || subTool === 'character_drive')
          ? `「${node.title}」所需云端驱动适配器暂未接入，可先改用「视频编辑」描述动作/对白`
          : node.toolId === 'video.process' && subTool === 'crop'
            ? '视频裁切请先送入底部剪辑台设置画幅后导出成片'
            : `「${node.title}」当前子工具暂未开放云端执行通道`
      useCanvasUiStore.getState().showToast(hint)
      return false
    }

    // 防空跑保护：若上游存在尚未生成产物的工具节点，直接拦停提醒先跑上游
    const emptyUpstream = upstreamNodes.find(
      (u) => u.type === 'tool' && u.kind !== 'DOCUMENT' && !u.outputUrl && !u.outputFileRef,
    )
    if (emptyUpstream) {
      useCanvasUiStore
        .getState()
        .showToast(`上游节点「${emptyUpstream.title}」尚未生成，请先运行上游节点`)
      return false
    }

    // 拼接上游 TEXT 文本节点上下文（若用户直接连了剧本/大纲卡）
    const upstreamTextContext = upstreamNodes
      .filter((u) => u.kind === 'DOCUMENT' && (u.content || u.excerpt))
      .map((u) => `${u.title}：${(u.content || u.excerpt || '').trim()}`)
      .join('\n')

    const basePrompt = (node.params.prompt || '').trim()
    const relightHint = isProcess && subTool === 'relight' ? compileRelightPromptHint(extraObj) : ''
    const upscaleFactor = String(extraObj.scaleFactor || '2x')
    const upscaleHint =
      node.toolId === 'image.process' && subTool === 'upscale'
        ? `保持原图主体、构图与色彩完全一致，以 ${upscaleFactor} 精细超清标准提升纹理清晰度（锐化${Number(extraObj.upscaleSharpen ?? extraObj.sharpness ?? 40)}%，平滑${Number(extraObj.upscaleSmooth ?? 30)}%，去压缩伪影${Number(extraObj.upscaleFixCompression ?? 35)}%）。`
        : ''
    const videoEnhanceHint =
      node.toolId === 'video.process' && subTool === 'enhance'
        ? `保持原视频内容与运动轨迹完全一致，以 ${String(extraObj.vScale || '2x')} 超分（目标帧率${String(extraObj.targetFps || '原帧率')}，锐化${Number(extraObj.vSharpen ?? 35)}%，降噪${Number(extraObj.vDenoise ?? 40)}%${extraObj.deflicker !== false ? '，去闪烁防抖' : ''}）。`
        : ''
    const cgRefStrength = Math.max(10, Math.min(100, Number(extraObj.cgRefStrength ?? 75)))
    const colorGradeHint =
      node.toolId === 'image.process' && subTool === 'color_grade'
        ? `保持原图主体、构图与细节完全不变，以 ${cgRefStrength}% 的迁移强度参考调色图（refStyle）的色调、对比度与电影光影氛围。`
        : ''
    const processAutoHint =
      isProcess && !basePrompt
        ? subTool === 'upscale'
          ? upscaleHint
          : subTool === 'enhance'
            ? videoEnhanceHint
            : subTool === 'outpaint'
              ? '自然延展原图边缘画面，保持光影、透视与画风完全连贯。'
              : subTool === 'relight'
                ? relightHint || '保持原图主体结构与姿态不变，重新打造电影级质感布光与立体阴影。'
                : subTool === 'color_grade'
                  ? colorGradeHint
                  : ''
        : ''

    const prompt = basePrompt || processAutoHint || upstreamTextContext.slice(0, 600)
    if (!prompt) {
      useCanvasUiStore.getState().showToast(
        node.toolId === 'audio.tts'
          ? `请先为「${node.title}」填写配音台词`
          : `请先为「${node.title}」填写或口述提示词`,
      )
      return false
    }

    const bindings = resolveFlowInputBindings(node, upstreamNodes)
    const hasRefStyle = (bindings.find((b) => b.param.key === 'refStyle')?.nodes || []).length > 0

    // 参考调色防空跑守卫：仅当未接 refStyle 参考图且无文字调色指令时拦停；有 basePrompt 则放行走云端指令调色
    if (
      node.toolId === 'image.process' &&
      subTool === 'color_grade' &&
      String(extraObj.cgTab || 'reference') !== 'custom' &&
      !hasRefStyle &&
      !basePrompt
    ) {
      useCanvasUiStore.getState().showToast('参考调色需先在「调色参考」槽位接入一张风格参考图')
      return false
    }

    // 提前解析最终生效模型与视频生成模式，确保参考素材组装严格服从用户选择的模式（reference / first-frame / first-last-frame）
    const effectiveModel = isProcess
      ? node.kind === 'VIDEO'
        ? 'doubao-seedance-2-5-260628'
        : 'doubao-seedream-5-5-261028'
      : node.toolId === 'audio.tts'
        ? node.params.model || 'doubao-seed-audio-1-5-261128'
        : node.params.model
    const mediaType = node.kind === 'VIDEO' ? 'VIDEO' : node.kind === 'AUDIO' ? 'AUDIO' : 'IMAGE'
    const activeSpec =
      mediaType === 'VIDEO' || mediaType === 'IMAGE'
        ? getModelParamSpec(effectiveModel, mediaType)
        : null
    const explicitVideoMode =
      mediaType === 'VIDEO' && node.toolId === 'video.generate' && activeSpec
        ? resolveVideoModeForSpec(node.params.mode, activeSpec)
        : undefined

    const referenceFileRefs: string[] = []
    const referenceLabels: string[] = []
    let hasStartFrame = false
    let hasEndFrame = false
    let hasRefVideo = false
    let hasExtraRefImage = false
    let startEntry: { ref: string; label: string } | null = null
    let endEntry: { ref: string; label: string } | null = null

    if (explicitVideoMode === 'reference') {
      // 全能参考模式：严格保留全部上游参考素材（图片/视频/音频），绝不按首尾帧截断，也不误贴 [首帧]/[尾帧] 标签
      for (const u of upstreamNodes) {
        if (u.kind === 'DOCUMENT') continue
        let ref = u.outputFileRef || ''
        if (!ref && u.outputUrl && u.outputUrl.startsWith('/')) {
          const mat = await useCanvasVaultStore.getState().materializeLocalAssetUrl(u.outputUrl)
          if (mat?.fileRef) {
            ref = mat.fileRef
            get().updateNode(u.id, { outputFileRef: mat.fileRef }, { skipUndo: true })
          }
        }
        if (!ref) continue
        const roleZh = u.kind === 'VIDEO' ? '参考视频' : u.kind === 'AUDIO' ? '参考音频' : '参考图'
        if (u.kind === 'VIDEO') hasRefVideo = true
        referenceFileRefs.push(ref)
        referenceLabels.push(`[${roleZh}] ${u.title || ''}`.trim())
      }
    } else if (explicitVideoMode === 'first-frame' || explicitVideoMode === 'first-last-frame') {
      // 首帧 / 首尾帧模式：按上游图片顺序取首帧（及尾帧），仅接受图片输入
      const imgEntries: Array<{ ref: string; title: string }> = []
      for (const u of upstreamNodes) {
        if (u.kind !== 'IMAGE') continue
        let ref = u.outputFileRef || ''
        if (!ref && u.outputUrl && u.outputUrl.startsWith('/')) {
          const mat = await useCanvasVaultStore.getState().materializeLocalAssetUrl(u.outputUrl)
          if (mat?.fileRef) {
            ref = mat.fileRef
            get().updateNode(u.id, { outputFileRef: mat.fileRef }, { skipUndo: true })
          }
        }
        if (!ref) continue
        imgEntries.push({ ref, title: u.title || '' })
      }
      if (imgEntries.length >= 1) {
        hasStartFrame = true
        referenceFileRefs.push(imgEntries[0].ref)
        referenceLabels.push(`[首帧] ${imgEntries[0].title}`.trim())
      }
      if (explicitVideoMode === 'first-last-frame' && imgEntries.length >= 2) {
        hasEndFrame = true
        referenceFileRefs.push(imgEntries[1].ref)
        referenceLabels.push(`[尾帧] ${imgEntries[1].title}`.trim())
      }
      const maxImgs = explicitVideoMode === 'first-last-frame' ? 2 : 1
      if (imgEntries.length > maxImgs) {
        hasExtraRefImage = true
      }
    } else {
      for (const b of bindings) {
        if (b.param.action) continue
        const slotZh = SLOT_ZH_LABEL[b.param.key] || b.param.label || ''
        for (const u of b.nodes) {
          if (u.kind === 'DOCUMENT') continue
          let ref = u.outputFileRef || ''
          if (!ref && u.outputUrl && u.outputUrl.startsWith('/')) {
            const mat = await useCanvasVaultStore.getState().materializeLocalAssetUrl(u.outputUrl)
            if (mat?.fileRef) {
              ref = mat.fileRef
              get().updateNode(u.id, { outputFileRef: mat.fileRef }, { skipUndo: true })
            }
          }
          if (!ref) continue
          const lbl = slotZh ? `[${slotZh}] ${u.title || ''}`.trim() : (u.title || '')
          if (b.param.key === 'startFrame') {
            hasStartFrame = true
            startEntry = { ref, label: lbl }
          } else if (b.param.key === 'endFrame') {
            hasEndFrame = true
            endEntry = { ref, label: lbl }
          } else {
            if (b.param.key === 'refVideo' || u.kind === 'VIDEO') hasRefVideo = true
            if (b.param.key === 'refImage' && u.kind === 'IMAGE') hasExtraRefImage = true
            referenceFileRefs.push(ref)
            referenceLabels.push(lbl)
          }
        }
      }

      if (startEntry && endEntry) {
        referenceFileRefs.unshift(startEntry.ref, endEntry.ref)
        referenceLabels.unshift(startEntry.label, endEntry.label)
      } else {
        if (endEntry) {
          referenceFileRefs.unshift(endEntry.ref)
          referenceLabels.unshift(endEntry.label)
        }
        if (startEntry) {
          referenceFileRefs.unshift(startEntry.ref)
          referenceLabels.unshift(startEntry.label)
        }
      }
    }

    // 处理节点底图 URL 与 fileRef（显式优先 baseImage / srcVideo 槽位，防止误拿参考图当底图）
    const baseSlotNode = bindings.find((b) => b.param.key === 'baseImage' || b.param.key === 'srcVideo')?.nodes?.[0]
    const fallbackImgUpstream = upstreamNodes.find((u) => u.kind === 'IMAGE' && u.outputUrl)
    const primaryStageUrl =
      baseSlotNode?.outputUrl ||
      (node.status === 'done' && node.outputUrl) ||
      fallbackImgUpstream?.outputUrl ||
      ''
    let primaryStageRef =
      baseSlotNode?.outputFileRef ||
      (node.status === 'done' && node.outputFileRef) ||
      fallbackImgUpstream?.outputFileRef ||
      ''
    // 在已完成节点上直接局部编辑且无上游底图连线时，确保把当前成图作为原图送入参考队列首位
    if (
      node.toolId === 'image.process' &&
      subTool === 'edit' &&
      !baseSlotNode &&
      node.status === 'done' &&
      primaryStageUrl
    ) {
      if (!primaryStageRef && primaryStageUrl.startsWith('/')) {
        const mat = await useCanvasVaultStore.getState().materializeLocalAssetUrl(primaryStageUrl)
        if (mat?.fileRef) {
          primaryStageRef = mat.fileRef
          get().updateNode(node.id, { outputFileRef: mat.fileRef }, { skipUndo: true })
        }
      }
      if (primaryStageRef && !referenceFileRefs.includes(primaryStageRef)) {
        referenceFileRefs.unshift(primaryStageRef)
        referenceLabels.unshift('[原始底图]')
      }
    }

    // 1. 局部涂抹/框选/打点标定图：前端离屏合成并上传（含反选遮罩与 SVG 1:1 比例笔宽）
    const editAnnots = parseEditAnnotations(extraObj.annotations)
    const editInvertMask =
      Boolean(extraObj.editInvertMask) && editAnnots.some((a) => a.kind === 'brush' || a.kind === 'box')
    const editSpatialHint =
      node.toolId === 'image.process' && subTool === 'edit' && editAnnots.length > 0
        ? compileEditAnnotationsSpatialHint(editAnnots)
        : ''
    let annotatedRef = ''
    if (node.toolId === 'image.process' && subTool === 'edit' && editAnnots.length > 0 && primaryStageUrl) {
      try {
        const blob = await renderEditAnnotationsBlob(primaryStageUrl, editAnnots, editInvertMask)
        if (blob) {
          const up = await useCanvasVaultStore.getState().uploadEphemeralBlob(blob, `edit-annot-${Date.now()}.png`)
          if (up?.fileRef) annotatedRef = up.fileRef
        }
        if (!annotatedRef) {
          useCanvasUiStore.getState().showToast('局部标注图上传未生效，已按方位描述继续编辑')
        }
      } catch (err) {
        console.warn('[flow-canvas] renderEditAnnotationsBlob failed:', err)
        useCanvasUiStore.getState().showToast('局部标注图合成失败，已按方位描述继续编辑')
      }
    }
    if (annotatedRef && !referenceFileRefs.includes(annotatedRef)) {
      referenceFileRefs.push(annotatedRef)
      referenceLabels.push(
        editInvertMask ? '[反选空间遮罩参考] 保护清晰主体，仅重绘外部红色遮罩区' : '[空间标注参考] 彩色涂抹/线框标定区域',
      )
    }

    // 2. 智能扩图外框参考底图合成 + 目标画幅与方向编译 + 无扩展防空跑守卫
    let effectiveAspectRatio = node.params.ratio || '16:9'
    let outpaintDirHint = ''
    if (node.toolId === 'image.process' && subTool === 'outpaint' && primaryStageUrl) {
      try {
        const rendered = await renderOutpaintCanvasBlob(primaryStageUrl, extraObj)
        if (!rendered) {
          useCanvasUiStore.getState().showToast('当前取景框无扩展区域，请拉大或平移取景框后再生成')
          return false
        }
        const up = await useCanvasVaultStore
          .getState()
          .uploadEphemeralBlob(rendered.blob, `outpaint-frame-${Date.now()}.png`)
        if (up?.fileRef) {
          referenceFileRefs.unshift(up.fileRef)
          referenceLabels.unshift('[外扩构图参考] 居中保留原图并填补白边')
        }
        if (rendered.ratioId && rendered.ratioId !== 'original' && rendered.ratioId !== 'custom') {
          effectiveAspectRatio = rendered.ratioId
        }
        outpaintDirHint = rendered.dirHint
      } catch {
        // 回退原图扩图
      }
    }

    let effectivePrompt = prompt
    if (upstreamTextContext && basePrompt && !effectivePrompt.includes(upstreamTextContext.slice(0, 24))) {
      effectivePrompt = `${effectivePrompt}\n（参考设定：${upstreamTextContext.slice(0, 480)}）`
    }
    if (node.toolId === 'image.process' && subTool === 'edit' && editAnnots.length > 0 && referenceFileRefs.length > 0) {
      const rawBaseIdx = primaryStageRef ? referenceFileRefs.indexOf(primaryStageRef) : -1
      const baseImgIdx = rawBaseIdx >= 0 ? rawBaseIdx + 1 : 1
      const rawAnnotIdx = annotatedRef ? referenceFileRefs.indexOf(annotatedRef) : -1
      const annotImgIdx = rawAnnotIdx >= 0 ? rawAnnotIdx + 1 : -1

      // 若用户同时接入了额外的参考图（如换装/道具参考），同步声明其图序，避免模型混淆
      const extraRefDescs: string[] = []
      referenceFileRefs.forEach((_, idx) => {
        const imgNo = idx + 1
        if (imgNo === baseImgIdx || imgNo === annotImgIdx) return
        const lbl = (referenceLabels[idx] || '').trim()
        extraRefDescs.push(lbl ? `图${imgNo}为${lbl}` : `图${imgNo}为附加参考图`)
      })
      const extraRefClause = extraRefDescs.length ? `；${extraRefDescs.join('，')}` : ''

      if (annotImgIdx > 0) {
        effectivePrompt = editInvertMask
          ? `图${baseImgIdx}为干净原始底图，图${annotImgIdx}为反选空间遮罩参考图（未遮罩的清晰区域为需要保护的主体，外部半透明红色遮罩覆盖区域为待重绘区域）${extraRefClause}。请严格保护图${baseImgIdx}中对应图${annotImgIdx}未遮罩的主体/区域（${editSpatialHint}）的构图、形态、细节与光影完全不变，仅按以下要求重绘外部被红色遮罩覆盖的区域：${effectivePrompt}。最终成图必须基于图${baseImgIdx}自然融合，严禁残留任何半透明红色遮罩、虚线框或编号文字标签。`
          : `图${baseImgIdx}为干净原始底图，图${annotImgIdx}为仅用于标定编辑位置的参考图（其中的彩色半透明涂抹、线框、圆点与编号标签均为位置标记）${extraRefClause}。请严格保持图${baseImgIdx}中未标注区域的构图、主体、背景与光影完全不变，仅按以下要求修改图${annotImgIdx}中标定的局部区域（${editSpatialHint}）：${effectivePrompt}。最终成图必须基于图${baseImgIdx}自然融合，严禁残留任何彩色涂抹色块、线框、圆点或编号文字标签。`
      } else if (editSpatialHint) {
        effectivePrompt = editInvertMask
          ? `图${baseImgIdx}为原始底图${extraRefClause}。请严格保护图${baseImgIdx}中以下主体/区域完全不变（${editSpatialHint}），仅按以下要求重绘其余外部区域：${effectivePrompt}。`
          : `图${baseImgIdx}为原始底图${extraRefClause}。请严格保持图${baseImgIdx}其他区域的构图、主体、背景与光影完全不变，仅按以下要求修改指定局部位置（${editSpatialHint}）：${effectivePrompt}。`
      }
    }
    if (relightHint && basePrompt) {
      effectivePrompt = `${effectivePrompt}。${relightHint}`
    }
    if (outpaintDirHint) {
      effectivePrompt = `${outpaintDirHint}。${effectivePrompt}`
    }
    if (upscaleHint && basePrompt) {
      effectivePrompt = `${effectivePrompt}。${upscaleHint}`
    }
    if (videoEnhanceHint && basePrompt) {
      effectivePrompt = `${effectivePrompt}。${videoEnhanceHint}`
    }
    if (colorGradeHint && basePrompt && hasRefStyle && String(extraObj.cgTab || 'reference') !== 'custom') {
      effectivePrompt = `${effectivePrompt}。${colorGradeHint}`
    }

    const markedRef = upstreamNodes.find((u) => u.markInSec != null && u.markOutSec != null)
    const markSrc = node.markInSec != null && node.markOutSec != null ? node : markedRef
    if (markSrc && markSrc.markInSec != null && markSrc.markOutSec != null) {
      const tag = `[${markSrc.markInSec.toFixed(1)}s–${markSrc.markOutSec.toFixed(1)}s]`
      if (!effectivePrompt.includes(tag) && !effectivePrompt.includes(`${markSrc.markInSec.toFixed(1)}s`)) {
        effectivePrompt = `${effectivePrompt}（重点修改区间 ${tag}）`
      }
    }

    // 补齐单首帧模型 / 首帧模式多余图 / 配音参考音频的诚实提示
    if (node.toolId === 'video.generate') {
      const isSingleFirstFrameModel = SINGLE_FIRST_FRAME_VIDEO_MODELS.has(
        (effectiveModel || '').trim().toLowerCase(),
      )
      if (isSingleFirstFrameModel && hasExtraRefImage) {
        useCanvasUiStore
          .getState()
          .showToast('当前模型仅支持单首帧，多余参考图已忽略（多图参考请切海螺 H3 或即梦 2.6）')
      } else if ((explicitVideoMode === 'first-frame' || explicitVideoMode === 'first-last-frame') && hasExtraRefImage) {
        useCanvasUiStore
          .getState()
          .showToast(
            explicitVideoMode === 'first-last-frame'
              ? '首尾帧模式仅取前 2 张图片，多余图片已忽略'
              : '首帧模式仅取第 1 张图片，多余图片已忽略',
          )
      }
    } else if (node.toolId === 'audio.tts' && referenceFileRefs.length > 0) {
      useCanvasUiStore
        .getState()
        .showToast('豆包语音当前暂以默认音色合成，参考音轨待上游开放')
    }

    // 提交前按当前模型真实能力矩阵收敛清晰度与画幅，杜绝历史旧节点残留非法参数（如 Seedance 2.6 发 480P）
    const rawRes =
      node.toolId === 'image.process' && subTool === 'upscale'
        ? '2K'
        : node.params.resolution || (node.kind === 'VIDEO' ? '768P' : '2K')
    const effectiveResolution = activeSpec ? clampResolutionToSpec(rawRes, activeSpec) : rawRes
    if (activeSpec && activeSpec.aspects.length > 0) {
      const ratioOk =
        effectiveAspectRatio === 'auto'
          ? Boolean(activeSpec.allowAutoAspect)
          : activeSpec.aspects.includes(effectiveAspectRatio)
      if (!ratioOk) {
        effectiveAspectRatio = activeSpec.aspects.includes('16:9') ? '16:9' : activeSpec.aspects[0]
      }
    }

    const latestState = get()
    const inputSig = computeUpstreamSignature(nodeId, latestState.nodes, latestState.edges)

    if (!opts?.skipPrePersist) {
      await get().persistGraph({ immediate: true })
    }

    set((cur) => ({
      nodes: cur.nodes.map((n) =>
        n.id === nodeId
          ? {
              ...n,
              draft: false,
              status: 'running',
              progress: 10,
              errorMsg: null,
              lastRunInputSignature: inputSig,
            }
          : n,
      ),
    }))
    startSyntheticProgress(nodeId)

    const personalizationMuted = usePersonalizationStore.getState().isProjectMuted(pid)
    const effectiveDurationSec =
      mediaType === 'VIDEO' && node.params.durationSec === -1 && activeSpec?.supportsAutoDuration
        ? -1
        : node.params.durationSec && node.params.durationSec > 0
          ? node.params.durationSec
          : 5

    try {
      const res = await api<{ jobId: number }>(`/api/workshop/projects/${pid}/workspace/workflow/run-node`, {
        method: 'POST',
        body: JSON.stringify({
          wfNodeId: nodeId,
          toolId: node.toolId,
          mediaType,
          mode: explicitVideoMode,
          prompt: effectivePrompt,
          model: effectiveModel,
          aspectRatio: effectiveAspectRatio,
          resolution: effectiveResolution,
          durationSec: effectiveDurationSec,
          audioOn: node.params.audioOn !== false,
          hasStartFrame,
          hasEndFrame,
          hasRefVideo,
          referenceFileRefs,
          referenceLabels,
          skillIds: mediaType === 'AUDIO' ? [] : (node.params.skills || []).map((sk) => sk.id),
          personalizationMuted,
        }),
      })
      set((cur) => ({
        nodes: cur.nodes.map((n) =>
          n.id === nodeId ? { ...n, jobId: res.jobId, status: 'running' } : n,
        ),
      }))
      return true
    } catch (e: any) {
      stopSyntheticProgress(nodeId)
      const msg = e?.message || '提交生成任务失败'
      set((cur) => ({
        nodes: cur.nodes.map((n) =>
          n.id === nodeId ? { ...n, status: 'error', errorMsg: msg, progress: 0, jobId: null } : n,
        ),
      }))
      useCanvasUiStore.getState().showToast(msg)
      return false
    }
  },

  runNodesBatch: async (nodeIds) => {
    const unique = Array.from(new Set(nodeIds))
    if (unique.length > 0) {
      await get().persistGraph({ immediate: true })
    }
    const results = await Promise.all(unique.map((id) => get().runNode(id, { skipPrePersist: true })))
    const submitted = results.filter(Boolean).length
    const failed = results.length - submitted
    if (submitted > 0) {
      useCanvasUiStore
        .getState()
        .showToast(`已并行提交 ${submitted} 个生成任务${failed > 0 ? `（${failed} 个跳过）` : ''}`)
    }
    return { submitted, failed }
  },

  cancelNodeRun: async (nodeId) => {
    const node = get().nodes.find((n) => n.id === nodeId)
    if (!node?.jobId) return
    try {
      await api(`/api/workshop/jobs/${node.jobId}/cancel`, { method: 'POST' })
      stopSyntheticProgress(nodeId)
      set((cur) => ({
        nodes: cur.nodes.map((n) =>
          n.id === nodeId ? { ...n, status: 'idle', jobId: null, progress: 0 } : n,
        ),
      }))
      useCanvasUiStore.getState().showToast(`已取消任务：${node.title}`)
    } catch (e: any) {
      useCanvasUiStore.getState().showToast(e?.message || '取消任务失败')
    }
  },

  archiveNodeToVault: async (nodeId, mode, parentId = null) => {
    const s = get()
    const node = s.nodes.find((n) => n.id === nodeId)
    if (!node) return null

    // 支持一等公民 DOCUMENT 文本卡（L0 概念 / L0.5 剧本）正式入库或覆盖更新素材库文档
    if (node.kind === 'DOCUMENT') {
      const vaultStore = useCanvasVaultStore.getState()
      const markdown = node.content ?? node.excerpt ?? ''
      const existingVaultId = getVaultPointerId(node)
      let saved: WorkspaceNode | null = null
      if (mode === 'overwrite' && existingVaultId != null) {
        const existing = vaultStore.materials.find((m) => m.id === existingVaultId)
        saved = await vaultStore.updateVaultNode(existingVaultId, {
          title: node.title || '未命名文档',
          content: { ...(existing?.content || {}), docKind: 'NOTE', markdown },
        })
        if (saved) useCanvasUiStore.getState().showToast(`已覆盖更新素材文档：${saved.title}`)
      } else {
        saved = await vaultStore.createVaultDoc(node.title || '未命名文档', parentId, markdown)
        if (saved) useCanvasUiStore.getState().showToast(`已存入项目正式素材：${saved.title}`)
      }
      if (saved) {
        set((cur) => ({
          nodes: cur.nodes.map((n) =>
            n.id === nodeId
              ? {
                  ...n,
                  materialNodeId: saved!.id,
                  vaultNodeId: saved!.id,
                  savedInLib: true,
                  draft: false,
                }
              : n,
          ),
        }))
        void get().persistGraph()
      }
      return saved
    }

    let fileRef = node.outputFileRef || ''
    let url = node.outputUrl || ''
    if (!fileRef && url && url.startsWith('/')) {
      const mat = await useCanvasVaultStore.getState().materializeLocalAssetUrl(url)
      if (mat) {
        fileRef = mat.fileRef
        url = mat.url
      }
    }
    if (!fileRef) {
      useCanvasUiStore.getState().showToast('该节点尚无已生成的正式媒体文件')
      return null
    }
    const upstreamIds = s.edges.filter((e) => e.to === nodeId).map((e) => e.from)
    const upstreamNodes = upstreamIds
      .map((id) => s.nodes.find((n) => n.id === id))
      .filter((n): n is FlowCanvasNode => Boolean(n))
    const recipeSnapshot: SingleNodeRecipeSnapshot | null =
      node.type === 'tool' && node.params
        ? {
            toolId: node.toolId || 'image.generate',
            toolLabel: node.title,
            kind: node.kind,
            color: node.color,
            inColor: node.inColor,
            spatial: node.spatial,
            model: node.params.model,
            ratio: node.params.ratio,
            resolution: node.params.resolution,
            durationSec: node.params.durationSec,
            cost: node.lastCost ?? node.params.cost,
            prompt: node.params.prompt,
            inputNodeIds: upstreamNodes
              .map((u) => u.materialNodeId)
              .filter((id): id is number => id != null),
            inputFileRefs: upstreamNodes
              .map((u) => u.outputFileRef)
              .filter((r): r is string => Boolean(r)),
            createdAt: new Date().toISOString(),
          }
        : null

    const kind: 'IMAGE' | 'VIDEO' | 'AUDIO' =
      node.kind === 'VIDEO' ? 'VIDEO' : node.kind === 'AUDIO' ? 'AUDIO' : 'IMAGE'
    const saved = await useCanvasVaultStore.getState().archiveCanvasOutputToVault({
      title: node.title,
      kind,
      fileRef,
      url,
      recipeSnapshot,
      overwriteNodeId: mode === 'overwrite' ? node.materialNodeId : null,
      parentId: mode === 'overwrite' ? undefined : parentId,
    })
    if (saved) {
      set((cur) => ({
        nodes: cur.nodes.map((n) =>
          n.id === nodeId
            ? {
                ...n,
                materialNodeId: saved.id,
                vaultNodeId: saved.id,
                savedInLib: true,
                draft: false,
                outputFileRef: fileRef,
                outputUrl: url,
              }
            : n,
        ),
      }))
      void get().persistGraph()
    }
    return saved
  },

  applyServerRunEvent: (ev, payload) => {
    const wfNodeId = String(payload?.wfNodeId || '')
    if (!wfNodeId) return
    if (ev === 'job_submitted') {
      startSyntheticProgress(wfNodeId)
      set((s) => ({
        nodes: s.nodes.map((n) =>
          n.id === wfNodeId
            ? { ...n, status: 'running', jobId: Number(payload.jobId) || n.jobId, errorMsg: null, progress: Math.max(12, n.progress || 12) }
            : n,
        ),
      }))
      return
    }
    stopSyntheticProgress(wfNodeId)
    if (ev === 'job_succeeded') {
      const ref = String(payload.outputFileRef || '')
      const url = String(payload.outputUrl || (ref ? `/api/files/${ref}` : ''))
      const cost = Number(payload.cost || 0)
      set((s) => ({
        nodes: s.nodes.map((n) =>
          n.id === wfNodeId
            ? {
                ...n,
                status: 'done',
                progress: 100,
                outputFileRef: ref || n.outputFileRef,
                outputUrl: url || n.outputUrl,
                outputUpdatedAt: Date.now(),
                lastCost: cost || n.lastCost,
                errorMsg: null,
                jobId: null,
              }
            : n,
        ),
        edges: s.edges.map((e) => (e.to === wfNodeId ? { ...e, status: 'active' } : e)),
      }))
      void get().persistGraph()
      void useCanvasVaultStore.getState().refreshCredits()
      const node = get().nodes.find((n) => n.id === wfNodeId)
      if (node) useCanvasUiStore.getState().showToast(`暗房曝光完成：${node.title}`)
      return
    }
    if (ev === 'job_failed') {
      set((s) => ({
        nodes: s.nodes.map((n) =>
          n.id === wfNodeId
            ? {
                ...n,
                status: 'error',
                progress: 0,
                errorMsg: String(payload.errorMsg || '生成失败，请重试或切换模型'),
                jobId: null,
              }
            : n,
        ),
      }))
      return
    }
    if (ev === 'job_cancelled') {
      set((s) => ({
        nodes: s.nodes.map((n) =>
          n.id === wfNodeId ? { ...n, status: 'idle', progress: 0, jobId: null } : n,
        ),
      }))
    }
  },
}))
