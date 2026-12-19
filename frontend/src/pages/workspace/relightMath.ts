/**
 * 重打光（image.process:relight）3D 球面光源数学引擎与预设契约。
 *
 * 坐标系约定（右手系，与 CSS perspective + rotateX(-camPitch) rotateY(-camYaw) 1:1 严格对齐）：
 * - 原点在中央浮空图片卡片中心；
 * - +X 向右，+Y 向上，+Z 朝向观察者（正面 Front）。
 * - 球面角定义：
 *   - azimuth ∈ [-180°, +180°]：0° 正面 (+Z)，+90° 右侧 (+X)，-90° 左侧 (-X)，±180° 背面 (-Z)
 *   - elevation ∈ [-90°, +90°]：0° 平视，+90° 正顶 (+Y)，-90° 正底 (-Y)
 */

export interface RelightLight {
  id: string
  name: string
  color: string // #RRGGBB
  azimuth: number // -180 ~ 180
  elevation: number // -90 ~ 90
  brightness: number // 0 ~ 100
  diffusion: number // 0 ~ 100
}

export interface Vec3 {
  x: number
  y: number
  z: number
}

export interface ProjectedPoint {
  /** 相对舞台中心的像素坐标（+x 向右，+y 向下） */
  x: number
  y: number
  /** 相机空间深度（越大越靠近观察者） */
  z: number
  /** 透视缩放系数 */
  scale: number
}

export type RelightDirId = 'front' | 'left' | 'right' | 'top' | 'back' | 'bottom'

export const RELIGHT_MAX_LIGHTS = 4

export const RELIGHT_DIR_PRESETS: Array<{
  id: RelightDirId
  label: string
  azimuth: number
  elevation: number
}> = [
  { id: 'front', label: '正面', azimuth: 0, elevation: 0 },
  { id: 'left', label: '左侧', azimuth: -90, elevation: 0 },
  { id: 'right', label: '右侧', azimuth: 90, elevation: 0 },
  { id: 'top', label: '顶光', azimuth: 0, elevation: 80 },
  { id: 'back', label: '背光', azimuth: 180, elevation: 10 },
  { id: 'bottom', label: '底光', azimuth: 0, elevation: -75 },
]

export const RELIGHT_COLOR_SWATCHES: Array<{ hex: string; label: string }> = [
  { hex: '#BFE2FF', label: '冰蓝' },
  { hex: '#FFE4C4', label: '暖米' },
  { hex: '#FFFFFF', label: '纯白' },
  { hex: '#FFD08A', label: '琥珀' },
  { hex: '#FF9EC7', label: '霓虹粉' },
  { hex: '#7AF0E0', label: '青光' },
  { hex: '#C6A8FF', label: '暮紫' },
  { hex: '#FF7A59', label: '落日橙' },
]

/** 默认双光源配置（对齐参考图与视频：左前冷蓝主光 + 右侧暖米轮廓补光） */
export const DEFAULT_RELIGHT_LIGHTS: RelightLight[] = [
  {
    id: 'light_1',
    name: '光源 1',
    color: '#BFE2FF',
    azimuth: -65,
    elevation: 20,
    brightness: 55,
    diffusion: 80,
  },
  {
    id: 'light_2',
    name: '光源 2',
    color: '#FFE4C4',
    azimuth: 78,
    elevation: 18,
    brightness: 62,
    diffusion: 72,
  },
]

const DEG2RAD = Math.PI / 180
const RAD2DEG = 180 / Math.PI

export function clampNum(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min
  return Math.max(min, Math.min(max, v))
}

/** 将方位角归一化至 (-180, 180] */
export function wrapAzimuth(deg: number): number {
  let a = ((deg + 180) % 360 + 360) % 360 - 180
  if (a === -180 && deg > 0) a = 180
  return Math.round(a)
}

/** 计算两个角度之间沿最短路径的有符号差值（用于预设切换平滑插值） */
export function shortestAngleDelta(fromDeg: number, toDeg: number): number {
  return ((toDeg - fromDeg + 540) % 360) - 180
}

/** 校验并规范化 6 位十六进制颜色 */
export function normalizeHex(raw: string | undefined, fallback = '#BFE2FF'): string {
  if (!raw) return fallback
  const s = raw.trim().replace(/^#/, '')
  if (/^[0-9a-fA-F]{3}$/.test(s)) {
    return `#${s[0]}${s[0]}${s[1]}${s[1]}${s[2]}${s[2]}`.toUpperCase()
  }
  if (/^[0-9a-fA-F]{6}$/.test(s)) {
    return `#${s.toUpperCase()}`
  }
  return fallback
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = normalizeHex(hex).slice(1)
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  }
}

export function rgbaStr(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex)
  return `rgba(${r}, ${g}, ${b}, ${clampNum(alpha, 0, 1).toFixed(3)})`
}

/** 解析光源列表（兼容历史 2D x/y/intensity 节点数据） */
export function parseRelightLights(raw: unknown): RelightLight[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return DEFAULT_RELIGHT_LIGHTS.map((l) => ({ ...l }))
  }
  return raw.slice(0, RELIGHT_MAX_LIGHTS).map((item, idx) => {
    const o = (item || {}) as Record<string, unknown>
    const hasSpherical = typeof o.azimuth === 'number' || typeof o.elevation === 'number'
    const az = hasSpherical
      ? wrapAzimuth(Number(o.azimuth ?? 0))
      : wrapAzimuth(Math.round(((Number(o.x ?? 50) - 50) / 50) * 100))
    const el = hasSpherical
      ? Math.round(clampNum(Number(o.elevation ?? 0), -90, 90))
      : Math.round(clampNum(((50 - Number(o.y ?? 50)) / 50) * 65, -90, 90))
    const bri = Math.round(
      clampNum(Number(o.brightness ?? o.intensity ?? 60), 0, 100),
    )
    const diff = Math.round(clampNum(Number(o.diffusion ?? 72), 0, 100))
    return {
      id: typeof o.id === 'string' && o.id ? o.id : `light_${idx + 1}`,
      name: typeof o.name === 'string' && o.name ? o.name : `光源 ${idx + 1}`,
      color: normalizeHex(typeof o.color === 'string' ? o.color : undefined, idx % 2 === 0 ? '#BFE2FF' : '#FFE4C4'),
      azimuth: az,
      elevation: el,
      brightness: bri,
      diffusion: diff,
    }
  })
}

/** 创建新添加光源（自动选不同色温和空位角度） */
export function createNextLight(existing: RelightLight[]): RelightLight {
  const palette = ['#FFFFFF', '#FF9EC7', '#7AF0E0', '#FFD08A', '#BFE2FF']
  const angles = [
    { az: 14, el: -36 },
    { az: 160, el: 22 },
    { az: -140, el: -18 },
    { az: -35, el: 48 },
  ]
  const nextNum = existing.reduce((mx, l) => {
    const m = l.name.match(/(\d+)/)
    return Math.max(mx, m ? Number(m[1]) : 0)
  }, existing.length) + 1
  const usedColors = new Set(existing.map((l) => l.color.toUpperCase()))
  const pickColor = palette.find((c) => !usedColors.has(c)) || palette[existing.length % palette.length]
  const pickAngle = angles[(existing.length) % angles.length]
  return {
    id: `light_${Date.now().toString(36)}_${nextNum}`,
    name: `光源 ${nextNum}`,
    color: pickColor,
    azimuth: pickAngle.az,
    elevation: pickAngle.el,
    brightness: 55,
    diffusion: 65,
  }
}

/** 判断某光源是否大致命中某个快捷方向预设（容差 ±8°） */
export function matchRelightDirPreset(light: RelightLight): RelightDirId | null {
  for (const preset of RELIGHT_DIR_PRESETS) {
    const daz = Math.abs(shortestAngleDelta(light.azimuth, preset.azimuth))
    const del = Math.abs(light.elevation - preset.elevation)
    if (daz <= 8 && del <= 8) return preset.id
  }
  return null
}

/** 球面角 → 单位方向向量（+X 右，+Y 上，+Z 正面朝观察者） */
export function lightDirFromAngles(azimuthDeg: number, elevationDeg: number): Vec3 {
  const az = azimuthDeg * DEG2RAD
  const el = elevationDeg * DEG2RAD
  const cosEl = Math.cos(el)
  return {
    x: cosEl * Math.sin(az),
    y: Math.sin(el),
    z: cosEl * Math.cos(az),
  }
}

/** 单位方向向量 → 球面角 */
export function anglesFromLightDir(v: Vec3): { azimuth: number; elevation: number } {
  const len = Math.hypot(v.x, v.y, v.z) || 1
  const nx = v.x / len
  const ny = clampNum(v.y / len, -1, 1)
  const nz = v.z / len
  return {
    azimuth: wrapAzimuth(Math.atan2(nx, nz) * RAD2DEG),
    elevation: Math.round(clampNum(Math.asin(ny) * RAD2DEG, -90, 90)),
  }
}

/**
 * 将世界坐标点按相机轨道角 (camYaw, camPitch) 变换到相机空间，再做透视投影。
 * 与 CSS `perspective(${fov}px) rotateX(${-camPitch}deg) rotateY(${-camYaw}deg)` 严格对齐。
 */
export function project3D(
  p: Vec3,
  camYawDeg: number,
  camPitchDeg: number,
  fov: number,
): ProjectedPoint {
  const cy = Math.cos(camYawDeg * DEG2RAD)
  const sy = Math.sin(camYawDeg * DEG2RAD)
  const cp = Math.cos(camPitchDeg * DEG2RAD)
  const sp = Math.sin(camPitchDeg * DEG2RAD)

  // 绕 Y 轴旋转 -camYaw
  const x1 = p.x * cy - p.z * sy
  const z1 = p.x * sy + p.z * cy
  const y1 = p.y

  // 绕 X 轴旋转（使 camPitch > 0 时上方靠近相机、正前方下移）
  const y2 = y1 * cp - z1 * sp
  const z2 = y1 * sp + z1 * cp

  const denom = Math.max(80, fov - z2)
  const scale = fov / denom
  return {
    x: x1 * scale,
    y: -y2 * scale, // 世界 +Y 向上 → 屏幕 +y 向下
    z: z2,
    scale,
  }
}

/** 生成 3D 球面点阵穹顶（纬经均匀分布，呈现参考视频中弧形空间透视网格感） */
export function buildDomeDots(radius: number): Vec3[] {
  const dots: Vec3[] = []
  const latSteps = 17
  for (let i = 1; i < latSteps; i++) {
    const phi = (i / latSteps) * Math.PI // 0..π
    const sinP = Math.sin(phi)
    const cosP = Math.cos(phi)
    const ringCount = Math.max(12, Math.round(42 * sinP))
    for (let j = 0; j < ringCount; j++) {
      const theta = (j / ringCount) * Math.PI * 2
      // 保留主要分布在后半球与两侧的穹顶星阵（剔除极贴脸的正前点）
      const z = radius * sinP * Math.cos(theta)
      if (z > radius * 0.44) continue
      dots.push({
        x: radius * sinP * Math.sin(theta),
        y: radius * cosP,
        z,
      })
    }
  }
  return dots
}
