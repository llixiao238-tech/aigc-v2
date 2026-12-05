import { useQuery } from '@tanstack/react-query'
import { LayoutGrid, Users, Coins, TrendingUp, BookOpen, ChevronRight } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { api } from '../../api/client'
import { Spinner } from '../../components/motion'
import { EmptyState, SectionCard } from '../../components/ui/apple-ui'
import type { ClassGroup, TransferRecord, UserAccount, TransferType } from './types'
import { TRANSFER_TYPE_LABELS, formatTime } from './types'

/* ============================ Dashboard Tab ============================ */

export function DashboardTab({ basePath }: { basePath: string }) {
  const navigate = useNavigate()

  const { data: classes, isLoading } = useQuery({
    queryKey: ['admin-classes'],
    queryFn: () => api<ClassGroup[]>('/api/admin/classes'),
  })

  // 教师只统计自己班级的学生，平台管理员统计全部
  const { data: allStudents } = useQuery({
    queryKey: ['admin-my-students'],
    queryFn: () => api<UserAccount[]>('/api/admin/students/mine'),
  })

  const { data: transfers } = useQuery({
    queryKey: ['admin-transfers'],
    queryFn: () => api<TransferRecord[]>('/api/admin/transfers'),
  })

  const totalClassBalance = (classes || []).reduce((s, c) => s + (c.tokenBalance || 0), 0)
  const totalStudentBalance = (allStudents || []).reduce((s, u) => s + (u.tokenBalance || 0), 0)

  const recentTransfers = (transfers || []).slice(0, 8)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {isLoading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '60px 0', color: 'var(--text-muted)' }}>
          <Spinner />
        </div>
      ) : (
        <>
          {/* Overview cards */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 14 }}>
            <div className="admin-stat-card">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--text-muted)', fontWeight: 600, marginBottom: 8 }}>
                <LayoutGrid size={13} /> 班级数
              </div>
              <div style={{ fontSize: 28, fontWeight: 700, fontFamily: 'var(--font-mono)' }}>{classes?.length || 0}</div>
            </div>
            <div className="admin-stat-card">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--text-muted)', fontWeight: 600, marginBottom: 8 }}>
                <Users size={13} /> 学生总数
              </div>
              <div style={{ fontSize: 28, fontWeight: 700, fontFamily: 'var(--font-mono)' }}>{allStudents?.length || 0}</div>
            </div>
            <div className="admin-stat-card">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--text-muted)', fontWeight: 600, marginBottom: 8 }}>
                <Coins size={13} /> 班级总余额
              </div>
              <div style={{ fontSize: 28, fontWeight: 700, fontFamily: 'var(--font-mono)' }}>{totalClassBalance.toLocaleString()}</div>
            </div>
            <div className="admin-stat-card">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--text-muted)', fontWeight: 600, marginBottom: 8 }}>
                <TrendingUp size={13} /> 学生总余额
              </div>
              <div style={{ fontSize: 28, fontWeight: 700, fontFamily: 'var(--font-mono)' }}>{totalStudentBalance.toLocaleString()}</div>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))', gap: 14 }}>
            {/* Class list quick view */}
            <SectionCard title="班级概览">
              {!classes || classes.length === 0 ? (
                <EmptyState icon={LayoutGrid} title="暂无班级" desc="先到「班级管理」创建班级" />
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {classes.map((c) => (
                    <div key={c.id} style={{
                      display: 'flex', alignItems: 'center', gap: 10,
                      padding: '10px 12px', borderRadius: 10,
                      border: '1px solid var(--border-subtle)', background: 'var(--bg-card)',
                    }}>
                      <Users size={15} color="var(--accent)" style={{ flexShrink: 0 }} />
                      <div style={{ flex: 1, fontSize: 14, fontWeight: 600 }}>{c.name}</div>
                      <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', fontFamily: 'var(--font-mono)' }}>
                        {c.tokenBalance.toLocaleString()} 积分
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>

            {/* Recent transfers */}
            <SectionCard
              title="最近资金流水"
              extra={
                <button className="btn btn-ghost" style={{ height: 28, fontSize: 12, gap: 4 }} onClick={() => navigate(`${basePath}?tab=ledger`)}>
                  全部流水 <ChevronRight size={12} />
                </button>
              }
            >
              {!recentTransfers || recentTransfers.length === 0 ? (
                <EmptyState icon={BookOpen} title="暂无流水" desc="划拨、课时发放等操作会记录在这里" />
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {recentTransfers.map((t) => (
                    <div key={t.id} style={{
                      display: 'flex', alignItems: 'center', gap: 10,
                      padding: '10px 12px', borderRadius: 10,
                      border: '1px solid var(--border-subtle)', background: 'var(--bg-card)',
                    }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 600 }}>
                          {TRANSFER_TYPE_LABELS[t.type as TransferType] ?? t.type}
                          <span style={{ fontSize: 12, fontWeight: 400, color: 'var(--text-muted)', marginLeft: 8 }}>
                            {formatTime(t.createdAt)}
                          </span>
                        </div>
                        {t.note && (
                          <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {t.note}
                          </div>
                        )}
                      </div>
                      <div style={{ fontSize: 13, fontWeight: 700, fontFamily: 'var(--font-mono)', whiteSpace: 'nowrap' }}>
                        {t.amount.toLocaleString()}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>
          </div>
        </>
      )}
    </div>
  )
}
