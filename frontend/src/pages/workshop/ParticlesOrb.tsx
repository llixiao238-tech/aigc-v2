import { useEffect, useRef } from 'react'

/**
 * ParticlesOrb —— Canvas 2D 粒子球体 Agent 头像（零依赖，单文件精简版）
 *
 * 原理：N 颗粒子按黄金角斐波那契分布成 3D 球面，绕 Y 轴自转 + 固定 X 轴倾角，
 * 透视投影到 2D；状态（idle/busy/gen/error）以权重指数混合实现 ~0.9s 丝滑过渡，
 * 运动模式（脉冲/流动/抖震）与配色随权重逐帧插值。
 *
 * 精简自参考实现：
 * - 裁掉音频系统（useAudioLevel/Bands/Waveform/Cues），能量走程序化曲线
 * - 裁掉 connecting/listening/disabled，保留 idle/busy/gen/error 四态
 * - 保留 IntersectionObserver + visibilitychange 自动暂停、prefers-reduced-motion 静态帧
 * - 新增 hover 唤醒：悬停时自转提速 + 粒子提亮，平滑回落
 */

export type OrbState = 'idle' | 'busy' | 'gen' | 'error'

const TWO_PI = Math.PI * 2
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5))
/** 静态帧使用的时间点（让 reduced-motion 下的定格也有自然姿态） */
const STATIC_TIME = 1.7
/** 128 颗：按 48px 投影面积标定的「星尘」密度（原版 720 颗 @168px 的等效密度），颗粒清晰不糊 */
const PARTICLE_COUNT = 128

type Rgb = [number, number, number]

const hexToRgb = (hex: string): Rgb => {
  const n = Number.parseInt(hex.replace('#', ''), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v))

/** 指数趋近（帧率无关的平滑插值） */
const approach = (cur: number, target: number, rate: number, dt: number): number =>
  cur + (target - cur) * (1 - Math.exp(-rate * dt))

/** 各状态粒子渐变色（from→to 沿球面 tone 插值），渲染时按状态权重逐通道混合 */
const STATE_COLORS: Record<OrbState, { from: Rgb; to: Rgb }> = {
  idle: { from: hexToRgb('#ede9fe'), to: hexToRgb('#a78bfa') },
  busy: { from: hexToRgb('#fde68a'), to: hexToRgb('#fbbf24') },
  gen: { from: hexToRgb('#c4b5fd'), to: hexToRgb('#8b5cf6') },
  error: { from: hexToRgb('#fecaca'), to: hexToRgb('#f87171') },
}

const ORB_KEYS: OrbState[] = ['idle', 'busy', 'gen', 'error']

/** 各状态程序化能量曲线（0..1）：busy 思考脉冲 / gen 生成波动 / error 低能量 */
const stateEnergy = (state: OrbState, t: number): number => {
  switch (state) {
    case 'busy':
      return 0.24 + 0.2 * Math.abs(Math.sin(t * 2.4))
    case 'gen':
      return 0.3 + 0.24 * Math.abs(Math.sin(t * 6.2)) + 0.16 * Math.abs(Math.sin(t * 3 + 0.6))
    case 'error':
      return 0.2
    default:
      return 0
  }
}

/** 状态权重混合：指数趋近 + 归一化，rate≈3.6 时单次过渡约 0.9s */
const createStateMix = (initial: OrbState) => {
  const weights = { idle: 0, busy: 0, gen: 0, error: 0 } as Record<OrbState, number>
  weights[initial] = 1
  return {
    weights,
    update(state: OrbState, dt: number, rate = 3.6): Record<OrbState, number> {
      let total = 0
      for (const key of ORB_KEYS) {
        const target = key === state ? 1 : 0
        const next = approach(weights[key], target, rate, dt)
        weights[key] = target === 0 && next < 0.001 ? 0 : next
        total += weights[key]
      }
      if (total > 0) for (const key of ORB_KEYS) weights[key] /= total
      return weights
    },
  }
}

/** 页面不可见 / 头像滚出视口时暂停 rAF，恢复时自动唤醒（省电） */
const observeActivity = (el: Element, onChange: (active: boolean) => void): (() => void) => {
  let inView = true
  let pageVisible = document.visibilityState === 'visible'
  let active = inView && pageVisible

  const sync = () => {
    const next = inView && pageVisible
    if (next !== active) {
      active = next
      onChange(next)
    }
  }

  const io = new IntersectionObserver((entries) => {
    inView = entries[entries.length - 1]?.isIntersecting ?? true
    sync()
  })
  io.observe(el)

  const onVisibility = () => {
    pageVisible = document.visibilityState === 'visible'
    sync()
  }
  document.addEventListener('visibilitychange', onVisibility)

  return () => {
    io.disconnect()
    document.removeEventListener('visibilitychange', onVisibility)
  }
}

interface SpherePoint {
  x: number
  y: number
  z: number
  /** 环带相位（pulse 波沿球面传播用） */
  ringFrac: number
  /** 个体随机相位（idle 微抖去同步化用） */
  seed: number
  /** 渐变色位置（0=from，1=to） */
  tone: number
}

/** 斐波那契球面：黄金角均匀采样，避免极点聚集 */
const buildSphere = (count: number): SpherePoint[] => {
  const points: SpherePoint[] = []
  for (let i = 0; i < count; i += 1) {
    const y = 1 - (i / (count - 1)) * 2
    const radiusAtY = Math.sqrt(1 - y * y)
    const theta = GOLDEN_ANGLE * i
    points.push({
      x: Math.cos(theta) * radiusAtY,
      y,
      z: Math.sin(theta) * radiusAtY,
      ringFrac: (i * 0.61803398875) % 1,
      seed: ((i * 0.7548776662) % 1) * TWO_PI,
      tone: (i * 0.5436890126) % 1,
    })
  }
  return points
}

export interface ParticlesOrbProps {
  state?: OrbState
  size?: number
  label?: string
}

export function ParticlesOrb({ state = 'idle', size = 48, label = '创作 Agent' }: ParticlesOrbProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const stateRef = useRef(state)
  const hoverRef = useRef(false)
  const drawStaticRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    stateRef.current = state
  })

  useEffect(() => {
    const host = hostRef.current
    const canvas = canvasRef.current
    if (!host || !canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    canvas.width = size * dpr
    canvas.height = size * dpr
    ctx.scale(dpr, dpr)

    const points = buildSphere(PARTICLE_COUNT)
    const center = size / 2
    const baseRadius = center * 0.72
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const stateMix = createStateMix(stateRef.current)

    let t = reduce ? STATIC_TIME : 0
    let angleY = 0
    const angleX = 0.32
    let levelS = 0
    let hoverS = 0
    let speedMul = 1
    let raf = 0
    let last: number | null = null
    let running = true

    const render = (dt: number, isStatic = false) => {
      const st = stateRef.current
      const easeDt = isStatic ? 60 : dt
      const w = stateMix.update(st, easeDt)
      const wIdle = w.idle
      const pulse = w.busy
      const flow = w.gen
      const wErr = w.error

      // hover 唤醒：提速 + 提亮，指数回落
      hoverS = approach(hoverS, hoverRef.current ? 1 : 0, 5, easeDt)
      speedMul = approach(speedMul, hoverRef.current ? 1.8 : 1, 4, easeDt)
      const spd = speedMul

      // 能量：程序化曲线（无音频输入），平滑跟随
      levelS = approach(levelS, stateEnergy(st, t), 7.7, easeDt)
      const level = levelS

      // 自转：idle 慢转（~45s/圈），gen 随能量加速，error 轻微躁动
      const spin = 0.14 + flow * (0.55 + level * 1.1) + wErr * 0.12
      angleY += dt * spin * spd

      // 半径：静息呼吸 + busy 脉冲收缩 + gen 能量外扩
      const breathe = 0.05 * (0.25 + wIdle * 0.75) * Math.sin(t * 1.1 * spd)
      const conv = pulse * (0.22 + 0.12 * Math.sin(t * 2.6 * spd + 1))
      const expand = flow * (0.08 + level * 0.32)
      const radius = baseRadius * (1 + breathe + level * 0.16 + expand - conv)

      // 配色按状态权重逐通道混合（过渡期间颜色同步插值）
      let fr = 0
      let fg = 0
      let fb = 0
      let tr = 0
      let tg = 0
      let tb = 0
      for (const key of ORB_KEYS) {
        const wgt = w[key]
        if (wgt <= 0) continue
        const c = STATE_COLORS[key]
        fr += c.from[0] * wgt
        fg += c.from[1] * wgt
        fb += c.from[2] * wgt
        tr += c.to[0] * wgt
        tg += c.to[1] * wgt
        tb += c.to[2] * wgt
      }

      // error 抖震
      const shakeAmp = wErr * radius * 0.05
      const shakeX = shakeAmp * (Math.sin(t * 26 * spd) + 0.5 * Math.sin(t * 15.7 * spd))
      const shakeY = shakeAmp * (Math.cos(t * 22.5 * spd) + 0.5 * Math.sin(t * 13.1 * spd))

      // idle 个体微抖（低频漂移，去同步化）+ gen 高频抖动
      const idleAmp = wIdle * radius * 0.055
      const jitterAmp = (flow + wErr * 0.7) * radius * (0.015 + level * 0.085)
      const pulseAmp = pulse * 0.16

      const cosY = Math.cos(angleY)
      const sinY = Math.sin(angleY)
      const cosX = Math.cos(angleX)
      const sinX = Math.sin(angleX)

      ctx.clearRect(0, 0, size, size)

      // 中心光晕垫：状态色底光，随呼吸/能量缩放——能量感由底光承担，粒子专职表面颗粒
      const haloR = radius * 1.18
      const haloAlpha = 0.16 + level * 0.12 + hoverS * 0.06
      const grd = ctx.createRadialGradient(center, center, 0, center, center, haloR)
      grd.addColorStop(0, `rgba(${tr | 0}, ${tg | 0}, ${tb | 0}, ${haloAlpha.toFixed(3)})`)
      grd.addColorStop(0.55, `rgba(${tr | 0}, ${tg | 0}, ${tb | 0}, 0.05)`)
      grd.addColorStop(1, 'rgba(0, 0, 0, 0)')
      ctx.fillStyle = grd
      ctx.beginPath()
      ctx.arc(center, center, haloR, 0, TWO_PI)
      ctx.fill()

      // lighter 仅在 gen 高能量瞬间启用，避免小尺寸下粒子重叠过曝
      ctx.globalCompositeOperation = !isStatic && flow > 0.6 && level > 0.45 ? 'lighter' : 'source-over'
      const boost = 1 + hoverS * 0.35

      for (let i = 0; i < points.length; i += 1) {
        const p = points[i]

        // 绕 Y 轴自转 + 固定 X 轴倾角
        const x1 = p.x * cosY - p.z * sinY
        const z1 = p.x * sinY + p.z * cosY
        const y1 = p.y * cosX - z1 * sinX
        const z2 = p.y * sinX + z1 * cosX

        // 透视：近大远亮
        const depth = (z2 + 1) / 2
        const perspective = 0.65 + depth * 0.45

        let pointRadius = radius
        if (pulseAmp > 0.002) {
          pointRadius *= 1 - pulseAmp * (0.5 + 0.5 * Math.sin(p.ringFrac * TWO_PI + t * 3.1 * spd))
        }

        let ox = shakeX
        let oy = shakeY
        if (idleAmp > 0.01) {
          ox +=
            idleAmp *
            (Math.sin(t * 0.55 * spd + p.seed * 3.7) + 0.5 * Math.sin(t * 1.3 * spd + p.seed * 1.3))
          oy +=
            idleAmp *
            (Math.cos(t * 0.62 * spd + p.seed * 2.9) + 0.5 * Math.sin(t * 1.05 * spd + p.seed * 5.1))
        }
        if (jitterAmp > 0.01) {
          ox += jitterAmp * Math.sin(t * 14 * spd + p.seed * 9.3)
          oy += jitterAmp * Math.cos(t * 17 * spd + p.seed * 6.1)
        }

        const sx = center + x1 * pointRadius * perspective + ox
        const sy = center + y1 * pointRadius * perspective + oy
        // alpha 分层压低：正面不过曝，重叠区仍能分辨颗粒
        const alpha = Math.min(1, (0.14 + depth * depth * 0.62) * boost)
        // 近大远小的强景深对比（0.6 ~ 1.9px），用「颗粒差异」替代「密度」表达体积
        const dot = 0.6 + Math.pow(depth, 1.4) * 1.3

        const cr = fr + (tr - fr) * p.tone
        const cg = fg + (tg - fg) * p.tone
        const cb = fb + (tb - fb) * p.tone

        ctx.beginPath()
        ctx.fillStyle = `rgba(${cr | 0}, ${cg | 0}, ${cb | 0}, ${alpha.toFixed(3)})`
        ctx.arc(sx, sy, dot, 0, TWO_PI)
        ctx.fill()
      }

      ctx.globalCompositeOperation = 'source-over'
    }

    // reduced-motion：只渲染一帧静态构图
    if (reduce) {
      render(0, true)
      drawStaticRef.current = () => render(0, true)
      return () => {
        drawStaticRef.current = null
      }
    }

    const frame = (now: number) => {
      raf = 0
      const dt = last === null ? 0 : Math.min((now - last) / 1000, 0.1)
      last = now
      t += dt
      render(dt)
      if (running) raf = requestAnimationFrame(frame)
    }

    const wake = () => {
      if (raf === 0) {
        last = null
        raf = requestAnimationFrame(frame)
      }
    }

    const halt = () => {
      if (raf !== 0) {
        cancelAnimationFrame(raf)
        raf = 0
      }
      last = null
    }

    const unobserve = observeActivity(host, (active) => {
      running = active
      if (active) wake()
      else halt()
    })

    wake()

    return () => {
      halt()
      unobserve()
    }
  }, [size])

  // reduced-motion 下状态/颜色变化时重绘静态帧
  useEffect(() => {
    drawStaticRef.current?.()
  }, [state])

  return (
    <div
      ref={hostRef}
      role="img"
      aria-label={label}
      data-state={state}
      onPointerEnter={() => {
        hoverRef.current = true
      }}
      onPointerLeave={() => {
        hoverRef.current = false
      }}
      style={{ width: size, height: size, display: 'grid', placeItems: 'center' }}
    >
      <canvas ref={canvasRef} style={{ width: size, height: size }} />
    </div>
  )
}
