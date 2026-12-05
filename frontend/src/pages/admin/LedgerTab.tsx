import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { BookOpen, FileDown } from 'lucide-react'
import { api } from '../../api/client'
import { downloadCsv } from '../../lib/csv'
import { Spinner } from '../../components/motion'
import { EmptyState, SectionCard } from '../../components/ui/apple-ui'
import { AdminSelect } from './AdminSelect'
import type { ClassGroup, TransferRecord, TransferType } from './types'
import { TRANSFER_TYPE_LABELS, formatTime } from './types'

/* ============================ 资金流水 Tab ============================ */

const TYPE_COLORS: Record<TransferType, string> = {
  TRANSFER_OUT: '#60a5fa',
  RECYCLE_IN: '#f472b6',
  LESSON_DISPATCH: '#34d399',
  TEMP_TOKEN_OUT: '#fbbf24',
  TEMP_TOKEN_RECYCLE: '#a78bfa',
  REQUEST_GRANT: '#22d3ee',
  ADMIN_ADJUST: '#f59e0b',
}

export function LedgerTab() {
  const [typeFilter, setTypeFilter] = useState('')
  const [classFilter, setClassFilter] = useState('')

  const { data: classes } = useQuery({
    queryKey: ['admin-classes'],
    queryFn: () => api<ClassGroup[]>('/api/admin/classes'),
  })

  const { data: records, isLoading } = useQuery({
    queryKey: ['admin-transfers'],
    queryFn: () => api<TransferRecord[]>('/api/admin/transfers'),
  })

  const classNameOf = (classId: number | null) =>
    classId ? classes?.find(c => c.id === classId)?.name ?? `班级#${classId}` : '—'

  const filtered = (records || []).filter(r =>
    (!typeFilter || r.type === typeFilter) &&
    (!classFilter || String(r.classId) === classFilter)
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Filters */}
      <SectionCard padding={14}>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
          <label style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>筛选</label>
          <AdminSelect
            value={typeFilter}
            onChange={setTypeFilter}
            placeholder="全部类型..."
            style={{ width: 180 }}
            options={[
              { value: '', label: '全部类型' },
              ...Object.entries(TRANSFER_TYPE_LABELS).map(([k, v]) => ({ value: k, label: v })),
            ]}
          />
          <AdminSelect
            value={classFilter}
            onChange={setClassFilter}
            placeholder="全部班级..."
            style={{ width: 180 }}
            options={[
              { value: '', label: '全部班级' },
              ...(classes?.map(c => ({ value: String(c.id), label: c.name })) || []),
            ]}
          />
          <div style={{ marginLeft: 'auto', fontSize: 12.5, color: 'var(--text-muted)' }}>
            共 {filtered.length} 条记录
          </div>
          <button
            className="btn btn-secondary"
            style={{ height: 34, padding: '0 12px', gap: 6, fontSize: 12.5 }}
            disabled={filtered.length === 0}
            onClick={() =>
              downloadCsv(`资金流水-${new Date().toISOString().slice(0, 10)}.csv`, [
                ['时间', '类型', '班级', '金额', '说明'],
                ...filtered.map((r) => [
                  formatTime(r.createdAt),
                  TRANSFER_TYPE_LABELS[r.type],
                  classNameOf(r.classId),
                  r.amount,
                  r.note || '',
                ]),
              ])
            }
          >
            <FileDown size={14} />
            导出流水
          </button>
        </div>
      </SectionCard>

      {/* Ledger table */}
      <SectionCard title="资金流水" padding={0}>
        {isLoading ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: '60px 0', color: 'var(--text-muted)' }}>
            <Spinner />
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState icon={BookOpen} title="暂无流水记录" desc="划拨、课时发放、临时积分等操作都会记录在这里" />
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr className="admin-table-row" style={{ background: 'var(--bg-secondary)' }}>
                {[
                  { h: '时间', align: 'left' as const },
                  { h: '类型', align: 'left' as const },
                  { h: '班级', align: 'left' as const },
                  { h: '金额', align: 'right' as const },
                  { h: '说明', align: 'left' as const },
                ].map(({ h, align }) => (
                  <th key={h} style={{ padding: '12px 16px', textAlign: align, fontWeight: 600, color: 'var(--text-secondary)', fontSize: 12, borderBottom: '1px solid var(--border-default)' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => (
                <tr key={r.id} className="admin-table-row" style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                  <td style={{ padding: '12px 16px', fontSize: 12, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                    {formatTime(r.createdAt)}
                  </td>
                  <td style={{ padding: '12px 16px' }}>
                    <span style={{
                      display: 'inline-block', padding: '3px 10px', borderRadius: 9999,
                      fontSize: 11.5, fontWeight: 600,
                      background: `${TYPE_COLORS[r.type]}1f`,
                      color: TYPE_COLORS[r.type],
                    }}>
                      {TRANSFER_TYPE_LABELS[r.type]}
                    </span>
                  </td>
                  <td style={{ padding: '12px 16px' }}>{classNameOf(r.classId)}</td>
                  <td style={{ padding: '12px 16px', textAlign: 'right', fontFamily: 'var(--font-mono)', fontWeight: 700 }}>
                    {r.amount.toLocaleString()}
                  </td>
                  <td style={{ padding: '12px 16px', fontSize: 12.5, color: 'var(--text-secondary)' }}>{r.note || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </SectionCard>
    </div>
  )
}
