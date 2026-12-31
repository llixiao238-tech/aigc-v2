/* ============================================================================
   flow Home — 精选 Hero × 双态交互瀑布流 × 双向参考体系数据
   - 仅作品影像与参考素材承载色彩，UI 骨架保持纯黑白暗房灯箱美学
   - 每项均对应平台真实模型目录（MODEL_CATALOG）与真实成套参考/成片素材
   ============================================================================ */

export type AgentRefGroupKey = 'lens' | 'camera' | 'shutter' | 'light' | 'tone' | 'medium'

export type StyleTierKey = 'basic' | 'mixed'

export const STYLE_TIERS: Array<{ key: StyleTierKey; label: string; shortLabel: string; hint: string }> = [
  { key: 'basic', label: '基础术语', shortLabel: '基础', hint: '单一维度的底层影视原子语言' },
  { key: 'mixed', label: '混合风格', shortLabel: '混合', hint: '多维度叠加的复合影视美学、转场、特效与大师风格' },
]

export const STYLE_TIER_MAP = new Map(STYLE_TIERS.map((t) => [t.key, t]))

/** 导演空间 v1.4：5 大纯原子一级维度（构图 / 色彩 / 光影 / 运镜 / 画风） */
export type DirectorDimensionKey =
  | 'composition'
  | 'color'
  | 'lighting'
  | 'movement'
  | 'artStyle'

/** 向后兼容旧类型名 */
export type CinemaDimensionKey = DirectorDimensionKey

export const DIRECTOR_DIMENSIONS: Array<{
  key: DirectorDimensionKey
  code: string
  label: string
  en: string
  hint: string
}> = [
  { key: 'composition', code: '01', label: '构图', en: 'COMP', hint: '景别、机位、构图框景与焦段景深' },
  { key: 'color', code: '02', label: '色彩', en: 'COLOR', hint: '影视调色、银幕色板与胶片洗印影调' },
  { key: 'lighting', code: '03', label: '光影', en: 'LIGHT', hint: '3D 实景控光、塑形方向、光质硬度与影调反差' },
  { key: 'movement', code: '04', label: '运镜', en: 'MOVE', hint: '摄影机空间运动轨迹、变焦与体感节奏' },
  { key: 'artStyle', code: '05', label: '画风', en: 'STYLE', hint: '实拍胶片、动漫插画、传统绘画、手作与三维媒介' },
]

export const DIRECTOR_DIMENSION_MAP = new Map(DIRECTOR_DIMENSIONS.map((d) => [d.key, d]))
export const CINEMA_DIMENSIONS = DIRECTOR_DIMENSIONS
export const CINEMA_DIMENSION_MAP = DIRECTOR_DIMENSION_MAP

export type MixedCategoryKey =
  | 'vfx_shutter'
  | 'editing_trans'
  | 'optics_atmo'
  | 'rig_motion'
  | 'auteur_style'

export const MIXED_CATEGORIES: Array<{
  key: MixedCategoryKey
  label: string
  hint: string
}> = [
  { key: 'vfx_shutter', label: '特效与快门', hint: '升降格、抽帧、故障、粒子与视效奇观' },
  { key: 'editing_trans', label: '转场与剪辑', hint: '匹配剪辑、叠化擦镜、分屏与蒙太奇语法' },
  { key: 'optics_atmo', label: '氛围光与滤镜', hint: '眩光柔镜、胶片规格、霓虹与彩色氛围光' },
  { key: 'rig_motion', label: '载具与复合运镜', hint: 'FPV 穿梭、胸挂、航拍追车、一镜到底与特殊机位' },
  { key: 'auteur_style', label: '导演与流派美学', hint: '电影流派影调、大师构图与跨媒介混剪' },
]

export const MIXED_CATEGORY_MAP = new Map(MIXED_CATEGORIES.map((c) => [c.key, c]))

/** 03 光影连续参数模型（支持无级调节与卡片相似度匹配） */
export interface LightingParams {
  /** -180 ~ +180 (deg, 连续值; 卡片匹配取 abs) */
  azimuth: number
  /** -60 ~ +90 (deg, 连续值) */
  elevation: number
  /** 0 ~ 100 (%, 0=柔光, 50=中性自然光, 100=硬光) */
  hardness: number
  /** 0 ~ 100 (%, 0=极高调, 50=中性, 100=极强反差 Chiaroscuro) */
  contrast: number
}

/** 3D 打光台实时编译输出接口 */
export interface CustomLightingPrompt {
  params: LightingParams
  nearestPresetId: string
  matchScore: number
  promptZh: string
  promptEn: string
}

export interface LightingAnchorSpec extends LightingParams {
  /** direction=方向塑形4维匹配 | hardness=光质硬度主导 | contrast=影调光比主导 */
  anchorMode: 'direction' | 'hardness' | 'contrast'
}

export interface ColorFilterTags {
  /** 1=极冷凛冽 | 2=清冷微青 | 3=冷暖对冲 | 4=暖金炽热 */
  temp: 1 | 2 | 3 | 4
  /** 1=高明清透 | 2=柔和哑光 | 3=均衡自然 | 4=深黑强反差 */
  contrast: 1 | 2 | 3 | 4
  /** 1=无彩/单色 | 2=克制限色 | 3=饱满浓郁 | 4=高纯绚烂 */
  chroma: 1 | 2 | 3 | 4
  /** 1=写实原色 | 2=银盐胶片 | 3=复古印染 | 4=先锋异色 */
  stylization: 1 | 2 | 3 | 4
}

export type ViewfinderOverlayType =
  | 'thirds'
  | 'golden-spiral'
  | 'center-cross'
  | 'symmetry-axis'
  | 'one-point'
  | 'two-point'
  | 'diagonal'
  | 'triangle'
  | 'frame-in-frame'
  | 'short-side'
  | 'lead-room'
  | 'shot-scale-guide'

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
  /** 风格层级：基础术语（5大纯原子）/ 混合风格（多维复合美学、特效与转场） */
  tier: StyleTierKey
  /** 二级筛选器 key（如 comp_shot_size | comp_angle | comp_framing | comp_lens | light_dir | move_rot | style_anime） */
  vsSubcat?: string
  /** 二级筛选器中文名称 */
  subcatLabel?: string
  /** 三级小组 key（如构图与框景 A/B/C，焦段/景深） */
  subGroup?: string
  /** 三级小组中文名称 */
  subGroupLabel?: string
  /** 混合风格分区归属 */
  mixedCategory?: MixedCategoryKey
  /** 同槽互斥组 key（如 'mutex-shot-size' | 'mutex-angle' | 'mutex-focal' | 'mutex-light-dir'） */
  mutexGroup?: string
  /** 涉及的 5 维原子标签（基础项严格为 1 个主维度；混合项可关联 1~3 个维度） */
  dimensions: DirectorDimensionKey[]
  /** 详情页标题正下方的极简副题 */
  tagline: string
  /** 一句话通俗解释专业名词效果 */
  summary: string
  /** 三级详情页封面图下方的完整美学解读段落 */
  description: string
  /** 高服从度空间/光学/色彩具象指令（供白盒融合或直接注入，禁止机器占位符） */
  promptText: string
  /** 是否仅适用于动态视频模型（静态生图模型下自动给出轻提示） */
  motionOnly?: boolean
  /** 标记新增/待补充专属实拍或动态素材（供 /style-audit 质检页一键筛查） */
  needsAsset?: boolean
  /** 实景演示图集（demos[0] 为二级代表图与三级封面背景；demos[1..] 为参考卡片） */
  demos: [AgentRefDemo, ...AgentRefDemo[]]
  /** 02 色彩专属：5 等宽主次色标 [第1主色, 第2主色, 辅助过渡色, 暗部基底色, 点睛跳色] */
  swatch?: [string, string, string, string, string]
  /** 02 色彩专属：左侧 4 轴 × 4 档离散推子坐标 */
  colorProfile?: ColorFilterTags
  /** 03 光影专属：连续式 3D 打光台锚点坐标 */
  lightingAnchor?: LightingAnchorSpec
  /** 01 构图专属：Hover 0.5px 纯白光学取景器辅助线类型 */
  overlayType?: ViewfinderOverlayType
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

/* ===================== 交替节律作品流（Hero ↔ 精致瀑布流，相邻区块零重复视觉） ===================== */

export const HOME_FEED_BLOCKS: HomeFeedBlock[] = [
  {
    type: 'hero',
    item: {
      id: "hero-frame-escape-gallery",
      mediaKind: 'video',
      image: "/homepage-assets/images/frame-escape-gallery_poster.jpg",
      videoSrc: "/homepage-assets/videos/frame-escape-gallery.mp4",
      eager: true,
      references: [
        { id: "frame-escape-gallery-r1", url: "/homepage-assets/refs/frame-escape-gallery_ref1.jpg", kind: 'image', name: "图片 1 · 红裙女主三视图" },
        { id: "frame-escape-gallery-r2", url: "/homepage-assets/refs/frame-escape-gallery_ref2.jpg", kind: 'image', name: "图片 2 · 天青美术馆空镜" },
        { id: "frame-escape-gallery-r3", url: "/homepage-assets/refs/frame-escape-gallery_ref3.jpg", kind: 'image', name: "图片 3 · 看报管理员" },
      ],
      prompt: "16:9 超现实美术馆电影一镜到底长镜头，35mm 电影胶片高级实拍质感。严格沿用图片 2 的天青冷灰哑光墙面展厅、左侧壁挂复古巴洛克雕花大金框、浅金绒绳围栏、浅米色橡木地板与乳白格栅天窗对称长廊；右侧门口木椅上坐着图片 3 中穿深藏青极简制服、戴平顶帽、低头专注阅读素雅黑白报纸的亚裔中年管理员，全程浑然不觉；0-5 秒镜头缓慢推进左侧大金框，身穿图片 1 现代新中式立领斜襟雕塑感朱砂红真丝缎面大摆高定礼服、低发髻斜插古金发簪的女主角静止立于画框内，手轻扶金框边缘；5-7.5 秒她自然转头抬眼从肖像中苏醒；7.5-10.5 秒她扶框干脆迈过底部木框踏上橡木地板，厚重朱砂红裙摆贴合滑过金框底边自然垂落并从容走过看报管理员身旁；10.5-14.7 秒镜头 180° 流畅环绕至背面，展现发髻金簪与后腰对称建筑折裥，她沿天青穹顶长廊单点透视中轴优雅远去。天窗柔和漫射光影通透稳定，报纸无清晰可读乱码，无多余肢体、无穿模撕裂、无字幕水印。",
      modelId: "doubao-seedance-2-5-260628",
      modelDisplay: "Seedance 2.5",
      ratio: "16:9",
      resolution: "720P",
      durationSec: 15,
      audioOn: true,
      agentRefIds: ["cam-onetake", "cam-orbit", "light-window-soft"],
    },
  },

  {
    type: 'waterfall',
    id: 'wf-showcase-1',
    items: [
      {
        id: "wf-ac-01-chongqing-dolly-zoom",
        mode: 'generate',
        span: 4,
        modelId: "doubao-seedance-2-5-260628",
        modelDisplay: "Seedance 2.5",
        image: "/homepage-assets/images/ac-01-chongqing-dolly-zoom_poster.jpg",
        videoSrc: "/homepage-assets/videos/ac-01-chongqing-dolly-zoom.mp4",
        scrubFrames: [
          { url: "/homepage-assets/refs/ac-01-chongqing-dolly-zoom_ref1.jpg", tag: "参考 1" },
          { url: "/homepage-assets/refs/ac-01-chongqing-dolly-zoom_ref2.jpg", tag: "参考 2" },
          { url: "/homepage-assets/images/ac-01-chongqing-dolly-zoom_poster.jpg", tag: "成片", isFinal: true },
        ],
        prompt: "21:9 变形宽银幕电影级强烈希区柯克眩晕变焦（Dolly Zoom）镜头，沿用图片 1 冰青雨衣女孩与图片 2 重庆暴雨雾夜千级石阶。0-2.5 秒：女孩背对身后层叠赤红酸青霓虹巨楼停在湿滑石阶正中央，雨丝轻打半透明冰青风衣，她缓缓回身抬眸直视镜头。2.5-6.5 秒：在她眼神骤然聚焦瞬间执行剧烈且极其平滑的希区柯克眩晕变焦——女孩上半身与脸庞在画幅中的占比纹丝不动，她身后的整座魔幻立体立交、赤红酸青霓虹高楼与穿楼轻轨却诡异地急速膨胀压迫、如空间折叠般铺天盖地扑面涌来，江雾随透视拉伸翻滚。6.5-8 秒：变焦急停，一列轻轨的冷青车灯穿透浓雾无声横掠背景，她迎雨沉静凝视定格。不要僵硬无透视变化、无可读招牌乱码、无面部畸变、无多余肢体与水印。",
        ratio: "21:9",
        resolution: "720P",
        durationSec: 8,
        audioOn: true,
        userRefs: [
          { id: "ac-01-chongqing-dolly-zoom-r1", url: "/homepage-assets/refs/ac-01-chongqing-dolly-zoom_ref1.jpg", kind: 'image', name: "图片 1 · 冰青雨衣女主三视图" },
          { id: "ac-01-chongqing-dolly-zoom-r2", url: "/homepage-assets/refs/ac-01-chongqing-dolly-zoom_ref2.jpg", kind: 'image', name: "图片 2 · 重庆雾夜千级石阶" },
        ],
        agentRefIds: ["cam-dolly-zoom", "light-rain-neon", "lens-anamorphic"],
      },
      {
        id: "wf-ac-03-hk-step-print",
        mode: 'generate',
        span: 4,
        modelId: "MiniMax-H3",
        modelDisplay: "MiniMax H3",
        image: "/homepage-assets/images/ac-03-hk-step-print_poster.jpg",
        videoSrc: "/homepage-assets/videos/ac-03-hk-step-print.mp4",
        scrubFrames: [
          { url: "/homepage-assets/refs/ac-03-hk-step-print_ref1.jpg", tag: "参考 1" },
          { url: "/homepage-assets/refs/ac-03-hk-step-print_ref2.jpg", tag: "参考 2" },
          { url: "/homepage-assets/images/ac-03-hk-step-print_poster.jpg", tag: "成片", isFinal: true },
        ],
        prompt: "9:16 竖屏王家卫式强烈抽帧慢快门拖影（Step-Print）电影短片，融合图片 1 墨绿真丝衬衫男子与图片 2 1990 年代香港暴雨霓虹夜巷。0-3 秒：他独自伫立在翡翠绿与品红光影交织的雨巷正中央，微微低头擦燃一根木火柴，跳动的暖橙火苗照亮他清俊微湿的眉眼与冷峻轮廓。3-7.5 秒：极强抽帧慢快门视觉骤然爆发——周围疯狂擦肩而过的打伞人潮与疾驰红的士全部在低帧率抽帧下炸裂成迷幻流动的青绿、品红与金黄彩色长拖影，宛如整座雨夜城市在加速溶解；唯独画面正中的他动作极度缓慢清醒，缓缓抬眸直视镜头并轻吹熄指尖火柴，升起一缕清晰青烟。7.5-9 秒：迷离霓虹散景包裹他孤单挺拔的剪影收尾。不要清晰招牌乱码、不要主角一起糊成残影、无多余肢体与水印。",
        ratio: "9:16",
        resolution: "720P",
        durationSec: 9,
        audioOn: true,
        userRefs: [
          { id: "ac-03-hk-step-print-r1", url: "/homepage-assets/refs/ac-03-hk-step-print_ref1.jpg", kind: 'image', name: "图片 1 · 墨绿丝绸港风青年三视图" },
          { id: "ac-03-hk-step-print-r2", url: "/homepage-assets/refs/ac-03-hk-step-print_ref2.jpg", kind: 'image', name: "图片 2 · 香港暴雨霓虹夜巷空镜" },
        ],
        agentRefIds: ["shutter-step-print", "tone-wongkarwai", "light-rain-neon"],
      },
      {
        id: "wf-ac-04-taipei-lazy-susan",
        mode: 'generate',
        span: 4,
        modelId: "veo-3",
        modelDisplay: "Veo 3",
        image: "/homepage-assets/images/ac-04-taipei-lazy-susan_poster.jpg",
        videoSrc: "/homepage-assets/videos/ac-04-taipei-lazy-susan.mp4",
        scrubFrames: [
          { url: "/homepage-assets/refs/ac-04-taipei-lazy-susan_ref1.jpg", tag: "参考 1" },
          { url: "/homepage-assets/refs/ac-04-taipei-lazy-susan_ref2.jpg", tag: "参考 2" },
          { url: "/homepage-assets/images/ac-04-taipei-lazy-susan_poster.jpg", tag: "成片", isFinal: true },
        ],
        prompt: "1:1 正方形冷幽默中心转盘一镜到底（Lazy Susan），镜头低贴图片 2 台北复古圆桌厚重玻璃转盘边缘，锁定图片 1 青花瓷盘里五枚热气腾腾的金黄生煎包，随转盘平滑匀速 360° 旋转。0-2.5 秒：转盘起步，盘子滑过戴圆墨镜的时髦银发婆婆身旁，一双竹筷迅雷不及掩耳从画外闪过夹走一枚。2.5-5.5 秒：镜头丝滑跟着转盘继续转过打瞌睡的胖厨师与眼神放光的年轻人身旁，竹筷与汤勺交替出击接连夹走三枚，蒸汽轻袅。5.5-7.5 秒：青花盘里只剩最后一枚焦香生煎包，一只毛茸茸橘猫爪突然从桌沿“嗖”地敏捷勾走！7.5-9 秒：镜头随转盘精准转回起点，青花盘彻底空空如也只剩两颗白芝麻，对面木椅上正蹲着图片 1 那只圆滚滚的胖橘猫，淡定舔爪与镜头四目相对。转盘运动连贯不跳帧、无可读文字乱码、无多余爪子与水印。",
        ratio: "1:1",
        resolution: "720P",
        durationSec: 9,
        audioOn: true,
        userRefs: [
          { id: "ac-04-taipei-lazy-susan-r1", url: "/homepage-assets/refs/ac-04-taipei-lazy-susan_ref1.jpg", kind: 'image', name: "图片 1 · 青花瓷生煎包与胖橘猫" },
          { id: "ac-04-taipei-lazy-susan-r2", url: "/homepage-assets/refs/ac-04-taipei-lazy-susan_ref2.jpg", kind: 'image', name: "图片 2 · 台北复古玻璃转盘圆桌" },
        ],
        agentRefIds: ["cam-orbit", "light-tungsten", "medium-35mm-jp"],
      },
      {
        id: "wf-hr-08-atrium-stride",
        mode: 'edit',
        span: 4,
        modelId: "kling-o1-edit",
        modelDisplay: "Kling O1 Edit",
        beforeImage: "/homepage-assets/refs/hr-08-atrium-stride_src.jpg",
        afterImage: "/homepage-assets/images/hr-08-atrium-stride_poster.jpg",
        beforeVideoSrc: "/homepage-assets/videos/hr-08-atrium-stride_before.mp4",
        afterVideoSrc: "/homepage-assets/videos/hr-08-atrium-stride.mp4",
        prompt: "保留原镜头广角机位、夸张迈步与张开双臂的喜剧动作节奏及旋转门收尾，清除画面全部英文广告字、悬浮播放图标与品牌标识；将人物深蓝西装替换为焦糖橘红色羊毛双排扣西装、奶油白高领针织与深棕硬壳公文包，并将背景焕新为温暖浅米石灰岩现代粗野主义中庭与明亮晨光几何阴影，35mm 商业电影质感，无任何文字水印。",
        ratio: "16:9",
        resolution: "720P",
        durationSec: 15,
        audioOn: true,
        userRefs: [
          { id: "hr-08-atrium-stride-src", url: "/homepage-assets/refs/hr-08-atrium-stride_src.jpg", kind: 'image', name: "原视频参考帧" },
          { id: "hr-08-atrium-stride-r1", url: "/homepage-assets/refs/hr-08-atrium-stride_ref1.jpg", kind: 'image', name: "图片 1 · 焦糖橘红西装造型" },
          { id: "hr-08-atrium-stride-r2", url: "/homepage-assets/refs/hr-08-atrium-stride_ref2.jpg", kind: 'image', name: "图片 2 · 暖石灰岩现代中庭" },
        ],
        agentRefIds: ["lens-14-ultra", "cam-static", "light-hard-55"],
      },
      {
        id: "wf-img-02-morocco-zellige",
        mode: 'generate',
        span: 4,
        modelId: "hunyuan-image-3.0",
        modelDisplay: "Hunyuan 3.0",
        image: "/homepage-assets/images/img-02-morocco-zellige.jpg",
        prompt: "3:4 电影感建筑摄影，严格几何对称构图：摩洛哥马拉喀什隐秘庭院的拱门走廊，繁复璀璨的祖母绿、钴蓝与暖白手工马赛克瓷砖（Zellige）映衬着温润浅赤陶粉灰泥高墙，庭院中央一座浅碧水池漂浮着几片新鲜橙花与半颗鲜红石榴，正午炙热阳光切出锐利的几何菱形阴影，中画幅哈苏胶片质感，色彩浓郁高级，无人无文字水印。",
        ratio: "3:4",
        resolution: '2K',
        userRefs: [],
        agentRefIds: ["light-hard-55", "lens-24", "tone-desert-ochre"],
      },
      {
        id: "wf-hr-20-camellia-barber-43",
        mode: 'generate',
        span: 4,
        modelId: "MiniMax-H3",
        modelDisplay: "MiniMax H3",
        image: "/homepage-assets/images/hr-20-camellia-barber-43_poster.jpg",
        videoSrc: "/homepage-assets/videos/hr-20-camellia-barber-43.mp4",
        scrubFrames: [
          { url: "/homepage-assets/refs/hr-20-camellia-barber-43_ref1.jpg", tag: "参考 1" },
          { url: "/homepage-assets/refs/hr-20-camellia-barber-43_ref2.jpg", tag: "参考 2" },
          { url: "/homepage-assets/images/hr-20-camellia-barber-43_poster.jpg", tag: "成片", isFinal: true },
        ],
        prompt: "4:3 复古暖调冷幽默超现实短片，35mm 韦斯·安德森式精致电影颗粒。空间参考图片 2 的芥末赭黄色护墙板与深胡桃木老式橱柜复古理发馆，窗外透入温暖午后街景光晕；白发胡须的老理发师一丝不苟地为端坐条纹围布下、长着图片 1 翠绿圆球状山茶花枝叶绿篱（点缀数朵小巧素雅象牙白与浅粉山茶花苞）的顾客细心喷雾、梳枝，并以复古黄铜理发剪配木梳咔嚓修叶，一旁长椅顾客淡定低头看报形成绝妙冷幽默反差。叶片与手工艺特写极度逼真，无闪烁、无穿模、无文字水印。",
        ratio: "4:3",
        resolution: "720P",
        durationSec: 15,
        audioOn: true,
        userRefs: [
          { id: "hr-20-camellia-barber-43-r1", url: "/homepage-assets/refs/hr-20-camellia-barber-43_ref1.jpg", kind: 'image', name: "图片 1 · 山茶绿篱与黄铜剪刀" },
          { id: "hr-20-camellia-barber-43-r2", url: "/homepage-assets/refs/hr-20-camellia-barber-43_ref2.jpg", kind: 'image', name: "图片 2 · 芥末赭黄复古理发馆" },
        ],
        agentRefIds: ["lens-50", "medium-kodak5219", "tone-desert-ochre"],
      },
      {
        id: "wf-hr-13-fisheye-saffron-916",
        mode: 'generate',
        span: 4,
        modelId: "minimax/minimax-h3-highspeed",
        modelDisplay: "MiniMax H3 Highspeed",
        image: "/homepage-assets/images/hr-13-fisheye-saffron-916_poster.jpg",
        videoSrc: "/homepage-assets/videos/hr-13-fisheye-saffron-916.mp4",
        scrubFrames: [
          { url: "/homepage-assets/refs/hr-13-fisheye-saffron-916_ref1.jpg", tag: "参考 1" },
          { url: "/homepage-assets/refs/hr-13-fisheye-saffron-916_ref2.jpg", tag: "参考 2" },
          { url: "/homepage-assets/images/hr-13-fisheye-saffron-916_poster.jpg", tag: "成片", isFinal: true },
        ],
        prompt: "9:16 竖屏潮酷都市街头极限鱼眼第一人称短视频，鲜明通透胶片色彩。背景基于图片 2 清澈钴蓝暮空下环抱的暖白灰泥几何楼房、深海蓝窗框与极简金属栏杆；身穿图片 1 明藏红花黄色短款哑光尼龙机能连帽夹克、炭灰圆领棉 T 恤与极简银链的青年在低角度鱼眼畸变镜头前松弛互动，随手指向镜头、抬手近距遮挡制造俏皮转场，手持迷你云台轻快晃动微笑收尾。镜头光学球面质感干净锐利，黄蓝撞色极具活力，无字幕文字、无闪烁与水印。",
        ratio: "9:16",
        resolution: "720P",
        durationSec: 15,
        audioOn: true,
        userRefs: [
          { id: "hr-13-fisheye-saffron-916-r1", url: "/homepage-assets/refs/hr-13-fisheye-saffron-916_ref1.jpg", kind: 'image', name: "图片 1 · 藏红黄机能夹克" },
          { id: "hr-13-fisheye-saffron-916-r2", url: "/homepage-assets/refs/hr-13-fisheye-saffron-916_ref2.jpg", kind: 'image', name: "图片 2 · 暮蓝白墙街头鱼眼空镜" },
        ],
        agentRefIds: ["lens-fisheye", "cam-handheld", "tone-summer-blue"],
      },
      {
        id: "wf-hr-06-anime-beat-gym",
        mode: 'generate',
        span: 4,
        modelId: "wan3.0-video-prime",
        modelDisplay: "Wan 3.0 Prime",
        image: "/homepage-assets/images/hr-06-anime-beat-gym_poster.jpg",
        videoSrc: "/homepage-assets/videos/hr-06-anime-beat-gym.mp4",
        scrubFrames: [
          { url: "/homepage-assets/refs/hr-06-anime-beat-gym_ref1.jpg", tag: "参考 1" },
          { url: "/homepage-assets/refs/hr-06-anime-beat-gym_ref2.jpg", tag: "参考 2" },
          { url: "/homepage-assets/images/hr-06-anime-beat-gym_poster.jpg", tag: "成片", isFinal: true },
        ],
        prompt: "16:9 潮酷街头舞者破次元一镜到底短片，35mm 胶片实拍转 90 年代手绘赛璐璐动画质感。场景基于图片 2 的阳光充沛复古街区文化球馆：暖赤陶红斑驳砖墙、钴蓝与明黄抽象几何涂鸦墙、蜂蜜色木质地板与工业铁格窗斜射金黄光柱；身穿图片 1 重磅酸绿与曜石黑拼色宽松连帽卫衣、米白工装宽腿长裤与复古赤陶红厚底板鞋的年轻舞者推门入场，伴随强节拍流畅律动滑步、大幅度屈膝发力后凌空跃起；在滞空瞬间画面骤然迸发高饱和放射状速度线，无缝切入 90 年代经典手绘赛璐璐动画画风，保持酸绿黑卫衣与赤陶红球鞋的鲜明轮廓线与定格张力。动作利落富有弹性，光线空气微尘细腻，无多余肢体、无文字水印。",
        ratio: "16:9",
        resolution: "720P",
        durationSec: 15,
        audioOn: true,
        userRefs: [
          { id: "hr-06-anime-beat-gym-r1", url: "/homepage-assets/refs/hr-06-anime-beat-gym_ref1.jpg", kind: 'image', name: "图片 1 · 街头机能卫衣造型" },
          { id: "hr-06-anime-beat-gym-r2", url: "/homepage-assets/refs/hr-06-anime-beat-gym_ref2.jpg", kind: 'image', name: "图片 2 · 暖赤陶复古涂鸦球馆" },
        ],
        agentRefIds: ["medium-cel90", "shutter-fast-freeze", "light-godray"],
      },
      {
        id: "wf-img-07-barragan-courtyard",
        mode: 'generate',
        span: 4,
        modelId: "nano-banana-pro",
        modelDisplay: "Nano Banana Pro",
        image: "/homepage-assets/images/img-07-barragan-courtyard.jpg",
        prompt: "1:1 极简建筑色彩摄影，向路易斯·巴拉甘致敬：一堵高耸饱和的暖玫瑰粉色灰泥墙与一面纯正钴蓝色直角墙体交错切割天空，一截无扶手的暖红土悬挑楼梯投下锋利的黑色三角阴影，墙角静置一只赤陶粗陶水罐与两株挺拔的仙人掌剪影，墨西哥烈日晴空无云，色彩大胆高级极具平面构成张力，无人物无文字水印。",
        ratio: "1:1",
        resolution: '2K',
        userRefs: [],
        agentRefIds: ["light-hard-55", "lens-24", "tone-crimson-mint"],
      },
      {
        id: "wf-img-01-song-tea-macro",
        mode: 'generate',
        span: 4,
        modelId: "doubao-seedream-5-5-261028",
        modelDisplay: "Seedream 5.5",
        image: "/homepage-assets/images/img-01-song-tea-macro.jpg",
        prompt: "16:9 极致高级的当代东方静物电影摄影：一只温润开片的天青色宋代汝窑茶盏置于深炭黑老榆木茶案中央，盏内绵密如雪的乳白抹茶沫上飘散着一缕极细的晨光茶烟，旁侧斜放一柄纤细旧竹茶筅与半枚青瓷茶匙。一束清冷斜射的晨光穿透半透明宣纸格窗洒在茶盏釉面与水汽上，70mm 大画幅胶片极细颗粒，构图克制留白，极度锐利温润，无人物、无文字水印。",
        ratio: "16:9",
        resolution: '2K',
        userRefs: [],
        agentRefIds: ["lens-macro", "light-window-soft", "tone-morandi-muted"],
      },
      {
        id: "wf-hr-18-bunny-bauhaus-court",
        mode: 'generate',
        span: 4,
        modelId: "minimax/minimax-h3-highspeed",
        modelDisplay: "MiniMax H3 Highspeed",
        image: "/homepage-assets/images/hr-18-bunny-bauhaus-court_poster.jpg",
        videoSrc: "/homepage-assets/videos/hr-18-bunny-bauhaus-court.mp4",
        scrubFrames: [
          { url: "/homepage-assets/refs/hr-18-bunny-bauhaus-court_ref1.jpg", tag: "参考 1" },
          { url: "/homepage-assets/refs/hr-18-bunny-bauhaus-court_ref2.jpg", tag: "参考 2" },
          { url: "/homepage-assets/images/hr-18-bunny-bauhaus-court_poster.jpg", tag: "成片", isFinal: true },
        ],
        prompt: "16:9 幽默超现实潮流运动短片，35mm 电影胶片鲜活色彩与明快斜阳长影。背景基于图片 2 的阳光明媚包豪斯艺术露天街头篮球场：饱和钴蓝、明黄、朱砂正红与奶油白半圆拱门几何色块壁画墙，浅灰水泥地面与极简黑色钢框透明篮板；身穿图片 1 蓬松细腻浅炭灰与燕麦米白拼色长耳毛绒兔子人偶连体服的“兔球手”背影凝视篮筐，俯身拾起深焦糖棕复古哑光皮革篮球，拍球跨步时特写毛绒大脚掌踏过地线，随即切低角度仰拍篮筐迎球精准入网。毛绒纹理与墙面斜影真实立体，趣味高级，无穿模、无文字水印。",
        ratio: "16:9",
        resolution: "720P",
        durationSec: 15,
        audioOn: true,
        userRefs: [
          { id: "hr-18-bunny-bauhaus-court-r1", url: "/homepage-assets/refs/hr-18-bunny-bauhaus-court_ref1.jpg", kind: 'image', name: "图片 1 · 燕麦灰毛绒兔偶服与复古球" },
          { id: "hr-18-bunny-bauhaus-court-r2", url: "/homepage-assets/refs/hr-18-bunny-bauhaus-court_ref2.jpg", kind: 'image', name: "图片 2 · 包豪斯撞色露天球场" },
        ],
        agentRefIds: ["cam-low-track", "tone-crimson-mint", "light-hard-55"],
      },
    ],
  },

  {
    type: 'hero',
    item: {
      id: "hero-ac-02-kyoto-bullet-time",
      mediaKind: 'video',
      image: "/homepage-assets/images/ac-02-kyoto-bullet-time_poster.jpg",
      videoSrc: "/homepage-assets/videos/ac-02-kyoto-bullet-time.mp4",
      references: [
        { id: "ac-02-kyoto-bullet-time-r1", url: "/homepage-assets/refs/ac-02-kyoto-bullet-time_ref1.jpg", kind: 'image', name: "图片 1 · 银发陶艺师与金缮漆碗" },
        { id: "ac-02-kyoto-bullet-time-r2", url: "/homepage-assets/refs/ac-02-kyoto-bullet-time_ref2.jpg", kind: 'image', name: "图片 2 · 京都雪夜木构茶室檐廊" },
      ],
      prompt: "16:9 惊艳 180° 子弹时间凝滞环绕（Bullet Time），结合图片 1 银发日本陶艺大师、朱砂漆红金缮茶碗与图片 2 京都雪夜木构檐廊。0-2.5 秒：中景，大师在雪檐暖光下双手端着盛满碧绿抹茶的漆红金缮茶碗微微失手，茶碗脱手垂直下坠。2.5-3.2 秒：茶碗重重撞击深色杉木檐廊边缘瞬间碎裂炸开！3.2-7.5 秒：时间骤然绝对凝滞，摄影机执行极致丝滑锐利的 180° 子弹时间弧形环绕——数十片带着闪亮金缮裂纹的朱砂红陶片、凌空炸成翡翠丝带弧线的碧绿抹茶、数百颗晶莹水珠与漫天雪花全部静止悬停在半空，被室内暖琥珀逆光与廊外雪夜冷蓝勾勒出雕塑般锋利高光。7.5-9 秒：时间骤然恢复流动，碎片与茶水清脆落地溅起细雾，大师微垂眼帘沉静定格。不要粗糙模糊慢放、不要多余手臂、无文字水印。",
      modelId: "kling-2.1-master",
      modelDisplay: "Kling 2.1 Master",
      ratio: "16:9",
      resolution: "720P",
      durationSec: 9,
      audioOn: true,
      agentRefIds: ["shutter-bullet-time", "cam-orbit", "tone-nordic-cold"],
    },
  },

  {
    type: 'waterfall',
    id: 'wf-showcase-2',
    items: [
      {
        id: "wf-ac-05-seoul-pass-through",
        mode: 'generate',
        span: 4,
        modelId: "sora-2",
        modelDisplay: "Sora 2",
        image: "/homepage-assets/images/ac-05-seoul-pass-through_poster.jpg",
        videoSrc: "/homepage-assets/videos/ac-05-seoul-pass-through.mp4",
        scrubFrames: [
          { url: "/homepage-assets/refs/ac-05-seoul-pass-through_ref1.jpg", tag: "参考 1" },
          { url: "/homepage-assets/refs/ac-05-seoul-pass-through_ref2.jpg", tag: "参考 2" },
          { url: "/homepage-assets/images/ac-05-seoul-pass-through_poster.jpg", tag: "成片", isFinal: true },
        ],
        prompt: "16:9 超现实不可能穿越一镜到底长镜头（Pass Through），丝滑连接图片 2 的冷灰清水混凝土艺廊与灿烂金秋首尔街头。0-3 秒：摄影机从昏暗冷峻的混凝土艺廊中轴高速平稳前推，身穿图片 1 银灰廓形西装的韩国女设计师静立巨幅落地窗前，优雅举起那枚抛光银铬金属空心圆环正对镜头。3-5.5 秒：摄影机毫不减速，直接精准穿入她手中的银铬圆环内孔，紧接着如幽灵般无阻力径直穿透透明落地玻璃窗，玻璃表面折射出一道绚丽金色光晕一闪而过！5.5-9 秒：画面骤然豁然开朗冲入阳光炽烈、漫天飘落金黄银杏叶的首尔深秋大街，摄影机顺势在空中 180° 丝滑回望拉远，女设计师正推开艺廊透明玻璃门微笑步入满地金叶之中，建筑冷灰与深秋炽金形成炸裂视觉反转。严禁生硬硬切、无穿模撕裂、无文字水印。",
        ratio: "16:9",
        resolution: "720P",
        durationSec: 9,
        audioOn: true,
        userRefs: [
          { id: "ac-05-seoul-pass-through-r1", url: "/homepage-assets/refs/ac-05-seoul-pass-through_ref1.jpg", kind: 'image', name: "图片 1 · 银灰西装女设计师与铬环" },
          { id: "ac-05-seoul-pass-through-r2", url: "/homepage-assets/refs/ac-05-seoul-pass-through_ref2.jpg", kind: 'image', name: "图片 2 · 混凝土艺廊衔接金秋银杏街" },
        ],
        agentRefIds: ["cam-onetake", "light-golden-hour", "lens-24"],
      },
      {
        id: "wf-ac-06-dunhuang-fpv-drone",
        mode: 'generate',
        span: 4,
        modelId: "wan3.0-video-prime",
        modelDisplay: "Wan 3.0 Prime",
        image: "/homepage-assets/images/ac-06-dunhuang-fpv-drone_poster.jpg",
        videoSrc: "/homepage-assets/videos/ac-06-dunhuang-fpv-drone.mp4",
        scrubFrames: [
          { url: "/homepage-assets/refs/ac-06-dunhuang-fpv-drone_ref1.jpg", tag: "参考 1" },
          { url: "/homepage-assets/refs/ac-06-dunhuang-fpv-drone_ref2.jpg", tag: "参考 2" },
          { url: "/homepage-assets/images/ac-06-dunhuang-fpv-drone_poster.jpg", tag: "成片", isFinal: true },
        ],
        prompt: "21:9 变形宽银幕极致速度感穿越机第一人称视角（FPV Drone），结合图片 2 敦煌赤岩大峡谷悬空飞阁与图片 1 朱红青金丝绸长幡。0-3 秒：穿越机自炽烈赤红绝壁顶端猛然俯冲加速，机身向左倾斜 45° 紧贴风蚀岩壁呼啸高速压弯下坠，碎沙沿崖边狂卷。3-6 秒：毫无减速连续惊险钻过木构悬空飞阁前迎狂风猎猎狂舞的十丈朱砂红与青金石蓝丝绸长幡间隙，翻飞的丝绸边缘紧贴镜头高速擦过，扬起耀眼金色逆光沙雾。6-9 秒：穿越机垂直压低至谷底翡翠月牙清泉水面仅半米极速掠过，气流在水面犁出一道锋利银白水线，随即猛然垂直拉升翻滚，展现落日熔金笼罩整座敦煌赤岩佛窟峡谷的震撼史诗全景。极强空气动力学速度摇摆，不要僵硬平移、无文字水印。",
        ratio: "21:9",
        resolution: "720P",
        durationSec: 9,
        audioOn: true,
        userRefs: [
          { id: "ac-06-dunhuang-fpv-drone-r1", url: "/homepage-assets/refs/ac-06-dunhuang-fpv-drone_ref1.jpg", kind: 'image', name: "图片 1 · 朱红青金巨幅丝绸长幡" },
          { id: "ac-06-dunhuang-fpv-drone-r2", url: "/homepage-assets/refs/ac-06-dunhuang-fpv-drone_ref2.jpg", kind: 'image', name: "图片 2 · 敦煌赤岩飞阁与月牙清泉" },
        ],
        agentRefIds: ["cam-drone-fpv", "light-golden-hour", "tone-desert-ochre"],
      },
      {
        id: "wf-hr-21-indigo-rain-errand-916",
        mode: 'edit',
        span: 4,
        modelId: "runway-aleph",
        modelDisplay: "Runway Aleph",
        beforeImage: "/homepage-assets/refs/hr-21-indigo-rain-errand-916_src.jpg",
        afterImage: "/homepage-assets/images/hr-21-indigo-rain-errand-916_poster.jpg",
        beforeVideoSrc: "/homepage-assets/videos/hr-21-indigo-rain-errand-916_before.mp4",
        afterVideoSrc: "/homepage-assets/videos/hr-21-indigo-rain-errand-916.mp4",
        prompt: "保留 9:16 竖屏建筑框景、对称林荫大道独行与咖啡馆静坐望窗的文艺节奏，将纯黑白影调温柔重塑为雨后电影冷暖色调：街道与林荫道染上雨雾青灰靛蓝色调，建筑窗内与咖啡厅透出温暖治愈的暖钨丝琥珀灯光，人物大衣强化为深炭黑双面呢宽松大衣并手持素面牛皮纸咖啡杯，35mm 文艺胶片质感，无闪烁与文字水印。",
        ratio: "9:16",
        resolution: "720P",
        durationSec: 15,
        audioOn: true,
        userRefs: [
          { id: "hr-21-indigo-rain-errand-916-src", url: "/homepage-assets/refs/hr-21-indigo-rain-errand-916_src.jpg", kind: 'image', name: "原视频参考帧" },
          { id: "hr-21-indigo-rain-errand-916-r1", url: "/homepage-assets/refs/hr-21-indigo-rain-errand-916_ref1.jpg", kind: 'image', name: "图片 1 · 炭黑廓形大衣与纸杯" },
          { id: "hr-21-indigo-rain-errand-916-r2", url: "/homepage-assets/refs/hr-21-indigo-rain-errand-916_ref2.jpg", kind: 'image', name: "图片 2 · 暮蓝微雨与暖灯林荫道" },
        ],
        agentRefIds: ["tone-nordic-cold", "light-blue-hour", "cam-static"],
      },
      {
        id: "wf-img-03-india-saffron-silk",
        mode: 'generate',
        span: 4,
        modelId: "nano-banana-pro",
        modelDisplay: "Nano Banana Pro",
        image: "/homepage-assets/images/img-03-india-saffron-silk.jpg",
        prompt: "9:16 顶级国际时尚杂志封面级竖幅大片：一位眼神锋利笃定的年轻南亚印度女性时装模特站在拉贾斯坦邦深孔雀宝蓝色斑驳灰泥高墙前，微风将她身上宽大的炽烈藏红花橙色重磅真丝纱丽披帛高高扬起成极具雕塑张力的弧线，耳际点缀克制的哑光古金圆环，黄金时刻斜阳打亮她细腻真实的古铜色肌肤与发丝，中画幅电影胶片质感，色彩大胆惊艳，无文字水印。",
        ratio: "9:16",
        resolution: '2K',
        userRefs: [],
        agentRefIds: ["light-golden-hour", "lens-85", "tone-teal-amber"],
      },
      {
        id: "wf-hr-11-jade-keyboard-studio",
        mode: 'generate',
        span: 4,
        modelId: "doubao-seedance-2-5-260628",
        modelDisplay: "Seedance 2.5",
        image: "/homepage-assets/images/hr-11-jade-keyboard-studio_poster.jpg",
        videoSrc: "/homepage-assets/videos/hr-11-jade-keyboard-studio.mp4",
        scrubFrames: [
          { url: "/homepage-assets/refs/hr-11-jade-keyboard-studio_ref1.jpg", tag: "参考 1" },
          { url: "/homepage-assets/refs/hr-11-jade-keyboard-studio_ref2.jpg", tag: "参考 2" },
          { url: "/homepage-assets/images/hr-11-jade-keyboard-studio_poster.jpg", tag: "成片", isFinal: true },
        ],
        prompt: "16:9 高端工业设计微距产品宣传片，宋代汝瓷青釉美学融合苹果发布会级锐利棚拍布光。主角严格呈现图片 1 的透明烟灰亚克力外壳定制机械键盘，搭配天青汝瓷绿、奶霜白磨砂键帽与一枚暖香槟金回车键及精密金属旋钮；场景参考图片 2 的深青灰渐变丝绒背景、磨砂透明玻璃方台、弧形青瓷背板与泛着细腻光晕的浅水面。镜头以微距滑动依次展现键帽温润光泽、金属旋钮折射、键盘轻盈悬浮与轴体分层拆解爆破重组，穿插手指轻敲键帽的清脆律动，最终对称定格在涟漪展台中央。材质晶莹通透，画面极度锐利稳定，无乱码文字 Logo 与水印。",
        ratio: "16:9",
        resolution: "720P",
        durationSec: 15,
        audioOn: true,
        userRefs: [
          { id: "hr-11-jade-keyboard-studio-r1", url: "/homepage-assets/refs/hr-11-jade-keyboard-studio_ref1.jpg", kind: 'image', name: "图片 1 · 青瓷曜石定制机械键盘" },
          { id: "hr-11-jade-keyboard-studio-r2", url: "/homepage-assets/refs/hr-11-jade-keyboard-studio_ref2.jpg", kind: 'image', name: "图片 2 · 极简雾青展台静物" },
        ],
        agentRefIds: ["lens-macro", "cam-orbit", "tone-morandi-muted"],
      },
      {
        id: "wf-img-05-afro-bronze-couture",
        mode: 'generate',
        span: 4,
        modelId: "flux-kontext-pro",
        modelDisplay: "FLUX Kontext Pro",
        image: "/homepage-assets/images/img-05-afro-bronze-couture.jpg",
        prompt: "3:4 美术馆馆藏级先锋时尚肖像摄影：一位气场磅礴的年轻非洲女性模特微微仰首，佩戴一顶极简现代主义的锻打赤铜色弧形雕塑领饰，光影在如绸缎般真实的深乌木色肌肤与赤铜金属棱面上雕刻出极致锐利的高光与轮廓，纯净深钴灰蓝色无缝背景，哈苏中画幅极高解析度真实肤质毛孔与金属拉丝纹理，无文字水印。",
        ratio: "3:4",
        resolution: '2K',
        userRefs: [],
        agentRefIds: ["light-rim-edge", "lens-85", "light-chiaroscuro"],
      },
      {
        id: "wf-02-laundromat-fisheye-9s",
        mode: 'generate',
        span: 4,
        modelId: "alibaba/happywan",
        modelDisplay: "HappyWan",
        image: "/homepage-assets/images/02-laundromat-fisheye-9s_poster.jpg",
        videoSrc: "/homepage-assets/videos/02-laundromat-fisheye-9s.mp4",
        scrubFrames: [
          { url: "/homepage-assets/refs/02-laundromat-fisheye-9s_ref1.jpg", tag: "参考 1" },
          { url: "/homepage-assets/refs/02-laundromat-fisheye-9s_ref2.jpg", tag: "参考 2" },
          { url: "/homepage-assets/refs/02-laundromat-fisheye-9s_ref3.jpg", tag: "参考 3" },
          { url: "/homepage-assets/images/02-laundromat-fisheye-9s_poster.jpg", tag: "成片", isFinal: true },
        ],
        prompt: "4:3 极致迷幻酷感的滚筒内壁鱼眼长镜头（Fisheye），严格保持首帧圆玻璃门内壁金属孔洞、冷青与洋红霓虹剧烈鱼眼弯曲与 90s 胶片柔晕质感。0-2.5秒（静止凝视）：薄荷绿短发女孩隔着玻璃门安静直盯镜头，跟着耳机节拍轻微点了两下头，眼神清冷懒散。2.5-6.8秒（360° 狂转风暴）：洗衣机猛然高速启动！整个镜头以圆形玻璃门正中心为圆心疯狂 360° 加速旋转翻滚，五颜六色湿润织物、透明水流弧带与厚重闪耀洋红青光折射的肥皂泡沫一遍遍飞拍过玻璃门把背景霓虹旋成迷幻万花筒漩涡，但玻璃门外的少女头颅始终奇异地保持正立锁在中央，冷眼微笑一动不动形成极强酷感反差。6.8-9.0秒（指尖收尾）：转速骤停泡沫滑落半秒，她突然抬手用食指在玻璃外侧白雾上干脆利落划开一道清晰透明斜线露出亮眼一笑，随即再次被滚滚彩泡淹没。不要少女跟着乱转、不要卡通画面、无文字水印。",
        ratio: "4:3",
        resolution: "720P",
        durationSec: 9,
        audioOn: true,
        userRefs: [
          { id: "02-laundromat-fisheye-9s-r1", url: "/homepage-assets/refs/02-laundromat-fisheye-9s_ref1.jpg", kind: 'image', name: "图片 1 · 女孩" },
          { id: "02-laundromat-fisheye-9s-r2", url: "/homepage-assets/refs/02-laundromat-fisheye-9s_ref2.jpg", kind: 'image', name: "图片 2 · 洗衣房" },
          { id: "02-laundromat-fisheye-9s-r3", url: "/homepage-assets/refs/02-laundromat-fisheye-9s_ref3.jpg", kind: 'image', name: "合成首帧" },
        ],
        agentRefIds: ["lens-fisheye", "cam-orbit", "light-rain-neon"],
      },
      {
        id: "wf-img-10-bauhaus-glass",
        mode: 'generate',
        span: 4,
        modelId: "nano-banana-pro",
        modelDisplay: "Nano Banana Pro",
        image: "/homepage-assets/images/img-10-bauhaus-glass.jpg",
        prompt: "1:1 顶级商业设计艺术静物摄影：由透明钴蓝光学玻璃立方体、明黄色半透明磨砂圆柱、朱砂红漆面半球体与拉丝银铬合金细棒组成的精巧包豪斯动态平衡雕塑，置于干净暖白亚克力台面，强烈锐利侧光穿透玻璃在桌面投射出绚丽澄澈的彩色焦散光带（Caustics），极致光学锐度，无文字水印。",
        ratio: "1:1",
        resolution: '2K',
        userRefs: [],
        agentRefIds: ["lens-macro", "light-hard-55", "tone-duotone-split"],
      },
      {
        id: "wf-img-15-desert-perfume-hero",
        mode: 'generate',
        span: 4,
        modelId: "doubao-seedream-5-0-pro-260628",
        modelDisplay: "Seedream 5.0 Pro",
        image: "/homepage-assets/images/img-15-desert-perfume-hero.jpg",
        prompt: "16:9 国际一线奢侈品级商业海报摄影（纯视觉无字版）：一瓶厚重几何切面的无标琥珀金玻璃香水瓶端正立于一块棱角冷峻的黑色火山玄武岩上，瓶身被一束炽热低角度夕阳穿透，折射出如融金般的璀璨光芒，背景是随风流动着细腻金色沙雾的起伏大漠脊线，极高工艺质感，无任何瓶身文字 Logo 与水印。",
        ratio: "16:9",
        resolution: '2K',
        userRefs: [],
        agentRefIds: ["light-golden-hour", "lens-50", "tone-desert-ochre"],
      },
      {
        id: "wf-img-06-kyoto-moss-rain",
        mode: 'generate',
        span: 4,
        modelId: "qwen-image",
        modelDisplay: "Qwen-Image",
        image: "/homepage-assets/images/img-06-kyoto-moss-rain.jpg",
        prompt: "4:3 静谧诗意的日本京都寺庙庭院摄影：细雨浸润的深邃绒厚墨绿青苔覆盖起伏庭院，青灰湿润的飞石小径延伸向一座古朴石灯笼与深色原木檐廊，雨丝在浅池水面荡开细密银白涟漪，苔藓边缘静卧着三片孤单湿透的朱红枫叶，阴雨柔光极度克制高级，中画幅胶片颗粒，无人物无文字水印。",
        ratio: "4:3",
        resolution: '2K',
        userRefs: [],
        agentRefIds: ["light-blue-hour", "medium-35mm-jp", "tone-nordic-cold"],
      },
      {
        id: "wf-px-25-cobalt-rain-street",
        mode: 'generate',
        span: 4,
        modelId: "kling-2.1-master",
        modelDisplay: "Kling 2.1 Master",
        image: "/homepage-assets/images/px-25-cobalt-rain-street_poster.jpg",
        videoSrc: "/homepage-assets/videos/px-25-cobalt-rain-street.mp4",
        scrubFrames: [
          { url: "/homepage-assets/refs/px-25-cobalt-rain-street_ref1.jpg", tag: "参考 1" },
          { url: "/homepage-assets/refs/px-25-cobalt-rain-street_ref2.jpg", tag: "参考 2" },
          { url: "/homepage-assets/images/px-25-cobalt-rain-street_poster.jpg", tag: "成片", isFinal: true },
        ],
        prompt: "16:9 多元国际都市雨街时装跟踪短片，35mm 电影胶片冷暖强对比。场景参考图片 2 雨后湿润反光的青灰石板街道与古典浅灰砂岩建筑立面，细雨斜织，路灯洒下暖琥珀光斑并倒映路面；金色微卷短发的黑人女模特身穿图片 1 饱和克莱因钴蓝色哑光防水压胶连帽机能长风衣，雨滴在肩袖凝成晶莹水珠，镜头稳定倒退跟拍她自信干练地穿过雨巷、微微仰首感受微雨的从容姿态。克莱因蓝与暖琥珀街灯对撞高级惊艳，无闪烁、无畸变、无文字水印。",
        ratio: "16:9",
        resolution: "720P",
        durationSec: 15,
        audioOn: true,
        userRefs: [
          { id: "px-25-cobalt-rain-street-r1", url: "/homepage-assets/refs/px-25-cobalt-rain-street_ref1.jpg", kind: 'image', name: "图片 1 · 克莱因蓝防雨风衣" },
          { id: "px-25-cobalt-rain-street-r2", url: "/homepage-assets/refs/px-25-cobalt-rain-street_ref2.jpg", kind: 'image', name: "图片 2 · 暮雨古典石廊街景" },
        ],
        agentRefIds: ["light-rain-neon", "cam-dolly-back", "tone-teal-amber"],
      },
    ],
  },

  {
    type: 'hero',
    item: {
      id: "hero-hr-10-indigo-bamboo-spirit",
      mediaKind: 'video',
      image: "/homepage-assets/images/hr-10-indigo-bamboo-spirit_poster.jpg",
      videoSrc: "/homepage-assets/videos/hr-10-indigo-bamboo-spirit.mp4",
      references: [
        { id: "hr-10-indigo-bamboo-spirit-r1", url: "/homepage-assets/refs/hr-10-indigo-bamboo-spirit_ref1.jpg", kind: 'image', name: "图片 1 · 曜石暗纹斗篷与雪白灵蛾" },
        { id: "hr-10-indigo-bamboo-spirit-r2", url: "/homepage-assets/refs/hr-10-indigo-bamboo-spirit_ref2.jpg", kind: 'image', name: "图片 2 · 月夜银荷幽潭空镜" },
      ],
      prompt: "16:9 东方水墨志怪奇幻电影长镜头，70mm 奇幻胶片高级暗部层次与幽蓝月光氛围。场景参考图片 2 月光笼罩的靛青幽蓝色静谧山涧幽潭，岸边生长着微光白莲、苔石竹林与倒映水面的古老石拱桥，薄雾轻浮水面；身披图片 1 曜石深靛黑重磅丝绒立领暗金云纹刺绣斗篷的年轻女子静立潭边回首凝望，随即缓缓向幽蓝水面伸出右手；一只生着半透明月白蝉翼、散发柔和银光的雪白毛绒小灵蛾振翅从水面飞近，轻盈盘旋后停落在她掌心上方，激起一圈晶莹璀璨的银白水花微珠。镜头丝滑前推并拉焦至灵蛾毛绒细节与指尖光影，无恐怖畸变、无闪烁、无文字水印。",
      modelId: "kling-2.1-master",
      modelDisplay: "Kling 2.1 Master",
      ratio: "16:9",
      resolution: "720P",
      durationSec: 15,
      audioOn: true,
      agentRefIds: ["light-biolum", "lens-50", "tone-nordic-cold"],
    },
  },

  {
    type: 'waterfall',
    id: 'wf-showcase-3',
    items: [
      {
        id: "wf-ac-07-shanghai-split-diopter",
        mode: 'generate',
        span: 4,
        modelId: "doubao-seedance-2-0-260128",
        modelDisplay: "Seedance 2.0",
        image: "/homepage-assets/images/ac-07-shanghai-split-diopter_poster.jpg",
        videoSrc: "/homepage-assets/videos/ac-07-shanghai-split-diopter.mp4",
        scrubFrames: [
          { url: "/homepage-assets/refs/ac-07-shanghai-split-diopter_ref1.jpg", tag: "参考 1" },
          { url: "/homepage-assets/refs/ac-07-shanghai-split-diopter_ref2.jpg", tag: "参考 2" },
          { url: "/homepage-assets/images/ac-07-shanghai-split-diopter_poster.jpg", tag: "成片", isFinal: true },
        ],
        prompt: "16:9 经典黑色电影双焦点分裂焦平面长镜头（Split Diopter），融合图片 1 酒红丝绒旗袍女主与图片 2 1930 年代老上海暗金包厢。全片呈现极罕见且震撼的左右双焦点同时绝对锐利效果：画面前景极左侧距镜头仅 15 厘米处，一只戴黑丝绒手套的手极其缓慢地将那枚通透祖母绿翡翠扳指滑落进琥珀色水晶威士忌杯中，溅起精致微漾波纹与翡翠纹理锐利如刀；同一瞬间，画面右侧 6 米远景深处的木质百叶窗前，身穿图片 1 深酒红旗袍的女主角缓缓拨开一条百叶窗缝隙，冷蓝月光条纹切过她脸庞，她察觉异动猛然回眸冷峻盯向前景！前景酒杯手部与远景女主眼神同时 100% 清晰锐利，中间阴影深邃如渊，0-8 秒极轻微呼吸前推，张力窒息。不要常规单焦虚化、不要面部畸变、无多余手指与字幕水印。",
        ratio: "16:9",
        resolution: "720P",
        durationSec: 8,
        audioOn: true,
        userRefs: [
          { id: "ac-07-shanghai-split-diopter-r1", url: "/homepage-assets/refs/ac-07-shanghai-split-diopter_ref1.jpg", kind: 'image', name: "图片 1 · 酒红旗袍女主三视图" },
          { id: "ac-07-shanghai-split-diopter-r2", url: "/homepage-assets/refs/ac-07-shanghai-split-diopter_ref2.jpg", kind: 'image', name: "图片 2 · 老上海 Art Deco 暗金包厢" },
        ],
        agentRefIds: ["lens-split-diopter", "medium-kodak5219", "light-chiaroscuro"],
      },
      {
        id: "wf-ac-08-bangkok-snorricam",
        mode: 'generate',
        span: 4,
        modelId: "vidu-q2-pro",
        modelDisplay: "Vidu Q2 Pro",
        image: "/homepage-assets/images/ac-08-bangkok-snorricam_poster.jpg",
        videoSrc: "/homepage-assets/videos/ac-08-bangkok-snorricam.mp4",
        scrubFrames: [
          { url: "/homepage-assets/refs/ac-08-bangkok-snorricam_ref1.jpg", tag: "参考 1" },
          { url: "/homepage-assets/refs/ac-08-bangkok-snorricam_ref2.jpg", tag: "参考 2" },
          { url: "/homepage-assets/images/ac-08-bangkok-snorricam_poster.jpg", tag: "成片", isFinal: true },
        ],
        prompt: "9:16 竖屏强烈绑身主观跟随视角（Snorricam），14mm 超广角镜头死死固定在图片 1 亮橘花衬衫泰国青年的正胸前方。0-5.5 秒：青年的上半身与挂满晶莹雨珠、神情紧张却笑意洋溢的脸庞始终绝对钉在画面正中央，他怀里死死护着一大束炽烈金黄万寿菊与紫红兰花在图片 2 暴雨倾盆的曼谷彩色花市窄巷里全力狂奔躲雨；他身后两侧色彩炸裂的灯笼、塑料雨棚、积水花摊与四溅水花剧烈颠簸疯狂向后高速飞掠，雨滴直打镜头形成真实折射水珠光斑。5.5-8 秒：他猛地急刹滑停在一顶明黄遮雨棚下大口喘气，低头确认怀里花束完好无损随即畅快咧嘴一笑。背景必须疯狂高速掠过绝不能静止、无多余肢体、无可读招牌乱码与水印。",
        ratio: "9:16",
        resolution: "720P",
        durationSec: 8,
        audioOn: true,
        userRefs: [
          { id: "ac-08-bangkok-snorricam-r1", url: "/homepage-assets/refs/ac-08-bangkok-snorricam_ref1.jpg", kind: 'image', name: "图片 1 · 亮橘花衬衫泰国青年三视图" },
          { id: "ac-08-bangkok-snorricam-r2", url: "/homepage-assets/refs/ac-08-bangkok-snorricam_ref2.jpg", kind: 'image', name: "图片 2 · 曼谷暴雨彩色花市窄巷" },
        ],
        agentRefIds: ["cam-snorricam", "lens-14-ultra", "light-rain-neon"],
      },
      {
        id: "wf-hr-12-emerald-cinema-219",
        mode: 'edit',
        span: 4,
        modelId: "runway-aleph",
        modelDisplay: "Runway Aleph",
        beforeImage: "/homepage-assets/refs/hr-12-emerald-cinema-219_src.jpg",
        afterImage: "/homepage-assets/images/hr-12-emerald-cinema-219_poster.jpg",
        beforeVideoSrc: "/homepage-assets/videos/hr-12-emerald-cinema-219_before.mp4",
        afterVideoSrc: "/homepage-assets/videos/hr-12-emerald-cinema-219.mp4",
        prompt: "保留 21:9 变形宽银幕对称机位、推拉镜头节奏与孤身走向银幕的电影叙事，将满场暗红座椅与暖金剧院重塑为深祖母绿丝绒座椅、青蓝舞台幕布与做旧暖黄铜包厢，同时保留斜射的冷银丁达尔放映光束，并将人物深色风衣替换为深驼色羊绒廓形长风衣配炭黑高领衫，A24 宽银幕胶片质感，无闪烁与文字水印。",
        ratio: "21:9",
        resolution: "720P",
        durationSec: 15,
        audioOn: true,
        userRefs: [
          { id: "hr-12-emerald-cinema-219-src", url: "/homepage-assets/refs/hr-12-emerald-cinema-219_src.jpg", kind: 'image', name: "原视频参考帧" },
          { id: "hr-12-emerald-cinema-219-r1", url: "/homepage-assets/refs/hr-12-emerald-cinema-219_ref1.jpg", kind: 'image', name: "图片 1 · 驼色廓形长风衣" },
          { id: "hr-12-emerald-cinema-219-r2", url: "/homepage-assets/refs/hr-12-emerald-cinema-219_ref2.jpg", kind: 'image', name: "图片 2 · 祖母绿丝绒剧院空镜" },
        ],
        agentRefIds: ["lens-anamorphic", "light-godray", "tone-teal-amber"],
      },
      {
        id: "wf-hr-15-cinnabar-mirror-916",
        mode: 'generate',
        span: 4,
        modelId: "kling-2.1-master",
        modelDisplay: "Kling 2.1 Master",
        image: "/homepage-assets/images/hr-15-cinnabar-mirror-916_poster.jpg",
        videoSrc: "/homepage-assets/videos/hr-15-cinnabar-mirror-916.mp4",
        scrubFrames: [
          { url: "/homepage-assets/refs/hr-15-cinnabar-mirror-916_ref1.jpg", tag: "参考 1" },
          { url: "/homepage-assets/refs/hr-15-cinnabar-mirror-916_ref2.jpg", tag: "参考 2" },
          { url: "/homepage-assets/images/hr-15-cinnabar-mirror-916_poster.jpg", tag: "成片", isFinal: true },
        ],
        prompt: "9:16 竖屏复古宝石宫廷高定美妆电影短片，35mm 浓郁胶片质感与暖烛光暗部层次。空间参考图片 2 的孔雀深青色暗纹壁纸私密化妆间，暖红木梳妆台上摇曳着温润琥珀烛光，正面悬着厚重巴洛克雕花古铜金梳妆镜；身穿图片 1 深绛酒红色重磅丝绒高领长袖礼服（领口袖口点缀克制古铜金细丝滚边）与珍珠古金耳坠的女子端坐镜前，从容扑粉、轻拆火漆信封，镜头推至极致微距特写呈现眉弓处精致粘贴细钻珠饰的过程，结尾抬眸冷静凝视镜中自己。丝绒光泽与烛光肤质细腻真实，无闪烁、无多余手指、无文字水印。",
        ratio: "9:16",
        resolution: "720P",
        durationSec: 15,
        audioOn: true,
        userRefs: [
          { id: "hr-15-cinnabar-mirror-916-r1", url: "/homepage-assets/refs/hr-15-cinnabar-mirror-916_ref1.jpg", kind: 'image', name: "图片 1 · 绛红天鹅绒礼服与金饰" },
          { id: "hr-15-cinnabar-mirror-916-r2", url: "/homepage-assets/refs/hr-15-cinnabar-mirror-916_ref2.jpg", kind: 'image', name: "图片 2 · 宝石宫廷对镜室内" },
        ],
        agentRefIds: ["light-candle-fire", "lens-extreme-cu", "tone-wongkarwai"],
      },
      {
        id: "wf-hr-07-desert-sea-duotone",
        mode: 'generate',
        span: 4,
        modelId: "sora-2",
        modelDisplay: "Sora 2",
        image: "/homepage-assets/images/hr-07-desert-sea-duotone_poster.jpg",
        videoSrc: "/homepage-assets/videos/hr-07-desert-sea-duotone.mp4",
        scrubFrames: [
          { url: "/homepage-assets/refs/hr-07-desert-sea-duotone_ref1.jpg", tag: "参考 1" },
          { url: "/homepage-assets/refs/hr-07-desert-sea-duotone_ref2.jpg", tag: "参考 2" },
          { url: "/homepage-assets/images/hr-07-desert-sea-duotone_poster.jpg", tag: "成片", isFinal: true },
        ],
        prompt: "16:9 高级时装电影概念蒙太奇，70mm 大画幅胶片颗粒与低饱和青铜驼金×雾蓝灰银双色调。场景融合图片 2 的广袤青铜驼金色细腻沙丘衔接平静雾蓝灰银色海岸线，与柔和中性灰影棚无缝交替；披着图片 1 左侧深墨黑重磅亚麻垂坠连帽斗篷的行者独步苍茫沙丘脊线，镜头切至身穿图片 1 右侧青铜驼金宽大廓形无领亚麻衬衫与阔腿裤的男模特平静伫立雾蓝海平面前，海风轻轻吹拂天然亚麻织物展现雕塑感垂坠纹理；结尾切入影棚内黑袍行者与驼金亚麻青年静谧共舞律动。光影克制高级，暖金与冷雾蓝对照强烈，无闪烁、无穿模、无文字水印。",
        ratio: "16:9",
        resolution: "720P",
        durationSec: 15,
        audioOn: true,
        userRefs: [
          { id: "hr-07-desert-sea-duotone-r1", url: "/homepage-assets/refs/hr-07-desert-sea-duotone_ref1.jpg", kind: 'image', name: "图片 1 · 亚麻雕塑长袍" },
          { id: "hr-07-desert-sea-duotone-r2", url: "/homepage-assets/refs/hr-07-desert-sea-duotone_ref2.jpg", kind: 'image', name: "图片 2 · 金沙雾海时装空镜" },
        ],
        agentRefIds: ["tone-duotone-split", "lens-35", "medium-kodak5219"],
      },
      {
        id: "wf-img-12-dunhuang-silk-dance",
        mode: 'generate',
        span: 4,
        modelId: "doubao-seedream-5-5-261028",
        modelDisplay: "Seedream 5.5",
        image: "/homepage-assets/images/img-12-dunhuang-silk-dance.jpg",
        prompt: "16:9 当代美术馆级视觉艺术摄影：广袤昏暗的天然砂岩洞窟光影空间内，一道炽烈如金的顶光光柱照亮空气中浮动的细微金尘，一位身着极简哑光青金石蓝与朱砂红双色重磅真丝舞袍的东亚舞者腾空旋身，数丈长的柔软朱金丝绸长带在光柱中划出极具力量感与韵律感的动态慢门残影，绝非廉价网游仙侠感，纯正当代舞台摄影美学，无文字水印。",
        ratio: "16:9",
        resolution: '2K',
        userRefs: [],
        agentRefIds: ["light-godray", "shutter-slow-blur", "tone-desert-ochre"],
      },
      {
        id: "wf-px-24-candle-cake-table",
        mode: 'generate',
        span: 4,
        modelId: "veo-3",
        modelDisplay: "Veo 3",
        image: "/homepage-assets/images/px-24-candle-cake-table_poster.jpg",
        videoSrc: "/homepage-assets/videos/px-24-candle-cake-table.mp4",
        scrubFrames: [
          { url: "/homepage-assets/refs/px-24-candle-cake-table_ref1.jpg", tag: "参考 1" },
          { url: "/homepage-assets/refs/px-24-candle-cake-table_ref2.jpg", tag: "参考 2" },
          { url: "/homepage-assets/images/px-24-candle-cake-table_poster.jpg", tag: "成片", isFinal: true },
        ],
        prompt: "16:9 情绪暗调美食静物短片，35mm 浅景深柔光与油画般暖金光晕。场景参考图片 2 的深胡桃木实木餐桌与墨青暗调虚化背景墙；桌面中央放置图片 1 的浓郁黑巧克力千层蛋糕切片（切面层理湿润细腻），盛在温润米白釉面手工瓷盘上，旁侧立着做旧拉丝黄铜烛台与一支轻轻摇曳橙金火苗的乳白细长蜡烛。镜头极其克制缓慢地向前推进至蛋糕可可切面微距，烛光在釉盘与木纹上温柔流动，氛围安静充满仪式感，无闪烁、无乱码文字与水印。",
        ratio: "16:9",
        resolution: "720P",
        durationSec: 15,
        audioOn: true,
        userRefs: [
          { id: "px-24-candle-cake-table-r1", url: "/homepage-assets/refs/px-24-candle-cake-table_ref1.jpg", kind: 'image', name: "图片 1 · 黑巧蛋糕与黄铜烛台" },
          { id: "px-24-candle-cake-table-r2", url: "/homepage-assets/refs/px-24-candle-cake-table_ref2.jpg", kind: 'image', name: "图片 2 · 琥珀暗调胡桃餐桌" },
        ],
        agentRefIds: ["light-candle-fire", "lens-macro", "tone-autumn-rust"],
      },
      {
        id: "wf-img-09-korean-hanbok-studio",
        mode: 'generate',
        span: 4,
        modelId: "kling-kolors-2.1",
        modelDisplay: "Kolors 2.1",
        image: "/homepage-assets/images/img-09-korean-hanbok-studio.jpg",
        prompt: "3:4 韩国当代高级时装杂志大片：一位神态清冷平静的年轻韩国女性模特背侧三分之二身伫立在宽阔温暖的浅灰清水混凝土美术馆空间中，身穿一袭改良极简现代韩服——半透明玉白色苎麻短上衣与层叠轻盈的月光浅藕粉色真丝大摆裙，柔和巨型落地窗侧光穿透薄纱形成仙气雕塑感折影，中画幅胶片极细腻织物纹理，无文字水印。",
        ratio: "3:4",
        resolution: '2K',
        userRefs: [],
        agentRefIds: ["light-window-soft", "lens-50", "tone-pastel"],
      },
      {
        id: "wf-img-13-havana-vintage-car",
        mode: 'generate',
        span: 4,
        modelId: "flux-kontext-pro",
        modelDisplay: "FLUX Kontext Pro",
        image: "/homepage-assets/images/img-13-havana-vintage-car.jpg",
        prompt: "4:3 极富电影叙事感的哈瓦那老城黄昏街拍：一辆漆面温润泛光的1950年代薄荷松绿色复古敞篷老爷车静泊在石板路边，两侧是剥落沧桑的珊瑚粉与焦糖芥末黄殖民地老墙，暖橘色落日余晖斜斜穿透棕榈叶影打亮镀铬保险杠，街头安静无人，35mm 柯达 Portra 400 胶片温润色彩颗粒，无文字招牌水印。",
        ratio: "4:3",
        resolution: '2K',
        userRefs: [],
        agentRefIds: ["light-golden-hour", "medium-kodak5219", "tone-autumn-rust"],
      },
      {
        id: "wf-img-14-botanical-3d-ink",
        mode: 'generate',
        span: 4,
        modelId: "kling-kolors-2.1",
        modelDisplay: "Kolors 2.1",
        image: "/homepage-assets/images/img-14-botanical-3d-ink.jpg",
        prompt: "1:1 惊艳的当代跨媒介视觉艺术静物：一朵以吹制半透明琥珀绯红与乳白琉璃 sculpted 工艺雕琢而成的盛放东方牡丹，花瓣内部封存着细密漂浮的24K碎金箔与微缩气泡，静静矗立在深墨蓝色手工和纸暗调背景中，一束精密的戏剧侧光照亮玻璃花瓣锋利晶莹的折射边缘，融汇传统花鸟构图与当代奢华数字艺术质感，无文字水印。",
        ratio: "1:1",
        resolution: '2K',
        userRefs: [],
        agentRefIds: ["lens-macro", "light-low-key", "medium-stained-glass"],
      },
      {
        id: "wf-hr-17-jade-pool-satchel",
        mode: 'generate',
        span: 4,
        modelId: "vidu-q2-pro",
        modelDisplay: "Vidu Q2 Pro",
        image: "/homepage-assets/images/hr-17-jade-pool-satchel_poster.jpg",
        videoSrc: "/homepage-assets/videos/hr-17-jade-pool-satchel.mp4",
        scrubFrames: [
          { url: "/homepage-assets/refs/hr-17-jade-pool-satchel_ref1.jpg", tag: "参考 1" },
          { url: "/homepage-assets/refs/hr-17-jade-pool-satchel_ref2.jpg", tag: "参考 2" },
          { url: "/homepage-assets/images/hr-17-jade-pool-satchel_poster.jpg", tag: "成片", isFinal: true },
        ],
        prompt: "16:9 韦斯·安德森式严格水平对称奢品视觉短片，35mm 电影胶片高级柔和色彩。空间参考图片 2 的复古室内泳池：下半墙为温润浅翠绿釉面方形瓷砖，上半墙为温柔暖赤陶淡粉灰泥，清澈碧绿水面泛着柔波，白框高窗与木质长凳绝对对称；一位戴复古白色泳帽的泳者轻步走过池边，将图片 1 的深祖母绿色光面小牛皮黄铜方扣复古手提方包端正放置在深木长凳中央（插入皮革毛孔与金属扣特写镜头），随后从容入水沿对称画面横向游过，水面荡开细腻翡翠波光。配色浓郁克制，构图稳如画作，无闪烁、无畸变、无文字水印。",
        ratio: "16:9",
        resolution: "720P",
        durationSec: 15,
        audioOn: true,
        userRefs: [
          { id: "hr-17-jade-pool-satchel-r1", url: "/homepage-assets/refs/hr-17-jade-pool-satchel_ref1.jpg", kind: 'image', name: "图片 1 · 祖母绿硬挺方包" },
          { id: "hr-17-jade-pool-satchel-r2", url: "/homepage-assets/refs/hr-17-jade-pool-satchel_ref2.jpg", kind: 'image', name: "图片 2 · 暖赤陶翠绿瓷砖泳池" },
        ],
        agentRefIds: ["cam-static", "tone-pastel", "medium-kodak5219"],
      },
    ],
  },

  {
    type: 'hero',
    item: {
      id: "hero-art-01-crimson-ink-14s",
      mediaKind: 'video',
      image: "/homepage-assets/images/art-01-crimson-ink-14s_poster.jpg",
      videoSrc: "/homepage-assets/videos/art-01-crimson-ink-14s.mp4",
      references: [
        { id: "art-01-crimson-ink-14s-r1", url: "/homepage-assets/refs/art-01-crimson-ink-14s_ref1.jpg", kind: 'image', name: "图片 1 · 女剑士" },
        { id: "art-01-crimson-ink-14s-r2", url: "/homepage-assets/refs/art-01-crimson-ink-14s_ref2.jpg", kind: 'image', name: "图片 2 · 镜湖巨日" },
        { id: "art-01-crimson-ink-14s-r3", url: "/homepage-assets/refs/art-01-crimson-ink-14s_ref3.jpg", kind: 'image', name: "合成首帧" },
      ],
      prompt: "16:9 极致高级的 70mm 当代艺术电影长镜头（美术馆装置级极简三色美学：炽烈纯正朱砂正红、深邃曜石墨黑、冷冽银白水光），严格保持首帧的黑曜石镜面浅水盐湖、占满画幅的巨型纯圆朱红落日、冷峻克制的哑光黑袍女剑士剪影与暗朱红飘带质感不变。人物全程神情冷峻优雅克制，零夸张表情，视觉震撼完全由色彩尺度、光影反转与大胆摄影机运动驱动。0-3.2秒（庄严蓄势）：极宽静谧远景，黑曜石镜湖平滑如镜，朱红腰带在微风中优雅右飘，左上空中那片孤单暗红花瓣极缓慢飘落，脚下水面微微荡开一圈细腻的冷银同心涟漪。3.2-6.8秒（贴水极速俯冲 + 倾斜旋转 Camera Roll + 银弧破日）：摄影机猛然贴着黑镜水面仅数厘米极速向前俯冲推进至女剑士侧颜近景，同时大胆向右平滑倾斜旋转约 35°，将地平线与朱红巨日切出极具现代建筑张力的斜角！在花瓣即将擦过她眼前瞬间，她手腕极度克制地轻轻一抖出剑，一道极细极锋利的冷银白光弧横劈虚空切过朱红巨日——时间骤然炸入超慢放：镜面黑水上震起一整圈晶莹璀璨的银色水珠与飘浮朱红水墨细丝，如星环般悬停在她冷冽如雕塑的侧脸四周。6.8-10.5秒（广袖擦镜转场 + 180° 环绕日食色块反转）：摄影机顺着她优雅旋转收剑时掀起的哑光黑真丝广袖擦镜掠过完成极丝滑转场，色彩空间瞬间剧变反转为深邃纯净的曜石黑虚空，仅由一道锋利如激光的炽烈朱红水平裂光横穿背后勾勒出极致日食剪影，摄影机平滑环绕她 180° 飞掠，悬停半空的百万颗银黑水珠与飘散朱砂墨烟如活体当代水墨雕塑般凝固环绕她静立的身姿。10.5-14.0秒（不可能的垂直升空 90° 上帝俯拍 · 诗意留白）：摄影机猛然垂直拔高升空翻转成绝对正交的 90° 俯拍上帝视角，四周化为无边纯净的黑曜石水面虚空，她如一枚极简黑棋子肃立在绝对几何圆心，静默归剑入鞘；一圈无比巨大、边缘晕开朱砂赤红与冷银高光的同心圆水墨涟漪自她脚下庄严均匀向外扩散至画幅边缘，近景水面上那片绯红花瓣安静对称地一分为二缓缓飘开定格。不要廉价五颜六色仙侠光效、不要杂乱火焰爆炸、不要浮夸表情、不要卡通3D网游感、无多余手臂剑身、无文字字幕与水印。",
      modelId: "alibaba/happywan-prime",
      modelDisplay: "HappyWan Prime",
      ratio: "16:9",
      resolution: "720P",
      durationSec: 14,
      audioOn: true,
      agentRefIds: ["light-silhouette", "cam-top-down-god", "medium-ink-wash"],
    },
  },

  {
    type: 'waterfall',
    id: 'wf-showcase-4',
    items: [
      {
        id: "wf-ac-09-suzhou-tilt-shift",
        mode: 'generate',
        span: 4,
        modelId: "alibaba/happywan-prime",
        modelDisplay: "HappyWan Prime",
        image: "/homepage-assets/images/ac-09-suzhou-tilt-shift_poster.jpg",
        videoSrc: "/homepage-assets/videos/ac-09-suzhou-tilt-shift.mp4",
        scrubFrames: [
          { url: "/homepage-assets/refs/ac-09-suzhou-tilt-shift_ref1.jpg", tag: "参考 1" },
          { url: "/homepage-assets/refs/ac-09-suzhou-tilt-shift_ref2.jpg", tag: "参考 2" },
          { url: "/homepage-assets/images/ac-09-suzhou-tilt-shift_poster.jpg", tag: "成片", isFinal: true },
        ],
        prompt: "4:3 治愈奇幻东方移轴微缩模型短片（Tilt Shift），融合图片 2 高空 45° 斜俯拍苏州粉墙黛瓦水巷与图片 1 精致乌篷船、彩色油纸伞。全片严格维持画幅上下缘强烈虚化的移轴沙盘景深与微延时轻快律动（Micro-Timelapse），将整座清晨江南水乡变成一座活过来的手工微缩玩具世界：0-4.5 秒翡翠绿河道中十余艘迷你乌篷小船如精致发条玩具般轻快有序地穿梭过石拱桥洞，船尾划出洁白细腻的小水纹；4.5-9 秒两岸青石板小巷里撑着朱砂红、明黄、湖蓝油纸伞的迷你行人如五彩丝线般灵动流淌汇聚桥面，天际一缕温暖金黄晨光云影飞速扫过整片粉墙黛瓦屋脊，水面瞬间泛起璀璨微缩金波。极强微缩模型错觉感、运动丝滑不闪烁抽搐、无文字水印。",
        ratio: "4:3",
        resolution: "720P",
        durationSec: 9,
        audioOn: true,
        userRefs: [
          { id: "ac-09-suzhou-tilt-shift-r1", url: "/homepage-assets/refs/ac-09-suzhou-tilt-shift_ref1.jpg", kind: 'image', name: "图片 1 · 乌篷小船与彩色油纸伞" },
          { id: "ac-09-suzhou-tilt-shift-r2", url: "/homepage-assets/refs/ac-09-suzhou-tilt-shift_ref2.jpg", kind: 'image', name: "图片 2 · 苏州水巷高空移轴空镜" },
        ],
        agentRefIds: ["lens-tilt-shift", "cam-top-down-god", "tone-pastel"],
      },
      {
        id: "wf-hr-14-lacquer-headphones-bird",
        mode: 'edit',
        span: 4,
        modelId: "wan-vace",
        modelDisplay: "Wan VACE",
        beforeImage: "/homepage-assets/refs/hr-14-lacquer-headphones-bird_src.jpg",
        afterImage: "/homepage-assets/images/hr-14-lacquer-headphones-bird_poster.jpg",
        beforeVideoSrc: "/homepage-assets/videos/hr-14-lacquer-headphones-bird_before.mp4",
        afterVideoSrc: "/homepage-assets/videos/hr-14-lacquer-headphones-bird.mp4",
        prompt: "保留双手抛接耳机与小鸟轻巧停驻耳机顶部的灵动一镜到底节奏，彻底清除画面全部动态英文字幕与排版；将薄荷绿耳机替换为东方温润朱砂漆红配哑光香槟金环头戴式耳机，将背景升级为落日琥珀金橙过渡钴蓝青空的丝滑渐变棚底，小鸟焕新为羽色明艳的金黄翠绿小太阳鸟，干净锐利商业广告质感，无文字水印。",
        ratio: "16:9",
        resolution: "720P",
        durationSec: 10,
        audioOn: true,
        userRefs: [
          { id: "hr-14-lacquer-headphones-bird-src", url: "/homepage-assets/refs/hr-14-lacquer-headphones-bird_src.jpg", kind: 'image', name: "原视频参考帧" },
          { id: "hr-14-lacquer-headphones-bird-r1", url: "/homepage-assets/refs/hr-14-lacquer-headphones-bird_ref1.jpg", kind: 'image', name: "图片 1 · 朱漆头戴式耳机" },
          { id: "hr-14-lacquer-headphones-bird-r2", url: "/homepage-assets/refs/hr-14-lacquer-headphones-bird_ref2.jpg", kind: 'image', name: "图片 2 · 琥珀青空渐变棚底" },
        ],
        agentRefIds: ["shutter-fast-freeze", "tone-sunset-synth", "lens-50"],
      },
      {
        id: "wf-px-29-pool-bag-34",
        mode: 'generate',
        span: 4,
        modelId: "vidu-q2-pro",
        modelDisplay: "Vidu Q2 Pro",
        image: "/homepage-assets/images/px-29-pool-bag-34_poster.jpg",
        videoSrc: "/homepage-assets/videos/px-29-pool-bag-34.mp4",
        scrubFrames: [
          { url: "/homepage-assets/refs/px-29-pool-bag-34_ref1.jpg", tag: "参考 1" },
          { url: "/homepage-assets/refs/px-29-pool-bag-34_ref2.jpg", tag: "参考 2" },
          { url: "/homepage-assets/images/px-29-pool-bag-34_poster.jpg", tag: "成片", isFinal: true },
        ],
        prompt: "9:16 竖屏地中海极简度假奢品静物短片，高级时装屋夏季电影质感。场景参考图片 2 的浅天青色釉面马赛克方形泳池，清澈如水晶的水面泛着璀璨金色阳光焦散光波纹，四周为温润浅米白石灰石池边；一只图片 1 的深波尔多酒红色光面小牛皮手提方包（点缀极细拉丝金扣）稳稳端坐在哑光奶油白色极简充气浮圈中央，随轻柔水波缓缓旋转漂浮，镜头慢慢拉远并微微抬升为俯拍视角展现干净几何圆影与光斑。皮革光泽与水面焦散精致锐利，无闪烁、无畸变、无文字 Logo 水印。",
        ratio: "9:16",
        resolution: "720P",
        durationSec: 12,
        audioOn: true,
        userRefs: [
          { id: "px-29-pool-bag-34-r1", url: "/homepage-assets/refs/px-29-pool-bag-34_ref1.jpg", kind: 'image', name: "图片 1 · 酒红皮包与奶油浮圈" },
          { id: "px-29-pool-bag-34-r2", url: "/homepage-assets/refs/px-29-pool-bag-34_ref2.jpg", kind: 'image', name: "图片 2 · 浅青瓷砖阳光庭院池" },
        ],
        agentRefIds: ["light-seaside", "cam-dolly-back", "tone-morandi-muted"],
      },
      {
        id: "wf-img-08-istanbul-lanterns",
        mode: 'generate',
        span: 4,
        modelId: "qwen-image",
        modelDisplay: "Qwen-Image",
        image: "/homepage-assets/images/img-08-istanbul-lanterns.jpg",
        prompt: "9:16 电影感低角度仰拍摄影：伊斯坦布尔古老穹顶市集里密密麻麻低垂悬落的数百盏手工雕花黄铜与红宝石、孔雀蓝、琥珀金彩绘玻璃马赛克吊灯，点亮了深靛青色的石拱穹顶与细腻光晕，前景吊灯清晰锐利、背景虚化成如梦似幻的璀璨散景星河，35mm 电影胶片温润高光溢出质感，无可读招牌文字与水印。",
        ratio: "9:16",
        resolution: '2K',
        userRefs: [],
        agentRefIds: ["light-tungsten", "lens-24", "tone-autumn-rust"],
      },
      {
        id: "wf-hr-09-amber-window-portrait",
        mode: 'generate',
        span: 4,
        modelId: "MiniMax-H3",
        modelDisplay: "MiniMax H3",
        image: "/homepage-assets/images/hr-09-amber-window-portrait_poster.jpg",
        videoSrc: "/homepage-assets/videos/hr-09-amber-window-portrait.mp4",
        scrubFrames: [
          { url: "/homepage-assets/refs/hr-09-amber-window-portrait_ref1.jpg", tag: "参考 1" },
          { url: "/homepage-assets/refs/hr-09-amber-window-portrait_ref2.jpg", tag: "参考 2" },
          { url: "/homepage-assets/images/hr-09-amber-window-portrait_poster.jpg", tag: "成片", isFinal: true },
        ],
        prompt: "16:9 当代东亚诗意情绪电影特写短片，35mm 柯达胶片细腻颗粒与强烈冷暖明暗对比。空间参考图片 2 的深靛青色哑光灰泥老墙室内角落，斜洒一格炙热温暖的琥珀金橙色落日木格窗影，微尘在光束中轻浮；身穿图片 1 柔软蓬松象牙米白色长绒马海毛高领套头毛衣的东亚女子背光静立窗前，柔和逆光将绒毛边缘勾勒出通透光晕；镜头缓缓推近她清冷细腻的侧颜近景，随后她轻抬手掌映出温暖窗影轮廓，再盘坐于墙角窗格光影中抱膝低眸沉思，结尾轻触落满夕阳的浅原木地板。肌肤自然通透，情绪克制绵长，无闪烁、无畸变、无文字水印。",
        ratio: "16:9",
        resolution: "720P",
        durationSec: 15,
        audioOn: true,
        userRefs: [
          { id: "hr-09-amber-window-portrait-r1", url: "/homepage-assets/refs/hr-09-amber-window-portrait_ref1.jpg", kind: 'image', name: "图片 1 · 象牙马海毛针织" },
          { id: "hr-09-amber-window-portrait-r2", url: "/homepage-assets/refs/hr-09-amber-window-portrait_ref2.jpg", kind: 'image', name: "图片 2 · 暮色灰泥木格窗房间" },
        ],
        agentRefIds: ["light-window-soft", "lens-85", "tone-teal-amber"],
      },
      {
        id: "wf-img-04-nordic-fjord-cabin",
        mode: 'generate',
        span: 4,
        modelId: "doubao-seedream-5-0-pro-260628",
        modelDisplay: "Seedream 5.0 Pro",
        image: "/homepage-assets/images/img-04-nordic-fjord-cabin.jpg",
        prompt: "21:9 变形宽银幕建筑电影空镜：挪威冷冽静谧的峡湾黑色玄武岩礁石上，悬挑着一座极简粗野主义清水混凝土与落地透明玻璃小屋，室内透出一抹极度温柔孤独的暖钨丝琥珀微光，四周被低垂的乳白海雾与镜面灰青海水环抱，克制苍茫，70mm 胶片细腻暗部层次，无人物无文字水印。",
        ratio: "21:9",
        resolution: '2K',
        userRefs: [],
        agentRefIds: ["lens-anamorphic", "light-blue-hour", "tone-nordic-cold"],
      },
      {
        id: "wf-20-mongo-doubleexp-12s",
        mode: 'generate',
        span: 4,
        modelId: "alibaba/happywan",
        modelDisplay: "HappyWan",
        image: "/homepage-assets/images/20-mongo-doubleexp-12s_poster.jpg",
        videoSrc: "/homepage-assets/videos/20-mongo-doubleexp-12s.mp4",
        scrubFrames: [
          { url: "/homepage-assets/refs/20-mongo-doubleexp-12s_ref1.jpg", tag: "参考 1" },
          { url: "/homepage-assets/refs/20-mongo-doubleexp-12s_ref2.jpg", tag: "参考 2" },
          { url: "/homepage-assets/refs/20-mongo-doubleexp-12s_ref3.jpg", tag: "参考 3" },
          { url: "/homepage-assets/images/20-mongo-doubleexp-12s_poster.jpg", tag: "成片", isFinal: true },
        ],
        prompt: "16:9 震撼人心的中画幅银盐胶片双重曝光艺术诗意长镜头（Double Exposure），严格保持首帧纯净浅灰负空间留白背景、高反差银盐黑白影调与蒙古族女歌者闭眼仰首侧影内叠印奔腾白马群的绝美光学融合质感。0-3.5秒（呼吸唤风）：纯净浅灰底色中女歌者侧影安静肃立，几缕乌黑发丝在微风中轻柔飘动；随着她深邃胸口极其轻缓地吸气仰首，她轮廓深黑内部叠印的雪白草原与奔腾野马群逐渐由远及近苏醒活跃起来。3.5-8.5秒（灵魂奔腾高潮）：伴随着长调般庄严磅礴的无声韵律，数十匹矫健纯白的野马在她的长袍、肩颈与飘飞发丝内部全速向右侧狂飙飞驰！马蹄踏起的雪白滚滚烟尘与她的乌黑发浪在浅灰留白边缘极其优雅地水乳交融溢出界线，几匹白马鬃毛化作飘渺银烟与发梢无缝融合。8.5-12.0秒（余韵化雾收尾）：最后一匹仰首奋蹄的领头纯白野马越出她飘扬的发梢边缘，在浅灰纯净留白虚空中丝滑舒展化作一缕银白轻烟消散；女歌者侧影重新归于雕塑般纯粹宁静的黑与银灰之中定格。不要杂乱彩色炫光、不要生硬电子抠图边、无文字字幕与水印。",
        ratio: "16:9",
        resolution: "720P",
        durationSec: 12,
        audioOn: true,
        userRefs: [
          { id: "20-mongo-doubleexp-12s-r1", url: "/homepage-assets/refs/20-mongo-doubleexp-12s_ref1.jpg", kind: 'image', name: "图片 1 · 歌者" },
          { id: "20-mongo-doubleexp-12s-r2", url: "/homepage-assets/refs/20-mongo-doubleexp-12s_ref2.jpg", kind: 'image', name: "图片 2 · 马群" },
          { id: "20-mongo-doubleexp-12s-r3", url: "/homepage-assets/refs/20-mongo-doubleexp-12s_ref3.jpg", kind: 'image', name: "合成首帧" },
        ],
        agentRefIds: ["tone-silver-bw", "medium-16mm", "shutter-slow-blur"],
      },
      {
        id: "wf-px-28-desert-boulders",
        mode: 'generate',
        span: 4,
        modelId: "sora-2",
        modelDisplay: "Sora 2",
        image: "/homepage-assets/images/px-28-desert-boulders_poster.jpg",
        videoSrc: "/homepage-assets/videos/px-28-desert-boulders.mp4",
        scrubFrames: [
          { url: "/homepage-assets/refs/px-28-desert-boulders_ref1.jpg", tag: "参考 1" },
          { url: "/homepage-assets/refs/px-28-desert-boulders_ref2.jpg", tag: "参考 2" },
          { url: "/homepage-assets/images/px-28-desert-boulders_poster.jpg", tag: "成片", isFinal: true },
        ],
        prompt: "16:9 超现实赤岩荒漠奇观风光短片，70mm 院线科幻风光胶片质感。空间参考图片 2 广袤绯红砂土地貌与挺拔柱状仙人掌构成的黄金时刻荒漠远景，低角度夕阳染出暮金暖橙与淡青灰紫渐变；数块图片 1 轮廓粗犷硬朗、风蚀层理分明的赤红砂岩与玄武岩巨石在逆光微尘中克服重力缓缓脱离地面、失重悬停升空，投下缓慢移动的巨大长影，广角镜头沉稳前推展现震撼空间尺度。岩石肌理与霞光层次极度逼真，无闪烁、无穿模、无文字水印。",
        ratio: "16:9",
        resolution: "720P",
        durationSec: 14,
        audioOn: true,
        userRefs: [
          { id: "px-28-desert-boulders-r1", url: "/homepage-assets/refs/px-28-desert-boulders_ref1.jpg", kind: 'image', name: "图片 1 · 悬浮赤岩巨石质感" },
          { id: "px-28-desert-boulders-r2", url: "/homepage-assets/refs/px-28-desert-boulders_ref2.jpg", kind: 'image', name: "图片 2 · 黄金时刻仙人掌荒漠" },
        ],
        agentRefIds: ["light-golden-hour", "lens-24", "tone-desert-ochre"],
      },
      {
        id: "wf-img-18-persian-carpet-aerial",
        mode: 'generate',
        span: 4,
        modelId: "kling-kolors-2.1",
        modelDisplay: "Kolors 2.1",
        image: "/homepage-assets/images/img-18-persian-carpet-aerial.jpg",
        prompt: "1:1 绝对正交 90° 上帝俯拍工艺艺术摄影：一块刚刚织造完成的华美手工古波斯羊毛真丝地毯平铺在温暖粗犷的米白石砖地面上，呈现出令人惊叹的石榴暗红、孔雀靛蓝与藏红花金对称几何曼陀罗纹样，斜阳将细腻羊毛绒面与流苏边缘的立体感切得极其生动，旁边错落静置三束天然染色的深蓝、绛红与姜黄丝线团，无文字水印。",
        ratio: "1:1",
        resolution: '2K',
        userRefs: [],
        agentRefIds: ["lens-high-topdown", "light-hard-55", "tone-autumn-rust"],
      },
      {
        id: "wf-px-22-cn-mountain-hike",
        mode: 'generate',
        span: 4,
        modelId: "wan3.0-video-prime",
        modelDisplay: "Wan 3.0 Prime",
        image: "/homepage-assets/images/px-22-cn-mountain-hike_poster.jpg",
        videoSrc: "/homepage-assets/videos/px-22-cn-mountain-hike.mp4",
        scrubFrames: [
          { url: "/homepage-assets/refs/px-22-cn-mountain-hike_ref1.jpg", tag: "参考 1" },
          { url: "/homepage-assets/refs/px-22-cn-mountain-hike_ref2.jpg", tag: "参考 2" },
          { url: "/homepage-assets/images/px-22-cn-mountain-hike_poster.jpg", tag: "成片", isFinal: true },
        ],
        prompt: "16:9 东方古典山野行旅人文短片，70mm 大画幅胶片青绿山水意境。场景参考图片 2 青绿色云雾缭绕的陡峭湿润青石阶山道、绝壁古松与层次分明的宣白流动山雾；身穿图片 1 赭石茶褐色重磅手织粗麻交领短褐与深青布裤的山野行者，背负编织精细、装满带晨露鲜橙红萝卜与青叶的老竹背篓，镜头紧跟侧后与侧面视角记录他奋力拾级而上的扎实步伐，最终拉远展现他在苍劲古松石脊间踏入万顷云海的诗意背影。天然纤维与湿润青石质感细腻，无闪烁、无穿模、无文字水印。",
        ratio: "16:9",
        resolution: "720P",
        durationSec: 5,
        audioOn: true,
        userRefs: [
          { id: "px-22-cn-mountain-hike-r1", url: "/homepage-assets/refs/px-22-cn-mountain-hike_ref1.jpg", kind: 'image', name: "图片 1 · 赭石粗麻行衣与竹篓" },
          { id: "px-22-cn-mountain-hike-r2", url: "/homepage-assets/refs/px-22-cn-mountain-hike_ref2.jpg", kind: 'image', name: "图片 2 · 青绿云雾石阶松林" },
        ],
        agentRefIds: ["cam-low-track", "medium-ink-wash", "light-seaside"],
      },
      {
        id: "wf-img-11-alpine-red-train",
        mode: 'generate',
        span: 4,
        modelId: "hunyuan-image-3.0",
        modelDisplay: "Hunyuan 3.0",
        image: "/homepage-assets/images/img-11-alpine-red-train.jpg",
        prompt: "21:9 变形宽银幕电影剧照，极高审美俯拍远景：漫天银白雪覆的阿尔卑斯深谷与高耸古老的灰石拱桥上，一列极具标志性的炽烈绯红色窄轨山岳列车蜿蜒驶过，列车暖灯在傍晚幽蓝暮雪中拉出温暖光点，两侧墨绿雪松静默守候，极具韦斯·安德森与大卫·林奇的构图张力，70mm 胶片质感，无文字水印。",
        ratio: "21:9",
        resolution: '2K',
        userRefs: [],
        agentRefIds: ["lens-anamorphic", "light-blue-hour", "tone-nordic-cold"],
      },
    ],
  },

  {
    type: 'hero',
    item: {
      id: "hero-whip-pan-pizza",
      mediaKind: 'video',
      image: "/homepage-assets/images/whip-pan-pizza_poster.jpg",
      videoSrc: "/homepage-assets/videos/whip-pan-pizza.mp4",
      references: [
        { id: "whip-pan-pizza-r1", url: "/homepage-assets/refs/whip-pan-pizza_ref1.jpg", kind: 'image', name: "图片 1 · 场景" },
        { id: "whip-pan-pizza-r2", url: "/homepage-assets/refs/whip-pan-pizza_ref2.jpg", kind: 'image', name: "图片 2 · 女主人" },
        { id: "whip-pan-pizza-r3", url: "/homepage-assets/refs/whip-pan-pizza_ref3.jpg", kind: 'image', name: "图片 3 · 爷爷" },
        { id: "whip-pan-pizza-r4", url: "/homepage-assets/refs/whip-pan-pizza_ref4.jpg", kind: 'image', name: "图片 4 · 小男孩 v2" },
      ],
      prompt: "16:9 韦斯·安德森式高饱和撞色轻喜剧快节奏一镜到底，现代简约家居空间叠加极速甩镜（Whip Pan）、微急推（Crash Zoom）与居中对称构图（Central Framing），明快暖阳 35mm 胶片质感。场景严格沿用图片 1 芥末黄厨房墙面、奶油白岛台与左孔雀蓝扶手椅/中圆木茶几/右珊瑚红沙发客厅。0-1.5秒（发现空盘）：奶油白岛台前，图片 2 穿酒红针织衫的女主人低头看着手里空荡荡的白色大披萨圆盘，微挑眉眼干脆看向画右。1.5-3.8秒（极速右甩 + 急推居中）：镜头高速向右水平甩摇拉出鲜艳横向运动模糊条纹，急停居中在右侧珊瑚红沙发上的图片 3 爷爷——他双手拿着一本纯墨绿素面无字精装杂志（封面完全纯色空白，没有任何文字或字母），正举在胸前假装看书，八字胡右角粘着一小缕金黄拉丝芝士；随后他明显把纯色杂志向上抬高了一大截，使杂志上边缘完全高过下巴、严严实实挡住整个嘴部和八字胡，只露出一双戴细框眼镜故作镇定的眼睛直看镜头。3.8-5.7秒（极速左甩 + 急推居中）：镜头高速向左水平甩摇拉出条纹，急停居中在中间圆木茶几旁席地坐着的图片 4 钴蓝卫衣小男孩——他手捏彩色积木抬头看向镜头，神情平淡自然，仅左侧嘴角外缘沾着极其微小、淡橙红色的芝麻大一点披萨酱渍，他随即轻轻快速擦/舔了一下嘴角，酱渍立刻完全消失变得干干净净。5.7-8.0秒（再次左甩终极定格）：镜头再次高速向左水平甩摇，急停居中定格在左侧深孔雀蓝丝绒扶手椅上的图片 5 巴哥犬——它微歪放松端坐，半眯眼极其淡然无所谓地斜瞥镜头，嘴里却正淡定横叼着最后那整块金黄三角披萨；静默半拍后满不在乎地极慢眨了一下眼收尾定格。节奏利落紧凑，封面严禁任何文字字母或乱码，小男孩嘴角痕迹极小且立刻干净消失，爷爷必须举书完全遮住嘴部，不要杂乱晃动、不要卡通画风、无多余手指或动物畸变、无字幕水印。",
      modelId: "veo-3",
      modelDisplay: "Veo 3",
      ratio: "16:9",
      resolution: "720P",
      durationSec: 8,
      audioOn: true,
      agentRefIds: ["cam-whip-pan", "cam-static", "tone-pastel"],
    },
  },

  {
    type: 'waterfall',
    id: 'wf-showcase-5',
    items: [
      {
        id: "wf-ac-10-tibet-camera-roll",
        mode: 'generate',
        span: 4,
        modelId: "minimax/minimax-h3-highspeed",
        modelDisplay: "MiniMax H3 Highspeed",
        image: "/homepage-assets/images/ac-10-tibet-camera-roll_poster.jpg",
        videoSrc: "/homepage-assets/videos/ac-10-tibet-camera-roll.mp4",
        scrubFrames: [
          { url: "/homepage-assets/refs/ac-10-tibet-camera-roll_ref1.jpg", tag: "参考 1" },
          { url: "/homepage-assets/refs/ac-10-tibet-camera-roll_ref2.jpg", tag: "参考 2" },
          { url: "/homepage-assets/images/ac-10-tibet-camera-roll_poster.jpg", tag: "成片", isFinal: true },
        ],
        prompt: "16:9 宏大史诗天地翻转长镜头（Camera Roll），融合图片 1 深藏红长袍藏族牧人、白牦牛与图片 2 青藏高原雪山五彩经幡垭口。0-3 秒：低角度广角平稳前推，牧人牵着洁白蓬松的白牦牛如雕塑般肃立在漫山狂舞的五彩经幡浪潮中央，高原冷风卷起漫天晶莹细雪在炽烈日光下闪耀如金银星尘。3-7.5 秒：摄影机一边持续平滑前推，一边执行极为大胆丝滑的 180° 轴向连续滚转（Camera Roll）——整片雪山群峰、漫天翻飞的五彩经幡海洋与深邃钴蓝苍穹在画幅中庄严倒转颠倒，飞雪仿佛挣脱重力化作漫天逆向上升的璀璨星河！7.5-9 秒：画面在完全倒置的超现实史诗构图中平稳定格，牧人与白牦牛屹立在倒悬天地之间。极度震撼的院线史诗质感、无面部肢体畸变、无可读乱码文字与水印。",
        ratio: "16:9",
        resolution: "720P",
        durationSec: 9,
        audioOn: true,
        userRefs: [
          { id: "ac-10-tibet-camera-roll-r1", url: "/homepage-assets/refs/ac-10-tibet-camera-roll_ref1.jpg", kind: 'image', name: "图片 1 · 藏族牧人与高原白牦牛" },
          { id: "ac-10-tibet-camera-roll-r2", url: "/homepage-assets/refs/ac-10-tibet-camera-roll_ref2.jpg", kind: 'image', name: "图片 2 · 青藏雪山五彩经幡垭口" },
        ],
        agentRefIds: ["cam-low-track", "lens-24", "light-godray"],
      },
      {
        id: "wf-hr-19-ultramarine-veil-colonnade",
        mode: 'edit',
        span: 4,
        modelId: "kling-o1-edit",
        modelDisplay: "Kling O1 Edit",
        beforeImage: "/homepage-assets/refs/hr-19-ultramarine-veil-colonnade_src.jpg",
        afterImage: "/homepage-assets/images/hr-19-ultramarine-veil-colonnade_poster.jpg",
        beforeVideoSrc: "/homepage-assets/videos/hr-19-ultramarine-veil-colonnade_before.mp4",
        afterVideoSrc: "/homepage-assets/videos/hr-19-ultramarine-veil-colonnade.mp4",
        prompt: "保留绝对居中对称雕塑站位、缓慢前推运镜与微风轻掀头纱的静谧呼吸感，完成冷暖色彩反转编辑：将冷蓝石柱空间替换为温润静谧的暖砂岩米白洞石巨型方柱柱廊，将红色罩袍替换为敦煌青金石群青蓝色半透明真丝暗花薄纱雕塑长袍，微风抚过纱面泛起细腻柔光，美术馆级 70mm 电影质感，无闪烁与水印。",
        ratio: "16:9",
        resolution: "720P",
        durationSec: 6,
        audioOn: true,
        userRefs: [
          { id: "hr-19-ultramarine-veil-colonnade-src", url: "/homepage-assets/refs/hr-19-ultramarine-veil-colonnade_src.jpg", kind: 'image', name: "原视频参考帧" },
          { id: "hr-19-ultramarine-veil-colonnade-r1", url: "/homepage-assets/refs/hr-19-ultramarine-veil-colonnade_ref1.jpg", kind: 'image', name: "图片 1 · 青金石群青暗纹薄纱袍" },
          { id: "hr-19-ultramarine-veil-colonnade-r2", url: "/homepage-assets/refs/hr-19-ultramarine-veil-colonnade_ref2.jpg", kind: 'image', name: "图片 2 · 暖砂岩粗野柱廊空镜" },
        ],
        agentRefIds: ["cam-slow-push", "light-window-soft", "tone-morandi-muted"],
      },
      {
        id: "wf-img-16-tokyo-neon-izakaya",
        mode: 'generate',
        span: 4,
        modelId: "qwen-image",
        modelDisplay: "Qwen-Image",
        image: "/homepage-assets/images/img-16-tokyo-neon-izakaya.jpg",
        prompt: "9:16 王家卫与杜可风影调的东京雨夜窄巷摄影：暴雨过后的深黑柏油石板路如镜面般倒映着高处冷青蓝荧光灯影与低处木屋檐下散发温润暖橙光的纯色和纸灯笼，一只透明塑料长柄雨伞静靠在木格门旁，水汽蒸腾氛围迷人，彻底无任何杂乱招牌乱码文字，35mm 电影胶片浓郁霓虹散景与细腻暗部颗粒，无水印。",
        ratio: "9:16",
        resolution: '2K',
        userRefs: [],
        agentRefIds: ["light-rain-neon", "tone-wongkarwai", "lens-35"],
      },
      {
        id: "wf-px-26-vinyl-record-916",
        mode: 'generate',
        span: 4,
        modelId: "doubao-seedance-2-0-260128",
        modelDisplay: "Seedance 2.0",
        image: "/homepage-assets/images/px-26-vinyl-record-916_poster.jpg",
        videoSrc: "/homepage-assets/videos/px-26-vinyl-record-916.mp4",
        scrubFrames: [
          { url: "/homepage-assets/refs/px-26-vinyl-record-916_ref1.jpg", tag: "参考 1" },
          { url: "/homepage-assets/refs/px-26-vinyl-record-916_ref2.jpg", tag: "参考 2" },
          { url: "/homepage-assets/images/px-26-vinyl-record-916_poster.jpg", tag: "成片", isFinal: true },
        ],
        prompt: "9:16 竖屏黑胶音乐文化青年生活短片，35mm 柯达胶片颗粒与松弛暖午后氛围。空间参考图片 2 的独立黑胶唱片店：温暖胡桃木唱片架摆满抽象几何色块封套黑胶，暖钨丝吊灯与午后窗光交织；精致编发的年轻黑人女性身穿图片 1 冰川浅天蓝色拉链针织上衣与水洗深靛蓝百褶牛仔短裙，指尖轻快翻阅唱片架、举起漆黑黑胶端详微笑，在唱机上轻落唱针戴上耳机随节奏轻晃，画面点缀轻盈柔和的暖金线条律动。色彩干净温润，避开任何杂乱文字标牌与水印。",
        ratio: "9:16",
        resolution: "720P",
        durationSec: 10,
        audioOn: true,
        userRefs: [
          { id: "px-26-vinyl-record-916-r1", url: "/homepage-assets/refs/px-26-vinyl-record-916_ref1.jpg", kind: 'image', name: "图片 1 · 冰蓝针织与复古黑胶" },
          { id: "px-26-vinyl-record-916-r2", url: "/homepage-assets/refs/px-26-vinyl-record-916_ref2.jpg", kind: 'image', name: "图片 2 · 暖木独立唱片店" },
        ],
        agentRefIds: ["cam-handheld", "medium-35mm-jp", "light-tungsten"],
      },
      {
        id: "wf-img-20-andes-salt-reflection",
        mode: 'generate',
        span: 4,
        modelId: "doubao-seedream-5-0-pro-260628",
        modelDisplay: "Seedream 5.0 Pro",
        image: "/homepage-assets/images/img-20-andes-salt-reflection.jpg",
        prompt: "21:9 变形宽银幕史诗电影空镜：南美玻利维亚乌尤尼盐沼黄昏时刻，无边无际的浅水镜面完美倒映着渐变暮紫、冰蓝与一抹玫瑰金晚霞的辽阔天空，地平线极低极平。画面右三分之一处，一位身穿炽烈绯红色羊毛斗篷的孤独旅人背影极小地矗立在镜面天地之间，寂静宏大、色彩绝美，70mm 大画幅电影质感，无文字水印。",
        ratio: "21:9",
        resolution: '2K',
        userRefs: [],
        agentRefIds: ["lens-anamorphic", "light-blue-hour", "tone-duotone-split"],
      },
      {
        id: "wf-hr-16-trio-silver-sepia",
        mode: 'generate',
        span: 4,
        modelId: "doubao-seedance-2-0-260128",
        modelDisplay: "Seedance 2.0",
        image: "/homepage-assets/images/hr-16-trio-silver-sepia_poster.jpg",
        videoSrc: "/homepage-assets/videos/hr-16-trio-silver-sepia.mp4",
        scrubFrames: [
          { url: "/homepage-assets/refs/hr-16-trio-silver-sepia_ref1.jpg", tag: "参考 1" },
          { url: "/homepage-assets/refs/hr-16-trio-silver-sepia_ref2.jpg", tag: "参考 2" },
          { url: "/homepage-assets/images/hr-16-trio-silver-sepia_poster.jpg", tag: "成片", isFinal: true },
        ],
        prompt: "16:9 顶级先锋时装杂志群像大片，低饱和暖银青灰影调叠加克莱因深蓝视觉锚点。空间参考图片 2 带微妙暖银青灰渐变光晕的雕塑感无缝影棚；三位多元族裔（东亚、非洲、欧美）女模特身着图片 1 剪裁极度挺括的象牙白重磅真丝大廓形长袖衬衫、深炭黑高腰西裤与饱和克莱因深蓝色哑光羊皮长手套，手持复古奶油拨盘电话机与深钴蓝螺旋电话线，默契完成对称排布、手势接力、拉紧电话线滑步落座以及三人贴面特写定格凝视镜头。影棚顶光柔和干净，时装轮廓犀利高级，无闪烁、无穿模、无文字水印。",
        ratio: "16:9",
        resolution: "720P",
        durationSec: 15,
        audioOn: true,
        userRefs: [
          { id: "hr-16-trio-silver-sepia-r1", url: "/homepage-assets/refs/hr-16-trio-silver-sepia_ref1.jpg", kind: 'image', name: "图片 1 · 象牙真丝衬衫与蓝手套" },
          { id: "hr-16-trio-silver-sepia-r2", url: "/homepage-assets/refs/hr-16-trio-silver-sepia_ref2.jpg", kind: 'image', name: "图片 2 · 极简暖银灰影棚" },
        ],
        agentRefIds: ["tone-silver-bw", "light-butterfly", "lens-35"],
      },
      {
        id: "wf-px-23-cn-sofa-editorial",
        mode: 'generate',
        span: 4,
        modelId: "MiniMax-H3",
        modelDisplay: "MiniMax H3",
        image: "/homepage-assets/images/px-23-cn-sofa-editorial_poster.jpg",
        videoSrc: "/homepage-assets/videos/px-23-cn-sofa-editorial.mp4",
        scrubFrames: [
          { url: "/homepage-assets/refs/px-23-cn-sofa-editorial_ref1.jpg", tag: "参考 1" },
          { url: "/homepage-assets/refs/px-23-cn-sofa-editorial_ref2.jpg", tag: "参考 2" },
          { url: "/homepage-assets/images/px-23-cn-sofa-editorial_poster.jpg", tag: "成片", isFinal: true },
        ],
        prompt: "16:9 当代东亚文艺室内时装短片，35mm 胶片温润高级自然窗光。空间参考图片 2 的复古客厅：深翡翠绿古典植物纹手工地毯上摆放披着素雅碎花棉麻巾的深胡桃木布艺沙发，暖灰泥墙面沐浴柔和午后窗光；利落黑短发的东亚女性身穿图片 1 玉白色提花暗纹真丝混纺无袖中长连衣裙，先轻抚沙发碎花布静坐沉思，镜头缓推侧颜与裙摆垂坠质感，随即她走向门口轻开木门，俯身温柔迎接一只探头张望的毛绒小狗。叙事松弛治愈，面料与地毯纹理极其考究，无闪烁、无穿模、无文字水印。",
        ratio: "16:9",
        resolution: "720P",
        durationSec: 15,
        audioOn: true,
        userRefs: [
          { id: "px-23-cn-sofa-editorial-r1", url: "/homepage-assets/refs/px-23-cn-sofa-editorial_ref1.jpg", kind: 'image', name: "图片 1 · 玉白暗纹针织裙" },
          { id: "px-23-cn-sofa-editorial-r2", url: "/homepage-assets/refs/px-23-cn-sofa-editorial_ref2.jpg", kind: 'image', name: "图片 2 · 翡翠花毯复古客厅" },
        ],
        agentRefIds: ["cam-slow-push", "light-window-soft", "medium-35mm-jp"],
      },
      {
        id: "wf-img-17-venice-terracotta-canal",
        mode: 'generate',
        span: 4,
        modelId: "flux-kontext-pro",
        modelDisplay: "FLUX Kontext Pro",
        image: "/homepage-assets/images/img-17-venice-terracotta-canal.jpg",
        prompt: "16:9 极度安静诗意的黎明威尼斯运河电影空镜：薄薄晨雾贴着如翡翠墨绿镜面般平静的水道流动，一艘孤单优雅的黑色贡多拉静泊在斑驳的暖赤陶红与褪色杏黄色文艺复兴老墙木桩旁，远方粉蓝色晨空刚刚透出第一缕温润金光，70mm 大画幅胶片柔和克制高级，无游客无文字水印。",
        ratio: "16:9",
        resolution: '2K',
        userRefs: [],
        agentRefIds: ["light-golden-hour", "medium-kodak5219", "tone-pastel"],
      },
      {
        id: "wf-img-19-ceramic-wabi-vessels",
        mode: 'generate',
        span: 4,
        modelId: "doubao-seedream-5-5-261028",
        modelDisplay: "Seedream 5.5",
        image: "/homepage-assets/images/img-19-ceramic-wabi-vessels.jpg",
        prompt: "4:3 极简当代器物静物摄影：三只形态各异、手工拉坯肌理与自然柴烧灰釉变化的哑光粗陶花瓶错落排布在浅米色石材长台上，最高的细颈陶瓶中斜插一枝线条简洁的深褐干枝与两朵浅白小花苞，暖白素净灰泥墙面背景上投下柔和的自然斜光影，画面高级克制，无文字水印。",
        ratio: "4:3",
        resolution: '2K',
        userRefs: [],
        agentRefIds: ["light-window-soft", "lens-50", "tone-morandi-muted"],
      },
      {
        id: "wf-px-27-float-windows-11",
        mode: 'generate',
        span: 4,
        modelId: "doubao-seedance-2-5-260628",
        modelDisplay: "Seedance 2.5",
        image: "/homepage-assets/images/px-27-float-windows-11_poster.jpg",
        videoSrc: "/homepage-assets/videos/px-27-float-windows-11.mp4",
        scrubFrames: [
          { url: "/homepage-assets/refs/px-27-float-windows-11_ref1.jpg", tag: "参考 1" },
          { url: "/homepage-assets/refs/px-27-float-windows-11_ref2.jpg", tag: "参考 2" },
          { url: "/homepage-assets/images/px-27-float-windows-11_poster.jpg", tag: "成片", isFinal: true },
        ],
        prompt: "1:1 正方形超现实极简创意商业短片，纯净暖象牙白无影棚与通透广告光影。空间参考图片 2 的极致纯净暖象牙白无缝弧形无影棚，柔和顶部漫射光在地面投出轻盈半透明窗影；多扇图片 1 制作精良的浅橡木实木窗框透明玻璃窗无依托地悬浮在半空中，高跷清洁工手持铝制刮水刷轻盈滑过洁净泡沫玻璃，镜头拉远展现一众色彩明快的高跷清洁团队整齐悬立于浮空窗阵之间。画质洁净锐利，幽默与极简高级感兼具，无杂点、无文字乱码与水印。",
        ratio: "1:1",
        resolution: "720P",
        durationSec: 10,
        audioOn: true,
        userRefs: [
          { id: "px-27-float-windows-11-r1", url: "/homepage-assets/refs/px-27-float-windows-11_ref1.jpg", kind: 'image', name: "图片 1 · 悬浮橡木透明玻璃窗" },
          { id: "px-27-float-windows-11-r2", url: "/homepage-assets/refs/px-27-float-windows-11_ref2.jpg", kind: 'image', name: "图片 2 · 纯净暖白无影棚" },
        ],
        agentRefIds: ["light-high-key", "cam-static", "tone-pastel"],
      },
    ],
  },
]
