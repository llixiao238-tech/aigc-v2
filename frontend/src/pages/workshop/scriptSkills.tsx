import type { ReactNode } from 'react'
import {
  Sparkles,
  PenLine,
  Shuffle,
  Wand2,
  Layers,
  Zap,
  MessageSquare,
  RefreshCw,
  BookOpen,
  Palette,
} from 'lucide-react'

/** 剧本创作技能：平台预置（创作 / 续写 / 裂变）+ 用户自定义工作流节点 */
export type ScriptInterviewMode = 'FULL' | 'BRIEF' | 'NONE'
export type ScriptOutputMode = 'OUTLINE_EPISODES' | 'EPISODES'

export interface ScriptSkill {
  id: number
  code?: string | null
  name: string
  icon?: string | null
  description?: string | null
  placeholder?: string | null
  sendLabel?: string | null
  promptTemplate: string
  requiresBasis?: boolean
  interviewMode: ScriptInterviewMode
  questionHint?: string | null
  outputMode: ScriptOutputMode
  autoPersist?: boolean
  isSystem?: boolean
  sortOrder?: number
}

const ICONS: Record<string, ReactNode> = {
  sparkles: <Sparkles size={14} />,
  pen: <PenLine size={14} />,
  shuffle: <Shuffle size={14} />,
  wand: <Wand2 size={14} />,
  layers: <Layers size={14} />,
  zap: <Zap size={14} />,
  message: <MessageSquare size={14} />,
  refresh: <RefreshCw size={14} />,
  book: <BookOpen size={14} />,
  palette: <Palette size={14} />,
}

export const SCRIPT_SKILL_ICON_OPTIONS = [
  { value: 'sparkles', label: '星光 · 通用创作' },
  { value: 'pen', label: '钢笔 · 续写' },
  { value: 'shuffle', label: '分流 · 裂变' },
  { value: 'wand', label: '魔杖 · 改写' },
  { value: 'layers', label: '图层 · 结构' },
  { value: 'zap', label: '闪电 · 节奏' },
  { value: 'message', label: '对话 · 台词' },
  { value: 'refresh', label: '循环 · 重写' },
  { value: 'book', label: '书页 · 单集' },
  { value: 'palette', label: '调色 · 风格' },
]

export function skillIcon(skill: { icon?: string | null }) {
  return ICONS[skill.icon || ''] || <Sparkles size={14} />
}

/** 接口不可用时的兜底技能（与后端预置保持一致）；id 为负数，请求时不传 skillId */
export const DEFAULT_SCRIPT_SKILLS: ScriptSkill[] = [
  {
    id: -1,
    code: 'create',
    name: '创作',
    icon: 'sparkles',
    description: 'AI 先提问确认方向，再产出剧情大纲与若干分集剧本',
    placeholder: '说说你想写的故事；AI 会先提问确认剧情方向…',
    sendLabel: '生成剧本',
    promptTemplate: '1. 先输出「剧情大纲」…\n2. 再输出若干集分集剧本，每集以「第N集：标题」开头。',
    requiresBasis: false,
    interviewMode: 'FULL',
    outputMode: 'OUTLINE_EPISODES',
    autoPersist: true,
    isSystem: true,
    sortOrder: 0,
  },
  {
    id: -2,
    code: 'continue',
    name: '续写',
    icon: 'pen',
    description: '基于已有剧情大纲与分集，续写若干分集剧本',
    placeholder: '补充续写方向（可选），例如：让主角在下一场迎来反转…',
    sendLabel: '续写剧本',
    promptTemplate: '1. 承接项目已有剧情与分集，续写 2-3 集分集剧本；\n2. 保持人物状态与悬念连贯。',
    requiresBasis: true,
    interviewMode: 'BRIEF',
    outputMode: 'EPISODES',
    autoPersist: false,
    isSystem: true,
    sortOrder: 1,
  },
  {
    id: -3,
    code: 'adapt',
    name: '裂变',
    icon: 'shuffle',
    description: '对项目已有分集做裂变：拆解或衍生出若干新分集剧本',
    placeholder: '补充裂变要求（可选），例如：把这一集拆成三集、强化支线…',
    sendLabel: '裂变剧本',
    promptTemplate: '1. 把已有分集拆解为 2-3 个新分集或衍生支线；\n2. 保留原有人物关系与关键剧情。',
    requiresBasis: true,
    interviewMode: 'BRIEF',
    outputMode: 'EPISODES',
    autoPersist: false,
    isSystem: true,
    sortOrder: 2,
  },
]
