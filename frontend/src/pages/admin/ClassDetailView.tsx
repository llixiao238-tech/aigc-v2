import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeft, Users, Send, Undo2, Pencil, Trash2, UserPlus, UserMinus,
  Activity, BookOpen, GraduationCap, Wallet, Upload, FileDown, ClipboardList,
} from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { api } from '../../api/client'
import { useAuth } from '../../stores/auth'
import { parseCsv, downloadCsv } from '../../lib/csv'
import { Spinner } from '../../components/motion'
import { AppleModal, EmptyState, SectionCard } from '../../components/ui/apple-ui'
import { AdminSelect } from './AdminSelect'
import { MonitorPanel } from './MonitorTab'
import { LessonsPanel } from './LessonsTab'
import { CoursesPanel } from './CoursesTab'
import { AssignmentsPanel } from './AssignmentsTab'
import type { ClassGroup, ClassStudent, Course, UserAccount } from './types'

/* ============================ 班级详情视图 ============================ */

type DetailView = 'monitor' | 'courses' | 'assignments' | 'students' | 'funds'

const VIEWS: { key: DetailView; label: string; icon: React.ReactNode }[] = [
  { key: 'monitor', label: '监控', icon: <Activity size={13} /> },
  { key: 'courses', label: '课程', icon: <BookOpen size={13} /> },
  { key: 'assignments', label: '作业', icon: <ClipboardList size={13} /> },
  { key: 'students', label: '学生管理', icon: <GraduationCap size={13} /> },
  { key: 'funds', label: '资金', icon: <Wallet size={13} /> },
]

export function ClassDetailView({ classId, classGroup, onBack }: {
  classId: number
  classGroup: ClassGroup
  onBack: () => void
}) {
  const queryClient = useQueryClient()
  const [view, setView] = useState<DetailView>('monitor')
  const [selectedCourse, setSelectedCourse] = useState<Course | null>(null)

  /* ---- 资金/改名/删除相关状态 ---- */
  const [transferModal, setTransferModal] = useState(false)
  const [transferAmount, setTransferAmount] = useState('')
  const [recycleModal, setRecycleModal] = useState(false)
  const [recycleAmount, setRecycleAmount] = useState('')
  const [renameModal, setRenameModal] = useState(false)
  const [renameName, setRenameName] = useState('')
  const [deleteModal, setDeleteModal] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')

  const { data: allStudents } = useQuery({
    queryKey: ['admin-all-students'],
    queryFn: () => api<UserAccount[]>('/api/admin/students/all'),
  })

  const renameMutation = useMutation({
    mutationFn: ({ classId: id, name }: { classId: number; name: string }) =>
      api(`/api/admin/classes/${id}`, { method: 'PUT', body: JSON.stringify({ name }) }),
    onSuccess: () => {
      setRenameModal(false)
      queryClient.invalidateQueries({ queryKey: ['admin-classes'] })
    },
    onError: (err: any) => setErrorMsg(err?.message || '改名失败'),
  })

  const transferMutation = useMutation({
    mutationFn: ({ classId: id, amount }: { classId: number; amount: number }) =>
      api(`/api/admin/classes/${id}/transfer`, { method: 'POST', body: JSON.stringify({ amount }) }),
    onSuccess: () => {
      setTransferModal(false)
      setTransferAmount('')
      queryClient.invalidateQueries({ queryKey: ['admin-classes'] })
    },
    onError: (err: any) => setErrorMsg(err?.message || '划拨失败'),
  })

  const recycleMutation = useMutation({
    mutationFn: ({ classId: id, amount }: { classId: number; amount: number }) =>
      api(`/api/admin/classes/${id}/recycle`, { method: 'POST', body: JSON.stringify({ amount }) }),
    onSuccess: () => {
      setRecycleModal(false)
      setRecycleAmount('')
      queryClient.invalidateQueries({ queryKey: ['admin-classes'] })
    },
    onError: (err: any) => setErrorMsg(err?.message || '回收失败'),
  })

  const deleteMutation = useMutation({
    mutationFn: (id: number) => api(`/api/admin/classes/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setDeleteModal(false)
      queryClient.invalidateQueries({ queryKey: ['admin-classes'] })
      onBack()
    },
    onError: (err: any) => setErrorMsg(err?.message || '删除失败'),
  })

  const addStudentMutation = useMutation({
    mutationFn: ({ classId: id, studentId }: { classId: number; studentId: number }) =>
      api(`/api/admin/classes/${id}/students`, { method: 'POST', body: JSON.stringify({ studentId }) }),
    onError: (err: any) => setErrorMsg(err?.message || '添加失败'),
  })

  const removeStudentMutation = useMutation({
    mutationFn: ({ classId: id, studentId, recycleBalance }: { classId: number; studentId: number; recycleBalance: boolean }) =>
      api(`/api/admin/classes/${id}/students/${studentId}?recycleBalance=${recycleBalance ? 'true' : 'false'}`, {
        method: 'DELETE',
      }),
  })

  // TCH-05：教师给单个学生加减分
  const adjustStudentMutation = useMutation({
    mutationFn: ({ studentId, amount, mode, note }: { studentId: number; amount: number; mode: string; note: string }) =>
      api(`/api/admin/students/${studentId}/tokens`, {
        method: 'POST',
        body: JSON.stringify({ amount, mode, note }),
      }),
    onError: (err: any) => setErrorMsg(err?.message || '积分调整失败'),
  })

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
        <button
          className="btn btn-ghost"
          style={{ height: 34, padding: '0 12px', gap: 6, fontSize: 13 }}
          onClick={onBack}
        >
          <ArrowLeft size={15} />
          返回
        </button>
        <div style={{
          width: 40, height: 40, borderRadius: 12,
          background: 'var(--accent-light)', display: 'flex',
          alignItems: 'center', justifyContent: 'center', flexShrink: 0,
        }}>
          <Users size={18} color="var(--accent)" />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 17, fontWeight: 700 }}>{classGroup.name}</div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
            班级余额：<strong style={{ fontFamily: 'var(--font-mono)' }}>{classGroup.tokenBalance.toLocaleString()}</strong> 积分
          </div>
        </div>

        {/* Sub-view segmented control */}
        <div
          style={{
            display: 'flex', gap: 2, padding: 3,
            background: 'rgba(0,0,0,0.055)', borderRadius: 9999,
            position: 'relative', flexWrap: 'wrap',
          }}
        >
          {VIEWS.map((v) => {
            const active = view === v.key
            return (
              <button
                key={v.key}
                onClick={() => { setView(v.key); if (v.key === 'courses') setSelectedCourse(null) }}
                style={{
                  position: 'relative', border: 'none', background: 'transparent',
                  padding: '6px 14px', borderRadius: 9999, fontSize: 13,
                  fontWeight: active ? 600 : 500,
                  color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                  cursor: 'pointer', whiteSpace: 'nowrap', zIndex: 1,
                  display: 'flex', alignItems: 'center', gap: 6,
                  transition: 'color 180ms ease',
                }}
              >
                {active && (
                  <motion.span
                    layoutId="class-detail-view-seg"
                    transition={{ type: 'spring', damping: 32, stiffness: 420, mass: 0.9 }}
                    style={{
                      position: 'absolute', inset: 0,
                      background: 'var(--bg-card)', borderRadius: 9999,
                      boxShadow: '0 1px 3px rgba(0,0,0,0.12), 0 0 0 0.5px rgba(0,0,0,0.04)',
                      zIndex: -1,
                    }}
                  />
                )}
                {v.icon}
                {v.label}
              </button>
            )
          })}
        </div>
      </div>

      {/* View content */}
      <AnimatePresence mode="wait">
        <motion.div
          key={view}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
        >
          {view === 'monitor' && <MonitorPanel classId={classId} />}
          {view === 'courses' && (
            selectedCourse
              ? <LessonsPanel course={selectedCourse} classGroup={classGroup} onBack={() => setSelectedCourse(null)} />
              : <CoursesPanel classGroup={classGroup} onOpenCourse={setSelectedCourse} />
          )}
          {view === 'assignments' && <AssignmentsPanel classGroup={classGroup} />}
          {view === 'students' && (
            <SectionCard title="学生管理" padding={16} extra={
              <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>规则：一生一班</span>
            }>
              <StudentManager
                classGroup={classGroup}
                allStudents={allStudents || []}
                addStudentMutation={addStudentMutation}
                removeStudentMutation={removeStudentMutation}
                adjustStudentMutation={adjustStudentMutation}
                onError={(msg) => setErrorMsg(msg)}
                errorMsg={errorMsg}
              />
            </SectionCard>
          )}
          {view === 'funds' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <SectionCard title="班级资金" padding={16}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 14 }}>
                  <div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 600, marginBottom: 6 }}>班级余额</div>
                    <div style={{ fontSize: 30, fontWeight: 700, fontFamily: 'var(--font-mono)' }}>
                      {classGroup.tokenBalance.toLocaleString()}
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 4 }}>积分</div>
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button className="btn btn-primary" style={{ height: 34, padding: '0 14px', gap: 6, fontSize: 13 }} onClick={() => { setTransferModal(true); setTransferAmount(''); setErrorMsg('') }}>
                      <Send size={14} /> 划拨积分
                    </button>
                    <button className="btn btn-secondary" style={{ height: 34, padding: '0 14px', gap: 6, fontSize: 13 }} onClick={() => { setRecycleModal(true); setRecycleAmount(''); setErrorMsg('') }}>
                      <Undo2 size={14} /> 回收
                    </button>
                    <button className="btn btn-ghost" style={{ height: 34, padding: '0 12px', gap: 6, fontSize: 13 }} onClick={() => { setRenameModal(true); setRenameName(classGroup.name); setErrorMsg('') }}>
                      <Pencil size={13} /> 改名
                    </button>
                    <button className="btn btn-ghost" style={{ height: 34, padding: '0 12px', gap: 6, fontSize: 13, color: 'var(--error)' }} onClick={() => { setDeleteModal(true); setErrorMsg('') }}>
                      <Trash2 size={13} /> 删除
                    </button>
                  </div>
                </div>
              </SectionCard>
            </div>
          )}
        </motion.div>
      </AnimatePresence>

      {/* Rename modal */}
      <AnimatePresence>
        {renameModal && (
          <AppleModal title="班级改名" icon={Pencil} onClose={() => setRenameModal(false)} width={420}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <input
                type="text"
                value={renameName}
                onChange={(e) => setRenameName(e.target.value)}
                placeholder="新的班级名称"
                style={{
                  height: 40, padding: '0 12px', fontSize: 14,
                  border: '1px solid var(--border-strong)', borderRadius: 10,
                  background: 'var(--bg-card)', color: 'var(--text-primary)', outline: 'none',
                }}
              />
              {errorMsg && <div style={{ fontSize: 12.5, color: 'var(--error)' }}>{errorMsg}</div>}
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                <button className="btn btn-secondary" style={{ height: 38, padding: '0 18px' }} onClick={() => setRenameModal(false)}>取消</button>
                <button
                  className="btn btn-primary" style={{ height: 38, padding: '0 18px' }}
                  disabled={renameMutation.isPending || !renameName.trim()}
                  onClick={() => renameMutation.mutate({ classId, name: renameName.trim() })}
                >
                  保存
                </button>
              </div>
            </div>
          </AppleModal>
        )}
      </AnimatePresence>

      {/* Transfer modal */}
      <AnimatePresence>
        {transferModal && (
          <AppleModal title={`划拨积分 · ${classGroup.name}`} icon={Send} onClose={() => setTransferModal(false)} width={420}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                当前班级余额：<strong style={{ fontFamily: 'var(--font-mono)' }}>{classGroup.tokenBalance.toLocaleString()}</strong> 积分
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <label style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)' }}>
                  划拨数量<span style={{ color: 'var(--error)', marginLeft: 3 }}>*</span>
                </label>
                <input
                  type="number"
                  value={transferAmount}
                  onChange={(e) => setTransferAmount(e.target.value)}
                  placeholder="从你的余额划拨到班级"
                  min={1}
                  style={{
                    height: 40, padding: '0 12px', fontSize: 14,
                    border: '1px solid var(--border-strong)', borderRadius: 10,
                    background: 'var(--bg-card)', color: 'var(--text-primary)', outline: 'none',
                    fontFamily: 'var(--font-mono)',
                  }}
                />
              </div>
              {errorMsg && <div style={{ fontSize: 12.5, color: 'var(--error)' }}>{errorMsg}</div>}
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                <button className="btn btn-secondary" style={{ height: 38, padding: '0 18px' }} onClick={() => setTransferModal(false)}>取消</button>
                <button
                  className="btn btn-primary" style={{ height: 38, padding: '0 18px', gap: 6 }}
                  disabled={transferMutation.isPending || !transferAmount}
                  onClick={() => {
                    const amt = Number(transferAmount)
                    if (isNaN(amt) || amt <= 0) { setErrorMsg('请输入有效数量'); return }
                    transferMutation.mutate({ classId, amount: amt })
                  }}
                >
                  <Send size={14} />
                  {transferMutation.isPending ? '划拨中...' : '确认划拨'}
                </button>
              </div>
            </div>
          </AppleModal>
        )}
      </AnimatePresence>

      {/* Recycle modal */}
      <AnimatePresence>
        {recycleModal && (
          <AppleModal title={`回收积分 · ${classGroup.name}`} icon={Undo2} onClose={() => setRecycleModal(false)} width={420}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                当前班级余额：<strong style={{ fontFamily: 'var(--font-mono)' }}>{classGroup.tokenBalance.toLocaleString()}</strong> 积分
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <label style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)' }}>
                  回收数量<span style={{ color: 'var(--error)', marginLeft: 3 }}>*</span>
                </label>
                <input
                  type="number"
                  value={recycleAmount}
                  onChange={(e) => setRecycleAmount(e.target.value)}
                  placeholder="回到你的账户余额"
                  min={1}
                  style={{
                    height: 40, padding: '0 12px', fontSize: 14,
                    border: '1px solid var(--border-strong)', borderRadius: 10,
                    background: 'var(--bg-card)', color: 'var(--text-primary)', outline: 'none',
                    fontFamily: 'var(--font-mono)',
                  }}
                />
              </div>
              <button
                className="btn btn-ghost" style={{ height: 32, alignSelf: 'flex-start', fontSize: 12.5 }}
                onClick={() => setRecycleAmount(String(classGroup.tokenBalance))}
              >
                全部回收
              </button>
              {errorMsg && <div style={{ fontSize: 12.5, color: 'var(--error)' }}>{errorMsg}</div>}
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                <button className="btn btn-secondary" style={{ height: 38, padding: '0 18px' }} onClick={() => setRecycleModal(false)}>取消</button>
                <button
                  className="btn btn-primary" style={{ height: 38, padding: '0 18px', gap: 6 }}
                  disabled={recycleMutation.isPending || !recycleAmount}
                  onClick={() => {
                    const amt = Number(recycleAmount)
                    if (isNaN(amt) || amt <= 0) { setErrorMsg('请输入有效数量'); return }
                    recycleMutation.mutate({ classId, amount: amt })
                  }}
                >
                  <Undo2 size={14} />
                  {recycleMutation.isPending ? '回收中...' : '确认回收'}
                </button>
              </div>
            </div>
          </AppleModal>
        )}
      </AnimatePresence>

      {/* Delete confirm modal */}
      <AnimatePresence>
        {deleteModal && (
          <AppleModal title="删除班级" icon={Trash2} onClose={() => setDeleteModal(false)} width={420}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ fontSize: 13.5, color: 'var(--text-secondary)', lineHeight: 1.7 }}>
                确认删除班级 <strong style={{ color: 'var(--text-primary)' }}>{classGroup.name}</strong>？
                <br />· 班级必须先移出全部学生才能删除
                <br />· 剩余余额将自动回收至你的账户
              </div>
              {errorMsg && <div style={{ fontSize: 12.5, color: 'var(--error)' }}>{errorMsg}</div>}
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                <button className="btn btn-secondary" style={{ height: 38, padding: '0 18px' }} onClick={() => setDeleteModal(false)}>取消</button>
                <button
                  className="btn btn-primary" style={{ height: 38, padding: '0 18px', gap: 6, background: 'var(--error)' }}
                  disabled={deleteMutation.isPending}
                  onClick={() => deleteMutation.mutate(classId)}
                >
                  <Trash2 size={14} />
                  {deleteMutation.isPending ? '删除中...' : '确认删除'}
                </button>
              </div>
            </div>
          </AppleModal>
        )}
      </AnimatePresence>
    </div>
  )
}

/* ============================ Student Manager ============================ */

function StudentManager({ classGroup, allStudents, addStudentMutation, removeStudentMutation, adjustStudentMutation, onError, errorMsg }: {
  classGroup: ClassGroup
  allStudents: UserAccount[]
  addStudentMutation: any
  removeStudentMutation: any
  adjustStudentMutation: any
  onError: (msg: string) => void
  errorMsg: string
}) {
  const queryClient = useQueryClient()
  const { role } = useAuth()
  const [addStudentId, setAddStudentId] = useState('')
  // TCH-03：可选学生搜索
  const [studentSearch, setStudentSearch] = useState('')
  // TCH-04：移除二次确认（含是否回收余额）
  const [removeTarget, setRemoveTarget] = useState<{ studentId: number; studentName: string } | null>(null)
  const [recycleOnRemove, setRecycleOnRemove] = useState(false)
  // TCH-05：单个学生加减分
  const [balanceTarget, setBalanceTarget] = useState<{ studentId: number; studentName: string } | null>(null)
  const [balanceAmount, setBalanceAmount] = useState('')
  const [balanceMode, setBalanceMode] = useState<'ADD' | 'SUBTRACT'>('ADD')
  const [balanceNote, setBalanceNote] = useState('')
  const [importOpen, setImportOpen] = useState(false)
  const [importText, setImportText] = useState('')
  const [importing, setImporting] = useState(false)
  const [importLog, setImportLog] = useState<{ ok: number; failed: string[] } | null>(null)
  const classId = classGroup.id

  const { data: students, isLoading } = useQuery({
    queryKey: ['admin-class-students', classId],
    queryFn: () => api<ClassStudent[]>(`/api/admin/classes/${classId}/students`),
  })

  const availableStudents = allStudents.filter(s => {
    if (s.role !== 'STUDENT') return false
    if (students?.some(cs => cs.studentId === s.id)) return false
    const keyword = studentSearch.trim().toLowerCase()
    if (!keyword) return true
    return s.username.toLowerCase().includes(keyword) || String(s.id).includes(keyword)
  })

  const handleAdd = () => {
    const sid = Number(addStudentId)
    if (isNaN(sid)) return
    onError('')
    addStudentMutation.mutate({ classId, studentId: sid }, {
      onSuccess: () => {
        setAddStudentId('')
        queryClient.invalidateQueries({ queryKey: ['admin-class-students', classId] })
      },
      onError: (err: any) => onError(err?.message || '添加失败'),
    })
  }

  const handleRemove = () => {
    if (!removeTarget) return
    removeStudentMutation.mutate(
      { classId, studentId: removeTarget.studentId, recycleBalance: recycleOnRemove },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: ['admin-class-students', classId] })
          queryClient.invalidateQueries({ queryKey: ['admin-class', classId] })
          setRemoveTarget(null)
          setRecycleOnRemove(false)
        },
        onError: (err: any) => onError(err?.message || '移除失败'),
      },
    )
  }

  const handleAdjustBalance = () => {
    if (!balanceTarget) return
    const amount = Number(balanceAmount)
    if (!Number.isFinite(amount) || amount <= 0) {
      onError('请输入大于 0 的积分数量')
      return
    }
    onError('')
    adjustStudentMutation.mutate(
      { studentId: balanceTarget.studentId, amount, mode: balanceMode, note: balanceNote },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: ['admin-class-stats', classId] })
          queryClient.invalidateQueries({ queryKey: ['admin-class', classId] })
          setBalanceTarget(null)
          setBalanceAmount('')
          setBalanceNote('')
          setBalanceMode('ADD')
        },
      },
    )
  }

  const handleImport = async () => {
    const rows = parseCsv(importText)
    if (rows.length === 0) return
    setImporting(true)
    setImportLog(null)
    const failed: string[] = []
    let ok = 0
    let knownStudents: UserAccount[] = allStudents
    for (const row of rows) {
      const username = (row[0] || '').trim()
      if (!username || username.startsWith('#')) continue
      const password = (row[1] || '').trim()
      const initialBalance = Number(row[2] || 0)
      try {
        let student = knownStudents.find((s) => s.username === username)
        if (!student) {
          if (role !== 'ADMIN') {
            throw new Error('账号不存在，请先由管理员开通')
          }
          student = await api<UserAccount>('/api/admin/users', {
            method: 'POST',
            body: JSON.stringify({
              username,
              password: password || 'Aicg@123456',
              role: 'STUDENT',
              tokenBalance: Number.isFinite(initialBalance) ? initialBalance : 0,
            }),
          })
          knownStudents = [...knownStudents, student]
        }
        await api(`/api/admin/classes/${classId}/students`, {
          method: 'POST',
          body: JSON.stringify({ studentId: student.id }),
        })
        ok++
      } catch (err: any) {
        failed.push(`${username}：${err?.message || '导入失败'}`)
      }
    }
    setImporting(false)
    setImportLog({ ok, failed })
    queryClient.invalidateQueries({ queryKey: ['admin-class-students', classId] })
  }

  const handleExport = () => {
    const rows: (string | number)[][] = [
      ['用户名', '学号ID'],
      ...(students || []).map((s) => [s.studentName, s.studentId] as (string | number)[]),
    ]
    downloadCsv(`${classGroup.name}-学生名单.csv`, rows)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
        规则：一生一班 —— 每名学生同一时间只能属于一个班级
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button
          className="btn btn-secondary"
          style={{ height: 34, padding: '0 12px', gap: 6, fontSize: 12.5 }}
          onClick={() => {
            setImportOpen(true)
            setImportLog(null)
          }}
        >
          <Upload size={14} />
          批量导入学生
        </button>
        <button
          className="btn btn-secondary"
          style={{ height: 34, padding: '0 12px', gap: 6, fontSize: 12.5 }}
          onClick={handleExport}
          disabled={!students || students.length === 0}
        >
          <FileDown size={14} />
          导出名单
        </button>
      </div>
      {/* Add student */}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <input
          className="input"
          style={{ width: 180, height: 38 }}
          placeholder="搜索学生姓名/ID"
          value={studentSearch}
          onChange={(e) => setStudentSearch(e.target.value)}
        />
        <AdminSelect
          value={addStudentId}
          onChange={setAddStudentId}
          placeholder="选择学生账号..."
          style={{ flex: 1 }}
          options={availableStudents.map(s => ({ value: String(s.id), label: `${s.username} (ID: ${s.id})` }))}
        />
        <button
          className="btn btn-primary" style={{ height: 38, padding: '0 14px', gap: 5, fontSize: 12.5, whiteSpace: 'nowrap' }}
          disabled={!addStudentId || addStudentMutation.isPending}
          onClick={handleAdd}
        >
          <UserPlus size={14} />
          添加
        </button>
      </div>
      {errorMsg && <div style={{ fontSize: 12.5, color: 'var(--error)' }}>{errorMsg}</div>}

      {/* Student list */}
      {isLoading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '30px 0', color: 'var(--text-muted)' }}>
          <Spinner />
        </div>
      ) : !students || students.length === 0 ? (
        <EmptyState icon={Users} title="暂无学生" desc="在上方选择学生账号添加" />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {students.map((s) => (
            <div key={s.id} style={{
              display: 'flex', alignItems: 'center', gap: 10,
              padding: '10px 12px', borderRadius: 10,
              border: '1px solid var(--border-subtle)', background: 'var(--bg-card)',
            }}>
              <div style={{ flex: 1, fontSize: 14, fontWeight: 600 }}>{s.studentName}</div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>ID: {s.studentId}</div>
              <button
                className="btn btn-ghost"
                style={{ height: 30, fontSize: 12.5, gap: 4 }}
                onClick={() => {
                  setBalanceTarget({ studentId: s.studentId, studentName: s.studentName })
                  setBalanceAmount('')
                  setBalanceNote('')
                  setBalanceMode('ADD')
                }}
              >
                <Wallet size={13} />
                加减分
              </button>
              <button
                className="btn btn-ghost"
                style={{ height: 30, color: 'var(--error)', fontSize: 12.5, gap: 4 }}
                onClick={() => {
                  setRecycleOnRemove(false)
                  setRemoveTarget({ studentId: s.studentId, studentName: s.studentName })
                }}
              >
                <UserMinus size={13} />
                移除
              </button>
            </div>
          ))}
        </div>
      )}

      {/* TCH-04：移除学生二次确认 */}
      <AnimatePresence>
        {removeTarget && (
          <AppleModal title="移除学生" icon={UserMinus} onClose={() => setRemoveTarget(null)} width={460}>
            <div style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.7 }}>
              确认把
              <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}> {removeTarget.studentName} </span>
              移出班级「{classGroup.name}」？学生账号本身会保留。
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={recycleOnRemove}
                onChange={(e) => setRecycleOnRemove(e.target.checked)}
              />
              同时回收该学生剩余积分到班级余额
            </label>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button className="btn btn-secondary" onClick={() => setRemoveTarget(null)}>
                取消
              </button>
              <button
                className="btn btn-danger"
                disabled={removeStudentMutation.isPending}
                onClick={handleRemove}
              >
                {removeStudentMutation.isPending ? '移除中…' : '确认移除'}
              </button>
            </div>
          </AppleModal>
        )}
      </AnimatePresence>

      {/* TCH-05：单个学生加减分 */}
      <AnimatePresence>
        {balanceTarget && (
          <AppleModal title="调整学生积分" icon={Wallet} onClose={() => setBalanceTarget(null)} width={460}>
            <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
              学生：<span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{balanceTarget.studentName}</span>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              {(['ADD', 'SUBTRACT'] as const).map((m) => (
                <button
                  key={m}
                  className={`btn ${balanceMode === m ? 'btn-primary' : 'btn-secondary'}`}
                  style={{ flex: 1, height: 34, fontSize: 13 }}
                  onClick={() => setBalanceMode(m)}
                >
                  {m === 'ADD' ? '增加积分' : '扣减积分'}
                </button>
              ))}
            </div>
            <input
              className="input"
              type="number"
              min={1}
              placeholder="积分数量"
              value={balanceAmount}
              onChange={(e) => setBalanceAmount(e.target.value)}
            />
            <input
              className="input"
              placeholder="备注（选填，如：补发课时积分）"
              value={balanceNote}
              onChange={(e) => setBalanceNote(e.target.value)}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button className="btn btn-secondary" onClick={() => setBalanceTarget(null)}>
                取消
              </button>
              <button
                className="btn btn-primary"
                disabled={adjustStudentMutation.isPending || !balanceAmount}
                onClick={handleAdjustBalance}
              >
                {adjustStudentMutation.isPending ? '提交中…' : '确认'}
              </button>
            </div>
          </AppleModal>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {importOpen && (
          <AppleModal title="批量导入学生" icon={Upload} onClose={() => !importing && setImportOpen(false)} width={560}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.7 }}>
                每行一名学生，格式：<b>用户名,密码,初始积分</b>（密码与积分可省略）。
                已有账号会直接加入本班；不存在的账号在管理员操作时会自动开通（默认密码 Aicg@123456）。
              </div>
              <textarea
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                rows={8}
                placeholder={'zhangsan,123456,1000\nlisi\nwangwu,abc123'}
                style={{
                  padding: '10px 12px',
                  fontSize: 13,
                  lineHeight: 1.7,
                  fontFamily: 'var(--font-mono)',
                  border: '1px solid var(--border-strong)',
                  borderRadius: 10,
                  background: 'var(--bg-card)',
                  color: 'var(--text-primary)',
                  resize: 'vertical',
                }}
              />

              {importLog && (
                <div
                  style={{
                    fontSize: 12.5,
                    lineHeight: 1.7,
                    padding: '10px 12px',
                    borderRadius: 10,
                    background: 'var(--bg-hover)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <div style={{ color: 'var(--success)', fontWeight: 600 }}>
                    成功导入 {importLog.ok} 人
                    {importLog.failed.length > 0 && `，失败 ${importLog.failed.length} 人`}
                  </div>
                  {importLog.failed.length > 0 && (
                    <div style={{ marginTop: 6, color: 'var(--error)', maxHeight: 120, overflow: 'auto' }}>
                      {importLog.failed.map((line, i) => (
                        <div key={i}>{line}</div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button className="btn btn-secondary" disabled={importing} onClick={() => setImportOpen(false)}>
                  关闭
                </button>
                <button
                  className="btn btn-primary"
                  disabled={importing || !importText.trim()}
                  onClick={handleImport}
                >
                  {importing ? '导入中…' : '开始导入'}
                </button>
              </div>
            </div>
          </AppleModal>
        )}
      </AnimatePresence>
    </div>
  )
}