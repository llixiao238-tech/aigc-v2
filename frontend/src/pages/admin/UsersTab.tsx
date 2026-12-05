import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Coins, UserPlus, Users, Upload, FileDown, KeyRound } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import { api } from '../../api/client'
import { parseCsv, downloadCsv } from '../../lib/csv'
import { Spinner } from '../../components/motion'
import { AppleModal, EmptyState, SectionCard } from '../../components/ui/apple-ui'
import { feedback } from '../../components/ui/feedback'
import { AdminSelect } from './AdminSelect'
import { useAuth } from '../../stores/auth'
import type { UserAccount } from './types'

/* ============================ 用户管理 Tab（仅平台管理员） ============================ */

type Role = 'STUDENT' | 'TEACHER' | 'ADMIN'

const ROLE_META: Record<Role, { label: string; bg: string; color: string }> = {
  STUDENT: { label: '学生', bg: 'rgba(96,165,250,0.12)', color: '#60a5fa' },
  TEACHER: { label: '教师', bg: 'rgba(52,199,89,0.12)', color: '#34c759' },
  ADMIN: { label: '平台管理员', bg: 'rgba(255,149,0,0.12)', color: '#ff9500' },
}

function RoleBadge({ role }: { role: string }) {
  const meta = ROLE_META[role as Role] || { label: role, bg: 'var(--bg-hover)', color: 'var(--text-secondary)' }
  return (
    <span
      style={{
        display: 'inline-block',
        background: meta.bg,
        color: meta.color,
        fontWeight: 600,
        padding: '3px 10px',
        borderRadius: 9999,
        fontSize: 11.5,
      }}
    >
      {meta.label}
    </span>
  )
}

export function UsersTab() {
  const queryClient = useQueryClient()
  const { userId: currentUserId } = useAuth()
  const [roleFilter, setRoleFilter] = useState('')
  // ADM-03：账号搜索
  const [searchInput, setSearchInput] = useState('')
  const [createModal, setCreateModal] = useState(false)
  const [form, setForm] = useState({ username: '', password: '', role: 'TEACHER' as Role, tokenBalance: '' })
  const [errorMsg, setErrorMsg] = useState('')
  const [tokenModal, setTokenModal] = useState<UserAccount | null>(null)
  const [tokenForm, setTokenForm] = useState<{ mode: 'ADD' | 'SUBTRACT' | 'SET'; amount: string; note: string }>({
    mode: 'ADD',
    amount: '',
    note: '',
  })
  const [tokenError, setTokenError] = useState('')
  const [batchOpen, setBatchOpen] = useState(false)
  const [batchText, setBatchText] = useState('')
  const [batchImporting, setBatchImporting] = useState(false)
  const [batchLog, setBatchLog] = useState<{ ok: number; failed: string[] } | null>(null)
  const [resetTarget, setResetTarget] = useState<UserAccount | null>(null)
  const [resetPassword, setResetPassword] = useState('')
  const [resetError, setResetError] = useState('')
  const [resetSubmitting, setResetSubmitting] = useState(false)

  const handleBatchCreate = async () => {
    const rows = parseCsv(batchText)
    if (rows.length === 0) return
    setBatchImporting(true)
    setBatchLog(null)
    let ok = 0
    const failed: string[] = []
    for (const row of rows) {
      const username = (row[0] || '').trim()
      if (!username || username.startsWith('#')) continue
      const password = (row[1] || '').trim() || 'Aicg@123456'
      const normalized = (row[2] || 'STUDENT').trim().toUpperCase()
      const role: Role =
        normalized === 'TEACHER' || normalized === 'ADMIN' ? normalized : 'STUDENT'
      const balance = Number(row[3] || 0)
      try {
        await api('/api/admin/users', {
          method: 'POST',
          body: JSON.stringify({
            username,
            password,
            role,
            tokenBalance: Number.isFinite(balance) ? balance : 0,
          }),
        })
        ok++
      } catch (err: any) {
        failed.push(`${username}：${err?.message || '创建失败'}`)
      }
    }
    setBatchImporting(false)
    setBatchLog({ ok, failed })
    queryClient.invalidateQueries({ queryKey: ['admin-users'] })
  }

  const handleExportUsers = () => {
    downloadCsv('用户账号清单.csv', [
      ['用户名', '角色', '积分余额', '用户ID'],
      ...(users || []).map((u) => [u.username, u.role, u.tokenBalance, u.id] as (string | number)[]),
    ])
  }

  const handleResetPassword = async () => {
    if (!resetTarget) return
    if (resetPassword.length < 6) {
      setResetError('新密码长度不能少于 6 位')
      return
    }
    setResetSubmitting(true)
    setResetError('')
    try {
      await api(`/api/admin/users/${resetTarget.id}/password`, {
        method: 'POST',
        body: JSON.stringify({ newPassword: resetPassword }),
      })
      setResetTarget(null)
      setResetPassword('')
    } catch (err: any) {
      setResetError(err?.message || '重置失败，请稍后重试')
    } finally {
      setResetSubmitting(false)
    }
  }

  const { data: users, isLoading } = useQuery({
    queryKey: ['admin-users'],
    queryFn: () => api<UserAccount[]>('/api/admin/users'),
  })

  const createMutation = useMutation({
    mutationFn: (payload: { username: string; password: string; role: Role; tokenBalance: number }) =>
      api('/api/admin/users', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => {
      setCreateModal(false)
      setForm({ username: '', password: '', role: 'TEACHER', tokenBalance: '' })
      setErrorMsg('')
      queryClient.invalidateQueries({ queryKey: ['admin-users'] })
    },
    onError: (err: any) => setErrorMsg(err?.message || '创建失败'),
  })

  const changeRoleMutation = useMutation({
    mutationFn: ({ id, role }: { id: number; role: Role }) =>
      api(`/api/admin/users/${id}/role`, { method: 'PUT', body: JSON.stringify({ role }) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin-users'] }),
  })

  const adjustMutation = useMutation({
    mutationFn: ({ id, amount, mode, note }: { id: number; amount: number; mode: string; note: string }) =>
      api(`/api/admin/users/${id}/tokens`, { method: 'POST', body: JSON.stringify({ amount, mode, note }) }),
    onSuccess: () => {
      setTokenModal(null)
      setTokenForm({ mode: 'ADD', amount: '', note: '' })
      setTokenError('')
      queryClient.invalidateQueries({ queryKey: ['admin-users'] })
    },
    onError: (err: any) => setTokenError(err?.message || '操作失败'),
  })

  const setDisabledMutation = useMutation({
    mutationFn: ({ id, disabled }: { id: number; disabled: boolean }) =>
      api(`/api/admin/users/${id}/disabled`, { method: 'PUT', body: JSON.stringify({ disabled }) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin-users'] }),
    onError: (err: any) => setErrorMsg(err?.message || '操作失败'),
  })

  const keyword = searchInput.trim().toLowerCase()
  const filtered = (users || []).filter(
    (u) =>
      (!roleFilter || u.role === roleFilter) &&
      (!keyword || u.username.toLowerCase().includes(keyword) || String(u.id).includes(keyword)),
  )

  const handleCreate = () => {
    if (!form.username.trim() || !form.password) {
      setErrorMsg('请填写用户名和密码')
      return
    }
    createMutation.mutate({
      username: form.username.trim(),
      password: form.password,
      role: form.role,
      tokenBalance: form.tokenBalance ? Number(form.tokenBalance) : 0,
    })
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Filters */}
      <SectionCard padding={14}>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
          <label style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>筛选</label>
          <input
            className="input"
            style={{ width: 180, height: 34 }}
            placeholder="搜索用户名 / ID"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
          <AdminSelect
            value={roleFilter}
            onChange={setRoleFilter}
            placeholder="全部角色..."
            style={{ width: 160 }}
            options={[
              { value: '', label: '全部角色' },
              { value: 'STUDENT', label: '学生' },
              { value: 'TEACHER', label: '教师' },
              { value: 'ADMIN', label: '平台管理员' },
            ]}
          />
          <div style={{ marginLeft: 'auto', fontSize: 12.5, color: 'var(--text-muted)' }}>
            共 {filtered.length} 个账户
          </div>
          <button
            className="btn btn-secondary"
            style={{ height: 34, padding: '0 12px', gap: 6 }}
            onClick={() => {
              setBatchOpen(true)
              setBatchLog(null)
            }}
          >
            <Upload size={14} />
            批量开通
          </button>
          <button
            className="btn btn-secondary"
            style={{ height: 34, padding: '0 12px', gap: 6 }}
            onClick={handleExportUsers}
            disabled={!users || users.length === 0}
          >
            <FileDown size={14} />
            导出清单
          </button>
          <button
            className="btn btn-primary"
            style={{ height: 34, padding: '0 14px', gap: 6 }}
            onClick={() => { setCreateModal(true); setErrorMsg('') }}
          >
            <UserPlus size={14} />
            开通账号
          </button>
        </div>
      </SectionCard>

      {/* User table */}
      <SectionCard title="用户列表" padding={0}>
        {isLoading ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: '60px 0', color: 'var(--text-muted)' }}>
            <Spinner />
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState icon={Users} title="暂无用户" desc="点击右上角开通教师或学生账号" />
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr className="admin-table-row" style={{ background: 'var(--bg-secondary)' }}>
                {['用户名', '角色', '积分余额', '最近登录', '状态', '积分操作', '角色调整', '密码'].map((h, i) => (
                  <th
                    key={h}
                    style={{
                      padding: '12px 16px',
                      textAlign: i === 2 ? 'right' : 'left',
                      fontWeight: 600,
                      color: 'var(--text-secondary)',
                      fontSize: 12,
                      borderBottom: '1px solid var(--border-default)',
                    }}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map((u) => (
                <tr key={u.id} className="admin-table-row" style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                  <td style={{ padding: '12px 16px', fontWeight: 600 }}>
                    {u.username}
                    {u.id === currentUserId && (
                      <span style={{ fontSize: 11, color: 'var(--text-muted)', marginLeft: 8 }}>（当前登录）</span>
                    )}
                  </td>
                  <td style={{ padding: '12px 16px' }}>
                    <RoleBadge role={u.role} />
                  </td>
                  <td style={{ padding: '12px 16px', textAlign: 'right', fontFamily: 'var(--font-mono)', fontWeight: 700 }}>
                    {(u.tokenBalance || 0).toLocaleString()}
                  </td>
                  <td style={{ padding: '12px 16px', fontSize: 12, color: 'var(--text-muted)' }}>
                    {(u as any).lastLoginAt
                      ? new Date((u as any).lastLoginAt).toLocaleString('zh-CN', { hour12: false })
                      : '从未登录'}
                  </td>
                  <td style={{ padding: '12px 16px' }}>
                    {(u as any).disabled ? (
                      <span className="tag" style={{ background: 'var(--error-light)', color: 'var(--error)', fontWeight: 600 }}>已禁用</span>
                    ) : (
                      <span className="tag" style={{ background: 'var(--success-light)', color: 'var(--success)' }}>正常</span>
                    )}
                  </td>
                  <td style={{ padding: '10px 16px' }}>
                    <button
                      className="btn btn-secondary"
                      style={{ height: 30, padding: '0 12px', gap: 5, fontSize: 12.5 }}
                      onClick={() => {
                        setTokenModal(u)
                        setTokenForm({ mode: 'ADD', amount: '', note: '' })
                        setTokenError('')
                      }}
                    >
                      <Coins size={13} />
                      分配积分
                    </button>
                  </td>
                  <td style={{ padding: '10px 16px' }}>
                    {u.id === currentUserId ? (
                      <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>—</span>
                    ) : (
                      <AdminSelect
                        value={u.role}
                        onChange={(role: string) => changeRoleMutation.mutate({ id: u.id, role: role as Role })}
                        style={{ width: 150, height: 32 }}
                        options={[
                          { value: 'STUDENT', label: '学生' },
                          { value: 'TEACHER', label: '教师' },
                          { value: 'ADMIN', label: '平台管理员' },
                        ]}
                      />
                    )}
                  </td>
                  <td style={{ padding: '10px 16px', display: 'flex', gap: 6 }}>
                    <button
                      className="btn btn-secondary"
                      style={{ height: 30, padding: '0 12px', gap: 5, fontSize: 12.5 }}
                      onClick={() => {
                        setResetTarget(u)
                        setResetPassword('')
                        setResetError('')
                      }}
                    >
                      <KeyRound size={13} />
                      重置密码
                    </button>
                    {u.id !== currentUserId && (
                      <button
                        className="btn btn-ghost"
                        style={{
                          height: 30,
                          padding: '0 12px',
                          gap: 5,
                          fontSize: 12.5,
                          color: (u as any).disabled ? 'var(--success)' : 'var(--error)',
                        }}
                        disabled={setDisabledMutation.isPending}
                        onClick={async () => {
                          const next = !(u as any).disabled
                          const tip = next
                            ? `确认禁用账号「${u.username}」？禁用后该用户会立即被登出且无法登录。`
                            : `确认恢复账号「${u.username}」的登录权限？`
                          const ok = await feedback.confirm({
                            title: next ? '禁用账号' : '恢复账号',
                            message: tip,
                          })
                          if (ok) {
                            setDisabledMutation.mutate({ id: u.id, disabled: next })
                          }
                        }}
                      >
                        {(u as any).disabled ? '启用' : '禁用'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </SectionCard>

      {/* Create modal */}
      <AnimatePresence>
        {createModal && (
          <AppleModal title="开通账号" icon={UserPlus} onClose={() => setCreateModal(false)} width={440}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <label style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)' }}>
                  用户名<span style={{ color: 'var(--error)', marginLeft: 3 }}>*</span>
                </label>
                <input
                  type="text"
                  value={form.username}
                  onChange={(e) => setForm({ ...form, username: e.target.value })}
                  placeholder="2-20 个字符"
                  style={{
                    height: 40, padding: '0 12px', fontSize: 14,
                    border: '1px solid var(--border-strong)', borderRadius: 10,
                    background: 'var(--bg-card)', color: 'var(--text-primary)', outline: 'none',
                  }}
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <label style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)' }}>
                  密码<span style={{ color: 'var(--error)', marginLeft: 3 }}>*</span>
                </label>
                <input
                  type="password"
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  placeholder="不少于 6 位"
                  style={{
                    height: 40, padding: '0 12px', fontSize: 14,
                    border: '1px solid var(--border-strong)', borderRadius: 10,
                    background: 'var(--bg-card)', color: 'var(--text-primary)', outline: 'none',
                  }}
                />
              </div>
              <div style={{ display: 'flex', gap: 12 }}>
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <label style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)' }}>角色</label>
                  <AdminSelect
                    value={form.role}
                    onChange={(role: string) => setForm({ ...form, role: role as Role })}
                    style={{ height: 40 }}
                    options={[
                      { value: 'TEACHER', label: '教师' },
                      { value: 'STUDENT', label: '学生' },
                      { value: 'ADMIN', label: '平台管理员' },
                    ]}
                  />
                </div>
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <label style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)' }}>初始积分</label>
                  <input
                    type="number"
                    value={form.tokenBalance}
                    onChange={(e) => setForm({ ...form, tokenBalance: e.target.value })}
                    placeholder="默认 0"
                    min={0}
                    style={{
                      height: 40, padding: '0 12px', fontSize: 14,
                      border: '1px solid var(--border-strong)', borderRadius: 10,
                      background: 'var(--bg-card)', color: 'var(--text-primary)', outline: 'none',
                      fontFamily: 'var(--font-mono)',
                    }}
                  />
                </div>
              </div>
              {errorMsg && <div style={{ fontSize: 12.5, color: 'var(--error)' }}>{errorMsg}</div>}
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                <button className="btn btn-secondary" style={{ height: 38, padding: '0 18px' }} onClick={() => setCreateModal(false)}>取消</button>
                <button
                  className="btn btn-primary"
                  style={{ height: 38, padding: '0 18px' }}
                  disabled={createMutation.isPending || !form.username.trim() || !form.password}
                  onClick={handleCreate}
                >
                  {createMutation.isPending ? '创建中...' : '创建'}
                </button>
              </div>
            </div>
          </AppleModal>
        )}
      </AnimatePresence>

      {/* Assign tokens modal */}
      <AnimatePresence>
        {tokenModal && (
          <AppleModal title="分配积分" icon={Coins} onClose={() => setTokenModal(null)} width={440}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                账户：<strong style={{ color: 'var(--text-primary)' }}>{tokenModal.username}</strong>
                <span style={{ marginLeft: 12 }}>
                  当前余额：
                  <strong style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-primary)' }}>
                    {(tokenModal.tokenBalance || 0).toLocaleString()}
                  </strong>
                </span>
              </div>
              <div style={{ display: 'flex', gap: 12 }}>
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <label style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)' }}>方式</label>
                  <AdminSelect
                    value={tokenForm.mode}
                    onChange={(mode: string) =>
                      setTokenForm({ ...tokenForm, mode: mode as 'ADD' | 'SUBTRACT' | 'SET' })
                    }
                    style={{ height: 40 }}
                    options={[
                      { value: 'ADD', label: '增加积分' },
                      { value: 'SUBTRACT', label: '扣减积分' },
                      { value: 'SET', label: '设为指定值' },
                    ]}
                  />
                </div>
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <label style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)' }}>
                    数量<span style={{ color: 'var(--error)', marginLeft: 3 }}>*</span>
                  </label>
                  <input
                    type="number"
                    value={tokenForm.amount}
                    onChange={(e) => setTokenForm({ ...tokenForm, amount: e.target.value })}
                    placeholder="请输入积分数量"
                    min={0}
                    style={{
                      height: 40, padding: '0 12px', fontSize: 14,
                      border: '1px solid var(--border-strong)', borderRadius: 10,
                      background: 'var(--bg-card)', color: 'var(--text-primary)', outline: 'none',
                      fontFamily: 'var(--font-mono)',
                    }}
                  />
                </div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <label style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)' }}>备注</label>
                <input
                  type="text"
                  value={tokenForm.note}
                  onChange={(e) => setTokenForm({ ...tokenForm, note: e.target.value })}
                  placeholder="可选，如：教学课时发放"
                  style={{
                    height: 40, padding: '0 12px', fontSize: 14,
                    border: '1px solid var(--border-strong)', borderRadius: 10,
                    background: 'var(--bg-card)', color: 'var(--text-primary)', outline: 'none',
                  }}
                />
              </div>
              {tokenError && <div style={{ fontSize: 12.5, color: 'var(--error)' }}>{tokenError}</div>}
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                <button className="btn btn-secondary" style={{ height: 38, padding: '0 18px' }} onClick={() => setTokenModal(null)}>取消</button>
                <button
                  className="btn btn-primary"
                  style={{ height: 38, padding: '0 18px' }}
                  disabled={adjustMutation.isPending || tokenForm.amount === ''}
                  onClick={() => {
                    const amount = Number(tokenForm.amount)
                    if (!Number.isFinite(amount) || amount < 0) {
                      setTokenError('请输入不小于 0 的积分数量')
                      return
                    }
                    adjustMutation.mutate({ id: tokenModal.id, amount, mode: tokenForm.mode, note: tokenForm.note })
                  }}
                >
                  {adjustMutation.isPending ? '处理中...' : '确认'}
                </button>
              </div>
            </div>
          </AppleModal>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {resetTarget && (
          <AppleModal
            title={`重置密码 · ${resetTarget.username}`}
            icon={KeyRound}
            onClose={() => !resetSubmitting && setResetTarget(null)}
            width={440}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.7 }}>
                重置后该用户下次登录需再次修改密码。请通过安全渠道告知新密码。
              </div>
              <input
                type="text"
                value={resetPassword}
                onChange={(e) => setResetPassword(e.target.value)}
                placeholder="输入新密码（至少 6 位）"
                autoFocus
                style={{
                  height: 40,
                  padding: '0 12px',
                  fontSize: 14,
                  border: '1px solid var(--border-strong)',
                  borderRadius: 10,
                  background: 'var(--bg-card)',
                  color: 'var(--text-primary)',
                  outline: 'none',
                  fontFamily: 'var(--font-mono)',
                }}
              />
              {resetError && <div style={{ fontSize: 12.5, color: 'var(--error)' }}>{resetError}</div>}
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                <button className="btn btn-secondary" disabled={resetSubmitting} onClick={() => setResetTarget(null)}>
                  取消
                </button>
                <button className="btn btn-primary" disabled={resetSubmitting || !resetPassword} onClick={handleResetPassword}>
                  {resetSubmitting ? '重置中…' : '确认重置'}
                </button>
              </div>
            </div>
          </AppleModal>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {batchOpen && (
          <AppleModal title="批量开通账号" icon={Upload} onClose={() => !batchImporting && setBatchOpen(false)} width={600}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.7 }}>
                每行一个账号，格式：<b>用户名,密码,角色,初始积分</b>。角色可填 STUDENT / TEACHER / ADMIN（默认 STUDENT），
                密码省略时使用默认密码 Aicg@123456，开通后首次登录会提示修改。
              </div>
              <textarea
                value={batchText}
                onChange={(e) => setBatchText(e.target.value)}
                rows={9}
                placeholder={'2024stu01,123456,STUDENT,5000\n2024stu02,123456,STUDENT,5000\nteacher01,123456,TEACHER,0'}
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

              {batchLog && (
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
                    成功开通 {batchLog.ok} 个账号
                    {batchLog.failed.length > 0 && `，失败 ${batchLog.failed.length} 个`}
                  </div>
                  {batchLog.failed.length > 0 && (
                    <div style={{ marginTop: 6, color: 'var(--error)', maxHeight: 120, overflow: 'auto' }}>
                      {batchLog.failed.map((line, i) => (
                        <div key={i}>{line}</div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button className="btn btn-secondary" disabled={batchImporting} onClick={() => setBatchOpen(false)}>
                  关闭
                </button>
                <button
                  className="btn btn-primary"
                  disabled={batchImporting || !batchText.trim()}
                  onClick={handleBatchCreate}
                >
                  {batchImporting ? '开通中…' : '开始开通'}
                </button>
              </div>
            </div>
          </AppleModal>
        )}
      </AnimatePresence>
    </div>
  )
}
