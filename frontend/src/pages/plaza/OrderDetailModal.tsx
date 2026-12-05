import { useState } from 'react'
import {
  AlertCircle,
  ArrowRight,
  BadgeCheck,
  CalendarClock,
  CheckCircle2,
  Coins,
  FileText,
  Link2,
  Lock,
  Paperclip,
  Send,
  Star,
  UserRound,
  Users,
} from 'lucide-react'
import { AppleModal, Field } from '../../components/ui/apple-ui'
import type { Order } from './orderTypes'
import { KIND_META, MODE_META, SCOPE_META, STATUS_META } from './orderTypes'
import { enterpriseColor } from './orderMock'

export type OrderViewer = 'guest' | 'applicant' | 'contractor' | 'owner'

export default function OrderDetailModal({
  order,
  viewer,
  onClose,
  onApply,
  onWithdraw,
  onAcceptApplicant,
  onSubmitDelivery,
  onApprove,
  onReject,
  onEnterProject,
}: {
  order: Order
  viewer: OrderViewer
  onClose: () => void
  onApply: (payload: { intro: string; portfolio: string; quote: string }) => void
  onWithdraw: () => void
  onAcceptApplicant: (applicantId: string) => void
  onSubmitDelivery: () => void
  onApprove: () => void
  onReject: () => void
  onEnterProject: () => void
}) {
  const kind = KIND_META[order.kind]
  const status = STATUS_META[order.status]
  const mode = MODE_META[order.mode]
  const [color, bg] = enterpriseColor(order.enterprise.name)
  const [applying, setApplying] = useState(false)
  const [intro, setIntro] = useState('')
  const [portfolio, setPortfolio] = useState('')
  const [quote, setQuote] = useState('')
  const [error, setError] = useState('')

  const isOpenForSignup = order.status === 'RECRUITING'

  const submitApply = () => {
    if (intro.trim().length < 10) {
      setError('请至少用 10 个字说明你的承接方案与团队情况')
      return
    }
    setError('')
    onApply({ intro: intro.trim(), portfolio: portfolio.trim(), quote: quote.trim() })
    setApplying(false)
  }

  return (
    <AppleModal title="订单详情" icon={FileText} onClose={onClose} width={960}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxHeight: '72vh', overflowY: 'auto', paddingRight: 4 }}>
        {/* 标题区 */}
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14 }}>
          <span className="oz-logo" style={{ color, background: bg, borderColor: `${color}33`, width: 46, height: 46, fontSize: 19 }}>
            {order.enterprise.name.slice(0, 1)}
          </span>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 5 }}>
              <span style={{ fontSize: 19, fontWeight: 700, letterSpacing: '-0.02em' }}>{order.title}</span>
              <span className={status.tag} style={{ fontSize: 11.5 }}>{status.label}</span>
              <span className="oz-chip" style={{ color, borderColor: `${color}44`, background: bg }}>{kind.label}</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: 'var(--text-secondary)', flexWrap: 'wrap' }}>
              <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{order.enterprise.name}</span>
              {order.enterprise.verified && <BadgeCheck size={13} style={{ color: 'var(--info)' }} />}
              <span>·</span>
              <span>{order.enterprise.industry}</span>
              <span>·</span>
              <span>{order.code}</span>
            </div>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 296px', gap: 18, alignItems: 'start' }}>
          {/* 左：需求正文 */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18, minWidth: 0 }}>
            <Section title="项目背景">
              <p className="oz-p">{order.background}</p>
            </Section>

            <Section title="需求描述">
              <p className="oz-p" style={{ whiteSpace: 'pre-wrap' }}>{order.requirement}</p>
            </Section>

            <Section title="交付物">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {order.deliverables.map((d) => (
                  <div key={d.name} className="oz-deliverable">
                    <CheckCircle2 size={15} style={{ color: d.required ? 'var(--success)' : 'var(--text-tertiary)', flexShrink: 0, marginTop: 2 }} />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 600 }}>
                        {d.name}
                        {d.required && <span style={{ color: 'var(--error)', marginLeft: 3 }}>*</span>}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-tertiary)', marginTop: 2, lineHeight: 1.6 }}>{d.desc}</div>
                    </div>
                  </div>
                ))}
              </div>
            </Section>

            <Section title="验收标准">
              <ol className="oz-criteria">
                {order.criteria.map((c, i) => (
                  <li key={i}><span>{i + 1}</span>{c}</li>
                ))}
              </ol>
            </Section>

            {order.refs.length > 0 && (
              <Section title="参考素材">
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {order.refs.map((r) => (
                    <span key={r.name} className="oz-file">
                      <Paperclip size={12} />
                      {r.name}
                      <em>{r.type}</em>
                    </span>
                  ))}
                </div>
                {order.secrecy !== '公开' && (
                  <div className="oz-hint">
                    <Lock size={12} />
                    该订单保密等级为「{order.secrecy}」，素材在{order.secrecy === '签约后可见' ? '确认承接' : '报名通过'}后可下载
                  </div>
                )}
              </Section>
            )}

            {/* 报名 / 承接情况 */}
            <Section title={`报名与承接（${order.applicants.length}）`}>
              {order.applicants.length === 0 ? (
                <div className="oz-empty">还没有人报名，成为第一个承接方</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {order.applicants.map((a) => (
                    <div key={a.id} className="oz-applicant">
                      <span className="oz-applicant-avatar">
                        {a.type === 'CLASS' ? <Users size={14} /> : <UserRound size={14} />}
                      </span>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                          <span style={{ fontSize: 13, fontWeight: 600 }}>{a.name}</span>
                          <span className="oz-chip" style={{ fontSize: 10.5 }}>{SCOPE_META[a.type].label}</span>
                          {typeof a.rating === 'number' && (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 11.5, color: 'var(--warning)' }}>
                              <Star size={11} fill="currentColor" />
                              {a.rating}
                            </span>
                          )}
                          {a.status === 'ACCEPTED' && <span className="tag tag-success" style={{ fontSize: 10.5 }}>已选用</span>}
                          {a.status === 'REJECTED' && <span className="tag tag-neutral" style={{ fontSize: 10.5 }}>未选用</span>}
                        </div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-tertiary)', marginTop: 3 }}>
                          {[a.school, a.teacher && `指导老师 ${a.teacher}`, `报名于 ${a.appliedAt}`].filter(Boolean).join(' · ')}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 6, lineHeight: 1.65 }}>{a.intro}</div>
                        <div style={{ display: 'flex', gap: 12, marginTop: 5, fontSize: 11.5, color: 'var(--text-tertiary)', flexWrap: 'wrap' }}>
                          {a.portfolio && (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                              <Link2 size={11} />{a.portfolio}
                            </span>
                          )}
                          {typeof a.quote === 'number' && (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                              <Coins size={11} />自报价 {a.quote.toLocaleString('zh-CN')} 积分
                            </span>
                          )}
                        </div>
                      </div>
                      {viewer === 'owner' && order.status === 'RECRUITING' && a.status === 'PENDING' && (
                        <button
                          className="btn btn-primary"
                          style={{ height: 30, padding: '0 12px', fontSize: 12, flexShrink: 0 }}
                          onClick={() => onAcceptApplicant(a.id)}
                        >
                          选用
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </Section>
          </div>

          {/* 右：商业条件 + 操作 */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14, position: 'sticky', top: 0 }}>
            <div className="oz-side-card">
              <div style={{ fontSize: 11.5, color: 'var(--text-tertiary)', marginBottom: 4 }}>预算（积分）</div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                <span style={{ fontSize: 26, fontWeight: 700, letterSpacing: '-0.02em' }}>{order.budget.toLocaleString('zh-CN')}</span>
                <span style={{ fontSize: 12, color: 'var(--text-tertiary)' }}>积分</span>
              </div>
              <div className="oz-hint" style={{ marginTop: 8 }}>
                <AlertCircle size={12} />
                预算仅作记录，平台不代收代付，实际结算由双方线下完成
              </div>
            </div>

            <div className="oz-side-card">
              <SideRow label="截止时间" value={order.deadline} icon={<CalendarClock size={13} />} />
              <SideRow label="撮合方式" value={mode.label} hint={mode.hint} />
              <SideRow
                label="允许承接"
                value={order.contractorScope.map((s) => SCOPE_META[s].label).join(' / ')}
              />
              <SideRow label="难度" value={order.difficulty} />
              <SideRow label="保密等级" value={order.secrecy} />
              <SideRow label="作品公开" value={order.allowShowcase ? '允许展示' : '不公开'} />
            </div>

            <div className="oz-side-card" style={{ gap: 9 }}>
              {viewer === 'guest' && isOpenForSignup && (
                <>
                  {order.mode === 'FIRST_COME' ? (
                    <button className="btn btn-primary" style={{ height: 42, width: '100%' }} onClick={() => onApply({ intro: '符合条件的抢单承接', portfolio: '', quote: '' })}>
                      <Send size={15} />
                      立即接单
                    </button>
                  ) : (
                    <button
                      className="btn btn-primary"
                      style={{ height: 42, width: '100%' }}
                      onClick={() => {
                        setApplying((v) => !v)
                        setError('')
                      }}
                    >
                      <Send size={15} />
                      {order.mode === 'CONTEST' ? '提交比稿方案' : '报名承接'}
                    </button>
                  )}
                  <div style={{ fontSize: 11.5, color: 'var(--text-tertiary)', lineHeight: 1.65 }}>
                    {mode.hint}。报名后企业可在报名列表中挑选承接方。
                  </div>
                </>
              )}

              {viewer === 'guest' && !isOpenForSignup && (
                <div className="oz-empty" style={{ padding: '10px 0' }}>
                  该订单当前为「{status.label}」，暂不接受新的报名
                </div>
              )}

              {viewer === 'applicant' && (
                <>
                  <div className="oz-state-line">
                    <span style={{ width: 7, height: 7, borderRadius: 99, background: 'var(--warning)', display: 'inline-block' }} />
                    已报名，等待企业选择
                  </div>
                  <button className="btn btn-secondary" style={{ height: 38, width: '100%' }} onClick={onWithdraw}>
                    撤回报名
                  </button>
                </>
              )}

              {viewer === 'contractor' && (
                <>
                  {typeof order.myProgress === 'number' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, color: 'var(--text-tertiary)' }}>
                        <span>承接进度</span>
                        <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{order.myProgress}%</span>
                      </div>
                      <div className="oz-progress-track">
                        <div className="oz-progress-bar" style={{ width: `${order.myProgress}%` }} />
                      </div>
                      {order.myStage && <div style={{ fontSize: 11.5, color: 'var(--text-tertiary)', lineHeight: 1.6 }}>{order.myStage}</div>}
                    </div>
                  )}
                  {order.projectId && (
                    <button className="btn btn-primary" style={{ height: 40, width: '100%' }} onClick={onEnterProject}>
                      进入创作项目
                      <ArrowRight size={15} />
                    </button>
                  )}
                  {order.status === 'IN_PROGRESS' && (
                    <button className="btn btn-secondary" style={{ height: 38, width: '100%' }} onClick={onSubmitDelivery}>
                      <Send size={14} />
                      提交交付
                    </button>
                  )}
                  {order.status === 'REVIEWING' && (
                    <div className="oz-empty" style={{ padding: '10px 0' }}>已提交交付，等待企业验收</div>
                  )}
                  {order.status === 'COMPLETED' && (
                    <div className="oz-state-line" style={{ color: 'var(--success)' }}>
                      <CheckCircle2 size={14} />
                      已验收通过
                    </div>
                  )}
                </>
              )}

              {viewer === 'owner' && (
                <>
                  {order.status === 'RECRUITING' && (
                    <div style={{ fontSize: 12, color: 'var(--text-tertiary)', lineHeight: 1.7 }}>
                      {order.applicants.length === 0
                        ? '还没有人报名，需求仍在广场招募中。'
                        : `共 ${order.applicants.length} 份报名，在上方「报名与承接」列表中点击「选用」确认承接方。`}
                    </div>
                  )}
                  {order.status === 'REVIEWING' && (
                    <>
                      <button className="btn btn-primary" style={{ height: 40, width: '100%' }} onClick={onApprove}>
                        <CheckCircle2 size={15} />
                        验收通过
                      </button>
                      <button className="btn btn-secondary" style={{ height: 38, width: '100%' }} onClick={onReject}>
                        打回修改
                      </button>
                    </>
                  )}
                  {order.status === 'IN_PROGRESS' && (
                    <div style={{ fontSize: 12, color: 'var(--text-tertiary)', lineHeight: 1.7 }}>
                      承接方制作中，交付后可在此验收。
                    </div>
                  )}
                  {(order.status === 'COMPLETED' || order.status === 'CLOSED') && (
                    <div className="oz-empty" style={{ padding: '8px 0' }}>订单已{status.label}</div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>

        {/* 报名表单 */}
        {applying && viewer === 'guest' && (
          <div className="oz-apply-box">
            <div style={{ fontSize: 13.5, fontWeight: 700, marginBottom: 4 }}>
              {order.mode === 'CONTEST' ? '提交比稿方案' : '报名承接'}
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--text-tertiary)', marginBottom: 12, lineHeight: 1.65 }}>
              企业会结合方案说明与作品集挑选承接方，越具体越容易被选中。
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <Field label="方案说明" required>
                <textarea
                  className="textarea"
                  rows={4}
                  value={intro}
                  onChange={(e) => setIntro(e.target.value)}
                  placeholder="说明你的团队构成、擅长方向、对本需求的理解与执行计划…"
                  style={{ lineHeight: 1.7, fontSize: 12.5 }}
                />
              </Field>
              <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: 12 }}>
                <Field label="作品集 / 案例">
                  <input
                    className="input"
                    value={portfolio}
                    onChange={(e) => setPortfolio(e.target.value)}
                    placeholder="作品名称或链接"
                  />
                </Field>
                <Field label="自报价（积分，可空）">
                  <input
                    className="input"
                    value={quote}
                    inputMode="numeric"
                    onChange={(e) => setQuote(e.target.value.replace(/[^\d]/g, ''))}
                    placeholder={String(order.budget)}
                  />
                </Field>
              </div>
              {error && (
                <div className="oz-error">
                  <AlertCircle size={14} />
                  {error}
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button className="btn btn-secondary" onClick={() => setApplying(false)}>取消</button>
                <button className="btn btn-primary" onClick={submitApply}>提交报名</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppleModal>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
      <div className="oz-section-title">{title}</div>
      {children}
    </div>
  )
}

function SideRow({ label, value, hint, icon }: { label: string; value: string; hint?: string; icon?: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 2, padding: '7px 0' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: 'var(--text-tertiary)' }}>
        {icon}
        {label}
      </div>
      <div style={{ fontSize: 13, fontWeight: 600, marginLeft: icon ? 19 : 0 }}>{value}</div>
      {hint && <div style={{ fontSize: 11, color: 'var(--text-tertiary)', marginLeft: icon ? 19 : 0, lineHeight: 1.6 }}>{hint}</div>}
    </div>
  )
}
