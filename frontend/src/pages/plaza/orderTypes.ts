/** 剧本广场：企业内容制作订单的数据模型（当前为前端假数据版本） */

/** 业务类型 */
export type OrderKind = 'DRAMA' | 'COMIC' | 'PROMO' | 'STORYBOARD' | 'CHARACTER' | 'SCRIPT'
/** 撮合方式：抢单 / 报名选人 / 比稿悬赏 */
export type OrderMode = 'FIRST_COME' | 'APPLY_SELECT' | 'CONTEST'
/** 订单状态 */
export type OrderStatus = 'RECRUITING' | 'IN_PROGRESS' | 'REVIEWING' | 'COMPLETED' | 'CLOSED'
/** 允许承接的主体 */
export type ContractorScope = 'STUDENT' | 'CLASS'
export type ApplicantStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED'
export type OrderTab = 'all' | 'applied' | 'published'

export interface OrderApplicant {
  id: string
  name: string
  type: ContractorScope
  school?: string
  teacher?: string
  intro: string
  portfolio?: string
  /** 自报价（积分），抢单制可空 */
  quote?: number
  appliedAt: string
  status: ApplicantStatus
  rating?: number
}

export interface OrderDeliverable {
  name: string
  desc: string
  required?: boolean
}

export interface Order {
  id: string
  /** 订单编号，如 ORD-2026-0182 */
  code: string
  title: string
  enterprise: { name: string; industry: string; verified: boolean }
  kind: OrderKind
  genres: string[]
  styleLabel?: string
  showType?: '动画漫剧' | '仿真人剧'
  episodeCount?: number
  episodeDuration?: number
  aspectRatio?: '16:9' | '9:16'
  /** 预算（积分）；用于展示与记录，平台不代收代付 */
  budget: number
  deadline: string
  mode: OrderMode
  contractorScope: ContractorScope[]
  status: OrderStatus
  difficulty: '入门' | '进阶' | '专业'
  background: string
  requirement: string
  deliverables: OrderDeliverable[]
  criteria: string[]
  refs: { name: string; type: string }[]
  secrecy: '公开' | '仅报名可见' | '签约后可见'
  allowShowcase: boolean
  applicants: OrderApplicant[]
  createdAt: string
  updatedAt?: string
  /** 已接单时关联的创作工坊项目 */
  projectId?: number
  /** 我在承接中的进度（0-100） */
  myProgress?: number
  myStage?: string
  /** 我本人在该订单的报名状态 */
  myApplyStatus?: ApplicantStatus
}

export const KIND_META: Record<OrderKind, { label: string; short: string; icon: string }> = {
  DRAMA: { label: '短剧制作', short: '短剧', icon: 'clapper' },
  COMIC: { label: '漫剧制作', short: '漫剧', icon: 'film' },
  PROMO: { label: '品牌宣传片', short: '宣传片', icon: 'megaphone' },
  STORYBOARD: { label: '分镜稿', short: '分镜', icon: 'layout' },
  CHARACTER: { label: '角色设定集', short: '设定集', icon: 'users' },
  SCRIPT: { label: '剧本创作', short: '剧本', icon: 'pencil' },
}

export const MODE_META: Record<OrderMode, { label: string; hint: string; tag: string }> = {
  FIRST_COME: { label: '抢单制', hint: '先到先得，符合条件即可直接接单', tag: 'tag tag-info' },
  APPLY_SELECT: { label: '报名选人', hint: '提交报名与方案，由企业挑选承接方', tag: 'tag tag-warning' },
  CONTEST: { label: '比稿悬赏', hint: '多人同时产出，企业择优采用', tag: 'tag tag-neutral' },
}

export const STATUS_META: Record<
  OrderStatus,
  { label: string; tag: string; dot: string }
> = {
  RECRUITING: { label: '招募中', tag: 'tag tag-success', dot: 'var(--success)' },
  IN_PROGRESS: { label: '制作中', tag: 'tag tag-info', dot: 'var(--info)' },
  REVIEWING: { label: '待验收', tag: 'tag tag-warning', dot: 'var(--warning)' },
  COMPLETED: { label: '已完成', tag: 'tag tag-neutral', dot: 'var(--text-tertiary)' },
  CLOSED: { label: '已关闭', tag: 'tag tag-error', dot: 'var(--error)' },
}

export const SCOPE_META: Record<ContractorScope, { label: string; desc: string }> = {
  STUDENT: { label: '学生个人', desc: '个人报名承接，独立完成交付' },
  CLASS: { label: '班级带队', desc: '教师带班整体承接，可作为课程真实项目' },
}
