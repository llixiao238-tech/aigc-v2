import { useEffect, useRef, useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeft, BookOpen, CalendarDays, Plus, Send, Pencil, Trash2, Check, AlertCircle,
  Wallet, CheckCircle2, Sparkles, FileDown, PackageCheck, Undo2,
} from 'lucide-react'
import { AnimatePresence, motion, animate } from 'motion/react'
import { api } from '../../api/client'
import { downloadCsv } from '../../lib/csv'
import { Spinner } from '../../components/motion'
import { AppleModal } from '../../components/ui/apple-ui'
import type { ClassGroup, ClassStudent, Course, Lesson } from './types'
import { formatTime } from './types'

/* ============================ 课时表面板（课程内 · 学期时间线） ============================ */

export function LessonsPanel({ course, classGroup, onBack }: {
  course: Course
  classGroup: ClassGroup
  onBack: () => void
}) {
  const queryClient = useQueryClient()
  const selectedCourseId = course.id
  const selectedClass = classGroup
  const [createModal, setCreateModal] = useState(false)
  const [createForm, setCreateForm] = useState({ count: '10', amount: '1000', prefix: '' })
  const [editModal, setEditModal] = useState<Lesson | null>(null)
  const [editForm, setEditForm] = useState({ title: '', amount: '' })
  const [dispatchModal, setDispatchModal] = useState<Lesson | null>(null)
  const [settleModal, setSettleModal] = useState<Lesson | null>(null)
  const [settleTip, setSettleTip] = useState('')
  const [errorMsg, setErrorMsg] = useState('')

  const { data: lessons, isLoading } = useQuery({
    queryKey: ['admin-lessons', selectedCourseId],
    queryFn: () => api<Lesson[]>(`/api/admin/courses/${selectedCourseId}/lessons`),
  })

  const { data: students } = useQuery({
    queryKey: ['admin-class-students', classGroup.id],
    queryFn: () => api<ClassStudent[]>(`/api/admin/classes/${classGroup.id}/students`),
  })

  const batchCreateMutation = useMutation({
    mutationFn: (payload: { count: number; amountPerStudent: number; titlePrefix?: string }) =>
      api(`/api/admin/courses/${selectedCourseId}/lessons`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      setCreateModal(false)
      queryClient.invalidateQueries({ queryKey: ['admin-lessons', selectedCourseId] })
    },
    onError: (err: any) => setErrorMsg(err?.message || '创建失败'),
  })

  const updateMutation = useMutation({
    mutationFn: ({ id, title, amountPerStudent }: { id: number; title: string; amountPerStudent: number }) =>
      api(`/api/admin/lessons/${id}`, { method: 'PUT', body: JSON.stringify({ title, amountPerStudent }) }),
    onSuccess: () => {
      setEditModal(null)
      queryClient.invalidateQueries({ queryKey: ['admin-lessons', selectedCourseId] })
    },
    onError: (err: any) => setErrorMsg(err?.message || '保存失败'),
  })

  const deleteMutation = useMutation({
    mutationFn: (id: number) => api(`/api/admin/lessons/${id}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin-lessons', selectedCourseId] }),
  })

  const dispatchMutation = useMutation({
    mutationFn: (id: number) => api(`/api/admin/lessons/${id}/dispatch`, { method: 'POST' }),
    onSuccess: () => {
      setDispatchModal(null)
      queryClient.invalidateQueries({ queryKey: ['admin-lessons', selectedCourseId] })
      queryClient.invalidateQueries({ queryKey: ['admin-classes'] })
    },
    onError: (err: any) => setErrorMsg(err?.message || '发放失败'),
  })

  const settleMutation = useMutation({
    mutationFn: (id: number) =>
      api<{ recovered: number; studentCount: number; writtenOff: number; classBalance: number }>(
        `/api/admin/lessons/${id}/settle`,
        { method: 'POST' },
      ),
    onSuccess: (res) => {
      setSettleModal(null)
      setSettleTip(
        `已结课：回收 ${res.studentCount} 人剩余 ${res.recovered.toLocaleString()} 分到班级池`
        + (res.writtenOff > 0 ? `，另抹平负余额 ${res.writtenOff.toLocaleString()} 分` : '')
        + `，班级余额 ${res.classBalance.toLocaleString()}`,
      )
      queryClient.invalidateQueries({ queryKey: ['admin-lessons', selectedCourseId] })
      queryClient.invalidateQueries({ queryKey: ['admin-classes'] })
    },
    onError: (err: any) => setErrorMsg(err?.message || '结课失败'),
  })

  const studentCount = students?.length || 0
  const lessonList = lessons || []
  const planned = lessonList.filter(l => l.status === 'PLANNED')
  const dispatchedCount = lessonList.length - planned.length
  const firstPlanned = planned[0] || null
  const plannedTotal = planned.reduce((sum, l) => sum + l.amountPerStudent * Math.max(studentCount, 1), 0)
  const balance = selectedClass.tokenBalance || 0
  const insufficient = plannedTotal > balance
  const progress = lessonList.length ? dispatchedCount / lessonList.length : 0

  const openCreate = () => {
    setCreateForm({ count: '10', amount: '1000', prefix: '' })
    setErrorMsg('')
    setCreateModal(true)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <style>{`
        .lesson-row .lesson-actions { opacity: 0; transition: opacity 180ms ease; }
        .lesson-row:hover .lesson-actions { opacity: 1; }
        .lesson-row .lesson-actions.always { opacity: 1; }
        @keyframes node-pulse {
          0% { box-shadow: 0 0 0 0 rgba(245,158,11,0.45); }
          70% { box-shadow: 0 0 0 9px rgba(245,158,11,0); }
          100% { box-shadow: 0 0 0 0 rgba(245,158,11,0); }
        }
      `}</style>

      {/* 课程上下文条 */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <button
          className="btn btn-ghost"
          style={{ height: 32, padding: '0 12px', gap: 6, fontSize: 12.5 }}
          onClick={onBack}
        >
          <ArrowLeft size={14} />
          课程列表
        </button>
        <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
          <BookOpen size={16} color="var(--accent)" />
          <div style={{ minWidth: 0, display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 15, fontWeight: 700 }}>{course.name}</span>
            {course.description && (
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{course.description}</span>
            )}
          </div>
        </div>
      </div>

      {isLoading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '80px 0', color: 'var(--text-muted)' }}>
          <Spinner />
        </div>
      ) : lessonList.length === 0 ? (
        <EmptyGuide studentCount={studentCount} balance={balance} onCreate={openCreate} />
      ) : (
        <>
          {/* ===== 进度 Hero ===== */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
            style={{
              background: 'var(--bg-card)',
              border: `1px solid ${insufficient ? 'rgba(248,113,113,0.35)' : 'var(--border-subtle)'}`,
              borderRadius: 'var(--radius-card, 16px)',
              boxShadow: 'var(--shadow-card)',
              padding: '20px 24px',
              display: 'flex', alignItems: 'center', gap: 26, flexWrap: 'wrap',
            }}
          >
            <ProgressRing progress={progress} />

            {/* 叙事 + 侧翼数字 */}
            <div style={{ flex: 1, minWidth: 260, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <div style={{ fontSize: 11.5, fontWeight: 700, letterSpacing: '0.08em', color: 'var(--text-muted)', marginBottom: 4 }}>
                  本学期进度
                </div>
                <div style={{ fontSize: 20, fontWeight: 700, letterSpacing: '-0.01em' }}>
                  已发放 <span style={{ color: 'var(--accent)', fontFamily: 'var(--font-mono)' }}><AnimatedNumber value={dispatchedCount} /></span>
                  <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}> / {lessonList.length} 课时</span>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 0, flexWrap: 'wrap' }}>
                <HeroStat label="班级余额" value={balance.toLocaleString()} />
                <HeroStat label="学生人数" value={String(studentCount)} divider />
                <HeroStat
                  label="待发放所需"
                  value={plannedTotal.toLocaleString()}
                  divider
                  valueColor={insufficient ? '#f87171' : undefined}
                />
              </div>
            </div>

            {/* 主行动区 */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 208 }}>
              <button
                className="btn btn-primary"
                style={{ height: 40, padding: '0 18px', gap: 7, fontSize: 13.5 }}
                disabled={!firstPlanned || dispatchMutation.isPending}
                onClick={() => firstPlanned && setDispatchModal(firstPlanned)}
              >
                <Send size={14} />
                {firstPlanned ? `发放第 ${firstPlanned.lessonNo} 课时` : '本学期已发完'}
              </button>
              <button
                className="btn btn-secondary"
                style={{ height: 34, padding: '0 14px', gap: 6, fontSize: 12.5 }}
                onClick={openCreate}
              >
                <Plus size={14} />
                批量创建课时
              </button>
              <button
                className="btn btn-secondary"
                style={{ height: 34, padding: '0 14px', gap: 6, fontSize: 12.5 }}
                disabled={lessonList.length === 0}
                onClick={() =>
                  downloadCsv(`${classGroup.name}-${course.name}-课时表.csv`, [
                    ['课时号', '主题', '每人额度', '全班总额', '状态', '发放时间'],
                    ...lessonList.map((lesson) => [
                      lesson.lessonNo,
                      lesson.title || '',
                      lesson.amountPerStudent,
                      lesson.amountPerStudent * studentCount,
                      lesson.status === 'SETTLED' ? '已结课' : lesson.status === 'DISPATCHED' ? '已发放' : '待发放',
                      lesson.dispatchedAt ? formatTime(lesson.dispatchedAt) : '',
                    ]),
                  ])
                }
              >
                <FileDown size={14} />
                导出课时表
              </button>
              {insufficient && (
                <div style={{ fontSize: 11.5, color: '#f87171', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <AlertCircle size={11} /> 所需额度超出余额，请先划拨
                </div>
              )}
            </div>
          </motion.div>

          {settleTip && (
            <div style={{
              display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12,
              background: 'rgba(52,199,89,0.10)', border: '1px solid rgba(52,199,89,0.30)',
              borderRadius: 12, padding: '10px 14px', fontSize: 12.5, color: 'var(--text-secondary)',
            }}>
              <CheckCircle2 size={14} color="#34c759" />
              <span style={{ flex: 1 }}>{settleTip}</span>
              <button className="btn btn-ghost" style={{ height: 26, padding: '0 8px', fontSize: 11.5 }} onClick={() => setSettleTip('')}>知道了</button>
            </div>
          )}

          {/* ===== 学期时间线 ===== */}
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {lessonList.map((lesson, i) => (
              <TimelineItem
                key={lesson.id}
                lesson={lesson}
                index={i}
                isLast={i === lessonList.length - 1}
                isNext={firstPlanned?.id === lesson.id}
                studentCount={studentCount}
                onDispatch={() => { setDispatchModal(lesson); setErrorMsg('') }}
                onEdit={() => { setEditModal(lesson); setEditForm({ title: lesson.title, amount: String(lesson.amountPerStudent) }); setErrorMsg('') }}
                onDelete={() => deleteMutation.mutate(lesson.id)}
                onSettle={() => { setSettleModal(lesson); setErrorMsg(''); setSettleTip('') }}
              />
            ))}
          </div>
        </>
      )}

      {/* Batch create modal */}
      <AnimatePresence>
        {createModal && selectedCourseId && (
          <AppleModal title={`批量创建课时 · ${course.name}`} icon={Plus} onClose={() => setCreateModal(false)} width={480}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <label style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)' }}>课时数量 *</label>
                  <input
                    type="number" min={1} max={60} value={createForm.count}
                    onChange={(e) => setCreateForm(p => ({ ...p, count: e.target.value }))}
                    placeholder="1-60"
                    style={inputStyle}
                  />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <label style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)' }}>每人每课时额度 *</label>
                  <input
                    type="number" min={1} value={createForm.amount}
                    onChange={(e) => setCreateForm(p => ({ ...p, amount: e.target.value }))}
                    placeholder="积分数量"
                    style={{ ...inputStyle, fontFamily: 'var(--font-mono)' }}
                  />
                </div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <label style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)' }}>主题前缀（可选）</label>
                <input
                  type="text" value={createForm.prefix}
                  onChange={(e) => setCreateForm(p => ({ ...p, prefix: e.target.value }))}
                  placeholder="例如：AIGC 视频创作（默认：实践课时）"
                  style={inputStyle}
                />
              </div>

              {/* 实时预览：总消耗 + 余额对比条 */}
              <CreatePreview
                count={Number(createForm.count) || 0}
                amount={Number(createForm.amount) || 0}
                studentCount={studentCount}
                balance={balance}
              />

              {errorMsg && <div style={{ fontSize: 12.5, color: 'var(--error)' }}>{errorMsg}</div>}
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                <button className="btn btn-secondary" style={{ height: 38, padding: '0 18px' }} onClick={() => setCreateModal(false)}>取消</button>
                <button
                  className="btn btn-primary" style={{ height: 38, padding: '0 18px', gap: 6 }}
                  disabled={batchCreateMutation.isPending}
                  onClick={() => {
                    const count = Number(createForm.count)
                    const amount = Number(createForm.amount)
                    if (!count || count < 1 || count > 60) { setErrorMsg('课时数量需在 1-60 之间'); return }
                    if (!amount || amount <= 0) { setErrorMsg('每人额度必须大于 0'); return }
                    batchCreateMutation.mutate({ count, amountPerStudent: amount, titlePrefix: createForm.prefix || undefined })
                  }}
                >
                  <Check size={14} />
                  {batchCreateMutation.isPending ? '创建中...' : '创建'}
                </button>
              </div>
            </div>
          </AppleModal>
        )}
      </AnimatePresence>

      {/* Edit modal */}
      <AnimatePresence>
        {editModal && (
          <AppleModal title={`编辑课时 · 第 ${editModal.lessonNo} 课时`} icon={Pencil} onClose={() => setEditModal(null)} width={440}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <label style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)' }}>主题</label>
                <input type="text" value={editForm.title} onChange={(e) => setEditForm(p => ({ ...p, title: e.target.value }))} style={inputStyle} />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <label style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)' }}>每人额度</label>
                <input type="number" min={1} value={editForm.amount} onChange={(e) => setEditForm(p => ({ ...p, amount: e.target.value }))} style={{ ...inputStyle, fontFamily: 'var(--font-mono)' }} />
              </div>
              {errorMsg && <div style={{ fontSize: 12.5, color: 'var(--error)' }}>{errorMsg}</div>}
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                <button className="btn btn-secondary" style={{ height: 38, padding: '0 18px' }} onClick={() => setEditModal(null)}>取消</button>
                <button
                  className="btn btn-primary" style={{ height: 38, padding: '0 18px', gap: 6 }}
                  disabled={updateMutation.isPending}
                  onClick={() => {
                    const amount = Number(editForm.amount)
                    if (!editForm.title.trim()) { setErrorMsg('主题不能为空'); return }
                    if (!amount || amount <= 0) { setErrorMsg('每人额度必须大于 0'); return }
                    updateMutation.mutate({ id: editModal.id, title: editForm.title.trim(), amountPerStudent: amount })
                  }}
                >
                  <Check size={14} />
                  保存
                </button>
              </div>
            </div>
          </AppleModal>
        )}
      </AnimatePresence>

      {/* Settle confirm modal */}
      <AnimatePresence>
        {settleModal && (
          <AppleModal title={`结课清零 · 第 ${settleModal.lessonNo} 课时`} icon={PackageCheck} onClose={() => setSettleModal(null)} width={460}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ fontSize: 13.5, color: 'var(--text-secondary)', lineHeight: 1.8 }}>
                将把全班 <strong style={{ color: 'var(--text-primary)' }}>{studentCount}</strong> 名学生的剩余积分全部回收到
                <strong style={{ color: 'var(--text-primary)' }}> {selectedClass.name}</strong> 班级池：
                <br />· 学生余额归零，负余额一并抹平到 0
                <br />· 回收的额度可在下一课时重新发放
                <br />· <strong style={{ color: 'var(--error)' }}>结课后学生将无法再生成，直到下一课时发放</strong>
              </div>
              {errorMsg && <div style={{ fontSize: 12.5, color: 'var(--error)' }}>{errorMsg}</div>}
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                <button className="btn btn-secondary" style={{ height: 38, padding: '0 18px' }} onClick={() => setSettleModal(null)}>取消</button>
                <button
                  className="btn btn-primary" style={{ height: 38, padding: '0 18px', gap: 6 }}
                  disabled={settleMutation.isPending}
                  onClick={() => settleMutation.mutate(settleModal.id)}
                >
                  <PackageCheck size={14} />
                  {settleMutation.isPending ? '处理中...' : '确认结课'}
                </button>
              </div>
            </div>
          </AppleModal>
        )}
      </AnimatePresence>

      {/* Dispatch confirm modal */}
      <AnimatePresence>
        {dispatchModal && selectedClass && (
          <AppleModal title={`发放课时 · 第 ${dispatchModal.lessonNo} 课时`} icon={Send} onClose={() => setDispatchModal(null)} width={440}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ fontSize: 13.5, color: 'var(--text-secondary)', lineHeight: 1.8 }}>
                将向 <strong style={{ color: 'var(--text-primary)' }}>{selectedClass.name}</strong> 全班发放：
                <br />· 每人 <strong style={{ fontFamily: 'var(--font-mono)' }}>{dispatchModal.amountPerStudent.toLocaleString()}</strong> 积分
                <br />· 共 {studentCount} 人，合计 <strong style={{ fontFamily: 'var(--font-mono)' }}>{(dispatchModal.amountPerStudent * studentCount).toLocaleString()}</strong> 积分
                <br />· 发放后班级余额：<strong style={{ fontFamily: 'var(--font-mono)' }}>
                  {Math.max(selectedClass.tokenBalance - dispatchModal.amountPerStudent * studentCount, 0).toLocaleString()}
                </strong>
                <br />· 若学生身上还有上节剩余额度，会先自动回收到班级池
                <br />· 发放后不可撤销
              </div>
              {errorMsg && <div style={{ fontSize: 12.5, color: 'var(--error)' }}>{errorMsg}</div>}
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                <button className="btn btn-secondary" style={{ height: 38, padding: '0 18px' }} onClick={() => setDispatchModal(null)}>取消</button>
                <button
                  className="btn btn-primary" style={{ height: 38, padding: '0 18px', gap: 6 }}
                  disabled={dispatchMutation.isPending || studentCount === 0}
                  onClick={() => dispatchMutation.mutate(dispatchModal.id)}
                >
                  <Send size={14} />
                  {dispatchMutation.isPending ? '发放中...' : '确认发放'}
                </button>
              </div>
            </div>
          </AppleModal>
        )}
      </AnimatePresence>
    </div>
  )
}

/* ============================ 进度环 ============================ */

function ProgressRing({ progress }: { progress: number }) {
  const r = 42
  const C = 2 * Math.PI * r
  const clamped = Math.min(Math.max(progress, 0), 1)
  const done = clamped >= 1
  return (
    <div style={{ position: 'relative', width: 104, height: 104, flexShrink: 0 }}>
      <svg width={104} height={104} style={{ transform: 'rotate(-90deg)', display: 'block' }}>
        <circle cx={52} cy={52} r={r} fill="none" stroke="var(--border-subtle)" strokeWidth={10} />
        <motion.circle
          key={clamped}
          cx={52} cy={52} r={r} fill="none"
          stroke={done ? '#34c759' : 'var(--accent)'}
          strokeWidth={10} strokeLinecap="round"
          strokeDasharray={C}
          initial={{ strokeDashoffset: C }}
          animate={{ strokeDashoffset: C * (1 - clamped) }}
          transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1] }}
        />
      </svg>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ fontSize: 21, fontWeight: 700, fontFamily: 'var(--font-mono)', letterSpacing: '-0.02em' }}>
          {Math.round(clamped * 100)}%
        </div>
        <div style={{ fontSize: 10.5, color: 'var(--text-muted)', fontWeight: 600 }}>已发放</div>
      </div>
    </div>
  )
}

/* ============================ 动画数字 ============================ */

function AnimatedNumber({ value }: { value: number }) {
  const [display, setDisplay] = useState(value)
  const prev = useRef(value)

  useEffect(() => {
    const controls = animate(prev.current, value, {
      duration: 0.6,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (v) => setDisplay(Math.round(v)),
    })
    prev.current = value
    return () => controls.stop()
  }, [value])

  return <>{display.toLocaleString()}</>
}

/* ============================ Hero 侧翼数字 ============================ */

function HeroStat({ label, value, divider, valueColor }: {
  label: string
  value: string
  divider?: boolean
  valueColor?: string
}) {
  return (
    <div style={{
      display: 'flex', flexDirection: 'column', gap: 3,
      paddingLeft: divider ? 20 : 0,
      marginLeft: divider ? 20 : 0,
      borderLeft: divider ? '1px solid var(--border-subtle)' : 'none',
    }}>
      <div style={{ fontSize: 11.5, color: 'var(--text-muted)', fontWeight: 600 }}>{label}</div>
      <div style={{ fontSize: 17, fontWeight: 700, fontFamily: 'var(--font-mono)', color: valueColor || 'var(--text-primary)' }}>
        {value}
      </div>
    </div>
  )
}

/* ============================ 时间线节点 ============================ */

function TimelineItem({ lesson, index, isLast, isNext, studentCount, onDispatch, onEdit, onDelete, onSettle }: {
  lesson: Lesson
  index: number
  isLast: boolean
  isNext: boolean
  studentCount: number
  onDispatch: () => void
  onEdit: () => void
  onDelete: () => void
  onSettle: () => void
}) {
  const settled = lesson.status === 'SETTLED'
  const sent = lesson.status !== 'PLANNED'
  const dispatched = sent
  const total = lesson.amountPerStudent * (dispatched ? lesson.dispatchedCount : studentCount)
  const accent = settled ? 'var(--text-muted)' : dispatched ? '#34c759' : isNext ? '#f59e0b' : 'var(--border-strong)'

  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: Math.min(index * 0.05, 0.5), ease: [0.22, 1, 0.36, 1] }}
      style={{ display: 'flex', gap: 14 }}
    >
      {/* 节点列 */}
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: 32, flexShrink: 0 }}>
        <div style={{
          width: 30, height: 30, borderRadius: '50%', flexShrink: 0,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 12, fontWeight: 700, fontFamily: 'var(--font-mono)',
          background: dispatched ? '#34c759' : isNext ? '#f59e0b' : 'var(--bg-card)',
          color: dispatched || isNext ? '#fff' : 'var(--text-muted)',
          border: dispatched || isNext ? 'none' : '1.5px solid var(--border-strong)',
          animation: isNext ? 'node-pulse 2.2s ease-out infinite' : undefined,
        }}>
          {dispatched ? <Check size={14} strokeWidth={3} /> : lesson.lessonNo}
        </div>
        {!isLast && (
          <div style={{ width: 2, flex: 1, minHeight: 18, margin: '4px 0', background: dispatched ? 'rgba(52,199,89,0.35)' : 'var(--border-subtle)' }} />
        )}
      </div>

      {/* 课时卡片 */}
      <div
        className={`lesson-row`}
        style={{
          flex: 1, marginBottom: isLast ? 0 : 10,
          border: '1px solid var(--border-subtle)',
          borderLeft: `3px solid ${accent}`,
          borderRadius: 12,
          background: dispatched ? 'var(--bg-secondary)' : 'var(--bg-card)',
          padding: '12px 16px',
          display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap',
          transition: 'box-shadow 200ms ease, transform 200ms ease',
        }}
      >
        <div style={{ flex: 1, minWidth: 200 }}>
          <div style={{ fontSize: 14, fontWeight: 700 }}>
            {lesson.title}
            {isNext && (
              <span style={{
                marginLeft: 8, padding: '2px 8px', borderRadius: 9999,
                fontSize: 10.5, fontWeight: 700,
                background: 'rgba(245,158,11,0.14)', color: '#f59e0b',
              }}>
                下一节
              </span>
            )}
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 3, display: 'flex', alignItems: 'center', gap: 5 }}>
            {settled ? (
              <>
                <PackageCheck size={12} color="var(--text-muted)" />
                已结课 {lesson.settledAt ? formatTime(lesson.settledAt) : ''} · 已回收 {(lesson.settledAmount ?? 0).toLocaleString()} 分
              </>
            ) : dispatched ? (
              <>
                <CheckCircle2 size={12} color="#34c759" />
                {lesson.dispatchedAt ? formatTime(lesson.dispatchedAt) : '已发放'} · 已发放 {lesson.dispatchedCount} 人
              </>
            ) : (
              <>每人 {lesson.amountPerStudent.toLocaleString()} 积分 · 全班共 {total.toLocaleString()} 积分</>
            )}
          </div>
        </div>

        {/* 右侧数字 */}
        <div style={{ display: 'flex', gap: 18, alignItems: 'center' }}>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: 10.5, color: 'var(--text-muted)', fontWeight: 600 }}>每人</div>
            <div style={{ fontSize: 14, fontWeight: 700, fontFamily: 'var(--font-mono)' }}>
              {lesson.amountPerStudent.toLocaleString()}
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: 10.5, color: 'var(--text-muted)', fontWeight: 600 }}>{dispatched ? '已发总额' : '全班总额'}</div>
            <div style={{ fontSize: 14, fontWeight: 700, fontFamily: 'var(--font-mono)', color: dispatched ? 'var(--text-secondary)' : 'var(--text-primary)' }}>
              {total.toLocaleString()}
            </div>
          </div>
        </div>

        {/* 操作：hover 显现，下一节常驻 */}
        {lesson.status === 'PLANNED' ? (
          <div className={`lesson-actions ${isNext ? 'always' : ''}`} style={{ display: 'flex', gap: 6 }}>
            <button className="btn btn-primary" style={{ height: 30, padding: '0 12px', gap: 5, fontSize: 12 }} onClick={onDispatch}>
              <Send size={12} /> 发放
            </button>
            <button className="btn btn-ghost" style={{ height: 30, padding: '0 10px', fontSize: 12 }} onClick={onEdit} title="编辑">
              <Pencil size={12} />
            </button>
            <button className="btn btn-ghost" style={{ height: 30, padding: '0 10px', fontSize: 12, color: 'var(--error)' }} onClick={onDelete} title="删除">
              <Trash2 size={12} />
            </button>
          </div>
        ) : lesson.status === 'DISPATCHED' ? (
          <div className={`lesson-actions ${isNext ? 'always' : ''}`} style={{ display: 'flex', gap: 6 }}>
            <button
              className="btn btn-secondary"
              style={{ height: 30, padding: '0 12px', gap: 5, fontSize: 12 }}
              onClick={onSettle}
              title="结课：把全班学生剩余额度回收到班级池"
            >
              <PackageCheck size={12} /> 结课清零
            </button>
          </div>
        ) : (
          <div style={{
            fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)',
            display: 'inline-flex', alignItems: 'center', gap: 4,
          }}>
            <Undo2 size={11} /> 已回收
          </div>
        )}
      </div>
    </motion.div>
  )
}

/* ============================ 批量创建实时预览 ============================ */

function CreatePreview({ count, amount, studentCount, balance }: {
  count: number
  amount: number
  studentCount: number
  balance: number
}) {
  const valid = count > 0 && amount > 0 && studentCount > 0
  const total = count * amount * studentCount
  const sufficient = total <= balance
  const ratio = balance > 0 ? Math.min(total / balance, 1) : 1

  if (!valid) return null

  return (
    <div style={{
      fontSize: 12.5, color: 'var(--text-secondary)',
      background: 'var(--bg-hover)', borderRadius: 12, padding: '12px 14px',
      display: 'flex', flexDirection: 'column', gap: 8,
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <span>预计总消耗</span>
        <strong style={{ fontFamily: 'var(--font-mono)', fontSize: 15 }}>
          {total.toLocaleString()} <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)' }}>积分</span>
        </strong>
      </div>
      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
        {count} 课时 × {amount.toLocaleString()}/人 × {studentCount} 人
      </div>
      <div style={{ height: 6, borderRadius: 9999, background: 'var(--border-subtle)', overflow: 'hidden' }}>
        <motion.div
          initial={{ width: 0 }}
          animate={{ width: `${ratio * 100}%` }}
          transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          style={{ height: '100%', borderRadius: 9999, background: sufficient ? '#34c759' : '#f87171' }}
        />
      </div>
      <div style={{ fontSize: 11.5, display: 'flex', justifyContent: 'space-between' }}>
        <span style={{ color: sufficient ? '#34c759' : '#f87171', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          {sufficient ? <Check size={11} /> : <AlertCircle size={11} />}
          {sufficient ? '余额充足' : '余额不足，需先划拨'}
        </span>
        <span style={{ color: 'var(--text-muted)' }}>
          占班级余额 {balance > 0 ? Math.round((total / balance) * 100) : '—'}% · 发放后剩余 {Math.max(balance - total, 0).toLocaleString()}
        </span>
      </div>
    </div>
  )
}

/* ============================ 空状态三步引导 ============================ */

function EmptyGuide({ studentCount, balance, onCreate }: {
  studentCount: number
  balance: number
  onCreate: () => void
}) {
  const steps = [
    { icon: CalendarDays, title: '批量创建课时', desc: '设定课时数量与每人额度，一键生成本学期计划' },
    { icon: Wallet, title: '划拨班级余额', desc: `确保班级余额覆盖待发放总额（当前 ${balance.toLocaleString()} 积分）` },
    { icon: Send, title: '按课时发放', desc: `上课时一键发放到全班（当前 ${studentCount} 名学生）` },
  ]

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
      style={{
        background: 'var(--bg-card)',
        border: '1px solid var(--border-subtle)',
        borderRadius: 'var(--radius-card, 16px)',
        boxShadow: 'var(--shadow-card)',
        padding: '40px 32px',
        display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 24,
      }}
    >
      <div style={{
        width: 52, height: 52, borderRadius: 16,
        background: 'var(--accent-light)', display: 'flex',
        alignItems: 'center', justifyContent: 'center',
      }}>
        <Sparkles size={24} color="var(--accent)" />
      </div>
      <div style={{ textAlign: 'center' }}>
        <div style={{ fontSize: 17, fontWeight: 700 }}>三步建好学期课时计划</div>
        <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 6 }}>
          按课时向全班统一发放积分，学生上课即领额度
        </div>
      </div>

      <div style={{ display: 'flex', gap: 0, flexWrap: 'wrap', justifyContent: 'center', width: '100%' }}>
        {steps.map((step, i) => (
          <motion.div
            key={step.title}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: 0.1 + i * 0.12, ease: [0.22, 1, 0.36, 1] }}
            style={{ display: 'flex', alignItems: 'stretch' }}
          >
            <div style={{
              width: 200, padding: '16px 14px', textAlign: 'center',
              display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8,
            }}>
              <div style={{
                width: 36, height: 36, borderRadius: '50%',
                background: 'var(--bg-hover)', display: 'flex',
                alignItems: 'center', justifyContent: 'center', position: 'relative',
              }}>
                <step.icon size={16} color="var(--accent)" />
                <span style={{
                  position: 'absolute', top: -6, right: -6,
                  width: 16, height: 16, borderRadius: '50%',
                  background: 'var(--accent)', color: '#fff',
                  fontSize: 10, fontWeight: 700,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}>{i + 1}</span>
              </div>
              <div style={{ fontSize: 13.5, fontWeight: 700 }}>{step.title}</div>
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)', lineHeight: 1.6 }}>{step.desc}</div>
            </div>
            {i < steps.length - 1 && (
              <div style={{
                alignSelf: 'center', width: 28, height: 1,
                borderTop: '1.5px dashed var(--border-strong)',
              }} />
            )}
          </motion.div>
        ))}
      </div>

      <button className="btn btn-primary" style={{ height: 40, padding: '0 22px', gap: 7, fontSize: 13.5 }} onClick={onCreate}>
        <Plus size={15} />
        批量创建课时
      </button>
    </motion.div>
  )
}

const inputStyle: React.CSSProperties = {
  height: 40, padding: '0 12px', fontSize: 14,
  border: '1px solid var(--border-strong)', borderRadius: 10,
  background: 'var(--bg-card)', color: 'var(--text-primary)', outline: 'none',
}