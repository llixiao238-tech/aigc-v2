import { memo, useEffect, useRef, useState } from 'react'

const BASE_LIGHTING_URL = '/director-guide/lighting.webp'

const STYLE_URLS = [
  '/director-guide/style-1.webp',
  '/director-guide/style-2.webp',
  '/director-guide/style-3.webp',
  '/director-guide/style-4.webp',
  '/director-guide/style-5.webp',
]

const CW = 480
const CH = 640

const SWEEP_POINTS: Array<[number, number]> = [
  [-0.18, 0.02],
  [1.18, 0.10],
  [1.18, 0.24],
  [-0.18, 0.32],
  [-0.18, 0.46],
  [1.18, 0.54],
  [1.18, 0.68],
  [-0.18, 0.76],
  [-0.18, 0.90],
  [1.18, 0.99],
]

const SEG_LENS: number[] = []
let TOTAL_PATH_LEN = 0
for (let i = 0; i < SWEEP_POINTS.length - 1; i++) {
  const dx = (SWEEP_POINTS[i + 1][0] - SWEEP_POINTS[i][0]) * CW
  const dy = (SWEEP_POINTS[i + 1][1] - SWEEP_POINTS[i][1]) * CH
  const len = Math.hypot(dx, dy)
  SEG_LENS.push(len)
  TOTAL_PATH_LEN += len
}

function sampleBrushPath(u: number): { x: number; y: number; angle: number } {
  const clamped = Math.max(0, Math.min(1, u))
  let target = clamped * TOTAL_PATH_LEN
  for (let i = 0; i < SEG_LENS.length; i++) {
    const segLen = SEG_LENS[i]
    if (target <= segLen || i === SEG_LENS.length - 1) {
      const localT = segLen > 0 ? Math.max(0, Math.min(1, target / segLen)) : 0
      const [x0, y0] = SWEEP_POINTS[i]
      const [x1, y1] = SWEEP_POINTS[i + 1]
      const wave = Math.sin(localT * Math.PI) * 10
      const x = (x0 + (x1 - x0) * localT) * CW
      const y = (y0 + (y1 - y0) * localT) * CH + wave
      const angle = Math.atan2((y1 - y0) * CH, (x1 - x0) * CW)
      return { x, y, angle }
    }
    target -= segLen
  }
  return { x: CW, y: CH, angle: 0 }
}

function stampBristleDab(
  mctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  brushRadius: number,
  seed: number,
) {
  mctx.save()
  mctx.translate(x, y)

  const grad = mctx.createRadialGradient(0, 0, brushRadius * 0.58, 0, 0, brushRadius)
  grad.addColorStop(0, 'rgba(255,255,255,1)')
  grad.addColorStop(0.84, 'rgba(255,255,255,0.96)')
  grad.addColorStop(1, 'rgba(255,255,255,0)')
  mctx.fillStyle = grad
  mctx.beginPath()
  mctx.arc(0, 0, brushRadius, 0, Math.PI * 2)
  mctx.fill()

  mctx.fillStyle = 'rgba(255,255,255,0.92)'
  for (let b = -6; b <= 6; b++) {
    const offset = (b / 6) * brushRadius * 0.96
    const jitter = Math.sin(seed * 17.3 + b * 4.7) * 5
    const len = brushRadius * (0.58 + 0.22 * Math.cos(b * 0.45))
    const thick = 8 + (Math.abs(b) % 3) * 2.2
    mctx.fillRect(-len * 0.5 + jitter, offset - thick * 0.5, len, thick)
  }
  mctx.restore()
}

function loadImg(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error(`Failed to load ${url}`))
    img.src = url
  })
}

/**
 * 05 画风纯画面画笔涂抹演示（0 文本、0 进度指示）：
 * 从光影图开始，一支画笔来回涂抹，每完整一遍切换一个画风，5 套画风持续轮换。
 */
const GuidePaintCanvas = memo(function GuidePaintCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [brushTip, setBrushTip] = useState<{ x: number; y: number; visible: boolean; flip: boolean }>({
    x: 0,
    y: 0,
    visible: false,
    flip: false,
  })

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let alive = true
    let rafId: number | null = null

    const maskCanvas = document.createElement('canvas')
    maskCanvas.width = CW
    maskCanvas.height = CH
    const mctx = maskCanvas.getContext('2d')!

    const layerCanvas = document.createElement('canvas')
    layerCanvas.width = CW
    layerCanvas.height = CH
    const lctx = layerCanvas.getContext('2d')!

    Promise.all([loadImg(BASE_LIGHTING_URL), ...STYLE_URLS.map(loadImg)])
      .then(([baseImg, ...styleImgs]) => {
        if (!alive) return

        let prevImg: HTMLImageElement = baseImg
        let targetIdx = 0
        let phase: 'intro' | 'painting' | 'hold' = 'intro'
        let phaseStart = performance.now()
        let lastU = 0

        const INTRO_MS = 650
        const PAINT_MS = 2300
        const HOLD_MS = 1150
        const BRUSH_R = 112

        const drawFrame = (now: number) => {
          if (!alive) return
          const elapsed = now - phaseStart

          if (phase === 'intro') {
            ctx.drawImage(baseImg, 0, 0, CW, CH)
            setBrushTip((prev) => (prev.visible ? { ...prev, visible: false } : prev))
            if (elapsed >= INTRO_MS) {
              phase = 'painting'
              phaseStart = now
              lastU = 0
              mctx.clearRect(0, 0, CW, CH)
            }
          } else if (phase === 'painting') {
            const rawT = Math.min(1, elapsed / PAINT_MS)
            const u = rawT < 0.5 ? 2 * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 2) / 2

            const steps = Math.max(2, Math.ceil((u - lastU) * 140))
            let curPos = sampleBrushPath(u)
            for (let s = 1; s <= steps; s++) {
              const su = lastU + ((u - lastU) * s) / steps
              curPos = sampleBrushPath(su)
              stampBristleDab(mctx, curPos.x, curPos.y, BRUSH_R, su * 100)
            }
            lastU = u

            ctx.clearRect(0, 0, CW, CH)
            ctx.drawImage(prevImg, 0, 0, CW, CH)

            lctx.globalCompositeOperation = 'source-over'
            lctx.clearRect(0, 0, CW, CH)
            lctx.drawImage(maskCanvas, 0, 0)
            lctx.globalCompositeOperation = 'source-in'
            lctx.drawImage(styleImgs[targetIdx], 0, 0, CW, CH)
            lctx.globalCompositeOperation = 'source-over'

            ctx.drawImage(layerCanvas, 0, 0)

            // 尾段柔和收口融合，彻底消除最后一帧切整图时的未覆盖跳变
            if (rawT > 0.82) {
              const tailT = Math.min(1, (rawT - 0.82) / 0.18)
              const easeTail = tailT * tailT * (3 - 2 * tailT)
              ctx.save()
              ctx.globalAlpha = easeTail
              ctx.drawImage(styleImgs[targetIdx], 0, 0, CW, CH)
              ctx.restore()
            }

            const inBounds =
              curPos.x >= -20 && curPos.x <= CW + 20 && curPos.y >= -20 && curPos.y <= CH + 20
            setBrushTip({
              x: (curPos.x / CW) * 100,
              y: (curPos.y / CH) * 100,
              visible: inBounds && rawT < 0.98,
              flip: Math.cos(curPos.angle) < 0,
            })

            if (rawT >= 1) {
              ctx.drawImage(styleImgs[targetIdx], 0, 0, CW, CH)
              prevImg = styleImgs[targetIdx]
              phase = 'hold'
              phaseStart = now
              setBrushTip((prev) => ({ ...prev, visible: false }))
            }
          } else {
            ctx.drawImage(prevImg, 0, 0, CW, CH)
            if (elapsed >= HOLD_MS) {
              targetIdx = (targetIdx + 1) % styleImgs.length
              mctx.clearRect(0, 0, CW, CH)
              lastU = 0
              phase = 'painting'
              phaseStart = now
            }
          }

          rafId = window.requestAnimationFrame(drawFrame)
        }

        ctx.drawImage(baseImg, 0, 0, CW, CH)
        rafId = window.requestAnimationFrame(drawFrame)
      })
      .catch(() => {})

    return () => {
      alive = false
      if (rafId !== null) window.cancelAnimationFrame(rafId)
    }
  }, [])

  return (
    <div className="ds-paint-stage">
      <canvas ref={canvasRef} width={CW} height={CH} className="ds-paint-canvas" />
      <div
        className={`ds-paint-brush ${brushTip.visible ? 'is-visible' : ''} ${brushTip.flip ? 'is-flip' : ''}`}
        style={{ left: `${brushTip.x}%`, top: `${brushTip.y}%` }}
        aria-hidden="true"
      >
        <svg viewBox="0 0 64 64" width="54" height="54" fill="none">
          <path
            d="M4 60 C6 50, 12 43, 19 39 L25 45 C21 52, 14 58, 4 60 Z"
            fill="#f5f5f7"
            stroke="#0b0b0e"
            strokeWidth="1.4"
          />
          <path
            d="M19 39 L26 32 L32 38 L25 45 Z"
            fill="#a1a1aa"
            stroke="#0b0b0e"
            strokeWidth="1.2"
          />
          <path
            d="M26 32 L54 4 C56 2, 60 2, 61 4 C62 6, 61 9, 59 11 L32 38 Z"
            fill="#18181b"
            stroke="rgba(255,255,255,0.45)"
            strokeWidth="1.2"
          />
        </svg>
      </div>
    </div>
  )
})

export default GuidePaintCanvas
