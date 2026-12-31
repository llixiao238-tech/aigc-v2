/* ============================================================================
   工作台主流模型目录 + 品牌专属 SVG 图标（国内为主 + 精选海外标杆）
   用于：
   1. 画布右键三级菜单（模态 → 工具 → 模型）
   2. 画布工具节点模型选择下拉（附 Krea 风格模型简介预览卡）
   3. 节点顶栏与收起态品牌图标标识
   ============================================================================ */
import React from 'react'
import { resolveMediaUrl } from '../../lib/mediaUrl'
import type { ModalityKind } from './atomicTools'
import type { VideoGenMode } from './types'

export type ModelVendor =
  | 'bytedance'
  | 'alibaba'
  | 'kuaishou'
  | 'minimax'
  | 'tencent'
  | 'vidu'
  | 'deepseek'
  | 'moonshot'
  | 'zhipu'
  | 'kunlun'
  | 'vast'
  | 'openai'
  | 'google'
  | 'nanobanana'
  | 'bfl'
  | 'runway'
  | 'suno'
  | 'elevenlabs'
  | 'topaz'
  | 'opensource'
  | 'local'

export interface ModelCatalogItem {
  id: string
  name: string
  shortName?: string
  vendor: ModelVendor
  vendorLabel: string
  /** 适配的工具 ID 列表 */
  toolIds: string[]
  outputKind: ModalityKind
  summary: string
  eta: string
  cost: number
  /** 画幅 / 时长 / 格式范围 */
  formatSpec: string
  /** 分辨率 / 帧率 / 精度档位 */
  qualitySpec: string
  /** 多模态输入能力描述（例如「最多 8 张参考图」「首尾帧 + 原生音频」） */
  multimodalSpec: string
  /** 特色标签 */
  badges?: string[]
  /** 是否已在当前平台后端真实接通 */
  backendReady?: boolean
  /** 底部 3 张示例预览图（本地静态资源路径，零外链断图） */
  samples: [string, string, string]
}

/* 经视觉核查无水印、无广告文字的本地高质感图库 */
const IMG = {
  wabi: '/craft-assets/wabi-architecture-light.jpg',
  silk: '/craft-assets/obsidian-metallic-silk.jpg',
  filmstrip: '/skill-covers/e2868b61a94e52f5a48b0b18973a4154.webp',
  portraitVinyl: '/skill-covers/b5669868116b4c6fbdafb2dc19a89d34.webp',
  chongqing: '/skill-covers/63f35743a86ea3c79367f264c8cf8b6d.webp',
  fisherman: '/skill-covers/cbfdcad70ec84f529b9feb3993096f86.webp',
  greenhouse: '/skill-covers/919cebc879fa4cfab5bd4e6157dfee4b.webp',
  oilCat: '/skill-covers/e0f19b18a3738b18041743ee7bb0b831.webp',
  fisheyeAnime: '/skill-covers/7b11102f9efca203529f923421a14136.webp',
  mecha: '/skill-covers/44683898735b1205d5e0d31e86c54895.webp',
  fourSeasons: '/skill-covers/a05c5f3f3dfa4d83900c09100f2e54dd.webp',
  pixelAdv: '/skill-covers/8b23f3fed08416555c438ef8b1868efc.webp',
} as const

export const MODEL_CATALOG: ModelCatalogItem[] = [
  /* ===================== 图像生成（国内主力 + 国外标杆） ===================== */
  {
    id: 'doubao-seedream-5-5-261028',
    name: '即梦 Seedream 5.5',
    shortName: 'Seedream 5.5',
    vendor: 'bytedance',
    vendorLabel: 'Tokengine 网关 · 字节跳动',
    toolIds: ['image.generate'],
    outputKind: 'IMAGE',
    summary: '字节最新图像模型，中文海报排版与多图主体参考更强，支持 1K-2K 输出与参考图生图。',
    eta: '约 9 秒',
    cost: 12,
    formatSpec: '16:9、9:16、1:1、4:3...',
    qualitySpec: '1K、2K',
    multimodalSpec: '最多 4 张参考图',
    badges: ['平台默认', '文字精准'],
    backendReady: true,
    samples: [IMG.chongqing, IMG.portraitVinyl, IMG.fourSeasons],
  },
  {
    id: 'doubao-seedream-5-0-260128',
    name: '即梦 Seedream 5.0',
    shortName: 'Seedream 5.0',
    vendor: 'bytedance',
    vendorLabel: '火山方舟 · 字节跳动',
    toolIds: ['image.generate'],
    outputKind: 'IMAGE',
    summary: '字节跳动旗舰图像生成模型，擅长电影光影、中文海报排版与多图主体参考。',
    eta: '约 8 秒',
    cost: 10,
    formatSpec: '自动、16:9、9:16、1:1...',
    qualitySpec: '1K、2K',
    multimodalSpec: '最多 6 张参考图',
    badges: ['国内旗舰', '文字精准'],
    samples: [IMG.chongqing, IMG.portraitVinyl, IMG.fourSeasons],
  },
  {
    id: 'doubao-seedream-5-0-pro-260628',
    name: '即梦 Seedream 5.0 Pro',
    shortName: 'Seedream Pro',
    vendor: 'bytedance',
    vendorLabel: '火山方舟 · 字节跳动',
    toolIds: ['image.generate', 'image.edit'],
    outputKind: 'IMAGE',
    summary: '高精度影视级出图与局部精修模型，支持细腻皮肤纹理、重打光与智能扩图。',
    eta: '约 12 秒',
    cost: 15,
    formatSpec: '自动、16:9、4:5、21:9...',
    qualitySpec: '1K、2K、4K',
    multimodalSpec: '最多 8 张参考图 + 蒙版',
    badges: ['4K 精绘', '局部重绘'],
    samples: [IMG.fisherman, IMG.wabi, IMG.greenhouse],
  },
  {
    id: 'qwen-image',
    name: '通义 Qwen-Image',
    shortName: 'Qwen-Image',
    vendor: 'alibaba',
    vendorLabel: '阿里云 · 通义万相',
    toolIds: ['image.generate'],
    outputKind: 'IMAGE',
    summary: '通义千问多模态生图引擎，原生理解复杂中文分镜描述与精准双语文字渲染。',
    eta: '约 6 秒',
    cost: 8,
    formatSpec: '16:9、9:16、1:1、4:3...',
    qualitySpec: '1K、2K',
    multimodalSpec: '最多 4 张参考图',
    badges: ['高性价比', '中文渲染'],
    backendReady: true,
    samples: [IMG.greenhouse, IMG.chongqing, IMG.oilCat],
  },
  {
    id: 'kling-kolors-2.1',
    name: '可灵 Kolors 2.1',
    shortName: 'Kolors 2.1',
    vendor: 'kuaishou',
    vendorLabel: '快手 · 可灵',
    toolIds: ['image.generate'],
    outputKind: 'IMAGE',
    summary: '专精东方人像质感、国风服饰与短剧角色三视图的高美学图像模型。',
    eta: '约 10 秒',
    cost: 10,
    formatSpec: '16:9、9:16、3:4、1:1',
    qualitySpec: '1K、2K',
    multimodalSpec: '最多 4 张角色/风格图',
    badges: ['东方审美', '人像质感'],
    samples: [IMG.fourSeasons, IMG.portraitVinyl, IMG.oilCat],
  },
  {
    id: 'hunyuan-image-3.0',
    name: '混元图像 3.0',
    shortName: '混元 3.0',
    vendor: 'tencent',
    vendorLabel: '腾讯混元',
    toolIds: ['image.generate'],
    outputKind: 'IMAGE',
    summary: '原生中文长提示词理解与超写实光影架构，适合概念设定与商业静物。',
    eta: '约 9 秒',
    cost: 10,
    formatSpec: '16:9、9:16、1:1、4:3',
    qualitySpec: '1K、2K',
    multimodalSpec: '最多 4 张参考图',
    badges: ['写实光影'],
    samples: [IMG.wabi, IMG.silk, IMG.chongqing],
  },
  {
    id: 'nano-banana-pro',
    name: 'Nano Banana Pro',
    shortName: 'Nano Banana',
    vendor: 'nanobanana',
    vendorLabel: 'Google DeepMind',
    toolIds: ['image.generate', 'image.edit'],
    outputKind: 'IMAGE',
    summary: '超强多图主体一致性与自然语言局部编辑能力，适合连续分镜与角色锁脸。',
    eta: '约 7 秒',
    cost: 16,
    formatSpec: '自动、1:1、16:9、4:5...',
    qualitySpec: '1K、2K、4K',
    multimodalSpec: '最多 10 个图像提示',
    badges: ['一致性标杆', '海外主流'],
    samples: [IMG.portraitVinyl, IMG.fourSeasons, IMG.fisheyeAnime],
  },
  {
    id: 'gpt-image-1.5',
    name: 'GPT Image 1.5',
    shortName: 'GPT Image',
    vendor: 'openai',
    vendorLabel: 'OpenAI',
    toolIds: ['image.generate', 'image.edit'],
    outputKind: 'IMAGE',
    summary: '极强复杂空间构图与多轮语义编辑能力，支持精准信息图、角色设定与改图。',
    eta: '约 18 秒',
    cost: 20,
    formatSpec: '自动、1:1、3:2、2:3',
    qualitySpec: '1K、2K HD',
    multimodalSpec: '最多 8 个图像提示 + 蒙版',
    badges: ['指令遵循', '海外主流'],
    samples: [IMG.oilCat, IMG.pixelAdv, IMG.greenhouse],
  },
  {
    id: 'flux-kontext-pro',
    name: 'FLUX Kontext Pro',
    shortName: 'FLUX Kontext',
    vendor: 'bfl',
    vendorLabel: 'Black Forest Labs',
    toolIds: ['image.generate', 'image.edit'],
    outputKind: 'IMAGE',
    summary: '写实摄影颗粒与上下文精准局部编辑，保持人物身份与场景光影稳定不变。',
    eta: '约 11 秒',
    cost: 14,
    formatSpec: '16:9、4:5、1:1、21:9',
    qualitySpec: '1K、2K',
    multimodalSpec: '最多 4 张上下文参考图',
    badges: ['胶片摄影'],
    samples: [IMG.fisherman, IMG.wabi, IMG.silk],
  },

  /* ===================== 图像编辑专用 ===================== */
  {
    id: 'qwen-image-edit',
    name: '通义 Qwen-Image Edit',
    shortName: 'Qwen Edit',
    vendor: 'alibaba',
    vendorLabel: '阿里云 · 通义',
    toolIds: ['image.edit'],
    outputKind: 'IMAGE',
    summary: '针对中文海报改字、去物擦除、材质替换优化的指令式图像编辑模型。',
    eta: '约 8 秒',
    cost: 12,
    formatSpec: '跟随底图、自由扩图',
    qualitySpec: '1K、2K',
    multimodalSpec: '底图 + 空间蒙版 / 指令',
    badges: ['精准改字'],
    samples: [IMG.greenhouse, IMG.chongqing, IMG.wabi],
  },

  /* ===================== 图像专用模型 ===================== */
  {
    id: 'seedvr-image',
    name: 'SeedVR 图像超分',
    shortName: 'SeedVR',
    vendor: 'bytedance',
    vendorLabel: '字节跳动 Seed',
    toolIds: ['image.upscale'],
    outputKind: 'IMAGE',
    summary: '扩散先验驱动的高保真细节超分，自然补全皮肤毛孔、织物与建筑纹理。',
    eta: '约 10 秒',
    cost: 12,
    formatSpec: '保持原画幅',
    qualitySpec: '2x、4x（最高 8K）',
    multimodalSpec: '单张底图 + 细节强度',
    badges: ['细节重塑'],
    samples: [IMG.fisherman, IMG.greenhouse, IMG.wabi],
  },
  {
    id: 'magnific-creative',
    name: 'Magnific 创意精修',
    shortName: 'Magnific',
    vendor: 'bfl',
    vendorLabel: 'Magnific AI',
    toolIds: ['image.upscale'],
    outputKind: 'IMAGE',
    summary: '创意重绘级超分放大，可按创意滑块重塑材质质感与电影光影层次。',
    eta: '约 18 秒',
    cost: 18,
    formatSpec: '保持原画幅',
    qualitySpec: '2x、4x',
    multimodalSpec: '底图 + 引导词',
    samples: [IMG.silk, IMG.fisherman, IMG.oilCat],
  },
  {
    id: 'birefnet-hr',
    name: 'BiRefNet HR',
    shortName: 'BiRefNet',
    vendor: 'opensource',
    vendorLabel: '开源视觉模型',
    toolIds: ['image.matting'],
    outputKind: 'IMAGE',
    summary: '高分辨率双向精炼抠图网络，精准保留人物发丝、薄纱与玻璃边缘。',
    eta: '约 3 秒',
    cost: 2,
    formatSpec: '透明 PNG / Alpha',
    qualitySpec: '2K 边缘精度',
    multimodalSpec: '单张底图输入',
    badges: ['发丝级'],
    samples: [IMG.portraitVinyl, IMG.mecha, IMG.fourSeasons],
  },
  {
    id: 'sam-2.1',
    name: 'SAM 2.1 分割',
    shortName: 'SAM 2.1',
    vendor: 'opensource',
    vendorLabel: 'Meta Segment Anything',
    toolIds: ['image.matting'],
    outputKind: 'IMAGE',
    summary: '通用任意目标分割模型，支持按点选或主体语义精准提取独立蒙版层。',
    eta: '约 3 秒',
    cost: 2,
    formatSpec: 'PNG / 多层蒙版',
    qualitySpec: '像素级边界',
    multimodalSpec: '底图 + 目标提示',
    samples: [IMG.greenhouse, IMG.mecha, IMG.chongqing],
  },
  {
    id: 'depth-anything-v2',
    name: 'Depth Anything V2',
    shortName: 'Depth V2',
    vendor: 'opensource',
    vendorLabel: '视觉结构预处理器',
    toolIds: ['image.control_map'],
    outputKind: 'IMAGE',
    summary: '高精度单目深度估计，产出干净灰阶景深图，用于锁构图与 3D 视差控制。',
    eta: '约 2 秒',
    cost: 2,
    formatSpec: '16-bit 深度 / 法线',
    qualitySpec: '最高 2K',
    multimodalSpec: '底图 / 3D 视口截图',
    samples: [IMG.wabi, IMG.chongqing, IMG.silk],
  },
  {
    id: 'dwpose',
    name: 'DWPose 姿态 / 线稿',
    shortName: 'DWPose',
    vendor: 'opensource',
    vendorLabel: '姿态与线稿估计',
    toolIds: ['image.control_map'],
    outputKind: 'IMAGE',
    summary: '全身骨骼、手部关键点与精细线稿提取，为下游生图和角色驱动锁姿态。',
    eta: '约 2 秒',
    cost: 2,
    formatSpec: '骨骼 / 线稿图',
    qualitySpec: '最高 2K',
    multimodalSpec: '人物图 / 分镜草图',
    samples: [IMG.fourSeasons, IMG.fisheyeAnime, IMG.mecha],
  },

  /* ===================== 视频生成（国内旗舰矩阵 + 国外标杆） ===================== */
  {
    id: 'MiniMax-H3',
    name: '海螺 MiniMax H3',
    shortName: 'MiniMax H3',
    vendor: 'minimax',
    vendorLabel: '优云智算 · MiniMax',
    toolIds: ['video.generate'],
    outputKind: 'VIDEO',
    summary: '海螺视频旗舰，电影级人物微表情、自然物理运动与专业导演运镜控制。',
    eta: '约 45 秒',
    cost: 40,
    formatSpec: '16:9、9:16、1:1 · 5-10s',
    qualitySpec: '768P、1080P、4K',
    multimodalSpec: '首尾帧 + 多图主体参考',
    badges: ['已接通', '运镜稳'],
    backendReady: true,
    samples: [IMG.filmstrip, IMG.portraitVinyl, IMG.chongqing],
  },
  {
    id: 'minimax-h3-lite',
    name: '海螺 MiniMax H3 Lite',
    shortName: 'H3 Lite',
    vendor: 'minimax',
    vendorLabel: '优云智算 · MiniMax',
    toolIds: ['video.generate'],
    outputKind: 'VIDEO',
    summary: '海螺 H3 轻量档，成本更低、出片快，适合分镜动态草稿与快速验证。',
    eta: '约 30 秒',
    cost: 28,
    formatSpec: '16:9、9:16、1:1 · 4-30s',
    qualitySpec: '480P、768P、1080P、2K、4K',
    multimodalSpec: '首尾帧 + 多图主体参考',
    badges: ['已接通', '高性价比'],
    backendReady: true,
    samples: [IMG.filmstrip, IMG.portraitVinyl, IMG.chongqing],
  },
  {
    id: 'doubao-seedance-2-0-260128',
    name: '即梦 Seedance 2.0',
    shortName: 'Seedance 2.0',
    vendor: 'bytedance',
    vendorLabel: '火山方舟 · 字节跳动',
    toolIds: ['video.generate'],
    outputKind: 'VIDEO',
    summary: '支持多镜头连续叙事与原生音画同步的影视级视频大模型，节奏表现极佳。',
    eta: '约 35 秒',
    cost: 45,
    formatSpec: '16:9、9:16、21:9 · 5-10s',
    qualitySpec: '720P、1080P、2K',
    multimodalSpec: '首尾帧 + 多图 + 音频参考',
    badges: ['多镜头'],
    samples: [IMG.chongqing, IMG.filmstrip, IMG.fisheyeAnime],
  },
  {
    id: 'wan3.0-video-prime',
    name: '通义万相 Wan 3.0 Prime',
    shortName: '万相 3.0',
    vendor: 'alibaba',
    vendorLabel: '阿里云 · 通义万相',
    toolIds: ['video.generate'],
    outputKind: 'VIDEO',
    summary: '中文场景、武侠国风与复杂大幅度动作表现突出，支持首尾帧精准过渡。',
    eta: '约 40 秒',
    cost: 42,
    formatSpec: '16:9、9:16 · 5-10s',
    qualitySpec: '720P、1080P',
    multimodalSpec: '首尾帧 + 参考图 + 原生声',
    badges: ['已接通', '动作幅度大'],
    backendReady: true,
    samples: [IMG.fourSeasons, IMG.oilCat, IMG.filmstrip],
  },
  {
    id: 'wan3.0-video',
    name: '通义万相 Wan 3.0',
    shortName: '万相 3.0',
    vendor: 'alibaba',
    vendorLabel: 'Tokengine 网关 · 通义万相',
    toolIds: ['video.generate'],
    outputKind: 'VIDEO',
    summary: '万相 3.0 标准档，中文场景与国风动作稳定，支持文生与首帧图生，2-30 秒。',
    eta: '约 40 秒',
    cost: 36,
    formatSpec: '16:9、9:16、1:1、4:3、3:4 · 2-30s',
    qualitySpec: '480P、720P、1080P',
    multimodalSpec: '首帧图 + 文本',
    badges: ['已接通'],
    backendReady: true,
    samples: [IMG.fourSeasons, IMG.oilCat, IMG.filmstrip],
  },
  {
    id: 'doubao-seedance-2-6-261215',
    name: '即梦 Seedance 2.6',
    shortName: 'Seedance 2.6',
    vendor: 'bytedance',
    vendorLabel: 'Tokengine 网关 · 字节跳动',
    toolIds: ['video.generate'],
    outputKind: 'VIDEO',
    summary: '字节旗舰视频模型，画质与运镜物理感全面升级，支持文生、首尾帧与多模态参考，4-30 秒。',
    eta: '约 50 秒',
    cost: 52,
    formatSpec: '16:9、9:16、1:1、21:9 · 4-30s',
    qualitySpec: '480P、720P、1080P、4K',
    multimodalSpec: '首尾帧 + 参考图/视频 + 文本',
    badges: ['已接通', '旗舰'],
    backendReady: true,
    samples: [IMG.chongqing, IMG.filmstrip, IMG.fisheyeAnime],
  },
  {
    id: 'doubao-seedance-2-6-flash-261215',
    name: '即梦 Seedance 2.6 Flash',
    shortName: 'Seedance 2.6 Flash',
    vendor: 'bytedance',
    vendorLabel: 'Tokengine 网关 · 字节跳动',
    toolIds: ['video.generate'],
    outputKind: 'VIDEO',
    summary: 'Seedance 2.6 极速轻量版，出片更快、成本更低，适合分镜草稿与高频迭代，4-30 秒。',
    eta: '约 30 秒',
    cost: 34,
    formatSpec: '16:9、9:16、1:1、21:9 · 4-30s',
    qualitySpec: '480P、720P、1080P',
    multimodalSpec: '首尾帧 + 参考图/视频 + 文本',
    badges: ['已接通', '极速'],
    backendReady: true,
    samples: [IMG.filmstrip, IMG.chongqing, IMG.fisheyeAnime],
  },
  {
    id: 'doubao-seedance-2-5-260628',
    name: '即梦 Seedance 2.5',
    shortName: 'Seedance 2.5',
    vendor: 'bytedance',
    vendorLabel: 'Tokengine 网关 · 字节跳动',
    toolIds: ['video.generate'],
    outputKind: 'VIDEO',
    summary: '字节最新视频模型，多镜头叙事与物理运动更稳，支持 4-30 秒与首帧图生。',
    eta: '约 45 秒',
    cost: 46,
    formatSpec: '16:9、9:16、1:1、21:9 · 4-30s',
    qualitySpec: '标准 / 高清',
    multimodalSpec: '首帧图 + 文本',
    badges: ['已接通', '多镜头'],
    backendReady: true,
    samples: [IMG.chongqing, IMG.filmstrip, IMG.fisheyeAnime],
  },
  {
    id: 'alibaba/happywan-prime',
    name: '通义 HappyWan Prime',
    shortName: 'HappyWan Prime',
    vendor: 'alibaba',
    vendorLabel: 'Tokengine 网关 · 通义万相',
    toolIds: ['video.generate'],
    outputKind: 'VIDEO',
    summary: '万相快乐版高画质档，中文场景与人物动作自然，支持文生与首帧图生，2-45 秒。',
    eta: '约 50 秒',
    cost: 44,
    formatSpec: '16:9、9:16、1:1、4:3、3:4 · 2-45s',
    qualitySpec: '480P、720P、1080P',
    multimodalSpec: '首帧图 + 文本',
    badges: ['已接通', '长时长'],
    backendReady: true,
    samples: [IMG.fourSeasons, IMG.filmstrip, IMG.oilCat],
  },
  {
    id: 'alibaba/happywan',
    name: '通义 HappyWan',
    shortName: 'HappyWan',
    vendor: 'alibaba',
    vendorLabel: 'Tokengine 网关 · 通义万相',
    toolIds: ['video.generate'],
    outputKind: 'VIDEO',
    summary: '万相快乐版标准档，出片快、成本低，适合批量铺分镜草稿，2-45 秒。',
    eta: '约 35 秒',
    cost: 34,
    formatSpec: '16:9、9:16、1:1、4:3、3:4 · 2-45s',
    qualitySpec: '480P、720P、1080P',
    multimodalSpec: '首帧图 + 文本',
    badges: ['已接通', '高性价比'],
    backendReady: true,
    samples: [IMG.oilCat, IMG.filmstrip, IMG.fourSeasons],
  },
  {
    id: 'minimax/minimax-h3-highspeed',
    name: 'MiniMax H3 Highspeed',
    shortName: 'H3 高速',
    vendor: 'minimax',
    vendorLabel: 'Tokengine 网关 · MiniMax',
    toolIds: ['video.generate'],
    outputKind: 'VIDEO',
    summary: '海螺 H3 高速档，出片更快，480P / 768P 两档，适合大量草稿镜头快速试错。',
    eta: '约 25 秒',
    cost: 32,
    formatSpec: '16:9、9:16、1:1、21:9 · 4-15s',
    qualitySpec: '480P、768P',
    multimodalSpec: '首帧图 + 文本',
    badges: ['已接通', '极速出片'],
    backendReady: true,
    samples: [IMG.filmstrip, IMG.portraitVinyl, IMG.chongqing],
  },
  {
    id: 'kling/kling-video-4.5-preview',
    name: '可灵 Kling 4.5 Preview',
    shortName: '可灵 4.5',
    vendor: 'kuaishou',
    vendorLabel: 'Tokengine 网关 · 快手可灵',
    toolIds: ['video.generate'],
    outputKind: 'VIDEO',
    summary: '快手最新可灵 4.5 预览版，支持 3-45 秒超长连贯镜头、物理真实运镜与原生立体声音频。',
    eta: '约 50 秒',
    cost: 50,
    formatSpec: '16:9、9:16、1:1、4:3、3:4、21:9 · 3-45s',
    qualitySpec: '480P、1080P',
    multimodalSpec: '首尾帧 + 文本 + 原生声',
    badges: ['已接通', '长时长', '原生音频'],
    backendReady: true,
    samples: [IMG.fisherman, IMG.filmstrip, IMG.wabi],
  },
  {
    id: 'kling-2.1-master',
    name: '可灵 Kling 2.1 Master',
    shortName: '可灵 2.1',
    vendor: 'kuaishou',
    vendorLabel: '快手 · 可灵',
    toolIds: ['video.generate'],
    outputKind: 'VIDEO',
    summary: '真实物理碰撞、复杂镜头调度与高动态光影表现，适合高质感短剧与广告。',
    eta: '约 50 秒',
    cost: 50,
    formatSpec: '16:9、9:16、1:1 · 5-10s',
    qualitySpec: '720P、1080P',
    multimodalSpec: '首尾帧 + 最多 4 张主体图',
    badges: ['物理真实', '国内热门'],
    samples: [IMG.fisherman, IMG.filmstrip, IMG.wabi],
  },
  {
    id: 'vidu-q2-pro',
    name: 'Vidu Q2 Pro',
    shortName: 'Vidu Q2',
    vendor: 'vidu',
    vendorLabel: '生数科技 Vidu',
    toolIds: ['video.generate'],
    outputKind: 'VIDEO',
    summary: '多主体参考生视频标杆，可将角色、场景、道具多图直接融合为一致动态镜头。',
    eta: '约 25 秒',
    cost: 35,
    formatSpec: '16:9、9:16 · 4-8s',
    qualitySpec: '720P、1080P',
    multimodalSpec: '最多 7 张多主体参考图',
    badges: ['极速出片', '多主体锁脸'],
    samples: [IMG.mecha, IMG.fisheyeAnime, IMG.fourSeasons],
  },
  {
    id: 'veo-3',
    name: 'Google Veo 3',
    shortName: 'Veo 3',
    vendor: 'google',
    vendorLabel: 'Google DeepMind',
    toolIds: ['video.generate'],
    outputKind: 'VIDEO',
    summary: '画面与对白、环境音效原生同步生成，写实电影摄影机感与空间声场出众。',
    eta: '约 60 秒',
    cost: 65,
    formatSpec: '16:9、9:16 · 5-8s',
    qualitySpec: '720P、1080P',
    multimodalSpec: '首尾帧 + 角色图 + 同步音频',
    badges: ['原生音画', '海外主流'],
    samples: [IMG.wabi, IMG.portraitVinyl, IMG.greenhouse],
  },
  {
    id: 'sora-2',
    name: 'OpenAI Sora 2',
    shortName: 'Sora 2',
    vendor: 'openai',
    vendorLabel: 'OpenAI',
    toolIds: ['video.generate'],
    outputKind: 'VIDEO',
    summary: '强世界物理模拟与连续长镜头叙事能力，适合概念大片与超现实创意镜头。',
    eta: '约 70 秒',
    cost: 75,
    formatSpec: '16:9、9:16、1:1 · 5-15s',
    qualitySpec: '720P、1080P',
    multimodalSpec: '多关键帧 + 故事板序列',
    badges: ['长镜头', '海外主流'],
    samples: [IMG.silk, IMG.filmstrip, IMG.pixelAdv],
  },

  /* ===================== 视频编辑与专用模型 ===================== */
  {
    id: 'kling-o1-edit',
    name: '可灵 O1 视频编辑',
    shortName: '可灵 O1',
    vendor: 'kuaishou',
    vendorLabel: '快手 · 可灵',
    toolIds: ['video.edit'],
    outputKind: 'VIDEO',
    summary: '直接在已有视频中增删改物体、换服装、改天气与重打光，保持运动一致。',
    eta: '约 45 秒',
    cost: 38,
    formatSpec: '跟随源视频',
    qualitySpec: '720P、1080P',
    multimodalSpec: '源视频 + 蒙版 + 替换图',
    badges: ['多模态编辑'],
    samples: [IMG.chongqing, IMG.greenhouse, IMG.filmstrip],
  },
  {
    id: 'wan-vace',
    name: '通义万相 VACE',
    shortName: '万相 VACE',
    vendor: 'alibaba',
    vendorLabel: '阿里云 · 通义',
    toolIds: ['video.edit'],
    outputKind: 'VIDEO',
    summary: '统一视频创作与局部蒙版编辑引擎，支持局部重绘、扩画幅与运镜重定向。',
    eta: '约 38 秒',
    cost: 32,
    formatSpec: '跟随源视频 / 扩画幅',
    qualitySpec: '720P、1080P',
    multimodalSpec: '源视频 + 空间蒙版 + 参考图',
    samples: [IMG.filmstrip, IMG.fourSeasons, IMG.oilCat],
  },
  {
    id: 'runway-aleph',
    name: 'Runway Aleph',
    shortName: 'Aleph',
    vendor: 'runway',
    vendorLabel: 'Runway',
    toolIds: ['video.edit'],
    outputKind: 'VIDEO',
    summary: '面向影视后期的 V2V 重绘与新视角生成，支持重打光、调色与机位变换。',
    eta: '约 42 秒',
    cost: 42,
    formatSpec: '跟随源视频',
    qualitySpec: '720P、1080P',
    multimodalSpec: '源视频 + 风格参考图',
    samples: [IMG.silk, IMG.wabi, IMG.fisherman],
  },
  {
    id: 'seedvr-2',
    name: 'SeedVR2 视频超分',
    shortName: 'SeedVR2',
    vendor: 'bytedance',
    vendorLabel: '字节跳动 Seed',
    toolIds: ['video.enhance'],
    outputKind: 'VIDEO',
    summary: '一步式扩散视频超分与去闪烁修复，大幅提升 AI 生成视频清晰度与稳定性。',
    eta: '约 30 秒',
    cost: 30,
    formatSpec: '保持原画幅',
    qualitySpec: '2x / 4K · 60fps 补帧',
    multimodalSpec: '单段源视频输入',
    badges: ['去闪烁'],
    samples: [IMG.fisherman, IMG.chongqing, IMG.filmstrip],
  },
  {
    id: 'topaz-video-ai',
    name: 'Topaz Video AI',
    shortName: 'Topaz AI',
    vendor: 'topaz',
    vendorLabel: 'Topaz Labs',
    toolIds: ['video.enhance'],
    outputKind: 'VIDEO',
    summary: '影视后期标准超分、慢动作补帧与防抖工具，保留胶片颗粒无油画感。',
    eta: '约 45 秒',
    cost: 35,
    formatSpec: '保持原画幅',
    qualitySpec: '4K · 60/120fps',
    multimodalSpec: '单段源视频输入',
    samples: [IMG.filmstrip, IMG.wabi, IMG.greenhouse],
  },
  {
    id: 'kling-lipsync',
    name: '可灵口型同步',
    shortName: '可灵口型',
    vendor: 'kuaishou',
    vendorLabel: '快手 · 可灵',
    toolIds: ['video.lipsync'],
    outputKind: 'VIDEO',
    summary: '精准匹配中英文发音唇形与下颌微动作，支持侧脸与大幅度表情讲话。',
    eta: '约 25 秒',
    cost: 20,
    formatSpec: '跟随源视频',
    qualitySpec: '1080P 唇部高清',
    multimodalSpec: '人物视频 + 驱动音轨',
    badges: ['中文唇形优'],
    samples: [IMG.portraitVinyl, IMG.fisherman, IMG.filmstrip],
  },
  {
    id: 'latentsync-1.6',
    name: 'LatentSync 1.6',
    shortName: 'LatentSync',
    vendor: 'bytedance',
    vendorLabel: '字节跳动开源',
    toolIds: ['video.lipsync'],
    outputKind: 'VIDEO',
    summary: '端到端潜空间音画唇形同步，保持原人物肤质与牙齿自然度，成本低。',
    eta: '约 20 秒',
    cost: 15,
    formatSpec: '跟随源视频',
    qualitySpec: '768P / 1080P',
    multimodalSpec: '人物视频 + 音频轨',
    samples: [IMG.portraitVinyl, IMG.fourSeasons, IMG.fisherman],
  },
  {
    id: 'wan-animate-2.2',
    name: '万相 Wan-Animate',
    shortName: 'Wan-Animate',
    vendor: 'alibaba',
    vendorLabel: '阿里云 · 通义万相',
    toolIds: ['video.character_drive'],
    outputKind: 'VIDEO',
    summary: '统一角色动作迁移与场景内人物替换引擎，自动适配原镜头光影与遮挡关系。',
    eta: '约 48 秒',
    cost: 45,
    formatSpec: '跟随驱动视频',
    qualitySpec: '720P、1080P',
    multimodalSpec: '角色参考图 + 动作视频',
    badges: ['驱控+替换一体'],
    samples: [IMG.fourSeasons, IMG.mecha, IMG.portraitVinyl],
  },
  {
    id: 'kling-motion',
    name: '可灵动作控制',
    shortName: '可灵动控',
    vendor: 'kuaishou',
    vendorLabel: '快手 · 可灵',
    toolIds: ['video.character_drive'],
    outputKind: 'VIDEO',
    summary: '精准迁移真人表演肢体动作与细腻面部情绪到任意 2D/3D 设定角色。',
    eta: '约 45 秒',
    cost: 42,
    formatSpec: '跟随驱动视频',
    qualitySpec: '1080P',
    multimodalSpec: '角色图 + 表演参考视频',
    samples: [IMG.fisheyeAnime, IMG.fourSeasons, IMG.mecha],
  },
  {
    id: 'facefusion-3',
    name: 'FaceFusion 3.0',
    shortName: 'FaceFusion',
    vendor: 'opensource',
    vendorLabel: '轻量人脸替换引擎',
    toolIds: ['video.face_swap'],
    outputKind: 'VIDEO',
    summary: '像素级保持原视频身体、服装与场景不动，仅高精度替换目标面部身份。',
    eta: '约 15 秒',
    cost: 12,
    formatSpec: '跟随源视频',
    qualitySpec: '1080P / 4K',
    multimodalSpec: '源视频 + 人脸参考图',
    samples: [IMG.portraitVinyl, IMG.fisherman, IMG.chongqing],
  },

  /* ===================== 3D 生成 ===================== */
  {
    id: 'hy-3d-3.1',
    name: '混元 3D 3.1',
    shortName: '混元3D 3.1',
    vendor: 'tencent',
    vendorLabel: '腾讯混元 · TokenHub',
    toolIds: ['threed.generate'],
    outputKind: '3D',
    summary: '腾讯旗舰几何与 PBR 纹理 3D 模型，支持多视图输入与影视级高面数导出。',
    eta: '约 35 秒',
    cost: 30,
    formatSpec: 'GLB、OBJ、FBX',
    qualitySpec: '100K-300K 面 · 4K PBR',
    multimodalSpec: '单图 / 多视图 / 文本',
    badges: ['平台已适配', 'PBR 材质'],
    samples: [IMG.silk, IMG.mecha, IMG.wabi],
  },
  {
    id: 'hy-3d-3.0',
    name: '混元 3D 3.0',
    shortName: '混元3D 3.0',
    vendor: 'tencent',
    vendorLabel: '腾讯混元 · TokenHub',
    toolIds: ['threed.generate'],
    outputKind: '3D',
    summary: '快速白模与标准贴图 3D 资产生成，适合 3D 导演台道具与场景快速搭建。',
    eta: '约 20 秒',
    cost: 20,
    formatSpec: 'GLB、OBJ',
    qualitySpec: '30K-100K 面 · 2K 贴图',
    multimodalSpec: '单张参考图或文本',
    badges: ['极速建模'],
    samples: [IMG.wabi, IMG.silk, IMG.pixelAdv],
  },
  {
    id: 'tripo-2.5',
    name: 'Tripo 2.5',
    shortName: 'Tripo 2.5',
    vendor: 'vast',
    vendorLabel: 'VAST · Tripo3D',
    toolIds: ['threed.generate'],
    outputKind: '3D',
    summary: '干净四边面拓扑与标准骨骼绑定就绪的 3D 角色及硬表面模型引擎。',
    eta: '约 25 秒',
    cost: 28,
    formatSpec: 'GLB、FBX、USDZ',
    qualitySpec: '四边面拓扑 · PBR',
    multimodalSpec: '单图 / 四视图 / 文本',
    samples: [IMG.mecha, IMG.silk, IMG.wabi],
  },

  /* ===================== 音频（国内主力 + 海外标杆） ===================== */
  {
    id: 'doubao-seed-audio-1-5-261128',
    name: '豆包 Seed Audio 1.5',
    shortName: 'Seed Audio 1.5',
    vendor: 'bytedance',
    vendorLabel: '优云智算 · 字节跳动',
    toolIds: ['audio.tts'],
    outputKind: 'AUDIO',
    summary: '字节跳动 Seed Audio 1.5 影视配音与旁白引擎，中文语感自然克制，支持角色对白与音色参考。',
    eta: '约 4 秒',
    cost: 5,
    formatSpec: 'MP3 / WAV · 48kHz',
    qualitySpec: '中文影视配音 · 高自然度',
    multimodalSpec: '台本 + 可选音色参考音频',
    badges: ['平台默认', '已接通'],
    backendReady: true,
    samples: [IMG.portraitVinyl, IMG.filmstrip, IMG.wabi],
  },
  {
    id: 'minimax-speech-02',
    name: 'MiniMax Speech 02',
    shortName: 'Speech 02',
    vendor: 'minimax',
    vendorLabel: 'MiniMax 海螺语音',
    toolIds: ['audio.tts'],
    outputKind: 'AUDIO',
    summary: '极具情感张力的影视配音与旁白引擎，支持 10 秒样本零样本高保真克隆。',
    eta: '约 4 秒',
    cost: 5,
    formatSpec: 'MP3 / WAV · 48kHz',
    qualitySpec: '32 语种 · 精细情绪',
    multimodalSpec: '台本 + 可选克隆音频',
    badges: ['情感自然', '国内旗舰'],
    samples: [IMG.portraitVinyl, IMG.filmstrip, IMG.wabi],
  },
  {
    id: 'cosyvoice-2',
    name: '通义 CosyVoice 2',
    shortName: 'CosyVoice 2',
    vendor: 'alibaba',
    vendorLabel: '阿里云 · 通义实验室',
    toolIds: ['audio.tts'],
    outputKind: 'AUDIO',
    summary: '支持自然语言控制方言、笑声、叹气等副语言细节的高自然度语音合成。',
    eta: '约 3 秒',
    cost: 4,
    formatSpec: 'WAV / MP3 · 24kHz',
    qualitySpec: '中文方言 + 副语言',
    multimodalSpec: '台本 + 3 秒音色参考',
    badges: ['方言细节'],
    samples: [IMG.chongqing, IMG.portraitVinyl, IMG.filmstrip],
  },
  {
    id: 'elevenlabs-v3',
    name: 'ElevenLabs v3',
    shortName: 'ElevenLabs',
    vendor: 'elevenlabs',
    vendorLabel: 'ElevenLabs',
    toolIds: ['audio.tts'],
    outputKind: 'AUDIO',
    summary: '国际戏剧配音标杆，支持多角色对话标签与耳语、呐喊等强戏剧化表现。',
    eta: '约 5 秒',
    cost: 8,
    formatSpec: 'WAV / MP3 · 48kHz',
    qualitySpec: '多角色表演级',
    multimodalSpec: '剧本对话 + 克隆样本',
    badges: ['海外主流'],
    samples: [IMG.filmstrip, IMG.portraitVinyl, IMG.silk],
  },
  {
    id: 'minimax-music-1.5',
    name: 'MiniMax Music 1.5',
    shortName: 'Music 1.5',
    vendor: 'minimax',
    vendorLabel: 'MiniMax 音乐',
    toolIds: ['audio.music'],
    outputKind: 'AUDIO',
    summary: '高音质中文人声演唱与影视配乐编曲，支持参考旋律与分段结构控制。',
    eta: '约 25 秒',
    cost: 8,
    formatSpec: 'WAV / MP3 · 15-180s',
    qualitySpec: '44.1kHz 立体声母带',
    multimodalSpec: '曲风/歌词 + 可选参考曲',
    badges: ['中文演唱强'],
    samples: [IMG.portraitVinyl, IMG.oilCat, IMG.wabi],
  },
  {
    id: 'mureka-o1',
    name: 'Mureka O1',
    shortName: 'Mureka O1',
    vendor: 'kunlun',
    vendorLabel: '昆仑万维',
    toolIds: ['audio.music'],
    outputKind: 'AUDIO',
    summary: '音乐思考链推理编曲模型，支持纯器乐影视原声 OST 与精准情绪起伏控制。',
    eta: '约 28 秒',
    cost: 8,
    formatSpec: 'WAV / MP3 · 30-180s',
    qualitySpec: '48kHz 影视原声',
    multimodalSpec: '乐器描述 / 歌词',
    samples: [IMG.filmstrip, IMG.silk, IMG.portraitVinyl],
  },
  {
    id: 'suno-v4.5',
    name: 'Suno v4.5',
    shortName: 'Suno v4.5',
    vendor: 'suno',
    vendorLabel: 'Suno AI',
    toolIds: ['audio.music'],
    outputKind: 'AUDIO',
    summary: '全球主流全曲生成引擎，编曲层次丰富，流行、电子与史诗管弦表现出色。',
    eta: '约 22 秒',
    cost: 10,
    formatSpec: 'WAV / MP3 · 最长 4 分钟',
    qualitySpec: '48kHz 立体声',
    multimodalSpec: '歌词 / 曲风 / 哼唱参考',
    badges: ['海外主流'],
    samples: [IMG.portraitVinyl, IMG.mecha, IMG.pixelAdv],
  },
  {
    id: 'mmaudio-v2',
    name: 'MMAudio v2',
    shortName: 'MMAudio',
    vendor: 'opensource',
    vendorLabel: '视频同步音效模型',
    toolIds: ['audio.sfx'],
    outputKind: 'AUDIO',
    summary: '直接读取视频画面动作节奏并自动生成卡点精准的拟音（Foley）与环境声。',
    eta: '约 8 秒',
    cost: 3,
    formatSpec: 'WAV · 匹配视频时长',
    qualitySpec: '44.1kHz 帧级同步',
    multimodalSpec: '参考视频 + 文本提示',
    badges: ['视频直配音效'],
    samples: [IMG.filmstrip, IMG.chongqing, IMG.greenhouse],
  },
  {
    id: 'elevenlabs-sfx',
    name: 'ElevenLabs SFX',
    shortName: '11Labs SFX',
    vendor: 'elevenlabs',
    vendorLabel: 'ElevenLabs',
    toolIds: ['audio.sfx'],
    outputKind: 'AUDIO',
    summary: '电影级环境氛围、科幻机械、转场音效生成，音色干净可直接进混音轨。',
    eta: '约 5 秒',
    cost: 4,
    formatSpec: 'WAV · 1-22s',
    qualitySpec: '48kHz 电影采样',
    multimodalSpec: '文本描述输入',
    samples: [IMG.silk, IMG.mecha, IMG.filmstrip],
  },

  /* ===================== 文本 / 多模态大模型 & ASR ===================== */
  {
    id: 'deepseek-v4.1-flash',
    name: 'DeepSeek V4.1 Flash',
    shortName: 'DeepSeek V4.1',
    vendor: 'deepseek',
    vendorLabel: 'Tokengine 网关 · 深度求索',
    toolIds: ['text.llm'],
    outputKind: 'DOCUMENT',
    summary: '高性价比中文创意写作与结构化拆镜主力，适合剧本改编、分镜表与提示词扩写。',
    eta: '约 3 秒',
    cost: 1,
    formatSpec: 'Markdown / JSON',
    qualitySpec: '128K 上下文',
    multimodalSpec: '多文档 + 结构化推理',
    badges: ['平台主力'],
    backendReady: true,
    samples: [IMG.filmstrip, IMG.wabi, IMG.greenhouse],
  },
  {
    id: 'qwen/qwen4-max',
    name: '通义 Qwen4 Max',
    shortName: 'Qwen4 Max',
    vendor: 'alibaba',
    vendorLabel: 'Tokengine 网关 · 通义千问',
    toolIds: ['text.llm'],
    outputKind: 'DOCUMENT',
    summary: '长上下文与强推理兼顾，适合整部剧集的结构拆解、角色关系梳理与分集大纲。',
    eta: '约 5 秒',
    cost: 2,
    formatSpec: 'Markdown / JSON',
    qualitySpec: '超长上下文',
    multimodalSpec: '多文档 + 长文推理',
    badges: ['长文统筹'],
    samples: [IMG.fourSeasons, IMG.fisherman, IMG.greenhouse],
  },
  {
    id: 'z-ai/glm-5.4',
    name: '智谱 GLM-5.4',
    shortName: 'GLM-5.4',
    vendor: 'zhipu',
    vendorLabel: 'Tokengine 网关 · 智谱 AI',
    toolIds: ['text.llm'],
    outputKind: 'DOCUMENT',
    summary: '中文语感自然，对白润色与本土化表达稳定，适合剧本台词与旁白打磨。',
    eta: '约 4 秒',
    cost: 2,
    formatSpec: 'Markdown / 纯文本',
    qualitySpec: '长上下文',
    multimodalSpec: '多文档 + 中文改写',
    samples: [IMG.oilCat, IMG.chongqing, IMG.wabi],
  },
  {
    id: 'kimi-k3',
    name: 'Kimi K3',
    shortName: 'Kimi K3',
    vendor: 'moonshot',
    vendorLabel: 'Tokengine 网关 · 月之暗面',
    toolIds: ['text.llm'],
    outputKind: 'DOCUMENT',
    summary: '超长剧本上下文与细腻人物对白文风，适合整季长篇剧集大纲统筹。',
    eta: '约 4 秒',
    cost: 2,
    formatSpec: 'Markdown 文档',
    qualitySpec: '超长文上下文',
    multimodalSpec: '多份剧本与设定文档',
    samples: [IMG.wabi, IMG.filmstrip, IMG.oilCat],
  },
  {
    id: 'qwen-vl-max',
    name: '通义 Qwen3-VL Max',
    shortName: 'Qwen3-VL',
    vendor: 'alibaba',
    vendorLabel: '阿里云 · 通义千问',
    toolIds: ['text.llm'],
    outputKind: 'DOCUMENT',
    summary: '顶尖视频与图像精细理解能力，精准反推构图、镜头语言并校验角色一致性。',
    eta: '约 4 秒',
    cost: 2,
    formatSpec: 'Markdown / JSON',
    qualitySpec: '原生视频帧理解',
    multimodalSpec: '多图 + 长视频 + 文档',
    badges: ['多模态强'],
    samples: [IMG.fourSeasons, IMG.fisherman, IMG.filmstrip],
  },
  {
    id: 'kimi-k2',
    name: 'Kimi K2',
    shortName: 'Kimi K2',
    vendor: 'moonshot',
    vendorLabel: '月之暗面',
    toolIds: ['text.llm'],
    outputKind: 'DOCUMENT',
    summary: '超长剧本上下文与细腻人物对白文风，适合整季长篇剧集大纲统筹。',
    eta: '约 4 秒',
    cost: 2,
    formatSpec: 'Markdown 文档',
    qualitySpec: '256K 长文上下文',
    multimodalSpec: '多份剧本与设定文档',
    samples: [IMG.wabi, IMG.filmstrip, IMG.oilCat],
  },
  {
    id: 'gemini-2.5-pro',
    name: 'Gemini 2.5 Pro',
    shortName: 'Gemini 2.5',
    vendor: 'google',
    vendorLabel: 'Google DeepMind',
    toolIds: ['text.llm'],
    outputKind: 'DOCUMENT',
    summary: '原生音视频+图像+超长文本全模态理解，直接看片写拉片笔记与英文提示词。',
    eta: '约 5 秒',
    cost: 3,
    formatSpec: 'Markdown / JSON',
    qualitySpec: '1M 全模态上下文',
    multimodalSpec: '视频 + 音频 + 多图 + 文档',
    badges: ['全模态', '海外主流'],
    samples: [IMG.filmstrip, IMG.silk, IMG.greenhouse],
  },
  {
    id: 'sensevoice-large',
    name: '通义 SenseVoice',
    shortName: 'SenseVoice',
    vendor: 'alibaba',
    vendorLabel: '阿里云 · 通义语音',
    toolIds: ['audio.asr'],
    outputKind: 'DOCUMENT',
    summary: '极速中英日韩粤多语语音转写，同步识别说话情绪、笑声与带时间码 SRT 字幕。',
    eta: '约 3 秒',
    cost: 1,
    formatSpec: 'SRT 字幕 / 逐字稿',
    qualitySpec: '50+ 语种 + 情绪标签',
    multimodalSpec: '音频 / 视频音轨',
    badges: ['中文精度高'],
    samples: [IMG.portraitVinyl, IMG.filmstrip, IMG.chongqing],
  },
  {
    id: 'whisper-large-v3',
    name: 'Whisper Large v3',
    shortName: 'Whisper v3',
    vendor: 'openai',
    vendorLabel: 'OpenAI 开源',
    toolIds: ['audio.asr'],
    outputKind: 'DOCUMENT',
    summary: '通用多语言精准语音识别与双语翻译转写，抗背景噪声能力稳定可靠。',
    eta: '约 5 秒',
    cost: 1,
    formatSpec: 'SRT / VTT / 逐字稿',
    qualitySpec: '99 语种词级时间轴',
    multimodalSpec: '音频 / 视频音轨',
    samples: [IMG.portraitVinyl, IMG.wabi, IMG.filmstrip],
  },
]

const MODEL_BY_ID = new Map(MODEL_CATALOG.map((m) => [m.id, m]))

/* ============================================================================
   模型参数约束（唯一事实源）
   每个已接通模型的合法画幅 / 清晰度 / 时长都在这里显式声明；界面只从这里取选项，
   切换模型时按此收敛到合法值，不再靠「可能不生效」这类提示语兜底。
   ============================================================================ */
export interface ModelParamSpec {
  /** 可选画幅；模型不接受画幅参数时为空数组 */
  aspects: string[]
  /** 是否支持 Auto（跟随参考素材自适应画幅） */
  allowAutoAspect?: boolean
  /** 首帧 / 首尾帧模式是否必须省略 ratio（由首帧决定输出画幅） */
  omitAspectInFrameMode?: boolean
  /** 可选清晰度档位；空数组表示该模型不开放清晰度，提交时不下发 */
  resolutions: string[]
  /** 视频生成模式列表（单模式模型同样在摘要与规格浮层中明确展示当前模式） */
  modes?: VideoGenMode[]
  /** 默认视频生成模式 */
  defaultMode?: VideoGenMode
  /** 视频时长下限（秒） */
  minSec?: number
  /** 视频时长上限（秒） */
  maxSec?: number
  /** 是否支持自动时长（seconds = -1，仅 Seedance） */
  supportsAutoDuration?: boolean
  /** 是否真实支持「同步音频 / 静音」开关下发（仅优云 MiniMax H3 系列） */
  supportsAudioToggle?: boolean
  /** 图像单次最多生成数量 */
  maxCount?: number
  /** 允许接入的参考素材模态（驱动输入条与 @ 引用过滤） */
  acceptedRefModalities?: ModalityKind[]
  /** 最大参考图数量 */
  maxRefImages?: number
}

const BASE_ASPECTS = ['16:9', '9:16', '1:1', '4:3', '3:4']
const WIDE_ASPECTS = [...BASE_ASPECTS, '21:9']
const FULL_VIDEO_MODES: VideoGenMode[] = ['reference', 'first-frame', 'first-last-frame']
const FRAME_ONLY_MODES: VideoGenMode[] = ['first-frame']

export const MODEL_PARAM_SPECS: Record<string, ModelParamSpec> = {
  /* ---------- 图像：Seedream 5.5（Tokengine 网关，/v1/images/generations） ---------- */
  'doubao-seedream-5-5-261028': {
    aspects: ['1:1', '4:3', '3:4', '16:9', '9:16', '21:9', '3:2', '2:3'],
    allowAutoAspect: false,
    resolutions: ['1K', '2K'],
    maxCount: 4,
    acceptedRefModalities: ['IMAGE'],
    maxRefImages: 4,
  },
  'doubao-seedream-5-0-260128': {
    aspects: ['16:9', '9:16', '1:1', '4:3', '3:4', '3:2', '2:3'],
    allowAutoAspect: false,
    resolutions: ['1K', '2K'],
    maxCount: 4,
    acceptedRefModalities: ['IMAGE'],
    maxRefImages: 6,
  },
  'doubao-seedream-5-0-pro-260628': {
    aspects: ['16:9', '9:16', '1:1', '4:3', '3:4', '4:5', '21:9'],
    allowAutoAspect: false,
    resolutions: ['1K', '2K', '4K'],
    maxCount: 4,
    acceptedRefModalities: ['IMAGE'],
    maxRefImages: 8,
  },
  /* ---------- 图像：Qwen-Image（优云 /image/v1） ---------- */
  'qwen-image': {
    aspects: ['16:9', '9:16', '1:1', '4:3', '3:4', '3:2', '2:3'],
    allowAutoAspect: false,
    resolutions: ['1K', '2K'],
    maxCount: 4,
    acceptedRefModalities: ['IMAGE'],
    maxRefImages: 10,
  },

  /* ---------- 视频：优云智算 MiniMax H3 通道（480P-4K / 4-30 秒 / 真实静音开关） ---------- */
  'MiniMax-H3': {
    aspects: WIDE_ASPECTS,
    allowAutoAspect: true,
    omitAspectInFrameMode: true,
    resolutions: ['480P', '768P', '1080P', '2K', '4K'],
    modes: FULL_VIDEO_MODES,
    defaultMode: 'reference',
    minSec: 4,
    maxSec: 30,
    supportsAudioToggle: true,
    acceptedRefModalities: ['IMAGE', 'VIDEO', 'AUDIO'],
    maxRefImages: 9,
  },
  'minimax-h3-lite': {
    aspects: WIDE_ASPECTS,
    allowAutoAspect: true,
    omitAspectInFrameMode: true,
    resolutions: ['480P', '768P', '1080P', '2K', '4K'],
    modes: FULL_VIDEO_MODES,
    defaultMode: 'reference',
    minSec: 4,
    maxSec: 30,
    supportsAudioToggle: true,
    acceptedRefModalities: ['IMAGE', 'VIDEO', 'AUDIO'],
    maxRefImages: 9,
  },
  'doubao-seedance-2-0-260128': {
    aspects: WIDE_ASPECTS,
    allowAutoAspect: true,
    omitAspectInFrameMode: true,
    resolutions: ['720P', '1080P', '2K'],
    modes: FULL_VIDEO_MODES,
    defaultMode: 'reference',
    minSec: 5,
    maxSec: 10,
    supportsAudioToggle: false,
    acceptedRefModalities: ['IMAGE', 'VIDEO'],
  },
  'magi-2': {
    aspects: WIDE_ASPECTS,
    allowAutoAspect: false,
    resolutions: ['480P', '768P', '1080P'],
    modes: FRAME_ONLY_MODES,
    defaultMode: 'first-frame',
    minSec: 4,
    maxSec: 30,
    acceptedRefModalities: ['IMAGE'],
  },
  'seedance-2-5': {
    aspects: WIDE_ASPECTS,
    allowAutoAspect: true,
    omitAspectInFrameMode: true,
    resolutions: ['480P', '768P', '1080P'],
    modes: FULL_VIDEO_MODES,
    defaultMode: 'reference',
    minSec: 4,
    maxSec: 30,
    acceptedRefModalities: ['IMAGE', 'VIDEO'],
  },
  'seedance-2-5-flash': {
    aspects: WIDE_ASPECTS,
    allowAutoAspect: true,
    omitAspectInFrameMode: true,
    resolutions: ['480P', '768P', '1080P'],
    modes: FULL_VIDEO_MODES,
    defaultMode: 'reference',
    minSec: 4,
    maxSec: 30,
    acceptedRefModalities: ['IMAGE', 'VIDEO'],
  },
  'wan-3-0': {
    aspects: BASE_ASPECTS,
    allowAutoAspect: false,
    resolutions: ['480P', '720P', '1080P'],
    modes: FRAME_ONLY_MODES,
    defaultMode: 'first-frame',
    minSec: 2,
    maxSec: 30,
    acceptedRefModalities: ['IMAGE'],
  },

  /* ---------- 视频：Tokengine 网关 /v1/videos ---------- */
  // 万相：size 仅三档、画幅不支持 21:9、2-30 秒、仅文生/首帧图生
  'wan3.0-video': {
    aspects: BASE_ASPECTS,
    allowAutoAspect: false,
    resolutions: ['480P', '720P', '1080P'],
    modes: FRAME_ONLY_MODES,
    defaultMode: 'first-frame',
    minSec: 2,
    maxSec: 30,
    supportsAudioToggle: false,
    acceptedRefModalities: ['IMAGE'],
    maxRefImages: 1,
  },
  'wan3.0-video-prime': {
    aspects: BASE_ASPECTS,
    allowAutoAspect: false,
    resolutions: ['480P', '720P', '1080P'],
    modes: FRAME_ONLY_MODES,
    defaultMode: 'first-frame',
    minSec: 2,
    maxSec: 30,
    supportsAudioToggle: false,
    acceptedRefModalities: ['IMAGE'],
    maxRefImages: 1,
  },
  // Seedance 2.6 / 2.5：全能参考 + 首帧/首尾帧（首帧模式严禁传 ratio），支持自动时长 -1；实测不支持 480P
  'doubao-seedance-2-6-261215': {
    aspects: WIDE_ASPECTS,
    allowAutoAspect: true,
    omitAspectInFrameMode: true,
    resolutions: ['720P', '1080P', '4K'],
    modes: FULL_VIDEO_MODES,
    defaultMode: 'reference',
    minSec: 2,
    maxSec: 30,
    supportsAutoDuration: true,
    supportsAudioToggle: false,
    acceptedRefModalities: ['IMAGE', 'VIDEO'],
  },
  'doubao-seedance-2-6-flash-261215': {
    aspects: WIDE_ASPECTS,
    allowAutoAspect: true,
    omitAspectInFrameMode: true,
    resolutions: ['720P', '1080P'],
    modes: FULL_VIDEO_MODES,
    defaultMode: 'reference',
    minSec: 2,
    maxSec: 30,
    supportsAutoDuration: true,
    supportsAudioToggle: false,
    acceptedRefModalities: ['IMAGE', 'VIDEO'],
  },
  'doubao-seedance-2-5-260628': {
    aspects: WIDE_ASPECTS,
    allowAutoAspect: true,
    omitAspectInFrameMode: true,
    resolutions: ['720P', '1080P', '4K'],
    modes: FULL_VIDEO_MODES,
    defaultMode: 'reference',
    minSec: 2,
    maxSec: 30,
    supportsAutoDuration: true,
    supportsAudioToggle: false,
    acceptedRefModalities: ['IMAGE', 'VIDEO'],
  },
  // Kling 4.5 Preview：仅 480P / 1080P（无 720P），3-45 秒，21:9 宽画幅，支持文生/首帧/首尾帧（帧模式省略 aspect_ratio）
  'kling/kling-video-4.5-preview': {
    aspects: WIDE_ASPECTS,
    allowAutoAspect: false,
    omitAspectInFrameMode: true,
    resolutions: ['480P', '1080P'],
    modes: ['first-frame', 'first-last-frame'],
    defaultMode: 'first-frame',
    minSec: 3,
    maxSec: 45,
    supportsAudioToggle: false,
    acceptedRefModalities: ['IMAGE'],
    maxRefImages: 2,
  },
  // MiniMax Highspeed（Tokengine）：480P / 768P，4-15 秒，仅文生/首帧图生
  'minimax/minimax-h3-highspeed': {
    aspects: WIDE_ASPECTS,
    allowAutoAspect: false,
    resolutions: ['480P', '768P'],
    modes: FRAME_ONLY_MODES,
    defaultMode: 'first-frame',
    minSec: 4,
    maxSec: 15,
    supportsAudioToggle: false,
    acceptedRefModalities: ['IMAGE'],
    maxRefImages: 1,
  },
  // HappyWan：480P-1080P，2-45 秒，仅文生/首帧图生
  'alibaba/happywan-prime': {
    aspects: BASE_ASPECTS,
    allowAutoAspect: false,
    resolutions: ['480P', '720P', '1080P'],
    modes: FRAME_ONLY_MODES,
    defaultMode: 'first-frame',
    minSec: 2,
    maxSec: 45,
    supportsAudioToggle: false,
    acceptedRefModalities: ['IMAGE'],
    maxRefImages: 1,
  },
  'alibaba/happywan': {
    aspects: BASE_ASPECTS,
    allowAutoAspect: false,
    resolutions: ['480P', '720P', '1080P'],
    modes: FRAME_ONLY_MODES,
    defaultMode: 'first-frame',
    minSec: 2,
    maxSec: 45,
    supportsAudioToggle: false,
    acceptedRefModalities: ['IMAGE'],
    maxRefImages: 1,
  },

  /* ---------- 音频：Seed Audio 1.5（TTS 不使用画面画幅与图像分辨率） ---------- */
  'doubao-seed-audio-1-5-261128': { aspects: [], resolutions: [], acceptedRefModalities: [] },
}

/** 清晰度档位排序，用于切换模型时把旧值收敛到最近的合法档位 */
const RESOLUTION_ORDER = ['480P', '720P', '768P', '1K', '1080P', '2K', '4K']

function resolutionRank(value: string): number {
  const i = RESOLUTION_ORDER.indexOf(value.toUpperCase())
  return i < 0 ? 0 : i
}

/**
 * 取某模型的合法参数；未登记模型按模态给出保守默认值。
 * 界面上的生成模式 / 画幅 / 清晰度 / 时长 / 音频选项与提交参数都必须经过这里。
 */
export function getModelParamSpec(modelId?: string | null, modality?: string | null): ModelParamSpec {
  if (modelId) {
    const direct = MODEL_PARAM_SPECS[modelId]
    if (direct) return direct
    const low = modelId.toLowerCase()
    const fuzzy = Object.keys(MODEL_PARAM_SPECS).find((k) => k.toLowerCase() === low)
    if (fuzzy) return MODEL_PARAM_SPECS[fuzzy]
  }
  return modality === 'VIDEO'
    ? {
        aspects: [...BASE_ASPECTS],
        allowAutoAspect: false,
        resolutions: ['480P', '768P', '1080P'],
        modes: FRAME_ONLY_MODES,
        defaultMode: 'first-frame',
        minSec: 4,
        maxSec: 30,
        supportsAudioToggle: false,
        acceptedRefModalities: ['IMAGE'],
      }
    : {
        aspects: [...BASE_ASPECTS],
        allowAutoAspect: false,
        resolutions: ['1K', '2K'],
        maxCount: 4,
        acceptedRefModalities: ['IMAGE'],
      }
}

/** 解析当前模型生效的视频生成模式（非法/未设时自动收敛到模型默认模式） */
export function resolveVideoModeForSpec(
  rawMode: VideoGenMode | string | undefined,
  spec: ModelParamSpec,
): VideoGenMode {
  const modes = spec.modes && spec.modes.length > 0 ? spec.modes : FRAME_ONLY_MODES
  if (rawMode && modes.includes(rawMode as VideoGenMode)) {
    return rawMode as VideoGenMode
  }
  return spec.defaultMode && modes.includes(spec.defaultMode) ? spec.defaultMode : modes[0]
}

/** 获取指定模型 + 模式下允许接入的参考素材模态 */
export function getAcceptedRefModalitiesForModel(
  modelId?: string | null,
  modality?: string | null,
  mode?: VideoGenMode | string,
): ModalityKind[] {
  const spec = getModelParamSpec(modelId, modality)
  if (modality === 'VIDEO') {
    const effectiveMode = resolveVideoModeForSpec(mode, spec)
    if (effectiveMode === 'first-frame' || effectiveMode === 'first-last-frame') {
      return ['IMAGE']
    }
    return spec.acceptedRefModalities ?? ['IMAGE']
  }
  return spec.acceptedRefModalities ?? ['IMAGE']
}

/** 把清晰度收敛到该模型最接近的合法档位（无合法档位时原样返回） */
export function clampResolutionToSpec(raw: string, spec: ModelParamSpec): string {
  if (!raw || spec.resolutions.length === 0) return raw
  if (spec.resolutions.includes(raw)) return raw
  const target = resolutionRank(raw)
  return spec.resolutions.reduce((best, cur) =>
    Math.abs(resolutionRank(cur) - target) < Math.abs(resolutionRank(best) - target) ? cur : best,
  )
}

/**
 * 切换模型时把节点上已有的参数收敛到新模型的合法范围。
 * 只返回需要改写的字段，界面按 patch 一次性更新，避免存着一个永远不生效的旧档位。
 */
export function alignMediaParamsForModel(
  modelId: string,
  current: {
    ratio?: string
    aspectRatio?: string
    resolution?: string
    durationSec?: number
    mode?: VideoGenMode
  },
): {
  ratio?: string
  aspectRatio?: string
  resolution?: string
  durationSec?: number
  mode?: VideoGenMode
} {
  const registered = MODEL_PARAM_SPECS[modelId]
  const isVideo = registered ? registered.minSec !== undefined : current.durationSec !== undefined
  const spec = getModelParamSpec(modelId, isVideo ? 'VIDEO' : 'IMAGE')
  const patch: {
    ratio?: string
    aspectRatio?: string
    resolution?: string
    durationSec?: number
    mode?: VideoGenMode
  } = {}

  if (isVideo) {
    const nextMode = resolveVideoModeForSpec(current.mode, spec)
    if (current.mode !== nextMode) {
      patch.mode = nextMode
    }
  }

  const ratio = current.aspectRatio ?? current.ratio
  const ratioAllowed =
    ratio === 'auto'
      ? Boolean(spec.allowAutoAspect)
      : Boolean(ratio && (spec.aspects.length === 0 || spec.aspects.includes(ratio)))
  if (ratio && !ratioAllowed && spec.aspects.length > 0) {
    const fallbackRatio = spec.aspects.includes('16:9') ? '16:9' : spec.aspects[0]
    if (current.aspectRatio !== undefined) patch.aspectRatio = fallbackRatio
    if (current.ratio !== undefined) patch.ratio = fallbackRatio
  }
  if (current.resolution && !spec.resolutions.includes(current.resolution)) {
    const next = clampResolutionToSpec(current.resolution, spec)
    if (next !== current.resolution) patch.resolution = next
  }
  if (isVideo && current.durationSec !== undefined) {
    if (current.durationSec === -1) {
      if (!spec.supportsAutoDuration) {
        patch.durationSec = Math.min(spec.maxSec ?? 30, Math.max(spec.minSec ?? 4, 5))
      }
    } else {
      const next = Math.min(spec.maxSec ?? 30, Math.max(spec.minSec ?? 4, current.durationSec))
      if (next !== current.durationSec) patch.durationSec = next
    }
  }
  return patch
}


export function findModelCatalogItem(modelId?: string | null): ModelCatalogItem | undefined {
  if (!modelId) return undefined
  const direct = MODEL_BY_ID.get(modelId)
  if (direct) return direct
  const low = modelId.toLowerCase()
  return MODEL_CATALOG.find(
    (m) =>
      m.id.toLowerCase() === low ||
      m.name.toLowerCase() === low ||
      (m.shortName && m.shortName.toLowerCase() === low),
  )
}

/**
 * 获取某工具对应的完整模型清单（优先保留后端真实可用模型标记 + 补充主流前端模型清单）
 */
export function getModelsForTool(
  toolId?: string | null,
  backendIds?: string[],
): ModelCatalogItem[] {
  if (!toolId) return []
  const curated = MODEL_CATALOG.filter((m) => m.toolIds.includes(toolId))
  const backendSet = new Set((backendIds || []).map((id) => id.toLowerCase()))

  // 若后端返回了某些在 catalog 中匹配的模型，标记 backendReady = true
  const hydrated = curated.map((m) =>
    backendSet.has(m.id.toLowerCase()) ? { ...m, backendReady: true } : m,
  )

  // 若后端返回了未在前端预置目录登记的自定义模型 ID，也补充进来以免丢失可用模型
  const extras: ModelCatalogItem[] = []
  for (const bid of backendIds || []) {
    if (!hydrated.some((m) => m.id.toLowerCase() === bid.toLowerCase())) {
      const ref = hydrated[0]
      extras.push({
        id: bid,
        name: bid,
        shortName: bid,
        vendor: inferVendorFromId(bid),
        vendorLabel: '平台已配置模型',
        toolIds: [toolId],
        outputKind: ref?.outputKind ?? 'IMAGE',
        summary: '当前平台已配置并可直接运行的模型节点。',
        eta: ref?.eta ?? '约 15 秒',
        cost: ref?.cost ?? 10,
        formatSpec: ref?.formatSpec ?? '16:9、9:16、1:1',
        qualitySpec: ref?.qualitySpec ?? '标准 / 高清',
        multimodalSpec: ref?.multimodalSpec ?? '支持多模态参考输入',
        badges: ['已接通'],
        backendReady: true,
        samples: ref?.samples ?? [IMG.wabi, IMG.chongqing, IMG.filmstrip],
      })
    }
  }

  return [...hydrated, ...extras]
}

export function inferVendorFromId(id: string): ModelVendor {
  const s = id.toLowerCase()
  if (s.includes('seed') || s.includes('doubao')) return 'bytedance'
  if (s.includes('qwen') || s.includes('wan') || s.includes('cosy') || s.includes('sense')) return 'alibaba'
  if (s.includes('kling') || s.includes('kolor')) return 'kuaishou'
  if (s.includes('minimax')) return 'minimax'
  if (s.includes('hy-') || s.includes('hunyuan')) return 'tencent'
  if (s.includes('vidu')) return 'vidu'
  if (s.includes('deepseek')) return 'deepseek'
  if (s.includes('glm') || s.includes('z-ai')) return 'zhipu'
  if (s.includes('kimi')) return 'moonshot'
  if (s.includes('mureka')) return 'kunlun'
  if (s.includes('tripo')) return 'vast'
  if (s.includes('banana')) return 'nanobanana'
  if (s.includes('gpt') || s.includes('sora') || s.includes('whisper')) return 'openai'
  if (s.includes('veo') || s.includes('gemini')) return 'google'
  if (s.includes('flux') || s.includes('magnific')) return 'bfl'
  if (s.includes('runway')) return 'runway'
  if (s.includes('suno')) return 'suno'
  if (s.includes('eleven')) return 'elevenlabs'
  if (s.includes('topaz')) return 'topaz'
  if (s.includes('本地') || s.includes('ffmpeg') || s.includes('剪辑')) return 'local'
  return 'opensource'
}

interface BrandLogoMeta {
  src: string
  lightPlate?: boolean
}

function resolveBrandLogo(vendor: ModelVendor, modelId?: string): BrandLogoMeta | null {
  if (modelId && /seedream|seedance/i.test(modelId)) {
    return { src: '/brand-logos/jimeng-color.svg' }
  }
  switch (vendor) {
    case 'bytedance':
      return { src: '/brand-logos/bytedance-color.svg' }
    case 'alibaba':
      return { src: '/brand-logos/qwen-color.svg' }
    case 'minimax':
      return { src: '/brand-logos/minimax-color.svg' }
    case 'deepseek':
      return { src: '/brand-logos/deepseek-color.svg' }
    case 'kuaishou':
      return { src: '/brand-logos/kling-color.svg' }
    case 'tencent':
      return { src: '/brand-logos/hunyuan-color.svg' }
    case 'vidu':
      return { src: '/brand-logos/vidu-color.svg' }
    case 'google':
      return { src: '/brand-logos/gemini-color.svg' }
    case 'zhipu':
      return { src: '/brand-logos/zhipu-color.svg' }
    case 'vast':
      return { src: '/brand-logos/tripo-color.svg', lightPlate: true }
    case 'moonshot':
      return { src: '/brand-logos/kimi-color.svg', lightPlate: true }
    case 'openai':
      return { src: '/brand-logos/openai.svg', lightPlate: true }
    case 'bfl':
      return { src: '/brand-logos/flux.svg', lightPlate: true }
    case 'runway':
      return { src: '/brand-logos/runway.svg', lightPlate: true }
    case 'suno':
      return { src: '/brand-logos/suno.svg', lightPlate: true }
    case 'elevenlabs':
      return { src: '/brand-logos/elevenlabs.svg', lightPlate: true }
    default:
      return null
  }
}

/**
 * 各模型厂商真实官方品牌 Logo（使用独立 SVG 资源避免内联 defs ID 冲突）
 */
export function ModelBrandIcon({
  vendor,
  modelId,
  size = 16,
}: {
  vendor?: ModelVendor
  modelId?: string
  size?: number
}) {
  const v: ModelVendor = vendor || (modelId ? findModelCatalogItem(modelId)?.vendor || inferVendorFromId(modelId) : 'opensource')
  const logo = resolveBrandLogo(v, modelId)

  const boxStyle: React.CSSProperties = {
    width: size,
    height: size,
    borderRadius: Math.max(4, Math.round(size * 0.24)),
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    overflow: 'hidden',
  }

  if (logo) {
    return (
      <span
        style={{
          ...boxStyle,
          background: logo.lightPlate ? '#f2f2f0' : 'transparent',
          padding: logo.lightPlate ? Math.max(2, Math.round(size * 0.12)) : 0,
        }}
      >
        <img
          src={resolveMediaUrl(logo.src)}
          alt=""
          width={size}
          height={size}
          decoding="async"
          draggable={false}
          style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }}
        />
      </span>
    )
  }

  switch (v) {
    case 'nanobanana':
      return (
        <span style={{ ...boxStyle, background: '#fef6cc' }}>
          <svg width={size * 0.8} height={size * 0.8} viewBox="0 0 20 20" fill="none">
            <path d="M14.2 3.8C15.5 8.2 13.5 13.5 8.4 15.6C6.4 16.4 4.4 16.1 3.5 15.1C6.8 14.2 9.8 11.4 11.3 7.4C11.9 5.8 12.6 4.4 14.2 3.8Z" fill="#eab308" stroke="#a16207" strokeWidth="1.2" strokeLinejoin="round" />
            <circle cx="6.2" cy="6.2" r="1.5" fill="#f59e0b" />
          </svg>
        </span>
      )

    case 'kunlun':
      return (
        <span style={{ ...boxStyle, background: '#f4eeff' }}>
          <svg width={size * 0.76} height={size * 0.76} viewBox="0 0 20 20" fill="none">
            <rect x="3.5" y="8" width="2.6" height="7" rx="1.3" fill="#7c3aed" />
            <rect x="8.7" y="4.5" width="2.6" height="11" rx="1.3" fill="#a855f7" />
            <rect x="13.9" y="6.8" width="2.6" height="8.5" rx="1.3" fill="#7c3aed" />
          </svg>
        </span>
      )

    case 'topaz':
      return (
        <span style={{ ...boxStyle, background: '#e7f6fa' }}>
          <svg width={size * 0.78} height={size * 0.78} viewBox="0 0 20 20" fill="none">
            <path d="M10 3L16.5 9.5L10 17L3.5 9.5L10 3Z" fill="#0284c7" />
            <path d="M10 3L13 9.5L10 17" fill="#38bdf8" />
          </svg>
        </span>
      )

    case 'local':
      return (
        <span style={{ ...boxStyle, background: '#ecf8f6' }}>
          <svg width={size * 0.76} height={size * 0.76} viewBox="0 0 20 20" fill="none">
            <rect x="4" y="4" width="12" height="12" rx="3" stroke="#2c8f82" strokeWidth="2" />
            <circle cx="10" cy="10" r="2.2" fill="#4bb8a9" />
          </svg>
        </span>
      )

    default:
      return (
        <span style={{ ...boxStyle, background: '#f1f1ee' }}>
          <svg width={size * 0.76} height={size * 0.76} viewBox="0 0 20 20" fill="none">
            <circle cx="10" cy="10" r="6" stroke="#52524e" strokeWidth="1.8" />
            <circle cx="10" cy="10" r="2.2" fill="#52524e" />
          </svg>
        </span>
      )
  }
}
