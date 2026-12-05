import { useMemo, useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  KeyRound,
  ShieldCheck,
  Trash2,
  FlaskConical,
  Info,
  Check,
  X,
  Pencil,
  Boxes,
  Plus,
  ChevronDown,
  ChevronRight,
  Link2,
} from 'lucide-react'
import { api } from '../../api/client'
import { Spinner } from '../../components/motion'
import { AppleModal, AppleSelect, EmptyState, ErrorBanner, SectionCard } from '../../components/ui/apple-ui'

/* ============================ Types ============================ */

type Modality = 'TEXT' | 'IMAGE' | 'VIDEO' | 'THREED'

interface PlatformModel {
  id: string
  name: string
  spec: string | null
  modality: Modality
  provider: string
  family: string
  defaultBaseUrl: string
  requiresKey: boolean
}

export interface CustomModelView {
  id: number
  modelId: string
  displayName: string
  modality: Modality
  protocol: string
  protocolLabel: string
  baseUrl: string
  fullUrl: boolean
  spec: string | null
  keyMasked: string
  updatedAt: string | null
}

export interface ProtocolOption {
  code: string
  label: string
  modality: Modality
  pathHint: string
}

interface CustomModelsResponse {
  platform: PlatformModel[]
  custom: CustomModelView[]
  protocols: ProtocolOption[]
}

interface TestResult {
  success: boolean
  message: string
}

interface TestState {
  loading: boolean
  result?: TestResult
}

type SortKey = 'default' | 'name' | 'type'

/* ============================ 常量 ============================ */

const TYPE_META: Record<Modality, { label: string; color: string; bg: string }> = {
  TEXT: { label: '文本对话', color: '#a78bfa', bg: 'rgba(167,139,250,0.12)' },
  IMAGE: { label: '图像生成', color: '#14b8a6', bg: 'rgba(20,184,166,0.12)' },
  VIDEO: { label: '视频生成', color: '#f97316', bg: 'rgba(249,115,22,0.12)' },
  THREED: { label: '3D 生成', color: '#22c55e', bg: 'rgba(34,197,94,0.12)' },
}

const MODALITY_ORDER: Modality[] = ['TEXT', 'IMAGE', 'VIDEO', 'THREED']

/* 列表响应式布局（窄屏时类型/协议折到第二行） */
const ROW_CSS = `
.ed-mc-row, .ed-mc-head {
  display: grid;
  grid-template-columns: minmax(220px, 2fr) minmax(240px, 2fr) auto;
  gap: 14px;
  align-items: center;
}
.ed-mc-head {
  padding: 0 4px 9px;
  font-size: 11px;
  font-weight: 700;
  color: var(--text-muted);
  letter-spacing: 0.5px;
  border-bottom: 1px solid var(--border-subtle);
}
.ed-mc-row {
  padding: 11px 4px;
  border-bottom: 1px solid var(--border-subtle);
}
.ed-mc-row:last-child { border-bottom: none; }
.ed-mc-meta { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; min-width: 0; }
.ed-mc-sub { font-size: 11px; color: var(--text-muted); margin-top: 2px; font-family: ui-monospace, monospace; word-break: break-all; }
@media (max-width: 860px) {
  .ed-mc-row, .ed-mc-head { grid-template-columns: 1fr auto; }
  .ed-mc-meta { grid-column: 1 / -1; order: 3; }
  .ed-mc-head { display: none; }
}
`

/* ============================ Panel ============================ */

export default function ApiKeysPanel() {
  const queryClient = useQueryClient()
  const [editor, setEditor] = useState<{ open: boolean; editing: CustomModelView | null }>({
    open: false,
    editing: null,
  })
  const [sort, setSort] = useState<SortKey>('default')
  /** key：平台用 `pf:${id}`，自定义用 `cu:${id}`，避免两清单 ID 冲撞 */
  const [tests, setTests] = useState<Record<string, TestState>>({})
  const [removingId, setRemovingId] = useState<number | null>(null)

  const { data, isLoading, error } = useQuery({
    queryKey: ['custom-models'],
    queryFn: () => api<CustomModelsResponse>('/api/account/custom-models'),
  })

  const deleteMutation = useMutation({
    mutationFn: (id: number) => api(`/api/account/custom-models/${id}`, { method: 'DELETE' }),
    onSuccess: (_d, id) => {
      setTests((prev) => {
        const copy = { ...prev }
        delete copy[`cu:${id}`]
        return copy
      })
      invalidateAll()
    },
  })

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['custom-models'] })
    // 创作 Agent 模型清单（平台 + 自定义）同步刷新
    queryClient.invalidateQueries({ queryKey: ['model-directory'] })
  }

  /** 平台预置模型测试（平台默认凭据与端点） */
  const runPlatformTest = async (model: string) => {
    const key = `pf:${model}`
    setTests((prev) => ({ ...prev, [key]: { loading: true, result: prev[key]?.result } }))
    try {
      const result = await api<TestResult>('/api/account/custom-models/platform-test', {
        method: 'POST',
        body: JSON.stringify({ model }),
      })
      setTests((prev) => ({ ...prev, [key]: { loading: false, result } }))
    } catch (e) {
      setTests((prev) => ({
        ...prev,
        [key]: { loading: false, result: { success: false, message: (e as Error).message } },
      }))
    }
  }

  /** 自定义模型测试（该模型保存的端点与 Key） */
  const runCustomTest = async (id: number) => {
    const key = `cu:${id}`
    setTests((prev) => ({ ...prev, [key]: { loading: true, result: prev[key]?.result } }))
    try {
      const result = await api<TestResult>(`/api/account/custom-models/${id}/test`, { method: 'POST' })
      setTests((prev) => ({ ...prev, [key]: { loading: false, result } }))
    } catch (e) {
      setTests((prev) => ({
        ...prev,
        [key]: { loading: false, result: { success: false, message: (e as Error).message } },
      }))
    }
  }

  const platform = useMemo(() => data?.platform ?? [], [data])
  const customModels = useMemo(() => data?.custom ?? [], [data])
  const protocols = useMemo(() => data?.protocols ?? [], [data])

  const sortedPlatform = useMemo(() => {
    const arr = [...platform]
    if (sort === 'name') arr.sort((a, b) => a.name.localeCompare(b.name, 'zh'))
    if (sort === 'type') {
      arr.sort((a, b) => a.modality.localeCompare(b.modality) || a.name.localeCompare(b.name, 'zh'))
    }
    return arr
  }, [platform, sort])

  return (
    <div>
      <style>{ROW_CSS}</style>

      {/* ===== 说明条 ===== */}
      <div
        style={{
          display: 'flex',
          gap: 14,
          alignItems: 'flex-start',
          padding: '14px 18px',
          background: 'var(--bg-hover)',
          borderRadius: 'var(--radius-card)',
          border: '1px solid var(--border-subtle)',
          marginBottom: 16,
        }}
      >
        <Info size={17} style={{ flexShrink: 0, marginTop: 1, color: 'var(--text-secondary)' }} />
        <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.75 }}>
          平台预置模型开箱即用；平台未覆盖的模型可<b style={{ color: 'var(--text-primary)' }}>自定义接入</b>：
          选择类型与协议，填写请求地址（Base URL 或完整 URL）、模型 ID 与 API Key 即可。
          自定义模型的调用走你自己的端点与 Key，<b style={{ color: 'var(--text-primary)' }}>不消耗平台积分额度</b>。
          Key 经 AES 加密存储，仅显示末 4 位。
        </div>
      </div>

      {isLoading && (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '60px 0' }}>
          <Spinner />
        </div>
      )}
      {error && <ErrorBanner message={(error as Error).message} />}

      {data && (
        <>
          {/* ===== 平台预置模型 ===== */}
          <SectionCard
            title={
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                <Boxes size={15} style={{ color: 'var(--accent, #a78bfa)' }} />
                平台预置模型
              </span>
            }
            extra={
              <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>排序</span>
                <AppleSelect
                  size="sm"
                  value={sort}
                  onChange={(v) => setSort(v as SortKey)}
                  options={[
                    { value: 'default', label: '默认顺序' },
                    { value: 'name', label: '按名称' },
                    { value: 'type', label: '按类型' },
                  ]}
                  style={{ width: 112 }}
                />
              </div>
            }
            style={{ marginBottom: 16 }}
          >
            <div className="ed-mc-head">
              <div>模型名称</div>
              <div>类型 · 服务提供商</div>
              <div style={{ textAlign: 'right' }}>连通性测试</div>
            </div>
            {sortedPlatform.map((item) => {
              const meta = TYPE_META[item.modality]
              const state = tests[`pf:${item.id}`]
              const result = state?.result
              return (
                <div className="ed-mc-row" key={item.id}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 13.5, fontWeight: 650, color: 'var(--text-primary)' }}>{item.name}</span>
                      {item.spec && (
                        <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{item.spec}</span>
                      )}
                    </div>
                    <div className="ed-mc-sub">{item.id}</div>
                  </div>
                  <div className="ed-mc-meta">
                    <span style={{ ...typeBadge, background: meta.bg, color: meta.color }}>{meta.label}</span>
                    <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{item.provider}</span>
                    {!item.requiresKey && <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>无需 Key</span>}
                  </div>
                  <TestCell
                    state={state}
                    onTest={() => runPlatformTest(item.id)}
                    title={result ? result.message : '测试平台预置模型的连通性'}
                  />
                  {result && !result.success && !state?.loading && <FailDetail message={result.message} />}
                </div>
              )
            })}
          </SectionCard>

          {/* ===== 我的自定义模型 ===== */}
          <SectionCard
            title={
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                <KeyRound size={15} style={{ color: '#34c759' }} />
                我的自定义模型
                {customModels.length > 0 && (
                  <span style={{ ...statusChip, background: 'var(--bg-hover)', color: 'var(--text-secondary)' }}>
                    {customModels.length}
                  </span>
                )}
              </span>
            }
            extra={
              <button
                onClick={() => setEditor({ open: true, editing: null })}
                style={primarySmallBtn}
              >
                <Plus size={13} />
                添加模型
              </button>
            }
          >
            {customModels.length > 0 ? (
              <>
                <div className="ed-mc-head">
                  <div>模型名称</div>
                  <div>类型 · 协议 · 请求地址</div>
                  <div style={{ textAlign: 'right' }}>连通性测试 · 管理</div>
                </div>
                {customModels.map((m) => {
                  const meta = TYPE_META[m.modality]
                  const state = tests[`cu:${m.id}`]
                  const result = state?.result
                  return (
                    <div className="ed-mc-row" key={m.id}>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                          <span style={{ fontSize: 13.5, fontWeight: 650, color: 'var(--text-primary)' }}>{m.displayName}</span>
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 3,
                              fontSize: 10.5,
                              fontWeight: 650,
                              padding: '2px 8px',
                              borderRadius: 9999,
                              background: 'rgba(52,199,89,0.12)',
                              color: '#34c759',
                              flexShrink: 0,
                            }}
                          >
                            <ShieldCheck size={10} />
                            自有 Key {m.keyMasked}
                          </span>
                        </div>
                        <div className="ed-mc-sub">{m.modelId}</div>
                      </div>
                      <div className="ed-mc-meta">
                        <span style={{ ...typeBadge, background: meta.bg, color: meta.color }}>{meta.label}</span>
                        <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{m.protocolLabel}</span>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            fontSize: 11,
                            color: 'var(--text-muted)',
                            maxWidth: 260,
                            minWidth: 0,
                          }}
                          title={m.fullUrl ? `${m.baseUrl}（完整 URL 直连）` : m.baseUrl}
                        >
                          {m.fullUrl && <Link2 size={11} style={{ flexShrink: 0 }} />}
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontFamily: 'ui-monospace, monospace' }}>
                            {m.baseUrl}
                          </span>
                        </span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 7, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                        <button
                          onClick={() => setEditor({ open: true, editing: m })}
                          title="编辑该模型（模型 ID / 协议 / 请求地址 / Key）"
                          style={ghostBtn}
                        >
                          <Pencil size={12} />
                          编辑
                        </button>
                        <button
                          onClick={() => {
                            if (removingId === m.id) {
                              setRemovingId(null)
                              deleteMutation.mutate(m.id)
                            } else {
                              setRemovingId(m.id)
                              setTimeout(() => setRemovingId((cur) => (cur === m.id ? null : cur)), 4000)
                            }
                          }}
                          title="删除该自定义模型（再次点击确认）"
                          style={{
                            ...ghostBtn,
                            background: removingId === m.id ? 'rgba(255,59,48,0.10)' : 'var(--bg-card)',
                            color: removingId === m.id ? '#ff453a' : 'var(--text-secondary)',
                          }}
                        >
                          <Trash2 size={12} />
                          {removingId === m.id ? '确认删除' : '删除'}
                        </button>
                        <TestCell
                          state={state}
                          onTest={() => runCustomTest(m.id)}
                          title={result ? result.message : '使用该模型保存的端点与 Key 测试连通性'}
                        />
                      </div>
                      {result && !result.success && !state?.loading && <FailDetail message={result.message} />}
                    </div>
                  )
                })}
              </>
            ) : (
              <EmptyState
                icon={KeyRound}
                title="尚未添加自定义模型"
                desc="点击右上角「添加模型」，接入平台未预设的模型：选择类型与协议，填写请求地址、模型 ID 与 API Key"
              />
            )}
          </SectionCard>
        </>
      )}

      {/* ===== 添加 / 编辑弹窗 ===== */}
      {editor.open && (
        <CustomModelModal
          editing={editor.editing}
          onClose={() => setEditor({ open: false, editing: null })}
          onSaved={() => {
            setEditor({ open: false, editing: null })
            invalidateAll()
          }}
        />
      )}
    </div>
  )
}

/* ============================ 测试单元格 ============================ */

function TestCell({ state, onTest, title }: { state?: TestState; onTest: () => void; title: string }) {
  const result = state?.result
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 7, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
      <button onClick={onTest} disabled={state?.loading} style={ghostBtn} title={title}>
        {state?.loading ? <Spinner size="sm" /> : <FlaskConical size={12} />}
        {state?.loading ? '测试中' : '测试'}
      </button>
      {result && !state?.loading && (
        <span
          title={result.message}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 22,
            height: 22,
            borderRadius: 9999,
            background: result.success ? 'rgba(52,199,89,0.14)' : 'rgba(255,59,48,0.14)',
            flexShrink: 0,
          }}
        >
          {result.success ? <Check size={13} style={{ color: '#34c759' }} /> : <X size={13} style={{ color: '#ff453a' }} />}
        </span>
      )}
    </div>
  )
}

function FailDetail({ message }: { message: string }) {
  return (
    <div
      style={{
        gridColumn: '1 / -1',
        marginTop: 2,
        padding: '7px 11px',
        borderRadius: 7,
        background: 'rgba(255,59,48,0.08)',
        color: '#ff453a',
        fontSize: 11.5,
        lineHeight: 1.55,
        wordBreak: 'break-all',
      }}
    >
      {message}
    </div>
  )
}

/* ============================ 添加 / 编辑弹窗 ============================ */

/**
 * 自定义模型添加 / 编辑弹窗（账户中心与创作 Agent 共用）
 * - editing = null 为添加；否则编辑（Key 留空沿用已保存 Key）
 * - 协议选项内部拉取（与账户中心共用同一查询缓存）
 */
export function CustomModelModal({
  editing,
  onClose,
  onSaved,
}: {
  editing: CustomModelView | null
  onClose: () => void
  onSaved: (created?: CustomModelView) => void
}) {
  const { data } = useQuery({
    queryKey: ['custom-models'],
    queryFn: () => api<CustomModelsResponse>('/api/account/custom-models'),
  })
  const protocols = useMemo(() => data?.protocols ?? [], [data])
  const [modality, setModality] = useState<Modality>((editing?.modality as Modality) ?? 'TEXT')
  const [protocol, setProtocol] = useState(editing?.protocol ?? '')
  const [modelId, setModelId] = useState(editing?.modelId ?? '')
  const [displayName, setDisplayName] = useState(editing && editing.displayName !== editing.modelId ? editing.displayName : '')
  const [baseUrl, setBaseUrl] = useState(editing?.baseUrl ?? '')
  const [fullUrl, setFullUrl] = useState(editing?.fullUrl ?? false)
  const [apiKey, setApiKey] = useState('')
  const [spec, setSpec] = useState(editing?.spec ?? '')
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<TestResult | null>(null)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  const modalityProtocols = useMemo(
    () => protocols.filter((p) => p.modality === modality),
    [protocols, modality],
  )
  const activeProtocol = modalityProtocols.some((p) => p.code === protocol)
    ? protocol
    : (modalityProtocols[0]?.code ?? '')
  const protocolOption = modalityProtocols.find((p) => p.code === activeProtocol)

  const changeModality = (m: Modality) => {
    setModality(m)
    setTestResult(null)
    const list = protocols.filter((p) => p.modality === m)
    if (!list.some((p) => p.code === protocol)) {
      setProtocol(list[0]?.code ?? '')
    }
  }

  const canTest = modelId.trim() !== '' && baseUrl.trim() !== '' && (apiKey.trim() !== '' || Boolean(editing))
  const canSave = canTest && activeProtocol !== ''

  /** 重置：新建清空全部；编辑恢复为打开时的保存值 */
  const handleReset = () => {
    setModality((editing?.modality as Modality) ?? 'TEXT')
    setProtocol(editing?.protocol ?? '')
    setModelId(editing?.modelId ?? '')
    setDisplayName(editing && editing.displayName !== editing.modelId ? editing.displayName : '')
    setBaseUrl(editing?.baseUrl ?? '')
    setFullUrl(editing?.fullUrl ?? false)
    setApiKey('')
    setSpec(editing?.spec ?? '')
    setTestResult(null)
    setSaveError(null)
  }

  const handleTest = async () => {
    setTesting(true)
    setTestResult(null)
    try {
      const result = await api<TestResult>('/api/account/custom-models/draft-test', {
        method: 'POST',
        body: JSON.stringify({
          id: editing?.id,
          modelId: modelId.trim(),
          protocol: activeProtocol,
          baseUrl: baseUrl.trim(),
          fullUrl,
          apiKey: apiKey.trim() || undefined,
        }),
      })
      setTestResult(result)
    } catch (e) {
      setTestResult({ success: false, message: (e as Error).message })
    } finally {
      setTesting(false)
    }
  }

  const handleSave = async () => {
    setSaving(true)
    setSaveError(null)
    try {
      const body = JSON.stringify({
        modelId: modelId.trim(),
        displayName: displayName.trim() || undefined,
        modality,
        protocol: activeProtocol,
        baseUrl: baseUrl.trim(),
        fullUrl,
        spec: spec.trim() || undefined,
        apiKey: apiKey.trim() || undefined,
      })
      if (editing) {
        const updated = await api<CustomModelView>(`/api/account/custom-models/${editing.id}`, { method: 'PUT', body })
        onSaved(updated)
      } else {
        const created = await api<CustomModelView>('/api/account/custom-models', { method: 'POST', body })
        onSaved(created)
      }
    } catch (e) {
      setSaveError((e as Error).message)
      setSaving(false)
    }
  }

  return (
    <AppleModal title={editing ? '编辑自定义模型' : '添加自定义模型'} icon={KeyRound} onClose={onClose} width={580}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxHeight: '68vh', overflowY: 'auto', paddingRight: 4 }}>
        {/* ===== 模型类型 ===== */}
        <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <SectionLabel>模型类型</SectionLabel>
          <div style={{ display: 'flex', gap: 8 }}>
            {MODALITY_ORDER.map((m) => {
              const meta = TYPE_META[m]
              const active = modality === m
              return (
                <button
                  key={m}
                  onClick={() => changeModality(m)}
                  style={{
                    flex: 1,
                    border: `1px solid ${active ? meta.color : 'var(--border-subtle)'}`,
                    background: active ? meta.bg : 'var(--bg-card)',
                    color: active ? meta.color : 'var(--text-secondary)',
                    borderRadius: 9,
                    padding: '9px 0',
                    fontSize: 12.5,
                    fontWeight: 650,
                    cursor: 'pointer',
                    transition: 'all 0.15s ease',
                  }}
                >
                  {meta.label}
                </button>
              )
            })}
          </div>
        </section>

        {/* ===== 接入协议 ===== */}
        <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <SectionLabel>接入协议</SectionLabel>
          <AppleSelect
            value={activeProtocol}
            onChange={(v) => {
              setProtocol(v)
              setTestResult(null)
            }}
            options={modalityProtocols.map((p) => ({ value: p.code, label: p.label }))}
            style={{ width: '100%' }}
          />
          {protocolOption && (
            <div style={{ fontSize: 11.5, color: 'var(--text-muted)', lineHeight: 1.6 }}>
              {protocolOption.pathHint}
            </div>
          )}
        </section>

        {/* ===== 请求地址 ===== */}
        <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <SectionLabel>请求地址</SectionLabel>
            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 11.5,
                fontWeight: 600,
                color: fullUrl ? 'var(--accent, #a78bfa)' : 'var(--text-secondary)',
                cursor: 'pointer',
                userSelect: 'none',
              }}
              title="开启后直接请求该完整地址（不再按协议拼接路径）"
            >
              <input
                type="checkbox"
                checked={fullUrl}
                onChange={(e) => {
                  setFullUrl(e.target.checked)
                  setTestResult(null)
                }}
                style={{ width: 14, height: 14, accentColor: 'var(--accent, #a78bfa)', cursor: 'pointer' }}
              />
              完整 URL
            </label>
          </div>
          <input
            type="text"
            value={baseUrl}
            onChange={(e) => {
              setBaseUrl(e.target.value)
              setTestResult(null)
            }}
            placeholder={fullUrl ? 'https://.../your/endpoint' : 'https://api.example.com 或 https://gateway.example.com/v1'}
            style={{ ...inputStyle, fontFamily: 'ui-monospace, monospace', fontSize: 12.5 }}
          />
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', lineHeight: 1.6 }}>
            {fullUrl
              ? '完整 URL 模式：请求将直接发送到你填写的地址。'
              : 'Base URL 模式：将按所选协议自动在你填写的地址末尾拼接标准路径。'}
          </div>
        </section>

        {/* ===== 模型 ID / 展示名称 ===== */}
        <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <LabeledField label="模型 ID" hint="调用时传给供应商的 model 值">
            <input
              type="text"
              value={modelId}
              onChange={(e) => {
                setModelId(e.target.value)
                setTestResult(null)
              }}
              placeholder="如 gpt-image-1 / kling-v2 / hunyuan-3d"
              style={{ ...inputStyle, fontFamily: 'ui-monospace, monospace', fontSize: 12.5 }}
            />
          </LabeledField>
          <LabeledField label="展示名称" hint="可选，模型选择器中的显示名（缺省显示模型 ID）">
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="如 我的 Kling 视频"
              style={inputStyle}
            />
          </LabeledField>
        </section>

        {/* ===== API Key ===== */}
        <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <SectionLabel>API Key</SectionLabel>
          <input
            type="password"
            value={apiKey}
            onChange={(e) => {
              setApiKey(e.target.value)
              setTestResult(null)
            }}
            placeholder={
              editing ? `沿用已保存 Key（${editing.keyMasked}），输入新 Key 覆盖` : '粘贴该服务的 API Key'
            }
            style={inputStyle}
          />
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', lineHeight: 1.6 }}>
            Key 使用 AES 加密存储，保存后仅显示末 4 位。
          </div>
        </section>

        {/* ===== 高级配置 ===== */}
        <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <button
            onClick={() => setAdvancedOpen((v) => !v)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              border: 'none',
              background: 'transparent',
              padding: 0,
              fontSize: 12.5,
              fontWeight: 700,
              color: 'var(--text-primary)',
              cursor: 'pointer',
            }}
          >
            {advancedOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            高级配置
          </button>
          {advancedOpen && (
            <LabeledField label="能力标注" hint="可选，模型选择器中的副标题（如 720P · 极速）">
              <input
                type="text"
                value={spec}
                onChange={(e) => setSpec(e.target.value)}
                placeholder="如 720P · 极速"
                style={inputStyle}
              />
            </LabeledField>
          )}
        </section>

        {/* ===== 测试结果 ===== */}
        {testResult && (
          <div
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: 7,
              padding: '8px 12px',
              borderRadius: 8,
              fontSize: 12,
              lineHeight: 1.6,
              background: testResult.success ? 'rgba(52,199,89,0.10)' : 'rgba(255,59,48,0.10)',
              color: testResult.success ? '#34c759' : '#ff453a',
              wordBreak: 'break-all',
            }}
          >
            {testResult.success ? (
              <Check size={13} style={{ flexShrink: 0, marginTop: 2 }} />
            ) : (
              <X size={13} style={{ flexShrink: 0, marginTop: 2 }} />
            )}
            <span>{testResult.message}</span>
          </div>
        )}

        {saveError && <ErrorBanner message={saveError} />}

        {/* ===== 底部操作 ===== */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            justifyContent: 'flex-end',
            paddingTop: 4,
            flexWrap: 'wrap',
          }}
        >
          <span style={{ fontSize: 11.5, color: 'var(--text-muted)', flex: 1, minWidth: 200, lineHeight: 1.6 }}>
            连通性测试会发起一次真实请求，可能会消耗少量模型 Token
          </span>
          <button onClick={handleReset} disabled={saving} style={ghostBtn}>
            重置
          </button>
          <button
            onClick={handleTest}
            disabled={testing || saving || !canTest}
            style={{ ...ghostBtn, opacity: !canTest ? 0.5 : 1 }}
            title={editing?.keyMasked ? '未填写新 Key 时使用已保存 Key 测试' : '使用表单内容测试'}
          >
            {testing ? <Spinner size="sm" /> : <FlaskConical size={12} />}
            {testing ? '测试中…' : '测试'}
          </button>
          <button
            onClick={handleSave}
            disabled={saving || !canSave}
            style={{
              ...primaryBtnStyle,
              opacity: !canSave ? 0.5 : 1,
              cursor: saving ? 'wait' : 'pointer',
            }}
          >
            {saving ? '保存中…' : '保存'}
          </button>
        </div>
      </div>
    </AppleModal>
  )
}

/* ============================ 小组件 / 样式 ============================ */

const statusChip: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  fontWeight: 600,
  padding: '2px 10px',
  borderRadius: 9999,
  fontSize: 11,
}

const typeBadge: React.CSSProperties = {
  fontSize: 11,
  fontWeight: 650,
  padding: '3px 9px',
  borderRadius: 9999,
  flexShrink: 0,
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-primary)' }}>{children}</span>
}

function LabeledField({
  label,
  hint,
  children,
}: {
  label: string
  hint?: string
  children: React.ReactNode
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
        <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)' }}>{label}</span>
        {hint && <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{hint}</span>}
      </div>
      {children}
    </div>
  )
}

const ghostBtn: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 5,
  border: '1px solid var(--border-default)',
  background: 'var(--bg-card)',
  borderRadius: 8,
  padding: '5px 12px',
  fontSize: 12,
  fontWeight: 600,
  color: 'var(--text-primary)',
  cursor: 'pointer',
  flexShrink: 0,
}

const primarySmallBtn: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  border: 'none',
  borderRadius: 8,
  padding: '6px 14px',
  fontSize: 12.5,
  fontWeight: 650,
  background: 'var(--accent, #a78bfa)',
  color: '#fff',
  cursor: 'pointer',
}

const inputStyle: React.CSSProperties = {
  border: '1px solid var(--border-default)',
  borderRadius: 'var(--radius-input)',
  padding: '9px 12px',
  fontSize: 13,
  background: 'var(--bg-input)',
  color: 'var(--text-primary)',
  outline: 'none',
  width: '100%',
  boxSizing: 'border-box',
}

const primaryBtnStyle: React.CSSProperties = {
  border: 'none',
  borderRadius: 9,
  padding: '8px 20px',
  fontSize: 13,
  fontWeight: 650,
  background: 'var(--accent, #a78bfa)',
  color: '#fff',
}