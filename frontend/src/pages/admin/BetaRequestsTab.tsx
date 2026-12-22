import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Copy, Inbox, Mail, RefreshCw, Webhook } from 'lucide-react'
import { api } from '../../api/client'
import { Spinner } from '../../components/motion'
import { EmptyState, SectionCard } from '../../components/ui/apple-ui'
import { formatTime } from './types'

interface BetaRequestItem {
  id: number
  contact: string
  clientIp?: string
  status: 'PENDING' | 'CONTACTED' | 'DONE'
  note?: string
  notified?: boolean
  notifyChannel?: string
  notifyError?: string
  createdAt?: string
}

interface BetaListResponse {
  items: BetaRequestItem[]
  pendingCount: number
  webhookConfigured: boolean
  emailConfigured: boolean
  notifyEmail: string
}

function StatusBadge({ status }: { status: BetaRequestItem['status'] }) {
  const map = {
    PENDING: { label: '待联系', bg: 'rgba(255,149,0,0.12)', color: '#ff9500' },
    CONTACTED: { label: '已联系', bg: 'rgba(0,122,255,0.12)', color: '#007aff' },
    DONE: { label: '已开通', bg: 'rgba(52,199,89,0.12)', color: '#34c759' },
  }
  const s = map[status] || map.PENDING
  return (
    <span
      style={{
        display: 'inline-block',
        background: s.bg,
        color: s.color,
        fontWeight: 600,
        padding: '3px 10px',
        borderRadius: 9999,
        fontSize: 11.5,
        whiteSpace: 'nowrap',
      }}
    >
      {s.label}
    </span>
  )
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // fallback below
  }
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.position = 'fixed'
    ta.style.left = '-9999px'
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(ta)
    return ok
  } catch {
    return false
  }
}

export function BetaRequestsTab() {
  const queryClient = useQueryClient()
  const [copiedId, setCopiedId] = useState<number | null>(null)

  const { data, isLoading, refetch, isFetching } = useQuery({
    queryKey: ['admin-beta-requests'],
    queryFn: () => api<BetaListResponse>('/api/admin/beta-requests'),
    refetchInterval: 30000,
  })

  const updateMutation = useMutation({
    mutationFn: ({ id, status }: { id: number; status: BetaRequestItem['status'] }) =>
      api(`/api/admin/beta-requests/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin-beta-requests'] })
    },
  })

  const items = data?.items ?? []

  const handleCopy = async (item: BetaRequestItem) => {
    const ok = await copyText(item.contact)
    if (ok) {
      setCopiedId(item.id)
      window.setTimeout(() => setCopiedId((prev) => (prev === item.id ? null : prev)), 1800)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* 通知渠道状态卡片 */}
      <SectionCard
        title="通知渠道状态"
        extra={
          <button
            type="button"
            onClick={() => void refetch()}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '5px 12px',
              borderRadius: 9999,
              border: '1px solid var(--border-subtle)',
              background: 'var(--bg-card)',
              fontSize: 12,
              cursor: 'pointer',
              color: 'var(--text-primary)',
            }}
          >
            <RefreshCw size={12} className={isFetching ? 'animate-spin' : ''} />
            刷新
          </button>
        }
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, fontSize: 13 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Webhook size={14} />
            <span>Webhook 实时推送（飞书 / 钉钉 / 企业微信 / Server酱 / Bark）：</span>
            <strong style={{ color: data?.webhookConfigured ? '#34c759' : '#ff9500' }}>
              {data?.webhookConfigured ? '已启用' : '未配置（可在 secrets.properties 设置 BETA_NOTIFY_WEBHOOK_URL）'}
            </strong>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Mail size={14} />
            <span>邮件推送（Resend → {data?.notifyEmail || 'llixiao238@gmail.com'}）：</span>
            <strong style={{ color: data?.emailConfigured ? '#34c759' : '#ff9500' }}>
              {data?.emailConfigured ? '已启用' : '未配置（可设置 BETA_NOTIFY_RESEND_API_KEY）'}
            </strong>
          </div>
        </div>
        <div style={{ marginTop: 8, fontSize: 12, color: 'var(--text-secondary)' }}>
          所有提交均已实时落盘至 SQLite（及服务器 <code>data/beta-requests.log</code>），即使尚未配置外部推送也会完整保留在此列表。
        </div>
      </SectionCard>

      {/* 申请列表 */}
      <SectionCard title={`内测申请记录（待联系 ${data?.pendingCount ?? 0} / 总计 ${items.length}）`}>
        {isLoading ? (
          <div style={{ padding: 36, display: 'flex', justifyContent: 'center' }}>
            <Spinner />
          </div>
        ) : items.length === 0 ? (
          <EmptyState icon={Inbox} title="暂无内测申请" desc="访客在登录页点击「注册账号」提交联系方式后会立即出现在这里。" />
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ textAlign: 'left', color: 'var(--text-secondary)', borderBottom: '1px solid var(--border-subtle)' }}>
                  <th style={{ padding: '10px 8px', fontWeight: 500 }}>#</th>
                  <th style={{ padding: '10px 8px', fontWeight: 500 }}>联系方式</th>
                  <th style={{ padding: '10px 8px', fontWeight: 500 }}>状态</th>
                  <th style={{ padding: '10px 8px', fontWeight: 500 }}>推送结果</th>
                  <th style={{ padding: '10px 8px', fontWeight: 500 }}>提交时间</th>
                  <th style={{ padding: '10px 8px', fontWeight: 500 }}>来源 IP</th>
                  <th style={{ padding: '10px 8px', fontWeight: 500 }}>操作</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                    <td style={{ padding: '12px 8px', color: 'var(--text-secondary)' }}>{item.id}</td>
                    <td style={{ padding: '12px 8px', fontWeight: 600 }}>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                        <span>{item.contact}</span>
                        <button
                          type="button"
                          onClick={() => void handleCopy(item)}
                          title="复制联系方式"
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            padding: '2px 7px',
                            borderRadius: 6,
                            border: '1px solid var(--border-subtle)',
                            background: 'transparent',
                            fontSize: 11,
                            color: copiedId === item.id ? '#34c759' : 'var(--text-secondary)',
                            cursor: 'pointer',
                          }}
                        >
                          {copiedId === item.id ? <Check size={11} /> : <Copy size={11} />}
                          {copiedId === item.id ? '已复制' : '复制'}
                        </button>
                      </div>
                    </td>
                    <td style={{ padding: '12px 8px' }}>
                      <StatusBadge status={item.status} />
                    </td>
                    <td style={{ padding: '12px 8px', fontSize: 12, color: item.notified ? '#34c759' : 'var(--text-secondary)' }}>
                      {item.notified ? `已推送 (${item.notifyChannel || 'ok'})` : item.notifyError ? `失败: ${item.notifyError}` : '仅落盘'}
                    </td>
                    <td style={{ padding: '12px 8px', whiteSpace: 'nowrap', color: 'var(--text-secondary)' }}>
                      {formatTime(item.createdAt)}
                    </td>
                    <td style={{ padding: '12px 8px', fontSize: 12, color: 'var(--text-secondary)' }}>
                      {item.clientIp || '-'}
                    </td>
                    <td style={{ padding: '12px 8px', whiteSpace: 'nowrap' }}>
                      <div style={{ display: 'inline-flex', gap: 6 }}>
                        {item.status !== 'CONTACTED' && (
                          <button
                            type="button"
                            disabled={updateMutation.isPending}
                            onClick={() => updateMutation.mutate({ id: item.id, status: 'CONTACTED' })}
                            style={{
                              padding: '4px 10px',
                              borderRadius: 9999,
                              border: '1px solid var(--border-subtle)',
                              background: 'transparent',
                              fontSize: 11.5,
                              cursor: 'pointer',
                            }}
                          >
                            标记已联系
                          </button>
                        )}
                        {item.status !== 'DONE' && (
                          <button
                            type="button"
                            disabled={updateMutation.isPending}
                            onClick={() => updateMutation.mutate({ id: item.id, status: 'DONE' })}
                            style={{
                              padding: '4px 10px',
                              borderRadius: 9999,
                              border: 'none',
                              background: 'rgba(52,199,89,0.14)',
                              color: '#1b8a39',
                              fontSize: 11.5,
                              fontWeight: 600,
                              cursor: 'pointer',
                            }}
                          >
                            已开通
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>
    </div>
  )
}
