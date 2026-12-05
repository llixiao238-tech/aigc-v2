import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  BookOpen, GraduationCap, Send, Sparkles, CheckCircle2,
  ClipboardList, Clock, Award, AlertCircle, FileText,
} from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { api } from '../../api/client'
import { Spinner } from '../../components/motion'
import { AppleModal, AppleSelect, EmptyState, SectionCard } from '../../components/ui/apple-ui'

/* ============================ 我的课程（学生 · 只读） ============================ */

interface MyCourseItem {
  id: number
  name: string
  description: string | null
  lessonCount: number
  dispatchedCount: number
}

interface DispatchHistoryItem {
  courseName: string
  lessonNo: number
  title: string
  amountPerStudent: number
  dispatchedAt: string | null
}

interface MyCoursesData {
  class: { id?: number; name?: string }
  courses: MyCourseItem[]
  history: DispatchHistoryItem[]
}

/* ---- 作业 ---- */

interface MySubmission {
  id: number
  studentId: number
  studentName: string | null
  projectId: number | null
  projectName: string | null
  note: string | null
  status: 'SUBMITTED' | 'GRADED'
  score: number | null
  teacherComment: string | null
  submittedAt: string | null
  gradedAt: string | null
}

interface MyAssignmentItem {
  id: number
  title: string
  description: string | null
  courseName: string | null
  deadline: string | null
  submissionCount: number
  gradedCount: number
  mySubmission: MySubmission | null
}

interface ProjectItem {
  id: number
  name: string
}

function formatTime(t?: string | null): string {
  if (!t) return '—'
  const d = new Date(t)
  if (isNaN(d.getTime())) return String(t)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const inputStyle: React.CSSProperties = {
  height: 40, padding: '0 12px', fontSize: 14,
  border: '1px solid var(--border-strong)', borderRadius: 10,
  background: 'var(--bg-card)', color: 'var(--text-primary)', outline: 'none',
  width: '100%',
}

export default function MyCoursesPanel() {
  const queryClient = useQueryClient()
  const [submitTarget, setSubmitTarget] = useState<MyAssignmentItem | null>(null)
  const [submitForm, setSubmitForm] = useState({ projectId: '', note: '' })
  const [submitError, setSubmitError] = useState('')

  const { data, isLoading } = useQuery({
    queryKey: ['my-courses'],
    queryFn: () => api<MyCoursesData>('/api/account/my-courses'),
  })

  const { data: assignments } = useQuery({
    queryKey: ['my-assignments'],
    queryFn: () => api<MyAssignmentItem[]>('/api/account/my-assignments'),
  })

  const { data: projects } = useQuery({
    queryKey: ['my-projects-for-assignment'],
    queryFn: () => api<ProjectItem[]>('/api/workshop/projects'),
    enabled: submitTarget != null,
  })

  const submitMutation = useMutation({
    mutationFn: ({ id, projectId, note }: { id: number; projectId: number; note: string }) =>
      api(`/api/account/assignments/${id}/submit`, {
        method: 'POST',
        body: JSON.stringify({ projectId, note: note || null }),
      }),
    onSuccess: () => {
      setSubmitTarget(null)
      setSubmitForm({ projectId: '', note: '' })
      setSubmitError('')
      queryClient.invalidateQueries({ queryKey: ['my-assignments'] })
    },
    onError: (err: any) => setSubmitError(err?.message || '提交失败'),
  })

  if (isLoading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', padding: '80px 0', color: 'var(--text-muted)' }}>
        <Spinner />
      </div>
    )
  }

  const className = data?.class?.name
  const courses = data?.courses || []
  const history = data?.history || []
  const assignmentList = assignments || []

  if (!className) {
    return <EmptyState icon={GraduationCap} title="尚未加入班级" desc="加入班级后即可查看老师安排的课程与课时发放记录" />
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* 班级条 */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
        style={{
          display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap',
          background: 'var(--bg-card)', border: '1px solid var(--border-subtle)',
          borderRadius: 'var(--radius-card, 16px)', boxShadow: 'var(--shadow-card)',
          padding: '16px 20px',
        }}
      >
        <div style={{
          width: 40, height: 40, borderRadius: 12, flexShrink: 0,
          background: 'var(--accent-light)', display: 'flex',
          alignItems: 'center', justifyContent: 'center',
        }}>
          <GraduationCap size={18} color="var(--accent)" />
        </div>
        <div>
          <div style={{ fontSize: 15, fontWeight: 700 }}>{className}</div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
            共 {courses.length} 门课程，课时发放积分将自动到账
          </div>
        </div>
      </motion.div>

      {/* 课程列表 */}
      <SectionCard title="课程列表">
        {courses.length === 0 ? (
          <EmptyState icon={BookOpen} title="暂无课程" desc="老师还没有在本班级创建课程" />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {courses.map((course, i) => {
              const total = course.lessonCount || 0
              const done = course.dispatchedCount || 0
              const progress = total > 0 ? done / total : 0
              return (
                <motion.div
                  key={course.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3, delay: Math.min(i * 0.06, 0.4), ease: [0.22, 1, 0.36, 1] }}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap',
                    padding: '14px 16px',
                    border: '1px solid var(--border-subtle)', borderRadius: 12,
                    background: 'var(--bg-card)',
                  }}
                >
                  <div style={{
                    width: 40, height: 40, borderRadius: 12, flexShrink: 0,
                    background: 'var(--accent-light)', display: 'flex',
                    alignItems: 'center', justifyContent: 'center',
                  }}>
                    <BookOpen size={18} color="var(--accent)" />
                  </div>
                  <div style={{ flex: 1, minWidth: 200 }}>
                    <div style={{ fontSize: 14.5, fontWeight: 700 }}>{course.name}</div>
                    {course.description && (
                      <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                        {course.description}
                      </div>
                    )}
                  </div>
                  <div style={{ width: 120 }}>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, marginBottom: 4 }}>
                      已发放 {done}/{total} 课时
                    </div>
                    <div style={{ height: 5, borderRadius: 9999, background: 'var(--border-subtle)', overflow: 'hidden' }}>
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${progress * 100}%` }}
                        transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
                        style={{ height: '100%', borderRadius: 9999, background: progress >= 1 ? '#34c759' : 'var(--accent)' }}
                      />
                    </div>
                  </div>
                </motion.div>
              )
            })}
          </div>
        )}
      </SectionCard>

      {/* 作业 */}
      <SectionCard title="作业" extra={
        <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>提交作品后等待老师评分</span>
      }>
        {assignmentList.length === 0 ? (
          <EmptyState icon={ClipboardList} title="暂无作业" desc="老师布置作业后，可在此查看并提交自己的作品" />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {assignmentList.map((a, i) => {
              const sub = a.mySubmission
              const graded = sub?.status === 'GRADED'
              const overdue = a.deadline ? new Date(a.deadline).getTime() < Date.now() : false
              return (
                <motion.div
                  key={a.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3, delay: Math.min(i * 0.06, 0.4), ease: [0.22, 1, 0.36, 1] }}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap',
                    padding: '14px 16px',
                    border: '1px solid var(--border-subtle)', borderRadius: 12,
                    background: 'var(--bg-card)',
                  }}
                >
                  <div style={{
                    width: 40, height: 40, borderRadius: 12, flexShrink: 0,
                    background: 'var(--accent-light)', display: 'flex',
                    alignItems: 'center', justifyContent: 'center',
                  }}>
                    <ClipboardList size={18} color="var(--accent)" />
                  </div>
                  <div style={{ flex: 1, minWidth: 220 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 14.5, fontWeight: 700 }}>{a.title}</span>
                      {a.courseName && (
                        <span style={{ fontSize: 11, padding: '1px 6px', borderRadius: 4, background: 'var(--bg-hover)', color: 'var(--text-secondary)' }}>
                          {a.courseName}
                        </span>
                      )}
                      {a.deadline && (
                        <span style={{ fontSize: 11, color: overdue ? '#ff3b30' : 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 3 }}>
                          <Clock size={10} />
                          {formatTime(a.deadline)}{overdue ? ' · 已截止' : ' 截止'}
                        </span>
                      )}
                    </div>
                    {a.description && (
                      <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 3, whiteSpace: 'pre-wrap' }}>
                        {a.description}
                      </div>
                    )}
                    {graded ? (
                      <div style={{ fontSize: 12, color: '#34c759', marginTop: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
                        <Award size={12} />
                        已评分 {sub?.score} 分
                        {sub?.teacherComment ? ` · ${sub.teacherComment}` : ''}
                      </div>
                    ) : sub ? (
                      <div style={{ fontSize: 12, color: '#f59e0b', marginTop: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
                        <CheckCircle2 size={12} />
                        已提交 · 待评分（{sub.projectName || '作品'}）
                      </div>
                    ) : (
                      <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
                        <AlertCircle size={12} />
                        待提交
                      </div>
                    )}
                  </div>
                  {graded ? (
                    <span style={{ fontSize: 20, fontWeight: 700, fontFamily: 'var(--font-mono)', color: '#34c759' }}>
                      {sub?.score}
                      <span style={{ fontSize: 11, fontWeight: 500, marginLeft: 2 }}>分</span>
                    </span>
                  ) : (
                    <button
                      className="btn btn-primary"
                      style={{ height: 32, padding: '0 14px', gap: 5, fontSize: 12.5 }}
                      onClick={() => {
                        setSubmitError('')
                        setSubmitTarget(a)
                        setSubmitForm({ projectId: sub?.projectId ? String(sub.projectId) : '', note: '' })
                      }}
                    >
                      <Send size={12} />
                      {sub ? '重新提交' : '提交作业'}
                    </button>
                  )}
                </motion.div>
              )
            })}
          </div>
        )}
      </SectionCard>

      {/* 课时发放记录 */}
      <SectionCard title="课时发放记录" extra={
        <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>发放积分自动到账</span>
      }>
        {history.length === 0 ? (
          <EmptyState icon={Sparkles} title="暂无发放记录" desc="老师按课时发放后，积分将自动到账并在此记录" />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {history.map((item, i) => (
              <motion.div
                key={`${item.courseName}-${item.lessonNo}-${i}`}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.28, delay: Math.min(i * 0.04, 0.4) }}
                style={{
                  display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap',
                  padding: '12px 4px',
                  borderTop: i === 0 ? 'none' : '1px solid var(--border-subtle)',
                }}
              >
                <CheckCircle2 size={16} color="#34c759" style={{ flexShrink: 0 }} />
                <div style={{ flex: 1, minWidth: 200 }}>
                  <div style={{ fontSize: 13.5, fontWeight: 600 }}>
                    {item.courseName} · 第 {item.lessonNo} 课时
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                    {formatTime(item.dispatchedAt)}
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Send size={12} color="var(--text-muted)" />
                  <span style={{ fontSize: 14, fontWeight: 700, fontFamily: 'var(--font-mono)', color: '#34c759' }}>
                    +{item.amountPerStudent.toLocaleString()}
                  </span>
                  <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>积分</span>
                </div>
              </motion.div>
            ))}
          </div>
        )}
      </SectionCard>

      {/* 提交作业 */}
      <AnimatePresence>
        {submitTarget && (
          <AppleModal
            title={`提交作业 · ${submitTarget.title}`}
            icon={ClipboardList}
            onClose={() => setSubmitTarget(null)}
            width={480}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                选择一个自己的项目作为作业作品，提交后老师即可评分
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <label style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)' }}>选择项目 *</label>
                <AppleSelect
                  portal
                  value={submitForm.projectId}
                  onChange={(v) => setSubmitForm((p) => ({ ...p, projectId: v }))}
                  placeholder="请选择项目"
                  options={[
                    { value: '', label: '请选择项目' },
                    ...(projects || []).map((p) => ({ value: String(p.id), label: p.name })),
                  ]}
                  style={{ width: '100%' }}
                />
                {projects && projects.length === 0 && (
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                    你还没有作品项目，先去创作一个吧
                  </div>
                )}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <label style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)' }}>提交说明（可选）</label>
                <textarea
                  value={submitForm.note}
                  onChange={(e) => setSubmitForm((p) => ({ ...p, note: e.target.value }))}
                  placeholder="简要说明作品内容或创作思路"
                  rows={3}
                  style={{ ...inputStyle, height: 'auto', padding: '10px 12px', resize: 'vertical', fontFamily: 'inherit' }}
                />
              </div>
              {submitError && <div style={{ fontSize: 12.5, color: 'var(--error)' }}>{submitError}</div>}
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                <button className="btn btn-secondary" style={{ height: 38, padding: '0 18px' }} onClick={() => setSubmitTarget(null)}>取消</button>
                <button
                  className="btn btn-primary"
                  style={{ height: 38, padding: '0 18px', gap: 6 }}
                  disabled={submitMutation.isPending}
                  onClick={() => {
                    if (!submitForm.projectId) {
                      setSubmitError('请选择要提交的项目')
                      return
                    }
                    submitMutation.mutate({
                      id: submitTarget.id,
                      projectId: Number(submitForm.projectId),
                      note: submitForm.note.trim(),
                    })
                  }}
                >
                  {submitMutation.isPending ? <Spinner size="sm" /> : <FileText size={14} />}
                  确认提交
                </button>
              </div>
            </div>
          </AppleModal>
        )}
      </AnimatePresence>
    </div>
  )
}
