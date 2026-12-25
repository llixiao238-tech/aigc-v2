import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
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
  Send,
  Video,
  Wrench,
  X,
  XCircle,
} from 'lucide-react'
import { getPrimaryTake, type WorkspaceNode } from './types'
import { clampResolutionToSpec, getModelParamSpec } from './modelCatalog'
import { getBodyZoom, getFixedViewport } from './menuPosition'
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
  const runningTool = dedupedTools.find((tc) => tc.status === 'running')
  const effectiveSec =
    typeof durationSec === 'number' && durationSec > 0
      ? Math.round(durationSec)
      : hasReasoning
        ? Math.max(1, Math.round(reasoning!.trim().length / 45))
        : 1

  const headerLabel = runningTool
    ? `正在${shortToolName(runningTool.name)}…`
    : isStillThinking
      ? `思考中 ${effectiveSec} 秒`
      : hasReasoning
        ? `已思考 ${effectiveSec} 秒`
        : `已执行 ${dedupedTools.length} 项操作`

  return (
    <div className="fws-agent-trace">
      <button type="button" className="fws-agent-think-toggle" onClick={() => setOpen((v) => !v)}>
        {runningTool && <Loader2 size={11.5} className="fws-spin" style={{ color: 'var(--ws-accent)' }} />}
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

  const isSuperseded = card.status === 'SUPERSEDED'
  const isAnswered = card.status === 'ANSWERED' || isSuperseded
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
  // 手填的补充意见本身也是一种有效回答：只要写了，就允许发送
  const customText = currentQ ? (customs[currentQ.id] || '').trim() : ''
  const canSubmit = hasCurrentAnswer || customText.length > 0

  return (
    <div className={`fws-agent-card ${isAnswered ? 'is-settled' : ''}`}>
      <div className="fws-agent-card-head">
        <span className="fws-agent-card-title">{card.title || '请确认以下创作细节'}</span>
        {isAnswered ? (
          <span className="fws-badge is-seq">{isSuperseded ? '已改用对话继续' : '已确认'}</span>
        ) : (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
            {onRequestComposer && (
              <button type="button" className="fws-apv-link" onClick={onRequestComposer}>
                {composerShown ? '收起输入' : '补充说明'}
              </button>
            )}
            {total > 1 && (
              <span className="fws-agent-q-dots" aria-label={`第 ${safeStepIdx + 1} 题，共 ${total} 题`}>
                {card.questions.map((q, idx) => {
                  const answered = isQuestionAnswered(q.id, q.multiSelect)
                  return (
                    <button
                      key={q.id}
                      type="button"
                      className={`fws-agent-q-dot ${idx === safeStepIdx ? 'is-current' : ''} ${answered ? 'is-done' : ''}`}
                      onClick={() => setStepIdx(idx)}
                      title={`第 ${idx + 1} 题：${q.question}`}
                    />
                  )
                })}
                <span className="fws-mono" style={{ fontSize: 10.5, color: 'var(--ws-text-3)', marginLeft: 3 }}>
                  {safeStepIdx + 1}/{total}
                </span>
              </span>
            )}
          </span>
        )}
      </div>

      {isSuperseded ? null : isAnswered ? (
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
                  placeholder="自定义补充（可选）…"
                  value={customs[currentQ.id] || ''}
                  onChange={(e) => setCustoms((p) => ({ ...p, [currentQ.id]: e.target.value }))}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter' || !canSubmit) return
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
              disabled={!canSubmit}
              onClick={() => setStepIdx((idx) => Math.min(idx + 1, total - 1))}
            >
              下一题
            </button>
          ) : (
            <button
              type="button"
              className="fws-btn is-sm is-cta"
              disabled={submitting || !canSubmit}
              onClick={handleConfirm}
            >
              {submitting ? (
                <Loader2 size={12} className="fws-spin" />
              ) : customText ? (
                <Send size={11.5} />
              ) : (
                <Check size={12.5} />
              )}
              {customText ? '发送' : '确认'}
            </button>
          )}
        </div>
      )}
    </div>
  )
}

/* ==================== 4. 积分明细审批卡 ==================== */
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

/**
 * 把「草稿 + 原始条目」收敛成该模型真正合法的参数。
 * 展示、报价、提交三处共用同一份结果，避免「界面显示一个值、实际提交另一个值」。
 */
function apvResolve(it: ApprovalItem, d?: ApvDraft) {
  const model = d?.model ?? it.model
  const spec = getModelParamSpec(model, it.mediaType)
  const rawAspect = d?.aspectRatio ?? it.aspectRatio
  const rawResolution = d?.resolution ?? it.resolution
  const rawDuration = d?.durationSec ?? it.durationSec ?? spec.minSec ?? 4
  const rawCount = d?.count ?? it.count ?? 1

  const aspectRatio = spec.aspects.includes(rawAspect) ? rawAspect : (spec.aspects[0] ?? rawAspect)
  const resolution = clampResolutionToSpec(rawResolution, spec)
  const durationSec = it.mediaType === 'VIDEO'
    ? Math.min(spec.maxSec ?? 30, Math.max(spec.minSec ?? 4, rawDuration))
    : 0
  const count = it.mediaType === 'IMAGE'
    ? Math.min(spec.maxCount ?? 4, Math.max(1, rawCount))
    : 1
  return { model, spec, aspectRatio, resolution, durationSec, count }
}

/** 决定积分的参数指纹：只有它变化才需要重新报价 */
function apvPriceKey(it: ApprovalItem, d?: ApvDraft): string {
  const p = apvResolve(it, d)
  const refs = it.referenceTitles?.length ?? 0
  return [it.mediaType, p.model, p.resolution, p.durationSec, p.count, refs].join('|')
}

/** 提示词输入框：随内容自动长高（上限由 CSS max-height 兜住），尽量让整段提示词一屏可见 */
function ApvTextarea({
  value,
  onChange,
  open,
}: {
  value: string
  onChange: (v: string) => void
  open: boolean
}) {
  const ref = useRef<HTMLTextAreaElement>(null)

  const fit = useCallback(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [])

  useLayoutEffect(() => {
    fit()
  }, [value, open, fit])

  // 面板是高度动画展开的，动画过程中量到的 scrollHeight 会偏小，结束后再校正一次
  useEffect(() => {
    if (!open) return
    const timer = window.setTimeout(fit, 260)
    return () => window.clearTimeout(timer)
  }, [open, fit])

  return (
    <textarea
      ref={ref}
      className="fws-apv-textarea"
      rows={1}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder="补充或修改这条生成的描述…"
    />
  )
}

/**
 * 审批卡自绘下拉
 *
 * 原生 select 的展开层由系统绘制，样式不可控（Windows 下是白底系统菜单，与卡片风格脱节），
 * 这里统一成 portal 浮层：锚点按 body zoom 换算，空间不够时向上展开。
 */
function ApvSelect({
  value,
  options,
  onChange,
  ariaLabel,
  title,
}: {
  value: string
  options: Array<{ value: string; label: string }>
  onChange: (v: string) => void
  ariaLabel: string
  title?: string
}) {
  const [open, setOpen] = useState(false)
  const [anchor, setAnchor] = useState<{ left: number; top: number; bottom: number; width: number } | null>(null)
  const btnRef = useRef<HTMLButtonElement>(null)

  const label = options.find((o) => o.value === value)?.label ?? value

  const measure = useCallback(() => {
    const r = btnRef.current?.getBoundingClientRect()
    if (!r) return
    const z = getBodyZoom()
    setAnchor({ left: r.left / z, top: r.top / z, bottom: r.bottom / z, width: r.width / z })
  }, [])

  useLayoutEffect(() => {
    if (!open) return
    measure()
    const onMove = () => measure()
    window.addEventListener('resize', onMove)
    window.addEventListener('scroll', onMove, true)
    return () => {
      window.removeEventListener('resize', onMove)
      window.removeEventListener('scroll', onMove, true)
    }
  }, [open, measure])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  const { width: vw, height: vh } = open ? getFixedViewport() : { width: 0, height: 0 }
  const menuW = anchor ? Math.max(100, anchor.width) : 120
  const listH = Math.min(options.length * 28 + 8, 232)
  const openAbove = Boolean(anchor && anchor.bottom + 6 + listH > vh - 8 && anchor.top > listH + 16)
  const menuStyle: React.CSSProperties = {
    position: 'fixed',
    left: anchor ? Math.max(8, Math.min(anchor.left, vw - menuW - 8)) : 8,
    width: menuW,
    ...(openAbove
      ? { bottom: Math.max(8, vh - (anchor?.top ?? 0) + 6) }
      : { top: anchor ? anchor.bottom + 6 : 0 }),
  }

  return (
    <span className="fws-apv-dd">
      <button
        ref={btnRef}
        type="button"
        className={`fws-apv-dd-btn${open ? ' is-open' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        title={title ?? ariaLabel}
        onClick={(e) => {
          e.stopPropagation()
          setOpen((v) => !v)
        }}
      >
        <span className="fws-apv-dd-value">{label}</span>
        <ChevronDown size={11} className="fws-apv-dd-caret" />
      </button>

      {open && anchor &&
        createPortal(
          <div
            className="ws-v4-root"
            style={{ position: 'fixed', inset: 0, zIndex: 322 }}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation()
              setOpen(false)
            }}
          >
            <div className="fws-apv-dd-menu" role="listbox" style={menuStyle}>
              {options.map((o) => (
                <button
                  key={o.value}
                  type="button"
                  role="option"
                  aria-selected={o.value === value}
                  className={`fws-apv-dd-item${o.value === value ? ' is-on' : ''}`}
                  onClick={() => {
                    onChange(o.value)
                    setOpen(false)
                  }}
                >
                  <span className="fws-apv-dd-item-label">{o.label}</span>
                  {o.value === value && <Check size={11} className="fws-apv-dd-item-check" />}
                </button>
              ))}
            </div>
          </div>,
          document.body,
        )}
    </span>
  )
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
  onOpenNode?: (nodeId: number, takeId?: string) => void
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
  const [refLightbox, setRefLightbox] = useState<{ url: string; title: string } | null>(null)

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
      const p = apvResolve(it, d)
      timers.push(window.setTimeout(() => {
        fetchedRef.current[it.itemId] = sig
        const qs = new URLSearchParams({
          mediaType: it.mediaType === 'IMAGE' ? 'image' : 'video',
          model: p.model,
          resolution: p.resolution,
          references: String(it.referenceTitles?.length ?? 0),
        })
        if (it.mediaType === 'VIDEO') qs.set('duration', String(p.durationSec))
        if (it.mediaType === 'IMAGE') qs.set('count', String(p.count))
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
      const base = apvResolve(it)
      const p = apvResolve(it, d)
      const ov: ApprovalItemOverride = {}
      const prompt = d?.prompt?.trim()
      if (prompt && prompt !== it.prompt.trim()) ov.prompt = prompt
      if (p.model !== it.model) ov.model = p.model
      if (p.aspectRatio !== base.aspectRatio) ov.aspectRatio = p.aspectRatio
      if (p.resolution !== base.resolution) ov.resolution = p.resolution
      if (p.durationSec !== base.durationSec) ov.durationSec = p.durationSec
      if (p.count !== base.count) ov.count = p.count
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
            const p = apvResolve(it, d)
            const { model, aspectRatio: aspect, resolution, durationSec, count, spec } = p
            const promptValue = d?.prompt ?? it.prompt
            const refTitles = it.referenceTitles || []
            const modelOptions = models.some((m) => m.id === model)
              ? models
              : [{ id: model, name: model, spec: '', modality: it.mediaType, provider: '' }, ...models]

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
                  </button>
                  <span className={`fws-apv-credits ${quoting[it.itemId] ? 'is-loading' : ''} ${checked ? '' : 'is-strike'}`}>
                    {apvFmt(creditsOf(it))} 积分
                  </span>
                </div>

                <div className="fws-apv-meta">
                  <span className="fws-apv-controls">
                    {isPending ? (
                      <>
                        <ApvSelect
                          value={model}
                          options={modelOptions.map((m) => ({ value: m.id, label: m.name }))}
                          onChange={(v) => patchDraft(it.itemId, { model: v })}
                          ariaLabel="模型"
                        />
                        {spec.aspects.length > 0 && (
                          <ApvSelect
                            value={aspect}
                            options={spec.aspects.map((a) => ({ value: a, label: a }))}
                            onChange={(v) => patchDraft(it.itemId, { aspectRatio: v })}
                            ariaLabel="画幅"
                          />
                        )}
                        {spec.resolutions.length > 0 && (
                          <ApvSelect
                            value={resolution}
                            options={spec.resolutions.map((r) => ({ value: r, label: r }))}
                            onChange={(v) => patchDraft(it.itemId, { resolution: v })}
                            ariaLabel="清晰度"
                          />
                        )}
                        {it.mediaType === 'VIDEO' ? (
                          <span className="fws-apv-stepper is-inline" title={`时长 ${spec.minSec}~${spec.maxSec}s`}>
                            <button
                              type="button"
                              disabled={durationSec <= (spec.minSec ?? 4)}
                              onClick={() => patchDraft(it.itemId, {
                                durationSec: Math.max(spec.minSec ?? 4, durationSec - 1),
                              })}
                              aria-label="减少时长"
                            >
                              −
                            </button>
                            <span>{durationSec}s</span>
                            <button
                              type="button"
                              disabled={durationSec >= (spec.maxSec ?? 30)}
                              onClick={() => patchDraft(it.itemId, {
                                durationSec: Math.min(spec.maxSec ?? 30, durationSec + 1),
                              })}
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
                              disabled={count >= (spec.maxCount ?? 4)}
                              onClick={() => patchDraft(it.itemId, {
                                count: Math.min(spec.maxCount ?? 4, count + 1),
                              })}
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
                          const directRef = !refNode ? it.referenceFileRefs?.[rIdx] : undefined
                          const directUrl = directRef ? `/api/files/${directRef}` : undefined
                          const canPreview = Boolean((refNode && onOpenNode) || directUrl)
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
                                else if (directUrl) setRefLightbox({ url: directUrl, title: refTitle })
                              }}
                            >
                              {directUrl ? <img src={directUrl} alt={refTitle} loading="lazy" /> : renderApvRefThumb(refNode)}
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
                          {d && Object.keys(d).length > 0 && (
                            <button type="button" className="fws-apv-mini" onClick={() => resetDraft(it.itemId)}>
                              恢复默认
                            </button>
                          )}
                        </span>
                      </div>
                      {isPending ? (
                        <ApvTextarea
                          value={promptValue}
                          onChange={(next) => patchDraft(it.itemId, { prompt: next })}
                          open={open}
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
                将扣除 <strong>{apvFmt(selectedCredits)}</strong> 积分开始生成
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
              placeholder="补充要求（可选）"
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

      {refLightbox &&
        createPortal(
          <div
            className="ws-v4-root fws-vref-lightbox-mask"
            role="dialog"
            aria-label={refLightbox.title}
            onClick={() => setRefLightbox(null)}
          >
            <div className="fws-vref-lightbox" onClick={(e) => e.stopPropagation()}>
              <div className="fws-vref-lightbox-head">
                <div className="fws-vref-lightbox-title">生图参考 · {refLightbox.title}</div>
                <button
                  type="button"
                  className="fws-vref-lightbox-close"
                  onClick={() => setRefLightbox(null)}
                  aria-label="关闭预览"
                >
                  <X size={16} />
                </button>
              </div>
              <div className="fws-vref-lightbox-body">
                <img src={refLightbox.url} alt={refLightbox.title} />
              </div>
            </div>
          </div>,
          document.body,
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
  onOpenNode: (nodeId: number, takeId?: string) => void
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
          <span>{doneCount < card.total ? '生成中' : '批次完成'}</span>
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
              onOpenNode(j.workspaceNodeId, j.takeId)
            }}
            title="点击在预览区查看资源"
          >
            <div className="fws-agent-job-thumb">
              {j.url && j.status === 'SUCCEEDED' ? (
                j.mediaType === 'VIDEO' ? (
                  <video src={j.url} muted playsInline preload="metadata" />
                ) : (
                  <img src={j.url} alt={j.nodeTitle} loading="lazy" decoding="async" />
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
  onOpenNode: (nodeId: number, takeId?: string) => void
  onContinue: (feedback?: string) => void
  onRequestComposer?: () => void
  composerShown?: boolean
}) {
  const [feedback, setFeedback] = useState('')
  const isConfirmed = card.status === 'CONFIRMED'
  const isFailed = card.succeeded === 0
  const firstError = (card.items || []).find((i) => i.error)?.error || ''

  return (
    <div className={`fws-agent-card ${isConfirmed ? 'is-settled' : ''}`}>
      <div className="fws-agent-card-head">
        <span className="fws-agent-card-title">{isFailed ? '本批次生成失败' : '阶段成果验收'}</span>
        <span className="fws-apv-summary">
          {!isConfirmed && onRequestComposer && (
            <button type="button" className="fws-apv-link" onClick={onRequestComposer}>
              {composerShown ? '收起输入' : '补充说明'}
            </button>
          )}
          <span className="fws-apv-sum-item">成功 {card.succeeded}/{card.total}</span>
          {card.failed > 0 && (
            <>
              <span className="fws-apv-sum-sep" aria-hidden="true">·</span>
              <span className="fws-apv-sum-item">失败 {card.failed}</span>
            </>
          )}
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
                onOpenNode(i.workspaceNodeId, i.takeId)
              }}
              title={`预览 ${i.nodeTitle}`}
            >
              {i.mediaType === 'VIDEO' ? <video src={i.url} muted playsInline preload="metadata" /> : <img src={i.url} alt={i.nodeTitle} loading="lazy" decoding="async" />}
              <span>{i.nodeTitle}</span>
            </button>
          ))}
        </div>
      )}

      {isFailed && firstError && (
        <div className="fws-review-err-line" title={firstError}>
          <AlertCircle size={12.5} style={{ flexShrink: 0 }} />
          <span>失败原因：{firstError}</span>
        </div>
      )}

      {!isConfirmed && (
        <>
          <input
            className="fws-input"
            style={{ height: 28, fontSize: 11.5 }}
            placeholder={isFailed ? '失败说明（可选）' : '调整建议（可选）'}
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !submitting && (feedback.trim() || isFailed)) {
                e.preventDefault()
                onContinue(feedback.trim() || undefined)
              }
            }}
          />
          <div className="fws-agent-card-foot">
            <button className="fws-btn is-sm is-cta" disabled={submitting} onClick={() => onContinue(feedback.trim() || undefined)}>
              {submitting ? (
                <Loader2 size={12} className="fws-spin" />
              ) : feedback.trim() ? (
                <Send size={11.5} />
              ) : (
                <Play size={11.5} />
              )}
              {feedback.trim() ? '发送' : isFailed ? '重试' : '继续下一步'}
            </button>
          </div>
        </>
      )}
    </div>
  )
}
