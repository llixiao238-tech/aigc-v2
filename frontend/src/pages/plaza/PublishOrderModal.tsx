import { useState } from 'react'
import { AlertCircle, Megaphone, Paperclip, Plus, Trash2, X } from 'lucide-react'
import { AppleModal, AppleSelect, Field } from '../../components/ui/apple-ui'
import type { ContractorScope, Order, OrderKind, OrderMode } from './orderTypes'
import { KIND_META, MODE_META, SCOPE_META } from './orderTypes'

const KIND_OPTIONS = (Object.keys(KIND_META) as OrderKind[]).map((k) => ({
  value: k,
  label: KIND_META[k].label,
}))

const MODE_OPTIONS = (Object.keys(MODE_META) as OrderMode[]).map((m) => ({
  value: m,
  label: `${MODE_META[m].label} · ${MODE_META[m].hint}`,
}))

const STYLE_OPTIONS = [
  '国风动漫',
  '日系赛璐璐',
  '皮克斯 3D',
  '写实电影',
  '水墨丹青',
  '赛博朋克',
  '港漫武侠',
  '治愈绘本',
  '黏土定格',
  '港风胶片',
  '韩式清透',
  '古装史诗',
  '悬疑暗调',
  '都市轻喜',
  '纪实手持',
  '硬派动作',
]

const SHOW_TYPE_OPTIONS = ['动画漫剧', '仿真人剧']
const SECRECY_OPTIONS = ['公开', '仅报名可见', '签约后可见']
const GENRE_PRESETS = ['爽感逆袭', '甜宠', '悬疑', '民俗', '国潮', '科普', '人文', '美食', '校园', '儿童']

interface Draft {
  title: string
  enterprise: string
  industry: string
  kind: OrderKind
  genres: string[]
  styleLabel: string
  showType: string
  episodeCount: string
  episodeDuration: string
  aspectRatio: '16:9' | '9:16'
  budget: string
  deadline: string
  mode: OrderMode
  scopes: ContractorScope[]
  secrecy: string
  allowShowcase: boolean
  background: string
  requirement: string
  deliverables: { name: string; desc: string }[]
  criteria: string[]
  refs: string[]
}

function todayPlus(days: number): string {
  const d = new Date(Date.now() + days * 86400000)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export default function PublishOrderModal({
  onClose,
  onCreate,
}: {
  onClose: () => void
  onCreate: (order: Order) => void
}) {
  const [d, setD] = useState<Draft>({
    title: '',
    enterprise: '云灶文化传媒',
    industry: '影视制作',
    kind: 'DRAMA',
    genres: ['爽感逆袭'],
    styleLabel: '国风动漫',
    showType: '动画漫剧',
    episodeCount: '12',
    episodeDuration: '3',
    aspectRatio: '16:9',
    budget: '30000',
    deadline: todayPlus(21),
    mode: 'APPLY_SELECT',
    scopes: ['CLASS', 'STUDENT'],
    secrecy: '仅报名可见',
    allowShowcase: true,
    background: '',
    requirement: '',
    deliverables: [{ name: '分集剧本', desc: '含场景、动作与对白' }],
    criteria: [''],
    refs: [],
  })
  const [genreInput, setGenreInput] = useState('')
  const [error, setError] = useState('')
  const [fileInputKey, setFileInputKey] = useState(0)

  const patch = <K extends keyof Draft>(key: K, value: Draft[K]) => setD((prev) => ({ ...prev, [key]: value }))

  const toggleScope = (scope: ContractorScope) => {
    setD((prev) => ({
      ...prev,
      scopes: prev.scopes.includes(scope) ? prev.scopes.filter((s) => s !== scope) : [...prev.scopes, scope],
    }))
  }

  const addGenre = (g: string) => {
    const value = g.trim().replace(/^#/, '')
    if (!value) return
    setD((prev) => (prev.genres.includes(value) || prev.genres.length >= 5 ? prev : { ...prev, genres: [...prev.genres, value] }))
    setGenreInput('')
  }

  const submit = () => {
    if (!d.title.trim()) return setError('请填写订单标题')
    if (!d.enterprise.trim()) return setError('请填写企业名称')
    if (d.background.trim().length < 10) return setError('项目背景至少 10 个字，方便承接方判断')
    if (d.requirement.trim().length < 10) return setError('需求描述至少 10 个字')
    if (d.scopes.length === 0) return setError('请至少选择一种允许承接的主体')

    const order: Order = {
      id: `o-${Date.now()}`,
      code: `ORD-${new Date().getFullYear()}-${String(Math.floor(Math.random() * 9000) + 1000)}`,
      title: d.title.trim(),
      enterprise: { name: d.enterprise.trim(), industry: d.industry.trim() || '未填写', verified: true },
      kind: d.kind,
      genres: d.genres,
      styleLabel: d.styleLabel || undefined,
      showType: d.showType as '动画漫剧' | '仿真人剧',
      episodeCount: Number(d.episodeCount) || undefined,
      episodeDuration: Number(d.episodeDuration) || undefined,
      aspectRatio: d.aspectRatio,
      budget: Number(d.budget) || 0,
      deadline: d.deadline,
      mode: d.mode,
      contractorScope: d.scopes,
      status: 'RECRUITING',
      difficulty: '进阶',
      background: d.background.trim(),
      requirement: d.requirement.trim(),
      deliverables: d.deliverables
        .filter((x) => x.name.trim())
        .map((x, i) => ({ name: x.name.trim(), desc: x.desc.trim(), required: i === 0 })),
      criteria: d.criteria.map((c) => c.trim()).filter(Boolean),
      refs: d.refs.map((name) => ({ name, type: '文档' })),
      secrecy: d.secrecy as Order['secrecy'],
      allowShowcase: d.allowShowcase,
      applicants: [],
      createdAt: new Date().toISOString().slice(0, 16).replace('T', ' '),
    }
    onCreate(order)
  }

  return (
    <AppleModal title="发布内容制作需求" icon={Megaphone} onClose={onClose} width={800}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxHeight: '70vh', overflowY: 'auto', paddingRight: 4 }}>
        <SectionTitle title="需求信息" desc="这些信息会直接出现在广场卡片上，建议写清楚交付对象与体量" />
        <Field label="订单标题" required>
          <input
            className="input"
            value={d.title}
            onChange={(e) => patch('title', e.target.value)}
            placeholder="例如：国风漫剧《灶王传》第一季 12 集"
          />
        </Field>

        <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr 1fr', gap: 12 }}>
          <Field label="企业名称" required>
            <input className="input" value={d.enterprise} onChange={(e) => patch('enterprise', e.target.value)} />
          </Field>
          <Field label="行业">
            <input className="input" value={d.industry} onChange={(e) => patch('industry', e.target.value)} />
          </Field>
          <Field label="业务类型">
            <AppleSelect options={KIND_OPTIONS} value={d.kind} onChange={(v) => patch('kind', v)} portal />
          </Field>
        </div>

        <Field label="题材标签（最多 5 个）">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, padding: '8px 10px', border: '1px solid var(--border)', borderRadius: 'var(--radius-input)', background: 'var(--bg-card)' }}>
            {d.genres.map((g) => (
              <span key={g} className="oz-tag-input">
                #{g}
                <button type="button" onClick={() => patch('genres', d.genres.filter((x) => x !== g))} aria-label={`移除 ${g}`}>
                  <X size={10} />
                </button>
              </span>
            ))}
            <input
              value={genreInput}
              onChange={(e) => setGenreInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  addGenre(genreInput)
                }
              }}
              placeholder={d.genres.length >= 5 ? '已达上限' : '输入后回车添加'}
              disabled={d.genres.length >= 5}
              style={{ border: 'none', background: 'transparent', outline: 'none', color: 'var(--text-primary)', fontSize: 12.5, minWidth: 120, flex: 1 }}
            />
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
            {GENRE_PRESETS.filter((g) => !d.genres.includes(g)).map((g) => (
              <button key={g} type="button" className="oz-preset-chip" onClick={() => addGenre(g)}>
                + {g}
              </button>
            ))}
          </div>
        </Field>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 12 }}>
          <Field label="画风">
            <AppleSelect
              options={STYLE_OPTIONS.map((s) => ({ value: s, label: s }))}
              value={d.styleLabel}
              onChange={(v) => patch('styleLabel', v)}
              portal
            />
          </Field>
          <Field label="剧目类型">
            <AppleSelect
              options={SHOW_TYPE_OPTIONS.map((s) => ({ value: s, label: s }))}
              value={d.showType}
              onChange={(v) => patch('showType', v)}
              portal
            />
          </Field>
          <Field label="集数">
            <input
              className="input"
              value={d.episodeCount}
              inputMode="numeric"
              onChange={(e) => patch('episodeCount', e.target.value.replace(/[^\d]/g, ''))}
            />
          </Field>
          <Field label="单集时长（分钟）">
            <input
              className="input"
              value={d.episodeDuration}
              inputMode="numeric"
              onChange={(e) => patch('episodeDuration', e.target.value.replace(/[^\d]/g, ''))}
            />
          </Field>
        </div>

        <SectionTitle title="合作条件" desc="预算与截止时间影响承接意愿；平台仅记录预算，不代收代付" />
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
          <Field label="预算（积分）">
            <input
              className="input"
              value={d.budget}
              inputMode="numeric"
              onChange={(e) => patch('budget', e.target.value.replace(/[^\d]/g, ''))}
            />
          </Field>
          <Field label="截止时间">
            <input className="input" type="date" value={d.deadline} onChange={(e) => patch('deadline', e.target.value)} />
          </Field>
          <Field label="画幅">
            <AppleSelect
              options={[{ value: '16:9', label: '16:9 横屏' }, { value: '9:16', label: '9:16 竖屏' }]}
              value={d.aspectRatio}
              onChange={(v) => patch('aspectRatio', v)}
              portal
            />
          </Field>
        </div>

        <Field label="撮合方式">
          <AppleSelect options={MODE_OPTIONS} value={d.mode} onChange={(v) => patch('mode', v)} portal />
        </Field>

        <Field label="允许承接的主体">
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            {(Object.keys(SCOPE_META) as ContractorScope[]).map((s) => {
              const active = d.scopes.includes(s)
              return (
                <button
                  key={s}
                  type="button"
                  className={`oz-scope-card${active ? ' active' : ''}`}
                  onClick={() => toggleScope(s)}
                >
                  <span className="oz-scope-dot" />
                  <span style={{ display: 'flex', flexDirection: 'column', gap: 2, textAlign: 'left' }}>
                    <span style={{ fontSize: 12.5, fontWeight: 600 }}>{SCOPE_META[s].label}</span>
                    <span style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>{SCOPE_META[s].desc}</span>
                  </span>
                </button>
              )
            })}
          </div>
        </Field>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <Field label="保密等级">
            <AppleSelect
              options={SECRECY_OPTIONS.map((s) => ({ value: s, label: s }))}
              value={d.secrecy}
              onChange={(v) => patch('secrecy', v)}
              portal
            />
          </Field>
          <Field label="作品展示">
            <button
              type="button"
              className={`oz-scope-card${d.allowShowcase ? ' active' : ''}`}
              style={{ height: 38, alignItems: 'center' }}
              onClick={() => patch('allowShowcase', !d.allowShowcase)}
            >
              <span className="oz-scope-dot" />
              <span style={{ fontSize: 12.5, fontWeight: 600 }}>
                {d.allowShowcase ? '允许承接方公开展示作品' : '不公开作品'}
              </span>
            </button>
          </Field>
        </div>

        <SectionTitle title="需求正文" desc="项目背景与需求描述会作为创作工坊的初始设定，接单后一键带入项目" />
        <Field label="项目背景" required>
          <textarea
            className="textarea"
            rows={3}
            value={d.background}
            onChange={(e) => patch('background', e.target.value)}
            placeholder="企业介绍、项目来源、投放渠道与目标受众…"
            style={{ lineHeight: 1.7, fontSize: 12.5 }}
          />
        </Field>
        <Field label="需求描述" required>
          <textarea
            className="textarea"
            rows={6}
            value={d.requirement}
            onChange={(e) => patch('requirement', e.target.value)}
            placeholder="逐条写清创作要求，例如画风参考、节奏要求、禁用元素…"
            style={{ lineHeight: 1.7, fontSize: 12.5 }}
          />
        </Field>

        <SectionTitle title="交付与验收" />
        <Field label="交付物">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {d.deliverables.map((item, i) => (
              <div key={i} style={{ display: 'grid', gridTemplateColumns: '1fr 1.6fr 32px', gap: 8 }}>
                <input
                  className="input"
                  value={item.name}
                  onChange={(e) =>
                    patch('deliverables', d.deliverables.map((x, idx) => (idx === i ? { ...x, name: e.target.value } : x)))
                  }
                  placeholder="交付物名称"
                />
                <input
                  className="input"
                  value={item.desc}
                  onChange={(e) =>
                    patch('deliverables', d.deliverables.map((x, idx) => (idx === i ? { ...x, desc: e.target.value } : x)))
                  }
                  placeholder="规格说明"
                />
                <button
                  type="button"
                  className="oz-icon-btn"
                  aria-label="删除交付物"
                  disabled={d.deliverables.length <= 1}
                  onClick={() => patch('deliverables', d.deliverables.filter((_, idx) => idx !== i))}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
            <button
              type="button"
              className="btn btn-secondary"
              style={{ height: 32, alignSelf: 'flex-start', fontSize: 12, padding: '0 12px' }}
              onClick={() => patch('deliverables', [...d.deliverables, { name: '', desc: '' }])}
            >
              <Plus size={13} />
              添加交付物
            </button>
          </div>
        </Field>

        <Field label="验收标准">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {d.criteria.map((c, i) => (
              <div key={i} style={{ display: 'grid', gridTemplateColumns: '1fr 32px', gap: 8 }}>
                <input
                  className="input"
                  value={c}
                  onChange={(e) => patch('criteria', d.criteria.map((x, idx) => (idx === i ? e.target.value : x)))}
                  placeholder={`验收标准 ${i + 1}`}
                />
                <button
                  type="button"
                  className="oz-icon-btn"
                  aria-label="删除验收标准"
                  disabled={d.criteria.length <= 1}
                  onClick={() => patch('criteria', d.criteria.filter((_, idx) => idx !== i))}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
            <button
              type="button"
              className="btn btn-secondary"
              style={{ height: 32, alignSelf: 'flex-start', fontSize: 12, padding: '0 12px' }}
              onClick={() => patch('criteria', [...d.criteria, ''])}
            >
              <Plus size={13} />
              添加验收标准
            </button>
          </div>
        </Field>

        <Field label="参考素材">
          <label className="oz-upload">
            <Paperclip size={15} />
            <span style={{ fontSize: 12.5 }}>添加参考文件（示意，不会真实上传）</span>
            <input
              key={fileInputKey}
              type="file"
              multiple
              hidden
              onChange={(e) => {
                const names = Array.from(e.target.files || []).map((f) => f.name)
                if (names.length) patch('refs', [...d.refs, ...names])
                setFileInputKey((k) => k + 1)
              }}
            />
          </label>
          {d.refs.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
              {d.refs.map((name, i) => (
                <span key={`${name}-${i}`} className="oz-file">
                  <Paperclip size={12} />
                  {name}
                  <button type="button" onClick={() => patch('refs', d.refs.filter((_, idx) => idx !== i))} aria-label={`移除 ${name}`}>
                    <X size={10} />
                  </button>
                </span>
              ))}
            </div>
          )}
        </Field>

        {error && (
          <div className="oz-error">
            <AlertCircle size={14} />
            {error}
          </div>
        )}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 4 }}>
        <span style={{ fontSize: 11.5, color: 'var(--text-tertiary)' }}>发布后立即出现在广场「招募中」列表</span>
        <div style={{ flex: 1 }} />
        <button className="btn btn-secondary" onClick={onClose}>取消</button>
        <button className="btn btn-primary" onClick={submit}>
          <Megaphone size={15} />
          发布需求
        </button>
      </div>
    </AppleModal>
  )
}

function SectionTitle({ title, desc }: { title: string; desc?: string }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 3, paddingTop: 4 }}>
      <div style={{ fontSize: 13, fontWeight: 700, letterSpacing: '-0.01em' }}>{title}</div>
      {desc && <div style={{ fontSize: 11.5, color: 'var(--text-tertiary)', lineHeight: 1.6 }}>{desc}</div>}
    </div>
  )
}
