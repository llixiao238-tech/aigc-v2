import { useMemo, useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { KeyRound, FlaskConical, Save, History, Info, CheckCircle2, XCircle, Loader2 } from 'lucide-react'
import { api } from '../../api/client'
import { SectionCard, ErrorBanner } from '../../components/ui/apple-ui'
import { AdminSelect } from './AdminSelect'

/* ============================ 类型 ============================ */

interface ModelOption {
  value: string
  label: string
}

export interface SlotView {
  slot: string
  label: string
  desc: string
  providerKey: string
  hasKey: boolean
  editableModel: boolean
  freeModelInput: boolean
  baseUrl: string
  modelId: string | null
  keyMasked: string | null
  fromDatabase: boolean
  updatedBy: string | null
  updatedAt: string | null
  lastTestOk: boolean | null
  lastTestAt: string | null
  lastTestMessage: string | null
  modelOptions: ModelOption[]
}

interface LogView {
  id: number
  slot: string
  slotLabel: string
  operator: string
  fieldLabel: string
  oldValue: string | null
  newValue: string | null
  createdAt: string | null
}

interface TestResult {
  success: boolean
  message: string
}

/* 每个槽位一份草稿 */
interface Draft {
  baseUrl: string
  modelId: string
  apiKey: string
}

const INPUT: React.CSSProperties = {
  width: '100%',
  height: 40,
  padding: '0 12px',
  fontSize: 13.5,
  border: '1px solid var(--border-strong)',
  borderRadius: 10,
  background: 'var(--bg-card)',
  color: 'var(--text-primary)',
  outline: 'none',
  fontFamily: 'inherit',
  boxSizing: 'border-box',
}

const MONO: React.CSSProperties = {
  ...INPUT,
  fontFamily: 'var(--font-mono)',
  fontSize: 12.5,
}

const LABEL: React.CSSProperties = {
  fontSize: 12.5,
  fontWeight: 600,
  color: 'var(--text-secondary)',
  marginBottom: 7,
  display: 'block',
}

const HINT: React.CSSProperties = {
  fontSize: 12,
  color: 'var(--text-muted)',
  margin: '6px 0 0',
  lineHeight: 1.5,
}

/* ============================ 工具 ============================ */

function fmtTime(iso: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function fmtValue(v: string | null): string {
  if (v === null || v === '') return '（空）'
  return v
}

/* ============================ 主组件 ============================ */

export function SystemConfigTab() {
  const queryClient = useQueryClient()
  /** slot -> 草稿；未编辑过的槽位不在此表，展示服务端值 */
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saved, setSaved] = useState<string | null>(null)
  const [tests, setTests] = useState<Record<string, { loading: boolean; result?: TestResult }>>({})
  const [historySlot, setHistorySlot] = useState('')

  const { data: slots, isLoading, error } = useQuery({
    queryKey: ['system-config'],
    queryFn: () => api<SlotView[]>('/api/admin/system-config'),
  })

  const { data: logs } = useQuery({
    queryKey: ['system-config-history', historySlot],
    queryFn: () =>
      api<LogView[]>(
        `/api/admin/system-config/history${historySlot ? `?slot=${historySlot}&limit=50` : '?limit=50'}`,
      ),
  })

  const draftOf = (s: SlotView): Draft =>
    drafts[s.slot] ?? { baseUrl: s.baseUrl, modelId: s.modelId ?? '', apiKey: '' }

  const patchDraft = (slot: string, base: SlotView, patch: Partial<Draft>) => {
    setDrafts((prev) => ({ ...prev, [slot]: { ...(prev[slot] ?? { baseUrl: base.baseUrl, modelId: base.modelId ?? '', apiKey: '' }), ...patch } }))
    setSaved(null)
    setErrors((prev) => ({ ...prev, [slot]: '' }))
  }

  const saveMutation = useMutation({
    mutationFn: ({ slot, draft }: { slot: string; draft: Draft }) =>
      api<SlotView>(`/api/admin/system-config/${slot}`, {
        method: 'PUT',
        body: JSON.stringify({
          baseUrl: draft.baseUrl,
          modelId: draft.modelId,
          apiKey: draft.apiKey,
        }),
      }),
    onSuccess: (_d, { slot }) => {
      setDrafts((prev) => {
        const next = { ...prev }
        delete next[slot]
        return next
      })
      setSaved(slot)
      setTests((prev) => {
        const next = { ...prev }
        delete next[slot]
        return next
      })
      queryClient.invalidateQueries({ queryKey: ['system-config'] })
      queryClient.invalidateQueries({ queryKey: ['system-config-history'] })
      queryClient.invalidateQueries({ queryKey: ['custom-models'] })
      queryClient.invalidateQueries({ queryKey: ['model-directory'] })
    },
    onError: (e: any, { slot }) => {
      setErrors((prev) => ({ ...prev, [slot]: e?.message || '保存失败' }))
    },
  })

  const runTest = async (s: SlotView) => {
    const draft = draftOf(s)
    setTests((prev) => ({ ...prev, [s.slot]: { loading: true, result: prev[s.slot]?.result } }))
    try {
      const result = await api<TestResult>(`/api/admin/system-config/${s.slot}/test`, {
        method: 'POST',
        body: JSON.stringify({
          baseUrl: draft.baseUrl,
          modelId: draft.modelId,
          apiKey: draft.apiKey,
        }),
      })
      setTests((prev) => ({ ...prev, [s.slot]: { loading: false, result } }))
      queryClient.invalidateQueries({ queryKey: ['system-config'] })
    } catch (e: any) {
      setTests((prev) => ({
        ...prev,
        [s.slot]: { loading: false, result: { success: false, message: e?.message || '测试失败' } },
      }))
    }
  }

  const slotFilterOptions = useMemo(
    () => [{ value: '', label: '全部配置项' }, ...(slots ?? []).map((s) => ({ value: s.slot, label: s.label }))],
    [slots],
  )

  if (isLoading) {
    return (
      <div style={{ padding: '60px 0', textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
        加载中...
      </div>
    )
  }

  if (error) {
    return <ErrorBanner message={(error as Error).message || '配置加载失败'} />
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* 说明条 */}
      <div
        style={{
          display: 'flex',
          gap: 12,
          alignItems: 'flex-start',
          padding: '14px 18px',
          background: 'var(--bg-hover)',
          borderRadius: 'var(--radius-card)',
          border: '1px solid var(--border-subtle)',
        }}
      >
        <Info size={16} color="var(--accent)" style={{ flexShrink: 0, marginTop: 2 }} />
        <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.65 }}>
          这里配置的是<strong>平台默认凭据</strong>：没有单独配 Key 的用户，生成时都走这里的 Key 与地址。
          用户自己在「账户中心 → 模型接入」配了同名模型的，优先用他自己的，不受这里影响。
          保存后立即生效，不需要重启服务。
        </div>
      </div>

      {slots?.map((s) => {
        const draft = draftOf(s)
        const busy = saveMutation.isPending && saveMutation.variables?.slot === s.slot
        const test = tests[s.slot]
        const dirty =
          draft.baseUrl !== s.baseUrl ||
          (s.editableModel && draft.modelId !== (s.modelId ?? '')) ||
          draft.apiKey.trim().length > 0

        return (
          <SectionCard
            key={s.slot}
            title={
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                <KeyRound size={16} color="var(--accent)" />
                {s.label}
              </span>
            }
            extra={
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 12, fontSize: 12, color: 'var(--text-muted)' }}>
                {s.lastTestOk !== null && (
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      color: s.lastTestOk ? 'var(--success)' : 'var(--error)',
                    }}
                  >
                    {s.lastTestOk ? <CheckCircle2 size={13} /> : <XCircle size={13} />}
                    {s.lastTestOk ? '最近测试通过' : '最近测试失败'}
                  </span>
                )}
                {s.updatedBy && (
                  <span>
                    {s.updatedBy} 更新于 {fmtTime(s.updatedAt)}
                  </span>
                )}
              </span>
            }
          >
            <p style={{ ...HINT, marginTop: -6, marginBottom: 16 }}>{s.desc}</p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {s.hasKey && (
                <div>
                  <label style={LABEL}>API Key</label>
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={draft.apiKey}
                    onChange={(e) => patchDraft(s.slot, s, { apiKey: e.target.value })}
                    placeholder={s.keyMasked ? `已配置 ${s.keyMasked}，留空则不修改` : '尚未配置，请填写'}
                    style={MONO}
                  />
                  <p style={HINT}>
                    出于安全考虑这里不回显明文，只显示末几位。要换 Key 就直接粘贴新的；不换就留空。
                  </p>
                </div>
              )}

              <div>
                <label style={LABEL}>接口地址</label>
                <input
                  type="text"
                  value={draft.baseUrl}
                  onChange={(e) => patchDraft(s.slot, s, { baseUrl: e.target.value })}
                  placeholder="https://"
                  style={MONO}
                />
                {s.slot === 'zealman' && (
                  <p style={HINT}>
                    这个是租用云机器的地址，机器换了地址就会变。地址失效时视频生成会整体失败，来这改一下即可。
                  </p>
                )}
              </div>

              {s.editableModel && (
                <div>
                  <label style={LABEL}>默认模型</label>
                  {s.freeModelInput ? (
                    <input
                      type="text"
                      value={draft.modelId}
                      onChange={(e) => patchDraft(s.slot, s, { modelId: e.target.value })}
                      placeholder="例如 doubao-seed-2-0-mini-260428"
                      style={MONO}
                    />
                  ) : (
                    <AdminSelect
                      value={draft.modelId}
                      onChange={(v: string) => patchDraft(s.slot, s, { modelId: v })}
                      placeholder="选择默认模型"
                      options={s.modelOptions.map((o) => ({ value: o.value, label: `${o.label}（${o.value}）` }))}
                    />
                  )}
                  <p style={HINT}>
                    {s.freeModelInput
                      ? '文本模型可以填任意兼容 OpenAI 格式的模型名。'
                      : '只能从平台现有模型清单里选，避免选中已经下线的模型导致生成失败。'}
                  </p>
                </div>
              )}

              {errors[s.slot] && <ErrorBanner message={errors[s.slot]} />}

              {test?.result && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 8,
                    padding: '10px 12px',
                    borderRadius: 'var(--radius-input)',
                    fontSize: 12.5,
                    lineHeight: 1.55,
                    background: test.result.success ? 'var(--success-light, rgba(52,199,89,0.10))' : 'var(--error-light)',
                    color: test.result.success ? 'var(--success, #34c759)' : 'var(--error-strong)',
                  }}
                >
                  {test.result.success ? <CheckCircle2 size={14} style={{ marginTop: 1, flexShrink: 0 }} /> : <XCircle size={14} style={{ marginTop: 1, flexShrink: 0 }} />}
                  <span style={{ wordBreak: 'break-all' }}>{test.result.message}</span>
                </div>
              )}

              <div style={{ display: 'flex', alignItems: 'center', gap: 10, paddingTop: 4 }}>
                <button
                  className="btn btn-primary"
                  style={{ height: 34, padding: '0 16px', gap: 6 }}
                  disabled={busy || !dirty}
                  onClick={() => saveMutation.mutate({ slot: s.slot, draft })}
                >
                  <Save size={13} />
                  {busy ? '保存中...' : '保存'}
                </button>
                <button
                  className="btn btn-secondary"
                  style={{ height: 34, padding: '0 14px', gap: 6 }}
                  disabled={test?.loading}
                  onClick={() => runTest(s)}
                >
                  {test?.loading ? <Loader2 size={13} className="spin" /> : <FlaskConical size={13} />}
                  测试连接
                </button>
                {saved === s.slot && (
                  <span style={{ fontSize: 12.5, color: 'var(--success, #34c759)', fontWeight: 600 }}>
                    已保存并生效
                  </span>
                )}
              </div>
            </div>
          </SectionCard>
        )
      })}

      {/* 变更记录 */}
      <SectionCard
        title={
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
            <History size={16} color="var(--accent)" />
            变更记录
          </span>
        }
        extra={<AdminSelect value={historySlot} onChange={setHistorySlot} options={slotFilterOptions} style={{ width: 170, height: 34 }} />}
      >
        {!logs || logs.length === 0 ? (
          <div style={{ padding: '28px 0', textAlign: 'center', fontSize: 13, color: 'var(--text-muted)' }}>
            还没有改动记录
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {logs.map((row) => (
              <div
                key={row.id}
                style={{
                  display: 'grid',
                  gridTemplateColumns: '130px minmax(0,1fr) auto',
                  gap: 14,
                  alignItems: 'baseline',
                  padding: '10px 0',
                  borderBottom: '1px solid var(--border-subtle)',
                  fontSize: 12.5,
                }}
              >
                <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>{row.slotLabel}</span>
                <span style={{ color: 'var(--text-primary)', lineHeight: 1.6, wordBreak: 'break-all' }}>
                  <span style={{ color: 'var(--text-muted)' }}>{row.fieldLabel}：</span>
                  {fmtValue(row.oldValue)} → {fmtValue(row.newValue)}
                </span>
                <span style={{ color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                  {row.operator} · {fmtTime(row.createdAt)}
                </span>
              </div>
            ))}
          </div>
        )}
      </SectionCard>
    </div>
  )
}
