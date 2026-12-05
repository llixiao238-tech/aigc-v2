import { useMemo, useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Check, X, Coins } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import { api } from '../../api/client'
import { Spinner } from '../../components/motion'
import { AppleModal, EmptyState, SectionCard } from '../../components/ui/apple-ui'
import { formatTime } from './types'

/* ============================ 审批管理 Tab（管理后台） ============================ */

interface TokenRequest {
  id: string
  amount?: number
  requestedAmount?: number
  reason?: string
  status?: string
  applicantUsername?: string
  username?: string
  grantedAmount?: number
  reviewComment?: string
  createdAt?: string
  reviewedAt?: string
}

function RequestStatusBadge({ status }: { status?: string }) {
  const map: Record<string, { label: string; bg: string; color: string }> = {
    PENDING: { label: '待审批', bg: 'rgba(255,149,0,0.12)', color: '#ff9500' },
    APPROVED: { label: '已批准', bg: 'rgba(52,199,89,0.12)', color: '#34c759' },
    REJECTED: { label: '已拒绝', bg: 'rgba(255,59,48,0.12)', color: '#ff3b30' },
  }
  const s = map[status || ''] || { label: status || '-', bg: 'var(--bg-hover)', color: 'var(--text-secondary)' }
  return (
    <span
      style={{
        display: 'inline-block',
        background: s.bg,
        color: s.color,
        fontWeight: 600,
        padding: '4px 10px',
        borderRadius: 9999,
        fontSize: 11.5,
      }}
    >
      {s.label}
    </span>
  )
}

function extractRequests(data: unknown): TokenRequest[] {
  if (!data) return []
  if (Array.isArray(data)) return data as TokenRequest[]
  const obj = data as { items?: TokenRequest[]; data?: TokenRequest[]; list?: TokenRequest[] }
  return obj.items || obj.data || obj.list || []
}

function reqAmount(r: TokenRequest): number {
  return r.amount ?? r.requestedAmount ?? 0
}

function applicantName(r: TokenRequest): string {
  return r.applicantUsername || r.username || '-'
}

export function ApprovalTab() {
  const queryClient = useQueryClient()
  const [approveTarget, setApproveTarget] = useState<TokenRequest | null>(null)
  const [rejectTarget, setRejectTarget] = useState<TokenRequest | null>(null)
  const [grantedAmount, setGrantedAmount] = useState('')
  const [reviewComment, setReviewComment] = useState('')
  const [rejectComment, setRejectComment] = useState('')
  const [approveError, setApproveError] = useState('')
  const [rejectError, setRejectError] = useState('')

  const { data: pendingData, isLoading: pendingLoading } = useQuery({
    queryKey: ['admin-token-requests-pending'],
    queryFn: () => api<TokenRequest[]>('/api/admin/token-requests/pending'),
  })

  const { data: allData, isLoading: allLoading } = useQuery({
    queryKey: ['admin-token-requests-all'],
    queryFn: () => api<TokenRequest[]>('/api/admin/token-requests/all'),
  })

  const pending = useMemo(() => extractRequests(pendingData), [pendingData])
  const allRequests = useMemo(() => extractRequests(allData), [allData])

  const history = useMemo(() => allRequests.filter((r) => r.status && r.status !== 'PENDING'), [allRequests])

  const approveMutation = useMutation({
    mutationFn: (payload: { id: string; grantedAmount: number; reviewComment: string }) =>
      api(`/api/admin/token-requests/${payload.id}/approve`, {
        method: 'POST',
        body: JSON.stringify({ grantedAmount: payload.grantedAmount, reviewComment: payload.reviewComment }),
      }),
    onSuccess: () => {
      setApproveTarget(null)
      setGrantedAmount('')
      setReviewComment('')
      setApproveError('')
      queryClient.invalidateQueries({ queryKey: ['admin-token-requests-pending'] })
      queryClient.invalidateQueries({ queryKey: ['admin-token-requests-all'] })
    },
    onError: (err: any) => setApproveError(err?.message || '审批失败'),
  })

  const rejectMutation = useMutation({
    mutationFn: (payload: { id: string; reviewComment: string }) =>
      api(`/api/admin/token-requests/${payload.id}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reviewComment: payload.reviewComment }),
      }),
    onSuccess: () => {
      setRejectTarget(null)
      setRejectComment('')
      setRejectError('')
      queryClient.invalidateQueries({ queryKey: ['admin-token-requests-pending'] })
      queryClient.invalidateQueries({ queryKey: ['admin-token-requests-all'] })
    },
    onError: (err: any) => setRejectError(err?.message || '拒绝失败'),
  })

  const openApprove = (r: TokenRequest) => {
    setApproveTarget(r)
    setGrantedAmount(String(reqAmount(r)))
    setReviewComment('')
    setApproveError('')
  }

  const openReject = (r: TokenRequest) => {
    setRejectTarget(r)
    setRejectComment('')
    setRejectError('')
  }

  const handleApprove = () => {
    if (!approveTarget) return
    const amt = Number(grantedAmount)
    if (!grantedAmount || isNaN(amt) || amt <= 0) {
      setApproveError('请输入有效的发放数量')
      return
    }
    approveMutation.mutate({ id: approveTarget.id, grantedAmount: amt, reviewComment: reviewComment.trim() })
  }

  const handleReject = () => {
    if (!rejectTarget) return
    rejectMutation.mutate({ id: rejectTarget.id, reviewComment: rejectComment.trim() })
  }

  const renderRequestItem = (r: TokenRequest, actions?: React.ReactNode) => (
    <div
      key={r.id}
      style={{
        border: '1px solid var(--border-subtle)',
        borderRadius: 12,
        padding: 14,
        background: 'var(--bg-card)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Coins size={15} color="var(--accent)" />
          <span style={{ fontSize: 15, fontWeight: 700, fontFamily: 'var(--font-mono)' }}>
            {reqAmount(r).toLocaleString()}
          </span>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>积分</span>
        </div>
        <RequestStatusBadge status={r.status} />
        <span style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--text-muted)' }}>
          {formatTime(r.createdAt)}
        </span>
      </div>
      <div style={{ marginTop: 10, fontSize: 13, color: 'var(--text-secondary)' }}>
        <span style={{ fontWeight: 600, color: 'var(--text-muted)' }}>申请人：</span>
        {applicantName(r)}
      </div>
      {r.reason && (
        <div style={{ marginTop: 8, fontSize: 13, color: 'var(--text-secondary)' }}>
          <span style={{ fontWeight: 600, color: 'var(--text-muted)' }}>申请理由：</span>
          {r.reason}
        </div>
      )}
      {r.status === 'APPROVED' && (r.grantedAmount ?? 0) > 0 && (
        <div style={{ marginTop: 8, fontSize: 13, color: 'var(--text-secondary)' }}>
          <span style={{ fontWeight: 600, color: 'var(--text-muted)' }}>实际发放：</span>
          <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, color: '#34c759' }}>
            {(r.grantedAmount ?? 0).toLocaleString()}
          </span>
        </div>
      )}
      {r.reviewComment && (
        <div style={{ marginTop: 8, fontSize: 13, color: 'var(--text-secondary)' }}>
          <span style={{ fontWeight: 600, color: 'var(--text-muted)' }}>审批意见：</span>
          {r.reviewComment}
        </div>
      )}
      {actions && <div style={{ display: 'flex', gap: 10, marginTop: 14 }}>{actions}</div>}
    </div>
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Pending */}
      <SectionCard
        title="待审批"
        extra={<span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{pending.length} 条</span>}
      >
        {pendingLoading ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: '60px 0', color: 'var(--text-muted)' }}>
            <Spinner />
          </div>
        ) : pending.length === 0 ? (
          <EmptyState icon={Check} title="暂无待审批申请" desc="所有积分申请已处理完毕" />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {pending.map((r) =>
              renderRequestItem(
                r,
                <>
                  <button
                    className="btn btn-primary"
                    style={{ height: 32, padding: '0 14px', gap: 5, fontSize: 12.5 }}
                    onClick={() => openApprove(r)}
                  >
                    <Check size={13} />
                    批准
                  </button>
                  <button
                    className="btn btn-secondary"
                    style={{ height: 32, padding: '0 14px', gap: 5, fontSize: 12.5, color: 'var(--error)' }}
                    onClick={() => openReject(r)}
                  >
                    <X size={13} />
                    拒绝
                  </button>
                </>,
              ),
            )}
          </div>
        )}
      </SectionCard>

      {/* History */}
      <SectionCard title="审批历史">
        {allLoading ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: '60px 0', color: 'var(--text-muted)' }}>
            <Spinner />
          </div>
        ) : history.length === 0 ? (
          <EmptyState icon={Coins} title="暂无审批历史" desc="已处理的申请将在此展示" />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {history.map((r) => renderRequestItem(r))}
          </div>
        )}
      </SectionCard>

      {/* Approve modal */}
      <AnimatePresence>
        {approveTarget && (
          <AppleModal title="批准积分申请" icon={Check} onClose={() => setApproveTarget(null)} width={480}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <label style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)' }}>
                  发放数量<span style={{ color: 'var(--error)', marginLeft: 3 }}>*</span>
                </label>
                <input
                  type="number"
                  value={grantedAmount}
                  onChange={(e) => setGrantedAmount(e.target.value)}
                  placeholder="请输入实际发放的积分数量"
                  min={1}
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
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <label style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)' }}>
                  审批意见
                </label>
                <textarea
                  value={reviewComment}
                  onChange={(e) => setReviewComment(e.target.value)}
                  placeholder="选填"
                  rows={3}
                  style={{
                    padding: '10px 12px',
                    fontSize: 14,
                    border: '1px solid var(--border-strong)',
                    borderRadius: 10,
                    background: 'var(--bg-card)',
                    color: 'var(--text-primary)',
                    outline: 'none',
                    resize: 'vertical',
                    fontFamily: 'inherit',
                  }}
                />
              </div>
              {approveError && <div style={{ fontSize: 12.5, color: 'var(--error)' }}>{approveError}</div>}
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                <button
                  className="btn btn-secondary"
                  style={{ height: 38, padding: '0 18px' }}
                  onClick={() => setApproveTarget(null)}
                >
                  取消
                </button>
                <button
                  className="btn btn-primary"
                  style={{ height: 38, padding: '0 18px', gap: 6 }}
                  disabled={approveMutation.isPending}
                  onClick={handleApprove}
                >
                  {approveMutation.isPending ? '处理中...' : '确认批准'}
                </button>
              </div>
            </div>
          </AppleModal>
        )}
      </AnimatePresence>

      {/* Reject modal */}
      <AnimatePresence>
        {rejectTarget && (
          <AppleModal title="拒绝积分申请" icon={X} onClose={() => setRejectTarget(null)} width={480}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <label style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)' }}>
                  审批意见
                </label>
                <textarea
                  value={rejectComment}
                  onChange={(e) => setRejectComment(e.target.value)}
                  placeholder="请输入拒绝理由"
                  rows={3}
                  style={{
                    padding: '10px 12px',
                    fontSize: 14,
                    border: '1px solid var(--border-strong)',
                    borderRadius: 10,
                    background: 'var(--bg-card)',
                    color: 'var(--text-primary)',
                    outline: 'none',
                    resize: 'vertical',
                    fontFamily: 'inherit',
                  }}
                />
              </div>
              {rejectError && <div style={{ fontSize: 12.5, color: 'var(--error)' }}>{rejectError}</div>}
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                <button
                  className="btn btn-secondary"
                  style={{ height: 38, padding: '0 18px' }}
                  onClick={() => setRejectTarget(null)}
                >
                  取消
                </button>
                <button
                  className="btn btn-primary"
                  style={{ height: 38, padding: '0 18px', gap: 6, background: 'var(--error)' }}
                  disabled={rejectMutation.isPending}
                  onClick={handleReject}
                >
                  {rejectMutation.isPending ? '处理中...' : '确认拒绝'}
                </button>
              </div>
            </div>
          </AppleModal>
        )}
      </AnimatePresence>
    </div>
  )
}
