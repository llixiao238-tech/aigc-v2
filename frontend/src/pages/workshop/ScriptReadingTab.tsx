import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Check,
  ChevronDown,
  FileText,
  Film,
  History,
  Info,
  Loader2,
  Pencil,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import { api } from '../../api/client'
import { feedback } from '../../components/ui/feedback'

/* ============================ Types ============================ */

export interface ReadingScript {
  id: number
  scope?: string
  source?: string
  episodeId?: number | null
  title?: string | null
  createdAt?: string
  preview: string
  wordCount: number
}

export interface ReadingEpisode {
  id: number
  name: string
  sortOrder: number
}

interface ScriptReadingTabProps {
  scripts: ReadingScript[]
  episodes: ReadingEpisode[]
  /** 大纲评估用的隐藏剧本标题，需从列表中过滤 */
  hiddenTitle?: string
  onImport: () => void
  onOpenEpisode: (id: number) => void
  onDelete: (script: ReadingScript) => void
  /** 保存正文后通知父级刷新列表字数 */
  onUpdated?: () => void
}

const fmtWords = (n: number) => (n == null ? '0' : n.toLocaleString('zh-CN'))

interface ScriptChange {
  field: string
  type: string
  before: string
  after: string
}

interface ScriptVersionView {
  id: number
  versionNo: number
  source: string
  sourceLabel: string
  createdAt?: string
  wordCount: number
  changeSummary?: string
  changes: ScriptChange[]
  content?: string
}

const CHANGE_LABEL: Record<string, string> = {
  created: '初始版本',
  added: '新增',
  removed: '删除',
  modified: '修改',
}

const fmtTime = (iso?: string | null) => {
  if (!iso) return ''
  const d = new Date(iso)
  if (isNaN(d.getTime())) return String(iso)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

/* ============================ 组件 ============================ */

export default function ScriptReadingTab({
  scripts,
  episodes,
  hiddenTitle = '剧情大纲（系统）',
  onImport,
  onOpenEpisode,
  onDelete,
  onUpdated,
}: ScriptReadingTabProps) {
  const [search, setSearch] = useState('')
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [content, setContent] = useState('')
  const [loading, setLoading] = useState(false)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [saving, setSaving] = useState(false)
  // 版本管理状态
  const [versions, setVersions] = useState<ScriptVersionView[]>([])
  const [versionMenuOpen, setVersionMenuOpen] = useState(false)
  const [viewVersion, setViewVersion] = useState<ScriptVersionView | null>(null)
  const [versionContent, setVersionContent] = useState('')
  const [versionLoading, setVersionLoading] = useState(false)
  const [savingVersion, setSavingVersion] = useState(false)
  const [versionDetail, setVersionDetail] = useState<ScriptVersionView | null>(null)
  const versionMenuRef = useRef<HTMLDivElement | null>(null)

  const sortedEpisodes = useMemo(
    () => [...episodes].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)),
    [episodes],
  )

  /** 分集剧本按剧集分组，组内按创建时间升序 → v0 / v1 … */
  const episodeGroups = useMemo(() => {
    return sortedEpisodes
      .map((ep) => ({
        ep,
        versions: scripts
          .filter((s) => s.scope === 'EPISODE' && s.episodeId === ep.id)
          .sort((a, b) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime()),
      }))
      .filter((g) => !search.trim() || g.ep.name.toLowerCase().includes(search.trim().toLowerCase()))
  }, [scripts, sortedEpisodes, search])

  /** 全剧级剧本（排除大纲评估用的隐藏剧本） */
  const projectScripts = useMemo(
    () =>
      scripts
        .filter((s) => s.scope !== 'EPISODE' && (s.title || '') !== hiddenTitle)
        .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()),
    [scripts, hiddenTitle],
  )

  const allSelectable = useMemo(() => [...projectScripts, ...episodeGroups.flatMap((g) => g.versions)], [
    projectScripts,
    episodeGroups,
  ])

  // 默认选中最新一份剧本
  useEffect(() => {
    if (selectedId != null && allSelectable.some((s) => s.id === selectedId)) return
    setSelectedId(allSelectable[0]?.id ?? null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allSelectable])

  // 读取选中剧本正文
  useEffect(() => {
    setEditing(false)
    if (selectedId == null) {
      setContent('')
      return
    }
    let alive = true
    setLoading(true)
    api<{ content?: string }>(`/api/workshop/scripts/${selectedId}`)
      .then((res) => {
        if (alive) setContent(res?.content || '')
      })
      .catch(() => {
        if (alive) setContent('')
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [selectedId])

  const refreshVersions = async (scriptId: number) => {
    try {
      const list = await api<ScriptVersionView[]>(`/api/workshop/scripts/${scriptId}/versions`)
      setVersions(Array.isArray(list) ? list : [])
    } catch {
      setVersions([])
    }
  }

  // 切换剧本时重置版本视图并拉取版本列表
  useEffect(() => {
    setVersionMenuOpen(false)
    setViewVersion(null)
    setVersionContent('')
    setVersions([])
    if (selectedId != null) void refreshVersions(selectedId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId])

  // 点击菜单外部时收起版本下拉
  useEffect(() => {
    if (!versionMenuOpen) return
    const onDown = (e: MouseEvent) => {
      if (versionMenuRef.current && !versionMenuRef.current.contains(e.target as Node)) {
        setVersionMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [versionMenuOpen])

  const selected = allSelectable.find((s) => s.id === selectedId) || null
  const selectedEpisodeIdx = selected?.episodeId
    ? sortedEpisodes.findIndex((e) => e.id === selected.episodeId)
    : -1
  const latestVersion = versions[0] ?? null
  /** 正在查看历史版本时正文只读 */
  const readOnly = viewVersion != null

  const startEdit = () => {
    if (readOnly) return
    setDraft(content)
    setEditing(true)
  }

  const cancelEdit = () => {
    setEditing(false)
    setDraft('')
  }

  const saveEdit = async () => {
    if (!selected || saving) return
    if (!draft.trim()) {
      feedback.error('剧本内容不能为空')
      return
    }
    setSaving(true)
    try {
      await api(`/api/workshop/scripts/${selected.id}`, {
        method: 'PUT',
        body: JSON.stringify({ content: draft }),
      })
      setContent(draft)
      setEditing(false)
      onUpdated?.()
    } catch (err: any) {
      feedback.error(err?.message || '保存失败，请重试')
    } finally {
      setSaving(false)
    }
  }

  /** 查看历史版本 */
  const openVersion = async (v: ScriptVersionView) => {
    if (!selected) return
    setVersionMenuOpen(false)
    setVersionLoading(true)
    try {
      const detail = await api<ScriptVersionView>(`/api/workshop/scripts/${selected.id}/versions/${v.id}`)
      setViewVersion(detail)
      setVersionContent(detail.content || '')
      setEditing(false)
      setDraft('')
    } catch (err: any) {
      feedback.error(err?.message || '版本读取失败')
    } finally {
      setVersionLoading(false)
    }
  }

  const backToLatest = () => {
    setViewVersion(null)
    setVersionContent('')
    if (selected) void refreshVersions(selected.id)
  }

  /** 保存版本：编辑态会先落库正文，再生成快照 */
  const saveVersion = async () => {
    if (!selected || savingVersion) return
    const text = editing ? draft : content
    if (!text.trim()) {
      feedback.error('剧本内容不能为空')
      return
    }
    setSavingVersion(true)
    try {
      const detail = await api<ScriptVersionView>(`/api/workshop/scripts/${selected.id}/versions`, {
        method: 'POST',
        body: JSON.stringify({ content: text, source: 'MANUAL' }),
      })
      if (editing) {
        setContent(draft)
        setEditing(false)
        setDraft('')
        onUpdated?.()
      }
      setViewVersion(null)
      setVersionContent('')
      await refreshVersions(selected.id)
      feedback.success(`已保存为 v${detail.versionNo}`)
    } catch (err: any) {
      feedback.error(err?.message || '保存版本失败')
    } finally {
      setSavingVersion(false)
    }
  }

  const removeVersion = async (v: ScriptVersionView) => {
    if (!selected) return
    const ok = await feedback.confirm({
      title: '删除版本',
      message: `删除 v${v.versionNo} 版本？该操作不可撤销`,
      danger: true,
      confirmText: '删除',
    })
    if (!ok) return
    try {
      await api(`/api/workshop/scripts/${selected.id}/versions/${v.id}`, { method: 'DELETE' })
      if (viewVersion?.id === v.id) {
        setViewVersion(null)
        setVersionContent('')
      }
      await refreshVersions(selected.id)
    } catch (err: any) {
      feedback.error(err?.message || '删除版本失败')
    }
  }

  const openVersionInfo = async (v: ScriptVersionView | null) => {
    if (!selected || !v) return
    setVersionMenuOpen(false)
    try {
      const detail = await api<ScriptVersionView>(`/api/workshop/scripts/${selected.id}/versions/${v.id}`)
      setVersionDetail(detail)
    } catch (err: any) {
      feedback.error(err?.message || '版本信息读取失败')
    }
  }

  return (
    <div className="rds-root">
      <style>{`
        .rds-root { display: flex; gap: 16px; align-items: stretch; min-height: 560px; }
        .rds-side {
          width: 286px; flex-shrink: 0; display: flex; flex-direction: column;
          border: 1px solid var(--border-subtle); border-radius: 18px; background: var(--bg-card); overflow: hidden;
        }
        .rds-side-head { padding: 14px 14px 10px; border-bottom: 1px solid var(--border-subtle); }
        .rds-side-title { display: flex; align-items: center; font-size: 13px; font-weight: 750; color: var(--text-primary); }
        .rds-side-count { margin-left: auto; font-size: 11px; color: var(--text-muted); }
        .rds-search {
          margin-top: 10px; position: relative; display: flex; align-items: center;
        }
        .rds-search input {
          width: 100%; height: 32px; padding: 0 10px 0 30px; font-size: 12.5px; border-radius: 9px;
          border: 1px solid var(--border-subtle); background: var(--bg-hover); color: var(--text-primary); outline: none;
        }
        .rds-search svg { position: absolute; left: 9px; color: var(--text-muted); }
        .rds-list { flex: 1; overflow-y: auto; padding: 8px; }
        .rds-group-label {
          font-size: 10.5px; font-weight: 800; letter-spacing: 0.12em; color: var(--text-muted);
          padding: 8px 8px 6px;
        }
        .rds-item {
          width: 100%; text-align: left; display: flex; align-items: center; gap: 9px;
          padding: 9px 10px; border-radius: 11px; border: none; background: transparent;
          cursor: pointer; color: var(--text-secondary); transition: background 150ms ease, color 150ms ease;
        }
        .rds-item:hover { background: var(--bg-hover); color: var(--text-primary); }
        .rds-item.active { background: color-mix(in srgb, var(--accent) 14%, transparent); color: var(--text-primary); }
        .rds-item-no {
          width: 26px; height: 26px; flex-shrink: 0; border-radius: 8px; display: inline-flex;
          align-items: center; justify-content: center; font-size: 11px; font-weight: 700;
          background: var(--bg-hover); color: var(--text-muted);
        }
        .rds-item.active .rds-item-no { background: var(--accent); color: #fff; }
        .rds-item-body { flex: 1; min-width: 0; }
        .rds-item-name { font-size: 12.5px; font-weight: 650; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .rds-item-meta { font-size: 10.5px; color: var(--text-muted); margin-top: 2px; }
        .rds-versions { display: flex; flex-wrap: wrap; gap: 5px; padding: 2px 10px 8px 45px; }
        .rds-version {
          border: 1px solid var(--border-subtle); background: var(--bg-card); color: var(--text-secondary);
          font-size: 10.5px; font-weight: 650; padding: 2px 8px; border-radius: 9999px; cursor: pointer;
        }
        .rds-version.active { border-color: var(--accent); color: var(--accent, #a78bfa); background: color-mix(in srgb, var(--accent) 12%, transparent); }
        .rds-side-foot { padding: 10px; border-top: 1px solid var(--border-subtle); }
        .rds-main {
          flex: 1; min-width: 0; display: flex; flex-direction: column;
          border: 1px solid var(--border-subtle); border-radius: 18px; background: var(--bg-card); overflow: hidden;
        }
        .rds-main-head {
          padding: 14px 8px 14px 20px; border-bottom: 1px solid var(--border-subtle);
          display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
        }
        .rds-main-title { font-size: 15px; font-weight: 750; color: var(--text-primary); }
        .rds-main-meta { font-size: 11.5px; color: var(--text-muted); }
        .rds-tools { margin-left: auto; display: flex; gap: 7px; flex-wrap: wrap; }
        .rds-content {
          flex: 1; overflow-y: auto; padding: 26px 34px; font-size: 13.5px; line-height: 1.95;
          color: var(--text-secondary); white-space: pre-wrap; max-height: 640px;
        }
        .rds-editor {
          flex: 1; width: 100%; min-height: 420px; max-height: 640px; resize: vertical;
          padding: 26px 34px; border: none; outline: none;
          background: var(--bg-card); color: var(--text-primary);
          font-family: inherit; font-size: 13.5px; line-height: 1.95;
        }
        .rds-empty { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; color: var(--text-muted); font-size: 13px; }
        /* 版本切换 */
        .rds-ver { position: relative; }
        .rds-ver-trigger {
          display: inline-flex; align-items: center; gap: 7px; max-width: 240px;
          height: 30px; padding: 0 11px; border-radius: 9999px;
          border: 1px solid var(--border-subtle); background: var(--bg-card);
          color: var(--text-secondary); font-size: 12px; cursor: pointer;
          transition: border-color 160ms ease, color 160ms ease, background 160ms ease;
        }
        .rds-ver-trigger > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .rds-ver-trigger:hover, .rds-ver-trigger.is-open {
          border-color: var(--border-default); color: var(--text-primary); background: var(--bg-hover);
        }
        .rds-ver-caret { opacity: 0.6; flex-shrink: 0; transition: transform 180ms ease; }
        .rds-ver-trigger.is-open .rds-ver-caret { transform: rotate(180deg); }
        .rds-ver-menu {
          position: absolute; top: calc(100% + 6px); right: 0; z-index: 40;
          width: 300px; max-height: 320px; overflow-y: auto; padding: 6px;
          border-radius: 14px; border: 1px solid var(--border-default);
          background: var(--bg-card); box-shadow: 0 18px 44px rgba(0, 0, 0, 0.26);
        }
        .rds-ver-row {
          display: flex; align-items: center; gap: 8px; width: 100%;
          padding: 8px 8px 8px 10px; border-radius: 10px;
          color: var(--text-secondary); cursor: pointer; text-align: left;
          transition: background 140ms ease, color 140ms ease;
        }
        .rds-ver-row + .rds-ver-row { margin-top: 2px; }
        .rds-ver-row:hover { background: var(--bg-hover); color: var(--text-primary); }
        .rds-ver-row.is-active { background: color-mix(in srgb, var(--accent) 14%, transparent); color: var(--text-primary); }
        .rds-ver-main { display: flex; flex-direction: column; gap: 2px; min-width: 0; flex: 1; }
        .rds-ver-name { display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px; font-weight: 650; white-space: nowrap; }
        .rds-ver-badge {
          font-size: 10px; font-weight: 700; padding: 1px 7px; border-radius: 9999px;
          background: var(--bg-hover); color: var(--text-muted);
        }
        .rds-ver-row.is-active .rds-ver-badge { background: var(--bg-card); color: var(--accent); }
        .rds-ver-sub { font-size: 11px; color: var(--text-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .rds-ver-check { color: var(--accent); flex-shrink: 0; }
        .rds-ver-tools { display: flex; gap: 2px; flex-shrink: 0; }
        .rds-ver-tool {
          width: 24px; height: 24px; border-radius: 7px; border: none; background: transparent;
          color: var(--text-muted); display: inline-flex; align-items: center; justify-content: center; cursor: pointer;
        }
        .rds-ver-tool:hover { background: rgba(127, 127, 127, 0.16); color: var(--text-primary); }
        .rds-ver-tool.is-danger:hover { background: rgba(255, 69, 58, 0.14); color: #ff453a; }
        /* 历史版本只读提示 */
        .rds-ver-banner {
          display: flex; align-items: center; gap: 8px; margin: 12px 20px 0; padding: 10px 14px; border-radius: 12px;
          background: rgba(167, 139, 250, 0.12); color: var(--text-secondary); font-size: 12.5px;
        }
        .rds-ver-banner b { color: var(--text-primary); }
        .rds-ver-banner button {
          margin-left: auto; height: 28px; padding: 0 12px; border-radius: 9999px;
          border: 1px solid var(--border-subtle); background: var(--bg-card);
          color: var(--text-secondary); font-size: 12px; cursor: pointer;
        }
        .rds-ver-banner button:hover { color: var(--text-primary); border-color: var(--border-default); }
        /* 版本差异弹窗 */
        .rds-modal-overlay {
          position: fixed; inset: 0; z-index: 1200; background: rgba(0, 0, 0, 0.5);
          display: flex; align-items: center; justify-content: center; padding: 20px;
        }
        .rds-modal {
          width: min(600px, 94vw); max-height: 82vh; overflow-y: auto; background: var(--bg-card);
          border-radius: 20px; border: 1px solid var(--border-subtle); padding: 20px 22px;
        }
        .rds-modal-head { display: flex; align-items: center; gap: 9px; font-size: 14.5px; font-weight: 750; color: var(--text-primary); }
        .rds-modal-head svg { color: var(--accent, #a78bfa); }
        .rds-modal-tag {
          font-size: 10.5px; font-weight: 700; padding: 2px 8px; border-radius: 9999px;
          background: var(--bg-hover); color: var(--text-secondary);
        }
        .rds-modal-close {
          margin-left: auto; width: 26px; height: 26px; border-radius: 8px; border: none; background: transparent;
          color: var(--text-muted); display: inline-flex; align-items: center; justify-content: center; cursor: pointer;
        }
        .rds-modal-close:hover { background: var(--bg-hover); color: var(--text-primary); }
        .rds-modal-sub { margin: 6px 0 14px; font-size: 12px; color: var(--text-muted); }
        .rds-diff-row { padding: 10px 12px; border-radius: 12px; background: var(--bg-hover); margin-bottom: 8px; }
        .rds-diff-head { display: flex; align-items: center; gap: 8px; margin-bottom: 5px; font-size: 12.5px; color: var(--text-primary); }
        .rds-diff-type { font-size: 10.5px; font-weight: 700; padding: 1px 8px; border-radius: 9999px; background: var(--bg-card); color: var(--text-secondary); }
        .rds-diff-type.added, .rds-diff-type.created { color: #34c759; }
        .rds-diff-type.removed { color: #ff453a; }
        .rds-diff-type.modified { color: #f59e0b; }
        .rds-diff-before, .rds-diff-after { font-size: 12px; line-height: 1.65; color: var(--text-secondary); }
        .rds-diff-before { text-decoration: line-through; opacity: 0.65; }
        .rds-diff-after { color: var(--text-primary); }
        .rds-diff-empty { padding: 14px 0; font-size: 12.5px; color: var(--text-muted); }
        @media (max-width: 900px) {
          .rds-root { flex-direction: column; }
          .rds-side { width: 100%; max-height: 300px; }
        }
      `}</style>

      {/* 左：剧集列表 */}
      <div className="rds-side">
        <div className="rds-side-head">
          <div className="rds-side-title">
            剧集列表
            <span className="rds-side-count">{sortedEpisodes.length} 集</span>
          </div>
          <div className="rds-search">
            <Search size={13} />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="搜索剧集…" />
          </div>
        </div>
        <div className="rds-list">
          {projectScripts.length > 0 && (
            <>
              <div className="rds-group-label">全剧剧本</div>
              {projectScripts.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className={`rds-item${s.id === selectedId ? ' active' : ''}`}
                  onClick={() => setSelectedId(s.id)}
                >
                  <span className="rds-item-no">
                    <FileText size={13} />
                  </span>
                  <span className="rds-item-body">
                    <span className="rds-item-name">{s.title || '项目剧本'}</span>
                    <span className="rds-item-meta">{fmtWords(s.wordCount)} 字</span>
                  </span>
                </button>
              ))}
            </>
          )}
          <div className="rds-group-label">分集剧本</div>
          {episodeGroups.length === 0 && <div style={{ padding: '10px 8px', fontSize: 12, color: 'var(--text-muted)' }}>暂无匹配的分集</div>}
          {episodeGroups.map((g, idx) => {
            const activeGroup = selected?.episodeId === g.ep.id
            const latest = g.versions[g.versions.length - 1]
            return (
              <div key={g.ep.id}>
                <button
                  type="button"
                  className={`rds-item${activeGroup ? ' active' : ''}`}
                  onClick={() => latest && setSelectedId(latest.id)}
                >
                  <span className="rds-item-no">{idx + 1}</span>
                  <span className="rds-item-body">
                    <span className="rds-item-name">{g.ep.name}</span>
                    <span className="rds-item-meta">
                      {g.versions.length ? `${g.versions.length} 个版本` : '暂无剧本'}
                    </span>
                  </span>
                </button>
                {activeGroup && g.versions.length > 1 && (
                  <div className="rds-versions">
                    {g.versions.map((v, vi) => (
                      <button
                        key={v.id}
                        type="button"
                        className={`rds-version${v.id === selectedId ? ' active' : ''}`}
                        onClick={() => setSelectedId(v.id)}
                        title={`${fmtWords(v.wordCount)} 字`}
                      >
                        v{vi}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </div>
        <div className="rds-side-foot">
          <button
            className="btn btn-primary"
            style={{ width: '100%', height: 36, borderRadius: 11, gap: 6, fontSize: 12.5 }}
            onClick={onImport}
          >
            <Upload size={14} />
            导入剧本
          </button>
        </div>
      </div>

      {/* 右：阅读器 */}
      <div className="rds-main">
        {!selected ? (
          <div className="rds-empty">
            <FileText size={28} />
            还没有可预览的剧本
          </div>
        ) : (
          <>
            <div className="rds-main-head">
              <span className="rds-main-title">
                {selected.scope === 'EPISODE' && selectedEpisodeIdx >= 0
                  ? `第 ${String(selectedEpisodeIdx + 1).padStart(2, '0')} 集 · ${selected.title || sortedEpisodes[selectedEpisodeIdx]?.name || ''}`
                  : selected.title || '项目剧本'}
              </span>
              <span className="rds-main-meta">
                {fmtWords(editing ? draft.length : (viewVersion ? versionContent.length : content.length) || selected.wordCount)} 字
                {' · '}
                {viewVersion
                  ? `v${viewVersion.versionNo}`
                  : latestVersion
                    ? `最新 v${latestVersion.versionNo}`
                    : '未建版本'}
              </span>
              <div className="rds-tools">
                {/* 版本切换：下拉内查看历史版本、版本信息与删除 */}
                <div className="rds-ver" ref={versionMenuRef}>
                  <button
                    type="button"
                    className={`rds-ver-trigger${versionMenuOpen ? ' is-open' : ''}`}
                    onClick={() => setVersionMenuOpen((v) => !v)}
                    aria-haspopup="menu"
                    aria-expanded={versionMenuOpen}
                    title="切换剧本版本"
                  >
                    <History size={13} />
                    <span>
                      {viewVersion
                        ? `v${viewVersion.versionNo} · ${fmtTime(viewVersion.createdAt)}`
                        : latestVersion
                          ? `最新 v${latestVersion.versionNo} · ${fmtTime(latestVersion.createdAt)}`
                          : '未建版本'}
                    </span>
                    <ChevronDown size={13} className="rds-ver-caret" />
                  </button>
                  {versionMenuOpen && (
                    <div className="rds-ver-menu" role="menu">
                      <div
                        className={`rds-ver-row${viewVersion == null ? ' is-active' : ''}`}
                        role="menuitem"
                        tabIndex={0}
                        onClick={backToLatest}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            backToLatest()
                          }
                        }}
                      >
                        <span className="rds-ver-main">
                          <span className="rds-ver-name">最新版（编辑中）</span>
                          <span className="rds-ver-sub">
                            {latestVersion
                              ? `最近保存 v${latestVersion.versionNo} · ${fmtTime(latestVersion.createdAt)}`
                              : '还没有保存过版本'}
                          </span>
                        </span>
                        {viewVersion == null && <Check size={14} className="rds-ver-check" />}
                      </div>
                      {versions.map((v) => (
                        <div
                          key={v.id}
                          className={`rds-ver-row${viewVersion?.id === v.id ? ' is-active' : ''}`}
                          role="menuitem"
                          tabIndex={0}
                          onClick={() => void openVersion(v)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault()
                              void openVersion(v)
                            }
                          }}
                        >
                          <span className="rds-ver-main">
                            <span className="rds-ver-name">
                              v{v.versionNo}
                              <span className="rds-ver-badge">{v.sourceLabel}</span>
                            </span>
                            <span className="rds-ver-sub">
                              {fmtTime(v.createdAt) || '—'} · {v.changes.length} 处变更
                            </span>
                          </span>
                          <span className="rds-ver-tools">
                            <button
                              type="button"
                              className="rds-ver-tool"
                              title="查看版本信息"
                              aria-label={`查看 v${v.versionNo} 版本信息`}
                              onClick={(e) => {
                                e.stopPropagation()
                                void openVersionInfo(v)
                              }}
                            >
                              <Info size={13} />
                            </button>
                            <button
                              type="button"
                              className="rds-ver-tool is-danger"
                              title="删除该版本"
                              aria-label={`删除 v${v.versionNo}`}
                              onClick={(e) => {
                                e.stopPropagation()
                                void removeVersion(v)
                              }}
                            >
                              <Trash2 size={13} />
                            </button>
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <button
                  className="btn btn-secondary"
                  style={{ height: 30, borderRadius: 9999, padding: '0 12px', gap: 5, fontSize: 12 }}
                  onClick={saveVersion}
                  disabled={savingVersion || readOnly}
                  title={readOnly ? '历史版本只读，请先返回最新版' : '把当前正文保存为一个版本'}
                >
                  {savingVersion ? <Loader2 size={13} className="ph-spin" /> : <Check size={13} />}
                  {savingVersion ? '保存中…' : '保存版本'}
                </button>
                {selected.episodeId && (
                  <button
                    className="btn btn-secondary"
                    style={{ height: 30, borderRadius: 9999, padding: '0 12px', gap: 5, fontSize: 12 }}
                    onClick={() => onOpenEpisode(selected.episodeId!)}
                    disabled={editing}
                  >
                    <Film size={13} />
                    打开剧集
                  </button>
                )}
                {editing ? (
                  <>
                    <button
                      className="btn btn-secondary"
                      style={{ height: 30, borderRadius: 9999, padding: '0 12px', gap: 5, fontSize: 12 }}
                      onClick={cancelEdit}
                      disabled={saving}
                    >
                      取消
                    </button>
                    <button
                      className="btn btn-primary"
                      style={{ height: 30, borderRadius: 9999, padding: '0 14px', gap: 5, fontSize: 12 }}
                      onClick={saveEdit}
                      disabled={saving}
                    >
                      {saving ? <Loader2 size={13} className="ph-spin" /> : null}
                      {saving ? '保存中…' : '保存'}
                    </button>
                  </>
                ) : (
                  <button
                    className="btn btn-secondary"
                    style={{ height: 30, borderRadius: 9999, padding: '0 12px', gap: 5, fontSize: 12 }}
                    onClick={startEdit}
                    disabled={readOnly}
                    title={readOnly ? '历史版本只读，请先返回最新版' : '编辑剧本正文'}
                  >
                    <Pencil size={13} />
                    编辑
                  </button>
                )}
                <button
                  className="ph-script-del"
                  style={{ height: 30, padding: '0 8px', background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}
                  title="删除剧本"
                  onClick={() => onDelete(selected)}
                  disabled={editing || readOnly}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
            {readOnly && viewVersion && (
              <div className="rds-ver-banner">
                <History size={14} />
                <span>
                  正在查看 <b>v{viewVersion.versionNo} · {fmtTime(viewVersion.createdAt)}</b>
                  （{viewVersion.sourceLabel}，只读）
                </span>
                {versionLoading && <Loader2 size={13} className="ph-spin" />}
                <button type="button" onClick={backToLatest}>
                  返回最新版
                </button>
              </div>
            )}
            {readOnly ? (
              <div className="rds-content">
                {versionLoading ? (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, color: 'var(--text-muted)' }}>
                    <Loader2 size={14} className="ph-spin" /> 加载版本正文…
                  </span>
                ) : (
                  versionContent || '（空版本）'
                )}
              </div>
            ) : editing ? (
              <textarea
                className="rds-editor"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="编辑剧本正文…"
                autoFocus
              />
            ) : (
              <div className="rds-content">
                {loading ? (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, color: 'var(--text-muted)' }}>
                    <Loader2 size={14} className="ph-spin" /> 加载正文…
                  </span>
                ) : (
                  content || '（空剧本）'
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* 版本信息：与上一版的差异 */}
      {versionDetail && (
        <div
          className="rds-modal-overlay"
          onClick={(e) => e.target === e.currentTarget && setVersionDetail(null)}
        >
          <div className="rds-modal" onClick={(e) => e.stopPropagation()}>
            <div className="rds-modal-head">
              <History size={16} />
              <span>
                v{versionDetail.versionNo} · {fmtTime(versionDetail.createdAt)}
              </span>
              <span className="rds-modal-tag">{versionDetail.sourceLabel}</span>
              <button type="button" className="rds-modal-close" onClick={() => setVersionDetail(null)}>
                <X size={16} />
              </button>
            </div>
            <div className="rds-modal-sub">
              {versionDetail.changeSummary ? `相较上一版：${versionDetail.changeSummary}` : '相较上一版的变动'}
            </div>
            {versionDetail.changes.length === 0 ? (
              <div className="rds-diff-empty">与上一版相比没有内容变化（重新保存了一次）。</div>
            ) : (
              versionDetail.changes.map((c, i) => (
                <div className="rds-diff-row" key={i}>
                  <div className="rds-diff-head">
                    <b>{c.field}</b>
                    <span className={`rds-diff-type ${c.type}`}>{CHANGE_LABEL[c.type] || c.type}</span>
                  </div>
                  {c.type !== 'created' && (
                    <div className="rds-diff-before">原：{c.before || '（空）'}</div>
                  )}
                  <div className="rds-diff-after">新：{c.after || '（空）'}</div>
                </div>
              ))
            )}
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
              <button className="btn btn-secondary" onClick={() => setVersionDetail(null)}>
                关闭
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
