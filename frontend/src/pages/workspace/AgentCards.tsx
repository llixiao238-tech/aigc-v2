import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  Box,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Eye,
  FileText,
  Film,
  Folder,
  Image as ImageIcon,
  Layers,
  ListOrdered,
  Loader2,
  Music,
  Play,
  Video,
  Wrench,
  XCircle,
} from 'lucide-react'
import { getPrimaryTake, type WorkspaceNode } from './types'
import { api } from '../../api/client'
import type {
  ApprovalCardData,
  ApprovalItem,
  ApprovalItemOverride,
  AskUserCardData,
  AvailableModelItem,
  JobBatchCardData,
  PlanStep,
  ReviewReadyCardData,
} from './agentTypes'
import { TOOL_FRIENDLY_NAMES } from './agentTypes'

/* ==================== 1. 阶段执行计划置顶条（默认单行收起，避免遮挡对话） ==================== */
export function PlanChecklistBar({
  steps,
  inCapsule = false,
  onSelectStep,
}: {
  steps: PlanStep[]
  inCapsule?: boolean
  onSelectStep?: (step: PlanStep, index: number) => void
}) {
  const [expanded, setExpanded] = useState(false)
  if (!steps.length) return null
  const doneCount = steps.filter((s) => s.status === 'done').length
  const current = steps.find((s) => s.status === 'in_progress')

  return (
    <div className={`fws-agent-plan ${inCapsule ? 'is-in-capsule' : ''}`}>
      <button type="button" className="fws-agent-plan-head" onClick={() => setExpanded((v) => !v)}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
          {expanded ? <ChevronDown size={13} style={{ flexShrink: 0 }} /> : <ChevronRight size={13} style={{ flexShrink: 0 }} />}
          <Layers size={12.5} style={{ color: 'var(--ws-accent)', flexShrink: 0 }} />
          <span style={{ fontWeight: 600, color: inCapsule ? '#eef1f5' : 'var(--ws-text-1)', flexShrink: 0 }}>任务计划</span>
          {current && !expanded && (
            <span style={{ color: inCapsule ? 'rgba(238, 241, 245, 0.76)' : 'var(--ws-text-2)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              · {current.title}
            </span>
          )}
        </span>
        <span className="fws-mono" style={{ fontSize: 11, color: 'var(--ws-accent)', flexShrink: 0 }}>
          {doneCount}/{steps.length}
        </span>
      </button>
      <div className={`fws-capsule-reveal ${expanded ? 'is-open' : ''}`}>
        <div className="fws-capsule-reveal-inner">
          <div className="fws-agent-plan-list">
            {steps.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                className={`fws-agent-plan-item is-${s.status} ${onSelectStep ? 'is-clickable' : ''}`}
                title={onSelectStep ? `跳转到「${s.title}」开头` : undefined}
                onClick={() => {
                  if (!onSelectStep) return
                  onSelectStep(s, idx)
                  setExpanded(false)
                }}
              >
                {s.status === 'done' && <CheckCircle2 size={12.5} style={{ color: 'var(--ws-accent)', flexShrink: 0 }} />}
                {s.status === 'in_progress' && <Loader2 size={12.5} className="fws-spin" style={{ color: 'var(--ws-accent)', flexShrink: 0 }} />}
                {s.status === 'pending' && <Circle size={12} style={{ color: 'var(--ws-text-3)', flexShrink: 0 }} />}
                {s.status === 'skipped' && <XCircle size={12} style={{ color: 'var(--ws-text-3)', flexShrink: 0 }} />}
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.title}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

function shortToolName(name: string): string {
  const mapped = TOOL_FRIENDLY_NAMES[name]
  if (mapped) return mapped
  return name.length > 4 ? name.slice(0, 4) : name
}

/* ==================== 2. 折叠思考链 + 工具调用轨迹 ==================== */
export function ThinkingAndToolTrace({
  reasoning,
  toolCalls,
  streaming,
  thinkingActive,
  durationSec,
}: {
  reasoning?: string | null
  toolCalls?: Array<{ id?: string; name: string; status?: 'running' | 'done' }>
  streaming?: boolean
  thinkingActive?: boolean
  durationSec?: number
}) {
  const [open, setOpen] = useState(false)
  const hasReasoning = Boolean(reasoning && reasoning.trim())

  const dedupedTools = useMemo(() => {
    if (!toolCalls || toolCalls.length === 0) return []
    const map = new Map<string, { id?: string; name: string; status?: 'running' | 'done' }>()
    for (const tc of toolCalls) {
      const existing = map.get(tc.name)
      if (!existing) {
        map.set(tc.name, tc)
      } else if (tc.status === 'running' && existing.status !== 'running') {
        map.set(tc.name, tc)
      }
    }
    return Array.from(map.values())
  }, [toolCalls])

  const hasTools = dedupedTools.length > 0
  if (!hasReasoning && !hasTools) return null

  const isStillThinking = Boolean(thinkingActive ?? (streaming && hasReasoning && !hasTools))
  const effectiveSec =
    typeof durationSec === 'number' && durationSec > 0
      ? Math.round(durationSec)
      : hasReasoning
        ? Math.max(1, Math.round(reasoning!.trim().length / 45))
        : 1

  const headerLabel = isStillThinking ? `思考中 ${effectiveSec} 秒` : `已思考 ${effectiveSec} 秒`

  return (
    <div className="fws-agent-trace">
      <button type="button" className="fws-agent-think-toggle" onClick={() => setOpen((v) => !v)}>
        <span>{headerLabel}</span>
        <ChevronDown size={13} className={`fws-agent-think-chevron ${open ? 'is-open' : ''}`} />
      </button>

      {open && (
        <div className="fws-agent-think-expanded">
          {hasTools && (
            <div className="fws-agent-tool-chips">
              {dedupedTools.map((tc, i) => (
                <span
                  key={tc.id || `${tc.name}-${i}`}
                  className={`fws-agent-tool-chip ${tc.status === 'running' ? 'is-running' : ''}`}
                  title={tc.name}
                >
                  {tc.status === 'running' ? (
                    <Loader2 size={10.5} className="fws-spin" />
                  ) : (
                    <Wrench size={10.5} />
                  )}
                  <span>{shortToolName(tc.name)}</span>
                </span>
              ))}
            </div>
          )}
          {hasReasoning && <div className="fws-agent-think-body">{reasoning}</div>}
        </div>
      )}
    </div>
  )
}

/* ==================== 3. 导演澄清选择题卡 ==================== */
export function AskUserCard({
  card,
  submitting,
  onSubmit,
  onRequestComposer,
  composerShown,
}: {
  card: AskUserCardData
  submitting: boolean
  onSubmit: (answers: Record<string, string | string[]>) => void
  onRequestComposer?: () => void
  composerShown?: boolean
}) {
  const [answers, setAnswers] = useState<Record<string, string | string[]>>(() => {
    const init: Record<string, string | string[]> = {}
    for (const q of card.questions) {
      if (card.answers && card.answers[q.id] != null) {
        init[q.id] = card.answers[q.id]
      } else {
        init[q.id] = q.multiSelect ? [] : ''
      }
    }
    return init
  })
  const [customs, setCustoms] = useState<Record<string, string>>({})
  const [stepIdx, setStepIdx] = useState(0)
  const autoNextTimerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (autoNextTimerRef.current) window.clearTimeout(autoNextTimerRef.current)
    }
  }, [])

  const isAnswered = card.status === 'ANSWERED'
  const total = card.questions.length
  const safeStepIdx = Math.min(stepIdx, Math.max(0, total - 1))
  const currentQ = card.questions[safeStepIdx]

  const isQuestionAnswered = (qId: string, multi?: boolean) => {
    const extra = (customs[qId] || '').trim()
    if (extra) return true
    const val = answers[qId]
    if (multi) return Array.isArray(val) && val.length > 0
    return typeof val === 'string' && val.trim().length > 0
  }

  const toggleOption = (qId: string, opt: string, multi?: boolean) => {
    if (isAnswered) return
    if (autoNextTimerRef.current) {
      window.clearTimeout(autoNextTimerRef.current)
      autoNextTimerRef.current = null
    }
    setAnswers((prev) => {
      if (!multi) return { ...prev, [qId]: opt }
      const cur = Array.isArray(prev[qId]) ? (prev[qId] as string[]) : []
      const next = cur.includes(opt) ? cur.filter((x) => x !== opt) : [...cur, opt]
      return { ...prev, [qId]: next }
    })
    // 单选题且非最后一题：作答后自动切换到下一题
    if (!multi && safeStepIdx < total - 1) {
      autoNextTimerRef.current = window.setTimeout(() => {
        setStepIdx((idx) => Math.min(idx + 1, total - 1))
        autoNextTimerRef.current = null
      }, 180)
    }
  }

  const handleConfirm = () => {
    const merged: Record<string, string | string[]> = {}
    for (const q of card.questions) {
      const val = answers[q.id]
      const extra = (customs[q.id] || '').trim()
      if (q.multiSelect) {
        const list = Array.isArray(val) ? [...val] : []
        if (extra) list.push(extra)
        merged[q.id] = list
      } else {
        merged[q.id] = extra || (typeof val === 'string' && val ? val : q.options[0] || '')
      }
    }
    onSubmit(merged)
  }

  const hasCurrentAnswer = currentQ ? isQuestionAnswered(currentQ.id, currentQ.multiSelect) : false

  return (
    <div className={`fws-agent-card ${isAnswered ? 'is-settled' : ''}`}>
      <div className="fws-agent-card-head">
        <span className="fws-agent-card-title">{card.title || '请确认以下创作细节'}</span>
        {isAnswered ? (
          <span className="fws-badge is-seq">已确认</span>
        ) : (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
            {onRequestComposer && (
              <button type="button" className="fws-apv-link" onClick={onRequestComposer}>
                {composerShown ? '收起输入' : '补充说明'}
              </button>
            )}
            {total > 1 && (
              <span className="fws-mono" style={{ fontSize: 11, color: 'var(--ws-text-3)' }}>
                {safeStepIdx + 1} / {total}
              </span>
            )}
          </span>
        )}
      </div>

      {isAnswered ? (
        <div className="fws-agent-q-summary">
          {card.questions.map((q, idx) => {
            const curVal = card.answers?.[q.id]
            const valList = Array.isArray(curVal)
              ? curVal.filter(Boolean)
              : curVal
                ? [String(curVal)]
                : []
            return (
              <div key={q.id} className="fws-agent-q-summary-row">
                <div className="fws-agent-q-summary-q">
                  <span className="fws-mono" style={{ color: 'var(--ws-text-3)', marginRight: 5 }}>
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <span>{q.question}</span>
                </div>
                {valList.length > 0 && (
                  <div className="fws-agent-q-summary-a">
                    {valList.map((v, i) => (
                      <span key={`${v}-${i}`} className="fws-agent-q-answer-pill">
                        {v}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      ) : (
        currentQ && (
          <div className="fws-agent-q-list">
            <div key={currentQ.id} className="fws-agent-q-block">
              <div className="fws-agent-q-label">
                <span className="fws-mono" style={{ color: 'var(--ws-accent)', marginRight: 5 }}>
                  {String(safeStepIdx + 1).padStart(2, '0')}
                </span>
                {currentQ.question}
                {currentQ.multiSelect && (
                  <span style={{ color: 'var(--ws-text-3)', fontSize: 10.5, marginLeft: 5 }}>可多选</span>
                )}
              </div>

              <div className="fws-agent-q-opts">
                {currentQ.options.map((opt) => {
                  const curVal = answers[currentQ.id]
                  const selected = Array.isArray(curVal) ? curVal.includes(opt) : curVal === opt
                  return (
                    <button
                      key={opt}
                      type="button"
                      className={`fws-agent-opt ${selected ? 'is-selected' : ''}`}
                      onClick={() => toggleOption(currentQ.id, opt, currentQ.multiSelect)}
                    >
                      <span>{opt}</span>
                      {selected && <Check size={12} style={{ flexShrink: 0 }} />}
                    </button>
                  )
                })}
              </div>

              {currentQ.allowCustom !== false && (
                <input
                  className="fws-input"
                  style={{ height: 28, fontSize: 11.5, marginTop: 4 }}
                  placeholder="或输入你的自定义补充要求（可选）..."
                  value={customs[currentQ.id] || ''}
                  onChange={(e) => setCustoms((p) => ({ ...p, [currentQ.id]: e.target.value }))}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter' || !hasCurrentAnswer) return
                    e.preventDefault()
                    if (safeStepIdx < total - 1) {
                      setStepIdx((idx) => Math.min(idx + 1, total - 1))
                    } else if (!submitting) {
                      handleConfirm()
                    }
                  }}
                />
              )}
            </div>
          </div>
        )
      )}

      {!isAnswered && (
        <div className="fws-agent-card-foot">
          {safeStepIdx > 0 && (
            <button
              type="button"
              className="fws-btn is-sm is-ghost"
              style={{ marginRight: 'auto' }}
              disabled={submitting}
              onClick={() => setStepIdx((idx) => Math.max(0, idx - 1))}
            >
              上一题
            </button>
          )}
          {safeStepIdx < total - 1 ? (
            <button
              type="button"
              className="fws-btn is-sm is-cta"
              disabled={!hasCurrentAnswer}
              onClick={() => setStepIdx((idx) => Math.min(idx + 1, total - 1))}
            >
              下一题
            </button>
          ) : (
            <button
              type="button"
              className="fws-btn is-sm is-cta"
              disabled={submitting || !hasCurrentAnswer}
              onClick={handleConfirm}
            >
              {submitting ? <Loader2 size={12} className="fws-spin" /> : <Check size={12.5} />}
              确认并继续
            </button>
          )}
        </div>
      )}
    </div>
  )
}

/* ==================== 4. 积分明细审批卡 ==================== */
const APV_ASPECTS = ['16:9', '9:16', '1:1', '4:3', '3:4']
const APV_IMAGE_RESOLUTIONS = ['1K', '2K']
const APV_VIDEO_RESOLUTIONS = ['480P', '768P', '1080P', '2K', '4K']
const APV_MIN_SECONDS = 4
const APV_MAX_SECONDS = 10
const APV_MAX_COUNT = 4
/** 超过该积分或改过参数时，批准前二次确认 */
const APV_CONFIRM_THRESHOLD = 2000

type ApvDraft = {
  prompt?: string
  model?: string
  aspectRatio?: string
  resolution?: string
  durationSec?: number
  count?: number
}

function apvFmt(n: number): string {
  return Number.isFinite(n) ? Math.round(n).toLocaleString('zh-CN') : '0'
}

/** 决定积分的参数指纹：只有它变化才需要重新报价 */
function apvPriceKey(it: ApprovalItem, d?: ApvDraft): string {
  const model = d?.model ?? it.model
  const resolution = d?.resolution ?? it.resolution
  const durationSec = it.mediaType === 'VIDEO' ? d?.durationSec ?? it.durationSec ?? 5 : 0
  const count = it.mediaType === 'IMAGE' ? d?.count ?? it.count ?? 1 : 1
  const refs = it.referenceTitles?.length ?? 0
  return [it.mediaType, model, resolution, durationSec, count, refs].join('|')
}

function renderApvRefThumb(node?: WorkspaceNode) {
  const primary = node ? getPrimaryTake(node) : undefined
  if (primary?.kind === 'IMAGE' && primary.url) return <img src={primary.url} alt="" loading="lazy" />
  if (primary?.kind === 'VIDEO' && primary.url) return <video src={primary.url} muted preload="metadata" />
  if (node?.nodeType === 'GROUP') return <Folder size={13} style={{ color: 'var(--warning, #f59e0b)' }} />
  if (node?.nodeType === 'SEQUENCE') return <ListOrdered size={13} style={{ color: 'var(--ws-accent)' }} />
  if (node?.nodeType === 'DOCUMENT') return <FileText size={13} />
  if (node?.nodeType === 'SCENE_3D') return <Box size={13} style={{ color: '#a855f7' }} />
  if (node?.nodeType === 'EDIT') return <Film size={13} style={{ color: 'var(--ws-accent)' }} />
  if (node?.mediaKind === 'AUDIO' || node?.mediaKind === 'MUSIC') return <Music size={13} style={{ color: 'var(--ws-accent)' }} />
  if (node?.mediaKind === 'VIDEO') return <Video size={13} />
  return <ImageIcon size={13} />
}

export function ApprovalCard({
  card,
  models,
  nodes = [],
  submitting,
  onOpenNode,
  onApprove,
  onReject,
}: {
  card: ApprovalCardData
  models: AvailableModelItem[]
  nodes?: WorkspaceNode[]
  submitting: boolean
  onOpenNode?: (nodeId: number) => void
  onApprove: (
    selectedItemIds: string[],
    itemOverrides: Record<string, ApprovalItemOverride>,
    note?: string,
  ) => void
  onReject: (reason?: string) => void
}) {
  const isPending = card.status === 'PENDING'
  const isRejected = card.status === 'REJECTED'
  // 待审批时固定展开；完成后默认收起，可点击头部展开回看
  const [expanded, setExpanded] = useState(false)
  const [openIds, setOpenIds] = useState<Record<string, boolean>>({})
  const [selected, setSelected] = useState<Record<string, boolean>>(() => {
    const m: Record<string, boolean> = {}
    card.items.forEach((it) => { m[it.itemId] = true })
    return m
  })
  const [drafts, setDrafts] = useState<Record<string, ApvDraft>>({})
  const [quotes, setQuotes] = useState<Record<string, number>>({})
  const [quoting, setQuoting] = useState<Record<string, boolean>>({})
  const [note, setNote] = useState('')
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const showDetails = isPending || expanded
  const fetchedRef = useRef<Record<string, string>>({})
  const itemIdsKey = card.items.map((it) => it.itemId).join(',')

  // 初始以 Agent 预估为准，只有用户改动价格相关参数才请求实时报价
  useEffect(() => {
    const init: Record<string, string> = {}
    card.items.forEach((it) => { init[it.itemId] = apvPriceKey(it) })
    fetchedRef.current = init
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemIdsKey])

  const signatures = useMemo(
    () => card.items.map((it) => apvPriceKey(it, drafts[it.itemId])),
    [card.items, drafts],
  )

  useEffect(() => {
    if (!isPending) return
    const timers: number[] = []
    card.items.forEach((it, idx) => {
      const sig = signatures[idx]
      if (fetchedRef.current[it.itemId] === sig) return
      const d = drafts[it.itemId]
      timers.push(window.setTimeout(() => {
        fetchedRef.current[it.itemId] = sig
        const qs = new URLSearchParams({
          mediaType: it.mediaType === 'IMAGE' ? 'image' : 'video',
          model: d?.model ?? it.model,
          resolution: d?.resolution ?? it.resolution,
          references: String(it.referenceTitles?.length ?? 0),
        })
        if (it.mediaType === 'VIDEO') qs.set('duration', String(d?.durationSec ?? it.durationSec ?? 5))
        if (it.mediaType === 'IMAGE') qs.set('count', String(d?.count ?? it.count ?? 1))
        setQuoting((p) => ({ ...p, [it.itemId]: true }))
        void api<{ tokens?: number }>(`/api/pricing/quote?${qs.toString()}`)
          .then((res) => {
            if (typeof res?.tokens === 'number' && res.tokens > 0) {
              setQuotes((p) => ({ ...p, [it.itemId]: Math.round(res.tokens as number) }))
            }
          })
          .catch(() => { /* 报价失败时沿用 Agent 预估，不阻断审批 */ })
          .finally(() => setQuoting((p) => ({ ...p, [it.itemId]: false })))
      }, 220))
    })
    return () => timers.forEach((t) => window.clearTimeout(t))
  }, [signatures, isPending, card.items, drafts])

  const creditsOf = (it: ApprovalItem) => quotes[it.itemId] ?? it.estimatedCredits ?? 0
  const selectedIds = useMemo(
    () => card.items.filter((it) => selected[it.itemId]).map((it) => it.itemId),
    [card.items, selected],
  )
  const selectedCredits = useMemo(
    () => card.items.filter((it) => selected[it.itemId]).reduce((s, it) => s + creditsOf(it), 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [card.items, selected, quotes],
  )
  const anyQuoting = card.items.some((it) => quoting[it.itemId])
  const allSelected = selectedIds.length === card.items.length

  const overrides = useMemo(() => {
    const out: Record<string, ApprovalItemOverride> = {}
    card.items.forEach((it) => {
      const d = drafts[it.itemId]
      if (!d) return
      const ov: ApprovalItemOverride = {}
      const p = d.prompt?.trim()
      if (p && p !== it.prompt.trim()) ov.prompt = p
      if (d.model && d.model !== it.model) ov.model = d.model
      if (d.aspectRatio && d.aspectRatio !== it.aspectRatio) ov.aspectRatio = d.aspectRatio
      if (d.resolution && d.resolution !== it.resolution) ov.resolution = d.resolution
      if (d.durationSec !== undefined && d.durationSec !== (it.durationSec ?? 5)) ov.durationSec = d.durationSec
      if (d.count !== undefined && d.count !== (it.count ?? 1)) ov.count = d.count
      if (Object.keys(ov).length > 0) out[it.itemId] = ov
    })
    return out
  }, [card.items, drafts])
  // 只有改动了会影响计价的参数（模型 / 清晰度 / 时长 / 数量）才需要二次确认，纯改描述不打扰
  const hasPriceOverrides = Object.values(overrides).some(
    (ov) => ov.model !== undefined || ov.resolution !== undefined || ov.durationSec !== undefined || ov.count !== undefined,
  )
  const blankPromptCount = card.items.filter(
    (it) => selected[it.itemId] && !(drafts[it.itemId]?.prompt ?? it.prompt).trim(),
  ).length
  const needsConfirm = selectedCredits >= APV_CONFIRM_THRESHOLD || hasPriceOverrides

  const resolveRefNode = (title: string): WorkspaceNode | undefined => {
    const clean = title.trim()
    if (!clean) return undefined
    return (
      nodes.find((n) => n.title === clean) ||
      nodes.find((n) => n.title.includes(clean) || clean.includes(n.title))
    )
  }

  const modelName = (id: string) => models.find((m) => m.id === id)?.name || id
  const isDirty = (it: ApprovalItem) => {
    const d = drafts[it.itemId]
    if (!d) return false
    if (d.prompt !== undefined && d.prompt.trim() !== it.prompt.trim()) return true
    if (d.model && d.model !== it.model) return true
    if (d.aspectRatio && d.aspectRatio !== it.aspectRatio) return true
    if (d.resolution && d.resolution !== it.resolution) return true
    if (d.durationSec !== undefined && d.durationSec !== (it.durationSec ?? 5)) return true
    if (d.count !== undefined && d.count !== (it.count ?? 1)) return true
    return false
  }

  const patchDraft = (itemId: string, patch: ApvDraft) => {
    setDrafts((p) => ({ ...p, [itemId]: { ...(p[itemId] || {}), ...patch } }))
  }
  const resetDraft = (itemId: string) => {
    setDrafts((p) => {
      const next = { ...p }
      delete next[itemId]
      return next
    })
  }
  const toggleRow = (itemId: string) => setOpenIds((p) => ({ ...p, [itemId]: !p[itemId] }))
  const setAllSelected = (next: boolean) => {
    const m: Record<string, boolean> = {}
    card.items.forEach((it) => { m[it.itemId] = next })
    setSelected(m)
  }
  const copyPrompt = (itemId: string, text: string) => {
    void navigator.clipboard?.writeText(text).then(() => {
      setCopiedId(itemId)
      window.setTimeout(() => setCopiedId((c) => (c === itemId ? null : c)), 1400)
    }).catch(() => { /* 剪贴板不可用时静默忽略 */ })
  }

  const submitApprove = () => {
    setConfirmOpen(false)
    onApprove(selectedIds, overrides, note.trim() || undefined)
  }
  /** 主按钮：未选任何任务时即「暂不生成」，否则走批准流程 */
  const handlePrimaryClick = () => {
    if (submitting) return
    if (selectedIds.length === 0) {
      onReject(note.trim() || undefined)
      return
    }
    if (blankPromptCount > 0) return
    if (needsConfirm) {
      setConfirmOpen(true)
      return
    }
    submitApprove()
  }

  const titleNode = (
    <span className="fws-agent-card-title fws-apv-title">
      {isPending && <span className="fws-apv-dot" aria-hidden="true" />}
      <span>{card.mediaType === 'VIDEO' ? '视频生成审批' : '图像生成审批'}</span>
    </span>
  )

  return (
    <div className={`fws-agent-card fws-apv ${!isPending ? 'is-settled' : ''}`}>
      {isPending ? (
        <div className="fws-agent-card-head fws-apv-head">
          {titleNode}
          <span className="fws-apv-summary">
            <span className="fws-apv-sum-item">已选 {selectedIds.length}/{card.items.length}</span>
            <span className="fws-apv-sum-sep" aria-hidden="true">·</span>
            <span className="fws-apv-sum-item">
              预计 <strong className={`fws-apv-total ${anyQuoting ? 'is-loading' : ''}`}>{apvFmt(selectedCredits)}</strong> 积分
            </span>
          </span>
        </div>
      ) : (
        <button
          type="button"
          className="fws-agent-card-head fws-agent-approval-head-btn fws-apv-head"
          onClick={() => setExpanded((v) => !v)}
          title={expanded ? '收起生成明细' : '展开查看生成明细'}
        >
          {titleNode}
          <span className="fws-apv-summary">
            <span className={`fws-apv-result ${isRejected ? 'is-rejected' : 'is-approved'}`}>
              {isRejected ? '已取消' : `已批准 ${card.items.length} 项`}
            </span>
            {!isRejected && (
              <span className="fws-apv-sum-item">
                预计 <strong className="fws-apv-total">{apvFmt(card.totalCredits)}</strong> 积分
              </span>
            )}
            <ChevronDown size={13.5} className={`fws-apv-chevron ${expanded ? 'is-open' : ''}`} />
          </span>
        </button>
      )}

      {showDetails && (
        <div className="fws-apv-list">
          {card.items.map((it) => {
            const checked = Boolean(selected[it.itemId])
            const d = drafts[it.itemId]
            const open = Boolean(openIds[it.itemId])
            const model = d?.model ?? it.model
            const aspect = d?.aspectRatio ?? it.aspectRatio
            const resolution = d?.resolution ?? it.resolution
            const durationSec = it.mediaType === 'VIDEO' ? d?.durationSec ?? it.durationSec ?? 5 : 0
            const count = it.mediaType === 'IMAGE' ? d?.count ?? it.count ?? 1 : 1
            const promptValue = d?.prompt ?? it.prompt
            const dirty = isDirty(it)
            const refTitles = it.referenceTitles || []
            const modelOptions = models.some((m) => m.id === model)
              ? models
              : [{ id: model, name: model, spec: '', modality: it.mediaType, provider: '' }, ...models]
            const resOptions = (it.mediaType === 'VIDEO' ? APV_VIDEO_RESOLUTIONS : APV_IMAGE_RESOLUTIONS)
              .includes(resolution)
              ? (it.mediaType === 'VIDEO' ? APV_VIDEO_RESOLUTIONS : APV_IMAGE_RESOLUTIONS)
              : [resolution, ...(it.mediaType === 'VIDEO' ? APV_VIDEO_RESOLUTIONS : APV_IMAGE_RESOLUTIONS)]
            const aspectOptions = APV_ASPECTS.includes(aspect) ? APV_ASPECTS : [aspect, ...APV_ASPECTS]
            const priceChanged =
              d?.model !== undefined ||
              d?.resolution !== undefined ||
              d?.durationSec !== undefined ||
              d?.count !== undefined

            return (
              <div key={it.itemId} className={`fws-apv-row ${open ? 'is-open' : ''} ${checked ? '' : 'is-off'}`}>
                <div className="fws-apv-row-main">
                  {isPending && (
                    <input
                      type="checkbox"
                      className="fws-apv-check"
                      checked={checked}
                      onChange={(e) => setSelected((p) => ({ ...p, [it.itemId]: e.target.checked }))}
                      aria-label={`选择 ${it.targetNodeTitle}`}
                    />
                  )}
                  <button
                    type="button"
                    className="fws-apv-title-btn"
                    disabled={!onOpenNode}
                    onClick={() => onOpenNode?.(it.targetNodeId)}
                    title={onOpenNode ? `预览将写入的节点：${it.targetNodeTitle}` : it.targetNodeTitle}
                  >
                    <span className="fws-apv-title-text">{it.targetNodeTitle}</span>
                    {dirty && <span className="fws-apv-dirty">已改</span>}
                  </button>
                  <span className={`fws-apv-credits ${quoting[it.itemId] ? 'is-loading' : ''} ${checked ? '' : 'is-strike'}`}>
                    {apvFmt(creditsOf(it))} 积分
                  </span>
                </div>

                <div className="fws-apv-meta">
                  <span className="fws-apv-controls">
                    {isPending ? (
                      <>
                        <select
                          className="fws-apv-select is-inline"
                          value={model}
                          onChange={(e) => patchDraft(it.itemId, { model: e.target.value })}
                          aria-label="模型"
                          title="模型"
                        >
                          {modelOptions.map((m) => (
                            <option key={m.id} value={m.id}>{m.name}</option>
                          ))}
                        </select>
                        <select
                          className="fws-apv-select is-inline"
                          value={aspect}
                          onChange={(e) => patchDraft(it.itemId, { aspectRatio: e.target.value })}
                          aria-label="画幅"
                          title="画幅"
                        >
                          {aspectOptions.map((a) => (
                            <option key={a} value={a}>{a}</option>
                          ))}
                        </select>
                        <select
                          className="fws-apv-select is-inline"
                          value={resolution}
                          onChange={(e) => patchDraft(it.itemId, { resolution: e.target.value })}
                          aria-label="清晰度"
                          title="清晰度"
                        >
                          {resOptions.map((r) => (
                            <option key={r} value={r}>{r}</option>
                          ))}
                        </select>
                        {it.mediaType === 'VIDEO' ? (
                          <span className="fws-apv-stepper is-inline" title="时长">
                            <button
                              type="button"
                              disabled={durationSec <= APV_MIN_SECONDS}
                              onClick={() => patchDraft(it.itemId, { durationSec: Math.max(APV_MIN_SECONDS, durationSec - 1) })}
                              aria-label="减少时长"
                            >
                              −
                            </button>
                            <span>{durationSec}s</span>
                            <button
                              type="button"
                              disabled={durationSec >= APV_MAX_SECONDS}
                              onClick={() => patchDraft(it.itemId, { durationSec: Math.min(APV_MAX_SECONDS, durationSec + 1) })}
                              aria-label="增加时长"
                            >
                              +
                            </button>
                          </span>
                        ) : (
                          <span className="fws-apv-stepper is-inline" title="生成数量（抽卡）">
                            <button
                              type="button"
                              disabled={count <= 1}
                              onClick={() => patchDraft(it.itemId, { count: Math.max(1, count - 1) })}
                              aria-label="减少数量"
                            >
                              −
                            </button>
                            <span>×{count}</span>
                            <button
                              type="button"
                              disabled={count >= APV_MAX_COUNT}
                              onClick={() => patchDraft(it.itemId, { count: Math.min(APV_MAX_COUNT, count + 1) })}
                              aria-label="增加数量"
                            >
                              +
                            </button>
                          </span>
                        )}
                      </>
                    ) : (
                      <span className="fws-apv-params">
                        <span>{modelName(model)}</span>
                        <i aria-hidden="true">·</i>
                        <span>{aspect}</span>
                        <i aria-hidden="true">·</i>
                        <span>{resolution}</span>
                        {durationSec ? (
                          <>
                            <i aria-hidden="true">·</i>
                            <span>{durationSec}s</span>
                          </>
                        ) : null}
                        {it.mediaType === 'IMAGE' && count > 1 ? (
                          <>
                            <i aria-hidden="true">·</i>
                            <span>×{count}</span>
                          </>
                        ) : null}
                      </span>
                    )}
                  </span>

                  <span className="fws-apv-meta-actions">
                    {refTitles.length > 0 && (
                      <span className="fws-ref-stack" title={`参考资源：${refTitles.join('、')}`}>
                        {refTitles.slice(0, 5).map((refTitle, rIdx) => {
                          const refNode = resolveRefNode(refTitle)
                          const canPreview = Boolean(refNode && onOpenNode)
                          return (
                            <button
                              key={`${refTitle}-${rIdx}`}
                              type="button"
                              className={`fws-ref-stack-item ${canPreview ? 'is-clickable' : ''}`}
                              disabled={!canPreview}
                              title={canPreview ? `点击预览：${refTitle}` : refTitle}
                              onClick={(e) => {
                                e.stopPropagation()
                                if (refNode && onOpenNode) onOpenNode(refNode.id)
                              }}
                            >
                              {renderApvRefThumb(refNode)}
                            </button>
                          )
                        })}
                        {refTitles.length > 5 && (
                          <span className="fws-ref-stack-item is-more">+{refTitles.length - 5}</span>
                        )}
                      </span>
                    )}
                    <button
                      type="button"
                      className="fws-apv-toggle"
                      aria-expanded={open}
                      onClick={() => toggleRow(it.itemId)}
                      title={open ? '收起描述' : '编辑描述（提示词）'}
                    >
                      {open ? '收起' : '描述'}
                      <ChevronDown size={12} className={`fws-apv-chevron ${open ? 'is-open' : ''}`} />
                    </button>
                  </span>
                </div>

                {priceChanged && (
                  <p className="fws-apv-hint">
                    {it.mediaType === 'VIDEO'
                      ? '已按新参数重算：视频按「清晰度 × 时长」计价，与模型无关'
                      : !model.toLowerCase().startsWith('qwen')
                        ? '已按新参数重算：该模型按固定价计费，清晰度档位可能不生效'
                        : '已按新参数重算积分'}
                  </p>
                )}

                <div className={`fws-apv-panel ${open ? 'is-open' : ''}`}>
                  <div className="fws-apv-panel-inner">
                    <div className="fws-apv-field is-full">
                      <div className="fws-apv-field-head">
                        <span className="fws-apv-label">描述（提示词）</span>
                        <span className="fws-apv-field-tools">
                          <button
                            type="button"
                            className="fws-apv-mini"
                            onClick={() => copyPrompt(it.itemId, promptValue)}
                          >
                            {copiedId === it.itemId ? '已复制' : '复制'}
                          </button>
                          {dirty && (
                            <button type="button" className="fws-apv-mini" onClick={() => resetDraft(it.itemId)}>
                              恢复默认
                            </button>
                          )}
                        </span>
                      </div>
                      {isPending ? (
                        <textarea
                          className="fws-apv-textarea"
                          rows={4}
                          value={promptValue}
                          onChange={(e) => patchDraft(it.itemId, { prompt: e.target.value })}
                          placeholder="补充或修改这条生成的描述…"
                        />
                      ) : (
                        <div className="fws-apv-prompt-full">{promptValue}</div>
                      )}
                    </div>
                  </div>
                </div>

              </div>
            )
          })}
        </div>
      )}

      {isPending && (
        <div className="fws-apv-foot">
          {confirmOpen && (
            <div className="fws-apv-pop" role="dialog" aria-label="确认批准">
              <p className="fws-apv-pop-text">
                将扣除 <strong>{apvFmt(selectedCredits)}</strong> 积分并立即开始生成，生成后不可撤销。
              </p>
              <div className="fws-apv-pop-actions">
                <button type="button" className="fws-btn is-sm is-ghost" onClick={() => setConfirmOpen(false)}>
                  再看看
                </button>
                <button type="button" className="fws-btn is-sm is-cta" disabled={submitting} onClick={submitApprove}>
                  确认批准
                </button>
              </div>
            </div>
          )}

          <div className="fws-apv-foot-row">
            <input
              className="fws-apv-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="有什么要求直接写在这里，会随本次审批一起告诉 Agent"
              aria-label="补充说明"
            />
            <span className="fws-apv-foot-actions">
              <button
                type="button"
                className="fws-apv-link"
                onClick={() => setAllSelected(true)}
                disabled={allSelected}
              >
                全选
              </button>
              <button
                type="button"
                className="fws-apv-link"
                onClick={() => setAllSelected(false)}
                disabled={selectedIds.length === 0}
              >
                清空
              </button>
              <button
                type="button"
                className={`fws-btn is-sm ${selectedIds.length === 0 ? 'is-ghost' : 'is-cta'}`}
                disabled={submitting || (selectedIds.length > 0 && blankPromptCount > 0)}
                onClick={handlePrimaryClick}
                title={selectedIds.length > 0 && blankPromptCount > 0 ? '请先补全空的描述' : undefined}
              >
                {submitting ? (
                  <Loader2 size={12} className="fws-spin" />
                ) : selectedIds.length === 0 ? null : (
                  <Play size={11.5} />
                )}
                {selectedIds.length === 0
                  ? '暂不生成'
                  : `批准执行 ${selectedIds.length} 项 · ${apvFmt(selectedCredits)} 积分`}
              </button>
            </span>
          </div>
          {blankPromptCount > 0 && (
            <span className="fws-apv-warn">{blankPromptCount} 条描述为空，请先补全</span>
          )}
        </div>
      )}

    </div>
  )
}

/* ==================== 5. 批量生成实时进度卡 ==================== */
export function JobBatchCard({
  card,
  onOpenNode,
}: {
  card: JobBatchCardData
  onOpenNode: (nodeId: number) => void
}) {
  const doneCount = card.completed + card.failed
  const pct = card.total > 0 ? Math.round((doneCount / card.total) * 100) : 0

  return (
    <div className="fws-agent-card">
      <div className="fws-agent-card-head">
        <span className="fws-agent-card-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          {doneCount < card.total ? (
            <Loader2 size={13} className="fws-spin" style={{ color: 'var(--ws-accent)' }} />
          ) : (
            <CheckCircle2 size={13} style={{ color: 'var(--ws-accent)' }} />
          )}
          <span>{doneCount < card.total ? '正在后台生成素材…' : '批次生成完成'}</span>
        </span>
        <span className="fws-mono" style={{ fontSize: 11, color: 'var(--ws-text-2)' }}>
          {doneCount}/{card.total} ({pct}%)
        </span>
      </div>

      <div className="fws-agent-progress-track">
        <div className="fws-agent-progress-fill" style={{ width: `${pct}%` }} />
      </div>

      <div className="fws-agent-job-list">
        {card.jobs.map((j) => (
          <div
            key={j.jobId}
            className="fws-agent-job-row"
            onClick={(e) => {
              e.stopPropagation()
              onOpenNode(j.workspaceNodeId)
            }}
            title="点击在预览区查看资源"
          >
            <div className="fws-agent-job-thumb">
              {j.url && j.status === 'SUCCEEDED' ? (
                j.mediaType === 'VIDEO' ? (
                  <video src={j.url} muted playsInline />
                ) : (
                  <img src={j.url} alt={j.nodeTitle} />
                )
              ) : j.status === 'FAILED' ? (
                <AlertCircle size={14} style={{ color: 'var(--ws-danger)' }} />
              ) : (
                <Loader2 size={13} className="fws-spin" style={{ color: 'var(--ws-text-3)' }} />
              )}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 12, fontWeight: 500, color: 'var(--ws-text-1)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {j.nodeTitle}
              </div>
              <div style={{ fontSize: 11, color: j.status === 'FAILED' ? 'var(--ws-danger)' : 'var(--ws-text-3)' }}>
                {j.status === 'SUCCEEDED'
                  ? `已完成 · ${j.model}`
                  : j.status === 'FAILED'
                    ? `失败：${j.error || '请检查模型 Key 与余额'}`
                    : `生成中 · ${j.model}`}
              </div>
            </div>
            <Eye size={12.5} style={{ color: 'var(--ws-text-3)', flexShrink: 0 }} />
          </div>
        ))}
      </div>
    </div>
  )
}

/* ==================== 6. 人工把关成果验收卡 ==================== */
export function ReviewReadyCard({
  card,
  actualCredits,
  submitting,
  onOpenNode,
  onContinue,
  onRequestComposer,
  composerShown,
}: {
  card: ReviewReadyCardData
  actualCredits?: number
  submitting: boolean
  onOpenNode: (nodeId: number) => void
  onContinue: (feedback?: string) => void
  onRequestComposer?: () => void
  composerShown?: boolean
}) {
  const [feedback, setFeedback] = useState('')
  const isConfirmed = card.status === 'CONFIRMED'

  return (
    <div className={`fws-agent-card ${isConfirmed ? 'is-settled' : ''}`}>
      <div className="fws-agent-card-head">
        <span className="fws-agent-card-title">阶段成果验收</span>
        <span className="fws-apv-summary">
          {!isConfirmed && onRequestComposer && (
            <button type="button" className="fws-apv-link" onClick={onRequestComposer}>
              {composerShown ? '收起输入' : '补充说明'}
            </button>
          )}
          <span className="fws-apv-sum-item">成功 {card.succeeded}/{card.total}</span>
          {typeof actualCredits === 'number' && actualCredits > 0 && (
            <>
              <span className="fws-apv-sum-sep" aria-hidden="true">·</span>
              <span className="fws-apv-sum-item">
                消耗 <strong className="fws-apv-total">{apvFmt(actualCredits)}</strong> 积分
              </span>
            </>
          )}
        </span>
      </div>

      {card.items && card.items.length > 0 && (
        <div className="fws-agent-review-grid">
          {card.items.filter((i) => i.url).map((i) => (
            <button
              key={i.jobId}
              type="button"
              className="fws-agent-review-tile"
              onClick={(e) => {
                e.stopPropagation()
                onOpenNode(i.workspaceNodeId)
              }}
              title={`预览 ${i.nodeTitle}`}
            >
              {i.mediaType === 'VIDEO' ? <video src={i.url} muted playsInline /> : <img src={i.url} alt={i.nodeTitle} />}
              <span>{i.nodeTitle}</span>
            </button>
          ))}
        </div>
      )}

      {!isConfirmed && (
        <>
          <input
            className="fws-input"
            style={{ height: 28, fontSize: 11.5 }}
            placeholder="可选：补充调整建议（留空则直接推进下一阶段）..."
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
          />
          <div className="fws-agent-card-foot">
            <button className="fws-btn is-sm is-cta" disabled={submitting} onClick={() => onContinue(feedback.trim() || undefined)}>
              {submitting ? <Loader2 size={12} className="fws-spin" /> : <Play size={11.5} />}
              确认满意，继续下一步
            </button>
          </div>
        </>
      )}
    </div>
  )
}
