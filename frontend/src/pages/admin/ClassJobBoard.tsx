import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  Activity, AlertTriangle, ChevronLeft, ChevronRight, Film, Layers,
  Play, RefreshCw, Search,
} from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { api } from '../../api/client'
import { Spinner } from '../../components/motion'
import { AppleModal, AppleSelect, EmptyState, SectionCard } from '../../components/ui/apple-ui'
import type { ClassJobBoard, ClassJobRow } from './types'

/* ============================ 班级作业实时看板 ============================ */

const STAGE_META: Record<string, { label: string; fg: string; bg: string }> = {
  QUEUED: { label: '排队中', fg: '#64748b', bg: '#f1f5f9' },
  EXECUTING: { label: '执行中', fg: '#2563eb', bg: '#eff6ff' },
  DONE: { label: '成功', fg: '#16a34a', bg: '#f0fdf4' },
  FAILED: { label: '失败', fg: '#dc2626', bg: '#fef2f2' },
  CANCELLED: { label: '已取消', fg: '#a16207', bg: '#fefce8' },
}

const LAYER_META: Record<string, { label: string; color: string }> = {
  PLATFORM: { label: '平台层', color: '#7c3aed' },
  SCHEDULER: { label: '调度层', color: '#0891b2' },
  PROVIDER: { label: '供应商层', color: '#dc2626' },
  ARTIFACT: { label: '产物层', color: '#ea580c' },
  OTHER: { label: '未归类', color: '#64748b' },
}

type FilterKey = 'ALL' | 'ACTIVE' | 'QUEUED' | 'EXECUTING' | 'DONE' | 'FAILED' | 'CANCELLED'

const FILTERS: { key: FilterKey; label: string }[] = [
  { key: 'ALL', label: '全部' },
  { key: 'ACTIVE', label: '进行中' },
  { key: 'QUEUED', label: '排队' },
  { key: 'EXECUTING', label: '执行' },
  { key: 'DONE', label: '成功' },
  { key: 'FAILED', label: '失败' },
  { key: 'CANCELLED', label: '取消' },
]

type SortKey = 'submittedAt' | 'queueWaitMs' | 'execMs' | 'platformTokens' | 'studentName'

const PAGE_SIZES = [20, 50, 100]

function fmtMs(ms: number | null | undefined): string {
  if (ms == null) return '—'
  if (ms < 1000) return `${ms} ms`
  const s = ms / 1000
  if (s < 60) return `${s.toFixed(1)} s`
  const m = Math.floor(s / 60)
  return `${m}m ${Math.round(s % 60)}s`
}

function fmtBytes(n: number | null | undefined): string {
  if (n == null) return '—'
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / 1024 / 1024).toFixed(2)} MB`
}

function fmtTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  const t = iso.replace('T', ' ')
  return t.length > 19 ? t.slice(11, 19) : t
}

function specOf(row: ClassJobRow): string {
  const parts: string[] = []
  if (row.resolution) parts.push(row.resolution)
  if (row.duration) parts.push(`${row.duration}s`)
  return parts.length ? parts.join(' / ') : '—'
}

function numOr(v: number | null | undefined, fallback: number): number {
  return v == null ? fallback : v
}

export function ClassJobBoardPanel({ classId, autoRefresh }: { classId: number; autoRefresh: boolean }) {
  /* 显示范围：默认跟随「最近一次课堂」，可切全部历史或指定某一批 */
  const [scope, setScope] = useState<'batch' | 'all'>('batch')
  const [batch, setBatch] = useState<number | null>(null)

  const [filter, setFilter] = useState<FilterKey>('ALL')
  const [keyword, setKeyword] = useState('')
  const [sort, setSort] = useState<{ key: SortKey; dir: 'asc' | 'desc' }>({ key: 'submittedAt', dir: 'desc' })
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(20)
  const [playing, setPlaying] = useState<ClassJobRow | null>(null)
  const [expanded, setExpanded] = useState<number | null>(null)

  const query = scope === 'all'
    ? '?scope=all'
    : batch != null ? `?scope=batch&batch=${batch}` : ''

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['admin-class-jobs', classId, scope, batch],
    queryFn: () => api<ClassJobBoard>(`/api/admin/classes/${classId}/jobs${query}`),
    refetchInterval: autoRefresh ? 2000 : false,
    refetchIntervalInBackground: false,
  })

  const jobs = data?.jobs ?? []

  /* ---- 过滤 ---- */
  const visible = useMemo(() => {
    const kw = keyword.trim().toLowerCase()
    return jobs.filter((j) => {
      if (filter === 'ACTIVE' && j.stage !== 'QUEUED' && j.stage !== 'EXECUTING') return false
      if (filter === 'QUEUED' && j.stage !== 'QUEUED') return false
      if (filter === 'EXECUTING' && j.stage !== 'EXECUTING') return false
      if (filter === 'DONE' && j.stage !== 'DONE') return false
      if (filter === 'FAILED' && j.stage !== 'FAILED') return false
      if (filter === 'CANCELLED' && j.stage !== 'CANCELLED') return false
      if (!kw) return true
      return (
        j.studentName.toLowerCase().includes(kw) ||
        String(j.jobId).includes(kw) ||
        (j.shotTitle ?? '').toLowerCase().includes(kw)
      )
    })
  }, [jobs, filter, keyword])

  /* ---- 排序 ---- */
  const sorted = useMemo(() => {
    const dir = sort.dir === 'asc' ? 1 : -1
    return [...visible].sort((a, b) => {
      switch (sort.key) {
        case 'studentName':
          return a.studentName.localeCompare(b.studentName, 'zh-CN') * dir
        case 'queueWaitMs':
          return (numOr(a.queueWaitMs, -1) - numOr(b.queueWaitMs, -1)) * dir
        case 'execMs':
          return (numOr(a.execMs, -1) - numOr(b.execMs, -1)) * dir
        case 'platformTokens':
          return (numOr(a.platformTokens, -1) - numOr(b.platformTokens, -1)) * dir
        case 'submittedAt':
        default:
          return (a.submittedAt ?? '').localeCompare(b.submittedAt ?? '') * dir
      }
    })
  }, [visible, sort])

  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize))
  const safePage = Math.min(page, totalPages)
  const pageRows = sorted.slice((safePage - 1) * pageSize, safePage * pageSize)

  /* 筛选/搜索/批次变化后回到第一页 */
  useEffect(() => { setPage(1) }, [filter, keyword, scope, batch, pageSize])

  /* 成功率只统计「已终结」任务（剔除主动取消），避免取消化压低成功率 */
  const settled = data ? Math.max(data.total - (data.cancelled ?? 0), 0) : 0
  const doneRate = data && settled > 0 ? Math.round((data.succeeded / settled) * 100) : 0

  const toggleSort = (key: SortKey) => {
    setSort((s) => s.key === key
      ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' }
      : { key, dir: key === 'studentName' ? 'asc' : 'desc' })
  }

  const batchValue = scope === 'all' ? 'all' : (batch != null ? `b${batch}` : 'latest')

  const onBatchChange = (v: string) => {
    if (v === 'all') {
      setScope('all')
      setBatch(null)
    } else if (v === 'latest') {
      setScope('batch')
      setBatch(null)
    } else {
      setScope('batch')
      setBatch(Number(v.slice(1)))
    }
  }

  return (
    <SectionCard
      title="作业队列"
      padding={0}
      extra={
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 12, color: 'var(--text-muted)' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            {isFetching ? <Spinner size="sm" /> : <RefreshCw size={12} />}
            {autoRefresh ? '2 秒刷新' : '已暂停'}
          </span>
          <button
            className="btn btn-ghost"
            style={{ height: 26, padding: '0 8px', fontSize: 12, gap: 4 }}
            onClick={() => refetch()}
          >
            刷新
          </button>
        </div>
      }
    >
      {isLoading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '50px 0' }}><Spinner /></div>
      ) : !data || data.allTotal === 0 ? (
        <div style={{ padding: 20 }}>
          <EmptyState icon={Film} title="本班还没有生成任务" desc="学生提交视频任务后会出现在这里，可逐条跟踪排队、执行与成片" />
        </div>
      ) : (
        <div>
          {/* 核心指标：只留判读所需的六项 */}
          <div style={{
            display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(132px, 1fr))',
            gap: 1, background: 'var(--border-subtle)',
            borderBottom: '1px solid var(--border-subtle)',
          }}>
            <MiniStat label="执行中 / 上限" value={`${data.executing} / ${data.maxConcurrent}`} color="#2563eb" />
            <MiniStat label="排队中" value={String(data.queued)} color="#64748b" />
            <MiniStat label="成功 / 总数" value={`${data.succeeded} / ${data.total}`} color="#16a34a" />
            <MiniStat label="失败" value={String(data.failed)} color={data.failed > 0 ? '#dc2626' : 'var(--text-primary)'} />
            <MiniStat label="已取消" value={String(data.cancelled ?? 0)} color={data.cancelled > 0 ? '#a16207' : 'var(--text-primary)'} />
            <MiniStat
              label="成功率"
              value={`${doneRate}%`}
              color="#0891b2"
              hint="成功 ÷ 已终结任务（不含主动取消）"
            />
          </div>

          {/* 工具行：批次范围 + 状态筛选 + 搜索 */}
          <div style={{
            display: 'flex', alignItems: 'center', gap: 10, padding: '10px 16px',
            borderBottom: '1px solid var(--border-subtle)', flexWrap: 'wrap',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
              <Layers size={13} color="var(--text-muted)" />
              <AppleSelect
                size="sm"
                portal
                value={batchValue}
                onChange={onBatchChange}
                options={[
                  { value: 'latest', label: '最近一次课堂' },
                  { value: 'all', label: `全部历史（${data.allTotal} 条）` },
                  // 批次多时只列最近 12 批，避免下拉过长；更早的可切「全部历史」查看
                  ...data.batches.slice(-12).map((b) => ({
                    value: `b${b.index}`,
                    label: `第 ${b.index} 批 · ${fmtTime(b.startAt)} 起 · ${b.total} 条`,
                  })),
                ]}
                style={{ width: 216, flexShrink: 0 }}
              />
            </div>

            <div style={{ display: 'flex', gap: 2, padding: 3, background: 'rgba(0,0,0,0.05)', borderRadius: 9999 }}>
              {FILTERS.map((f) => {
                const isActive = filter === f.key
                return (
                  <button
                    key={f.key}
                    onClick={() => setFilter(f.key)}
                    style={{
                      border: 'none', cursor: 'pointer', padding: '4px 11px', borderRadius: 9999,
                      fontSize: 12.5, fontWeight: isActive ? 600 : 500,
                      background: isActive ? 'var(--bg-card)' : 'transparent',
                      color: isActive ? 'var(--text-primary)' : 'var(--text-secondary)',
                      boxShadow: isActive ? '0 1px 3px rgba(0,0,0,0.12)' : 'none',
                      transition: 'all 160ms ease',
                    }}
                  >
                    {f.label}
                  </button>
                )
              })}
            </div>

            <div style={{ position: 'relative', marginLeft: 'auto' }}>
              <Search size={13} style={{ position: 'absolute', left: 9, top: 9, color: 'var(--text-muted)' }} />
              <input
                className="input"
                style={{ height: 32, padding: '0 10px 0 28px', lineHeight: 1.2, width: 190, fontSize: 12.5 }}
                placeholder="学生 / 任务号 / 镜头"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
              />
            </div>
          </div>

          {/* 任务表 */}
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5, minWidth: 1020 }}>
              <thead>
                <tr style={{ background: 'var(--bg-secondary)' }}>
                  <th style={thStyle(88)}>状态</th>
                  <th style={thStyle(100)}>
                    <SortHead label="学生" active={sort.key === 'studentName'} dir={sort.dir}
                      onClick={() => toggleSort('studentName')} />
                  </th>
                  <th style={thStyle(190)}>镜头 / 分集</th>
                  <th style={thStyle(92)}>规格</th>
                  <th style={thStyle(70)}>
                    <SortHead label="提交" active={sort.key === 'submittedAt'} dir={sort.dir}
                      onClick={() => toggleSort('submittedAt')} />
                  </th>
                  <th style={thStyle(72)}>
                    <SortHead label="排队" active={sort.key === 'queueWaitMs'} dir={sort.dir}
                      onClick={() => toggleSort('queueWaitMs')} />
                  </th>
                  <th style={thStyle(72)}>
                    <SortHead label="执行" active={sort.key === 'execMs'} dir={sort.dir}
                      onClick={() => toggleSort('execMs')} />
                  </th>
                  <th style={thStyle(48)}>重试</th>
                  <th style={thStyle(80)}>
                    <SortHead label="积分" active={sort.key === 'platformTokens'} dir={sort.dir}
                      onClick={() => toggleSort('platformTokens')} />
                  </th>
                  <th style={thStyle(140)}>成片</th>
                  <th style={thStyle(200)}>失败原因</th>
                </tr>
              </thead>
              <tbody>
                {pageRows.map((row) => {
                  const meta = STAGE_META[row.stage] ?? STAGE_META.QUEUED
                  const layer = row.errorLayer ? LAYER_META[row.errorLayer] : null
                  return (
                    <tr key={row.jobId} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                      <td style={{ padding: '8px 10px' }}>
                        <StageBadge label={meta.label} fg={meta.fg} bg={meta.bg} pulse={row.stage === 'EXECUTING'} />
                        {row.stage === 'QUEUED' && row.queuePosition != null && (
                          <div style={{ fontSize: 10.5, color: 'var(--text-muted)', marginTop: 2 }}>
                            第 {row.queuePosition} 位
                          </div>
                        )}
                      </td>
                      <td style={{ padding: '8px 10px', fontWeight: 600 }}>{row.studentName}</td>
                      <td style={{ padding: '8px 10px' }}>
                        <div style={{ fontWeight: 500 }}>{row.shotTitle || `镜头 #${row.shotId ?? '—'}`}</div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                          {row.projectName || '—'} · {row.episodeName || '—'}
                        </div>
                      </td>
                      <td style={{ padding: '8px 10px', fontFamily: 'var(--font-mono)', fontSize: 12 }}>
                        {specOf(row)}
                        {row.model && (
                          <div style={{ fontSize: 10.5, color: 'var(--text-muted)', fontFamily: 'inherit' }}>{row.model}</div>
                        )}
                      </td>
                      <td style={{ padding: '8px 10px', fontFamily: 'var(--font-mono)', fontSize: 12 }}>
                        {fmtTime(row.submittedAt)}
                      </td>
                      <td style={{ padding: '8px 10px', fontFamily: 'var(--font-mono)', fontSize: 12 }}>
                        {fmtMs(row.queueWaitMs)}
                      </td>
                      <td style={{ padding: '8px 10px', fontFamily: 'var(--font-mono)', fontSize: 12 }}>
                        {fmtMs(row.execMs)}
                      </td>
                      <td style={{ padding: '8px 10px', fontFamily: 'var(--font-mono)' }}>{row.retryCount ?? 0}</td>
                      <td style={{ padding: '8px 10px', fontFamily: 'var(--font-mono)', fontWeight: 600 }}>
                        {(row.platformTokens ?? 0).toLocaleString()}
                      </td>
                      <td style={{ padding: '8px 10px' }}>
                        {row.outputUrl ? (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <button
                              className="btn btn-ghost"
                              style={{ height: 24, padding: '0 8px', fontSize: 11.5, gap: 4 }}
                              onClick={() => setPlaying(row)}
                            >
                              <Play size={11} /> 播放
                            </button>
                            <span style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>{fmtBytes(row.outputBytes)}</span>
                          </div>
                        ) : (
                          <span style={{ color: 'var(--text-muted)' }}>—</span>
                        )}
                      </td>
                      <td style={{ padding: '8px 10px' }}>
                        {row.error ? (
                          <div>
                            <div
                              onClick={() => setExpanded(expanded === row.jobId ? null : row.jobId)}
                              style={{ display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}
                            >
                              <AlertTriangle size={11} color={layer?.color ?? '#dc2626'} />
                              <span style={{ color: layer?.color ?? '#dc2626', fontWeight: 600, fontSize: 11.5 }}>
                                {layer?.label ?? '错误'}
                              </span>
                              <span style={{
                                color: 'var(--text-secondary)', fontSize: 11.5,
                                overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                                maxWidth: 120,
                              }}>
                                {row.error}
                              </span>
                            </div>
                            {expanded === row.jobId && (
                              <div style={{
                                marginTop: 6, padding: '8px 10px', borderRadius: 8,
                                background: 'var(--bg-secondary)', fontSize: 11,
                                fontFamily: 'var(--font-mono)', lineHeight: 1.6,
                                whiteSpace: 'pre-wrap', wordBreak: 'break-all', maxHeight: 160, overflow: 'auto',
                              }}>
                                <div style={{ color: 'var(--text-muted)', marginBottom: 4 }}>{row.errorHint}</div>
                                {row.error}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span style={{ color: 'var(--text-muted)' }}>—</span>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            {sorted.length === 0 && (
              <div style={{ padding: '30px 0', textAlign: 'center', fontSize: 13, color: 'var(--text-muted)' }}>
                没有符合筛选条件的任务
              </div>
            )}
          </div>

          {/* 分页 + 口径说明 */}
          <div style={{
            display: 'flex', alignItems: 'center', gap: 12, padding: '10px 16px',
            borderTop: '1px solid var(--border-subtle)', flexWrap: 'wrap',
          }}>
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              显示 {sorted.length === 0 ? 0 : (safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, sorted.length)} 条
              {sorted.length !== jobs.length && `（已筛选，共 ${jobs.length} 条）`}
            </span>

            <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginLeft: 'auto' }}>
              <AppleSelect
                size="sm"
                portal
                value={String(pageSize)}
                onChange={(v) => setPageSize(Number(v))}
                options={PAGE_SIZES.map((n) => ({ value: String(n), label: `${n} 条/页` }))}
                style={{ width: 92, flexShrink: 0 }}
              />
              <button
                className="btn btn-ghost"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                style={{ height: 28, padding: '0 6px', opacity: safePage <= 1 ? 0.4 : 1 }}
              >
                <ChevronLeft size={14} />
              </button>
              <span style={{ fontSize: 12, fontFamily: 'var(--font-mono)', minWidth: 56, textAlign: 'center' }}>
                {safePage} / {totalPages}
              </span>
              <button
                className="btn btn-ghost"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                style={{ height: 28, padding: '0 6px', opacity: safePage >= totalPages ? 0.4 : 1 }}
              >
                <ChevronRight size={14} />
              </button>
            </div>
          </div>

          <div style={{ padding: '0 16px 10px', fontSize: 11.5, color: 'var(--text-muted)' }}>
            当前范围：{data.scope === 'all' ? `全部历史（${data.allTotal} 条）` : `第 ${data.batchIndex ?? 1} 批（${data.total} 条 / 全部 ${data.allTotal} 条）`}
            {' · '}本批平台积分 {data.platformTokens.toLocaleString()}
            {' · '}端到端 {fmtMs(data.wallClockMs)}
            {' · '}数据时间 {data.generatedAt.replace('T', ' ').slice(0, 19)}
          </div>
        </div>
      )}

      <AnimatePresence>
        {playing && (
          <AppleModal
            title={`成片预览 · ${playing.studentName}`}
            icon={Film}
            onClose={() => setPlaying(null)}
            width={720}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {/* 竖屏成片（9:16）按高度收，横屏按宽度收：只给宽 100% 会被撑到 1200px 以上，
                  超出弹窗 90vh 后播放控件落到屏幕外 */}
              <video
                src={playing.outputUrl ?? undefined}
                controls
                autoPlay
                style={{
                  maxWidth: '100%',
                  maxHeight: '60vh',
                  margin: '0 auto',
                  display: 'block',
                  borderRadius: 12,
                  background: '#000',
                }}
              />
              <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.8 }}>
                <div>学生：<b>{playing.studentName}</b> · 镜头：<b>{playing.shotTitle || playing.shotId}</b></div>
                <div>规格：{specOf(playing)} · 模型：{playing.model || '—'}</div>
                <div>执行耗时：{fmtMs(playing.execMs)} · 文件大小：{fmtBytes(playing.outputBytes)}</div>
                {playing.promptBrief && (
                  <div style={{ marginTop: 4, color: 'var(--text-muted)' }}>提示词：{playing.promptBrief}</div>
                )}
              </div>
            </div>
          </AppleModal>
        )}
      </AnimatePresence>
    </SectionCard>
  )
}

/* ============================ 局部组件 ============================ */

function thStyle(width: number): React.CSSProperties {
  return {
    padding: '9px 10px', textAlign: 'left', width,
    fontWeight: 600, color: 'var(--text-secondary)', fontSize: 11.5,
    borderBottom: '1px solid var(--border-default)', whiteSpace: 'nowrap',
  }
}

function SortHead({ label, active, dir, onClick }: {
  label: string
  active: boolean
  dir: 'asc' | 'desc'
  onClick: () => void
}) {
  return (
    <span
      onClick={onClick}
      style={{
        display: 'inline-flex', alignItems: 'center', gap: 3, cursor: 'pointer',
        color: active ? 'var(--text-primary)' : 'inherit',
        userSelect: 'none',
      }}
      title="点击排序"
    >
      {label}
      <span style={{ fontSize: 9, opacity: active ? 1 : 0.35 }}>
        {active && dir === 'asc' ? '▲' : '▼'}
      </span>
    </span>
  )
}

function MiniStat({ label, value, color, hint }: { label: string; value: string; color: string; hint?: string }) {
  return (
    <div style={{ background: 'var(--bg-card)', padding: '10px 14px' }} title={hint}>
      <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, marginBottom: 4 }}>{label}</div>
      <div style={{ fontSize: 19, fontWeight: 700, fontFamily: 'var(--font-mono)', color }}>{value}</div>
    </div>
  )
}

function StageBadge({ label, fg, bg, pulse }: { label: string; fg: string; bg: string; pulse?: boolean }) {
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 5,
      padding: '2px 8px', borderRadius: 9999, background: bg, color: fg,
      fontSize: 11.5, fontWeight: 600, whiteSpace: 'nowrap',
    }}>
      {pulse && (
        <motion.span
          animate={{ opacity: [1, 0.25, 1] }}
          transition={{ duration: 1.4, repeat: Infinity }}
          style={{ width: 6, height: 6, borderRadius: 3, background: fg, display: 'inline-block' }}
        />
      )}
      {label}
    </span>
  )
}

/** 顶部一行状态摘要（供折叠场景使用） */
export function ClassJobBoardSummary({ data }: { data?: ClassJobBoard }) {
  if (!data) return null
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 12.5, color: 'var(--text-secondary)' }}>
      <Activity size={13} />
      <span>执行中 <b>{data.executing}</b>/{data.maxConcurrent}</span>
      <span>排队 <b>{data.queued}</b></span>
      <span>成功 <b style={{ color: '#16a34a' }}>{data.succeeded}</b></span>
      <span>失败 <b style={{ color: '#dc2626' }}>{data.failed}</b></span>
    </div>
  )
}
