import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Users, Plus, ChevronRight,
} from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import { api } from '../../api/client'
import { Spinner } from '../../components/motion'
import { AppleModal, EmptyState, SectionCard } from '../../components/ui/apple-ui'
import { ClassDetailView } from './ClassDetailView'
import type { ClassGroup, ClassStudent } from './types'

/* ============================ 班级管理 Tab ============================ */

export function ClassesTab() {
  const queryClient = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()
  const classParam = searchParams.get('class')
  const activeClassId = classParam ? Number(classParam) : null
  const [createModal, setCreateModal] = useState(false)
  const [className, setClassName] = useState('')
  const [errorMsg, setErrorMsg] = useState('')

  const { data: classes, isLoading } = useQuery({
    queryKey: ['admin-classes'],
    queryFn: () => api<ClassGroup[]>('/api/admin/classes'),
  })

  const activeClass = classes?.find(c => c.id === activeClassId) || null

  const openClass = (id: number) => {
    setSearchParams({ tab: 'classes', class: String(id) })
  }

  const closeClass = () => {
    const next = new URLSearchParams(searchParams)
    next.delete('class')
    setSearchParams(next, { replace: true })
  }

  const createMutation = useMutation({
    mutationFn: (name: string) => api('/api/admin/classes', { method: 'POST', body: JSON.stringify({ name }) }),
    onSuccess: () => {
      setCreateModal(false)
      setClassName('')
      queryClient.invalidateQueries({ queryKey: ['admin-classes'] })
    },
    onError: (err: any) => setErrorMsg(err?.message || '创建失败'),
  })

  /* ---- 详情模式：进入班级详情（默认监控，可切换课时表/学生/资金） ---- */
  if (activeClass) {
    return (
      <ClassDetailView
        key={activeClass.id}
        classId={activeClass.id}
        classGroup={activeClass}
        onBack={closeClass}
      />
    )
  }

  /* ---- 列表模式 ---- */
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <SectionCard
        title="班级列表"
        extra={
          <button
            className="btn btn-primary"
            style={{ height: 34, padding: '0 14px', gap: 6 }}
            onClick={() => { setCreateModal(true); setClassName(''); setErrorMsg('') }}
          >
            <Plus size={14} />
            创建班级
          </button>
        }
      >
        {isLoading ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: '60px 0', color: 'var(--text-muted)' }}>
            <Spinner />
          </div>
        ) : !classes || classes.length === 0 ? (
          <EmptyState icon={Users} title="暂无班级" desc="点击右上角创建第一个班级" />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {classes.map((cls) => (
              <ClassCard key={cls.id} cls={cls} onClick={() => openClass(cls.id)} />
            ))}
          </div>
        )}
      </SectionCard>

      {/* Create modal */}
      <AnimatePresence>
        {createModal && (
          <AppleModal title="创建班级" icon={Plus} onClose={() => setCreateModal(false)} width={420}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <label style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)' }}>
                  班级名称<span style={{ color: 'var(--error)', marginLeft: 3 }}>*</span>
                </label>
                <input
                  type="text"
                  value={className}
                  onChange={(e) => setClassName(e.target.value)}
                  placeholder="例如：2024级1班"
                  style={{
                    height: 40, padding: '0 12px', fontSize: 14,
                    border: '1px solid var(--border-strong)', borderRadius: 10,
                    background: 'var(--bg-card)', color: 'var(--text-primary)', outline: 'none',
                  }}
                />
              </div>
              {errorMsg && <div style={{ fontSize: 12.5, color: 'var(--error)' }}>{errorMsg}</div>}
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                <button className="btn btn-secondary" style={{ height: 38, padding: '0 18px' }} onClick={() => setCreateModal(false)}>取消</button>
                <button
                  className="btn btn-primary" style={{ height: 38, padding: '0 18px' }}
                  disabled={createMutation.isPending || !className.trim()}
                  onClick={() => createMutation.mutate(className.trim())}
                >
                  {createMutation.isPending ? '创建中...' : '创建'}
                </button>
              </div>
            </div>
          </AppleModal>
        )}
      </AnimatePresence>
    </div>
  )
}

/* ============================ Class Card（可点击入口） ============================ */

function ClassCard({ cls, onClick }: { cls: ClassGroup; onClick: () => void }) {
  const { data: students } = useQuery({
    queryKey: ['admin-class-students', cls.id],
    queryFn: () => api<ClassStudent[]>(`/api/admin/classes/${cls.id}/students`),
  })

  return (
    <button
      className="admin-stat-card"
      onClick={onClick}
      style={{
        display: 'flex', alignItems: 'center', gap: 12, width: '100%',
        padding: 16, cursor: 'pointer', flexWrap: 'wrap',
        textAlign: 'left',
      }}
    >
      <div style={{
        width: 40, height: 40, borderRadius: 12,
        background: 'var(--accent-light)', display: 'flex',
        alignItems: 'center', justifyContent: 'center', flexShrink: 0,
      }}>
        <Users size={18} color="var(--accent)" />
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 15, fontWeight: 700 }}>{cls.name}</div>
        <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
          {students?.length || 0} 名学生 | 班级余额：<strong style={{ fontFamily: 'var(--font-mono)' }}>{cls.tokenBalance.toLocaleString()}</strong> 积分
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 4, color: 'var(--text-muted)', fontSize: 12.5 }}>
        进入详情
        <ChevronRight size={15} />
      </div>
    </button>
  )
}