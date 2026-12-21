/* ============================================================================
   flow Home — 精选 Hero × 双态交互瀑布流 × 双向参考体系数据
   - 仅作品影像与参考素材承载色彩，UI 骨架保持纯黑白暗房灯箱美学
   - 每项均对应平台真实模型目录（MODEL_CATALOG）与真实成套参考/成片素材
   ============================================================================ */

export type AgentRefGroupKey = 'lens' | 'camera' | 'shutter' | 'light' | 'tone' | 'medium'

export interface AgentRefDemo {
  id: string
  url: string
  caption: string
  note: string
}

export interface AgentRefPreset {
  id: string
  group: AgentRefGroupKey
  groupLabel: string
  label: string
  /** 详情页标题正下方的极简副题 */
  tagline: string
  /** 一句话通俗解释专业名词效果 */
  summary: string
  /** 三级详情页封面图下方的完整美学解读段落 */
  description: string
  /** 选中后写入提示词框的纯描述文本（右侧参考只注入文本，不直接引用图片） */
  promptText: string
  /** 4 组实景演示图（demos[0] 为二级代表图与三级封面图；全部均可预览并直接作为素材引用） */
  demos: [AgentRefDemo, AgentRefDemo, AgentRefDemo, AgentRefDemo]
  /** 色彩 / 光影 / 美学双色光学色标（辅助视觉辨识） */
  swatch?: [string, string]
}

export interface HomeUserRef {
  id: string
  url: string
  kind: 'image' | 'video'
  name: string
  isLocalObjectUrl?: boolean
}

export interface HomeComposerSeed {
  prompt: string
  modelId: string
  ratio: string
  resolution: string
  durationSec: number
  audioOn: boolean
  userRefs: HomeUserRef[]
  agentRefIds: string[]
}

export interface HomeHeroItem {
  id: string
  mediaKind: 'image' | 'video'
  image: string
  videoSrc?: string
  /** 右侧与 16:9 主画幅严格等高的参考素材列（3~4 张） */
  references: HomeUserRef[]
  prompt: string
  modelId: string
  /** 左下角极淡淡小字 `created by flow · ${modelDisplay}` */
  modelDisplay: string
  ratio: string
  resolution: string
  durationSec?: number
  audioOn?: boolean
  agentRefIds: string[]
  eager?: boolean
}

export interface ScrubFrameItem {
  url: string
  /** 仅悬停扫览时的极简帧角色提示（如「参考 1」「成片」） */
  tag: string
  isFinal?: boolean
}

export interface HomeWaterfallItem {
  id: string
  /** edit = 悬停垂直分隔线 Before/After 实时对比；generate = 悬停横向扫览多张参考图与成片 */
  mode: 'edit' | 'generate'
  /** 12 列精编栅格跨度（确保每行左右齐平、卡片宽大有呼吸感） */
  span: 3 | 4 | 5
  modelId: string
  modelDisplay: string
  prompt: string
  ratio: string
  resolution: string
  durationSec?: number
  audioOn?: boolean
  /** 偏编辑类：底图 / 编辑后成片（支持纯图或同步双视频实时分屏） */
  beforeImage?: string
  afterImage?: string
  beforeVideoSrc?: string
  afterVideoSrc?: string
  /** 偏生成类：主图、可选动态视频与 Horizontal Scrub Strip 序列（参考图... + 成品） */
  image?: string
  videoSrc?: string
  scrubFrames?: ScrubFrameItem[]
  /** 点击该卡片后自动载入底部输入框的左侧用户参考 + 右侧 Agent 参考 */
  userRefs: HomeUserRef[]
  agentRefIds: string[]
}

export type HomeFeedBlock =
  | { type: 'hero'; item: HomeHeroItem }
  | { type: 'waterfall'; id: string; items: HomeWaterfallItem[] }

/* ===================== 专业影像词库（右侧参考轨：6 类固定专业词汇 · 单选） ===================== */

export function formatAgentRefSnippet(preset: Pick<AgentRefPreset, 'groupLabel' | 'promptText'>): string {
  return `${preset.groupLabel}：${preset.promptText}`
}

export const AGENT_REF_GROUPS: Array<{ key: AgentRefGroupKey; label: string; subtitle: string }> = [
  { key: 'lens', label: '镜头', subtitle: '通过焦段与景别控制视野宽窄、空间透视和背景虚化' },
  { key: 'camera', label: '运镜', subtitle: '摄影机的运动轨迹与节奏，用来引导视线并塑造情绪' },
  { key: 'shutter', label: '快门', subtitle: '控制运动模糊与瞬间凝滞感，决定动作的凌厉或流动节奏' },
  { key: 'light', label: '布光', subtitle: '光源的方向、软硬质感与明暗反差，建立立体层次与氛围' },
  { key: 'tone', label: '影调', subtitle: '整体的明暗反差、冷暖倾向与色彩基调，确立第一眼情绪' },
  { key: 'medium', label: '介质', subtitle: '成像载体与材质肌理，决定颗粒感、宽容度与年代真实感' },
]

export const AGENT_REF_PRESETS: AgentRefPreset[] = [
  /* ---------- 1. 快门（6 项） ---------- */
  {
    id: 'shutter-180',
    group: 'shutter',
    groupLabel: '快门',
    label: '180° 标准快门',
    tagline: '自然流畅的电影动态模糊黄金比例',
    summary: '遵循 24fps 1/48s 的经典院线快门角度，动作衔接自然顺滑，贴近人眼观感。',
    description:
      '电影工业最标准的 180° 快门角（24fps 对应 1/48s 曝光）。既保留了快速运动时适度的自然拖影，又不会让画面显得糊散或生硬频闪，是人物对话、跟拍与日常叙事的默认基准。',
    promptText: '180° 标准电影快门（1/48s），自然克制的运动模糊，动作衔接流畅真实',
    demos: [
      { id: '1', url: '/home-showcase/p2-s03-old.jpg', caption: '门厅自然动态', note: '推门与摆臂动作带轻微自然拖影，贴近胶片实拍' },
      { id: '2', url: '/home-showcase/p3-dog-start.jpg', caption: '海风日常跟拍', note: '步伐与衣角摆动柔和连贯，无生硬电子感' },
      { id: '3', url: '/home-reels/reel-mirror-steps.jpg', caption: '石阶稳步下行', note: '移动人物轮廓自然过渡，兼顾清晰度与流动感' },
      { id: '4', url: '/home-showcase/p2-diner-waitress.jpg', caption: '室内叙事节奏', note: '标准帧率与快门角营造经典院线沉浸呼吸感' },
    ],
  },
  {
    id: 'shutter-fast-freeze',
    group: 'shutter',
    groupLabel: '快门',
    label: '高速定格 1/2000s',
    tagline: '极短曝光时间，凝固毫厘之间的爆发瞬间',
    summary: '用超高速快门彻底冻结飞溅水花、奔跑衣摆与高速动作，锐利度极高。',
    description:
      '将曝光压缩至千分之一秒以内，彻底抹除运动模糊。无论是飞溅的水珠、跃起的轮廓还是飘散的尘粒，每一根发丝与边缘都如刀刻般锐利清晰，带来强烈的力量感与凝固瞬间。',
    promptText: '1/2000s 超高速快门定格，零运动模糊，锐利冻结飞溅细节与高速动作瞬间',
    demos: [
      { id: '1', url: '/skill-covers/2738b39b89c4437f81d4432b25e290e0.webp', caption: '动作瞬间冻结', note: '高速冲突画面边缘锐利如静照，爆发力十足' },
      { id: '2', url: '/skill-covers/b0604653fe81608b932d150675f6443f.webp', caption: '凝滞飞跃时刻', note: '浮空姿态与环境细节纤毫毕现，张力拉满' },
      { id: '3', url: '/home-showcase/p3-dog-start.jpg', caption: '清晰日光抓拍', note: '奔跑毛发与光影边缘干净利落，毫无拖泥带水' },
      { id: '4', url: '/skill-covers/16e3d7d42d302a0d2b0410948a126834.webp', caption: '风暴锐利切面', note: '强风与飞雨在高速曝光下呈现出雕塑般质感' },
    ],
  },
  {
    id: 'shutter-slow-blur',
    group: 'shutter',
    groupLabel: '快门',
    label: '慢门动态拖影',
    tagline: '拉长曝光拖曳人物残影，渲染速度与迷离',
    summary: '降低快门速度保留大面积运动模糊，让主体静止清晰而周围人流或背景化作流线。',
    description:
      '采用 1/15s 至 1/4s 的慢速快门，刻意放大移动对象的动态拖影。静止主体依旧稳固清晰，流动的人群、车灯与雨丝则化作柔和拉长的线条，瞬间烘托出急迫、失神或诗意的时间流逝。',
    promptText: '慢速快门动态拖影（1/10s），流动人群与背景拉出柔美运动残影，静止主体清晰聚焦',
    demos: [
      { id: '1', url: '/skill-covers/7e0581b2c623501b8ae0c08235276cca.webp', caption: '流线动态过渡', note: '移动轮廓柔和拉长，塑造强烈的速度与情绪流动' },
      { id: '2', url: '/home-reels/reel-rain-harbor.jpg', caption: '雨夜柔化光迹', note: '雨丝与倒影在慢门下融化成湿润油画般的色带' },
      { id: '3', url: '/skill-covers/4507efadb5c76c381f98625e274a4bef.webp', caption: '眩晕迷离动势', note: '轻微拖拽残影强化人物内心的动摇与紧迫感' },
      { id: '4', url: '/home-reels/reel-sleeper-train.jpg', caption: '夜行车窗飞掠', note: '窗外灯影化作流畅光条，衬托车厢内的安静' },
    ],
  },
  {
    id: 'shutter-step-print',
    group: 'shutter',
    groupLabel: '快门',
    label: '抽帧阶梯拖影',
    tagline: '王家卫式跳跃帧率与梦幻残影情绪',
    summary: '低帧率拍摄配合慢门叠加抽帧重印，营造断续微颤的复古东方浪漫感。',
    description:
      '源自 90 年代香港电影经典的抽帧美学：以低帧率慢门捕捉动作，再重复印片拉回标准时长。画面呈现独特的跳跃韵律与半透明拖尾残影，极度适合深夜霓虹、追逐与情感恍惚瞬间。',
    promptText: '低帧率慢门抽帧效果（Step-printing），半透明跳跃拖影与轻微时间断裂感，迷离复古电影情绪',
    demos: [
      { id: '1', url: '/skill-covers/72130761272217eb946cc6cf72d34a94.webp', caption: '港夜抽帧迷离', note: '暧昧残影叠加浓烈霓虹，情绪浓度瞬间拉满' },
      { id: '2', url: '/skill-covers/cabce485b7f8595abec2e120ac39b603.webp', caption: '霓虹跳跃残影', note: '断续节奏感赋予镜头强烈的记忆回闪气质' },
      { id: '3', url: '/skill-covers/6fc1c32c278249428034d65b655ad4c0.webp', caption: '夜街复古幻影', note: '弱光拖影放大灯管色散与潮湿胶片颗感' },
      { id: '4', url: '/home-showcase/p1-saulleiter-rain.jpg', caption: '雨窗晃动印象', note: '模糊的前景层次与时间断续交织出诗意疏离' },
    ],
  },
  {
    id: 'shutter-90-crisp',
    group: 'shutter',
    groupLabel: '快门',
    label: '90° 锐利动作快门',
    tagline: '紧绷凌厉的窄角快门，强化打击与临场',
    summary: '收窄快门角至 90° 以下，减少拖影使每一帧动作都呈现颗粒分明的硬朗质感。',
    description:
      '常见于战争、悬疑与高强度动作场面的窄快门角技法（90° 或 45°）。运动模糊大幅消减后，每个动作帧都显得紧绷、脆利且略带焦躁感，瞬间放大危险氛围与视觉冲击。',
    promptText: '90° 窄角锐利快门（Narrow Shutter Angle），低运动模糊、动作干脆凌厉，强烈临场紧绷张力',
    demos: [
      { id: '1', url: '/skill-covers/9f1ff7bde52236df4e36bca64bd6bb33.webp', caption: '紧迫手持动作', note: '肩扛抖动配合窄快门让每一瞬都格外刺目真实' },
      { id: '2', url: '/skill-covers/65259225ef35f53bed7c82936956224f.webp', caption: '硬核史诗冲击', note: '尘土与碎屑在锐利快门下极具颗粒压迫感' },
      { id: '3', url: '/home-showcase/p2-suitmen-alert.jpg', caption: '警觉凝滞氛围', note: '克制干净的边缘轮廓放大一触即发的戏剧张力' },
      { id: '4', url: '/skill-covers/059f584af4642eff4c1ab2c32b0a394f.webp', caption: '高反差硬核帧', note: '浓重阴影与锐利动作切边打造冷峻锋利风格' },
    ],
  },
  {
    id: 'shutter-long-exp',
    group: 'shutter',
    groupLabel: '快门',
    label: '长曝光流光轨迹',
    tagline: '数秒连续曝光，将车灯与星云绘成光带',
    summary: '在三脚架稳固锁定下进行长时间曝光，把夜晚流动的光源记录成丝滑发光轨迹。',
    description:
      '使用 2 秒至数十秒的长时间曝光，让静止的建筑、山峦与水面化作镜面般深沉稳定，而穿梭的车尾灯、云层或灯影则凝聚为连续流畅的光带，呈现出超现实的时间雕塑感。',
    promptText: '三脚架长曝光摄影（Long Exposure），流动光影拉出丝滑光轨与如镜水面，静止建筑清晰锐利',
    demos: [
      { id: '1', url: '/home-reels/reel-night-station.jpg', caption: '公路夜色光痕', note: '静止夜空与长线条灯光勾勒出安静悬念' },
      { id: '2', url: '/home-reels/reel-moon-bridge.jpg', caption: '桥畔丝滑水面', note: '长曝光抹平细碎波纹，倒影如玻璃般澄澈' },
      { id: '3', url: '/home-showcase/p2-diner-ext.jpg', caption: '孤岛霓虹长曝', note: '恒定灯光散发饱满光晕，夜色深邃纯净' },
      { id: '4', url: '/home-reels/reel-night-store.jpg', caption: '午夜静止橱窗', note: '清晰细腻的建筑玻璃与柔和流动的街灯层次' },
    ],
  },

  /* ---------- 2. 镜头（6 项） ---------- */
  {
    id: 'lens-35',
    group: 'lens',
    groupLabel: '镜头',
    label: '35mm 纪实',
    tagline: '兼顾人物神态与环境故事的人文视角',
    summary: '最接近人文故事眼的焦段，既能清晰交代人物情绪，又自然保留环境空间关系。',
    description:
      '作为纪实摄影与故事片最常用的黄金焦段，35mm 拥有克制自然的微广角视野。它不会产生夸张的边缘变形，却能在一帧之内同时装下人物的呼吸细节与街道、室内的完整叙事线索。',
    promptText: '35mm 人文纪实定焦镜头拍摄，自然空间透视，主体清晰且保留丰富的环境叙事层次',
    demos: [
      { id: '1', url: '/home-showcase/p1-saulleiter-rain.jpg', caption: '雨窗街头纪实', note: '透过前景遮挡交代雨天街道氛围与行人关系' },
      { id: '2', url: '/home-showcase/p1-fanho-bw.jpg', caption: '窄巷石阶纵深', note: '温和广角收拢建筑两侧，突出光束中的孤影' },
      { id: '3', url: '/skill-covers/008258e3fc0c5a15647f8704c317145f.webp', caption: '写实城市日常', note: '不夸张畸变，最适合群像站位与纪实叙事' },
      { id: '4', url: '/home-showcase/p2-s03-old.jpg', caption: '门厅室内环境', note: '同时呈现人物动作、玻璃门结构与暖灯纵深' },
    ],
  },
  {
    id: 'lens-50',
    group: 'lens',
    groupLabel: '镜头',
    label: '50mm 标准',
    tagline: '贴近人眼自然比例的真实中焦',
    summary: '接近人眼自然透视的黄金中焦，人物比例匀称真实，最适合对话中景与产品定妆。',
    description:
      '透视关系与裸眼直视几乎完全一致，呈现出不偏不倚的诚实观感。人物五官与肩宽比例自然真实，背景虚化克制得体，非常适合双人对话、角色定妆照与精致静物特写。',
    promptText: '50mm 标准定焦镜头拍摄，真实自然的人眼透视比例，干净克制的焦外虚化与均衡构图',
    demos: [
      { id: '1', url: '/home-reels/reel-trench-portrait.jpg', caption: '风衣人像中景', note: '五官与肩宽比例自然零畸变，聚焦表演情绪' },
      { id: '2', url: '/home-showcase/p1-car-street.jpg', caption: '街边车辆正侧', note: '平实还原车身复古比例与街道背景距离' },
      { id: '3', url: '/home-reels/reel-vintage-radio.jpg', caption: '静物桌面特写', note: '柔和虚化背景杂物，主物体边缘锐利通透' },
      { id: '4', url: '/home-showcase/p1-man-mint.jpg', caption: '标准比例定妆', note: '服饰剪裁与头部大小严格贴合真实人体' },
    ],
  },
  {
    id: 'lens-85',
    group: 'lens',
    groupLabel: '镜头',
    label: '85mm 浅景深',
    tagline: '奶油焦外虚化与长焦空间压缩',
    summary: '电影级人像长焦，显著压缩前后景距离并化开奶油般虚化背景，让目光牢牢锁定主角。',
    description:
      '中长焦光学特性能够迅速剥离杂乱环境，将远处光点化为绵密柔和的散景光斑。微微压缩的空间感让面部轮廓更加立体精致，是最适合情感近景与情绪特写的人像利器。',
    promptText: '85mm 大光圈人像长焦镜头，极浅景深奶油般柔和焦外虚化，压缩空间背景，精准聚焦人物眼神',
    demos: [
      { id: '1', url: '/home-reels/reel-actor-portrait.jpg', caption: '情绪特写肖像', note: '背景彻底柔化为光斑，突出细腻眼神与皮肤纹理' },
      { id: '2', url: '/home-reels/reel-editorial-closeup.jpg', caption: '杂志感近景', note: '长焦压缩感让五官立体精致、背景干净纯粹' },
      { id: '3', url: '/home-showcase/p2-suitmen-alert.jpg', caption: '戏剧警觉近景', note: '在嘈杂餐馆中迅速剥离背景，放大人物张力' },
      { id: '4', url: '/skill-covers/063c3016c7a54099a81e1f46ddf573ee.webp', caption: '浅景深人像摄影', note: '发丝与肩部边缘自然过渡到柔和虚化层' },
    ],
  },
  {
    id: 'lens-24',
    group: 'lens',
    groupLabel: '镜头',
    label: '24mm 建筑广角',
    tagline: '开阔空间尺度与强烈纵深透视',
    summary: '拉宽视野并强化近大远小的空间张力，非常适合宏大建筑、街道纵深与建立全景。',
    description:
      '显著拓宽横向与纵向视场，放大前景与远景之间的尺度反差，让拱廊、摩天建筑与辽阔地貌充满视觉冲击力。常用于开场定场全景或凸显宏大场景中的人物渺小感。',
    promptText: '24mm 建筑广角镜头拍摄，开阔视野与强烈空间纵深透视，利落的水平与垂直建筑线条',
    demos: [
      { id: '1', url: '/home-showcase/p1-dechirico-arcade.jpg', caption: '拱廊透视延伸', note: '强烈灭点透视营造超现实的宏阔建筑空间' },
      { id: '2', url: '/skill-covers/919cebc879fa4cfab5bd4e6157dfee4b.webp', caption: '全景建立基准', note: '单张广角完整交代出入口、走廊与环境地标' },
      { id: '3', url: '/home-showcase/p1-hockney-pool.jpg', caption: '泳池别墅广角', note: '宽阔画面平衡蓝天、水面与现代平顶建筑' },
      { id: '4', url: '/skill-covers/b4dc29c12623199c1cd28c27fa0e8a7e.webp', caption: '巨物空间尺度', note: '利用广角对比凸显人物渺小与场景宏伟' },
    ],
  },
  {
    id: 'lens-anamorphic',
    group: 'lens',
    groupLabel: '镜头',
    label: '变形宽银幕',
    tagline: '椭圆散景与横向光晕的史诗银幕感',
    summary: '经典电影院宽画幅光学特性，呈现椭圆散景光斑、横向细微眩光与史诗银幕张力。',
    description:
      '变形电影镜头的柱面光学结构会带来标志性的纵向椭圆焦外光斑，并在强点光源处拉出克制的横向蓝青光晕。宽阔舒展的横向视野让每个镜头都自带院线级沉浸气场。',
    promptText: '变形宽银幕电影镜头拍摄（Anamorphic），宽阔史诗构图、柔和椭圆焦外光斑与轻微水平冷色眩光',
    demos: [
      { id: '1', url: '/skill-covers/3d752f00f6a8438ca0211bf7450a5239.webp', caption: '宽银幕电影构图', note: '横向延展的画幅容纳更丰富的环境叙事信息' },
      { id: '2', url: '/home-reels/reel-rain-harbor.jpg', caption: '雨夜椭圆光斑', note: '远景路灯与水洼倒影拉开标志性变形散景' },
      { id: '3', url: '/skill-covers/afc196b69d1f0c65dea15792c0197e46.webp', caption: '冷暖银幕眩光', note: '强点光源在横向产生克制而高级的电影光晕' },
      { id: '4', url: '/skill-covers/c6155dac277398f114060c696d65a665.webp', caption: '未来史诗宽画幅', note: '大景深与宽视角强化电影院级沉浸临场感' },
    ],
  },
  {
    id: 'lens-macro',
    group: 'lens',
    groupLabel: '镜头',
    label: '微距细节特写',
    tagline: '纤毫毕现的织物与微观材质肌理',
    summary: '极近距离放大织物纤维、金属拉丝与光影尘埃，用微小肌理传递高级电影质感。',
    description:
      '将对焦距离推进至毫米级，把精纺羊毛经纬、金属镀铬拉丝与细微光线过渡放大为视觉主角。极浅景深让焦点之外自然融化，以克制而细腻的触感表达高级工艺与情绪细节。',
    promptText: '电影微距特写镜头拍摄，极近对焦距离，纤毫毕现的材质肌理、金属镀铬高光与极浅景深过渡',
    demos: [
      { id: '1', url: '/home-showcase/p1-swatch-mint.jpg', caption: '薄荷绿羊毛织纹', note: '极近距清晰呈现精纺纱线经纬交织的质感' },
      { id: '2', url: '/home-showcase/p1-swatch-emerald.jpg', caption: '祖母绿面料肌理', note: '侧光勾勒织物细腻绒毛与深邃色彩层次' },
      { id: '3', url: '/home-showcase/p1-swatch-forest.jpg', caption: '森绿织物特写', note: '柔和光影渐变让单一材质也充满画面韵律' },
      { id: '4', url: '/home-showcase/p1-swatch-olive.jpg', caption: '橄榄褐纤维细节', note: '极简构图直观传达触感、厚度与高级克制' },
    ],
  },

  /* ---------- 3. 运镜（6 项 · 低机位推进置顶） ---------- */
  {
    id: 'cam-low-track',
    group: 'camera',
    groupLabel: '运镜',
    label: '低机位推进',
    tagline: '贴地仰拍前移，放大主角气场与张力',
    summary: '摄影机压低贴近地面并平滑向前推进，增强主角压迫感、速度张力与沉浸代入。',
    description:
      '将机位压低至贴近地面或台阶高度并沿中轴平稳前推，前景地面快速掠过，主体在微仰视角中逐渐填满画面。极具仪式感与力量压迫感，常用于主角登场与情绪递进。',
    promptText: '低机位贴地平滑向前推进运镜（Low-angle Dolly In），镜头稳步逼近主体，强化空间纵深与戏剧张力',
    demos: [
      { id: '1', url: '/home-reels/reel-mirror-steps.jpg', caption: '低角石阶迎镜', note: '机位贴近台阶仰拍并前移，突出人物仪式感' },
      { id: '2', url: '/skill-covers/2738b39b89c4437f81d4432b25e290e0.webp', caption: '动作压迫推进', note: '低角度近距跟进瞬间放大冲突与力量张力' },
      { id: '3', url: '/skill-covers/65259225ef35f53bed7c82936956224f.webp', caption: '低机位仰拍巨物', note: '贴地向前滑行强化庞然压迫与史诗尺度' },
      { id: '4', url: '/home-showcase/p1-car-street.jpg', caption: '路面平推接近', note: '前景路面快速后退，引导视线聚焦车身主体' },
    ],
  },
  {
    id: 'cam-dolly-back',
    group: 'camera',
    groupLabel: '运镜',
    label: '轨道缓速后拉',
    tagline: '由近及远缓缓退离，显露完整空间',
    summary: '摄影机沿轨道匀速缓慢后撤，由局部细节逐渐显露整个空间与人物孤立感。',
    description:
      '摄影机沿着轨道匀速平滑后撤，画面从紧贴主角的中近景缓缓拉开至完整环境。随着周围留白不断扩大，既能优雅揭示空间全貌，也能在结尾处留下一份安静深沉的孤寂余韵。',
    promptText: '电影轨道匀速缓速后拉运镜（Slow Dolly Out），平滑退出显露完整环境纵深与人物空间处境',
    demos: [
      { id: '1', url: '/home-showcase/p2-s03-old.jpg', caption: '门厅缓速后拉', note: '随角色推门步入，镜头平滑倒退拉开餐馆全貌' },
      { id: '2', url: '/skill-covers/216b4e19d7532f7fac0e069a754a5cff.webp', caption: '诗意长镜退远', note: '慢慢远离人物，把情绪留白交给辽阔背景' },
      { id: '3', url: '/skill-covers/504efcc72467b0f186665622b43a5ab1.webp', caption: '门框构图收尾', note: '从室内景别缓缓后撤形成经典剪影告别感' },
      { id: '4', url: '/home-reels/reel-night-station.jpg', caption: '公路渐远空镜', note: '后拉扩大周围夜色留白，制造安静悬念余韵' },
    ],
  },
  {
    id: 'cam-onetake',
    group: 'camera',
    groupLabel: '运镜',
    label: '一镜到底跟拍',
    tagline: '无剪辑连续穿梭，保持真实时间流逝',
    summary: '全程不切镜连续跟随角色移动与转场，保持真实连贯的时间流逝与呼吸节奏。',
    description:
      '摄影机以稳定器或轨道连续跟随角色穿门越廊、切换景别，全程不靠剪辑中断视线。时间与空间的完整连贯感让观众仿佛置身现场，行云流水地沉浸于整段表演调度之中。',
    promptText: '一镜到底长镜头平滑跟拍（One-take Tracking），无剪辑连续跟随主体穿梭空间，保持时间与视线连贯',
    demos: [
      { id: '1', url: '/skill-covers/d2c65629d041a70afc06e23a9cbeb6ad.webp', caption: '连续走廊穿行', note: '镜头紧随主角穿门换景，一气呵成保持沉浸' },
      { id: '2', url: '/home-showcase/p3-dog-start.jpg', caption: '海滨坡道跟拍', note: '自然承接俯身抱宠动作并顺势摇向大海空镜' },
      { id: '3', url: '/skill-covers/325c668eb93248f8bcca405734d78853.webp', caption: '空间转场调度', note: '借遮挡或前景擦镜丝滑衔接不同空间层次' },
      { id: '4', url: '/skill-covers/7e0581b2c623501b8ae0c08235276cca.webp', caption: '无痕动态过渡', note: '运镜速度与动作节奏严格匹配，零跳切感' },
    ],
  },
  {
    id: 'cam-orbit',
    group: 'camera',
    groupLabel: '运镜',
    label: '慢速环绕',
    tagline: '以主体为圆心平稳绕行，刻画立体空间',
    summary: '摄影机以主体为圆心平稳弧线绕行，立体展示人物轮廓与 360° 空间光影变化。',
    description:
      '镜头锁定中心人物或主体，沿着流畅的弧线轨迹平稳环绕。背景透视与环境光线随角度连续旋转，在不移动主角的前提下制造出极强的三维空间感与情绪高潮仪式感。',
    promptText: '以主体为圆心的平稳慢速环绕运镜（Slow Orbit），平滑旋转背景透视，立体刻画人物轮廓与空间光影',
    demos: [
      { id: '1', url: '/skill-covers/e0f19b18a3738b18041743ee7bb0b831.webp', caption: '360° 空间环游', note: '围绕中心场景展开，逐层揭示背面隐藏细节' },
      { id: '2', url: '/skill-covers/b0604653fe81608b932d150675f6443f.webp', caption: '凝滞环绕瞬间', note: '高速环绕配合时间凝滞强化视觉奇观张力' },
      { id: '3', url: '/home-showcase/p1-car-cutout.jpg', caption: '主体立体绕行', note: '均衡展示车身前脸、侧腰线与反光材质变化' },
      { id: '4', url: '/skill-covers/1f3faca83c378c338ac5a82e7487c67e.webp', caption: '节奏感卡点环绕', note: '随音乐鼓点变速旋转，赋予画面强烈动势' },
    ],
  },
  {
    id: 'cam-handheld',
    group: 'camera',
    groupLabel: '运镜',
    label: '沉浸手持跟拍',
    tagline: '肩扛呼吸微晃，贴身捕捉真实情绪',
    summary: '保留自然呼吸感与轻微晃动的肩扛机位，带来真实临场感与紧迫情绪参与度。',
    description:
      '放弃三脚架的机械冷静，保留摄影师呼吸与步伐带来的细腻晃动。这种贴身追随的临场感能让动作更显鲜活真实，在日常记录或情绪冲突戏份中迅速拉近观众与角色的距离。',
    promptText: '沉浸式轻手持肩扛跟拍运镜（Handheld Follow），带自然呼吸微晃与临场抓拍质感，紧贴角色视线与情绪',
    demos: [
      { id: '1', url: '/skill-covers/9f1ff7bde52236df4e36bca64bd6bb33.webp', caption: '贴身肩扛追随', note: '微微呼吸晃动把观众直接拉进角色身边' },
      { id: '2', url: '/skill-covers/db7e4306f7294075a2768671c76688b6.webp', caption: '复古 DV 手持感', note: '不完美的构图与抖动强化真实私人记忆感' },
      { id: '3', url: '/home-showcase/p3-webcam-ref.jpg', caption: '自然生活抓拍', note: '去掉冰冷三脚架距离感，动作更鲜活亲切' },
      { id: '4', url: '/skill-covers/4507efadb5c76c381f98625e274a4bef.webp', caption: '冲突临场逼近', note: '轻微急摇与焦距呼吸渲染紧绷戏剧气氛' },
    ],
  },
  {
    id: 'cam-static',
    group: 'camera',
    groupLabel: '运镜',
    label: '正面平视锁定',
    tagline: '稳如画框的静止机位与纯粹画内调度',
    summary: '摄影机完全静止锁定在三脚架上，依靠画内调度、光影位移与表演传递克制张力。',
    description:
      '将摄影机彻底锁定在水平正中机位，像一幅安静凝视的画框。当镜头不再抢戏，风拂树影、光线游移与人物进出画面的细微动作反而被无限放大，呈现克制而高级的电影韵味。',
    promptText: '完全静止锁定的三脚架正面平视机位（Locked-off Static Shot），稳如画框，靠画内调度与光影推进叙事',
    demos: [
      { id: '1', url: '/home-showcase/p1-house-base.jpg', caption: '建筑画框锁定', note: '机位不动让光线与斜影成为画面真正的主角' },
      { id: '2', url: '/home-showcase/p1-crimson-final.jpg', caption: '居中固定剧场', note: '克制的静止构图强化韦斯式幽默与秩序感' },
      { id: '3', url: '/skill-covers/088cb050c749de949d289e7358da148e.webp', caption: '诗意凝视静镜', note: '用稳定长凝视放大风、水雾与人物微妙呼吸' },
      { id: '4', url: '/skill-covers/b91ec8a88671c5c7e77d82f3682511fb.webp', caption: '经典舞台定镜', note: '不靠剪辑花招，完全以肢体走位完成笑点与情绪' },
    ],
  },

  /* ---------- 4. 布光（6 项） ---------- */
  {
    id: 'light-hard-55',
    group: 'light',
    groupLabel: '布光',
    label: '55° 午后硬影',
    tagline: '直射阳光切出锋利明快的几何暗影',
    summary: '低角度直射日光切出锋利几何阴影边缘，高对比明暗块面让画面利落有力。',
    description:
      '午后斜射的晴朗直射光没有任何柔光遮挡，在墙面与地面投下边界锐利如刀刻的几何阴影。高反差的明暗分割赋予画面强烈的建筑雕塑感与干脆利落的视觉节奏。',
    promptText: '55° 午后直射硬光斜切画面，阴影边缘锋利如几何折线，高饱和受光面与利落深影形成强烈雕塑感',
    swatch: ['#6e1d16', '#f1c799'],
    demos: [
      { id: '1', url: '/home-showcase/p1-style-crimson.jpg', caption: '斜切硬影红墙', note: '清晰的 55° 对角线暗影把平面外墙切成几何构图' },
      { id: '2', url: '/home-showcase/p1-crimson-final.jpg', caption: '车头精准切光', note: '日光硬边穿过车身与窗凹，立体感极强' },
      { id: '3', url: '/home-showcase/p1-dechirico-arcade.jpg', caption: '建筑长影阵列', note: '重复的硬边缘投影制造超现实时间凝固感' },
      { id: '4', url: '/craft-assets/wabi-architecture-light.jpg', caption: '素墙斜射光斑', note: '锐利光带在素雅材质上绘出极简建筑韵律' },
    ],
  },
  {
    id: 'light-seaside',
    group: 'light',
    groupLabel: '布光',
    label: '通透海滨日光',
    tagline: '海天漫反射补光与轻盈澄澈的晴日氛围',
    summary: '明亮清冽的海面反射天光，暗部充满柔和蓝白补光，人物通透且氛围愉悦。',
    description:
      '晴朗海面与云层构成巨大的天然反光板，为人物面部与阴影区注入清澈柔和的蓝白补光。高光轻盈不刺眼，暗部通透不浑浊，整幅画面自带夏日海风般的舒展与明亮气息。',
    promptText: '温暖通透的海滨自然日光，海面与云层提供柔和漫反射补光，高光轻盈通透，阴影干净不发脏',
    swatch: ['#99c5e8', '#fff5de'],
    demos: [
      { id: '1', url: '/home-showcase/p3-dog-start.jpg', caption: '斜坡海风逆光', note: '阳光洒满柏油路与波光海面，清新充满空气感' },
      { id: '2', url: '/home-reels/reel-mirror-steps.jpg', caption: '白阶海面反光', note: '明净白色石阶反弹柔和天光，红西装更显鲜亮' },
      { id: '3', url: '/home-showcase/p3-boy-cast.jpg', caption: '柔和自然肤色', note: '无强烈硬影遮挡面部，神态轻松明亮' },
      { id: '4', url: '/skill-covers/0b6da8f12a2501c3d2116f190690e9b2.webp', caption: '晴空童话光感', note: '饱满清澈的阳光洒向草地与远处海平线' },
    ],
  },
  {
    id: 'light-tungsten',
    group: 'light',
    groupLabel: '布光',
    label: '餐馆暖钨丝灯',
    tagline: '低色温局部暖光包裹的私密夜场',
    summary: '低色温复古吊灯倾泻浓郁金黄暖光，把夜色中的室内空间包裹得私密又充满故事。',
    description:
      '由单盏或几盏暖黄钨丝灯在暗夜室内点亮局部焦点，光线自然向四周衰落沉入深棕与酒红暗部。强烈的明暗聚光感把观众视线牢牢锁在对话桌面与人物表情之上。',
    promptText: '复古暖钨丝灯低色温室内布光，琥珀金黄局部顶光柔和晕开，周边暗部自然沉入深红与暗棕阴影',
    swatch: ['#3c2214', '#f6ba5c'],
    demos: [
      { id: '1', url: '/home-showcase/p2-briefcase-glow.jpg', caption: '金色面光爆发', note: '强烈暖金光源自下而上照亮震惊面庞与细节' },
      { id: '2', url: '/home-showcase/p2-diner-waitress.jpg', caption: '吊灯局部照明', note: '暖光聚焦吧台桌面与杯沿，远景自然暗去' },
      { id: '3', url: '/home-showcase/p1-hopper-night.jpg', caption: '深夜琥珀玻璃', note: '大片暖黄室内光向外倾泻，冷暖对比强烈' },
      { id: '4', url: '/skill-covers/5bfa5334052b70084ac8b0ea16b76475.webp', caption: '经典教父暖影', note: '低照度琥珀顶光雕刻深邃眼窝与复古权力感' },
    ],
  },
  {
    id: 'light-godray',
    group: 'light',
    groupLabel: '布光',
    label: '体积丁达尔光束',
    tagline: '穿透薄雾尘埃的实体光柱与神圣层次',
    summary: '逆光穿透烟雾、尘埃或细雨形成肉眼可见的光柱，让空气仿佛有了重量与神圣感。',
    description:
      '强烈背光或侧逆光穿过细雨、薄雾或室内悬浮微尘，在暗调空间中勾勒出肉眼可见的斜射光束。不仅清晰交代光源方向，更赋予空气雕塑般的体积感与宏大庄严的戏剧氛围。',
    promptText: '极具戏剧性的体积丁达尔光束（God Rays），炽烈逆光斜穿薄雾尘埃形成清晰可见的光柱与剪影层次',
    swatch: ['#1f1f22', '#e8e8e6'],
    demos: [
      { id: '1', url: '/home-showcase/p1-fanho-bw.jpg', caption: '窄巷逆光光柱', note: '一道洁白斜光切穿昏暗雾气，石阶层次分明' },
      { id: '2', url: '/skill-covers/1e6cfba392aceb8c44898fca94449c80.webp', caption: '电影级体积布光', note: '光束方向明确交代光源高度并营造空间纵深' },
      { id: '3', url: '/skill-covers/53d3a388e910953e6c2e50ef227590f4.webp', caption: '戏剧逆光轮廓', note: '强烈背光勾勒人物发丝边缘与悬浮尘粒' },
      { id: '4', url: '/skill-covers/abac33edb7b1b5b1807e57126b03247c.webp', caption: '东方烟岚光影', note: '大片雾气承载浓烈光柱，凸显仪式与史诗感' },
    ],
  },
  {
    id: 'light-rain-neon',
    group: 'light',
    groupLabel: '布光',
    label: '雨窗霓虹散焦',
    tagline: '潮湿玻璃与积水倒影交织的迷离夜色',
    summary: '潮湿玻璃与积水把城市红蓝霓虹晕散成流动光斑，充满迷离浪漫的夜色情绪。',
    description:
      '借由雨滴凝结的车窗与湿润沥青路面，将城市红青霓虹折射成层叠柔美的彩色散景。冷暖交错的湿润轮廓光轻轻勾勒人物剪影，渲染出细腻暧昧的都市雨夜情调。',
    promptText: '雨夜霓虹散焦氛围布光，潮湿玻璃与地面积水倒映红青暖冷光斑，柔和轮廓光烘托迷离夜色电影感',
    swatch: ['#1c2738', '#e24646'],
    demos: [
      { id: '1', url: '/home-reels/reel-rain-harbor.jpg', caption: '港城雨棚倒影', note: '琥珀与薄荷青玻璃折射在湿润石板路面上' },
      { id: '2', url: '/home-showcase/p1-saulleiter-rain.jpg', caption: '雨雾玻璃散焦', note: '前景水汽模糊霓虹车灯，色彩化作油画色块' },
      { id: '3', url: '/home-reels/reel-moon-bridge.jpg', caption: '夜色桥畔光晕', note: '幽蓝月色与柔和人工灯带交织出梦幻湿润感' },
      { id: '4', url: '/skill-covers/72130761272217eb946cc6cf72d34a94.webp', caption: '霓虹港夜情绪', note: '迷离彩光染亮潮湿脸庞，浓烈暧昧叙事张力' },
    ],
  },
  {
    id: 'light-chiaroscuro',
    group: 'light',
    groupLabel: '布光',
    label: '明暗戏剧布光',
    tagline: '单侧硬主光与大面积深邃暗部张力',
    summary: '大光比侧光保留大面积深邃暗部，仅提亮人物关键轮廓与眼神，张力十足。',
    description:
      '源自伦勃朗油画与黑色电影的高反差单侧布光：让大部分空间隐没于深邃黑影中，仅用精准光束雕刻人物半边面庞与眼神光。极致的明暗取舍瞬间拉满心理悬念与戏剧力量。',
    promptText: '伦勃朗式大光比明暗戏剧布光（Chiaroscuro），单侧主光雕塑立体面部，大面积深邃暗部强化悬疑张力',
    swatch: ['#0f0f12', '#c8c8cc'],
    demos: [
      { id: '1', url: '/skill-covers/794b1bff0c2982775858a903c28c60f8.webp', caption: '悬疑高反差影调', note: '暗影吞没半张面庞，瞬间拉满心理悬念' },
      { id: '2', url: '/skill-covers/16e3d7d42d302a0d2b0410948a126834.webp', caption: '黑泽明硬朗光比', note: '锐利明暗交界强化风暴与人物刚毅气场' },
      { id: '3', url: '/skill-covers/b69655fa55be6973258dd5183d2c7e60.webp', caption: '梦境幽暗单光', note: '极暗环境中孤立亮部营造超现实不安氛围' },
      { id: '4', url: '/skill-covers/ff5b81752db140da951506e56908b9e7.webp', caption: '银黑雕塑高光', note: '金属冷光精准勾边，极简高级的未来雕塑感' },
    ],
  },

  /* ---------- 5. 影调（6 项） ---------- */
  {
    id: 'tone-crimson-mint',
    group: 'tone',
    groupLabel: '影调',
    label: '猩红 · 薄荷撞色',
    tagline: '哑光猩红与低饱和薄荷绿的复古对话',
    summary: '高纯度哑光猩红与冷静低饱和薄荷绿正面碰撞，极具辨识度与精致戏剧趣味。',
    description:
      '以压低高光反光的哑光猩红铺满大面积背景，再将冷静克制的薄荷绿主体置于视觉中心，辅以温和奶油白作过渡。强烈却毫不刺眼的互补关系让画面一眼难忘。',
    promptText: '猩红与薄荷绿高级撞色方案，哑光猩红主背景搭配低饱和薄荷绿主体与奶油白点缀，色调复古纯净',
    swatch: ['#b82924', '#72b6a4'],
    demos: [
      { id: '1', url: '/home-showcase/p1-crimson-final.jpg', caption: '红墙薄荷西装', note: '补色精准克制，主人物一眼从墙面跳脱而出' },
      { id: '2', url: '/home-showcase/p1-style-crimson.jpg', caption: '哑光猩红基底', note: '压低高光反光让高饱和红显得高级而不刺眼' },
      { id: '3', url: '/home-showcase/p1-man-mint.jpg', caption: '低饱和薄荷绿', note: '冷调灰绿中和暖红冲击，服装质感温润耐看' },
      { id: '4', url: '/home-showcase/p1-car-cutout.jpg', caption: '奶油白缓冲色', note: '温和中间色作为过渡桥梁，让撞色更显和谐' },
    ],
  },
  {
    id: 'tone-teal-amber',
    group: 'tone',
    groupLabel: '影调',
    label: '青暗 · 暖琥珀',
    tagline: '经典院线冷暗阴影与暖金高光分离',
    summary: '好莱坞经典电影冷暖互补调色：暗部沉入深青蓝，高光与肤色泛出温暖琥珀金。',
    description:
      '电影工业中最经久不衰的色彩分离逻辑：将阴影与夜空压入沉稳青蓝，同时让室内灯源与人物肤色散发出温润琥珀光泽。冷暖互为衬托，显著提升画面通透度与情绪深度。',
    promptText: '电影级青暗与暖琥珀冷暖互补调色（Teal & Amber），阴影偏深青蓝，高光与室内光源呈现浓郁暖琥珀',
    swatch: ['#194644', '#e0923b'],
    demos: [
      { id: '1', url: '/home-showcase/p1-hopper-night.jpg', caption: '暖窗青街对照', note: '经典的电影冷暖分离，夜景层次鲜明通透' },
      { id: '2', url: '/home-reels/reel-rain-harbor.jpg', caption: '雨夜青琥珀光', note: '暖色灯笼与青蓝夜雾互为衬托，氛围饱满' },
      { id: '3', url: '/home-reels/reel-night-store.jpg', caption: '夜角温暖聚焦', note: '人物自动落在暖光区，冷暗街道负责衬托情绪' },
      { id: '4', url: '/home-showcase/p2-diner-ext.jpg', caption: '深夜冷暖建筑', note: '青蓝夜空压稳画面，暖红霓虹点亮视觉核心' },
    ],
  },
  {
    id: 'tone-summer-blue',
    group: 'tone',
    groupLabel: '影调',
    label: '湘南海盐蓝',
    tagline: '海风冲淡的澄澈蓝白与盛夏青春影调',
    summary: '被夏日海风冲淡的通透海盐蓝与温暖米白，散发青春、自由与清凉胶片气息。',
    description:
      '以清冽干净的海天蓝奠定画面主基调，搭配带有微微暖意的米白高光与自然健康的肤色。适度收敛反差后，画面仿佛被夏日海风吹过一般清凉透明，满载青春与自由回忆。',
    promptText: '湘南海盐蓝夏日清新调色，清澈海天蓝搭配柔和暖米白与干净肤色，轻微低反差通透日系影调',
    swatch: ['#3876ad', '#f4ead8'],
    demos: [
      { id: '1', url: '/home-showcase/p3-dog-start.jpg', caption: '蔚蓝海滨路口', note: '湛蓝海平线配干净水泥坡道，自带夏日呼吸感' },
      { id: '2', url: '/skill-covers/b2b9ba3e2e727b438e6e28a8783829f5.webp', caption: '北野武蓝调海风', note: '大面积克制海蓝沉淀出冷静又浪漫的青春情绪' },
      { id: '3', url: '/home-reels/reel-mirror-steps.jpg', caption: '镜中蓝绿海天', note: '澄澈天海映衬白石阶，画面通透干净如洗' },
      { id: '4', url: '/home-showcase/p3-boy-cast.jpg', caption: '暖白日光肤调', note: '保留清爽米白高光，肤色明亮自然不发冷' },
    ],
  },
  {
    id: 'tone-silver-bw',
    group: 'tone',
    groupLabel: '影调',
    label: '高反差银盐黑白',
    tagline: '剥离杂色，只留纯黑、高光白与结构',
    summary: '彻底剥离色彩干扰，以深邃纯黑与洁净高光白雕刻出隽永纪实与雕塑质感。',
    description:
      '抽离一切色相干扰后，线条、光影与人物神态被推至绝对焦点。深沉浓郁的黑阶、通透明亮的高光白与细腻的银盐灰阶过渡，让普通日常也能呈现出跨越时代的经典纪实美学。',
    promptText: '高反差银盐黑白胶片影调，纯净深黑暗部与通透亮白高光，细腻灰度过渡与经典银盐颗粒',
    swatch: ['#111113', '#ededed'],
    demos: [
      { id: '1', url: '/home-showcase/p1-fanho-bw.jpg', caption: '何藩银盐光阶', note: '去掉颜色后，几何线条与逆光光柱成为绝对焦点' },
      { id: '2', url: '/skill-covers/b91ec8a88671c5c7e77d82f3682511fb.webp', caption: '默片复古黑白', note: '经典电影灰阶对比赋予极强年代感与叙事韵味' },
      { id: '3', url: '/craft-assets/obsidian-metallic-silk.jpg', caption: '暗黑丝绸光泽', note: '纯黑背景下靠细腻银白高光勾勒优雅流体曲面' },
      { id: '4', url: '/craft-assets/wabi-architecture-light.jpg', caption: '极简建筑黑白', note: '克制中性灰阶突出光线切割与墙体质感' },
    ],
  },
  {
    id: 'tone-pastel',
    group: 'tone',
    groupLabel: '影调',
    label: '霍克尼粉蓝',
    tagline: '明快加州晴日色块与轻盈摩登氛围',
    summary: '明快饱满的加州晴日色板，泳池碧蓝、天空湛蓝与柔和粉白块面碰撞出轻盈摩登感。',
    description:
      '借鉴大卫·霍克尼画作中明亮纯粹的加州色彩语言：以澄澈泳池蓝和晴空蓝铺底，点缀温柔珊瑚粉与奶油白平坦色块。画面轻快舒展、毫无沉重暗影，洋溢现代艺术般的愉悦气息。',
    promptText: '大卫·霍克尼加州泳池明快粉蓝配色，纯粹碧蓝水面、晴日湛蓝天空与柔和珊瑚粉白平坦色块',
    swatch: ['#e8909c', '#2095c9'],
    demos: [
      { id: '1', url: '/home-showcase/p1-hockney-pool.jpg', caption: '加州粉白泳池', note: '高明度晴日色块洋溢轻快现代艺术气质' },
      { id: '2', url: '/home-showcase/p1-cel-anime.jpg', caption: '柔彩动画渐变', note: '粉紫与天蓝柔和衔接，自带梦幻轻盈情绪' },
      { id: '3', url: '/skill-covers/ebcaa3cea0bccd7275644adf95edc364.webp', caption: '复古淡彩美学', note: '低锐度柔雅粉彩呈现温润手绘艺术气息' },
      { id: '4', url: '/skill-covers/f2cad0187b5c44e8832f03c8393777e8.webp', caption: '华丽复古粉金', note: '柔粉与微金高光营造纸醉金迷的浪漫质感' },
    ],
  },
  {
    id: 'tone-wongkarwai',
    group: 'tone',
    groupLabel: '影调',
    label: '港风青红胶片',
    tagline: '幽深墨绿暗场与复古洋红霓虹晕染',
    summary: '浓郁迷离的墨绿青调与复古洋红霓虹交织，配合轻微抽帧颗粒感渲染东方浪漫。',
    description:
      '致敬 90 年代香港电影的独特夜色美学：荧光灯管将阴影染成幽深迷离的墨绿青调，洋红与暖橙霓虹在高光处晕染流淌。浓郁饱和却湿润耐看，每一帧都浸透都市浪漫与微妙惆怅。',
    promptText: '90s 港风胶片浓郁青红调色，幽深墨绿暗部、洋红与暖橙霓虹高光晕染，湿润微粒感充满浪漫情绪',
    swatch: ['#1b4d3e', '#d93848'],
    demos: [
      { id: '1', url: '/skill-covers/cabce485b7f8595abec2e120ac39b603.webp', caption: '港风霓虹 MV', note: '墨绿暗场托出浓郁红光，氛围感直击人心' },
      { id: '2', url: '/skill-covers/72130761272217eb946cc6cf72d34a94.webp', caption: '王家卫式夜色', note: '高浓度青绿与绯红交融，散发复古都市情绪' },
      { id: '3', url: '/skill-covers/6fc1c32c278249428034d65b655ad4c0.webp', caption: '80s 霓虹街头', note: '老式荧光灯管染出迷幻微粒感的胶片夜色' },
      { id: '4', url: '/home-showcase/p2-diner-waitress.jpg', caption: '暖红墨绿碰撞', note: '深色皮座与低饱和暖光塑造醇厚复古电影味' },
    ],
  },

  /* ---------- 6. 介质（6 项） ---------- */
  {
    id: 'medium-kodak5219',
    group: 'medium',
    groupLabel: '介质',
    label: '柯达 5219 负片',
    tagline: '温润绵密的 35mm 电影负片质感',
    summary: '经典的 35mm 电影负片质感，暗部温润绵密、高光柔和晕开并带细腻颗粒。',
    description:
      '还原经典 500T 电影胶片在低照度与混合灯光下的宽容度表现。暗部沉稳且保留细腻细节，高亮灯源柔和滚降并伴随克制的银盐颗粒，天然赋予人物肤色与夜景浓郁的银幕叙事味道。',
    promptText: '35mm 柯达 5219 电影负片成像，细腻有机银盐颗粒，暗部层次温润，高光柔和滚降',
    swatch: ['#1e3533', '#d99a4e'],
    demos: [
      { id: '1', url: '/home-showcase/p2-briefcase-glow.jpg', caption: '卡座暖光特写', note: '暗部深邃不死黑，皮肤保留真实琥珀色温过渡' },
      { id: '2', url: '/home-showcase/p2-diner-waitress.jpg', caption: '餐馆吧台实拍', note: '钨丝灯高光柔和散晕，红色卡座质感复古' },
      { id: '3', url: '/home-reels/reel-sleeper-train.jpg', caption: '夜行卧铺车厢', note: '弱光环境仍保持丰富色彩密度与胶片肌理' },
      { id: '4', url: '/home-showcase/p2-booth-briefcase.jpg', caption: '对峙双人中景', note: '柔和反差与轻微暗角还原 90s 独立电影味道' },
    ],
  },
  {
    id: 'medium-35mm-jp',
    group: 'medium',
    groupLabel: '介质',
    label: '35mm 日系胶片',
    tagline: '清透日光与克制松弛的生活实拍颗粒',
    summary: '清透克制的自然日光与轻微银盐颗粒，呈现温柔松弛的日系电影实拍介质。',
    description:
      '摒弃数码锐化与棚拍痕迹，保留柔和通透的自然天光与轻盈银盐颗粒。微微上扬的亮部灰阶与清澈空气感，让日常神态、衣褶与微风都呈现出真实真诚的胶片生命力。',
    promptText: '35mm 日系自然光胶片介质，清透柔和空气感，轻微胶片颗粒，克制平实的实拍宽容度',
    swatch: ['#8bb5d6', '#e8dfd1'],
    demos: [
      { id: '1', url: '/home-showcase/p3-dog-start.jpg', caption: '海滨斜坡日光', note: '自然海风与通透天色赋予画面呼吸感' },
      { id: '2', url: '/home-showcase/p3-boy-cast.jpg', caption: '少年自然神态', note: '无棚拍痕迹的自然漫射光贴合真实皮肤' },
      { id: '3', url: '/skill-covers/d8bdf1051a4ffb2a99c580ccb3677d24.webp', caption: '盛夏日系街头', note: '微过曝高光烘托明亮轻盈的夏日记忆' },
      { id: '4', url: '/home-reels/reel-mirror-steps.jpg', caption: '石阶海岸光线', note: '清澈蓝白环境与自然衣褶展现松弛实拍感' },
    ],
  },
  {
    id: 'medium-16mm',
    group: 'medium',
    groupLabel: '介质',
    label: '16mm 独立颗粒',
    tagline: '粗粝有机银盐肌理与复古独立电影感',
    summary: '更明显的 16mm 银盐粗颗粒与轻微光晕，营造私人化、纪实而迷人的年代温度。',
    description:
      '小画幅胶片天然拥有更鲜明的有机颗粒与略微柔和的解析力。强点光源边缘泛起克制的红橙光晕，非常适合独立短片、回忆闪回与充满手工呼吸感的纪实影像。',
    promptText: '16mm 电影胶片介质，鲜明有机银盐颗粒，柔和胶片分辨率与轻微高光光晕，复古独立电影质感',
    demos: [
      { id: '1', url: '/skill-covers/db7e4306f7294075a2768671c76688b6.webp', caption: '复古粗粒质感', note: '鲜明颗粒感直接建立真实年代与私人记忆温度' },
      { id: '2', url: '/home-reels/reel-vintage-radio.jpg', caption: '旧物柔润肌理', note: '细腻柔和的高光过渡让静物充满岁月包浆' },
      { id: '3', url: '/home-showcase/p3-webcam-ref.jpg', caption: '日常真实抓拍', note: '去掉过度数码锐化，人物神态更鲜活亲切' },
      { id: '4', url: '/home-showcase/p1-saulleiter-rain.jpg', caption: '雨窗胶片柔晕', note: '颗粒与水汽交织出油画般醇厚的色彩层次' },
    ],
  },
  {
    id: 'medium-oil-canvas',
    group: 'medium',
    groupLabel: '介质',
    label: '油画厚涂肌理',
    tagline: '细腻笔触与古典油画颜料覆盖质感',
    summary: '融合霍珀式光影与可见油画笔触肌理，在写实构图中赋予手工绘画厚度。',
    description:
      '在保留电影级构图与光影层次的同时，让墙面、夜空与水面呈现出微妙的油画颜料笔触与亚麻画布纹理。比纯摄影多一分凝练诗意与艺术馆般的静谧厚重感。',
    promptText: '油画画布厚涂艺术介质，细腻可见笔触肌理与古典颜料层次，融合电影夜景光影构图',
    swatch: ['#142834', '#f2bd4e'],
    demos: [
      { id: '1', url: '/home-showcase/p1-hopper-night.jpg', caption: '午夜油画街角', note: '浓郁暖黄玻璃与青蓝暗街呈现经典绘画厚度' },
      { id: '2', url: '/home-showcase/p1-hockney-pool.jpg', caption: '平坦丙烯色面', note: '干净饱满的现代绘画色块洋溢轻盈艺术气质' },
      { id: '3', url: '/home-showcase/p1-dechirico-arcade.jpg', caption: '形而上拱廊', note: '简洁笔触与超现实长影营造静谧梦境质感' },
      { id: '4', url: '/skill-covers/ebcaa3cea0bccd7275644adf95edc364.webp', caption: '复古淡彩画纸', note: '温润纸纹与低锐度笔触烘托怀旧美学气氛' },
    ],
  },
  {
    id: 'medium-cel90',
    group: 'medium',
    groupLabel: '介质',
    label: '90s 赛璐璐',
    tagline: '手绘墨线、平涂光影与复古胶片柔晕',
    summary: '复古手绘动画赛璐璐片质感，硬朗平涂阴影、手绘描线与浪漫柔光渐变天空。',
    description:
      '重现 1990 年代胶片时代经典动画的手工温度：干净利落的墨线勾勒人物轮廓，层次分明的平涂阴影塑造立体感，再叠以轻微胶片光学柔晕与细腻水彩背景，浪漫怀旧而不失锋利。',
    promptText: '1990 年代赛璐璐手绘动画胶片介质，干净墨线轮廓、层次分明平涂阴影与柔美胶片颗粒',
    swatch: ['#686aa8', '#f5b79c'],
    demos: [
      { id: '1', url: '/home-showcase/p1-cel-anime.jpg', caption: '复古动画静帧', note: '柔和色彩渐变与手绘线条构成怀旧质感' },
      { id: '2', url: '/skill-covers/de527ccd8e15c45d45dd1e01c4aff509.webp', caption: '通透云海天色', note: '明亮细腻的天空色阶增强浪漫戏剧张力' },
      { id: '3', url: '/skill-covers/059f584af4642eff4c1ab2c32b0a394f.webp', caption: '高反差硬核构图', note: '浓重阴影与锐利几何线条营造先锋气息' },
      { id: '4', url: '/skill-covers/8ea529bda9bb346cd651c4c5e0cf16cf.webp', caption: '日系漫剧分镜', note: '清晰角色轮廓与纯净背景区分主次关系' },
    ],
  },
  {
    id: 'medium-clay-studio',
    group: 'medium',
    groupLabel: '介质',
    label: '哑光棚拍白模',
    tagline: '极简暗棚与纯净哑光石膏雕塑材质',
    summary: '剥离花纹与杂色的哑光石膏雕塑介质，精准呈现结构、光影与肢体姿态。',
    description:
      '去掉繁杂的装饰花纹与多余环境色，在深炭灰暗房棚拍空间中以哑光石膏雕塑表面承接柔和轮廓光。非常适合姿态基准、建筑体块推演或极简工业美学的纯粹视觉表达。',
    promptText: '哑光石膏白模雕塑介质，深炭灰极简暗房棚拍背景，柔和轮廓光突出形体转折与体积结构',
    swatch: ['#18181b', '#d4d4d8'],
    demos: [
      { id: '1', url: '/home-showcase/p3-clay-ref.jpg', caption: '哑光白模动作态', note: '无花纹干扰，清晰交代重心与手部轮廓' },
      { id: '2', url: '/craft-assets/obsidian-metallic-silk.jpg', caption: '暗调雕塑丝绸', note: '极简暗棚突出高光曲线与柔和材质过渡' },
      { id: '3', url: '/home-showcase/p1-house-base.jpg', caption: '素白建筑骨架', note: '剥离颜色干扰，专注比例、体积与光影切割' },
      { id: '4', url: '/craft-assets/wabi-architecture-light.jpg', caption: '侘寂水泥光影', note: '素雅灰调材质放大斜射自然光的空间雕塑感' },
    ],
  },
]

export const AGENT_REF_MAP = new Map(AGENT_REF_PRESETS.map((item) => [item.id, item]))

/* ===================== 交替节律作品流（Hero ↔ 精致瀑布流，相邻区块零重复视觉） ===================== */

export const HOME_FEED_BLOCKS: HomeFeedBlock[] = [
  /* ---------- Hero 1：多参考融合电影静帧（韦斯·安德森猩红立面） ---------- */
  {
    type: 'hero',
    item: {
      id: 'hero-crimson-house',
      mediaKind: 'image',
      image: '/home-showcase/p1-crimson-final.jpg',
      eager: true,
      references: [
        { id: 'h1-ref-1', url: '/home-showcase/p1-house-base.jpg', kind: 'image', name: '素白立面构图' },
        { id: 'h1-ref-2', url: '/home-showcase/p1-style-crimson.jpg', kind: 'image', name: '猩红风格与斜影' },
        { id: 'h1-ref-3', url: '/home-showcase/p1-man-mint.jpg', kind: 'image', name: '薄荷西装人物设定' },
        { id: 'h1-ref-4', url: '/home-showcase/p1-car-cutout.jpg', kind: 'image', name: '复古奶油白车主体' },
      ],
      prompt:
        '35mm 柯达复古胶片摄影，完全正面平视、零透视畸变的极简对称几何构图。严格遵循图 1 建筑外墙比例与中上部单一方形深凹窗口骨架，迁移图 2 哑光猩红灰泥墙面与 55° 午后斜切硬阴影；窗口内伫立图 3 穿薄荷绿精纺羊毛西装、戴黑框眼镜的男士；墙底人行道水平停放图 4 复古奶油白双门小轿车，阳光精准斜切过车头与车尾。',
      modelId: 'doubao-seedream-5-5-261028',
      modelDisplay: 'Seedream 5.5',
      ratio: '16:9',
      resolution: '2K',
      agentRefIds: ['tone-crimson-mint', 'light-hard-55', 'medium-kodak5219'],
    },
  },

  /* ---------- Waterfall 1（6 张大卡 · 紧缝 10px · 全新影像世界，与 Hero 1 零视觉重复） ---------- */
  {
    type: 'waterfall',
    id: 'wf-block-1',
    items: [
      {
        id: 'wf-v2v-door-swap',
        mode: 'edit',
        span: 5,
        modelId: 'doubao-seedance-2-5-260628',
        modelDisplay: 'Seedance 2.5',
        beforeImage: '/home-showcase/p2-s03-old.jpg',
        afterImage: '/home-showcase/p2-szgirl-3view.jpg',
        beforeVideoSrc: '/home-showcase/p2-v03-old.mp4',
        afterVideoSrc: '/home-showcase/p2-v03-new.mp4',
        prompt:
          '严格锁定参考视频的轨道缓速后拉运镜轨迹、餐馆玻璃门、暖黄吊灯与所有背景元素原样不动，仅将推门步入的明黄紧身衣人物无损替换为参考图中的蓝白校服短发少女，自然衔接手部推门动作与环境冷暖反光。',
        ratio: '16:9',
        resolution: '1080P',
        durationSec: 5,
        audioOn: false,
        userRefs: [
          { id: 'wf1-r1', url: '/home-showcase/p2-s03-old.jpg', kind: 'image', name: '原镜头底片' },
          { id: 'wf1-r2', url: '/home-showcase/p2-szgirl-3view.jpg', kind: 'image', name: '替换主角三视图' },
        ],
        agentRefIds: ['medium-kodak5219', 'cam-dolly-back', 'tone-teal-amber'],
      },
      {
        id: 'wf-hopper-night',
        mode: 'generate',
        span: 4,
        modelId: 'qwen-image',
        modelDisplay: 'Qwen-Image',
        image: '/home-showcase/p1-hopper-night.jpg',
        scrubFrames: [
          { url: '/home-showcase/p1-fanho-bw.jpg', tag: '光影构图' },
          { url: '/home-showcase/p1-saulleiter-rain.jpg', tag: '雨夜色调' },
          { url: '/home-showcase/p2-diner-ext.jpg', tag: '街角空间' },
          { url: '/home-showcase/p1-hopper-night.jpg', tag: '成片', isFinal: true },
        ],
        prompt:
          '爱德华·霍珀绘画美学与电影摄影融合：午夜寂静街角的弧形大玻璃咖啡馆倾泻浓郁琥珀暖光，斜照在青蓝湿润街道与深红砖墙上，冷暖强对比、细腻油画笔触与胶片暗部层次。',
        ratio: '16:9',
        resolution: '2K',
        userRefs: [
          { id: 'wf6-r1', url: '/home-showcase/p1-fanho-bw.jpg', kind: 'image', name: '明暗光影参考' },
          { id: 'wf6-r2', url: '/home-showcase/p1-saulleiter-rain.jpg', kind: 'image', name: '雨夜色温参考' },
          { id: 'wf6-r3', url: '/home-showcase/p2-diner-ext.jpg', kind: 'image', name: '深夜街角空间' },
        ],
        agentRefIds: ['medium-oil-canvas', 'tone-teal-amber', 'light-tungsten'],
      },
      {
        id: 'wf-fanho-alley',
        mode: 'generate',
        span: 3,
        modelId: 'flux-kontext-pro',
        modelDisplay: 'FLUX Kontext',
        image: '/home-showcase/p1-fanho-bw.jpg',
        scrubFrames: [
          { url: '/home-showcase/p1-dechirico-arcade.jpg', tag: '纵深透视' },
          { url: '/home-showcase/p1-saulleiter-rain.jpg', tag: '街头氛围' },
          { url: '/home-showcase/p1-fanho-bw.jpg', tag: '成片', isFinal: true },
        ],
        prompt:
          '何藩黄金时代香港黑白银盐摄影：窄巷高阶梯纵深透视，一道极具戏剧张力的炽烈逆光丁达尔光束斜穿薄雾洒满石阶，孤身行人的剪影拾级而上，极致高反差黑白影调。',
        ratio: '16:9',
        resolution: '2K',
        userRefs: [
          { id: 'wf11-r1', url: '/home-showcase/p1-dechirico-arcade.jpg', kind: 'image', name: '阴影几何参考' },
          { id: 'wf11-r2', url: '/home-showcase/p1-saulleiter-rain.jpg', kind: 'image', name: '街头纪实参考' },
        ],
        agentRefIds: ['tone-silver-bw', 'light-godray', 'lens-35'],
      },
      {
        id: 'wf-clay-motion',
        mode: 'generate',
        span: 3,
        modelId: 'doubao-seedance-2-5-260628',
        modelDisplay: 'Seedance 2.5',
        image: '/home-showcase/p3-clay-ref.jpg',
        videoSrc: '/home-showcase/p3-clay-motion.mp4',
        scrubFrames: [
          { url: '/home-showcase/p3-webcam-ref.jpg', tag: '动作源' },
          { url: '/home-showcase/p3-boy-cast.jpg', tag: '角色比例' },
          { url: '/home-showcase/p3-clay-ref.jpg', tag: '成片', isFinal: true },
        ],
        prompt:
          '深炭灰纯色暗房棚底下的 3D 哑光石膏白模关节人偶动作复刻：完整迁移实拍摄像头中怀抱并轻柔左右摇晃逗宠的肢体韵律与重心起伏，保持清晰雕塑光影与零界面元素。',
        ratio: '16:9',
        resolution: '1080P',
        durationSec: 5,
        audioOn: false,
        userRefs: [
          { id: 'wf5-r1', url: '/home-showcase/p3-webcam-ref.jpg', kind: 'image', name: '真人动作参考' },
          { id: 'wf5-r2', url: '/home-showcase/p3-clay-ref.jpg', kind: 'image', name: '3D 白模首帧' },
        ],
        agentRefIds: ['medium-clay-studio', 'cam-static', 'lens-50'],
      },
      {
        id: 'wf-v2v-bar-swap',
        mode: 'edit',
        span: 4,
        modelId: 'doubao-seedance-2-5-260628',
        modelDisplay: 'Seedance 2.5',
        beforeImage: '/home-showcase/p2-diner-waitress.jpg',
        afterImage: '/home-showcase/p2-szgirl-3view.jpg',
        beforeVideoSrc: '/home-showcase/p2-v04-old.mp4',
        afterVideoSrc: '/home-showcase/p2-v04-new.mp4',
        prompt:
          '保留复古餐馆吧台镜头的机位推进、白色瓷杯蒸汽与红皮卡座暗部层次，将吧台前人物精准替换为蓝白校服女主，精准同步指尖轻触杯沿与侧头回望的表演神态。',
        ratio: '16:9',
        resolution: '1080P',
        durationSec: 5,
        audioOn: false,
        userRefs: [
          { id: 'wf7-r1', url: '/home-showcase/p2-szgirl-3view.jpg', kind: 'image', name: '角色三视图' },
          { id: 'wf7-r2', url: '/home-showcase/p2-diner-waitress.jpg', kind: 'image', name: '餐馆吧台光影' },
        ],
        agentRefIds: ['medium-kodak5219', 'lens-85', 'light-tungsten'],
      },
      {
        id: 'wf-briefcase-glow',
        mode: 'generate',
        span: 5,
        modelId: 'MiniMax-H3',
        modelDisplay: 'MiniMax H3',
        image: '/home-showcase/p2-briefcase-glow.jpg',
        scrubFrames: [
          { url: '/home-showcase/p2-booth-briefcase.jpg', tag: '参考 1' },
          { url: '/home-showcase/p2-suitmen-alert.jpg', tag: '参考 2' },
          { url: '/home-showcase/p2-diner-waitress.jpg', tag: '参考 3' },
          { url: '/home-showcase/p2-briefcase-glow.jpg', tag: '成片', isFinal: true },
        ],
        prompt:
          '1990 年代犯罪悬疑电影 35mm 胶片特写：红皮卡座木桌上哑光黑色密码箱被缓缓掀开一条缝隙，炽热神秘的金光瞬间涌出照亮黑西装男子震惊专注的面庞，浅景深烘托剧烈戏剧张力。',
        ratio: '16:9',
        resolution: '1080P',
        durationSec: 6,
        audioOn: true,
        userRefs: [
          { id: 'wf8-r1', url: '/home-showcase/p2-booth-briefcase.jpg', kind: 'image', name: '卡座对峙场景' },
          { id: 'wf8-r2', url: '/home-showcase/p2-suitmen-alert.jpg', kind: 'image', name: '主角面容锚点' },
        ],
        agentRefIds: ['medium-kodak5219', 'lens-85', 'light-tungsten'],
      },
    ],
  },

  /* ---------- Hero 2：35mm 日本海滨一镜到底视频（实拍感 + 3D 动作精控） ---------- */
  {
    type: 'hero',
    item: {
      id: 'hero-seaside-dog',
      mediaKind: 'video',
      image: '/home-showcase/p3-dog-start.jpg',
      videoSrc: '/home-showcase/p3-dog-final.mp4',
      references: [
        { id: 'h2-ref-1', url: '/home-showcase/p3-dog-start.jpg', kind: 'image', name: '海滨斜坡首帧' },
        { id: 'h2-ref-2', url: '/home-showcase/p3-boy-cast.jpg', kind: 'image', name: '海边少年定妆' },
        { id: 'h2-ref-3', url: '/home-showcase/p3-clay-ref.jpg', kind: 'image', name: '3D 抱宠动作指导' },
      ],
      prompt:
        '35mm 日本海边小镇夏日胶片实拍一镜到底长镜头，温暖通透的自然海滨日光与轻微胶片颗粒。紧接路口斑马线画面，少年弯腰温柔托起系暗红项圈的黑白斑点狗，严格复刻 3D 白模动作参考中的胸前轻摇逗宠节奏，随即笑着抱着小狗向画面右侧步出，留下 3 秒闪耀蔚蓝大海的静谧空镜。',
      modelId: 'doubao-seedance-2-5-260628',
      modelDisplay: 'Seedance 2.5',
      ratio: '16:9',
      resolution: '1080P',
      durationSec: 10,
      audioOn: true,
      agentRefIds: ['medium-35mm-jp', 'cam-onetake', 'light-seaside'],
    },
  },

  /* ---------- Waterfall 2（6 张大卡 · 紧缝 10px · 色彩/重绘/抠图/氛围多元调剂） ---------- */
  {
    type: 'waterfall',
    id: 'wf-block-2',
    items: [
      {
        id: 'wf-house-restyle',
        mode: 'edit',
        span: 4,
        modelId: 'doubao-seedream-5-5-261028',
        modelDisplay: 'Seedream 5.5',
        beforeImage: '/home-showcase/p1-house-base.jpg',
        afterImage: '/home-showcase/p1-crimson-final.jpg',
        prompt:
          '保留原建筑外墙比例、平视正立面几何与中心方形窗框结构，重绘为高饱和哑光猩红灰泥墙面，叠加 55° 午后斜切硬阴影，在窗口与路沿精准植入人物与复古奶油白汽车。',
        ratio: '16:9',
        resolution: '2K',
        userRefs: [
          { id: 'wf4-r1', url: '/home-showcase/p1-house-base.jpg', kind: 'image', name: '极简建筑底图' },
          { id: 'wf4-r2', url: '/home-showcase/p1-style-crimson.jpg', kind: 'image', name: '猩红风格源' },
        ],
        agentRefIds: ['tone-crimson-mint', 'light-hard-55', 'medium-kodak5219'],
      },
      {
        id: 'wf-hockney-pool',
        mode: 'generate',
        span: 5,
        modelId: 'qwen-image',
        modelDisplay: 'Qwen-Image',
        image: '/home-showcase/p1-hockney-pool.jpg',
        scrubFrames: [
          { url: '/home-showcase/p1-cel-anime.jpg', tag: '笔触参考' },
          { url: '/home-showcase/p1-dechirico-arcade.jpg', tag: '建筑几何' },
          { url: '/home-showcase/p1-hockney-pool.jpg', tag: '成片', isFinal: true },
        ],
        prompt:
          '大卫·霍克尼加州泳池美学启发的现代建筑静帧：纯粹湛蓝晴空、粉白现代主义平顶玻璃别墅与几何波纹泳池，锐利晴日建筑阴影、饱满平坦的色彩块面。',
        ratio: '16:9',
        resolution: '2K',
        userRefs: [
          { id: 'wf9-r1', url: '/home-showcase/p1-cel-anime.jpg', kind: 'image', name: '色彩笔触参考' },
          { id: 'wf9-r2', url: '/home-showcase/p1-dechirico-arcade.jpg', kind: 'image', name: '建筑影调参考' },
        ],
        agentRefIds: ['tone-pastel', 'lens-24', 'cam-static'],
      },
      {
        id: 'wf-swatch-turnaround',
        mode: 'generate',
        span: 3,
        modelId: 'doubao-seedream-5-5-261028',
        modelDisplay: 'Seedream 5.5',
        image: '/home-showcase/p1-man-mint.jpg',
        scrubFrames: [
          { url: '/home-showcase/p1-swatch-mint.jpg', tag: '参考 1' },
          { url: '/home-showcase/p1-swatch-forest.jpg', tag: '参考 2' },
          { url: '/home-showcase/p1-swatch-emerald.jpg', tag: '参考 3' },
          { url: '/home-showcase/p1-man-mint.jpg', tag: '成片', isFinal: true },
        ],
        prompt:
          '电影级人物三视图定妆照（正面、纯侧面、背面等比例并排），柔和中性灰无影棚背景。严格提取面料色卡中的低饱和薄荷绿精纺羊毛织物肌理裁剪为修身复古西装，搭配浅米白衬衫、细黑领带与黑框方镜。',
        ratio: '16:9',
        resolution: '2K',
        userRefs: [
          { id: 'wf2-r1', url: '/home-showcase/p1-swatch-mint.jpg', kind: 'image', name: '薄荷绿面料色卡' },
          { id: 'wf2-r2', url: '/home-showcase/p1-swatch-forest.jpg', kind: 'image', name: '森绿质感参考' },
          { id: 'wf2-r3', url: '/home-showcase/p1-swatch-emerald.jpg', kind: 'image', name: '祖母绿织纹参考' },
        ],
        agentRefIds: ['medium-kodak5219', 'lens-50', 'light-seaside'],
      },
      {
        id: 'wf-mirror-steps',
        mode: 'generate',
        span: 3,
        modelId: 'doubao-seedance-2-0-260128',
        modelDisplay: 'Seedance 2.0',
        image: '/home-reels/reel-mirror-steps.jpg',
        scrubFrames: [
          { url: '/home-reels/reel-editorial-closeup.jpg', tag: '人像质感' },
          { url: '/home-reels/reel-trench-portrait.jpg', tag: '服装色调' },
          { url: '/home-reels/reel-mirror-steps.jpg', tag: '成片', isFinal: true },
        ],
        prompt:
          '两名身着利落绛红西装的演员沿地中海白色石阶缓缓下行，抬着一面极简金框落地镜，镜面清澈映出蓝绿海平线与流动云影，35mm 胶片颗粒、低角度平滑跟拍。',
        ratio: '9:16',
        resolution: '1080P',
        durationSec: 8,
        audioOn: true,
        userRefs: [
          { id: 'wf10-r1', url: '/home-reels/reel-editorial-closeup.jpg', kind: 'image', name: '人像妆造参考' },
          { id: 'wf10-r2', url: '/home-reels/reel-trench-portrait.jpg', kind: 'image', name: '银幕表演参考' },
        ],
        agentRefIds: ['cam-low-track', 'lens-35', 'light-seaside'],
      },
      {
        id: 'wf-car-matting',
        mode: 'edit',
        span: 4,
        modelId: 'birefnet-hr',
        modelDisplay: 'BiRefNet HR',
        beforeImage: '/home-showcase/p1-car-cutout.jpg',
        afterImage: '/home-showcase/p1-car-street.jpg',
        prompt:
          '精准分离街景中的 1970 年代复古奶油白双门小轿车主体，完整保留镀铬保险杠高光、白边轮胎与玻璃窗透射层次，输出干净纯白底棚拍资产供下游多镜合成复用。',
        ratio: '16:9',
        resolution: '2K',
        userRefs: [
          { id: 'wf3-r1', url: '/home-showcase/p1-car-street.jpg', kind: 'image', name: '欧洲老城街拍原图' },
        ],
        agentRefIds: ['cam-static'],
      },
      {
        id: 'wf-rain-harbor',
        mode: 'generate',
        span: 5,
        modelId: 'MiniMax-H3',
        modelDisplay: 'MiniMax H3',
        image: '/home-reels/reel-rain-harbor.jpg',
        scrubFrames: [
          { url: '/home-reels/reel-night-store.jpg', tag: '雨夜街灯' },
          { url: '/home-reels/reel-night-station.jpg', tag: '冷暖反差' },
          { url: '/home-showcase/p1-saulleiter-rain.jpg', tag: '雨雾景深' },
          { url: '/home-reels/reel-rain-harbor.jpg', tag: '成片', isFinal: true },
        ],
        prompt:
          '暮色细雨浸湿港城石板长巷，身着深炭色风衣的旅人驻足在暖琥珀与薄荷青玻璃雨棚下，地面水洼倒映柔和光斑，镜头从远景缓慢推近人物侧脸，电影级雨夜氛围。',
        ratio: '16:9',
        resolution: '1080P',
        durationSec: 10,
        audioOn: true,
        userRefs: [
          { id: 'wf12-r1', url: '/home-reels/reel-night-store.jpg', kind: 'image', name: '雨夜便利店光色' },
          { id: 'wf12-r2', url: '/home-reels/reel-night-station.jpg', kind: 'image', name: '深夜公路灯光' },
        ],
        agentRefIds: ['tone-teal-amber', 'light-rain-neon', 'lens-anamorphic'],
      },
    ],
  },

  /* ---------- Hero 3：1990s 深夜复古餐馆 V2V 轨道长镜头 ---------- */
  {
    type: 'hero',
    item: {
      id: 'hero-pulp-diner',
      mediaKind: 'video',
      image: '/home-showcase/p2-s03-old.jpg',
      videoSrc: '/home-showcase/p2-v03-new.mp4',
      references: [
        { id: 'h3-ref-1', url: '/home-showcase/p2-s03-old.jpg', kind: 'image', name: '原片推门运镜' },
        { id: 'h3-ref-2', url: '/home-showcase/p2-szgirl-3view.jpg', kind: 'image', name: '新女主三视图' },
        { id: 'h3-ref-3', url: '/home-showcase/p2-diner-ext.jpg', kind: 'image', name: '深夜霓虹餐馆外景' },
      ],
      prompt:
        '1990 年代美国独立电影 35mm 柯达 5219 胶片实拍质感，平稳克制的电影轨道缓速后拉跟拍。保留原片餐馆玻璃门、铜铃微晃、红皮卡座与暖黄彩绘吊灯光晕，无缝替换主角为穿深蓝白拼色校服、高马尾的少女，手推玻璃门沉稳步入深夜餐馆。',
      modelId: 'doubao-seedance-2-5-260628',
      modelDisplay: 'Seedance 2.5',
      ratio: '16:9',
      resolution: '1080P',
      durationSec: 5,
      audioOn: true,
      agentRefIds: ['medium-kodak5219', 'cam-dolly-back', 'light-tungsten'],
    },
  },
]
