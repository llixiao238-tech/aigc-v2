import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  BookOpen, Plus, ChevronRight, Pencil, Trash2, Check, AlertCircle,
} from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { api } from '../../api/client'
import { Spinner } from '../../components/motion'
import { AppleModal, EmptyState, SectionCard } from '../../components/ui/apple-ui'
import type { ClassGroup, Course } from './types'

/* ============================ 课程列表面板（班级详情内） ============================ */

export function CoursesPanel({ classGroup, onOpenCourse }: {
  classGroup: ClassGroup
  onOpenCourse: (course: Course) => void
}) {
  const queryClient = useQueryClient()
  const [createModal, setCreateModal] = useState(false)
  const [createForm, setCreateForm] = useState({ name: '', description: '' })
  const [editModal, setEditModal] = useState<Course | null>(null)
  const [editForm, setEditForm] = useState({ name: '', description: '' })
  const [deleteModal, setDeleteModal] = useState<Course | null>(null)
  const [errorMsg, setErrorMsg] = useState('')

  const { data: courses, isLoading } = useQuery({
    queryKey: ['admin-courses', classGroup.id],
    queryFn: () => api<Course[]>(`/api/admin/classes/${classGroup.id}/courses`),
  })

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['admin-courses', classGroup.id] })

  const createMutation = useMutation({
    mutationFn: (payload: { name: string; description?: string }) =>
      api(`/api/admin/classes/${classGroup.id}/courses`, { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => {
      setCreateModal(false)
      setCreateForm({ name: '', description: '' })
      invalidate()
    },
    onError: (err: any) => setErrorMsg(err?.message || '创建失败'),
  })

  const updateMutation = useMutation({
    mutationFn: ({ id, name, description }: { id: number; name: string; description?: string }) =>
      api(`/api/admin/courses/${id}`, { method: 'PUT', body: JSON.stringify({ name, description }) }),
    onSuccess: () => {
      setEditModal(null)
      invalidate()
    },
    onError: (err: any) => setErrorMsg(err?.message || '保存失败'),
  })

  const deleteMutation = useMutation({
    mutationFn: (id: number) => api(`/api/admin/courses/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setDeleteModal(null)
      invalidate()
    },
    onError: (err: any) => setErrorMsg(err?.message || '删除失败'),
  })

  const openCreate = () => {
    setCreateForm({ name: '', description: '' })
    setErrorMsg('')
    setCreateModal(true)
  }

  const courseList = courses || []

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <style>{`
        .course-row .course-actions { opacity: 0; transition: opacity 180ms ease; }
        .course-row:hover .course-actions { opacity: 1; }
        .course-row .course-actions.always { opacity: 1; }
      `}</style>

      <SectionCard
        title="班级课程"
        extra={
          <button
            className="btn btn-primary"
            style={{ height: 34, padding: '0 14px', gap: 6 }}
            onClick={openCreate}
          >
            <Plus size={14} />
            创建课程
          </button>
        }
      >
        {isLoading ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: '60px 0', color: 'var(--text-muted)' }}>
            <Spinner />
          </div>
        ) : courseList.length === 0 ? (
          <EmptyState
            icon={BookOpen}
            title="暂无课程"
            desc="创建第一门课程（如《AIGC 视频创作》），再为课程排课时表"
          />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {courseList.map((course) => (
              <CourseCard
                key={course.id}
                course={course}
                onOpen={() => onOpenCourse(course)}
                onEdit={() => { setEditModal(course); setEditForm({ name: course.name, description: course.description || '' }); setErrorMsg('') }}
                onDelete={() => { setDeleteModal(course); setErrorMsg('') }}
              />
            ))}
          </div>
        )}
      </SectionCard>

      {/* Create modal */}
      <AnimatePresence>
        {createModal && (
          <AppleModal title={`创建课程 · ${classGroup.name}`} icon={Plus} onClose={() => setCreateModal(false)} width={460}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <label style={labelStyle}>
                  课程名称<span style={{ color: 'var(--error)', marginLeft: 3 }}>*</span>
                </label>
                <input
                  type="text" value={createForm.name}
                  onChange={(e) => setCreateForm(p => ({ ...p, name: e.target.value }))}
                  placeholder="例如：AIGC 视频创作"
                  style={inputStyle}
                  autoFocus
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <label style={labelStyle}>课程简介（可选）</label>
                <textarea
                  value={createForm.description}
                  onChange={(e) => setCreateForm(p => ({ ...p, description: e.target.value }))}
                  placeholder="一句话介绍课程内容与目标"
                  style={{ ...inputStyle, height: 76, padding: '10px 12px', resize: 'none', lineHeight: 1.6 }}
                />
              </div>
              {errorMsg && <div style={{ fontSize: 12.5, color: 'var(--error)' }}>{errorMsg}</div>}
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                <button className="btn btn-secondary" style={{ height: 38, padding: '0 18px' }} onClick={() => setCreateModal(false)}>取消</button>
                <button
                  className="btn btn-primary" style={{ height: 38, padding: '0 18px', gap: 6 }}
                  disabled={createMutation.isPending || !createForm.name.trim()}
                  onClick={() => {
                    if (!createForm.name.trim()) { setErrorMsg('课程名称不能为空'); return }
                    createMutation.mutate({ name: createForm.name.trim(), description: createForm.description.trim() || undefined })
                  }}
                >
                  <Check size={14} />
                  {createMutation.isPending ? '创建中...' : '创建'}
                </button>
              </div>
            </div>
          </AppleModal>
        )}
      </AnimatePresence>

      {/* Edit modal */}
      <AnimatePresence>
        {editModal && (
          <AppleModal title={`编辑课程 · ${editModal.name}`} icon={Pencil} onClose={() => setEditModal(null)} width={460}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <label style={labelStyle}>课程名称</label>
                <input
                  type="text" value={editForm.name}
                  onChange={(e) => setEditForm(p => ({ ...p, name: e.target.value }))}
                  style={inputStyle} autoFocus
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <label style={labelStyle}>课程简介</label>
                <textarea
                  value={editForm.description}
                  onChange={(e) => setEditForm(p => ({ ...p, description: e.target.value }))}
                  style={{ ...inputStyle, height: 76, padding: '10px 12px', resize: 'none', lineHeight: 1.6 }}
                />
              </div>
              {errorMsg && <div style={{ fontSize: 12.5, color: 'var(--error)' }}>{errorMsg}</div>}
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                <button className="btn btn-secondary" style={{ height: 38, padding: '0 18px' }} onClick={() => setEditModal(null)}>取消</button>
                <button
                  className="btn btn-primary" style={{ height: 38, padding: '0 18px', gap: 6 }}
                  disabled={updateMutation.isPending || !editForm.name.trim()}
                  onClick={() => {
                    if (!editForm.name.trim()) { setErrorMsg('课程名称不能为空'); return }
                    updateMutation.mutate({ id: editModal.id, name: editForm.name.trim(), description: editForm.description.trim() || undefined })
                  }}
                >
                  <Check size={14} />
                  {updateMutation.isPending ? '保存中...' : '保存'}
                </button>
              </div>
            </div>
          </AppleModal>
        )}
      </AnimatePresence>

      {/* Delete confirm modal */}
      <AnimatePresence>
        {deleteModal && (
          <AppleModal title={`删除课程 · ${deleteModal.name}`} icon={AlertCircle} onClose={() => setDeleteModal(null)} width={420}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ fontSize: 13.5, color: 'var(--text-secondary)', lineHeight: 1.8 }}>
                确认删除课程 <strong style={{ color: 'var(--text-primary)' }}>{deleteModal.name}</strong>？
                {deleteModal.lessonCount ? (
                  <>
                    <br />· 将一并删除 {deleteModal.lessonCount - (deleteModal.dispatchedCount || 0)} 节待发放课时
                    <br />· 已发放课时的课程不可删除
                  </>
                ) : (
                  <><br />· 该课程暂无课时</>
                )}
              </div>
              {errorMsg && <div style={{ fontSize: 12.5, color: 'var(--error)' }}>{errorMsg}</div>}
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                <button className="btn btn-secondary" style={{ height: 38, padding: '0 18px' }} onClick={() => setDeleteModal(null)}>取消</button>
                <button
                  className="btn btn-primary" style={{ height: 38, padding: '0 18px', gap: 6, background: 'var(--error)', borderColor: 'var(--error)' }}
                  disabled={deleteMutation.isPending}
                  onClick={() => deleteMutation.mutate(deleteModal.id)}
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

/* ============================ 课程卡片 ============================ */

function CourseCard({ course, onOpen, onEdit, onDelete }: {
  course: Course
  onOpen: () => void
  onEdit: () => void
  onDelete: () => void
}) {
  const total = course.lessonCount || 0
  const done = course.dispatchedCount || 0
  const progress = total > 0 ? done / total : 0

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
      className="course-row"
      style={{
        display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap',
        padding: '14px 16px',
        border: '1px solid var(--border-subtle)', borderRadius: 12,
        background: 'var(--bg-card)',
        transition: 'box-shadow 200ms ease, border-color 200ms ease',
      }}
    >
      <button
        onClick={onOpen}
        style={{
          display: 'flex', alignItems: 'center', gap: 12, flex: 1, minWidth: 220,
          cursor: 'pointer', textAlign: 'left', flexWrap: 'wrap',
        }}
      >
        <div style={{
          width: 40, height: 40, borderRadius: 12, flexShrink: 0,
          background: 'var(--accent-light)', display: 'flex',
          alignItems: 'center', justifyContent: 'center',
        }}>
          <BookOpen size={18} color="var(--accent)" />
        </div>
        <div style={{ flex: 1, minWidth: 180 }}>
          <div style={{ fontSize: 14.5, fontWeight: 700 }}>{course.name}</div>
          {course.description && (
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 420 }}>
              {course.description}
            </div>
          )}
        </div>
      </button>

      {/* 课时进度 */}
      <button onClick={onOpen} style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer' }}>
        <div style={{ width: 92 }}>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, marginBottom: 4 }}>
            课时 {done}/{total}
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
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, color: 'var(--text-muted)', fontSize: 12.5 }}>
          课时表
          <ChevronRight size={15} />
        </div>
      </button>

      {/* hover 操作 */}
      <div className={`course-actions ${total === 0 ? 'always' : ''}`} style={{ display: 'flex', gap: 6 }}>
        <button className="btn btn-ghost" style={{ height: 30, padding: '0 10px', fontSize: 12 }} onClick={onEdit} title="编辑课程">
          <Pencil size={12} />
        </button>
        <button className="btn btn-ghost" style={{ height: 30, padding: '0 10px', fontSize: 12, color: 'var(--error)' }} onClick={onDelete} title="删除课程">
          <Trash2 size={12} />
        </button>
      </div>
    </motion.div>
  )
}

/* ============================ 共享样式 ============================ */

const labelStyle: React.CSSProperties = {
  fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)',
}

const inputStyle: React.CSSProperties = {
  height: 40, padding: '0 12px', fontSize: 14,
  border: '1px solid var(--border-strong)', borderRadius: 10,
  background: 'var(--bg-card)', color: 'var(--text-primary)', outline: 'none',
}
