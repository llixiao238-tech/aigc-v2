import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  BookOpen,
  Brain,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Cpu,
  Layers,
  Maximize2,
  MessageSquare,
  Minus,
  PanelBottom,
  PanelLeft,
  PanelRight,
  Plus,
  Radio,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Trash2,
  X,
  Zap,
} from 'lucide-react'
import { api } from '../../api/client'
import { SKILL_BLUEPRINTS } from './flowDebugSkillContent'
import './styles/flow-debug.css'

/* ============================================================================
   Types — Aligned with /api/flow/debug/{topology,snapshots}
   ============================================================================ */
interface OpenAiToolEntry {
  type?: string
  function?: {
    name: string
    description?: string
    parameters?: Record<string, unknown>
  }
}

interface DebugTopology {
  engineId: string
  dashscopeConfigured: boolean
  tokengineConfigured: boolean
  defaultFastProvider?: string
  defaultFastModel: string
  deepProvider?: string
  deepModel: string
  escalateProvider?: string
  escalateModel: string
  prompts: {
    fastOps: string
    director: string
    staticLegacy: string
    memoryCompact: string
  }
  toolSets: {
    fastOps: OpenAiToolEntry[]
    director: OpenAiToolEntry[]
    all: OpenAiToolEntry[]
  }
}

interface DebugMessage {
  role: string
  content?: unknown
  tool_calls?: unknown
  tool_call_id?: string
  name?: string
}

interface DebugPassRecord {
  stage: string
  provider: string
  model: string
  tier: string
  handoffReason?: string
  toolCount: number
  toolNames: string[]
  messages: DebugMessage[]
  reply?: string
  rawContent?: string
  emittedToolNames?: string[]
  emittedToolCount?: number
  handoffRequested?: boolean
  handoffMode?: string
  handoffModelReason?: string
  errorMsg?: string
  ttftMs?: number
  firstReasoningMs?: number
  firstToolMs?: number
  llmTotalMs?: number
  promptTokens?: number
  cachedTokens?: number
  completionTokens?: number
  reasoningTokens?: number
}

interface DebugSnapshot {
  id: string
  ts: number
  projectId: number
  userId?: number
  transcript: string
  requestedTier: string
  effectiveTier: string
  manualModelLocked: boolean
  allowHandoff: boolean
  reactHopIndex: number
  recentTurnsCount: number
  canvasDigest?: unknown
  materialIndex?: string
  personalizationBlock?: string
  sessionMemory?: string
  recentActions?: string[]
  passes: DebugPassRecord[]
  serverTotalMs?: number
  finalProvider?: string
  finalModel?: string
  finalTier?: string
  escalated?: boolean
  repaired?: boolean
  status?: string
}

type ConsoleMode = 'sandbox' | 'live'
type BlueprintFilter = 'all' | 'ops' | 'director' | 'skill'
type MountedSkill = 'none' | 's1' | 's2' | 's3' | 's4'
type CanvasNodeId =
  | 'input'
  | 'l0'
  | 'l0_out'
  | 'l1'
  | 'l1_out'
  | 'l2'
  | 'l2_out'
  | 's1'
  | 's2'
  | 's3'
  | 's4'
  | 'guard'
  | 'memory'
type RightInspectorTab = 'overview' | 'prompt' | 'tools' | 'skill_body' | 'skill_refs'
type LiveBottomTab = 'human' | 'messages' | 'context' | 'raw'
type NodeVisualRole = 'primary' | 'pass' | 'danger' | 'dim' | 'idle'

interface ReaderDocTab {
  id: string
  badge: string
  label: string
  subtitle?: string
  content?: string
  editTarget?: { kind: 'prompt' | 'skill'; id: string }
}

interface ReaderModalState {
  title: string
  activeId: string
  tabs: ReaderDocTab[]
}

interface EditableDocsResponse {
  writable: boolean
  prompts: Record<string, string>
  skills: Record<string, string>
  promptFiles?: Record<string, string>
  skillFiles?: Record<string, string>
  modelCapabilityBlock?: string
}

interface DocSaveState {
  status: 'idle' | 'dirty' | 'saving' | 'saved' | 'error'
  savedAt?: number
  path?: string
  error?: string
}

interface RoutingPreset {
  id: string
  category: Exclude<BlueprintFilter, 'all'>
  tag: string
  input: string
  outcome: string
  forceMount?: MountedSkill
}

interface BudgetSegment {
  label: string
  kb: number
  tone: 'cached' | 'index' | 'pull'
}

interface EvaluatedSignal {
  /** 真正干活的节点（高光白框） */
  primaryNodes: Set<CanvasNodeId>
  /** 只是路过/放行/转交的节点（低调虚线半亮，避免误以为是它干的活） */
  passNodes: Set<CanvasNodeId>
  /** 节点右上角的简短中文状态标签，让人不点开也能读懂每一步 */
  nodeBadges: Partial<Record<CanvasNodeId, string>>
  activeWires: Set<string>
  dangerNodes: Set<CanvasNodeId>
  dangerWires: Set<string>
  bypassActive: boolean
  activeSkill?: 's1' | 's2' | 's3' | 's4'
  activeSkillSub?: string
  skillEdgeLabel: string
  headlineSummary: string
  routeSteps: Array<{ step: string; title: string; detail: string }>
  modelLabel: string
  skillDecision: string
  budget: BudgetSegment[]
  savedNote: string
  tools: string[]
  canvasDesc: string
  miniCanvas: string[]
  /** 模拟拼装给模型的实际输入包结构（用于点击「用户输入」节点时直观查看） */
  payloadPreview: {
    staticLawsSummary: string
    catalogMode: 'thin_index' | 'explicit_mount' | 'none'
    catalogText: string
    pulledBook?: { id: string; kb: string; reason: string }
    canvasContext: string
  }
}

/* ============================================================================
   Static Knowledge — Plain Chinese, Zero Jargon
   ============================================================================ */
const THIN_CATALOG_TEXT =
  '可用技法目录（仅书名，需要时才翻开）：\n' +
  '· s1 = 故事与影视剧本\n' +
  '· s2 = 视觉定调与生图制作\n' +
  '· s3 = 导演分镜与表演调度\n' +
  '· s4 = 视频生产与审片修复'

const ROUTING_PRESETS: RoutingPreset[] = [
  {
    id: 'l0-gesture',
    category: 'ops',
    tag: '不调 AI',
    input: '放大一点',
    outcome: '前端本地秒响（0ms）',
  },
  {
    id: 'l1-mech',
    category: 'ops',
    tag: '快模型',
    input: '把 #2 连到 #4，时长改 8 秒，换视频模型',
    outcome: '快模型静默改画布，不打扰导演脑',
  },
  {
    id: 'l2-light',
    category: 'director',
    tag: '常态创作',
    input: '帮我想一个雨夜赛博朋克短片的分镜开头',
    outcome: '强模型直接出草案，不翻重型手册',
  },
  {
    id: 'skill-s1',
    category: 'skill',
    tag: '翻 s1 剧本',
    input: '帮我打磨这个悬疑故事，并扩写成三场可拍分场剧本',
    outcome: '临时翻开 s1（1.4KB）建故事/剧本展板',
  },
  {
    id: 'skill-s2',
    category: 'skill',
    tag: '翻 s2 生图',
    input: '先定全片冷峻胶片基调，给主角出多视角定妆卡和第 1 镜首帧图',
    outcome: '临时翻开 s2（1.4KB）铺定妆与首帧卡',
  },
  {
    id: 'skill-s3',
    category: 'skill',
    tag: '翻 s3 分镜',
    input: '按专业导演标准细化这场对峙戏的站位、机位和表演',
    outcome: '翻开 s3 + 表演章节，补俯视站位图',
  },
  {
    id: 'skill-s4',
    category: 'skill',
    tag: '翻 s4 视频',
    input: '把这 4 镜分镜转成连好参考图的视频生产卡',
    outcome: '翻开 s4（1.6KB）自动连线出纯净视频卡',
  },
  {
    id: 'skill-action',
    category: 'skill',
    tag: '翻动作专项',
    input: '#4 这段是近身打斗戏，动作和运镜写炸裂点',
    outcome: '只翻 s4/action（0.6KB）原地强化 #4',
  },
  {
    id: 'skill-repair',
    category: 'skill',
    tag: '翻审片修复',
    input: '#5 出片脸飘了、人物像站桩，帮我修一下',
    outcome: '翻 s4/repair（0.8KB）+ 同屏对比旧版',
  },
  {
    id: 'explicit-mount',
    category: 'skill',
    tag: '强制指定',
    input: '按我刚指定的技法，把这场对峙戏排出来',
    outcome: '跳过快模型，0ms 直进导演脑',
    forceMount: 's3',
  },
]

const CORE_5_LAWS = [
  '1. 先吃透表达意图再落设计，动笔前后自查物理、情绪与情节逻辑，不与用户本意相悖。',
  '2. 以正向物理事实锁定机位与情绪，正文只写可见可听的画面变化。',
  '3. 设定图、首尾帧与关键帧保持画面干净克制与高对比明晰光影，复杂镜头优先以关键帧或场景分镜承接视频生成。',
  '4. 模型单次注意力有限，视频卡聚焦单一核心事件并独立自包含；相邻镜头保持景别递进与情绪连贯流动。',
  '5. 节点提示词绝对纯净，对白嵌进动作时序，严禁混入推理注释、否定词清单或手工占位壳。',
]

const EXCLUDED_ITEMS = [
  '102KB 百科式万能手册（体量过重且稀释模型注意力）',
  '写死的电影片单（如 s3/cases）与硬编码参考片/固定色号',
  '特定模型旧版本临时补丁（如 s4/25-physics、敏感词特例表）',
  '网页手工复制壳（使用方式 / 导演推理 / @Image）与否定词清单',
]

const L0_RULES = [
  { group: '确认闸门', pattern: '确认 / 执行 / 取消' },
  { group: '视口控制', pattern: '放大 / 缩小 / 100% / 全览' },
  { group: '媒体播控', pattern: '播放 / 暂停 / 停止' },
  { group: '编辑手势', pattern: '撤销 / 重做 / 标记入出点' },
  { group: '快速点选', pattern: '选第一个 ~ 第五个' },
]

const STAGE_LABEL: Record<string, string> = {
  fast_ops: '快模型 (L1)',
  handoff_director: '转交导演 (L2)',
  direct_director: '直连导演 (L2)',
  fallback: '备轨兜底',
  repair: '异常纠偏',
}

/* ============================================================================
   World Coordinate Geometry — Logical 1220 x 458 Canvas
   ============================================================================ */
const WORLD_W = 1220
const WORLD_H = 458

const NODES_RECT = {
  input: { x: 16, y: 112, w: 184, h: 98 },
  l0: { x: 256, y: 112, w: 184, h: 98 },
  l1: { x: 496, y: 112, w: 204, h: 98 },
  l2: { x: 756, y: 112, w: 214, h: 98 },
  l2_out: { x: 1026, y: 112, w: 178, h: 98 },
  l0_out: { x: 256, y: 294, w: 184, h: 80 },
  l1_out: { x: 496, y: 294, w: 204, h: 80 },
  shelf: { x: 756, y: 282, w: 448, h: 160 },
  guard: { x: 16, y: 290, w: 184, h: 68 },
  memory: { x: 16, y: 372, w: 184, h: 68 },
}

const WIRES: Array<{ id: string; d: string; label?: { x: number; y: number; text: string }; dashed?: boolean }> = [
  { id: 'in-l0', d: 'M 200 161 C 224 161, 232 161, 256 161' },
  { id: 'l0-l1', d: 'M 440 161 C 464 161, 472 161, 496 161', label: { x: 468, y: 147, text: '放行' } },
  { id: 'l1-l2', d: 'M 700 161 C 724 161, 732 161, 756 161', label: { x: 728, y: 147, text: '转交' } },
  { id: 'l2-out', d: 'M 970 161 C 994 161, 1002 161, 1026 161' },
  { id: 'l0-out', d: 'M 348 210 C 348 248, 348 256, 348 294', label: { x: 360, y: 254, text: '命中' } },
  { id: 'l1-out', d: 'M 598 210 C 598 248, 598 256, 598 294', label: { x: 610, y: 254, text: '直接执行' } },
  { id: 'l2-skill', d: 'M 863 210 C 863 242, 863 250, 863 282' },
  {
    id: 'in-l2-bypass',
    d: 'M 108 112 C 168 18, 792 18, 863 112',
    dashed: true,
    label: { x: 486, y: 30, text: '已指定技法 · 0ms 跳过快模型直进导演脑' },
  },
  {
    id: 'l2-guard',
    d: 'M 756 186 C 726 186, 728 398, 692 398 L 246 398 C 222 398, 222 324, 200 324',
    dashed: true,
    label: { x: 468, y: 391, text: 'AI 异常 / 空回复时兜底' },
  },
  {
    id: 'mem-l2',
    d: 'M 200 406 C 224 406, 224 434, 252 434 L 698 434 C 736 434, 734 198, 756 198',
    dashed: true,
  },
]

/* ============================================================================
   Helpers
   ============================================================================ */
function copyToClipboard(text: string): Promise<boolean> {
  if (!text) return Promise.resolve(false)
  if (navigator.clipboard && window.isSecureContext) {
    return navigator.clipboard.writeText(text).then(() => true).catch(() => fallbackCopy(text))
  }
  return Promise.resolve(fallbackCopy(text))
}

function fallbackCopy(text: string): boolean {
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.style.position = 'fixed'
    ta.style.left = '-9999px'
    document.body.appendChild(ta)
    ta.focus()
    ta.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(ta)
    return ok
  } catch {
    return false
  }
}

function formatTime(ts: number): string {
  try {
    const d = new Date(ts)
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`
  } catch {
    return ''
  }
}

function formatMessageText(msg: DebugMessage): string {
  const parts: string[] = []
  if (typeof msg.content === 'string') {
    if (msg.content.trim()) parts.push(msg.content)
  } else if (msg.content != null) {
    parts.push(JSON.stringify(msg.content, null, 2))
  }
  if (msg.tool_calls) {
    parts.push(`[tool_calls]\n${JSON.stringify(msg.tool_calls, null, 2)}`)
  }
  return parts.join('\n\n') || '(empty)'
}

interface ParsedToolCall {
  name: string
  args: Record<string, unknown> | string
}

function extractToolCallsFromPass(pass: DebugPassRecord | null): ParsedToolCall[] {
  if (!pass) return []
  const out: ParsedToolCall[] = []
  for (const m of pass.messages || []) {
    if (m.role === 'assistant' && Array.isArray(m.tool_calls)) {
      for (const tc of m.tool_calls as Array<{ function?: { name?: string; arguments?: string } }>) {
        const fn = tc?.function
        if (!fn?.name) continue
        let parsed: Record<string, unknown> | string = fn.arguments || ''
        if (typeof fn.arguments === 'string' && fn.arguments.trim()) {
          try {
            parsed = JSON.parse(fn.arguments)
          } catch {
            parsed = fn.arguments
          }
        }
        out.push({ name: fn.name, args: parsed })
      }
    }
  }
  if (out.length === 0 && pass.emittedToolNames?.length) {
    for (const name of pass.emittedToolNames) {
      out.push({ name, args: '(流式触发，详细参数见 Raw JSON)' })
    }
  }
  return out
}

function summarizeCanvasDigest(digest: unknown): string {
  if (!digest) return '当前画布为空（无选中卡片）'
  if (typeof digest === 'string') {
    return digest.length > 90 ? `${digest.slice(0, 90)}…` : digest
  }
  if (typeof digest === 'object') {
    const obj = digest as Record<string, unknown>
    const nodes = Array.isArray(obj.nodes) ? obj.nodes.length : undefined
    const selected = Array.isArray(obj.selectedIds)
      ? obj.selectedIds.join(', ')
      : typeof obj.selectedNodeId === 'string'
        ? obj.selectedNodeId
        : undefined
    const parts: string[] = []
    if (nodes !== undefined) parts.push(`画布共 ${nodes} 张卡片`)
    if (selected) parts.push(`当前选中 ${selected}`)
    if (parts.length > 0) return parts.join(' · ')
    return `包含画布字段：${Object.keys(obj).slice(0, 4).join(', ')}`
  }
  return String(digest)
}

/* ============================================================================
   Local Heuristic Evaluator — Distinguishes PRIMARY vs PASS-THROUGH clearly!
   ============================================================================ */
function evaluateSandboxSignal(
  rawText: string,
  mounted: MountedSkill,
  topology: DebugTopology | null,
): EvaluatedSignal {
  const t = (rawText || '').trim()
  const lower = t.toLowerCase()
  const fastModel = topology?.defaultFastModel || 'qwen4-35b-a3b'
  const deepModel = topology?.deepModel || 'qwen4-max'

  // 1. L0 Local Gesture
  if (/^(放大|缩小|100%|全览|播放|暂停|停止|撤销|重做|确认|执行|取消|选第[一二三四五1-5])/.test(t)) {
    return {
      primaryNodes: new Set(['input', 'l0', 'l0_out']),
      passNodes: new Set(),
      nodeBadges: { l0: '直接拦截', l0_out: '瞬间生效' },
      activeWires: new Set(['in-l0', 'l0-out']),
      dangerNodes: new Set(),
      dangerWires: new Set(),
      bypassActive: false,
      skillEdgeLabel: '不翻书',
      headlineSummary: '前端本地直接执行，不发网络、不调 AI、0 费用',
      routeSteps: [
        { step: '1', title: '收到手势词', detail: `「${t}」命中本地快捷词表` },
        { step: '2', title: '前端直接拦截', detail: 'flowL0.ts 瞬间响应（<10ms），不联网' },
        { step: '3', title: '无需 AI 与技法', detail: '不走 L1/L2，不加载任何技法手册' },
        { step: '4', title: '画布立刻变化', detail: '视口缩放 / 播控 / 撤销瞬间完成' },
      ],
      modelLabel: '不调用大模型（本地规则）',
      skillDecision: '不需要技法',
      budget: [{ label: '本地词表', kb: 0.1, tone: 'cached' }],
      savedNote: '确定性手势严禁进大模型，省掉全部延迟与费用',
      tools: ['本地直接执行（0 LLM / 0 Token）'],
      canvasDesc: '视口缩放 / 播控 / 撤销瞬间生效，无等待、无多余字幕。',
      miniCanvas: ['画布视口 / 播控状态即时生效', '字幕：静默（不废话）'],
      payloadPreview: {
        staticLawsSummary: '本轮未请求服务器，不发送系统提示词',
        catalogMode: 'none',
        catalogText: '本地直接完成，不需要发给 AI',
        canvasContext: '仅读取浏览器当前视口/播控状态',
      },
    }
  }

  // 2. Explicit Skill Mount -> 0ms Bypass L1 straight to L2 Deep
  if (mounted !== 'none') {
    const sk = SKILL_BLUEPRINTS[mounted]
    return {
      primaryNodes: new Set(['input', 'l2', 'l2_out', mounted]),
      passNodes: new Set(),
      nodeBadges: { l2: '主执行', [mounted]: '已指定正文', l2_out: '专业落卡' },
      activeWires: new Set(['in-l2-bypass', 'l2-skill', 'l2-out']),
      dangerNodes: new Set(),
      dangerWires: new Set(),
      bypassActive: true,
      activeSkill: mounted,
      skillEdgeLabel: `直接附带 ${mounted}`,
      headlineSummary: `你已提前指定「${sk.shortName}」→ 跳过快模型，0ms 直进强模型导演`,
      routeSteps: [
        { step: '1', title: '检测到已指定技法', detail: `你手动启用了 ${mounted}（${sk.name}）` },
        { step: '2', title: '跳过快模型 L1', detail: '不用再猜意图，0ms 直连强模型导演（L2）' },
        { step: '3', title: '免去翻书步骤', detail: `后端直接把 ${mounted} 正文（${sk.budget}）贴进输入` },
        { step: '4', title: '直接按专业标准落卡', detail: sk.canvasOutput },
      ],
      modelLabel: `强模型导演 · ${deepModel}`,
      skillDecision: `已直接附带 ${mounted} 正文（${sk.budget}）`,
      budget: [
        { label: '常驻基本功 (缓存)', kb: 1.0, tone: 'cached' },
        { label: `直接附带 ${mounted} 正文`, kb: sk.budgetKb, tone: 'pull' },
      ],
      savedNote: '老手主动指定技法时，跳过快模型与首次翻书，一步到位',
      tools: ['一步到位 → 直接按指定技法改写 / 落卡'],
      canvasDesc: `直接按「${sk.name}」专业标准产出画布卡片。`,
      miniCanvas: [`已启用技法：${mounted} · ${sk.name}`, sk.canvasOutput, '字幕：简短确认（≤20字）'],
      payloadPreview: {
        staticLawsSummary: 'director.txt（~1KB · 含 5 条通用基本功，服务端永久缓存）',
        catalogMode: 'explicit_mount',
        catalogText: `[已指定技法：${mounted} · ${sk.name}]\n后端直接把该技法 ${sk.budget} 完整正文附在用户输入后面，无需模型再临时翻书。`,
        canvasContext: '当前画布卡片摘要 + 选中节点',
      },
    }
  }

  // 3. L1 Mechanical Ops
  if (
    /(连到|断开|删除|删掉|时长|换模型|换视频模型|换成|改成\s*\d+秒|移动|对齐|改参)/.test(t) &&
    !/(打斗|分镜|故事|剧本|定妆|四宫格|九宫格|首帧|静帧|修一下|脸飘|站桩|运镜|机位|表演)/.test(t)
  ) {
    return {
      primaryNodes: new Set(['input', 'l1', 'l1_out']),
      passNodes: new Set(['l0']),
      nodeBadges: { l0: '放行', l1: '主执行', l1_out: '静默改完' },
      activeWires: new Set(['in-l0', 'l0-l1', 'l1-out']),
      dangerNodes: new Set(),
      dangerWires: new Set(),
      bypassActive: false,
      skillEdgeLabel: '不翻书',
      headlineSummary: '纯画布机械操作 → 快模型单步秒改，不打扰导演脑、不加载技法',
      routeSteps: [
        { step: '1', title: 'L0 未命中放行', detail: '不是纯缩放/播控，需要理解“#2 连到 #4”' },
        { step: '2', title: '快模型 L1 直接接管', detail: `${fastModel} 极速识别为连线与改参` },
        { step: '3', title: '无需导演与技法', detail: '纯机械操作不转交 L2，不看任何导演手册' },
        { step: '4', title: '静默更新画布', detail: '连好 #2→#4 并更新时长与模型参数' },
      ],
      modelLabel: `快模型 · ${fastModel}`,
      skillDecision: '不加载任何技法',
      budget: [
        { label: '快模型规则 (缓存)', kb: 0.7, tone: 'cached' },
        { label: '画布卡片清单', kb: 0.4, tone: 'index' },
      ],
      savedNote: '快模型单步闭环，延迟低、成本仅约导演脑的 1/15',
      tools: ['canvas_rewire_input(#2 → #4)', 'canvas_update_node(#4, duration=8s)'],
      canvasDesc: '静默完成节点连线与参数切换，画布立刻更新。',
      miniCanvas: ['#2 输出口 → #4 输入口', '#4 参数改为 8 秒并切换模型', '字幕：已连好并改为 8 秒'],
      payloadPreview: {
        staticLawsSummary: 'fast_ops.txt（~0.7KB · 快模型轻量操作规则，永久缓存）',
        catalogMode: 'none',
        catalogText: '快模型只负责改画布参数，不附带导演技法目录',
        canvasContext: '画布精简节点清单（#1 ~ #6 的类型与连接关系）',
      },
    }
  }

  // Helper to construct L2 + optional Skill Pull scenarios cleanly
  const buildDirectorCase = (cfg: {
    skill?: 's1' | 's2' | 's3' | 's4'
    sub?: string
    subKb?: number
    subLabel?: string
    edgeLabel: string
    headline: string
    step3Title: string
    step3Detail: string
    step4Detail: string
    tools: string[]
    canvasDesc: string
    miniCanvas: string[]
    savedNote: string
    budget: BudgetSegment[]
    pullReason?: string
  }): EvaluatedSignal => {
    const primary = new Set<CanvasNodeId>(['input', 'l2', 'l2_out'])
    const wires = new Set(['in-l0', 'l0-l1', 'l1-l2', 'l2-out'])
    const badges: Partial<Record<CanvasNodeId, string>> = {
      l0: '放行',
      l1: '转交导演',
      l2: '主执行',
      l2_out: '落画布',
    }
    if (cfg.skill) {
      primary.add(cfg.skill)
      wires.add('l2-skill')
      badges[cfg.skill] = cfg.sub ? `翻开 ${cfg.sub}` : `翻开 ${cfg.skill}`
    }
    return {
      primaryNodes: primary,
      passNodes: new Set(['l0', 'l1']),
      nodeBadges: badges,
      activeWires: wires,
      dangerNodes: new Set(),
      dangerWires: new Set(),
      bypassActive: false,
      activeSkill: cfg.skill,
      activeSkillSub: cfg.sub,
      skillEdgeLabel: cfg.edgeLabel,
      headlineSummary: cfg.headline,
      routeSteps: [
        { step: '1', title: 'L0/L1 识别为创作任务', detail: '不是机械改参 → 快模型立即转交给强模型导演（L2）' },
        { step: '2', title: '先带极轻输入进导演脑', detail: '只带 1KB 常驻基本功 + 60 字技法目录（极快极省）' },
        { step: '3', title: cfg.step3Title, detail: cfg.step3Detail },
        { step: '4', title: '写入画布并简短回复', detail: cfg.step4Detail },
      ],
      modelLabel: `强模型导演 · ${deepModel}`,
      skillDecision: cfg.skill
        ? `先看 60 字目录 → 临时翻开 ${cfg.sub || cfg.skill}（${cfg.subKb ? `${cfg.subKb}KB` : SKILL_BLUEPRINTS[cfg.skill].budget}）`
        : '扫完 60 字目录觉得用不上 → 不翻书（只靠 5 条基本功）',
      budget: cfg.budget,
      savedNote: cfg.savedNote,
      tools: cfg.tools,
      canvasDesc: cfg.canvasDesc,
      miniCanvas: cfg.miniCanvas,
      payloadPreview: {
        staticLawsSummary: 'director.txt（~1KB · 含 5 条通用基本功，永久命中服务端缓存）',
        catalogMode: 'thin_index',
        catalogText: THIN_CATALOG_TEXT,
        pulledBook: cfg.skill
          ? {
              id: cfg.sub || cfg.skill,
              kb: cfg.subKb ? `${cfg.subKb}KB` : SKILL_BLUEPRINTS[cfg.skill].budget,
              reason: cfg.pullReason || `导演脑读完你的话，决定临时调用只读工具翻开 ${cfg.sub || cfg.skill}，其余 10 万字完全不读。`,
            }
          : undefined,
        canvasContext: '当前画布卡片摘要 + 选中节点',
      },
    }
  }

  // 4. Action Dynamics sub-ref
  if (/(打斗|武打|动作戏|对打|搏击|炸裂|追逐)/.test(t)) {
    return buildDirectorCase({
      skill: 's4',
      sub: 's4/action',
      subKb: 0.6,
      edgeLabel: '翻开 s4/action',
      headline: '强模型导演接管 → 只翻「动作动力学 (0.6KB)」→ 原地强化 #4',
      step3Title: '临时翻开动作动力学章节',
      step3Detail: '导演脑调用工具只拉取 s4/action（0.6KB），其余技法完全不进上下文',
      step4Detail: '原地升级 #4 的连贯攻防流动、低机位压迫感与撞击顿挫',
      tools: ['1. 翻书：canvas_inspect_nodes(["s4/action"])', '2. 改卡：canvas_update_node(#4)'],
      canvasDesc: '原地强化 #4 的动作连贯性、物理碰撞反馈与运镜压迫感。',
      miniCanvas: ['注入攻防末态衔接 + 命中震颤顿挫', '原地更新视频卡 #4', '字幕：已强化 #4 动作张力'],
      savedNote: '仅拉取 0.6KB 动作专项，零冗余污染日常文戏',
      budget: [
        { label: '常驻基本功 (缓存)', kb: 1.0, tone: 'cached' },
        { label: '60字目录', kb: 0.1, tone: 'index' },
        { label: '临时翻开 s4/action', kb: 0.6, tone: 'pull' },
      ],
      pullReason: '识别到高强度动作戏诉求，仅翻开 0.6KB《动作动力学》，保持上下文极致轻盈。',
    })
  }

  // 5. Repair sub-ref
  if (/(脸飘|站桩|崩了|修一下|修复|重做|穿帮|僵硬|迭代|审片)/.test(t)) {
    return buildDirectorCase({
      skill: 's4',
      sub: 's4/repair',
      subKb: 0.8,
      edgeLabel: '翻开 s4/repair',
      headline: '强模型导演接管 → 翻开「审片修复 (0.8KB)」→ 保留旧版同屏对比修复',
      step3Title: '识图定根因 + 翻开审片修复',
      step3Detail: '查 s4/repair 根因对症表，每次只改 1~2 个变量，不推倒重写',
      step4Detail: '开启同屏旧版对比，补强外观锚点与动作微动',
      tools: [
        '1. 识图诊断：toolbox_analyze_image_style(#5)',
        '2. 翻书：canvas_inspect_nodes(["s4/repair"])',
        '3. 对比修卡：canvas_update_node(#5, keep_old_compare=true)',
      ],
      canvasDesc: '保留 #5 旧版做同屏对照，精准修复脸飘与站桩根因。',
      miniCanvas: ['定位根因：外观锚点不足 + 缺动作动词', '画布开启同屏对比：#5-旧 vs #5-新', '字幕：已锁特征并补动作，同屏对比看看'],
      savedNote: '单变量精准修片配同屏对比，避免盲目整段重写抽卡',
      budget: [
        { label: '常驻基本功 (缓存)', kb: 1.0, tone: 'cached' },
        { label: '60字目录', kb: 0.1, tone: 'index' },
        { label: '临时翻开 s4/repair', kb: 0.8, tone: 'pull' },
      ],
    })
  }

  // 6. s1 Story & Script
  if (/(八段|从零|打磨.*故事|剧本|分场|硬核故事|故事逻辑|改稿)/.test(t)) {
    return buildDirectorCase({
      skill: 's1',
      edgeLabel: '翻开 s1 剧本',
      headline: '强模型导演接管 → 翻开「s1 故事与影视剧本 (1.4KB)」→ 画布落故事/剧本展板',
      step3Title: '翻开 s1 故事与影视剧本',
      step3Detail: '同时覆盖故事因果检验与可拍分场剧本写法（1.4KB）',
      step4Detail: '在画布维护故事卡或分场剧本展板，只写可见可听与潜台词对白',
      tools: ['1. 翻书：canvas_inspect_nodes(["s1"])', '2. 建展板：canvas_create_tool_node(剧本展板)', '3. 推进：flow_clarify(单题)'],
      canvasDesc: '画布原地维护故事卡与可拍分场剧本，杜绝小说式心理独白。',
      miniCanvas: ['分场剧本展板（地点 / 人物 / 动作 / 转折）', '字幕推进：第 2 场冲突力度够吗？(≤20字)'],
      savedNote: '故事构思与分场剧本合一，不拆碎不打架，按需翻阅仅 1.4KB',
      budget: [
        { label: '常驻基本功 (缓存)', kb: 1.0, tone: 'cached' },
        { label: '60字目录', kb: 0.1, tone: 'index' },
        { label: '临时翻开 s1 剧本', kb: 1.4, tone: 'pull' },
      ],
    })
  }

  // 7. s2 Visual Direction, Ref Art & Keyframe Image
  if (/(四宫格|九宫格|定妆|三视图|角色设定|场景设定|定调|基调|首帧|静帧|海报)/.test(t)) {
    return buildDirectorCase({
      skill: 's2',
      edgeLabel: '翻开 s2 生图',
      headline: '强模型导演接管 → 翻开「s2 视觉定调与生图制作 (1.4KB)」→ 铺设定卡与首帧卡',
      step3Title: '翻开 s2 视觉定调与生图规范',
      step3Detail: '先统全片光色基调，再按需出多视角设定卡或电影级首帧图（1.4KB）',
      step4Detail: '为角色、场景与首帧分别建好纯净正向生图节点',
      tools: ['1. 翻书：canvas_inspect_nodes(["s2"])', '2. 寻灵感(可选)：canvas_inspiration_board', '3. 落图卡：canvas_create_tool_node(image.generate × N)'],
      canvasDesc: '统一全片美术基调，产出高一致性的多视角设定卡与首帧图。',
      miniCanvas: ['美学基调对齐 + 多视角角色定妆卡', '第 1 镜电影级首帧图（预留运动起势余量）', '字幕：定妆与首帧卡已铺好，确认后开画'],
      savedNote: '定调、设定卡与首帧生图三合一，零硬编码色号与否定词清单',
      budget: [
        { label: '常驻基本功 (缓存)', kb: 1.0, tone: 'cached' },
        { label: '60字目录', kb: 0.1, tone: 'index' },
        { label: '临时翻开 s2 生图', kb: 1.6, tone: 'pull' },
      ],
    })
  }

  // 8. s3 Directing & Acting
  if (/(导演标准|机位|站位|表演|调度|俯视|演技|对峙)/.test(lower)) {
    const needActing = /(表演|演技|表情|情绪|对峙)/.test(t)
    return buildDirectorCase({
      skill: 's3',
      sub: needActing ? 's3/acting' : undefined,
      subKb: needActing ? 2.7 : 1.8,
      edgeLabel: needActing ? '翻开 s3 + 表演' : '翻开 s3 分镜',
      headline: '强模型导演接管 → 翻开「s3 导演分镜与表演调度」→ 补俯视站位图与调度表',
      step3Title: needActing ? '翻开 s3 主干 + 表演子章节' : '翻开 s3 导演分镜主干',
      step3Detail: '读入俯视空间演算、三层画面、景别递进与表演目标调度',
      step4Detail: '在分镜展板顶部补简版俯视站位图，并逐镜细化光位与眼神任务',
      tools: [
        needActing ? '1. 翻书：canvas_inspect_nodes(["s3", "s3/acting"])' : '1. 翻书：canvas_inspect_nodes(["s3"])',
        '2. 细化展板：canvas_update_node(分镜展板)',
      ],
      canvasDesc: '展板顶部补俯视站位图 + 逐镜视听、光位与表演调度。',
      miniCanvas: ['顶部俯视站位图（空间轴线与机位）', '精细分镜表（三层画面 + 光位 + 眼神任务）', '字幕：已补齐站位图与表演调度'],
      savedNote: '砍掉写死片单与冗余补丁，仅 1.8KB 主干 + 按需 0.9KB 表演章节',
      budget: [
        { label: '常驻基本功 (缓存)', kb: 1.0, tone: 'cached' },
        { label: '60字目录', kb: 0.1, tone: 'index' },
        { label: needActing ? '翻开 s3 + acting' : '翻开 s3 分镜', kb: needActing ? 2.8 : 1.9, tone: 'pull' },
      ],
    })
  }

  // 9. s4 Universal Video Production
  if (/(视频卡|生产卡|转成视频|生成视频|参考图连线|即梦|seedance|kling|veo)/.test(lower)) {
    return buildDirectorCase({
      skill: 's4',
      edgeLabel: '翻开 s4 视频',
      headline: '强模型导演接管 → 翻开「s4 视频生产与审片修复 (1.6KB)」→ 自动连线建视频卡',
      step3Title: '翻开 s4 通用视频生产规范',
      step3Detail: '读入正向物理锁机位、参考图光色主权与声画时序规范（1.6KB）',
      step4Detail: '在画布创建 4 张视频生产卡并自动连好角色/场景参考图',
      tools: ['1. 翻书：canvas_inspect_nodes(["s4"])', '2. 建视频卡：canvas_create_tool_node(video.generate × 4 + 连线)'],
      canvasDesc: '4 张独立视频卡自动连好参考图，跨模型通用、提示词绝对纯净。',
      miniCanvas: ['视频卡 × 4（已自动连线角色与场景参考）', '纯净正向画面描述（零注释 / 零否定壳）', '字幕：4 张视频生产卡已就位'],
      savedNote: '剥离特定模型旧版补丁，跨全平台视频模型通用，体量压缩一半',
      budget: [
        { label: '常驻基本功 (缓存)', kb: 1.0, tone: 'cached' },
        { label: '60字目录', kb: 0.1, tone: 'index' },
        { label: '临时翻开 s4 视频', kb: 1.7, tone: 'pull' },
      ],
    })
  }

  // 10. Default L2 Light Creative (No Skill Pull)
  return buildDirectorCase({
    edgeLabel: '无需翻书',
    headline: '常态创意构思 → 强模型导演直接出草案（只用 5 条基本功，不翻厚手册）',
    step3Title: '扫一眼目录，决定不翻书',
    step3Detail: '这是常规灵感发散，靠常驻 1KB 基本功已足够稳，省掉额外翻书延迟',
    step4Detail: '画布直接落 1 张清爽的 4 镜草案展板，顺手即可微调',
    tools: ['1. 落展板：canvas_create_tool_node(分镜草案)', '2. 简短互动：flow_clarify(≤20字)'],
    canvasDesc: '最小必要交付：1 句导语 + 4~5 列紧凑分镜草案，极速响应。',
    miniCanvas: ['轻分镜展板（4 镜雨夜开场草案）', '字幕：先铺 4 镜草案，要细化机位吗？'],
    savedNote: '日常构思 0 技法负担，100% 命中常驻缓存，又快又干净',
    budget: [
      { label: '常驻基本功 (缓存)', kb: 1.0, tone: 'cached' },
      { label: '60字目录', kb: 0.1, tone: 'index' },
    ],
  })
}

/* ============================================================================
   Live Snapshot -> Signal Graph Evaluator
   ============================================================================ */
function evaluateLiveSnapshot(snap: DebugSnapshot | null): {
  primaryNodes: Set<CanvasNodeId>
  passNodes: Set<CanvasNodeId>
  nodeBadges: Partial<Record<CanvasNodeId, string>>
  activeWires: Set<string>
  dangerNodes: Set<CanvasNodeId>
  dangerWires: Set<string>
  bypassActive: boolean
  activeSkill?: 's1' | 's2' | 's3' | 's4'
  skillEdgeLabel: string
  l1Ms?: number
  l2Ms?: number
  guardMs?: number
} {
  const empty = {
    primaryNodes: new Set<CanvasNodeId>(),
    passNodes: new Set<CanvasNodeId>(),
    nodeBadges: {},
    activeWires: new Set<string>(),
    dangerNodes: new Set<CanvasNodeId>(),
    dangerWires: new Set<string>(),
    bypassActive: false,
    skillEdgeLabel: '未翻书',
  }
  if (!snap) return empty

  const primaryNodes = new Set<CanvasNodeId>(['input'])
  const passNodes = new Set<CanvasNodeId>()
  const nodeBadges: Partial<Record<CanvasNodeId, string>> = {}
  const activeWires = new Set<string>()
  const dangerNodes = new Set<CanvasNodeId>()
  const dangerWires = new Set<string>()
  let bypassActive = false
  let l1Ms: number | undefined
  let l2Ms: number | undefined
  let guardMs: number | undefined

  const stages = snap.passes.map((p) => p.stage)
  const hasFast = stages.includes('fast_ops')
  const hasDirector = stages.includes('handoff_director') || stages.includes('direct_director')
  const hasDirectDirector = stages.includes('direct_director') && !hasFast
  const hasRepair = Boolean(snap.repaired) || stages.includes('repair') || stages.includes('fallback')
  const hasError = snap.status === 'error' || snap.passes.some((p) => Boolean(p.errorMsg))

  for (const p of snap.passes) {
    if (p.stage === 'fast_ops') l1Ms = p.llmTotalMs
    if (p.stage === 'handoff_director' || p.stage === 'direct_director') l2Ms = p.llmTotalMs
    if (p.stage === 'repair' || p.stage === 'fallback') guardMs = p.llmTotalMs
  }

  if (hasDirectDirector) {
    bypassActive = true
    primaryNodes.add('l2')
    primaryNodes.add('l2_out')
    nodeBadges.l2 = '直连主执行'
    nodeBadges.l2_out = '已完成'
    activeWires.add('in-l2-bypass')
    activeWires.add('l2-out')
  } else if (hasFast && !hasDirector) {
    passNodes.add('l0')
    primaryNodes.add('l1')
    primaryNodes.add('l1_out')
    nodeBadges.l0 = '放行'
    nodeBadges.l1 = '主执行'
    nodeBadges.l1_out = '已完成'
    activeWires.add('in-l0')
    activeWires.add('l0-l1')
    activeWires.add('l1-out')
  } else if (hasFast && hasDirector) {
    passNodes.add('l0')
    passNodes.add('l1')
    primaryNodes.add('l2')
    primaryNodes.add('l2_out')
    nodeBadges.l0 = '放行'
    nodeBadges.l1 = '转交'
    nodeBadges.l2 = '主执行'
    nodeBadges.l2_out = '已完成'
    activeWires.add('in-l0')
    activeWires.add('l0-l1')
    activeWires.add('l1-l2')
    activeWires.add('l2-out')
  } else if (hasDirector) {
    bypassActive = true
    primaryNodes.add('l2')
    primaryNodes.add('l2_out')
    nodeBadges.l2 = '主执行'
    nodeBadges.l2_out = '已完成'
    activeWires.add('in-l2-bypass')
    activeWires.add('l2-out')
  }

  if (hasRepair || hasError) {
    primaryNodes.add('guard')
    dangerNodes.add('guard')
    dangerWires.add('l2-guard')
    activeWires.add('l2-guard')
    nodeBadges.guard = hasRepair ? '触发兜底' : '上游报错'
  }

  if (snap.sessionMemory && snap.sessionMemory.trim().length > 0) {
    passNodes.add('memory')
    activeWires.add('mem-l2')
    nodeBadges.memory = '已附带'
  }

  let activeSkill: 's1' | 's2' | 's3' | 's4' | undefined
  let skillEdgeLabel = '未翻书'
  const pulledSkills: string[] = []
  for (const p of snap.passes) {
    for (const m of p.messages || []) {
      const txt = formatMessageText(m)
      const matches = txt.match(/\b(s[1-4](?:\/(?:acting|action|repair))?)\b/gi)
      if (matches && (m.role === 'tool' || (m.role === 'assistant' && Boolean(m.tool_calls)))) {
        for (const hit of matches) {
          const norm = hit.toLowerCase()
          if (!pulledSkills.includes(norm)) pulledSkills.push(norm)
        }
      }
    }
  }
  if (pulledSkills.length > 0) {
    for (const sid of pulledSkills) {
      const base = sid.split('/')[0] as 's1' | 's2' | 's3' | 's4'
      activeSkill = base
      primaryNodes.add(base)
      activeWires.add('l2-skill')
      nodeBadges[base] = `实况翻开 ${sid}`
    }
    skillEdgeLabel = `实况翻开 ${pulledSkills.join('、')}`
  }

  const pers = snap.personalizationBlock || ''
  if (pers.includes('[激活导演技法]')) {
    skillEdgeLabel = '已激活技法'
    if (/剧作|剧本|八段|s1/i.test(pers)) activeSkill = 's1'
    else if (/定妆|生图|四宫格|九宫格|s2/i.test(pers)) activeSkill = 's2'
    else if (/分镜|调度|s3/i.test(pers)) activeSkill = 's3'
    else if (/视频|审片|修片|s4/i.test(pers)) activeSkill = 's4'
    if (activeSkill) {
      primaryNodes.add(activeSkill)
      activeWires.add('l2-skill')
      nodeBadges[activeSkill] = '已激活'
    }
  }

  return {
    primaryNodes,
    passNodes,
    nodeBadges,
    activeWires,
    dangerNodes,
    dangerWires,
    bypassActive,
    activeSkill,
    skillEdgeLabel,
    l1Ms,
    l2Ms,
    guardMs,
  }
}

/* ============================================================================
   Reusable Mini Copy Button
   ============================================================================ */
function CopyButton({ text, label = '复制' }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false)
  const onCopy = (e: React.MouseEvent) => {
    e.stopPropagation()
    void copyToClipboard(text).then((ok) => {
      if (!ok) return
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1200)
    })
  }
  return (
    <button type="button" className="fdbg-mini-btn" onClick={onCopy}>
      {copied ? <Check size={12} /> : <Copy size={12} />}
      <span>{copied ? '已复制' : label}</span>
    </button>
  )
}

/* ============================================================================
   Main Component — Sculptural Monochrome Spatial Canvas Console
   ============================================================================ */
export default function FlowDebugPage() {
  const [mode, setMode] = useState<ConsoleMode>('sandbox')
  const [liveAuto, setLiveAuto] = useState(true)
  const [topology, setTopology] = useState<DebugTopology | null>(null)
  const [snapshots, setSnapshots] = useState<DebugSnapshot[]>([])
  const [selectedSnapId, setSelectedSnapId] = useState<string | null>(null)
  const [selectedPassIdx, setSelectedPassIdx] = useState(0)
  const [errorText, setErrorText] = useState<string | null>(null)

  // Sandbox Interactive Controls
  const [simInput, setSimInput] = useState(ROUTING_PRESETS[7].input)
  const [mountedSkill, setMountedSkill] = useState<MountedSkill>('none')
  const [presetFilter, setPresetFilter] = useState<BlueprintFilter>('all')

  // Collapsible Floating HUD Docks (Default: Left open + Bottom collapsed to crisp bar so canvas is hero!)
  const [leftOpen, setLeftOpen] = useState(true)
  const [rightOpen, setRightOpen] = useState(false)
  const [bottomOpen, setBottomOpen] = useState(true)
  const [bottomExpanded, setBottomExpanded] = useState(false)

  // Right Inspector & Bottom Tabs
  const [inspectedNode, setInspectedNode] = useState<CanvasNodeId>('input')
  const [rightTab, setRightTab] = useState<RightInspectorTab>('overview')
  const [liveBottomTab, setLiveBottomTab] = useState<LiveBottomTab>('human')

  // Fullscreen Document Reader / Editor Modal (Zoomable & Scrollable)
  const [reader, setReader] = useState<ReaderModalState | null>(null)
  const [readerFontSize, setReaderFontSize] = useState(14)

  // File-Backed Editable Docs (System Prompts + 4 Skills & Sub-Refs) with Debounced Auto-Save
  const [docsWritable, setDocsWritable] = useState(true)
  const [modelCapabilityBlock, setModelCapabilityBlock] = useState('')
  const [docPaths, setDocPaths] = useState<Record<string, string>>({})
  const [promptDocs, setPromptDocs] = useState<Record<string, string>>({
    director: '',
    fastOps: '',
    memoryCompact: '',
    staticLegacy: '',
  })
  const [skillDocs, setSkillDocs] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {}
    for (const key of ['s1', 's2', 's3', 's4'] as const) {
      const sk = SKILL_BLUEPRINTS[key]
      init[sk.handle] = sk.fullContent
      for (const ref of sk.refs) {
        init[ref.id] = ref.content
      }
    }
    return init
  })
  const [saveStates, setSaveStates] = useState<Record<string, DocSaveState>>({})
  const saveTimersRef = useRef<Record<string, number>>({})
  const latestDocValuesRef = useRef<Record<string, string>>({})

  useEffect(() => {
    if (!reader) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setReader(null)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [reader])

  useEffect(() => {
    return () => {
      for (const tid of Object.values(saveTimersRef.current)) {
        window.clearTimeout(tid)
      }
    }
  }, [])

  // Spatial Pan / Zoom Camera State
  const stageRef = useRef<HTMLDivElement | null>(null)
  const [cam, setCam] = useState({ x: 80, y: 110, z: 0.92 })
  const [isPanning, setIsPanning] = useState(false)
  const [camGlide, setCamGlide] = useState(false)
  const camGlideTimerRef = useRef<number | null>(null)
  const panOriginRef = useRef<{ px: number; py: number; cx: number; cy: number } | null>(null)

  const triggerCamGlide = useCallback(() => {
    setCamGlide(true)
    if (camGlideTimerRef.current != null) window.clearTimeout(camGlideTimerRef.current)
    camGlideTimerRef.current = window.setTimeout(() => setCamGlide(false), 320)
  }, [])

  // 解除全局 body { zoom: 1.2 }，确保全屏画布与固定浮层 1:1 物理像素铺满
  useLayoutEffect(() => {
    document.documentElement.dataset.flowCanvas = '1'
    return () => {
      delete document.documentElement.dataset.flowCanvas
    }
  }, [])

  const fetchTopology = useCallback(async () => {
    try {
      const data = await api<DebugTopology>('/api/flow/debug/topology')
      setTopology(data)
      setErrorText(null)
    } catch (e: unknown) {
      setErrorText(e instanceof Error ? e.message : '加载拓扑失败')
    }
  }, [])

  const fetchSnapshots = useCallback(async () => {
    try {
      const data = await api<{ count: number; snapshots: DebugSnapshot[] }>('/api/flow/debug/snapshots?limit=40')
      const list = Array.isArray(data?.snapshots) ? data.snapshots : []
      setSnapshots(list)
      setSelectedSnapId((prev) => {
        if (prev && list.some((s) => s.id === prev)) return prev
        return list[0]?.id ?? null
      })
      setErrorText(null)
    } catch (e: unknown) {
      setErrorText(e instanceof Error ? e.message : '加载快照失败')
    }
  }, [])

  const handleClear = useCallback(async () => {
    try {
      await api('/api/flow/debug/snapshots', { method: 'DELETE' })
      setSnapshots([])
      setSelectedSnapId(null)
    } catch {
      // ignore
    }
  }, [])

  const fetchEditableDocs = useCallback(async () => {
    const applyPayload = (data: EditableDocsResponse) => {
      setDocsWritable(Boolean(data.writable))
      if (typeof data.modelCapabilityBlock === 'string') {
        setModelCapabilityBlock(data.modelCapabilityBlock)
      }
      if (data.prompts) {
        setPromptDocs((prev) => ({ ...prev, ...data.prompts }))
      }
      if (data.skills) {
        setSkillDocs((prev) => {
          const next = { ...prev }
          for (const [k, v] of Object.entries(data.skills)) {
            if (typeof v === 'string' && v.trim().length > 0) next[k] = v
          }
          return next
        })
      }
      const paths: Record<string, string> = {}
      if (data.promptFiles) {
        for (const [k, p] of Object.entries(data.promptFiles)) paths[`prompt:${k}`] = p
      }
      if (data.skillFiles) {
        for (const [k, p] of Object.entries(data.skillFiles)) paths[`skill:${k}`] = p
      }
      if (Object.keys(paths).length > 0) setDocPaths((prev) => ({ ...prev, ...paths }))
    }

    try {
      const data = await api<EditableDocsResponse>('/api/flow/debug/docs')
      if (data && (data.prompts || data.skills)) {
        applyPayload(data)
        return
      }
    } catch {
      // Fall back to Vite dev middleware if local Java backend hasn't been restarted yet
    }

    try {
      const resp = await fetch('/__flow-debug/docs')
      if (resp.ok) {
        const data = (await resp.json()) as EditableDocsResponse
        applyPayload(data)
      }
    } catch {
      // Keep static fallback contents
    }
  }, [])

  const persistEditableDoc = useCallback(
    async (kind: 'prompt' | 'skill', id: string, content: string) => {
      const docKey = `${kind}:${id}`
      setSaveStates((prev) => ({ ...prev, [docKey]: { ...prev[docKey], status: 'saving' } }))

      const payload = { kind, id, content }
      let savedResult: { path?: string; savedAt?: number } | null = null
      let lastError = ''

      try {
        savedResult = await api<{ ok: boolean; path?: string; savedAt?: number }>('/api/flow/debug/docs', {
          method: 'PUT',
          body: JSON.stringify(payload),
        })
      } catch (e: unknown) {
        lastError = e instanceof Error ? e.message : '后端保存接口暂不可用'
        try {
          const resp = await fetch('/__flow-debug/docs', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          })
          if (resp.ok) {
            savedResult = (await resp.json()) as { path?: string; savedAt?: number }
            lastError = ''
          } else {
            const errJson = (await resp.json().catch(() => ({}))) as { error?: string }
            lastError = errJson.error || `HTTP ${resp.status}`
          }
        } catch (fallbackErr: unknown) {
          lastError = fallbackErr instanceof Error ? fallbackErr.message : lastError
        }
      }

      if (savedResult) {
        const savedAt = savedResult.savedAt || Date.now()
        const savedPath = savedResult.path || docPaths[docKey]
        setSaveStates((prev) => ({
          ...prev,
          [docKey]: { status: 'saved', savedAt, path: savedPath },
        }))
        if (kind === 'prompt') {
          void fetchTopology()
        }
      } else {
        setSaveStates((prev) => ({
          ...prev,
          [docKey]: { status: 'error', error: lastError || '保存失败' },
        }))
      }
    },
    [docPaths, fetchTopology],
  )

  const handleEditDoc = useCallback(
    (kind: 'prompt' | 'skill', id: string, nextValue: string) => {
      const docKey = `${kind}:${id}`
      latestDocValuesRef.current[docKey] = nextValue
      if (kind === 'prompt') {
        setPromptDocs((prev) => ({ ...prev, [id]: nextValue }))
      } else {
        setSkillDocs((prev) => ({ ...prev, [id]: nextValue }))
      }
      setSaveStates((prev) => ({ ...prev, [docKey]: { ...prev[docKey], status: 'dirty' } }))
      if (saveTimersRef.current[docKey] != null) {
        window.clearTimeout(saveTimersRef.current[docKey])
      }
      saveTimersRef.current[docKey] = window.setTimeout(() => {
        delete saveTimersRef.current[docKey]
        void persistEditableDoc(kind, id, latestDocValuesRef.current[docKey] ?? nextValue)
      }, 650)
    },
    [persistEditableDoc],
  )

  const flushSaveDoc = useCallback(
    (kind: 'prompt' | 'skill', id: string, currentValue: string) => {
      const docKey = `${kind}:${id}`
      const st = saveStates[docKey]
      if (saveTimersRef.current[docKey] != null) {
        window.clearTimeout(saveTimersRef.current[docKey])
        delete saveTimersRef.current[docKey]
      }
      if (st?.status === 'dirty' || st?.status === 'error') {
        void persistEditableDoc(kind, id, currentValue)
      }
    },
    [persistEditableDoc, saveStates],
  )

  const renderSaveBadge = (kind: 'prompt' | 'skill', id: string) => {
    const docKey = `${kind}:${id}`
    const st = saveStates[docKey]
    const filePath = st?.path || docPaths[docKey]
    if (!docsWritable) {
      return <span className="fdbg-save-pill">只读环境</span>
    }
    if (st?.status === 'dirty') {
      return <span className="fdbg-save-pill is-pending">待自动保存…</span>
    }
    if (st?.status === 'saving') {
      return <span className="fdbg-save-pill is-pending">保存中…</span>
    }
    if (st?.status === 'saved') {
      return (
        <span className="fdbg-save-pill is-saved" title={filePath || ''}>
          ✓ 已自动保存 {st.savedAt ? formatTime(st.savedAt) : ''}
        </span>
      )
    }
    if (st?.status === 'error') {
      return (
        <span className="fdbg-save-pill is-err" title={st.error || ''}>
          保存失败：{st.error}
        </span>
      )
    }
    return (
      <span className="fdbg-save-pill" title={filePath || ''}>
        可编辑 · 改完自动存盘
      </span>
    )
  }

  useEffect(() => {
    void fetchTopology()
    void fetchSnapshots()
    void fetchEditableDocs()
  }, [fetchTopology, fetchSnapshots, fetchEditableDocs])

  useEffect(() => {
    if (!liveAuto || mode !== 'live') return
    const id = window.setInterval(() => {
      void fetchSnapshots()
    }, 2000)
    return () => window.clearInterval(id)
  }, [liveAuto, mode, fetchSnapshots])

  // Auto-Fit Camera inside unobstructed open canvas area
  const fitView = useCallback(
    (opts?: { left?: boolean; right?: boolean; bottom?: boolean }) => {
      const el = stageRef.current
      if (!el) return
      const vw = el.clientWidth
      const vh = el.clientHeight
      const isLeft = opts?.left ?? leftOpen
      const isRight = opts?.right ?? rightOpen
      const isBottom = opts?.bottom ?? bottomOpen

      const padLeft = isLeft && vw >= 960 ? 324 : 36
      const padRight = isRight && vw >= 1120 ? 396 : 36
      const padTop = 94
      const padBottom = isBottom ? (bottomExpanded ? Math.min(vh * 0.48, 390) : 238) : 78

      const availW = Math.max(320, vw - padLeft - padRight)
      const availH = Math.max(220, vh - padTop - padBottom)
      const z = Math.min(1.22, Math.max(0.48, Math.min(availW / WORLD_W, availH / WORLD_H) * 0.94))
      const x = padLeft + (availW - WORLD_W * z) / 2
      const y = padTop + (availH - WORLD_H * z) / 2
      triggerCamGlide()
      setCam({ x, y, z })
    },
    [leftOpen, rightOpen, bottomOpen, bottomExpanded, triggerCamGlide],
  )

  useEffect(() => {
    const raf = window.requestAnimationFrame(() => fitView())
    const el = stageRef.current
    const ro = typeof ResizeObserver !== 'undefined' && el ? new ResizeObserver(() => fitView()) : null
    if (ro && el) ro.observe(el)
    const onResize = () => fitView()
    window.addEventListener('resize', onResize)
    return () => {
      window.cancelAnimationFrame(raf)
      ro?.disconnect()
      window.removeEventListener('resize', onResize)
    }
  }, [fitView])

  // Pointer Pan & Wheel Zoom
  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    const target = e.target as HTMLElement
    if (target.closest('.fdbg-canvas-node, .fdbg-skill-card, .fdbg-hud-layer')) return
    e.currentTarget.setPointerCapture(e.pointerId)
    setIsPanning(true)
    panOriginRef.current = { px: e.clientX, py: e.clientY, cx: cam.x, cy: cam.y }
  }

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isPanning || !panOriginRef.current) return
    const { px, py, cx, cy } = panOriginRef.current
    setCam((prev) => ({ ...prev, x: cx + (e.clientX - px), y: cy + (e.clientY - py) }))
  }

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isPanning) return
    try {
      e.currentTarget.releasePointerCapture(e.pointerId)
    } catch {
      // ignore
    }
    setIsPanning(false)
    panOriginRef.current = null
  }

  const handleStageWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement
    if (target.closest('.fdbg-hud-layer')) return
    e.preventDefault()
    const el = stageRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const mx = e.clientX - rect.left
    const my = e.clientY - rect.top
    const factor = e.deltaY < 0 ? 1.09 : 0.92
    setCam((prev) => {
      const nextZ = Math.min(1.85, Math.max(0.42, prev.z * factor))
      const ratio = nextZ / prev.z
      return {
        x: mx - (mx - prev.x) * ratio,
        y: my - (my - prev.y) * ratio,
        z: nextZ,
      }
    })
  }

  const zoomStep = (dir: 1 | -1) => {
    const el = stageRef.current
    const cx = (el?.clientWidth || 1200) / 2
    const cy = (el?.clientHeight || 800) / 2
    const factor = dir > 0 ? 1.16 : 0.86
    triggerCamGlide()
    setCam((prev) => {
      const nextZ = Math.min(1.85, Math.max(0.42, prev.z * factor))
      const ratio = nextZ / prev.z
      return { x: cx - (cx - prev.x) * ratio, y: cy - (cy - prev.y) * ratio, z: nextZ }
    })
  }

  // Active Snapshot & Pass
  const selectedSnap = useMemo(
    () => snapshots.find((s) => s.id === selectedSnapId) || snapshots[0] || null,
    [snapshots, selectedSnapId],
  )

  useEffect(() => {
    if (!selectedSnap) return
    setSelectedPassIdx(Math.max(0, (selectedSnap.passes?.length || 1) - 1))
  }, [selectedSnap?.id])

  const activePass: DebugPassRecord | null = useMemo(() => {
    if (!selectedSnap?.passes?.length) return null
    return selectedSnap.passes[Math.min(selectedPassIdx, selectedSnap.passes.length - 1)] || null
  }, [selectedSnap, selectedPassIdx])

  // Signal Evaluation (Shared Visual Graph)
  const sandboxEval = useMemo(
    () => evaluateSandboxSignal(simInput, mountedSkill, topology),
    [simInput, mountedSkill, topology],
  )

  const liveEval = useMemo(() => evaluateLiveSnapshot(selectedSnap), [selectedSnap])

  const primaryNodes = mode === 'sandbox' ? sandboxEval.primaryNodes : liveEval.primaryNodes
  const passNodes = mode === 'sandbox' ? sandboxEval.passNodes : liveEval.passNodes
  const nodeBadges = mode === 'sandbox' ? sandboxEval.nodeBadges : liveEval.nodeBadges
  const activeWires = mode === 'sandbox' ? sandboxEval.activeWires : liveEval.activeWires
  const dangerNodes = mode === 'sandbox' ? sandboxEval.dangerNodes : liveEval.dangerNodes
  const dangerWires = mode === 'sandbox' ? sandboxEval.dangerWires : liveEval.dangerWires
  const bypassActive = mode === 'sandbox' ? sandboxEval.bypassActive : liveEval.bypassActive
  const skillEdgeLabel = mode === 'sandbox' ? sandboxEval.skillEdgeLabel : liveEval.skillEdgeLabel
  const activeSkillSub = mode === 'sandbox' ? sandboxEval.activeSkillSub : undefined

  const filteredPresets = useMemo(
    () => (presetFilter === 'all' ? ROUTING_PRESETS : ROUTING_PRESETS.filter((p) => p.category === presetFilter)),
    [presetFilter],
  )

  const handleInspectNode = (nodeId: CanvasNodeId) => {
    setInspectedNode(nodeId)
    setRightTab('overview')
    setRightOpen(true)
  }

  const handleSelectPreset = (p: RoutingPreset) => {
    setSimInput(p.input)
    setMountedSkill(p.forceMount || 'none')
  }

  // Right Inspector Data Resolver (Uses clean raw prompt file so editing never duplicates runtime model block)
  const inspectedPromptKey: 'director' | 'fastOps' | 'memoryCompact' | 'staticLegacy' | null = useMemo(() => {
    if (inspectedNode === 'l1' || inspectedNode === 'l1_out') return 'fastOps'
    if (inspectedNode === 'l2' || inspectedNode === 'l2_out') return 'director'
    if (inspectedNode === 'guard') return 'staticLegacy'
    if (inspectedNode === 'memory') return 'memoryCompact'
    return null
  }, [inspectedNode])

  const inspectedPromptText = useMemo(() => {
    if (!inspectedPromptKey) return ''
    if (promptDocs[inspectedPromptKey]) return promptDocs[inspectedPromptKey]
    if (!topology) return ''
    if (inspectedPromptKey === 'fastOps') return topology.prompts.fastOps || ''
    if (inspectedPromptKey === 'director') return topology.prompts.director || ''
    if (inspectedPromptKey === 'memoryCompact') return topology.prompts.memoryCompact || ''
    if (inspectedPromptKey === 'staticLegacy') return topology.prompts.staticLegacy || ''
    return ''
  }, [inspectedPromptKey, promptDocs, topology])

  const inspectedTools: OpenAiToolEntry[] = useMemo(() => {
    if (!topology) return []
    if (inspectedNode === 'l1' || inspectedNode === 'l1_out') return topology.toolSets.fastOps || []
    if (inspectedNode === 'l2' || inspectedNode === 'l2_out') return topology.toolSets.director || []
    if (inspectedNode === 'guard') return topology.toolSets.all || []
    return []
  }, [topology, inspectedNode])

  const hasPromptTab = Boolean(inspectedPromptKey)
  const hasToolsTab = inspectedTools.length > 0
  const inspectedSkillDoc =
    inspectedNode === 's1' || inspectedNode === 's2' || inspectedNode === 's3' || inspectedNode === 's4'
      ? SKILL_BLUEPRINTS[inspectedNode]
      : null

  // Fullscreen Reader / Editor Openers (Editable live tabs + read-only trace tabs)
  const openSystemPromptReader = (focusId: 'director' | 'fastOps' | 'memoryCompact' | 'staticLegacy') => {
    setReader({
      title: '系统提示词编辑器 · 修改后自动存盘并热重载',
      activeId: focusId,
      tabs: [
        {
          id: 'director',
          badge: 'L2 导演',
          label: 'director.txt',
          subtitle: 'src/main/resources/flow-prompts/director.txt · 强模型导演常驻系统提示词',
          editTarget: { kind: 'prompt', id: 'director' },
        },
        {
          id: 'fastOps',
          badge: 'L1 快模型',
          label: 'fast_ops.txt',
          subtitle: 'src/main/resources/flow-prompts/fast_ops.txt · 快模型操控与分流提示词',
          editTarget: { kind: 'prompt', id: 'fastOps' },
        },
        {
          id: 'memoryCompact',
          badge: '前情备忘',
          label: 'memory_compact.txt',
          subtitle: 'src/main/resources/flow-prompts/memory_compact.txt · 4 槽压缩提示词',
          editTarget: { kind: 'prompt', id: 'memoryCompact' },
        },
        {
          id: 'staticLegacy',
          badge: '兜底备轨',
          label: 'static_legacy.txt',
          subtitle: 'src/main/resources/flow-prompts/static_legacy.txt · 兜底与兼容提示词',
          editTarget: { kind: 'prompt', id: 'staticLegacy' },
        },
      ],
    })
  }

  const openSkillLibraryReader = (focusId: string) => {
    const tabs: ReaderDocTab[] = []
    for (const key of ['s1', 's2', 's3', 's4'] as const) {
      const sk = SKILL_BLUEPRINTS[key]
      tabs.push({
        id: sk.handle,
        badge: sk.handle,
        label: `${sk.handle} ${sk.shortName}`,
        subtitle: `src/main/resources/flow-skills/${sk.handle}.md · ${sk.name}`,
        editTarget: { kind: 'skill', id: sk.handle },
      })
      for (const ref of sk.refs) {
        tabs.push({
          id: ref.id,
          badge: '子章节',
          label: ref.id,
          subtitle: `src/main/resources/flow-skills/${ref.id.replace('/', '_')}.md · ${ref.label}`,
          editTarget: { kind: 'skill', id: ref.id },
        })
      }
    }
    setReader({
      title: '专业技法编辑器 · 修改后自动保存到 flow-skills',
      activeId: tabs.some((t) => t.id === focusId) ? focusId : 's1',
      tabs,
    })
  }

  const openAssembledContextReader = () => {
    if (mode === 'live' && selectedSnap) {
      const tabs: ReaderDocTab[] = [
        {
          id: 'summary',
          badge: '实况',
          label: '本轮完整输入摘要',
          subtitle: `项目 #${selectedSnap.projectId} · 用户原话与各切片汇总`,
          content: [
            `=== 用户原话 ===\n${selectedSnap.transcript || '(空)'}`,
            `=== 画布摘要 (Canvas Digest) ===\n${selectedSnap.canvasDigest ? JSON.stringify(selectedSnap.canvasDigest, null, 2) : '(无)'}`,
            `=== 个性化与技法挂载 (Personalization) ===\n${selectedSnap.personalizationBlock || '(无)'}`,
            `=== 前情备忘录 (Session Memory) ===\n${selectedSnap.sessionMemory || '(无)'}`,
            `=== 素材索引 (Material Index) ===\n${selectedSnap.materialIndex || '(无)'}`,
            `=== 最近操作 (Recent Actions) ===\n${selectedSnap.recentActions?.join('\n') || '(无)'}`,
          ].join('\n\n'),
        },
        ...(activePass?.messages || []).map((m, idx) => ({
          id: `msg_${idx}`,
          badge: m.role,
          label: `Msg #${idx + 1} (${m.role})`,
          subtitle: m.name || `发给 ${activePass?.model || '模型'} 的第 ${idx + 1} 条消息`,
          content: formatMessageText(m),
        })),
      ]
      setReader({
        title: `真实抓包完整上下文 · 「${(selectedSnap.transcript || '').slice(0, 28)}」`,
        activeId: 'summary',
        tabs,
      })
      return
    }

    const activeSk = sandboxEval.activeSkill ? SKILL_BLUEPRINTS[sandboxEval.activeSkill] : null
    const subDoc =
      activeSk && sandboxEval.activeSkillSub
        ? activeSk.refs.find((r) => r.id === sandboxEval.activeSkillSub)
        : null
    const liveDirectorText = promptDocs.director || topology?.prompts.director || '(暂未加载到 director.txt)'
    const liveSkillText = subDoc
      ? skillDocs[subDoc.id] || subDoc.content
      : activeSk
        ? skillDocs[activeSk.handle] || activeSk.fullContent
        : ''
    const assembled = [
      `【一、系统常驻前缀（KV 缓存命中）】\n${sandboxEval.payloadPreview.staticLawsSummary}\n\n--- director.txt 当前全文 ---\n${liveDirectorText}`,
      `【二、拟融进 director.txt 的 5 条通用基本功】\n${CORE_5_LAWS.join('\n')}`,
      `【三、用户输入末尾附带的技法区】\n${sandboxEval.payloadPreview.catalogText}`,
      `【四、用户原话与画布现场】\n用户原话：${simInput || '(空)'}\n画布现场：${sandboxEval.payloadPreview.canvasContext}`,
      ...(subDoc
        ? [`【五、第 2 跳渐进翻开的专项子章节：${subDoc.id}】\n${liveSkillText}`]
        : activeSk
          ? [`【五、本轮加载的 Skill 正文：${activeSk.handle} ${activeSk.name}】\n${liveSkillText}`]
          : ['【五、本轮未翻开任何重型 Skill】\n日常轻操作/轻构思不拉取专业手册，保持极速低噪。']),
    ].join('\n\n============================================================\n\n')

    setReader({
      title: '系统上下文总览与快捷编辑',
      activeId: 'assembled',
      tabs: [
        {
          id: 'assembled',
          badge: '整包预览',
          label: '本轮拼装预览 (只读)',
          subtitle: `针对输入「${simInput}」的完整拼接预览（切到右侧标签可直接编辑原文）`,
          content: assembled,
        },
        {
          id: 'director',
          badge: '可编辑',
          label: '编辑 director.txt',
          subtitle: 'src/main/resources/flow-prompts/director.txt · 修改自动保存',
          editTarget: { kind: 'prompt', id: 'director' },
        },
        {
          id: 'fastOps',
          badge: '可编辑',
          label: '编辑 fast_ops.txt',
          subtitle: 'src/main/resources/flow-prompts/fast_ops.txt · 修改自动保存',
          editTarget: { kind: 'prompt', id: 'fastOps' },
        },
        ...(subDoc
          ? [
              {
                id: subDoc.id,
                badge: '可编辑',
                label: `编辑 ${subDoc.id}`,
                subtitle: `src/main/resources/flow-skills/${subDoc.id.replace('/', '_')}.md · 修改自动保存`,
                editTarget: { kind: 'skill' as const, id: subDoc.id },
              },
            ]
          : activeSk
            ? [
                {
                  id: activeSk.handle,
                  badge: '可编辑',
                  label: `编辑 ${activeSk.handle}`,
                  subtitle: `src/main/resources/flow-skills/${activeSk.handle}.md · 修改自动保存`,
                  editTarget: { kind: 'skill' as const, id: activeSk.handle },
                },
              ]
            : []),
      ],
    })
  }

  const openSingleDocReader = (title: string, badge: string, content: string, subtitle?: string) => {
    setReader({
      title,
      activeId: 'doc',
      tabs: [{ id: 'doc', badge, label: title, subtitle, content }],
    })
  }

  // Live Metrics Calculation
  const liveMetrics = useMemo(() => {
    if (!selectedSnap || !activePass) return null
    const promptTok = activePass.promptTokens || 0
    const cachedTok = activePass.cachedTokens || 0
    const freshTok = Math.max(0, promptTok - cachedTok)
    const compTok = activePass.completionTokens || 0
    const cachePct = promptTok > 0 ? Math.round((cachedTok / promptTok) * 100) : 0
    const totalMs = activePass.llmTotalMs || selectedSnap.serverTotalMs || 0
    const ttft = activePass.ttftMs || 0
    const tailMs = Math.max(0, totalMs - ttft)
    const parsedTools = extractToolCallsFromPass(activePass)
    return { promptTok, cachedTok, freshTok, compTok, cachePct, totalMs, ttft, tailMs, parsedTools }
  }, [selectedSnap, activePass])

  const getNodeRole = (id: CanvasNodeId): NodeVisualRole => {
    if (dangerNodes.has(id)) return 'danger'
    if (primaryNodes.has(id)) return 'primary'
    if (passNodes.has(id)) return 'pass'
    if (primaryNodes.size > 0 || passNodes.size > 0) return 'dim'
    return 'idle'
  }

  const nodeStateClass = (id: CanvasNodeId) => {
    const role = getNodeRole(id)
    const isSel = rightOpen && inspectedNode === id
    return [
      role === 'primary' ? 'is-active' : '',
      role === 'pass' ? 'is-pass' : '',
      role === 'dim' ? 'is-dim' : '',
      role === 'danger' ? 'is-danger' : '',
      isSel ? 'is-inspected' : '',
    ]
      .filter(Boolean)
      .join(' ')
  }

  const gridStep = Math.max(14, 26 * cam.z)
  const gridStyle = {
    '--cam-gx': `${cam.x % gridStep}px`,
    '--cam-gy': `${cam.y % gridStep}px`,
    '--cam-grid': `${gridStep}px`,
  } as React.CSSProperties

  const inputCardPreview =
    mode === 'sandbox'
      ? simInput || '在顶部输入框敲一句测试指令…'
      : selectedSnap?.transcript || '等待你在画布发一条指令…'

  const outputCardPreview =
    mode === 'sandbox'
      ? sandboxEval.miniCanvas[0] || '画布落卡'
      : selectedSnap
        ? `${selectedSnap.finalTier || selectedSnap.effectiveTier} · ${selectedSnap.serverTotalMs ?? '-'}ms`
        : '画布输出'

  const renderNodeBadge = (id: CanvasNodeId) => {
    const txt = nodeBadges[id]
    if (!txt) return null
    const role = getNodeRole(id)
    return (
      <span
        className={`fdbg-node-float-tag ${role === 'pass' ? 'is-pass' : ''} ${role === 'danger' ? 'is-danger' : ''}`}
      >
        {txt}
      </span>
    )
  }

  const inspectedHeading = (() => {
    if (inspectedNode === 'input') return { badge: '输入包', title: '本轮发给 AI 的完整输入' }
    if (inspectedNode === 'l0' || inspectedNode === 'l0_out') return { badge: 'L0', title: '前端秒响（不调 AI）' }
    if (inspectedNode === 'l1' || inspectedNode === 'l1_out') return { badge: 'L1', title: '快模型执行（仅改画布）' }
    if (inspectedNode === 'l2' || inspectedNode === 'l2_out') return { badge: 'L2', title: '强模型导演（创意与落卡）' }
    if (inspectedNode === 'guard') return { badge: '兜底', title: '异常纠偏 / 备用通道' }
    if (inspectedNode === 'memory') return { badge: '备忘', title: '长对话前情备忘录' }
    return { badge: inspectedNode, title: SKILL_BLUEPRINTS[inspectedNode]?.name || inspectedNode }
  })()

  return (
    <div className="fdbg-root">
      {/* =====================================================================
          LAYER 0 · FULL-VIEWPORT SPATIAL CANVAS
          ===================================================================== */}
      <div
        ref={stageRef}
        className={`fdbg-stage ${isPanning ? 'is-panning' : ''}`}
        onPointerDown={handleStagePointerDown}
        onPointerMove={handleStagePointerMove}
        onPointerUp={handleStagePointerUp}
        onWheel={handleStageWheel}
      >
        <div className="fdbg-stage-grid" style={gridStyle} />

        <div
          className={`fdbg-world ${camGlide && !isPanning ? 'is-gliding' : ''}`}
          style={{ transform: `translate3d(${cam.x}px, ${cam.y}px, 0) scale(${cam.z})` }}
        >
          {/* Synchronized SVG Signal Wires */}
          <svg className="fdbg-wires-svg" width={WORLD_W} height={WORLD_H} viewBox={`0 0 ${WORLD_W} ${WORLD_H}`}>
            {WIRES.map((w) => {
              const isAct = activeWires.has(w.id)
              const isDng = dangerWires.has(w.id)
              return (
                <g key={w.id}>
                  <path
                    d={w.d}
                    className={`fdbg-wire-base ${w.dashed ? 'is-dashed' : ''} ${isAct ? 'is-lit' : ''}`}
                  />
                  {isAct && <path d={w.d} className={`fdbg-wire-pulse ${isDng ? 'is-danger' : ''}`} />}
                  {w.label && (
                    <text
                      x={w.label.x}
                      y={w.label.y}
                      textAnchor={w.id.includes('out') ? 'start' : 'middle'}
                      className={`fdbg-wire-label ${isAct ? 'is-active' : ''}`}
                    >
                      {w.label.text}
                    </text>
                  )}
                </g>
              )
            })}

            {/* Dynamic Skill Edge Label */}
            <text
              x={875}
              y={252}
              textAnchor="start"
              className={`fdbg-wire-label ${activeWires.has('l2-skill') ? 'is-active' : ''}`}
            >
              {skillEdgeLabel}
            </text>
          </svg>

          {/* ── NODE 1: INPUT ── */}
          <button
            type="button"
            className={`fdbg-canvas-node ${nodeStateClass('input')}`}
            style={{ left: NODES_RECT.input.x, top: NODES_RECT.input.y, width: NODES_RECT.input.w, height: NODES_RECT.input.h }}
            onClick={() => handleInspectNode('input')}
          >
            <div className="fdbg-node-head">
              <MessageSquare size={13} />
              <span>① 用户输入</span>
            </div>
            <div className="fdbg-node-title is-clamp-2">{inputCardPreview}</div>
            <div className="fdbg-node-foot">
              <span>点此看完整输入包</span>
            </div>
            {mode === 'sandbox' && mountedSkill !== 'none' && (
              <span className="fdbg-node-float-tag">指定 {mountedSkill}</span>
            )}
          </button>

          {/* ── NODE 2: L0 ── */}
          <button
            type="button"
            className={`fdbg-canvas-node ${nodeStateClass('l0')}`}
            style={{ left: NODES_RECT.l0.x, top: NODES_RECT.l0.y, width: NODES_RECT.l0.w, height: NODES_RECT.l0.h }}
            onClick={() => handleInspectNode('l0')}
          >
            {renderNodeBadge('l0')}
            <div className="fdbg-node-head">
              <Zap size={13} />
              <span>② 前端秒响 (L0)</span>
            </div>
            <div className="fdbg-node-title">不调 AI · 快捷手势</div>
            <div className="fdbg-node-foot">
              <span>本地拦截</span>
              <span>&lt;10ms · 0 费</span>
            </div>
          </button>

          {/* ── NODE 2 EXIT: L0 LOCAL ── */}
          <button
            type="button"
            className={`fdbg-canvas-node is-compact ${nodeStateClass('l0_out')}`}
            style={{ left: NODES_RECT.l0_out.x, top: NODES_RECT.l0_out.y, width: NODES_RECT.l0_out.w, height: NODES_RECT.l0_out.h }}
            onClick={() => handleInspectNode('l0')}
          >
            {renderNodeBadge('l0_out')}
            <div className="fdbg-node-title">本地直接生效</div>
            <div className="fdbg-node-sub">缩放 / 播控 / 撤销</div>
          </button>

          {/* ── NODE 3: L1 FAST OPS ── */}
          <button
            type="button"
            className={`fdbg-canvas-node ${nodeStateClass('l1')}`}
            style={{ left: NODES_RECT.l1.x, top: NODES_RECT.l1.y, width: NODES_RECT.l1.w, height: NODES_RECT.l1.h }}
            onClick={() => handleInspectNode('l1')}
          >
            {renderNodeBadge('l1')}
            <div className="fdbg-node-head">
              <Cpu size={13} />
              <span>③ 快模型执行 (L1)</span>
            </div>
            <div className="fdbg-node-title">{topology?.defaultFastModel || 'qwen4-35b-a3b'}</div>
            <div className="fdbg-node-foot">
              <span>只改画布参数</span>
              <span>{mode === 'live' && liveEval.l1Ms != null ? `${liveEval.l1Ms}ms` : `${topology?.toolSets.fastOps.length ?? 0} 工具`}</span>
            </div>
          </button>

          {/* ── NODE 3 EXIT: L1 SILENT EDIT ── */}
          <button
            type="button"
            className={`fdbg-canvas-node is-compact ${nodeStateClass('l1_out')}`}
            style={{ left: NODES_RECT.l1_out.x, top: NODES_RECT.l1_out.y, width: NODES_RECT.l1_out.w, height: NODES_RECT.l1_out.h }}
            onClick={() => handleInspectNode('l1')}
          >
            {renderNodeBadge('l1_out')}
            <div className="fdbg-node-title">静默改画布</div>
            <div className="fdbg-node-sub">连线 / 改时长 / 换模型</div>
          </button>

          {/* ── NODE 4: L2 DIRECTOR ── */}
          <button
            type="button"
            className={`fdbg-canvas-node ${nodeStateClass('l2')}`}
            style={{ left: NODES_RECT.l2.x, top: NODES_RECT.l2.y, width: NODES_RECT.l2.w, height: NODES_RECT.l2.h }}
            onClick={() => handleInspectNode('l2')}
          >
            {renderNodeBadge('l2')}
            <div className="fdbg-node-head">
              <Sparkles size={13} />
              <span>④ 强模型导演 (L2)</span>
            </div>
            <div className="fdbg-node-title">{topology?.deepModel || 'qwen4-max'}</div>
            <div className="fdbg-node-foot">
              <span>创意 / 分镜 / 写词</span>
              <span>{mode === 'live' && liveEval.l2Ms != null ? `${liveEval.l2Ms}ms` : '常驻 5 基本功'}</span>
            </div>
          </button>

          {/* ── NODE 5: CANVAS OUTPUT ── */}
          <button
            type="button"
            className={`fdbg-canvas-node ${nodeStateClass('l2_out')}`}
            style={{ left: NODES_RECT.l2_out.x, top: NODES_RECT.l2_out.y, width: NODES_RECT.l2_out.w, height: NODES_RECT.l2_out.h }}
            onClick={() => handleInspectNode('l2_out')}
          >
            {renderNodeBadge('l2_out')}
            <div className="fdbg-node-head">
              <Layers size={13} />
              <span>⑤ 画布交付</span>
            </div>
            <div className="fdbg-node-title is-clamp-2">{outputCardPreview}</div>
            <div className="fdbg-node-foot">
              <span>{bypassActive ? '0ms 直通完成' : '流式落卡'}</span>
            </div>
          </button>

          {/* ── GROUP: SKILL SHELF ── */}
          <div
            className={`fdbg-skill-shelf ${activeWires.has('l2-skill') ? 'is-active' : primaryNodes.size > 0 ? 'is-dim' : ''}`}
            style={{ left: NODES_RECT.shelf.x, top: NODES_RECT.shelf.y, width: NODES_RECT.shelf.w, height: NODES_RECT.shelf.h }}
          >
            <div className="fdbg-shelf-header">
              <span>专业技法书架（按需翻书）</span>
              <span className="fdbg-shelf-meta">平时只给 AI 看 60 字目录，用时才翻对应章节</span>
            </div>
            <div className="fdbg-shelf-grid">
              {(['s1', 's2', 's3', 's4'] as const).map((key) => {
                const sk = SKILL_BLUEPRINTS[key]
                const isLit = primaryNodes.has(key)
                const isSel = rightOpen && inspectedNode === key
                return (
                  <button
                    key={key}
                    type="button"
                    className={`fdbg-skill-card ${isLit ? 'is-active' : ''} ${isSel ? 'is-inspected' : ''}`}
                    onClick={() => handleInspectNode(key)}
                  >
                    <div className="fdbg-skill-top">
                      <span className="fdbg-skill-id">{sk.handle}</span>
                      <span className="fdbg-skill-kb">{sk.budget.replace('~', '')}</span>
                    </div>
                    <div className="fdbg-skill-name">{sk.shortName}</div>
                    {isLit && activeSkillSub && activeSkillSub.startsWith(`${key}/`) ? (
                      <div className="fdbg-skill-sub-tag">已翻 {activeSkillSub}</div>
                    ) : isLit ? (
                      <div className="fdbg-skill-sub-tag">已翻开正文</div>
                    ) : (
                      <div className="fdbg-skill-ref-count">
                        {sk.refs.length > 0 ? `含 ${sk.refs.length} 细分章` : '独立章节'}
                      </div>
                    )}
                  </button>
                )
              })}
            </div>
          </div>

          {/* ── SIDECAR: GUARD ── */}
          <button
            type="button"
            className={`fdbg-canvas-node is-sidecar ${nodeStateClass('guard')}`}
            style={{ left: NODES_RECT.guard.x, top: NODES_RECT.guard.y, width: NODES_RECT.guard.w, height: NODES_RECT.guard.h }}
            onClick={() => handleInspectNode('guard')}
          >
            {renderNodeBadge('guard')}
            <div className="fdbg-node-head">
              <ShieldAlert size={13} />
              <span>异常兜底</span>
            </div>
            <div className="fdbg-node-foot">
              <span>AI 抽风时补救</span>
              <span>{mode === 'live' && liveEval.guardMs != null ? `${liveEval.guardMs}ms` : '平时不走'}</span>
            </div>
          </button>

          {/* ── SIDECAR: MEMORY ── */}
          <button
            type="button"
            className={`fdbg-canvas-node is-sidecar ${nodeStateClass('memory')}`}
            style={{ left: NODES_RECT.memory.x, top: NODES_RECT.memory.y, width: NODES_RECT.memory.w, height: NODES_RECT.memory.h }}
            onClick={() => handleInspectNode('memory')}
          >
            {renderNodeBadge('memory')}
            <div className="fdbg-node-head">
              <Brain size={13} />
              <span>前情备忘录</span>
            </div>
            <div className="fdbg-node-foot">
              <span>长对话自动浓缩</span>
              <span>≤350 字</span>
            </div>
          </button>
        </div>

        {/* Minimal Canvas Hint (Quiet bottom-left watermark when left sidebar closed) */}
        {!leftOpen && (
          <div className="fdbg-canvas-hint">
            点任意卡片看详情 · 实白 = 主执行 · 虚线 = 仅路过 · 拖动平移 / 滚轮缩放
          </div>
        )}
      </div>

      {/* =====================================================================
          LAYER 1 · FLOATING TOP COMMAND BAR (Plain Chinese Labels, Zero Mystery Icons)
          ===================================================================== */}
      <header className="fdbg-hud-top fdbg-hud-layer">
        {/* Top-Left: Mode Switch */}
        <div className="fdbg-capsule">
          <span className="fdbg-brand">Flow</span>
          <span className="fdbg-vsep" />
          <div className="fdbg-seg">
            <button
              type="button"
              className={`fdbg-seg-btn ${mode === 'sandbox' ? 'is-active' : ''}`}
              onClick={() => setMode('sandbox')}
            >
              试跑沙盘（模拟）
            </button>
            <button
              type="button"
              className={`fdbg-seg-btn ${mode === 'live' ? 'is-active' : ''}`}
              onClick={() => setMode('live')}
            >
              真实记录
              {snapshots.length > 0 && <span className="fdbg-count-badge">{snapshots.length}</span>}
            </button>
          </div>
          {errorText && <span className="fdbg-danger-tag">{errorText}</span>}
        </div>

        {/* Top-Center: Interactive Prompt Input OR Live Controls */}
        {mode === 'sandbox' ? (
          <div className="fdbg-capsule fdbg-command-pill">
            <input
              type="text"
              className="fdbg-command-input"
              value={simInput}
              onChange={(e) => setSimInput(e.target.value)}
              placeholder="随便输入一句用户的话，立刻看它会触发哪条路…"
            />
            <span className="fdbg-vsep" />
            <label className="fdbg-mount-select-wrap" title="模拟用户是否提前在技能库手动指定了某套技法">
              <span>技法</span>
              <select
                value={mountedSkill}
                onChange={(e) => setMountedSkill(e.target.value as MountedSkill)}
                className="fdbg-mount-select"
              >
                <option value="none">AI 自动挑</option>
                <option value="s1">指定 s1 剧本</option>
                <option value="s2">指定 s2 生图</option>
                <option value="s3">指定 s3 分镜</option>
                <option value="s4">指定 s4 视频</option>
              </select>
            </label>
          </div>
        ) : (
          <div className="fdbg-capsule">
            <button
              type="button"
              className={`fdbg-icon-text-btn ${liveAuto ? 'is-on' : ''}`}
              onClick={() => setLiveAuto((v) => !v)}
            >
              <Radio size={13} />
              <span>自动刷新</span>
            </button>
            <button type="button" className="fdbg-icon-text-btn" onClick={() => void fetchSnapshots()}>
              <RefreshCw size={13} />
              <span>刷新</span>
            </button>
            {snapshots.length > 0 && (
              <button type="button" className="fdbg-icon-text-btn" onClick={() => void handleClear()}>
                <Trash2 size={13} />
                <span>清空</span>
              </button>
            )}
          </div>
        )}

        {/* Top-Right: Labeled Panel Toggles & Zoom */}
        <div className="fdbg-capsule">
          <button
            type="button"
            className={`fdbg-dock-toggle ${leftOpen ? 'is-active' : ''}`}
            onClick={() => setLeftOpen((v) => !v)}
          >
            <PanelLeft size={13} />
            <span>{mode === 'sandbox' ? '场景' : '记录'}</span>
          </button>
          <button
            type="button"
            className={`fdbg-dock-toggle ${bottomOpen ? 'is-active' : ''}`}
            onClick={() => setBottomOpen((v) => !v)}
          >
            <PanelBottom size={13} />
            <span>步骤</span>
          </button>
          <button
            type="button"
            className={`fdbg-dock-toggle ${rightOpen ? 'is-active' : ''}`}
            onClick={() => setRightOpen((v) => !v)}
          >
            <PanelRight size={13} />
            <span>透视</span>
          </button>
          <span className="fdbg-vsep" />
          <button type="button" className="fdbg-icon-btn" title="缩小" onClick={() => zoomStep(-1)}>
            <Minus size={14} />
          </button>
          <button type="button" className="fdbg-zoom-readout" title="居中适配画布" onClick={() => fitView()}>
            {Math.round(cam.z * 100)}%
          </button>
          <button type="button" className="fdbg-icon-btn" title="放大" onClick={() => zoomStep(1)}>
            <Plus size={14} />
          </button>
          <button type="button" className="fdbg-icon-btn" title="居中适配" onClick={() => fitView()}>
            <Maximize2 size={13} />
          </button>
        </div>
      </header>

      {/* =====================================================================
          LAYER 2 · COLLAPSIBLE LEFT SIDEBAR (10 Presets OR Real Snapshots)
          ===================================================================== */}
      <aside className={`fdbg-dock-left fdbg-hud-layer ${leftOpen ? 'is-open' : 'is-closed'}`}>
        <div className="fdbg-panel-head">
          <span className="fdbg-panel-title">
            {mode === 'sandbox' ? '点一句话试跑' : `真实对话记录 (${snapshots.length})`}
          </span>
          <button type="button" className="fdbg-close-btn" title="收起左侧栏" onClick={() => setLeftOpen(false)}>
            <X size={14} />
          </button>
        </div>

        {mode === 'sandbox' ? (
          <>
            <div className="fdbg-filter-strip">
              {(
                [
                  ['all', '全部'],
                  ['ops', '简单操控'],
                  ['director', '日常构思'],
                  ['skill', '触发技法'],
                ] as Array<[BlueprintFilter, string]>
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  className={`fdbg-filter-chip ${presetFilter === k ? 'is-active' : ''}`}
                  onClick={() => setPresetFilter(k)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="fdbg-panel-scroll">
              {filteredPresets.map((p) => {
                const isSel = simInput === p.input && (p.forceMount || 'none') === mountedSkill
                return (
                  <button
                    key={p.id}
                    type="button"
                    className={`fdbg-list-item ${isSel ? 'is-selected' : ''}`}
                    onClick={() => handleSelectPreset(p)}
                  >
                    <div className="fdbg-list-text">{p.input}</div>
                    <div className="fdbg-list-meta">
                      <span className="fdbg-pill">{p.tag}</span>
                      <span className="fdbg-list-sub">{p.outcome}</span>
                    </div>
                  </button>
                )
              })}
            </div>
          </>
        ) : (
          <div className="fdbg-panel-scroll">
            {snapshots.length === 0 ? (
              <div className="fdbg-panel-empty">去画布发一条指令，这里会实时记录并点亮中央信号图</div>
            ) : (
              snapshots.map((snap) => {
                const isSel = selectedSnap?.id === snap.id
                const isDanger = snap.repaired || snap.status === 'error'
                return (
                  <button
                    key={snap.id}
                    type="button"
                    className={`fdbg-list-item ${isSel ? 'is-selected' : ''} ${isDanger ? 'is-danger' : ''}`}
                    onClick={() => setSelectedSnapId(snap.id)}
                  >
                    <div className="fdbg-list-text">{snap.transcript || '(空)'}</div>
                    <div className="fdbg-list-meta">
                      <span className={`fdbg-pill ${isDanger ? 'is-danger' : ''}`}>
                        {snap.finalTier || snap.effectiveTier}
                        {snap.repaired ? ' · 兜底' : ''}
                      </span>
                      <span className="fdbg-list-sub">
                        {snap.serverTotalMs != null ? `${snap.serverTotalMs}ms · ` : ''}
                        {formatTime(snap.ts)}
                      </span>
                    </div>
                  </button>
                )
              })
            )}
          </div>
        )}
      </aside>

      {/* =====================================================================
          LAYER 3 · COLLAPSIBLE RIGHT INSPECTOR (Shows Real Payload / Prompts / Skills)
          ===================================================================== */}
      <aside className={`fdbg-dock-right fdbg-hud-layer ${rightOpen ? 'is-open' : 'is-closed'}`}>
        <div className="fdbg-panel-head">
          <div className="fdbg-panel-title-group">
            <span className="fdbg-pill is-bright">{inspectedHeading.badge}</span>
            <span className="fdbg-panel-title">{inspectedHeading.title}</span>
          </div>
          <button type="button" className="fdbg-close-btn" title="收起透视栏" onClick={() => setRightOpen(false)}>
            <X size={14} />
          </button>
        </div>

        {(hasPromptTab || hasToolsTab || inspectedSkillDoc) && (
          <div className="fdbg-filter-strip">
            <button
              type="button"
              className={`fdbg-filter-chip ${rightTab === 'overview' ? 'is-active' : ''}`}
              onClick={() => setRightTab('overview')}
            >
              白话说明
            </button>
            {inspectedSkillDoc && (
              <button
                type="button"
                className={`fdbg-filter-chip ${rightTab === 'skill_body' ? 'is-active' : ''}`}
                onClick={() => setRightTab('skill_body')}
              >
                正文全文
              </button>
            )}
            {inspectedSkillDoc && inspectedSkillDoc.refs.length > 0 && (
              <button
                type="button"
                className={`fdbg-filter-chip ${rightTab === 'skill_refs' ? 'is-active' : ''}`}
                onClick={() => setRightTab('skill_refs')}
              >
                子章节 ({inspectedSkillDoc.refs.length})
              </button>
            )}
            {hasPromptTab && (
              <button
                type="button"
                className={`fdbg-filter-chip ${rightTab === 'prompt' ? 'is-active' : ''}`}
                onClick={() => setRightTab('prompt')}
              >
                真实提示词
              </button>
            )}
            {hasToolsTab && (
              <button
                type="button"
                className={`fdbg-filter-chip ${rightTab === 'tools' ? 'is-active' : ''}`}
                onClick={() => setRightTab('tools')}
              >
                可用工具 ({inspectedTools.length})
              </button>
            )}
          </div>
        )}

        <div className="fdbg-panel-scroll fdbg-insp-body">
          {rightTab === 'prompt' && inspectedPromptKey ? (
            <div className="fdbg-code-box">
              <div className="fdbg-code-head">
                <div className="fdbg-code-meta-col">
                  <span>{inspectedPromptText.length} 字</span>
                  {renderSaveBadge('prompt', inspectedPromptKey)}
                </div>
                <div className="fdbg-head-actions">
                  <button
                    type="button"
                    className="fdbg-mini-btn is-accent"
                    onClick={() => openSystemPromptReader(inspectedPromptKey)}
                  >
                    <Maximize2 size={12} />
                    <span>放大编辑</span>
                  </button>
                  <CopyButton text={inspectedPromptText} />
                </div>
              </div>
              <textarea
                className="fdbg-inline-editor"
                value={inspectedPromptText}
                readOnly={!docsWritable}
                spellCheck={false}
                onChange={(e) => handleEditDoc('prompt', inspectedPromptKey, e.target.value)}
                onBlur={(e) => flushSaveDoc('prompt', inspectedPromptKey, e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
                    e.preventDefault()
                    flushSaveDoc('prompt', inspectedPromptKey, e.currentTarget.value)
                  }
                }}
              />
              {inspectedPromptKey === 'director' && modelCapabilityBlock && (
                <div className="fdbg-editor-note">
                  运行时后端会自动在末尾附带平台模型能力表（{modelCapabilityBlock.length} 字），无需重复写进 director.txt。
                </div>
              )}
            </div>
          ) : rightTab === 'skill_body' && inspectedSkillDoc ? (
            (() => {
              const skVal = skillDocs[inspectedSkillDoc.handle] ?? inspectedSkillDoc.fullContent
              return (
                <div className="fdbg-code-box">
                  <div className="fdbg-code-head">
                    <div className="fdbg-code-meta-col">
                      <span>{inspectedSkillDoc.handle} · {skVal.length} 字</span>
                      {renderSaveBadge('skill', inspectedSkillDoc.handle)}
                    </div>
                    <div className="fdbg-head-actions">
                      <button
                        type="button"
                        className="fdbg-mini-btn is-accent"
                        onClick={() => openSkillLibraryReader(inspectedSkillDoc.handle)}
                      >
                        <Maximize2 size={12} />
                        <span>放大编辑</span>
                      </button>
                      <CopyButton text={skVal} />
                    </div>
                  </div>
                  <textarea
                    className="fdbg-inline-editor"
                    value={skVal}
                    readOnly={!docsWritable}
                    spellCheck={false}
                    onChange={(e) => handleEditDoc('skill', inspectedSkillDoc.handle, e.target.value)}
                    onBlur={(e) => flushSaveDoc('skill', inspectedSkillDoc.handle, e.target.value)}
                    onKeyDown={(e) => {
                      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
                        e.preventDefault()
                        flushSaveDoc('skill', inspectedSkillDoc.handle, e.currentTarget.value)
                      }
                    }}
                  />
                </div>
              )
            })()
          ) : rightTab === 'skill_refs' && inspectedSkillDoc && inspectedSkillDoc.refs.length > 0 ? (
            <div className="fdbg-tool-stack">
              {inspectedSkillDoc.refs.map((r) => {
                const refVal = skillDocs[r.id] ?? r.content
                return (
                  <div key={r.id} className="fdbg-code-box">
                    <div className="fdbg-code-head">
                      <div className="fdbg-code-meta-col">
                        <span>{r.shortLabel} · {refVal.length} 字</span>
                        {renderSaveBadge('skill', r.id)}
                      </div>
                      <div className="fdbg-head-actions">
                        <button
                          type="button"
                          className="fdbg-mini-btn is-accent"
                          onClick={() => openSkillLibraryReader(r.id)}
                        >
                          <Maximize2 size={12} />
                          <span>放大编辑</span>
                        </button>
                        <CopyButton text={refVal} />
                      </div>
                    </div>
                    <textarea
                      className="fdbg-inline-editor is-compact"
                      value={refVal}
                      readOnly={!docsWritable}
                      spellCheck={false}
                      onChange={(e) => handleEditDoc('skill', r.id, e.target.value)}
                      onBlur={(e) => flushSaveDoc('skill', r.id, e.target.value)}
                      onKeyDown={(e) => {
                        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
                          e.preventDefault()
                          flushSaveDoc('skill', r.id, e.currentTarget.value)
                        }
                      }}
                    />
                  </div>
                )
              })}
            </div>
          ) : rightTab === 'tools' && hasToolsTab ? (
            <div className="fdbg-tool-stack">
              {inspectedTools.map((t, i) => {
                const fn = t.function
                if (!fn) return null
                return (
                  <details key={fn.name || i} className="fdbg-tool-detail">
                    <summary className="fdbg-tool-summary">
                      <span>{fn.name}</span>
                      <CopyButton text={JSON.stringify(fn, null, 2)} label="复制" />
                    </summary>
                    {fn.description && <div className="fdbg-tool-desc">{fn.description}</div>}
                    <pre className="fdbg-pre">{JSON.stringify(fn.parameters || {}, null, 2)}</pre>
                  </details>
                )
              })}
            </div>
          ) : inspectedNode === 'input' ? (
            /* ── INPUT NODE: Real WYSIWYG Input Package Preview! ── */
            mode === 'sandbox' ? (
              <>
                <div className="fdbg-insp-card is-highlight">
                  <div className="fdbg-insp-label">用户刚才输入的话</div>
                  <div className="fdbg-insp-quote">「{simInput || '（未输入）'}」</div>
                </div>

                <div className="fdbg-insp-card">
                  <div className="fdbg-insp-label">第 1 部分 · 常驻基本功（每次不变，服务端缓存）</div>
                  <div className="fdbg-insp-val-muted">{sandboxEval.payloadPreview.staticLawsSummary}</div>
                </div>

                <div className="fdbg-insp-card">
                  <div className="fdbg-insp-label">
                    {sandboxEval.payloadPreview.catalogMode === 'explicit_mount'
                      ? '第 2 部分 · 你已指定技法，直接附带正文'
                      : sandboxEval.payloadPreview.catalogMode === 'thin_index'
                        ? '第 2 部分 · 顺手附带的 60 字书目录（不塞正文）'
                        : '第 2 部分 · 技法目录（本轮不需要）'}
                  </div>
                  <pre className="fdbg-pre-inline">{sandboxEval.payloadPreview.catalogText}</pre>
                </div>

                <div className="fdbg-insp-card">
                  <div className="fdbg-insp-label">第 3 部分 · 附带的画布现场</div>
                  <div className="fdbg-insp-val-muted">{sandboxEval.payloadPreview.canvasContext}</div>
                </div>

                {sandboxEval.payloadPreview.pulledBook && (
                  <div className="fdbg-insp-card is-highlight">
                    <div className="fdbg-insp-label">
                      渐进追加 · AI 临时翻开了 {sandboxEval.payloadPreview.pulledBook.id}（{sandboxEval.payloadPreview.pulledBook.kb}）
                    </div>
                    <div className="fdbg-insp-val">{sandboxEval.payloadPreview.pulledBook.reason}</div>
                  </div>
                )}

                <button type="button" className="fdbg-cta-primary" onClick={openAssembledContextReader}>
                  <BookOpen size={14} />
                  <span>放大阅读：本轮完整系统上下文 + 技法全文</span>
                </button>
              </>
            ) : (
              <>
                <div className="fdbg-insp-card is-highlight">
                  <div className="fdbg-insp-label">这条记录的用户原话</div>
                  <div className="fdbg-insp-quote">「{selectedSnap?.transcript || '（暂无记录）'}」</div>
                </div>
                <div className="fdbg-insp-card">
                  <div className="fdbg-insp-label">附带的画布现场</div>
                  <div className="fdbg-insp-val-muted">{summarizeCanvasDigest(selectedSnap?.canvasDigest)}</div>
                </div>
                <div className="fdbg-insp-card">
                  <div className="fdbg-insp-label">个性化 / 技法挂载</div>
                  <pre className="fdbg-pre-inline">{selectedSnap?.personalizationBlock || '（无）'}</pre>
                </div>
                <div className="fdbg-insp-card">
                  <div className="fdbg-insp-label">前情备忘录</div>
                  <pre className="fdbg-pre-inline">{selectedSnap?.sessionMemory || '（无）'}</pre>
                </div>
                {selectedSnap && (
                  <button type="button" className="fdbg-cta-primary" onClick={openAssembledContextReader}>
                    <BookOpen size={14} />
                    <span>放大阅读：这条记录完整上下文与消息</span>
                  </button>
                )}
              </>
            )
          ) : inspectedNode === 's1' || inspectedNode === 's2' || inspectedNode === 's3' || inspectedNode === 's4' ? (
            (() => {
              const sk = SKILL_BLUEPRINTS[inspectedNode]
              return (
                <>
                  <button
                    type="button"
                    className="fdbg-cta-primary"
                    onClick={() => openSkillLibraryReader(sk.handle)}
                  >
                    <BookOpen size={14} />
                    <span>放大阅读 {sk.handle} 完整正文（含全部 Skill 切换）</span>
                  </button>
                  <div className="fdbg-insp-card is-highlight">
                    <div className="fdbg-insp-label">什么时候会自动翻开这本？</div>
                    <div className="fdbg-insp-val">{sk.triggerHint}</div>
                  </div>
                  <div className="fdbg-insp-card">
                    <div className="fdbg-insp-label">翻开后会在画布产出什么？</div>
                    <div className="fdbg-insp-val">{sk.canvasOutput}</div>
                  </div>
                  <div className="fdbg-insp-card">
                    <div className="fdbg-insp-label">体量预算</div>
                    <div className="fdbg-insp-val-muted">{sk.budget}（仅按需翻阅时加载，平时 0 占用）</div>
                  </div>
                  {sk.refs.length > 0 && (
                    <div className="fdbg-insp-card">
                      <div className="fdbg-insp-label">细分专项章节（点击可直接放大阅读）</div>
                      <div className="fdbg-insp-list">
                        {sk.refs.map((r) => (
                          <button
                            key={r.id}
                            type="button"
                            className="fdbg-insp-ref-btn"
                            onClick={() => openSkillLibraryReader(r.id)}
                          >
                            <span className="fdbg-pill is-bright">{r.id}</span>
                            <span className="fdbg-insp-ref-text">{r.label}</span>
                            <Maximize2 size={12} />
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )
            })()
          ) : inspectedNode === 'l0' || inspectedNode === 'l0_out' ? (
            <>
              <div className="fdbg-insp-card">
                <div className="fdbg-insp-label">这关干什么用？</div>
                <div className="fdbg-insp-val">遇到纯确定性的画布手势，浏览器本地直接拦截执行（&lt;10ms、不花钱），没命中才放行给后端模型。</div>
              </div>
              <div className="fdbg-insp-list">
                {L0_RULES.map((r) => (
                  <div key={r.group} className="fdbg-insp-card">
                    <div className="fdbg-insp-label">{r.group}</div>
                    <div className="fdbg-insp-val">{r.pattern}</div>
                  </div>
                ))}
              </div>
            </>
          ) : inspectedNode === 'l1' || inspectedNode === 'l1_out' ? (
            <>
              <div className="fdbg-insp-card">
                <div className="fdbg-insp-label">这关干什么用？</div>
                <div className="fdbg-insp-val">
                  用轻快便宜的 <strong>{topology?.defaultFastModel || 'qwen4-35b-a3b'}</strong> 处理纯机械操作（连线、改时长、删卡）。一旦发现需要创意构思、写分镜或修片，立刻转交给强模型导演。
                </div>
              </div>
              {hasPromptTab && (
                <button
                  type="button"
                  className="fdbg-cta-primary"
                  onClick={() => openSystemPromptReader('fastOps')}
                >
                  <BookOpen size={14} />
                  <span>放大阅读线上快模型提示词（{inspectedPromptText.length} 字）</span>
                </button>
              )}
            </>
          ) : inspectedNode === 'l2' || inspectedNode === 'l2_out' ? (
            <>
              {hasPromptTab && (
                <button
                  type="button"
                  className="fdbg-cta-primary"
                  onClick={() => openSystemPromptReader('director')}
                >
                  <BookOpen size={14} />
                  <span>放大阅读线上导演系统提示词（{inspectedPromptText.length} 字）</span>
                </button>
              )}
              <div className="fdbg-insp-card">
                <div className="fdbg-insp-label">线上导演模型</div>
                <div className="fdbg-insp-val">
                  <strong>{topology?.deepModel || '加载中…'}</strong> · 负责构思、排分镜、写提示词并把结果直接落成画布卡片。
                </div>
              </div>
              <div className="fdbg-insp-card">
                <div className="fdbg-insp-label">常驻 5 条通用基本功（永远带在脑子里，~180 字）</div>
                <div className="fdbg-insp-list">
                  {CORE_5_LAWS.map((law) => (
                    <div key={law} className="fdbg-insp-val-muted">{law}</div>
                  ))}
                </div>
              </div>
              <div className="fdbg-insp-card">
                <div className="fdbg-insp-label">明确砍掉不塞给 AI 的冗余文件</div>
                <div className="fdbg-insp-list">
                  {EXCLUDED_ITEMS.map((item) => (
                    <div key={item} className="fdbg-insp-val-muted">× {item}</div>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="fdbg-insp-card">
                <div className="fdbg-insp-label">说明</div>
                <div className="fdbg-insp-val">
                  {inspectedNode === 'guard'
                    ? '只有当主模型出现空回复、泄露内部思考或参数出错时才会亮红灯介入补救，正常对话 0 成本不经过。'
                    : '长对话超过一定轮次后，后台把前情浓缩成 ≤350 字的 4 槽备忘录附在输入末尾，既记住前文又不破坏缓存。'}
                </div>
              </div>
              {hasPromptTab && (
                <button
                  type="button"
                  className="fdbg-cta-primary"
                  onClick={() => openSystemPromptReader(inspectedNode === 'memory' ? 'memoryCompact' : 'staticLegacy')}
                >
                  <BookOpen size={14} />
                  <span>放大阅读线上提示词原文（{inspectedPromptText.length} 字）</span>
                </button>
              )}
            </>
          )}
        </div>
      </aside>

      {/* =====================================================================
          LAYER 4 · COLLAPSIBLE BOTTOM DIAGNOSTIC BAR (Step-by-Step Human Story)
          ===================================================================== */}
      <section
        className={`fdbg-dock-bottom fdbg-hud-layer ${bottomOpen ? 'is-open' : 'is-collapsed'} ${bottomExpanded ? 'is-tall' : ''} ${leftOpen ? 'has-left' : ''} ${rightOpen ? 'has-right' : ''}`}
      >
        <div
          className="fdbg-bottom-bar"
          onClick={() => {
            if (!bottomOpen) setBottomOpen(true)
          }}
        >
          <div className="fdbg-bottom-bar-left">
            {mode === 'sandbox' ? (
              <>
                <span className="fdbg-pill is-bright">结论</span>
                <span className="fdbg-bar-headline">{sandboxEval.headlineSummary}</span>
              </>
            ) : selectedSnap ? (
              <>
                <div className="fdbg-pass-pills" onClick={(e) => e.stopPropagation()}>
                  {selectedSnap.passes.map((p, idx) => (
                    <button
                      key={`${selectedSnap.id}_p_${idx}`}
                      type="button"
                      className={`fdbg-pass-pill ${idx === selectedPassIdx ? 'is-active' : ''}`}
                      onClick={() => setSelectedPassIdx(idx)}
                    >
                      {STAGE_LABEL[p.stage] || p.stage}
                    </button>
                  ))}
                </div>
                {liveMetrics && (
                  <span className="fdbg-bar-meta">
                    总耗时 {liveMetrics.totalMs}ms · 缓存命中 {liveMetrics.cachePct}% · 调了 {liveMetrics.parsedTools.length} 个工具
                  </span>
                )}
              </>
            ) : (
              <span className="fdbg-bar-meta">暂无真实对话记录</span>
            )}
          </div>

          <div className="fdbg-bottom-bar-right" onClick={(e) => e.stopPropagation()}>
            {mode === 'live' && bottomOpen && selectedSnap && (
              <>
                <div className="fdbg-mini-seg">
                  {(
                    [
                      ['human', '白话回放'],
                      ['messages', `完整消息 (${activePass?.messages?.length ?? 0})`],
                      ['context', '上下文切片'],
                      ['raw', 'Raw JSON'],
                    ] as Array<[LiveBottomTab, string]>
                  ).map(([k, label]) => (
                    <button
                      key={k}
                      type="button"
                      className={`fdbg-mini-seg-btn ${liveBottomTab === k ? 'is-active' : ''}`}
                      onClick={() => setLiveBottomTab(k)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <CopyButton text={JSON.stringify(selectedSnap, null, 2)} label="复制 JSON" />
              </>
            )}

            {bottomOpen && (
              <button
                type="button"
                className="fdbg-close-btn"
                title={bottomExpanded ? '恢复高度' : '拉高底栏'}
                onClick={() => setBottomExpanded((v) => !v)}
              >
                {bottomExpanded ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
              </button>
            )}
            <button
              type="button"
              className="fdbg-close-btn"
              title={bottomOpen ? '收起底栏' : '展开步骤详情'}
              onClick={() => setBottomOpen((v) => !v)}
            >
              {bottomOpen ? <X size={14} /> : <ChevronUp size={14} />}
            </button>
          </div>
        </div>

        {bottomOpen && (
          <div className="fdbg-bottom-body">
            {mode === 'sandbox' ? (
              <div className="fdbg-sandbox-layout">
                {/* 4-Step Story Timeline */}
                <div className="fdbg-story-grid">
                  {sandboxEval.routeSteps.map((st) => (
                    <div key={st.step} className="fdbg-story-card">
                      <div className="fdbg-story-top">
                        <span className="fdbg-step-idx">{st.step}</span>
                        <strong>{st.title}</strong>
                      </div>
                      <div className="fdbg-story-desc">{st.detail}</div>
                    </div>
                  ))}
                </div>

                {/* Compact Bottom Metrics Row: Budget Bar + Tools + Quick Inspect Input */}
                <div className="fdbg-sandbox-footer-row">
                  <div className="fdbg-budget-strip">
                    <span className="fdbg-strip-label">
                      本轮发给 AI 的体量 <strong>{sandboxEval.budget.reduce((a, b) => a + b.kb, 0).toFixed(1)} KB</strong>
                    </span>
                    <div className="fdbg-meter-bar fdbg-meter-inline">
                      {sandboxEval.budget.map((seg) => {
                        const sum = Math.max(0.1, sandboxEval.budget.reduce((a, b) => a + b.kb, 0))
                        return (
                          <div
                            key={seg.label}
                            className={`fdbg-meter-seg tone-${seg.tone}`}
                            style={{ width: `${Math.max(10, (seg.kb / sum) * 100)}%` }}
                            title={`${seg.label}: ${seg.kb}KB`}
                          />
                        )
                      })}
                    </div>
                    <div className="fdbg-meter-legend">
                      {sandboxEval.budget.map((seg) => (
                        <span key={seg.label} className="fdbg-legend-chip">
                          <span className={`fdbg-swatch tone-${seg.tone}`} />
                          {seg.label} {seg.kb}KB
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="fdbg-head-actions">
                    <button
                      type="button"
                      className="fdbg-inline-action"
                      onClick={() => openSkillLibraryReader(sandboxEval.activeSkillSub || sandboxEval.activeSkill || 's1')}
                    >
                      编辑全部 Skill
                    </button>
                    <button
                      type="button"
                      className="fdbg-inline-action"
                      onClick={() => openSystemPromptReader('director')}
                    >
                      编辑系统提示词
                    </button>
                    <button
                      type="button"
                      className="fdbg-inline-action is-solid"
                      onClick={openAssembledContextReader}
                    >
                      完整上下文预览 →
                    </button>
                  </div>
                </div>
              </div>
            ) : !selectedSnap || !activePass ? (
              <div className="fdbg-panel-empty">暂无抓包记录，在画布发一条指令后此处实时回放</div>
            ) : liveBottomTab === 'human' ? (
              <div className="fdbg-live-human">
                {liveMetrics && (
                  <div className="fdbg-meters-row">
                    <div className="fdbg-meter-card">
                      <div className="fdbg-diag-head">
                        <span>耗时分布</span>
                        <strong>{liveMetrics.totalMs} ms</strong>
                      </div>
                      <div className="fdbg-meter-bar">
                        <div
                          className="fdbg-meter-seg tone-index"
                          style={{
                            width: `${liveMetrics.totalMs > 0 ? Math.max(8, (liveMetrics.ttft / liveMetrics.totalMs) * 100) : 50}%`,
                          }}
                        />
                        <div
                          className="fdbg-meter-seg tone-cached"
                          style={{
                            width: `${liveMetrics.totalMs > 0 ? Math.max(8, (liveMetrics.tailMs / liveMetrics.totalMs) * 100) : 50}%`,
                          }}
                        />
                      </div>
                      <div className="fdbg-meter-legend">
                        <span className="fdbg-legend-chip"><span className="fdbg-swatch tone-index" />首字等待 {liveMetrics.ttft}ms</span>
                        <span className="fdbg-legend-chip"><span className="fdbg-swatch tone-cached" />思考与输出 {liveMetrics.tailMs}ms</span>
                      </div>
                    </div>

                    <div className="fdbg-meter-card">
                      <div className="fdbg-diag-head">
                        <span>Token 与前缀缓存</span>
                        <strong>缓存命中 {liveMetrics.cachePct}%</strong>
                      </div>
                      <div className="fdbg-meter-bar">
                        {(() => {
                          const tot = Math.max(1, liveMetrics.promptTok + liveMetrics.compTok)
                          return (
                            <>
                              <div className="fdbg-meter-seg tone-cached" style={{ width: `${(liveMetrics.cachedTok / tot) * 100}%` }} />
                              <div className="fdbg-meter-seg tone-index" style={{ width: `${(liveMetrics.freshTok / tot) * 100}%` }} />
                              <div className="fdbg-meter-seg tone-pull" style={{ width: `${(liveMetrics.compTok / tot) * 100}%` }} />
                            </>
                          )
                        })()}
                      </div>
                      <div className="fdbg-meter-legend">
                        <span className="fdbg-legend-chip"><span className="fdbg-swatch tone-cached" />缓存 {liveMetrics.cachedTok}</span>
                        <span className="fdbg-legend-chip"><span className="fdbg-swatch tone-index" />新读 {liveMetrics.freshTok}</span>
                        <span className="fdbg-legend-chip"><span className="fdbg-swatch tone-pull" />输出 {liveMetrics.compTok}</span>
                      </div>
                    </div>
                  </div>
                )}

                <div className="fdbg-human-cards">
                  <div className="fdbg-diag-card">
                    <div className="fdbg-diag-head">
                      <span>用户原话与画布现场</span>
                      <strong>项目 #{selectedSnap.projectId}</strong>
                    </div>
                    <div className="fdbg-diag-main">「{selectedSnap.transcript || '(空)'}」</div>
                    <div className="fdbg-diag-foot">{summarizeCanvasDigest(selectedSnap.canvasDigest)}</div>
                    {activePass.handoffReason && (
                      <div className="fdbg-callout">
                        转交理由：{activePass.handoffReason}
                        {activePass.handoffModelReason ? ` · ${activePass.handoffModelReason}` : ''}
                      </div>
                    )}
                    {activePass.errorMsg && (
                      <div className="fdbg-callout is-danger">上游报错：{activePass.errorMsg}</div>
                    )}
                  </div>

                  <div className="fdbg-diag-card">
                    <div className="fdbg-diag-head">
                      <span>实际执行的工具与字幕</span>
                      <strong>{liveMetrics?.parsedTools.length ?? 0} 个工具</strong>
                    </div>
                    {liveMetrics && liveMetrics.parsedTools.length > 0 ? (
                      <div className="fdbg-step-list">
                        {liveMetrics.parsedTools.map((tc, i) => (
                          <div key={`${tc.name}_${i}`} className="fdbg-human-tool">
                            <div className="fdbg-human-tool-name">{tc.name}</div>
                            <div className="fdbg-human-tool-args">
                              {typeof tc.args === 'string'
                                ? tc.args
                                : Object.entries(tc.args)
                                    .slice(0, 5)
                                    .map(([k, v]) => `${k}=${typeof v === 'string' ? v.slice(0, 48) : JSON.stringify(v)}`)
                                    .join(' · ')}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="fdbg-diag-foot">这一步没有调用画布工具</div>
                    )}
                    <div className="fdbg-callout">
                      字幕输出：{activePass.reply || activePass.rawContent || '（仅执行画布动作，无字幕）'}
                    </div>
                  </div>
                </div>
              </div>
            ) : liveBottomTab === 'messages' ? (
              <div className="fdbg-raw-stack">
                {activePass.messages?.map((m, idx) => {
                  const text = formatMessageText(m)
                  return (
                    <details key={idx} className="fdbg-tool-detail" open={m.role !== 'system'}>
                      <summary className="fdbg-tool-summary">
                        <span>
                          <span className="fdbg-pill">{m.role}</span> {m.name || `#${idx + 1}`} · {text.length} 字
                        </span>
                        <div className="fdbg-head-actions" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            className="fdbg-mini-btn is-accent"
                            onClick={() =>
                              openSingleDocReader(
                                `Message #${idx + 1} (${m.role})`,
                                m.role,
                                text,
                                m.name || `发给 ${activePass.model} 的原始消息`,
                              )
                            }
                          >
                            <Maximize2 size={12} />
                            <span>放大</span>
                          </button>
                          <CopyButton text={text} />
                        </div>
                      </summary>
                      <pre className="fdbg-pre">{text}</pre>
                    </details>
                  )
                })}
              </div>
            ) : liveBottomTab === 'context' ? (
              <div className="fdbg-raw-stack">
                {(
                  [
                    ['画布摘要 (Canvas Digest)', selectedSnap.canvasDigest ? JSON.stringify(selectedSnap.canvasDigest, null, 2) : '(无)'],
                    ['前情备忘录 (Session Memory)', selectedSnap.sessionMemory || '(无)'],
                    ['技法与偏好 (Personalization)', selectedSnap.personalizationBlock || '(无)'],
                    ['素材索引 (Material Index)', selectedSnap.materialIndex || '(无)'],
                    ['最近操作 (Recent Actions)', selectedSnap.recentActions?.join('\n') || '(无)'],
                  ] as Array<[string, string]>
                ).map(([title, content]) => (
                  <details key={title} className="fdbg-tool-detail" open={content !== '(无)'}>
                    <summary className="fdbg-tool-summary">
                      <span>{title} · {content.length} 字</span>
                      <div className="fdbg-head-actions" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          className="fdbg-mini-btn is-accent"
                          onClick={() => openSingleDocReader(title, '上下文切片', content)}
                        >
                          <Maximize2 size={12} />
                          <span>放大</span>
                        </button>
                        <CopyButton text={content} />
                      </div>
                    </summary>
                    <pre className="fdbg-pre">{content}</pre>
                  </details>
                ))}
              </div>
            ) : (
              <div className="fdbg-code-box">
                <div className="fdbg-code-head">
                  <span>完整抓包 JSON</span>
                  <div className="fdbg-head-actions">
                    <button
                      type="button"
                      className="fdbg-mini-btn is-accent"
                      onClick={() =>
                        openSingleDocReader('完整抓包 JSON', 'RAW JSON', JSON.stringify(selectedSnap, null, 2))
                      }
                    >
                      <Maximize2 size={12} />
                      <span>放大阅读</span>
                    </button>
                    <CopyButton text={JSON.stringify(selectedSnap, null, 2)} />
                  </div>
                </div>
                <pre className="fdbg-pre">{JSON.stringify(selectedSnap, null, 2)}</pre>
              </div>
            )}
          </div>
        )}
      </section>

      {/* =====================================================================
          LAYER 5 · FULLSCREEN SCROLLABLE & ZOOMABLE DOCUMENT READER / EDITOR MODAL
          ===================================================================== */}
      {reader && (() => {
        const activeTab = reader.tabs.find((t) => t.id === reader.activeId) || reader.tabs[0]
        const editTarget = activeTab?.editTarget
        const liveContent = editTarget
          ? editTarget.kind === 'prompt'
            ? promptDocs[editTarget.id] ?? ''
            : skillDocs[editTarget.id] ?? ''
          : activeTab?.content || ''

        return (
          <div className="fdbg-reader-backdrop fdbg-hud-layer" onClick={() => setReader(null)}>
            <div className="fdbg-reader-modal" onClick={(e) => e.stopPropagation()}>
              <div className="fdbg-reader-head">
                <div className="fdbg-reader-title-wrap">
                  <span className="fdbg-pill is-bright">{activeTab?.badge || '全文'}</span>
                  <div>
                    <div className="fdbg-reader-title">{reader.title}</div>
                    {activeTab?.subtitle && <div className="fdbg-reader-sub">{activeTab.subtitle}</div>}
                  </div>
                </div>
                <div className="fdbg-reader-controls">
                  {editTarget && renderSaveBadge(editTarget.kind, editTarget.id)}
                  <span className="fdbg-reader-meta">{liveContent.length} 字</span>
                  <div className="fdbg-font-ctrl">
                    <button
                      type="button"
                      className="fdbg-mini-btn"
                      title="缩小字号"
                      onClick={() => setReaderFontSize((s) => Math.max(12, s - 1))}
                    >
                      A-
                    </button>
                    <span className="fdbg-font-size">{readerFontSize}px</span>
                    <button
                      type="button"
                      className="fdbg-mini-btn"
                      title="放大字号"
                      onClick={() => setReaderFontSize((s) => Math.min(22, s + 1))}
                    >
                      A+
                    </button>
                  </div>
                  <CopyButton text={liveContent} label="复制全文" />
                  <button
                    type="button"
                    className="fdbg-close-btn"
                    title="关闭 (Esc)"
                    onClick={() => setReader(null)}
                  >
                    <X size={16} />
                  </button>
                </div>
              </div>

              {reader.tabs.length > 1 && (
                <div className="fdbg-reader-tabs">
                  {reader.tabs.map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      className={`fdbg-filter-chip ${tab.id === activeTab?.id ? 'is-active' : ''}`}
                      onClick={() => setReader((prev) => (prev ? { ...prev, activeId: tab.id } : null))}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              )}

              {editTarget ? (
                <div className="fdbg-reader-edit-wrap">
                  <textarea
                    className="fdbg-reader-textarea"
                    style={{ fontSize: `${readerFontSize}px` }}
                    value={liveContent}
                    readOnly={!docsWritable}
                    spellCheck={false}
                    placeholder="直接在此编辑，停笔 0.65 秒或按 Ctrl+S 自动保存到本地源码文件…"
                    onChange={(e) => handleEditDoc(editTarget.kind, editTarget.id, e.target.value)}
                    onBlur={(e) => flushSaveDoc(editTarget.kind, editTarget.id, e.target.value)}
                    onKeyDown={(e) => {
                      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
                        e.preventDefault()
                        flushSaveDoc(editTarget.kind, editTarget.id, e.currentTarget.value)
                      }
                    }}
                  />
                  {editTarget.kind === 'prompt' && editTarget.id === 'director' && modelCapabilityBlock && (
                    <div className="fdbg-editor-note is-modal">
                      注：运行时后端会自动在 director.txt 末尾附带平台模型能力对照表（{modelCapabilityBlock.length} 字），此处编辑的是纯源文件。
                    </div>
                  )}
                </div>
              ) : (
                <div className="fdbg-reader-scroll">
                  <pre className="fdbg-reader-pre" style={{ fontSize: `${readerFontSize}px` }}>
                    {liveContent || '(空)'}
                  </pre>
                </div>
              )}
            </div>
          </div>
        )
      })()}
    </div>
  )
}
