import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  AudioLines,
  Box,
  Captions,
  Check,
  ChevronDown,
  ChevronRight,
  Clapperboard,
  Clock,
  Download,
  FileCheck2,
  Film,
  Image as ImageIcon,
  Layers,
  LayoutList,
  Lock,
  Mic,
  Pause,
  Play,
  Plus,
  Quote,
  RefreshCw,
  Search,
  Sparkles,
  Subtitles,
  Unlock,
  UserRound,
  Users,
  Volume2,
  Wand2,
} from 'lucide-react'
import {
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
} from 'recharts'
import './professional-studio.css'

type TabKey = 'shots' | 'eval' | 'settings' | 'audio'

type ShotTone = 'rain' | 'warm' | 'cold' | 'night' | 'red' | 'grey'

interface Shot {
  id: number
  no: number
  title: string
  scene: string
  tone: ShotTone
  size: string
  angle: string
  move: string
  composition: string
  lighting: string
  colorTone: string
  action: string
  dialogue: string
  narration: string
  sfx: string
  bgm: string
  duration: number
  emotion: string
  transition: string
  status: '已出图' | '待生成' | '已出片'
  characters: string[]
}

interface EvalDim {
  key: string
  short: string
  name: string
  score: number
  weight: number
  evidence: string
  issue: string
  suggestion: string
}

interface Character {
  id: string
  name: string
  age: number
  gender: string
  identity: string
  traits: string[]
  look: string
  relation: string
  refs: number
  voice: string
  locked: boolean
  tone: ShotTone
}

const TABS: { key: TabKey; label: string; icon: React.ReactNode; badge: string }[] = [
  { key: 'shots', label: '专业分镜', icon: <LayoutList size={15} />, badge: '6' },
  { key: 'eval', label: '剧本评估', icon: <FileCheck2 size={15} />, badge: 'A' },
  { key: 'settings', label: '设定集', icon: <Users size={15} />, badge: '8' },
  { key: 'audio', label: '配音字幕', icon: <AudioLines size={15} />, badge: '5' },
]

const SHOT_SIZES = ['大远景', '远景', '全景', '中景', '中近景', '近景', '特写']
const ANGLES = ['平视', '俯拍', '仰拍', '鸟瞰', '荷兰角', '过肩', '主观']
const MOVES = ['固定', '摇镜头', '俯仰', '推镜头', '拉镜头', '移镜头', '跟拍', '手持', '升降']
const COMPOSITIONS = ['三分构图', '中心构图', '对称构图', '框中框', '引导线']
const LIGHTINGS = ['日景自然光', '夜景', '黄金时刻', '逆光', '侧光', '顶光', '实用光源', '低调光', '高调光']
const COLOR_TONES = ['冷色调', '暖色调', '中性', '高对比', '低饱和']
const EMOTIONS = ['平静', '紧张', '喜悦', '悲伤', '愤怒', '恐惧', '惊讶', '暧昧']
const TRANSITIONS = ['硬切', '淡入淡出', '叠化', '甩镜', '匹配剪辑']

const INITIAL_SHOTS: Shot[] = [
  {
    id: 1,
    no: 1,
    title: '雨夜别墅',
    scene: '季家别墅 · 外景',
    tone: 'rain',
    size: '大远景',
    angle: '俯拍',
    move: '固定',
    composition: '三分构图',
    lighting: '夜景',
    colorTone: '冷色调',
    action: '雨幕压住整栋别墅，只有二楼一扇窗亮着',
    dialogue: '',
    narration: '',
    sfx: '雨声、远处雷声',
    bgm: '低沉环境音',
    duration: 4,
    emotion: '平静',
    transition: '淡入淡出',
    status: '已出图',
    characters: [],
  },
  {
    id: 2,
    no: 2,
    title: '推门而入',
    scene: '季家别墅 · 客厅',
    tone: 'cold',
    size: '全景',
    angle: '平视',
    move: '跟拍',
    composition: '中心构图',
    lighting: '实用光源',
    colorTone: '冷色调',
    action: '林南乔收伞进门，雨水顺着伞尖滴在地板上',
    dialogue: '林南乔：我回来了。',
    narration: '',
    sfx: '收伞声、滴水声',
    bgm: '',
    duration: 6,
    emotion: '平静',
    transition: '硬切',
    status: '已出图',
    characters: ['林南乔'],
  },
  {
    id: 3,
    no: 3,
    title: '暗语相认',
    scene: '季家别墅 · 客厅',
    tone: 'warm',
    size: '中近景',
    angle: '平视',
    move: '推镜头',
    composition: '三分构图',
    lighting: '侧光',
    colorTone: '冷色调',
    action: '两人隔着沙发对望，身体缓慢前倾',
    dialogue: '林南乔：你还记得那年夏天吗？\n夏林时：记得，蝉鸣很吵。',
    narration: '',
    sfx: '低频心跳声',
    bgm: '紧张弦乐',
    duration: 6,
    emotion: '紧张',
    transition: '硬切',
    status: '已出片',
    characters: ['林南乔', '夏林时'],
  },
  {
    id: 4,
    no: 4,
    title: '旧照片',
    scene: '季家别墅 · 客厅',
    tone: 'grey',
    size: '特写',
    angle: '俯拍',
    move: '固定',
    composition: '中心构图',
    lighting: '低调光',
    colorTone: '低饱和',
    action: '指尖压住一张泛黄的合照，背面写着一行字',
    dialogue: '',
    narration: '旁白：有些秘密，藏了十年。',
    sfx: '纸张摩擦声',
    bgm: '钢琴单音',
    duration: 5,
    emotion: '悲伤',
    transition: '叠化',
    status: '已出图',
    characters: [],
  },
  {
    id: 5,
    no: 5,
    title: '门口的人',
    scene: '季家别墅 · 客厅',
    tone: 'night',
    size: '近景',
    angle: '仰拍',
    move: '手持',
    composition: '框中框',
    lighting: '逆光',
    colorTone: '高对比',
    action: '季池站在门口，身后的走廊灯把他的影子压进客厅',
    dialogue: '季池：你们在说什么？',
    narration: '',
    sfx: '门轴声',
    bgm: '弦乐骤停',
    duration: 6,
    emotion: '惊讶',
    transition: '甩镜',
    status: '待生成',
    characters: ['季池'],
  },
  {
    id: 6,
    no: 6,
    title: '三人对峙',
    scene: '季家别墅 · 客厅',
    tone: 'red',
    size: '中景',
    angle: '平视',
    move: '拉镜头',
    composition: '对称构图',
    lighting: '侧光',
    colorTone: '暖色调',
    action: '三个人站成三角，谁都没有先开口',
    dialogue: '夏林时：没什么。',
    narration: '',
    sfx: '钟表走针声',
    bgm: '低音鼓点',
    duration: 7,
    emotion: '紧张',
    transition: '硬切',
    status: '待生成',
    characters: ['林南乔', '夏林时', '季池'],
  },
]

const EVAL_DIMS: EvalDim[] = [
  {
    key: 'character',
    short: '人物',
    name: '人物塑造',
    score: 86,
    weight: 12,
    evidence: '“她把照片翻过来，背面写着：别回头。”',
    issue: '季池的动机在前三集仍然偏模糊。',
    suggestion: '第 2 集补一个季池独自看旧合同的 10 秒镜头。',
  },
  {
    key: 'structure',
    short: '结构',
    name: '剧情结构',
    score: 84,
    weight: 12,
    evidence: '“第三集结尾才揭示两人是旧识。”',
    issue: '第二幕中段有约 40 秒的信息重复。',
    suggestion: '合并第 5、6 场的重复台词，把信息让给动作。',
  },
  {
    key: 'rhythm',
    short: '节奏',
    name: '冲突与节奏',
    score: 80,
    weight: 10,
    evidence: '“你早就知道，却看着我演了三年。”',
    issue: '第三集前 90 秒缺少正面对抗。',
    suggestion: '把季池的出场提前到第 2 分钟，形成压迫。',
  },
  {
    key: 'hook',
    short: '卡点',
    name: '卡点与付费点',
    score: 78,
    weight: 12,
    evidence: '“门开的一瞬间，画面切黑。”',
    issue: '第 3 集卡点偏常规，缺少信息增量。',
    suggestion: '卡点前补一句只有观众能听到的旁白。',
  },
  {
    key: 'market',
    short: '市场',
    name: '市场潜力',
    score: 88,
    weight: 12,
    evidence: '“替身、旧识、豪门三重标签叠加。”',
    issue: '同题材竞争激烈，缺少强记忆点。',
    suggestion: '把“暗语”做成贯穿全剧的视觉符号。',
  },
  {
    key: 'audience',
    short: '受众',
    name: '目标受众',
    score: 85,
    weight: 8,
    evidence: '“女频 18-35 岁，强情绪、快节奏。”',
    issue: '男性角色视角偏弱，拉新有限。',
    suggestion: '给季池补一条独立的事业线钩子。',
  },
  {
    key: 'feasible',
    short: '可行',
    name: '制作可行性',
    score: 90,
    weight: 8,
    evidence: '“全剧 3 个主场景，人物关系集中。”',
    issue: '雨夜外景对灯光和收音要求高。',
    suggestion: '雨夜戏集中拍摄，减少转场损耗。',
  },
  {
    key: 'cost',
    short: '成本',
    name: '制作成本',
    score: 82,
    weight: 8,
    evidence: '“主要成本集中在雨夜外景与别墅内景。”',
    issue: '雨夜外景的单集成本高于均值。',
    suggestion: '用第 1、6 集分摊同一套雨夜置景。',
  },
  {
    key: 'traffic',
    short: '投流',
    name: '投流方向',
    score: 79,
    weight: 8,
    evidence: '“前 3 秒：雨夜、推门、暗语。”',
    issue: '缺少可直接截取的高情绪封面帧。',
    suggestion: '在第 3 镜补一个 1 秒的强对视特写。',
  },
  {
    key: 'compliance',
    short: '合规',
    name: '合规安全',
    score: 92,
    weight: 5,
    evidence: '“无暴力、无敏感职业与地域指向。”',
    issue: '暂未发现明显风险。',
    suggestion: '保留现有处理，注意品牌露出规避。',
  },
  {
    key: 'complete',
    short: '完成',
    name: '商业完成度',
    score: 76,
    weight: 5,
    evidence: '“前三集结构完整，第四集钩子未落。”',
    issue: '第 4 集开场钩子尚未设计。',
    suggestion: '在结尾加一个“照片少了一个人”的反转。',
  },
]

const CHARACTERS: Character[] = [
  {
    id: 'lin',
    name: '林南乔',
    age: 24,
    gender: '女',
    identity: '兼职配音演员',
    traits: ['清醒', '护短', '嘴硬心软'],
    look: '黑长直，鹅蛋脸，常穿米色针织衫',
    relation: '夏林时：闺蜜；季池：联姻对象',
    refs: 3,
    voice: '清亮女声 · 语速 1.0',
    locked: true,
    tone: 'warm',
  },
  {
    id: 'xia',
    name: '夏林时',
    age: 25,
    gender: '女',
    identity: '画廊策展人',
    traits: ['克制', '敏锐', '占有欲强'],
    look: '短发，酒红西装，耳骨钉',
    relation: '林南乔：旧识；季池：合作方',
    refs: 2,
    voice: '低沉女声 · 语速 0.95',
    locked: true,
    tone: 'red',
  },
  {
    id: 'ji',
    name: '季池',
    age: 29,
    gender: '男',
    identity: '集团继承人',
    traits: ['冷峻', '多疑', '控制欲'],
    look: '背头，深灰大衣，银色袖扣',
    relation: '林南乔：联姻对象；夏林时：合作方',
    refs: 2,
    voice: '冷峻男声 · 语速 0.9',
    locked: false,
    tone: 'night',
  },
]

const SCENES = [
  { name: '季家别墅 · 客厅', desc: '夜景 / 冷调 / 3 套机位', refs: 4 },
  { name: '季家别墅 · 外景', desc: '雨夜 / 冷调 / 2 套机位', refs: 2 },
  { name: '二楼走廊', desc: '夜景 / 低调光 / 1 套机位', refs: 1 },
]

const PROPS = [
  { name: '旧照片', desc: '关键道具 · 已绑定 2 镜', refs: 2 },
  { name: '手机', desc: '常规道具 · 已绑定 1 镜', refs: 1 },
  { name: '红酒杯', desc: '氛围道具 · 未绑定', refs: 0 },
]

function gradeOf(score: number) {
  if (score >= 85) return 'S'
  if (score >= 75) return 'A'
  if (score >= 65) return 'B'
  if (score >= 50) return 'C'
  return 'D'
}

function levelOf(score: number) {
  if (score >= 85) return '优秀'
  if (score >= 75) return '良好'
  if (score >= 65) return '合格'
  if (score >= 50) return '待改进'
  return '高风险'
}

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n))
}

function Field({
  label,
  children,
  hint,
}: {
  label: string
  children: React.ReactNode
  hint?: string
}) {
  return (
    <label className="ps-field">
      <span className="ps-field-label">
        {label}
        {hint && <em>{hint}</em>}
      </span>
      {children}
    </label>
  )
}

function Select({
  value,
  options,
  onChange,
}: {
  value: string
  options: string[]
  onChange: (v: string) => void
}) {
  return (
    <div className="ps-select">
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
      <ChevronDown size={13} />
    </div>
  )
}

function Toggle({
  checked,
  onChange,
  label,
  icon,
}: {
  checked: boolean
  onChange: (v: boolean) => void
  label: string
  icon?: React.ReactNode
}) {
  return (
    <button
      type="button"
      className={`ps-toggle ${checked ? 'on' : ''}`}
      onClick={() => onChange(!checked)}
      aria-pressed={checked}
    >
      <span className="ps-toggle-track">
        <span className="ps-toggle-dot" />
      </span>
      {icon}
      {label}
    </button>
  )
}

function Waveform({ active }: { active: boolean }) {
  return (
    <span className={`ps-wave ${active ? 'active' : ''}`} aria-hidden="true">
      {[10, 18, 8, 24, 14, 28, 12, 20, 9, 16, 22, 11].map((h, i) => (
        <i key={i} style={{ height: h }} />
      ))}
    </span>
  )
}

export default function ProfessionalStudioPage() {
  const [tab, setTab] = useState<TabKey>('shots')
  const [shots, setShots] = useState<Shot[]>(INITIAL_SHOTS)
  const [selectedId, setSelectedId] = useState(3)
  const [checkedIds, setCheckedIds] = useState<number[]>([])
  const [genState, setGenState] = useState<'idle' | 'frame' | 'video'>('idle')
  const [toast, setToast] = useState('')
  const [evalDims, setEvalDims] = useState<EvalDim[]>(EVAL_DIMS)
  const [evalVersion, setEvalVersion] = useState(3)
  const [evalProgress, setEvalProgress] = useState(-1)
  const [evalTime, setEvalTime] = useState('2026-11-19 14:20')
  const [selectedChar, setSelectedChar] = useState('lin')
  const [charStates, setCharStates] = useState<Record<string, { locked: boolean; refs: number }>>(
    Object.fromEntries(CHARACTERS.map((c) => [c.id, { locked: c.locked, refs: c.refs }])),
  )
  const [threeViewBusy, setThreeViewBusy] = useState(false)
  const [voiceStatus, setVoiceStatus] = useState<Record<number, 'idle' | 'generating' | 'done'>>({
    2: 'done',
    3: 'done',
    5: 'idle',
    6: 'idle',
  })
  const [playingId, setPlayingId] = useState<number | null>(null)
  const [voiceOn, setVoiceOn] = useState(true)
  const [subtitleOn, setSubtitleOn] = useState(true)
  const [bgmOn, setBgmOn] = useState(true)
  const [composeStage, setComposeStage] = useState(-1)
  const [query, setQuery] = useState('')

  const timers = useRef<number[]>([])
  const later = (fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms)
    timers.current.push(id)
  }
  useEffect(() => {
    return () => {
      timers.current.forEach((id) => window.clearTimeout(id))
    }
  }, [])

  const notify = (msg: string) => {
    setToast(msg)
    later(() => setToast(''), 2600)
  }

  const selected = shots.find((s) => s.id === selectedId) ?? shots[0]
  const totalDuration = useMemo(() => shots.reduce((sum, s) => sum + s.duration, 0), [shots])
  const totalScore = useMemo(
    () => evalDims.reduce((sum, d) => sum + d.score * d.weight, 0) / 100,
    [evalDims],
  )
  const grade = gradeOf(totalScore)
  const dialogueShots = shots.filter((s) => s.dialogue || s.narration)

  const updateShot = (patch: Partial<Shot>) => {
    setShots((prev) => prev.map((s) => (s.id === selectedId ? { ...s, ...patch } : s)))
  }

  const toggleChecked = (id: number) => {
    setCheckedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

  const allChecked = checkedIds.length === shots.length

  const toggleAll = () => {
    setCheckedIds(allChecked ? [] : shots.map((s) => s.id))
  }

  const batchDuration = () => {
    setShots((prev) =>
      prev.map((s) => (checkedIds.includes(s.id) ? { ...s, duration: 3 } : s)),
    )
    notify(`已将 ${checkedIds.length} 个分镜时长设为 3 秒`)
  }

  const recalcDuration = () => {
    setShots((prev) =>
      prev.map((s) => {
        if (!checkedIds.includes(s.id)) return s
        const chars = s.dialogue.replace(/\n/g, '').length + s.narration.length
        return { ...s, duration: clamp(Math.ceil(2 + chars / 6), 2, 15) }
      }),
    )
    notify('已按台词字数重算时长')
  }

  const runSplit = () => {
    notify('演示：已按专业 Schema 生成 6 个分镜，字段完整率 96%')
  }

  const generate = (kind: 'frame' | 'video') => {
    if (genState !== 'idle') return
    setGenState(kind)
    notify(kind === 'frame' ? '正在生成首帧，已注入角色参考图' : '正在生成视频，运镜与时长已写入提示词')
    later(() => {
      setGenState('idle')
      setShots((prev) =>
        prev.map((s) =>
          s.id === selectedId ? { ...s, status: kind === 'frame' ? '已出图' : '已出片' } : s,
        ),
      )
      notify(kind === 'frame' ? '首帧已生成' : '视频已生成')
    }, 1400)
  }

  const rerunEval = () => {
    if (evalProgress >= 0) return
    setEvalProgress(0)
    const deltas = [1, -1, 2, 1, -1, 1, 0, 1, 2, 0, 2]
    let p = 0
    const tick = window.setInterval(() => {
      p += 14
      setEvalProgress(Math.min(100, p))
      if (p >= 100) {
        window.clearInterval(tick)
        later(() => {
          setEvalDims((prev) =>
            prev.map((d, i) => ({ ...d, score: clamp(d.score + deltas[i], 40, 98) })),
          )
          setEvalVersion((v) => v + 1)
          setEvalTime('2026-11-19 15:02')
          setEvalProgress(-1)
          notify('v' + (evalVersion + 1) + ' 评估完成，报告已更新')
        }, 260)
      }
    }, 90)
    timers.current.push(tick)
  }

  const makeThreeView = (id: string) => {
    if (threeViewBusy) return
    setThreeViewBusy(true)
    notify('正在生成三视图，保持角色外形与服装一致')
    later(() => {
      setThreeViewBusy(false)
      setCharStates((prev) => ({
        ...prev,
        [id]: { ...prev[id], refs: Math.min(5, prev[id].refs + 1) },
      }))
      notify('三视图已生成并写入角色参考图')
    }, 1600)
  }

  const generateAllVoice = () => {
    const pending = dialogueShots.filter((s) => voiceStatus[s.id] !== 'done')
    if (!pending.length) {
      notify('全部台词已有配音')
      return
    }
    notify('正在按角色音色批量生成配音')
    pending.forEach((s, i) => {
      later(() => setVoiceStatus((prev) => ({ ...prev, [s.id]: 'generating' })), i * 420)
      later(
        () => setVoiceStatus((prev) => ({ ...prev, [s.id]: 'done' })),
        i * 420 + 900,
      )
    })
    later(() => notify('配音生成完成，共 ' + pending.length + ' 条'), pending.length * 420 + 900)
  }

  const composeStages = ['视频归一化', '拼接画面', '混入配音', '字幕烧录', '输出成片']
  const compose = () => {
    if (composeStage >= 0) return
    setComposeStage(0)
    composeStages.forEach((_, i) => {
      later(() => setComposeStage(i + 1), (i + 1) * 620)
    })
    later(() => notify('成片已生成：春日暗涌_第03集.mp4'), composeStages.length * 620 + 200)
  }

  const filteredChars = CHARACTERS.filter((c) => c.name.includes(query) || c.identity.includes(query))
  const activeChar = CHARACTERS.find((c) => c.id === selectedChar) ?? CHARACTERS[0]

  return (
    <div className="ps-page">
      <header className="ps-topbar">
        <div className="ps-title-block">
          <div className="ps-breadcrumb">
            <span>创作工坊</span>
            <ChevronRight size={12} />
            <span>春日暗涌</span>
            <ChevronRight size={12} />
            <strong>第 3 集 · 暗语相认</strong>
          </div>
          <div className="ps-title-row">
            <h1>专业化工作台</h1>
            <span className="ps-demo-pill">演示数据 · 前端效果预览</span>
          </div>
          <div className="ps-meta">
            <span><Film size={13} /> 竖屏 9:16</span>
            <span><Clock size={13} /> {shots.length} 镜 · {totalDuration} 秒</span>
            <span><Layers size={13} /> 3 个主场景</span>
            <span className="ps-status-dot">制作中</span>
          </div>
        </div>
        <div className="ps-actions">
          <button className="ps-btn ps-btn-ghost" onClick={() => notify('演示：已打开分镜脚本导出')}>
            <Download size={14} /> 导出分镜
          </button>
          <button className="ps-btn ps-btn-ghost" onClick={runSplit}>
            <Wand2 size={14} /> AI 拆分镜
          </button>
          <button
            className="ps-btn ps-btn-primary"
            onClick={() => {
              setTab('audio')
              compose()
            }}
          >
            <Clapperboard size={14} /> 合成成片
          </button>
        </div>
      </header>

      <nav className="ps-tabs" aria-label="专业化工作台模块">
        {TABS.map((t) => (
          <button
            key={t.key}
            className={`ps-tab ${tab === t.key ? 'active' : ''}`}
            onClick={() => setTab(t.key)}
          >
            {t.icon}
            {t.label}
            <span className="ps-tab-badge">{t.badge}</span>
          </button>
        ))}
        <div className="ps-tab-spacer" />
        <span className="ps-save-state"><Check size={12} /> 已自动保存</span>
      </nav>

      {tab === 'shots' && (
        <div className="ps-shots-layout ps-fade">
          <section className="ps-panel ps-shots-main">
            <div className="ps-panel-head">
              <div>
                <h2>第 3 集 · 分镜脚本</h2>
                <p>镜头语言、动作、台词、时长全部结构化，可直接生成与交付。</p>
              </div>
              <div className="ps-head-tools">
                <div className="ps-search">
                  <Search size={13} />
                  <input placeholder="搜索镜号 / 台词" />
                </div>
                <button className="ps-icon-btn" title="视图设置"><SlidersIcon /></button>
              </div>
            </div>

            {checkedIds.length > 0 && (
              <div className="ps-batch-bar">
                <strong>已选 {checkedIds.length} 个分镜</strong>
                <button onClick={batchDuration}>批量设为 3 秒</button>
                <button onClick={recalcDuration}>按台词重算时长</button>
                <button onClick={() => setCheckedIds([])}>取消选择</button>
              </div>
            )}

            <div className="ps-shot-table">
              <div className="ps-shot-thead">
                <span>
                  <input type="checkbox" checked={allChecked} onChange={toggleAll} aria-label="全选" />
                </span>
                <span>镜号</span>
                <span>画面</span>
                <span>镜头语言</span>
                <span>内容</span>
                <span>时长</span>
                <span>状态</span>
              </div>
              {shots.map((s) => (
                <div
                  key={s.id}
                  className={`ps-shot-row ${s.id === selectedId ? 'selected' : ''}`}
                  onClick={() => setSelectedId(s.id)}
                >
                  <span onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      checked={checkedIds.includes(s.id)}
                      onChange={() => toggleChecked(s.id)}
                      aria-label={`选择第 ${s.no} 镜`}
                    />
                  </span>
                  <span className="ps-shot-no">{String(s.no).padStart(2, '0')}</span>
                  <span className={`ps-thumb tone-${s.tone}`}>
                    <i>{s.title}</i>
                    <em>16:9</em>
                  </span>
                  <span className="ps-lens">
                    <b>{s.size}</b>
                    <b>{s.angle}</b>
                    <b>{s.move}</b>
                    <em>{s.duration}s</em>
                  </span>
                  <span className="ps-shot-content">
                    <strong>{s.action}</strong>
                    {s.dialogue && <span className="ps-dialogue"><Quote size={11} />{s.dialogue.split('\n')[0]}</span>}
                    {!s.dialogue && s.narration && <span className="ps-dialogue"><Quote size={11} />{s.narration}</span>}
                  </span>
                  <span className="ps-duration">
                    <b>{s.duration}s</b>
                    <i><em style={{ width: `${(s.duration / 15) * 100}%` }} /></i>
                  </span>
                  <span className={`ps-shot-status ${s.status === '待生成' ? 'pending' : ''}`}>
                    {s.status === '待生成' ? <Clock size={11} /> : <Check size={11} />}
                    {s.status}
                  </span>
                </div>
              ))}
            </div>

            <div className="ps-timeline">
              <div className="ps-timeline-head">
                <span><Clock size={13} /> 本集时间线</span>
                <em>{totalDuration}s / 目标 40s</em>
              </div>
              <div className="ps-timeline-track">
                {shots.map((s) => (
                  <button
                    key={s.id}
                    className={`ps-tl-block tone-${s.tone} ${s.id === selectedId ? 'active' : ''}`}
                    style={{ flex: s.duration }}
                    onClick={() => setSelectedId(s.id)}
                    title={`第 ${s.no} 镜 · ${s.duration}s`}
                  >
                    <span>{s.no}</span>
                    <em>{s.duration}s</em>
                  </button>
                ))}
                <div className="ps-playhead" style={{ left: '46%' }} />
              </div>
              <div className="ps-timeline-legend">
                <span><i className="dot shot" /> 已出图</span>
                <span><i className="dot pending" /> 待生成</span>
                <span><i className="dot selected" /> 当前选中</span>
              </div>
            </div>
          </section>

          <aside className="ps-panel ps-inspector">
            <div className="ps-inspector-head">
              <div>
                <span className="ps-kicker">SHOT {String(selected.no).padStart(2, '0')}</span>
                <h3>{selected.title}</h3>
              </div>
              <button className="ps-icon-btn" title="更多"><MoreIcon /></button>
            </div>

            <div className={`ps-frame-preview tone-${selected.tone}`}>
              <span className="ps-frame-top">
                <em>{selected.size}</em>
                <em>{selected.angle}</em>
                <em>{selected.move}</em>
              </span>
              <strong>{selected.scene}</strong>
              <p>{selected.action}</p>
              <span className="ps-frame-bottom">
                <i>16:9</i>
                <i>{selected.duration}s</i>
                <i>{selected.colorTone}</i>
              </span>
            </div>

            <div className="ps-section-title">
              <span>镜头语言</span>
              <em>AI 可自动填写，也可手动锁定</em>
            </div>
            <div className="ps-field-grid">
              <Field label="景别"><Select value={selected.size} options={SHOT_SIZES} onChange={(v) => updateShot({ size: v })} /></Field>
              <Field label="机位"><Select value={selected.angle} options={ANGLES} onChange={(v) => updateShot({ angle: v })} /></Field>
              <Field label="运镜"><Select value={selected.move} options={MOVES} onChange={(v) => updateShot({ move: v })} /></Field>
              <Field label="情绪"><Select value={selected.emotion} options={EMOTIONS} onChange={(v) => updateShot({ emotion: v })} /></Field>
              <Field label="构图"><Select value={selected.composition} options={COMPOSITIONS} onChange={(v) => updateShot({ composition: v })} /></Field>
              <Field label="转场"><Select value={selected.transition} options={TRANSITIONS} onChange={(v) => updateShot({ transition: v })} /></Field>
              <Field label="光线"><Select value={selected.lighting} options={LIGHTINGS} onChange={(v) => updateShot({ lighting: v })} /></Field>
              <Field label="色调"><Select value={selected.colorTone} options={COLOR_TONES} onChange={(v) => updateShot({ colorTone: v })} /></Field>
            </div>

            <div className="ps-duration-control">
              <div>
                <span>镜头时长</span>
                <strong>{selected.duration}s</strong>
              </div>
              <input
                type="range"
                min={2}
                max={15}
                value={selected.duration}
                onChange={(e) => updateShot({ duration: Number(e.target.value) })}
              />
            </div>

            <div className="ps-section-title">
              <span>内容</span>
              <em>台词进入配音与字幕，不进入画面提示词</em>
            </div>
            <Field label="画面动作">
              <textarea
                rows={2}
                value={selected.action}
                onChange={(e) => updateShot({ action: e.target.value })}
              />
            </Field>
            <Field label="台词">
              <textarea
                rows={3}
                value={selected.dialogue}
                placeholder="无台词可留空"
                onChange={(e) => updateShot({ dialogue: e.target.value })}
              />
            </Field>
            <div className="ps-field-grid">
              <Field label="音效">
                <input value={selected.sfx} onChange={(e) => updateShot({ sfx: e.target.value })} />
              </Field>
              <Field label="配乐">
                <input value={selected.bgm} onChange={(e) => updateShot({ bgm: e.target.value })} />
              </Field>
            </div>

            <div className="ps-bindings">
              <span className="ps-field-label">绑定设定</span>
              <div className="ps-chips">
                {selected.characters.length === 0 && <em className="ps-empty-chip">未绑定角色</em>}
                {selected.characters.map((c) => (
                  <span key={c} className="ps-chip char"><UserRound size={12} />{c}</span>
                ))}
                <span className="ps-chip scene"><ImageIcon size={12} />{selected.scene.split(' · ')[0]}</span>
              </div>
            </div>

            <div className="ps-prompt-box">
              <div className="ps-prompt-head">
                <span><Sparkles size={12} /> 首帧提示词</span>
                <em>自动组装</em>
              </div>
              <p>{`${selected.size}，${selected.angle}，${selected.composition}，${selected.lighting}，${selected.colorTone}，${selected.characters.join('、') || '无角色'}，${selected.scene}，${selected.action}`}</p>
              <div className="ps-prompt-head second">
                <span><Film size={12} /> 视频提示词</span>
                <em>运镜 + 时长</em>
              </div>
              <p>{`${selected.action}，${selected.move}，${selected.emotion}，${selected.duration} 秒，${selected.transition}`}</p>
            </div>

            <div className="ps-inspector-actions">
              <button className="ps-btn ps-btn-ghost" onClick={() => generate('frame')} disabled={genState !== 'idle'}>
                <ImageIcon size={14} /> {genState === 'frame' ? '生成中...' : '生成首帧'}
              </button>
              <button className="ps-btn ps-btn-primary" onClick={() => generate('video')} disabled={genState !== 'idle'}>
                <Film size={14} /> {genState === 'video' ? '生成中...' : '生成视频'}
              </button>
            </div>
          </aside>
        </div>
      )}

      {tab === 'eval' && (
        <div className="ps-eval-layout ps-fade">
          <section className="ps-panel ps-eval-hero">
            <div className="ps-eval-score">
              <div
                className="ps-score-ring"
                style={{ background: `conic-gradient(var(--ps-accent) ${totalScore}%, rgba(255,255,255,.08) 0)` }}
              >
                <div>
                  <b>{totalScore.toFixed(1)}</b>
                  <span>综合评分</span>
                </div>
              </div>
              <span className={`ps-grade grade-${grade}`}>{grade}</span>
            </div>
            <div className="ps-eval-summary">
              <div className="ps-eval-summary-head">
                <h2>《春日暗涌》第 3 集 · 剧本评估</h2>
                <span className="ps-version">v{evalVersion}</span>
              </div>
              <p>强人设、强关系的女频短剧样本。前三集冲突密度达标，卡点有效；主要问题集中在季池动机铺垫与第 4 集钩子缺失。</p>
              <div className="ps-eval-facts">
                <span><em>目标受众</em>女频 18-35 岁</span>
                <span><em>成本档位</em>中低成本</span>
                <span><em>可拍性</em>优化后可拍</span>
                <span><em>评估时间</em>{evalTime}</span>
              </div>
            </div>
            <div className="ps-eval-actions">
              <button className="ps-btn ps-btn-primary" onClick={rerunEval} disabled={evalProgress >= 0}>
                <RefreshCw size={14} /> {evalProgress >= 0 ? `评估中 ${evalProgress}%` : '重新评估'}
              </button>
              <button className="ps-btn ps-btn-ghost" onClick={() => notify('演示：评估报告已导出为 HTML')}>
                <Download size={14} /> 导出报告
              </button>
            </div>
            {evalProgress >= 0 && (
              <div className="ps-eval-progress"><i style={{ width: `${evalProgress}%` }} /></div>
            )}
          </section>

          <div className="ps-eval-grid">
            <section className="ps-panel ps-radar-card">
              <div className="ps-panel-head">
                <div>
                  <h2>能力雷达</h2>
                  <p>11 个维度加权计算，避免单一指标失真。</p>
                </div>
              </div>
              <div className="ps-radar">
                <ResponsiveContainer width="100%" height={300}>
                  <RadarChart data={evalDims.map((d) => ({ subject: d.short, score: d.score }))} outerRadius="72%">
                    <PolarGrid stroke="rgba(255,255,255,0.12)" />
                    <PolarAngleAxis dataKey="subject" tick={{ fill: 'var(--ps-muted)', fontSize: 11 }} />
                    <PolarRadiusAxis angle={90} domain={[0, 100]} tick={false} axisLine={false} />
                    <Radar dataKey="score" stroke="var(--ps-accent)" fill="var(--ps-accent)" fillOpacity={0.28} strokeWidth={2} />
                  </RadarChart>
                </ResponsiveContainer>
              </div>
              <div className="ps-radar-foot">
                <span>数据来自剧本全文 + 分集结构</span>
                <span>权重合计 100</span>
              </div>
            </section>

            <section className="ps-panel ps-risk-card">
              <div className="ps-panel-head">
                <div>
                  <h2>可拍性结论</h2>
                  <p>进入制作前需要处理的三件事。</p>
                </div>
              </div>
              <ol className="ps-risk-list">
                <li>
                  <span className="ps-risk-no">01</span>
                  <div><strong>补齐季池动机</strong><p>第 2 集补一个 10 秒的旧合同镜头，让人物行为有依据。</p></div>
                </li>
                <li>
                  <span className="ps-risk-no">02</span>
                  <div><strong>压缩重复信息</strong><p>第 5、6 场台词重复，建议把信息让给动作与眼神。</p></div>
                </li>
                <li>
                  <span className="ps-risk-no">03</span>
                  <div><strong>重做第 4 集钩子</strong><p>用“照片里少了一个人”做反转，接住第 3 集卡点。</p></div>
                </li>
              </ol>
              <div className="ps-risk-note">
                <AlertTriangle size={14} />
                合规维度 92 分，未发现明显风险；结论仅作创作建议。
              </div>
            </section>
          </div>

          <section className="ps-dim-grid">
            {evalDims.map((d) => (
              <article key={d.key} className="ps-dim-card">
                <div className="ps-dim-head">
                  <div>
                    <span>{d.name}</span>
                    <em>权重 {d.weight}</em>
                  </div>
                  <strong>{d.score}</strong>
                </div>
                <div className="ps-dim-bar">
                  <i style={{ width: `${d.score}%` }} />
                </div>
                <span className={`ps-level ${d.score >= 85 ? 'good' : d.score >= 75 ? 'ok' : 'warn'}`}>{levelOf(d.score)}</span>
                <blockquote>{d.evidence}</blockquote>
                <p><b>问题</b>{d.issue}</p>
                <p><b>建议</b>{d.suggestion}</p>
              </article>
            ))}
          </section>
        </div>
      )}

      {tab === 'settings' && (
        <div className="ps-settings-layout ps-fade">
          <section className="ps-panel ps-settings-main">
            <div className="ps-panel-head">
              <div>
                <h2>项目设定集</h2>
                <p>角色、场景、道具在项目内复用，生成时自动注入参考图。</p>
              </div>
              <div className="ps-head-tools">
                <div className="ps-search">
                  <Search size={13} />
                  <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="搜索角色 / 身份" />
                </div>
                <button className="ps-btn ps-btn-ghost" onClick={() => notify('演示：已从剧本提取 3 个角色、3 个场景、3 个道具')}>
                  <Sparkles size={14} /> 从剧本提取
                </button>
                <button className="ps-btn ps-btn-primary" onClick={() => notify('演示：新建设定')}>
                  <Plus size={14} /> 新建
                </button>
              </div>
            </div>

            <div className="ps-char-grid">
              {filteredChars.map((c) => {
                const st = charStates[c.id]
                return (
                  <article
                    key={c.id}
                    className={`ps-char-card ${selectedChar === c.id ? 'active' : ''}`}
                    onClick={() => setSelectedChar(c.id)}
                  >
                    <div className="ps-char-views">
                      {['正', '侧', '背'].map((v) => (
                        <div key={v} className={`ps-view tone-${c.tone}`}>
                          <UserRound size={34} strokeWidth={1.2} />
                          <span>{v}</span>
                        </div>
                      ))}
                    </div>
                    <div className="ps-char-body">
                      <div className="ps-char-title">
                        <strong>{c.name}</strong>
                        {st.locked ? <Lock size={12} /> : <Unlock size={12} />}
                      </div>
                      <span className="ps-char-identity">{c.age} 岁 · {c.gender} · {c.identity}</span>
                      <div className="ps-chips">
                        {c.traits.map((t) => <span key={t} className="ps-chip">{t}</span>)}
                      </div>
                      <div className="ps-char-foot">
                        <span><ImageIcon size={12} /> {st.refs} 张参考图</span>
                        <span><Mic size={12} /> {c.voice.split(' · ')[0]}</span>
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>

            <div className="ps-subsection">
              <div className="ps-subhead"><h3>场景</h3><span>{SCENES.length} 个</span></div>
              <div className="ps-mini-grid">
                {SCENES.map((s) => (
                  <article key={s.name} className="ps-mini-card">
                    <div className="ps-mini-icon"><ImageIcon size={16} /></div>
                    <div>
                      <strong>{s.name}</strong>
                      <span>{s.desc}</span>
                    </div>
                    <em>{s.refs} 图</em>
                  </article>
                ))}
              </div>
            </div>

            <div className="ps-subsection">
              <div className="ps-subhead"><h3>道具</h3><span>{PROPS.length} 个</span></div>
              <div className="ps-mini-grid">
                {PROPS.map((p) => (
                  <article key={p.name} className="ps-mini-card">
                    <div className="ps-mini-icon"><Box size={16} /></div>
                    <div>
                      <strong>{p.name}</strong>
                      <span>{p.desc}</span>
                    </div>
                    <em>{p.refs} 图</em>
                  </article>
                ))}
              </div>
            </div>
          </section>

          <aside className="ps-panel ps-char-detail">
            <div className="ps-char-detail-head">
              <div>
                <span className="ps-kicker">CHARACTER</span>
                <h3>{activeChar.name}</h3>
              </div>
              <span className={`ps-lock-pill ${charStates[activeChar.id].locked ? 'locked' : ''}`}>
                {charStates[activeChar.id].locked ? <><Lock size={11} /> 已锁定</> : <><Unlock size={11} /> 可编辑</>}
              </span>
            </div>

            <div className="ps-three-view-large">
              {['正面', '侧面', '背面'].map((v) => (
                <div key={v} className={`ps-view-large tone-${activeChar.tone}`}>
                  <UserRound size={52} strokeWidth={1.1} />
                  <span>{v}</span>
                </div>
              ))}
            </div>

            <div className="ps-detail-list">
              <div><span>年龄 / 性别</span><strong>{activeChar.age} 岁 · {activeChar.gender}</strong></div>
              <div><span>身份</span><strong>{activeChar.identity}</strong></div>
              <div><span>性格</span><strong>{activeChar.traits.join(' / ')}</strong></div>
              <div><span>外形</span><strong>{activeChar.look}</strong></div>
              <div><span>关系</span><strong>{activeChar.relation}</strong></div>
              <div><span>音色</span><strong>{activeChar.voice}</strong></div>
            </div>

            <div className="ps-ref-strip">
              <div className="ps-ref-head"><span>参考图组</span><em>{charStates[activeChar.id].refs} / 5</em></div>
              <div className="ps-ref-grid">
                {Array.from({ length: charStates[activeChar.id].refs }).map((_, i) => (
                  <div key={i} className={`ps-ref tone-${activeChar.tone}`}>
                    <span>{i === 0 ? '正脸' : i === 1 ? '全身' : i === 2 ? '服装' : i === 3 ? '侧面' : '细节'}</span>
                  </div>
                ))}
                {charStates[activeChar.id].refs < 5 && (
                  <button className="ps-ref add" onClick={() => makeThreeView(activeChar.id)}>
                    <Plus size={16} /> 添加
                  </button>
                )}
              </div>
            </div>

            <div className="ps-inspector-actions column">
              <button className="ps-btn ps-btn-primary" onClick={() => makeThreeView(activeChar.id)} disabled={threeViewBusy}>
                <Wand2 size={14} /> {threeViewBusy ? '生成中...' : '生成三视图'}
              </button>
              <button
                className="ps-btn ps-btn-ghost"
                onClick={() => {
                  setCharStates((prev) => ({
                    ...prev,
                    [activeChar.id]: { ...prev[activeChar.id], locked: !prev[activeChar.id].locked },
                  }))
                  notify(charStates[activeChar.id].locked ? '已解锁，AI 拆分可更新该角色' : '已锁定，AI 拆分不会覆盖该角色')
                }}
              >
                {charStates[activeChar.id].locked ? <><Unlock size={14} /> 解锁角色</> : <><Lock size={14} /> 锁定角色</>}
              </button>
            </div>
          </aside>
        </div>
      )}

      {tab === 'audio' && (
        <div className="ps-audio-layout ps-fade">
          <section className="ps-panel ps-voice-main">
            <div className="ps-panel-head">
              <div>
                <h2>配音与字幕</h2>
                <p>按角色音色逐镜生成，时间轴自动对齐分镜时长。</p>
              </div>
              <div className="ps-head-tools">
                <button className="ps-btn ps-btn-ghost" onClick={() => notify('演示：字幕已导出为 SRT')}>
                  <Subtitles size={14} /> 导出字幕
                </button>
                <button className="ps-btn ps-btn-primary" onClick={generateAllVoice}>
                  <Mic size={14} /> 一键生成全部配音
                </button>
              </div>
            </div>

            <div className="ps-voice-list">
              <div className="ps-voice-thead">
                <span>镜号</span>
                <span>角色 / 台词</span>
                <span>音色</span>
                <span>状态</span>
              </div>
              {dialogueShots.map((s) => {
                const st = voiceStatus[s.id] ?? 'idle'
                const speaker = s.dialogue.split('：')[0] || (s.narration ? '旁白' : '角色')
                const voice = speaker === '旁白' ? '旁白男声 · 语速 0.95' : CHARACTERS.find((c) => c.name === speaker)?.voice ?? '清亮女声 · 语速 1.0'
                return (
                  <div key={s.id} className={`ps-voice-row ${s.id === selectedId ? 'selected' : ''}`} onClick={() => setSelectedId(s.id)}>
                    <span className="ps-voice-no">{String(s.no).padStart(2, '0')}</span>
                    <div className="ps-voice-text">
                      <strong>{speaker}</strong>
                      <p>{s.dialogue || s.narration}</p>
                      <em>{s.duration}s · {s.emotion}</em>
                    </div>
                    <div className="ps-voice-pick">
                      <span>{voice.split(' · ')[0]}</span>
                      <em>{voice.split(' · ')[1]}</em>
                    </div>
                    <div className="ps-voice-state">
                      <button
                        className={`ps-play-btn ${playingId === s.id ? 'playing' : ''}`}
                        onClick={(e) => {
                          e.stopPropagation()
                          setPlayingId(playingId === s.id ? null : s.id)
                          if (st !== 'done') {
                            setVoiceStatus((prev) => ({ ...prev, [s.id]: 'done' }))
                          }
                        }}
                        aria-label={playingId === s.id ? '暂停试听' : '试听'}
                      >
                        {playingId === s.id ? <Pause size={13} /> : <Play size={13} />}
                      </button>
                      <Waveform active={playingId === s.id} />
                      {st === 'done' && <span className="ps-state done"><Check size={11} /> 已生成</span>}
                      {st === 'generating' && <span className="ps-state generating"><RefreshCw size={11} /> 生成中</span>}
                      {st === 'idle' && <span className="ps-state idle"><Clock size={11} /> 待生成</span>}
                    </div>
                  </div>
                )
              })}
            </div>

            <div className="ps-audio-timeline">
              <div className="ps-timeline-head">
                <span><AudioLines size={13} /> 音频轨</span>
                <em>人声 4 条 · BGM 1 条</em>
              </div>
              <div className="ps-audio-track">
                {shots.map((s) => (
                  <div
                    key={s.id}
                    className={`ps-audio-block ${s.dialogue || s.narration ? 'has-voice' : ''}`}
                    style={{ flex: s.duration }}
                    title={`第 ${s.no} 镜`}
                  >
                    <span>{s.no}</span>
                    {s.dialogue || s.narration ? <i className="ps-audio-wave" /> : <i className="ps-audio-empty" />}
                  </div>
                ))}
              </div>
              <div className="ps-bgm-track">
                <span>BGM</span>
                <i style={{ flex: totalDuration }} />
              </div>
            </div>
          </section>

          <aside className="ps-panel ps-compose-panel">
            <div className="ps-panel-head compact">
              <div>
                <h2>成片预览</h2>
                <p>竖屏 9:16 · 1080P</p>
              </div>
              <span className="ps-demo-tag">预览</span>
            </div>

            <div className="ps-phone">
              <div className={`ps-phone-scene tone-${selected.tone}`}>
                <div className="ps-phone-scene-label">
                  <span>SHOT {String(selected.no).padStart(2, '0')}</span>
                  <em>{selected.size} · {selected.angle}</em>
                </div>
                <div className="ps-phone-center">
                  <Clapperboard size={30} strokeWidth={1.2} />
                  <span>{selected.scene}</span>
                </div>
                {subtitleOn && (
                  <div className="ps-subtitle-preview">
                    {selected.dialogue ? selected.dialogue.split('\n')[0] : selected.narration || '（本镜无台词）'}
                  </div>
                )}
                <div className="ps-phone-controls">
                  <Play size={14} />
                  <div className="ps-phone-progress"><i style={{ width: '42%' }} /></div>
                  <span>00:{String(Math.round(totalDuration * 0.42)).padStart(2, '0')}</span>
                </div>
              </div>
            </div>

            <div className="ps-compose-options">
              <Toggle checked={voiceOn} onChange={setVoiceOn} label="配音" icon={<Mic size={13} />} />
              <Toggle checked={subtitleOn} onChange={setSubtitleOn} label="字幕" icon={<Captions size={13} />} />
              <Toggle checked={bgmOn} onChange={setBgmOn} label="BGM" icon={<Volume2 size={13} />} />
            </div>

            <div className="ps-compose-stages">
              {composeStages.map((s, i) => (
                <div key={s} className={`ps-stage ${composeStage > i ? 'done' : composeStage === i ? 'active' : ''}`}>
                  <span>{composeStage > i ? <Check size={11} /> : i + 1}</span>
                  <em>{s}</em>
                </div>
              ))}
            </div>

            {composeStage >= 0 && (
              <div className="ps-compose-progress">
                <i style={{ width: `${clamp((composeStage / composeStages.length) * 100, 4, 100)}%` }} />
              </div>
            )}

            <div className="ps-compose-actions">
              <button className="ps-btn ps-btn-primary wide" onClick={compose} disabled={composeStage >= 0 && composeStage < composeStages.length}>
                <Clapperboard size={14} />
                {composeStage >= composeStages.length ? '重新合成' : composeStage >= 0 ? '合成中...' : '合成成片'}
              </button>
              <button
                className="ps-btn ps-btn-ghost wide"
                onClick={() => notify('演示环境：春日暗涌_第03集.mp4（示例）')}
              >
                <Download size={14} /> 下载成片
              </button>
            </div>

            <div className="ps-compose-note">
              <Check size={12} />
              合成时会自动对齐配音、混入 BGM 并烧录字幕
            </div>
          </aside>
        </div>
      )}

      {toast && <div className="ps-toast"><Check size={14} />{toast}</div>}
    </div>
  )
}

function SlidersIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
      <circle cx="16" cy="7" r="2" />
      <circle cx="10" cy="17" r="2" />
    </svg>
  )
}

function MoreIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <circle cx="5" cy="12" r="1.6" />
      <circle cx="12" cy="12" r="1.6" />
      <circle cx="19" cy="12" r="1.6" />
    </svg>
  )
}
