/* ============================================================================
   flow Home — 精选 Hero × 双态交互瀑布流 × 双向参考体系数据
   - 仅作品影像与参考素材承载色彩，UI 骨架保持纯黑白暗房灯箱美学
   - 每项均对应平台真实模型目录（MODEL_CATALOG）与真实成套参考/成片素材
   ============================================================================ */

export type AgentRefGroupKey = 'style' | 'camera' | 'lens' | 'color' | 'light'

export interface AgentRefPreset {
  id: string
  group: AgentRefGroupKey
  groupLabel: string
  label: string
  /** 色彩 / 光影 / 美学双色光学色标（用于右侧 Agent 参考胶囊的精致视觉锚点） */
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

/* ===================== Agent 标准参考库（右侧参考轨） ===================== */

export const AGENT_REF_GROUPS: Array<{ key: AgentRefGroupKey; label: string }> = [
  { key: 'style', label: '风格' },
  { key: 'camera', label: '运镜' },
  { key: 'lens', label: '镜头' },
  { key: 'color', label: '色彩' },
  { key: 'light', label: '光影' },
]

export const AGENT_REF_PRESETS: AgentRefPreset[] = [
  // 风格
  { id: 'style-wes', group: 'style', groupLabel: '风格', label: '韦斯·安德森对称', swatch: ['#b93126', '#7eb6a6'] },
  { id: 'style-kodak5219', group: 'style', groupLabel: '风格', label: '柯达 5219 胶片', swatch: ['#1e3533', '#d99a4e'] },
  { id: 'style-koreeda', group: 'style', groupLabel: '风格', label: '35mm 日系实拍', swatch: ['#8bb5d6', '#e8dfd1'] },
  { id: 'style-hopper', group: 'style', groupLabel: '风格', label: '霍珀夜间油画', swatch: ['#142834', '#f2bd4e'] },
  { id: 'style-cel90', group: 'style', groupLabel: '风格', label: '90s 赛璐璐', swatch: ['#686aa8', '#f5b79c'] },
  { id: 'style-studio', group: 'style', groupLabel: '风格', label: '暗房棚拍白模', swatch: ['#18181b', '#d4d4d8'] },

  // 运镜
  { id: 'cam-static', group: 'camera', groupLabel: '运镜', label: '正面平视锁定' },
  { id: 'cam-onetake', group: 'camera', groupLabel: '运镜', label: '一镜到底跟拍' },
  { id: 'cam-dolly-back', group: 'camera', groupLabel: '运镜', label: '轨道缓速后拉' },
  { id: 'cam-low-track', group: 'camera', groupLabel: '运镜', label: '低机位推进' },
  { id: 'cam-orbit', group: 'camera', groupLabel: '运镜', label: '慢速环绕' },

  // 镜头
  { id: 'lens-35', group: 'lens', groupLabel: '镜头', label: '35mm 纪实' },
  { id: 'lens-50', group: 'lens', groupLabel: '镜头', label: '50mm 标准' },
  { id: 'lens-85', group: 'lens', groupLabel: '镜头', label: '85mm 浅景深' },
  { id: 'lens-24', group: 'lens', groupLabel: '镜头', label: '24mm 建筑广角' },
  { id: 'lens-anamorphic', group: 'lens', groupLabel: '镜头', label: '变形宽银幕' },

  // 色彩
  { id: 'color-crimson-mint', group: 'color', groupLabel: '色彩', label: '猩红 · 薄荷撞色', swatch: ['#b82924', '#72b6a4'] },
  { id: 'color-teal-amber', group: 'color', groupLabel: '色彩', label: '青暗 · 暖琥珀', swatch: ['#194644', '#e0923b'] },
  { id: 'color-summer-blue', group: 'color', groupLabel: '色彩', label: '湘南海盐蓝', swatch: ['#3876ad', '#f4ead8'] },
  { id: 'color-silver-bw', group: 'color', groupLabel: '色彩', label: '高反差银盐黑白', swatch: ['#111113', '#ededed'] },
  { id: 'color-pastel', group: 'color', groupLabel: '色彩', label: '霍克尼粉蓝', swatch: ['#e8909c', '#2095c9'] },

  // 光影
  { id: 'light-hard-55', group: 'light', groupLabel: '光影', label: '55° 午后硬影', swatch: ['#6e1d16', '#f1c799'] },
  { id: 'light-seaside', group: 'light', groupLabel: '光影', label: '通透海滨日光', swatch: ['#99c5e8', '#fff5de'] },
  { id: 'light-tungsten', group: 'light', groupLabel: '光影', label: '餐馆暖钨丝灯', swatch: ['#3c2214', '#f6ba5c'] },
  { id: 'light-godray', group: 'light', groupLabel: '光影', label: '体积丁达尔光束', swatch: ['#1f1f22', '#e8e8e6'] },
  { id: 'light-rain-neon', group: 'light', groupLabel: '光影', label: '雨窗霓虹散焦', swatch: ['#1c2738', '#e24646'] },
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
      agentRefIds: ['style-wes', 'color-crimson-mint', 'light-hard-55'],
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
        agentRefIds: ['style-kodak5219', 'cam-dolly-back', 'color-teal-amber'],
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
        agentRefIds: ['style-hopper', 'color-teal-amber', 'light-tungsten'],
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
        agentRefIds: ['color-silver-bw', 'light-godray', 'lens-35'],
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
        agentRefIds: ['style-studio', 'cam-static', 'lens-50'],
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
        agentRefIds: ['style-kodak5219', 'lens-85', 'light-tungsten'],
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
        agentRefIds: ['style-kodak5219', 'lens-85', 'light-tungsten'],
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
      agentRefIds: ['style-koreeda', 'cam-onetake', 'light-seaside'],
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
        agentRefIds: ['style-wes', 'color-crimson-mint', 'light-hard-55'],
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
        agentRefIds: ['color-pastel', 'lens-24', 'cam-static'],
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
        agentRefIds: ['style-wes', 'lens-50'],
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
        agentRefIds: ['color-teal-amber', 'light-rain-neon', 'lens-anamorphic'],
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
      agentRefIds: ['style-kodak5219', 'cam-dolly-back', 'light-tungsten'],
    },
  },
]
