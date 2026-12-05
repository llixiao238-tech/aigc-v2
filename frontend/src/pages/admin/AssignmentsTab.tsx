import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  ClipboardList, Plus, Trash2, CheckCircle2, Clock, AlertCircle,
  Award, FileText, Send,
} from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { api } from '../../api/client'
import { Spinner } from '../../components/motion'
import { AppleModal, AppleSelect, EmptyState, SectionCard } from '../../components/ui/apple-ui'
import { feedback } from '../../components/ui/feedback'
import type { ClassGroup, ClassStudent, Course } from './types'
import { formatTime } from './types'

/* ============================ 作业面板（班级内 · 教师） ============================ */

export interface SubmissionView {
  id: number
  studentId: number
  studentName: string | null
  projectId: number | null
  projectName: string | null
  episodeId: number | null
  note: string | null
  status: 'SUBMITTED' | 'GRADED'
  score: number | null
  teacherComment: string | null
  submittedAt: string | null
  gradedAt: string | null
}

export interface AssignmentView {
  id: number
  classId: number
  courseId: number | null
  courseName: string | null
  title: string
  description: string | null
  deadline: string | null
  createdBy: number
  createdAt: string
  submissionCount: number
  gradedCount: number
}

interface AssignmentDetail {
  assignment: AssignmentView
  submissions: SubmissionView[]
}

const inputStyle: React.CSSProperties = {
  height: 40, padding: '0 12px', fontSize: 14,
  border: '1px solid var(--border-strong)', borderRadius: 10,
  background: 'var(--bg-card)', color: 'var(--text-primary)', outline: 'none',
}

function isOverdue(deadline: string | null): boolean {
  if (!deadline) return false
  return new Date(deadline).getTime() < Date.now()
}

export function AssignmentsPanel({ classGroup }: { classGroup: ClassGroup }) {
  const queryClient = useQueryClient()
  const [createOpen, setCreateOpen] = useState(false)
  const [form, setForm] = useState({ title: '', description: '', deadline: '', courseId: '' })
  const [detailId, setDetailId] = useState<number | null>(null)
  const [gradeTarget, setGradeTarget] = useState<SubmissionView | null>(null)
  const [gradeForm, setGradeForm] = useState({ score: '', comment: '' })
  const [errorMsg, setErrorMsg] = useState('')

  const { data: assignments, isLoading } = useQuery({
    queryKey: ['admin-assignments', classGroup.id],
    queryFn: () => api<AssignmentView[]>(`/api/admin/classes/${classGroup.id}/assignments`),
  })

  const { data: courses } = useQuery({
    queryKey: ['admin-courses', classGroup.id],
    queryFn: () => api<Course[]>(`/api/admin/classes/${classGroup.id}/courses`),
  })

  const { data: detail, isLoading: detailLoading } = useQuery({
    queryKey: ['admin-assignment', detailId],
    queryFn: () => api<AssignmentDetail>(`/api/admin/assignments/${detailId}`),
    enabled: detailId != null,
  })

  const { data: students } = useQuery({
    queryKey: ['admin-class-students', classGroup.id],
    queryFn: () => api<ClassStudent[]>(`/api/admin/classes/${classGroup.id}/students`),
    enabled: detailId != null,
  })

  const createMutation = useMutation({
    mutationFn: () =>
      api(`/api/admin/classes/${classGroup.id}/assignments`, {
        method: 'POST',
        body: JSON.stringify({
          title: form.title.trim(),
          description: form.description.trim() || null,
          deadline: form.deadline || null,
          courseId: form.courseId ? Number(form.courseId) : null,
        }),
      }),
    onSuccess: () => {
      setCreateOpen(false)
      setForm({ title: '', description: '', deadline: '', courseId: '' })
      setErrorMsg('')
      queryClient.invalidateQueries({ queryKey: ['admin-assignments', classGroup.id] })
    },
    onError: (err: any) => setErrorMsg(err?.message || '布置作业失败'),
  })

  const deleteMutation = useMutation({
    mutationFn: (id: number) => api(`/api/admin/assignments/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setDetailId(null)
      queryClient.invalidateQueries({ queryKey: ['admin-assignments', classGroup.id] })
    },
    onError: (err: any) => setErrorMsg(err?.message || '删除失败'),
  })

  const gradeMutation = useMutation({
    mutationFn: ({ id, score, comment }: { id: number; score: number; comment: string }) =>
      api(`/api/admin/assignment-submissions/${id}/grade`, {
        method: 'PUT',
        body: JSON.stringify({ score, comment }),
      }),
    onSuccess: () => {
      setGradeTarget(null)
      setGradeForm({ score: '', comment: '' })
      setErrorMsg('')
      queryClient.invalidateQueries({ queryKey: ['admin-assignment', detailId] })
      queryClient.invalidateQueries({ queryKey: ['admin-assignments', classGroup.id] })
    },
    onError: (err: any) => setErrorMsg(err?.message || '评分失败'),
  })

  const list = assignments || []
  const submissions = detail?.submissions || []
  const submittedIds = new Set(submissions.map((s) => s.studentId))
  const unsubmitted = (students || []).filter((s) => !submittedIds.has(s.studentId))

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <SectionCard
        title="作业"
        padding={16}
        extra={
          <button
            className="btn btn-primary"
            style={{ height: 32, padding: '0 12px', gap: 5, fontSize: 12.5 }}
            onClick={() => { setErrorMsg(''); setCreateOpen(true) }}
          >
            <Plus size={13} />
            布置作业
          </button>
        }
      >
        {isLoading ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: '50px 0', color: 'var(--text-muted)' }}>
            <Spinner />
          </div>
        ) : list.length === 0 ? (
          <EmptyState
            icon={ClipboardList}
            title="尚未布置作业"
            desc="布置作业后，学生可在「我的课程」中查看并提交自己的项目"
          />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {list.map((a, i) => {
              const overdue = isOverdue(a.deadline)
              return (
                <motion.div
                  key={a.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.28, delay: Math.min(i * 0.04, 0.35) }}
                  onClick={() => { setErrorMsg(''); setDetailId(a.id) }}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap',
                    padding: '12px 14px', border: '1px solid var(--border-subtle)',
                    borderRadius: 12, background: 'var(--bg-card)', cursor: 'pointer',
                  }}
                >
                  <div style={{
                    width: 36, height: 36, borderRadius: 10, flexShrink: 0,
                    background: 'var(--accent-light)', display: 'flex',
                    alignItems: 'center', justifyContent: 'center',
                  }}>
                    <ClipboardList size={16} color="var(--accent)" />
                  </div>
                  <div style={{ flex: 1, minWidth: 200 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 14, fontWeight: 700 }}>{a.title}</span>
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
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 3 }}>
                      已提交 {a.submissionCount} · 已评分 {a.gradedCount}
                    </div>
                  </div>
                  <span style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 600 }}>查看提交</span>
                </motion.div>
              )
            })}
          </div>
        )}
      </SectionCard>

      {/* 新建作业 */}
      <AnimatePresence>
        {createOpen && (
          <AppleModal title="布置作业" icon={ClipboardList} onClose={() => setCreateOpen(false)} width={520}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <label style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)' }}>作业标题 *</label>
                <input
                  type="text" value={form.title}
                  onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                  placeholder="例如：第一集分镜成片"
                  style={inputStyle}
                />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <label style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)' }}>关联课程（可选）</label>
                  <AppleSelect
                    portal
                    value={form.courseId}
                    onChange={(v) => setForm((p) => ({ ...p, courseId: v }))}
                    options={[
                      { value: '', label: '不关联课程' },
                      ...(courses || []).map((c) => ({ value: String(c.id), label: c.name })),
                    ]}
                    style={{ width: '100%' }}
                  />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <label style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)' }}>截止时间（可选）</label>
                  <input
                    type="datetime-local" value={form.deadline}
                    onChange={(e) => setForm((p) => ({ ...p, deadline: e.target.value }))}
                    style={inputStyle}
                  />
                </div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <label style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)' }}>作业要求</label>
                <textarea
                  value={form.description}
                  onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                  placeholder="说明提交要求、评分标准等"
                  rows={4}
                  style={{ ...inputStyle, height: 'auto', padding: '10px 12px', resize: 'vertical', fontFamily: 'inherit' }}
                />
              </div>
              {errorMsg && <div style={{ fontSize: 12.5, color: 'var(--error)' }}>{errorMsg}</div>}
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                <button className="btn btn-secondary" style={{ height: 38, padding: '0 18px' }} onClick={() => setCreateOpen(false)}>取消</button>
                <button
                  className="btn btn-primary" style={{ height: 38, padding: '0 18px', gap: 6 }}
                  disabled={createMutation.isPending}
                  onClick={() => {
                    if (!form.title.trim()) { setErrorMsg('请填写作业标题'); return }
                    createMutation.mutate()
                  }}
                >
                  {createMutation.isPending ? <Spinner size="sm" /> : <Send size={14} />}
                  布置作业
                </button>
              </div>
            </div>
          </AppleModal>
        )}
      </AnimatePresence>

      {/* 提交详情 */}
      <AnimatePresence>
        {detailId != null && (
          <AppleModal title="作业提交" icon={FileText} onClose={() => setDetailId(null)} width={720}>
            {detailLoading || !detail ? (
              <div style={{ display: 'flex', justifyContent: 'center', padding: '50px 0', color: 'var(--text-muted)' }}>
                <Spinner />
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div>
                  <div style={{ fontSize: 16, fontWeight: 700 }}>{detail.assignment.title}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                    {detail.assignment.courseName ? `${detail.assignment.courseName} · ` : ''}
                    已提交 {submissions.length} 人 · 已评分 {detail.assignment.gradedCount} 人
                    {detail.assignment.deadline ? ` · 截止 ${formatTime(detail.assignment.deadline)}` : ''}
                  </div>
                  {detail.assignment.description && (
                    <div style={{
                      marginTop: 8, padding: '8px 10px', borderRadius: 8,
                      background: 'var(--bg-hover)', fontSize: 12.5, color: 'var(--text-secondary)',
                      whiteSpace: 'pre-wrap',
                    }}>
                      {detail.assignment.description}
                    </div>
                  )}
                </div>

                {submissions.length === 0 ? (
                  <EmptyState icon={Clock} title="暂无学生提交" desc="学生提交后，可在此查看作品并评分" />
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {submissions.map((s) => (
                      <div
                        key={s.id}
                        style={{
                          display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap',
                          padding: '10px 12px', border: '1px solid var(--border-subtle)', borderRadius: 10,
                        }}
                      >
                        <div style={{ flex: 1, minWidth: 220 }}>
                          <div style={{ fontSize: 13.5, fontWeight: 700 }}>
                            {s.studentName || `学生${s.studentId}`}
                            <span style={{ marginLeft: 8, fontSize: 11, fontWeight: 500, color: 'var(--text-muted)' }}>
                              {formatTime(s.submittedAt)}
                            </span>
                          </div>
                          <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 3 }}>
                            作品：{s.projectName || '—'}
                          </div>
                          {s.note && (
                            <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>说明：{s.note}</div>
                          )}
                          {s.status === 'GRADED' && (
                            <div style={{ fontSize: 11.5, color: '#34c759', marginTop: 3 }}>
                              <Award size={11} style={{ verticalAlign: -1, marginRight: 3 }} />
                              {s.score} 分{s.teacherComment ? ` · ${s.teacherComment}` : ''}
                            </div>
                          )}
                        </div>
                        {s.status === 'GRADED' ? (
                          <span style={{ fontSize: 11.5, color: '#34c759', display: 'flex', alignItems: 'center', gap: 4 }}>
                            <CheckCircle2 size={13} /> 已评分
                          </span>
                        ) : (
                          <span style={{ fontSize: 11.5, color: '#f59e0b', display: 'flex', alignItems: 'center', gap: 4 }}>
                            <AlertCircle size={13} /> 待评分
                          </span>
                        )}
                        <button
                          className="btn btn-secondary"
                          style={{ height: 30, padding: '0 12px', fontSize: 12, gap: 4 }}
                          onClick={() => {
                            setErrorMsg('')
                            setGradeTarget(s)
                            setGradeForm({ score: s.score != null ? String(s.score) : '', comment: s.teacherComment || '' })
                          }}
                        >
                          <Award size={12} />
                          {s.status === 'GRADED' ? '改分' : '评分'}
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {unsubmitted.length > 0 && (
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    未提交（{unsubmitted.length}）：{unsubmitted.map((s) => s.studentName).join('、')}
                  </div>
                )}

                {errorMsg && <div style={{ fontSize: 12.5, color: 'var(--error)' }}>{errorMsg}</div>}

                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                  <button
                    className="btn btn-danger"
                    style={{ height: 36, padding: '0 14px', gap: 5, fontSize: 12.5 }}
                    disabled={deleteMutation.isPending}
                    onClick={async () => {
                      const ok = await feedback.confirm({
                        title: '删除作业',
                        message: `删除作业「${detail.assignment.title}」及其全部提交记录？`,
                        danger: true,
                        confirmText: '删除',
                      })
                      if (ok) {
                        deleteMutation.mutate(detail.assignment.id)
                      }
                    }}
                  >
                    <Trash2 size={13} /> 删除作业
                  </button>
                  <button className="btn btn-secondary" style={{ height: 36, padding: '0 18px' }} onClick={() => setDetailId(null)}>
                    关闭
                  </button>
                </div>
              </div>
            )}
          </AppleModal>
        )}
      </AnimatePresence>

      {/* 评分 */}
      <AnimatePresence>
        {gradeTarget && (
          <AppleModal
            title={`评分 · ${gradeTarget.studentName || `学生${gradeTarget.studentId}`}`}
            icon={Award}
            onClose={() => setGradeTarget(null)}
            width={440}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                作品：{gradeTarget.projectName || '—'}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <label style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)' }}>评分（0-100）*</label>
                <input
                  type="number" min={0} max={100} value={gradeForm.score}
                  onChange={(e) => setGradeForm((p) => ({ ...p, score: e.target.value }))}
                  placeholder="例如：90"
                  style={{ ...inputStyle, fontFamily: 'var(--font-mono)' }}
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <label style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)' }}>评语（可选）</label>
                <textarea
                  value={gradeForm.comment}
                  onChange={(e) => setGradeForm((p) => ({ ...p, comment: e.target.value }))}
                  placeholder="给学生一些改进建议"
                  rows={3}
                  style={{ ...inputStyle, height: 'auto', padding: '10px 12px', resize: 'vertical', fontFamily: 'inherit' }}
                />
              </div>
              {errorMsg && <div style={{ fontSize: 12.5, color: 'var(--error)' }}>{errorMsg}</div>}
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                <button className="btn btn-secondary" style={{ height: 38, padding: '0 18px' }} onClick={() => setGradeTarget(null)}>取消</button>
                <button
                  className="btn btn-primary" style={{ height: 38, padding: '0 18px', gap: 6 }}
                  disabled={gradeMutation.isPending}
                  onClick={() => {
                    const score = Number(gradeForm.score)
                    if (!Number.isFinite(score) || score < 0 || score > 100) {
                      setErrorMsg('评分需在 0-100 之间')
                      return
                    }
                    gradeMutation.mutate({ id: gradeTarget.id, score, comment: gradeForm.comment.trim() })
                  }}
                >
                  {gradeMutation.isPending ? <Spinner size="sm" /> : <CheckCircle2 size={14} />}
                  保存评分
                </button>
              </div>
            </div>
          </AppleModal>
        )}
      </AnimatePresence>
    </div>
  )
}
