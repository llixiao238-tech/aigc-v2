import { useMemo, useState, type CSSProperties } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Wallet,
  TrendingDown,
  TrendingUp,
  Search,
  Eye,
  Coins,
  Check,
  X,
} from 'lucide-react'
import { api } from '../api/client'
import { Spinner } from '../components/motion'
import { useAuth } from '../stores/auth'
import { AnimatePresence, motion } from 'motion/react'
import { AppleModal, AppleSelect, EmptyState, ErrorBanner, SectionCard } from '../components/ui/apple-ui'
import ApiKeysPanel from './account/ApiKeysPanel'

/* ============================ Types ============================ */

interface TokenOverview {
  totalTokens?: number
  remaining?: number
  balance?: number
  balanceRmb?: number
  todayConsumed?: number
  todayCost?: number
  todayCostRmb?: number
  monthConsumed?: number
  monthCost?: number
  monthCostRmb?: number
  tokensPerRmb?: number
  distribution?: { scene: string; tokens: number; costRmb?: number }[]
  sceneStats?: { scene: string; tokens: number }[]
  byModel?: { model: string; provider: string; calls: number; tokens: number; providerTokens: number; costRmb: number }[]
  byDay?: { date: string; tokens: number; calls: number; costRmb: number }[]
}

interface PricingRatesResponse {
  tokensPerRmb?: number
  modelVideoRates?: { model: string; rmbPerSecond: Record<string, number>; tokensPerSecond: Record<string, number>; estimated: boolean }[]
  modelTextRates?: { model: string; promptRmbPerM: number; completionRmbPerM: number }[]
}

interface TokenRecord {
  id: string
  createdAt?: string
  occurredAt?: string
  time?: string
  scene?: string
  sceneType?: string
  tokens?: number
  tokenCount?: number
  amount?: number
  result?: string
  output?: string
  resultFileRef?: string
  status?: string
  keySource?: string | null
  model?: string | null
  provider?: string | null
  providerTokens?: number | null
  costRmb?: number | null
  providerTaskId?: string | null
}

interface RecordsResponse {
  items?: TokenRecord[]
  data?: TokenRecord[]
  list?: TokenRecord[]
  content?: TokenRecord[]
  total?: number
  totalCount?: number
  totalElements?: number
  totalPages?: number
  number?: number
}

interface TokenRequest {
  id: string
  amount?: number
  requestedAmount?: number
  reason?: string
  status?: string
  applicantUsername?: string
  username?: string
  grantedAmount?: number
  reviewComment?: string
  createdAt?: string
  reviewedAt?: string
}

/* ============================ Constants ============================ */

const SCENES: { value: string; label: string }[] = [
  { value: 'PARSE_PROJECT', label: '项目解析' },
  { value: 'SCRIPTIZE', label: '剧本生成' },
  { value: 'SCRIPTIZE_OUTLINE', label: '剧本大纲生成' },
  { value: 'SCRIPTIZE_EPISODE', label: '剧本生成（分集）' },
  { value: 'CONTINUE_SCRIPT', label: '续写剧本' },
  { value: 'GENERATE_ASSET', label: '素材生成' },
  { value: 'SPLIT_STORYBOARD', label: '分镜拆分' },
  { value: 'SPLIT_STORYBOARD_PLAN', label: '分镜拆分计划' },
  { value: 'GENERATE_FRAME', label: '帧图生成' },
  { value: 'GENERATE_VIDEO', label: '视频生成' },
  { value: 'FLOW_AGENT', label: '对话 Agent' },
  { value: 'GENERATE_PROMPT_INSPIRATION', label: '生成灵感' },
  { value: 'EXTRACT_SETTINGS', label: '提取设定' },
  { value: 'AGENT_SMART_OPTIMIZE', label: '智能优化' },
  { value: 'AGENT_CHAT', label: 'Agent 对话' },
  { value: 'COMMERCE_GENERATE_VIDEO', label: '视频生成（商品）' },
  { value: 'COMMERCE_GENERATE_IMAGE', label: '商品图生成' },
  { value: 'GENERATE_PRODUCT_COPY', label: '商品文案' },
  { value: 'IMAGE_CUTOUT', label: '智能抠图' },
  { value: 'IMAGE_EXPAND', label: '扩图' },
  { value: 'IMAGE_UPSCALE', label: '超分' },
  { value: 'IMAGE_REPLACE_BG', label: '替换背景' },
]

const SCENE_LABELS: Record<string, string> = {
  PARSE_PROJECT: '项目解析',
  SCRIPTIZE: '剧本生成',
  SCRIPTIZE_OUTLINE: '剧本大纲生成',
  SCRIPTIZE_EPISODE: '剧本生成',
  CONTINUE_SCRIPT: '续写剧本',
  GENERATE_ASSET: '素材生成',
  SPLIT_STORYBOARD: '分镜拆分',
  SPLIT_STORYBOARD_PLAN: '分镜拆分计划',
  GENERATE_FRAME: '帧图生成',
  GENERATE_VIDEO: '视频生成',
  GENERATE_PROMPT_INSPIRATION: '生成灵感',
  EXTRACT_SETTINGS: '提取设定',
  AGENT_SMART_OPTIMIZE: '智能优化',
  AGENT_CHAT: 'Agent 对话',
  COMMERCE_GENERATE_VIDEO: '视频生成',
  COMMERCE_GENERATE_IMAGE: '商品图生成',
  GENERATE_PRODUCT_COPY: '商品文案',
  IMAGE_CUTOUT: '智能抠图',
  IMAGE_EXPAND: '扩图',
  IMAGE_UPSCALE: '超分',
  IMAGE_REPLACE_BG: '替换背景',
  UNKNOWN: '未知场景',
}

function sceneLabel(s?: string): string {
  if (!s) return '—'
  return SCENE_LABELS[s] || s
}

/** 结果摘要：把 resultFileRef 归一成人类可读的短标签 */
function resultSummary(r: TokenRecord): string {
  const raw = r.resultFileRef || r.result || r.output
  if (!raw) return '—'
  const text = String(raw)
  if (text.startsWith('{')) {
    try {
      const obj = JSON.parse(text) as { type?: string }
      if (obj.type === 'optimized') return '优化版提示词'
      if (obj.type === 'questions') return 'Agent 追问'
      return '结构化结果'
    } catch {
      return '结构化结果'
    }
  }
  const lower = text.toLowerCase()
  if (/\.(mp4|webm|mov)$/.test(lower)) return '视频文件'
  if (/\.(png|jpg|jpeg|webp)$/.test(lower)) return '图片文件'
  if (/\.(glb|gltf)$/.test(lower)) return '3D 模型文件'
  return text.length > 48 ? text.slice(0, 48) + '…' : text
}

function recordTime(r: TokenRecord): string {
  return formatTime(r.occurredAt || r.createdAt || r.time)
}

/** 结果详情：JSON 格式化后展示，文件型结果给出完整引用 */
function resultDetail(r: TokenRecord): string {
  const raw = r.resultFileRef || r.result || r.output
  if (!raw) return '无结果内容'
  const text = String(raw)
  if (text.startsWith('{')) {
    try {
      return JSON.stringify(JSON.parse(text), null, 2)
    } catch {
      return text
    }
  }
  return text
}

const TIME_RANGES = [
  { value: '7d', label: '最近7天' },
  { value: '30d', label: '最近30天' },
  { value: 'month', label: '本月' },
]

type TabKey = 'overview' | 'records' | 'keys' | 'requests' | 'security'

const TAB_PATH: Record<TabKey, string> = {
  overview: '/settings',
  records: '/settings/records',
  keys: '/settings/keys',
  requests: '/settings/requests',
  security: '/settings/security',
}

/* ============================ Helpers ============================ */

function formatDate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function getDateRange(range: string): { start: string; end: string } {
  const now = new Date()
  const end = new Date(now)
  const start = new Date(now)
  if (range === '7d') {
    start.setDate(start.getDate() - 7)
  } else if (range === '30d') {
    start.setDate(start.getDate() - 30)
  } else if (range === 'month') {
    start.setDate(1)
  }
  return { start: formatDate(start), end: formatDate(end) }
}

function formatTime(t?: string): string {
  if (!t) return '—'
  const d = new Date(t)
  if (isNaN(d.getTime())) return String(t)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

function RequestStatusBadge({ status }: { status?: string }) {
  const map: Record<string, { label: string; bg: string; color: string }> = {
    PENDING: { label: '待审批', bg: 'rgba(255,149,0,0.12)', color: '#ff9500' },
    APPROVED: { label: '已批准', bg: 'rgba(52,199,89,0.12)', color: '#34c759' },
    REJECTED: { label: '已拒绝', bg: 'rgba(255,59,48,0.12)', color: '#ff3b30' },
  }
  const s = map[status || ''] || { label: status || '-', bg: 'var(--bg-hover)', color: 'var(--text-secondary)' }
  return (
    <span
      style={{
        display: 'inline-block',
        background: s.bg,
        color: s.color,
        fontWeight: 600,
        padding: '4px 10px',
        borderRadius: 9999,
        fontSize: 11.5,
      }}
    >
      {s.label}
    </span>
  )
}

function extractRequests(data: unknown): TokenRequest[] {
  if (!data) return []
  if (Array.isArray(data)) return data as TokenRequest[]
  const obj = data as { items?: TokenRequest[]; data?: TokenRequest[]; list?: TokenRequest[] }
  return obj.items || obj.data || obj.list || []
}

function reqAmount(r: TokenRequest): number {
  return r.amount ?? r.requestedAmount ?? 0
}

/* ============================ Page ============================ */

export default function AccountPage() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const { role } = useAuth()

  const tabs: TabKey[] = useMemo(() => {
    if (role === 'STUDENT') {
      return ['overview', 'records', 'keys', 'requests', 'security']
    }
    return ['overview', 'records', 'keys', 'security']
  }, [role])

  // 当前 tab 由路径驱动，支持深链接
  const derivedTab: TabKey = useMemo(() => {
    if (pathname.startsWith('/settings/records')) return 'records'
    if (pathname.startsWith('/settings/keys')) return 'keys'
    if (pathname.startsWith('/settings/requests')) return 'requests'
    if (pathname.startsWith('/settings/security')) return 'security'
    return 'overview'
  }, [pathname])

  // 角色无权限所在的子页回退到概览
  const activeTab: TabKey = tabs.includes(derivedTab) ? derivedTab : 'overview'

  const tabLabel = (tab: TabKey): string => {
    switch (tab) {
      case 'overview':
        return '概览'
      case 'records':
        return '消耗记录'
      case 'keys':
        return '模型接入'
      case 'requests':
        return '积分申请'
      case 'security':
        return '账号安全'
    }
  }

  return (
    <div style={{ position: 'relative', height: '100%', overflow: 'auto' }}>
      <div style={{ position: 'relative', zIndex: 1, padding: 24, minHeight: '100%' }}>
        {/* ===== Header ===== */}
        <div
          style={{
            display: 'flex',
            alignItems: 'baseline',
            gap: 24,
            marginBottom: 0,
          }}
        >
          <h1 style={{ margin: 0, fontSize: 28, fontWeight: 700, letterSpacing: '-0.03em' }}>
            设置
          </h1>
          <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
            积分用量与消耗明细
          </div>
        </div>

        <div style={{ height: 1, background: 'var(--border-subtle)', margin: '20px 0' }} />

        {/* ===== Tabs ===== */}
        <div
          style={{
            display: 'flex',
            gap: 2,
            padding: 3,
            background: 'rgba(0,0,0,0.055)',
            borderRadius: 9999,
            width: 'fit-content',
            position: 'relative',
          }}
        >
          {tabs.map((tab) => {
            const active = activeTab === tab
            return (
              <button
                key={tab}
                onClick={() => navigate(TAB_PATH[tab])}
                style={{
                  position: 'relative',
                  border: 'none',
                  background: 'transparent',
                  padding: '5px 14px',
                  borderRadius: 9999,
                  fontSize: 13,
                  fontWeight: active ? 600 : 500,
                  color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  zIndex: 1,
                  transition: 'color 180ms ease',
                }}
              >
                {active && (
                  <motion.span
                    layoutId="acc-seg"
                    transition={{ type: 'spring', damping: 32, stiffness: 420, mass: 0.9 }}
                    style={{
                      position: 'absolute',
                      inset: 0,
                      background: 'var(--bg-card)',
                      borderRadius: 9999,
                      boxShadow: '0 1px 3px rgba(0,0,0,0.12), 0 0 0 0.5px rgba(0,0,0,0.04)',
                      zIndex: -1,
                    }}
                  />
                )}
                {tabLabel(tab)}
              </button>
            )
          })}
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            style={{ marginTop: 24 }}
          >
            {activeTab === 'overview' && <OverviewTab />}
            {activeTab === 'records' && <RecordsTab />}
            {activeTab === 'keys' && <ApiKeysPanel />}
            {activeTab === 'requests' && <TokenRequestTab />}
            {activeTab === 'security' && <SecurityTab />}
          </motion.div>
        </AnimatePresence>

        {/* ===== Account Info ===== */}
        <AccountInfoCard />
      </div>
    </div>
  )
}

/* ============================ Overview Tab ============================ */

function OverviewTab() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['token-overview'],
    queryFn: () => api<TokenOverview>('/api/account/token/overview'),
  })
  const { data: rates } = useQuery({
    queryKey: ['pricing-rates'],
    queryFn: () => api<PricingRatesResponse>('/api/pricing/video-rates'),
    staleTime: 60_000,
  })
  const [showRateTable, setShowRateTable] = useState(false)

  const remaining = data?.remaining ?? data?.totalTokens ?? data?.balance ?? 0
  const today = data?.todayConsumed ?? data?.todayCost ?? 0
  const month = data?.monthConsumed ?? data?.monthCost ?? 0
  const tokensPerRmb = data?.tokensPerRmb ?? rates?.tokensPerRmb ?? 1000
  const fmtRmb = (tokens: number, explicit?: number) => {
    const val = typeof explicit === 'number' ? explicit : tokens / tokensPerRmb
    return `¥${val < 0.01 && val > 0 ? val.toFixed(4) : val.toFixed(2)}`
  }
  const distribution = data?.distribution || data?.sceneStats || []
  const byModel = data?.byModel || []
  const byDay = data?.byDay || []
  const maxDayTokens = Math.max(...byDay.map((d) => d.tokens), 1)

  const sceneData = useMemo(() => {
    const known = SCENES.map((scene) => {
      const found = distribution.find((d) => d.scene === scene.value)
      return { scene: scene.label, tokens: found?.tokens || 0 }
    }).filter((s) => s.tokens > 0)
    const knownValues = new Set(SCENES.map((s) => s.value))
    const extra = distribution
      .filter((d) => !knownValues.has(d.scene) && (d.tokens || 0) > 0)
      .map((d) => ({ scene: sceneLabel(d.scene), tokens: d.tokens || 0 }))
    return [...known, ...extra].sort((a, b) => b.tokens - a.tokens)
  }, [distribution])

  const maxTokens = Math.max(...sceneData.map((s) => s.tokens), 1)
  const totalConsumed = sceneData.reduce((s, x) => s + x.tokens, 0)

  return (
    <div>
      {isLoading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '80px 0', color: 'var(--text-muted)' }}>
          <Spinner />
        </div>
      ) : error ? (
        <ErrorBanner message="数据加载失败，请稍后重试" />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Big remaining card */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
            className="ca-stat-card"
            style={{
              padding: 28,
              background: 'linear-gradient(135deg, var(--accent-light), var(--bg-card))',
              display: 'flex',
              alignItems: 'center',
              gap: 20,
            }}
          >
            <div
              style={{
                width: 56,
                height: 56,
                borderRadius: 16,
                background: 'var(--accent)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 8px 20px rgba(0,122,255,0.25)',
                flexShrink: 0,
              }}
            >
              <Coins size={26} color="#fff" />
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
                <span style={{ fontSize: 13, color: 'var(--text-secondary)', fontWeight: 600 }}>
                  剩余积分
                </span>
                <span
                  style={{
                    fontSize: 11,
                    color: 'var(--accent)',
                    background: 'rgba(0,122,255,0.1)',
                    padding: '2px 8px',
                    borderRadius: 9999,
                    fontWeight: 600,
                    fontFamily: 'var(--font-mono)',
                  }}
                >
                  统一口径 · 1 元 = {tokensPerRmb.toLocaleString()} 积分
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 12 }}>
                <div
                  style={{
                    fontSize: 38,
                    fontWeight: 700,
                    letterSpacing: '-0.03em',
                    fontFamily: 'var(--font-mono)',
                    color: 'var(--text-primary)',
                    lineHeight: 1,
                  }}
                >
                  {remaining.toLocaleString()}
                </div>
                <span style={{ fontSize: 14, color: 'var(--text-secondary)', fontFamily: 'var(--font-mono)' }}>
                  约合 {fmtRmb(remaining, data?.balanceRmb)}
                </span>
              </div>
            </div>
            <Coins size={36} color="var(--accent)" style={{ opacity: 0.4 }} />
          </motion.div>

          {/* Stats row */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.05, duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
              className="ca-stat-card"
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                <div
                  style={{
                    width: 30,
                    height: 30,
                    borderRadius: 9,
                    background: 'rgba(255,149,0,0.12)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <TrendingDown size={16} color="#ff9500" />
                </div>
                <span style={{ fontSize: 13, color: 'var(--text-secondary)', fontWeight: 600 }}>
                  今日消耗
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
                <div
                  style={{
                    fontSize: 26,
                    fontWeight: 700,
                    letterSpacing: '-0.02em',
                    fontFamily: 'var(--font-mono)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {today.toLocaleString()}
                </div>
                <span style={{ fontSize: 12.5, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                  {fmtRmb(today, data?.todayCostRmb)}
                </span>
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1, duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
              className="ca-stat-card"
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                <div
                  style={{
                    width: 30,
                    height: 30,
                    borderRadius: 9,
                    background: 'rgba(255,59,48,0.12)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <TrendingUp size={16} color="var(--error)" />
                </div>
                <span style={{ fontSize: 13, color: 'var(--text-secondary)', fontWeight: 600 }}>
                  本月消耗
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
                <div
                  style={{
                    fontSize: 26,
                    fontWeight: 700,
                    letterSpacing: '-0.02em',
                    fontFamily: 'var(--font-mono)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {month.toLocaleString()}
                </div>
                <span style={{ fontSize: 12.5, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                  {fmtRmb(month, data?.monthCostRmb)}
                </span>
              </div>
            </motion.div>
          </div>

          {/* Distribution chart */}
          <SectionCard
            title="消耗分布（按场景）"
            extra={
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                共 {totalConsumed.toLocaleString()} 积分
              </span>
            }
          >
            {sceneData.length === 0 ? (
              <EmptyState icon={Coins} title="暂无消耗数据" desc="使用平台生成功能后，将在此查看消耗分布" />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {sceneData.map((s, i) => (
                  <motion.div
                    key={s.scene}
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: 0.05 * i, duration: 0.3 }}
                    style={{ display: 'flex', alignItems: 'center', gap: 12 }}
                  >
                    <div style={{ width: 90, fontSize: 13, color: 'var(--text-secondary)', flexShrink: 0, fontWeight: 600 }}>
                      {s.scene}
                    </div>
                    <div
                      style={{
                        flex: 1,
                        height: 28,
                        background: 'var(--bg-hover)',
                        borderRadius: 9999,
                        overflow: 'hidden',
                      }}
                    >
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${(s.tokens / maxTokens) * 100}%` }}
                        transition={{ delay: 0.1 + 0.05 * i, duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
                        style={{
                          height: '100%',
                          background: 'linear-gradient(90deg, var(--accent), #5ac8fa)',
                          borderRadius: 9999,
                        }}
                      />
                    </div>
                    <div
                      style={{
                        width: 90,
                        fontSize: 13,
                        fontFamily: 'var(--font-mono)',
                        color: 'var(--text-primary)',
                        textAlign: 'right',
                        flexShrink: 0,
                        fontWeight: 600,
                      }}
                    >
                      {s.tokens.toLocaleString()}
                    </div>
                  </motion.div>
                ))}
              </div>
            )}
          </SectionCard>

          {/* 14-day trend */}
          {byDay.length > 0 && (
            <SectionCard
              title="最近 14 天每日用量"
              extra={
                <span style={{ fontSize: 12, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                  合计 {byDay.reduce((s, d) => s + d.tokens, 0).toLocaleString()} 积分
                </span>
              }
            >
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height: 128, paddingTop: 12 }}>
                {byDay.map((d) => {
                  const pct = d.tokens > 0 ? Math.max(6, Math.round((d.tokens / maxDayTokens) * 100)) : 2
                  return (
                    <div
                      key={d.date}
                      title={`${d.date}：${d.tokens.toLocaleString()} 积分 (${fmtRmb(d.tokens, d.costRmb)}) · ${d.calls} 次`}
                      style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, height: '100%', justifyContent: 'flex-end' }}
                    >
                      <div
                        style={{
                          width: '100%',
                          maxWidth: 28,
                          height: `${pct}%`,
                          borderRadius: 6,
                          background: d.tokens > 0 ? 'linear-gradient(180deg, var(--accent), #5ac8fa)' : 'var(--bg-hover)',
                          transition: 'height 0.35s ease',
                        }}
                      />
                      <span style={{ fontSize: 10, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                        {d.date.slice(5)}
                      </span>
                    </div>
                  )
                })}
              </div>
            </SectionCard>
          )}

          {/* By-model reconciliation table */}
          <SectionCard
            title="本月模型 / 通道用量对账"
            extra={
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                {byModel.length} 个模型
              </span>
            }
          >
            {byModel.length === 0 ? (
              <EmptyState icon={Coins} title="暂无模型用量" desc="产生新的生成或对话调用后，将按模型自动归集真实消耗" />
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
                  <thead>
                    <tr style={{ color: 'var(--text-muted)', borderBottom: '1px solid var(--border-subtle)', textAlign: 'left' }}>
                      <th style={{ padding: '8px 10px', fontWeight: 600 }}>模型</th>
                      <th style={{ padding: '8px 10px', fontWeight: 600 }}>通道</th>
                      <th style={{ padding: '8px 10px', fontWeight: 600, textAlign: 'right' }}>调用次数</th>
                      <th style={{ padding: '8px 10px', fontWeight: 600, textAlign: 'right' }}>真实 Token</th>
                      <th style={{ padding: '8px 10px', fontWeight: 600, textAlign: 'right' }}>积分</th>
                      <th style={{ padding: '8px 10px', fontWeight: 600, textAlign: 'right' }}>约合 RMB</th>
                    </tr>
                  </thead>
                  <tbody>
                    {byModel.map((m) => (
                      <tr key={m.model} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                        <td style={{ padding: '9px 10px', fontFamily: 'var(--font-mono)', fontWeight: 600 }}>{m.model}</td>
                        <td style={{ padding: '9px 10px', color: 'var(--text-secondary)' }}>{m.provider}</td>
                        <td style={{ padding: '9px 10px', textAlign: 'right', fontFamily: 'var(--font-mono)' }}>{m.calls}</td>
                        <td style={{ padding: '9px 10px', textAlign: 'right', fontFamily: 'var(--font-mono)', color: 'var(--text-secondary)' }}>
                          {m.providerTokens > 0 ? m.providerTokens.toLocaleString() : '—'}
                        </td>
                        <td style={{ padding: '9px 10px', textAlign: 'right', fontFamily: 'var(--font-mono)', fontWeight: 600 }}>
                          {m.tokens.toLocaleString()}
                        </td>
                        <td style={{ padding: '9px 10px', textAlign: 'right', fontFamily: 'var(--font-mono)', color: 'var(--accent)' }}>
                          {fmtRmb(m.tokens, m.costRmb)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </SectionCard>

          {/* Collapsible unified rate card */}
          <SectionCard
            title="统一计费单价表"
            extra={
              <button
                className="btn btn-ghost"
                style={{ height: 28, fontSize: 12, padding: '0 10px' }}
                onClick={() => setShowRateTable((v) => !v)}
              >
                {showRateTable ? '收起' : '展开查看'}
              </button>
            }
          >
            {!showRateTable ? (
              <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                所有模型统一按 <strong>1 元 = {tokensPerRmb.toLocaleString()} 积分</strong>（1 积分 = ¥0.001）折算；Tokengine 视频/文本对齐网关实时费率，优云图像/视频按供应商积分 × 10 对推。
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16, overflowX: 'auto' }}>
                <div>
                  <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 8 }}>视频模型（元/秒 · 积分/秒）</div>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                    <thead>
                      <tr style={{ color: 'var(--text-muted)', borderBottom: '1px solid var(--border-subtle)', textAlign: 'left' }}>
                        <th style={{ padding: '6px 8px' }}>模型</th>
                        <th style={{ padding: '6px 8px' }}>480P</th>
                        <th style={{ padding: '6px 8px' }}>720P / 768P</th>
                        <th style={{ padding: '6px 8px' }}>1080P</th>
                        <th style={{ padding: '6px 8px' }}>4K</th>
                        <th style={{ padding: '6px 8px' }}>口径</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(rates?.modelVideoRates || []).map((v) => {
                        const cell = (t: string) =>
                          v.rmbPerSecond[t] !== undefined
                            ? `¥${v.rmbPerSecond[t]} (${v.tokensPerSecond[t]})`
                            : '—'
                        return (
                          <tr key={v.model} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                            <td style={{ padding: '6px 8px', fontFamily: 'var(--font-mono)' }}>{v.model}</td>
                            <td style={{ padding: '6px 8px', fontFamily: 'var(--font-mono)' }}>{cell('480P')}</td>
                            <td style={{ padding: '6px 8px', fontFamily: 'var(--font-mono)' }}>{cell('768P')}</td>
                            <td style={{ padding: '6px 8px', fontFamily: 'var(--font-mono)' }}>{cell('1080P')}</td>
                            <td style={{ padding: '6px 8px', fontFamily: 'var(--font-mono)' }}>{cell('4K')}</td>
                            <td style={{ padding: '6px 8px', color: v.estimated ? '#ff9500' : '#34c759' }}>
                              {v.estimated ? '参考估算' : '网关实时价'}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
                <div>
                  <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 8 }}>文本模型（元 / 百万 Tokens）</div>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                    <thead>
                      <tr style={{ color: 'var(--text-muted)', borderBottom: '1px solid var(--border-subtle)', textAlign: 'left' }}>
                        <th style={{ padding: '6px 8px' }}>模型</th>
                        <th style={{ padding: '6px 8px' }}>输入</th>
                        <th style={{ padding: '6px 8px' }}>输出</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(rates?.modelTextRates || []).map((t) => (
                        <tr key={t.model} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                          <td style={{ padding: '6px 8px', fontFamily: 'var(--font-mono)' }}>{t.model}</td>
                          <td style={{ padding: '6px 8px', fontFamily: 'var(--font-mono)' }}>¥{t.promptRmbPerM}/M</td>
                          <td style={{ padding: '6px 8px', fontFamily: 'var(--font-mono)' }}>¥{t.completionRmbPerM}/M</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </SectionCard>
        </div>
      )}
    </div>
  )
}

/* ============================ Records Tab ============================ */

function RecordsTab() {
  const [timeRange, setTimeRange] = useState('7d')
  const [scene, setScene] = useState('ALL')
  const [queryTrigger, setQueryTrigger] = useState(0)
  const [page, setPage] = useState(0)
  const size = 20
  const [resultModal, setResultModal] = useState<TokenRecord | null>(null)

  const { start, end } = useMemo(() => getDateRange(timeRange), [timeRange])

  const { data, isLoading } = useQuery({
    queryKey: ['token-records', start, end, scene, page, queryTrigger],
    queryFn: () => {
      let path = `/api/account/token/records?startDate=${start}&endDate=${end}&page=${page}&size=${size}`
      if (scene !== 'ALL') path += `&scene=${encodeURIComponent(scene)}`
      return api<RecordsResponse | TokenRecord[]>(path)
    },
  })

  const records: TokenRecord[] = useMemo(() => {
    if (!data) return []
    if (Array.isArray(data)) return data
    return data.items || data.data || data.list || data.content || []
  }, [data])

  const total = useMemo(() => {
    if (!data || Array.isArray(data)) return records.length
    return data.total || data.totalCount || data.totalElements || records.length
  }, [data, records])

  const totalPages = useMemo(() => {
    if (data && !Array.isArray(data) && typeof data.totalPages === 'number') {
      return Math.max(1, data.totalPages)
    }
    return Math.max(1, Math.ceil(total / size))
  }, [data, total])

  const handleQuery = () => {
    setPage(0)
    setQueryTrigger((v) => v + 1)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Filter bar */}
      <SectionCard padding={18}>
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <label style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 600 }}>时间范围</label>
            <AppleSelect
              options={TIME_RANGES.map((r) => ({ value: r.value, label: r.label }))}
              value={timeRange}
              onChange={setTimeRange}
              style={{ width: 150 }}
            />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <label style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 600 }}>场景</label>
            <AppleSelect
              options={[{ value: 'ALL', label: '全部' }, ...SCENES]}
              value={scene}
              onChange={setScene}
              style={{ width: 150 }}
            />
          </div>
          <button
            className="btn btn-primary"
            onClick={handleQuery}
            style={{ height: 38, padding: '0 16px', gap: 6 }}
          >
            <Search size={14} />
            查询
          </button>
        </div>
      </SectionCard>

      {/* Table */}
      <SectionCard padding={0}>
        {isLoading ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: '80px 0', color: 'var(--text-muted)' }}>
            <Spinner />
          </div>
        ) : records.length === 0 ? (
          <EmptyState icon={Coins} title="暂无消耗记录" desc="选择其他时间范围或场景查看历史记录" />
        ) : (
          <>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr className="ca-table-row is-header" style={{ background: 'var(--bg-secondary)' }}>
                  {['序号', '时间', '场景', '模型', '真实 Token', '积分', '约合 ¥', '结果', '操作'].map((h) => (
                    <th
                      key={h}
                      style={{
                        padding: '12px 16px',
                        textAlign: 'left',
                        fontWeight: 600,
                        color: 'var(--text-secondary)',
                        fontSize: 12,
                        letterSpacing: '0.02em',
                        borderBottom: '1px solid var(--border-default)',
                      }}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {records.map((r, i) => (
                  <tr key={r.id} className="ca-table-row" style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                    <td style={{ padding: '12px 16px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                      {page * size + i + 1}
                    </td>
                    <td style={{ padding: '12px 16px', color: 'var(--text-secondary)', fontSize: 12.5 }}>
                      {recordTime(r)}
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <span
                        style={{
                          display: 'inline-block',
                          background: 'var(--accent-light)',
                          color: 'var(--accent)',
                          fontWeight: 600,
                          padding: '4px 10px',
                          borderRadius: 9999,
                          fontSize: 11.5,
                        }}
                      >
                        {sceneLabel(r.scene || r.sceneType)}
                      </span>
                      {r.keySource === 'USER' && (
                        <span
                          title="本次调用使用了你配置的 API Key，未消耗平台积分"
                          style={{
                            display: 'inline-block',
                            marginLeft: 6,
                            background: 'rgba(52,199,89,0.12)',
                            color: '#34c759',
                            fontWeight: 600,
                            padding: '4px 10px',
                            borderRadius: 9999,
                            fontSize: 11.5,
                          }}
                        >
                          自有 Key
                        </span>
                      )}
                      {r.keySource === 'PLATFORM_AUDIT' && (
                        <span
                          title="对话调用仅记账对账，不直接扣减余额"
                          style={{
                            display: 'inline-block',
                            marginLeft: 6,
                            background: 'rgba(175,82,222,0.12)',
                            color: '#af52de',
                            fontWeight: 600,
                            padding: '4px 10px',
                            borderRadius: 9999,
                            fontSize: 11.5,
                          }}
                        >
                          对话记账
                        </span>
                      )}
                    </td>
                    <td style={{ padding: '12px 16px', fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--text-secondary)', maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {r.model || '—'}
                    </td>
                    <td style={{ padding: '12px 16px', fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--text-secondary)' }}>
                      {r.providerTokens && r.providerTokens > 0 ? r.providerTokens.toLocaleString() : '—'}
                    </td>
                    <td style={{ padding: '12px 16px', fontFamily: 'var(--font-mono)', fontWeight: 700, fontSize: 13 }}>
                      {(r.tokens ?? r.tokenCount ?? r.amount ?? 0).toLocaleString()}
                    </td>
                    <td style={{ padding: '12px 16px', fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--accent)' }}>
                      {(() => {
                        const tok = r.tokens ?? r.tokenCount ?? r.amount ?? 0
                        const rmb = typeof r.costRmb === 'number' ? r.costRmb : tok / 1000
                        return `¥${rmb < 0.01 && rmb > 0 ? rmb.toFixed(4) : rmb.toFixed(2)}`
                      })()}
                    </td>
                    <td
                      style={{
                        padding: '12px 16px',
                        color: 'var(--text-secondary)',
                        maxWidth: 220,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        fontSize: 12.5,
                      }}
                    >
                      {resultSummary(r)}
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <button
                        className="btn btn-ghost"
                        style={{ fontSize: 12, height: 28, padding: '0 10px', gap: 4 }}
                        onClick={() => setResultModal(r)}
                      >
                        <Eye size={12} /> 查看
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Pagination */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                padding: '14px 0',
                borderTop: '1px solid var(--border-subtle)',
              }}
            >
              <button
                className="btn btn-secondary"
                disabled={page === 0}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                style={{ fontSize: 13, height: 32 }}
              >
                上一页
              </button>
              {Array.from({ length: Math.min(totalPages, 5) }, (_, i) => {
                let pageNum: number
                if (totalPages <= 5) {
                  pageNum = i
                } else if (page < 2) {
                  pageNum = i
                } else if (page > totalPages - 3) {
                  pageNum = totalPages - 5 + i
                } else {
                  pageNum = page - 2 + i
                }
                return (
                  <button
                    key={pageNum}
                    style={{
                      minWidth: 32,
                      height: 32,
                      padding: '0 10px',
                      fontSize: 13,
                      background: page === pageNum ? 'var(--accent)' : 'transparent',
                      color: page === pageNum ? '#fff' : 'var(--text-secondary)',
                      border: `1px solid ${page === pageNum ? 'var(--accent)' : 'var(--border-strong)'}`,
                      borderRadius: 8,
                      cursor: 'pointer',
                      fontWeight: page === pageNum ? 600 : 500,
                    }}
                    onClick={() => setPage(pageNum)}
                  >
                    {pageNum + 1}
                  </button>
                )
              })}
              <button
                className="btn btn-secondary"
                disabled={page >= totalPages - 1}
                onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                style={{ fontSize: 13, height: 32 }}
              >
                下一页
              </button>
            </div>
          </>
        )}
      </SectionCard>

      {/* Result modal */}
      <AnimatePresence>
        {resultModal && (
          <AppleModal
            title="生成结果详情"
            icon={Eye}
            onClose={() => setResultModal(null)}
            width={640}
          >
            <div style={{ display: 'flex', gap: 20, marginBottom: 16, flexWrap: 'wrap', fontSize: 13 }}>
              <div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4, fontWeight: 600 }}>时间</div>
                <div style={{ fontSize: 12.5 }}>{recordTime(resultModal)}</div>
              </div>
              <div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4, fontWeight: 600 }}>场景</div>
                <div style={{ fontSize: 12.5 }}>{sceneLabel(resultModal.scene || resultModal.sceneType)}</div>
              </div>
              <div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4, fontWeight: 600 }}>积分</div>
                <div style={{ fontSize: 12.5, fontFamily: 'var(--font-mono)', fontWeight: 600 }}>
                  {(resultModal.tokens ?? resultModal.tokenCount ?? resultModal.amount ?? 0).toLocaleString()}
                </div>
              </div>
            </div>
            <div>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 8, fontWeight: 600 }}>
                结果内容
              </div>
              <div
                style={{
                  background: 'var(--bg-hover)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 12,
                  padding: 14,
                  fontSize: 13,
                  color: 'var(--text-secondary)',
                  whiteSpace: 'pre-wrap',
                  lineHeight: 1.75,
                  maxHeight: '50vh',
                  overflow: 'auto',
                }}
              >
                {resultDetail(resultModal)}
              </div>
            </div>
          </AppleModal>
        )}
      </AnimatePresence>
    </div>
  )
}

/* ============================ Token Request Tab ============================ */

function TokenRequestTab() {
  const queryClient = useQueryClient()
  const [modalOpen, setModalOpen] = useState(false)
  const [amount, setAmount] = useState('')
  const [reason, setReason] = useState('')
  const [errorMsg, setErrorMsg] = useState('')

  const { data, isLoading, error } = useQuery({
    queryKey: ['token-requests'],
    queryFn: () =>
      api<TokenRequest[] | { items?: TokenRequest[]; data?: TokenRequest[]; list?: TokenRequest[] }>(
        '/api/account/token-requests',
      ),
  })

  const requests = useMemo(() => extractRequests(data), [data])

  const createMutation = useMutation({
    mutationFn: (payload: { amount: number; reason: string }) =>
      api('/api/account/token-requests', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      setModalOpen(false)
      setAmount('')
      setReason('')
      setErrorMsg('')
      queryClient.invalidateQueries({ queryKey: ['token-requests'] })
    },
    onError: (err: any) => setErrorMsg(err?.message || '申请提交失败'),
  })

  const handleSubmit = () => {
    const amt = Number(amount)
    if (!amount || isNaN(amt) || amt <= 0) {
      setErrorMsg('请输入有效的积分数量')
      return
    }
    createMutation.mutate({ amount: amt, reason: reason.trim() })
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <SectionCard
        title="积分申请"
        extra={
          <button
            className="btn btn-primary"
            style={{ height: 34, padding: '0 14px', gap: 6 }}
            onClick={() => setModalOpen(true)}
          >
            <Coins size={14} />
            申请积分
          </button>
        }
      >
        {isLoading ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: '60px 0', color: 'var(--text-muted)' }}>
            <Spinner />
          </div>
        ) : error ? (
          <ErrorBanner message="加载申请记录失败" />
        ) : requests.length === 0 ? (
          <EmptyState icon={Coins} title="暂无申请记录" desc="点击右上角按钮申请更多积分" />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {requests.map((r) => (
              <div
                key={r.id}
                style={{
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 12,
                  padding: 14,
                  background: 'var(--bg-card)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Coins size={15} color="var(--accent)" />
                    <span style={{ fontSize: 15, fontWeight: 700, fontFamily: 'var(--font-mono)' }}>
                      {reqAmount(r).toLocaleString()}
                    </span>
                    <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>积分</span>
                  </div>
                  <RequestStatusBadge status={r.status} />
                  <span style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--text-muted)' }}>
                    {formatTime(r.createdAt)}
                  </span>
                </div>
                {r.reason && (
                  <div style={{ marginTop: 10, fontSize: 13, color: 'var(--text-secondary)' }}>
                    <span style={{ fontWeight: 600, color: 'var(--text-muted)' }}>申请理由：</span>
                    {r.reason}
                  </div>
                )}
                {r.status === 'APPROVED' && (r.grantedAmount ?? 0) > 0 && (
                  <div style={{ marginTop: 8, fontSize: 13, color: 'var(--text-secondary)' }}>
                    <span style={{ fontWeight: 600, color: 'var(--text-muted)' }}>实际发放：</span>
                    <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, color: '#34c759' }}>
                      {(r.grantedAmount ?? 0).toLocaleString()}
                    </span>
                  </div>
                )}
                {r.reviewComment && (
                  <div style={{ marginTop: 8, fontSize: 13, color: 'var(--text-secondary)' }}>
                    <span style={{ fontWeight: 600, color: 'var(--text-muted)' }}>审批意见：</span>
                    {r.reviewComment}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </SectionCard>

      <AnimatePresence>
        {modalOpen && (
          <AppleModal title="申请积分" icon={Coins} onClose={() => setModalOpen(false)} width={480}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <label style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)' }}>
                  积分数量<span style={{ color: 'var(--error)', marginLeft: 3 }}>*</span>
                </label>
                <input
                  type="number"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="请输入申请的积分数量"
                  min={1}
                  style={{
                    height: 40,
                    padding: '0 12px',
                    fontSize: 14,
                    border: '1px solid var(--border-strong)',
                    borderRadius: 10,
                    background: 'var(--bg-card)',
                    color: 'var(--text-primary)',
                    outline: 'none',
                    fontFamily: 'var(--font-mono)',
                  }}
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <label style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)' }}>
                  申请理由
                </label>
                <textarea
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="选填，说明申请用途"
                  rows={3}
                  style={{
                    padding: '10px 12px',
                    fontSize: 14,
                    border: '1px solid var(--border-strong)',
                    borderRadius: 10,
                    background: 'var(--bg-card)',
                    color: 'var(--text-primary)',
                    outline: 'none',
                    resize: 'vertical',
                    fontFamily: 'inherit',
                  }}
                />
              </div>
              {errorMsg && <div style={{ fontSize: 12.5, color: 'var(--error)' }}>{errorMsg}</div>}
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                <button
                  className="btn btn-secondary"
                  style={{ height: 38, padding: '0 18px' }}
                  onClick={() => {
                    setModalOpen(false)
                    setAmount('')
                    setReason('')
                    setErrorMsg('')
                  }}
                >
                  取消
                </button>
                <button
                  className="btn btn-primary"
                  style={{ height: 38, padding: '0 18px', gap: 6 }}
                  disabled={createMutation.isPending}
                  onClick={handleSubmit}
                >
                  {createMutation.isPending ? '提交中...' : '提交申请'}
                </button>
              </div>
            </div>
          </AppleModal>
        )}
      </AnimatePresence>
    </div>
  )
}

/* ============================ Security Tab ============================ */

function SecurityTab() {
  const { username, role, clearPasswordResetRequired } = useAuth()
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [errorMsg, setErrorMsg] = useState('')
  const [successMsg, setSuccessMsg] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const inputStyle: CSSProperties = {
    height: 40,
    padding: '0 12px',
    fontSize: 14,
    border: '1px solid var(--border-strong)',
    borderRadius: 10,
    background: 'var(--bg-card)',
    color: 'var(--text-primary)',
    outline: 'none',
    width: '100%',
  }

  const handleSubmit = async () => {
    setErrorMsg('')
    setSuccessMsg('')
    if (!currentPassword) return setErrorMsg('请输入当前密码')
    if (newPassword.length < 6) return setErrorMsg('新密码长度不能少于 6 位')
    if (newPassword === currentPassword) return setErrorMsg('新密码不能与当前密码相同')
    if (newPassword !== confirmPassword) return setErrorMsg('两次输入的新密码不一致')
    setSubmitting(true)
    try {
      const result = await api<{ token?: string; success?: boolean }>('/api/account/password', {
        method: 'PUT',
        body: JSON.stringify({ currentPassword, newPassword }),
      })
      if (result?.token) {
        localStorage.setItem('token', result.token)
        useAuth.setState({ token: result.token })
      }
      clearPasswordResetRequired()
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setSuccessMsg('密码已更新，下次登录请使用新密码')
    } catch (err: any) {
      setErrorMsg(err?.message || '修改失败，请稍后重试')
    } finally {
      setSubmitting(false)
    }
  }

  const roleLabel = role === 'ADMIN' ? '平台管理员' : role === 'TEACHER' ? '教师' : '学生'

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
        gap: 16,
        maxWidth: 1040,
        alignItems: 'start',
      }}
    >
      <SectionCard title="修改密码">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)' }}>
              当前密码<span style={{ color: 'var(--error)', marginLeft: 3 }}>*</span>
            </label>
            <input
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="请输入当前密码"
              style={inputStyle}
              autoComplete="current-password"
            />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)' }}>
              新密码<span style={{ color: 'var(--error)', marginLeft: 3 }}>*</span>
            </label>
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="至少 6 位，建议字母 + 数字组合"
              style={inputStyle}
              autoComplete="new-password"
            />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <label style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)' }}>
              确认新密码<span style={{ color: 'var(--error)', marginLeft: 3 }}>*</span>
            </label>
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="再次输入新密码"
              style={inputStyle}
              autoComplete="new-password"
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleSubmit()
              }}
            />
          </div>

          {errorMsg && <div style={{ fontSize: 13, color: 'var(--error)' }}>{errorMsg}</div>}
          {successMsg && <div style={{ fontSize: 13, color: 'var(--success)' }}>{successMsg}</div>}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <button
              className="btn btn-primary"
              style={{ height: 38, padding: '0 20px' }}
              disabled={submitting}
              onClick={handleSubmit}
            >
              {submitting ? '提交中…' : '更新密码'}
            </button>
          </div>
        </div>
      </SectionCard>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <SectionCard title="账号信息">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14, fontSize: 13 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>用户名</span>
              <span style={{ fontWeight: 600 }}>{username || '—'}</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>角色</span>
              <span>{roleLabel}</span>
            </div>
          </div>
        </SectionCard>

        <SectionCard title="安全说明">
          <div style={{ fontSize: 12.5, color: 'var(--text-muted)', lineHeight: 1.7 }}>
            账号由管理员统一开通，不提供自助注册。忘记密码请联系平台管理员重置；重置后首次登录会再次提示修改。
          </div>
        </SectionCard>
      </div>
    </div>
  )
}

/* ============================ Account Info ============================ */

function AccountInfoCard() {
  const { username, role } = useAuth()

  const roleLabel = role === 'ADMIN' ? '平台管理员' : role === 'TEACHER' ? '教师' : '学生'

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.15, duration: 0.4 }}
      className="ca-stat-card"
      style={{ marginTop: 24, display: 'flex', alignItems: 'center', gap: 14 }}
    >
      <div
        style={{
          width: 42,
          height: 42,
          borderRadius: 12,
          background: 'linear-gradient(135deg, var(--accent), var(--accent-strong))',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          boxShadow: '0 6px 16px rgba(0,122,255,0.3)',
          flexShrink: 0,
        }}
      >
        <Wallet size={20} color="#fff" />
      </div>
      <div>
        <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 2 }}>当前账户</div>
        <div style={{ fontSize: 15, fontWeight: 700, letterSpacing: '-0.01em' }}>
          {username || '未知用户'}
          <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--text-muted)', marginLeft: 8 }}>{roleLabel}</span>
        </div>
      </div>
    </motion.div>
  )
}
