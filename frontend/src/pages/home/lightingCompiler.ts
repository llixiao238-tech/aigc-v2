import type {
  AgentRefPreset,
  CustomLightingPrompt,
  LightingAnchorSpec,
  LightingParams,
} from './homeData'

export const DEFAULT_LIGHTING_PARAMS: LightingParams = {
  azimuth: 45,
  elevation: 40,
  hardness: 70,
  contrast: 75,
}

export function clampLightingParams(p: LightingParams): LightingParams {
  let az = Math.round(p.azimuth)
  while (az > 180) az -= 360
  while (az < -180) az += 360
  const el = Math.round(Math.max(-60, Math.min(90, p.elevation)))
  const hard = Math.round(Math.max(0, Math.min(100, p.hardness)))
  const con = Math.round(Math.max(0, Math.min(100, p.contrast)))
  return { azimuth: az, elevation: el, hardness: hard, contrast: con }
}

/**
 * 计算当前连续 3D 光照坐标与经典锚点卡片的匹配度（0 ~ 100）
 * - direction 卡片：4 维加权欧氏距离（azimuth 取绝对值，极顶/极底自动弱化方位角权重）
 * - hardness 卡片：光质硬度主导
 * - contrast 卡片：影调光比主导
 */
export function computeLightingMatchScore(
  params: LightingParams,
  anchor: LightingAnchorSpec,
): number {
  const absAz = Math.abs(params.azimuth)
  const targetAz = Math.abs(anchor.azimuth)

  if (anchor.anchorMode === 'hardness') {
    const dHard = Math.abs(params.hardness - anchor.hardness) / 100
    const dCon = Math.abs(params.contrast - anchor.contrast) / 100
    const dist = Math.sqrt(0.84 * dHard * dHard + 0.16 * dCon * dCon)
    return Math.round(Math.max(12, Math.min(100, Math.exp(-dist * dist * 5.2) * 100)))
  }

  if (anchor.anchorMode === 'contrast') {
    const dCon = Math.abs(params.contrast - anchor.contrast) / 100
    const dHard = Math.abs(params.hardness - anchor.hardness) / 100
    const dist = Math.sqrt(0.84 * dCon * dCon + 0.16 * dHard * dHard)
    return Math.round(Math.max(12, Math.min(100, Math.exp(-dist * dist * 5.2) * 100)))
  }

  // 球面极点修正：正顶 (+85°) / 底光 (-50°) 时水平方位角差异在物理上影响大幅收敛
  const avgElRad = (((params.elevation + anchor.elevation) * 0.5) * Math.PI) / 180
  const poleScale = Math.max(0.28, Math.cos(avgElRad))

  const dAz = ((absAz - targetAz) / 180) * poleScale
  const dEl = (params.elevation - anchor.elevation) / 150
  const dHard = (params.hardness - anchor.hardness) / 100
  const dCon = (params.contrast - anchor.contrast) / 100

  const distSq =
    0.46 * dAz * dAz +
    0.30 * dEl * dEl +
    0.11 * dHard * dHard +
    0.13 * dCon * dCon

  const score = Math.exp(-distSq * 6.8) * 100
  return Math.round(Math.max(8, Math.min(100, score)))
}

function describeAzimuthZh(az: number): string {
  const abs = Math.abs(az)
  const side = az < -10 ? '左侧' : az > 10 ? '右侧' : ''
  if (abs <= 12) return '正面轴向'
  if (abs <= 38) return `${side}前斜 ${abs}°`
  if (abs <= 65) return `${side} 45° 侧前`
  if (abs <= 112) return `正${side} ${abs}° 侧切`
  if (abs <= 156) return `${side}后方 ${abs}° 侧逆轮廓`
  return '正后方 180° 强逆光'
}

function describeAzimuthEn(az: number): string {
  const abs = Math.abs(az)
  const side = az < -10 ? 'camera-left' : az > 10 ? 'camera-right' : 'frontal axial'
  if (abs <= 12) return 'frontal on-axis key light'
  if (abs <= 38) return `${side} ${abs}° three-quarter front key light`
  if (abs <= 65) return `${side} ${abs}° classic diagonal key light`
  if (abs <= 112) return `${side} ${abs}° dramatic side split light`
  if (abs <= 156) return `${side} ${abs}° rear-side rim backlight`
  return 'direct 180° rear backlight behind the subject'
}

function describeElevationZh(el: number): string {
  if (el >= 70) return `正顶 ${el}° 垂直下压`
  if (el >= 28) return `高位 ${el}° 俯打`
  if (el >= 8) return `微高 ${el}° 自然倾角`
  if (el >= -12) return '平视水平高度'
  return `低位 ${el}° 自下而上底光`
}

function describeElevationEn(el: number): string {
  if (el >= 70) return `steep overhead ${el}° top-down angle`
  if (el >= 28) return `elevated ${el}° downward angle`
  if (el >= 8) return `slightly raised ${el}° natural angle`
  if (el >= -12) return 'eye-level horizontal plane'
  return `low ${el}° upward under-lighting angle`
}

function describeHardnessZh(h: number): string {
  if (h <= 22) return '大面积柔光漫射，阴影边缘细腻包裹'
  if (h <= 62) return '中性自然光质，软硬过渡兼具立体骨相'
  return '硬光锐影，明暗交界清晰利落'
}

function describeHardnessEn(h: number): string {
  if (h <= 22) return 'ultra-soft diffused wrap lighting with silky gradual shadow falloff'
  if (h <= 62) return 'balanced semi-soft cinematic light with sculpted yet natural shadow edges'
  return 'crisp hard-edged directional light casting sharp, well-defined shadows'
}

function describeContrastZh(c: number): string {
  if (c <= 28) return '高调明亮影调，暗部通透低光比'
  if (c <= 60) return '均衡电影影调，层次克制自然'
  if (c <= 84) return '低调暗沉高光比，背景与暗面深沉压暗'
  return '极高反差明暗对照（Chiaroscuro），深黑暗部与锐利高光强烈碰撞'
}

function describeContrastEn(c: number): string {
  if (c <= 28) return 'bright high-key exposure with airy lifted shadows and low contrast ratio'
  if (c <= 60) return 'balanced cinematic mid-key contrast with controlled shadow detail'
  if (c <= 84) return 'moody low-key exposure with deep shadowed falloff and high key-to-fill ratio'
  return 'extreme chiaroscuro contrast, pitch-black shadow pockets carved against intense directional highlights'
}

const ARCHETYPE_EN: Record<string, string> = {
  'vs-butterfly-lighting': 'classic Butterfly (Paramount) lighting',
  'vs-loop-lighting': 'classic Loop portrait lighting',
  'vs-rembrandt': 'classic Rembrandt lighting with illuminated cheek triangle',
  'vs-split-lighting': 'dramatic Split lighting bisecting the subject half in shadow',
  'vs-rim-light': 'crisp Rim edge lighting separating the subject from a dark background',
  'vs-backlight': 'luminous Backlight with atmospheric edge halo and subtle lens bloom',
  'ec-silhouette': 'stark high-contrast Silhouette against a bright background',
  'vs-top-light': 'oppressive overhead Top Light casting deep brow and eye-socket shadows',
  'vs-under-light': 'eerie cinematic Under-Lighting illuminating upward from below',
}

const ARCHETYPE_ZH: Record<string, string> = {
  'vs-butterfly-lighting': '经典蝴蝶光塑形',
  'vs-loop-lighting': '经典环形光塑形',
  'vs-rembrandt': '经典伦勃朗三角光塑形',
  'vs-split-lighting': '阴阳分割光半明半暗',
  'vs-rim-light': '侧逆轮廓亮边剥离主体',
  'vs-backlight': '正逆光边缘泛雾光晕',
  'ec-silhouette': '高反差暗黑剪影',
  'vs-top-light': '正顶压光浓重眼窝影',
  'vs-under-light': '悬疑诡谲底光仰打',
}

export function compileLightingPrompt(
  rawParams: LightingParams,
  lightingPresets: AgentRefPreset[],
): CustomLightingPrompt {
  const params = clampLightingParams(rawParams)

  let bestId = 'vs-rembrandt'
  let bestScore = 0
  for (const p of lightingPresets) {
    if (!p.lightingAnchor || p.lightingAnchor.anchorMode !== 'direction') continue
    const score = computeLightingMatchScore(params, p.lightingAnchor)
    if (score > bestScore) {
      bestScore = score
      bestId = p.id
    }
  }

  const archZh = bestScore >= 76 && ARCHETYPE_ZH[bestId] ? `${ARCHETYPE_ZH[bestId]}，` : ''
  const archEn = bestScore >= 76 && ARCHETYPE_EN[bestId] ? `${ARCHETYPE_EN[bestId]}, ` : ''

  const promptZh = `${archZh}主光位于${describeAzimuthZh(params.azimuth)}、${describeElevationZh(params.elevation)}；${describeHardnessZh(params.hardness)}；${describeContrastZh(params.contrast)}。`
  const promptEn = `${archEn}${describeAzimuthEn(params.azimuth)} at ${describeElevationEn(params.elevation)}, ${describeHardnessEn(params.hardness)}, ${describeContrastEn(params.contrast)}.`

  return {
    params,
    nearestPresetId: bestId,
    matchScore: bestScore,
    promptZh,
    promptEn,
  }
}
