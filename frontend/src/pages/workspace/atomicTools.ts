/* ============================================================================
   工作台精简工具契约（唯一真源 TOOL_BASE + 处理节点二级工具契约）
   设计原则：
   1. 去掉 3D 与文本工具（文本统一由 Agent 完成），聚焦核心创作模态
   2. 图像 / 视频一级仅保留「生成」与「处理」两类节点，所有处理能力收拢到统一处理节点内切换
   3. 音频暂保持原有 4 个节点；剪辑台独立作为一级入口（承接多轨剪辑、视频抽帧、字幕烧录）
   4. 保留 LEGACY_TOOL_ID_MAP + LEGACY_SUBTOOL_MAP，确保老项目节点无缝映射与展示
   ============================================================================ */

export type ModalityKind = 'IMAGE' | 'VIDEO' | 'AUDIO' | 'DOCUMENT' | 'EDIT' | '3D'

/** 一级菜单模态分类（图像 / 视频 / 音频 / 剪辑台） */
export type ToolMenuModality = 'IMAGE' | 'VIDEO' | 'AUDIO' | 'EDIT'

/** 二级菜单分区层级 */
export type ToolSection = 'generate' | 'specialist' | 'utility'

export type ToolTier = 'L2' | 'L1' | 'L0'

export interface AtomicToolDef {
  id: string
  label: string
  /** 一级菜单归属模态 */
  menuModality: ToolMenuModality
  /** 菜单分组类型：生成 / 处理 / 工具 */
  section: ToolSection
  /** 实际产物模态 */
  kind: ModalityKind
  tier: ToolTier
  cost: number
  /** 允许接入的源素材模态（用于画布节点拉线 & 素材预览弹窗自动过滤） */
  accepts: ModalityKind[]
  /** 简短说明或跨模态提示 */
  sourceHint?: string
  /** 默认模型标识 */
  defaultModel: string
  /** 节点内可选的默认兜底模型列表（若后端返回真实目录会与之合并） */
  models?: string[]
  /** 后端模型目录键名（对应 /agent/models 返回字段） */
  catalogKey?: 'image' | 'video' | 'threed' | 'text' | 'audio'
  /** 是否需要空间涂抹/扩图蒙版浮层 */
  spatial?: boolean
  /** 工具输入槽位说明 */
  slots: string[]
  /** 节点内快捷模式/指令预设 */
  presets?: string[]
  /** 当前阶段后端已真实接通执行 */
  backendReady?: boolean
}

/** 处理节点（image.process / video.process）内置的二级工具定义 */
export interface ProcessSubToolDef {
  id: string
  /** 二级工具独立名称（选中后直接作为节点标题展示，不带「图像处理」前缀） */
  label: string
  /** 左侧细栏悬停短说明 */
  hint: string
  /** 图标键（在 ProcessNodeStudio 中映射到 lucide 图标） */
  icon:
    | 'edit'
    | 'outpaint'
    | 'upscale'
    | 'crop'
    | 'color_grade'
    | 'relight'
    | 'enhance'
    | 'lipsync'
    | 'character_drive'
  tier: ToolTier
  cost: number
  defaultModel: string
  /** 从 MODEL_CATALOG 中检索可选模型时复用的 toolId 列表 */
  modelToolIds: string[]
  /** 是否支持空间涂抹蒙版 */
  spatial?: boolean
  /** 是否属于本地即时处理工具 */
  isLocal?: boolean
  /** 底部主操作按钮文案 */
  actionLabel: string
}

export const MODALITY_COLOR: Record<ModalityKind, string> = {
  IMAGE: '#3a82f6',
  VIDEO: '#4bb8a9',
  AUDIO: '#4bc068',
  DOCUMENT: '#8b5e3c',
  EDIT: '#eb4d98',
  '3D': '#7c5cff',
}

export const MODALITY_SOFT: Record<ModalityKind, string> = {
  IMAGE: '#eef4ff',
  VIDEO: '#ecf8f6',
  AUDIO: '#eef9f1',
  DOCUMENT: '#f5efe9',
  EDIT: '#fdf0f6',
  '3D': '#f2efff',
}

export const MODALITY_LABEL: Record<ModalityKind, string> = {
  IMAGE: '图像',
  VIDEO: '视频',
  AUDIO: '音频',
  DOCUMENT: '文档',
  EDIT: '剪辑',
  '3D': '3D',
}

export const TOOL_MENU_MODALITIES: ToolMenuModality[] = ['IMAGE', 'VIDEO', 'AUDIO', 'EDIT']

export const TOOL_MENU_MODALITY_LABEL: Record<ToolMenuModality, string> = {
  IMAGE: '图像',
  VIDEO: '视频',
  AUDIO: '音频',
  EDIT: '剪辑台',
}

export const TOOL_SECTIONS: ToolSection[] = ['generate', 'specialist', 'utility']

export const TOOL_SECTION_LABEL: Record<ToolSection, string> = {
  generate: '生成',
  specialist: '处理',
  utility: '工具',
}

/** 图像处理节点（image.process）6 个内置二级工具 */
export const IMAGE_PROCESS_SUBTOOLS: ProcessSubToolDef[] = [
  {
    id: 'edit',
    label: '局部编辑',
    hint: '涂抹重绘、擦除去物与局部改图',
    icon: 'edit',
    tier: 'L2',
    cost: 20,
    defaultModel: 'doubao-seedream-5-5-261028',
    modelToolIds: ['image.generate', 'image.edit'],
    spatial: true,
    actionLabel: '应用局部编辑',
  },
  {
    id: 'outpaint',
    label: '智能扩图',
    hint: '按目标比例或倍率自然延展画面边缘',
    icon: 'outpaint',
    tier: 'L2',
    cost: 20,
    defaultModel: 'doubao-seedream-5-5-261028',
    modelToolIds: ['image.generate', 'image.edit'],
    actionLabel: '应用智能扩图',
  },
  {
    id: 'upscale',
    label: '图像超分',
    hint: '2x / 3x / 4x 放大与细节精修',
    icon: 'upscale',
    tier: 'L1',
    cost: 15,
    defaultModel: 'doubao-seedream-5-5-261028',
    modelToolIds: ['image.generate', 'image.upscale'],
    actionLabel: '应用超分',
  },
  {
    id: 'crop',
    label: '画面裁切',
    hint: '按画幅比例裁切与旋转翻转',
    icon: 'crop',
    tier: 'L0',
    cost: 0,
    defaultModel: '本地裁切',
    modelToolIds: ['image.crop'],
    isLocal: true,
    actionLabel: '应用裁切',
  },
  {
    id: 'color_grade',
    label: '调色',
    hint: '参考图迁色或手动曝光/饱和度/色温精调',
    icon: 'color_grade',
    tier: 'L1',
    cost: 4,
    defaultModel: 'doubao-seedream-5-5-261028',
    modelToolIds: ['image.generate', 'image.edit'],
    actionLabel: '应用调色',
  },
  {
    id: 'relight',
    label: '重打光',
    hint: '灯光预设与交互式光源点重塑光影氛围',
    icon: 'relight',
    tier: 'L2',
    cost: 15,
    defaultModel: 'doubao-seedream-5-5-261028',
    modelToolIds: ['image.generate', 'image.edit'],
    actionLabel: '应用重打光',
  },
]

/** 视频处理节点（video.process）5 个内置二级工具 */
export const VIDEO_PROCESS_SUBTOOLS: ProcessSubToolDef[] = [
  {
    id: 'edit',
    label: '视频编辑',
    hint: '涂抹框选或文字指令局部改视频与风格重绘',
    icon: 'edit',
    tier: 'L2',
    cost: 35,
    defaultModel: 'doubao-seedance-2-5-260628',
    modelToolIds: ['video.generate', 'video.edit'],
    spatial: true,
    actionLabel: '应用视频编辑',
  },
  {
    id: 'enhance',
    label: '视频增强',
    hint: '超分放大、60fps 补帧与去闪烁防抖',
    icon: 'enhance',
    tier: 'L1',
    cost: 35,
    defaultModel: 'doubao-seedance-2-5-260628',
    modelToolIds: ['video.generate', 'video.enhance'],
    actionLabel: '应用视频增强',
  },
  {
    id: 'lipsync',
    label: '口型同步',
    hint: '驱动音轨精准对齐人物口型与表情联动（暂未接入云端）',
    icon: 'lipsync',
    tier: 'L2',
    cost: 20,
    defaultModel: 'kling-lipsync',
    modelToolIds: ['video.lipsync'],
    actionLabel: '应用口型同步',
  },
  {
    id: 'character_drive',
    label: '角色驱动 / 换脸',
    hint: '角色替换、动作迁移与视频换脸融合（暂未接入云端）',
    icon: 'character_drive',
    tier: 'L2',
    cost: 45,
    defaultModel: 'wan-animate-2.2',
    modelToolIds: ['video.character_drive', 'video.face_swap'],
    actionLabel: '应用角色驱动',
  },
  {
    id: 'crop',
    label: '画幅重构',
    hint: '可视化裁切画幅、旋转翻转与主体追踪（暂未接入云端，请用剪辑台）',
    icon: 'crop',
    tier: 'L0',
    cost: 0,
    defaultModel: 'FFmpeg Reframe',
    modelToolIds: ['video.crop'],
    isLocal: true,
    actionLabel: '应用画幅重构',
  },
]

export const TOOL_BASE: AtomicToolDef[] = [
  /* ===================== 图像（IMAGE） ===================== */
  {
    id: 'image.generate',
    label: '图像生成',
    menuModality: 'IMAGE',
    section: 'generate',
    kind: 'IMAGE',
    tier: 'L2',
    cost: 10,
    accepts: ['IMAGE', 'DOCUMENT'],
    defaultModel: 'doubao-seedream-5-5-261028',
    models: ['doubao-seedream-5-5-261028', 'qwen-image', 'doubao-seedream-5-0-260128', 'doubao-seedream-5-0-pro-260628'],
    catalogKey: 'image',
    slots: ['提示词', '可选参考图（角色 / 风格 / 草图）'],
    presets: ['文生图', '多图参考', '风格迁移', '角色设定'],
    backendReady: true,
  },
  {
    id: 'image.process',
    label: '图像处理',
    menuModality: 'IMAGE',
    section: 'specialist',
    kind: 'IMAGE',
    tier: 'L2',
    cost: 20,
    accepts: ['IMAGE'],
    sourceHint: '6 项处理',
    defaultModel: 'doubao-seedream-5-5-261028',
    models: ['doubao-seedream-5-5-261028', 'qwen-image'],
    spatial: true,
    slots: ['底图', '二级工具参考输入'],
  },

  /* ===================== 视频（VIDEO） ===================== */
  {
    id: 'video.generate',
    label: '视频生成',
    menuModality: 'VIDEO',
    section: 'generate',
    kind: 'VIDEO',
    tier: 'L2',
    cost: 40,
    accepts: ['IMAGE', 'VIDEO', 'DOCUMENT', 'EDIT'],
    defaultModel: 'MiniMax-H3',
    models: ['MiniMax-H3', 'doubao-seedance-2-0-260128', 'wan3.0-video'],
    catalogKey: 'video',
    slots: ['提示词', '可选首帧 / 尾帧 / 参考图 / 续写视频'],
    presets: ['参考驱动', '首帧驱动', '纯文生', '视频续写'],
    backendReady: true,
  },
  {
    id: 'video.process',
    label: '视频处理',
    menuModality: 'VIDEO',
    section: 'specialist',
    kind: 'VIDEO',
    tier: 'L2',
    cost: 35,
    accepts: ['VIDEO', 'EDIT', 'IMAGE', 'AUDIO'],
    sourceHint: '5 项处理',
    defaultModel: 'doubao-seedance-2-5-260628',
    models: ['doubao-seedance-2-5-260628'],
    spatial: true,
    slots: ['源视频', '二级工具参考输入'],
  },

  /* ===================== 音频（AUDIO · 配音 TTS 已接通 Seed Audio 1.5） ===================== */
  {
    id: 'audio.tts',
    label: '语音合成 (TTS)',
    menuModality: 'AUDIO',
    section: 'generate',
    kind: 'AUDIO',
    tier: 'L2',
    cost: 5,
    accepts: ['DOCUMENT', 'AUDIO'],
    defaultModel: 'doubao-seed-audio-1-5-261128',
    models: ['doubao-seed-audio-1-5-261128'],
    catalogKey: 'audio',
    slots: ['台本文本', '可选音色参考音频'],
    presets: ['旁白', '角色对白'],
    backendReady: true,
  },
  {
    id: 'audio.music',
    label: '音乐生成',
    menuModality: 'AUDIO',
    section: 'generate',
    kind: 'AUDIO',
    tier: 'L2',
    cost: 8,
    accepts: ['DOCUMENT', 'VIDEO', 'EDIT'],
    defaultModel: 'minimax-music-1.5',
    models: ['minimax-music-1.5', 'mureka-o1', 'suno-v4.5'],
    catalogKey: 'audio',
    slots: ['曲风描述 / 歌词', '时长'],
    presets: ['悬疑氛围', '温情配乐', '动作燃向', '纯器乐'],
  },
  {
    id: 'audio.sfx',
    label: '音效生成',
    menuModality: 'AUDIO',
    section: 'generate',
    kind: 'AUDIO',
    tier: 'L2',
    cost: 3,
    accepts: ['DOCUMENT', 'VIDEO', 'EDIT'],
    defaultModel: 'mmaudio-v2',
    models: ['mmaudio-v2', 'elevenlabs-sfx'],
    catalogKey: 'audio',
    slots: ['音效描述或参考视频', '时长'],
    presets: ['环境声', '拟音', '视频自动配音效'],
  },
  {
    id: 'audio.process',
    label: '音频处理',
    menuModality: 'AUDIO',
    section: 'utility',
    kind: 'AUDIO',
    tier: 'L0',
    cost: 0,
    accepts: ['AUDIO', 'VIDEO', 'EDIT'],
    defaultModel: '本地音频引擎',
    models: ['本地音频引擎'],
    slots: ['音频 / 视频音轨'],
    presets: ['智能降噪', '人声伴奏分离', '响度标准化', '时长对齐'],
  },

  /* ===================== 剪辑台（EDIT · 独立一级入口） ===================== */
  {
    id: 'edit.timeline',
    label: '剪辑台',
    menuModality: 'EDIT',
    section: 'utility',
    kind: 'EDIT',
    tier: 'L0',
    cost: 0,
    accepts: ['VIDEO', 'AUDIO', 'IMAGE', 'EDIT'],
    sourceHint: '抽帧 / 字幕 / 成片',
    defaultModel: '多轨剪辑台',
    models: ['多轨剪辑台'],
    slots: ['多段视频 / 音轨 / 字幕'],
    backendReady: true,
  },
]

/** 兼容旧版画布工作流已保存的 toolId，保证老项目无缝打开与定位到对应二级工具 */
const LEGACY_TOOL_ID_MAP: Record<string, string> = {
  // 图像生成
  'image.text2image': 'image.generate',
  'image.sketch': 'image.generate',
  'image.restyle': 'image.generate',
  'image.cover': 'image.generate',
  'script.subject': 'image.generate',
  'script.storyboard': 'image.generate',
  // 图像处理（原各独立图像编辑/专用/工具节点 → 统一 image.process）
  'image.edit': 'image.process',
  'image.inpaint': 'image.process',
  'image.reframe': 'image.process',
  'image.upscale': 'image.process',
  'image.restore': 'image.process',
  'image.matting': 'image.process',
  'image.crop': 'image.process',
  'image.control_map': 'image.process',
  'media.extract_map': 'image.process',
  // 视频生成
  'video.text2video': 'video.generate',
  'video.i2v': 'video.generate',
  'video.keyframes': 'video.generate',
  'video.boards': 'video.generate',
  'video.extend': 'video.generate',
  'video.effect': 'video.generate',
  'script.to_video': 'video.generate',
  // 视频处理（原各独立视频编辑/专用/裁切节点 → 统一 video.process）
  'video.edit': 'video.process',
  'video.inpaint': 'video.process',
  'video.restyle': 'video.process',
  'video.camera': 'video.process',
  'video.enhance': 'video.process',
  'video.upscale': 'video.process',
  'video.lipsync': 'video.process',
  'video.character_drive': 'video.process',
  'video.motion_transfer': 'video.process',
  'video.face_swap': 'video.process',
  'video.crop': 'video.process',
  'video.reframe': 'video.process',
  // 抽帧与字幕烧录统一收敛至剪辑台
  'media.extract_frames': 'edit.timeline',
  'media.firstframe': 'edit.timeline',
  'media.lastframe': 'edit.timeline',
  'media.keyframes': 'edit.timeline',
  'video.subtitle': 'edit.timeline',
  'edit.beat': 'edit.timeline',
  'edit.export_ab': 'edit.timeline',
  // 音频
  'audio.voice_clone': 'audio.tts',
  'audio.bgm': 'audio.music',
  'audio.master': 'audio.process',
  'audio.fit': 'audio.process',
}

/** 旧独立处理节点 ID → 对应新二级工具 ID */
const LEGACY_SUBTOOL_MAP: Record<string, string> = {
  'image.edit': 'edit',
  'image.inpaint': 'edit',
  'image.reframe': 'outpaint',
  'image.upscale': 'upscale',
  'image.restore': 'upscale',
  'image.matting': 'edit',
  'image.crop': 'crop',
  'image.control_map': 'edit',
  'media.extract_map': 'edit',
  'video.edit': 'edit',
  'video.inpaint': 'edit',
  'video.restyle': 'edit',
  'video.camera': 'edit',
  'video.enhance': 'enhance',
  'video.upscale': 'enhance',
  'video.lipsync': 'lipsync',
  'video.character_drive': 'character_drive',
  'video.motion_transfer': 'character_drive',
  'video.face_swap': 'character_drive',
  'video.crop': 'crop',
  'video.reframe': 'crop',
}

export function canonicalToolId(id?: string | null): string {
  if (!id) return ''
  return LEGACY_TOOL_ID_MAP[id] || id
}

export function findToolById(id: string): AtomicToolDef | undefined {
  const canonical = canonicalToolId(id)
  return TOOL_BASE.find((t) => t.id === canonical)
}

/** 判断节点是否为统一处理节点（含兼容的老独立处理节点 ID） */
export function isProcessTool(toolId?: string | null): boolean {
  const c = canonicalToolId(toolId)
  return c === 'image.process' || c === 'video.process'
}

export function getProcessSubTools(toolId?: string | null): ProcessSubToolDef[] {
  const c = canonicalToolId(toolId)
  if (c === 'image.process') return IMAGE_PROCESS_SUBTOOLS
  if (c === 'video.process') return VIDEO_PROCESS_SUBTOOLS
  return []
}

export function resolveLegacySubTool(toolId?: string | null): string | undefined {
  if (!toolId) return undefined
  return LEGACY_SUBTOOL_MAP[toolId]
}

/** 解析处理节点当前选中的二级工具（默认选中第 1 个） */
export function resolveProcessSubTool(
  toolId?: string | null,
  extraSubTool?: unknown,
): ProcessSubToolDef | undefined {
  const list = getProcessSubTools(toolId)
  if (!list.length) return undefined
  const want =
    (typeof extraSubTool === 'string' && extraSubTool) ||
    resolveLegacySubTool(toolId) ||
    list[0].id
  return list.find((s) => s.id === want) || list[0]
}

/** 判断标题是否为系统默认工具标题（用于切换二级工具时自动更新标题，不覆盖用户手动重命名） */
export function isDefaultProcessTitle(title: string): boolean {
  const t = title.trim()
  if (!t || t === '图像处理' || t === '视频处理') return true
  if (IMAGE_PROCESS_SUBTOOLS.some((s) => s.label === t)) return true
  if (VIDEO_PROCESS_SUBTOOLS.some((s) => s.label === t)) return true
  return false
}

export interface ToolSectionGroup {
  section: ToolSection
  label: string
  items: AtomicToolDef[]
}

export interface ToolModalityMenuGroup {
  modality: ToolMenuModality
  label: string
  color: string
  soft: string
  totalCount: number
  sections: ToolSectionGroup[]
}

/**
 * 构建一级模态分组清单（单层直选菜单与素材预览面板共用）。
 * - 不传 sourceKind：返回全量工具（画布空白右键 / 底部 + 添加节点）
 * - 传入 sourceKind：仅保留接受该源模态的工具，且优先把与源模态一致的分组排在最前
 */
export function getToolMenuGroups(sourceKind?: ModalityKind | null): ToolModalityMenuGroup[] {
  const filtered = sourceKind
    ? TOOL_BASE.filter((t) => t.accepts.includes(sourceKind))
    : TOOL_BASE

  const preferredModality: ToolMenuModality | null =
    sourceKind && TOOL_MENU_MODALITIES.includes(sourceKind as ToolMenuModality)
      ? (sourceKind as ToolMenuModality)
      : null

  const orderedModalities = preferredModality
    ? [preferredModality, ...TOOL_MENU_MODALITIES.filter((m) => m !== preferredModality)]
    : TOOL_MENU_MODALITIES

  return orderedModalities
    .map((modality) => {
      const modItems = filtered.filter((t) => t.menuModality === modality)
      const sections: ToolSectionGroup[] = TOOL_SECTIONS.map((section) => ({
        section,
        label: TOOL_SECTION_LABEL[section],
        items: modItems.filter((t) => t.section === section),
      })).filter((g) => g.items.length > 0)

      return {
        modality,
        label: TOOL_MENU_MODALITY_LABEL[modality],
        color: MODALITY_COLOR[modality],
        soft: MODALITY_SOFT[modality],
        totalCount: modItems.length,
        sections,
      }
    })
    .filter((g) => g.totalCount > 0)
}
