import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from '../../api/client'
import './styles/flow-debug.css'

interface OpenAiToolEntry {
  type?: string
  function?: {
    name: string
    description?: string
    parameters?: Record<string, unknown>
  }
}

interface DebugTopology {
  engineId: string
  dashscopeConfigured: boolean
  tokengineConfigured: boolean
  defaultFastModel: string
  deepModel: string
  escalateModel: string
  prompts: {
    fastOps: string
    director: string
    staticLegacy: string
    memoryCompact: string
  }
  toolSets: {
    fastOps: OpenAiToolEntry[]
    director: OpenAiToolEntry[]
    all: OpenAiToolEntry[]
  }
}

interface DebugMessage {
  role: string
  content?: unknown
  tool_calls?: unknown
  tool_call_id?: string
  name?: string
}

interface DebugPassRecord {
  stage: string
  provider: string
  model: string
  tier: string
  handoffReason?: string
  toolCount: number
  toolNames: string[]
  messages: DebugMessage[]
  reply?: string
  rawContent?: string
  emittedToolNames?: string[]
  emittedToolCount?: number
  handoffRequested?: boolean
  handoffMode?: string
  handoffModelReason?: string
  errorMsg?: string
  ttftMs?: number
  firstReasoningMs?: number
  firstToolMs?: number
  llmTotalMs?: number
  promptTokens?: number
  cachedTokens?: number
  completionTokens?: number
  reasoningTokens?: number
}

interface DebugSnapshot {
  id: string
  ts: number
  projectId: number
  userId?: number
  transcript: string
  requestedTier: string
  effectiveTier: string
  manualModelLocked: boolean
  allowHandoff: boolean
  reactHopIndex: number
  recentTurnsCount: number
  canvasDigest?: unknown
  materialIndex?: string
  personalizationBlock?: string
  sessionMemory?: string
  recentActions?: string[]
  passes: DebugPassRecord[]
  serverTotalMs?: number
  finalProvider?: string
  finalModel?: string
  finalTier?: string
  escalated?: boolean
  repaired?: boolean
  status?: string
}

type ViewMode = 'live' | 'topology'
type LiveTab = 'messages' | 'context' | 'output'
type TopoNodeId = 'l0' | 'fast' | 'director' | 'repair' | 'memory'
type TopoTab = 'prompt' | 'tools'

const STAGE_LABEL: Record<string, string> = {
  fast_ops: 'L1 快脑',
  handoff_director: 'L2 交棒导演',
  direct_director: 'L2 直连导演',
  fallback: '降级回落',
  repair: '纠偏修复',
}

const L0_RULES = [
  { group: '确认闸门', pattern: '确认 / 执行 / 取消' },
  { group: '视口控制', pattern: '放大 / 缩小 / 100% / 全览' },
  { group: '媒体播控', pattern: '播放 / 暂停 / 停止' },
  { group: '编辑手势', pattern: '撤销 / 重做 / 标记入出点' },
  { group: '灵感点选', pattern: '选第一个 ~ 第五个' },
]

function formatTime(ts: number): string {
  try {
    const d = new Date(ts)
    const hh = String(d.getHours()).padStart(2, '0')
    const mm = String(d.getMinutes()).padStart(2, '0')
    const ss = String(d.getSeconds()).padStart(2, '0')
    return `${hh}:${mm}:${ss}`
  } catch {
    return ''
  }
}

function formatMessageText(msg: DebugMessage): string {
  const parts: string[] = []
  if (typeof msg.content === 'string') {
    if (msg.content.trim()) parts.push(msg.content)
  } else if (msg.content != null) {
    parts.push(JSON.stringify(msg.content, null, 2))
  }
  if (msg.tool_calls) {
    parts.push(`[tool_calls]\n${JSON.stringify(msg.tool_calls, null, 2)}`)
  }
  return parts.join('\n\n') || '(empty)'
}

function CollapsibleBlock({
  title,
  badge,
  badgeClass,
  meta,
  copyText,
  defaultOpen = true,
  children,
}: {
  title: string
  badge?: string
  badgeClass?: string
  meta?: string
  copyText?: string
  defaultOpen?: boolean
  children: React.ReactNode
}) {
  const [open, setOpen] = useState(defaultOpen)
  const [copied, setCopied] = useState(false)

  const onCopy = (e: React.MouseEvent) => {
    e.stopPropagation()
    if (!copyText) return
    navigator.clipboard?.writeText(copyText).then(() => {
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1200)
    })
  }

  return (
    <div className="fd-block">
      <div className="fd-block-head" onClick={() => setOpen((v) => !v)}>
        <div className="fd-block-title">
          {badge && <span className={`fd-role-badge ${badgeClass || ''}`}>{badge}</span>}
          <span>{title}</span>
        </div>
        <div className="fd-block-actions">
          {meta && <span>{meta}</span>}
          {copyText && (
            <button type="button" className="fd-copy-mini" onClick={onCopy}>
              {copied ? '已复制' : '复制'}
            </button>
          )}
          <span>{open ? '−' : '+'}</span>
        </div>
      </div>
      {open && children}
    </div>
  )
}

export default function FlowDebugPage() {
  const [view, setView] = useState<ViewMode>('live')
  const [liveAuto, setLiveAuto] = useState(true)
  const [topology, setTopology] = useState<DebugTopology | null>(null)
  const [snapshots, setSnapshots] = useState<DebugSnapshot[]>([])
  const [selectedSnapId, setSelectedSnapId] = useState<string | null>(null)
  const [selectedPassIdx, setSelectedPassIdx] = useState(0)
  const [liveTab, setLiveTab] = useState<LiveTab>('messages')
  const [topoNode, setTopoNode] = useState<TopoNodeId>('director')
  const [topoTab, setTopoTab] = useState<TopoTab>('prompt')
  const [errorText, setErrorText] = useState<string | null>(null)
  const [copiedAll, setCopiedAll] = useState(false)

  const fetchTopology = useCallback(async () => {
    try {
      const data = await api<DebugTopology>('/api/flow/debug/topology')
      setTopology(data)
      setErrorText(null)
    } catch (e: unknown) {
      setErrorText(e instanceof Error ? e.message : '加载拓扑失败')
    }
  }, [])

  const fetchSnapshots = useCallback(async () => {
    try {
      const data = await api<{ count: number; snapshots: DebugSnapshot[] }>('/api/flow/debug/snapshots?limit=40')
      const list = Array.isArray(data?.snapshots) ? data.snapshots : []
      setSnapshots(list)
      setSelectedSnapId((prev) => {
        if (prev && list.some((s) => s.id === prev)) return prev
        return list[0]?.id ?? null
      })
      setErrorText(null)
    } catch (e: unknown) {
      setErrorText(e instanceof Error ? e.message : '加载快照失败')
    }
  }, [])

  const handleClear = useCallback(async () => {
    try {
      await api('/api/flow/debug/snapshots', { method: 'DELETE' })
      setSnapshots([])
      setSelectedSnapId(null)
    } catch {
      // ignore
    }
  }, [])

  useEffect(() => {
    void fetchTopology()
    void fetchSnapshots()
  }, [fetchTopology, fetchSnapshots])

  useEffect(() => {
    if (!liveAuto || view !== 'live') return
    const id = window.setInterval(() => {
      void fetchSnapshots()
    }, 2000)
    return () => window.clearInterval(id)
  }, [liveAuto, view, fetchSnapshots])

  const selectedSnap = useMemo(
    () => snapshots.find((s) => s.id === selectedSnapId) || snapshots[0] || null,
    [snapshots, selectedSnapId],
  )

  useEffect(() => {
    if (!selectedSnap) return
    setSelectedPassIdx(Math.max(0, (selectedSnap.passes?.length || 1) - 1))
  }, [selectedSnap?.id])

  const activePass: DebugPassRecord | null = useMemo(() => {
    if (!selectedSnap?.passes?.length) return null
    return selectedSnap.passes[Math.min(selectedPassIdx, selectedSnap.passes.length - 1)] || null
  }, [selectedSnap, selectedPassIdx])

  const copyWholeSnapshot = () => {
    if (!selectedSnap) return
    navigator.clipboard?.writeText(JSON.stringify(selectedSnap, null, 2)).then(() => {
      setCopiedAll(true)
      window.setTimeout(() => setCopiedAll(false), 1200)
    })
  }

  const activeTopoPrompt = useMemo(() => {
    if (!topology) return ''
    if (topoNode === 'fast') return topology.prompts.fastOps || ''
    if (topoNode === 'director') return topology.prompts.director || ''
    if (topoNode === 'memory') return topology.prompts.memoryCompact || ''
    if (topoNode === 'repair') return topology.prompts.staticLegacy || ''
    return ''
  }, [topology, topoNode])

  const activeTopoTools: OpenAiToolEntry[] = useMemo(() => {
    if (!topology) return []
    if (topoNode === 'fast') return topology.toolSets.fastOps || []
    if (topoNode === 'director') return topology.toolSets.director || []
    if (topoNode === 'repair') return topology.toolSets.all || []
    return []
  }, [topology, topoNode])

  return (
    <div className="fd-root">
      <header className="fd-topbar">
        <div className="fd-topbar-left">
          <span className="fd-brand">Flow</span>
          <span className="fd-sep" />
          <div className="fd-seg">
            <button
              type="button"
              className={`fd-seg-btn ${view === 'live' ? 'is-active' : ''}`}
              onClick={() => setView('live')}
            >
              实时上下文
            </button>
            <button
              type="button"
              className={`fd-seg-btn ${view === 'topology' ? 'is-active' : ''}`}
              onClick={() => setView('topology')}
            >
              路由拓扑
            </button>
          </div>
          {errorText && <span className="fd-pill is-err">{errorText}</span>}
        </div>

        <div className="fd-topbar-right">
          {view === 'live' && (
            <>
              <button
                type="button"
                className={`fd-ghost-btn ${liveAuto ? 'is-live' : ''}`}
                onClick={() => setLiveAuto((v) => !v)}
              >
                <span className={`fd-dot ${liveAuto ? 'is-on' : ''}`} />
                Live
              </button>
              <button type="button" className="fd-ghost-btn" onClick={() => void fetchSnapshots()}>
                刷新
              </button>
              {snapshots.length > 0 && (
                <button type="button" className="fd-ghost-btn" onClick={() => void handleClear()}>
                  清空
                </button>
              )}
            </>
          )}
          {view === 'topology' && (
            <button type="button" className="fd-ghost-btn" onClick={() => void fetchTopology()}>
              刷新
            </button>
          )}
        </div>
      </header>

      {view === 'live' ? (
        <div className="fd-body">
          <aside className="fd-sidebar">
            {snapshots.length === 0 ? (
              <div className="fd-empty">
                <span>暂无抓包</span>
              </div>
            ) : (
              <div className="fd-sidebar-list">
                {snapshots.map((snap) => {
                  const isSel = selectedSnap?.id === snap.id
                  const totalPromptTok = snap.passes.reduce((acc, p) => acc + (p.promptTokens || 0), 0)
                  return (
                    <button
                      key={snap.id}
                      type="button"
                      className={`fd-snap-item ${isSel ? 'is-selected' : ''}`}
                      onClick={() => setSelectedSnapId(snap.id)}
                    >
                      <div className="fd-snap-text">{snap.transcript || '(空)'}</div>
                      <div className="fd-snap-meta">
                        <span className="fd-snap-tags">
                          <span className={`fd-pill ${snap.escalated ? 'is-bright' : ''}`}>
                            {snap.finalTier || snap.effectiveTier}
                          </span>
                          {snap.reactHopIndex > 0 && <span className="fd-pill">H{snap.reactHopIndex}</span>}
                          {snap.repaired && <span className="fd-pill is-err">repair</span>}
                          {snap.status === 'error' && <span className="fd-dot is-err" />}
                        </span>
                        <span>
                          {snap.serverTotalMs != null ? `${snap.serverTotalMs}ms` : ''}
                          {totalPromptTok > 0 ? ` · ${totalPromptTok}` : ''}
                          {' · '}
                          {formatTime(snap.ts)}
                        </span>
                      </div>
                    </button>
                  )
                })}
              </div>
            )}
          </aside>

          <main className="fd-main">
            {!selectedSnap ? (
              <div className="fd-empty">
                <span>在画布发一条指令，此处实时呈现完整路由与上下文</span>
              </div>
            ) : (
              <>
                <div className="fd-pathbar">
                  <div className="fd-pass-chain">
                    {selectedSnap.passes.map((p, idx) => (
                      <div key={`${selectedSnap.id}_p_${idx}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                        {idx > 0 && <span className="fd-chain-arrow">→</span>}
                        <button
                          type="button"
                          className={`fd-pass-chip ${idx === selectedPassIdx ? 'is-active' : ''}`}
                          onClick={() => setSelectedPassIdx(idx)}
                        >
                          <span>{STAGE_LABEL[p.stage] || p.stage}</span>
                          <span style={{ opacity: 0.55 }}>{p.model}</span>
                        </button>
                      </div>
                    ))}
                  </div>

                  <div className="fd-metrics">
                    {activePass && (
                      <>
                        <span>
                          TTFT <strong>{activePass.ttftMs ?? '-'}ms</strong>
                        </span>
                        <span>
                          LLM <strong>{activePass.llmTotalMs ?? '-'}ms</strong>
                        </span>
                        <span>
                          Tok{' '}
                          <strong>
                            {activePass.promptTokens ?? 0}
                            {activePass.cachedTokens ? `(${activePass.cachedTokens}c)` : ''} /{' '}
                            {activePass.completionTokens ?? 0}
                            {activePass.reasoningTokens ? `(${activePass.reasoningTokens}r)` : ''}
                          </strong>
                        </span>
                      </>
                    )}
                    <button type="button" className="fd-copy-mini" onClick={copyWholeSnapshot}>
                      {copiedAll ? '已复制' : '复制 JSON'}
                    </button>
                  </div>
                </div>

                <div className="fd-subtabs">
                  <div className="fd-subtabs-left">
                    <button
                      type="button"
                      className={`fd-subtab ${liveTab === 'messages' ? 'is-active' : ''}`}
                      onClick={() => setLiveTab('messages')}
                    >
                      Messages ({activePass?.messages?.length ?? 0})
                    </button>
                    <button
                      type="button"
                      className={`fd-subtab ${liveTab === 'context' ? 'is-active' : ''}`}
                      onClick={() => setLiveTab('context')}
                    >
                      上下文切片
                    </button>
                    <button
                      type="button"
                      className={`fd-subtab ${liveTab === 'output' ? 'is-active' : ''}`}
                      onClick={() => setLiveTab('output')}
                    >
                      输出与工具 ({activePass?.emittedToolCount ?? 0} / {activePass?.toolCount ?? 0})
                    </button>
                  </div>
                  <div className="fd-metrics">
                    <span>
                      Project <strong>#{selectedSnap.projectId}</strong>
                    </span>
                    <span>
                      Tier <strong>{selectedSnap.requestedTier} → {selectedSnap.finalTier || selectedSnap.effectiveTier}</strong>
                    </span>
                  </div>
                </div>

                <div className="fd-content-scroll">
                  {liveTab === 'messages' &&
                    activePass?.messages?.map((m, idx) => {
                      const text = formatMessageText(m)
                      const isSystem = m.role === 'system'
                      return (
                        <CollapsibleBlock
                          key={idx}
                          badge={m.role}
                          badgeClass={`role-${m.role}`}
                          title={m.name ? `${m.name}` : `#${idx + 1}`}
                          meta={`${text.length} chars`}
                          copyText={text}
                          defaultOpen={!isSystem || idx === activePass.messages.length - 1}
                        >
                          <pre className="fd-pre">{text}</pre>
                        </CollapsibleBlock>
                      )
                    })}

                  {liveTab === 'context' && (
                    <>
                      <CollapsibleBlock
                        badge="digest"
                        title="Canvas Digest"
                        meta={selectedSnap.canvasDigest ? `${JSON.stringify(selectedSnap.canvasDigest).length} chars` : '空'}
                        copyText={selectedSnap.canvasDigest ? JSON.stringify(selectedSnap.canvasDigest, null, 2) : ''}
                        defaultOpen
                      >
                        <pre className="fd-pre">
                          {selectedSnap.canvasDigest ? JSON.stringify(selectedSnap.canvasDigest, null, 2) : '(无)'}
                        </pre>
                      </CollapsibleBlock>

                      <CollapsibleBlock
                        badge="memory"
                        title="Session Memory"
                        meta={`${(selectedSnap.sessionMemory || '').length} chars`}
                        copyText={selectedSnap.sessionMemory || ''}
                        defaultOpen={Boolean(selectedSnap.sessionMemory)}
                      >
                        <pre className="fd-pre">{selectedSnap.sessionMemory || '(无)'}</pre>
                      </CollapsibleBlock>

                      <CollapsibleBlock
                        badge="taste"
                        title="Personalization"
                        meta={`${(selectedSnap.personalizationBlock || '').length} chars`}
                        copyText={selectedSnap.personalizationBlock || ''}
                        defaultOpen={Boolean(selectedSnap.personalizationBlock)}
                      >
                        <pre className="fd-pre">{selectedSnap.personalizationBlock || '(无)'}</pre>
                      </CollapsibleBlock>

                      <CollapsibleBlock
                        badge="assets"
                        title="Material Index"
                        meta={`${(selectedSnap.materialIndex || '').length} chars`}
                        copyText={selectedSnap.materialIndex || ''}
                        defaultOpen={false}
                      >
                        <pre className="fd-pre">{selectedSnap.materialIndex || '(无)'}</pre>
                      </CollapsibleBlock>

                      <CollapsibleBlock
                        badge="actions"
                        title="Recent Actions"
                        meta={`${selectedSnap.recentActions?.length ?? 0} 项`}
                        copyText={(selectedSnap.recentActions || []).join('\n')}
                        defaultOpen={Boolean(selectedSnap.recentActions?.length)}
                      >
                        <pre className="fd-pre">
                          {selectedSnap.recentActions?.length ? selectedSnap.recentActions.join('\n') : '(无)'}
                        </pre>
                      </CollapsibleBlock>
                    </>
                  )}

                  {liveTab === 'output' && activePass && (
                    <>
                      {activePass.handoffReason && (
                        <CollapsibleBlock badge="handoff" title="交棒原因" defaultOpen>
                          <pre className="fd-pre">
                            {activePass.handoffReason}
                            {activePass.handoffMode ? ` · mode=${activePass.handoffMode}` : ''}
                            {activePass.handoffModelReason ? `\n${activePass.handoffModelReason}` : ''}
                          </pre>
                        </CollapsibleBlock>
                      )}

                      {activePass.errorMsg && (
                        <CollapsibleBlock badge="error" badgeClass="is-err" title="上游报错" defaultOpen>
                          <pre className="fd-pre">{activePass.errorMsg}</pre>
                        </CollapsibleBlock>
                      )}

                      <CollapsibleBlock
                        badge="reply"
                        title="最终字幕 / 原始输出"
                        copyText={activePass.rawContent || activePass.reply || ''}
                        defaultOpen
                      >
                        <pre className="fd-pre">
                          {activePass.reply || activePass.rawContent || '(仅工具调用，无文本输出)'}
                        </pre>
                      </CollapsibleBlock>

                      <CollapsibleBlock
                        badge="called"
                        title={`实际触发工具 (${activePass.emittedToolNames?.length ?? 0})`}
                        defaultOpen
                      >
                        <div className="fd-kv-row">
                          {activePass.emittedToolNames?.length ? (
                            activePass.emittedToolNames.map((t, i) => (
                              <span key={`${t}_${i}`} className="fd-pill is-bright">
                                {t}
                              </span>
                            ))
                          ) : (
                            <span className="fd-pill">无</span>
                          )}
                        </div>
                      </CollapsibleBlock>

                      <CollapsibleBlock
                        badge="mounted"
                        title={`本 Pass 挂载工具 (${activePass.toolNames?.length ?? 0})`}
                        defaultOpen
                      >
                        <div className="fd-kv-row">
                          {activePass.toolNames?.map((t) => (
                            <span key={t} className="fd-pill">
                              {t}
                            </span>
                          ))}
                        </div>
                      </CollapsibleBlock>
                    </>
                  )}
                </div>
              </>
            )}
          </main>
        </div>
      ) : (
        <div className="fd-topo-wrap">
          <div className="fd-topo-stage">
            <div className="fd-topo-flow">
              <button
                type="button"
                className={`fd-topo-node ${topoNode === 'l0' ? 'is-selected' : ''}`}
                onClick={() => setTopoNode('l0')}
              >
                <span className="fd-topo-tier">L0 · FRONTEND</span>
                <span className="fd-topo-name">手势反射</span>
                <span className="fd-topo-model">flowL0.ts</span>
                <div className="fd-topo-foot">
                  <span>&lt;10ms</span>
                  <span>0 tok</span>
                </div>
              </button>

              <div className="fd-topo-edge">
                <span className="fd-topo-edge-label">未命中</span>
                <div className="fd-topo-edge-line" />
              </div>

              <button
                type="button"
                className={`fd-topo-node ${topoNode === 'fast' ? 'is-selected' : ''}`}
                onClick={() => setTopoNode('fast')}
              >
                <span className="fd-topo-tier">L1 · FAST OPS</span>
                <span className="fd-topo-name">快脑门卫</span>
                <span className="fd-topo-model">{topology?.defaultFastModel || '…'}</span>
                <div className="fd-topo-foot">
                  <span>{topology?.toolSets.fastOps.length ?? 0} tools</span>
                  <span>auto</span>
                </div>
              </button>

              <div className="fd-topo-edge">
                <span className="fd-topo-edge-label">handoff</span>
                <div className="fd-topo-edge-line" />
              </div>

              <button
                type="button"
                className={`fd-topo-node ${topoNode === 'director' ? 'is-selected' : ''}`}
                onClick={() => setTopoNode('director')}
              >
                <span className="fd-topo-tier">L2 · DIRECTOR</span>
                <span className="fd-topo-name">导演深脑</span>
                <span className="fd-topo-model">{topology?.deepModel || '…'}</span>
                <div className="fd-topo-foot">
                  <span>{topology?.toolSets.director.length ?? 0} tools</span>
                  <span>SSE 0-hop</span>
                </div>
              </button>

              <div className="fd-topo-edge">
                <span className="fd-topo-edge-label">防空/泄露</span>
                <div className="fd-topo-edge-line" />
              </div>

              <button
                type="button"
                className={`fd-topo-node ${topoNode === 'repair' ? 'is-selected' : ''}`}
                onClick={() => setTopoNode('repair')}
              >
                <span className="fd-topo-tier">PASS 2 · GUARD</span>
                <span className="fd-topo-name">纠偏 / 全量</span>
                <span className="fd-topo-model">{topology?.escalateModel || '…'}</span>
                <div className="fd-topo-foot">
                  <span>{topology?.toolSets.all.length ?? 0} tools</span>
                  <span>fallback</span>
                </div>
              </button>

              <div className="fd-topo-edge">
                <span className="fd-topo-edge-label">长对话</span>
                <div className="fd-topo-edge-line" />
              </div>

              <button
                type="button"
                className={`fd-topo-node ${topoNode === 'memory' ? 'is-selected' : ''}`}
                onClick={() => setTopoNode('memory')}
              >
                <span className="fd-topo-tier">MEMORY</span>
                <span className="fd-topo-name">4 槽压缩</span>
                <span className="fd-topo-model">compact-memory</span>
                <div className="fd-topo-foot">
                  <span>≤350 字</span>
                  <span>prefix</span>
                </div>
              </button>
            </div>
          </div>

          <div className="fd-subtabs">
            <div className="fd-subtabs-left">
              <button
                type="button"
                className={`fd-subtab ${topoTab === 'prompt' ? 'is-active' : ''}`}
                onClick={() => setTopoTab('prompt')}
              >
                {topoNode === 'l0' ? '本地规则' : 'System Prompt'}
              </button>
              {topoNode !== 'l0' && topoNode !== 'memory' && (
                <button
                  type="button"
                  className={`fd-subtab ${topoTab === 'tools' ? 'is-active' : ''}`}
                  onClick={() => setTopoTab('tools')}
                >
                  挂载工具 ({activeTopoTools.length})
                </button>
              )}
            </div>
            <div className="fd-metrics">
              <span>
                DashScope <strong>{topology?.dashscopeConfigured ? 'ON' : 'OFF'}</strong>
              </span>
              <span>
                Tokengine <strong>{topology?.tokengineConfigured ? 'ON' : 'OFF'}</strong>
              </span>
            </div>
          </div>

          <div className="fd-content-scroll">
            {topoNode === 'l0' ? (
              <div className="fd-tool-grid">
                {L0_RULES.map((r) => (
                  <CollapsibleBlock key={r.group} badge="L0" title={r.group} defaultOpen>
                    <pre className="fd-pre">{r.pattern}</pre>
                  </CollapsibleBlock>
                ))}
              </div>
            ) : topoTab === 'prompt' ? (
              <CollapsibleBlock
                badge="system"
                badgeClass="role-system"
                title={topoNode}
                meta={`${activeTopoPrompt.length} chars`}
                copyText={activeTopoPrompt}
                defaultOpen
              >
                <pre className="fd-pre">{activeTopoPrompt || '(加载中…)'}</pre>
              </CollapsibleBlock>
            ) : (
              <div className="fd-tool-grid">
                {activeTopoTools.map((t, idx) => {
                  const fn = t.function
                  if (!fn) return null
                  const schemaText = JSON.stringify(fn.parameters || {}, null, 2)
                  return (
                    <CollapsibleBlock
                      key={fn.name || idx}
                      badge="tool"
                      title={fn.name}
                      copyText={JSON.stringify(fn, null, 2)}
                      defaultOpen={false}
                    >
                      {fn.description && <pre className="fd-pre">{fn.description}</pre>}
                      <pre className="fd-pre">{schemaText}</pre>
                    </CollapsibleBlock>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
