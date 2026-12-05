import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Crosshair,
  Loader2,
  Save,
  Table2,
  X,
} from 'lucide-react'
import { api } from '../../api/client'
import './professional-shot-table.css'

/* -------------------------------- 字段字典 -------------------------------- */

const SHOT_SIZES = ['大远景', '远景', '全景', '中景', '中近景', '近景', '特写']
const CAMERA_ANGLES = ['平视', '俯拍', '仰拍', '鸟瞰', '荷兰角', '过肩', '主观']
const CAMERA_MOVES = ['固定', '摇镜头', '俯仰', '推镜头', '拉镜头', '移镜头', '跟拍', '手持', '升降']
const COMPOSITIONS = ['三分构图', '中心构图', '对称构图', '框中框', '引导线']
const LIGHTINGS = ['日景自然光', '夜景', '黄金时刻', '逆光', '侧光', '顶光', '实用光源', '低调光', '高调光']
const COLOR_TONES = ['冷色调', '暖色调', '中性', '高对比', '低饱和']
const EMOTIONS = ['平静', '紧张', '喜悦', '悲伤', '愤怒', '恐惧', '惊讶', '暧昧']
const TRANSITIONS = ['硬切', '淡入淡出', '叠化', '甩镜', '匹配剪辑']

const STATUS_META: Record<string, { label: string; cls: string }> = {
  DRAFT: { label: '草稿', cls: 'draft' },
  READY: { label: '待生成', cls: 'ready' },
  GENERATING: { label: '生成中', cls: 'generating' },
  COMPLETED: { label: '已完成', cls: 'completed' },
}

type ProFields = {
  /** 分镜稿正文（与画布分镜稿文本节点双向同步） */
  description: string | null
  shotSize: string | null
  cameraAngle: string | null
  cameraMove: string | null
  composition: string | null
  lighting: string | null
  colorTone: string | null
  emotion: string | null
  transition: string | null
  action: string | null
  dialogue: string | null
  narration: string | null
  soundEffect: string | null
  bgm: string | null
  durationSec: number | null
}

type Row = ProFields & {
  id: number
  sortOrder: number
  title?: string | null
  status: string
  updatedAt?: string | null
  finalOutputId?: number | null
}

export interface ProfessionalShotTableProps {
  shots: any[]
  selectedShotId?: number | null
  onSelectShot?: (id: number) => void
  onToast?: (msg: string, type?: 'success' | 'error' | 'info') => void
  /** 面板模式：嵌入列表三栏的中栏，背景透明以贴合页面主色 */
  variant?: 'panel' | 'full'
  /** 行内「在画布中定位」：切画布并居中到该分镜组 */
  onLocateShot?: (id: number) => void
  /** 面板模式右上角「返回详情」 */
  onExitPanel?: () => void
}

const EMPTY_FIELDS: ProFields = {
  description: null,
  shotSize: null,
  cameraAngle: null,
  cameraMove: null,
  composition: null,
  lighting: null,
  colorTone: null,
  emotion: null,
  transition: null,
  action: null,
  dialogue: null,
  narration: null,
  soundEffect: null,
  bgm: null,
  durationSec: null,
}

function toRow(s: any, index: number): Row {
  const fields: ProFields = { ...EMPTY_FIELDS };
  (Object.keys(EMPTY_FIELDS) as (keyof ProFields)[]).forEach((k) => {
    const v = s?.[k]
    if (v !== undefined && v !== null && v !== '') (fields as any)[k] = v
  })
  return {
    ...fields,
    id: Number(s.id),
    sortOrder: Number(s.sortOrder ?? index),
    title: s.title ?? null,
    status: s.status || 'DRAFT',
    updatedAt: s.updatedAt ?? null,
    finalOutputId: s.finalOutputId ?? null,
  }
}

/* -------------------------------- 主组件 -------------------------------- */

export default function ProfessionalShotTable({
  shots,
  selectedShotId,
  onSelectShot,
  onToast,
  variant = 'full',
  onLocateShot,
  onExitPanel,
}: ProfessionalShotTableProps) {
  const queryClient = useQueryClient()
  const [rows, setRows] = useState<Row[]>([])
  const [expandedId, setExpandedId] = useState<number | null>(null)
  const [selectedIds, setSelectedIds] = useState<number[]>([])
  const [savingIds, setSavingIds] = useState<number[]>([])
  const [savedId, setSavedId] = useState<number | null>(null)
  const [batchDuration, setBatchDuration] = useState('')
  const [batchApplying, setBatchApplying] = useState(false)

  // 仅在服务端数据真正变化（id 集合或 updatedAt）时同步，避免轮询覆盖正在编辑的单元格
  const signature = useMemo(
    () => shots.map((s) => `${s.id}:${s.updatedAt ?? ''}`).join('|'),
    [shots],
  )
  useEffect(() => {
    const ordered = shots
      .slice()
      .sort((a, b) => Number(a.sortOrder ?? 0) - Number(b.sortOrder ?? 0))
    setRows(ordered.map((s, i) => toRow(s, i)))
    setSelectedIds((prev) => prev.filter((id) => ordered.some((s) => Number(s.id) === id)))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature])

  const episodeId = useMemo(() => shots[0]?.episodeId, [shots])

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['episode-shots', episodeId] })
  }

  const totalDuration = rows.reduce((sum, r) => sum + (Number(r.durationSec) || 0), 0)
  const filledCount = rows.filter((r) => !!r.shotSize && !!r.cameraMove && !!r.durationSec).length

  const setField = (id: number, key: keyof ProFields, value: string | number | null) => {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, [key]: value } : r)))
  }

  const saveField = async (id: number, key: keyof ProFields, value: string | number | null) => {
    setSavingIds((prev) => (prev.includes(id) ? prev : [...prev, id]))
    try {
      await api(`/api/workshop/shots/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ [key]: value }),
      })
      setSavedId(id)
      window.setTimeout(() => setSavedId((cur) => (cur === id ? null : cur)), 1200)
      invalidate()
    } catch (err: any) {
      onToast?.(err?.message || '保存失败', 'error')
    } finally {
      setSavingIds((prev) => prev.filter((x) => x !== id))
    }
  }

  const commitSelect = (id: number, key: keyof ProFields, value: string) => {
    setField(id, key, value === '' ? null : value)
    void saveField(id, key, value === '' ? null : value)
  }

  const commitDuration = (id: number, raw: string) => {
    const n = raw.trim() === '' ? null : Math.max(1, Math.round(Number(raw)))
    if (raw.trim() !== '' && (Number.isNaN(n) || !n)) {
      onToast?.('时长需为正整数秒', 'error')
      return
    }
    if (n === null) return
    setField(id, 'durationSec', n)
    void saveField(id, 'durationSec', n)
  }

  const applyBatchDuration = async () => {
    const n = Math.max(1, Math.round(Number(batchDuration)))
    if (!n || Number.isNaN(n)) {
      onToast?.('请输入有效的时长', 'error')
      return
    }
    const targetIds = selectedIds.length > 0 ? selectedIds : rows.map((r) => r.id)
    if (targetIds.length === 0) return
    setBatchApplying(true)
    try {
      await api('/api/workshop/shots/batch', {
        method: 'PUT',
        body: JSON.stringify({ shotIds: targetIds, fields: { durationSec: n } }),
      })
      setRows((prev) => prev.map((r) => (targetIds.includes(r.id) ? { ...r, durationSec: n } : r)))
      invalidate()
      onToast?.(`已为 ${targetIds.length} 个分镜设置 ${n} 秒`, 'success')
    } catch (err: any) {
      onToast?.(err?.message || '批量设置失败', 'error')
    } finally {
      setBatchApplying(false)
    }
  }

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }
  const toggleAll = () => {
    setSelectedIds((prev) => (prev.length === rows.length ? [] : rows.map((r) => r.id)))
  }

  if (rows.length === 0) {
    return (
      <div className="pst-empty">
        <Table2 size={26} />
        <p>本集还没有分镜</p>
        <span>先回到「列表 / 画布」视图用 AI 拆分镜生成，再到这里补全镜头语言</span>
      </div>
    )
  }

  return (
    <div className={`pst-root${variant === 'panel' ? ' pst-panel' : ''}`}>
      <div className="pst-toolbar">
        {variant === 'panel' && (
          <span className="pst-panel-title">
            <Table2 size={14} />
            镜头编排
          </span>
        )}
        <div className="pst-summary">
          <span className="pst-summary-main">
            共 <b>{rows.length}</b> 镜
          </span>
          <span className="pst-summary-dot" />
          <span>
            总时长 <b>{totalDuration || '—'}</b> 秒
          </span>
          <span className="pst-summary-dot" />
          <span>
            已补齐 <b>{filledCount}</b> / {rows.length}
          </span>
          {selectedIds.length > 0 && <span className="pst-select-count">已选 {selectedIds.length}</span>}
        </div>
        <div className="pst-batch">
          <span className="pst-batch-label">
            <Clock size={13} />
            批量时长
          </span>
          <input
            className="pst-input pst-input-num"
            type="number"
            min={1}
            placeholder="秒"
            value={batchDuration}
            onChange={(e) => setBatchDuration(e.target.value)}
          />
          <button className="pst-btn" onClick={() => void applyBatchDuration()} disabled={batchApplying}>
            {batchApplying ? <Loader2 size={13} className="pst-spin" /> : <Save size={13} />}
            {selectedIds.length > 0 ? '应用到选中' : '应用到全部'}
          </button>
        </div>
        {variant === 'panel' && onExitPanel && (
          <button className="pst-exit" onClick={onExitPanel} title="返回分镜详情">
            <X size={13} />
            返回详情
          </button>
        )}
      </div>

      <div className="pst-scroll">
        <table className="pst-table">
          <thead>
            <tr>
              <th className="pst-col-check">
                <input
                  type="checkbox"
                  checked={rows.length > 0 && selectedIds.length === rows.length}
                  onChange={toggleAll}
                />
              </th>
              <th className="pst-col-no">镜号</th>
              <th className="pst-col-title">标题</th>
              <th>景别</th>
              <th>机位</th>
              <th>运镜</th>
              <th>构图</th>
              <th className="pst-col-dur">时长</th>
              <th>情绪</th>
              <th>转场</th>
              <th className="pst-col-dialogue">台词</th>
              <th className="pst-col-status">状态</th>
              <th className="pst-col-more" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r, idx) => {
              const saving = savingIds.includes(r.id)
              const saved = savedId === r.id
              const expanded = expandedId === r.id
              const meta = STATUS_META[r.status] || STATUS_META.DRAFT
              return (
                <FragmentRow
                  key={r.id}
                  row={r}
                  index={idx}
                  saving={saving}
                  saved={saved}
                  expanded={expanded}
                  meta={meta}
                  active={selectedShotId === r.id}
                  checked={selectedIds.includes(r.id)}
                  onToggleCheck={() => toggleSelect(r.id)}
                  onSelect={() => onSelectShot?.(r.id)}
                  onToggleExpand={() => setExpandedId(expanded ? null : r.id)}
                  onLocate={onLocateShot ? () => onLocateShot(r.id) : undefined}
                  onCommitSelect={commitSelect}
                  onCommitDuration={commitDuration}
                  onChangeText={(key, value) => setField(r.id, key, value)}
                  onCommitText={(key, value) => {
                    setField(r.id, key, value)
                    void saveField(r.id, key, value === '' ? null : value)
                  }}
                />
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

/* -------------------------------- 行组件 -------------------------------- */

function FragmentRow({
  row,
  index,
  saving,
  saved,
  expanded,
  meta,
  active,
  checked,
  onToggleCheck,
  onSelect,
  onToggleExpand,
  onLocate,
  onCommitSelect,
  onCommitDuration,
  onChangeText,
  onCommitText,
}: {
  row: Row
  index: number
  saving: boolean
  saved: boolean
  expanded: boolean
  meta: { label: string; cls: string }
  active: boolean
  checked: boolean
  onToggleCheck: () => void
  onSelect: () => void
  onToggleExpand: () => void
  onLocate?: () => void
  onCommitSelect: (id: number, key: keyof ProFields, value: string) => void
  onCommitDuration: (id: number, value: string) => void
  onChangeText: (key: keyof ProFields, value: string) => void
  onCommitText: (key: keyof ProFields, value: string) => void
}) {
  return (
    <>
      <tr className={`pst-row${active ? ' is-active' : ''}`} onClick={onSelect}>
        <td className="pst-col-check" onClick={(e) => e.stopPropagation()}>
          <input type="checkbox" checked={checked} onChange={onToggleCheck} />
        </td>
        <td className="pst-col-no">
          <span className="pst-no">{row.sortOrder ?? index + 1}</span>
        </td>
        <td className="pst-col-title">
          <span className="pst-title" title={row.title || ''}>
            {row.title || `分镜 ${row.sortOrder ?? index + 1}`}
          </span>
          {saving ? (
            <Loader2 size={12} className="pst-spin pst-row-state" />
          ) : saved ? (
            <Check size={12} className="pst-row-state pst-row-saved" />
          ) : null}
        </td>
        <td>
          <SelectCell value={row.shotSize} options={SHOT_SIZES} onChange={(v) => onCommitSelect(row.id, 'shotSize', v)} />
        </td>
        <td>
          <SelectCell value={row.cameraAngle} options={CAMERA_ANGLES} onChange={(v) => onCommitSelect(row.id, 'cameraAngle', v)} />
        </td>
        <td>
          <SelectCell value={row.cameraMove} options={CAMERA_MOVES} onChange={(v) => onCommitSelect(row.id, 'cameraMove', v)} />
        </td>
        <td>
          <SelectCell value={row.composition} options={COMPOSITIONS} onChange={(v) => onCommitSelect(row.id, 'composition', v)} />
        </td>
        <td className="pst-col-dur">
          <DurationCell value={row.durationSec} onCommit={(v) => onCommitDuration(row.id, v)} />
        </td>
        <td>
          <SelectCell value={row.emotion} options={EMOTIONS} onChange={(v) => onCommitSelect(row.id, 'emotion', v)} />
        </td>
        <td>
          <SelectCell value={row.transition} options={TRANSITIONS} onChange={(v) => onCommitSelect(row.id, 'transition', v)} />
        </td>
        <td className="pst-col-dialogue">
          <TextCell
            value={row.dialogue || ''}
            placeholder="—"
            onChange={(v) => onChangeText('dialogue', v)}
            onCommit={(v) => onCommitText('dialogue', v)}
          />
        </td>
        <td className="pst-col-status">
          {row.finalOutputId ? (
            <span className="pst-status final">已定稿</span>
          ) : (
            <span className={`pst-status ${meta.cls}`}>{meta.label}</span>
          )}
        </td>
        <td className="pst-col-more" onClick={(e) => e.stopPropagation()}>
          {onLocate && (
            <button className="pst-expand pst-locate" onClick={onLocate} title="在画布中定位该分镜">
              <Crosshair size={14} />
            </button>
          )}
          <button className="pst-expand" onClick={onToggleExpand} title={expanded ? '收起详情' : '展开详情'}>
            {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </button>
        </td>
      </tr>

      {expanded && (
        <tr className="pst-detail-row">
          <td colSpan={13}>
            <div className="pst-detail">
              <DetailField label="画面描述" hint="分镜稿正文，与画布中的分镜稿文本双向同步" wide>
                <TextAreaCell
                  value={row.description || ''}
                  placeholder="镜头画面、人物调度、氛围…"
                  onChange={(v) => onChangeText('description', v)}
                  onCommit={(v) => onCommitText('description', v)}
                />
              </DetailField>
              <DetailField label="光线" hint="画面的光源与氛围">
                <SelectCell
                  value={row.lighting}
                  options={LIGHTINGS}
                  onChange={(v) => onCommitSelect(row.id, 'lighting', v)}
                />
              </DetailField>
              <DetailField label="色调" hint="整体色温与饱和度">
                <SelectCell
                  value={row.colorTone}
                  options={COLOR_TONES}
                  onChange={(v) => onCommitSelect(row.id, 'colorTone', v)}
                />
              </DetailField>
              <DetailField label="画面动作" hint="镜头内发生的事件，供视频生成使用" wide>
                <TextAreaCell
                  value={row.action || ''}
                  placeholder="人物动作、走位、环境变化…"
                  onChange={(v) => onChangeText('action', v)}
                  onCommit={(v) => onCommitText('action', v)}
                />
              </DetailField>
              <DetailField label="旁白" hint="画外音文本" wide>
                <TextAreaCell
                  value={row.narration || ''}
                  placeholder="画外音、解说词…"
                  onChange={(v) => onChangeText('narration', v)}
                  onCommit={(v) => onCommitText('narration', v)}
                />
              </DetailField>
              <DetailField label="音效" hint="环境声与拟音">
                <TextCell
                  value={row.soundEffect || ''}
                  placeholder="雨声、门响…"
                  onChange={(v) => onChangeText('soundEffect', v)}
                  onCommit={(v) => onCommitText('soundEffect', v)}
                />
              </DetailField>
              <DetailField label="BGM" hint="配乐基调">
                <TextCell
                  value={row.bgm || ''}
                  placeholder="低沉弦乐…"
                  onChange={(v) => onChangeText('bgm', v)}
                  onCommit={(v) => onCommitText('bgm', v)}
                />
              </DetailField>
            </div>
          </td>
        </tr>
      )}
    </>
  )
}

/* -------------------------------- 单元格 -------------------------------- */

function SelectCell({
  value,
  options,
  onChange,
}: {
  value: string | null
  options: string[]
  onChange: (value: string) => void
}) {
  return (
    <select
      className={`pst-select${value ? '' : ' is-empty'}`}
      value={value || ''}
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">未设置</option>
      {options.map((o) => (
        <option key={o} value={o}>
          {o}
        </option>
      ))}
    </select>
  )
}

function DurationCell({ value, onCommit }: { value: number | null; onCommit: (v: string) => void }) {
  return (
    <div className="pst-dur" onClick={(e) => e.stopPropagation()}>
      <input
        className="pst-input pst-input-num"
        type="number"
        min={1}
        defaultValue={value ?? ''}
        key={value ?? 'empty'}
        placeholder="—"
        onBlur={(e) => {
          const v = e.target.value
          if (v !== '' && Number(v) !== value) onCommit(v)
        }}
      />
      <span className="pst-dur-unit">s</span>
    </div>
  )
}

function TextCell({
  value,
  placeholder,
  onChange,
  onCommit,
}: {
  value: string
  placeholder?: string
  onChange: (v: string) => void
  onCommit: (v: string) => void
}) {
  return (
    <input
      className="pst-input pst-input-text"
      value={value}
      placeholder={placeholder}
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => onChange(e.target.value)}
      onBlur={(e) => onCommit(e.target.value)}
    />
  )
}

function TextAreaCell({
  value,
  placeholder,
  onChange,
  onCommit,
}: {
  value: string
  placeholder?: string
  onChange: (v: string) => void
  onCommit: (v: string) => void
}) {
  return (
    <textarea
      className="pst-textarea"
      value={value}
      placeholder={placeholder}
      rows={2}
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => onChange(e.target.value)}
      onBlur={(e) => onCommit(e.target.value)}
    />
  )
}

function DetailField({
  label,
  hint,
  wide,
  children,
}: {
  label: string
  hint?: string
  wide?: boolean
  children: ReactNode
}) {
  return (
    <div className={`pst-detail-field${wide ? ' is-wide' : ''}`}>
      <div className="pst-detail-label">
        {label}
        {hint && <span className="pst-detail-hint">{hint}</span>}
      </div>
      {children}
    </div>
  )
}
