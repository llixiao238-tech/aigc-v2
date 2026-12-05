import { useState } from 'react'
import { Wand2, Trash2 } from 'lucide-react'
import { api } from '../../api/client'
import { AppleModal, AppleSelect, Field } from '../../components/ui/apple-ui'
import { feedback } from '../../components/ui/feedback'
import {
  SCRIPT_SKILL_ICON_OPTIONS,
  type ScriptInterviewMode,
  type ScriptOutputMode,
  type ScriptSkill,
} from './scriptSkills'

const INTERVIEW_OPTIONS: { value: ScriptInterviewMode; label: string }[] = [
  { value: 'FULL', label: '完整访谈 · 逐题确认方向、故事线、起点、主体范围' },
  { value: 'BRIEF', label: '轻量访谈 · 只问 1 题确认本次侧重' },
  { value: 'NONE', label: '不访谈 · 直接按模板生成' },
]

const OUTPUT_OPTIONS: { value: ScriptOutputMode; label: string }[] = [
  { value: 'OUTLINE_EPISODES', label: '剧情大纲 + 分集剧本' },
  { value: 'EPISODES', label: '仅分集剧本（草稿待导入）' },
]

const TEMPLATE_PLACEHOLDER = `1. 说明本次创作要做什么（承接 / 拆分 / 改写 / 强化爽点…）；
2. 说明分集结构、每集篇幅与叙事要求；
3. 每集以「第N集：标题」开头，直接输出正文。
可用变量：{{skillName}} {{projectName}} {{idea}} {{referenceText}} {{episodeCount}}`

function Toggle({
  checked,
  onChange,
  label,
  hint,
  disabled,
}: {
  checked: boolean
  onChange: (v: boolean) => void
  label: string
  hint?: string
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onChange(!checked)}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: '10px 12px',
        borderRadius: 12,
        border: '1px solid var(--border)',
        background: checked ? 'var(--accent-soft, rgba(99,102,241,0.08))' : 'transparent',
        textAlign: 'left',
        cursor: disabled ? 'not-allowed' : 'pointer',
        opacity: disabled ? 0.5 : 1,
        width: '100%',
      }}
    >
      <span
        style={{
          width: 34,
          height: 20,
          borderRadius: 9999,
          background: checked ? 'var(--accent)' : 'var(--border-strong, #d4d4d8)',
          position: 'relative',
          flexShrink: 0,
          transition: 'background .18s',
        }}
      >
        <span
          style={{
            position: 'absolute',
            top: 2,
            left: checked ? 16 : 2,
            width: 16,
            height: 16,
            borderRadius: '50%',
            background: '#fff',
            transition: 'left .18s',
          }}
        />
      </span>
      <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span style={{ fontSize: 13, fontWeight: 600 }}>{label}</span>
        {hint && <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{hint}</span>}
      </span>
    </button>
  )
}

export default function ScriptSkillEditorModal({
  skill,
  onClose,
  onSaved,
}: {
  skill: ScriptSkill | null
  onClose: () => void
  onSaved: (skill: ScriptSkill) => void
}) {
  const editing = !!skill && !skill.isSystem
  const [name, setName] = useState(skill?.name || '')
  const [icon, setIcon] = useState(skill?.icon || 'sparkles')
  const [description, setDescription] = useState(skill?.description || '')
  const [placeholder, setPlaceholder] = useState(skill?.placeholder || '')
  const [sendLabel, setSendLabel] = useState(skill?.sendLabel || '')
  const [promptTemplate, setPromptTemplate] = useState(skill?.promptTemplate || '')
  const [requiresBasis, setRequiresBasis] = useState(!!skill?.requiresBasis)
  const [interviewMode, setInterviewMode] = useState<ScriptInterviewMode>(skill?.interviewMode || 'BRIEF')
  const [questionHint, setQuestionHint] = useState(skill?.questionHint || '')
  const [outputMode, setOutputMode] = useState<ScriptOutputMode>(skill?.outputMode || 'EPISODES')
  const [autoPersist, setAutoPersist] = useState(!!skill?.autoPersist)
  const [saving, setSaving] = useState(false)

  const save = async () => {
    if (saving) return
    if (!name.trim()) {
      feedback.error('请填写技能名称')
      return
    }
    if (!promptTemplate.trim()) {
      feedback.error('请填写任务提示词模板')
      return
    }
    setSaving(true)
    try {
      const body = {
        name: name.trim(),
        icon,
        description: description.trim(),
        placeholder: placeholder.trim(),
        sendLabel: sendLabel.trim() || name.trim(),
        promptTemplate,
        requiresBasis,
        interviewMode,
        questionHint: questionHint.trim(),
        outputMode,
        autoPersist: outputMode === 'OUTLINE_EPISODES' ? autoPersist : false,
      }
      const saved = editing
        ? await api<ScriptSkill>(`/api/workshop/script-skills/${skill!.id}`, {
            method: 'PUT',
            body: JSON.stringify(body),
          })
        : await api<ScriptSkill>('/api/workshop/script-skills', {
            method: 'POST',
            body: JSON.stringify(body),
          })
      onSaved(saved)
    } catch (err: any) {
      feedback.error(err?.message || '保存技能失败')
    } finally {
      setSaving(false)
    }
  }

  const remove = async () => {
    if (!skill || skill.isSystem) return
    const ok = await feedback.confirm({
      title: '删除技能',
      message: `确定删除技能「${skill.name}」？`,
      danger: true,
      confirmText: '删除',
    })
    if (!ok) return
    try {
      await api(`/api/workshop/script-skills/${skill.id}`, { method: 'DELETE' })
      onClose()
      onSaved({ ...skill, id: -999 })
    } catch (err: any) {
      feedback.error(err?.message || '删除技能失败')
    }
  }

  return (
    <AppleModal title={editing ? `编辑技能 · ${skill?.name}` : '新建剧本创作技能'} icon={Wand2} onClose={onClose} width={640}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14, maxHeight: '68vh', overflowY: 'auto', paddingRight: 4 }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: 12 }}>
          <Field label="技能名称" required>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="例如：单集扩写、爽点强化、对白重写" />
          </Field>
          <Field label="图标">
            <AppleSelect
              options={SCRIPT_SKILL_ICON_OPTIONS}
              value={icon}
              onChange={setIcon}
              portal
            />
          </Field>
        </div>

        <Field label="Tab 悬浮说明">
          <input
            className="input"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="一句话说明这个技能会产出什么"
          />
        </Field>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <Field label="输入框占位提示">
            <input
              className="input"
              value={placeholder}
              onChange={(e) => setPlaceholder(e.target.value)}
              placeholder="补充要求（可选）…"
            />
          </Field>
          <Field label="发送按钮文案">
            <input className="input" value={sendLabel} onChange={(e) => setSendLabel(e.target.value)} placeholder={name || '生成剧本'} />
          </Field>
        </div>

        <Field label="访谈策略">
          <AppleSelect options={INTERVIEW_OPTIONS} value={interviewMode} onChange={setInterviewMode} portal />
        </Field>

        {interviewMode !== 'NONE' && (
          <Field label="访谈侧重">
            <input
              className="input"
              value={questionHint}
              onChange={(e) => setQuestionHint(e.target.value)}
              placeholder="例如：只确认这一集的情绪基调和结尾钩子"
            />
          </Field>
        )}

        <Field label="产出形态">
          <AppleSelect options={OUTPUT_OPTIONS} value={outputMode} onChange={setOutputMode} portal />
        </Field>

        <Toggle
          checked={requiresBasis}
          onChange={setRequiresBasis}
          label="需要项目已有剧情"
          hint="开启后，项目没有剧情大纲或分集时该技能不可用"
        />

        <Toggle
          checked={autoPersist && outputMode === 'OUTLINE_EPISODES'}
          onChange={setAutoPersist}
          disabled={outputMode !== 'OUTLINE_EPISODES'}
          label="生成后直接落库"
          hint={
            outputMode === 'OUTLINE_EPISODES'
              ? '关闭时只生成草稿，进入导入确认后再写入项目'
              : '仅「剧情大纲 + 分集剧本」产出支持直接落库'
          }
        />

        <Field label="任务提示词模板" required>
          <textarea
            className="textarea"
            rows={9}
            value={promptTemplate}
            onChange={(e) => setPromptTemplate(e.target.value)}
            placeholder={TEMPLATE_PLACEHOLDER}
            style={{ lineHeight: 1.6, fontSize: 12.5 }}
          />
        </Field>
        <div style={{ fontSize: 11.5, color: 'var(--text-muted)', lineHeight: 1.6 }}>
          项目设定、已有剧本、参考文本由平台统一注入，模板只需写「任务要求」；输出仍由平台校验分集格式。
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 4 }}>
        {editing && (
          <button type="button" className="btn btn-ghost" style={{ color: 'var(--error)' }} onClick={remove}>
            <Trash2 size={15} />
            删除
          </button>
        )}
        <div style={{ flex: 1 }} />
        <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>
          取消
        </button>
        <button type="button" className="btn btn-primary" onClick={save} disabled={saving}>
          {saving ? '保存中…' : '保存'}
        </button>
      </div>
    </AppleModal>
  )
}
