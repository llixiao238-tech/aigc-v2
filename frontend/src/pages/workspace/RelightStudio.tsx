import React, { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Image as ImageIcon, Plus, RotateCcw, X } from 'lucide-react'
import { getBodyZoom, getFixedViewport } from './menuPosition'
import { nodePopover } from './nodePopovers'
import {
  RELIGHT_COLOR_SWATCHES,
  RELIGHT_DIR_PRESETS,
  RELIGHT_MAX_LIGHTS,
  buildDomeDots,
  clampNum,
  createNextLight,
  hexToRgb,
  lightDirFromAngles,
  matchRelightDirPreset,
  normalizeHex,
  project3D,
  rgbaStr,
  wrapAzimuth,
  type ProjectedPoint,
  type RelightDirId,
  type RelightLight,
  type Vec3,
} from './relightMath'
import type { OutpaintSize } from './outpaintMath'
import { useWorkflowStore } from './workflowStore'

/* ==================== 1. 共享 3D 舞台常量与辅助绘制 ==================== */

const DEFAULT_CAM = { yaw: -10, pitch: 5 }
const DOME_RADIUS = 480
const DOME_DOTS: Vec3[] = buildDomeDots(DOME_RADIUS)
const FOV = 620

/** 绘制单个光源的体积光锥（柔和羽化边 + 光束自然收束于浮空卡片表面，无生硬菱形切边） */
function drawLightCone(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  orb: ProjectedPoint,
  cardW: number,
  cardH: number,
  light: RelightLight,
  isActive: boolean,
  isBackLayer: boolean,
) {
  const bri = light.brightness / 100
  if (bri <= 0.01) return
  const diff = light.diffusion / 100

  const sx = cx + orb.x
  const sy = cy + orb.y

  const dx = cx - sx
  const dy = cy - sy
  const dist = Math.hypot(dx, dy)
  if (dist < 10) return

  const nx = -dy / dist
  const ny = dx / dist

  // 光锥在卡片中心处的半宽严格受限于卡片自身短边比例，避免刺出卡片上下形成菱形硬角
  const cardMin = Math.min(cardW, cardH)
  const nearHalfW = (3.5 + diff * 4.5) * Math.max(0.75, orb.scale)
  const farHalfW = cardMin * (0.2 + diff * 0.34)
  const reachFactor = isBackLayer ? 0.72 : 0.88 + diff * 0.08
  const ex = sx + dx * reachFactor
  const ey = sy + dy * reachFactor

  const { r, g, b } = hexToRgb(light.color)
  const layerScale = isBackLayer ? 0.5 : isActive ? 1.0 : 0.72
  const coreAlpha = clampNum((0.06 + bri * 0.24) * layerScale * (1.1 - diff * 0.32), 0, 0.34)
  const softAlpha = clampNum((0.025 + bri * 0.11) * layerScale, 0, 0.18)

  ctx.save()
  ctx.globalCompositeOperation = 'lighter'

  // 用 canvas blur 实现真正电影级体积柔散（无尖锐多边形边界）
  const coneGrad = ctx.createLinearGradient(sx, sy, ex, ey)
  coneGrad.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${coreAlpha * 1.15})`)
  coneGrad.addColorStop(0.45, `rgba(${r}, ${g}, ${b}, ${coreAlpha * 0.55})`)
  coneGrad.addColorStop(0.82, `rgba(${r}, ${g}, ${b}, ${softAlpha * 0.35})`)
  coneGrad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`)

  // 先画一层柔和外羽化光束
  ctx.filter = `blur(${Math.round(6 + diff * 10)}px)`
  ctx.beginPath()
  ctx.moveTo(sx + nx * nearHalfW, sy + ny * nearHalfW)
  ctx.lineTo(ex + nx * (farHalfW * 1.18), ey + ny * (farHalfW * 1.18))
  ctx.lineTo(ex - nx * (farHalfW * 1.18), ey - ny * (farHalfW * 1.18))
  ctx.lineTo(sx - nx * nearHalfW, sy - ny * nearHalfW)
  ctx.closePath()
  ctx.fillStyle = coneGrad
  ctx.fill()

  // 再画一层偏细的清晰主光束（低 diffusion 时体现强烈聚光束感）
  ctx.filter = `blur(${Math.round(1.5 + diff * 3)}px)`
  const innerGrad = ctx.createLinearGradient(sx, sy, ex, ey)
  innerGrad.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${coreAlpha})`)
  innerGrad.addColorStop(0.5, `rgba(${r}, ${g}, ${b}, ${coreAlpha * 0.4})`)
  innerGrad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`)

  ctx.beginPath()
  ctx.moveTo(sx + nx * (nearHalfW * 0.55), sy + ny * (nearHalfW * 0.55))
  ctx.lineTo(ex + nx * (farHalfW * 0.72), ey + ny * (farHalfW * 0.72))
  ctx.lineTo(ex - nx * (farHalfW * 0.72), ey - ny * (farHalfW * 0.72))
  ctx.lineTo(sx - nx * (nearHalfW * 0.55), sy - ny * (nearHalfW * 0.55))
  ctx.closePath()
  ctx.fillStyle = innerGrad
  ctx.fill()

  // 光球周边柔和空气光晕
  ctx.filter = 'none'
  const glowR = (28 + bri * 42 + diff * 16) * Math.max(0.7, orb.scale)
  const halo = ctx.createRadialGradient(sx, sy, 0, sx, sy, glowR)
  halo.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${(0.22 + bri * 0.34) * layerScale})`)
  halo.addColorStop(0.4, `rgba(${r}, ${g}, ${b}, ${(0.07 + bri * 0.12) * layerScale})`)
  halo.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`)
  ctx.beginPath()
  ctx.arc(sx, sy, glowR, 0, Math.PI * 2)
  ctx.fillStyle = halo
  ctx.fill()

  ctx.restore()
}

/* ==================== 2. 图像区 3D 球面重打光舞台 ==================== */

export function RelightViewportStage({
  lights,
  activeLightId,
  imageUrl,
  imageTitle,
  srcNaturalSize,
  onSrcNaturalSize,
  onSelectLight,
  onLiveUpdateLight,
  onCommitLight,
}: {
  lights: RelightLight[]
  activeLightId: string
  imageUrl: string | null
  imageTitle?: string
  srcNaturalSize: OutpaintSize | null
  onSrcNaturalSize: (sz: OutpaintSize) => void
  onSelectLight: (id: string) => void
  /** 60fps 实时更新（仅更新本地内存态，不触发 store 落盘） */
  onLiveUpdateLight: (id: string, patch: Partial<RelightLight>) => void
  /** 拖拽结束时一次性提交至工作流 store 并落盘 */
  onCommitLight: (id: string, patch: Partial<RelightLight>) => void
}) {
  const stageRef = useRef<HTMLDivElement>(null)
  const backCanvasRef = useRef<HTMLCanvasElement>(null)
  const frontCanvasRef = useRef<HTMLCanvasElement>(null)
  const [stageSize, setStageSize] = useState<{ w: number; h: number }>({ w: 630, h: 315 })
  const [cam, setCam] = useState<{ yaw: number; pitch: number }>(DEFAULT_CAM)
  const [draggingOrbId, setDraggingOrbId] = useState<string | null>(null)
  const [isOrbiting, setIsOrbiting] = useState(false)

  const camRef = useRef(cam)
  camRef.current = cam
  const inertiaRafRef = useRef<number | null>(null)

  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const sync = () => {
      if (el.clientWidth > 0 && el.clientHeight > 0) {
        setStageSize({ w: el.clientWidth, h: el.clientHeight })
      }
    }
    sync()
    const ro = new ResizeObserver(sync)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    return () => {
      if (inertiaRafRef.current) window.cancelAnimationFrame(inertiaRafRef.current)
    }
  }, [])

  // 计算浮空卡片尺寸（保持在中央留出充裕 3D 环绕空间，避免左右上下光球贴边裁切）
  const imgAspect =
    srcNaturalSize && srcNaturalSize.w > 0 && srcNaturalSize.h > 0
      ? clampNum(srcNaturalSize.w / srcNaturalSize.h, 0.45, 2.5)
      : 16 / 9

  const { cardW, cardH, orbitR } = useMemo(() => {
    const maxW = stageSize.w * 0.38
    const maxH = stageSize.h * 0.48
    let w = maxW
    let h = w / imgAspect
    if (h > maxH) {
      h = maxH
      w = h * imgAspect
    }
    // 轨道半径明显大于卡片边缘，确保两侧/顶底玻璃光球悬浮在暗室穹顶中（复刻视频留白比例）
    const r = Math.min(
      Math.min(stageSize.w * 0.4, stageSize.h * 0.45),
      Math.max(w * 0.78, h * 0.98, 134),
    )
    return { cardW: Math.round(w), cardH: Math.round(h), orbitR: Math.round(r) }
  }, [stageSize.w, stageSize.h, imgAspect])

  // 将所有光源投影到当前相机空间并区分前后层
  const projectedLights = useMemo(() => {
    return lights.map((light) => {
      const dir = lightDirFromAngles(light.azimuth, light.elevation)
      // 椭圆轨道微调：水平舒展，让 -65° / +78° 等侧光清晰落在卡片外侧暗室空间
      const worldPos: Vec3 = {
        x: dir.x * orbitR * 1.38,
        y: dir.y * orbitR * 0.88,
        z: dir.z * orbitR,
      }
      const proj = project3D(worldPos, cam.yaw, cam.pitch, FOV)
      return { light, dir, worldPos, proj }
    })
  }, [lights, cam.yaw, cam.pitch, orbitR])

  // 按深度排序：先画远后画近，并按 proj.z 切分卡片前后层
  const backOrbs = useMemo(
    () => projectedLights.filter((p) => p.proj.z < -8).sort((a, b) => a.proj.z - b.proj.z),
    [projectedLights],
  )
  const frontOrbs = useMemo(
    () => projectedLights.filter((p) => p.proj.z >= -8).sort((a, b) => a.proj.z - b.proj.z),
    [projectedLights],
  )

  // 计算卡片表面的实时动态受光（正面漫反射光斑 + 背面轮廓边缘光）
  const { cardLightOverlayStyle, cardRimStyle } = useMemo(() => {
    const washLayers: string[] = []
    const rimShadows: string[] = []

    for (const { light, dir } of projectedLights) {
      const bri = light.brightness / 100
      if (bri <= 0.01) continue
      const diff = light.diffusion / 100

      // 投射光源在卡片 UV 空间（0%~100%）上的方向位置
      const uvX = clampNum(50 + dir.x * 58, -15, 115)
      const uvY = clampNum(50 - dir.y * 62, -15, 115)

      if (dir.z >= -0.25) {
        // 正面 / 侧光：平滑径向漫反射光晕，radius 随 diffusion 变化
        const facing = clampNum((dir.z + 0.25) / 1.25, 0, 1)
        const alpha = clampNum(bri * (0.18 + facing * 0.42), 0, 0.58)
        const spread = Math.round(34 + diff * 56)
        washLayers.push(
          `radial-gradient(ellipse ${spread}% ${Math.round(spread * 1.15)}% at ${uvX.toFixed(1)}% ${uvY.toFixed(1)}%, ${rgbaStr(light.color, alpha)} 0%, ${rgbaStr(light.color, alpha * 0.28)} 46%, transparent 78%)`,
        )
      }

      if (dir.z < 0.35) {
        // 背面 / 侧逆光：沿卡片对应方向边缘投射柔和轮廓高光（Rim Light）
        const backStrength = clampNum((0.35 - dir.z) / 1.35, 0, 1) * bri
        const ox = Math.round(dir.x * 6)
        const oy = Math.round(-dir.y * 5)
        const blur = Math.round(10 + diff * 18)
        rimShadows.push(`inset ${ox}px ${oy}px ${blur}px ${rgbaStr(light.color, backStrength * 0.72)}`)
        rimShadows.push(`${ox * 2.2}px ${oy * 2.2}px ${Math.round(18 + diff * 28)}px ${rgbaStr(light.color, backStrength * 0.32)}`)
      }
    }

    return {
      cardLightOverlayStyle: {
        backgroundImage: washLayers.length ? washLayers.join(', ') : 'none',
      } as React.CSSProperties,
      cardRimStyle: rimShadows.length
        ? `${rimShadows.join(', ')}, 0 18px 44px rgba(0, 0, 0, 0.62)`
        : '0 18px 44px rgba(0, 0, 0, 0.62)',
    }
  }, [projectedLights])

  // 在 DPR 高清 Canvas 上绘制：后景穹顶星阵 + 后层光锥，以及前景光锥
  useEffect(() => {
    const { w, h } = stageSize
    if (w <= 0 || h <= 0) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const cx = w / 2
    const cy = h / 2

    const backCanvas = backCanvasRef.current
    if (backCanvas) {
      if (backCanvas.width !== Math.round(w * dpr) || backCanvas.height !== Math.round(h * dpr)) {
        backCanvas.width = Math.round(w * dpr)
        backCanvas.height = Math.round(h * dpr)
      }
      const ctx = backCanvas.getContext('2d')
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
        ctx.clearRect(0, 0, w, h)

        // 1) 深邃暗室径向环境底
        const bgGrad = ctx.createRadialGradient(cx, cy * 0.94, 24, cx, cy, Math.max(w, h) * 0.78)
        bgGrad.addColorStop(0, '#1e2025')
        bgGrad.addColorStop(0.55, '#121317')
        bgGrad.addColorStop(1, '#08090c')
        ctx.fillStyle = bgGrad
        ctx.fillRect(0, 0, w, h)

        // 2) 3D 球面点阵穹顶（附带轻微光源环境染色，复刻参考视频的沉浸空间感）
        const activeLight = lights.find((l) => l.id === activeLightId) || lights[0]
        const activeProj = projectedLights.find((p) => p.light.id === activeLightId)?.proj
        const tintRgb = activeLight ? hexToRgb(activeLight.color) : { r: 210, g: 225, b: 255 }
        const tintBri = activeLight ? activeLight.brightness / 100 : 0.4

        for (let i = 0; i < DOME_DOTS.length; i++) {
          const dp = project3D(DOME_DOTS[i], cam.yaw, cam.pitch, FOV)
          const px = cx + dp.x
          const py = cy + dp.y
          if (px < -10 || px > w + 10 || py < -10 || py > h + 10) continue
          const depthT = clampNum((dp.z + DOME_RADIUS) / (DOME_RADIUS * 1.48), 0, 1)
          const distCenter = Math.hypot(dp.x / (w * 0.65), dp.y / (h * 0.65))
          const radialFade = clampNum(1.08 - distCenter * 0.28, 0.24, 1)
          const dotAlpha = clampNum((0.14 + depthT * 0.42) * radialFade, 0.08, 0.56)
          const dotR = clampNum(0.85 + dp.scale * 1.05, 0.75, 2.05)

          // 轻微靠近选中光球的点阵会被轻柔染色
          const nearBoost = activeProj
            ? clampNum(1 - Math.hypot(dp.x - activeProj.x, dp.y - activeProj.y) / 200, 0, 1) * tintBri * 0.55
            : 0

          if (nearBoost > 0.05) {
            const rr = Math.round(220 + (tintRgb.r - 220) * nearBoost)
            const gg = Math.round(224 + (tintRgb.g - 224) * nearBoost)
            const bb = Math.round(230 + (tintRgb.b - 230) * nearBoost)
            ctx.fillStyle = `rgba(${rr}, ${gg}, ${bb}, ${clampNum(dotAlpha + nearBoost * 0.28, 0, 0.72).toFixed(3)})`
          } else {
            ctx.fillStyle = `rgba(226, 230, 238, ${dotAlpha.toFixed(3)})`
          }
          ctx.beginPath()
          ctx.arc(px, py, dotR, 0, Math.PI * 2)
          ctx.fill()
        }

        // 3) 背层体积光锥（proj.z < -8，位于浮空图片卡片后方）
        for (const item of backOrbs) {
          drawLightCone(
            ctx,
            cx,
            cy,
            item.proj,
            cardW,
            cardH,
            item.light,
            item.light.id === activeLightId,
            true,
          )
        }
      }
    }

    const frontCanvas = frontCanvasRef.current
    if (frontCanvas) {
      if (frontCanvas.width !== Math.round(w * dpr) || frontCanvas.height !== Math.round(h * dpr)) {
        frontCanvas.width = Math.round(w * dpr)
        frontCanvas.height = Math.round(h * dpr)
      }
      const ctx = frontCanvas.getContext('2d')
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
        ctx.clearRect(0, 0, w, h)

        // 前层体积光锥（位于浮空图片卡片前方）
        for (const item of frontOrbs) {
          drawLightCone(
            ctx,
            cx,
            cy,
            item.proj,
            cardW,
            cardH,
            item.light,
            item.light.id === activeLightId,
            false,
          )
        }
      }
    }
  }, [stageSize, cam.yaw, cam.pitch, lights, activeLightId, backOrbs, frontOrbs, cardW, cardH, projectedLights])

  // 拖动背景 → 3D 轨道旋转相机（带释放惯性阻尼）
  const startOrbit = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    if ((e.target as HTMLElement).closest('.krea-rl-orb, .krea-rl-cam-reset')) return
    e.stopPropagation()
    e.preventDefault()

    if (inertiaRafRef.current) {
      window.cancelAnimationFrame(inertiaRafRef.current)
      inertiaRafRef.current = null
    }
    setIsOrbiting(true)

    const startX = e.clientX
    const startY = e.clientY
    const startYaw = camRef.current.yaw
    const startPitch = camRef.current.pitch
    let prevX = e.clientX
    let prevY = e.clientY
    let prevT = performance.now()
    let vx = 0
    let vy = 0
    const z = getBodyZoom()

    const onMove = (ev: MouseEvent) => {
      const now = performance.now()
      const dt = Math.max(8, now - prevT)
      vx = ((ev.clientX - prevX) / z / dt) * 16
      vy = ((ev.clientY - prevY) / z / dt) * 16
      prevX = ev.clientX
      prevY = ev.clientY
      prevT = now

      const dx = (ev.clientX - startX) / z
      const dy = (ev.clientY - startY) / z
      setCam({
        yaw: clampNum(startYaw - dx * 0.28, -58, 58),
        pitch: clampNum(startPitch + dy * 0.24, -32, 32),
      })
    }

    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      setIsOrbiting(false)

      // 释放惯性滑行
      if (Math.hypot(vx, vy) > 0.2) {
        let curVx = vx * -0.22
        let curVy = vy * 0.2
        const tick = () => {
          curVx *= 0.89
          curVy *= 0.89
          if (Math.abs(curVx) < 0.03 && Math.abs(curVy) < 0.03) {
            inertiaRafRef.current = null
            return
          }
          setCam((prev) => ({
            yaw: clampNum(prev.yaw + curVx, -58, 58),
            pitch: clampNum(prev.pitch + curVy, -32, 32),
          }))
          inertiaRafRef.current = window.requestAnimationFrame(tick)
        }
        inertiaRafRef.current = window.requestAnimationFrame(tick)
      }
    }

    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  // 双击背景平滑复位相机视角
  const resetCamera = () => {
    if (inertiaRafRef.current) window.cancelAnimationFrame(inertiaRafRef.current)
    const fromYaw = camRef.current.yaw
    const fromPitch = camRef.current.pitch
    const startT = performance.now()
    const dur = 320
    const step = (now: number) => {
      const t = clampNum((now - startT) / dur, 0, 1)
      const ease = 1 - Math.pow(1 - t, 3)
      setCam({
        yaw: fromYaw + (DEFAULT_CAM.yaw - fromYaw) * ease,
        pitch: fromPitch + (DEFAULT_CAM.pitch - fromPitch) * ease,
      })
      if (t < 1) inertiaRafRef.current = window.requestAnimationFrame(step)
      else inertiaRafRef.current = null
    }
    inertiaRafRef.current = window.requestAnimationFrame(step)
  }

  // 拖动单个 3D 玻璃光球 → 球面角 (azimuth, elevation) 60fps 实时丝滑更新
  const startOrbDrag = (
    e: React.MouseEvent<HTMLButtonElement>,
    light: RelightLight,
    orbZ: number,
  ) => {
    if (e.button !== 0) return
    e.stopPropagation()
    e.preventDefault()

    onSelectLight(light.id)
    setDraggingOrbId(light.id)

    const startX = e.clientX
    const startY = e.clientY
    const startAz = light.azimuth
    const startEl = light.elevation
    const stageRect = stageRef.current?.getBoundingClientRect()
    const localScale = stageRect?.width ? stageSize.w / stageRect.width : 1
    // 当光球位于卡片背面时，屏幕右移对应方位角反向旋转，保证视觉跟手
    const azSign = orbZ < -12 ? -1 : 1
    const sensAz = 0.72
    const sensEl = 0.68

    let latestAz = startAz
    let latestEl = startEl

    const onMove = (ev: MouseEvent) => {
      const dx = (ev.clientX - startX) * localScale
      const dy = (ev.clientY - startY) * localScale
      latestAz = wrapAzimuth(startAz + dx * sensAz * azSign)
      latestEl = Math.round(clampNum(startEl - dy * sensEl, -90, 90))
      onLiveUpdateLight(light.id, { azimuth: latestAz, elevation: latestEl })
    }

    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      setDraggingOrbId(null)
      onCommitLight(light.id, { azimuth: latestAz, elevation: latestEl })
    }

    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  const renderOrb = (item: (typeof projectedLights)[number], isBack: boolean) => {
    const { light, proj } = item
    const active = light.id === activeLightId
    const isDragging = draggingOrbId === light.id
    const bri = light.brightness / 100
    const sizePx = Math.round(clampNum(22 * proj.scale, 15, 30))
    const { r, g, b } = hexToRgb(light.color)
    const coreBg = `radial-gradient(circle at 34% 28%, rgba(255,255,255,0.96) 0%, rgba(${r},${g},${b},${(0.45 + bri * 0.5).toFixed(2)}) 34%, rgba(${Math.round(r * 0.45)},${Math.round(g * 0.45)},${Math.round(b * 0.45)},0.62) 72%, rgba(255,255,255,0.22) 100%)`
    const bloom = active
      ? `0 0 ${Math.round(14 + bri * 18)}px ${rgbaStr(light.color, 0.36 + bri * 0.46)}, inset 0 0 8px rgba(255,255,255,0.5)`
      : `0 0 ${Math.round(8 + bri * 12)}px ${rgbaStr(light.color, 0.18 + bri * 0.3)}, inset 0 0 6px rgba(255,255,255,0.34)`

    return (
      <button
        key={light.id}
        type="button"
        className={`krea-rl-orb ${active ? 'is-active' : ''} ${isBack ? 'is-back' : ''} ${isDragging ? 'is-dragging' : ''}`}
        style={{
          left: stageSize.w / 2 + proj.x,
          top: stageSize.h / 2 + proj.y,
          width: sizePx,
          height: sizePx,
          background: coreBg,
          boxShadow: bloom,
          opacity: isBack ? clampNum(0.55 + bri * 0.3, 0.45, 0.86) : 1,
        }}
        title={`${light.name}（拖动调整空间方位）`}
        aria-label={light.name}
        onMouseDown={(e) => startOrbDrag(e, light, proj.z)}
        onClick={(e) => {
          e.stopPropagation()
          onSelectLight(light.id)
        }}
      >
        {active && <span className="krea-rl-orb-ring" aria-hidden="true" />}
      </button>
    )
  }

  const camMoved = Math.abs(cam.yaw - DEFAULT_CAM.yaw) > 1 || Math.abs(cam.pitch - DEFAULT_CAM.pitch) > 1
  const activeLight = lights.find((l) => l.id === activeLightId)

  return (
    <div
      ref={stageRef}
      className={`krea-relight-stage ${isOrbiting ? 'is-orbiting' : ''} ${draggingOrbId ? 'is-dragging-orb' : ''}`}
      onMouseDown={startOrbit}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => {
        e.stopPropagation()
        resetCamera()
      }}
    >
      {/* Layer 1: 3D 球面点阵穹顶 + 后层体积光锥 */}
      <canvas ref={backCanvasRef} className="krea-rl-canvas is-back" aria-hidden="true" />

      {/* Layer 2: 位于卡片后方的 3D 玻璃光球 */}
      <div className="krea-rl-orbs is-back">
        {backOrbs.map((item) => renderOrb(item, true))}
      </div>

      {/* Layer 3: 中央浮空 3D 图片卡片（随相机同步透视旋转 + 实时受光漫反射 & 轮廓光） */}
      <div className="krea-rl-card-anchor">
        <div
          className="krea-rl-card"
          style={{
            width: cardW,
            height: cardH,
            transform: `perspective(${FOV}px) rotateX(${-cam.pitch}deg) rotateY(${-cam.yaw}deg)`,
            boxShadow: cardRimStyle,
          }}
        >
          {imageUrl ? (
            <img
              src={imageUrl}
              alt={imageTitle || '重打光预览'}
              draggable={false}
              onLoad={(e) => {
                const im = e.currentTarget
                if (im.naturalWidth > 0 && im.naturalHeight > 0) {
                  onSrcNaturalSize({ w: im.naturalWidth, h: im.naturalHeight })
                }
              }}
            />
          ) : (
            <div className="krea-rl-card-ph">
              <ImageIcon size={20} strokeWidth={1.5} />
              <span>接入底图实时预览打光</span>
            </div>
          )}
          <div className="krea-rl-card-wash" style={cardLightOverlayStyle} aria-hidden="true" />
          <div className="krea-rl-card-bevel" aria-hidden="true" />
        </div>
      </div>

      {/* Layer 4: 位于卡片前方的体积光锥 */}
      <canvas ref={frontCanvasRef} className="krea-rl-canvas is-front" aria-hidden="true" />

      {/* Layer 5: 位于卡片前方的 3D 玻璃光球（可拖拽、带选中白环） */}
      <div className="krea-rl-orbs is-front">
        {frontOrbs.map((item) => renderOrb(item, false))}
      </div>

      {/* 极简视角复位按钮与拖拽瞬态坐标 */}
      {draggingOrbId && activeLight && (
        <span className="krea-rl-live-pill tabular">
          {activeLight.name} · 方位 {activeLight.azimuth}° · 仰角 {activeLight.elevation}°
        </span>
      )}
      {camMoved && (
        <button
          type="button"
          className="krea-rl-cam-reset"
          title="复位 3D 视角（或双击背景）"
          onClick={(e) => {
            e.stopPropagation()
            resetCamera()
          }}
        >
          <RotateCcw size={11} strokeWidth={2.2} />
          <span>复位视角</span>
        </button>
      )}
    </div>
  )
}

/* ==================== 3. 重打光颜色选择胶囊与浮层 ==================== */

function RelightColorRow({
  color,
  onLiveChange,
  onCommitChange,
}: {
  color: string
  onLiveChange: (hex: string) => void
  onCommitChange: (hex: string) => void
}) {
  const wfScale = useWorkflowStore((s) => s.wfCam.scale)
  const btnRef = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [draftHex, setDraftHex] = useState(color)
  const [anchor, setAnchor] = useState<{ left: number; top: number; bottom: number; width: number } | null>(null)
  const popIdRef = useRef(`rl_col_${Math.random().toString(36).slice(2)}`)

  useEffect(() => {
    setDraftHex(normalizeHex(color))
  }, [color])

  useEffect(
    () =>
      nodePopover.subscribe((cur) => {
        if (cur !== popIdRef.current) setOpen(false)
      }),
    [],
  )

  useEffect(() => {
    if (open) nodePopover.open(popIdRef.current)
    else nodePopover.close(popIdRef.current)
  }, [open])

  useEffect(() => {
    if (!open) return
    const update = () => {
      const r = btnRef.current?.getBoundingClientRect()
      if (!r) return
      const z = getBodyZoom()
      setAnchor({ left: r.left / z, top: r.top / z, bottom: r.bottom / z, width: r.width / z })
    }
    update()
    const onDocClick = () => setOpen(false)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('click', onDocClick)
    window.addEventListener('keydown', onKey)
    window.addEventListener('resize', update)
    return () => {
      window.removeEventListener('click', onDocClick)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', update)
    }
  }, [open])

  const scale = Math.max(0.76, Math.min(1.06, Number((0.4 + wfScale * 0.6).toFixed(3))))
  const { width: vw, height: vh } = open ? getFixedViewport() : { width: 0, height: 0 }
  const popW = 236
  const popVisW = Math.round(popW * scale)
  const estH = Math.round(132 * scale)
  const left = anchor ? Math.max(8, Math.min(anchor.left, vw - popVisW - 8)) : 20
  const openAbove = Boolean(anchor && anchor.bottom + 6 + estH > vh - 10 && anchor.top > estH + 20)
  const wrapStyle: React.CSSProperties =
    openAbove && anchor
      ? {
          position: 'fixed',
          left,
          bottom: Math.max(10, vh - anchor.top + 6),
          width: popW,
          transform: `scale(${scale})`,
          transformOrigin: 'bottom left',
          pointerEvents: 'auto',
        }
      : {
          position: 'fixed',
          left,
          top: anchor ? Math.max(10, anchor.bottom + 6) : 80,
          width: popW,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
          pointerEvents: 'auto',
        }

  const commitHexInput = (raw: string) => {
    const clean = raw.trim().replace(/^#/, '')
    if (/^[0-9a-fA-F]{3}$/.test(clean) || /^[0-9a-fA-F]{6}$/.test(clean)) {
      const norm = normalizeHex(clean)
      setDraftHex(norm)
      onCommitChange(norm)
    } else {
      setDraftHex(normalizeHex(color))
    }
  }

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className={`rl-color-row ${open ? 'is-open' : ''}`}
        onClick={(e) => {
          e.stopPropagation()
          const r = e.currentTarget.getBoundingClientRect()
          const z = getBodyZoom()
          setAnchor({ left: r.left / z, top: r.top / z, bottom: r.bottom / z, width: r.width / z })
          setOpen((v) => !v)
        }}
      >
        <span className="rl-color-label">颜色</span>
        <span className="rl-color-right">
          <span className="rl-color-hex">{normalizeHex(color)}</span>
          <span className="rl-color-swatch" style={{ background: normalizeHex(color) }} />
        </span>
      </button>

      {open &&
        createPortal(
          <div
            className="ws-v4-root"
            style={{ position: 'fixed', inset: 0, zIndex: 325, pointerEvents: 'none' }}
            onClick={(e) => e.stopPropagation()}
            onWheel={(e) => e.stopPropagation()}
          >
            <div style={wrapStyle}>
              <div
                className="rl-color-pop"
                onClick={(e) => e.stopPropagation()}
                onMouseDown={(e) => e.stopPropagation()}
                onMouseUp={(e) => e.stopPropagation()}
              >
                <div className="rl-color-swatches">
                  {RELIGHT_COLOR_SWATCHES.map((sw) => {
                    const selected = normalizeHex(color) === sw.hex
                    return (
                      <button
                        key={sw.hex}
                        type="button"
                        title={sw.label}
                        className={`rl-swatch-btn ${selected ? 'is-active' : ''}`}
                        style={{ background: sw.hex }}
                        onClick={() => {
                          onCommitChange(sw.hex)
                          setOpen(false)
                        }}
                      />
                    )
                  })}
                </div>
                <div className="rl-color-custom-row">
                  <label className="rl-native-picker" title="打开系统色板">
                    <input
                      type="color"
                      value={normalizeHex(color)}
                      onInput={(e) => onLiveChange(normalizeHex((e.target as HTMLInputElement).value))}
                      onChange={(e) => onCommitChange(normalizeHex(e.target.value))}
                    />
                  </label>
                  <input
                    type="text"
                    className="rl-hex-input"
                    value={draftHex}
                    maxLength={7}
                    onChange={(e) => setDraftHex(e.target.value.toUpperCase())}
                    onBlur={() => commitHexInput(draftHex)}
                    onKeyDown={(e) => {
                      e.stopPropagation()
                      if (e.key === 'Enter') {
                        commitHexInput(draftHex)
                        e.currentTarget.blur()
                      }
                    }}
                  />
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}

/* ==================== 4. 重打光专用平滑填充滑块 ==================== */

function RelightSliderRow({
  label,
  value,
  min,
  max,
  unit,
  resetValue,
  onLiveChange,
  onCommitChange,
}: {
  label: string
  value: number
  min: number
  max: number
  unit: string
  resetValue?: number
  onLiveChange: (next: number) => void
  onCommitChange: (next: number) => void
}) {
  const trackRef = useRef<HTMLDivElement>(null)
  const [dragging, setDragging] = useState(false)
  const clamped = Math.max(min, Math.min(max, Math.round(value)))
  const pct = max > min ? ((clamped - min) / (max - min)) * 100 : 0

  const calcVal = (clientX: number) => {
    const el = trackRef.current
    if (!el) return clamped
    const rect = el.getBoundingClientRect()
    if (!rect.width) return clamped
    const ratio = clampNum((clientX - rect.left) / rect.width, 0, 1)
    return Math.round(min + ratio * (max - min))
  }

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    e.stopPropagation()
    e.preventDefault()
    setDragging(true)
    let latest = calcVal(e.clientX)
    onLiveChange(latest)

    const onMove = (ev: MouseEvent) => {
      latest = calcVal(ev.clientX)
      onLiveChange(latest)
    }
    const onUp = () => {
      setDragging(false)
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      onCommitChange(latest)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  return (
    <div
      ref={trackRef}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={clamped}
      title={resetValue !== undefined ? '拖动调节，双击归零' : '拖动调节'}
      className={`proc-fill-slider ${dragging ? 'is-dragging' : ''}`}
      onMouseDown={handleMouseDown}
      onDoubleClick={(e) => {
        e.stopPropagation()
        if (resetValue !== undefined) onCommitChange(resetValue)
      }}
      onKeyDown={(e) => {
        e.stopPropagation()
        const step = e.shiftKey ? 10 : 1
        if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
          e.preventDefault()
          onCommitChange(Math.min(max, clamped + step))
        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
          e.preventDefault()
          onCommitChange(Math.max(min, clamped - step))
        }
      }}
    >
      <div
        className={`proc-fill-slider-bar ${pct < 6 ? 'is-tiny' : ''}`}
        style={{ width: `${pct}%` }}
        aria-hidden="true"
      >
        <span className="proc-fill-slider-knob" />
      </div>
      <span className="proc-fill-slider-label">{label}</span>
      <span className="proc-fill-slider-val tabular">{clamped}{unit}</span>
    </div>
  )
}

/* ==================== 5. 260px 重打光右侧操作栏（严格复刻参考图） ==================== */

export function RelightInspectorControls({
  lights,
  activeLightId,
  onSelectLight,
  onReplaceLights,
  onLiveUpdateLight,
  onCommitLight,
  onAnimateLightTo,
}: {
  lights: RelightLight[]
  activeLightId: string
  onSelectLight: (id: string) => void
  onReplaceLights: (nextLights: RelightLight[], nextActiveId?: string) => void
  onLiveUpdateLight: (id: string, patch: Partial<RelightLight>) => void
  onCommitLight: (id: string, patch: Partial<RelightLight>) => void
  onAnimateLightTo: (id: string, targetAzimuth: number, targetElevation: number) => void
}) {
  const activeLight = lights.find((l) => l.id === activeLightId) || lights[0]
  if (!activeLight) return null
  const activeDir: RelightDirId | null = matchRelightDirPreset(activeLight)

  const handleAddLight = () => {
    if (lights.length >= RELIGHT_MAX_LIGHTS) return
    const added = createNextLight(lights)
    onReplaceLights([...lights, added], added.id)
  }

  const handleDeleteLight = (e: React.MouseEvent, targetId: string) => {
    e.stopPropagation()
    if (lights.length <= 1) return
    const next = lights.filter((l) => l.id !== targetId)
    const nextActive = targetId === activeLight.id ? next[0].id : activeLight.id
    onReplaceLights(next, nextActive)
  }

  return (
    <div className="proc-relight-panel-stack">
      {/* Row 1: 光源胶囊标签 + 添加光源 */}
      <div className="rl-tabs-row">
        {lights.map((light) => {
          const isAct = light.id === activeLight.id
          return (
            <button
              key={light.id}
              type="button"
              className={`rl-light-pill ${isAct ? 'is-active' : ''}`}
              onClick={() => onSelectLight(light.id)}
            >
              <span
                className="rl-light-dot"
                style={{ background: light.color }}
                aria-hidden="true"
              />
              <span>{light.name}</span>
              {isAct && lights.length > 1 && (
                <span
                  role="button"
                  tabIndex={0}
                  className="rl-light-rm"
                  title={`删除${light.name}`}
                  aria-label={`删除${light.name}`}
                  onClick={(e) => handleDeleteLight(e, light.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      handleDeleteLight(e as unknown as React.MouseEvent, light.id)
                    }
                  }}
                >
                  <X size={10} strokeWidth={2.4} />
                </span>
              )}
            </button>
          )
        })}

        {lights.length < RELIGHT_MAX_LIGHTS && (
          <button
            type="button"
            className="rl-add-light-btn"
            onClick={handleAddLight}
            title="添加光源（最多 4 盏）"
          >
            <Plus size={12} strokeWidth={2.2} />
            <span>添加</span>
          </button>
        )}
      </div>

      {/* Row 2: 2×3 方向快捷预设（点击后 3D 光球沿最短球面弧线丝滑滑行到位） */}
      <div className="rl-dir-grid">
        {RELIGHT_DIR_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            className={`rl-dir-btn ${activeDir === preset.id ? 'is-active' : ''}`}
            onClick={() => onAnimateLightTo(activeLight.id, preset.azimuth, preset.elevation)}
          >
            {preset.label}
          </button>
        ))}
      </div>

      {/* Row 3: 颜色选择行 */}
      <RelightColorRow
        color={activeLight.color}
        onLiveChange={(hex) => onLiveUpdateLight(activeLight.id, { color: hex })}
        onCommitChange={(hex) => onCommitLight(activeLight.id, { color: hex })}
      />

      {/* Row 4-7: 四项圆角填充滑块（方位角 / 仰角 / 亮度 / 柔化） */}
      <div className="proc-fill-slider-group">
        <RelightSliderRow
          label="方位角"
          min={-180}
          max={180}
          unit="°"
          resetValue={0}
          value={activeLight.azimuth}
          onLiveChange={(v) => onLiveUpdateLight(activeLight.id, { azimuth: v })}
          onCommitChange={(v) => onCommitLight(activeLight.id, { azimuth: v })}
        />
        <RelightSliderRow
          label="仰角"
          min={-90}
          max={90}
          unit="°"
          resetValue={0}
          value={activeLight.elevation}
          onLiveChange={(v) => onLiveUpdateLight(activeLight.id, { elevation: v })}
          onCommitChange={(v) => onCommitLight(activeLight.id, { elevation: v })}
        />
        <RelightSliderRow
          label="亮度"
          min={0}
          max={100}
          unit="%"
          value={activeLight.brightness}
          onLiveChange={(v) => onLiveUpdateLight(activeLight.id, { brightness: v })}
          onCommitChange={(v) => onCommitLight(activeLight.id, { brightness: v })}
        />
        <RelightSliderRow
          label="柔化"
          min={0}
          max={100}
          unit="%"
          value={activeLight.diffusion}
          onLiveChange={(v) => onLiveUpdateLight(activeLight.id, { diffusion: v })}
          onCommitChange={(v) => onCommitLight(activeLight.id, { diffusion: v })}
        />
      </div>
    </div>
  )
}
