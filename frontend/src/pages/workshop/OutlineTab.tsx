import { useEffect, useMemo, useRef, useState } from 'react'
import { BookOpen, Check, ChevronDown, Download, History, Info, Loader2, Plus, Sparkles, Trash2, Users, X } from 'lucide-react'
import { api } from '../../api/client'
import { feedback } from '../../components/ui/feedback'

/* ============================ Types ============================ */

export interface OutlineProject {
  id: number
  name: string
  synopsis?: string | null
  outlineJson?: string | null
  story?: string | null
  showType?: string
}

export interface OutlineEpisode {
  id: number
  name: string
  sortOrder: number
}

export interface OutlineRole {
  id: number
  name: string
  description?: string | null
  fileRef?: string | null
}

/** 故事线阶段：只描述叙事阶段，不逐集展开 */
export interface StoryStage {
  label: string
  desc: string
}

export interface OutlineData {
  logline: string
  highlights: string[]
  world: { label: string; value: string }[]
  storyline: { main: string; stages: StoryStage[] }
}

interface OutlineTabProps {
  project: OutlineProject
  /** 保留剧集参数以兼容父级传入，故事线不再逐集展示 */
  episodes?: OutlineEpisode[]
  roles: OutlineRole[]
  onToast: (msg: string, type?: 'success' | 'error') => void
  onOpenSubject: () => void
}

interface OutlineChange {
  field: string
  type: string
  before: string
  after: string
}

interface OutlineVersionView {
  id: number
  versionNo: number
  source: string
  sourceLabel: string
  createdAt?: string | null
  changes: OutlineChange[]
}

const fmtVersionTime = (iso?: string | null) => {
  if (!iso) return ''
  const d = new Date(iso)
  if (isNaN(d.getTime())) return iso
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

const CHANGE_LABEL: Record<string, string> = {
  created: '初始版本',
  added: '新增',
  removed: '删除',
  modified: '修改',
}

/* ============================ 工具 ============================ */

/** 世界观默认维度（不同类型剧可自由增删） */
const DEFAULT_WORLD = ['时代背景', '核心场景', '世界规则', '势力阵营']
/** 故事线默认阶段（叙事弧，而非分集） */
const DEFAULT_STAGES: StoryStage[] = [
  { label: '开局', desc: '' },
  { label: '升级', desc: '' },
  { label: '转折', desc: '' },
  { label: '高潮', desc: '' },
  { label: '结局', desc: '' },
]

function emptyOutline(): OutlineData {
  return {
    logline: '',
    highlights: [],
    world: DEFAULT_WORLD.map((label) => ({ label, value: '' })),
    storyline: { main: '', stages: DEFAULT_STAGES.map((s) => ({ ...s })) },
  }
}

function parseOutline(raw?: string | null, fallbackSynopsis?: string | null): OutlineData {
  const base = emptyOutline()
  if (raw && raw.trim()) {
    try {
      const parsed = JSON.parse(raw)
      if (parsed && typeof parsed === 'object') {
        const stages = Array.isArray(parsed?.storyline?.stages) && parsed.storyline.stages.length
          ? parsed.storyline.stages
              .filter((s: any) => s && typeof s === 'object')
              .map((s: any) => ({ label: String(s.label || ''), desc: String(s.desc || '') }))
          : base.storyline.stages
        return {
          logline: typeof parsed.logline === 'string' ? parsed.logline : '',
          highlights: Array.isArray(parsed.highlights) ? parsed.highlights.filter((x: any) => typeof x === 'string') : [],
          world:
            Array.isArray(parsed.world) && parsed.world.length
              ? parsed.world
                  .filter((w: any) => w && typeof w === 'object')
                  .map((w: any) => ({ label: String(w.label || ''), value: String(w.value || '') }))
              : base.world,
          storyline: {
            main: typeof parsed?.storyline?.main === 'string' ? parsed.storyline.main : '',
            stages: stages.length ? stages : base.storyline.stages,
          },
        }
      }
    } catch {
      // 旧数据：非 JSON 时降级为简介文本
    }
  }
  if (fallbackSynopsis && fallbackSynopsis.trim()) {
    const text = fallbackSynopsis.trim()
    return {
      ...base,
      logline: text.length > 120 ? text.slice(0, 120) : text,
      storyline: { main: text, stages: base.storyline.stages },
    }
  }
  return base
}

function outlineCompletion(data: OutlineData): number {
  const checks = [
    !!data.logline.trim(),
    data.world.some((w) => w.value.trim()),
    data.highlights.length > 0,
    data.storyline.stages.filter((s) => s.desc.trim()).length >= 3,
  ]
  return Math.round((checks.filter(Boolean).length / checks.length) * 100)
}

/* ============================ 组件 ============================ */

export default function OutlineTab({
  project,
  roles,
  onToast,
  onOpenSubject,
}: OutlineTabProps) {
  const [outline, setOutline] = useState<OutlineData>(() => parseOutline(project.outlineJson, project.synopsis))
  const [saving, setSaving] = useState(false)
  const [highlightInput, setHighlightInput] = useState('')
  /** 版本管理 */
  const [versions, setVersions] = useState<OutlineVersionView[]>([])
  const [versionId, setVersionId] = useState<number | null>(null)
  const [versionData, setVersionData] = useState<OutlineData | null>(null)
  const [versionLoading, setVersionLoading] = useState(false)
  const [savingVersion, setSavingVersion] = useState(false)
  const [diffVersion, setDiffVersion] = useState<OutlineVersionView | null>(null)
  /** 版本下拉菜单 */
  const [versionMenuOpen, setVersionMenuOpen] = useState(false)
  const versionMenuRef = useRef<HTMLDivElement | null>(null)

  const lastSyncedRef = useRef<string>(project.outlineJson || '')
  const skipSaveRef = useRef(true)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // 外部数据变化（切换项目 / Agent 回写）时同步本地状态
  useEffect(() => {
    const incoming = project.outlineJson || ''
    if (incoming !== lastSyncedRef.current) {
      lastSyncedRef.current = incoming
      skipSaveRef.current = true
      setOutline(parseOutline(project.outlineJson, project.synopsis))
    }
  }, [project.outlineJson, project.synopsis])

  // 防抖自动保存
  useEffect(() => {
    if (skipSaveRef.current) {
      skipSaveRef.current = false
      return
    }
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = setTimeout(async () => {
      const json = JSON.stringify(outline)
      setSaving(true)
      try {
        await api(`/api/workshop/projects/${project.id}/outline`, {
          method: 'PUT',
          body: JSON.stringify({ outlineJson: json }),
        })
        lastSyncedRef.current = json
      } catch (err: any) {
        onToast(err?.message || '大纲保存失败', 'error')
      } finally {
        setSaving(false)
      }
    }, 800)
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outline])

  const completion = useMemo(() => outlineCompletion(outline), [outline])
  const data = versionData ?? outline
  const readOnly = versionId != null

  /* ---- 版本列表 ---- */
  const loadVersions = async () => {
    try {
      const list = await api<OutlineVersionView[]>(`/api/workshop/projects/${project.id}/outline/versions`)
      setVersions(Array.isArray(list) ? list : [])
    } catch {
      // 版本列表失败不阻塞大纲编辑
    }
  }

  useEffect(() => {
    void loadVersions()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id, project.outlineJson])

  const selectVersion = async (value: string) => {
    if (value === 'latest') {
      setVersionId(null)
      setVersionData(null)
      return
    }
    const id = Number(value)
    setVersionId(id)
    setVersionLoading(true)
    try {
      const v = await api<OutlineVersionView & { outlineJson?: string }>(
        `/api/workshop/projects/${project.id}/outline/versions/${id}`,
      )
      setVersionData(parseOutline(v?.outlineJson || '', project.synopsis))
    } catch (err: any) {
      onToast(err?.message || '读取版本失败', 'error')
      setVersionId(null)
      setVersionData(null)
    } finally {
      setVersionLoading(false)
    }
  }

  const saveVersion = async () => {
    if (savingVersion || readOnly) return
    setSavingVersion(true)
    try {
      await api(`/api/workshop/projects/${project.id}/outline/versions`, {
        method: 'POST',
        body: JSON.stringify({ outlineJson: JSON.stringify(outline) }),
      })
      await loadVersions()
      onToast('已保存为新的版本', 'success')
    } catch (err: any) {
      onToast(err?.message || '保存版本失败', 'error')
    } finally {
      setSavingVersion(false)
    }
  }

  const openDiff = (target?: OutlineVersionView) => {
    const v = target ?? ((versionId != null ? versions.find((x) => x.id === versionId) : versions[0]) || null)
    if (!v) {
      onToast('还没有历史版本，先点击「保存」', 'error')
      return
    }
    setDiffVersion(v)
  }

  /* 版本下拉：点击外部或 Esc 关闭 */
  useEffect(() => {
    if (!versionMenuOpen) return
    const onDown = (e: MouseEvent) => {
      if (versionMenuRef.current && !versionMenuRef.current.contains(e.target as Node)) setVersionMenuOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setVersionMenuOpen(false)
    }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [versionMenuOpen])

  const pickVersion = (value: string) => {
    setVersionMenuOpen(false)
    void selectVersion(value)
  }

  const deleteVersion = async (v: OutlineVersionView) => {
    const ok = await feedback.confirm({
      title: '删除版本',
      message: `确认删除版本 v${v.versionNo}？删除后不可恢复。`,
      danger: true,
      confirmText: '删除',
    })
    if (!ok) return
    try {
      await api(`/api/workshop/projects/${project.id}/outline/versions/${v.id}`, { method: 'DELETE' })
      if (versionId === v.id) {
        setVersionId(null)
        setVersionData(null)
      }
      await loadVersions()
      onToast(`已删除版本 v${v.versionNo}`, 'success')
    } catch (err: any) {
      onToast(err?.message || '删除版本失败', 'error')
    }
  }

  const patch = (partial: Partial<OutlineData>) => {
    if (readOnly) return
    setOutline((prev) => ({ ...prev, ...partial }))
  }

  const addHighlight = () => {
    if (readOnly) return
    const v = highlightInput.trim()
    if (!v) return
    if (outline.highlights.includes(v)) {
      setHighlightInput('')
      return
    }
    patch({ highlights: [...outline.highlights, v] })
    setHighlightInput('')
  }

  const setStage = (idx: number, next: Partial<StoryStage>) => {
    if (readOnly) return
    const stages = outline.storyline.stages.map((s, i) => (i === idx ? { ...s, ...next } : s))
    patch({ storyline: { ...outline.storyline, stages } })
  }

  /* ---- Word 导出（Word 兼容 HTML，无需额外依赖） ---- */
  const exportWord = () => {
    const esc = (s: string) =>
      s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br/>')
    const worldHtml = data.world
      .filter((w) => w.label.trim() || w.value.trim())
      .map((w) => `<p><b>${esc(w.label || '维度')}：</b>${esc(w.value)}</p>`)
      .join('')
    const stagesHtml = data.storyline.stages
      .filter((s) => s.label.trim() || s.desc.trim())
      .map((s, i) => `<p><b>${i + 1}. ${esc(s.label || '阶段')}</b>：${esc(s.desc)}</p>`)
      .join('')
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"/><title>${esc(project.name)} - 剧情大纲</title>
<style>
body{font-family:"Microsoft YaHei",sans-serif;font-size:12pt;line-height:1.8;color:#222}
h1{font-size:20pt;margin-bottom:6pt}
h2{font-size:14pt;margin:18pt 0 6pt;border-bottom:1px solid #ddd;padding-bottom:3pt}
.tag{display:inline-block;margin-right:6pt;padding:1pt 8pt;border:1px solid #bbb;border-radius:10pt;font-size:10pt}
</style></head><body>
<h1>《${esc(project.name)}》剧情大纲</h1>
${data.logline ? `<h2>一句话故事</h2><p>${esc(data.logline)}</p>` : ''}
${data.highlights.length ? `<h2>核心看点</h2><p>${data.highlights.map((h) => `<span class="tag">${esc(h)}</span>`).join('')}</p>` : ''}
${worldHtml ? `<h2>世界观</h2>${worldHtml}` : ''}
${roles.length ? `<h2>主要角色</h2>${roles.map((r) => `<p><b>${esc(r.name)}：</b>${esc(r.description || '')}</p>`).join('')}` : ''}
${data.storyline.main || stagesHtml ? `<h2>故事线</h2>${data.storyline.main ? `<p>${esc(data.storyline.main)}</p>` : ''}${stagesHtml}` : ''}
</body></html>`
    const blob = new Blob(['\ufeff', html], { type: 'application/msword;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${project.name}-剧情大纲.doc`
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
    onToast('已导出 Word 文档', 'success')
  }

  return (
    <div className={`ot-root${readOnly ? ' is-readonly' : ''}`}>
      <style>{`
        .ot-root { display: flex; flex-direction: column; gap: 16px; }
        .ot-head { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
        .ot-title { font-size: 16px; font-weight: 750; color: var(--text-primary); }
        .ot-completion {
          display: inline-flex; align-items: center; gap: 6px; font-size: 11.5px; font-weight: 650;
          padding: 4px 10px; border-radius: 9999px; background: var(--bg-hover); color: var(--text-secondary);
        }
        .ot-actions { margin-left: auto; display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
        .ot-version { position: relative; }
        .ot-version-trigger {
          display: inline-flex; align-items: center; gap: 7px; max-width: 260px;
          height: 32px; padding: 0 12px 0 11px; border-radius: 9999px;
          border: 1px solid var(--border-subtle); background: var(--bg-card);
          color: var(--text-secondary); font-size: 12px; cursor: pointer;
          transition: border-color 160ms ease, color 160ms ease, background 160ms ease;
        }
        .ot-version-trigger > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .ot-version-trigger:hover, .ot-version-trigger.is-open {
          border-color: var(--border-default); color: var(--text-primary); background: var(--bg-hover);
        }
        .ot-version-trigger:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
        .ot-version-caret { opacity: 0.6; flex-shrink: 0; transition: transform 180ms ease; }
        .ot-version-trigger.is-open .ot-version-caret { transform: rotate(180deg); }
        .ot-version-menu {
          position: absolute; top: calc(100% + 6px); right: 0; z-index: 40;
          width: 312px; max-height: 324px; overflow-y: auto; padding: 6px;
          border-radius: 14px; border: 1px solid var(--border-default);
          background: var(--bg-card); box-shadow: 0 18px 44px rgba(0, 0, 0, 0.26);
          animation: ot-menu-in 140ms ease-out;
        }
        @keyframes ot-menu-in {
          from { opacity: 0; transform: translateY(-4px); }
          to { opacity: 1; transform: none; }
        }
        .ot-version-row {
          display: flex; align-items: center; gap: 8px; width: 100%;
          padding: 8px 8px 8px 10px; border-radius: 10px;
          color: var(--text-secondary); cursor: pointer; text-align: left;
          transition: background 140ms ease, color 140ms ease;
        }
        .ot-version-row + .ot-version-row { margin-top: 2px; }
        .ot-version-row:hover { background: var(--bg-hover); color: var(--text-primary); }
        .ot-version-row.is-active { background: var(--accent-light); color: var(--text-primary); }
        .ot-version-row:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
        .ot-version-main { display: flex; flex-direction: column; gap: 2px; min-width: 0; flex: 1; }
        .ot-version-name {
          display: inline-flex; align-items: center; gap: 6px;
          font-size: 12.5px; font-weight: 650; white-space: nowrap;
        }
        .ot-version-badge {
          font-size: 10px; font-weight: 700; padding: 1px 7px; border-radius: 9999px;
          background: var(--bg-hover); color: var(--text-muted);
        }
        .ot-version-row.is-active .ot-version-badge { background: var(--bg-card); color: var(--accent); }
        .ot-version-sub {
          font-size: 11px; color: var(--text-muted);
          white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
        }
        .ot-version-check { color: var(--accent); flex-shrink: 0; }
        .ot-version-tools { display: flex; gap: 2px; flex-shrink: 0; }
        .ot-version-tool {
          width: 24px; height: 24px; border-radius: 7px; border: none; background: transparent;
          color: var(--text-muted); display: inline-flex; align-items: center; justify-content: center;
          cursor: pointer; transition: background 140ms ease, color 140ms ease;
        }
        .ot-version-tool:hover { background: var(--bg-active, rgba(127, 127, 127, 0.16)); color: var(--text-primary); }
        .ot-version-tool.is-danger:hover { background: rgba(255, 69, 58, 0.14); color: #ff453a; }
        .ot-version-banner {
          display: flex; align-items: center; gap: 8px; padding: 10px 14px; border-radius: 12px;
          background: rgba(167,139,250,0.12); color: var(--text-secondary); font-size: 12.5px;
        }
        .ot-version-banner b { color: var(--text-primary); }
        .ot-version-banner button {
          margin-left: auto; height: 28px; padding: 0 12px; border-radius: 9999px;
          border: 1px solid var(--border-subtle); background: var(--bg-card);
          color: var(--text-secondary); font-size: 12px; cursor: pointer;
        }
        .ot-version-banner button:hover { color: var(--text-primary); border-color: var(--border-default); }
        /* 查看历史版本时只读 */
        .ot-root.is-readonly .ot-card input,
        .ot-root.is-readonly .ot-card textarea { pointer-events: none; }
        .ot-root.is-readonly .ot-card button { pointer-events: none; opacity: 0.45; }
        /* 版本差异弹窗 */
        .ot-modal-overlay {
          position: fixed; inset: 0; z-index: 1200; background: rgba(0,0,0,0.5);
          display: flex; align-items: center; justify-content: center; padding: 20px;
        }
        .ot-modal {
          width: min(620px, 94vw); max-height: 82vh; overflow-y: auto; background: var(--bg-card);
          border-radius: 20px; border: 1px solid var(--border-subtle); padding: 20px 22px;
        }
        .ot-modal-head { display: flex; align-items: center; gap: 9px; font-size: 14.5px; font-weight: 750; color: var(--text-primary); }
        .ot-modal-head svg { color: var(--accent, #a78bfa); }
        .ot-modal-tag {
          font-size: 10.5px; font-weight: 700; padding: 2px 8px; border-radius: 9999px;
          background: var(--bg-hover); color: var(--text-secondary);
        }
        .ot-modal-sub { margin: 6px 0 14px; font-size: 12px; color: var(--text-muted); }
        .ot-diff-row { padding: 10px 12px; border-radius: 12px; background: var(--bg-hover); margin-bottom: 8px; }
        .ot-diff-head { display: flex; align-items: center; gap: 8px; margin-bottom: 5px; font-size: 12.5px; color: var(--text-primary); }
        .ot-diff-type { font-size: 10.5px; font-weight: 700; padding: 1px 8px; border-radius: 9999px; background: var(--bg-card); color: var(--text-secondary); }
        .ot-diff-type.added, .ot-diff-type.created { color: #34c759; }
        .ot-diff-type.removed { color: #ff453a; }
        .ot-diff-type.modified { color: #f59e0b; }
        .ot-diff-before, .ot-diff-after { font-size: 12px; line-height: 1.65; color: var(--text-secondary); }
        .ot-diff-before { text-decoration: line-through; opacity: 0.65; }
        .ot-diff-after { color: var(--text-primary); }
        .ot-save-hint { font-size: 11.5px; color: var(--text-muted); display: inline-flex; align-items: center; gap: 5px; }
        .ot-card {
          border: 1px solid var(--border-subtle); border-radius: 18px; background: var(--bg-card);
          padding: 20px 22px;
        }
        .ot-card-head { display: flex; align-items: center; gap: 8px; margin-bottom: 14px; }
        .ot-card-head svg { color: var(--accent, #a78bfa); }
        .ot-card-title { font-size: 13.5px; font-weight: 750; color: var(--text-primary); }
        .ot-card-sub { font-size: 11.5px; color: var(--text-muted); }
        .ot-input {
          width: 100%; border: 1px solid transparent; background: transparent; border-radius: 10px;
          color: var(--text-primary); font-family: inherit; outline: none; transition: border-color 160ms ease, background 160ms ease;
        }
        .ot-input:hover { background: var(--bg-hover); }
        .ot-input:focus { border-color: color-mix(in srgb, var(--accent) 50%, transparent); background: var(--bg-card); }
        .ot-logline { font-size: 22px; font-weight: 700; line-height: 1.6; letter-spacing: -0.01em; padding: 6px 8px; }
        .ot-chips { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
        .ot-chip {
          display: inline-flex; align-items: center; gap: 5px; padding: 4px 8px 4px 10px; border-radius: 9999px;
          background: rgba(167,139,250,0.14); color: #c4b5fd; font-size: 12px; font-weight: 650;
        }
        .ot-chip button { border: none; background: transparent; color: inherit; display: inline-flex; cursor: pointer; padding: 0; opacity: .75; }
        .ot-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
        @media (max-width: 980px) { .ot-grid { grid-template-columns: 1fr; } }
        .ot-world-row { display: flex; gap: 8px; align-items: flex-start; margin-bottom: 8px; }
        .ot-world-label { width: 116px; flex-shrink: 0; font-size: 12.5px; font-weight: 650; padding: 8px; }
        .ot-world-value { flex: 1; font-size: 12.5px; line-height: 1.7; padding: 8px; resize: vertical; }
        .ot-icon-btn { border: none; background: transparent; color: var(--text-muted); cursor: pointer; padding: 5px; border-radius: 8px; display: inline-flex; }
        .ot-icon-btn:hover { background: var(--bg-hover); color: var(--text-primary); }
        .ot-role-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(196px, 1fr)); gap: 10px; }
        .ot-role {
          display: flex; gap: 10px; padding: 12px; border-radius: 14px; border: 1px solid var(--border-subtle);
          background: var(--bg-hover);
        }
        .ot-role-avatar {
          width: 38px; height: 38px; border-radius: 11px; flex-shrink: 0; overflow: hidden;
          display: flex; align-items: center; justify-content: center;
          background: color-mix(in srgb, var(--accent) 16%, transparent); color: var(--accent, #a78bfa);
          font-size: 15px; font-weight: 750;
        }
        .ot-role-avatar img { width: 100%; height: 100%; object-fit: cover; }
        .ot-empty { font-size: 12.5px; color: var(--text-muted); padding: 14px 4px; }

        /* 故事线：阶段轨道（可视化叙事弧） */
        .ot-arc {
          position: relative;
          display: grid;
          grid-auto-flow: column;
          grid-auto-columns: minmax(150px, 1fr);
          gap: 0;
          overflow-x: auto;
          padding-bottom: 4px;
          margin-top: 6px;
        }
        .ot-arc-stage { position: relative; padding: 26px 6px 6px; min-width: 0; }
        .ot-arc-stage::before {
          content: ''; position: absolute; top: 10px; left: 0; right: 0; height: 2px;
          background: linear-gradient(90deg, color-mix(in srgb, var(--accent) 65%, transparent), color-mix(in srgb, var(--accent) 18%, transparent));
        }
        .ot-arc-stage:last-child::before { background: linear-gradient(90deg, color-mix(in srgb, var(--accent) 65%, transparent), transparent); }
        .ot-arc-dot {
          position: absolute; top: 3px; left: 8px; width: 16px; height: 16px; border-radius: 50%;
          background: var(--accent, #a78bfa); box-shadow: 0 0 0 4px color-mix(in srgb, var(--accent) 18%, transparent);
          display: flex; align-items: center; justify-content: center; color: #fff; font-size: 9px; font-weight: 800;
        }
        .ot-arc-body {
          border: 1px solid var(--border-subtle); border-radius: 14px; background: var(--bg-hover);
          padding: 10px 10px 8px; height: 100%;
        }
        .ot-arc-label { font-size: 13px; font-weight: 750; padding: 2px 4px 6px; }
        .ot-arc-desc { font-size: 12px; line-height: 1.7; padding: 4px; resize: vertical; }
        .ot-arc-del { position: absolute; top: 24px; right: 4px; }
      `}</style>

      {/* 头部操作 */}
      <div className="ot-head">
        <span className="ot-title">剧情大纲</span>
        <span className="ot-completion">
          <Check size={12} /> 完成度 {completion}%
        </span>
        {saving && (
          <span className="ot-save-hint">
            <Loader2 size={12} className="ph-spin" /> 保存中
          </span>
        )}
        <div className="ot-actions">
          {/* 版本切换：下拉内展示版本信息，可查看 / 删除 */}
          <div className="ot-version" ref={versionMenuRef}>
            <button
              type="button"
              className={`ot-version-trigger${versionMenuOpen ? ' is-open' : ''}`}
              onClick={() => setVersionMenuOpen((v) => !v)}
              aria-haspopup="menu"
              aria-expanded={versionMenuOpen}
              title="切换大纲版本"
            >
              <History size={13} />
              <span>
                {versionId != null
                  ? `v${versions.find((v) => v.id === versionId)?.versionNo ?? '-'} · ${fmtVersionTime(
                      versions.find((v) => v.id === versionId)?.createdAt,
                    )}`
                  : `最新版（编辑中）${versions[0] ? ` · v${versions[0].versionNo}` : ''}`}
              </span>
              <ChevronDown size={13} className="ot-version-caret" />
            </button>

            {versionMenuOpen && (
              <div className="ot-version-menu" role="menu">
                <div
                  className={`ot-version-row${versionId == null ? ' is-active' : ''}`}
                  role="menuitem"
                  tabIndex={0}
                  onClick={() => pickVersion('latest')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      pickVersion('latest')
                    }
                  }}
                >
                  <span className="ot-version-main">
                    <span className="ot-version-name">最新版（编辑中）</span>
                    <span className="ot-version-sub">
                      {versions[0]
                        ? `最近保存 v${versions[0].versionNo} · ${fmtVersionTime(versions[0].createdAt)}`
                        : '还没有保存过版本'}
                    </span>
                  </span>
                  {versionId == null && <Check size={14} className="ot-version-check" />}
                </div>

                {versions.map((v) => (
                  <div
                    key={v.id}
                    className={`ot-version-row${versionId === v.id ? ' is-active' : ''}`}
                    role="menuitem"
                    tabIndex={0}
                    onClick={() => pickVersion(String(v.id))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        pickVersion(String(v.id))
                      }
                    }}
                  >
                    <span className="ot-version-main">
                      <span className="ot-version-name">
                        v{v.versionNo}
                        <span className="ot-version-badge">{v.sourceLabel}</span>
                      </span>
                      <span className="ot-version-sub">
                        {fmtVersionTime(v.createdAt) || '—'} · {v.changes.length} 处变更
                      </span>
                    </span>
                    <span className="ot-version-tools">
                      <button
                        type="button"
                        className="ot-version-tool"
                        title="查看版本信息"
                        aria-label={`查看 v${v.versionNo} 版本信息`}
                        onClick={(e) => {
                          e.stopPropagation()
                          setVersionMenuOpen(false)
                          openDiff(v)
                        }}
                      >
                        <Info size={13} />
                      </button>
                      <button
                        type="button"
                        className="ot-version-tool is-danger"
                        title="删除该版本"
                        aria-label={`删除 v${v.versionNo}`}
                        onClick={(e) => {
                          e.stopPropagation()
                          void deleteVersion(v)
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
            style={{ height: 32, borderRadius: 9999, padding: '0 14px', gap: 6, fontSize: 12.5 }}
            onClick={saveVersion}
            disabled={savingVersion || readOnly}
            title={readOnly ? '历史版本只读，请先返回最新版' : '把当前大纲保存为一个版本'}
          >
            {savingVersion ? <Loader2 size={14} className="ph-spin" /> : <Check size={14} />}
            {savingVersion ? '保存中…' : '保存'}
          </button>
          <button
            className="btn btn-secondary"
            style={{ height: 32, borderRadius: 9999, padding: '0 14px', gap: 6, fontSize: 12.5 }}
            onClick={exportWord}
            title="导出为 Word 文档"
          >
            <Download size={14} />
            导出
          </button>
        </div>
      </div>

      {/* 历史版本提示 */}
      {readOnly && (
        <div className="ot-version-banner">
          <History size={14} />
          <span>
            正在查看{' '}
            <b>
              v{versions.find((v) => v.id === versionId)?.versionNo ?? '-'} ·{' '}
              {fmtVersionTime(versions.find((v) => v.id === versionId)?.createdAt)}
            </b>
            （{versions.find((v) => v.id === versionId)?.sourceLabel || '历史版本'}，只读）
          </span>
          {versionLoading && <Loader2 size={13} className="ph-spin" />}
          <button type="button" onClick={() => selectVersion('latest')}>
            返回最新版
          </button>
        </div>
      )}

      {/* 定位：一句话故事 + 核心看点 */}
      <div className="ot-card">
        <textarea
          className="ot-input ot-logline"
          rows={2}
          value={data.logline}
          onChange={(e) => patch({ logline: e.target.value })}
          placeholder="用一句话讲清这个故事：谁，在什么处境下，要做什么，代价是什么…"
        />
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginTop: 12 }}>
          <span style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.12em', color: 'var(--text-muted)' }}>
            核心看点
          </span>
          <div className="ot-chips">
            {data.highlights.map((h) => (
              <span key={h} className="ot-chip">
                {h}
                <button
                  type="button"
                  aria-label={`移除看点 ${h}`}
                  onClick={() => patch({ highlights: outline.highlights.filter((x) => x !== h) })}
                >
                  <X size={11} />
                </button>
              </span>
            ))}
            <input
              className="ot-input"
              style={{ width: 180, height: 30, fontSize: 12, padding: '0 8px' }}
              value={highlightInput}
              onChange={(e) => setHighlightInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  addHighlight()
                }
              }}
              placeholder="自拟看点，回车添加"
            />
          </div>
        </div>
      </div>

      <div className="ot-grid">
        {/* 世界观 */}
        <div className="ot-card">
          <div className="ot-card-head">
            <BookOpen size={15} />
            <span className="ot-card-title">世界观</span>
            <span className="ot-card-sub">维度可增删，适配不同类型剧</span>
          </div>
          {data.world.map((w, idx) => (
            <div className="ot-world-row" key={idx}>
              <input
                className="ot-input ot-world-label"
                value={w.label}
                placeholder="维度名"
                onChange={(e) => {
                  const next = [...outline.world]
                  next[idx] = { ...next[idx], label: e.target.value }
                  patch({ world: next })
                }}
              />
              <textarea
                className="ot-input ot-world-value"
                rows={2}
                value={w.value}
                placeholder="描述这个维度的设定…"
                onChange={(e) => {
                  const next = [...outline.world]
                  next[idx] = { ...next[idx], value: e.target.value }
                  patch({ world: next })
                }}
              />
              <button
                type="button"
                className="ot-icon-btn"
                title="删除该维度"
                onClick={() => patch({ world: outline.world.filter((_, i) => i !== idx) })}
              >
                <Trash2 size={13} />
              </button>
            </div>
          ))}
          <button
            type="button"
            className="btn btn-ghost"
            style={{ height: 30, borderRadius: 9999, padding: '0 12px', gap: 5, fontSize: 12, marginTop: 4 }}
            onClick={() => patch({ world: [...outline.world, { label: '', value: '' }] })}
          >
            <Plus size={13} />
            添加维度
          </button>
        </div>

        {/* 主要角色 */}
        <div className="ot-card">
          <div className="ot-card-head">
            <Users size={15} />
            <span className="ot-card-title">主要角色</span>
            <span className="ot-card-sub">取自主体库，可在主体管理中完善</span>
            <button
              type="button"
              className="btn btn-ghost"
              style={{ marginLeft: 'auto', height: 28, borderRadius: 9999, padding: '0 11px', fontSize: 11.5 }}
              onClick={onOpenSubject}
            >
              去主体管理
            </button>
          </div>
          {roles.length === 0 ? (
            <div className="ot-empty">还没有角色。先在「主体管理」添加角色，或从剧本中提取。</div>
          ) : (
            <div className="ot-role-grid">
              {roles.map((r) => (
                <div className="ot-role" key={r.id}>
                  <div className="ot-role-avatar">
                    {r.fileRef ? (
                      <img src={r.fileRef.startsWith('http') || r.fileRef.startsWith('data:') ? r.fileRef : `/api/files/${r.fileRef}`} alt={r.name} />
                    ) : (
                      r.name.slice(0, 1)
                    )}
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>{r.name}</div>
                    <div
                      style={{
                        fontSize: 11.5,
                        lineHeight: 1.6,
                        color: 'var(--text-secondary)',
                        display: '-webkit-box',
                        WebkitLineClamp: 3,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                        marginTop: 2,
                      }}
                    >
                      {r.description || '暂无角色描述'}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 故事线：叙事阶段可视化 */}
      <div className="ot-card">
        <div className="ot-card-head">
          <Sparkles size={15} />
          <span className="ot-card-title">故事线</span>
          <span className="ot-card-sub">按叙事阶段推进，不逐集展开</span>
        </div>
        <textarea
          className="ot-input"
          rows={2}
          style={{ fontSize: 13.5, lineHeight: 1.8, padding: '7px 8px' }}
          value={data.storyline.main}
          placeholder="一句话概括主线：从什么开始，经过什么，走向什么…"
          onChange={(e) => patch({ storyline: { ...outline.storyline, main: e.target.value } })}
        />

        <div className="ot-arc">
          {data.storyline.stages.map((s, idx) => (
            <div className="ot-arc-stage" key={idx}>
              <span className="ot-arc-dot">{idx + 1}</span>
              <div className="ot-arc-body">
                <input
                  className="ot-input ot-arc-label"
                  value={s.label}
                  placeholder="阶段名"
                  onChange={(e) => setStage(idx, { label: e.target.value })}
                />
                <textarea
                  className="ot-input ot-arc-desc"
                  rows={3}
                  value={s.desc}
                  placeholder="这一阶段发生什么、人物关系如何变化…"
                  onChange={(e) => setStage(idx, { desc: e.target.value })}
                />
              </div>
              {data.storyline.stages.length > 2 && (
                <button
                  type="button"
                  className="ot-icon-btn ot-arc-del"
                  title="删除该阶段"
                  onClick={() =>
                    patch({
                      storyline: {
                        ...outline.storyline,
                        stages: outline.storyline.stages.filter((_, i) => i !== idx),
                      },
                    })
                  }
                >
                  <X size={12} />
                </button>
              )}
            </div>
          ))}
        </div>
        <button
          type="button"
          className="btn btn-ghost"
          style={{ height: 30, borderRadius: 9999, padding: '0 12px', gap: 5, fontSize: 12, marginTop: 8 }}
          onClick={() =>
            patch({
              storyline: {
                ...outline.storyline,
                stages: [...outline.storyline.stages, { label: '', desc: '' }],
              },
            })
          }
        >
          <Plus size={13} />
          添加阶段
        </button>
      </div>

      {/* 版本信息：与上一版的差异 */}
      {diffVersion && (
        <div
          className="ot-modal-overlay"
          onClick={(e) => e.target === e.currentTarget && setDiffVersion(null)}
        >
          <div className="ot-modal" onClick={(e) => e.stopPropagation()}>
            <div className="ot-modal-head">
              <History size={16} />
              <span>
                v{diffVersion.versionNo} · {fmtVersionTime(diffVersion.createdAt)}
              </span>
              <span className="ot-modal-tag">{diffVersion.sourceLabel}</span>
              <button type="button" className="ot-icon-btn" style={{ marginLeft: 'auto' }} onClick={() => setDiffVersion(null)}>
                <X size={16} />
              </button>
            </div>
            <div className="ot-modal-sub">相较上一版的变动</div>
            {diffVersion.changes.length === 0 ? (
              <div className="ot-empty">与上一版相比没有内容变化（重新保存了一次）。</div>
            ) : (
              diffVersion.changes.map((c, i) => (
                <div className="ot-diff-row" key={i}>
                  <div className="ot-diff-head">
                    <b>{c.field}</b>
                    <span className={`ot-diff-type ${c.type}`}>{CHANGE_LABEL[c.type] || c.type}</span>
                  </div>
                  {c.type !== 'created' && (
                    <div className="ot-diff-before">原：{c.before || '（空）'}</div>
                  )}
                  <div className="ot-diff-after">新：{c.after || '（空）'}</div>
                </div>
              ))
            )}
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
              <button className="btn btn-secondary" onClick={() => setDiffVersion(null)}>
                关闭
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
