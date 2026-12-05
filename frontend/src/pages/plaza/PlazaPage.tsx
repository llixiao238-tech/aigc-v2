import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ArrowUpDown,
  Coins,
  Compass,
  Megaphone,
  Plus,
  Search,
  Sparkles,
  Users,
} from 'lucide-react'
import { AppleSelect } from '../../components/ui/apple-ui'
import { feedback } from '../../components/ui/feedback'
import OrderCard from './OrderCard'
import OrderDetailModal, { type OrderViewer } from './OrderDetailModal'
import PublishOrderModal from './PublishOrderModal'
import { MOCK_ORDERS } from './orderMock'
import type { Order, OrderKind, OrderMode, OrderTab } from './orderTypes'
import { KIND_META, MODE_META } from './orderTypes'

/** 演示账号已承接 / 已发布的需求（前端假数据版本，仅用于展示两种视角） */
const APPLIED_IDS = ['o-1004', 'o-1007']
const PUBLISHED_IDS = ['o-1002', 'o-1006', 'o-1009']

type SortKey = 'LATEST' | 'BUDGET' | 'DEADLINE'

const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: 'LATEST', label: '最新发布' },
  { value: 'BUDGET', label: '预算从高到低' },
  { value: 'DEADLINE', label: '截止时间最近' },
]

const MODE_FILTER_OPTIONS: { value: 'ALL' | OrderMode; label: string }[] = [
  { value: 'ALL', label: '全部撮合方式' },
  ...(Object.keys(MODE_META) as OrderMode[]).map((m) => ({ value: m, label: MODE_META[m].label })),
]

function viewerOf(order: Order): OrderViewer {
  if (PUBLISHED_IDS.includes(order.id)) return 'owner'
  if (APPLIED_IDS.includes(order.id)) {
    if (order.status === 'IN_PROGRESS' || order.status === 'REVIEWING' || order.status === 'COMPLETED') return 'contractor'
    return order.myApplyStatus === 'PENDING' ? 'applicant' : 'contractor'
  }
  return 'guest'
}

function sortValue(a: Order, b: Order, key: SortKey): number {
  if (key === 'BUDGET') return b.budget - a.budget
  if (key === 'DEADLINE') return a.deadline.localeCompare(b.deadline)
  return b.createdAt.localeCompare(a.createdAt)
}

export default function PlazaPage() {
  const navigate = useNavigate()
  const [orders, setOrders] = useState<Order[]>(MOCK_ORDERS)
  const [tab, setTab] = useState<OrderTab>('all')
  const [kind, setKind] = useState<'ALL' | OrderKind>('ALL')
  const [mode, setMode] = useState<'ALL' | OrderMode>('ALL')
  const [sort, setSort] = useState<SortKey>('LATEST')
  const [keyword, setKeyword] = useState('')
  const [openId, setOpenId] = useState<string | null>(null)
  const [publishOpen, setPublishOpen] = useState(false)

  const patchOrder = (id: string, patch: Partial<Order> | ((o: Order) => Partial<Order>)) => {
    setOrders((prev) =>
      prev.map((o) => (o.id === id ? { ...o, ...(typeof patch === 'function' ? patch(o) : patch) } : o)),
    )
  }

  const counts = useMemo(
    () => ({
      // 广场只展示在流转中的需求，已关闭不再出现
      all: orders.filter((o) => o.status !== 'CLOSED').length,
      applied: orders.filter((o) => APPLIED_IDS.includes(o.id)).length,
      published: orders.filter((o) => PUBLISHED_IDS.includes(o.id)).length,
      recruiting: orders.filter((o) => o.status === 'RECRUITING').length,
      inProgress: orders.filter((o) => o.status === 'IN_PROGRESS' || o.status === 'REVIEWING').length,
      reviewed: orders.filter((o) => o.status === 'COMPLETED').length,
    }),
    [orders],
  )

  const visible = useMemo(() => {
    let list = tab === 'all' ? orders.filter((o) => o.status !== 'CLOSED') : orders
    if (tab === 'applied') list = list.filter((o) => APPLIED_IDS.includes(o.id))
    if (tab === 'published') list = list.filter((o) => PUBLISHED_IDS.includes(o.id))
    if (kind !== 'ALL') list = list.filter((o) => o.kind === kind)
    if (mode !== 'ALL') list = list.filter((o) => o.mode === mode)
    const kw = keyword.trim()
    if (kw) {
      const lower = kw.toLowerCase()
      list = list.filter(
        (o) =>
          o.title.toLowerCase().includes(lower) ||
          o.enterprise.name.toLowerCase().includes(lower) ||
          o.genres.some((g) => g.toLowerCase().includes(lower)) ||
          KIND_META[o.kind].label.includes(kw),
      )
    }
    return [...list].sort((a, b) => sortValue(a, b, sort))
  }, [orders, tab, kind, mode, keyword, sort])

  const openOrder = orders.find((o) => o.id === openId) || null

  /* ---------------- 交互 ---------------- */

  const handleApply = (order: Order, payload: { intro: string; portfolio: string; quote: string }) => {
    const applicantId = `me-${Date.now()}`
    const me = {
      id: applicantId,
      name: '我的团队',
      type: 'STUDENT' as const,
      school: '本校',
      intro: payload.intro,
      portfolio: payload.portfolio || undefined,
      quote: payload.quote ? Number(payload.quote) : undefined,
      appliedAt: new Date().toISOString().slice(0, 16).replace('T', ' '),
      status: 'PENDING' as const,
    }
    if (!APPLIED_IDS.includes(order.id)) APPLIED_IDS.push(order.id)

    if (order.mode === 'FIRST_COME') {
      patchOrder(order.id, {
        applicants: [...order.applicants, { ...me, status: 'ACCEPTED' }],
        status: 'IN_PROGRESS',
        myProgress: 0,
        myStage: '已接单，等待进入创作项目',
        myApplyStatus: 'ACCEPTED',
      })
      feedback.success('接单成功，已加入「我承接的」')
      return
    }
    patchOrder(order.id, {
      applicants: [...order.applicants, me],
      myApplyStatus: 'PENDING',
    })
    feedback.success(order.mode === 'CONTEST' ? '比稿方案已提交，等待企业择优' : '报名已提交，等待企业选择')
  }

  const handleWithdraw = (order: Order) => {
    const idx = APPLIED_IDS.indexOf(order.id)
    if (idx >= 0) APPLIED_IDS.splice(idx, 1)
    patchOrder(order.id, {
      applicants: order.applicants.filter((a) => !a.id.startsWith('me-')),
      myApplyStatus: undefined,
    })
    setOpenId(null)
    feedback.info('已撤回报名')
  }

  const handleAcceptApplicant = (order: Order, applicantId: string) => {
    patchOrder(order.id, {
      applicants: order.applicants.map((a) => ({
        ...a,
        status: a.id === applicantId ? 'ACCEPTED' : a.status === 'ACCEPTED' ? a.status : 'REJECTED',
      })),
      status: 'IN_PROGRESS',
    })
    feedback.success('已确认承接方，订单进入制作中')
  }

  const handleSubmitDelivery = (order: Order) => {
    patchOrder(order.id, { status: 'REVIEWING', myProgress: 100, myStage: '已提交交付，等待企业验收' })
    feedback.success('已提交交付，等待企业验收')
  }

  const handleApprove = (order: Order) => {
    patchOrder(order.id, { status: 'COMPLETED' })
    feedback.success('验收通过，订单已完成')
  }

  const handleReject = (order: Order) => {
    patchOrder(order.id, { status: 'IN_PROGRESS' })
    feedback.warning('已打回修改，承接方会收到通知')
  }

  const handleEnterProject = (order: Order) => {
    if (order.projectId) {
      navigate(`/workshop/${order.projectId}`)
      return
    }
    feedback.info('该项目还没有关联创作项目，可先在创作工坊新建并关联')
  }

  const handleCreate = (order: Order) => {
    setOrders((prev) => [order, ...prev])
    PUBLISHED_IDS.push(order.id)
    setPublishOpen(false)
    setTab('published')
    feedback.success('需求已发布，已出现在广场「招募中」')
  }

  return (
    <div className="oz-page">
      <style>{PLAZA_CSS}</style>

      {/* 版头 */}
      <div className="oz-head">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <h1 className="page-title" style={{ margin: 0 }}>剧本广场</h1>
            <span className="oz-head-badge">
              <Sparkles size={11} />
              企业真实需求
            </span>
          </div>
          <p className="oz-head-sub">
            合作企业把内容制作需求发布为订单，学生个人或班级团队报名承接，教师带队、平台记录过程
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button className="btn btn-secondary" style={{ height: 40, borderRadius: 9999, gap: 6 }} onClick={() => setTab('applied')}>
            <Users size={15} />
            我承接的
          </button>
          <button className="btn btn-primary" style={{ height: 40, borderRadius: 9999, gap: 6 }} onClick={() => setPublishOpen(true)}>
            <Megaphone size={15} />
            发布需求
          </button>
        </div>
      </div>

      {/* 概览条 */}
      <div className="oz-summary">
        <div className="oz-sum-item">
          <span className="oz-sum-num">{counts.recruiting}</span>
          <span className="oz-sum-label">招募中</span>
        </div>
        <i />
        <div className="oz-sum-item">
          <span className="oz-sum-num">{counts.inProgress}</span>
          <span className="oz-sum-label">进行中</span>
        </div>
        <i />
        <div className="oz-sum-item">
          <span className="oz-sum-num">{counts.reviewed}</span>
          <span className="oz-sum-label">已完成</span>
        </div>
        <i />
        <div className="oz-sum-item">
          <span className="oz-sum-num">
            {orders.reduce((sum, o) => sum + (o.status !== 'CLOSED' ? o.budget : 0), 0).toLocaleString('zh-CN')}
          </span>
          <span className="oz-sum-label">累计预算（积分）</span>
        </div>
        <div style={{ flex: 1 }} />
        <div className="oz-sum-note">
          <Coins size={12} />
          预算仅作记录，平台不代收代付
        </div>
      </div>

      {/* 子 Tab */}
      <div className="oz-tabs" role="tablist" aria-label="订单视图">
        {([
          ['all', '需求广场', counts.all],
          ['applied', '我承接的', counts.applied],
          ['published', '我发布的', counts.published],
        ] as [OrderTab, string, number][]).map(([key, label, n]) => (
          <button
            key={key}
            role="tab"
            aria-selected={tab === key}
            className={`oz-tab${tab === key ? ' active' : ''}`}
            onClick={() => setTab(key)}
          >
            {label}
            <em>{n}</em>
          </button>
        ))}
      </div>

      {/* 工具栏 */}
      <div className="oz-toolbar">
        <div className="oz-search">
          <Search size={15} />
          <input
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="搜索订单标题、企业或题材…"
            aria-label="搜索订单"
          />
        </div>
        <div className="oz-chips">
          <button
            className={`oz-chipbtn${kind === 'ALL' ? ' active' : ''}`}
            aria-pressed={kind === 'ALL'}
            onClick={() => setKind('ALL')}
          >
            全部类型
          </button>
          {(Object.keys(KIND_META) as OrderKind[]).map((k) => (
            <button
              key={k}
              className={`oz-chipbtn${kind === k ? ' active' : ''}`}
              aria-pressed={kind === k}
              onClick={() => setKind(k)}
            >
              {KIND_META[k].short}
            </button>
          ))}
        </div>
        <div style={{ flex: 1 }} />
        <AppleSelect
          options={MODE_FILTER_OPTIONS}
          value={mode}
          onChange={setMode}
          size="sm"
          style={{ width: 150 }}
        />
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <ArrowUpDown size={14} style={{ color: 'var(--text-muted)' }} />
          <AppleSelect options={SORT_OPTIONS} value={sort} onChange={setSort} size="sm" style={{ width: 152 }} />
        </div>
      </div>

      {/* 列表 */}
      {visible.length === 0 ? (
        <div className="oz-empty-state">
          <Compass size={30} style={{ color: 'var(--accent)', opacity: 0.7 }} />
          <div style={{ fontSize: 15.5, fontWeight: 700 }}>这里还没有符合条件的订单</div>
          <div style={{ fontSize: 12.5, color: 'var(--text-tertiary)' }}>
            {tab === 'applied'
              ? '去「需求广场」找一份合适的需求报名承接'
              : tab === 'published'
                ? '发布一条内容制作需求，看看有没有团队来报名'
                : '换个筛选条件，或清空搜索关键词再试'}
          </div>
          <button
            className="btn btn-primary"
            style={{ height: 36, borderRadius: 9999, gap: 6 }}
            onClick={() => (tab === 'all' ? setPublishOpen(true) : setTab('all'))}
          >
            <Plus size={15} />
            {tab === 'all' ? '发布需求' : '去需求广场'}
          </button>
        </div>
      ) : (
        <div className="oz-grid">
          {visible.map((o, i) => (
            <div key={o.id} style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }} className="oz-grid-item">
              <OrderCard
                order={o}
                relation={PUBLISHED_IDS.includes(o.id) ? 'published' : APPLIED_IDS.includes(o.id) ? (o.status === 'IN_PROGRESS' || o.status === 'REVIEWING' || o.status === 'COMPLETED' ? 'accepted' : 'applied') : null}
                onOpen={() => setOpenId(o.id)}
              />
            </div>
          ))}
        </div>
      )}

      {openOrder && (
        <OrderDetailModal
          order={openOrder}
          viewer={viewerOf(openOrder)}
          onClose={() => setOpenId(null)}
          onApply={(payload) => handleApply(openOrder, payload)}
          onWithdraw={() => handleWithdraw(openOrder)}
          onAcceptApplicant={(aid) => handleAcceptApplicant(openOrder, aid)}
          onSubmitDelivery={() => handleSubmitDelivery(openOrder)}
          onApprove={() => handleApprove(openOrder)}
          onReject={() => handleReject(openOrder)}
          onEnterProject={() => handleEnterProject(openOrder)}
        />
      )}

      {publishOpen && <PublishOrderModal onClose={() => setPublishOpen(false)} onCreate={handleCreate} />}
    </div>
  )
}

const PLAZA_CSS = `
  .oz-page {
    height: 100%;
    overflow: auto;
    padding: 26px 32px 56px;
    max-width: 1440px;
    margin: 0 auto;
  }
  .oz-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 24px;
    flex-wrap: wrap;
    margin-bottom: 18px;
  }
  .oz-head-badge {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 3px 9px;
    border-radius: 9999px;
    font-size: 11px;
    font-weight: 600;
    color: var(--accent);
    background: var(--accent-light);
    border: 1px solid rgba(139,92,246,0.24);
  }
  .oz-head-sub {
    margin: 0;
    font-size: 13px;
    color: var(--text-secondary);
    max-width: 640px;
    line-height: 1.65;
  }
  .oz-summary {
    display: flex;
    align-items: center;
    gap: 22px;
    padding: 14px 20px;
    margin-bottom: 18px;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-card);
    background: var(--bg-card);
    box-shadow: var(--shadow-card);
    flex-wrap: wrap;
  }
  .oz-summary i { width: 1px; height: 26px; background: var(--border-subtle); display: block; }
  .oz-sum-item { display: flex; align-items: baseline; gap: 7px; }
  .oz-sum-num { font-size: 19px; font-weight: 700; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; }
  .oz-sum-label { font-size: 12px; color: var(--text-tertiary); }
  .oz-sum-note {
    display: inline-flex; align-items: center; gap: 5px;
    font-size: 11.5px; color: var(--text-tertiary);
  }
  .oz-tabs {
    display: inline-flex;
    gap: 4px;
    padding: 4px;
    border-radius: 9999px;
    background: var(--bg-hover);
    margin-bottom: 14px;
  }
  .oz-tab {
    display: inline-flex; align-items: center; gap: 7px;
    height: 32px; padding: 0 15px;
    border: none; border-radius: 9999px;
    background: transparent; color: var(--text-secondary);
    font-size: 13px; font-weight: 600; cursor: pointer;
    transition: color .18s ease, background .18s ease;
  }
  .oz-tab em {
    font-style: normal; font-size: 10.5px; font-weight: 700;
    padding: 1px 6px; border-radius: 9999px;
    background: var(--bg-card); color: var(--text-tertiary);
  }
  .oz-tab:hover { color: var(--text-primary); }
  .oz-tab.active { background: var(--bg-card); color: var(--text-primary); box-shadow: var(--shadow-card); }
  .oz-tab.active em { background: var(--accent-light); color: var(--accent); }
  .oz-toolbar {
    display: flex; align-items: center; gap: 12px;
    flex-wrap: wrap; margin-bottom: 18px;
  }
  .oz-search {
    display: flex; align-items: center; gap: 8px;
    height: 36px; padding: 0 14px; width: 260px;
    border: 1px solid var(--border); border-radius: 9999px;
    background: var(--bg-card); color: var(--text-muted);
  }
  .oz-search input {
    border: none; outline: none; background: transparent;
    color: var(--text-primary); font-size: 13px; width: 100%;
  }
  .oz-chips { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
  .oz-chipbtn {
    height: 30px; padding: 0 12px;
    border: 1px solid var(--border-subtle); border-radius: 9999px;
    background: var(--bg-card); color: var(--text-secondary);
    font-size: 12.5px; font-weight: 600; cursor: pointer;
    transition: color .18s ease, border-color .18s ease, background .18s ease;
  }
  .oz-chipbtn:hover { color: var(--text-primary); border-color: var(--border-strong); }
  .oz-chipbtn.active {
    color: var(--accent); border-color: rgba(139,92,246,0.42); background: var(--accent-light);
  }
  .oz-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(322px, 1fr));
    gap: 18px;
  }
  .oz-grid-item { animation: oz-in .42s cubic-bezier(.22,1,.36,1) both; }
  @keyframes oz-in { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
  .oz-card {
    height: 100%;
    display: flex; flex-direction: column;
    background: var(--bg-card);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-card);
    overflow: hidden;
    cursor: pointer;
    transition: transform .3s cubic-bezier(.22,1,.36,1), border-color .24s ease, box-shadow .3s ease;
  }
  .oz-card:hover { transform: translateY(-4px); border-color: var(--border-default); box-shadow: var(--shadow-hover); }
  .oz-card:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .oz-card-band {
    display: flex; align-items: center; gap: 10px;
    padding: 12px 14px;
    border-bottom: 1px solid var(--border-subtle);
  }
  .oz-card-kind {
    width: 38px; height: 38px; border-radius: 12px;
    display: flex; align-items: center; justify-content: center;
    border: 1px solid;
  }
  .oz-badge-relation {
    font-size: 10.5px; font-weight: 700;
    padding: 2px 7px; border-radius: 9999px;
    color: var(--accent); background: var(--accent-light);
    border: 1px solid rgba(139,92,246,0.24);
  }
  .oz-card-title {
    font-size: 15px; font-weight: 700; letter-spacing: -0.015em;
    line-height: 1.45;
    display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .oz-logo {
    width: 22px; height: 22px; border-radius: 7px;
    display: inline-flex; align-items: center; justify-content: center;
    font-size: 11px; font-weight: 700;
    border: 1px solid; flex-shrink: 0;
  }
  .oz-ent-name { font-size: 12.5px; font-weight: 600; color: var(--text-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .oz-ent-industry { font-size: 11px; color: var(--text-tertiary); flex-shrink: 0; }
  .oz-chip {
    display: inline-flex; align-items: center;
    height: 21px; padding: 0 8px;
    border-radius: 9999px; border: 1px solid var(--border-subtle);
    background: var(--bg-hover); color: var(--text-tertiary);
    font-size: 11px; font-weight: 600;
  }
  .oz-card-genres { display: flex; gap: 8px; font-size: 11px; color: var(--accent); opacity: .85; flex-wrap: wrap; }
  .oz-progress-track { height: 5px; border-radius: 9999px; background: var(--bg-hover); overflow: hidden; }
  .oz-progress-bar { height: 100%; border-radius: 9999px; background: linear-gradient(90deg, var(--accent), #3b82f6); transition: width .4s ease; }
  .oz-card-foot {
    margin-top: auto; padding-top: 11px;
    display: flex; align-items: center; gap: 14px;
    border-top: 1px solid var(--border-subtle);
    font-size: 11.5px; color: var(--text-tertiary);
  }
  .oz-budget { display: inline-flex; align-items: center; gap: 4px; font-size: 14px; font-weight: 700; color: var(--text-primary); }
  .oz-budget em { font-style: normal; font-size: 10.5px; font-weight: 600; color: var(--text-tertiary); }
  .oz-foot-item { display: inline-flex; align-items: center; gap: 4px; margin-left: auto; }
  .oz-foot-item + .oz-foot-item { margin-left: 0; }
  .oz-foot-item.is-urgent { color: var(--warning); font-weight: 600; }
  .oz-section-title { font-size: 13px; font-weight: 700; letter-spacing: -0.01em; color: var(--text-primary); }
  .oz-p { margin: 0; font-size: 12.5px; line-height: 1.78; color: var(--text-secondary); }
  .oz-deliverable {
    display: flex; gap: 9px; padding: 10px 12px;
    border: 1px solid var(--border-subtle); border-radius: 10px;
    background: var(--bg-hover);
  }
  .oz-criteria { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 7px; }
  .oz-criteria li { display: flex; gap: 8px; font-size: 12.5px; color: var(--text-secondary); line-height: 1.7; }
  .oz-criteria li span {
    flex-shrink: 0; width: 17px; height: 17px; border-radius: 6px; margin-top: 2px;
    display: inline-flex; align-items: center; justify-content: center;
    font-size: 10px; font-weight: 700;
    color: var(--accent); background: var(--accent-light);
  }
  .oz-file {
    display: inline-flex; align-items: center; gap: 6px;
    padding: 5px 10px; border-radius: 8px;
    border: 1px solid var(--border-subtle); background: var(--bg-hover);
    font-size: 11.5px; color: var(--text-secondary);
  }
  .oz-file em { font-style: normal; font-size: 10px; color: var(--text-tertiary); }
  .oz-file button { border: none; background: transparent; color: var(--text-tertiary); cursor: pointer; display: inline-flex; padding: 0; }
  .oz-hint {
    display: flex; align-items: flex-start; gap: 6px; margin-top: 8px;
    font-size: 11px; color: var(--text-tertiary); line-height: 1.6;
  }
  .oz-empty {
    padding: 16px; text-align: center; font-size: 12.5px; color: var(--text-tertiary);
    border: 1px dashed var(--border-subtle); border-radius: 10px;
  }
  .oz-applicant {
    display: flex; gap: 10px; padding: 11px 12px;
    border: 1px solid var(--border-subtle); border-radius: 10px;
    background: var(--bg-card);
  }
  .oz-applicant-avatar {
    width: 28px; height: 28px; border-radius: 9px; flex-shrink: 0;
    display: inline-flex; align-items: center; justify-content: center;
    background: var(--accent-light); color: var(--accent);
  }
  .oz-side-card {
    display: flex; flex-direction: column; gap: 2px;
    padding: 14px 15px;
    border: 1px solid var(--border-subtle); border-radius: var(--radius-card);
    background: var(--bg-card);
  }
  .oz-state-line { display: flex; align-items: center; gap: 7px; font-size: 12.5px; color: var(--text-secondary); }
  .oz-apply-box {
    padding: 16px; border-radius: var(--radius-card);
    border: 1px solid rgba(139,92,246,0.28);
    background: color-mix(in srgb, var(--accent) 6%, transparent);
  }
  .oz-error {
    display: flex; align-items: center; gap: 7px;
    padding: 8px 11px; border-radius: 10px;
    background: var(--error-light); color: var(--error);
    font-size: 12.5px; font-weight: 600;
  }
  .oz-tag-input {
    display: inline-flex; align-items: center; gap: 4px;
    padding: 3px 7px; border-radius: 9999px;
    background: var(--accent-light); color: var(--accent);
    font-size: 11.5px; font-weight: 600;
  }
  .oz-tag-input button { border: none; background: transparent; color: inherit; cursor: pointer; display: inline-flex; padding: 0; opacity: .8; }
  .oz-preset-chip {
    height: 24px; padding: 0 9px; border-radius: 9999px;
    border: 1px dashed var(--border-strong); background: transparent;
    color: var(--text-tertiary); font-size: 11px; cursor: pointer;
    transition: color .16s ease, border-color .16s ease;
  }
  .oz-preset-chip:hover { color: var(--accent); border-color: var(--accent); }
  .oz-scope-card {
    display: flex; align-items: center; gap: 10px;
    padding: 9px 11px; border-radius: 10px;
    border: 1px solid var(--border-strong); background: var(--bg-card);
    cursor: pointer; transition: border-color .16s ease, background .16s ease;
  }
  .oz-scope-card.active { border-color: var(--accent); background: var(--accent-light); }
  .oz-scope-dot {
    width: 13px; height: 13px; border-radius: 50%; flex-shrink: 0;
    border: 2px solid var(--border-strong); position: relative;
  }
  .oz-scope-card.active .oz-scope-dot { border-color: var(--accent); }
  .oz-scope-card.active .oz-scope-dot::after {
    content: ''; position: absolute; inset: 2px; border-radius: 50%; background: var(--accent);
  }
  .oz-icon-btn {
    width: 32px; height: 32px; border-radius: 9px;
    border: 1px solid var(--border-subtle); background: var(--bg-card);
    color: var(--text-tertiary); cursor: pointer;
    display: inline-flex; align-items: center; justify-content: center;
  }
  .oz-icon-btn:hover:not(:disabled) { color: var(--error); border-color: var(--error); }
  .oz-icon-btn:disabled { opacity: .4; cursor: not-allowed; }
  .oz-upload {
    display: flex; align-items: center; gap: 9px;
    padding: 11px 13px; border-radius: 10px;
    border: 1px dashed var(--border-strong);
    background: var(--bg-card); color: var(--text-secondary);
    cursor: pointer; transition: border-color .16s ease;
  }
  .oz-upload:hover { border-color: var(--accent); }
  .oz-empty-state {
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    gap: 10px; padding: 76px 24px; text-align: center;
    border: 1px dashed var(--border-subtle); border-radius: var(--radius-card);
  }
  @media (max-width: 720px) {
    .oz-page { padding: 20px 16px 48px; }
    .oz-search { width: 100%; }
    .oz-grid { grid-template-columns: 1fr; }
  }
`
