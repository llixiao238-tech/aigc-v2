import {
  BadgeCheck,
  Clapperboard,
  Clock,
  Coins,
  Film,
  LayoutGrid,
  Megaphone,
  PenLine,
  Users,
} from 'lucide-react'
import type { Order } from './orderTypes'
import { KIND_META, MODE_META, STATUS_META } from './orderTypes'
import { enterpriseColor } from './orderMock'

const KIND_ICON: Record<string, React.ReactNode> = {
  clapper: <Clapperboard size={20} />,
  film: <Film size={20} />,
  megaphone: <Megaphone size={20} />,
  layout: <LayoutGrid size={20} />,
  users: <Users size={20} />,
  pencil: <PenLine size={20} />,
}

/** 剩余天数：截止当天算 0 天 */
export function daysLeft(deadline: string): number {
  const end = new Date(deadline.replace(/-/g, '/') + ' 23:59:59').getTime()
  if (isNaN(end)) return 0
  return Math.max(0, Math.ceil((end - Date.now()) / 86400000))
}

export function deadlineLabel(deadline: string): { text: string; urgent: boolean } {
  const d = daysLeft(deadline)
  if (d <= 0) return { text: '今日截止', urgent: true }
  if (d <= 3) return { text: `剩 ${d} 天`, urgent: true }
  return { text: `剩 ${d} 天`, urgent: false }
}

export default function OrderCard({
  order,
  relation,
  onOpen,
}: {
  order: Order
  /** 与当前用户的关系，用于卡片右上角角标 */
  relation?: 'applied' | 'published' | 'accepted' | null
  onOpen: () => void
}) {
  const kind = KIND_META[order.kind]
  const status = STATUS_META[order.status]
  const mode = MODE_META[order.mode]
  const [color, bg] = enterpriseColor(order.enterprise.name)
  const dl = deadlineLabel(order.deadline)
  const isClosed = order.status === 'CLOSED' || order.status === 'COMPLETED'

  return (
    <div
      className="oz-card"
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onOpen()
        }
      }}
      aria-label={`查看订单 ${order.title}`}
    >
      {/* 顶部类型色带 */}
      <div className="oz-card-band" style={{ background: `linear-gradient(120deg, ${color}22, transparent 72%)` }}>
        <div
          className="oz-card-kind"
          style={{ color, background: bg, borderColor: `${color}33` }}
        >
          {KIND_ICON[kind.icon]}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginLeft: 'auto' }}>
          {relation && (
            <span className="oz-badge-relation">
              {relation === 'applied' ? '已报名' : relation === 'published' ? '我发布的' : '承接中'}
            </span>
          )}
          <span className={status.tag} style={{ fontSize: 11.5 }}>
            {status.label}
          </span>
        </div>
      </div>

      <div style={{ padding: '14px 16px 16px', display: 'flex', flexDirection: 'column', gap: 10, flex: 1 }}>
        <div className="oz-card-title" title={order.title}>
          {order.title}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
          <span
            className="oz-logo"
            style={{ color, background: bg, borderColor: `${color}33` }}
            aria-hidden="true"
          >
            {order.enterprise.name.slice(0, 1)}
          </span>
          <span className="oz-ent-name" title={order.enterprise.name}>
            {order.enterprise.name}
          </span>
          {order.enterprise.verified && (
            <BadgeCheck size={13} style={{ color: 'var(--info)', flexShrink: 0 }} aria-label="已认证企业" />
          )}
          <span className="oz-ent-industry">{order.enterprise.industry}</span>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          <span className="oz-chip" style={{ color, borderColor: `${color}44`, background: bg }}>
            {kind.label}
          </span>
          <span className="oz-chip">{mode.label}</span>
          {order.episodeCount && order.episodeCount > 1 && (
            <span className="oz-chip">{order.episodeCount} 集</span>
          )}
          {order.episodeDuration && <span className="oz-chip">单集 {order.episodeDuration} 分钟</span>}
          {order.styleLabel && <span className="oz-chip">{order.styleLabel}</span>}
        </div>

        <div className="oz-card-genres">
          {order.genres.slice(0, 3).map((g) => (
            <span key={g}>#{g}</span>
          ))}
        </div>

        {typeof order.myProgress === 'number' && order.status === 'IN_PROGRESS' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <div className="oz-progress-track">
              <div className="oz-progress-bar" style={{ width: `${order.myProgress}%` }} />
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>
              承接进度 {order.myProgress}% · {order.myStage || ''}
            </div>
          </div>
        )}

        <div className="oz-card-foot">
          <span className="oz-budget">
            <Coins size={13} />
            {order.budget.toLocaleString('zh-CN')}
            <em>积分</em>
          </span>
          <span className="oz-foot-item" title="报名 / 承接人数">
            <Users size={12.5} />
            {order.applicants.length} 人报名
          </span>
          <span
            className={`oz-foot-item${dl.urgent && !isClosed ? ' is-urgent' : ''}`}
            title={`截止 ${order.deadline}`}
          >
            <Clock size={12.5} />
            {isClosed ? order.deadline : dl.text}
          </span>
        </div>
      </div>
    </div>
  )
}
