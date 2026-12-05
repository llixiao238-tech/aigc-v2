import { useMemo, useState, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import {
  Check,
  Copy,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import { api } from '../../api/client'
import { feedback } from '../../components/ui/feedback'

/* ============================ Types ============================ */

type SkillCategory = 'STYLE' | 'LIGHTING' | 'TEXTURE' | 'OTHER'

interface Skill {
  id: number
  ownerId?: number | null
  name: string
  category: SkillCategory
  styleKey?: string | null
  groupName?: string | null
  description?: string | null
  promptFragment: string
  defaultModel?: string | null
  defaultResolution?: string | null
  defaultDuration?: number | null
  appliesTo?: string | null
  isSystem?: boolean
  enabled?: boolean
  sortOrder?: number | null
}

interface SkillForm {
  name: string
  groupName: string
  description: string
  promptFragment: string
  defaultResolution: string
  defaultDuration: string
  appliesTo: Set<'IMAGE' | 'VIDEO' | 'THREED'>
}

/* ============================ Constants ============================ */

const MEDIA_OPTIONS: { value: 'IMAGE' | 'VIDEO' | 'THREED'; label: string }[] = [
  { value: 'IMAGE', label: '图片' },
  { value: 'VIDEO', label: '视频' },
  { value: 'THREED', label: '3D' },
]

const MEDIA_LABEL: Record<string, string> = { IMAGE: '图片', VIDEO: '视频', THREED: '3D' }

const FALLBACK_GROUP: Record<SkillCategory, string> = {
  STYLE: '平台精选',
  LIGHTING: '平台精选',
  TEXTURE: '平台精选',
  OTHER: '通用',
}

/**
 * 没有封面图，用「程序化海报」代替：同族色相内按名称微调 + 双光斑 + 斜向光束 + 颗粒。
 * 既保证同类技能视觉统一，又让每张卡片有独立气质。
 */
interface PosterArt {
  base: string
  orbA: string
  orbB: string
  beam: string
}

const GROUP_HUE: Record<string, { h: number; spread: number }> = {
  平台精选: { h: 262, spread: 76 },
  画风: { h: 262, spread: 76 },
  光影: { h: 30, spread: 44 },
  质感: { h: 165, spread: 56 },
  通用: { h: 214, spread: 40 },
}

function groupOf(skill: Skill): string {
  const name = skill.groupName?.trim()
  if (name) return name
  return FALLBACK_GROUP[skill.category] || '通用'
}

function hashOf(text: string): number {
  let hash = 0
  for (let i = 0; i < text.length; i += 1) hash = (hash * 31 + text.charCodeAt(i)) % 99991
  return hash
}

function artOf(skill: Skill): PosterArt {
  const group = groupOf(skill)
  const tone = GROUP_HUE[group] || { h: 200, spread: 140 }
  const hash = hashOf(group + skill.name)
  const hue = tone.h + (hash % tone.spread) - tone.spread / 2
  const hue2 = hue + 38
  const angle = 120 + (hash % 60)
  return {
    base: `linear-gradient(${angle}deg, hsl(${hue} 60% 13%) 0%, hsl(${hue2} 64% 31%) 100%)`,
    orbA: `radial-gradient(circle, hsla(${hue2}, 98%, 76%, 0.6), transparent 64%)`,
    orbB: `radial-gradient(circle, hsla(${hue - 24}, 94%, 56%, 0.5), transparent 66%)`,
    beam: 'linear-gradient(114deg, transparent 40%, rgba(255,255,255,0.13) 49%, transparent 58%)',
  }
}

const EMPTY_FORM: SkillForm = {
  name: '',
  groupName: '',
  description: '',
  promptFragment: '',
  defaultResolution: '',
  defaultDuration: '',
  appliesTo: new Set(['IMAGE', 'VIDEO', 'THREED']),
}

function toForm(skill: Skill): SkillForm {
  return {
    name: skill.name,
    groupName: groupOf(skill),
    description: skill.description || '',
    promptFragment: skill.promptFragment,
    defaultResolution: skill.defaultResolution || '',
    defaultDuration: skill.defaultDuration != null ? String(skill.defaultDuration) : '',
    appliesTo: new Set(
      (skill.appliesTo || 'IMAGE,VIDEO,THREED')
        .split(',')
        .map((t) => t.trim().toUpperCase())
        .filter((t): t is 'IMAGE' | 'VIDEO' | 'THREED' => t === 'IMAGE' || t === 'VIDEO' || t === 'THREED'),
    ),
  }
}

/* ============================ Poster ============================ */

function SkillPoster({ skill, large = false }: { skill: Skill; large?: boolean }) {
  const art = artOf(skill)
  return (
    <div className={`skill-poster${large ? ' is-large' : ''}`} style={{ background: art.base }}>
      <span className="skill-poster-orb is-a" style={{ background: art.orbA }} />
      <span className="skill-poster-orb is-b" style={{ background: art.orbB }} />
      <span className="skill-poster-beam" style={{ background: art.beam }} />
      <span className="skill-poster-grid" />
      <span className="skill-poster-noise" />
      <span className="skill-poster-scrim" />
      <span className="skill-poster-badge">{groupOf(skill)}</span>
      <span className="skill-poster-caption">
        <span className="skill-poster-eyebrow">SKILL PROMPT</span>
        <span className="skill-poster-name">{skill.name}</span>
      </span>
    </div>
  )
}

/* ============================ Panel ============================ */

export default function SkillsPanel() {
  const queryClient = useQueryClient()
  const [filter, setFilter] = useState<string>('ALL')
  const [keyword, setKeyword] = useState('')
  const [detail, setDetail] = useState<Skill | null>(null)
  const [editing, setEditing] = useState<Skill | null>(null)
  const [creating, setCreating] = useState(false)
  const [form, setForm] = useState<SkillForm>(EMPTY_FORM)
  const [formError, setFormError] = useState('')
  const [copied, setCopied] = useState(false)

  const { data: skills = [], isLoading } = useQuery({
    queryKey: ['workshop-skills'],
    queryFn: () => api<Skill[]>('/api/workshop/skills'),
  })

  /** 分类完全由数据派生：用户新建技能时输入的分类会自动出现在这里 */
  const groups = useMemo(() => {
    const seen: string[] = []
    skills.forEach((skill) => {
      const name = groupOf(skill)
      if (!seen.includes(name)) seen.push(name)
    })
    return seen
  }, [skills])

  const search = keyword.trim().toLowerCase()

  const visible = useMemo(() => {
    return skills.filter((skill) => {
      if (filter !== 'ALL' && groupOf(skill) !== filter) return false
      if (!search) return true
      return (
        skill.name.toLowerCase().includes(search) ||
        (skill.description || '').toLowerCase().includes(search) ||
        skill.promptFragment.toLowerCase().includes(search)
      )
    })
  }, [skills, filter, search])

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['workshop-skills'] })

  const saveMutation = useMutation({
    mutationFn: async () => {
      const body = {
        name: form.name.trim(),
        groupName: form.groupName.trim() || '通用',
        description: form.description.trim(),
        promptFragment: form.promptFragment.trim(),
        defaultResolution: form.defaultResolution.trim() || null,
        defaultDuration: form.defaultDuration.trim() || null,
        appliesTo: Array.from(form.appliesTo).join(','),
        // 内部类别仅用于技能注入顺序，技能库界面不再展示
        category: editing?.category || 'OTHER',
        styleKey: editing?.styleKey || null,
        sortOrder: editing?.sortOrder ?? null,
      }
      if (editing) {
        return api(`/api/workshop/skills/${editing.id}`, { method: 'PUT', body: JSON.stringify(body) })
      }
      return api('/api/workshop/skills', { method: 'POST', body: JSON.stringify(body) })
    },
    onSuccess: () => {
      invalidate()
      closeEditor()
    },
    onError: (err: any) => setFormError(err?.message || '保存失败'),
  })

  const copyMutation = useMutation({
    mutationFn: (id: number) => api(`/api/workshop/skills/${id}/copy`, { method: 'POST' }),
    onSuccess: () => {
      invalidate()
      setDetail(null)
    },
    onError: (err: any) => feedback.error(err?.message || '复制失败'),
  })

  const deleteMutation = useMutation({
    mutationFn: (id: number) => api(`/api/workshop/skills/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      invalidate()
      setDetail(null)
    },
    onError: (err: any) => feedback.error(err?.message || '删除失败'),
  })

  const openCreate = () => {
    setEditing(null)
    setCreating(true)
    setForm({ ...EMPTY_FORM, groupName: filter === 'ALL' ? '' : filter })
    setFormError('')
  }

  const openEdit = (skill: Skill) => {
    setDetail(null)
    setEditing(skill)
    setCreating(true)
    setForm(toForm(skill))
    setFormError('')
  }

  const closeEditor = () => {
    setEditing(null)
    setCreating(false)
    setFormError('')
  }

  const handleSave = () => {
    if (!form.name.trim()) {
      setFormError('请输入技能名称')
      return
    }
    if (!form.promptFragment.trim()) {
      setFormError('请填写提示词片段')
      return
    }
    if (form.appliesTo.size === 0) {
      setFormError('请至少选择一个适用生成类型')
      return
    }
    saveMutation.mutate()
  }

  const confirmDelete = async (skill: Skill) => {
    const ok = await feedback.confirm({
      title: '删除技能',
      message: `确认删除技能「${skill.name}」？`,
      danger: true,
      confirmText: '删除',
    })
    if (ok) deleteMutation.mutate(skill.id)
  }

  const copyPrompt = async (skill: Skill) => {
    try {
      await navigator.clipboard.writeText(skill.promptFragment)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      feedback.error('复制失败，请手动选择文本')
    }
  }

  return (
    <div className="skill-lib">
      <style>{`
        .skill-lib { display: flex; flex-direction: column; gap: 18px; }
        .skill-lib-bar { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
        .skill-lib-chips {
          display: flex; align-items: center; gap: 2px; padding: 3px;
          background: var(--bg-hover); border-radius: 9999px;
          overflow-x: auto; max-width: 100%; scrollbar-width: none;
        }
        .skill-lib-chips::-webkit-scrollbar { display: none; }
        .skill-lib-chip {
          border: none; background: transparent; color: var(--text-secondary);
          padding: 6px 13px; border-radius: 9999px; font-size: 12.5px; font-weight: 500;
          white-space: nowrap; cursor: pointer; transition: color 180ms ease, background 180ms ease;
        }
        .skill-lib-chip:hover { color: var(--text-primary); }
        .skill-lib-chip.is-active {
          background: var(--bg-card); color: var(--text-primary); font-weight: 600;
          box-shadow: 0 1px 3px rgba(0,0,0,0.14);
        }
        .skill-lib-search { position: relative; margin-left: auto; width: 210px; flex-shrink: 0; }
        .skill-lib-search input {
          width: 100%; height: 34px; padding: 0 12px 0 32px;
          border: 1px solid var(--border-subtle); border-radius: 9999px;
          background: var(--bg-card); color: var(--text-primary);
          font-size: 12.5px; outline: none;
          transition: border-color 180ms ease, box-shadow 180ms ease;
        }
        .skill-lib-search input:focus { border-color: var(--accent); box-shadow: 0 0 0 3px var(--accent-light); }
        .skill-lib-search svg { position: absolute; left: 11px; top: 50%; transform: translateY(-50%); color: var(--text-muted); }
        .skill-lib-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 22px; }
        @media (max-width: 1180px) { .skill-lib-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
        @media (max-width: 720px) { .skill-lib-grid { grid-template-columns: 1fr; } }

        .skill-card {
          position: relative; display: flex; flex-direction: column; text-align: left;
          background: var(--bg-card); border: 1px solid var(--border-subtle);
          border-radius: 18px; overflow: hidden; cursor: pointer; padding: 0;
          box-shadow: var(--shadow-card); color: inherit;
          transition: transform 320ms cubic-bezier(0.22,1,0.36,1), box-shadow 320ms ease, border-color 320ms ease;
        }
        .skill-card:hover { transform: translateY(-5px); border-color: var(--border-default); box-shadow: var(--shadow-hover); }
        .skill-card:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }

        .skill-poster { position: relative; aspect-ratio: 16 / 10; overflow: hidden; isolation: isolate; }
        .skill-poster::after {
          content: ''; position: absolute; inset: 0; pointer-events: none;
          box-shadow: inset 0 1px 0 rgba(255,255,255,0.16), inset 0 0 0 1px rgba(0,0,0,0.12);
          border-radius: inherit;
        }
        .skill-poster.is-large { aspect-ratio: 4 / 3; border-radius: 16px; }
        .skill-poster-orb {
          position: absolute; border-radius: 50%; pointer-events: none;
          mix-blend-mode: screen; filter: blur(10px);
          transition: transform 760ms cubic-bezier(0.22,1,0.36,1), opacity 760ms ease;
        }
        .skill-poster-orb.is-a { width: 78%; aspect-ratio: 1; top: -20%; left: 2%; }
        .skill-poster-orb.is-b { width: 70%; aspect-ratio: 1; top: 56%; left: 56%; }
        .skill-card:hover .skill-poster-orb.is-a { transform: translate(4%, 4%) scale(1.1); }
        .skill-card:hover .skill-poster-orb.is-b { transform: translate(-5%, -4%) scale(1.12); }
        .skill-poster-beam { position: absolute; inset: -25% -10%; pointer-events: none; }
        .skill-poster-grid {
          position: absolute; inset: 0; opacity: 0.14; pointer-events: none;
          background-image:
            linear-gradient(rgba(255,255,255,0.55) 1px, transparent 1px),
            linear-gradient(90deg, rgba(255,255,255,0.55) 1px, transparent 1px);
          background-size: 26px 26px;
          -webkit-mask-image: radial-gradient(circle at 72% 22%, #000 0%, transparent 74%);
          mask-image: radial-gradient(circle at 72% 22%, #000 0%, transparent 74%);
          transition: opacity 500ms ease;
        }
        .skill-card:hover .skill-poster-grid { opacity: 0.24; }
        .skill-poster-noise {
          position: absolute; inset: 0; pointer-events: none;
          opacity: 0.13; mix-blend-mode: overlay;
          background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='140' height='140'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='140' height='140' filter='url(%23n)'/%3E%3C/svg%3E");
          background-size: 140px 140px;
        }
        .skill-poster-scrim {
          position: absolute; inset: 0;
          background: linear-gradient(to top, rgba(0,0,0,0.62) 0%, rgba(0,0,0,0.12) 46%, transparent 72%);
        }
        .skill-poster-badge {
          position: absolute; top: 12px; left: 12px;
          height: 24px; padding: 0 10px; border-radius: 9999px;
          display: inline-flex; align-items: center; gap: 4px;
          font-size: 11.5px; font-weight: 600; color: #fff;
          background: rgba(255,255,255,0.18); border: 1px solid rgba(255,255,255,0.22);
          backdrop-filter: blur(8px);
        }
        .skill-poster-caption {
          position: absolute; left: 16px; right: 16px; bottom: 14px;
          display: flex; flex-direction: column; gap: 3px; color: #fff;
        }
        .skill-poster-eyebrow {
          font-size: 9.5px; font-weight: 700; letter-spacing: 0.2em; opacity: 0.6;
        }
        .skill-poster-name {
          font-size: 19px; font-weight: 700; letter-spacing: -0.015em;
          white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
          text-shadow: 0 2px 12px rgba(0,0,0,0.4);
        }
        .skill-poster.is-large .skill-poster-name { font-size: 25px; letter-spacing: -0.02em; }
        .skill-poster.is-large .skill-poster-caption { left: 18px; right: 18px; bottom: 16px; }
        .skill-poster.is-large .skill-poster-badge { top: 14px; left: 14px; height: 23px; font-size: 11px; }

        .skill-cover-actions {
          position: absolute; right: 10px; top: 10px; z-index: 3;
          display: flex; gap: 5px; opacity: 0; transform: translateY(-3px);
          transition: opacity 180ms ease, transform 180ms ease;
        }
        .skill-card:hover .skill-cover-actions { opacity: 1; transform: translateY(0); }
        .skill-cover-actions button {
          width: 30px; height: 30px; border-radius: 10px; border: 1px solid rgba(255,255,255,0.2);
          display: inline-flex; align-items: center; justify-content: center;
          background: rgba(0,0,0,0.32); color: #fff; cursor: pointer;
          backdrop-filter: blur(8px); transition: background 160ms ease;
        }
        .skill-cover-actions button:hover { background: rgba(0,0,0,0.56); }

        .skill-card-body { display: flex; flex-direction: column; gap: 9px; padding: 14px 16px 16px; min-width: 0; }
        .skill-card-desc {
          font-size: 12.5px; line-height: 1.65; color: var(--text-muted); min-height: 41px;
          display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
        }
        .skill-card-foot { display: flex; align-items: center; gap: 6px; }
        .skill-author { display: inline-flex; align-items: center; gap: 6px; font-size: 11.5px; color: var(--text-secondary); }
        .skill-author-dot {
          width: 17px; height: 17px; border-radius: 50%;
          background: linear-gradient(135deg, #7c3aed, #c026d3);
          display: inline-flex; align-items: center; justify-content: center; color: #fff;
        }
        .skill-author-dot.is-mine { background: linear-gradient(135deg, #0ea5e9, #22d3ee); }
        .skill-tags { margin-left: auto; display: flex; gap: 5px; }
        .skill-tag {
          font-size: 10.5px; color: var(--text-muted); border: 1px solid var(--border-subtle);
          border-radius: 6px; padding: 0 6px; line-height: 17px;
        }
        .skill-empty {
          padding: 56px 24px; text-align: center; color: var(--text-muted);
          border: 1px dashed var(--border-subtle); border-radius: var(--radius-card);
        }

        .skill-detail-shell {
          position: fixed; inset: 0; z-index: 1300; display: flex;
          align-items: center; justify-content: center; padding: 22px;
          background: rgba(0,0,0,0.46); backdrop-filter: blur(8px);
        }
        .skill-detail {
          width: min(880px, 95vw); max-height: 90vh; overflow: hidden;
          display: grid; grid-template-columns: minmax(0, 1.08fr) minmax(0, 1fr);
          background: var(--bg-elevated); border: 1px solid var(--border-subtle);
          border-radius: 22px; box-shadow: var(--shadow-modal);
        }
        .skill-detail-cover { padding: 14px; display: flex; }
        .skill-detail-cover .skill-poster { flex: 1; }
        .skill-detail-body {
          display: flex; flex-direction: column; gap: 14px; padding: 26px 26px 22px;
          overflow-y: auto; min-width: 0;
        }
        .skill-detail-eyebrow {
          display: flex; align-items: center; gap: 8px;
          font-size: 10.5px; font-weight: 700; letter-spacing: 0.12em; color: var(--text-muted);
        }
        .skill-detail-eyebrow .dot { width: 3px; height: 3px; border-radius: 50%; background: var(--text-muted); }
        .skill-detail-title {
          margin: -4px 0 0; font-size: 24px; line-height: 1.25; font-weight: 700;
          letter-spacing: -0.03em; color: var(--text-primary);
        }
        .skill-detail-desc { font-size: 13px; line-height: 1.75; color: var(--text-secondary); }
        .skill-prompt {
          border: 1px solid var(--border-subtle); border-radius: 12px;
          background: var(--bg-hover); overflow: hidden;
        }
        .skill-prompt-head {
          display: flex; align-items: center; justify-content: space-between;
          padding: 8px 12px; border-bottom: 1px solid var(--border-subtle);
          font-size: 10.5px; font-weight: 700; letter-spacing: 0.1em; color: var(--text-muted);
        }
        .skill-prompt-head button {
          display: inline-flex; align-items: center; gap: 4px;
          border: none; background: transparent; color: var(--text-secondary);
          font-size: 11px; cursor: pointer; padding: 2px 4px; border-radius: 6px;
        }
        .skill-prompt-head button:hover { color: var(--text-primary); background: var(--bg-card); }
        .skill-prompt pre {
          margin: 0; padding: 12px; max-height: 168px; overflow: auto;
          font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
          font-size: 11.5px; line-height: 1.75; color: var(--text-primary);
          white-space: pre-wrap; word-break: break-word;
        }
        .skill-meta { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
        .skill-meta-cell {
          border: 1px solid var(--border-subtle); border-radius: 12px;
          padding: 9px 11px; background: var(--bg-card);
        }
        .skill-meta-label { font-size: 10px; color: var(--text-muted); margin-bottom: 3px; }
        .skill-meta-value { font-size: 12.5px; font-weight: 600; color: var(--text-primary); }
        .skill-detail-actions { display: flex; align-items: center; gap: 9px; margin-top: auto; padding-top: 6px; }
        @media (max-width: 760px) {
          .skill-detail { grid-template-columns: 1fr; overflow-y: auto; }
          .skill-detail-cover { padding: 12px 12px 0; }
          .skill-detail-body { padding: 18px; }
        }
      `}</style>

      <div className="skill-lib-bar">
        <div className="skill-lib-chips">
          <button className={`skill-lib-chip${filter === 'ALL' ? ' is-active' : ''}`} onClick={() => setFilter('ALL')}>
            全部
          </button>
          {groups.map((group) => (
            <button
              key={group}
              className={`skill-lib-chip${filter === group ? ' is-active' : ''}`}
              onClick={() => setFilter(group)}
            >
              {group}
            </button>
          ))}
        </div>

        <div className="skill-lib-search">
          <Search size={13} />
          <input
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="搜索技能…"
            aria-label="搜索技能"
          />
        </div>

        <button className="btn btn-primary" onClick={openCreate} style={{ height: 34, gap: 5, padding: '0 14px', flexShrink: 0 }}>
          <Plus size={14} />
          创建技能
        </button>
      </div>

      {isLoading ? (
        <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-muted)' }}>加载中…</div>
      ) : visible.length === 0 ? (
        <div className="skill-empty">
          <Sparkles size={24} style={{ marginBottom: 8 }} />
          <div style={{ fontSize: 13 }}>{search ? '没有匹配的技能' : '该分类下还没有技能'}</div>
          <button className="btn btn-secondary" style={{ marginTop: 12, height: 32 }} onClick={openCreate}>
            创建第一个技能
          </button>
        </div>
      ) : (
        <div className="skill-lib-grid">
          {visible.map((skill) => (
            <motion.div
              key={skill.id}
              layout
              role="button"
              tabIndex={0}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22 }}
              className="skill-card"
              onClick={() => setDetail(skill)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  setDetail(skill)
                }
              }}
            >
              <div style={{ position: 'relative' }}>
                <SkillPoster skill={skill} />
                <div className="skill-cover-actions">
                  {skill.isSystem ? (
                    <button
                      title="复制为我的"
                      onClick={(e) => {
                        e.stopPropagation()
                        copyMutation.mutate(skill.id)
                      }}
                    >
                      <Copy size={13} />
                    </button>
                  ) : (
                    <>
                      <button
                        title="编辑"
                        onClick={(e) => {
                          e.stopPropagation()
                          openEdit(skill)
                        }}
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        title="删除"
                        onClick={(e) => {
                          e.stopPropagation()
                          confirmDelete(skill)
                        }}
                      >
                        <Trash2 size={13} />
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="skill-card-body">
                <div className="skill-card-desc">{skill.description || skill.promptFragment}</div>
                <div className="skill-card-foot">
                  <span className="skill-author">
                    <span className={`skill-author-dot${skill.isSystem ? '' : ' is-mine'}`}>
                      <Sparkles size={8} />
                    </span>
                    {skill.isSystem ? '平台预置' : '我的技能'}
                  </span>
                  <span className="skill-tags">
                    {(skill.appliesTo || '')
                      .split(',')
                      .filter(Boolean)
                      .map((t) => (
                        <span key={t} className="skill-tag">
                          {MEDIA_LABEL[t] || t}
                        </span>
                      ))}
                  </span>
                </div>
              </div>
            </motion.div>
          ))}
        </div>
      )}

      {/* 技能详情 */}
      <AnimatePresence>
        {detail && (
          <div className="skill-detail-shell" onClick={() => setDetail(null)}>
            <motion.div
              className="skill-detail"
              initial={{ opacity: 0, y: 16, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.98 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="skill-detail-cover">
                <SkillPoster skill={detail} large />
              </div>

              <div className="skill-detail-body">
                <div className="skill-detail-eyebrow">
                  {groupOf(detail).toUpperCase()}
                  <span className="dot" />
                  {detail.isSystem ? '平台预置' : '我的技能'}
                </div>

                <h2 className="skill-detail-title">{detail.name}</h2>
                <p className="skill-detail-desc">
                  {detail.description || '将下方提示词片段拼装进生成请求，保持画面风格与叙事表达的一致性。'}
                </p>

                <div className="skill-prompt">
                  <div className="skill-prompt-head">
                    <span>提示词片段</span>
                    <button onClick={() => copyPrompt(detail)}>
                      {copied ? <Check size={12} /> : <Copy size={12} />}
                      {copied ? '已复制' : '复制'}
                    </button>
                  </div>
                  <pre>{detail.promptFragment}</pre>
                </div>

                <div className="skill-meta">
                  <div className="skill-meta-cell">
                    <div className="skill-meta-label">适用类型</div>
                    <div className="skill-meta-value">
                      {(detail.appliesTo || '')
                        .split(',')
                        .filter(Boolean)
                        .map((t) => MEDIA_LABEL[t] || t)
                        .join(' / ') || '全部'}
                    </div>
                  </div>
                  <div className="skill-meta-cell">
                    <div className="skill-meta-label">推荐分辨率</div>
                    <div className="skill-meta-value">{detail.defaultResolution || '跟随项目'}</div>
                  </div>
                  <div className="skill-meta-cell">
                    <div className="skill-meta-label">推荐时长</div>
                    <div className="skill-meta-value">
                      {detail.defaultDuration != null ? `${detail.defaultDuration}s` : '跟随项目'}
                    </div>
                  </div>
                </div>

                <div className="skill-detail-actions">
                  {detail.isSystem ? (
                    <button
                      className="btn btn-primary"
                      style={{ height: 36 }}
                      onClick={() => copyMutation.mutate(detail.id)}
                    >
                      <Copy size={14} style={{ marginRight: 5 }} />
                      复制为我的技能
                    </button>
                  ) : (
                    <>
                      <button className="btn btn-primary" style={{ height: 36 }} onClick={() => openEdit(detail)}>
                        <Pencil size={14} style={{ marginRight: 5 }} />
                        编辑技能
                      </button>
                      <button
                        style={{
                          height: 36,
                          width: 36,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          border: '1px solid var(--border-subtle)',
                          borderRadius: 10,
                          background: 'transparent',
                          color: 'var(--error)',
                          cursor: 'pointer',
                        }}
                        onClick={() => confirmDelete(detail)}
                        title="删除"
                      >
                        <Trash2 size={15} />
                      </button>
                    </>
                  )}
                  <button
                    className="btn btn-secondary"
                    style={{ height: 36, marginLeft: 'auto' }}
                    onClick={() => setDetail(null)}
                  >
                    关闭
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* 新建 / 编辑弹窗 */}
      {creating && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1400,
            background: 'rgba(0,0,0,0.46)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
          }}
          onClick={(e) => e.target === e.currentTarget && closeEditor()}
        >
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            style={{
              width: 'min(640px, 94vw)',
              maxHeight: '90vh',
              overflowY: 'auto',
              background: 'var(--bg-elevated)',
              borderRadius: 20,
              border: '1px solid var(--border-subtle)',
              boxShadow: 'var(--shadow-modal)',
              padding: 24,
              display: 'flex',
              flexDirection: 'column',
              gap: 16,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'flex-start' }}>
              <div>
                <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: '0.12em', color: 'var(--text-muted)' }}>
                  SKILL PROMPT
                </div>
                <div style={{ fontSize: 19, fontWeight: 700, letterSpacing: '-0.02em', marginTop: 3 }}>
                  {editing ? '编辑技能' : '创建技能'}
                </div>
              </div>
              <button className="btn btn-ghost" onClick={closeEditor} style={{ marginLeft: 'auto', padding: 4 }}>
                <X size={18} />
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
              <Field label="技能名称">
                <input
                  className="input"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="例如：电影级运镜"
                />
              </Field>
              <Field label="分类（可输入新分类）">
                <input
                  className="input"
                  list="skill-groups"
                  value={form.groupName}
                  onChange={(e) => setForm({ ...form, groupName: e.target.value })}
                  placeholder="例如：运镜 / 色彩 / 平台精选"
                />
                <datalist id="skill-groups">
                  {groups.map((group) => (
                    <option key={group} value={group} />
                  ))}
                </datalist>
              </Field>
            </div>

            <Field label="一句话描述">
              <input
                className="input"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="展示在技能卡片上的一句话说明"
              />
            </Field>

            <Field label="提示词片段（拼装进最终 prompt）">
              <textarea
                className="input"
                rows={4}
                value={form.promptFragment}
                onChange={(e) => setForm({ ...form, promptFragment: e.target.value })}
                placeholder="例如：电影级运镜，缓慢推近，浅景深，主体始终位于三分线…"
                style={{ resize: 'vertical', fontFamily: 'inherit', lineHeight: 1.6 }}
              />
            </Field>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 14 }}>
              <Field label="适用生成类型">
                <div style={{ display: 'flex', gap: 10, alignItems: 'center', height: 36 }}>
                  {MEDIA_OPTIONS.map((opt) => (
                    <label key={opt.value} style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={form.appliesTo.has(opt.value)}
                        onChange={(e) => {
                          const next = new Set(form.appliesTo)
                          if (e.target.checked) next.add(opt.value)
                          else next.delete(opt.value)
                          setForm({ ...form, appliesTo: next })
                        }}
                      />
                      {opt.label}
                    </label>
                  ))}
                </div>
              </Field>
              <Field label="推荐分辨率">
                <input
                  className="input"
                  value={form.defaultResolution}
                  onChange={(e) => setForm({ ...form, defaultResolution: e.target.value })}
                  placeholder="1080P"
                />
              </Field>
              <Field label="推荐时长（秒）">
                <input
                  className="input"
                  value={form.defaultDuration}
                  onChange={(e) => setForm({ ...form, defaultDuration: e.target.value })}
                  placeholder="5"
                />
              </Field>
            </div>

            {formError && <div style={{ fontSize: 12.5, color: 'var(--error)' }}>{formError}</div>}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 2 }}>
              <button className="btn btn-secondary" onClick={closeEditor}>
                取消
              </button>
              <button className="btn btn-primary" onClick={handleSave} disabled={saveMutation.isPending}>
                {saveMutation.isPending ? '保存中…' : '保存'}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </div>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)' }}>{label}</label>
      {children}
    </div>
  )
}
