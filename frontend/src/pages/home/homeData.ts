/* ============================================================================
   AIGC Studio Home — 模板轮播与导演参数配置数据
   对齐平台 v4 统一模态色系与真实模型目录（MODEL_CATALOG）
   ============================================================================ */

export type TemplateCategory =
  | 'all'
  | 'film'
  | 'drama'
  | 'ad'
  | 'mv'
  | 'concept'

export interface TemplateCategoryItem {
  id: TemplateCategory
  label: string
}

export const TEMPLATE_CATEGORIES: TemplateCategoryItem[] = [
  { id: 'all', label: '全部灵感' },
  { id: 'film', label: '影视大片' },
  { id: 'drama', label: '短剧漫剧' },
  { id: 'ad', label: '商业广告' },
  { id: 'mv', label: '音乐 MV' },
  { id: 'concept', label: '概念美学' },
]

export type DirectorSlotKey =
  | 'cast'
  | 'style'
  | 'camera'
  | 'lens'
  | 'color'
  | 'light'
  | 'location'
  | 'sound'

export type AspectRatioOption = 'AUTO' | '16:9' | '9:16' | '1:1' | '21:9' | '4:3' | '3:4'
export type QualityOption = '720p' | '1080p' | '2K' | '4K'
export type ReferenceMode = 'references' | 'frames' | 'text'

export interface VideoTypePreset {
  id: string
  label: string
  shortLabel: string
  ratio: AspectRatioOption
  duration: number
  modality: 'VIDEO' | 'IMAGE'
  styleKey: string | null
  desc: string
  accent: string
}

export const VIDEO_TYPE_PRESETS: VideoTypePreset[] = [
  {
    id: 'cinema-film',
    label: '影视短片',
    shortLabel: '影视短片',
    ratio: '16:9',
    duration: 10,
    modality: 'VIDEO',
    styleKey: 'realistic',
    desc: '16:9 宽银幕电影叙事 · 10s',
    accent: '#4bb8a9',
  },
  {
    id: 'short-drama',
    label: '竖屏短剧',
    shortLabel: '竖屏短剧',
    ratio: '9:16',
    duration: 10,
    modality: 'VIDEO',
    styleKey: 'urban',
    desc: '9:16 强冲突人物特写 · 10s',
    accent: '#eb4d98',
  },
  {
    id: 'guofeng-anime',
    label: '动漫漫剧',
    shortLabel: '动漫漫剧',
    ratio: '16:9',
    duration: 10,
    modality: 'VIDEO',
    styleKey: 'guofeng',
    desc: '16:9 院线级动画分镜 · 10s',
    accent: '#3a82f6',
  },
  {
    id: 'commercial-ad',
    label: '商业广告',
    shortLabel: '商业广告',
    ratio: '16:9',
    duration: 8,
    modality: 'VIDEO',
    styleKey: 'realistic',
    desc: '高定产品质感与棚拍打光 · 8s',
    accent: '#f59e0b',
  },
  {
    id: 'music-video',
    label: '音乐 MV',
    shortLabel: '音乐 MV',
    ratio: '21:9',
    duration: 10,
    modality: 'VIDEO',
    styleKey: 'hk-film',
    desc: '21:9 节奏卡点与氛围光影 · 10s',
    accent: '#4bc068',
  },
  {
    id: 'concept-still',
    label: '概念静帧',
    shortLabel: '概念静帧',
    ratio: '3:4',
    duration: 5,
    modality: 'IMAGE',
    styleKey: 'realistic',
    desc: '高精影视美术设定与定妆照',
    accent: '#7c5cff',
  },
]

export interface ShowcaseReelItem {
  id: string
  title: string
  category: Exclude<TemplateCategory, 'all'>
  categoryLabel: string
  image: string
  /** 可选真实 MP4/WebM 视频地址；存在时在当前聚焦/悬停卡片挂载单个 <video data-wall-clip="true"> 播放 */
  videoSrc?: string
  aspect: 'portrait' | 'landscape' | 'tall' | 'editorial'
  duration: string
  hasAudio: boolean
  featured?: boolean
  prompt: string
  modelId: string
  videoTypeId: string
  ratio: AspectRatioOption
  durationSec: number
  directorTags: Partial<Record<DirectorSlotKey, string>>
}

export const SHOWCASE_REELS: ShowcaseReelItem[] = [
  {
    id: 'mirror-steps',
    title: '镜中石阶',
    category: 'drama',
    categoryLabel: '短剧漫剧',
    image: '/home-reels/reel-mirror-steps.jpg',
    aspect: 'tall',
    duration: '10s',
    hasAudio: true,
    featured: true,
    prompt:
      '两名身着剪裁利落绛红西装的演员沿着海滨白色石阶缓缓下行，抬着一面极简金框落地镜，镜面完整映出清透的蓝绿海平线与流动云影，35mm 胶片颗粒，跟拍推进',
    modelId: 'doubao-seedance-2-0-260128',
    videoTypeId: 'short-drama',
    ratio: '9:16',
    durationSec: 10,
    directorTags: {
      style: '胶片实拍',
      camera: '低角度跟拍',
      lens: '35mm 纪实',
      color: '柯达 Portra',
      light: '自然斜阳',
    },
  },
  {
    id: 'rain-harbor',
    title: '雨夜霓虹港',
    category: 'film',
    categoryLabel: '影视大片',
    image: '/home-reels/reel-rain-harbor.jpg',
    aspect: 'landscape',
    duration: '10s',
    hasAudio: true,
    featured: true,
    prompt:
      '暮色细雨浸湿港城石板长巷，身着深炭色风衣的旅人驻足在暖琥珀与薄荷青玻璃雨棚下，地面水洼倒映柔和光斑，镜头从远景缓慢推近人物侧脸',
    modelId: 'MiniMax-H3',
    videoTypeId: 'cinema-film',
    ratio: '16:9',
    durationSec: 10,
    directorTags: {
      style: '写实电影',
      camera: '缓推中景',
      lens: '50mm 标准',
      color: '王家卫青橙',
      light: '雨夜柔光',
      location: '雨夜街巷',
    },
  },
  {
    id: 'sleeper-train',
    title: '雪原卧铺列车',
    category: 'film',
    categoryLabel: '影视大片',
    image: '/home-reels/reel-sleeper-train.jpg',
    aspect: 'landscape',
    duration: '10s',
    hasAudio: true,
    featured: true,
    prompt:
      '复古红木卧铺列车穿行于蓝调暮色雪松林间，车厢过道黄铜壁灯洒下暖橘柔光，丝绒门帘微晃，一道旅客剪影静立在发光包厢门口，对称构图缓推',
    modelId: 'MiniMax-H3',
    videoTypeId: 'cinema-film',
    ratio: '16:9',
    durationSec: 10,
    directorTags: {
      style: '写实电影',
      camera: '对称推轨',
      lens: '35mm 纪实',
      color: '温暖琥珀',
      light: '钨丝暖灯',
      location: '雪山列车',
    },
  },
  {
    id: 'night-station',
    title: '午夜加油站',
    category: 'film',
    categoryLabel: '影视大片',
    image: '/home-reels/reel-night-station.jpg',
    aspect: 'landscape',
    duration: '10s',
    hasAudio: true,
    prompt:
      '深夜空旷的公路加油站，顶棚冷白荧光灯与远处暖黄路灯交错照亮湿润柏油路面，远处警灯微弱闪烁，广角对称固定机位缓缓推进，强烈悬疑氛围',
    modelId: 'MiniMax-H3',
    videoTypeId: 'cinema-film',
    ratio: '16:9',
    durationSec: 10,
    directorTags: {
      style: '悬疑暗调',
      camera: '对称构图',
      lens: '24mm 广角',
      color: '青橙对比',
      light: '雨夜柔光',
      sound: '雨声街噪',
    },
  },
  {
    id: 'moon-bridge',
    title: '月夜跨海桥',
    category: 'mv',
    categoryLabel: '音乐 MV',
    image: '/home-reels/reel-moon-bridge.jpg',
    aspect: 'landscape',
    duration: '10s',
    hasAudio: true,
    featured: true,
    prompt:
      '满月悬于深蓝夜空，低角度贴地高速穿行在空旷跨海大桥双黄线中央，远处城市天际线泛着暖金光晕，海面浮起细碎月光波纹，电影宽银幕动态感',
    modelId: 'doubao-seedance-2-0-260128',
    videoTypeId: 'music-video',
    ratio: '21:9',
    durationSec: 10,
    directorTags: {
      style: '港风胶片',
      camera: '一镜到底',
      lens: '变形宽银幕',
      color: '蓝调夜色',
      light: '晴空自然光',
      sound: '音乐 + 音效',
    },
  },
  {
    id: 'vintage-radio',
    title: '旧频段收音机',
    category: 'ad',
    categoryLabel: '商业广告',
    image: '/home-reels/reel-vintage-radio.jpg',
    aspect: 'portrait',
    duration: '8s',
    hasAudio: true,
    prompt:
      '深橄榄绿复古便携收音机棚拍微距镜头，编织扬声器网布与泛黄刻度盘呈现细腻磨损纹理，金属旋钮轻转发出清脆阻尼咔哒声，柔光慢速环绕',
    modelId: 'MiniMax-H3',
    videoTypeId: 'commercial-ad',
    ratio: '3:4',
    durationSec: 8,
    directorTags: {
      style: '棚拍商业',
      camera: '极近微距',
      lens: '100mm 微距',
      color: '莫兰迪浅暖',
      light: '自然斜阳',
      location: '极简影棚',
    },
  },
  {
    id: 'night-store',
    title: '深夜便利店',
    category: 'drama',
    categoryLabel: '短剧漫剧',
    image: '/home-reels/reel-night-store.jpg',
    aspect: 'landscape',
    duration: '10s',
    hasAudio: true,
    prompt:
      '雨夜旧街便利店内部，顶灯冷青荧光照在斑驳收银台与绿色老式收音机上，玻璃门外雨雾中路灯泛出暖橙光晕，缓慢横移长镜头酝酿戏剧张力',
    modelId: 'doubao-seedance-2-0-260128',
    videoTypeId: 'cinema-film',
    ratio: '16:9',
    durationSec: 10,
    directorTags: {
      style: '悬疑暗调',
      camera: '中景叙事',
      lens: '35mm 纪实',
      color: '王家卫青橙',
      light: '雨夜柔光',
      location: '复古餐车',
    },
  },
  {
    id: 'actor-portrait',
    title: '老陈情绪特写',
    category: 'drama',
    categoryLabel: '短剧漫剧',
    image: '/home-reels/reel-actor-portrait.jpg',
    aspect: 'portrait',
    duration: '6s',
    hasAudio: true,
    prompt:
      '电影人像特写，身着深灰粗针毛衣的中年男子眼神克制地抬起头，喉结微动欲言又止，85mm 浅景深精准保留皮肤质感与细微眼神光',
    modelId: 'MiniMax-H3',
    videoTypeId: 'short-drama',
    ratio: '3:4',
    durationSec: 6,
    directorTags: {
      cast: '独白旁白者',
      style: '胶片实拍',
      camera: '近景特写',
      lens: '85mm 人像',
      color: '莫兰迪浅暖',
      sound: '人物对白同步',
    },
  },
  {
    id: 'editorial-closeup',
    title: '海岸定妆肖像',
    category: 'ad',
    categoryLabel: '商业广告',
    image: '/home-reels/reel-editorial-closeup.jpg',
    aspect: 'portrait',
    duration: '6s',
    hasAudio: false,
    prompt:
      '高定美妆与人物定妆测试镜头，细腻自然皮肤光泽与金色耳环微动，人物轻轻转头直视镜头，棚拍柔光箱勾勒干净面部明暗过渡',
    modelId: 'doubao-seedream-5-0-pro-260628',
    videoTypeId: 'concept-still',
    ratio: '3:4',
    durationSec: 6,
    directorTags: {
      style: '棚拍商业',
      camera: '近景特写',
      lens: '85mm 人像',
      color: '柯达 Portra',
      light: '自然斜阳',
    },
  },
  {
    id: 'director-filmstrip',
    title: '胶片导演台',
    category: 'concept',
    categoryLabel: '概念美学',
    image: '/skill-covers/e2868b61a94e52f5a48b0b18973a4154.webp',
    aspect: 'landscape',
    duration: '8s',
    hasAudio: true,
    prompt:
      '昏暗剪辑室桌面台灯泛起暖金柔光，一卷 35mm 发光胶片悬浮掠过手写分镜剧本，每一帧格内依次流转奇幻雪山与古堡动态画面，微距穿行推近',
    modelId: 'wan3.0-video-prime',
    videoTypeId: 'guofeng-anime',
    ratio: '16:9',
    durationSec: 8,
    directorTags: {
      style: '写实电影',
      camera: '缓推中景',
      lens: '50mm 标准',
      color: '温暖琥珀',
      light: '钨丝暖灯',
    },
  },
  {
    id: 'trench-portrait',
    title: '风衣定妆试镜',
    category: 'drama',
    categoryLabel: '短剧漫剧',
    image: '/home-reels/reel-trench-portrait.jpg',
    aspect: 'editorial',
    duration: '6s',
    hasAudio: true,
    prompt:
      '短发卡其风衣女主角试镜中近景，轻微呼吸与目光流转，极简中性灰影棚背景下呈现干净真实的院线级东方人像质感',
    modelId: 'MiniMax-H3',
    videoTypeId: 'cinema-film',
    ratio: '4:3',
    durationSec: 6,
    directorTags: {
      cast: '都市女主',
      style: '写实电影',
      camera: '近景特写',
      lens: '50mm 标准',
      color: '莫兰迪浅暖',
    },
  },
  {
    id: 'obsidian-silk',
    title: '黑曜石流体雕塑',
    category: 'concept',
    categoryLabel: '概念美学',
    image: '/craft-assets/obsidian-metallic-silk.jpg',
    aspect: 'editorial',
    duration: '8s',
    hasAudio: false,
    prompt:
      '暗调棚拍微距镜头，如液态黑曜石般的金属丝绸曲面在柔和冷白轮廓光下缓慢起伏折射，丝滑高定材质流体动效',
    modelId: 'MiniMax-H3',
    videoTypeId: 'commercial-ad',
    ratio: '16:9',
    durationSec: 8,
    directorTags: {
      style: '棚拍商业',
      camera: '固定机位',
      lens: '100mm 微距',
      color: '极简冷调',
      light: '轮廓逆光',
    },
  },
  {
    id: 'wabi-shadow',
    title: '和纸斜阳静物',
    category: 'concept',
    categoryLabel: '概念美学',
    image: '/craft-assets/wabi-architecture-light.jpg',
    aspect: 'editorial',
    duration: '6s',
    hasAudio: false,
    prompt:
      '极简建筑素水泥墙面与洞石长台，一道锋利的几何斜阳随时间缓缓移动，陶土红圆球投下干净拉长的静谧影线，固定机位延时摄影质感',
    modelId: 'doubao-seedream-5-0-pro-260628',
    videoTypeId: 'concept-still',
    ratio: '16:9',
    durationSec: 6,
    directorTags: {
      style: '极简建筑',
      camera: '固定机位',
      lens: '50mm 标准',
      color: '莫兰迪浅暖',
      light: '自然斜阳',
    },
  },
]

/* ===================== 导演 8 维参数面板配置 ===================== */

export interface DirectorSlotMeta {
  key: DirectorSlotKey
  label: string
  tileLabel: string
  subtitle: string
  accent: string
  groups: {
    title: string
    options: {
      label: string
      hint?: string
      swatch?: [string, string]
    }[]
  }[]
}

export const DIRECTOR_SLOTS: DirectorSlotMeta[] = [
  {
    key: 'cast',
    label: '角色',
    tileLabel: '添加角色',
    subtitle: '快速指定出镜人物原型，或在输入框中输入 @ 引用项目资产库角色',
    accent: '#f59e0b',
    groups: [
      {
        title: '常用角色原型',
        options: [
          { label: '风衣侦探', hint: '沉稳冷峻 · 写实男主' },
          { label: '国风剑客', hint: '青墨长袍 · 少年侠气' },
          { label: '都市女主', hint: '驼色风衣 · 细腻微表情' },
          { label: '未来机师', hint: '极简机能 · 动画主角' },
          { label: '双人对手戏', hint: '强戏剧张力构图' },
          { label: '独白旁白者', hint: '安静克制 · 情绪特写' },
        ],
      },
    ],
  },
  {
    key: 'style',
    label: '画风',
    tileLabel: '添加画风',
    subtitle: '匹配平台内置影视与动漫美术风格体系',
    accent: '#3a82f6',
    groups: [
      {
        title: '实拍影视',
        options: [
          { label: '写实电影', hint: '35mm 院线摄影质感' },
          { label: '港风胶片', hint: '潮湿夜色 · 柔和晕影' },
          { label: '悬疑暗调', hint: '高反差影调 · 紧张氛围' },
          { label: '棚拍商业', hint: '干净焦散 · 高定质感' },
          { label: '纪实手持', hint: '自然抓拍 · 临场呼吸感' },
          { label: '胶片实拍', hint: 'A24 文艺细腻颗粒' },
        ],
      },
      {
        title: '动漫与风格化',
        options: [
          { label: '国风动漫', hint: '东方意境 · 院线级光影' },
          { label: '日系赛璐璐', hint: '清透色彩 · 细腻云层' },
          { label: '水墨丹青', hint: '写意留白 · 流动墨韵' },
          { label: '皮克斯 3D', hint: '次表面散射 · 灵动表演' },
          { label: '赛博朋克', hint: '雨夜霓虹 · 机械细节' },
          { label: '极简建筑', hint: '克制留白 · 几何秩序' },
        ],
      },
    ],
  },
  {
    key: 'camera',
    label: '运镜',
    tileLabel: '添加运镜',
    subtitle: '精准控制景别、机位角度与电影摄影机轨迹',
    accent: '#4bb8a9',
    groups: [
      {
        title: '景别 Framing',
        options: [
          { label: '大远景', hint: '交待宏大空间环境' },
          { label: '全景定场', hint: '完整呈现人物与环境' },
          { label: '中景叙事', hint: '对白与肢体动作核心' },
          { label: '近景特写', hint: '放大微表情与眼神光' },
          { label: '极近微距', hint: '质感与道具细节冲击' },
          { label: '对称构图', hint: '建筑感秩序镜头' },
        ],
      },
      {
        title: '机位运动 Motion',
        options: [
          { label: '固定机位', hint: '克制沉稳 · 突出画面内部动势' },
          { label: '缓推中景', hint: 'Dolly In · 聚焦情绪升温' },
          { label: '低角度跟拍', hint: '赋予人物压迫与气场' },
          { label: '对称推轨', hint: '纵深走廊稳定前推' },
          { label: '环绕运镜', hint: '360° 空间张力与高潮时刻' },
          { label: '航拍拉升', hint: '无人机宏大收尾/开场' },
          { label: '滑动变焦', hint: '希区柯克式眩晕冲击' },
          { label: '一镜到底', hint: '连续空间调度穿行' },
        ],
      },
    ],
  },
  {
    key: 'lens',
    label: '镜头',
    tileLabel: '添加镜头',
    subtitle: '选择焦段与光学特性，塑造空间透视与景深虚化',
    accent: '#7c5cff',
    groups: [
      {
        title: '电影镜头焦段',
        options: [
          { label: '24mm 广角', hint: '开阔空间与环境纵深' },
          { label: '35mm 纪实', hint: '经典叙事黄金焦段' },
          { label: '50mm 标准', hint: '贴近人眼自然透视' },
          { label: '85mm 人像', hint: '奶油虚化 · 人物肖像' },
          { label: '变形宽银幕', hint: '椭圆形焦外与横向拉丝眩光' },
          { label: '100mm 微距', hint: '极致产品与皮肤纹理细节' },
        ],
      },
    ],
  },
  {
    key: 'color',
    label: '调色',
    tileLabel: '添加调色',
    subtitle: '锁定成片色彩科学、胶片 LUT 与冷暖倾向',
    accent: '#eb4d98',
    groups: [
      {
        title: '影视色彩风格',
        options: [
          { label: '柯达 Portra', hint: '温润肤色 · 经典胶片', swatch: ['#e6b89c', '#5b7b7a'] },
          { label: '王家卫青橙', hint: '浓郁翡翠青与琥珀暖', swatch: ['#227c70', '#e58e3d'] },
          { label: '温暖琥珀', hint: '黄昏金调 · 柔和怀旧', swatch: ['#d98a3c', '#5c341d'] },
          { label: '蓝调夜色', hint: '静谧暮蓝 · 都市孤独感', swatch: ['#243b6b', '#7fa1c3'] },
          { label: '莫兰迪浅暖', hint: '低饱和哑光高级灰', swatch: ['#c7beb0', '#8d8b84'] },
          { label: '极简冷调', hint: '冷银黑曜 · 科技感', swatch: ['#1e222a', '#94a3b8'] },
          { label: '青橙对比', hint: '商业大片高对比色彩', swatch: ['#0ea5a4', '#f97316'] },
          { label: '高反差黑白', hint: '经典黑白胶片银盐质感', swatch: ['#18181b', '#e4e4e7'] },
        ],
      },
    ],
  },
  {
    key: 'light',
    label: '灯光',
    tileLabel: '添加灯光',
    subtitle: '定义主光方向、色温反差与空气体积光氛围',
    accent: '#f59e0b',
    groups: [
      {
        title: '布光方案',
        options: [
          { label: '黄金时刻', hint: '低角度暖金逆光与长影' },
          { label: '自然斜阳', hint: '干净建筑几何明暗切线' },
          { label: '窗影斜阳', hint: '百叶窗/树影柔斑焦散' },
          { label: '雨夜柔光', hint: '潮湿漫反射与微弱霓虹' },
          { label: '钨丝暖灯', hint: '室内 3200K 温馨氛围光' },
          { label: '霓虹逆光', hint: '双色冷暖轮廓边缘勾光' },
          { label: '轮廓逆光', hint: '高级棚拍暗调雕塑感' },
          { label: '晴空自然光', hint: '通透明亮 · 柔和天光' },
        ],
      },
    ],
  },
  {
    key: 'location',
    label: '场景',
    tileLabel: '添加场景',
    subtitle: '快速设定故事发生的空间基底与环境细节',
    accent: '#8b5e3c',
    groups: [
      {
        title: '影视场景预设',
        options: [
          { label: '雨夜街巷', hint: '湿润石板路与霓虹倒影' },
          { label: '海滨石阶', hint: '地中海白墙与辽阔海面' },
          { label: '公路夜站', hint: '霓虹加油站与湿润柏油路' },
          { label: '复古餐车', hint: '冷荧光柜台 · 雨窗夜色' },
          { label: '雪山列车', hint: '红木车厢 · 暮色松雪' },
          { label: '极简影棚', hint: '纯净无影墙与洞石台面' },
        ],
      },
    ],
  },
  {
    key: 'sound',
    label: '声音',
    tileLabel: '添加声音',
    subtitle: '原生音画同步配乐、拟音与环境声场设定',
    accent: '#4bc068',
    groups: [
      {
        title: '原生音轨风格',
        options: [
          { label: '音乐 + 音效', hint: '完整电影配乐叠加环境拟音' },
          { label: '电影配乐', hint: '弦乐/钢琴情绪铺底' },
          { label: '海风环境声', hint: '纯粹空间白噪音与风声' },
          { label: '雨声街噪', hint: '细腻雨滴与远景城市声' },
          { label: '人物对白同步', hint: '自然人声口型与空间混响' },
          { label: '静音纯画面', hint: '仅输出高纯净视频画面' },
        ],
      },
    ],
  },
]

export const ASPECT_RATIO_OPTIONS: { id: AspectRatioOption; label: string; w: number; h: number }[] = [
  { id: 'AUTO', label: '自动', w: 16, h: 12 },
  { id: '16:9', label: '16:9', w: 18, h: 10 },
  { id: '9:16', label: '9:16', w: 10, h: 18 },
  { id: '1:1', label: '1:1', w: 14, h: 14 },
  { id: '21:9', label: '21:9', w: 20, h: 9 },
  { id: '4:3', label: '4:3', w: 16, h: 12 },
  { id: '3:4', label: '3:4', w: 12, h: 16 },
]

export const QUALITY_OPTIONS: { id: QualityOption; label: string; sub: string }[] = [
  { id: '720p', label: '720p', sub: '快速出片' },
  { id: '1080p', label: '1080p', sub: '标准高清' },
  { id: '2K', label: '2K', sub: '影院细腻' },
  { id: '4K', label: '4K', sub: '母带精修' },
]

export const REFERENCE_MODE_OPTIONS: { id: ReferenceMode; label: string; desc: string }[] = [
  { id: 'references', label: '多图参考', desc: '同时锁定角色、场景与画风参考' },
  { id: 'frames', label: '首尾帧', desc: '指定首帧与尾帧精准过渡运镜' },
  { id: 'text', label: '纯文生', desc: '仅依据导演提示词与参数创作' },
]

export const MENTION_SUGGESTIONS = [
  { id: 'char-chen', name: '老陈（沉稳中年）', type: '角色', color: '#f59e0b' },
  { id: 'char-lin', name: '林小雨（风衣女主）', type: '角色', color: '#f59e0b' },
  { id: 'scene-harbor', name: '雨夜霓虹港长巷', type: '场景', color: '#8b5e3c' },
  { id: 'prop-radio', name: '旧频段绿色收音机', type: '道具', color: '#3a82f6' },
  { id: 'style-portra', name: '柯达 35mm 胶片设定', type: '画风', color: '#4bb8a9' },
]
