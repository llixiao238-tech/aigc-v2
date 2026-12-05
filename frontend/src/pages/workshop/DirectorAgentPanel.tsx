import { useEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'motion/react'
import { Spinner, springGentle, springStiff } from '../../components/motion'
import {
  Sparkles,
  X,
  AlertCircle,
  Check,
  Send,
  ArrowLeft,
  PersonStanding,
  Bookmark,
} from 'lucide-react'

import './agent-panel.css'
import { ParticlesOrb, type OrbState } from './ParticlesOrb'

/* ============================ Types ============================ */

/** 14 关节姿态参数（与 DirectorConsole 的 PoseJoints 结构一致） */
export interface PoseJoints {
  bodyHeight: number
  bodyTilt: number
  headY: number
  headX: number
  lShoulderZ: number
  lShoulderX: number
  lElbow: number
  rShoulderZ: number
  rShoulderX: number
  rElbow: number
  lHipX: number
  lKnee: number
  rHipX: number
  rKnee: number
}

/** Agent 提出的单个澄清问题（含预设选项） */
export interface AgentChatQuestion {
  question: string
  options: string[]
}

/** 后端 agent-chat（agentKind=pose）返回：问题轮 或 姿态参数 */
export type DirectorAgentChatResult =
  | { type: 'questions'; questions: AgentChatQuestion[] }
  | { type: 'pose'; name: string; description: string; params: PoseJoints }

/** 调用 agent-chat 的载荷（无状态：每次携带完整问答历史） */
export interface DirectorAgentChatPayload {
  prompt: string
  history: { question: string; answer: string }[]
  feedback?: string
}

/** 进行中的一轮问答卡片状态 */
interface QARound {
  questions: AgentChatQuestion[]
  answers: (string | null)[]
  idx: number
}

interface ChatMsg {
  id: number
  role: 'user' | 'agent'
  kind: 'text' | 'pose' | 'error' | 'qa-round' | 'qa-answer'
  content?: string
  questions?: AgentChatQuestion[]
  answers?: { question: string; answer: string }[]
  /** pose：Agent 生成的姿态结果 */
  pose?: { name: string; description: string; params: PoseJoints }
  /** pose：是否已保存到姿态库 */
  saved?: boolean
  ts: number
}

export interface DirectorAgentPanelProps {
  /** 当前选中人物名（null = 未选中人物，无法生成） */
  selectedCharLabel: string | null
  /** agent-chat 调用器（宿主负责带 agentKind=pose） */
  agentChat: (payload: DirectorAgentChatPayload) => Promise<DirectorAgentChatResult>
  /** 姿态实时预览注入（作用于当前选中人物） */
  onPosePreview: (joints: PoseJoints) => void
  /** 清除预览 */
  onClearPreview: () => void
  /** 保存到姿态库（宿主负责调 API + toast） */
  onSavePose: (name: string, joints: PoseJoints, description?: string) => Promise<void>
}

/* ============================ 常量 ============================ */

/** 姿态参数摘要展示顺序与标签 */
const POSE_FIELDS: { key: keyof PoseJoints; label: string; unit: string }[] = [
  { key: 'bodyHeight', label: '髋高', unit: 'm' },
  { key: 'bodyTilt', label: '躯干', unit: '°' },
  { key: 'headY', label: '头·左右', unit: '°' },
  { key: 'headX', label: '头·俯仰', unit: '°' },
  { key: 'lShoulderZ', label: '左臂展', unit: '°' },
  { key: 'lShoulderX', label: '左臂摆', unit: '°' },
  { key: 'lElbow', label: '左肘', unit: '°' },
  { key: 'rShoulderZ', label: '右臂展', unit: '°' },
  { key: 'rShoulderX', label: '右臂摆', unit: '°' },
  { key: 'rElbow', label: '右肘', unit: '°' },
  { key: 'lHipX', label: '左腿', unit: '°' },
  { key: 'lKnee', label: '左膝', unit: '°' },
  { key: 'rHipX', label: '右腿', unit: '°' },
  { key: 'rKnee', label: '右膝', unit: '°' },
]

// 输入卡片高度下限：26(内边距) + 88(提示词区) + 9(间距) + 30(目标/发送行) + 冗余
const MIN_CARD_H = 170
// 问答阶段下限（给提问区留足空间）
const MIN_CARD_H_QA = 245

/* ============================ 子组件 ============================ */

/** 问答卡片：占据提示词框区域，切换式逐题作答（预设选项 + 其他自由填写） */
function QACard({
  round,
  busy,
  onSelect,
  onOther,
  onPrev,
  onJump,
  onSubmit,
  onExit,
}: {
  round: QARound
  busy: boolean
  onSelect: (qi: number, answer: string) => void
  onOther: (qi: number, text: string) => void
  onPrev: () => void
  onJump: (qi: number) => void
  onSubmit: () => void
  onExit: () => void
}) {
  const [otherText, setOtherText] = useState('')
  const total = round.questions.length
  const done = round.idx >= total
  const qi = round.idx
  const q = done ? null : round.questions[qi]
  const current = done ? null : round.answers[qi]
  const isCustom = !!current && !!q && !q.options.includes(current)

  useEffect(() => {
    setOtherText(isCustom && current ? current : '')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qi, done])

  const submitOther = () => {
    const t = otherText.trim()
    if (t && !busy) onOther(qi, t)
  }

  return (
    <div className="agp-qa-card">
      <div className="agp-qa-hd">
        <Sparkles size={12} style={{ color: 'var(--accent)', flexShrink: 0 }} />
        <span className="agp-qa-hd-title">
          {done ? '已完成全部问题，确认后提交' : `Agent 需要确认 ${qi + 1}/${total}`}
        </span>
        <button className="agp-icon-btn" onClick={onExit} title="退出问答（本次生成中止）">
          <X size={11} />
        </button>
      </div>

      {done ? (
        <>
          <div className="agp-qa-sum">
            {round.questions.map((qq, i) => (
              <button
                key={i}
                className="agp-qa-sum-row"
                onClick={() => onJump(i)}
                disabled={busy}
                title={`${qq.question}\n${round.answers[i]}`}
              >
                <span className="agp-qa-sum-q">Q{i + 1}</span>
                <span className="agp-qa-sum-text">{qq.question}</span>
                <span className="agp-qa-sum-ans">{round.answers[i]}</span>
              </button>
            ))}
          </div>
          <div className="agp-qa-hint-row">
            <span className="agp-qa-hint-label">点击任意一条可返回修改</span>
            <button onClick={onSubmit} disabled={busy} className="btn btn-primary agp-btn-sm" style={{ marginLeft: 'auto' }}>
              {busy ? <Spinner size="sm" /> : <Send size={11} />}
              提交回答
            </button>
          </div>
        </>
      ) : (
        q && (
          <>
            <div className="agp-qa-q">{q.question}</div>
            <div className="agp-qa-opts">
              {q.options.map((opt) => {
                const active = current === opt
                return (
                  <button
                    key={opt}
                    className={`agp-qa-opt${active ? ' active' : ''}`}
                    onClick={() => !busy && onSelect(qi, opt)}
                    title={opt}
                    disabled={busy}
                  >
                    {opt}
                  </button>
                )
              })}
            </div>
            <div className="agp-qa-othrow">
              <input
                className="agp-input"
                value={otherText}
                onChange={(e) => setOtherText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') submitOther()
                }}
                placeholder="其他：自定义回答…"
                disabled={busy}
                style={{ flex: 1, minWidth: 0, width: 'auto' }}
              />
              <button
                onClick={submitOther}
                disabled={busy || !otherText.trim()}
                className="btn agp-btn-xs"
                style={{ fontSize: 10.5, padding: '4px 10px', flexShrink: 0 }}
              >
                确认
              </button>
            </div>
            <div className="agp-qa-hint-row" style={{ marginTop: 'auto' }}>
              <button onClick={onPrev} disabled={qi === 0 || busy} className="btn agp-btn-xs">
                <ArrowLeft size={10} />
                上一题
              </button>
              <div className="agp-nav">
                {round.questions.map((_, i) => (
                  <button
                    key={i}
                    className={`agp-nav-dot${round.answers[i] ? ' on' : ''}${i === qi ? ' cur' : ''}`}
                    onClick={() => !busy && onJump(i)}
                    disabled={busy}
                    title={`第 ${i + 1} 题`}
                  />
                ))}
              </div>
            </div>
          </>
        )
      )}
    </div>
  )
}

/** 姿态结果卡片：名称 + 描述 + 参数摘要 + 保存/调整操作 */
function PoseCard({
  msg,
  isLatest,
  saving,
  onSave,
  onAdjust,
  adjustOpen,
  adjustText,
  onAdjustTextChange,
  onAdjustSubmit,
  adjustBusy,
}: {
  msg: ChatMsg
  isLatest: boolean
  saving: boolean
  onSave: () => void
  onAdjust: () => void
  adjustOpen: boolean
  adjustText: string
  onAdjustTextChange: (v: string) => void
  onAdjustSubmit: () => void
  adjustBusy: boolean
}) {
  const pose = msg.pose!
  return (
    <div className="agp-pose-card">
      <div className="agp-pose-head">
        <span className="agp-pose-ic">
          <PersonStanding size={13} />
        </span>
        <span className="agp-pose-name">{pose.name}</span>
        {msg.saved && (
          <span className="agp-pose-saved">
            <Check size={10} />
            已入库
          </span>
        )}
      </div>
      {pose.description && <div className="agp-pose-desc">{pose.description}</div>}
      <div className="agp-pose-params">
        {POSE_FIELDS.map((f) => {
          const v = pose.params[f.key]
          return (
            <span key={f.key} className={`agp-pose-param${Math.abs(v) > 0.001 ? ' on' : ''}`} title={`${f.label} ${v}${f.unit}`}>
              <i>{f.label}</i>
              <b>
                {v}
                {f.unit}
              </b>
            </span>
          )
        })}
      </div>
      {msg.saved ? null : isLatest ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', gap: 6 }}>
            <button onClick={onSave} disabled={saving} className="btn btn-primary agp-btn-sm">
              {saving ? <Spinner size="sm" /> : <Bookmark size={11} />}
              保存到姿态库
            </button>
            <button onClick={onAdjust} className="btn agp-btn-xs">
              继续调整
            </button>
          </div>
          {adjustOpen && (
            <div style={{ display: 'flex', gap: 6 }}>
              <input
                value={adjustText}
                onChange={(e) => onAdjustTextChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) onAdjustSubmit()
                }}
                className="agp-input"
                placeholder="想调整什么？例如：手臂再抬高一点"
                autoFocus
                style={{ flex: 1, minWidth: 0 }}
              />
              <button
                onClick={onAdjustSubmit}
                disabled={adjustBusy || !adjustText.trim()}
                className="btn btn-primary"
                style={{ fontSize: 10.5, padding: '4px 10px', display: 'inline-flex', alignItems: 'center', gap: 4, flexShrink: 0 }}
              >
                {adjustBusy ? <Spinner size="sm" /> : <Send size={10} />}
                发送
              </button>
            </div>
          )}
        </div>
      ) : null}
    </div>
  )
}

/* ============================ 主组件 ============================ */

let msgSeq = 1

export default function DirectorAgentPanel({
  selectedCharLabel,
  agentChat,
  onPosePreview,
  onClearPreview,
  onSavePose,
}: DirectorAgentPanelProps) {
  /* ---- 聊天状态（导演台单一会话，内存态） ---- */
  const [messages, setMessages] = useState<ChatMsg[]>([])
  const chatScrollRef = useRef<HTMLDivElement | null>(null)

  const pushMsg = (msg: Omit<ChatMsg, 'id' | 'ts'>) => {
    setMessages((prev) => [...prev, { ...msg, id: msgSeq++, ts: Date.now() }])
  }
  const patchMsgById = (id: number, patch: Partial<ChatMsg>) => {
    setMessages((prev) => {
      const idx = prev.findIndex((m) => m.id === id)
      if (idx === -1) return prev
      const next = [...prev]
      next[idx] = { ...next[idx], ...patch }
      return next
    })
  }

  /* ---- 输入卡片高度（拖拽上边缘调节） ---- */
  const [cardH, setCardH] = useState(210)
  const dragRef = useRef<{ startY: number; startH: number } | null>(null)
  const onHandlePointerDown = (e: React.PointerEvent) => {
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    dragRef.current = { startY: e.clientY, startH: cardH }
  }
  const onHandlePointerMove = (e: React.PointerEvent) => {
    if (!dragRef.current) return
    const delta = dragRef.current.startY - e.clientY
    const minH = qaRound ? MIN_CARD_H_QA : MIN_CARD_H
    const maxH = Math.max(minH + 60, window.innerHeight * 0.72)
    setCardH(Math.min(Math.max(dragRef.current.startH + delta, minH), maxH))
  }
  const onHandlePointerUp = () => {
    dragRef.current = null
  }

  /* ---- 生成流程状态机（问答 → 姿态参数 → 预览 → 入库） ---- */
  const [prompt, setPrompt] = useState('')
  const [busy, setBusy] = useState(false)
  const [qaRound, setQaRound] = useState<QARound | null>(null)
  /** 本轮会话：触发时的原始描述 + 累计问答历史 */
  const [smartPrompt, setSmartPrompt] = useState('')
  const [qaHistory, setQaHistory] = useState<{ question: string; answer: string }[]>([])
  /** 「继续调整」输入态：目标姿态消息 id */
  const [adjustMsgId, setAdjustMsgId] = useState<number | null>(null)
  const [adjustText, setAdjustText] = useState('')
  const [adjustBusy, setAdjustBusy] = useState(false)
  /** 保存中姿态消息 id */
  const [savingPoseId, setSavingPoseId] = useState<number | null>(null)

  /** 最新一条姿态消息 id（保存/调整操作只挂在它上面） */
  const lastPoseId = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].kind === 'pose') return messages[i].id
    }
    return null
  }, [messages])

  /* 提示词框滚动条：仅在滚动时浮现 */
  const [taScrolling, setTaScrolling] = useState(false)
  const taScrollTimer = useRef<number | undefined>(undefined)
  const handleTaScroll = () => {
    setTaScrolling(true)
    window.clearTimeout(taScrollTimer.current)
    taScrollTimer.current = window.setTimeout(() => setTaScrolling(false), 700)
  }

  /* 聊天区滚动条：同上 */
  const [chatScrolling, setChatScrolling] = useState(false)
  const chatScrollTimer = useRef<number | undefined>(undefined)
  const handleChatScroll = () => {
    setChatScrolling(true)
    window.clearTimeout(chatScrollTimer.current)
    chatScrollTimer.current = window.setTimeout(() => setChatScrolling(false), 700)
  }

  const orbState: OrbState = useMemo(() => (busy ? 'busy' : 'idle'), [busy])

  /** 应用 agent-chat 结果：新一轮问题（弹出问答卡）或姿态参数（预览+卡片） */
  const applyAgentResult = (res: DirectorAgentChatResult) => {
    if (res.type === 'questions' && res.questions.length > 0) {
      pushMsg({ role: 'agent', kind: 'qa-round', questions: res.questions })
      setQaRound({ questions: res.questions, answers: res.questions.map(() => null), idx: 0 })
    } else if (res.type === 'pose' && res.params) {
      setQaRound(null)
      pushMsg({
        role: 'agent',
        kind: 'pose',
        pose: { name: res.name, description: res.description, params: res.params },
      })
      // 实时预览：人物立即摆出该姿态（编辑态可见）
      onPosePreview(res.params)
    } else {
      setQaRound(null)
      pushMsg({ role: 'agent', kind: 'error', content: '返回结果为空，请重试' })
    }
  }

  /** 发送：需先选中人物 */
  const handleSend = () => {
    if (busy || qaRound || !selectedCharLabel) return
    void startSmart()
  }
  const sendDisabled = busy || !!qaRound || !selectedCharLabel

  /** 启动：发送原始描述给 Agent（LLM 判断澄清或直接出参数） */
  const startSmart = async () => {
    const p = prompt.trim()
    if (!p) return
    pushMsg({ role: 'user', kind: 'text', content: p })
    setSmartPrompt(p)
    setQaHistory([])
    setAdjustMsgId(null)
    setQaRound(null)
    setBusy(true)
    try {
      const res = await agentChat({ prompt: p, history: [] })
      applyAgentResult(res)
    } catch (err) {
      setQaRound(null)
      pushMsg({ role: 'agent', kind: 'error', content: err instanceof Error ? err.message : '生成失败，请重试' })
    } finally {
      setBusy(false)
    }
  }

  /** 问答卡：选中预设选项 / 填写其他（自动跳下一题） */
  const handleQAAnswer = (qi: number, answer: string) => {
    setQaRound((r) => {
      if (!r) return r
      const answers = [...r.answers]
      answers[qi] = answer
      return { ...r, answers, idx: Math.min(qi + 1, r.questions.length) }
    })
  }

  /** 提交全部回答：写入聊天 + 累计历史，请求下一轮 */
  const submitQA = async () => {
    if (!qaRound || busy) return
    const pairs: { question: string; answer: string }[] = []
    qaRound.questions.forEach((q, i) => {
      const a = qaRound.answers[i]
      if (a) pairs.push({ question: q.question, answer: a })
    })
    if (pairs.length < qaRound.questions.length) {
      setQaRound((r) => (r ? { ...r, idx: qaRound.answers.findIndex((a) => !a) } : r))
      return
    }
    pushMsg({ role: 'user', kind: 'qa-answer', answers: pairs })
    const history = [...qaHistory, ...pairs]
    setQaHistory(history)
    setBusy(true)
    try {
      const res = await agentChat({ prompt: smartPrompt, history })
      applyAgentResult(res)
    } catch (err) {
      setQaRound(null)
      pushMsg({ role: 'agent', kind: 'error', content: err instanceof Error ? err.message : '生成失败，请重试' })
    } finally {
      setBusy(false)
    }
  }

  /** 保存到姿态库 */
  const savePose = async (m: ChatMsg) => {
    if (!m.pose || m.saved || savingPoseId != null) return
    setSavingPoseId(m.id)
    try {
      await onSavePose(m.pose.name, m.pose.params, m.pose.description)
      patchMsgById(m.id, { saved: true })
    } catch (err) {
      pushMsg({ role: 'agent', kind: 'error', content: err instanceof Error ? err.message : '保存失败，请重试' })
    } finally {
      setSavingPoseId(null)
    }
  }

  /** 继续调整：提交修改意见，请求新姿态 */
  const submitAdjust = async () => {
    const fb = adjustText.trim()
    if (!fb || adjustBusy) return
    setAdjustBusy(true)
    try {
      const res = await agentChat({ prompt: smartPrompt, history: qaHistory, feedback: fb })
      setAdjustMsgId(null)
      setAdjustText('')
      applyAgentResult(res)
    } catch (err) {
      pushMsg({ role: 'agent', kind: 'error', content: err instanceof Error ? err.message : '调整失败，请重试' })
    } finally {
      setAdjustBusy(false)
    }
  }

  // 新消息自动滚底
  useEffect(() => {
    const el = chatScrollRef.current
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
  }, [messages.length, messages[messages.length - 1]?.kind])

  const minCardH = qaRound ? MIN_CARD_H_QA : MIN_CARD_H
  useEffect(() => {
    setCardH((h) => (h < minCardH ? minCardH : h))
  }, [minCardH])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      {/* ===== 面板头 ===== */}
      <div className="agp-head">
        <div className="agp-avatar agp-avatar-lg">
          <ParticlesOrb state={orbState} />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="agp-title">
            导演台 Agent
            <span className="agp-live">
              <span className="agp-live-dot" />
              在线
            </span>
          </div>
          <div className="agp-sub">
            {selectedCharLabel ? `目标角色 · ${selectedCharLabel}` : '未选中角色 · 点击场景中的人物后开始'}
          </div>
        </div>
      </div>

      {/* ===== 聊天区 ===== */}
      <div
        ref={chatScrollRef}
        className={`agp-chat fancy-scroll${chatScrolling ? ' scrolling' : ''}`}
        onScroll={handleChatScroll}
      >
        {messages.length === 0 && (
          <motion.div
            className="agp-row-agent"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={springGentle}
          >
            <div className="agp-empty-card">
              <div className="agp-empty-title">
                <Sparkles size={12} />
                用一句话描述姿态
              </div>
              <div className="agp-empty-body">
                选中角色后发送描述，我会先确认关键细节，然后生成 14 关节姿态参数并在场景中实时预览，满意即可保存到姿态库。
              </div>
              <div className="agp-empty-chips">
                {['双手抱胸，头微微向左偏，重心放松', '右手指向前方，身体前倾，目视所指方向'].map((s) => (
                  <button key={s} className="agp-empty-chip" onClick={() => setPrompt(s)} title="填入描述">
                    <PersonStanding size={11} />
                    {s.length > 14 ? `${s.slice(0, 14)}…` : s}
                  </button>
                ))}
              </div>
            </div>
          </motion.div>
        )}
        {messages.map((m) => {
          if (m.role === 'user') {
            return (
              <motion.div
                key={m.id}
                className="agp-row-user"
                initial={{ opacity: 0, y: 8, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={springGentle}
              >
                {m.kind === 'qa-answer' ? (
                  <div className="agp-bubble-user" style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                    {(m.answers || []).map((a, i) => (
                      <div key={i} className="agp-ans-row">
                        <span className="agp-ans-num">Q{i + 1}</span>
                        <span className="agp-ans-val">{a.answer}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="agp-bubble-user">{m.content}</div>
                )}
              </motion.div>
            )
          }
          // agent 消息
          return (
            <motion.div
              key={m.id}
              className="agp-row-agent"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={springGentle}
            >
              <div className="agp-bubble-agent">
                {m.kind === 'qa-round' ? (
                  <>
                    <div className="agp-msg-label">我需要先确认几个细节：</div>
                    <div className="agp-qa-list">
                      {(m.questions || []).map((q, i) => (
                        <div key={i} className="agp-qa-item">
                          <span className="agp-qa-num">Q{i + 1}</span>
                          <span>
                            {q.question}
                            {!!q.options?.length && <span className="agp-qa-hint">（{q.options.join(' / ')}）</span>}
                          </span>
                        </div>
                      ))}
                    </div>
                  </>
                ) : m.kind === 'pose' && m.pose ? (
                  <PoseCard
                    msg={m}
                    isLatest={m.id === lastPoseId}
                    saving={savingPoseId === m.id}
                    onSave={() => void savePose(m)}
                    onAdjust={() => {
                      setAdjustMsgId(adjustMsgId === m.id ? null : m.id)
                      setAdjustText('')
                    }}
                    adjustOpen={adjustMsgId === m.id}
                    adjustText={adjustText}
                    onAdjustTextChange={setAdjustText}
                    onAdjustSubmit={() => void submitAdjust()}
                    adjustBusy={adjustBusy}
                  />
                ) : m.kind === 'error' ? (
                  <div className="agp-err-row">
                    <AlertCircle size={11} />
                    {m.content}
                  </div>
                ) : (
                  <span style={{ whiteSpace: 'pre-wrap' }}>{m.content}</span>
                )}
              </div>
            </motion.div>
          )
        })}
      </div>

      {/* ===== 输入卡片 ===== */}
      <div style={{ flexShrink: 0 }}>
        <div className="agp-gen-card" style={{ height: cardH }}>
          <div
            className="agp-drag-handle"
            onPointerDown={onHandlePointerDown}
            onPointerMove={onHandlePointerMove}
            onPointerUp={onHandlePointerUp}
            onPointerCancel={onHandlePointerUp}
            title="拖拽调节高度"
          />

          <div
            className="fancy-scroll"
            style={{
              flex: 1,
              minHeight: 0,
              overflowY: 'auto',
              padding: '8px 10px',
              display: 'flex',
              flexDirection: 'column',
              gap: 9,
            }}
          >
            {/* 提示词 / 问答卡片 / 分析中 */}
            <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 88 }}>
              {qaRound ? (
                <QACard
                  round={qaRound}
                  busy={busy}
                  onSelect={handleQAAnswer}
                  onOther={handleQAAnswer}
                  onPrev={() => setQaRound((r) => (r ? { ...r, idx: Math.max(0, r.idx - 1) } : r))}
                  onJump={(qi) => setQaRound((r) => (r ? { ...r, idx: qi } : r))}
                  onSubmit={() => void submitQA()}
                  onExit={() => setQaRound(null)}
                />
              ) : busy ? (
                <div className="agp-analyzing">
                  <div className="agp-analyzing-hd">
                    <span className="agp-analyzing-ic">
                      <Sparkles size={12} />
                    </span>
                    Agent 正在设计姿态
                    <span className="agp-dots">
                      <i />
                      <i />
                      <i />
                    </span>
                  </div>
                  <div className="agp-skel-col">
                    <div className="agp-skel" style={{ width: '86%' }} />
                    <div className="agp-skel" style={{ width: '64%', animationDelay: '0.15s' }} />
                    <div className="agp-skel" style={{ width: '42%', animationDelay: '0.3s' }} />
                  </div>
                </div>
              ) : (
                <div style={{ position: 'relative', flex: 1, minHeight: 88 }}>
                  <textarea
                    className={`textarea fancy-scroll${taScrolling ? ' scrolling' : ''}`}
                    placeholder={
                      selectedCharLabel
                        ? `描述${selectedCharLabel}的姿态，如：双手叉腰，微微右转头…`
                        : '请先在场景中选中一个人物…'
                    }
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    onScroll={handleTaScroll}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                        e.preventDefault()
                        if (!sendDisabled) handleSend()
                      }
                    }}
                    style={{ height: '100%', minHeight: 88, resize: 'none' }}
                  />
                </div>
              )}
            </div>

            {/* 底部行：目标角色 + 发送 */}
            {!qaRound && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span
                  className={`agp-target-chip${selectedCharLabel ? '' : ' off'}`}
                  title={selectedCharLabel ? `姿态将实时预览到 ${selectedCharLabel}` : '未选中人物，无法生成'}
                >
                  <PersonStanding size={11} />
                  {selectedCharLabel || '未选中角色'}
                </span>
                <button
                  className="btn btn-primary"
                  onClick={handleSend}
                  disabled={sendDisabled}
                  title={selectedCharLabel ? '发送给 Agent 生成姿态' : '请先选中人物'}
                  style={{ width: 34, height: 30, borderRadius: 10, justifyContent: 'center', padding: 0, flexShrink: 0, marginLeft: 'auto' }}
                >
                  {busy ? <Spinner size="sm" /> : <Send size={14} />}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
