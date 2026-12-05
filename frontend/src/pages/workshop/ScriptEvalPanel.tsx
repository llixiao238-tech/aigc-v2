import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { History, Loader2, Sparkles } from 'lucide-react'
import { api } from '../../api/client'

/* ============================ Types ============================ */

export interface EvalDim {
  key: string
  name: string
  score: number
  comment?: string
}

export interface EvalRecord {
  id: number
  version: number
  model?: string | null
  dimensionsJson?: string | null
  totalScore?: number | null
  grade?: string | null
  summary?: string | null
  createdAt?: string | null
}

const EMPTY_DIMS: EvalDim[] = [
  { key: 'structure', name: '故事结构', score: 0 },
  { key: 'character', name: '人物塑造', score: 0 },
  { key: 'conflict', name: '冲突张力', score: 0 },
  { key: 'pacing', name: '节奏控制', score: 0 },
  { key: 'dialogue', name: '对白质量', score: 0 },
  { key: 'visual', name: '视觉意象', score: 0 },
  { key: 'emotion', name: '情感共鸣', score: 0 },
  { key: 'theme', name: '主题表达', score: 0 },
  { key: 'logic', name: '逻辑严谨', score: 0 },
  { key: 'commercial', name: '商业吸引力', score: 0 },
  { key: 'originality', name: '原创性', score: 0 },
]

/* ============================ Helpers ============================ */

function parseDims(record?: EvalRecord | null): EvalDim[] {
  if (!record?.dimensionsJson) return []
  try {
    const dims = JSON.parse(record.dimensionsJson) as EvalDim[]
    if (!Array.isArray(dims)) return []
    return dims.map((d) => ({
      key: d.key,
      name: d.name || EMPTY_DIMS.find((x) => x.key === d.key)?.name || d.key,
      score: Number(d.score ?? 0),
      comment: d.comment || '',
    }))
  } catch {
    return []
  }
}

/* ============================ Radar chart ============================ */

function RadarChart({ dims }: { dims: EvalDim[] }) {
  const size = 260
  const c = size / 2
  const r = 92
  const n = dims.length || 1
  const point = (i: number, ratio: number) => {
    const angle = -Math.PI / 2 + (i * 2 * Math.PI) / n
    return [c + Math.cos(angle) * r * ratio, c + Math.sin(angle) * r * ratio]
  }
  const polygon = dims
    .map((d, i) => point(i, Math.max(0.05, Math.min(1, d.score / 100))).join(','))
    .join(' ')
  return (
    <svg className="se-radar-svg" viewBox={`0 0 ${size} ${size}`} width="100%" height="auto">
      {[0.33, 0.66, 1].map((ring) => (
        <polygon
          key={ring}
          points={dims.map((_, i) => point(i, ring).join(',')).join(' ')}
          className="se-radar-ring"
        />
      ))}
      {dims.map((_, i) => {
        const [x, y] = point(i, 1)
        return <line key={i} x1={c} y1={c} x2={x} y2={y} className="se-radar-axis" />
      })}
      <polygon points={polygon} className="se-radar-shape" />
      {dims.map((d, i) => {
        const [x, y] = point(i, Math.max(0.05, Math.min(1, d.score / 100)))
        return <circle key={d.key} cx={x} cy={y} r={3} className="se-radar-dot" />
      })}
      {dims.map((d, i) => {
        const [x, y] = point(i, 1.18)
        return (
          <text
            key={d.key}
            x={x}
            y={y}
            textAnchor={x < c - 4 ? 'end' : x > c + 4 ? 'start' : 'middle'}
            dominantBaseline="middle"
            className="se-radar-label"
          >
            {d.name}
          </text>
        )
      })}
    </svg>
  )
}

/* ============================ Data hooks ============================ */

export function useScriptEvaluation(scriptId?: number | null) {
  return useQuery({
    queryKey: ['script-latest-eval', scriptId],
    queryFn: () => api<EvalRecord | null>(`/api/workshop/scripts/${scriptId}/evaluation`),
    enabled: scriptId != null,
    retry: false,
    staleTime: 30_000,
  })
}

/** 剧本卡片上的评估结果徽标，同时作为打开评估面板的入口 */
export function ScriptEvalBadge({ scriptId }: { scriptId: number }) {
  const { data } = useScriptEvaluation(scriptId)
  const record = data && (data as EvalRecord).id ? (data as EvalRecord) : null
  if (!record) {
    return <span className="se-badge empty">未评估</span>
  }
  return (
    <span className="se-badge">
      <b>{Number(record.totalScore ?? 0).toFixed(1)}</b>
      {record.grade ? ` · ${record.grade}` : ''}
    </span>
  )
}

/* ============================ Panel ============================ */

export default function ScriptEvalPanel({
  scriptId,
  onToast,
}: {
  scriptId: number
  onToast?: (msg: string, type?: 'success' | 'error' | 'info') => void
}) {
  const queryClient = useQueryClient()
  const [selectedVersion, setSelectedVersion] = useState<number | null>(null)

  const { data: latest, isLoading } = useScriptEvaluation(scriptId)
  const { data: history = [] } = useQuery({
    queryKey: ['script-eval-history', scriptId],
    queryFn: () => api<EvalRecord[]>(`/api/workshop/scripts/${scriptId}/evaluations`),
    enabled: scriptId != null,
  })

  const latestSafe = latest && (latest as EvalRecord).id ? (latest as EvalRecord) : null

  const active = (() => {
    if (!latestSafe) return null
    if (selectedVersion == null) return latestSafe
    return history.find((e) => Number(e.version) === selectedVersion) || latestSafe
  })()

  const evaluate = useMutation({
    mutationFn: () =>
      api<any>(`/api/workshop/scripts/${scriptId}/evaluate`, {
        method: 'POST',
        body: JSON.stringify({}),
      }),
    onSuccess: (res: any) => {
      queryClient.invalidateQueries({ queryKey: ['script-latest-eval', scriptId] })
      queryClient.invalidateQueries({ queryKey: ['script-eval-history', scriptId] })
      setSelectedVersion(null)
      onToast?.(`评估完成：${res?.grade ?? '-'} · ${res?.totalScore ?? '-'} 分`, 'success')
    },
    onError: (err: any) => onToast?.(err?.message || '剧本评估失败', 'error'),
  })

  const dims = active ? parseDims(active) : []
  const totalScore = Number(active?.totalScore ?? 0)

  return (
    <div className="se-panel">
      <div className="se-toolbar">
        <span className="se-hint">11 个维度专业评分，每次评估保留历史版本。</span>
        <button
          className="btn btn-primary"
          disabled={evaluate.isPending}
          onClick={() => evaluate.mutate()}
          style={{ height: 34, padding: '0 16px', borderRadius: 9999, gap: 6, fontSize: 13 }}
        >
          {evaluate.isPending ? <Loader2 size={14} className="se-spin" /> : <Sparkles size={14} />}
          {latestSafe ? '重新评估' : '开始评估'}
        </button>
      </div>

      {isLoading ? (
        <div className="se-empty">
          <Loader2 size={16} className="se-spin" />
          读取评估结果…
        </div>
      ) : !active ? (
        <div className="se-empty">还没有评估结果，点击「开始评估」生成第一版专业评分。</div>
      ) : (
        <>
          <div className="se-score">
            <div
              className="se-ring"
              style={{
                background: `conic-gradient(var(--accent) ${Math.min(100, totalScore)}%, var(--bg-hover) 0)`,
              }}
            >
              <div className="se-ring-inner">
                <b>{totalScore.toFixed(1)}</b>
                <span>{active.grade || '-'}</span>
              </div>
            </div>
            <div className="se-score-meta">
              <div className="se-version">
                v{active.version} · {active.model || '启发式评分'}
              </div>
              <div className="se-summary">{active.summary || '暂无总评'}</div>
            </div>
          </div>

          <div className="se-radar">
            <RadarChart dims={dims.length ? dims : EMPTY_DIMS} />
          </div>

          <div className="se-dims">
            {dims.map((d) => (
              <div className="se-dim" key={d.key}>
                <div className="se-dim-head">
                  <span>{d.name}</span>
                  <b>{d.score}</b>
                </div>
                <div className="se-bar">
                  <div style={{ width: `${Math.min(100, d.score)}%` }} />
                </div>
                {d.comment && <div className="se-comment">{d.comment}</div>}
              </div>
            ))}
          </div>

          {history.length > 0 && (
            <div className="se-history">
              <div className="se-history-title">
                <History size={13} />
                历史版本
              </div>
              <div className="se-history-list">
                {history.map((e) => (
                  <button
                    key={e.id}
                    className={selectedVersion === Number(e.version) ? 'active' : ''}
                    onClick={() => setSelectedVersion(Number(e.version))}
                  >
                    v{String(e.version).padStart(2, '0')}
                    <span>{Number(e.totalScore ?? 0).toFixed(1)}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      <style>{`
        .se-panel { display: flex; flex-direction: column; gap: 14px; }
        .se-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
        .se-hint { font-size: 12.5px; color: var(--text-muted); }
        .se-empty {
          display: flex; align-items: center; justify-content: center; gap: 8px;
          padding: 36px 0; font-size: 13px; color: var(--text-muted);
        }
        .se-score {
          display: flex; align-items: center; gap: 16px; padding: 14px 16px;
          border: 1px solid var(--border-subtle); border-radius: 14px;
          background: var(--bg-hover);
        }
        .se-ring { width: 88px; height: 88px; border-radius: 50%; padding: 4px; flex-shrink: 0; }
        .se-ring-inner {
          width: 100%; height: 100%; border-radius: 50%; background: var(--bg-card);
          display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1px;
        }
        .se-ring-inner b { font-size: 22px; font-weight: 700; color: var(--text-primary); letter-spacing: -0.5px; }
        .se-ring-inner span { font-size: 10.5px; color: var(--accent); letter-spacing: 1px; }
        .se-score-meta { flex: 1; min-width: 0; }
        .se-version { font-size: 12px; color: var(--text-muted); }
        .se-summary { margin-top: 6px; font-size: 13px; line-height: 1.75; color: var(--text-secondary); }
        .se-radar { padding: 4px 0; }
        .se-radar-svg { max-width: 300px; margin: 0 auto; display: block; }
        .se-radar-ring { fill: none; stroke: var(--border-subtle); }
        .se-radar-axis { stroke: var(--border-default); }
        .se-radar-shape { fill: color-mix(in srgb, var(--accent) 16%, transparent); stroke: var(--accent); stroke-width: 1.6; }
        .se-radar-dot { fill: var(--accent); }
        .se-radar-label { fill: var(--text-muted); font-size: 10px; }
        .se-dims { display: flex; flex-direction: column; gap: 10px; }
        .se-dim-head { display: flex; align-items: center; justify-content: space-between; font-size: 12.5px; color: var(--text-secondary); }
        .se-dim-head b { color: var(--text-primary); font-size: 12.5px; }
        .se-bar { height: 5px; margin-top: 5px; border-radius: 9999px; background: var(--bg-hover); overflow: hidden; }
        .se-bar > div { height: 100%; border-radius: 9999px; background: var(--accent); transition: width 300ms ease; }
        .se-comment { margin-top: 4px; font-size: 11.5px; line-height: 1.6; color: var(--text-muted); }
        .se-history { border-top: 1px solid var(--border-subtle); padding-top: 12px; }
        .se-history-title { display: flex; align-items: center; gap: 6px; font-size: 12px; color: var(--text-muted); margin-bottom: 8px; }
        .se-history-list { display: flex; flex-wrap: wrap; gap: 6px; }
        .se-history-list button {
          display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 10px;
          border: 1px solid var(--border-subtle); border-radius: 9999px; background: var(--bg-card);
          color: var(--text-secondary); font-size: 11.5px; cursor: pointer; transition: all 120ms ease;
        }
        .se-history-list button span { color: var(--text-muted); }
        .se-history-list button.active {
          border-color: color-mix(in srgb, var(--accent) 55%, transparent);
          background: var(--accent-light); color: var(--accent);
        }
        .se-history-list button.active span { color: var(--accent); }
        .se-badge {
          display: inline-flex; align-items: center; gap: 4px; height: 22px; padding: 0 9px;
          border-radius: 9999px; font-size: 11.5px; font-weight: 500;
          color: var(--accent); background: var(--accent-light);
          border: 1px solid color-mix(in srgb, var(--accent) 30%, transparent);
          white-space: nowrap;
        }
        .se-badge.empty { color: var(--text-muted); background: var(--bg-hover); border-color: var(--border-subtle); }
        .se-badge b { font-weight: 700; }
        .se-spin { animation: se-spin 900ms linear infinite; }
        @keyframes se-spin { to { transform: rotate(360deg); } }
      `}</style>
    </div>
  )
}
