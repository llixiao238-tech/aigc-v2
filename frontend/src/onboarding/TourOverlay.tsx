import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { useOnboarding } from './OnboardingProvider'

interface Rect {
  left: number
  top: number
  width: number
  height: number
}

const BUBBLE_WIDTH = 336
const HOLE_PADDING = 8

export default function TourOverlay() {
  const { current, steps, closeTour, next, skip } = useOnboarding()
  const [rect, setRect] = useState<Rect | null>(null)
  const bubbleRef = useRef<HTMLDivElement | null>(null)
  const [bubbleHeight, setBubbleHeight] = useState(184)

  const index = current ? steps.findIndex((s) => s.key === current.key) : -1

  useEffect(() => {
    if (!current) {
      setRect(null)
      return
    }
    let timer = 0
    let tries = 0

    const measure = () => {
      const el = current.selector ? document.querySelector(current.selector) : null
      if (el) {
        const box = el.getBoundingClientRect()
        setRect({ left: box.left, top: box.top, width: box.width, height: box.height })
        try {
          el.scrollIntoView({ block: 'center', behavior: 'smooth' })
        } catch {
          /* 老浏览器忽略 */
        }
        return
      }
      if (tries < 10) {
        tries += 1
        timer = window.setTimeout(measure, 160)
      } else {
        setRect(null)
      }
    }

    measure()
    const onResize = () => measure()
    window.addEventListener('resize', onResize)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('resize', onResize)
    }
  }, [current])

  useLayoutEffect(() => {
    if (bubbleRef.current) setBubbleHeight(bubbleRef.current.offsetHeight)
  }, [current, rect])

  if (!current) return null

  const viewportWidth = typeof window === 'undefined' ? 1440 : window.innerWidth
  const viewportHeight = typeof window === 'undefined' ? 900 : window.innerHeight

  let bubbleStyle: CSSProperties
  if (rect) {
    const below = rect.top + rect.height + HOLE_PADDING + bubbleHeight + 24 < viewportHeight
    const left = Math.min(
      Math.max(rect.left + rect.width / 2 - BUBBLE_WIDTH / 2, 16),
      viewportWidth - BUBBLE_WIDTH - 16,
    )
    bubbleStyle = below
      ? { left, top: rect.top + rect.height + HOLE_PADDING + 14, width: BUBBLE_WIDTH }
      : { left, top: rect.top - HOLE_PADDING - 14, width: BUBBLE_WIDTH, transform: 'translateY(-100%)' }
  } else {
    bubbleStyle = {
      left: '50%',
      top: '50%',
      width: BUBBLE_WIDTH,
      transform: 'translate(-50%, -50%)',
    }
  }

  return (
    <div className="ob-tour-root" role="presentation">
      <div className="ob-tour-backdrop" onClick={closeTour} />
      {rect && (
        <div
          className="ob-tour-hole"
          style={{
            left: rect.left - HOLE_PADDING,
            top: rect.top - HOLE_PADDING,
            width: rect.width + HOLE_PADDING * 2,
            height: rect.height + HOLE_PADDING * 2,
          }}
        />
      )}
      <div ref={bubbleRef} className="ob-tour-bubble" style={bubbleStyle} role="dialog" aria-modal="true" aria-label={current.title}>
        <div className="ob-tour-eyebrow">
          STEP {String(index + 1).padStart(2, '0')}
          <span className="ob-tour-eyebrow-sep">/</span>
          {String(steps.length).padStart(2, '0')}
        </div>
        <h3 className="ob-tour-title">{current.title}</h3>
        <p className="ob-tour-desc">{current.desc}</p>
        <div className="ob-tour-actions">
          <button type="button" className="ob-tour-skip" onClick={() => skip(current.key)}>
            跳过本步
          </button>
          <button type="button" className="ob-tour-next" onClick={next} autoFocus>
            {index >= steps.length - 1 ? '知道了' : '下一步'}
          </button>
        </div>
      </div>
    </div>
  )
}
