export interface InspirationCardDef {
  id: string
  title: string
  url: string
  styleTag: string
  themes: string[]
  palette: string
  promptHint: string
}

/**
 * 本地零积分灵感参考图库（全部指向 frontend/public 下真实存在的静态素材，零后端搜索、零积分、零延迟）
 */
export const LOCAL_INSPIRATION_CATALOG: InspirationCardDef[] = [
  {
    id: 'insp_house_base',
    title: '极简建筑立面',
    url: '/home-showcase/p1-house-base.jpg',
    styleTag: '极简几何',
    themes: ['建筑', '构图', '极简', '房子', '电影', '明亮', '现代'],
    palette: '米白·浅灰·晴日侧光',
    promptHint: '极简现代建筑立面，完全正面平视对称构图，哑光浅米白灰泥墙面与单一方窗，柔和侧光。',
  },
  {
    id: 'insp_style_crimson',
    title: '猩红对称大厅',
    url: '/home-showcase/p1-style-crimson.jpg',
    styleTag: '韦斯·安德森',
    themes: ['复古', '红墙', '韦斯安德森', '电影', '对称', '撞色', '暖色', '风格'],
    palette: '猩红·薄荷绿·奶油黄',
    promptHint: '韦斯·安德森电影剧照，高饱和哑光猩红灰泥墙面，锋利午后斜向硬阴影，复古薄荷绿撞色点缀。',
  },
  {
    id: 'insp_hopper_night',
    title: '霍珀午夜咖啡馆',
    url: '/home-showcase/p1-hopper-night.jpg',
    styleTag: '油画夜色',
    themes: ['夜景', '电影', '咖啡馆', '孤独', '冷暖对比', '复古', '油画', '情绪'],
    palette: '深青蓝·琥珀暖黄·砖红',
    promptHint: '爱德华·霍珀美学夜间街角咖啡馆，温暖琥珀室内灯溢出湿润冷蓝街道，强冷暖明暗对比。',
  },
  {
    id: 'insp_cel_anime',
    title: '90s赛璐璐黄昏',
    url: '/home-showcase/p1-cel-anime.jpg',
    styleTag: '手绘动画',
    themes: ['动画', '二次元', '日系', '黄昏', '怀旧', '云层', '街头', '暖色'],
    palette: '薰衣草紫·蜜桃粉·柔光',
    promptHint: '90年代日本剧场版手绘赛璐璐动画背景，黄昏高架桥与电线剪影，柔光光晕与粉紫积雨云。',
  },
  {
    id: 'insp_fanho_bw',
    title: '何藩石阶光影',
    url: '/home-showcase/p1-fanho-bw.jpg',
    styleTag: '黑白光影',
    themes: ['黑白', '光影', '香港', '摄影', '复古', '电影', '丁达尔', '剪影'],
    palette: '纯黑·银白高光·胶片颗粒',
    promptHint: '何藩1950年代香港黑白摄影，陡峭石阶巷道射入锐利斜向丁达尔光束，极强黑白几何反差。',
  },
  {
    id: 'insp_hockney_pool',
    title: '霍克尼泳池波普',
    url: '/home-showcase/p1-hockney-pool.jpg',
    styleTag: '波普平涂',
    themes: ['波普', '泳池', '建筑', '明亮', '蓝色', '夏日', '清爽', '撞色'],
    palette: '松石蓝·淡粉·钴蓝晴空',
    promptHint: '大卫·霍克尼加州波普美学，松石蓝几何泳池与粉白现代主义平顶建筑，明快平涂大色块。',
  },
  {
    id: 'insp_dechirico_arcade',
    title: '基里科形而上拱廊',
    url: '/home-showcase/p1-dechirico-arcade.jpg',
    styleTag: '超现实',
    themes: ['超现实', '建筑', '黄昏', '拱廊', '光影', '电影', '神秘', '长阴影'],
    palette: '暖赭石·青铜绿·深黑长影',
    promptHint: '乔治·德·基里科形而上广场，重复半圆古典拱廊延伸透视，极低角度夕阳拉出锋利暗黑长阴影。',
  },
  {
    id: 'insp_saulleiter_rain',
    title: '索尔莱特雨窗',
    url: '/home-showcase/p1-saulleiter-rain.jpg',
    styleTag: '胶片散焦',
    themes: ['雨夜', '街头', '复古', '胶片', '情绪', '电影', '暖红', '散焦'],
    palette: '冷灰雾气·朱红雨伞·暖黄',
    promptHint: '索尔·莱特1950年代柯达克罗姆雨窗街拍，水珠玻璃与深色窗框虚化前景，雾后朱红雨伞点缀。',
  },
  {
    id: 'insp_car_street',
    title: '复古奶油白轿车街拍',
    url: '/home-showcase/p1-car-street.jpg',
    styleTag: '南欧复古',
    themes: ['车', '道具', '复古', '街头', '电影', '阳光', '交通工具'],
    palette: '奶油白·浅蓝灰·暖阳光',
    promptHint: '1970年代南欧老城石板街阳光胶片，复古双门奶油白小轿车90度纯侧面完整露出。',
  },
  {
    id: 'insp_car_cutout',
    title: '白底复古车资产',
    url: '/home-showcase/p1-car-cutout.jpg',
    styleTag: '资产抠图',
    themes: ['车', '道具', '资产', '白底', '设定'],
    palette: '奶油白·镀铬银·纯白底',
    promptHint: '复古奶油白欧式双门小轿车纯正侧面独立资产抠图，纯白无缝影棚背景，微弱接地影。',
  },
  {
    id: 'insp_man_mint',
    title: '薄荷绿西装男三视图',
    url: '/home-showcase/p1-man-mint.jpg',
    styleTag: '角色三视图',
    themes: ['角色', '人物', '西装', '薄荷绿', '三视图', '设定', '复古', '韦斯安德森'],
    palette: '薄荷绿·米白·黑领带',
    promptHint: '角色设定标准三视图，清瘦男性穿复古薄荷绿精纺羊毛西装与黑框眼镜，正面/侧面/背面等距并排。',
  },
  {
    id: 'insp_crimson_final',
    title: '红墙方窗与复古车',
    url: '/home-showcase/p1-crimson-final.jpg',
    styleTag: '合成剧照',
    themes: ['电影', '合成', '韦斯安德森', '红墙', '角色', '车', '建筑', '撞色'],
    palette: '猩红·奶油白·薄荷绿',
    promptHint: '正面平视猩红建筑墙面与斜切硬阴影，方窗内薄荷绿西装男直立，墙根横停复古奶油白小轿车。',
  },
  {
    id: 'insp_swatch_mint',
    title: '薄荷绿精纺色卡',
    url: '/home-showcase/p1-swatch-mint.jpg',
    styleTag: '材质色卡',
    themes: ['色卡', '面料', '材质', '绿色', '薄荷绿', '设定'],
    palette: '低饱和薄荷绿·哑光羊毛',
    promptHint: '垂直俯拍复古低饱和薄荷绿精纺羊毛面料微距纹理，柔和影棚漫射光。',
  },
  {
    id: 'insp_swatch_emerald',
    title: '祖母绿丝绒色卡',
    url: '/home-showcase/p1-swatch-emerald.jpg',
    styleTag: '材质色卡',
    themes: ['色卡', '面料', '材质', '绿色', '丝绒', '奢华'],
    palette: '浓郁祖母绿·丝绒光泽',
    promptHint: '垂直俯拍祖母绿色高级丝绒织物微距质感，细腻光泽与深邃层次。',
  },
  {
    id: 'insp_swatch_forest',
    title: '墨绿粗花呢色卡',
    url: '/home-showcase/p1-swatch-forest.jpg',
    styleTag: '材质色卡',
    themes: ['色卡', '面料', '材质', '绿色', '复古', '秋冬'],
    palette: '深墨绿·羊毛斜纹',
    promptHint: '垂直俯拍深墨绿色粗花呢定制面料微距编织肌理。',
  },
  {
    id: 'insp_swatch_olive',
    title: '橄榄绿灯芯绒色卡',
    url: '/home-showcase/p1-swatch-olive.jpg',
    styleTag: '材质色卡',
    themes: ['色卡', '面料', '材质', '绿色', '灯芯绒', '复古'],
    palette: '复古橄榄绿·细条绒纹',
    promptHint: '垂直俯拍橄榄绿细条灯芯绒面料微距肌理，温暖哑光复古质感。',
  },
  {
    id: 'insp_p2_diner',
    title: '复古美式餐馆外景',
    url: '/home-showcase/p2-diner-ext.jpg',
    styleTag: '叙事分镜',
    themes: ['分镜', '餐馆', '外景', '电影', '悬疑', '复古', '场景'],
    palette: '复古红霓虹·夜蓝·暖黄窗',
    promptHint: '复古美式公路餐馆夜间外景建立镜头，霓虹招牌微亮，悬疑叙事氛围。',
  },
  {
    id: 'insp_p2_waitress',
    title: '餐馆女招待特写',
    url: '/home-showcase/p2-diner-waitress.jpg',
    styleTag: '叙事分镜',
    themes: ['分镜', '人物', '角色', '餐馆', '电影', '室内'],
    palette: '暖钨丝·柔和阴影',
    promptHint: '美式餐馆室内人物中景分镜，暖色钨丝顶光与柔和景深。',
  },
  {
    id: 'insp_p2_booth',
    title: '卡座与手提箱',
    url: '/home-showcase/p2-booth-briefcase.jpg',
    styleTag: '悬疑剧照',
    themes: ['分镜', '悬疑', '道具', '手提箱', '电影', '室内'],
    palette: '暖棕·深阴影·金色高光',
    promptHint: '餐馆皮质卡座桌面神秘手提箱镜头，低角度制造悬疑张力。',
  },
  {
    id: 'insp_p2_glow',
    title: '发光手提箱',
    url: '/home-showcase/p2-briefcase-glow.jpg',
    styleTag: '戏剧光效',
    themes: ['光影', '悬疑', '道具', '金光', '电影', '戏剧'],
    palette: '金色强光·暗调面部轮廓',
    promptHint: '打开的手提箱发出浓烈金色光芒映亮人物面部，戏剧化逆光特写。',
  },
  {
    id: 'insp_p2_suitmen',
    title: '西装特工警觉镜头',
    url: '/home-showcase/p2-suitmen-alert.jpg',
    styleTag: '动作分镜',
    themes: ['人物', '角色', '动作', '悬疑', '电影', '分镜', '西装'],
    palette: '冷灰·黑色西装·高对比',
    promptHint: '两名黑色西装人物突然警觉转身的电影中景镜头，高反差光影。',
  },
  {
    id: 'insp_p2_girl',
    title: '高马尾少女三视图',
    url: '/home-showcase/p2-szgirl-3view.jpg',
    styleTag: '角色三视图',
    themes: ['角色', '人物', '少女', '三视图', '设定', '校服', '动作'],
    palette: '藏蓝·白色·干净影棚灰',
    promptHint: '亚洲高马尾少女角色设定三视图，清爽均匀影棚光线，正面/侧面/背面一致。',
  },
  {
    id: 'insp_craft_obsidian',
    title: '黑曜石金属丝绸质感',
    url: '/craft-assets/obsidian-metallic-silk.jpg',
    styleTag: '先锋材质',
    themes: ['暗黑', '质感', '金属', '丝绸', '抽象', '光影', '高端', '科技'],
    palette: '曜石黑·冷银高光',
    promptHint: '黑曜石金属丝绸流体质感微距摄影，极简高级暗调光影起伏。',
  },
  {
    id: 'insp_craft_wabi',
    title: '侘寂光影建筑空间',
    url: '/craft-assets/wabi-architecture-light.jpg',
    styleTag: '侘寂美学',
    themes: ['侘寂', '建筑', '极简', '光影', '高级', '空间', '治愈', '静谧'],
    palette: '暖砂石·灰泥·柔光斑驳',
    promptHint: '侘寂风格清水灰泥建筑室内空间，柔和自然光斑驳投射在极简曲面墙体。',
  },
]

export function pickInspirationCards(opts: {
  theme?: string
  count: number
  excludeIds?: string[]
}): InspirationCardDef[] {
  const count = Math.max(1, Math.min(8, Math.round(opts.count || 4)))
  const exclude = new Set(opts.excludeIds || [])
  const rawTheme = (opts.theme || '').trim().toLowerCase()
  const tokens = rawTheme
    ? rawTheme.split(/[\s,，、/]+/).filter((x) => x.length > 0)
    : []

  const scored = LOCAL_INSPIRATION_CATALOG.map((card, idx) => {
    let score = 0
    if (tokens.length > 0) {
      const hay = `${card.title} ${card.styleTag} ${card.themes.join(' ')} ${card.palette} ${card.promptHint}`.toLowerCase()
      for (const tk of tokens) {
        if (card.themes.some((t) => t.toLowerCase().includes(tk) || tk.includes(t.toLowerCase()))) score += 5
        else if (hay.includes(tk)) score += 2
      }
    }
    return { card, score, idx }
  })

  // 优先从未展示过的卡片里选，若不足再回环复用
  const fresh = scored.filter((x) => !exclude.has(x.card.id))
  const seen = scored.filter((x) => exclude.has(x.card.id))

  const sortBucket = (bucket: typeof scored) =>
    [...bucket].sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score
      // 同分时保持稳定且有一定多样性（避免连续 4 张全是色卡）
      const aSwatch = a.card.styleTag === '材质色卡' ? 1 : 0
      const bSwatch = b.card.styleTag === '材质色卡' ? 1 : 0
      if (aSwatch !== bSwatch && tokens.length === 0) return aSwatch - bSwatch
      return a.idx - b.idx
    })

  const orderedFresh = sortBucket(fresh)
  const orderedSeen = sortBucket(seen)

  const picked: InspirationCardDef[] = []
  const usedStyles = new Map<string, number>()

  const takeFrom = (bucket: typeof scored, allowDupStyle: boolean) => {
    for (const item of bucket) {
      if (picked.length >= count) break
      if (picked.some((p) => p.id === item.card.id)) continue
      const sc = usedStyles.get(item.card.styleTag) || 0
      if (!allowDupStyle && tokens.length === 0 && sc >= 1) continue
      picked.push(item.card)
      usedStyles.set(item.card.styleTag, sc + 1)
    }
  }

  takeFrom(orderedFresh, false)
  takeFrom(orderedFresh, true)
  takeFrom(orderedSeen, true)

  return picked
}
