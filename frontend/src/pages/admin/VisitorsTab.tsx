import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Eye, Monitor, RefreshCw, Smartphone, Tablet } from 'lucide-react'
import { api } from '../../api/client'
import { Spinner } from '../../components/motion'
import { EmptyState, SectionCard } from '../../components/ui/apple-ui'
import { formatTime } from './types'

interface VisitItem {
  id: number
  visitorId: string
  page: string
  pageTitle?: string
  referrer?: string
  clientIp?: string
  deviceType?: string
  os?: string
  browser?: string
  screen?: string
  username?: string
  createdAt?: string
}

interface VisitorsResponse {
  summary: {
    todayPv: number
    todayUv: number
    rangePv: number
    rangeUv: number
    totalPv: number
    totalUv: number
    mobileCount: number
    tabletCount: number
    desktopCount: number
    botCount: number
  }
  topPages: Array<{ page: string; pv: number; uv: number }>
  daily: Array<{ date: string; pv: number; uv: number }>
  items: VisitItem[]
}

const RANGES: Array<{ days: number; label: string }> = [
  { days: 1, label: '今日' },
  { days: 7, label: '近 7 天' },
  { days: 30, label: '近 30 天' },
  { days: 0, label: '全部' },
]

function DeviceIcon({ type }: { type?: string }) {
  if (type === 'mobile') return <Smartphone size={13} />
  if (type === 'tablet') return <Tablet size={13} />
  return <Monitor size={13} />
}

function shortVisitorTag(vid: string): string {
  if (!vid) return '-'
  const clean = vid.replace(/^v_/, '').replace(/^anon-/, '')
  return clean.slice(0, 6).toUpperCase()
}

function formatReferrer(ref?: string): string {
  if (!ref) return '直接访问'
  try {
    const u = new URL(ref)
    if (u.host === window.location.host) return `站内 ${u.pathname}`
    return u.host + (u.pathname !== '/' ? u.pathname : '')
  } catch {
    return ref.slice(0, 40)
  }
}

export function VisitorsTab() {
  const [days, setDays] = useState(7)
  const [excludeBots, setExcludeBots] = useState(true)

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['admin-visitors', days, excludeBots],
    queryFn: () =>
      api<VisitorsResponse>(`/api/admin/visitors?days=${days}&excludeBots=${excludeBots}&limit=200`),
    refetchInterval: 30000,
  })

  const s = data?.summary
  const daily = data?.daily ?? []
  const maxDailyPv = Math.max(1, ...daily.map((d) => d.pv))
  const topPages = data?.topPages ?? []
  const maxPagePv = Math.max(1, ...topPages.map((p) => p.pv))
  const items = data?.items ?? []

  const totalDevices = (s?.mobileCount ?? 0) + (s?.tabletCount ?? 0) + (s?.desktopCount ?? 0)
  const mobilePct = totalDevices > 0 ? Math.round((((s?.mobileCount ?? 0) + (s?.tabletCount ?? 0)) / totalDevices) * 100) : 0

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* 筛选工具栏 */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
        <div style={{ display: 'inline-flex', gap: 4, padding: 3, borderRadius: 9999, background: 'rgba(0,0,0,0.055)' }}>
          {RANGES.map((r) => {
            const active = days === r.days
            return (
              <button
                key={r.days}
                type="button"
                onClick={() => setDays(r.days)}
                style={{
                  border: 'none',
                  borderRadius: 9999,
                  padding: '5px 14px',
                  fontSize: 12.5,
                  fontWeight: active ? 600 : 500,
                  background: active ? 'var(--bg-card)' : 'transparent',
                  color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                  boxShadow: active ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
                  cursor: 'pointer',
                }}
              >
                {r.label}
              </button>
            )
          })}
        </div>

        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 12 }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: 'var(--text-secondary)', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={excludeBots}
              onChange={(e) => setExcludeBots(e.target.checked)}
            />
            隐藏爬虫 / 探针{typeof s?.botCount === 'number' && s.botCount > 0 ? `（${s.botCount}）` : ''}
          </label>
          <button
            type="button"
            onClick={() => void refetch()}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '5px 12px',
              borderRadius: 9999,
              border: '1px solid var(--border-subtle)',
              background: 'var(--bg-card)',
              fontSize: 12,
              cursor: 'pointer',
              color: 'var(--text-primary)',
            }}
          >
            <RefreshCw size={12} className={isFetching ? 'animate-spin' : ''} />
            刷新
          </button>
        </div>
      </div>

      {/* KPI 卡片 */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12 }}>
        <SectionCard>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>今日独立访客 (UV)</div>
          <div style={{ fontSize: 26, fontWeight: 700, marginTop: 4 }}>{s?.todayUv ?? 0}</div>
          <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>今日浏览 {s?.todayPv ?? 0} PV</div>
        </SectionCard>
        <SectionCard>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{days === 0 ? '全部' : days === 1 ? '今日' : `近 ${days} 天`}访客 (UV)</div>
          <div style={{ fontSize: 26, fontWeight: 700, marginTop: 4 }}>{s?.rangeUv ?? 0}</div>
          <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>区间浏览 {s?.rangePv ?? 0} PV</div>
        </SectionCard>
        <SectionCard>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>累计独立访客 (UV)</div>
          <div style={{ fontSize: 26, fontWeight: 700, marginTop: 4 }}>{s?.totalUv ?? 0}</div>
          <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>累计浏览 {s?.totalPv ?? 0} PV</div>
        </SectionCard>
        <SectionCard>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>移动端占比</div>
          <div style={{ fontSize: 26, fontWeight: 700, marginTop: 4 }}>{mobilePct}%</div>
          <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>
            手机/平板 {(s?.mobileCount ?? 0) + (s?.tabletCount ?? 0)} · 桌面 {s?.desktopCount ?? 0}
          </div>
        </SectionCard>
      </div>

      {/* 每日趋势 & 热门页面 */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 12 }}>
        <SectionCard title="访问趋势 (PV)">
          {daily.length === 0 ? (
            <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>暂无数据</div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height: 110, paddingTop: 12 }}>
              {daily.map((d) => {
                const hPct = d.pv > 0 ? Math.max(8, Math.round((d.pv / maxDailyPv) * 100)) : 2
                return (
                  <div
                    key={d.date}
                    title={`${d.date}：${d.pv} PV / ${d.uv} UV`}
                    style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', height: '100%', justifyContent: 'flex-end', gap: 4 }}
                  >
                    <div
                      style={{
                        width: '100%',
                        maxWidth: 28,
                        height: `${hPct}%`,
                        borderRadius: '5px 5px 2px 2px',
                        background: d.pv > 0 ? 'rgba(0, 122, 255, 0.78)' : 'rgba(0,0,0,0.08)',
                        transition: 'height 220ms ease',
                      }}
                    />
                    <span style={{ fontSize: 10, color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>{d.date}</span>
                  </div>
                )
              })}
            </div>
          )}
        </SectionCard>

        <SectionCard title="热门页面">
          {topPages.length === 0 ? (
            <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>暂无数据</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {topPages.slice(0, 6).map((p) => (
                <div key={p.page} style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5 }}>
                    <span style={{ fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '70%' }}>
                      {p.page}
                    </span>
                    <span style={{ color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
                      {p.pv} PV · {p.uv} UV
                    </span>
                  </div>
                  <div style={{ height: 5, borderRadius: 9999, background: 'rgba(0,0,0,0.06)', overflow: 'hidden' }}>
                    <div
                      style={{
                        width: `${Math.max(4, Math.round((p.pv / maxPagePv) * 100))}%`,
                        height: '100%',
                        borderRadius: 9999,
                        background: 'rgba(0, 122, 255, 0.72)',
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </SectionCard>
      </div>

      {/* 访客明细表 */}
      <SectionCard title={`最近访问明细（${items.length} 条）`}>
        {isLoading ? (
          <div style={{ padding: 36, display: 'flex', justifyContent: 'center' }}>
            <Spinner />
          </div>
        ) : items.length === 0 ? (
          <EmptyState icon={Eye} title="暂无访客记录" desc="访客进入落地页 / 或平台任意页面后，都会实时记录在这里。" />
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
              <thead>
                <tr style={{ textAlign: 'left', color: 'var(--text-secondary)', borderBottom: '1px solid var(--border-subtle)' }}>
                  <th style={{ padding: '9px 8px', fontWeight: 500 }}>时间</th>
                  <th style={{ padding: '9px 8px', fontWeight: 500 }}>页面</th>
                  <th style={{ padding: '9px 8px', fontWeight: 500 }}>访客 / 账号</th>
                  <th style={{ padding: '9px 8px', fontWeight: 500 }}>IP</th>
                  <th style={{ padding: '9px 8px', fontWeight: 500 }}>设备 / 系统 / 浏览器</th>
                  <th style={{ padding: '9px 8px', fontWeight: 500 }}>屏幕</th>
                  <th style={{ padding: '9px 8px', fontWeight: 500 }}>来源</th>
                </tr>
              </thead>
              <tbody>
                {items.map((it) => (
                  <tr key={it.id} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                    <td style={{ padding: '10px 8px', whiteSpace: 'nowrap', color: 'var(--text-secondary)' }}>
                      {formatTime(it.createdAt)}
                    </td>
                    <td style={{ padding: '10px 8px', fontWeight: 600 }}>{it.page}</td>
                    <td style={{ padding: '10px 8px', whiteSpace: 'nowrap' }}>
                      {it.username ? (
                        <span style={{ padding: '2px 8px', borderRadius: 9999, background: 'rgba(52,199,89,0.14)', color: '#1b8a39', fontWeight: 600, fontSize: 11.5 }}>
                          {it.username}
                        </span>
                      ) : (
                        <span style={{ padding: '2px 8px', borderRadius: 9999, background: 'rgba(0,0,0,0.06)', color: 'var(--text-secondary)', fontSize: 11.5, fontFamily: 'monospace' }}>
                          #{shortVisitorTag(it.visitorId)}
                        </span>
                      )}
                    </td>
                    <td style={{ padding: '10px 8px', fontFamily: 'monospace', fontSize: 12, color: 'var(--text-secondary)' }}>
                      {it.clientIp || '-'}
                    </td>
                    <td style={{ padding: '10px 8px', whiteSpace: 'nowrap' }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                        <DeviceIcon type={it.deviceType} />
                        <span>{it.os || '-'} · {it.browser || '-'}</span>
                      </span>
                    </td>
                    <td style={{ padding: '10px 8px', whiteSpace: 'nowrap', color: 'var(--text-secondary)' }}>
                      {it.screen || '-'}
                    </td>
                    <td style={{ padding: '10px 8px', color: 'var(--text-secondary)', maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {formatReferrer(it.referrer)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>
    </div>
  )
}
