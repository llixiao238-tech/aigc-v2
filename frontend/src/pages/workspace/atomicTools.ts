/* ============================================================================
   工作台正交原子工具契约（唯一真源 TOOL_BASE）
   设计原则：
   1. 按底层模型/引擎机制合并，去掉仅靠提示词或参数区分的伪工具
   2. 一级按目标模态分类：图像 / 视频 / 3D / 音频 / 文本（与全站模态色系一致）
   3. 二级按工具层级显式分隔：生成（含生成式编辑与扩展）/ 专用模型 / 媒体工具
   4. 模型是工具节点的一部分；未接通后端的工具保留占位与前端调参，标注「待接入」
   ============================================================================ */

export type ModalityKind = 'IMAGE' | 'VIDEO' | 'AUDIO' | 'DOCUMENT' | 'EDIT' | '3D'

/** 一级菜单模态分类（5 大目标模态；剪辑台归入 VIDEO 的媒体工具分区） */
export type ToolMenuModality = 'IMAGE' | 'VIDEO' | '3D' | 'AUDIO' | 'DOCUMENT'

/** 二级菜单分区层级（3 层清晰分隔） */
export type ToolSection = 'generate' | 'specialist' | 'utility'

export type ToolTier = 'L2' | 'L1' | 'L0'

export interface AtomicToolDef {
  id: string
  label: string
  /** 一级菜单归属模态 */
  menuModality: ToolMenuModality
  /** 二级菜单所属分区：生成 / 专用模型 / 媒体工具 */
  section: ToolSection
  /** 实际产物模态（多数等于 menuModality；剪辑台为 EDIT） */
  kind: ModalityKind
  tier: ToolTier
  cost: number
  /** 允许接入的源素材模态（用于画布节点拉线 & 素材预览弹窗自动过滤） */
  accepts: ModalityKind[]
  /** 跨模态输入简短提示（如「视频→图」「音视频→文」） */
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

export const TOOL_MENU_MODALITIES: ToolMenuModality[] = ['IMAGE', 'VIDEO', '3D', 'AUDIO', 'DOCUMENT']

export const TOOL_MENU_MODALITY_LABEL: Record<ToolMenuModality, string> = {
  IMAGE: '图像',
  VIDEO: '视频',
  '3D': '3D',
  AUDIO: '音频',
  DOCUMENT: '文本',
}

export const TOOL_SECTIONS: ToolSection[] = ['generate', 'specialist', 'utility']

export const TOOL_SECTION_LABEL: Record<ToolSection, string> = {
  generate: '生成',
  specialist: '专用模型',
  utility: '媒体工具',
}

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
    accepts: ['IMAGE', 'DOCUMENT', '3D'],
    defaultModel: 'qwen-image',
    models: ['qwen-image', 'doubao-seedream-5-0-260128', 'doubao-seedream-5-0-pro-260628'],
    catalogKey: 'image',
    slots: ['提示词', '可选参考图（角色 / 风格 / 草图）'],
    presets: ['文生图', '多图参考', '风格迁移', '角色设定'],
    backendReady: true,
  },
  {
    id: 'image.edit',
    label: '图像编辑 / 扩图',
    menuModality: 'IMAGE',
    section: 'generate',
    kind: 'IMAGE',
    tier: 'L2',
    cost: 20,
    accepts: ['IMAGE'],
    defaultModel: 'doubao-seedream-5-0-pro-260628',
    models: ['doubao-seedream-5-0-pro-260628', 'qwen-image'],
    catalogKey: 'image',
    spatial: true,
    slots: ['底图', '空间蒙版 / 扩图框'],
    presets: ['涂抹重绘', '擦除去物', 'AI 重打光', '智能扩图'],
  },
  {
    id: 'image.upscale',
    label: '图像超分',
    menuModality: 'IMAGE',
    section: 'specialist',
    kind: 'IMAGE',
    tier: 'L1',
    cost: 15,
    accepts: ['IMAGE'],
    defaultModel: 'seedvr-image',
    models: ['seedvr-image', 'magnific-creative'],
    slots: ['底图', '倍率'],
    presets: ['2x 超分', '4x 精修', '去噪修复'],
  },
  {
    id: 'image.matting',
    label: '智能抠图',
    menuModality: 'IMAGE',
    section: 'specialist',
    kind: 'IMAGE',
    tier: 'L1',
    cost: 2,
    accepts: ['IMAGE'],
    defaultModel: 'birefnet-hr',
    models: ['birefnet-hr', 'sam-2.1'],
    slots: ['底图'],
    presets: ['主体去背', '人像发丝', '输出 Alpha 蒙版'],
  },
  {
    id: 'image.control_map',
    label: '结构图提取',
    menuModality: 'IMAGE',
    section: 'specialist',
    kind: 'IMAGE',
    tier: 'L1',
    cost: 2,
    accepts: ['IMAGE', '3D'],
    defaultModel: 'depth-anything-v2',
    models: ['depth-anything-v2', 'dwpose'],
    slots: ['底图'],
    presets: ['深度图', '线稿', '骨骼姿态', '法线'],
  },
  {
    id: 'media.extract_frames',
    label: '视频抽帧',
    menuModality: 'IMAGE',
    section: 'utility',
    kind: 'IMAGE',
    tier: 'L0',
    cost: 0,
    accepts: ['VIDEO', 'EDIT'],
    sourceHint: '视频→图',
    defaultModel: '本地抽帧',
    models: ['本地抽帧'],
    slots: ['视频', '抽帧位置'],
    presets: ['首帧', '尾帧', '等间隔关键帧'],
  },
  {
    id: 'image.crop',
    label: '画面裁切',
    menuModality: 'IMAGE',
    section: 'utility',
    kind: 'IMAGE',
    tier: 'L0',
    cost: 0,
    accepts: ['IMAGE'],
    defaultModel: '本地裁切',
    models: ['本地裁切'],
    slots: ['底图', '目标比例'],
    presets: ['16:9', '9:16', '1:1', '4:3'],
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
    accepts: ['IMAGE', 'VIDEO', 'DOCUMENT', '3D', 'EDIT'],
    defaultModel: 'MiniMax-H3',
    models: ['MiniMax-H3', 'doubao-seedance-2-0-260128', 'wan3.0-video'],
    catalogKey: 'video',
    slots: ['提示词', '可选首帧 / 尾帧 / 参考图 / 续写视频'],
    presets: ['参考驱动', '首帧驱动', '纯文生', '视频续写'],
    backendReady: true,
  },
  {
    id: 'video.edit',
    label: '视频编辑 / 重绘',
    menuModality: 'VIDEO',
    section: 'generate',
    kind: 'VIDEO',
    tier: 'L2',
    cost: 35,
    accepts: ['VIDEO', 'EDIT'],
    defaultModel: 'kling-o1-edit',
    models: ['kling-o1-edit', 'wan-vace', 'runway-aleph'],
    spatial: true,
    slots: ['源视频', '空间蒙版 / 风格参考'],
    presets: ['局部增删改', '全片风格重绘', '运镜重定向'],
  },
  {
    id: 'video.enhance',
    label: '视频增强',
    menuModality: 'VIDEO',
    section: 'specialist',
    kind: 'VIDEO',
    tier: 'L1',
    cost: 35,
    accepts: ['VIDEO', 'EDIT'],
    defaultModel: 'seedvr-2',
    models: ['seedvr-2', 'topaz-video-ai'],
    slots: ['视频', '倍率 / 帧率'],
    presets: ['2x 超分', '4x 超分', '补帧 60fps', '超分 + 补帧'],
  },
  {
    id: 'video.lipsync',
    label: '口型同步',
    menuModality: 'VIDEO',
    section: 'specialist',
    kind: 'VIDEO',
    tier: 'L2',
    cost: 20,
    accepts: ['VIDEO', 'AUDIO', 'EDIT'],
    defaultModel: 'kling-lipsync',
    models: ['kling-lipsync', 'latentsync-1.6'],
    slots: ['人物视频', '驱动音轨'],
    presets: ['对白口型', '旁白配音'],
  },
  {
    id: 'video.character_drive',
    label: '角色驱动 / 替换',
    menuModality: 'VIDEO',
    section: 'specialist',
    kind: 'VIDEO',
    tier: 'L2',
    cost: 45,
    accepts: ['IMAGE', 'VIDEO', 'EDIT'],
    defaultModel: 'wan-animate-2.2',
    models: ['wan-animate-2.2', 'kling-motion'],
    slots: ['角色参考图', '动作表演视频'],
    presets: ['动作迁移', '场景内角色替换'],
  },
  {
    id: 'video.face_swap',
    label: '视频换脸',
    menuModality: 'VIDEO',
    section: 'specialist',
    kind: 'VIDEO',
    tier: 'L1',
    cost: 12,
    accepts: ['IMAGE', 'VIDEO', 'EDIT'],
    defaultModel: 'facefusion-3',
    models: ['facefusion-3'],
    slots: ['目标视频', '人脸参考图'],
    presets: ['单人换脸', '保留光影增强'],
  },
  {
    id: 'video.subtitle',
    label: '字幕烧录',
    menuModality: 'VIDEO',
    section: 'utility',
    kind: 'VIDEO',
    tier: 'L0',
    cost: 0,
    accepts: ['VIDEO', 'DOCUMENT', 'EDIT'],
    defaultModel: 'FFmpeg Subtitle',
    models: ['FFmpeg Subtitle'],
    slots: ['视频', '字幕文档'],
    presets: ['中文字幕', '双语字幕'],
  },
  {
    id: 'video.crop',
    label: '视频裁切 / 重构',
    menuModality: 'VIDEO',
    section: 'utility',
    kind: 'VIDEO',
    tier: 'L0',
    cost: 0,
    accepts: ['VIDEO', 'EDIT'],
    defaultModel: 'FFmpeg Reframe',
    models: ['FFmpeg Reframe'],
    slots: ['视频', '目标画幅'],
    presets: ['9:16 主体居中', '16:9 裁切', '1:1'],
  },
  {
    id: 'edit.timeline',
    label: '送入剪辑台',
    menuModality: 'VIDEO',
    section: 'utility',
    kind: 'EDIT',
    tier: 'L0',
    cost: 0,
    accepts: ['VIDEO', 'AUDIO', 'IMAGE', 'EDIT'],
    defaultModel: '多轨剪辑台',
    models: ['多轨剪辑台'],
    slots: ['多段视频 / 音轨'],
    backendReady: true,
  },

  /* ===================== 3D ===================== */
  {
    id: 'threed.generate',
    label: '3D 生成',
    menuModality: '3D',
    section: 'generate',
    kind: '3D',
    tier: 'L2',
    cost: 25,
    accepts: ['IMAGE', 'DOCUMENT'],
    defaultModel: 'hy-3d-3.1',
    models: ['hy-3d-3.1', 'hy-3d-3.0', 'tripo-2.5'],
    catalogKey: 'threed',
    slots: ['参考图或文本描述'],
    presets: ['图生 3D', '文生 3D', '高精度网格'],
  },

  /* ===================== 音频（AUDIO） ===================== */
  {
    id: 'audio.tts',
    label: '语音合成 (TTS)',
    menuModality: 'AUDIO',
    section: 'generate',
    kind: 'AUDIO',
    tier: 'L2',
    cost: 5,
    accepts: ['DOCUMENT', 'AUDIO'],
    defaultModel: 'minimax-speech-02',
    models: ['minimax-speech-02', 'cosyvoice-2', 'elevenlabs-v3'],
    catalogKey: 'audio',
    slots: ['台本文本', '可选音色参考音频（克隆）'],
    presets: ['旁白', '角色对白', '参考音色克隆'],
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

  /* ===================== 文本（DOCUMENT） ===================== */
  {
    id: 'text.llm',
    label: '大模型 (LLM / VLM)',
    menuModality: 'DOCUMENT',
    section: 'generate',
    kind: 'DOCUMENT',
    tier: 'L2',
    cost: 1,
    accepts: ['DOCUMENT', 'IMAGE', 'VIDEO', 'EDIT'],
    defaultModel: 'deepseek-v4.1-flash',
    models: ['deepseek-v4.1-flash', 'doubao-seed-2.0-mini'],
    catalogKey: 'text',
    slots: ['指令提示词', '可选文本 / 图像 / 视频输入'],
    presets: ['自由指令', '反推提示词', '拆解分镜', '翻译润色', '一致性核查'],
  },
  {
    id: 'audio.asr',
    label: '语音转文字 (ASR)',
    menuModality: 'DOCUMENT',
    section: 'specialist',
    kind: 'DOCUMENT',
    tier: 'L1',
    cost: 1,
    accepts: ['AUDIO', 'VIDEO', 'EDIT'],
    sourceHint: '音视频→文',
    defaultModel: 'sensevoice-large',
    models: ['sensevoice-large', 'whisper-large-v3'],
    slots: ['音频 / 视频'],
    presets: ['带时间码字幕', '纯文本逐字稿', '双语转录'],
  },
]

/** 兼容旧版画布工作流已保存的 toolId，保证老项目无缝打开与运行 */
const LEGACY_TOOL_ID_MAP: Record<string, string> = {
  'image.text2image': 'image.generate',
  'image.sketch': 'image.generate',
  'image.restyle': 'image.generate',
  'image.cover': 'image.generate',
  'script.subject': 'image.generate',
  'script.storyboard': 'image.generate',
  'image.inpaint': 'image.edit',
  'image.reframe': 'image.edit',
  'image.restore': 'image.upscale',
  'media.extract_map': 'image.control_map',
  'media.firstframe': 'media.extract_frames',
  'media.lastframe': 'media.extract_frames',
  'media.keyframes': 'media.extract_frames',
  'video.text2video': 'video.generate',
  'video.i2v': 'video.generate',
  'video.keyframes': 'video.generate',
  'video.boards': 'video.generate',
  'video.extend': 'video.generate',
  'video.effect': 'video.generate',
  'script.to_video': 'video.generate',
  'video.inpaint': 'video.edit',
  'video.restyle': 'video.edit',
  'video.camera': 'video.edit',
  'video.upscale': 'video.enhance',
  'video.motion_transfer': 'video.character_drive',
  'video.reframe': 'video.crop',
  'audio.voice_clone': 'audio.tts',
  'audio.bgm': 'audio.music',
  'audio.master': 'audio.process',
  'audio.fit': 'audio.process',
  'script.shots': 'text.llm',
  'image.to_prompt': 'text.llm',
  'image.caption': 'text.llm',
  'doc.translate': 'text.llm',
  'doc.voice_script': 'text.llm',
  'doc.to_prompt': 'text.llm',
  'doc.to_memory': 'text.llm',
  'qc.consistency': 'text.llm',
  'qc.defect': 'text.llm',
  'qc.safety': 'text.llm',
  'edit.beat': 'edit.timeline',
  'edit.export_ab': 'edit.timeline',
}

export function findToolById(id: string): AtomicToolDef | undefined {
  const canonicalId = LEGACY_TOOL_ID_MAP[id] || id
  return TOOL_BASE.find((t) => t.id === canonicalId)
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
 * 构建「一级模态 × 二级工具层级分区」菜单结构。
 * - 不传 sourceKind：返回全量工具（画布空白处右键 / 底部 + 添加节点）
 * - 传入 sourceKind：仅保留接受该源模态的工具，且优先把与源模态一致的分组排在最前（画布串联下游 / 素材预览工具栏）
 */
export function getToolMenuGroups(sourceKind?: ModalityKind | null): ToolModalityMenuGroup[] {
  const filtered = sourceKind
    ? TOOL_BASE.filter((t) => t.accepts.includes(sourceKind))
    : TOOL_BASE

  const preferredModality: ToolMenuModality | null =
    sourceKind === 'EDIT'
      ? 'VIDEO'
      : sourceKind && TOOL_MENU_MODALITIES.includes(sourceKind as ToolMenuModality)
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
