import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight, Search, Users, Wallet } from 'lucide-react'
import { api } from '../../api/client'
import { Spinner } from '../../components/motion'
import { SectionCard } from '../../components/ui/apple-ui'
import { ClassJobBoardPanel } from './ClassJobBoard'
import type { ClassStats } from './types'
import {
  ResponsiveContainer, PieChart, Pie, Cell, BarChart, Bar,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend,
} from 'recharts'

/* ============================ 班级监控面板 ============================ */
/*
 * 信息分三层，从「现在正在发生什么」到「历史累计」：
 *   ① 班级概览条：一行看完钱和人，不再用六张大卡片占掉首屏
 *   ② 作业队列：实时任务，教师上课时主要盯这一块
 *   ③ 资产与消耗：图表 + 学生明细，课后复盘用
 */

export function MonitorPanel({ classId }: { classId: number }) {
  const { data: stats, isLoading } = useQuery({
    queryKey: ['admin-class-stats', classId],
    queryFn: () => api<ClassStats>(`/api/admin/classes/${classId}/stats`),
  })

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* ① 班级概览 */}
      {isLoading ? (
        <div style={{
          display: 'flex', justifyContent: 'center', padding: '22px 0',
          color: 'var(--text-muted)', background: 'var(--bg-card)',
          border: '1px solid var(--border-subtle)', borderRadius: 14,
        }}>
          <Spinner />
        </div>
      ) : stats ? (
        <ClassOverview stats={stats} />
      ) : null}

      {/* ② 作业队列（实时） */}
      <ClassJobBoardPanel classId={classId} autoRefresh />

      {/* ③ 资产与消耗 */}
      {stats ? (
        <>
          <SectionDivider
            title="资产与消耗"
            desc="课后复盘用：钱花在哪个场景、哪些学生额度偏紧、近两周走势"
          />
          <MonitorCharts stats={stats} />
          <StudentTable students={stats.students} />
        </>
      ) : null}
    </div>
  )
}

/* ============================ 班级概览条 ============================ */

function ClassOverview({ stats }: { stats: ClassStats }) {
  const totalAsset = stats.classBalance + stats.totalStudentBalance + stats.activeTempTokens
  return (
    <div style={{
      display: 'flex', alignItems: 'stretch', flexWrap: 'wrap',
      background: 'var(--bg-card)', border: '1px solid var(--border-subtle)',
      borderRadius: 14, overflow: 'hidden',
    }}>
      <div style={{
        display: 'flex', alignItems: 'center', gap: 8, padding: '12px 16px',
        borderRight: '1px solid var(--border-subtle)', minWidth: 150,
      }}>
        <div style={{
          width: 32, height: 32, borderRadius: 10, background: 'var(--accent-light)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
        }}>
          <Wallet size={15} color="var(--accent)" />
        </div>
        <div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>班级资产合计</div>
          <div style={{ fontSize: 18, fontWeight: 700, fontFamily: 'var(--font-mono)', lineHeight: 1.25 }}>
            {totalAsset.toLocaleString()}
          </div>
        </div>
      </div>

      <OverviewCell label="班级余额" value={stats.classBalance.toLocaleString()} />
      <OverviewCell label="学生总余额" value={stats.totalStudentBalance.toLocaleString()} />
      <OverviewCell label="活跃临时积分" value={stats.activeTempTokens.toLocaleString()} color="var(--accent)" />
      <OverviewCell label="今日消耗" value={stats.todayConsumed.toLocaleString()} color="#d97706" />
      <OverviewCell label="近 14 日消耗" value={stats.totalConsumed.toLocaleString()} />

      <div style={{
        display: 'flex', alignItems: 'center', gap: 6, padding: '12px 16px',
        marginLeft: 'auto', borderLeft: '1px solid var(--border-subtle)',
      }}>
        <Users size={13} color="var(--text-muted)" />
        <span style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
          学生 <b>{stats.students.length}</b>
        </span>
      </div>
    </div>
  )
}

function OverviewCell({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div style={{
      padding: '12px 18px', borderRight: '1px solid var(--border-subtle)',
      display: 'flex', flexDirection: 'column', justifyContent: 'center', minWidth: 118,
    }}>
      <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, marginBottom: 3 }}>{label}</div>
      <div style={{
        fontSize: 16, fontWeight: 700, lineHeight: 1.3,
        fontFamily: 'var(--font-mono)', color: color ?? 'var(--text-primary)',
      }}>{value}</div>
    </div>
  )
}

/* ============================ 分区标题 ============================ */

function SectionDivider({ title, desc }: { title: string; desc?: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, paddingTop: 4 }}>
      <div style={{ fontSize: 14.5, fontWeight: 700 }}>{title}</div>
      {desc && <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{desc}</div>}
      <div style={{ flex: 1, height: 1, background: 'var(--border-subtle)' }} />
    </div>
  )
}

/* ============================ 图表区 ============================ */

const CHART_COLORS = ['#a78bfa', '#60a5fa', '#34d399', '#fbbf24', '#f87171', '#f472b6', '#22d3ee', '#c084fc']

const tooltipStyle: React.CSSProperties = {
  background: 'var(--bg-card)',
  border: '1px solid var(--border-default)',
  borderRadius: 10,
  fontSize: 12,
  color: 'var(--text-primary)',
  boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
}

const axisTick = { fill: 'var(--text-muted)', fontSize: 11 }

/** 消耗场景显示名：后端存的是技术标识，给教师看要翻译成中文 */
const SCENE_LABELS: Record<string, string> = {
  GENERATE_VIDEO: '视频生成',
  GENERATE_FRAME: '画面生成',
  GENERATE_ASSET: '素材生成',
  GENERATE_PRODUCT_IMAGE: '商品图',
  CANVAS_GENERATE_IMAGE: '画布出图',
  SPLIT_STORYBOARD: '智能分镜',
  SPLIT_STORYBOARD_PLAN: '分镜规划',
  SCRIPTIZE: '剧本生成',
  PARSE_PROJECT: '项目解析',
  OPTIMIZE_H3_PROMPT: '提示词优化',
  AGENT_SMART_OPTIMIZE: '智能优化',
  DIRECTOR_POSE_AGENT: '导演姿态',
}

function sceneLabel(scene: string): string {
  return SCENE_LABELS[scene] ?? scene
}

function MonitorCharts({ stats }: { stats: ClassStats }) {
  const assetData = [
    { name: '班级余额', value: stats.classBalance },
    { name: '学生余额', value: stats.totalStudentBalance },
    { name: '活跃临时积分', value: stats.activeTempTokens },
  ].filter(d => d.value > 0)

  const studentAsset = stats.students
    .map(s => ({ name: s.username, total: s.balance + s.activeTempToken }))
    .filter(s => s.total > 0)
    .sort((a, b) => b.total - a.total)
    .slice(0, 8)
  const maxStudentAsset = studentAsset.length ? Math.max(...studentAsset.map(s => s.total)) : 0

  const sceneData = stats.sceneBreakdown.slice(0, 6).map(s => {
    const label = sceneLabel(s.scene)
    return {
      name: label.length > 14 ? label.slice(0, 14) + '…' : label,
      full: s.scene,
      value: s.tokens,
      count: s.count,
    }
  })

  const trendData = stats.dailyTrend.map(d => ({ ...d, label: d.date.slice(5) }))

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 14 }}>
      <SectionCard title="班级资产构成" padding={16}>
        {assetData.length === 0 ? (
          <div style={{ padding: 30, textAlign: 'center', fontSize: 13, color: 'var(--text-muted)' }}>暂无资产数据</div>
        ) : (
          <div style={{ width: '100%', height: 220 }}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={assetData} dataKey="value" nameKey="name" cx="50%" cy="50%"
                  innerRadius={55} outerRadius={80} paddingAngle={3} stroke="none"
                  isAnimationActive={false}>
                  {assetData.map((_, i) => <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />)}
                </Pie>
                <Tooltip contentStyle={tooltipStyle}
                  formatter={(v: any, name: any) => [Number(v ?? 0).toLocaleString(), String(name)]} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        )}
      </SectionCard>

      <SectionCard title="学生资产排行（Top 8）" padding={16}>
        {studentAsset.length === 0 ? (
          <div style={{ padding: 30, textAlign: 'center', fontSize: 13, color: 'var(--text-muted)' }}>暂无学生资产数据</div>
        ) : (
          <div style={{ width: '100%', height: 220 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={studentAsset} layout="vertical" margin={{ left: 8, right: 28, top: 4, bottom: 4 }}>
                <CartesianGrid horizontal={false} stroke="var(--border-subtle)" />
                <XAxis type="number" tick={axisTick} domain={[0, maxStudentAsset]}
                  tickFormatter={(v: number) => v.toLocaleString()} />
                <YAxis type="category" dataKey="name" width={70} tick={axisTick} />
                <Tooltip contentStyle={tooltipStyle} cursor={{ fill: 'rgba(0,0,0,0.04)' }}
                  formatter={(v: any) => [Number(v ?? 0).toLocaleString(), '资产']} />
                <Bar dataKey="total" radius={[0, 6, 6, 0]} maxBarSize={16} fill="#a78bfa" isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </SectionCard>

      <SectionCard title="近 14 日积分消耗趋势" padding={16}>
        <div style={{ width: '100%', height: 220 }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={trendData} margin={{ left: -16, right: 8, top: 4, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--border-subtle)" />
              <XAxis dataKey="label" tick={axisTick} />
              <YAxis tick={axisTick} />
              <Tooltip contentStyle={tooltipStyle} cursor={{ fill: 'rgba(0,0,0,0.04)' }}
                formatter={(v: any) => [Number(v ?? 0).toLocaleString(), '消耗']} />
              <Bar dataKey="tokens" radius={[4, 4, 0, 0]} maxBarSize={22} isAnimationActive={false}>
                {trendData.map((_, i) => (
                  <Cell key={i} fill={i === trendData.length - 1 ? '#fbbf24' : '#a78bfa'}
                    fillOpacity={i === trendData.length - 1 ? 1 : 0.65} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </SectionCard>

      <SectionCard title="积分消耗场景分布" padding={16}>
        {sceneData.length === 0 ? (
          <div style={{ padding: 30, textAlign: 'center', fontSize: 13, color: 'var(--text-muted)' }}>暂无消耗记录</div>
        ) : (
          <div style={{ width: '100%', height: 220 }}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={sceneData} dataKey="value" nameKey="name" cx="50%" cy="50%"
                  innerRadius={50} outerRadius={78} paddingAngle={2} stroke="none"
                  isAnimationActive={false}>
                  {sceneData.map((_, i) => <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />)}
                </Pie>
                <Tooltip contentStyle={tooltipStyle}
                  formatter={(v: any, name: any, entry: any) => [
                    `${Number(v ?? 0).toLocaleString()} 积分 · ${entry?.payload?.count ?? ''} 次`,
                    entry?.payload?.full ? sceneLabel(entry.payload.full) : String(name),
                  ]} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        )}
      </SectionCard>
    </div>
  )
}

/* ============================ 学生明细 ============================ */

const STUDENT_PAGE_SIZE = 20

function StudentTable({ students }: { students: ClassStats['students'] }) {
  const [kw, setKw] = useState('')
  const [page, setPage] = useState(1)

  const filtered = useMemo(() => {
    const q = kw.trim().toLowerCase()
    if (!q) return students
    return students.filter(s => s.username.toLowerCase().includes(q))
  }, [students, kw])

  const totalPages = Math.max(1, Math.ceil(filtered.length / STUDENT_PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const rows = filtered.slice((safePage - 1) * STUDENT_PAGE_SIZE, safePage * STUDENT_PAGE_SIZE)

  useEffect(() => { setPage(1) }, [kw])

  return (
    <SectionCard
      title="学生明细"
      padding={0}
      extra={
        <div style={{ position: 'relative' }}>
          <Search size={13} style={{ position: 'absolute', left: 9, top: 8, color: 'var(--text-muted)' }} />
          <input
            className="input"
            style={{ height: 30, padding: '0 10px 0 28px', lineHeight: 1.2, width: 170, fontSize: 12.5 }}
            placeholder="搜索学生"
            value={kw}
            onChange={(e) => setKw(e.target.value)}
          />
        </div>
      }
    >
      {filtered.length === 0 ? (
        <div style={{ padding: 40, textAlign: 'center', fontSize: 13, color: 'var(--text-muted)' }}>
          {students.length === 0 ? '该班级暂无学生' : '没有匹配的学生'}
        </div>
      ) : (
        <>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, minWidth: 680 }}>
              <thead>
                <tr style={{ background: 'var(--bg-secondary)' }}>
                  {[
                    { h: '学生', align: 'left' as const },
                    { h: '余额', align: 'right' as const },
                    { h: '临时积分', align: 'right' as const },
                    { h: '总可用', align: 'right' as const },
                    { h: '今日消耗', align: 'right' as const },
                    { h: '近 14 日消耗', align: 'right' as const },
                  ].map(({ h, align }) => (
                    <th key={h} style={{
                      padding: '10px 16px', textAlign: align, fontWeight: 600,
                      color: 'var(--text-secondary)', fontSize: 12,
                      borderBottom: '1px solid var(--border-default)', whiteSpace: 'nowrap',
                    }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((s) => (
                  <tr key={s.userId} className="admin-table-row" style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                    <td style={{ padding: '9px 16px', fontWeight: 600 }}>{s.username}</td>
                    <td style={{ padding: '9px 16px', textAlign: 'right', fontFamily: 'var(--font-mono)' }}>
                      {s.balance.toLocaleString()}
                    </td>
                    <td style={{ padding: '9px 16px', textAlign: 'right', fontFamily: 'var(--font-mono)', color: 'var(--accent)' }}>
                      {s.activeTempToken.toLocaleString()}
                    </td>
                    <td style={{ padding: '9px 16px', textAlign: 'right', fontFamily: 'var(--font-mono)', fontWeight: 700 }}>
                      {(s.balance + s.activeTempToken).toLocaleString()}
                    </td>
                    <td style={{ padding: '9px 16px', textAlign: 'right', fontFamily: 'var(--font-mono)', color: '#d97706' }}>
                      {s.todayConsumed.toLocaleString()}
                    </td>
                    <td style={{ padding: '9px 16px', textAlign: 'right', fontFamily: 'var(--font-mono)' }}>
                      {s.recentConsumed.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div style={{
            display: 'flex', alignItems: 'center', gap: 8, padding: '10px 16px',
            borderTop: '1px solid var(--border-subtle)',
          }}>
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              共 {filtered.length} 人
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginLeft: 'auto' }}>
              <button className="btn btn-ghost" disabled={safePage <= 1}
                onClick={() => setPage(p => Math.max(1, p - 1))}
                style={{ height: 26, padding: '0 6px', opacity: safePage <= 1 ? 0.4 : 1 }}>
                <ChevronLeft size={13} />
              </button>
              <span style={{ fontSize: 12, fontFamily: 'var(--font-mono)', minWidth: 52, textAlign: 'center' }}>
                {safePage} / {totalPages}
              </span>
              <button className="btn btn-ghost" disabled={safePage >= totalPages}
                onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                style={{ height: 26, padding: '0 6px', opacity: safePage >= totalPages ? 0.4 : 1 }}>
                <ChevronRight size={13} />
              </button>
            </div>
          </div>
        </>
      )}
    </SectionCard>
  )
}
