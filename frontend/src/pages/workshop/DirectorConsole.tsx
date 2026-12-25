import { useState, useRef, useCallback, useEffect, useLayoutEffect, useMemo, Suspense } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { useParams, useNavigate, useSearchParams } from 'react-router-dom'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { OrbitControls, Grid, useGLTF, PerspectiveCamera, TransformControls } from '@react-three/drei'
import * as THREE from 'three'
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { resolveMediaUrl } from '../../lib/mediaUrl'
import {
  ArrowLeft,
  Camera,
  PersonStanding,
  Box as BoxIcon,
  Square,
  Trash2,
  Download,
  Clapperboard,
  X,
  Grid3x3,
  Maximize2,
  MousePointer2,
  Save,
  Check,
  Loader2,
  Package,
  Sparkles,
  Upload,
  Play,
  Pause,
  Plus,
  Bot,
  ChevronDown,
  ChevronUp,
  Copy,
  Route,
  Activity,
  RotateCw,
  RotateCcw,
  Waves,
  Palette,
} from 'lucide-react'
import { api, uploadFile } from '../../api/client'
import { getFixedViewport, toFixedCoord } from '../workspace/menuPosition'
import DirectorAgentPanel, { type PoseJoints as PreviewJoints, type DirectorAgentChatPayload, type DirectorAgentChatResult } from './DirectorAgentPanel'
import './director-console.css'

// === Types ===

interface PoseJoints {
  bodyHeight: number
  bodyTilt: number
  headY: number
  headX: number
  lShoulderZ: number
  lShoulderX: number
  lElbow: number
  rShoulderZ: number
  rShoulderX: number
  rElbow: number
  lHipX: number
  lKnee: number
  rHipX: number
  rKnee: number
}

// 用户姿态库条目 → 14 关节参数（兼容 JSON 字符串 / 对象，字段安全数值化）
const POSE_KEYS: (keyof PoseJoints)[] = ['bodyHeight', 'bodyTilt', 'headY', 'headX', 'lShoulderZ', 'lShoulderX', 'lElbow', 'rShoulderZ', 'rShoulderX', 'rElbow', 'lHipX', 'lKnee', 'rHipX', 'rKnee']
function parseUserPoseJoints(raw: string | Record<string, number> | null | undefined): PoseJoints | null {
  let obj: any = raw
  if (typeof raw === 'string') {
    try { obj = JSON.parse(raw) } catch { return null }
  }
  if (!obj || typeof obj !== 'object') return null
  const out = {} as PoseJoints
  for (const k of POSE_KEYS) {
    const v = Number(obj[k])
    out[k] = Number.isFinite(v) ? v : 0
  }
  return out
}

// 人物姿态段：统一"动作剪辑"与"静态姿势"——姿势即不随时间变化的动作段
interface AnimSegment {
  id: string
  kind: 'motion' | 'pose'   // motion=Xbot 动作剪辑 / pose=静态定格姿势
  clip?: string             // kind=motion：动作剪辑名
  poseName?: string         // kind=pose：姿势名
  joints?: PoseJoints       // kind=pose：关节参数
  start: number
  duration: number
}

// 道具动作段：旋转 / 浮动的时间窗
interface PropMotionSeg {
  id: string
  kind: 'spin' | 'bob'
  start: number
  duration: number
}

interface CharacterData extends PoseJoints {
  id: string
  position: [number, number, number]
  rotation: number
  scale: number
  color: string
  label: string
  poseName: string
  animSegments?: AnimSegment[]
  animName?: string | null   // 旧版单动作字段，仅用于旧数据迁移
}

interface PropData {
  id: string
  type: 'box' | 'wall'
  position: [number, number, number]
  scale: [number, number, number]
  rotation: number
  color: string
  label: string
  motionSegs?: PropMotionSeg[]
  motion?: 'spin' | 'bob' | null   // 旧版字段，仅用于旧数据迁移
}

interface ModelObjectData {
  id: string
  name: string
  modelUrl: string
  position: [number, number, number]
  rotation: number
  scale: number
  label: string
  color: string   // 元素标识色：同类模型用不同颜色区分（底部色环 + 时间线色点）
}

interface ThreeDModelAsset {
  id: number
  name: string
  fileRef: string
  thumbnailRef: string | null
  tags: string
  contentType: string
}

// === Constants ===

const CHARACTER_COLORS = ['#ef4444', '#3b82f6', '#22c55e', '#f59e0b', '#ec4899', '#06b6d4', '#a855f7']

const DEFAULT_POSE: PoseJoints = {
  bodyHeight: 0, bodyTilt: 0, headY: 0, headX: 0,
  lShoulderZ: 0, lShoulderX: 0, lElbow: 0,
  rShoulderZ: 0, rShoulderX: 0, rElbow: 0,
  lHipX: 0, lKnee: 0, rHipX: 0, rKnee: 0,
}

// T-pose 补偿：Xbot.glb 的绑定姿势是双臂水平张开（T-pose），
// 肩关节外展值需先下放该角度才是自然垂臂站姿。
// 即：外展 0° = 自然垂臂（约偏离身体 12°），90° = 双臂水平，180° = 双臂举直向上
const ARM_REST_DEG = 78

const POSE_PRESETS: { name: string; emoji: string; joints: PoseJoints }[] = [
  { name: '站立', emoji: '🧍', joints: { ...DEFAULT_POSE } },
  { name: '走路', emoji: '🚶', joints: { bodyHeight: 0, bodyTilt: 5, headY: 0, headX: 0, lShoulderZ: 3, lShoulderX: 32, lElbow: 15, rShoulderZ: 3, rShoulderX: -32, rElbow: 15, lHipX: 25, lKnee: 30, rHipX: -25, rKnee: 30 } },
  { name: '跑步', emoji: '🏃', joints: { bodyHeight: -0.05, bodyTilt: 15, headY: 0, headX: -5, lShoulderZ: 5, lShoulderX: 62, lElbow: 90, rShoulderZ: 5, rShoulderX: -62, rElbow: 90, lHipX: 40, lKnee: 60, rHipX: -40, rKnee: 60 } },
  { name: '坐下', emoji: '🪑', joints: { bodyHeight: -0.45, bodyTilt: 0, headY: 0, headX: 0, lShoulderZ: 5, lShoulderX: 18, lElbow: 40, rShoulderZ: 5, rShoulderX: 18, rElbow: 40, lHipX: -80, lKnee: 80, rHipX: -80, rKnee: 80 } },
  { name: '下蹲', emoji: '🦵', joints: { bodyHeight: -0.55, bodyTilt: 10, headY: 0, headX: 10, lShoulderZ: 10, lShoulderX: 35, lElbow: 50, rShoulderZ: 10, rShoulderX: 35, rElbow: 50, lHipX: -60, lKnee: 100, rHipX: -60, rKnee: 100 } },
  { name: '跪姿', emoji: '🧎', joints: { bodyHeight: -0.5, bodyTilt: 5, headY: 0, headX: 5, lShoulderZ: 5, lShoulderX: 12, lElbow: 18, rShoulderZ: 5, rShoulderX: 12, rElbow: 18, lHipX: -30, lKnee: 90, rHipX: -100, rKnee: 120 } },
  { name: '跳跃', emoji: '🤸', joints: { bodyHeight: 0.15, bodyTilt: 0, headY: 0, headX: -10, lShoulderZ: 165, lShoulderX: 8, lElbow: 10, rShoulderZ: 165, rShoulderX: 8, rElbow: 10, lHipX: 20, lKnee: 40, rHipX: 20, rKnee: 40 } },
  { name: '思考', emoji: '🤔', joints: { bodyHeight: 0, bodyTilt: -5, headY: 15, headX: 15, lShoulderZ: 0, lShoulderX: 0, lElbow: 0, rShoulderZ: 6, rShoulderX: 55, rElbow: 138, lHipX: 0, lKnee: 0, rHipX: 0, rKnee: 0 } },
  { name: '挥手', emoji: '👋', joints: { bodyHeight: 0, bodyTilt: 0, headY: -10, headX: 0, lShoulderZ: 0, lShoulderX: 0, lElbow: 0, rShoulderZ: 155, rShoulderX: 8, rElbow: 38, lHipX: 0, lKnee: 0, rHipX: 0, rKnee: 0 } },
  { name: '指向', emoji: '👉', joints: { bodyHeight: 0, bodyTilt: 5, headY: -10, headX: 0, lShoulderZ: 0, lShoulderX: 0, lElbow: 0, rShoulderZ: 4, rShoulderX: 88, rElbow: 6, lHipX: 0, lKnee: 0, rHipX: 0, rKnee: 0 } },
  { name: '抱臂', emoji: '😎', joints: { bodyHeight: 0, bodyTilt: -3, headY: 0, headX: 0, lShoulderZ: 14, lShoulderX: 62, lElbow: 112, rShoulderZ: 14, rShoulderX: 62, rElbow: 112, lHipX: 0, lKnee: 0, rHipX: 0, rKnee: 0 } },
  { name: '举双手', emoji: '🙌', joints: { bodyHeight: 0, bodyTilt: 0, headY: 0, headX: -10, lShoulderZ: 168, lShoulderX: 6, lElbow: 8, rShoulderZ: 168, rShoulderX: 6, rElbow: 8, lHipX: 0, lKnee: 0, rHipX: 0, rKnee: 0 } },
  { name: '前倾', emoji: '🙇', joints: { bodyHeight: 0, bodyTilt: 25, headY: 0, headX: 20, lShoulderZ: 4, lShoulderX: -10, lElbow: 14, rShoulderZ: 4, rShoulderX: -10, rElbow: 14, lHipX: 0, lKnee: 0, rHipX: 0, rKnee: 0 } },
  { name: '后仰', emoji: '🙄', joints: { bodyHeight: 0, bodyTilt: -15, headY: 0, headX: -20, lShoulderZ: 12, lShoulderX: -22, lElbow: 8, rShoulderZ: 12, rShoulderX: -22, rElbow: 8, lHipX: 0, lKnee: 5, rHipX: 0, rKnee: 5 } },
  { name: '侧身', emoji: '💃', joints: { bodyHeight: 0, bodyTilt: 0, headY: -20, headX: 0, lShoulderZ: 8, lShoulderX: 10, lElbow: 12, rShoulderZ: 8, rShoulderX: 10, rElbow: 12, lHipX: 0, lKnee: 0, rHipX: 0, rKnee: 0 } },
  { name: '战斗', emoji: '🥊', joints: { bodyHeight: -0.05, bodyTilt: 5, headY: -5, headX: 0, lShoulderZ: 18, lShoulderX: 60, lElbow: 105, rShoulderZ: 18, rShoulderX: 60, rElbow: 105, lHipX: 20, lKnee: 30, rHipX: -20, rKnee: 30 } },
  { name: '鞠躬', emoji: '🧑‍💼', joints: { bodyHeight: 0, bodyTilt: 40, headY: 0, headX: 25, lShoulderZ: 3, lShoulderX: 4, lElbow: 6, rShoulderZ: 3, rShoulderX: 4, rElbow: 6, lHipX: 0, lKnee: 0, rHipX: 0, rKnee: 0 } },
  { name: '伸展', emoji: '🤗', joints: { bodyHeight: 0, bodyTilt: -5, headY: 0, headX: -10, lShoulderZ: 150, lShoulderX: 14, lElbow: 12, rShoulderZ: 150, rShoulderX: 14, rElbow: 12, lHipX: 0, lKnee: 0, rHipX: 0, rKnee: 0 } },
  { name: '蹲伏', emoji: '🥷', joints: { bodyHeight: -0.4, bodyTilt: 20, headY: 0, headX: 15, lShoulderZ: 22, lShoulderX: 42, lElbow: 85, rShoulderZ: 22, rShoulderX: 42, rElbow: 85, lHipX: -40, lKnee: 80, rHipX: -40, rKnee: 80 } },
  { name: '招手', emoji: '🫳', joints: { bodyHeight: 0, bodyTilt: 0, headY: -15, headX: 0, lShoulderZ: 0, lShoulderX: 0, lElbow: 0, rShoulderZ: 22, rShoulderX: 72, rElbow: 95, lHipX: 0, lKnee: 0, rHipX: 0, rKnee: 0 } },
  { name: '敬礼', emoji: '🫡', joints: { bodyHeight: 0, bodyTilt: 0, headY: 0, headX: 0, lShoulderZ: 0, lShoulderX: 0, lElbow: 0, rShoulderZ: 90, rShoulderX: 0, rElbow: 132, lHipX: 0, lKnee: 0, rHipX: 0, rKnee: 0 } },
  { name: '叉腰', emoji: '😤', joints: { bodyHeight: 0, bodyTilt: -3, headY: 0, headX: 0, lShoulderZ: 42, lShoulderX: 30, lElbow: 90, rShoulderZ: 42, rShoulderX: 30, rElbow: 90, lHipX: 0, lKnee: 0, rHipX: 0, rKnee: 0 } },
  { name: '祈祷', emoji: '🙏', joints: { bodyHeight: 0, bodyTilt: 5, headY: 0, headX: 10, lShoulderZ: 8, lShoulderX: 66, lElbow: 130, rShoulderZ: 8, rShoulderX: 66, rElbow: 130, lHipX: 0, lKnee: 0, rHipX: 0, rKnee: 0 } },
  { name: '摔倒', emoji: '🤕', joints: { bodyHeight: -0.6, bodyTilt: 50, headY: 0, headX: 30, lShoulderZ: 50, lShoulderX: -18, lElbow: 22, rShoulderZ: 50, rShoulderX: -18, rElbow: 22, lHipX: 30, lKnee: 50, rHipX: 30, rKnee: 50 } },
]

// === 运动参考：轨道与播放引擎 ===

type EasingKind = 'linear' | 'easeIn' | 'easeOut' | 'easeInOut'

const EASINGS: { key: EasingKind; label: string }[] = [
  { key: 'linear', label: '线性' },
  { key: 'easeIn', label: '缓入' },
  { key: 'easeOut', label: '缓出' },
  { key: 'easeInOut', label: '缓入缓出' },
]

function applyEase(kind: EasingKind, t: number): number {
  switch (kind) {
    case 'easeIn': return t * t
    case 'easeOut': return 1 - (1 - t) * (1 - t)
    case 'easeInOut': return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2
    default: return t
  }
}

// 相机运镜预设（起点取当前相机状态，自动衔接手动摆好的机位）
interface CamMotionMeta { key: string; label: string; desc: string; defaultDuration: number }

const CAM_MOTIONS: CamMotionMeta[] = [
  { key: 'orbit', label: '环绕', desc: '绕目标旋转 90°', defaultDuration: 6 },
  { key: 'dollyIn', label: '推近', desc: '向目标缓缓推进', defaultDuration: 4 },
  { key: 'dollyOut', label: '拉远', desc: '远离目标拉开', defaultDuration: 4 },
  { key: 'dollyZoom', label: '滑动变焦', desc: '推近+变焦，背景压缩', defaultDuration: 4 },
  { key: 'boomUp', label: '上升', desc: '升高转为俯视', defaultDuration: 4 },
  { key: 'truck', label: '横移', desc: '平行侧向移动', defaultDuration: 4 },
]

interface CameraTrack {
  id: string
  mode: 'preset' | 'manual'
  presetKey?: string
  path?: [number, number][]                 // manual：地面航点
  camHeight?: number                        // manual：绘制时的相机高度
  duration: number
  easing: EasingKind
  start: number
  amount?: number                           // 显性幅度：orbit=角度° · dollyIn/dollyOut/dollyZoom=比例% · boomUp/truck=米 · 沿光轴推拉=米（缺省回落预设默认值）
  direction?: string                        // 预设方向：orbit=ccw/cw · boomUp=up/down · truck=left/right（缺省回落默认值）
  dollyRef?: 'target' | 'axis'              // 推近/拉远路径参考：target=朝向目标点(%) · axis=沿镜头光轴(m)（旧数据回落 target）
  lookTargetId?: string                     // 运动参考点（纯几何）：环绕圆心 / 目标点式推拉的参考（与朝向无关）
}
// 注：镜头朝向完全由摇镜轨道（CameraAngleTrack）控制，运动轨迹不参与任何角度调整

// 摇镜轨道（Pan/Tilt）：独立控制镜头朝向随时间的变化，与位置轨道（运镜）分离
// mode = 'lookAt' 注视预设：时间窗内始终看向目标（目标移动则跟随）
// mode = 'fixed'  固定预设：pan/tilt 世界角度从起点平滑过渡到终点（机位环绕但镜头朝向独立变化）
interface CameraAngleTrack {
  id: string
  start: number
  duration: number
  mode: 'lookAt' | 'fixed'
  targetId?: string                         // lookAt：注视目标元素 id（空 = 场景中心）
  pan: [number, number]                     // fixed：水平角 起→终（°，绕世界 Y 轴，0 = 朝 -Z）
  tilt: [number, number]                    // fixed：俯仰角 起→终（°，正 = 抬头）
  roll: [number, number]                    // 自转角 起→终（°，绕光轴倾斜）
  easing: EasingKind
  label?: string                            // 预设名（左转/上抬…），仅展示用；手动切换模式时清除
}

// 摇镜预设：以"当前机头朝向"为基准，创建时把相对角度烘焙成绝对 pan/tilt 起止角（播放逻辑零改动）
const ANGLE_PRESETS: { key: string; label: string; hint: string; desc: string }[] = [
  { key: 'lookAt',  label: '注视跟随', hint: '盯住目标', desc: '时间窗内镜头始终看向选定目标，目标移动则跟随' },
  { key: 'hold',    label: '定格朝向', hint: '锁定朝向', desc: '锁定创建时的机头朝向，时间窗内不转动' },
  { key: 'panLeft', label: '左转',     hint: '水平 30°', desc: '相对当前朝向向左水平扫过 30°（起止角度可在轨道卡微调）' },
  { key: 'panRight',label: '右转',     hint: '水平 30°', desc: '相对当前朝向向右水平扫过 30°（起止角度可在轨道卡微调）' },
  { key: 'tiltUp',  label: '上抬',     hint: '俯仰 15°', desc: '相对当前俯仰抬头 15°（俯仰限制在 ±85° 内，防翻转）' },
  { key: 'tiltDown',label: '下移',     hint: '俯仰 15°', desc: '相对当前俯仰低头 15°（俯仰限制在 ±85° 内，防翻转）' },
]
const ANGLE_PAN_STEP = 30   // 左转/右转默认扫过角度（°）
const ANGLE_TILT_STEP = 15  // 上抬/下移默认扫过角度（°）

// 航向角归一到 (-180, 180]；俯仰角限幅防相机翻转
const wrapYaw180 = (d: number) => { const x = ((d + 180) % 360 + 360) % 360 - 180; return Math.round(x) }
const clampTilt = (d: number) => Math.max(-85, Math.min(85, Math.round(d)))

// 预设运镜的显性幅度参数（每种运镜含义与范围不同；速度 = 幅度 ÷ 时长）
const PRESET_AMOUNT: Record<string, { label: string; min: number; max: number; step: number; unit: string; def: number; speedUnit: string }> = {
  orbit:     { label: '环绕角度', min: 15,  max: 360, step: 5,   unit: '°', def: 90,  speedUnit: '°/s' },
  dollyIn:   { label: '推进比例', min: 10,  max: 95,  step: 5,   unit: '%', def: 65,  speedUnit: '%/s' },
  dollyOut:  { label: '拉远比例', min: 10,  max: 200, step: 5,   unit: '%', def: 55,  speedUnit: '%/s' },
  dollyZoom: { label: '推进比例', min: 10,  max: 95,  step: 5,   unit: '%', def: 50,  speedUnit: '%/s' },
  boomUp:    { label: '升降高度', min: 0.5,  max: 8,   step: 0.1, unit: 'm', def: 2.5, speedUnit: 'm/s' },
  truck:     { label: '横移距离', min: 0.5,  max: 10,  step: 0.1, unit: 'm', def: 2.8, speedUnit: 'm/s' },
}

// 预设专有方向参数：每类运镜有自己的方向语义（缺省值与旧数据行为一致）
const PRESET_DIRECTIONS: Record<string, { label: string; def: string; options: { value: string; label: string }[] }> = {
  orbit:  { label: '转向', def: 'ccw',  options: [{ value: 'ccw', label: '逆时针' }, { value: 'cw', label: '顺时针' }] },
  boomUp: { label: '方向', def: 'up',   options: [{ value: 'up', label: '上升' }, { value: 'down', label: '下降' }] },
  truck:  { label: '方向', def: 'left', options: [{ value: 'left', label: '左移' }, { value: 'right', label: '右移' }] },
}

// 推近/拉远"沿镜头光轴"模式的幅度配置（单位米，替代目标点模式的 %）
const PRESET_AMOUNT_AXIS: Record<string, { label: string; min: number; max: number; step: number; unit: string; def: number; speedUnit: string }> = {
  dollyIn:  { label: '推进距离', min: 0.5, max: 15, step: 0.1, unit: 'm', def: 3, speedUnit: 'm/s' },
  dollyOut: { label: '拉退距离', min: 0.5, max: 15, step: 0.1, unit: 'm', def: 3, speedUnit: 'm/s' },
}

interface ElementTrack {
  id: string
  targetId: string
  mode: 'line' | 'path'
  path: [number, number][]                  // 首点为元素当前位置
  duration: number
  easing: EasingKind
  start: number                             // 开始时间（时间线偏移）
}

// Xbot.glb 内嵌动作剪辑 → 中文标签
const CLIP_LABELS: Record<string, string> = {
  idle: '待机', walk: '行走', run: '奔跑', agree: '点头',
  headShake: '摇头', sad_pose: '沮丧', sneak_pose: '潜行',
}

interface DrawState {
  kind: 'camera' | 'element'
  targetId?: string
  single?: boolean                          // 单点（直线移动），点一下即完成
  points: [number, number][]
  camHeight?: number
}

// === Helpers ===

// 串行时间线：按数组顺序紧密衔接，start 为派生值（改时长/删块/调顺序后自动重排）
function relinkStarts<T extends { start: number; duration: number }>(tracks: T[]): T[] {
  return tracks.reduce<T[]>((acc, t, i) => {
    acc.push(i === 0 ? { ...t, start: 0 } : { ...t, start: acc[i - 1].start + acc[i - 1].duration })
    return acc
  }, [])
}

// 元素轨道按对象分组串行：同一对象的块紧密衔接，不同对象允许并行
function relinkElementStarts(tracks: ElementTrack[]): ElementTrack[] {
  const lastEnd = new Map<string, number>()
  return tracks.map(t => {
    const s = lastEnd.get(t.targetId) ?? 0
    lastEnd.set(t.targetId, s + t.duration)
    return { ...t, start: s }
  })
}

function focalLengthToFov(fl: number): number {
  return 2 * Math.atan(24 / (2 * fl)) * (180 / Math.PI)
}

let idCounter = 0
function genId() {
  return `obj-${++idCounter}-${Date.now()}`
}

const toRad = (deg: number) => (deg * Math.PI) / 180

// === Bone name mapping (Mixamo / Xbot standard) ===
const BONE_MAP = {
  hips: 'mixamorigHips',
  spine: 'mixamorigSpine',
  spine1: 'mixamorigSpine1',
  spine2: 'mixamorigSpine2',
  neck: 'mixamorigNeck',
  head: 'mixamorigHead',
  lShoulder: 'mixamorigLeftShoulder',
  lUpperArm: 'mixamorigLeftArm',
  lLowerArm: 'mixamorigLeftForeArm',
  lHand: 'mixamorigLeftHand',
  rShoulder: 'mixamorigRightShoulder',
  rUpperArm: 'mixamorigRightArm',
  rLowerArm: 'mixamorigRightForeArm',
  rHand: 'mixamorigRightHand',
  lUpperLeg: 'mixamorigLeftUpLeg',
  lLowerLeg: 'mixamorigLeftLeg',
  lFoot: 'mixamorigLeftFoot',
  rUpperLeg: 'mixamorigRightUpLeg',
  rLowerLeg: 'mixamorigRightLeg',
  rFoot: 'mixamorigRightFoot',
} as const

// Preload the GLB model
const XBOT_MODEL_URL = resolveMediaUrl('/models/Xbot.glb')
useGLTF.preload(XBOT_MODEL_URL)

// === Bone-driven Character (GLB rigged model) ===

function Character({ data, selected, onSelect, onReady, onContext, playingRef, timeRef, previewJoints }: {
  data: CharacterData
  selected: boolean
  onSelect: () => void
  onReady?: (g: THREE.Object3D | null) => void
  onContext?: (e: any) => void
  playingRef: React.MutableRefObject<boolean>
  timeRef: React.MutableRefObject<number>
  /** Agent 姿态实时预览（优先于一切段：编辑态临时注入） */
  previewJoints?: PreviewJoints | null
}) {
  const d = data
  const gltf = useGLTF(XBOT_MODEL_URL)
  const { scene } = gltf

  // Clone the scene so each character instance is independent
  const [cloned, setCloned] = useState<THREE.Group | null>(null)
  const bonesRef = useRef<Map<string, THREE.Bone>>(new Map())
  const restRef = useRef<Map<string, { pos: THREE.Vector3; quat: THREE.Quaternion }>>(new Map())
  const mixerRef = useRef<THREE.AnimationMixer | null>(null)
  const actionsRef = useRef<Map<string, THREE.AnimationAction> | null>(null)
  const lastClipRef = useRef<string | null>(null)

  // Build bone map + record bind pose on first mount
  useEffect(() => {
    const clone = skeletonClone(scene) as THREE.Group

    const boneMap = new Map<string, THREE.Bone>()
    const restMap = new Map<string, { pos: THREE.Vector3; quat: THREE.Quaternion }>()
    clone.traverse((child) => {
      if ((child as THREE.Bone).isBone) {
        boneMap.set(child.name, child as THREE.Bone)
        restMap.set(child.name, {
          pos: (child as THREE.Bone).position.clone(),
          quat: (child as THREE.Bone).quaternion.clone(),
        })
      }
    })
    bonesRef.current = boneMap
    restRef.current = restMap
    // 常驻 mixer：动作段播放期间由 useFrame 切换 action
    const mixer = new THREE.AnimationMixer(clone)
    mixerRef.current = mixer
    setCloned(clone)
    return () => {
      mixer.stopAllAction()
      mixerRef.current = null
      actionsRef.current = null
      lastClipRef.current = null
    }
  }, [scene])

  // 按时间窗解析当前生效的姿态段（统一模型：motion=动作剪辑 / pose=静态姿势）
  // 编辑态同样按指针命中：姿势段定格其关节，动作段定格在段内偏移帧（scrub 预览）
  const resolveSeg = (): AnimSegment | null => {
    const segs = d.animSegments || []
    const t = timeRef.current
    return segs.find(s => t >= s.start && t < s.start + s.duration) || null
  }

  const restoreBindPose = () => {
    restRef.current.forEach((rest, name) => {
      const bone = bonesRef.current.get(name)
      if (bone) {
        bone.position.copy(rest.pos)
        bone.quaternion.copy(rest.quat)
      }
    })
  }

  // 应用 14 关节参数到骨骼（姿势段 / 无段兜底 / Agent 预览共用）
  const applyJoints = (j: PreviewJoints) => {
    const bones = bonesRef.current
    if (!bones.size) return

    const deg = Math.PI / 180
    const get = (name: string) => bones.get(name)

    // Xbot.glb 为厘米单位（髋部 rest 高度 ≈104），bodyHeight 滑块以世界米计，
    // 姿态的髋部高度 = rest 高度 + 偏移换算（×100），否则人物会整体沉入地面
    const hipsRestY = restRef.current.get(BONE_MAP.hips)?.pos.y ?? 0

    // Hips: vertical offset (bodyHeight) + tilt（朝向由外层 group 承担）
    const hips = get(BONE_MAP.hips)
    if (hips) {
      hips.position.y = hipsRestY + j.bodyHeight * 100
      hips.rotation.x = j.bodyTilt * deg
      hips.rotation.y = 0
    }

    // Spine forward lean (combined with bodyTilt for overall lean)
    const spine = get(BONE_MAP.spine)
    if (spine) {
      spine.rotation.x = 0
    }
    const spine2 = get(BONE_MAP.spine2)
    if (spine2) {
      spine2.rotation.x = 0
    }

    // Head
    const head = get(BONE_MAP.head)
    if (head) {
      head.rotation.x = j.headX * deg
      head.rotation.y = j.headY * deg
    }

    // Left arm: Z=外展(已含T-pose下放补偿) X=前后摆动(正=向前) Y=肘部前弯(正=向前)
    const lUpperArm = get(BONE_MAP.lUpperArm)
    if (lUpperArm) {
      lUpperArm.rotation.z = (j.lShoulderZ - ARM_REST_DEG) * deg
      lUpperArm.rotation.x = -j.lShoulderX * deg
    }
    const lLowerArm = get(BONE_MAP.lLowerArm)
    if (lLowerArm) {
      lLowerArm.rotation.x = 0
      lLowerArm.rotation.z = 0
      lLowerArm.rotation.y = -j.lElbow * deg
    }

    // Right arm (镜像：外展/前后/肘弯正值方向与左臂一致)
    const rUpperArm = get(BONE_MAP.rUpperArm)
    if (rUpperArm) {
      rUpperArm.rotation.z = -(j.rShoulderZ - ARM_REST_DEG) * deg
      rUpperArm.rotation.x = -j.rShoulderX * deg
    }
    const rLowerArm = get(BONE_MAP.rLowerArm)
    if (rLowerArm) {
      rLowerArm.rotation.x = 0
      rLowerArm.rotation.z = 0
      rLowerArm.rotation.y = j.rElbow * deg
    }

    // Left leg: hip forward/back, knee bend
    const lUpperLeg = get(BONE_MAP.lUpperLeg)
    if (lUpperLeg) {
      lUpperLeg.rotation.x = j.lHipX * deg
    }
    const lLowerLeg = get(BONE_MAP.lLowerLeg)
    if (lLowerLeg) {
      lLowerLeg.rotation.x = j.lKnee * deg
    }

    // Right leg
    const rUpperLeg = get(BONE_MAP.rUpperLeg)
    if (rUpperLeg) {
      rUpperLeg.rotation.x = j.rHipX * deg
    }
    const rLowerLeg = get(BONE_MAP.rLowerLeg)
    if (rLowerLeg) {
      rLowerLeg.rotation.x = j.rKnee * deg
    }
  }

  // Apply pose from joint parameters every frame（Agent 预览 > 姿态段 > 无段兜底）
  useFrame((_, dt) => {
    const mixer = mixerRef.current
    if (!mixer) return

    // Agent 实时预览：优先于一切段，停掉动作直接摆出预览姿态
    if (previewJoints) {
      if (lastClipRef.current) {
        mixer.stopAllAction()
        lastClipRef.current = null
        restoreBindPose()
      }
      applyJoints(previewJoints)
      return
    }

    const seg = resolveSeg()
    const isMotion = !!seg && (seg.kind === 'motion' || (!seg.kind && !!seg.clip))
    if (isMotion && seg!.clip) {
      if (!actionsRef.current) {
        actionsRef.current = new Map()
        const clips: THREE.AnimationClip[] = (gltf as any).animations || []
        for (const c of clips) actionsRef.current.set(c.name, mixer.clipAction(c))
      }
      const want = seg!.clip
      const playing = playingRef.current
      if (want !== lastClipRef.current) {
        const prev = lastClipRef.current ? actionsRef.current.get(lastClipRef.current) : null
        const next = actionsRef.current.get(want)
        if (next) {
          if (playing) {
            prev?.fadeOut(0.2)
            next.reset().fadeIn(0.2).play()
          } else {
            // 编辑态：不做交叉淡化，直接定格起始帧
            mixer.stopAllAction()
            next.reset().play()
          }
          lastClipRef.current = want
        }
      }
      if (playing) {
        mixer.update(dt)
      } else {
        // scrub 预览：定格在段内偏移对应的时间点
        const action = actionsRef.current.get(want)
        if (action) {
          const offset = Math.min(Math.max(timeRef.current - seg!.start, 0), seg!.duration)
          action.time = offset
          mixer.update(0)
        }
      }
      return
    }
    // 无命中段或姿势段：停掉动作，恢复绑定姿势，由关节参数接管
    if (lastClipRef.current) {
      mixer.stopAllAction()
      lastClipRef.current = null
      restoreBindPose()
    }
    // 时间轴末尾/空档时不回到默认站姿，而是保持最后一个姿势段（否则人物会突然站起）
    let poseJoints: PreviewJoints = DEFAULT_POSE
    if (seg && seg.kind === 'pose' && seg.joints) {
      poseJoints = seg.joints
    } else if (!seg) {
      const segs = d.animSegments || []
      for (let i = segs.length - 1; i >= 0; i--) {
        const s = segs[i]
        if (s.kind === 'pose' && s.joints) {
          poseJoints = s.joints
          break
        }
      }
    }
    applyJoints(poseJoints)
  })

  const handlePointerDown = (e: any) => {
    // 播放中不可选中（初始位置拖拽只在复位状态下进行）
    if (playingRef.current) return
    e.stopPropagation()
    onSelect()
  }

  if (!cloned) return null

  return (
    <group
      position={[d.position[0], d.position[1] ?? 0, d.position[2]]}
      rotation={[0, toRad(d.rotation), 0]}
      scale={d.scale ?? 1}
      onPointerDown={handlePointerDown}
      // 避免 click 被判为 miss 后清空选中
      onClick={(e: any) => { e.stopPropagation(); handlePointerDown(e) }}
      onContextMenu={onContext}
      ref={(g: THREE.Group | null) => onReady?.(g)}
    >
      <primitive object={cloned} />
      {/* Selection ring */}
      {selected && (
        <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.45, 0.58, 32]} />
          <meshBasicMaterial color="#7c3aed" transparent opacity={0.6} side={THREE.DoubleSide} />
        </mesh>
      )}
    </group>
  )
}

// === 3D Prop ===

function PropMesh({ data, selected, onSelect, onReady, onContext, playingRef }: {
  data: PropData
  selected: boolean
  onSelect: () => void
  onReady?: (g: THREE.Object3D | null) => void
  onContext?: (e: any) => void
  playingRef: React.MutableRefObject<boolean>
}) {
  const meshRef = useRef<THREE.Mesh>(null!)

  // 道具动作编辑态预览：取最后一段动作（播放中由 Player 按时间窗驱动）
  useFrame((state, dt) => {
    if (playingRef.current) return
    const m = meshRef.current
    if (!m) return
    const segs = data.motionSegs || []
    const kind = segs.length ? segs[segs.length - 1].kind : null
    if (kind === 'spin') {
      m.rotation.y += dt * 1.4
    } else if (kind === 'bob') {
      m.position.y = data.position[1] + Math.sin(state.clock.elapsedTime * 2) * 0.12
    }
  })

  // 退出浮动时复位高度
  useEffect(() => {
    if (meshRef.current) {
      meshRef.current.position.y = data.position[1]
    }
  }, [data.motionSegs, data.position])

  const handlePointerDown = (e: any) => {
    if (playingRef.current) return
    e.stopPropagation()
    onSelect()
  }
  return (
    <mesh
      ref={(m: THREE.Mesh | null) => {
        if (m) meshRef.current = m
        onReady?.(m)
      }}
      position={data.position}
      scale={data.scale}
      rotation={[0, toRad(data.rotation), 0]}
      onPointerDown={handlePointerDown}
      onClick={(e: any) => { e.stopPropagation(); handlePointerDown(e) }}
      onContextMenu={onContext}
      castShadow
      receiveShadow
    >
      <boxGeometry args={[1, 1, 1]} />
      <meshStandardMaterial
        color={selected ? '#7c3aed' : data.color}
        transparent={data.type === 'wall'}
        opacity={data.type === 'wall' ? 0.5 : 1}
      />
    </mesh>
  )
}

// === 3D Model Object (loads arbitrary GLB with auto-normalization) ===

function ModelObject({ data, selected, onSelect, onReady, onContext }: {
  data: ModelObjectData
  selected: boolean
  onSelect: () => void
  onReady?: (g: THREE.Object3D | null) => void
  onContext?: (e: any) => void
}) {
  const gltf = useGLTF(data.modelUrl)
  const [cloned, setCloned] = useState<THREE.Group | null>(null)

  useEffect(() => {
    const clone = skeletonClone(gltf.scene) as THREE.Group

    // Auto-normalize: compute bounding box, scale to standard height, align to ground
    // 注：SkinnedMesh 的 geometry bbox 处于骨骼 bind 前空间（数值极小，如 Xbot 仅 0.02），
    // 用它算缩放会把模型放大上百倍；骨骼模型改用骨骼 rest 位置（世界矩阵）估算真实包围盒
    let hasBone = false
    clone.traverse((c: any) => { if (c.isBone) hasBone = true })
    clone.updateWorldMatrix(true, true)
    const box = new THREE.Box3()
    if (hasBone) {
      clone.traverse((c: any) => {
        if (c.isBone) box.expandByPoint(new THREE.Vector3().setFromMatrixPosition(c.matrixWorld))
      })
    } else {
      box.setFromObject(clone)
    }
    const size = box.getSize(new THREE.Vector3())
    const center = box.getCenter(new THREE.Vector3())

    // Target height ~1.8 units (human-scale for scene composition)
    const targetHeight = 1.8
    const maxDim = Math.max(size.x, size.y, size.z)
    const baseScale = size.y > 1e-4 ? targetHeight / size.y : 1

    clone.scale.setScalar(baseScale)

    // Recompute bounding box after scaling
    const scaledBox = new THREE.Box3().setFromObject(clone)
    const scaledCenter = scaledBox.getCenter(new THREE.Vector3())

    // Align: center on XZ, bottom to y=0
    clone.position.x -= scaledCenter.x
    clone.position.y -= scaledBox.min.y
    clone.position.z -= scaledCenter.z

    // Enable shadows
    clone.traverse((child: any) => {
      if (child.isMesh) {
        child.castShadow = true
        child.receiveShadow = true
      }
    })

    setCloned(clone)
  }, [gltf])

  const handlePointerDown = (e: any) => {
    // 模型暂无播放状态引用，选中始终可用（播放中手柄不渲染）
    e.stopPropagation()
    onSelect()
  }

  if (!cloned) return null

  return (
    <group
      position={[data.position[0], data.position[1] ?? 0, data.position[2]]}
      rotation={[0, toRad(data.rotation), 0]}
      scale={data.scale}
      onPointerDown={handlePointerDown}
      // 避免 click 被判为 miss 后清空选中
      onClick={(e: any) => { e.stopPropagation(); handlePointerDown(e) }}
      onContextMenu={onContext}
      ref={(g: THREE.Group | null) => onReady?.(g)}
    >
      <primitive object={cloned} />
      {/* 元素标识色环：常显，同类模型用不同颜色区分；选中时加宽提亮 */}
      <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.55, selected ? 0.74 : 0.63, 40]} />
        <meshBasicMaterial color={data.color} transparent opacity={selected ? 0.95 : 0.55} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
    </group>
  )
}

// === 航点绘制：地面拾取平面 ===

function GroundDrawPicker({ onPick, onFinish }: { onPick: (x: number, z: number) => void; onFinish: () => void }) {
  return (
    <mesh
      rotation={[-Math.PI / 2, 0, 0]}
      position={[0, 0.002, 0]}
      onPointerDown={(e: any) => {
        if (e.button === 0) {
          e.stopPropagation()
          onPick(e.point.x, e.point.z)
        }
      }}
      onDoubleClick={(e: any) => {
        e.stopPropagation()
        onFinish()
      }}
    >
      <planeGeometry args={[80, 80]} />
      <meshBasicMaterial color="#7c3aed" transparent opacity={0.07} depthWrite={false} />
    </mesh>
  )
}

// === 航点路径可视化 ===

function PathVis({ points, height = 0.02 }: { points: [number, number][]; height?: number }) {
  const geom = useMemo(() => {
    const pts = points.map(p => new THREE.Vector3(p[0], height, p[1]))
    if (pts.length === 1) pts.push(pts[0].clone().add(new THREE.Vector3(0.01, 0, 0.01)))
    return new THREE.BufferGeometry().setFromPoints(pts)
  }, [points, height])
  useEffect(() => () => geom.dispose(), [geom])
  return (
    <group>
      <line>
        <primitive object={geom} attach="geometry" />
        <lineBasicMaterial color="#a78bfa" transparent opacity={0.9} />
      </line>
      {points.map((p, i) => (
        <mesh key={i} position={[p[0], height + 0.02, p[1]]}>
          <sphereGeometry args={[0.06, 12, 12]} />
          <meshBasicMaterial color={i === 0 ? '#7c3aed' : '#c4b5fd'} />
        </mesh>
      ))}
    </group>
  )
}

// === 播放引擎：统一采样相机轨道与元素轨道 ===

interface PlayerProps {
  playingRef: React.MutableRefObject<boolean>
  needsApplyRef: React.MutableRefObject<boolean>
  timeRef: React.MutableRefObject<number>
  cameraTracks: CameraTrack[]
  elementTracks: ElementTrack[]
  angleTracks: CameraAngleTrack[]
  groupMap: React.MutableRefObject<Map<string, THREE.Object3D>>
  cameraRef: React.RefObject<THREE.PerspectiveCamera | null>
  charSegsById: Map<string, AnimSegment[]>
  propsData: PropData[]
  duration: number
  camPos: [number, number, number]  // 初始机位（f(t) 确定性求值的锚定基线，播放与拖动预演同源）
  focalLength: number               // 初始焦距（FOV 基线）
  onFinish: () => void        // 播放自然结束：指针归零 + 场景/机位复位
}

function Player(props: PlayerProps) {
  const { playingRef, needsApplyRef, timeRef, cameraTracks, elementTracks, angleTracks, groupMap, cameraRef, charSegsById, propsData, duration, camPos, focalLength, onFinish } = props

  // 元素路径曲线缓存
  const curveMap = useMemo(() => {
    const map = new Map<string, THREE.CatmullRomCurve3>()
    for (const tr of elementTracks) {
      if (tr.path.length >= 2) {
        map.set(tr.id, new THREE.CatmullRomCurve3(tr.path.map(p => new THREE.Vector3(p[0], 0, p[1]))))
      }
    }
    return map
  }, [elementTracks])

  // 注视目标：未指定跟随元素时为场景中心（地面上方 1m）
  const getTarget = (tid?: string): THREE.Vector3 => {
    if (!tid) return new THREE.Vector3(0, 1, 0)
    const g = groupMap.current.get(tid)
    return g ? g.position.clone().add(new THREE.Vector3(0, 1, 0)) : new THREE.Vector3(0, 1, 0)
  }

  // 手绘运镜的曲线缓存（避免每帧重建）
  const camCurveMap = useMemo(() => {
    const map = new Map<string, THREE.CatmullRomCurve3>()
    for (const tr of cameraTracks) {
      if (tr.mode === 'manual' && tr.path && tr.path.length >= 2) {
        map.set(tr.id, new THREE.CatmullRomCurve3(tr.path.map(p => new THREE.Vector3(p[0], tr.camHeight ?? 1.8, p[1]))))
      }
    }
    return map
  }, [cameraTracks])

  // 摇镜轨道在任意时刻的有效段（与 useFrame 内朝向应用的 hold 规则一致）
  const angleHoldAt = (time: number): CameraAngleTrack | null => {
    let h: CameraAngleTrack | null = null
    for (const tr of angleTracks) {
      if (tr.mode === 'lookAt' && !tr.targetId) continue
      if (tr.start <= time) h = tr
    }
    return h
  }

  // 某时刻的镜头朝向（世界系单位向量）：供"沿光轴推拉 / 横移"在该轨道锚点处取方向。
  // 摇镜轨道是绝对角度 → 可纯函数求值；摇镜未生效前取机位相机当前朝向（编辑态机头指向）
  const facingAt = (time: number, from: THREE.Vector3, cam: THREE.PerspectiveCamera): THREE.Vector3 => {
    const h = angleHoldAt(time)
    if (!h) {
      const f = new THREE.Vector3()
      cam.getWorldDirection(f)
      if (f.lengthSq() < 1e-6) f.set(0, 0, -1)
      return f.normalize()
    }
    const l = Math.min(Math.max((time - h.start) / Math.max(h.duration, 1e-6), 0), 1)
    const e2 = applyEase(h.easing, l)
    if (h.mode === 'lookAt') {
      const f = getTarget(h.targetId).sub(from)
      if (f.lengthSq() < 1e-8) f.set(0, 0, -1)
      return f.normalize()
    }
    const yaw = THREE.MathUtils.degToRad(THREE.MathUtils.lerp(h.pan[0], h.pan[1], e2))
    const pitch = THREE.MathUtils.degToRad(THREE.MathUtils.lerp(h.tilt[0], h.tilt[1], e2))
    // YXZ 欧拉（0 = 朝 -Z，tilt 正 = 抬头）对应的光轴方向
    return new THREE.Vector3(
      -Math.cos(pitch) * Math.sin(yaw),
      Math.sin(pitch),
      -Math.cos(pitch) * Math.cos(yaw),
    )
  }

  useFrame((_, dt) => {
    const cam = cameraRef.current
    if (!cam) return

    if (playingRef.current) {
      timeRef.current += dt
      if (timeRef.current >= duration) {
        // 播放完成：指针归零并复位场景/机位（区别于暂停——暂停停在当前帧）
        timeRef.current = 0
        onFinish()
        return
      }
    }
    if (!playingRef.current && !needsApplyRef.current) return
    needsApplyRef.current = false

    const t = timeRef.current

    // --- 元素轨道：时间窗采样 + 行走朝向（窗外保持端点） ---
    for (const tr of elementTracks) {
      const g = groupMap.current.get(tr.targetId)
      const curve = curveMap.get(tr.id)
      if (!g || !curve) continue
      const local = t <= tr.start ? 0 : t >= tr.start + tr.duration ? 1 : (t - tr.start) / tr.duration
      const e = applyEase(tr.easing, local)
      const pos = curve.getPoint(e)
      g.position.x = pos.x
      g.position.z = pos.z
      const segs = charSegsById.get(tr.targetId)
      const activeClip = segs?.find(s => t >= s.start && t < s.start + s.duration)?.clip
      if (activeClip === 'walk' || activeClip === 'run') {
        const tan = curve.getTangent(Math.min(e, 0.999))
        if (tan.lengthSq() > 1e-6) g.rotation.y = Math.atan2(tan.x, tan.z)
      }
    }

    // --- 道具动作段：旋转 / 浮动（窗外复位，端点等价于初始姿态） ---
    for (const p of propsData) {
      if (!p.motionSegs || p.motionSegs.length === 0) continue
      const g = groupMap.current.get(p.id)
      if (!g) continue
      const active = p.motionSegs.find(s => t >= s.start && t < s.start + s.duration)
      if (active) {
        const local = Math.min(Math.max((t - active.start) / active.duration, 0), 1)
        if (active.kind === 'spin') {
          g.rotation.y = toRad(p.rotation) + local * Math.PI * 4   // 整 2 圈，结尾朝向与初始一致
        } else {
          g.position.y = p.position[1] + Math.sin(local * Math.PI * 4) * 0.12
        }
      } else {
        g.rotation.y = toRad(p.rotation)
        g.position.y = p.position[1]
      }
    }

    // --- 镜头朝向：完全由摇镜轨道（Pan/Tilt）控制，运动轨迹不参与任何角度调整 ---
    // 串行时间线：取 start <= t 的最后一条有效轨道；窗口外持有其终点姿态（未开始则持有起点姿态）
    // lookAt 模式未选目标的轨道视为无效；无任何有效摇镜轨道时保持进入播放时的朝向（云台锁定）
    let hold: CameraAngleTrack | null = null
    for (const tr of angleTracks) {
      if (tr.mode === 'lookAt' && !tr.targetId) continue
      if (tr.start <= t) hold = tr
    }
    if (hold) {
      const l2 = Math.min(Math.max((t - hold.start) / Math.max(hold.duration, 1e-6), 0), 1)
      const e2 = applyEase(hold.easing, l2)
      const lerpDeg = (a: number, b: number) => THREE.MathUtils.lerp(a, b, e2)
      if (hold.mode === 'lookAt') {
        cam.lookAt(getTarget(hold.targetId))
      } else {
        const yaw = THREE.MathUtils.degToRad(lerpDeg(hold.pan[0], hold.pan[1]))
        const pitch = THREE.MathUtils.degToRad(lerpDeg(hold.tilt[0], hold.tilt[1]))
        cam.rotation.set(pitch, yaw, 0, 'YXZ')
      }
      const rollDeg = lerpDeg(hold.roll[0], hold.roll[1])
      if (Math.abs(rollDeg) > 1e-6) cam.rotateZ(toRad(rollDeg))
    }

    // --- 相机位置：f(t) 确定性求值（播放与拖动预演同一函数，暂停/回退/来回拖均无跳变） ---
    // 基线 = 初始机位 camPos + 初始焦距；运镜块串行链式推进：每条轨道的锚点 = 前面所有轨道应用完的位置
    let pos = new THREE.Vector3(camPos[0], camPos[1], camPos[2])
    let fov = focalLengthToFov(focalLength)
    for (const tr of [...cameraTracks].sort((a, b) => a.start - b.start)) {
      if (t < tr.start) break
      const local = Math.min(Math.max((t - tr.start) / Math.max(tr.duration, 1e-6), 0), 1)
      const e = applyEase(tr.easing, local)
      const anchor = pos
      if (tr.mode === 'manual') {
        const curve = camCurveMap.get(tr.id)
        if (curve) pos = curve.getPoint(e)
      } else {
        const key = tr.presetKey || 'dollyIn'
        const target = getTarget(tr.lookTargetId)
        switch (key) {
          case 'orbit': {
            // 以锚点到圆心的半径绕圆旋转 amount（角度°），转向由方向参数决定
            const off = anchor.clone().sub(target)
            const r = Math.hypot(off.x, off.z)
            const a0 = Math.atan2(off.x, off.z)
            const sgn = tr.direction === 'cw' ? -1 : 1
            const a = a0 + e * sgn * toRad(tr.amount ?? PRESET_AMOUNT.orbit.def)
            pos = new THREE.Vector3(target.x + r * Math.sin(a), anchor.y, target.z + r * Math.cos(a))
            break
          }
          case 'dollyIn': {
            let end: THREE.Vector3
            if (tr.dollyRef === 'axis') {
              // 沿轨道锚点瞬间的光轴推进 amount（米）
              const f = facingAt(tr.start, anchor, cam)
              end = anchor.clone().add(f.multiplyScalar(tr.amount ?? PRESET_AMOUNT_AXIS.dollyIn.def))
            } else {
              const p = (tr.amount ?? PRESET_AMOUNT.dollyIn.def) / 100
              end = target.clone().lerp(anchor, 1 - p)
            }
            pos = anchor.clone().lerp(end, e)
            break
          }
          case 'dollyOut': {
            let end: THREE.Vector3
            if (tr.dollyRef === 'axis') {
              const f = facingAt(tr.start, anchor, cam)
              end = anchor.clone().sub(f.multiplyScalar(tr.amount ?? PRESET_AMOUNT_AXIS.dollyOut.def))
            } else {
              const p = (tr.amount ?? PRESET_AMOUNT.dollyOut.def) / 100
              end = anchor.clone().add(anchor.clone().sub(target).multiplyScalar(p))
            }
            pos = anchor.clone().lerp(end, e)
            break
          }
          case 'dollyZoom': {
            const p = (tr.amount ?? PRESET_AMOUNT.dollyZoom.def) / 100
            const end = target.clone().lerp(anchor, 1 - p)
            const d0 = Math.max(anchor.distanceTo(target), 0.01)
            const d1 = Math.max(end.distanceTo(target), 0.01)
            const half = THREE.MathUtils.degToRad(fov) / 2
            const fov1 = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(half) * (d1 / d0)))
            pos = anchor.clone().lerp(end, e)
            fov = THREE.MathUtils.lerp(fov, fov1, e)
            break
          }
          case 'boomUp': {
            const rise = tr.amount ?? PRESET_AMOUNT.boomUp.def
            const sgn = tr.direction === 'down' ? -1 : 1
            pos = new THREE.Vector3(anchor.x, Math.max(0.15, anchor.y + sgn * rise * e), anchor.z)
            break
          }
          case 'truck': {
            // 横移方向 = 轨道锚点瞬间的光轴地面投影；左移 = 朝向左转 90°，右移取反
            const dist = tr.amount ?? PRESET_AMOUNT.truck.def
            const f = facingAt(tr.start, anchor, cam)
            f.y = 0
            if (f.lengthSq() < 1e-6) f.set(0, 0, -1)
            f.normalize()
            const sgn = tr.direction === 'right' ? -1 : 1
            pos = anchor.clone().add(new THREE.Vector3(f.z * sgn, 0, -f.x * sgn).multiplyScalar(dist * e))
            break
          }
        }
      }
      // 只推进到当前时间窗；窗口后的轨道不再参与（其锚点保持为窗口结束处的位置）
      if (t < tr.start + tr.duration) break
    }
    cam.position.copy(pos)
    cam.fov = fov
    cam.updateProjectionMatrix()
  })

  return null
}

// === 导演视角的机位可视化（姿态实时同步机位相机） ===

// 取景视锥线框：原点 → 远端四角 + 远端矩形（depthTest 关闭，便于透过元素查看构图范围）
function FrustumLines({ fovDeg, aspect, dist, color }: { fovDeg: number; aspect: number; dist: number; color: string }) {
  const geo = useMemo(() => {
    const h = Math.tan((fovDeg * Math.PI) / 360) * dist
    const w = h * aspect
    const c: [number, number, number][] = [[w, h, -dist], [-w, h, -dist], [-w, -h, -dist], [w, -h, -dist]]
    const v: number[] = []
    for (const p of c) v.push(0, 0, 0, ...p)
    for (let i = 0; i < 4; i++) { const p = c[i], q = c[(i + 1) % 4]; v.push(...p, ...q) }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3))
    return g
  }, [fovDeg, aspect, dist])
  useEffect(() => () => geo.dispose(), [geo])
  return (
    <lineSegments geometry={geo}>
      <lineBasicMaterial color={color} transparent opacity={0.5} depthTest={false} />
    </lineSegments>
  )
}

function CameraGizmo(props: {
  camRef: React.RefObject<THREE.PerspectiveCamera | null>
  focalLength: number
  selected: boolean
  onSelect: () => void
}) {
  const { camRef, focalLength, selected, onSelect } = props
  const gizmoRef = useRef<THREE.Group>(null)
  const size = useThree(s => s.size)
  const aspect = size.width / Math.max(size.height, 1)

  // 每帧同步机位相机的位置与朝向（含播放运镜、自转 roll）
  useFrame(() => {
    const cam = camRef.current
    if (cam && gizmoRef.current) {
      gizmoRef.current.position.copy(cam.position)
      gizmoRef.current.quaternion.copy(cam.quaternion)
    }
  })

  return (
    <group ref={gizmoRef}>
      {/* 机身（相机看向本地 -Z，镜头也朝 -Z） */}
      <group
        onPointerDown={(e) => { e.stopPropagation(); onSelect() }}
        onClick={(e) => { e.stopPropagation(); onSelect() }}
        onPointerOver={(e) => { e.stopPropagation(); document.body.style.cursor = 'pointer' }}
        onPointerOut={() => { document.body.style.cursor = '' }}
      >
        <mesh castShadow>
          <boxGeometry args={[0.5, 0.34, 0.42]} />
          <meshStandardMaterial color={selected ? '#4da3ff' : '#33333c'} roughness={0.5} metalness={0.3} />
        </mesh>
        <mesh position={[0, 0.02, -0.3]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.12, 0.15, 0.26, 20]} />
          <meshStandardMaterial color="#141418" roughness={0.35} metalness={0.5} />
        </mesh>
        <mesh position={[0, 0.22, 0.08]}>
          <sphereGeometry args={[0.045, 12, 12]} />
          <meshStandardMaterial color="#ff4d4d" emissive="#ff2222" emissiveIntensity={selected ? 1.4 : 0.5} />
        </mesh>
      </group>
      {/* 视锥：真实焦距 fov + 视口宽高比 */}
      <FrustumLines fovDeg={focalLengthToFov(focalLength)} aspect={aspect} dist={3.2} color={selected ? '#4da3ff' : '#9a9aa6'} />
    </group>
  )
}

// === 播放进度条（底部） ===

// === 底部轨道时间线 ===

// 摄像机选中哨兵 id（时间线置顶行 / 左栏检视器共用）
const CAMERA_ID = '__camera__'

interface TlGroup {
  id: string
  label: string
  color: string
  isChar: boolean
  isProp: boolean
  tracks: ElementTrack[]
  animSegs: AnimSegment[]
  motionSegs: PropMotionSeg[]
}

// 轨道区右键菜单项（sep=分隔线）
type TlMenuItem =
  | { sep: true }
  | { sep?: undefined; label: string; danger?: boolean; fn: () => void }

/* 时间轴标签区宽度（与 director-console.css 的 .dc-tl-gutter 保持一致） */
const TL_GUTTER = 116

function Timeline(props: {
  cameraTracks: CameraTrack[]
  angleTracks: CameraAngleTrack[]
  elementTracks: ElementTrack[]
  characters: CharacterData[]
  propsList: PropData[]
  modelObjects: ModelObjectData[]
  duration: number
  playing: boolean
  timeRef: React.MutableRefObject<number>
  selectedId: string | null
  onSelect: (id: string | null) => void
  onToggle: () => void
  onStop: () => void
  onReset: () => void
  onScrub: (v: number) => void
  expanded: boolean
  onExpand: (v: boolean) => void
  updateCamTrack: (id: string, patch: Partial<CameraTrack>) => void
  updateAngleTrack: (id: string, patch: Partial<CameraAngleTrack>) => void
  updateElTrack: (id: string, patch: Partial<ElementTrack>) => void
  updateCharSeg: (charId: string, segId: string, patch: Partial<AnimSegment>) => void
  removeCharSeg: (charId: string, segId: string) => void
  updatePropSeg: (propId: string, segId: string, patch: Partial<PropMotionSeg>) => void
  removePropSeg: (propId: string, segId: string) => void
  removeCamTrack: (id: string) => void
  removeAngleTrack: (id: string) => void
  removeElTrack: (id: string) => void
  deleteElement: (id: string) => void
}) {
  const {
    cameraTracks, angleTracks, elementTracks, characters, propsList, modelObjects,
    duration, playing, timeRef, selectedId,
    onSelect, onToggle, onStop, onReset, onScrub,
    expanded, onExpand,
    updateCamTrack, updateAngleTrack, updateElTrack,
    updateCharSeg, removeCharSeg,
    updatePropSeg, removePropSeg,
    removeCamTrack, removeAngleTrack, removeElTrack,
    deleteElement,
  } = props

  // 右键菜单：轨道块 → 删除该块；元素行空白 → 删除元素（连带其轨迹与动作段）
  const [blkMenu, setBlkMenu] = useState<{ x: number; y: number; items: TlMenuItem[] } | null>(null)
  const openTlMenu = (e: React.MouseEvent, items: TlMenuItem[]) => {
    e.preventDefault()
    e.stopPropagation()
    setBlkMenu({ x: toFixedCoord(e.clientX), y: toFixedCoord(e.clientY), items })
  }

  const [now, setNow] = useState(0)
  const laneWrapRef = useRef<HTMLDivElement>(null)
  const [laneWidth, setLaneWidth] = useState(600)
  const [hoverT, setHoverT] = useState<number | null>(null)
  const [scrubbing, setScrubbing] = useState(false)
  const [dragKey, setDragKey] = useState<string | null>(null)

  // 播放时逐帧同步 playhead
  useEffect(() => {
    if (!playing) {
      setNow(timeRef.current)
      return
    }
    let raf = 0
    const loop = () => {
      setNow(timeRef.current)
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [playing, timeRef])

  // 测量轨道区宽度（fit-width 缩放）
  useLayoutEffect(() => {
    const el = laneWrapRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setLaneWidth(el.clientWidth))
    ro.observe(el)
    setLaneWidth(el.clientWidth)
    return () => ro.disconnect()
  }, [])

  // 短场景也预留 8s 可视宽度，方便拖拽排布
  const visSecs = Math.max(duration, 8)
  const pxPerSec = laneWidth / visSecs

  const scrubFromClientX = (clientX: number) => {
    const el = laneWrapRef.current
    if (!el || duration <= 0) return
    const rect = el.getBoundingClientRect()
    const t = Math.min(Math.max((clientX - rect.left) / pxPerSec, 0), duration)
    setNow(t)
    onScrub(t)
  }

  const handleScrubDown = (e: React.PointerEvent) => {
    if (duration <= 0) return
    e.preventDefault()
    const el = e.currentTarget as HTMLElement
    el.setPointerCapture(e.pointerId)
    setScrubbing(true)
    scrubFromClientX(e.clientX)
    const onMove = (ev: PointerEvent) => scrubFromClientX(ev.clientX)
    const onUp = () => {
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerup', onUp)
      setScrubbing(false)
    }
    el.addEventListener('pointermove', onMove)
    el.addEventListener('pointerup', onUp)
  }

  // hover 幽灵指示线（非 scrub 时跟随指针显示时间）
  const handleGhostMove = (e: React.PointerEvent) => {
    if (scrubbing) {
      setHoverT(null)
      return
    }
    const el = laneWrapRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const t = (e.clientX - rect.left) / pxPerSec
    setHoverT(t >= 0 && t <= visSecs ? t : null)
  }

  // 块拖拽：move 改开始时间 / resize 改时长（拖拽期间锁定缩放，避免回弹）
  // siblings 为同轨道其余块：move/resize 均约束为不与它们交叠（允许首尾相接）
  const dragBlock = (
    e: React.PointerEvent,
    mode: 'move' | 'resize',
    orig: { start: number; duration: number },
    key: string,
    commit: (start: number, duration: number) => void,
    siblings: { start: number; duration: number }[] = [],
  ) => {
    e.stopPropagation()
    const pps = pxPerSec
    const startX = e.clientX
    const el = e.currentTarget as HTMLElement
    el.setPointerCapture(e.pointerId)
    setDragKey(key)
    const EPS = 1e-6
    const onMove = (ev: PointerEvent) => {
      const dt = (ev.clientX - startX) / pps
      if (mode === 'move') {
        // 可停留区间：前面块的右缘 ~ 后面块的左缘
        const lower = Math.max(0, ...siblings.filter(x => x.start + x.duration <= orig.start + EPS).map(x => x.start + x.duration))
        const upper = Math.min(Infinity, ...siblings.filter(x => x.start >= orig.start + orig.duration - EPS).map(x => x.start)) - orig.duration
        const s = Math.round(Math.max(0, orig.start + dt) * 10) / 10
        commit(Math.min(Math.max(s, lower), Math.max(lower, upper)), orig.duration)
      } else {
        // 右缘不得超过后面块的左缘
        const nextStart = Math.min(Infinity, ...siblings.filter(x => x.start >= orig.start + orig.duration - EPS).map(x => x.start))
        const du = Math.round(Math.min(Math.max(0.5, orig.duration + dt), Math.max(0.5, nextStart - orig.start)) * 10) / 10
        commit(orig.start, du)
      }
    }
    const onUp = () => {
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerup', onUp)
      setDragKey(null)
    }
    el.addEventListener('pointermove', onMove)
    el.addEventListener('pointerup', onUp)
  }

  // 元素分组（墙面无运动，不进时间线）
  const groups: TlGroup[] = useMemo(() => {
    const list: TlGroup[] = []
    characters.forEach(c => list.push({
      id: c.id, label: c.label, color: c.color, isChar: true, isProp: false,
      tracks: elementTracks.filter(t => t.targetId === c.id),
      animSegs: c.animSegments || [], motionSegs: [],
    }))
    propsList.filter(p => p.type !== 'wall').forEach(p => list.push({
      id: p.id, label: p.label, color: p.color, isChar: false, isProp: true,
      tracks: elementTracks.filter(t => t.targetId === p.id),
      animSegs: [], motionSegs: p.motionSegs || [],
    }))
    modelObjects.forEach(m => list.push({
      id: m.id, label: m.label, color: m.color, isChar: false, isProp: false,
      tracks: elementTracks.filter(t => t.targetId === m.id),
      animSegs: [], motionSegs: [],
    }))
    return list
  }, [characters, propsList, modelObjects, elementTracks])

  // 折叠态：只显示摄像机 + 当前选中元素；展开态：全部有内容的元素
  const visibleGroups = expanded
    ? groups.filter(g => g.tracks.length || g.animSegs.length || g.motionSegs.length)
    : groups.filter(g => g.id === selectedId)

  const hasContent = cameraTracks.length > 0 || angleTracks.length > 0 || elementTracks.length > 0
    || groups.some(g => g.animSegs.length || g.motionSegs.length)

  const fmt = (v: number) => `${v.toFixed(1)}s`

  return (
    <section className={`dc-timeline${expanded ? ' expanded' : ''}`}>
      {/* 头部：播放控制 + 时间读数 + 展开/收起 */}
      <div className="dc-tl-head">
        <button
          className="dc-tl-btn"
          onClick={() => { onReset(); setNow(0) }}
          title="复位（回到初始机位与摆位，指针归零）"
          disabled={!hasContent}
        >
          <RotateCcw size={13} />
        </button>
        <button
          className={`dc-tl-btn${playing ? ' active' : ''}`}
          onClick={() => (playing ? onStop() : onToggle())}
          title={playing ? '暂停（停在当前帧）' : '从当前指针处播放'}
          disabled={!hasContent}
        >
          {playing ? <Pause size={13} /> : <Play size={13} />}
        </button>
        <span className="dc-tl-title">运动时间线</span>
        <span className="dc-tl-time">
          {now.toFixed(1)}s<i> / {duration.toFixed(1)}s</i>
        </span>
        <button
          className="dc-tl-expand"
          onClick={() => onExpand(!expanded)}
          title={expanded ? '收起，仅显示选中元素' : '展开全部轨道'}
        >
          <ChevronDown size={13} className={expanded ? 'flip' : ''} />
          {expanded ? '收起' : '展开'}
        </button>
      </div>

      {/* 轨道区：摄像机轨道常驻，空场景时显示占位提示 */}
      <div
        className="dc-tl-main"
        onPointerMove={handleGhostMove}
        onPointerLeave={() => setHoverT(null)}
      >
          {/* 时间刻度尺（可拖动 scrub） */}
          <div className="dc-tl-ruler" onPointerDown={handleScrubDown}>
            <span className="dc-tl-ruler-label" />
            <div className="dc-tl-ruler-track" ref={laneWrapRef}>
              {Array.from({ length: Math.floor(visSecs * 2) + 1 }, (_, i) => {
                const sec = i / 2
                const isMajor = i % 2 === 0
                if (!isMajor && pxPerSec < 26) return null
                const showNum = isMajor && sec % (visSecs > 30 ? 5 : visSecs > 15 ? 2 : 1) === 0
                return (
                  <span key={i} className={`dc-tl-tick${isMajor ? '' : ' minor'}`} style={{ left: sec * pxPerSec }}>
                    {showNum && <i className="dc-tl-tick-num">{sec}s</i>}
                  </span>
                )
              })}
            </div>
          </div>

          {/* 轨道行 */}
          <div className="dc-tl-body">
            {/* 摄像机（置顶）：运镜 + 摇镜两条轨道 */}
            <div className={`dc-tl-group${selectedId === CAMERA_ID ? ' selected' : ''}`} onClick={() => onSelect(CAMERA_ID)}>
              <div className="dc-tl-gutter">
                <div className="dc-tl-id">
                  <span className="dc-tl-icon"><Camera size={14} /></span>
                  <span className="dc-tl-name">摄像机</span>
                </div>
                <div className="dc-tl-tns">
                  <span className="dc-tl-tn">运镜</span>
                  <span className="dc-tl-tn">摇镜</span>
                </div>
              </div>
              <div className="dc-tl-lanes-col">
                <div className="dc-tl-lanes" onPointerDown={handleScrubDown}>
                  {cameraTracks.map((tr, i) => (
                    <div
                      key={tr.id}
                      className={`dc-tl-block cam${dragKey === `cam-${tr.id}` ? ' dragging' : ''}`}
                      style={{ left: tr.start * pxPerSec, width: Math.max(tr.duration * pxPerSec - 1, 14) }}
                      title={`${tr.mode === 'manual' ? '手绘轨迹' : CAM_MOTIONS.find(m => m.key === tr.presetKey)?.label ?? '运镜'} · ${fmt(tr.start)}–${fmt(tr.start + tr.duration)} · 拖右缘改时长（后续自动顺延）· 顺序在左侧调整`}
                      onClick={e => { e.stopPropagation(); onSelect(CAMERA_ID) }}
                      onContextMenu={e => openTlMenu(e, [{ label: `删除运镜 #${i + 1} · ${tr.mode === 'manual' ? '手绘轨迹' : CAM_MOTIONS.find(m => m.key === tr.presetKey)?.label ?? '运镜'}`, danger: true, fn: () => removeCamTrack(tr.id) }])}
                    >
                      <span className="dc-tl-block-label">
                        <Camera size={9} />
                        {i + 1}. {tr.mode === 'manual' ? '手绘轨迹' : CAM_MOTIONS.find(m => m.key === tr.presetKey)?.label ?? '运镜'}
                      </span>
                      <span
                        className="dc-tl-resize"
                        onPointerDown={e => dragBlock(e, 'resize', { start: tr.start, duration: tr.duration }, `cam-${tr.id}`, (_s, du) => updateCamTrack(tr.id, { duration: du }), [])}
                      />
                    </div>
                  ))}
                  {cameraTracks.length === 0 && <span className="dc-tl-lane-hint">未添加运镜 —— 选中摄像机后在左侧添加</span>}
                </div>
                <div className="dc-tl-lanes" onPointerDown={handleScrubDown}>
                  {angleTracks.map((tr, i) => (
                    <div
                      key={tr.id}
                      className={`dc-tl-block ang${dragKey === `ang-${tr.id}` ? ' dragging' : ''}`}
                      style={{ left: tr.start * pxPerSec, width: Math.max(tr.duration * pxPerSec - 1, 14) }}
                      title={`${tr.label || (tr.mode === 'lookAt' ? '注视跟随' : '固定朝向')} · ${fmt(tr.start)}–${fmt(tr.start + tr.duration)} · 拖右缘改时长（后续自动顺延）· 顺序在左侧调整`}
                      onClick={e => { e.stopPropagation(); onSelect(CAMERA_ID) }}
                      onContextMenu={e => openTlMenu(e, [{ label: `删除摇镜 #${i + 1} · ${tr.label || (tr.mode === 'lookAt' ? '注视跟随' : '固定朝向')}`, danger: true, fn: () => removeAngleTrack(tr.id) }])}
                    >
                      <span className="dc-tl-block-label">
                        <Activity size={9} />
                        {i + 1}. {tr.label || (tr.mode === 'lookAt' ? '注视跟随' : '固定朝向')}
                      </span>
                      <span
                        className="dc-tl-resize"
                        onPointerDown={e => dragBlock(e, 'resize', { start: tr.start, duration: tr.duration }, `ang-${tr.id}`, (_s, du) => updateAngleTrack(tr.id, { duration: du }), [])}
                      />
                    </div>
                  ))}
                  {angleTracks.length === 0 && <span className="dc-tl-lane-hint">未添加摇镜 —— 朝向跟随默认注视</span>}
                </div>
              </div>
            </div>

            {/* 元素分组 */}
            {visibleGroups.map(g => (
              <div key={g.id} className={`dc-tl-group${g.id === selectedId ? ' selected' : ''}`} onClick={() => onSelect(g.id)}
                onContextMenu={e => openTlMenu(e, [
                  { label: '选中编辑', fn: () => onSelect(g.id) },
                  { sep: true },
                  { label: `删除元素「${g.label}」`, danger: true, fn: () => deleteElement(g.id) },
                ])}
              >
                <div className="dc-tl-gutter">
                  <div className="dc-tl-id">
                    <span className="dc-tl-icon" style={{ color: g.color }}>
                      {g.isChar ? <PersonStanding size={14} /> : g.isProp ? <Package size={14} /> : <BoxIcon size={14} />}
                    </span>
                    <span className="dc-tl-name" title={g.label}>{g.label}</span>
                  </div>
                  <div className="dc-tl-tns">
                    <span className="dc-tl-tn">轨迹</span>
                    {(g.isChar || g.isProp) && <span className="dc-tl-tn">{g.isChar ? '姿态' : '动作'}</span>}
                  </div>
                </div>
                <div className="dc-tl-lanes-col">
                    <div className="dc-tl-lanes" onPointerDown={handleScrubDown}>
                      {g.tracks.map(tr => (
                        <div
                          key={tr.id}
                          className={`dc-tl-block track${dragKey === `trk-${tr.id}` ? ' dragging' : ''}`}
                          style={{ left: tr.start * pxPerSec, width: Math.max(tr.duration * pxPerSec - 1, 14) }}
                          title={`轨迹 · ${fmt(tr.start)}–${fmt(tr.start + tr.duration)} · 拖右缘改时长（后续自动顺延）· 顺序在左侧调整`}
                          onClick={e => { e.stopPropagation(); onSelect(g.id) }}
                          onContextMenu={e => openTlMenu(e, [
                            { label: '删除该轨迹', danger: true, fn: () => removeElTrack(tr.id) },
                            { sep: true },
                            { label: `删除元素「${g.label}」`, danger: true, fn: () => deleteElement(g.id) },
                          ])}
                        >
                          <span className="dc-tl-block-label"><Route size={9} />轨迹</span>
                          <span
                            className="dc-tl-resize"
                            onPointerDown={e => dragBlock(e, 'resize', { start: tr.start, duration: tr.duration }, `trk-${tr.id}`, (_s, du) => updateElTrack(tr.id, { duration: du }), [])}
                          />
                        </div>
                      ))}
                    {g.tracks.length === 0 && <span className="dc-tl-lane-hint">未添加轨迹 —— 选中后在左侧添加</span>}
                  </div>
                {g.isChar && (
                  <div className="dc-tl-lanes" onPointerDown={handleScrubDown}>
                      {g.animSegs.map(seg => {
                        const isPose = seg.kind === 'pose'
                        const name = isPose ? (seg.poseName || '姿势') : (CLIP_LABELS[seg.clip || ''] || seg.clip)
                        return (
                          <div
                            key={seg.id}
                            className={`dc-tl-block clip${isPose ? ' pose' : ''}${dragKey === `seg-${seg.id}` ? ' dragging' : ''}`}
                            style={{ left: seg.start * pxPerSec, width: Math.max(seg.duration * pxPerSec - 1, 14) }}
                            title={`${name}${isPose ? '（姿势）' : ''} · ${fmt(seg.start)}–${fmt(seg.start + seg.duration)} · 拖动移位 / 右缘改时长`}
                            onPointerDown={e => dragBlock(e, 'move', { start: seg.start, duration: seg.duration }, `seg-${seg.id}`, (s, du) => updateCharSeg(g.id, seg.id, { start: s, duration: du }), g.animSegs.filter(x => x.id !== seg.id))}
                            onClick={e => { e.stopPropagation(); onSelect(g.id) }}
                            onContextMenu={e => openTlMenu(e, [
                              { label: `删除「${name}」片段`, danger: true, fn: () => removeCharSeg(g.id, seg.id) },
                              { sep: true },
                              { label: `删除元素「${g.label}」`, danger: true, fn: () => deleteElement(g.id) },
                            ])}
                          >
                            <span className="dc-tl-block-label">{isPose ? <PersonStanding size={9} /> : <Activity size={9} />}{name}</span>
                            <span
                              className="dc-tl-resize"
                              onPointerDown={e => dragBlock(e, 'resize', { start: seg.start, duration: seg.duration }, `seg-${seg.id}`, (s, du) => updateCharSeg(g.id, seg.id, { start: s, duration: du }), g.animSegs.filter(x => x.id !== seg.id))}
                            />
                          </div>
                        )
                      })}
                      {g.animSegs.length === 0 && <span className="dc-tl-lane-hint">未添加姿态</span>}
                    </div>
                )}
                {g.isProp && (
                  <div className="dc-tl-lanes" onPointerDown={handleScrubDown}>
                      {g.motionSegs.map(seg => (
                        <div
                          key={seg.id}
                          className={`dc-tl-block clip${dragKey === `seg-${seg.id}` ? ' dragging' : ''}`}
                          style={{ left: seg.start * pxPerSec, width: Math.max(seg.duration * pxPerSec - 1, 14) }}
                          title={`${seg.kind === 'spin' ? '旋转' : '浮动'} · ${fmt(seg.start)}–${fmt(seg.start + seg.duration)} · 拖动移位 / 右缘改时长`}
                          onPointerDown={e => dragBlock(e, 'move', { start: seg.start, duration: seg.duration }, `seg-${seg.id}`, (s, du) => updatePropSeg(g.id, seg.id, { start: s, duration: du }), g.motionSegs.filter(x => x.id !== seg.id))}
                            onClick={e => { e.stopPropagation(); onSelect(g.id) }}
                            onContextMenu={e => openTlMenu(e, [
                              { label: `删除「${seg.kind === 'spin' ? '旋转' : '浮动'}」动作段`, danger: true, fn: () => removePropSeg(g.id, seg.id) },
                              { sep: true },
                              { label: `删除元素「${g.label}」`, danger: true, fn: () => deleteElement(g.id) },
                            ])}
                        >
                          <span className="dc-tl-block-label">
                            {seg.kind === 'spin' ? <RotateCw size={9} /> : <Waves size={9} />}
                            {seg.kind === 'spin' ? '旋转' : '浮动'}
                          </span>
                          <span
                            className="dc-tl-resize"
                            onPointerDown={e => dragBlock(e, 'resize', { start: seg.start, duration: seg.duration }, `seg-${seg.id}`, (s, du) => updatePropSeg(g.id, seg.id, { start: s, duration: du }), g.motionSegs.filter(x => x.id !== seg.id))}
                          />
                        </div>
                      ))}
                      {g.motionSegs.length === 0 && <span className="dc-tl-lane-hint">未添加动作</span>}
                    </div>
                )}
                </div>
              </div>
            ))}
          </div>

          {/* scrub hover 幽灵指示线 */}
          {hoverT !== null && (
            <span className="dc-tl-ghost" style={{ left: TL_GUTTER + hoverT * pxPerSec }}>
              <i className="dc-tl-ghost-tag">{hoverT.toFixed(1)}s</i>
            </span>
          )}

          {/* 全高播放头（可拖拽，跨刻度尺与所有轨道行） */}
          <span
            className={`dc-tl-playhead${playing ? ' playing' : ''}`}
            style={{ left: TL_GUTTER + Math.min(now, visSecs) * pxPerSec }}
            onPointerDown={handleScrubDown}
          >
            <i className="dc-tl-ph-grab" />
            {scrubbing && <span className="dc-tl-bubble">{now.toFixed(1)}s</span>}
          </span>
      </div>

      {/* 轨道区右键菜单（复用视口右键菜单样式） */}
      {blkMenu && (
        <>
          <div
            className="dc-ctx-mask"
            onClick={() => setBlkMenu(null)}
            onContextMenu={e => { e.preventDefault(); setBlkMenu(null) }}
          />
          <div
            className="dc-ctx"
            style={{
              left: Math.min(blkMenu.x, getFixedViewport().width - 240),
              top: Math.min(blkMenu.y, getFixedViewport().height - 160),
            }}
          >
            {blkMenu.items.map((it, i) => it.sep ? (
              <div key={i} className="dc-pop-sep" />
            ) : (
              <button
                key={i}
                className={`dc-pop-item${it.danger ? ' danger' : ''}`}
                onClick={() => { setBlkMenu(null); it.fn() }}
              >
                {it.danger ? <Trash2 size={13} /> : <MousePointer2 size={13} />}
                {it.label}
              </button>
            ))}
          </div>
        </>
      )}
    </section>
  )
}

// === 通用弹出菜单（锚定在按钮下方） ===

function Popover({ children, onClose }: { children: React.ReactNode; onClose?: () => void }) {
  return (
    <div className="dc-pop" onPointerLeave={onClose}>
      {children}
    </div>
  )
}

// === 导播 Agent 占位面板 ===

// === Slider（Apple 风格） ===

function Slider({ label, value, min, max, step, onChange, unit }: {
  label: string
  value: number
  min: number
  max: number
  step: number
  onChange: (v: number) => void
  unit?: string
}) {
  const pct = max > min ? ((value - min) / (max - min)) * 100 : 0
  return (
    <div className="dc-slider">
      <div className="dc-slider-head">
        <span className="dc-slider-label">{label}</span>
        <span className="dc-slider-value">
          {value.toFixed(step < 1 ? 2 : 0)}
          {unit && <i className="unit">{unit}</i>}
        </span>
      </div>
      <div className="dc-slider-track">
        <span className="dc-slider-base" />
        <span className="dc-slider-fill" style={{ width: `${pct}%` }} />
        <input
          type="range"
          className="dc-slider-input"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={e => onChange(parseFloat(e.target.value))}
        />
      </div>
    </div>
  )
}

// === 可折叠分区（左栏检视器） ===

function Sec({ secKey, title, count, openMap, onToggle, forceOpen, children }: {
  secKey: string
  title: string
  count?: number
  openMap: Record<string, boolean>
  onToggle: (key: string) => void
  forceOpen?: boolean
  children: ReactNode
}) {
  const open = forceOpen || openMap[secKey] !== false
  return (
    <div className={`dc-sec${open ? ' open' : ''}`}>
      <button className="dc-sec-head" onClick={() => onToggle(secKey)} aria-expanded={open}>
        <span className="dc-sec-title">{title}</span>
        {count !== undefined && <span className="dc-sec-count">{count}</span>}
        <ChevronDown size={12} className="dc-sec-chev" />
      </button>
      {open && <div className="dc-sec-inner">{children}</div>}
    </div>
  )
}

// === 白膜渲染覆盖（灰模）===
// 遍历场景把模型材质替换为白色灰模；跳过 Grid/线条/阴影地面/TransformControls 手柄，退出时恢复
function WhiteClayOverride() {
  const scene = useThree((s) => s.scene)
  useEffect(() => {
    const white = new THREE.MeshStandardMaterial({ color: '#f0f0f0', roughness: 0.9, metalness: 0.04 })
    const list: { mesh: THREE.Mesh; mat: THREE.Material | THREE.Material[] }[] = []
    scene.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (!mesh.isMesh || !mesh.visible) return
      const m = mesh.material as THREE.Material | undefined
      if (!m) return
      const anyM = m as any
      // Grid(shader)、线条、点、阴影地面（ShadowMaterial）保持原样
      if (anyM.isShaderMaterial || anyM.isLineBasicMaterial || anyM.isPointsMaterial || anyM.isShadowMaterial) return
      // 跳过 TransformControls 手柄 / 辅助对象
      if (/gizmo|helper/i.test(mesh.name) || (mesh.userData && mesh.userData.noOverride)) return
      let cur: THREE.Object3D | null = mesh.parent
      while (cur) {
        if ((cur as any).isTransformControls || (cur as any).isHelper) break
        cur = cur.parent
      }
      if (cur) return
      list.push({ mesh, mat: mesh.material })
      mesh.material = white.clone()
    })
    return () => {
      for (const { mesh, mat } of list) mesh.material = mat
      white.dispose()
    }
  }, [scene])
  return null
}

// === Main Component ===

// 路由入口：导演台整体状态跟随关联分镜 ——
// 切换 shotId 时以 key 重挂载整个控制台，左栏/时间线/场景存档全部按该分镜的键重新加载
export default function DirectorConsole() {
  const { eid } = useParams<{ projectId: string; eid: string }>()
  const [searchParams] = useSearchParams()
  const shotId = searchParams.get('shotId')
  return <DirectorConsoleInner key={`${eid}-${shotId || 'shared'}`} />
}

function DirectorConsoleInner() {
  const { projectId, eid } = useParams<{ projectId: string; eid: string }>()
  const [searchParams] = useSearchParams()
  const shotId = searchParams.get('shotId')
  const navigate = useNavigate()

  // 每个分镜独立的存档键；未关联时退回剧集级共享键（旧行为）
  const legacyKey = `director-scene-${eid}`
  const storageKey = shotId ? `${legacyKey}-shot-${shotId}` : legacyKey
  // 首次关联分镜的一次性迁移：该分镜尚无存档且存在旧版剧集级共享数据 → 以共享数据为起点（写入走 storageKey，之后各自独立演化）
  const loadKey = shotId && !localStorage.getItem(storageKey) && localStorage.getItem(legacyKey) ? legacyKey : storageKey

  // --- 关联分镜切换：每个分镜的导演台状态独立，顶部下拉选择后导航 → key 重挂载 ---
  const [shots, setShots] = useState<{ id: number; title?: string; sortOrder: number }[]>([])
  const [shotMenuOpen, setShotMenuOpen] = useState(false)
  useEffect(() => {
    if (!eid) return
    api<any>('/api/workshop/episodes/' + eid + '/shots')
      .then(raw => {
        const list: any[] = Array.isArray(raw) ? raw : raw?.items || raw?.data || []
        setShots(list.map(s => ({ id: s.id, title: s.title, sortOrder: s.sortOrder ?? 0 })).sort((a, b) => a.sortOrder - b.sortOrder))
      })
      .catch(() => {})
  }, [eid])
  const currentShot = shots.find(s => String(s.id) === shotId)
  const switchShot = (id: string | null) => {
    setShotMenuOpen(false)
    if (id === shotId) return
    navigate(`/workshop/${projectId}/episodes/${eid}/director${id ? `?shotId=${id}` : ''}`)
  }

  const [characters, setCharacters] = useState<CharacterData[]>(() => {
    try {
      const saved = localStorage.getItem(storageKey)
      if (saved) {
        const data = JSON.parse(saved)
        // 旧版场景数据缺 scale / animName / animSegments 字段，补齐缺省值避免渲染崩溃
        return (data.characters || []).map((c: any) => {
          // 旧段无 kind → 动作剪辑段
          const segs: AnimSegment[] | undefined = Array.isArray(c.animSegments)
            ? c.animSegments.map((s: any) => ({ ...s, kind: s.kind || 'motion' }))
            : undefined
          let animSegments = segs
          if (!animSegments) {
            // 旧版单动作 animName → 迁移为 0s 起的默认动作段
            if (c.animName) {
              animSegments = [{ id: genId(), kind: 'motion', clip: c.animName, start: 0, duration: 4 }]
            } else if (c.poseName && c.poseName !== '站立') {
              // 旧版顶层静态姿势 → 迁移为全程姿势段（与旧行为一致）
              const { id: _id, position: _p, rotation: _r, scale: _s, color: _c, label: _l, poseName: _pn, animName: _an, animSegments: _as, ...joints } = c
              animSegments = [{ id: genId(), kind: 'pose', poseName: c.poseName, joints, start: 0, duration: 7 }]
            } else {
              animSegments = []
            }
          }
          return {
            ...c,
            scale: typeof c.scale === 'number' ? c.scale : 1,
            animName: c.animName ?? null,
            animSegments,
          }
        })
      }
    } catch {}
    return []
  })

  const [props, setProps] = useState<PropData[]>(() => {
    try {
      const saved = localStorage.getItem(storageKey)
      if (saved) {
        const data = JSON.parse(saved)
        return (data.props || []).map((p: any) => ({
          ...p,
          motion: p.motion ?? null,
          // 旧版连续动作 motion → 迁移为 0s 起的默认动作段
          motionSegs: Array.isArray(p.motionSegs)
            ? p.motionSegs
            : p.motion
              ? [{ id: genId(), kind: p.motion, start: 0, duration: 4 }]
              : [],
        }))
      }
    } catch {}
    return []
  })
  const [selectedId, setSelectedId] = useState<string | null>(CAMERA_ID)
  const [focalLength, setFocalLength] = useState(50)
  // 机位静态位置（左栏控制；播放中由运镜轨道接管，播完复位回到此位置）
  const [camPos, setCamPos] = useState<[number, number, number]>(() => {
    try {
      const saved = localStorage.getItem(storageKey)
      if (saved) {
        const p = JSON.parse(saved).camPos
        if (Array.isArray(p) && p.length === 3 && p.every((n: any) => typeof n === 'number')) return [p[0], p[1], p[2]] as [number, number, number]
      }
    } catch {}
    return [0, 1.8, 5]
  })
  const [showGrid, setShowGrid] = useState(true)
  const [showGuide, setShowGuide] = useState(true)
  const [screenshotUrl, setScreenshotUrl] = useState<string | null>(null)
  const [flash, setFlash] = useState(false)
  const [saveToShot, setSaveToShot] = useState(!!shotId)
  const [saveLocal, setSaveLocal] = useState(true)
  const [saving, setSaving] = useState(false)
  const [saveToast, setSaveToast] = useState<string | null>(null)

  // 3D模型库相关状态
  const [modelObjects, setModelObjects] = useState<ModelObjectData[]>(() => {
    try {
      const saved = localStorage.getItem(loadKey)
      if (saved) {
        const data = JSON.parse(saved)
        // 旧数据缺 color 标识色，按顺序补齐
        return (data.modelObjects || []).map((m: any, i: number) => ({
          ...m,
          color: typeof m.color === 'string' ? m.color : CHARACTER_COLORS[i % CHARACTER_COLORS.length],
        }))
      }
    } catch {}
    return []
  })
  const [modelLibrary, setModelLibrary] = useState<ThreeDModelAsset[]>([])
  const [showModelPanel, setShowModelPanel] = useState(false)
  const [generating3D, setGenerating3D] = useState(false)
  const [gen3DStatus, setGen3DStatus] = useState('')
  const [gen3DImageFile, setGen3DImageFile] = useState<File | null>(null)
  const [gen3DImagePreview, setGen3DImagePreview] = useState<string | null>(null)
  const [gen3DName, setGen3DName] = useState('')
  const gen3DPollRef = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(() => {
    return () => {
      if (gen3DImagePreview && gen3DImagePreview.startsWith('blob:')) {
        URL.revokeObjectURL(gen3DImagePreview)
      }
    }
  }, [gen3DImagePreview])

  useEffect(() => {
    return () => {
      if (gen3DPollRef.current) {
        clearInterval(gen3DPollRef.current)
        gen3DPollRef.current = null
      }
    }
  }, [])

  const glRef = useRef<THREE.WebGLRenderer | null>(null)
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null)   // 机位相机：运镜轨道驱动
  const dirControlsRef = useRef<any>(null)                          // 导演视角漫游控制器（拖拽手柄时临时禁用）

  // 视角模式：director = 俯瞰全局看机位 gizmo（漫游观察）；camera = 机位取景器（纯预览）
  // 视口只读：所有机位/朝向控制集中在左栏，两种视角都只承担预览与观察
  // 初始位置调整：复位状态下选中元素/机位即出现 gizmo 手柄，3D 自由拖拽
  const [viewMode, setViewMode] = useState<'director' | 'camera'>('camera')

  // --- 运动参考状态 ---

  const [cameraTracks, setCameraTracks] = useState<CameraTrack[]>(() => {
    try {
      const saved = localStorage.getItem(storageKey)
      if (saved) return relinkStarts(JSON.parse(saved).cameraTracks || [])
    } catch {}
    return []
  })
  // 摇镜轨道（Pan/Tilt）：镜头朝向的时间线控制
  const [angleTracks, setAngleTracks] = useState<CameraAngleTrack[]>(() => {
    try {
      const saved = localStorage.getItem(loadKey)
      if (saved) return relinkStarts(JSON.parse(saved).angleTracks || [])
    } catch {}
    return []
  })
  const [elementTracks, setElementTracks] = useState<ElementTrack[]>(() => {
    try {
      const saved = localStorage.getItem(storageKey)
      if (saved) {
        // 旧版轨道缺 start 字段，默认从 0s 开始；加载时按串行规则归一化（消除空洞/重叠）
        return relinkElementStarts(((JSON.parse(saved).elementTracks || []) as any[]).map(t => ({
          ...t,
          start: typeof t.start === 'number' ? t.start : 0,
        })))
      }
    } catch {}
    return []
  })
  const [drawing, setDrawing] = useState<DrawState | null>(null)
  const [playing, setPlaying] = useState(false)
  const [tlExpanded, setTlExpanded] = useState(false)
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; kind: 'empty' | 'element'; elementId?: string } | null>(null)
  const [capsuleOpen, setCapsuleOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState<null | 'camTrack' | 'panTrack' | 'elTrack' | 'pose' | 'propMotion'>(null)
  const [jointOpen, setJointOpen] = useState<string | null>(null)
  // 左栏检视器分区折叠状态（undefined 默认展开）
  const [openSecs, setOpenSecs] = useState<Record<string, boolean>>({})
  const toggleSec = (key: string) => setOpenSecs(s => ({ ...s, [key]: !(s[key] !== false) }))

  const timeRef = useRef(0)
  const playingRef = useRef(false)
  const needsApplyRef = useRef(false)
  const groupMap = useRef(new Map<string, THREE.Object3D>())
  const rDownRef = useRef<{ x: number; y: number } | null>(null)
  const elementHitRef = useRef<string | null>(null)

  // Xbot 内嵌动作剪辑列表（idle/walk/run 等，无需额外素材）
  const xbotGltf = useGLTF(XBOT_MODEL_URL)
  const availableClips = useMemo(
    () => ((xbotGltf.animations || []) as THREE.AnimationClip[]).map(c => c.name),
    [xbotGltf],
  )

  // 时间线总时长（含所有轨道与动作段的结束点）
  const duration = useMemo(() => {
    let end = 0
    cameraTracks.forEach(t => { end = Math.max(end, t.start + t.duration) })
    angleTracks.forEach(t => { end = Math.max(end, t.start + t.duration) })
    elementTracks.forEach(t => { end = Math.max(end, t.start + t.duration) })
    characters.forEach(c => (c.animSegments || []).forEach(s => { end = Math.max(end, s.start + s.duration) }))
    props.forEach(p => (p.motionSegs || []).forEach(s => { end = Math.max(end, s.start + s.duration) }))
    return end
  }, [cameraTracks, angleTracks, elementTracks, characters, props])

  const charSegsById = useMemo(() => {
    const map = new Map<string, AnimSegment[]>()
    characters.forEach(c => map.set(c.id, c.animSegments || []))
    return map
  }, [characters])

  // --- 场景状态持久化 ---
  useEffect(() => {
    const data = { characters, props, modelObjects, cameraTracks, angleTracks, elementTracks, camPos, focalLength }
    try {
      localStorage.setItem(storageKey, JSON.stringify(data))
    } catch {}
  }, [characters, props, modelObjects, cameraTracks, angleTracks, elementTracks, camPos, focalLength, storageKey])

  // 机位位置：左栏修改后立即应用到机位相机（非播放时；不触发轨道应用，播放时经 viewMoved 重锚定 → 重演完整运镜）
  useEffect(() => {
    if (playingRef.current) return
    const cam = cameraRef.current
    if (cam) cam.position.set(camPos[0], camPos[1], camPos[2])
  }, [camPos])

  // 机位相机的初始位置（仅挂载时使用，后续变化走上面的 effect，避免播放中被 prop 覆盖）
  const initialCamPos = useRef<[number, number, number]>([...camPos] as [number, number, number]).current

  // --- Add / Delete ---

  const addCharacter = () => {
    const idx = characters.length % CHARACTER_COLORS.length
    const newChar: CharacterData = {
      id: genId(),
      position: [0, 0, 0],
      rotation: 0,
      scale: 1,
      color: CHARACTER_COLORS[idx],
      label: `人物 ${characters.length + 1}`,
      poseName: '站立',
      animName: null,
      ...DEFAULT_POSE,
    }
    setCharacters(prev => [...prev, newChar])
    setSelectedId(newChar.id)
  }

  const addProp = () => {
    const newProp: PropData = {
      id: genId(),
      type: 'box',
      position: [0, 0.25, 0],
      scale: [0.5, 0.5, 0.5],
      rotation: 0,
      color: '#8b5cf6',
      label: `道具 ${props.filter(p => p.type === 'box').length + 1}`,
    }
    setProps(prev => [...prev, newProp])
    setSelectedId(newProp.id)
  }

  const addWall = () => {
    const newWall: PropData = {
      id: genId(),
      type: 'wall',
      position: [0, 1, -3],
      scale: [4, 2, 0.1],
      rotation: 0,
      color: '#1a1a1a',
      label: `墙面 ${props.filter(p => p.type === 'wall').length + 1}`,
    }
    setProps(prev => [...prev, newWall])
    setSelectedId(newWall.id)
  }

  const deleteElement = (id: string) => {
    setCharacters(prev => prev.filter(c => c.id !== id))
    setProps(prev => prev.filter(p => p.id !== id))
    setModelObjects(prev => prev.filter(m => m.id !== id))
    setElementTracks(prev => prev.filter(t => t.targetId !== id))
    if (selectedId === id) setSelectedId(null)
  }

  const resetScene = () => {
    setCharacters([])
    setProps([])
    setModelObjects([])
    setCameraTracks([])
    setElementTracks([])
    setSelectedId(null)
    localStorage.removeItem(storageKey)
  }

  // --- 复制元素（出现在原元素旁） ---

  const copyElement = (id: string) => {
    const char = characters.find(c => c.id === id)
    if (char) {
      const copy: CharacterData = {
        ...char,
        id: genId(),
        position: [char.position[0] + 0.7, char.position[1], char.position[2] + 0.3],
        label: `${char.label} 副本`,
      }
      setCharacters(prev => [...prev, copy])
      setSelectedId(copy.id)
      return
    }
    const prop = props.find(p => p.id === id)
    if (prop) {
      const copy: PropData = {
        ...prop,
        id: genId(),
        position: [prop.position[0] + 0.7, prop.position[1], prop.position[2] + 0.3],
        label: `${prop.label} 副本`,
      }
      setProps(prev => [...prev, copy])
      setSelectedId(copy.id)
      return
    }
    const obj = modelObjects.find(m => m.id === id)
    if (obj) {
      const copy: ModelObjectData = {
        ...obj,
        id: genId(),
        position: [obj.position[0] + 0.7, obj.position[1], obj.position[2] + 0.3],
        label: `${obj.label} 副本`,
        // 副本换下一标识色，便于区分同类模型
        color: CHARACTER_COLORS[(modelObjects.length + 1) % CHARACTER_COLORS.length],
      }
      setModelObjects(prev => [...prev, copy])
      setSelectedId(copy.id)
    }
  }

  // --- 3D Model Library ---

  const fetchModelLibrary = useCallback(async () => {
    try {
      const models = await api<ThreeDModelAsset[]>('/api/library/3d-models')
      setModelLibrary(models)
    } catch (err) {
      console.error('Failed to fetch 3D models:', err)
    }
  }, [])

  useEffect(() => {
    fetchModelLibrary()
  }, [fetchModelLibrary])

  // --- 姿态 Agent：实时预览 + 用户姿态库（用户级，仅导演台内使用） ---

  interface UserPoseItem {
    id: number
    name: string
    params: string | Record<string, number>
    description?: string | null
  }

  const [agentPreview, setAgentPreview] = useState<{ charId: string; joints: PreviewJoints } | null>(null)
  const [userPoses, setUserPoses] = useState<UserPoseItem[]>([])

  const fetchUserPoses = useCallback(async () => {
    try {
      const poses = await api<UserPoseItem[]>('/api/workshop/poses')
      setUserPoses(poses)
    } catch (err) {
      console.error('Failed to fetch user poses:', err)
    }
  }, [])

  useEffect(() => {
    fetchUserPoses()
  }, [fetchUserPoses])

  // 选中元素变化或开始播放时清除 Agent 预览（预览是编辑态临时注入）
  useEffect(() => {
    setAgentPreview(null)
  }, [selectedId])
  useEffect(() => {
    if (playing) setAgentPreview(null)
  }, [playing])

  /** 姿态注入预览：作用于当前选中人物 */
  const handlePosePreview = useCallback((joints: PreviewJoints) => {
    setAgentPreview(prev => {
      const charId = prev?.charId ?? selectedId ?? ''
      if (!charId) return prev
      return { charId, joints }
    })
  }, [selectedId])

  /** 保存到姿态库 */
  const savePoseToLibrary = useCallback(async (name: string, joints: PreviewJoints, description?: string) => {
    await api('/api/workshop/poses', {
      method: 'POST',
      body: JSON.stringify({ name, params: joints, description: description || '' }),
    })
    await fetchUserPoses()
    setSaveToast('姿态已保存到姿态库')
    setTimeout(() => setSaveToast(null), 3000)
  }, [fetchUserPoses])

  /** agent-chat 适配器（agentKind=pose：LLM 问答澄清 → 返回 14 关节参数） */
  const agentPoseChat = useCallback(async (payload: DirectorAgentChatPayload): Promise<DirectorAgentChatResult> => {
    return await api<DirectorAgentChatResult>('/api/workshop/agent-chat', {
      method: 'POST',
      body: JSON.stringify({ ...payload, agentKind: 'pose' }),
    })
  }, [])


  // 项目3D素材
  const [projectModelAssets, setProjectModelAssets] = useState<ThreeDModelAsset[]>([])

  const fetchProjectModelAssets = useCallback(async () => {
    if (!projectId) return
    try {
      const assets = await api<any>(`/api/workshop/projects/${projectId}/assets`)
      const list = Array.isArray(assets) ? assets : (assets?.items || assets?.data || [])
      setProjectModelAssets(list.filter((a: any) => a.category === 'THREE_D_MODEL'))
    } catch (err) {
      console.error('Failed to fetch project model assets:', err)
    }
  }, [projectId])

  useEffect(() => {
    fetchProjectModelAssets()
  }, [fetchProjectModelAssets])

  // 合并模型列表：项目素材优先，去重
  const allModels = useMemo(() => {
    const map = new Map<number, ThreeDModelAsset>()
    projectModelAssets.forEach(m => map.set(m.id, m))
    modelLibrary.forEach(m => {
      if (!map.has(m.id)) map.set(m.id, m)
    })
    return Array.from(map.values())
  }, [projectModelAssets, modelLibrary])

  // 从 URL 参数获取要自动摆放的模型
  useEffect(() => {
    const modelAssetId = searchParams.get('modelAssetId')
    if (!modelAssetId) return
    // 等待模型库加载完成后查找匹配的模型
    if (modelLibrary.length === 0) return
    const asset = modelLibrary.find((m) => String(m.id) === modelAssetId)
    if (asset) {
      addModelToScene(asset)
      // 清除 URL 参数，避免刷新时重复添加
      window.history.replaceState({}, '', window.location.pathname)
    }
  }, [searchParams, modelLibrary])

  const addModelToScene = (asset: ThreeDModelAsset) => {
    const newObj: ModelObjectData = {
      id: genId(),
      name: asset.name,
      modelUrl: `/api/files/${asset.fileRef}`,
      position: [0, 0, 0],
      rotation: 0,
      scale: 1,
      label: asset.name,
      // 标识色轮转：同款模型的不同实例用不同颜色区分
      color: CHARACTER_COLORS[modelObjects.length % CHARACTER_COLORS.length],
    }
    setModelObjects(prev => [...prev, newObj])
    setSelectedId(newObj.id)
    setShowModelPanel(false)
  }

  const updateModelObject = (id: string, updates: Partial<ModelObjectData>) => {
    setModelObjects(prev => prev.map(m => m.id === id ? { ...m, ...updates } : m))
  }

  const handleGen3DImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setGen3DImageFile(file)
    setGen3DImagePreview(URL.createObjectURL(file))
  }

  const submitGenerate3D = async () => {
    if (!gen3DImageFile) return
    setGenerating3D(true)
    setGen3DStatus('上传参考图...')

    try {
      // 1. 上传参考图
      const uploaded: any = await uploadFile(
        '/api/library/assets/upload?name=3d-ref&category=OTHER',
        gen3DImageFile,
        'file',
      )

      // 2. 创建3D生成任务
      setGen3DStatus('提交生成任务...')
      const job = await api<any>('/api/library/3d-models/generate', {
        method: 'POST',
        body: JSON.stringify({
          referenceImageRefs: [uploaded.fileRef],
          name: gen3DName || '3D模型',
          tags: [],
        }),
      })

      // 3. 轮询任务状态
      setGen3DStatus('生成中（约1-5分钟）...')
      const jobId = job.id
      if (gen3DPollRef.current) {
        clearInterval(gen3DPollRef.current)
        gen3DPollRef.current = null
      }
      const pollInterval = setInterval(async () => {
        try {
          const jobStatus = await api<any>(`/api/workshop/jobs/${jobId}`)
          if (jobStatus.status === 'SUCCEEDED') {
            clearInterval(pollInterval)
            if (gen3DPollRef.current === pollInterval) gen3DPollRef.current = null
            setGen3DStatus('生成完成！')
            await fetchModelLibrary()
            setTimeout(() => {
              setGenerating3D(false)
              setGen3DStatus('')
              setGen3DImageFile(null)
              setGen3DImagePreview(null)
              setGen3DName('')
            }, 1500)
          } else if (jobStatus.status === 'FAILED') {
            clearInterval(pollInterval)
            if (gen3DPollRef.current === pollInterval) gen3DPollRef.current = null
            setGen3DStatus(jobStatus.failureLabel || '生成失败')
            setTimeout(() => {
              setGenerating3D(false)
              setGen3DStatus('')
            }, 3000)
          } else {
            setGen3DStatus(`生成中... (${jobStatus.status})`)
          }
        } catch (err) {
          console.error('Poll error:', err)
        }
      }, 5000)
      gen3DPollRef.current = pollInterval
    } catch (err) {
      setGen3DStatus('失败: ' + (err instanceof Error ? err.message : '未知错误'))
      setTimeout(() => {
        setGenerating3D(false)
        setGen3DStatus('')
      }, 3000)
    }
  }

  // --- Update helpers ---

  const updateCharacter = (id: string, updates: Partial<CharacterData>) => {
    setCharacters(prev => prev.map(c => c.id === id ? { ...c, ...updates } : c))
  }

  const updateProp = (id: string, updates: Partial<PropData>) => {
    setProps(prev => prev.map(p => p.id === id ? { ...p, ...updates } : p))
  }

  // 添加动作段：接在该人物最后一段之后
  const addCharSeg = (charId: string, clipName: string) => {
    setCharacters(prev => prev.map(c => {
      if (c.id !== charId) return c
      const segs = c.animSegments || []
      const start = segs.reduce((m, s) => Math.max(m, s.start + s.duration), 0)
      return {
        ...c,
        animSegments: [...segs, { id: genId(), kind: 'motion', clip: clipName, start, duration: 3 }],
      }
    }))
  }

  // 添加静态姿势段：姿势即不随时间变化的动作，同样接在末段之后
  const addPoseSeg = (charId: string, pose: { name: string; joints: PoseJoints }) => {
    setCharacters(prev => prev.map(c => {
      if (c.id !== charId) return c
      const segs = c.animSegments || []
      const start = segs.reduce((m, s) => Math.max(m, s.start + s.duration), 0)
      return {
        ...c,
        animSegments: [...segs, { id: genId(), kind: 'pose', poseName: pose.name, joints: { ...pose.joints }, start, duration: 3 }],
      }
    }))
  }

  const updateCharSeg = (charId: string, segId: string, patch: Partial<AnimSegment>) => {
    setCharacters(prev => prev.map(c => c.id !== charId ? c : {
      ...c,
      animSegments: (c.animSegments || []).map(s => s.id === segId ? { ...s, ...patch } : s),
    }))
  }

  const removeCharSeg = (charId: string, segId: string) => {
    setCharacters(prev => prev.map(c => c.id !== charId ? c : {
      ...c,
      animSegments: (c.animSegments || []).filter(s => s.id !== segId),
    }))
  }

  // 道具动作段 CRUD
  const addPropSeg = (propId: string, kind: 'spin' | 'bob') => {
    setProps(prev => prev.map(p => {
      if (p.id !== propId) return p
      const segs = p.motionSegs || []
      const start = segs.reduce((m, s) => Math.max(m, s.start + s.duration), 0)
      return { ...p, motionSegs: [...segs, { id: genId(), kind, start, duration: 3 }] }
    }))
  }

  const updatePropSeg = (propId: string, segId: string, patch: Partial<PropMotionSeg>) => {
    setProps(prev => prev.map(p => p.id !== propId ? p : {
      ...p,
      motionSegs: (p.motionSegs || []).map(s => s.id === segId ? { ...s, ...patch } : s),
    }))
  }

  const removePropSeg = (propId: string, segId: string) => {
    setProps(prev => prev.map(p => p.id !== propId ? p : {
      ...p,
      motionSegs: (p.motionSegs || []).filter(s => s.id !== segId),
    }))
  }

  // --- 相机轨道 CRUD ---

  const addPresetCamTrack = (meta: CamMotionMeta) => {
    setCameraTracks(prev => relinkStarts([...prev, {
      id: genId(),
      mode: 'preset',
      presetKey: meta.key,
      duration: meta.defaultDuration,
      easing: 'easeInOut',
      start: 0,
    }]))
    setMenuOpen(null)
  }

  const startCamDraw = () => {
    setMenuOpen(null)
    const cam = cameraRef.current
    setDrawing({
      kind: 'camera',
      points: [],
      camHeight: cam ? cam.position.y : 1.8,
    })
  }

  const updateCamTrack = (id: string, patch: Partial<CameraTrack>) => {
    setCameraTracks(prev => relinkStarts(prev.map(t => (t.id === id ? { ...t, ...patch } : t))))
  }

  const removeCamTrack = (id: string) => {
    setCameraTracks(prev => relinkStarts(prev.filter(t => t.id !== id)))
  }

  // 调整运动块在串行队列中的先后顺序（-1 上移 / +1 下移），后续块自动重排
  const moveCamTrack = (id: string, dir: -1 | 1) => {
    setCameraTracks(prev => {
      const i = prev.findIndex(t => t.id === id)
      const j = i + dir
      if (i < 0 || j < 0 || j >= prev.length) return prev
      const next = [...prev]
      ;[next[i], next[j]] = [next[j], next[i]]
      return relinkStarts(next)
    })
  }

  // --- 摇镜轨道（Pan/Tilt）CRUD ---

  // 添加摇镜预设：从机位相机实时朝向读基准角（与 facingAt 的"摇镜未生效前回退机头指向"一致），
  // 再把预设的相对角度烘焙成绝对起止角。pan 终点允许超出 ±180（保持 lerp 转向最短路径正确）
  const addAngleTrack = (kind = 'hold') => {
    const cam = cameraRef.current
    let yaw = 0
    let pitch = 0
    if (cam) {
      const e = new THREE.Euler().setFromQuaternion(cam.quaternion, 'YXZ')
      yaw = wrapYaw180(THREE.MathUtils.radToDeg(e.y))
      pitch = clampTilt(THREE.MathUtils.radToDeg(e.x))
    }
    const label = ANGLE_PRESETS.find(p => p.key === kind && p.key !== 'lookAt')?.label
    const track: CameraAngleTrack = {
      id: genId(),
      start: 0,
      duration: 3,
      mode: kind === 'lookAt' ? 'lookAt' : 'fixed',
      targetId: '',
      pan: kind === 'panLeft' ? [yaw, yaw + ANGLE_PAN_STEP]
        : kind === 'panRight' ? [yaw, yaw - ANGLE_PAN_STEP]
        : [yaw, yaw],
      tilt: kind === 'tiltUp' ? [pitch, clampTilt(pitch + ANGLE_TILT_STEP)]
        : kind === 'tiltDown' ? [pitch, clampTilt(pitch - ANGLE_TILT_STEP)]
        : [pitch, pitch],
      roll: [0, 0],
      easing: 'easeInOut',
      label,
    }
    setAngleTracks(prev => relinkStarts([...prev, track]))
  }

  const updateAngleTrack = (id: string, patch: Partial<CameraAngleTrack>) => {
    setAngleTracks(prev => relinkStarts(prev.map(t => (t.id === id ? { ...t, ...patch } : t))))
  }

  const removeAngleTrack = (id: string) => {
    setAngleTracks(prev => relinkStarts(prev.filter(t => t.id !== id)))
  }

  // 摇镜轨道块排序（-1 上移 / +1 下移）
  const moveAngleTrack = (id: string, dir: -1 | 1) => {
    setAngleTracks(prev => {
      const i = prev.findIndex(t => t.id === id)
      const j = i + dir
      if (i < 0 || j < 0 || j >= prev.length) return prev
      const next = [...prev]
      ;[next[i], next[j]] = [next[j], next[i]]
      return relinkStarts(next)
    })
  }

  // --- 元素轨道 CRUD ---

  const startElementDraw = (mode: 'line' | 'path') => {
    if (!selectedId) return
    setMenuOpen(null)
    setDrawing({ kind: 'element', targetId: selectedId, single: mode === 'line', points: [] })
  }

  const updateElTrack = (id: string, patch: Partial<ElementTrack>) => {
    setElementTracks(prev => relinkElementStarts(prev.map(t => (t.id === id ? { ...t, ...patch } : t))))
  }

  const removeElTrack = (id: string) => {
    setElementTracks(prev => relinkElementStarts(prev.filter(t => t.id !== id)))
  }

  // 元素轨道块排序（-1 上移 / +1 下移），仅在同一对象内移动
  const moveElTrack = (id: string, dir: -1 | 1) => {
    setElementTracks(prev => {
      const i = prev.findIndex(t => t.id === id)
      const j = i + dir
      if (i < 0 || j < 0 || j >= prev.length) return prev
      if (prev[i].targetId !== prev[j].targetId) return prev
      const next = [...prev]
      ;[next[i], next[j]] = [next[j], next[i]]
      return relinkElementStarts(next)
    })
  }

  const elementTracksOf = (id: string) => elementTracks.filter(t => t.targetId === id)

  // --- 航点绘制 ---

  const handleGroundPick = (x: number, z: number) => {
    if (!drawing) return
    const points = [...drawing.points, [x, z] as [number, number]]
    if (drawing.kind === 'element' && drawing.single) {
      finishElementDraw([...points])
      return
    }
    setDrawing({ ...drawing, points })
  }

  const finishElementDraw = (points: [number, number][]) => {
    if (!drawing || drawing.kind !== 'element' || !drawing.targetId) return
    const char = characters.find(c => c.id === drawing.targetId)
    const prop = props.find(p => p.id === drawing.targetId)
    const obj = modelObjects.find(m => m.id === drawing.targetId)
    const start: [number, number] | null = char
      ? [char.position[0], char.position[2]]
      : prop
        ? [prop.position[0], prop.position[2]]
        : obj
          ? [obj.position[0], obj.position[2]]
          : null
    if (!start || points.length === 0) {
      setDrawing(null)
      return
    }
    const path = [start, ...points]
    const dist = path.reduce((acc, p, i) => {
      if (i === 0) return 0
      const q = path[i - 1]
      return acc + Math.hypot(p[0] - q[0], p[1] - q[1])
    }, 0)
    setElementTracks(prev => relinkElementStarts([...prev, {
      id: genId(),
      targetId: drawing.targetId!,
      mode: drawing.single ? 'line' : 'path',
      path,
      duration: Math.max(2, Math.min(15, Math.round(dist / 1.2 * 10) / 10 || 3)),
      easing: 'easeInOut',
      start: 0,
    }]))
    setDrawing(null)
  }

  const finishCamDraw = () => {
    if (!drawing || drawing.kind !== 'camera') return
    if (drawing.points.length < 2) {
      setDrawing(null)
      return
    }
    setCameraTracks(prev => relinkStarts([...prev, {
      id: genId(),
      mode: 'manual',
      path: drawing.points,
      camHeight: drawing.camHeight ?? 1.8,
      duration: Math.max(3, Math.min(15, drawing.points.length * 1.2)),
      easing: 'easeInOut',
      start: 0,
    }]) as CameraTrack[])
    setDrawing(null)
  }

  // --- 播放控制 ---

  // 复位状态标记：仅在复位后（指针归零 + 元素回摆位）允许 gizmo 拖拽初始位置；播放/暂停/拖动进度均锁定
  const [isResetState, setIsResetState] = useState(true)

  // 暂停：停在当前帧，不归零、不复位（再次播放从当前指针处继续）
  const stopPlayback = useCallback(() => {
    playingRef.current = false
    needsApplyRef.current = true
    setPlaying(false)
  }, [])

  const startPlayback = () => {
    if (duration <= 0) return
    // 播完停在末尾后再次播放 → 从头重播；否则从当前指针处继续
    if (timeRef.current >= duration - 1e-6) timeRef.current = 0
    needsApplyRef.current = true
    playingRef.current = true
    setIsResetState(false)
    setPlaying(true)
  }

  // 复位：从左栏数据直接还原（数据是唯一事实来源，与播放过程无关）
  // 元素回摆位、机位回 camPos/焦距，朝向由摇镜轨道在 t=0 的起点姿态接管（手动复位按钮 / 播放自然结束共用）
  const resetToEditState = useCallback(() => {
    playingRef.current = false
    setPlaying(false)
    timeRef.current = 0
    // 元素复位到摆位状态（位置 / 朝向），清除播放期间的轨迹采样残留
    const restore = (id: string, x: number, y: number, z: number, rot: number) => {
      const g = groupMap.current.get(id)
      if (!g) return
      g.position.set(x, y, z)
      g.rotation.y = toRad(rot)
    }
    characters.forEach(c => restore(c.id, c.position[0], c.position[1] ?? 0, c.position[2], c.rotation))
    props.forEach(p => restore(p.id, p.position[0], p.position[1], p.position[2], p.rotation))
    modelObjects.forEach(m => restore(m.id, m.position[0], m.position[1], m.position[2], 0))
    // 机位复位到初始位置与焦距
    const cam = cameraRef.current
    if (cam) {
      cam.position.set(camPos[0], camPos[1], camPos[2])
      cam.fov = focalLengthToFov(focalLength)
      cam.updateProjectionMatrix()
    }
    // 应用 t=0 全量状态：摇镜轨道起点姿态 / 元素轨迹起点 / 相机轨道起点
    needsApplyRef.current = true
    setIsResetState(true)
  }, [characters, props, modelObjects, camPos, focalLength])

  const scrubTo = (v: number) => {
    timeRef.current = v
    needsApplyRef.current = true
    setIsResetState(false)
  }

  // --- 导出运动参考视频 ---
  // 录制机位取景（16:9 内接裁剪，与截图一致）：自动播放一遍全时间线，播完自动保存 WebM
  const [exporting, setExporting] = useState(false)
  const recordingRef = useRef(false)
  /* 白膜渲染模式：模型材质统一覆盖为白色灰模 */
  const [whiteMode, setWhiteMode] = useState(false)
  /* 保存提示（保存到分镜后短暂展示） */
  const [savedTip, setSavedTip] = useState<string | null>(null)

  /* 导出运动参考视频：opts.saveToShot 时录制结束上传并关联到当前分镜 */
  const exportVideo = (opts?: { saveToShot?: boolean }) => {
    if (duration <= 0 || exporting || !glRef.current) return
    const saveToShot = !!opts?.saveToShot
    // 运动参考使用机位取景画面
    if (viewMode !== 'camera') setViewMode('camera')
    // 从初始状态开始录制
    resetToEditState()
    setExporting(true)
    recordingRef.current = true

    const src = glRef.current.domElement
    const out = document.createElement('canvas')
    out.width = 1280
    out.height = 720
    const ctx = out.getContext('2d')!

    const mime = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']
      .find(m => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)) || ''
    const recorder = new MediaRecorder(out.captureStream(30), mime ? { mimeType: mime, videoBitsPerSecond: 8_000_000 } : undefined)
    const chunks: Blob[] = []
    recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data) }
    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: 'video/webm' })
      const url = URL.createObjectURL(blob)
      const finish = (tip: string) => {
        setExporting(false)
        recordingRef.current = false
        setSavedTip(tip)
        setTimeout(() => setSavedTip(null), 4000)
      }
      if (saveToShot && shotId && projectId) {
        const file = new File([blob], `director-white-${Date.now()}.webm`, { type: 'video/webm' })
        uploadFile(
          `/api/workshop/projects/${projectId}/assets/upload?name=导演台白膜参考&category=OTHER&shotId=${shotId}`,
          file,
          'file',
        )
          .then((asset: any) =>
            api(`/api/workshop/shots/${shotId}/import-assets`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ assetIds: [asset.id] }),
            }),
          )
          .then(() => finish('白膜视频已保存到分镜素材'))
          .catch(() => {
            const a = document.createElement('a')
            a.href = url
            a.download = `motion-ref-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.webm`
            a.click()
            finish('保存失败，已改为下载本地')
          })
          .finally(() => setTimeout(() => URL.revokeObjectURL(url), 5000))
      } else {
        const a = document.createElement('a')
        a.href = url
        a.download = `motion-ref-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.webm`
        a.click()
        setTimeout(() => URL.revokeObjectURL(url), 5000)
        setExporting(false)
        recordingRef.current = false
      }
    }

    // 等视角切换渲染生效（两帧）后启动录制
    requestAnimationFrame(() => requestAnimationFrame(() => {
      // 16:9 内接裁剪区（与 captureScreenshot 相同算法）
      const w = src.width
      const h = src.height
      const targetRatio = 16 / 9
      let cw: number, ch: number, cx: number, cy: number
      if (w / h > targetRatio) { ch = h; cw = h * targetRatio; cx = (w - cw) / 2; cy = 0 }
      else { cw = w; ch = w / targetRatio; cx = 0; cy = (h - ch) / 2 }

      recorder.start()
      timeRef.current = 0
      needsApplyRef.current = true
      playingRef.current = true
      setPlaying(true)

      const loop = () => {
        if (!recordingRef.current) return
        ctx.drawImage(src, cx, cy, cw, ch, 0, 0, out.width, out.height)
        // Player 播完分支：指针归零 + playing=false（自动复位）→ 停录
        if (!playingRef.current && timeRef.current === 0) {
          recorder.stop()
          return
        }
        requestAnimationFrame(loop)
      }
      requestAnimationFrame(loop)
    }))
  }

  // --- 右键菜单 ---

  const openCtxMenu = (e: { clientX: number; clientY: number; preventDefault: () => void }, elementId?: string) => {
    e.preventDefault()
    setCtxMenu({
      x: toFixedCoord(e.clientX),
      y: toFixedCoord(e.clientY),
      kind: elementId ? 'element' : 'empty',
      elementId,
    })
  }

  // 视口级右键：区分"点按"（开菜单）与"拖动"（相机平移）
  const handleViewportContextMenu = (e: React.MouseEvent) => {
    if (elementHitRef.current) {
      // 已由元素级 handler 处理
      elementHitRef.current = null
      return
    }
    const down = rDownRef.current
    if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) {
      return // 右键拖动 = 平移相机，不弹菜单
    }
    openCtxMenu(e)
  }

  const handleElementContextMenu = (e: any, elementId: string) => {
    elementHitRef.current = elementId
    const down = rDownRef.current
    if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) {
      return
    }
    openCtxMenu(e, elementId)
  }

  // Esc：取消绘制 / 关闭菜单
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setDrawing(null)
      setCtxMenu(null)
      setMenuOpen(null)
      setCapsuleOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // 播放时自动接管：绘制状态强制退出
  useEffect(() => {
    if (playing) setDrawing(null)
  }, [playing])

  // --- 初始位置 gizmo 拖拽 ---
  // 选中即手柄（仅复位状态 + 导演视角）：拖拽结果写回初始位置，播放中手柄不渲染
  const gizmoTarget = useMemo<THREE.Object3D | null>(() => {
    if (!selectedId) return null
    if (selectedId === CAMERA_ID) return cameraRef.current
    return groupMap.current.get(selectedId) ?? null
  }, [selectedId, camPos, characters, props, modelObjects, playing])

  // 移动机位初始位置：手绘相机路径随之前移（路径起点与摆位保持一致，复位基线才正确）
  const moveCameraTo = useCallback((pos: [number, number, number]) => {
    const dx = pos[0] - camPos[0]
    const dy = pos[1] - camPos[1]
    const dz = pos[2] - camPos[2]
    setCamPos(pos)
    if (dx || dy || dz) {
      setCameraTracks(prev => prev.map(t => (
        t.mode === 'manual' && t.path
          ? { ...t, path: t.path.map(pt => [pt[0] + dx, pt[1] + dz] as [number, number]), camHeight: (t.camHeight ?? 1.8) + dy }
          : t
      )))
    }
  }, [camPos])

  // 移动元素初始位置：该元素的轨迹路径随之前移（XZ）
  const moveElementTo = useCallback((id: string, pos: [number, number, number]) => {
    const cur = characters.find(c => c.id === id) ?? props.find(p => p.id === id) ?? modelObjects.find(m => m.id === id)
    const dx = cur ? pos[0] - cur.position[0] : 0
    const dz = cur ? pos[2] - cur.position[2] : 0
    setCharacters(prev => prev.map(c => (c.id === id ? { ...c, position: pos } : c)))
    setProps(prev => prev.map(p => (p.id === id ? { ...p, position: pos } : p)))
    setModelObjects(prev => prev.map(m => (m.id === id ? { ...m, position: pos } : m)))
    if (dx || dz) {
      setElementTracks(prev => prev.map(t => (
        t.targetId === id ? { ...t, path: t.path.map(pt => [pt[0] + dx, pt[1] + dz] as [number, number]) } : t
      )))
    }
  }, [characters, props, modelObjects])

  const handleGizmoChange = useCallback(() => {
    const obj = gizmoTarget
    if (!obj) return
    const p = obj.position
    if (selectedId === CAMERA_ID) {
      moveCameraTo([p.x, p.y, p.z])
    } else if (selectedId) {
      moveElementTo(selectedId, [p.x, p.y, p.z])
    }
  }, [gizmoTarget, selectedId, moveCameraTo, moveElementTo])

  // --- Camera ---

  const updateFocalLength = (fl: number) => {
    setFocalLength(fl)
    if (cameraRef.current) {
      cameraRef.current.fov = focalLengthToFov(fl)
      cameraRef.current.updateProjectionMatrix()
    }
  }

  // --- Screenshot ---

  const captureScreenshot = () => {
    if (!glRef.current) return
    const src = glRef.current.domElement
    const w = src.width
    const h = src.height

    const targetRatio = 16 / 9
    const currentRatio = w / h
    let cropW: number, cropH: number, cropX: number, cropY: number

    if (currentRatio > targetRatio) {
      cropH = h
      cropW = h * targetRatio
      cropX = (w - cropW) / 2
      cropY = 0
    } else {
      cropW = w
      cropH = w / targetRatio
      cropX = 0
      cropY = (h - cropH) / 2
    }

    const exportCanvas = document.createElement('canvas')
    exportCanvas.width = cropW
    exportCanvas.height = cropH
    const ctx = exportCanvas.getContext('2d')!
    ctx.drawImage(src, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH)

    setScreenshotUrl(exportCanvas.toDataURL('image/png'))
    setFlash(true)
    setTimeout(() => setFlash(false), 300)
  }

  const dataUrlToFile = (dataUrl: string, filename: string): File => {
    const arr = dataUrl.split(',')
    const mime = arr[0].match(/:(.*?);/)![1]
    const bstr = atob(arr[1])
    const u8 = new Uint8Array(bstr.length)
    for (let i = 0; i < bstr.length; i++) u8[i] = bstr.charCodeAt(i)
    return new File([u8], filename, { type: mime })
  }

  const confirmSave = async () => {
    if (!screenshotUrl) return
    setSaving(true)
    const toastMsgs: string[] = []

    try {
      if (saveLocal) {
        const link = document.createElement('a')
        link.download = `composition-shot-${eid}-${Date.now()}.png`
        link.href = screenshotUrl
        link.click()
        toastMsgs.push('已下载到本地')
      }

      if (saveToShot && shotId && projectId) {
        const file = dataUrlToFile(screenshotUrl, `director-ref-${Date.now()}.png`)
        const asset: any = await uploadFile(
          `/api/workshop/projects/${projectId}/assets/upload?name=导演台构图参考&category=OTHER`,
          file,
          'file',
        )
        await api(`/api/workshop/shots/${shotId}/import-assets`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ assetIds: [asset.id] }),
        })
        toastMsgs.push('已保存到分镜素材')
      }

      if (toastMsgs.length === 0) toastMsgs.push('请至少选择一种保存方式')
      setSaveToast(toastMsgs.join('，'))
      setTimeout(() => setSaveToast(null), 3000)
      setScreenshotUrl(null)
    } catch (err) {
      setSaveToast('保存失败: ' + (err instanceof Error ? err.message : '未知错误'))
      setTimeout(() => setSaveToast(null), 3000)
    } finally {
      setSaving(false)
    }
  }

  // --- Selected object ---

  const selectedChar = characters.find(c => c.id === selectedId)
  const selectedProp = props.find(p => p.id === selectedId)
  const selectedModelObj = modelObjects.find(m => m.id === selectedId)

  // === Render ===

  return (
    <div
      style={{ display: 'flex', flexDirection: 'column', height: '125vh', background: 'var(--bg-primary)' }}
    >
      {/* Top bar */}
      <header style={headerStyle}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button
            className="btn btn-ghost"
            onClick={() => navigate(`/workshop/${projectId}`)}
            style={{ gap: 6, fontSize: 13 }}
          >
            <ArrowLeft size={16} />
            返回工作台
          </button>
          <div style={{ width: 1, height: 20, background: 'var(--border-default)' }} />
          <span style={{ fontSize: 14, fontWeight: 600 }}>3D导演台</span>
          <div className="dc-menu-anchor pop-left">
            <button
              className="btn btn-secondary"
              style={{ gap: 6, fontSize: 12 }}
              onClick={() => setShotMenuOpen(v => !v)}
            >
              <Clapperboard size={14} />
              {currentShot
                ? `分镜 ${shots.indexOf(currentShot) + 1}：${currentShot.title || '（无标题）'}`
                : shotId ? `关联分镜 #${shotId}` : '未关联分镜'}
              <ChevronDown size={14} style={{ transform: shotMenuOpen ? 'rotate(180deg)' : undefined, transition: 'transform .15s' }} />
            </button>
            {shotMenuOpen && (
              <Popover onClose={() => setShotMenuOpen(false)}>
                <div className="dc-pop-title">切换分镜导演台（各分镜状态独立）</div>
                {shots.length === 0 && (
                  <div style={{ padding: '8px 9px', fontSize: 12, color: 'var(--text-muted)' }}>本集暂无分镜</div>
                )}
                {shots.map((s, i) => (
                  <button key={s.id} className="dc-pop-item" onClick={() => switchShot(String(s.id))}>
                    第 {i + 1} 镜 · {s.title || '（无标题）'}
                    {String(s.id) === shotId && <span className="mm">当前</span>}
                  </button>
                ))}
                {shotId && (
                  <button className="dc-pop-item" onClick={() => switchShot(null)}>
                    不关联分镜（使用共享导演台）
                  </button>
                )}
              </Popover>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div style={{ width: 1, height: 20, background: 'var(--border-default)' }} />
          <button className="btn btn-secondary" onClick={() => setShowGrid(!showGrid)} style={toggleBtnStyle(showGrid)}>
            <Grid3x3 size={16} />
            网格
          </button>
          <button className="btn btn-secondary" onClick={() => setShowGuide(!showGuide)} style={toggleBtnStyle(showGuide)}>
            <Maximize2 size={16} />
            构图线
          </button>
          <div style={{ width: 1, height: 20, background: 'var(--border-default)' }} />
          <button
            className="btn btn-secondary"
            onClick={() => exportVideo()}
            title="录制机位取景 16:9 画面，播放一遍自动保存 WebM"
            disabled={!cameraTracks.length && !angleTracks.length && !elementTracks.length}
            style={{ gap: 6, fontSize: 13, opacity: exporting ? 0.7 : 1, cursor: exporting ? 'wait' : 'pointer' }}
          >
            {exporting ? <Loader2 size={16} className="spin" /> : <Clapperboard size={16} />}
            {exporting ? '录制中…' : '导出参考视频'}
          </button>
          <button
            className="btn btn-secondary"
            onClick={() => setWhiteMode(!whiteMode)}
            style={toggleBtnStyle(whiteMode)}
            title="模型材质覆盖为白色灰模，便于观察运动"
          >
            <Palette size={16} />
            白膜
          </button>
          <button
            className="btn btn-secondary"
            onClick={() => {
              if (!whiteMode) setWhiteMode(true)
              exportVideo({ saveToShot: true })
            }}
            title="以白膜渲染录制 16:9 画面并保存到当前分镜素材"
            disabled={!cameraTracks.length && !angleTracks.length && !elementTracks.length}
            style={{ gap: 6, fontSize: 13, opacity: exporting ? 0.7 : 1, cursor: exporting ? 'wait' : 'pointer' }}
          >
            {exporting ? <Loader2 size={16} className="spin" /> : <Clapperboard size={16} />}
            {exporting ? '录制中…' : '导出白膜视频'}
          </button>
          {savedTip && <span style={{ fontSize: 12, color: 'var(--success)', marginLeft: 4, whiteSpace: 'nowrap' }}>{savedTip}</span>}
          <button className="btn btn-secondary" onClick={captureScreenshot} style={{ gap: 6, fontSize: 13 }}>
            <Camera size={16} />
            导出构图参考图
          </button>
        </div>
      </header>

      {/* Main area */}
      <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
        {/* 左栏：当前选中元素的检视器 */}
        <aside className="dc-side dc-side-left">

          {/* ===== 摄像机（选中摄像机时显示） ===== */}
          {selectedId === CAMERA_ID && (
            <>
              <Sec secKey="cam-basic" title="摄像机控制" openMap={openSecs} onToggle={toggleSec}>
              <Slider label="焦距" value={focalLength} min={14} max={135} step={1} unit="mm" onChange={updateFocalLength} />
              <Slider label="位置 X" value={camPos[0]} min={-12} max={12} step={0.1} unit="m" onChange={v => moveCameraTo([v, camPos[1], camPos[2]])} />
              <Slider label="位置 Y" value={camPos[1]} min={0.2} max={8} step={0.1} unit="m" onChange={v => moveCameraTo([camPos[0], v, camPos[2]])} />
              <Slider label="位置 Z" value={camPos[2]} min={-12} max={12} step={0.1} unit="m" onChange={v => moveCameraTo([camPos[0], camPos[1], v])} />
              </Sec>

          {/* 相机运动轨迹 */}
          <Sec
            secKey="cam-tracks"
            title="运动轨迹"
            count={cameraTracks.length}
            openMap={openSecs}
            onToggle={toggleSec}
            forceOpen={drawing?.kind === 'camera'}
          >
          {cameraTracks.map((tr, i) => {
            const isAxis = (tr.presetKey === 'dollyIn' || tr.presetKey === 'dollyOut') && tr.dollyRef === 'axis'
            const cfg = tr.mode === 'preset' ? (isAxis ? PRESET_AMOUNT_AXIS[tr.presetKey || ''] : PRESET_AMOUNT[tr.presetKey || '']) : undefined
            const amount = cfg ? (tr.amount ?? cfg.def) : 0
            return (
            <div className="dc-track-card" key={tr.id}>
              <div className="dc-track-head">
                <span className="dc-track-name">
                  {i + 1}. {tr.mode === 'manual' ? '手绘轨迹' : CAM_MOTIONS.find(m => m.key === tr.presetKey)?.label ?? '运镜'}
                </span>
                <button className="dc-track-x mv" onClick={() => moveCamTrack(tr.id, -1)} disabled={i === 0} title="上移（提前播放）"><ChevronUp size={12} /></button>
                <button className="dc-track-x mv" onClick={() => moveCamTrack(tr.id, 1)} disabled={i === cameraTracks.length - 1} title="下移（延后播放）"><ChevronDown size={12} /></button>
                <button className="dc-track-x" onClick={() => removeCamTrack(tr.id)} title="删除轨道"><X size={12} /></button>
              </div>
              <Slider label="时长" value={tr.duration} min={1} max={15} step={0.5} unit="s" onChange={v => updateCamTrack(tr.id, { duration: v })} />
              {cfg && (
                <>
                  <Slider label={cfg.label} value={amount} min={cfg.min} max={cfg.max} step={cfg.step} unit={cfg.unit} onChange={v => updateCamTrack(tr.id, { amount: v })} />
                  {(() => {
                    const dcfg = PRESET_DIRECTIONS[tr.presetKey || '']
                    if (!dcfg) return null
                    return (
                      <div className="dc-track-row">
                        <span>{dcfg.label}</span>
                        <select
                          className="dc-select"
                          value={tr.direction ?? dcfg.def}
                          onChange={e => updateCamTrack(tr.id, { direction: e.target.value })}
                          title={tr.presetKey === 'truck' ? '相对锚定瞬间的镜头朝向（摇镜/注视决定朝向，横移方向随之确定）' : undefined}
                        >
                          {dcfg.options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                        </select>
                      </div>
                    )
                  })()}
                  {(tr.presetKey === 'dollyIn' || tr.presetKey === 'dollyOut') && (
                    <div className="dc-track-row">
                      <span>路径</span>
                      <select
                        className="dc-select"
                        value={tr.dollyRef ?? 'target'}
                        onChange={e => {
                          const ref = e.target.value as 'target' | 'axis'
                          const c = ref === 'axis' ? PRESET_AMOUNT_AXIS[tr.presetKey || ''] : PRESET_AMOUNT[tr.presetKey || '']
                          updateCamTrack(tr.id, { dollyRef: ref, amount: c.def })
                        }}
                        title="沿镜头光轴 = 起播瞬间朝向直线推/拉（经典 dolly，米）；朝向目标点 = 冲向/退离参考点（%）"
                      >
                        <option value="axis">沿镜头光轴</option>
                        <option value="target">朝向目标点</option>
                      </select>
                    </div>
                  )}
                  <div className="dc-track-row">
                    <span>速度</span>
                    <span className="dc-speed">≈ {(amount / tr.duration).toFixed(1)} {cfg.speedUnit}</span>
                  </div>
                </>
              )}
              <div className="dc-track-row">
                <span>缓动</span>
                <select className="dc-select" value={tr.easing} onChange={e => updateCamTrack(tr.id, { easing: e.target.value as EasingKind })}>
                  {EASINGS.map(es => <option key={es.key} value={es.key}>{es.label}</option>)}
                </select>
              </div>
              {/* 运动参考点（纯几何）：环绕圆心 / 目标点式推拉的参考；朝向一律由摇镜轨道控制 */}
              {tr.mode === 'preset' && (tr.presetKey === 'orbit' || ((tr.presetKey === 'dollyIn' || tr.presetKey === 'dollyOut') && (tr.dollyRef ?? 'target') === 'target')) && (
                <div className="dc-track-row">
                  <span>{tr.presetKey === 'orbit' ? '环绕圆心' : '推拉目标'}</span>
                  <select
                    className="dc-select"
                    value={tr.lookTargetId ?? ''}
                    onChange={e => updateCamTrack(tr.id, { lookTargetId: e.target.value || undefined })}
                    title={tr.presetKey === 'orbit' ? '环绕轨迹的圆心（环绕的本质需要一个圆心）' : '推近/拉远的参考点'}
                  >
                    <option value="">场景中心</option>
                    {characters.map(c => <option key={c.id} value={c.id}>角色 · {c.label}</option>)}
                    {props.map(p => <option key={p.id} value={p.id}>道具 · {p.label}</option>)}
                    {modelObjects.map(o => <option key={o.id} value={o.id}>模型 · {o.label}</option>)}
                  </select>
                </div>
              )}
            </div>
            )
          })}
          {drawing?.kind === 'camera' ? (
            <div className="dc-tip">
              航点绘制中：在地面点击添加航点（至少 2 个），双击地面或点「结束」完成，Esc 取消
              <button className="dc-mini-btn" onClick={finishCamDraw}>结束绘制</button>
            </div>
          ) : (
            <div className="dc-menu-anchor">
              <button className="dc-add-card" onClick={() => setMenuOpen(menuOpen === 'camTrack' ? null : 'camTrack')}>
                <Plus size={13} />
                添加运动轨迹
              </button>
              {menuOpen === 'camTrack' && (
                <Popover onClose={() => setMenuOpen(null)}>
                  {CAM_MOTIONS.map(m => (
                    <button key={m.key} className="dc-pop-item" title={m.desc} onClick={() => addPresetCamTrack(m)}>
                      {m.label}
                      <span className="mm">{m.defaultDuration}s</span>
                    </button>
                  ))}
                  <div className="dc-pop-sep" />
                  <button className="dc-pop-item" onClick={startCamDraw}>
                    手绘轨迹
                    <span className="mm">航点式</span>
                  </button>
                </Popover>
              )}
            </div>
          )}
          </Sec>

          {/* 摇镜轨道（Pan/Tilt）：镜头朝向的时间线控制 */}
          <Sec
            secKey="cam-angle-tracks"
            title="摇镜 · 朝向轨道"
            count={angleTracks.length}
            openMap={openSecs}
            onToggle={toggleSec}
          >
          {angleTracks.map((tr, i) => (
            <div className="dc-track-card" key={tr.id}>
              <div className="dc-track-head">
                <span className="dc-track-name">{i + 1}. {tr.label || (tr.mode === 'lookAt' ? '注视跟随' : '固定朝向')}</span>
                <button className="dc-track-x mv" onClick={() => moveAngleTrack(tr.id, -1)} disabled={i === 0} title="上移（提前播放）"><ChevronUp size={12} /></button>
                <button className="dc-track-x mv" onClick={() => moveAngleTrack(tr.id, 1)} disabled={i === angleTracks.length - 1} title="下移（延后播放）"><ChevronDown size={12} /></button>
                <button className="dc-track-x" onClick={() => removeAngleTrack(tr.id)} title="删除轨道"><X size={12} /></button>
              </div>
              <Slider label="时长" value={tr.duration} min={1} max={15} step={0.5} unit="s" onChange={v => updateAngleTrack(tr.id, { duration: v })} />
              <div className="dc-track-row">
                <span>预设</span>
                <div className="dc-seg" title="注视：镜头始终看向目标（目标移动则跟随）；固定：按 Pan/Tilt 世界角度自由控制朝向变化">
                  <button
                    className={tr.mode === 'lookAt' ? 'active' : ''}
                    onClick={() => updateAngleTrack(tr.id, { mode: 'lookAt', label: undefined })}
                  >
                    注视跟随
                  </button>
                  <button
                    className={tr.mode === 'fixed' ? 'active' : ''}
                    onClick={() => updateAngleTrack(tr.id, { mode: 'fixed', label: undefined })}
                  >
                    固定朝向
                  </button>
                </div>
              </div>
              {tr.mode === 'lookAt' ? (
                <>
                  <div className="dc-track-row">
                    <span>注视目标</span>
                    <select
                      className="dc-select"
                      value={tr.targetId ?? ''}
                      onChange={e => updateAngleTrack(tr.id, { targetId: e.target.value || undefined })}
                      title="注视跟随必须指定对象；未选时该轨道不生效，朝向回落到运动轨迹的默认朝向"
                    >
                      <option value="">未选择（轨道不生效）</option>
                      {characters.map(c => <option key={c.id} value={c.id}>角色 · {c.label}</option>)}
                      {props.map(p => <option key={p.id} value={p.id}>道具 · {p.label}</option>)}
                      {modelObjects.map(o => <option key={o.id} value={o.id}>模型 · {o.label}</option>)}
                    </select>
                  </div>
                  {!tr.targetId && <div className="dc-tip">注视跟随未选目标，此轨道暂不生效；想锁定朝向请用「固定朝向」预设</div>}
                </>
              ) : (
                <>
                  <div className="dc-track-row">
                    <span title="水平摇镜角：绕世界竖直轴，0° = 朝 -Z">水平 Pan</span>
                    <span className="dc-pair">
                      <input className="dc-num" type="number" min={-180} max={180} step={1} value={tr.pan[0]} onChange={e => updateAngleTrack(tr.id, { pan: [Number(e.target.value) || 0, tr.pan[1]] })} />
                      <i>→</i>
                      <input className="dc-num" type="number" min={-180} max={180} step={1} value={tr.pan[1]} onChange={e => updateAngleTrack(tr.id, { pan: [tr.pan[0], Number(e.target.value) || 0] })} />
                      <em>°</em>
                    </span>
                  </div>
                  <div className="dc-track-row">
                    <span title="俯仰角：正 = 抬头，负 = 低头">俯仰 Tilt</span>
                    <span className="dc-pair">
                      <input className="dc-num" type="number" min={-89} max={89} step={1} value={tr.tilt[0]} onChange={e => updateAngleTrack(tr.id, { tilt: [Number(e.target.value) || 0, tr.tilt[1]] })} />
                      <i>→</i>
                      <input className="dc-num" type="number" min={-89} max={89} step={1} value={tr.tilt[1]} onChange={e => updateAngleTrack(tr.id, { tilt: [tr.tilt[0], Number(e.target.value) || 0] })} />
                      <em>°</em>
                    </span>
                  </div>
                </>
              )}
              <div className="dc-track-row">
                <span title="绕光轴的滚转角（荷兰角）：画面倾斜度">自转 Roll</span>
                <span className="dc-pair">
                  <input className="dc-num" type="number" min={-45} max={45} step={1} value={tr.roll[0]} onChange={e => updateAngleTrack(tr.id, { roll: [Number(e.target.value) || 0, tr.roll[1]] })} />
                  <i>→</i>
                  <input className="dc-num" type="number" min={-45} max={45} step={1} value={tr.roll[1]} onChange={e => updateAngleTrack(tr.id, { roll: [tr.roll[0], Number(e.target.value) || 0] })} />
                  <em>°</em>
                </span>
              </div>
              <div className="dc-track-row">
                <span>缓动</span>
                <select className="dc-select" value={tr.easing} onChange={e => updateAngleTrack(tr.id, { easing: e.target.value as EasingKind })}>
                  {EASINGS.map(es => <option key={es.key} value={es.key}>{es.label}</option>)}
                </select>
              </div>
            </div>
          ))}
          <div className="dc-menu-anchor">
            <button className="dc-add-card" onClick={() => setMenuOpen(menuOpen === 'panTrack' ? null : 'panTrack')}>
              <Plus size={13} />
              添加摇镜轨道
            </button>
            {menuOpen === 'panTrack' && (
              <Popover onClose={() => setMenuOpen(null)}>
                <div className="dc-pop-title">摇镜预设（以当前机头朝向为基准）</div>
                {ANGLE_PRESETS.map(p => (
                  <button key={p.key} className="dc-pop-item" title={p.desc} onClick={() => { addAngleTrack(p.key); setMenuOpen(null) }}>
                    {p.label}
                    <span className="mm">{p.hint}</span>
                  </button>
                ))}
              </Popover>
            )}
          </div>
          </Sec>
            </>
          )}

          {!selectedId && (
            <div className="dc-empty">
              在画面或时间线中选中元素<br />编辑属性与运动<br />右键画面可新建人物 / 道具 / 墙面
            </div>
          )}

          {/* --- 人物 --- */}
          {selectedChar && (
            <>
              <Sec secKey="char-basic" title={`人物 · ${selectedChar.label}`} openMap={openSecs} onToggle={toggleSec}>
              <Slider label="位置 X" value={selectedChar.position[0]} min={-10} max={10} step={0.1} onChange={v => moveElementTo(selectedChar.id, [v, selectedChar.position[1], selectedChar.position[2]])} />
              <Slider label="位置 Z" value={selectedChar.position[2]} min={-10} max={10} step={0.1} onChange={v => moveElementTo(selectedChar.id, [selectedChar.position[0], selectedChar.position[1], v])} />
              <Slider label="朝向" value={selectedChar.rotation} min={-180} max={180} step={1} unit="°" onChange={v => updateCharacter(selectedChar.id, { rotation: v })} />
              <Slider label="大小" value={selectedChar.scale} min={0.3} max={3} step={0.05} unit="x" onChange={v => updateCharacter(selectedChar.id, { scale: v })} />
              </Sec>

              {/* 人物运动轨迹 */}
              <Sec
                secKey="char-tracks"
                title="运动轨迹"
                count={elementTracksOf(selectedChar.id).length}
                openMap={openSecs}
                onToggle={toggleSec}
                forceOpen={drawing?.kind === 'element' && drawing.targetId === selectedChar.id}
              >
              {elementTracksOf(selectedChar.id).map(tr => {
                const allIdx = elementTracks.findIndex(t => t.id === tr.id)
                const prevSame = allIdx > 0 && elementTracks[allIdx - 1].targetId === tr.targetId
                const nextSame = allIdx < elementTracks.length - 1 && elementTracks[allIdx + 1].targetId === tr.targetId
                return (
                <div className="dc-track-card" key={tr.id}>
                  <div className="dc-track-head">
                    <span className="dc-track-name">{tr.mode === 'line' ? '直线移动' : '路径移动'}</span>
                    <button className="dc-track-x mv" onClick={() => moveElTrack(tr.id, -1)} disabled={!prevSame} title="上移（提前播放）"><ChevronUp size={12} /></button>
                    <button className="dc-track-x mv" onClick={() => moveElTrack(tr.id, 1)} disabled={!nextSame} title="下移（延后播放）"><ChevronDown size={12} /></button>
                    <button className="dc-track-x" onClick={() => removeElTrack(tr.id)} title="删除轨道"><X size={12} /></button>
                  </div>
                  <Slider label="时长" value={tr.duration} min={1} max={15} step={0.5} unit="s" onChange={v => updateElTrack(tr.id, { duration: v })} />
                  <div className="dc-track-row">
                    <span>缓动</span>
                    <select className="dc-select" value={tr.easing} onChange={e => updateElTrack(tr.id, { easing: e.target.value as EasingKind })}>
                      {EASINGS.map(es => <option key={es.key} value={es.key}>{es.label}</option>)}
                    </select>
                  </div>
                </div>
              )})}
              {drawing?.kind === 'element' && drawing.targetId === selectedChar.id ? (
                <div className="dc-tip">
                  {drawing.single ? '点击地面选择移动终点' : '在地面点击添加航点，双击或点「结束」完成'}
                  {!drawing.single && (
                    <button className="dc-mini-btn" onClick={() => finishElementDraw(drawing.points)}>结束</button>
                  )}
                </div>
              ) : (
                <div className="dc-menu-anchor">
                  <button className="dc-add-card" onClick={() => setMenuOpen(menuOpen === 'elTrack' ? null : 'elTrack')}>
                    <Plus size={13} />
                    添加运动轨迹
                  </button>
                  {menuOpen === 'elTrack' && (
                    <Popover onClose={() => setMenuOpen(null)}>
                      <button className="dc-pop-item" onClick={() => startElementDraw('line')}>
                        直线移动
                        <span className="mm">点击终点</span>
                      </button>
                      <button className="dc-pop-item" onClick={() => startElementDraw('path')}>
                        手绘路径
                        <span className="mm">航点式</span>
                      </button>
                    </Popover>
                  )}
                </div>
              )}

              </Sec>

              {/* 人物姿态编排：动作剪辑与静态姿势统一为段时间线上的段 */}
              <Sec
                secKey="char-pose"
                title="姿态编排"
                count={(selectedChar.animSegments || []).length}
                openMap={openSecs}
                onToggle={toggleSec}
              >
              {(selectedChar.animSegments || []).map((seg, i) => {
                const isPose = seg.kind === 'pose'
                const name = isPose ? (seg.poseName || '姿势') : (CLIP_LABELS[seg.clip || ''] || seg.clip)
                const joints = seg.joints || DEFAULT_POSE
                return (
                  <div className="dc-track-card" key={seg.id}>
                    <div className="dc-track-head">
                      <span className="dc-track-name">{i + 1}. {name}</span>
                      <button className="dc-track-x" onClick={() => removeCharSeg(selectedChar.id, seg.id)} title="删除该段"><X size={12} /></button>
                    </div>
                    <Slider label="时长" value={seg.duration} min={0.5} max={15} step={0.5} unit="s" onChange={v => updateCharSeg(selectedChar.id, seg.id, { duration: v })} />
                    {isPose && (
                      <>
                        <button className="dc-mini-btn full" onClick={() => setJointOpen(jointOpen === seg.id ? null : seg.id)}>
                          {jointOpen === seg.id ? '收起关节微调' : '展开关节微调'}
                        </button>
                        {jointOpen === seg.id && (
                          <div style={{ marginTop: 8 }}>
                            <Slider label="身体前倾" value={joints.bodyTilt} min={-30} max={60} step={1} unit="°" onChange={v => updateCharSeg(selectedChar.id, seg.id, { joints: { ...joints, bodyTilt: v } })} />
                            <Slider label="下蹲高度" value={joints.bodyHeight} min={-0.8} max={0.2} step={0.05} onChange={v => updateCharSeg(selectedChar.id, seg.id, { joints: { ...joints, bodyHeight: v } })} />
                            <Slider label="头部左右" value={joints.headY} min={-90} max={90} step={1} unit="°" onChange={v => updateCharSeg(selectedChar.id, seg.id, { joints: { ...joints, headY: v } })} />
                            <Slider label="头部俯仰" value={joints.headX} min={-45} max={45} step={1} unit="°" onChange={v => updateCharSeg(selectedChar.id, seg.id, { joints: { ...joints, headX: v } })} />
                            <Slider label="左臂外展" value={joints.lShoulderZ} min={0} max={180} step={1} unit="°" onChange={v => updateCharSeg(selectedChar.id, seg.id, { joints: { ...joints, lShoulderZ: v } })} />
                            <Slider label="左臂前后" value={joints.lShoulderX} min={-60} max={120} step={1} unit="°" onChange={v => updateCharSeg(selectedChar.id, seg.id, { joints: { ...joints, lShoulderX: v } })} />
                            <Slider label="左肘弯曲" value={joints.lElbow} min={0} max={150} step={1} unit="°" onChange={v => updateCharSeg(selectedChar.id, seg.id, { joints: { ...joints, lElbow: v } })} />
                            <Slider label="右臂外展" value={joints.rShoulderZ} min={0} max={180} step={1} unit="°" onChange={v => updateCharSeg(selectedChar.id, seg.id, { joints: { ...joints, rShoulderZ: v } })} />
                            <Slider label="右臂前后" value={joints.rShoulderX} min={-60} max={120} step={1} unit="°" onChange={v => updateCharSeg(selectedChar.id, seg.id, { joints: { ...joints, rShoulderX: v } })} />
                            <Slider label="右肘弯曲" value={joints.rElbow} min={0} max={150} step={1} unit="°" onChange={v => updateCharSeg(selectedChar.id, seg.id, { joints: { ...joints, rElbow: v } })} />
                            <Slider label="左腿前后" value={joints.lHipX} min={-100} max={60} step={1} unit="°" onChange={v => updateCharSeg(selectedChar.id, seg.id, { joints: { ...joints, lHipX: v } })} />
                            <Slider label="左膝弯曲" value={joints.lKnee} min={0} max={130} step={1} unit="°" onChange={v => updateCharSeg(selectedChar.id, seg.id, { joints: { ...joints, lKnee: v } })} />
                            <Slider label="右腿前后" value={joints.rHipX} min={-100} max={60} step={1} unit="°" onChange={v => updateCharSeg(selectedChar.id, seg.id, { joints: { ...joints, rHipX: v } })} />
                            <Slider label="右膝弯曲" value={joints.rKnee} min={0} max={130} step={1} unit="°" onChange={v => updateCharSeg(selectedChar.id, seg.id, { joints: { ...joints, rKnee: v } })} />
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )
              })}
              <div className="dc-menu-anchor">
                <button className="dc-add-card" onClick={() => setMenuOpen(menuOpen === 'pose' ? null : 'pose')}>
                  <Plus size={13} />
                  添加姿态段
                </button>
                {menuOpen === 'pose' && (
                  <Popover onClose={() => setMenuOpen(null)}>
                    {availableClips.length > 0 && (
                      <>
                        <div className="dc-pop-title">动作剪辑（随时间运动）</div>
                        {availableClips.map(name => (
                          <button key={name} className="dc-pop-item" onClick={() => { addCharSeg(selectedChar.id, name); setMenuOpen(null) }}>
                            {CLIP_LABELS[name] || name}
                            <span className="mm">接末段</span>
                          </button>
                        ))}
                        <div className="dc-pop-sep" />
                      </>
                    )}
                    <div className="dc-pop-title">静态姿势（定格，不随时间变化）</div>
                    <div className="dc-pose-grid dc-pose-grid-pop">
                      {POSE_PRESETS.map(pose => (
                        <button
                          key={pose.name}
                          className="dc-pose-btn"
                          onClick={() => { addPoseSeg(selectedChar.id, pose); setMenuOpen(null) }}
                          title={pose.name}
                        >
                          <span className="dc-pose-emoji">{pose.emoji}</span>
                          <span className="dc-pose-name">{pose.name}</span>
                        </button>
                      ))}
                    </div>
                    {userPoses.length > 0 && (
                      <>
                        <div className="dc-pop-sep" />
                        <div className="dc-pop-title">我的姿态库（Agent 生成 · 跨项目可用）</div>
                        <div className="dc-pose-grid dc-pose-grid-pop">
                          {userPoses.map(p => {
                            const joints = parseUserPoseJoints(p.params)
                            if (!joints) return null
                            return (
                              <button
                                key={p.id}
                                className="dc-pose-btn"
                                onClick={() => { addPoseSeg(selectedChar.id, { name: p.name, joints }); setMenuOpen(null) }}
                                title={p.description || p.name}
                              >
                                <span className="dc-pose-emoji">✨</span>
                                <span className="dc-pose-name">{p.name}</span>
                              </button>
                            )
                          })}
                        </div>
                      </>
                    )}
                  </Popover>
                )}
              </div>
              </Sec>
            </>
          )}

          {/* --- 道具 / 墙面 --- */}
          {selectedProp && (
            <>
              <Sec secKey="prop-basic" title={`${selectedProp.type === 'wall' ? '墙面' : '道具'} · ${selectedProp.label}`} openMap={openSecs} onToggle={toggleSec}>
              <Slider label="位置 X" value={selectedProp.position[0]} min={-10} max={10} step={0.1} onChange={v => moveElementTo(selectedProp.id, [v, selectedProp.position[1], selectedProp.position[2]])} />
              <Slider label="位置 Y" value={selectedProp.position[1]} min={0} max={5} step={0.1} onChange={v => moveElementTo(selectedProp.id, [selectedProp.position[0], v, selectedProp.position[2]])} />
              <Slider label="位置 Z" value={selectedProp.position[2]} min={-10} max={10} step={0.1} onChange={v => moveElementTo(selectedProp.id, [selectedProp.position[0], selectedProp.position[1], v])} />
              <Slider label="宽度" value={selectedProp.scale[0]} min={0.1} max={10} step={0.1} onChange={v => updateProp(selectedProp.id, { scale: [v, selectedProp.scale[1], selectedProp.scale[2]] })} />
              <Slider label="高度" value={selectedProp.scale[1]} min={0.1} max={10} step={0.1} onChange={v => updateProp(selectedProp.id, { scale: [selectedProp.scale[0], v, selectedProp.scale[2]] })} />
              <Slider label="深度" value={selectedProp.scale[2]} min={0.1} max={10} step={0.1} onChange={v => updateProp(selectedProp.id, { scale: [selectedProp.scale[0], selectedProp.scale[1], v] })} />
              <Slider label="旋转" value={selectedProp.rotation} min={-180} max={180} step={1} unit="°" onChange={v => updateProp(selectedProp.id, { rotation: v })} />
              </Sec>

              <Sec
                secKey="prop-tracks"
                title="运动轨迹"
                count={elementTracksOf(selectedProp.id).length}
                openMap={openSecs}
                onToggle={toggleSec}
                forceOpen={drawing?.kind === 'element' && drawing.targetId === selectedProp.id}
              >
              {elementTracksOf(selectedProp.id).map(tr => (
                <div className="dc-track-card" key={tr.id}>
                  <div className="dc-track-head">
                    <span className="dc-track-name">{tr.mode === 'line' ? '直线移动' : '路径移动'}</span>
                    <button className="dc-track-x" onClick={() => removeElTrack(tr.id)} title="删除轨道"><X size={12} /></button>
                  </div>
                  <Slider label="时长" value={tr.duration} min={1} max={15} step={0.5} unit="s" onChange={v => updateElTrack(tr.id, { duration: v })} />
                  <div className="dc-track-row">
                    <span>缓动</span>
                    <select className="dc-select" value={tr.easing} onChange={e => updateElTrack(tr.id, { easing: e.target.value as EasingKind })}>
                      {EASINGS.map(es => <option key={es.key} value={es.key}>{es.label}</option>)}
                    </select>
                  </div>
                </div>
              ))}
              {drawing?.kind === 'element' && drawing.targetId === selectedProp.id ? (
                <div className="dc-tip">
                  {drawing.single ? '点击地面选择移动终点' : '在地面点击添加航点，双击或点「结束」完成'}
                  {!drawing.single && (
                    <button className="dc-mini-btn" onClick={() => finishElementDraw(drawing.points)}>结束</button>
                  )}
                </div>
              ) : (
                <div className="dc-menu-anchor">
                  <button className="dc-add-card" onClick={() => setMenuOpen(menuOpen === 'elTrack' ? null : 'elTrack')}>
                    <Plus size={13} />
                    添加运动轨迹
                  </button>
                  {menuOpen === 'elTrack' && (
                    <Popover onClose={() => setMenuOpen(null)}>
                      <button className="dc-pop-item" onClick={() => startElementDraw('line')}>
                        直线移动
                        <span className="mm">点击终点</span>
                      </button>
                      <button className="dc-pop-item" onClick={() => startElementDraw('path')}>
                        手绘路径
                        <span className="mm">航点式</span>
                      </button>
                    </Popover>
                  )}
                </div>
              )}

              </Sec>

              {selectedProp.type === 'box' && (
                <Sec secKey="prop-motion" title="动作编排" count={(selectedProp.motionSegs || []).length} openMap={openSecs} onToggle={toggleSec}>
                  {/* 道具动作段（时间线编排） */}
                  {(selectedProp.motionSegs || []).map((seg, i) => (
                    <div className="dc-track-card" key={seg.id}>
                      <div className="dc-track-head">
                        <span className="dc-track-name">{i + 1}. {seg.kind === 'spin' ? '旋转' : '浮动'}</span>
                        <button className="dc-track-x" onClick={() => removePropSeg(selectedProp.id, seg.id)} title="删除动作段"><X size={12} /></button>
                      </div>
                      <Slider label="时长" value={seg.duration} min={0.5} max={15} step={0.5} unit="s" onChange={v => updatePropSeg(selectedProp.id, seg.id, { duration: v })} />
                    </div>
                  ))}
                  <div className="dc-menu-anchor">
                    <button className="dc-add-card" onClick={() => setMenuOpen(menuOpen === 'propMotion' ? null : 'propMotion')}>
                      <Plus size={13} />
                      添加动作段
                    </button>
                    {menuOpen === 'propMotion' && (
                      <Popover onClose={() => setMenuOpen(null)}>
                        <button className="dc-pop-item" onClick={() => { addPropSeg(selectedProp.id, 'spin'); setMenuOpen(null) }}>旋转<span className="mm">整2圈</span></button>
                        <button className="dc-pop-item" onClick={() => { addPropSeg(selectedProp.id, 'bob'); setMenuOpen(null) }}>浮动<span className="mm">2周期</span></button>
                      </Popover>
                    )}
                  </div>
                </Sec>
              )}
            </>
          )}

          {/* --- 3D 模型 --- */}
          {selectedModelObj && (
            <>
              <Sec secKey="model-basic" title={`模型 · ${selectedModelObj.label}`} openMap={openSecs} onToggle={toggleSec}>
              <Slider label="位置 X" value={selectedModelObj.position[0]} min={-10} max={10} step={0.1} onChange={v => moveElementTo(selectedModelObj.id, [v, selectedModelObj.position[1], selectedModelObj.position[2]])} />
              <Slider label="位置 Z" value={selectedModelObj.position[2]} min={-10} max={10} step={0.1} onChange={v => moveElementTo(selectedModelObj.id, [selectedModelObj.position[0], selectedModelObj.position[1], v])} />
              <Slider label="朝向" value={selectedModelObj.rotation} min={-180} max={180} step={1} unit="°" onChange={v => updateModelObject(selectedModelObj.id, { rotation: v })} />
              <div className="dc-field-label" style={{ marginTop: 8 }}>大小预设</div>
              <div className="dc-chip-row">
                {[0.5, 1, 1.5, 2, 3].map(s => (
                  <button
                    key={s}
                    className={`dc-chip${Math.abs(selectedModelObj.scale - s) < 0.01 ? ' active' : ''}`}
                    onClick={() => updateModelObject(selectedModelObj.id, { scale: s })}
                  >
                    {s}x
                  </button>
                ))}
              </div>
              <Slider label="精确缩放" value={selectedModelObj.scale} min={0.1} max={10} step={0.05} unit="x" onChange={v => updateModelObject(selectedModelObj.id, { scale: v })} />
              </Sec>

              <Sec
                secKey="model-tracks"
                title="运动轨迹"
                count={elementTracksOf(selectedModelObj.id).length}
                openMap={openSecs}
                onToggle={toggleSec}
                forceOpen={drawing?.kind === 'element' && drawing.targetId === selectedModelObj.id}
              >
              {elementTracksOf(selectedModelObj.id).map(tr => (
                <div className="dc-track-card" key={tr.id}>
                  <div className="dc-track-head">
                    <span className="dc-track-name">{tr.mode === 'line' ? '直线移动' : '路径移动'}</span>
                    <button className="dc-track-x" onClick={() => removeElTrack(tr.id)} title="删除轨道"><X size={12} /></button>
                  </div>
                  <Slider label="时长" value={tr.duration} min={1} max={15} step={0.5} unit="s" onChange={v => updateElTrack(tr.id, { duration: v })} />
                  <div className="dc-track-row">
                    <span>缓动</span>
                    <select className="dc-select" value={tr.easing} onChange={e => updateElTrack(tr.id, { easing: e.target.value as EasingKind })}>
                      {EASINGS.map(es => <option key={es.key} value={es.key}>{es.label}</option>)}
                    </select>
                  </div>
                </div>
              ))}
              {drawing?.kind === 'element' && drawing.targetId === selectedModelObj.id ? (
                <div className="dc-tip">
                  {drawing.single ? '点击地面选择移动终点' : '在地面点击添加航点，双击或点「结束」完成'}
                  {!drawing.single && (
                    <button className="dc-mini-btn" onClick={() => finishElementDraw(drawing.points)}>结束</button>
                  )}
                </div>
              ) : (
                <div className="dc-menu-anchor">
                  <button className="dc-add-card" onClick={() => setMenuOpen(menuOpen === 'elTrack' ? null : 'elTrack')}>
                    <Plus size={13} />
                    添加运动轨迹
                  </button>
                  {menuOpen === 'elTrack' && (
                    <Popover onClose={() => setMenuOpen(null)}>
                      <button className="dc-pop-item" onClick={() => startElementDraw('line')}>
                        直线移动
                        <span className="mm">点击终点</span>
                      </button>
                      <button className="dc-pop-item" onClick={() => startElementDraw('path')}>
                        手绘路径
                        <span className="mm">航点式</span>
                      </button>
                    </Popover>
                  )}
                </div>
              )}
              </Sec>
            </>
          )}
        </aside>

        {/* 3D Viewport */}
        <main className="dc-workspace">
          <div
            className="dc-viewport"
            onContextMenu={handleViewportContextMenu}
            onPointerDown={(e) => {
              if (e.button === 2) rDownRef.current = { x: e.clientX, y: e.clientY }
            }}
          >
            <Canvas
              shadows
              gl={{ preserveDrawingBuffer: true, antialias: true }}
              onCreated={({ gl }) => { glRef.current = gl }}
              onPointerMissed={() => setSelectedId(null)}
              style={{ background: '#141416' }}
            >
            <Suspense fallback={null}>
            {/* 机位相机：运镜轨道驱动的拍摄机位（机位视角下作为渲染相机） */}
            <PerspectiveCamera
              makeDefault={viewMode === 'camera'}
              ref={(c) => {
                if (c && cameraRef.current !== c) {
                  cameraRef.current = c as THREE.PerspectiveCamera
                }
              }}
              fov={focalLengthToFov(50)}
              position={initialCamPos}
              near={0.1}
              far={100}
            />
            {/* 导演观察相机：俯瞰全局的漫游视角 */}
            <PerspectiveCamera makeDefault={viewMode === 'director'} position={[7, 5, 7]} fov={45} near={0.1} far={200} />
            {/* 场景背景与雾效（截图时背景随 WebGL buffer 一并输出） */}
            <color attach="background" args={['#141416']} />
            <fog attach="fog" args={['#141416', 16, 46]} />

            {/* Lights */}
            <ambientLight intensity={0.35} />
            <hemisphereLight args={['#5a5a6a', '#17171c', 0.55]} />
            <directionalLight
              position={[5, 10, 5]}
              intensity={1.1}
              castShadow
              shadow-mapSize-width={2048}
              shadow-mapSize-height={2048}
              shadow-camera-far={30}
              shadow-camera-left={-10}
              shadow-camera-right={10}
              shadow-camera-top={10}
              shadow-camera-bottom={-10}
            />

            {/* Grid */}
            {showGrid && (
              <Grid
                args={[40, 40]}
                cellSize={0.5}
                cellThickness={0.5}
                cellColor="#26262e"
                sectionSize={2}
                sectionThickness={1}
                sectionColor="#3d3d49"
                fadeDistance={28}
                fadeStrength={1}
                infiniteGrid
              />
            )}

            {/* 白膜渲染模式：模型材质覆盖为灰模 */}
            {whiteMode && <WhiteClayOverride />}

            {/* Shadow catcher ground */}
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
              <planeGeometry args={[100, 100]} />
              <shadowMaterial opacity={0.3} />
            </mesh>

            {/* 播放引擎：采样相机轨道、元素轨道与动作段 */}
            <Player
              playingRef={playingRef}
              needsApplyRef={needsApplyRef}
              timeRef={timeRef}
              cameraTracks={cameraTracks}
              elementTracks={elementTracks}
              angleTracks={angleTracks}
              groupMap={groupMap}
              cameraRef={cameraRef}
              charSegsById={charSegsById}
              propsData={props}
              duration={duration}
              camPos={camPos}
              focalLength={focalLength}
              onFinish={resetToEditState}
            />

            {/* 航点绘制模式 */}
            {drawing && (
              <GroundDrawPicker
                onPick={handleGroundPick}
                onFinish={() => {
                  if (drawing.kind === 'camera') finishCamDraw()
                  else finishElementDraw(drawing.points)
                }}
              />
            )}
            {drawing && drawing.points.length > 0 && <PathVis points={drawing.points} />}

            {/* 轨道路径可视化（非播放时显示） */}
            {!playing && elementTracks.map(tr => <PathVis key={tr.id} points={tr.path} />)}
            {!playing && cameraTracks.filter(tr => tr.mode === 'manual' && tr.path).map(tr => (
              <PathVis key={tr.id} points={tr.path!} height={0.06} />
            ))}

            {/* 导演视角：机位 gizmo（机身 + 镜头 + 视锥），仅观察与选中，不承担控制 */}
            {viewMode === 'director' && (
              <CameraGizmo
                camRef={cameraRef}
                focalLength={focalLength}
                selected={selectedId === CAMERA_ID}
                onSelect={() => { if (!playingRef.current) setSelectedId(CAMERA_ID) }}
              />
            )}
            {/* 初始位置 gizmo 手柄：复位状态下选中即出现，3D 自由拖拽（播放/暂停/拖动进度时锁定） */}
            {viewMode === 'director' && !playing && isResetState && !drawing && gizmoTarget && (
              <TransformControls
                object={gizmoTarget}
                mode="translate"
                size={0.8}
                onMouseDown={() => { if (dirControlsRef.current) dirControlsRef.current.enabled = false }}
                onMouseUp={() => { if (dirControlsRef.current) dirControlsRef.current.enabled = true }}
                onObjectChange={handleGizmoChange}
              />
            )}

            {/* Characters */}
            {characters.map(char => (
              <Character
                key={char.id}
                data={char}
                selected={char.id === selectedId}
                onSelect={() => { if (!playingRef.current) setSelectedId(char.id) }}
                onReady={(g) => {
                  if (g) groupMap.current.set(char.id, g)
                  else groupMap.current.delete(char.id)
                }}
                onContext={(e) => handleElementContextMenu(e, char.id)}
                playingRef={playingRef}
                timeRef={timeRef}
                previewJoints={agentPreview?.charId === char.id ? agentPreview.joints : null}
              />
            ))}

            {/* Props */}
            {props.map(prop => (
              <PropMesh
                key={prop.id}
                data={prop}
                selected={prop.id === selectedId}
                onSelect={() => { if (!playingRef.current) setSelectedId(prop.id) }}
                onReady={(g) => {
                  if (g) groupMap.current.set(prop.id, g)
                  else groupMap.current.delete(prop.id)
                }}
                onContext={(e) => handleElementContextMenu(e, prop.id)}
                playingRef={playingRef}
              />
            ))}

            {/* 3D Model Objects */}
            {modelObjects.map(obj => (
              <ModelObject
                key={obj.id}
                data={obj}
                selected={obj.id === selectedId}
                onSelect={() => { if (!playingRef.current) setSelectedId(obj.id) }}
                onReady={(g) => {
                  if (g) groupMap.current.set(obj.id, g)
                  else groupMap.current.delete(obj.id)
                }}
                onContext={(e) => handleElementContextMenu(e, obj.id)}
              />
            ))}

            {/* Camera controls */}
            {/* 导演视角：漫游观察（视口只读，不影响机位与元素；播放时可自由环绕看机位运镜） */}
            {viewMode === 'director' && (
              <OrbitControls
                ref={dirControlsRef}
                makeDefault
                enabled={!drawing}
                enableDamping
                dampingFactor={0.1}
                minDistance={2}
                maxDistance={40}
                maxPolarAngle={Math.PI / 2 + 0.1}
                target={[0, 1, 0]}
              />
            )}
            {/* 机位视角 = 纯取景器：所见即机位所见，不接受视口操控（机位全部在左栏控制） */}
          </Suspense>
          </Canvas>

          {/* 构图参考线（真实 16:9 内接框，与导出裁剪一致；机位视角常显） */}
          {(showGuide || viewMode === 'camera') && (
            <div className="dc-guide">
              <div className="dc-guide-frame">
                <div className="dc-guide-grid" />
                <div className="dc-guide-safe" />
                <span className="dc-corner tl" />
                <span className="dc-corner tr" />
                <span className="dc-corner bl" />
                <span className="dc-corner br" />
                <span className="dc-center" />
                <span className="dc-guide-tag">16:9</span>
              </div>
            </div>
          )}

          {/* 渐晕 */}
          <div className="dc-vignette" />

          {/* HUD · 右上视角切换（导演 = 俯瞰全局看机位 gizmo；机位 = 取景器） */}
          <div className="dc-hud dc-hud-tr dc-view-switch">
            <button
              className={viewMode === 'director' ? 'active' : ''}
              onClick={() => setViewMode('director')}
              title="俯瞰全局，查看与调整摄像机位置"
            >
              导演视角
            </button>
            <span className="sep" />
            <button
              className={viewMode === 'camera' ? 'active' : ''}
              onClick={() => setViewMode('camera')}
              title="透过摄像机取景器看画面"
            >
              机位视角
            </button>
          </div>

          {/* HUD · 左上元素胶囊（点击展开元素列表） */}
          <div className="dc-capsule" onClick={() => setCapsuleOpen(!capsuleOpen)}>
            <span className="dot" />
            <span>人物 {characters.length}</span>
            <span className="sep" />
            <span>道具 {props.length}</span>
            <span className="sep" />
            <span>模型 {modelObjects.length}</span>
            <ChevronDown size={12} className={capsuleOpen ? 'up' : ''} />
          </div>
          {capsuleOpen && (
            <div className="dc-capsule-pop">
              {characters.length === 0 && props.length === 0 && modelObjects.length === 0 && (
                <div className="dc-capsule-empty">场景为空，右键视口新建元素</div>
              )}
              {characters.map(char => (
                <button
                  key={char.id}
                  className={`dc-capsule-item${char.id === selectedId ? ' active' : ''}`}
                  onClick={() => { setSelectedId(char.id); setCapsuleOpen(false) }}
                >
                  <span className="c-dot" style={{ background: char.color }} />
                  {char.label}
                  <span className="c-meta">{(char.animSegments || []).length ? `姿态 ${char.animSegments!.length} 段` : '站立'}</span>
                </button>
              ))}
              {props.map(prop => (
                <button
                  key={prop.id}
                  className={`dc-capsule-item${prop.id === selectedId ? ' active' : ''}`}
                  onClick={() => { setSelectedId(prop.id); setCapsuleOpen(false) }}
                >
                  {prop.type === 'wall' ? <Square size={12} /> : <BoxIcon size={12} />}
                  {prop.label}
                </button>
              ))}
              {modelObjects.map(obj => (
                <button
                  key={obj.id}
                  className={`dc-capsule-item${obj.id === selectedId ? ' active' : ''}`}
                  onClick={() => { setSelectedId(obj.id); setCapsuleOpen(false) }}
                >
                  <Package size={12} />
                  {obj.label}
                </button>
              ))}
            </div>
          )}

          {/* HUD · 右上焦距读数 */}
          <div className="dc-reading">
            <span className="fl">{focalLength}<i>mm</i></span>
            <span className="fov">FOV {focalLengthToFov(focalLength).toFixed(1)}°</span>
          </div>

          {/* HUD · 底部操作提示 */}
          <div className="dc-hud dc-hud-bc">
            {drawing
              ? (drawing.kind === 'camera' ? '航点绘制中：左键点击地面加点 · 双击结束 · Esc 取消' : '轨迹绘制中：左键点击地面加点 · 双击结束 · Esc 取消')
              : viewMode === 'director'
                ? (playing
                    ? '播放中：观察机位运镜（左键环绕 · 滚轮缩放）· 元素不可选中'
                    : isResetState
                      ? (selectedId
                          ? '拖三向手柄调整初始位置（3D 自由移动）· 左键空白处环绕观察'
                          : '导演视角：漫游观察预演 · 点击元素或摄像机出现拖拽手柄（3D 自由移动）')
                      : '暂停/预览中：初始位置锁定 · 复位后可拖拽调整')
                : '机位取景器：所见即成片画面 · 焦距/机位/朝向在左栏调整 · 右键点按弹出菜单'}
          </div>

          {/* 快门闪光 */}
          {flash && <div className="dc-flash" />}
          </div>

          {/* 底部轨道时间线（宽度限于场景画面，展开时覆盖画面） */}
          <Timeline
            cameraTracks={cameraTracks}
            angleTracks={angleTracks}
            elementTracks={elementTracks}
            characters={characters}
            propsList={props}
            modelObjects={modelObjects}
            duration={duration}
            playing={playing}
            timeRef={timeRef}
            selectedId={selectedId}
            onSelect={setSelectedId}
            onToggle={startPlayback}
            onScrub={scrubTo}
            onStop={stopPlayback}
            onReset={resetToEditState}
            expanded={tlExpanded}
            onExpand={setTlExpanded}
            updateCamTrack={updateCamTrack}
            updateAngleTrack={updateAngleTrack}
            updateElTrack={updateElTrack}
            updateCharSeg={updateCharSeg}
            removeCharSeg={removeCharSeg}
            updatePropSeg={updatePropSeg}
            removePropSeg={removePropSeg}
            removeCamTrack={removeCamTrack}
            removeAngleTrack={removeAngleTrack}
            removeElTrack={removeElTrack}
            deleteElement={deleteElement}
          />
        </main>

        {/* 右栏：姿态 Agent（问答澄清 → 14 关节参数 → 实时预览 → 保存入库） */}
        <aside className="dc-side dc-side-right dc-agent-live">
          <DirectorAgentPanel
            selectedCharLabel={selectedChar?.label ?? null}
            agentChat={agentPoseChat}
            onPosePreview={handlePosePreview}
            onClearPreview={() => setAgentPreview(null)}
            onSavePose={savePoseToLibrary}
          />
        </aside>
      </div>

      {/* 右键菜单 */}
      {ctxMenu && (
        <>
          <div
            className="dc-ctx-mask"
            onClick={() => setCtxMenu(null)}
            onContextMenu={(e) => { e.preventDefault(); setCtxMenu(null) }}
          />
          <div
            className="dc-ctx"
            style={{
              left: Math.min(ctxMenu.x, getFixedViewport().width - 200),
              top: Math.min(ctxMenu.y, getFixedViewport().height - 280),
            }}
          >
            {ctxMenu.kind === 'empty' ? (
              <>
                <button className="dc-pop-item" onClick={() => { addCharacter(); setCtxMenu(null) }}><PersonStanding size={13} /> 新建人物</button>
                <button className="dc-pop-item" onClick={() => { addProp(); setCtxMenu(null) }}><BoxIcon size={13} /> 新建道具</button>
                <button className="dc-pop-item" onClick={() => { addWall(); setCtxMenu(null) }}><Square size={13} /> 新建墙面</button>
                <button className="dc-pop-item" onClick={() => { setShowModelPanel(true); setCtxMenu(null) }}><Package size={13} /> 3D模型库</button>
                <div className="dc-pop-sep" />
                <button className="dc-pop-item danger" onClick={() => { resetScene(); setCtxMenu(null) }}><Trash2 size={13} /> 清空场景</button>
              </>
            ) : (
              <>
                <button className="dc-pop-item" onClick={() => { setSelectedId(ctxMenu.elementId!); setCtxMenu(null) }}><MousePointer2 size={13} /> 选中编辑</button>
                <button className="dc-pop-item" onClick={() => { copyElement(ctxMenu.elementId!); setCtxMenu(null) }}><Copy size={13} /> 复制</button>
                <div className="dc-pop-sep" />
                <button className="dc-pop-item danger" onClick={() => { deleteElement(ctxMenu.elementId!); setCtxMenu(null) }}><Trash2 size={13} /> 删除</button>
              </>
            )}
          </div>
        </>
      )}

      {/* Screenshot save modal */}
      {screenshotUrl && (
        <div style={modalOverlayStyle} onClick={() => setScreenshotUrl(null)}>
          <div style={modalContentStyle} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 14, fontWeight: 600 }}>构图参考图</span>
              <button className="btn btn-ghost" onClick={() => setScreenshotUrl(null)} style={iconBtnStyle}>
                <X size={18} />
              </button>
            </div>
            <img src={screenshotUrl} alt="构图参考图" style={{ maxWidth: '80vw', maxHeight: '50vh', borderRadius: 8, border: '1px solid var(--border-default)' }} />

            {/* Save options */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '4px 0' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={saveLocal}
                  onChange={e => setSaveLocal(e.target.checked)}
                  style={{ accentColor: 'var(--accent)', width: 16, height: 16 }}
                />
                <Download size={15} />
                保存到本地
              </label>
              <label style={{
                display: 'flex', alignItems: 'center', gap: 8,
                cursor: shotId ? 'pointer' : 'not-allowed',
                fontSize: 13,
                opacity: shotId ? 1 : 0.4,
              }}>
                <input
                  type="checkbox"
                  checked={saveToShot}
                  disabled={!shotId}
                  onChange={e => setSaveToShot(e.target.checked)}
                  style={{ accentColor: 'var(--accent)', width: 16, height: 16 }}
                />
                <Save size={15} />
                保存到分镜素材
                {!shotId && <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>(未关联分镜)</span>}
              </label>
            </div>

            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button className="btn btn-secondary" onClick={() => setScreenshotUrl(null)} style={ghostBtnStyle}>取消</button>
              <button
                className="btn btn-primary"
                onClick={confirmSave}
                disabled={saving || (!saveLocal && !saveToShot)}
                style={{
                  ...primaryBtnStyle,
                  opacity: (saving || (!saveLocal && !saveToShot)) ? 0.5 : 1,
                  cursor: (saving || (!saveLocal && !saveToShot)) ? 'not-allowed' : 'pointer',
                }}
              >
                {saving ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
                {saving ? '保存中...' : '确认保存'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Save toast */}
      {saveToast && (
        <div style={{
          position: 'fixed', bottom: 80, left: '50%', transform: 'translateX(-50%)',
          background: 'var(--bg-card)', border: '1px solid var(--accent)',
          borderRadius: 8, padding: '10px 20px', fontSize: 13, color: 'var(--text-primary)',
          zIndex: 2000, display: 'flex', alignItems: 'center', gap: 8,
          boxShadow: 'var(--shadow-modal)',
        }}>
          <Check size={16} color="var(--success)" />
          {saveToast}
        </div>
      )}

      {/* 3D Model Generation Modal */}
      {generating3D && (
        <div style={modalOverlayStyle} onClick={() => !gen3DStatus && setGenerating3D(false)}>
          <div style={modalContentStyle} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 14, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Sparkles size={18} />
                图生3D模型
              </span>
              <button className="btn btn-ghost" onClick={() => !gen3DStatus && setGenerating3D(false)} style={iconBtnStyle}>
                <X size={18} />
              </button>
            </div>

            {!gen3DStatus ? (
              <>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.5 }}>
                  上传一张参考图（角色/场景/道具），AI将生成对应的3D模型（GLB格式）。建议使用纯色背景、单一主体的图片。
                </div>

                {/* Image upload */}
                <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                  <label style={{
                    width: 120, height: 120, borderRadius: 8,
                    border: '2px dashed var(--border-default)', cursor: 'pointer',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    background: 'var(--bg-card)', flexShrink: 0, overflow: 'hidden',
                  }}>
                    {gen3DImagePreview ? (
                      <img src={gen3DImagePreview} alt="preview" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, color: 'var(--text-muted)' }}>
                        <Upload size={24} />
                        <span style={{ fontSize: 11 }}>选择图片</span>
                      </div>
                    )}
                    <input type="file" accept="image/*" onChange={handleGen3DImageSelect} style={{ display: 'none' }} />
                  </label>

                  <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <input
                      type="text"
                      placeholder="模型名称（可选）"
                      value={gen3DName}
                      onChange={e => setGen3DName(e.target.value)}
                      style={{
                        padding: '8px 12px', borderRadius: 'var(--radius-btn)',
                        background: 'var(--bg-card)', border: '1px solid var(--border-default)',
                        color: 'var(--text-primary)', fontSize: 13, outline: 'none',
                      }}
                    />
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.5 }}>
                      生成过程约1-5分钟，完成后模型将自动加入模型库。
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                  <button className="btn btn-secondary" onClick={() => setGenerating3D(false)} style={ghostBtnStyle}>取消</button>
                  <button
                    className="btn btn-primary"
                    onClick={submitGenerate3D}
                    disabled={!gen3DImageFile}
                    style={{
                      ...primaryBtnStyle,
                      opacity: gen3DImageFile ? 1 : 0.5,
                      cursor: gen3DImageFile ? 'pointer' : 'not-allowed',
                    }}
                  >
                    <Sparkles size={16} />
                    开始生成
                  </button>
                </div>
              </>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16, padding: '24px 0' }}>
                <Loader2 size={32} className="animate-spin" style={{ color: 'var(--accent)' }} />
                <span style={{ fontSize: 13, color: 'var(--text-primary)' }}>{gen3DStatus}</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 3D模型库弹窗 */}
      {showModelPanel && (
        <div
          onClick={() => setShowModelPanel(false)}
          style={{
            position: 'fixed', inset: 0, zIndex: 1000,
            background: 'rgba(0,0,0,0.5)', backdropFilter: 'blur(4px)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '780px', maxWidth: '90vw', maxHeight: '85vh',
              background: 'var(--bg-secondary)', borderRadius: 16,
              border: '1px solid rgba(255,255,255,0.1)',
              display: 'flex', flexDirection: 'column',
              boxShadow: '0 24px 80px rgba(0,0,0,0.4)',
            }}
          >
            {/* 弹窗头 */}
            <div style={{
              padding: '16px 20px', borderBottom: '1px solid rgba(255,255,255,0.06)',
              display: 'flex', alignItems: 'center', gap: 8,
            }}>
              <Package size={18} color="var(--accent)" />
              <span style={{ fontSize: 15, fontWeight: 600 }}>3D模型库</span>
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>选择模型放入场景</span>
              <button onClick={() => setShowModelPanel(false)} style={{ marginLeft: 'auto', background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', display: 'flex' }}>
                <X size={16} />
              </button>
            </div>
            {/* 模型列表 */}
            <div style={{ padding: 16, overflowY: 'auto', display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16 }}>
              {allModels.length === 0 && (
                <div style={{ gridColumn: '1 / -1', padding: '40px 0', textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
                  <Package size={40} style={{ opacity: 0.3, marginBottom: 8 }} />
                  <div>暂无3D模型</div>
                  <div style={{ fontSize: 11, marginTop: 4 }}>在分镜工作台生成3D模型后保存到素材</div>
                </div>
              )}
              {allModels.map(model => (
                <button
                  key={model.id}
                  onClick={() => addModelToScene(model)}
                  style={{
                    display: 'flex', flexDirection: 'column', gap: 6, padding: 8,
                    borderRadius: 10, background: 'var(--bg-tertiary)',
                    border: '1px solid rgba(255,255,255,0.06)', cursor: 'pointer',
                    transition: 'all 0.15s',
                  }}
                >
                  <div style={{
                    width: '100%', aspectRatio: '1', borderRadius: 8, overflow: 'hidden',
                    background: 'var(--bg-card)', display: 'flex', alignItems: 'center', justifyContent: 'center',
                  }}>
                    {model.thumbnailRef ? (
                      <img
                        src={resolveMediaUrl(`/api/files/${model.thumbnailRef}`, { w: 256 })}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                    ) : (
                      <Package size={24} color="var(--text-muted)" />
                    )}
                  </div>
                  <span style={{ fontSize: 11, textAlign: 'center', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {model.name}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

    </div>
  )
}

// === Shared styles ===

const headerStyle: CSSProperties = {
  height: 48,
  flexShrink: 0,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  padding: '0 16px',
  borderBottom: '1px solid var(--border-default)',
  background: 'var(--bg-secondary)',
}

function toggleBtnStyle(active: boolean): CSSProperties {
  return {
    gap: 5,
    background: active ? 'var(--accent-light)' : undefined,
    borderColor: active ? 'var(--accent)' : undefined,
    color: active ? 'var(--accent)' : undefined,
    fontSize: 12,
  }
}

const modalOverlayStyle: CSSProperties = {
  position: 'fixed',
  inset: 0,
  zIndex: 1000,
  background: 'rgba(0,0,0,0.8)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
}

const modalContentStyle: CSSProperties = {
  background: 'var(--bg-secondary)',
  borderRadius: 12,
  padding: 16,
  maxWidth: '90vw',
  maxHeight: '90vh',
  display: 'flex',
  flexDirection: 'column',
  gap: 12,
  border: '1px solid var(--border-default)',
}

const iconBtnStyle: CSSProperties = {
  padding: 4,
}

const ghostBtnStyle: CSSProperties = {
  gap: 6,
}

const primaryBtnStyle: CSSProperties = {
  gap: 6,
}
