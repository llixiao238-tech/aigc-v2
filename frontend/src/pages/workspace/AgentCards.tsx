import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  Box,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Coins,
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
import type {
  ApprovalCardData,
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
}: {
  card: AskUserCardData
  submitting: boolean
  onSubmit: (answers: Record<string, string | string[]>) => void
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
          total > 1 && (
            <span className="fws-mono" style={{ fontSize: 11, color: 'var(--ws-text-3)', flexShrink: 0 }}>
              {safeStepIdx + 1} / {total}
            </span>
          )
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
  onApprove: (selectedItemIds: string[], modelOverrides: Record<string, string>) => void
  onReject: () => void
}) {
  const [expanded, setExpanded] = useState(false)
  const [expandedPrompts, setExpandedPrompts] = useState<Record<string, boolean>>({})
  const [selected, setSelected] = useState<Record<string, boolean>>(() => {
    const m: Record<string, boolean> = {}
    card.items.forEach((it) => { m[it.itemId] = true })
    return m
  })
  const [modelOverrides, setModelOverrides] = useState<Record<string, string>>({})

  const isPending = card.status === 'PENDING'
  // 待审批时固定展开；完成后默认收起，可点击头部展开回看
  const showDetails = isPending || expanded

  const selectedIds = useMemo(
    () => card.items.filter((it) => selected[it.itemId]).map((it) => it.itemId),
    [card.items, selected],
  )
  const selectedCredits = useMemo(
    () => card.items.filter((it) => selected[it.itemId]).reduce((s, it) => s + (it.estimatedCredits || 0), 0),
    [card.items, selected],
  )

  const resolveRefNode = (title: string): WorkspaceNode | undefined => {
    const clean = title.trim()
    if (!clean) return undefined
    return (
      nodes.find((n) => n.title === clean) ||
      nodes.find((n) => n.title.includes(clean) || clean.includes(n.title))
    )
  }

  return (
    <div className={`fws-agent-card ${!isPending ? 'is-settled' : ''}`}>
      {isPending ? (
        <div className="fws-agent-card-head">
          <span className="fws-agent-card-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
            {card.mediaType === 'VIDEO' ? (
              <Film size={13.5} style={{ color: 'var(--ws-sky)', flexShrink: 0 }} />
            ) : (
              <ImageIcon size={13.5} style={{ color: 'var(--ws-accent)', flexShrink: 0 }} />
            )}
            <span>{card.mediaType === 'VIDEO' ? '视频生成审批' : '图像生成审批'}</span>
            <span className="fws-mono" style={{ fontSize: 11, fontWeight: 400, color: 'var(--ws-text-3)' }}>
              · {card.items.length} 项
            </span>
          </span>
          <span className="fws-badge is-credit">
            <Coins size={11} /> 预计 {selectedCredits} 积分
          </span>
        </div>
      ) : (
        <button
          type="button"
          className="fws-agent-card-head fws-agent-approval-head-btn"
          onClick={() => setExpanded((v) => !v)}
          title={expanded ? '收起生成明细' : '展开查看生成明细'}
        >
          <span className="fws-agent-card-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
            {card.mediaType === 'VIDEO' ? (
              <Film size={13.5} style={{ color: 'var(--ws-sky)', flexShrink: 0 }} />
            ) : (
              <ImageIcon size={13.5} style={{ color: 'var(--ws-accent)', flexShrink: 0 }} />
            )}
            <span>{card.mediaType === 'VIDEO' ? '视频生成审批' : '图像生成审批'}</span>
            <span className="fws-mono" style={{ fontSize: 11, fontWeight: 400, color: 'var(--ws-text-3)' }}>
              · {card.items.length} 项
            </span>
          </span>
          <ChevronDown
            size={13.5}
            className={`fws-agent-think-chevron ${expanded ? 'is-open' : ''}`}
            style={{ color: 'var(--ws-text-3)', flexShrink: 0 }}
          />
        </button>
      )}

      {showDetails && (
        <div className="fws-agent-approval-list">
          {card.items.map((it) => {
            const checked = Boolean(selected[it.itemId])
            const currentModel = modelOverrides[it.itemId] || it.model
            const promptOpen = Boolean(expandedPrompts[it.itemId])
            const canExpandPrompt = (it.prompt || '').length > 68 || (it.prompt || '').includes('\n')
            const refTitles = it.referenceTitles || []
            const visibleRefs = refTitles.slice(0, 5)
            const extraRefCount = Math.max(0, refTitles.length - visibleRefs.length)

            return (
              <div key={it.itemId} className={`fws-agent-approval-row ${checked ? '' : 'is-dim'}`}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 7, justifyContent: 'space-between' }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: isPending ? 'pointer' : 'default', minWidth: 0 }}>
                    <input
                      type="checkbox"
                      disabled={!isPending}
                      checked={checked}
                      onChange={(e) => setSelected((p) => ({ ...p, [it.itemId]: e.target.checked }))}
                    />
                    <span style={{ fontWeight: 600, fontSize: 12, color: 'var(--ws-text-1)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {it.targetNodeTitle}
                    </span>
                  </label>
                  {isPending && (
                    <span className="fws-mono" style={{ fontSize: 11, color: 'var(--ws-amber)', flexShrink: 0 }}>
                      {it.estimatedCredits} 分
                    </span>
                  )}
                </div>

                <div className="fws-agent-approval-prompt-wrap">
                  <div
                    className={`fws-agent-approval-prompt ${promptOpen ? 'is-expanded' : ''} ${canExpandPrompt ? 'is-expandable' : ''}`}
                    onClick={() => {
                      if (!canExpandPrompt) return
                      setExpandedPrompts((p) => ({ ...p, [it.itemId]: !p[it.itemId] }))
                    }}
                    title={canExpandPrompt ? (promptOpen ? '点击收起提示词' : '点击展开完整提示词') : undefined}
                  >
                    {it.prompt}
                  </div>
                  {canExpandPrompt && (
                    <button
                      type="button"
                      className="fws-agent-prompt-toggle"
                      onClick={() => setExpandedPrompts((p) => ({ ...p, [it.itemId]: !p[it.itemId] }))}
                    >
                      {promptOpen ? '收起' : '展开'}
                    </button>
                  )}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                  {isPending && models.length > 0 ? (
                    <select
                      className="fws-select"
                      style={{ width: 'auto', height: 24, fontSize: 11, padding: '0 6px' }}
                      value={currentModel}
                      onChange={(e) => setModelOverrides((p) => ({ ...p, [it.itemId]: e.target.value }))}
                    >
                      {models.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="fws-badge">{currentModel}</span>
                  )}
                  <span className="fws-badge">{it.aspectRatio}</span>
                  <span className="fws-badge">{it.resolution}</span>
                  {it.mediaType === 'VIDEO' && it.durationSec ? <span className="fws-badge">{it.durationSec}s</span> : null}
                  {it.mediaType === 'IMAGE' && (it.count || 1) > 1 ? <span className="fws-badge">×{it.count}</span> : null}
                  {refTitles.length > 0 && (
                    <div className="fws-ref-stack" title={`参考资源：${refTitles.join('、')}`}>
                      {visibleRefs.map((refTitle, rIdx) => {
                        const refNode = resolveRefNode(refTitle)
                        const primary = refNode ? getPrimaryTake(refNode) : undefined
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
                            {primary?.kind === 'IMAGE' && primary.url ? (
                              <img src={primary.url} alt={refTitle} loading="lazy" />
                            ) : primary?.kind === 'VIDEO' && primary.url ? (
                              <video src={primary.url} muted preload="metadata" />
                            ) : refNode?.nodeType === 'GROUP' ? (
                              <Folder size={11} style={{ color: 'var(--warning, #f59e0b)' }} />
                            ) : refNode?.nodeType === 'SEQUENCE' ? (
                              <ListOrdered size={11} style={{ color: 'var(--ws-accent)' }} />
                            ) : refNode?.nodeType === 'DOCUMENT' ? (
                              <FileText size={11} />
                            ) : refNode?.nodeType === 'SCENE_3D' ? (
                              <Box size={11} style={{ color: '#a855f7' }} />
                            ) : refNode?.nodeType === 'EDIT' ? (
                              <Film size={11} style={{ color: 'var(--ws-accent)' }} />
                            ) : refNode?.mediaKind === 'AUDIO' || refNode?.mediaKind === 'MUSIC' ? (
                              <Music size={11} style={{ color: 'var(--ws-accent)' }} />
                            ) : refNode?.mediaKind === 'VIDEO' ? (
                              <Video size={11} />
                            ) : (
                              <ImageIcon size={11} />
                            )}
                          </button>
                        )
                      })}
                      {extraRefCount > 0 && (
                        <span className="fws-ref-stack-item is-more">+{extraRefCount}</span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {isPending && (
        <div className="fws-agent-card-foot">
          <button className="fws-btn is-sm is-ghost" disabled={submitting} onClick={onReject}>
            暂不生成
          </button>
          <button
            className="fws-btn is-sm is-cta"
            disabled={submitting || selectedIds.length === 0}
            onClick={() => onApprove(selectedIds, modelOverrides)}
          >
            {submitting ? <Loader2 size={12} className="fws-spin" /> : <Play size={11.5} />}
            批准执行 ({selectedIds.length})
          </button>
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
}: {
  card: ReviewReadyCardData
  actualCredits?: number
  submitting: boolean
  onOpenNode: (nodeId: number) => void
  onContinue: (feedback?: string) => void
}) {
  const [feedback, setFeedback] = useState('')
  const isConfirmed = card.status === 'CONFIRMED'

  return (
    <div className={`fws-agent-card ${isConfirmed ? 'is-settled' : ''}`}>
      <div className="fws-agent-card-head">
        <span className="fws-agent-card-title">阶段成果验收</span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          {typeof actualCredits === 'number' && actualCredits > 0 && (
            <span className="fws-badge is-credit">
              <Coins size={11} /> 消耗 {actualCredits} 积分
            </span>
          )}
          <span className="fws-badge is-seq">
            成功 {card.succeeded}/{card.total}
          </span>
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
